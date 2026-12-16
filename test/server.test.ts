import { Client } from "@modelcontextprotocol/client";
import { StdioClientTransport } from "@modelcontextprotocol/client/stdio";
import { execFileSync } from "node:child_process";
import { mkdtempSync, realpathSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { safeEnv } from "../src/env.js";
import { svnTools } from "../src/svn.js";

// 실제 stdio로 서버를 띄워 MCP 클라이언트로 붙는다. stdout에 로그가 섞이면 여기서 깨진다
const hasSvn = (() => {
  try {
    execFileSync("svn", ["--version", "--quiet"], { stdio: "ignore", timeout: 20_000 });
    return true;
  } catch {
    return false;
  }
})();
const tmp = (p: string) => realpathSync.native(mkdtempSync(path.join(os.tmpdir(), p)));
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
