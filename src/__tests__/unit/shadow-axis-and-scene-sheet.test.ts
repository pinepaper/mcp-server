/**
 * Two refusals a caller could not have foreseen: shadowOffsetX / shadowOffsetY, which create applies, were called
 * typos and the whole batch was refused; and a contact sheet asked for with a video was skipped without FFmpeg.
 */
import { afterEach, beforeEach, describe, expect, it } from 'bun:test';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { detectBatchPropertyTypos } from '../../ontology/hints.js';
import { normalizeBatchOperationNames } from '../../tools/batch-op-names.js';
import { currentFfmpegRunner, setFfmpegRunner } from '../../tools/export-file-receipt.js';
import { createExportContactSheet } from '../../tools/handlers.js';

const create = (itemType: string, properties: Record<string, unknown>) => [{ type: 'create', itemType, properties }];

describe('a shadow offset per axis in a batch', () => {
  it('is not a typo on any shape', () => {
    for (const t of ['rectangle', 'circle', 'path', 'text', 'line', 'star', 'ellipse', 'polygon', 'arc']) {
      expect(detectBatchPropertyTypos(create(t, { shadowOffsetX: 2, shadowOffsetY: 8 }))).toEqual([]);
    }
  });
  it('a real misspelling is still caught', () => {
    expect(detectBatchPropertyTypos(create('rectangle', { shadowOfset: [0, 8] }))[0]?.suggestion).toBe('shadowOffset');
    expect(detectBatchPropertyTypos(create('circle', { radiues: 4 }))[0]?.suggestion).toBe('radius');
  });
  it('written on the op itself, moves into properties like the other shadow keys', () => {
    const { args } = normalizeBatchOperationNames({ operations: [{ type: 'create', itemType: 'circle', radius: 9, shadowOffsetY: 8 }] });
    expect((args.operations as Array<{ properties: Record<string, unknown> }>)[0]!.properties.shadowOffsetY).toBe(8);
  });
});

describe('a contact sheet without FFmpeg', () => {
  const PNG = Buffer.from('sheet-bytes').toString('base64');
  let dir: string;
  let runner: ReturnType<typeof currentFfmpegRunner>;
  beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'pp-sheet-')); runner = currentFfmpegRunner(); setFfmpegRunner(null); });
  afterEach(() => { rmSync(dir, { recursive: true, force: true }); setFfmpegRunner(runner); });
  const run = (scenes: number, sheet: unknown, connected = true) => {
    const ran: string[] = [];
    const browserController = { connected, executeCode: async (code: string) => { ran.push(code); return { success: true, result: code.includes('sceneChain') ? { scenes } : sheet }; } };
    return { ran, out: createExportContactSheet(join(dir, 'a.mp4'), join(dir, 'a.png'), 10, { browserController } as never) };
  };

  it('is drawn from the scene, at the same eight moments, and says so', async () => {
    const { ran, out } = run(0, { success: true, dataUrl: `data:image/png;base64,${PNG}` });
    expect(await out).toEqual({ ok: true, sheetPath: join(dir, 'a.png'), from: 'scene' });
    expect(readFileSync(join(dir, 'a.png'), 'utf8')).toBe('sheet-bytes');
    expect(ran[1]).toContain('[0.5,1.8,3.1,4.4,5.7,7,8.3,9.5]');
  });
  it('too large to send as it is, comes back as a small copy too', async () => {
    const big = Buffer.alloc(1_600_000, 7).toString('base64');
    const ran: string[] = [];
    const browserController = { connected: true, executeCode: async (code: string) => {
      ran.push(code);
      const jpeg = code.includes('image/jpeg');
      return { success: true, result: code.includes('sceneChain') ? { scenes: 0, size: { width: 1080, height: 1920 } } : { success: true, dataUrl: jpeg ? 'data:image/jpeg;base64,c21hbGw=' : `data:image/png;base64,${big}` } };
    } };
    const out = await createExportContactSheet(join(dir, 'a.mp4'), join(dir, 'a.png'), 10, { browserController } as never);
    expect(out).toEqual({ ok: true, sheetPath: join(dir, 'a.png'), from: 'scene', small: 'c21hbGw=' });
    expect(readFileSync(join(dir, 'a.png')).length).toBe(1_600_000);
    expect(ran[1]).toContain('tileW = 300');
  });
  it('a film of several scenes is not drawn from one of them', async () => {
    const { ran, out } = run(3, { success: true, dataUrl: `data:image/png;base64,${PNG}` });
    expect((await out).ok).toBe(false);
    expect(ran).toHaveLength(1);
    expect(existsSync(join(dir, 'a.png'))).toBe(false);
  });
  it('a capture that fails, or no page, gives the reason and no file', async () => {
    for (const r of [run(0, { success: false, error: 'x' }), run(0, null, false)]) {
      const res = await r.out;
      expect(res.ok).toBe(false);
      expect((res as { reason: string }).reason).toContain('PINEPAPER_ALLOW_FFMPEG');
    }
    expect(existsSync(join(dir, 'a.png'))).toBe(false);
  });
});
