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

## Workflow & Token Rules
1. Use `minimal` or `toolkit: "lane"` (`load: ["pinepaper_styled_scene"]` via `pinepaper_set_toolkit`). Skip reading `mcp.json`, `bin/`, or running `ffprobe`/`ffmpeg`.
2. Generate `./scene.batch.json` in ONE Bash call (`<= 300` ops via `create_many` & compound `pathData`), then execute ONCE via `pinepaper_agent_batch_execute` `{clearCanvas:true,operationsFile:"scene.batch.json",export:{format:"mp4",fps:30,duration:4,outputPath:"output.mp4",contactSheet:"sheet.png"}}`.
3. Inspect `sheet.png` once and stop immediately if clean (craft rules live in server instructions — no duplicated schema reloads).
4. Helpers: `pinepaper_clear_canvas`, `pinepaper_lint_scene`, `pinepaper_agent_export`.
5. Cloud Pro (3D PBR, style kits, CTV SIMID 1.2): `https://cloud.pinepaper.studio/mcp` (`/.well-known/agent-skills/index.json`).
