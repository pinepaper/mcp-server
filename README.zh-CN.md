# PinePaper MCP 服务器

> 通过Model Context Protocol创建动画向量图形和带有AI的MP4/WebM/SVG视频

[English](README.md) · **简体中文** · [日本語](README.ja.md) · [한국어](README.ko.md) · [Español](README.es.md) · [Português (BR)](README.pt-BR.md) · [Français](README.fr.md) · [Deutsch](README.de.md) · [हिन्दी](README.hi.md)

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="assets/brand/pinepaper-lockup-horizontal-white.svg">
    <img src="assets/brand/pinepaper-lockup-horizontal.svg" alt="PinePaper" width="360">
  </picture>
  <br>
  <img src="assets/hero.svg" alt="PinePaper MCP" width="840">
</p>

*上面的横幅是由PinePaper工具调用直接输出的动画SVG——没有视频文件,没有GIF. 在GitHub上打开看它移动.*

## 概览

PinePaper MCP服务器通过MCP,使AI助手可以在[PinePaper Studio](https://pinepaper.studio)中创建,预览和渲染图形和动作视频. 与任何支持MCP工具调用(Claude,GPT,Gemini,Codex,Cursor,本地模型等)的AI客户端合作.

**184 个工具** 跨越绘图、动画、图表、地图、3D、物理、图像编辑、数据可视化和导出:

- **矢量形状、印刷和工艺**: 几何原始,字母拼接,纺织编织,石子缝合,结扎,以及品牌包
- **声明式动画与时间线**: 行为关系 (`orbits`、`follows`、`morphs_to`)、关键帧与交错 (stagger)
- **World3D 交互式模拟**: PBR环境照明,实例3D网格,布/热/气解器,刚体物理,GLB/BVH导出
- **数学、图表和地理数据**: 本地 LaTeX 方程, Expression IR 路径, Mermaid 导入, 自动放行流程图, 条/ 线/ 散列图, 区域地图, 和 3D 地球
- **审查和交付**: 自动 WCAG 对比/闪烁检查,场景内嵌,动画 SVG, WebM alpha, 10位 HEVC MP4, HTML5 广告, 以及交互式部件

## 快速启动

**Claude Desktop:** 下载 [pinepaper-mcp-server.mcpb](https://github.com/pinepaper/mcp-server/releases/latest/download/pinepaper-mcp-server.mcpb) 并打开即可一键配置。

**其他 MCP 客户端** (`puppeteer-core` 使用您现有的 Chrome、Chromium、Brave 或 Edge — **0 MB 浏览器下载**):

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

**无头 CLI 与常驻 `--warm` 守护进程** (在批量视频渲染间复用快速 Chrome 进程):

```bash
npm install -g @pinepaper.studio/mcp-server puppeteer-core
pinepaper-mcp render scene.batch.json -f mp4 --fps 30 --warm -o out.mp4
```

**内置 MIT Agent Skills** (Claude Code、Cursor、Codex、Gemini CLI、Context7 或 `npx skills add pinepaper/mcp-server`):

```bash
npx skills add pinepaper/mcp-server
```

试着问你的人工智能:

> 创建带霓虹发光效果的脉冲红色 HELLO 文本
> 创建太阳和地球，让地球绕太阳公转
> 使用平滑暗色渐变以 10 位 HEVC 渲染 1080p 动态排版宣传片

<p align="center">
  <img src="assets/poster-sunburst.svg" width="220" alt="Sunburst poster">
  <img src="assets/easing-splashes.svg" width="300" alt="Staggered splashes">
  <img src="assets/live-badge.svg" width="180" alt="LIVE badge">
</p>

## 自 1.6.0 以来的更新（至 1.7.8）

- **开放 MIT 技能、精简工具集与 Cloud Pro 发现**: 默认 `minimal` (~20 个工具) 与 `lane` (8 个工具，最多减少 95.7% 的 `tools/list` Token) 搭配 18 个 MIT 许可的 `skills/<name>/SKILL.md` 技能包，支持通过 `cloudCatalog` 发现商业 Cloud Pro 技能 (`cloud.pinepaper.studio`)，已弃用的 `verbose` 传输模式映射到 `compact`，并精简了批量/警告响应（`firstKeyWarning` 分组与 `operationsFile` 批量执行）。
- **多节拍动态排版、CLI 可靠性与 `--warm` 守护进程**: 新增 4 节拍动态排版编排（`duration: 0` 硬切节拍）、CLI 批量操作数警告 (`batch_op_count_high`)、确定性最早失败分段并行导出报告、移动导出文件时自动重写 `resource_link` 路径，以及场景启动提速约 6 倍的 `--warm` 常驻浏览器守护进程。
- **电影级编码器与 10 位 GPU 管线**: 可选 FFmpeg (`PINEPAPER_ALLOW_FFMPEG=1`) 新增 `--encoder x264`、`x265` 与端到端真 10 位 `x265-10bit --bit-depth 10` (`RGBA16F` -> `yuv420p10le`, BT.709)、GPU 线性光运动模糊 (`motionBlur: "auto"`)、渐变抖动、去色带及 VP9 Alpha WebM。
- **World3D、角色绑定、LaTeX 与审核**: 新增 PBR 光照/IBL、实例化立方体网格、`pinepaper_stick` 关节步态与表情、原生 LaTeX (`pinepaper_equation`)、刺子绣/编织工艺工具、Brand Kits、UI Kits、SIMID 1.2 / VAST 4.2 CTV 导出与 WCAG 对比度/闪烁检测。
- **安全与离线加固**: 代码执行 (`PINEPAPER_ALLOW_CODE`)、本地文件读取 (`PINEPAPER_ALLOW_LOCAL_FILES`) 与 FFmpeg 默认保持关闭；自动发现离线 PinePaper Desktop (`PINEPAPER_OFFLINE=1`)；隔离并固定浏览器代理、IPv6 SSRF 防护与 ReDoS 安全校验器。

## 本地运行或云端托管

**本地执行完全免费、私密且功能完整。** 所有动画、矢量、3D、图表和视频导出工具均无需账号或积分即可运行。需要 Node 22.13+、现有的 Chrome/Edge/Brave（或 `puppeteer`）及渲染期间约 1 GB 内存。如需 `x264` / `x265-10bit` / Linux AAC 重编码 (`PINEPAPER_ALLOW_FFMPEG=1`)，可自行安装可选 FFmpeg。

**[cloud.pinepaper.studio](https://cloud.pinepaper.studio) 在云端运行同一服务器**，通过 HTTP 使用且无需本地安装或浏览器，支持按积分计费（通过可选 `PINEPAPER_API_KEY`）、自动代码修复和服务端 FFmpeg 编码。

## 更多

请参阅 [English README](README.md) 获取完整的 **184 个工具**参考、工具集 Token 指南和关系目录。阅读 `pinepaper://docs/agent-guide` 或 `skills/` 了解 Agent 工作流。

MIT 许可证 · [pinepaper.studio](https://pinepaper.studio)
