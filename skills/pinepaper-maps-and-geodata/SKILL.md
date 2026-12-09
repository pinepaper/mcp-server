---
name: pinepaper-maps-and-geodata
description: "Cartographic storytelling with regional choropleths, orthographic 3D spinning globes, ocean shading, flight arcs, and editorial title badges."
compatibility: "PinePaper MCP >=1.7.0"
metadata:
  version: "1.0.0"
  author: "PinePaper Studio"
  license: "MIT"
---

# PinePaper Maps and Geodata

## When to use
- Global expansion visuals, regional choropleths, route/flight animations, and spinning 3D globe hero loops.

## Studio Workflow & Art Direction
1. Load geo tools via `pinepaper_set_toolkit` (`toolkit: "lane"`, `load: ["map", "pinepaper_capture_frames"]`).
2. Load base geometry via `pinepaper_map` (`action: "load"`, `mapId: "world"`, `projection: "orthographic" | "naturalEarth"`).
3. For 3D hero reels, enable `pinepaper_globe` (with ocean sphere) and trigger `spin` or `world_tour` across key coordinates/regions.
4. Highlight focus countries via `pinepaper_map_regions` in an intentional accent hue against muted landmass neutrals.
5. Frame with an anchored corner legend/title badge (`>= 60px` margin, zero overlap over active routes) and verify motion via `pinepaper_capture_frames`.
