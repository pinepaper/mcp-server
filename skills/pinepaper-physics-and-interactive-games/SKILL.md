---
name: pinepaper-physics-and-interactive-games
description: "Dynamic 2D rigid-body simulations: multi-body collisions, ramps, impulses, particle trails, and timeline-driven physics stepping for video export."
compatibility: "PinePaper MCP >=1.7.0"
metadata:
  version: "1.0.0"
  author: "PinePaper Studio"
  license: "MIT"
---

# PinePaper Physics & Interactive Games

## When to use
- Domino cascades, bouncing kinetic sculptures, ramp marbles, HUD physics cards, and arcade prototypes.

## Studio Workflow & Motion Guarantee
1. Load physics tools via `pinepaper_set_toolkit` (`toolkit: "lane"`, `load: ["physics", "interaction", "pinepaper_play_timeline", "pinepaper_capture_frames"]`).
2. Design an atmospheric arena first (dark blueprint gradient, floor/ramp platforms, target bumpers, clean scoreboard badge).
3. Initialize `pinepaper_physics` (`action: "init"`, `gravity: { x: 0, y: 980 }`), add static ramps/grounds (`create_ground`, `add_body { isStatic: true }`), then colorful hero dynamic bodies with `restitution >= 0.7`.
4. Trigger real lateral/upward motion via `apply_impulse` AND call `pinepaper_play_timeline` (`action: "play"`) so physics advances every exported frame.
5. Always verify displacement between `t = 0.3s` and `t = 1.8s` via `pinepaper_capture_frames` before export.
