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
2. Write ONE generator script -> render ONCE with `--sheet ./sheet.png` (max 1 polish pass only for real defects). Use `justification:"left"`/`anchor:"top-left"` on left labels, `add_filter` `"vignette"` (no dark ellipse washes), native `trimEnd` (`0→1`) or `dashArray`/`dashOffset` chart curves (no mask curtains), circular `arc` rings, tactile editorial textures (wood grain lines, `create_many` stone speckles), and omit unrequested text on scenic prompts. Pair warm post-sunset / coral-amber / rose-gold horizon glows with cool indigo twilight & multi-hue ribbons, two-tone lit vs shadow directional facets, and inverted water reflections of silhouettes + warm/cool sky glow with ripple streaks (`blendMode: "screen"`), curved SVG `pathData` (omit `position`), Skia `add_filter` (`"fog"` on `mist-*`, `"roughen"` on `ridge-*`/`cloud-*`/`water-*`, `"noise"`), elliptical `radial(...)` halos (avoid stacking many `blur` filters at 1080p), `camera_animates` (`zoom: 1→1.055`), `120–220px` `mist-*` drift, `60–110px` `cloud-*` drift. Avoid CPU filters (`lightShafts`/`halation`/`watercolor`/`painterly`).
3. Render: `pinepaper-mcp render scene.batch.json -f mp4 --fps 30 --duration 4 -o output.mp4 --sheet sheet.png` (or `--encoder hevc-vt-10bit --bit-depth 10`; `--warm` reuses daemon).
4. Inspect `sheet.png` once (`--json` reports dimensions & motion) and stop daemon when done.
