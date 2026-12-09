/**
 * P1 Audio/Video Sync & Duration Checks for Canonical Scene IR and rendered media.
 *
 * Uses `runFfmpegTool` from `tools/export-file-receipt.ts` so `child_process`
 * remains confined exclusively to `utils/ffmpeg-runner.ts`.
 */

import { resolve } from 'node:path';
import { runFfmpegTool } from '../tools/export-file-receipt.js';

export interface AudioTrackSummary {
  id: string;
  source: string | null;
  startSec: number;
  durationSec: number | null;
  endSec: number | null;
  loop: boolean;
}

export interface SceneAvCheckResult {
  ok: boolean;
  durationSec: number | null;
  fps: number | null;
  maxKeyframeTime: number;
  audioTracks: AudioTrackSummary[];
  errors: string[];
  warnings: string[];
}

export interface MediaProbeStreams {
  containerDurationSec: number | null;
  videoDurationSec: number | null;
  audioDurationSec: number | null;
}

export interface MediaAvSyncResult {
  ok: boolean;
  skipped: boolean;
  reason?: string;
  streams: MediaProbeStreams;
  driftSec: number | null;
  durationDeltaSec: number | null;
  errors: string[];
  warnings: string[];
}

function isObj(v: unknown): v is Record<string, unknown> {
  return Boolean(v) && typeof v === 'object' && !Array.isArray(v);
}

function numOrNull(v: unknown): number | null {
  return typeof v === 'number' && Number.isFinite(v) ? v : null;
}

function extractSnapshot(doc: unknown): Record<string, unknown> {
  if (!isObj(doc)) return {};
  if (isObj(doc.snapshot)) return doc.snapshot;
  return doc;
}

function collectAudioEntries(
  rawList: unknown,
  out: AudioTrackSummary[],
  fallbackPrefix: string,
): void {
  if (!Array.isArray(rawList)) return;
  rawList.forEach((raw, idx) => {
    if (!isObj(raw)) return;
    const startRaw = raw.startSec ?? raw.startTime ?? raw.start ?? raw.offsetSec ?? 0;
    const startSec = typeof startRaw === 'number' && Number.isFinite(startRaw) ? startRaw : 0;
    const dur = numOrNull(raw.durationSec ?? raw.duration);
    const loop = Boolean(raw.loop);
    const id =
      (typeof raw.id === 'string' && raw.id)
      || (typeof raw.name === 'string' && raw.name)
      || `${fallbackPrefix}_${idx}`;
    const source =
      (typeof raw.source === 'string' && raw.source)
      || (typeof raw.src === 'string' && raw.src)
      || (typeof raw.url === 'string' && raw.url)
      || (typeof raw.audioUrl === 'string' && raw.audioUrl)
      || null;
    out.push({
      id,
      source,
      startSec,
      durationSec: dur,
      endSec: dur !== null ? startSec + dur : null,
      loop,
    });
  });
}

function collectMaxKeyframeTimeFromPaper(paperVal: unknown, audioTracks: AudioTrackSummary[]): number {
  let maxTime = 0;
  let parsed: unknown = paperVal;
  if (typeof paperVal === 'string') {
    try {
      parsed = JSON.parse(paperVal);
    } catch {
      return 0;
    }
  }
  let audioSeq = 0;
  const walk = (node: unknown): void => {
    if (!node || typeof node !== 'object') return;
    if (Array.isArray(node)) {
      for (const el of node) walk(el);
      return;
    }
    const rec = node as Record<string, unknown>;
    if (isObj(rec.data)) {
      const data = rec.data;
      if (Array.isArray(data.keyframes)) {
        for (const kf of data.keyframes) {
          if (isObj(kf)) {
            const t = numOrNull(kf.time ?? kf.t);
            if (t !== null && t > maxTime) maxTime = t;
          }
        }
      }
      if (isObj(data.audio)) {
        collectAudioEntries([data.audio], audioTracks, `item_audio_${audioSeq++}`);
      } else if (isObj(data.sound)) {
        collectAudioEntries([data.sound], audioTracks, `item_sound_${audioSeq++}`);
      } else if (typeof data.audioUrl === 'string' && data.audioUrl.trim()) {
        collectAudioEntries([{ source: data.audioUrl, startSec: 0 }], audioTracks, `item_audio_url_${audioSeq++}`);
      }
    }
    if (Array.isArray(rec.children)) walk(rec.children);
  };
  walk(parsed);
  return maxTime;
}

/**
 * Inspect scene timeline duration, keyframe bounds, and audio track alignment
 * completely offline from Canonical Scene IR.
 */
