import { realpathSync, statSync } from "node:fs";
import path from "node:path";

// 작업 폴더를 정한다: --root <폴더> > SVN_MCP_ROOT > 서버를 띄운 폴더(cwd).
// Claude Code·Cursor 같은 클라이언트는 프로젝트 폴더에서 서버를 띄우므로 보통 아무것도 주지 않아도 된다
export function resolveRoot(argv: string[], env: NodeJS.ProcessEnv, cwd: string): string {
  const i = argv.indexOf("--root");
  if (i !== -1 && !argv[i + 1]) throw new Error("--root needs a folder, e.g. --root C:/work/my-project");
  const raw = i !== -1 ? argv[i + 1]! : env.SVN_MCP_ROOT?.trim() || cwd;
  const full = path.resolve(cwd, raw);
  let isDir = false;
  try {
    isDir = statSync(full).isDirectory();
  } catch {
    throw new Error(`Working folder does not exist: ${full}`);
  }
  if (!isDir) throw new Error(`Working folder is not a directory: ${full}`);
  // 파일시스템 루트를 작업 폴더로 두면 경로 검사가 아무것도 막지 못한다
  const real = realpathSync.native(full);
  if (path.dirname(real) === real) throw new Error(`A drive or filesystem root cannot be the working folder: ${real}`);
  return real;
}
