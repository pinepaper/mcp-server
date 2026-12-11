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
3. Dashboards: `1px` specular bento cards, `counter`+`tabularFigures`, `arc`/`path` `trimEnd` rings on `%` KPIs, `create_many` dots, dual-series `trimEnd` curve (`dashArray:[6,6]` baseline + gradient + pill). Type: center explicit `x` letter slots with dial/prism/rings inside `O` (no wordmark-left/icon-right splits), `screen` reeds; multi-beat `b1-*/b2-*/b3-*/lockup-*` `duration:0` cuts every `0.55–0.7s`.
4. Scenery: `shader:"water"` (`shaderPalette:0|1|2`, `behind:true`) + `refl-*`/`refl-bird-*`/`refl-boat-*` (`y=2*horizonY-y`, `scaleY:-0.55`, `opacity:0.24`, synced `x`+`flap`) under `water_ripple` (no squiggles/opaque water tint); window grids; split body+head; `flap:{speed:2,phase:0}` birds (no `scaleY`); `roughen`/`fog`/`noise`/`vignette`/`camera_animates`.
5. Choreograph ONE `timeline` (bare eases like `back.out`, never `back.out(1.4)`), subtle `glow` (`size:1.15–1.35`, `intensity:0.35–0.55`), inspect `sheet.png` once.
