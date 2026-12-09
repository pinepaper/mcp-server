---
name: pinepaper-hand-drawn-and-morph-explainers
description: "Sketch-style hand-drawn lines, stick pen figures, shape morph sequences, construction reveals, and asset imports."
compatibility: "PinePaper MCP >=1.7.0"
metadata:
  version: "1.0.0"
  author: "PinePaper Studio"
  license: "MIT"
---

# PinePaper Hand-Drawn & Morph Explainers

## When to use
- Whiteboard explainers, sketch-animated diagrams, seamless shape morphing, and icon-illustrated stories.

## Workflow
1. Load sketch and morph tools via `pinepaper_set_toolkit` (`load: ["pinepaper_hand_drawn", "pinepaper_pen_figure", "pinepaper_morph_sequence", "pinepaper_construction_sequence", "assets"]`).
2. Fetch vector icons/assets via `pinepaper_search_assets` and `pinepaper_import_asset`.
3. Draw organic strokes with `pinepaper_hand_drawn` or `pinepaper_pen_figure`.
4. Build step-by-step reveals via `pinepaper_construction_sequence` and smooth transitions using `pinepaper_morph_sequence`.
5. Export crisp explainer video via `pinepaper_agent_export`.
