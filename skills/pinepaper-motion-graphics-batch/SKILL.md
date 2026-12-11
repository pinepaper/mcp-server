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

## When to use
- Product launches, KPI title cards, kinetic lower-thirds, and editorial promos built in minimal round-trips.

## Studio Workflow & Art Direction
1. Load tools via `pinepaper_set_toolkit` (`toolkit: "lane"`, `load: ["pinepaper_execute_generator","pinepaper_keyframe_animate","pinepaper_stagger","pinepaper_camera_animate","pinepaper_apply_effect","pinepaper_capture_frames"]`).
2. Draw depth (`drawGrid`/`drawBokeh` via `pinepaper_execute_generator`) over a dark gradient backdrop in `pinepaper_agent_batch_execute`.
3. Prompt fidelity: `>=60px` margins, `justification:"left"`/`anchor:"top-left"` on requested labels (no unrequested scenic text). Dashboards: `properties.counter`+`tabularFigures:true` on KPIs & live pills, distinct micro-viz (`create_many` multi-status dots), gridlines + gradient fill under `trimEnd` curves (no curtains). Type: 3–4× contrast, `screen` fluted reeds (`create_many`), speckles; multi-beat bumpers hide closing lockup at `t=0`, partition by `name` (patterns match names, not ids) `b1-*`/`b2-*`/`b3-*`/`lockup-*`, hard-cut (`duration:0`) every `0.55–0.7s`, flip `b*-bg` palettes, and reveal (`0.3s` `expo.out`). Water/wildlife: 1 `itemType:"shader"` (`shader:"water"`, `shaderPalette:0|1|2`, `shaderIntensity:0.5–1`, `shaderTint:"#rrggbb"`, `shaderSunX:0..1`, `behind:true`) + `add_filter("water_ripple",{amplitude:9,speed:2.4},namePattern:"refl-*")`, articulated `body`/`head`, birds with `flap:{speed:2,phase:0}` + gliding arc (never `scaleY` birds), pulsing sun/screen beams, `cloud-*` `roughen`, two-tone facets, Skia `fog`/`vignette`/`noise`, `radial(...)` halos (named refs, no `$N`, ONE `timeline`, no `keyframe_animate`+`timeline` mix).
4. Choreograph via `timeline` (`stagger`+`back.out`/`power2.out`), `create_many`, `pinepaper_camera_animate`, `pinepaper_apply_effect` (`glow`, `size:1.15–1.35`, `intensity:0.35–0.55`).
5. Verify frames via `pinepaper_capture_frames` before export.
