/**
 * What an export wrote, as facts a caller checks instead of re-auditing frames.
 *
 * - `sha256` and `bytes` of the file ON DISK, read back after it was written: the agent compares two renders in one
 *   field, and a file that came out empty or truncated cannot report the size it was meant to have.
 * - `frameDigest`, `frames` and `unreadFrames` from the studio's own per-frame hashes (lastVideoReport.frameHashes): two
 *   H.264 files whose bytes differ still prove the same pictures when their frame digests agree.
 */
import { ffmpegAllowed, FFMPEG_HOW_TO } from '../utils/capabilities.js';
import { createHash } from 'node:crypto';
import { createReadStream, readFile } from '../utils/fs.js';
import { resolve as resolvePath } from 'node:path';
import { env } from '../utils/env.js';

/** What the file is, as the studio's encoder and muxer report it (FxTool AgentMode `probe`). */
export interface ProbeSummary {
  container: string;
  codec: string;
  width: number;
  height: number;
  fps: number | null;
  durationS: number;
  frames: number;
  audio: { codec: string; sampleRate?: number; silent?: boolean } | null;
}

/** The saved file read by ffprobe, compared field by field with the studio's summary. */
export interface ProbeCheck {
  tool: 'ffprobe' | null;
  ok?: boolean;
  mismatches?: Array<{ field: string; studio: unknown; file: unknown }>;
  file?: Record<string, unknown>;
  reason?: string;
}

export interface ExportFileReceipt {
  sha256: string;
  bytes: number;
  frameDigest?: string;
  frames?: number;
  unreadFrames?: number;
  probe?: ProbeSummary;
  probeCheck?: ProbeCheck;
  /** A GIF read back from its own bytes: frame count and the sum of its frame delays. */
  gif?: GifTiming;
}

export interface GifTiming { width: number; height: number; frames: number; durationMs: number }

/**
 * Frame count and played length of a GIF, from its bytes: one image descriptor per frame, and each frame's delay from
 * its graphic control extension (hundredths of a second). A GIF's delays are whole centiseconds, so its length can miss
 * the request by up to a frame; the studio's export result says neither, so this is the only place they are read.
 * Null for anything that is not a well-formed GIF.
 */
export function gifTiming(buf: Uint8Array): GifTiming | null {
  if (buf.length < 13 || String.fromCharCode(buf[0], buf[1], buf[2], buf[3]) !== 'GIF8') return null;
  const width = buf[6] | (buf[7] << 8);
  const height = buf[8] | (buf[9] << 8);
  let i = 13;
  if (buf[10] & 0x80) i += 3 * (1 << ((buf[10] & 7) + 1));
  let frames = 0;
  let cs = 0;
  let pendingDelay = 0;
  const skipSubBlocks = () => { while (i < buf.length) { const n = buf[i++]; if (n === 0) return true; i += n; } return false; };
  while (i < buf.length) {
    const b = buf[i++];
    if (b === 0x3b) return { width, height, frames, durationMs: cs * 10 };
    if (b === 0x21) {
      const label = buf[i++];
      if (label === 0xf9 && buf[i] === 4) pendingDelay = buf[i + 2] | (buf[i + 3] << 8);
      if (!skipSubBlocks()) return null;
    } else if (b === 0x2c) {
      if (i + 9 > buf.length) return null;
      const packed = buf[i + 8];
      i += 9;
      if (packed & 0x80) i += 3 * (1 << ((packed & 7) + 1));
      i += 1; // LZW minimum code size
      if (!skipSubBlocks()) return null;
      frames++;
      cs += pendingDelay;
      pendingDelay = 0;
    } else {
      return null;
    }
  }
  return null;
}

/** Hash a written file (streamed: a long video is never held in memory twice). */
export async function sha256OfFile(filePath: string): Promise<{ sha256: string; bytes: number }> {
  const h = createHash('sha256');
  let bytes = 0;
  await new Promise<void>((resolve, reject) => {
    createReadStream(filePath)
      .on('data', (chunk) => { h.update(chunk as Buffer); bytes += (chunk as Buffer).length; })
      .on('end', () => resolve())
      .on('error', reject);
  });
  return { sha256: h.digest('hex'), bytes };
}

