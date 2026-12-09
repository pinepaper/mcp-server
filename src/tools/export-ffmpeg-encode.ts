/**
 * Optional FFmpeg delivery encoder (`encoder: 'x264' | 'x265'`) for MP4 exports.
 *
 * When explicitly requested by the caller and allowed (`PINEPAPER_ALLOW_FFMPEG=1`,
 * or the Claude Desktop extension, with the user's own `ffmpeg`/`ffprobe` on PATH),
 * re-encodes the near-lossless browser intermediate using `libx264` or `libx265`
 * with adaptive quantization (`aq-mode=3`), BT.709 YUV420p tagging, copied audio,
 * and `+faststart`.
 */
import { existsSync, rename, unlink } from '../utils/fs.js';
import { basename, dirname, extname, join, resolve as resolvePath } from 'node:path';
import { env } from '../utils/env.js';
import type { BitrateCapOutcome, BitrateMeasure, ColourTags, DeliveredSummary } from './export-bitrate-cap.js';
import { ffmpegUnavailableWhy, hasFfmpeg, runFfmpegTool, sha256OfFile } from './export-file-receipt.js';

export type StudioEncoderChoice = 'browser' | 'x264' | 'x265' | 'x265-10bit' | 'hevc-vt-10bit' | 'hevc-nvenc-10bit' | 'hevc-vaapi-10bit';
export type HardwareHevcEncoderChoice = 'hevc-vt-10bit' | 'hevc-nvenc-10bit' | 'hevc-vaapi-10bit';
type TenBitDeliveryEncoder = 'x265-10bit' | HardwareHevcEncoderChoice;

export interface StudioEncoderRequest {
  encoder?: StudioEncoderChoice;
  codec?: string;
  bitrate?: number;
  enforceBitrate?: boolean;
  crf?: number;
  preset?: string;
}

export type StudioEncoderOutcome = BitrateCapOutcome & {
  studioEncoder?: 'x264' | 'x265' | TenBitDeliveryEncoder;
  crf?: number;
  preset?: string;
};

interface ProbeFacts {
  bytes: number;
  durationS: number | null;
  fps: number | null;
  frames: number | null;
  videoCodec: string | null;
  width: number | null;
  height: number | null;
  profile: string | null;
  level: number | null;
  pixFmt: string | null;
  colorRange: string | null;
  colorSpace: string | null;
  colorPrimaries: string | null;
  colorTransfer: string | null;
  videoBps: number | null;
  totalBps: number | null;
  audio: Array<{ codec: string | null; sampleRate: number | null; channels: number | null; durationS: number | null; startS: number | null }>;
}

const MIN_CAP_BPS = 100_000;
const MAX_CAP_BPS = 200_000_000;
const MIN_ENCODE_TIMEOUT_MS = 120_000;
const MAX_ENCODE_TIMEOUT_MS = 1_800_000;
const ALLOWED_PRESETS = new Set(['ultrafast', 'superfast', 'veryfast', 'faster', 'fast', 'medium', 'slow', 'slower', 'veryslow']);

const num = (x: unknown): number | null => {
  const n = typeof x === 'string' && x.trim() === '' ? NaN : Number(x);
  return Number.isFinite(n) ? n : null;
};
const tagName = (x: unknown): string | null => (typeof x === 'string' && x !== '' && x !== 'unknown' && x !== 'unspecified' ? x : null);
const validCap = (b: unknown): b is number => typeof b === 'number' && Number.isInteger(b) && b >= MIN_CAP_BPS && b <= MAX_CAP_BPS;

