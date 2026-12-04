/**
 * What an independent read of the 1.7.2 range found before it was published. Each test is the input that failed.
 */
import { describe, it, expect, afterEach, beforeAll, afterAll } from 'bun:test';
import { mkdtempSync, writeFileSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { handleToolCall, fileLabel, markAudioDelivered } from '../../tools/handlers.js';
import { deliverAacIfOpus, exportFileReceiptOrReason, probeLines, setFfmpegRunner, currentFfmpegRunner } from '../../tools/export-file-receipt.js';
import { checkDesignProof } from '../../tools/handlers/design-proof.js';
import { securityBoundaryNotice } from '../../utils/capabilities.js';

// Every temp folder this file makes is removed when it ends: a full run left ~80 MB behind in the temp folder each time.
const madeDirs: string[] = [];
const tempDir = (prefix: string): string => { const d = mkdtempSync(join(tmpdir(), prefix)); madeDirs.push(d); return d; };
afterAll(() => { for (const d of madeDirs.splice(0)) rmSync(d, { recursive: true, force: true }); });

const call = async (tool: string, args: Record<string, unknown>) => JSON.stringify(await handleToolCall(tool, args, { executionMode: 'code' } as never));
let prior: ReturnType<typeof currentFfmpegRunner>;
beforeAll(() => { prior = currentFfmpegRunner(); });
afterEach(() => setFfmpegRunner(prior));

describe('pinepaper_camera_animate: delay, fov and loop are checked before they are written into page code', () => {
  const keyframes = [{ time: 0, zoom: 1 }, { time: 1, zoom: 2 }];
  const PAYLOAD = '0, {}) : null; globalThis.PWNED = 1; const __x = false ? (0';
  for (const k of ['delay', 'fov', 'loop']) {
    it(`${k}: a string is refused and no code is made`, async () => {
      const reply = await call('pinepaper_camera_animate', { keyframes, [k]: PAYLOAD });
      expect(reply).toContain('"isError":true');
      expect(reply).not.toContain('app.camera');
    });
  }
  it('real values still reach the camera', async () => {
    expect(await call('pinepaper_camera_animate', { keyframes, delay: 0.5, fov: 40, loop: true })).toContain('true, 0.5, { fov: 40 }');
  });
});

describe('a label in a saved file name cannot name a folder', () => {
  it('keeps letters, digits, - and _', () => {
    expect(fileLabel('x/../../../etc/cron.d/y')).toBe('x_etc_cron_d_y');
    expect(fileLabel('instagram-story')).toBe('instagram-story');
    expect(fileLabel('')).toBe('export');
    expect(fileLabel('..')).toBe('_');
  });
});

describe('after a re-encode to AAC the summary describes the delivered file', () => {
  it('no codec mismatch against a file that is right, and no Opus warning beside audioDelivered', async () => {
    const result = { video: { audioCodec: 'opus', encode: { container: 'mp4', codec: 'avc1', width: 320, height: 180, fps: 30, durationS: 2, frames: 60 } }, fidelity: { warnings: [{ code: 'audio_codec_opus' }, { code: 'other' }] } };
    markAudioDelivered(result);
    expect(result.video.audioCodec).toBe('aac');
    expect(result.fidelity.warnings).toEqual([{ code: 'other' }]);
    const f = join(tempDir('rv-'), 'o.mp4'); writeFileSync(f, 'x');
    setFfmpegRunner(async (cmd, args) => (args[0] === '-version' ? { ok: true, stdout: '', stderr: '' } : cmd === 'ffprobe'
      ? { ok: true, stdout: JSON.stringify({ format: { format_name: 'mov,mp4', duration: '2.0' }, streams: [{ codec_type: 'video', codec_name: 'h264', width: 320, height: 180, r_frame_rate: '30/1', nb_frames: '60' }, { codec_type: 'audio', codec_name: 'aac', sample_rate: '48000' }] }), stderr: '' }
      : { ok: true, stdout: '', stderr: '' }));
    const receipt = await exportFileReceiptOrReason(f, result);
    const lines = probeLines(receipt as never);
    expect(lines).toContain('Probe:');
    expect(lines).not.toContain('MISMATCH');
  });
});

describe("audioCodec 'aac' does not rest on the studio's word alone", () => {
  it('a file that is Opus is re-encoded even when the summary did not say so', async () => {
    const f = join(tempDir('rv-'), 'o.mp4'); writeFileSync(f, 'OPUS');
    setFfmpegRunner(async (cmd, args) => {
      if (args[0] === '-version') return { ok: true, stdout: '', stderr: '' };
      if (cmd === 'ffprobe') return { ok: true, stdout: 'opus\n', stderr: '' };
      writeFileSync(args[args.length - 1], 'AAC'); return { ok: true, stdout: '', stderr: '' };
    });
    const silentAboutIt = { video: { encode: { container: 'mp4', codec: 'avc1', width: 320, height: 180, fps: 30, durationS: 2, frames: 60 } } };
    expect((await deliverAacIfOpus(f, 'mp4', silentAboutIt, 'web', true)).action).toBe('transcoded');
    expect((await deliverAacIfOpus(f, 'mp4', silentAboutIt, 'web', false)).action).toBe('none');
  });
});

describe('the connect notice', () => {
  it('says the Desktop extension runs FFmpeg without the switch', () => {
    expect(securityBoundaryNotice()).toContain('the Claude Desktop extension runs it without the switch');
  });
});

describe('pinepaper_design_proof', () => {
  const base = { '@type': 'pp:DesignProof', subject: 'A thing', route: 'native', verdict: 'feasible', engineBuild: { serverVersion: '1.7.2', studioBuildId: 'b' } };
  it('a doubled prefix cannot replace a checked value', () => {
    const c = checkDesignProof({ ...base, 'pp:pp:verdict': { anything: 'unchecked' }, 'pp:pp:exercises': [{ '@id': 'tool:no_such_tool' }] });
    expect(c.ok).toBe(true);
    expect((c.proof as Record<string, unknown>)['pp:verdict']).toBe('feasible');
    expect((c.proof as Record<string, unknown>)['pp:exercises']).toBeUndefined();
  });
  it('two ids that clean to the same name get two files', async () => {
    const dir = tempDir('rv-proof-');
    const was = process.env.PINEPAPER_EXPORT_DIR; process.env.PINEPAPER_EXPORT_DIR = dir;
    try {
      const a = await handleToolCall('pinepaper_design_proof', { action: 'record', proof: { ...base, '@id': 'a/b' } }, {} as never);
      const b = await handleToolCall('pinepaper_design_proof', { action: 'record', proof: { ...base, '@id': 'a_b', subject: 'Another thing' } }, {} as never);
      expect(a.isError).toBeFalsy(); expect(b.isError).toBeFalsy();
      expect(readdirSync(join(dir, 'proofs')).length).toBe(2);
    } finally { if (was === undefined) delete process.env.PINEPAPER_EXPORT_DIR; else process.env.PINEPAPER_EXPORT_DIR = was; }
  });
});
