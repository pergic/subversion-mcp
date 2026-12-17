#!/usr/bin/env node
// 빌드된 서버(npm에 올라가는 그 파일)를 의존성 없이 확인한다: 띄우고, MCP로 말을 걸고, 도구를 부른다.
// vitest 5는 Node 22.12 이상이라 Node 20에서는 테스트를 못 돌린다. 서버 자체는 Node 20을 지원하므로
// CI의 Node 20 작업은 이 스크립트로 확인한다. JSON-RPC를 손으로 써서 개발 의존성 없이 돈다
//
//   node scripts/smoke.mjs [서버 파일]    (기본 build/index.mjs)
import { execFileSync, spawn } from "node:child_process";
import { mkdtempSync, realpathSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";

const server = path.resolve(process.argv[2] ?? "build/index.mjs");
const tmp = p => realpathSync.native(mkdtempSync(path.join(os.tmpdir(), p)));
const sh = (cmd, args, cwd) => execFileSync(cmd, args, { cwd, stdio: "ignore", timeout: 20_000 });

// 커밋 하나와 커밋 안 한 수정 하나가 있는 작업 복사본
const repo = tmp("svnmcp-smoke-repo-").replaceAll("\\", "/");
const wc = tmp("svnmcp-smoke-wc-");
sh("svnadmin", ["create", repo]);
sh("svn", ["checkout", `file:///${repo}`, wc, "--non-interactive"]);
writeFileSync(path.join(wc, "a.txt"), "one\n");
sh("svn", ["add", "a.txt"], wc);
sh("svn", ["commit", "-m", "smoke commit", "--non-interactive"], wc);
sh("svn", ["update", "--non-interactive"], wc);
writeFileSync(path.join(wc, "a.txt"), "one\ntwo\n");
// 같은 저장소의 두 번째 작업 복사본 (수정 없음)
const wc2 = tmp("svnmcp-smoke-wc2-");
sh("svn", ["checkout", `file:///${repo}`, wc2, "--non-interactive"]);

// 서버를 띄우고 JSON-RPC로 말을 거는 연결 하나
function start(args) {
  const child = spawn(process.execPath, [server, ...args], { stdio: ["pipe", "pipe", "inherit"] });
  const pending = new Map();
  let buf = "";
  child.stdout.setEncoding("utf8");
  child.stdout.on("data", chunk => {
    buf += chunk;
    for (let i; (i = buf.indexOf("\n")) !== -1; ) {
      const line = buf.slice(0, i).trim();
      buf = buf.slice(i + 1);
      if (!line) continue;
      let msg;
      try {
        msg = JSON.parse(line);
      } catch {
        fail(`stdout carried a non-JSON line (stdout is JSON-RPC only): ${line}`);
      }
      pending.get(msg.id)?.(msg);
    }
  });
  child.on("exit", code => fail(`server exited early (code ${code})`));

  let nextId = 1;
  const send = msg => child.stdin.write(JSON.stringify({ jsonrpc: "2.0", ...msg }) + "\n");
  const request = (method, params) =>
    new Promise((resolve, reject) => {
      const id = nextId++;
      const timer = setTimeout(() => reject(new Error(`no answer to ${method}`)), 20_000);
      pending.set(id, msg => {
        clearTimeout(timer);
        msg.error ? reject(new Error(`${method}: ${JSON.stringify(msg.error)}`)) : resolve(msg.result);
      });
      send({ id, method, params });
    });
  const call = async (name, args = {}) => {
    const r = await request("tools/call", { name, arguments: args });
    return { error: Boolean(r.isError), text: r.content.map(c => c.text).join("\n") };
  };
  const stop = () => {
    child.removeAllListeners("exit");
    child.kill();
  };
  return { send, request, call, stop };
}

function fail(why) {
  console.error(`smoke: FAIL — ${why}`);
  process.exit(1);
}
function check(ok, what) {
  if (!ok) fail(what);
  console.error(`smoke: ok — ${what}`);
}
const initialize = async c => {
  const init = await c.request("initialize", {
    protocolVersion: "2025-06-18",
    capabilities: {},
    clientInfo: { name: "smoke", version: "0.0.0" },
  });
  c.send({ method: "notifications/initialized" });
  return init;
};

try {
  const one = start(["--root", wc]);
  const { request, call } = one;
  const init = await initialize(one);
  check(init.serverInfo?.name === "subversion-mcp", `initialize (Node ${process.version}, protocol ${init.protocolVersion})`);

  const { tools } = await request("tools/list", {});
  const names = tools.map(t => t.name).sort();
  check(
    JSON.stringify(names) === JSON.stringify(["svn_blame", "svn_cat", "svn_diff", "svn_info", "svn_log", "svn_status"]),
    `six tools: ${names.join(", ")}`,
  );
  check(tools.every(t => t.annotations?.readOnlyHint === true), "all tools are read-only");

  const st = await call("svn_status");
  check(!st.error && /^M +a\.txt \(modified\)$/m.test(st.text), "svn_status sees the local edit");
  const log = await call("svn_log", { count: 5 });
  check(!log.error && /^r1 \d{4}-\d{2}-\d{2} \S+ smoke commit$/m.test(log.text), "svn_log reads the commit");
  const diff = await call("svn_diff");
  check(!diff.error && diff.text.includes("+two"), "svn_diff shows the change");
  const cat = await call("svn_cat", { path: "a.txt" });
  check(!cat.error && cat.text === "    1\tone", "svn_cat reads BASE");
  const out = await call("svn_diff", { path: "../x" });
  check(out.error && /outside the working copy/.test(out.text), "a path outside the root comes back as an error result");
  one.stop();

  // 작업 복사본 둘: --root를 두 번, 하나는 이름=폴더로
  const two = start(["--root", wc, "--root", `second=${wc2}`]);
  await initialize(two);
  const listed = (await two.request("tools/list", {})).tools;
  check(listed.every(t => t.inputSchema.properties.project?.enum?.length === 2), "two roots: every tool takes project");
  const both = await two.call("svn_status");
  check(!both.error && both.text.startsWith(`## ${path.basename(wc)}\nM `) && both.text.includes("## second\n(no changes)"), "two roots: svn_status covers both");
  const picked = await two.call("svn_cat", { project: "second", path: "a.txt" });
  check(!picked.error && picked.text === "    1\tone", "two roots: svn_cat reads the chosen one");
  two.stop();
} catch (e) {
  fail(e.message);
}
console.error("smoke: all passed");
