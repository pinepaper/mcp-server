---
name: pinepaper-masks-and-image-compositing
description: "Editorial split-screen and animated shape-mask reveals, chroma keying, paper cutout framing, and shatter/glow transitions."
compatibility: "PinePaper MCP >=1.7.0"
metadata:
  version: "1.0.0"
  author: "PinePaper Studio"
  license: "MIT"
---

# PinePaper Masks & Image Compositing

## When to use
- Cinematic iris/wipe image reveals, greenscreen compositing, layered paper cutouts, and shatter transitions.

## Studio Workflow & Art Direction
1. Load compositing tools via `pinepaper_set_toolkit` (`toolkit: "lane"`, `load: ["pinepaper_import_image", "pinepaper_apply_animated_mask", "pinepaper_cutout_style", "pinepaper_execute_generator", "pinepaper_capture_frames"]`).
2. Compose a vivid procedural backdrop (`pinepaper_execute_generator`) + framing rule lines BEFORE revealing the hero image.
3. Import media cleanly with `pinepaper_import_image`, add white-border `pinepaper_cutout_style` depth if desired, and reveal with `pinepaper_apply_animated_mask` (`iris` / `irisOut` with optional `originX`/`originY` focal anchor, `diagonalWipe`, `curtain`, `starburst`).
4. Synchronize an editorial title + tag reveal as the mask opens past 50% width.
5. Verify clean mask edges and mid-wipe frame aesthetics via `pinepaper_capture_frames`.
