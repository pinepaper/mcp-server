/**
 * An export moved to outputPath, or a contact sheet, is written only inside the export folder as it is on disk:
 * a symlink placed in the folder does not carry the write out of it.
 */
import { describe, it, expect } from 'bun:test';
import { mkdtempSync, mkdirSync, rmSync, symlinkSync, writeFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { confineExportWrite, resolveExportSubpath } from '../../utils/contact-sheet.js';

const withExportDir = async (fn: (dir: string, outside: string) => Promise<void>) => {
  const dir = mkdtempSync(join(tmpdir(), 'pp-exp-'));
  const outside = mkdtempSync(join(tmpdir(), 'pp-out-'));
  const prev = process.env.PINEPAPER_EXPORT_DIR;
  process.env.PINEPAPER_EXPORT_DIR = dir;
  try { await fn(dir, outside); } finally {
    if (prev === undefined) delete process.env.PINEPAPER_EXPORT_DIR; else process.env.PINEPAPER_EXPORT_DIR = prev;
    rmSync(dir, { recursive: true, force: true }); rmSync(outside, { recursive: true, force: true });
  }
};

describe('export writes stay in the export folder', () => {
  it('allows a plain file or a new subfolder', async () => withExportDir(async (dir) => {
    expect(await confineExportWrite(join(dir, 'out.mp4'))).toEqual({ ok: true });
    expect(await confineExportWrite(join(dir, 'shots', 'a.png'))).toEqual({ ok: true });
  }));

  it('refuses a folder that is a link to somewhere else', async () => withExportDir(async (dir, outside) => {
    symlinkSync(outside, join(dir, 'link'));
    const rp = resolveExportSubpath('link/keys');
    expect(rp.ok).toBe(true); // the words of the path are inside: only the disk check catches it
    const r = await confineExportWrite(join(dir, 'link', 'keys'));
    expect(r.ok).toBe(false);
    expect(existsSync(join(outside, 'keys'))).toBe(false);
  }));

  it('refuses a target file that is itself a link', async () => withExportDir(async (dir, outside) => {
    writeFileSync(join(outside, 'victim'), 'x');
    symlinkSync(join(outside, 'victim'), join(dir, 'out.mp4'));
    expect((await confineExportWrite(join(dir, 'out.mp4'))).ok).toBe(false);
  }));

  it('refuses a path that leaves the folder by its words', () => {
    expect(resolveExportSubpath('../x.mp4').ok).toBe(false);
  });
});
