/**
 * Two export warnings that said the wrong thing, measured on production 2026-11-29 (build 3e2e046d):
 *
 * - SUBBLUR170: motionBlur { subframes: 1 } is documented as "no blur". The studio records no blur for it, and the
 *   reply then warned motion_blur_not_applied, blaming an old studio for a setting that asks for nothing.
 * - BCASTBIT170: broadcast with an explicit bitrate. The studio reports a bitrateFloor only when the floor is its own
 *   default, so a 6 Mbps constant-rate export that encoded at 0.49 Mbps came back with no bitrate warning at all.
 */
import { describe, it, expect } from 'bun:test';
import { codeGenerator } from '../../types/code-generator.js';

const body = (code: string) => code.replace('(async function()', 'return (async function()');
class FR { result = 'data:x;base64,AA'; onloadend: (() => void) | null = null; readAsDataURL() { this.onloadend?.(); } }

const run = async (report: Record<string, unknown>, args: Record<string, unknown>, vxExtra: Record<string, unknown> = {}) => {
  const vx: Record<string, unknown> = { lastVideoReport: null, ...vxExtra, export: async () => { vx.lastVideoReport = report; return { size: 400_000, type: 'video/mp4', slice() { return this; } }; } };
  const app = { canvasSize: { width: 1920, height: 1080 }, canvasEl: { style: { backgroundColor: '#000' } },
    exportEngine: { exportFidelity: () => ({ warnings: [], checked: { animated: true, audio: false, keyframeItems: 1 } }), videoExporter: vx } };
  const r = await new Function('app', 'FileReader', 'document', body(codeGenerator.generateAgentExport({ format: 'mp4', duration: 2, fps: 30, ...args } as never)))(app, FR, {});
  return { codes: ((r.fidelity?.warnings ?? []) as Array<{ code: string }>).map((w) => w.code), warnings: (r.fidelity?.warnings ?? []) as Array<{ code: string; message: string }>, result: r };
};

describe('motion_blur_not_applied', () => {
  it('subframes: 1 asks for no blur, so no blur is not a warning', async () => {
    const { codes } = await run({}, { motionBlur: { subframes: 1 } });
    expect(codes).not.toContain('motion_blur_not_applied');
  });
  it('still warns when blur was asked for and the studio reports none', async () => {
    expect((await run({}, { motionBlur: { subframes: 4 } })).codes).toContain('motion_blur_not_applied');
    expect((await run({}, { motionBlur: {} })).codes).toContain('motion_blur_not_applied');
  });
  it('and reports what the studio applied when it did', async () => {
    const { codes, result } = await run({}, { motionBlur: { subframes: 4 } }, { lastMotionBlur: { subframes: 4, shutter: 0.5, renders: 240 } });
    expect(codes).not.toContain('motion_blur_not_applied');
    expect(result.motionBlur.renders).toBe(240);
  });
});

describe('broadcast with an explicit bitrate', () => {
  const live = { broadcast: true, bitrate: 6_000_000, bitrateMode: 'constant', achievedBitrate: 494_760 };
  it('a file far under the asked constant rate is said, though the studio sends no floor', async () => {
    const { warnings } = await run(live, { broadcast: true, bitrate: 6_000_000 });
    const w = warnings.find((x) => x.code === 'bitrate_below_floor');
    expect(w).toBeDefined();
    expect(w!.message).toContain('0.49 Mbps');
    expect(w!.message).toContain('6.0 Mbps');
  });
  it('a file that met the rate is not warned about', async () => {
    expect((await run({ ...live, achievedBitrate: 5_900_000 }, { broadcast: true, bitrate: 6_000_000 })).codes).not.toContain('bitrate_below_floor');
  });
  it('the studio\'s own bitrate_not_honoured still replaces it', async () => {
    const { codes } = await run({ ...live, warnings: [{ code: 'bitrate_not_honoured', message: 'constant 6 Mbps gave 0.5 Mbps' }] }, { broadcast: true, bitrate: 6_000_000 });
    expect(codes).toContain('bitrate_not_honoured');
    expect(codes).not.toContain('bitrate_below_floor');
  });
  it('a broadcast export the studio encoded in variable mode is not called a missed constant rate', async () => {
    expect((await run({ ...live, bitrateMode: 'variable' }, { broadcast: true, bitrate: 6_000_000 })).codes).not.toContain('bitrate_below_floor');
  });
  it('a plain export with a bitrate is a ceiling, and is not held to it', async () => {
    expect((await run({ bitrate: 6_000_000, achievedBitrate: 494_760 }, { bitrate: 6_000_000 })).codes).not.toContain('bitrate_below_floor');
  });
  it('the studio\'s own floor keeps its wording', async () => {
    const { warnings } = await run({ broadcast: true, bitrate: 8e6, achievedBitrate: 575_112, bitrateFloor: 8e6 }, { broadcast: true });
    expect(warnings.filter((x) => x.code === 'bitrate_below_floor')).toHaveLength(1);
  });
});