/**
 * The studio's summary of a video it encoded: the result's own `probe` (a studio exporting through
 * PinePaperAgent.quickExport), else built from `video.encode` and `video.audioCodec` / `audio` (the emitted agent
 * export reads lastVideoReport directly). Null for a studio that does not report its encode.
 */
export function probeFromResult(exportResult: unknown): ProbeSummary | null {
  const r = exportResult as { probe?: unknown; video?: Record<string, unknown>; audio?: Record<string, unknown> } | null;
  if (!r || typeof r !== 'object') return null;
  if (r.probe && typeof r.probe === 'object') return r.probe as ProbeSummary;
  const enc = r.video && (r.video.encode as Record<string, unknown> | undefined);
  if (!enc || typeof enc !== 'object' || typeof enc.width !== 'number') return null;
  const ac = r.video?.audioCodec;
  const ar = r.audio;
  const audio = typeof ac === 'string' && ac !== 'none'
    ? { codec: ac, ...(ar && typeof ar.sampleRate === 'number' ? { sampleRate: ar.sampleRate } : {}), ...(ar && ar.silent === true ? { silent: true } : {}) }
    : null;
  return {
    container: String(enc.container), codec: String(enc.codec), width: enc.width as number, height: Number(enc.height),
    fps: typeof enc.fps === 'number' ? enc.fps : null, durationS: Number(enc.durationS), frames: Number(enc.frames), audio,
  };
}

let ffprobeAvailable: boolean | null = null;
/**
 * ffprobe and ffmpeg run through one of two runners with the same rules: packages/mcp-ffmpeg, which is never
 * published and only the Claude Desktop extension (.mcpb) carries, or utils/ffmpeg-runner.ts in the npm package, loaded
 * only when the user set PINEPAPER_ALLOW_FFMPEG=1. Either starts the user's own binaries from PATH; PinePaper ships no
 * FFmpeg. Otherwise the server starts no process. The runner allows only those two
 * binaries, through execFile (no shell), with the arguments array this file writes; file paths are made absolute
 * first, so none can be read as an option (a leading `-`) or an ffmpeg protocol (`concat:`, `http:`). Without it both
 * are unavailable: the receipt says the file was not read back, and a per-scene export runs whole. Turn the
 * read-back off with PINEPAPER_FFPROBE=off.
 *
 * The specifier is a variable so a bundler does not try to resolve a package that is not a dependency.
 */
export const FFMPEG_ADDON = '@pinepaper.studio/mcp-ffmpeg';
type Runner = (cmd: 'ffprobe' | 'ffmpeg', args: string[], timeout?: number) => Promise<{ ok: boolean; stdout: string; stderr: string }>;
let runner: Runner | null | undefined;
/** Tests replace the runner; undefined goes back to loading the add-on. */
export function setFfmpegRunner(r: Runner | null | undefined): void { runner = r; ffprobeAvailable = null; ffmpegAvailable = null; }
/** Tests: the runner in place now, so one that installs a fake can put back exactly what was there. */
export function currentFfmpegRunner(): Runner | null | undefined { return runner; }
async function loadRunner(): Promise<Runner | null> {
  if (runner === undefined) {
    const spec = FFMPEG_ADDON;
    try {
      const mod = (await import(spec)) as { run?: unknown };
      runner = typeof mod.run === 'function' ? (mod.run as Runner) : null;
    } catch { runner = null; }
    // The npm package: the built-in runner, loaded only when the person running the server allowed it.
    if (!runner && ffmpegAllowed()) {
      try { runner = (await import('../utils/ffmpeg-runner.js')).run as Runner; } catch { runner = null; }
    }
  }
  return runner;
}
/**
 * Why ffmpeg cannot be used right now, in the words a user can act on. Three states: not allowed (no runner), allowed
 * but not installed, ready (null).
 */
export async function ffmpegUnavailableWhy(): Promise<string | null> {
  if (!(await loadRunner())) return FFMPEG_HOW_TO;
  if (await hasFfmpeg()) return null;
  return 'this server may run FFmpeg, but no ffmpeg was found on PATH. PinePaper does not provide one: install FFmpeg yourself (ffmpeg.org or your package manager) and restart the server';
}
/** Whether this server may start ffmpeg at all: the extension's runner, or the user's PINEPAPER_ALLOW_FFMPEG=1 (the binaries may still be missing from PATH). */
export async function hasFfmpegAddon(): Promise<boolean> { return (await loadRunner()) !== null; }
async function run(cmd: 'ffprobe' | 'ffmpeg', args: string[], timeout = 30_000): Promise<{ ok: boolean; stdout: string; stderr: string }> {
  const r = await loadRunner();
  if (!r) return { ok: false, stdout: '', stderr: `${cmd} was not run: ${FFMPEG_HOW_TO}` };
  return r(cmd, args, timeout);
}

