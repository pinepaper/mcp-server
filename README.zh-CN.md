# PinePaper MCP Server

> 通过 Model Context Protocol 使用 AI 创作动画矢量图形与 MP4 / WebM / SVG 视频

[English](README.md) · **简体中文** · [日本語](README.ja.md) · [한국어](README.ko.md) · [Español](README.es.md) · [Português (BR)](README.pt-BR.md) · [Français](README.fr.md) · [Deutsch](README.de.md) · [हिन्दी](README.hi.md)

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="assets/brand/pinepaper-lockup-horizontal-white.svg">
    <img src="assets/brand/pinepaper-lockup-horizontal.svg" alt="PinePaper" width="360">
  </picture>
  <br>
  <img src="assets/hero.svg" alt="PinePaper MCP" width="840">
</p>

*上方横幅是由 PinePaper 工具调用直接导出的动画 SVG — 无视频文件，无 GIF。在 GitHub 上打开即可查看动态效果。*

## 概览

PinePaper MCP Server 让 AI 助手能够通过 MCP 在 [PinePaper Studio](https://pinepaper.studio) 中创建、预览并渲染图形和动态视频。支持任何具备 MCP 工具调用能力的 AI 客户端（Claude、GPT、Gemini、Codex、Cursor、本地模型等）。

提供 **189 个工具**，涵盖绘图、动画、图表、地图、3D、物理仿真、图像编辑、数据可视化与导出：

- **矢量图形、排版与工艺纹理**：几何图元、字母拼贴、纺织编织、刺子绣（Sashiko）、绳结纹样与品牌套件
- **声明式动画与时间轴**：行为关系（`orbits`、`follows`、`morphs_to`）、关键帧与错峰入场（Stagger）
- **World3D 与交互式仿真**：PBR 环境光与 IBL、实例化 3D 网格、布料/热力学/气体求解器、刚体物理及 GLB/BVH 导出
- **数学、图表与地理数据**：原生 LaTeX 公式、Expression IR 路径、Mermaid 导入、自动布局流程图、柱状/折线/散点图、区域地图与 3D 地球仪
- **审校与交付**：自动化 WCAG 对比度/闪烁检测、场景 Linting、动画 SVG、WebM 透明通道、10 位 HEVC MP4、HTML5 广告与交互式组件

## 快速开始

**Claude Desktop：** 下载 [pinepaper-mcp-server.mcpb](https://github.com/pinepaper/mcp-server/releases/latest/download/pinepaper-mcp-server.mcpb) 并直接打开即可一键配置。

**其他 MCP 客户端**（`puppeteer-core` 直接复用本机已安装的 Chrome、Chromium、Brave 或 Edge — **0 MB 浏览器下载**）：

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

**无头 CLI 与常驻浏览器守护进程（Warm Daemon）**（在批量视频渲染间复用常驻 Chrome）：

```bash
npm install -g @pinepaper.studio/mcp-server puppeteer-core
pinepaper-mcp render scene.batch.json -f mp4 --fps 30 --warm -o out.mp4
```

**内置 MIT Agent Skills**（支持 Claude Code、Cursor、Codex、Gemini CLI、Context7，或运行 `npx skills add pinepaper/mcp-server`）：

```bash
npx skills add pinepaper/mcp-server
```

试着对你的 AI 说：

> 创建一个带霓虹发光效果、不断脉冲闪烁的红色 HELLO 文本
> 创建太阳和地球，并让地球绕太阳公转
> 使用 10 位 HEVC 渲染一段 1080p 平滑深色渐变的动态排版宣传片

<p align="center">
  <img src="assets/poster-sunburst.svg" width="220" alt="Sunburst poster">
  <img src="assets/easing-splashes.svg" width="300" alt="Staggered splashes">
  <img src="assets/live-badge.svg" width="180" alt="LIVE badge">
</p>

## 自 1.6.0 以来新增功能（至 1.7.9）

- **新功能：用一份绘图代码生成视频（`pinepaper_draw`，自 1.7.8 起为默认）**：会话从一个绘图工具开始。提出视频需求后，代理编写绘图代码，由 PinePaper 拍摄成片；代码在隔离环境中运行，无法访问网络和您的文件。得到的是成品视频，而不是可编辑的场景。之后可以用 `from` 和 `change` 修改文字和颜色。如果从第一条消息起就需要可编辑场景、静态图、SVG 或 PDF，请设置 `PINEPAPER_TOOLKIT=minimal`。
- **开源 MIT Agent Skills 与精简工具集（Slim Toolkits）**：默认的 `draw`（2 个工具）、`minimal`（约 20 个工具）与 `lane`（8 个工具）配合 18 个 MIT 许可的 `skills/<name>/SKILL.md` 技能包，最高可减少 95.7% 的 `tools/list` schema token 消耗；可通过 `pinepaper_set_toolkit` 按需加载。已废弃的 `verbose` 线缆模式会映射至 `compact`（详细文档请通过 `pinepaper_tool_guide` 按需加载）。
- **常驻浏览器守护进程与高速 `/render/index.html` 渲染器**：在多次 CLI 渲染之间复用单个持久化无头 Chrome 进程（`--warm`、`browser daemon start/stop`），场景启动速度提升约 6 倍。
- **电影级编码器与 10 位 GPU 管线**：按需启用的 FFmpeg（`PINEPAPER_ALLOW_FFMPEG=1`）支持 `--encoder x264`、`x265` 以及端到端真 10 位 `x265-10bit --bit-depth 10`（`RGBA16F` -> `yuv420p10le`，BT.709）、GPU 线性光运动模糊（`motionBlur: "auto"`）、渐变抖动（Dithering）、去色带（Debanding）与 VP9 带透明通道 WebM。
- **World3D、角色骨骼、LaTeX 与自动审校**：新增 PBR 光照/IBL、实例化立方体阵列、`pinepaper_stick` 关节步态与表情、原生 LaTeX（`pinepaper_equation`）、刺子绣/编织工艺工具、品牌套件（Brand Kits）、UI 套件与 WCAG 对比度/光敏闪烁审核。
- **安全与离线环境加固**：代码执行（`PINEPAPER_ALLOW_CODE`）、本地文件读取（`PINEPAPER_ALLOW_LOCAL_FILES`）与 FFmpeg 默认关闭；自动发现离线版 PinePaper Desktop（`PINEPAPER_OFFLINE=1`）；独立固定浏览器代理、IPv6 SSRF 防护与抗 ReDoS 安全校验。

## 本地运行或云端托管

**本地运行免费、私密且功能完整。** 所有动画、矢量、3D、图表与视频导出工具均可免账号、免额度直接运行。需要 Node 22.13+、本机已安装的 Chrome/Edge/Brave（或 `puppeteer`），以及渲染期间约 1 GB 内存。如需使用 `x264` / `x265-10bit` / Linux AAC 重编码（`PINEPAPER_ALLOW_FFMPEG=1`），请自行安装可选的 FFmpeg。

**[cloud.pinepaper.studio](https://cloud.pinepaper.studio) 在云端提供同一套服务器**：无需本地安装或浏览器，直接通过 HTTP 调用，支持按点数计费（通过可选 `PINEPAPER_API_KEY`）、自动代码修复与服务端 FFmpeg 编码。

## 更多文档

请参阅 [English reference](docs/REFERENCE.md) 获取完整的 189 个工具参考、工具集 token 指南与行为关系目录。在 Agent 工作流中可直接读取 `pinepaper://docs/agent-guide` 或 `skills/` 目录。

MIT 许可证 · [pinepaper.studio](https://pinepaper.studio)
