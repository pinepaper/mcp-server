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
2. Build once in one generator script, render once, max 1 polish pass (use `add_filter` `"vignette"`, never dark ellipse washes; omit text on pure scenic prompts). Stratify 4+ depth planes with darker crests fading down into warm mist (`"linear(180deg,#5a3a38 0%,rgba(210,145,95,0.22) 100%)"`, far → mid → hero → fg), curved SVG `pathData` (`"M... C... Q... Z"`, `strokeCap: "round"`, omit `position`, overscan edges), fast Skia `add_filter` (`"fog"` `{color:"#f6d9ac",frequencyX:0.007,frequencyY:0.028,blur:10}` on `mist-*`, `"roughen"` `{scale:10,frequencyX:0.035,frequencyY:0.045}` on `ridge-*`, `scale:36,blur:2` on `cloud-*`, `scale:9,frequencyX:0.02,frequencyY:0.11` on `water-*`, `"noise"` `{intensity:8,refresh:0}`), `blendMode`, elliptical `radial(...)`, and clear motion: `camera_animates` (`relation` `sourceId:"camera"`, `zoom: 1→1.055`, `focus` pan), `120–220px` `mist-*` drift, `60–110px` `cloud-*` drift, active swells/glints/birds. Avoid CPU filters (`lightShafts`, `halation`, `watercolor`, `painterly`).
3. Render: `pinepaper-mcp render scene.batch.json -f mp4 --fps 30 --warm --encoder hevc-vt-10bit --bit-depth 10 -o out.mp4` (`hevc-vt-10bit` falls back to `x265-10bit`/`x264`).
4. Validate `pix_fmt`, dimensions, motion (`t=0.3s` vs `t=1.5s`), and stop daemon when done.
