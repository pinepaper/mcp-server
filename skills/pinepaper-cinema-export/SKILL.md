---
name: pinepaper-cinema-export
description: "Studio-grade cinema & broadcast workflow: layered atmospheric scenes, camera drift, 10-bit HEVC pipeline, pre-flight motion checks, and deterministic delivery."
compatibility: "PinePaper MCP >=1.7.0 (browser execution required for rendering)"
metadata:
  version: "1.0.0"
  author: "PinePaper Studio"
  license: "MIT"
---

# PinePaper Cinema Export

## When to use
- Delivering broadcast MP4, WebM alpha, APNG, HTML5 ads, or SRT/VTT/SCC captions.
- Eliminating dark-gradient banding with `RGBA16F -> yuv420p10le -> x265-10bit` BT.709.

## Studio Workflow & Art Direction
1. Load tools via `pinepaper_set_toolkit` (`toolkit: "lane"`, `load: ["pinepaper_styled_scene", "pinepaper_camera_animate", "pinepaper_lint_scene", "pinepaper_capture_frames"]`).
2. Compose with depth: use `pinepaper_styled_scene` (e.g. `watercolor`, `cut`, `ink`) or dark gradient lighting + luminous typography inside `>= 80px` safe margins.
3. Add subtle camera drift (`pinepaper_camera_animate`) or glow/keyframe motion so nothing sits static.
4. Inspect 3-5 frames via `pinepaper_capture_frames` (`allIdentical === false`) and fix clipping with `pinepaper_lint_scene`.
5. Estimate size via `pinepaper_agent_export` (`estimateOnly: true`), then export.

## Format Selection Rules
- Band-free dark gradients: `format: "mp4"`, `encoder: "x265-10bit"`, `bitDepth: 10`, `colorSpace: "bt709"`.
- Social / web: `format: "mp4"`, `platform: "youtube"` · Transparent sticker: `format: "apng"`, `transparent: true`.
- Seamless loops: match `t = 0` and `t = duration` keyframes; add `task: { ttl: 300000 }` on long renders.
