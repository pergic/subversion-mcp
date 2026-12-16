import { z } from "zod";
import { safeEnv } from "./env.js";
import { safePath, toPosix } from "./paths.js";
import { defineTool, type ToolContext } from "./types.js";
import { run, truncateLines } from "./util.js";

// R104: SVN 작업 복사본용 읽기 도구. git 도구는 거기서 전부 던진다(`not a git repository`).
//
// 인코딩이 이 파일의 설계를 정했다 (2026-11-26에 실제 작업 복사본에서 측정):
// svn은 자기 메시지를 시스템 코드페이지로 낸다. 한국어 Windows에서 CP949로 나와 UTF-8로 읽으면 깨진다
// ("리비전 7806" → "������ 7806"). `LANG=C`는 메시지만 영어로 바꾸고 커밋 메시지는 그대로 깨졌다.
//   - status·log: `--xml`을 쓴다. svn의 XML 출력은 **항상 UTF-8**이다 (커밋 메시지·한글 경로까지 제대로 온다)
//   - diff: XML이 없다. `LC_ALL=C`로 헤더를 영어 ASCII로 만들고, 내용은 원본 바이트를 그대로 흘린다
//     (이 레포의 비ASCII 소스 2,590개가 전부 UTF-8이어서 그대로 읽힌다. CP949 레포라면 깨진다 — 한계)
//
// `~/.subversion/config`의 `diff-cmd`는 외부 프로그램을 실행한다 → `--internal-diff`로 끈다 (R41과 같은 이유).
// `--non-interactive`는 자격 증명 프롬프트에서 멈추지 않게 한다 (git의 `GIT_TERMINAL_PROMPT=0`과 같은 뜻).
const SAFE = ["--non-interactive"];
// R141: git과 같이 맞춘다 (R140).
//
// 전에는 부모 환경 전체를 펼친 위에 LC_ALL·LANG만 C로 덮어썼다. 두 군데가 아쉬웠다.
//  - **환경을 통째로 넘겼다.** API 키와 토큰까지 svn에 갔다 (R7)
//  - **`LANGUAGE`를 끄지 않았다.** gettext는 `LANGUAGE`를 `LC_ALL`보다 **먼저** 본다 —
//    `LANGUAGE=ko`면 `LC_ALL=C`를 줘도 한국어로 말한다 (R140에서 git이 그렇게 깨졌다)
//
// 여기서 메시지 매칭이 오류 코드(E155007 등)를 **함께** 보기 때문에 git보다는 단단했지만,
// 코드 없이 문구만 보는 자리(`Unable to connect`)가 있어 같은 구멍이 남아 있었다.
//
// svn이 일하는 데 필요한 것은 safeEnv의 허용 목록에 있다: PATH, 그리고 HOME·APPDATA
// (`~/.subversion`의 자격 증명과 인증서 신뢰). svn+ssh면 SVN_SSH·SSH_AUTH_SOCK, 프록시면 HTTP(S)_PROXY도 넘긴다
export function svnEnv(env: NodeJS.ProcessEnv = process.env): NodeJS.ProcessEnv {
  return { ...safeEnv(env), LC_ALL: "C", LANG: "C", LANGUAGE: "" };
}

const NOT_WC = "svn 작업 복사본이 아니다. 이 작업 폴더에서는 svn 도구를 쓸 수 없다";

