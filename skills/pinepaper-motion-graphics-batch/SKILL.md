---
name: pinepaper-motion-graphics-batch
description: "Single-call batch motion graphics: typography, shapes, gradients, media, filters, relations, and export."
compatibility: "PinePaper MCP >=1.7.0"
metadata:
  version: "1.0.0"
  author: "PinePaper Studio"
  license: "MIT"
---

# PinePaper Motion Graphics Batch
- Optional extra tools: `pinepaper_set_toolkit` (`load: ["pinepaper_execute_generator", "pinepaper_keyframe_animate", "pinepaper_stagger", "pinepaper_camera_animate", "pinepaper_apply_effect", "pinepaper_capture_frames"]`).
- Layout: `anchor: "top-left"` (etc.) aligns edges; `justification: "left"` aligns text; `pivot: "top"|"bottom"|"left"|"right"|[dx,dy]` sets rotation hinge.
- Styling: `#rrggbb`, `linear(deg,#a,#b)`, `radial(ellipse closest-side at 50% 40%,#a,transparent)`, `blendMode`, `shadowBlur`/`shadowColor`/`shadowOffset`, `dashArray`/`trimEnd`, curved `pathData`/`segments+smooth`, bundled offline fonts (`Inter`, `Roboto`, `Roboto Mono`, `Oswald`, `Noto Serif`, handwriting faces) + `letterSpacing`.
- Media & surfaces: `import_image` (png/jpg/webp/gif), `import_svg`, `import_video` (mp4/webm/mov); optional `shader` items include transparent optical `caustics` (`blendMode: "screen"`, `behind: false`) and surface shaders (`water|pond|lake|ocean|liquid|liquid_metal|heatmap|gem_smoke|room|light_cone`).
- Motion: `timeline` `x`/`y` are **offsets from rest** (`0`=rest); `keyframe_animate` and `time_expression` use **absolute** canvas coords. Relations: `time_expression`, `attached_to` (`inherit_rotation`, `angleOffset`), `points_at`, `ribbon_trail`, `path_wave`, `orbits`, `follows`, `camera_animates`.
- Inspect exported frames or contact sheets and refine any layout, contrast, or motion defects.
