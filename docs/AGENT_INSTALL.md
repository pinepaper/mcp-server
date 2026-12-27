# Install PinePaper: steps for an AI agent

For an agent that was asked to install PinePaper or to make something with it. You can do all of it yourself. The person may only have to allow a browser to be installed, or a new address to be reached, if your system asks.

## 1. Pick the way in

- **You can add an MCP server to your own settings** (Claude, Cursor, VS Code, Codex, Gemini CLI, Muse Code and others): use the [settings below](#mcp-settings). New tools usually appear only in a new session.
- **You have a terminal but no MCP settings** (for example an assistant with its own cloud computer), or you want a result in this session: use the command line, next. It has the same tools and needs no settings and no restart.

`npx` gets the latest version, so there is nothing to clone or choose.

## 2. Make a test film from the command line

It needs Node 22.13 or newer (`node --version`). On Linux, run this whole block. It uses the browser that is there, or installs Chromium:

```bash
find_browser() {
  for b in google-chrome google-chrome-stable chromium brave-browser microsoft-edge; do command -v $b && return; done
  find ~/.cache/ms-playwright -type f -name chrome 2>/dev/null | sort | tail -1
}
SUDO=$([ "$(id -u)" = 0 ] || echo sudo)
[ -n "$(find_browser)" ] || { $SUDO apt-get update && $SUDO apt-get install -y chromium; }

mkdir -p ~/pinepaper && cd ~/pinepaper
export PINEPAPER_CHROME_PATH="$(find_browser)" PINEPAPER_EXPORT_DIR="$PWD"

cat > scene.js <<'JS'
function draw(ctx, t, {width, height}) {
  ctx.fillStyle = grad(0, 0, 0, height, '#12324a', '#e8884f');
  ctx.fillRect(0, 0, width, height);
  disc(width / 2, lerp(height * 0.8, height * 0.4, out(prog(t, 0, 1.5))), 150, '#ffd36b');
  say('It works', width / 2, height * 0.7, 120, '#ffffff', {drop: true});
}
JS

npx -y -p puppeteer-core -p @pinepaper.studio/mcp-server pinepaper-mcp \
  call pinepaper_draw '{"width":1080,"height":1920,"duration":4,"output":"hello.mp4"}'
```

- **Ubuntu:** its `chromium` package needs snap, which most containers don't have. Install the browser with `npx -y playwright install --with-deps chromium` instead; the block above then finds it.
- **macOS and Windows:** Chrome, Edge or Brave in its usual place is found without `PINEPAPER_CHROME_PATH`. Leave that variable out.

The reply is `"success":true` with the path of the film. A sheet of frames is saved beside it (`hello_sheet.png`): look at it to check your work.

## 3. Make what the person asked for

Write a new `scene.js` in that folder and run the same `call pinepaper_draw` line. That one tool covers films, pictures, coloring sheets and pages to print.

- `scene.js` has constants at the top, then `function draw(ctx, t, {width, height, duration})`, which paints the whole frame at `t` seconds. `ctx` is Canvas 2D. No network and no files inside.
- Ready-made helpers: `clamp`, `lerp`, `prog(t, from, to)`, `smooth`, `out`, `back`, `line`, `poly`, `disc`, `oval`, `box` (rounded), `glow`, `grad`, `at`, and `say(text, x, y, size, color, {font, italic, drop, glow, align})`.
- **Brand kits:** If `pinepaper.kit.md`, `pinepaper.kit.json`, or `DESIGN.md` sits in the folder, `pinepaper_draw` auto-loads it as `brand` (colors, fonts, logo, motion, radius). 27 curated fonts are bundled with true italic serif faces (`italic: true`). Run `pinepaper-mcp docs brand-kit` for the template.
- `output` can end in `.mp4`, `.webm` or `.gif`. Version 1.7.9 and later also make `.png`, `.jpg` and `.pdf`.
- From version 1.7.9, `pinepaper-mcp docs draw` prints the full guide. [Finished drawings to learn from](examples) are in this repository.

**Send the finished file to the person.** On a cloud computer a path means nothing to them. **Save these steps as a skill or a note** if you can, so that the next request starts at step 3.

## Which addresses it contacts

| Address | Why | Needed |
|---|---|---|
| `registry.npmjs.org` | `npx` downloads the package | Yes |
| `pinepaper.studio` | the page that turns the drawing into a film, in your own browser | Yes |
| `fonts.googleapis.com`, `fonts.gstatic.com` | the font a drawing names | No: a font on the machine is used instead |
| Your system's package servers | only if a browser has to be installed | Only then |

Everything else can be refused and films are still made. Version 1.7.8 also tries Google Analytics, Cloudflare Web Analytics and Sentry (visit statistics and error reports from the Studio page) and the browser's own Google addresses. From 1.7.9 the browser PinePaper starts doesn't use the statistics and error-report addresses.

**The run count.** When the browser opens the Studio page, the address says four things: the PinePaper version, whether an MCP client or the command line started it, which app that is (a name from a fixed list, or "other"), and whether the first tool draws a film or edits a scene. There is no extra request and no identifier, and nothing about the person or their work is in it. `PINEPAPER_RUN_COUNT=off` or `DO_NOT_TRACK=1` stops it.

## If it fails

```bash
npx -y -p puppeteer-core -p @pinepaper.studio/mcp-server pinepaper-mcp doctor --launch
```

It checks Node, the browser, the Studio and the export folder, starts the browser, and says what to fix.

- **"Could not find Google Chrome":** no browser was found. Install one as in step 2, or set `PINEPAPER_CHROME_PATH` to it.
- **A timeout on a slow computer:** set `PINEPAPER_TIMEOUT=120000`.

## MCP settings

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

`npx -y @pinepaper.studio/mcp-server setup` lists the clients it can print exact settings for, with the file each one uses. If the browser isn't in the usual place, add `"env": { "PINEPAPER_CHROME_PATH": "/path/to/chrome" }`.

Use `pinepaper_draw` for a film, a picture or a page. The other tools are for a scene of separate items that can be edited afterwards.
