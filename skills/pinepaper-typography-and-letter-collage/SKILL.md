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
4. For single editorial bumpers, avoid generic wordmark-left / giant-floating-icon-right splits; center individual display letters on explicit `x` slots so hero vector motifs (watch dials, lenses, geometric rings) replace or nest inside a letterform counter (such as `O`), paired with 3–4× typographic scale contrast (`14–18px` wide-tracked eyebrow over `72–110px` display), `0.06–0.12`-alpha architectural grid hairlines, `create_many` translucent `screen` fluted glass reeds + stone speckles, and `pinepaper_text_effect` + `pinepaper_stagger`. For multi-word 4s kinetic bumpers (`WORD1` -> `WORD2` -> `WORD3` -> `LOCKUP`), NEVER start with the closing brand lockup visible at `t=0`: group elements by beat prefix (`b1-*`, `b2-*`, `b3-*`, `lockup-*`, creating `b2-*`/`b3-*`/`lockup-*` at `opacity: 0`), use native `timeline` `duration: 0` hard cuts every `0.55–0.7s` (`{"to":"b1-*","vars":{"opacity":0},"duration":0,"at":0.65}`, `{"to":"b2-*","vars":{"opacity":1},"duration":0,"at":0.65}`), flip a 3-tone contrasting palette (`b*-bg`), and drive a distinct visual metaphor per word (ripple rings, kinetic bars, `trimEnd` strokes, seal stamp) with snappy `0.25–0.38s` `expo.out`/`power3.out` entrances before settling on `lockup-*` around `t=2.0`.
5. Inspect kerning, alignment, and readability via `pinepaper_capture_frames`.
