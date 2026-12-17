import { realpathSync, statSync } from "node:fs";
import path from "node:path";

// 작업 복사본 하나. name은 도구의 project 값이 된다
export interface Project {
  name: string;
  root: string;
}

// 작업 폴더를 정한다: --root <폴더> (여러 번 줄 수 있다) > SVN_MCP_ROOT (경로 구분자로 여러 개) > 서버를 띄운 폴더(cwd).
// Claude Code·Cursor 같은 클라이언트는 프로젝트 폴더에서 서버를 띄우므로 보통 아무것도 주지 않아도 된다.
// 각 값은 `폴더` 또는 `이름=폴더`. 이름이 없으면 폴더 이름을 쓴다
export function resolveProjects(argv: string[], env: NodeJS.ProcessEnv, cwd: string): Project[] {
  const fromArgs: string[] = [];
  argv.forEach((a, i) => {
    if (a !== "--root") return;
    const v = argv[i + 1];
    if (!v || v.startsWith("--")) throw new Error("--root needs a folder, e.g. --root C:/work/my-project");
    fromArgs.push(v);
  });
  const fromEnv = (env.SVN_MCP_ROOT ?? "").split(path.delimiter).map(s => s.trim()).filter(Boolean);
  const raw = fromArgs.length ? fromArgs : fromEnv.length ? fromEnv : [cwd];

  const projects = raw.map(v => {
    // `이름=폴더`. 이름에는 / \ : = 가 없다: C:/a=b 같은 드라이브 경로를 이름으로 읽지 않게
    const named = /^([^\\/:=]+)=(.+)$/.exec(v);
    const root = resolveDir(named ? named[2]! : v, cwd);
    return { name: named ? named[1]!.trim() : path.basename(root), root };
  });
  const names = new Set<string>();
  const roots = new Set<string>();
  for (const p of projects) {
    if (!p.name) throw new Error(`Give the working folder a name: --root name=${p.root}`);
    // Under two names the same working copy would answer twice in every "all projects" result
    if (roots.has(p.root)) throw new Error(`The same working folder is given twice: ${p.root}`);
    if (names.has(p.name)) throw new Error(`Two working folders are both named "${p.name}": name them, e.g. --root ${p.name}-2=${p.root}`);
    names.add(p.name);
    roots.add(p.root);
  }
  return projects;
}

function resolveDir(raw: string, cwd: string): string {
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
