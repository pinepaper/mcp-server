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
1. For batch route/hub scenes, use `geo_map` or `compose_graph` (`componentType: "geo_stage"`) directly inside `pinepaper_agent_batch_execute` (`style: "editorial" | "dark_atlas" | "light_atlas"`, `projection: "equirectangular" | "natural_earth" | "mercator" | "orthographic"`, regional defaults for `pacific`, `europe`, `north_america`, `asia`, `global`, `north_atlantic`). For imperative choropleth/3D globe control, load geo tools via `pinepaper_set_toolkit` (`toolkit: "lane"`, `load: ["map", "pinepaper_capture_frames"]`).
2. Load base geometry via `pinepaper_map` (`action: "load"`, `mapId: "world"`, `projection: "orthographic" | "naturalEarth" | "equirectangular"`).
3. For 3D hero reels, enable `pinepaper_globe` (with ocean sphere) and trigger `spin` or `world_tour` across key coordinates/regions.
4. Highlight focus countries via `pinepaper_map_regions` in an intentional accent hue against muted landmass neutrals.
5. Frame with an anchored corner legend/title badge (`>= 60px` margin, `>= 15px` hub labels, zero overlap over active routes) and verify via `sheet` / `pinepaper_capture_frames`.
