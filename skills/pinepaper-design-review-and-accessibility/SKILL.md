---
name: pinepaper-design-review-and-accessibility
description: "Automated design-graph craft audit, Craft enrichment, WCAG contrast/photosensitivity verification, scene linting, and before/after diffing."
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
1. Load review tools via `pinepaper_set_toolkit` (`toolkit: "lane"`, `load: ["pinepaper_pro_studio", "pinepaper_accessibility_check", "pinepaper_lint_scene", "review", "history", "pinepaper_capture_frames"]`).
2. Score the scene first with `pinepaper_pro_studio` (`action: "audit_craft"`), then auto-apply hierarchy/depth improvements with `enrich_craft` when needed.
3. Run `pinepaper_accessibility_check` (WCAG contrast `>= 4.5:1` / flash threshold) and `pinepaper_lint_scene` (clipping & overlaps).
4. Fix any flagged spacing/contrast issues, animate the showcase reveal cleanly, and confirm zero regressions across frames via `pinepaper_capture_frames`.