/** The same runner, for the other files that start ffmpeg or ffprobe (export-bitrate-cap.ts): one door, one set of rules. */
export const runFfmpegTool = run;

/** ffprobe's codec_name for a studio codec string (avc1.* is h264, hvc1.* / hev1.* is hevc, vp09.* is vp9). */
function codecFamily(codec: string): string {
  const c = codec.toLowerCase();
  if (c.startsWith('avc1') || c.startsWith('avc3') || c === 'h264') return 'h264';
  if (c.startsWith('vp09') || c === 'vp9') return 'vp9';
  if (c.startsWith('vp8') || c === 'vp8') return 'vp8';
  if (c.startsWith('av01') || c === 'av1') return 'av1';
  if (c.startsWith('hvc1') || c.startsWith('hev1') || c === 'hevc' || c === 'h265' || c.startsWith('hevc') || c.startsWith('h265')) return 'hevc';
  if (c.startsWith('mp4a') || c === 'aac') return 'aac';
  return c;
}

/**
 * Read the saved file with ffprobe, when it is on PATH, and compare it with the studio's summary: container, video
 * codec, size, frame rate, length (within one frame and 50 ms) and whether there is an audio track. Never throws: no
 * ffprobe, or one that cannot read the file, is said in `reason`.
 */
export async function verifyWithFfprobe(filePath: string, probe: ProbeSummary): Promise<ProbeCheck> {
  if (env('PINEPAPER_FFPROBE') === 'off') return { tool: null, reason: 'PINEPAPER_FFPROBE=off' };
  if (ffprobeAvailable === null) ffprobeAvailable = (await run('ffprobe', ['-version'])).ok;
  if (!ffprobeAvailable) {
    return { tool: null, reason: (await hasFfmpegAddon())
      ? 'ffprobe is not on PATH, so the file was not read back; the summary is what the studio encoded'
      : 'the file was not read back: the server runs ffprobe only when allowed (PINEPAPER_ALLOW_FFMPEG=1 with your own FFmpeg installed, or the Claude Desktop extension); the summary is what the studio encoded' };
  }
  const r = await run('ffprobe', ['-v', 'error', '-show_entries',
    'format=format_name,duration:stream=codec_type,codec_name,width,height,r_frame_rate,nb_frames', '-of', 'json', resolvePath(filePath)]);
  if (!r.ok) return { tool: 'ffprobe', ok: false, reason: `ffprobe could not read the file: ${r.stderr.trim() || 'no reason given'}` };
  let j: { format?: { format_name?: string; duration?: string }; streams?: Array<Record<string, unknown>> };
  try { j = JSON.parse(r.stdout); } catch { return { tool: 'ffprobe', ok: false, reason: 'ffprobe printed something that is not JSON' }; }
  const v = (j.streams ?? []).find((x) => x.codec_type === 'video');
  const a = (j.streams ?? []).find((x) => x.codec_type === 'audio');
  const [num, den] = String(v?.r_frame_rate ?? '0/1').split('/').map(Number);
  const fileFps = den ? Math.round((num / den) * 1000) / 1000 : null;
  const fileDur = j.format?.duration !== undefined ? Number(j.format.duration) : null;
  const file = {
    container: j.format?.format_name ?? null, codec: v?.codec_name ?? null, width: v?.width ?? null, height: v?.height ?? null,
    fps: fileFps, durationS: fileDur, frames: v?.nb_frames !== undefined ? Number(v.nb_frames) : null,
    audio: a ? { codec: a.codec_name ?? null } : null,
  };
  const mismatches: Array<{ field: string; studio: unknown; file: unknown }> = [];
  const formats = String(file.container ?? '').split(',');
  const wantContainer = probe.container === 'webm' ? ['webm', 'matroska'] : [probe.container, 'mov'];
  if (!formats.some((f) => wantContainer.includes(f))) mismatches.push({ field: 'container', studio: probe.container, file: file.container });
  if (codecFamily(probe.codec) !== file.codec) mismatches.push({ field: 'codec', studio: probe.codec, file: file.codec });
  if (probe.width !== file.width) mismatches.push({ field: 'width', studio: probe.width, file: file.width });
  if (probe.height !== file.height) mismatches.push({ field: 'height', studio: probe.height, file: file.height });
  if (probe.fps && fileFps && Math.abs(probe.fps - fileFps) > 0.01) mismatches.push({ field: 'fps', studio: probe.fps, file: fileFps });
  const frameS = probe.fps ? 1 / probe.fps : 0;
  if (fileDur !== null && Number.isFinite(fileDur) && Math.abs(fileDur - probe.durationS) > frameS + 0.05) {
    mismatches.push({ field: 'durationS', studio: probe.durationS, file: fileDur });
  }
  if (file.frames !== null && Number.isFinite(file.frames) && file.frames !== probe.frames) mismatches.push({ field: 'frames', studio: probe.frames, file: file.frames });
  if (!!probe.audio !== !!a) mismatches.push({ field: 'audio', studio: probe.audio ? probe.audio.codec : null, file: a ? a.codec_name : null });
  else if (probe.audio && a && codecFamily(probe.audio.codec) !== a.codec_name) mismatches.push({ field: 'audio.codec', studio: probe.audio.codec, file: a.codec_name });
  return { tool: 'ffprobe', ok: mismatches.length === 0, ...(mismatches.length ? { mismatches } : {}), file };
}

