---
name: pinepaper-typography-and-letter-collage
description: "Kinetic letter collages, custom web fonts, stylized display typography, and text animation effects."
compatibility: "PinePaper MCP >=1.7.0"
metadata:
  version: "1.0.0"
  author: "PinePaper Studio"
  license: "MIT"
---

# PinePaper Typography & Letter Collage

## When to use
- Wordle/cutout title cards, variable web fonts, stylized hero headings, and kinetic text overlays.

## Workflow
1. Load typography tools via `pinepaper_set_toolkit` (`load: ["letter_collage", "font", "pinepaper_text_effect"]`).
2. Register custom typefaces via `pinepaper_font`.
3. Generate multi-letter compositions via `pinepaper_create_letter_collage` and animate entrances with `pinepaper_animate_letter_collage`.
4. Style headings and hierarchy using `pinepaper_text_style` and surface treatments via `pinepaper_text_effect`.
5. Deliver MP4/GIF/PNG via `pinepaper_agent_export`.
