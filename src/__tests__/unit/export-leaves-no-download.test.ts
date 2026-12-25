/**
 * The studio's own picture and PDF exports save a copy to the browser's Downloads folder unless they are told not to. The
 * server writes the file itself, so every picture a person asked for also left a pinepaper-<time>.png they had not.
 */
import { describe, it, expect } from 'bun:test';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

const SRC = join(import.meta.dir, '..', '..');
const files = readdirSync(SRC, { recursive: true }).map(String).filter((f) => f.endsWith('.ts') && !f.includes('__tests__') && !f.endsWith('.test.ts'));

describe('an export the server writes', () => {
  it('asks the studio not to download a second copy', () => {
    const calls = files.flatMap((f) => [...readFileSync(join(SRC, f), 'utf8').matchAll(/exportEngine\.export(?:PNG|PDF|Image|BookletPDF)\(\{([\s\S]{0,160})/g)].map((m) => ({ f, asks: /download: false/.test(m[1]!) })));
    expect(calls.length).toBeGreaterThanOrEqual(4);
    expect(calls.filter((c) => !c.asks)).toEqual([]);
  });
});
