/**
 * Accessibility checks on a scene: text contrast (WCAG 2.x 1.4.3) and flashing
 * (WCAG 2.3.1, general flash threshold). The studio measures; this decides.
 *
 * Both are HEURISTICS and say so in their results. Contrast compares a text's
 * fill with the colours found behind it, not the rendered pixels, so a photo
 * behind text is not judged, and a gradient only where all of it decides alike. Flash detection samples
 * luminance on a 3 x 3 grid — each cell about 11% of the frame, close to the
 * WCAG area of 341 x 256 px on a 1024 x 768 screen — and counts opposing
 * luminance changes; the red-flash threshold is not checked.
 */

export interface Rgba { r: number; g: number; b: number; a?: number } // 0-255, alpha 0-1

/** sRGB channel 0-255 → linear 0-1 (WCAG 2.x formula). */
function linear(c: number): number {
  const v = c / 255;
  return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
}

export function relativeLuminance(c: Rgba): number {
  return 0.2126 * linear(c.r) + 0.7152 * linear(c.g) + 0.0722 * linear(c.b);
}

export function contrastRatio(a: Rgba, b: Rgba): number {
  const la = relativeLuminance(a), lb = relativeLuminance(b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

/** A colour with alpha over an opaque one. */
export function over(fg: Rgba, bg: Rgba): Rgba {
  const a = fg.a ?? 1;
  return { r: fg.r * a + bg.r * (1 - a), g: fg.g * a + bg.g * (1 - a), b: fg.b * a + bg.b * (1 - a), a: 1 };
}

/** 'rgb(1, 2, 3)', 'rgba(…)', '#abc', '#aabbcc' → Rgba, or null. */
export function parseCssColor(s: string | null | undefined): Rgba | null {
  if (!s) return null;
  const t = s.trim().toLowerCase();
  const m = /^rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)(?:\s*,\s*([\d.]+))?\s*\)$/.exec(t);
  if (m) return { r: +m[1], g: +m[2], b: +m[3], a: m[4] !== undefined ? +m[4] : 1 };
  const h = /^#([0-9a-f]{3}|[0-9a-f]{6})$/.exec(t);
  if (h) {
    const x = h[1].length === 3 ? h[1].split('').map((c) => c + c).join('') : h[1];
    return { r: parseInt(x.slice(0, 2), 16), g: parseInt(x.slice(2, 4), 16), b: parseInt(x.slice(4, 6), 16), a: 1 };
  }
  return null;
}

export interface TextSample {
  id: string;
  content: string;
  fill: Rgba | null;           // null: gradient or none — not judged
  fontSize: number;
  bold: boolean;
  behind: Rgba | null;         // solid fill of the topmost item under the text's centre
  behindId?: string;
  t?: number;                  // the sampled time, when sampled over the timeline
  strength?: number;           // 0-1, opacity through every group; already in the fill's alpha
  under?: Layer[];             // what lies under the words, back to front; replaces `behind`
}

/** One thing under some words: its colours (several for a gradient), or a picture, whose colours are not known. */
export interface Layer { id?: string; colors?: Rgba[]; picture?: boolean; strength?: number }

/** The colours the words may stand on, layer over layer; null when a picture shows. */
function ground(base: Rgba, layers: Layer[]): { colors: Rgba[] | null; id?: string } {
  let colors: Rgba[] | null = [base], id: string | undefined;
  for (const l of layers) {
    if (l.picture) { colors = null; id = l.id; continue; }
    const c = l.colors ?? [];
    if (!c.length) continue;
    const solid = c.every((x) => (x.a ?? 1) >= 0.98);
    // A see-through layer over a picture leaves the picture showing.
    if (!colors && !solid) continue;
    colors = solid ? c : c.flatMap((x) => (colors ?? []).map((b) => over(x, b)));
    if (c.some((x) => (x.a ?? 1) >= 0.5)) id = l.id;
  }
  return { colors, id };
}

export interface ContrastFinding { id: string; content: string; ratio: number; required: number; large: boolean; against: string; opacity?: number; atSeconds?: number }

/**
 * WCAG AA: 4.5:1, or 3:1 for large text (>= 18 pt = 24 px, or >= 14 pt = 18.66 px bold).
 */
