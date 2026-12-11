import { afterEach, describe, expect, it } from 'bun:test';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { AgentExportInputSchema } from '../../types/schemas.js';
import * as encodeModule from '../../tools/export-ffmpeg-encode.js';
import {
  buildRawYuv10BitEncoderArgs,
  buildStudioEncoderArgs,
  encodeRawYuv10BitToMp4,
  isHardwareEncoderAvailable,
  isTenBitX265,
  probeHardwareHevcEncoder,
  reencodeWithStudioEncoder,
  resetHardwareHevcCacheForTests,
  resetVideoToolboxCacheForTests,
  studioEncoderLine,
} from '../../tools/export-ffmpeg-encode.js';
import { currentFfmpegRunner, setFfmpegRunner } from '../../tools/export-file-receipt.js';

const tempDirs: string[] = [];
const prevRunner = currentFfmpegRunner();

function makeTempDir(): string {
  const dir = mkdtempSync(join(tmpdir(), 'pp-enc-test-'));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  setFfmpegRunner(prevRunner);
  resetVideoToolboxCacheForTests();
  resetHardwareHevcCacheForTests();
  while (tempDirs.length) rmSync(tempDirs.pop()!, { recursive: true, force: true });
});

describe('export-ffmpeg-encode', () => {
  it('validates encoder enum and rejects non-MP4 formats in AgentExportInputSchema', () => {
    expect(AgentExportInputSchema.safeParse({ format: 'mp4', encoder: 'x264' }).success).toBe(true);
    expect(AgentExportInputSchema.safeParse({ format: 'mp4', encoder: 'x265' }).success).toBe(true);
    expect(AgentExportInputSchema.safeParse({ format: 'mp4', encoder: 'x265-10bit' }).success).toBe(true);
    expect(AgentExportInputSchema.safeParse({ format: 'mp4', encoder: 'browser' }).success).toBe(true);
    const pngFail = AgentExportInputSchema.safeParse({ format: 'png', encoder: 'x264' });
    expect(pngFail.success).toBe(false);
    const webmFail = AgentExportInputSchema.safeParse({ format: 'webm', encoder: 'x265' });
    expect(webmFail.success).toBe(false);
  });

  it('builds strict x264 and x265 ffmpeg arguments with BT.709 tags and aq-mode=3', () => {
    const x264Args = buildStudioEncoderArgs('/tmp/in.mp4', '/tmp/out.mp4', {
      encoder: 'x264',
      bitrate: 8_000_000,
      enforceBitrate: true,
    });
    expect(x264Args).toContain('libx264');
    expect(x264Args).toContain('aq-mode=3');
    expect(x264Args).toContain('bt709');
    expect(x264Args).toContain('tv');
    expect(x264Args).toContain('-maxrate');
    expect(x264Args).toContain('8000000');
    expect(x264Args).toContain('16000000');

    const x265Args = buildStudioEncoderArgs('/tmp/in.mp4', '/tmp/out.mp4', { encoder: 'x265' });
    expect(x265Args).toContain('libx265');
    expect(x265Args).toContain('hvc1');
    expect(x265Args).toContain('aq-mode=3:log-level=error');
    expect(x265Args).toContain('bt709');
    expect(x265Args).toContain('yuv420p');

    const x265TenBitArgs = buildStudioEncoderArgs('/tmp/in.mp4', '/tmp/out.mp4', { encoder: 'x265-10bit' });
    expect(x265TenBitArgs).toContain('libx265');
    expect(x265TenBitArgs).toContain('main10');
    expect(x265TenBitArgs).toContain('yuv420p10le');

    const x265WithHevc10Args = buildStudioEncoderArgs('/tmp/in.mp4', '/tmp/out.mp4', { encoder: 'x265', codec: 'hevc10' });
    expect(x265WithHevc10Args).toContain('main10');
    expect(x265WithHevc10Args).toContain('yuv420p10le');
  });

  it('skips when ffmpeg is unavailable instead of throwing', async () => {
    setFfmpegRunner(null);
    const dir = makeTempDir();
    const mp4 = join(dir, 'sample.mp4');
    writeFileSync(mp4, 'browser-bytes');
    const out = await reencodeWithStudioEncoder(mp4, 'mp4', { encoder: 'x264' });
    expect(out?.action).toBe('skipped');
    expect(out?.code).toBe('ffmpeg_unavailable');
    expect(readFileSync(mp4, 'utf8')).toBe('browser-bytes');
  });

  it('re-encodes via mocked runner and swaps atomically when probe validates', async () => {
    const dir = makeTempDir();
    const mp4 = join(dir, 'clip.mp4');
    writeFileSync(mp4, 'intermediate-mp4');

    const calls: Array<{ cmd: string; args: string[] }> = [];
    setFfmpegRunner(async (cmd, args) => {
      calls.push({ cmd, args });
      if (cmd === 'ffmpeg' && args[0] === '-version') {
        return { ok: true, stdout: 'ffmpeg version 9.1', stderr: '' };
      }
      if (cmd === 'ffprobe') {
        const target = args[args.length - 1]!;
        const isOut = target.includes('.x264.tmp.mp4');
        return {
          ok: true,
          stdout: JSON.stringify({
            format: { duration: '6.0', size: isOut ? '5400000' : '12000000', bit_rate: isOut ? '7200000' : '16000000' },
            streams: [{
              codec_type: 'video',
              codec_name: 'h264',
              profile: 'High',
              level: 40,
              width: 1920,
              height: 1080,
              pix_fmt: 'yuv420p',
              color_range: 'tv',
              color_space: 'bt709',
              color_primaries: 'bt709',
              color_transfer: 'bt709',
              nb_frames: '180',
              r_frame_rate: '30/1',
              bit_rate: isOut ? '7200000' : '16000000',
            }],
          }),
          stderr: '',
        };
      }
      if (cmd === 'ffmpeg') {
        const outPath = args[args.length - 1]!;
        writeFileSync(outPath, 'encoded-x264-bytes');
        return { ok: true, stdout: '', stderr: '' };
      }
      return { ok: false, stdout: '', stderr: 'unexpected' };
    });

    const outcome = await reencodeWithStudioEncoder(mp4, 'mp4', { encoder: 'x264' });
    expect(outcome?.action).toBe('reencoded');
    expect(outcome?.encoder).toBe('libx264');
    expect(outcome?.delivered?.codec).toBe('h264');
    expect(outcome?.delivered?.colorTags?.space).toBe('bt709');
    expect(readFileSync(mp4, 'utf8')).toBe('encoded-x264-bytes');
    expect(calls.some((c) => c.cmd === 'ffmpeg' && c.args.includes('libx264'))).toBe(true);
  });

  it('validates bitDepth 8|10 for mp4 and builds strict raw yuv420p10le libx265 Main10 args', async () => {
    expect(AgentExportInputSchema.safeParse({ format: 'mp4', encoder: 'x265-10bit', bitDepth: 10 }).success).toBe(true);
    expect(AgentExportInputSchema.safeParse({ format: 'mp4', codec: 'hevc10', bitDepth: 10 }).success).toBe(true);
    expect(AgentExportInputSchema.safeParse({ format: 'mp4', encoder: 'x264', bitDepth: 10 }).success).toBe(false);
    expect(AgentExportInputSchema.safeParse({ format: 'mp4', bitDepth: 32 }).success).toBe(false);
    expect(AgentExportInputSchema.safeParse({ format: 'wav', bitDepth: 10 }).success).toBe(false);

    const rawArgs = buildRawYuv10BitEncoderArgs('/tmp/in.yuv', '/tmp/out.mp4', {
      width: 1920,
      height: 1080,
      fps: 30,
      bitrate: 12_000_000,
      enforceBitrate: true,
    });
    expect(rawArgs).toContain('rawvideo');
    expect(rawArgs).toContain('yuv420p10le');
    expect(rawArgs).toContain('1920x1080');
    expect(rawArgs).toContain('libx265');
    expect(rawArgs).toContain('main10');
    expect(rawArgs).toContain('hvc1');
    expect(rawArgs).toContain('bt709');
    expect(rawArgs).toContain('+faststart');
    expect(rawArgs).toContain('12000000');

    // Mocked end-to-end encodeRawYuv10BitToMp4 validation
    const dir = makeTempDir();
    const raw = join(dir, 'frames.yuv');
    const out = join(dir, 'out.mp4');
    writeFileSync(raw, Buffer.alloc(128));
    setFfmpegRunner(async (cmd, args) => {
      if (cmd === 'ffmpeg' && args[0] === '-version') return { ok: true, stdout: 'ffmpeg version 9.1', stderr: '' };
      if (cmd === 'ffmpeg') {
        writeFileSync(args[args.length - 1]!, 'hevc10-mp4-bytes');
        return { ok: true, stdout: '', stderr: '' };
      }
      if (cmd === 'ffprobe') {
        return {
          ok: true,
          stdout: JSON.stringify({
            format: { duration: '0.1', size: '12000', bit_rate: '960000' },
            streams: [{
              codec_type: 'video',
              codec_name: 'hevc',
              profile: 'Main 10',
              level: 120,
              width: 128,
              height: 128,
              pix_fmt: 'yuv420p10le',
              color_range: 'tv',
              color_space: 'bt709',
              color_primaries: 'bt709',
              color_transfer: 'bt709',
              nb_frames: '3',
              r_frame_rate: '30/1',
              bit_rate: '960000',
            }],
          }),
          stderr: '',
        };
      }
      return { ok: false, stdout: '', stderr: 'unexpected' };
    });

    const outcome = await encodeRawYuv10BitToMp4(raw, out, { width: 128, height: 128, fps: 30 });
    expect(outcome.action).toBe('reencoded');
    expect(outcome.encoder).toBe('libx265-10bit');
    expect(outcome.delivered?.pixelFormat).toBe('yuv420p10le');
    expect(outcome.delivered?.profile).toBe('Main 10');
  });

  it('supports hardware hevc-vt-10bit arguments and falls back cleanly to libx265 when unavailable', async () => {
    expect(AgentExportInputSchema.safeParse({ format: 'mp4', encoder: 'hevc-vt-10bit', bitDepth: 10 }).success).toBe(true);
    expect(AgentExportInputSchema.safeParse({ format: 'png', encoder: 'hevc-vt-10bit' }).success).toBe(false);

    const vtStudio = buildStudioEncoderArgs('/tmp/in.mp4', '/tmp/out.mp4', { encoder: 'hevc-vt-10bit' });
    expect(vtStudio).toContain('hevc_videotoolbox');
    expect(vtStudio).toContain('main10');
    expect(vtStudio).toContain('p010le');
    expect(vtStudio).toContain('hvc1');
    expect(vtStudio).toContain('-spatial_aq');
    expect(vtStudio).toContain('bt709');
    expect(vtStudio).toContain('+faststart');

    const vtRaw = buildRawYuv10BitEncoderArgs('/tmp/in.yuv', '/tmp/out.mp4', {
      width: 1920,
      height: 1080,
      fps: 30,
      encoder: 'hevc-vt-10bit',
      bitrate: 8_000_000,
      enforceBitrate: true,
    });
    expect(vtRaw).toContain('hevc_videotoolbox');
    expect(vtRaw).toContain('p010le');
    expect(vtRaw).toContain('8000000');

    const dir = makeTempDir();
    const raw = join(dir, 'frames.yuv');
    const out = join(dir, 'out.mp4');
    writeFileSync(raw, Buffer.alloc(128));

    // When hevc_videotoolbox is missing in ffmpeg -encoders output, falls back to libx265 Main10.
    resetVideoToolboxCacheForTests();
    setFfmpegRunner(async (cmd, args) => {
      if (cmd === 'ffmpeg' && args[0] === '-version') return { ok: true, stdout: 'ffmpeg version 9.1', stderr: '' };
      if (cmd === 'ffmpeg' && args.includes('-encoders')) return { ok: true, stdout: ' V....D libx265\n', stderr: '' };
      if (cmd === 'ffmpeg') {
        writeFileSync(args[args.length - 1]!, 'fallback-x265-bytes');
        return { ok: true, stdout: '', stderr: '' };
      }
      if (cmd === 'ffprobe') {
        return {
          ok: true,
          stdout: JSON.stringify({
            format: { duration: '0.1', size: '12000', bit_rate: '960000' },
            streams: [{ codec_type: 'video', codec_name: 'hevc', profile: 'Main 10', pix_fmt: 'yuv420p10le', nb_frames: '3', r_frame_rate: '30/1' }],
          }),
          stderr: '',
        };
      }
      return { ok: false, stdout: '', stderr: 'unexpected' };
    });
    const fbOutcome = await encodeRawYuv10BitToMp4(raw, out, { width: 128, height: 128, fps: 30, encoder: 'hevc-vt-10bit' });
    expect(fbOutcome.action).toBe('reencoded');
    expect(fbOutcome.encoder).toBe('libx265-10bit');

    if (process.platform === 'darwin') {
      resetVideoToolboxCacheForTests();
      setFfmpegRunner(async (cmd, args) => {
        if (cmd === 'ffmpeg' && args[0] === '-version') return { ok: true, stdout: 'ffmpeg version 9.1', stderr: '' };
        if (cmd === 'ffmpeg' && args.includes('-encoders')) return { ok: true, stdout: ' V....D hevc_videotoolbox\n', stderr: '' };
        if (cmd === 'ffmpeg') {
          writeFileSync(args[args.length - 1]!, 'vt-hw-bytes');
          return { ok: true, stdout: '', stderr: '' };
        }
        if (cmd === 'ffprobe') {
          return {
            ok: true,
            stdout: JSON.stringify({
              format: { duration: '0.1', size: '9000', bit_rate: '720000' },
              streams: [{ codec_type: 'video', codec_name: 'hevc', profile: 'Main 10', pix_fmt: 'yuv420p10le', nb_frames: '3', r_frame_rate: '30/1' }],
            }),
            stderr: '',
          };
        }
        return { ok: false, stdout: '', stderr: 'unexpected' };
      });
      const hwOutcome = await encodeRawYuv10BitToMp4(raw, out, { width: 128, height: 128, fps: 30, encoder: 'hevc-vt-10bit' });
      expect(hwOutcome.action).toBe('reencoded');
      expect(hwOutcome.encoder).toBe('hevc_videotoolbox');
      expect(hwOutcome.studioEncoder).toBe('hevc-vt-10bit');
    }
  });

  it('builds hevc-nvenc-10bit and hevc-vaapi-10bit 10-bit arguments cleanly and validates schemas', () => {
    expect(isTenBitX265('hevc-nvenc-10bit')).toBe(true);
    expect(isTenBitX265('hevc-vaapi-10bit')).toBe(true);
    expect(AgentExportInputSchema.safeParse({ format: 'mp4', encoder: 'hevc-nvenc-10bit', bitDepth: 10 }).success).toBe(true);
    expect(AgentExportInputSchema.safeParse({ format: 'mp4', encoder: 'hevc-vaapi-10bit', bitDepth: 10 }).success).toBe(true);
    expect(AgentExportInputSchema.safeParse({ format: 'png', encoder: 'hevc-nvenc-10bit' }).success).toBe(false);

    const nvStudio = buildStudioEncoderArgs('/tmp/in.mp4', '/tmp/out.mp4', { encoder: 'hevc-nvenc-10bit', bitrate: 6_000_000, enforceBitrate: true });
    expect(nvStudio).toContain('hevc_nvenc');
    expect(nvStudio).toContain('p010le');
    expect(nvStudio).toContain('main10');
    expect(nvStudio).toContain('-spatial-aq');
    expect(nvStudio).toContain('6000000');

    const nvRaw = buildRawYuv10BitEncoderArgs('/tmp/in.yuv', '/tmp/out.mp4', { width: 1920, height: 1080, fps: 30, encoder: 'hevc-nvenc-10bit' });
    expect(nvRaw).toContain('hevc_nvenc');
    expect(nvRaw).toContain('yuv420p10le');
    expect(nvRaw).toContain('p010le');

    const vaStudio = buildStudioEncoderArgs('/tmp/in.mp4', '/tmp/out.mp4', { encoder: 'hevc-vaapi-10bit' });
    expect(vaStudio.indexOf('-vaapi_device')).toBeLessThan(vaStudio.indexOf('-i'));
    expect(vaStudio).toContain('format=p010,hwupload');
    expect(vaStudio).toContain('hevc_vaapi');
    expect(vaStudio).toContain('main10');
    expect(vaStudio).not.toContain('p010le');

    const vaRaw = buildRawYuv10BitEncoderArgs('/tmp/in.yuv', '/tmp/out.mp4', { width: 1280, height: 720, fps: 30, encoder: 'hevc-vaapi-10bit' });
    expect(vaRaw.indexOf('-vaapi_device')).toBeLessThan(vaRaw.indexOf('-i'));
    expect(vaRaw).toContain('format=p010,hwupload');
    expect(vaRaw).toContain('hevc_vaapi');
  });
});

