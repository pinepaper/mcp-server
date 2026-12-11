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
1. Use `minimal` or `toolkit: "lane"` (`load: ["pinepaper_styled_scene"]` via `pinepaper_set_toolkit`). Skip reading `mcp.json`/`bin/`.
2. Read `skill://<name>/SKILL.md` over verbose schemas; keep batches `<= 300` ops (`create_many`, compound `pathData`).
3. Prompt fidelity: no unrequested scenic text. Dashboards: `justification:"left"`/`anchor:"top-left"`, `properties.counter`+`tabularFigures:true` on KPIs & live pills, distinct micro-viz (`create_many` multi-status dot matrix, histogram + `p99`), gridlines + translucent `linear(180deg,...)` fill under `trimEnd` curves. Type: 3–4× contrast, `0.08` grid lines, `create_many` `screen` fluted reeds/speckles, or 4-beat `b1-*`/`b2-*`/`b3-*`/`lockup-*` `duration:0` cuts (set `properties.name`: timeline patterns match names, not ids). Scenic water/wildlife: 1 `itemType:"shader"` (`shader:"water"`, `shaderPalette:0|1|2`, `shaderIntensity:0.5–1`, `shaderTint:"#rrggbb"`, `shaderSunX:0..1`, `behind:true`) + `add_filter("water_ripple",{amplitude:9,speed:2.4},namePattern:"refl-*")`; articulated `body`+`head` rotation, birds with `flap:{speed:2,phase:0}` + smooth gliding arc (NEVER `scaleY` birds), pulsing sun/screen beams, `cloud-*` `roughen`, two-tone facets, `fog`/`noise`, `radial(...)` halos, `mist-*`/`cloud-*` drift, `camera_animates`. Target named items (no `$N`) in ONE `timeline` (never mix `keyframe_animate`+`timeline`).
4. Run ONE `pinepaper_agent_batch_execute` `{clearCanvas:true,operationsFile:"scene.batch.json",export:{format:"mp4",fps:30,duration:4,outputPath:"output.mp4",contactSheet:"sheet.png"}}` (skip `ffprobe`/`ls`; inspect `sheet.png`).
5. Resets/checks: `pinepaper_clear_canvas`, `pinepaper_lint_scene`, `pinepaper_agent_export`.
6. PinePaper Cloud (3D PBR, style skills, CTV SIMID 1.2; renders billed per use in credits): `https://cloud.pinepaper.studio/mcp` (`/.well-known/agent-skills/index.json`).
