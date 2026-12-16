import { afterEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { svnBlame, svnCat, svnDiff, svnInfo, svnLog, svnStatus, svnTools } from "../src/svn.js";
import { tmp } from "./helpers.js";

// 실제 svn으로는 만들기 어려운 경우(서버에 못 닿음, svn이 없음, 이상한 출력)를 svn 실행을 바꿔 끼워 본다
// 모의 출력은 읽기 쉽게 문자열로 쓴다. 실제 run(execFile, encoding: "buffer")처럼 Buffer로 바꿔 돌려준다
const mockRun = vi.hoisted(() => vi.fn());
const asBuffer = (v: unknown) => (typeof v === "string" ? Buffer.from(v) : v);
vi.mock("../src/util.js", async orig => ({
  ...(await orig<typeof import("../src/util.js")>()),
  run: async (...a: unknown[]) => {
    try {
      const r = await mockRun(...a);
      return r && { stdout: asBuffer(r.stdout), stderr: asBuffer(r.stderr) };
    } catch (e: any) {
      if (e && "stderr" in e) e.stderr = asBuffer(e.stderr);
      throw e;
    }
  },
}));
afterEach(() => mockRun.mockReset());

const ctx = { workspaceRoot: tmp("svnmcp-mock-") };
// execFile이 실패하면 stderr를 단 Error를 던진다
const failure = (stderr: string, message = "Command failed: svn ...") => Object.assign(new Error(message), { stderr });
const ok = (stdout: string, stderr = "") => Promise.resolve({ stdout, stderr });
// `svn info --xml`의 리비전 (작업 복사본 것, 또는 -r HEAD일 때 서버 것)
const revision = (n: number) => ok(`<info><entry kind="dir" path="." revision="${n}"></entry></info>`);
const errorOf = (p: Promise<unknown>): Promise<Error> =>
  p.then(
    () => {
      throw new Error("expected the call to fail");
    },
    (e: Error) => e,
  );

describe("svn 오류를 다음 행동을 알려 주는 말로 바꾼다", () => {
  it("서버에 못 닿으면 오프라인으로 되는 도구를 알려 준다", async () => {
    for (const stderr of [
      "svn: E170013: Unable to connect to a repository at URL 'svn://example.invalid/repo'",
      "svn: E215004: No more credentials or we tried too many times.",
      "svn: E999999: authorization failed",
    ]) {
      mockRun.mockRejectedValueOnce(failure(stderr));
      const err = await errorOf(svnLog.run({}, ctx));
      expect(err.message, stderr).toBe(`Could not reach the repository server. svn_status, svn_diff and svn_cat (BASE) work offline.\n${stderr}`);
    }
  });

  it("서버 오류 메시지는 300자, 모르는 오류는 500자까지", async () => {
    mockRun.mockRejectedValueOnce(failure(`svn: E170013: ${"x".repeat(1000)}`));
    const conn = (await errorOf(svnLog.run({}, ctx))).message;
    expect(conn.split("\n")[1]).toHaveLength(300);
    mockRun.mockRejectedValueOnce(failure(`  svn: E123: ${"y".repeat(1000)}\n`));
    const other = (await errorOf(svnDiff.run({}, ctx))).message;
    expect(other).toHaveLength(500);
    expect(other.startsWith("svn: E123: yyy")).toBe(true); // 앞의 공백은 뺀다
  });

  it("svn이 없으면 설치하라고 알려 준다", async () => {
    mockRun.mockRejectedValueOnce(Object.assign(new Error("spawn svn ENOENT"), { code: "ENOENT" }));
    await expect(svnStatus.run({}, ctx)).rejects.toThrow("svn command not found. A Subversion command-line client must be on PATH.");
    // execFile은 실행 자체가 실패해도 빈 stderr(Buffer)를 단다. 빈 Buffer도 참이라 길이로 봐야 메시지가 남는다
    mockRun.mockRejectedValueOnce(Object.assign(new Error("spawn svn ENOENT"), { code: "ENOENT", stderr: "" }));
    await expect(svnStatus.run({}, ctx)).rejects.toThrow("svn command not found.");
  });

  it("작업 복사본이 아니면 — 실패로 끝나든, 경고만 하고 0으로 끝나든", async () => {
    const NOT_WC = "Not an SVN working copy. The svn tools cannot be used in this folder.";
    mockRun.mockRejectedValueOnce(failure("svn: E155007: '/x' is not a working copy"));
    await expect(svnLog.run({}, ctx)).rejects.toThrow(NOT_WC);
    mockRun.mockReturnValueOnce(ok("", "svn: warning: W155007: '/x' is not a working copy"));
    await expect(svnStatus.run({}, ctx)).rejects.toThrow(NOT_WC);
    // info --xml에 entry가 없을 때도
    mockRun.mockReturnValueOnce(ok("<?xml version=\"1.0\"?><info></info>"));
    await expect(svnInfo.run({}, ctx)).rejects.toThrow(NOT_WC);
  });

  it("svn에 주는 인자: 옵션이 먼저, --non-interactive, 그다음 -- 와 경로", async () => {
    mockRun.mockReturnValueOnce(ok(""));
    await svnStatus.run({ path: "src/a b.txt" }, ctx);
    const [cmd, args, opts] = mockRun.mock.calls[0]!;
    expect(cmd).toBe("svn");
    expect(args).toEqual(["status", "--xml", "--non-interactive", "--", "src/a b.txt"]);
    expect(opts).toMatchObject({ cwd: ctx.workspaceRoot, env: { LC_ALL: "C.UTF-8", LANG: "C.UTF-8", LANGUAGE: "" } });
  });

  it("svn_log: 필터가 없으면 count만큼, 있으면 최근 1000개를 읽어 여기서 거른다", async () => {
    mockRun.mockReturnValue(ok("<log></log>"));
    await svnLog.run({ count: 7 }, ctx);
    expect(mockRun.mock.calls[0]![1]).toEqual(["log", "--xml", "-r", "HEAD:1", "-l7", "--non-interactive"]);
    mockRun.mockClear();
    await svnLog.run({ count: 7, author: "a" }, ctx);
    expect(mockRun.mock.calls[0]![1]).toEqual(["log", "--xml", "-r", "HEAD:1", "-l1000", "--non-interactive"]);
  });

  // 1000개를 다 봤는데 모자라면, 더 오래된 커밋은 안 봤다고 알린다
  it("svn_log: 1000개를 다 보고도 모자라면 범위를 좁히라고 알린다", async () => {
    const entry = (r: number) => `<logentry revision="${r}"><author>bob</author><date>2026-11-01T03:00:00.000000Z</date><msg>m</msg></logentry>`;
    const xml = `<log>${Array.from({ length: 1000 }, (_, i) => entry(2000 - i)).join("")}</log>`;
    mockRun.mockImplementation(async (_c: string, args: string[]) => (args[0] === "log" ? { stdout: xml, stderr: "" } : { stdout: '<info><entry revision="2000"></entry></info>', stderr: "" }));
    const NOTE = "(searched only the latest 1000 commits in this range; narrow it with since/until to look further back)";
    expect(await svnLog.run({ author: "alice" }, ctx)).toBe(`(no matching commits)\n${NOTE}`);
    expect((await svnLog.run({ author: "bob", count: 3 }, ctx)).split("\n")).toHaveLength(3); // 찾았으면 안내 없음
    // 999개면 범위 안의 커밋을 다 본 것이다
    const short = `<log>${Array.from({ length: 999 }, (_, i) => entry(2000 - i)).join("")}</log>`;
    mockRun.mockImplementation(async (_c: string, args: string[]) => (args[0] === "log" ? { stdout: short, stderr: "" } : { stdout: '<info><entry revision="2000"></entry></info>', stderr: "" }));
    expect(await svnLog.run({ author: "alice" }, ctx)).toBe("(no matching commits)");
  });

  it("svn_info: 서버 HEAD를 못 읽어도 로컬에서 아는 것은 보여 준다", async () => {
    mockRun
      .mockReturnValueOnce(
        ok(`<info><entry kind="dir" path="." revision="12"><url>svn://example.invalid/repo/trunk</url>
<repository><root>svn://example.invalid/repo</root></repository>
<commit revision="10"><author>bob</author><date>2026-11-01T03:00:00.000000Z</date></commit></entry></info>`),
      )
      .mockRejectedValueOnce(failure("svn: E170013: Unable to connect\nsecond line"));
    const out = (await svnInfo.run({}, ctx)).split("\n");
    expect(out.slice(0, 4)).toEqual(["url: svn://example.invalid/repo/trunk", "repository root: svn://example.invalid/repo", "path in repository: /trunk", "working copy revision: r12"]);
    expect(out[4]).toMatch(/^last changed: r10 2026-1[01]-\d\d bob$/);
    expect(out[5]).toBe("server HEAD: unknown (Could not reach the repository server. svn_status, svn_diff and svn_cat (BASE) work offline.)");
  });

  it("svn_info: 저장소 루트 자체면 경로는 /, 루트를 모르면 그 줄들을 뺀다", async () => {
    const info = (inner: string) => ok(`<info><entry path="." revision="3">${inner}<commit revision="3"><author>a</author><date>2026-11-01T03:00:00Z</date></commit></entry></info>`);
    mockRun.mockReturnValueOnce(info("<url>file:///r</url><repository><root>file:///r</root></repository>")).mockReturnValueOnce(revision(3));
    expect(await svnInfo.run({}, ctx)).toContain("path in repository: /\n");
    mockRun.mockReturnValueOnce(info("<url>file:///r</url>")).mockReturnValueOnce(revision(3));
    const out = await svnInfo.run({}, ctx);
    expect(out).not.toContain("repository root");
    expect(out).toContain("server HEAD: r3 — up to date");
  });

  it("svn_blame: 커밋 정보가 없는 줄은 (uncommitted)", async () => {
    mockRun.mockImplementation(async (_c: string, args: string[]) =>
      args[0] === "blame"
        ? { stdout: `<blame><target><entry line-number="1"><commit revision="4"><author>al</author><date>2026-11-01T03:00:00Z</date></commit></entry><entry line-number="2"></entry></target></blame>`, stderr: "" }
        : { stdout: "one\ntwo\n", stderr: "" },
    );
    const lines = (await svnBlame.run({ path: "a.txt" }, ctx)).split("\n");
    expect(lines[0]).toMatch(/^ {4}1 r4 al 2026-1[01]-\d\d \| one$/);
    expect(lines[1]).toBe("    2 (uncommitted)    | two");
  });
});

describe("svn XML 읽기 (모의 출력)", () => {
  it("svn_status: 모든 상태 글자, Windows의 \\ 경로, 모르는 상태는 ?", async () => {
    const items = ["modified", "added", "deleted", "replaced", "conflicted", "unversioned", "missing", "obstructed", "ignored", "external", "normal", "weird"];
    const xml = items.map((it, i) => `<entry path="d\\f${i}&quot;.txt"><wc-status item="${it}" props="${i === 10 ? "modified" : "none"}"></wc-status></entry>`).join("");
    mockRun.mockReturnValueOnce(ok(`<status><target path=".">${xml}</target></status>`));
    expect((await svnStatus.run({}, ctx)).split("\n")).toEqual([
      'M  d/f0".txt (modified)', 'A  d/f1".txt (added)', 'D  d/f2".txt (deleted)', 'R  d/f3".txt (replaced)',
      'C  d/f4".txt (conflicted)', '?  d/f5".txt', '!  d/f6".txt (missing)', '~  d/f7".txt (obstructed)',
      'I  d/f8".txt (ignored)', 'X  d/f9".txt (external)', ' M d/f10".txt (normal)', '?  d/f11".txt (weird)',
    ]);
    // path·item이 없는 entry도 죽지 않는다
    mockRun.mockReturnValueOnce(ok("<status><entry><wc-status></wc-status></entry></status>"));
    expect(await svnStatus.run({}, ctx)).toBe("?  ? ()");
  });

  it("svn_status: 200줄이 넘으면 자르고 path로 좁히라고 한다", async () => {
    const xml = Array.from({ length: 205 }, (_, i) => `<entry path="f${i}"><wc-status item="added"></wc-status></entry>`).join("");
    mockRun.mockReturnValueOnce(ok(`<status>${xml}</status>`));
    const out = (await svnStatus.run({}, ctx)).split("\n");
    expect(out).toHaveLength(201);
    expect(out.at(-1)).toBe("... (5 more lines; narrow it with path)");
  });

  it("path '.'은 svn에 '.'으로 간다", async () => {
    mockRun.mockReturnValueOnce(ok(""));
    await svnStatus.run({ path: "." }, ctx);
    expect(mockRun.mock.calls[0]![1]).toEqual(["status", "--xml", "--non-interactive", "--", "."]);
  });

  it("svn_log: CRLF 메시지(Windows)도 첫 줄만", async () => {
    mockRun.mockReturnValueOnce(ok('<log><logentry revision="3"><author>a</author><date>2026-11-01T03:00:00Z</date><msg>Title\r\nbody\r\n</msg></logentry></log>')).mockReturnValueOnce(revision(3));
    expect(await svnLog.run({}, ctx)).toMatch(/^r3 \S+ a Title$/);
  });

  it("svn_log: 빠진 필드는 ?·빈 값으로", async () => {
    mockRun.mockReturnValueOnce(ok("<log><logentry></logentry></log>")).mockReturnValueOnce(revision(0));
    expect(await svnLog.run({}, ctx)).toBe("r?  ? ");
  });

  it("svn_log: 1000번째에서 count를 채우면 안내가 붙지 않는다", async () => {
    const entry = (r: number, who: string) => `<logentry revision="${r}"><author>${who}</author><date>2026-11-01T03:00:00Z</date><msg>m</msg></logentry>`;
    const xml = `<log>${Array.from({ length: 1000 }, (_, i) => entry(2000 - i, i === 999 ? "zed" : "bob")).join("")}</log>`;
    mockRun.mockImplementation(async (_c: string, args: string[]) => (args[0] === "log" ? { stdout: xml, stderr: "" } : { stdout: '<info><entry revision="2000"></entry></info>', stderr: "" }));
    expect(await svnLog.run({ author: "zed", count: 1 }, ctx)).toMatch(/^r1001 \S+ zed m$/);
  });

  it("svn_info: 루트·커밋 정보가 없으면 그 줄은 빼거나 ?로", async () => {
    mockRun.mockReturnValueOnce(ok('<info><entry revision="7"></entry></info>')).mockReturnValueOnce(revision(9));
    expect(await svnInfo.run({}, ctx)).toBe(
      [
        "url: ?",
        "working copy revision: r7",
        "last changed: r?  ?",
        "server HEAD: r9 — working copy is behind; repository revisions after r7 are not in the local files (svn log shows them)",
      ].join("\n"),
    );
  });

  it("svn_blame: 작성자·날짜가 빠진 커밋", async () => {
    mockRun.mockImplementation(async (_c: string, args: string[]) =>
      args[0] === "blame"
        ? { stdout: `<blame><entry line-number="1"><commit revision="2"></commit></entry></blame>`, stderr: "" }
        : { stdout: "x\n", stderr: "" },
    );
    expect(await svnBlame.run({ path: "a.txt" }, ctx)).toBe("    1 r2 ?  | x");
  });

  it("형식 오류 메시지가 고칠 방법을 알려 준다", () => {
    const msg = (r: { success: boolean; error?: { issues: { message: string }[] } }) => r.error?.issues[0]?.message;
    expect(msg(svnLog.input.safeParse({ since: "x" }))).toBe("Use YYYY-MM-DD");
    expect(msg(svnDiff.input.safeParse({ revision: "-x" }))).toBe("Use a revision number, HEAD, BASE, COMMITTED, PREV, or {YYYY-MM-DD}");
  });
});

// svn 1.8도 아직 흔하다 (Windows의 오래된 TortoiseSVN). 1.9 이후에 생긴 옵션을 쓰면 그 PC에서 도구가 실패한다.
// --show-item(1.9+)을 써서 svn 1.8.17에서 svn_log가 통째로 실패한 적이 있다
describe("svn 1.8에서도 도는 옵션만 쓴다", () => {
  it("도구 여섯이 svn에 주는 옵션은 모두 1.8에 있다", async () => {
    mockRun.mockImplementation(async (_c: string, args: string[]) => ({
      stdout: args[0] === "info" ? '<info><entry revision="5"><url>file:///r</url></entry></info>' : args[0] === "log" ? "<log></log>" : "",
      stderr: "",
    }));
    await svnStatus.run({}, ctx);
    await svnDiff.run({ revision: "3" }, ctx);
    await svnLog.run({ author: "a", since: "2026-11-01", until: "2026-11-30" }, ctx);
    await svnInfo.run({}, ctx);
    await svnBlame.run({ path: "a.txt", revision: "HEAD" }, ctx);
    await svnCat.run({ path: "a.txt" }, ctx);
    const used = new Set(mockRun.mock.calls.flatMap(c => (c[1] as string[]).filter(a => a.startsWith("-") && a !== "--").map(a => a.replace(/^-l\d+$/, "-l"))));
    // svn 1.8.17에 있는 옵션. 새 옵션을 쓰려면 1.8에 있는지 확인하고 여기에 더한다
    expect([...used].sort()).toEqual(["--internal-diff", "--non-interactive", "--xml", "-l", "-r"]);
  });
});

// 도구 이름·설명·입력 스키마는 모델이 보는 계약이다. 바꾸면 스냅숏이 알려 준다 (npx vitest -u로 갱신)
describe("도구 정의", () => {
  it("이름, 설명, 입력 스키마", () => {
    expect(svnTools.map(t => ({ name: t.name, description: t.description, input: z.toJSONSchema(t.input) }))).toMatchSnapshot();
  });
});
