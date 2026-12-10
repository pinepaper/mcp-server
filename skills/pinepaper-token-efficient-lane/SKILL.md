---
name: pinepaper-token-efficient-lane
description: "Ultra-compact workflow cutting tools/list overhead by up to 95.7% while delivering studio-grade styled scenes and batch motion graphics."
compatibility: "PinePaper MCP >=1.7.0"
metadata:
  version: "1.0.0"
  author: "PinePaper Studio"
  license: "MIT"
---

# PinePaper Token-Efficient Agent Lane

## When to use
- High-volume autonomous runs and tight context budgets requiring crisp, zero-bloat motion scenes.

## Studio Workflow & Token Rules
1. Stay on `minimal` or switch to `toolkit: "lane"` (`load: ["pinepaper_styled_scene"]`) via `pinepaper_set_toolkit`.
2. Read `skill://<name>/SKILL.md` for recipes instead of expanding verbose wire descriptions.
3. Prompt fidelity & painterly depth: omit ALL text unless explicitly requested. Stratify 4+ back-to-front depth planes with darker ridge crests fading down into warm translucent mist (`"linear(180deg,#5a3a38 0%,rgba(210,145,95,0.22) 100%)"`, stepping darker far → mid → hero → fg; never flatten silhouettes with opaque white haze or merge left/right peaks). Never ship bare triangles: use `pinepaper_styled_scene` OR combine `set_background` gradients, curved SVG `pathData` (`"M... C... Q... Z"`, `strokeCap:"round"`, omit `position`, overscan canvas edges ±24px), fast Skia `add_filter` (`"fog"` `{color:"#f6d9ac",frequencyX:0.007,frequencyY:0.028,blur:10}` on `mist-*`, `"roughen"` `{scale:10,frequencyX:0.035,frequencyY:0.045}` on `ridge-*` or `scale:36,blur:2` on `cloud-*` / `scale:9,frequencyX:0.02,frequencyY:0.11` on `water-*`, plus `"blur"`, `"vignette"`, `"noise"` `{intensity:8,refresh:0}`), `blendMode`, `shadowBlur`/`shadowColor`, elliptical `radial(...)` glows, `create_many`, and `timeline` (`stagger`, `"back.out"`/`"power2.out"`) in ONE `pinepaper_agent_batch_execute` call (for dense procedural scenes, write `./scene.batch.json` into export dir and pass `operationsFile: "scene.batch.json"`; avoid slow CPU filters `lightShafts`/`halation`/`watercolor`/`painterly`).
4. Clear placeholders with `pinepaper_clear_canvas`, keep margins `>= 60px`, contrast `>= 4.5:1`.
5. Run `pinepaper_lint_scene` once and export MP4/WebM/GIF directly via `pinepaper_agent_export` — never loop on PNG previews or repeat MP4 tweak exports.