type Stream = { codec_name: string; profile: string; pix_fmt: string };
type RunnerResult = { ok: boolean; stdout: string; stderr: string };

const H264_8BIT: Stream = { codec_name: 'h264', profile: 'High', pix_fmt: 'yuv420p' };
const HEVC_MAIN10: Stream = { codec_name: 'hevc', profile: 'Main 10', pix_fmt: 'yuv420p10le' };
const HEVC_MAIN8: Stream = { codec_name: 'hevc', profile: 'Main', pix_fmt: 'yuv420p' };
const ok: RunnerResult = { ok: true, stdout: '', stderr: '' };
const failed = (stderr: string): RunnerResult => ({ ok: false, stdout: '', stderr });

/** The encoder an ffmpeg argument vector names (`-c:v`). */
const encoderOf = (args: string[]): string | null => (args.includes('-c:v') ? args[args.indexOf('-c:v') + 1]! : null);
/** The hardware test encode writes to the null muxer; a real encode writes a file. */
const isTrialEncode = (args: string[]): boolean => args[args.length - 1] === '-' && args.includes('null');

/**
 * A stand-in FFmpeg for one machine: `-encoders` lists `listed`, the hardware test encode answers `trial`, and a real
 * encode either fails or writes a file that ffprobe then reads as `stream`. ffprobe reads the browser's file as `input`.
 */
