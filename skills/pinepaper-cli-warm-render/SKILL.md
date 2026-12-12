---
name: pinepaper-cli-warm-render
description: "High-throughput headless CLI batch rendering using --warm persistent Chrome daemon, /render/index.html fast harness, and 10-bit HEVC verification."
compatibility: "PinePaper MCP >=1.7.0 (Node CLI + Puppeteer)"
metadata:
  version: "1.0.0"
  author: "PinePaper Studio"
  license: "MIT"
---

# PinePaper CLI Warm & 10-Bit Render

## Workflow & Batch Format
1. Helpers: `pinepaper_set_toolkit` (`toolkit: "lane"`, `load: ["review", "pinepaper_capture_frames"]`); skip `--help`/`bin/`.
2. 1 Bash: write `scene.batch.json` && `pinepaper-mcp render scene.batch.json -f mp4 --fps 30 --duration 4 -o output.mp4 --sheet sheet.png`. Use Edit tool to polish (no `sed -i`).
3. KPI:no `wordmark`/`sunbeams`; Scene:no text/`wordmark`. `timeline` `x`/`y`=offsets(`0`=rest). Check `sheet.png` 1x.

## Op Cheat-Sheet
```json
{"operations":[
  {"type":"set_canvas_size","width":1280,"height":720},{"type":"set_background","backgroundColor":"linear(180deg,#0b132b,#1c2541)"},
  {"type":"kpi_card","position":[60,120],"width":360,"height":180,"name":"k","params":{"label":"KPI","at":0.1,"value":99.4,"delta":"+4%","bg":"#0f172a","accent":"#22d3ee","viz":{"type":"sparkline","values":[4,9]}}},
  {"type":"chart","position":[60,330],"width":760,"height":320,"name":"c","params":{"title":"T","xLabels":["0","9"],"series":[{"name":"A","values":[42,94],"color":"#22d3ee","fill":true,"endpointBadge":"94k"}]}},
  {"type":"wordmark","position":[100,220],"name":"w","params":{"eyebrow":"E","text":"VERO","layout":"editorial","fontSize":84,"color":"#fff","accentColor":"#f59e0b","tagline":"C","beats":[{"text":"B","duration":0.5}]}},
  {"type":"ridge_layer","name":"f","params":{"baseY":460,"peaks":[[0,340],[640,250],[1280,330]],"crestColor":"#1e293b","mistColor":"#94a3b8","snowColor":"#f8fafc","trees":{"count":24},"reflect":{"horizonY":460}}},
  {"type":"create","itemType":"shader","position":[640,360],"properties":{"shader":"sunbeams","shaderSunX":0.5,"shaderSunY":0.35,"width":1280,"height":720}},
  {"type":"create","itemType":"shader","position":[640,560],"properties":{"shader":"water","shaderPalette":3,"width":1280,"height":320,"behind":true}},
  {"type":"create","itemType":"path","position":[140,210],"properties":{"segments":[[-28,6],[-12,-10],[0,-2],[12,-10],[28,6]],"strokeColor":"#1e293b","strokeWidth":4,"smooth":true,"flap":{"speed":2},"reflect":{"horizonY":460},"name":"b"}},
  {"type":"timeline","defaults":{"ease":"power2.out"},"tweens":[{"to":"b","from":{"x":0},"vars":{"x":900},"duration":3.5,"at":0.2}]}
]}
```
