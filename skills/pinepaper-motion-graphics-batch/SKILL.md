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
3. Prompt fidelity & painterly depth: use `>= 60px` outer margins and `>= 36px` spacing when UI/titles are requested, and ZERO unrequested text on pure scenic prompts. Build 4+ back-to-front depth planes with darker ridge crests fading into translucent mist (`"linear(180deg,#5a3a38 0%,rgba(210,145,95,0.22) 100%)"`, stepping darker far → mid → hero → fg; never flatten silhouettes with white haze or collapse left/right peaks onto one layer). Use curved SVG `pathData` (`"M... C... Q... Z"`, `strokeCap:"round"`, omit `position`, overscan canvas edges ±24px) for ridges/branches/brushwork instead of triangles, plus fast Skia `add_filter` (`fog` `{color:"#f6d9ac",frequencyX:0.007,frequencyY:0.028,blur:10}` on `mist-*`, `roughen` `{scale:10,frequencyX:0.035,frequencyY:0.045}` on `ridge-*` or `scale:36,blur:2` on `cloud-*` / `scale:9,frequencyX:0.02,frequencyY:0.11` on `water-*`, `blur`, `vignette`, `noise` `{intensity:8,refresh:0}`), `blendMode`, elliptical `radial(...)` glows, and `shadowBlur`/`shadowColor`.
4. Choreograph motion with `timeline` (`stagger` + `back.out`/`power2.out`) inside `pinepaper_agent_batch_execute` (or `pinepaper_stagger`), `create_many`, subtle `pinepaper_camera_animate` zoom, and `pinepaper_apply_effect` (`glow`, `size: 1.15–1.35`, `intensity: 0.35–0.55`).
5. Verify peak settle frame and motion via `pinepaper_capture_frames` before export.
