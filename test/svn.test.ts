import { execFileSync } from "node:child_process";
import { mkdtempSync, realpathSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { localDate, svnBlame, svnCat, svnDiff, svnEnv, svnInfo, svnLog, svnStatus } from "../src/svn.js";

// R104: SVN 작업 복사본에서 쓸 읽기 도구. svn 클라이언트가 없는 CI에서도 돌아야 하므로
// 실제 작업 복사본이 필요한 검사는 건너뛰고, 건너뛴 것을 숨기지 않는다
const hasSvn = (() => {
  try {
    execFileSync("svn", ["--version", "--quiet"], { stdio: "ignore", timeout: 20_000 });
    return true;
  } catch {
    return false;
  }
})();

const tmp = (prefix: string) => realpathSync.native(mkdtempSync(path.join(os.tmpdir(), prefix)));

// 로컬 저장소를 만들어 작업 복사본을 체크아웃한다. 서버가 없어도 svn_log까지 검사할 수 있다
function workingCopy() {
  const repo = tmp("svnmcp-svnrepo-").replaceAll("\\", "/");
  const wc = tmp("svnmcp-svnwc-");
  // 픽스처의 한글 커밋 메시지는 svn이 "로컬 인코딩"으로 읽는다. macOS·Linux에서 LC_ALL=C면 그게 ASCII라
  // commit이 E000022로 거부된다(Mac에서 발견). UTF-8 로케일로 넣는다. Windows는 LC_ALL을 보지 않고 코드페이지를 쓴다.
  // 도구 자체는 LC_ALL=C 그대로다 — 읽기(status·log --xml, diff)는 macOS에서도 한글이 깨지지 않는 것을 확인했다
  const utf8 = process.platform === "darwin" ? "en_US.UTF-8" : "C.UTF-8";
  // guard-ok: 테스트가 임시 저장소에서 svn을 돌린다. 비밀을 쓰지 않고 밖으로 나가지 않는다
  const svn = (...a: string[]) => execFileSync("svn", a, { cwd: wc, encoding: "utf8", env: { ...process.env, LC_ALL: utf8 }, timeout: 20_000 });
  execFileSync("svnadmin", ["create", repo], { stdio: "ignore", timeout: 20_000 });
  execFileSync("svn", ["checkout", `file:///${repo}`, wc, "--non-interactive"], { stdio: "ignore", timeout: 20_000 });
  // 한글 커밋 메시지와 한글 내용: CP949로 깨지지 않는지가 이 도구의 핵심 위험이다
  writeFileSync(path.join(wc, "note.txt"), '// note\nconst msg = "처음 내용";\n');
  svn("add", "note.txt");
  // svn은 Windows에서 인자를 시스템 코드페이지(CP949)로 넘긴다. em dash처럼 거기 없는 글자는 "?"가 된다
  // — 읽기 도구에는 영향이 없다(XML은 UTF-8). 픽스처 메시지는 CP949 안의 글자만 쓴다
  svn("commit", "-m", "한글 커밋 메시지, 첫 커밋", "--non-interactive");
  // svn log는 작업 복사본의 BASE 리비전까지만 본다. 갓 체크아웃한 WC는 BASE가 r0이라 로그가 빈다
  svn("update", "--non-interactive");
  writeFileSync(path.join(wc, "note.txt"), '// note\nconst msg = "처음 내용";\nconst added = "바뀐 줄 추가";\n');
  writeFileSync(path.join(wc, "새파일.txt"), '// new\nconst x = "버전 관리 안 됨";\n');
  return { wc, repo, ctx: { workspaceRoot: wc }, utf8 };
}

describe("svn 도구 (R104)", () => {
  it.runIf(hasSvn)("svn_status: 변경과 버전 관리 안 되는 파일을 보여 준다 (한글 경로 포함)", async () => {
    const { ctx } = workingCopy();
    const out = await svnStatus.run({}, ctx);
    expect(out).toMatch(/^M\s+note\.txt \(modified\)$/m);
    expect(out).toMatch(/^\?\s+새파일\.txt$/m); // --xml이라 한글 경로가 깨지지 않는다
  });

  it.runIf(hasSvn)("svn_log: 한글 커밋 메시지가 깨지지 않는다 (--xml이 UTF-8이다)", async () => {
    const { ctx } = workingCopy();
    const out = await svnLog.run({ count: 5 }, ctx);
    expect(out).toContain("한글 커밋 메시지, 첫 커밋");
    expect(out).toMatch(/^r1 \d{4}-\d{2}-\d{2} /m);
  });

  // R158: 다른 사람이 서버에 올린 커밋. 작업 복사본은 update 전이라 BASE가 r1에 머문다
  it.runIf(hasSvn)("svn_log: 작업 복사본이 받기 전의 서버 커밋도 보이고, 아직 없다고 표시한다 (R158)", async () => {
    const { repo, ctx, utf8 } = workingCopy();
    const other = tmp("svnmcp-svnwc2-");
    // guard-ok: 테스트가 임시 저장소에서 svn을 돌린다. 비밀을 쓰지 않고 밖으로 나가지 않는다
    const svn2 = (...a: string[]) => execFileSync("svn", a, { cwd: other, encoding: "utf8", env: { ...process.env, LC_ALL: utf8 }, timeout: 20_000 });
    execFileSync("svn", ["checkout", `file:///${repo}`, other, "--non-interactive"], { stdio: "ignore", timeout: 20_000 });
    writeFileSync(path.join(other, "어제.txt"), "x\n");
    svn2("add", "어제.txt");
    svn2("commit", "-m", "어제 올린 커밋", "--non-interactive");
    const out = await svnLog.run({ count: 5 }, ctx);
    expect(out.split("\n")).toEqual([
      expect.stringMatching(/^r2 \d{4}-\d{2}-\d{2} \S+ 어제 올린 커밋 \(not in working copy yet\)$/),
      expect.stringMatching(/^r1 \d{4}-\d{2}-\d{2} \S+ 한글 커밋 메시지, 첫 커밋$/), // 받아 둔 것은 표시 없음
      "(working copy is at r1; code from later commits is not in the local files until svn update)",
    ]);
    // 개수 제한은 최신부터 센다
    expect((await svnLog.run({ count: 1 }, ctx)).split("\n")[0]).toMatch(/^r2 .*어제 올린 커밋/);
  });

  it.runIf(hasSvn)("svn_log: 다 받아 둔 작업 복사본이면 표시도 안내 줄도 없다 (R158)", async () => {
    const { ctx } = workingCopy();
    expect(await svnLog.run({ count: 5 }, ctx)).toMatch(/^r1 \d{4}-\d{2}-\d{2} \S+ 한글 커밋 메시지, 첫 커밋$/);
  });

  it.runIf(hasSvn)("svn_diff: 헤더는 영어 ASCII, 내용은 UTF-8 그대로", async () => {
    const { ctx } = workingCopy();
    const out = await svnDiff.run({}, ctx);
    expect(out).toContain("--- note.txt\t(revision 1)"); // LC_ALL=C 덕에 "리비전"이 아니다
    expect(out).toContain('+const added = "바뀐 줄 추가";'); // 내용의 한글은 그대로
  });

  it.runIf(hasSvn)("path로 좁힐 수 있고, 작업 폴더 밖 경로는 거부한다 (R4)", async () => {
    const { ctx } = workingCopy();
    expect(await svnDiff.run({ path: "note.txt" }, ctx)).toContain('+const added = "바뀐 줄 추가";');
    // 정말 좁혀지는지: note.txt만 물었는데 다른 파일이 나오면 path를 버리고 폴더 전체를 본 것이다 (R158 변이 검증)
    const one = await svnStatus.run({ path: "note.txt" }, ctx);
    expect(one).toMatch(/note\.txt/);
    expect(one).not.toContain("새파일.txt");
    await expect(svnDiff.run({ path: "../밖" }, ctx)).rejects.toThrow(/outside the working copy/);
    await expect(svnStatus.run({ path: "../밖" }, ctx)).rejects.toThrow(/outside the working copy/);
  });

  // svn은 작업 복사본이 아닐 때 경고만 내고 종료코드 0으로 빈 결과를 준다 (W155007).
  // 그대로 두면 "(변경 없음)"으로 보여 "변경이 없다"고 오해하게 된다 — 2026-11-26에 실제로 그랬다
  it.runIf(hasSvn)("작업 복사본이 아니면 조용히 '변경 없음'이 아니라 알려 준다", async () => {
    const ctx = { workspaceRoot: tmp("svnmcp-notwc-") };
    for (const t of [svnStatus, svnLog, svnInfo]) await expect(t.run({} as never, ctx)).rejects.toThrow(/Not an SVN working copy/);
  });

  // 알 수 없는 svn 오류는 svn이 한 말을 그대로 앞에 둔다 — 실행한 명령줄("Command failed: svn …")이 앞을 가리면
  // 모델이 오류 코드를 못 읽는다 (R158 변이 검증)
  it.runIf(hasSvn)("모르는 svn 오류는 svn의 메시지로 시작한다", async () => {
    const { ctx } = workingCopy();
    await expect(svnDiff.run({ revision: "99" }, ctx)).rejects.toThrow(/^svn: E160006/);
  });

  it("리비전 형식을 검사한다 — 옵션으로 해석될 값은 거부 (R4)", () => {
    for (const ok of ["7800", "HEAD", "BASE", "COMMITTED", "PREV", "{2026-11-01}"]) {
      expect(svnDiff.input.safeParse({ revision: ok }).success, ok).toBe(true);
    }
    for (const bad of ["--internal-diff", "-r9", "HEAD:1", "1:2", "{어제}", ""]) {
      expect(svnDiff.input.safeParse({ revision: bad }).success, bad).toBe(false);
    }
  });
});

// 작성자 셋, 날짜가 다른 커밋 다섯. 날짜는 svnadmin setrevprop로 박는다 (훅 없이 된다)
function history() {
  const repo = tmp("svnmcp-hist-repo-").replaceAll("\\", "/");
  const wc = tmp("svnmcp-hist-wc-");
  const run = (...a: string[]) => execFileSync("svn", [...a, "--non-interactive"], { cwd: wc, stdio: "ignore", timeout: 20_000 });
  execFileSync("svnadmin", ["create", repo], { stdio: "ignore", timeout: 20_000 });
  execFileSync("svn", ["checkout", `file:///${repo}`, wc, "--non-interactive"], { stdio: "ignore", timeout: 20_000 });
  const commits: [string, string, string][] = [
    ["alice", "2026-11-01T03:00:00.000000Z", "Add login page"],
    ["bob", "2026-11-05T03:00:00.000000Z", "Fix LOGIN timeout"],
    ["alice", "2026-11-10T03:00:00.000000Z", "Refactor order list"],
    ["carol", "2026-11-15T03:00:00.000000Z", "Fix order total"],
    ["Alice.Kim", "2026-11-20T03:00:00.000000Z", "Update login copy"],
  ];
  const file = path.join(wc, "app.txt");
  commits.forEach(([who, date, msg], i) => {
    writeFileSync(file, `${commits.slice(0, i + 1).map(c => `${c[0]}: ${c[2]}`).join("\n")}\n`);
    if (i === 0) run("add", "app.txt");
    run("commit", "-m", msg, "--username", who);
    const d = path.join(wc, "..", `svnmcp-date-${process.pid}-${i}`);
    writeFileSync(d, date);
    execFileSync("svnadmin", ["setrevprop", repo, "-r", String(i + 1), "svn:date", d], { stdio: "ignore", timeout: 20_000 });
  });
  run("update");
  return { repo, wc, ctx: { workspaceRoot: wc } };
}

describe("svn_log 필터", () => {
  it.runIf(hasSvn)("author는 대소문자 무시, 부분 일치", async () => {
    const { ctx } = history();
    const out = await svnLog.run({ author: "alice" }, ctx);
    expect(out.split("\n").map(l => l.split(" ")[0])).toEqual(["r5", "r3", "r1"]);
  });

  // svn의 --search는 필드 전체를 맞춘다("fix"로는 "Fix LOGIN timeout"이 안 나온다). 그래서 여기서 거른다
  it.runIf(hasSvn)("query는 메시지 안의 글자를 대소문자 무시로 찾는다", async () => {
    const { ctx } = history();
    const out = await svnLog.run({ query: "login" }, ctx);
    expect(out.split("\n").map(l => l.split(" ")[0])).toEqual(["r5", "r2", "r1"]);
    expect(await svnLog.run({ query: "fix", author: "carol" }, ctx)).toMatch(/^r4 2026-11-15 carol Fix order total$/);
  });

  // svn의 -l은 거르기 **전** 개수다. 그대로 쓰면 "alice 커밋 2개"가 1개만 나온다
  it.runIf(hasSvn)("count는 거른 뒤의 개수다", async () => {
    const { ctx } = history();
    expect((await svnLog.run({ author: "alice", count: 2 }, ctx)).split("\n").map(l => l.split(" ")[0])).toEqual(["r5", "r3"]);
  });

  it.runIf(hasSvn)("since·until은 그날을 포함한다", async () => {
    const { ctx } = history();
    const revs = async (a: object) => (await svnLog.run(a as never, ctx)).split("\n").map(l => l.split(" ")[0]);
    expect(await revs({ since: "2026-11-05", until: "2026-11-15" })).toEqual(["r4", "r3", "r2"]);
    expect(await revs({ since: "2026-11-15" })).toEqual(["r5", "r4"]);
    expect(await revs({ until: "2026-11-01" })).toEqual(["r1"]);
  });

  it.runIf(hasSvn)("맞는 커밋이 없으면 그렇게 말한다", async () => {
    const { ctx } = history();
    expect(await svnLog.run({ author: "nobody" }, ctx)).toBe("(no matching commits)");
  });

  it("날짜 형식이 아니면 거부한다", () => {
    for (const bad of ["2026-1-1", "yesterday", "{2026-11-01}", "-r1"]) expect(svnLog.input.safeParse({ since: bad }).success, bad).toBe(false);
  });
});

describe("svn_info", () => {
  it.runIf(hasSvn)("저장소 주소, 받아 둔 리비전, 서버보다 뒤처졌는지", async () => {
    const { repo, wc, ctx } = history();
    let out = await svnInfo.run({}, ctx);
    expect(out).toContain(`url: file:///${repo.replace(/^\//, "")}`);
    expect(out).toContain("path in repository: /");
    expect(out).toContain("working copy revision: r5");
    expect(out).toMatch(/^last changed: r5 2026-11-2\d Alice\.Kim$/m);
    expect(out).toContain("server HEAD: r5 — up to date");
    // 작업 복사본을 r3으로 되돌리면 뒤처진 것으로 보인다
    execFileSync("svn", ["update", "-r", "3", "--non-interactive"], { cwd: wc, stdio: "ignore", timeout: 20_000 });
    out = await svnInfo.run({}, ctx);
    expect(out).toContain("working copy revision: r3");
    expect(out).toMatch(/server HEAD: r5 — working copy is behind; repository revisions after r3/);
  });
});

describe("svn_blame", () => {
  it.runIf(hasSvn)("줄마다 바꾼 리비전, 작성자, 날짜, 내용", async () => {
    const { ctx } = history();
    const out = await svnBlame.run({ path: "app.txt" }, ctx);
    const lines = out.split("\n");
    expect(lines).toHaveLength(5);
    expect(lines[0]).toMatch(/^ {4}1 r1 alice 2026-11-01 +\| alice: Add login page$/);
    expect(lines[3]).toMatch(/^ {4}4 r4 carol 2026-11-15 +\| carol: Fix order total$/);
  });

  it.runIf(hasSvn)("줄 범위와 과거 리비전", async () => {
    const { ctx } = history();
    expect((await svnBlame.run({ path: "app.txt", startLine: 2, endLine: 3 }, ctx)).split("\n")).toEqual([
      expect.stringMatching(/^ {4}2 r2 bob /),
      expect.stringMatching(/^ {4}3 r3 alice /),
      "... (lines 4-5 not shown; use startLine)",
    ]);
    expect((await svnBlame.run({ path: "app.txt", revision: "2" }, ctx)).split("\n")).toHaveLength(2);
    expect(await svnBlame.run({ path: "app.txt", startLine: 99 }, ctx)).toBe("(no lines in that range)");
  });

  it.runIf(hasSvn)("작업 폴더 밖과 비밀 파일은 거부한다", async () => {
    const { ctx } = history();
    await expect(svnBlame.run({ path: "../x" }, ctx)).rejects.toThrow(/outside the working copy/);
    await expect(svnBlame.run({ path: ".env" }, ctx)).rejects.toThrow(/Access denied/);
  });
});

describe("svn_cat", () => {
  it.runIf(hasSvn)("기본은 BASE(로컬 수정 전), 리비전을 주면 그 시점", async () => {
    const { wc, ctx } = history();
    writeFileSync(path.join(wc, "app.txt"), "local edit\n");
    const base = await svnCat.run({ path: "app.txt" }, ctx);
    expect(base).toMatch(/^ {4}1\talice: Add login page$/m);
    expect(base).not.toContain("local edit");
    expect((await svnCat.run({ path: "app.txt", revision: "1" }, ctx)).split("\n")).toEqual(["    1\talice: Add login page"]);
  });

  it.runIf(hasSvn)("긴 파일은 잘라서 어디부터 더 있는지 알려 준다", async () => {
    const { wc, ctx } = history();
    const big = path.join(wc, "big.txt");
    writeFileSync(big, Array.from({ length: 450 }, (_, i) => `line ${i + 1}`).join("\n") + "\n");
    execFileSync("svn", ["add", "big.txt", "--non-interactive"], { cwd: wc, stdio: "ignore", timeout: 20_000 });
    execFileSync("svn", ["commit", "-m", "big", "--non-interactive"], { cwd: wc, stdio: "ignore", timeout: 20_000 });
    const out = await svnCat.run({ path: "big.txt" }, ctx);
    expect(out.split("\n")).toHaveLength(401);
    expect(out.split("\n").at(-1)).toBe("... (lines 401-450 not shown; use startLine)");
    expect((await svnCat.run({ path: "big.txt", startLine: 440 }, ctx)).split("\n")).toHaveLength(11);
    expect((await svnCat.run({ path: "big.txt", startLine: 10, endLine: 12 }, ctx)).split("\n")).toEqual(["   10\tline 10", "   11\tline 11", "   12\tline 12\n... (lines 13-450 not shown; use startLine)"].join("\n").split("\n"));
  });

  // svn은 경로의 마지막 "@"를 peg 리비전으로 읽는다. 끝에 "@"를 붙여 경로를 닫는다
  it.runIf(hasSvn)("이름에 @가 있는 파일도 읽는다", async () => {
    const { wc, ctx } = history();
    writeFileSync(path.join(wc, "me@home.txt"), "at sign\n");
    execFileSync("svn", ["add", "me@home.txt@", "--non-interactive"], { cwd: wc, stdio: "ignore", timeout: 20_000 });
    execFileSync("svn", ["commit", "-m", "at", "--non-interactive"], { cwd: wc, stdio: "ignore", timeout: 20_000 });
    expect(await svnCat.run({ path: "me@home.txt" }, ctx)).toBe("    1\tat sign");
  });
});

describe("localDate", () => {
  it("서버의 시간대 날짜로 바꾸고, 읽을 수 없으면 빈 글자", () => {
    const iso = "2026-11-20T23:30:00.000000Z";
    const d = new Date(iso);
    expect(localDate(iso)).toBe(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`);
    expect(localDate("")).toBe("");
  });
});

// R141: git과 같이 맞췄다 (R140). svn은 메시지 매칭에 오류 코드(E155007 등)를 함께 써서
// git보다 단단했지만, 코드 없이 문구만 보는 자리가 있어 같은 구멍이 남아 있었다
describe("svn에 넘기는 환경 (R141)", () => {
  it("메시지를 영어로 고정한다 — gettext는 LANGUAGE를 LC_ALL보다 먼저 본다", () => {
    const e = svnEnv({ LANG: "ko_KR.UTF-8", LC_ALL: "ko_KR.UTF-8", LANGUAGE: "ko", PATH: "/usr/bin" });
    expect(e.LC_ALL).toBe("C");
    expect(e.LANG).toBe("C");
    expect(e.LANGUAGE).toBe("");
  });

  it("비밀을 svn에 넘기지 않는다 — 전에는 환경을 통째로 넘겼다 (R7)", () => {
    const e = svnEnv({
      ANTHROPIC_API_KEY: "sk-ant-비밀",
      TELEGRAM_BOT_TOKEN: "토큰",
      PATH: "/usr/bin",
      HOME: "/home/me",
      APPDATA: "C:/Users/me/AppData/Roaming",
    });
    expect(e.ANTHROPIC_API_KEY).toBeUndefined();
    expect(e.TELEGRAM_BOT_TOKEN).toBeUndefined();
    // 자격 증명과 인증서 신뢰가 ~/.subversion(Windows는 %APPDATA%\Subversion)에 있다.
    // 이 둘이 없으면 --non-interactive가 인증을 못 해 서버를 보는 명령이 전부 실패한다
    expect(e.PATH).toBe("/usr/bin");
    expect(e.HOME).toBe("/home/me");
    expect(e.APPDATA).toBe("C:/Users/me/AppData/Roaming");
  });

  // svn+ssh:// 저장소와 프록시 뒤의 회사망. 이게 빠지면 svn_log만 연결 실패로 보인다
  it("svn+ssh와 프록시에 필요한 값은 넘긴다", () => {
    const e = svnEnv({ SVN_SSH: "ssh -i key", SSH_AUTH_SOCK: "/tmp/agent.sock", HTTPS_PROXY: "http://proxy:8080", NODE_OPTIONS: "--require x" });
    expect([e.SVN_SSH, e.SSH_AUTH_SOCK, e.HTTPS_PROXY]).toEqual(["ssh -i key", "/tmp/agent.sock", "http://proxy:8080"]);
    expect(e.NODE_OPTIONS).toBeUndefined(); // --require로 코드를 끼워 넣을 수 있다
  });
});
