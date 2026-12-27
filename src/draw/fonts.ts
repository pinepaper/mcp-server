/**
 * The fonts a drawing can name and have, fetched by the server and handed to the sealed worker as bytes.
 *
 * A FIXED LIST. Only a family written here is ever asked for, so nothing a drawing contains reaches a font host. PinePaper's own
 * mirror is asked first and Google Fonts second, as the studio does. A font installed on the machine needs no entry: the
 * worker sees it by name. A face that did not arrive is reported by the worker, which measures what it drew.
 */
import { trustedFetch } from '../utils/safe-fetch.js';
import { env } from '../utils/env.js';

const MIRROR = 'https://pinepaper.studio/fonts/fontsource';
const GOOGLE = 'https://fonts.googleapis.com/css2';
const GOOGLE_FILES = 'https://fonts.gstatic.com/';
const LIMIT_MS = 6000;
const MAX_FONT_BYTES = 3 * 1024 * 1024;

export const DRAW_FONTS: Readonly<Record<string, readonly number[]>> = Object.freeze({
  'Luckiest Guy': [400], 'Lilita One': [400], Bungee: [400], Bangers: [400], Fredoka: [400, 700],
  Anton: [400], 'Archivo Black': [400], 'Bebas Neue': [400], Oswald: [400, 700],
  'Playfair Display': [400, 700, 900], 'Cormorant Garamond': [400, 700], Shrikhand: [400],
  'Space Grotesk': [400, 700], Poppins: [400, 600, 800], Inter: [400, 700], Caveat: [400, 700],
  // Editorial, fashion, industrial, and technical monospace families
  'Instrument Serif': [400], 'Bodoni Moda': [400, 700], Newsreader: [400, 600],
  'Source Serif 4': [400, 600], Fraunces: [400, 700], 'DM Serif Display': [400],
  Barlow: [400, 700, 900], Syne: [700, 800], Quicksand: [500, 700],
  'JetBrains Mono': [400, 600], 'IBM Plex Mono': [400, 600],
});

/** True italic serif faces loaded on demand when a drawing mentions `italic`. */
export const DRAW_FONT_ITALICS: Readonly<Record<string, readonly number[]>> = Object.freeze({
  'Instrument Serif': [400], 'Bodoni Moda': [400, 700], Newsreader: [400],
  'Source Serif 4': [400], Fraunces: [400], 'DM Serif Display': [400],
  'Playfair Display': [400, 700], 'Cormorant Garamond': [400, 700],
});

export interface FontBytes { family: string; weight: number; style?: 'normal' | 'italic'; bytes: string }

const held = new Map<string, Promise<FontBytes | null>>();

async function bytesOf(url: string): Promise<string | null> {
  const r = await trustedFetch(url, { signal: AbortSignal.timeout(LIMIT_MS) });
  if (!r.ok) return null;
  const b = Buffer.from(await r.arrayBuffer());
  return b.length > 1000 && b.length <= MAX_FONT_BYTES ? b.toString('base64') : null;
}

async function fetchFace(family: string, weight: number, style: 'normal' | 'italic' = 'normal'): Promise<FontBytes | null> {
  const slug = family.toLowerCase().replace(/ /g, '-');
  const own = await bytesOf(`${MIRROR}/${slug}/files/${slug}-latin-${weight}-${style}.woff`).catch(() => null);
  if (own) return { family, weight, ...(style === 'italic' ? { style } : {}), bytes: own };
  const query = style === 'italic'
    ? `${family.replace(/ /g, '+')}:ital,wght@1,${weight}`
    : `${family.replace(/ /g, '+')}:wght@${weight}`;
  const css = await trustedFetch(`${GOOGLE}?family=${query}`, { signal: AbortSignal.timeout(LIMIT_MS) }).then((r) => (r.ok ? r.text() : '')).catch(() => '');
  // The last face in Google's reply is the Latin one; with no browser named it is the only one.
  const file = [...css.matchAll(/url\((https:\/\/[^)\s]+)\)/g)].map((m) => m[1]).filter((u) => u.startsWith(GOOGLE_FILES)).pop();
  const google = file ? await bytesOf(file).catch(() => null) : null;
  return google ? { family, weight, ...(style === 'italic' ? { style } : {}), bytes: google } : null;
}

/** Every listed face the drawing's text names. One that could not be fetched is left out and asked for again next time. */
export async function fontsFor(source: string): Promise<FontBytes[]> {
  const offline = (env('PINEPAPER_OFFLINE') ?? '').trim();
  if (offline === '1' || offline.toLowerCase() === 'true') return [];
  const wantsItalic = /\bitalic\b/i.test(source);
  const faces = Object.entries(DRAW_FONTS)
    // A helper's own default face is named by no drawing, so it comes whenever the helper is used.
    .filter(([family]) => source.includes(family) || (family === 'Poppins' && /\b(say|tracing|textOn)\(/.test(source)))
    .flatMap(([family, weights]) => [
      ...weights.map((weight) => ({ family, weight, style: 'normal' as const })),
      ...(wantsItalic ? (DRAW_FONT_ITALICS[family] ?? []).map((weight) => ({ family, weight, style: 'italic' as const })) : []),
    ]);
  const got = await Promise.all(faces.map(({ family, weight, style }) => {
    const key = style === 'italic' ? `${family}/${weight}/italic` : `${family}/${weight}`;
    let face = held.get(key);
    if (!face) { face = fetchFace(family, weight, style).catch(() => null); held.set(key, face); void face.then((f) => { if (!f) held.delete(key); }); }
    return face;
  }));
  return got.filter((f): f is FontBytes => f !== null);
}
