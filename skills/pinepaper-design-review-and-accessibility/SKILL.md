---
name: pinepaper-design-review-and-accessibility
description: "WCAG contrast/photosensitivity verification, scene linting, and before/after diffing."
compatibility: "PinePaper MCP >=1.7.0"
metadata:
  version: "1.0.0"
  author: "PinePaper Studio"
  license: "MIT"
---

# PinePaper Design Review & Accessibility

## When to use
- Auditing and upgrading draft scenes for contrast, visual hierarchy, craft lighting/depth, and safe-zone compliance.

## Studio Audit Workflow
1. Load review tools via `pinepaper_set_toolkit` (`toolkit: "lane"`, `load: ["pinepaper_accessibility_check", "pinepaper_lint_scene", "pinepaper_modify_item", "review", "history", "pinepaper_capture_frames"]`).
2. Look at the scene first with `pinepaper_capture_frames`: one clear focus, sizes that differ, even margins. Mend what is off with `pinepaper_modify_item`.
3. Run `pinepaper_accessibility_check` (WCAG contrast `>= 4.5:1` / flash threshold) and `pinepaper_lint_scene` (clipping & overlaps).
4. Fix any flagged spacing/contrast issues, animate the showcase reveal cleanly, and confirm zero regressions across frames via `pinepaper_capture_frames`.
