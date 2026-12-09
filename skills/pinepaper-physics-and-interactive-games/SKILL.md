---
name: pinepaper-physics-and-interactive-games
description: "2D rigid-body physics, pointer/keyboard triggers, micro-games, and sprite sheet animation workflows."
compatibility: "PinePaper MCP >=1.7.0 (browser execution required)"
metadata:
  version: "1.0.0"
  author: "PinePaper Studio"
  license: "MIT"
---

# PinePaper Physics & Interactive Games

## When to use
- Interactive HTML/canvas prototypes, rigid-body gravity scenes, micro-games, and sprite-sheet loops.

## Workflow
1. Load simulation and interactivity groups via `pinepaper_set_toolkit` (`load: ["physics", "interaction", "sprite"]`).
2. Initialize rigid-body physics and colliders with `pinepaper_physics`.
3. Wire click/hover/drag rules via `pinepaper_interaction` or structure game loops using `pinepaper_game`.
4. Cut and animate frame strips via `pinepaper_sprite_sheet`.
5. Export playable widgets or video captures via `pinepaper_agent_export`.
