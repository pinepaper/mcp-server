/**
 * Every image a README shows must exist AND ship.
 *
 * The English README's top hero lived in `docs/assets/`, and `docs` is not in
 * package.json's `files` — so the first thing anyone saw on the npm page was a
 * broken image, in a package whose whole pitch is "these are animated SVGs, open
 * this README and watch". It rendered on GitHub, which is why it survived.
 *
 * A path that resolves in the repo says nothing about whether it resolves in the
 * tarball; those are different roots.
 */

import { keptText, madeAs } from '../../draw/source.js';
import { describe, it, expect } from 'bun:test';
import { readFileSync, existsSync, readdirSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';

const ROOT = join(import.meta.dir, '..', '..', '..');
const PKG = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf-8')) as {
  files: string[];
};

const READMES = [
  'README.md',
  'docs/i18n/README.de.md',
  'docs/i18n/README.es.md',
  'docs/i18n/README.fr.md',
  'docs/i18n/README.hi.md',
  'docs/i18n/README.ja.md',
  'docs/i18n/README.ko.md',
  'docs/i18n/README.pt-BR.md',
  'docs/i18n/README.zh-CN.md',
];

/** Local (non-http) image sources referenced by a README, normalized relative to repo root. */
function localImages(file: string): string[] {
  const text = readFileSync(join(ROOT, file), 'utf-8');
  const html = [...text.matchAll(/<img\s+[^>]*src="([^"]+)"/g)].map((m) => m[1]);
  const md = [...text.matchAll(/!\[[^\]]*\]\(([^)\s]+)/g)].map((m) => m[1]);
  const base = dirname(join(ROOT, file));
  return [...html, ...md]
    .filter((s) => !/^https?:/.test(s))
    .map((s) => relative(ROOT, resolve(base, s)).replace(/\\/g, '/'));
}

/** Would `files` include this path in the published tarball? */
const isShipped = (p: string) =>
  PKG.files.some((entry) => p === entry || p.startsWith(entry.replace(/\/$/, '') + '/'));

describe('README images', () => {
  it('README.md is the only README file at repo root (npm glob picks the first README* match)', () => {
    const rootReadmes = readdirSync(ROOT).filter((f) => /^readme/i.test(f));
    expect(rootReadmes).toEqual(['README.md']);
  });

  it('every referenced image exists on disk', () => {
    const missing: string[] = [];
    for (const f of READMES) {
      for (const src of localImages(f)) {
        if (!existsSync(join(ROOT, src))) missing.push(`${f} → ${src}`);
      }
    }
    expect(missing).toEqual([]);
  });

  it('every referenced image is inside a shipped path', () => {
    // Renders on GitHub, missing on npm — the failure this test exists for.
    const unshipped: string[] = [];
    for (const f of READMES) {
      for (const src of localImages(f)) {
        if (!isShipped(src)) unshipped.push(`${f} → ${src} (not covered by package.json files)`);
      }
    }
    expect(unshipped).toEqual([]);
  });

  it('the hero every localized README shows is one of the shipped assets', () => {
    // Every README opens with the brand lockup (light; the dark variant is a
    // <picture> source). The eight localized ones then show assets/hero.svg;
    // the English one shows its example films, which are
    // fetched from the repository, and hero.svg further down. All of them must travel with the package.
    for (const f of READMES) {
      expect({ file: f, first: localImages(f)[0] }).toEqual({ file: f, first: 'assets/brand/pinepaper-lockup-horizontal.svg' });
    }
    for (const f of READMES.filter((r) => r !== 'README.md')) {
      expect({ file: f, hero: localImages(f)[1] }).toEqual({ file: f, hero: 'assets/hero.svg' });
    }
    expect(localImages('README.md')).toContain('assets/hero.svg');
  });

  it('every example it fetches from the repository is there, with the drawing that made it', () => {
    const text = readFileSync(join(ROOT, 'README.md'), 'utf-8');
    const gifs = [...text.matchAll(/raw\.githubusercontent\.com\/pinepaper\/mcp-server\/main\/(docs\/examples\/[^"\s)]+)/g)].map((m) => m[1]!);
    expect(gifs.length).toBeGreaterThan(3);
    for (const g of gifs) {
      expect(existsSync(join(ROOT, g)), g).toBe(true);
      const drawing = join(ROOT, g.replace(/\.(gif|png)$/, '.draw.js'));
      expect(existsSync(drawing), g).toBe(true);
      // Exactly as the tool saves one today, note included.
      const kept = readFileSync(drawing, 'utf-8');
      expect(kept, g).toBe(keptText(kept, madeAs(kept) as Parameters<typeof keptText>[1]));
    }
  });
});
