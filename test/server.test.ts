import { Client, InMemoryTransport } from "@modelcontextprotocol/client";
import { StdioClientTransport } from "@modelcontextprotocol/client/stdio";
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { z } from "zod";
import { safeEnv } from "../src/env.js";
import { createServer } from "../src/server.js";
import { svnTools } from "../src/svn.js";
import { defineTool, type Tool } from "../src/types.js";
import { hasSvn, tmp } from "./helpers.js";

// 실제 stdio로 서버를 띄워 MCP 클라이언트로 붙는다. stdout에 로그가 섞이면 여기서 깨진다
const repoDir = path.resolve(import.meta.dirname, "..");

// 작업 복사본 하나: 커밋 1개, 커밋 안 한 수정 1개, 비밀 파일 하나
const wc = tmp("svnmcp-srv-wc-");
if (hasSvn) {
  const repo = tmp("svnmcp-srv-repo-").replaceAll("\\", "/");
  execFileSync("svnadmin", ["create", repo], { stdio: "ignore", timeout: 20_000 });
  execFileSync("svn", ["checkout", `file:///${repo}`, wc, "--non-interactive"], { stdio: "ignore", timeout: 20_000 });
  writeFileSync(path.join(wc, "a.txt"), "one\n");
  execFileSync("svn", ["add", "a.txt"], { cwd: wc, stdio: "ignore", timeout: 20_000 });
  execFileSync("svn", ["commit", "-m", "first commit", "--non-interactive"], { cwd: wc, stdio: "ignore", timeout: 20_000 });
  execFileSync("svn", ["update", "--non-interactive"], { cwd: wc, stdio: "ignore", timeout: 20_000 });
  writeFileSync(path.join(wc, "a.txt"), "one\ntwo\n");
}
writeFileSync(path.join(wc, ".env"), "API_KEY=secret\n");

let client: Client;
beforeAll(async () => {
  client = new Client({ name: "svnmcp-test", version: "0.0.0" });
  await client.connect(
    new StdioClientTransport({
      command: process.execPath,
      args: ["--import", "tsx", path.join(repoDir, "src/index.ts"), "--root", wc],
      cwd: repoDir,
      env: safeEnv() as Record<string, string>,
      stderr: "ignore",
    }),
  );
});
afterAll(async () => client?.close());

const text = (r: any) => r.content.map((c: any) => c.text).join("\n");

describe("MCP 서버", () => {
  it("svn 도구 여섯을 같은 이름·설명으로, 모두 읽기 전용으로 내보낸다", async () => {
    const { tools } = await client.listTools();
    expect(tools.map(t => t.name).sort()).toEqual(svnTools.map(t => t.name).sort());
    for (const t of tools) {
      expect(t.description).toBe(svnTools.find(s => s.name === t.name)!.description);
      expect(t.annotations?.readOnlyHint).toBe(true);
      expect(t.annotations?.destructiveHint).toBe(false);
    }
    // status·diff만 로컬이다. 나머지는 저장소 서버에 물을 수 있다
    const open = (n: string) => tools.find(t => t.name === n)!.annotations?.openWorldHint;
    expect(["svn_status", "svn_diff"].map(open)).toEqual([false, false]);
    expect(["svn_log", "svn_info", "svn_blame", "svn_cat"].map(open)).toEqual([true, true, true, true]);
  });

  it.runIf(hasSvn)("도구를 부르면 작업 복사본을 읽는다", async () => {
    const st = await client.callTool({ name: "svn_status", arguments: {} });
    expect(st.isError).toBeFalsy();
    expect(text(st)).toMatch(/^M +a\.txt \(modified\)/m);
    const log = await client.callTool({ name: "svn_log", arguments: { count: 5 } });
    expect(text(log)).toMatch(/^r1 \d{4}-\d{2}-\d{2} \S+ first commit$/m);
    const diff = await client.callTool({ name: "svn_diff", arguments: {} });
    expect(text(diff)).toContain("+two");
  });

  it("작업 폴더 밖, 비밀 파일, 옵션 주입은 결과로 거부한다 (서버는 죽지 않는다)", async () => {
    const out = await client.callTool({ name: "svn_diff", arguments: { path: "../../etc" } });
    expect(out.isError).toBe(true);
    expect(text(out)).toMatch(/^ERROR: Path is outside the working copy/);
    const env = await client.callTool({ name: "svn_diff", arguments: { path: ".env" } });
    expect(text(env)).toMatch(/^ERROR: Access denied/);
    const inj = await client.callTool({ name: "svn_diff", arguments: { revision: "--diff-cmd=evil" } });
    expect(inj.isError).toBe(true);
    // 거부한 뒤에도 서버가 계속 답한다
    expect((await client.listTools()).tools.length).toBe(6);
  });
});

