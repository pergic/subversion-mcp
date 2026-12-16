import type { z } from "zod";

// foreman(https://github.com/pergic/foreman-agent)의 도구 정의와 같은 모양이다.
// 도구가 자기 입력을 검사하고, 문자열 하나를 돌려준다. MCP 서버(server.ts)가 이것을 MCP 도구로 감싼다
export interface ToolContext {
  workspaceRoot: string;
}

export interface Tool<S extends z.ZodObject = z.ZodObject> {
  name: string;
  description: string; // "언제 쓰는지"까지 적는다. 모델은 도구 설명을 사실로 믿는다
  input: S;
  run(input: z.infer<S>, ctx: ToolContext): Promise<string>;
}

export function defineTool<S extends z.ZodObject>(tool: Tool<S>): Tool<S> {
  return tool;
}
