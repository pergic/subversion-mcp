import { defineConfig } from "vitest/config";

export default defineConfig({
  // 실제 svn 임시 저장소를 만들고 MCP 서버를 하위 프로세스로 띄운다. Windows는 느려서 넉넉히 둔다
  test: { testTimeout: 30_000, hookTimeout: 30_000 },
});
