# Windows setup and usage guide

How to install subversion-mcp on Windows 10 and 11 and connect it to an AI agent (Claude Code, VS Code, Cursor, Claude Desktop). Written for the typical company PC: TortoiseSVN installed, possibly no administrator rights.

[Back to README](../README-EN.md) · [macOS and Linux](install-macos-linux.en.md) · [한국어](install-windows.md)

**Contents**: [Requirements](#requirements) · [1. Node.js](#1-install-nodejs) · [2. svn command line](#2-the-svn-command-line-client) · [3. Credentials](#3-check-svn-credentials-where-most-setups-get-stuck) · [4. Connect](#4-connect-an-ai-agent) · [5. Try it](#5-try-it) · [Troubleshooting](#troubleshooting) · [Update and remove](#update-and-remove)

## Requirements

| Item | What you need | Check (Command Prompt) |
| --- | --- | --- |
| Node.js | 20 or later | `node --version` |
| svn command-line client | 1.8 or later, `svn.exe` on PATH | `svn --version --quiet` |
| SVN working copy | A checked-out folder (the one with the `.svn` folder) | `svn info` (in that folder) |
| AI agent | Claude Code, VS Code, Cursor or Claude Desktop | |

All commands here are for **Command Prompt (cmd)**: search for `cmd` in the Start menu. For PowerShell, see [In PowerShell](#in-powershell).

> **Reopen programs after installing anything.** Installing Node.js or svn changes PATH, but a Command Prompt, Claude Code or VS Code that was already open keeps the old PATH. That causes half of all "svn not found" errors.

## 1. Install Node.js

Check whether it is already there:

```bat
node --version
```

If it prints `v20.x.x` or later, go to the next step. If it says `'node' is not recognized as an internal or external command` or prints `v18` or older, install it:

- **Installer**: download the **LTS** Windows Installer (.msi) from [nodejs.org](https://nodejs.org/) and install with the defaults. Needs administrator rights.
- **winget** (Windows 10 1809+ and 11): `winget install OpenJS.NodeJS.LTS`
- **Without administrator rights**: asking IT to install Node.js LTS is easiest. To do it yourself, download the Windows Binary (.zip) from nodejs.org, extract it somewhere like `C:\Users\<you>\tools\node`, and add that folder to your user `Path` variable (Settings → "Edit environment variables for your account").

Open a new Command Prompt and check again:

```bat
node --version
npx --version
```

## 2. The svn command-line client

Even with TortoiseSVN installed, **the command-line `svn.exe` is not part of its default install.** This server runs `svn.exe`, so you need it.

```bat
svn --version --quiet
```

If it prints a version (e.g. `1.14.5`), go to the next step. **1.8 or later** is fine. If it says `'svn' is not recognized as an internal or external command`, install it one of these ways.

### Option A. Add the command-line tools to TortoiseSVN (recommended if you use TortoiseSVN)

1. In Settings → Apps → Installed apps, find **TortoiseSVN** and choose **Modify**. Running the installer (`TortoiseSVN-....msi`) again works too.
2. Choose **Modify**.
3. In the feature list, click **command line client tools** and set it to **Will be installed on local hard drive**.
4. Finish the install. `C:\Program Files\TortoiseSVN\bin` is added to PATH.
5. In a **new** Command Prompt, run `svn --version --quiet` again.

TortoiseSVN and the command-line svn share the same credential and certificate store (`%APPDATA%\Subversion`). If TortoiseSVN has saved your password, the command-line svn uses it too.

### Option B. SlikSVN (command line only, no TortoiseSVN)

Download the 64-bit installer from [SlikSVN](https://sliksvn.com/download/). It puts `svn.exe` and `svnadmin.exe` on PATH. With Chocolatey: `choco install sliksvn`.

### Working copy format

svn 1.8 through 1.14 share one working copy format, so a folder checked out with TortoiseSVN 1.14 can be read by a command-line svn 1.8. svn 1.7 and older cannot read it.

## 3. Check svn credentials (where most setups get stuck)

The server runs svn with `--non-interactive`, so it never waits on a password prompt nobody can answer. That means **svn must already remember your password and trust the server's certificate** for `svn_log`, `svn_blame` and `svn_info` (server HEAD) to work.

Check from the working copy folder:

```bat
cd /d C:\work\my-project
svn info -r HEAD --non-interactive
```

| Result | Meaning | What to do |
| --- | --- | --- |
| Prints details such as `Revision: 12345` | Ready | Next step |
| `E215004` / `No more credentials` / `authorization failed` | No saved password | **Save the password** below |
| `E230001` / `Server certificate verification failed` | The company server's certificate is not trusted yet | **Trust the certificate** below |
| `E170013` / `Unable to connect` | Cannot reach the server | Check VPN or office network, and the [proxy](#behind-a-company-proxy) |

**Save the password**: run it once without `--non-interactive`, type the password and agree to save it.

```bat
svn info -r HEAD
```

Logging in once from TortoiseSVN with "Save authentication" checked does the same.

**Trust the certificate**: run the same command without `--non-interactive`. svn shows the certificate and asks `(R)eject, accept (t)emporarily or accept (p)ermanently?`. Check that it is your company's server and press `p`.

When `svn info -r HEAD --non-interactive` prints the details, you are ready.

> Without the server, `svn_status`, `svn_diff` and `svn_cat` (BASE) still work: they only read the working copy.

## 4. Connect an AI agent

### Claude Code

On Windows, **put `cmd /c` in front of `npx`**: Claude Code cannot start `npx` (really `npx.cmd`) directly on Windows.

**Option 1. Register per working copy (default)**

```bat
cd /d C:\work\my-project
claude mcp add svn -- cmd /c npx -y subversion-mcp@latest
claude
```

- Register in the working copy's **top folder** (the one with `.svn`) and start Claude Code from that folder.
- Registered this way, the server is attached only when Claude Code starts in that folder. It uses the folder Claude Code started in as its working folder.

**Option 2. The same working copy wherever you start**

```bat
claude mcp add svn -s user -- cmd /c npx -y subversion-mcp@latest --root C:/work/my-project
```

- `-s user` makes the server available in every folder.
- Both `C:/work/my-project` and `C:\work\my-project` work. Quote paths with spaces: `"C:/work/my project"`.

**Option 3. Several working copies in one server**

```bat
claude mcp add svn -s user -- cmd /c npx -y subversion-mcp@latest --root C:/work/api --root C:/work/web
```

- Give `--root` more than once. Each is named after its folder (`api`, `web`); to pick a name, write `--root orders=C:/work/order`. Folders with the same name (say, two branches both called `trunk`) must be named.
- Ask "summarize yesterday's commits" and you get every working copy, grouped by name. To look at one, name it: "show the api log".
- If one server is unreachable, the others' results still come back and only that one shows `ERROR:`.
- Registering separate servers (`svn-api`, `svn-web`) also works, but each project adds six more tools.

**Check**

```bat
claude mcp list
```

Look for `svn: cmd /c npx -y subversion-mcp@latest - ✓ Connected`. The first start can take about 10 seconds while `npx` downloads the package. Inside Claude Code, `/mcp` lists the six tools.

#### In PowerShell

PowerShell (especially Windows PowerShell 5.1) may treat `--` as its own and not pass it to `claude`. Running the registration from Command Prompt is safest. If you must use PowerShell, quote it:

```powershell
claude mcp add svn '--' cmd /c npx -y subversion-mcp@latest
```

### VS Code

The **Install in VS Code** button in the README registers it. If the server does not start (it cannot find `npx`), create `.vscode/mcp.json` in the working copy folder and start it through `cmd /c`:

```json
{
  "servers": {
    "svn": {
      "type": "stdio",
      "command": "cmd",
      "args": ["/c", "npx", "-y", "subversion-mcp@latest", "--root", "${workspaceFolder}"]
    }
  }
}
```

After saving, a **Start** link appears above `svn`. Click it, then use Copilot Chat in agent mode.

### Cursor

Use the **Install in Cursor** button in the README, or create `.cursor/mcp.json` in the working copy folder:

```json
{
  "mcpServers": {
    "svn": {
      "command": "cmd",
      "args": ["/c", "npx", "-y", "subversion-mcp@latest", "--root", "${workspaceFolder}"]
    }
  }
}
```

In Settings → MCP, check that `svn` is enabled and shows six tools.

### Claude Desktop

1. In Claude Desktop, go to Settings → Developer → **Edit Config**. This opens `%APPDATA%\Claude\claude_desktop_config.json`.
2. Add the following. Claude Desktop has no project folder, so `--root` is required.

```json
{
  "mcpServers": {
    "svn": {
      "command": "cmd",
      "args": ["/c", "npx", "-y", "subversion-mcp@latest", "--root", "C:/work/my-project"]
    }
  }
}
```

3. Inside JSON, write paths with `/` or doubled backslashes (`C:\\work\\my-project`). A single `\` is a JSON error.
4. **Quit Claude Desktop completely** (tray icon → Quit) and open it again.

## 5. Try it

Start with:

```text
What's the state of this working copy?
```

If you get the repository URL, the revision you updated to and the server HEAD, it is connected. After that, ask in your own words, in any language:

- "Summarize the commits since yesterday"
- "Are there server commits I haven't updated to? What changed?"
- "Who changed this line in src/order/Total.java, when and why?"
- "Summarize what I'm changing right now"
- "Show me the server's latest Total.java without updating"

Claude Code asks permission the first time each tool runs. All six are read-only, so "always allow" never changes the working copy.

## Troubleshooting

### By error message

| Message | Cause | Fix |
| --- | --- | --- |
| `svn command not found. A Subversion command-line client must be on PATH.` | No `svn.exe`, or the program was started before svn was installed and has the old PATH | [Step 2](#2-the-svn-command-line-client), then **restart** Claude Code, VS Code or Claude Desktop |
| `Could not reach the repository server. …` | VPN off, password not saved, certificate not trusted, proxy | Use the check in [step 3](#3-check-svn-credentials-where-most-setups-get-stuck) to find which |
| `svn: E230001: Server certificate verification failed` | Company server certificate not trusted | [Trust the certificate](#3-check-svn-credentials-where-most-setups-get-stuck) |
| `Not an SVN working copy. …` | The working folder is not a working copy | Start Claude Code in the working copy's top folder, or fix `--root` |
| `Path is outside the working copy root` | Asked about a path outside the working folder | For another working copy, add it with another `--root` as in [option 3](#4-connect-an-ai-agent) |
| `Two working folders are both named "…"` | Two `--root` folders have the same name | Name them: `--root name=folder` |
| `path needs project` | Several working copies, and the question did not say which | Name the project in the question |
| `Access denied (secret file, .git or node_modules)` | A secret such as `.env` or a key file | Blocked on purpose |

### `✗ Failed to connect` in `claude mcp list`

1. Check that `cmd /c` is there: `claude mcp get svn` shows the registered command. If it is wrong, `claude mcp remove svn` and register again.
2. Start the server yourself from Command Prompt. If it prints `subversion-mcp running on stdio`, the server is fine (stop it with Ctrl+C).
   ```bat
   cd /d C:\work\my-project
   npx -y subversion-mcp@latest
   ```
3. An `npm error` here means npm could not download the package. See [Behind a company proxy](#behind-a-company-proxy).

### Behind a company proxy

**npm cannot download the package** (`npx` fails with `ETIMEDOUT`, `ECONNRESET`, `UNABLE_TO_GET_ISSUER_CERT`):

```bat
npm config set proxy http://proxy.example.com:8080
npm config set https-proxy http://proxy.example.com:8080
```

With an internal npm registry (Nexus and the like): `npm config set registry <url>`. If the company proxy inspects HTTPS, npm needs the company root certificate: `npm config set cafile C:\path\to\company-root.pem`. Ask IT for the proxy address and certificate.

**svn cannot reach the server**: add this under `[global]` in `%APPDATA%\Subversion\servers`:

```ini
[global]
http-proxy-host = proxy.example.com
http-proxy-port = 8080
http-proxy-exceptions = *.internal.example.com
```

### When `npx` is slow or blocked every time

Install it globally once and use that:

```bat
npm install -g subversion-mcp
claude mcp add svn -- cmd /c subversion-mcp
```

Update with `npm install -g subversion-mcp@latest`.

### Garbled non-ASCII text

- **Commit messages and file names**: `svn_status`, `svn_log`, `svn_info` and `svn_blame` read svn's XML output (always UTF-8), so they stay intact. If they are garbled, please report it.
- **Diffs and file content**: UTF-8 sources look right. For **source files saved in a legacy code page** (CP949, Shift-JIS, GBK, CP1252…), pass `encoding` (e.g. `cp932`) to `svn_diff`, `svn_cat` or `svn_blame`. If you just ask, the tool reports lines that are not UTF-8 and the AI calls again; if you know the repository's encoding, saying "show it as cp932" up front is quicker. Files mixed with UTF-8 ones read correctly too.
- **Non-ASCII characters in a path you ask about**: Windows svn receives command-line arguments in the system code page. A path containing characters outside it (say, a Korean file name on English Windows) cannot be passed as `path`. Such files still show up in status, log and diff.

### A new version does not arrive

Even with `@latest`, `npx` may reuse a version it downloaded before. Delete the cache folder `%LOCALAPPDATA%\npm-cache\_npx` and restart the client:

```bat
rmdir /s /q "%LOCALAPPDATA%\npm-cache\_npx"
```

### The first start is slow because of antivirus

Company antivirus may scan the files `npx` downloads, so the first connection can take over 30 seconds. Later starts are faster. If it stays slow, use the [global install](#when-npx-is-slow-or-blocked-every-time).

### Claude Code in WSL

If you run Claude Code inside WSL, the server runs in WSL (Linux) too. Install svn inside WSL (`sudo apt install subversion`) and register without `cmd /c`, following the [macOS and Linux guide](install-macos-linux.en.md). Working copies under `/mnt/c/...` work, but slowly, through the Windows disk.

## Update and remove

- **Update**: registered with `@latest`, the client picks up a new version when it restarts. If not, [clear the cache](#a-new-version-does-not-arrive).
- **Remove**: `claude mcp remove svn` (`claude mcp remove svn -s user` if you used option 2 or 3). For VS Code, Cursor and Claude Desktop, delete the `svn` entry from the config file. If you installed globally, `npm uninstall -g subversion-mcp`.

## What this server does not do

- It never changes the working copy: there is no `svn update`, `commit`, `revert` or `cleanup` tool.
- It never asks for or stores passwords; it uses only the credentials svn already saved.
- It does not pass environment variables such as API keys to svn, only an allow-list (PATH, APPDATA, proxies and the like).
- It does not read secret files such as `.env`, `*.key`, `*.pem`, `id_rsa` or `.git`.

The AI agent (Claude Code, for example) can read files and run commands with its own tools, separately from this server. The limits above apply to this server's tools only.
