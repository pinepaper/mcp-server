/**
 * THE CLOUD'S CRAFT TOOLS, LOCALLY (1.6.21): pinepaper_draw_weave, _draw_knots,
 * _draw_sashiko, _draw_subdivision and pinepaper_ui_kit.
 *
 * mcp-cloud authors them and this package does not fork them: the generators,
 * the public JSON schemas and the UI kit runtime are vendored whole by
 * scripts/sync-design-systems.mjs (src/vendor/design/, check:design fails on a
 * drift). What lives here is only what differs between the two doors:
 *
 *   - THE WORDS. Upstream descriptions say the call is recorded on a cloud
 *     canvas, costs $0.001 and is drawn by pinepaper_render. Locally the call
 *     draws on the studio canvas at once and is free, so those clauses go.
 *   - THE FRAME. The generators default to a 1280x720 rectangle. The handler
 *     asks the studio for its canvas first and passes it as bounds.
 *   - THE IDS. The generators name items `${prefix}_warp_0`…; a second weave
 *     with the same prefix would re-register the first one's ids. Each call
 *     gets its own prefix.
 *   - THE TYPE. The kit sets type in Geist. The studio registers only Inter,
 *     so the call loads Geist and Geist Mono first, as
 *     brand_kit loads a brand's faces (emitEnsureFont: the studio, then Google
 *     Fonts). If that fails the kit draws in Inter, the studio's own face, and
 *     the result says which face it used.
 *   - THE BRAND. The engine's applyBrandKit recolours what is on the canvas and
 *     keeps nothing. pinepaper_brand_kit set leaves the active brand on
 *     window.__ppActiveBrand, and the UI kit draws in it when the call names no
 *     brand of its own — the cloud does the same from the scene's brand_kit op
 *     (ui-kit-attach.ts).
 */
import type { Tool } from '../mcp/index.js';
import { generateTextileCode } from '../vendor/design/textile-weave-generator.js';
import { generateRecursiveSubdivisionCode } from '../vendor/design/recursive-subdivision-generator.js';
import { textileTools } from '../vendor/design/textile-tool-schema.js';
import { subdivisionTools } from '../vendor/design/subdivision-tool-schema.js';
import { UI_KIT_RUNTIME } from '../vendor/design/ui-kit-runtime.js';
import { UI_KIT_ACTIONS, uiKitTools, uiKitProblems, generateUiKitCode } from '../vendor/design/ui-kit-tool-schema.js';
import { emitEnsureFont, PAGE_IS_LIGHT_JS } from '../types/code-generator.js';
import type {
  DrawWeaveInput,
  DrawKnotsInput,
  DrawSashikoInput,
  DrawSubdivisionInput,
  UiKitInput,
} from '../types/schemas.js';
import { jsLiteral } from '../utils/js-literal.js';

export const CRAFT_TOOL_NAMES = [
  'pinepaper_draw_weave',
  'pinepaper_draw_knots',
  'pinepaper_draw_sashiko',
  'pinepaper_draw_subdivision',
  'pinepaper_ui_kit',
] as const;

export interface CraftBounds { x: number; y: number; width: number; height: number }

/** Where the kit declares its default faces; replaced by the faces this studio actually loaded. */
const KIT_DEFAULT_FONTS = "fonts: { heading: 'Geist', body: 'Geist', mono: 'Geist Mono' }";
const KIT_LOADED_FONTS = 'fonts: { heading: __kitFace, body: __kitFace, mono: __kitMono }';

/** Cloud-only clauses in the upstream words, and what they say locally. */
function localWords(text: string): string {
  return text
    .replace(/\[Cost: [^\]]*\]/g, '')
    .replace(/Appends to canvas state[^.]*\./g, 'Draws on the canvas as ordinary items you can select and edit.')
    .replace(/Recorded on your cloud canvas and drawn by pinepaper_render\./g, 'Draws on the canvas at once.')
    .replace(/\(default: full canvas 1280x720 or 1080x1350\)/g, '(default: the canvas)')
    .replace(/\(default Geist\)/g, '(default Inter)')
    .replace('Thread stroke width in px (default: 1.8).', 'Thread stroke width in px (default: 84% of density, so the threads nearly touch).')
    .replace('Default knot bead radius in px (default: 5).', "Default knot bead radius in px (default: 1.5% of the page's width, less where the points stand close).")
    .replace('Weave layer opacity (0.0 to 1.0, default: 0.85).', 'Weave layer opacity (0.0 to 1.0, default: 1).')
    .replace('toggle: height in points (default 31).', 'toggle: height in points (default 31, as on a phone; without a place it is larger, for a page of its own).')
    .replace('hishi/kaki_no_hana = diamond grid with persimmon flower intersections.', 'hishi = diamond grid; kaki_no_hana draws the same diamonds.')
    .replace(/[ \t]{2,}/g, ' ')
    .trim();
}

