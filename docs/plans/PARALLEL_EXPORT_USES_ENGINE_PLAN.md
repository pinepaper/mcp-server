# agent_export { parallel: N }: correct frames, and the engine's planner

Status: PROPOSED, 2026-11-29. Approval: pending (owner)

Engine side: `ExportEngine.planParallelExport` / `supportsParallelPlan` (pineapple PR #498, plan
`docs/plans/PARALLEL_SEGMENT_EXPORT.md` there). This repo: `src/tools/parallel-segment-export.ts`, wired from
`src/tools/handlers.ts` (`pinepaper_agent_export`), pages from `withIsolatedStudioPage` in `puppeteer-controller.ts`.

## 1. What this is for, and what it touches

`parallel: N` splits a heavy mp4/webm timeline into whole-frame windows, renders each on its own browser page and joins
the files with `ffmpeg -c copy`. The person gets a film. The data that matters is the FRAMES of that film: a parallel
export must draw the frames a single pass draws, or say that it did not split.

Read by people: the exported file, `structuredContent.parallel` and `file.frameDigest` in the reply (what a caller
compares between two exports), the text note at the head of a reply that ran on one page. Changed here: the decision whether
to split, how a worker gets the scene, the failure behaviour, and those result fields. Not changed: any single-page export
call for call, any default (`parallel` absent or 1 is untouched), the ffmpeg requirement, the program-audio mux.

## 2. Both defects, run (not only read)

Tests: `src/__tests__/integration/parallel-export-real-studio.test.ts` (commit 22b3af1, red on origin/main). The real
tool path, a real studio build served from a pineapple checkout, real headless Chromium, real ffmpeg, per-frame hashes of
the single pass against the parallel one. 320x180, 2 s, 30 fps, `parallel: 2`.

| Scene | origin/main | Evidence |
|---|---|---|
| keyframed circle (plain) | **refused**: "parallel was not used: the scene uses per-frame callbacks" | `_onFrameCallbacks` held `["interactionSystem_behaviors"]`, size 1. Defect 2 reproduces: every scene with an item is refused. |
| custom relation rule | with the gate out of the way: **a different film, no error** | 60 of 60 frames differ, from frame 0. Defect 1 reproduces. |
| physics bodies | with the gate out of the way: **a different film, no error** | 59 of 60 frames differ. |
| burst emitter | with the gate out of the way: **the export fails** | `could not load the scene: Cannot read properties of undefined (reading '#ffffff')` (a failure, not a silent wrong film). |

The two defects hide each other: on main the gate of defect 2 refuses before a worker is ever opened, so a custom-rule or
physics scene is, by accident, exported correctly on one page. Fix defect 2 alone and defect 1 ships a wrong film. They are
fixed together or not at all. (Only a scene with NO items passes the old gate; an emitter alone is one, which is the only
way the load failure was reachable.) The test reads "the gate fixed" by blanking the old callback count in the probe code.

Also found by running it: the result of a parallel export reports the FIRST segment's `frameHashes` / `frameDigest` as the
film's (the synthetic meta spreads segment 0's `video`), so a caller comparing digests would compare one second of a
thirty-second film.

## 3. Options for giving a worker a scene that draws the same frames

**(a) Replay the recorded calls on each worker.** Not available. The server keeps no journal: `AgentSessionManager`
queues generated code for one batch and flushes it; a scene built with `execute_code`, an upload, a registered rule or a
tool run on the primary page earlier in the session leaves no record to replay, and a replay of half a scene is the same
wrong film. Building a journal means recording every state-changing tool's code in order across the session, handling
undo/clear/reset, and is a project of its own. Rejected for this step; named as the route that would also fix custom rules.

