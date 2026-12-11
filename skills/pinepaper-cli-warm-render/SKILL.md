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
1. Skip `--help`, `docs`, `tools show`, `bin/`, `ffmpeg`, `ffprobe` — syntax is below.
2. 1 Bash call: write `scene.batch.json` (or `python3 gen.py`) && `pinepaper-mcp render scene.batch.json -f mp4 --fps 30 --duration 4 -o output.mp4 --sheet sheet.png` (`<=300` ops).
3. Props: `pathData|segments|closed|smooth|fillColor|strokeColor|strokeWidth|dashArray|opacity|trimEnd|reflect:{horizonY,opacity:0.28,scaleY:-0.55}`. Bare eases `back.out`, no `back.out(1.4)`. Line accepts `from/to` or `x1,y1,x2,y2`. Inspect `sheet.png` once.

## Op Cheat-Sheet
```json
{"operations":[
  {"type":"set_canvas_size","width":1280,"height":720},
  {"type":"set_background","backgroundColor":"linear(180deg,#0b132b,#1c2541)"},
  {"type":"kpi_card","position":[60,120],"width":360,"height":180,"name":"k1","duration":1.4,"params":{"label":"UPTIME","value":99.4,"decimals":1,"suffix":"%","bg":"#0f172a","accent":"#22d3ee","viz":{"type":"ring","percent":99.4}}},
  {"type":"chart","position":[60,330],"width":760,"height":320,"name":"c1","duration":1.6,"params":{"title":"Throughput","xLabels":["00h","12h"],"yUnit":"k","series":[{"name":"Live","values":[42,94],"color":"#22d3ee","fill":true,"endpointBadge":"94k"}]}},
  {"type":"wordmark","position":[640,360],"name":"wm","duration":2.2,"params":{"text":"KRONO","fontSize":96,"color":"#f8fafc","accentColor":"#f59e0b","replaceChar":"O","emblem":"watch_dial","beats":[{"text":"BRASS","bg":"#78350f","duration":0.55}]}},
  {"type":"create","itemType":"shader","position":{"x":640,"y":560},"properties":{"shader":"water","shaderPalette":1,"width":1280,"height":320,"behind":true,"name":"water"}},
  {"type":"create","itemType":"path","properties":{"segments":[[-18,4],[0,-10],[18,4]],"smooth":true,"fillColor":"#1e293b","flap":{"speed":2,"phase":0},"reflect":{"horizonY":420,"opacity":0.28},"name":"bird"}},
  {"type":"create_many","itemType":"circle","name":"snow","properties":{"radius":2,"color":"#fff"},"items":[[120,40,-12,35]],"duration":4},
  {"type":"timeline","defaults":{"ease":"power2.out"},"tweens":[{"to":"bird","vars":{"x":980},"duration":3.5,"at":0.2}]}
]}
```
