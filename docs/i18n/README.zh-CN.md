# PinePaper MCP Server

> 让你的 AI 助手做一段视频、一张涂色页、一张海报或一个动态标志。全部在你自己的电脑上完成，免费。

[English](../../README.md) · **简体中文** · [日本語](README.ja.md) · [한국어](README.ko.md) · [Español](README.es.md) · [Português (BR)](README.pt-BR.md) · [Français](README.fr.md) · [Deutsch](README.de.md) · [हिन्दी](README.hi.md)

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="../../assets/brand/pinepaper-lockup-horizontal-white.svg">
    <img src="../../assets/brand/pinepaper-lockup-horizontal.svg" alt="PinePaper" width="360">
  </picture>
  <br>
  <img src="../../assets/hero.svg" alt="PinePaper MCP" width="840">
</p>

PinePaper 是一个开源的 MCP 服务器（Model Context Protocol），用于 AI 视频、动画和动态图形。它可以配合 Claude Desktop、Claude Code、Cursor、VS Code、Codex、Gemini CLI、Windsurf 等 MCP 客户端使用。你说出想要什么，助手把它画出来，你自己的浏览器再把它变成 MP4、WebM 或 GIF、图片、可打印的页面，或动画 SVG。

- **免费、开源。** MIT 许可证，无需账号，无需积分，没有水印。
- **在你的电脑上制作。** 你自己的 Chrome、Edge 或 Brave 打开 PinePaper Studio 页面，并在其中生成视频。
- **用途广泛。** 3D 产品短片、涂色页、课堂谜题、社交媒体内容、图表、邀请函、直播画面和动画 SVG。
- **容易修改。** 想换文字、语言或颜色，说一声，影片就会从它自己的绘图重新生成。也可以在自己电脑上的编辑器里亲手修改：`pinepaper-mcp preview film.mp4`。

