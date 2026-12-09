---
name: pinepaper-cli-warm-render
description: "Fast headless CLI rendering with render/index.html harness, --warm daemon reuse, and 10-bit HEVC verification."
compatibility: "PinePaper MCP >=1.7.4"
metadata:
  version: "1.0.0"
  author: "PinePaper Studio"
  license: "MIT"
---

# PinePaper CLI Warm & 10-Bit Render

## When to use
- Automated pipelines, batch video renders (`pinepaper-mcp render`), and deterministic visual CI checks.

## CLI Fast Path
1. Headless CLI renders automatically prefer the lightweight `/render/index.html` harness when available in `PINEPAPER_STUDIO_DIR`.
2. Pass `--warm` (or `PINEPAPER_AUTO_DAEMON=1`) to reuse a headless Chrome daemon across sequential CLI renders.
3. For band-free gradients, run `pinepaper-mcp render scene.batch.json -f mp4 --encoder x265-10bit --bit-depth 10 --json` (`PINEPAPER_ALLOW_FFMPEG=1`).
4. Inspect `pinepaper_capture_frames` (after `load: ["review", "pinepaper_capture_frames"]` in `pinepaper_set_toolkit`) or `render --json` receipts (`sha256`, `frameDigest`, `bitExact`).
5. Export via `pinepaper_agent_export` when driving interactively over MCP.
