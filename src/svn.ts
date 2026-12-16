import { z } from "zod";
import { decodeText, encodingInput, NOT_UTF8_NOTE, type Encoding } from "./encoding.js";
import { safeEnv } from "./env.js";
import { safePath, toPosix } from "./paths.js";
import { defineTool, type ToolContext } from "./types.js";
import { run, truncateLines } from "./util.js";

// Read-only tools for an SVN working copy, built and used daily against a large working copy on Windows.
//
// Encoding shaped this file. svn prints its own messages in the system code page — on Korean Windows that is
// CP949, which comes out garbled when read as UTF-8. LANG=C only made the messages English; commit messages
// stayed garbled. So:
//   - status, log, info, blame: use --xml. svn's XML output is always UTF-8 (commit messages and paths included)
//   - diff, cat: no XML. The C locale makes the headers English ASCII; file content comes back as raw bytes,
//     decoded line by line as UTF-8 or the `encoding` the caller names (encoding.ts)
//
// `diff-cmd` in ~/.subversion/config runs an external program → --internal-diff turns it off.
// --non-interactive keeps svn from waiting on a credential prompt nobody can answer.
const SAFE = ["--non-interactive"];

// Do not hand the whole parent environment to svn: an MCP client may pass its own environment,
// API keys included. safeEnv keeps an allow-list (PATH, HOME/APPDATA for ~/.subversion credentials,
// SVN_SSH/SSH_AUTH_SOCK for svn+ssh, proxy variables). LANGUAGE must be cleared too: gettext reads it
// *before* LC_ALL, so LANGUAGE=ko keeps svn talking Korean even with LC_ALL=C.
// C.UTF-8, not plain C: on Linux svn converts file names through the locale, and under C a single
// non-ASCII name in the working copy made status and diff fail with E000022 (found by the first Linux CI run).
// Messages stay English (the C locale's). macOS svn uses UTF-8 names either way; Windows ignores LC_ALL
export function svnEnv(env: NodeJS.ProcessEnv = process.env): NodeJS.ProcessEnv {
  return { ...safeEnv(env), LC_ALL: "C.UTF-8", LANG: "C.UTF-8", LANGUAGE: "" };
}

const NOT_WC = "Not an SVN working copy. The svn tools cannot be used in this folder.";

// targets are separate: nothing may follow `--` as an option, so SAFE has to go before it
// (written as [...args, ...SAFE] once, svn answered "'…/--non-interactive' is not under version control")
// Output comes back as bytes: diff and cat carry file content in whatever encoding the file uses (see encoding.ts)
async function svnBytes(ctx: ToolContext, args: string[], targets: string[] = []): Promise<Buffer> {
  let stdout: Buffer;
  let stderr: string;
  try {
    const r = await run("svn", [...args, ...SAFE, ...targets], {
      cwd: ctx.workspaceRoot,
      maxBuffer: 20_000_000,
      env: svnEnv(),
      encoding: "buffer",
    });
    stdout = r.stdout;
    stderr = r.stderr.toString();
  } catch (e: any) {
    // An empty stderr Buffer is truthy: check the length, or a spawn error (ENOENT) loses its message
    const msg = (e.stderr?.length ? e.stderr.toString() : String(e.message)).trim();
    if (/E155007|is not a working copy/i.test(msg)) throw new Error(NOT_WC);
    if (/E170013|E215004|Unable to connect|authorization failed/i.test(msg)) {
      throw new Error(
        `Could not reach the repository server. svn_status, svn_diff and svn_cat (BASE) work offline.\n${msg.slice(0, 300)}`,
      );
    }
    if (/ENOENT/i.test(msg)) throw new Error("svn command not found. A Subversion command-line client must be on PATH.");
    throw new Error(msg.slice(0, 500));
  }
  // Outside a working copy `svn status` only *warns* and exits 0 with empty output (W155007).
  // Left alone that reads as "no changes" — raise it as an error instead
  if (/W155007|is not a working copy/i.test(stderr)) throw new Error(NOT_WC);
  return stdout;
}

// XML and --show-item style output: always UTF-8
const svn = async (ctx: ToolContext, args: string[], targets: string[] = []) => (await svnBytes(ctx, args, targets)).toString("utf8");

// File content in the encoding asked for, with a note when it was not UTF-8 and no encoding was given
async function svnText(ctx: ToolContext, args: string[], targets: string[], encoding?: Encoding) {
  const { text, notUtf8 } = decodeText(await svnBytes(ctx, args, targets), encoding);
  return { text, note: notUtf8 && !encoding ? `\n${NOT_UTF8_NOTE}` : "" };
}

