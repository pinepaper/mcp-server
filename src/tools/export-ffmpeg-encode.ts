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
  /**
   * A 10-bit request only: bits per sample of the delivered file and of the picture the encoder read (the browser's
   * intermediate MP4, or 10 for raw 10-bit frames), from ffprobe. `delivered` is null when no file was delivered.
   */
  bitDepth?: { asked: 10; delivered: number | null; source: number | null };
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
/** How long the one-frame test encode of a hardware encoder may take before the encoder is taken as unusable. */
const HW_TRIAL_TIMEOUT_MS = 15_000;

let hwProbeCached: { platform: string; encodersOut: string } | null = null;
let hwTrialCache = new Map<string, Promise<HardwareStatus>>();
/** Reset cached VideoToolbox / hardware HEVC availability (for unit tests). */
export function resetHardwareHevcCacheForTests(): void {
  hwProbeCached = null;
  hwTrialCache = new Map();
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

/** Whether a hardware encoder can be used here; `why` is set when FFmpeg lists it but it could not encode a test frame. */
type HardwareStatus = { ok: true } | { ok: false; why?: string };

/**
 * The first line of FFmpeg's error output, which names the cause ("Cannot load libcuda.so.1", "Unknown encoder
 * 'libx265'"); the last line is usually a consequence ("Nothing was written into output file"). The pointer address in
 * a `[hevc_nvenc @ 0x...]` prefix is dropped.
 */
function ffmpegReason(stderr: string): string {
  const line = stderr.split('\n').map((l) => l.trim()).find((l) => l !== '');
  return line ? line.replace(/ @ 0x[0-9a-f]+\]/i, ']') : 'no reason given';
}

/**
 * The one-frame test encode that decides whether a listed NVENC or VA-API encoder works on this machine: the codec
 * settings of a real encode (Main 10 from 10-bit input), one black frame made by FFmpeg's own `color` source, written
 * to the null muxer. No file is read or written. Exposed for unit tests.
 */
export function buildHardwareTrialArgs(encoder: 'hevc-nvenc-10bit' | 'hevc-vaapi-10bit'): string[] {
  const hw = buildHardwareCodecVector(encoder, 18, false, undefined);
  // VA-API converts and uploads in a filter (`-vf format=p010,hwupload`): here that chain follows the source in one graph.
  const vf = hw.codecArgs.indexOf('-vf');
  const chain = vf >= 0 ? `,${hw.codecArgs[vf + 1]}` : '';
  const codecArgs = vf >= 0 ? [...hw.codecArgs.slice(0, vf), ...hw.codecArgs.slice(vf + 2)] : hw.codecArgs;
  return [
    '-v', 'error',
    '-nostdin',
    ...hw.preInputArgs,
    '-filter_complex', `color=c=black:s=256x256:r=30${chain}`,
    '-frames:v', '1',
    ...codecArgs,
    ...hw.pixFmtArgs,
    '-f', 'null',
    '-',
  ];
}

/** Run the one-frame test encode once per process and encoder (concurrent callers share the run). */
function hardwareTrial(encoder: 'hevc-nvenc-10bit' | 'hevc-vaapi-10bit'): Promise<HardwareStatus> {
  const key = `${process.platform}|${encoder}`;
  let trial = hwTrialCache.get(key);
  if (!trial) {
    trial = runFfmpegTool('ffmpeg', buildHardwareTrialArgs(encoder), HW_TRIAL_TIMEOUT_MS)
      .then((r): HardwareStatus => (r.ok ? { ok: true } : { ok: false, why: `a one-frame test encode failed: ${ffmpegReason(r.stderr)}` }))
      .catch((e: unknown): HardwareStatus => ({ ok: false, why: `a one-frame test encode failed: ${e instanceof Error ? e.message : String(e)}` }));
    hwTrialCache.set(key, trial);
  }
  return trial;
}

/**
 * Whether a hardware HEVC encoder can be used here. FFmpeg lists `hevc_nvenc` and `hevc_vaapi` whenever it was built
 * with them, whether or not the machine has the GPU or driver behind them, so a listed NVENC or VA-API encoder is
 * chosen only after it encodes a test frame here. VideoToolbox is taken from the list on macOS.
 */