async function probeMp4(filePath: string): Promise<{ ok: true; facts: ProbeFacts } | { ok: false; reason: string }> {
  const r = await runFfmpegTool('ffprobe', [
    '-v', 'error',
    '-show_entries',
    'format=duration,size,bit_rate:stream=codec_type,codec_name,profile,level,width,height,pix_fmt,color_range,color_space,color_primaries,color_transfer,sample_rate,channels,duration,start_time,bit_rate,nb_frames,r_frame_rate',
    '-of', 'json',
    resolvePath(filePath),
  ]);
  if (!r.ok) return { ok: false, reason: r.stderr.trim() || 'ffprobe could not read the file' };
  let parsed: { format?: { duration?: string; size?: string; bit_rate?: string }; streams?: Array<Record<string, unknown>> };
  try {
    parsed = JSON.parse(r.stdout);
  } catch {
    return { ok: false, reason: 'ffprobe printed invalid JSON' };
  }
  const streams = parsed.streams ?? [];
  const v = streams.find((s) => s.codec_type === 'video');
  if (!v) return { ok: false, reason: 'the file has no video stream' };
  const [n, d] = String(v.r_frame_rate ?? '0/1').split('/').map(Number);
  const fps = d ? n / d : null;
  return {
    ok: true,
    facts: {
      bytes: num(parsed.format?.size) ?? 0,
      durationS: num(parsed.format?.duration),
      fps: fps !== null && Number.isFinite(fps) && fps > 0 ? fps : null,
      frames: num(v.nb_frames),
      videoCodec: typeof v.codec_name === 'string' ? v.codec_name : null,
      width: num(v.width),
      height: num(v.height),
      profile: typeof v.profile === 'string' ? v.profile : null,
      level: num(v.level),
      pixFmt: typeof v.pix_fmt === 'string' ? v.pix_fmt : null,
      colorRange: tagName(v.color_range),
      colorSpace: tagName(v.color_space),
      colorPrimaries: tagName(v.color_primaries),
      colorTransfer: tagName(v.color_transfer),
      videoBps: num(v.bit_rate),
      totalBps: num(parsed.format?.bit_rate),
      audio: streams
        .filter((s) => s.codec_type === 'audio')
        .map((s) => ({
          codec: typeof s.codec_name === 'string' ? s.codec_name : null,
          sampleRate: num(s.sample_rate),
          channels: num(s.channels),
          durationS: num(s.duration),
          startS: num(s.start_time),
        })),
    },
  };
}

function measureBitrate(f: ProbeFacts): BitrateMeasure | null {
  if (f.videoBps && f.videoBps > 0) return { bitsPerSecond: Math.round(f.videoBps), bytes: f.bytes, basis: 'video-stream' };
  const total = f.totalBps && f.totalBps > 0 ? f.totalBps : f.durationS && f.durationS > 0 && f.bytes > 0 ? (f.bytes * 8) / f.durationS : null;
  return total ? { bitsPerSecond: Math.round(total), bytes: f.bytes, basis: 'whole-file' } : null;
}

function toDeliveredSummary(o: ProbeFacts, wantCodec: 'h264' | 'hevc'): DeliveredSummary {
  const a = o.audio[0];
  const colorTags: ColourTags = {};
  if (o.colorSpace) colorTags.space = o.colorSpace;
  if (o.colorPrimaries) colorTags.primaries = o.colorPrimaries;
  if (o.colorTransfer) colorTags.transfer = o.colorTransfer;
  return {
    container: 'mp4',
    codec: o.videoCodec === 'hevc' ? 'hevc' : wantCodec,
    profile: o.profile,
    level: o.level,
    pixelFormat: o.pixFmt,
    colorRange: o.colorRange,
    ...(Object.keys(colorTags).length ? { colorTags } : {}),
    width: o.width,
    height: o.height,
    fps: o.fps !== null ? Math.round(o.fps * 1000) / 1000 : null,
    durationS: o.durationS !== null ? Math.round(o.durationS * 1000) / 1000 : null,
    frames: o.frames,
    bytes: o.bytes,
    audio: a
      ? { codec: a.codec ?? 'unknown', sampleRate: a.sampleRate, channels: a.channels, durationS: a.durationS, startS: a.startS }
      : null,
    source: 'ffprobe on the delivered file',
  };
}

const TEN_BIT_CODECS = new Set(['hevc10', 'h265-10bit', 'hevc-10bit']);
const VAAPI_DEVICE_PATH = '/dev/dri/renderD128';

let hwProbeCached: { platform: string; encodersOut: string } | null = null;
/** Reset cached VideoToolbox / hardware HEVC availability (for unit tests). */
export function resetHardwareHevcCacheForTests(): void {
  hwProbeCached = null;
}

/** @deprecated Use `resetHardwareHevcCacheForTests` instead. */
export function resetVideoToolboxCacheForTests(): void {
  resetHardwareHevcCacheForTests();
}

/** True when `encoder` targets a GPU hardware Main10 HEVC encoder (`hevc-vt-10bit`, `hevc-nvenc-10bit`, or `hevc-vaapi-10bit`). */
export function isHardwareHevcEncoder(encoder: StudioEncoderChoice | undefined): encoder is HardwareHevcEncoderChoice {
  return encoder === 'hevc-vt-10bit' || encoder === 'hevc-nvenc-10bit' || encoder === 'hevc-vaapi-10bit';
}

