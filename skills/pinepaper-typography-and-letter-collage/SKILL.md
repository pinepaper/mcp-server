---
name: pinepaper-typography-and-letter-collage
description: "Magazine-grade kinetic typography pairing geometric letter collages, Web Fonts, procedural backdrops, and staggered character reveals."
compatibility: "PinePaper MCP >=1.7.0"
metadata:
  version: "1.0.0"
  author: "PinePaper Studio"
  license: "MIT"
---

# PinePaper Typography & Letter Collage

## When to use
- Music festival posters, bold headline bumpers, magazine title sequences, and expressive multi-letter collages.

## Studio Workflow & Art Direction
1. Load type tools via `pinepaper_set_toolkit` (`toolkit: "lane"`, `load: ["letter_collage", "pinepaper_text_effect", "pinepaper_execute_generator", "pinepaper_stagger", "pinepaper_capture_frames"]`).
2. Start with the words: they are the picture. A flat colour behind them; a texture (`pinepaper_execute_generator` `drawNoiseTexture`) only if the piece needs one.
3. Build tactile cut-paper or poster lettering via `pinepaper_create_letter_collage` (`styles: ["newspaper", "magazine", "neon"]` or cohesive color palette).
4. Pair with a crisp subtitle banner inside `>= 60px` margins and animate wave/pop motion with `pinepaper_text_effect` + `pinepaper_stagger`.
5. Inspect kerning, alignment, and readability via `pinepaper_capture_frames`.
