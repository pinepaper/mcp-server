---
name: pinepaper-brand-and-ui-design
description: "Brand-locked product showcases and UI mockups combining Brand Kits, UI Kit widgets, and typographic polish."
compatibility: "PinePaper MCP >=1.7.0"
metadata:
  version: "1.0.0"
  author: "PinePaper Studio"
  license: "MIT"
---

# PinePaper Brand and UI Design

## When to use
- SaaS UI product reveals, brand system lockups, design-token showcase cards, and interactive multi-component screens.

## Studio Workflow & Art Direction
1. Load brand/UI tools via `pinepaper_set_toolkit` (`toolkit: "lane"`, `load: ["pinepaper_brand_kit", "pinepaper_ui_kit", "pinepaper_accessibility_check", "pinepaper_compose", "pinepaper_stagger", "pinepaper_capture_frames"]`).
2. Establish palette, typography, and radii FIRST via `pinepaper_brand_kit` (`action: "set"` or `"apply"`).
3. Assemble authentic product surfaces with `pinepaper_ui_kit` (`screen`, `card`, `stat`, `nav`, `button`) on a balanced 12-col grid.
4. Look at the page with `pinepaper_capture_frames` and check contrast with `pinepaper_accessibility_check`; tighten spacing, sizes and shadows by hand.
5. Animate card entrances with `pinepaper_stagger` and verify crisp legibility via `pinepaper_capture_frames`.