/** @deprecated Use `isHardwareHevcEncoder` instead. */
export function isVideoToolboxEncoder(encoder: StudioEncoderChoice | undefined): boolean {
  return encoder === 'hevc-vt-10bit';
}

async function readFfmpegEncodersList(): Promise<string> {
  if (hwProbeCached && hwProbeCached.platform === process.platform) return hwProbeCached.encodersOut;
  const probe = await runFfmpegTool('ffmpeg', ['-hide_banner', '-encoders'], 10_000).catch(() => ({ ok: false, stdout: '', stderr: '' }));
  const encodersOut = probe.ok ? probe.stdout : '';
  hwProbeCached = { platform: process.platform, encodersOut };
  return encodersOut;
}

/** Probe whether a specific hardware HEVC encoder is supported by the host + FFmpeg. */
export async function isHardwareEncoderAvailable(encoder: HardwareHevcEncoderChoice): Promise<boolean> {
  const encodersOut = await readFfmpegEncodersList();
  if (encoder === 'hevc-vt-10bit') {
    return process.platform === 'darwin' && /\bhevc_videotoolbox\b/.test(encodersOut);
  }
  if (encoder === 'hevc-nvenc-10bit') {
    return (process.platform === 'linux' || process.platform === 'win32') && /\bhevc_nvenc\b/.test(encodersOut);
  }
  return process.platform === 'linux' && /\bhevc_vaapi\b/.test(encodersOut) && existsSync(VAAPI_DEVICE_PATH);
}

/** Probe the best hardware Main10 HEVC encoder for the current platform, or `null` to fall back to `libx265`. */
export async function probeHardwareHevcEncoder(): Promise<HardwareHevcEncoderChoice | null> {
  if (process.platform === 'darwin') {
    return (await isHardwareEncoderAvailable('hevc-vt-10bit')) ? 'hevc-vt-10bit' : null;
  }
  if (process.platform === 'win32') {
    return (await isHardwareEncoderAvailable('hevc-nvenc-10bit')) ? 'hevc-nvenc-10bit' : null;
  }
  if (process.platform === 'linux') {
    if (await isHardwareEncoderAvailable('hevc-nvenc-10bit')) return 'hevc-nvenc-10bit';
    if (await isHardwareEncoderAvailable('hevc-vaapi-10bit')) return 'hevc-vaapi-10bit';
  }
  return null;
}

/** Probe whether local FFmpeg exposes `hevc_videotoolbox` on macOS. */
export async function hasVideoToolboxHevc(): Promise<boolean> {
  return isHardwareEncoderAvailable('hevc-vt-10bit');
}

function crfToVtQuality(crf: number): number {
  return Math.max(1, Math.min(100, Math.round(100 - crf * 1.9)));
}

/** True when FFmpeg should encode 10-bit HEVC (`yuv420p10le`, `main10`). */
export function isTenBitX265(encoder: StudioEncoderChoice | undefined, codec?: string): boolean {
  if (encoder === 'x265-10bit' || isHardwareHevcEncoder(encoder)) return true;
  return encoder === 'x265' && typeof codec === 'string' && TEN_BIT_CODECS.has(codec.toLowerCase());
}

const HW_FFMPEG_NAME: Record<HardwareHevcEncoderChoice, 'hevc_videotoolbox' | 'hevc_nvenc' | 'hevc_vaapi'> = {
  'hevc-vt-10bit': 'hevc_videotoolbox',
  'hevc-nvenc-10bit': 'hevc_nvenc',
  'hevc-vaapi-10bit': 'hevc_vaapi',
};

