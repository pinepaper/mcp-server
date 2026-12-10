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
1. Stay on `minimal` or `toolkit: "lane"` (`load: ["pinepaper_styled_scene"]` only when needed via `pinepaper_set_toolkit`). Skip inspecting `mcp.json` or `bin/`.
2. Read `skill://<name>/SKILL.md` for recipes instead of expanding verbose wire descriptions.
3. Prompt fidelity & craft: omit ALL unrequested text/titles on scenic prompts. Dashboards: set `justification:"left"`/`anchor:"top-left"` on left labels, asymmetric bento layout, circular `arc` rings, and native `trimEnd` (`0→1`) or `dashArray`/`dashOffset` curve reveals (never opaque rectangle curtains). Editorial kinetic typography: add tactile surface textures (fine parallel wood-grain strokes, `create_many` stone/terrazzo speckles, architectural shadow planes) with staggered letter/rule choreography. Landscapes: 4+ depth planes fading crests down into mist (`"linear(180deg,#5a3a38 0%,rgba(210,145,95,0.22) 100%)"`), curved SVG `pathData` (`"M... C... Q... Z"`, `strokeCap:"round"`, omit `position`), generous parallax (`mist-*` `120–220px`, `cloud-*` `60–110px`), fast Skia `add_filter` (`"fog"` `{color:"#f6d9ac",frequencyX:0.007,frequencyY:0.028,blur:10}` on `mist-*`, `"roughen"` `{scale:10,frequencyX:0.035,frequencyY:0.045}` on `ridge-*` or `scale:36,blur:2` on `cloud-*`), `"noise"` `{intensity:8,blend:"multiply",refresh:0}`, elliptical `radial(...)`, and `camera_animates` (`zoom: 1→1.055`, subtle pan). Avoid slow CPU filters (`lightShafts`/`halation`/`watercolor`/`painterly`).
4. Execute once in ONE `pinepaper_agent_batch_execute` call: `{ clearCanvas: true, operationsFile: "scene.batch.json", export: { format: "mp4", fps: 30, duration: 4, outputPath: "output.mp4", contactSheet: "sheet.png" } }`. The export receipt already verifies dimensions, `fps`, `durationS`, `frames`, and `outputMoves` (skip `ffprobe`). Inspect `sheet.png` once and stop immediately if clean (max 1 polish pass only for a real defect).
5. Standalone resets/checks: `pinepaper_clear_canvas`, `pinepaper_lint_scene`, or `pinepaper_agent_export` (never loop on PNG previews).