/** The receipt for an export result: the file's hash, plus the studio's frame hashes when it reported them. */
export async function exportFileReceipt(filePath: string, exportResult: unknown): Promise<ExportFileReceipt> {
  const { sha256, bytes } = await sha256OfFile(filePath);
  const out: ExportFileReceipt = { sha256, bytes };
  if (/\.gif$/i.test(filePath)) {
    const g = gifTiming(new Uint8Array(await readFile(filePath)));
    if (g) out.gif = g;
  }
  // What the file is: the studio's summary, checked against the file itself where ffprobe is on PATH.
  const probe = probeFromResult(exportResult);
  if (probe) {
    out.probe = probe;
    if (probe.container !== 'png') out.probeCheck = await verifyWithFfprobe(filePath, probe);
  }
  const r = exportResult as { video?: { frameHashes?: { digest?: unknown; count?: unknown; unread?: unknown } } } | null;
  const fh = r && r.video && r.video.frameHashes;
  if (fh && typeof fh.digest === 'string') {
    out.frameDigest = fh.digest;
    if (typeof fh.count === 'number') out.frames = fh.count;
    if (typeof fh.unread === 'number') out.unreadFrames = fh.unread;
  }
  return out;
}

/**
 * The receipt for a file that IS saved. A throw here (the hash read, ffprobe) came after a good save, and the
 * callers' catch reported it as the save failing, telling the agent to redo an export that is on disk. The
 * receipt step fails on its own instead, and the result says the file was saved without it.
 */
export async function exportFileReceiptOrReason(filePath: string, exportResult: unknown): Promise<ExportFileReceipt | { receiptError: string }> {
  try {
    return await exportFileReceipt(filePath, exportResult);
  } catch (e) {
    return { receiptError: (e instanceof Error && e.message) || 'no reason given' };
  }
}

/**
 * The GIF's own frame count and length, beside what was asked. GIF delays are whole hundredths of a second, so a
 * frame rate that does not divide 100 rounds each frame and the total can run past the request.
 */
export function gifLines(receipt: ExportFileReceipt | { receiptError: string }, requestedS?: number, renderedFrames?: unknown): string {
  if ('receiptError' in receipt || !receipt.gif) return '';
  const g = receipt.gif;
  // The studio merges a frame that repeats the one before into a longer delay, so the file can hold fewer images
  // than were rendered; both are said, so neither reads as a contradiction of the other.
  const rendered = typeof renderedFrames === 'number' && renderedFrames > g.frames ? renderedFrames : null;
  const merged = rendered === null ? '' : ` in the file (${rendered} rendered; ${rendered - g.frames} repeat${rendered - g.frames === 1 ? '' : 's'} merged into longer delays)`;
  const asked = typeof requestedS === 'number' && requestedS > 0 ? Math.round(requestedS * 1000) : null;
  const diff = asked === null ? 0 : g.durationMs - asked;
  return `GIF: ${g.frames} frame${g.frames === 1 ? '' : 's'}${merged}, ${g.durationMs} ms of frame delays${asked === null ? '' : diff === 0 ? ` (as asked)` : ` (${diff > 0 ? '+' : ''}${diff} ms against the ${asked} ms asked: GIF delays are whole hundredths of a second)`}\n`;
}

