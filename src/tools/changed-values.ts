/**
 * NO VALUE IS CHANGED WITHOUT SAYING SO.
 *
 * The studio takes some values it cannot use and draws something else, and the reply said only "success": an opacity
 * of 1.7 is stored and drawn as 1, a blend mode it doesn't know is drawn as normal, a star with one point is drawn as
 * a line. Refusing a batch of two hundred items over one of these would cost more than it saves, so the nearest usable
 * value is sent instead (or the property is left out, and keeps its default), and the reply lists each one under
 * `changedValues`: where it was, what was asked, what was used.
 *
 * Sizes that cannot be drawn at all are refused instead (types/geometry-check.ts). Keyframe values are left alone.
 */
import { BlendModeSchema } from '../types/schemas.js';

export interface ChangedValue { at: string; asked: unknown; used?: unknown; why: string }
type Rec = Record<string, unknown>;
const isRec = (v: unknown): v is Rec => !!v && typeof v === 'object' && !Array.isArray(v);

/** The published list, and the rest the studio's renderer draws: those are not in the schema and work all the same. */
const BLENDS: readonly string[] = [...BlendModeSchema.options, 'hue', 'saturation', 'color', 'luminosity', 'add', 'subtract', 'average', 'negation', 'pin-light',
  'lighter', 'darker', 'copy', 'xor', 'source-over', 'source-in', 'source-out', 'source-atop', 'destination-over', 'destination-in', 'destination-out', 'destination-atop'];
const ALIGN: Readonly<Record<string, string>> = { left: 'left', center: 'center', right: 'right', start: 'left', end: 'right', centre: 'center', middle: 'center' };
const WEIGHTS: Readonly<Record<string, string>> = {
  thin: '100', extralight: '200', ultralight: '200', light: '300', regular: '400', book: '400', medium: '500', semibold: '600', demibold: '600',
  extrabold: '800', ultrabold: '800', heavy: '900', black: '900',
};
const WORDS: Readonly<Record<string, readonly string[]>> = {
  strokeCap: ['butt', 'round', 'square'], strokeJoin: ['miter', 'round', 'bevel'],
};
/** Line breaks a font has no glyph for: drawn as a box or nothing. A line feed is the break the studio draws. */
// eslint-disable-next-line no-control-regex
const ODD_BREAKS = /\r\n|[\u000B\u000C\u0085\u2028\u2029]/g;

type Fix = { used: unknown; why: string; silent?: boolean } | null;

function toNumber(v: unknown, unit: RegExp): number | null {
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  if (typeof v !== 'string') return null;
  const m = v.trim().toLowerCase().replace(unit, '').trim();
  return m !== '' && Number.isFinite(Number(m)) ? Number(m) : null;
}

