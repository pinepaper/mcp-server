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
1. Load tools via `pinepaper_set_toolkit` (`toolkit: "lane"`, `load: ["pinepaper_execute_generator","pinepaper_keyframe_animate","pinepaper_stagger","pinepaper_camera_animate","pinepaper_apply_effect","pinepaper_capture_frames"]`).
2. Anchor with dark/cream gradient or `drawGrid`/`drawBokeh`, keeping `>=60px` margins, `justification:"left"`/`anchor:"top-left"` on left labels, and zero unrequested scenic text.
3. Dashboards: asymmetric cards with 1px specular stroke, `properties.counter`+`tabularFigures:true` on KPIs & live pills, circular radial ring gauges (`arc`/circular `path` `trimEnd` `0→ratio` + centered icon) on `%` KPIs, distinct micro-viz (`create_many` dots, histogram), dual-series hero `trimEnd` curves (solid primary + `dashArray:[6,6]` baseline + gridlines + gradient fill + endpoint pill). Type: avoid wordmark-left/icon-right splits; place individual display letters on centered explicit `x` slots so the hero emblem/dial/rings replace or nest directly inside a letter counter (e.g. `O`) with 3–4× scale contrast, `screen` reeds (`create_many`), tagline hairline; multi-beat bumpers hide closing lockup at `t=0`, partition `b1-*`/`b2-*`/`b3-*`/`lockup-*`, hard-cut (`duration:0`) every `0.55–0.7s` across 3-tone `b*-bg` palettes.
4. Scenery: 1 `itemType:"shader"` (`shader:"water"`, `shaderPalette:0|1|2`, `shaderSunX:0..1`, `behind:true`) + translucent `refl-*` shoreline, `refl-boat-*` & `refl-bird-*` over-water mirrors (`y=2*horizonY-subjectY`, `scaleY:-0.55`, `opacity:0.22–0.28`, synced `x` glide + `flap`) under `add_filter("water_ripple",{amplitude:9,speed:2.4},namePattern:"refl-*")` (NO wavy S-squiggles or opaque water tint), hull/shoreline shadows, warm lit window grids (`create_many`), articulated `body`/`head`, birds with `flap:{speed:2,phase:0}` + smooth arc (never `scaleY` birds), `cloud-*` `roughen`, two-tone facets, Skia `fog`/`vignette`/`noise`, `radial(...)` halos, named refs in ONE `timeline`.
5. Choreograph via `timeline` (`stagger`+`back.out`/`power2.out`), `pinepaper_camera_animate`, `pinepaper_apply_effect` (`glow`, `size:1.15–1.35`, `intensity:0.35–0.55`), then verify via `pinepaper_capture_frames` / `--sheet`.
