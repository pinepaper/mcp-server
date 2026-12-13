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
1. Optional: `pinepaper_set_toolkit` (`toolkit: "lane"`, `load: ["pinepaper_capture_frames"]`).
2. MACRO-FIRST: pick ONE primary domain macro (never stack full-screen macros), then layer 6-15 accents (solid/radial ground, 20% `blendMode:"screen"` glow, `shadow`, `add_filter` explicit `filterType` `bloom`<=0.25/`vignette` never `blur`, `apply_mask`, `fontWeight:"800"`). Reveal lead `0.25s`, `easeOut` in, alive at `3.6s`. Zero unrequested titles on scenery.
3. Render: `pinepaper-mcp render scene.batch.json -f mp4 --fps 30 --duration 4 -o output.mp4 --sheet sheet.png`; inspect `sheet.png`.

## Macro Templates
```json
{"operations":[{"type":"set_canvas_size","width":1280,"height":720},{"type":"set_background","backgroundColor":"linear(180deg,#0b132b,#1c2541)"},
{"type":"kpi_card","position":[60,120],"params":{"label":"K","value":99,"viz":{"type":"ring","percent":99}}},
{"type":"chart","position":[60,330],"params":{"xLabels":["0","9"],"series":[{"values":[4,9]}]}},
{"type":"flow_diagram","params":{"nodes":[{"label":"A"},{"label":"B"}]}},
{"type":"ui_transition","params":{"fromCard":{"title":"A"},"toCard":{"title":"B","badge":"OK"}}},
{"type":"sequence_diagram","params":{"actors":[{"id":"a","label":"A"},{"id":"b","label":"B"}],"messages":[{"from":"a","to":"b","label":"REQ"}]}},
{"type":"spotlight_card","params":{"badge":"NEW","title":"T","callout":"GO","steps":[{"title":"A"}]}},
{"type":"icon_morph","params":{"stages":["cloud","spinner","shield_check"]}},
{"type":"geo_map","params":{"region":"world","hubs":[{"id":"A","lon":-74,"lat":41}],"routes":[]}},
{"type":"character_rig","params":{"preset":"owl","style":"clockwork"}},
{"type":"gear_mechanism","params":{"planets":3,"title":"G"}},
{"type":"mechanism_3d","preset":"open_differential","theme":"blueprint_cyan"},
{"type":"lower_third","params":{"title":"NAME","subtitle":"ROLE"}},
{"type":"wordmark","position":[104,240],"params":{"text":"VERO","layout":"editorial","tagline":"C"}}]}
```