function fakeFfmpeg(opts: {
  listed: string[];
  trial?: (encoder: string) => RunnerResult;
  encode: (encoder: string) => RunnerResult | { stream: Stream };
  input?: Stream;
}): Array<{ cmd: string; args: string[] }> {
  const calls: Array<{ cmd: string; args: string[] }> = [];
  const written = new Map<string, Stream>();
  setFfmpegRunner(async (cmd, args) => {
    calls.push({ cmd, args });
    if (cmd === 'ffmpeg' && args[0] === '-version') return { ok: true, stdout: 'ffmpeg version 9.1', stderr: '' };
    if (cmd === 'ffmpeg' && args.includes('-encoders')) return { ok: true, stdout: opts.listed.map((e) => ` V....D ${e}  an encoder\n`).join(''), stderr: '' };
    if (cmd === 'ffmpeg' && isTrialEncode(args)) return opts.trial ? opts.trial(encoderOf(args) ?? '') : failed('no test encode was expected');
    if (cmd === 'ffmpeg') {
      const enc = encoderOf(args) ?? '';
      const r = opts.encode(enc);
      if (!('stream' in r)) return r;
      const out = args[args.length - 1]!;
      writeFileSync(out, `encoded by ${enc}`);
      written.set(out, r.stream);
      return ok;
    }
    if (cmd === 'ffprobe') {
      const stream = written.get(args[args.length - 1]!) ?? opts.input ?? H264_8BIT;
      return {
        ok: true,
        stdout: JSON.stringify({
          format: { duration: '1.0', size: '40000', bit_rate: '320000' },
          streams: [{ codec_type: 'video', ...stream, level: 90, width: 320, height: 240, color_range: 'tv', nb_frames: '30', r_frame_rate: '30/1', bit_rate: '320000' }],
        }),
        stderr: '',
      };
    }
    return failed('unexpected');
  });
  return calls;
}

