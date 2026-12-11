---
name: pinepaper-motion-graphics-batch
description: "Single-call broadcast motion graphics: procedural studio backdrops, editorial glass cards, staggered kinetic typography, glow passes, and MP4 verification."
compatibility: "PinePaper MCP >=1.7.0"
metadata:
  version: "1.0.0"
  author: "PinePaper Studio"
  license: "MIT"
---

# PinePaper Motion Graphics Batch

## Studio Workflow & Art Direction
1. Optional load via `pinepaper_set_toolkit` (`toolkit: "lane"`, `load: ["pinepaper_execute_generator","pinepaper_keyframe_animate","pinepaper_stagger","pinepaper_camera_animate","pinepaper_apply_effect","pinepaper_capture_frames"]`).
2. Anchor gradients (`drawGrid`/`drawBokeh`), `>=60px` margins, `justification:"left"`/`anchor:"top-left"`, zero unrequested text.
3. Macros: `kpi_card` (`ring`/`dots`/`bars`), `chart` (grid, gradient `fill`, `dashed`, `endpointBadge`), `wordmark` (`replaceChar`, `watch_dial`/`lens`/`rings`, `beats:[{text,bg,duration}]`). Type: multi-beat sequences or centered letter slots (`b1-*/b2-*/b3-*/lockup-*` cuts every `0.55–0.7s`).
4. Scenery: `shader:"water"` (`behind:true`) + `reflect:{horizonY,opacity:0.28,scaleY:-0.55}` on birds/boats (replaces manual mirror items); `line` `{x1,y1,x2,y2}` or `from/to`; `flap:{speed:2,phase:0}` birds; `roughen`/`fog`/`noise`/`vignette`/`camera_animates`.
5. Choreograph ONE `timeline` (bare eases like `back.out`, never `back.out(1.4)`), subtle `glow` (`size:1.15–1.35`, `intensity:0.35–0.55`), inspect `sheet.png` once.
