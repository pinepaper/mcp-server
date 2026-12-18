/**
 * A GIF's frame count and played length, read from its own bytes for the export receipt: the studio's result says
 * neither, and GIF delays are whole hundredths of a second, so a 30 fps GIF runs past the length asked for.
 */
import { describe, it, expect } from 'bun:test';
import { gifTiming, gifLines } from '../../tools/export-file-receipt.js';

/** A minimal GIF: no global colour table, one 1x1 frame per delay (hundredths), each with a local 2-entry table. */
function gif(delays: number[], extras = false): Uint8Array {
  const b: number[] = [...'GIF89a'].map((c) => c.charCodeAt(0));
  b.push(4, 0, 3, 0, 0x00, 0, 0); // 4x3 screen, no global table
  if (extras) b.push(0x21, 0xff, 11, ...[...'NETSCAPE2.0'].map((c) => c.charCodeAt(0)), 3, 1, 0, 0, 0); // loop extension
  for (const d of delays) {
    b.push(0x21, 0xf9, 4, 0x04, d & 255, d >> 8, 0, 0);
    b.push(0x2c, 0, 0, 0, 0, 1, 0, 1, 0, 0x80); // 1x1 image, local table of 2
    b.push(0, 0, 0, 255, 255, 255);
    b.push(2, 2, 0x4c, 0x01, 0); // LZW min size 2, one sub-block, terminator
  }
  b.push(0x3b);
  return Uint8Array.from(b);
}

describe('GIF timing from the file', () => {
  it('counts frames and sums their delays, past other extensions', () => {
    // 30 fps rounds to alternating 3 and 4 hundredths.
    expect(gifTiming(gif([3, 4, 3, 3, 4], true))).toEqual({ width: 4, height: 3, frames: 5, durationMs: 170 });
  });

  it('is null for anything that is not a whole GIF', () => {
    expect(gifTiming(Uint8Array.from([0x89, 0x50, 0x4e, 0x47]))).toBeNull();
    const cut = gif([3, 3]);
    expect(gifTiming(cut.slice(0, cut.length - 6))).toBeNull();
  });

  it('says the overshoot against the length asked for, and nothing extra when it matches', () => {
    const r = { sha256: 'x', bytes: 1, gif: { width: 4, height: 3, frames: 16, durationMs: 530 } };
    expect(gifLines(r, 0.5)).toBe('GIF: 16 frames, 530 ms of frame delays (+30 ms against the 500 ms asked: GIF delays are whole hundredths of a second)\n');
    expect(gifLines({ ...r, gif: { ...r.gif, durationMs: 500 } }, 0.5)).toContain('(as asked)');
    expect(gifLines({ sha256: 'x', bytes: 1 }, 0.5)).toBe('');
    expect(gifLines({ receiptError: 'no' }, 0.5)).toBe('');
  });
});

describe('GIF frame counts', () => {
  it('says the file count and the rendered count together when repeats were merged', () => {
    const r = { sha256: 'x', bytes: 1, gif: { width: 4, height: 3, frames: 44, durationMs: 5000 } };
    expect(gifLines(r, 5, 150)).toBe('GIF: 44 frames in the file (150 rendered; 106 repeats merged into longer delays), 5000 ms of frame delays (as asked)\n');
    expect(gifLines(r, 5, 44)).toBe('GIF: 44 frames, 5000 ms of frame delays (as asked)\n');
  });
});
