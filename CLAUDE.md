# subversion-mcp

Read-only MCP server for SVN working copies. The svn tools of [foreman-agent](https://github.com/pergic/foreman-agent), extracted to run on their own (2026-12-16).

## Commands

```
npm test            # vitest. Uses the real svn CLI on temporary repositories; svn tests are skipped (not failed) when svn is missing
npm run typecheck
npm run build       # esbuild → build/index.mjs (the npm bin)
npm run dev         # run from source
```

## Layout

- `src/svn.ts`: the six tools (status, log, diff, info, blame, cat). All read-only
- `src/server.ts`: wraps tools as MCP tools; errors come back as `isError` results, never thrown
- `src/root.ts`: working folder = `--root` > `SVN_MCP_ROOT` > cwd (clients launch servers in the project folder)
- `src/paths.ts`: keeps paths inside the root, blocks `.env`/keys/`.git`. `src/env.ts`: env allow-list for the svn child process

## Rules

- **Read-only.** No `svn update`, `commit`, `revert`, `cleanup`. Changing a working copy is the user's decision
- Model-supplied values never become options: paths go after `--`, revisions/dates are regex-checked
- Never pass the whole environment to svn (`svnEnv`). Keep `LC_ALL=C` and `LANGUAGE=""`
- Prefer `--xml` output: it is always UTF-8, while plain output follows the system code page (CP949 on Korean Windows)
- Tool descriptions and output are English. Test names and some comments are Korean (inherited from foreman)
- `R123`-style numbers in comments point to foreman's improvement log
- Never put company names, internal hosts or real repository data in code, tests or docs. Test data is synthetic

## Status (2026-12-16)

1. ✅ Extract from foreman
2. ✅ English descriptions; `svn_info`, `svn_blame`, `svn_cat`; `svn_log` filters (author, query, since, until)
3. ⬜ Verification: mutation testing, CI on Ubuntu/macOS/Windows with real svn, Node 20 check
4. ⬜ Release: README (Korean + English, kordoc-style), npm publish (user runs `npm login`), MCP registry, install buttons

## Findings worth remembering

- `svn log -l N --search X` applies the limit **before** filtering, and `--search` matches whole fields (not substrings). Filters therefore scan the newest 1000 commits and match in code
- `svn log` without `-r` stops at the working copy's BASE: commits made after the last update are missing. Always `-r HEAD:...`
- `svn blame --xml` has no line text; text comes from `svn cat` at the same revision
- A path with `@` needs a trailing `@` or svn reads it as a peg revision
- `{YYYY-MM-DD}` revisions mean "as of 00:00 that day" — `until` uses the next day, and dates are re-checked in code
