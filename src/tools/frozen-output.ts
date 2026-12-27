/**
 * A FILM THAT STOPS WHILE ITS SCENE STILL MOVES.
 *
 * An export can report success (every frame, a clean decode, no warnings) while its picture is frozen early, for
 * example when the studio has rescaled the keyframe tracks. The key-time read-back (keyTimeGuard) catches that cause
 * at write time; this catches the symptom on the delivered file, whatever the cause.
 *
 * Before a video export the server reads when each visible keyframe track last changes a value (SCENE_MOTION_PROBE_JS).
 * After it, the studio's own per-frame hashes (video.frameHashes.hashes) say when the picture last changed. A track
 * that should still be changing well after the picture stopped is named in a warning on the result. It is a warning,
 * not a failure: a keyed change can be invisible for good reasons (an item behind another, a move off the canvas).
 */

export interface SceneTrack { id: string; until: number }
export interface SceneMotion {
  tracks: SceneTrack[];
  visibleItems?: number;
  hasEmitters?: boolean;
  backgroundColor?: string | null;
}
export interface FrozenOutput { frozenAt: number; exportEnd: number; track: SceneTrack; warning: string }
export interface BlankExportSuspect { bytes: number; bpp: number; frames: number; width: number; height: number; visibleItems: number; reason: string }

/**
 * Visible items with a keyframe track whose values change, and the scene time of the last change: timeOffset plus the
 * last key that differs from the key before it, capped at the clip's out point. A looping track changes for ever.
 * Also reports visible item count and whether any particle emitter exists, so blank-white MP4 drops are caught.
 */
export const SCENE_MOTION_PROBE_JS: string = `(function () {
  const all = app.itemRegistry && app.itemRegistry.getAll ? app.itemRegistry.getAll() : [];
  const tracks = [];
  let visibleItems = 0;
  let hasEmitters = false;
  for (const e of all) {
    const it = e && (e.item || e);
    if (!it || it.visible === false) continue;
    visibleItems++;
    if (it.data && it.data.emitter) hasEmitters = true;
    const kfs = it.data && it.data.keyframes;
    if (!Array.isArray(kfs) || kfs.length < 2) continue;
    // A transparent item that never keys its opacity cannot change the picture.
    if (it.opacity === 0 && !kfs.some(function (k) { return k && k.properties && 'opacity' in k.properties; })) continue;
    let last = null;
    for (let i = 1; i < kfs.length; i++) {
      if (JSON.stringify((kfs[i] && kfs[i].properties) || {}) !== JSON.stringify((kfs[i - 1] && kfs[i - 1].properties) || {})) last = Number(kfs[i].time);
    }
    if (last === null || !isFinite(last)) continue;
    let until = it.data.keyframeLoop === true ? 1e9 : (Number(it.data.timeOffset) || 0) + last;
    const out = Number(it.data.clipOutPoint);
    if (isFinite(out) && out > 0) until = Math.min(until, out);
    tracks.push({ id: String(e.id || (it.data && (it.data.registryId || it.data.id)) || '?'), until: until });
  }
  tracks.sort(function (a, b) { return b.until - a.until; });
  return { tracks: tracks.slice(0, 5), visibleItems: visibleItems, hasEmitters: hasEmitters };
})()`;

export const BLANK_RETRY_FLUSH_JS = '(async function(){ try{if(window.app&&window.app.view&&window.app.view.update)window.app.view.update();}catch(e){} await new Promise(function(r){requestAnimationFrame(function(){requestAnimationFrame(r);});}); })()';

/**
 * Detect intermittent blank/uniform MP4/WebM exports (e.g. ~21-33 KB all-white 1080p60 files
 * emitted under parallel load with clean success receipts) on non-empty scenes.
 */