async function hardwareEncoderStatus(encoder: HardwareHevcEncoderChoice): Promise<HardwareStatus> {
  const encodersOut = await readFfmpegEncodersList();
  if (encoder === 'hevc-vt-10bit') {
    return process.platform === 'darwin' && /\bhevc_videotoolbox\b/.test(encodersOut) ? { ok: true } : { ok: false };
  }
  if (encoder === 'hevc-nvenc-10bit') {
    if (!((process.platform === 'linux' || process.platform === 'win32') && /\bhevc_nvenc\b/.test(encodersOut))) return { ok: false };
    return hardwareTrial(encoder);
  }
  if (!(process.platform === 'linux' && /\bhevc_vaapi\b/.test(encodersOut) && existsSync(VAAPI_DEVICE_PATH))) return { ok: false };
  return hardwareTrial(encoder);
}

/** Whether a hardware HEVC encoder can be used here: listed by FFmpeg on its platform and, for NVENC and VA-API, able to encode a test frame on this machine. */
export async function isHardwareEncoderAvailable(encoder: HardwareHevcEncoderChoice): Promise<boolean> {
  return (await hardwareEncoderStatus(encoder)).ok;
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

/** Bits per sample of an FFmpeg pixel format (`yuv420p` 8, `yuv420p10le` and `p010le` 10), or null when there is none. */
function pixelFormatBitDepth(pixFmt: string | null): number | null {
  if (!pixFmt) return null;
  const semiPlanar = /^p[0-4](\d\d)(?:le|be)?$/.exec(pixFmt);
  if (semiPlanar) return Number(semiPlanar[1]);
  const deep = /(\d+)(?:le|be)$/.exec(pixFmt);
  const n = deep ? Number(deep[1]) : 8;
  return n >= 9 && n <= 16 ? n : 8;
}

const CODEC_NAMES: Record<string, string> = { h264: 'H.264', hevc: 'HEVC', av1: 'AV1', vp9: 'VP9' };

/** A video stream in plain words, from ffprobe: "8-bit H.264 (High, yuv420p)". */
function describeVideo(v: ProbeFacts): string {
  const depth = pixelFormatBitDepth(v.pixFmt);
  const codec = v.videoCodec ? (CODEC_NAMES[v.videoCodec] ?? v.videoCodec) : 'video of an unknown codec';
  const detail = [v.profile, v.pixFmt].filter(Boolean).join(', ');
  return `${depth !== null ? `${depth}-bit ` : ''}${codec}${detail ? ` (${detail})` : ''}`;
}

/** Why a file asked to be 10-bit HEVC is not one (null when it is): its codec, profile and pixel format, from ffprobe. */
function notTenBit(o: ProbeFacts): string | null {
  const depth = pixelFormatBitDepth(o.pixFmt);
  const tenBitProfile = o.profile === null || /\b10\b|rext/i.test(o.profile);
  return o.videoCodec === 'hevc' && depth !== null && depth >= 10 && tenBitProfile ? null : `the file is ${describeVideo(o)}, not 10-bit Main 10`;
}

/** The sentence a 10-bit file made from an 8-bit picture carries: what it holds, and how to get true 10-bit. */
function eightBitSourceNote(source: ProbeFacts): string {
  return ` The source was the browser's ${describeVideo(source)} intermediate, so this Main 10 file carries ${pixelFormatBitDepth(source.pixFmt)}-bit source precision. For true 10-bit, export with bitDepth: 10 (CLI: --bit-depth 10), which streams 10-bit frames from the studio for a scene without sound.`;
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

type DeliveryEncoder = 'x264' | 'x265' | TenBitDeliveryEncoder;

/** One FFmpeg encode, with its output read back and checked: the file, or why it was not kept (its output removed). */
type EncodeAttempt =
  | { ok: true; facts: ProbeFacts; elapsedMs: number }
  | { ok: false; code: 'reencode_failed' | 'reencode_timeout' | 'reencode_rejected'; text: string; elapsedMs: number };

/**
 * Encode with `choice`. A hardware encoder that fails here, or makes a file that is not 10-bit, is followed by one more
 * encode with libx265 Main 10 (where this FFmpeg has no libx265, that encode fails and says so).
 */
async function encodeWithSoftwareFallback<C extends DeliveryEncoder>(
  choice: C,
  attempt: (c: C | 'x265-10bit') => Promise<EncodeAttempt>,
): Promise<{ result: EncodeAttempt; used: C | 'x265-10bit'; elapsedMs: number; hardwareFailure?: string }> {
  const first = await attempt(choice);
  if (first.ok || !isHardwareHevcEncoder(choice)) return { result: first, used: choice, elapsedMs: first.elapsedMs };
  const second = await attempt('x265-10bit');
  return { result: second, used: 'x265-10bit', elapsedMs: first.elapsedMs + second.elapsedMs, hardwareFailure: first.text };
}

/** For a 10-bit request that kept the browser's file: what that file is, said plainly. */
function keptFileNote(v: ProbeFacts): string {
  const depth = pixelFormatBitDepth(v.pixFmt);
  return depth !== null && depth >= 10 ? ` That file is ${describeVideo(v)}.` : ` NOT 10-BIT: that file is ${describeVideo(v)}.`;
}

/**
 * Re-encode a saved MP4 with `libx264` or `libx265` via the user's FFmpeg when requested.
 * Returns `null` when `encoder` is omitted or `'browser'`.
 *
 * A 10-bit request is delivered as 10-bit only when ffprobe reads the encoded file as HEVC with a Main 10 profile and a
 * 10-bit pixel format. A hardware encoder that fails, or makes anything else, is followed by libx265 Main 10; when no
 * 10-bit file can be made, the browser's file stays and the note says what it is.
 */
export async function reencodeWithStudioEncoder(
  filePath: string,
  format: string,
  req: StudioEncoderRequest,
): Promise<StudioEncoderOutcome | null> {
  if (!req.encoder || req.encoder === 'browser') return null;
  const encoder = req.encoder;
  const tenBit = isTenBitX265(encoder, req.codec);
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
  let intermediate: ProbeFacts | null = null;
  try {
    if (!(await hasFfmpeg())) {
      return skipped('ffmpeg_unavailable', (await ffmpegUnavailableWhy()) ?? 'ffmpeg is unavailable');
    }
    const beforeProbe = await probeMp4(filePath);
    if (!beforeProbe.ok) {
      return skipped('file_unreadable', `ffprobe could not read the intermediate MP4 (${beforeProbe.reason})`);
    }
    const f = beforeProbe.facts;
    intermediate = f;
    const before = measureBitrate(f);
    const sha = await sha256OfFile(filePath);
    const withBefore = before ? { ...before, sha256: sha.sha256 } : undefined;
    const dir = dirname(resolvePath(filePath));
    const work = join(dir, `${basename(filePath, extname(filePath))}.${encoder}.tmp.mp4`);
    tmp = work;

    const hwEnv = (env('PINEPAPER_HEVC_HW') || '').trim().toLowerCase();
    const wantHwAuto = (hwEnv === '1' || hwEnv === 'true') && encoder === 'x265-10bit';
    let effectiveEncoder: DeliveryEncoder = encoder;
    let hwFallbackNote = '';
    if (isHardwareHevcEncoder(encoder)) {
      const hw = await hardwareEncoderStatus(encoder);
      if (hw.ok) {
        effectiveEncoder = encoder;
      } else {
        effectiveEncoder = 'x265-10bit';
        hwFallbackNote = ` (${HW_FFMPEG_NAME[encoder]} unavailable${hw.why ? `: ${hw.why}` : ''}; fell back to libx265 Main10)`;
      }
    } else if (wantHwAuto) {
      effectiveEncoder = (await probeHardwareHevcEncoder()) ?? 'x265-10bit';
    }

    // A hardware encoder and its libx265 fallback share these: both are HEVC, with the same CRF and preset defaults.
    const useX265 = effectiveEncoder === 'x265' || effectiveEncoder === 'x265-10bit' || isHardwareHevcEncoder(effectiveEncoder);
    const defaultPreset = useX265 ? 'veryfast' : 'fast';
    const preset = req.preset && ALLOWED_PRESETS.has(req.preset) ? req.preset : defaultPreset;
    const crf = typeof req.crf === 'number' && Number.isFinite(req.crf) ? Math.max(0, Math.min(51, Math.round(req.crf))) : (useX265 ? 18 : 16);
    const timeout = Math.min(MAX_ENCODE_TIMEOUT_MS, Math.max(MIN_ENCODE_TIMEOUT_MS, MIN_ENCODE_TIMEOUT_MS + Math.round((f.durationS ?? 0) * 5000)));
    const expectedCodec = useX265 ? 'hevc' : 'h264';

    const attempt = async (choice: DeliveryEncoder): Promise<EncodeAttempt> => {
      const args = buildStudioEncoderArgs(filePath, work, {
        encoder: choice,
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
        await unlink(work).catch(() => undefined);
        return { ok: false, code: elapsedMs >= timeout * 0.98 ? 'reencode_timeout' : 'reencode_failed', text: `FFmpeg ${choice} encode failed (${ffmpegReason(enc.stderr)})`, elapsedMs };
      }
      const discard = async (why: string): Promise<EncodeAttempt> => {
        await unlink(work).catch(() => undefined);
        return { ok: false, code: 'reencode_rejected', text: `FFmpeg ${choice} output was discarded (${why})`, elapsedMs };
      };
      const outProbe = await probeMp4(work);
      if (!outProbe.ok) return discard(`ffprobe could not read result: ${outProbe.reason}`);
      const o = outProbe.facts;
      if (o.videoCodec !== expectedCodec) return discard(`video codec was ${o.videoCodec ?? 'unknown'}, expected ${expectedCodec}`);
      if (f.width && o.width && o.width !== f.width) return discard(`width ${o.width} != ${f.width}`);
      if (f.height && o.height && o.height !== f.height) return discard(`height ${o.height} != ${f.height}`);
      if (f.frames !== null && o.frames !== null && o.frames !== f.frames) return discard(`frame count ${o.frames} != ${f.frames}`);
      if (o.bytes <= 0) return discard('empty output file');
      const notTen = tenBit ? notTenBit(o) : null;
      if (notTen) return discard(notTen);
      return { ok: true, facts: o, elapsedMs };
    };

    const run = await encodeWithSoftwareFallback<DeliveryEncoder>(effectiveEncoder, attempt);
    const elapsedMs = run.elapsedMs;
    if (run.hardwareFailure) hwFallbackNote = ` (${run.hardwareFailure}; fell back to libx265 Main10)`;
    const sourceDepth = pixelFormatBitDepth(f.pixFmt);
    if (!run.result.ok) {
      const failed = run.result;
      tmp = null;
      return {
        action: 'kept-original',
        code: failed.code,
        studioEncoder: encoder,
        before: withBefore,
        elapsedMs,
        ...(tenBit ? { bitDepth: { asked: 10 as const, delivered: sourceDepth, source: sourceDepth } } : {}),
        note: `${run.hardwareFailure ? `${run.hardwareFailure}; ${failed.text}` : `${failed.text}${hwFallbackNote}`}. Delivered the browser's intermediate MP4 unchanged.${tenBit ? keptFileNote(f) : ''}`,
      };
    }
    effectiveEncoder = run.used;
    const o = run.result.facts;

    await rename(work, filePath);
    tmp = null;

    const isHw = isHardwareHevcEncoder(effectiveEncoder);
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
    // A Main 10 file encoded from the browser's 8-bit intermediate holds 8-bit picture detail: said, with the way to 10-bit.
    const sourceNote = tenBit && sourceDepth !== null && sourceDepth < 10 ? eightBitSourceNote(f) : '';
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
      ...(tenBit ? { bitDepth: { asked: 10 as const, delivered: pixelFormatBitDepth(o.pixFmt), source: sourceDepth } } : {}),
      elapsedMs,
      note: (isHw
        ? `Encoded with FFmpeg (${encoderLabel} HW main10, q=${effectiveEncoder === 'hevc-vt-10bit' ? crfToVtQuality(crf) : crf}, bt709/tv${capBps ? `, maxrate ${mbps(capBps)}` : ''}) -> ${(o.bytes / 1e6).toFixed(2)} MB${after ? ` (${mbps(after.bitsPerSecond)})` : ''} in ${(elapsedMs / 1000).toFixed(2)} s.`
        : `Encoded with FFmpeg (${encoderLabel}, preset ${preset}, crf ${crf}, aq-mode=3, ${tenBit ? 'yuv420p10le ' : ''}bt709/tv${capBps ? `, maxrate ${mbps(capBps)}` : ''})${hwFallbackNote} -> ${(o.bytes / 1e6).toFixed(2)} MB${after ? ` (${mbps(after.bitsPerSecond)})` : ''} in ${(elapsedMs / 1000).toFixed(2)} s.`)
        + sourceNote,
    };
  } catch (e) {
    if (tmp) await unlink(tmp).catch(() => undefined);
    return {
      action: 'kept-original',
      code: 'reencode_failed',
      studioEncoder: encoder,
      note: `FFmpeg ${encoder} encode threw (${e instanceof Error ? e.message : String(e)}). Delivered the browser's intermediate MP4 unchanged.${tenBit && intermediate ? keptFileNote(intermediate) : ''}`,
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
 *
 * The file is kept only when ffprobe reads it as 10-bit HEVC (Main 10, a 10-bit pixel format). A hardware encoder that
 * fails, or makes anything else, is followed by libx265 Main 10; when no 10-bit file can be made, nothing is kept.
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
    const hw = await hardwareEncoderStatus(requestedEncoder);
    if (hw.ok) {
      effectiveEncoder = requestedEncoder;
    } else {
      effectiveEncoder = 'x265-10bit';
      hwFallbackNote = ` (${HW_FFMPEG_NAME[requestedEncoder]} unavailable${hw.why ? `: ${hw.why}` : ''}; fell back to libx265 Main10)`;
    }
  } else if (wantHwAuto) {
    effectiveEncoder = (await probeHardwareHevcEncoder()) ?? 'x265-10bit';
  }
  const preset = req.preset && ALLOWED_PRESETS.has(req.preset) ? req.preset : 'veryfast';
  const crf = typeof req.crf === 'number' && Number.isFinite(req.crf) ? Math.max(0, Math.min(51, Math.round(req.crf))) : 18;
  const estDuration = req.fps > 0 ? Math.max(1, 5) : 5;
  const timeout = Math.min(MAX_ENCODE_TIMEOUT_MS, Math.max(MIN_ENCODE_TIMEOUT_MS, MIN_ENCODE_TIMEOUT_MS + estDuration * 5000));

  const attempt = async (choice: TenBitDeliveryEncoder): Promise<EncodeAttempt> => {
    const args = buildRawYuv10BitEncoderArgs(rawYuvPath, outputPath, { ...req, encoder: choice });
    const started = Date.now();
    const enc = await runFfmpegTool('ffmpeg', args, timeout);
    const elapsedMs = Date.now() - started;
    if (!enc.ok) {
      await unlink(outputPath).catch(() => undefined);
      return { ok: false, code: elapsedMs >= timeout * 0.98 ? 'reencode_timeout' : 'reencode_failed', text: `FFmpeg ${choice} raw YUV encode failed (${ffmpegReason(enc.stderr)})`, elapsedMs };
    }
    const discard = async (why: string): Promise<EncodeAttempt> => {
      await unlink(outputPath).catch(() => undefined);
      return { ok: false, code: 'reencode_rejected', text: `FFmpeg ${choice} output was discarded (${why})`, elapsedMs };
    };
    const outProbe = await probeMp4(outputPath);
    if (!outProbe.ok) return discard(`ffprobe could not read result: ${outProbe.reason}`);
    const o = outProbe.facts;
    if (o.videoCodec !== 'hevc' || o.bytes <= 0) return discard(`unexpected codec ${o.videoCodec ?? 'unknown'} or empty file`);
    const notTen = notTenBit(o);
    if (notTen) return discard(notTen);
    return { ok: true, facts: o, elapsedMs };
  };

  const run = await encodeWithSoftwareFallback<TenBitDeliveryEncoder>(effectiveEncoder, attempt);
  const elapsedMs = run.elapsedMs;
  if (run.hardwareFailure) hwFallbackNote = ` (${run.hardwareFailure}; fell back to libx265 Main10)`;
  if (!run.result.ok) {
    return {
      action: 'kept-original',
      code: run.result.code,
      studioEncoder: run.used,
      elapsedMs,
      bitDepth: { asked: 10, delivered: null, source: 10 },
      note: `${run.hardwareFailure ? `${run.hardwareFailure}; ${run.result.text}` : `${run.result.text}${hwFallbackNote}`}.`,
    };
  }
  effectiveEncoder = run.used;
  const o = run.result.facts;
  const isHw = isHardwareHevcEncoder(effectiveEncoder);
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
    bitDepth: { asked: 10, delivered: pixelFormatBitDepth(o.pixFmt), source: 10 },
    elapsedMs,
    note: isHw
      ? `Encoded directly from 10-bit GPU YUV420p10le (${hwName} HW main10, q=${effectiveEncoder === 'hevc-vt-10bit' ? crfToVtQuality(crf) : crf}, bt709/tv${capBps ? `, maxrate ${mbps(capBps)}` : ''}) -> ${(o.bytes / 1e6).toFixed(2)} MB${after ? ` (${mbps(after.bitsPerSecond)})` : ''} in ${(elapsedMs / 1000).toFixed(2)} s.`
      : `Encoded directly from 10-bit GPU YUV420p10le (libx265-10bit, main10, preset ${preset}, crf ${crf}, aq-mode=3, bt709/tv${capBps ? `, maxrate ${mbps(capBps)}` : ''})${hwFallbackNote} -> ${(o.bytes / 1e6).toFixed(2)} MB${after ? ` (${mbps(after.bitsPerSecond)})` : ''} in ${(elapsedMs / 1000).toFixed(2)} s.`,
  };
}
