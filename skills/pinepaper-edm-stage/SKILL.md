---
name: pinepaper-edm-stage
description: "Music-reactive stage visuals combining procedural energy backdrops, synchronized WebGL emitters, beat-grid camera pulses, and high-contrast live typography."
compatibility: "PinePaper MCP >=1.7.0 (browser execution required for rendering)"
metadata:
  version: "1.0.0"
  author: "PinePaper Studio"
  license: "MIT"
---

# PinePaper EDM Stage

## When to use
- Festival stage backdrops, DJ lyric loops, visualizer reels, and beat-locked particle shows.

## Studio Workflow & Art Direction
1. Load tools via `pinepaper_set_toolkit` (`toolkit: "lane"`, `load: ["pinepaper_execute_generator", "pinepaper_emitter", "pinepaper_sound", "pinepaper_beat_cuts", "pinepaper_keyframe_animate", "pinepaper_capture_frames"]`).
2. Start with the subject: the performer, the name or the drop, drawn large. Add a stage behind it only if the piece needs one (`pinepaper_execute_generator`, dark and quiet).
3. Layer `pinepaper_emitter` (spark/ember/radial burst) behind bold stencil/display type (`contrast >= 7:1`) and keep margins `>= 60px`.
4. Drive rhythm with `pinepaper_sound` (synth sequences or BPM cues) + `pinepaper_beat_cuts` camera/scale hits.
5. Render smoothly at 30/60 FPS (`motionBlur: "auto"`), and verify beat motion across frames via `pinepaper_capture_frames`.