// svn escapes paths and messages in its XML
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

// The revision of `svn info --xml` (the working copy's, or the server's with -r HEAD).
// Not `svn info --show-item revision`: --show-item is svn 1.9+, and 1.8 clients are still common on Windows
// (with 1.8, svn_log failed outright and svn_info could not read HEAD — found on a real 1.8.17 install)
async function infoRevision(ctx: ToolContext, path: string | undefined, revision?: string) {
  const xml = await svn(ctx, ["info", "--xml", ...(revision ? ["-r", revision] : [])], target(ctx, path));
  return Number(attr(/<entry\b[^>]*>/.exec(xml)?.[0] ?? "", "revision")) || 0;
}

// Paths must stay inside the working folder (safePath also blocks .env, keys, .git).
// They go after `--` so a value starting with "-" can never become an option.
// svn reads the last "@" in a path as a peg revision — "a@b.txt" would mean "a" at revision "b.txt".
// A trailing "@" ends the path explicitly
const target = (ctx: ToolContext, p?: string) => {
  if (!p) return [];
  const rel = toPosix(safePath(ctx.workspaceRoot, "."), safePath(ctx.workspaceRoot, p)) || ".";
  return ["--", rel.includes("@") ? `${rel}@` : rel];
};

// Commit dates are UTC in svn's XML. Show them in the server's local time zone —
// a 08:30 commit in Seoul is still "today" there, not yesterday in UTC
export const localDate = (iso: string) => {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
};

// Revisions: numbers, keywords, or {YYYY-MM-DD}. A fixed shape so nothing starting with "-" gets through
const rev = z
  .string()
  .regex(/^(\d+|HEAD|BASE|COMMITTED|PREV|\{\d{4}-\d{2}-\d{2}\})$/, "Use a revision number, HEAD, BASE, COMMITTED, PREV, or {YYYY-MM-DD}");
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use YYYY-MM-DD");
const relPath = (what: string) => z.string().describe(`${what}, relative to the working copy root (use /)`);

// svn status item → one letter, shaped like `git status --short`
const MARK: Record<string, string> = {
  modified: "M", added: "A", deleted: "D", replaced: "R", conflicted: "C",
  unversioned: "?", missing: "!", obstructed: "~", ignored: "I", external: "X", normal: " ",
};

