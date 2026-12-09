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
- Rendering multi-layer batch JSON files locally via `pinepaper-mcp render` with ~6x faster warm daemon startup.

## Workflow & Quality Standards
1. Load verification helpers via `pinepaper_set_toolkit` (`toolkit: "lane"`, `load: ["review", "pinepaper_capture_frames"]`).
2. Start daemon once (`pinepaper-mcp browser daemon start`) and keep a compact rich scene JSON using `create_many` (shared properties + `[x,y,vx,vy]`), `timeline` (`stagger` tweens), and CSS gradient strings (`"linear(180deg,#a,#b)"` / `"radial(#a,#b)"`).
3. Render cleanly: `pinepaper-mcp render scene.batch.json -f mp4 --fps 30 --warm --encoder hevc-vt-10bit --bit-depth 10 -o out.mp4` (or `x265-10bit`; `hevc-vt-10bit` auto-falls back to `x265-10bit` off-macOS; `x264` if 10-bit unavailable).
4. Validate `pix_fmt`, dimensions, non-zero motion (`t=0.3s` vs `t=1.5s`), and stop daemon cleanly when done.