**(b) Keep `exportProject`/`loadProject`, verify with a boundary probe, refuse with a reason.** Chosen. Cost per
export: two single-frame exports on the primary page and two on worker 0 (frame 0, and the start of window 1), run while
the other workers load, then a barrier before any window renders. Measured in section 7. It catches what no static list
can: any scene the project document does not carry, including the ones nobody listed (styled scenes, animated images).
It does not catch a scene that is wrong only AFTER the probed frames in a way the earlier frames do not show; the engine's
plan (`projectCarries`) removes the known code-bearing cases before the probe, and the state steps before a window are the
engine's own proved path.

**(c) Both.** (a) is out, so (b) with the engine's `projectCarries: false` refusal in front of it (a refusal with a named
reason costs nothing: no page is opened).

## 4. The gate

1. Format mp4/webm, no `motionBlur`, `estimateOnly` false, ffmpeg: unchanged, in the same order, same reply notes.
2. Ask the studio: `E.supportsParallelPlan === true` -> `E.planParallelExport({ workers, duration, fps, startTime,
   format, motionBlur, cores, memoryMb })` with the host's cores (`os.cpus`, or `deps.availableCores`) and free memory
   (`os.freemem`). Use its windows as they are; refuse with its `reasons` when `ok` is false, and with `eligibility.carryReasons`
   when `projectCarries` is false. Workers are the engine's cap, which already includes cores (engine plan section 5: `cores`,
   not `cores - 1`; the owner's decision 2 there). **Feature-detected, never assumed**: the page is asked, the package does
   not assume the studio it meets is as new as it is.
3. A studio without it ("studio too old to plan"): today's logic with the callback count fixed to ignore the engine's own
   `interactionSystem_behaviors`, any other frame callback or custom relation rule refusing, worker count by
   `effectiveWorkerCount` (`cores - 1` above 2) and `splitExportWindows`; the boundary probe is the only protection for the rest.
4. The boundary probe (b), always, on both routes.

## 5. Failure, caps, result

- A window that fails (worker killed, page crash, export error) is retried ONCE on a fresh page (a fresh isolated
  context, scene loaded again). A second failure fails the whole export: "window 3 of 4 (frames 450-674) failed: ...", the other
  windows are stopped, temp files removed, no partial film is returned. A load failure on the probing worker is not a window
  failure: it refuses the split and the export runs on one page, with the reason.
- Workers <= engine cap <= cores <= 8.
- `structuredContent.parallel`: `{ used: true, requested, workers, planner: "engine" | "fallback", windows: [{ ..., retried }],
  join: "ffmpeg-concat-copy", boundaryProbe: { ran, passed, frames, ms }, framesIdenticalToSinglePass: "verified at
  boundary probe frames <list>", wallMs }`; when it ran on one page: `{ used: false, requested, reason, planner,
  boundaryProbe? }` and the text note unchanged. Reasons are strings a person reads: "ffmpeg not found", "scene not splittable:
  motion blur", "boundary probe mismatch at 10.000 s", "studio too old to plan" (that last one is a note on a split that went
  ahead on the fallback gate, `planner: "fallback"`, not a refusal).
- The joined film's `video.frameHashes` and `file.frameDigest` are those of ALL windows in order (the engine's own digest,
  folded again on the host: `digestFrameHashes` of `fnv1a-32/rgba`), so they equal a single pass's.
- A rejected request (`success:false`) does not list arguments as "translated" or "dropped" as if applied: fixed only if it is
  a one-line change in this path (see section 8).

## 6. Out of scope

- A join without ffmpeg (engine plan 7b: parse each `moov`, feed samples to the vendored muxer, about 200 lines plus fixtures;
  it would also remove the 0.33 ms seam rounding). The npm package keeps running on one page with the reason.