function buildHardwareCodecVector(
  encoder: HardwareHevcEncoderChoice,
  crf: number,
  enforceBitrate: boolean | undefined,
  bitrate: number | undefined,
): { preInputArgs: string[]; codecArgs: string[]; pixFmtArgs: string[]; capFlags: string[] } {
  const hasCap = Boolean(enforceBitrate && validCap(bitrate));
  const capFlags = hasCap
    ? [
      ...(encoder !== 'hevc-vaapi-10bit' ? ['-b:v', String(bitrate)] : []),
      '-maxrate', String(bitrate), '-bufsize', String((bitrate as number) * 2),
    ]
    : [];
  if (encoder === 'hevc-vt-10bit') {
    return {
      preInputArgs: [],
      codecArgs: ['-c:v', 'hevc_videotoolbox', '-profile:v', 'main10', '-tag:v', 'hvc1', '-spatial_aq', '1', ...(hasCap ? [] : ['-q:v', String(crfToVtQuality(crf))])],
      pixFmtArgs: ['-pix_fmt', 'p010le'],
      capFlags,
    };
  }
  if (encoder === 'hevc-nvenc-10bit') {
    return {
      preInputArgs: [],
      codecArgs: ['-c:v', 'hevc_nvenc', '-profile:v', 'main10', '-tag:v', 'hvc1', '-preset', 'p4', '-rc', 'vbr', '-cq', String(crf), '-spatial-aq', '1'],
      pixFmtArgs: ['-pix_fmt', 'p010le'],
      capFlags,
    };
  }
  return {
    preInputArgs: ['-vaapi_device', VAAPI_DEVICE_PATH],
    codecArgs: ['-vf', 'format=p010,hwupload', '-c:v', 'hevc_vaapi', '-profile:v', 'main10', '-tag:v', 'hvc1', '-qp', String(crf)],
    pixFmtArgs: [],
    capFlags,
  };
}

/** Build the strict argument vector for `x264`, `x265`, `x265-10bit`, or hardware Main10 HEVC delivery encoding. Exposed for unit tests. */
export function buildStudioEncoderArgs(
  inputPath: string,
  outputPath: string,
  opts: { encoder: 'x264' | 'x265' | TenBitDeliveryEncoder; codec?: string; crf?: number; preset?: string; bitrate?: number; enforceBitrate?: boolean },
): string[] {
  const isHw = isHardwareHevcEncoder(opts.encoder);
  const tenBit = isTenBitX265(opts.encoder, opts.codec);
  const useX265 = opts.encoder === 'x265' || opts.encoder === 'x265-10bit' || isHw;
  const defaultPreset = useX265 ? 'veryfast' : 'fast';
  const preset = opts.preset && ALLOWED_PRESETS.has(opts.preset) ? opts.preset : defaultPreset;
  const defaultCrf = useX265 ? 18 : 16;
  const rawCrf = typeof opts.crf === 'number' && Number.isFinite(opts.crf) ? Math.round(opts.crf) : defaultCrf;
  const crf = Math.max(0, Math.min(51, rawCrf));

  if (isHw) {
    const hw = buildHardwareCodecVector(opts.encoder as HardwareHevcEncoderChoice, crf, opts.enforceBitrate, opts.bitrate);
    return [
      '-v', 'error',
      '-nostdin',
      '-y',
      ...hw.preInputArgs,
      '-i', resolvePath(inputPath),
      '-map', '0:v:0',
      '-map', '0:a?',
      ...hw.codecArgs,
      ...hw.pixFmtArgs,
      '-colorspace', 'bt709',
      '-color_trc', 'bt709',
      '-color_primaries', 'bt709',
      '-color_range', 'tv',
      ...hw.capFlags,
      '-c:a', 'copy',
      '-movflags', '+faststart',
      resolvePath(outputPath),
    ];
  }

  const capFlags: string[] = [];
  if (opts.enforceBitrate && validCap(opts.bitrate)) {
    capFlags.push('-maxrate', String(opts.bitrate), '-bufsize', String(opts.bitrate * 2));
  }
  const codecArgs = useX265
    ? [
      '-c:v', 'libx265',
      '-tag:v', 'hvc1',
      ...(tenBit ? ['-profile:v', 'main10'] : []),
      '-preset', preset,
      '-crf', String(crf),
      '-x265-params', 'aq-mode=3:log-level=error',
    ]
    : ['-c:v', 'libx264', '-preset', preset, '-crf', String(crf), '-x264-params', 'aq-mode=3'];
  const pixFmt = tenBit ? 'yuv420p10le' : 'yuv420p';

  return [
    '-v', 'error',
    '-nostdin',
    '-y',
    '-i', resolvePath(inputPath),
    '-map', '0:v:0',
    '-map', '0:a?',
    ...codecArgs,
    '-pix_fmt', pixFmt,
    '-colorspace', 'bt709',
    '-color_trc', 'bt709',
    '-color_primaries', 'bt709',
    '-color_range', 'tv',
    ...capFlags,
    '-c:a', 'copy',
    '-movflags', '+faststart',
    resolvePath(outputPath),
  ];
}

/**
 * Re-encode a saved MP4 with `libx264` or `libx265` via the user's FFmpeg when requested.
 * Returns `null` when `encoder` is omitted or `'browser'`.
 */
