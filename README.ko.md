# PinePaper MCP Server

> Model Context Protocol을 통해 AI로 애니메이션 벡터 그래픽 및 MP4 / WebM / SVG 비디오 제작

[English](README.md) · [简体中文](README.zh-CN.md) · [日本語](README.ja.md) · **한국어** · [Español](README.es.md) · [Português (BR)](README.pt-BR.md) · [Français](README.fr.md) · [Deutsch](README.de.md) · [हिन्दी](README.hi.md)

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="assets/brand/pinepaper-lockup-horizontal-white.svg">
    <img src="assets/brand/pinepaper-lockup-horizontal.svg" alt="PinePaper" width="360">
  </picture>
  <br>
  <img src="assets/hero.svg" alt="PinePaper MCP" width="840">
</p>

*위 배너는 PinePaper 툴 호출에서 직접 내보낸 애니메이션 SVG입니다 — 동영상 파일이나 GIF가 아닙니다. GitHub에서 열어 직접 움직임을 확인해 보세요.*

## 개요

PinePaper MCP Server를 사용하면 AI 어시스턴트가 MCP를 통해 [PinePaper Studio](https://pinepaper.studio)에서 그래픽과 모션 비디오를 제작, 미리보기 및 렌더링할 수 있습니다. MCP 툴 호출을 지원하는 모든 AI 클라이언트(Claude, GPT, Gemini, Codex, Cursor, 로컬 모델 등)에서 동작합니다.

드로잉, 애니메이션, 다이어그램, 지도, 3D, 물리 시뮬레이션, 이미지 편집, 데이터 시각화 및 내보내기 전반에 걸쳐 **189개의 툴**을 제공합니다:

- **벡터 도형, 타이포그래피 및 공예 패턴**: 기하학 프리미티브, 레터 콜라주, 텍스타일 직조, 사시코(Sashiko) 스티치, 매듭 문양, 브랜드 키트
- **선언형 애니메이션 및 타임라인**: 동작 관계(`orbits`, `follows`, `morphs_to`), 키프레임, 스태거(Stagger) 연출
- **World3D 및 인터랙티브 시뮬레이션**: PBR 환경 조명 / IBL, 인스턴스화된 3D 그리드, 천/열/기체 솔버, 강체 물리, GLB / BVH 내보내기
- **수학, 다이어그램 및 지리 데이터**: 네이티브 LaTeX 수식, Expression IR 경로, Mermaid 가져오기, 자동 레이아웃 플로우차트, 막대/선/산점도 차트, 지역 지도, 3D 지구본
- **품질 검수 및 배포**: 자동 WCAG 명도비 / 깜빡임 검사, 씬 린트, 애니메이션 SVG, 알파 채널 WebM, 10비트 HEVC MP4, HTML5 광고 및 인터랙티브 위젯

## 빠른 시작

**Claude Desktop:** [pinepaper-mcp-server.mcpb](https://github.com/pinepaper/mcp-server/releases/latest/download/pinepaper-mcp-server.mcpb)를 다운로드해 실행하면 원클릭으로 설정할 수 있습니다.

**기타 MCP 클라이언트** (`puppeteer-core`가 기존에 설치된 Chrome, Chromium, Brave 또는 Edge를 사용하므로 **브라우저 다운로드 0 MB**):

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

**헤드리스 CLI 및 상주 브라우저 데몬 (Warm Daemon)** (배치 비디오 렌더링 시 상주 Chrome을 빠르게 재사용):

```bash
npm install -g @pinepaper.studio/mcp-server puppeteer-core
pinepaper-mcp render scene.batch.json -f mp4 --fps 30 --warm -o out.mp4
```

**내장 MIT Agent Skills** (Claude Code, Cursor, Codex, Gemini CLI, Context7 또는 `npx skills add pinepaper/mcp-server`):

```bash
npx skills add pinepaper/mcp-server
```

AI에게 다음과 같이 요청해 보세요:

> 네온 빛으로 맥동하는 빨간색 HELLO 텍스트를 만들어 줘
> 태양과 지구를 만들고 지구가 태양 주위를 공전하게 해 줘
> 10비트 HEVC의 부드러운 다크 그라데이션을 적용한 1080p 키네틱 타이포그래피 프로모를 렌더링해 줘

<p align="center">
  <img src="assets/poster-sunburst.svg" width="220" alt="Sunburst poster">
  <img src="assets/easing-splashes.svg" width="300" alt="Staggered splashes">
  <img src="assets/live-badge.svg" width="180" alt="LIVE badge">
</p>

## 1.6.0 이후 새로운 기능 (1.7.9 기준)

- **새 기능: 하나의 드로잉으로 만드는 영상(`pinepaper_draw`, 1.7.8부터 기본값)**: 세션은 드로잉 툴로 시작합니다. 영상을 요청하면 에이전트가 드로잉 코드를 작성하고 PinePaper가 이를 촬영합니다. 코드는 네트워크와 파일에 접근할 수 없는 격리된 환경에서 실행됩니다. 결과물은 완성된 영상이며 편집 가능한 씬이 아닙니다. 글자와 색상은 나중에 `from`과 `change`로 바꿀 수 있습니다. 첫 메시지부터 편집 가능한 씬, 정지 이미지, SVG 또는 PDF가 필요하면 `PINEPAPER_TOOLKIT=minimal`을 설정하세요.
- **오픈 MIT Agent Skills 및 슬림 툴킷**: 기본 `draw`(2개 툴), `minimal`(약 20개 툴) 및 `lane`(8개 툴) 프리셋이 `tools/list` 스키마 토큰을 최대 95.7% 절감하며, 18개의 MIT 라이선스 `skills/<name>/SKILL.md` 번들과 결합해 `pinepaper_set_toolkit`으로 온디맨드 로딩을 지원합니다. 지원 중단된 `verbose` 와이어 모드는 `compact`로 매핑됩니다(상세 문서는 `pinepaper_tool_guide`로 로드).
- **상주 브라우저 데몬 및 고속 `/render/index.html` 하네스**: CLI 렌더링(`--warm`, `browser daemon start/stop`) 간 단일 영구 헤드리스 Chrome 프로세스를 재사용해 씬 부팅 속도가 약 6배 빨라졌습니다.
- **시네마급 인코더 및 10비트 GPU 파이프라인**: 옵트인 FFmpeg(`PINEPAPER_ALLOW_FFMPEG=1`)가 `--encoder x264`, `x265`, 엔드투엔드 10비트 `x265-10bit --bit-depth 10`(`RGBA16F` -> `yuv420p10le`, BT.709), GPU 리니어 라이트 모션 블러(`motionBlur: "auto"`), 그라데이션 디더링, 디밴딩(Debanding), VP9 알파 WebM을 지원합니다.
- **World3D, 캐릭터 리그, LaTeX 및 디자인 리뷰**: PBR 조명 / IBL, 인스턴스 큐브 필드, `pinepaper_stick` 관절 보행 및 표정 애니메이션, 네이티브 LaTeX(`pinepaper_equation`), 사시코 / 직조 공예 툴, 브랜드 키트, UI 키트, WCAG 명도비 / 깜빡임 감사가 추가되었습니다.
- **보안 및 오프라인 환경 강화**: 코드 실행(`PINEPAPER_ALLOW_CODE`), 로컬 파일 읽기(`PINEPAPER_ALLOW_LOCAL_FILES`), FFmpeg는 기본적으로 비활성화됩니다. 오프라인 PinePaper Desktop 자동 탐색(`PINEPAPER_OFFLINE=1`), 격리 고정 브라우저 프록시, IPv6 SSRF 가드, ReDoS 안전 검증기를 적용했습니다.

## 로컬 실행 vs 클라우드 호스팅

**로컬 실행은 무료이고 프라이빗하며 모든 기능을 포함합니다.** 모든 애니메이션, 벡터, 3D, 다이어그램 및 비디오 내보내기 툴은 계정이나 크레딧 없이 실행됩니다. Node 22.13+, 기존 Chrome/Edge/Brave(또는 `puppeteer`), 렌더링 시 약 1 GB의 RAM이 필요합니다. `x264` / `x265-10bit` / Linux AAC 재인코딩(`PINEPAPER_ALLOW_FFMPEG=1`)이 필요한 경우 선택적으로 FFmpeg를 설치하세요.

**[cloud.pinepaper.studio](https://cloud.pinepaper.studio)는 동일한 서버를 클라우드에서 실행**하며, 로컬 설치나 브라우저 없이 HTTP로 이용할 수 있고 크레딧 기반 과금(선택적 `PINEPAPER_API_KEY`), 자동 코드 복구, 서버 측 FFmpeg 인코딩을 제공합니다.

## 더 보기

전체 189개 툴 레퍼런스, 툴킷 토큰 가이드, 동작 관계 카탈로그는 [English reference](docs/REFERENCE.md)를 참고하세요. 에이전트 워크플로우에는 `pinepaper://docs/agent-guide` 또는 `skills/`를 읽어보세요.

MIT 라이선스 · [pinepaper.studio](https://pinepaper.studio)