- A call journal and replay (option (a)); `workers: 'auto'`; 4K per-page memory (the engine's cap extrapolates and says so).
- Version bump, publishing, changelog entries beyond the README note.

## 6a. What running it found (2026-11-29, after the build; same studio build, 4 vCPU)

Through `handleToolCall('pinepaper_agent_export')`, real studio, real ffmpeg, 1080p30 mp4, one wall clock each:

| Scene | N asked | Result |
|---|---|---|
| the effects scene as benchmarked (24 cards, shadows, multiply, motion by custom relation rules `drift`, `orb`, `chev`) | 4 | **refused, one page, 154 s**: "scene not splittable here: a worker page loads the scene from a project document, which does not carry custom relation rules drift, orb, chev". The scene the engine's 3x was measured on cannot be split through a project document. Option (a) or a code-carrying route is what it needs. |
| the same cards, motion as keyframes (a project document carries it), 10 s | 1 / 4 | 123.7 s / **67.2 s (x1.84)**; the engine planned 3 windows (a window needs 90 frames); probe 12.8 s |
| the same, 30 s | 1 / 4 | 394.7 s / **162.4 s (x2.43)**; 4 windows of 225 frames; probe 14.4 s. (The default tool timeout, 300 s, kills a 30 s single page: `PINEPAPER_TIMEOUT=900000` was needed for the baseline. The parallel run does not hit it.) |

The boundary probe's price is real: 12.8 s of 67 s at 10 s, 14.4 s of 162 s at 30 s (a worker page load of about 4 s, the original page's two
one-frame exports, the second-window preroll). A worker load plus those frames is the barrier before any window renders.

**A project document does not round-trip numbers exactly.** The keyframed-effects scene above split into 2 windows (6 s) gave a film whose
hashes differ from the single pass in 15 of 180 frames, in both windows, while the probed frames (0 s and 3 s) were equal. Rendered
pixel by pixel on both pages the differences are one level (of 255) in 1 to 13 channels of 518,400: the document stores geometry to five decimals.
Two single passes of the same scene are identical (180 of 180). So: for a scene with long-decimal geometry the parallel film is not hash-identical
to a single pass, `file.frameDigest` differs from a single pass's, and the probe, comparing exact hashes, can only say that the frames it drew
matched. The result says exactly that (`parallel.framesChecked` at the time; now `parallel.framesIdentical`), not "identical". A scene of round numbers (the test's keyframed circle) is
hash-identical, 180 of 180. This is an engine-side property (`exportProject` precision), reported to the engine owner; options for a
stricter guard (more probe frames: each costs a preroll; a pixel tolerance) are the owner's call (decision 4).

## 7. Tests (written first)

Real studio, opt-in (`PINEPAPER_TEST_STUDIO_DIR`), through `handleToolCall`: plain keyframed scene splits and is hash-equal to the
single pass; custom rule, physics, emitter: hash-equal or a named single-page refusal, never an error and never a different film.
Unit (stub studio, no browser): planner used when `supportsParallelPlan`, fallback when absent, its windows and reasons surfaced;
probe mismatch refuses with the time; retry once then fail naming the window; no partial file; result fields present.
Timings are measured through the tool path and reported with the machine (4 vCPU), not claimed from the engine's bench.

## 8. Decisions for the owner

1. The probe costs a barrier before the windows render (section 7 of the report). Accept, or probe only frame 0 (cheaper, weaker)?
2. Refuse vs fall back when ffmpeg is missing stays as shipped (a note and one page), recorded in `parallel.used: false`.
4. The precision finding above: accept "equal at the probed frames, within one level elsewhere", ask the engine for an exact document
   (`exportProject({ precision })`), or probe more frames at the price of more preroll?
   **Recorded 2026-11-30: the owner decided, 2026-11-29, "keep full precision".** The editor now writes every number of a project
   document at full precision and says so (`app.exportEngine.projectExportIsExact === true`, editor #499). This repo reads that flag:
   with it, `parallel.framesIdentical` is `"expected: exact project round-trip; verified at probed frames 0.000 s and 3.000 s"` and the
   real-studio test for the keyframed card scene requires all 180 hashes equal to the single pass (180 of 180 in three runs); without
   it (an older studio) the field says frames may differ by one level on a few pixels. The probe stays as the guard. The older figures
   in section 6a are the history that led to this.
3. Option (a), a call journal, as its own plan if the owner wants custom-rule scenes split rather than refused.
