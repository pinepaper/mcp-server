---
name: pinepaper-cli-warm-render
description: "CLI batch rendering (--warm daemon, compose_graph patterns, register rules, single-pass MP4 + contact sheet)."
compatibility: "PinePaper MCP >=1.7.0"
metadata:
  version: "1.0.0"
  author: "PinePaper Studio"
  license: "MIT"
---

# PinePaper CLI Warm Render

## Workflow & Registers
0. Opt: `pinepaper_set_toolkit` (`toolkit:"lane"`, `load: ["pinepaper_capture_frames"]`).
1. `compose_graph` (`editorial_light`/`minimal` `#faf7f2` vs `editorial_dark`/`technical`/`ambient`, `margin:48`, `gap:24`) or macros (`reels_captions`, `gallery_frame`, `geo_map`, `compare_slide`, `lower_third`, `spotlight_card`, `hardware_panel`, `silk_waves`, `parametric_plot`, `icon_morph`, `ridge_layer`, `mechanism_3d`, `kpi_card`, `chart`). Sustain motion to `t=duration`; `>=80px` safe margins.
2. Anim: `{"type":"keyframe_animate","itemId":"$0","keyframes":[{"time":0,"properties":{"opacity":0,"scale":0.88}},{"time":0.5,"properties":{"opacity":1,"scale":1}}]}` (`scale>=0.01`).
3. Media (`--allow-local-files`; each `create`,`group`,`import_*`,`media:upload_video` takes next `$N`): `import_image` (`url`,`position`,`maxWidth`,`mask:"circle|rounded|hexagon|star"`,`imageStart`), `import_svg` (`url|svgString`,`position`,`scale`), `import_video` (`url`,`fit:"contain|cover"`,`clipInPoint`,`clipOutPoint`), `media` (`set_clip|speed_ramp|apply_track_matte`,`segments:[{duration,speed}]`).
4. Render ONE `pinepaper-mcp render scene.batch.json -f mp4 --fps 30 --duration 5 -o out.mp4 --sheet sheet.png --json` (`--sheet-only` draft). Stop if clean.

## Patterns
```json
{"operations":[{"type":"set_canvas_size","width":1280,"height":720},
{"type":"compose_graph","register":"editorial_light","margin":48,"gap":24,"components":[{"name":"h","componentType":"header","slot":"header","title":"Velocity"},{"name":"k","componentType":"kpi_tile","slot":"left","label":"P99","value":14.2},{"name":"p","componentType":"series_plot","slot":"right","xLabels":["09","12"],"series":[{"name":"RPS","values":[18,68]}]}]},
{"type":"reels_captions","width":920,"params":{"pillText":"EP 42","waveformBars":14,"words":["SPEED","BEATS","ALL"],"progressSegments":3,"duration":5}},
{"type":"gallery_frame","width":600,"height":580,"params":{"imageUrl":"assets/art.jpg","svgUrl":"assets/emblem.svg","title":"Nocturne","kenBurns":true,"duration":5}},
{"type":"compare_slide","layout":"editorial_table","theme":"light_ivory","params":{"title":"VS","columns":[{"title":"A","bullets":["x"]},{"title":"B","bullets":["y"]}]}}]}
```
