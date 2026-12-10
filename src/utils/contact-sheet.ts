import { basename, dirname, extname, isAbsolute, relative, resolve } from 'node:path';
import { getExportDir } from './export-dir.js';
import { lstat, mkdir, realpath } from './fs.js';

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

/**
 * Just before a write: the folder the file lands in, with every symlink resolved, must be inside the export folder,
 * and the file itself must not be a symlink. resolveExportSubpath checks the words of the path; this checks the disk,
 * so a link placed in the export folder cannot carry a write out of it.
 */
export async function confineExportWrite(target: string): Promise<{ ok: true } | { ok: false; error: string }> {
  const root = await realpath(resolve(getExportDir())).catch(() => resolve(getExportDir()));
  await mkdir(dirname(target), { recursive: true });
  const dir = await realpath(dirname(target));
  const rel = relative(root, dir);
  if (rel.startsWith('..') || isAbsolute(rel)) {
    return { ok: false, error: `"${target}" resolves outside the export folder (${root}); nothing was written there.` };
  }
  const st = await lstat(target).catch(() => null);
  if (st && st.isSymbolicLink()) {
    return { ok: false, error: `"${target}" is a symbolic link; the export was not written through it.` };
  }
  return { ok: true };
}

export function defaultContactSheetPath(videoPath: string): string {
  const dir = dirname(videoPath);
  const ext = extname(videoPath);
  const stem = basename(videoPath, ext) || 'output';
  return resolve(dir, `${stem}_sheet.png`);
}
