---
name: pinepaper-character-choreography
description: "Studio character direction using customizable original characters, design-graph rigs, expressive beats, and scenic backdrops instead of bare primitives."
compatibility: "PinePaper MCP >=1.7.0"
metadata:
  version: "1.0.0"
  author: "PinePaper Studio"
  license: "MIT"
---

# PinePaper Character Choreography

## When to use
- Expressive animated mascots, hero explainers, dialogue beats, and multi-shot character acting.

## Studio Workflow & Art Direction
1. Load character tools via `pinepaper_set_toolkit` (`toolkit: "lane"`, `load: ["pinepaper_original_character", "pinepaper_character", "pinepaper_choreograph", "pinepaper_styled_scene", "pinepaper_capture_frames"]`).
2. Always set a rich scenic stage FIRST (`pinepaper_styled_scene` or atmospheric sky/ground) — never drop characters onto a flat void.
3. Prefer `pinepaper_original_character` (`action: "describe"` -> `"create"` with look `paper-cutout`/`ink`/`charcoal` & accessories) or `pinepaper_character` (`concept: "pp:Character"` or `"pp:Pigeon"` with dialogue/blink/hop beats). For batch actor rigs use `character_rig` (`preset=human|robot|owl`, `expression=happy|focused|surprised|determined`, `action=wave|talk|pedal|pour|idle`) with curved brows, eyelids/eyelashes, speaking mouth, and 2-segment limbs. For custom vector anatomy/hair/cloth, use smooth cubic-Bezier `pathData` (`C`/`Q`) or `segments`+`smooth:true` (avoid angular triangle polygons), join limbs/cables via shared `group`+`pivot` or `create.attachTo` (`{target,offset,inheritRotation}` -> `attached_to`) so connected parts never drift, and use `shader: "light_cone"` for soft beams.
4. Drive weight, squash-and-stretch, and travel arcs with `pinepaper_choreograph` (`pop`, `hop`, `bounce`, `wave`).
5. Verify mid-action silhouettes and zero caption overlap via `pinepaper_capture_frames`.
