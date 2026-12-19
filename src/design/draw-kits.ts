/**
 * Draw-Kit Reference Catalog & Zero-LLM Composition Telemetry (Beta -> Pro Track 1).
 *
 * Mirrors `mcp-cloud`'s R2-offloaded `INKLOOP_KIT` (`kevintngo/inkloop`, MIT) and
 * `EDITORIAL_EXPLAINER_KIT` (2-polarity obsidian/paper Swiss grid + 6 tactile 2.5D hero props),
 * alongside the calibrated `measureComposition()` pixel telemetry port of Inkloop's `measure.py`.
 *
 * MIT License notice for Inkloop helpers (`inkPaper`, `inkPigment`, `inkPen`):
 * Adapted from `kevintngo/inkloop` — Copyright (c) Inkloop contributors.
 */

export interface DrawKitHelperDescriptor {
  id: string;
  name: string;
  call: string;
  principle: string;
  terms: readonly string[];
}

export const INKLOOP_KIT_HELPERS: readonly DrawKitHelperDescriptor[] = Object.freeze([
  {
    id: 'pp:InkloopPaper',
    name: 'inkPaper',
    call: "kit.inkPaper(ctx, w, h, { tone /* 'parchment'|'ivory'|'obsidian'|'slate' */, seed, scale, weatherOnly, tint })",
    principle:
      'Bake a seamless 4-octave paper tile (cloud, patch, pulp, directional ridge grain, curved fibers, flecks, and faint blotches) once per tone/seed and paint via createPattern at ~0 ms/frame.',
    terms: ['inkloop', 'rune', 'parchment', 'paper grain', 'hand-inked', 'storybook', 'illuminated', 'medieval', 'watercolor paper'],
  },
  {
    id: 'pp:InkloopPigment',
    name: 'inkPigment',
    call: 'kit.inkPigment(ctx, nameOrHex, extraPalette)',
    principle:
      'Cache 40 named three-stop (base, shade, light) 192x192 hand-stroked pigment tiles and return a CanvasPattern bound to the active transform so texture rotates with moving parts instead of swimming.',
    terms: ['inkloop', 'pigment', 'gouache', 'colored pencil', 'pencil texture', 'jewel color', 'rune'],
  },
  {
    id: 'pp:InkloopPen',
    name: 'inkPen',
    call: "var pen = kit.inkPen(ctx, extraPalette); pen.seed('wing'); pen.shape(path, 'cobalt', '#211d1e', 1.8, 0.55)",
    principle:
      'Provide a deterministic seeded dip-pen (shape, line, oval, dot, hatch, band, at) so uneven ink jitter stays locked to each part across every animation frame with zero crawling or flashing.',
    terms: ['inkloop', 'rune', 'ink pen', 'hand-inked', 'hatching', 'crosshatch', 'storybook', 'woodcut', 'dip pen'],
  },
]);

export const EDITORIAL_KIT_HELPERS: readonly DrawKitHelperDescriptor[] = Object.freeze([
  {
    id: 'pp:EditorialBackdrop',
    name: 'editorialBackdrop',
    call: "kit.editorialBackdrop(ctx, w, h, t, { mode /* 'dark'|'paper' */, accent, focusX, focusY })",
    principle:
      'Alternate obsidian dark studio backdrops (radial spotlight + polar radar rings + subtle grain) with warm paper light backdrops (layered topographic contours + paper tooth) to pace explainers.',
    terms: ['editorial explainer', 'two polarity', 'obsidian backdrop', 'radar rings', 'topographic', 'carf', 'motion graphics explainer'],
  },
  {
    id: 'pp:EditorialLayout',
    name: 'editorialLayout',
    call: 'var grid = kit.editorialLayout(ctx, w, h, t, { mode, kicker, headline, accentPhrase, subline, source, caption, accent })',
    principle:
      'Lock copy onto a Swiss two-column editorial grid with tracked mono kicker slashes, tight-tracked display headline with single accent phrase, bottom-left citation, and a quiet lower caption safe-zone.',
    terms: ['editorial layout', 'swiss two column', 'kicker headline', 'explainer grid', 'safe caption', 'carf'],
  },
  {
    id: 'pp:EditorialReceipt',
    name: 'propReceipt',
    call: 'kit.propReceipt(ctx, cx, cy, scale, t, { title, badge, rows, totalLabel, totalValue, stampText, accent, angle })',
    principle:
      'Render a tactile serrated-edge thermal paper receipt with soft multi-layer cast shadow, monospace ledger rows, and an animated tilted rubber ink stamp.',
    terms: ['receipt', 'invoice', 'ledger', 'stamp', 'reported', 'thermal receipt', 'editorial prop'],
  },
  {
    id: 'pp:EditorialGlobe',
    name: 'propGlobe',
    call: 'kit.propGlobe(ctx, cx, cy, radius, t, { accent, banner, pills, rotY })',
    principle:
      'Draw an orthographic 3D-shaded dot-matrix globe with graticule lines, glowing animated great-circle arcs, pulsing node pins, floating callout pills, and an overlapping accent ribbon banner.',
    terms: ['globe', 'world map', 'dot matrix globe', 'great circle', 'jurisdictions', 'global reporting', 'editorial prop'],
  },
  {
    id: 'pp:EditorialIdCard',
    name: 'propIdCard',
    call: 'kit.propIdCard(ctx, cx, cy, scale, t, { header, country, code, accent })',
    principle:
      'Render a tilted beveled identification card with soft shadow, avatar silhouette, country label, micro barcode, and an animated circular verification checkmark badge.',
    terms: ['id card', 'tax residency', 'badge card', 'verified badge', 'editorial prop'],
  },
  {
    id: 'pp:EditorialFlipCalendar',
    name: 'propFlipCalendar',
    call: 'kit.propFlipCalendar(ctx, cx, cy, scale, t, { month, day, year, accent, flipProgress })',
    principle:
      'Render a physical 3D desk flip-calendar with stacked page depth, metallic spiral rings, header bar, tabular numeral, mid-card fold crease, and perspective page flip.',
    terms: ['calendar', 'flip calendar', 'deadline', 'date card', 'editorial prop'],
  },
  {
    id: 'pp:EditorialChecklist',
    name: 'propChecklistSheet',
    call: 'kit.propChecklistSheet(ctx, cx, cy, scale, t, { title, items, checkedCount, banner, footer, accent })',
    principle:
      'Render a tilted paper records checklist with accent top bar, animated progressive checkmarks, clean ledger rules, and an optional overlapping diagonal callout banner.',
    terms: ['checklist', 'my records', 'annual report', 'records sheet', 'ribbon banner', 'editorial prop'],
  },
  {
    id: 'pp:EditorialWalletTransfer',
    name: 'propWalletTransfer',
    call: 'kit.propWalletTransfer(ctx, cx, cy, scale, t, { fromLabel, toLabel, tokenLabel, accent })',
    principle:
      'Render tactile stitched dual wallets (dark leather vs accent leather) connected by an animated dashed arc and an embossed metallic token coin.',
    terms: ['wallet', 'transfer', 'coin', 'crypto wallet', 'swap', 'editorial prop'],
  },
]);