function localise<T>(value: T): T {
  if (typeof value === 'string') return localWords(value) as T;
  if (Array.isArray(value)) return value.map(localise) as T;
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value)) out[k] = k === 'description' || typeof v === 'object' ? localise(v) : v;
    return out as T;
  }
  return value;
}

const TITLES: Record<string, string> = {
  pinepaper_draw_weave: 'Draw Weave',
  pinepaper_draw_knots: 'Draw Knots',
  pinepaper_draw_sashiko: 'Draw Sashiko',
  pinepaper_draw_subdivision: 'Draw Subdivision',
  pinepaper_ui_kit: 'UI Kit',
};

/** The five tool definitions: upstream schemas, local words. */
export function craftToolDefinitions(): Tool[] {
  return [...textileTools(), ...subdivisionTools(), ...uiKitTools()].map((t) => {
    const def = localise(t) as { name: string; description: string; inputSchema: Tool['inputSchema'] };
    if (def.name === 'pinepaper_draw_knots') {
      def.description += ' Needs points: the knots go exactly where you put them.';
    }
    if (def.name === 'pinepaper_ui_kit') {
      def.description += ` Actions: ${UI_KIT_ACTIONS.join(', ')}.`;
    }
    return {
      name: def.name,
      annotations: {
        title: TITLES[def.name] ?? def.name,
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: false,
        openWorldHint: false,
      },
      description: def.description,
      inputSchema: def.inputSchema,
    };
  });
}

/** JS that answers the canvas rectangle the craft tools fill by default. */
export const CRAFT_FRAME_JS =
  '(function(){ var c = app.getCanvasSize ? app.getCanvasSize() : null;' +
  ' return c && c.width > 0 && c.height > 0 ? { x: 0, y: 0, width: c.width, height: c.height } : null; })()';

type Mend = readonly [from: string, to: string];

/**
 * What is put right in the shared generators' page code after it is written: they are copies and are not edited here. A line
 * that has changed upstream is left as it comes, and drawings-come-out-as-asked.test.ts says that its mend can go.
 */
