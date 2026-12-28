# PinePaper MCP Server

> Ask your AI assistant for a video, a coloring sheet, a poster or an animated logo. It gets made on your own computer, free.

[![npm version](https://badge.fury.io/js/%40pinepaper.studio%2Fmcp-server.svg)](https://www.npmjs.com/package/@pinepaper.studio/mcp-server)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](https://opensource.org/licenses/MIT)

**English** · [简体中文](docs/i18n/README.zh-CN.md) · [日本語](docs/i18n/README.ja.md) · [한국어](docs/i18n/README.ko.md) · [Español](docs/i18n/README.es.md) · [Português (BR)](docs/i18n/README.pt-BR.md) · [Français](docs/i18n/README.fr.md) · [Deutsch](docs/i18n/README.de.md) · [हिन्दी](docs/i18n/README.hi.md)

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="assets/brand/pinepaper-lockup-horizontal-white.svg">
    <img src="assets/brand/pinepaper-lockup-horizontal.svg" alt="PinePaper" width="360">
  </picture>
</p>

PinePaper is an open source MCP server (Model Context Protocol) for AI video, animation and motion graphics. It works with Claude Desktop, Claude Code, Cursor, VS Code, Codex, Gemini CLI, Windsurf and other MCP clients. You describe what you want. Your assistant draws it, and your own browser turns it into an MP4, WebM or GIF, a picture, a page to print, or an animated SVG.

- **Free and open source.** MIT licence, no account, no credits, no watermark.
- **Made on your computer.** Your own Chrome, Edge or Brave loads the PinePaper Studio page and renders the video there.
- **For many kinds of work.** Product films in 3D, coloring sheets, classroom puzzles, social posts, charts, invitations, stream screens and animated SVGs.
- **Easy to change.** Ask for new words, another language or new colours, and the film is made again from its own drawing. Or [change it by hand](#change-it-by-hand) in an editor on your computer.
- **Stays on brand.** Drop a [`pinepaper.kit.md`](#use-your-brand-kit) file (or `pinepaper.kit.json` / `DESIGN.md`) in your folder to lock your colors, fonts (27 curated families with true optical italics), logo, motion pacing, and rules across every film, poster, PDF, and editable scene.

**Three ways to start:** [add it to your AI assistant](#install), use it from the [command line](#command-line), or open [PinePaper Cloud](https://cloud.pinepaper.studio/?utm_source=github&utm_medium=readme&utm_campaign=top), the hosted service in your browser. AI agents can set it up themselves with [these steps](docs/AGENT_INSTALL.md) ([plain text](https://raw.githubusercontent.com/pinepaper/mcp-server/main/docs/AGENT_INSTALL.md)).

[Examples](#made-with-one-sentence) · [Benchmarks](#benchmarks) · [Change it by hand](#change-it-by-hand) · [Brand kit](#use-your-brand-kit) · [Install](#install) · [Command line](#command-line) · [First prompts](#first-prompts) · [Will it run on my computer?](#will-it-run-on-my-computer) · [Local or Cloud](#local-or-cloud) · [When to use Cloud](#when-to-use-pinepaper-cloud) · [Reference](docs/REFERENCE.md) · [Changelog](CHANGELOG.md)

## Benchmarks

Same-model comparison on a 10-task stratified subset (1 task per T2V family, 153 binary QA checks) from the 2,104-task [Code2Video-Compass](https://github.com/code2video-compass/Code2Video-Compass) benchmark (`claude-opus-5-6`, 900 s wall-clock cap per task, measured **2026-12-28**):

| Engine & Version | Completed MP4 (Exact) | Paired-5 Avg Cost | Paired-5 Avg Time | Instruction Following (All 10) | Motion Smoothness (AMT-S, All 10) |
| --- | ---: | ---: | ---: | ---: | ---: |
| **PinePaper MCP** (`1.7.15+` / pre-`1.7.16` `df9e9d24`) | **10 / 10 (10/10)** | **$2.16** | **426.6 s** (7.1 m) | **98.0%** (`150/153`) | **0.991** (`0.995` paired-5) |
| React video framework (`4.0.551`) | 6 / 10 (5/10 + 1 timeout draft) | $2.91 | 625.0 s (10.4 m) | 59.3% (`91/153`; `98.9%` on 6 rendered) | 0.595 (`0.995` paired-5) |
| HTML video framework (`0.10.79`) | 1 / 10 (1/10) | $2.42 *(1 task)* | 599.6 s *(1 task)* | 10.0% (`15/153`; `100%` on 1 rendered) | 0.100 (`0.996` on 1 rendered) |

- **25.7% lower AI cost** ($2.16 vs. $2.91/video) and **31.7% faster** (`426.6 s` vs. `625.0 s`) on the 5 tasks both PinePaper and the React video framework completed cleanly (`C2VC-0574`, `0616`, `0634`, `0639`, `0660`), with **28.8% fewer agent turns** and **22.8% fewer output tokens**.
- **Built-in agent guardrails:** Neither baseline framework crashed — under the 900 s cap, the model spent its budget writing shell screenshot-checking loops. PinePaper's built-in contact sheets and drawing diagnostics kept every run on track.

<sub>Reference date: 2026-12-28 · Versions: `@pinepaper.studio/mcp-server` pre-`1.7.16` (`df9e9d24`, shipped in `1.7.16`), React video framework `4.0.551`, HTML video framework `0.10.79` · Model: `claude-opus-5-6` · Unrendered timeouts scored as `0` in all-10 averages; paired-5 metrics compare identical completed tasks only.</sub>

## Made with one sentence

Each of these was made on one laptop from the sentence under it, with nothing edited by hand.

[Shops and brands](#shops-and-brands) · [Parents and teachers](#parents-and-teachers) · [Creators, teams and events](#creators-teams-and-events) · [More](#more-first-results) · [Developers and designers](#developers-and-designers)

### Shops and brands

<table>
<tr>
<td width="50%" valign="top" align="center"><b>A product brand</b><br><img src="https://raw.githubusercontent.com/pinepaper/mcp-server/main/docs/examples/perfume.gif" width="400" alt="A glass perfume bottle with the name Noctelle printed on it turns on wet black stone, in 3D"><br><sub>"Make a 5 second 3D film of a glass perfume bottle turning slowly on wet black stone, with soft studio light. The name Noctelle appears under it. 1280x720."<br>53 s · 5,584 output tokens · <a href="docs/examples/perfume.draw.js">its drawing</a></sub></td>
<td width="50%" valign="top" align="center"><b>A watchmaker</b><br><img src="https://raw.githubusercontent.com/pinepaper/mcp-server/main/docs/examples/watch.gif" width="400" alt="A steel wristwatch with a dark blue dial on dark slate, in 3D"><br><sub>"Make a 5 second 3D film of a steel wristwatch on dark slate, for a watchmaker called Orrin. 1280x720."<br>63 s · 7,496 output tokens · <a href="docs/examples/watch.draw.js">its drawing</a></sub></td>
</tr>
<tr>
<td width="50%" valign="top" align="center"><b>A donut shop</b><br><img src="https://raw.githubusercontent.com/pinepaper/mcp-server/main/docs/examples/donuts.gif" width="400" alt="A 3D donut with pink icing spinning inside a ring road with little cars"><br><sub>"Make a cheerful 5 second 3D animation of a donut with pink icing and sprinkles spinning in the air, for a shop called Ring Road Donuts. 1280x720."<br>60 s · 6,343 output tokens · <a href="docs/examples/donuts.draw.js">its drawing</a></sub></td>
<td width="50%" valign="top" align="center"><b>An app maker</b><br><img src="https://raw.githubusercontent.com/pinepaper/mcp-server/main/docs/examples/app.gif" width="400" alt="A phone showing a habit streak growing from 1 to 30"><br><sub>"Make a 6 second launch video for my habit tracking app called Tinystep, showing the app on a phone with a streak growing. 1280x720."<br>26 s · 2,844 output tokens · <a href="docs/examples/app.draw.js">its drawing</a></sub></td>
</tr>
<tr>
<td width="50%" valign="top" align="center"><b>A bakery on Instagram</b><br><img src="https://raw.githubusercontent.com/pinepaper/mcp-server/main/docs/examples/bakery.gif" height="340" alt="A vertical video for Early Bird Bakery"><br><sub>"Make a 5 second vertical video for Instagram: Early Bird Bakery, fresh bread from 6 am. 1080x1920."<br>36 s · 4,095 output tokens · <a href="docs/examples/bakery.draw.js">its drawing</a></sub></td>
<td width="50%" valign="top" align="center"><b>An estate agent</b><br><img src="https://raw.githubusercontent.com/pinepaper/mcp-server/main/docs/examples/house.gif" height="340" alt="A vertical video for an open house, with the rooms and the address"><br><sub>"Make a 6 second vertical video for a house listing: 3 bedrooms, 2 baths, garden, open house Sunday 11 to 1, 48 Alder Lane. 1080x1920."<br>28 s · 3,054 output tokens · <a href="docs/examples/house.draw.js">its drawing</a></sub></td>
</tr>
</table>

### Parents and teachers

Coloring sheets, puzzles and short lessons. The PDFs are true Letter or A4 pages, ready to print.

<table>
<tr>
<td width="50%" valign="top" align="center"><b>A parent of a 4 year old</b><br><img src="https://raw.githubusercontent.com/pinepaper/mcp-server/main/docs/examples/dinosaur.png" height="340" alt="A coloring sheet: a smiling dinosaur with a sun, a cloud, flowers and an egg"><br><sub>"Make a printable coloring page of a friendly dinosaur for my 4 year old. Letter size, PDF."<br>30 s · 3,256 output tokens · <a href="docs/examples/dinosaur.pdf">print it (PDF)</a> · <a href="docs/examples/dinosaur.draw.js">its drawing</a></sub></td>
<td width="50%" valign="top" align="center"><b>A class of 8 year olds</b><br><img src="https://raw.githubusercontent.com/pinepaper/mcp-server/main/docs/examples/diwali.png" height="340" alt="A Diwali coloring sheet with lamps, a rangoli, sweets and a gift"><br><sub>"Make a printable Diwali coloring page for my class of 8 year olds, with the title Happy Diwali. A4, PDF."<br>30 s · 3,352 output tokens · <a href="docs/examples/diwali.pdf">print it (PDF)</a> · <a href="docs/examples/diwali.draw.js">its drawing</a></sub></td>
</tr>
<tr>
<td width="50%" valign="top" align="center"><b>A 3rd grade teacher</b><br><img src="https://raw.githubusercontent.com/pinepaper/mcp-server/main/docs/examples/wordsearch.png" height="340" alt="A space word search with a word bank"><br><sub>"Make a printable word search about space for my 3rd grade class: planet, comet, rocket, moon, orbit, star, galaxy, alien. Letter size, PDF."<br>32 s · 4,009 output tokens · <a href="docs/examples/wordsearch.pdf">print it (PDF)</a> · <a href="docs/examples/wordsearch.draw.js">its drawing</a></sub></td>
<td width="50%" valign="top" align="center"><b>A rainy afternoon</b><br><img src="https://raw.githubusercontent.com/pinepaper/mcp-server/main/docs/examples/maze.png" height="340" alt="A maze that leads a duck to a puddle"><br><sub>"Make a printable maze for a rainy afternoon, medium difficulty, for a 7 year old. Letter size, PDF."<br>41 s · 4,823 output tokens · <a href="docs/examples/maze.pdf">print it (PDF)</a> · <a href="docs/examples/maze.draw.js">its drawing</a></sub></td>
</tr>
</table>

<table>
<tr>
<td width="50%" valign="top" align="center"><b>A math lesson</b><br><img src="https://raw.githubusercontent.com/pinepaper/mcp-server/main/docs/examples/pizza.gif" width="400" alt="A pizza cut in halves and then quarters shows that one half equals two quarters"><br><sub>"Make a 6 second animation for my 4th graders that shows why 1/2 and 2/4 are the same amount, using a pizza. 1280x720."<br>28 s · 2,980 output tokens · <a href="docs/examples/pizza.draw.js">its drawing</a></sub></td>
<td width="50%" valign="top" align="center"><b>A bedtime story</b><br><img src="https://raw.githubusercontent.com/pinepaper/mcp-server/main/docs/examples/fox.gif" width="400" alt="A fox trotting through a snowy forest at dusk with a lantern"><br><sub>"Make a 6 second animation of a fox walking through a snowy forest at dusk with a lantern in its mouth. 1280x720."<br>47 s · 5,166 output tokens · <a href="docs/examples/fox.draw.js">its drawing</a></sub></td>
</tr>
</table>

### Creators, teams and events

<table>
<tr>
<td width="50%" valign="top" align="center"><b>A streamer</b><br><img src="https://raw.githubusercontent.com/pinepaper/mcp-server/main/docs/examples/stream.gif" width="400" alt="A sunset farm with a plum farmer and the words Starting Soon"><br><sub>"Make a 6 second looping Starting Soon screen for my cozy farming game stream, channel name PixelPlum. 1280x720."<br>43 s · 5,609 output tokens · <a href="docs/examples/stream.draw.js">its drawing</a></sub></td>
<td width="50%" valign="top" align="center"><b>A music venue</b><br><img src="https://raw.githubusercontent.com/pinepaper/mcp-server/main/docs/examples/guitarist.gif" width="400" alt="A guitarist on a small stage with moving spotlights"><br><sub>"Make a 5 second clip of a guitarist playing on a small stage, with lights moving to the beat, for Open Mic Thursday. 1280x720."<br>37 s · 4,447 output tokens · <a href="docs/examples/guitarist.draw.js">its drawing</a></sub></td>
</tr>
<tr>
<td width="50%" valign="top" align="center"><b>A sailing school</b><br><img src="https://raw.githubusercontent.com/pinepaper/mcp-server/main/docs/examples/logo.gif" width="400" alt="A sailing boat crossing a sunset sea while the name Leeward appears"><br><sub>"Make a 4 second logo reveal for a sailing school called Leeward. 1280x720."<br>33 s · 3,526 output tokens · <a href="docs/examples/logo.draw.js">its drawing</a></sub></td>
<td width="50%" valign="top" align="center"><b>An office report</b><br><img src="https://raw.githubusercontent.com/pinepaper/mcp-server/main/docs/examples/kpi.gif" width="400" alt="A bar chart of orders for five days, with Friday highlighted"><br><sub>"Make a 5 second animated chart: weekly orders Monday to Friday were 42, 58, 51, 77 and 96. Highlight Friday. Title: Orders this week. 1280x720."<br>19 s · 1,089 output tokens · <a href="docs/examples/kpi.draw.js">its drawing</a></sub></td>
</tr>
<tr>
<td width="50%" valign="top" align="center"><b>A birthday party</b><br><img src="https://raw.githubusercontent.com/pinepaper/mcp-server/main/docs/examples/invite.png" height="340" alt="An under the sea birthday invitation with an octopus in a party hat"><br><sub>"Make a birthday party invitation I can send on WhatsApp: Mia turns 5, Saturday 14 June at 3 pm, 12 Maple Street, under the sea theme. 1080x1350 PNG."<br>26 s · 3,395 output tokens · <a href="docs/examples/invite.draw.js">its drawing</a></sub></td>
<td width="50%" valign="top" align="center"><b>A neighborhood group</b><br><img src="https://raw.githubusercontent.com/pinepaper/mcp-server/main/docs/examples/poster.png" height="340" alt="A beach cleanup poster with a pier and a crab holding a bottle"><br><sub>"Make a poster for a neighborhood beach cleanup: Sunday 8 June, 9 am, Pier 4, bring gloves. Letter size, PDF."<br>19 s · 2,204 output tokens · <a href="docs/examples/poster.pdf">print it (PDF)</a> · <a href="docs/examples/poster.draw.js">its drawing</a></sub></td>
</tr>
</table>

<sub>Made locally with Claude Sonnet 5.6 on an Apple M3 Pro. Every one is a first result. Times and tokens differ with your computer, your model and your request.</sub>

### More first results

<table>
<tr>
<td width="33%" valign="top" align="center"><img src="https://raw.githubusercontent.com/pinepaper/mcp-server/main/docs/examples/headphones.gif" width="260" alt="Black and gold headphones with the name Lumo on the ear cup turn under studio light, in 3D"><br><sub>A headphone brand</sub></td>
<td width="33%" valign="top" align="center"><img src="https://raw.githubusercontent.com/pinepaper/mcp-server/main/docs/examples/lamp.gif" width="260" alt="A polished brass desk lamp engraved with the name Ember turns on a dark table, in 3D"><br><sub>A lighting brand</sub></td>
<td width="33%" valign="top" align="center"><img src="https://raw.githubusercontent.com/pinepaper/mcp-server/main/docs/examples/clog.gif" width="260" alt="A carved wooden clog with the name Polder on its side turns under warm light, in 3D"><br><sub>A shoemaker</sub></td>
</tr>
<tr>
<td width="33%" valign="top" align="center"><img src="https://raw.githubusercontent.com/pinepaper/mcp-server/main/docs/examples/volcano.gif" width="260" alt="A volcano in cross section erupts, with a label for each step"><br><sub>A 5th grade lesson</sub></td>
<td width="33%" valign="top" align="center"><img src="https://raw.githubusercontent.com/pinepaper/mcp-server/main/docs/examples/robot.gif" width="260" alt="A little robot plants a flower on the moon and cheers"><br><sub>A small story</sub></td>
<td width="33%" valign="top" align="center"><img src="https://raw.githubusercontent.com/pinepaper/mcp-server/main/docs/examples/drummer.gif" width="260" alt="A drummer plays in a garage under the title Friday Night Noise"><br><sub>A garage band</sub></td>
</tr>
<tr>
<td width="33%" valign="top" align="center"><img src="https://raw.githubusercontent.com/pinepaper/mcp-server/main/docs/examples/moose.png" height="230" alt="A coloring sheet of a moose beside a lake with a duck"><br><sub>A coloring sheet</sub></td>
<td width="33%" valign="top" align="center"><img src="https://raw.githubusercontent.com/pinepaper/mcp-server/main/docs/examples/save-the-date.png" height="230" alt="A save the date card with a couple on a jetty by a lakeside barn"><br><sub>A wedding</sub></td>
<td width="33%" valign="top" align="center"><img src="https://raw.githubusercontent.com/pinepaper/mcp-server/main/docs/examples/lost-cat.png" height="230" alt="A lost cat flyer with a grey tabby and a phone number"><br><sub>A lost cat</sub></td>
</tr>
</table>

**[See all 33, each with the sentence that made it →](docs/EXAMPLES.md)**

### Developers and designers

These are animated SVGs: small files that stay sharp at any size and play in a GitHub README with no script. They are built from separate items, so each part can still be changed.

<p align="center"><img src="assets/edit-whenever.svg" width="640" alt="A poster whose headline assembles from scattered letters: Generate once. Edit whenever."></p>
<p align="center"><sub>A kinetic type poster</sub></p>

<p align="center"><img src="assets/hero.svg" width="640" alt="A tool call on the left runs and becomes a curve drawing itself on the right"></p>
<p align="center"><sub>A banner for a project page</sub></p>

<p align="center"><img src="assets/poster-sunburst.svg" width="340" alt="A dot travels round an ellipse above the graph of the items and links that make it move"></p>
<p align="center"><sub>A poster where the motion comes from links between items</sub></p>

<p align="center"><img src="assets/easing-splashes.svg" width="400" alt="Five dots fall on five rails, each with a different easing curve"></p>
<p align="center"><sub>Five easing curves, side by side</sub></p>

<p align="center"><img src="assets/equation-path.svg" width="400" alt="A dot traces the rose curve r = cos(2θ)"></p>
<p align="center"><sub>A dot that follows an equation, for a math or science page</sub></p>

<p align="center"><img src="assets/live-badge.svg" width="180" alt="A LIVE badge with a pulsing dot"></p>
<p align="center"><sub>A status badge</sub></p>

The exact tool calls behind them are in [the reference](docs/REFERENCE.md#made-with-tool-calls). To get one of your own, name PinePaper in the request: "Using PinePaper, make an animated SVG badge for my README that says Build passing, with a pulsing green dot."

## Change it by hand

What your assistant drew opens in an editor on your own computer. It is part of this package, and free.

```bash
npx -y -p puppeteer-core -p @pinepaper.studio/mcp-server pinepaper-mcp preview ~/Downloads/PinePaper/output.mp4
```

<p align="center"><img src="https://raw.githubusercontent.com/pinepaper/mcp-server/main/docs/images/local-editor.png" width="760" alt="The local editor with a bake sale poster. Its title is picked, with its words, colours, place and size beside it, a list of parts on the left and the code below"></p>

- **Click a part,** then drag it, pull a corner, recolour it, hide it or type new words. Undo takes any step back.
- **Work with your assistant.** It sees what you changed, and its changes show up in the window.
- **Save film** makes the video again from what you see.
- **Make editable** turns a picture or a page into separate items with real text and opens it in [PinePaper Studio](https://pinepaper.studio/?utm_source=github&utm_medium=readme&utm_campaign=editor), to move, animate and restyle. This is for pictures and pages; a film stays one drawing.

It needs the drawing that is saved beside the file, such as `output.mp4.draw.js`, so keep the two together. [How it works](docs/REFERENCE.md#the-local-editor).

## Use your brand kit

Give PinePaper your brand colors, fonts, logo, motion pacing, and rules **once** — every film, poster, PDF, and editable Studio scene honors them automatically with deterministic WCAG contrast checks.

<p align="center"><img src="https://raw.githubusercontent.com/pinepaper/mcp-server/main/docs/images/brand-kits-gallery.png" width="760" alt="Six original PinePaper brand kit styles showing editorial serifs, true optical italics, display sans, monospace metadata, and bespoke vector glyphs"></p>
<p align="center"><sub>Six original brand kits rendered with <code>pinepaper_draw</code> — auto-loaded from <code>pinepaper.kit.md</code>, <code>pinepaper.kit.json</code>, and <code>DESIGN.md</code>, using real optical italics and bespoke vector glyphs.</sub></p>

### 1. Create or set your brand (three ways)

- **From your website (one prompt):** ask `"Read our brand from https://example.com and save it as pinepaper.kit.md"` — runs `pinepaper_brand_kit` `from_url` → `save`.
- **Drop a file** in your project folder or `~/Downloads/PinePaper/` (auto-discovered in this order):
  - **`pinepaper.kit.md`** *(recommended)* — YAML frontmatter tokens + Markdown motion & brand rules.
  - **`pinepaper.kit.json`** — structured JSON shared with PinePaper Studio (`BrandKit.js`).
  - **`DESIGN.md` / `design.md`** — automatic fallback for existing web design specs.
- **Copy-paste starter (`pinepaper.kit.md`):**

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

### 2. Use it automatically

- **Drawn films, posters & PDFs (`pinepaper_draw`):** reference `brand.name`, `brand.colors.*`, `brand.fonts.*`, `brand.motion`, and `brand.radius` — PinePaper auto-loads your kit file with zero setup. Includes **27 curated fonts** and **true optical italics** (`italic: true` in `say()`) across 8 editorial serif families (`Instrument Serif`, `Bodoni Moda`, `Newsreader`, `Source Serif 4`, `Fraunces`, `DM Serif Display`, `Playfair Display`, `Cormorant Garamond`).
- **Editable Studio scenes:** call `pinepaper_brand_kit { "action": "load", "apply": true }` (or `action: "plan"` first for a dry-run WCAG contrast audit).

Full template, all 27 fonts, `DESIGN.md` conversion, and security notes: **[docs/BRAND_KIT.md](docs/BRAND_KIT.md)** · `pinepaper-mcp docs brand-kit`.

## Install

**Let your assistant do it.** Paste this to an assistant that can run commands:

```text
Install PinePaper for me. Follow https://raw.githubusercontent.com/pinepaper/mcp-server/main/docs/AGENT_INSTALL.md and send me the test film.
```

**Or do it yourself.** You need [Node](https://nodejs.org) 22.13 or newer and Chrome, Edge, Brave or Chromium.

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

`npx -y @pinepaper.studio/mcp-server setup cursor` prints the settings for your client; `claude-desktop`, `claude-code`, `vscode` and `codex` work too. No browser on the machine? Install one first: on Debian `apt-get install -y chromium`, on Ubuntu `npx -y playwright install --with-deps chromium`. More ways to install are in the [reference](docs/REFERENCE.md#install-options).

## Command line

Everything the assistant can do also works from a terminal, with no MCP client. Install it once:

```bash
npm install -g @pinepaper.studio/mcp-server puppeteer-core
```

Or put `npx -y -p puppeteer-core -p @pinepaper.studio/mcp-server` in front of any command below.

| Command | What it does |
|---|---|
| `pinepaper-mcp doctor --launch` | Checks Node, the browser, the Studio and the export folder, starts the browser, and says what to fix |
| `pinepaper-mcp browser verify` | Starts the browser and says whether video and 3D will work |
| `pinepaper-mcp setup cursor` | Prints the settings for your client: `claude-desktop`, `claude-code`, `cursor`, `vscode`, `codex` |
| `pinepaper-mcp call pinepaper_draw '{"width":1280,"height":720,"duration":5,"output":"film.mp4"}'` | Films `scene.js` from the export folder. `call` runs any tool by its name |
| `pinepaper-mcp tools search chart` | Finds tools; `tools show <name>` prints what one takes |
| `pinepaper-mcp docs --list` | Lists the built-in guides; `docs <name>` prints one (e.g. `docs brand-kit`) |
| `pinepaper-mcp init my-video` | Starts a project from a template |
| `pinepaper-mcp preview film.mp4` | Opens a drawn film or picture in the [local editor](#change-it-by-hand) |
| `pinepaper-mcp preview my-video --watch` | Opens it in a window that follows your changes |
| `pinepaper-mcp check my-video` | Looks for mistakes before you render |
| `pinepaper-mcp render my-video -f mp4 -o final.mp4` | Makes the MP4, WebM, GIF, SVG, PNG or PDF |

Add `--json` for output a script can read, and `--help` for every option. The rest, such as `snapshot`, `benchmark` and `browser daemon`, is in the [command reference](docs/REFERENCE.md#cli-commands).

## First prompts

Say it the way you would to a person. A length, a size and the exact words to show are worth giving.

| You want | Try |
|---|---|
| A social post | "Make a 5 second vertical video for Instagram: Early Bird Bakery, fresh bread from 6 am." |
| A product in 3D | "Make a 5 second 3D film of a pair of headphones turning slowly under studio light." |
| A coloring sheet | "Make a printable coloring page of a friendly dinosaur for my 4 year old. Letter size, PDF." |
| Numbers | "Make an animated chart of weekly orders: 42, 58, 51, 77, 96. Highlight Friday." |
| Your own brand | "Read our brand from https://example.com and save it as `pinepaper.kit.md`, then make a 5 second launch video in our style." |
| Your own picture | "Turn `photo.png` into a calm 5 second promo with the name Fernway." Put the picture in the export folder, `~/Downloads/PinePaper`, or [allow local files](docs/REFERENCE.md#install-options). |
| Another version | "Make that film again in German, with a dark green background." |
| Something to edit | "Using PinePaper, make an editable scene of our logo and export it as an animated SVG." |

Finished files are saved in `~/Downloads/PinePaper`.

### A drawing, or something to edit

**A drawing is the default.** The assistant writes one drawing and gets a film, a picture or a page back. The drawing is kept beside it, for example as `output.mp4.draw.js`, so words and colours can be changed later without drawing it again, by your assistant or [by hand](#change-it-by-hand). A picture or page can also be turned into an editable scene afterwards: ask for it, or press Make editable in the editor.

**An editable scene** is made of separate items you can move, restyle, link together and open in PinePaper Studio. Name PinePaper and say what you want, for example editable vector graphics, an animated SVG, a Lottie file, a diagram, a flowchart or a map, and the assistant loads those tools. The server exposes **189 tools** in all, and only the ones a task needs are loaded. To start every session there, set `PINEPAPER_TOOLKIT=minimal`.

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
npx -y -p puppeteer-core -p @pinepaper.studio/mcp-server pinepaper-mcp doctor --launch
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

They are separate products and not identical: a request can come out differently on each. Your assistant won't move your work to Cloud by itself. If your computer can't do something Cloud may help with, it tells you, and you choose.

### When to use PinePaper Cloud

You need a computer, a browser and an AI assistant to make films locally. When one of those is missing, or the computer isn't strong enough, Cloud does that part for you.

| Use Cloud when | What it gives you |
|---|---|
| You are on a phone or tablet, or can't install software at work | It runs in the browser. There is nothing to install |
| You have no AI assistant of your own | A chat on the site, with the AI models included |
| `doctor --launch` finds something you can't fix, or a film would take too long here | Films are rendered on PinePaper's servers, so your computer stays free |
| You would rather start from something finished | [Hundreds of templates](https://cloud.pinepaper.studio/templates?utm_source=github&utm_medium=readme&utm_campaign=when_cloud): change the words, colours, photo and music |
| Your own software has to make the films | A [render API](https://cloud.pinepaper.studio/docs?utm_source=github&utm_medium=readme&utm_campaign=when_cloud) with keys and price estimates |

**Not sure?** Run `doctor --launch` first. If it says everything is ready, stay local: it is free. If not, Cloud is the other way to get your film.

**What it costs:** you add credits and pay for what you use, with no subscription. You see the price before each render, and a failed render costs nothing. **Cloud is in beta and new accounts [join a waitlist](https://cloud.pinepaper.studio/waitlist?utm_source=github&utm_medium=readme&utm_campaign=when_cloud)**; the [gallery](https://cloud.pinepaper.studio/gallery?utm_source=github&utm_medium=readme&utm_campaign=when_cloud) and templates are open to everyone.

## What it costs

PinePaper itself costs nothing to use locally. Your AI assistant uses its own tokens, as it does for any task, under whatever plan you have with its provider. The examples above took between 1,089 and 7,496 output tokens each.

## Safety

**What it connects to:** npm for the package, `pinepaper.studio` for the page that makes the film in your browser, and Google Fonts when a drawing names a font. Nothing else is needed. The page's address says which PinePaper version and which kind of app opened it, so that runs can be counted; it says nothing about you or what you make, and `PINEPAPER_RUN_COUNT=off` stops it. [The full list](docs/AGENT_INSTALL.md#which-addresses-it-contacts) says what each address is for and what you can refuse.

Drawings your assistant writes run in a sealed part of the browser, with no network, no files and no access to the Studio page. Two wider abilities are off until you turn them on yourself: running other JavaScript the assistant writes (`PINEPAPER_ALLOW_CODE=1`) and reading files from your disk (`PINEPAPER_ALLOW_LOCAL_FILES=1`). An assistant can't turn them on. Some security scanners flag this package because it runs generated code; [what it runs, and where](docs/REFERENCE.md#security-yes-it-executes-code) is written down. Report a vulnerability as [SECURITY.md](SECURITY.md) describes.

FFmpeg is optional. The MCP server does not include it, and PinePaper does not
provide an FFmpeg build. [When you might want your own](docs/REFERENCE.md#ffmpeg-is-yours-to-install).

## If something goes wrong

- **"Browser could not start", or nothing is made:** run the `doctor --launch` command above. It names what is missing.
- **"Connection closed" as soon as it starts:** run the install command from a folder other than a copy of this repository. Inside it, `npx` looks for the package in that folder.
- **Text in the wrong font:** the reply names any font it couldn't find. Ask for another one.
- **Anything else:** [open an issue](https://github.com/pinepaper/mcp-server/issues) with your request and the reply, or write to support@pinepaper.studio.

## More

- **[Reference](docs/REFERENCE.md):** every tool, setting and command, and how to use it from the command line
- **[Changelog](CHANGELOG.md):** what changed in each release
- **[Workflow guide](docs/WORKFLOW_GUIDE.md):** patterns for editable scenes
- **[PinePaper Studio](https://pinepaper.studio/?utm_source=github&utm_medium=readme&utm_campaign=more):** the free editor in your browser, to draw by hand or open an editable scene. No account
- **[PinePaper docs](https://pinepaper.studio/docs?utm_source=github&utm_medium=readme&utm_campaign=more)** and the [Studio API](https://pinepaper.studio/api/)
- **[Claude plugin and skills](https://github.com/pinepaper/pinepaper-claude-marketplace)**
- **[Contributing](CONTRIBUTING.md)**

## Support PinePaper

PinePaper started as a solo-developer hobby project built on experimentation, and this local MCP server stays free, MIT-licensed, and watermark-free. If it helped you make something you're proud of, an optional credit (`Made with PinePaper` / [pinepaper.studio](https://pinepaper.studio/?utm_source=github&utm_medium=readme&utm_campaign=support)), a [GitHub star](https://github.com/pinepaper/mcp-server), or trying [PinePaper Cloud](https://cloud.pinepaper.studio/?utm_source=github&utm_medium=readme&utm_campaign=support) means a lot.

## License

MIT. See [LICENSE](LICENSE).
