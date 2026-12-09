---
name: pinepaper-character-choreography
description: "Articulated stick-figure and layered character choreography using gaits, poses, expressions, props, and timed action sequences."
compatibility: "PinePaper MCP >=1.7.0"
metadata:
  version: "1.0.0"
  author: "PinePaper Studio"
  license: "MIT"
---

# PinePaper Character Choreography

## When to use
- Storyboarding articulated characters, walk/run cycles, facial expressions, and prop interactions.

## Workflow
1. Load character tools on demand via `pinepaper_set_toolkit` (`load: ["rigging"]`).
2. Create actors with `pinepaper_stick` (`action: "figure"`) or layered character rigs.
3. Apply gaits (`walk`, `run`, `sneak`), poses, expressions, and held props via `pinepaper_stick`.
4. Compose multi-beat blocking with `pinepaper_choreograph` or `pinepaper_keyframe_animate`.
5. Verify silhouette readability at key timestamps with `pinepaper_capture_frames`.