// 같은 프로세스에서 서버를 붙인다. 위의 stdio 검사는 자식 프로세스라 변이 테스트가 server.ts를 보지 못한다
describe("createServer (같은 프로세스)", () => {
  const fake = (name: string, run: (input: { n: number }) => Promise<string>) =>
    defineTool({ name, description: `${name} desc`, input: z.object({ n: z.number().int().min(0) }), run });

  async function connect(tools: Tool[]) {
    const [a, b] = InMemoryTransport.createLinkedPair();
    const server = createServer("/root/that/is/not/used", tools);
    const c = new Client({ name: "t", version: "0" });
    await Promise.all([server.connect(a), c.connect(b)]);
    return c;
  }

  it("서버 이름·버전과, 도구마다 읽기 전용 표시. status·diff만 로컬", async () => {
    const c = await connect([fake("svn_status", async () => ""), fake("svn_diff", async () => ""), fake("svn_log", async () => "")]);
    // 버전은 package.json과 같아야 한다 — 올릴 때 한쪽만 바꾸는 실수를 막는다
    const pkg = JSON.parse(readFileSync(path.join(repoDir, "package.json"), "utf8"));
    expect(c.getServerVersion()).toMatchObject({ name: "subversion-mcp", version: pkg.version });
    const { tools } = await c.listTools();
    expect(Object.fromEntries(tools.map(t => [t.name, [t.description, t.annotations]]))).toEqual({
      svn_status: ["svn_status desc", { readOnlyHint: true, destructiveHint: false, openWorldHint: false }],
      svn_diff: ["svn_diff desc", { readOnlyHint: true, destructiveHint: false, openWorldHint: false }],
      svn_log: ["svn_log desc", { readOnlyHint: true, destructiveHint: false, openWorldHint: true }],
    });
    expect(tools[0]!.inputSchema).toMatchObject({ type: "object", properties: { n: { type: "integer", minimum: 0 } } });
  });

  it("결과는 text 하나, 던진 오류는 ERROR:로 시작하는 isError 결과", async () => {
    const c = await connect([
      fake("ok", async ({ n }) => `got ${n}`),
      fake("boom", async () => {
        throw new Error("svn: E1 broke");
      }),
      fake("odd", async () => {
        throw "plain string"; // Error가 아닌 값을 던져도 문자열로
      }),
    ]);
    expect(await c.callTool({ name: "ok", arguments: { n: 3 } })).toEqual({ content: [{ type: "text", text: "got 3" }] });
    expect(await c.callTool({ name: "boom", arguments: { n: 0 } })).toEqual({ content: [{ type: "text", text: "ERROR: svn: E1 broke" }], isError: true });
    expect(await c.callTool({ name: "odd", arguments: { n: 0 } })).toEqual({ content: [{ type: "text", text: "ERROR: plain string" }], isError: true });
  });

  it("작업 폴더가 여러 개면 도구마다 project 입력이 붙고, 그 폴더에서 돈다", async () => {
    const [a, b] = InMemoryTransport.createLinkedPair();
    const where = defineTool({ name: "svn_cat", description: "d.", input: z.object({}), run: async (_, ctx) => ctx.workspaceRoot });
    const server = createServer([{ name: "api", root: "/wc/api" }, { name: "web", root: "/wc/web" }], [where]);
    const c = new Client({ name: "t", version: "0" });
    await Promise.all([server.connect(a), c.connect(b)]);
    const { tools } = await c.listTools();
    expect(tools[0]!.inputSchema).toMatchObject({ required: ["project"], properties: { project: { enum: ["api", "web"] } } });
    expect(await c.callTool({ name: "svn_cat", arguments: { project: "web" } })).toEqual({ content: [{ type: "text", text: "/wc/web" }] });
    expect((await c.callTool({ name: "svn_cat", arguments: { project: "nope" } })).isError).toBe(true);
  });

  it("작업 폴더가 하나뿐이면 project 입력은 없다 (예전 설정 그대로)", async () => {
    const [a, b] = InMemoryTransport.createLinkedPair();
    const server = createServer([{ name: "api", root: "/wc/api" }], [fake("svn_log", async () => "")]);
    const c = new Client({ name: "t", version: "0" });
    await Promise.all([server.connect(a), c.connect(b)]);
    const { tools } = await c.listTools();
    expect(Object.keys((tools[0]!.inputSchema as { properties: object }).properties)).toEqual(["n"]);
    expect(tools[0]!.description).toBe("svn_log desc");
  });

  it("도구는 작업 폴더를 받는다", async () => {
    let seen = "";
    const t = defineTool({ name: "where", description: "d", input: z.object({}), run: async (_, ctx) => (seen = ctx.workspaceRoot) });
    const c = await connect([t]);
    await c.callTool({ name: "where", arguments: {} });
    expect(seen).toBe("/root/that/is/not/used");
  });
});
