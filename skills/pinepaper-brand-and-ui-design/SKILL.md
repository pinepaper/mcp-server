---
name: pinepaper-brand-and-ui-design
description: "Brand-locked artboards, design tokens, reusable UI components, and variable typography systems."
compatibility: "PinePaper MCP >=1.7.0"
metadata:
  version: "1.0.0"
  author: "PinePaper Studio"
  license: "MIT"
---

# PinePaper Brand and UI Design

## When to use
- Multi-format social campaigns, product UI mockups, brand guidelines, and typography-driven layouts.

## Workflow
1. Load design system and typography tools via `pinepaper_set_toolkit` (`load: ["design_system", "font"]`).
2. Register palette and type tokens using `pinepaper_brand_kit` and load custom families via `pinepaper_font`.
3. Compose layout grids with `pinepaper_compose`, multi-size targets with `pinepaper_artboard`, or components via `pinepaper_ui_kit`.
4. Refine hierarchy with `pinepaper_text_style`.
5. Deliver print/social assets or video via `pinepaper_agent_export`.
