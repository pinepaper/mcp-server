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
1. `compose_graph` (`editorial_light`/`minimal` `#faf7f2` vs `editorial_dark`/`technical`/`ambient`, `margin:48`, `gap:24`) or macros (`geo_map`,`compare_slide`,`lower_third`,`spotlight_card`,`hardware_panel`,`silk_waves`,`parametric_plot`,`icon_morph`,`ridge_layer`,`kpi_card`,`chart`). Sustain `2-4s`.
2. Anim: `{"type":"keyframe_animate","itemId":"$0","keyframes":[{"time":0,"properties":{"opacity":0,"scale":0.88}},{"time":0.5,"properties":{"opacity":1,"scale":1}}]}` (`scale>=0.01`).
3. Media (`--allow-local-files`): `import_image` (PNG/JPG/GIF+`mask`), `import_svg`, `import_video` (`fit`,`clipInPoint`/`clipOutPoint`).
4. Render ONE `pinepaper-mcp render scene.batch.json -f mp4 --fps 30 --duration 4 -o out.mp4 --sheet sheet.png --json` (draft `--sheet-only`). Stop if `overlapCount:0` & clean (max 1 re-encode).

## Patterns
```json
{"operations":[{"type":"set_canvas_size","width":1280,"height":720},
{"type":"compose_graph","register":"editorial_light","margin":48,"gap":24,"components":[{"name":"h","componentType":"header","slot":"header","title":"Velocity"},{"name":"k","componentType":"kpi_tile","slot":"left","label":"P99","value":14.2,"unit":"ms"},{"name":"p","componentType":"series_plot","slot":"right","title":"RPS","xLabels":["09","12"],"series":[{"name":"RPS","values":[18,68],"endpointBadge":true}]}]},
{"type":"compare_slide","layout":"editorial_table","theme":"light_ivory","params":{"title":"VS","columns":[{"title":"A","bullets":["x"]},{"title":"B","bullets":["y"]}],"callout":"+3x"}},
{"type":"hardware_panel","params":{"title":"SEQ","knobs":6,"pads":64,"callouts":["VCO","FLT"]}},
{"type":"geo_map","region":"pacific","projection":"equirectangular","style":"editorial","params":{"title":"ROUTES"}},
{"type":"parametric_plot","params":{"preset":"lissajous","freqX":3,"freqY":2,"coupled":{"type":"spring_mass"}}},
{"type":"silk_waves","variant":"hairline_filaments","params":{"strands":6,"ripples":4,"bokeh":8}},
{"type":"icon_morph","params":{"stages":["cloud","spinner","shield_check"]}},
{"type":"mechanism_3d","preset":"open_differential","theme":"blueprint_cyan"}]}
```
