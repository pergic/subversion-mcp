import { execFileSync } from "node:child_process";
import { mkdtempSync, realpathSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";

// svn은 checkout·update·commit 뒤에 파일 시각이 겹치지 않도록 최대 1초를 잔다. 픽스처가 커밋을 여러 번 해서
// 전체 테스트의 대부분(110초 중 100초 이상)이 이 잠이었다. 테스트 픽스처에서만 끈다 — 픽스처는 커밋 뒤에
// 크기가 다른 내용으로 고쳐 쓰므로 시각이 같아도 svn이 변경을 놓치지 않는다.
// 도구 자체는 svnEnv의 허용 목록만 넘기므로 이 값이 도구까지 가지 않는다
process.env.SVN_I_LOVE_CORRUPTED_WORKING_COPIES_SO_DISABLE_SLEEP_FOR_TIMESTAMPS = "yes";

// svn이 없으면 svn 검사를 건너뛴다(실패가 아니다). CI는 REQUIRE_SVN=1로 건너뛰기를 실패로 바꾼다 —
// 설치 단계가 조용히 깨지면 "전부 통과"가 실제로는 "전부 건너뜀"이 된다
export const hasSvn = (() => {
  try {
    for (const cmd of ["svn", "svnadmin"]) execFileSync(cmd, ["--version", "--quiet"], { stdio: "ignore", timeout: 20_000 });
    return true;
  } catch {
    if (process.env.REQUIRE_SVN) throw new Error("REQUIRE_SVN is set but svn/svnadmin is not on PATH");
    return false;
  }
})();

export const tmp = (prefix: string) => realpathSync.native(mkdtempSync(path.join(os.tmpdir(), prefix)));

// 커밋 메시지를 명령줄 대신 UTF-8 파일로 넘긴다(svn commit -F … --encoding UTF-8).
// Windows의 svn은 -m 값을 시스템 코드페이지로 읽는다: 한국어 Windows(CP949)는 한글은 되지만 em dash가 "?"가 되고,
// 영어 Windows(CI, CP1252)는 한글을 못 넣는다. 파일로 넘기면 OS와 코드페이지에 상관없이 같다
export function message(text: string): string[] {
  const file = path.join(tmp("svnmcp-msg-"), "msg.txt");
  writeFileSync(file, text);
  return ["-F", file, "--encoding", "UTF-8"];
}
