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
2. Start with the message: a header that says the finding, and the chart or diagram that shows it. A plain background; a grid only if the reader measures against it.
3. Use `pinepaper_create_chart` (with palette, axis labels, and staggered bar/line growth) or `pinepaper_import_mermaid` -> `pinepaper_auto_layout`.
4. Prevent label collision: keep node spacing `>= 48px`, font `>= 18px`, and color-code categories consistently.
5. Run `pinepaper_capture_frames` across entrance (`0.4s`) and full reveal (`2.0s`) before exporting animated SVG or MP4.
6. When building technical explainers or exploded diagrams in `pinepaper_draw`, use `callout()` for elbow-leader labels and `camera()` for smooth 2.5D push, pan, and orbit projection.
