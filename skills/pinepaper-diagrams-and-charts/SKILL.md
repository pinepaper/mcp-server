---
name: pinepaper-diagrams-and-charts
description: "Structured flowcharts, Mermaid imports, auto-layout graphs, and animated data charts with slim tool loading."
compatibility: "PinePaper MCP >=1.7.0"
metadata:
  version: "1.0.0"
  author: "PinePaper Studio"
  license: "MIT"
---

# PinePaper Diagrams and Charts

## When to use
- Architecture diagrams, flowcharts, entity pipelines, and animated bar/line/pie telemetry.

## Workflow
1. Load diagram and chart groups via `pinepaper_set_toolkit` (`load: ["diagram", "dataviz", "pinepaper_export_svg"]`).
2. Import Mermaid definitions with `pinepaper_import_mermaid` or build nodes via `pinepaper_create_diagram_shape` and `pinepaper_connect_ports`.
3. Arrange hierarchy cleanly using `pinepaper_auto_layout`.
4. Add data plots via `pinepaper_create_chart` for metrics and time-series graphics.
5. Render vector SVG via `pinepaper_export_svg` or animated explainer MP4 via `pinepaper_agent_export`.
