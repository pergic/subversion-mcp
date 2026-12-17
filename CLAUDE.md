# subversion-mcp

Read-only MCP server for SVN working copies (started 2026-12-16).

## Commands

```
npm test            # vitest (~15s). Real svn CLI on temporary repositories; svn tests are skipped when svn is missing (REQUIRE_SVN=1 makes that a failure, as in CI)
npm run typecheck
npm run build       # esbuild → build/index.mjs (the npm bin)
npm run smoke       # starts build/index.mjs and talks MCP over stdio with no dev dependencies (Node 20 check)
npm run test:mutation  # Stryker (~9 min). Report in reports/mutation/. Fails under 85%
npm run dev         # run from source
```

## Layout

- `src/svn.ts`: the six tools (status, log, diff, info, blame, cat). All read-only
- `src/server.ts`: wraps tools as MCP tools; errors come back as `isError` results, never thrown
- `src/root.ts`: working folders = `--root` (repeatable, `name=folder`) > `SVN_MCP_ROOT` (path-delimiter list) > cwd (clients launch servers in the project folder)
- `src/projects.ts`: several working copies. Wraps each tool with a `project` input (an enum of the configured names); status/log/info without it run in all of them, grouped. With one folder the tools are exposed unchanged (no `project`), so old setups and the schema snapshot stay as they were
- `src/encoding.ts`: `encoding` option of diff/cat/blame. Decodes line by line: valid UTF-8 stays UTF-8, other lines use the named legacy encoding (names mapped to WHATWG labels: `cp949`→`euc-kr`)
- `src/paths.ts`: keeps paths inside the root, blocks `.env`/keys/`.git`. `src/env.ts`: env allow-list for the svn child process
- `test/helpers.ts`: `hasSvn`, `tmp`, `message` (commit messages via UTF-8 file). `test/svn-errors.test.ts` mocks `run` for error paths and odd XML, and snapshots the tool schemas (`npx vitest -u` after an intended change)
- `README.md` (Korean, the front page) and `README-EN.md` (English, linked from it) carry the same VS Code/Cursor install buttons (tested). `server.json` is the MCP Registry manifest
- `docs/install-windows.md` (detailed: TortoiseSVN command-line tools, `cmd /c npx`, credentials with `--non-interactive`, proxies) and `docs/install-macos-linux.md` (Homebrew, apt, dnf, CentOS 7 limits), each with an English `.en.md` twin. Change both languages together, and keep them in step with behavior changes
- `.github/workflows/ci.yml`: tests on Ubuntu/macOS/Windows with real svn (Node 24; Ubuntu also 22, 26) + Node 20 smoke of the packed package (inside the macOS test job: macOS runners are scarce). `mutation.yml`: weekly/manual Stryker

## Rules

- **Read-only.** No `svn update`, `commit`, `revert`, `cleanup`. Changing a working copy is the user's decision
- Model-supplied values never become options: paths go after `--`, revisions/dates are regex-checked
- Never pass the whole environment to svn (`svnEnv`). Keep `LC_ALL=C.UTF-8` (English messages, UTF-8 file names; plain `C` breaks non-ASCII names on Linux) and `LANGUAGE=""`
- Prefer `--xml` output: it is always UTF-8, while plain output follows the system code page (CP949 on Korean Windows)
- Tool descriptions and output are English. Test names and some comments are Korean
- Do not mention the private project these tools came from (code, docs, README)
- Never put company names, internal hosts or real repository data in code, tests or docs. Test data is synthetic

## Status (2026-12-17)

