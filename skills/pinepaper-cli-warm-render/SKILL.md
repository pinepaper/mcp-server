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
2. 1 Bash: `scene.batch.json` && `pinepaper-mcp render scene.batch.json -f mp4 --fps 30 --duration 4 -o output.mp4 --sheet sheet.png`.
3. Props: `segments|pathData|fillColor|strokeColor|opacity|trimEnd|reflect`. Line `x1..y2`. Check `sheet.png` once.

## Op Cheat-Sheet
```json
{"operations":[
  {"type":"set_canvas_size","width":1280,"height":720},{"type":"set_background","backgroundColor":"linear(180deg,#0b132b,#1c2541)"},
  {"type":"kpi_card","position":[60,120],"width":360,"height":180,"name":"k1","duration":1.4,"params":{"label":"KPI","at":0.1,"value":99.4,"decimals":1,"suffix":"%","delta":"+4%","bg":"#0f172a","accent":"#22d3ee","viz":{"type":"sparkline","values":[4,7,9]}}},
  {"type":"chart","position":[60,330],"width":760,"height":320,"name":"c1","duration":1.6,"params":{"title":"T","xLabels":["0h","12h"],"yUnit":"k","series":[{"name":"Live","values":[42,94],"color":"#22d3ee","fill":true,"endpointBadge":"94k"}]}},
  {"type":"wordmark","position":[100,220],"name":"wm","duration":2.2,"params":{"text":"ATELIER VERO","layout":"editorial","fontSize":84,"color":"#f8fafc","accentColor":"#f59e0b","beats":[{"text":"B1","bg":"#1e293b","duration":0.5}]}},
  {"type":"ridge_layer","name":"fg","params":{"baseY":460,"peaks":[[0,340],[640,250],[1280,330]],"crestColor":"#1e293b","mistColor":"#94a3b8","trees":{"count":24,"color":"#0f172a"},"reflect":{"horizonY":460}}},
  {"type":"create","itemType":"shader","position":{"x":640,"y":360},"properties":{"shader":"sunbeams","shaderSunX":0.5,"shaderSunY":0.35,"shaderRayCount":10,"width":1280,"height":720,"name":"r"}},
  {"type":"create","itemType":"shader","position":{"x":640,"y":560},"properties":{"shader":"water","shaderPalette":3,"width":1280,"height":320,"behind":true,"name":"w"}},
  {"type":"create","itemType":"path","properties":{"segments":[[-18,4],[0,-10],[18,4]],"fillColor":"#1e293b","flap":{"speed":2},"reflect":{"horizonY":420},"name":"b"}},
  {"type":"timeline","defaults":{"ease":"power2.out"},"tweens":[{"to":"b","from":{"x":120},"vars":{"x":980},"duration":3.5,"at":0.2}]}
]}
```