export async function reencodeWithStudioEncoder(
  filePath: string,
  format: string,
  req: StudioEncoderRequest,
): Promise<StudioEncoderOutcome | null> {
  if (!req.encoder || req.encoder === 'browser') return null;
  const encoder = req.encoder;
  const skipped = (code: BitrateCapOutcome['code'], note: string): StudioEncoderOutcome => ({
    action: 'skipped',
    code,
    studioEncoder: encoder,
    note: `FFmpeg ${encoder} encode skipped: ${note}.`,
  });
  if (format !== 'mp4') {
    return skipped('format_unsupported', `encoder "${encoder}" supports MP4 only (got ${format})`);
  }
  let tmp: string | null = null;
  try {
    if (!(await hasFfmpeg())) {
      return skipped('ffmpeg_unavailable', (await ffmpegUnavailableWhy()) ?? 'ffmpeg is unavailable');
    }
    const beforeProbe = await probeMp4(filePath);
    if (!beforeProbe.ok) {
      return skipped('file_unreadable', `ffprobe could not read the intermediate MP4 (${beforeProbe.reason})`);
    }
    const f = beforeProbe.facts;
    const before = measureBitrate(f);
    const sha = await sha256OfFile(filePath);
    const withBefore = before ? { ...before, sha256: sha.sha256 } : undefined;
    const dir = dirname(resolvePath(filePath));
    tmp = join(dir, `${basename(filePath, extname(filePath))}.${encoder}.tmp.mp4`);

    const hwEnv = (env('PINEPAPER_HEVC_HW') || '').trim().toLowerCase();
    const wantHwAuto = (hwEnv === '1' || hwEnv === 'true') && encoder === 'x265-10bit';
    let effectiveEncoder: 'x264' | 'x265' | TenBitDeliveryEncoder = encoder;
    let hwFallbackNote = '';
    if (isHardwareHevcEncoder(encoder)) {
      if (await isHardwareEncoderAvailable(encoder)) {
        effectiveEncoder = encoder;
      } else {
        effectiveEncoder = 'x265-10bit';
        hwFallbackNote = ` (${HW_FFMPEG_NAME[encoder]} unavailable; fell back to libx265 Main10)`;
      }
    } else if (wantHwAuto) {
      effectiveEncoder = (await probeHardwareHevcEncoder()) ?? 'x265-10bit';
    }

    const isHw = isHardwareHevcEncoder(effectiveEncoder);
    const tenBit = isTenBitX265(effectiveEncoder, req.codec);
    const useX265 = effectiveEncoder === 'x265' || effectiveEncoder === 'x265-10bit' || isHw;
    const defaultPreset = useX265 ? 'veryfast' : 'fast';
    const preset = req.preset && ALLOWED_PRESETS.has(req.preset) ? req.preset : defaultPreset;
    const crf = typeof req.crf === 'number' && Number.isFinite(req.crf) ? Math.max(0, Math.min(51, Math.round(req.crf))) : (useX265 ? 18 : 16);
    const timeout = Math.min(MAX_ENCODE_TIMEOUT_MS, Math.max(MIN_ENCODE_TIMEOUT_MS, MIN_ENCODE_TIMEOUT_MS + Math.round((f.durationS ?? 0) * 5000)));
    const args = buildStudioEncoderArgs(filePath, tmp, {
      encoder: effectiveEncoder,
      codec: req.codec,
      crf,
      preset,
      bitrate: req.bitrate,
      enforceBitrate: req.enforceBitrate,
    });
    const started = Date.now();
    const enc = await runFfmpegTool('ffmpeg', args, timeout);
    const elapsedMs = Date.now() - started;
    if (!enc.ok) {
      await unlink(tmp).catch(() => undefined);
      const timedOut = elapsedMs >= timeout * 0.98;
      return {
        action: 'kept-original',
        code: timedOut ? 'reencode_timeout' : 'reencode_failed',
        studioEncoder: encoder,
        before: withBefore,
        elapsedMs,
        note: `FFmpeg ${encoder} encode failed (${enc.stderr.trim().split('\n').pop() || 'no reason given'}). Delivered the browser's intermediate MP4 unchanged.`,
      };
    }

    const outProbe = await probeMp4(tmp);
    const expectedCodec = useX265 ? 'hevc' : 'h264';
    const reject = async (why: string): Promise<StudioEncoderOutcome> => {
      if (tmp) await unlink(tmp).catch(() => undefined);
      return {
        action: 'kept-original',
        code: 'reencode_rejected',
        studioEncoder: encoder,
        before: withBefore,
        elapsedMs,
        note: `FFmpeg ${encoder} output was discarded (${why}). Delivered the browser's intermediate MP4 unchanged.`,
      };
    };
    if (!outProbe.ok) return reject(`ffprobe could not read result: ${outProbe.reason}`);
    const o = outProbe.facts;
    if (o.videoCodec !== expectedCodec) return reject(`video codec was ${o.videoCodec ?? 'unknown'}, expected ${expectedCodec}`);
    if (f.width && o.width && o.width !== f.width) return reject(`width ${o.width} != ${f.width}`);
    if (f.height && o.height && o.height !== f.height) return reject(`height ${o.height} != ${f.height}`);
    if (f.frames !== null && o.frames !== null && o.frames !== f.frames) return reject(`frame count ${o.frames} != ${f.frames}`);
    if (o.bytes <= 0) return reject('empty output file');

    await rename(tmp, filePath);
    tmp = null;

    const after = measureBitrate(o);
    const mbps = (bps: number) => `${(bps / 1e6).toFixed(bps < 1e7 ? 2 : 1)} Mbps`;
    const capBps = req.enforceBitrate && validCap(req.bitrate) ? req.bitrate : undefined;
    const afterOut = after
      ? {
        ...after,
        heldCap: capBps ? after.bitsPerSecond <= capBps : true,
        overCapPercent: capBps ? Math.max(0, Math.round((after.bitsPerSecond / capBps - 1) * 1000) / 10) : 0,
      }
      : undefined;

    const encoderLabel: 'libx264' | 'libx265' | 'libx265-10bit' | 'hevc_videotoolbox' | 'hevc_nvenc' | 'hevc_vaapi' = isHw
      ? HW_FFMPEG_NAME[effectiveEncoder as HardwareHevcEncoderChoice]
      : tenBit ? 'libx265-10bit' : (useX265 ? 'libx265' : 'libx264');
    return {
      action: 'reencoded',
      code: 'reencoded',
      studioEncoder: effectiveEncoder,
      crf,
      ...(isHw ? {} : { preset }),
      ...(capBps ? { capBitsPerSecond: capBps } : {}),
      before: withBefore,
      after: afterOut,
      encoder: encoderLabel,
      delivered: toDeliveredSummary(o, expectedCodec),
      elapsedMs,
      note: isHw
        ? `Encoded with FFmpeg (${encoderLabel} HW main10, q=${effectiveEncoder === 'hevc-vt-10bit' ? crfToVtQuality(crf) : crf}, bt709/tv${capBps ? `, maxrate ${mbps(capBps)}` : ''}) -> ${(o.bytes / 1e6).toFixed(2)} MB${after ? ` (${mbps(after.bitsPerSecond)})` : ''} in ${(elapsedMs / 1000).toFixed(2)} s.`
        : `Encoded with FFmpeg (${encoderLabel}, preset ${preset}, crf ${crf}, aq-mode=3, ${tenBit ? 'yuv420p10le ' : ''}bt709/tv${capBps ? `, maxrate ${mbps(capBps)}` : ''})${hwFallbackNote} -> ${(o.bytes / 1e6).toFixed(2)} MB${after ? ` (${mbps(after.bitsPerSecond)})` : ''} in ${(elapsedMs / 1000).toFixed(2)} s.`,
    };
  } catch (e) {
    if (tmp) await unlink(tmp).catch(() => undefined);
    return {
      action: 'kept-original',
      code: 'reencode_failed',
      studioEncoder: encoder,
      note: `FFmpeg ${encoder} encode threw (${e instanceof Error ? e.message : String(e)}). Delivered the browser's intermediate MP4 unchanged.`,
    };
  }
}