**三种开始方式：**[添加到你的 AI 助手](#安装)，在[命令行](#命令行)中使用，或打开 [PinePaper Cloud](https://cloud.pinepaper.studio/?utm_source=github&utm_medium=readme&utm_campaign=top)，在浏览器中使用的托管服务。AI 智能体可以按[这些步骤](../AGENT_INSTALL.md)自行完成设置（[纯文本](https://raw.githubusercontent.com/pinepaper/mcp-server/main/docs/AGENT_INSTALL.md)，英文）。

## 一句话做出来的

每个例子都是在一台笔记本电脑上，根据它下面的那句话做成的，没有手工修改。原句是英文，下面是译文。你可以用中文提出要求。

<table>
<tr>
<td width="50%" valign="top" align="center"><b>产品品牌</b><br><img src="https://raw.githubusercontent.com/pinepaper/mcp-server/main/docs/examples/perfume.gif" width="400" alt="产品品牌"><br><sub>"Make a 5 second 3D film of a glass perfume bottle turning slowly on wet black stone, with soft studio light. The name Noctelle appears under it. 1280x720."<br><i>5 秒 3D 短片：一只玻璃香水瓶在湿润的黑色石面上缓缓转动，柔和的影棚灯光，下方出现名字 Noctelle。</i></sub></td>
<td width="50%" valign="top" align="center"><b>甜甜圈店</b><br><img src="https://raw.githubusercontent.com/pinepaper/mcp-server/main/docs/examples/donuts.gif" width="400" alt="甜甜圈店"><br><sub>"Make a cheerful 5 second 3D animation of a donut with pink icing and sprinkles spinning in the air, for a shop called Ring Road Donuts. 1280x720."<br><i>为 Ring Road Donuts 店制作的欢快 5 秒 3D 动画：一个粉色糖霜、撒着糖粒的甜甜圈在空中旋转。</i></sub></td>
</tr>
<tr>
<td width="50%" valign="top" align="center"><b>Instagram 上的面包店</b><br><img src="https://raw.githubusercontent.com/pinepaper/mcp-server/main/docs/examples/bakery.gif" height="340" alt="Instagram 上的面包店"><br><sub>"Make a 5 second vertical video for Instagram: Early Bird Bakery, fresh bread from 6 am. 1080x1920."<br><i>5 秒 Instagram 竖屏视频：Early Bird Bakery，早上 6 点起供应新鲜面包。</i></sub></td>
<td width="50%" valign="top" align="center"><b>4 岁孩子的家长</b><br><img src="https://raw.githubusercontent.com/pinepaper/mcp-server/main/docs/examples/dinosaur.png" height="340" alt="4 岁孩子的家长"><br><sub>"Make a printable coloring page of a friendly dinosaur for my 4 year old. Letter size, PDF."<br><i>给我 4 岁孩子的可打印涂色页，画一只友善的恐龙。</i> · <a href="../examples/dinosaur.pdf">PDF</a></sub></td>
</tr>
<tr>
<td width="50%" valign="top" align="center"><b>一堂数学课</b><br><img src="https://raw.githubusercontent.com/pinepaper/mcp-server/main/docs/examples/pizza.gif" width="400" alt="一堂数学课"><br><sub>"Make a 6 second animation for my 4th graders that shows why 1/2 and 2/4 are the same amount, using a pizza. 1280x720."<br><i>给四年级学生的 6 秒动画，用披萨说明为什么 1/2 和 2/4 一样多。</i></sub></td>
<td width="50%" valign="top" align="center"><b>办公室报告</b><br><img src="https://raw.githubusercontent.com/pinepaper/mcp-server/main/docs/examples/kpi.gif" width="400" alt="办公室报告"><br><sub>"Make a 5 second animated chart: weekly orders Monday to Friday were 42, 58, 51, 77 and 96. Highlight Friday. Title: Orders this week. 1280x720."<br><i>5 秒动态图表：周一到周五的订单为 42、58、51、77 和 96，突出周五。</i></sub></td>
</tr>
</table>

**[更多例子，每个都附上原句（英文） →](../EXAMPLES.md)**

## 亲手修改

助手画好的内容，可以在你自己电脑上的编辑器中打开。编辑器包含在本软件包中，免费使用。

```bash
npx -y -p puppeteer-core -p @pinepaper.studio/mcp-server pinepaper-mcp preview ~/Downloads/PinePaper/output.mp4
```

<p align="center"><img src="https://raw.githubusercontent.com/pinepaper/mcp-server/main/docs/images/local-editor.png" width="760" alt="编辑器中打开的一张海报，标题已被选中"></p>

- **点击某个部分**，即可移动、缩放、换颜色、隐藏，或改写文字。每一步都可以撤销。
- **Save film** 按你看到的画面重新生成影片。
- **Make editable** 把图片或页面变成带有真实文字的独立元素，并在 PinePaper Studio 中打开。影片仍然是一份完整的绘图。

编辑器需要保存在文件旁边的绘图，例如 `output.mp4.draw.js`，请把两个文件放在一起。

## 使用你的品牌套件

在项目文件夹或 `~/Downloads/PinePaper/` 中放入 **`pinepaper.kit.md`**（推荐）、`pinepaper.kit.json` 或 `DESIGN.md`，所有视频、海报、PDF 与可编辑场景都会自动沿用你的品牌色、字体（27 款精选字体，含 8 款衬线真斜体）、Logo、动效与规则（参见 [docs/BRAND_KIT.md](../BRAND_KIT.md)）：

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

## 安装

**让助手来装。** 把这段话粘贴给能运行命令的助手：

```text
Install PinePaper for me. Follow https://raw.githubusercontent.com/pinepaper/mcp-server/main/docs/AGENT_INSTALL.md and send me the test film.
```

**或者自己动手。** 你需要 [Node](https://nodejs.org) 22.13 或更新版本，以及 Chrome、Edge、Brave 或 Chromium。

**Claude Desktop:** 下载 [pinepaper-mcp-server.mcpb](https://github.com/pinepaper/mcp-server/releases/latest/download/pinepaper-mcp-server.mcpb) 并打开。

**Claude Code:**

```bash
claude mcp add pinepaper -- npx -y -p puppeteer-core -p @pinepaper.studio/mcp-server pinepaper-mcp
```

**Cursor、VS Code、Codex 及其他客户端：** 把下面的内容加入客户端的 MCP 设置。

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

电脑上没有浏览器？请先安装一个：Debian 用 `apt-get install -y chromium`，Ubuntu 用 `npx -y playwright install --with-deps chromium`。更多安装方式见[参考文档](../REFERENCE.md#install-options)。

## 命令行

助手能做的事，在终端里也都能做，不需要 MCP 客户端。只需安装一次：

```bash
npm install -g @pinepaper.studio/mcp-server puppeteer-core
```

或者在下面任一命令前加上 `npx -y -p puppeteer-core -p @pinepaper.studio/mcp-server`。

| 命令 | 作用 |
|---|---|
| `pinepaper-mcp doctor --launch` | 检查 Node、浏览器、Studio 和导出文件夹，启动浏览器，并说明需要修复什么 |
| `pinepaper-mcp browser verify` | 启动浏览器，说明视频和 3D 能否使用 |
| `pinepaper-mcp setup cursor` | 打印客户端的设置：`claude-desktop`、`claude-code`、`cursor`、`vscode`、`codex` |
| `pinepaper-mcp call pinepaper_draw '{"width":1280,"height":720,"duration":5,"output":"film.mp4"}'` | 把导出文件夹中的 `scene.js` 拍成影片。`call` 可按名称运行任何工具 |
| `pinepaper-mcp tools search chart` | 查找工具；`tools show <name>` 显示某个工具需要什么 |
| `pinepaper-mcp docs --list` | 列出内置指南；`docs <name>` 显示其中一篇 |
| `pinepaper-mcp init my-video` | 从模板开始一个项目 |
| `pinepaper-mcp preview film.mp4` | 在你电脑上的编辑器中打开画好的影片或图片：移动各个部分，修改文字和颜色，再重新保存 |
| `pinepaper-mcp preview my-video --watch` | 在窗口中打开，并随你的修改更新 |
| `pinepaper-mcp check my-video` | 在渲染前查找错误 |
| `pinepaper-mcp render my-video -f mp4 -o final.mp4` | 生成 MP4、WebM、GIF、SVG、PNG 或 PDF |

加 `--json` 可得到便于脚本读取的输出，加 `--help` 可查看所有选项。其余命令见[命令参考](../REFERENCE.md#cli-commands)。

## 第一次可以这样说

像跟人说话一样说就行。最好说明时长、尺寸和要显示的准确文字。

| 你想要 | 试试这样说 |
|---|---|
| 社交媒体内容 | “做一个 5 秒的 Instagram 竖屏视频：晨光面包房，早上 6 点起供应新鲜面包。” |
| 3D 产品 | “做一个 5 秒的 3D 短片：一副耳机在影棚灯光下缓缓转动。” |
| 涂色页 | “给我 4 岁的孩子做一张可打印的涂色页，画一只友善的恐龙。A4，PDF。” |
| 数字 | “做一个每日订单的动态图表：42、58、51、77、96，突出周五。” |
| 另一个版本 | “把那段影片再做一遍，用英文，深绿色背景。” |
| 可以编辑的内容 | “用 PinePaper 把我们的标志做成可编辑的场景，并导出为动画 SVG。” |

完成的文件保存在 `~/Downloads/PinePaper`。

### 一幅绘图，还是可编辑的场景

**默认是绘图。** 助手写出一份绘图，得到影片、图片或页面。绘图文件会保存在旁边，例如 `output.mp4.draw.js`，以后改文字和颜色不必重画。图片或页面之后也可以变成可编辑的场景：直接提出要求，或在编辑器中点击“Make editable”。

**可编辑的场景**由独立的元素组成，你可以移动、改样式、相互关联，并在 PinePaper Studio 中打开。说出 PinePaper 的名字和你想要的东西，例如动画 SVG、Lottie 文件、流程图或地图。服务器共提供 **190 个工具**，只加载任务需要的那些。想每次都这样开始，请设置 `PINEPAPER_TOOLKIT=minimal`。

## 我的电脑能用吗？

| 你的电脑 | 结果 |
|---|---|
| 较新的 Chrome、Edge 或 Brave，并有显卡 | 全部可用，包括 3D |
| 没有显卡，或是虚拟机 | 2D 可用。3D 也可用，由处理器计算，时间更长 |
| 浏览器关闭了 3D | 如果绘图有平面版本，3D 部分会画成平面，回复中会说明 |
| 电脑太慢，做不了所要的影片 | 在开始前停下，说明原本需要多久，并建议更轻的版本 |
| 没有能启动的浏览器 | 不会生成任何内容，回复会说明该安装什么 |

开始前可以先检查：

```bash
npx -y -p puppeteer-core -p @pinepaper.studio/mcp-server pinepaper-mcp doctor --launch
```

制作影片时，请预留约 1 GB 内存。

## 本地还是 Cloud

**先用本地版。** 就是这个软件包，免费，并包含本页提到的所有工具。

|  | 本地（本软件包） | [PinePaper Cloud](https://cloud.pinepaper.studio/?utm_source=github&utm_medium=readme&utm_campaign=local_or_cloud) |
|---|---|---|
| 价格 | 免费 | 付费，使用积分（[价格](https://cloud.pinepaper.studio/pricing?utm_source=github&utm_medium=readme&utm_campaign=local_or_cloud)） |
| 账号 | 不需要 | 需要 |
| 运行在 | 你的电脑 | PinePaper 的服务器 |
| 需要 | Node 和浏览器 | 无需安装 |

两者是独立的产品，并不完全相同：同一个要求可能得到不同的结果。助手不会自行把你的工作转到 Cloud。

### 什么时候使用 PinePaper Cloud

在本地制作影片，需要一台电脑、一个浏览器和一个 AI 助手。缺少其中一样，或电脑性能不够时，Cloud 会替你完成那一部分。

| 这些情况用 Cloud | 你能得到什么 |
|---|---|
| 你在用手机或平板，或者公司电脑不能安装软件 | 在浏览器中运行，无需安装 |
| 你没有自己的 AI 助手 | 网站上的聊天功能，已包含 AI 模型 |
| `doctor --launch` 发现了你无法解决的问题，或者影片在本机要花太久 | 影片在 PinePaper 的服务器上渲染，你的电脑可以做别的事 |
| 你想从现成的作品开始 | [数百个模板](https://cloud.pinepaper.studio/templates?utm_source=github&utm_medium=readme&utm_campaign=when_cloud)：更换文字、颜色、照片和音乐 |
| 需要由你自己的软件来制作影片 | [渲染 API](https://cloud.pinepaper.studio/docs?utm_source=github&utm_medium=readme&utm_campaign=when_cloud)，提供密钥和价格估算 |

**拿不准？** 先运行 `doctor --launch`。如果一切就绪，就用本地版，它是免费的。否则，Cloud 是得到影片的另一种方式。

**费用：** 充值积分，用多少付多少，没有订阅。每次渲染前都会显示价格，渲染失败不收费。**Cloud 目前处于测试阶段，新账号需要[加入等候名单](https://cloud.pinepaper.studio/waitlist?utm_source=github&utm_medium=readme&utm_campaign=when_cloud)**；[作品库](https://cloud.pinepaper.studio/gallery?utm_source=github&utm_medium=readme&utm_campaign=when_cloud)和模板对所有人开放。

## 安全

**它会连接哪里：** npm 用于下载软件包，`pinepaper.studio` 提供在你的浏览器中制作影片的页面，绘图指定字体时会用到 Google Fonts。其他都不是必需的。页面地址会注明是哪个 PinePaper 版本、哪类应用打开了它，用来统计运行次数；其中没有关于你或你的作品的任何信息，设置 `PINEPAPER_RUN_COUNT=off` 即可关闭。[完整列表](../AGENT_INSTALL.md#which-addresses-it-contacts)。

绘图在浏览器中一个隔离的区域里运行，不能访问网络、文件和 Studio 页面。另外两项更大的权限默认关闭，只有你自己能打开：运行助手编写的其他 JavaScript（`PINEPAPER_ALLOW_CODE=1`），以及读取你磁盘上的文件（`PINEPAPER_ALLOW_LOCAL_FILES=1`）。助手无法打开它们。如发现漏洞，请按 [SECURITY.md](../../SECURITY.md) 的说明报告。

FFmpeg 是可选的，并未附带。[什么时候需要自己安装](../REFERENCE.md#ffmpeg-is-yours-to-install)。

## 遇到问题时

- **浏览器无法启动，或没有生成任何内容：** 运行上面带 `doctor --launch` 的命令，它会说明缺少什么。
- **一启动就出现 “Connection closed”：** 请在不是本仓库副本的文件夹中运行安装命令。
- **文字字体不对：** 回复会列出找不到的字体，换一种即可。
- **其他问题：** 请附上你的要求和收到的回复，[提交 issue](https://github.com/pinepaper/mcp-server/issues)，或写信至 support@pinepaper.studio。

## 更多

- **[参考文档](../REFERENCE.md):** 所有工具、设置和命令（英文）
- **[更新日志](../../CHANGELOG.md):** 每个版本的变化（英文）
- **[PinePaper Studio](https://pinepaper.studio/?utm_source=github&utm_medium=readme&utm_campaign=more):** 浏览器中的免费编辑器，可以手绘，也可以打开可编辑的场景。无需账号
- **[文档](https://pinepaper.studio/docs?utm_source=github&utm_medium=readme&utm_campaign=more)**
- **[参与贡献](../../CONTRIBUTING.md)**

## 支持 PinePaper

PinePaper 最初是一位开发者出于兴趣做的实验项目。这个本地 MCP 服务器会一直免费、采用 MIT 许可证，也不加水印。如果它帮你做出了满意的作品，欢迎（完全自愿）注明 `Made with PinePaper` / [pinepaper.studio](https://pinepaper.studio/?utm_source=github&utm_medium=readme&utm_campaign=support)、在 [GitHub 点一颗星](https://github.com/pinepaper/mcp-server)，或试试 [PinePaper Cloud](https://cloud.pinepaper.studio/?utm_source=github&utm_medium=readme&utm_campaign=support)。

MIT 许可证 · [LICENSE](../../LICENSE) · [pinepaper.studio](https://pinepaper.studio)
