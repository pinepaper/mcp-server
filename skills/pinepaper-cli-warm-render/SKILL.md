---
name: pinepaper-cli-warm-render
description: "CLI batch rendering (--warm daemon, craft primitives, compose_graph/macros, single-pass MP4 + sheet)."
compatibility: "PinePaper MCP >=1.7.0"
metadata:
  version: "1.0.0"
  author: "PinePaper Studio"
  license: "MIT"
---

# PinePaper CLI Warm Render

## Workflow & Craft
0. Opt: `pinepaper_set_toolkit` (`toolkit:"lane"`, `load: ["pinepaper_capture_frames"]`). Skip `--help`/`ls bin`/`probe.batch.json`. Inspect assets: `pinepaper-mcp inspect <files> --json` (never `Read` PNG/SVG or PIL/ffmpeg probe).
1. Craft: `set_background` `linear`/`radial`, `shadow:{"color":"rgba(0,0,0,0.45)","blur":22,"offset":[0,10]}`, `blendMode:"screen"`, `group` (`itemIds`,`pivot`), `time_expression` (`PI/pi,TAU/tau,sin/cos/atan2/noise`), `add_filter` (`bloom`<=0.25/`vignette`), `compose_graph`/macros (`reels_captions`,`gallery_frame`,`geo_map`,`compare_slide`,`lower_third`,`spotlight_card`,`hardware_panel`,`silk_waves`,`parametric_plot`,`icon_morph`,`ridge_layer`,`mechanism_3d`,`character_rig`). Use Bezier `C`/`Q` or `segments+smooth:true`; join limbs/cables via `group+pivot`; beams: `shader:"light_cone"` (no triangles); reveal: `apply_mask` `"iris"` `{originX,originY}`. Hard-cuts (`duration:0`), Ken Burns `1->1.15`, `>=80px` 9:16 safe zones.
2. Media (`--allow-local-files`; `create`/`group`/`import_*` claim `$N`): `import_image` (native GIF/WebP/APNG; full-color unless tint asked; `url,position,maxWidth,mask,imageStart,name`), `import_svg` (`url|svgString,position,scale|maxWidth,name`), `import_video` (`url,fit:"contain|cover",clipInPoint,clipOutPoint,name`), `media` (`set_clip|speed_ramp|apply_track_matte`).
3. 2-pass: `gen.py` -> `scene.batch.json`, `pinepaper-mcp render scene.batch.json --sheet sheet.png --sheet-only --duration 5 --allow-local-files --warm`, `Read` sheet.png once, polish, ONE `pinepaper-mcp render scene.batch.json -f mp4 --fps 30 --duration 5 -o output.mp4 --sheet sheet.png --allow-local-files --warm`.

## Craft Snippet
```json
{"operations":[{"type":"set_canvas_size","width":1280,"height":720},{"type":"set_background","backgroundColor":"linear(180deg,#0b132b,#1c2541)"},
{"type":"create","itemType":"rectangle","position":[640,360],"properties":{"width":420,"height":200,"cornerRadius":18,"fillColor":"linear(135deg,#1e293b,#0f172a)","shadow":{"color":"rgba(0,0,0,0.45)","blur":22,"offset":[0,10]},"name":"card"}},
{"type":"group","itemIds":["$0"],"pivot":[640,360]},{"type":"relation","sourceId":"card","relationType":"time_expression","relationOptions":{"property":"y","expression":"360+sin(t*2.1)*6"}}]}
```