export function detectBlankExport(
  exportResult: unknown,
  motion: unknown,
  fileBytes: number,
  fallbackDurationS = 5,
  fallbackFps = 30,
): BlankExportSuspect | null {
  const m = motion as SceneMotion | null;
  const visibleItems = typeof m?.visibleItems === 'number' ? m.visibleItems : 0;
  if (visibleItems <= 0 || !(fileBytes > 0)) return null;
  const r = exportResult as {
    format?: string;
    dimensions?: { width?: number; height?: number };
    video?: {
      frames?: { distinct?: number; count?: number } | number;
      encode?: { fps?: number; width?: number; height?: number };
      range?: { fps?: number; duration?: number };
      frameHashes?: { hashes?: unknown[] };
    };
  } | null;
  const fmt = String(r?.format ?? '').toLowerCase();
  if (fmt !== 'mp4' && fmt !== 'webm') return null;
  const width = Number(r?.dimensions?.width ?? r?.video?.encode?.width ?? 0);
  const height = Number(r?.dimensions?.height ?? r?.video?.encode?.height ?? 0);
  const fps = Number(r?.video?.range?.fps ?? r?.video?.encode?.fps ?? fallbackFps);
  const dur = Number(r?.video?.range?.duration ?? fallbackDurationS);
  const framesObj = r?.video?.frames && typeof r.video.frames === 'object' ? r.video.frames : null;
  const frames = Number(
    (typeof r?.video?.frames === 'number' ? r.video.frames : framesObj?.count)
    ?? (Array.isArray(r?.video?.frameHashes?.hashes) ? r!.video!.frameHashes!.hashes!.length : 0)
    ?? 0,
  ) || Math.max(1, Math.round(dur * (fps > 0 ? fps : fallbackFps)));
  if (!(width > 0 && height > 0 && frames >= 10)) return null;
  const bpp = (fileBytes * 8) / (width * height * frames);
  const hasAnim = Boolean((m?.tracks && m.tracks.length > 0) || m?.hasEmitters);
  const distinct = typeof framesObj?.distinct === 'number' ? framesObj.distinct : null;
  const hashes = Array.isArray(r?.video?.frameHashes?.hashes) ? r!.video!.frameHashes!.hashes! : null;
  const uniqueHashes = hashes && hashes.every((h) => h != null) ? new Set(hashes).size : null;
  const fWarnings = (exportResult as { fidelity?: { warnings?: unknown[] } } | null)?.fidelity?.warnings;
  const hasAlphaDropped = Array.isArray(fWarnings) && fWarnings.some(
    (w) => !!w && typeof w === 'object' && (w as { code?: unknown }).code === 'alpha_dropped',
  );

  if (hasAlphaDropped && bpp < 0.0025) {
    return {
      bytes: fileBytes, bpp, frames, width, height, visibleItems,
      reason: `non-empty scene (${visibleItems} visible item(s)) triggered alpha_dropped with only ${fileBytes} bytes (${bpp.toFixed(5)} bpp) — likely a blank frame drop`,
    };
  }
  if (hasAnim && bpp < 0.0025 && ((uniqueHashes !== null && uniqueHashes <= 1) || (distinct !== null && distinct <= 1))) {
    return {
      bytes: fileBytes, bpp, frames, width, height, visibleItems,
      reason: `animated non-empty scene (${visibleItems} visible item(s)) produced ${fileBytes} bytes (${bpp.toFixed(5)} bpp) with 1 distinct frame`,
    };
  }
  // An all-white/solid 1080p60 MP4 (21-33 KB) sits around 0.00135-0.00212 bpp.
  if (bpp < 0.0018 && ((uniqueHashes !== null && uniqueHashes <= 1) || (distinct !== null && distinct <= 1))) {
    return {
      bytes: fileBytes, bpp, frames, width, height, visibleItems,
      reason: `non-empty scene (${visibleItems} visible item(s)) produced only ${fileBytes} bytes (${bpp.toFixed(5)} bpp across ${frames} ${width}x${height} frames) — likely a blank frame drop`,
    };
  }
  if (uniqueHashes === null && distinct === null && bpp < 0.0012) {
    return {
      bytes: fileBytes, bpp, frames, width, height, visibleItems,
      reason: `non-empty scene (${visibleItems} visible item(s)) produced only ${fileBytes} bytes (${bpp.toFixed(5)} bpp across ${frames} ${width}x${height} frames) with no frame hashes — likely a blank frame drop`,
    };
  }
  return null;
}

/** Compare the delivered frames with the scene's motion. Null when the check cannot run or finds nothing. */
export function frozenOutputCheck(exportResult: unknown, motion: unknown): FrozenOutput | null {
  const m = motion as SceneMotion | null;
  const tracks = m && Array.isArray(m.tracks) ? m.tracks.filter((t) => t && typeof t.until === 'number') : [];
  if (!tracks.length) return null;
  const v = (exportResult as { video?: { frameHashes?: { hashes?: unknown }; encode?: { fps?: unknown }; range?: { fps?: unknown; startTime?: unknown } } } | null)?.video;
  const hashes = v && v.frameHashes && Array.isArray(v.frameHashes.hashes) ? v.frameHashes.hashes as unknown[] : null;
  const fps = Number(v?.range?.fps ?? v?.encode?.fps);
  // A frame that could not be read back says nothing about whether the picture moved: no verdict.
  if (!hashes || hashes.length < 2 || !(fps > 0) || hashes.some((h) => h == null)) return null;
  const start = Number(v?.range?.startTime) || 0;
  let lastChange = 0;
  for (let i = 1; i < hashes.length; i++) if (hashes[i] !== hashes[i - 1]) lastChange = i;
  const frozenAt = start + lastChange / fps;
  const exportEnd = start + hashes.length / fps;
  const slack = Math.max(0.5, 3 / fps);
  // The still tail must be real, and a track must still be changing well inside it.
  if (exportEnd - frozenAt < slack * 2) return null;
  const track = tracks.find((t) => Math.min(t.until, exportEnd) > frozenAt + slack);
  if (!track) return null;
  const r1 = (x: number) => Math.round(x * 100) / 100;
  const runs = track.until >= 1e8 ? 'loops' : `changes until ${r1(track.until)} s`;
  return {
    frozenAt: r1(frozenAt), exportEnd: r1(exportEnd), track,
    warning: `frozen_output: the picture stops changing at ${r1(frozenAt)} s of this ${r1(exportEnd - start)} s export, but ${track.id}'s keyframe track ${runs}. `
      + 'Check the frames: the motion after that point may be missing (a track the studio stored with the wrong times, or an item hidden or off the canvas).',
  };
}
