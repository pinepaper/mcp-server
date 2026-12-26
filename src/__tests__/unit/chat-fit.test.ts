/** A GIF for a chat: what the preset asks for, and what an export says about one that a chat may show as a still picture. */
import { describe, expect, it } from 'bun:test';
import { codeGenerator } from '../../types/code-generator.js';
import { AgentExportInputSchema } from '../../types/schemas.js';
import { chatLine, chatReport, presetMaxSide, withPreset } from '../../tools/chat-fit.js';

type Any = Record<string, any>;

describe('what a preset adds', () => {
  it('chat makes a small GIF, and keeps what was asked for by name', () => {
    expect(withPreset({ preset: 'chat' })).toMatchObject({ format: 'gif', duration: 4, fps: 12.5, maxBytes: 1_000_000 });
    expect(withPreset({ preset: 'chat', duration: 2, fps: 20, maxBytes: 5000 })).toMatchObject({ duration: 2, fps: 20, maxBytes: 5000 });
    expect(withPreset({ preset: 'chat', format: 'mp4' }).maxBytes).toBeUndefined();
  });
  it('whatsapp and social make an MP4 with AAC, of the length of the scene', () => {
    for (const preset of ['whatsapp', 'social']) {
      const a = withPreset({ preset });
      expect(a).toMatchObject({ format: 'mp4', audioCodec: 'aac', fps: 30 });
      expect(a.duration).toBeUndefined();
    }
    expect(withPreset({ preset: 'whatsapp', format: 'gif' })).toMatchObject({ maxBytes: 1_000_000, duration: 4 });
  });
  it('is taken by the export with every format it can carry, and adds nothing without one', () => {
    for (const format of [undefined, 'auto', 'gif', 'mp4', 'webm', 'png', 'svg']) for (const preset of ['chat', 'whatsapp', 'social']) {
      expect(AgentExportInputSchema.safeParse(withPreset({ preset, format })).success).toBe(true);
    }
    const plain = { format: 'gif' };
    expect(withPreset(plain)).toBe(plain);
  });
  it('a size the caller set is theirs', () => {
    expect(presetMaxSide({ preset: 'chat', format: 'gif' })).toBe(480);
    expect(presetMaxSide({ preset: 'chat', format: 'gif', scale: 0.8 })).toBeNull();
    expect(presetMaxSide({ format: 'gif' })).toBeNull();
  });
});

describe('the file that is made', () => {
  class Reader { result = 'data:image/gif;base64,eA=='; onload: (() => void) | null = null; onloadend: (() => void) | null = null; readAsDataURL() { queueMicrotask(() => { this.onload?.(); this.onloadend?.(); }); } }
  const film = async (args: Any, canvas = { width: 1080, height: 1080 }) => {
    const asked: Any[] = [];
    const exporter = { export: async (o: Any) => { asked.push(o); return new Blob(['x'], { type: 'image/gif' }); } };
    const app: Any = { canvasSize: canvas, canvasEl: { style: {} }, exportEngine: { supportsGifBudget: true, videoExporter: exporter, _quickExportVideo: async (_f: string, o: Any) => ({ blob: await exporter.export(o), budget: { met: true, attempts: [{}] }, dimensions: { width: o.width, height: o.height } }) } };
    const code = codeGenerator.generateAgentExport(AgentExportInputSchema.parse(withPreset(args)) as never), at = code.search(/^\(/m);
    const AsyncFunction = Object.getPrototypeOf(async function () { /* its constructor */ }).constructor;
    return { asked, result: await new AsyncFunction('app', 'window', 'document', 'FileReader', `${code.slice(0, at)}return ${code.slice(at)}`)(app, { app }, {}, Reader) };
  };
  it('is 480 px at most on its longest side, with the page kept in shape, and says what it was made from', async () => {
    const { asked, result } = await film({ preset: 'chat' });
    expect(asked[0]).toMatchObject({ width: 480, height: 480, duration: 4, fps: 12.5, maxBytes: 1_000_000 });
    expect(result.downscaled).toMatchObject({ from: { width: 1080, height: 1080 }, to: { width: 480, height: 480 }, reason: 'preset chat' });
    expect((await film({ preset: 'chat' }, { width: 1080, height: 1920 })).asked[0]).toMatchObject({ width: 270, height: 480 });
  });
  it('keeps the size of a page that is small already, and of every export without a preset', async () => {
    const small = await film({ preset: 'chat' }, { width: 320, height: 240 });
    expect(small.asked[0]).toMatchObject({ width: 320, height: 240 });
    expect(small.result.downscaled).toBeUndefined();
    expect((await film({ format: 'gif', maxBytes: 9 })).asked[0].width).toBeUndefined();
  });
});

describe('whether a GIF moves in a chat', () => {
  it('the GIF that looked like a picture: named by its size, its length and its bytes', () => {
    const r = chatReport({ width: 576, height: 576, frames: 100, durationMs: 5000 }, 2_100_000);
    expect(r).toMatchObject({ over: ['size', 'duration', 'bytes'], previewRisk: 'high' });
    expect(chatLine(r)).toContain('576x576, 5 s and 2.1 MB: a chat may show it as a still picture. preset "chat" keeps to 480 px, 4 s and 1.0 MB');
  });
  it('one within the limits is likelier to move and never promised to', () => {
    // 480 px, 4 s and 0.98 MB stood still in a chat too.
    const r = chatReport({ width: 480, height: 480, frames: 50, durationMs: 4000 }, 980_000);
    expect(r).toMatchObject({ over: [], previewRisk: 'some' });
    expect(chatLine(r)).toContain('Some still show a GIF as a picture that does not move');
    expect(chatLine(null)).toBe('');
  });
});