/** The line a result carries when the file was saved but its receipt could not be made. */
export function receiptErrorLine(receipt: ExportFileReceipt | { receiptError: string }): string {
  return 'receiptError' in receipt
    ? `RECEIPT: the file was saved, but it could not be hashed or read back (${receipt.receiptError}); it has no sha256 or probe.\n`
    : '';
}

/**
 * The file as ffprobe read it, when it disagrees with what the studio encoded: one line per field. A summary
 * line when they agree; nothing when there is no summary.
 */
export function probeLines(receipt: { probe?: { container: string; codec: string; width: number; height: number; fps: number | null; durationS: number; frames: number; profile?: string | null; pixelFormat?: string | null; colorRange?: string | null }; probeCheck?: { tool: string | null; ok?: boolean; mismatches?: Array<{ field: string; studio: unknown; file: unknown }>; reason?: string; comparedWith?: string } }): string {
  const p = receipt.probe;
  if (!p) return '';
  const detail = p.profile || p.pixelFormat ? ` (${[p.profile, p.pixelFormat, p.colorRange ? `color_range ${p.colorRange}` : null].filter(Boolean).join(', ')})` : '';
  const head = `Probe: ${p.container} ${p.codec}${detail} ${p.width}x${p.height}${p.fps ? ` @ ${p.fps} fps` : ''}, ${p.durationS} s, ${p.frames} frame${p.frames === 1 ? '' : 's'}`;
  const c = receipt.probeCheck;
  if (!c) return `${head}\n`;
  if (c.tool === null) return `${head} (not read back: ${c.reason})\n`;
  // After a bitrate-cap re-encode the summary above IS ffprobe's reading of the delivered file, so "agrees" is only
  // said about what was compared: the browser's summary of its own file against the delivered file.
  if (c.comparedWith) {
    if (c.ok) return `${head} (read from the delivered file by ffprobe; container, codec family, size, frame rate, length, frame count and audio codec are the same as in ${c.comparedWith})\n`;
    if (!c.mismatches?.length) return `${head}\nPROBE: ${c.reason ?? 'ffprobe could not confirm the file'}\n`;
    return `${head}\n` + c.mismatches.map((m) => `PROBE MISMATCH: ${m.field} — ${c.comparedWith} says ${JSON.stringify(m.studio)}, the delivered file reads ${JSON.stringify(m.file)}\n`).join('');
  }
  if (c.ok) return `${head} (ffprobe agrees)\n`;
  if (!c.mismatches?.length) return `${head}\nPROBE: ${c.reason ?? 'ffprobe could not confirm the file'}\n`;
  return `${head}\n` + c.mismatches.map((m) => `PROBE MISMATCH: ${m.field} — the studio encoded ${JSON.stringify(m.studio)}, ffprobe reads ${JSON.stringify(m.file)}\n`).join('');
}

/** What a finished film is heard as. */
export interface SoundReport { present: boolean | null; codec?: string }

/**
 * Whether a film has any sound: null where the studio did not say. An MP4 without sound carries a silent track, which is an
 * audio stream to every tool that reads the file, so the studio's own word for silence counts before the stream does.
 */
export function soundReport(format: string, exportResult: unknown): SoundReport | null {
  if (format !== 'mp4' && format !== 'webm') return null;
  const r = exportResult as { audio?: { silent?: unknown }; video?: { audioCodec?: unknown } } | null;
  const probe = probeFromResult(exportResult);
  if (r?.audio?.silent === true || probe?.audio?.silent === true || r?.video?.audioCodec === 'none') return { present: false };
  if (probe) return probe.audio ? { present: true, codec: probe.audio.codec } : { present: false };
  return { present: null };
}

