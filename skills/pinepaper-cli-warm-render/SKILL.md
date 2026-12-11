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
1. Skip `--help`, `docs`, `tools show`, `bin/`, `ffmpeg`, `ffprobe` — all syntax is below.
2. 1 Bash call: `python3 gen.py && pinepaper-mcp render scene.batch.json -f mp4 --fps 30 --duration 4 -o output.mp4 --sheet sheet.png`.
3. `<=300` ops (`anchor:"top-left"` edges; bare eases `back.out`, no `back.out(1.4)`). `itemType`: `text|rectangle|circle|ellipse|arc|path|line|shader`. Props: `pathData|segments|closed|smooth|fillColor|strokeColor|strokeWidth|dashArray|opacity|scaleX|scaleY|fontFamily|trimEnd`. Filters: `water_ripple|blur|fog|roughen|noise|vignette`. Inspect `sheet.png` once.

## Op Cheat-Sheet
```json
{"operations":[
  {"type":"set_canvas_size","width":1280,"height":720},
  {"type":"set_background","backgroundColor":"linear(180deg,#0b132b,#1c2541)"},
  {"type":"create","itemType":"shader","position":{"x":640,"y":560},"properties":{"shader":"water","shaderPalette":1,"shaderSunX":0.5,"width":1280,"height":320,"behind":true,"name":"water"}},
  {"type":"create","itemType":"text","position":{"x":80,"y":64},"properties":{"content":"96.4%","fontSize":52,"color":"#fff","anchor":"top-left","justification":"left","counter":{"from":0,"to":96.4,"decimals":1,"suffix":"%","start":0.2,"duration":1.4,"tabular":true},"name":"kpi"}},
  {"type":"create","itemType":"arc","position":{"x":380,"y":120},"properties":{"radius":36,"startAngle":-90,"endAngle":257,"strokeColor":"#22d3ee","strokeWidth":7,"trimEnd":0,"name":"ring"}},
  {"type":"create","itemType":"path","properties":{"segments":[[-18,4],[0,-10],[18,4]],"smooth":true,"fillColor":"#1e293b","flap":{"speed":2,"phase":0},"name":"bird"}},
  {"type":"create_many","itemType":"circle","name":"snow","properties":{"radius":2,"color":"#fff"},"items":[[120,40,-12,35]],"duration":4},
  {"type":"add_filter","filterType":"water_ripple","params":{"amplitude":9,"speed":2.4},"namePattern":"refl-*"},
  {"type":"relation","sourceId":"camera","relationType":"camera_animates","relationOptions":{"keyframes":[{"time":0,"zoom":1,"focus":[640,360]},{"time":4,"zoom":1.04,"focus":[650,356]}],"duration":4}},
  {"type":"timeline","defaults":{"ease":"power2.out"},"tweens":[{"to":"ring","vars":{"trimEnd":1},"duration":1.2,"at":0.3}]}
]}
```
