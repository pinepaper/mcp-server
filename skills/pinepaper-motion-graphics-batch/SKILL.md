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
1. Optional load via `pinepaper_set_toolkit` (`toolkit: "lane"`, `load: ["pinepaper_execute_generator","pinepaper_keyframe_animate","pinepaper_stagger","pinepaper_camera_animate","pinepaper_apply_effect","pinepaper_capture_frames"]`).
2. Anchor gradients (`drawGrid`/`drawBokeh`), `>=60px` margins, `justification:"left"`/`anchor:"top-left"`, zero unrequested text.
3. Dashboards: header `title` + `kpi_card` (metrics/dashboards ONLY, never product/social cards; `unit:"MW"|"%"`, `at`/`delta`/`sparkline`/`progress`)+`chart` (`peakBadge` / `endpointBadge`)+plain `text` hdr (NO `wordmark`/`sunbeams`). Flows: `flow_diagram` (`nodes:[{label,sub?,color?}]`). Titles ONLY: `wordmark` (`editorial`, built-in `eyebrow`/`tagline`/rules). Scenery: `ridge_layer`(`snowColor`,`biome:"conifer"|"reed"|"cypress"`,`fauna:{type:"flamingo"|"egret"|"condor",count}`)+`water`(`shaderPalette:0..3`)+`sunbeams`+stroked birds; shoreline cabins/buildings need pitched roofs+lit windows+`reflect:{horizonY,opacity:0.45}` (NO flat rectangles, NO scenic text/`wordmark`).
4. Shaders & Motion: `shader:"water"` (`behind:true`), `shader:"sunbeams"` (`shaderSunX/Y`), `shader:"wave_field"` (ambient/sonar wave scenes ONLY, never behind characters/products/landscapes; `shaderPalette:0..4` where `4`=warm charcoal/terracotta/gold, or `shaderColors:[...]`), `reflect:{horizonY,opacity:0.45,scaleY:-0.72}`, `line` `x1/y1/x2/y2`, open stroked `flap` birds.
5. `timeline`: `x`/`y` are relative OFFSETS from `position` (`0`=rest), bare eases (`back.out`, not `back.out(1.4)`). Subtle `glow` (`1.15–1.35`). Inspect `sheet.png` critically against EVERY brief detail and polish if anything looks flat, static, or off-palette.