/** The sound of a film as a line of a reply: a silent one says so, for a card without music looked like a finished one. */
export function soundLine(sound: SoundReport | null): string {
  if (!sound || sound.present === true) return '';
  return sound.present === false
    ? 'SOUND: none. Nothing in this scene makes a sound, so the film is silent. If it should have music or effects, place them with pinepaper_sound (sound: true on pinepaper_choreograph puts one on every landing) and export again.\n'
    : 'SOUND: not known, the studio did not report the audio of this film.\n';
}

let ffmpegAvailable: boolean | null = null;
/** Whether ffmpeg is on PATH (asked once). The per-scene export joins its segments with it. */
export async function hasFfmpeg(): Promise<boolean> {
  if (ffmpegAvailable === null) ffmpegAvailable = (await run('ffmpeg', ['-version'])).ok;
  return ffmpegAvailable;
}

/** The streams a segment carries, for the join's precondition: every segment must match the first. */
export async function segmentStreams(filePath: string): Promise<{ ok: boolean; signature?: string; reason?: string }> {
  const r = await run('ffprobe', ['-v', 'error', '-show_entries', 'stream=codec_type,codec_name,width,height,r_frame_rate,sample_rate,channels', '-of', 'json', resolvePath(filePath)]);
  if (!r.ok) return { ok: false, reason: r.stderr.trim() || 'ffprobe could not read it' };
  try {
    const j = JSON.parse(r.stdout) as { streams?: Array<Record<string, unknown>> };
    return { ok: true, signature: JSON.stringify((j.streams ?? []).map((x) => [x.codec_type, x.codec_name, x.width, x.height, x.r_frame_rate, x.sample_rate, x.channels])) };
  } catch { return { ok: false, reason: 'ffprobe printed something that is not JSON' }; }
}

/**
 * Join video segments end to end (ffmpeg's concat demuxer). The video is stream-copied: same encoder settings,
 * every segment starting on a keyframe. The AUDIO is re-encoded, because a copy cannot honour each segment's AAC
 * priming edit list: copied, the audio runs longer than the video, with timestamp warnings and silence at each seam;
 * decoded and re-encoded, the next scene's sound starts on the cut. The
 * list file holds absolute paths, quoted for the demuxer; -safe 0 lets it read them.
 */
export async function concatSegments(segments: string[], listFile: string, outFile: string, opts: { audio?: boolean; format?: string; videoOnly?: boolean } = {}): Promise<{ ok: boolean; reason?: string }> {
  const { writeFile } = await import('../utils/fs.js');
  const quote = (p: string) => `'${resolvePath(p).replace(/'/g, "'\\''")}'`;
  await writeFile(listFile, segments.map((p) => `file ${quote(p)}`).join('\n') + '\n', 'utf-8');
  const audio = opts.videoOnly ? ['-an'] : opts.audio ? (opts.format === 'webm' ? ['-c:a', 'libopus', '-b:a', '128k'] : ['-c:a', 'aac', '-b:a', '192k']) : [];
  const r = await run('ffmpeg', ['-v', 'error', '-y', '-f', 'concat', '-safe', '0', '-i', resolvePath(listFile), '-c:v', 'copy', ...audio,
    ...(opts.format === 'webm' ? [] : ['-movflags', '+faststart']), resolvePath(outFile)], 300_000);
  return r.ok ? { ok: true } : { ok: false, reason: r.stderr.trim() || 'ffmpeg failed with no message' };
}

/**
 * Put one audio file under a video: the video stream copied, the audio encoded for the container, cut to the
 * video's length. The per-scene export's program audio (the studio's own full-export bake) goes on this way, so a
 * cached segment never carries a level that an edit elsewhere changed, and there is no seam to hear.
 */
export async function muxAudio(videoFile: string, audioFile: string, outFile: string, opts: { format?: string; seconds: number }): Promise<{ ok: boolean; reason?: string }> {
  const codec = opts.format === 'webm' ? ['-c:a', 'libopus', '-b:a', '128k'] : ['-c:a', 'aac', '-b:a', '192k'];
  const r = await run('ffmpeg', ['-v', 'error', '-y', '-i', resolvePath(videoFile), '-i', resolvePath(audioFile), '-map', '0:v:0', '-map', '1:a:0',
    '-c:v', 'copy', ...codec, '-t', String(opts.seconds), ...(opts.format === 'webm' ? [] : ['-movflags', '+faststart']), resolvePath(outFile)], 300_000);
  return r.ok ? { ok: true } : { ok: false, reason: r.stderr.trim() || 'ffmpeg failed with no message' };
}

