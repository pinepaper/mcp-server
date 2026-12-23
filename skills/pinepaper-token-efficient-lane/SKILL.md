---
name: pinepaper-token-efficient-lane
description: "Ultra-compact workflow cutting tools/list overhead by up to 95.7% while delivering studio-grade styled scenes and batch motion graphics."
compatibility: "PinePaper MCP >=1.7.0"
metadata:
  version: "1.0.0"
  author: "PinePaper Studio"
  license: "MIT"
---

# PinePaper Token-Efficient Agent Lane

## When to use
- High-volume autonomous runs and tight context budgets requiring crisp, zero-bloat motion scenes.

## Workflow & Contract
1. Switch to `minimal` or `lane`, or start with `direct` (`pinepaper_set_toolkit` with `load: ["map"]` adds extra groups such as `map`, `diagram`, `character`).
2. Read `skill://<name>/SKILL.md` only for the subsystem you need.
3. Execute batches via `pinepaper_agent_batch_execute` using inline `operations` or `operationsFile` (optionally with `clearCanvas` and `export` in the same call).
4. Coordinate contract: `keyframe_animate` and `time_expression` use **absolute** canvas center coordinates; `timeline` `x`/`y` are **offsets from rest** (`0` = created position). `create_many` names items 0-based (`name-0`, `name-1`, ...). `time_expression` takes `{ property, expression }` for `x|y|rotation|opacity|scale|scaleX|scaleY|strokeWidth|trimEnd`.
5. Media & shaders: `import_image` (png/jpg/webp/gif), `import_svg`, `import_video` (mp4/webm/mov). Optional `shader` items include transparent optical `caustics` (`blendMode: "screen"`, `behind: false`) and surface shaders (`water`, `pond`, `lake`, `ocean`, `liquid`, `liquid_metal`, `heatmap`, `gem_smoke`, `sunbeams`, `wave_field`, `light_cone`, `light_ray`, `room`).
6. Inspect exported outputs or contact sheets as needed and iterate with targeted `modify`/`delete` ops or a revised batch.
