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
3. Prompt fidelity & craft: `>= 60px` outer margins and `justification:"left"`/`anchor:"top-left"` on left labels when UI/titles are requested (zero unrequested text on pure scenic prompts); animate curves cleanly with native `trimEnd` (`0→1`) or `dashArray`/`dashOffset`; use curved SVG `pathData` (omit `position`), Skia `add_filter` (`blur`, `fog`, `roughen`, `vignette`, `noise`, `colorTint`), `radial(...)`/`linear(...)` gradients, `blendMode`, and `shadowBlur`/`shadowColor`. Avoid slow CPU filters (`lightShafts`/`halation`/`watercolor`/`painterly`) in video exports.
4. Choreograph motion with `timeline` (`stagger` + `back.out`/`power2.out`) inside `pinepaper_agent_batch_execute` (or `pinepaper_stagger`), `create_many`, subtle `pinepaper_camera_animate` zoom, and `pinepaper_apply_effect` (`glow`, `size: 1.15–1.35`, `intensity: 0.35–0.55`).
5. Verify peak settle frame and motion via `pinepaper_capture_frames` before export.
