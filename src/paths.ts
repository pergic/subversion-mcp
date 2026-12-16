import { realpathSync } from "node:fs";
import path from "node:path";

// 읽기 도구가 같이 쓰는 비밀 경로 차단 목록 (foreman의 policy/paths.ts와 같다)
// 패턴은 gitignore 문법: 슬래시가 없으면 어느 폴더에 있든 이름으로 매칭, 끝의 /는 폴더
export const DENY_PATTERNS = [".env", ".env.*", "*.pem", "*.key", "id_rsa", "id_ed25519", ".git/", "node_modules/"] as const;

// 작업 폴더 기준 "/" 구분 상대 경로가 차단 대상인지. 모든 OS에서 대소문자를 무시한다:
// macOS·Windows 기본 파일시스템은 .ENV와 .env가 같은 파일이고, Linux에서 .ENV를 막아도 잃는 게 없다
export function isDenied(relPosix: string): boolean {
  const parts = relPosix.split("/").filter(p => p && p !== ".");
  const fold = (s: string) => s.toLowerCase();
  return parts.some((part, i) =>
    DENY_PATTERNS.some(pattern =>
      pattern.endsWith("/")
        ? fold(part) === fold(pattern.slice(0, -1)) // 폴더 이름은 경로 어디에 있어도 차단
        : i === parts.length - 1 && globMatch(fold(pattern), fold(part)), // 파일 패턴은 마지막 이름에만
    ),
  );
}

function globMatch(pattern: string, name: string) {
  const re = new RegExp("^" + pattern.split("*").map(s => s.replace(/[.+?^${}()|[\]\\]/g, "\\$&")).join(".*") + "$");
  return re.test(name);
}

// 작업 폴더 밖으로 나가는 경로와 비밀 파일을 막는다. Mac·Windows 공통
export function safePath(root: string, p = ".") {
  checkPathSyntax(p);
  // .native는 파일시스템의 실제 이름을 돌려준다. 그냥 realpathSync는 macOS·Windows(대소문자 무시)에서
  // 요청한 대소문자를 그대로 돌려줘서 ".ENV"가 차단 목록을 피해 .env를 읽었다 (R44)
  const base = realpathSync.native(path.resolve(root));
  const full = path.resolve(base, p); // "C:/a" + "src\\b"도 올바르게 합쳐짐
  const real = realExisting(full);
  const norm = (s: string) => (process.platform === "win32" ? s.toLowerCase() : s);
  const rel = path.relative(norm(base), norm(real));
  // startsWith(root) 대신 relative: C:\dev 와 C:\dev2 를 구분하고, 다른 드라이브도 걸러냄
  if (rel === ".." || rel.startsWith(".." + path.sep) || path.isAbsolute(rel)) {
    throw new Error(`Path is outside the working copy root: ${p}`);
  }
  // 요청한 경로와 심볼릭 링크를 푼 실제 경로를 둘 다 검사 (secret.txt → .env 링크 대비)
  if (isDenied(toPosix(base, full)) || isDenied(rel.split(path.sep).join("/"))) {
    throw new Error(`Access denied (secret file, .git or node_modules): ${p}`);
  }
  return full;
}

// 아직 없는 파일이면 존재하는 가장 가까운 상위 폴더까지 실제 경로로 풀고 나머지를 붙인다.
// 그냥 넘어가면 "link/new.txt"(link → 작업 폴더 밖)에 쓰기가 밖으로 샌다 (R5)
function realExisting(full: string): string {
  const rest: string[] = [];
  let cur = full;
  for (;;) {
    try {
      return path.join(realpathSync.native(cur), ...rest);
    } catch (e: any) {
      if (e.code !== "ENOENT" && e.code !== "ENOTDIR") throw e;
    }
    const parent = path.dirname(cur);
    if (parent === cur) return full;
    rest.unshift(path.basename(cur));
    cur = parent;
  }
}

// Windows가 특별하게 해석하는 이름을 모든 OS에서 거부한다 (R8). 같은 코드가 두 OS에서 같게 동작하도록
// - "a.txt:stream" 대체 데이터 스트림, "CON"·"NUL" 같은 장치 이름
// - 끝의 점·공백 ("id_rsa." → Windows에서는 id_rsa)
function checkPathSyntax(p: string) {
  if (p.includes("\0")) throw new Error("Path contains a NUL character");
  const withoutDrive = /^[A-Za-z]:[\\/]/.test(p) ? p.slice(2) : p;
  for (const seg of withoutDrive.split(/[\\/]/)) {
    if (!seg || seg === "." || seg === "..") continue;
    if (seg.includes(":")) throw new Error(`':' is not allowed in a path: ${p}`);
    if (/^(con|prn|aux|nul|com[0-9]|lpt[0-9])(\..*)?$/i.test(seg)) throw new Error(`Device names cannot be used as file names: ${seg}`);
    if (/[. ]$/.test(seg)) throw new Error(`A name cannot end with a dot or space: ${seg}`);
  }
}

// 모델에게 보여주는 경로는 OS와 상관없이 "src/a.ts" 형태로
export const toPosix = (root: string, full: string) => path.relative(root, full).split(path.sep).join("/");
