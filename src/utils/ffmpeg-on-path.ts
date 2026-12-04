/**
 * Whether an `ffmpeg` program is on PATH, found by looking at the folders, never by running anything.
 *
 * The person is asked to allow FFmpeg only when the answer can matter: with no ffmpeg installed, a Yes would allow
 * nothing, so the export says that FFmpeg is not installed instead of asking. Running `ffmpeg -version` to find out
 * would start a process before the person agreed, which is what the question is for.
 */
import { delimiter, join } from 'node:path';
import { env } from './env.js';
import { accessSync, constants, statSync } from './fs.js';

function isProgram(path: string, windows: boolean): boolean {
  try {
    if (!statSync(path).isFile()) return false;
    if (!windows) accessSync(path, constants.X_OK);
    return true;
  } catch {
    return false;
  }
}

export function ffmpegOnPath(
  pathVar: string = env('PATH') ?? '',
  platform: NodeJS.Platform = process.platform,
  pathExt: string = env('PATHEXT') ?? '.EXE;.CMD;.BAT;.COM',
): boolean {
  const windows = platform === 'win32';
  const sep = windows ? ';' : delimiter;
  // Windows finds a program by the extensions in PATHEXT, and its file names are not case-sensitive.
  const names = windows ? ['ffmpeg', ...pathExt.split(';').filter(Boolean).map((e) => `ffmpeg${e}`)] : ['ffmpeg'];
  for (const dir of pathVar.split(sep)) {
    if (!dir.trim()) continue;
    for (const name of names) if (isProgram(join(dir, name), windows)) return true;
  }
  return false;
}
