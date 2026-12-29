---
name: pinepaper-media-and-stock
description: "Source license-verified stock images, B-roll video, music, and SFX via official JSON APIs with auto CREDITS.md, beat-snapped cuts, and muxed audio tracks."
compatibility: "PinePaper MCP >=1.7.18"
metadata:
  version: "1.0.0"
  author: "PinePaper Studio"
  license: "MIT"
---

# PinePaper Media & Stock Assets

## When to use
- Real-world photography, HD stock B-roll reels, music beds, sound effects, and beat-locked edits with verifiable commercial licenses.
- Keep procedural vector/3D drawing (`pinepaper_draw`) for illustrated, stylized, data, or geometric requests where custom artwork fits best.

## Workflow
1. Load media tools via `pinepaper_set_toolkit` (`load: ["media", "pinepaper_beat_cuts"]`, adding `pinepaper_stock_media`, `pinepaper_media`, `pinepaper_audio_beats`, and `pinepaper_beat_cuts`).
2. Search official JSON APIs with `pinepaper_stock_media` (`action: "search"`, `type: "image" | "video" | "audio" | "sfx"`). Never scrape raw HTML pages.
   - Works with zero API key: Openverse (`CC0`/`CC-BY` images, audio, SFX) and Wikimedia Commons.
   - Optional free keys: `PEXELS_API_KEY`, `PIXABAY_API_KEY`, `FREESOUND_API_KEY` for HD MP4 B-roll and CC0 SFX.
3. Download chosen assets with `pinepaper_stock_media` (`action: "download"`, `candidateId`). The server checks the commercial allowlist, stores files under `.media/<type>/`, records `.media/ledger.json`, and updates `CREDITS.md`.
4. Combine media cleanly:
   - In `pinepaper_draw`: reference downloaded images via `image(".media/image/...")` and mux music/audio via `audio: ".media/audio/..."` (or `{ file, volume, start, loop }`).
   - In editable timelines: place video/audio via `pinepaper_media` (`upload_video`, `upload_audio`, `set_clip`, `sequence`) and snap cuts with `pinepaper_audio_beats` / `pinepaper_beat_cuts`.
5. Always remind the user to review `CREDITS.md` and verify model/property releases and trademarks before commercial publication.
