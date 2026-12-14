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
0. Opt: `pinepaper_set_toolkit` (`toolkit:"lane"`, `load: ["pinepaper_capture_frames"]`). `pinepaper-mcp render` is on PATH (never `ls bin`, `cat bin/*`, or grep packages).
1. Layer craft: `set_background` `linear(180deg,#0b132b,#1c2541)`/`radial(...)` gradients, `"shadow":{"color":"rgba(0,0,0,0.45)","blur":22,"offset":[0,10]}`, `blendMode:"screen"`, `group` (`itemIds`,`pivot`), `relation` `time_expression` (`y`,`rotation`,`scale`,`opacity` sustained to `t=duration`), `add_filter` (`bloom`<=0.25/`vignette`), and `compose_graph` or macros (`reels_captions`,`gallery_frame`,`geo_map`,`compare_slide`,`lower_third`,`spotlight_card`,`hardware_panel`,`silk_waves`,`parametric_plot`,`icon_morph`,`ridge_layer`,`mechanism_3d`,`character_rig`). Hard-cut stories (`duration:0`), Ken Burns `1.0->1.15` to `t=duration`, `>=80px` vertical safe zones.
2. Media (`--allow-local-files`; each `create`,`group`,`import_*`,`media:upload_video` claims next `$N`): `import_image` (`url`,`position`,`maxWidth`,`mask:"circle|rounded|hexagon|star"`,`imageStart`), `import_svg` (`url|svgString`,`position`,`scale|maxWidth`), `import_video` (`url`,`fit:"contain|cover"`,`clipInPoint`,`clipOutPoint`), `media` (`set_clip|speed_ramp|apply_track_matte`,`segments:[{duration,speed}]`).
3. Generate `scene.batch.json` via concise Python loops, draft with `--sheet-only`, then run ONE `pinepaper-mcp render scene.batch.json -f mp4 --fps 30 --duration 5 -o output.mp4 --sheet sheet.png --allow-local-files`.

## Craft Snippets
```json
{"operations":[{"type":"set_canvas_size","width":1280,"height":720},
{"type":"set_background","backgroundColor":"linear(180deg,#0b132b,#1c2541)"},
{"type":"create","itemType":"rectangle","position":[640,360],"properties":{"width":420,"height":200,"cornerRadius":18,"fillColor":"linear(135deg,#1e293b,#0f172a)","shadow":{"color":"rgba(0,0,0,0.45)","blur":22,"offset":[0,10]},"name":"card"}},
{"type":"group","itemIds":["$0"],"pivot":[640,360]},
{"type":"relation","sourceId":"card","relationType":"time_expression","relationOptions":{"property":"y","expression":"360+sin(t*2.1)*6"}}]}
```
