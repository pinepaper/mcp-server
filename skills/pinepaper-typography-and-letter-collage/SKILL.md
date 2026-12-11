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
2. Anchor the canvas with a textural backdrop (`pinepaper_execute_generator` `drawGeometricAbstract` or `drawFluidFlow` in rich contrast against foreground ink).
3. Build tactile cut-paper or poster lettering via `pinepaper_create_letter_collage` (`styles: ["newspaper", "magazine", "neon"]` or cohesive color palette).
4. For editorial bumpers, use `wordmark` (with optional `beats:[{text,subtext,bg,duration}]`) or center individual letters on explicit `x` slots so vector motifs nest inside a counter (`O`), paired with 3–4× contrast (`14–18px` eyebrow / `72–110px` display), `0.08` grid hairlines, `create_many` `screen` reeds + speckles, and `pinepaper_text_effect` + `pinepaper_stagger`. For multi-word 4s bumpers (`WORD1`->`WORD2`->`WORD3`->`LOCKUP`), hide closing lockup at `t=0`, name beats by `properties.name` (`b1-*`, `b2-*`, `b3-*`, `lockup-*`; timeline patterns match names, not ids), hard-cut (`duration:0`) every `0.55–0.7s` flipping `b*-bg`, and animate each beat (`0.25–0.38s` `expo.out`).
5. Inspect kerning, alignment, and readability via `pinepaper_capture_frames`.
