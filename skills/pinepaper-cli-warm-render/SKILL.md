---
name: pinepaper-cli-warm-render
description: "High-throughput headless CLI batch rendering using --warm persistent Chrome daemon, /render/index.html fast harness, and 10-bit HEVC verification."
compatibility: "PinePaper MCP >=1.7.0 (Node CLI + Puppeteer)"
metadata:
  version: "1.0.0"
  author: "PinePaper Studio"
  license: "MIT"
---

# PinePaper CLI Warm & 10-Bit Render

## When to use
- Rendering multi-layer `.batch.json` scenes locally via `pinepaper-mcp render` with ~6x faster warm daemon startup.

## Workflow & Quality Standards
1. Load helpers via `pinepaper_set_toolkit` (`toolkit: "lane"`, `load: ["review", "pinepaper_capture_frames"]`).
2. Keep batches compact (`<= 300` ops: pack particles/reeds/glints/dot-matrices into `create_many`, merge static brushwork/strokes into compound `pathData`, omit `position`, use ONE `timeline` op — never mix `keyframe_animate`+`timeline` on the same item). Write ONE generator script -> render ONCE with `--sheet ./sheet.png` (trust `--sheet`, skip `bin/` and manual `ffmpeg` frame checks). Dashboards: `justification:"left"`/`anchor:"top-left"`, native `properties.counter` + `tabularFigures:true` on KPIs & live badges, card micro-charts, multi-status `create_many` dot matrices, gridlines + gradient area fill under `trimEnd` curve. Editorial & multi-beat kinetic type: 3–4× display contrast, fluted `screen` reeds (`create_many`), subtle grid hairlines, or 4-beat `b1-*`/`b2-*`/`b3-*`/`lockup-*` `duration:0` hard cuts (set `properties.name`: timeline patterns match names, not ids). Landscapes: native `itemType:"shader"` (`shader:"water"`, `shaderPalette:0|1|2`, `behind:true`) under translucent reflections + sun-column `create_many` glints, articulated `body`+`head` animal rotation + flapping birds, pulsing sun + `screen` beams, volumetric `pathData` clouds (`cloud-*` + `add_filter` `roughen`), two-tone facets, Skia `fog`/`roughen`/`noise`, `radial(...)` halos, `camera_animates`, `120–220px` `mist-*` & `60–110px` `cloud-*` drift. Avoid CPU filters (`lightShafts`/`halation`/`watercolor`/`painterly`).
3. Render: `pinepaper-mcp render scene.batch.json -f mp4 --fps 30 --duration 4 -o output.mp4 --sheet sheet.png` (or `--encoder hevc-vt-10bit --bit-depth 10`; `--warm` reuses daemon).
4. Inspect `sheet.png` once (`--json` reports dimensions & motion) and stop daemon when done.