export function checkContrast(texts: TextSample[], page: Rgba | null): { failing: ContrastFinding[]; checked: number; skipped: Array<{ id: string; reason: string }>; pageAssumed: boolean } {
  const failing: ContrastFinding[] = [];
  const skipped: Array<{ id: string; reason: string }> = [];
  const base = page && (page.a ?? 1) > 0 ? { ...page, a: 1 } : { r: 255, g: 255, b: 255, a: 1 };
  let checked = 0;
  // Words that fade in are judged at their strongest, not on the way.
  const strongest = new Map<string, number>();
  for (const t of texts) strongest.set(t.id, Math.max(strongest.get(t.id) ?? 0, t.strength ?? 1));
  for (const t of texts) {
    if ((t.strength ?? 1) < strongest.get(t.id)! - 0.05) continue;
    if (!t.fill) { skipped.push({ id: t.id, reason: 'gradient or no fill' }); continue; }
    const on = t.under ? ground(base, t.under) : { colors: [t.behind ? over(t.behind, base) : base], id: t.behindId };
    if (!on.colors) { skipped.push({ id: t.id, reason: `over a picture${on.id ? ` (${on.id})` : ''}` }); continue; }
    const ratios = on.colors.map((bg) => contrastRatio(over(t.fill!, bg), bg));
    const ratio = Math.max(...ratios);
    const large = t.fontSize >= 24 || (t.bold && t.fontSize >= 18.66);
    const required = large ? 3 : 4.5;
    // Words that read on one end of a gradient and not on the other are neither right nor wrong for a colour alone.
    if (ratio >= required && Math.min(...ratios) < required) { skipped.push({ id: t.id, reason: `over a gradient${on.id ? ` (${on.id})` : ''} they read on in part: look at a picture` }); continue; }
    checked++;
    if (ratio < required) {
      failing.push({ id: t.id, content: t.content.slice(0, 40), ratio: Math.round(ratio * 100) / 100, required, large, against: on.id ? `item ${on.id}` : 'the page background', ...(t.strength !== undefined && t.strength < 0.98 ? { opacity: Math.round(t.strength * 100) / 100 } : {}), ...(t.t !== undefined ? { atSeconds: t.t } : {}) });
    }
  }
  return { failing, checked, skipped, pageAssumed: !page || (page.a ?? 1) === 0 };
}

export interface FlashFinding { region: number; flashesPerSecond: number; atSeconds: number }

/**
 * `series[f][cell]` = mean relative luminance of that grid cell at frame f.
 * A flash is a pair of opposing changes of >= 0.1 where the darker state is
 * below 0.8; more than three in any one-second window fails 2.3.1.
 */
export function checkFlashes(series: number[][], fps: number): { maxFlashesPerSecond: number; failing: FlashFinding[] } {
  if (series.length < 3) return { maxFlashesPerSecond: 0, failing: [] };
  const cells = series[0].length;
  const failing: FlashFinding[] = [];
  let worst = 0;
  const win = Math.max(1, Math.round(fps));
  for (let c = 0; c < cells; c++) {
    // Turning points of this cell's luminance, then the qualifying changes between them.
    // Runs of equal samples collapse to one point first: a flash held for
    // several samples is a plateau, and comparing neighbours alone found no
    // turn at a plateau's edge — a 10 Hz strobe sampled at 30 fps counted 0.
    const all = series.map((f, i) => ({ i, v: f[c] }));
    const pts = all.filter((p, k) => k === 0 || Math.abs(p.v - all[k - 1].v) > 1e-9);
    const turns: Array<{ i: number; v: number }> = [pts[0]];
    for (let k = 1; k < pts.length - 1; k++) {
      if ((pts[k].v - pts[k - 1].v) * (pts[k + 1].v - pts[k].v) < 0) turns.push(pts[k]);
    }
    if (pts.length > 1) turns.push(pts[pts.length - 1]);
    const changes: number[] = []; // frame index at which each qualifying change ends
    for (let k = 1; k < turns.length; k++) {
      const a = turns[k - 1].v, b = turns[k].v;
      if (Math.abs(a - b) >= 0.1 && Math.min(a, b) < 0.8) changes.push(turns[k].i);
    }
    let cellWorst = 0, at = 0;
    for (let s = 0; s < changes.length; s++) {
      let e = s;
      while (e + 1 < changes.length && changes[e + 1] - changes[s] < win) e++;
      const flashes = Math.floor((e - s + 1) / 2);
      if (flashes > cellWorst) { cellWorst = flashes; at = changes[s] / fps; }
    }
    worst = Math.max(worst, cellWorst);
    if (cellWorst > 3) failing.push({ region: c, flashesPerSecond: cellWorst, atSeconds: Math.round(at * 100) / 100 });
  }
  return { maxFlashesPerSecond: worst, failing };
}
