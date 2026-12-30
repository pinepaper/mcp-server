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
2. Check for an existing `pinepaper.kit.md`, `pinepaper.kit.json`, or `DESIGN.md` with `pinepaper_brand_kit` (`action: "load"`), or scrape the real site with `action: "from_url"` then persist via `action: "save"` (`format: "md"`). Follow any Motion & Pacing and Brand Rules prose in `notes`.
3. When using `pinepaper_draw`, reference `brand.name`, `brand.colors.*`, `brand.fonts.*`, `brand.motion`, and `brand.radius` — PinePaper auto-loads the project kit file if no active session brand is set. Pair from 27 curated fonts (editorial serifs, display sans, monospace) and use `italic: true` in `say()` for true optical italic serif glyphs. Use `surface()` for glossy, glass, metal, ceramic, or matte lighting, `{find: "motion"}` (plus `charts`, `explainer`, `vertical`, `3d`, `character`) for category guides, `motionBlur: true` for fast moves, and `filmFinish()` for vignette and non-repeating grain. Review the returned full-size key frames, cut strip, phone preview, `wordsShown`, `visualChecks`, and `pacingNotes` against the 6 review questions before stopping.
4. Assemble authentic product surfaces with `pinepaper_ui_kit` (`screen`, `card`, `stat`, `nav`, `button`) on a balanced 12-col grid.
5. Look at the page with `pinepaper_capture_frames` and check contrast with `pinepaper_accessibility_check`; tighten spacing, sizes and shadows by hand.
6. Animate card entrances with `pinepaper_stagger` and verify crisp legibility via `pinepaper_capture_frames`.
