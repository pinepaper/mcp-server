import { basename, dirname, extname, isAbsolute, relative, resolve } from 'node:path';
import { getExportDir } from './export-dir.js';

export type ExportSubpathResult =
  | { ok: true; fullPath: string }
  | { ok: false; error: string };

/**
 * Confine a relative output filename or subpath strictly within getExportDir().
 */
export function resolveExportSubpath(rawPath: string): ExportSubpathResult {
  if (typeof rawPath !== 'string' || !rawPath.trim()) {
    return { ok: false, error: 'Path must be a non-empty string inside the export folder.' };
  }
  const cleaned = rawPath.trim();
  if (cleaned.includes('\0')) {
    return { ok: false, error: 'Path cannot contain NUL bytes.' };
  }
  const baseDir = resolve(getExportDir());
  if (isAbsolute(cleaned)) {
    const abs = resolve(cleaned);
    const rel = relative(baseDir, abs);
    if (!rel || rel.startsWith('..') || isAbsolute(rel)) {
      return { ok: false, error: `Path "${rawPath}" must stay inside the export folder (${baseDir}).` };
    }
    return { ok: true, fullPath: abs };
  }
  const fullPath = resolve(baseDir, cleaned);
  const rel = relative(baseDir, fullPath);
  if (!rel || rel.startsWith('..') || isAbsolute(rel)) {
    return { ok: false, error: `Path "${rawPath}" escapes the export folder.` };
  }
  return { ok: true, fullPath };
}

export function defaultContactSheetPath(videoPath: string): string {
  const dir = dirname(videoPath);
  const ext = extname(videoPath);
  const stem = basename(videoPath, ext) || 'output';
  return resolve(dir, `${stem}_sheet.png`);
}
