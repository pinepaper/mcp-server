---
name: pinepaper-storybook-rune
description: "Hand-inked Medieval Storybook craft inspired by kevintngo/inkloop (MIT): deterministic seeded dip-pen strokes, 4-octave baked paper tooth, local-bound 3-stop gouache pigment tiles, and pivot-locked rigging."
compatibility: "PinePaper MCP >=1.7.0"
metadata:
  version: "1.0.0"
  author: "PinePaper Studio"
  license: "MIT"
---

# PinePaper Storybook Rune (Inkloop MIT Craft)

## When to use
- Illuminated initials, storybook illustrations, heraldic emblems, warm botanical borders, and hand-inked animations with zero frame-to-frame ink crawl.

## Studio Workflow & Art Direction
1. Load hand-inked tools via `pinepaper_set_toolkit` (`toolkit: "lane"`, `load: ["pinepaper_styled_scene", "pinepaper_hand_drawn", "pinepaper_pro_studio", "pinepaper_lint_scene", "pinepaper_capture_frames", "pinepaper_agent_export"]`).
2. Paint a tactile 4-octave paper ground first (`parchment` or `ivory`, subtle fibers/flecks) and keep ink in warm dark charcoal (`#211d1e`) with ivory pinprick highlights (`#fffbee`).
3. Lock every animated part to a deterministic seed (`pen.seed(partId)`) and draw inside its joint transform so 3-stop gouache/colored-pencil pigment tiles rotate with limbs and wings instead of crawling or swimming.
4. Follow the 100-unit local-pivot stroke hierarchy: silhouette `1.8-2.6`, construction seams `1.1-1.6`, hatching `0.7-1.1` (groups of 3-7), and broken light edge `1.1-2.2`.
5. Verify layout with `pinepaper_lint_scene`, confirm motion and stable ink across frames via `pinepaper_capture_frames`, check composition telemetry (`paper 50-88%`, `ink 6-38%`, `chroma 1.5-12%`, `grain >= 1.2`), and export via `pinepaper_agent_export`.