/** NVENC is considered on Linux and Windows, after a test encode; VideoToolbox on macOS, from FFmpeg's list. */
const NVENC_PLATFORM = process.platform === 'linux' || process.platform === 'win32';
const HW_PLATFORM = NVENC_PLATFORM || process.platform === 'darwin';
const HW = process.platform === 'darwin'
  ? { choice: 'hevc-vt-10bit' as const, name: 'hevc_videotoolbox' }
  : { choice: 'hevc-nvenc-10bit' as const, name: 'hevc_nvenc' };
const NO_CUDA = '[hevc_nvenc @ 0x5598180adf00] Cannot load libcuda.so.1\n[out#0/null @ 0x5598180ac840] Nothing was written into output file.\n';

function browserMp4(): { dir: string; mp4: string } {
  const dir = makeTempDir();
  const mp4 = join(dir, 'clip.mp4');
  writeFileSync(mp4, 'browser-h264');
  return { dir, mp4 };
}

describe('hardware HEVC: an encoder is used only where it works, and a 10-bit request is delivered as 10-bit or said not to be', () => {
  it.skipIf(!NVENC_PLATFORM)('refuses hevc_nvenc that FFmpeg lists but that cannot encode a frame here, and tests it once', async () => {
    const calls = fakeFfmpeg({ listed: ['libx265', 'hevc_nvenc', 'hevc_vaapi'], trial: () => failed(NO_CUDA), encode: () => failed('no encode was expected') });
    expect(await isHardwareEncoderAvailable('hevc-nvenc-10bit')).toBe(false);
    expect(await isHardwareEncoderAvailable('hevc-nvenc-10bit')).toBe(false);
    expect(await probeHardwareHevcEncoder()).toBeNull();
    expect(calls.filter((c) => isTrialEncode(c.args) && encoderOf(c.args) === 'hevc_nvenc').length).toBe(1);
  });

  it.skipIf(!NVENC_PLATFORM)('still chooses hevc_nvenc when its test encode succeeds', async () => {
    fakeFfmpeg({ listed: ['libx265', 'hevc_nvenc'], trial: () => ok, encode: () => failed('no encode was expected') });
    expect(await isHardwareEncoderAvailable('hevc-nvenc-10bit')).toBe(true);
    expect(await probeHardwareHevcEncoder()).toBe('hevc-nvenc-10bit');
  });

  it('tests a hardware encoder with the real Main 10 settings, on one frame FFmpeg makes itself, writing no file', () => {
    const build = (encodeModule as Record<string, unknown>).buildHardwareTrialArgs as (e: string) => string[];
    const nv = build('hevc-nvenc-10bit');
    const real = buildStudioEncoderArgs('/tmp/in.mp4', '/tmp/out.mp4', { encoder: 'hevc-nvenc-10bit' });
    expect(nv.join(' ')).toContain(real.slice(real.indexOf('-c:v'), real.indexOf('-colorspace')).join(' '));
    expect(nv[nv.indexOf('-frames:v') + 1]).toBe('1');
    expect(nv).not.toContain('-i');
    expect(nv.slice(-3)).toEqual(['-f', 'null', '-']);
    const va = build('hevc-vaapi-10bit');
    expect(va.indexOf('-vaapi_device')).toBeLessThan(va.indexOf('-filter_complex'));
    expect(va[va.indexOf('-filter_complex') + 1]).toBe('color=c=black:s=256x256:r=30,format=p010,hwupload');
    expect(va).not.toContain('-vf');
    expect(va.join(' ')).toContain('-c:v hevc_vaapi -profile:v main10');
    expect(va.slice(-3)).toEqual(['-f', 'null', '-']);
  });

  it.skipIf(!NVENC_PLATFORM)('an export asking for hevc-nvenc-10bit where NVENC cannot run gets libx265 Main 10, and says why', async () => {
    const { mp4 } = browserMp4();
    const calls = fakeFfmpeg({
      listed: ['libx265', 'hevc_nvenc'],
      trial: () => failed(NO_CUDA),
      encode: (enc) => (enc === 'libx265' ? { stream: HEVC_MAIN10 } : failed(NO_CUDA)),
    });
    const out = await reencodeWithStudioEncoder(mp4, 'mp4', { encoder: 'hevc-nvenc-10bit' });
    expect(out?.action).toBe('reencoded');
    expect(out?.studioEncoder).toBe('x265-10bit');
    expect(out?.encoder).toBe('libx265-10bit');
    expect(out?.delivered?.profile).toBe('Main 10');
    expect(out?.note).toContain('(hevc_nvenc unavailable: a one-frame test encode failed: [hevc_nvenc] Cannot load libcuda.so.1; fell back to libx265 Main10)');
    expect(readFileSync(mp4, 'utf8')).toBe('encoded by libx265');
    expect(calls.some((c) => !isTrialEncode(c.args) && encoderOf(c.args) === 'hevc_nvenc')).toBe(false);
  });

  it.skipIf(!NVENC_PLATFORM)('PINEPAPER_HEVC_HW=1 does not hand an x265-10bit export to NVENC that cannot run here', async () => {
    const { mp4 } = browserMp4();
    fakeFfmpeg({ listed: ['libx265', 'hevc_nvenc'], trial: () => failed(NO_CUDA), encode: (enc) => (enc === 'libx265' ? { stream: HEVC_MAIN10 } : failed(NO_CUDA)) });
    const before = process.env.PINEPAPER_HEVC_HW;
    process.env.PINEPAPER_HEVC_HW = '1';
    try {
      const out = await reencodeWithStudioEncoder(mp4, 'mp4', { encoder: 'x265-10bit' });
      expect(out?.action).toBe('reencoded');
      expect(out?.encoder).toBe('libx265-10bit');
      expect(readFileSync(mp4, 'utf8')).toBe('encoded by libx265');
    } finally {
      if (before === undefined) delete process.env.PINEPAPER_HEVC_HW;
      else process.env.PINEPAPER_HEVC_HW = before;
    }
  });

  it.skipIf(!HW_PLATFORM)('a hardware encoder that fails its real encode is followed by libx265 Main 10', async () => {
    const { mp4 } = browserMp4();
    const hwFails = failed(`[${HW.name} @ 0x7f00] OpenEncodeSessionEx failed: out of memory (10)\n`);
    fakeFfmpeg({ listed: ['libx265', HW.name], trial: () => ok, encode: (enc) => (enc === 'libx265' ? { stream: HEVC_MAIN10 } : hwFails) });
    const out = await reencodeWithStudioEncoder(mp4, 'mp4', { encoder: HW.choice });
    expect(out?.action).toBe('reencoded');
    expect(out?.encoder).toBe('libx265-10bit');
    expect(out?.note).toContain(`(FFmpeg ${HW.choice} encode failed ([${HW.name}] OpenEncodeSessionEx failed: out of memory (10)); fell back to libx265 Main10)`);
    expect(readFileSync(mp4, 'utf8')).toBe('encoded by libx265');
  });

  it('a file made for a 10-bit request that ffprobe reads as 8-bit is not delivered, and the result says what is', async () => {
    const { dir, mp4 } = browserMp4();
    fakeFfmpeg({ listed: ['libx265'], encode: () => ({ stream: HEVC_MAIN8 }) });
    const out = await reencodeWithStudioEncoder(mp4, 'mp4', { encoder: 'x265-10bit' });
    expect(out?.action).toBe('kept-original');
    expect(out?.code).toBe('reencode_rejected');
    expect(out?.encoder).toBeUndefined();
    expect(out?.bitDepth).toEqual({ asked: 10, delivered: 8, source: 8 });
    expect(studioEncoderLine(out)).toBe(
      "Encoder: FFmpeg x265-10bit output was discarded (the file is 8-bit HEVC (Main, yuv420p), not 10-bit Main 10). Delivered the browser's intermediate MP4 unchanged. NOT 10-BIT: that file is 8-bit H.264 (High, yuv420p).\n",
    );
    expect(readFileSync(mp4, 'utf8')).toBe('browser-h264');
    expect(existsSync(join(dir, 'clip.x265-10bit.tmp.mp4'))).toBe(false);
  });

  it.skipIf(!HW_PLATFORM)('a hardware encoder that makes an 8-bit file is followed by libx265 Main 10', async () => {
    const { mp4 } = browserMp4();
    fakeFfmpeg({ listed: ['libx265', HW.name], trial: () => ok, encode: (enc) => ({ stream: enc === 'libx265' ? HEVC_MAIN10 : HEVC_MAIN8 }) });
    const out = await reencodeWithStudioEncoder(mp4, 'mp4', { encoder: HW.choice });
    expect(out?.action).toBe('reencoded');
    expect(out?.encoder).toBe('libx265-10bit');
    expect(out?.delivered?.pixelFormat).toBe('yuv420p10le');
    expect(out?.note).toContain(`(FFmpeg ${HW.choice} output was discarded (the file is 8-bit HEVC (Main, yuv420p), not 10-bit Main 10); fell back to libx265 Main10)`);
    expect(readFileSync(mp4, 'utf8')).toBe('encoded by libx265');
  });

  it.skipIf(!HW_PLATFORM)('when no 10-bit file can be made, the browser file stays and the result says it is 8-bit H.264', async () => {
    const { mp4 } = browserMp4();
    const hwFails = failed(`[${HW.name} @ 0x7f00] OpenEncodeSessionEx failed: out of memory (10)\n`);
    fakeFfmpeg({ listed: [HW.name], trial: () => ok, encode: (enc) => (enc === 'libx265' ? failed("Unknown encoder 'libx265'\n") : hwFails) });
    const out = await reencodeWithStudioEncoder(mp4, 'mp4', { encoder: HW.choice });
    expect(out?.action).toBe('kept-original');
    expect(out?.code).toBe('reencode_failed');
    expect(out?.note).toBe(
      `FFmpeg ${HW.choice} encode failed ([${HW.name}] OpenEncodeSessionEx failed: out of memory (10)); FFmpeg x265-10bit encode failed (Unknown encoder 'libx265'). Delivered the browser's intermediate MP4 unchanged. NOT 10-BIT: that file is 8-bit H.264 (High, yuv420p).`,
    );
    expect(out?.bitDepth).toEqual({ asked: 10, delivered: 8, source: 8 });
    expect(readFileSync(mp4, 'utf8')).toBe('browser-h264');
  });

  it("says when a 10-bit file was encoded from the browser's 8-bit intermediate, and how to get true 10-bit", async () => {
    const first = browserMp4();
    fakeFfmpeg({ listed: ['libx265'], encode: () => ({ stream: HEVC_MAIN10 }) });
    const out = await reencodeWithStudioEncoder(first.mp4, 'mp4', { encoder: 'x265-10bit' });
    expect(out?.action).toBe('reencoded');
    const line = studioEncoderLine(out);
    expect(line).toContain("The source was the browser's 8-bit H.264 (High, yuv420p) intermediate, so this Main 10 file carries 8-bit source precision.");
    expect(line).toContain('For true 10-bit, export with bitDepth: 10 (CLI: --bit-depth 10)');
    expect(out?.bitDepth).toEqual({ asked: 10, delivered: 10, source: 8 });

    // An intermediate that is already 10-bit (the browser's own HEVC Main 10) is not called 8-bit.
    const second = browserMp4();
    fakeFfmpeg({ listed: ['libx265'], input: HEVC_MAIN10, encode: () => ({ stream: HEVC_MAIN10 }) });
    const tenIn = await reencodeWithStudioEncoder(second.mp4, 'mp4', { encoder: 'x265', codec: 'hevc10' });
    expect(tenIn?.action).toBe('reencoded');
    expect(tenIn?.bitDepth).toEqual({ asked: 10, delivered: 10, source: 10 });
    expect(tenIn?.note).not.toContain('source precision');

    // An 8-bit request says nothing about bit depth.
    const third = browserMp4();
    fakeFfmpeg({ listed: ['libx264'], encode: () => ({ stream: H264_8BIT }) });
    const eight = await reencodeWithStudioEncoder(third.mp4, 'mp4', { encoder: 'x264' });
    expect(eight?.action).toBe('reencoded');
    expect(eight?.bitDepth).toBeUndefined();
    expect(eight?.note).not.toContain('source precision');
    expect(eight?.note).not.toContain('10-BIT');
  });

  it.skipIf(!NVENC_PLATFORM)('raw 10-bit frames asked for hevc-nvenc-10bit where NVENC cannot run are encoded by libx265 Main 10', async () => {
    const dir = makeTempDir();
    const raw = join(dir, 'frames.yuv');
    const out = join(dir, 'out.mp4');
    writeFileSync(raw, Buffer.alloc(128));
    fakeFfmpeg({ listed: ['libx265', 'hevc_nvenc'], trial: () => failed(NO_CUDA), encode: (enc) => (enc === 'libx265' ? { stream: HEVC_MAIN10 } : failed(NO_CUDA)) });
    const res = await encodeRawYuv10BitToMp4(raw, out, { width: 320, height: 240, fps: 30, encoder: 'hevc-nvenc-10bit' });
    expect(res.action).toBe('reencoded');
    expect(res.encoder).toBe('libx265-10bit');
    expect(res.bitDepth).toEqual({ asked: 10, delivered: 10, source: 10 });
    expect(res.note).not.toContain('source precision');
  });

  it('raw 10-bit frames: a file that ffprobe reads as 8-bit is not kept', async () => {
    const dir = makeTempDir();
    const raw = join(dir, 'frames.yuv');
    const out = join(dir, 'out.mp4');
    writeFileSync(raw, Buffer.alloc(128));
    fakeFfmpeg({ listed: ['libx265'], encode: () => ({ stream: HEVC_MAIN8 }) });
    const res = await encodeRawYuv10BitToMp4(raw, out, { width: 320, height: 240, fps: 30 });
    expect(res.action).toBe('kept-original');
    expect(res.code).toBe('reencode_rejected');
    expect(res.note).toBe('FFmpeg x265-10bit output was discarded (the file is 8-bit HEVC (Main, yuv420p), not 10-bit Main 10).');
    expect(existsSync(out)).toBe(false);
  });
});

