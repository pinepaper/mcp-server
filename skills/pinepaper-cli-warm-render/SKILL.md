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
1. Opt: `pinepaper_set_toolkit` (`toolkit:"lane"`, `load: ["pinepaper_capture_frames"]`).
2. Use `compose_graph` (`register`: `editorial_light`/`minimal` `#faf7f2` vs `editorial_dark`/`technical`/`ambient`, `margin:48`, `gap:24`, 3-6 `components`: `header`,`kpi_tile`,`series_plot`,`table_grid`,`pad_matrix`,`knob_bank`,`geo_stage`,`silk_field`) or macros (`geo_map`,`compare_slide`,`hardware_panel`,`silk_waves`,`kpi_card`,`chart`). Pair container+text entrances; sustain Phase-2 motion `2.0-4.0s` (`time_expression` `property`: `x|y|rotation|opacity|scale`).
3. SINGLE-PASS RENDER: Run ONE `pinepaper-mcp render scene.batch.json -f mp4 --fps 30 --duration 4 -o output.mp4 --sheet sheet.png --json` directly (returns `diagnostics`: `overlapCount`, `clippedIds`, `heroMotionPct`, `frozenAfterSec`).
4. Inspect `sheet.png` + `diagnostics` once; re-render ONLY if `overlapCount > 0` or a visible defect exists.

## Patterns
```json
{"operations":[{"type":"set_canvas_size","width":1280,"height":720},
{"type":"compose_graph","register":"editorial_light","margin":48,"gap":24,"components":[{"name":"h","componentType":"header","slot":"header","title":"Velocity"},{"name":"k","componentType":"kpi_tile","slot":"left","label":"P99","value":14.2,"unit":"ms"},{"name":"p","componentType":"series_plot","slot":"right","title":"RPS","xLabels":["09","12"],"series":[{"name":"RPS","values":[18,68],"endpointBadge":true}]}]},
{"type":"compare_slide","layout":"editorial_table","theme":"light_ivory","params":{"title":"VS","columns":[{"title":"A","bullets":["x"]},{"title":"B","bullets":["y"]}],"callout":"+3x"}},
{"type":"hardware_panel","params":{"title":"SEQ","knobs":6,"pads":64,"callouts":["VCO","FLT"]}},
{"type":"geo_map","region":"pacific","projection":"equirectangular","style":"editorial","params":{"title":"ROUTES"}},
{"type":"silk_waves","variant":"hairline_filaments","params":{"strands":6,"ripples":4,"bokeh":8}},
{"type":"kpi_card","position":[60,120],"params":{"label":"K","value":99,"viz":{"type":"ring","percent":99}}},
{"type":"mechanism_3d","preset":"open_differential","theme":"blueprint_cyan"}]}
```