export function studioEncoderFields(outcome: StudioEncoderOutcome | null): Record<string, unknown> {
  return outcome ? { studioEncoder: outcome } : {};
}

export function studioEncoderLine(outcome: StudioEncoderOutcome | null): string {
  return outcome ? `Encoder: ${outcome.note}\n` : '';
}

export interface RawYuv10BitEncodeRequest {
  width: number;
  height: number;
  fps: number;
  encoder?: TenBitDeliveryEncoder;
  crf?: number;
  preset?: string;
  bitrate?: number;
  enforceBitrate?: boolean;
}

/** Build the strict argument vector for raw `yuv420p10le` -> `libx265` Main10 or hardware Main10 (`hvc1`, BT.709) encoding. Exposed for unit tests. */
export function buildRawYuv10BitEncoderArgs(
  rawYuvPath: string,
  outputPath: string,
  opts: RawYuv10BitEncodeRequest,
): string[] {
  const isHw = isHardwareHevcEncoder(opts.encoder);
  const preset = opts.preset && ALLOWED_PRESETS.has(opts.preset) ? opts.preset : 'veryfast';
  const rawCrf = typeof opts.crf === 'number' && Number.isFinite(opts.crf) ? Math.round(opts.crf) : 18;
  const crf = Math.max(0, Math.min(51, rawCrf));

  if (isHw) {
    const hw = buildHardwareCodecVector(opts.encoder as HardwareHevcEncoderChoice, crf, opts.enforceBitrate, opts.bitrate);
    return [
      '-v', 'error',
      '-nostdin',
      '-y',
      ...hw.preInputArgs,
      '-f', 'rawvideo',
      '-pix_fmt', 'yuv420p10le',
      '-s:v', `${opts.width}x${opts.height}`,
      '-r', String(opts.fps),
      '-color_range', 'tv',
      '-colorspace', 'bt709',
      '-color_primaries', 'bt709',
      '-color_trc', 'bt709',
      '-i', resolvePath(rawYuvPath),
      ...hw.codecArgs,
      ...hw.pixFmtArgs,
      '-colorspace', 'bt709',
      '-color_trc', 'bt709',
      '-color_primaries', 'bt709',
      '-color_range', 'tv',
      ...hw.capFlags,
      '-movflags', '+faststart',
      resolvePath(outputPath),
    ];
  }

  const capFlags: string[] = [];
  if (opts.enforceBitrate && validCap(opts.bitrate)) {
    capFlags.push('-maxrate', String(opts.bitrate), '-bufsize', String(opts.bitrate * 2));
  }
  const codecArgs = [
    '-c:v', 'libx265',
    '-profile:v', 'main10',
    '-tag:v', 'hvc1',
    '-preset', preset,
    '-crf', String(crf),
    '-x265-params', 'aq-mode=3:log-level=error',
    '-pix_fmt', 'yuv420p10le',
  ];
  return [
    '-v', 'error',
    '-nostdin',
    '-y',
    '-f', 'rawvideo',
    '-pix_fmt', 'yuv420p10le',
    '-s:v', `${opts.width}x${opts.height}`,
    '-r', String(opts.fps),
    '-color_range', 'tv',
    '-colorspace', 'bt709',
    '-color_primaries', 'bt709',
    '-color_trc', 'bt709',
    '-i', resolvePath(rawYuvPath),
    ...codecArgs,
    '-colorspace', 'bt709',
    '-color_trc', 'bt709',
    '-color_primaries', 'bt709',
    '-color_range', 'tv',
    ...capFlags,
    '-movflags', '+faststart',
    resolvePath(outputPath),
  ];
}

