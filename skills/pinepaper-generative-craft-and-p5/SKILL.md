---
name: pinepaper-generative-craft-and-p5
description: "Artisanal generative scenes pairing watercolor/papercut styled compositions with parametric weaves, sashiko embroidery, Voronoi subdivisions, and embers."
compatibility: "PinePaper MCP >=1.7.0"
metadata:
  version: "1.0.0"
  author: "PinePaper Studio"
  license: "MIT"
---

# PinePaper Generative Craft & p5

## When to use
- Painterly styled scenes, Japanese sashiko stitch textures, woven textile art, recursive subdivisions, and WebGL shader canvases.

## Studio Workflow & Art Direction
1. Load craft tools via `pinepaper_set_toolkit` (`toolkit: "lane"`, `load: ["pinepaper_styled_scene", "pinepaper_draw_weave", "pinepaper_draw_sashiko", "pinepaper_draw_subdivision", "pinepaper_emitter", "pinepaper_capture_frames"]`).
2. Establish painterly light & color harmony with `pinepaper_styled_scene` (`watercolor`, `cut`, or `ink`) OR a tactile indigo/washi paper base.
3. Overlay geometric stitch/weave craftsmanship (`pinepaper_draw_sashiko`, `pinepaper_draw_weave`, or `pinepaper_draw_subdivision`) with deliberate breathing room (`>= 60px` margin).
4. Add gentle ambient drifting particles (`pinepaper_emitter`) or slow camera drift for organic motion.
5. Inspect painterly detail and motion across 3 timestamps via `pinepaper_capture_frames`.
