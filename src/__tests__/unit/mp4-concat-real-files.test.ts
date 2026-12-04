/**
 * The pure-JS MP4 joiner against files a real encoder wrote, decoded by a real decoder. The box-level tests in mp4-concat.test.ts
 * build their own segments; these make segments with FFmpeg (when it is installed on the machine running the tests), join them
 * with the joiner, and decode the result: frame counts, picture content, sound timing and the refusals.
 */
import { describe, expect, test } from 'bun:test';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { concatMp4VideoFiles, inspectMp4Tracks } from '../../tools/mp4-concat.js';

const has = (cmd: string): boolean => {
  try { return Bun.spawnSync([cmd, '-version']).exitCode === 0; } catch { return false; }
};
const HAVE_FFMPEG = has('ffmpeg') && has('ffprobe');
const run = (cmd: string, args: string[]): string => {
  const r = Bun.spawnSync([cmd, ...args]);
  if (r.exitCode !== 0) throw new Error(`${cmd} ${args.join(' ')}: ${r.stderr.toString().slice(0, 300)}`);
  return r.stdout.toString();
};

/** ffmpeg writes each file's average bitrate into the sample description; segments from one encoder in the Studio do not differ there. */
function zeroBitrateBoxes(path: string): void {
  const b = readFileSync(path);
  for (let i = b.indexOf('btrt'); i >= 0; i = b.indexOf('btrt', i + 1)) b.fill(0, i + 8, i + 16);
  writeFileSync(path, b);
}

const VIDEO = ['-c:v', 'libx264', '-preset', 'veryfast', '-bf', '2', '-g', '12', '-pix_fmt', 'yuv420p', '-x264-params', 'keyint=12:scenecut=0'];
function segment(path: string, hue: number, withAudio: boolean): void {
  const src = ['-f', 'lavfi', '-i', `testsrc=s=160x120:r=12:d=1,hue=h=${hue}`];
  const audio = withAudio ? ['-f', 'lavfi', '-i', 'sine=f=440:r=48000:d=1', '-c:a', 'aac', '-b:a', '64k', '-shortest'] : [];
  run('ffmpeg', ['-v', 'error', '-y', ...src, ...audio, ...VIDEO, '-movflags', '+faststart', path]);
  zeroBitrateBoxes(path);
}

function decodedFrameHashes(path: string): string[] {
  return run('ffmpeg', ['-v', 'error', '-i', path, '-map', '0:v', '-f', 'framemd5', '-']).split('\n').filter((l) => l && !l.startsWith('#')).map((l) => l.split(',')[5]!.trim());
}
function decodedAudio(path: string): Int16Array {
  const r = Bun.spawnSync(['ffmpeg', '-v', 'error', '-i', path, '-vn', '-f', 's16le', '-ac', '1', '-']);
  const out = new Uint8Array(r.stdout);
  return new Int16Array(out.buffer, out.byteOffset, out.byteLength >> 1);
}

