---
name: pinepaper-edm-stage
description: "Music-reactive EDM stage visuals: beat-grid cutting, audio stems, WebGL lighting shaders, and synchronized particle bursts."
compatibility: "PinePaper MCP >=1.7.0 (browser execution required for audio/WebGL)"
metadata:
  version: "1.0.0"
  author: "PinePaper Studio"
  license: "MIT"
---

# PinePaper EDM Stage

## When to use
- Building concert visuals, DJ loops, lyric stages, and beat-locked motion graphics.

## Workflow
1. Load stage tools via `pinepaper_set_toolkit` (`load: ["pinepaper_beat_cuts", "pinepaper_sound", "pinepaper_execute_generator", "pinepaper_keyframe_animate", "pinepaper_capture_frames"]`).
2. Start the canvas with `pinepaper_agent_start_job` (`canvasPreset: "youtube"`).
3. Analyze or synthesize rhythm with `pinepaper_beat_cuts` or `pinepaper_sound`.
4. Build layered lighting via `pinepaper_execute_generator` (e.g. `drawBokeh`, `drawWaves`, `drawGradientMesh`) and glow filters.
5. Schedule drop impacts and strobe bursts using `pinepaper_keyframe_animate` aligned to beat timestamps.
6. Validate audio + frame sync with `pinepaper_capture_frames` and export `mp4` via `pinepaper_agent_export`.