export const svnStatus = defineTool({
  name: "svn_status",
  description:
    "List uncommitted changes in the SVN working copy (modified, added, deleted, unversioned files). Use it for 'what was I changing?' or 'are there local changes?'. Local only, no server access. See the content of a change with svn_diff.",
  input: z.object({
    path: relPath("Only this file or folder").optional(),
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
    return lines.length ? truncateLines(lines.join("\n"), 200, "narrow it with path") : "(no changes)";
  },
});

// With filters, svn's -l counts commits *before* filtering (`-l 2 --search alice` can return one),
// and --search matches whole fields, not substrings. So filters scan a window of recent commits and
// match here. The window keeps a large repository (tens of thousands of revisions) from being read whole
const SCAN = 1000;
const NOT_PULLED = "(not in working copy yet)";

// The day after D, for an inclusive `until`. svn's {D} means "as of D 00:00"
const nextDay = (d: string) => {
  const t = new Date(`${d}T00:00:00`);
  t.setDate(t.getDate() + 1);
  return localDate(t.toISOString());
};

export const svnLog = defineTool({
  name: "svn_log",
  description:
    "List commits (revision, date, author, message) from the repository server, newest first. Use it to summarize recent changes, see a file's history, or find who committed what and when. Shows the server's latest commits; ones newer than the working copy (not yet `svn update`d) are marked, because their code is not in the local files yet. Needs the server — if it is unreachable, use svn_status and svn_diff.",
  input: z.object({
    count: z.number().int().min(1).max(100).optional().describe("How many commits to return. Default 10, max 100"),
    path: relPath("Only commits that touched this file or folder").optional(),
    author: z.string().min(1).max(100).optional().describe("Only commits by this author (case-insensitive, partial match)"),
    query: z.string().min(1).max(200).optional().describe("Only commits whose message contains this text (case-insensitive)"),
    since: day.optional().describe("Only commits on or after this day, YYYY-MM-DD"),
    until: day.optional().describe("Only commits on or before this day, YYYY-MM-DD"),
  }),
  async run({ count = 10, path, author, query, since, until }, ctx) {
    const filtered = Boolean(author || query || since || until);
    // Start from the server's HEAD. Without -r, `svn log` stops at the working copy's BASE revision:
    // asked for "recent commits", it left out what teammates committed since the last update.
    // When someone asks for recent commits they mean the server's
    const range = `${until ? `{${nextDay(until)}}` : "HEAD"}:${since ? `{${since}}` : "1"}`;
    const out = await svn(ctx, ["log", "--xml", "-r", range, `-l${filtered ? SCAN : count}`], target(ctx, path));
    // BASE comes from local metadata (no server call). Newer commits are not in the local files —
    // without that note an agent goes looking for "the code changed in r1205" and cannot find it
    const base = await infoRevision(ctx, path);
    const a = author?.toLowerCase();
    const q = query?.toLowerCase();
    const entries: string[] = [];
    let scanned = 0;
    for (const m of out.matchAll(/<logentry\b[\s\S]*?<\/logentry>/g)) {
      scanned++;
      const e = m[0];
      const revision = attr(e, "revision") ?? "?";
      const date = localDate(tag(e, "date") ?? "");
      const who = tag(e, "author") ?? "?";
      // Windows svn prints multi-line messages with CRLF
      const msg = (tag(e, "msg") ?? "").trim();
      // {D} bounds are "as of D 00:00", which can pull in one commit from the day before — check the date here too
      if (since && date < since) continue;
      if (until && date > until) continue;
      if (a && !who.toLowerCase().includes(a)) continue;
      if (q && !msg.toLowerCase().includes(q)) continue;
      entries.push(`r${revision} ${date} ${who} ${msg.split(/\r?\n/)[0]}${base && Number(revision) > base ? ` ${NOT_PULLED}` : ""}`);
      if (entries.length === count) break;
    }
    const notes: string[] = [];
    if (entries.some(e => e.endsWith(NOT_PULLED))) {
      notes.push(`(working copy is at r${base}; code from later commits is not in the local files until svn update)`);
    }
    if (filtered && scanned === SCAN && entries.length < count) {
      notes.push(`(searched only the latest ${SCAN} commits in this range; narrow it with since/until to look further back)`);
    }
    if (!entries.length) return ["(no matching commits)", ...notes].join("\n");
    return [...entries, ...notes].join("\n");
  },
});

const MAX_DIFF_LINES = 300;

export const svnDiff = defineTool({
  name: "svn_diff",
  description:
    "Show changes as a unified diff. By default: uncommitted local changes (no server access). With revision: compare that revision with the working copy. Narrow it with path. If the files use a legacy encoding (non-UTF-8 lines show as \uFFFD), pass encoding.",
  input: z.object({
    revision: rev.optional().describe("Compare this revision with the working copy. e.g. 1200, HEAD, {2026-11-01}"),
    path: relPath("Only this file or folder").optional(),
    encoding: encodingInput,
  }),
  async run({ revision, path, encoding }, ctx) {
    const { text, note } = await svnText(ctx, ["diff", "--internal-diff", ...(revision ? ["-r", revision] : [])], target(ctx, path), encoding);
    const out = truncateLines(text, MAX_DIFF_LINES, "narrow it with path");
    return out ? out + note : "(no changes)";
  },
});

export const svnInfo = defineTool({
  name: "svn_info",
  description:
    "Show where the working copy points (repository URL, branch path) and how up to date it is: the revision it was updated to, and how many commits the server has beyond that. Use it first when unsure which branch this is, or whether local files are behind the server.",
  input: z.object({
    path: relPath("A file or folder to describe instead of the root").optional(),
  }),
  async run({ path }, ctx) {
    const xml = await svn(ctx, ["info", "--xml"], target(ctx, path));
    const entry = /<entry\b[\s\S]*?<\/entry>/.exec(xml)?.[0];
    if (!entry) throw new Error(NOT_WC);
    const url = tag(entry, "url") ?? "?";
    const root = tag(entry, "root") ?? "";
    const base = Number(attr(entry, "revision")) || 0;
    const commit = /<commit\b[\s\S]*?<\/commit>/.exec(entry)?.[0] ?? "";
    const lines = [
      `url: ${url}`,
      ...(root ? [`repository root: ${root}`, `path in repository: ${url.startsWith(root) ? url.slice(root.length) || "/" : "?"}`] : []),
      `working copy revision: r${base}`,
      `last changed: r${attr(commit, "revision") ?? "?"} ${localDate(tag(commit, "date") ?? "")} ${tag(commit, "author") ?? "?"}`,
    ];
    // HEAD needs the server. Not reaching it is common (VPN off) — report what is known locally instead of failing
    try {
      const head = await infoRevision(ctx, path, "HEAD");
      lines.push(
        head > base
          ? `server HEAD: r${head} — working copy is behind; repository revisions after r${base} are not in the local files (svn log shows them)`
          : `server HEAD: r${head} — up to date`,
      );
    } catch (e) {
      lines.push(`server HEAD: unknown (${(e as Error).message.split("\n")[0]})`);
    }
    return lines.join("\n");
  },
});

const MAX_FILE_LINES = 400;

// Line range shared by blame and cat. 1-based, inclusive
const lineRange = {
  startLine: z.number().int().min(1).optional().describe("First line to show (1-based). Default 1"),
  endLine: z.number().int().min(1).optional().describe(`Last line to show. Default start + ${MAX_FILE_LINES - 1}`),
};
function sliceLines(lines: string[], startLine = 1, endLine?: number) {
  const end = Math.min(lines.length, endLine ?? startLine + MAX_FILE_LINES - 1, startLine + MAX_FILE_LINES - 1);
  const shown = lines.slice(startLine - 1, end);
  const more = end < lines.length ? `\n... (lines ${end + 1}-${lines.length} not shown; use startLine)` : "";
  return { shown, more, first: startLine };
}
const fileLines = (text: string) => {
  const lines = text.split(/\r?\n/);
  if (lines.at(-1) === "") lines.pop();
  return lines;
};

export const svnBlame = defineTool({
  name: "svn_blame",
  description:
    "Show who last changed each line of a file, in which revision and when (svn blame). Use it to find why a line looks the way it does: blame the lines, then read that revision's message with svn_log or its change with svn_diff. Reads the committed version (BASE by default), so uncommitted edits are not included. Needs the server for history.",
  input: z.object({
    path: relPath("The file to blame"),
    revision: rev.optional().describe("Blame the file as of this revision. Default BASE (what the working copy was updated to)"),
    ...lineRange,
    encoding: encodingInput,
  }),
  async run({ path, revision = "BASE", startLine, endLine, encoding }, ctx) {
    const t = target(ctx, path);
    // blame --xml has revision/author/date per line but no text; the text comes from cat at the same revision
    const [xml, { text, note }] = await Promise.all([
      svn(ctx, ["blame", "--xml", "-r", revision], t),
      svnText(ctx, ["cat", "-r", revision], t, encoding),
    ]);
    const who = new Map<number, string>();
    for (const m of xml.matchAll(/<entry\b[\s\S]*?<\/entry>/g)) {
      const e = m[0];
      const n = Number(attr(e, "line-number"));
      const commit = /<commit\b[\s\S]*?<\/commit>/.exec(e)?.[0];
      who.set(n, commit ? `r${attr(commit, "revision")} ${tag(commit, "author") ?? "?"} ${localDate(tag(commit, "date") ?? "")}` : "(uncommitted)");
    }
    const { shown, more, first } = sliceLines(fileLines(text), startLine, endLine);
    if (!shown.length) return "(no lines in that range)";
    const width = Math.max(...shown.map((_, i) => (who.get(first + i) ?? "").length));
    return shown.map((l, i) => `${String(first + i).padStart(5)} ${(who.get(first + i) ?? "").padEnd(width)} | ${l}`).join("\n") + more + note;
  },
});

export const svnCat = defineTool({
  name: "svn_cat",
  description:
    "Show a file's content as of a revision: BASE (the pristine copy before your local edits, offline), a past revision, or HEAD (the server's latest, which may not be in the working copy yet). Use it to compare old and new code or read code from a commit not yet updated locally. If the file uses a legacy encoding (non-UTF-8 lines show as \uFFFD), pass encoding.",
  input: z.object({
    path: relPath("The file to show"),
    revision: rev.optional().describe("Which version. Default BASE. e.g. 1200, HEAD, PREV, {2026-11-01}"),
    ...lineRange,
    encoding: encodingInput,
  }),
  async run({ path, revision = "BASE", startLine, endLine, encoding }, ctx) {
    const { text, note } = await svnText(ctx, ["cat", "-r", revision], target(ctx, path), encoding);
    const { shown, more, first } = sliceLines(fileLines(text), startLine, endLine);
    if (!shown.length) return "(no lines in that range)";
    return shown.map((l, i) => `${String(first + i).padStart(5)}\t${l}`).join("\n") + more + note;
  },
});

export const svnTools = [svnStatus, svnLog, svnDiff, svnInfo, svnBlame, svnCat];
