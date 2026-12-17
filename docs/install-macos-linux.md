# macOS·Linux 설치·사용 설명서

subversion-mcp를 macOS와 Linux(Ubuntu·Debian, RHEL·Rocky·AlmaLinux·CentOS Stream)에서 설치하고 AI 에이전트에 연결하는 방법입니다. Windows는 [Windows 설명서](install-windows.md)를 보세요.

[README로](../README.md) · [English](install-macos-linux.en.md)

**목차**: [준비물](#준비물) · [macOS](#macos) · [Ubuntu·Debian](#ubuntudebian) · [RHEL·Rocky·Alma](#rhelrockyalmalinuxcentos-stream) · [CentOS 7](#centos-7) · [svn 인증](#svn-인증) · [연결](#ai-에이전트에-연결) · [문제 해결](#문제-해결)

## 준비물

| 항목 | 필요한 것 | 확인 명령 |
| --- | --- | --- |
| Node.js | 20 이상 | `node --version` |
| svn 명령줄 클라이언트 | 1.8 이상 | `svn --version --quiet` |
| UTF-8 로케일 (Linux) | `C.UTF-8` (또는 `C.utf8`) | `locale -a \| grep -i '^c\.utf'` |
| SVN 작업 복사본 | 체크아웃해 둔 폴더 | `svn info` (그 폴더에서) |

## macOS

최근 macOS에는 svn이 들어 있지 않습니다. [Homebrew](https://brew.sh/)로 둘 다 설치합니다.

```bash
brew install node subversion
node --version            # v20 이상
svn --version --quiet     # 1.8 이상
```

macOS의 svn은 비밀번호를 키체인에 저장합니다. [svn 인증](#svn-인증)을 한 번 해 두면 됩니다.

> **Dock에서 띄운 앱의 PATH**: Claude Desktop처럼 Dock이나 Finder에서 띄운 앱은 터미널의 PATH(`/opt/homebrew/bin`)를 모릅니다. 그래서 `npx`나 `svn`을 못 찾을 수 있습니다. [Claude Desktop](#claude-desktop) 설정에 PATH를 넣는 방법이 있습니다. 터미널에서 띄우는 Claude Code는 상관없습니다.

## Ubuntu·Debian

```bash
sudo apt update
sudo apt install -y subversion
svn --version --quiet     # Ubuntu 22.04·24.04, Debian 12는 1.14
```

**Node.js**: 배포판의 `nodejs` 꾸러미는 오래된 경우가 많습니다(Ubuntu 22.04는 12, 24.04는 18). 20 이상을 따로 설치합니다.

- **nvm (관리자 권한 없이, 권장)**: [nvm 설치 안내](https://github.com/nvm-sh/nvm#installing-and-updating)를 따른 뒤
  ```bash
  nvm install 22
  node --version
  ```
- **NodeSource (시스템 전체)**: [NodeSource 안내](https://github.com/nodesource/distributions)의 Ubuntu·Debian 절차로 22.x를 설치합니다.

UTF-8 로케일은 기본으로 있습니다(`C.UTF-8`).

## RHEL·Rocky·AlmaLinux·CentOS Stream

8과 9 기준입니다.

```bash
sudo dnf install -y subversion
svn --version --quiet     # 8은 1.10, 9는 1.14
```

**Node.js**: 모듈 스트림에서 20 이상을 고릅니다.

```bash
dnf module list nodejs            # 설치할 수 있는 스트림 확인
sudo dnf module install -y nodejs:20
node --version
```

20 스트림이 없는 오래된 마이너 버전이면 [NodeSource](https://github.com/nodesource/distributions)의 RPM 절차나 nvm을 씁니다.

**로케일**: 최소 설치에는 `C.utf8`만 있을 수 있는데, 그것으로 충분합니다. `locale -a | grep -i '^c\.utf'`에 아무것도 안 나오면 `sudo dnf install -y glibc-minimal-langpack`.

## CentOS 7

**권하지 않습니다.** CentOS 7은 2024년 6월에 지원이 끝났고, 이 서버에 필요한 것을 갖추기 어렵습니다.

- **Node.js 20이 돌지 않습니다.** 공식 Node.js 18 이상은 glibc 2.28 이상이 필요한데 CentOS 7은 2.17입니다. 비공식 빌드(unofficial-builds.nodejs.org의 glibc-217)가 있지만 이 프로젝트에서는 확인하지 않았습니다.
- **기본 svn이 1.7.14입니다.** 이 서버는 1.8 이상을 기준으로 합니다. 1.7은 svn 1.8 이상이 만든 작업 복사본도 읽지 못합니다.
- **`C.UTF-8` 로케일이 없습니다.** 이 서버는 svn을 `C.UTF-8`로 실행하는데, 없으면 svn이 기본 C 로케일로 돌아가 한글 등 비ASCII 파일 이름이 있는 작업 복사본에서 `svn_status`·`svn_diff`가 실패합니다(`E000022`).

CentOS 7 서버에 있는 작업 복사본을 봐야 한다면, 개발 PC에 같은 브랜치를 체크아웃해 그 PC에서 쓰는 것이 현실적입니다.

## svn 인증

이 서버는 svn을 `--non-interactive`로 실행합니다. svn이 **비밀번호와 서버 인증서를 미리 기억하고 있어야** `svn_log`·`svn_blame`·`svn_info`(서버 HEAD)가 동작합니다.

작업 복사본 폴더에서 확인합니다.

```bash
cd ~/work/my-project
svn info -r HEAD --non-interactive
```

| 결과 | 할 일 |
| --- | --- |
| `Revision: …` 정보가 나옴 | 준비 끝 |
| `E215004` / `authorization failed` | `--non-interactive` 없이 `svn info -r HEAD`를 한 번 실행해 비밀번호를 입력하고 저장합니다 |
| `E230001` / `Server certificate verification failed` | 같은 명령을 `--non-interactive` 없이 실행하고, 서버가 맞으면 `p`(영구 신뢰)를 누릅니다 |
| `E170013` / `Unable to connect` | VPN·사내망·[프록시](#프록시)를 확인합니다 |

**비밀번호가 저장되지 않을 때 (Linux)**: svn은 GNOME Keyring·KWallet 같은 키 저장소에 비밀번호를 둡니다. SSH로 접속한 서버처럼 키 저장소가 없는 환경에서는 저장되지 않을 수 있습니다. 배포판에 따라 평문 저장이 꺼져 있기도 합니다. 회사 정책이 허락하면 `~/.subversion/servers`의 `[global]`에 `store-plaintext-passwords = yes`를 둘 수 있습니다(비밀번호가 `~/.subversion/auth`에 평문으로 저장됩니다). 가능하면 `svn+ssh://`와 ssh-agent를 쓰는 편이 낫습니다.

**svn+ssh:// 저장소**: 비밀번호 대신 SSH 키를 씁니다. 키에 암호가 걸려 있다면 ssh-agent에 미리 올려 둡니다(`ssh-add`). 이 서버는 `SSH_AUTH_SOCK`과 `SVN_SSH`를 svn에 넘깁니다.

## AI 에이전트에 연결

### Claude Code

작업 복사본의 최상위 폴더에서 등록하고, 그 폴더에서 띄웁니다.

```bash
cd ~/work/my-project
claude mcp add svn -- npx -y subversion-mcp@latest
claude
```

어느 폴더에서 띄우든 같은 작업 복사본을 보게 하려면:

```bash
claude mcp add svn -s user -- npx -y subversion-mcp@latest --root ~/work/my-project
```

작업 복사본 여러 개를 서버 하나로 보려면 `--root`를 여러 번 줍니다. 이름은 폴더 이름이고, `--root 주문=$HOME/work/order`처럼 붙일 수도 있습니다(`=` 뒤의 `~`는 zsh가 풀지 않으므로 `$HOME`). "어제 커밋 전부 요약해줘"처럼 물으면 모두를 이름별로 묶어 보여 줍니다. 자세한 것은 [README](../README.md#작업-복사본-여러-개)에 있습니다.

```bash
claude mcp add svn -s user -- npx -y subversion-mcp@latest --root ~/work/api --root ~/work/web
```

`claude mcp list`에 `✓ Connected`가 나오고, Claude Code 안에서 `/mcp`에 도구 여섯 개가 보이면 됩니다.

### VS Code·Cursor

README의 설치 단추를 누르면 됩니다. 직접 쓰려면 작업 복사본 폴더에 아래 파일을 만듭니다.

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

설정 → 개발자 → 설정 편집에서 `claude_desktop_config.json`에 넣습니다(macOS는 `~/Library/Application Support/Claude/`).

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

- `--root`는 꼭 필요합니다. Claude Desktop에는 프로젝트 폴더가 없습니다. `~`는 풀리지 않으니 전체 경로를 씁니다.
- `env.PATH`는 Dock에서 띄운 Claude Desktop이 `npx`·`svn`을 찾게 해 줍니다. `which npx`·`which svn`이 보여 주는 폴더가 들어 있어야 합니다. nvm을 쓴다면 `~/.nvm/versions/node/v22.x.x/bin` 같은 폴더를 넣습니다.
- 저장한 뒤 Claude Desktop을 완전히 종료하고(⌘Q) 다시 엽니다.

## 써 보기

```text
이 작업 복사본 상태 알려줘
```

저장소 주소, 받아 둔 리비전, 서버 HEAD가 나오면 잘 붙은 것입니다. 그다음은 "어제 올라온 커밋 요약해줘", "이 줄 누가 왜 바꿨어?", "내가 지금 뭐 고치고 있었지?"처럼 물어보면 됩니다.

## 문제 해결

| 증상 | 원인 | 해결 |
| --- | --- | --- |
| `svn command not found. …` | 서버가 `svn`을 못 찾음 | 터미널에서 `which svn` 확인. Claude Desktop이면 `env.PATH`에 그 폴더를 넣습니다 |
| `✗ Failed to connect` (Claude Code) | `npx`가 꾸러미를 못 받거나 Node가 오래됨 | 터미널에서 `npx -y subversion-mcp@latest`를 직접 실행해 오류를 봅니다. `subversion-mcp running on stdio`가 나오면 정상(Ctrl+C) |
| `Could not reach the repository server. …` | VPN, 비밀번호 미저장, 인증서, 프록시 | [svn 인증](#svn-인증)의 확인 명령 |
| `svn: E000022: Error converting entry … to UTF-8` | `C.UTF-8` 로케일이 없음 | [RHEL 계열 로케일](#rhelrockyalmalinuxcentos-stream) 참고. CentOS 7은 [위](#centos-7) |
| `Not an SVN working copy. …` | 작업 폴더가 작업 복사본이 아님 | 최상위에서 띄우거나 `--root`를 고칩니다 |
| `npm error` `EACCES` (`npm install -g`) | 시스템 Node에 전역 설치 권한 없음 | `npx`를 쓰거나 nvm으로 설치한 Node를 씁니다 |

### 프록시

**npm**: `npm config set proxy http://proxy.example.com:8080`, `npm config set https-proxy http://proxy.example.com:8080`. 사내 저장소는 `npm config set registry <주소>`.

**svn**: `~/.subversion/servers`의 `[global]`에 넣습니다.

```ini
[global]
http-proxy-host = proxy.example.com
http-proxy-port = 8080
```

이 서버는 `HTTP_PROXY`·`HTTPS_PROXY`·`NO_PROXY` 환경변수도 svn에 넘깁니다.

### 한글

커밋 메시지와 파일 이름은 svn의 XML 출력(UTF-8)으로 읽어서 깨지지 않습니다. 소스 파일 자체가 EUC-KR(CP949)처럼 UTF-8이 아닌 인코딩이면 `svn_diff`·`svn_cat`·`svn_blame`에 `encoding`(예: `cp949`)을 주면 읽습니다.

## 업데이트와 삭제

- **업데이트**: `@latest`로 등록했다면 클라이언트를 다시 시작할 때 새 판을 받습니다. 안 바뀌면 `rm -rf ~/.npm/_npx` 후 다시 시작합니다.
- **삭제**: `claude mcp remove svn` (전역 범위로 등록했다면 `-s user`). VS Code·Cursor·Claude Desktop은 설정 파일에서 `svn` 항목을 지웁니다.
