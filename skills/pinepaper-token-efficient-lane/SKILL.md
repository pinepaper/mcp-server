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

## Studio Workflow & Token Rules
1. Stay on `minimal` or `toolkit: "lane"` (`load: ["pinepaper_styled_scene"]` via `pinepaper_set_toolkit`). Skip inspecting `mcp.json` or `bin/`.
2. Read `skill://<name>/SKILL.md` for recipes instead of expanding verbose wire descriptions.
3. Prompt fidelity & craft: omit unrequested titles/text on scenic prompts. Dashboards: `justification:"left"`/`anchor:"top-left"`, asymmetric bento grid, circular `arc` rings, native `trimEnd` (`0→1`) or `dashArray`/`dashOffset` curves (no opaque curtain masks). Editorial type: add tactile textures (wood-grain lines, `create_many` stone speckles, shadow planes). Landscapes: pair warm post-sunset coral-amber/rose horizon glow contrasting cool indigo skies & multi-hue ribbons, two-tone lit vs shadow facets, mirror water reflections (`blendMode:"screen"` ripple streaks), curved SVG `pathData` (`"M... C... Q... Z"`, `strokeCap:"round"`, omit `position`), generous parallax (`mist-*` `120–220px`, `cloud-*` `60–110px`), fast Skia `add_filter` (`fog`/`roughen`/`noise`), elliptical `radial(...)`/`radial(circle,...)` halos (avoid stacking many 1080p `blur`s or slow CPU `lightShafts`/`watercolor`), and `camera_animates`: `{"type":"relation","sourceId":"camera","relationType":"camera_animates","relationOptions":{"keyframes":[{"time":0,"zoom":1,"focus":[640,360],"easing":"easeInOut"},{"time":4,"zoom":1.055,"focus":[658,354]}],"duration":4}}`.
4. Execute once via ONE `pinepaper_agent_batch_execute`: `{ clearCanvas: true, operationsFile: "scene.batch.json", export: { format: "mp4", fps: 30, duration: 4, outputPath: "output.mp4", contactSheet: "sheet.png" } }`. `result.export` already verifies dimensions/fps/duration/frames (skip `ffprobe`, `avmediainfo`, `ls`). Inspect `sheet.png` once; stop if clean (max 1 polish pass).
5. Standalone resets/checks: `pinepaper_clear_canvas`, `pinepaper_lint_scene`, or `pinepaper_agent_export`.