// The real FFmpeg on this machine: run only where it lists hevc_nvenc and cannot encode a frame with it (no NVIDIA GPU
// or driver), as a stock Linux FFmpeg does on most machines.
const realEncoders = (() => {
  try {
    return execFileSync('ffmpeg', ['-hide_banner', '-encoders'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], timeout: 30_000 });
  } catch {
    return '';
  }
})();
const nvencListedButUnusable = NVENC_PLATFORM && /\bhevc_nvenc\b/.test(realEncoders) && /\blibx265\b/.test(realEncoders) && /\blibx264\b/.test(realEncoders)
  && (() => {
    try {
      execFileSync('ffmpeg', ['-v', 'error', '-nostdin', '-filter_complex', 'color=c=black:s=256x256', '-frames:v', '1', '-c:v', 'hevc_nvenc', '-profile:v', 'main10', '-pix_fmt', 'p010le', '-f', 'null', '-'], { stdio: 'ignore', timeout: 30_000 });
      return false;
    } catch {
      return true;
    }
  })();

describe.skipIf(!nvencListedButUnusable)('real FFmpeg that lists hevc_nvenc but cannot encode with it here', () => {
  it('refuses hevc_nvenc, and an hevc-nvenc-10bit export is a Main 10 file from libx265 that says its source was 8-bit', async () => {
    setFfmpegRunner(prevRunner);
    expect(await isHardwareEncoderAvailable('hevc-nvenc-10bit')).toBe(false);
    const dir = makeTempDir();
    const mp4 = join(dir, 'browser.mp4');
    execFileSync('ffmpeg', ['-v', 'error', '-nostdin', '-filter_complex', 'testsrc2=s=160x120:r=30:d=0.5', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', mp4]);
    const out = await reencodeWithStudioEncoder(mp4, 'mp4', { encoder: 'hevc-nvenc-10bit' });
    expect(out?.action).toBe('reencoded');
    expect(out?.encoder).toBe('libx265-10bit');
    expect(out?.note).toContain('hevc_nvenc unavailable: a one-frame test encode failed');
    expect(out?.note).toContain('8-bit source precision');
    const read = execFileSync('ffprobe', ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=codec_name,profile,pix_fmt', '-of', 'json', mp4], { encoding: 'utf8' });
    expect(JSON.parse(read).streams[0]).toEqual({ codec_name: 'hevc', profile: 'Main 10', pix_fmt: 'yuv420p10le' });
  }, 60_000);
});
