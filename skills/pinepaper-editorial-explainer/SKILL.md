---
name: pinepaper-editorial-explainer
description: "Agency-grade two-polarity (obsidian dark / warm paper light) Swiss two-column motion-graphics explainers with tactile 2.5D props, disciplined accent color, and safe-zone captions."
compatibility: "PinePaper MCP >=1.7.0"
metadata:
  version: "1.0.0"
  author: "PinePaper Studio"
  license: "MIT"
---

# PinePaper Editorial Explainer

## When to use
- Financial, legal, policy, product, or technical explainers where clarity, pacing, and studio polish matter.
- Replacing flat clipart rectangles with cohesive tactile props on alternating dark and paper beats.

## Studio Workflow & Art Direction
1. Load editorial tools via `pinepaper_set_toolkit` (`toolkit: "lane"`, `load: ["pinepaper_styled_scene", "pinepaper_camera_animate", "pinepaper_lint_scene", "pinepaper_capture_frames", "pinepaper_agent_export"]`).
2. Alternate two-polarity backdrops between beats: Obsidian Dark (`#0d0f12` radial spotlight + subtle polar radar rings) and Warm Paper Light (`#f3f1ea` subtle topographic contours) with one disciplined accent color (e.g. `#ff5a1f`).
3. Lock copy onto a Swiss two-column grid: left column holds a tracked mono kicker (`/// STEP 01`), tight-tracked bold headline with one accent phrase, and source footer; right column stages a single tactile hero prop (`propReceipt`, `propGlobe`, `propIdCard`, `propFlipCalendar`, `propChecklistSheet`, or `propWalletTransfer`) with `>= 45%` breathing room.
4. Keep narration captions centered inside the lower safe zone (`y ~ 90%`) and animate beats smoothly via `pinepaper_camera_animate`.
5. Validate spacing with `pinepaper_lint_scene`, inspect multi-timestamp frames via `pinepaper_capture_frames` (`allIdentical === false`), confirm non-flat surface tooth (`grain >= 0.4`), and export via `pinepaper_agent_export`.
