---
name: pinepaper-storyboarding-and-multi-scene
description: "Cohesive multi-shot narratives via automated story distillation, scene cuts, camera transitions, and animated per-shot beats."
compatibility: "PinePaper MCP >=1.7.0"
metadata:
  version: "1.0.0"
  author: "PinePaper Studio"
  license: "MIT"
---

# PinePaper Storyboarding & Multi-Scene

## When to use
- Narrative explainer videos, multi-chapter trailers, scene cuts with distinct transitions, and reusable template sequences.

## Studio Workflow & Motion Guarantee
1. Load story/scene tools via `pinepaper_set_toolkit` (`toolkit: "lane"`, `load: ["pinepaper_story", "scene", "pinepaper_camera_director", "pinepaper_capture_frames"]`).
2. Generate multi-beat sequences cleanly via `pinepaper_story` (`nav: "scenes"`, `action: "from_text"`) OR create contrasting shots with `pinepaper_create_scene` + `pinepaper_manage_scenes`.
3. Ensure every individual scene has internal keyframe/stagger/camera motion in addition to inter-scene cuts (fade/wipe/slide) so playback is lively across all timestamps.
4. Sequence shots cleanly via `pinepaper_scene_playback` and inspect across multiple timestamps (`t = 0.3s`, `1.5s`, `2.7s`) with `pinepaper_capture_frames` to confirm clear scene transitions (`allIdentical === false`).
