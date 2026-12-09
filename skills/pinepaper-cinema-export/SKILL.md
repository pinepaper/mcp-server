---
name: pinepaper-cinema-export
description: "End-to-end cinema and broadcast export workflow: pre-flight motion sampling, 10-bit HEVC pipeline, bitrate/alpha choices, and deterministic delivery."
compatibility: "PinePaper MCP >=1.7.0 (browser execution required for rendering)"
metadata:
  version: "1.0.0"
  author: "PinePaper Studio"
  license: "MIT"
---

# PinePaper Cinema Export

## When to use
- Exporting MP4, WebM, APNG, GIF, HTML5 ads, or broadcast captions (SRT/VTT/SCC).
- Eliminating dark-gradient banding with the 10-bit RGBA16F -> `yuv420p10le` -> `x265-10bit` pipeline.

## Workflow
1. Load checking tools via `pinepaper_set_toolkit` (`load: ["pinepaper_lint_scene", "pinepaper_capture_frames"]`).
2. Call `pinepaper_lint_scene` to verify no off-canvas clips or overlapping captions.
3. Call `pinepaper_capture_frames` with 3-5 timestamps to confirm `allIdentical === false`.
4. Estimate file size first with `pinepaper_agent_export` (`estimateOnly: true`).
5. For seamless loops, key `t = 0` and `t = duration` identically and export that exact duration.
6. For long renders, invoke `pinepaper_agent_export` with MCP task augmentation (`task: { ttl: 300000 }`) and poll `tasks/get` then `tasks/result`.

## Format Selection Rules
- Band-free 10-bit HDR-grade gradients: `format: "mp4"`, `encoder: "x265-10bit"`, `bitDepth: 10`, `colorSpace: "bt709"`.
- Social / video: `format: "mp4"`, `platform: "youtube"`.
- Transparent overlay / sticker: `format: "apng"` (`transparent: true`).
- Broadcast safe: `format: "mp4"`, `broadcast: true` (BT.709, CBR floor).
- Standalone soundtrack: `format: "wav"`, `sampleRate: 48000`, `bitDepth: 16`.
