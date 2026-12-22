/** The size of a supplied picture, read from the first bytes of its file: a scene needs its shape to place it. */
export function pictureSize(b: Uint8Array): [number, number] | null {
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength),
    text = (i: number, n: number): string => String.fromCharCode(...b.subarray(i, i + n));
  if (b.length > 24 && text(1, 3) === 'PNG') return [v.getUint32(16), v.getUint32(20)];
  if (b.length > 10 && text(0, 3) === 'GIF') return [v.getUint16(6, true), v.getUint16(8, true)];
  if (b.length > 30 && text(0, 4) === 'RIFF' && text(8, 4) === 'WEBP') {
    const kind = text(12, 4);
    if (kind === 'VP8X')
      return [1 + (v.getUint32(24, true) & 0xffffff), 1 + ((v.getUint32(26, true) >>> 8) & 0xffffff)];
    if (kind === 'VP8 ') return [v.getUint16(26, true) & 0x3fff, v.getUint16(28, true) & 0x3fff];
    if (kind === 'VP8L') {
      const n = v.getUint32(21, true);
      return [1 + (n & 0x3fff), 1 + ((n >>> 14) & 0x3fff)];
    }
  }
  if (b.length > 4 && b[0] === 0xff && b[1] === 0xd8)
    for (let i = 2; i + 9 < b.length;) {
      if (b[i] !== 0xff) return null;
      const m = b[i + 1]!;
      if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc)
        return [v.getUint16(i + 7), v.getUint16(i + 5)];
      i += 2 + v.getUint16(i + 2);
    }
  return null;
}

/** Sizes read so far, by the name a scene gives the picture. A change to a scene names a picture without reading it again. */
export const pictureSizes = new Map<string, [number, number]>();

/** Every picture a list of ops names in its scenes. */
export function picturesIn(ops: readonly unknown[]): string[] {
  const out = new Set<string>(),
    look = (v: unknown): void => {
      if (Array.isArray(v)) v.forEach(look);
      else if (v && typeof v === 'object')
        for (const [k, x] of Object.entries(v)) {
          if (k === 'picture' && typeof x === 'string') out.add(x);
          else if (['shots', 'things', 'change'].includes(k)) look(x);
        }
    };
  for (const o of ops) if ((o as { type?: unknown } | null)?.type === 'scene') look(o);
  return [...out];
}
