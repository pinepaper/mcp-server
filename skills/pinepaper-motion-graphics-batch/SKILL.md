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
3. Prompt fidelity & craft: `>= 60px` outer margins and `justification:"left"`/`anchor:"top-left"` on left labels when UI/titles are requested (zero unrequested text on pure scenic prompts); animate charts cleanly with native `trimEnd` (`0→1`) or `dashArray`/`dashOffset`, staggered `scaleY`/dot/`arc` rings (no opaque mask curtains); add tactile textures (fine wood-grain lines, `create_many` terrazzo/stone speckles) for editorial type cards. Color-Temperature Counterpoint & Landscapes: pair a warm post-sunset / coral-amber / rose-gold horizon glow contrasting cool indigo skies and multi-hue luminous ribbons, paint two-tone lit vs shadow directional facets on mountains/architecture, reflect silhouettes and warm+cool sky glow inverted on calm water with ripple streaks (`blendMode: "screen"`), curved SVG `pathData` (`"M... C... Q... Z"`, omit `position`), fast Skia `add_filter` (`fog` `{color:"#f6d9ac",frequencyX:0.007,frequencyY:0.028,blur:10}` on `mist-*`, `roughen` `{scale:10,frequencyX:0.035,frequencyY:0.045}` on `ridge-*` / `scale:36,blur:2` on `cloud-*`, `blur`, `vignette`, `noise` `{intensity:8,blend:"multiply",refresh:0}`), elliptical `radial(...)` / `radial(circle, ...)` halos, and `shadowBlur`/`shadowColor`.
4. Choreograph motion with `timeline` (`stagger` + `back.out`/`power2.out`) inside `pinepaper_agent_batch_execute` (or `pinepaper_stagger`), `create_many`, subtle `pinepaper_camera_animate` zoom, and `pinepaper_apply_effect` (`glow`, `size: 1.15–1.35`, `intensity: 0.35–0.55`).
5. Verify peak settle frame and motion via `pinepaper_capture_frames` before export.
