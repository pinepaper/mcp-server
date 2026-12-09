---
name: pinepaper-hand-drawn-and-morph-explainers
description: "Tactile editorial explainers blending Pro Studio cursive handwriting, organic sketch strokes, and fluid camera-tracked shape morph sequences."
compatibility: "PinePaper MCP >=1.7.0"
metadata:
  version: "1.0.0"
  author: "PinePaper Studio"
  license: "MIT"
---

# PinePaper Hand-Drawn & Morph Explainers

## When to use
- Pen-on-paper handwritten titles, organic sketch callouts, smooth geometric transformation explainers, and construction sequences.

## Studio Workflow & Art Direction
1. Load ink/morph tools via `pinepaper_set_toolkit` (`toolkit: "lane"`, `load: ["pinepaper_pro_studio", "pinepaper_hand_drawn", "pinepaper_morph_sequence", "pinepaper_construction_sequence", "pinepaper_capture_frames"]`).
2. Set a warm tactile paper backdrop (`#f6efe2` cream or `#111827` dark chalkboard) with an intentional color pair (e.g. `#1e3a8a` cobalt ink + `#c2410c` terracotta accent).
3. Combine `pinepaper_pro_studio` (`action: "handwriting"`) or `pinepaper_hand_drawn` (`roughness`, `bowing`) with fluid `pinepaper_morph_sequence` (`camera: true`) transitions.
4. Keep generous whitespace (`>= 25%` breathing room) and verify mid-stroke/mid-morph frames via `pinepaper_capture_frames`.