/** RGB raster (3 bytes per pixel). */
export interface CompositionRaster {
  width: number;
  height: number;
  data: Uint8Array | Buffer;
}

export interface CompositionMetrics {
  paperPct: number;
  inkPct: number;
  chromaPct: number;
  grain: number;
  diagnostics: string[];
}

/**
 * Deterministic zero-LLM pixel telemetry ported from `kevintngo/inkloop` (`measure.py`, MIT).
 * Calibrated so high-key editorial paper spreads pass without false-positive `sparse-ink` flags
 * while pure digital white still flags `flat-ground` and `sparse-ink`.
 */
export function measureComposition(r: CompositionRaster): CompositionMetrics {
  const { width, height, data } = r;
  const total = width * height;
  if (total === 0) return { paperPct: 0, inkPct: 0, chromaPct: 0, grain: 0, diagnostics: [] };
  const stride = Math.max(1, Math.ceil(Math.sqrt(total / 400_000)));
  let count = 0;
  let paper = 0;
  let ink = 0;
  let chroma = 0;
  let grainSum = 0;
  let pairs = 0;

  for (let y = 0; y < height; y += stride) {
    let prevWasPaper = false;
    let prevLuma = 0;
    for (let x = 0; x < width; x += stride) {
      const o = (y * width + x) * 3;
      const red = data[o] ?? 0;
      const green = data[o + 1] ?? 0;
      const blue = data[o + 2] ?? 0;
      const val = 0.299 * red + 0.587 * green + 0.114 * blue;
      const span = Math.max(red, green, blue) - Math.min(red, green, blue);
      count++;
      if (val <= 76) ink++;
      if (span >= 80 && val > 35) chroma++;
      const isPaper = val >= 190 && span <= 62;
      if (isPaper) {
        paper++;
        if (prevWasPaper) {
          grainSum += Math.abs(val - prevLuma);
          pairs++;
        }
      }
      prevWasPaper = isPaper;
      prevLuma = val;
    }
  }

  const paperPct = +((100 * paper) / count).toFixed(1);
  const inkPct = +((100 * ink) / count).toFixed(1);
  const chromaPct = +((100 * chroma) / count).toFixed(1);
  const grain = pairs > 0 ? +(grainSum / pairs).toFixed(2) : 0;
  const diagnostics: string[] = [];

  if (paperPct >= 30 && grain < 0.4) {
    diagnostics.push(
      'flat-ground: paper surface has near-zero tooth (grain < 0.4); add kit.inkPaper or subtle topographic texture.'
    );
  }
  if (chromaPct > 25) {
    diagnostics.push(
      'chroma-heavy: over 25% high-chroma area; restrain accents to focal hero props and leave quiet breathing room.'
    );
  }
  if (paperPct > 92 && inkPct < 1.0 && chromaPct < 1.0) {
    diagnostics.push(
      'sparse-ink: low silhouette contrast; strengthen anchor ink weight or enlarge focal hero prop.'
    );
  }

  return { paperPct, inkPct, chromaPct, grain, diagnostics };
}
