# PinePaper MCP Server

> Ask your AI assistant for a video. It gets made on your own computer, free.

[![npm version](https://badge.fury.io/js/%40pinepaper.studio%2Fmcp-server.svg)](https://www.npmjs.com/package/@pinepaper.studio/mcp-server)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](https://opensource.org/licenses/MIT)

**English** · [简体中文](README.zh-CN.md) · [日本語](README.ja.md) · [한국어](README.ko.md) · [Español](README.es.md) · [Português (BR)](README.pt-BR.md) · [Français](README.fr.md) · [Deutsch](README.de.md) · [हिन्दी](README.hi.md)

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="assets/brand/pinepaper-lockup-horizontal-white.svg">
    <img src="assets/brand/pinepaper-lockup-horizontal.svg" alt="PinePaper" width="360">
  </picture>
</p>

PinePaper gives Claude, Cursor, Codex and any other MCP client a way to make videos, animations and graphics. You describe what you want. Your assistant draws it, and your own browser turns it into an MP4, WebM or GIF.

- **Free and open source.** MIT licence, no account, no credits, no watermark.
- **Made on your computer.** Your own Chrome, Edge or Brave loads the PinePaper Studio page and renders the video there.
- **2D and 3D.** Characters, charts, logos and titles, and 3D with glass, light, shadow and reflections.
- **Easy to change.** Ask for new words, another language or new colours, and the film is made again from its own drawing.

[Install](#install) · [First prompts](#first-prompts) · [Will it run on my computer?](#will-it-run-on-my-computer) · [Local or Cloud](#local-or-cloud) · [Reference](docs/REFERENCE.md) · [Changelog](CHANGELOG.md)

## Made with one sentence

Each of these is the first result for the sentence under it, with nothing edited by hand.

<table>
<tr>
<td width="50%" valign="top"><img src="https://raw.githubusercontent.com/pinepaper/mcp-server/main/docs/examples/perfume.gif" width="400" alt="A glass perfume bottle turning on wet black stone, in 3D"><br><sub>"Make a 5 second 3D film of a glass perfume bottle turning slowly on wet black stone, with soft studio light. The name Noctelle appears under it. 1280x720."<br><b>54 s</b> from request to file · 6,032 output tokens · <a href="docs/examples/perfume.draw.js">its drawing</a></sub></td>
<td width="50%" valign="top"><img src="https://raw.githubusercontent.com/pinepaper/mcp-server/main/docs/examples/donuts.gif" width="400" alt="A 3D donut with pink icing spinning inside a ring road with little cars"><br><sub>"Make a cheerful 5 second 3D animation of a donut with pink icing and sprinkles spinning in the air, for a shop called Ring Road Donuts. 1280x720."<br><b>60 s</b> from request to file · 6,343 output tokens · <a href="docs/examples/donuts.draw.js">its drawing</a></sub></td>
</tr>
<tr>
<td width="50%" valign="top"><img src="https://raw.githubusercontent.com/pinepaper/mcp-server/main/docs/examples/fox.gif" width="400" alt="A fox trotting through a snowy forest at dusk with a lantern"><br><sub>"Make a 6 second animation of a fox walking through a snowy forest at dusk with a lantern in its mouth. 1280x720."<br><b>47 s</b> from request to file · 5,166 output tokens · <a href="docs/examples/fox.draw.js">its drawing</a></sub></td>
<td width="50%" valign="top"><img src="https://raw.githubusercontent.com/pinepaper/mcp-server/main/docs/examples/guitarist.gif" width="400" alt="A guitarist on a small stage with moving spotlights"><br><sub>"Make a 5 second clip of a guitarist playing on a small stage, with lights moving to the beat, for Open Mic Thursday. 1280x720."<br><b>37 s</b> from request to file · 4,447 output tokens · <a href="docs/examples/guitarist.draw.js">its drawing</a></sub></td>
</tr>
<tr>
<td width="50%" valign="top"><img src="https://raw.githubusercontent.com/pinepaper/mcp-server/main/docs/examples/logo.gif" width="400" alt="A sailing boat crossing a sunset sea while the name Leeward appears"><br><sub>"Make a 4 second logo reveal for a sailing school called Leeward. 1280x720."<br><b>33 s</b> from request to file · 3,526 output tokens · <a href="docs/examples/logo.draw.js">its drawing</a></sub></td>
<td width="50%" valign="top"><img src="https://raw.githubusercontent.com/pinepaper/mcp-server/main/docs/examples/kpi.gif" width="400" alt="A bar chart of orders for five days, with Friday highlighted"><br><sub>"Make a 5 second animated chart: weekly orders Monday to Friday were 42, 58, 51, 77 and 96. Highlight Friday. Title: Orders this week. 1280x720."<br><b>19 s</b> from request to file · 1,089 output tokens · <a href="docs/examples/kpi.draw.js">its drawing</a></sub></td>
</tr>
</table>

<sub>Made locally with Claude Sonnet 5.6 on an Apple M3 Pro. Times and tokens differ with your computer, your model and your request.</sub>

## Install

You need [Node](https://nodejs.org) 22.13 or newer and Chrome, Edge, Brave or Chromium.

**Claude Desktop:** download [pinepaper-mcp-server.mcpb](https://github.com/pinepaper/mcp-server/releases/latest/download/pinepaper-mcp-server.mcpb) and open it.

**Claude Code:**

```bash
claude mcp add pinepaper -- npx -y -p puppeteer-core -p @pinepaper.studio/mcp-server pinepaper-mcp
```

**Cursor, VS Code, Codex and other clients:** add this to the client's MCP settings.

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

`npx -y @pinepaper.studio/mcp-server setup cursor` prints the settings for your client; `claude-desktop`, `claude-code`, `vscode` and `codex` work too. No Chrome-family browser on the machine? Use `puppeteer` in place of `puppeteer-core`, and it downloads one. More ways to install are in the [reference](docs/REFERENCE.md#install-options).

## First prompts

Say it the way you would to a person. A length, a size and the exact words to show are worth giving.

| You want | Try |
|---|---|
| A social post | "Make a 5 second vertical video for Instagram: Early Bird Bakery, fresh bread from 6 am." |
| A product in 3D | "Make a 5 second 3D film of a pair of headphones turning slowly under studio light." |
| Numbers | "Make an animated chart of weekly orders: 42, 58, 51, 77, 96. Highlight Friday." |
| Your own picture | "Turn `photo.png` into a calm 5 second promo with the name Fernway." Put the picture in the export folder, `~/Downloads/PinePaper`, or [allow local files](docs/REFERENCE.md#install-options). |
| Another version | "Make that film again in German, with a dark green background." |
| Something to edit | "Make an editable scene of our logo and export it as an animated SVG." |

Finished files are saved in `~/Downloads/PinePaper`.

### A film, or something to edit

**A film is the default.** The assistant writes one drawing and gets a video back. The drawing is kept beside the film as `output.mp4.draw.js`, so words and colours can be changed later without drawing it again.

**An editable scene** is made of separate items you can move, restyle, link together and open in PinePaper Studio. Ask for an editable scene, a still, SVG, PDF, a diagram or a map, and the assistant loads those tools by itself. The server exposes **189 tools** in all, and only the ones a task needs are loaded. To start every session there, set `PINEPAPER_TOOLKIT=minimal`.

<p align="center"><img src="assets/hero.svg" width="720" alt="Animated vector graphics made by tool calls: a call on the left runs and becomes a curve drawing itself on the right"></p>

<p align="center"><sub>This one is an editable scene, exported as an animated SVG.</sub></p>

## Will it run on my computer?

The main thing it needs is a current browser. When your computer can't do something, the assistant is told why and what you can do about it, and passes that on.

| Your computer | What happens |
|---|---|
| A current Chrome, Edge or Brave, and a graphics chip | Everything works, 3D included |
| No graphics chip, or a virtual machine | 2D works. 3D works too, on the processor, and takes longer |
| 3D turned off in the browser | 3D parts are drawn flat where the drawing has a flat version, and the reply says so |
| Too slow for the film you asked for | It stops before starting, says how long it would have taken, and suggests a lighter version |
| No browser it can start | Nothing is made, and the reply says what to install |

To check before you begin:

```bash
npx -y -p puppeteer-core -p @pinepaper.studio/mcp-server pinepaper-mcp browser verify
```

Allow about 1 GB of memory while a film is being made.

## Local or Cloud

**Start with local.** It is this package, it is free, and it has every tool on this page.

| | Local (this package) | [PinePaper Cloud](https://cloud.pinepaper.studio/?utm_source=github&utm_medium=readme&utm_campaign=local_or_cloud) |
|---|---|---|
| Price | Free | Paid, with credits ([pricing](https://cloud.pinepaper.studio/pricing?utm_source=github&utm_medium=readme&utm_campaign=local_or_cloud)) |
| Account | None | Needed |
| Runs on | Your computer | PinePaper's servers |
| Needs | Node and a browser | Nothing installed |
| Good for | Everyday work, private work, trying things out | Computers that can't run a browser, places where you can't install software, keeping long renders off your computer |

They are separate products and not identical: a request can come out differently on each. Your assistant won't move your work to Cloud by itself. If your computer can't do something Cloud may help with, it tells you, and you choose.

## What it costs

PinePaper itself costs nothing to use locally. Your AI assistant uses its own tokens, as it does for any task, under whatever plan you have with its provider. The examples above took between 1,089 and 6,343 output tokens each.

## Safety

Drawings your assistant writes run in a sealed part of the browser, with no network, no files and no access to the Studio page. Two wider abilities are off until you turn them on yourself: running other JavaScript the assistant writes (`PINEPAPER_ALLOW_CODE=1`) and reading files from your disk (`PINEPAPER_ALLOW_LOCAL_FILES=1`). An assistant can't turn them on. Some security scanners flag this package because it runs generated code; [what it runs, and where](docs/REFERENCE.md#security-yes-it-executes-code) is written down. Report a vulnerability as [SECURITY.md](SECURITY.md) describes.

FFmpeg is optional. The MCP server does not include it, and PinePaper does not
provide an FFmpeg build. [When you might want your own](docs/REFERENCE.md#ffmpeg-is-yours-to-install).

## If something goes wrong

- **"Browser could not start", or nothing is made:** run the `browser verify` command above. It names what is missing.
- **"Connection closed" as soon as it starts:** run the install command from a folder other than a copy of this repository. Inside it, `npx` looks for the package in that folder.
- **Text in the wrong font:** the reply names any font it couldn't find. Ask for another one.
- **Anything else:** [open an issue](https://github.com/pinepaper/mcp-server/issues) with your request and the reply, or write to support@pinepaper.studio.

## More

- **[Reference](docs/REFERENCE.md):** every tool, setting and command, and how to use it from the command line
- **[Changelog](CHANGELOG.md):** what changed in each release
- **[Workflow guide](docs/WORKFLOW_GUIDE.md):** patterns for editable scenes
- **[PinePaper Studio](https://pinepaper.studio/?utm_source=github&utm_medium=readme&utm_campaign=more):** the editor, in your browser
- **[Claude plugin and skills](https://github.com/pinepaper/pinepaper-claude-marketplace)**
- **[Contributing](CONTRIBUTING.md)**

## License

MIT. See [LICENSE](LICENSE).
