---
name: pinepaper-storyboarding-and-multi-scene
description: "Multi-scene sequencing, pre-compositions, camera director tours, parameterized templates, and batch rendering."
compatibility: "PinePaper MCP >=1.7.0"
metadata:
  version: "1.0.0"
  author: "PinePaper Studio"
  license: "MIT"
---

# PinePaper Storyboarding & Multi-Scene

## When to use
- Multi-shot product explainers, reusable precomps, camera pans/cuts, and parameterized batch campaigns.

## Workflow
1. Load scene and camera tools via `pinepaper_set_toolkit` (`load: ["scene", "camera", "precomp", "template"]`).
2. Create and organize shots via `pinepaper_create_scene`, `pinepaper_manage_scenes`, and `pinepaper_sequence`.
3. Encapsulate reusable modules with `pinepaper_precomp` and choreograph shots using `pinepaper_camera_director`.
4. Instantiate variants via `pinepaper_apply_template` and render campaigns with `pinepaper_render_batch` or `pinepaper_agent_export`.
