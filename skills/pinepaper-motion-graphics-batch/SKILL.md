---
name: pinepaper-motion-graphics-batch
description: "Single-call broadcast motion graphics: procedural studio backdrops, editorial glass cards, staggered kinetic typography, glow passes, and MP4 verification."
compatibility: "PinePaper MCP >=1.7.0"
metadata:
  version: "1.0.0"
  author: "PinePaper Studio"
  license: "MIT"
---

# PinePaper Motion Graphics Batch

## Studio Workflow & Art Direction
1. Optional `pinepaper_set_toolkit` (`toolkit: "lane"`, `load: ["pinepaper_execute_generator","pinepaper_keyframe_animate","pinepaper_stagger","pinepaper_camera_animate","pinepaper_apply_effect","pinepaper_capture_frames"]`).
2. MACRO-FIRST + LAYERED ENRICHMENT: call a matching domain macro FIRST as 80% backbone, then layer 6-15 accents (solid/radial dark ground + 15-25% `blendMode:"screen"` glow, `shadow`, `add_filter` bloom/vignette, `apply_mask`, `group` `clipRect`/`pivot`, `fontWeight:"800"`, `>=48px` margins). Raw ops (`40-100`) only when no macro fits.
3. MOTION CRAFT: arrive `easeOutCubic`/`expo.out`, focus `easeInOut`, exit 40% faster `easeIn`, overlap 40%. Reveal lead by `0.25s` (never blank/half-wiped at `0.4s`)->`1.2s` build->`2.4s` settle->`3.6s` living hold (`time_expression`/pulse; never frozen past `2.4s`). Zero unrequested titles on ambient/scenery; keep `bloom`<=0.25 over text.
4. MACROS (`position` = TOP-LEFT of the macro box; omit for default layout; `character_rig` takes its centre): metrics->`kpi_card`+`chart` (`peakBadge`)+`text` hdr; flows->`flow_diagram`; UI->`ui_transition`; protocol->`sequence_diagram`; lower-third->`lower_third`; cards->`step_cards`/`compare_slide`/`spotlight_card`; reveal/quote/icon->`emblem_reveal`/`quote_card`/`icon_morph`; map->`geo_map`; math/HUD/hw/gear/char->`parametric_plot`/`hud_meter`/`hardware_panel`/`gear_mechanism`/`mechanism_3d` (3D)/`character_rig`; type->`wordmark`; scenery->`ridge_layer`+`water` (`shaderPalette` 0..4, `shaderSpeed:0` holds still)+`reflect` (paths/groups/images/shapes/text).
5. `timeline`: relative `x`/`y` offsets, bare eases (`back.out`). Audit `sheet.png` across all 4 frames & `craftHints`; polish once if flat/static/clipped.
