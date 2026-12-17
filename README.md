# subversion-mcp

**SVN 작업 복사본을 AI가 읽게 합니다. 바꾸지는 않습니다.**

[![npm version](https://img.shields.io/npm/v/subversion-mcp.svg)](https://www.npmjs.com/package/subversion-mcp)
[![CI](https://github.com/pergic/subversion-mcp/actions/workflows/ci.yml/badge.svg)](https://github.com/pergic/subversion-mcp/actions/workflows/ci.yml)
[![license](https://img.shields.io/npm/l/subversion-mcp.svg)](LICENSE)
[![MCP Registry](https://img.shields.io/badge/dynamic/json?url=https%3A%2F%2Fregistry.modelcontextprotocol.io%2Fv0%2Fservers%3Fsearch%3Dio.github.pergic%2Fsubversion-mcp%26version%3Dlatest&query=%24.servers%5B0%5D.server.version&label=MCP%20Registry&color=blue)](https://registry.modelcontextprotocol.io/v0/servers?search=io.github.pergic/subversion-mcp)

Claude Code·Cursor·VS Code 같은 AI 에이전트에 Subversion(SVN) 도구 여섯 개를 붙이는 MCP 서버입니다. "어제 팀에서 뭐가 바뀌었어?", "이 줄은 누가 왜 고쳤어?", "내가 지금 뭘 고치고 있었지?"를 AI가 직접 저장소를 보고 답합니다. `svn update`·`commit`·`revert`는 없습니다. 작업 복사본을 바꾸는 일은 사람이 정합니다.

[English](README-EN.md) · [Windows 설명서](docs/install-windows.md) · [macOS·Linux 설명서](docs/install-macos-linux.md) · [도구](#도구) · [안전 설계](#안전-설계) · [검증](#검증) · [자주 묻는 질문](#자주-묻는-질문)

- 🔒 **읽기 전용**: 도구 여섯 개 모두 `readOnlyHint`. 경로는 작업 폴더 안으로 묶고, `.env`·키 파일·`.git`은 막고, AI가 준 값은 svn 옵션이 되지 못합니다
- 🌏 **어느 언어든 깨지지 않습니다**: 커밋 메시지·파일 이름은 svn의 XML 출력(항상 UTF-8)으로 읽어서, 한국어(CP949)·일본어(Shift-JIS)·중국어(GBK) Windows에서도 깨지지 않습니다. 한국어 Windows에서 매일 쓰며 다듬었습니다
- 🔄 **서버의 최신 커밋까지**: `svn log`는 그냥 두면 마지막 `svn update`까지만 보여 줍니다. 이 서버는 저장소 서버의 HEAD부터 보여 주고, 아직 받지 않은 커밋에 표시를 붙입니다
- ✅ **검증**: 실제 svn으로 Ubuntu·macOS·Windows에서 테스트, 변이 테스트 점수 95.6%

## 설치

Node.js **20 이상** · svn 명령줄 클라이언트 **1.8 이상**(`svn`이 PATH에 있어야 합니다) · macOS / Linux / Windows

설치할 것은 없습니다. 아래처럼 클라이언트에 등록하면 `npx`가 받아서 실행합니다.

**운영체제별 자세한 설명서**: [Windows](docs/install-windows.md) (TortoiseSVN 명령줄 도구, 인증, 프록시, 문제 해결) · [macOS·Linux](docs/install-macos-linux.md) (Ubuntu, RHEL·Rocky, CentOS 7)

### AI 에이전트에 연결

| 쓰는 곳 | 방법 |
| --- | --- |
| Claude Code | 프로젝트 폴더에서 `claude mcp add svn -- npx -y subversion-mcp@latest` |
| VS Code·Cursor | 아래 단추로 등록합니다 |
| Codex | `codex mcp add svn -- npx -y subversion-mcp@latest --root /작업/복사본` |
| Claude Desktop | [설정 파일에 추가](#claude-desktop) (`--root` 필요) |
| 그 밖의 MCP 클라이언트 | 공식 MCP 레지스트리 [`io.github.pergic/subversion-mcp`](https://registry.modelcontextprotocol.io/v0/servers?search=io.github.pergic/subversion-mcp) |

[![VS Code에 설치](https://img.shields.io/badge/VS_Code-subversion--mcp_설치-0098FF?style=flat-square&logo=visualstudiocode&logoColor=white)](https://insiders.vscode.dev/redirect/mcp/install?name=svn&config=%7B%22command%22%3A%22npx%22%2C%22args%22%3A%5B%22-y%22%2C%22subversion-mcp%40latest%22%2C%22--root%22%2C%22%24%7BworkspaceFolder%7D%22%5D%7D) [![Cursor에 설치](https://img.shields.io/badge/Cursor-subversion--mcp_설치-000000?style=flat-square&logo=cursor&logoColor=white)](https://cursor.com/en/install-mcp?name=svn&config=eyJjb21tYW5kIjoibnB4IiwiYXJncyI6WyIteSIsInN1YnZlcnNpb24tbWNwQGxhdGVzdCIsIi0tcm9vdCIsIiR7d29ya3NwYWNlRm9sZGVyfSJdfQ%3D%3D)

### 작업 폴더

작업 폴더를 정하는 순서는 `--root <폴더>` → 환경변수 `SVN_MCP_ROOT` → 서버를 띄운 폴더입니다. Claude Code는 프로젝트 폴더에서 서버를 띄우므로 아무것도 주지 않아도 됩니다. VS Code·Cursor 단추는 `--root ${workspaceFolder}`로 열린 폴더를 넘깁니다.

### 작업 복사본 여러 개

`--root`를 여러 번 주면 서버 하나가 여러 작업 복사본을 봅니다.

```bash
claude mcp add svn -s user -- npx -y subversion-mcp@latest --root C:/work/api --root C:/work/web
```

- 이름은 폴더 이름(`api`, `web`)입니다. 직접 붙이려면 `--root 주문=C:/work/order`처럼 `이름=폴더`로 씁니다. 폴더 이름이 겹치면 이름을 붙여야 합니다
- 도구마다 `project` 입력이 생깁니다. `svn_status`·`svn_log`·`svn_info`는 `project`를 비우면 모든 작업 복사본을 이름별로 묶어 보여 줍니다. "어제 커밋 전부 요약해줘"가 한 번에 됩니다. `svn_diff`·`svn_blame`·`svn_cat`은 하나를 골라야 합니다
- 한 곳의 서버에 못 닿아도(VPN 등) 나머지 결과는 그대로 보이고, 그곳만 `ERROR:`로 표시됩니다
- `SVN_MCP_ROOT`에는 경로 구분자(Windows `;`, 그 밖은 `:`)로 여러 개를 적습니다
- 경로가 하나면 `project` 입력은 생기지 않습니다. 예전 설정은 그대로 동작합니다

### Claude Desktop

Claude Desktop에는 프로젝트 폴더가 없어서 `--root`를 줍니다. 설정 → 개발자 → 설정 편집에서 `claude_desktop_config.json`에 추가합니다.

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

## 도구

| 도구 | 하는 일 | 서버 접속 |
| --- | --- | --- |
| `svn_status` | 커밋하지 않은 변경 (수정·추가·삭제·버전 관리 안 됨) | 안 함 |
| `svn_diff` | 변경 내용(unified diff). 리비전을 주면 그 리비전과 작업 복사본 비교 | 안 함 (리비전 비교는 함) |
| `svn_log` | 커밋 목록, 최신부터. 작성자·메시지·날짜(`since`·`until`)로 거르기 | 함 |
| `svn_info` | 저장소 주소·브랜치 경로, 받아 둔 리비전, 서버보다 뒤처졌는지 | HEAD를 물을 때만 |
| `svn_blame` | 줄마다 마지막으로 바꾼 리비전·작성자·날짜 | 함 |
| `svn_cat` | 어느 리비전의 파일 내용 (BASE는 로컬 수정 전 원본) | BASE는 안 함 |

이렇게 물어보면 됩니다.

- "지난주에 팀이 올린 커밋 요약해줘" → `svn_log` (`since`)
- "로그인 관련 커밋 중에 bob이 한 것" → `svn_log` (`author`, `query`)
- "이 함수 왜 이렇게 됐어?" → `svn_blame` → `svn_log`·`svn_diff`
- "내가 지금 뭐 고치고 있었지?" → `svn_status` → `svn_diff`
- "update 안 하고 서버 최신 코드 보고 싶어" → `svn_info` → `svn_cat` (`revision: HEAD`)

출력은 AI가 읽기 좋게 줄였습니다. diff는 300줄, 파일은 400줄에서 자르고 어디서 더 볼 수 있는지 알려 줍니다.

```text
r1206 2026-12-15 bob Fix order total rounding (not in working copy yet)
r1205 2026-12-14 alice Add login rate limit
(working copy is at r1205; code from later commits is not in the local files until svn update)
```

## 안전 설계

- **바꾸는 명령이 없습니다.** 도구가 부르는 svn 명령은 `status`·`diff`·`log`·`info`·`blame`·`cat`뿐입니다
- **경로는 작업 폴더 안.** `../`, 절대 경로, 밖을 가리키는 심볼릭 링크를 거부합니다. `.env`·`.env.*`·`*.pem`·`*.key`·`id_rsa`·`id_ed25519`·`.git/`·`node_modules/`는 대소문자를 바꾸거나 링크로 돌아가도 막습니다
- **옵션 주입 차단.** 경로는 `--` 뒤에 두고, 리비전·날짜는 정해진 형식(`1200`, `HEAD`, `{2026-11-01}` 등)만 받습니다. `~/.subversion/config`의 `diff-cmd`(외부 프로그램)는 `--internal-diff`로 끕니다
- **비밀을 넘기지 않습니다.** svn에는 허용 목록의 환경변수(PATH, HOME, APPDATA, 프록시, `SVN_SSH` 등)만 넘깁니다. 클라이언트 환경에 있는 API 키는 svn까지 가지 않습니다
- **묻지 않습니다.** `--non-interactive`로 아무도 답할 수 없는 암호 입력을 기다리지 않습니다. 인증은 평소 svn이 저장해 둔 자격 증명을 씁니다
- **실패를 숨기지 않습니다.** 작업 복사본이 아닌 폴더에서 svn은 경고만 하고 빈 결과를 냅니다. 이것을 "변경 없음"으로 보이지 않게 오류로 알립니다

## 검증

| 항목 | 결과 |
| --- | --- |
| 테스트 | 112개. 임시 저장소를 만들어 실제 svn CLI로 실행 (한글 메시지·경로, CP949로 저장된 파일, 작업 복사본 여러 개, `@`가 든 파일 이름, 받지 않은 서버 커밋) |
| 운영체제 | GitHub Actions에서 Ubuntu·macOS·Windows, Node 22·24·26 |
| Node 20 | npm 꾸러미를 Node 20에 설치해 MCP로 도구 여섯 개를 부르는 스모크 테스트 |
| 변이 테스트 | [Stryker](https://stryker-mutator.io/) 727개 변이 중 **95.6%** 검출. 남은 것은 실제 svn이 내지 않는 출력의 대비값과 Windows 전용 분기 |

## 자주 묻는 질문

**Q. svn이 없다고 나옵니다.**
명령줄 `svn`이 필요합니다. Windows는 TortoiseSVN 설치 때 "command line client tools"를 고르거나 [SlikSVN](https://sliksvn.com/download/)을 설치합니다. macOS는 `brew install subversion`, Ubuntu는 `sudo apt install subversion`입니다.

**Q. VPN이 꺼져 있으면요?**
`svn_status`·`svn_diff`·`svn_cat`(BASE)은 서버 없이 됩니다. `svn_log`·`svn_blame`은 서버에 못 닿는다고 알리고 쓸 수 있는 도구를 안내합니다. `svn_info`는 로컬에서 아는 것만 보여 줍니다.

**Q. 한국어 Windows에서 커밋 메시지가 깨지지 않나요?**
`status`·`log`·`info`·`blame`은 `--xml`로 읽어서 깨지지 않습니다. 소스 파일 자체가 CP949처럼 UTF-8이 아닌 인코딩으로 저장돼 있으면, `svn_diff`·`svn_cat`·`svn_blame`에 `encoding`(예: `cp949`)을 주면 읽습니다. 모르고 그냥 부르면 도구가 "UTF-8이 아닌 줄이 있다"고 알려 주고, AI가 `encoding`을 붙여 다시 부릅니다. UTF-8 파일과 CP949 파일이 한 diff에 섞여 있어도 줄마다 판단해 둘 다 읽습니다. 지원: `cp949`·`euc-kr`, `cp932`·`shift_jis`·`euc-jp`, `cp936`·`gbk`·`gb18030`·`big5`, `windows-1252`·`latin1`, `windows-1251`.

Windows의 svn은 명령줄 인자를 시스템 코드 페이지로 받습니다. 그래서 코드 페이지에 없는 글자가 든 경로(예: 영어 Windows에서 한글 파일 이름)는 `path`로 지정할 수 없습니다. 목록·로그·diff에는 그대로 보입니다.

**Q. Windows에서 `npx`로 등록했는데 서버가 안 뜹니다.**
일부 클라이언트는 Windows에서 `npx`를 직접 실행하지 못합니다. `cmd /c npx -y subversion-mcp@latest`처럼 `cmd /c`를 앞에 붙이세요. Claude Code는 `claude mcp add svn -- cmd /c npx -y subversion-mcp@latest`입니다.

**Q. 영어로 물어보면 결과가 달라지나요?**
아니요. 서버는 프롬프트를 보지 않습니다. 모델이 질문을 도구 값(경로·리비전·작성자·날짜)으로 바꿔 넘기고, 도구 설명과 출력은 원래 영어입니다. 하나만 알아 두세요: `svn_log`의 `query`는 커밋 메시지에 쓰인 글자를 그대로 찾습니다. 팀이 커밋 메시지를 한국어로 쓴다면 "login이나 로그인으로 찾아줘"처럼 그 말도 같이 주세요.

**Q. 서버를 프로젝트마다 따로 등록하는 것과 무엇이 다른가요?**
따로 등록해도 됩니다(`svn-api`, `svn-web`처럼 이름을 달리). 다만 프로젝트마다 도구가 여섯 개씩 늘어 그 설명이 대화 공간을 차지하고, 여러 프로젝트를 한꺼번에 묻는 질문은 AI가 서버마다 따로 불러 합쳐야 합니다. [작업 복사본 여러 개](#작업-복사본-여러-개)처럼 서버 하나에 모으면 도구는 여섯 개 그대로이고 한 번에 묻습니다.

**Q. 커밋이 수만 개인 저장소에서 느리지 않나요?**
`svn_log`는 거르기가 없으면 요청한 개수만, 거르기가 있으면 최신 1000개만 읽습니다. 더 오래된 커밋은 `since`·`until`로 범위를 좁히라고 알려 줍니다.

## 개발

```bash
npm install
npm test               # 실제 svn으로 (~15초). svn이 없으면 svn 테스트는 건너뜁니다
npm run build          # build/index.mjs
npm run smoke          # 빌드한 서버를 띄워 MCP로 도구를 부릅니다
npm run test:mutation  # Stryker (~9분)
```

테스트 도구(vitest 5, Stryker)는 Node 22.12 이상이 필요합니다. 서버 자체는 Node 20에서 돕니다.


라이선스: [MIT](LICENSE)
