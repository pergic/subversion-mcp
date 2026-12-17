# subversion-mcp

**Lets AI read your SVN working copy. It never changes it.**

[![npm version](https://img.shields.io/npm/v/subversion-mcp.svg)](https://www.npmjs.com/package/subversion-mcp)
[![CI](https://github.com/pergic/subversion-mcp/actions/workflows/ci.yml/badge.svg)](https://github.com/pergic/subversion-mcp/actions/workflows/ci.yml)
[![license](https://img.shields.io/npm/l/subversion-mcp.svg)](LICENSE)
[![MCP Registry](https://img.shields.io/badge/dynamic/json?url=https%3A%2F%2Fregistry.modelcontextprotocol.io%2Fv0%2Fservers%3Fsearch%3Dio.github.pergic%2Fsubversion-mcp%26version%3Dlatest&query=%24.servers%5B0%5D.server.version&label=MCP%20Registry&color=blue)](https://registry.modelcontextprotocol.io/v0/servers?search=io.github.pergic/subversion-mcp)

An MCP server that gives AI agents such as Claude Code, Cursor and VS Code six Subversion (SVN) tools. The agent answers "what did the team change yesterday?", "who changed this line, and why?" and "what was I in the middle of?" by looking at the repository itself. There is no `svn update`, `commit` or `revert`: changing a working copy is your decision.

[한국어](README.md) · [Windows guide](docs/install-windows.en.md) · [macOS and Linux guide](docs/install-macos-linux.en.md) · [Tools](#tools) · [Safety](#safety) · [Verification](#verification) · [FAQ](#faq)

- 🔒 **Read-only**: all six tools are `readOnlyHint`. Paths stay inside the working folder, `.env`, key files and `.git` are blocked, and nothing the model sends can become an svn option
- 🌏 **Any language, any code page**: commit messages and file names are read from svn's XML output, which is always UTF-8, so they survive non-UTF-8 Windows code pages (CP949, Shift-JIS, GBK, CP1252). Built and used daily on Korean Windows
- 🔄 **Up to the server's latest commit**: left alone, `svn log` stops at your last `svn update`. This server starts from the repository's HEAD and marks the commits you have not pulled yet
- ✅ **Verified**: tested with the real svn on Ubuntu, macOS and Windows; mutation score 95.6%

## Install

Node.js **20+** · the svn command-line client, **1.8+** (`svn` on PATH) · macOS / Linux / Windows

Nothing to install by hand: register it with your client as below and `npx` fetches and runs it.

**Detailed setup guides**: [Windows](docs/install-windows.en.md) (TortoiseSVN command-line tools, credentials, proxies, troubleshooting) · [macOS and Linux](docs/install-macos-linux.en.md) (Ubuntu, RHEL/Rocky, CentOS 7)

### Connect an AI agent

| Client | How |
| --- | --- |
| Claude Code | In the project folder: `claude mcp add svn -- npx -y subversion-mcp@latest` |
| VS Code · Cursor | Use the buttons below |
| Codex | `codex mcp add svn -- npx -y subversion-mcp@latest --root /path/to/working-copy` |
| Claude Desktop | [Add it to the config file](#claude-desktop) (needs `--root`) |
| Other MCP clients | Official MCP Registry: [`io.github.pergic/subversion-mcp`](https://registry.modelcontextprotocol.io/v0/servers?search=io.github.pergic/subversion-mcp) |

[![Install in VS Code](https://img.shields.io/badge/VS_Code-Install_subversion--mcp-0098FF?style=flat-square&logo=visualstudiocode&logoColor=white)](https://insiders.vscode.dev/redirect/mcp/install?name=svn&config=%7B%22command%22%3A%22npx%22%2C%22args%22%3A%5B%22-y%22%2C%22subversion-mcp%40latest%22%2C%22--root%22%2C%22%24%7BworkspaceFolder%7D%22%5D%7D) [![Install in Cursor](https://img.shields.io/badge/Cursor-Install_subversion--mcp-000000?style=flat-square&logo=cursor&logoColor=white)](https://cursor.com/en/install-mcp?name=svn&config=eyJjb21tYW5kIjoibnB4IiwiYXJncyI6WyIteSIsInN1YnZlcnNpb24tbWNwQGxhdGVzdCIsIi0tcm9vdCIsIiR7d29ya3NwYWNlRm9sZGVyfSJdfQ%3D%3D)

### Working folder

The working folder is chosen in this order: `--root <folder>` → the `SVN_MCP_ROOT` environment variable → the folder the server was started in. Claude Code starts servers in the project folder, so it needs nothing. The VS Code and Cursor buttons pass the open folder with `--root ${workspaceFolder}`.

### Several working copies

Give `--root` more than once and one server covers several working copies.

```bash
claude mcp add svn -s user -- npx -y subversion-mcp@latest --root C:/work/api --root C:/work/web
```

- Each is named after its folder (`api`, `web`). To pick a name, write `name=folder`: `--root orders=C:/work/order`. Folders with the same name must be named
- Every tool gets a `project` input. Left out, `svn_status`, `svn_log` and `svn_info` cover all working copies, grouped by name, so "summarize yesterday's commits" is one call. `svn_diff`, `svn_blame` and `svn_cat` need one
- If one server is unreachable (VPN and the like), the others' results still come back and only that one shows `ERROR:`
- In `SVN_MCP_ROOT`, separate folders with the path delimiter (`;` on Windows, `:` elsewhere)
- With a single folder there is no `project` input: existing setups work as before

### Claude Desktop

Claude Desktop has no project folder, so give `--root`. In Settings → Developer → Edit Config, add to `claude_desktop_config.json`:

```json
{
  "mcpServers": {
    "svn": {
      "command": "npx",
      "args": ["-y", "subversion-mcp@latest", "--root", "C:/work/my-project"]
    }
  }
}
```

## Tools

| Tool | What it does | Server access |
| --- | --- | --- |
| `svn_status` | Uncommitted changes (modified, added, deleted, unversioned) | No |
| `svn_diff` | Changes as a unified diff; with a revision, that revision against the working copy | No (yes with a revision) |
| `svn_log` | Commits, newest first. Filter by author, message text, and dates (`since`, `until`) | Yes |
| `svn_info` | Repository URL and branch path, the revision you updated to, and whether the server is ahead | Only for HEAD |
| `svn_blame` | Revision, author and date of the last change to each line | Yes |
| `svn_cat` | A file as of a revision (BASE is the pristine copy before your edits) | Not for BASE |

Ask things like:

- "Summarize what the team committed last week" → `svn_log` (`since`)
- "Bob's commits about login" → `svn_log` (`author`, `query`)
- "Why does this function look like this?" → `svn_blame` → `svn_log` / `svn_diff`
- "What was I changing?" → `svn_status` → `svn_diff`
- "Show me the server's latest code without updating" → `svn_info` → `svn_cat` (`revision: HEAD`)

Output is trimmed for the model: diffs stop at 300 lines and files at 400, with a note on how to see the rest.

```text
r1206 2026-12-15 bob Fix order total rounding (not in working copy yet)
r1205 2026-12-14 alice Add login rate limit
(working copy is at r1205; code from later commits is not in the local files until svn update)
```

## Safety

- **No command that changes anything.** The tools run only `svn status`, `diff`, `log`, `info`, `blame` and `cat`
- **Paths stay in the working folder.** `../`, absolute paths and symlinks pointing outside are refused. `.env`, `.env.*`, `*.pem`, `*.key`, `id_rsa`, `id_ed25519`, `.git/` and `node_modules/` are blocked, also through a change of case or a symlink
- **No option injection.** Paths go after `--`; revisions and dates must match a fixed shape (`1200`, `HEAD`, `{2026-11-01}`, …). A `diff-cmd` (external program) in `~/.subversion/config` is turned off with `--internal-diff`
- **No secrets handed on.** svn gets only allow-listed environment variables (PATH, HOME, APPDATA, proxies, `SVN_SSH`, …). API keys in the client's environment never reach svn
- **No prompts.** `--non-interactive` keeps svn from waiting on a password nobody can type. Authentication uses the credentials svn already cached
- **No hidden failures.** Outside a working copy svn only warns and prints nothing; the server reports it as an error instead of "no changes"

## Verification

| Item | Result |
| --- | --- |
| Tests | 112, run against temporary repositories with the real svn CLI (Korean messages and paths, CP949-encoded files, several working copies, file names with `@`, server commits not yet pulled) |
| Operating systems | GitHub Actions on Ubuntu, macOS and Windows; Node 22, 24 and 26 |
| Node 20 | The npm package installed on Node 20, then all six tools called over MCP (smoke test) |
| Mutation testing | [Stryker](https://stryker-mutator.io/): **95.6%** of 727 mutants killed. Survivors are fallbacks for output the real svn never produces, and a Windows-only branch |

## FAQ

**Q. It says svn is not found.**
You need the command-line `svn`. On Windows, pick "command line client tools" when installing TortoiseSVN, or install [SlikSVN](https://sliksvn.com/download/). macOS: `brew install subversion`. Ubuntu: `sudo apt install subversion`.

**Q. What if the VPN is off?**
`svn_status`, `svn_diff` and `svn_cat` (BASE) work without the server. `svn_log` and `svn_blame` say the server is unreachable and name the tools that still work. `svn_info` shows what is known locally.

**Q. Are non-English commit messages safe on Windows?**
`status`, `log`, `info` and `blame` read `--xml`, so yes. If the source files themselves are saved in a non-UTF-8 encoding such as CP949, pass `encoding` (e.g. `cp949`) to `svn_diff`, `svn_cat` or `svn_blame`. Called without it, the tool says some lines are not UTF-8 and the AI calls again with `encoding`. Encodings are decided line by line, so a diff that mixes UTF-8 and CP949 files reads correctly. Supported: `cp949`/`euc-kr`, `cp932`/`shift_jis`/`euc-jp`, `cp936`/`gbk`/`gb18030`/`big5`, `windows-1252`/`latin1`, `windows-1251`.

Windows svn receives command-line arguments in the system code page, so a path containing characters outside it (say, a Korean file name on English Windows) cannot be passed as `path`. Such files still show up in status, log and diff.

**Q. I registered it with `npx` on Windows and the server does not start.**
Some clients cannot run `npx` directly on Windows. Prefix it with `cmd /c`: `cmd /c npx -y subversion-mcp@latest`. For Claude Code: `claude mcp add svn -- cmd /c npx -y subversion-mcp@latest`.

**Q. Does it matter which language I ask in?**
No. The server never sees your prompt: the model turns it into tool arguments (path, revision, author, dates), and the tools' descriptions and output are in English either way. One thing to know: `svn_log`'s `query` matches the text of commit messages as written, so if your team writes commit messages in another language, give the word in that language too ("search for login or ログイン").

**Q. How is this different from registering the server once per project?**
That works too (with different names, such as `svn-api` and `svn-web`). But each project adds six more tools whose descriptions take up conversation space, and a question about several projects means the AI calls each server and merges the answers. Gathered in one server as in [Several working copies](#several-working-copies), there are still six tools and one call.

**Q. Is it slow on a repository with tens of thousands of commits?**
Without filters `svn_log` reads only the number of commits asked for; with filters it reads the newest 1000 and tells you to narrow the range with `since`/`until` to look further back.

## Development

```bash
npm install
npm test               # with the real svn (~15s); svn tests are skipped when svn is missing
npm run build          # build/index.mjs
npm run smoke          # starts the built server and calls the tools over MCP
npm run test:mutation  # Stryker (~9 min)
```

The test tools (vitest 5, Stryker) need Node 22.12+. The server itself runs on Node 20.


License: [MIT](LICENSE)