/**
 * Encode a streamed raw `yuv420p10le` file directly into a Main10 HEVC MP4 without an 8-bit intermediate.
 */
export async function encodeRawYuv10BitToMp4(
  rawYuvPath: string,
  outputPath: string,
  req: RawYuv10BitEncodeRequest,
): Promise<StudioEncoderOutcome> {
  const requestedEncoder = req.encoder ?? 'x265-10bit';
  if (!(await hasFfmpeg())) {
    return {
      action: 'skipped',
      code: 'ffmpeg_unavailable',
      studioEncoder: requestedEncoder,
      note: `FFmpeg 10-bit encode skipped: ${(await ffmpegUnavailableWhy()) ?? 'ffmpeg is unavailable'}.`,
    };
  }
  const hwEnv = (env('PINEPAPER_HEVC_HW') || '').trim().toLowerCase();
  const wantHwAuto = (hwEnv === '1' || hwEnv === 'true') && requestedEncoder === 'x265-10bit';
  let effectiveEncoder: TenBitDeliveryEncoder = requestedEncoder;
  let hwFallbackNote = '';
  if (isHardwareHevcEncoder(requestedEncoder)) {
    if (await isHardwareEncoderAvailable(requestedEncoder)) {
      effectiveEncoder = requestedEncoder;
    } else {
      effectiveEncoder = 'x265-10bit';
      hwFallbackNote = ` (${HW_FFMPEG_NAME[requestedEncoder]} unavailable; fell back to libx265 Main10)`;
    }
  } else if (wantHwAuto) {
    effectiveEncoder = (await probeHardwareHevcEncoder()) ?? 'x265-10bit';
  }
  const isHw = isHardwareHevcEncoder(effectiveEncoder);
  const preset = req.preset && ALLOWED_PRESETS.has(req.preset) ? req.preset : 'veryfast';
  const crf = typeof req.crf === 'number' && Number.isFinite(req.crf) ? Math.max(0, Math.min(51, Math.round(req.crf))) : 18;
  const estDuration = req.fps > 0 ? Math.max(1, 5) : 5;
  const timeout = Math.min(MAX_ENCODE_TIMEOUT_MS, Math.max(MIN_ENCODE_TIMEOUT_MS, MIN_ENCODE_TIMEOUT_MS + estDuration * 5000));
  const args = buildRawYuv10BitEncoderArgs(rawYuvPath, outputPath, { ...req, encoder: effectiveEncoder });
  const started = Date.now();
  const enc = await runFfmpegTool('ffmpeg', args, timeout);
  const elapsedMs = Date.now() - started;
  if (!enc.ok) {
    await unlink(outputPath).catch(() => undefined);
    const timedOut = elapsedMs >= timeout * 0.98;
    return {
      action: 'kept-original',
      code: timedOut ? 'reencode_timeout' : 'reencode_failed',
      studioEncoder: effectiveEncoder,
      elapsedMs,
      note: `FFmpeg ${effectiveEncoder} raw YUV encode failed (${enc.stderr.trim().split('\n').pop() || 'no reason given'}).`,
    };
  }
  const outProbe = await probeMp4(outputPath);
  if (!outProbe.ok) {
    await unlink(outputPath).catch(() => undefined);
    return {
      action: 'kept-original',
      code: 'reencode_rejected',
      studioEncoder: effectiveEncoder,
      elapsedMs,
      note: `FFmpeg ${effectiveEncoder} output was discarded (ffprobe could not read result: ${outProbe.reason}).`,
    };
  }
  const o = outProbe.facts;
  if (o.videoCodec !== 'hevc' || o.bytes <= 0) {
    await unlink(outputPath).catch(() => undefined);
    return {
      action: 'kept-original',
      code: 'reencode_rejected',
      studioEncoder: effectiveEncoder,
      elapsedMs,
      note: `FFmpeg ${effectiveEncoder} output was discarded (unexpected codec ${o.videoCodec ?? 'unknown'} or empty file).`,
    };
  }
  const after = measureBitrate(o);
  const mbps = (bps: number) => `${(bps / 1e6).toFixed(bps < 1e7 ? 2 : 1)} Mbps`;
  const capBps = req.enforceBitrate && validCap(req.bitrate) ? req.bitrate : undefined;
  const afterOut = after
    ? {
      ...after,
      heldCap: capBps ? after.bitsPerSecond <= capBps : true,
      overCapPercent: capBps ? Math.max(0, Math.round((after.bitsPerSecond / capBps - 1) * 1000) / 10) : 0,
    }
    : undefined;
  const hwName = isHw ? HW_FFMPEG_NAME[effectiveEncoder as HardwareHevcEncoderChoice] : 'libx265-10bit';
  return {
    action: 'reencoded',
    code: 'reencoded',
    studioEncoder: effectiveEncoder,
    crf,
    ...(isHw ? {} : { preset }),
    ...(capBps ? { capBitsPerSecond: capBps } : {}),
    after: afterOut,
    encoder: hwName,
    delivered: toDeliveredSummary(o, 'hevc'),
    elapsedMs,
    note: isHw
      ? `Encoded directly from 10-bit GPU YUV420p10le (${hwName} HW main10, q=${effectiveEncoder === 'hevc-vt-10bit' ? crfToVtQuality(crf) : crf}, bt709/tv${capBps ? `, maxrate ${mbps(capBps)}` : ''}) -> ${(o.bytes / 1e6).toFixed(2)} MB${after ? ` (${mbps(after.bitsPerSecond)})` : ''} in ${(elapsedMs / 1000).toFixed(2)} s.`
      : `Encoded directly from 10-bit GPU YUV420p10le (libx265-10bit, main10, preset ${preset}, crf ${crf}, aq-mode=3, bt709/tv${capBps ? `, maxrate ${mbps(capBps)}` : ''})${hwFallbackNote} -> ${(o.bytes / 1e6).toFixed(2)} MB${after ? ` (${mbps(after.bitsPerSecond)})` : ''} in ${(elapsedMs / 1000).toFixed(2)} s.`,
  };
}
