---
name: pinepaper-design-review-and-accessibility
description: "Automated design ontology audits, contrast/accessibility validation, scene linting, visual diffs, and review comments."
compatibility: "PinePaper MCP >=1.7.0"
metadata:
  version: "1.0.0"
  author: "PinePaper Studio"
  license: "MIT"
---

# PinePaper Design Review & Accessibility

## When to use
- Auditing hierarchy/contrast before final render, inspecting diffs between edits, and pinning anchored feedback.

## Workflow
1. Load audit and review tools via `pinepaper_set_toolkit` (`load: ["ontology", "review", "history"]`).
2. Run `pinepaper_analyze_design`, `pinepaper_validate_design`, and `pinepaper_accessibility_check` on the active stage.
3. Check overlap and clipping bounds with `pinepaper_lint_scene` and compare revisions via `pinepaper_scene_diff`.
4. Record anchored review notes or lineage using `pinepaper_comment` and `pinepaper_provenance`.
