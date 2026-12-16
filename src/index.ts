#!/usr/bin/env node
// subversion-mcp: SVN 작업 복사본을 읽는 MCP 서버 (stdio).
// stdout은 JSON-RPC 전용이다. console.log 금지, 로그는 console.error(stderr)로만
import { serveStdio } from "@modelcontextprotocol/server/stdio";
import { resolveRoot } from "./root.js";
import { createServer } from "./server.js";

let root: string;
try {
  root = resolveRoot(process.argv.slice(2), process.env, process.cwd());
} catch (e) {
  console.error(`subversion-mcp: ${e instanceof Error ? e.message : String(e)}`);
  process.exit(1);
}

// serveStdio가 필요할 때마다 부른다 → 매번 새 인스턴스
serveStdio(() => createServer(root), { onerror: e => console.error("subversion-mcp error:", e) });
console.error(`subversion-mcp running on stdio (root: ${root})`);
