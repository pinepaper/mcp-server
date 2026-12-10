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
2. Keep batches compact (`<= 300` ops: pack particles/bars into `create_many`, merge static brushwork/strokes into compound `pathData`, omit `position`). Write ONE generator script -> render ONCE with `--sheet ./sheet.png` (max 1 polish pass). Multi-beat kinetic bumpers: NEVER show closing brand lockup at `t=0`; partition `b1-*`/`b2-*`/`b3-*`/`lockup-*` (`opacity:0` on later beats), hard-cut every `0.55–0.7s` via `timeline` `duration:0` (`{"to":"b1-*","vars":{"opacity":0},"duration":0,"at":0.65}`), flip 3-tone contrasting `b*-bg` palettes, and drive unique per-word motion metaphors at `0.25–0.38s` `expo.out`/`power3.out`. Dashboards & editorial: `justification:"left"`/`anchor:"top-left"`, `add_filter` `"vignette"`, `trimEnd`/`dashArray`/`arc`, tactile wood grain/speckles. Landscapes: warm horizon vs cool indigo twilight, two-tone facets, water reflections + `screen` ripples, Skia `add_filter` (`fog`/`roughen`/`noise`), `radial(...)` halos, `camera_animates` (`zoom: 1→1.055`), `120–220px` `mist-*` drift, `60–110px` `cloud-*` drift. Avoid CPU filters (`lightShafts`/`halation`/`watercolor`/`painterly`).
3. Render: `pinepaper-mcp render scene.batch.json -f mp4 --fps 30 --duration 4 -o output.mp4 --sheet sheet.png` (or `--encoder hevc-vt-10bit --bit-depth 10`; `--warm` reuses daemon).
4. Inspect `sheet.png` once (`--json` reports dimensions & motion) and stop daemon when done.
