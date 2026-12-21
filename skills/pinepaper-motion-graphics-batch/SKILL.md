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
- Styling: `#rrggbb`, `linear(deg,#a,#b)`, `radial(ellipse closest-side at 50% 40%,#a,transparent)`, `blendMode`, `shadowBlur`/`shadowColor`/`shadowOffset`, `dashArray`/`dashOffset`/`trimStart`/`trimEnd`, curved `pathData`/`segments+smooth`, bundled offline fonts (`Inter`, `Roboto`, `Roboto Mono`, `Oswald`, `Noto Serif`, handwriting faces) + `letterSpacing`.
- Media & surfaces: `import_image` (png/jpg/webp/gif), `import_svg`, `import_video` (mp4/webm/mov); optional `shader` items include transparent optical `caustics` (`blendMode: "screen"`, `behind: false`) and surface shaders (`water|pond|lake|ocean|liquid|liquid_metal|heatmap|gem_smoke|room|light_cone`).
- Motion: `timeline` `x`/`y` are **offsets from rest** (`0`=rest); `keyframe_animate` and `time_expression` use **absolute** canvas coords; `segments` keyframes morph curves/cloth/ribbons smoothly (use layered tapered filled shapes + environment depth for articulated figures, never raw stick lines). Relations: `time_expression`, `attached_to` (`inherit_rotation`, `angleOffset`), `points_at`, `ribbon_trail` (`minSpeed`, `fadeRate`), `path_wave`, `orbits`, `follows`, `camera_animates`.
- Composition & motion: skip unrequested decorative titles on pure scenic scenes; on kinematic, technical, or data sequences pair motion with live `counterValue`/`content` readouts, trajectory arcs (`dashArray`+`trimEnd` or `ribbon_trail`), and native `onionSkin` echoes (`{ count, step, opacity, tint }` trailing or `{ times: [...], persist: true }` stroboscopic snapshots on any animated item, `group`, or `render_limbs` `style`). Layer back-to-front (backdrop → connectors/moving indicators → opaque containers/cards → foreground text); keep motion going through the full duration; keep lead subjects prominent and grounded (no unintended clipping).
- Author rich or repetitive graphics via `operationsFile` or `create_many`+`timeline` instead of stripping detail in inline JSON; always inspect exported frames or contact sheets and fix any overlap, contrast, or static-frame defect.