export function inspectSceneAudioVideoSync(
  doc: unknown,
  opts: { toleranceSec?: number; strict?: boolean } = {},
): SceneAvCheckResult {
  const toleranceSec = typeof opts.toleranceSec === 'number' && opts.toleranceSec >= 0 ? opts.toleranceSec : 0.1;
  const strict = Boolean(opts.strict);
  const errors: string[] = [];
  const warnings: string[] = [];

  const snapshot = extractSnapshot(doc);
  const animCfg = isObj(snapshot.animationConfig) ? snapshot.animationConfig : {};
  const sceneData = isObj(snapshot.sceneData) ? snapshot.sceneData : {};

  const rawDuration = animCfg.keyframeDuration ?? animCfg.duration ?? sceneData.duration ?? null;
  const durationSec = typeof rawDuration === 'number' ? rawDuration : null;
  const rawFps = animCfg.fps ?? sceneData.fps ?? null;
  const fps = typeof rawFps === 'number' ? rawFps : null;

  if (rawDuration !== null && (typeof rawDuration !== 'number' || !Number.isFinite(rawDuration) || rawDuration <= 0)) {
    errors.push(`Invalid timeline duration (${String(rawDuration)}); expected a finite number > 0.`);
  }
  if (rawFps !== null && (typeof rawFps !== 'number' || !Number.isFinite(rawFps) || rawFps <= 0)) {
    errors.push(`Invalid timeline fps (${String(rawFps)}); expected a finite number > 0.`);
  }

  const audioTracks: AudioTrackSummary[] = [];
  collectAudioEntries(animCfg.audioTracks, audioTracks, 'anim_audio');
  collectAudioEntries(sceneData.audioTracks, audioTracks, 'scene_audio');
  collectAudioEntries(sceneData.sounds, audioTracks, 'scene_sound');

  let maxKeyframeTime = collectMaxKeyframeTimeFromPaper(snapshot.paper, audioTracks);

  if (isObj(animCfg.keyframeTracks)) {
    for (const trackVal of Object.values(animCfg.keyframeTracks)) {
      if (Array.isArray(trackVal)) {
        for (const kf of trackVal) {
          if (isObj(kf)) {
            const t = numOrNull(kf.time ?? kf.t);
            if (t !== null && t > maxKeyframeTime) maxKeyframeTime = t;
          }
        }
      } else if (isObj(trackVal) && Array.isArray(trackVal.keyframes)) {
        for (const kf of trackVal.keyframes) {
          if (isObj(kf)) {
            const t = numOrNull(kf.time ?? kf.t);
            if (t !== null && t > maxKeyframeTime) maxKeyframeTime = t;
          }
        }
      }
    }
  }

  for (const track of audioTracks) {
    if (track.startSec < 0) {
      errors.push(`Audio track "${track.id}" starts before 0s (${track.startSec}s).`);
    }
    if (durationSec !== null && Number.isFinite(durationSec) && durationSec > 0) {
      if (track.startSec >= durationSec) {
        errors.push(
          `Audio track "${track.id}" starts at ${track.startSec}s, which is outside timeline duration ${durationSec}s.`,
        );
      } else if (!track.loop && track.endSec !== null && track.endSec > durationSec + toleranceSec) {
        const msg =
          `Audio track "${track.id}" ends at ${track.endSec.toFixed(3)}s, exceeding timeline duration ${durationSec}s `
          + `(tail will be truncated).`;
        if (strict) errors.push(msg);
        else warnings.push(msg);
      }
    }
  }

  if (durationSec !== null && Number.isFinite(durationSec) && durationSec > 0) {
    if (maxKeyframeTime > durationSec + toleranceSec) {
      const msg = `Keyframe at t=${maxKeyframeTime}s extends beyond animationConfig duration ${durationSec}s.`;
      if (strict) errors.push(msg);
      else warnings.push(msg);
    }
  }

  return {
    ok: errors.length === 0,
    durationSec: durationSec !== null && Number.isFinite(durationSec) && durationSec > 0 ? durationSec : null,
    fps: fps !== null && Number.isFinite(fps) && fps > 0 ? fps : null,
    maxKeyframeTime,
    audioTracks,
    errors,
    warnings,
  };
}

/**
 * Probe rendered video/audio stream durations via `ffprobe` (or injected `runner`)
 * and verify alignment against `expectedDurationSec`.
 */