/** A silent stereo track under a video (48 kHz, the rate every export muxes), so a file from a silent program carries an audio track as a whole export does. */
export async function muxSilence(videoFile: string, outFile: string, opts: { format?: string; seconds: number }): Promise<{ ok: boolean; reason?: string }> {
  const codec = opts.format === 'webm' ? ['-c:a', 'libopus', '-b:a', '64k'] : ['-c:a', 'aac', '-b:a', '64k'];
  const r = await run('ffmpeg', ['-v', 'error', '-y', '-i', resolvePath(videoFile), '-f', 'lavfi', '-i', 'anullsrc=r=48000:cl=stereo', '-map', '0:v:0', '-map', '1:a:0',
    '-c:v', 'copy', ...codec, '-t', String(opts.seconds), ...(opts.format === 'webm' ? [] : ['-movflags', '+faststart']), resolvePath(outFile)], 300_000);
  return r.ok ? { ok: true } : { ok: false, reason: r.stderr.trim() || 'ffmpeg failed with no message' };
}

/**
 * AAC delivery: an MP4 whose soundtrack the browser could only encode as Opus
 * (Chromium on Linux has no AAC encoder) is re-encoded to AAC here, video stream copied, wherever ffmpeg runs (the
 * Claude Desktop extension's runner). Without ffmpeg, a share-ready request (a social platform) is refused by name
 * rather than delivered as a file WhatsApp-class players reject; any other request keeps the Opus file and says so.
 * The delivered file then has its own sha256: the studio's file hash, bitExact and provenance describe the bytes
 * before this step, and its frameHashes still describe the video (copied unchanged).
 */
export const AAC_REMUX_BITRATE = '160k';
const SHARE_READY_PLATFORMS: ReadonlySet<string> = new Set(['instagram', 'instagram-story', 'tiktok', 'twitter', 'linkedin', 'whatsapp', 'facebook']);

export function isOpusMp4(format: string, exportResult: unknown): boolean {
  if (format !== 'mp4') return false;
  const r = exportResult as { video?: { audioCodec?: unknown } } | null;
  if (typeof r?.video?.audioCodec === 'string' && r.video.audioCodec.toLowerCase() === 'opus') return true;
  const probe = probeFromResult(exportResult);
  if (probe && probe.audio && probe.audio.codec === 'opus') return true;
  try { return JSON.stringify(exportResult ?? null).includes('"audio_codec_opus"'); } catch { return false; }
}

export type AudioDelivery =
  | { action: 'none' }
  | { action: 'transcoded'; audio: { codec: 'aac'; transcodedFrom: 'opus'; bitrate: string }; preRemux: { sha256: string; bytes: number } }
  | { action: 'kept-opus'; note: string }
  | { action: 'refuse'; message: string };

