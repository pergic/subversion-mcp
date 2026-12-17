# Windows 설치·사용 설명서

subversion-mcp를 Windows 10·11에서 설치하고 AI 에이전트(Claude Code, VS Code, Cursor, Claude Desktop)에 연결하는 방법입니다. 회사 PC처럼 TortoiseSVN만 깔려 있고 관리자 권한이 없을 수 있는 환경을 기준으로 씁니다.

[README로](../README.md) · [macOS·Linux](install-macos-linux.md) · [English](install-windows.en.md)

**목차**: [준비물](#준비물) · [1. Node.js](#1-nodejs-설치) · [2. svn 명령줄](#2-svn-명령줄-클라이언트) · [3. 인증 확인](#3-svn-인증-확인-가장-많이-막히는-곳) · [4. 연결](#4-ai-에이전트에-연결) · [5. 써 보기](#5-써-보기) · [문제 해결](#문제-해결) · [업데이트·삭제](#업데이트와-삭제)

## 준비물

| 항목 | 필요한 것 | 확인 명령 (명령 프롬프트) |
| --- | --- | --- |
| Node.js | 20 이상 | `node --version` |
| svn 명령줄 클라이언트 | 1.8 이상, `svn.exe`가 PATH에 | `svn --version --quiet` |
| SVN 작업 복사본 | 체크아웃해 둔 폴더 (`.svn` 폴더가 있는 곳) | `svn info` (그 폴더에서) |
| AI 에이전트 | Claude Code, VS Code, Cursor, Claude Desktop 중 하나 | |

이 설명서의 명령은 모두 **명령 프롬프트(cmd)** 기준입니다. 시작 메뉴에서 `cmd`를 검색해 엽니다. PowerShell을 쓸 때 다른 점은 [PowerShell에서](#powershell에서)에 있습니다.

> **설치하고 나면 프로그램을 다시 여세요.** Node.js나 svn을 설치하면 PATH가 바뀌는데, 이미 열려 있던 명령 프롬프트·Claude Code·VS Code는 옛 PATH를 그대로 씁니다. "svn이 없다"는 오류의 절반은 이것입니다.

## 1. Node.js 설치

이미 있는지 확인합니다.

```bat
node --version
```

`v20.x.x` 이상이 나오면 다음 단계로 넘어갑니다. `'node'은(는) 내부 또는 외부 명령... 아닙니다`가 나오거나 `v18` 이하면 설치합니다.

- **설치 프로그램**: [nodejs.org](https://nodejs.org/)에서 **LTS** 버전의 Windows Installer(.msi)를 받아 기본값으로 설치합니다. 관리자 권한이 필요합니다.
- **winget** (Windows 10 1809 이상·11): `winget install OpenJS.NodeJS.LTS`
- **관리자 권한이 없으면**: IT 부서에 Node.js LTS 설치를 요청하는 것이 가장 쉽습니다. 직접 하려면 nodejs.org의 Windows Binary(.zip)를 받아 `C:\Users\<사용자>\tools\node` 같은 곳에 풀고, 시스템 설정 → "계정의 환경 변수 편집"에서 사용자 변수 `Path`에 그 폴더를 추가합니다.

새 명령 프롬프트를 열고 다시 확인합니다.

```bat
node --version
npx --version
```

## 2. svn 명령줄 클라이언트

TortoiseSVN을 쓰고 있어도 **명령줄 `svn.exe`는 기본 설치에 들어 있지 않습니다.** 이 서버는 `svn.exe`를 실행하므로 따로 갖춰야 합니다.

```bat
svn --version --quiet
```

버전(예: `1.14.5`)이 나오면 다음 단계로 넘어갑니다. **1.8 이상**이면 됩니다. `'svn'은(는) 내부 또는 외부 명령... 아닙니다`가 나오면 아래 중 하나로 설치합니다.

### 방법 A. TortoiseSVN에 명령줄 도구 추가 (TortoiseSVN을 쓰는 경우 권장)

1. 설정 → 앱 → 설치된 앱에서 **TortoiseSVN**을 찾아 **수정**을 누릅니다. 설치 파일(`TortoiseSVN-....msi`)을 다시 실행해도 됩니다.
2. **Modify**를 고릅니다.
3. 기능 목록에서 **command line client tools**를 눌러 **Will be installed on local hard drive**로 바꿉니다.
4. 설치를 마칩니다. `C:\Program Files\TortoiseSVN\bin`이 PATH에 들어갑니다.
5. **새** 명령 프롬프트에서 `svn --version --quiet`를 다시 확인합니다.

TortoiseSVN과 명령줄 svn은 같은 저장 공간(`%APPDATA%\Subversion`)의 자격 증명·인증서 신뢰를 함께 씁니다. TortoiseSVN에서 비밀번호를 저장해 두었다면 명령줄 svn도 그대로 씁니다.

### 방법 B. SlikSVN (TortoiseSVN 없이 명령줄만)

[SlikSVN](https://sliksvn.com/download/)에서 64비트 설치 파일을 받아 설치합니다. `svn.exe`와 `svnadmin.exe`가 PATH에 들어갑니다. Chocolatey를 쓴다면 `choco install sliksvn`.

### 작업 복사본 형식

svn 1.8부터 1.14까지는 작업 복사본 형식이 같습니다. TortoiseSVN 1.14로 체크아웃한 폴더를 명령줄 svn 1.8로 읽어도 됩니다. 반대로 svn 1.7 이하는 이 형식을 읽지 못합니다.

## 3. svn 인증 확인 (가장 많이 막히는 곳)

이 서버는 svn을 `--non-interactive`로 실행합니다. 아무도 대답할 수 없는 비밀번호 입력 창을 기다리지 않기 위해서입니다. 그래서 **svn이 비밀번호와 서버 인증서를 미리 기억하고 있어야** `svn_log`·`svn_blame`·`svn_info`(서버 HEAD)가 동작합니다.

작업 복사본 폴더에서 이렇게 확인합니다.

```bat
cd /d C:\work\my-project
svn info -r HEAD --non-interactive
```

| 결과 | 뜻 | 할 일 |
| --- | --- | --- |
| `Revision: 12345` 같은 정보가 나옴 | 준비 끝 | 다음 단계로 |
| `E215004` / `No more credentials` / `authorization failed` | 저장된 비밀번호가 없음 | 아래 **비밀번호 저장** |
| `E230001` / `Server certificate verification failed` | 회사 서버 인증서를 아직 신뢰하지 않음 | 아래 **인증서 신뢰** |
| `E170013` / `Unable to connect` | 서버에 못 닿음 | VPN·사내망 연결, [프록시](#회사-프록시-뒤에-있을-때) 확인 |

**비밀번호 저장**: `--non-interactive` 없이 한 번 실행해 비밀번호를 입력하고 저장에 동의합니다.

```bat
svn info -r HEAD
```

TortoiseSVN에서 "인증 정보 저장"을 체크하고 한 번 로그인해도 같습니다.

**인증서 신뢰**: 같은 명령을 `--non-interactive` 없이 실행하면 인증서 정보와 함께 `(R)eject, accept (t)emporarily or accept (p)ermanently?`를 묻습니다. 회사 서버가 맞는지 확인하고 `p`를 누릅니다.

다시 `svn info -r HEAD --non-interactive`가 정보를 내면 준비가 끝났습니다.

> 서버에 못 닿아도 `svn_status`·`svn_diff`·`svn_cat`(BASE)은 동작합니다. 이 셋은 작업 복사본만 봅니다.

## 4. AI 에이전트에 연결

### Claude Code

Windows에서는 `npx` 앞에 **`cmd /c`를 붙여야** 합니다. Claude Code가 Windows에서 `npx`(실제로는 `npx.cmd`)를 바로 실행하지 못하기 때문입니다.

**방법 1. 작업 복사본마다 등록 (기본)**

```bat
cd /d C:\work\my-project
claude mcp add svn -- cmd /c npx -y subversion-mcp@latest
claude
```

- 작업 복사본의 **최상위 폴더**(`.svn` 폴더가 있는 곳)에서 등록하고, Claude Code도 그 폴더에서 띄웁니다.
- 이렇게 등록하면 그 폴더에서 띄울 때만 붙습니다. 서버는 Claude Code를 띄운 폴더를 작업 폴더로 씁니다.

**방법 2. 어디서 띄우든 같은 작업 복사본**

```bat
claude mcp add svn -s user -- cmd /c npx -y subversion-mcp@latest --root C:/work/my-project
```

- `-s user`는 모든 폴더에서 이 서버를 쓴다는 뜻입니다.
- 경로는 `C:/work/my-project`와 `C:\work\my-project` 둘 다 됩니다. 공백이 있으면 `"C:/work/my project"`처럼 따옴표로 감쌉니다.

**방법 3. 작업 복사본 여러 개를 한 서버로**

```bat
claude mcp add svn -s user -- cmd /c npx -y subversion-mcp@latest --root C:/work/api --root C:/work/web
```

- `--root`를 여러 번 줍니다. 이름은 폴더 이름(`api`, `web`)이고, `--root 주문=C:/work/order`처럼 직접 붙일 수도 있습니다. 폴더 이름이 겹치면(예: 두 브랜치가 모두 `trunk`) 이름을 붙여야 합니다.
- "어제 커밋 전부 요약해줘"처럼 물으면 모든 작업 복사본을 이름별로 묶어 보여 줍니다. 하나만 보려면 "api 쪽 로그 보여줘"처럼 이름을 말하면 됩니다.
- 한 곳의 서버에 못 닿아도 나머지 결과는 보이고, 그곳만 `ERROR:`로 나옵니다.
- 서버를 `svn-api`, `svn-web`처럼 따로 등록해도 되지만, 도구가 프로젝트마다 여섯 개씩 늘어납니다.

**확인**

```bat
claude mcp list
```

`svn: cmd /c npx -y subversion-mcp@latest - ✓ Connected`가 나오면 됩니다. 처음에는 `npx`가 꾸러미를 받느라 10초쯤 걸릴 수 있습니다. Claude Code 안에서는 `/mcp`를 입력하면 도구 여섯 개가 보입니다.

#### PowerShell에서

PowerShell(특히 Windows PowerShell 5.1)은 `--`를 자기 것으로 처리해 `claude`에 넘기지 않을 수 있습니다. 등록 명령은 명령 프롬프트에서 실행하는 것이 안전합니다. PowerShell에서 해야 하면 `--`를 따옴표로 감쌉니다.

```powershell
claude mcp add svn '--' cmd /c npx -y subversion-mcp@latest
```

### VS Code

README의 **VS Code에 설치** 단추를 누르면 등록됩니다. 서버가 뜨지 않으면(`npx`를 찾지 못하는 경우) 작업 복사본 폴더에 `.vscode/mcp.json`을 만들어 `cmd /c`로 띄웁니다.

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

파일을 저장하면 `svn` 위에 **시작** 표시가 나옵니다. 누르고 Copilot 채팅을 에이전트 모드로 씁니다.

### Cursor

README의 **Cursor에 설치** 단추를 쓰거나, 작업 복사본 폴더에 `.cursor/mcp.json`을 만듭니다.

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

설정 → MCP에서 `svn`이 켜져 있고 도구 여섯 개가 보이는지 확인합니다.

### Claude Desktop

1. Claude Desktop에서 설정 → 개발자 → **설정 편집**을 누릅니다. `%APPDATA%\Claude\claude_desktop_config.json`이 열립니다.
2. 아래를 넣습니다. Claude Desktop에는 프로젝트 폴더가 없으므로 `--root`가 꼭 필요합니다.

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

3. JSON 안에서 경로는 `/`로 쓰거나 `\\`로 두 번 씁니다(`C:\\work\\my-project`). `\` 하나는 JSON 오류가 납니다.
4. Claude Desktop을 **완전히 종료**(트레이 아이콘 → 종료)했다가 다시 엽니다.

## 5. 써 보기

처음에는 이렇게 물어보세요.

```text
이 작업 복사본 상태 알려줘
```

저장소 주소, 받아 둔 리비전, 서버 HEAD가 나오면 잘 붙은 것입니다. 그다음은 평소 말로 물으면 됩니다.

- "어제부터 오늘까지 올라온 커밋 요약해줘"
- "update 안 한 서버 커밋 있어? 뭐가 바뀌었어?"
- "src/order/Total.java 이 줄 누가 언제 왜 바꿨어?"
- "내가 지금 고치고 있는 거 정리해줘"
- "update 안 하고 서버 최신 Total.java 보여줘"

도구가 처음 실행될 때 Claude Code가 허락을 묻습니다. 여섯 개 모두 읽기 전용이라 "항상 허용"해도 작업 복사본은 바뀌지 않습니다.

## 문제 해결

### 오류 메시지별

| 메시지 | 원인 | 해결 |
| --- | --- | --- |
| `svn command not found. A Subversion command-line client must be on PATH.` | `svn.exe`가 없거나, 설치 전에 열린 프로그램이라 PATH를 모름 | [2단계](#2-svn-명령줄-클라이언트) 후 Claude Code·VS Code·Claude Desktop을 **다시 시작** |
| `Could not reach the repository server. …` | VPN 꺼짐, 비밀번호 미저장, 인증서 미신뢰, 프록시 | [3단계](#3-svn-인증-확인-가장-많이-막히는-곳)의 확인 명령으로 원인을 봅니다 |
| `svn: E230001: Server certificate verification failed` | 회사 서버 인증서를 신뢰하지 않음 | [인증서 신뢰](#3-svn-인증-확인-가장-많이-막히는-곳) |
| `Not an SVN working copy. …` | 작업 폴더가 작업 복사본이 아님 | Claude Code를 작업 복사본 최상위에서 띄우거나 `--root`를 고칩니다 |
| `Path is outside the working copy root` | 작업 폴더 밖의 경로를 물음 | 다른 작업 복사본이면 [방법 3](#4-ai-에이전트에-연결)처럼 `--root`로 추가합니다 |
| `Two working folders are both named "…"` | `--root`로 준 폴더들의 이름이 겹침 | `--root 이름=폴더`로 이름을 붙입니다 |
| `path needs project` | 작업 복사본이 여럿인데 어느 것인지 말하지 않음 | 질문에 프로젝트 이름을 넣습니다 |
| `Access denied (secret file, .git or node_modules)` | `.env`·키 파일 같은 비밀 파일 | 일부러 막은 것입니다 |

### `claude mcp list`에서 ✗ Failed to connect

1. `cmd /c`를 붙였는지 확인합니다. `claude mcp get svn`으로 등록된 명령을 봅니다. 잘못됐으면 `claude mcp remove svn` 후 다시 등록합니다.
2. 명령 프롬프트에서 서버를 직접 띄워 봅니다. `subversion-mcp running on stdio`가 나오면 서버는 정상입니다(Ctrl+C로 끕니다).
   ```bat
   cd /d C:\work\my-project
   npx -y subversion-mcp@latest
   ```
3. 여기서 `npm error`가 나면 npm이 꾸러미를 받지 못한 것입니다. 아래 [회사 프록시](#회사-프록시-뒤에-있을-때)를 봅니다.

### 회사 프록시 뒤에 있을 때

**npm이 꾸러미를 못 받을 때** (`npx`가 `ETIMEDOUT`, `ECONNRESET`, `UNABLE_TO_GET_ISSUER_CERT`):

```bat
npm config set proxy http://proxy.example.com:8080
npm config set https-proxy http://proxy.example.com:8080
```

사내 npm 저장소(Nexus 등)가 있으면 `npm config set registry <주소>`. 회사가 HTTPS를 검사하는 프록시를 쓰면 회사 루트 인증서가 필요합니다: `npm config set cafile C:\path\to\company-root.pem`. 프록시 주소와 인증서는 IT 부서에 물어보세요.

**svn이 서버에 못 닿을 때**: `%APPDATA%\Subversion\servers` 파일의 `[global]` 아래에 넣습니다.

```ini
[global]
http-proxy-host = proxy.example.com
http-proxy-port = 8080
http-proxy-exceptions = *.internal.example.com
```

### 매번 `npx`로 받는 게 느리거나 막힐 때

한 번 전역으로 설치해 두고 그것을 씁니다.

```bat
npm install -g subversion-mcp
claude mcp add svn -- cmd /c subversion-mcp
```

업데이트는 `npm install -g subversion-mcp@latest`.

### 한글이 깨져 보일 때

- **커밋 메시지·파일 이름**: `svn_status`·`svn_log`·`svn_info`·`svn_blame`은 svn의 XML 출력(항상 UTF-8)을 읽어서 깨지지 않습니다. 깨진다면 알려 주세요.
- **diff·파일 내용**: 소스 파일이 UTF-8이면 그대로 보입니다. **소스 파일 자체가 CP949(EUC-KR)로 저장돼 있으면** `svn_diff`·`svn_cat`·`svn_blame`에 `encoding: cp949`를 줍니다. 그냥 물어도 도구가 "UTF-8이 아닌 줄이 있다"고 알려 AI가 다시 부르지만, 저장소가 CP949라는 걸 알면 처음부터 "cp949로 보여줘"라고 하는 게 빠릅니다. UTF-8 파일과 섞여 있어도 둘 다 읽습니다.
- **경로에 한글을 줄 때**: Windows의 svn은 명령줄 인자를 시스템 코드 페이지로 받습니다. 한국어 Windows(CP949)는 한글 경로가 되지만, 영어 Windows에서는 한글 파일 이름을 `path`로 지정할 수 없습니다. 목록·로그·diff에는 그대로 보입니다.

### 새 버전이 안 받아질 때

`@latest`를 붙여도 `npx`가 예전에 받아 둔 판을 쓸 수 있습니다. 캐시 폴더 `%LOCALAPPDATA%\npm-cache\_npx`를 지우고 클라이언트를 다시 시작합니다.

```bat
rmdir /s /q "%LOCALAPPDATA%\npm-cache\_npx"
```

### 백신 때문에 첫 실행이 느릴 때

회사 백신이 `npx`가 받은 파일을 검사하느라 첫 연결이 30초 넘게 걸리기도 합니다. 두 번째부터는 빨라집니다. 계속 느리면 [전역 설치](#매번-npx로-받는-게-느리거나-막힐-때)를 쓰세요.

### WSL에서 Claude Code를 쓸 때

WSL 안에서 Claude Code를 띄우면 서버도 WSL(Linux)에서 돕니다. svn은 WSL 안에 따로 설치하고(`sudo apt install subversion`), `cmd /c` 없이 등록합니다. [macOS·Linux 설명서](install-macos-linux.md)를 따르세요. `/mnt/c/...`의 작업 복사본도 읽을 수 있지만 Windows 디스크를 거쳐서 느립니다.

## 업데이트와 삭제

- **업데이트**: `@latest`로 등록했다면 클라이언트를 다시 시작할 때 새 판을 받습니다. 안 바뀌면 [캐시를 지웁니다](#새-버전이-안-받아질-때).
- **삭제**: `claude mcp remove svn` (방법 2·3으로 등록했다면 `claude mcp remove svn -s user`). VS Code·Cursor·Claude Desktop은 설정 파일에서 `svn` 항목을 지웁니다. 전역 설치했다면 `npm uninstall -g subversion-mcp`.

## 이 서버가 하지 않는 것

- 작업 복사본을 바꾸지 않습니다. `svn update`·`commit`·`revert`·`cleanup` 도구가 없습니다.
- 비밀번호를 묻거나 저장하지 않습니다. svn이 이미 저장해 둔 자격 증명만 씁니다.
- svn에 API 키 같은 환경변수를 넘기지 않습니다. PATH·APPDATA·프록시 같은 허용 목록만 넘깁니다.
- `.env`·`*.key`·`*.pem`·`id_rsa`·`.git` 같은 비밀 파일은 읽지 않습니다.

AI 에이전트(예: Claude Code)는 이 서버와 별개로 자기 도구로 파일을 읽거나 명령을 실행할 수 있습니다. 위 제한은 이 서버의 도구에만 해당합니다.
