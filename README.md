# PinePaper MCP Server

> Create animated vector graphics with AI using the Model Context Protocol

[![npm version](https://badge.fury.io/js/%40pinepaper.studio%2Fmcp-server.svg)](https://www.npmjs.com/package/@pinepaper.studio/mcp-server)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](https://opensource.org/licenses/MIT)

**English** · [简体中文](README.zh-CN.md) · [日本語](README.ja.md) · [한국어](README.ko.md) · [Español](README.es.md) · [Português (BR)](README.pt-BR.md) · [Français](README.fr.md) · [Deutsch](README.de.md) · [हिन्दी](README.hi.md)

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="assets/brand/pinepaper-lockup-horizontal-white.svg">
    <img src="assets/brand/pinepaper-lockup-horizontal.svg" alt="PinePaper" width="360">
  </picture>
  <br>
  <img src="assets/edit-whenever.svg" alt="Generate once. Edit whenever. — animated PinePaper poster: the headline assembles from scatter, a color wave runs through every letter, and 'generate twice / thrice' get struck out before 'once' is highlighted" width="720">
</p>

<p align="center">
  <b>The animation engine agents can drive.</b><br>
  This poster is one 16&nbsp;KB SVG — 100+ animations, no scripts. View source on it.<br><br>
  <a href="https://pinepaper.studio/?utm_source=github&utm_medium=readme&utm_campaign=launch_pinned&utm_content=hero">Try PinePaper Studio</a> ·
  <a href="https://pinepaper.studio/docs?utm_source=github&utm_medium=readme&utm_campaign=launch_pinned&utm_content=docs">Docs</a> ·
  <a href="https://www.npmjs.com/package/@pinepaper.studio/mcp-server">npm</a>
</p>

*Everything above and below moves — these are animated SVGs exported straight from PinePaper tool calls, no video files, no GIFs. Open this README on GitHub and watch.*

## Overview

PinePaper MCP Server enables AI assistants to create and animate graphics in [PinePaper Studio](https://pinepaper.studio) via the Model Context Protocol (MCP). Works with any AI that supports MCP tool calling (Claude, GPT, Gemini, local models, etc.).

The server exposes **183 tools** across drawing, animation, diagrams, maps, typography, physics, image editing, data visualization, and export. Using natural language, you can:

- Create geometric shapes, text collages, diagrams, and data charts
- Apply 37+ character-level text effects and 28+ vertex deformation presets
- Wire behavioral relationships between objects (orbit, follow, point-at, mirror, parallax, morph)
- Animate with keyframes, timeline sequencing, and physics simulations
- Build interactive widgets with click/hover/drag event bindings
- Export to SVG, self-contained interactive HTML, MP4, and animated formats

## Running it: local or hosted

**Local is free, private, and works offline with PinePaper Desktop.** Every local animation, vector, typography, relation, and video/SVG export tool works free of charge with no PinePaper account and no credits. The cloud-only tools (the AI media tools `pinepaper_generate`, `pinepaper_generate_estimate` and `pinepaper_generate_status`, and `pinepaper_report_bug`) are hidden from the default tool list unless you configure `PINEPAPER_API_KEY`.

By default, a session starts on the slim `minimal` toolkit (a compact subset of ~20 core batch, canvas, browser, and export commands) — or set `PINEPAPER_TOOLKIT=lane` (8 commands) — to keep your prompt compact, loading domain groups on demand via `pinepaper_set_toolkit`.

How local Studio discovery works when connecting a browser:
1. **Explicit URL**: `PINEPAPER_STUDIO_URL` (if set)
2. **Local build folder**: `PINEPAPER_STUDIO_DIR=/path/to/built/studio` (starts an ephemeral `127.0.0.1` server)
3. **PinePaper Desktop (offline app)**: auto-discovers the running Desktop app's token-authenticated loopback server (`~/.pinepaper/desktop-studio.json`)
4. **Hosted fallback**: `https://pinepaper.studio` (blocked automatically if `PINEPAPER_OFFLINE=1` is set)

What it needs locally:

| | |
|---|---|
| Node | 22.13 or newer (any supported Node release: 22, 24 or 26) |
| Browser | Uses your existing **Chrome, Chromium, Brave, or Edge** via `puppeteer-core` (**0 MB browser download**); or use full `puppeteer` in headless containers without Chrome |
| Memory | a browser process plus the Studio canvas, so budget ~1 GB while a job runs |

That is fine on a laptop and awkward on a small VPS, a locked-down work machine,
or a container you would rather keep thin.

**[cloud.pinepaper.studio](https://cloud.pinepaper.studio) runs the same server
for you** — same tools, same version, over HTTP with no install and no browser
on your machine. It exists for three cases: you have no MCP client, you cannot
install one, or your machine cannot spare the browser.

Hosting costs money, so the hosted option is paid — it runs on credits (optional `PINEPAPER_API_KEY`). See
[cloud.pinepaper.studio](https://cloud.pinepaper.studio) for current pricing. Run it
locally if you can, but it is not identical, and the differences run both ways.

The hosted service runs a tested set of LLMs, repairs generated code before it
reaches the canvas — which a local server structurally cannot do for itself —
and **encodes video server-side**, in an ffmpeg container that owns the job
durably. Locally, an export runs in your own browser: it needs Chrome and
Puppeteer, it is bounded by your machine, and a long render occupies that
browser for its duration.

What the local server has instead is the whole tool surface. Tools that need
the editor's UI — selection, drag-and-drop, mode toggles — work here against a
visible browser and are excluded from headless operation. Which model to trust is a
question you can answer yourself rather than take on trust: a benchmark runs one
prompt across several models and puts the results side by side, any run
shareable. It is in invite-only beta.

### FFmpeg is yours to install

The MCP server does not include, download or install FFmpeg, and PinePaper does not
provide an FFmpeg build. If you want it, install it yourself from
[ffmpeg.org](https://ffmpeg.org/download.html) or your package manager. Your copy comes
under FFmpeg's own licence and the licences of whatever codecs your build includes, and
following those terms is up to you.

The server runs your FFmpeg only if you allow it. Start it with
`PINEPAPER_ALLOW_FFMPEG=1` in its `env` and it may start the `ffmpeg` and `ffprobe` found
on your `PATH`, and no other program. Without the switch it starts no process at all,
and an export that needed FFmpeg tells you so, with these two steps: install FFmpeg, then
set the switch. An agent cannot set it from a tool call.

Most exports don't need it: MP4, WebM and the other formats are made in your browser.
You need your own FFmpeg for these:

- **An MP4 that repeats byte for byte, on a machine where the browser's encoder won't.**
  The export warns with `determinism_not_pinned` when that happens. Export the frames with
  `pinepaper_interchange` (`export_png_sequence`, passing `duration` and `fps`), unzip
  them, and encode:

  ```bash
  ffmpeg -framerate 30 -i frame_%05d.png -c:v libx264 -pix_fmt yuv420p -crf 18 -threads 1 out.mp4
  ```

  Match `-framerate` to the `fps` you exported, and use a build that includes `libx264`.
  Keep `-threads 1`, because x264 can vary between runs when it uses several threads
  under a bitrate cap. The file repeats when the browser build, the FFmpeg build and the
  settings stay the same, but a different browser build can produce different frames. The
  frames carry no audio, so add any sound in FFmpeg.
- **Formats browsers can't encode,** such as ProRes and HAP, from the same frames.
- **An MP4 with an AAC soundtrack on Linux.** Chromium on Linux has no AAC encoder, so a
  sounded MP4 comes out with Opus audio, which WhatsApp and several social platforms
  reject. With the switch on, the server re-encodes the soundtrack to AAC and copies the
  video unchanged. This covers `audioCodec: 'aac'` and the social platform presets.
- **Joining a `perScene` or `parallel` export, holding a hard bitrate cap
  (`enforceBitrate`), and checking a saved video.** Without FFmpeg a `perScene` or
  `parallel` export runs whole, the cap is not applied and the check is skipped; each
  result says so.

The Claude Desktop extension does the same with the `ffmpeg` and `ffprobe` on your `PATH`
and needs no switch. It bundles a small script that starts them, not the programs
themselves.

### Quick start

**Claude Desktop:** download
[pinepaper-mcp-server.mcpb](https://github.com/pinepaper/mcp-server/releases/latest/download/pinepaper-mcp-server.mcpb)
and open it. Desktop installs the server, with no config file to edit. It
drives your installed Google Chrome; its settings choose another Chromium-based
browser, the export folder and the tool list. Each
[release](https://github.com/pinepaper/mcp-server/releases) lists the file's
SHA-256.

For other MCP clients: this package does not bundle Puppeteer, so a plain
`npx @pinepaper.studio/mcp-server` without a browser driver runs in code mode (returns JavaScript instead of executing it). To drive your **existing** Chrome, Chromium, Brave, or Edge with **0 MB browser download**, pair it with `puppeteer-core`:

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

Or install globally once (`npm i -g @pinepaper.studio/mcp-server puppeteer-core`) and use `"command": "pinepaper-mcp"`. If the machine has no Chrome-family browser installed, swap `puppeteer-core` for `puppeteer` to fetch Chromium automatically.

> **Security switches: off by default.** Two capabilities are a security
> boundary and stay off until you, the person running the server, turn them on.
> An agent cannot turn them on from a tool call.
>
> | Switch | Turns on |
> |---|---|
> | `PINEPAPER_ALLOW_CODE=1` | Running JavaScript the agent writes: `pinepaper_execute_custom_code`, `pinepaper_p5_draw`, `pinepaper_render_hook` (register), `pinepaper_register_custom_relation`, and the custom relations saved in a scene file (`pinepaper_import_scene` `registerCustomRelations`). |
> | `PINEPAPER_ALLOW_LOCAL_FILES=1` | Importing images, audio, video and scenes from your disk (the working folder and `PINEPAPER_ASSET_DIRS`). URLs and the export folder always work. |
> | `PINEPAPER_ALLOW_FFMPEG=1` | Running the `ffmpeg` and `ffprobe` you installed yourself, for an AAC soundtrack on Linux and the other features under [FFmpeg is yours to install](#ffmpeg-is-yours-to-install). PinePaper provides no FFmpeg. |
>
> With a switch off, those calls are refused with the switch named, and
> everything else works. Turn one on only if you trust what your agent reads,
> since a web page or a scene file can steer what it writes. In the Claude
> Desktop extension they are the "Allow custom code" and "Allow local files"
> settings. In a config file, add them to the server's `env`:
>
> ```json
> "env": { "PINEPAPER_ALLOW_CODE": "1", "PINEPAPER_ALLOW_LOCAL_FILES": "1" }
> ```

For code-only use (no Chrome, no browser driver), use
`"args": ["-y", "@pinepaper.studio/mcp-server"]` and set
`"env": { "PINEPAPER_EXECUTION_MODE": "code" }`. To require strictly local execution via PinePaper Desktop (`~/.pinepaper/desktop-studio.json`) or `PINEPAPER_STUDIO_DIR` with zero hosted fallback, set `"PINEPAPER_OFFLINE": "1"`. A global install works cleanly too:
`npm i -g @pinepaper.studio/mcp-server puppeteer-core`, then `"command": "pinepaper-mcp"`.

## CLI Commands

In addition to running as an MCP server (default with no subcommand), `pinepaper-mcp` provides a full CLI workflow for diagnostics, browsing docs and tool schemas, scaffolding scenes, validating, previewing, rendering videos, and benchmarking. Every command supports `--json` (with a versioned `_meta` envelope) for scripting and AI coding agents:

```bash
# With a global install (`npm i -g @pinepaper.studio/mcp-server puppeteer-core`):
pinepaper-mcp doctor
pinepaper-mcp init my-video --template solar-system
pinepaper-mcp check ./my-video
pinepaper-mcp preview ./my-video --watch
pinepaper-mcp snapshot ./my-video --times 0,1,2 --sheet
pinepaper-mcp render ./my-video -f mp4 -o final.mp4
pinepaper-mcp benchmark --preset wave --runs 2

# Without installing globally (`npx`):
npx -y @pinepaper.studio/mcp-server doctor
npx -y -p puppeteer-core -p @pinepaper.studio/mcp-server pinepaper-mcp render ./my-video -f mp4
```

| Workflow | Command(s) | Description |
|---|---|---|
| **Setup & Diagnostics** | `doctor`, `info`, `browser`, `setup` | Check Node/Puppeteer/Chrome/Studio health (`doctor`), print active config (`info`), verify headless WebCodecs/WebGL (`browser verify`), and print client config snippets (`setup claude-code`). |
| **Docs & Discovery** | `docs`, `tools` | Read built-in guides and workflow examples (`docs getting-started`, `docs relations`), or search and inspect schemas across every MCP tool (`tools search morph`, `tools show pinepaper_agent_export`). |
| **Authoring & Preview** | `init`, `preview` | Scaffold `pinepaper.json` + `scene.batch.json` starters (`init`), or open a live visible Studio window with `--watch` hot-reload (`preview`). |
| **Quality & Rendering** | `check` (`validate`, `lint`), `snapshot` (`frames`), `render`, `benchmark`, `call` | Validate schemas and relation graphs (`check`), capture deterministic PNG keyframes/contact sheets (`snapshot`), export MP4/WebM/GIF/APNG/SVG/PNG/PDF/HTML (`render`), profile throughput/determinism (`benchmark`), or invoke any MCP tool directly (`call`). |
| **MCP Server** | `serve` (default), `help` | Start the stdio MCP server (`serve`, or omit subcommand) or show help for any command (`help <command>`). |

Run `pinepaper-mcp help <command>` or `pinepaper-mcp <command> --help` to see all flags for any subcommand.

### Agent Skills & Coding Agents

Use PinePaper directly inside Claude Code, Claude Desktop, Cursor, Codex, or VS Code:

```bash
# Install the official Claude Code plugin & Design Knowledge Graph skills:
/plugin marketplace add pinepaper/pinepaper-claude-marketplace
/plugin install pinepaper

# Print tailored MCP configs for your editor or CLI agent:
npx -y @pinepaper.studio/mcp-server setup claude-code
npx -y @pinepaper.studio/mcp-server setup cursor
npx -y @pinepaper.studio/mcp-server setup codex
```

Studio also publishes an Agent Skills discovery manifest at `https://pinepaper.studio/.well-known/agent-skills/index.json` covering the Console API, `pp:` Design Knowledge Graph, Diagrams, DataViz, Maps, Rigging, Fonts, and SVG paths.

## Made with tool calls

<p align="center"><img src="assets/hero.svg" width="720" alt="Animated vector graphics, made by tool calls — a tool call on the left runs and becomes a curve drawing itself on the right, composed with PinePaper Studio"></p>

Every graphic below is an animated SVG produced through this server's tool surface — the arguments shown with each result are what an AI agent passes to the named tool. They aren't shell commands; **[Run these yourself](#run-these-yourself)** below shows the three ways to execute them.

<!-- Stacked (image then code) rather than a two-column table so the SVGs render on
     mobile — GitHub keeps HTML tables two-column on narrow screens, which squeezes
     the image column to nothing. -->

<p align="center"><img src="assets/poster-sunburst.svg" width="360" alt="The graph is the animation — canvas view above, typed-edge graph below"></p>

```js
// The scene IS a graph: two items, two declared edges —
// the canvas view and the graph view are the same data.
{ "sourceId": "$dot",
  "relationType": "moves_along_path",
  "relationOptions": { "path": "$p1",   // an ellipse path
    "duration": 6, "easing": "easeInOut", "loop": true } }
{ "itemId": "$square", "animationType": "rotate",
  "options": { "speed": 0.18 } }
```

<p align="center"><img src="assets/easing-splashes.svg" width="420" alt="Five easing curves compared on vertical rails"></p>

```js
// Five rails, five named easings, one loop — each dot is
// a moves_along_path down its rail with a different easing
for (const easing of ['linear', 'easeIn', 'easeOut',
                      'easeInOut', 'pingpong']) {
  add_relation($dot, 'moves_along_path', {
    equation: { kind: 'parametric', xExpr: '0', yExpr: 't',
                min: -1, max: 1, scale: 58 },
    duration: 2.6, easing, loop: true });
}
```

<p align="center"><img src="assets/equation-path.svg" width="420" alt="A dot tracing the rose curve r = cos(2θ)"></p>

```js
// The engine solves the curve; the exporter bakes the
// motion to native SVG keyframes. pinepaper_add_relation:
{ "sourceId": "$dot", "relationType": "moves_along_path",
  "relationOptions": { "equation": {
    "kind": "parametric",
    "xExpr": "cos(2*t)*cos(t)",
    "yExpr": "cos(2*t)*sin(t)",
    "scale": 108, "cx": 280, "cy": 118 },
    "duration": 8, "loop": true } }
```

<p align="center"><img src="assets/live-badge.svg" width="300" alt="LIVE status chip with blinking green dot"></p>

```js
// Status chip: pale panel, slate bar, green dot blinking
{ "itemType": "rectangle", "properties": { "width": 264,
  "height": 72, "fillColor": "#e8eff5" } }
{ "itemType": "circle", "properties": { "radius": 9,
  "fillColor": "#2e9b4e" } }
{ "itemId": "$1", "animationType": "fade",
  "options": { "speed": 1.0 } }   // only the dot blinks
```

All five showcase files (including the banner) live in [`assets/`](assets/) — tiny (4–11 KB), dependency-free, loop forever, and render anywhere SVG renders: GitHub READMEs, docs sites, dashboards, emails that allow SVG. They follow one editorial design system (serif mastheads, hairline rules, slate ink on paper white, framed canvas stages, typed-edge graph diagrams) supplied to the agent as context — share a design guideline with your agent and the tool calls come out on-system.

### Try it interactive

GitHub can't run scripts inside a README, so the interactive demos live in the editor — one click, no install. Each is a shipped template where the **relation graph** does all the state handling (tabs, accordions, menus — no event-handler code):

- [Tabs from relations](https://pinepaper.studio/editor.html?template=tabs-from-relations) — `on_click_fire` + `exclusive_group` + `on_enter_set_visibility`
- [Accordion from relations](https://pinepaper.studio/editor.html?template=accordion-from-relations) — disclosure pairs via `on_event_toggle`
- [Solar system, 4-in-1 tabs](https://pinepaper.studio/editor.html?template=solar-system-tabs) — the state machine driving four scenes
- [Menubar from relations](https://pinepaper.studio/editor.html?template=menubar-from-relations) — WAI-ARIA menubar semantics from the same graph

The same graph drives visuals, keyboard access, and screen-reader roles (WCAG 2.1 AA) — see `pinepaper://docs/relations` from your MCP client.

## Run these yourself

The snippets above are MCP tool-call arguments — they execute when an AI agent invokes the tool. Three ways to make that happen:

**1 · Ask your agent (any MCP client).** With this server [configured](#quick-start), paste a prompt like:

> Create a blue circle and make it ride a diamond-shaped path with easeInOut, looping. Add an orange rotating square beside it. Then export the scene as animated SVG.

Your agent picks the tools (`pinepaper_create_item`, `pinepaper_add_relation`, `pinepaper_export_svg`) and runs them.

**2 · Hand your agent a complete batch.** This is a full, valid `pinepaper_agent_batch_execute` argument — an agent (or an MCP inspector) can execute it verbatim; `$0`/`$1` reference the created items in order:

```json
{
  "operations": [
    { "type": "create", "itemType": "circle",
      "properties": { "x": 300, "y": 260, "radius": 10, "fillColor": "#2e5e8f" } },
    { "type": "relation", "relationType": "moves_along_path", "sourceId": "$0",
      "relationOptions": { "path": [ { "x": 180, "y": 260 }, { "x": 300, "y": 180 },
                                     { "x": 420, "y": 260 }, { "x": 300, "y": 340 } ],
                           "duration": 6, "easing": "easeInOut", "loop": true } },
    { "type": "create", "itemType": "rectangle",
      "properties": { "x": 520, "y": 260, "width": 60, "height": 60, "fillColor": "#f0a030" } },
    { "type": "animate", "itemId": "$1", "animationType": "rotate" }
  ]
}
```

**3 · No MCP, no agent — just a browser.** Open [pinepaper.studio/editor](https://pinepaper.studio/editor.html), open the browser console, and paste (verified working as-is):

```js
const app = window.PinePaper;
const dot = app.create('circle', { x: 300, y: 260, radius: 10, fillColor: '#2e5e8f' });
app.addRelation(dot.data.id, null, 'moves_along_path', {
  path: [ {x:180,y:260}, {x:300,y:180}, {x:420,y:260}, {x:300,y:340} ],
  duration: 6, easing: 'easeInOut', loop: true,
});
const sq = app.create('rectangle', { x: 520, y: 260, width: 60, height: 60, fillColor: '#f0a030' });
app.animate(sq, { animationType: 'rotate' });
```

The same code an agent generates is the code you can paste — the canvas is yours either way, undo included.

## Security: yes, it executes code

**Supply-chain scanners flag this package, and they are not wrong about the mechanism.** Socket and tools like it mark it as malware-adjacent because it evaluates JavaScript at runtime. The detection is correct about the capability and wrong about the intent, so here is exactly what happens.

**Every tool emits JavaScript — that is the architecture, not an exception.** A tool call is compiled into a snippet written against the PinePaper and Paper.js APIs; the snippet is the product. `pinepaper_execute_custom_code` is simply the case where the *agent* writes the snippet instead of the server generating it, which is what lets a model draw something no other tool has a name for. Removing execution would not harden this package, it would delete it.

**Code the agent writes is off unless you turn it on.** The tools that run JavaScript the agent wrote (`pinepaper_execute_custom_code`, `pinepaper_p5_draw`, `pinepaper_render_hook` register, `pinepaper_register_custom_relation`, and `pinepaper_import_scene`'s `registerCustomRelations`) refuse, naming the switch, unless the server is started with `PINEPAPER_ALLOW_CODE=1`. Reading files from your disk for an import (images, audio, video, scenes) needs `PINEPAPER_ALLOW_LOCAL_FILES=1`; files in the export folder, the server's own results, are always readable. In the Claude Desktop extension both are settings, off by default. An agent takes instructions from whatever it reads, a web page or a scene file included, so whether that text may become code is the decision of whoever starts the server.

**Where the code runs.** In a browser page on your own machine, against your own canvas. It does not run in the server process, and nothing is sent anywhere else to be executed.

**Two modes, and one of them never executes anything:**

| Mode | What happens |
|---|---|
| `code` (`PINEPAPER_EXECUTION_MODE=code`) | The tool returns the JavaScript and stops. Nothing runs. You read it and paste it if you want it. |
| `puppeteer` (default) | The server launches Chrome and runs the snippet in the page via `page.evaluate()`. |

If you do not want an agent executing anything, `code` mode is a first-class path, not a degraded one — the same snippet, handed to you instead of run.

**What guards execution.** On current engine builds the snippet goes through `app.runGenerated(code, { source: 'agent' })` — a governor with seeded determinism, loop and item budgets, and a machine-readable report — rather than a bare `eval`. Older engine builds fall back to `eval`.

**Found a vulnerability?** Report it privately, as [SECURITY.md](SECURITY.md) describes, not in a public issue.

**What to weigh before running it.**

- Code an agent writes runs with whatever that browser page has. Give this server the same trust you would give anything else you let write and run code on your machine — which is the trust you already extend to an MCP client with tool access.
- Puppeteer mode launches Chrome with `--no-sandbox` and `--disable-setuid-sandbox`. That is routine for headless automation and it does weaken Chrome's own process sandbox. If that matters where you are running it, use `code` mode or put the server in a container.
- Puppeteer itself is not a dependency at all (it was an optional peer until 1.6.25), kept out of the tree precisely because a headless browser plus an install script is what scanners flag hardest. Install it only if you want the executing mode. The server loads it only from where its own dependencies would be found (the same `npx` call, a global install, a project install) or from a folder you name in `PINEPAPER_PUPPETEER_FROM`; never from the folder it happens to be started in. puppeteer 22 or newer is required.
- The server starts no process unless you set `PINEPAPER_ALLOW_FFMPEG=1`, or you answer yes to its own permission prompt (a client that supports form elicitation is asked once per session, only when an export step that needs FFmpeg is about to run and an `ffmpeg` is on your `PATH`; the box starts unticked; with no `ffmpeg` installed nobody is asked and the reply says so; a client that cannot be asked, or an answer of no, keeps it off, and `PINEPAPER_ALLOW_FFMPEG=0` forbids it without asking; no tool argument can allow it). To see whether `ffmpeg` is installed the server looks in the `PATH` folders; it runs nothing to find out. Only `ffmpeg` and `ffprobe`, the copies you installed, found on `PATH`. One file of the package can start a process (`utils/ffmpeg-runner.js`); it is loaded only with the switch on, allows those two program names alone, and calls them with `execFile` (no shell, argument lists the server writes, absolute paths). Five export features use them: checking a saved video against what the studio encoded, joining the cached segments of a `perScene` export, joining `parallel` segments, re-encoding an MP4's Opus soundtrack to AAC (the browser on Linux has no AAC encoder; the video is copied), and, only when asked with `enforceBitrate: true`, re-encoding an MP4 that came out over its `bitrate`. With the switch off, the check is skipped and said so, a `perScene` or `parallel` export runs whole, and an Opus MP4 is kept and named, or refused where AAC was required. The Claude Desktop extension runs the same two programs through a runner it bundles.
- Scenes saved by `projectId` (`pinepaper_export_scene { projectId }`) go to `PINEPAPER_SCENE_DIR`. With it unset they would go to `~/.pinepaper/scenes` in your home folder, so the first such save in a session asks you first, naming the full folder, with the box unticked. Yes lasts until the server stops. No, a client that cannot ask, or no answer writes nothing, and the reply says that setting `PINEPAPER_SCENE_DIR` allows saving without a prompt. With `PINEPAPER_SCENE_DIR` set nothing is asked. Reading a saved project, listing them, and the restore on `pinepaper_browser_connect` never ask. A `projectId` is used as the file name, so it must be 1 to 96 characters of letters, digits, `.`, `_` and `-` (not starting or ending with `.` or `-`); any other id is refused, never rewritten. On a disk that does not tell upper and lower case apart (macOS and Windows by default), `Hero` and `hero` would be one file, so a save under an id that differs only in case from a saved project is refused and names that project. So two ids cannot land on one file.
- The server itself fetches the images, SVGs and media a tool call names by URL, and reads local files named by path. URLs that resolve to loopback, private, link-local or reserved addresses are refused, redirects included, and so are cloud metadata addresses. Local files are read only with `PINEPAPER_ALLOW_LOCAL_FILES=1`, and then only from the working directory, the export folder, and folders listed in `PINEPAPER_ASSET_DIRS` (the export folder is readable without the switch). `PINEPAPER_ALLOW_PRIVATE_NETWORK=1` allows local and LAN hosts. Metadata addresses stay refused even with it set.

## What's new in 1.7.3

### Added & Changed

- **Offline PinePaper Desktop auto-discovery (`PINEPAPER_OFFLINE=1` & `PINEPAPER_STUDIO_DIR`):** Connects automatically to the running PinePaper Desktop app's token-authenticated loopback server (`~/.pinepaper/desktop-studio.json`), supports `PINEPAPER_STUDIO_DIR` local build directories, and fails explicitly on `PINEPAPER_OFFLINE=1` rather than falling back online.
- **Slim default tool surface (`minimal`):** Starts on the `minimal` toolkit instead of `core`, cutting the default tool list from the whole `core` list to a short one while loading `core` and domain groups on demand via `pinepaper_set_toolkit`. If you want the list you had up to 1.7.2 (`pinepaper_create_item`, `pinepaper_modify_item`, `pinepaper_animate` and the rest of `core` listed up front), set `PINEPAPER_TOOLKIT=core`; a client that already calls `pinepaper_set_toolkit` with `load` needs no change.
- **Zero-download `puppeteer-core` first:** Reuses your existing Chrome, Chromium, Brave, or Edge via `puppeteer-core` (or `PINEPAPER_CHROME_PATH`) before falling back to full `puppeteer`.
- **Cloud commands gated behind `PINEPAPER_API_KEY`:** Hides `pinepaper_generate`, `pinepaper_generate_estimate`, `pinepaper_generate_status`, and `pinepaper_report_bug` from `tools/list` unless `PINEPAPER_API_KEY` or `PINEPAPER_SHOW_CLOUD_TOOLS=1` is set.
- **Faster MP4 export & hardening:** a `parallel` MP4 without sound is joined in pure JavaScript, with no FFmpeg; and a long malformed timeline position, letter-spacing value, text snippet, custom relation source or scene `projectId` is now read in one pass instead of holding the server for seconds.
- **Background exports, one at a time:** `pinepaper_agent_export { background: true }` answers an `exportId` at once; read it with `pinepaper_export_store` (`status`, `result`, `cancel`). The studio page encodes one export at a time, so while a background export runs (or is still stopping after a cancel), another export, background or not, and `pinepaper_render_batch` are refused at once with the running `exportId` and how to read or stop it; nothing is started. The other way round too: while a foreground export or a `pinepaper_render_batch` is rendering, a background export is refused and nothing is registered, so a cancel can never reach the foreground encode. `cancel` stops only the job it names when that job is running; for any other job it says nothing was stopped. When the client disconnects, or the server is stopped with SIGINT or SIGTERM, a running background export is told to stop (best effort: the browser closes after about a second even if the studio does not answer, and the process never waits more than 5 seconds).
- **Scenes saved by `projectId`:** `pinepaper_export_scene { projectId }` saves a restorable project in `PINEPAPER_SCENE_DIR`, `pinepaper_import_scene { projectId }` restores it, `listProjects: true` lists them, and `PINEPAPER_SCENE_PROJECT` restores one on `pinepaper_browser_connect`. With `PINEPAPER_SCENE_DIR` unset, the first save asks you before writing to `~/.pinepaper/scenes`. The restore on connect makes the same checks as `pinepaper_import_scene` (a project document within 200 MB) and says in the connect reply why it skipped a file, leaving the canvas as it was.
- **Asked before running your FFmpeg:** where the client supports form elicitation, an export that needs FFmpeg asks you (box unticked) instead of failing, once per session, and only when an `ffmpeg` is installed.
- `pinepaper_agent_export` takes `layerCache: false | 'exact' | 'layers'` for mp4 and webm. Leave it out for the studio's default (`'exact'`: a frame is reused only when it is provably identical to one already drawn, so the frames match an export with the cache off). `'layers'` reuses drawn layers and composes them again, which is faster on some scenes; pixels may differ by a few levels where layers overlap. `false` turns the cache off. The option goes to every browser page of a `parallel` export and every scene of a `perScene` export, so all segments use one mode. Studio builds that predate the option ignore it, and the reply's `layerCache.requested` says what was asked, not what the studio did.
- **Idle pause sooner when headless:** with no visible browser, the studio page is paused after 2 s with no tool call (it was 30 s); with a visible browser it stays 30 s. `PINEPAPER_IDLE_PAUSE_SECONDS` still sets it.
- **Parallel export workers in their own browser:** each segment of a `parallel` export renders in its own headless browser process, so the video encoders of two segments no longer contend for one GPU process, and each worker browser is closed (or stopped) when its segment ends. The boundary probe skips the deterministic encoder, a short export that falls back to one page no longer tries to split again, and a requested split asks the studio for windows of at least 45 frames.

### Fixed

- `pinepaper_keyframe_animate` and the batch `keyframe_animate` op take an `easing` beside the keys: the easing of every key that names none. It used to be dropped, and the track drew linear.
- `pinepaper_morph_sequence` takes an `easing` per state, and its camera move takes the easing of the morph it rides (or `camera.easing` for all of them). The camera used to follow `easeInOut` whatever the call said. An easing name the studio does not have is refused.
- A batch relation op with `update: true` finds a relation an item has to itself whichever tool bound it. It used to answer "bind it first" for a relation bound with `pinepaper_add_relation`.
- `pinepaper_agent_export` to `png` or `webp` takes `transparent: true` and keeps the alpha channel. Without it, a page with no background is filled white as before, and the result now warns `alpha_dropped` instead of saying the scene loses nothing. The `jpg` warning no longer points to a format that fills the same way.
- A `bitrate_exceeded` warning says the same thing everywhere in the result. The copy under `fidelity` used to keep advice that does not work.
- `prerollDraw: 'always'` that the studio did not apply is reported as `preroll_draw_not_applied`.
- `pinepaper_look` on a scene explains `images: 0` when it restyled an image through the scene filter (`imagesNote`).
- `pinepaper_import_image` says when the studio stored the image as JPEG (`recompressed`), which it does to a large image with no transparency and which softens fine colour detail.
- An emitter whose particles have nothing to move them (a continuous emitter with no `speed`, or a burst with `speed: 0`) warns that it draws one dot.
- `pinepaper_rigging` `add_pose_keyframe` and `play_pose_sequence` name a posed bone that carries no art, and an id that is not a bone of the skeleton. Both used to answer success and move nothing.
- The emitter and custom mask descriptions state what a keyed emitter's particles do and where a mask's rotation pivots.
- A joined parallel MP4 with a sound track keeps the sound in step at each join.

## What's new in 1.7.2

### Added

- `pinepaper_design_proof` records what a build proved as a node others can query: a `pp:DesignProof` in JSON-LD with a subject, the route taken (`native`, `custom-js`, `relations`, `mixed`), a verdict, the server and studio builds it ran on, what it cost, and edges to the tools it exercised, the claims it verifies or refutes, the findings it exhibits, the proof it supersedes and the pattern it is an instance of. `schema` describes the node, `validate` names every problem, `record` writes one `.jsonld` file per proof under `proofs/` in the export folder, and `list` filters them (`current: true` leaves out superseded proofs). It draws nothing and works in every execution mode. A proof's `@id` is made from the claim (subject, technique, route, verdict, builds, the artifact's hash and the edges), so notes, the date, the cost of a run and file locations do not change which node it is. The subject is part of the id as written, so two authors get the same node only when they word it the same way. The store is local to the machine; the tool does not publish a proof anywhere.
- `pinepaper_get_items` takes `graph: true` and returns the scene as a graph in one call: every item with its keyframe track (`keyframes`), its loop animation (`animation`) and its relations as `edges` with targets and params, plus the declared `patterns` and a `graph` block of counts. Before, reading a track meant exporting the project file, and relations took a call per item.
- Small edits by name in `pinepaper_agent_batch_execute`. A `patch` (or `modify`) whose name has a `*`, such as `"accent-*"`, changes every item named like it in one op and lists the ids it changed. A `patch` with `keyframes` merges those keys into the item's track, so one key's value is replaced by sending that key alone. Changing three items' colour is an 88-byte request, and replacing one key is 96 bytes, with no read-back needed.
- A sounded MP4 with AAC audio on Linux, from the npm package. Chromium on Linux has no AAC encoder, so the soundtrack came out as Opus, which WhatsApp and several social platforms reject, and only the Claude Desktop extension could re-encode it. Now the server does it with your own FFmpeg when you allow it: install FFmpeg, start the server with `PINEPAPER_ALLOW_FFMPEG=1`, and an export with `audioCodec: 'aac'` or a social platform preset delivers H.264 with AAC (video copied, `audioDelivered` in the result). The same switch turns on `perScene` and `parallel` joins, the `enforceBitrate` cap and the ffprobe check of a saved video. PinePaper still does not include, download or install FFmpeg: see [FFmpeg is yours to install](#ffmpeg-is-yours-to-install). With the switch off the server starts no process, as before, and the refusal or note now gives the two steps.
- Items that move, inside `create_many`. An item written `[x, y, vx, vy]` (or `{x, y, vx, vy}`) travels at that velocity for the op's `duration` seconds, and an item can carry its own `keys` or `keyframes` instead; `easing` and `loop` on the op are the defaults. A 150-particle scene that took one `create` and one `keyframe_animate` per particle is about four times smaller to send and draws the same frames. `duration`, `easing` or `loop` with nothing to apply to is refused.
- `pinepaper_import_image` takes `rotation` (degrees), so an image can be placed already turned. It used to be reported as an ignored argument.
- The relation tools accept an item's name where they took an id, as `pinepaper_modify_item` and `pinepaper_keyframe_animate` do: `pinepaper_add_relation` (`sourceId`, `targetId`; the reply gives the ids it resolved to in `resolvedNames`, and a name held by several items is refused with the count; `moves_along_path` and a `presetId` take names too), `pinepaper_remove_relation` and `pinepaper_query_relations`.

### Changed

- The package now installs nothing but itself. zod, which checks tool input, used to be installed as a dependency; its compiled files now ship inside the package under `dist/vendor/zod`, unmodified, with zod's licence and a `VERSION.json` that names the zod version and the sha256 of each file. A tool that lists installed packages will no longer show zod, so read its version from that file.
- Checking a tool call's input no longer generates code in the server process. zod's optional code-generating parser is switched off, so input is checked by its ordinary parser, with the same results.
- `SECURITY.md` covers this release: the `PINEPAPER_ALLOW_FFMPEG` switch and the one file that can start a process, the single file that touches the filesystem, the copy of zod, and what `pinepaper_report_bug` sends.
- Behaviour changes for calls that already exist (each is the intended fix; a call that relied on the old result will see a different one):
  - `pinepaper_choreograph` (CHOREOHEIGHT37): when the studio reports the item's authored height, the default arc and hop sizes are taken from it, so the same call can draw a larger or smaller arc than before.
  - Text with `fit` and a `textAlign` of `center` or `right` (TXTALIGN40): the box's left edge is now the item's `x`, so such text is laid out inside its box instead of centred on `x`. Where the studio's text fitting does not read `boxLeft` the layout is unchanged.
  - The batch `keyframe_animate` op forwards `easingAt` (it was dropped before), so a batch that passed `easingAt: 'departure'` now reads its easings that way.
- `pinepaper_report_bug` scrubs what it sends (keys, tokens, header values, query secrets and your home directory), says what was removed and what was sent, and can be turned off with `PINEPAPER_BUG_REPORTS=off`. A request that carries your API key goes only to the origin it was configured for: `PINEPAPER_CLOUD_URL` must be https (http only for `localhost`, `127.0.0.1` or `[::1]`), the key is never sent to another origin after a redirect, and a redirect to another origin is followed without it (GET) or stopped (anything else). This also holds for `pinepaper_generate`.

- `pinepaper_get_items` always reports an image's `scale` and its drawn `size`, and reports `scale` for any item whose scale is keyed. The field used to be left out at 1, so it vanished from a masked import and from an import whose scale track sat at 1 when read.

- `pinepaper-mcp render` reports the studio build that drew the file, whether the file repeats byte for byte (`bitExact`, for MP4 and WebM), and every warning the export raised. With `--json` these are the `studioBuild`, `liveBuild`, `bitExact` and `warnings` fields; before, the command printed the hash and dropped them.
- `pinepaper_keyframe_animate` and the batch `keyframe_animate` op say two things a track does that the reply left out. `firstKeyWarning`: when the first key is later than time 0 and changes a value the item was created with, the item is drawn with that key's value from the start; the warning names those properties and how to hold the created look. A first key that repeats the created values is not warned about. `reflowWarning`: a wrapped text keeps the line breaks it was made with, so a keyed `fontSize` grows or shrinks the block past its wrap width.
- `pinepaper_execute_generator` and the batch `execute_generator` op refuse a generator the running studio does not have, by name, with the count it does have. The server's list can be newer than the studio in front of it, and such a call used to answer success with nothing drawn.

### Fixed

- `pinepaper_rigging` `play_pose_sequence` reads inline `angles` as degrees, as documented and as `add_pose_keyframe` and `stitch_poses` already did. They were applied as radians, so 10 was drawn as 213 degrees and the size of a swing bore no relation to the number given. A key that names a saved pose is unchanged. The description now gives the key shape: `sequence: [{ t, pose | angles, ease }]`. `list_bones` and `interpolate_poses` now also give angles in degrees (`angleDeg`, `boneAnglesDeg`), the unit a pose takes; they returned radians only, so an angle read from one and written back was 57 times too large.
- `pinepaper_remove_relation` reports an error when there is no relation between the two items, and `removed` with the count when there is. It used to answer success for any pair, including a pair given by name, where it removed nothing. `pinepaper_query_relations` by name returned an empty list; it now reads the item.
- `pinepaper_agent_export` with `broadcast: true` and an explicit `bitrate` now warns `bitrate_below_floor` when the file comes out well under the rate asked for. The warning was raised only for the default broadcast floor, so this case returned no bitrate warning at all.
- `pinepaper_agent_export { parallel: N }` draws the frames a single pass draws, or says it did not split. Two defects, both run against a real studio: the gate read the studio's frame-callback count, which is 1 for any scene with an item, so a plain keyframed scene was refused; and a worker page loads the scene from a project document, which does not carry a custom relation rule or physics bodies (the film came back different, from frame 0, with no error) and cannot load a burst emitter (the export failed). Now the studio is asked for its own plan (`planParallelExport`, when it has one: its windows, its worker cap, a reason for every refusal), and an older studio is judged by the older rule minus the broken count. Before any window renders, the first frame of the timeline and the first frame of the second window are drawn on the original page and on a worker page and their hashes must be equal; if not, the export runs on one page and the reply begins "parallel was not used: boundary probe mismatch at 5.000 s". A window that fails is tried once more on a fresh page; a second failure fails the export and names the window and its frames. The result's `parallel` object says whether it split (`used`), how many workers, the windows, which planner decided, the probe, and, on one page, why. `file.frameDigest` is now the whole film's (it was the first window's). A worker loads the scene from a project document. A studio that writes exact numbers (`app.exportEngine.projectExportIsExact`) round-trips it, and `parallel.framesIdentical` says `expected: exact project round-trip; verified at probed frames 0.000 s and 3.000 s`; an older studio stores five decimals, a frame can then differ from a single pass's by one level on a few pixels, and `framesIdentical` says so. Joining still needs ffmpeg; without it the export runs on one page, as before.
- `motionBlur: { subframes: 1 }` no longer warns `motion_blur_not_applied`. One render per frame is no blur, as documented, so there is nothing to report.

- `pinepaper_camera_animate` checks `delay`, `fov` and `loop` before using them, as `pinepaper_camera` now does. A string in place of one of them was written into the code sent to the studio.
- `pinepaper_export_store` `save` uses its `platform` label only as part of a file name. A label containing a path could place the saved file outside the export folder.
- `pinepaper_camera` (`zoom`, `pan`, `move_to`, `reset`) and `pinepaper_font` (`create_space`, `create_glyph`) now check their arguments before using them. A `duration`, `level`, `amount`, `x`, `y`, `zoom` or `width` that is not a finite number is refused with the argument's name, and a path id containing a quote is reported as written.

## What's new in 1.7.1

### Added

- `pinepaper_video_to_animation` copies a person's movement onto a rigged character. Give it a clip uploaded with `pinepaper_media upload_video` (a URL or a local path), the 33 BlazePose landmarks per frame from another tool, or pre-extracted frames. The studio finds the pose on the device, fits a few pose keys per bone and applies them as one undo step; nothing is uploaded and this package runs no model of its own. By default the motion is faithful to the performance. `style` asks for a drawn one: exaggeration (`caricatureGain`), holds on twos or threes (`stepTiming`), a drawn `medium`, and pinned feet (`lockFootContacts`, also available on its own). A rig that already has pose keys is refused unless `replaceExisting: true`. The rig needs the 16 bones the tool description names; bones it lacks are skipped and listed. When a person is found in fewer than half the frames sampled, the result says so. Needs a studio build from 2026-11-20 or later.

- `pinepaper_agent_export` takes three new video options. Each one says in the reply when it was not used, so a plain export is never mistaken for a faster one.
  - `parallel: N` renders a long or heavy video as up to N segments on separate browser pages and joins them with ffmpeg. It runs in the Claude Desktop extension with ffmpeg on PATH. The npm package starts no external programs, so there the export runs on one page as before and the reply begins with "parallel was not used" and the reason.
    A joined file is not a single-page export, and its reply says so: it has no `bitExact` and no `determinism` block, `file.sha256` and `file.bytes` are the joined file's, and `parallel.bytes` says its bytes depend on the worker count and are not comparable with a single page's or with a run at another worker count. What you can compare across runs and machines is `file.frameDigest` (the same fold over every segment's frame hashes, in order, that a single page applies to its own frames; it is left out if a segment did not return exactly its own frames). `parallel.framesIdentical` says whether the frames are expected to equal a single page's. A 4K export of 480 or more frames with no `parallel` and no `deterministic` given is split automatically, and the reply then says so (`parallel.automatic`). Passing `deterministic: true`, or `parallel: 1`, keeps the single-page export, with its own `bitExact` and byte-identical behaviour where that holds.
  - `boundedEffects: true | 'decompose'` asks the studio for faster rendering of shadows and blend modes, within a small per-channel tolerance. It needs a studio that has the option; on one that does not, the export is the ordinary render and `fidelity.warnings` carries `bounded_effects_not_applied`.
  - `prerollDraw: 'auto' | 'always'` goes with `startTime`. On a studio that can skip painting the frames before `startTime`, `'always'` forces them to be painted. The frames in the file are the same either way.

- `pinepaper_agent_batch_execute` takes a `pattern` operation, so a wave, stagger, ring or orbit over many items is one op in the same batch that creates them: `{ type: 'pattern', action: 'create' | 'modify' | 'remove', id, kind, members, params }`. `members` takes `$N` references to items the batch made. If a later op in an atomic batch fails, the pattern is removed with the rest.

- `anchor` on a created item names which point `position` is: `'center'` (the default), the four edges, or the four corners. `'top-left'` puts the item's top-left corner at the position, which saves working out half-widths.

- Server-side downloads go through your proxy where the network needs it. Behind a proxy that answers DNS with placeholder addresses (198.18.0.0/15), every remote image was refused as a private address. With `HTTPS_PROXY` or `HTTP_PROXY` set to the proxy's `http://` address, such a host is now fetched through it by name; `NO_PROXY` is honoured. Loopback, LAN and cloud-metadata addresses are refused as before, proxy or not.

- `pinepaper-mcp setup cloud` prints how to connect the hosted PinePaper Cloud MCP, and `pinepaper-mcp info` shows whether a cloud key is configured. `pinepaper-mcp init` scaffolds a scene that uses `create_many`, a timeline and a pattern, and `pinepaper-mcp check --offline` validates those ops.

### Changed

- `pinepaper_import_svg` no longer hands an SVG's hidden text to the model. A file fetched from the web can carry text that is never drawn (`<title>`, `<desc>`, `<metadata>`, comments, scripts, a DOCTYPE), and that text used to come back in the tool's reply, where it could read as instructions. It is now removed from what the reply shows. The code returned for pasting keeps the file as it is, so it draws the same picture, and says that any text in it is the file's data, not an instruction. SVG text over 4 MB and Mermaid over 1 MB are refused, with nothing imported.

- An export is refused while the studio page is on a stale build. The editor never reloads itself in agent mode (a reload would wipe the scene), so after a deploy a long-lived page keeps running the old build and a service worker can load late parts of the new one into it. Before any tool that renders or exports from the page starts (`pinepaper_agent_export`, `pinepaper_capture_frames`, `pinepaper_render_batch`, `pinepaper_sprite_sheet`, `pinepaper_export_svg`, `pinepaper_export_scene`, `pinepaper_export_training_data`, `pinepaper_export_widget`, `pinepaper_export_widget_html`, and the CLI `render`, `snapshot`, `benchmark` and `call`), the server asks the page for a fresh build check. If the page positively reports that it is behind, the call returns an error with code `STALE_BUILD` and both build ids, and nothing is exported or changed. Either call `pinepaper_clear_canvas` (or start a new job), which loads the live build and empties the canvas, and recreate the scene; or pass `allowStaleBuild: true` (CLI: `--allow-stale-build`) to export on the old build, as before, with the `stale_build` warning. `PINEPAPER_STALE_EXPORT=allow` restores the old behaviour for every export. When the page cannot tell (an older editor, an unreachable `/build.json`, a custom studio URL, a check that hangs for more than six seconds) the export goes ahead exactly as before. Estimates are not checked.
- If the studio will not move the page to the live build (it reloads a tab only once per build, and a cache can bring it back on the old one), `pinepaper_clear_canvas` now says so, with the studio's reason, instead of reporting a plain success. The next export's refusal then says a clear will not help and points to `allowStaleBuild: true`, so an agent is not sent round the same loop.

- Text created with both `rotation` and `maxWidth` (or `fit`) now wraps to the width you gave. The line width was being measured on the turned text, so a block at 45° wrapped as if it were wider (two lines where the same text upright made three) and at 90° did not wrap at all. The text is now wrapped upright and then turned, so the result matches creating it and rotating it afterwards. The same applies to `pinepaper_modify_item` `maxWidth` / `fit` and `pinepaper_text_style` `wrap` on text that is already rotated.
- Changing the words of a wrapped text keeps the wrap. `pinepaper_modify_item` with `content` on a text that was wrapped with `maxWidth` used to put the new words on one line; they are now wrapped to the same width, and the reply's `textWrap` reports the lines. `maxWidth: null` still unwraps.
- A relation to a stick figure's id (for example `bob` instead of `bob_torso`) is still refused, because the id is the prefix of the figure's parts and not an item, but the refusal now names a part to relate to.
- The `duration` description of `pinepaper_agent_export` now says which moment the last frame shows: frame n is time n / fps, so the last frame is one frame before `duration` and a keyframe at exactly `duration` is not drawn. To end on a pose, key it one frame earlier or export one frame longer.

- A relation option the relation does not read is now refused, with the nearest valid name, instead of being accepted with a warning. `angle` on `orbits`, for example, is refused with "did you mean phaseDegrees". This applies to `pinepaper_add_relation`, to `relation` ops in a batch, and to `pinepaper-mcp check`. Custom relations are not checked this way. An option refused this way is one the relation's code does not read, so on 1.7.0 it was accepted and, as far as the check can tell, ignored.

- `pinepaper_font` `export` and `export_data` now write a file and return its path. Both used to answer success with no font and no data in the reply. The OTF or JSON is saved to the export folder; `download: false` also returns the content in the reply.

- `audioCodec: 'any'` is accepted on every export format. It is the default, but passing it on a WebM or GIF export was refused, and the GIF refusal talked about WebM. Only `'aac'` needs an MP4, and the refusal now names the format you asked for.

- A `relation` op in a batch accepts `targetId: null` for a self-relation, as `pinepaper_add_relation` does.

- `pinepaper_import_image`: `scale` now multiplies the size the image was placed at. With `maxWidth: 200` and `scale: 2`, a 400x200 image used to be drawn at 800x400; it is now 400x200, as the description always said. `pinepaper_get_items` shows an import's `mask`, and `pinepaper_modify_item` with `imageStart` reports what the studio stored.
- `pinepaper_import_image` of an SVG now says in its reply that the SVG became pixels at its own size, and names `pinepaper_import_svg` as the way to keep it a vector that stays sharp when scaled up.
- Two more easings, `easeInOutElastic` and `easeInOutBounce`; the batch `timeline` op takes them as `elastic.inOut` and `bounce.inOut`. `pinepaper_keyframe_animate` and the batch `keyframe_animate` and `timeline` ops now refuse an easing name the running studio does not have, before anything is written, and name it; it used to be accepted with no word. `pinepaper_get_available_easings` lists what the studio has.
- `pinepaper_camera_animate` says which move a keyframe's easing shapes: the one leaving that keyframe, the opposite of `pinepaper_keyframe_animate`. The description used to show easings on the keyframe a move arrives at, where the last one did nothing. An easing on the last keyframe is now a warning in the reply. An easing name the running studio does not have is refused before the camera is changed; it used to run as linear with no word.
- `pinepaper_apply_custom_mask` and `pinepaper_apply_animated_mask` with your own keyframes now warn when the mask is the same at every keyframe, so a mask that will not animate no longer comes back as a plain success. The usual cause is a rectangle keyed with `width` and `height` only: a rectangle mask moves when its keys give `x`, `y`, `width` and `height` together. The descriptions now say this, say what a circle and the other shapes take, and say that keyframe times are seconds (one schema line said 0 to 1). An easing on the first mask keyframe, where it has no effect, is a warning, and an easing name the studio does not have is refused. A keyed mask `rotation` that the studio adds again on every frame, so the mask keeps turning, is a warning too.
- `pinepaper_add_relation` and the batch `relation` op refuse an easing name the running studio does not have on `grows_from`, `morphs_to` and the keyframes of `animates` and `camera_animates`. It used to be accepted and run as linear.
- `pinepaper_morph_sequence` with `camera` now eases the camera's moves. The easing was written on the keyframe each move arrives at, where the camera does not read it, so every move ran linear.
- `pinepaper_media` gains `sequence`: it puts the videos and images on the canvas back to back from the start of the timeline, in the order of `ids` or in their current timeline order, and returns where each one landed and the total length to export. Each image is fitted to the canvas and held for `imageSeconds`. Audio is left where it is, and an id that names no video or image is skipped and counted in the result. Needs a studio build that has it; an older one says so and changes nothing.
- `pinepaper_world3d` gains `cube_field` and `animate_mesh_instances`. `cube_field` lays a `cols` × `rows` grid of boxes as one instanced mesh (a pin-art board, a block city, a bar field) and makes a world when there is none. `animate_mesh_instances` moves the copies on the scene clock, from one expression per channel (`motion: { y: "0.6*sin(d*1.5 - t*3)" }`) or from `keyframes`, so the same scene exports the same frames every time. `set_mesh_instances` now reports a refusal as a failure with the studio's reason; it used to answer success.
- `pinepaper_emitter` docs say that a burst belongs to the emitter item: moving the item moves its bursts and the particles already in the air. For particles that stay where they were shed, use `mode: 'trail'` with a `target`.

- `pinepaper_emitter` says when it was given something the studio does not read. Each of these used to draw something other than what was written, with no warning: a range with more than two numbers (`speed: [100, 300, 500]` is read as `[100, 300]`), `size` beside `sizes`, a `sizes` list longer than `count`, `emitWindows` on a burst emitter, and a `set` whose `bursts` replaced earlier bursts.

- `pinepaper_choreograph` checks the whole figure against the frame, not its centre point. `to` is where the actor's centre goes, so passing a ground height sank a character by its lower half while the reply said `onScreen: true`. `onScreen` now means the whole figure is in the frame (`centreOnScreen` is the old reading), the warning gives the `to.y` that stands the figure on the line you named, and a default size that takes the actor out of the frame is reported with the setting to pass. The description of `arc` is corrected: it is the height of the curve's control point, and the path rises about half of it.

- Export replies no longer recommend bitrate settings that do not work. When an MP4 misses its bitrate target, the warning used to suggest a lower bitrate, constant mode or a quantizer; measured on Chromium's software H.264 encoder, none of those brought the file under the target. The warning now says what does change the rate. A `quantizer` the encoder did not use is reported as `quantizer_not_applied`, and the descriptions of `broadcast`, `bitrateMode` and `quantizer` say what the browser encoder does with them.

- `frameDigest` is described as what it is: a hash of the frames given to the encoder. Equal digests mean the same pictures went in; they say nothing about the file's bytes, for which see `bitExact`.

- More cases where a setting had no effect are now said in the reply: a rotation tween's `transformOrigin` (rotation turns about the centre), a rotation keyframe track on a horizontally flipped image or text (a key of 0 draws it flipped the other way; the warning gives the offset to use), the passes a look drew on a single item or group when `filters` is empty, and options on a custom relation that could not be checked.

- A parallel export has the same number of frames as a single-pass export of the same scene (it could be one frame short), returns the warnings its segments raised, and stops and removes its partial files when a segment fails.

- `pinepaper_generate`: when the cloud refuses a key, the reply gives the cloud's own reason. It used to state an access rule of its own (a beta enabled per organisation); who may generate is the cloud's rule, so the reply no longer states one.

- `PINEPAPER_STUDIO_URL` is honoured by every tool that opens the studio, not only by the CLI commands.

## What's new in 1.7.0

### Added

- First-class CLI workflow on `pinepaper-mcp` (`serve`, `doctor`, `info`, `browser`,
  `docs`, `tools`, `setup`, `init`, `check`/`validate`/`lint`, `preview`, `snapshot`/`frames`,
  `render`, `benchmark`, `call`, `help`) with `--json` output and a versioned `_meta`
  envelope on every command. Running with no subcommand continues to start the stdio MCP
  server unchanged, with zero new runtime dependencies and no `child_process` calls in the
  published package.
- `pinepaper-mcp init` scaffolds five runnable starters; `check --offline` validates them (including
  `$N` item references) without a browser; `render` keeps the manifest's `export.output` inside the
  project directory (an explicit `-o` is yours to choose).
- Reading local files is off for every CLI command until you pass `--allow-local-files` (or set
  `PINEPAPER_ALLOW_LOCAL_FILES=1`), as for the server.

**An unknown first word.** Before 1.7.0 a first argument that was not a flag was ignored and the
server started, and a client config that passes one still works. `pinepaper-mcp frobnicate` run from a
terminal says `Unknown command ... Did you mean ...` and exits 2. When stdin is not a terminal (an MCP
client launched it), an unknown first word is ignored with one warning line on stderr and the stdio
server starts as before; nothing but MCP protocol is written to stdout.

### Fixed

- A text item wraps to a width from `pinepaper_create_item` and `pinepaper_modify_item`: pass
  `maxWidth` in canvas pixels (`wrapWidth`, or `wordWrap: true` with `width`, mean the same). A
  caption longer than a phone frame used to stay on one line, clipped at both edges. The wrapped
  text keeps the edge it was placed by, and the reply's `textWrap` gives the line count, the
  bounds, and `overflow` when a single word is wider than the width. `modify_item` with
  `maxWidth: null` unwraps. `width` alone on a text does not size it, and the reply now says so
  and names `maxWidth`.
- A background colour that is not a colour (`"#notacolor"`) is refused on every background route
  (`pinepaper_background`, a batch `set_background`, and `backgroundColor` on start_job, reset and
  create_scene), as it already was on items. It used to be set with success and drawn black.
- `pinepaper_deform` no longer reports "NO CHANGE" for a deformation that it applied.
- Easing on the first keyframe of a track, which has no effect by default, is now a warning in
  the reply, not only a note. Put the easing on the keyframe you are moving to, or pass
  `easingAt: 'departure'`.
- A remote URL whose host resolves into 198.18.0.0/15, the range a fake-IP DNS proxy hands out,
  is refused with the route that works: download the file and import it by local path. This
  server connects directly and does not go through `HTTPS_PROXY`.
- Closing the browser can no longer hang: after a PNG export it never finished, and
  `pinepaper-mcp render -f png` stopped with the file already written. Close now gets five seconds,
  then the browser process is stopped.

## What's new in 1.6.40

### New

- `pinepaper_agent_export` takes `enforceBitrate: true` for mp4, used with `bitrate`. The browser's
  encoder treats `bitrate` as a target and exceeds it on dense scenes (a 100,000-mark swarm came out
  at 43 Mbps whatever was asked). With this on, a file over the cap is re-encoded with ffmpeg
  (libx264, `maxrate` = the bitrate, the browser file's colour range and tags kept (a full-range
  `yuvj420p` file stays full range), `+faststart`; the audio is copied untouched) and
  replaces the browser's file only if the result is smaller, the same length and frame count, and
  has the same audio streams. It is opt-in because it costs quality on dense scenes: fine detail
  smears, and the reply's `bitrateCap` gives the bitrate before and after, the time taken, and an
  SSIM figure against the browser's file (measured on the first 10 s; a warning below 0.9). It
  runs only in the Claude Desktop extension, with ffmpeg on PATH; the npm package never runs ffmpeg,
  so there the option is reported as not applied and the file is returned as exported. Without a
  `bitrate`, without ffmpeg, or for another format the export is not failed: the browser's file is
  delivered and `bitrateCap` says why no cap was enforced. A re-encoded file is not the browser's
  encode: `file.sha256` is the delivered file's, and the browser encode's `bitExact`,
  `determinism`, `frameHashes` and `achievedBitrate` move under `video.browserEncode`, with the
  browser's `encode`, `size` and probe; `video.encode`, `file.probe`, `size` and the `audio` block
  describe the delivered file (the `audio` figures that were measured on the browser's mp4 say so).
  Bitrate and determinism warnings are marked as being about the browser's file. The
  provenance comment is carried over unchanged and does not mention the re-encode.
- A rendered soundtrack (`pinepaper_sound` `render_soundtrack`, or a `wav` export) says where its
  sound actually ends: `soundingEnd` for the whole mix and for each cue in `sounds`, on studios that
  report it. The count of sounds is `soundCount`.

## What's new in 1.6.39

### New

- `pinepaper_agent_export` takes `quantizer` for mp4 and webm: a fixed quality instead of a bitrate
  (lower is better and bigger). Use it when faint, fine detail, such as thin low-contrast lines,
  holds between frames in the file at the default quality.

### Fixed

- A gradient's `origin` and `destination` can be given as `{x, y}` as well as `[x, y]`. `{x, y}`
  used to make a gradient that the create reported as a success and that every export then failed
  on; a point that is neither is now refused by name.

## What's new in 1.6.38

### New

- `pinepaper_browser_status` says whether the connected browser can draw live HTML into a canvas
  (Chrome's HTML-in-Canvas, from Chrome 157): `htmlInCanvas` with `supported`, the Chrome version
  and the reason. It is measured in the page, not assumed from the version.

- `pinepaper_import_image` takes `imageStart`: the scene time an animated GIF, WebP or APNG
  starts at. The reply's `playback` says what the studio stored, and `pinepaper_get_items` shows
  an animated image's `playback`.

### Fixed

- `pinepaper_keyframe_animate` and the batch keyframe op pass on the keys the studio stores but
  does not draw (`notAnimated`), such as a keyed palette-map `amount`.
  A keyed filter setting that the studio animates is no longer reported as having no effect.
- `pinepaper_image_filter` refuses a `paletteMap` whose `swatches` are a plain list of colours.
  They are `{from, to}` pairs; a list of colours used to leave the image unchanged and report success.
- The `spring_follow` docs say what damping is: a damping ratio, so at 1 or above it settles
  without overshooting, and a heavier mass is slower.
- A colour that is not a colour (`"#notacolor"`) is refused by name on create, modify, keyframes
  and the background. It used to be accepted and drawn black.
- `pinepaper_create_item` takes `shadowOffsetX` and `shadowOffsetY`, the names a keyframe animates.
  It used to report them ignored.
- An APNG, WebP or JPG export of a scene with a soundtrack says the soundtrack will be missing. It
  used to say the scene lost nothing.
- `loop: 0` plays an APNG once, as documented. It used to loop forever.
- `estimateOnly` passes a GIF's `maxBytes` budget to the studio, and says what the studio did not
  model: the budget, or a format the browser cannot encode at that size.
- A PNG, WebP, JPG or PDF of a moving scene says the animation will not be in it. It used to say the
  scene lost nothing.
- A GIF over its `maxBytes` budget gets one more, smaller try, and then two lower frame rates at
  the same duration. `fpsReduced` says when the rate came down. On a studio that runs the
  budget itself, the export hands it the budget and reports the studio's result (`budget.by: "studio"`). The warning no longer recommends
  `quality: "draft"`, which does not make a GIF smaller.
- A video export says which encoder made the file (`video.encoderRan`: codec, hardware
  acceleration, bitrate mode), and a missed bitrate target names it.
- A shape or closed path with a gradient fill and no stroke has no stroke. It used to get the
  studio's default indigo outline, which also left a trail behind a moving shape.
- `pinepaper_choreograph` sizes a rigged character by its whole figure, not its torso: default
  heights and arcs are no longer a third of what they should be, and a squash keeps the feet on the
  ground. `pop` starts from 1% scale instead of 0, so a character's head and limbs come back.
- `pinepaper_font` `check` on a loaded family that draws none of the given characters says it is
  loaded and draws none of them. It used to say the family was not loaded.
- An emitter whose `sizes` list is shorter than its `count` says the sizes repeat.
- A keyframed `strokePosition` other than `outside` or `center` is refused, as on create.
- The `pinepaper_choreograph` docs say `roll` and `fly` need `to`, and the `soundtrack_cue` docs say
  `gain` is relative: the soundtrack is mastered to one loudness.

## What's new in 1.6.37

### Fixed

- `on_complete` and `at_beat` with an event's name in `params.event` now fire that event on
  the live studio. The name was read as an id and never resolved; the reply's
  `eventResolvedTo` now shows the id it was bound to.
- The broadcast luma warning now suggests a headroom above the one the export used (12 → 24,
  up to 40) and says that more headroom narrows the luma range. It used to suggest 12 again.
- An appended keyframe with no easing keeps the easing of the existing key at its time. The
  server used to fill in `linear` and overwrite it. One that does change an easing is named in
  the reply (the time, and the easing before and after).
- `pinepaper_rigging` `interpolate_poses` applies the blended pose to the skeleton and returns
  the angles. It used to compute the blend and discard it.
- `pinepaper_deform` `apply` fails, with the studio's reason and code, when the studio refuses
  the deform (an unknown preset, a missing item, an item with no path to deform).
- A character action lists what it applied. On a character with no skeleton (one made with
  `pinepaper_character`) it says so, and it fails when nothing ran.
- An auto motion that a rig cannot do (`auto_walk` on a bird) is refused with the studio's
  reason for that rig and what works instead (for a bird, `apply_pose_transition 'bird_flap'`).
- An opacity track on a morphing item carries through the end of the morph (the studio's fix);
  the `morphs_to` docs say it is rewritten every frame while the relation exists.
- `pinepaper_create_character` no longer draws a placeholder circle when it has no concept to draw:
  it makes a rigged character whose base fits the request (person, robot, cat, bird or blob; a
  pigeon is a bird), or refuses, naming the five. For walking, poses and actions, make
  characters with `pinepaper_original_character`; `pinepaper_character` directs a concept
  through its channels.
- An MP4 whose soundtrack the browser could only encode as Opus (Chromium on Linux has no AAC
  encoder) is re-encoded to AAC by the Claude Desktop extension, video copied; the result says
  so, with the delivered file's own sha256. Without ffmpeg (the npm package), a social platform
  export is refused by name, and any other keeps the Opus file and says so.
- `pinepaper_execute_generator` accepts every generator the studio has, including the
  foreground ones (`drawChatThread`, `drawPhoneFrame`, `drawBrowserMockup`, `drawMetricCard`,
  `drawFunnel`, `drawRoadmapTimeline` and more) and older ones that were refused (`drawMaze`,
  `drawSpirograph`, `drawIsometricCity`, `drawTopography`). The list now comes from the studio.
  A foreground generator (the studio's `ui`, `infographics` and `captions` categories) runs with
  `params.interactive: true` unless you pass `false`, so its output is editable items, and
  `pinepaper_group` `ungroup` releases the composition. The reply says when the default applied.
- `pinepaper_apply_effect` accepts the studio's new effects: `aurora`, `glitch`, `orbit_swirl`
  (the particle swirl; `vortex` is the shader aura) and `petals`. The list of effects is now
  read from the studio's source at each release, so it no longer falls behind.
- A keyframe track the studio did not store as asked is no longer reported as a success. The
  current studio rescales every key of a track once any key is past 100 s, so a 120 s scene
  exported frozen at its end state while every reply said success. Keyframe times are now always
  sent as seconds, and each write is read back. A track whose keys span 100 s or less is
  rewritten to start later (`timeOffset`) and plays at the times asked; the reply says `shifted`.
  A longer track fails with `keyframe_times_not_kept`, the times asked and stored, and how to
  split it, and the earlier track is put back.
- A video export whose picture stops changing while a keyframe track in the scene is still
  moving says so: a `frozen_output` warning, and `frozenOutput` on the result, with the time the
  picture froze and the track that should still be moving. It compares the studio's per-frame
  hashes with the scene's tracks, so it catches a frozen film whatever the cause. Paged
  (long-form) exports now print the studio's warnings too.
- An export's `bitrateCeilingHeld` is checked against the file's achieved bitrate. A file over its
  target says `bitrateCeilingHeld: false`, with `bitrateOverPercent` and a warning; the studio
  counted anything within 10% over as held.
- `pinepaper_event` `pulse` of an id no event has, and that nothing listens on, fails with
  `event_not_found` instead of answering success. When the id is an event's name, the error
  gives the event's id.
- `add_contraption` with a `sourceEvent` no event has, by id or by name, warns that nothing fires
  the rule until such an event exists or that exact string is pulsed.
- `pinepaper_design_system` `compose` keeps your canvas. With no `width` and `height` it lays out
  at the current canvas size; it used to lay out at the style's own size (1280x720 for most) and
  resize the canvas to that. A style that only lays out at its own size (`risograph_print`,
  `swiss_typographic`, `neumorphic_glass`, `cyberpunk_neon`) is drawn at that size and scaled to
  fit your canvas, centred, and the reply's `fittedToCanvas` says so. Pass `width` and `height`
  to get a style at its own size.
- `pinepaper_emitter` `set` with `bursts` replaces the emitter's bursts, as it always did; the docs
  said it merged. They now say so, and the reply's `burstsReplaced` gives the burst counts before
  and after.
- The emitter docs describe `spawn`: a `[width, height]` box of start points on the canvas axes, not
  a range, and not turned to the burst's angle. A spawn box beside an aimed burst gets a warning
  that says so.
- The `pinepaper_design_medium` docs give the ink default colour, a near-black (`#16141c`), and how
  to change it: on a dark background, pass `options.color` or `options.keepColor: true`.
- Big batches send less code: 2,000 creates are about 2.2 MB of code instead of 4.8 MB, and a batch
  too big for the studio's checker is sent to the page once instead of twice. Measured through MCP
  at 40,000 items: a batch of 2,000 creates takes about 1.8 s (was 2.75 s), and building 40,000
  items in batches of 2,000 takes about 19 s (was 29 s). The undo snapshot at the end of each batch
  is most of what is left, and it grows with the scene.
- The sound docs name a few built-in sounds as examples, including the studio's world
  percussion (`tabla-na`, `djembe-tone` and about fifty more strokes), and point to
  `pinepaper_sound` `list_instruments`, `list_percussion` and `list_sfx` for the full lists. They
  used to give five drums and six instruments as if that were all there was.

### Changed

- `pinepaper_instances`: `determinism.scope: 'everywhere'` means the same frames on any
  machine. Whether an MP4 is byte-identical is the encoder's matter; compare exports by
  `frameDigest`, and see the export's `bitExact`.
- The relation docs state when `on_complete` reveals its target: only a target that starts
  hidden. A target that starts shown stays hidden once something hides it, including a
  reaction to the trigger's own event.

## What's new in 1.6.36

### New

- `pinepaper_instances`: thousands to a million similar marks (a crowd, a swarm, a
  starfield, rain) as one item instead of one item per mark. `rules` lists the motion rules,
  layouts and shapes the studio has; `create`, `modify` and `describe` take and report the
  swarm. The reply says how many marks are drawn, so a studio that draws a subset of a very
  large swarm says so. Past about 5,000 similar marks, use this instead of separate items.

### Fixed

- Building a big scene in batches no longer slows down as it grows. A batch saves one undo
  step and redraws once, instead of once per item: 400 circles on top of 2,000 take about
  0.2 s, and 12,000 items in batches of 400 build in about 15 s. A single `create_item` call
  is lighter too. For thousands of items, batch them: one call per item still slows as the
  scene grows.
- `pinepaper_sound` accepts `visual: false`, at create and per cue. The waveform chip is an
  editor aid that no export draws, so there is nothing to turn off.
- `clear_variables` and `clear_contraptions` are no longer reported as having changed nothing.
- The idle pause engages every time the server goes idle, not only the first time.

### Changed

- `smoothing: 'medium'` or `'high'` on an image is named in the reply (`smoothingNote`):
  Chromium draws them the same as `'low'`, so the visible choice is `'off'` or not.
- A stick figure's `at.y` is where its feet stand, so `at.y` equal to a room's `groundY`
  stands it on the floor; a figure in pose `sit` is placed by its seat. The reply's `anchor`
  says which rule the studio used (`'feet'`, or `'hip'` on an older studio).
- A font weight the font has no face for, and a weight keyframe that switches face instead
  of blending, are named in `governor.engineWarnings` where the studio measures them
  (`font_weight_no_face`, `font_weight_snap`).
- Undo: creates and animations made in quick succession can share one undo step.
- The docs for local files now match the error: the working folder and
  `PINEPAPER_ASSET_DIRS` are read only with `PINEPAPER_ALLOW_LOCAL_FILES=1`, and a change to
  `PINEPAPER_ASSET_DIRS` needs a server restart.

## What's new in 1.6.35

### Fixed

- A batch `relation` op with a name pattern (`sourceId: "disc-*"`) binds `phase_wave`,
  `ring_forming` and `flock` once over every match, so each member gets its own phase,
  ring slot or boid. It used to bind one relation per item, and every member took the
  first slot. `ring_forming` with no `center` or target centres on the members.
- A PDF still honours `time` while the timeline is playing.
- A PDF with `bleed` on a named paper size no longer warns that the bleed was dropped: it
  is applied (the page is the sheet plus the bleed). The warning now covers trim marks only,
  and only when the studio didn't draw them. The result's `print` record, where the studio
  sends one, says what the page carries.
- An export `region` whose output has a different shape is cropped about its centre.
  It used to draw content from outside the region, and black past the canvas edge. The
  reply's `croppedTo` says what was rendered.
- A GIF with `maxBytes` reports the size of the file it delivers, read from the file, and
  never delivers a retry larger than the first file.
- `morph_sequence` takes every easing the studio names, including back and elastic.
- `on_complete` and `at_beat` with an event's name in `params.event` fire that event. The
  name is resolved to the event's id (the reply's `eventResolvedTo`); a name two events
  share is named in a warning. It used to bind without a word and never fire.
- `visible: false` on create (and in a batch create) hides the item. It was reported as
  ignored and the item was drawn.
- A refused export carries the studio's reason as `cause` (for example
  `audio_codec_unavailable`) under the error code `EXPORT_FAILED`.

### Changed

- Relation params a relation does not read are now named for the long-form relations
  too (`then`, `after`, `phase_wave`, `ring_forming`, `flock`, `on_complete`, `at_beat`,
  `camera_tracks`, `soundtrack_cue`), against the params the current studio declares.
- `add_contraption` warns when `sourceEvent` is an event's name and the studio kept it as
  a literal channel: a timed event and a pulse fire the event's id, so pass the `eventId`
  that `create` returned. A studio that resolves the name says so in `sourceEventResolvedTo`.
- An emitter `fade` other than `none`, `linear` or `{ in, out }` is named in a warning.
- The relation docs say what `on_complete`, `at_beat` and `triggers_animation` do: reveal
  a hidden target and pulse an event. They don't re-time a track; use `then`. A rule's
  `fireCount` is put back after an export, like everything else the rule changed.

## What's new in 1.6.34

### Added

- `keys` on `keyframe_animate` sends a track by column instead of one object per key:
  `{"time":[0,1,2],"x":[100,400,700],"easing":"easeOut"}`. Evenly spaced keys can use
  `"time":{"step":0.033333,"count":180}`. A 180-key track of `x` and `y` is about three
  times smaller to send, or four with even spacing, and renders the same.
- `create_many` in `pinepaper_agent_batch_execute` makes many items of one type, with
  what they share stated once. 300 items sharing five properties are about fifteen times smaller to send.
- `PINEPAPER_TOOLKIT=starter` serves five tools, enough for a first scene: the batch,
  keyframes, patterns, export and lint. The eight-tool lane adds events, starting over
  and custom relations.

### Changed

- MP4 and WebM exports are deterministic by default, so every receipt says whether its
  file repeats. Pass `deterministic: false` to opt out. An encoder may be pinned, so a
  plain export's file size and pixels can differ from earlier releases. Where an MP4
  still can't repeat on a machine, the reply warns with `determinism_not_pinned` and
  points to [your own FFmpeg](#ffmpeg-is-yours-to-install), which PinePaper does not provide.
- A relation's `params.window` now gates `on_event_*` reactions too. Exported widgets
  run contraption rules and layout constraints, and they honour relation windows.
- A linear gradient without `origin` and `destination` now fits the item, top to
  bottom. It used to be a fixed 100 px diagonal at the requested position, so this
  changes how such a fill looks in existing scripts.
- An imported APNG plays, so the reply no longer says it draws only its first frame.
  A remote file named `.png` stays a still.

## What's new in 1.6.33

### Added

- Everything that renders says which studio build rendered it. `studioBuild`
  (for example `0.5.4-beta+e67960d5`) is in the structured reply of
  `pinepaper_agent_export`, `pinepaper_export_svg`, `pinepaper_export_scene`,
  `pinepaper_export_widget`, `pinepaper_export_widget_html`,
  `pinepaper_capture_frames`, `pinepaper_render_batch` and
  `pinepaper_sprite_sheet`. Render behaviour follows the live studio, so this is
  what traces a file, not the package version.
- A saved export now has a structured reply: `filePath`, `fileSize`, `file` and
  the rest of its result, which used to be readable only in the text.
- `pinepaper_import_image` takes `opacity`, `blendMode` and `scale`, and `.apng`
  files. An APNG draws its first frame, and the reply says so.
- An export names any sound that starts after its end (`sound_after_end`), since
  that sound is not in the file.
- `pinepaper_event` rules can toggle an item (`toggleItemVisible`), animate it
  (`animateItem`), play a sound (`playSound`) and play the timeline
  (`playTimeline`). `clear_contraptions` and `clear_variables` reset them.
- `pinepaper_import_image` takes `loop` for an animated GIF or WebP, and the reply
  says in `playback` whether it took. `pinepaper_modify_item` takes `loop` and
  `imageStart` on one. `morphs_to` takes `mode`; text to text now goes glyph by
  glyph, and `'dissolve'` keeps the cross-fade.

### Fixed

- `pinepaper_add_relation` runs a target-less `on_event_step_active` again. Since
  1.6.31 it answered success and bound nothing, so nothing stepped.
- `keyframe_animate` no longer warns that `loop: true` plays once in an export.
  It cycles.
- An invalid `platform` lists the valid ones.
- An emitter's trail `offset` takes `{x, y}` as well as `[dx, dy]`, and an emitter
  with bursts says that `rate`, `start` and `end` have no effect beside them.
- Keying an image filter setting such as `brightness` is reported as having no
  effect, in the warning and in `ignoredArguments`.
- The docs now say how `fps` and file size relate, what each emitter shape draws,
  that `drag` slows launch velocity only, what a trail's `window` does, that
  rotation keys take no short way round, that `step` easing holds a whole key,
  and how a linear gradient without `origin` and `destination` is placed.
- A misspelt option is in `ignoredArguments`, with its path, not only in a
  sentence: `params.sped` on `pinepaper_add_relation`,
  `operations[0].relationOptions.sped` in a batch. The same goes for a batch
  animate op's options, custom relations, and an unknown property on create and
  modify.
- `pinepaper_create_scene` reports a relation option nothing reads. It used to
  say nothing.
- `params.window`, `startTime`, `endTime`, `autoRemove` and `paramKeyframes` are
  no longer called ignored. The studio reads them on every relation.
- A reply too long for structured content keeps its fields and lists what it
  left out in `textOnly`, such as a widget's page. It used to have no structured
  reply at all.

## What's new in 1.6.32

### Added

- Nine long-form relations from FxTool #162: `then` and `after` for cascading
  sequential re-timing, collection relations `phase_wave`, `ring_forming` and
  `flock` (boids simulation with per-member phase), event triggers `on_complete`
  and `at_beat` on the unified hook clock, and shot and cue relations
  `camera_tracks` (smooth tracking with rule-of-thirds framing and letterbox
  integration) and `soundtrack_cue`.
- Text takes `wordSpacing`, `textTransform` (`uppercase`, `lowercase`,
  `capitalize`), `textDecoration` (`underline`, `line-through`, `overline`,
  combinable) and `textAlign: 'justify'` on create, modify and keyframes, on a
  studio that draws them. They are no longer reported as ignored. The reply's
  `typography` reads back what the item holds, and says so where the studio
  does not draw them.
- `pinepaper_event` adds rules, state variables and bound text, on a studio
  with the contraption engine; any other studio refuses them by name. A rule
  (`add_contraption`) runs when an event fires or a variable changes: it can set
  variables, change an item and fire the next event. `bind_text` keeps a text
  showing variables, such as `Score: {score}`. A rule's changes stay, so use
  `on_event_*` relations for anything in a video. Variables live in the page's
  storage and survive `pinepaper_clear_canvas`, which removes rules.
- `pinepaper_agent_export` takes `audioCodec: 'aac'` for an MP4. Where the
  browser has no AAC encoder (Chromium on Linux), the export is refused before
  the first frame (`audio_codec_unavailable`) instead of writing a file whose
  Opus soundtrack WhatsApp rejects. Without it, such an export carries Opus and
  the `audio_codec_opus` warning, as before.

### Fixed

- `pinepaper_lint_scene` and `pinepaper_query_relations` read back only the
  parameters a relation was given. Before, a relation's params also carried the
  studio's internal state, which took most of an `only: 'edit'` reply and could
  overwrite live state when a ready-made op was sent back. A batch relation op
  now drops `_`-prefixed keys and lists them in `droppedArguments`, as do
  `pinepaper_add_relation` and the relations of `pinepaper_create_scene`.
- The `pinepaper_register_custom_relation` call in `edit.customRelations` now
  works as given, with its parameter definitions in full.
- Replies now list ignored arguments in their JSON as `ignoredArguments`, and a
  batch reply lists translated names as `translatedArguments`, so clients that
  read `structuredContent` see them too.
- The server now exits when its client closes stdin or dies, and takes its
  browser with it. Before, both kept running. A call already running gets up to
  5 s to answer, and is then cancelled.
- The `deterministic` docs state what a repeat export guarantees: identical
  frames into the encoder (compare `frameDigest`), and a container identical
  apart from the encoded samples. WebM is byte-identical; an MP4 is
  byte-identical only where the export reports `bitExact: true`. The
  `determinism_not_pinned` warning now says what still holds and names the
  cause when the studio reports one.
- A custom relation now names an option it never reads, as built-in relations
  do (`bobble does not read ampp, so it was ignored`). What it reads is worked
  out when it is registered: its declared params and every `params.X` in its
  code. If the code uses `params` another way, no list is kept and nothing is
  named.
- `pinepaper_choreograph` reports, in `defaultsUsed`, each beat whose size you
  left out (`height`, `arc`, `amount` or `intensity`) and the value it used, so
  a beat drawn larger or smaller than you meant is visible in the reply.
- The relation docs say how a stepper starts: a current studio enters the
  group's first member (or `relationOptions.initial`) at t=0 and runs its
  `on_enter` reactions, and an older one starts with none entered.
- `pinepaper_import_image`'s `smoothing` docs say what Chromium shows: `low`,
  `medium` and `high` draw the same, so the visible choice is `off` or not.
- `pinepaper_get_items` shows what create applied: each item's `name` (the
  name a patch addresses it by), and its `scale`, `rotation` and `opacity`
  when they are not the default.

### Changed

- `edit.customRelations[]` offers the redefining `change` call only with
  `withSource: true`, because that call needs the motion's source. Without it,
  an entry lists the motion's name and parameters.
- The server reads the environment in one place, and only for a variable on its
  fixed list (`src/utils/env.ts`), instead of one read per variable. The list
  and what it allows are unchanged. 1.6.31's separate reads each counted as
  their own finding in supply-chain scans.

## What's new in 1.6.31

### Changed

- **Requires Node 22.13 or newer.** Node 18 and 20 are end of life, and this
  package's dependencies already needed 20.19 or 22.13, so `>=18` was never
  really true. On an older Node, upgrade before updating.
- The server reads only a fixed list of environment variables, each by name
  (`src/utils/env.ts`), and SECURITY.md lists what each capability of the
  package is for and where it lives.
- Every module the package loads is named literally. `PINEPAPER_PUPPETEER_FROM`
  now loads puppeteer from the folder you name with `createRequire`. The one
  exception is the optional ffmpeg add-on that only the Claude Desktop
  extension bundles.
- A `PINEPAPER_LOCALE` that is not a supported language falls back to English.
  Before, the value became part of a file path.

### Fixed

- A batch op now takes the parameter names its standalone tool takes, and the
  reply lists each name it translated. Before, they were dropped, sometimes
  without a word: `animationOptions: { intensity, speed, delay }` on an
  `animate` op applied none of them. Relations, effects and generators take
  `params`, masks take `preset` and `options`, generators take `region`,
  `animate` takes `intensity` / `speed` / `delay` / `waveform` / `origin`,
  and a `modify` op takes its changes beside `itemId`.
- A batch op's ignored-argument check now knows which keys each op type reads.
  A key that only another op type uses (`speed` on `animate`, `preset` on a
  mask, `itemId` on a generator) is reported instead of passing as known.
- An `animate` op names any `animationOptions` key the studio does not read,
  with the likely intended name (`animationIntensty → animationIntensity?`).
  The list comes from the studio's own code, so it follows the studio as it
  changes.
- A batch `keyframe_animate` op gives the same warnings as
  `pinepaper_keyframe_animate`: a key that leaves out a property another key
  animates, `loop` in an export, easing on the first key, and `x` keyed beside
  `fontSize` on an older studio. The batch op used to give none of them.
- An emitter warns about a `[min, max]` range only on keys that take one number
  in every studio build (`count`, `aspect`, `strokeWidth`, `jitterHz`, the
  fades). `gravity`, `drag`, `friction`, `opacity`, `sizeEnd` and `jitter` are
  sampled per particle on the current studio, and an older one reports a range
  it can't draw itself.
- `on_event_step_active` works without a `targetId` on the current studio. On
  an older studio, which runs an event reaction only when it has a target, a
  target-less one used to report success and never step; it is now refused
  there, with the fix in the message (point it at any member of the group).
- The relation docs now say how a stepper or tab strip is built. Members join
  an `exclusive_group` only through `exclusive_group` relations between them.
  Being active has no look of its own: `on_enter_*` / `on_exit_*` reactions on
  each member draw it, in exports too. `items` only sets the step order.

## What's new in 1.6.30

### Changed

- An idle server pauses the studio page after 30 s with no tool call
  (`PINEPAPER_IDLE_PAUSE_SECONDS`, `0` to turn it off), and the next call
  resumes it. A 400-item scene's live preview used about half a core to one
  and a half cores with nobody watching; paused, it uses almost none. Exports
  come out identical either way.
- Replies are much smaller for an agent editing a scene. JSON results are sent
  compact; `pinepaper_lint_scene { only: "edit" }` returns just the ops that
  change the scene, lists a group bound by a name pattern once instead of once
  per member, and includes a custom relation's source only with
  `withSource: true`; a batch reply leaves out entries that only repeat what you
  sent (`verbose: true` lists every op); and the `edit` toolkit's batch
  description covers editing, not building. One edit pass over a 20-dot scene
  went from 44 KB to 15 KB.
- New relation `on_event_step_active`, for next and previous arrows: an event
  moves the active member of an `exclusive_group` forward or back by `delta`
  (default +1), wrapping at the ends unless `wrap: false`.
- `pinepaper_lint_scene` lists only the custom relations the scene uses, and
  names the rest in `registeredUnused` (one registered before a
  `pinepaper_clear_canvas` no longer shows up as part of the scene).

- Housekeeping for supply-chain scanners, with no change in behaviour: the
  hosted-API client's request helper is named for what it is, three long text
  constants are typed as plain strings, and the p5 drawing generator checks
  `PINEPAPER_ALLOW_CODE` itself as well as the tool handler.

### Fixed

- A very large batch (more than about 200 creates) now waits until every op has
  run before it replies, and its reply lists the items it made. It used to
  answer success immediately with no result while the work carried on, so the
  next call could act on a half-built scene. An export sent right after it
  could miss the background colour set in the same batch.
- An opaque export of a scene with no background colour (`mp4`, `webm`, or
  `apng` with `transparent: false`) warns that the frames are filled with the
  studio's page colour. The warning used to say black, but the current studio
  fills them white.
- `skewX` and `skewY` keyframes are documented: the current studio animates
  them (degrees, up to ±89). A `shear` key, which is not a channel on any
  studio, is named in `ignoredProperties` with a pointer to `skewX` / `skewY`
  instead of being accepted silently.
- On the current studio, scale at create, text keyed on both `x` and
  `fontSize`, `bloom`, ink `keepColor` and removing a look are now fixed in the
  studio itself. The 1.6.29 warnings and workarounds for them only appear on
  an older studio that still needs them.
- `pinepaper_modify_item` no longer calls `scale`, `scaleX` or `scaleY`
  ignored on the current studio.

## What's new in 1.6.29

### Changed

- The package installs one dependency, `zod`. The guarded fetch that protects
  URL imports from reaching private and loopback addresses now runs on Node's
  own `http` / `https`, with every connection still pinned to the addresses
  that passed the check. `undici` is no longer installed.
- Every request the server makes, including icon search and the hosted
  generation API, goes through that one guarded module.
- `package.json` names the issue tracker and homepage.

### Fixed

- `scale`, `scaleX` and `scaleY` on `pinepaper_create_item` are applied (a
  squashed circle stays squashed). Before, the studio ignored them at create.
- `pinepaper_morph_sequence` takes `hideTarget` (per state or for the whole
  call): `false` keeps the reference item visible.
- `pinepaper_design_medium` ink with `keepColor` and no `color` draws its marks
  in the item's own colour, not the brush default.
- Keyframes on `skewX`, `skewY` or `shear`, which the studio does not animate,
  are named in `ignoredProperties`. A sheared motion is a `transform` track.
- New warnings where the result used to look right but wasn't: `x` keyed
  beside `fontSize` on one text item (it drifts in export), a `bloom` image
  filter (its halo stops at the image edge), and removing a look (geometry is
  not restored).

## What's new in 1.6.28

### Changed

- **Security boundary: code the agent writes and local file imports are off
  by default, and only you can turn them on** (see Quick start).
  `pinepaper_execute_custom_code`, `pinepaper_p5_draw`, `pinepaper_render_hook`
  (register), `pinepaper_register_custom_relation` and `pinepaper_import_scene`'s
  `registerCustomRelations` need a server started with `PINEPAPER_ALLOW_CODE=1`;
  importing an image, audio, video or scene from your disk needs
  `PINEPAPER_ALLOW_LOCAL_FILES=1`. Without the switch the call is refused and
  names it. Files in the export folder stay readable, so saving and restoring a
  scene works as before. URL imports are unchanged. In the Claude Desktop
  extension both are settings ("Allow custom code", "Allow local files").
- **The npm package starts no process.** `ffprobe` (checking a saved video)
  and `ffmpeg` (joining a `perScene` export) now run only in the Claude
  Desktop extension, which bundles them. From npm, a `perScene` export runs as
  one whole export and says why.

### Added

- `pinepaper_lint_scene` says how to change what it lists: an `edit` section
  with, for every relation, the batch op that changes it; for a group bound by
  a name pattern (`"dot-*"`), one entry with the op that changes the group and
  the ops that add or remove a member; and for a custom motion, the call that
  redefines it. An editing agent can work from that alone.
- An `edit` toolkit (`PINEPAPER_TOOLKIT=edit`, or `pinepaper_set_toolkit`):
  `pinepaper_lint_scene`, `pinepaper_agent_batch_execute`,
  `pinepaper_register_custom_relation` and `pinepaper_agent_export`, with the
  lane's short descriptions, for changing a scene that already exists.
- `pinepaper_animate` has the `ripple` and `undulate` field motions: a wave
  that sweeps through a group's children from an `origin` (centre, a side or a
  corner), with a `waveform` (sine, triangle, square, sawtooth, spike, pulse).
  The list of loop animations now comes from the studio itself, so a new one
  can be named the day it ships.

### Fixed

- A `moves_along_path` equation is read with y up, so on screen it is mirrored
  against a curve written in screen coordinates. The result now says so and
  points to `flipY: false`, and the docs say the item moves at constant speed
  along the route.
- Keyframes on `wordSpacing`, `textDecoration` or `textTransform`, which the
  studio does not animate, are named in `ignoredProperties` with a warning
  instead of being accepted silently.
- `pinepaper_choreograph` says when a beat other than `shake` is given
  `intensity` (only `shake` reads it), and names the beat's own size option.
- `pinepaper_pattern modify` with only new `params` works on a pattern whose
  members were given as a plain list. Before, it was refused.
- The `deterministic` export option is described as it behaves: WebM files
  come out byte-identical, but an MP4 can differ in its encoded bytes, so
  compare MP4s by the receipt's `frameDigest`.
- The docs say a discrete change (a colour switching at a key) needs a `hold`
  or `step` key, that font weight steps rather than ramps, that `phase_wave`
  patterns on one item add up, and that two `ring` or `orbit` patterns on one
  item conflict. Emitter `gravity`, `drag`, `friction`, `opacity`, `sizeEnd`
  and `jitter` are documented as taking a `[min, max]` range.
- A batch `modify` with a top-level `position` (`{x, y}` or `[x, y]`) moves
  the item, as `position` places one on `create`. Before, it reported
  `modified: true` and the item stayed where it was. A `modify` with nothing
  to change is refused by name.

## What's new in 1.6.27

### Added

- `pinepaper_agent_export { perScene: true }` exports a scene chain as cached
  segments and joins them, so an export after editing one scene renders only
  what that edit touched. The cache key is everything a segment depends on:
  the scenes in it, their timing, the export settings and the studio build.
  Hard cuts render scene by scene. Crossfades and cut sounds render as ranges
  of the chain, frame for frame what a whole export shows. The sound is the
  whole program, rendered once, so cached segments never carry a stale level
  and there is no seam (a silent program gets a silent track, as a whole
  export does). It needs `ffmpeg` on `PATH`; without it, or for a
  looping chain, the chain is exported whole and the result says why.
- `pinepaper_agent_export { startTime }` exports a range of the timeline
  (mp4 / webm): each frame is the whole export's frame at that time.
- `localizes_sound`, a relation from a sound to an item: the sound's stereo
  position follows the item across the frame, in the preview and in exported
  audio.
- Custom relations, for agents that edit a scene later:
  - A batch relation op can bind a name pattern: `sourceId: "dot-*"` binds
    every item named like it, in name order, each with `index` and `count` in
    its params. Send the same op again after adding items and they join, with
    `index` and `count` updated. `update: true` changes the params of a
    relation already bound.
  - `pinepaper_lint_scene` lists every relation bound (from, to, type,
    params) and every custom relation definition.
  - `pinepaper_export_scene { full: true }` saves the definitions with the
    scene. `pinepaper_import_scene` registers them before loading when passed
    `registerCustomRelations: true`. Their code runs in the studio, so this
    is opt-in; without it, the result names them.
- A relation option the engine never reads (a typo such as `sped`, or a
  parameter from another relation) is named in a warning, with the likely
  intended key and the list the relation does read. Before, it was accepted
  and ignored in silence.
- The `lane` toolkit (now 8 tools) includes
  `pinepaper_register_custom_relation`, and says when motion should be a
  relation instead of keyframes: `time_expression` for one item, a custom
  relation bound to a name pattern for many.
- `pinepaper_world3d create { control: true }`: a viewer walks the 3D
  character with the keyboard (arrows or WASD, Space jumps, Shift runs) when
  the scene plays in the studio. The result says whether the studio turned it
  on. With `character: false` there is nothing to walk, so the call is refused.

### Fixed

- The connector relations (`connects_to`, `attached_to_tail`,
  `head_points_to`) say what they do: they record which item and port each
  end of a connector belongs to, and only connectors made with
  `pinepaper_connect` follow their items. Before, they read as if they would
  move any line.
- A studio page that opens on an older build (right after a deploy) is moved
  to the live build when the server connects, and `pinepaper_clear_canvas`
  does the same before it empties the canvas. Before, every export from such
  a page warned to start a new job, which the `lane` toolkit cannot do. The
  warning now names `pinepaper_clear_canvas` and says the file may differ.
- A `time_expression` formula the engine cannot read is refused, with the
  reason and the grammar: `Math.sin(...)`, an unknown name, a wrong
  capitalisation, `random()`, or a function given the wrong number of
  arguments. Before, the call reported success and nothing moved. The tool
  descriptions now list the grammar, read from the engine.
- A relation type registered with `pinepaper_register_custom_relation` is
  accepted in `pinepaper_agent_batch_execute`, as it already was in
  `pinepaper_add_relation`. Before, the batch's vocabulary check refused it.
  A relation op may leave out `targetId` when the motion needs no other item.
- Names, ids, colours, URLs and other text you pass now reach the studio
  intact on every tool. Before, a quote or a line break in one could break the
  generated code, and the call failed with a syntax error instead of doing
  what it was asked.

## What's new in 1.6.26

### Changed

- The package installs two dependencies, zod and undici. Puppeteer is no
  longer declared, not even as an optional peer; install it yourself for the
  browser tools, as before (`-p puppeteer` in the `npx` call, a global install
  or a project install). The Desktop extension includes what it needs.
  puppeteer 22 or newer is required. With pnpm `hoist=false` or Yarn PnP
  strict, set `PINEPAPER_PUPPETEER_FROM` to the project folder that has it.

### Fixed

- A video whose motion comes from relations (an orbit, an item attached to a
  moving one, a generator, the camera) reported `animated: false` in its export
  result, although the frames moved. When the studio says not animated, the
  export now compares frames from across the video. If they differ, it reports
  `animated: true` and says how it knows (`fidelity.checked.motion`). The
  frozen-video check, which runs only on animated exports, now covers these
  scenes too.

## What's new in 1.6.25

### Added

- `pinepaper_pattern` kinds `ring` and `orbit`: members spaced evenly round a
  turning circle, with a fixed `center` or a `target` item the centre follows.
  The list of kinds now comes from the studio, so a kind it adds appears here
  too.

### Changed

- The server speaks MCP itself instead of through the MCP SDK, so installing
  it pulls in 2 packages (`zod` and `undici`) instead of 78. It behaves the
  same on the wire: the same protocol versions (2024-10-07 to 2025-11-25),
  errors, progress, cancellation and logging, checked against recordings of
  the previous server. `createServer()` still accepts any MCP transport,
  including the SDK's.
- The published code no longer uses `eval` or runs `git`, and it reads
  environment variables in one place.
- New sessions start with a leaner tool list: the `core` toolkit, about half
  the context of the previous default, with every craft tool the server
  recommends. Other tools load when needed with `pinepaper_set_toolkit`
  `{"load": ["map"]}` (a group) or a tool's name, and the list updates at
  once. Claude Desktop, Cursor and Windsurf used to get every tool.
  `PINEPAPER_TOOLKIT=agent` or `full` restores a larger list.
- Exports are saved to `~/Downloads/PinePaper` instead of a temporary folder,
  so Desktop users can find them (`PINEPAPER_EXPORT_DIR` still overrides it,
  and machines without a Downloads folder keep the temporary folder). Each
  saved file also comes back as a link the client can open, and
  `resources/read` returns files up to 10 MB from the export folder.
- A Claude Desktop extension (`.mcpb`) can be built with `bun run
  build:mcpb`: one file to open, no config to edit. It uses your installed
  Chrome for the canvas tools. Without full `puppeteer`, the server now also
  works with `puppeteer-core` and your installed Chrome, or another browser
  set in `PINEPAPER_CHROME_PATH`.

### Fixed

- `pinepaper_pattern` no longer warns "NO CHANGE" after a `create` or
  `modify` that has not moved anything yet, such as a wave at time 0 or one
  whose window starts later.
- A failed batch step addressed by `$N` names the item that `$N` resolved to,
  not `"$N"`.
- Batch `animate` and `relation` operations quote their `animationType` and
  `relationType` correctly in the generated code.
- The scene lint that batches and custom code run on every call no longer
  checks every pair of items, which made each call on a large scene slower.
  It reports the same warnings.
- A video export that goes over the bitrate you asked for says so: the studio
  reports `bitrate_exceeded` with the bitrate the file actually has, and how
  to land under the target.
- The agent toolkit's export description now says what each format returns:
  only MP4 and WebM carry a frame digest, and a small SVG comes back inline
  rather than as a file.
- `on_event_fire_if` is documented: its predicate is an ExpressionIR object
  (comparisons, and/or/not, reads of an item's data, active or visible
  state), and it fires the event in `params.event`, not its target. A
  predicate written as a string, or a relation with no event to fire, is
  refused with the shape that works, wherever the relation comes from:
  `pinepaper_add_relation`, a batch `relation` step, `pinepaper_create_scene`,
  `pinepaper_instantiate_ontology`, or an `on_event_add_relation` that adds
  one later. Before, the relation silently never fired.
- An emitter given a `[min, max]` range for a key that takes one number
  (such as `gravity`, `opacity` or `count`) now gets a warning: the key draws
  one value for every particle, not a spread. Before, there was no warning.
- `pinepaper_import_image` takes a `name`, so a batch `patch` can address an
  imported image by name.
- Custom code that returns nothing is reported as returning nothing, not as
  `{}`, when the scene lint has warnings.
- An export whose file was saved but could not be hashed or read back says
  so. It used to report the save as failed.
- A batch step other than `create` that carries a key it does not read
  now gets an `IGNORED ARGUMENTS` note naming the step and the key. Before,
  the key had no effect and nothing said so. The common mix-ups get a hint:
  `params` on a `relation` step (it takes `relationOptions`), and `x`/`y` on
  a `modify` step (changes go inside `properties`).
- Clearing the canvas starts item ids again at `item_1`
  (`pinepaper_clear_canvas`, `pinepaper_agent_start_job` and
  `pinepaper_agent_reset`), so a batch sent after a clear gets the same ids
  every time. Before, the numbering carried on from the cleared items, and
  only a server restart reset it.
- A `group` step in a batch now takes the next `$N`, as a `create` does, so
  a later step can animate the group: in `[create, create, group, …]` the
  group is `$2`. This renumbers batches that create items after a group:
  in `[create, create, group, create]` the last item was `$2` and is now
  `$3`. Before, a `$N` meant for the group failed with "it has created 2 so
  far".
- An event reaction that shows or hides an item (`on_event_set_visibility`,
  and its `on_enter_` and `on_exit_` forms) refuses `value` and asks for
  `visible`, the field it reads. Before, `{"value": false}` showed the item
  instead of hiding it.
- A PNG, JPG, WebP, SVG or PDF of a scene that is playing is its first frame
  (time 0), the frame a video starts on, and the result says so. Before, it
  was whatever frame playback had reached, so items moved by relations (an
  orbit) were in a different place on every export. `time` still picks
  another moment.
- A closed shape given a `strokeColor` and no fill is drawn as an outline.
  Before, it got the default fill, or the active brand's colour.
- A batch no longer flags `ttl` or `bornAt` on a `line` as a likely typo.
- A line created with `from` and `to` reports where it actually is, and says
  that `position` does not move it: `from` and `to` are canvas coordinates.
  Before, the result reported the position asked for while the line was
  drawn at the top left.
- `pinepaper_transform` `nudge` moves an item the way `pinepaper_modify_item`
  does, so an item with a loop animation keeps its new place, and the
  result no longer reports the move as no change.
- `create_item` documents `properties.id`: an id of your own, so replays
  address the same items. An id with a quote, backslash or line break is
  refused, since later calls could not address it.
- An item id containing a quote no longer breaks `pinepaper_modify_item`,
  `pinepaper_delete_item`, `pinepaper_animate`,
  `pinepaper_keyframe_animate`, `pinepaper_apply_effect` or
  `pinepaper_query_relations`. Before, the call failed with a syntax error.
- The `lane` toolkit adds `pinepaper_event`, for things that happen at a
  set time or on a click (a panel that hides at 3 s), and
  `pinepaper_clear_canvas`, to start over. Its batch description shows how
  to attach an event's reactions and triggers.

## What's new in 1.6.24

### Added

- `pinepaper_pattern`: one stored declaration moves many items, with no
  keyframes on each. `phase_wave` sends a wave through the members, `stagger`
  offsets them in turn. Members are chosen by id, by name pattern or by tag.
  `create`, `modify`, `remove`, `list` and `get` manage patterns afterwards.
- A five-tool toolkit for agents, `PINEPAPER_TOOLKIT=lane`:
  `pinepaper_agent_batch_execute`, `pinepaper_keyframe_animate`,
  `pinepaper_pattern`, `pinepaper_agent_export` and `pinepaper_lint_scene`,
  with descriptions written to be read on their own.
- Batch operations `ring`, `grid`, `orbit`, `stagger` and `patch`.
  - `ring` and `grid` lay out many items in one operation. Each item is made
    the same way `create` makes it and fills the next `$N` slot.
  - `orbit` binds an orbiting item to a centre, making the orbiting item if
    you pass `itemType`.
  - `stagger` plays the same keyframes on several items, one after another.
  - `patch` changes an item by its name.
- Batch operation `timeline`: GSAP-style tweens written as JSON (`to`, `from`,
  `at`, `stagger`, `ease`, `repeat`, `yoyo`, labels), turned into ordinary
  keyframe tracks, so the result exports, saves and edits like hand-written
  keyframes. A tween that cannot be built is refused before anything runs,
  with the path of the bad value. The result says what each tween became.
- `pinepaper_agent_export` returns the saved file's `sha256` and size. When
  the studio reports per-frame hashes, it also returns a `frameDigest`, so two
  renders can be compared in one field (it hashes the frames given to the
  encoder, not the file's bytes or decoded pixels; for bytes see `bitExact`). When `ffprobe` is installed, the saved
  video is checked against what the studio encoded, and any field that
  disagrees is named (`PINEPAPER_FFPROBE=off` turns this off).
- `pinepaper_execute_custom_code` and `pinepaper_agent_batch_execute` return
  the scene lint's warnings (`lintWarnings`), such as a title that runs out of
  the frame. Every failed step is listed in `failures` as
  `{ step, itemId, reason }`.

### Fixed

- An atomic batch that fails removes the items it created, so it can be fixed
  and sent again without making them twice. Changes it made to items that
  already existed are not undone, and the result says what was removed.
- An argument a tool ignores is now also named when it is nested, at its full
  path (for example `keyframes[1].ease`). Keys that a batch operation reads
  directly (`content`, `fontSize`, `x`, `y`, `timeOffset` and the like) are
  not reported.
- No export reports success without a file. Every saved file is read back
  from disk and must exist and not be empty. A failure names its step, the
  path and the reason.
- A batch `modify` or `patch` addressed by a name that several items hold is
  refused, and the result lists their ids. It used to change whichever of them
  was made first.
- Item ids and colours in batch operations are always quoted correctly in the
  generated code.
- `pinepaper_choreograph` with `sound: true` now plays a launch sound at the
  start of a `bounce`, as it already did for a `hop`.
- `pinepaper_emitter` accepts `velocities` and `offsets` written as
  `[{ x, y }, …]` as well as `[[x, y], …]`. Before, the object form was
  dropped and the particles had no velocity. The reply now warns when a
  burst's `count` differs from the number of `velocities`.
- A `letterSpacing` set on a text item in `pinepaper_create_item` or
  `pinepaper_modify_item` is applied. It was reported as ignored at creation
  and only took effect through keyframes.

### Security

- `pinepaper_import_scene` reads only from the working directory, the export
  folder and `PINEPAPER_ASSET_DIRS`, like image and media imports. A path
  outside them gets the same refusal whether or not the file exists, so the
  error no longer shows what is on disk. Restoring a scene that
  `pinepaper_export_scene` saved still works: it saves to the export folder.
- The `pinepaper://docs/readme` resource accepts only a language code after
  the slash (such as `/ja` or `/pt-BR`). Anything else is refused.
- Dependency updates clear published advisories in `body-parser`, `fast-uri`,
  `ip-address`, `hono` and `zod` (now zod 4).
- [SECURITY.md](SECURITY.md) explains how to report a vulnerability privately.

## What's new in 1.6.23

### Fixed

- Every tool now says when it ignored an argument. A top-level argument a
  tool does not take used to be dropped silently, and the call still reported
  success. The reply now names it ("IGNORED ARGUMENTS: … had no effect"), and
  lists it under `_meta["pinepaper.studio/ignoredArguments"]`.
- `pinepaper_keyframe_animate` accepts `mode: 'merge'` (the same as
  `append: true`), which the studio's own warning recommends, on the tool and
  in batch operations.
- `pinepaper_import_image` applies `shadowColor`, `shadowBlur` and
  `shadowOffset`.
- `pinepaper_design_system` `compose`: cyberpunk scanlines are drawn as lines,
  the HUD frame keeps its angled corners, and neon glows carry over to shapes
  and text. Bauhaus and Memphis circles are drawn as circles. Text that lands
  on a shape at a canvas size the style was not laid out for is reported in
  `layoutCollisions`.
- Tool docs give the units for emitter `jitter` and `spin`, say what
  `quality` controls on MP4 and WebM, and say how timing works on an equation
  route in `moves_along_path`.
- `pinepaper_choreograph` anchors each move at where the actor is on the beat,
  not wherever the playhead was left, and a roll on a picture turns by its
  drawn size.
- An equation route in `moves_along_path` keeps its `duration`.
- A radial gradient is centred on the item it fills.
- An export whose platform preset sizes the file differently from the canvas
  says so (`platformSize`, `platform_size_differs_from_canvas`).
- `fillOpacity` is no longer reported as ignored, and tabular figures report
  whether they really applied.

## What's new in 1.6.22

### Changed

- URLs that resolve to a private address are refused. Image, SVG and media
  imports, and `pinepaper_brand_kit` `from_url`, no longer fetch from
  loopback, private, link-local or reserved addresses, or from a cloud
  metadata address. Every redirect is checked the same way. To import from a
  local or LAN dev server, set `PINEPAPER_ALLOW_PRIVATE_NETWORK=1`.
- Local imports are read only from the server's working directory, its export
  folder, and the folders listed in `PINEPAPER_ASSET_DIRS`. Symlinks are
  followed before the check. A path outside those folders is refused, and the
  error names the folder to add.

## What's new in 1.6.21

### New: craft tools

Five tools for textile, composition and interface pieces:

- `pinepaper_draw_weave`: woven cloth as vector threads (plain, twill,
  basket, herringbone).
- `pinepaper_draw_knots`: embroidered French knots, bullion rolls and anchor
  tacks, placed where you say.
- `pinepaper_draw_sashiko`: Japanese running-stitch patterns (seigaiha,
  asanoha, hishi, kaki no hana) on ground cloth.
- `pinepaper_draw_subdivision`: Mondrian, Swiss, Bauhaus and minimal
  rectangle compositions, repeatable by `seed`.
- `pinepaper_ui_kit`: a phone lock screen with notifications that stack in
  and a prompt that types, plus notification, prompt box, toggle, ad and
  calendar cards. It draws in your active `pinepaper_brand_kit` brand, set in
  Geist.

Each one fills the canvas you have, and draws ordinary items you can select
and edit.

### New: hand-drawn lines

`pinepaper_hand_drawn` gives a path a hand-drawn look. `sketchy` roughens and
bows its outline, repeatable by `seed`. `reveal` draws the stroke on over
`duration` seconds, alongside any keyframes the item already has. For a line
that boils from frame to frame, it points you to `pinepaper_design_medium`
ink.

### New: pen figures

`pinepaper_pen_figure` draws a mathematical figure with a pen: the tip travels
a Lorenz attractor, a Lissajous curve, a Hilbert curve or a harmonograph, and
the ink appears behind it, in the editor and in every export. `action: 'list'`
returns the catalogue. A figure is fitted into the box you give it, so it is
the same figure on any canvas size.

### Fixed

- `shader` and `field` items from `pinepaper_create_item` draw in the studio
  and in every export, not only in a cloud render. The note and export
  warning that said a local export shows a flat plate are gone.
- Text accepts `text` for `content` and `textAlign` (or `align`) for
  `justification`, in `pinepaper_create_item`, `pinepaper_modify_item` and
  batch creates.
- `pinepaper_agent_batch_execute` reads `color`, `text`, `x` and `y` written
  directly on an operation. Its `keyframe_animate` refuses an item that is not
  on the canvas, and takes `append`, `timeOffset`, `clipInPoint`,
  `clipOutPoint` and `timeUnits` with the same meaning as
  `pinepaper_keyframe_animate`.
- A radial gradient is centred on its item.
- `pinepaper_choreograph` holds the actor still until its first beat, and no
  longer calls a move off screen because the canvas is unbounded.
- `pinepaper_morph_sequence` hides the shapes it makes as references, and
  `pinepaper_physics` `add_body` looks its item up the way the other tools do.
- A `$N` that reaches past the items a batch has created fails and names the
  id the previous batch gave it; a standalone `$N` resolves to the last
  batch's item.
- Keyframing `letterSpacing` reports that it is not animatable, rather than
  succeeding with no effect.
- `pinepaper_create_item` reads a numeric `lifetime` as `ttl`, also when
  `bornAt` is given beside it.
- Several `keyframe_animate` operations on one item in a batch merge into one
  track that carries every property at every key, so one operation's key no
  longer breaks another's motion.

## What's new in 1.6.20

### New: make anything act

`pinepaper_choreograph` turns a list of beats into a performance for any
item: pop, drop, hop, bounce, roll, fly, peek, shake, squash, enter and exit,
each with anticipation, squash and stretch, and a settle. The item stays on
its ground line while it squashes. `sound: true` puts a sound on every pop,
launch and landing, quieter as the bounces shrink.

### New: sounds on events

A click can play a sound (`on_event_play_sound`), an event can fire at set
times (`pinepaper_event` `at`), and a scene chain can put a sound on every
cut (`cutSound`).

### New: looks

`pinepaper_look` restyles one item or the whole scene as a named look, such as
8-bit, blueprint, ink sketch or print halftone. Ids, animation and relations
are kept, and it can be removed exactly. Each look carries the engine's own
grade of how convincing it is, and a weaker one is reported as an
approximation.

### New: original characters

`pinepaper_original_character` builds a character from a base (person, robot,
cat, bird, blob) and a variant: palette, hair, eyes, accessories, proportions
and a look. It can generate a whole cast from seeds, and the characters can
look at the cursor, react to events and turn when dragged.

### New: one element, many states

`pinepaper_morph_sequence` morphs one element through a series of shapes with
no cuts, and can move the camera and place a sound on the same timing.

### New: a brand every beat inherits

`pinepaper_brand_kit` `set` applies a kit and makes it active: every shape
and text created afterwards takes its colours and fonts unless the call says
otherwise.

### New: particles and drawing that survive a save

`pinepaper_emitter` makes confetti bursts and trails as a saved, frame-exact
item. `pinepaper_render_hook` adds custom per-frame drawing that a saved
scene carries. A full `pinepaper_export_scene` names anything it cannot save.

### New: numbers that count

A text item takes a `counter`: a KPI rolling from 1.67% to 5.58%, a year
counter from 30,000 BCE to 2026, a timer. It is exact on every exported
frame, and its width stays steady while it counts.

### New: overlays, step timing and hold keys

`create_item` and `modify_item` take `screenSpace` (an overlay that stays
fixed while the camera moves) and `stepTiming` (animate on twos).
Keyframes take `interpolation: 'hold'` for a cut with no in-between.

### Changed: no silent success

A call that reports success but changes nothing now says so in its result,
and a call that names an item that is not on the canvas fails. The tool
descriptions point models to the highest-level tool first instead of a
background generator with simple shapes.

### Fixed

- `pinepaper_import_mermaid` returns the canvas ids of the shapes it drew, so
  `pinepaper_auto_layout` can move them.
- A refusal now carries the studio's own reason, such as a misspelt property
  and the one it meant.
- `pinepaper_image_filter` documents the watercolour and painterly filters
  for photos, and reports a refused filter as a failure.

## What's new in 1.6.19

### New: save a scene and restore it

`pinepaper_export_scene` takes `full: true`: it saves a restorable project
file (animation, relations, rigging, scene chains) and returns its path.
`pinepaper_import_scene` restores it. Both report counts of items, animated
items, keyframes and relations, so you can check nothing was lost. Without
`full`, `pinepaper_export_scene` returns a summary for inspection, and now
says that it cannot be restored.

### New: put your UI on a screen in a photo

`pinepaper_place_on_surface` places a design onto a phone, monitor or
billboard in a photo: fitted to the screen's perspective, with a hand in front
of the screen kept in front, and a little glare and light spill. It finds the
screen itself, or takes its four corners. The result becomes part of the photo,
so zooms and camera moves carry it.

### New: one scene, six styles

`pinepaper_styled_scene` draws a whole animated scene in one call: paper
cut-out, ink, watercolour, 1-bit dither, flowing contours or ASCII broadcast.
The composition can be changed (sky, hills, river, camera, colours), and
calling it again with another style redraws the same scene in the new look.
Export it for the length the result reports.

### Changed: for services that run the steps later

A host that records each canvas step and runs it at render time can pass
`deferred: true`: the agent is then told the step was recorded, rather than
handed a script to paste. Whenever the server hands back code instead of
running it (deferred, or `--mode code`), the code travels in
`_meta["pinepaper.studio/code"]` for the host to record.

### Changed: tool results report where their time went

Every result carries `_meta["pinepaper.studio/timing"]`: the whole call, and
the studio's share of it, for tracing slow requests.

### New: light the 3D world, brush strokes, shader graphs

`pinepaper_relight` lights the 3D world layer with up to eight point and
directional lights. The lighting shows in the preview and in PNG, PDF, MP4
and WebM exports, and the reply says how much time it adds to an export.
`pinepaper_shader_graph` runs node graphs (relighting, depth of field, bloom)
over an item or the whole scene. `pinepaper_design_medium` gains
`sdf_stroke`, a smooth pressure-sensitive brush stroke from a list of points.

### New: handwriting that writes itself on

`pinepaper_text_style` cursive takes `animate: true` and writes the words on
over `duration` seconds, with no keyframes to add. A `nib` chooses the pen:
`'broad'` for calligraphic thick and thin strokes, `'monoline'` for one even
line. Unknown cursive options are now refused rather than ignored.

### New: ink and charcoal on what you already drew

`pinepaper_design_medium` `apply` with `medium: 'ink'` or `'charcoal'`
restyles an existing stroke, title or group in place, with a hand-drawn line
that boils. The item keeps its id, animation and relations.

### Changed: asset search uses Iconify and Font Awesome

`pinepaper_search_assets` no longer searches SVGRepo or OpenClipart. Neither
answers automated searches any more, so they returned nothing. Asking for
either by name, or importing one of their asset ids, says so.

### Fixed

- `pinepaper_add_filter` offers every filter the studio has, including dither,
  CMYK and dot halftones, edge detection, HSL and colour tint, each with its
  parameter ranges.
- Maps: a highlight takes the colour you give it, and `opacity` tints the
  land. Highlight, colouring and `get_highlighted` report the regions that
  were actually coloured and name any that are not on the map;
  `get_at_point` returns the region under a point; `add_marker` adds the
  marker it reports.
- `pinepaper_agent_start_job` fixes an unbounded canvas at the size it
  reports, so a PNG export is the full canvas rather than a crop of the
  artwork.
- Tool descriptions at every level quote counts and action lists that match
  the tools.

## What's new in 1.6.18

### New: spring easings, the standard easing set, and custom curves

Keyframes take three spring easings: `spring` (settles with no overshoot),
`springSnappy` (quick, one small overshoot) and `springPlayful` (bouncy, a few
visible wobbles).

The standard easings are here too: sine, quad, cubic, quart, quint, expo,
circ and back as `easeIn…`, `easeOut…` and `easeInOut…` (for example
`easeOutExpo`, `easeInOutQuart`), plus in and out bounce and elastic.
`pinepaper_get_available_easings` lists every name.

`pinepaper_keyframe_animate` and `pinepaper_camera_animate` also take a custom
cubic-bezier `[x1, y1, x2, y2]`: x within 0..1, y may go outside it for
overshoot.

Every easing renders exactly in video, GIF and APNG. Lottie and CSS get the
closest single curve, so `springPlayful` loses its wobble there and the in-out
quart, quint, expo and circ curves are within a few percent.

### New: look at your own animation

`pinepaper_capture_frames` takes `sheet`: many frames tiled into one small
image, saved to a file, with a rubric to score it against (hook, phone
readability, motion, variety, composition, brand, sound sync). Choose the
frames by time, every N seconds, a strip around a moment, or the loop's last
frame beside its first. Tiles are 360 px wide by default, the width of a
phone.

### New: make one like this

`pinepaper_media` takes `analyze_reference`: give it an uploaded reference
video and it measures the format: where it cuts, how long each shot runs,
each shot's colours, how fast it opens, and its beat. `remake_from_reference`
then builds a new piece on that structure in your own words. Nothing of the
reference's footage, words or sound is copied.

### New: start from the real brand

`pinepaper_brand_kit` takes `from_url`: give it a product's site and it saves
screenshots and the logo, and proposes a brand kit from the colours and fonts
the site actually uses, ready to review and apply. The site is read in a
separate browser context; your canvas is not touched.

### New: watercolour, oil paint and cut paper

`pinepaper_design_medium` takes `apply`: render any shape in watercolour, oil
paint, cut paper, thread or hatching, with that medium's own options. A medium
the studio cannot make, or one that is a brush rather than a fill, is refused
with the reason.

### New: motion blur

`pinepaper_agent_export` takes `motionBlur` for MP4 and WebM: each frame is
rendered several times across the shutter and averaged, so fast movement
smears the way it does on camera instead of strobing. It multiplies render
time; `estimateOnly` reports by how much before you commit to it.

### Changed: plan generations before paying for them

`pinepaper_generate` and `pinepaper_generate_estimate` now tell agents to plan
the whole timeline and price the whole plan before the first paid call, to
reuse images already generated, and to pick video lengths the model supports
rather than generating long and cropping. `pinepaper_beat_cuts` treats a
generated song as the backbone of the edit, used whole.

### Fixed

- The scene validator no longer flags valid easings as unknown.
- `pinepaper_agent_export` always saves PNG, JPG and WebP to a file and
  returns its path. Small images used to come back inline as base64, which
  could exceed a client's response limit.
- `pinepaper_execute_custom_code`: when the code fails part-way, the items it
  created are removed, so the scene is not left half-built. The error says
  what was removed. Edits to items that already existed are not reverted. The
  4-second loop limit is this tool's, per call: split long work across several
  calls.
- `pinepaper_design_medium` `apply_thread`: the spine points format is
  documented (`{x, y}` or `[x, y]`).
- `pinepaper_world3d`: colours take hex (`"#03050c"`) everywhere: the world's
  sky, fog, light and ground colours, and material and light colours. A
  refused `configure` now says why, naming the key. `ground_height` takes
  `{x, z}`. `create` lists the configurable parameters by name.
- A browser session lost while idle recovers by itself: `pinepaper_refresh_page`
  and every other tool relaunch the browser when no page answers, restore the
  canvas size, and say in the result that the canvas was reset.
- `pinepaper_world3d` `extrude_path` takes `upright` (stand a drawing up, like
  a sign) and `placement` (`centered`, the default, stands the mesh on the
  ground at the point you give). JPG and WebP stills of a 3D world scene show
  the world rather than a white frame.

## What's new in 1.6.17

### New: tell an agent "at 4 s, make it orange"

`pinepaper_modify_item` takes `atTime`: the change is written as a keyframe at
that moment, the same as dragging with auto-key on, eased from the previous
value and without disturbing the rest of the animation.
`pinepaper_query_mutations` shows a property's values over time.

### New: cuts on the beat

`pinepaper_beat_cuts` analyses a music track, fits a beat grid and returns cut
points on every beat, every bar or every N beats — and can split a clip at each.
When the tempo is uncertain it says so and lists the likely alternatives;
`bpm` or `bpmHint` settles it.

### New: exact frame counts, and larger canvases

- `pinepaper_agent_export` takes `frames` for an exact frame count (a duration
  rounds up), for segments that must line up.
- Canvases up to 16384 px per side, for digital out-of-home and projection;
  above 8192 the result notes that Safari and iOS may not manage it.
- `pinepaper_import_image` takes `maxEdge` (or `'native'`) and `nativeSize`, and
  says when the studio stored an image smaller than its source.
- `pinepaper_media` `upload_video` takes `fit` (`contain`, `cover`, `none`), and
  `scale` is documented as relative to it.

### Changed: exports say more about what they produced

- When an MP4 cannot be made at the requested size, the file is named by what it
  is (WebM) and a warning says why.
- A video whose animation did not play, or whose encoder froze, is flagged.
- Asking for ProRes or HAP explains the route that works (a PNG sequence).
- Frame captures, region stills and flash checks wait for video on screen, and
  report whether they could.
- The engine's structured warnings reach the caller whole.

### Fixed

- `pinepaper_accessibility_check` judged text only at the current playhead, so
  timed captions could pass unchecked; it now samples the timeline, and says
  when no text was visible rather than passing.
- `pinepaper_agent_export` accepts `fps` and `scale` for APNG.

## What's new in 1.6.16

### New: video editing on the timeline

`pinepaper_media` gains `split` (cut a clip in two at a time),
`add_transition` (a crossfade or a dip between two clips that meet), and
`set_clip` with `timeOffset` to move a clip, not only trim it. Uploads take
`atPlayhead: true` to start at the current playback time. A studio that cannot
do one of these says so rather than reporting success.

### New: AI image generation (beta)

`pinepaper_generate` creates images with AI models in the PinePaper cloud and
can place the first one on the canvas; `pinepaper_generate_estimate` prices a
request and lists the models, free. It is charged per image, needs a service
account key (`PINEPAPER_API_KEY`), and the cloud decides which accounts may
generate — when it refuses, the tools give its reason, and nothing is charged.

Words are never drawn by the model: pass them as `input.text` (headline,
subhead, caption, call to action, label) and they are added as real, editable
PinePaper text over the image, laid out inside the title-safe area and given a
dark backing only where the image behind them is too bright to read.

### New: add to an animation instead of replacing it

`pinepaper_keyframe_animate` takes `append: true` to add keys to an item's
existing animation — a button press after an entrance. Without it, a second
call replaces the animation, and the result now says when that happened.

### New: byte-identical exports

`pinepaper_agent_export` takes `deterministic: true` for MP4 and WebM: the same
scene gives the same file, so exports can be checksummed or cached by hash. If
a run could not be pinned, the result says not to rely on the hash.

### Fixed

- `pinepaper_import_asset` with a `url` failed on every call after fetching the
  file successfully.
- `pinepaper_sound` `render_soundtrack` timed out on longer soundtracks; it now
  has the same time budget as other exports.
- `pinepaper_audio_beats` answered success with no result for larger audio, and
  could not read a local file path. Both work now.
- `pinepaper_camera_animate` without keyframes failed with a raw JSON error; it
  now says what `keyframes` needs.
- `pinepaper_precomp`: `create` returned an internal id that no tool accepted,
  and `add` / `remove` could not work at all. All three now round-trip the
  precomp's item id, and a failed `remove` is reported.
- `pinepaper_media` `set_time_remap`, `speed_ramp`, `match_cut` and the track
  matte actions accept the media id that upload returns, as documented.
- `modify_item` `content` on text whose content is keyframed now warns that the
  keyframes override it.
- Exporting a landscape canvas for a portrait platform (TikTok, Stories) — or
  the reverse — is a fidelity warning with the fix, not only a note.

## What's new in 1.6.15

### New: the PinePaper mark

The "origami pine" is the new PinePaper mark. The package now ships it as its
icon (`icon.svg`, `icon.png`), and MCP bundle hosts that read `manifest.json`
show it.

### New: transparent WebM

`pinepaper_agent_export` with `format: "webm"` takes `transparent: true` (and
`alphaQuantizer`, 0–63) for a video with a real alpha channel, where the studio
supports it. The result confirms the alpha stream; if none was written, the
result says so instead of handing back an opaque file.

### New: fonts in multi-page PDFs

A PDF deck (`pdf.pages`) embeds the scene's fonts for its searchable text layer
and reports them in `result.pdf.fonts`. On studios that support it, each page
gets its own scene's fonts. Text hidden at the moment of rendering (outside its
`bornAt` / `ttl` window, or invisible) is named in the result, since it is in
neither the picture nor the text layer.

### Fixed: `npx` setups could never execute in a browser

Puppeteer is an optional install, and under `npx` a separate `npm i puppeteer`
is not visible to the server. The README's new **Quick start** gives the `npx`
configuration that includes it; the error message leads with the same
advice.

### Fixed: text-only properties on shapes

`fontWeight`, `strokePosition` and other text-only properties passed to a
non-text item are reported as not applied again.

## What's new in 1.6.14

Many of the features below rely on newer studio capabilities. Where a studio
lacks one, the result says so — the call never quietly claims what it could
not do.

### New: ads, variants and broadcast deliverables

- **`html5-ad`** export: a display-network zip (`index.html` with the
  `ad.size` meta and a `clickTag` click target — the whole ad or a CTA's box)
  plus a backup PNG beside it. The result checks the zip against a size budget
  (`ad.maxBytes`, default 150 KB) and lists any external requests.
- **`playable`** export: a single-file MRAID playable whose CTA
  (`ad.ctaItemId`) opens the store link through `mraid.open`, leaving the rest
  of the ad interactive.
- **`pinepaper_render_batch`**: one creative per row of data — each row's item
  changes or template params, then an export — with per-row files, warnings and
  failures.
- **`scc`** captions: CEA-608 (broadcast) from the same timed text as SRT / VTT,
  with notes on anything cut, dropped or timed late.
- **`pinepaper_accessibility_check`**: text contrast (WCAG AA) and flashing
  (more than three flashes a second) as a quick screen before delivery.

### New: text that fits its box

- **`fit`** on text (`create_item`, `modify_item`, batch):
  `{maxWidth, maxHeight?, minFontSize?, maxFontSize?, wrap?, hold?}` sizes the
  text to the box, and later content changes refit it — the variant /
  translation workflow. It holds the anchored edge (`top-*` holds the top);
  `fit: null` stops fitting. The result's `textFit` gives the size, line count
  and whether it fits.
- **Overflow in every export.** `fidelity` lists `text_overflow` for text past
  its box or off the frame — the check to run before rendering a batch.
- **`direction`** (`auto` | `ltr` | `rtl`) for Arabic, Hebrew and other RTL
  paragraphs; `auto` is reported with the way it resolved.
- **`tabularFigures`** for counters and prices that should not jitter, and
  **`strokePosition: 'outside'`** for thick caption outlines that keep the
  letterform.
- Weight, italic, line spacing, and fonts from the catalogue or Google Fonts
  (`pinepaper_font` gained a `load` action) now reach the text, loaded before
  it is drawn.

### New: export formats and controls

- **`apng`** — animation with full transparency, for overlays and stickers.
- **`jpg` / `webp`** stills for byte-budgeted ad specs; **`srt` / `vtt`**
  captions from the scene's timed text; **multi-page PDF**, one page per saved
  scene, with a searchable text layer and print options (paper
  size, orientation, bleed, trim marks, dpi).
- **`region`** exports a part of the canvas — carousel slices, sheets of cards.
  A cell leaves out a neighbour's overflowing items and names the items that
  cross its edge.
- **`time`** renders a still at a chosen moment rather than wherever the
  playhead is.
- **GIF** `loop` play count and a `maxBytes` budget (re-encoded smaller, with
  each attempt reported).
- **Broadcast MP4** — `broadcast: true` (BT.709, limited range, constant
  bitrate), `bitrate` / `minBitrate`, and `broadcastHeadroom`. The result
  reports the achieved bitrate and the measured luma; when the file would fail
  broadcast QC, `fidelity` says so and gives the command that fixes it.
- **NTSC rates** (29.97, 59.94, …) with a note when a duration overruns at
  them, and a warning when H.264 rounds an odd side up by a pixel.
- New platform presets `print-a4-landscape` and `print-letter-landscape`.

### New: tools and parameters

- **`pinepaper_lasso`** gained `cut`: cut a subject out along a polygon, no custom code.
- **Generator regions** can be shaped (rounded rect, ellipse, circle, polygon,
  star, or an existing path) and named with `region.id`; the same generator in
  several boxes gives several instances.
- **`modify_item`** takes `skewX` / `skewY` and an affine `matrix` (mockups).
- **Pixel-art rasters** (`smoothing: 'off'`), a **globe `disable`** action,
  **keyed audio gain**, and **widget HTML** `lang`, `dir` and `alt`.
- `bornAt` / `ttl` now work as a visibility window in local renders, so shots
  hand over cleanly on the boundary.
- `serverInfo.version` names the exact build (`1.6.14+<sha>`).

### Fixed: properties that were silently ignored

`create_item` and `modify_item` now name any property they could not act on,
with a suggestion for common misspellings. Beyond that, these used to be
dropped and now work: no-fill (`null` / `'transparent'` / `'none'`), dashes,
caps and joins on every shape, `color` on closed paths, a top-level `anchor`,
path coordinates kept when no position is given, mesh colour on 3D shapes,
`template_params` naming undeclared params, chart data in the documented
shape, and gradients that cannot be read (now refused, not drawn as nothing).

### Fixed: tools that reported success for the wrong thing

- Batch create / modify / execute now behave exactly like their single-item
  tools, with one undo step per batch.
- `moves_along_path` follows the path you name (or refuses); relations to an
  id not on the canvas are refused.
- Uploaded media: the id you are given is the one other tools accept, audio
  levels reach the mix, `data:` and server-side URLs upload in production,
  and clearing the canvas removes uploaded media too.
- A platform preset no longer stretches a canvas of another aspect ratio.
- `camera_animate` no longer claims pitch / yaw as 3D perspective, and its
  `duration` is optional.
- Nine tools' published schemas disagreed with what they accepted; a guard
  now keeps them in step.

### New: a whole music bed in one call

`pinepaper_sound` gained a `sequence` action taking `[{t, spec|preset, note?,
duration?}]`. Every cue used to be its own call — a 112-cue bed cost 112 round
trips — and nothing about the work needed one each. Failures come back by
index, because a bed where three of a hundred cues didn't sound is neither a
success nor a failure.

### Fixed: create_scene drew the wrong shape for six of its ten types

It built shapes itself instead of asking the engine — a hand-written branch per
type covering circle, rectangle, star and text, and **a 30px circle for
everything else**. So `ellipse`, `triangle`, `polygon`, `path`, `line` and
`arc` silently came out as a small blue circle, and any property that branch
didn't name was dropped (which is why an ellipse ignored `width`/`height` while
the same values worked through `agent_batch_execute`).

It now creates items the same way every other tool does, so all 28 item types
work, along with every property they accept. Two related corrections: scene
relations accepted 8 types while the catalogue documented ~90 — following the
documentation failed validation — and scene animations gained `startTime`, so a
scene can be staggered instead of everything moving from frame zero.

### Fixed: layered-character import described the wrong manifest

The docs implied a `layers[]` array; the engine reads `info.parts` keyed by tag.
An array imports nothing. The description also implied `pinepaper_animate`
could blink — only an `expresses` relation drives blink/smile/talk, and asking
`animate` for it is a silent no-op.

### Fixed: PDF export failed on every scene

`pinepaper_agent_export` with `format: "pdf"` died with "parameter 1 is not of
type 'Blob'" — an error naming `FileReader` and nothing about PDFs. The engine
resolves a record `{blob, width, height, format}` and this passed the whole
record where a `Blob` was expected. It now accepts either shape, reports the
page geometry the record carries, and when something really is not a file it
says so about the PDF rather than about `FileReader`.

### Fixed: the validator's own findings were being swallowed

`pinepaper_validate` answers `{success: true, ok: false, diagnostics: [...]}` —
the call worked and the *scene* has problems, which is the whole point of the
tool. An internal guard treated `ok: false` as a tool failure, so the result
became "the studio reported failure without naming a reason" and the
diagnostics were discarded. A refusal that carries diagnostics now names them.

### Changed: export fidelity is always reported

It used to appear only when there was something to lose, so that an empty list
could not be misread as "this format is lossless". That traded one misreading
for a worse one — you could not tell "checked, nothing lost" from "never
checked". All three states are explicit now, and the caveat lives in a note
rather than in the absence.

`pinepaper_agent_export` also points at `pinepaper_capture_frames` as the cheap
way to confirm a scene is actually moving **before** committing to a render.

### Fixed: documentation that described the wrong contract

- **`solveOde` state variables are positional** — `t`, `y0`, `y1`, `y2` …
  matching `initialState`. There is no `x` or `y`, so the natural way to write
  a Lorenz system failed with "Undefined symbol y". The working form is now in
  the description.
- **`moves_along_path` with `params.equation`** only works on the relation's
  signal path. Easing `bounce` is piecewise and leaves that path, which
  silently discards the equation and leaves the item where it started.
- **`grid.blocked` in `pathfind`** is a **mask**, one entry per cell, not a
  list of blocked indices. Both are arrays of numbers, so the wrong one used to
  produce a plausible "no path" instead of an error; the length is now checked.

## What's new in 1.6.13

### Fixed: WebGL was switched off, so every shader feature silently did nothing

The browser was launched with `--disable-gpu`, carried in as a headless
convention. With it, `webgl1` and `webgl2` both report **false** in the page —
so `pinepaper_world3d`, `drawShaderArt`, `drawFormulaArt` and every shader aura
(`liquid_metal`, `caustics`, `heatmap`, `gem_smoke`, `electric_arc`, `vortex`)
could not run. Worse, some of them reported `success: true` and rendered
nothing.

The flag is gone, so Chrome uses the real GPU where there is one, and
`--enable-unsafe-swiftshader` covers machines without: Chrome no longer falls
back to software GL on its own, so without it a headless server gets no WebGL
at all rather than a slow one. Measured on the same machine, only the flags
differing: false/false before, WebGL 1 and 2 both available after.

### Fixed: sixteen parameters that were accepted and then ignored

A stress-test pass across six designs found the same failure repeatedly — a
parameter the schema takes, validates, and drops before it reaches the engine.
All of them now either work or say why not:

- **Choropleth maps** rendered near-black: `colorScale: "greens"` was sent
  where the engine indexes a two-stop `['#from', '#to']` ramp, so it indexed a
  string. `minValue`/`maxValue`/`showLegend` weren't mapped either.
- **Region highlights** came out default blue — the colour was stripped, and
  the engine reads `style.fill`.
- **`pinepaper_map load`** documented an `options` parameter the schema threw
  away, so `{style: "dark"}` never arrived.
- **Mask keyframe `time`** was capped at 0–1 while the engine reads **seconds**
  — a keyframe at 2.0s was a validation error.
- **Animated masks (mode 3)** passed the animation preset where the mask
  *shape* goes, so the keyframes drove the wrong geometry.
- **Sound cues** needed two calls each because `visual.startTime` was stripped;
  one call places a cue now.
- **`text_effect`** gained `startAt` and `hideAfter` — every effect played from
  t=0, so in a multi-shot video they all fired on the opening frame.
- **`import_asset` by URL** is implemented rather than refused.
- **`drawShaderArt`** documented `fragmentSource` without mentioning that it is
  ignored unless you pass `preset: "custom"`, and that the shader is GLSL ES
  3.00 (`in v_uv` / `out outColor`), not `gl_FragColor`.
- **Asset search** showed `[object Object]` as the author, and claimed
  "Various Licenses" for icons whose licence it had simply failed to read.

Where the engine genuinely cannot do the thing, the tool now refuses by name
instead of accepting the parameter and ignoring it: right-to-left text has no
engine support, and a connector id you supply is dropped by the engine, so the
result tells you which id you actually got.

### Fixed: one 3D colour broke every export in the session

`pinepaper_world3d add_object` with `color: "#ef4444"` reported success and
then made **every later MP4 export fail** with a WebGL error, because the
colour goes to a shader uniform that needs three floats. Hex is what every
other tool here takes, so the conversion happens for you now — as does
`[255, 0, 0]`, the other common form.

### Fixed: an unknown item id reported success

`pinepaper_keyframe_animate` on an id that doesn't exist returned success and
animated nothing — the engine warns through a console this tool cannot read.
It now refuses and names the id.

### Fixed: photos could not be imported from a URL at all

1.6.12 stopped an imported image from tainting the canvas, and in doing so made
URL imports impossible on pinepaper.studio. The studio sends
`connect-src 'self' …`, so the page may not fetch any third-party host — the
old code got around this by *loading* the image instead, which is exactly what
tainted the canvas.

The fetch now happens in the MCP server, which has no such restriction, and the
page is handed a `data:` URL. Nothing to fetch, nothing to taint, and the
picture actually arrives. `pinepaper_import_svg` resolves its document the same
way, so embedded remote images are kept rather than dropped.

Large photos are handed over **beside** the generated code rather than inside
it. A 3000×800 image inlined as a data URL made ~630KB of JavaScript, which the
engine's code governor could not rewrite — it gave up and took the return value
with it, so the import reported success with no item id while smaller photos
worked fine.

### Fixed: the caption system was invisible to the agents told to use it

`pinepaper_text_style` and `pinepaper_execute_custom_code` were callable but
absent from `tools/list` in the default toolkit — while `pinepaper_text_effect`,
`pinepaper_design_medium`, `pinepaper_keyframe_animate` and
`pinepaper_execute_generator` all tell an agent to use them. So the whole
15-style caption system was reachable only by someone who already knew the name.
Profiles filter by tag, so these fell out because of the group they belong to,
not because anyone decided they were unnecessary.

The default toolkit now lists everything its own descriptions point at, and
`pinepaper_text_style` accepts `list` as well as `list_styles`, because
`pinepaper_text_effect` spells the same action `list`.

Its description also now carries what a real render found: over photographs,
pass a palette — `chrome`, `cutout` and `glitch` are off-brief at the default
and `neon` needs one on dark images — and `glitch` at 80px monospace overflows
a 1920 canvas at 36 characters.

### Fixed: exports sized by the renderer instead of by your request

Three tools reported a pixel count that came from how the browser happened to
be rendering, not from what you asked for:

- `framing: "camera"` produced **2234×1472** whatever the canvas was — a
  1920×1080 board and a 3840×2160 board both landed there.
- `format: "png"` ignored `platform` completely: both `youtube-thumbnail`
  (1280×720) and `auto` on a 1920×1080 canvas returned **3000×1688**, which is
  the board scaled by 150/96 DPI.
- `pinepaper_agent_end_job` reported the canvas as 2233×1472.

None of those ratios is the device pixel ratio, so the number could not be
divided back out afterwards — which is why it forced ffmpeg and `sips`
workarounds rather than a quick correction. All three now read the canvas size
you set, and PNG reports the dimensions it actually produced.

### Fixed: `size` on an effect is a multiplier, not pixels

Every effect scales from the item's own bounds and `size` multiplies that, so
`size: 30` asks for a disc thousands of pixels across and gets one, reporting
success. Typical values are 1.5 to 3. The parameter was not in the tool's
schema at all, so "pixels" was the only natural reading; it is documented now.

### Fixed: cutout styles and the lasso called into nothing

`pinepaper_cutout_style` called `app.imageTools.applyCutoutStyle`, which has
never existed — so it reported success with the real error nested inside. It
now uses the engine's actual cutout API and resolves the item id first.

`pinepaper_lasso` has no headless form at all: the lasso is a mouse tool whose
extraction is driven by strokes a user draws. It now says so and points at
`pinepaper_extract_object`, instead of failing with
`undefined is not a function`.

### Fixed: results that were too big to read

An error carried the whole generated script in its details — ~12KB of
JavaScript in front of a one-line failure. It now carries the script's size and
a switch (`PINEPAPER_ECHO_CODE=1`) to get it back.

`pinepaper_agent_end_job` returned a 263,000-character screenshot inline, which
is over the tool-result limit of the clients reading it, so an agent could not
read its own verification step. The threshold for saving to a file instead was
set against the bridge's limits rather than the caller's, and is now low enough
that this cannot happen.

### Fixed: map tools that called into nothing

Nine tools called engine methods that have never existed on any studio —
`pan_map`, `zoom_map`, `export_map`, `add_map_labels`, `animate_map_wave`,
region-at-point, history `get_state`, `trigger_action`, and the relation lookup
used by scene analysis. The last one was the quiet one: it was guarded, so it
never threw — it just reported every scene as having **no relations**, always.

Where the engine has the same capability under another name, they now call it.
Where it has no such capability at all — there is no lat/lon pan, no numeric
zoom level, and no region hit test — the tool now says so by name and points at
what does work, instead of failing with `undefined is not a function`.

## What's new in 1.6.12

### Fixed: images could not be imported at all

Two separate bugs meant no photo could be placed into a scene over MCP.

`pinepaper_import_image` failed on **every** URL with a syntax error before it ran — an apostrophe in one of its own error messages closed a string early. And `pinepaper_import_svg` with an external `<image href>` reported success, created nothing, and then broke **every later export** in the session with "Tainted canvases may not be exported", including scenes that never touched the image; only a page reload recovered it.

SVGs now have their remote images fetched and inlined before importing. One that can't be fetched has its element removed and the removal named in `imageWarnings` — a missing picture is visible and recoverable, a tainted canvas is neither.

### Fixed: parameters that were accepted and then ignored

A tool that takes a parameter, validates it, and drops it is worse than one that refuses it, because the caller has no way to tell. This release removes every instance found:

- **Ellipses** took `radiusX`/`radiusY` — the pair documented in this package's own examples — and built the default size instead. They now map to the axes the engine reads.
- **`pinepaper_stick`** accepted eight: `propSide: 'right'` put the prop in the *left* hand (the engine compares against `'L'`/`'R'`), `walk: true` walked nowhere, expression beats keyed `name` were dropped entirely, and `facing` did nothing on a figure — it is now refused by name rather than ignored.
- **`pinepaper_load_map`** accepted seven the engine never reads. Style keys nest under `styles` and are spelled differently there; `enableHover`/`enableClick` are `interactive`/`selectable`.
- **`hoverStroke`** was documented by the engine and implemented nowhere; it now reaches the renderer.

`pinepaper_agent_end_job` also reported the canvas as **2233×1472** for a 1920×1080 artboard — it was reading the backing store, whose ratio to the artboard is not the device pixel ratio and so cannot be divided back out. It reports the artboard now.

### New: `anchor` — say which corner your x/y meant

Position has always been the bounding-box **centre**. Anything that computed a layout box authored the **top-left**, so passing those coordinates displaced every item by half its own size. `anchor: 'top-left'` (also `top-right`, `bottom-left`, `bottom-right`, `center`) states which corner you meant, applied after size and rotation so it uses the item's real box. A misspelled anchor is now refused rather than silently falling back to centre.

### New: figures that act, and exports that tell you what they cost

`pinepaper_stick` gained `gait` (9 named walks — `trudge` leans away from where it's going, `sneak` crouches), `poses` as a track over time, and named `sequence`s. Every valid name is read from the engine's own kit, so the list cannot drift.

Exports now report what **this scene** loses to the format you chose — a PNG of an animated scene is one frame, a GIF drops the soundtrack — on both `estimateOnly` and a real export. It appears only when there is something to lose: its absence is a statement about your scene, not a claim that the format is lossless.

### Fixed: discovery

`pinepaper_list_generators` reported **3 generators when the engine has 74**, and dropped the parameters it promised to list. The batch tool advertised 15 of those 74, so 59 working generators were invisible to anyone reading it. All lists now come from one source.

Loading a template that carries clipped character parts now warns when the studio dropped them, and says not to save over the template — the file is still intact until you do.

### Documentation: shapes described a fraction of what they accept

`triangle` was documented as taking `color` and nothing else, while the engine accepts width, height, and either `kind` (`'right'`, `'equilateral'`, `'obtuse'`…) or exact interior `angles` and builds the triangle by the law of sines. `polygon` accepts an explicit **vertex list** for irregular shapes. `ellipse` and `heart` were `color`-only. Six of the eight speech bubbles take `cornerRadius`. And **every** item type accepts a `label` — a string, or a full config with position, offset, font and colour — so captioning no longer needs a second call and hand-computed coordinates.

Two silent fallbacks are now stated: an angle set the engine rejects gives you the default isosceles with no error, and the vertex-list polygon uses absolute coordinates and ignores `position`.

### Fixed: exporting without naming a platform ignored your canvas

`platform` defaults to `auto`, but `auto` wasn't a real preset — the lookup fell through to the `web` preset, so an export that named no platform silently rendered **800×600** over whatever size your canvas actually was. Measured: three exports of a 960×540 canvas all came back 800×600, which reads from outside as a dimension mismatch with nothing saying the canvas had been replaced.

`auto` now means the canvas's own size, read at export time, with the preset kept only as a fallback for older studios. Naming a platform still uses its preset exactly as before — and `platform` is no longer required, so you can export at your canvas size without picking a preset that overrides it.

### Fixed: `fps` and `scale` were accepted but undiscoverable

Both parameters worked and were documented in the tool's own text, but were missing from the machine-readable schema — which is the only part a model actually reads. So callers were told to use them and had no way to find them. Published now, along with `quality`'s description admitting that it carries a **frame rate** (15/30/60) as well as compression.

### Three design generators are now included

`device-mockup`, `recursive-subdivision` and `textile-weave` existed upstream but had never been copied into the package.

## What's new in 1.6.11

### Fixed: modifying an item could edit a different one

`pinepaper_modify_item` selected an item by id and then edited *the selection*. When the id didn't resolve, the selection didn't change — so the edit landed on whatever was selected before, and the call reported success. It now addresses the item directly and tells you when the id isn't there. The same bug in `pinepaper_agent_batch_execute`'s modify operation is fixed with it.

### Fixed: display text styles drew in the wrong font

Decorative font files are fetched when you hover the style grid in the editor — a gesture no automated caller makes — so a style asking for one of those faces silently drew a fallback and reported success. Styles now load the faces first, and say so when a face still isn't ready instead of leaving it to be discovered in the export.

### Fixed: importing an SVG by URL

The generated code used a top-level `await` outside an async function, which some studio builds refuse to parse — so the import never ran at all on those. It also now reports why a URL failed: a refused connection, an HTTP status, or a response that's a web page rather than an SVG.

### Fixed: three operations that reported success without doing anything

`set_canvas_size` reported the size you asked for even when the studio refused it — an unknown preset or an out-of-range dimension left the canvas untouched. Scene chains' `toggle_loop` called a studio method that has never existed, so a chain built without looping went on not looping. And `pinepaper_get_items` and friends reported `rotation: 0` for items that are visibly rotated.

### Two styles were missing from the catalogue

`embroidery_tapestry` and `woven_textile` existed in the design vocabulary but not in the list the tools return. The list is now derived from the vocabulary itself, so it can't fall behind again.

### `get_animatable_properties` answers for an item

Pass an `itemId` and it reports what *that* item can animate, from the studio's own table — including which properties are **discrete**. `content` and `blendMode` hold their value until the next keyframe rather than blending toward it, and treating `content` as tweenable is what makes a word cascade land half a beat early. Without an `itemId` it still answers the older mask-type question.

### Custom generators, and what registering an item buys you

The tool descriptions now explain the draw contract: you can define a generator as an app method through `pinepaper_execute_custom_code` and invoke it with `app.executeGenerator`, with no registration step at all.

More importantly they explain the decision that registration *is*. `app.registerItem(item, type, props)` is what makes something editable — the person using the studio can click it and change its colour, and tools can modify, animate, keyframe and relate it. An unregistered path is pixels: it renders and exports identically and can never be touched again without redrawing. Built-in generators register some of what they paint and not the rest — `drawSunsetScene` 6 of its 27 objects, `drawPattern` none of 15 — which is a memory trade, and one you make yourself when you write your own generator.

### Corrections to earlier release notes

The 1.6.9 note said letter-collage animation needed a newer studio, and 1.6.10 said the same of the font `check` and `fallbacks` actions. Both studio updates have since shipped, so both work.

## What's new in 1.6.10

### Fixed: the nine diagram tools called an object that does not exist

Every diagram tool — shapes, connectors, ports, auto-layout, diagram mode — called `app.diagramManager`, which has never existed in the studio. All nine failed with "Cannot read properties of undefined", which read as "diagrams are broken" when the studio side was fine. Fixed, along with three argument bugs behind it: shape type is passed separately from its config, `add_ports` takes a port-type name, and auto-layout takes items rather than ids and is awaited.

`update_connector` now applies colour and width directly and **refuses the rest by name**, pointing you at remove-and-recreate. It previously reported success over a connector it had not changed.

### Fixed: six of sixteen font actions

`set_name`, `get_required_chars`, `get_status`, `create_space` and `export` all called renamed methods and failed. `show_studio` now says plainly that opening the panel has no engine entry point — the other fifteen actions work without it.

### Fixed: local image files, and errors that say why

`pinepaper_import_image` now accepts a **local file path** (absolute, relative, or `file://`) as well as http(s) and data URLs. A browser page cannot open `file://`, so the server reads the file and hands the page the data.

Remote failures now report the reason — HTTP status, refused connection, or a URL that returned a web page instead of an image — instead of a bare "Failed to load image from URL".

### Fixed: tools could report success when the work failed

Any tool whose underlying operation failed could return success with the error buried in the payload. A failed operation is now an error. This is the general form of the export fix in 1.6.9, and it covers every tool.

### Fixed: tools failed when called immediately after connecting

Map, physics, rigging, sprite-sheet and Lottie tools could report the studio as too old for a capability it has, if called within the first second or so of connecting. They now wait for the relevant subsystem to finish loading.

### Fixed: `pinepaper_batch_modify`

It passed item ids in the field meant for live items, so every modification was rejected, and then misread the result as a list. It now reports how many items changed and names any it skipped, with the reason.

### Fixed: rigging bone angles were read as radians

`add_bone` and inline poses document degrees, and the solver read the number as radians — so a documented 90° came out as 90 radians and characters came apart on the first pose. Angles are now converted.

Two things the tool never told you, now in its description: a bone angle is **relative to its parent**, and a bone has no position — it starts at its parent's tip, so length and angle are what place it.

### Fixed: `pinepaper_precomp` and `pinepaper_import_mermaid`

`precomp` passed ids where live items were required, and now names any id that does not resolve instead of quietly leaving it out. `import_mermaid` returned raw canvas objects that could not be serialised, so a working import reported a failure; it now returns ids, labels and bounds — and an import that creates nothing is no longer reported as a success.

### Letter-collage animation works again

The animation type was discarded on every call (fixed in 1.6.9) and the studio was skipping the relation that drives it. Both halves are in place. **Needs a studio build from 2026-09-20 or later.**

### Responses are ~90% smaller on batch work

A successful tool call no longer reads your own request back to you. On a 50-item batch create that was 8,740 characters of echoed source against 983 characters of actual result — and it grew with every item you spelled out, which is what made enumerating through tools far more expensive than writing the equivalent loop.

The generated code is still returned where it is the point: `PINEPAPER_EXECUTION_MODE=code`, and every error, which carries the code as evidence. `PINEPAPER_ECHO_CODE=1` restores it everywhere if you are debugging.

### `pinepaper_execute_custom_code` documents the traps

Writing JavaScript opts out of the schema protection tool callers get, and six engine behaviours fail silently when you do: `app.create` returns a numeric Paper.js id where everything else wants the `item.data.registryId` string, an unknown item type creates nothing, `addAnimation` ignores a JSON-string argument and an unresolvable id, keyframes live at `item.data.keyframes`, and `transformOrigin` is ignored so rotation always pivots on the item centre. All six are now in the tool description.

### Three routes you had to find by reading source

- **Text that changes over time.** `content` *is* keyframeable, and it holds rather than tweening — `pinepaper_keyframe_animate` now says so, and points at the cheaper route for a cascade. For a word cascade it points at `app.textSequence(item, words, { interval })`: one item cycling its words in one call, instead of one item per word with opacity tracks faking the cut.
- **Does this survive export?** Answered once, as a rule rather than a per-tool label: if it ticks inside the engine's update loop, it exports — loop animations, relations, keyframes, generators and camera moves all do. Anything driven by the wall clock outside that loop does not. And if exported frames look frozen, check the sampling first: a loop at speed 1 has a one-second period, so frames a whole second apart are identical by design.
- **Bone angles** are sent as degrees *and* radians, so the studio reads the units you meant rather than inferring them.

### Fixed: tools called just after connecting could find a subsystem missing

Two different races wore the same symptom, and only one of them was already handled.

Some subsystems are code-split and arrive about a second after boot; those are now waited for **by name**, which matters because the studio's bulk loader deliberately never fails — waiting on it meant "the prefetch finished", not "the thing I need is here". Others, like Font Studio, are built during startup itself, so no amount of module loading helps them; those now wait for the editor to finish initialising. Both waits are bounded and apply only to calls that actually touch such a subsystem.

### Fixed: unknown font axes were dropped before the studio saw them

`set_font_axes` declared the three standard axes and silently discarded anything else, so asking for an axis the tool didn't name reached the studio as an empty request — which then reported nothing rejected, and the tool reported success over axes that were never applied. Axes are passed through as written now; the studio says which it took and which it did not, including OpenType tags like `wght`. And nothing applied while something was rejected is an error rather than a success.

### `quality` no longer hides what it changes

`quality` sets three things: draft = 15fps/72dpi, standard = 30fps/150dpi, high = 60fps/300dpi. So asking for high doubled your frame count and render time against standard, with nothing saying so. That's now in the tool description, and `fps` is a parameter — as `scale` already was for resolution — so you can raise compression quality without also doubling the frames.

### Fixed: a batch could report success when an operation failed

`pinepaper_agent_batch_execute` wrapped each operation in try/catch and treated *not throwing* as succeeding. Most failures here do not throw — a missing preset, an unloaded subsystem, an unmet precondition all come back as a returned error — so the operation reported the problem correctly and the batch said the scene was built.

A failed operation now fails the batch, and the result **names which one and why**, so a failure in a sixty-operation batch does not mean reading sixty entries. `apply_effect` also discarded the engine's verdict entirely and returned its own; it passes failures through now.

### New: find out which fonts you can use

`pinepaper_font` gains three actions that answer questions the tool could not answer before:

- `list_available` — every font family the studio can render, optionally filtered by category, each marked with whether its file has loaded yet.
- `check` — is a family really there, and **can it draw your string**? Those are different questions: a font with four glyphs is installed and will still render most characters in a fallback face, and the second answer is the one that decides the pixels. Pass the text you mean to draw.
- `fallbacks` — which text items on the canvas are silently rendering in something other than the family they asked for.

The rest of that tool authors a typeface. These three are about using one, which previously had no answer short of reading the server's source.

`check` and `fallbacks` **need a studio build from 2026-09-20 or later** and say so plainly if yours is older; `list_available` works today.

### Fixed: `pinepaper_execute_custom_code` could not do anything asynchronous

Your snippet was wrapped in a synchronous function. A top-level `await` is a syntax error inside one, so any snippet that awaited something failed to parse — and async work started without `await` was simply dropped, with the tool reporting success before it happened.

That is the whole async half of the engine — export, image import, rigging bake, layout — unreachable from the one tool that exists for reaching what the other tools do not cover. Snippets now run in an async wrapper, so `await` works and the result is the resolved value.

### Fixed: rotation read back as 0 on a rotated item

`pinepaper_get_items`, `get_by_id` and `get_dimensions` reported `rotation: 0` for items that are visibly rotated. Creating an item with a rotation bakes the angle into its geometry, so the property really is 0 — and reporting that is why rotation got filed as broken against an engine that rotates correctly. All three now report the true angle.

### Under the hood

Every engine call this server emits is now checked against the studio's actual API before release, including calls made through sub-objects. That check found and fixed nine more dead calls beyond the ones reported, including one in the agent guide that was teaching a method that does not exist.

## What's new in 1.6.9

### New: `pinepaper_export_store`

Recover an export the studio is still holding, instead of re-rendering it.

- `list` — what is held: `{id, format, size, createdAt}`, newest first. IDs survive a page reload.
- `save` — page it out to a file and release it. Returns a `filePath`, and is safe to repeat.
- `release` — drop it without saving.

Reach for it when an export fails with `Failed to write data to data pipe` — that is the browser's transport, not the encoder, so the bytes are often already stored — or when an error names an `exportId`.

**Retention:** held exports last until released, or until a later export needs the space, and eviction drops the oldest first. Save or release each export before starting the next one.

### New: `scale` on `pinepaper_agent_export`

Render video at a fraction of the platform preset (`0.1`–`1`).

- `scale: 0.5` with `quality: "draft"` is a fast look-check before committing to a full render.
- Smaller frames also mean smaller files: the encoder derives its target from resolution, so this is the size control. There is no bitrate option.
- Video only (`mp4`/`webm`/`gif`) — passing it to `png`/`svg`/`pdf`/`wav` is rejected rather than ignored. Omitting it leaves exports exactly as before.

### New: `list_motion` on `pinepaper_design_system`

Returns each licensed design system's motion curves **and** its durations; previously only the curves were reachable. Durations come back in milliseconds and in seconds.

These are the design systems' motion scales — Material's duration ladder, and so on. Aesthetic styles such as `bauhaus_geometric` carry no motion data of their own, so pair a system's motion with a style.

### `list_styles` now returns style tokens

`pinepaper_design_system` `list_styles` returns each style's palette, background, font stacks, type sizes and variants, not just its name. Building in a style by hand no longer means reading the generator source to find its colours.

### Fixed: `compose` placed everything off-centre

`compose` positioned items by their top-left corner while the canvas positions by centre, so every composed scene was displaced and left-aligned headlines ran off the edge of the canvas. Composed scenes now land where the layout intends.

### Fixed: exports could report success while failing

`pinepaper_agent_export` could return success when the export itself had failed, so a failed render passed silently and a batch could lose chunks without saying so. A failed export is now an error, and names a recovery path when the failure looks like a transport problem.

### Fixed: long exports timed out at ten seconds

Video exports running longer than about ten seconds failed with a `PP_TIMEOUT` that looked like a problem with the scene.

- `PINEPAPER_EXPORT_TIMEOUT` sets the budget (default `300000` ms). For exports over five minutes, raise `PINEPAPER_TIMEOUT` to match.
- `PINEPAPER_GOVERNOR=off` is an escape hatch for older studio builds.

### Fixed: exports failed on a fresh session

Exporting immediately after connecting failed with a message blaming the studio's version. The export now waits for the studio's export subsystem to finish loading.

### Fixed: large exports could be left undeliverable

A read failure partway through paging a large export left the file unrecoverable. Reads now retry at a smaller size, and anything still held can be recovered with `pinepaper_export_store`.

### Fixed: connection failures behind proxies, and a false "ready"

Connecting could burn the full timeout against a studio that was already usable, and the connection had no configuration.

- `PINEPAPER_WAIT_UNTIL` — what a navigation waits for (default `domcontentloaded`; set `networkidle2` for the previous behaviour).
- `PINEPAPER_TIMEOUT` — navigation and readiness timeout in ms (default `30000`).
- `PINEPAPER_PROXY` — routes Chrome through a proxy, for origins that reject headless Chrome. Setting it also relaxes certificate checking, which an intercepting proxy requires.

Connections now wait for the studio's API rather than for its canvas library, so "connected" means tool calls will work.

### Fixed: `pinepaper_animate_letter_collage` ignored its animation type

The requested animation type was discarded on every call. **This fix also needs a studio update** — the other half is an engine change that has not shipped yet, so collage animation stays static until it does.

### Documentation

- **Rotation** — `pinepaper_create_item` documents `properties: { rotation: 45 }`, and that rotation is baked into the geometry, so reading `item.rotation` back returns `0`. Verify a rotation by geometry or pixels, not by re-reading the property.
- **Dense motion** — `pinepaper_keyframe_animate` points at cheaper routes before you author hundreds of keyframes: the `time_expression` relation for motion that is a function of time, `staggered_with` / `wave_through` for a whole group, and `pinepaper_execute_custom_code` for procedural scenes.

## What's new in 1.6.8

**Long-form export stops crossing the bridge as one string.** `pinepaper_agent_export` handed the bytes back as a base64 data URL. Two things were wrong with that and only one of them was a bug.

- The bug: a **streamed** export returns a `{streamed:true}` marker rather than a Blob, and `FileReader.readAsDataURL` throws on it — so any export that streamed *broke* this path instead of extending it.
- The ceiling: base64 of a ten-minute 1080p video is a ~1.6 GB string before JSON transport. No memory fix reaches that.
- But the ceiling was never the MCP response. This server already wrote video and PDF to a file above 500 KB and handed back a `filePath` — the only real limit was the single `page.evaluate` return value. So the paging belongs *inside* the tool: the studio holds the encoded file in its export store and returns an id, and the server pages it into the file it was going to write anyway. One tool call, one `filePath`, at any size, with at most one 4 MB chunk in memory on either side. An agent-facing pager would only have exposed a transport limit the agent cannot act on.
- `duration` goes from a 60-second cap to **600**. Ten minutes was unreachable regardless of how the bytes came back, so the cap was the other half of the ceiling. GIF keeps its own 15-second cap: it has a different encoder and does not stream.
- Failure leaves the export **held**. The store is the only copy, so the error names the id and the bytes reached, deletes the partial file, and does not release. An eviction mid-read is reported as an eviction, never as a missing file, and re-exporting stays the caller's decision.
- **This needs a studio with the export store** — `exportToStore` / `readExport` / `releaseExport`, which are live in the engine. An older studio takes the buffered path exactly as before, and both of its failures are now *named* instead of fatal: the marker says it streamed and there is nothing to page it from, and an export past a 96 MB inline ceiling gives its size, the ceiling and what to do. That ceiling sits above what the buffered path could already deliver, so nothing that worked before starts refusing.

**`pinepaper_instantiate_ontology` builds through the studio's own compiler.** The server-side port placed items as boxes — no paint, no text, no keyframes, no masks. The engine's compiler reads every node facet and builds through the template loader's own paths, which is the round trip the studio's pixel tests verify. The box loop survives only as the fallback for studios that predate the facade, and says what it lost.

- **A failed image reported success.** The door returned three of the counts the compiler gives it and dropped nine, `imagesFailed` among them — so a raster that never decoded read back as `success: true` with a full `itemIds` array. All the counts are surfaced now, and `imagesFailed` alone is enough to make the call unsuccessful, whether or not the compiler also logged an error diagnostic.

**The design graph keeps the recipes for everything code drew.** Three kinds of node have no geometry to round-trip, because code drew them and the code's inputs *are* their geometry. The graph kept a generator's name and not its parameters — enough to name a generator, not enough to re-run one.

- Nodes now carry `generator`, `generatorParams` and `generatorRole`; a mesh carries `meshProvenance` (`op`, the node it was derived from, and the options); the 3D stage rides at document level as `world`. All of it reaches the JSON-LD.
- The parameters have to be the **merged** set. What a generator hands its registry is empty, or two keys of thirty for the GPU generators, and a recipe built from that names a generator it cannot reproduce — which is indistinguishable from a working one until someone re-runs it.
- `pp:world` is a **sibling** of `pp:generator`, never nested inside it. A World3D scene has no generator, so a stage read inside `if (generator)` is dropped from exactly the scenes that cannot rebuild without it.

**Relation presets are adoptable.** `pinepaper_add_relation` takes a `presetId` — a community motion someone already tuned, with its symbols exposed as knobs — instead of making a caller name a type and guess at params. The preset decides the relation type, and any symbol you omit takes the midpoint of its declared range, so a preset applies sensibly with no values at all. List them through the new `catalogue`, which also returns what this build **rejected**: a preset for a relation type this engine does not have is a named absence, where dropping it silently would read as the catalogue simply being smaller.

**`pinepaper_query_capabilities` gains `catalogue`** — the eight registries the engine's own aggregate does not gather: rig presets, shader effects, stroke decorations, the precomp list, the image library, segment-edit kinds, shatter orders and world meshes. Each was a capability an agent had to guess at, which by this project's rule is the same as its not existing. A missing facade is named rather than answered with an empty list, because an empty list reads as "none exist" and that is a different, worse answer.

**Four more reachable things, and a note on the ones that turned out not to be gaps.** `pinepaper_text_style` gains `cursive` (text written as a **stroked path** rather than set in a glyph, so draw-on animation and `outline_stroke` both apply to it), `wrap`/`unwrap` (break a text item to a width, reversibly), and `to_collage` (convert an *existing* text item in place). `pinepaper_equation_path` gains `solveOde` — integrate an ODE and get the **trajectory back as data** rather than a drawn path, to inspect, feed to a path, or drive keyframes with.

What was *not* a gap is worth saying too, because it was on the list: `createFoldedText`, `createGradientText`, `createMagazineText`, `createPaperCutText` and `createTileText` are one-line wrappers over the letter-collage styles this server already offers, and `plotFunction`/`plotParametric`/`plotSurface` wrap three generators it already exposes. A method-name diff cannot tell "no tool reaches this" from "a tool reaches it under another name."

**Animated character parts no longer jump the moment they start moving.** `pinepaper_character` places each part at its path's bounding-box centre — the point PinePaper's `position` names — while the keyframe tracks were anchored on the depiction's declared anchor. The two are not the same point, so every animated part snapped between them as soon as its t=0 keyframe evaluated: measured at 19.6px for a pigeon's beak, which detaches it from the head. A track is relative motion around a base, so re-basing it on the centre the part was actually placed at preserves every displacement and removes the snap — now 0.000000px, with a test that also checks the performance did not flatten into a constant in the process.

**A concept that inherits performs and inks like the one it inherits from.** Two defects in the same resolver, both measured. Channels were read off the concept alone, so `pp:Bus` — which composes `pp:Vehicle`'s parts and inherits its `jounce` and `travel` — returned **zero tracks** with every beat reported ignored, while claiming success. And ink was keyed on the concept *requested* rather than the depiction actually composed, so `pp:Bus` drew 0 stroked parts where `pp:Vehicle`, the same geometry, drew 3 — the "flat art dropped into an inked scene reads as pasted in" failure the ink exists to avoid, hitting exactly the concepts that inherit rather than declare. Both now match their parent measure for measure, `pp:House` included.

**`pinepaper_character` stops silently ignoring four arguments it documents.** `position`, `scale`, `palette` and `ink` were all handled by the resolver and absent from the schema, so zod stripped them and a call written the way the rest of this vocabulary reads landed dead-centre at the default size — the precise outcome the resolver's own comment says must not happen.

**Two production advisories cleared, both found by validating the release rather than by anything failing.** `fast-uri` (HIGH — host confusion via skipped IDN canonicalization, SSRF via malformed IPv6 normalization, SSRF via repeated hostname percent-decoding, host confusion via percent-encoded scheme normalization) and `hono` (MODERATE — `toSSG()` writing outside its output directory, unbounded dot-notation nesting in `parseBody()`, a query parser reading past the URL fragment). Both arrive transitively and are pinned to floors in `overrides`, so neither resolver can drift back; both lockfiles re-resolved and `npm audit --omit=dev` reports zero.

**`pinepaper_design_medium`'s thread surface is now the whole engine's, and the second tool over it is gone.** `pinepaper_create_stitchcraft` was removed: **all six** of its presets dispatched into the same `ThreadPainting` module `apply_thread` already reaches — `embroidery_satin` → satinBetween/fillRegion, `running_seam` → runningStitchContour, `cross_stitch` → crossStitchFill, `stem_outline` → stemAlong, `seed_texture` → seedFill, `needlepainting` → fillRegion. Two tools over one engine is exactly the drift this surface keeps paying to remove.

- `apply_thread` now offers **all six stitches the engine publishes**, not four: `runningSeam` and `crossStitch` were missing, and they are what a caller reaching for stitchcraft wanted. It also gained the per-stitch parameters `STITCH_OPS` declares and nothing named — `slant`, `overlap`, `stagger`, `gapLen`, `gridSize`. `slant` is the one that matters most: a satin fill laid at a slant is what separates embroidery from ruling.
- `roughness` is hand wobble, applied by the tool *after* the engine lays the stitches, since the engine has no such option. Every point of every stitch takes its own phase off the seed, so a long contour wobbles along its whole length rather than shearing at one end, and a given seed sews the same irregularities every run.
- `pp:Stitchcraft` points at `pinepaper_design_medium` now.
- **And the list has one definition.** It had four copies here — two Zod enums and their two JSON mirrors — so correcting one left `pinepaper_compose` unable to ask for two stitches `apply_thread` could. The engine had the identical split for the identical reason on the same day: `MEDIA.thread.stitches` was hardcoded to the same stale four while `STITCH_OPS` published six. Two repos, four copies, one list, drifted the same direction — because neither read the published table. It is `THREAD_STITCHES`, declared once and spread, with a test asserting every served copy matches.

*Two corrections to this note, made in place rather than quietly edited.*

The removal was first justified as a tool "built on a phantom", because `app.applyStitchcraftToItem` had zero hits in the engine. The grep was accurate and the inference was not, twice over: the capability is real — it lives in `js/core/StitchcraftPresets.js`, imported as a module by the code runner and never exposed as an `app.*` method — and it returned zero hits only because that file was unpushed when the search ran. A missing method and an unpushed commit look identical to a grep and call for opposite responses. The redundancy was always the real reason, and it is the better one.

The replacement enum was then built by scraping quoted strings out of `ThreadPainting.js`, which is not the same thing as reading what it publishes. `STITCH_OPS` is the vocabulary, and it holds exactly six names. The scrape added eight that are planner functions and field kinds — `satinBetween`, `fillRegion`, `radial`, `spine` and the rest, every one of which `applyThreadPainting` refuses — and it dropped `runningSeam` and `crossStitch`, which are real. For one commit this surface advertised eight stitches that error and hid two that work, while removing the tool that had offered them. Enum parity means diffing against the published vocabulary, not against the file.

**New tool: `pinepaper_design_system`** — the design vocabulary as data, and eighteen styles that build a scene. Two different things, kept apart because they are not the same claim:

- A **design system** is a real, licensed, versioned product — Material Design 3, IBM Carbon, Polaris, Fluent 2, Spectrum, Primer, USWDS, GOV.UK and more. Twenty-one of them, as W3C DTCG tokens. `list_easings` returns every motion curve across all of them as a named easing with its licence — and with `pinepaper:authored` on the three we had to fill in, so a vendor's published curve and one of ours are never mistaken for each other.
- An **aesthetic style** is a look: Bauhaus, Art Deco, Swiss, De Stijl, vaporwave, risograph, brutalist, Memphis, claymorphism, op art, pixel art. Forty-two named, eighteen of which `compose` a titled scene. `draw: false` returns the scene and the ops as data and draws nothing — read the composition before committing to it, the way `pinepaper_story`'s `distill` works.

This runs in the server, not the browser: a design decision does not need the canvas to be open. The data is **vendored** from mcp-cloud by `scripts/sync-design-systems.mjs`, the same shape as the engine's stick-figure sync — one authored copy upstream, a mechanical mirror here, a sha256 in every header, and a provenance test that fails on a hand edit. A partial composition reports as a failure naming the elements that did not create, rather than as a success with half a poster.

**New tools: `pinepaper_stick` and `pinepaper_story`.**

- `pinepaper_stick` is the vendored stick-figure kit — a rigged figure posed, walking, travelling, holding a prop, with a garment and hair and a timeline of expressions, plus the floor and wall it stands on. Distinct from `pinepaper_character`, which places a figure from the *design graph* by concept. Its options were discoverable only by reading the engine's source. The geometry is vendored from mcp-cloud, which makes it a three-repo artifact, and the failure message says so — the fix for a missing kit is in another repository.
- `pinepaper_story` turns prose into a scene. `distill` reduces an article to its beats and **draws nothing**, which is the half worth having on its own: read what the distiller made of the text, edit the beats, and only then assemble. Discovering that reading by looking at a finished scene is the expensive way round.

**New tool: `pinepaper_interchange`** — Lottie, dotLottie, GLB, BVH and PNG sequence. `pinepaper_agent_export` covers the *platform* formats sized for Instagram or YouTube; these are the ones another tool reads, and they had no tool at all. Import is here too, because a format you can only write is half a bridge.

- `exportGLB` and `exportBVH` refuse through `console.warn` and a falsy return, and the production build strips the console — over MCP that is a silent nothing. Both preconditions are checked before the call and named: "no perspective objects to export — create one with `createObject3D` first", "no rig to export — create a skeleton first".

**New tool: `pinepaper_sound`** — synthesis, and the drawing that is the same object. The engine carries a whole audio graph and nothing reached it; `pinepaper_audio_beats` *analyses* audio that already exists, and this *makes* audio.

- Tones, chords (by name, with the Hz readable without playing), named percussion and SFX, and plain-language descriptions — `from_text` resolves "a soft warm bell on A4" to a spec **without** playing it, so a caller can inspect or edit before committing.
- **Sound and drawing are one object, both ways.** `create` draws a sound *as* a waveform path: edit the path and the timbre changes with it. `timbre_from_path` reads any drawn path back as harmonic content — a curve someone drew by hand becomes the partials of a note.
- `timbreFromPath` answers a flat single-partial timbre for anything that is not a path with length, which is a legitimate timbre *and* the refusal, indistinguishable once returned. So the item is checked before the call and a non-path is refused by name.

**New tool: `pinepaper_motion`** — the generators' Animation knob, pointed at anything. The motion engine every generator's own animation runs on was reachable from the code console and from custom generators, and from no tool call.

- A **group** motion (drift, sway, rotate, pulse, wave, bounce) moves the target as one. A **field** motion (ripple, breathe, undulate) sweeps a crest *through* the children from an origin, with a chosen waveform — a wave passing through a crowd rather than a crowd moving together. Nothing else on this surface could do the second kind: `pinepaper_animate` applies a loop preset to one item.
- `action: 'list'` returns the engine's own catalogue. `motion` is deliberately a free string rather than an enum: pinning the names here is exactly how `add_relation` came to list 39 of the engine's 134 relations.
- Origins include `random` (every element on its own phase — a twinkle, not a wave) and `roam` (hopping between the corners and the centre); pass a `seed` to make `random` reproducible.
- The waveform `spike` is a narrow bump. It was called `pulse` until the engine noticed one word was naming both a waveform and an animation; saved scenes still carry the old spelling and it is still accepted, but it is not offered as a choice.

**New tool: `pinepaper_path`** — the destructive path operations Paper.js has always had and nothing here could reach. Booleans (`unite`, `subtract`, `intersect`, `exclude`, `divide`), `simplify`, `outline_stroke`, `toggle_closed`, repeat `pattern`s (concentric, radial, grid, extrude), `get_geometry`, and a lock.

- They live apart from `pinepaper_modify_item` on purpose: modify restyles an item and keeps its id, while every action here changes what items *exist*. A boolean **consumes its operands** — they stop existing, and their relations and keyframes go with them. The tool description says so, because a caller who reads a boolean as a restyle loses work.
- `outline_stroke` is the one worth knowing about: it turns a stroked line into a filled shape of the same width, which is what you do before exporting to a format with no stroke model, or before a boolean against a line.
- Each refusal is the engine's own — "a boolean needs at least two paths", "that path has no stroke to outline", "simplify needs a path" — passed through rather than reworded, because two wordings for one condition is the defect this project keeps fixing. The single exception is `get_geometry`, whose facade returns a bare `null`; that one place supplies a wording.

**`pinepaper_world3d` gains the mesh half, the import half and the physics half — 33 actions.** The graph learned to record `meshProvenance` above, and nothing could author a mesh: it could describe a thing the tool surface could not make.

- `extrude_path` sweeps a canvas path along a depth; `lathe_path` revolves its profile. The path itself is untouched — the mesh is new, and the engine records the op, the source path and the options as the mesh's provenance, so a captured scene can rebuild it rather than merely recognise it. **The option names on this action are exactly the names in that record**, pinned by a test, so `meshProvenance.opts` spreads straight back in.
- Lights (`add_light` / `set_light` / `remove_light` / `list_lights`) and shared materials (`add_material` / `set_material` / `remove_material` / `list_materials`), plus `list_meshes` and `remove_mesh`. At most 8 point lights exist at once: the shader array is fixed-size, so a ninth is refused by name rather than ignored.
- **`rotY` is radians, and says so.** It is stored raw and handed to `cos()`/`sin()` in the shader with no conversion anywhere on the path — an exception to the degrees convention the rest of this surface follows, and the sort of thing that silently produces a scene rotated by a factor of 57. `rotYDegrees` is the convenience spelling and is folded in before the engine sees it. (`arc` on `lathe_path` *is* degrees; the engine converts that one.)
- **Import and navigation.** `import_obj` and `import_gltf` bring real geometry in; `list_mesh_clips` and `set_mesh_clip` play what a skinned model arrived with. `set_nav_target` decides whether the pointer drives the 2D canvas or the 3D world, `ground_height` and `canvas_to_ground` and `world_to_canvas` convert between them, `raycast` picks, and `dolly_camera` / `pan_camera` move the view.
- **Physics in the world**, distinct from `pinepaper_physics` (which is the 2D `physicsWorld`) and deliberately narrower: a sphere or capsule under gravity, colliding with terrain, objects, actors and imported meshes. No stacking solver and no joints. `step_physics` reports the contacts made and the bodies removed — and returns `{contacts: [], removed: []}` with *no world*, which is exactly what a quiet step returns, so the guard is what separates them.
- **Several of those facades answer `null` — or `0` — when there is no world**, which is indistinguishable from a real answer: ground really can be at height 0, and a ray really can hit nothing. Each is guarded ahead of the call, so "there is no world" never arrives disguised as a measurement. Once past the guard, a null from `raycast` can only mean a miss, and is reported as one.
- **`add_object` stops advertising knobs that reach no pixel.** It offered `metalness`, `roughness` and `emissiveIntensity` — but a plain object is drawn by the prop shader, which declares no such uniform, so those were stored, listed and ignored. They render on the mesh path only, and the description now says which is which instead of letting a caller set one and see nothing.

**`attracts` was live in the engine and unnameable here.** The relation-parity guard compares the tool enum against a fixture of the engine's relation map — but the fixture is copied by hand, so the guard passed while the engine moved. The fixture is refreshed and `attracts` is callable. The exclusion list that keeps tool-emitted families (`deform_*`, `effect_*`, `geo_*`, the rigging set) out of `add_relation` is unchanged, and still written down with its reason.

**`pinepaper_character` was defined and dispatched nowhere.** It shipped in 1.6.7 as a schema with no handler behind it — the worst version of the problem this project keeps naming, because the tool *listed*. It is wired now, and a test fails the build if any defined tool has nothing dispatching it.

**Four chart types classified as `pp:Group`.** The graph's type lookup lowercased the item type before consulting its map, so every camelCase key in that map was unreachable — `barChart`, `lineChart`, `scatterPlot` and `areaChart` answered `pp:Group` instead of their own types. Nothing errored; a caller got a readable graph of the wrong thing. The lookup tries the key as spelled before folding case, and a test now asserts every key in the map is reachable, so the next camelCase key the engine adds fails a test instead of quietly answering `pp:Group`.

**The error path could throw while reporting an error.** Canvas-state capture promises never to throw and returns whatever the studio handed back, but the formatter read its fields unguarded — so a partial state replaced a real failure with a `TypeError` from the error path itself. Every field is read defensively now.

**The instrument catalogue stopped being a ceiling, and the soundtrack can be rendered.** Five audio facade methods landed in the engine after `pinepaper_sound` was written, and the tool could list and play the seventeen built-in sounds and nothing else — so a rhodes, a koto or a taiko was unreachable, while the engine's own comment calls those tables "a curated starting set, not a claim that music contains six instruments."

- `define_instrument`, `define_percussion` and `define_sfx` register a sound at runtime. It is first-class from then on: `listInstruments()` reads the live table, so it appears in the `list_*` catalogues and plays by name like a built-in. The response returns the **canonical** name — registration normalises to `[a-z][a-z0-9_-]`, so a model that registers `Rhodes` and plays `Rhodes` is naming something that does not exist.
- The engine's rules are mirrored rather than tightened. A melodic instrument needs a partial table because one without renders silence; percussion and SFX may be **pure noise**, because a hat and a whoosh are, and tightening that would refuse exactly the sounds the relaxation exists for. `pitch: {from, tau}` is carried through — the glide *is* the drum, and without it a defined kick comes out a beep.
- `pinepaper_agent_export` takes **format: `wav`** — the soundtrack on its own, off the visual path. No platform preset resolves to it, so a request for a picture can never come back as audio; it has to be asked for by name. `framing: camera` and the audio knobs on a visual format are *rejected* rather than ignored, because silently dropping them leaves a caller believing something untrue about the output, and `estimateOnly` reports confidence `exact` — uncompressed PCM size is arithmetic, and a model would only be less true. The empty case distinguishes two things the engine distinguishes: a scene with **uploaded** audio renders to nothing here (the offline renderer bakes only what it can synthesize) and is routed to mp4/webm, which mux it — telling that caller "no audio" would be false.
- `render_soundtrack` mixes every placed sound to a WAV **offline** — no Web Audio, no playback, which is what makes it work in a headless studio — and writes it to a file through the same path video and PDF take. An empty scene is refused by name instead of producing a silent file, and any sound that could not be mixed is reported as `dropped`: a soundtrack missing a track otherwise looks exactly like a complete one.

**Eleven shapes the engine draws were reachable from nothing.** FxTool's `ShapeRegistry` registers 34 shapes and `create()` delegates any of them. Flowchart, UML and network route through `pinepaper_create_diagram_shape`, so 23 were callable — and the other eleven appeared in no tool enum anywhere: `disk`, `circle-outline`, `arrow-right`, and the **entire** annotation set (`speech-bubble`, `speech-bubble-square`, `speech-bubble-pointed`, `thought-bubble`, `comment-box`, `callout-box`, `double-bubble`, `quote-bubble`). The renderer was never the limit: `create()` already forwards `tailDirection` and `tailSize`, parameters that exist only for bubbles. So an agent asked for a comic panel or an annotated diagram had to hand-build the outline or decline, for a shape the engine had the whole time. `itemType` goes 17 → 28, each one documented with the engine's own description rather than a guess, and the emitted code is *executed* against a stub in the suite — reading a spread operator and inferring the rest is how a widened enum ships a dead door.

**The media list advertised seven of nine.** `hatch` and `watercolor` — both native fidelity, and `hatch` has its own `apply_hatch` action in the same tool — were missing from the served JSON description while the Zod copy beside it and the agent guide both listed them. Three copies, and the stale one was the copy a model reads. `pinepaper_compose`'s two-medium enum was checked against the engine for the same reason and is correct: `COMPOSABLE_MEDIA` is frozen at `['vector','thread']`, and both tables are fixtures now.

**A scene read could be 500 items of 800 and say nothing.** `exportCanvasOntology` returns the true `itemCount` beside an item list capped at `maxItems`, and `childCount` beside a capped children array — so a partial answer was indistinguishable from a complete one unless the caller thought to compare two fields that look like they agree. Truncation is now reported when, and only when, something was clipped: both numbers, the knob to raise, and what to do past 500 where the cap truncates rather than paginates. An older studio that omits `itemCount` is reported as unknown, never as partial.

**The server's own identity string banned two tools it ships.** `SERVER_INFO.description` carried a flat prohibition on producing HTML or React — no qualifier, no tool named — while this server ships `pinepaper_export_widget_html` and `pinepaper_export_widget`, which produce exactly those. That string is the first text a client shows a model, before any tool, every session. Same defect as the `agent_start_job` description fixed above, in the widest-read place available. The rule is substitution, not format — and the prohibition is described here rather than quoted, because the guard flags a banned imperative in this README too, and it is right to: a model reads the sentence, not the quotation marks around it. The guard that catches it had been reading two surfaces out of four; it now sweeps all 19 resources, every prompt, all three verbosity tiers, the manifest and this README, and its liveness floor compares against the declared lists name by name rather than counting.

## What's new in 1.6.7

**Four more item-stage shader effects** — `electric_arc`, `vortex`, `rain_veil`, `caustics` (ABYSSAL's noise library). The `item` shader stage went from four built-ins to eight and nothing here named the new half.

**`on_key_fire` now matches a chord exactly.** Its modifier tests were one-way — they required a modifier that was asked for but never rejected one that was not — so `{ key: 'Enter' }` fired on Ctrl+Enter, Shift+Enter and Cmd+Enter alike, and `{ key: 's' }` fired on the browser's own Ctrl+S. Those are different intents. The relation's documentation says so now, along with the focus gate that keeps it from taking keys from the rest of the page. (Reported from this repo during the relation audit; fixed engine-side.)

**Three appliers that failed in silence now report.** The engine's `animate`, `applyAnimatedMask` and `applyCutoutStyle` refused an unknown key only through `console.warn`, and the production build strips the console — while returning values identical between success and failure (`undefined` either way, a Paper Group either way, and the very item it was given). Over MCP, where there is no console to read, an unknown key left the canvas unchanged and told every caller it had worked.

The engine now records the refusal on the item it already hands back, and these tools read it: a refused animation type, a mask that applied but will never animate, and a cutout preset that returned the item untouched are all reported as failures, each carrying the requested value **and the known list**, so a caller can correct itself without a second round trip.

**New tool: `pinepaper_character`** — place a figure from the graph and direct it. The character layer was reachable from the cloud's build script and nowhere else, which by this project's own rule means it did not exist: an MCP client, a cloud caller and a small on-device model all see these schemas and nothing behind them.

- It replaces roughly thirty exactly-right calls — create the skeleton, add each bone with the right parent and angle, create each shape, attach each to the right bone, then author poses — where one mistake anywhere leaves a broken figure. That volume of exactly-right output is the reported reason characters do not work for smaller models.
- Direction is declarative beats: `{ concept: "pp:Pigeon", at: {...}, height: 300, beats: [{ at: 0, channel: "bob", until: 8 }, { at: 1.4, channel: "blink" }] }`.

**`create_item` gains `shader` and `field` item types.** The cloud renderer has drawn shaders and parametric fields for months, reachable only by hand-writing a scene document — so the capability existed for whoever writes the build script and for nobody else.

- The description names the parameters and the expression variables a field is written in: a parameter nobody can discover is the same as a parameter that is not there.
- `bornAt`/`ttl` are documented on `properties`. They always passed through (`properties` is a free record) and nothing mentioned them, so no caller could build a piece that cuts between shots — which is why the only multi-shot pieces that exist had their shots inferred from a naming convention in a build script.
- **A surface is not a shape**, and the ontology now says so instead of filing these under Path because they also end up as pixels: `pp:CanvasSurface`, with `pp:ShaderSurface` and `pp:ParametricField` under it. A shape is built as an item and drawn from its geometry; a surface is evaluated as the frame is drawn.


**New tool: `pinepaper_import_motion_capture`** — BVH import and retarget. The engine has had `importBVH`/`retargetBVH` for releases and nothing exposed them; a model cannot use a capability no tool call reaches.

- `mode: 'import'` builds a new skeleton shaped like the capture file. `mode: 'retarget'` drives an **existing** rig, so proportions stay the character's and only the motion comes from the clip — that distinction is the reason the tool exists.
- Angles transfer as bind-pose deltas, so a T-posed CMU rest is not slammed onto a rig with a relaxed stance. Bones the alias table cannot place come back as `unmatchedSource`/`unmatchedTarget` instead of silently driving half a rig, so a caller can build `boneMap` from the failure. `fps` defaults to 15 — CMU records at 120, and nobody wants 120 poses a second on a canvas timeline.

**`pinepaper_rigging` gains the pose-motion half — 18 actions.** The engine had 26 pose methods; the tool exposed two. The pose library (`list_poses`, `load_pose`, `interpolate_poses`, `list_skeletons`), playback (`play_pose_sequence`, `stop_pose_sequence`, `apply_pose_transition`), procedural layers (`auto_walk`, `auto_breath`, `auto_idle`, `auto_jump`), root locomotion (`move_root`, `stop_root_track`), and the export/deform edges (`bake_animation`, `add_secondary_motion`, `skin_path`, `list_shape_keys`, `load_shape_key`). Each was checked against the engine source rather than its docs, which name tools that were never registered.

- **New capability: `stitch_poses`** — join clips into one continuous performance, entering a cyclic clip at the phase closest to where the previous one ended so the legs do not teleport mid-stride.

**New tool: `pinepaper_design_medium`** — the third design axis: what physically makes the marks. Every medium declares a *fidelity*, and `resolve` refuses the ones it cannot honestly render rather than producing flat shapes in their colours. `apply_thread` renders an item as needlepainting; the direction field is what separates that from hatching.

**New tool: `pinepaper_text_effect`** — 37 character-level text animations (terminaltexteffects' vocabulary, reimplemented in the engine from source). `list` returns the effects; `apply` explodes a text item into one animated item per character.

- The planner is pure and emits **keyframes**, so the result is ordinary animated items: it scrubs on the timeline, survives undo and session restore, and exports through the existing MP4 / SMIL / Lottie paths. Every effect ends at rest.
- **It replaces the text item.** Unlike `pinepaper_text_style` (which adopts the text's registry id), this removes the original and returns the new per-character ids — so relations and keyframes on the source id do not survive. `keepSource: true` is the escape hatch. The tool is marked `destructiveHint` and says so in its description, because it inverts the id-preservation convention every neighbouring tool follows.
- Resting characters are painted with a gradient across the text block by default (what the upstream effects actually do); `gradient: false` keeps the authored fill. `seed` defaults to 1, so a given text + effect + seed animates identically every run.

**Two more enums that named things the engine does not have.** Both were the same shape as the relation gap, found by diffing every validated enum against the engine rather than by anything failing.

- **`canvasPreset` on the agent-flow tools** passed an export *platform* name (`instagram`, `youtube`, `web`) straight to `setCanvasSize`, which keys on `instagram-post` and `full-hd-1080p`. Seven of ten matched nothing: the engine fell through to its default, resized the artboard to 800×600, and recorded the preset as applied — so asking for an Instagram canvas got neither the size nor an error. Now mapped, and pinned by a test against the engine's preset list. The platform vocabulary is unchanged, because `instagram` is the right word for an export target and only the canvas-size use was wrong.
- **`pinepaper_modify_item` now documents `pathData`** — reshaping the geometry itself, not just its styling, so a traced or hand-drawn outline can be corrected without deleting and recreating the item (which would lose its id and every relation and keyframe pointing at it).

**`pinepaper_animate` offered an animation that does not exist.** `slide` was in the enum, in three JSON schemas and in two prose lists. The engine has no such type — the real ones are `slideLeftRight` and `slideUpDown`. It accepted the value, wrote it to the item, and the driver's switch fell through: the item sat still while its own data claimed a slide, and the call reported success. The same enum hid twelve types that do work (`breathe`, `glow`, `jelly`, `path`, `shake`, `swing`, `scrollUp/Down/Left/Right`, and the two real slides), so the surface both invented one animation and concealed a dozen.

All 18 driver types are now offered, and a parity test pins the enum, every JSON-Schema copy of it, and the prose against a fixture of the engine's `ANIMATION_TYPES`. A unit test that asserted `slide` parses — pinning the bug in place — was corrected. Letter collages keep their own separate four-name vocabulary, which is not drift.

**95 live relations were not callable.** `pinepaper_add_relation` offered 39 of the engine's 134, and the enum is a hard gate — a name missing from it is rejected at validation. The missing set was not a random 95: it was essentially the entire **interactive** vocabulary, every event-channel relation included, so the state-machine-via-relations capability was undiscoverable and unusable. `pinepaper_scene_graph` was emitting `on_click_fire` and `on_event_set_active` relations that an agent could not then create, inspect or recreate by hand.

Nothing was broken at runtime, which is why it survived: the engine could do it and nothing could *name* it. For a model those are the same condition.

- **42 relations are now callable** — the input triggers (`on_click_fire`, `on_pointer_enter_fire`, `on_pointer_exit_fire`, `on_key_fire`), the full `on_event_*` reaction set including template-interpolated property writes and the persistent-store pair, the `on_enter_*`/`on_exit_*` proximity families, `exclusive_group` / `menubar_group`, and the behavioural relations `repels`, `wiggle`, `spring_follow`, `syncs_with`, `triggers_animation`, `connects_to`, `part_of`, `attached_to_tail`, `head_points_to`, `anchored_in_world`, `tours`, `synced_to_audio`, and `expresses` — which `pinepaper_import_layered_character` already promised would make an imported character blink, while the enum made it unnameable.
- **Relations a dedicated tool emits stay out** — `deform_*`, `effect_*`, `geo_*`, `bone_*` and friends. The agent authors those *through* that tool, and a second name here would be a worse way to do the same thing. That exclusion list is written down with its reason, so the next engine diff doesn't re-litigate all 95.
- **The map behind the validator was the same bug one layer down.** `RELATION_TYPE_MAP` gates "is this a known relation", so a relation callable but unmapped makes the validator report a perfectly valid scene as using an unknown one. 40 entries and 42 `pp:` edge definitions were backfilled from the engine's own descriptions.
- **The real fix is the parity test.** The enum is duplicated across five tool schemas plus the zod schema, and nothing checked any copy against the engine or against each other. It's now pinned to a fixture of the engine's registry map, asserting in both directions — nothing offered that the engine cannot run, nothing runnable that the surface hides — and that all six copies agree. The additions are just this week's payload.

The relation catalogue in the tool description now names families rather than all 80 members, and points at `pinepaper_query_capabilities { kind: 'relation' }` for the live list, which reads the registry instead of a list written down in prose.

**Hatching reaches the tool surface** — `pinepaper_design_medium` gains `apply_hatch`, `list_flow_fields` and `list_hatch_options`. PinePaper could fill and it could stitch, and it could not hatch; the gap was already named in the thread-painting code, which notes that a constant stitch field "looks like hatching, which is a different medium."

- **Hatching states value through line density, not colour.** The same shape at 6px spacing and at 3px reads as light and dark with nothing else changed. `gradient` makes the density fall off across the shape — a shaded ramp rather than a flat tone.
- The straight ruling is what a printer makes; `flowField` is what makes it read as *drawn* — `hand` is the small correlated wander of a hand-drawn line, `waves` for water and hair, `spiral` for wood grain around a knot. `continuous` joins the whole set into one serpentine path.
- Reimplemented from [p5.brush](https://github.com/acamposuribe/p5.brush)'s source (MIT, Alejandro Campos Uribe), **not vendored**: p5.brush is WebGL2-only and its output is raster, so vendoring it would put a second renderer in front of Paper's vector geometry and forfeit infinite-resolution scaling, SVG export and the relation graph. The maths is renderer-agnostic and is the part worth having.
- Every refusal names its fix. The engine reports all five of its distinct failures as `console.warn`, which production strips — so the tool checks the shape first and answers "text has no outline, convert it with `pinepaper_text_style` first" or "distance is 400px against bounds 150x150" instead of a bare null. A group is hatched up to 40 paths and says so when there were more.

**GSAP's vocabulary, PinePaper's engine.** An audit of GSAP's concept set against the 49 relations found most of it already present under other names — MotionPath is `moves_along_path`, MorphSVG is `morphs_to`, DrawSVG is trim paths, Physics2D is `spring_follow`, SplitText is the 37 text effects, nested timelines are precomps, and `wiggle` is richer than CustomWiggle. Five concepts were genuinely missing. They are adopted as **vocabulary, not as a dependency**: a second animation runtime is one that none of the SMIL, Lottie or MP4 exporters would understand, so the grammar is GSAP's and the implementations are independent.

**New tool: `pinepaper_sequence`** (`pp:TimelinePosition`) — say WHEN relative to something else instead of in absolute seconds. `"<"`, `">"`, `"+=1"`, `"-=25%"`, labels and `"intro+=0.5"` resolve to seconds, and `place` threads a whole run so each clip resolves against the ones before it. A pure planner; it touches nothing.

- The one thing to get right: **a percentage means different things in different forms.** `"-=25%"` is a quarter of the clip *being inserted*; `"<25%"` is a quarter of the *previous* one. They agree only when the two clips are the same length, and getting it backwards yields timings that look almost right.

**New tool: `pinepaper_stagger`** (`pp:Stagger`) — the shape of a delay across many items: a grid lighting up outward from the centre, a row converging from both edges. `each` fixes the gap between neighbours; `amount` fixes the total. Delays are written to the channel the engine and the SMIL exporter already read, so a staggered scene scrubs and exports — nothing here is playback-only. `staggered_with` gains the same shape parameters (`count`, `from`, `amount`, `grid`, `axis`, `distributeEase`).

**New tool: `pinepaper_flip`** (`pp:Flip`) — animate a layout change *without describing the motion*. Record where things are, rearrange them however you like, and the transition is derived from the difference: the one animation an author never has to specify, which is what makes it usable for re-sorts, auto-layout passes and filters nobody could enumerate in advance. It writes ordinary keyframes, so the transition scrubs and exports. Rotation is compared on the shortest arc — 359° to 1° is a two-degree move, not a near-full spin the wrong way.

**`pinepaper_play_timeline` gains rate, progress and scroll** (`pp:TimeScale`, `pp:InputDrivenPlayback`) — `set_time_scale` / `get_time_scale`, `get_progress` / `set_progress`, `bind_scroll` / `unbind_scroll` / `list_scrub_anchors`.

- Rate is deliberately unclamped: 0 freezes the clock without stopping playback, and a negative rate runs the scene backwards. Changing it rebases the clock, so the playhead does not jump. **Export is unaffected** — a scene watched at 0.5x still exports its real duration rather than a file twice as long.
- Scroll binding always releases a previous binding first: the listener holds the scene alive, so a rebind without an unbind is a leak *and* leaves two bindings scrubbing one timeline.

**`orbits` gains `phaseDegrees`.** `phase` was the single parameter in the whole relation vocabulary measured in radians, against this engine's own stated convention that angles are degrees. `phaseDegrees` now takes precedence; `phase` is kept, and documented as the exception, because changing it outright would silently re-time every scene that already sets it — a 57× error of exactly the kind the convention exists to prevent.

**`pinepaper_design_medium` was served but unlisted.** It had been missing from `manifest.json`'s tool list since it shipped — introduced above, but invisible to the marketplace listing. Caught by the prepublish guard while regenerating the manifest for the tools above.

**New tool: `pinepaper_scene_graph`** — compiles an interactive story or quiz into native items and relations: cards, answer buttons, click→event routing, exclusive-group mutex visibility, and score tracking.

- `action: 'validate'` runs the same structural check **without drawing anything** — errors, warnings, reachable nodes, cycles. Check a generated graph before committing a canvas full of cards to it.
- The schema refuses a graph the engine would refuse, and one it would silently mangle: a dangling `to`, a `start` naming no node, a non-terminal card with no way out, and **duplicate node ids** — the engine keys its node index by id, so a repeated id quietly replaces the earlier node rather than erroring.
- Two ways out of a card: `answers` waits for a click, `next` (+ `duration`) auto-advances for a linear story beat.
- The result forwards `failed`, `wired` and `cycles`. A graph can render completely and still leave relations unwired — it looks built and is inert, and that count is the only thing that says so.

**New tool: `pinepaper_query_capabilities`** — asks the engine what it can do (text styles, character effects, generators, deforms, relations) and recommends one: `list`, `find`, `coverage`, and a mood/subject-weighted `choose`.

- It reads `app.getCapabilities()`, which **warms the lazy registries first**. Generators do not exist until the heavy modules land (~1.2s after boot) and the rigging/blending/deform relation rules only register once their subsystem is touched — answered cold, the engine reports zero generators and roughly 77 of ~100 relations. `warm: false` opts out when a cheap re-read of what is already resident is enough.
- `coverage` names its own blind spots: kinds with no source wired, and entries that can be applied but not *ranked* because they carry no description. A chooser that scores on description can never recommend those, so it says so.
- `seed` gives a stable tiebreak among equal-scoring candidates; with no seed the order is stable by key. Either way a repeated call answers the same way.

**Every tool property now declares a type.** Ten inputs across `pinepaper_event`, `pinepaper_component`, `pinepaper_world3d`, `pinepaper_rigging`, `pinepaper_text_style`, `pinepaper_equation_path` and the new capabilities tool were published with a description and no `type` — valid JSON Schema, but strict function-calling clients reject a typeless property, and this server claims to work with any MCP-capable model. They are `anyOf` unions now.

**`pinepaper_connect` / `connect_ports` accept an `id`.** `update_connector` and `remove_connector` address a connector by `connectorId`, and there was previously no value a caller could correctly pass — creation returns code rather than a result, and the engine's fallback is timestamp-based. Assign your own and reuse it.

**`pinepaper_world3d` `add_object` forwards PBR material fields** — `metalness`, `roughness`, `emissiveIntensity`. *(Corrected in 1.6.8: `metalness` and `roughness` are accepted and ignored on a plain object — the prop shader declares no such uniform. They render on the mesh path. Left here rather than quietly edited, because a drifted claim is worse than a missing one.)*

Follows 1.6.6, whose dependency-security work is described below.

**Dependency security.** `puppeteer` moves to ^25, clearing GHSA-jmr9-qjv8-65gv (`extract-zip` symlink path traversal) — `@puppeteer/browsers` 3.2.1 drops `extract-zip` entirely. The published package was never exposed (puppeteer is an optional peer), but the browser tools need one, and the path was re-verified against real Chrome rather than a green unit suite that never launches a browser.

`qs` is pinned to ^6.16.0, clearing GHSA-4mjr-xmp4-gh2g — a denial of service on the **production** chain, via `@modelcontextprotocol/sdk` → `express`. `npm audit` reported zero against it, as it did through the 1.6.6 work: its registry feed lags GitHub's. Verified instead with an OSV sweep of all 82 production packages, which is clean.

**Engine requirement.** Several capabilities this server has always emitted correct calls for did nothing until recent FxTool builds: **physics** (the step callback was never registered, so nothing moved), scene-wide **GPU filters** on the WebGPU tier, **map region colour animation** (which reported success while animating nothing), and `modify_item`'s `pathData`. No change was needed here — the calls were right — but run an FxTool from 2026-08-29 or later to get them.

## What's new in 1.6.6

Dependency security, no new tools and no API changes:

- **10 vulnerable transitive pins cleared** (21 advisories: 1 critical, 13 high, 6 moderate, 1 low) across `basic-ftp`, `fast-uri`, `js-yaml`, `path-to-regexp`, `ws`, `ip-address`, `qs`, `flatted`, `body-parser` and `ajv`. Each is pinned to a floor in `overrides` so neither resolver can drift back.
- **Root cause was a stale committed `bun.lock`.** It pinned the vulnerable versions while `package-lock.json` had already re-resolved most of them — and `bun test`/`bun run build` install from `bun.lock`, so that was the tree in use. Both lockfiles now agree.
- **`npm audit` reported zero** against all of this; its registry advisory feed lags GitHub's. Verified instead with an OSV.dev sweep of both lockfiles, red-tested against the previous commit.
- **`manifest.json` version parity is now tested.** It had silently sat at 1.6.4 through the 1.6.5 release.

Exposure note: `puppeteer` has been an optional peer since 1.6.5, so its chain (`basic-ftp`, `ws`, `ip-address`, `js-yaml`) never reached installs of this package. The `@modelcontextprotocol/sdk` chain (`fast-uri`, `path-to-regexp`, `qs`, `body-parser`, `ajv`) is the production surface.

## What's new in 1.6.5

Security hardening, no new tools:

- **Generated code is breakout-proof.** Three emitters wrapped user text in hand-escaped quotes without escaping backslashes (CodeQL `js/incomplete-sanitization`, High ×3) — an input like ``x\'; evil()`` could land outside the string in emitted code. All string literals now emit via `JSON.stringify`; regression tests pin the class.
- **Puppeteer is now an optional peer.** The 4 browser tools lazy-load it and explain the one-line install (`npm i puppeteer`) when absent. The default dependency tree drops the headless-browser download, its install script, and its large transitive tree (`tar-fs`/`bare-*` — the usual "obfuscated code" scanner alerts). Default deps: `@modelcontextprotocol/sdk` + `zod`.
- **Slimmer tarball.** Compiled test fixtures no longer ship in `dist/`.

## What's new in 1.6.4

Fourteen new tools (121 → 135) and new actions across the surface — the release that catches the agent surface up with the engine.

**3D worlds.** `pinepaper_world3d` — a real depth-buffered 3D world under the canvas: terrain presets (`forest`, `snowMountain`, `field`, `jungle`), sun shadows, an addressable actor stage and a directed camera (`follow`/`fixed`/`orbit`). `add_actor` with `live: true` puts a rigged canvas character INTO the world, performing — walk cycle, expressions and all. `describe` returns the engine's own parameter schema, so the docs cannot drift.

**Motion capture & characters.** `pinepaper_rigging` gains `import_bvh` (CMU/Mixamo mocap → a new rig, stick figure included), `retarget_bvh` (drive an *existing* rig by bone name — the result reports matched/unmatched bones) and `import_spine` (Spine JSON). New `pinepaper_import_layered_character` lands a layer-decomposed illustration as role-bound parts — blink and smile work with zero wiring (check `rolesWired` in the result).

**Video editing.** `pinepaper_media` gains `set_time_remap` (speed ramps, freeze frames, reverse), `speed_ramp`, `match_cut` (subject-aligned cuts via on-device detection), `apply_track_matte` (a headline filled with footage; `live: true` tracks an animating matte) and `stop_live_matte`.

**Design systems.** `pinepaper_brand_kit` (plan with WCAG contrast audit, then apply), `pinepaper_component` (master/instance with overrides that survive master updates), `pinepaper_artboard` (retarget a finished design to a new format), `pinepaper_comment`, `pinepaper_provenance`, `pinepaper_scene_diff` — plus `pinepaper_transform` `fit` (contain/cover).

**Typography & imagery.** `pinepaper_text_style` (stacked-layer display titles + variable-font weight/width/slant as animatable properties), `pinepaper_shatter_image` (raster → tile grid, inert until animated), `pinepaper_compose` (the collage patterns), and `pinepaper_image_filter` now documents the full GPU registry — grain, scanlines, duotone, bloom, halation, lightShafts, paletteMap, and the second-input set (displace, refract, trackMatte, datamosh) — plus `analyze_palette`/`recolor_palette` (read an image's palette, recolor another to match, shading preserved).

**Games & data.** `pinepaper_game` (deterministic A* pathfinding that feeds `moves_along_path`, tilemaps with merged collision rects), `pinepaper_audio_beats` (beat detection → `animate_to_beat`), `pinepaper_template_params`, and Figma import via `pinepaper_import_asset`.

**Agent economics.** `pinepaper_agent_export` gains `estimateOnly` — preflight an export's size without rendering it; GIF exports are capped at 15s with a clear message instead of an OOM.

<details>
<summary>What's new in 1.6.0</summary>

- **Image editing tools**: `pinepaper_crop_image` (one-shot crop, keeps the item's id and relations) and `pinepaper_chroma_key` (green-screen background removal with auto-estimated thresholds)
- **`pinepaper_media` gains `set_clip`** — re-trim an already-uploaded video/audio clip
- **Shader auras** in `pinepaper_apply_effect`: `heatmap`, `liquid_metal`, `gem_smoke` (WebGL2, silhouette-clipped)
- **`pinepaper_image_filter` fixed and expanded** — routed to the real GPU filter engine
- **README as an MCP resource** — clients can read `pinepaper://docs/readme` (and per-language variants) without leaving the protocol
- This README, in 9 languages, with live animated examples

</details>


## Toolkits & Token Budget

183 tools is a lot of context. The server ships a **toolkit** system that serves only the tools a given client needs, plus a **verbosity** system that controls how long each tool description is.

**Toolkit profiles** (`PINEPAPER_TOOLKIT`):

| Profile | Contents |
|---------|----------|
| `core` | **The default up to 1.7.2.** The craft tools the server's instructions point to, the agent workflow, canvas and query tools, plus every tool those name, so no listed tool points at a missing one. About half the tokens of `agent`. Anything else loads on demand (below) |
| `full` | Every tool, no filtering |
| `agent` | Every tool except the diagnostics (`pinepaper_get_performance_metrics`, `pinepaper_diagnostic_report`) and `pinepaper_register_item` |
| `diagram` | Canvas + diagram + query/export |
| `map` | Canvas + map + query/export |
| `font` | Canvas + font + letter collage + export |
| `minimal` | **The default from 1.7.3.** A short list: agent workflow, browser, canvas, export and the guide. Everything else loads on demand (below) |
| `starter` | The agent lane's first five tools, for a first scene: `pinepaper_agent_batch_execute`, `pinepaper_keyframe_animate`, `pinepaper_pattern`, `pinepaper_agent_export`, `pinepaper_lint_scene` |
| `lane` | **The agent lane**: exactly eight tools — `pinepaper_agent_batch_execute`, `pinepaper_keyframe_animate`, `pinepaper_pattern`, `pinepaper_agent_export`, `pinepaper_lint_scene`, `pinepaper_event`, `pinepaper_clear_canvas`, `pinepaper_register_custom_relation` — shown with descriptions that carry the rules an agent otherwise learns by failing (the keyframe shape, an item's words and look inside `properties`, a position being the item's centre, the export's 5 s default). The whole contract, instructions included, is ~4.3k tokens. For scripted builds of shapes, text, keyframes and relations; use `core` for characters, styled scenes, maps, diagrams and sound |

**Verbosity tiers** (`PINEPAPER_VERBOSITY`): `verbose`, `compact` (default), `minimal`.

**Load on demand.** Every client starts on `minimal` (from 1.7.3; up to 1.7.2 it was `core`). When a task needs more, the model calls `pinepaper_set_toolkit` with `load`: a group (`{"load": ["map"]}`, `["diagram"]`, `["font"]`, `["physics"]`, …) or a tool's own name. The tools are added for the session, along with any tools they mention, and the client is told the list changed. The server logs each client's name at start-up.

`PINEPAPER_TOOLKIT` always wins. You can also hand-pick tools with `PINEPAPER_TOOLS` (comma-separated names), or switch profiles at runtime with the `pinepaper_set_toolkit` tool. Start with `pinepaper_tool_guide` to have the server explain its own surface.

## Features

### 🤖 Agent Flow Mode (enforced by default)

- **Auto-Connection**: Browser connects automatically on first tool call (headless mode)
- **Auto-Session**: Agent sessions start automatically — just start creating
- **Batch Operations**: Execute multiple operations in one call (~10x faster)
- **Smart Exports**: Auto-detect optimal format for Instagram, TikTok, YouTube, etc.

```
"Create a red pulsing text that says HELLO"  # Browser auto-connects
"Create 5 items in batch, then export for TikTok"
"Analyze the scene and recommend export format"
```

**No manual setup required** — just start making tool calls.

### 🔄 Relations (Behavior-Driven Animation)

The **key feature** — describe HOW items should behave, and the engine solves the motion every frame. 39 relation types are available via `pinepaper_add_relation`. Relations are compositional: one item can carry several at once.

**Spatial & motion**

| Relation | Description |
|----------|-------------|
| `orbits` | Circular motion around a target |
| `follows` | Move toward target (with offset) |
| `attached_to` | Fixed offset from target |
| `maintains_distance` | Hold a set distance |
| `points_at` | Rotate to face target |
| `mirrors` | Mirror target's position |
| `parallax` | Depth-scaled movement |
| `bounds_to` | Stay within an area |
| `wave_through` | Wave propagation across items |
| `moves_along_path` | Travel along a path or equation |

**Structural layout**

Static composition expressed as edges instead of hardcoded coordinates. Placement is derived from the target's bounds and re-derived each frame, so moving or resizing the target brings the dependent along — and the layout stays editable as graph data.

| Relation | Description |
|----------|-------------|
| `on_top_of` | Source's bottom edge rests on the target's top edge — stacking (`gap`, `align`, `overhang`) |
| `below` | Mirror of `on_top_of` — source's top edge on the target's bottom edge |
| `beside` | Flank the target left or right (`side`, `gap`, `align`) |
| `inside` | Place within the target's bounds at a 9-way `anchor`, inset by `padding` |
| `centered_on` | Source center = target center + (`offsetX`, `offsetY`); concentric at zero |
| `aligned_with` | Match the target on one `axis` only, leaving the other free (`axis` is required) |

**Structure & construction**

| Relation | Description |
|----------|-------------|
| `is_midpoint_of` | Sit at the midpoint of two items |
| `lies_on_line` | Constrain onto a line |
| `is_centroid_of` | Sit at the centroid of a set |
| `is_circumcenter_of` | Sit at the circumcenter |
| `concentric_with` | Share a center |
| `circumscribes` | Enclose a target |
| `indicates` | Point out / annotate |
| `construction_reveal` | Staged geometric reveal |

**Animation & camera**

| Relation | Description |
|----------|-------------|
| `animates` | Drive a property over time |
| `grows_from` | Scale in from an origin |
| `staggered_with` | Offset timing across a set |
| `morphs_to` / `group_morphs_to` | Shape morphing |
| `camera_follows` / `camera_animates` | Camera behavior |

**Deterministic binding (Expression IR)**

| Relation | Description |
|----------|-------------|
| `driven_by` | Bind one property to another: `source.p = target.p * multiplier + offset`, optionally clamped. For `fillColor`/`strokeColor` the driven value interpolates `colorFrom`→`colorTo`, so a relation can drive color. |
| `time_expression` | Self-relation: drive a property by a math expression of `t` (scene time) and `v` (base value), e.g. `sin(t*2)*50 + v`. |

With `signal: true` these compile to a pure `f(t)` Expression IR, making them scrub-, loop-, and replay-stable. Expressions using `random()` or unknown symbols fall back to per-frame evaluation.

**Event-driven scene chains**

| Relation | Description |
|----------|-------------|
| `on_event_fire_after` | When source event fires, pulse the target event after a delay (chaining primitive) |
| `on_event_add_relation` | On fire, add a relation to an item — the scene evolves itself |
| `on_event_remove_relation` | On fire, tear a relation down |
| `on_event_set_color` | On fire, set fill/stroke color |
| `on_event_set_property` | On fire, set any item property |
| `on_event_set_visibility` | On fire, show/hide |

Create channels with `pinepaper_event` (`create` → `eventId`, `pulse` → fire it). Chain beats with `on_event_fire_after` on the `canvas` timeline to author a long scene as a graph of timed beats instead of a keyframe track.

**Extras**: relations can target the live pointer via the reserved `targetId` `'cursor'`, and any relation can carry `params.window = { start, end?, repeat? }` to gate when it is active (`repeat`: `once` | `loop` | `pingpong`).

### 🎨 Item Creation & Geometry

```
"Create a blue circle at position 200, 300 with radius 50"
"Create text saying 'Welcome' with font size 72"
"Draw the perpendicular bisector of AB"
```

Beyond basic shapes, `pinepaper_geometry` provides construction primitives, `pinepaper_group` handles group/ungroup/break-apart, and `pinepaper_arrange` controls z-order (bring forward/back/front/back).

### 🎬 Simple Animations

For quick looping effects: `pulse`, `rotate`, `bounce`, `fade`, `wobble`, `slide`, `typewriter`. For timed work use `pinepaper_keyframe_animate`; query the valid targets with `pinepaper_get_animatable_properties` and `pinepaper_get_available_easings`.

### 🖼️ Background Generators

31 procedural generators via `pinepaper_execute_generator` (list them with `pinepaper_list_generators`):

`drawBlobs`, `drawBokeh`, `drawCircuit`, `drawFluidFlow`, `drawFormulaArt`, `drawFunctionPlot`, `drawGeometricAbstract`, `drawGlobeWireframe`, `drawGradientMesh`, `drawGrid`, `drawHalftone`, `drawLowPoly`, `drawNoiseTexture`, `drawOrganicFlow`, `drawParametricCollection`, `drawParametricCurve`, `drawPattern`, `drawPeaks`, `drawRibbons`, `drawScatter`, `drawShaderArt`, `drawSimulation`, `drawSpectrumAnalyzer`, `drawStackedCircles`, `drawStackedWaves`, `drawSunburst`, `drawSunsetScene`, `drawTruchet`, `drawWaves`, `drawWindField`, `drawYeganehMountains`

### 📐 Diagram Tools

Create flowcharts, UML diagrams, network diagrams, and more:

```
"Create a flowchart for user login process"
"Make a UML class diagram for the User class"
"Design a network topology with 3 servers connected to a cloud"
```

- **Shape types** — Flowchart: process, decision, terminal, data, document, database, preparation · UML: uml-class, uml-usecase, uml-actor · Network: cloud, server · Basic: rectangle, circle, triangle, star
- **Connectors** — smart routing (orthogonal, direct, curved), arrow styles (classic, stealth, diamond, circle, none), animated bolt effect, labels
- **Auto-layout** — hierarchical, force-directed, tree, radial, grid
- **Mermaid** — import existing diagrams with `pinepaper_import_mermaid`

### 🗺️ Maps

Choropleths, region styling, and data-driven map animation via `pinepaper_map`, `pinepaper_map_regions`, `pinepaper_map_animation`, and `pinepaper_map_data`.

### 🔤 Typography

`pinepaper_font` covers font loading and text-to-path work; `pinepaper_create_letter_collage` and `pinepaper_animate_letter_collage` build and animate letterform collages.

### 🔍 Asset Search & Import

Search and import free SVG icons:

- **Iconify**: 200,000+ icons from multiple icon sets
- **Font Awesome**: 2,000+ free icons (CC BY 4.0)

### 🖼️ Image Processing & Object Detection

Import images, then use `pinepaper_image_filter`, `pinepaper_lasso`, and `pinepaper_cutout_style` to process them. `pinepaper_detect_objects` runs object detection (with text queries) and can composite results as nodes; `pinepaper_extract_object` pulls a single object out.

### 🧠 Ontology & Validation

The server keeps a design graph of the canvas, so an AI can inspect and critique its own work: `pinepaper_get_canvas_ontology`, `pinepaper_query_ontology`, `pinepaper_analyze_design`, `pinepaper_validate_design`, `pinepaper_validate`, and `pinepaper_validate_scene`.

### 📊 Performance Metrics

Built-in performance tracking helps AI assistants optimize workflows:

- Automatic timing for all tool operations
- Phase breakdown (validation, code generation, execution, screenshots)
- Export formats: summary, detailed JSON, CSV
- Self-optimization through `pinepaper_get_performance_metrics`

### 📊 Training Data Export

Generate instruction/code pairs for LLM fine-tuning:

```json
{
  "instruction": "moon orbits earth at radius 100",
  "code": "app.addRelation('item_1', 'item_2', 'orbits', {radius: 100})"
}
```

## Tools Reference

All 183 tools, grouped by the tag used for toolkit filtering.

### Canvas (`canvas`)
| Tool | Description |
|------|-------------|
| `pinepaper_set_background_color` | Set background color |
| `pinepaper_set_canvas_size` | Set canvas dimensions |
| `pinepaper_get_canvas_size` | Read canvas dimensions |
| `pinepaper_clear_canvas` | Clear the canvas |
| `pinepaper_refresh_page` | Reload the studio page |
| `pinepaper_background` | Manage background layers |

### Item Creation (`core`)
| Tool | Description |
|------|-------------|
| `pinepaper_create_item` | Create text, shapes, graphics |
| `pinepaper_equation` | Render native LaTeX equations, morph terms, and animate ValueTrackers / alwaysRedraw |
| `pinepaper_modify_item` | Change item properties |
| `pinepaper_delete_item` | Remove an item |
| `pinepaper_create_grid` | Create items in a grid layout |
| `pinepaper_create_glossy_sphere` | Create 3D glossy sphere effect |
| `pinepaper_create_diagonal_stripes` | Create diagonal stripe pattern |
| `pinepaper_geometry` | Geometric construction primitives |
| `pinepaper_group` | Group / ungroup / break apart |
| `pinepaper_arrange` | Z-order: bring forward/back/front/back |
| `pinepaper_path` | Booleans, simplify, outline stroke, repeat patterns, lock |

### Batch (`batch`)
| Tool | Description |
|------|-------------|
| `pinepaper_batch_create` | Create multiple items at once |
| `pinepaper_batch_modify` | Modify multiple items at once |

### Import (`import`)
| Tool | Description |
|------|-------------|
| `pinepaper_import_motion_capture` | Import or retarget a BVH motion-capture clip |
| `pinepaper_video_to_animation` | Copy a performance from a video or pose landmarks onto a rig |
| `pinepaper_import_svg` | Import SVG markup |
| `pinepaper_import_image` | Import a raster image |
| `pinepaper_detect_objects` | Detect objects in an image (text queries, composite as nodes) |
| `pinepaper_extract_object` | Extract a detected object |

### Assets (`assets`)
| Tool | Description |
|------|-------------|
| `pinepaper_search_assets` | Search SVG assets across repositories |
| `pinepaper_import_asset` | Import asset from search results |

### Relations (`relations`)
| Tool | Description |
|------|-------------|
| `pinepaper_add_relation` | Create a behavioral relationship |
| `pinepaper_remove_relation` | Remove a relationship |
| `pinepaper_query_relations` | Find existing relations |
| `pinepaper_register_custom_relation` | Register a custom relation type |

### Animation (`animation`)
| Tool | Description |
|------|-------------|
| `pinepaper_sound` | Synthesis: tones, chords, SFX, sound-as-waveform-path |
| `pinepaper_motion` | Generator motion engine: group and field motions |
| `pinepaper_animate` | Apply a simple loop animation |
| `pinepaper_keyframe_animate` | Timed keyframe animation |
| `pinepaper_choreograph` | Acting for any item: hop, bounce, roll, fly, peek with squash and stretch |
| `pinepaper_play_timeline` | Control playback, rate, progress, scroll-driven scrubbing |
| `pinepaper_stagger` | Shape a delay across many items |
| `pinepaper_pattern` | Move many items with one stored declaration (wave, stagger) |
| `pinepaper_flip` | Animate a layout change without describing the motion |
| `pinepaper_get_animatable_properties` | List animatable properties |
| `pinepaper_get_available_easings` | List easing functions |
| `pinepaper_construction_sequence` | Staged construction animation |
| `pinepaper_hand_drawn` | Hand-drawn line: a rough, bowed outline, or a stroke that draws itself on |
| `pinepaper_pen_figure` | A pen draws a mathematical figure, the ink appearing behind it |

### Masks (`masks`)
| Tool | Description |
|------|-------------|
| `pinepaper_apply_animated_mask` | Apply an animated mask |
| `pinepaper_apply_custom_mask` | Apply a custom mask |
| `pinepaper_remove_mask` | Remove a mask |
| `pinepaper_get_mask_types` | List mask types |
| `pinepaper_get_mask_animations` | List mask animations |

### Camera (`camera`)
| Tool | Description |
|------|-------------|
| `pinepaper_camera` | Camera state control |
| `pinepaper_camera_animate` | Animate the camera |
| `pinepaper_camera_director` | Shot-level camera direction |

### Scene & Events (`scene`)
| Tool | Description |
|------|-------------|
| `pinepaper_create_scene` | Create a scene |
| `pinepaper_manage_scenes` | Manage scenes |
| `pinepaper_scene_playback` | Scene playback control |
| `pinepaper_scene_graph` | Interactive story / quiz card scene graph |
| `pinepaper_sequence` | Relative timeline positions for a run of clips |
| `pinepaper_sequence` | Relative timeline positions for a run of clips |
| `pinepaper_event` | Create / pulse event channels for scene chains |

### Generators, Effects & Filters
| Tool | Description |
|------|-------------|
| `pinepaper_execute_generator` | Run a background generator |
| `pinepaper_list_generators` | List available generators |
| `pinepaper_generate` | AI image generation in the PinePaper cloud (charged; needs a cloud key) |
| `pinepaper_generate_estimate` | Free price check, and the model list |
| `pinepaper_generate_status` | Collect a generation that outlived its timeout |
| `pinepaper_styled_scene` | One composition drawn in a built-in style |
| `pinepaper_draw_weave` | Woven cloth as vector threads: plain, twill, basket, herringbone |
| `pinepaper_draw_knots` | Embroidered knots with shadow and highlight, where you place them |
| `pinepaper_draw_sashiko` | Sashiko running-stitch patterns on ground cloth |
| `pinepaper_draw_subdivision` | Mondrian, Swiss, Bauhaus and minimal rectangle compositions |
| `pinepaper_apply_effect` | Apply sparkle, blast, and other effects |
| `pinepaper_look` | Restyle an item or the whole scene as a named look, graded for fidelity |
| `pinepaper_original_character` | Original characters from a base rig and a variant; a cast from seeds |
| `pinepaper_morph_sequence` | One element through many states, with the camera riding the morphs |
| `pinepaper_emitter` | Particles as a saved, deterministic item: bursts and trails |
| `pinepaper_instances` | Thousands to a million similar marks as one item: swarms, starfields, rain |
| `pinepaper_render_hook` | Custom per-frame drawing a saved scene carries |
| `pinepaper_text_effect` | 37 character-level text animations; replaces the text with one keyframed item per character |
| `pinepaper_add_filter` | Add an image filter |
| `pinepaper_relight` | Light the 3D world with point and directional lights |
| `pinepaper_shader_graph` | Pixel graphs (relight, depth of field, bloom) over an item or the scene |

### Editing (`selection`, `transform`, `history`)
| Tool | Description |
|------|-------------|
| `pinepaper_selection` | Selection management |
| `pinepaper_transform` | Transform items — fit to frame, nudge, flip, reorder |
| `pinepaper_history` | Undo / redo |
| `pinepaper_compose` | Arrange items into a named collage pattern and film it |
| `pinepaper_design_medium` | What makes the marks — media with honest fidelity, and needlepainting |
| `pinepaper_brand_kit` | Apply brand colours / fonts by role, with a contrast audit |
| `pinepaper_ui_kit` | Phone lock screen, notifications, prompt box, toggle, ad and calendar cards, on brand |
| `pinepaper_component` | Reusable master + instances, with per-instance overrides |
| `pinepaper_artboard` | Resize the artboard; per-item reflow constraints |
| `pinepaper_comment` | Notes pinned to an item, a point and/or a moment |
| `pinepaper_provenance` | Where an item came from; what depends on it |
| `pinepaper_scene_diff` | What changed between two scene states |
| `pinepaper_audio_beats` | Detect beats; bake an item's animation onto them |
| `pinepaper_template_params` | Templates with typed, coerced inputs |
| `pinepaper_render_batch` | One creative per data row: apply the row, export it |

### Image Processing (`image_processing`)
| Tool | Description |
|------|-------------|
| `pinepaper_image_filter` | Apply image filters |
| `pinepaper_crop_image` | Crop an image to a rect (optional aspect ratio) |
| `pinepaper_chroma_key` | Key out a background color (auto-estimates threshold) |
| `pinepaper_shatter_image` | Split a raster into a tile grid (inert until animated; group adopts the original id) |
| `pinepaper_lasso` | Lasso selection on images |
| `pinepaper_cutout_style` | Cutout styling |

### Composition (`precomp`, `deform`, `sprite`, `interaction`)
| Tool | Description |
|------|-------------|
| `pinepaper_precomp` | Pre-composition management |
| `pinepaper_deform` | Deformation tools |
| `pinepaper_sprite_sheet` | Sprite sheet handling |
| `pinepaper_interaction` | Click, hover, and drag interactions |

### Data Visualization (`dataviz`)
| Tool | Description |
|------|-------------|
| `pinepaper_create_chart` | Create a chart |
| `pinepaper_equation_path` | Function / parametric / Fourier equation paths |

### Diagram (`diagram`)
| Tool | Description |
|------|-------------|
| `pinepaper_create_diagram_shape` | Create flowchart/UML/network shapes with ports |
| `pinepaper_connect` | Connect items with smart connectors |
| `pinepaper_connect_ports` | Connect specific ports on items |
| `pinepaper_add_ports` | Add connection ports to items |
| `pinepaper_auto_layout` | Auto-arrange items using layout algorithms |
| `pinepaper_get_diagram_shapes` | List available diagram shapes |
| `pinepaper_update_connector` | Update connector style/label |
| `pinepaper_remove_connector` | Remove a connector |
| `pinepaper_diagram_mode` | Control diagram editing mode |
| `pinepaper_import_mermaid` | Import a Mermaid diagram |

### Map (`map`)
| Tool | Description |
|------|-------------|
| `pinepaper_map` | Create / configure a map |
| `pinepaper_map_regions` | Region styling and selection |
| `pinepaper_map_animation` | Animate a map |
| `pinepaper_map_data` | Bind data to a map |
| `pinepaper_globe` | Globe mode + world tour |

### Media (`media`)
| Tool | Description |
|------|-------------|
| `pinepaper_media` | Video/audio + editing: upload, trim, time remap / speed ramps, match cut, track matte (live) |

### Rigging (`rigging`)
| Tool | Description |
|------|-------------|
| `pinepaper_rigging` | Skeletons, bones, IK, breakdown poses; BVH mocap import/retarget, Spine import |
| `pinepaper_import_layered_character` | Decomposed character layers → role-bound parts (blink/smile work immediately) |
| `pinepaper_design_system` | DTCG design systems + 18 composable aesthetic styles |
| `pinepaper_stick` | The vendored stick-figure kit: figure and set |
| `pinepaper_story` | Prose becomes a scene: distill, assemble, plan a book |
| `pinepaper_character` | Place a figure from the design graph and direct it with beats — no geometry, no bones, no poses |

### Typography (`font`, `letter_collage`)
| Tool | Description |
|------|-------------|
| `pinepaper_font` | Font loading and text-to-path |
| `pinepaper_text_style` | Display text styles (stacked-layer titles) + variable-font axes |
| `pinepaper_create_letter_collage` | Create a letterform collage |
| `pinepaper_animate_letter_collage` | Animate a letterform collage |

### Simulation & Utilities (`magic`, `physics`, `measurement`, `template`)
| Tool | Description |
|------|-------------|
| `pinepaper_magic` | High-level "make it look good" helpers |
| `pinepaper_physics` | Physics simulation |
| `pinepaper_game` | Game logic: A* pathfinding (feeds moves_along_path) + tilemaps with collision rects |
| `pinepaper_world3d` | 3D world under the canvas: terrain presets, live-sprite actors, follow/orbit camera |
| `pinepaper_measurement` | Measurement and annotation |
| `pinepaper_apply_template` | Apply a scene template |

### Query (`query`)
| Tool | Description |
|------|-------------|
| `pinepaper_get_items` | Get canvas items |
| `pinepaper_get_relation_stats` | Relation statistics |
| `pinepaper_query` | General canvas query |
| `pinepaper_query_capabilities` | Query and recommend capabilities |

### Ontology (`ontology`)
| Tool | Description |
|------|-------------|
| `pinepaper_get_canvas_ontology` | Get the canvas design graph |
| `pinepaper_query_ontology` | Query the design graph |
| `pinepaper_design_proof` | Record and query measured design proofs |
| `pinepaper_analyze_design` | Analyze design quality |
| `pinepaper_validate_design` | Validate against design rules |
| `pinepaper_validate` | General validation |
| `pinepaper_beat_cuts` | Cut points on the music's beats or bars; split a clip at each |
| `pinepaper_query_mutations` | A property's keyframe series over time |
| `pinepaper_accessibility_check` | Text contrast and flashing (WCAG), as a heuristic screen |
| `pinepaper_validate_scene` | Validate scene integrity |
| `pinepaper_instantiate_ontology` | Compile a pp: design graph into a scene |
| `pinepaper_lint_scene` | Relational-density audit + structural-relation suggestions |

### Export (`export`)
| Tool | Description |
|------|-------------|
| `pinepaper_export_svg` | Export animated SVG |
| `pinepaper_export_scene` | Export the scene: a summary, or a restorable project file (`full: true`) |
| `pinepaper_import_scene` | Restore a scene from a full export file |
| `pinepaper_place_on_surface` | Put a UI onto a screen in a photo |
| `pinepaper_export_training_data` | Export LLM training pairs |
| `pinepaper_export_widget` | Export an embeddable widget |
| `pinepaper_export_widget_html` | Export widget HTML |
| `pinepaper_capture_frames` | Capture deterministic frames |

### Agent Flow (`agent`)
| Tool | Description |
|------|-------------|
| `pinepaper_agent_start_job` | Start a content creation job session |
| `pinepaper_agent_end_job` | End job with summary and recommendations |
| `pinepaper_agent_reset` | Quick canvas reset without page refresh |
| `pinepaper_agent_batch_execute` | Execute multiple operations in batch |
| `pinepaper_interchange` | Lottie, dotLottie, GLB, BVH, PNG sequence |
| `pinepaper_agent_export` | Smart export with platform auto-detection |
| `pinepaper_export_store` | Recover an export the studio is still holding — list, save to a file, or release |
| `pinepaper_agent_analyze` | Analyze content for export recommendations |

### Browser (`browser`)
| Tool | Description |
|------|-------------|
| `pinepaper_browser_connect` | Connect to the studio |
| `pinepaper_browser_disconnect` | Disconnect |
| `pinepaper_browser_screenshot` | Take a screenshot |
| `pinepaper_browser_status` | Connection status |

### Guide & Diagnostics
| Tool | Description |
|------|-------------|
| `pinepaper_tool_guide` | Server-side guide to the tool surface |
| `pinepaper_set_toolkit` | Switch toolkit profile at runtime |
| `pinepaper_get_performance_metrics` | Get execution timing metrics |
| `pinepaper_diagnostic_report` | Diagnostic report |
| `pinepaper_report_bug` | Submit an authenticated bug report to PinePaper Cloud (requires `PINEPAPER_API_KEY`) |

### Escape Hatches (`custom_code`, `p5`, `register`)
| Tool | Description |
|------|-------------|
| `pinepaper_execute_custom_code` | Run custom code against the app |
| `pinepaper_p5_draw` | p5.js-style drawing |
| `pinepaper_register_item` | Register an externally created item |

## Examples

### Solar System

```
1. Create a yellow circle as the sun (radius 60) at center
2. Create a blue circle as Earth (radius 20)
3. Create a gray circle as the Moon (radius 8)
4. Add relation: Earth orbits Sun at radius 151, speed 0.3
5. Add relation: Moon orbits Earth at radius 40, speed 0.8
```

### Animated Logo

```
1. Create text "BRAND" with font size 96
2. Apply pulse animation with speed 0.5
3. Apply sparkle effect with gold color
4. Add sunburst background
```

### Following Labels

```
1. Create a circle as "player"
2. Create text "Player 1" as the label
3. Add relation: label follows player with offset [0, -50]
```

### Event-Driven Scene Chain

```
1. Create events e0, e1, e2 (one per beat)
2. Chain them: on_event_fire_after e0 → e1 (delay 2000, timeline: canvas)
3. Chain: on_event_fire_after e1 → e2 (delay 2000, timeline: canvas)
4. Give beat 1 a reaction: on_event_add_relation e1 → planet (type: orbits)
5. Give beat 2 a reaction: on_event_set_color e2 → planet (color: #ff3300)
6. Pulse e0 to start — the whole chain is scrub- and replay-stable
```

### Flowchart Diagram

```
1. Create a terminal shape with label "Start"
2. Create a process shape with label "Get Input"
3. Create a decision shape with label "Valid?"
4. Create a terminal shape with label "End"
5. Connect Start → Get Input
6. Connect Get Input → Valid?
7. Connect Valid? → End (label: "Yes")
8. Connect Valid? → Get Input (label: "No", routing: curved)
9. Apply hierarchical auto-layout
```

### Network Diagram

```
1. Create a cloud shape with label "Internet"
2. Create 3 server shapes with labels "Web", "API", "DB"
3. Connect Internet → Web (label: "HTTPS")
4. Connect Web → API (label: "REST")
5. Connect API → DB (label: "SQL")
6. Apply force-directed auto-layout
```

## Architecture

The server does not draw anything itself. It validates a tool call, generates JavaScript that calls PinePaper Studio's `app.*` API, and executes it in the browser — so the studio app stays the single source of truth for behavior.

```
┌─────────────────────────────────────────────────────────────┐
│                 AI Client (Claude, etc.)                    │
│                          │                                  │
│                    MCP Protocol                             │
│                          │                                  │
│              ┌───────────▼───────────┐                      │
│              │  PinePaper MCP Server │                      │
│              │  ┌─────────────────┐  │                      │
│              │  │  Tool Handlers  │  │  validate + route    │
│              │  └────────┬────────┘  │                      │
│              │           │           │                      │
│              │  ┌────────▼────────┐  │                      │
│              │  │ Code Generator  │  │  emit app.* calls    │
│              │  └────────┬────────┘  │                      │
│              └───────────┼───────────┘                      │
│                          │                                  │
│              ┌───────────▼───────────┐                      │
│              │   PinePaper Studio    │  execute in browser  │
│              │   (Browser/App)       │                      │
│              └───────────────────────┘                      │
└─────────────────────────────────────────────────────────────┘
```

## Development

### Setup

> Installing pulls Chrome down through Puppeteer (~320 MB). If that is more than
> the machine can spare, [cloud.pinepaper.studio](https://cloud.pinepaper.studio)
> runs the same server over HTTP with nothing to install.

```bash
git clone https://github.com/pinepaper/mcp-server.git
cd mcp-server

# Using npm
npm install
npm run build

# Using bun (recommended)
bun install
bun run build
```

### Claude Desktop extension (.mcpb)

Each release ships it ready-made ([latest](https://github.com/pinepaper/mcp-server/releases/latest/download/pinepaper-mcp-server.mcpb)). `bun run build:mcpb` builds `mcpb/pinepaper-mcp-server-<version>.mcpb`, a one-file Claude Desktop extension: open it and Desktop installs the server, with no config file to edit. The extension drives your installed Google Chrome (choose another Chromium-based browser in its settings), and its settings also set the export folder and the tool list.

### Test with MCP Client (Local)

1. Build the server:
   ```bash
   bun run build
   ```

2. Add to your MCP client config (example for Claude Desktop on macOS: `~/Library/Application Support/Claude/claude_desktop_config.json`):
   ```json
   {
     "mcpServers": {
       "pinepaper": {
         "command": "node",
         "args": ["/full/path/to/mcp-server/dist/cli.js"]
       }
     }
   }
   ```

3. Restart your MCP client

4. Test with: "What PinePaper tools do you have available?"

### Run Tests

Tests run on the Bun test runner.

```bash
bun test

# With coverage
bun test --coverage

# Typecheck
bun run typecheck
```

### Manifest Check

`manifest.json`'s `tools[]` must stay in sync with the served tool surface. This is enforced on publish (`prepublishOnly`), and you can run it directly:

```bash
bun run check:manifest   # verify
bun run fix:manifest     # rewrite manifest to match source
```

### Development Watch Mode

```bash
bun run dev
```

## Internationalization (i18n)

PinePaper MCP Server supports 51 languages, providing localized tool descriptions and messages for AI agents.

### Supported Languages

| Category | Languages |
|----------|-----------|
| **European** | English, Spanish, French, German, Italian, Portuguese (+ Brazilian), Dutch, Polish, Russian, Ukrainian, Swedish, Danish, Norwegian, Finnish, Czech, Greek, Hungarian, Romanian, Turkish, Icelandic |
| **East Asian** | Chinese (Simplified & Traditional), Japanese, Korean |
| **Southeast Asian** | Thai, Vietnamese, Indonesian, Malay, Tagalog, Filipino |
| **South Asian** | Hindi, Bengali, Tamil, Telugu, Marathi, Gujarati, Kannada, Malayalam, Punjabi, Urdu |
| **Middle Eastern** | Arabic, Hebrew, Persian (RTL support) |
| **Indigenous (Canada)** | Chipewyan, Cree, Michif, Inuktitut, Mi'kmaq, Mohawk, Ojibwe |

### Setting Language

Set the `PINEPAPER_LOCALE` environment variable:

```json
{
  "mcpServers": {
    "pinepaper": {
      "command": "npx",
      "args": ["-y", "@pinepaper.studio/mcp-server"],
      "env": {
        "PINEPAPER_LOCALE": "ja"
      }
    }
  }
}
```

Or programmatically:

```typescript
import { setLocale, t } from '@pinepaper.studio/mcp-server';

setLocale('fr');
const description = t('tools.pinepaper_create_item.description');
```

### Adding New Languages

1. Create a new locale file in `src/i18n/locales/` (e.g., `xx.ts`)
2. Copy the structure from `en.ts`
3. Translate all strings
4. Export from `src/i18n/locales/index.ts`
5. Add to the `localeMap`

See [CONTRIBUTING.md](CONTRIBUTING.md) for detailed guidelines.

## Configuration

### Environment Variables

| Variable | Description | Default |
|----------|-------------|---------|
| `PINEPAPER_STUDIO_URL` | PinePaper Studio URL to connect to (`/editor` is appended automatically) | `https://pinepaper.studio` |
| `PINEPAPER_HEADLESS` | Run the browser headless (set `false` to watch it work) | `true` |
| `PINEPAPER_IDLE_PAUSE_SECONDS` | Seconds with no tool call before the studio page is paused, so an idle server uses almost no CPU; the next call resumes it. Exports are unaffected. `0` never pauses | `2` headless, `30` with a visible browser |
| `PINEPAPER_STALE_EXPORT` | Set to `allow` to export even when the studio page reports it is on an old build (the result carries a `stale_build` warning). Unset, such an export is refused with `STALE_BUILD` and nothing is exported; `allowStaleBuild: true` on one call (CLI `--allow-stale-build`) allows just that call | unset |
| `PINEPAPER_API_KEY` | Service-account key (`pp_sa_…`) for the cloud-backed tools (`pinepaper_generate`) | — |
| `PINEPAPER_CLOUD_URL` | The PinePaper cloud those tools call | `https://cloud.pinepaper.studio` |
| `PINEPAPER_BUG_REPORTS` | Set to `off` to turn `pinepaper_report_bug` off on this machine: it is not listed and sends nothing. When on, its text is scrubbed of keys, tokens, header values, query secrets and your home directory before it is sent | on |
| `PINEPAPER_SKIP_CONFIRMATIONS` | Set to `1` to answer the confirmation prompts (clearing the canvas, paid generation) for an unattended run. Without it, a client that supports elicitation asks the person, and nothing the model passes as a tool argument skips that. A client that cannot be asked behaves as before; a prompt that cannot be answered stops the action | unset |
| `PINEPAPER_EXECUTION_MODE` | `puppeteer` (execute in a real browser) or `code` (return generated code only) | `puppeteer` |
| `PINEPAPER_PUPPETEER_FROM` | An absolute project folder to load `puppeteer` / `puppeteer-core` from, for a strict layout (pnpm `hoist=false`, Yarn PnP strict) where the server cannot see its project's packages | unset |
| `PINEPAPER_CHROME_PATH` | A Chromium-based browser for the canvas tools when full `puppeteer` is not installed (the Desktop extension uses your installed Chrome by default) | installed Google Chrome |
| `PINEPAPER_FONT_DIR` | A folder of `.ttf`/`.otf`/`.woff`/`.woff2` files that `pinepaper_font` `list_local_fonts` lists and `register_font { filePath }` reads (the listing gives each file's name, which `register_font` takes; regular files inside it only, at most 16 MiB; links that lead out are refused). A font read from it is sent to the studio page as bytes. Unset: no folder is listed | unset |
| `PINEPAPER_VERBOSE` | Set to `1` to add the routine `governor.itemsCreated` count to each tool result. A call that created nothing always says `itemsCreated: 0`, and warnings are always shown | off |
| `PINEPAPER_EXPORT_DIR` | Directory for exported files | `~/Downloads/PinePaper` (`<tmpdir>/pinepaper-exports` where there is no Downloads folder) |
| `PINEPAPER_LOCALE` | Language locale code | `en` |
| `PINEPAPER_TOOLKIT` | Toolkit profile (`core`/`full`/`agent`/`diagram`/`map`/`font`/`minimal`/`lane`) | `minimal` (`core` up to 1.7.2) |
| `PINEPAPER_TOOLS` | Explicit comma-separated tool allowlist | unset |
| `PINEPAPER_VERBOSITY` | Description verbosity (`verbose`/`compact`/`minimal`) | `compact` |
| `PINEPAPER_TOOL_VERBOSITY` | Deprecated alias for `PINEPAPER_VERBOSITY` | unset |
| `PINEPAPER_METRICS_ENABLED` | Enable performance metrics tracking | `true` |
| `PINEPAPER_METRICS_RETENTION` | Max metrics to retain in memory | `1000` |
| `PINEPAPER_SCREENSHOT_MODE` | Screenshot mode (`on_request`/`always`/`never`) | `on_request` |
| `PINEPAPER_WAIT_UNTIL` | What a navigation waits for (`load`/`domcontentloaded`/`networkidle0`/`networkidle2`) | `domcontentloaded` |
| `PINEPAPER_TIMEOUT` | Navigation and readiness timeout, in ms | `30000` |
| `PINEPAPER_PROXY` | Chrome `--proxy-server` value; also ignores certificate errors, for an intercepting proxy | unset |
| `PINEPAPER_EXPORT_TIMEOUT` | Governor budget for an export run, in ms (raise `PINEPAPER_TIMEOUT` alongside it) | `300000` |
| `PINEPAPER_GOVERNOR` | `off` runs code by raw eval — no governor report, no error codes, no seeded determinism | on |
| `PINEPAPER_ASSET_DIRS` | Extra folders local image and media imports may read from, separated by `:` (`;` on Windows). Read only with `PINEPAPER_ALLOW_LOCAL_FILES=1`, which also opens the working directory. The export folder is always readable | unset |
| `PINEPAPER_ALLOW_PRIVATE_NETWORK` | `1` lets URL imports reach loopback, private and LAN addresses, for a local dev server. Cloud metadata addresses stay refused | unset |
| `HTTPS_PROXY`, `HTTP_PROXY`, `NO_PROXY` | The standard proxy variables (either case; `ALL_PROXY` as a fallback). Used only for a URL import whose host resolves to a placeholder address of a fake-IP DNS proxy (198.18.0.0/15): it is then fetched through this `http://` proxy by name. Other imports connect directly | unset |
| `PINEPAPER_ALLOW_FFMPEG` | `1` lets the server run the `ffmpeg` and `ffprobe` on your `PATH`. You install FFmpeg yourself; the server never downloads or installs it | unset |
| `PINEPAPER_SCENE_DIR` | Folder for scenes saved with `pinepaper_export_scene { projectId }` and restored with `pinepaper_import_scene { projectId }`. Created with owner-only permissions when first saved to. A symlink inside it is never followed. Set, saves need no prompt; unset, the first save by `projectId` in a session asks you before writing to the default folder, and nothing is written without a Yes | `~/.pinepaper/scenes` (asks first) |
| `PINEPAPER_SCENE_PROJECT` | A `projectId` restored from that folder each time `pinepaper_browser_connect` connects, after the same checks as `pinepaper_import_scene`; a file that fails them is skipped, the reply says why, and the canvas is not changed | unset |
| `PINEPAPER_FFPROBE` | `off` skips the ffprobe check of a saved video export. Without `ffprobe` on `PATH` the check is skipped and the result says so | on |

Behind a proxy, or against a Studio with analytics or polling connections open,
`networkidle2` may never settle: set `PINEPAPER_WAIT_UNTIL` only if you need the
old behaviour back. Readiness does not depend on it — the connection waits for
Studio's `app.create` either way.

### Performance Metrics

**Key Features:**
- ⚡ Automatic timing for all tool operations
- 📊 Phase breakdown (validation, code generation, browser execution, screenshots)
- 🎯 Real-time query via `pinepaper_get_performance_metrics` tool
- 📈 Export formats: summary, JSON, CSV
- 💾 In-memory storage (resets on restart)
- 🚀 Minimal overhead (~1ms per operation)

**Quick Example:**

```
AI: "Let me check if batch operations are faster"
→ pinepaper_get_performance_metrics(format: 'summary')

Result:
  - pinepaper_create_item: avg 145ms
  - pinepaper_batch_create (10 items): avg 298ms (~30ms per item)

AI: "I'll use batch_create for the next 20 items"
```

**Configuration:**

```bash
# Disable metrics if not needed
export PINEPAPER_METRICS_ENABLED=false

# Increase retention for long sessions
export PINEPAPER_METRICS_RETENTION=5000
```

**Learn More:** See [docs/PERFORMANCE_METRICS.md](docs/PERFORMANCE_METRICS.md) for complete documentation.

## Documentation

### Guides

- **[Workflow Guide](docs/WORKFLOW_GUIDE.md)** — Decision trees, multi-step patterns, performance optimization, and troubleshooting
- **[Performance Metrics](docs/PERFORMANCE_METRICS.md)** — In-memory metrics system for AI self-optimization
- **[Testing Guide](TESTING_GUIDE.md)** — Test layout and conventions
- **[PinePaper Reference](https://pinepaper.studio/api/)** — Complete PinePaper Studio API reference

### External Documentation

- [PinePaper API Docs](https://pinepaper.studio/api/)
- [MCP Tools Specification](https://pinepaper.studio/api/mcp/tools-spec)
- [MCP Server Installation](https://pinepaper.studio/api/mcp/installation)
- [Agent Skills Guide](https://pinepaper.studio/api/guides/skills)
- [User Guide](https://pinepaper.studio/guide/)

### Programmatic Exports

This package also exports clean TypeScript/ESM subpaths for Node 22+ and Bun integrations:

- `@pinepaper.studio/mcp-server` — CLI (`pinepaper-mcp`), `createServer`, `PINEPAPER_TOOLS`, and handler entrypoints
- `@pinepaper.studio/mcp-server/tools` — Tool definitions (`PINEPAPER_TOOLS`), Zod schemas, `codeGenerator`, and toolkit profiles
- `@pinepaper.studio/mcp-server/browser` — `PinePaperBrowserController` browser automation driver and environment probes
- `@pinepaper.studio/mcp-server/server` — MCP server factory and stdio transport

### PinePaper Ecosystem

- **[PinePaper Studio](https://pinepaper.studio)** — Interactive browser canvas, `pp:` design knowledge graph, relation-driven animation engine, and timeline editor
- **[PinePaper Cloud](https://cloud.pinepaper.studio)** — Hosted HTTP MCP service, server-side FFmpeg video encoding, AI asset generation, and multi-model benchmarks
- **[Claude Plugin & Skills Marketplace](https://github.com/pinepaper/pinepaper-claude-marketplace)** — Official Claude Code & `claude.ai` plugin bundling MCP connection + skills (`pp:` ontology, diagrams, charts, maps, rigging, fonts)
- **[Claude Desktop Extension (.mcpb)](https://github.com/pinepaper/mcp-server/releases/latest/download/pinepaper-mcp-server.mcpb)** — One-click Desktop install with the Chrome driver; checks saved videos with your installed `ffprobe`/`ffmpeg` (FFmpeg is not bundled)

## Contributing

We welcome contributions! Please see [CONTRIBUTING.md](CONTRIBUTING.md) for guidelines.

### Development Workflow

1. Fork the repository
2. Create a feature branch
3. Make your changes
4. Run tests: `bun test`
5. Submit a pull request

## License

MIT License - see [LICENSE](LICENSE) for details.

## Links

- [PinePaper Studio](https://pinepaper.studio)
- [Documentation](https://pinepaper.studio/guide/)
- [GitHub Issues](https://github.com/pinepaper/mcp-server/issues)
- [MCP Specification](https://modelcontextprotocol.io)

## Support

- 📧 Email: support@pinepaper.studio
- 🐛 Issues: [GitHub Issues](https://github.com/pinepaper/mcp-server/issues)

---

Made with ❤️ by the PinePaper team