/** What is sent for one property, or null when it is fine as it is. `used: undefined` leaves the property out. */
function fix(key: string, v: unknown, itemType: string | undefined): Fix {
  if (v === undefined || v === null) return null;
  if (typeof v === 'string' && /^[$={]/.test(v.trim())) return null; // a token or an expression, resolved later
  switch (key) {
    case 'opacity': case 'fillOpacity': case 'strokeOpacity': {
      const n = toNumber(v, /$^/);
      if (n === null) return key === 'opacity' ? null : { used: undefined, why: 'is a number from 0 to 1' }; // opacity: refused by name
      return n < 0 || n > 1 ? { used: Math.min(1, Math.max(0, n)), why: 'goes from 0 to 1' } : null;
    }
    case 'shadowBlur': return typeof v === 'number' && v < 0 ? { used: 0, why: 'cannot be negative' } : null;
    case 'rotation': {
      if (typeof v !== 'string') return null;
      const n = toNumber(v, /(deg|°)$/);
      return n === null ? { used: undefined, why: 'is a number of degrees' } : { used: n, why: '', silent: true };
    }
    case 'letterSpacing': {
      if (typeof v === 'number') return null;
      const n = toNumber(v, /px$/);
      return n === null ? { used: undefined, why: 'is a number of pixels' } : { used: n, why: '', silent: true };
    }
    case 'lineHeight': {
      const n = toNumber(v, /$^/);
      return n !== null && n <= 0 ? { used: undefined, why: 'must be more than 0, so the default spacing is used' } : null;
    }
    case 'blendMode': {
      const n = typeof v === 'string' ? v.trim().replace(/([a-z])([A-Z])/g, '$1-$2').replace(/[\s_]+/g, '-').toLowerCase() : '';
      if (BLENDS.includes(n)) return n === v ? null : { used: n, why: '', silent: true };
      return { used: undefined, why: `is one of ${BLENDS.slice(0, 16).join(', ')}` };
    }
    case 'textAlign': case 'justification': {
      const n = typeof v === 'string' ? ALIGN[v.trim().toLowerCase()] : undefined;
      if (n) return n === v ? null : { used: n, why: '', silent: true };
      return { used: undefined, why: 'is left, center or right' };
    }
    case 'fontWeight': {
      const s = String(v).trim().toLowerCase();
      if (/^(normal|bold|bolder|lighter)$/.test(s)) return null;
      const n = Number(s);
      if (s !== '' && Number.isFinite(n)) return n >= 1 && n <= 1000 ? null : { used: String(Math.min(1000, Math.max(1, n))), why: 'goes from 1 to 1000' };
      const known = WEIGHTS[s.replace(/[\s_-]/g, '')];
      return known ? { used: known, why: '', silent: true } : { used: undefined, why: 'is normal, bold or a number such as 600' };
    }
    case 'strokeCap': case 'strokeJoin': {
      const n = typeof v === 'string' ? v.trim().toLowerCase() : '';
      if (WORDS[key]!.includes(n)) return n === v ? null : { used: n, why: '', silent: true };
      return { used: undefined, why: `is ${WORDS[key]!.join(', ')}` };
    }
    case 'sides': return itemType === 'polygon' && typeof v === 'number' && v < 3 ? { used: 3, why: 'of a polygon is at least 3' } : null;
    case 'points': return itemType === 'star' && typeof v === 'number' && v < 3 ? { used: 3, why: 'of a star is at least 3' } : null;
    case 'content': {
      if (typeof v !== 'string') return null;
      const n = v.replace(ODD_BREAKS, '\n');
      return n === v ? null : { used: n, why: '', silent: true };
    }
    default: return null;
  }
}
const KEYS = ['opacity', 'fillOpacity', 'strokeOpacity', 'shadowBlur', 'rotation', 'letterSpacing', 'lineHeight', 'blendMode', 'textAlign', 'justification', 'fontWeight', 'strokeCap', 'strokeJoin', 'sides', 'points', 'content'] as const;

/** One record of item properties. Returns the same object when nothing changed. */
function fixRecord(rec: Rec, at: string, itemType: string | undefined, out: ChangedValue[]): Rec {
  let next = rec;
  for (const key of KEYS) {
    if (!Object.hasOwn(rec, key)) continue;
    const f = fix(key, rec[key], itemType);
    if (!f) continue;
    if (next === rec) next = { ...rec };
    if (f.used === undefined) delete next[key]; else next[key] = f.used;
    if (!f.silent) out.push({ at: `${at}${key}`, asked: rec[key], ...(f.used === undefined ? {} : { used: f.used }), why: f.used === undefined ? `${key} ${f.why}; not applied` : `${key} ${f.why}` });
  }
  return next;
}

/** The records an item call or op carries: its own fields, `properties` or `params`, `create`, and each of `items`. */
function fixCarrier(rec: Rec, at: string, inherited: string | undefined, own: boolean, out: ChangedValue[]): Rec {
  const itemType = typeof rec.itemType === 'string' ? rec.itemType : inherited;
  let next = own ? fixRecord(rec, at, itemType, out) : rec;
  const put = (k: string, v: unknown) => { if (v !== next[k]) next = { ...next, [k]: v }; };
  for (const k of ['properties', 'params']) if (isRec(next[k])) put(k, fixRecord(next[k] as Rec, `${at}${k}.`, itemType, out));
  if (isRec(next.create)) put('create', fixCarrier(next.create, `${at}create.`, itemType, true, out));
  if (Array.isArray(next.items)) {
    const was = next.items as unknown[];
    const now = was.map((it, i) => (isRec(it) ? fixCarrier(it, `${at}items[${i}].`, typeof it.type === 'string' ? it.type : itemType, true, out) : it));
    if (now.some((v, i) => v !== was[i])) put('items', now);
  }
  return next;
}

const ITEM_OPS = new Set(['create', 'modify', 'patch', 'create_many', 'ring', 'grid', 'link']);
const ITEM_TOOLS = new Set(['pinepaper_create_item', 'pinepaper_modify_item', 'pinepaper_batch_create', 'pinepaper_batch_modify']);

/** The call with each unusable value replaced, and what was replaced. The caller's own objects are not touched. */
export function fixUnusableValues(toolName: string, args: Rec): { args: Rec; changed: ChangedValue[] } {
  const changed: ChangedValue[] = [];
  if (!isRec(args)) return { args, changed };
  if (ITEM_TOOLS.has(toolName)) return { args: fixCarrier(args, '', undefined, false, changed), changed };
  if (toolName !== 'pinepaper_agent_batch_execute' || !Array.isArray(args.operations)) return { args, changed };
  const was = args.operations as unknown[];
  const now = was.map((op, i) => (isRec(op) && ITEM_OPS.has(String(op.type)) ? fixCarrier(op, `operations[${i}].`, undefined, true, changed) : op));
  return { args: now.some((v, i) => v !== was[i]) ? { ...args, operations: now } : args, changed };
}

const LISTED = 12;
/** The reply's field: a batch that has the same mistake on every item doesn't fill the reply with it. */
export function changedValuesField(changed: readonly ChangedValue[]): { changedValues?: unknown[] } {
  if (!changed.length) return {};
  const short = changed.slice(0, LISTED).map((c) => (typeof c.asked === 'string' && c.asked.length > 60 ? { ...c, asked: `${c.asked.slice(0, 60)}…` } : c));
  return { changedValues: changed.length > LISTED ? [...short, `and ${changed.length - LISTED} more`] : short };
}