export const CRAFT_MENDS = {
  /** Each stretch of thread lies over a crossing, not between two, and the slant is one step a row. */
  weave: [
    ['dashOffset: (colIdx % 2 === 0) ? 0 : pitch,', 'dashOffset: (colIdx % 2 === 0) ? pitch / 2 : pitch * 1.5,'],
    ['dashOffset: (rowIdx % 2 === 0) ? pitch : 0,', 'dashOffset: (rowIdx % 2 === 0) ? pitch * 1.5 : pitch / 2,'],
    ['const phase = (rowIdx * pitch) % (floatLen * 2);', 'const phase = ((rowIdx + .5) * pitch) % (floatLen + pitch);'],
    ['const phase = dir === 1 ? ((rowIdx * pitch) % (floatLen * 2)) : (((1000 - rowIdx) * pitch) % (floatLen * 2));',
      'const phase = ((dir === 1 ? rowIdx + .5 : 3e4 - rowIdx + .5) * pitch) % (floatLen + pitch);'],
    ['strokeCap: "round"', 'strokeCap: "butt"'],
  ],
  /** The thread shows as turns, the light is a glint, and a roll is centred on its point with its shadow under all of it. */
  knots: [
    ['const kx = k.x, ky = k.y;', `const __half = knotType === "bullion_roll" ? (k.length || (k.radius || defR) * 4) / 2 : 0, __turn = ((k.angle || 0) * Math.PI) / 180;
    const kx = k.x - Math.cos(__turn) * __half, ky = k.y - Math.sin(__turn) * __half;`],
    ['const t = s / steps;', 'const t = s / (steps - 1);'],
    ['strokeColor: hi,\n          strokeWidth: 0.8', 'strokeColor: sh,\n          strokeWidth: Math.max(0.6, kr * 0.1)'],
    [`const innerCoil = new paper.Path.Circle({
        center: [kx + kr * 0.1, ky + kr * 0.1],
        radius: Math.max(1, kr * 0.55),
        fillColor: null,
        strokeColor: col,
        strokeWidth: Math.max(0.8, kr * 0.28)
      });`, `const innerCoil = new paper.Path({
        segments: Array.from({ length: 49 }, function(_, i) { const a = i / 48 * Math.PI * 5, q = kr * (.1 + .78 * i / 48); return [kx + Math.cos(a) * q, ky + Math.sin(a) * q]; }),
        fillColor: null,
        strokeColor: sh,
        strokeWidth: Math.max(0.6, kr * 0.13),
        strokeCap: "round"
      });`],
    ['radius: Math.max(0.8, kr * 0.3),', 'radius: Math.max(0.6, kr * 0.14),'],
  ],
  /** The leaves of the hemp star: from the middle of every triangle a stitch to each of its corners. */
  asanoha: [
    ['        angles.forEach(angDeg => {', `        [30, 90].forEach(function(mid) {
          const r = S / Math.sqrt(3), gx = mx + Math.cos(mid * Math.PI / 180) * r, gy = my + Math.sin(mid * Math.PI / 180) * r;
          [mid + 180, mid + 60, mid - 60].forEach(function(to) {
            const ux = Math.cos(to * Math.PI / 180), uy = Math.sin(to * Math.PI / 180);
            items.push(new paper.Path.Line({ from: [gx, gy], to: [gx + ux * (r - vertexGap), gy + uy * (r - vertexGap)], strokeColor: threadColor,
              strokeWidth: threadWidth, strokeCap: "round", dashArray: [stitchLen, gapLen], opacity: opacity }));
          });
        });
        angles.forEach(angDeg => {`],
  ],
} satisfies Record<string, readonly Mend[]>;

const mended = (code: string, mends: readonly Mend[]): string => mends.reduce((c, [from, to]) => c.split(from).join(to), code);

/** Solid threads that nearly touch, where the call names neither a thickness nor a colour: hairlines at 40% read as a grid, not as cloth. */
function weaveDefaults(input: DrawWeaveInput): Record<string, unknown> {
  const kind = input.weave ?? 'plain';
  const pitch = kind === 'basket' ? Math.max(8, input.density ?? 18) : Math.max(4, input.density ?? (kind === 'plain' ? 16 : 14));
  const [warpColor, weftColor] = { plain: ['#64748b', '#cbd5e1'], twill: ['#1e3a8a', '#cbd5e1'], herringbone: ['#1e3a8a', '#cbd5e1'], basket: ['#b45309', '#d97706'] }[kind];
  return {
    threadThickness: Math.round(pitch * 8.4) / 10, warpColor, weftColor, opacity: 1, ...input,
    // A block starts on a thread, so that the slants of two blocks meet.
    chevronWidth: Math.max(1, Math.round((input.chevronWidth ?? 140) / pitch)) * pitch,
  };
}

