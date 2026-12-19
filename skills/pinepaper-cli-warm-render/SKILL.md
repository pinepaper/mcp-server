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

## When to use
- Rendering multi-layer `.batch.json` scenes locally via `pinepaper-mcp render` with ~6x faster warm daemon startup.

## Workflow
1. Write a single generator script -> `./scene.batch.json` (`{"operations":[...]}`) using the op contract below.
2. Render once: `pinepaper-mcp render scene.batch.json -f mp4 --fps 30 --duration 4 -o ./output.mp4 --sheet ./sheet.png --warm --json` (add `--allow-local-files` for `./assets/*`, `--sheet-only` for fast preview, or `--encoder hevc-vt-10bit --bit-depth 10`).
3. Inspect `./sheet.png` once and stop if clean (max 1 targeted edit pass). `--json` already reports dimensions & motion.

## `.batch.json` Op Contract (Self-Contained)
- `{"type":"set_canvas_size","width":1280,"height":720}` (put first)
- `{"type":"set_background","backgroundColor":"linear(180deg,#0f172a,#1e293b)"}` (`#rrggbb`, `linear(...)`, or `radial(circle,#a,#b)`)
- `{"type":"create","itemType":"rectangle","position":{"x":640,"y":360},"properties":{"width":200,"height":80,"color":"#38bdf8","cornerRadius":12,"name":"box"}}` (`itemType`: `text`, `rectangle`, `circle`, `ellipse`, `star`, `triangle`, `polygon`, `line`, `arc`, `path`, `hexagon`, `diamond`, `arrow`, `heart`)
- `{"type":"create","itemType":"text","position":{"x":80,"y":80},"properties":{"content":"Hello","fontSize":48,"color":"#f8fafc","anchor":"top-left","justification":"left","name":"title"}}`
- `{"type":"create","itemType":"path","properties":{"pathData":"M 0 100 C 120 20 240 180 360 100","strokeColor":"#38bdf8","strokeWidth":4,"strokeCap":"round","name":"curve"}}` (omit `position` for `pathData`; or use `segments`+`closed:true`+`smooth:true`)
- `{"type":"create_many","itemType":"circle","name":"dot","properties":{"radius":4,"color":"#94a3b8"},"items":[[100,200],[200,200]]}`
- `{"type":"group","itemIds":["$0","$1"],"groupName":"rig"}` (`$0`,`$1`,… index `create`, `group`, and `create_many` entries in order)
- `{"type":"keyframe_animate","itemId":"$0","keys":{"time":[0,1,2],"x":[200,500,500],"opacity":[0,1,1],"easing":"easeOut"}}` (or `"keyframes":[{"time":0,"properties":{"opacity":0},"easing":"easeOut"}]`; values go inside `properties`)
- `{"type":"timeline","defaults":{"ease":"power2.out"},"tweens":[{"to":"dot-*","from":{"opacity":0},"vars":{"opacity":1},"duration":0.6,"at":0.2,"stagger":0.08}]}` (omit `duration` to auto-fit; paren-free eases; do NOT mix with `keyframe_animate` on same item)
- `{"type":"relation","sourceId":"camera","relationType":"camera_animates","relationOptions":{"keyframes":[{"time":0,"zoom":1,"focus":[640,360],"easing":"easeInOut"},{"time":4,"zoom":1.05,"focus":[650,355]}],"duration":4}}` (other relations: `orbits`, `follows`, `attached_to`, `points_at`, `moves_along_path`, `time_expression`; `camera_animate` op also accepted)
- `{"type":"add_filter","filterType":"vignette","params":{},"namePattern":"*"}` (fast Skia filters: `blur`, `fog`, `roughen`, `vignette`, `noise`, `colorTint`; avoid CPU `lightShafts`/`halation`/`watercolor`/`painterly`)

## Key Rules
- `position` is the item center; use `anchor:"top-left"` + `justification:"left"` for left-aligned text/bars.
- Keyable properties: `x`, `y`, `opacity`, `scale`, `scaleX`, `scaleY`, `rotation`, `fillColor`, `strokeColor`, `strokeWidth`, `width`, `height`, `radius`, `fontSize`, `trimEnd` (0→1). **No `skewX`/`skewY`.**
- Omit unrequested titles/text on pure visual prompts. Keep `>= 60px` safe margins for text/UI.
- In MCP lane mode, optional extra helpers load via `pinepaper_set_toolkit` (`toolkit: "lane"`, `load: ["review", "pinepaper_capture_frames"]`).
