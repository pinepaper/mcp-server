---
name: pinepaper-generative-craft-and-p5
description: "Procedural textile weaves, sashiko/knots, p5 sketches, WebGL shader graphs, and particle emitters."
compatibility: "PinePaper MCP >=1.7.0 (browser execution required for shaders/p5)"
metadata:
  version: "1.0.0"
  author: "PinePaper Studio"
  license: "MIT"
---

# PinePaper Generative Craft & p5

## When to use
- Tactile textile patterns, procedural shader backdrops, generative art, and GPU particle systems.

## Workflow
1. Load generative tools via `pinepaper_set_toolkit` (`load: ["generators", "p5", "pinepaper_shader_graph", "pinepaper_emitter"]`).
2. Render built-in procedural generators via `pinepaper_execute_generator` (e.g. `drawBokeh`, `drawWaves`).
3. Author interlaced geometry with `pinepaper_draw_weave`, `pinepaper_draw_knots`, `pinepaper_draw_sashiko`, and `pinepaper_draw_subdivision`.
4. Layer sketch logic using `pinepaper_p5_draw`, custom shaders with `pinepaper_shader_graph`, or particles via `pinepaper_emitter`.
5. Export smooth loops or MP4 masters with `pinepaper_agent_export`.
