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
1. Load tools via `pinepaper_set_toolkit` (`toolkit: "lane"`, `load: ["pinepaper_execute_generator", "pinepaper_keyframe_animate", "pinepaper_stagger", "pinepaper_camera_animate", "pinepaper_apply_effect", "pinepaper_capture_frames"]`).
2. Start with depth: draw a soft atmospheric field (`pinepaper_execute_generator` e.g. `drawGrid` / `drawBokeh`) over a dark linear or radial gradient backdrop inside `pinepaper_agent_batch_execute`.
3. Prompt fidelity & craft: `>= 60px` margins and `justification:"left"`/`anchor:"top-left"` on requested labels (no unrequested text on scenic prompts); use `properties.counter` + `tabularFigures:true` on KPIs & live curve readouts, distinct card micro-charts, multi-status `create_many` dot matrices, gridlines + gradient area fill under `trimEnd` curves (no opaque curtains); architectural 3–4× scale contrast, `screen` fluted reeds (`create_many`), and speckle textures on editorial cards. Multi-beat kinetic typography: NEVER open on final lockup; partition `b1-*`/`b2-*`/`b3-*`/`lockup-*` (`opacity:0` on later beats), hard-cut every `0.55–0.7s` with `timeline` `duration:0`, flip 3-tone `b*-bg` grounds, and pair `0.25–0.38s` `expo.out`/`power3.out` reveals. Landscapes & living motion: native `itemType:"shader"` (`shader:"water"`, `shaderPalette: 0|1|2`, `behind:true`) beneath translucent reflections and sun-column `create_many` glints, articulated `body`/`head` animal rotation & flapping birds, pulsing sun + `screen` sunbeams, volumetric `pathData` clouds (`roughen` on `cloud-*`), two-tone facets, Skia `fog`/`roughen`/`vignette`/`noise`, and elliptical `radial(...)` halos (one `timeline` op, never mix `keyframe_animate`+`timeline` on same item).
4. Choreograph motion with `timeline` (`stagger` + `back.out`/`power2.out`) inside `pinepaper_agent_batch_execute` (or `pinepaper_stagger`), `create_many`, subtle `pinepaper_camera_animate` zoom, and `pinepaper_apply_effect` (`glow`, `size: 1.15–1.35`, `intensity: 0.35–0.55`).
5. Verify peak settle frame and motion via `pinepaper_capture_frames` before export.
