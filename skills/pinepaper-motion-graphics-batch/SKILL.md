---
name: pinepaper-motion-graphics-batch
description: "Single-call motion graphics: kinetic cards, staggered entrances, glow/motion-blur passes, and deterministic MP4 verification."
compatibility: "PinePaper MCP >=1.7.0"
metadata:
  version: "1.0.0"
  author: "PinePaper Studio"
  license: "MIT"
---

# PinePaper Motion Graphics Batch

## When to use
- Social reels, kinetic typography, UI reveal cards, and multi-layer procedural motion scenes.

## Workflow
1. Load animation and effect tools via `pinepaper_set_toolkit` (`load: ["pinepaper_keyframe_animate", "pinepaper_stagger", "pinepaper_apply_effect", "pinepaper_capture_frames"]`).
2. Set dimensions with `pinepaper_agent_start_job` (`canvasPreset: "youtube"` or `"tiktok"`).
3. Author items, keyframes, relations, and staggers in a single `pinepaper_agent_batch_execute` call (use `pinepaper_stagger` or `pinepaper_keyframe_animate` for multi-beat motion).
4. Layer particle or glow accents via `pinepaper_apply_effect` without bloating per-item calls.
5. Export with `pinepaper_agent_export` (`format: "mp4"`, `motionBlur: "auto"` for high-speed travel, `encoder: "x265-10bit"` for smooth gradients).
