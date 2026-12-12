---
name: pinepaper-diagrams-and-charts
description: "Executive diagrams & animated data storytelling: Mermaid architecture graphs, auto-layout connectors, interactive charts, and SVG/MP4 delivery."
compatibility: "PinePaper MCP >=1.7.0"
metadata:
  version: "1.0.0"
  author: "PinePaper Studio"
  license: "MIT"
---

# PinePaper Diagrams and Charts

## When to use
- System architecture diagrams, Mermaid flowcharts, animated bar/line/radar comparisons, and executive KPI panels.

## Studio Workflow & Art Direction
1. Load diagram/chart tools via `pinepaper_set_toolkit` (`toolkit: "lane"`, `load: ["diagram", "pinepaper_create_chart", "pinepaper_execute_generator", "pinepaper_stagger", "pinepaper_export_svg", "pinepaper_capture_frames"]`).
2. Lay down a crisp dark/light grid backdrop (`pinepaper_execute_generator` `drawGrid`) plus clear header + takeaway callout badge.
3. For native stage pipelines, use the `flow_diagram` batch macro (`nodes:[{label,sub?,color?}]`, auto arrowheads + pulse); otherwise use `pinepaper_create_chart` or `pinepaper_import_mermaid` -> `pinepaper_auto_layout`.
4. Prevent label collision: keep node spacing `>= 48px`, font `>= 18px`, and color-code categories consistently; for "global" or geo-network telemetry dashboards, consider a `2/3` animated hero curve + `1/3` rotating dotted globe (`itemType: "field"`) bento split.
5. Run `pinepaper_capture_frames` across entrance (`0.4s`) and full reveal (`2.0s`) before exporting animated SVG or MP4.
