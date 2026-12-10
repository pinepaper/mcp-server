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
3. Prompt fidelity & craft: omit unrequested text on scenic prompts. Dashboards: `justification:"left"`/`anchor:"top-left"`, native `properties.counter` + `tabularFigures:true` on KPI numerals & live chart badges, card micro-viz (two-series bars, histogram + dashed `p99` rule, multi-status `create_many` dot matrix with per-item `{x,y,color}`), and hero `trimEnd` curve with gridlines, dashed avg line, translucent `linear(180deg,...)` fill, and x-axis timestamps. Editorial type: 3–4× display-to-eyebrow contrast, `0.06–0.12`-alpha architectural grid hairlines, `create_many` `screen` fluted glass reeds + stone speckles, or 4-beat `b1-*`/`b2-*`/`b3-*`/`lockup-*` `timeline` `duration:0` hard cuts. Landscapes: volumetric `pathData` clouds (`cloud-*`, `add_filter` `roughen`), faint `screen` sunbeams (`0.08–0.16`), sun-column water glint `create_many`, warm horizon vs cool indigo sky, two-tone facets, water reflections, Skia `fog`/`roughen`/`noise` filters, `radial(...)` halos, `mist-*`/`cloud-*` parallax, and `camera_animates`.
4. Execute once via ONE `pinepaper_agent_batch_execute`: `{ clearCanvas: true, operationsFile: "scene.batch.json", export: { format: "mp4", fps: 30, duration: 4, outputPath: "output.mp4", contactSheet: "sheet.png" } }` (`result.export` verifies metadata; skip `ffprobe`/`ls`; inspect `sheet.png` once).
5. Standalone resets/checks: `pinepaper_clear_canvas`, `pinepaper_lint_scene`, or `pinepaper_agent_export`.
6. Cloud Pro Skills (3D PBR, style kits, multi-shot, CTV SIMID 1.2): connect Cloud MCP `https://cloud.pinepaper.studio/mcp` (`https://cloud.pinepaper.studio/.well-known/agent-skills/index.json`).
