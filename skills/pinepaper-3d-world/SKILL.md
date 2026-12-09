---
name: pinepaper-3d-world
description: "Real 3D terrain worlds, atmospheric sky domes, PBR lighting, camera flythroughs, and crisp 2D HUD telemetry overlays in PinePaper World3D."
compatibility: "PinePaper MCP >=1.7.0 (WebGL browser runtime required)"
metadata:
  version: "1.0.0"
  author: "PinePaper Studio"
  license: "MIT"
---

# PinePaper 3D World

## When to use
- Terrain flyovers (`snowMountain`, `forest`, `jungle`), architectural showcases, PBR meshes, and GLB/BVH exports.

## Studio Workflow & Art Direction
1. Load 3D tools via `pinepaper_set_toolkit` (`toolkit: "lane"`, `load: ["pinepaper_world3d", "pinepaper_interchange", "pinepaper_camera_director", "pinepaper_capture_frames"]`).
2. Initialize a cohesive biome first with `pinepaper_world3d` (`action: "create"`, `spec: "snowMountain" | "forest" | "jungle"`, optional `character: true`) so sky, fog, shadows, and terrain compose together.
3. Add architectural hero geometry (`extrude_path`, `cube_field`, `add_light`) and set PBR look via `set_env_map` + `set_post_fx`.
4. Animate a deliberate orbit/dolly path (`set_camera`, `dolly_camera`, `pan_camera`, or `pinepaper_camera_director`).
5. Layer a clean translucent vector title card (`>= 60px` margin) over the WebGL world and confirm `allIdentical === false` with `pinepaper_capture_frames`.
