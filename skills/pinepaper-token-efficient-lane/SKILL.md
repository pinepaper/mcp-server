---
name: pinepaper-token-efficient-lane
description: "Ultra-compact workflow cutting tools/list overhead by up to 95.7% while still delivering studio-grade styled scenes and batch motion graphics."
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
1. Stay on `minimal` or switch to `toolkit: "lane"` (`load: ["pinepaper_styled_scene", "pinepaper_capture_frames"]` or domain tool) via `pinepaper_set_toolkit`.
2. Read `skill://<name>/SKILL.md` for exact recipes instead of expanding verbose wire descriptions.
3. Never ship bare primitives: invoke `pinepaper_styled_scene` (e.g. `cut`, `watercolor`, `dither`) OR combine compact gradient strings (`"linear(180deg,#090d1f,#1e1b4b 52%,#311035)"`, `"radial(#fde68a,#f59e0b 60%,transparent)"`), typography, `create_many` (`[x,y,vx,vy]`), and `timeline` (`stagger`) in ONE `pinepaper_agent_batch_execute` call.
4. Clear placeholder items cleanly with `pinepaper_clear_canvas`, keep margins `>= 60px`, and confirm contrast `>= 4.5:1`.
5. Run `pinepaper_lint_scene` + `pinepaper_capture_frames` before `pinepaper_agent_export`.
