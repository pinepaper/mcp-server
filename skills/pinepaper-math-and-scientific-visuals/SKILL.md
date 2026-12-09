---
name: pinepaper-math-and-scientific-visuals
description: "LaTeX/mathematical equations, parametric curves, animated data charts, and pro-studio science panels."
compatibility: "PinePaper MCP >=1.7.0"
metadata:
  version: "1.0.0"
  author: "PinePaper Studio"
  license: "MIT"
---

# PinePaper Math & Scientific Visuals

## When to use
- STEM explainers, parametric plots, PDE/kinematics visualizations, and animated bar/line/scatter telemetry.

## Workflow
1. Load scientific visualization tools via `pinepaper_set_toolkit` (`load: ["dataviz", "pinepaper_equation"]`).
2. Render typeset formulas with `pinepaper_equation` and parametric curves via `pinepaper_equation_path`.
3. Add animated charts using `pinepaper_create_chart` or specialized pro panels via `pinepaper_pro_studio`.
4. Export clean high-DPI graphics or video with `pinepaper_agent_export`.
