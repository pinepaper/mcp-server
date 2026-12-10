# PinePaper MCP 서버

> 애니메이션 벡터 그래픽 및 MP4 / WebM / SVG 비디오를 AI로 Model Context Protocol

[English](README.md) · [简体中文](README.zh-CN.md) · [日本語](README.ja.md) · **한국어** · [Español](README.es.md) · [Português (BR)](README.pt-BR.md) · [Français](README.fr.md) · [Deutsch](README.de.md) · [हिन्दी](README.hi.md)

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="assets/brand/pinepaper-lockup-horizontal-white.svg">
    <img src="assets/brand/pinepaper-lockup-horizontal.svg" alt="PinePaper" width="360">
  </picture>
  <br>
  <img src="assets/hero.svg" alt="PinePaper MCP" width="840">
</p>

*위 배너는 SVG가 PinePaper 도구 호출에서 직접 수출되는 애니메이션 SVG입니다. 비디오 파일 없음, GIF 없음. GitHub에서 열고 이동을 볼 수 있습니다.*

## 제품정보

PinePaper MCP 서버를 사용하면 AI 어시스턴트가 MCP를 통해 [PinePaper Studio](https://pinepaper.studio)에서 그래픽과 모션 비디오를 생성, 미리보기 및 렌더링할 수 있습니다. MCP 도구 호출을 지원하는 모든 AI 클라이언트(Claude, GPT, Gemini, Codex, Cursor, 로컬 모델 등)와 함께 작동합니다.

도면, 애니메이션, 다이어그램, 맵, 3D, 물리, 이미지 편집, 데이터 시각화 및 내보내기 전반에 걸쳐 **184개의 툴** 노출:

- **벡터 모양, 전기 및 기술**: 기하학 primitives, 편지 collages, 직물 직물, 사시코 스티치, 매듭 및 브랜드 키트
- **Declarative 애니메이션 & 타임라인**: 행동 관계 (`orbits`, `follows`, `morphs_to`), 키 프레임 및 비틀
- **World3D & 상호 작용하는 가장**: PBR 환경 점화, 예를들면 3D 격자, 피복/열/가스 해결자, 엄밀한 몸 물리, GLB/BVH 수출
- **수학, 다이어그램 및 geodata**: LaTeX 방정식, Expression IR 경로, Mermaid 가져 오기, 자동 레이아웃 Flowcharts, bar/line/scatter 차트, 지역지도 및 3D 지구
- **리뷰 및 배송**: 자동화 된 WCAG 대비 / 플래시 체크, 장면 라이팅, 애니메이션 SVG, WebM 알파, 10 비트 HEVC MP4, HTML5 광고 및 대화형 위젯

## 빠른 시작

**Claude Desktop:** [pinepaper-mcp-server.mcpb](https://github.com/pinepaper/mcp-server/releases/latest/download/pinepaper-mcp-server.mcpb)를 다운로드하고 열어 원클릭으로 설정하세요.

**기타 MCP 클라이언트** (`puppeteer-core`는 기존 Chrome, Chromium, Brave 또는 Edge를 사용 — **브라우저 다운로드 0 MB**):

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

**Headless CLI 및 `--warm` 데몬** (배치 비디오 렌더링을 위한 빠른 재사용 가능 Chrome):

```bash
npm install -g @pinepaper.studio/mcp-server puppeteer-core
pinepaper-mcp render scene.batch.json -f mp4 --fps 30 --warm -o out.mp4
```

**내장 MIT 에이전트 스킬** (Claude Code, Cursor, Codex, Gemini CLI, Context7 또는 `npx skills add pinepaper/mcp-server`):

```bash
npx skills add pinepaper/mcp-server
```

AI를 묻는 방법:

> 네온 글로우 효과가 있는 맥동하는 빨간색 HELLO 텍스트 만들기
> 태양과 지구를 만들고 지구가 태양 주위를 공전하게 하기
> 부드러운 다크 그라데이션으로 10비트 HEVC 1080p 키네틱 타이포그래피 프로모션 렌더링하기

<p align="center">
  <img src="assets/poster-sunburst.svg" width="220" alt="Sunburst poster">
  <img src="assets/easing-splashes.svg" width="300" alt="Staggered splashes">
  <img src="assets/live-badge.svg" width="180" alt="LIVE badge">
</p>

## 1.6.0 이후의 새로운 기능 (1.7.8까지)

- **오픈 MIT 스킬, 슬림 툴킷 & Cloud Pro 디스커버리**: 기본 `minimal` (~20개 도구) 및 `lane` (8개 도구, `tools/list` 스키마 토큰 최대 95.7% 절감) 프리셋과 18개의 MIT 라이선스 `skills/<name>/SKILL.md` 번들, 상용 Cloud Pro 스킬용 `cloudCatalog` 디스커버리 (`cloud.pinepaper.studio`), `compact`로 매핑되는 deprecated `verbose` 모드, 그리고 경량화된 배치/경고 응답 (`firstKeyWarning` 그룹화 및 `operationsFile` 배치 실행)을 제공합니다.
- **멀티비트 키네틱 모션, CLI 안정성 & `--warm` 데몬**: 4비트 키네틱 타이포그래피 안무 (`duration: 0` 하드 컷 비트), CLI 배치 작업 수 경고 (`batch_op_count_high`), 결정론적 최조 실패 세그먼트 병렬 내보내기 보고, 이동된 내보내기 파일의 `resource_link` 경로 재작성, 그리고 씬 부팅 속도를 ~6배 높이는 `--warm` 상시 브라우저 데몬을 지원합니다.
- **영화관 급료 인코더 & 10 비트 GPU 파이프라인**: Opt-in FFmpeg (`PINEPAPER_ALLOW_FFMPEG=1`)는 `--encoder x264`, `x265`를 추가하고, 진실한 최후에 최후 10 비트 `x265-10bit --bit-depth 10` (`RGBA16F` -> `yuv420p10le`, BT.709), GPU 선형 빛 모션 블러 (`motionBlur: "auto"`), 그라디언트 디테일, 디테일, VP9 알파 WebM를 추가합니다.
- **World3D, 캐릭터 리그, LaTeX 및 검토**: 추가 PBR 조명 / IBL, 인스턴스 큐브 필드, `pinepaper_stick` 미립자 가트와 표현, 기본 LaTeX (`pinepaper_equation`), sashiko / 직물 기술 도구, 브랜드 키트, UI 키트, SIMID 1.2 / VAST 4.2 CTV 수출, WCAG 대비 / 플래시 감사.
- **보안 및 오프라인 경화**: 코드 실행 (`PINEPAPER_ALLOW_CODE`), 로컬 파일 읽기 (`PINEPAPER_ALLOW_LOCAL_FILES`), 과 FFmpeg 기본에 의해 유지; 자동 발견 오프라인 PinePaper Desktop (`PINEPAPER_OFFLINE=1`); 분리 된 브라우저 프록시, IPv6 SSRF 가드 및 ReDoS-safe validators.

## 로컬 또는 호스팅

**로컬 실행은 무료이고 프라이빗하며 완전합니다.** 모든 애니메이션, 벡터, 3D, 다이어그램 및 비디오 내보내기 도구는 계정이나 크레딧 없이 실행됩니다. Node 22.13+, 기존 Chrome/Edge/Brave(또는 `puppeteer`), 렌더링 중 약 1 GB RAM이 필요합니다. `x264` / `x265-10bit` / Linux AAC 재인코딩(`PINEPAPER_ALLOW_FFMPEG=1`)이 필요한 경우 선택적 FFmpeg를 설치하세요.

**[cloud.pinepaper.studio](https://cloud.pinepaper.studio)는 클라우드에서 동일한 서버를 실행합니다** — 로컬 설치나 브라우저 없이 HTTP로 동작하며 크레딧 기반 결제(선택적 `PINEPAPER_API_KEY` 사용), 자동 코드 복구 및 서버 측 FFmpeg 인코딩을 제공합니다.

## 더 보기

전체 184개 도구 레퍼런스, 툴킷 토큰 가이드 및 관계 카탈로그는 [English README](README.md)를 참조하세요. 에이전트 워크플로우는 `pinepaper://docs/agent-guide` 또는 `skills/`를 확인하세요.

MIT 라이선스 · [pinepaper.studio](https://pinepaper.studio)