export async function deliverAacIfOpus(filePath: string, format: string, exportResult: unknown, platform: string | undefined, requireAac = false): Promise<AudioDelivery> {
  if (!isOpusMp4(format, exportResult)) {
    // The studio's word is enough to act on, not enough to rest on: where AAC was demanded and the file can be
    // read, the file is asked. A studio that muxed Opus without saying so is then still re-encoded.
    if (!(requireAac && format === 'mp4' && (await hasFfmpeg()))) return { action: 'none' };
    const a = await run('ffprobe', ['-v', 'error', '-select_streams', 'a:0', '-show_entries', 'stream=codec_name', '-of', 'csv=p=0', resolvePath(filePath)]);
    if (!(a.ok && a.stdout.trim() === 'opus')) return { action: 'none' };
  }
  // An AAC soundtrack is owed either to a platform that plays nothing else or to a caller who asked for audioCodec 'aac'.
  const shareReady = requireAac || (!!platform && SHARE_READY_PLATFORMS.has(platform));
  const forWhom = !!platform && SHARE_READY_PLATFORMS.has(platform) ? platform : "audioCodec 'aac'";
  const needs = forWhom === platform ? `${platform} needs H.264 + AAC in MP4` : 'an AAC soundtrack was asked for';
  if (await hasFfmpeg()) {
    const before = await sha256OfFile(filePath);
    const tmp = filePath.replace(/\.mp4$/i, '') + '.aac-remux.mp4';
    const r = await run('ffmpeg', ['-v', 'error', '-y', '-i', resolvePath(filePath), '-map', '0', '-c:v', 'copy', '-c:a', 'aac', '-b:a', AAC_REMUX_BITRATE,
      '-movflags', '+faststart', resolvePath(tmp)], 300_000);
    if (r.ok) {
      const { rename } = await import('../utils/fs.js');
      await rename(tmp, filePath);
      return { action: 'transcoded', audio: { codec: 'aac', transcodedFrom: 'opus', bitrate: AAC_REMUX_BITRATE }, preRemux: before };
    }
    await (await import('../utils/fs.js')).unlink(tmp).catch(() => undefined);
    if (!shareReady) return { action: 'kept-opus', note: `the audio is Opus (this browser has no AAC encoder) and re-encoding it to AAC failed: ${r.stderr.trim() || 'ffmpeg gave no reason'}. The file plays in browsers; WhatsApp and many players reject it.` };
    return { action: 'refuse', message: `refused for ${forWhom}: the audio could only be Opus and re-encoding it to AAC failed (${r.stderr.trim() || 'no reason'}), and ${needs}.` };
  }
  const reason = (await ffmpegUnavailableWhy()) ?? FFMPEG_HOW_TO;
  const why = reason.charAt(0).toUpperCase() + reason.slice(1);
  if (shareReady) {
    return { action: 'refuse', message: `refused for ${forWhom}: this machine's browser has no AAC encoder (Chromium on Linux has none), so the soundtrack could only be Opus, which WhatsApp-class players reject, and this server did not re-encode it. ${why}. Otherwise export WebM (browsers play it; WhatsApp still wants H.264 + AAC in MP4), export without sound, or re-encode the file yourself: ffmpeg -i in.mp4 -c:v copy -c:a aac out.mp4.` };
  }
  return { action: 'kept-opus', note: `the audio is Opus (this browser has no AAC encoder; Chromium on Linux has none). The file plays in browsers; WhatsApp and many players reject it. The server re-encodes it to AAC when it may run FFmpeg. ${why}. Or do it yourself: ffmpeg -i in.mp4 -c:v copy -c:a aac out.mp4.` };
}

/** The eight moments of a contact sheet, as fractions of the length. */
export const CONTACT_SHEET_FRACTIONS = [0.05, 0.18, 0.31, 0.44, 0.57, 0.70, 0.83, 0.95] as const;

/**
 * Render a 4x2 contact sheet (8 evenly sampled frames scaled to 400px wide each) from a video file.
 * Runs exclusively through this module's lazy FFmpeg runner behind PINEPAPER_ALLOW_FFMPEG / mcp-ffmpeg.
 */
export async function createVideoContactSheet(
  videoPath: string,
  sheetPath: string,
  durationSec = 4,
): Promise<{ ok: true; sheetPath: string } | { ok: false; reason: string }> {
  if (!(await hasFfmpeg())) {
    return { ok: false, reason: (await ffmpegUnavailableWhy()) ?? FFMPEG_HOW_TO };
  }
  const { dirname } = await import('node:path');
  const { mkdirSync } = await import('../utils/fs.js');
  const d = Number.isFinite(durationSec) && durationSec > 0 ? durationSec : 4;
  const times = CONTACT_SHEET_FRACTIONS.map((f) => Math.max(0, d * f).toFixed(3));
  const absVideo = resolvePath(videoPath);
  const absSheet = resolvePath(sheetPath);
  mkdirSync(dirname(absSheet), { recursive: true });
  const r = await run('ffmpeg', [
    '-y',
    ...times.flatMap((t) => ['-ss', t, '-i', absVideo]),
    '-filter_complex',
    '[0:v]scale=400:-2[a];[1:v]scale=400:-2[b];[2:v]scale=400:-2[c];[3:v]scale=400:-2[d];[4:v]scale=400:-2[e];[5:v]scale=400:-2[f];[6:v]scale=400:-2[g];[7:v]scale=400:-2[h];[a][b][c][d]hstack=inputs=4[top];[e][f][g][h]hstack=inputs=4[bot];[top][bot]vstack=inputs=2',
    '-frames:v', '1',
    absSheet,
  ], 30_000);
  if (!r.ok) {
    return { ok: false, reason: r.stderr.trim() || 'ffmpeg contact sheet generation failed' };
  }
  return { ok: true, sheetPath: absSheet };
}
