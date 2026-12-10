/**
 * A compact export reply is still the reply a caller reads: the fields the tool docs point at stay in it, and a
 * batch operations file that is not JSON is refused without quoting the file back.
 */
import { describe, it, expect } from 'bun:test';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { compactExportStructured, loadBatchOperationsFile } from '../../tools/handlers.js';

describe('compact export replies keep the documented fields', () => {
  it('keeps colorSpace, range, alpha, deband, frames and the GIF timing', () => {
    const full = {
      success: true, format: 'mp4', platform: 'auto', mimeType: 'video/mp4',
      video: { duration: 2, fps: 30, codec: 'avc1', colorSpace: 'bt709', range: 'limited', alpha: false, deband: { strength: 1.5 }, frames: { fed: 60, distinct: 58, outputMoves: true, extra: 1 } },
      file: { sha256: 'x', bytes: 10, gif: { frames: 8, durationMs: 500 } },
    };
    const c = compactExportStructured(full) as { video: Record<string, unknown>; file: Record<string, unknown> };
    expect(c.video).toMatchObject({ colorSpace: 'bt709', range: 'limited', alpha: false, deband: { strength: 1.5 }, frames: { fed: 60, distinct: 58, outputMoves: true } });
    expect(c.file.gif).toEqual({ frames: 8, durationMs: 500 });
    expect((c as Record<string, unknown>).mimeType).toBeUndefined();
  });
});

describe('operationsFile', () => {
  it('refuses a file that is not JSON without quoting it', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'pp-ops-'));
    const prev = process.env.PINEPAPER_EXPORT_DIR;
    process.env.PINEPAPER_EXPORT_DIR = dir;
    try {
      writeFileSync(join(dir, 'secret.env'), 'PRIVATE_NOTE=do-not-echo-this-line\n');
      const r = await loadBatchOperationsFile('secret.env');
      expect('error' in r && r.error).toContain('is not valid JSON');
      expect(JSON.stringify(r)).not.toContain('PRIVATE_NOTE');
      expect(JSON.stringify(r)).not.toContain('do-not-echo');
    } finally {
      if (prev === undefined) delete process.env.PINEPAPER_EXPORT_DIR; else process.env.PINEPAPER_EXPORT_DIR = prev;
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