describe.skipIf(!HAVE_FFMPEG)('mp4-concat on files FFmpeg wrote', () => {
  test('a video-only join decodes cleanly and draws the same frames as FFmpeg\'s own stream-copy join', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'mp4-real-'));
    try {
      const [a, b, c] = ['a', 'b', 'c'].map((n) => join(dir, `${n}.mp4`));
      segment(a, 0, false); segment(b, 90, false); segment(c, 180, false);
      const out = join(dir, 'js.mp4');
      const res = await concatMp4VideoFiles([a, b, c], out);
      expect(res.ok).toBe(true);
      writeFileSync(join(dir, 'list.txt'), [a, b, c].map((f) => `file '${f}'`).join('\n'));
      const ref = join(dir, 'ff.mp4');
      run('ffmpeg', ['-v', 'error', '-y', '-f', 'concat', '-safe', '0', '-i', join(dir, 'list.txt'), '-c', 'copy', ref]);
      // the whole file decodes with no error, and its pictures are the segments' pictures in order
      expect(Bun.spawnSync(['ffmpeg', '-v', 'error', '-i', out, '-f', 'null', '-']).stderr.toString()).toBe('');
      const js = decodedFrameHashes(out);
      expect(js.length).toBe(36);
      expect(js).toEqual(decodedFrameHashes(ref));
      const ts = run('ffprobe', ['-v', 'error', '-select_streams', 'v', '-show_entries', 'packet=pts_time', '-of', 'csv=p=0', out]).trim().split('\n').map(Number).sort((x, y) => x - y);
      expect(ts[0]).toBeCloseTo(0, 3);
      expect(ts[ts.length - 1]).toBeCloseTo(35 / 12, 3);
    } finally { rmSync(dir, { recursive: true, force: true }); }
  });

  test('with sound, each seam keeps the sound where the picture says it is (the later segments\' priming is not left in the film)', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'mp4-real-'));
    try {
      const [a, b] = ['a', 'b'].map((n) => join(dir, `${n}.mp4`));
      segment(a, 0, true); segment(b, 90, true);
      const out = join(dir, 'js.mp4');
      const res = await concatMp4VideoFiles([a, b], out, { allowAudio: true });
      expect(res.ok).toBe(true);
      expect(Bun.spawnSync(['ffmpeg', '-v', 'error', '-i', out, '-f', 'null', '-']).stderr.toString()).toBe('');
      const inspA = inspectMp4Tracks(readFileSync(a));
      const ia = inspA.audio!;
      const ij = inspectMp4Tracks(readFileSync(out)).audio!;
      // the two segments hold their priming frame once between them, in the first segment, where the edit list skips it
      expect(ij.sampleCount).toBe(2 * ia.sampleCount - 1);
      // and the second segment's sound begins immediately after the first segment's last frame (the priming frame is NOT left in):
      const first = decodedAudio(a);
      const second = decodedAudio(b);
      const joined = decodedAudio(out);
      // A 1.0 s 48 kHz AAC segment has 48 frames (49152 samples): 1024 priming + 48000 audio + 128 trailing frame padding.
      // FFmpeg 9+ clips trailing elst padding on single-segment decode (first.length === 48000), while a raw decode of the
      // joined file plays segment 1's full last AAC frame (48128 post-priming samples), whatever the timestamps say.
      // In this raw decode segment 2 therefore starts at firstKeptSamples
      // (NOT +1024 later, which is what leaving segment 2's priming frame in would produce).
      //
      // The seam is counted in FRAMES, which every FFmpeg writes the same: 48 frames of 1024 samples, less the priming.
      // The track's stated duration is not the same everywhere (FFmpeg 6.1 writes 49024, without the trailing padding, and
      // does not clip on decode: first.length === 48128), so a seam taken from it was 128 samples early there.
      const AAC_FRAME = 1024;
      const priming = ia.edits?.[0]?.mediaTime ?? 0;
      const firstKeptSamples = ia.sampleCount * AAC_FRAME - priming;
      const trailingPad = firstKeptSamples - first.length;
      expect(trailingPad).toBeGreaterThanOrEqual(0);
      expect(trailingPad).toBeLessThan(1024);
      const seam = firstKeptSamples;
      // compare the joined stream with the two segments played one after the other, by correlating a window after the seam
      const probe = second.slice(4000, 4400);
      let best = 0, bestErr = Infinity;
      for (let shift = -1500; shift <= 1500; shift++) {
        let err = 0;
        for (let i = 0; i < probe.length; i += 3) err += Math.abs(joined[seam + 4000 + shift + i]! - probe[i]!);
        if (err < bestErr) { bestErr = err; best = shift; }
      }
      expect(best).toBe(0);
      // The timestamps a player schedules by put the second segment's sound exactly where the first one's ends: the
      // filler at the end of the first segment's last frame is taken out of the timeline (a raw decode laid end to end,
      // as above, plays it whatever the file says).
      const pts = run('ffprobe', ['-v', 'error', '-select_streams', 'a', '-show_entries', 'packet=pts', '-of', 'csv=p=0', out]).trim().split('\n').map(Number);
      expect(pts.length).toBe(ij.sampleCount);
      const statedFirstSamples = Math.round((ia.edits![0]!.segmentDuration * ia.mdhdTimescale) / inspA.mvhdTimescale!);
      expect(pts[ia.sampleCount]).toBe(statedFirstSamples);
      expect(pts[pts.length - 1]! - pts[ia.sampleCount]!).toBe((ia.sampleCount - 2) * 1024);
    } finally { rmSync(dir, { recursive: true, force: true }); }
  });

  test('segments with a delayed start (an empty edit) are refused with the reason, not joined with the delay lost', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'mp4-real-'));
    try {
      const [a, b] = ['a', 'b'].map((n) => join(dir, `${n}.mp4`));
      segment(join(dir, 'a0.mp4'), 0, false); segment(join(dir, 'b0.mp4'), 90, false);
      run('ffmpeg', ['-v', 'error', '-y', '-itsoffset', '0.5', '-i', join(dir, 'a0.mp4'), '-c', 'copy', '-movflags', '+faststart', a]);
      run('ffmpeg', ['-v', 'error', '-y', '-itsoffset', '0.5', '-i', join(dir, 'b0.mp4'), '-c', 'copy', '-movflags', '+faststart', b]);
      zeroBitrateBoxes(a); zeroBitrateBoxes(b);
      const res = await concatMp4VideoFiles([a, b], join(dir, 'js.mp4'));
      expect(res.ok).toBe(false);
      if (!res.ok) expect(res.reason).toContain('edit list');
    } finally { rmSync(dir, { recursive: true, force: true }); }
  });
});
