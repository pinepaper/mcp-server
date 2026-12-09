---
name: pinepaper-3d-world
description: "3D scene authoring, camera director walkthroughs, procedural meshes, extrusions, and GLB/BVH export in PinePaper World3D."
compatibility: "PinePaper MCP >=1.7.0 (browser WebGL context required)"
metadata:
  version: "1.0.0"
  author: "PinePaper Studio"
  license: "MIT"
---

# PinePaper 3D World

## When to use
- Building 3D worlds, extruded vector logos, globe flyovers, or GLB asset pipelines.

## Workflow
1. Load 3D tools on demand via `pinepaper_set_toolkit` (`load: ["pinepaper_world3d", "pinepaper_interchange", "pinepaper_camera_director", "pinepaper_camera_animate"]`).
2. Initialize 3D scene objects with `pinepaper_world3d` (`action: "create"`), extrude 2D paths (`action: "extrude_path"`), or bring in a model (`action: "import_gltf"`).
3. Direct smooth multi-shot camera tours with `pinepaper_camera_director` or `pinepaper_camera_animate`.
4. Export walkthrough video via `pinepaper_agent_export` (`framing: "camera"`, `format: "mp4"`).
5. Export 3D interchange assets via `pinepaper_interchange` (`action: "export_glb"` or `action: "export_bvh"`).