/** A prefix no earlier call used: the generators register items by prefix + index. */
export function craftPrefix(base: string): string {
  return `${base}_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
}

/**
 * A drawing that covers the whole page is a cloth, and what is on the page lies on it: it goes behind everything except
 * other page-sized sheets, which it is drawn over.
 */
const BEHIND_THE_WORK_JS = `
  (function() {
    var c = app.canvasSize, b = __made && __made.bounds, layer = __made && __made.parent;
    if (!c || !b || !layer) return;
    var covers = function(r) { return r && r.x <= 1 && r.y <= 1 && r.right >= c.width - 1 && r.bottom >= c.height - 1; };
    if (!covers(b)) return;
    var above = layer.children.filter(function(k) { return k !== __made && !covers(k.bounds); })[0];
    if (above && above.index < __made.index) __made.insertBelow(above);
  })();`;

/** The generator's value is a Group; the result reports how many items the call registered instead. */
function reported(code: string, tool: string, frame?: CraftBounds, trim = false): string {
  // Stitches run on past the edge of a cloth smaller than the page: cut them where the cloth ends.
  const cut = trim && frame ? `
  __made.insertChild(0, new paper.Path.Rectangle({ point: [${frame.x}, ${frame.y}], size: [${frame.width}, ${frame.height}], insert: false }));
  __made.clipped = true;` : '';
  // w and h: the diamond patterns read them in the page and the generator has them only while it writes. They are the far edges, so that a cloth away from the page's corner is stitched too.
  return `(function() {
  var __before = app.itemRegistry ? app.itemRegistry.getAll().length : 0;
  var w = ${(frame?.x ?? 0) + (frame?.width ?? 1280)}, h = ${(frame?.y ?? 0) + (frame?.height ?? 720)};
${code.replace('\n(function() {', '\n  var __made = (function() {')}${cut}${BEHIND_THE_WORK_JS}
  return { success: true, tool: ${jsLiteral(tool)}, itemCount: app.itemRegistry ? app.itemRegistry.getAll().length - __before : null };
})();`;
}

export function generateDrawWeave(input: DrawWeaveInput, frame?: CraftBounds): string {
  const bounds = input.bounds ? { ...frame, ...input.bounds } : frame;
  return reported(mended(generateTextileCode({ ...weaveDefaults(input), type: input.weave ?? 'plain', bounds, idPrefix: craftPrefix(`${input.weave ?? 'plain'}_weave`) } as never), CRAFT_MENDS.weave), 'pinepaper_draw_weave');
}

/** 1.5% of the page's width, and less where the points stand closer than two such knots. */
function knotRadius(points: ReadonlyArray<{ x: number; y: number }>, frame?: CraftBounds): number {
  let near = Infinity;
  const some = points.slice(0, 400);
  some.forEach((a, i) => { for (const b of some.slice(i + 1)) near = Math.min(near, Math.hypot(a.x - b.x, a.y - b.y) || Infinity); });
  return Math.round(Math.max(3, Math.min((frame?.width ?? 1080) * 0.015, near * 0.42)) * 10) / 10;
}

export function generateDrawKnots(input: DrawKnotsInput, frame?: CraftBounds): string {
  return reported(mended(generateTextileCode({ defaultRadius: knotRadius(input.points ?? [], frame), ...input, type: 'knots', idPrefix: craftPrefix('embroidery_knot') } as never), CRAFT_MENDS.knots), 'pinepaper_draw_knots');
}

export function generateDrawSashiko(input: DrawSashikoInput, frame?: CraftBounds): string {
  const bounds: CraftBounds = { x: 0, y: 0, width: 1280, height: 720, ...frame, ...input.bounds };
  return reported(mended(generateTextileCode({ ...input, type: 'sashiko', bounds, idPrefix: craftPrefix(`sashiko_${input.pattern ?? 'seigaiha'}`) } as never), CRAFT_MENDS.asanoha), 'pinepaper_draw_sashiko', bounds, !!input.bounds);
}

export function generateDrawSubdivision(input: DrawSubdivisionInput, frame?: CraftBounds): string {
  const bounds = input.bounds ? { ...frame, ...input.bounds } : frame;
  return reported(generateRecursiveSubdivisionCode({ ...input, bounds, idPrefix: input.idPrefix ?? craftPrefix('subdiv') } as never), 'pinepaper_draw_subdivision');
}

/**
 * The kit draws a single piece as large as it is on a phone's screen, which on a page of its own is half the width, and a
 * switch 7% of it. Left without a place and a size, a card is 80% of the short side here and a switch grows with it, its label beside
 * it on the page. One that is put somewhere shares the page with others, and keeps the kit's size. A label shows on a dark page
 * either way. Page code, put between the kit and the call.
 */
const KIT_FITS_PAGE_JS = `  (function() {
    var c = app.getCanvasSize ? app.getCanvasSize() : null;
    if (!c || !(c.width > 0) || !(c.height > 0)) return;
    var m = Math.min(c.width, c.height);
    var grow = function(name, fit) {
      var draw = UIKit[name];
      if (typeof draw !== 'function') return;
      UIKit[name] = function(o) {
        var alone = o && typeof o === 'object' && !Array.isArray(o) && o.kind !== 'phone' && !o.phone && ['x', 'y', 'width', 'height', 'scale', 'size'].every(function(k) { return o[k] === undefined; });
        return draw.apply(UIKit, alone ? [Object.assign(fit(o), o)] : arguments);
      };
    };
    grow('notifications', function(o) { return { scale: Math.min(.8 * m / 360, .68 * c.height / (84 * Math.max(1, (o.items || []).length))) }; });
    grow('adCard', function() { return { scale: .8 * m / 360 }; });
    grow('calendarCard', function(o) { return { scale: Math.min(.8 * m / 340, .8 * c.height / (110 + 46 * (o.events || [1, 2]).length)) }; });
    grow('promptBox', function() { return { scale: .84 * m / 640 * (c.width > c.height ? 1 : 1.35), width: .84 * m }; });
    grow('toggle', function(o) {
      var room = o.label ? 14 + 9.4 * String(o.label).length : 0, s = Math.min(3.5 * m / 720, .84 * m / (51 + room));
      return { scale: s, x: c.width / 2 + room * s / 2 };
    });
    var toggle = UIKit.toggle;
    UIKit.toggle = function(o) { return toggle.call(UIKit, o && o.labelColor === undefined && !o.phone && !${PAGE_IS_LIGHT_JS} ? Object.assign({ labelColor: '#ffffff' }, o) : o); };
  })();`;

/** Problems with a ui_kit call, in the kit's own words. Empty when it draws. */
export function uiKitCallProblems(input: UiKitInput): string[] {
  return uiKitProblems(input as Record<string, unknown>);
}

/**
 * The kit, its faces loaded, the canvas brand when the call names none, then the
 * call. Null when the call cannot draw (see uiKitCallProblems).
 */
export function generateUiKit(input: UiKitInput): string | null {
  const call = generateUiKitCode(input as Record<string, unknown>);
  if (!call) return null;
  if (!UI_KIT_RUNTIME.includes(KIT_DEFAULT_FONTS)) {
    // The kit's defaults moved upstream; craft-tools.test.ts fails on this too.
    throw new Error('ui_kit: the vendored kit no longer declares its default fonts where this package expects them');
  }
  const brand = (input as { brand?: { headingFont?: unknown; bodyFont?: unknown } }).brand;
  const brandFaces = [brand?.headingFont, brand?.bodyFont].filter((f): f is string => typeof f === 'string' && /^[\w \-]{1,60}$/.test(f.trim()));
  const ensure = (family: string, slot: string) =>
    `  ${slot} = await (async function() {${emitEnsureFont(family).replace(/\n/g, '\n  ')}\n    return __font;\n  })();\n  if (${slot}) __fonts.push(${slot});`;
  const runtime = UI_KIT_RUNTIME.replace(KIT_DEFAULT_FONTS, KIT_LOADED_FONTS);
  return `// UI kit: ${input.action}
(async function() {
  const __fonts = [];
  let __geist, __geistMono, __b;
${ensure('Geist', '__geist')}
${ensure('Geist Mono', '__geistMono')}
${[...new Set(brandFaces.map((f) => f.trim()))].map((f) => ensure(f, '__b')).join('\n')}
  // Geist is the kit's face; a studio that cannot load it draws in Inter, its own face, not a browser substitute.
  var __kitFace = (__geist && __geist.available === false) ? 'Inter' : 'Geist';
  var __kitMono = (__geistMono && __geistMono.available === false) ? 'monospace' : 'Geist Mono';
${runtime}
${brand ? '' : "  if (typeof window !== 'undefined' && window.__ppActiveBrand) UIKit.brand(window.__ppActiveBrand);\n"}  var __before = app.itemRegistry ? app.itemRegistry.getAll().length : 0;
${KIT_FITS_PAGE_JS}
${call}
  return { success: true, tool: 'pinepaper_ui_kit', action: ${jsLiteral(input.action)},
    itemCount: app.itemRegistry ? app.itemRegistry.getAll().length - __before : null,
    face: __kitFace, brand: ${brand ? "'call'" : "(typeof window !== 'undefined' && window.__ppActiveBrand) ? 'active brand kit' : 'kit defaults'"},
    ...(__fonts.length ? { fonts: __fonts } : {}) };
})();`;
}
