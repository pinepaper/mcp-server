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
1. Stay on `minimal` or `toolkit: "lane"` (`load: ["pinepaper_styled_scene"]` via `pinepaper_set_toolkit`). Skip reading `mcp.json` or `bin/`.
2. Read `skill://<name>/SKILL.md` for recipes rather than verbose schemas; keep batches compact (`<= 300` ops via `create_many` & compound `pathData`).
3. Prompt fidelity & craft: omit unrequested text on scenic prompts. Dashboards: `justification:"left"`/`anchor:"top-left"`, bento grid, `arc` rings, native `trimEnd` (`0→1`) or `dashArray`/`dashOffset` (no curtains). Multi-beat kinetic type: NEVER show closing lockup at `t=0`; partition `b1-*`/`b2-*`/`b3-*`/`lockup-*` (`b2-*`/`b3-*`/`lockup-*` start `opacity:0`), hard-cut every `0.55–0.7s` via `timeline` `duration:0` (`{"to":"b1-*","vars":{"opacity":0},"duration":0,"at":0.65}`, `{"to":"b2-*","vars":{"opacity":1},"duration":0,"at":0.65}`), flip 3-tone contrasting `b*-bg` palettes + bespoke per-word metaphors (`0.25–0.38s` `expo.out`/`power3.out`), plus tactile textures. Landscapes: warm horizon vs cool indigo sky, two-tone facets, water reflections (`blendMode:"screen"`), curved `pathData` (omit `position`), parallax (`mist-*` `120–220px`, `cloud-*` `60–110px`), fast Skia `add_filter` (`fog`/`roughen`/`noise`), `radial(...)` halos, and `camera_animates` (`zoom: 1→1.055`).
4. Execute once via ONE `pinepaper_agent_batch_execute`: `{ clearCanvas: true, operationsFile: "scene.batch.json", export: { format: "mp4", fps: 30, duration: 4, outputPath: "output.mp4", contactSheet: "sheet.png" } }` (`result.export` verifies metadata; skip `ffprobe`/`ls`; inspect `sheet.png` once).
5. Standalone resets/checks: `pinepaper_clear_canvas`, `pinepaper_lint_scene`, or `pinepaper_agent_export`.
6. Cloud Pro Skills (3D PBR, style kits, multi-shot, CTV SIMID 1.2): connect Cloud MCP `https://cloud.pinepaper.studio/mcp` (`https://cloud.pinepaper.studio/.well-known/agent-skills/index.json`).