export async function probeMediaAvSync(
  mediaPath: string,
  expectedDurationSec: number,
  opts: {
    toleranceSec?: number;
    runner?: (bin: 'ffprobe', args: string[]) => Promise<string> | string;
  } = {},
): Promise<MediaAvSyncResult> {
  const toleranceSec = typeof opts.toleranceSec === 'number' && opts.toleranceSec >= 0 ? opts.toleranceSec : 0.1;
  const errors: string[] = [];
  const warnings: string[] = [];
  const absPath = resolve(mediaPath);
  const args = [
    '-v',
    'error',
    '-show_entries',
    'stream=codec_type,duration:format=duration',
    '-of',
    'json',
    absPath,
  ];

  let rawStdout: string;
  if (opts.runner) {
    try {
      rawStdout = await opts.runner('ffprobe', args);
    } catch (e) {
      return {
        ok: false,
        skipped: false,
        streams: { containerDurationSec: null, videoDurationSec: null, audioDurationSec: null },
        driftSec: null,
        durationDeltaSec: null,
        errors: [e instanceof Error ? e.message : String(e)],
        warnings,
      };
    }
  } else {
    const res = await runFfmpegTool('ffprobe', args);
    if (!res.ok) {
      const unavailable =
        /not found on PATH|ENOENT|was not run/i.test(res.stderr);
      if (unavailable) {
        return {
          ok: true,
          skipped: true,
          reason: res.stderr.trim() || 'ffprobe unavailable',
          streams: { containerDurationSec: null, videoDurationSec: null, audioDurationSec: null },
          driftSec: null,
          durationDeltaSec: null,
          errors: [],
          warnings: [`Skipped media stream A/V sync probe: ${res.stderr.trim() || 'ffprobe unavailable'}`],
        };
      }
      return {
        ok: false,
        skipped: false,
        streams: { containerDurationSec: null, videoDurationSec: null, audioDurationSec: null },
        driftSec: null,
        durationDeltaSec: null,
        errors: [`ffprobe failed on ${absPath}: ${res.stderr.trim() || 'unknown error'}`],
        warnings,
      };
    }
    rawStdout = res.stdout;
  }

  let parsed: {
    format?: { duration?: string | number };
    streams?: Array<{ codec_type?: string; duration?: string | number }>;
  };
  try {
    parsed = JSON.parse(rawStdout) as typeof parsed;
  } catch (e) {
    return {
      ok: false,
      skipped: false,
      streams: { containerDurationSec: null, videoDurationSec: null, audioDurationSec: null },
      driftSec: null,
      durationDeltaSec: null,
      errors: [`Invalid ffprobe JSON output: ${e instanceof Error ? e.message : String(e)}`],
      warnings,
    };
  }

  const parseDur = (val: unknown): number | null => {
    if (val === undefined || val === null) return null;
    const n = typeof val === 'number' ? val : Number(val);
    return Number.isFinite(n) ? n : null;
  };

  const containerDurationSec = parseDur(parsed.format?.duration);
  const vStream = (parsed.streams ?? []).find((s) => s.codec_type === 'video');
  const aStream = (parsed.streams ?? []).find((s) => s.codec_type === 'audio');
  const videoDurationSec = parseDur(vStream?.duration) ?? containerDurationSec;
  const audioDurationSec = parseDur(aStream?.duration);

  if (videoDurationSec === null) {
    errors.push(`Rendered media ${absPath} does not report a video stream duration.`);
  }

  const durationDeltaSec =
    videoDurationSec !== null && Number.isFinite(expectedDurationSec) && expectedDurationSec > 0
      ? Math.abs(videoDurationSec - expectedDurationSec)
      : null;

  if (durationDeltaSec !== null && durationDeltaSec > toleranceSec) {
    errors.push(
      `Video stream duration (${videoDurationSec!.toFixed(3)}s) differs from scene duration (${expectedDurationSec}s) `
      + `by ${durationDeltaSec.toFixed(3)}s (> tolerance ${toleranceSec}s).`,
    );
  }

  const driftSec =
    videoDurationSec !== null && audioDurationSec !== null
      ? Math.abs(audioDurationSec - videoDurationSec)
      : null;

  if (driftSec !== null && driftSec > toleranceSec) {
    errors.push(
      `Audio/video stream drift detected: video=${videoDurationSec!.toFixed(3)}s, audio=${audioDurationSec!.toFixed(3)}s `
      + `(delta ${driftSec.toFixed(3)}s > tolerance ${toleranceSec}s).`,
    );
  }

  return {
    ok: errors.length === 0,
    skipped: false,
    streams: { containerDurationSec, videoDurationSec, audioDurationSec },
    driftSec,
    durationDeltaSec,
    errors,
    warnings,
  };
}
