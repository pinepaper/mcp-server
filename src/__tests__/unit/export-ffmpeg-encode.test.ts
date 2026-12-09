import { afterEach, describe, expect, it } from 'bun:test';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { AgentExportInputSchema } from '../../types/schemas.js';
import {
  buildRawYuv10BitEncoderArgs,
  buildStudioEncoderArgs,
  encodeRawYuv10BitToMp4,
  isTenBitX265,
  reencodeWithStudioEncoder,
  resetHardwareHevcCacheForTests,
  resetVideoToolboxCacheForTests,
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
