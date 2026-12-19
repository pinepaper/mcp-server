---
name: pinepaper-motion-graphics-batch
description: "Broadcast motion graphics craft: backdrops, staggered type, glows, PBR water."
compatibility: "PinePaper MCP >=1.7.0"
metadata:
  version: "1.0.0"
  author: "PinePaper Studio"
  license: "MIT"
---

# PinePaper Motion Graphics Batch
- Extra tools: `pinepaper_set_toolkit` (`toolkit: "lane"`, `load: ["pinepaper_execute_generator", "pinepaper_keyframe_animate", "pinepaper_stagger", "pinepaper_camera_animate", "pinepaper_apply_effect", "pinepaper_capture_frames"]`).
- Layout: `>=60px` margins, `anchor:"top-left"` on left labels, no unrequested text.
- Look: gradient + `drawGrid`/`drawBokeh`, `radial(...,transparent)` glows, `blendMode`, `shadowBlur`, `dashArray`/`trimEnd`, curved paths, PBR water (`pond|lake|ocean|liquid`, `edgeFeather:0.03` for lenses), `import_*`.
- Motion: `timeline` `x`/`y` are OFFSETS (`0`=rest); `stagger`, `ribbon_trail`/`path_wave`/`time_expression`, `camera_animates`.
- Check `sheet.png` once; stop if clean.
