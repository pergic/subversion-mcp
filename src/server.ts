import { McpServer } from "@modelcontextprotocol/server";
import { forProjects } from "./projects.js";
import type { Project } from "./root.js";
import { svnTools } from "./svn.js";
import type { Tool } from "./types.js";

export const SERVER_INFO = { name: "subversion-mcp", version: "0.3.0" };

// svn_status·svn_diff는 작업 복사본만 읽는다. 나머지는 저장소 서버에 물을 수 있다 (log, info의 HEAD, blame, cat -r HEAD)
const LOCAL_ONLY = new Set(["svn_status", "svn_diff"]);

// 도구 정의(설명·zod 스키마·경로 검사)를 그대로 MCP 도구로 내보낸다.
// 보안 검사(작업 폴더 밖 경로, 비밀 파일, 옵션 주입)는 도구 안에 있어서 어느 클라이언트로 불러도 같다.
// 모든 도구가 읽기 전용이다 — svn update·commit은 작업 복사본을 바꾸므로 넣지 않는다
// One working copy: the tools as they are (no project input). Several: each tool takes `project` (projects.ts)
export function createServer(roots: string | Project[], tools: Tool[] = svnTools): McpServer {
  const projects = typeof roots === "string" ? [{ name: "", root: roots }] : roots;
  const workspaceRoot = projects[0]!.root;
  const exposed = projects.length > 1 ? tools.map(t => forProjects(t, projects)) : tools;
  const server = new McpServer(SERVER_INFO);
  for (const tool of exposed) {
    server.registerTool(
      tool.name,
      {
        description: tool.description,
        inputSchema: tool.input,
        // openWorldHint: svn_log는 저장소 서버에 묻는다
        annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: !LOCAL_ONLY.has(tool.name) },
      },
      async (input: unknown) => {
        try {
          // 클라이언트가 이미 스키마로 검증했지만, 도구는 자기 검사를 한 번 더 한다
          const text = await tool.run(tool.input.parse(input), { workspaceRoot });
          return { content: [{ type: "text" as const, text }] };
        } catch (e) {
          // 예외를 던지지 않고 결과로 돌려준다. 에러 문구가 다음 행동을 알려준다
          return { content: [{ type: "text" as const, text: `ERROR: ${e instanceof Error ? e.message : String(e)}` }], isError: true };
        }
      },
    );
  }
  return server;
}
