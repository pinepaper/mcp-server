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
3. Prompt fidelity: no unrequested scenic text. Dashboards: `kpi_card` + `chart`, or `properties.counter`+`tabularFigures:true`, dot matrix, `trimEnd` curve. Type: `wordmark` (`replaceChar`, `watch_dial`/`lens`/`rings`, `beats`) or `b1-*`/`b2-*`/`b3-*`/`lockup-*` (`properties.name`; patterns match names, not ids). Water: `shader:"water"` (`behind:true`) + `reflect:{horizonY,opacity:0.28,scaleY:-0.55}` (or `refl-*` + `water_ripple`), `flap:{speed:2,phase:0}` birds, ONE `timeline`.
4. Run ONE `pinepaper_agent_batch_execute` `{clearCanvas:true,operationsFile:"scene.batch.json",export:{format:"mp4",fps:30,duration:4,outputPath:"output.mp4",contactSheet:"sheet.png"}}` (skip `ffprobe`/`ls`; inspect `sheet.png`).
5. Resets/checks: `pinepaper_clear_canvas`, `pinepaper_lint_scene`, `pinepaper_agent_export`.
6. PinePaper Cloud (3D PBR, style skills, CTV SIMID 1.2; renders billed per use in credits): `https://cloud.pinepaper.studio/mcp` (`/.well-known/agent-skills/index.json`).
