// 자식 프로세스(svn)에 넘길 환경변수. 이 목록에 없는 값(API 키, 토큰 등)은 넘기지 않는다.
// MCP 클라이언트는 자기 환경을 서버에 물려주기도 한다 — 그 안의 비밀이 svn까지 갈 이유가 없다.
// NODE_OPTIONS는 일부러 뺀다: --require로 코드를 끼워 넣을 수 있다
const ENV_ALLOW = new Set([
  "PATH", "HOME", "USER", "LOGNAME", "SHELL", "LANG", "LC_ALL", "LC_CTYPE", "TERM", "TMPDIR", "TZ", "CI",
  // Windows: 이 값들이 없으면 프로그램이 제대로 안 뜬다. APPDATA에는 svn의 자격 증명·인증서 신뢰가 있다
  "USERPROFILE", "SYSTEMROOT", "WINDIR", "COMSPEC", "PATHEXT", "TEMP", "TMP", "APPDATA", "LOCALAPPDATA",
  "PROGRAMDATA", "PROGRAMFILES", "PROGRAMFILES(X86)", "HOMEDRIVE", "HOMEPATH", "SYSTEMDRIVE", "NUMBER_OF_PROCESSORS",
  // svn+ssh:// 저장소: SVN_SSH는 쓸 ssh 명령, SSH_AUTH_SOCK은 ssh-agent 소켓 경로다. 둘 다 비밀 값이 아니다
  "SVN_SSH", "SSH_AUTH_SOCK",
  // 프록시 뒤의 회사망. svn은 ~/.subversion/servers의 설정을 먼저 보지만, 일부 빌드는 이 값도 본다
  "HTTP_PROXY", "HTTPS_PROXY", "NO_PROXY",
]);

export function safeEnv(env: NodeJS.ProcessEnv = process.env): NodeJS.ProcessEnv {
  const out: NodeJS.ProcessEnv = { NO_COLOR: "1", FORCE_COLOR: "0" };
  for (const [k, v] of Object.entries(env)) if (ENV_ALLOW.has(k.toUpperCase()) && v !== undefined) out[k] = v;
  return out;
}