// targets를 따로 받는다: `--` 뒤에는 어떤 옵션도 올 수 없어서 SAFE를 그 앞에 끼워야 한다
// (처음엔 `[...args, ...SAFE]`로 썼다가 `'…/--non-interactive' is not under version control`을 봤다)
async function svn(ctx: ToolContext, args: string[], targets: string[] = []) {
  let stdout: string;
  let stderr: string;
  try {
    const r = await run("svn", [...args, ...SAFE, ...targets], { cwd: ctx.workspaceRoot, maxBuffer: 20_000_000, env: svnEnv() });
    stdout = r.stdout;
    stderr = r.stderr;
  } catch (e: any) {
    const msg = String(e.stderr || e.message).trim();
    if (/E155007|is not a working copy/i.test(msg)) throw new Error(NOT_WC);
    if (/E170013|E215004|Unable to connect|authorization failed/i.test(msg)) {
      throw new Error(`저장소에 연결하지 못했다 (svn_log는 서버가 필요하다). svn_status·svn_diff는 로컬이라 쓸 수 있다\n${msg.slice(0, 300)}`);
    }
    if (/ENOENT/i.test(msg)) throw new Error("svn 명령을 찾을 수 없다. Subversion 클라이언트가 설치되어 있어야 한다");
    throw new Error(msg.slice(0, 500));
  }
  // 작업 복사본이 아니면 `svn status`는 **경고만 내고 종료코드 0**으로 빈 결과를 준다(W155007).
  // 그대로 두면 "(변경 없음)"으로 보여 "변경이 없다"고 오해하게 된다 — 경고도 에러로 올린다
  if (/W155007|is not a working copy/i.test(stderr)) throw new Error(NOT_WC);
  return stdout;
}

// XML 엔티티를 되돌린다. svn은 경로·커밋 메시지를 이스케이프해서 넣는다
const unxml = (s: string) =>
  s.replaceAll("&lt;", "<").replaceAll("&gt;", ">").replaceAll("&quot;", '"').replaceAll("&apos;", "'").replaceAll("&amp;", "&");
const tag = (xml: string, name: string): string | undefined => {
  const m = new RegExp(`<${name}(?:\\s[^>]*)?>([\\s\\S]*?)</${name}>`).exec(xml);
  return m ? unxml(m[1]!) : undefined;
};
const attr = (xml: string, name: string): string | undefined => {
  const m = new RegExp(`\\b${name}="([^"]*)"`).exec(xml);
  return m ? unxml(m[1]!) : undefined;
};

// 경로는 작업 폴더 안인지 검사한다. "-"로 시작하는 값이 옵션으로 해석되지 않게 "--" 뒤에 둔다 (R4)
const target = (ctx: ToolContext, p?: string) => (p ? ["--", toPosix(safePath(ctx.workspaceRoot, "."), safePath(ctx.workspaceRoot, p)) || "."] : []);

// svn status의 item 값 → 한 글자. git status --short와 같은 모양으로 보여 준다
const MARK: Record<string, string> = {
  modified: "M", added: "A", deleted: "D", replaced: "R", conflicted: "C",
  unversioned: "?", missing: "!", obstructed: "~", ignored: "I", external: "X", normal: " ",
};

export const svnStatus = defineTool({
  name: "svn_status",
  description:
    "SVN 작업 복사본에서 커밋하지 않은 변경 파일 목록을 본다. '지금 뭘 고치고 있었지?', '변경 사항 있어?'에 쓴다. 서버를 타지 않아 빠르다. 내용은 svn_diff로 본다.",
  input: z.object({
    path: z.string().optional().describe("이 폴더·파일만 본다. 작업 폴더 기준 상대 경로"),
  }),
  async run({ path }, ctx) {
    const out = await svn(ctx, ["status", "--xml"], target(ctx, path));
    const lines: string[] = [];
    for (const m of out.matchAll(/<entry\b[\s\S]*?<\/entry>/g)) {
      const entry = m[0];
      const p = attr(entry, "path") ?? "?";
      const item = attr(entry, "item") ?? "";
      const props = attr(entry, "props");
      lines.push(`${MARK[item] ?? "?"}${props === "modified" ? "M" : " "} ${p.replaceAll("\\", "/")}${item === "unversioned" ? "" : ` (${item})`}`);
    }
    return lines.length ? truncateLines(lines.join("\n"), 200, "path로 폴더를 좁혀라") : "(변경 없음)";
  },
});