1. ✅ Extract the svn tools into their own server
2. ✅ English descriptions; `svn_info`, `svn_blame`, `svn_cat`; `svn_log` filters (author, query, since, until)
3. ✅ Verification: mutation score 68.9% → 95.6% (Stryker, 727 mutants), CI green on Ubuntu/macOS/Windows + Node 20 smoke
4. ✅ Release: README (Korean + English), install buttons, GitHub repo, npm `subversion-mcp@0.1.0`, GitHub release `v0.1.0`, MCP Registry `io.github.pergic/subversion-mcp` (all 2026-12-16)
5. ✅ 0.1.1 (2026-12-16): svn 1.8 support (`svn_log` failed and `svn_info` had no HEAD on a real TortoiseSVN 1.8.17 install); install guides for Windows and macOS/Linux, Korean + English
6. ✅ 0.2.0 (2026-12-16): `encoding` option for `svn_diff`, `svn_cat`, `svn_blame` (legacy-encoded sources, decided line by line). 98 tests, mutation 95.3%, CI green on all three OSes (CP949 file committed to real svn). npm, release `v0.2.0` (`f625b1a`), MCP Registry 0.2.0 latest
7. ✅ 0.3.0 (2026-12-17): several working copies in one server (`--root` repeatable, `name=folder`; `project` input, status/log/info cover all when it is left out). 112 tests, mutation 95.6% (`projects.ts` 100%), smoke runs two roots, CI green on all three OSes. npm, release `v0.3.0` (`f79cd76`), MCP Registry 0.3.0 latest with `--root` `isRepeated`

## Releasing

1. Bump the version in `package.json`, `server.json` (twice) and `src/server.ts` (`test/release.test.ts` checks they match)
2. `npm login` (the user), then `npm publish` (prepublishOnly runs typecheck, tests, build). npm requires 2FA to publish. The publish is processed asynchronously: for a minute or two the registry may show only a `0.0.0-stage` placeholder, and npm clients may cache that (`--prefer-online`)
3. `git tag vX.Y.Z && git push --tags`, then a GitHub release for the tag
4. Run the `Publish to MCP Registry` workflow (it checks that npm's latest and the latest release are the same commit)
5. Check CI on the release commit. A macOS job that ends as `cancelled` with "not acquired by Runner" never ran (runner capacity): `gh run rerun <id> --failed`

## Findings worth remembering

- Node versions: the server runs on Node 20 (MCP SDK needs >=20), but vitest 5 and Stryker need Node 22.12+. So tests run on 22+, and Node 20 is checked by `scripts/smoke.mjs` against the packed package. `.node-version` is for development (24)
- svn sleeps up to 1s after checkout/update/commit so timestamps differ. `test/helpers.ts` turns it off for fixtures (110s → 7s); fixtures always rewrite files with a different size
- TypeScript 7 has no JS API, so Stryker's tsconfig preprocessor breaks: `stryker.config.json` points `tsconfigFile` at a file that does not exist
- Windows svn reads `-m` in the system code page (CI is CP1252: no Korean). Test commits pass messages with `-F file --encoding UTF-8`
- Surviving mutants left on purpose: `?? "?"` fallbacks the real svn never hits, Windows-only `toLowerCase` in `safePath` (covered by Windows CI), `.trim()` before `Number()`, `realExisting` fallbacks, `until` re-check (svn's range already excludes)
- Support svn 1.8: Windows PCs still run old TortoiseSVN (a real 1.8.17 install broke `svn_log` via `--show-item`, which is 1.9+). Read revisions from `svn info --xml`. `test/svn-errors.test.ts` pins the set of options the tools use
- `svn log -l N --search X` applies the limit **before** filtering, and `--search` matches whole fields (not substrings). Filters therefore scan the newest 1000 commits and match in code
- `svn log` without `-r` stops at the working copy's BASE: commits made after the last update are missing. Always `-r HEAD:...`
- `svn blame --xml` has no line text; text comes from `svn cat` at the same revision
- A path with `@` needs a trailing `@` or svn reads it as a peg revision
- `npm publish` with 2FA may print an npmjs.com auth URL: the upload happens after the browser approval. The new version can take several minutes to appear in `npm view` (0.3.0 took about 7). A logged-out publish fails as `404 Not Found - PUT`, not 401: check `npm whoami`
- zsh does not expand `~` after `=` (`--root name=~/x` stays literal; bash expands it). Docs use `$HOME` in `name=folder` examples
- `{YYYY-MM-DD}` revisions mean "as of 00:00 that day" — `until` uses the next day, and dates are re-checked in code
