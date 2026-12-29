# Reference

Everything the [README](../README.md) leaves out: install options, switches, the command line, every tool, and configuration. Release notes are in the [changelog](../CHANGELOG.md).

- [Where the Studio comes from](#where-the-studio-comes-from)
- [Install options](#install-options)
- [FFmpeg is yours to install](#ffmpeg-is-yours-to-install)
- [CLI Commands](#cli-commands)
- [Toolkits & Token Budget](#toolkits--token-budget)
- [Made with tool calls](#made-with-tool-calls)
- [Run these yourself](#run-these-yourself)
- [Security: yes, it executes code](#security-yes-it-executes-code)
- [Features](#features)
- [Tools Reference](#tools-reference)
- [Examples](#examples)
- [Architecture](#architecture)
- [Development](#development)
- [Internationalization (i18n)](#internationalization-i18n)
- [Configuration](#configuration)
- [Programmatic exports](#programmatic-exports)

## Where the Studio comes from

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


## Install options

**Claude Desktop:** download
[pinepaper-mcp-server.mcpb](https://github.com/pinepaper/mcp-server/releases/latest/download/pinepaper-mcp-server.mcpb)
and open it. Desktop installs the server, with no config file to edit. It
drives your installed Google Chrome; its settings choose another Chromium-based
browser, the export folder and the tool list. Each
[release](https://github.com/pinepaper/mcp-server/releases) lists the file's
SHA-256.

For other MCP clients: this package does not bundle Puppeteer, so a plain
`npx @pinepaper.studio/mcp-server` without a browser driver cannot draw: a tool that needs the browser stops with an error naming what to install. (To get JavaScript back instead of running it, set `PINEPAPER_EXECUTION_MODE=code`.) To drive your **existing** Chrome, Chromium, Brave, or Edge with **0 MB browser download**, pair it with `puppeteer-core`:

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

Or install globally once (`npm i -g @pinepaper.studio/mcp-server puppeteer-core`) and use `"command": "pinepaper-mcp"`. If the machine has no Chrome-family browser, install one: on Debian `apt-get install -y chromium`, on Ubuntu `npx -y playwright install --with-deps chromium`. (`puppeteer` in place of `puppeteer-core` downloads its own, but on Linux that needs `unzip` and the browser's system libraries.)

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
>
> **`pinepaper_draw` needs no code switch:** drawings run inside a sandboxed iframe (`sandbox="allow-scripts"`) and Web Worker under `default-src 'none'` with no access to the Studio page, storage, network, or local disk outside imports. See [SECURITY.md](../SECURITY.md).

For code-only use (no Chrome, no browser driver), use
`"args": ["-y", "@pinepaper.studio/mcp-server"]` and set
`"env": { "PINEPAPER_EXECUTION_MODE": "code" }`. To require strictly local execution via PinePaper Desktop (`~/.pinepaper/desktop-studio.json`) or `PINEPAPER_STUDIO_DIR` with zero hosted fallback, set `"PINEPAPER_OFFLINE": "1"`. A global install works cleanly too:
`npm i -g @pinepaper.studio/mcp-server puppeteer-core`, then `"command": "pinepaper-mcp"`.

## FFmpeg is yours to install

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

## CLI Commands

In addition to running as an MCP server (default with no subcommand), `pinepaper-mcp` provides a full CLI workflow for diagnostics, browsing docs and tool schemas, scaffolding scenes, validating, previewing, rendering videos, and benchmarking. Every command supports `--json` (with a versioned `_meta` envelope) for scripting and AI coding agents:

```bash
# With a global install (`npm i -g @pinepaper.studio/mcp-server puppeteer-core`):
pinepaper-mcp doctor
pinepaper-mcp init my-video --template solar-system
pinepaper-mcp check ./my-video
pinepaper-mcp preview ./my-video --watch
pinepaper-mcp preview film.mp4          # edit a film or picture made by pinepaper_draw
pinepaper-mcp snapshot ./my-video --times 0,1,2 --sheet
pinepaper-mcp render ./my-video -f mp4 -o final.mp4
pinepaper-mcp benchmark --preset wave --runs 2

# Without installing globally (`npx`):
npx -y -p puppeteer-core -p @pinepaper.studio/mcp-server pinepaper-mcp doctor --launch
npx -y -p puppeteer-core -p @pinepaper.studio/mcp-server pinepaper-mcp render ./my-video -f mp4
```

| Workflow | Command(s) | Description |
|---|---|---|
| **Setup & Diagnostics** | `doctor`, `info`, `browser`, `setup` | Check Node/Puppeteer/Chrome/Studio health (`doctor`), print active config (`info`), verify headless WebCodecs/WebGL (`browser verify`), and print client config snippets (`setup claude-code`). |
| **Docs & Discovery** | `docs`, `tools` | Read built-in guides and workflow examples (`docs getting-started`, `docs relations`), or search and inspect schemas across every MCP tool (`tools search morph`, `tools show pinepaper_agent_export`). |
| **Authoring & Preview** | `init`, `preview` | Scaffold `pinepaper.json` + `scene.batch.json` starters (`init`), or open a live visible Studio window with `--watch` hot-reload (`preview`). `preview film.mp4` opens a drawn film in the [local editor](#the-local-editor). |
| **Quality & Rendering** | `check` (`validate`, `lint`), `snapshot` (`frames`), `render`, `benchmark`, `call` | Validate schemas and relation graphs (`check`), capture deterministic PNG keyframes/contact sheets (`snapshot`), export MP4/WebM/GIF/APNG/SVG/PNG/PDF/HTML (`render`), profile throughput/determinism (`benchmark`), or invoke any MCP tool directly (`call`). |
| **MCP Server** | `serve` (default), `help` | Start the stdio MCP server (`serve`, or omit subcommand) or show help for any command (`help <command>`). |

Run `pinepaper-mcp help <command>` or `pinepaper-mcp <command> --help` to see all flags for any subcommand.

### The local editor

`pinepaper-mcp preview film.mp4` opens a film, picture or page made by `pinepaper_draw` in a window on your computer. It needs the drawing that was saved beside the film (`film.mp4.draw.js`), so keep the two files together.

- **Click a part** in the picture or in the list, then drag it, pull a corner, or type its place, size and turn. Hold Shift to pick several. A part can be hidden, named, and put back as it was drawn.
- **Change words and colours.** A colour is changed in the picked part alone; "Use it everywhere" changes the rest.
- **Edit the code**, with the picked part marked in it.
- **Make editable** (pictures and pages) turns every part into an item with a name and every word into real text, saved as `poster.png.pinepaper.json`; the button then opens it in PinePaper Studio. Your assistant can do the same with `pinepaper_draw {"from": "poster.png", "editable": true}` and go on from there. The scene is compared with the picture first, and is not kept if it looks different. Something no item can hold, such as a blur or a 3D view, comes along as a picture of that one thing.
- **Save film** makes the file again. The drawing before it is kept as `film.mp4.previous.draw.js`.

Every change is written to the drawing at once and can be undone. A change your assistant makes to the same drawing shows up in the window, and your assistant sees yours. The parts are the statements of the drawing's `draw()` function; code written as one piece stays one part, and its words, colours and code can still be changed.

The window talks only to a small server on your own computer, at an address with a secret in it, and that server can change only this film's files. `--no-open` prints the address instead of opening a window.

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

## Toolkits & Token Budget

190 tools is a lot of context. The server ships a **toolkit** system that serves only the tools a given client needs, plus a **verbosity** system that controls how long each tool description is.

**Toolkit profiles** (`PINEPAPER_TOOLKIT`):

| Profile | Contents |
|---------|----------|
| `core` | **The default up to 1.7.2.** The craft tools the server's instructions point to, the agent workflow, canvas and query tools, plus every tool those name, so no listed tool points at a missing one. About half the tokens of `agent`. Anything else loads on demand (below) |
| `full` | Every tool, no filtering |
| `agent` | Every tool except the diagnostics (`pinepaper_get_performance_metrics`, `pinepaper_diagnostic_report`) and `pinepaper_register_item` |
| `diagram` | Canvas + diagram + query/export |
| `map` | Canvas + map + query/export |
| `font` | Canvas + font + letter collage + export |
| `minimal` | **The default from 1.7.3 to 1.7.7.** For editable scenes, stills, SVG and PDF. A short list: agent workflow, browser, canvas, export and the guide. Everything else loads on demand (below) |
| `draw` | **The default from 1.7.8** (with `PINEPAPER_EXECUTION_MODE=code`, which has no browser to draw in, it is `minimal`). `pinepaper_draw` for a finished film or picture: the agent writes plain canvas code that paints every frame. For something to keep editing, `pinepaper_agent_batch_execute` builds separate items, `pinepaper_agent_export` writes the file and `pinepaper_export_scene` saves a project the Studio opens. `pinepaper_set_toolkit` loads the rest |
| `starter` | The agent lane's first five tools, for a first scene: `pinepaper_agent_batch_execute`, `pinepaper_keyframe_animate`, `pinepaper_pattern`, `pinepaper_agent_export`, `pinepaper_lint_scene` |
| `lane` | **The agent lane**: exactly eight tools — `pinepaper_agent_batch_execute`, `pinepaper_keyframe_animate`, `pinepaper_pattern`, `pinepaper_agent_export`, `pinepaper_lint_scene`, `pinepaper_event`, `pinepaper_clear_canvas`, `pinepaper_register_custom_relation` — shown with descriptions that carry the rules an agent otherwise learns by failing (the keyframe shape, an item's words and look inside `properties`, a position being the item's centre, the export's 5 s default). The whole contract, instructions included, is ~4.3k tokens. For scripted builds of shapes, text, keyframes and relations; use `core` for characters, styled scenes, maps, diagrams and sound |

**Verbosity tiers** (`PINEPAPER_VERBOSITY`): `verbose`, `compact` (default), `minimal`.

**Load on demand.** Every client starts on `draw` (from 1.7.8; before that `minimal`, and up to 1.7.2 `core`). Loading anything from there brings the `minimal` tools along. When a task needs more, the model calls `pinepaper_set_toolkit` with `load`: an everyday word (`{"load": ["sound"]}`, `["chart"]`, `["3d"]`), a group (`["map"]`, `["diagram"]`, …) or a tool's own name. The tools are added for the session, along with any tools they mention, and the client is told the list changed. The server logs each client's name at start-up.

`PINEPAPER_TOOLKIT` always wins. You can also switch profiles at runtime with the `pinepaper_set_toolkit` tool. Start with `pinepaper_tool_guide` to have the server explain its own surface.

## Made with tool calls

<p align="center"><img src="../assets/hero.svg" width="720" alt="Animated vector graphics, made by tool calls — a tool call on the left runs and becomes a curve drawing itself on the right, composed with PinePaper Studio"></p>

Every graphic below is an animated SVG produced through this server's tool surface — the arguments shown with each result are what an AI agent passes to the named tool. They aren't shell commands; **[Run these yourself](#run-these-yourself)** below shows the three ways to execute them.

<!-- Stacked (image then code) rather than a two-column table so the SVGs render on
     mobile — GitHub keeps HTML tables two-column on narrow screens, which squeezes
     the image column to nothing. -->

<p align="center"><img src="../assets/poster-sunburst.svg" width="360" alt="The graph is the animation — canvas view above, typed-edge graph below"></p>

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

<p align="center"><img src="../assets/easing-splashes.svg" width="420" alt="Five easing curves compared on vertical rails"></p>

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

<p align="center"><img src="../assets/equation-path.svg" width="420" alt="A dot tracing the rose curve r = cos(2θ)"></p>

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

<p align="center"><img src="../assets/live-badge.svg" width="300" alt="LIVE status chip with blinking green dot"></p>

```js
// Status chip: pale panel, slate bar, green dot blinking
{ "itemType": "rectangle", "properties": { "width": 264,
  "height": 72, "fillColor": "#e8eff5" } }
{ "itemType": "circle", "properties": { "radius": 9,
  "fillColor": "#2e9b4e" } }
{ "itemId": "$1", "animationType": "fade",
  "options": { "speed": 1.0 } }   // only the dot blinks
```

All five showcase files (including the banner) live in [`assets/`](../assets/) — tiny (4–11 KB), dependency-free, loop forever, and render anywhere SVG renders: GitHub READMEs, docs sites, dashboards, emails that allow SVG. They follow one editorial design system (serif mastheads, hairline rules, slate ink on paper white, framed canvas stages, typed-edge graph diagrams) supplied to the agent as context — share a design guideline with your agent and the tool calls come out on-system.

### Try it interactive

GitHub can't run scripts inside a README, so the interactive demos live in the editor — one click, no install. Each is a shipped template where the **relation graph** does all the state handling (tabs, accordions, menus — no event-handler code):

- [Tabs from relations](https://pinepaper.studio/editor.html?template=tabs-from-relations) — `on_click_fire` + `exclusive_group` + `on_enter_set_visibility`
- [Accordion from relations](https://pinepaper.studio/editor.html?template=accordion-from-relations) — disclosure pairs via `on_event_toggle`
- [Solar system, 4-in-1 tabs](https://pinepaper.studio/editor.html?template=solar-system-tabs) — the state machine driving four scenes
- [Menubar from relations](https://pinepaper.studio/editor.html?template=menubar-from-relations) — WAI-ARIA menubar semantics from the same graph

The same graph drives visuals, keyboard access, and screen-reader roles. The click and key relations are described by `pinepaper-mcp tools show pinepaper_add_relation`.

## Run these yourself

The snippets above are MCP tool-call arguments — they execute when an AI agent invokes the tool. Three ways to make that happen:

**1 · Ask your agent (any MCP client).** With this server [configured](#install-options), paste a prompt like:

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

**Supply-chain scanners flag this package, and they are not wrong about the mechanism.** Some of them mark it as malware-adjacent because it evaluates JavaScript at runtime. The detection is correct about the capability and wrong about the intent, so here is exactly what happens.

**Every tool emits JavaScript — that is the architecture, not an exception.** A tool call is compiled into a snippet written against the PinePaper and Paper.js APIs; the snippet is the product. `pinepaper_execute_custom_code` is simply the case where the *agent* writes the snippet instead of the server generating it, which is what lets a model draw something no other tool has a name for. Removing execution would not harden this package, it would delete it.

**Code the agent writes is off unless you turn it on.** The tools that run JavaScript the agent wrote (`pinepaper_execute_custom_code`, `pinepaper_p5_draw`, `pinepaper_render_hook` register, `pinepaper_register_custom_relation`, and `pinepaper_import_scene`'s `registerCustomRelations`) refuse, naming the switch, unless the server is started with `PINEPAPER_ALLOW_CODE=1`. Reading files from your disk for an import (images, audio, video, scenes) needs `PINEPAPER_ALLOW_LOCAL_FILES=1`; files in the export folder, the server's own results, are always readable. In the Claude Desktop extension both are settings, off by default. An agent takes instructions from whatever it reads, a web page or a scene file included, so whether that text may become code is the decision of whoever starts the server.

**`pinepaper_draw` is the exception, because it does not run code in the studio.** The agent's drawing runs in a worker inside a sandboxed frame with an origin of its own and a policy that allows no request. It has no page, no storage, no network and no files; what goes in is its text, the fonts it names from a fixed list and the pictures it names (read under the same file rules as any import), and what comes out is one picture per frame. A drawing that hangs is stopped. So it needs no switch.

**Where the code runs.** In a browser page on your own machine, against your own canvas. It does not run in the server process, and nothing is sent anywhere else to be executed.

**Two modes, and one of them never executes anything:**

| Mode | What happens |
|---|---|
| `code` (`PINEPAPER_EXECUTION_MODE=code`) | The tool returns the JavaScript and stops. Nothing runs. You read it and paste it if you want it. |
| `puppeteer` (default) | The server launches Chrome and runs the snippet in the page via `page.evaluate()`. |

If you do not want an agent executing anything, `code` mode is a first-class path, not a degraded one — the same snippet, handed to you instead of run.

**What guards execution.** On current engine builds the snippet goes through `app.runGenerated(code, { source: 'agent' })` — a governor with seeded determinism, loop and item budgets, and a machine-readable report — rather than a bare `eval`. Older engine builds fall back to `eval`.

**Found a vulnerability?** Report it privately, as [SECURITY.md](../SECURITY.md) describes, not in a public issue.

**What to weigh before running it.**

- Code an agent writes runs with whatever that browser page has. Give this server the same trust you would give anything else you let write and run code on your machine — which is the trust you already extend to an MCP client with tool access.
- Puppeteer mode launches Chrome with `--no-sandbox` and `--disable-setuid-sandbox`. That is routine for headless automation and it does weaken Chrome's own process sandbox. If that matters where you are running it, use `code` mode or put the server in a container.
- Puppeteer itself is not a dependency at all (it was an optional peer until 1.6.25), kept out of the tree precisely because a headless browser plus an install script is what scanners flag hardest. Install it only if you want the executing mode. The server loads it only from where its own dependencies would be found (the same `npx` call, a global install, a project install) or from a folder you name in `PINEPAPER_PUPPETEER_FROM`; never from the folder it happens to be started in. puppeteer 22 or newer is required.
- The server starts no process unless you set `PINEPAPER_ALLOW_FFMPEG=1`, or you answer yes to its own permission prompt (a client that supports form elicitation is asked once per session, only when an export step that needs FFmpeg is about to run and an `ffmpeg` is on your `PATH`; the box starts unticked; with no `ffmpeg` installed nobody is asked and the reply says so; a client that cannot be asked, or an answer of no, keeps it off, and `PINEPAPER_ALLOW_FFMPEG=0` forbids it without asking; no tool argument can allow it). To see whether `ffmpeg` is installed the server looks in the `PATH` folders; it runs nothing to find out. Only `ffmpeg` and `ffprobe`, the copies you installed, found on `PATH`. One file of the package can start a process (`utils/ffmpeg-runner.js`); it is loaded only with the switch on, allows those two program names alone, and calls them with `execFile` (no shell, argument lists the server writes, absolute paths). Five export features use them: checking a saved video against what the studio encoded, joining the cached segments of a `perScene` export, joining `parallel` segments, re-encoding an MP4's Opus soundtrack to AAC (the browser on Linux has no AAC encoder; the video is copied), and, only when asked with `enforceBitrate: true`, re-encoding an MP4 that came out over its `bitrate`. With the switch off, the check is skipped and said so, a `perScene` or `parallel` export runs whole, and an Opus MP4 is kept and named, or refused where AAC was required. The Claude Desktop extension runs the same two programs through a runner it bundles.
- Scenes saved by `projectId` (`pinepaper_export_scene { projectId }`) go to `PINEPAPER_SCENE_DIR`. With it unset they would go to `~/.pinepaper/scenes` in your home folder, so the first such save in a session asks you first, naming the full folder, with the box unticked. Yes lasts until the server stops. No, a client that cannot ask, or no answer writes nothing, and the reply says that setting `PINEPAPER_SCENE_DIR` allows saving without a prompt. With `PINEPAPER_SCENE_DIR` set nothing is asked. Reading a saved project, listing them, and the restore on `pinepaper_browser_connect` never ask. A `projectId` is used as the file name, so it must be 1 to 96 characters of letters, digits, `.`, `_` and `-` (not starting or ending with `.` or `-`); any other id is refused, never rewritten. On a disk that does not tell upper and lower case apart (macOS and Windows by default), `Hero` and `hero` would be one file, so a save under an id that differs only in case from a saved project is refused and names that project. So two ids cannot land on one file.
- The server itself fetches the images, SVGs and media a tool call names by URL, and reads local files named by path. URLs that resolve to loopback, private, link-local or reserved addresses are refused, redirects included, and so are cloud metadata addresses. Local files are read only with `PINEPAPER_ALLOW_LOCAL_FILES=1`, and then only from the working directory, the export folder, and folders listed in `PINEPAPER_ASSET_DIRS` (the export folder is readable without the switch). `PINEPAPER_ALLOW_PRIVATE_NETWORK=1` allows local and LAN hosts. Metadata addresses stay refused even with it set.

## Features

### 🤖 Agent Flow Mode (enforced by default)

- **Auto-Connection**: Browser connects automatically on first tool call (headless mode)
- **Auto-Session**: Agent sessions start automatically — just start creating
- **Batch Operations**: Execute multiple operations in one call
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

All 190 tools, grouped by the tag used for toolkit filtering.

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
| `pinepaper_import_svg` | Import SVG markup. What the file has that can't be drawn (animation, arrowheads, shadows, patterns, complex masks, text on a curve) is listed under `notDrawn` |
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
| `pinepaper_draw` | A whole film from one drawing: canvas code that paints every frame, run sealed off from the studio, the network and your files |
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
| `pinepaper_brand_kit` | Brand kits with WCAG contrast audit — actions: `from_url`, `load`, `save`, `plan`, `apply`, `set`, `get`, `clear` (`pinepaper.kit.md` / `pinepaper.kit.json` / `DESIGN.md`, [BRAND_KIT.md](BRAND_KIT.md)) |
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
| `pinepaper_stock_media` | License-verified stock images, video, music, and SFX via official JSON APIs with `.media/ledger.json` and `CREDITS.md` |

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
| `pinepaper_pro_studio` | Craft audit and enrichment of the design graph; kinematics charts, PDE panels and handwriting on the canvas |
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

### Captions and Speaker Stage (`captions`)
| Tool | Description |
|------|-------------|
| `pinepaper_captions` | Caption tracks from a script, SRT, WebVTT or a transcription: style, place, export |
| `pinepaper_speaker_stage` | A masked speaker video with frames, backdrops and timed layout changes |
| `pinepaper_explainer_prop` | Note cards, equation steps, pill stacks and table reveals timed to speech |
| `pinepaper_auto_direct_captions` | Stage and props chosen from the active captions, in one undo step |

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
> runs on PinePaper's servers with nothing to install. It is a separate, paid service.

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

See [CONTRIBUTING.md](../CONTRIBUTING.md) for detailed guidelines.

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
| `PINEPAPER_DESIGN_RECORDS` | Set to `off` to write no record of finished films, pictures and saved projects. When on, each leaves a small file in the `designs` folder of the export folder (its words, colours, fonts and parts), which `pinepaper_query_ontology {query: "designs"}` searches. Nothing is sent anywhere | on |
| `PINEPAPER_RUN_COUNT` | Set to `off` to leave the run count off the Studio page's address. When on, the address says the version, MCP or command line, the app (from a fixed list, else `other`) and whether the first tool draws or edits; never anything about you or the work. `DO_NOT_TRACK=1` stops it too, and a CI machine or a Studio of your own is never counted | on |
| `PINEPAPER_SKIP_CONFIRMATIONS` | Set to `1` to answer the confirmation prompts (clearing the canvas, paid generation) for an unattended run. Without it, a client that supports elicitation asks the person, and nothing the model passes as a tool argument skips that. A client that cannot be asked behaves as before; a prompt that cannot be answered stops the action | unset |
| `PINEPAPER_EXECUTION_MODE` | `puppeteer` (execute in a real browser) or `code` (return generated code only) | `puppeteer` |
| `PINEPAPER_PUPPETEER_FROM` | An absolute project folder to load `puppeteer` / `puppeteer-core` from, for a strict layout (pnpm `hoist=false`, Yarn PnP strict) where the server cannot see its project's packages | unset |
| `PINEPAPER_CHROME_PATH` | A Chromium-based browser for the canvas tools when full `puppeteer` is not installed (the Desktop extension uses your installed Chrome by default) | installed Google Chrome |
| `PINEPAPER_FONT_DIR` | A folder of `.ttf`/`.otf`/`.woff`/`.woff2` files that `pinepaper_font` `list_local_fonts` lists and `register_font { filePath }` reads (the listing gives each file's name, which `register_font` takes; regular files inside it only, at most 16 MiB; links that lead out are refused). A font read from it is sent to the studio page as bytes. Unset: no folder is listed | unset |
| `PINEPAPER_VERBOSE` | Set to `1` to add the routine `governor.itemsCreated` count to each tool result. A call that created nothing always says `itemsCreated: 0`, and warnings are always shown | off |
| `PINEPAPER_EXPORT_DIR` | Directory for exported files | `~/Downloads/PinePaper` (`<tmpdir>/pinepaper-exports` where there is no Downloads folder) |
| `PINEPAPER_LOCALE` | Language locale code | `en` |
| `PINEPAPER_TOOLKIT` | Toolkit profile (`core`/`full`/`agent`/`diagram`/`map`/`font`/`minimal`/`lane`/`draw`) | `draw` (`minimal` from 1.7.3 to 1.7.7, `core` up to 1.7.2) |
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

The server times every tool call and keeps the numbers in memory until it stops. Read them with `pinepaper_get_performance_metrics`. Settings and details: [Performance metrics](PERFORMANCE_METRICS.md).

## Programmatic exports

This package also exports clean TypeScript/ESM subpaths for Node 22+ and Bun integrations:

- `@pinepaper.studio/mcp-server` — CLI (`pinepaper-mcp`), `createServer`, `PINEPAPER_TOOLS`, and handler entrypoints
- `@pinepaper.studio/mcp-server/tools` — Tool definitions (`PINEPAPER_TOOLS`), Zod schemas, `codeGenerator`, and toolkit profiles
- `@pinepaper.studio/mcp-server/browser` — `PinePaperBrowserController` browser automation driver and environment probes
- `@pinepaper.studio/mcp-server/server` — MCP server factory and stdio transport
