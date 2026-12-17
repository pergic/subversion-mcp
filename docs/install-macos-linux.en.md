# macOS and Linux setup and usage guide

How to install subversion-mcp on macOS and Linux (Ubuntu and Debian; RHEL, Rocky, AlmaLinux and CentOS Stream) and connect it to an AI agent. For Windows, see the [Windows guide](install-windows.en.md).

[Back to README](../README-EN.md) · [한국어](install-macos-linux.md)

**Contents**: [Requirements](#requirements) · [macOS](#macos) · [Ubuntu and Debian](#ubuntu-and-debian) · [RHEL, Rocky, Alma](#rhel-rocky-almalinux-centos-stream) · [CentOS 7](#centos-7) · [svn credentials](#svn-credentials) · [Connect](#connect-an-ai-agent) · [Troubleshooting](#troubleshooting)

## Requirements

| Item | What you need | Check |
| --- | --- | --- |
| Node.js | 20 or later | `node --version` |
| svn command-line client | 1.8 or later | `svn --version --quiet` |
| UTF-8 locale (Linux) | `C.UTF-8` (or `C.utf8`) | `locale -a \| grep -i '^c\.utf'` |
| SVN working copy | A checked-out folder | `svn info` (in that folder) |

## macOS

Recent macOS versions do not ship svn. Install both with [Homebrew](https://brew.sh/):

```bash
brew install node subversion
node --version            # v20 or later
svn --version --quiet     # 1.8 or later
```

svn on macOS stores passwords in the Keychain. Do the [svn credentials](#svn-credentials) check once.

> **PATH of apps started from the Dock**: apps started from the Dock or Finder, such as Claude Desktop, do not see your terminal's PATH (`/opt/homebrew/bin`), so they may not find `npx` or `svn`. See [Claude Desktop](#claude-desktop) for how to set PATH. Claude Code, started from a terminal, is not affected.

## Ubuntu and Debian

```bash
sudo apt update
sudo apt install -y subversion
svn --version --quiet     # 1.14 on Ubuntu 22.04 and 24.04, Debian 12
```

**Node.js**: the distribution's `nodejs` package is often too old (12 on Ubuntu 22.04, 18 on 24.04). Install 20 or later separately:

- **nvm (no root, recommended)**: follow the [nvm install guide](https://github.com/nvm-sh/nvm#installing-and-updating), then
  ```bash
  nvm install 22
  node --version
  ```
- **NodeSource (system-wide)**: follow the Ubuntu/Debian steps in [NodeSource distributions](https://github.com/nodesource/distributions) for 22.x.

The UTF-8 locale (`C.UTF-8`) is there by default.

## RHEL, Rocky, AlmaLinux, CentOS Stream

For versions 8 and 9:

```bash
sudo dnf install -y subversion
svn --version --quiet     # 1.10 on 8, 1.14 on 9
```

**Node.js**: pick a module stream of 20 or later:

```bash
dnf module list nodejs            # see which streams are available
sudo dnf module install -y nodejs:20
node --version
```

On older minor releases without a 20 stream, use the RPM steps from [NodeSource](https://github.com/nodesource/distributions) or nvm.

**Locale**: a minimal install may have only `C.utf8`, which is enough. If `locale -a | grep -i '^c\.utf'` prints nothing, run `sudo dnf install -y glibc-minimal-langpack`.

## CentOS 7

**Not recommended.** CentOS 7 reached end of life in June 2024, and it is hard to meet this server's requirements there:

- **Node.js 20 does not run.** Official Node.js 18 and later need glibc 2.28 or newer; CentOS 7 has 2.17. Unofficial builds exist (the glibc-217 builds on unofficial-builds.nodejs.org), but this project has not tested them.
- **The stock svn is 1.7.14.** This server targets 1.8 and later, and svn 1.7 cannot read working copies made by 1.8 or later.
- **There is no `C.UTF-8` locale.** The server runs svn with `C.UTF-8`; without it svn falls back to the plain C locale, and `svn_status` and `svn_diff` fail (`E000022`) in working copies with non-ASCII file names.

If you need a working copy that lives on a CentOS 7 server, checking out the same branch on a development machine and using it there is the practical route.

## svn credentials

The server runs svn with `--non-interactive`. **svn must already remember your password and trust the server's certificate** for `svn_log`, `svn_blame` and `svn_info` (server HEAD) to work.

Check from the working copy folder:

```bash
cd ~/work/my-project
svn info -r HEAD --non-interactive
```

| Result | What to do |
| --- | --- |
| Prints `Revision: …` and other details | Ready |
| `E215004` / `authorization failed` | Run `svn info -r HEAD` once without `--non-interactive`, type the password and save it |
| `E230001` / `Server certificate verification failed` | Run the same command without `--non-interactive`; if it is your server, press `p` (accept permanently) |
| `E170013` / `Unable to connect` | Check VPN, the office network and the [proxy](#proxies) |

**When the password is not saved (Linux)**: svn keeps passwords in a key store such as GNOME Keyring or KWallet. Where there is none, for example on a server you reach over SSH, it may not save them, and some distributions turn plaintext storage off. If your company policy allows it, you can set `store-plaintext-passwords = yes` under `[global]` in `~/.subversion/servers` (the password is then stored in plain text under `~/.subversion/auth`). Where possible, `svn+ssh://` with ssh-agent is the better choice.

**svn+ssh:// repositories**: these use SSH keys instead of passwords. If your key has a passphrase, load it into ssh-agent beforehand (`ssh-add`). The server passes `SSH_AUTH_SOCK` and `SVN_SSH` to svn.

## Connect an AI agent

### Claude Code

Register in the working copy's top folder and start Claude Code from there:

```bash
cd ~/work/my-project
claude mcp add svn -- npx -y subversion-mcp@latest
claude
```

To use the same working copy wherever you start:

```bash
claude mcp add svn -s user -- npx -y subversion-mcp@latest --root ~/work/my-project
```

For several working copies in one server, give `--root` more than once. Each is named after its folder, or pick a name with `--root orders=$HOME/work/order` (zsh does not expand a `~` after `=`, hence `$HOME`). Ask "summarize yesterday's commits" and you get all of them, grouped by name. Details are in the [README](../README-EN.md#several-working-copies).

```bash
claude mcp add svn -s user -- npx -y subversion-mcp@latest --root ~/work/api --root ~/work/web
```

`claude mcp list` should show `✓ Connected`, and `/mcp` inside Claude Code lists six tools.

### VS Code and Cursor

The install buttons in the README do it. To write the file yourself, create it in the working copy folder.

VS Code (`.vscode/mcp.json`):

```json
{
  "servers": {
    "svn": { "type": "stdio", "command": "npx", "args": ["-y", "subversion-mcp@latest", "--root", "${workspaceFolder}"] }
  }
}
```

Cursor (`.cursor/mcp.json`):

```json
{
  "mcpServers": {
    "svn": { "command": "npx", "args": ["-y", "subversion-mcp@latest", "--root", "${workspaceFolder}"] }
  }
}
```

### Claude Desktop

In Settings → Developer → Edit Config, add this to `claude_desktop_config.json` (on macOS it is in `~/Library/Application Support/Claude/`):

```json
{
  "mcpServers": {
    "svn": {
      "command": "npx",
      "args": ["-y", "subversion-mcp@latest", "--root", "/Users/me/work/my-project"],
      "env": { "PATH": "/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin" }
    }
  }
}
```

- `--root` is required: Claude Desktop has no project folder. `~` is not expanded, so write the full path.
- `env.PATH` lets a Claude Desktop started from the Dock find `npx` and `svn`. It must include the folders that `which npx` and `which svn` print. With nvm, add a folder like `~/.nvm/versions/node/v22.x.x/bin` (written out in full).
- After saving, quit Claude Desktop completely (⌘Q) and open it again.

## Try it

```text
What's the state of this working copy?
```

If you get the repository URL, the revision you updated to and the server HEAD, it is connected. Then ask things like "Summarize yesterday's commits", "Who changed this line and why?" or "What was I in the middle of?", in any language.

## Troubleshooting

| Symptom | Cause | Fix |
| --- | --- | --- |
| `svn command not found. …` | The server cannot find `svn` | Check `which svn` in a terminal. For Claude Desktop, add that folder to `env.PATH` |
| `✗ Failed to connect` (Claude Code) | `npx` cannot download the package, or Node is too old | Run `npx -y subversion-mcp@latest` in a terminal to see the error. `subversion-mcp running on stdio` means it is fine (Ctrl+C) |
| `Could not reach the repository server. …` | VPN, unsaved password, certificate, proxy | The check in [svn credentials](#svn-credentials) |
| `svn: E000022: Error converting entry … to UTF-8` | No `C.UTF-8` locale | See the [RHEL-family locale note](#rhel-rocky-almalinux-centos-stream); for CentOS 7, [above](#centos-7) |
| `Not an SVN working copy. …` | The working folder is not a working copy | Start from the top folder or fix `--root` |
| `npm error` `EACCES` (`npm install -g`) | No permission to install globally into the system Node | Use `npx`, or a Node installed with nvm |

### Proxies

**npm**: `npm config set proxy http://proxy.example.com:8080` and `npm config set https-proxy http://proxy.example.com:8080`. For an internal registry, `npm config set registry <url>`.

**svn**: add this under `[global]` in `~/.subversion/servers`:

```ini
[global]
http-proxy-host = proxy.example.com
http-proxy-port = 8080
```

The server also passes the `HTTP_PROXY`, `HTTPS_PROXY` and `NO_PROXY` environment variables to svn.

### Non-ASCII text

Commit messages and file names are read from svn's XML output (UTF-8), so they stay intact. For source files saved in a legacy encoding (EUC-KR, Shift-JIS, GBK, Latin-1…), pass `encoding` (e.g. `shift_jis`) to `svn_diff`, `svn_cat` or `svn_blame`.

## Update and remove

- **Update**: registered with `@latest`, the client picks up a new version when it restarts. If not, run `rm -rf ~/.npm/_npx` and restart.
- **Remove**: `claude mcp remove svn` (add `-s user` if you registered it that way). For VS Code, Cursor and Claude Desktop, delete the `svn` entry from the config file.
