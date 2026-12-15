---
name: pinepaper-motion-graphics-batch
description: "Single-call broadcast motion graphics: component-driven Design-Graph compositions, register-aware typography/contrast, inline verification, and MP4/sheet delivery."
compatibility: "PinePaper MCP >=1.7.0"
metadata:
  version: "1.0.0"
  author: "PinePaper Studio"
  license: "MIT"
---

# PinePaper Motion Graphics Batch

## Studio Workflow & Design-Graph Direction
1. Optional `pinepaper_set_toolkit` (`toolkit: "lane"`, `load: ["pinepaper_execute_generator","pinepaper_keyframe_animate","pinepaper_stagger","pinepaper_camera_animate","pinepaper_apply_effect","pinepaper_capture_frames"]`). Note: `compose_graph`, `component`, `geo_map`, and all macros run directly inside `pinepaper_agent_batch_execute`.
2. COMPOSE-FIRST: Use `compose_graph` (`register`, 3-6 typed `components`: `header`, `kpi_tile`, `series_plot`, `table_grid`, `pad_matrix`, `knob_bank`, `geo_stage`, `silk_field` placed by `slot` or `relations`) or a single matching domain macro + layered accents (`>=48px` margins, `fontWeight:"800"`).
3. REGISTER RULES: Choose `editorial_light` / `minimal` (`#faf7f2` light ivory, `#18181b` ink, `1px` hairlines) for executive/editorial slides (`compare_slide` `layout:"editorial_table"`, `theme:"light_ivory"`), or `editorial_dark` / `technical` / `ambient` for hardware, 3D, and fluid motion. Always enforce WCAG AA `>=4.5:1` contrast.
4. MOTION & TARGETED COMPONENTS: Pair container + text entrances at identical `t` (zero `0.3s-0.9s` empty pills), sustain Phase-2 micro-motion through `2.0s-4.0s` (`time_expression` `property`: `x|y|rotation|opacity|scale`; never freeze past `2.1s`). Use `geo_map` (`style:"editorial"`, `equirectangular`/`natural_earth`), `silk_waves` (`variant:"hairline_filaments"`), `hardware_panel` (backlit pads + stepped cursor), and `kpi_card` (add `viz:{type:"micro_bars"}` only when requested). Zero unrequested titles on scenery/ambient.
5. SINGLE-PASS EXPORT: Call `pinepaper_agent_batch_execute` ONCE with `verify:true` and `export:{format:"mp4",fps:30,duration:4,outputPath:"output.mp4",contactSheet:"sheet.png"}`. Inspect `sheet.png` + `diagnostics` once; re-render ONLY if `overlapCount>0` or defective.
