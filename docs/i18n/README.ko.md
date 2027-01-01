# PinePaper MCP Server

> AI 어시스턴트에게 동영상, 색칠 도안, 포스터, 움직이는 로고를 부탁해 보세요. 내 컴퓨터에서 무료로 만들어집니다.

[English](../../README.md) · [简体中文](README.zh-CN.md) · [日本語](README.ja.md) · **한국어** · [Español](README.es.md) · [Português (BR)](README.pt-BR.md) · [Français](README.fr.md) · [Deutsch](README.de.md) · [हिन्दी](README.hi.md)

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="../../assets/brand/pinepaper-lockup-horizontal-white.svg">
    <img src="../../assets/brand/pinepaper-lockup-horizontal.svg" alt="PinePaper" width="360">
  </picture>
  <br>
  <img src="../../assets/hero.svg" alt="PinePaper MCP" width="840">
</p>

PinePaper는 AI 동영상, 애니메이션, 모션 그래픽을 위한 오픈 소스 MCP 서버(Model Context Protocol)입니다. Claude Desktop, Claude Code, Cursor, VS Code, Codex, Gemini CLI, Windsurf 등 MCP 클라이언트에서 쓸 수 있습니다. 원하는 것을 말로 설명하면 어시스턴트가 그리고, 내 브라우저가 MP4, WebM, GIF, 그림, 인쇄용 페이지, 애니메이션 SVG로 만들어 줍니다.

- **무료, 오픈 소스.** MIT 라이선스이며 계정, 크레딧, 워터마크가 없습니다.
- **내 컴퓨터에서 제작.** 내 Chrome, Edge, Brave가 PinePaper Studio 페이지를 열고 그 안에서 동영상을 만듭니다.
- **여러 가지 용도로.** 3D 제품 영상, 색칠 도안, 수업용 퍼즐, SNS 게시물, 차트, 초대장, 방송 화면, 애니메이션 SVG.
- **쉬운 수정.** 문구, 언어, 색을 바꿔 달라고 하면 원래 그림 파일에서 영상을 다시 만듭니다. 내 컴퓨터의 편집기에서 직접 고칠 수도 있습니다: `pinepaper-mcp preview film.mp4`.

