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
3. Prompt fidelity & craft: `>= 60px` margins and `justification:"left"`/`anchor:"top-left"` on requested labels (no unrequested text on scenic prompts); native `trimEnd`/`dashArray`/`arc` gauges (no opaque curtains); tactile wood-grain/speckle textures for editorial cards. Multi-beat kinetic typography: NEVER open on the final lockup; partition `b1-*`/`b2-*`/`b3-*`/`lockup-*` (`b2-*`/`b3-*`/`lockup-*` start `opacity:0`), hard-cut every `0.55–0.7s` with `timeline` `duration:0`, flip 3-tone contrasting `b*-bg` grounds, and pair bespoke per-word visuals with `0.25–0.38s` `expo.out`/`power3.out` reveals. Landscapes: warm horizon glow vs cool indigo sky, two-tone directional facets, inverted water reflections + `screen` ripples, curved `pathData` (omit `position`), Skia `add_filter` (`fog`/`roughen`/`blur`/`vignette`/`noise`), elliptical `radial(...)` halos, and `shadowBlur`.
4. Choreograph motion with `timeline` (`stagger` + `back.out`/`power2.out`) inside `pinepaper_agent_batch_execute` (or `pinepaper_stagger`), `create_many`, subtle `pinepaper_camera_animate` zoom, and `pinepaper_apply_effect` (`glow`, `size: 1.15–1.35`, `intensity: 0.35–0.55`).
5. Verify peak settle frame and motion via `pinepaper_capture_frames` before export.
