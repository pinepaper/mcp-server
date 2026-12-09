---
name: pinepaper-masks-and-image-compositing
description: "Animated vector masks, greenscreen chroma keying, paper cutouts, and shatter FX compositing."
compatibility: "PinePaper MCP >=1.7.0 (browser WebGL context required)"
metadata:
  version: "1.0.0"
  author: "PinePaper Studio"
  license: "MIT"
---

# PinePaper Masks & Image Compositing

## When to use
- Subject cutouts, reveal wipes, greenscreen matting, and collage shatter transitions.

## Workflow
1. Load masking and compositing tools via `pinepaper_set_toolkit` (`load: ["pinepaper_import_image", "pinepaper_apply_animated_mask", "pinepaper_apply_custom_mask", "pinepaper_chroma_key", "pinepaper_cutout_style", "pinepaper_shatter_image"]`).
2. Bring raster media onto the stage with `pinepaper_import_image`.
3. Isolate or stylize subjects via `pinepaper_chroma_key`, `pinepaper_cutout_style`, or `pinepaper_shatter_image`.
4. Clip reveals using `pinepaper_apply_animated_mask` or `pinepaper_apply_custom_mask`.
5. Export composite graphics or video via `pinepaper_agent_export`.