**시작하는 세 가지 방법:** [AI 어시스턴트에 추가](#설치)하거나, [명령줄](#명령줄)에서 쓰거나, 브라우저에서 쓰는 호스팅 서비스인 [PinePaper Cloud](https://cloud.pinepaper.studio/?utm_source=github&utm_medium=readme&utm_campaign=top)를 여세요. AI 에이전트는 [이 단계](../AGENT_INSTALL.md)로 직접 설정할 수 있습니다([일반 텍스트](https://raw.githubusercontent.com/pinepaper/mcp-server/main/docs/AGENT_INSTALL.md), 영어).

## 한 문장으로 만든 것

모든 예시는 노트북 한 대에서 아래 적힌 문장으로 만들었고, 손으로 고친 것은 없습니다. 원래 문장은 영어이고 그 아래가 번역입니다. 한국어로 부탁해도 됩니다.

<table>
<tr>
<td width="50%" valign="top" align="center"><b>제품 브랜드</b><br><img src="https://raw.githubusercontent.com/pinepaper/mcp-server/main/docs/examples/perfume.gif" width="400" alt="제품 브랜드"><br><sub>"Make a 5 second 3D film of a glass perfume bottle turning slowly on wet black stone, with soft studio light. The name Noctelle appears under it. 1280x720."<br><i>젖은 검은 돌 위에서 유리 향수병이 천천히 도는 5초짜리 3D 영상. 부드러운 스튜디오 조명이고 아래에 Noctelle이라는 이름이 나타납니다.</i></sub></td>
<td width="50%" valign="top" align="center"><b>도넛 가게</b><br><img src="https://raw.githubusercontent.com/pinepaper/mcp-server/main/docs/examples/donuts.gif" width="400" alt="도넛 가게"><br><sub>"Make a cheerful 5 second 3D animation of a donut with pink icing and sprinkles spinning in the air, for a shop called Ring Road Donuts. 1280x720."<br><i>분홍 아이싱과 스프링클을 얹은 도넛이 공중에서 도는 경쾌한 5초 3D 애니메이션. Ring Road Donuts라는 가게용입니다.</i></sub></td>
</tr>
<tr>
<td width="50%" valign="top" align="center"><b>인스타그램의 빵집</b><br><img src="https://raw.githubusercontent.com/pinepaper/mcp-server/main/docs/examples/bakery.gif" height="340" alt="인스타그램의 빵집"><br><sub>"Make a 5 second vertical video for Instagram: Early Bird Bakery, fresh bread from 6 am. 1080x1920."<br><i>인스타그램용 5초 세로 영상: Early Bird Bakery, 아침 6시부터 갓 구운 빵.</i></sub></td>
<td width="50%" valign="top" align="center"><b>4살 아이의 부모</b><br><img src="https://raw.githubusercontent.com/pinepaper/mcp-server/main/docs/examples/dinosaur.png" height="340" alt="4살 아이의 부모"><br><sub>"Make a printable coloring page of a friendly dinosaur for my 4 year old. Letter size, PDF."<br><i>4살 아이를 위한 친근한 공룡 색칠 도안, 인쇄용.</i> · <a href="../examples/dinosaur.pdf">PDF</a></sub></td>
</tr>
<tr>
<td width="50%" valign="top" align="center"><b>수학 수업</b><br><img src="https://raw.githubusercontent.com/pinepaper/mcp-server/main/docs/examples/pizza.gif" width="400" alt="수학 수업"><br><sub>"Make a 6 second animation for my 4th graders that shows why 1/2 and 2/4 are the same amount, using a pizza. 1280x720."<br><i>1/2과 2/4가 왜 같은 양인지 피자로 보여 주는 4학년용 6초 애니메이션.</i></sub></td>
<td width="50%" valign="top" align="center"><b>회사 보고</b><br><img src="https://raw.githubusercontent.com/pinepaper/mcp-server/main/docs/examples/kpi.gif" width="400" alt="회사 보고"><br><sub>"Make a 5 second animated chart: weekly orders Monday to Friday were 42, 58, 51, 77 and 96. Highlight Friday. Title: Orders this week. 1280x720."<br><i>5초 애니메이션 차트: 월요일부터 금요일까지 주문 수는 42, 58, 51, 77, 96. 금요일을 강조.</i></sub></td>
</tr>
</table>

**[더 많은 예시와 각각의 문장 보기(영어) →](../EXAMPLES.md)**

## 직접 고치기

어시스턴트가 그린 것을 내 컴퓨터의 편집기에서 열 수 있습니다. 이 패키지에 들어 있으며 무료입니다.

```bash
npx -y -p puppeteer-core -p @pinepaper.studio/mcp-server pinepaper-mcp preview ~/Downloads/PinePaper/output.mp4
```

<p align="center"><img src="https://raw.githubusercontent.com/pinepaper/mcp-server/main/docs/images/local-editor.png" width="760" alt="포스터를 연 편집기. 제목이 선택되어 있다"></p>

- **한 부분을 클릭**하면 옮기고, 크기와 색을 바꾸고, 숨기고, 글자를 고칠 수 있습니다. 모든 단계는 되돌릴 수 있습니다.
- **Save film**은 보이는 그대로 영상을 다시 만듭니다.
- **Make editable**은 그림이나 페이지를 실제 글자가 있는 개별 요소로 바꾸어 PinePaper Studio에서 엽니다. 영상은 하나의 그림으로 남습니다.

편집기에는 파일 옆에 저장된 그림 파일(예: `output.mp4.draw.js`)이 필요합니다. 두 파일을 함께 두세요.

## 브랜드 키트 사용

프로젝트 폴더나 `~/Downloads/PinePaper/`에 **`pinepaper.kit.md`**(권장), `pinepaper.kit.json` 또는 `DESIGN.md`를 두면 모든 영상, 포스터, PDF, 편집 가능한 장면에 브랜드 색상, 글꼴(27종, 세리프 트루 이탤릭 8종 포함), 로고, 모션 규칙이 자동 적용됩니다([docs/BRAND_KIT.md](../BRAND_KIT.md)):

```markdown
---
name: "Studio North"
colors:
  primary: "#1B4332"
  secondary: "#2D6A4F"
  accent: "#FFB703"
  background: "#FFF8E7"
  text: "#1B1B1B"
fonts:
  heading: "Instrument Serif"
  body: "JetBrains Mono"
logo: "./assets/logo.svg"
motion: "editorial"
radius: 12
---

## Motion & Pacing
- Hold hero titles for 1.5s; crisp ease-out settles with no bounce.
```

## 설치

**어시스턴트에게 맡기기.** 명령을 실행할 수 있는 어시스턴트에 아래 내용을 붙여 넣으세요.

```text
Install PinePaper for me. Follow https://raw.githubusercontent.com/pinepaper/mcp-server/main/docs/AGENT_INSTALL.md and send me the test film.
```

**직접 하기.** [Node](https://nodejs.org) 22.13 이상과 Chrome, Edge, Brave, Chromium 중 하나가 필요합니다.

**Claude Desktop:** [pinepaper-mcp-server.mcpb](https://github.com/pinepaper/mcp-server/releases/latest/download/pinepaper-mcp-server.mcpb) 파일을 내려받아 여세요.

**Claude Code:**

```bash
claude mcp add pinepaper -- npx -y -p puppeteer-core -p @pinepaper.studio/mcp-server pinepaper-mcp
```

**Cursor, VS Code, Codex 등 다른 클라이언트:** 클라이언트의 MCP 설정에 아래 내용을 추가하세요.

```json
{
  "mcpServers": {
    "pinepaper": {
      "command": "npx",
      "args": ["-y", "-p", "puppeteer-core", "-p", "@pinepaper.studio/mcp-server", "pinepaper-mcp"]
    }
  }
}
```

컴퓨터에 브라우저가 없나요? 먼저 설치하세요. Debian은 `apt-get install -y chromium`, Ubuntu는 `npx -y playwright install --with-deps chromium`입니다. 다른 설치 방법은 [레퍼런스](../REFERENCE.md#install-options)에 있습니다.

## 명령줄

어시스턴트가 할 수 있는 일은 MCP 클라이언트 없이 터미널에서도 됩니다. 한 번만 설치하세요.

```bash
npm install -g @pinepaper.studio/mcp-server puppeteer-core
```

또는 아래 명령 앞에 `npx -y -p puppeteer-core -p @pinepaper.studio/mcp-server` 를 붙이세요.

| 명령 | 하는 일 |
|---|---|
| `pinepaper-mcp doctor --launch` | Node, 브라우저, Studio, 내보내기 폴더를 점검하고 브라우저를 실행한 뒤 고칠 점을 알려 줍니다 |
| `pinepaper-mcp browser verify` | 브라우저를 실행해 동영상과 3D가 되는지 알려 줍니다 |
| `pinepaper-mcp setup cursor` | 클라이언트용 설정을 출력합니다: `claude-desktop`, `claude-code`, `cursor`, `vscode`, `codex` |
| `pinepaper-mcp call pinepaper_draw '{"width":1280,"height":720,"duration":5,"output":"film.mp4"}'` | 내보내기 폴더의 `scene.js`를 영상으로 만듭니다. `call`은 이름으로 어떤 툴이든 실행합니다 |
| `pinepaper-mcp tools search chart` | 툴을 찾습니다. `tools show <name>`은 필요한 입력을 보여 줍니다 |
| `pinepaper-mcp docs --list` | 포함된 안내서 목록입니다. `docs <name>`은 하나를 보여 줍니다 |
| `pinepaper-mcp init my-video` | 템플릿으로 프로젝트를 시작합니다 |
| `pinepaper-mcp preview film.mp4` | 그려진 영상이나 그림을 내 컴퓨터의 편집기에서 엽니다. 각 부분을 옮기고, 글자와 색을 바꾸고, 다시 저장합니다 |
| `pinepaper-mcp preview my-video --watch` | 변경 내용을 따라가는 창에서 엽니다 |
| `pinepaper-mcp check my-video` | 만들기 전에 실수를 찾습니다 |
| `pinepaper-mcp render my-video -f mp4 -o final.mp4` | MP4, WebM, GIF, SVG, PNG, PDF를 만듭니다 |

스크립트용 출력은 `--json`, 모든 옵션은 `--help`를 붙이세요. 나머지는 [명령 레퍼런스](../REFERENCE.md#cli-commands)에 있습니다.

## 처음 부탁해 볼 것

사람에게 말하듯 부탁하세요. 길이, 크기, 화면에 넣을 정확한 문구를 알려 주면 좋습니다.

| 원하는 것 | 이렇게 말해 보세요 |
|---|---|
| SNS 게시물 | "인스타그램용 5초 세로 영상을 만들어 줘. 새벽빵집, 아침 6시부터 갓 구운 빵." |
| 3D 제품 | "스튜디오 조명 아래 천천히 도는 헤드폰의 5초 3D 영상을 만들어 줘." |
| 색칠 도안 | "4살 아이가 칠할 친근한 공룡 색칠 도안을 인쇄용으로 만들어 줘. A4, PDF." |
| 숫자 | "요일별 주문 수 애니메이션 차트를 만들어 줘. 42, 58, 51, 77, 96. 금요일을 강조해 줘." |
| 다른 버전 | "그 영상을 영어로, 진한 초록 배경으로 다시 만들어 줘." |
| 편집할 수 있는 것 | "PinePaper로 우리 로고의 편집 가능한 장면을 만들고 애니메이션 SVG로 내보내 줘." |

완성된 파일은 `~/Downloads/PinePaper` 폴더에 저장됩니다.

### 그림, 또는 편집할 수 있는 장면

**기본은 그림입니다.** 어시스턴트가 그림 하나를 코드로 쓰면 영상, 이미지, 페이지가 나옵니다. 그림 파일은 `output.mp4.draw.js` 처럼 옆에 보관되므로 나중에 다시 그리지 않고 문구와 색을 바꿀 수 있습니다. 그림이나 페이지는 나중에 편집 가능한 장면으로 바꿀 수도 있습니다. 그렇게 요청하거나 편집기에서 “Make editable”을 누르세요.

**편집할 수 있는 장면**은 따로따로 된 요소로 이루어져 옮기고, 꾸미고, 서로 연결하고, PinePaper Studio에서 열 수 있습니다. PinePaper라는 이름과 함께 애니메이션 SVG, Lottie 파일, 순서도, 지도 등 원하는 것을 말하세요. 서버에는 모두 **189개의 툴**이 있고 작업에 필요한 것만 불러옵니다. 항상 이렇게 시작하려면 `PINEPAPER_TOOLKIT=minimal`을 설정하세요.

## 내 컴퓨터에서 될까요?

| 내 컴퓨터 | 어떻게 되나 |
|---|---|
| 최신 Chrome, Edge, Brave와 그래픽 칩 | 3D를 포함해 모두 됩니다 |
| 그래픽 칩이 없거나 가상 머신 | 2D가 됩니다. 3D도 프로세서로 되지만 더 오래 걸립니다 |
| 브라우저에서 3D가 꺼져 있음 | 그림에 평면 버전이 있으면 3D 부분을 평면으로 그리고, 답변에서 알려 줍니다 |
| 부탁한 영상에 비해 너무 느림 | 시작하기 전에 멈추고, 걸렸을 시간을 알려 주며 더 가벼운 버전을 제안합니다 |
| 실행할 수 있는 브라우저가 없음 | 아무것도 만들지 않고, 무엇을 설치해야 하는지 알려 줍니다 |

시작하기 전에 점검하려면:

```bash
npx -y -p puppeteer-core -p @pinepaper.studio/mcp-server pinepaper-mcp doctor --launch
```

영상을 만드는 동안 메모리를 1GB쯤 잡아 두세요.

## 로컬 또는 Cloud

**로컬로 시작하세요.** 바로 이 패키지이며, 무료이고 이 페이지의 모든 툴이 들어 있습니다.

|  | 로컬(이 패키지) | [PinePaper Cloud](https://cloud.pinepaper.studio/?utm_source=github&utm_medium=readme&utm_campaign=local_or_cloud) |
|---|---|---|
| 가격 | 무료 | 유료, 크레딧 방식([가격](https://cloud.pinepaper.studio/pricing?utm_source=github&utm_medium=readme&utm_campaign=local_or_cloud)) |
| 계정 | 필요 없음 | 필요 |
| 실행 위치 | 내 컴퓨터 | PinePaper 서버 |
| 준비물 | Node와 브라우저 | 설치할 것 없음 |

둘은 별개의 제품이고 똑같지 않습니다. 같은 부탁도 결과가 다를 수 있습니다. 어시스턴트가 작업을 마음대로 Cloud로 옮기지 않습니다.

### PinePaper Cloud를 쓰면 좋은 때

로컬에서 영상을 만들려면 컴퓨터, 브라우저, AI 어시스턴트가 필요합니다. 그중 하나가 없거나 컴퓨터 성능이 부족하면 Cloud가 그 부분을 대신합니다.

| 이럴 때 Cloud를 쓰세요 | 얻는 것 |
|---|---|
| 휴대폰이나 태블릿을 쓰거나, 직장에서 프로그램을 설치할 수 없을 때 | 브라우저에서 실행됩니다. 설치할 것이 없습니다 |
| 내 AI 어시스턴트가 없을 때 | 사이트에서 바로 쓰는 채팅, AI 모델 포함 |
| `doctor --launch`가 직접 고칠 수 없는 문제를 찾았거나, 여기서는 영상이 너무 오래 걸릴 때 | PinePaper 서버에서 영상을 만들어 내 컴퓨터는 자유롭습니다 |
| 완성된 것에서 시작하고 싶을 때 | [수백 개의 템플릿](https://cloud.pinepaper.studio/templates?utm_source=github&utm_medium=readme&utm_campaign=when_cloud): 문구, 색, 사진, 음악만 바꾸세요 |
| 내 소프트웨어에서 영상을 만들어야 할 때 | 키와 가격 견적을 갖춘 [렌더링 API](https://cloud.pinepaper.studio/docs?utm_source=github&utm_medium=readme&utm_campaign=when_cloud) |

**잘 모르겠다면** 먼저 `doctor --launch` 를 실행하세요. 준비가 되었다면 무료인 로컬을 그대로 쓰면 됩니다. 아니라면 Cloud가 영상을 얻는 다른 방법입니다.

**비용:** 크레딧을 충전하고 쓴 만큼 냅니다. 구독은 없습니다. 렌더링 전에 매번 가격이 보이고, 실패한 렌더링은 무료입니다. **Cloud는 베타이며 새 계정은 [대기 명단에 등록](https://cloud.pinepaper.studio/waitlist?utm_source=github&utm_medium=readme&utm_campaign=when_cloud)해야 합니다.** [갤러리](https://cloud.pinepaper.studio/gallery?utm_source=github&utm_medium=readme&utm_campaign=when_cloud)와 템플릿은 누구나 볼 수 있습니다.

## 안전

**연결하는 곳:** 패키지를 위한 npm, 내 브라우저에서 영상을 만드는 페이지인 `pinepaper.studio`, 그림이 글꼴을 지정할 때의 Google Fonts입니다. 그 밖에는 필요 없습니다. 실행 횟수를 세기 위해 페이지 주소에 PinePaper 버전과 연 앱의 종류가 들어갑니다. 사용자나 만드는 내용에 대한 정보는 없으며, `PINEPAPER_RUN_COUNT=off`로 끌 수 있습니다. [전체 목록](../AGENT_INSTALL.md#which-addresses-it-contacts).

그림은 네트워크, 파일, Studio 페이지에 접근할 수 없는 브라우저의 격리된 공간에서 실행됩니다. 더 넓은 권한 두 가지는 직접 켜기 전까지 꺼져 있습니다. 어시스턴트가 쓴 다른 JavaScript 실행(`PINEPAPER_ALLOW_CODE=1`)과 디스크의 파일 읽기(`PINEPAPER_ALLOW_LOCAL_FILES=1`)입니다. 어시스턴트는 이것을 켤 수 없습니다. 취약점은 [SECURITY.md](../../SECURITY.md)에 적힌 방법으로 알려 주세요.

FFmpeg는 선택 사항이며 포함되어 있지 않습니다. [직접 설치하면 좋은 경우](../REFERENCE.md#ffmpeg-is-yours-to-install).

## 문제가 생기면

- **브라우저가 실행되지 않거나 아무것도 만들어지지 않음:** 위의 `doctor --launch` 명령을 실행하세요. 무엇이 빠졌는지 알려 줍니다.
- **시작하자마자 "Connection closed":** 이 저장소의 복사본이 아닌 폴더에서 설치 명령을 실행하세요.
- **글꼴이 다름:** 찾지 못한 글꼴 이름이 답변에 나옵니다. 다른 글꼴을 부탁하세요.
- **그 밖의 문제:** 부탁한 내용과 답변을 적어 [이슈를 열거나](https://github.com/pinepaper/mcp-server/issues) support@pinepaper.studio 으로 메일을 보내 주세요.

## 더 보기

- **[레퍼런스](../REFERENCE.md):** 모든 툴, 설정, 명령(영어)
- **[변경 기록](../../CHANGELOG.md):** 버전마다 바뀐 점(영어)
- **[PinePaper Studio](https://pinepaper.studio/?utm_source=github&utm_medium=readme&utm_campaign=more):** 브라우저에서 쓰는 무료 편집기. 직접 그리거나 편집할 수 있는 장면을 엽니다. 계정 불필요
- **[문서](https://pinepaper.studio/docs?utm_source=github&utm_medium=readme&utm_campaign=more)**
- **[기여하기](../../CONTRIBUTING.md)**

## PinePaper 응원하기

PinePaper는 한 개발자가 취미로 시작한 실험 프로젝트입니다. 이 로컬 MCP 서버는 앞으로도 무료이고 MIT 라이선스이며 워터마크가 없습니다. 마음에 드는 작품을 만드는 데 도움이 되었다면, 원하실 때 `Made with PinePaper` / [pinepaper.studio](https://pinepaper.studio/?utm_source=github&utm_medium=readme&utm_campaign=support) 표기, [GitHub 별](https://github.com/pinepaper/mcp-server), [PinePaper Cloud](https://cloud.pinepaper.studio/?utm_source=github&utm_medium=readme&utm_campaign=support) 사용으로 응원해 주세요.

MIT 라이선스 · [LICENSE](../../LICENSE) · [pinepaper.studio](https://pinepaper.studio)
