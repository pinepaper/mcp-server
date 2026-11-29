/**
 * The only file of the published package that can start a process, and the only two programs it can start.
 *
 * It is loaded only when the person running the server has set PINEPAPER_ALLOW_FFMPEG=1 (utils/capabilities.ts), and
 * it runs the `ffmpeg` and `ffprobe` they installed themselves, found on PATH. PinePaper does not include, download or
 * install FFmpeg: the copy, its licence and the licences of the codecs in that build are the user's own.
 *
 * execFile, never exec or a shell. The program is one of two literal names; anything else is refused before a process
 * starts. The arguments are an array the server writes, with file paths made absolute first, so none can be read as an
 * option or an ffmpeg protocol. check-dist-no-sdk.mjs and capability-footprint.test.ts fail on any other file that
 * loads the process module.
 */
import { execFile } from 'node:child_process';

const BINARIES: ReadonlySet<string> = new Set(['ffmpeg', 'ffprobe']);

export function run(cmd: 'ffmpeg' | 'ffprobe', args: string[], timeout = 30_000): Promise<{ ok: boolean; stdout: string; stderr: string }> {
  if (!BINARIES.has(cmd)) return Promise.resolve({ ok: false, stdout: '', stderr: `refused: ${String(cmd)} is not ffmpeg or ffprobe` });
  if (!Array.isArray(args) || args.some((a) => typeof a !== 'string')) return Promise.resolve({ ok: false, stdout: '', stderr: 'refused: arguments must be an array of strings' });
  return new Promise((resolve) => {
    execFile(cmd, args, { timeout, maxBuffer: 4 * 1024 * 1024 }, (err, stdout, stderr) => {
      resolve({ ok: !err, stdout: String(stdout ?? ''), stderr: String(stderr ?? '') || (err ? err.message : '') });
    });
  });
}
