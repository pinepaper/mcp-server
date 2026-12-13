---
name: pinepaper-cli-warm-render
description: "High-throughput CLI batch rendering (--warm Chrome daemon, 10-bit HEVC, single-call macros & contact sheets)."
compatibility: "PinePaper MCP >=1.7.0"
metadata:
  version: "1.0.0"
  author: "PinePaper Studio"
  license: "MIT"
---

# PinePaper CLI Warm Render

## Workflow & Batch Format
1. `pinepaper_set_toolkit` (`toolkit:"lane"`, `load:["pinepaper_capture_frames"]`) optional.
2. MACRO-FIRST: pick ONE domain macro + 6-15 accents (glow, `shadow`, `bloom`<=0.25/`vignette`, `fontWeight:"800"`). Alive motion `1.5s-3.8s`.
3. `pinepaper-mcp render scene.batch.json -f mp4 --fps 30 --duration 4 -o output.mp4 --sheet sheet.png`.

## Templates
```json
{"operations":[{"type":"set_canvas_size","width":1280,"height":720},{"type":"set_background","backgroundColor":"linear(180deg,#0b132b,#1c2541)"},
{"type":"kpi_card","position":[60,120],"params":{"label":"K","value":99,"viz":{"type":"ring","percent":99}}},
{"type":"chart","position":[60,330],"params":{"xLabels":["0","9"],"series":[{"values":[4,9]}]}},
{"type":"compare_slide","params":{"title":"VS","columns":[{"title":"BEFORE","bullets":["Manual"]},{"title":"AFTER","bullets":["Live"]}],"callout":"+19%"}},
{"type":"hardware_panel","params":{"title":"SEQ","finish":"slate","knobs":6,"pads":{"rows":4,"cols":16}}},
{"type":"step_cards","params":{"title":"FLOW","steps":[{"title":"1"},{"title":"2"}]}},
{"type":"parametric_plot","params":{"preset":"damped_oscillator"}},
{"type":"hud_meter","params":{"headline":"LVL 42","badge":"x12"}},
{"type":"flow_diagram","params":{"nodes":[{"label":"A"},{"label":"B"}]}},
{"type":"ui_transition","params":{"fromCard":{"title":"A"},"toCard":{"title":"B"}}},
{"type":"sequence_diagram","params":{"actors":[{"id":"a","label":"A"},{"id":"b","label":"B"}],"messages":[{"from":"a","to":"b","label":"REQ"}]}},
{"type":"spotlight_card","params":{"title":"T","callout":"GO","steps":[{"title":"A"}]}},
{"type":"quote_card","params":{"title":"FLOW","attribution":"2026"}},
{"type":"icon_morph","params":{"stages":["cloud","check"]}},
{"type":"geo_map","params":{"region":"pacific","hubs":[{"id":"TYO","lon":139.7,"lat":35.7},{"id":"LAX","lon":-118.2,"lat":34.1}],"routes":[{"from":"TYO","to":"LAX"}]}},
{"type":"character_rig","params":{"preset":"owl","style":"clockwork"}},
{"type":"gear_mechanism","params":{"planets":3}},
{"type":"mechanism_3d","preset":"open_differential","theme":"blueprint_cyan"},
{"type":"lower_third","params":{"title":"NAME","subtitle":"ROLE"}},
{"type":"wordmark","position":[104,240],"params":{"text":"VERO","layout":"editorial"}}]}
```
