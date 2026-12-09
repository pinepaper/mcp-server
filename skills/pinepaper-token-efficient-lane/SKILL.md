---
name: pinepaper-token-efficient-lane
description: "Minimal-token scripted animation workflow cutting tools/list schema overhead by 65%-92% via slim toolkits and on-demand skills."
compatibility: "PinePaper MCP >=1.7.0"
metadata:
  version: "1.0.0"
  author: "PinePaper Studio"
  license: "MIT"
---

# PinePaper Token-Efficient Agent Lane

## When to use
- Data animations, title cards, geometric motion graphics, and multi-shot scenes under tight context budgets.

## Token-Saving Rules
1. Start on `minimal` (default) or switch to `toolkit: "lane"` (8 tools, ~90% fewer tokens than `full`) via `pinepaper_set_toolkit`.
2. Load only needed domain groups (`load: ["diagram"]`, `load: ["map"]`, etc.) instead of `full`.
3. Read `skill://<name>/SKILL.md` for workflow recipes rather than requesting verbose schemas for unused tools.
4. Clear any welcome scene with `pinepaper_clear_canvas`. The person may be asked to confirm; wait for their answer.
5. Build all shapes, text, keyframes, and relations in one `pinepaper_agent_batch_execute` call (`keyframe_animate`, `event`), then `pinepaper_lint_scene` + `pinepaper_agent_export`.
