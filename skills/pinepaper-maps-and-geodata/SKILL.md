---
name: pinepaper-maps-and-geodata
description: "Interactive 2D/3D maps, regional choropleths, animated flight/route paths, and globe flyovers."
compatibility: "PinePaper MCP >=1.7.0"
metadata:
  version: "1.0.0"
  author: "PinePaper Studio"
  license: "MIT"
---

# PinePaper Maps and Geodata

## When to use
- Geopolitical explainers, regional data maps, route arcs, and 3D Earth flyovers.

## Workflow
1. Load only map tools via `pinepaper_set_toolkit` (`load: ["map"]`).
2. Create base maps with `pinepaper_map` or 3D globes via `pinepaper_globe`.
3. Style countries/states with `pinepaper_map_regions` and bind metrics using `pinepaper_map_data`.
4. Animate camera pans, highlights, or route paths via `pinepaper_map_animation`.
5. Export high-clarity MP4 via `pinepaper_agent_export` (`format: "mp4"`, `quality: "high"`).