export const svnLog = defineTool({
  name: "svn_log",
  description:
    "SVN 최근 커밋 목록(리비전, 날짜, 작성자, 메시지)을 서버에서 본다. 최근 변경 요약이나 특정 파일의 이력 확인에 쓴다. 저장소 서버가 필요하다 — 연결이 안 되면 svn_status·svn_diff만 쓴다. 서버의 최신 커밋까지 보이고, 작업 복사본에 아직 받지 않은(svn update 전) 커밋에는 표시가 붙는다.",
  input: z.object({
    count: z.number().int().min(1).max(50).optional().describe("가져올 커밋 수. 기본 10, 최대 50"),
    path: z.string().optional().describe("이 파일·폴더를 바꾼 커밋만. 작업 폴더 기준 상대 경로"),
  }),
  async run({ count = 10, path }, ctx) {
    // R158: 서버의 최신(HEAD)부터 본다. `svn log`는 리비전을 안 주면 작업 복사본이 받아 둔 리비전(BASE)까지만
    // 보여 준다 — Windows에서 "최근 커밋"을 물었더니 어제·오늘 올린 커밋이 빠졌다 (2026-12-16 사용자).
    // 사람이 "최근 커밋"을 물으면 뜻하는 것은 서버의 최근이다
    const out = await svn(ctx, ["log", "--xml", "-r", "HEAD:1", `-l${count}`], target(ctx, path));
    // 받아 둔 리비전은 로컬에서 읽는다 (서버에 묻지 않는다). 그보다 새 커밋은 작업 복사본의 파일에 아직 없다 —
    // 그걸 모르면 "r7835에서 고친 코드"를 작업 폴더에서 찾다가 못 찾는다
    const base = Number((await svn(ctx, ["info", "--show-item", "revision"], target(ctx, path))).trim()) || 0;
    const entries: string[] = [];
    for (const m of out.matchAll(/<logentry\b[\s\S]*?<\/logentry>/g)) {
      const e = m[0];
      const rev = attr(e, "revision") ?? "?";
      const date = (tag(e, "date") ?? "").slice(0, 10);
      const author = tag(e, "author") ?? "?";
      const msg = (tag(e, "msg") ?? "").trim().split("\n")[0] ?? "";
      entries.push(`r${rev} ${date} ${author} ${msg}${base && Number(rev) > base ? " (작업 복사본에 아직 없음)" : ""}`);
    }
    if (!entries.length) return "(커밋 없음)";
    const behind = entries.some(e => e.endsWith("(작업 복사본에 아직 없음)"));
    return behind ? `${entries.join("\n")}\n(작업 복사본은 r${base}까지 받아 둠. 그 뒤 커밋의 코드는 svn update 전이라 작업 폴더에 없다)` : entries.join("\n");
  },
});

const MAX_DIFF_LINES = 300;

// 리비전은 숫자·HEAD·BASE·날짜만. "-"로 시작하는 값이 옵션이 되지 않게 형식을 고정한다 (R4)
const rev = z
  .string()
  .regex(/^(\d+|HEAD|BASE|COMMITTED|PREV|\{\d{4}-\d{2}-\d{2}\})$/, "리비전 번호, HEAD·BASE·COMMITTED·PREV, 또는 {YYYY-MM-DD}만 허용");

export const svnDiff = defineTool({
  name: "svn_diff",
  description:
    "SVN 변경 내용을 diff로 본다. 기본은 커밋하지 않은 변경(서버를 타지 않는다). revision을 주면 그 리비전과 지금을 비교한다. path로 범위를 좁힌다.",
  input: z.object({
    revision: rev.optional().describe("이 리비전과 작업 복사본을 비교. 예: 7800, HEAD, {2026-11-01}"),
    path: z.string().optional().describe("작업 폴더 기준 상대 경로"),
  }),
  async run({ revision, path }, ctx) {
    const out = await svn(ctx, ["diff", "--internal-diff", ...(revision ? ["-r", revision] : [])], target(ctx, path));
    return truncateLines(out, MAX_DIFF_LINES, "path로 파일을 좁혀라") || "(변경 없음)";
  },
});

export const svnTools = [svnStatus, svnLog, svnDiff];
