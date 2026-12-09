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
2. Start with depth: draw a soft atmospheric field (`pinepaper_execute_generator` e.g. `drawGrid` / `drawBokeh` over dark `"linear(180deg,#090d1f,#1e1b4b)"` or `"radial(...)"` gradient) inside `pinepaper_agent_batch_execute`.
3. Structure a strict 2-card or hero-headline + subhead hierarchy with `>= 60px` outer padding and `>= 36px` element spacing.
4. Choreograph multi-item motion cleanly with `timeline` (`stagger` + `back.out` / `power2.out`) inside `pinepaper_agent_batch_execute` (or `pinepaper_stagger`), `create_many` for repeated bars/cards/particles, gentle `pinepaper_camera_animate` zoom, and crisp headline `shadowColor`/`shadowBlur` or low-intensity glow (`pinepaper_apply_effect` `glow`, `size: 1.15–1.35`, `intensity: 0.35–0.55`).
5. Verify peak settle frame and motion via `pinepaper_capture_frames` before export.
