/**
 * Batch macros: ring, grid, orbit, stagger, patch and create_many (and keys on any of them that animate), expanded into the
 * batch's own ops before any code is generated.
 *
 * A macro is shorthand, not a second implementation. A ring of twelve is twelve
 * `create` ops (create_item's emitter: its property check, brand defaults and
 * font loading) and, when it animates, twelve `keyframe_animate` ops. So every
 * element fills a `$N` slot like any create, the atomic rollback removes it,
 * and a failure names the element. The first version of this called
 * app.create(type, {x, y}, props): the engine takes (type, params), so every
 * property was dropped and the ring still reported success.
 *
 * `$N` is the Nth item the batch has CREATED (only `create` claims a slot; see
 * generateAgentBatchExecute), so the slot of each element is known here.
 */

import {
  ensureWcagAAContrast,
  parseColorRgb,
  resolveDesignGraphLayout,
  resolveDesignRegister,
  type DesignComponentLayoutInput,
  type DesignLayoutRelationType,
  type DesignMotionCadence,
  type DesignPaletteTokens,
  type DesignSlotName,
  type DesignTypographyTokens,
  type ResolvedDesignRegister,
} from '../ontology/ontology-compiler.js';

type Op = Record<string, unknown>;
type Pt = { x: number; y: number };

const MAX_ELEMENTS = 200;
/** Sizes past which a dashboard or title macro would expand into thousands of ops; refused, naming the limit. */
const MACRO_MAX_POINTS = 200;
const MACRO_MAX_SERIES = 8;
const MACRO_MAX_LABELS = 60;
const MACRO_MAX_TEXT = 60;
const MACRO_MAX_BEATS = 12;

function point(v: unknown, fallback: Pt): Pt {
  if (Array.isArray(v) && v.length >= 2) return { x: Number(v[0]), y: Number(v[1]) };
  if (v && typeof v === 'object') {
    const p = v as { x?: unknown; y?: unknown };
    return { x: Number(p.x ?? fallback.x), y: Number(p.y ?? fallback.y) };
  }
  return fallback;
}

function num(v: unknown, fallback: number): number {
  const n = Number(v);
  return v !== undefined && Number.isFinite(n) ? n : fallback;
}

const round = (n: number, d = 2) => Number(n.toFixed(d));

function hexLuminance(raw: string): number {
  const s = raw.trim();
  const h6 = /#([0-9a-f]{6})\b/i.exec(s);
  const h3 = !h6 ? /#([0-9a-f]{3})\b/i.exec(s) : null;
  const hex = h6 ? h6[1]! : h3 ? h3[1]!.split('').map((c) => c + c).join('') : null;
  if (hex) {
    const r = parseInt(hex.slice(0, 2), 16) / 255;
    const g = parseInt(hex.slice(2, 4), 16) / 255;
    const b = parseInt(hex.slice(4, 6), 16) / 255;
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  }
  const rgbM = /\brgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/i.exec(s);
  if (rgbM) {
    return (0.2126 * Number(rgbM[1]) + 0.7152 * Number(rgbM[2]) + 0.0722 * Number(rgbM[3])) / 255;
  }
  return 0.9;
}

export class BatchMacroError extends Error {}

const MAX_KEYS = 100000;
const KEY_COLUMNS_EXAMPLE = '{"time":[0,1],"x":[100,400],"easing":"easeOut"}';

/**
 * keys: the same keyframes by column, one list per property under one header. A dense track pays for its numbers
 * and nothing else. A null in a column means that key does not set that property, as a key object leaving it out.
 */
export function expandKeyColumns(keys: unknown, tag: string): Array<{ time: number; properties: Record<string, unknown>; easing?: string }> {
  const refuse = (why: string): never => { throw new BatchMacroError(`${tag}: keys ${why} keys is one list per property under a time list: ${KEY_COLUMNS_EXAMPLE}.`); };
  if (!keys || typeof keys !== 'object' || Array.isArray(keys)) return refuse('must be an object of columns.');
  const { time, easing, ...columns } = keys as Record<string, unknown>;
  // An evenly spaced track (anything baked at a frame rate) needs no time column at all.
  let times: unknown[];
  if (time && typeof time === 'object' && !Array.isArray(time)) {
    const { step, count, from = 0 } = time as Record<string, unknown>;
    if (typeof step !== 'number' || !(step > 0) || !Number.isFinite(step)) return refuse('time.step must be the seconds between keys.');
    if (typeof count !== 'number' || !Number.isInteger(count) || count < 1 || count > MAX_KEYS) return refuse(`time.count must be a whole number of keys, 1 to ${MAX_KEYS}.`);
    if (typeof from !== 'number' || !Number.isFinite(from)) return refuse('time.from must be the first key\'s seconds.');
    times = Array.from({ length: count }, (_, i) => Number((from + i * step).toFixed(6)));
  } else if (!Array.isArray(time) || !time.length) {
    return refuse('needs a non-empty time list, or {step, count}.');
  } else {
    times = time;
  }
  times.forEach((t, i) => { if (typeof t !== 'number' || !Number.isFinite(t)) refuse(`time[${i}] is not a number of seconds.`); });
  // A key's own options have no column: a column is a property, so these would be set on the item.
  for (const reserved of ['properties', 'interpolation', 'hold']) {
    if (reserved in columns) refuse(`has a ${reserved} column, and every column but time and easing is a property. Use keyframes for that key.`);
  }
  for (const [name, col] of Object.entries(columns)) {
    if (!Array.isArray(col)) refuse(`${name} must be a list, one value per time.`);
    else if (col.length !== times.length) refuse(`${name} has ${col.length} value${col.length === 1 ? '' : 's'}, and time has ${times.length}.`);
  }
  if (easing !== undefined && typeof easing !== 'string') {
    if (!Array.isArray(easing)) refuse('easing must be a name, or a list with one name or null per time.');
    else if (easing.length !== times.length) refuse(`easing has ${easing.length} value${easing.length === 1 ? '' : 's'}, and time has ${times.length}.`);
  }
  return times.map((t, i) => {
    const properties: Record<string, unknown> = {};
    for (const [name, col] of Object.entries(columns)) {
      const v = (col as unknown[])[i];
      if (v !== null && v !== undefined) properties[name] = v;
    }
    if (!Object.keys(properties).length) refuse(`has no value for the key at time ${String(t)}.`);
    const e = Array.isArray(easing) ? easing[i] : easing;
    return { time: t as number, properties, ...(typeof e === 'string' ? { easing: e } : {}) };
  });
}

/** An op or tool call with keys turned into the keyframes they stand for; one without keys comes back as it was. */
export function withKeyColumns<T extends Record<string, unknown>>(op: T, tag: string): T {
  if (op.keys === undefined) return op;
  if (op.keyframes !== undefined) throw new BatchMacroError(`${tag}: pass keys or keyframes, not both.`);
  const { keys, ...rest } = op;
  let cleanKeys = keys;
  let hoistedEasingAt: 'arrival' | 'departure' | undefined;
  if (keys && typeof keys === 'object' && !Array.isArray(keys)) {
    const rec = keys as Record<string, unknown>;
    if (rec.easingAt === 'arrival' || rec.easingAt === 'departure') {
      hoistedEasingAt = rec.easingAt;
      const { easingAt: _ea, ...stripped } = rec;
      cleanKeys = stripped;
    }
  }
  return {
    ...rest,
    ...(hoistedEasingAt !== undefined && rest.easingAt === undefined ? { easingAt: hoistedEasingAt } : {}),
    keyframes: expandKeyColumns(cleanKeys, tag),
  } as unknown as T;
}

/**
 * keyframe_animate's own `easing`, beside keyframes or keys: the easing of every key that names none. It was read by
 * neither door (the tool reported it as ignored, the batch op said nothing) and the track drew linear. Returns the op
 * with keyframes expanded and the default applied, and without `easing`, which nothing downstream reads.
 */
export function withKeyframeDefaults<T extends Record<string, unknown>>(op: T, tag: string): T {
  const expanded = withKeyColumns(op, tag);
  if (expanded.easing === undefined) return expanded;
  const bezier = Array.isArray(expanded.easing) && expanded.easing.length === 4 && expanded.easing.every((n) => typeof n === 'number' && Number.isFinite(n));
  if (!bezier && (typeof expanded.easing !== 'string' || !expanded.easing)) throw new BatchMacroError(`${tag}: easing is the name of an easing (e.g. "easeOut") or four Bézier numbers, applied to every key that names none.`);
  const { easing, ...rest } = expanded;
  const kfs = rest.keyframes;
  // The one key whose easing shapes nothing is left without one: the first by time (an easing shapes the move ARRIVING
  // at its key), or the last under easingAt: 'departure'. Given the default, it drew the "easing on the first key has
  // no effect" warning for an easing the caller never put there. An appended track has a key before its first.
  const appended = rest.append === true || rest.mode === 'merge';
  const times = Array.isArray(kfs) ? kfs.map((k) => (k && typeof k === 'object' ? Number((k as Record<string, unknown>).time) : NaN)).filter((t) => Number.isFinite(t)) : [];
  const idle = appended || times.length < 2 ? NaN : (rest.easingAt === 'departure' ? Math.max(...times) : Math.min(...times));
  return {
    ...rest,
    ...(Array.isArray(kfs) ? { keyframes: kfs.map((k) => (k && typeof k === 'object' && !Array.isArray(k) && (k as Record<string, unknown>).easing === undefined && Number((k as Record<string, unknown>).time) !== idle ? { ...(k as Record<string, unknown>), easing } : k)) } : {}),
  } as unknown as T;
}

/** Keyframes a macro was given, under any of the names the batch takes. */
function keyframesOf(op: Op, tag: string): unknown[] | null {
  const k = withKeyColumns(op, tag).keyframes;
  return Array.isArray(k) && k.length ? k : null;
}

const CREATE_MANY_KEYS = new Set(['type', 'itemType', 'name', 'properties', 'items', 'duration', 'easing', 'loop', '_step']);

interface ManyItemMotion {
  vx?: unknown;
  vy?: unknown;
  keys?: unknown;
  keyframes?: unknown;
  duration?: unknown;
  easing?: unknown;
  loop?: unknown;
}

/** One entry of create_many as a create's parts (+ optional inline motion), or null when not an item. */
function manyItemParts(op: Op, item: unknown): {
  itemType: unknown;
  position: unknown;
  properties: Record<string, unknown>;
  motion: ManyItemMotion | null;
  badArrayLen?: boolean;
  /** duration / easing / loop given on an item that has no motion to apply them to. */
  unread?: string[];
} | null {
  const shared = (op.properties && typeof op.properties === 'object' ? op.properties : {}) as Record<string, unknown>;
  if (Array.isArray(item)) {
    if (item.length === 2) return { itemType: op.itemType, position: item, properties: { ...shared }, motion: null };
    if (item.length === 4) {
      return { itemType: op.itemType, position: [item[0], item[1]], properties: { ...shared }, motion: { vx: item[2], vy: item[3] } };
    }
    return { itemType: op.itemType, position: item, properties: { ...shared }, motion: null, badArrayLen: true };
  }
  if (!item || typeof item !== 'object') return null;
  const { x, y, position, itemType, properties, vx, vy, keys, keyframes, duration, easing, loop, ...rest } = item as Record<string, unknown>;
  const own = (properties && typeof properties === 'object' ? properties : {}) as Record<string, unknown>;
  const hasMotion = vx !== undefined || vy !== undefined || keys !== undefined || keyframes !== undefined;
  return {
    itemType: itemType ?? op.itemType,
    position: position ?? (x !== undefined || y !== undefined ? { x, y } : undefined),
    properties: { ...shared, ...own, ...rest },
    motion: hasMotion ? { vx, vy, keys, keyframes, duration, easing, loop } : null,
    ...(hasMotion ? {} : { unread: Object.entries({ duration, easing, loop }).filter(([, v]) => v !== undefined).map(([k]) => k) }),
  };
}

function finitePoint(v: unknown): Pt | null {
  const [x, y] = Array.isArray(v) ? v : v && typeof v === 'object' ? [(v as Pt).x, (v as Pt).y] : [];
  return typeof x === 'number' && typeof y === 'number' && Number.isFinite(x) && Number.isFinite(y) ? { x, y } : null;
}

/** Sample a smooth Catmull-Rom curve through polyline points so filled area polygons stay flush with vertical edges. */
function catmullRomPoints(pts: number[][], substeps = 6): number[][] {
  if (pts.length <= 2) return pts.map((p) => [round(p[0]!), round(p[1]!)]);
  const out: number[][] = [];
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[Math.max(0, i - 1)]!;
    const p1 = pts[i]!;
    const p2 = pts[i + 1]!;
    const p3 = pts[Math.min(pts.length - 1, i + 2)]!;
    const nSteps = i === pts.length - 2 ? substeps : substeps;
    for (let s = 0; s < nSteps; s++) {
      const t = s / substeps;
      const t2 = t * t;
      const t3 = t2 * t;
      const x = 0.5 * ((2 * p1[0]!) + (-p0[0]! + p2[0]!) * t + (2 * p0[0]! - 5 * p1[0]! + 4 * p2[0]! - p3[0]!) * t2 + (-p0[0]! + 3 * p1[0]! - 3 * p2[0]! + p3[0]!) * t3);
      const y = 0.5 * ((2 * p1[1]!) + (-p0[1]! + p2[1]!) * t + (2 * p0[1]! - 5 * p1[1]! + 4 * p2[1]! - p3[1]!) * t2 + (-p0[1]! + 3 * p1[1]! - 3 * p2[1]! + p3[1]!) * t3);
      out.push([round(x), round(y)]);
    }
  }
  const last = pts[pts.length - 1]!;
  out.push([round(last[0]!), round(last[1]!)]);
  return out;
}

/** Deterministic jagged fractal ridge subdivision between summit waypoints. */
function jaggedRidgePoints(pts: number[][], seed: number, roughness: number): number[][] {
  if (pts.length <= 1) return pts.map((p) => [round(p[0]!), round(p[1]!)]);
  const out: number[][] = [];
  const substeps = 4;
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[i]!;
    const p1 = pts[i + 1]!;
    out.push([round(p0[0]!), round(p0[1]!)]);
    const dx = p1[0]! - p0[0]!;
    const dy = p1[1]! - p0[1]!;
    const segLen = Math.hypot(dx, dy);
    const amp = Math.min(26, Math.max(3, segLen * roughness));
    for (let s = 1; s < substeps; s++) {
      const f = s / substeps;
      const hashV = Math.sin(seed * 91.7 + i * 47.3 + s * 19.1) * 43758.5453;
      const jitter = ((hashV - Math.floor(hashV)) - 0.5) * amp;
      const envelope = Math.sin(f * Math.PI);
      out.push([round(p0[0]! + dx * f), round(p0[1]! + dy * f + jitter * envelope)]);
    }
  }
  const last = pts[pts.length - 1]!;
  out.push([round(last[0]!), round(last[1]!)]);
  return out;
}

function fillKeyframePropertyGaps(
  keyframes: ReadonlyArray<unknown>,
  baseProps?: Record<string, unknown>,
): unknown[] {
  if (keyframes.length < 2) return [...keyframes];
  const allKeys = new Set<string>();
  for (const kf of keyframes) {
    if (!kf || typeof kf !== 'object' || Array.isArray(kf)) continue;
    const p = (kf as Record<string, unknown>).properties;
    if (p && typeof p === 'object' && !Array.isArray(p)) {
      for (const k of Object.keys(p as Record<string, unknown>)) allKeys.add(k);
    }
  }
  if (allKeys.size <= 1) return [...keyframes];

  const identityDefaults: Record<string, unknown> = {
    opacity: 1, scale: 1, scaleX: 1, scaleY: 1, rotation: 0, trimEnd: 1, x: 0, y: 0,
  };
  const state: Record<string, unknown> = {};
  for (const k of allKeys) {
    if (baseProps && baseProps[k] !== undefined && baseProps[k] !== null) {
      state[k] = baseProps[k];
      continue;
    }
    let found: unknown;
    for (const kf of keyframes) {
      const p = kf && typeof kf === 'object' ? (kf as Record<string, unknown>).properties as Record<string, unknown> | undefined : undefined;
      if (p && p[k] !== undefined && p[k] !== null) {
        found = p[k];
        break;
      }
    }
    state[k] = found !== undefined ? found : (identityDefaults[k] ?? 0);
  }

  return keyframes.map((kf) => {
    if (!kf || typeof kf !== 'object' || Array.isArray(kf)) return kf;
    const rec = kf as Record<string, unknown>;
    const p = rec.properties;
    if (!p || typeof p !== 'object' || Array.isArray(p)) return kf;
    const pRec = p as Record<string, unknown>;
    let changed = false;
    const nextProps: Record<string, unknown> = { ...pRec };
    for (const k of allKeys) {
      if (pRec[k] !== undefined && pRec[k] !== null) {
        state[k] = pRec[k];
      } else {
        nextProps[k] = state[k];
        changed = true;
      }
    }
    return changed ? { ...rec, properties: nextProps } : kf;
  });
}

/** One element: a create, and a keyframe_animate on its slot when the macro animates. */
function element(
  out: Op[], slots: { n: number }, macro: string, label: string,
  itemType: string, at: Pt | null, props: Record<string, unknown>, name: string,
  anim: { keyframes: unknown[] | null; duration?: number; loop: boolean; timeOffset: number },
): void {
  out.push({
    type: 'create', itemType,
    ...(at ? { position: { x: round(at.x), y: round(at.y) } } : {}),
    properties: { ...props, name }, _step: `${macro} ${label}`,
  });
  const slot = slots.n++;
  if (anim.keyframes) {
    const baseSeed: Record<string, unknown> = { ...props, ...(at ? { x: round(at.x), y: round(at.y) } : {}) };
    out.push({
      type: 'keyframe_animate', itemId: `$${slot}`, keyframes: fillKeyframePropertyGaps(anim.keyframes, baseSeed),
      ...(anim.duration !== undefined ? { duration: anim.duration } : {}),
      loop: anim.loop, timeOffset: round(anim.timeOffset, 3), _step: `${macro} ${label} keyframes`,
    });
  }
}

const SELF_ANIM_MACROS = new Set([
  'kpi_card', 'chart', 'wordmark', 'flow_diagram',
  'parametric_plot', 'hud_meter', 'ui_transition', 'hardware_panel',
  'step_cards', 'emblem_reveal', 'lower_third', 'quote_card', 'spotlight_card', 'compare_slide',
  'reels_captions', 'gallery_frame',
  'icon_morph', 'route_map', 'geo_map', 'sequence_diagram', 'gear_mechanism', 'character_rig', 'silk_waves',
  'compose_graph', 'component',
]);

/** Build evenly spaced SVG grid lines spanning [x, x+w] × [y, y+h]. */
function buildGridPathData(x: number, y: number, w: number, h: number, step = 48): string {
  const segs: string[] = [];
  for (let gx = round(x); gx <= round(x + w); gx += step) {
    segs.push(`M ${gx} ${round(y)} L ${gx} ${round(y + h)}`);
  }
  for (let gy = round(y); gy <= round(y + h); gy += step) {
    segs.push(`M ${round(x)} ${gy} L ${round(x + w)} ${gy}`);
  }
  return segs.join(' ');
}

function fadeInKfs(at: number, dur = 0.35, targetOp = 1): Array<{ time: number; properties: Record<string, unknown>; easing?: string }> {
  const t0 = round(Math.max(0, at), 3);
  const t1 = round(t0 + dur, 3);
  return t0 > 0
    ? [{ time: 0, properties: { opacity: 0 } }, { time: t0, properties: { opacity: 0 } }, { time: t1, properties: { opacity: targetOp }, easing: 'easeOutCubic' }]
    : [{ time: 0, properties: { opacity: 0 } }, { time: t1, properties: { opacity: targetOp }, easing: 'easeOutCubic' }];
}

const ELEVATION_SHADOW = {
  shadowColor: 'rgba(0,0,0,0.42)',
  shadowBlur: 20,
  shadowOffset: [0, 8] as [number, number],
};

function depthCardFill(bg: string): string {
  const low = bg.trim().toLowerCase();
  if (low === '#0f172a' || low === '#111827' || low === '#0b1120' || low === '#1e293b') {
    return `linear(180deg, #1e293b, ${bg})`;
  }
  return bg;
}

function clampSafeY(y: number, halfH: number, canvasH = 720, minMargin = 24): number {
  return round(Math.max(minMargin + halfH, Math.min(canvasH - minMargin - halfH, y)));
}

function livingPulseKfs(
  tStart: number,
  tEnd: number,
  loOp: number,
  hiOp: number,
  loScale = 1,
  hiScale = 1.06,
): Array<{ time: number; properties: Record<string, unknown>; easing?: string }> {
  const tA = round(Math.max(0.05, tStart), 3);
  const tM = round(tA + Math.max(0.25, (tEnd - tA) * 0.5), 3);
  const tB = round(Math.max(tM + 0.25, tEnd), 3);
  return [
    { time: 0, properties: { opacity: 0, scale: loScale } },
    { time: tA, properties: { opacity: loOp, scale: loScale }, easing: 'easeOutCubic' },
    { time: tM, properties: { opacity: hiOp, scale: hiScale }, easing: 'easeInOutSine' },
    { time: tB, properties: { opacity: loOp, scale: loScale }, easing: 'easeInOutSine' },
  ];
}

function rgbaOf(color: string, alpha: number): string {
  const rgb = parseColorRgb(color);
  if (!rgb) return color;
  return `rgba(${rgb[0]},${rgb[1]},${rgb[2]},${round(Math.max(0, Math.min(1, alpha)), 3)})`;
}

function matchedAlphaRadial(color: string, innerAlpha = 0.85, midAlpha = 0.34): string {
  const rgb = parseColorRgb(color);
  if (!rgb) return `radial(circle, ${color}, transparent)`;
  return `radial(circle, rgba(${rgb[0]},${rgb[1]},${rgb[2]},${round(innerAlpha, 3)}), rgba(${rgb[0]},${rgb[1]},${rgb[2]},${round(midAlpha, 3)}) 48%, rgba(${rgb[0]},${rgb[1]},${rgb[2]},0))`;
}

function matchedAlphaLinearVeil(color: string, topAlpha = 0.2, midAlpha = 0.06): string {
  const rgb = parseColorRgb(color);
  if (!rgb) return color;
  return `linear(180deg, rgba(${rgb[0]},${rgb[1]},${rgb[2]},${round(topAlpha, 3)}), rgba(${rgb[0]},${rgb[1]},${rgb[2]},${round(midAlpha, 3)}) 55%, rgba(${rgb[0]},${rgb[1]},${rgb[2]},0))`;
}

function expandSilkWaves(
  out: Op[], slots: { n: number }, op: Op, index: number, tag: string, props: Record<string, unknown>,
): void {
  const pos = point(op.position, { x: 0, y: 0 });
  const w = Math.max(320, num(op.width, 1280));
  const h = Math.max(200, num(op.height, 720));
  const prefix = String(op.name ?? `silk${index}`);
  const p = (op.params && typeof op.params === 'object' ? op.params : props) as Record<string, unknown>;
  const dur = Math.max(2.0, num(op.duration ?? p.duration, 4.0));
  const at = Math.max(0, Math.min(dur - 1.2, num(p.at, 0)));
  const defaultPalette = ['#22d3ee', '#38bdf8', '#818cf8', '#a78bfa', '#f472b6'];
  const rawCols = Array.isArray(p.colors) ? p.colors : (Array.isArray(p.palette) ? p.palette : []);
  const palette = rawCols.filter((c): c is string => typeof c === 'string' && c.length > 0);
  const cols = palette.length > 0 ? palette : defaultPalette;
  const rawVariant = String(op.variant ?? p.variant ?? '').trim().toLowerCase();
  const moodHint = `${String(p.style ?? '')} ${String(p.mood ?? '')} ${String(p.title ?? '')}`.toLowerCase();
  const variant: 'hairline_filaments' | 'silk_ribbon' | 'interference' =
    rawVariant === 'silk_ribbon' || rawVariant === 'interference' || rawVariant === 'hairline_filaments'
      ? (rawVariant as 'hairline_filaments' | 'silk_ribbon' | 'interference')
      : (/interference|ripple/.test(moodHint) ? 'interference' : 'hairline_filaments');

  const isHairline = variant !== 'silk_ribbon';
  const strands = Math.max(2, Math.min(10, Math.trunc(num(p.strands ?? p.layers, 6))));
  const amp = Math.max(12, Math.min(h * 0.28, num(p.amplitude, Math.round(h * (isHairline ? 0.072 : 0.085)))));
  const cycles = Math.max(0.8, Math.min(4.5, num(p.cycles ?? p.wavelength, 1.45)));
  const speed = Math.max(0.3, Math.min(2.5, num(p.speed, 1)));
  const baseY = pos.y + num(p.horizonY ?? p.baseY, h * 0.58);
  const crestW = p.crestWidth !== undefined
    ? Math.max(0.8, num(p.crestWidth, 1.4))
    : (isHairline ? 1.35 : 1.7);
  const fillOp = Math.max(0.04, Math.min(isHairline ? 0.14 : 0.18, num(p.fillOpacity, isHairline ? 0.09 : 0.13)));
  const rippleCount = Math.max(0, Math.min(8, Math.trunc(num(p.ripples, variant === 'interference' ? 5 : 4))));
  const bokehCount = Math.max(0, Math.min(20, Math.trunc(num(p.bokeh, 10))));
  // Screen blending glows on a dark ground and vanishes on a light one, where blend:"normal" draws the strands.
  const silkBlend = p.blend === 'normal' ? 'normal' : 'screen';
  const cxBox = pos.x + w * 0.5;
  const tSpan = dur - at;
  const t1 = round(at + tSpan * 0.28, 3);
  const t2 = round(at + tSpan * 0.58, 3);
  const t3 = round(at + tSpan * 0.85, 3);
  const tEnd = round(dur, 3);

  // Subtle matched-alpha atmosphere wash preserving 45-60% clean negative space
  element(out, slots, tag, 'aura', 'circle', { x: cxBox, y: baseY }, {
    radius: round(Math.min(w, h) * 0.42),
    fillColor: matchedAlphaRadial(cols[0]!, 0.65, 0.22),
    blendMode: silkBlend, strokeWidth: 0, opacity: at > 0 ? 0 : 0.10,
  }, `${prefix}-aura`, {
    keyframes: [
      ...(at > 0.01 ? [{ time: 0, properties: { opacity: 0, scale: 0.94 } }] : []),
      { time: round(at, 3), properties: { opacity: 0.10, scale: 0.96 } },
      { time: t1, properties: { opacity: 0.14, scale: 1.05 }, easing: 'easeInOutSine' },
      { time: t2, properties: { opacity: 0.09, scale: 0.98 }, easing: 'easeInOutSine' },
      { time: t3, properties: { opacity: 0.14, scale: 1.06 }, easing: 'easeInOutSine' },
      { time: tEnd, properties: { opacity: 0.10, scale: 0.97 }, easing: 'easeInOutSine' },
    ],
    loop: false, timeOffset: 0,
  });

  const padW = 80;
  const spanX = w + padW * 2;
  const nPts = 28;
  const spreadY = Math.min(34, (h * 0.28) / Math.max(1, strands));
  for (let s = 0; s < strands; s++) {
    const col = cols[s % cols.length]!;
    const phase = s * 0.88 + 0.35;
    const targetY = baseY + (s - (strands - 1) / 2) * spreadY;
    const ribbonHalf = Math.max(8, Math.round(amp * (isHairline ? 0.38 : 0.48) * (0.88 + 0.16 * (1 - s / Math.max(1, strands)))));
    const topPts: number[][] = [];
    const botPts: number[][] = [];
    for (let pi = 0; pi <= nPts; pi++) {
      const u = pi / nPts;
      const lx = round(-spanX / 2 + u * spanX);
      const yWave = amp * (0.68 * Math.sin(u * Math.PI * 2 * cycles + phase)
        + 0.32 * Math.sin(u * Math.PI * 2 * (cycles * 1.68) - phase * 0.7));
      const taper = 0.32 + 0.68 * Math.sin(u * Math.PI);
      const th = ribbonHalf * taper;
      topPts.push([lx, yWave - th * 0.35]);
      botPts.push([lx, yWave + th * 1.15]);
    }
    const minY = Math.min(...topPts.map((pt) => pt[1]!));
    const maxY = Math.max(...botPts.map((pt) => pt[1]!));
    const midY = (minY + maxY) * 0.5;
    const ribbonSegs = [
      ...topPts.map(([x, y]) => [x, round(y! - midY)]),
      ...[...botPts].reverse().map(([x, y]) => [x, round(y! - midY)]),
    ];
    const cMinY = Math.min(...topPts.map((pt) => pt[1]!));
    const cMaxY = Math.max(...topPts.map((pt) => pt[1]!));
    const cMidY = (cMinY + cMaxY) * 0.5;
    const crestSegs = topPts.map(([x, y]) => [x, round(y! - cMidY)]);

    const dir = s % 2 === 0 ? 1 : -1;
    const xDrift = round((24 + (s % 3) * 8) * dir * Math.min(1.3, speed));
    const ySway = round((7 + (s % 2) * 4) * -dir);
    const rotDeg = round(0.75 * dir, 2);
    const ribY = round(targetY + midY);
    const crestY = round(targetY + cMidY);
    const loOp = round(Math.max(0.04, fillOp * (0.76 + 0.08 * (s % 3))), 3);
    const hiOp = round(Math.min(0.14, loOp * 1.38), 3);

    element(out, slots, tag, `ribbon-${s}`, 'path', { x: cxBox, y: ribY }, {
      segments: ribbonSegs, closed: true, smooth: true,
      fillColor: matchedAlphaLinearVeil(col, variant === 'silk_ribbon' ? 0.24 : 0.16, 0.04),
      strokeWidth: 0, blendMode: silkBlend, opacity: at > 0 ? 0 : loOp,
    }, `${prefix}-ribbon-${s}`, {
      keyframes: [
        ...(at > 0.01 ? [{ time: 0, properties: { x: round(cxBox), y: ribY, opacity: 0, scaleY: 0.92, rotation: 0 } }] : []),
        { time: round(at, 3), properties: { x: round(cxBox), y: ribY, opacity: loOp, scaleY: 0.94, rotation: 0 } },
        { time: t1, properties: { x: round(cxBox + xDrift * 0.7), y: round(ribY + ySway), opacity: hiOp, scaleY: 1.08, rotation: rotDeg }, easing: 'easeInOutSine' },
        { time: t2, properties: { x: round(cxBox - xDrift * 0.5), y: round(ribY - ySway * 0.8), opacity: loOp, scaleY: 0.9, rotation: -rotDeg }, easing: 'easeInOutSine' },
        { time: t3, properties: { x: round(cxBox + xDrift * 0.9), y: round(ribY + ySway * 0.6), opacity: hiOp, scaleY: 1.1, rotation: rotDeg * 0.7 }, easing: 'easeInOutSine' },
        { time: tEnd, properties: { x: round(cxBox), y: ribY, opacity: loOp, scaleY: 0.94, rotation: 0 }, easing: 'easeInOutSine' },
      ],
      loop: false, timeOffset: 0,
    });

    const crestLo = round(0.62 + 0.08 * (s % 2), 2);
    const crestHi = round(Math.min(0.95, crestLo + 0.24), 2);
    const crestWidth = round(Math.max(0.9, Math.min(isHairline ? 1.8 : 2.2, crestW + (s === 0 ? 0.25 : 0))), 2);
    element(out, slots, tag, `crest-${s}`, 'path', { x: cxBox, y: crestY }, {
      segments: crestSegs, closed: false, smooth: true,
      fillColor: null, strokeColor: col, strokeWidth: crestWidth,
      strokeCap: 'round', blendMode: silkBlend, opacity: at > 0 ? 0 : crestLo,
    }, `${prefix}-crest-${s}`, {
      keyframes: [
        ...(at > 0.01 ? [{ time: 0, properties: { x: round(cxBox), y: crestY, opacity: 0, scaleY: 0.92, rotation: 0 } }] : []),
        { time: round(at, 3), properties: { x: round(cxBox), y: crestY, opacity: crestLo, scaleY: 0.94, rotation: 0 } },
        { time: t1, properties: { x: round(cxBox + xDrift * 0.7), y: round(crestY + ySway), opacity: crestHi, scaleY: 1.08, rotation: rotDeg }, easing: 'easeInOutSine' },
        { time: t2, properties: { x: round(cxBox - xDrift * 0.5), y: round(crestY - ySway * 0.8), opacity: crestLo, scaleY: 0.9, rotation: -rotDeg }, easing: 'easeInOutSine' },
        { time: t3, properties: { x: round(cxBox + xDrift * 0.9), y: round(crestY + ySway * 0.6), opacity: crestHi, scaleY: 1.1, rotation: rotDeg * 0.7 }, easing: 'easeInOutSine' },
        { time: tEnd, properties: { x: round(cxBox), y: crestY, opacity: crestLo, scaleY: 0.94, rotation: 0 }, easing: 'easeInOutSine' },
      ],
      loop: false, timeOffset: 0,
    });
  }

  // True nested concentric ripples around shared focal origin (no unrequested center white dot)
  const rCenter = p.rippleCenter ? point(p.rippleCenter, { x: cxBox, y: round(pos.y + h * 0.36) }) : { x: cxBox, y: round(pos.y + h * 0.36) };
  for (let ri = 0; ri < rippleCount; ri++) {
    const rCol = cols[ri % cols.length]!;
    const rRad = round(Math.min(w, h) * (0.055 + ri * 0.042));
    const st = round(at + ri * 0.16, 3);
    const midR = round(Math.min(tEnd - 0.35, st + (tEnd - st) * 0.48), 3);
    const ringOpBase = round(Math.max(0.18, 0.56 - ri * 0.07), 2);
    element(out, slots, tag, `ripple-${ri}`, 'circle', { x: rCenter.x, y: rCenter.y }, {
      radius: rRad, fillColor: null, strokeColor: rCol, strokeWidth: round(Math.max(0.9, 1.6 - ri * 0.12), 2),
      blendMode: silkBlend, opacity: st > 0.01 ? 0 : ringOpBase, scale: 0.85,
    }, `${prefix}-ripple-${ri}`, {
      keyframes: [
        ...(st > 0.01 ? [{ time: 0, properties: { opacity: 0, scale: 0.82 } }] : []),
        { time: st, properties: { opacity: ringOpBase, scale: 0.86 } },
        { time: midR, properties: { opacity: round(ringOpBase * 0.45, 2), scale: 1.16 }, easing: 'easeInOutSine' },
        { time: tEnd, properties: { opacity: ringOpBase, scale: 0.92 }, easing: 'easeInOutSine' },
      ],
      loop: false, timeOffset: 0,
    });
  }

  // Soft matched-alpha Gaussian bokeh particles (zero dark RGB fringe, zero hard disc edges)
  for (let bi = 0; bi < bokehCount; bi++) {
    const bCol = cols[bi % cols.length]!;
    const bx = round(pos.x + 80 + ((bi * 0.6180339) % 1) * (w - 160));
    const by = round(pos.y + 64 + (((bi * 0.381966 + 0.17) % 1) * (h - 128)));
    const rad = 8 + (bi % 4) * 4;
    const dx = (bi % 2 === 0 ? 1 : -1) * (10 + (bi % 3) * 6);
    const dy = -(12 + (bi % 4) * 5);
    element(out, slots, tag, `bokeh-${bi}`, 'circle', { x: bx, y: by }, {
      radius: rad,
      fillColor: matchedAlphaRadial(bCol, 0.82, 0.32),
      shadowColor: rgbaOf(bCol, 0.35),
      shadowBlur: Math.round(rad * 0.75),
      blendMode: silkBlend, strokeWidth: 0, opacity: at > 0 ? 0 : 0.26,
    }, `${prefix}-bokeh-${bi}`, {
      keyframes: [
        ...(at > 0.01 ? [{ time: 0, properties: { x: bx, y: by, opacity: 0, scale: 0.8 } }] : []),
        { time: round(at, 3), properties: { x: bx, y: by, opacity: 0.24, scale: 0.88 } },
        { time: t2, properties: { x: round(bx + dx * 0.5), y: round(by + dy * 0.6), opacity: 0.42, scale: 1.18 }, easing: 'easeInOutSine' },
        { time: tEnd, properties: { x: round(bx + dx), y: round(by + dy), opacity: 0.22, scale: 0.92 }, easing: 'easeInOutSine' },
      ],
      loop: false, timeOffset: 0,
    });
  }
}

function expandParametricPlot(
  out: Op[], slots: { n: number }, op: Op, index: number, tag: string, props: Record<string, unknown>,
): void {
  const pos = point(op.position, { x: 60, y: 80 });
  const w = Math.max(320, num(op.width, 1160));
  const h = Math.max(240, num(op.height, 560));
  const prefix = String(op.name ?? `plot${index}`);
  const p = (op.params && typeof op.params === 'object' ? op.params : props) as Record<string, unknown>;

  const bg = String(p.bg ?? '#0b1120');
  const accent = String(p.accent ?? p.curveColor ?? '#38bdf8');
  const secondaryColor = String(p.secondaryColor ?? '#c084fc');
  const fontFamily = String(p.fontFamily ?? 'Inter, sans-serif');
  const at = Math.max(0, num(p.at, 0.1));
  const dur = Math.max(0.8, num(op.duration ?? p.duration ?? p.drawDuration, 3.4));
  const exprX = String(p.xExpr ?? p.expressionX ?? p.xEq ?? '');
  const exprY = String(p.yExpr ?? p.expressionY ?? p.yEq ?? '');
  const titleStr = `${String(p.title ?? '')} ${String(p.subtitle ?? '')}`.toLowerCase();
  let preset = String(p.preset ?? op.preset ?? '');
  if (!preset) {
    if (titleStr.includes('lissajous') || (exprX && exprY) || p.freqX !== undefined || p.freqY !== undefined) preset = 'lissajous';
    else if (titleStr.includes('spiral')) preset = 'spiral';
    else if (titleStr.includes('sine')) preset = 'sine_wave';
    else preset = 'damped_oscillator';
  }
  const parseTrigExpr = (expr: string, defFreq: number, defCos: boolean): { freq: number; isCos: boolean } => {
    const m = /(cos|sin)\s*\(\s*([0-9]+(?:\.[0-9]+)?)?\s*\*?\s*t/i.exec(expr);
    if (!m) return { freq: defFreq, isCos: defCos };
    const freqVal = m[2] ? Number(m[2]) : 1;
    return {
      freq: Number.isFinite(freqVal) && freqVal > 0 ? freqVal : defFreq,
      isCos: m[1]!.toLowerCase() === 'cos',
    };
  };
  const parsedX = parseTrigExpr(exprX, 3, true);
  const parsedY = parseTrigExpr(exprY, 2, false);
  const rawSamples = Math.round(num(p.samples, 160));
  if (rawSamples > MACRO_MAX_POINTS) {
    throw new BatchMacroError(`${tag}: parametric_plot samples (${rawSamples}) exceeds limit of ${MACRO_MAX_POINTS}.`);
  }
  const samples = Math.max(24, rawSamples);

  if (preset === 'spring_mass') {
    element(out, slots, tag, 'frame', 'rectangle', { x: pos.x + w * 0.5, y: pos.y + h * 0.5 }, {
      width: w, height: h, cornerRadius: 16,
      fillColor: bg, strokeColor: 'rgba(148,163,184,0.20)', strokeWidth: 1.5, opacity: 0,
    }, `${prefix}-frame`, { keyframes: fadeInKfs(at, 0.3, 0.96), loop: false, timeOffset: 0 });
    const hasTitle = typeof p.title === 'string' && p.title.length > 0;
    const hasSub = typeof p.subtitle === 'string' && p.subtitle.length > 0;
    if (hasTitle) {
      element(out, slots, tag, 'title', 'text', { x: pos.x + 26, y: pos.y + 18 }, {
        content: String(p.title), fontSize: 26, fontWeight: 'bold', color: '#f8fafc',
        fontFamily, anchor: 'top-left', justification: 'left', opacity: 0,
      }, `${prefix}-title`, { keyframes: fadeInKfs(at + 0.04, 0.3, 1), loop: false, timeOffset: 0 });
    }
    if (hasSub) {
      element(out, slots, tag, 'subtitle', 'text', { x: pos.x + 26, y: pos.y + (hasTitle ? 50 : 20) }, {
        content: String(p.subtitle), fontSize: 13, color: '#94a3b8',
        fontFamily, anchor: 'top-left', justification: 'left', opacity: 0,
      }, `${prefix}-sub`, { keyframes: fadeInKfs(at + 0.08, 0.3, 1), loop: false, timeOffset: 0 });
    }
    const hdrH = hasTitle || hasSub ? (hasTitle && hasSub ? 78 : 54) : 20;
    const py0 = pos.y + hdrH;
    const ph = Math.max(160, h - hdrH - 22);
    const cmx = round(pos.x + w * 0.5);
    const mountY = round(py0 + 28);
    const eqY = round(py0 + ph * 0.56);
    const ampPx = Math.max(26, Math.min(82, round(ph * 0.2)));
    const massH = 44;
    const massW = Math.min(84, Math.max(52, Math.round(w * 0.22)));
    const turns = Math.max(0.5, Math.min(8, num(p.turns, 3)));
    const damping = Math.max(0.05, Math.min(2.5, num(p.damping, 0.38)));
    const omega = Math.max(0.5, num(p.omega, Math.PI * 2 * turns));

    element(out, slots, tag, 'eq-line', 'line', null, {
      from: [round(pos.x + 24), eqY], to: [round(pos.x + w - 24), eqY],
      strokeColor: '#64748b', strokeWidth: 1.2, dashArray: [5, 5], opacity: 0.7,
    }, `${prefix}-eq`, { keyframes: null, loop: false, timeOffset: 0 });
    element(out, slots, tag, 'eq-lbl', 'text', { x: round(pos.x + w - 28), y: round(eqY - 14) }, {
      content: 'x = 0', fontSize: 11, color: '#94a3b8', fontFamily, anchor: 'top-right', justification: 'right',
    }, `${prefix}-eqlbl`, { keyframes: null, loop: false, timeOffset: 0 });
    const hatchSegs: string[] = [];
    for (let hx = -36; hx <= 36; hx += 12) {
      hatchSegs.push(`M ${round(cmx + hx)} ${mountY} L ${round(cmx + hx + 8)} ${mountY - 10}`);
    }
    element(out, slots, tag, 'mount-hatch', 'path', null, {
      pathData: hatchSegs.join(' '), strokeColor: '#64748b', strokeWidth: 1.5, fillColor: null,
    }, `${prefix}-mhatch`, { keyframes: null, loop: false, timeOffset: 0 });
    element(out, slots, tag, 'mount', 'line', null, {
      from: [round(cmx - 42), mountY], to: [round(cmx + 42), mountY],
      strokeColor: '#cbd5e1', strokeWidth: 3, strokeCap: 'round',
    }, `${prefix}-mount`, { keyframes: null, loop: false, timeOffset: 0 });

    const massYAt = (nx: number) => round(eqY - nx * ampPx);
    const restMassY = massYAt(1);
    const springBottom0 = restMassY - massH * 0.5;
    const restSpringLen = Math.max(24, springBottom0 - mountY);
    const coils = 8;
    const zigW = 15;
    const springSegs: string[] = [`M ${cmx} ${mountY}`, `L ${cmx} ${round(mountY + 10)}`];
    const bodySpan = Math.max(12, restSpringLen - 20);
    for (let c = 0; c < coils; c++) {
      const f = (c + 0.5) / coils;
      const sx = c % 2 === 0 ? cmx - zigW : cmx + zigW;
      springSegs.push(`L ${round(sx)} ${round(mountY + 10 + f * bodySpan)}`);
    }
    springSegs.push(`L ${cmx} ${round(mountY + restSpringLen - 10)}`, `L ${cmx} ${round(mountY + restSpringLen)}`);

    const steps = 44;
    const springKfs: Array<{ time: number; properties: Record<string, unknown>; easing?: string }> = [];
    const massKfs: Array<{ time: number; properties: Record<string, unknown>; easing?: string }> = [];
    for (let k = 0; k < steps; k++) {
      const u = k / (steps - 1);
      const t = k === 0 ? 0 : round(at + u * dur, 3);
      if (k > 0 && t <= massKfs[massKfs.length - 1]!.time + 0.002) continue;
      const nx = Math.exp(-damping * u * 3.0) * Math.cos(omega * u);
      const my = massYAt(nx);
      const sLen = Math.max(16, (my - massH * 0.5) - mountY);
      const sCenterY = round(mountY + sLen * 0.5);
      const sy = round(sLen / restSpringLen, 3);
      springKfs.push({ time: t, properties: { y: sCenterY, scaleY: sy }, easing: k === 0 ? undefined : 'linear' });
      massKfs.push({ time: t, properties: { y: my }, easing: k === 0 ? undefined : 'linear' });
      if (k === 0 && at > 0.05) {
        springKfs.push({ time: round(at, 3), properties: { y: sCenterY, scaleY: sy } });
        massKfs.push({ time: round(at, 3), properties: { y: my } });
      }
    }
    element(out, slots, tag, 'spring', 'path', null, {
      pathData: springSegs.join(' '), strokeColor: '#cbd5e1', strokeWidth: 2.2,
      strokeCap: 'round', strokeJoin: 'round', fillColor: null,
    }, `${prefix}-spring`, { keyframes: springKfs, loop: false, timeOffset: 0 });
    element(out, slots, tag, 'mass', 'rectangle', { x: cmx, y: restMassY }, {
      width: massW, height: massH, cornerRadius: 8,
      fillColor: accent, strokeColor: '#ffffff', strokeWidth: 2,
    }, `${prefix}-mass`, { keyframes: massKfs, loop: false, timeOffset: 0 });
    element(out, slots, tag, 'mass-lbl', 'text', { x: cmx, y: restMassY }, {
      content: String(p.label ?? 'm'), fontSize: 18, fontWeight: 'bold',
      color: '#0f172a', fontFamily, justification: 'center',
    }, `${prefix}-mlbl`, { keyframes: massKfs, loop: false, timeOffset: 0 });
    element(out, slots, tag, 'readout', 'text', { x: cmx, y: round(py0 + ph - 18) }, {
      content: String(p.caption ?? 'damped spring-mass'), fontSize: 12, color: '#94a3b8',
      fontFamily, justification: 'center', opacity: 0,
    }, `${prefix}-readout`, { keyframes: fadeInKfs(at + 0.2, 0.3, 1), loop: false, timeOffset: 0 });
    return;
  }

  // Sample normalized coordinates in [-1, 1] × [-1, 1] along parameter u in [0, 1].
  const normPts: Array<{ x: number; y: number; u: number }> = [];
  if (Array.isArray(p.points)) {
    if (p.points.length < 2 || p.points.length > MACRO_MAX_POINTS) {
      throw new BatchMacroError(`${tag}: parametric_plot points requires 2 to ${MACRO_MAX_POINTS} points.`);
    }
    const raw = p.points.map((pt, pi) => {
      const parsed = finitePoint(pt);
      if (!parsed) throw new BatchMacroError(`${tag}: parametric_plot points[${pi}] must be [x, y] or {x, y}.`);
      return parsed;
    });
    const maxAbsX = Math.max(1e-6, ...raw.map((q) => Math.abs(q.x)));
    const maxAbsY = Math.max(1e-6, ...raw.map((q) => Math.abs(q.y)));
    raw.forEach((q, i) => normPts.push({ x: q.x / maxAbsX, y: q.y / maxAbsY, u: i / Math.max(1, raw.length - 1) }));
  } else {
    const turns = Math.max(0.5, Math.min(8, num(p.turns, 3)));
    const damping = Math.max(0.05, Math.min(2.5, num(p.damping, 0.38)));
    const omega = Math.max(0.5, num(p.omega, Math.PI * 2 * turns));
    const fx = Math.max(1, num(p.freqX, parsedX.freq));
    const fy = Math.max(1, num(p.freqY, parsedY.freq));
    const phaseX = p.phase !== undefined ? num(p.phase, Math.PI * 0.5) : (parsedX.isCos ? Math.PI * 0.5 : 0);
    const phaseY = parsedY.isCos ? Math.PI * 0.5 : 0;
    for (let i = 0; i < samples; i++) {
      const u = i / (samples - 1);
      let nx = 0;
      let ny = 0;
      if (preset === 'lissajous') {
        nx = Math.sin(fx * Math.PI * 2 * u + phaseX);
        ny = Math.sin(fy * Math.PI * 2 * u + phaseY);
      } else if (preset === 'spiral') {
        const theta = turns * Math.PI * 2 * u;
        nx = u * Math.cos(theta);
        ny = u * Math.sin(theta);
      } else if (preset === 'sine_wave') {
        nx = u * 2 - 1;
        ny = Math.sin(u * turns * Math.PI * 2) * Math.exp(-damping * u * 1.6);
      } else {
        const theta = omega * u;
        const env = Math.exp(-damping * u * 3.0);
        nx = env * Math.cos(theta);
        ny = env * Math.sin(theta);
      }
      normPts.push({ x: nx, y: ny, u });
    }
  }

  element(out, slots, tag, 'frame', 'rectangle', { x: pos.x + w * 0.5, y: pos.y + h * 0.5 }, {
    width: w, height: h, cornerRadius: 16,
    fillColor: depthCardFill(bg), strokeColor: 'rgba(148,163,184,0.22)', strokeWidth: 1.5, opacity: 0, ...ELEVATION_SHADOW,
  }, `${prefix}-frame`, { keyframes: fadeInKfs(at, 0.3, 0.96), loop: false, timeOffset: 0 });

  const hasTitle = typeof p.title === 'string' && p.title.length > 0;
  const hasSub = typeof p.subtitle === 'string' && p.subtitle.length > 0;
  const autoSpiralTitle = !hasTitle && !hasSub && preset === 'spiral';
  if (hasTitle || autoSpiralTitle) {
    element(out, slots, tag, 'title', 'text', { x: pos.x + 26, y: pos.y + 18 }, {
      content: hasTitle ? String(p.title) : 'r(θ) = aθ', fontSize: hasTitle ? 26 : 19, fontWeight: 'bold', color: '#f8fafc',
      fontFamily, anchor: 'top-left', justification: 'left', opacity: 0,
    }, `${prefix}-title`, { keyframes: fadeInKfs(at + 0.04, 0.3, 1), loop: false, timeOffset: 0 });
  }
  if (hasSub) {
    element(out, slots, tag, 'subtitle', 'text', { x: pos.x + 26, y: pos.y + (hasTitle ? 50 : 20) }, {
      content: String(p.subtitle), fontSize: 13, color: '#94a3b8',
      fontFamily, anchor: 'top-left', justification: 'left', opacity: 0,
    }, `${prefix}-sub`, { keyframes: fadeInKfs(at + 0.08, 0.3, 1), loop: false, timeOffset: 0 });
  }

  const hdrH = hasTitle || hasSub ? (hasTitle && hasSub ? 78 : 54) : (autoSpiralTitle ? 48 : 20);
  const rawCoupled = p.coupled;
  const coupled = rawCoupled && typeof rawCoupled === 'object'
    ? (rawCoupled as Record<string, unknown>)
    : (rawCoupled === true || rawCoupled === 'spring_mass' || p.spring_mass === true || p.springMass === true
      ? ({ type: 'spring_mass' } as Record<string, unknown>)
      : null);
  const px0 = pos.x + 26;
  const py0 = pos.y + hdrH;
  const ph = Math.max(140, h - hdrH - 22);
  const pw = coupled ? round(w * 0.58) : round(w - 52);
  const pcx = px0 + pw * 0.5;
  const pcy = py0 + ph * 0.5;
  const rx = pw * 0.42;
  const ry = ph * 0.42;
  const isIsotropic = preset === 'spiral' || preset === 'lissajous';
  const rIso = Math.min(pw * 0.44, ph * 0.45);
  const sxPlot = isIsotropic ? rIso : rx;
  const syPlot = isIsotropic ? rIso : ry;

  if (p.grid !== false) {
    element(out, slots, tag, 'grid', 'path', null, {
      pathData: buildGridPathData(px0, py0, pw, ph, Math.max(36, Math.round(Math.min(pw, ph) / 6))),
      strokeColor: '#94a3b8', strokeWidth: 1, fillColor: null, opacity: 0,
    }, `${prefix}-grid`, { keyframes: fadeInKfs(at, 0.35, 0.14), loop: false, timeOffset: 0 });
    if (preset === 'spiral') {
      [0.33, 0.66, 1.0].forEach((rf, ri) => {
        element(out, slots, tag, `pring-${ri}`, 'circle', { x: round(pcx), y: round(pcy) }, {
          radius: round(rIso * rf), fillColor: null, strokeColor: '#94a3b8', strokeWidth: 1, opacity: 0,
        }, `${prefix}-pring-${ri}`, { keyframes: fadeInKfs(at + 0.04 * (ri + 1), 0.32, 0.15), loop: false, timeOffset: 0 });
      });
    }
  }

  // Subtle phase-portrait vector field slopes (damped_oscillator)
  if (preset === 'damped_oscillator' && p.vectorField !== false && !Array.isArray(p.points)) {
    const vfDamping = Math.max(0.05, Math.min(2.5, num(p.damping, 0.38)));
    const vfSegs: string[] = [];
    for (let xi = 0; xi < 7; xi++) {
      const fx = -0.82 + (xi / 6) * 1.64;
      for (let yi = 0; yi < 5; yi++) {
        const fy = -0.78 + (yi / 4) * 1.56;
        if (Math.hypot(fx, fy) < 0.18) continue;
        const dx = fy;
        const dy = -fx - 2 * vfDamping * 0.45 * fy;
        const mag = Math.max(1e-4, Math.hypot(dx, dy));
        const ux = dx / mag;
        const uy = -dy / mag;
        const sx = pcx + fx * sxPlot;
        const sy = pcy - fy * syPlot;
        const len = 14;
        const x1 = round(sx - ux * len * 0.45);
        const y1 = round(sy - uy * len * 0.45);
        const x2 = round(sx + ux * len * 0.55);
        const y2 = round(sy + uy * len * 0.55);
        vfSegs.push(`M ${x1} ${y1} L ${x2} ${y2}`);
      }
    }
    if (vfSegs.length > 0) {
      element(out, slots, tag, 'vfield', 'path', null, {
        pathData: vfSegs.join(' '), strokeColor: '#64748b', strokeWidth: 1.1, strokeCap: 'round', fillColor: null, opacity: 0,
      }, `${prefix}-vfield`, { keyframes: fadeInKfs(at + 0.14, 0.38, 0.24), loop: false, timeOffset: 0 });
    }
  }

  // Major axes + collision-free outer tick labels & corner (0,0) equilibrium indicator
  element(out, slots, tag, 'axis-x', 'line', null, {
    from: [round(px0 + 8), round(pcy)], to: [round(px0 + pw - 8), round(pcy)],
    strokeColor: '#94a3b8', strokeWidth: 1.5, opacity: 0,
  }, `${prefix}-ax`, {
    keyframes: [
      { time: 0, properties: { opacity: 0, trimEnd: 0 } },
      { time: round(at + 0.05, 3), properties: { opacity: 0.42, trimEnd: 0 } },
      { time: round(at + 0.42, 3), properties: { opacity: 0.42, trimEnd: 1 }, easing: 'easeOutCubic' },
    ],
    loop: false, timeOffset: 0,
  });
  element(out, slots, tag, 'axis-y', 'line', null, {
    from: [round(pcx), round(py0 + 8)], to: [round(pcx), round(py0 + ph - 8)],
    strokeColor: '#94a3b8', strokeWidth: 1.5, opacity: 0,
  }, `${prefix}-ay`, {
    keyframes: [
      { time: 0, properties: { opacity: 0, trimEnd: 0 } },
      { time: round(at + 0.12, 3), properties: { opacity: 0.42, trimEnd: 0 } },
      { time: round(at + 0.48, 3), properties: { opacity: 0.42, trimEnd: 1 }, easing: 'easeOutCubic' },
    ],
    loop: false, timeOffset: 0,
  });

  const tickSegs: string[] = [];
  for (const tf of [-1, -0.5, 0.5, 1]) {
    const txx = round(pcx + tf * sxPlot);
    tickSegs.push(`M ${txx} ${round(pcy - 4)} L ${txx} ${round(pcy + 4)}`);
    const tyy = round(pcy - tf * syPlot);
    tickSegs.push(`M ${round(pcx - 4)} ${tyy} L ${round(pcx + 4)} ${tyy}`);
  }
  element(out, slots, tag, 'axis-ticks', 'path', null, {
    pathData: tickSegs.join(' '), strokeColor: '#94a3b8', strokeWidth: 1.3, fillColor: null, opacity: 0,
  }, `${prefix}-ticks`, { keyframes: fadeInKfs(at + 0.28, 0.28, 0.55), loop: false, timeOffset: 0 });

  const tickLabels: Array<[string, number, number, 'center' | 'right']> = [
    ['-2', round(pcx - sxPlot), round(pcy + 18), 'center'],
    ['-1', round(pcx - sxPlot * 0.5), round(pcy + 18), 'center'],
    ['1', round(pcx + sxPlot * 0.5), round(pcy + 18), 'center'],
    ['2', round(pcx + sxPlot), round(pcy + 18), 'center'],
    ['2', round(pcx - 14), round(pcy - syPlot), 'right'],
    ['1', round(pcx - 14), round(pcy - syPlot * 0.5), 'right'],
    ['-1', round(pcx - 14), round(pcy + syPlot * 0.5), 'right'],
    ['-2', round(pcx - 14), round(pcy + syPlot), 'right'],
  ];
  tickLabels.forEach(([tl, lx, ly, just], ti) => {
    element(out, slots, tag, `tick-lbl-${ti}`, 'text', { x: lx, y: ly }, {
      content: tl, fontSize: 13, color: '#cbd5e1', fontFamily, justification: just, opacity: 0,
    }, `${prefix}-tlbl-${ti}`, { keyframes: fadeInKfs(at + 0.34, 0.25, 0.85), loop: false, timeOffset: 0 });
  });

  const axesLabels = Array.isArray(p.axes) ? p.axes : ['x', 'v'];
  element(out, slots, tag, 'ax-lbl', 'text', { x: round(px0 + pw - 14), y: round(pcy - 18) }, {
    content: String(axesLabels[0] ?? 'x'), fontSize: 14, fontWeight: 'bold', color: '#cbd5e1', justification: 'right', opacity: 0,
  }, `${prefix}-axl`, { keyframes: fadeInKfs(at + 0.32, 0.25, 1), loop: false, timeOffset: 0 });
  element(out, slots, tag, 'ay-lbl', 'text', { x: round(pcx + 14), y: round(py0 + 16) }, {
    content: String(axesLabels[1] ?? 'v'), fontSize: 14, fontWeight: 'bold', color: '#cbd5e1', justification: 'left', opacity: 0,
  }, `${prefix}-ayl`, { keyframes: fadeInKfs(at + 0.32, 0.25, 1), loop: false, timeOffset: 0 });
  element(out, slots, tag, 'eq-origin', 'circle', { x: round(pcx), y: round(pcy) }, {
    radius: 5, fillColor: null, strokeColor: secondaryColor, strokeWidth: 1.5, opacity: 0,
  }, `${prefix}-eqdot`, { keyframes: livingPulseKfs(at + 0.35, at + dur, 0.45, 0.9, 1, 1.25), loop: false, timeOffset: 0 });
  element(out, slots, tag, 'tick-pos', 'text', { x: round(px0 + pw - 10), y: round(py0 + ph - 12) }, {
    content: preset === 'spiral' ? 'r(θ) = aθ · origin (0, 0)' : '(0, 0) eq.',
    fontSize: 13, color: '#cbd5e1', fontFamily, anchor: 'bottom-right', justification: 'right', opacity: 0,
  }, `${prefix}-eqpill`, { keyframes: fadeInKfs(at + 0.36, 0.28, 0.9), loop: false, timeOffset: 0 });

  const canvasPts = normPts.map((q) => ({ x: round(pcx + q.x * sxPlot), y: round(pcy - q.y * syPlot), nx: q.x, u: q.u }));
  const cumLen: number[] = [0];
  for (let i = 1; i < canvasPts.length; i++) {
    cumLen.push(cumLen[i - 1]! + Math.hypot(canvasPts[i]!.x - canvasPts[i - 1]!.x, canvasPts[i]!.y - canvasPts[i - 1]!.y));
  }
  const totalLen = Math.max(1e-6, cumLen[cumLen.length - 1]!);
  const pathStr = canvasPts.map((pt, i) => `${i === 0 ? 'M' : 'L'} ${pt.x} ${pt.y}`).join(' ');
  const tEnd = round(at + dur, 3);
  const arcSamples = 20;
  const drawKfs: Array<{ time: number; properties: Record<string, unknown>; easing?: string }> = [
    { time: 0, properties: { trimEnd: 0 } },
    ...(at > 0 ? [{ time: round(at, 3), properties: { trimEnd: 0 } }] : []),
  ];
  for (let s = 1; s <= arcSamples; s++) {
    const idx = Math.min(canvasPts.length - 1, Math.round((s * (canvasPts.length - 1)) / arcSamples));
    const t = round(at + canvasPts[idx]!.u * dur, 3);
    if (t > drawKfs[drawKfs.length - 1]!.time + 0.002) {
      drawKfs.push({ time: t, properties: { trimEnd: round(cumLen[idx]! / totalLen, 4) }, easing: 'linear' });
    }
  }
  if (drawKfs[drawKfs.length - 1]!.properties.trimEnd !== 1) {
    drawKfs.push({ time: tEnd, properties: { trimEnd: 1 }, easing: 'linear' });
  }

  if (preset === 'damped_oscillator' && !Array.isArray(p.points)) {
    const refStr = canvasPts
      .map((pt, i) => {
        const rxPt = round(pcx + (-(pt.y - pcy) / ry) * rx * 0.72);
        const ryPt = round(pcy + ((pt.x - pcx) / rx) * ry * 0.72);
        return `${i === 0 ? 'M' : 'L'} ${rxPt} ${ryPt}`;
      })
      .join(' ');
    element(out, slots, tag, 'curve-ref', 'path', null, {
      pathData: refStr, strokeColor: secondaryColor, strokeWidth: 1.6, strokeCap: 'round', strokeJoin: 'round',
      fillColor: null, opacity: 0.36,
    }, `${prefix}-curve-ref`, { keyframes: drawKfs, loop: false, timeOffset: 0 });
  }
  element(out, slots, tag, 'curve-glow', 'path', null, {
    pathData: pathStr, strokeColor: secondaryColor, strokeWidth: 7, strokeCap: 'round', strokeJoin: 'round',
    fillColor: null, opacity: 0.24,
  }, `${prefix}-cglow`, { keyframes: drawKfs, loop: false, timeOffset: 0 });
  element(out, slots, tag, 'curve', 'path', null, {
    pathData: pathStr, strokeColor: accent, strokeWidth: 3, strokeCap: 'round', strokeJoin: 'round',
    fillColor: null, opacity: 1,
  }, `${prefix}-curve`, { keyframes: drawKfs, loop: false, timeOffset: 0 });

  // Synchronized decimated motion keyframes (<= 48 steps, strictly monotonic) for tracer + spring-mass
  const stepCount = Math.min(44, canvasPts.length);
  const sampleIdxs = Array.from({ length: stepCount }, (_, k) =>
    Math.min(canvasPts.length - 1, Math.round((k * (canvasPts.length - 1)) / Math.max(1, stepCount - 1))));

  if (p.tracer !== false) {
    const p0 = canvasPts[0]!;
    const makeDotKfs = (targetOp: number) => {
      const kfs: Array<{ time: number; properties: Record<string, unknown>; easing?: string }> = [
        { time: 0, properties: { x: p0.x, y: p0.y, opacity: at > 0.05 ? 0 : targetOp } },
      ];
      if (at > 0.05) {
        kfs.push({ time: round(at - 0.02, 3), properties: { x: p0.x, y: p0.y, opacity: targetOp }, easing: 'easeOutCubic' });
      }
      for (let k = 1; k < sampleIdxs.length; k++) {
        const pt = canvasPts[sampleIdxs[k]!]!;
        const t = round(at + pt.u * dur, 3);
        if (t > kfs[kfs.length - 1]!.time + 0.002) {
          kfs.push({ time: t, properties: { x: pt.x, y: pt.y, opacity: targetOp }, easing: 'linear' });
        }
      }
      return kfs;
    };
    element(out, slots, tag, 'tracer-glow', 'circle', { x: p0.x, y: p0.y }, {
      radius: 13, fillColor: accent, strokeWidth: 0, opacity: 0,
    }, `${prefix}-tglow`, { keyframes: makeDotKfs(0.32), loop: false, timeOffset: 0 });
    element(out, slots, tag, 'tracer-dot', 'circle', { x: p0.x, y: p0.y }, {
      radius: 5.5, fillColor: '#fef08a', strokeColor: '#ffffff', strokeWidth: 1.5, opacity: 0,
    }, `${prefix}-tdot`, { keyframes: makeDotKfs(1), loop: false, timeOffset: 0 });
  }

  if (coupled) {
    const cx0 = round(px0 + pw + 22);
    const cw = Math.max(120, round(pos.x + w - 26 - cx0));
    const cmx = round(cx0 + cw * 0.5);
    const springH = round(ph * 0.62);
    const mountY = round(py0 + 24);
    const eqY = round(py0 + springH * 0.54);
    const ampPx = Math.max(20, Math.min(54, round(springH * 0.22)));
    const massH = 38;
    const massW = Math.min(72, Math.max(46, Math.round(cw * 0.34)));
    const cColor = String(coupled.color ?? accent);

    element(out, slots, tag, 'cpanel', 'rectangle', { x: cmx, y: round(py0 + ph * 0.5) }, {
      width: cw, height: ph, cornerRadius: 12,
      fillColor: 'linear(180deg, rgba(30,41,59,0.78), rgba(15,23,42,0.86))', strokeColor: 'rgba(148,163,184,0.24)', strokeWidth: 1.2, opacity: 0,
    }, `${prefix}-cpanel`, { keyframes: fadeInKfs(at, 0.3, 1), loop: false, timeOffset: 0 });

    if (coupled.showEquilibrium !== false) {
      element(out, slots, tag, 'eq-line', 'line', null, {
        from: [round(cx0 + 18), eqY], to: [round(cx0 + cw - 18), eqY],
        strokeColor: '#64748b', strokeWidth: 1.2, dashArray: [5, 5], opacity: 0.7,
      }, `${prefix}-eq`, { keyframes: null, loop: false, timeOffset: 0 });
      element(out, slots, tag, 'eq-lbl', 'text', { x: round(cx0 + cw - 18), y: round(eqY - 16) }, {
        content: 'x = 0', fontSize: 11, color: '#94a3b8', fontFamily, anchor: 'top-right', justification: 'right',
      }, `${prefix}-eqlbl`, { keyframes: null, loop: false, timeOffset: 0 });
    }

    const hatchSegs: string[] = [];
    for (let hx = -34; hx <= 34; hx += 11) {
      hatchSegs.push(`M ${round(cmx + hx)} ${mountY} L ${round(cmx + hx + 8)} ${mountY - 9}`);
    }
    element(out, slots, tag, 'mount-hatch', 'path', null, {
      pathData: hatchSegs.join(' '), strokeColor: '#64748b', strokeWidth: 1.4, fillColor: null,
    }, `${prefix}-mhatch`, { keyframes: null, loop: false, timeOffset: 0 });

    element(out, slots, tag, 'mount', 'line', null, {
      from: [round(cmx - 38), mountY], to: [round(cmx + 38), mountY],
      strokeColor: '#cbd5e1', strokeWidth: 3, strokeCap: 'round',
    }, `${prefix}-mount`, { keyframes: null, loop: false, timeOffset: 0 });

    const massYAt = (nx: number) => round(eqY - nx * ampPx);
    const restMassY = massYAt(canvasPts[0]!.nx);
    const springBottom0 = restMassY - massH * 0.5;
    const restSpringLen = Math.max(24, springBottom0 - mountY);

    // Coiled zig-zag spring spanning [mountY, mountY + restSpringLen] centered around cmx
    const coils = 7;
    const zigW = 14;
    const springSegs: string[] = [`M ${cmx} ${mountY}`, `L ${cmx} ${round(mountY + 10)}`];
    const bodySpan = Math.max(12, restSpringLen - 20);
    for (let c = 0; c < coils; c++) {
      const f = (c + 0.5) / coils;
      const sx = c % 2 === 0 ? cmx - zigW : cmx + zigW;
      springSegs.push(`L ${round(sx)} ${round(mountY + 10 + f * bodySpan)}`);
    }
    springSegs.push(`L ${cmx} ${round(mountY + restSpringLen - 10)}`, `L ${cmx} ${round(mountY + restSpringLen)}`);

    const springKfs: Array<{ time: number; properties: Record<string, unknown>; easing?: string }> = [];
    const massKfs: Array<{ time: number; properties: Record<string, unknown>; easing?: string }> = [];
    for (let k = 0; k < sampleIdxs.length; k++) {
      const pt = canvasPts[sampleIdxs[k]!]!;
      const t = k === 0 ? 0 : round(at + pt.u * dur, 3);
      if (k > 0 && t <= massKfs[massKfs.length - 1]!.time + 0.002) continue;
      const my = massYAt(pt.nx);
      const sLen = Math.max(16, (my - massH * 0.5) - mountY);
      const sCenterY = round(mountY + sLen * 0.5);
      const sy = round(sLen / restSpringLen, 3);
      springKfs.push({ time: t, properties: { y: sCenterY, scaleY: sy }, easing: k === 0 ? undefined : 'linear' });
      massKfs.push({ time: t, properties: { y: my }, easing: k === 0 ? undefined : 'linear' });
      if (k === 0 && at > 0.05) {
        springKfs.push({ time: round(at, 3), properties: { y: sCenterY, scaleY: sy } });
        massKfs.push({ time: round(at, 3), properties: { y: my } });
      }
    }

    element(out, slots, tag, 'spring', 'path', null, {
      pathData: springSegs.join(' '), strokeColor: '#cbd5e1', strokeWidth: 2.2,
      strokeCap: 'round', strokeJoin: 'round', fillColor: null,
    }, `${prefix}-spring`, { keyframes: springKfs, loop: false, timeOffset: 0 });

    element(out, slots, tag, 'mass', 'rectangle', { x: cmx, y: restMassY }, {
      width: massW, height: massH, cornerRadius: 8,
      fillColor: cColor, strokeColor: '#ffffff', strokeWidth: 2,
      shadowColor: cColor, shadowBlur: 14, shadowOffset: [0, 3],
    }, `${prefix}-mass`, { keyframes: massKfs, loop: false, timeOffset: 0 });

    element(out, slots, tag, 'mass-lbl', 'text', { x: cmx, y: restMassY }, {
      content: String(coupled.label ?? 'm'), fontSize: 18, fontWeight: 'bold',
      color: '#0f172a', fontFamily, justification: 'center',
    }, `${prefix}-mlbl`, { keyframes: massKfs, loop: false, timeOffset: 0 });

    // Lower synced x(t) displacement decay inset (replaces dead panel space)
    const xtTop = round(py0 + springH + 10);
    const xtH = Math.max(70, round(py0 + ph - 14 - xtTop));
    const xtLeft = round(cx0 + 16);
    const xtW = Math.max(80, cw - 32);
    const xtMidY = round(xtTop + xtH * 0.56);
    const xtAmp = Math.max(16, xtH * 0.30);
    element(out, slots, tag, 'xt-box', 'rectangle', { x: cmx, y: round(xtTop + xtH * 0.5) }, {
      width: xtW, height: xtH, cornerRadius: 8, fillColor: 'rgba(9,13,22,0.72)', strokeColor: 'rgba(148,163,184,0.20)', strokeWidth: 1, opacity: 0,
    }, `${prefix}-xtbox`, { keyframes: fadeInKfs(at + 0.08, 0.3, 1), loop: false, timeOffset: 0 });
    element(out, slots, tag, 'xt-axis', 'line', null, {
      from: [xtLeft + 8, xtMidY], to: [xtLeft + xtW - 8, xtMidY],
      strokeColor: '#475569', strokeWidth: 1, dashArray: [4, 4], opacity: 0.65,
    }, `${prefix}-xtax`, { keyframes: null, loop: false, timeOffset: 0 });
    element(out, slots, tag, 'xt-lbl', 'text', { x: xtLeft + 10, y: xtTop + 8 }, {
      content: 'x(t) decay', fontSize: 11, fontWeight: 'bold', color: '#94a3b8', fontFamily, anchor: 'top-left', justification: 'left', opacity: 0,
    }, `${prefix}-xtlbl`, { keyframes: fadeInKfs(at + 0.14, 0.25, 1), loop: false, timeOffset: 0 });

    const xtPts = canvasPts.map((pt) => ({
      x: round(xtLeft + 10 + pt.u * (xtW - 20)),
      y: round(xtMidY - pt.nx * xtAmp),
      u: pt.u,
    }));
    const xtPath = xtPts.map((q, i) => `${i === 0 ? 'M' : 'L'} ${q.x} ${q.y}`).join(' ');
    element(out, slots, tag, 'xt-curve', 'path', null, {
      pathData: xtPath, strokeColor: cColor, strokeWidth: 2.2, strokeCap: 'round', strokeJoin: 'round', fillColor: null,
    }, `${prefix}-xtcurve`, { keyframes: drawKfs, loop: false, timeOffset: 0 });

    const xtDotKfs: Array<{ time: number; properties: Record<string, unknown>; easing?: string }> = [
      { time: 0, properties: { x: xtPts[0]!.x, y: xtPts[0]!.y, opacity: at > 0.05 ? 0 : 1 } },
    ];
    if (at > 0.05) {
      xtDotKfs.push({ time: round(at - 0.02, 3), properties: { x: xtPts[0]!.x, y: xtPts[0]!.y, opacity: 1 }, easing: 'easeOutCubic' });
    }
    for (let k = 1; k < sampleIdxs.length; k++) {
      const q = xtPts[sampleIdxs[k]!]!;
      const t = round(at + q.u * dur, 3);
      if (t > xtDotKfs[xtDotKfs.length - 1]!.time + 0.002) {
        xtDotKfs.push({ time: t, properties: { x: q.x, y: q.y, opacity: 1 }, easing: 'linear' });
      }
    }
    element(out, slots, tag, 'xt-dot', 'circle', { x: xtPts[0]!.x, y: xtPts[0]!.y }, {
      radius: 4, fillColor: '#fef08a', strokeColor: cColor, strokeWidth: 1.5, opacity: 0,
    }, `${prefix}-xtdot`, { keyframes: xtDotKfs, loop: false, timeOffset: 0 });
  }
}

function expandHudMeter(
  out: Op[], slots: { n: number }, op: Op, index: number, tag: string, props: Record<string, unknown>,
): void {
  const pos = point(op.position, { x: 160, y: 120 });
  const w = Math.max(360, num(op.width, 960));
  const h = Math.max(240, num(op.height, 480));
  const prefix = String(op.name ?? `hud${index}`);
  const p = (op.params && typeof op.params === 'object' ? op.params : props) as Record<string, unknown>;

  const bg = p.bg ? String(p.bg) : null;
  const color = String(p.color ?? '#22c55e');
  const accent = String(p.accent ?? '#facc15');
  const badgeColor = String(p.badgeColor ?? '#ec4899');
  const fontFamily = String(p.fontFamily ?? 'Inter, sans-serif');
  const at = Math.max(0, num(p.at, 0.1));
  const dur = Math.max(0.8, num(op.duration ?? p.duration, 3.0));
  const fromPct = Math.max(0, Math.min(100, num(p.fromPercent, 0)));
  const pct = Math.max(0, Math.min(100, num(p.percent, 100)));
  const cx = round(pos.x + w * 0.5);
  const cy = round(pos.y + h * 0.5);

  if (bg) {
    element(out, slots, tag, 'panel', 'rectangle', { x: cx, y: cy }, {
      width: w, height: h, cornerRadius: 18, fillColor: depthCardFill(bg), strokeColor: 'rgba(255,255,255,0.14)', strokeWidth: 1.5,
      ...(p.flat === true ? {} : ELEVATION_SHADOW), opacity: 0,
    }, `${prefix}-bg`, { keyframes: fadeInKfs(at, 0.25, 0.94), loop: false, timeOffset: 0 });
  }
  if (p.grid !== false) {
    element(out, slots, tag, 'grid', 'path', null, {
      pathData: buildGridPathData(pos.x, pos.y, w, h, 48), strokeColor: '#a855f7', strokeWidth: 1, fillColor: null, opacity: 0.14,
    }, `${prefix}-grid`, { keyframes: null, loop: false, timeOffset: 0 });
  }
  if (p.rays !== false) {
    element(out, slots, tag, 'glow', 'circle', { x: cx, y: cy }, {
      radius: round(Math.min(w, h) * 0.48), fillColor: 'radial(circle, rgba(124,58,237,0.34), transparent)',
      blendMode: 'screen', strokeWidth: 0, opacity: 0,
    }, `${prefix}-glow`, { keyframes: livingPulseKfs(at + 0.15, Math.max(at + 1.5, dur), 0.72, 1.0, 0.96, 1.06), loop: false, timeOffset: 0 });
    const rayR = round(Math.max(w, h) * 0.72);
    const raySegs: string[] = [];
    for (let ri = 0; ri < 12; ri++) {
      const theta = (ri * Math.PI * 2) / 12;
      const half = (Math.PI / 12) * 0.46;
      const x1 = round(cx + Math.cos(theta - half) * rayR);
      const y1 = round(cy + Math.sin(theta - half) * rayR);
      const x2 = round(cx + Math.cos(theta + half) * rayR);
      const y2 = round(cy + Math.sin(theta + half) * rayR);
      raySegs.push(`M ${cx} ${cy} L ${x1} ${y1} L ${x2} ${y2} Z`);
    }
    element(out, slots, tag, 'rays', 'path', null, {
      pathData: raySegs.join(' '), fillColor: 'rgba(168,85,247,0.10)', strokeWidth: 0, opacity: 0,
    }, `${prefix}-rays`, { keyframes: fadeInKfs(at + 0.05, 0.35, 1), loop: false, timeOffset: 0 });
  }

  const burst = p.burst !== false ? ((p.burst && typeof p.burst === 'object' ? p.burst : {}) as Record<string, unknown>) : null;
  const rawBurstCount = burst ? Math.round(num(burst.count, 24)) : 0;
  if (rawBurstCount > 64) {
    throw new BatchMacroError(`${tag}: hud_meter burst.count (${rawBurstCount}) exceeds limit of 64.`);
  }
  const burstCount = burst ? Math.max(6, rawBurstCount) : 0;
  const burstAt = round(Math.max(at + 0.15, num(burst?.at, at + 0.45)), 3);

  if (burst && burst.ring !== false) {
    element(out, slots, tag, 'shockwave', 'circle', { x: cx, y: cy }, {
      radius: round(Math.min(w, h) * 0.42), fillColor: null, strokeColor: accent, strokeWidth: 4, opacity: 0, scale: 0.2,
    }, `${prefix}-ring`, {
      keyframes: [
        { time: 0, properties: { opacity: 0, scale: 0.2 } },
        { time: burstAt, properties: { opacity: 0, scale: 0.2 } },
        { time: round(burstAt + 0.18, 3), properties: { opacity: 0.55, scale: 0.9 }, easing: 'easeOutCubic' },
        { time: round(Math.min(at + dur, burstAt + 0.95), 3), properties: { opacity: 0, scale: 1.35 }, easing: 'easeOutCubic' },
      ],
      loop: false, timeOffset: 0,
    });
  }

  // Emit burst confetti behind central HUD labels so star particles never occlude XP / headline text.
  if (burst && burstCount > 0) {
    const bShape = String(burst.shape ?? 'mixed');
    const bColors = Array.isArray(burst.colors) && burst.colors.length
      ? burst.colors.map(String)
      : ['#facc15', '#22d3ee', '#f472b6', '#4ade80', '#ffffff'];
    const maxR = Math.min(w, h) * 0.56;
    const minR = Math.min(w, h) * 0.30;
    const tPop = round(burstAt + 0.14, 3);
    const tFade = round(Math.max(tPop + 0.4, at + dur), 3);
    for (let k = 0; k < burstCount; k++) {
      const ang = k * 2.39996 + 0.3;
      const distFrac = 0.35 + ((k * 17) % 11) / 16;
      const r0 = round(minR * (0.34 + 0.22 * (k % 3)));
      const r1 = round(minR + (maxR - minR) * distFrac);
      const sx = round(cx + Math.cos(ang) * r0);
      const sy = round(cy + Math.sin(ang) * r0);
      const ex = round(cx + Math.cos(ang) * r1);
      const ey = round(cy + Math.sin(ang) * r1);
      const col = bColors[k % bColors.length]!;
      const kind = bShape === 'mixed' ? (k % 3 === 0 ? 'star' : k % 3 === 1 ? 'circle' : 'polygon') : bShape;
      const itemType = kind === 'diamond' ? 'polygon' : kind;
      const sz = 6 + (k % 4) * 2.5;
      const spin = (k % 2 === 0 ? 1 : -1) * (120 + (k % 5) * 40);
      const baseProps: Record<string, unknown> =
        itemType === 'star' ? { points: 5, radius1: sz, radius2: round(sz * 0.46), fillColor: col, strokeWidth: 0 }
          : itemType === 'polygon' ? { sides: 4, radius: sz, fillColor: col, strokeWidth: 0, rotation: 45 }
            : { radius: round(sz * 0.55), fillColor: col, strokeWidth: 0 };
      const popTime = k % 3 === 2 ? round(Math.min(at + dur * 0.55, burstAt + 0.65), 3) : burstAt;
      const tPopLocal = round(Math.min(at + dur - 0.15, popTime + 0.16), 3);
      element(out, slots, tag, `part-${k}`, itemType, { x: sx, y: sy }, {
        ...baseProps, opacity: 0, scale: 0.15,
      }, `${prefix}-p-${k}`, {
        keyframes: [
          { time: 0, properties: { x: sx, y: sy, opacity: 0, scale: 0.15, rotation: 0 } },
          { time: popTime, properties: { x: sx, y: sy, opacity: 0, scale: 0.15, rotation: 0 } },
          { time: tPopLocal, properties: { x: round(sx + (ex - sx) * 0.45), y: round(sy + (ey - sy) * 0.45), opacity: 1, scale: 1.05, rotation: round(spin * 0.4) }, easing: 'easeOutCubic' },
          { time: tFade, properties: { x: ex, y: ey, opacity: 0, scale: 0.6, rotation: spin }, easing: 'easeOutCubic' },
        ],
        loop: false, timeOffset: 0,
      });
    }
  }

  const trackW = Math.min(w - 96, 720);
  const trackH = 34;
  const trackCy = round(pos.y + h * 0.28);
  const trackLeft = round(cx - trackW * 0.5);
  if (typeof p.eyebrow === 'string' && p.eyebrow) {
    element(out, slots, tag, 'eyebrow', 'text', { x: cx, y: round(pos.y + h * 0.11) }, {
      content: p.eyebrow, fontSize: 16, fontWeight: 'bold', letterSpacing: 3,
      color: String(p.eyebrowColor ?? '#c4b5fd'), fontFamily, justification: 'center', opacity: 0,
    }, `${prefix}-eye`, { keyframes: fadeInKfs(at, 0.25, 1), loop: false, timeOffset: 0 });
  }
  if (typeof p.label === 'string' && p.label) {
    element(out, slots, tag, 'label', 'text', { x: trackLeft, y: round(trackCy - 36) }, {
      content: p.label, fontSize: 18, fontWeight: 'bold', letterSpacing: 2.5,
      color: '#cbd5e1', fontFamily, anchor: 'top-left', justification: 'left', opacity: 0,
    }, `${prefix}-lbl`, { keyframes: fadeInKfs(at, 0.25, 1), loop: false, timeOffset: 0 });
  }
  element(out, slots, tag, 'track', 'rectangle', { x: cx, y: trackCy }, {
    width: trackW, height: trackH, cornerRadius: trackH * 0.5,
    fillColor: 'rgba(15,23,42,0.86)', strokeColor: accent, strokeWidth: 2.5, opacity: 0,
  }, `${prefix}-track`, { keyframes: fadeInKfs(at, 0.25, 1), loop: false, timeOffset: 0 });

  const innerPad = 4;
  const innerMaxW = Math.max(24, trackW - innerPad * 2);
  const innerH = trackH - innerPad * 2;
  const s0 = Math.max(0.02, fromPct / 100);
  const s1 = Math.max(0.02, pct / 100);
  const fillLeft = trackLeft + innerPad;
  const fillKfs = [
    { time: 0, properties: { opacity: 0, scaleX: s0, x: round(fillLeft + innerMaxW * s0 * 0.5) } },
    { time: round(at + 0.08, 3), properties: { opacity: 1, scaleX: s0, x: round(fillLeft + innerMaxW * s0 * 0.5) } },
    { time: round(at + Math.min(dur * 0.72, 1.4), 3), properties: { opacity: 1, scaleX: s1, x: round(fillLeft + innerMaxW * s1 * 0.5) }, easing: 'easeOutCubic' },
  ];
  element(out, slots, tag, 'fill', 'rectangle', { x: round(fillLeft + innerMaxW * s0 * 0.5), y: trackCy }, {
    width: innerMaxW, height: innerH, cornerRadius: innerH * 0.5,
    fillColor: `linear(90deg, ${color}, #4ade80)`, strokeWidth: 0, scaleX: s0, opacity: 0,
  }, `${prefix}-fill`, { keyframes: fillKfs, loop: false, timeOffset: 0 });
  const glossH = Math.max(4, round(innerH * 0.28));
  element(out, slots, tag, 'gloss', 'rectangle', { x: round(fillLeft + innerMaxW * s0 * 0.5), y: round(trackCy - innerH * 0.22) }, {
    width: innerMaxW, height: glossH, cornerRadius: glossH * 0.5,
    fillColor: 'rgba(255,255,255,0.32)', strokeWidth: 0, scaleX: s0, opacity: 0,
  }, `${prefix}-gloss`, { keyframes: fillKfs, loop: false, timeOffset: 0 });

  if (typeof p.valueLabel === 'string' && p.valueLabel) {
    element(out, slots, tag, 'val-lbl', 'text', { x: round(cx + trackW * 0.5), y: round(trackCy + 24) }, {
      content: p.valueLabel, fontSize: 16, fontWeight: 'bold',
      color: accent, fontFamily, anchor: 'top-right', justification: 'right', opacity: 0,
    }, `${prefix}-vlbl`, { keyframes: fadeInKfs(at + 0.2, 0.35, 1), loop: false, timeOffset: 0 });
  }

  if (typeof p.headline === 'string' && p.headline) {
    const headY = round(pos.y + h * 0.54);
    const headSize = Math.min(82, Math.max(36, Math.round(h * 0.165)));
    const popKfs = [
      { time: 0, properties: { opacity: 0, scale: 0.35 } },
      { time: round(at + 0.22, 3), properties: { opacity: 0, scale: 0.35 } },
      { time: round(at + 0.62, 3), properties: { opacity: 1, scale: 1 }, easing: 'easeOutBack' },
    ];
    element(out, slots, tag, 'head-shadow', 'text', { x: round(cx + 4), y: round(headY + 5) }, {
      content: p.headline, fontSize: headSize, fontWeight: 'bold', color: badgeColor, fontFamily, justification: 'center', opacity: 0, scale: 0.35,
    }, `${prefix}-hshad`, { keyframes: popKfs, loop: false, timeOffset: 0 });
    element(out, slots, tag, 'headline', 'text', { x: cx, y: headY }, {
      content: p.headline, fontSize: headSize, fontWeight: '800', color: accent, fontFamily, justification: 'center', opacity: 0, scale: 0.35,
    }, `${prefix}-head`, { keyframes: popKfs, loop: false, timeOffset: 0 });
  }

  const hasSub = typeof p.subtitle === 'string' && p.subtitle.length > 0;
  if (hasSub) {
    element(out, slots, tag, 'subtitle', 'text', { x: cx, y: round(pos.y + h * 0.69) }, {
      content: String(p.subtitle), fontSize: 20, fontWeight: 'bold', letterSpacing: 1.2,
      color: '#e2e8f0', fontFamily, justification: 'center', opacity: 0,
    }, `${prefix}-sub`, { keyframes: fadeInKfs(at + 0.38, 0.32, 1), loop: false, timeOffset: 0 });
  }

  if (typeof p.badge === 'string' && p.badge) {
    const by = round(pos.y + h * (hasSub ? 0.82 : 0.79));
    const bw = Math.min(260, Math.max(130, p.badge.length * 14 + 44));
    const badgeKfs = [
      { time: 0, properties: { opacity: 0, scale: 0.4, rotation: -8 } },
      { time: round(burstAt, 3), properties: { opacity: 0, scale: 0.4, rotation: -8 } },
      { time: round(burstAt + 0.36, 3), properties: { opacity: 1, scale: 1, rotation: -8 }, easing: 'easeOutBack' },
    ];
    element(out, slots, tag, 'badge-halo', 'rectangle', { x: cx, y: by }, {
      width: bw + 18, height: 54, cornerRadius: 16, fillColor: badgeColor, blendMode: 'screen', strokeWidth: 0, opacity: 0, rotation: -8,
    }, `${prefix}-bh`, { keyframes: livingPulseKfs(burstAt + 0.36, Math.max(burstAt + 1.4, at + dur), 0.16, 0.36, 0.98, 1.07), loop: false, timeOffset: 0 });
    element(out, slots, tag, 'badge-bg', 'rectangle', { x: cx, y: by }, {
      width: bw, height: 40, cornerRadius: 10, fillColor: badgeColor, strokeColor: '#f472b6', strokeWidth: 2,
      ...(p.flat === true ? {} : ELEVATION_SHADOW), opacity: 0, scale: 0.4, rotation: -8,
    }, `${prefix}-bbg`, { keyframes: badgeKfs, loop: false, timeOffset: 0 });
    element(out, slots, tag, 'badge-txt', 'text', { x: cx, y: by }, {
      content: p.badge, fontSize: 18, fontWeight: '800', color: '#ffffff', fontFamily, justification: 'center', opacity: 0, scale: 0.4, rotation: -8,
    }, `${prefix}-btxt`, { keyframes: badgeKfs, loop: false, timeOffset: 0 });
  }
}

function expandUiTransition(
  out: Op[], slots: { n: number }, op: Op, index: number, tag: string, props: Record<string, unknown>,
): void {
  const pos = point(op.position, { x: 180, y: 100 });
  const w = Math.max(360, num(op.width, 920));
  const h = Math.max(260, num(op.height, 520));
  const prefix = String(op.name ?? `ui${index}`);
  const p = (op.params && typeof op.params === 'object' ? op.params : props) as Record<string, unknown>;

  const mode = String(p.mode ?? 'shared_axis_x');
  const fromCard = (p.fromCard && typeof p.fromCard === 'object' ? p.fromCard : {}) as Record<string, unknown>;
  const toCard = (p.toCard && typeof p.toCard === 'object' ? p.toCard : {}) as Record<string, unknown>;
  const fromRows = Array.isArray(fromCard.rows) ? fromCard.rows : [];
  const toRows = Array.isArray(toCard.rows) ? toCard.rows : [];
  if (fromRows.length > 12 || toRows.length > 12) {
    throw new BatchMacroError(`${tag}: ui_transition cards take at most 12 rows each.`);
  }

  const at = Math.max(0, num(p.at, 0.1));
  const dur = Math.max(1.2, num(op.duration ?? p.duration, 3.4));
  const switchAt = round(Math.max(at + 0.6, Math.min(at + dur - 0.5, num(p.switchAt, at + dur * 0.46))), 3);
  const fontFamily = String(p.fontFamily ?? 'Inter, sans-serif');
  const sideBySide = mode === 'side_by_side';
  const cardW = sideBySide ? Math.min(410, round((w - 76) * 0.5)) : Math.min(460, round(w * 0.58));
  const cardH = Math.min(480, h - 24);
  const cy = round(pos.y + h * 0.5);
  const c1x = sideBySide ? round(pos.x + cardW * 0.5 + 12) : round(pos.x + w * 0.5);
  const c2x = sideBySide ? round(pos.x + w - cardW * 0.5 - 12) : round(pos.x + w * 0.5);
  const slideDist = mode === 'shared_axis_y' ? 0 : 100;
  const slideDistY = mode === 'shared_axis_y' ? 80 : 0;

  const emitCard = (
    cfg: Record<string, unknown>, rows: unknown[], cardTag: string, cx: number, isSecond: boolean,
  ) => {
    const cardBg = String(cfg.bg ?? '#111827');
    const cardAccent = String(cfg.accent ?? (isSecond ? '#10b981' : '#38bdf8'));
    const tIn = isSecond ? (sideBySide ? round(switchAt - 0.1, 3) : round(switchAt - 0.04, 3)) : at;
    const tSettled = round(tIn + 0.36, 3);
    const tOut = round(switchAt + 0.38, 3);

    const kfsFor = (baseX: number, baseY: number, finalOp = 1) => {
      if (sideBySide) {
        return [
          { time: 0, properties: { x: baseX + (isSecond ? 24 : -24), y: baseY, opacity: 0 } },
          { time: tIn, properties: { x: baseX + (isSecond ? 24 : -24), y: baseY, opacity: 0 } },
          { time: tSettled, properties: { x: baseX, y: baseY, opacity: finalOp }, easing: 'easeOutCubic' },
        ];
      }
      if (!isSecond) {
        return [
          { time: 0, properties: { x: baseX + slideDist * 0.35, y: baseY + slideDistY * 0.35, opacity: 0 } },
          ...(tIn > 0 ? [{ time: round(tIn, 3), properties: { x: baseX + slideDist * 0.35, y: baseY + slideDistY * 0.35, opacity: 0 } }] : []),
          { time: tSettled, properties: { x: baseX, y: baseY, opacity: finalOp }, easing: 'easeOutCubic' },
          { time: switchAt, properties: { x: baseX, y: baseY, opacity: finalOp } },
          { time: tOut, properties: { x: baseX - slideDist, y: baseY - slideDistY, opacity: 0 }, easing: 'easeOutCubic' },
        ];
      }
      return [
        { time: 0, properties: { x: baseX + slideDist, y: baseY + slideDistY, opacity: 0 } },
        { time: tIn, properties: { x: baseX + slideDist, y: baseY + slideDistY, opacity: 0 } },
        { time: tOut, properties: { x: baseX, y: baseY, opacity: finalOp }, easing: 'easeOutCubic' },
      ];
    };

    const topY = cy - cardH * 0.5;
    const leftX = cx - cardW * 0.5;

    element(out, slots, tag, `${cardTag}-glow`, 'circle', { x: cx, y: round(topY + cardH * 0.28) }, {
      radius: round(Math.max(cardW, cardH) * 0.42), fillColor: `radial(circle, ${cardAccent}, transparent)`,
      blendMode: 'screen', strokeWidth: 0, opacity: 0,
    }, `${prefix}-${cardTag}-glow`, { keyframes: kfsFor(cx, round(topY + cardH * 0.28), 0.18), loop: false, timeOffset: 0 });
    element(out, slots, tag, `${cardTag}-box`, 'rectangle', { x: cx, y: cy }, {
      width: cardW, height: cardH, cornerRadius: 22,
      fillColor: depthCardFill(cardBg), strokeColor: cardAccent, strokeWidth: 1.5,
      ...(p.flat === true ? {} : ELEVATION_SHADOW), opacity: 0,
    }, `${prefix}-${cardTag}-box`, { keyframes: kfsFor(cx, cy, 0.98), loop: false, timeOffset: 0 });
    element(out, slots, tag, `${cardTag}-spec`, 'rectangle', { x: cx, y: round(topY + 1) }, {
      width: Math.max(40, cardW - 44), height: 1, fillColor: 'rgba(255,255,255,0.22)', strokeWidth: 0, opacity: 0,
    }, `${prefix}-${cardTag}-spec`, { keyframes: kfsFor(cx, round(topY + 1), 1), loop: false, timeOffset: 0 });

    let nextY = topY + 28;
    if (isSecond && cfg.checkRing !== false) {
      const ringY = round(topY + 64);
      element(out, slots, tag, `${cardTag}-ring-halo`, 'circle', { x: cx, y: ringY }, {
        radius: 40, fillColor: `radial(circle, ${cardAccent}, transparent)`, blendMode: 'screen', strokeWidth: 0, opacity: 0,
      }, `${prefix}-${cardTag}-rhalo`, {
        keyframes: livingPulseKfs(round(tSettled + 0.2), Math.max(round(tSettled + 1.4), at + dur), 0.22, 0.44, 0.95, 1.12),
        loop: false, timeOffset: 0,
      });
      element(out, slots, tag, `${cardTag}-ring`, 'circle', { x: cx, y: ringY }, {
        radius: 28, fillColor: 'rgba(16,185,129,0.16)', strokeColor: cardAccent, strokeWidth: 3, opacity: 0,
      }, `${prefix}-${cardTag}-ring`, { keyframes: kfsFor(cx, ringY, 1), loop: false, timeOffset: 0 });
      const checkD = `M ${round(cx - 12)} ${round(ringY + 1)} L ${round(cx - 3)} ${round(ringY + 10)} L ${round(cx + 14)} ${round(ringY - 9)}`;
      element(out, slots, tag, `${cardTag}-chk`, 'path', null, {
        pathData: checkD, strokeColor: cardAccent, strokeWidth: 3.5, strokeCap: 'round', strokeJoin: 'round', fillColor: null,
      }, `${prefix}-${cardTag}-chk`, {
        keyframes: [
          { time: 0, properties: { trimEnd: 0, opacity: 0 } },
          { time: round(tSettled + 0.05, 3), properties: { trimEnd: 0, opacity: 1 } },
          { time: round(tSettled + 0.42, 3), properties: { trimEnd: 1, opacity: 1 }, easing: 'easeOutCubic' },
        ],
        loop: false, timeOffset: 0,
      });
      nextY = ringY + 46;
    }

    element(out, slots, tag, `${cardTag}-ttl`, 'text', { x: round(isSecond && cfg.checkRing !== false ? cx : leftX + 26), y: round(nextY) }, {
      content: String(cfg.title ?? (isSecond ? 'Confirmed' : 'Expenses')),
      fontSize: 24, fontWeight: '800', color: '#f8fafc', fontFamily,
      anchor: isSecond && cfg.checkRing !== false ? 'center' : 'top-left',
      justification: isSecond && cfg.checkRing !== false ? 'center' : 'left', opacity: 0,
    }, `${prefix}-${cardTag}-ttl`, {
      keyframes: kfsFor(round(isSecond && cfg.checkRing !== false ? cx : leftX + 26), round(nextY), 1),
      loop: false, timeOffset: 0,
    });
    nextY += 32;

    if (typeof cfg.subtitle === 'string' && cfg.subtitle) {
      const sx = round(isSecond && cfg.checkRing !== false ? cx : leftX + 26);
      element(out, slots, tag, `${cardTag}-sub`, 'text', { x: sx, y: round(nextY) }, {
        content: cfg.subtitle, fontSize: 13, color: '#94a3b8', fontFamily,
        anchor: isSecond && cfg.checkRing !== false ? 'center' : 'top-left',
        justification: isSecond && cfg.checkRing !== false ? 'center' : 'left', opacity: 0,
      }, `${prefix}-${cardTag}-sub`, { keyframes: kfsFor(sx, round(nextY), 1), loop: false, timeOffset: 0 });
      nextY += 26;
    }

    if (typeof cfg.badge === 'string' && cfg.badge) {
      const bW = Math.min(cardW - 64, Math.max(120, cfg.badge.length * 11 + 36));
      const by = round(nextY + 14);
      element(out, slots, tag, `${cardTag}-bdg`, 'rectangle', { x: cx, y: by }, {
        width: bW, height: 32, cornerRadius: 16, fillColor: cardAccent, strokeWidth: 0, opacity: 0,
      }, `${prefix}-${cardTag}-bdg`, { keyframes: kfsFor(cx, by, 0.2), loop: false, timeOffset: 0 });
      element(out, slots, tag, `${cardTag}-bdgt`, 'text', { x: cx, y: by }, {
        content: cfg.badge, fontSize: 15, fontWeight: 'bold', color: cardAccent, fontFamily, justification: 'center', opacity: 0,
      }, `${prefix}-${cardTag}-bdgt`, { keyframes: kfsFor(cx, by, 1), loop: false, timeOffset: 0 });
      nextY += 44;
    }

    const rowBaseY = nextY + 18;
    const rowStep = Math.min(54, Math.max(36, Math.floor((topY + cardH - 86 - rowBaseY) / Math.max(1, rows.length))));
    rows.slice(0, 6).forEach((rawR, ri) => {
      const r = (rawR && typeof rawR === 'object' ? rawR : { label: String(rawR) }) as Record<string, unknown>;
      const ry = round(rowBaseY + ri * rowStep);
      const rCol = String(r.color ?? cardAccent);
      element(out, slots, tag, `${cardTag}-row-${ri}`, 'rectangle', { x: cx, y: ry }, {
        width: cardW - 44, height: Math.max(30, rowStep - 8), cornerRadius: 10,
        fillColor: 'rgba(255,255,255,0.05)', strokeColor: 'rgba(255,255,255,0.08)', strokeWidth: 1, opacity: 0,
      }, `${prefix}-${cardTag}-r${ri}`, { keyframes: kfsFor(cx, ry, 1), loop: false, timeOffset: 0 });
      const dx = round(leftX + 38);
      element(out, slots, tag, `${cardTag}-rdot-${ri}`, 'circle', { x: dx, y: ry }, {
        radius: 5, fillColor: rCol, strokeWidth: 0, opacity: 0,
      }, `${prefix}-${cardTag}-rd${ri}`, { keyframes: kfsFor(dx, ry, 1), loop: false, timeOffset: 0 });
      const lx = round(leftX + 52);
      const lTopY = round(ry - 8);
      element(out, slots, tag, `${cardTag}-rlbl-${ri}`, 'text', { x: lx, y: lTopY }, {
        content: String(r.label ?? `Item ${ri + 1}`), fontSize: 14, fontWeight: '600', color: '#e2e8f0',
        fontFamily, anchor: 'top-left', justification: 'left', opacity: 0,
      }, `${prefix}-${cardTag}-rl${ri}`, { keyframes: kfsFor(lx, lTopY, 1), loop: false, timeOffset: 0 });
      if (r.value !== undefined) {
        const vx = round(leftX + cardW - 36);
        element(out, slots, tag, `${cardTag}-rval-${ri}`, 'text', { x: vx, y: lTopY }, {
          content: String(r.value), fontSize: 14, fontWeight: 'bold', color: '#f8fafc',
          fontFamily, anchor: 'top-right', justification: 'right', opacity: 0,
        }, `${prefix}-${cardTag}-rv${ri}`, { keyframes: kfsFor(vx, lTopY, 1), loop: false, timeOffset: 0 });
      }
    });

    if (typeof cfg.cta === 'string' && cfg.cta) {
      const ctaY = round(topY + cardH - 42);
      const tTap = round(Math.max(tSettled + 0.1, switchAt - 0.18), 3);
      const ctaBoxKfs = !isSecond && !sideBySide ? [
        ...kfsFor(cx, ctaY, 1).slice(0, 3),
        { time: tTap, properties: { x: cx, y: ctaY, opacity: 1, scale: 0.94 }, easing: 'easeOutCubic' },
        ...kfsFor(cx, ctaY, 1).slice(3),
      ] : kfsFor(cx, ctaY, 1);
      element(out, slots, tag, `${cardTag}-cta`, 'rectangle', { x: cx, y: ctaY }, {
        width: cardW - 56, height: 42, cornerRadius: 12, fillColor: cardAccent, strokeWidth: 0, opacity: 0,
      }, `${prefix}-${cardTag}-cta`, { keyframes: ctaBoxKfs, loop: false, timeOffset: 0 });
      element(out, slots, tag, `${cardTag}-ctat`, 'text', { x: cx, y: ctaY }, {
        content: cfg.cta, fontSize: 15, fontWeight: 'bold', color: '#0f172a', fontFamily, justification: 'center', opacity: 0,
      }, `${prefix}-${cardTag}-ctat`, { keyframes: ctaBoxKfs, loop: false, timeOffset: 0 });
    }
  };

  emitCard(fromCard, fromRows, 'from', c1x, false);
  emitCard(toCard, toRows, 'to', c2x, true);
}

function emitKnobBank(
  out: Op[], slots: { n: number }, tag: string, prefix: string,
  opts: {
    knobCount: number;
    knobStartX: number;
    knobEndX: number;
    ctrlY: number;
    accent: string;
    at: number;
    dur: number;
    maxR?: number;
  },
): Pt[] {
  const { knobCount, knobStartX, knobEndX, ctrlY, accent, at, dur, maxR = 23 } = opts;
  const knobSpan = Math.max(110, round(knobEndX - knobStartX));
  const knobStep = knobCount > 1 ? knobSpan / (knobCount - 1) : 0;
  const knobR = Math.min(maxR, Math.max(13, Math.round((knobStep || 90) * 0.27)));
  const knobPts: Pt[] = [];
  const arcPath = (cxA: number, cyA: number, radA: number, aStart: number, aEnd: number, segs = 16) => {
    const pts: string[] = [];
    for (let s = 0; s <= segs; s++) {
      const a = aStart + ((aEnd - aStart) * s) / segs;
      pts.push(`${s === 0 ? 'M' : 'L'} ${round(cxA + Math.cos(a) * radA)} ${round(cyA + Math.sin(a) * radA)}`);
    }
    return pts.join(' ');
  };
  const endT = Math.max(at + dur, 3.8);
  for (let ki = 0; ki < knobCount; ki++) {
    const kx = knobCount === 1 ? round(knobStartX + knobSpan * 0.5) : round(knobStartX + ki * knobStep);
    knobPts.push({ x: kx, y: ctrlY });
    const arcD = arcPath(kx, ctrlY, knobR + 7, (135 * Math.PI) / 180, (405 * Math.PI) / 180);
    element(out, slots, tag, `karc-bg-${ki}`, 'path', null, {
      pathData: arcD, strokeColor: 'rgba(15,23,42,0.35)', strokeWidth: 2.5, strokeCap: 'round', fillColor: null, opacity: 0,
    }, `${prefix}-karc-bg-${ki}`, { keyframes: fadeInKfs(at + 0.08, 0.28, 1), loop: false, timeOffset: 0 });
    element(out, slots, tag, `karc-val-${ki}`, 'path', null, {
      pathData: arcD, strokeColor: accent, strokeWidth: 2.8, strokeCap: 'round', fillColor: null, opacity: 0,
    }, `${prefix}-karc-val-${ki}`, {
      keyframes: [
        { time: 0, properties: { opacity: 0, trimEnd: 0 } },
        { time: round(at + 0.18, 3), properties: { opacity: 1, trimEnd: round(0.32 + (ki % 3) * 0.16, 2) }, easing: 'easeOutCubic' },
        { time: round(endT * 0.55, 3), properties: { opacity: 1, trimEnd: round(0.58 + (ki % 2) * 0.24, 2) }, easing: 'easeInOutSine' },
        { time: round(endT, 3), properties: { opacity: 1, trimEnd: round(0.42 + ((ki + 1) % 3) * 0.2, 2) }, easing: 'easeInOutSine' },
      ],
      loop: false, timeOffset: 0,
    });
    element(out, slots, tag, `ksock-${ki}`, 'circle', { x: kx, y: ctrlY }, {
      radius: knobR + 3, fillColor: '#1e293b', strokeColor: '#0f172a', strokeWidth: 2, opacity: 0,
    }, `${prefix}-ks-${ki}`, { keyframes: fadeInKfs(at + 0.08, 0.28, 1), loop: false, timeOffset: 0 });

    const sCap = slots.n;
    element(out, slots, tag, `kcap-${ki}`, 'circle', { x: kx, y: ctrlY }, {
      radius: knobR, fillColor: 'linear(135deg, #e2e8f0, #475569)', strokeColor: '#94a3b8', strokeWidth: 1, opacity: 0,
    }, `${prefix}-kc-${ki}`, { keyframes: fadeInKfs(at + 0.08, 0.28, 1), loop: false, timeOffset: 0 });

    // Bold >= 2.5px radial pointer bar grouped with cap for true physical encoder rotation
    const ptrLen = Math.max(10, round(knobR * 0.78));
    const sPtr = slots.n;
    element(out, slots, tag, `kptr-${ki}`, 'rectangle', { x: kx, y: round(ctrlY - ptrLen * 0.44) }, {
      width: 3.2, height: ptrLen, cornerRadius: 1.6, fillColor: accent, strokeColor: '#0f172a', strokeWidth: 0.5, opacity: 0,
    }, `${prefix}-kptr-${ki}`, { keyframes: fadeInKfs(at + 0.08, 0.28, 1), loop: false, timeOffset: 0 });

    const a0Deg = round(-42 + (ki % 3) * 32, 1);
    const a1Deg = round(a0Deg + (ki % 2 === 0 ? 78 : -64), 1);
    const a2Deg = round(a0Deg + (ki % 2 === 0 ? 48 : -36), 1);
    const sGrp = slots.n++;
    out.push({
      type: 'group',
      itemIds: [`$${sCap}`, `$${sPtr}`],
      groupName: `${prefix}-kgroup-${ki}`,
      pivot: [kx, ctrlY],
      _step: `${tag} kgroup-${ki}`,
    });
    out.push({
      type: 'keyframe_animate',
      itemId: `$${sGrp}`,
      keyframes: [
        { time: 0, properties: { rotation: a0Deg } },
        { time: round(at + 0.2, 3), properties: { rotation: a0Deg }, easing: 'easeOutCubic' },
        { time: round(endT * 0.45, 3), properties: { rotation: round((a0Deg + a1Deg) * 0.5, 1) }, easing: 'easeInOutSine' },
        { time: round(endT * 0.76, 3), properties: { rotation: a1Deg }, easing: 'easeInOutSine' },
        { time: round(endT, 3), properties: { rotation: a2Deg }, easing: 'easeInOutSine' },
      ],
      loop: false,
      timeOffset: 0,
      _step: `${tag} kgroup-${ki} keyframes`,
    });
  }
  return knobPts;
}

function emitPadMatrix(
  out: Op[], slots: { n: number }, tag: string, prefix: string,
  opts: {
    gridLeft: number;
    pTop: number;
    availW: number;
    availH: number;
    padRows: number;
    padCols: number;
    accent: string;
    fontFamily: string;
    at: number;
    dur: number;
    customPalette?: string[] | null;
    customLabels?: string[] | null;
  },
): Pt[] {
  const { gridLeft, pTop, availW, availH, padRows, padCols, accent, fontFamily, at, dur, customPalette = null, customLabels = null } = opts;
  const padCenters: Pt[] = [];
  const isDenseGrid = padRows * padCols >= 32;
  const gapX = isDenseGrid ? 5 : 12;
  const gapY = isDenseGrid ? 5 : 10;
  const pw = round((availW - gapX * (padCols - 1)) / padCols);
  const ph = Math.min(isDenseGrid ? 38 : 44, round((availH - gapY * (padRows - 1)) / padRows));
  const seqEnd = Math.max(at + dur, 3.8);
  const stepColors = [accent, '#38bdf8', '#fbbf24', '#34d399'];
  const colPositions: number[] = [];

  for (let r = 0; r < padRows; r++) {
    for (let c = 0; c < padCols; c++) {
      const px = round(gridLeft + pw * 0.5 + c * (pw + gapX));
      if (r === 0) colPositions.push(px);
      const py = round(pTop + ph * 0.5 + r * (ph + gapY));
      padCenters.push({ x: px, y: py });
      const isActiveStep = (c % 4 === 0) || ((r * 3 + c) % 5 === 0);
      const stepAccent = customPalette ? customPalette[(c + r * 2) % customPalette.length]! : stepColors[r % stepColors.length]!;
      const rgb = parseColorRgb(stepAccent);
      const backlitSilicone = rgb
        ? `linear(180deg, rgba(${rgb[0]},${rgb[1]},${rgb[2]},${isActiveStep ? 0.42 : 0.14}), rgba(15,23,42,0.92))`
        : (isActiveStep ? stepAccent : '#1e293b');
      const padFill = customPalette ? stepAccent : backlitSilicone;
      const padStroke = isActiveStep ? stepAccent : '#475569';
      const padIdx = r * padCols + c + 1;
      const cFrac = padCols > 1 ? c / (padCols - 1) : 0;
      const tPulsePeak = round(Math.max(at + 0.22, Math.min(seqEnd - 0.35, at + 0.35 + cFrac * (seqEnd - at - 0.7))), 3);
      const tPulseMid = round(tPulsePeak + 0.16, 3);
      const tPulseEnd = round(Math.max(tPulseMid + 0.16, seqEnd), 3);
      element(out, slots, tag, `pad-${r}-${c}`, 'rectangle', { x: px, y: py }, {
        width: pw, height: ph, cornerRadius: isDenseGrid ? 4 : 6,
        fillColor: padFill, strokeColor: padStroke, strokeWidth: isActiveStep ? 1.8 : 1.2, opacity: 0,
      }, `${prefix}-pad-${r}-${c}`, {
        keyframes: [
          { time: 0, properties: { opacity: 0, scale: 0.94 } },
          { time: round(at + 0.12, 3), properties: { opacity: isActiveStep ? 0.98 : 0.88, scale: 1 }, easing: 'easeOutCubic' },
          { time: tPulsePeak, properties: { opacity: 1, scale: 1.06 }, easing: 'step' },
          { time: tPulseMid, properties: { opacity: isActiveStep ? 0.98 : 0.88, scale: 1 }, easing: 'step' },
          { time: tPulseEnd, properties: { opacity: isActiveStep ? 0.98 : 0.88, scale: 1 }, easing: 'linear' },
        ],
        loop: false, timeOffset: 0,
      });
      // Crisp 5-6px backlit LED bar along top edge of each silicone pad
      const ledH = isDenseGrid ? 5 : 6;
      element(out, slots, tag, `pled-${r}-${c}`, 'rectangle', { x: px, y: round(py - ph * 0.5 + ledH * 0.5 + 2) }, {
        width: Math.max(8, pw - (isDenseGrid ? 10 : 12)), height: ledH,
        cornerRadius: 2, fillColor: isActiveStep ? stepAccent : '#64748b', strokeWidth: 0, opacity: 0,
      }, `${prefix}-pled-${r}-${c}`, {
        keyframes: [
          { time: 0, properties: { opacity: 0 } },
          { time: round(at + 0.12, 3), properties: { opacity: isActiveStep ? 0.96 : 0.55 }, easing: 'easeOutCubic' },
          { time: tPulsePeak, properties: { opacity: 1 }, easing: 'step' },
          { time: tPulseEnd, properties: { opacity: isActiveStep ? 0.92 : 0.55 }, easing: 'linear' },
        ],
        loop: false, timeOffset: 0,
      });
      if (!isDenseGrid || customLabels) {
        element(out, slots, tag, `plbl-${r}-${c}`, 'text', { x: px, y: round(py + 3) }, {
          content: customLabels?.[padIdx - 1] ?? `M${padIdx}`, fontSize: isDenseGrid ? 8 : 11, fontWeight: 'bold',
          color: '#f8fafc', fontFamily, justification: 'center', opacity: 0,
        }, `${prefix}-plbl-${r}-${c}`, { keyframes: fadeInKfs(at + 0.12, 0.24, 0.94), loop: false, timeOffset: 0 });
      }
    }
  }

  // Discrete column-stepped playhead (zero smear: easing:'step' + motionBlur:false)
  const seqH = round(padRows * ph + (padRows - 1) * gapY + 8);
  const seqCy = round(pTop + (seqH - 8) * 0.5);
  const xStart = colPositions[0] ?? round(gridLeft + pw * 0.5);
  const stepStart = round(at + 0.22, 3);
  const stepSpan = Math.max(0.8, seqEnd - stepStart);
  const totalCols = Math.max(1, colPositions.length);
  const seqKfs: Array<{ time: number; properties: Record<string, unknown>; easing?: string }> = [
    { time: 0, properties: { x: xStart, opacity: 0 } },
    { time: stepStart, properties: { x: xStart, opacity: 0.95 }, easing: 'easeOutCubic' },
  ];
  const passes = totalCols <= 8 ? 2 : 1;
  const totalSteps = totalCols * passes;
  for (let si = 1; si < totalSteps; si++) {
    const colIdx = si % totalCols;
    const tStep = round(stepStart + (si / totalSteps) * stepSpan, 3);
    if (tStep > seqKfs[seqKfs.length - 1]!.time + 0.01) {
      seqKfs.push({ time: tStep, properties: { x: colPositions[colIdx]!, opacity: 0.95 }, easing: 'step' });
    }
  }
  const endX = colPositions[totalCols - 1] ?? xStart;
  if (seqEnd > seqKfs[seqKfs.length - 1]!.time + 0.01) {
    seqKfs.push({ time: round(seqEnd, 3), properties: { x: endX, opacity: 0.95 }, easing: 'step' });
  }
  element(out, slots, tag, 'seq-playhead', 'rectangle', { x: xStart, y: seqCy }, {
    width: Math.max(10, pw + 4), height: seqH, cornerRadius: 5,
    fillColor: rgbaOf(accent, 0.12), strokeColor: accent, strokeWidth: 2.2, opacity: 0, motionBlur: false,
  }, `${prefix}-seqcur`, {
    keyframes: seqKfs,
    loop: false, timeOffset: 0,
  });

  return padCenters;
}

function expandHardwarePanel(
  out: Op[], slots: { n: number }, op: Op, index: number, tag: string, props: Record<string, unknown>,
): void {
  const w = Math.max(480, num(op.width, 960));
  const h = Math.max(220, num(op.height, 440));
  const pos = point(op.position, { x: Math.max(48, Math.round((1280 - w) * 0.5)), y: 108 });
  const prefix = String(op.name ?? `hw${index}`);
  const p = (op.params && typeof op.params === 'object' ? op.params : props) as Record<string, unknown>;

  const finish = String(p.finish ?? 'brushed_silver');
  const accent = String(p.accent ?? '#f97316');
  const fontFamily = String(p.fontFamily ?? 'Inter, sans-serif');
  const at = Math.max(0, num(p.at, 0.1));
  const dur = Math.max(1.0, num(op.duration ?? p.duration, 3.8));

  const knobCount = Math.max(1, Math.round(num(p.knobs, 5)));
  if (knobCount > 12) throw new BatchMacroError(`${tag}: hardware_panel supports up to 12 knobs (got ${knobCount}).`);

  const padsCfg = p.pads === false
    ? null
    : (typeof p.pads === 'number' && Number.isFinite(p.pads)
      ? ((() => {
          const pn = Math.max(1, Math.round(p.pads));
          if (pn >= 48) return { rows: 4, cols: Math.min(16, Math.ceil(pn / 4)) };
          if (pn >= 24) return { rows: 4, cols: Math.ceil(pn / 4) };
          if (pn > 8) return { rows: 2, cols: Math.ceil(pn / 2) };
          return { rows: 1, cols: pn };
        })() as Record<string, unknown>)
      : ((p.pads && typeof p.pads === 'object' ? p.pads : {}) as Record<string, unknown>));
  const padRows = padsCfg ? Math.max(1, Math.round(num(padsCfg.rows, 2))) : 0;
  const padCols = padsCfg ? Math.max(1, Math.round(num(padsCfg.cols, 8))) : 0;
  if (padRows * padCols > 64) {
    throw new BatchMacroError(`${tag}: hardware_panel pad grid (${padRows}×${padCols}) exceeds limit of 64 pads.`);
  }
  const jackCount = (p.jacks === false || p.jacks === 0)
    ? 0
    : Math.min(8, Math.max(0, Math.round(num(p.jacks, padRows * padCols >= 16 ? 6 : 4))));

  const rawCallouts = p.callouts === undefined
    ? [{ label: 'DUAL VCO', target: 'knob', index: 0, side: 'top' }, { label: 'ANALOG FILTER', target: 'knob', index: Math.max(0, knobCount - 2), side: 'top' }]
    : (Array.isArray(p.callouts)
      ? p.callouts.map((c, ci) => (typeof c === 'string'
        ? { label: c, target: 'knob', index: ci % knobCount, side: 'top' }
        : c))
      : []);
  if (rawCallouts.length > 12) throw new BatchMacroError(`${tag}: hardware_panel supports up to 12 callouts.`);

  const cx = round(pos.x + w * 0.5);
  const hasTopCallouts = rawCallouts.some((c) => typeof c === 'object' && c !== null && (c as Record<string, unknown>).side !== 'bottom');
  const hasHeader = Boolean(p.title || p.subtitle);
  const headerH = hasHeader ? 64 : 0;
  const callTopH = hasTopCallouts ? 64 : 16;
  const topReserve = headerH + callTopH;
  const chH = Math.min(padRows >= 3 ? 340 : 250, Math.max(176, round(h - topReserve - 20)));
  const chCy = round(pos.y + topReserve + chH * 0.5);
  const chTop = round(chCy - chH * 0.5);
  const chLeft = round(cx - w * 0.5);

  if (typeof p.title === 'string' && p.title) {
    element(out, slots, tag, 'title', 'text', { x: pos.x, y: pos.y }, {
      content: p.title, fontSize: 32, fontWeight: '800', letterSpacing: 4, color: '#f8fafc',
      fontFamily, anchor: 'top-left', justification: 'left', opacity: 0,
    }, `${prefix}-ttl`, { keyframes: fadeInKfs(at, 0.3, 1), loop: false, timeOffset: 0 });
  }
  if (typeof p.subtitle === 'string' && p.subtitle) {
    element(out, slots, tag, 'sub', 'text', { x: pos.x, y: round(pos.y + 38) }, {
      content: p.subtitle, fontSize: 13, fontWeight: 'bold', letterSpacing: 3, color: accent,
      fontFamily, anchor: 'top-left', justification: 'left', opacity: 0,
    }, `${prefix}-sub`, { keyframes: fadeInKfs(at + 0.04, 0.3, 1), loop: false, timeOffset: 0 });
  }

  const plateGrad = finish === 'anodized_dark'
    ? 'linear(180deg, #334155, #1e293b, #0f172a)'
    : finish === 'slate'
      ? 'linear(180deg, #475569, #334155, #1e293b)'
      : 'linear(180deg, #f1f5f9, #cbd5e1, #94a3b8)';
  const plateBorder = finish === 'brushed_silver' ? '#f8fafc' : '#64748b';

  // Soft floor contact shadow + recessed outer bezel + metallic faceplate
  element(out, slots, tag, 'shadow', 'rectangle', { x: cx, y: round(chCy + chH * 0.5 + 16) }, {
    width: round(w * 0.88), height: 14, cornerRadius: 7, fillColor: 'rgba(0,0,0,0.45)', strokeWidth: 0, opacity: 0,
  }, `${prefix}-shad`, { keyframes: fadeInKfs(at, 0.3, 0.65), loop: false, timeOffset: 0 });

  element(out, slots, tag, 'bezel', 'rectangle', { x: cx, y: chCy }, {
    width: w + 10, height: chH + 10, cornerRadius: 19, fillColor: '#0f172a', strokeColor: 'rgba(148,163,184,0.32)', strokeWidth: 1.5, opacity: 0, ...ELEVATION_SHADOW,
  }, `${prefix}-bezel`, { keyframes: fadeInKfs(at, 0.3, 1), loop: false, timeOffset: 0 });

  element(out, slots, tag, 'chassis', 'rectangle', { x: cx, y: chCy }, {
    width: w, height: chH, cornerRadius: 16, fillColor: plateGrad, strokeColor: plateBorder, strokeWidth: 2, opacity: 0,
  }, `${prefix}-chassis`, { keyframes: fadeInKfs(at, 0.3, 1), loop: false, timeOffset: 0 });

  element(out, slots, tag, 'chassis-hi', 'line', null, {
    from: [chLeft + 18, chTop + 2], to: [chLeft + w - 18, chTop + 2],
    strokeColor: 'rgba(255,255,255,0.45)', strokeWidth: 1.5, opacity: 0,
  }, `${prefix}-chi`, { keyframes: fadeInKfs(at + 0.04, 0.28, 0.7), loop: false, timeOffset: 0 });

  if (padsCfg && padRows > 0 && padCols > 0) {
    element(out, slots, tag, 'rack-div', 'line', null, {
      from: [chLeft + 24, round(chTop + chH * 0.49)], to: [chLeft + w - 24, round(chTop + chH * 0.49)],
      strokeColor: 'rgba(15,23,42,0.28)', strokeWidth: 1.5, opacity: 0,
    }, `${prefix}-rdiv`, { keyframes: fadeInKfs(at + 0.06, 0.28, 0.8), loop: false, timeOffset: 0 });
  }

  // Corner chassis screws
  [
    [chLeft + 18, chTop + 18], [chLeft + w - 18, chTop + 18],
    [chLeft + 18, chTop + chH - 18], [chLeft + w - 18, chTop + chH - 18],
  ].forEach(([sx, sy], si) => {
    element(out, slots, tag, `screw-${si}`, 'circle', { x: sx, y: sy }, {
      radius: 4, fillColor: '#64748b', strokeColor: '#334155', strokeWidth: 1, opacity: 0,
    }, `${prefix}-scr-${si}`, { keyframes: fadeInKfs(at + 0.04, 0.28, 0.9), loop: false, timeOffset: 0 });
  });

  // Top control row: OLED screen + rotary knobs + 3.5mm CV/Gate jack bay
  const ctrlFrac = padRows >= 3 ? 0.24 : 0.28;
  const ctrlY = round(chTop + chH * ctrlFrac);
  const dispCfg = p.display !== false ? ((p.display && typeof p.display === 'object' ? p.display : {}) as Record<string, unknown>) : null;
  const dispW = dispCfg ? Math.min(228, Math.round(w * 0.25)) : 0;
  const dispH = Math.min(82, Math.max(66, Math.round(chH * 0.29)));
  const dispCx = round(chLeft + 34 + dispW * 0.5);
  const dispMode = dispCfg
    ? String(dispCfg.mode ?? (dispCfg.type === 'spectrum'
      ? 'bars'
      : ((padRows * padCols >= 16 || /sequencer|drum|eurorack|gate|cv/i.test(`${String(p.title ?? '')} ${String(p.subtitle ?? '')}`)) ? 'gate_cv' : 'bars')))
    : 'bars';
  if (dispCfg) {
    const dispCol = String(dispCfg.color ?? accent);
    const bars = Math.max(6, Math.min(20, Math.round(num(dispCfg.bars, 14))));
    element(out, slots, tag, 'oled', 'rectangle', { x: dispCx, y: ctrlY }, {
      width: dispW, height: dispH, cornerRadius: 8, fillColor: '#070b14', strokeColor: '#334155', strokeWidth: 2, opacity: 0,
    }, `${prefix}-oled`, { keyframes: fadeInKfs(at + 0.06, 0.26, 1), loop: false, timeOffset: 0 });

    const oledTop = round(ctrlY - dispH * 0.5);
    const oledLeft = round(dispCx - dispW * 0.5);
    element(out, slots, tag, 'oled-tally', 'circle', { x: oledLeft + 13, y: oledTop + 12 }, {
      radius: 3.5, fillColor: '#ef4444', strokeWidth: 0, opacity: 0,
    }, `${prefix}-tally`, {
      keyframes: livingPulseKfs(at + 0.08, Math.max(at + dur, 3.8), 0.55, 1, 0.9, 1.35), loop: false, timeOffset: 0,
    });
    element(out, slots, tag, 'oled-hdr', 'text', { x: oledLeft + 23, y: oledTop + 6 }, {
      content: String(dispCfg.label ?? (dispMode === 'gate_cv' ? '124 BPM · GATE/CV' : 'PGM 1 · LIVE')),
      fontSize: 11, fontWeight: 'bold', letterSpacing: 1,
      color: '#e2e8f0', fontFamily, anchor: 'top-left', justification: 'left', opacity: 0,
    }, `${prefix}-ohdr`, { keyframes: fadeInKfs(at + 0.06, 0.26, 0.95), loop: false, timeOffset: 0 });

    if (dispMode === 'gate_cv') {
      const gx0 = round(oledLeft + 12);
      const gw = round(dispW - 24);
      const gateHiY = round(oledTop + 26);
      const gateLoY = round(oledTop + 42);
      const gateStep = gw / 8;
      const gateDParts: string[] = [];
      for (let gi = 0; gi < 8; gi++) {
        const sx0 = round(gx0 + gi * gateStep);
        const sxOn = round(sx0 + gateStep * (gi % 2 === 0 ? 0.58 : 0.36));
        const sx1 = round(gx0 + (gi + 1) * gateStep);
        gateDParts.push(`${gi === 0 ? 'M' : 'L'} ${sx0} ${gateLoY} L ${sx0} ${gateHiY} L ${sxOn} ${gateHiY} L ${sxOn} ${gateLoY} L ${sx1} ${gateLoY}`);
      }
      element(out, slots, tag, 'oled-gate', 'path', null, {
        pathData: gateDParts.join(' '), fillColor: null, strokeColor: dispCol, strokeWidth: 2, strokeJoin: 'round', opacity: 0,
      }, `${prefix}-ogate`, {
        keyframes: [
          { time: 0, properties: { opacity: 0, trimEnd: 0 } },
          { time: round(at + 0.1, 3), properties: { opacity: 1, trimEnd: 0 } },
          { time: round(at + 0.65, 3), properties: { opacity: 1, trimEnd: 1 }, easing: 'easeOutCubic' },
        ],
        loop: false, timeOffset: 0,
      });
      const cvMidY = round(oledTop + dispH - 17);
      const cvPts: number[][] = [];
      for (let ci = 0; ci <= 12; ci++) {
        const f = ci / 12;
        cvPts.push([round(gx0 + gw * f), round(cvMidY - Math.sin(f * Math.PI * 3.5 + 0.4) * 9)]);
      }
      element(out, slots, tag, 'oled-cv', 'path', null, {
        segments: cvPts, closed: false, smooth: true, strokeColor: '#38bdf8', strokeWidth: 1.8, opacity: 0,
      }, `${prefix}-ocv`, {
        keyframes: [
          { time: 0, properties: { opacity: 0, trimEnd: 0 } },
          { time: round(at + 0.14, 3), properties: { opacity: 0.95, trimEnd: 0 } },
          { time: round(at + 0.75, 3), properties: { opacity: 0.95, trimEnd: 1 }, easing: 'easeOutCubic' },
        ],
        loop: false, timeOffset: 0,
      });
      // Discrete column-stepped OLED cursor (zero smear: easing:'step' + motionBlur:false)
      const sweepY = round(oledTop + 22 + (dispH - 28) * 0.5);
      const sweepStart = round(at + 0.22, 3);
      const sweepEnd = Math.max(at + dur, 3.8);
      const sweepKfs: Array<{ time: number; properties: Record<string, unknown>; easing?: string }> = [
        { time: 0, properties: { x: gx0, y: sweepY, opacity: 0 } },
        { time: sweepStart, properties: { x: gx0, y: sweepY, opacity: 0.95 }, easing: 'easeOutCubic' },
      ];
      const oSteps = 16;
      for (let oi = 1; oi < oSteps; oi++) {
        const sx = round(gx0 + ((oi % 8) / 8) * gw);
        const tO = round(sweepStart + (oi / oSteps) * (sweepEnd - sweepStart), 3);
        if (tO > sweepKfs[sweepKfs.length - 1]!.time + 0.01) {
          sweepKfs.push({ time: tO, properties: { x: sx, y: sweepY, opacity: 0.95 }, easing: 'step' });
        }
      }
      if (sweepEnd > sweepKfs[sweepKfs.length - 1]!.time + 0.01) {
        sweepKfs.push({ time: round(sweepEnd, 3), properties: { x: round(gx0 + (7 / 8) * gw), y: sweepY, opacity: 0.95 }, easing: 'step' });
      }
      element(out, slots, tag, 'oled-sweep', 'line', null, {
        from: [0, round(-(dispH - 28) * 0.5)], to: [0, round((dispH - 28) * 0.5)],
        strokeColor: '#f8fafc', strokeWidth: 1.6, opacity: 0, motionBlur: false,
      }, `${prefix}-osweep`, {
        keyframes: sweepKfs,
        loop: false, timeOffset: 0,
      });
    } else {
      const bPad = 12;
      const step = (dispW - bPad * 2) / bars;
      const bw = Math.max(3, round(step * 0.58));
      const oledBottom = round(ctrlY + dispH * 0.5 - 7);
      for (let bi = 0; bi < bars; bi++) {
        const bx = round(dispCx - dispW * 0.5 + bPad + step * (bi + 0.5));
        const baseH = Math.max(8, Math.round((dispH - 28) * (0.35 + 0.55 * Math.abs(Math.sin(bi * 0.72 + 0.4)))));
        const kfs = [
          { time: 0, properties: { opacity: 0, scaleY: 0.4 } },
          { time: round(at + 0.12, 3), properties: { opacity: 1, scaleY: 1 }, easing: 'easeOutCubic' },
          { time: round(at + dur * 0.34, 3), properties: { opacity: 1, scaleY: round(0.45 + 0.55 * ((bi % 3) / 2), 2) }, easing: 'easeInOutSine' },
          { time: round(at + dur * 0.66, 3), properties: { opacity: 1, scaleY: 1.15 }, easing: 'easeInOutSine' },
          { time: round(Math.max(at + dur, 3.8), 3), properties: { opacity: 1, scaleY: round(0.55 + 0.45 * (((bi + 1) % 3) / 2), 2) }, easing: 'easeInOutSine' },
        ];
        element(out, slots, tag, `bar-${bi}`, 'rectangle', { x: bx, y: round(oledBottom - baseH * 0.5) }, {
          width: bw, height: baseH, cornerRadius: 2, fillColor: dispCol, strokeWidth: 0, opacity: 0,
        }, `${prefix}-ob-${bi}`, { keyframes: kfs, loop: false, timeOffset: 0 });
      }
    }
  }

  // Calibrated rotary knobs with 270 deg tick arcs + rotating kgroup pointer bars
  const jackCols = jackCount > 0 ? Math.ceil(jackCount / 2) : 0;
  const jackStripW = jackCount > 0 ? jackCols * 30 + 26 : 0;
  const knobStartX = dispCfg ? round(dispCx + dispW * 0.5 + 44) : round(chLeft + 68);
  const knobEndX = round(chLeft + w - 58 - jackStripW);
  const knobPts = emitKnobBank(out, slots, tag, prefix, {
    knobCount, knobStartX, knobEndX, ctrlY, accent, at, dur,
  });

  // 3.5mm CV / Gate patchbay jacks
  if (jackCount > 0) {
    const jBayW = jackCols * 30 + 18;
    const jBayH = Math.min(dispH + 8, 78);
    const jBayCx = round(chLeft + w - 26 - jBayW * 0.5);
    element(out, slots, tag, 'jack-bay', 'rectangle', { x: jBayCx, y: ctrlY }, {
      width: jBayW, height: jBayH, cornerRadius: 6, fillColor: '#0f172a', strokeColor: '#475569', strokeWidth: 1.2, opacity: 0,
    }, `${prefix}-jbay`, { keyframes: fadeInKfs(at + 0.08, 0.26, 0.94), loop: false, timeOffset: 0 });
    element(out, slots, tag, 'jack-lbl', 'text', { x: jBayCx, y: round(ctrlY - jBayH * 0.5 + 7) }, {
      content: 'CV / GATE', fontSize: 11, fontWeight: 'bold', letterSpacing: 1, color: '#94a3b8', fontFamily, justification: 'center', opacity: 0,
    }, `${prefix}-jlbl`, { keyframes: fadeInKfs(at + 0.08, 0.26, 0.9), loop: false, timeOffset: 0 });
    for (let ji = 0; ji < jackCount; ji++) {
      const jr = Math.floor(ji / jackCols);
      const jc = ji % jackCols;
      const jx = round(jBayCx - ((jackCols - 1) * 30) * 0.5 + jc * 30);
      const jy = round(ctrlY + 7 + (jr === 0 ? -12 : 13));
      element(out, slots, tag, `jack-nut-${ji}`, 'circle', { x: jx, y: jy }, {
        radius: 8, fillColor: '#cbd5e1', strokeColor: '#475569', strokeWidth: 1.5, opacity: 0,
      }, `${prefix}-jn-${ji}`, { keyframes: fadeInKfs(at + 0.1 + ji * 0.02, 0.24, 1), loop: false, timeOffset: 0 });
      element(out, slots, tag, `jack-hole-${ji}`, 'circle', { x: jx, y: jy }, {
        radius: 4.2, fillColor: '#020617', strokeColor: '#64748b', strokeWidth: 1, opacity: 0,
      }, `${prefix}-jh-${ji}`, { keyframes: fadeInKfs(at + 0.1 + ji * 0.02, 0.24, 1), loop: false, timeOffset: 0 });
    }
  }

  // Pad grid with backlit silicone fills, 6px LED bars, and stepped playhead
  let padCenters: Pt[] = [];
  if (padsCfg && padRows > 0 && padCols > 0) {
    const customPalette = Array.isArray(padsCfg.colors) && padsCfg.colors.length
      ? padsCfg.colors.map(String)
      : null;
    const customLabels = Array.isArray(padsCfg.labels) ? padsCfg.labels.map(String) : null;
    const pTop = round(chTop + chH * (padRows >= 3 ? 0.44 : 0.54));
    const pBot = round(chTop + chH - 18);
    const availW = w - 72;
    const availH = Math.max(48, pBot - pTop);
    const gridLeft = round(chLeft + 36);
    padCenters = emitPadMatrix(out, slots, tag, prefix, {
      gridLeft, pTop, availW, availH, padRows, padCols, accent, fontFamily, at, dur, customPalette, customLabels,
    });
  }

  // Elbow L-bracket callout tags with paired box+text entrance (zero 0.3s-0.9s ghost boxes)
  rawCallouts.forEach((rawC, ci) => {
    if (!rawC || typeof rawC !== 'object') return;
    const c = rawC as Record<string, unknown>;
    const tgtType = String(c.target ?? 'knob');
    const tidx = Math.max(0, Math.round(num(c.index, ci)));
    let targetPt: Pt = knobPts[Math.min(knobPts.length - 1, tidx)] ?? { x: cx, y: ctrlY };
    if (tgtType === 'display') targetPt = { x: dispCx, y: ctrlY };
    else if (tgtType === 'pads' && padCenters.length) targetPt = padCenters[Math.min(padCenters.length - 1, tidx)]!;

    const isBottom = c.side === 'bottom';
    const tagCol = String(c.color ?? accent);
    const labelStr = String(c.label ?? `FEATURE ${ci + 1}`);
    const slotW = w / Math.max(1, rawCallouts.length);
    const tagCx = round(chLeft + slotW * (ci + 0.5));
    const tagCy = isBottom ? Math.min(682, round(chTop + chH + 46)) : Math.max(38, round(chTop - 36));
    const boxW = Math.min(slotW - 10, Math.max(128, labelStr.length * 10.5 + 40));
    const tCall = round(at + 0.12 + ci * 0.06, 3);
    const startEdgeY = round(tagCy + (isBottom ? -17 : 17));
    const elbowY = round(tagCy + (isBottom ? -26 : 26));
    const leaderD = `M ${tagCx} ${startEdgeY} L ${tagCx} ${elbowY} L ${targetPt.x} ${elbowY} L ${targetPt.x} ${targetPt.y}`;

    element(out, slots, tag, `call-line-${ci}`, 'path', null, {
      pathData: leaderD, strokeColor: tagCol, strokeWidth: 1.6, strokeJoin: 'round', strokeCap: 'round', fillColor: null,
    }, `${prefix}-cl-${ci}`, {
      keyframes: [
        { time: 0, properties: { trimEnd: 0 } },
        { time: tCall, properties: { trimEnd: 0 } },
        { time: round(tCall + 0.3, 3), properties: { trimEnd: 1 }, easing: 'easeOutCubic' },
      ],
      loop: false, timeOffset: 0,
    });
    element(out, slots, tag, `call-ring-${ci}`, 'circle', targetPt, {
      radius: 8, fillColor: null, strokeColor: tagCol, strokeWidth: 1.5, opacity: 0,
    }, `${prefix}-cring-${ci}`, { keyframes: livingPulseKfs(tCall + 0.2, Math.max(at + dur, 3.8), 0.45, 0.9, 0.9, 1.25), loop: false, timeOffset: 0 });
    element(out, slots, tag, `call-dot-${ci}`, 'circle', targetPt, {
      radius: 4, fillColor: tagCol, strokeWidth: 0, opacity: 0,
    }, `${prefix}-cd-${ci}`, { keyframes: fadeInKfs(tCall + 0.2, 0.2, 1), loop: false, timeOffset: 0 });
    const boxKfs = fadeInKfs(tCall, 0.24, 0.96);
    const txtKfs = fadeInKfs(tCall, 0.24, 1);
    element(out, slots, tag, `call-box-${ci}`, 'rectangle', { x: tagCx, y: tagCy }, {
      width: boxW, height: 34, cornerRadius: 8, fillColor: '#0f172a', strokeColor: tagCol, strokeWidth: 1.5, opacity: 0, ...ELEVATION_SHADOW,
    }, `${prefix}-cb-${ci}`, { keyframes: boxKfs, loop: false, timeOffset: 0 });
    element(out, slots, tag, `call-txt-${ci}`, 'text', { x: tagCx, y: tagCy }, {
      content: labelStr, fontSize: 13, fontWeight: 'bold', letterSpacing: 1.5, color: '#f8fafc', fontFamily, justification: 'center', opacity: 0,
    }, `${prefix}-ct-${ci}`, { keyframes: txtKfs, loop: false, timeOffset: 0 });
  });
}

function wrapLines(text: string, maxChars: number): string {
  const words = text.trim().split(/\s+/);
  const lines: string[] = [];
  let cur = '';
  for (const w of words) {
    if (!cur) { cur = w; continue; }
    if (cur.length + 1 + w.length <= maxChars) { cur += ` ${w}`; }
    else { lines.push(cur); cur = w; }
  }
  if (cur) lines.push(cur);
  return lines.join('\n');
}

function wrapLinesBalanced(text: string, maxChars: number): string {
  const trimmed = text.trim();
  const base = wrapLines(trimmed, maxChars);
  const targetLines = base.split('\n').length;
  if (targetLines <= 1) return base;
  for (let c = Math.max(12, Math.floor(trimmed.length / targetLines)); c < maxChars; c++) {
    const candidate = wrapLines(trimmed, c);
    if (candidate.split('\n').length <= targetLines) return candidate;
  }
  return base;
}

function inferStepIcon(title: string, idx: number): string {
  const t = title.toLowerCase();
  if (/(commit|hash|lock|key|encrypt|seal|sign|secret)/.test(t)) return 'lock';
  if (/(circuit|prove|gear|engine|compute|build|process|compile|train)/.test(t)) return 'gear';
  if (/(verify|check|shield|proof|audit|trust|valid|attest|secure)/.test(t)) return 'shield_check';
  if (/(sync|flow|loop|stream|deploy|route)/.test(t)) return 'sync';
  if (/(data|block|ledger|pack|store|ingest)/.test(t)) return 'cube';
  return ['lock', 'gear', 'shield_check', 'bolt'][idx % 4]!;
}

function buildGearPathData(teeth: number, outerR: number, rootR: number, rotDeg = 0): string {
  const pts: string[] = [];
  const step = (Math.PI * 2) / teeth;
  const off = (rotDeg * Math.PI) / 180;
  for (let i = 0; i < teeth; i++) {
    const a0 = off + i * step;
    const angles = [a0, a0 + step * 0.18, a0 + step * 0.28, a0 + step * 0.56, a0 + step * 0.66, a0 + step * 0.88];
    const radii = [rootR, rootR, outerR, outerR, rootR, rootR];
    angles.forEach((a, j) => {
      const px = round(Math.cos(a) * radii[j]!, 2);
      const py = round(Math.sin(a) * radii[j]!, 2);
      pts.push(`${i === 0 && j === 0 ? 'M' : 'L'} ${px} ${py}`);
    });
  }
  pts.push('Z');
  return pts.join(' ');
}

function iconPathAt(kind: string, cx: number, cy: number, r: number): { mainD: string; subD?: string; subType?: 'check' } {
  const s = r / 48;
  const px = (dx: number) => round(cx + dx * s, 2);
  const py = (dy: number) => round(cy + dy * s, 2);
  const k = kind.toLowerCase().trim();
  switch (k) {
    case 'cloud':
    case 'upload':
      return {
        mainD: `M ${px(-34)} ${py(18)} C ${px(-46)} ${py(18)} ${px(-52)} ${py(4)} ${px(-42)} ${py(-6)} C ${px(-44)} ${py(-22)} ${px(-28)} ${py(-34)} ${px(-12)} ${py(-26)} C ${px(-4)} ${py(-42)} ${px(22)} ${py(-38)} ${px(26)} ${py(-18)} C ${px(42)} ${py(-16)} ${px(48)} ${py(-2)} ${px(42)} ${py(10)} C ${px(38)} ${py(18)} ${px(30)} ${py(18)} ${px(24)} ${py(18)} Z`,
        subD: `M ${px(0)} ${py(12)} L ${px(0)} ${py(-12)} M ${px(-9)} ${py(-3)} L ${px(0)} ${py(-12)} L ${px(9)} ${py(-3)}`,
      };
    case 'shield_check':
    case 'shield':
    case 'verify':
    case 'proof':
    case 'audit':
    case 'security':
    case 'badge':
      return {
        mainD: `M ${px(0)} ${py(-42)} L ${px(34)} ${py(-28)} L ${px(30)} ${py(6)} C ${px(26)} ${py(26)} ${px(12)} ${py(38)} ${px(0)} ${py(44)} C ${px(-12)} ${py(38)} ${px(-26)} ${py(26)} ${px(-30)} ${py(6)} L ${px(-34)} ${py(-28)} Z`,
        subD: `M ${px(-15)} ${py(2)} L ${px(-4)} ${py(14)} L ${px(17)} ${py(-11)}`,
        subType: 'check',
      };
    case 'check':
      return { mainD: `M ${px(-24)} ${py(2)} L ${px(-6)} ${py(20)} L ${px(26)} ${py(-16)}` };
    case 'lock':
    case 'hash':
    case 'key':
    case 'commit':
    case 'encrypt':
    case 'crypto':
    case 'vault':
      return {
        mainD: `M ${px(-26)} ${py(-4)} L ${px(26)} ${py(-4)} L ${px(26)} ${py(32)} L ${px(-26)} ${py(32)} Z`,
        subD: `M ${px(-14)} ${py(-4)} L ${px(-14)} ${py(-18)} C ${px(-14)} ${py(-34)} ${px(14)} ${py(-34)} ${px(14)} ${py(-18)} L ${px(14)} ${py(-4)}`,
      };
    case 'gear':
    case 'cog':
    case 'mechanism':
    case 'engine':
    case 'process':
    case 'circuit':
    case 'cpu':
    case 'chip': {
      const pts: string[] = [];
      const teeth = 8;
      const step = (Math.PI * 2) / teeth;
      for (let ti = 0; ti < teeth; ti++) {
        const a0 = ti * step;
        const angles = [a0, a0 + step * 0.18, a0 + step * 0.28, a0 + step * 0.56, a0 + step * 0.66, a0 + step * 0.88];
        const radii = [27, 27, 38, 38, 27, 27];
        angles.forEach((a, j) => {
          pts.push(`${ti === 0 && j === 0 ? 'M' : 'L'} ${px(Math.cos(a) * radii[j]!)} ${py(Math.sin(a) * radii[j]!)}`);
        });
      }
      pts.push('Z');
      const hubPts: string[] = [];
      for (let hi = 0; hi < 8; hi++) {
        const ha = (hi * Math.PI * 2) / 8;
        hubPts.push(`${hi === 0 ? 'M' : 'L'} ${px(Math.cos(ha) * 13)} ${py(Math.sin(ha) * 13)}`);
      }
      hubPts.push('Z');
      return { mainD: pts.join(' '), subD: hubPts.join(' ') };
    }
    case 'sync':
    case 'loop':
    case 'cycle':
    case 'spinner':
    case 'refresh':
    case 'transfer':
      return {
        mainD: `M ${px(-26)} ${py(-6)} C ${px(-22)} ${py(-30)} ${px(14)} ${py(-34)} ${px(26)} ${py(-12)} M ${px(15)} ${py(-14)} L ${px(26)} ${py(-12)} L ${px(28)} ${py(-23)}`,
        subD: `M ${px(26)} ${py(6)} C ${px(22)} ${py(30)} ${px(-14)} ${py(34)} ${px(-26)} ${py(12)} M ${px(-15)} ${py(14)} L ${px(-26)} ${py(12)} L ${px(-28)} ${py(23)}`,
      };
    case 'document':
    case 'file':
    case 'receipt':
    case 'ledger':
    case 'block':
    case 'cube':
    case 'data':
      return {
        mainD: `M ${px(0)} ${py(-34)} L ${px(30)} ${py(-17)} L ${px(30)} ${py(17)} L ${px(0)} ${py(34)} L ${px(-30)} ${py(17)} L ${px(-30)} ${py(-17)} Z`,
        subD: `M ${px(-30)} ${py(-17)} L ${px(0)} ${py(0)} L ${px(30)} ${py(-17)} M ${px(0)} ${py(0)} L ${px(0)} ${py(34)}`,
      };
    case 'bell':
      return {
        mainD: `M ${px(-28)} ${py(18)} L ${px(28)} ${py(18)} L ${px(20)} ${py(4)} L ${px(20)} ${py(-10)} C ${px(20)} ${py(-26)} ${px(-20)} ${py(-26)} ${px(-20)} ${py(-10)} L ${px(-20)} ${py(4)} Z`,
        subD: `M ${px(-7)} ${py(22)} C ${px(-7)} ${py(30)} ${px(7)} ${py(30)} ${px(7)} ${py(22)}`,
      };
    case 'heart':
      return {
        mainD: `M ${px(0)} ${py(32)} C ${px(-10)} ${py(24)} ${px(-38)} ${py(6)} ${px(-38)} ${py(-14)} C ${px(-38)} ${py(-28)} ${px(-24)} ${py(-36)} ${px(-12)} ${py(-32)} C ${px(-4)} ${py(-29)} ${px(0)} ${py(-22)} ${px(0)} ${py(-18)} C ${px(0)} ${py(-22)} ${px(4)} ${py(-29)} ${px(12)} ${py(-32)} C ${px(24)} ${py(-36)} ${px(38)} ${py(-28)} ${px(38)} ${py(-14)} C ${px(38)} ${py(6)} ${px(10)} ${py(24)} ${px(0)} ${py(32)} Z`,
      };
    case 'bolt':
    case 'code':
    case 'terminal':
    case 'spark':
    case 'compute':
    case 'fast':
      return { mainD: `M ${px(6)} ${py(-36)} L ${px(-22)} ${py(4)} L ${px(-2)} ${py(4)} L ${px(-8)} ${py(36)} L ${px(22)} ${py(-4)} L ${px(2)} ${py(-4)} Z` };
    case 'play':
      return { mainD: `M ${px(-16)} ${py(-26)} L ${px(26)} ${py(0)} L ${px(-16)} ${py(26)} Z` };
    case 'star': {
      const pts: string[] = [];
      for (let i = 0; i < 10; i++) {
        const rr = i % 2 === 0 ? 36 : 16;
        const a = -Math.PI / 2 + (i * Math.PI) / 5;
        pts.push(`${i === 0 ? 'M' : 'L'} ${px(Math.cos(a) * rr)} ${py(Math.sin(a) * rr)}`);
      }
      pts.push('Z');
      return { mainD: pts.join(' ') };
    }
    default:
      return {
        mainD: `M ${px(0)} ${py(-30)} L ${px(30)} ${py(0)} L ${px(0)} ${py(30)} L ${px(-30)} ${py(0)} Z`,
        subD: `M ${px(0)} ${py(-12)} L ${px(12)} ${py(0)} L ${px(0)} ${py(12)} L ${px(-12)} ${py(0)} Z`,
      };
  }
}

function extractStepBullets(s: Record<string, unknown>): string[] {
  const rawList = s.bullets ?? s.items ?? s.rows ?? s.points;
  if (Array.isArray(rawList)) return rawList.map(String);
  if (typeof s.detail === 'string') {
    return s.detail.split('\n').map((x) => x.trim()).filter(Boolean);
  }
  return [];
}

function expandStepCards(
  out: Op[], slots: { n: number }, op: Op, index: number, tag: string, props: Record<string, unknown>,
  isDarkCanvas = false, hasSetBackground = false, canvasW = 1280, canvasH = 720,
): void {
  const portrait = canvasH > canvasW;
  const safeTop = portrait ? 120 : 64;
  const safeBottomMargin = portrait ? 280 : 60;
  const safeH = Math.max(240, canvasH - safeTop - safeBottomMargin);
  const defaultW = portrait ? Math.max(360, canvasW - 160) : 1160;
  const defaultH = portrait ? Math.max(240, round(safeH * 0.84)) : 596;
  const defaultX = portrait ? 80 : 60;
  const defaultY = portrait ? round(safeTop + (safeH - defaultH) * 0.35) : 64;
  const pos = point(op.position, { x: defaultX, y: defaultY });
  const w = Math.max(360, num(op.width, defaultW));
  const h = Math.max(240, num(op.height, defaultH));
  const prefix = String(op.name ?? `steps${index}`);
  const p = (op.params && typeof op.params === 'object' ? op.params : props) as Record<string, unknown>;

  const rawLayout = String(op.layout ?? p.layout ?? 'steps');
  const rawTheme = String(op.theme ?? p.theme ?? 'auto');
  const resolvedTheme: 'light_ivory' | 'dark_slate' =
    rawTheme === 'light_ivory'
      ? 'light_ivory'
      : rawTheme === 'dark_slate'
        ? 'dark_slate'
        : (hasSetBackground && isDarkCanvas ? 'dark_slate' : 'light_ivory');
  const isCompareFamily = rawLayout === 'compare' || rawLayout === 'editorial_table' || rawLayout === 'two_column';
  const cmpMode: 'editorial_table' | 'two_column' =
    rawLayout === 'two_column'
      ? 'two_column'
      : rawLayout === 'editorial_table'
        ? 'editorial_table'
        : (p._fromCompareSlide ? 'editorial_table' : 'two_column');
  const layout = isCompareFamily ? 'compare' : rawLayout;
  const isLightSlide = isCompareFamily && (cmpMode === 'editorial_table' ? resolvedTheme === 'light_ivory' : rawTheme === 'light_ivory');

  const accent = String(p.accent ?? (isLightSlide ? '#0f766e' : '#38bdf8'));
  const secondary = String(p.secondary ?? (isLightSlide ? '#047857' : '#34d399'));
  const beforeCol = String(p.beforeColor ?? (isLightSlide ? '#b91c1c' : '#f87171'));
  const cardBg = String(p.cardBg ?? (isLightSlide ? '#faf7f2' : '#111827'));
  const surfaceAlt = isLightSlide ? '#f3efe6' : 'rgba(30,41,59,0.62)';
  const inkPrimary = String(p.textColor ?? (isLightSlide ? '#18181b' : '#f8fafc'));
  const inkMuted = String(p.mutedColor ?? (isLightSlide ? '#52525b' : '#cbd5e1'));
  const hairlineCol = String(p.borderColor ?? (isLightSlide ? '#d6d3d1' : 'rgba(148,163,184,0.22)'));
  const fontFamily = String(p.fontFamily ?? 'Inter, sans-serif');
  const at = Math.max(0, num(p.at, 0.08));
  const dur = Math.max(1.0, num(op.duration ?? p.duration, 3.8));

  const explicitRows = Array.isArray(p.rows) ? (p.rows as Array<Record<string, unknown>>) : null;
  const explicitlyEmptySteps = Array.isArray(p.steps) && p.steps.length === 0;
  if (explicitlyEmptySteps && (!explicitRows || explicitRows.length === 0)) {
    throw new BatchMacroError(`${tag}: step_cards requires at least 1 step in params.steps (up to 8).`);
  }
  const pairSteps = (p.before !== undefined || p.after !== undefined)
    ? [p.before, p.after].filter((v) => v !== undefined)
    : (p.left !== undefined || p.right !== undefined)
      ? [p.left, p.right].filter((v) => v !== undefined)
      : (p.top !== undefined || p.bottom !== undefined)
        ? [p.top, p.bottom].filter((v) => v !== undefined)
        : null;
  const rawStepsInput = Array.isArray(p.steps) ? p.steps
    : Array.isArray(p.columns) ? p.columns
      : Array.isArray(p.pills) ? p.pills
        : Array.isArray(p.features) ? p.features
          : Array.isArray(p.items) ? p.items
            : Array.isArray(p.tags) ? p.tags
              : Array.isArray(p.cards) ? p.cards
                : Array.isArray(p.bullets) ? p.bullets
                  : pairSteps
                    ? pairSteps
                    : ((typeof p.title === 'string' && p.title) || (typeof p.badge === 'string' && p.badge)
                      ? [{ title: String(p.title ?? p.badge), ...(typeof p.subtitle === 'string' ? { subtitle: p.subtitle } : {}) }]
                      : []);
  const rawSteps = rawStepsInput.map((t) => (t && typeof t === 'object' ? t : { title: String(t) }));
  if (rawSteps.length === 0 && (!explicitRows || explicitRows.length === 0)) {
    throw new BatchMacroError(`${tag}: step_cards requires at least 1 step in params.steps (up to 8).`);
  }
  if (rawSteps.length > 8) {
    throw new BatchMacroError(`${tag}: step_cards supports at most 8 steps (got ${rawSteps.length}).`);
  }
  rawSteps.forEach((s, si) => {
    const obj = s && typeof s === 'object' ? (s as Record<string, unknown>) : null;
    if (obj && Array.isArray(obj.bullets) && obj.bullets.length > 8) {
      throw new BatchMacroError(`${tag}: step_cards steps[${si}].bullets supports at most 8 items.`);
    }
  });

  const particlesCfg = p.particles && typeof p.particles === 'object' ? (p.particles as Record<string, unknown>) : null;
  const partCount = particlesCfg ? Math.max(0, Math.round(num(particlesCfg.count, 16))) : 0;
  if (partCount > 40) {
    throw new BatchMacroError(`${tag}: step_cards particles.count (${partCount}) exceeds limit of 40.`);
  }

  let bodyTop = pos.y;
  const cx = round(pos.x + w * 0.5);
  if (typeof p.badge === 'string' && p.badge) {
    const bw = Math.min(340, Math.max(150, p.badge.length * 11 + 42));
    const bx = layout === 'spotlight' ? cx : round(pos.x + w - bw * 0.5);
    const by = round(pos.y + 18);
    const bKfs = [
      { time: 0, properties: { opacity: 0, scale: 0.7 } },
      { time: round(Math.min(0.05, at), 3), properties: { opacity: 0, scale: 0.7 } },
      { time: round(Math.min(0.24, at + 0.18), 3), properties: { opacity: 1, scale: 1 }, easing: 'easeOutBack' },
    ];
    element(out, slots, tag, 'badge-bg', 'rectangle', { x: bx, y: by }, {
      width: bw, height: 34, cornerRadius: 17, fillColor: accent, strokeWidth: 0, opacity: 0,
    }, `${prefix}-bdg`, { keyframes: bKfs, loop: false, timeOffset: 0 });
    element(out, slots, tag, 'badge-txt', 'text', { x: bx, y: by }, {
      content: p.badge, fontSize: 13, fontWeight: 'bold', letterSpacing: 1.5, color: isLightSlide ? '#faf7f2' : '#0b1120', fontFamily, justification: 'center', opacity: 0,
    }, `${prefix}-bdgt`, { keyframes: bKfs, loop: false, timeOffset: 0 });
    if (layout === 'spotlight') bodyTop += 52;
  }

  if (typeof p.title === 'string' && p.title) {
    const tx = layout === 'spotlight' ? cx : pos.x;
    const isSpot = layout === 'spotlight';
    const maxSpotW = Math.max(200, w - 48);
    const baseSpotSize = p.title.length > 26 ? 38 : 44;
    const spotFontSize = isSpot
      ? Math.max(24, Math.min(baseSpotSize, Math.floor(maxSpotW / Math.max(1, p.title.length * 0.56))))
      : baseSpotSize;
    if (isSpot && (p.imageUrl || p.media || p.videoUrl || p.backdropImage || p.overMedia === true || p.scrim === true) && p.scrim !== false) {
      element(out, slots, tag, 'spot-scrim', 'rectangle', { x: cx, y: round(pos.y + Math.min(h, 190) * 0.5) }, {
        width: w, height: Math.min(h, 210), cornerRadius: 16,
        fillColor: 'linear(180deg, rgba(10,14,24,0.72), rgba(10,14,24,0))', strokeWidth: 0, opacity: 0,
      }, `${prefix}-scrim`, { keyframes: fadeInKfs(at, 0.24, 1), loop: false, timeOffset: 0 });
    }
    if (isSpot) {
      const wipeW = Math.min(w - 80, Math.max(260, p.title.length * spotFontSize * 0.56));
      element(out, slots, tag, 'title-wipe', 'line', null, {
        from: [round(cx - wipeW * 0.5), round(bodyTop + 26)],
        to: [round(cx + wipeW * 0.5), round(bodyTop + 26)],
        strokeColor: accent, strokeWidth: 6, strokeCap: 'round', opacity: 0,
      }, `${prefix}-twipe`, {
        keyframes: [
          { time: 0, properties: { trimEnd: 0, opacity: 0 } },
          { time: round(at + 0.14, 3), properties: { trimEnd: 0, opacity: 0.72 } },
          { time: round(at + 0.56, 3), properties: { trimEnd: 1, opacity: 0.72 }, easing: 'easeOutCubic' },
        ],
        loop: false, timeOffset: 0,
      });
    }
    const titleSize = layout === 'compare' ? (p.title.length > 34 ? 36 : 42) : (isSpot ? spotFontSize : 30);
    element(out, slots, tag, 'title', 'text', { x: tx, y: round(bodyTop) }, {
      content: p.title, fontSize: titleSize, fontWeight: '800', color: isCompareFamily ? inkPrimary : '#f8fafc', fontFamily,
      anchor: isSpot ? 'center' : 'top-left',
      justification: isSpot ? 'center' : 'left',
      ...(isSpot && p.wordWrap !== true ? { maxWidth: maxSpotW, wordWrap: false } : {}),
      opacity: 0,
    }, `${prefix}-ttl`, { keyframes: fadeInKfs(at, 0.28, 1), loop: false, timeOffset: 0 });
    bodyTop += layout === 'compare' ? titleSize + 10 : (isSpot ? 48 : 38);
    if (layout === 'compare') {
      element(out, slots, tag, 'title-rule', 'line', null, {
        from: [pos.x, round(bodyTop)], to: [round(pos.x + w), round(bodyTop)],
        strokeColor: isLightSlide ? hairlineCol : `linear(90deg, ${accent}, ${secondary})`, strokeWidth: isLightSlide ? 1.5 : 2.5, opacity: 0.9,
      }, `${prefix}-trule`, {
        keyframes: [
          { time: 0, properties: { trimEnd: 0, opacity: 0 } },
          { time: round(at + 0.06, 3), properties: { trimEnd: 0, opacity: 0.9 } },
          { time: round(at + 0.44, 3), properties: { trimEnd: 1, opacity: 0.9 }, easing: 'easeOutCubic' },
        ],
        loop: false, timeOffset: 0,
      });
      bodyTop += 12;
    }
  }
  if (typeof p.subtitle === 'string' && p.subtitle) {
    const sx = layout === 'spotlight' ? cx : pos.x;
    element(out, slots, tag, 'subtitle', 'text', { x: sx, y: round(bodyTop) }, {
      content: p.subtitle, fontSize: isCompareFamily ? 18 : 15, color: isCompareFamily ? inkMuted : '#94a3b8', fontFamily,
      anchor: layout === 'spotlight' ? 'center' : 'top-left',
      justification: layout === 'spotlight' ? 'center' : 'left', opacity: 0,
    }, `${prefix}-sub`, { keyframes: fadeInKfs(at + 0.04, 0.28, 1), loop: false, timeOffset: 0 });
    bodyTop += 34;
  }

  const calloutText = typeof p.callout === 'string' && p.callout
    ? p.callout
    : (typeof p.cta === 'string' && p.cta ? p.cta : null);
  const calloutReserve = calloutText ? (layout === 'compare' ? 84 : 64) : 8;
  const contentTop = round(bodyTop + 10);
  const contentH = Math.max(180, round(pos.y + h - contentTop - calloutReserve));
  const n = rawSteps.length;

  if (layout === 'spotlight') {
    const heroW = portrait ? Math.min(w, Math.max(w - 20, Math.round(canvasW * 0.84))) : Math.min(w - 40, 860);
    const heroH = Math.max(160, contentH - 20);
    const heroCy = round(contentTop + heroH * 0.5);
    const heroTop = round(heroCy - heroH * 0.5);
    const tCardEnd = round(at + 0.28, 3);
    const enterKfs = [
      { time: 0, properties: { y: round(heroCy + 18), opacity: 0, scale: 0.97 } },
      ...(at > 0.02 ? [{ time: round(Math.min(at, 0.06), 3), properties: { y: round(heroCy + 18), opacity: 0.25, scale: 0.97 } }] : []),
      { time: tCardEnd, properties: { y: heroCy, opacity: 1, scale: 1 }, easing: 'easeOutCubic' },
    ];
    element(out, slots, tag, 'hero-shad', 'rectangle', { x: cx + 10, y: heroCy + 10 }, {
      width: heroW, height: heroH, cornerRadius: 20, fillColor: 'rgba(2,6,23,0.72)', strokeColor: accent, strokeWidth: 1, opacity: 0,
    }, `${prefix}-hshad`, {
      keyframes: [
        { time: 0, properties: { y: round(heroCy + 28), opacity: 0, scale: 0.97 } },
        ...(at > 0.02 ? [{ time: round(Math.min(at, 0.06), 3), properties: { y: round(heroCy + 28), opacity: 0.2, scale: 0.97 } }] : []),
        { time: tCardEnd, properties: { y: heroCy + 10, opacity: 0.88, scale: 1 }, easing: 'easeOutCubic' },
      ],
      loop: false, timeOffset: 0,
    });
    element(out, slots, tag, 'hero-card', 'rectangle', { x: cx, y: heroCy }, {
      width: heroW, height: heroH, cornerRadius: 20, fillColor: depthCardFill(cardBg), strokeColor: accent, strokeWidth: 2, opacity: 0, ...ELEVATION_SHADOW,
    }, `${prefix}-hero`, { keyframes: enterKfs, loop: false, timeOffset: 0 });
    element(out, slots, tag, 'hero-bar', 'rectangle', { x: cx, y: round(heroTop + 10) }, {
      width: round(heroW - 48), height: 4, cornerRadius: 2,
      fillColor: `linear(90deg, ${accent}, ${secondary})`, strokeWidth: 0, opacity: 0,
    }, `${prefix}-hbar`, { keyframes: fadeInKfs(at + 0.08, 0.24, 0.92), loop: false, timeOffset: 0 });

    const bx = round(cx + heroW * 0.5 - 38);
    const by = round(heroTop + 36);
    const bPts: string[] = [];
    for (let i = 0; i < 16; i++) {
      const r = i % 2 === 0 ? 18 : 8;
      const a = (i / 16) * Math.PI * 2;
      bPts.push(`${i === 0 ? 'M' : 'L'} ${round(Math.cos(a) * r)} ${round(Math.sin(a) * r)}`);
    }
    bPts.push('Z');
    element(out, slots, tag, 'burst', 'path', { x: bx, y: by }, {
      pathData: bPts.join(' '), fillColor: secondary, strokeColor: '#f8fafc', strokeWidth: 1, opacity: 0,
    }, `${prefix}-burst`, {
      keyframes: [
        { time: 0, properties: { opacity: 0, scale: 0.6, rotation: 0 } },
        { time: round(at + 0.35, 3), properties: { opacity: 0.95, scale: 1, rotation: 24 }, easing: 'easeOutBack' },
        { time: round(at + dur, 3), properties: { opacity: 0.95, scale: 1, rotation: 180 }, easing: 'linear' },
      ],
      loop: false, timeOffset: 0,
    });

    const hasMediaPreview = heroH >= 230;
    if (hasMediaPreview) {
      const mediaW = Math.min(round(heroW - 96), portrait ? 760 : 540);
      const mediaH = portrait
        ? Math.min(340, Math.max(140, round(heroH * 0.42)))
        : Math.min(130, Math.max(88, round(heroH * 0.42)));
      const mediaCy = round(heroTop + 26 + mediaH * 0.5);
      element(out, slots, tag, 'media-box', 'rectangle', { x: cx, y: mediaCy }, {
        width: mediaW, height: mediaH, cornerRadius: 12,
        fillColor: 'rgba(15,23,42,0.85)', strokeColor: 'rgba(148,163,184,0.28)', strokeWidth: 1.2, opacity: 0,
      }, `${prefix}-mbox`, { keyframes: fadeInKfs(at + 0.22, 0.34, 1), loop: false, timeOffset: 0 });
      const dotCols = ['#fb7185', '#fbbf24', '#34d399'];
      dotCols.forEach((dc, di) => {
        element(out, slots, tag, `mdot-${di}`, 'circle', { x: round(cx - mediaW * 0.5 + 18 + di * 14), y: round(mediaCy - mediaH * 0.5 + 14) }, {
          radius: 4, fillColor: dc, strokeWidth: 0, opacity: 0,
        }, `${prefix}-mdot-${di}`, { keyframes: fadeInKfs(at + 0.24 + di * 0.04, 0.22, 0.9), loop: false, timeOffset: 0 });
      });
      const barCount = 9;
      const barMaxH = Math.max(30, mediaH - 42);
      for (let bi = 0; bi < barCount; bi++) {
        const bx = round(cx - (barCount - 1) * 14 + bi * 28);
        const bh = Math.max(16, round(barMaxH * (0.38 + 0.55 * Math.abs(Math.sin((bi + 1) * 0.85)))));
        const by = round(mediaCy + 8);
        const tBar = round(at + 0.3 + bi * 0.04, 3);
        element(out, slots, tag, `mbar-${bi}`, 'rectangle', { x: bx, y: by }, {
          width: 12, height: bh, cornerRadius: 6,
          fillColor: bi % 2 === 0 ? accent : secondary, strokeWidth: 0, opacity: 0,
        }, `${prefix}-mbar-${bi}`, {
          keyframes: [
            { time: 0, properties: { opacity: 0, scaleY: 0.25 } },
            { time: tBar, properties: { opacity: 0.9, scaleY: 1 }, easing: 'easeOutCubic' },
            { time: round(Math.min(at + dur, tBar + 1.1), 3), properties: { opacity: 0.95, scaleY: bi % 2 === 0 ? 0.65 : 1.15 }, easing: 'easeInOutSine' },
            { time: round(at + dur, 3), properties: { opacity: 0.95, scaleY: 1 }, easing: 'easeInOutSine' },
          ],
          loop: false, timeOffset: 0,
        });
      }
    }

    const chipGap = 14;
    const chipMaxWidth = round(heroW - 52);
    const chipW = Math.min(260, Math.max(120, round((chipMaxWidth - chipGap * (n - 1)) / n)));
    const rowW = chipW * n + chipGap * (n - 1);
    const rowLeft = round(cx - rowW * 0.5);
    const chipRowY = hasMediaPreview ? round(heroTop + heroH - 54) : round(heroCy);
    const maxTitleLen = Math.max(8, ...rawSteps.map((rs, idx) => String((rs && typeof rs === 'object' ? (rs as Record<string, unknown>).title : rs) ?? `Feature ${idx + 1}`).length));
    const chipFontSize = Math.max(12, Math.min(16, Math.floor((chipW - 22) / (maxTitleLen * 0.62))));
    rawSteps.forEach((rawS, si) => {
      const s = (rawS && typeof rawS === 'object' ? rawS : { title: String(rawS) }) as Record<string, unknown>;
      const sc = String(s.accent ?? (si % 2 === 0 ? accent : secondary));
      const sx = round(rowLeft + chipW * 0.5 + si * (chipW + chipGap));
      const sy = round(chipRowY + (s.subtitle ? -4 : 0));
      const tChip = round(at + 0.18 + si * 0.10, 3);
      const chipKfs = [
        { time: 0, properties: { opacity: 0, scale: 0.88 } },
        { time: tChip, properties: { opacity: 0, scale: 0.88 } },
        { time: round(tChip + 0.28, 3), properties: { opacity: 1, scale: 1 }, easing: 'easeOutBack' },
      ];
      element(out, slots, tag, `chip-${si}`, 'rectangle', { x: sx, y: sy }, {
        width: chipW, height: 52, cornerRadius: 12, fillColor: 'rgba(255,255,255,0.06)', strokeColor: sc, strokeWidth: 1.5, opacity: 0,
      }, `${prefix}-ch-${si}`, { keyframes: chipKfs, loop: false, timeOffset: 0 });
      element(out, slots, tag, `chip-t-${si}`, 'text', { x: sx, y: sy }, {
        content: String(s.title ?? `Feature ${si + 1}`), fontSize: chipFontSize, fontWeight: 'bold', color: '#f8fafc', fontFamily, justification: 'center', maxWidth: round(chipW - 18), opacity: 0,
      }, `${prefix}-cht-${si}`, { keyframes: chipKfs, loop: false, timeOffset: 0 });
    });
  } else if (layout === 'compare' && cmpMode === 'editorial_table') {
    const cmpEnd = Math.max(at + dur, 3.85);
    const col0 = (rawSteps[0] && typeof rawSteps[0] === 'object' ? rawSteps[0] : { title: 'BEFORE' }) as Record<string, unknown>;
    const col1 = (rawSteps[1] && typeof rawSteps[1] === 'object' ? rawSteps[1] : { title: 'AFTER' }) as Record<string, unknown>;
    const beforeHdr = String(p.beforeLabel ?? col0.title ?? 'BEFORE');
    const afterHdr = String(p.afterLabel ?? col1.title ?? 'AFTER');
    const col0Acc = String(col0.accent ?? beforeCol);
    const col1Acc = String(col1.accent ?? secondary);

    const b0 = extractStepBullets(col0);
    const b1 = extractStepBullets(col1);
    const rowLabels = Array.isArray(p.rowLabels) ? p.rowLabels.map(String) : [];
    const tableRows: Array<{ label: string; before: string; after: string }> = explicitRows && explicitRows.length > 0
      ? explicitRows.slice(0, 8).map((r, ri) => ({
          label: String(r.label ?? r.metric ?? rowLabels[ri] ?? `METRIC ${ri + 1}`),
          before: String(r.before ?? r.from ?? '—'),
          after: String(r.after ?? r.to ?? '—'),
        }))
      : Array.from({ length: Math.max(1, Math.max(b0.length, b1.length)) }, (_, ri) => ({
          label: rowLabels[ri] ?? `0${ri + 1} · CRITERIA`,
          before: b0[ri] ?? '—',
          after: b1[ri] ?? '—',
        }));

    const tblCy = round(contentTop + contentH * 0.5);
    const hdrH = portrait ? 64 : 52;
    const bodyAvailH = Math.max(120, contentH - hdrH - 12);
    const rowH = portrait
      ? Math.min(340, round(bodyAvailH / Math.max(1, tableRows.length)))
      : Math.min(82, round(bodyAvailH / Math.max(1, tableRows.length)));
    const tblH = round(hdrH + rowH * tableRows.length + 12);
    const tblTop = round(tblCy - tblH * 0.5);

    const metricW = round(w * 0.24);
    const cellW = round((w - metricW) * 0.5);
    const xMetric = round(pos.x + 24);
    const xBefore = round(pos.x + metricW + 18);
    const xAfter = round(pos.x + metricW + cellW + 18);

    // Table container & header text share exact entrance t=at (zero empty shell)
    const tTblKfs = fadeInKfs(at, 0.26, 0.98);
    element(out, slots, tag, 'tbl-card', 'rectangle', { x: cx, y: tblCy }, {
      width: w, height: tblH, cornerRadius: 14,
      fillColor: isLightSlide ? '#faf7f2' : depthCardFill(cardBg),
      strokeColor: hairlineCol, strokeWidth: 1.5,
      ...(isLightSlide ? { shadowColor: 'rgba(24,24,27,0.08)', shadowBlur: 18, shadowOffset: [0, 6] } : ELEVATION_SHADOW),
      opacity: 0,
    }, `${prefix}-tbl`, { keyframes: tTblKfs, loop: false, timeOffset: 0 });
    element(out, slots, tag, 'tbl-hdr-bg', 'rectangle', { x: cx, y: round(tblTop + hdrH * 0.5) }, {
      width: w - 2, height: hdrH, cornerRadius: 12, fillColor: surfaceAlt, strokeWidth: 0, opacity: 0,
    }, `${prefix}-hdrbg`, { keyframes: tTblKfs, loop: false, timeOffset: 0 });
    element(out, slots, tag, 'tbl-hdr-m', 'text', { x: xMetric, y: round(tblTop + hdrH * 0.5) }, {
      content: String(p.metricHeader ?? 'DIMENSION'), fontSize: 13, fontWeight: '800', letterSpacing: 1.5,
      color: inkMuted, fontFamily, anchor: 'left', justification: 'left', opacity: 0,
    }, `${prefix}-hm`, { keyframes: fadeInKfs(at, 0.26, 1), loop: false, timeOffset: 0 });
    element(out, slots, tag, 'tbl-hdr-b', 'text', { x: xBefore, y: round(tblTop + hdrH * 0.5) }, {
      content: beforeHdr, fontSize: 15, fontWeight: '800', letterSpacing: 1.2,
      color: col0Acc, fontFamily, anchor: 'left', justification: 'left', opacity: 0,
    }, `${prefix}-hb`, { keyframes: fadeInKfs(at, 0.26, 1), loop: false, timeOffset: 0 });
    element(out, slots, tag, 'tbl-hdr-a', 'text', { x: xAfter, y: round(tblTop + hdrH * 0.5) }, {
      content: afterHdr, fontSize: 15, fontWeight: '800', letterSpacing: 1.2,
      color: col1Acc, fontFamily, anchor: 'left', justification: 'left', opacity: 0,
    }, `${prefix}-ha`, { keyframes: fadeInKfs(at, 0.26, 1), loop: false, timeOffset: 0 });

    // Vertical column hairline rules
    [round(pos.x + metricW), round(pos.x + metricW + cellW)].forEach((vx, vi) => {
      element(out, slots, tag, `tbl-v-${vi}`, 'line', null, {
        from: [vx, round(tblTop + 10)], to: [vx, round(tblTop + tblH - 10)],
        strokeColor: hairlineCol, strokeWidth: 1, opacity: 0,
      }, `${prefix}-tv-${vi}`, { keyframes: fadeInKfs(at + 0.04, 0.24, 0.85), loop: false, timeOffset: 0 });
    });

    const rowFontSize = tableRows.length <= 4 ? 22 : 20;
    const sweepStart = round(Math.max(1.75, at + 1.15), 3);
    const sweepStep = Math.max(0.45, (cmpEnd - sweepStart - 0.1) / Math.max(1, tableRows.length));

    tableRows.forEach((row, ri) => {
      const ry = round(tblTop + hdrH + rowH * (ri + 0.5));
      const tRow = round(at + 0.1 + ri * 0.12, 3);
      const rowKfs = fadeInKfs(tRow, 0.24, 1);

      // Alternating row surface + Phase-2 sequential active row highlight
      const tHiA = round(sweepStart + ri * sweepStep, 3);
      const tHiPeak = round(Math.min(cmpEnd - 0.05, tHiA + sweepStep * 0.45), 3);
      const tHiB = round(Math.min(cmpEnd, tHiA + sweepStep), 3);
      if (ri % 2 === 1) {
        element(out, slots, tag, `row-bg-${ri}`, 'rectangle', { x: cx, y: ry }, {
          width: w - 4, height: rowH - 2, cornerRadius: 4, fillColor: surfaceAlt, strokeWidth: 0, opacity: 0,
        }, `${prefix}-rbg-${ri}`, { keyframes: fadeInKfs(tRow, 0.24, 0.55), loop: false, timeOffset: 0 });
      }
      element(out, slots, tag, `row-hl-${ri}`, 'rectangle', { x: cx, y: ry }, {
        width: w - 6, height: rowH - 6, cornerRadius: 8,
        fillColor: rgbaOf(col1Acc, isLightSlide ? 0.09 : 0.14),
        strokeColor: col1Acc, strokeWidth: 1.5, opacity: 0,
      }, `${prefix}-rhl-${ri}`, {
        keyframes: [
          { time: 0, properties: { opacity: 0 } },
          { time: tHiA, properties: { opacity: 0.08 } },
          { time: tHiPeak, properties: { opacity: 0.92 }, easing: 'easeInOutSine' },
          ...(tHiB > tHiPeak + 0.03 ? [{ time: tHiB, properties: { opacity: ri === tableRows.length - 1 ? 0.65 : 0.14 }, easing: 'easeInOutSine' }] : []),
        ],
        loop: false, timeOffset: 0,
      });

      // Paired metricLabel | beforeCell | afterCell entering at exact tRow
      element(out, slots, tag, `row-m-${ri}`, 'text', { x: xMetric, y: ry }, {
        content: row.label, fontSize: 15, fontWeight: '700', letterSpacing: 0.6,
        color: inkMuted, maxWidth: Math.max(90, metricW - 36), fontFamily, anchor: 'left', justification: 'left', opacity: 0,
      }, `${prefix}-rm-${ri}`, { keyframes: rowKfs, loop: false, timeOffset: 0 });

      element(out, slots, tag, `row-b-${ri}`, 'text', { x: xBefore, y: ry }, {
        content: row.before, fontSize: rowFontSize, fontWeight: '500',
        color: isLightSlide ? '#3f3f46' : inkMuted, maxWidth: Math.max(120, cellW - 36), fontFamily, anchor: 'left', justification: 'left', opacity: 0,
      }, `${prefix}-rb-${ri}`, { keyframes: rowKfs, loop: false, timeOffset: 0 });

      element(out, slots, tag, `row-a-${ri}`, 'text', { x: xAfter, y: ry }, {
        content: row.after, fontSize: rowFontSize, fontWeight: '700',
        color: isLightSlide ? inkPrimary : '#f8fafc', maxWidth: Math.max(120, cellW - 36), fontFamily, anchor: 'left', justification: 'left', opacity: 0,
      }, `${prefix}-ra-${ri}`, { keyframes: rowKfs, loop: false, timeOffset: 0 });

      if (ri < tableRows.length - 1) {
        const divY = round(ry + rowH * 0.5);
        element(out, slots, tag, `row-hr-${ri}`, 'line', null, {
          from: [round(pos.x + 14), divY], to: [round(pos.x + w - 14), divY],
          strokeColor: hairlineCol, strokeWidth: 1, opacity: 0,
        }, `${prefix}-rhr-${ri}`, { keyframes: fadeInKfs(tRow, 0.2, 0.85), loop: false, timeOffset: 0 });
      }
    });
  } else if (layout === 'compare') {
    const colGap = portrait ? 28 : 32;
    const cols = Math.min(2, n);
    const colW = portrait ? w : round((w - colGap * (cols - 1)) / cols);
    const colH = portrait ? Math.max(200, round((contentH - colGap * (cols - 1)) / cols)) : contentH;
    const cmpEnd = Math.max(at + dur, 3.85);
    rawSteps.slice(0, 2).forEach((rawS, ci) => {
      const s = (rawS && typeof rawS === 'object' ? rawS : { title: String(rawS) }) as Record<string, unknown>;
      const colLeft = portrait ? pos.x : round(pos.x + ci * (colW + colGap));
      const colTop = portrait ? round(contentTop + ci * (colH + colGap)) : contentTop;
      const colCx = round(colLeft + colW * 0.5);
      const colCy = round(colTop + colH * 0.5);
      const isAfter = ci === 1;
      const colAccent = String(s.accent ?? (isAfter ? secondary : beforeCol));
      const tCol = round(at + 0.08 + ci * 0.16, 3);
      if (isAfter) {
        element(out, slots, tag, 'col-glow', 'circle', { x: colCx, y: colCy }, {
          radius: round(Math.max(colW, colH) * 0.42), fillColor: matchedAlphaRadial(colAccent, 0.24, 0.08),
          strokeWidth: 0, opacity: 0,
        }, `${prefix}-cglow`, { keyframes: livingPulseKfs(tCol + 0.15, cmpEnd, 0.08, 0.14, 0.96, 1.04), loop: false, timeOffset: 0 });
      }
      // Pair container rect + column header text at exact same tCol (zero empty shell)
      const colKfs = fadeInKfs(tCol, 0.28, 0.98);
      element(out, slots, tag, `col-${ci}`, 'rectangle', { x: colCx, y: colCy }, {
        width: colW, height: colH, cornerRadius: 18,
        fillColor: isLightSlide ? (isAfter ? '#ffffff' : surfaceAlt) : (isAfter ? depthCardFill(cardBg) : 'rgba(15,23,42,0.84)'),
        strokeColor: isAfter ? colAccent : hairlineCol, strokeWidth: isAfter ? 2 : 1.2, opacity: 0, ...ELEVATION_SHADOW,
      }, `${prefix}-c-${ci}`, { keyframes: colKfs, loop: false, timeOffset: 0 });
      element(out, slots, tag, `col-bar-${ci}`, 'rectangle', { x: colCx, y: round(colTop + 2) }, {
        width: Math.max(40, colW - 36), height: 4, cornerRadius: 2, fillColor: colAccent, strokeWidth: 0, opacity: 0,
      }, `${prefix}-cbar-${ci}`, { keyframes: colKfs, loop: false, timeOffset: 0 });
      element(out, slots, tag, `col-ttl-${ci}`, 'text', { x: round(colLeft + 24), y: round(colTop + 22) }, {
        content: String(s.title ?? `Column ${ci + 1}`), fontSize: 22, fontWeight: '800', color: colAccent,
        fontFamily, anchor: 'top-left', justification: 'left', opacity: 0,
      }, `${prefix}-ct-${ci}`, { keyframes: fadeInKfs(tCol, 0.28, 1), loop: false, timeOffset: 0 });

      const divY = round(colTop + 60);
      element(out, slots, tag, `col-div-${ci}`, 'line', null, {
        from: [round(colLeft + 24), divY], to: [round(colLeft + colW - 24), divY], strokeColor: colAccent, strokeWidth: 2, opacity: 0.6,
      }, `${prefix}-cd-${ci}`, {
        keyframes: [
          { time: 0, properties: { trimEnd: 0, opacity: 0 } },
          { time: round(tCol + 0.08, 3), properties: { trimEnd: 0, opacity: 0.7 } },
          { time: round(tCol + 0.42, 3), properties: { trimEnd: 1, opacity: 0.7 }, easing: 'easeOutCubic' },
        ],
        loop: false, timeOffset: 0,
      });

      const bullets = extractStepBullets(s);
      const showMiniViz = colH >= 290 && bullets.length <= 4;
      const vizReserve = showMiniViz ? 124 : 0;
      const rowSpan = Math.max(40, colH - 96 - vizReserve);
      const rowStep = Math.min(54, round(rowSpan / Math.max(1, bullets.length)));
      bullets.forEach((b, bi) => {
        const ry = round(colTop + 82 + bi * rowStep);
        const tb = round(tCol + 0.14 + bi * 0.12, 3);
        element(out, slots, tag, `dot-${ci}-${bi}`, 'circle', { x: round(colLeft + 32), y: round(ry + 11) }, {
          radius: 5, fillColor: colAccent, strokeWidth: 0, opacity: 0,
        }, `${prefix}-d-${ci}-${bi}`, { keyframes: fadeInKfs(tb, 0.22, 1), loop: false, timeOffset: 0 });
        element(out, slots, tag, `row-${ci}-${bi}`, 'text', { x: round(colLeft + 48), y: ry }, {
          content: b, fontSize: 20, color: isLightSlide ? inkPrimary : (isAfter ? '#f8fafc' : '#cbd5e1'),
          maxWidth: Math.max(120, colW - 72), fontFamily, anchor: 'top-left', justification: 'left', opacity: 0,
        }, `${prefix}-r-${ci}-${bi}`, { keyframes: fadeInKfs(tb, 0.24, 1), loop: false, timeOffset: 0 });
        if (bi < bullets.length - 1) {
          const lineY = round(ry + Math.min(34, rowStep * 0.64));
          element(out, slots, tag, `row-hr-${ci}-${bi}`, 'line', null, {
            from: [round(colLeft + 24), lineY], to: [round(colLeft + colW - 24), lineY],
            strokeColor: hairlineCol, strokeWidth: 1, opacity: 0,
          }, `${prefix}-hr-${ci}-${bi}`, { keyframes: fadeInKfs(tb + 0.02, 0.2, 1), loop: false, timeOffset: 0 });
        }
      });

      if (showMiniViz) {
        const vx = round(colLeft + 24);
        const vw = round(colW - 48);
        const vh = 94;
        const vy = round(colTop + colH - vh - 20);
        const vCx = round(vx + vw * 0.5);
        const vCy = round(vy + vh * 0.5);
        const tViz = round(tCol + 0.26, 3);
        element(out, slots, tag, `mviz-box-${ci}`, 'rectangle', { x: vCx, y: vCy }, {
          width: vw, height: vh, cornerRadius: 10, fillColor: isLightSlide ? surfaceAlt : 'rgba(2,6,23,0.68)',
          strokeColor: isAfter ? colAccent : hairlineCol, strokeWidth: 1.2, opacity: 0,
        }, `${prefix}-mv-${ci}`, { keyframes: fadeInKfs(tViz, 0.26, 0.96), loop: false, timeOffset: 0 });

        const colTxt = `${String(s.title ?? '')} ${bullets.join(' ')} ${String(p.title ?? '')}`;
        const hasValues = Array.isArray(s.values) && s.values.length >= 2;
        const wantsCurve = hasValues || isAfter || /graph|telemetry|live|forecast|trend|curve|ai/i.test(colTxt);
        const wantsSheet = !hasValues && !isAfter && /spreadsheet|static|manual|table|legacy|snapshot|excel|csv/i.test(colTxt);
        if (wantsSheet) {
          const rows = 4;
          const colsG = 4;
          for (let rr = 0; rr <= rows; rr++) {
            const gy = round(vy + 24 + ((vh - 36) * rr) / rows);
            element(out, slots, tag, `mgrid-h-${ci}-${rr}`, 'line', null, {
              from: [vx + 16, gy], to: [vx + vw - 16, gy],
              strokeColor: rr === 1 ? rgbaOf(colAccent, 0.42) : hairlineCol, strokeWidth: 1, opacity: 0,
            }, `${prefix}-mgh-${ci}-${rr}`, { keyframes: fadeInKfs(tViz, 0.24, 0.9), loop: false, timeOffset: 0 });
          }
          for (let cc = 0; cc <= colsG; cc++) {
            const gx = round(vx + 16 + ((vw - 32) * cc) / colsG);
            element(out, slots, tag, `mgrid-v-${ci}-${cc}`, 'line', null, {
              from: [gx, vy + 24], to: [gx, vy + vh - 12],
              strokeColor: hairlineCol, strokeWidth: 1, opacity: 0,
            }, `${prefix}-mgv-${ci}-${cc}`, { keyframes: fadeInKfs(tViz, 0.24, 0.85), loop: false, timeOffset: 0 });
          }
          // The panel caption is the caller's (vizLabel); with none, the chart stands alone.
          if (typeof s.vizLabel === 'string' && s.vizLabel) {
            element(out, slots, tag, `mgrid-lbl-${ci}`, 'text', { x: vx + 18, y: vy + 5 }, {
              content: String(s.vizLabel), fontSize: 13, fontWeight: 'bold', letterSpacing: 0.8, color: inkMuted,
              fontFamily, anchor: 'top-left', justification: 'left', opacity: 0,
            }, `${prefix}-mgl-${ci}`, { keyframes: fadeInKfs(tViz, 0.24, 0.9), loop: false, timeOffset: 0 });
          }
        } else if (wantsCurve) {
          const rawV = hasValues ? (s.values as unknown[]).map((v) => num(v, 0)) : [22, 34, 29, 48, 44, 68, 86, 94];
          const minV = Math.min(...rawV);
          const maxV = Math.max(minV + 1, ...rawV);
          const cPts = rawV.map((v, vi) => [
            round(vx + 18 + ((vw - 36) * vi) / Math.max(1, rawV.length - 1)),
            round(vy + vh - 14 - ((vh - 40) * (v - minV)) / (maxV - minV)),
          ]);
          const smoothMini = catmullRomPoints(cPts, 4);
          const tDraw0 = round(tViz, 3);
          const tDraw1 = round(Math.max(tDraw0 + 0.7, Math.min(cmpEnd - 0.6, tDraw0 + 1.5)), 3);
          // The panel caption is the caller's (vizLabel); with none, the chart stands alone.
          if (typeof s.vizLabel === 'string' && s.vizLabel) {
            element(out, slots, tag, `mcurve-lbl-${ci}`, 'text', { x: vx + 16, y: vy + 5 }, {
              content: String(s.vizLabel), fontSize: 13, fontWeight: 'bold', letterSpacing: 0.8,
              color: colAccent, fontFamily, anchor: 'top-left', justification: 'left', opacity: 0,
            }, `${prefix}-mcl-${ci}`, { keyframes: fadeInKfs(tViz, 0.24, 0.95), loop: false, timeOffset: 0 });
          }
          element(out, slots, tag, `mcurve-${ci}`, 'path', null, {
            segments: smoothMini, closed: false, smooth: false, strokeColor: colAccent, strokeWidth: 2.6, strokeCap: 'round', opacity: 0,
          }, `${prefix}-mc-${ci}`, {
            keyframes: [
              { time: 0, properties: { opacity: 0, trimEnd: 0 } },
              { time: tDraw0, properties: { opacity: 1, trimEnd: 0 } },
              { time: tDraw1, properties: { opacity: 1, trimEnd: 1 }, easing: 'easeOutCubic' },
            ],
            loop: false, timeOffset: 0,
          });
          if (smoothMini.length >= 2) {
            const mp0 = smoothMini[0]!;
            const mKfs: Array<{ time: number; properties: Record<string, unknown>; easing?: string }> = [
              { time: 0, properties: { x: mp0[0]!, y: mp0[1]!, opacity: 0 } },
              { time: tDraw0, properties: { x: mp0[0]!, y: mp0[1]!, opacity: 0 } },
            ];
            for (let mi = 0; mi <= 6; mi++) {
              const frac = mi / 6;
              const u = 1 - Math.pow(1 - frac, 3);
              const idx = Math.min(smoothMini.length - 1, Math.round(u * (smoothMini.length - 1)));
              const pt = smoothMini[idx]!;
              const tt = round(tDraw0 + Math.max(0.02, frac * (tDraw1 - tDraw0)), 3);
              if (tt > mKfs[mKfs.length - 1]!.time + 0.004) mKfs.push({ time: tt, properties: { x: pt[0]!, y: pt[1]!, opacity: 1 }, easing: 'linear' });
            }
            const endScan = smoothMini[smoothMini.length - 1]!;
            if (cmpEnd > tDraw1 + 0.3) {
              mKfs.push({ time: round(cmpEnd, 3), properties: { x: endScan[0]!, y: endScan[1]!, opacity: 1 }, easing: 'easeInOutSine' });
            }
            element(out, slots, tag, `mhalo-${ci}`, 'circle', { x: mp0[0]!, y: mp0[1]! }, {
              radius: 10, fillColor: matchedAlphaRadial(colAccent, 0.55, 0.2), strokeWidth: 0, opacity: 0,
            }, `${prefix}-mh-${ci}`, {
              keyframes: mKfs.map((k, ki) => ({ ...k, properties: { ...k.properties, opacity: Number(k.properties.opacity) * (ki % 2 === 0 ? 0.22 : 0.36) } })),
              loop: false, timeOffset: 0,
            });
            element(out, slots, tag, `mdot-${ci}`, 'circle', { x: mp0[0]!, y: mp0[1]! }, {
              radius: 4.5, fillColor: '#ffffff', strokeColor: colAccent, strokeWidth: 2, opacity: 0,
            }, `${prefix}-md-${ci}`, { keyframes: mKfs, loop: false, timeOffset: 0 });
          }
        }
      }
    });
    if (cols === 2) {
      const tArr = round(at + 0.24, 3);
      const badgeCy = portrait ? round(contentTop + colH + colGap * 0.5) : round(contentTop + colH * 0.5);
      element(out, slots, tag, 'cmp-badge-bg', 'circle', { x: cx, y: badgeCy }, {
        radius: 18, fillColor: isLightSlide ? '#faf7f2' : '#0f172a', strokeColor: secondary, strokeWidth: 2, opacity: 0, ...ELEVATION_SHADOW,
      }, `${prefix}-carr-bg`, { keyframes: fadeInKfs(tArr, 0.26, 1), loop: false, timeOffset: 0 });
      element(out, slots, tag, 'cmp-badge-txt', 'text', { x: cx, y: badgeCy }, {
        content: portrait ? '↓' : '→', fontSize: 18, fontWeight: '800', color: secondary, fontFamily, justification: 'center', opacity: 0,
      }, `${prefix}-carr-t`, { keyframes: fadeInKfs(tArr, 0.26, 1), loop: false, timeOffset: 0 });
    }
  } else {
    const stackedPortrait = portrait && n > 1;
    const gap = Math.min(28, Math.max(14, round(w * 0.025)));
    const cardW = stackedPortrait ? w : round((w - gap * (n - 1)) / n);
    const hasAnyBullets = rawSteps.some((rs) => rs && typeof rs === 'object' && extractStepBullets(rs as Record<string, unknown>).length > 0);
    const cardH = stackedPortrait
      ? Math.max(150, round((contentH - gap * (n - 1)) / n))
      : Math.min(contentH, hasAnyBullets ? Math.max(380, contentH) : 340);
    const activeSpan = Math.max(0.5, (dur - 0.5) / n);

    rawSteps.forEach((rawS, si) => {
      const s = (rawS && typeof rawS === 'object' ? rawS : { title: String(rawS) }) as Record<string, unknown>;
      const sAccent = String(s.accent ?? (si % 3 === 0 ? accent : si % 3 === 1 ? secondary : '#f59e0b'));
      const cLeft = stackedPortrait ? pos.x : round(pos.x + si * (cardW + gap));
      const cardTop = stackedPortrait
        ? round(contentTop + si * (cardH + gap))
        : round(contentTop + (contentH - cardH) * 0.42);
      const cardCy = round(cardTop + cardH * 0.5);
      const cCx = round(cLeft + cardW * 0.5);
      const tIn = round(at + si * 0.14, 3);
      const tHiStart = round(at + 0.25 + si * activeSpan, 3);
      const tHiPeak = round(Math.min(at + dur, tHiStart + 0.28), 3);
      const tHiEnd = round(Math.min(at + dur, tHiStart + activeSpan), 3);

      element(out, slots, tag, `card-${si}`, 'rectangle', { x: cCx, y: cardCy }, {
        width: cardW, height: cardH, cornerRadius: 16, fillColor: depthCardFill(cardBg),
        strokeColor: 'rgba(148,163,184,0.24)', strokeWidth: 1.5, ...ELEVATION_SHADOW, opacity: 0,
      }, `${prefix}-card-${si}`, { keyframes: fadeInKfs(tIn, 0.3, 0.96), loop: false, timeOffset: 0 });

      element(out, slots, tag, `tbar-${si}`, 'rectangle', { x: cCx, y: round(cardTop + 2) }, {
        width: Math.max(40, cardW - 24), height: 3, cornerRadius: 2, fillColor: sAccent, strokeWidth: 0, opacity: 0,
      }, `${prefix}-tbar-${si}`, { keyframes: fadeInKfs(tIn + 0.04, 0.25, 0.95), loop: false, timeOffset: 0 });

      element(out, slots, tag, `hl-${si}`, 'rectangle', { x: cCx, y: cardCy }, {
        width: cardW, height: cardH, cornerRadius: 16, fillColor: null, strokeColor: sAccent, strokeWidth: 3, opacity: 0,
      }, `${prefix}-hl-${si}`, {
        keyframes: [
          { time: 0, properties: { opacity: 0 } },
          { time: tHiStart, properties: { opacity: 0 } },
          { time: tHiPeak, properties: { opacity: 0.95 }, easing: 'easeOutCubic' },
          ...(tHiEnd > tHiPeak + 0.05 && si < n - 1 ? [{ time: tHiEnd, properties: { opacity: 0.22 }, easing: 'easeOutCubic' }] : []),
        ],
        loop: false, timeOffset: 0,
      });

      const badgeX = round(cLeft + 32);
      const badgeY = round(cardTop + 34);
      const numStr = String(s.number ?? si + 1);
      element(out, slots, tag, `nbg-${si}`, 'circle', { x: badgeX, y: badgeY }, {
        radius: 17, fillColor: sAccent, strokeWidth: 0, opacity: 0,
      }, `${prefix}-nbg-${si}`, { keyframes: fadeInKfs(tIn + 0.05, 0.25, 1), loop: false, timeOffset: 0 });
      element(out, slots, tag, `ntxt-${si}`, 'text', { x: badgeX, y: badgeY }, {
        content: numStr, fontSize: 16, fontWeight: 'bold', color: '#0b1120', fontFamily, justification: 'center', opacity: 0,
      }, `${prefix}-ntxt-${si}`, { keyframes: fadeInKfs(tIn + 0.05, 0.25, 1), loop: false, timeOffset: 0 });

      element(out, slots, tag, `cttl-${si}`, 'text', { x: round(cLeft + 60), y: round(cardTop + 23) }, {
        content: String(s.title ?? `Step ${si + 1}`), fontSize: Math.min(20, Math.max(15, Math.round(cardW * 0.062))),
        fontWeight: '800', maxWidth: Math.max(120, cardW - 76), color: '#f8fafc', fontFamily, anchor: 'top-left', justification: 'left', opacity: 0,
      }, `${prefix}-cttl-${si}`, { keyframes: fadeInKfs(tIn + 0.06, 0.28, 1), loop: false, timeOffset: 0 });

      let innerTop = cardTop + 70;
      if (typeof s.subtitle === 'string' && s.subtitle) {
        element(out, slots, tag, `csub-${si}`, 'text', { x: round(cLeft + 24), y: innerTop }, {
          content: wrapLines(s.subtitle, Math.max(18, Math.floor((cardW - 48) / 8.5))),
          fontSize: 14, color: '#94a3b8', fontFamily, anchor: 'top-left', justification: 'left', opacity: 0,
        }, `${prefix}-csub-${si}`, { keyframes: fadeInKfs(tIn + 0.1, 0.28, 1), loop: false, timeOffset: 0 });
        innerTop += 48;
      }

      const stepBullets = extractStepBullets(s);
      const rawIco = typeof s.icon === 'string' ? s.icon.trim() : '';
      const titleStr = String(s.title ?? '');
      const iconKind = rawIco || inferStepIcon(titleStr, si);
      const iconZoneX = stackedPortrait ? round(cLeft + cardW - 88) : cCx;
      const iconZoneY = stackedPortrait ? cardCy : round(cardTop + (hasAnyBullets ? 148 : cardH * 0.56));
      element(out, slots, tag, `ico-halo-${si}`, 'circle', { x: iconZoneX, y: iconZoneY }, {
        radius: 54, fillColor: `radial(circle, ${sAccent}, transparent)`, blendMode: 'screen', strokeWidth: 0, opacity: 0,
      }, `${prefix}-icohalo-${si}`, {
        keyframes: livingPulseKfs(tIn + 0.12, Math.max(tIn + 1.5, at + dur), 0.14, 0.24, 0.96, 1.06), loop: false, timeOffset: 0,
      });
      element(out, slots, tag, `ico-ring-${si}`, 'circle', { x: iconZoneX, y: iconZoneY }, {
        radius: 48, fillColor: null, strokeColor: sAccent, strokeWidth: 1.5, opacity: 0,
      }, `${prefix}-icoring-${si}`, { keyframes: fadeInKfs(tIn + 0.12, 0.3, 0.3), loop: false, timeOffset: 0 });
      if (iconKind === 'fan') {
        const fanD = 'M 0 -42 C 14 -42 14 -6 0 0 C -14 -6 -14 -42 0 -42 Z M 42 0 C 42 14 6 14 0 0 C 6 -14 42 -14 42 0 Z M 0 42 C -14 42 -14 6 0 0 C 14 6 14 42 0 42 Z M -42 0 C -42 -14 -6 -14 0 0 C -6 14 -42 14 -42 0 Z';
        element(out, slots, tag, `fan-${si}`, 'path', { x: iconZoneX, y: iconZoneY }, {
          pathData: fanD, fillColor: sAccent, strokeColor: '#e2e8f0', strokeWidth: 1.5, opacity: 0,
        }, `${prefix}-fan-${si}`, {
          keyframes: [
            { time: 0, properties: { opacity: 0, rotation: 0 } },
            { time: round(tIn + 0.12, 3), properties: { opacity: 0.95, rotation: 24 }, easing: 'linear' },
            { time: round(at + dur, 3), properties: { opacity: 0.95, rotation: 720 }, easing: 'linear' },
          ],
          loop: false, timeOffset: 0,
        });
        element(out, slots, tag, `fanhub-${si}`, 'circle', { x: iconZoneX, y: iconZoneY }, {
          radius: 9, fillColor: '#0f172a', strokeColor: sAccent, strokeWidth: 3, opacity: 0,
        }, `${prefix}-fanhub-${si}`, { keyframes: fadeInKfs(tIn + 0.1, 0.25, 1), loop: false, timeOffset: 0 });
      } else if (iconKind === 'bars') {
        for (let bi = 0; bi < 4; bi++) {
          const bx = round(iconZoneX - 45 + bi * 30);
          const bh = 42 + ((bi * 17) % 36);
          const baseY = round(iconZoneY + 32 - bh * 0.5);
          element(out, slots, tag, `bar-${si}-${bi}`, 'rectangle', { x: bx, y: baseY }, {
            width: 18, height: bh, cornerRadius: 4, fillColor: sAccent, strokeWidth: 0, opacity: 0,
          }, `${prefix}-bar-${si}-${bi}`, {
            keyframes: [
              { time: 0, properties: { opacity: 0, scaleY: 0.25 } },
              { time: round(tIn + 0.12 + bi * 0.08, 3), properties: { opacity: 0.9, scaleY: 1 }, easing: 'easeOutCubic' },
              { time: round(at + dur * 0.55 + bi * 0.06, 3), properties: { opacity: 0.95, scaleY: 0.55 }, easing: 'easeInOutSine' },
              { time: round(at + dur, 3), properties: { opacity: 0.95, scaleY: 1 }, easing: 'easeInOutSine' },
            ],
            loop: false, timeOffset: 0,
          });
        }
      } else if (iconKind === 'layers') {
        const layerCols = [secondary, sAccent, '#475569'];
        const layerW = stackedPortrait ? 72 : round(cardW * 0.72);
        for (let li = 0; li < 3; li++) {
          const ly = round(iconZoneY - 26 + li * 30);
          element(out, slots, tag, `lyr-${si}-${li}`, 'rectangle', { x: iconZoneX, y: ly }, {
            width: layerW, height: 22, cornerRadius: 6, fillColor: layerCols[li]!, strokeColor: 'rgba(255,255,255,0.16)', strokeWidth: 1, opacity: 0,
          }, `${prefix}-lyr-${si}-${li}`, { keyframes: fadeInKfs(tIn + 0.15 + li * 0.14, 0.3, 0.9), loop: false, timeOffset: 0 });
        }
      } else {
        const ip = iconPathAt(iconKind, iconZoneX, iconZoneY, 44);
        element(out, slots, tag, `ico-${si}`, 'path', null, {
          pathData: ip.mainD, fillColor: 'rgba(255,255,255,0.08)', strokeColor: sAccent, strokeWidth: 3.5, strokeCap: 'round', strokeJoin: 'round', opacity: 0,
        }, `${prefix}-ico-${si}`, { keyframes: fadeInKfs(tIn + 0.14, 0.3, 1), loop: false, timeOffset: 0 });
        if (ip.subD) {
          element(out, slots, tag, `ico-sub-${si}`, 'path', null, {
            pathData: ip.subD, fillColor: null, strokeColor: ip.subType === 'check' ? '#f8fafc' : sAccent, strokeWidth: 3, strokeCap: 'round', strokeJoin: 'round', opacity: 0,
          }, `${prefix}-icosub-${si}`, { keyframes: fadeInKfs(tIn + 0.2, 0.28, 1), loop: false, timeOffset: 0 });
        }
      }

      if (stepBullets.length > 0) {
        const bTop = stackedPortrait ? round(innerTop + 6) : round(iconZoneY + 58);
        stepBullets.forEach((b, bi) => {
          element(out, slots, tag, `sb-${si}-${bi}`, 'text', { x: round(cLeft + 24), y: round(bTop + bi * 26) }, {
            content: `• ${b}`, fontSize: 14, color: '#cbd5e1', fontFamily, anchor: 'top-left', justification: 'left', opacity: 0,
          }, `${prefix}-sb-${si}-${bi}`, { keyframes: fadeInKfs(tIn + 0.18 + bi * 0.1, 0.25, 1), loop: false, timeOffset: 0 });
        });
      }

      if (p.connectors !== false && si < n - 1) {
        const fromPt: [number, number] = stackedPortrait ? [cCx, round(cardTop + cardH + 2)] : [round(cLeft + cardW + 4), cardCy];
        const toPt: [number, number] = stackedPortrait ? [cCx, round(cardTop + cardH + gap - 2)] : [round(cLeft + cardW + gap - 4), cardCy];
        const tArr = round(at + 0.16 + si * 0.16, 3);
        element(out, slots, tag, `conn-${si}`, 'line', null, {
          from: fromPt, to: toPt, strokeColor: accent, strokeWidth: 2.5,
        }, `${prefix}-conn-${si}`, {
          keyframes: [
            { time: 0, properties: { trimEnd: 0, opacity: 0 } },
            { time: tArr, properties: { trimEnd: 0, opacity: 1 } },
            { time: round(tArr + 0.32, 3), properties: { trimEnd: 1, opacity: 1 }, easing: 'easeOutCubic' },
          ],
          loop: false, timeOffset: 0,
        });
      }
    });

    if (p.progressBar !== false) {
      const lastCardBottom = stackedPortrait
        ? round(contentTop + n * cardH + (n - 1) * gap)
        : round(contentTop + (contentH - cardH) * 0.42 + cardH);
      const pTrackY = round(Math.min(pos.y + h - 8, lastCardBottom + 26));
      element(out, slots, tag, 'ptrack', 'rectangle', { x: cx, y: pTrackY }, {
        width: w, height: 4, cornerRadius: 2, fillColor: 'rgba(148,163,184,0.22)', strokeWidth: 0, opacity: 0,
      }, `${prefix}-ptrack`, { keyframes: fadeInKfs(at + 0.08, 0.25, 1), loop: false, timeOffset: 0 });
      element(out, slots, tag, 'pfill', 'line', null, {
        from: [round(pos.x), pTrackY], to: [round(pos.x + w), pTrackY],
        strokeColor: accent, strokeWidth: 4, strokeCap: 'round', opacity: 0,
      }, `${prefix}-pfill`, {
        keyframes: [
          { time: 0, properties: { opacity: 0, trimEnd: 0 } },
          { time: round(at + 0.12, 3), properties: { opacity: 1, trimEnd: 0 } },
          { time: round(at + dur * 0.92, 3), properties: { opacity: 1, trimEnd: 1 }, easing: 'linear' },
        ],
        loop: false, timeOffset: 0,
      });
    }
  }

  if (partCount > 0) {
    const dirDown = particlesCfg?.dir !== 'up';
    const pCol = String(particlesCfg?.color ?? accent);
    const py0 = dirDown ? round(contentTop + 44) : round(contentTop + contentH - 34);
    const py1 = dirDown ? round(contentTop + contentH - 26) : round(contentTop + 34);
    for (let pi = 0; pi < partCount; pi++) {
      const px = round(pos.x + 36 + ((w - 72) * ((pi * 37) % 100)) / 100);
      const tP0 = round(at + 0.2 + (pi % 8) * 0.22, 3);
      const tP1 = round(Math.min(at + dur, tP0 + 1.5), 3);
      element(out, slots, tag, `pt-${pi}`, 'circle', { x: px, y: py0 }, {
        radius: 3.5 + (pi % 3), fillColor: pCol, strokeWidth: 0, opacity: 0,
      }, `${prefix}-pt-${pi}`, {
        keyframes: [
          { time: 0, properties: { y: py0, opacity: 0 } },
          { time: tP0, properties: { y: py0, opacity: 0 } },
          { time: round((tP0 + tP1) * 0.5, 3), properties: { y: round((py0 + py1) * 0.5), opacity: 0.85 }, easing: 'linear' },
          { time: tP1, properties: { y: py1, opacity: 0 }, easing: 'linear' },
        ],
        loop: false, timeOffset: 0,
      });
    }
  }

  if (calloutText) {
    const isCompare = layout === 'compare';
    const cw = Math.min(w - 80, Math.max(220, calloutText.length * (isCompare ? 14 : 13) + 56));
    const pillH = isCompare ? 48 : 42;
    const cyCall = clampSafeY(pos.y + h - (isCompare ? 30 : 32), Math.ceil(pillH * 0.5), canvasH, 25);
    const tCall = round(at + Math.min(0.42, Math.max(0.24, dur * 0.12)), 3);
    const tSettle = round(Math.min(0.95, tCall + 0.32), 3);
    const tHoldEnd = round(Math.max(tSettle + 0.4, at + dur, 3.85), 3);
    const cKfs = [
      { time: 0, properties: { opacity: 0, scale: 0.84 } },
      { time: tCall, properties: { opacity: 0, scale: 0.84 } },
      { time: tSettle, properties: { opacity: 1, scale: 1 }, easing: 'easeOutBack' },
      { time: round((tSettle + tHoldEnd) * 0.5, 3), properties: { opacity: 1, scale: 1.03 }, easing: 'easeInOutSine' },
      { time: tHoldEnd, properties: { opacity: 1, scale: 1 }, easing: 'easeInOutSine' },
    ];
    if (isCompare) {
      element(out, slots, tag, 'callout-halo', 'rectangle', { x: cx, y: cyCall }, {
        width: cw + 18, height: pillH + 12, cornerRadius: (pillH + 12) / 2,
        fillColor: isLightSlide ? rgbaOf(secondary, 0.14) : secondary,
        ...(isLightSlide ? {} : { blendMode: 'screen' }), strokeWidth: 0, opacity: 0,
      }, `${prefix}-cal-halo`, {
        keyframes: livingPulseKfs(tCall, tHoldEnd, isLightSlide ? 0.12 : 0.16, isLightSlide ? 0.24 : 0.28, 0.96, 1.05), loop: false, timeOffset: 0,
      });
    }
    element(out, slots, tag, 'callout-bg', 'rectangle', { x: cx, y: cyCall }, {
      width: cw, height: pillH, cornerRadius: pillH / 2, fillColor: secondary, strokeWidth: 0, opacity: 0, ...ELEVATION_SHADOW,
    }, `${prefix}-cal`, { keyframes: cKfs, loop: false, timeOffset: 0 });
    element(out, slots, tag, 'callout-txt', 'text', { x: cx, y: cyCall }, {
      content: calloutText, fontSize: isCompare ? 19 : 16, fontWeight: '800', letterSpacing: isCompare ? 1 : 0,
      color: isLightSlide ? '#faf7f2' : '#0b1120', fontFamily, justification: 'center', opacity: 0,
    }, `${prefix}-calt`, { keyframes: cKfs, loop: false, timeOffset: 0 });
  }
}

function expandEmblemReveal(
  out: Op[], slots: { n: number }, op: Op, index: number, tag: string, props: Record<string, unknown>, isDarkCanvas = false,
): void {
  const pos = point(op.position, { x: 80, y: 80 });
  const w = Math.max(320, num(op.width, 1120));
  const h = Math.max(100, num(op.height, 560));
  const prefix = String(op.name ?? `emb${index}`);
  const p = (op.params && typeof op.params === 'object' ? op.params : props) as Record<string, unknown>;

  const layout = String(p.layout ?? 'aperture');
  const title = String(p.title ?? p.quote ?? 'PINEPAPER STUDIO');
  const colorsObj = p.colors && typeof p.colors === 'object' ? (p.colors as Record<string, unknown>) : null;
  const accent = String(p.accent ?? p.accentColor ?? colorsObj?.accent ?? '#f59e0b');
  const secondary = String(p.secondary ?? colorsObj?.primary ?? colorsObj?.secondary ?? '#38bdf8');
  const fontFamily = String(p.fontFamily ?? 'Inter, sans-serif');
  const at = Math.max(0, num(p.at, 0.08));
  const dur = Math.max(1.0, num(op.duration ?? p.duration, 3.6));

  if (layout === 'lower_third') {
    const px = op.position !== undefined ? pos.x : 72;
    const py = op.position !== undefined ? pos.y : 528;
    const explicitTitle = p.title ?? p.headline;
    const explicitSub = p.subtitle ?? p.role ?? p.affiliation ?? p.subtext;
    let ltTitle: string;
    let ltSubtitle: string;
    if (typeof (p.name ?? p.speaker ?? p.person) === 'string' && String(p.name ?? p.speaker ?? p.person).trim() && p.subtitle === undefined) {
      ltTitle = String(p.name ?? p.speaker ?? p.person).trim();
      ltSubtitle = String(p.role ?? p.title ?? p.affiliation ?? p.subtext ?? '').trim();
    } else {
      ltTitle = String(explicitTitle ?? p.name ?? p.speaker ?? title).trim();
      ltSubtitle = String(explicitSub ?? '').trim();
    }
    const autoW = Math.min(1120, Math.max(580, Math.round(Math.max(ltTitle.length * 19.5, ltSubtitle.length * 11.5) + 84)));
    const lw = op.width !== undefined ? Math.min(1120, Math.max(380, num(op.width, 580))) : autoW;
    const lh = Math.min(h, Math.max(92, num(op.height, 112)));
    const lcX = round(px + lw * 0.5);
    const lcY = round(py + lh * 0.5);
    const sustainEnd = Math.max(3.8, round(at + dur, 3));
    const shouldExit = p.exit === true || p.fadeOut === true;
    const tOutStart = round(at + dur * 0.84, 3);
    const tEnd = round(at + dur, 3);
    const rawBg = String(p.bg ?? '#0f172a');
    if ((p.imageUrl || p.media || p.videoUrl || p.backdropImage || p.overMedia === true || p.scrim === true) && p.scrim !== false) {
      element(out, slots, tag, 'lt-scrim', 'rectangle', { x: lcX, y: round(lcY - 14) }, {
        width: Math.min(1280, lw + 96), height: lh + 64, cornerRadius: 16,
        fillColor: 'linear(180deg, rgba(10,14,24,0), rgba(10,14,24,0.72))', strokeWidth: 0, opacity: 0,
      }, `${prefix}-scrim`, { keyframes: fadeInKfs(at, 0.35, 1), loop: false, timeOffset: 0 });
    }

    element(out, slots, tag, 'lt-plate', 'rectangle', { x: lcX, y: lcY }, {
      width: lw, height: lh, cornerRadius: 12, fillColor: depthCardFill(rawBg),
      strokeColor: accent, strokeWidth: 1.5, ...(p.flat === true ? {} : ELEVATION_SHADOW), opacity: 0,
    }, `${prefix}-plate`, {
      keyframes: [
        { time: 0, properties: { x: round(lcX - 40), opacity: 0 } },
        { time: round(at + 0.05, 3), properties: { x: round(lcX - 40), opacity: 0 } },
        { time: round(at + 0.45, 3), properties: { x: lcX, opacity: 0.96 }, easing: 'easeOutCubic' },
        ...(shouldExit
          ? [{ time: tOutStart, properties: { x: lcX, opacity: 0.96 } }, { time: tEnd, properties: { x: round(lcX - 60), opacity: 0 }, easing: 'easeInCubic' }]
          : [{ time: sustainEnd, properties: { x: lcX, opacity: 0.96 } }]),
      ],
      loop: false, timeOffset: 0,
    });
    element(out, slots, tag, 'lt-spec', 'rectangle', { x: lcX, y: round(py + 1) }, {
      width: Math.max(40, lw - 28), height: 1, fillColor: 'rgba(255,255,255,0.22)', strokeWidth: 0, opacity: 0,
    }, `${prefix}-spec`, {
      keyframes: [
        { time: 0, properties: { x: round(lcX - 40), opacity: 0 } },
        { time: round(at + 0.05, 3), properties: { x: round(lcX - 40), opacity: 0 } },
        { time: round(at + 0.45, 3), properties: { x: lcX, opacity: 1 }, easing: 'easeOutCubic' },
        ...(shouldExit
          ? [{ time: tOutStart, properties: { x: lcX, opacity: 1 } }, { time: tEnd, properties: { x: round(lcX - 60), opacity: 0 }, easing: 'easeInCubic' }]
          : [{ time: sustainEnd, properties: { x: lcX, opacity: 1 } }]),
      ],
      loop: false, timeOffset: 0,
    });
    const glowPeak = shouldExit ? tOutStart : sustainEnd;
    element(out, slots, tag, 'lt-bar-glow', 'rectangle', { x: round(px + 10), y: lcY }, {
      width: 22, height: lh - 12, cornerRadius: 11, fillColor: accent, blendMode: 'screen', strokeWidth: 0, opacity: 0,
    }, `${prefix}-bglow`, {
      keyframes: [
        { time: 0, properties: { scaleY: 0, opacity: 0 } },
        { time: at, properties: { scaleY: 0, opacity: 0.24 } },
        { time: round(at + 0.35, 3), properties: { scaleY: 1, opacity: 0.28 }, easing: 'easeOutCubic' },
        { time: round((at + 0.35 + glowPeak) * 0.5, 3), properties: { scaleY: 1.04, opacity: 0.42 }, easing: 'easeInOutSine' },
        { time: glowPeak, properties: { scaleY: 1, opacity: 0.28 }, easing: 'easeInOutSine' },
        ...(shouldExit ? [{ time: tEnd, properties: { scaleY: 0, opacity: 0 }, easing: 'easeInCubic' }] : []),
      ],
      loop: false, timeOffset: 0,
    });
    element(out, slots, tag, 'lt-bar', 'rectangle', { x: round(px + 10), y: lcY }, {
      width: 6, height: lh - 24, cornerRadius: 3, fillColor: accent, strokeWidth: 0, opacity: 0,
    }, `${prefix}-bar`, {
      keyframes: [
        { time: 0, properties: { scaleY: 0, opacity: 0 } },
        { time: at, properties: { scaleY: 0, opacity: 1 } },
        { time: round(at + 0.32, 3), properties: { scaleY: 1, opacity: 1 }, easing: 'easeOutCubic' },
        ...(shouldExit
          ? [{ time: tOutStart, properties: { scaleY: 1, opacity: 1 } }, { time: tEnd, properties: { scaleY: 0, opacity: 0 }, easing: 'easeInCubic' }]
          : [{ time: sustainEnd, properties: { scaleY: 1, opacity: 1 } }]),
      ],
      loop: false, timeOffset: 0,
    });
    const textX = round(px + 28);
    const ltTitleFont = op.width !== undefined
      ? Math.max(20, Math.min(28, Math.floor((lw - 56) / Math.max(1, ltTitle.length * 0.58))))
      : 28;
    const titleY = round(py + (ltSubtitle ? 24 : Math.max(22, lh * 0.5 - 16)));
    element(out, slots, tag, 'lt-title', 'text', { x: textX, y: titleY }, {
      content: ltTitle, fontSize: ltTitleFont, fontWeight: '800', color: '#f8fafc', fontFamily, anchor: 'top-left', justification: 'left', wordWrap: false, opacity: 0,
    }, `${prefix}-ttl`, {
      keyframes: [
        { time: 0, properties: { opacity: 0 } },
        { time: round(at + 0.22, 3), properties: { opacity: 0 } },
        { time: round(at + 0.52, 3), properties: { opacity: 1 }, easing: 'easeOutCubic' },
        ...(shouldExit
          ? [{ time: tOutStart, properties: { opacity: 1 } }, { time: round(tEnd - 0.06, 3), properties: { opacity: 0 }, easing: 'easeInCubic' }]
          : [{ time: sustainEnd, properties: { opacity: 1 } }]),
      ],
      loop: false, timeOffset: 0,
    });
    if (ltSubtitle) {
      const subY = round(py + 64);
      element(out, slots, tag, 'lt-sub', 'text', { x: textX, y: subY }, {
        content: ltSubtitle, fontSize: 15, fontWeight: 'bold', letterSpacing: 1.5, color: accent,
        fontFamily, anchor: 'top-left', justification: 'left', opacity: 0,
      }, `${prefix}-sub`, {
        keyframes: [
          { time: 0, properties: { opacity: 0 } },
          { time: round(at + 0.32, 3), properties: { opacity: 0 } },
          { time: round(at + 0.62, 3), properties: { opacity: 1 }, easing: 'easeOutCubic' },
          ...(shouldExit
            ? [{ time: tOutStart, properties: { opacity: 1 } }, { time: round(tEnd - 0.06, 3), properties: { opacity: 0 }, easing: 'easeInCubic' }]
            : [{ time: sustainEnd, properties: { opacity: 1 } }]),
        ],
        loop: false, timeOffset: 0,
      });
    }
    return;
  }

  const cx = round(pos.x + w * 0.5);
  const cy = round(pos.y + h * 0.5);
  if (layout === 'quote') {
    const qW = op.position !== undefined && op.width === undefined && pos.x > 0 && pos.x < 400
      ? Math.min(1120, Math.max(480, round(1280 - pos.x * 2)))
      : w;
    const qH = op.position !== undefined && op.height === undefined && pos.y > 0 && pos.y < 260
      ? Math.min(560, Math.max(260, round(720 - pos.y * 2)))
      : h;
    const qCx = op.position !== undefined && op.width === undefined && pos.x > 0 && pos.x < 400 ? 640 : cx;
    const qCy = op.position !== undefined && op.height === undefined && pos.y > 0 && pos.y < 260 ? 360 : cy;
    const ink = String(p.color ?? (isDarkCanvas ? '#f8fafc' : '#1e293b'));
    const inkIsLight = hexLuminance(ink) > 0.5;
    const subColor = String(p.subtitleColor ?? (inkIsLight ? '#94a3b8' : '#64748b'));
    const frameStroke = String(p.borderColor ?? (inkIsLight ? 'rgba(248,250,252,0.16)' : 'rgba(30,41,59,0.22)'));
    element(out, slots, tag, 'q-halo', 'circle', { x: qCx, y: qCy }, {
      radius: round(Math.min(qW, qH) * 0.42), fillColor: `radial(circle, ${accent}, transparent)`,
      blendMode: 'screen', strokeWidth: 0, opacity: 0,
    }, `${prefix}-qhalo`, { keyframes: livingPulseKfs(at + 0.25, Math.max(at + 1.5, dur), 0.1, 0.16, 0.96, 1.04), loop: false, timeOffset: 0 });
    if (p.frame !== false) {
      element(out, slots, tag, 'q-frame', 'rectangle', { x: qCx, y: qCy }, {
        width: qW, height: qH, cornerRadius: 0, fillColor: null,
        strokeColor: frameStroke, strokeWidth: 1.5, opacity: 0,
      }, `${prefix}-qframe`, { keyframes: fadeInKfs(at, 0.45, 1), loop: false, timeOffset: 0 });
    }
    if (typeof p.eyebrow === 'string' && p.eyebrow) {
      element(out, slots, tag, 'q-eye', 'text', { x: qCx, y: round(qCy - 122) }, {
        content: p.eyebrow, fontSize: 13, fontWeight: 'bold', letterSpacing: 3,
        color: subColor, fontFamily, justification: 'center', opacity: 0,
      }, `${prefix}-qeye`, { keyframes: fadeInKfs(at + 0.05, 0.45, 1), loop: false, timeOffset: 0 });
    }
    const subStr = typeof p.subtitle === 'string' ? p.subtitle : '';
    const attrStr = typeof p.attribution === 'string' ? p.attribution : '';
    const hasBothSubAndAttr = Boolean(subStr && attrStr);
    const qSize = Math.min(46, Math.max(26, Math.round(qW * 0.039)));
    const wrapCols = Math.max(20, Math.floor((qW - 110) / (qSize * 0.62)));
    const wrapped = wrapLinesBalanced(title, wrapCols);
    const lineCount = wrapped.split('\n').length;
    const extraLineShift = Math.max(0, (lineCount - 2) * Math.round(qSize * 0.55));
    element(out, slots, tag, 'q-text', 'text', { x: qCx, y: round(qCy - (hasBothSubAndAttr ? 54 : 44) - Math.round(extraLineShift * 0.35)) }, {
      content: wrapped, fontSize: qSize, fontWeight: '800', letterSpacing: 1.2,
      maxWidth: round(qW - 96), color: ink, fontFamily, justification: 'center', opacity: 0,
    }, `${prefix}-q`, { keyframes: fadeInKfs(at + 0.1, 0.55, 1), loop: false, timeOffset: 0 });
    if (hasBothSubAndAttr) {
      element(out, slots, tag, 'q-sub', 'text', { x: qCx, y: round(qCy + 14 + Math.round(extraLineShift * 0.45)) }, {
        content: subStr, fontSize: 20, letterSpacing: 1.4, maxWidth: round(qW - 96),
        color: subColor, fontFamily, justification: 'center', opacity: 0,
      }, `${prefix}-qsub`, { keyframes: fadeInKfs(at + 0.35, 0.45, 1), loop: false, timeOffset: 0 });
    }
    element(out, slots, tag, 'q-rule', 'rectangle', { x: qCx, y: round(qCy + (hasBothSubAndAttr ? 62 : 58) + extraLineShift) }, {
      width: Math.min(240, round(qW * 0.26)), height: 2.5, cornerRadius: 1, fillColor: accent, strokeWidth: 0, opacity: 0, scaleX: 0,
    }, `${prefix}-qrule`, {
      keyframes: [
        { time: 0, properties: { opacity: 0, scaleX: 0 } },
        { time: round(at + 0.45, 3), properties: { opacity: 1, scaleX: 0 } },
        { time: round(at + 1.0, 3), properties: { opacity: 1, scaleX: 1 }, easing: 'easeOutCubic' },
      ],
      loop: false, timeOffset: 0,
    });
    const attr = hasBothSubAndAttr ? attrStr : (attrStr || subStr);
    if (attr) {
      element(out, slots, tag, 'q-attr', 'text', { x: qCx, y: round(qCy + (hasBothSubAndAttr ? 104 : 94) + extraLineShift) }, {
        content: attr, fontSize: 15, fontWeight: 'bold', letterSpacing: 2.5,
        color: subColor, fontFamily, justification: 'center', opacity: 0,
      }, `${prefix}-qa`, { keyframes: fadeInKfs(at + 0.75, 0.45, 1), loop: false, timeOffset: 0 });
    }
    return;
  }

  // Aperture / geometric emblem reveal (supports center-style position when width is omitted)
  const useCenterAnchor = op.position !== undefined && op.width === undefined && pos.x >= 320;
  const aCx = useCenterAnchor ? Math.min(1040, Math.max(240, round(pos.x))) : cx;
  const embCy = useCenterAnchor ? Math.min(390, Math.max(190, round(pos.y))) : round(pos.y + h * 0.40);
  const blades = Math.min(12, Math.max(3, Math.round(num(p.blades, 6))));
  const shape = String(p.shape ?? 'prism');
  const rFinal = Math.min(w, h) * 0.165;

  element(out, slots, tag, 'emb-halo', 'circle', { x: aCx, y: embCy }, {
    radius: round(rFinal * 1.45), fillColor: `radial(circle, ${accent}, transparent)`, blendMode: 'screen', strokeWidth: 0, opacity: 0,
  }, `${prefix}-halo`, { keyframes: livingPulseKfs(at + 0.2, Math.max(at + 1.5, dur), 0.28, 0.46, 0.96, 1.06), loop: false, timeOffset: 0 });

  for (let bi = 0; bi < blades; bi++) {
    const ang = (bi * Math.PI * 2) / blades;
    const angDeg = round((ang * 180) / Math.PI, 1);
    const fx = round(aCx + Math.cos(ang) * rFinal * 0.92);
    const fy = round(embCy + Math.sin(ang) * rFinal * 0.92);
    const sx = round(aCx + Math.cos(ang + 0.35) * rFinal * 2.15);
    const sy = round(embCy + Math.sin(ang + 0.35) * rFinal * 2.15);
    const bLen = round(rFinal * 0.96);
    const bWid = round(rFinal * 0.44);
    const bSegs = shape === 'petal'
      ? [[round(-bLen * 0.45), 0], [0, round(-bWid * 0.52)], [round(bLen * 0.48), 0], [0, round(bWid * 0.52)]]
      : shape === 'chevron'
        ? [[round(-bLen * 0.42), round(-bWid * 0.48)], [round(bLen * 0.46), 0], [round(-bLen * 0.42), round(bWid * 0.48)], [round(-bLen * 0.18), 0]]
        : [[round(-bLen * 0.46), round(-bWid * 0.32)], [round(bLen * 0.46), round(-bWid * 0.48)], [round(bLen * 0.32), round(bWid * 0.42)], [round(-bLen * 0.46), round(bWid * 0.24)]];
    const tB = round(at + bi * 0.06, 3);
    const tSettle = round(at + 1.15 + bi * 0.04, 3);
    element(out, slots, tag, `blade-${bi}`, 'path', { x: fx, y: fy }, {
      segments: bSegs, closed: true, smooth: shape === 'petal',
      fillColor: bi % 2 === 0 ? secondary : '#334155', strokeColor: accent, strokeWidth: 2, opacity: 0,
    }, `${prefix}-b-${bi}`, {
      keyframes: [
        { time: 0, properties: { x: sx, y: sy, rotation: round(angDeg - 48, 1), opacity: 0, scale: 0.7 } },
        { time: tB, properties: { x: sx, y: sy, rotation: round(angDeg - 48, 1), opacity: 0.25, scale: 0.7 } },
        { time: tSettle, properties: { x: fx, y: fy, rotation: angDeg, opacity: 0.92, scale: 1 }, easing: 'easeOutCubic' },
      ],
      loop: false, timeOffset: 0,
    });
  }

  element(out, slots, tag, 'lens-ring', 'circle', { x: aCx, y: embCy }, {
    radius: round(rFinal * 0.62), fillColor: 'rgba(15,23,42,0.85)', strokeColor: accent, strokeWidth: 5,
    ...(p.flat === true ? {} : ELEVATION_SHADOW), opacity: 0, scale: 0.35,
  }, `${prefix}-ring`, {
    keyframes: [
      { time: 0, properties: { opacity: 0, scale: 0.35 } },
      { time: round(at + 0.35, 3), properties: { opacity: 1, scale: 1 }, easing: 'easeOutBack' },
    ],
    loop: false, timeOffset: 0,
  });
  element(out, slots, tag, 'lens-core', 'circle', { x: aCx, y: embCy }, {
    radius: round(rFinal * 0.24), fillColor: accent, strokeWidth: 0, opacity: 0, scale: 0.2,
  }, `${prefix}-core`, {
    keyframes: livingPulseKfs(round(at + 0.55), Math.max(at + 1.6, dur), 0.9, 1, 0.96, 1.12),
    loop: false, timeOffset: 0,
  });

  if (p.sheen !== false) {
    const tSheen = round(at + 1.35, 3);
    const sheenSpan = round(rFinal * 0.82);
    element(out, slots, tag, 'sheen', 'rectangle', { x: aCx, y: embCy }, {
      width: 8, height: round(rFinal * 1.55), cornerRadius: 4, fillColor: '#ffffff', blendMode: 'screen', strokeWidth: 0, rotation: -28, opacity: 0,
    }, `${prefix}-sheen`, {
      keyframes: [
        { time: 0, properties: { x: round(aCx - sheenSpan), opacity: 0 } },
        { time: tSheen, properties: { x: round(aCx - sheenSpan), opacity: 0 } },
        { time: round(tSheen + 0.18, 3), properties: { x: aCx, opacity: 0.24 }, easing: 'linear' },
        { time: round(tSheen + 0.42, 3), properties: { x: round(aCx + sheenSpan), opacity: 0 }, easing: 'easeOutCubic' },
      ],
      loop: false, timeOffset: 0,
    });
  }

  const txtY = round(embCy + rFinal * 1.95);
  element(out, slots, tag, 'emb-title', 'text', { x: aCx, y: txtY }, {
    content: title, fontSize: 40, fontWeight: '800', letterSpacing: 6, color: '#f8fafc', fontFamily, justification: 'center', opacity: 0,
  }, `${prefix}-ttl`, { keyframes: fadeInKfs(at + 1.15, 0.45, 1), loop: false, timeOffset: 0 });
  if (typeof p.subtitle === 'string' && p.subtitle) {
    element(out, slots, tag, 'emb-sub', 'text', { x: aCx, y: round(txtY + 42) }, {
      content: p.subtitle, fontSize: 15, fontWeight: 'bold', letterSpacing: 3, color: accent, fontFamily, justification: 'center', opacity: 0,
    }, `${prefix}-sub`, { keyframes: fadeInKfs(at + 1.4, 0.45, 1), loop: false, timeOffset: 0 });
  }
}

const VALID_ICON_STAGES = new Set(['cloud', 'spinner', 'shield_check', 'check', 'lock', 'bell', 'upload', 'heart', 'star', 'bolt', 'play']);
const ICON_STAGE_ALIASES: Record<string, string> = {
  shield: 'shield_check',
  verified: 'shield_check',
  badge: 'shield_check',
  keychain: 'shield_check',
  security: 'shield_check',
  shield_ok: 'shield_check',
  hash: 'lock',
  key: 'lock',
  padlock: 'lock',
  encrypt: 'lock',
  crypto: 'lock',
  cipher: 'lock',
  loading: 'spinner',
  sync: 'spinner',
  syncing: 'spinner',
  progress: 'spinner',
  ring: 'spinner',
  loader: 'spinner',
  refresh: 'spinner',
  checkmark: 'check',
  done: 'check',
  ok: 'check',
  success: 'check',
  tick: 'check',
  cloud_upload: 'upload',
  download: 'upload',
  file: 'upload',
  sync_cloud: 'upload',
  lightning: 'bolt',
  zap: 'bolt',
  spark: 'bolt',
  flash: 'bolt',
  notification: 'bell',
  alert: 'bell',
  alarm: 'bell',
};

/**
 * Expand `reels_captions` into vertical-safe Stories/Reels HUD elements:
 * top segmented/continuous progress bar, optional corner markers, top pill with REC dot,
 * animated audio waveform card, and word-highlighted karaoke or multi-beat stacked captions.
 */
function expandReelsCaptions(
  out: Op[], slots: { n: number }, op: Op, index: number, tag: string, props: Record<string, unknown>,
  canvasW: number, canvasH: number, isDarkCanvas: boolean,
): void {
  const p = (op.params && typeof op.params === 'object' ? op.params : props) as Record<string, unknown>;
  const prefix = String(op.name ?? p.name ?? `reels${index}`);
  const portrait = canvasH > canvasW;
  const w = Math.max(320, num(op.width, canvasW - (portrait ? 160 : 200)));
  const cx = op.position !== undefined ? point(op.position, { x: canvasW / 2, y: canvasH / 2 }).x : round(canvasW * 0.5);
  const topY = portrait ? 160 : round(canvasH * 0.09);
  const dur = Math.max(1.2, num(op.duration ?? p.duration, 5.0));

  const accent = String(p.waveformColor ?? p.accentColor ?? p.accent ?? '#10b981');
  const highlight = String(p.highlightColor ?? '#fde047');
  const ink = String(p.textColor ?? (isDarkCanvas ? '#f8fafc' : '#0f172a'));
  const dimInk = isDarkCanvas ? 'rgba(226,232,240,0.68)' : 'rgba(51,65,85,0.68)';
  const pillText = p.pillText !== undefined ? String(p.pillText) : (p.pill !== undefined ? String(p.pill) : '');
  const showRecDot = p.showRecDot !== false;
  const fontFamily = String(p.fontFamily ?? 'Montserrat');

  // 1. Top Stories/Reels progress bar (continuous or segmented)
  if (p.progressBar !== false) {
    const segs = Math.min(8, Math.max(1, Math.round(num(p.progressSegments, 1))));
    const barW = Math.min(w, round(canvasW - 140));
    const barY = round(topY - 28);
    const gap = segs > 1 ? 10 : 0;
    const segW = round((barW - gap * (segs - 1)) / segs);
    const left0 = round(cx - barW * 0.5);
    for (let si = 0; si < segs; si++) {
      const sx = round(left0 + si * (segW + gap));
      element(out, slots, tag, `prog-bg-${si}`, 'rectangle', { x: round(sx + segW * 0.5), y: barY }, {
        width: segW, height: 6, cornerRadius: 3, fillColor: 'rgba(148,163,184,0.28)', strokeWidth: 0,
      }, `${prefix}-pbg-${si}`, { keyframes: null, loop: false, timeOffset: 0 });
      const sStart = round((si / segs) * dur, 3);
      const sEnd = round(((si + 1) / segs) * dur, 3);
      element(out, slots, tag, `prog-fill-${si}`, 'rectangle', { x: sx, y: barY }, {
        width: segW, height: 6, cornerRadius: 3, anchor: 'top-left', fillColor: accent, strokeWidth: 0, scaleX: 0.001, opacity: 1,
      }, `${prefix}-pfill-${si}`, {
        keyframes: [
          { time: 0, properties: { x: sx, scaleX: 0.001, opacity: 1 } },
          ...(sStart > 0.01 ? [{ time: sStart, properties: { x: sx, scaleX: 0.001, opacity: 1 } }] : []),
          { time: sEnd, properties: { x: sx, scaleX: 1, opacity: 1 }, easing: 'linear' },
        ],
        loop: false, timeOffset: 0,
      });
    }
  }

  // 2. Corner frame markers (strictly inside Reels safe zones)
  if (p.cornerMarkers === true) {
    const mW = Math.min(w + 20, canvasW - 110);
    const mTop = portrait ? 124 : round(topY - 4);
    const mBot = round(portrait ? canvasH - 300 : canvasH * 0.89);
    const mL = round(cx - mW * 0.5);
    const mR = round(cx + mW * 0.5);
    const arm = 26;
    const corners: Array<[string, number, number]> = [
      [`M ${mL} ${mTop + arm} L ${mL} ${mTop} L ${mL + arm} ${mTop}`, round(mL + arm * 0.5), round(mTop + arm * 0.5)],
      [`M ${mR - arm} ${mTop} L ${mR} ${mTop} L ${mR} ${mTop + arm}`, round(mR - arm * 0.5), round(mTop + arm * 0.5)],
      [`M ${mL} ${mBot - arm} L ${mL} ${mBot} L ${mL + arm} ${mBot}`, round(mL + arm * 0.5), round(mBot - arm * 0.5)],
      [`M ${mR - arm} ${mBot} L ${mR} ${mBot} L ${mR} ${mBot - arm}`, round(mR - arm * 0.5), round(mBot - arm * 0.5)],
    ];
    corners.forEach(([pathData, px, py], ci) => {
      element(out, slots, tag, `corner-${ci}`, 'path', { x: px, y: py }, {
        pathData, strokeColor: dimInk, strokeWidth: 2.5, fillColor: null, opacity: 0.72,
      }, `${prefix}-crn-${ci}`, { keyframes: null, loop: false, timeOffset: 0 });
    });
  }

  // 3. Top creator pill + pulsing REC indicator
  let cursorY = topY + (portrait ? 64 : 34);
  if (pillText) {
    const pillW = Math.min(w, Math.max(portrait ? round(w * 0.72) : 260, pillText.length * 16 + 76));
    element(out, slots, tag, 'pill-bg', 'rectangle', { x: cx, y: cursorY }, {
      width: pillW, height: 50, cornerRadius: 25,
      fillColor: isDarkCanvas ? 'rgba(15,23,42,0.88)' : 'rgba(255,255,255,0.92)',
      strokeColor: accent, strokeWidth: 1.5, ...ELEVATION_SHADOW,
    }, `${prefix}-pill`, { keyframes: fadeInKfs(0.05, 0.35, 1), loop: false, timeOffset: 0 });
    if (showRecDot) {
      const dotX = round(cx - pillW * 0.5 + 28);
      element(out, slots, tag, 'pill-dot', 'circle', { x: dotX, y: cursorY }, {
        radius: 6.5, fillColor: '#ef4444', strokeWidth: 0, opacity: 1,
      }, `${prefix}-dot`, {
        keyframes: [
          { time: 0, properties: { opacity: 1, scale: 1 } },
          { time: round(dur * 0.25, 3), properties: { opacity: 0.4, scale: 0.85 }, easing: 'easeInOutSine' },
          { time: round(dur * 0.5, 3), properties: { opacity: 1, scale: 1.15 }, easing: 'easeInOutSine' },
          { time: round(dur * 0.75, 3), properties: { opacity: 0.4, scale: 0.85 }, easing: 'easeInOutSine' },
          { time: round(dur, 3), properties: { opacity: 1, scale: 1 }, easing: 'easeInOutSine' },
        ],
        loop: false, timeOffset: 0,
      });
    }
    element(out, slots, tag, 'pill-txt', 'text', { x: round(cx + (showRecDot ? 10 : 0)), y: cursorY }, {
      content: pillText, fontSize: 20, fontWeight: '800', letterSpacing: 1.8, fontFamily, color: ink,
    }, `${prefix}-ptxt`, { keyframes: fadeInKfs(0.08, 0.35, 1), loop: false, timeOffset: 0 });
    cursorY += portrait ? 190 : 90;
  }

  // 4. Optional pulsing N-bar audio waveform card
  const barCount = Math.min(32, Math.max(0, Math.round(num(p.waveformBars, 14))));
  if (barCount > 0) {
    const wfW = Math.min(w, portrait ? Math.max(780, round(w * 0.98)) : 620);
    const wfH = portrait ? 280 : 120;
    element(out, slots, tag, 'wf-card', 'rectangle', { x: cx, y: cursorY }, {
      width: wfW, height: wfH, cornerRadius: 24,
      fillColor: isDarkCanvas ? 'rgba(15,23,42,0.72)' : 'rgba(241,245,249,0.9)',
      strokeColor: matchedAlphaRadial(accent, 0.55), strokeWidth: 1.5, ...ELEVATION_SHADOW,
    }, `${prefix}-wfcard`, { keyframes: null, loop: false, timeOffset: 0 });
    const step = (wfW - 96) / barCount;
    const barW = Math.max(8, Math.min(20, round(step * 0.56)));
    for (let bi = 0; bi < barCount; bi++) {
      const bx = round(cx - (wfW - 96) * 0.5 + (bi + 0.5) * step);
      const env = 0.42 + 0.58 * Math.sin(((bi + 0.5) / barCount) * Math.PI);
      const maxBarH = round(wfH * 0.68 * env);
      const s0 = round(0.35 + 0.55 * Math.abs(Math.sin(bi * 0.9)), 2);
      const s1 = round(0.35 + 0.65 * Math.abs(Math.cos(bi * 1.1)), 2);
      const s2 = round(0.35 + 0.6 * Math.abs(Math.sin(bi * 1.4 + 1)), 2);
      element(out, slots, tag, `wf-bar-${bi}`, 'rectangle', { x: bx, y: cursorY }, {
        width: barW, height: maxBarH, cornerRadius: round(barW * 0.5),
        fillColor: accent, strokeWidth: 0, scaleY: s0,
      }, `${prefix}-wfb-${bi}`, {
        keyframes: [
          { time: 0, properties: { scaleY: s0 } },
          { time: round(dur * 0.25, 3), properties: { scaleY: s1 }, easing: 'easeInOutSine' },
          { time: round(dur * 0.5, 3), properties: { scaleY: s2 }, easing: 'easeInOutSine' },
          { time: round(dur * 0.75, 3), properties: { scaleY: s0 }, easing: 'easeInOutSine' },
          { time: round(dur, 3), properties: { scaleY: s1 }, easing: 'easeInOutSine' },
        ],
        loop: false, timeOffset: 0,
      });
    }
    cursorY += round(wfH * 0.5 + (portrait ? 230 : 95));
  }

  // 5. Captions: either beat sequence (stacked headlines per window) OR word-by-word karaoke
  const beatsRaw = Array.isArray(p.beats) ? (p.beats as Array<Record<string, unknown>>) : null;
  if (beatsRaw && beatsRaw.length > 0) {
    const capY = portrait
      ? Math.min(round(canvasH - 380), Math.max(round(canvasH * 0.67), cursorY + 110))
      : Math.min(round(canvasH * 0.70), cursorY + 90);
    beatsRaw.slice(0, 6).forEach((b, bi) => {
      const bText = String(b.text ?? '').trim();
      if (!bText) return;
      const bStart = Math.max(0, num(b.start, (bi * dur) / beatsRaw.length));
      const bEnd = Math.min(dur, Math.max(bStart + 0.2, num(b.end, ((bi + 1) * dur) / beatsRaw.length)));
      const bAccent = String(b.accent ?? highlight);
      const isLast = bi === beatsRaw.length - 1;
      const pillW = Math.min(w, Math.max(portrait ? round(w * 0.98) : 320, round(bText.length * (portrait ? 34 : 26) + 84)));
      element(out, slots, tag, `beat-bg-${bi}`, 'rectangle', { x: cx, y: capY }, {
        width: pillW, height: portrait ? 136 : 82, cornerRadius: 20,
        fillColor: isDarkCanvas ? 'rgba(15,23,42,0.88)' : '#ffffff',
        strokeColor: bAccent, strokeWidth: 2, ...ELEVATION_SHADOW, opacity: bi === 0 ? 1 : 0, scale: bi === 0 ? 1 : 0.92,
      }, `${prefix}-bbg-${bi}`, {
        keyframes: [
          ...(bi === 0 ? [{ time: 0, properties: { opacity: 1, scale: 1 } }] : [{ time: 0, properties: { opacity: 0, scale: 0.92 } }, { time: round(bStart, 3), properties: { opacity: 0, scale: 0.92 } }, { time: round(Math.min(bEnd, bStart + 0.16), 3), properties: { opacity: 1, scale: 1 }, easing: 'easeOutBack' }]),
          ...(isLast ? [{ time: round(dur, 3), properties: { opacity: 1, scale: 1 } }] : [{ time: round(Math.max(bStart + 0.16, bEnd - 0.12), 3), properties: { opacity: 1, scale: 1 } }, { time: round(bEnd, 3), properties: { opacity: 0, scale: 0.94 } }]),
        ],
        loop: false, timeOffset: 0,
      });
      element(out, slots, tag, `beat-txt-${bi}`, 'text', { x: cx, y: capY }, {
        content: bText, fontSize: portrait ? 54 : 42, fontWeight: '900', fontFamily,
        color: isDarkCanvas ? '#ffffff' : '#0f172a', maxWidth: w - 40, opacity: bi === 0 ? 1 : 0, scale: bi === 0 ? 1 : 0.92,
      }, `${prefix}-btxt-${bi}`, {
        keyframes: [
          ...(bi === 0 ? [{ time: 0, properties: { opacity: 1, scale: 1 } }] : [{ time: 0, properties: { opacity: 0, scale: 0.92 } }, { time: round(bStart, 3), properties: { opacity: 0, scale: 0.92 } }, { time: round(Math.min(bEnd, bStart + 0.16), 3), properties: { opacity: 1, scale: 1 }, easing: 'easeOutBack' }]),
          ...(isLast ? [{ time: round(dur, 3), properties: { opacity: 1, scale: 1 } }] : [{ time: round(Math.max(bStart + 0.16, bEnd - 0.12), 3), properties: { opacity: 1, scale: 1 } }, { time: round(bEnd, 3), properties: { opacity: 0, scale: 0.94 } }]),
        ],
        loop: false, timeOffset: 0,
      });
    });
    return;
  }

  const rawWords = Array.isArray(p.words)
    ? (p.words as unknown[]).map((w0) => String(w0).trim()).filter(Boolean)
    : String(p.title ?? 'SPEED BEATS PERFECTION EVERY SINGLE WEEK').trim().split(/\s+/).filter(Boolean);
  if (rawWords.length === 0) return;

  const fontSize = portrait ? (rawWords.length <= 6 ? 76 : 64) : 52;
  const lineH = Math.round(fontSize * 1.32);
  // Group words 1-2 per line cleanly inside w
  const lines: Array<Array<{ word: string; idx: number }>> = [];
  let curLine: Array<{ word: string; idx: number }> = [];
  let curChars = 0;
  const maxLineChars = portrait ? 13 : 22;
  rawWords.forEach((word, idx) => {
    const add = (curChars > 0 ? 1 : 0) + word.length;
    if (curLine.length > 0 && curChars + add > maxLineChars) {
      lines.push(curLine);
      curLine = [{ word, idx }];
      curChars = word.length;
    } else {
      curLine.push({ word, idx });
      curChars += add;
    }
  });
  if (curLine.length > 0) lines.push(curLine);

  const capStartY = portrait
    ? Math.min(round(canvasH - 420 - lines.length * lineH * 0.5), Math.max(round(canvasH * 0.65), cursorY + 80))
    : Math.min(round(canvasH * 0.72 - lines.length * lineH * 0.5), cursorY + 40);
  const stepDur = dur / rawWords.length;
  lines.forEach((line, li) => {
    const totalChars = line.reduce((s, it) => s + it.word.length, 0) + Math.max(0, line.length - 1);
    const charW = fontSize * 0.62;
    let xCursor = round(cx - (totalChars * charW) * 0.5);
    const ly = round(capStartY + li * lineH);
    line.forEach(({ word, idx }) => {
      const wordW = word.length * charW;
      const wx = round(xCursor + wordW * 0.5);
      xCursor += wordW + charW;
      const tOn = round(idx * stepDur, 3);
      const tOff = round((idx + 1) * stepDur, 3);
      const isFirst = idx === 0;
      const isLast = idx === rawWords.length - 1;
      const wordKfs: Array<{ time: number; properties: Record<string, unknown>; easing?: string }> = [];
      if (!isFirst) {
        wordKfs.push({ time: 0, properties: { fillColor: dimInk, scale: 1 } });
        if (tOn > 0.04) wordKfs.push({ time: round(Math.max(0.01, tOn - 0.03), 3), properties: { fillColor: dimInk, scale: 1 } });
      }
      wordKfs.push({ time: tOn, properties: { fillColor: highlight, scale: 1.07 }, easing: 'easeOutCubic' });
      if (!isLast) {
        wordKfs.push({ time: round(Math.max(tOn + 0.04, tOff - 0.03), 3), properties: { fillColor: highlight, scale: 1.07 } });
        wordKfs.push({ time: tOff, properties: { fillColor: ink, scale: 1 } });
      }
      wordKfs.push({ time: round(dur, 3), properties: { fillColor: isLast ? highlight : ink, scale: isLast ? 1.04 : 1 } });

      element(out, slots, tag, `word-${idx}`, 'text', { x: wx, y: ly }, {
        content: word, fontSize, fontWeight: '900', fontFamily,
        color: isFirst ? highlight : dimInk,
        strokeColor: isDarkCanvas ? '#020617' : 'rgba(255,255,255,0.65)', strokeWidth: 3,
        ...ELEVATION_SHADOW,
      }, `${prefix}-w-${idx}`, { keyframes: wordKfs, loop: false, timeOffset: 0 });
    });
  });
}

/**
 * Expand `gallery_frame` into an elevated architectural mat or rounded PiP cutaway card,
 * importing an image (`imageUrl`, optional `kenBurns` zoom & `mask`) and/or vector emblem (`svgUrl`/`svgString`)
 * paired with museum/editorial caption hierarchy.
 */
function expandGalleryFrame(
  out: Op[], slots: { n: number }, op: Op, index: number, tag: string, props: Record<string, unknown>,
  canvasW: number, canvasH: number, isDarkCanvas: boolean,
): void {
  const p = (op.params && typeof op.params === 'object' ? op.params : props) as Record<string, unknown>;
  const prefix = String(op.name ?? p.name ?? `frame${index}`);
  const portrait = canvasH > canvasW;
  const w = Math.max(220, num(op.width, portrait ? 760 : 620));
  const h = Math.max(220, num(op.height, portrait ? 760 : 600));
  const center = point(op.position, { x: portrait ? round(canvasW * 0.5) : round(canvasW * 0.31), y: round(canvasH * 0.5) });

  const matColor = String(p.matColor ?? (isDarkCanvas ? '#1e293b' : '#f4efe6'));
  const frameColor = String(p.frameColor ?? (isDarkCanvas ? '#e2e8f0' : '#1c1917'));
  const accent = String(p.accentColor ?? p.accent ?? '#d97706');
  const cornerRadius = Math.max(0, num(p.cornerRadius, portrait ? 28 : 4));
  const borderWidth = Math.max(1, num(p.borderWidth, portrait ? 6 : 2));
  const enterAt = Math.max(0, num(p.enterAt ?? p.at, 0.25));
  const dur = Math.max(1.2, num(op.duration ?? p.duration, 5.0));

  const matEnterKfs = [
    ...(enterAt > 0.02 ? [{ time: 0, properties: { opacity: 0, scale: 0.94 } }, { time: round(enterAt, 3), properties: { opacity: 0, scale: 0.94 } }] : [{ time: 0, properties: { opacity: 0.25, scale: 0.95 } }]),
    { time: round(Math.min(dur, enterAt + 0.55), 3), properties: { opacity: 1, scale: 1 }, easing: 'easeOutCubic' },
    { time: round(dur, 3), properties: { opacity: 1, scale: 1 } },
  ];

  // 1. Elevated architectural mat / PiP card base
  element(out, slots, tag, 'mat-card', 'rectangle', center, {
    width: w, height: h, cornerRadius,
    fillColor: matColor, strokeColor: frameColor, strokeWidth: borderWidth,
    ...(p.shadow === false ? {} : ELEVATION_SHADOW), opacity: 0, scale: 0.94,
  }, `${prefix}-mat`, { keyframes: matEnterKfs, loop: false, timeOffset: 0 });

  // 2. Inner hairline architectural rule
  const pad = Math.round(Math.min(w, h) * 0.08);
  element(out, slots, tag, 'mat-rule', 'rectangle', center, {
    width: Math.max(80, w - pad), height: Math.max(80, h - pad), cornerRadius: Math.max(0, cornerRadius - 8),
    fillColor: null, strokeColor: accent, strokeWidth: 1, opacity: 0, scale: 0.94,
  }, `${prefix}-rule`, { keyframes: matEnterKfs, loop: false, timeOffset: 0 });

  // 3. Optional top tab badge (PiP cutaway label)
  const badgeText = p.badgeText ?? p.badge;
  if (typeof badgeText === 'string' && badgeText.trim()) {
    const bw = Math.min(w - 40, Math.max(180, badgeText.trim().length * 13 + 48));
    const bx = round(center.x - w * 0.5 + bw * 0.5 + 24);
    const by = round(center.y - h * 0.5 - 6);
    element(out, slots, tag, 'badge-bg', 'rectangle', { x: bx, y: by }, {
      width: bw, height: 38, cornerRadius: 19, fillColor: accent, strokeWidth: 0, ...ELEVATION_SHADOW, opacity: 0,
    }, `${prefix}-bg`, { keyframes: fadeInKfs(enterAt + 0.15, 0.4, 1), loop: false, timeOffset: 0 });
    element(out, slots, tag, 'badge-txt', 'text', { x: bx, y: by }, {
      content: badgeText.trim(), fontSize: 15, fontWeight: '800', letterSpacing: 1.5, color: '#ffffff', opacity: 0,
    }, `${prefix}-btxt`, { keyframes: fadeInKfs(enterAt + 0.15, 0.4, 1), loop: false, timeOffset: 0 });
  }

  // 4. Optional imported hero image inside the frame (claims $N slot!)
  const imageUrl = typeof p.imageUrl === 'string' ? p.imageUrl.trim() : '';
  if (imageUrl) {
    const imgSlot = slots.n++;
    const imgW = Math.max(120, round(w - pad * 1.4));
    const imgH = Math.max(120, round(h - pad * 1.4));
    const maskVal = typeof p.mask === 'string' ? p.mask : (portrait ? 'rounded' : undefined);
    out.push({
      type: 'import_image',
      url: imageUrl,
      position: [center.x, center.y],
      maxWidth: imgW,
      maxHeight: imgH,
      ...(maskVal ? { mask: maskVal } : {}),
      name: `${prefix}-img`,
      _step: `${tag} image`,
    });
    const useKenBurns = p.kenBurns !== false;
    const kbDrift = useKenBurns ? (portrait ? 12 : 16) : 0;
    out.push({
      type: 'keyframe_animate',
      itemId: `$${imgSlot}`,
      keyframes: [
        ...(enterAt > 0.02
          ? [
              { time: 0, properties: { opacity: 0, scale: 1.0, x: round(center.x - kbDrift) } },
              { time: round(enterAt, 3), properties: { opacity: 0, scale: 1.0, x: round(center.x - kbDrift) } },
            ]
          : [{ time: 0, properties: { opacity: 0.25, scale: 1.0, x: round(center.x - kbDrift) } }]),
        { time: round(Math.min(dur, enterAt + 0.55), 3), properties: { opacity: 1, scale: useKenBurns ? 1.04 : 1.0, x: round(center.x - kbDrift * 0.65) }, easing: 'linear' },
        { time: round(dur, 3), properties: { opacity: 1, scale: useKenBurns ? 1.15 : 1.0, x: round(center.x + kbDrift) }, easing: 'linear' },
      ],
      loop: false, timeOffset: 0, _step: `${tag} image keyframes`,
    });
  }

  // 5. Optional corner vector SVG emblem (claims $N slot!)
  const svgUrl = typeof p.svgUrl === 'string' ? p.svgUrl.trim() : '';
  const svgString = typeof p.svgString === 'string' ? p.svgString : '';
  if (svgUrl || svgString) {
    const svgSlot = slots.n++;
    const svgPosX = portrait ? round(center.x + w * 0.34) : Math.min(canvasW - 130, round(center.x + w * 0.5 + 310));
    const svgPosY = portrait ? round(center.y + h * 0.34) : Math.min(canvasH - 110, round(canvasH * 0.80));
    out.push({
      type: 'import_svg',
      ...(svgString ? { svgString } : { url: svgUrl }),
      position: [svgPosX, svgPosY],
      scale: num(p.svgScale, 0.28),
      name: `${prefix}-svg`,
      _step: `${tag} svg`,
    });
    out.push({
      type: 'keyframe_animate',
      itemId: `$${svgSlot}`,
      keyframes: fadeInKfs(enterAt + 0.85, 0.55, 1),
      loop: false, timeOffset: 0, _step: `${tag} svg keyframes`,
    });
  }

  // 6. Museum / editorial caption typography (beside frame in landscape, below frame in portrait)
  const kicker = typeof p.kicker === 'string' ? p.kicker.trim() : '';
  const title = typeof p.title === 'string' ? p.title.trim() : '';
  const subtitle = typeof p.subtitle === 'string' ? p.subtitle.trim() : '';
  if (kicker || title || subtitle) {
    const tx = portrait ? center.x : Math.min(canvasW - 180, round(center.x + w * 0.5 + (canvasW - (center.x + w * 0.5)) * 0.5));
    let ty = portrait ? Math.min(canvasH - 220, round(center.y + h * 0.5 + 78)) : round(canvasH * 0.30);
    const maxTW = portrait ? w : Math.max(240, canvasW - (center.x + w * 0.5) - 96);
    const titleInk = isDarkCanvas ? '#f8fafc' : '#1c1917';
    const subInk = isDarkCanvas ? '#cbd5e1' : '#57534e';
    if (kicker) {
      element(out, slots, tag, 'kicker', 'text', { x: tx, y: ty }, {
        content: kicker, fontSize: 18, fontWeight: '700', letterSpacing: 2.2, color: accent, maxWidth: maxTW, opacity: 0,
      }, `${prefix}-kick`, { keyframes: fadeInKfs(enterAt + 0.45, 0.45, 1), loop: false, timeOffset: 0 });
      ty += 56;
    }
    if (title) {
      element(out, slots, tag, 'title', 'text', { x: tx, y: ty }, {
        content: title, fontSize: portrait ? 52 : 58, fontWeight: '800', fontFamily: 'Playfair Display', color: titleInk, maxWidth: maxTW, opacity: 0,
      }, `${prefix}-title`, { keyframes: fadeInKfs(enterAt + 0.65, 0.5, 1), loop: false, timeOffset: 0 });
      ty += portrait ? 68 : 84;
    }
    if (subtitle) {
      element(out, slots, tag, 'subtitle', 'text', { x: tx, y: ty }, {
        content: subtitle, fontSize: 20, fontWeight: '500', color: subInk, maxWidth: maxTW, opacity: 0,
      }, `${prefix}-sub`, { keyframes: fadeInKfs(enterAt + 0.85, 0.5, 1), loop: false, timeOffset: 0 });
    }
  }
}

function expandIconMorph(
  out: Op[], slots: { n: number }, op: Op, index: number, tag: string, props: Record<string, unknown>,
): void {
  const pos = point(op.position, { x: 240, y: 120 });
  const w = Math.max(280, num(op.width, 800));
  const h = Math.max(240, num(op.height, 480));
  const prefix = String(op.name ?? `icon${index}`);
  const p = (op.params && typeof op.params === 'object' ? op.params : props) as Record<string, unknown>;

  const rawStages = Array.isArray(p.stages) && p.stages.length > 0 ? p.stages.map(String) : ['cloud', 'spinner', 'shield_check'];
  const stages = rawStages.map((s) => {
    const key = s.trim().toLowerCase().replace(/[\s-]+/g, '_');
    return ICON_STAGE_ALIASES[key] ?? (VALID_ICON_STAGES.has(key) ? key : s);
  });
  if (stages.length < 2 || stages.length > 5) {
    throw new BatchMacroError(`${tag}: icon_morph requires 2 to 5 stages (got ${stages.length}).`);
  }
  stages.forEach((st, si) => {
    if (!VALID_ICON_STAGES.has(st)) {
      throw new BatchMacroError(`${tag}: icon_morph stages[${si}] "${rawStages[si] ?? st}" is unknown. Supported: ${[...VALID_ICON_STAGES].join(', ')}.`);
    }
  });

  const accent = String(p.accent ?? '#38bdf8');
  const successColor = String(p.successColor ?? '#10b981');
  const fontFamily = String(p.fontFamily ?? 'Inter, sans-serif');
  const at = Math.max(0, num(p.at, 0.08));
  const dur = Math.max(1.2, num(op.duration ?? p.duration, 3.4));
  const captions = Array.isArray(p.captions) ? p.captions.map(String) : [];

  const cx = round(pos.x + w * 0.5);
  const cy = round(pos.y + h * 0.44);
  const stageR = Math.min(w, h) * 0.22;
  const stepSpan = dur / stages.length;

  // Ambient circular stage frame + screen halo
  element(out, slots, tag, 'stage-glow', 'circle', { x: cx, y: cy }, {
    radius: round(stageR * 1.52), fillColor: `radial(circle, ${accent}, transparent)`, blendMode: 'screen', strokeWidth: 0, opacity: 0,
  }, `${prefix}-glow`, {
    keyframes: livingPulseKfs(at + 0.2, Math.max(at + 1.6, dur), 0.18, 0.34, 0.96, 1.07),
    loop: false, timeOffset: 0,
  });
  element(out, slots, tag, 'stage-halo', 'circle', { x: cx, y: cy }, {
    radius: round(stageR * 1.18), fillColor: depthCardFill('#0f172a'), strokeColor: accent, strokeWidth: 2,
    ...(p.flat === true ? {} : ELEVATION_SHADOW), opacity: 0,
  }, `${prefix}-halo`, {
    keyframes: [
      { time: 0, properties: { opacity: 0, strokeColor: accent } },
      { time: round(at + 0.15, 3), properties: { opacity: 0.94, strokeColor: accent }, easing: 'easeOutCubic' },
      { time: round(at + dur - stepSpan * 0.8, 3), properties: { opacity: 1, strokeColor: successColor }, easing: 'easeInOutSine' },
    ],
    loop: false, timeOffset: 0,
  });

  const finalCue = round(at + (stages.length - 1) * stepSpan, 3);
  if (p.ripple !== false) {
    element(out, slots, tag, 'ripple', 'circle', { x: cx, y: cy }, {
      radius: round(stageR * 1.12), fillColor: null, strokeColor: successColor, strokeWidth: 4, opacity: 0, scale: 0.75,
    }, `${prefix}-rip`, {
      keyframes: [
        { time: 0, properties: { opacity: 0, scale: 0.75 } },
        { time: finalCue, properties: { opacity: 0, scale: 0.75 } },
        { time: round(finalCue + 0.12, 3), properties: { opacity: 0.85, scale: 0.95 }, easing: 'easeOutCubic' },
        { time: round(Math.min(at + dur, finalCue + 0.9), 3), properties: { opacity: 0, scale: 2.1 }, easing: 'easeOutCubic' },
      ],
      loop: false, timeOffset: 0,
    });
  }

  stages.forEach((st, si) => {
    const tIn = round(at + si * stepSpan, 3);
    const tSettled = round(tIn + Math.min(0.28, stepSpan * 0.35), 3);
    const isLast = si === stages.length - 1;
    const tOutStart = round(tIn + stepSpan - 0.15, 3);
    const tOut = round(tIn + stepSpan + 0.05, 3);
    const col = isLast ? successColor : accent;

    const kfs = isLast ? [
      { time: 0, properties: { opacity: 0, scale: 0.4 } },
      { time: tIn, properties: { opacity: 0, scale: 0.4 } },
      { time: tSettled, properties: { opacity: 1, scale: 1 }, easing: 'easeOutBack' },
    ] : si === 0 ? [
      { time: 0, properties: { opacity: 1, scale: 1 } },
      { time: Math.max(0.15, tOutStart), properties: { opacity: 1, scale: 1 } },
      { time: tOut, properties: { opacity: 0, scale: 0.55 }, easing: 'easeOutCubic' },
    ] : [
      { time: 0, properties: { opacity: 0, scale: 0.5 } },
      { time: tIn, properties: { opacity: 0, scale: 0.5 } },
      { time: tSettled, properties: { opacity: 1, scale: 1 }, easing: 'easeOutCubic' },
      { time: Math.max(tSettled + 0.05, tOutStart), properties: { opacity: 1, scale: 1 } },
      { time: tOut, properties: { opacity: 0, scale: 0.55 }, easing: 'easeOutCubic' },
    ];

    if (st === 'spinner') {
      const spinR = round(stageR * 0.56);
      const circ = round(Math.PI * 2 * spinR, 1);
      element(out, slots, tag, `spin-${si}`, 'circle', { x: cx, y: cy }, {
        radius: spinR, fillColor: null, strokeColor: col, strokeWidth: 9, strokeCap: 'round',
        dashArray: [round(circ * 0.72), round(circ * 0.28)], opacity: 0, scale: 0.5,
      }, `${prefix}-st-${si}`, {
        keyframes: [
          { time: 0, properties: { opacity: 0, scale: 0.5, rotation: 0 } },
          { time: tIn, properties: { opacity: 0, scale: 0.5, rotation: 0 } },
          { time: tSettled, properties: { opacity: 1, scale: 1, rotation: 110 }, easing: 'linear' },
          { time: Math.max(tSettled + 0.05, tOutStart), properties: { opacity: 1, scale: 1, rotation: 420 }, easing: 'linear' },
          ...(isLast ? [] : [{ time: tOut, properties: { opacity: 0, scale: 0.55, rotation: 480 }, easing: 'easeOutCubic' }]),
        ],
        loop: false, timeOffset: 0,
      });
    } else {
      const ip = iconPathAt(st, cx, cy, round(stageR * 0.62));
      element(out, slots, tag, `st-${si}`, 'path', null, {
        pathData: ip.mainD, fillColor: ip.subType === 'check' ? 'rgba(16,185,129,0.16)' : null,
        strokeColor: col, strokeWidth: 6, strokeCap: 'round', strokeJoin: 'round', opacity: si === 0 ? 1 : 0,
      }, `${prefix}-st-${si}`, { keyframes: kfs, loop: false, timeOffset: 0 });
      if (ip.subD) {
        const subKfs = ip.subType === 'check' ? [
          { time: 0, properties: { trimEnd: 0, opacity: 0 } },
          { time: round(tSettled + 0.04, 3), properties: { trimEnd: 0, opacity: 1 } },
          { time: round(tSettled + 0.4, 3), properties: { trimEnd: 1, opacity: 1 }, easing: 'easeOutCubic' },
        ] : kfs;
        element(out, slots, tag, `stsub-${si}`, 'path', null, {
          pathData: ip.subD, fillColor: null, strokeColor: col, strokeWidth: 6, strokeCap: 'round', strokeJoin: 'round', opacity: si === 0 ? 1 : 0,
        }, `${prefix}-sub-${si}`, { keyframes: subKfs, loop: false, timeOffset: 0 });
      }
    }

    if (captions[si]) {
      const capY = round(cy + stageR + 54);
      const capKfs = isLast ? [
        { time: 0, properties: { opacity: 0 } },
        { time: tIn, properties: { opacity: 0 } },
        { time: round(tIn + 0.25, 3), properties: { opacity: 1 }, easing: 'easeOutCubic' },
      ] : si === 0 ? [
        { time: 0, properties: { opacity: 1 } },
        { time: Math.max(0.15, tOutStart), properties: { opacity: 1 } },
        { time: tOut, properties: { opacity: 0 }, easing: 'easeOutCubic' },
      ] : [
        { time: 0, properties: { opacity: 0 } },
        { time: tIn, properties: { opacity: 0 } },
        { time: round(tIn + 0.25, 3), properties: { opacity: 1 }, easing: 'easeOutCubic' },
        { time: Math.max(tIn + 0.3, tOutStart), properties: { opacity: 1 } },
        { time: tOut, properties: { opacity: 0 }, easing: 'easeOutCubic' },
      ];
      element(out, slots, tag, `cap-${si}`, 'text', { x: cx, y: capY }, {
        content: captions[si]!, fontSize: 22, fontWeight: '800', letterSpacing: 1.5,
        color: isLast ? successColor : '#e2e8f0', fontFamily, justification: 'center', opacity: si === 0 ? 1 : 0,
      }, `${prefix}-cap-${si}`, { keyframes: capKfs, loop: false, timeOffset: 0 });
    }
  });
}

const REGION_LANDMASSES: Record<string, Array<{ name: string; pts: Array<[number, number]> }>> = {
  north_atlantic: [
    { name: 'na', pts: [[0.0, 0.14], [0.16, 0.13], [0.24, 0.20], [0.30, 0.28], [0.33, 0.35], [0.29, 0.43], [0.25, 0.50], [0.21, 0.59], [0.19, 0.72], [0.14, 0.78], [0.06, 0.86], [0.0, 0.88]] },
    { name: 'gl', pts: [[0.35, 0.04], [0.46, 0.04], [0.51, 0.12], [0.45, 0.22], [0.38, 0.18], [0.34, 0.10]] },
    { name: 'ie', pts: [[0.65, 0.30], [0.69, 0.29], [0.70, 0.37], [0.66, 0.39], [0.64, 0.35]] },
    { name: 'gb', pts: [[0.71, 0.20], [0.76, 0.18], [0.77, 0.29], [0.78, 0.38], [0.72, 0.39], [0.72, 0.30]] },
    { name: 'eu', pts: [[0.76, 0.42], [0.88, 0.32], [1.0, 0.24], [1.0, 0.84], [0.84, 0.78], [0.73, 0.67], [0.72, 0.58], [0.78, 0.53], [0.76, 0.47]] },
  ],
  world: [
    { name: 'nam', pts: [[0.06, 0.16], [0.26, 0.14], [0.32, 0.34], [0.24, 0.48], [0.14, 0.44], [0.08, 0.28]] },
    { name: 'sam', pts: [[0.24, 0.52], [0.34, 0.56], [0.33, 0.78], [0.25, 0.88], [0.22, 0.68]] },
    { name: 'euaf', pts: [[0.44, 0.18], [0.62, 0.16], [0.60, 0.42], [0.62, 0.64], [0.53, 0.80], [0.46, 0.56], [0.43, 0.36]] },
    { name: 'asia', pts: [[0.62, 0.16], [0.90, 0.18], [0.92, 0.44], [0.78, 0.54], [0.64, 0.46]] },
    { name: 'aus', pts: [[0.78, 0.66], [0.90, 0.66], [0.91, 0.80], [0.79, 0.80]] },
  ],
  pacific: [
    { name: 'easia', pts: [[0.0, 0.14], [0.20, 0.16], [0.24, 0.38], [0.16, 0.58], [0.0, 0.66]] },
    { name: 'aus', pts: [[0.14, 0.68], [0.28, 0.66], [0.30, 0.84], [0.14, 0.86]] },
    { name: 'wus', pts: [[0.76, 0.12], [1.0, 0.12], [1.0, 0.82], [0.84, 0.62], [0.74, 0.38]] },
  ],
  americas: [
    { name: 'na', pts: [[0.14, 0.08], [0.56, 0.10], [0.62, 0.32], [0.42, 0.46], [0.24, 0.42], [0.14, 0.24]] },
    { name: 'sa', pts: [[0.46, 0.48], [0.72, 0.54], [0.68, 0.84], [0.52, 0.92], [0.46, 0.68]] },
  ],
  europe_asia: [
    { name: 'eu', pts: [[0.06, 0.22], [0.30, 0.16], [0.36, 0.46], [0.22, 0.62], [0.08, 0.52]] },
    { name: 'asia', pts: [[0.34, 0.16], [0.92, 0.18], [0.90, 0.58], [0.64, 0.68], [0.38, 0.52]] },
  ],
};

function expandRouteMap(
  out: Op[], slots: { n: number }, op: Op, index: number, tag: string, props: Record<string, unknown>,
): void {
  const pos = point(op.position, { x: 40, y: 40 });
  const w = Math.max(360, num(op.width, 1200));
  const h = Math.max(240, num(op.height, 640));
  const prefix = String(op.name ?? `map${index}`);
  const p = (op.params && typeof op.params === 'object' ? op.params : props) as Record<string, unknown>;

  const region = String(p.region ?? 'north_atlantic');
  const accent = String(p.accent ?? '#22d3ee');
  const landColor = String(p.landColor ?? '#1e293b');
  const oceanColor = p.oceanColor ? String(p.oceanColor) : null;
  const fontFamily = String(p.fontFamily ?? 'Inter, sans-serif');
  const at = Math.max(0, num(p.at, 0.08));
  const dur = Math.max(1.0, num(op.duration ?? p.duration, 3.6));

  const mapTop = p.title ? pos.y + 56 : pos.y;
  const mapH = Math.max(180, pos.y + h - mapTop);

  if (oceanColor) {
    element(out, slots, tag, 'ocean', 'rectangle', { x: round(pos.x + w * 0.5), y: round(mapTop + mapH * 0.5) }, {
      width: w, height: mapH, cornerRadius: 16, fillColor: oceanColor, strokeColor: 'rgba(148,163,184,0.18)', strokeWidth: 1,
    }, `${prefix}-ocean`, { keyframes: null, loop: false, timeOffset: 0 });
  }
  if (p.graticule !== false) {
    element(out, slots, tag, 'graticule', 'path', null, {
      pathData: buildGridPathData(pos.x, mapTop, w, mapH, 72), strokeColor: '#38bdf8', strokeWidth: 1, dashArray: [4, 6], fillColor: null, opacity: 0.14,
    }, `${prefix}-grat`, { keyframes: null, loop: false, timeOffset: 0 });
  }

  const rawLand = Array.isArray(p.landmasses) ? p.landmasses : (REGION_LANDMASSES[region] ?? REGION_LANDMASSES.north_atlantic)!;
  if (rawLand.length > 24) throw new BatchMacroError(`${tag}: route_map supports at most 24 landmasses.`);
  rawLand.forEach((lm, li) => {
    const obj = lm && typeof lm === 'object' ? (lm as Record<string, unknown>) : null;
    const pts = obj && Array.isArray(obj.points) ? obj.points : (obj && Array.isArray(obj.pts) ? obj.pts : []);
    if (pts.length < 3) return;
    const segs = pts.map((pt) => {
      const q = finitePoint(pt);
      if (!q) return [pos.x, mapTop];
      const useNorm = q.x >= 0 && q.x <= 1 && q.y >= 0 && q.y <= 1;
      return [round(useNorm ? pos.x + q.x * w : q.x), round(useNorm ? mapTop + q.y * mapH : q.y)];
    });
    element(out, slots, tag, `land-${li}`, 'path', null, {
      segments: segs, closed: true, smooth: true,
      fillColor: String(obj?.fill ?? landColor), strokeColor: 'rgba(148,163,184,0.34)', strokeWidth: 1.4, opacity: 0.96,
    }, `${prefix}-land-${li}`, { keyframes: null, loop: false, timeOffset: 0 });
  });

  if (typeof p.title === 'string' && p.title) {
    element(out, slots, tag, 'title', 'text', { x: pos.x, y: pos.y }, {
      content: p.title, fontSize: 28, fontWeight: 'bold', letterSpacing: 2, color: '#f8fafc', fontFamily, anchor: 'top-left', justification: 'left', opacity: 0,
    }, `${prefix}-ttl`, { keyframes: fadeInKfs(at, 0.3, 1), loop: false, timeOffset: 0 });
  }
  if (typeof p.subtitle === 'string' && p.subtitle) {
    element(out, slots, tag, 'sub', 'text', { x: pos.x, y: round(pos.y + 32) }, {
      content: p.subtitle, fontSize: 13, color: '#94a3b8', fontFamily, anchor: 'top-left', justification: 'left', opacity: 0,
    }, `${prefix}-sub`, { keyframes: fadeInKfs(at + 0.05, 0.3, 1), loop: false, timeOffset: 0 });
  }

  const defaultHubs = [
    { id: 'NYC', label: 'NYC', x: 0.25, y: 0.50, color: accent },
    { id: 'DUBLIN', label: 'DUBLIN', x: 0.67, y: 0.34, color: '#fbbf24' },
    { id: 'LISBON', label: 'LISBON', x: 0.73, y: 0.62, color: '#f472b6' },
  ];
  const rawHubs = Array.isArray(p.hubs) ? p.hubs : defaultHubs;
  if (rawHubs.length > 24) throw new BatchMacroError(`${tag}: route_map supports at most 24 hubs.`);
  const hubCoord = new Map<string, { x: number; y: number; color: string; label: string }>();
  rawHubs.forEach((rawH, hi) => {
    const hObj = (rawH && typeof rawH === 'object' ? rawH : {}) as Record<string, unknown>;
    const id = String(hObj.id ?? hObj.label ?? `H${hi + 1}`);
    const label = String(hObj.label ?? id);
    const rx = num(hObj.x, 0.5);
    const ry = num(hObj.y, 0.5);
    const useNorm = rx >= 0 && rx <= 1 && ry >= 0 && ry <= 1;
    const hx = round(useNorm ? pos.x + rx * w : rx);
    const hy = round(useNorm ? mapTop + ry * mapH : ry);
    const col = String(hObj.color ?? accent);
    hubCoord.set(id, { x: hx, y: hy, color: col, label });
  });

  const defaultRoutes = [
    { from: 'NYC', to: 'DUBLIN', color: accent, curve: -0.22 },
    { from: 'NYC', to: 'LISBON', color: '#fbbf24', curve: 0.2 },
    { from: 'DUBLIN', to: 'LISBON', color: '#f472b6', curve: -0.18 },
  ];
  const rawRoutes = Array.isArray(p.routes) ? p.routes : (p.hubs === undefined ? defaultRoutes : []);
  if (rawRoutes.length > 24) throw new BatchMacroError(`${tag}: route_map supports at most 24 routes.`);

  rawRoutes.forEach((rawR, ri) => {
    const r = (rawR && typeof rawR === 'object' ? rawR : {}) as Record<string, unknown>;
    const aHub = hubCoord.get(String(r.from ?? ''));
    const bHub = hubCoord.get(String(r.to ?? ''));
    if (!aHub || !bHub) {
      throw new BatchMacroError(`${tag}: route_map routes[${ri}] references unknown hub (${String(r.from)} -> ${String(r.to)}).`);
    }
    const rCol = String(r.color ?? aHub.color);
    const curve = num(r.curve, -0.22);
    const dx = bHub.x - aHub.x;
    const dy = bHub.y - aHub.y;
    const cxCtrl = round((aHub.x + bHub.x) * 0.5 - dy * curve);
    const cyCtrl = round((aHub.y + bHub.y) * 0.5 + dx * curve);
    const arcD = `M ${aHub.x} ${aHub.y} Q ${cxCtrl} ${cyCtrl} ${bHub.x} ${bHub.y}`;
    const tR = round(num(r.at, at + 0.25 + ri * 0.42), 3);
    const tEnd = round(Math.min(at + dur - 0.15, tR + 1.05), 3);
    const drawKfs = (targetOp: number) => [
      { time: 0, properties: { trimEnd: 0, opacity: 0 } },
      { time: tR, properties: { trimEnd: 0, opacity: targetOp } },
      { time: tEnd, properties: { trimEnd: 1, opacity: targetOp }, easing: 'easeInOutSine' },
    ];
    element(out, slots, tag, `arc-glow-${ri}`, 'path', null, {
      pathData: arcD, fillColor: null, strokeColor: rCol, strokeWidth: 9, strokeCap: 'round', opacity: 0,
    }, `${prefix}-ag-${ri}`, { keyframes: drawKfs(0.24), loop: false, timeOffset: 0 });
    element(out, slots, tag, `arc-${ri}`, 'path', null, {
      pathData: arcD, fillColor: null, strokeColor: rCol, strokeWidth: 3.2, strokeCap: 'round', opacity: 0,
    }, `${prefix}-a-${ri}`, { keyframes: drawKfs(1), loop: false, timeOffset: 0 });
  });

  [...hubCoord.entries()].forEach(([, hInfo], hi) => {
    const tH = round(at + 0.12 + hi * 0.25, 3);
    element(out, slots, tag, `hglow-${hi}`, 'circle', { x: hInfo.x, y: hInfo.y }, {
      radius: 26, fillColor: `radial(circle, ${hInfo.color}, transparent)`, blendMode: 'screen', strokeWidth: 0, opacity: 0,
    }, `${prefix}-hg-${hi}`, {
      keyframes: livingPulseKfs(tH + 0.15, Math.max(tH + 1.4, at + dur), 0.24, 0.48, 0.92, 1.15),
      loop: false, timeOffset: 0,
    });
    element(out, slots, tag, `hpulse-${hi}`, 'circle', { x: hInfo.x, y: hInfo.y }, {
      radius: 16, fillColor: null, strokeColor: hInfo.color, strokeWidth: 2, opacity: 0, scale: 0.4,
    }, `${prefix}-hp-${hi}`, {
      keyframes: [
        { time: 0, properties: { opacity: 0, scale: 0.4 } },
        { time: tH, properties: { opacity: 0.75, scale: 0.5 } },
        { time: round(Math.min(at + dur, tH + 0.9), 3), properties: { opacity: 0, scale: 1.9 }, easing: 'easeOutCubic' },
      ],
      loop: false, timeOffset: 0,
    });
    element(out, slots, tag, `hdot-${hi}`, 'circle', { x: hInfo.x, y: hInfo.y }, {
      radius: 6, fillColor: '#ffffff', strokeColor: hInfo.color, strokeWidth: 3,
      ...(p.flat === true ? {} : ELEVATION_SHADOW), opacity: 0,
    }, `${prefix}-hd-${hi}`, { keyframes: fadeInKfs(tH, 0.25, 1), loop: false, timeOffset: 0 });
    const labelLeftSide = hInfo.x < pos.x + w * 0.45;
    element(out, slots, tag, `hlbl-${hi}`, 'text', { x: round(hInfo.x + (labelLeftSide ? -14 : 14)), y: round(hInfo.y - 10) }, {
      content: hInfo.label, fontSize: 15, fontWeight: 'bold', letterSpacing: 1.2, color: '#f8fafc', fontFamily,
      anchor: labelLeftSide ? 'top-right' : 'top-left', justification: labelLeftSide ? 'right' : 'left', opacity: 0,
    }, `${prefix}-hl-${hi}`, { keyframes: fadeInKfs(tH + 0.06, 0.25, 1), loop: false, timeOffset: 0 });
  });
}

function expandSequenceDiagram(
  out: Op[], slots: { n: number }, op: Op, index: number, tag: string, props: Record<string, unknown>,
): void {
  const pos = point(op.position, { x: 80, y: 68 });
  const w = Math.max(380, num(op.width, 1120));
  const h = Math.max(360, num(op.height, 580));
  const prefix = String(op.name ?? `seq${index}`);
  const p = (op.params && typeof op.params === 'object' ? op.params : props) as Record<string, unknown>;

  const rawActors = Array.isArray(p.actors) ? p.actors : [];
  const rawMsgs = Array.isArray(p.messages) ? p.messages : [];
  if (rawActors.length < 2 || rawActors.length > 8) {
    throw new BatchMacroError(`${tag}: sequence_diagram requires 2 to 8 actors (got ${rawActors.length}).`);
  }
  if (rawMsgs.length < 1 || rawMsgs.length > 16) {
    throw new BatchMacroError(`${tag}: sequence_diagram requires 1 to 16 messages (got ${rawMsgs.length}).`);
  }

  const accent = String(p.accent ?? '#38bdf8');
  const fontFamily = String(p.fontFamily ?? 'Inter, sans-serif');
  const at = Math.max(0, num(p.at, 0.08));
  const dur = Math.max(1.2, num(op.duration ?? p.duration, 3.6));
  const seqHorizon = Math.max(at + dur, 3.85);

  let bodyTop = pos.y;
  if (typeof p.title === 'string' && p.title) {
    element(out, slots, tag, 'title', 'text', { x: pos.x, y: pos.y }, {
      content: p.title, fontSize: 28, fontWeight: '800', color: '#f8fafc', fontFamily, anchor: 'top-left', justification: 'left', opacity: 0,
    }, `${prefix}-ttl`, { keyframes: fadeInKfs(at, 0.3, 1), loop: false, timeOffset: 0 });
    bodyTop += 52;
  }

  const actorBoxW = Math.min(208, round(w / (rawActors.length * 1.42)));
  const actorBoxH = 48;
  const actorCy = round(bodyTop + actorBoxH * 0.5);
  const lineTop = round(actorCy + actorBoxH * 0.5 + 8);
  const lineBot = round(pos.y + h - 18);
  const spanW = w - actorBoxW;
  const laneW = Math.min(round(actorBoxW + 24), round(w / Math.max(1, rawActors.length) - 10));

  type ActorEntry = { x: number; color: string; id: string; label: string };
  const actorList: ActorEntry[] = [];
  const actorMap = new Map<string, ActorEntry>();
  const actorLowerMap = new Map<string, ActorEntry>();
  rawActors.forEach((rawA, ai) => {
    const a = (rawA && typeof rawA === 'object' ? rawA : { id: String(rawA), label: String(rawA) }) as Record<string, unknown>;
    const id = String(a.id ?? a.label ?? `A${ai + 1}`);
    const label = String(a.label ?? id);
    const col = String(a.color ?? accent);
    const ax = round(pos.x + actorBoxW * 0.5 + (spanW * ai) / (rawActors.length - 1));
    const entry: ActorEntry = { x: ax, color: col, id, label };
    actorList.push(entry);
    actorMap.set(id, entry);
    actorLowerMap.set(id.trim().toLowerCase(), entry);
    actorLowerMap.set(label.trim().toLowerCase(), entry);

    const tA = round(at + ai * 0.08, 3);
    // Subtle translucent swimlane column tint behind lifeline for 2D architectural depth
    element(out, slots, tag, `lane-${ai}`, 'rectangle', { x: ax, y: round((lineTop + lineBot) * 0.5) }, {
      width: laneW, height: Math.max(120, lineBot - lineTop + 8), cornerRadius: 10,
      fillColor: rgbaOf(col, 0.065), strokeColor: rgbaOf(col, 0.14), strokeWidth: 1, opacity: 0,
    }, `${prefix}-lane-${ai}`, { keyframes: fadeInKfs(tA, 0.28, 1), loop: false, timeOffset: 0 });
    element(out, slots, tag, `actor-${ai}`, 'rectangle', { x: ax, y: actorCy }, {
      width: actorBoxW, height: actorBoxH, cornerRadius: 10, fillColor: depthCardFill('#111827'), strokeColor: col, strokeWidth: 2,
      ...(p.flat === true ? {} : ELEVATION_SHADOW), opacity: 0,
    }, `${prefix}-a-${ai}`, { keyframes: fadeInKfs(tA, 0.25, 0.98), loop: false, timeOffset: 0 });
    element(out, slots, tag, `actor-cap-${ai}`, 'rectangle', { x: ax, y: round(actorCy - actorBoxH * 0.5 + 2) }, {
      width: Math.max(24, actorBoxW - 14), height: 3, cornerRadius: 2, fillColor: col, strokeWidth: 0, opacity: 0,
    }, `${prefix}-ac-${ai}`, { keyframes: fadeInKfs(tA, 0.25, 0.95), loop: false, timeOffset: 0 });
    element(out, slots, tag, `act-txt-${ai}`, 'text', { x: ax, y: actorCy }, {
      content: label, fontSize: 16, fontWeight: 'bold', color: '#f8fafc', fontFamily, justification: 'center', opacity: 0,
    }, `${prefix}-at-${ai}`, { keyframes: fadeInKfs(tA, 0.25, 1), loop: false, timeOffset: 0 });
    element(out, slots, tag, `life-${ai}`, 'line', null, {
      from: [ax, lineTop], to: [ax, lineBot], strokeColor: 'rgba(148,163,184,0.40)', strokeWidth: 1.8, dashArray: [7, 7], opacity: 0,
    }, `${prefix}-lf-${ai}`, { keyframes: fadeInKfs(tA + 0.08, 0.28, 0.85), loop: false, timeOffset: 0 });
  });

  const resolveActor = (ref: unknown): ActorEntry | undefined => {
    if (typeof ref === 'number' && Number.isFinite(ref)) {
      const idx = Math.trunc(ref);
      return idx >= 0 && idx < actorList.length ? actorList[idx] : undefined;
    }
    if (typeof ref === 'string') {
      const trimmed = ref.trim();
      if (/^\d+$/.test(trimmed)) {
        const idx = Number.parseInt(trimmed, 10);
        if (idx >= 0 && idx < actorList.length) return actorList[idx];
      }
      return actorMap.get(trimmed) ?? actorLowerMap.get(trimmed.toLowerCase());
    }
    if (ref && typeof ref === 'object') {
      const obj = ref as Record<string, unknown>;
      return resolveActor(obj.id ?? obj.label ?? obj.name);
    }
    return undefined;
  };

  const msgStepY = Math.min(92, Math.max(46, round((lineBot - lineTop - 48) / rawMsgs.length)));
  const msgSlotDur = Math.max(0.42, (dur - 0.5) / rawMsgs.length);

  rawMsgs.forEach((rawM, mi) => {
    const m = (rawM && typeof rawM === 'object' ? rawM : {}) as Record<string, unknown>;
    const fActor = resolveActor(m.from);
    const tActor = resolveActor(m.to);
    if (!fActor || !tActor) {
      throw new BatchMacroError(`${tag}: sequence_diagram messages[${mi}] references unknown actor.`);
    }
    const col = String(m.color ?? tActor.color);
    const my = round(lineTop + 38 + mi * msgStepY);
    const tM = round(num(m.at, at + 0.35 + mi * msgSlotDur), 3);
    const tDrawEnd = round(Math.min(at + dur - 0.12, tM + 0.44), 3);
    const dir = tActor.x >= fActor.x ? 1 : -1;
    const xStart = round(fActor.x + dir * 10);
    const xEnd = round(tActor.x - dir * 14);

    // Subtle soft glow stroke + crisp >= 2.8px message arrow
    element(out, slots, tag, `msg-glow-${mi}`, 'line', null, {
      from: [xStart, my], to: [xEnd, my], strokeColor: rgbaOf(col, 0.34), strokeWidth: 7,
      strokeCap: 'round', opacity: 0,
    }, `${prefix}-mg-${mi}`, {
      keyframes: [
        { time: 0, properties: { trimEnd: 0, opacity: 0 } },
        { time: tM, properties: { trimEnd: 0, opacity: 0.7 } },
        { time: tDrawEnd, properties: { trimEnd: 1, opacity: 0.45 }, easing: 'easeOutCubic' },
      ],
      loop: false, timeOffset: 0,
    });
    element(out, slots, tag, `msg-line-${mi}`, 'line', null, {
      from: [xStart, my], to: [xEnd, my], strokeColor: col, strokeWidth: 2.8,
      ...(m.dashed ? { dashArray: [8, 6] } : {}), opacity: 0,
    }, `${prefix}-ml-${mi}`, {
      keyframes: [
        { time: 0, properties: { trimEnd: 0, opacity: 0 } },
        { time: tM, properties: { trimEnd: 0, opacity: 1 } },
        { time: tDrawEnd, properties: { trimEnd: 1, opacity: 1 }, easing: 'easeOutCubic' },
      ],
      loop: false, timeOffset: 0,
    });
    // Traveling packet dot moving from xStart to xEnd during [tM, tDrawEnd]
    element(out, slots, tag, `msg-pkt-${mi}`, 'circle', { x: xStart, y: my }, {
      radius: 4.8, fillColor: '#ffffff', strokeColor: col, strokeWidth: 2, opacity: 0,
    }, `${prefix}-mpkt-${mi}`, {
      keyframes: [
        { time: 0, properties: { x: xStart, y: my, opacity: 0 } },
        { time: tM, properties: { x: xStart, y: my, opacity: 1 } },
        { time: tDrawEnd, properties: { x: xEnd, y: my, opacity: 0.95 }, easing: 'easeOutCubic' },
        { time: round(tDrawEnd + 0.16, 3), properties: { x: xEnd, y: my, opacity: 0 }, easing: 'easeOutCubic' },
      ],
      loop: false, timeOffset: 0,
    });

    const tipX = round(tActor.x - dir * 8);
    const arrowSegs = [[tipX, my], [round(tipX - dir * 11), my - 6], [round(tipX - dir * 11), my + 6]];
    element(out, slots, tag, `msg-hd-${mi}`, 'path', null, {
      segments: arrowSegs, closed: true, fillColor: col, strokeWidth: 0, opacity: 0,
    }, `${prefix}-mh-${mi}`, { keyframes: fadeInKfs(tDrawEnd - 0.06, 0.14, 1), loop: false, timeOffset: 0 });

    const labelStr = String(m.label ?? `msg${mi + 1}`);
    const midX = round((fActor.x + tActor.x) * 0.5);
    const pillW = Math.min(Math.max(92, labelStr.length * 9.4 + 26), Math.max(130, Math.abs(tActor.x - fActor.x) - 34));
    element(out, slots, tag, `msg-pill-${mi}`, 'rectangle', { x: midX, y: round(my - 20) }, {
      width: round(pillW), height: 26, cornerRadius: 8, fillColor: 'rgba(15,23,42,0.92)',
      strokeColor: col, strokeWidth: 1, opacity: 0,
    }, `${prefix}-mp-${mi}`, { keyframes: fadeInKfs(tM + 0.03, 0.24, 0.96), loop: false, timeOffset: 0 });
    element(out, slots, tag, `msg-lbl-${mi}`, 'text', { x: midX, y: round(my - 20) }, {
      content: labelStr, fontSize: 14, fontWeight: 'bold', color: '#f1f5f9', fontFamily, justification: 'center', opacity: 0,
    }, `${prefix}-mt-${mi}`, { keyframes: fadeInKfs(tM + 0.03, 0.24, 1), loop: false, timeOffset: 0 });

    // Activation bars synchronized to appear ONLY at tDrawEnd (never ghosted early)
    const isLastMsg = mi === rawMsgs.length - 1;
    element(out, slots, tag, `actbar-${mi}`, 'rectangle', { x: tActor.x, y: round(my + 18) }, {
      width: 12, height: Math.min(44, Math.max(24, msgStepY - 12)), cornerRadius: 4, fillColor: col, strokeWidth: 0,
      shadow: { color: col, blur: 14, offset: [0, 0] }, opacity: 0, scaleY: 0.2,
    }, `${prefix}-ab-${mi}`, {
      keyframes: [
        { time: 0, properties: { opacity: 0, scaleY: 0.2 } },
        { time: tDrawEnd, properties: { opacity: 0, scaleY: 0.2 } },
        { time: round(tDrawEnd + 0.18, 3), properties: { opacity: 0.94, scaleY: 1 }, easing: 'easeOutCubic' },
        ...(isLastMsg ? [
          { time: round(Math.max(2.3, (tDrawEnd + 0.2 + seqHorizon) * 0.5), 3), properties: { opacity: 1, scaleY: 1.12 }, easing: 'easeInOutSine' },
          { time: round(seqHorizon, 3), properties: { opacity: 0.88, scaleY: 1 }, easing: 'easeInOutSine' },
        ] : []),
      ],
      loop: false, timeOffset: 0,
    });
    if (isLastMsg) {
      element(out, slots, tag, `act-beacon`, 'circle', { x: tActor.x, y: round(my + 18) }, {
        radius: 18, fillColor: matchedAlphaRadial(col, 0.16), strokeColor: col, strokeWidth: 1.5, opacity: 0,
      }, `${prefix}-beacon`, {
        keyframes: [
          { time: 0, properties: { opacity: 0, scale: 0.7 } },
          { time: tDrawEnd, properties: { opacity: 0, scale: 0.7 } },
          { time: round(tDrawEnd + 0.2, 3), properties: { opacity: 0.65, scale: 1.0 }, easing: 'easeOutCubic' },
          { time: round(Math.max(2.4, (tDrawEnd + 0.2 + seqHorizon) * 0.5), 3), properties: { opacity: 0.9, scale: 1.32 }, easing: 'easeInOutSine' },
          { time: round(seqHorizon, 3), properties: { opacity: 0.55, scale: 1.0 }, easing: 'easeInOutSine' },
        ],
        loop: false, timeOffset: 0,
      });
    }
  });
}

function expandGearMechanism(
  out: Op[], slots: { n: number }, op: Op, index: number, tag: string, props: Record<string, unknown>,
): void {
  const pos = point(op.position, { x: 100, y: 60 });
  const w = Math.max(360, num(op.width, 1080));
  const h = Math.max(260, num(op.height, 600));
  const prefix = String(op.name ?? `gear${index}`);
  const p = (op.params && typeof op.params === 'object' ? op.params : props) as Record<string, unknown>;

  const planets = Math.min(6, Math.max(2, Math.round(num(p.planets, 3))));
  const sunTeeth = Math.min(32, Math.max(8, Math.round(num(p.sunTeeth, 12))));
  const planetTeeth = Math.min(24, Math.max(6, Math.round(num(p.planetTeeth, 10))));
  const ringTeeth = Math.min(48, Math.max(18, Math.round(num(p.ringTeeth, 32))));
  const omegaSun = num(p.omegaSun, 90);
  const omegaCarrier = num(p.omegaCarrier, 30);
  const accent = String(p.accent ?? '#38bdf8');
  const secondary = String(p.secondary ?? '#f59e0b');
  const fontFamily = String(p.fontFamily ?? 'Inter, sans-serif');
  const at = Math.max(0, num(p.at, 0));
  const dur = Math.max(1.0, num(op.duration ?? p.duration, 4.0));

  const useGearCenter = op.position !== undefined && op.width === undefined && pos.x >= 320;
  const cx = useGearCenter ? Math.min(960, Math.max(320, round(pos.x))) : round(pos.x + w * 0.5);
  const cy = useGearCenter ? Math.min(480, Math.max(240, round(pos.y))) : round(pos.y + h * 0.54);
  const boxX = useGearCenter ? Math.max(40, round(cx - w * 0.5)) : pos.x;
  const boxY = useGearCenter ? Math.max(36, round(cy - h * 0.5)) : pos.y;
  const ringR = Math.min(w * 0.34, h * 0.42);
  const unitR = ringR / (ringTeeth * 0.52);
  const sunR = round(sunTeeth * 0.5 * unitR);
  const planetR = round(planetTeeth * 0.5 * unitR);
  const orbitR = round(sunR + planetR);

  // Blueprint grid
  element(out, slots, tag, 'bp-grid', 'path', null, {
    pathData: buildGridPathData(boxX, boxY, w, h, 48), strokeColor: '#38bdf8', strokeWidth: 1, fillColor: null, opacity: 0.14,
  }, `${prefix}-grid`, { keyframes: null, loop: false, timeOffset: 0 });

  if (typeof p.title === 'string' && p.title) {
    element(out, slots, tag, 'title', 'text', { x: boxX, y: boxY }, {
      content: p.title, fontSize: 26, fontWeight: '800', letterSpacing: 1.5, color: '#f8fafc', fontFamily, anchor: 'top-left', justification: 'left',
    }, `${prefix}-ttl`, { keyframes: null, loop: false, timeOffset: 0 });
  }

  element(out, slots, tag, 'gear-glow', 'circle', { x: cx, y: cy }, {
    radius: round(ringR * 1.1), fillColor: `radial(circle, ${accent}, transparent)`, blendMode: 'screen', strokeWidth: 0, opacity: 0.16,
  }, `${prefix}-gglow`, { keyframes: null, loop: false, timeOffset: 0 });

  // Outer annular ring gear + inward teeth marks
  element(out, slots, tag, 'ring-outer', 'circle', { x: cx, y: cy }, {
    radius: round(ringR + 14), fillColor: null, strokeColor: '#64748b', strokeWidth: 12,
    ...(p.flat === true ? {} : ELEVATION_SHADOW),
  }, `${prefix}-ring`, { keyframes: null, loop: false, timeOffset: 0 });
  const tickCount = ringTeeth;
  const tickSegs: string[] = [];
  for (let ti = 0; ti < tickCount; ti++) {
    const a = (ti * Math.PI * 2) / tickCount;
    const x0 = round(cx + Math.cos(a) * (ringR + 6));
    const y0 = round(cy + Math.sin(a) * (ringR + 6));
    const x1 = round(cx + Math.cos(a) * (ringR - 6));
    const y1 = round(cy + Math.sin(a) * (ringR - 6));
    tickSegs.push(`M ${x0} ${y0} L ${x1} ${y1}`);
  }
  element(out, slots, tag, 'ring-teeth', 'path', null, {
    pathData: tickSegs.join(' '), strokeColor: '#94a3b8', strokeWidth: 4, fillColor: null,
  }, `${prefix}-rticks`, { keyframes: null, loop: false, timeOffset: 0 });

  // Orbit reference circle
  element(out, slots, tag, 'orbit-guide', 'circle', { x: cx, y: cy }, {
    radius: orbitR, fillColor: null, strokeColor: 'rgba(148,163,184,0.35)', strokeWidth: 1.5, dashArray: [6, 6],
  }, `${prefix}-orb`, { keyframes: null, loop: false, timeOffset: 0 });

  // Rotating sun gear
  element(out, slots, tag, 'sun-gear', 'path', { x: cx, y: cy }, {
    pathData: buildGearPathData(sunTeeth, sunR + 6, sunR - 6),
    fillColor: 'rgba(245,158,11,0.22)', strokeColor: secondary, strokeWidth: 2.5,
  }, `${prefix}-sun`, {
    keyframes: [
      { time: at, properties: { rotation: 0 } },
      { time: round(at + dur, 3), properties: { rotation: round(omegaSun * dur, 1) }, easing: 'linear' },
    ],
    loop: false, timeOffset: 0,
  });
  element(out, slots, tag, 'sun-hub', 'circle', { x: cx, y: cy }, {
    radius: round(sunR * 0.34), fillColor: '#0b1120', strokeColor: secondary, strokeWidth: 2.5,
  }, `${prefix}-shub`, { keyframes: null, loop: false, timeOffset: 0 });

  // Rotating carrier spider (circumferential ring keeps bbox centered at (0,0) for any planet count)
  const spiderSegs: string[] = [
    `M ${-orbitR} 0 A ${orbitR} ${orbitR} 0 1 0 ${orbitR} 0 A ${orbitR} ${orbitR} 0 1 0 ${-orbitR} 0`,
  ];
  for (let pi = 0; pi < planets; pi++) {
    const a = -Math.PI / 2 + (pi * Math.PI * 2) / planets;
    spiderSegs.push(`M 0 0 L ${round(Math.cos(a) * orbitR)} ${round(Math.sin(a) * orbitR)}`);
  }
  element(out, slots, tag, 'carrier', 'path', { x: cx, y: cy }, {
    pathData: spiderSegs.join(' '), fillColor: null, strokeColor: '#e2e8f0', strokeWidth: 3, strokeCap: 'round', opacity: 0.72,
  }, `${prefix}-car`, {
    keyframes: [
      { time: at, properties: { rotation: 0 } },
      { time: round(at + dur, 3), properties: { rotation: round(omegaCarrier * dur, 1) }, easing: 'linear' },
    ],
    loop: false, timeOffset: 0,
  });

  // Orbiting meshing planet gears
  const planetD = buildGearPathData(planetTeeth, planetR + 5, planetR - 5);
  const omegaPlanetSpin = omegaCarrier - (sunTeeth / planetTeeth) * (omegaSun - omegaCarrier);
  const steps = 25;
  for (let pi = 0; pi < planets; pi++) {
    const theta0 = -Math.PI / 2 + (pi * Math.PI * 2) / planets;
    const pKfs: Array<{ time: number; properties: Record<string, unknown>; easing?: string }> = [];
    for (let si = 0; si < steps; si++) {
      const f = si / (steps - 1);
      const t = round(at + f * dur, 3);
      const th = theta0 + ((omegaCarrier * Math.PI) / 180) * (f * dur);
      pKfs.push({
        time: t,
        properties: {
          x: round(cx + Math.cos(th) * orbitR),
          y: round(cy + Math.sin(th) * orbitR),
          rotation: round(omegaPlanetSpin * f * dur, 1),
        },
        easing: 'linear',
      });
    }
    element(out, slots, tag, `planet-${pi}`, 'path', {
      x: round(cx + Math.cos(theta0) * orbitR), y: round(cy + Math.sin(theta0) * orbitR),
    }, {
      pathData: planetD, fillColor: 'rgba(56,189,248,0.22)', strokeColor: accent, strokeWidth: 2.5,
    }, `${prefix}-pl-${pi}`, { keyframes: pKfs, loop: false, timeOffset: 0 });
  }

  const rawLabels = Array.isArray(p.labels) ? p.labels.map(String) : ['ω_sun', 'ω_carrier'];
  rawLabels.slice(0, 4).forEach((lbl, li) => {
    element(out, slots, tag, `glbl-${li}`, 'text', { x: round(pos.x + 24), y: round(pos.y + h - 84 + li * 28) }, {
      content: lbl, fontSize: 16, fontWeight: 'bold', color: li % 2 === 0 ? secondary : accent,
      fontFamily, anchor: 'top-left', justification: 'left',
    }, `${prefix}-gl-${li}`, { keyframes: null, loop: false, timeOffset: 0 });
  });
}

/** Emit a 3-tier articulated plumage wing (primaries + secondaries + coverts) with rotational spring follow-through. */
function emitArticulatedPlumageWing(
  out: Op[],
  slots: { n: number },
  tag: string,
  prefix: string,
  pos: Pt,
  sc: number,
  side: -1 | 1,
  wingFlapDeg: number,
  t0: number,
  t1: number,
  t2: number,
  t3: number,
  t4: number,
  palette: { primary: string; secondary: string; covert: string; mantle: string; tip: string },
): void {
  const wLbl = side < 0 ? 'wing-l' : 'wing-r';
  const sx = round(pos.x + side * 46 * sc);
  const sy = round(pos.y - 16 * sc);

  // In Paper.js (+X right, +Y down), rotating (side*lx, ly) by deg moves downward feather OUTWARD when deg = -side * alpha
  const worldPt = (lx: number, ly: number, deg: number): [number, number] => {
    const r = (deg * Math.PI) / 180;
    const c = Math.cos(r);
    const s = Math.sin(r);
    const x = side * lx;
    return [round(sx + (x * c - ly * s) * sc), round(sy + (x * s + ly * c) * sc)];
  };

  const makeFeatherGroup = (
    subLbl: string,
    deg: number,
    ox: number,
    oy: number,
    len: number,
    halfW: number,
    fillColor: string,
    hasChevron: boolean,
  ): number => {
    const vanePts: Array<[number, number]> = [
      worldPt(ox - halfW * 0.35, oy, deg),
      worldPt(ox + halfW * 0.95, oy + len * 0.25, deg),
      worldPt(ox + halfW * 0.85, oy + len * 0.68, deg),
      worldPt(ox + halfW * 0.15, oy + len, deg),
      worldPt(ox - halfW * 0.55, oy + len * 0.72, deg),
      worldPt(ox - halfW * 0.62, oy + len * 0.26, deg),
    ];
    element(out, slots, tag, `${wLbl}-${subLbl}-v`, 'path', null, {
      segments: vanePts, closed: true, smooth: true,
      fillColor, strokeColor: '#8f5e24', strokeWidth: 0.9,
    }, `${prefix}-${wLbl}-${subLbl}-v`, { keyframes: null, loop: false, timeOffset: 0 });
    const vSlot = slots.n - 1;

    const rStart = worldPt(ox, oy + 4, deg);
    const rEnd = worldPt(ox + halfW * 0.08, oy + len * 0.90, deg);
    element(out, slots, tag, `${wLbl}-${subLbl}-r`, 'path', null, {
      segments: [rStart, rEnd], closed: false,
      strokeColor: '#fef3c7', strokeWidth: 1.05, strokeCap: 'round', fillColor: null, opacity: 0.78,
    }, `${prefix}-${wLbl}-${subLbl}-r`, { keyframes: null, loop: false, timeOffset: 0 });
    const rSlot = slots.n - 1;

    const itemIds = [`$${vSlot}`, `$${rSlot}`];
    if (hasChevron) {
      const cA = worldPt(ox - halfW * 0.42, oy + len * 0.76, deg);
      const cB = worldPt(ox + halfW * 0.08, oy + len * 0.85, deg);
      const cC = worldPt(ox + halfW * 0.55, oy + len * 0.75, deg);
      element(out, slots, tag, `${wLbl}-${subLbl}-t`, 'path', null, {
        segments: [cA, cB, cC], closed: false,
        strokeColor: palette.tip, strokeWidth: 2.1, strokeCap: 'round', strokeJoin: 'round', fillColor: null, opacity: 0.72,
      }, `${prefix}-${wLbl}-${subLbl}-t`, { keyframes: null, loop: false, timeOffset: 0 });
      itemIds.push(`$${slots.n - 1}`);
    }

    const gSlot = slots.n++;
    out.push({
      type: 'group',
      itemIds,
      groupName: `${prefix}-${wLbl}-${subLbl}`,
      pivot: [sx, sy],
      _step: `${tag} ${wLbl}-${subLbl} group`,
    });
    return gSlot;
  };

  // Tier 1: 5 Primary flight feathers fanned cleanly outward from shoulder/flank (-side sweeps outward)
  const primLens = [74, 84, 92, 96, 86];
  const primWidths = [11.5, 11, 10.5, 10, 9.5];
  const primGroups: number[] = [];
  for (let pi = 0; pi < 5; pi++) {
    const deg = -side * (12 + pi * 7.8);
    const ox = 8 + pi * 3.5;
    const oy = 18 + (4 - pi) * 4;
    primGroups.push(makeFeatherGroup(`prim-${pi}`, deg, ox, oy, primLens[pi]!, primWidths[pi]!, palette.primary, true));
  }

  // Tier 2: 4 Secondary feathers layered over primaries
  const secItemSlots: number[] = [];
  const secLens = [56, 62, 60, 52];
  for (let si = 0; si < 4; si++) {
    const deg = -side * (10 + si * 7.0);
    const ox = 6 + si * 3;
    const oy = 10 + si * 2;
    const s0 = worldPt(ox - 5, oy, deg);
    const s1 = worldPt(ox + 9, oy + secLens[si]! * 0.30, deg);
    const s2 = worldPt(ox + 7, oy + secLens[si]!, deg);
    const s3 = worldPt(ox - 6, oy + secLens[si]! * 0.72, deg);
    element(out, slots, tag, `${wLbl}-sec-${si}`, 'path', null, {
      segments: [s0, s1, s2, s3], closed: true, smooth: true,
      fillColor: palette.secondary, strokeColor: '#a16c2c', strokeWidth: 0.8,
    }, `${prefix}-${wLbl}-sec-${si}`, { keyframes: null, loop: false, timeOffset: 0 });
    secItemSlots.push(slots.n - 1);

    const b0 = worldPt(ox - 3, oy + secLens[si]! * 0.72, deg);
    const b1 = worldPt(ox + 4, oy + secLens[si]! * 0.77, deg);
    element(out, slots, tag, `${wLbl}-secb-${si}`, 'path', null, {
      segments: [b0, b1], closed: false,
      strokeColor: palette.tip, strokeWidth: 1.8, strokeCap: 'round', fillColor: null, opacity: 0.60,
    }, `${prefix}-${wLbl}-secb-${si}`, { keyframes: null, loop: false, timeOffset: 0 });
    secItemSlots.push(slots.n - 1);
  }
  const secG = slots.n++;
  out.push({
    type: 'group',
    itemIds: secItemSlots.map((id) => `$${id}`),
    groupName: `${prefix}-${wLbl}-sec`,
    pivot: [sx, sy],
    _step: `${tag} ${wLbl}-sec group`,
  });

  // Tier 3: 3 rows of scalloped covert feathers + shoulder mantle (leads the outward flap stroke)
  const covItemSlots: number[] = [];
  const covertRows = [
    { count: 3, oy: 4, len: 36, halfW: 9.5, spread: 7.5, fill: palette.covert },
    { count: 4, oy: -4, len: 28, halfW: 8.5, spread: 6.0, fill: '#f9ebd0' },
    { count: 3, oy: -12, len: 22, halfW: 8, spread: 6.5, fill: palette.mantle },
  ];
  covertRows.forEach((row, ri) => {
    for (let ci = 0; ci < row.count; ci++) {
      const deg = -side * (8 + ci * row.spread);
      const ox = 3 + ci * 4;
      const c0 = worldPt(ox - row.halfW * 0.45, row.oy, deg);
      const c1 = worldPt(ox + row.halfW * 0.85, row.oy + row.len * 0.35, deg);
      const c2 = worldPt(ox + row.halfW * 0.1, row.oy + row.len, deg);
      const c3 = worldPt(ox - row.halfW * 0.6, row.oy + row.len * 0.45, deg);
      element(out, slots, tag, `${wLbl}-cov-${ri}-${ci}`, 'path', null, {
        segments: [c0, c1, c2, c3], closed: true, smooth: true,
        fillColor: row.fill, strokeColor: ri < 2 ? '#b47c38' : 'rgba(148,163,184,0.35)', strokeWidth: 0.75,
      }, `${prefix}-${wLbl}-cov-${ri}-${ci}`, { keyframes: null, loop: false, timeOffset: 0 });
      covItemSlots.push(slots.n - 1);
    }
  });
  const covG = slots.n++;
  out.push({
    type: 'group',
    itemIds: covItemSlots.map((id) => `$${id}`),
    groupName: `${prefix}-${wLbl}-cov`,
    pivot: [sx, sy],
    _step: `${tag} ${wLbl}-cov group`,
  });

  // Drive coverts outward (-side * deg = clockwise on left, CCW on right); secondaries + primaries cascade
  const tLate = round(t3 + (t4 - t3) * 0.52, 3);
  out.push({
    type: 'keyframe_animate',
    itemId: `$${covG}`,
    keyframes: [
      { time: t0, properties: { rotation: 0 } },
      { time: t1, properties: { rotation: round(-side * wingFlapDeg * 0.92, 2) }, easing: 'easeOutCubic' },
      { time: t2, properties: { rotation: round(-side * 3.0, 2) }, easing: 'easeInOutSine' },
      { time: t3, properties: { rotation: round(-side * wingFlapDeg * 0.65, 2) }, easing: 'easeOutCubic' },
      { time: tLate, properties: { rotation: round(-side * 4.5, 2) }, easing: 'easeInOutSine' },
      { time: t4, properties: { rotation: 0 }, easing: 'easeInOutSine' },
    ],
    loop: false,
    timeOffset: 0,
    _step: `${tag} ${wLbl}-cov keyframes`,
  });

  out.push({
    type: 'relation',
    sourceId: `$${secG}`,
    targetId: `$${covG}`,
    relationType: 'spring_follow',
    relationOptions: {
      followPosition: false,
      followRotation: true,
      keepOffset: false,
      angularStiffness: 0.56,
      angularDamping: 0.72,
      mass: 1.02,
      waveAmp: 1.4,
      waveFreq: 1.05,
      wavePhase: 0.25,
    },
    _step: `${tag} ${wLbl}-sec spring`,
  });

  primGroups.forEach((pSlot, pi) => {
    out.push({
      type: 'relation',
      sourceId: `$${pSlot}`,
      targetId: `$${covG}`,
      relationType: 'spring_follow',
      relationOptions: {
        followPosition: false,
        followRotation: true,
        keepOffset: false,
        angularStiffness: round(0.50 - pi * 0.03, 3),
        angularDamping: round(0.72 - pi * 0.02, 3),
        mass: round(1.0 + pi * 0.08, 2),
        waveAmp: round(1.8 + pi * 0.45, 2),
        waveFreq: 1.0,
        wavePhase: round(pi * 0.45, 3),
      },
      _step: `${tag} ${wLbl}-prim-${pi} spring`,
    });
  });
}

function expandCharacterRig(
  out: Op[], slots: { n: number }, op: Op, index: number, tag: string, props: Record<string, unknown>,
): void {
  const p = (op.params && typeof op.params === 'object' ? op.params : props) as Record<string, unknown>;
  const preset = String(p.preset ?? 'owl').toLowerCase();
  const style = String(p.style ?? 'faceted').toLowerCase();
  const isOwl = preset !== 'robot' && preset !== 'mascot';
  const pos = point(op.position, { x: 640, y: 400 });
  const sc = Math.max(0.45, Math.min(2.2, num(p.scale, op.height !== undefined ? num(op.height, 420) / 420 : 1)));
  const prefix = String(op.name ?? `char${index}`);
  const at = Math.max(0, num(p.at, 0));
  const dur = Math.max(1.0, num(op.duration ?? p.duration, 4.0));
  const fontFamily = String(p.fontFamily ?? 'Inter, sans-serif');

  const primary = String(p.primaryColor ?? (isOwl ? '#f1f5f9' : '#334155'));
  const secondary = String(p.secondaryColor ?? (isOwl ? '#cbd5e1' : '#1e293b'));
  const bellyColor = String(p.bellyColor ?? (isOwl ? '#ffffff' : '#d6c19c'));
  const wingPrimary = String(p.wingColor ?? p.plumageColor ?? (isOwl ? '#d4943a' : secondary));
  const wingSecondary = String(p.wingSecondaryColor ?? (isOwl ? '#e7b96a' : primary));
  const wingCovert = String(p.wingCovertColor ?? (isOwl ? '#f4dca6' : bellyColor));
  const wingTip = String(p.wingTipColor ?? (isOwl ? '#5b3f24' : '#0f172a'));
  const accent = String(p.accentColor ?? (isOwl ? '#d97706' : '#38bdf8'));
  const eyeCol = String(p.eyeColor ?? (isOwl ? '#1f1610' : '#22d3ee'));
  const hasGears = p.gears === true || style === 'clockwork';
  const headTurnDeg = Math.max(-24, Math.min(24, num(p.headTurnDeg, 10)));
  const wingFlapDeg = Math.max(2, Math.min(40, num(p.wingFlapDeg, 18)));
  const showBackdrop = p.backdrop !== false;

  const t0 = round(at, 3);
  const t1 = round(at + dur * 0.25, 3);
  const t2 = round(at + dur * 0.50, 3);
  const t3 = round(at + dur * 0.78, 3);
  const t4 = round(at + dur, 3);

  const scalePoly = (pts: Array<[number, number]>, ox = 0, oy = 0) =>
    pts.map(([x, y], idx) => `${idx === 0 ? 'M' : 'L'} ${round(ox + x * sc)} ${round(oy + y * sc)}`).join(' ') + ' Z';

  if (showBackdrop) {
    const bgFill = typeof p.bg === 'string' && p.bg
      ? p.bg
      : (preset === 'robot' || preset === 'mascot'
        ? 'linear(180deg, #090f24, #16223f)'
        : 'linear(180deg, #0b1026, #24194a)');
    element(out, slots, tag, 'backdrop', 'rectangle', { x: 640, y: 360 }, {
      width: 1280, height: 720, fillColor: bgFill, strokeWidth: 0,
    }, `${prefix}-bg`, { keyframes: null, loop: false, timeOffset: 0 });

    if (p.stars !== false) {
      const starPts: Array<[number, number, number]> = [
        [150, 96, 2.2], [290, 148, 1.8], [430, 82, 2.5], [560, 134, 1.6],
        [750, 88, 2.4], [1130, 98, 2.0], [1080, 250, 1.8], [190, 260, 2.0],
      ];
      starPts.forEach(([sx, sy, sr], si) => {
        element(out, slots, tag, `star-${si}`, 'circle', { x: sx, y: sy }, {
          radius: sr, fillColor: '#fef9c3', strokeWidth: 0, opacity: 0.75,
        }, `${prefix}-star-${si}`, {
          keyframes: [
            { time: t0, properties: { opacity: si % 2 === 0 ? 0.9 : 0.35 } },
            { time: round(at + dur * (0.28 + (si % 3) * 0.14), 3), properties: { opacity: si % 2 === 0 ? 0.28 : 0.95 }, easing: 'easeInOutSine' },
            { time: t4, properties: { opacity: si % 2 === 0 ? 0.9 : 0.35 }, easing: 'easeInOutSine' },
          ],
          loop: false, timeOffset: 0,
        });
      });
    }

    if (preset !== 'robot' && preset !== 'mascot') {
      element(out, slots, tag, 'hills-far', 'path', null, {
        pathData: 'M 0 510 L 210 438 L 430 486 L 690 420 L 960 478 L 1160 442 L 1280 480 L 1280 720 L 0 720 Z',
        fillColor: '#16133a', strokeWidth: 0,
      }, `${prefix}-hfar`, { keyframes: null, loop: false, timeOffset: 0 });
      element(out, slots, tag, 'hills-near', 'path', null, {
        pathData: 'M 0 570 L 280 515 L 590 562 L 880 510 L 1280 568 L 1280 720 L 0 720 Z',
        fillColor: '#100d2b', strokeWidth: 0,
      }, `${prefix}-hnear`, { keyframes: null, loop: false, timeOffset: 0 });
      if (p.moon !== false) {
        const mx = 965;
        const my = 165;
        element(out, slots, tag, 'moon-halo', 'circle', { x: mx, y: my }, {
          radius: 138, fillColor: 'radial(circle closest-side at 50% 50%, rgba(254,243,199,0.28), transparent)', strokeWidth: 0,
        }, `${prefix}-mhalo`, {
          keyframes: [
            { time: t0, properties: { scale: 0.96, opacity: 0.86 } },
            { time: t2, properties: { scale: 1.06, opacity: 1 }, easing: 'easeInOutSine' },
            { time: t4, properties: { scale: 0.96, opacity: 0.86 }, easing: 'easeInOutSine' },
          ],
          loop: false, timeOffset: 0,
        });
        element(out, slots, tag, 'moon-body', 'circle', { x: mx, y: my }, {
          radius: 62, fillColor: '#fef3c7', strokeWidth: 0,
        }, `${prefix}-moon`, { keyframes: null, loop: false, timeOffset: 0 });
        for (const [ci, [cdx, cdy, cr]] of ([[ -18, -12, 10 ], [ 16, 18, 12 ], [ 20, -18, 7 ]] as const).entries()) {
          element(out, slots, tag, `moon-cr-${ci}`, 'circle', { x: mx + cdx, y: my + cdy }, {
            radius: cr, fillColor: '#e5d6a4', strokeWidth: 0, opacity: 0.72,
          }, `${prefix}-mcr-${ci}`, { keyframes: null, loop: false, timeOffset: 0 });
        }
      }
    }
  }

  if (preset === 'robot' || preset === 'mascot') {
    const bobOffsets = [0, -7, 0, 5, 0];
    const bodyKfs = [t0, t1, t2, t3, t4].map((tm, ki) => ({
      time: tm, properties: { y: round(pos.y + bobOffsets[ki]! * sc) }, ...(ki > 0 ? { easing: 'easeInOutSine' } : {}),
    }));

    if (showBackdrop) {
      // Feathered optical spotlight cones (light_cone shader) + illuminated hangar pad + contact shadow
      const spotLAngle = round((Math.atan2(pos.y + 100 * sc - 14, pos.x - 180) * 180) / Math.PI);
      const spotRAngle = round((Math.atan2(pos.y + 100 * sc - 14, pos.x - 1100) * 180) / Math.PI);
      element(out, slots, tag, 'spot-l', 'shader', { x: 640, y: 360 }, {
        shader: 'light_cone',
        width: 1280,
        height: 720,
        shaderOriginX: 0.14,
        shaderOriginY: 0.02,
        shaderAngle: spotLAngle,
        shaderSpread: 20,
        shaderFeather: 28,
        shaderFalloff: 1.7,
        shaderLength: 0.72,
        shaderColor: '#38bdf8',
        shaderCoreColor: '#e0f2fe',
        shaderIntensity: 0.65,
        blendMode: 'screen',
        opacity: 0.85,
      }, `${prefix}-spot-l`, {
        keyframes: [
          { time: t0, properties: { opacity: 0.65 } },
          { time: t2, properties: { opacity: 1 }, easing: 'easeInOutSine' },
          { time: t4, properties: { opacity: 0.65 }, easing: 'easeInOutSine' },
        ],
        loop: false, timeOffset: 0,
      });
      element(out, slots, tag, 'spot-r', 'shader', { x: 640, y: 360 }, {
        shader: 'light_cone',
        width: 1280,
        height: 720,
        shaderOriginX: 0.86,
        shaderOriginY: 0.02,
        shaderAngle: spotRAngle,
        shaderSpread: 20,
        shaderFeather: 28,
        shaderFalloff: 1.7,
        shaderLength: 0.72,
        shaderColor: '#a855f7',
        shaderCoreColor: '#f3e8ff',
        shaderIntensity: 0.55,
        blendMode: 'screen',
        opacity: 0.75,
      }, `${prefix}-spot-r`, { keyframes: null, loop: false, timeOffset: 0 });
      const stageY = round(pos.y + 154 * sc);
      element(out, slots, tag, 'stage-ring', 'ellipse', { x: pos.x, y: stageY }, {
        width: round(320 * sc), height: round(66 * sc),
        fillColor: 'radial(ellipse closest-side at 50% 50%, rgba(56,189,248,0.22), transparent)',
        strokeColor: accent, strokeWidth: 1.5, opacity: 0.65,
      }, `${prefix}-stage`, { keyframes: null, loop: false, timeOffset: 0 });
      element(out, slots, tag, 'floor-shad', 'ellipse', { x: pos.x, y: stageY }, {
        width: round(170 * sc), height: round(30 * sc), fillColor: 'rgba(2,6,23,0.68)', strokeWidth: 0, opacity: 0.85,
      }, `${prefix}-fshad`, {
        keyframes: [t0, t1, t2, t3, t4].map((tm, ki) => ({
          time: tm, properties: { scale: bobOffsets[ki]! < 0 ? 0.88 : 1.04 }, ...(ki > 0 ? { easing: 'easeInOutSine' } : {}),
        })),
        loop: false, timeOffset: 0,
      });
    }

    // Hover thruster glow beneath torso
    const thrY = round(pos.y + 92 * sc);
    element(out, slots, tag, 'thruster', 'ellipse', { x: pos.x, y: thrY }, {
      width: round(68 * sc), height: round(42 * sc),
      fillColor: `radial(ellipse closest-side at 50% 50%, ${accent}, transparent)`, strokeWidth: 0, blendMode: 'screen', opacity: 0.78,
    }, `${prefix}-thruster`, {
      keyframes: [t0, t1, t2, t3, t4].map((tm, ki) => ({
        time: tm, properties: { y: round(thrY + bobOffsets[ki]! * sc), scaleY: ki % 2 === 1 ? 1.24 : 0.88 }, ...(ki > 0 ? { easing: 'easeInOutSine' } : {}),
      })),
      loop: false, timeOffset: 0,
    });

    // Articulated 2-segment arms (shoulder -> upper arm -> elbow -> forearm) with lively wave
    [-1, 1].forEach((side) => {
      const sideTag = side < 0 ? 'l' : 'r';
      const lbl = `arm-${sideTag}`;
      const shX = round(pos.x + side * 72 * sc);
      const shY = round(pos.y - 34 * sc);
      const uaLen = 58 * sc;
      const faLen = 52 * sc;
      const waveAngles = side > 0
        ? [-18, -46, -22, -40, -18]
        : [12, 22, 10, 20, 12];
      const foreAngles = side > 0
        ? [-36, -78, -44, -70, -36]
        : [20, 34, 18, 30, 20];
      const uaPts = [0, 1, 2, 3, 4].map((ki) => {
        const b = bobOffsets[ki]! * sc;
        const rad = ((waveAngles[ki]! * Math.PI) / 180) * (side > 0 ? -1 : 1);
        const sx = shX;
        const sy = shY + b;
        const ex = sx + Math.sin(rad) * uaLen;
        const ey = sy + Math.cos(rad) * uaLen;
        const fRad = ((foreAngles[ki]! * Math.PI) / 180) * (side > 0 ? -1 : 1);
        const wx = ex + Math.sin(fRad) * faLen;
        const wy = ey + Math.cos(fRad) * faLen;
        return {
          sx: round(sx), sy: round(sy),
          ucx: round((sx + ex) * 0.5), ucy: round((sy + ey) * 0.5),
          ex: round(ex), ey: round(ey),
          fcx: round((ex + wx) * 0.5), fcy: round((ey + wy) * 0.5),
          uaRot: waveAngles[ki]!,
          faRot: foreAngles[ki]!,
        };
      });
      element(out, slots, tag, lbl, 'rectangle', { x: uaPts[0]!.ucx, y: uaPts[0]!.ucy }, {
        width: round(30 * sc), height: round(uaLen + 14 * sc), cornerRadius: round(14 * sc),
        fillColor: `linear(180deg, ${primary}, ${secondary})`, strokeColor: accent, strokeWidth: 2,
      }, `${prefix}-${lbl}`, {
        keyframes: [t0, t1, t2, t3, t4].map((tm, ki) => ({
          time: tm, properties: { x: uaPts[ki]!.ucx, y: uaPts[ki]!.ucy, rotation: uaPts[ki]!.uaRot }, ...(ki > 0 ? { easing: 'easeInOutSine' } : {}),
        })),
        loop: false, timeOffset: 0,
      });
      element(out, slots, tag, `elb-${sideTag}`, 'circle', { x: uaPts[0]!.ex, y: uaPts[0]!.ey }, {
        radius: round(13 * sc), fillColor: secondary, strokeColor: accent, strokeWidth: 1.8,
      }, `${prefix}-elb-${sideTag}`, {
        keyframes: [t0, t1, t2, t3, t4].map((tm, ki) => ({
          time: tm, properties: { x: uaPts[ki]!.ex, y: uaPts[ki]!.ey }, ...(ki > 0 ? { easing: 'easeInOutSine' } : {}),
        })),
        loop: false, timeOffset: 0,
      });
      element(out, slots, tag, `farm-${sideTag}`, 'rectangle', { x: uaPts[0]!.fcx, y: uaPts[0]!.fcy }, {
        width: round(24 * sc), height: round(faLen + 12 * sc), cornerRadius: round(12 * sc),
        fillColor: `linear(180deg, ${secondary}, ${primary})`, strokeColor: accent, strokeWidth: 1.8,
      }, `${prefix}-farm-${sideTag}`, {
        keyframes: [t0, t1, t2, t3, t4].map((tm, ki) => ({
          time: tm, properties: { x: uaPts[ki]!.fcx, y: uaPts[ki]!.fcy, rotation: uaPts[ki]!.faRot }, ...(ki > 0 ? { easing: 'easeInOutSine' } : {}),
        })),
        loop: false, timeOffset: 0,
      });
      element(out, slots, tag, `shldr-${sideTag}`, 'circle', { x: shX, y: shY }, {
        radius: round(18 * sc), fillColor: secondary, strokeColor: accent, strokeWidth: 2,
      }, `${prefix}-sh-${sideTag}`, {
        keyframes: [t0, t1, t2, t3, t4].map((tm, ki) => ({
          time: tm, properties: { y: uaPts[ki]!.sy }, ...(ki > 0 ? { easing: 'easeInOutSine' } : {}),
        })),
        loop: false, timeOffset: 0,
      });
    });

    // Segmented metallic torso + armored chest plate + spinning core
    element(out, slots, tag, 'torso', 'rectangle', { x: pos.x, y: pos.y }, {
      width: round(140 * sc), height: round(156 * sc), cornerRadius: round(26 * sc),
      fillColor: `linear(180deg, #475569, ${primary}, ${secondary})`, strokeColor: accent, strokeWidth: 2.5, ...ELEVATION_SHADOW,
    }, `${prefix}-torso`, { keyframes: bodyKfs, loop: false, timeOffset: 0 });
    element(out, slots, tag, 'chest-plate', 'rectangle', { x: pos.x, y: round(pos.y - 12 * sc) }, {
      width: round(106 * sc), height: round(86 * sc), cornerRadius: round(16 * sc),
      fillColor: 'linear(180deg, rgba(15,23,42,0.75), rgba(30,41,59,0.85))', strokeColor: 'rgba(148,163,184,0.35)', strokeWidth: 1.5,
    }, `${prefix}-chest`, {
      keyframes: [t0, t1, t2, t3, t4].map((tm, ki) => ({
        time: tm, properties: { y: round(pos.y - 12 * sc + bobOffsets[ki]! * sc) }, ...(ki > 0 ? { easing: 'easeInOutSine' } : {}),
      })),
      loop: false, timeOffset: 0,
    });
    element(out, slots, tag, 'core', 'path', { x: pos.x, y: round(pos.y - 12 * sc) }, {
      pathData: buildGearPathData(10, round(30 * sc), round(20 * sc)),
      fillColor: 'rgba(56,189,248,0.32)', strokeColor: accent, strokeWidth: 2.2,
    }, `${prefix}-core`, {
      keyframes: [
        { time: t0, properties: { rotation: 0, y: round(pos.y - 12 * sc) } },
        { time: t2, properties: { rotation: 90, y: round(pos.y - 12 * sc) }, easing: 'linear' },
        { time: t4, properties: { rotation: 180, y: round(pos.y - 12 * sc) }, easing: 'linear' },
      ],
      loop: false, timeOffset: 0,
    });

    // Hovering antenna mast + beacon + pulsing signal rings
    const hx = pos.x;
    const hy = round(pos.y - 120 * sc);
    const tiltAngles = [0, -headTurnDeg * 0.7, 2, headTurnDeg * 0.7, 0];
    element(out, slots, tag, 'ant-mast', 'line', null, {
      from: [hx, round(hy - 42 * sc)], to: [hx, round(hy - 72 * sc)], strokeColor: '#cbd5e1', strokeWidth: 3, strokeCap: 'round',
    }, `${prefix}-antm`, { keyframes: null, loop: false, timeOffset: 0 });
    element(out, slots, tag, 'ant-orb', 'circle', { x: hx, y: round(hy - 76 * sc) }, {
      radius: round(8 * sc), fillColor: accent, strokeColor: '#ffffff', strokeWidth: 1.5,
    }, `${prefix}-anto`, {
      keyframes: livingPulseKfs(at + 0.15, at + dur, 0.85, 1, 0.92, 1.22), loop: false, timeOffset: 0,
    });
    element(out, slots, tag, 'ant-ring', 'circle', { x: hx, y: round(hy - 76 * sc) }, {
      radius: round(18 * sc), fillColor: null, strokeColor: accent, strokeWidth: 1.8, opacity: 0,
    }, `${prefix}-antr`, {
      keyframes: livingPulseKfs(at + 0.2, at + dur, 0.25, 0.85, 0.75, 1.55), loop: false, timeOffset: 0,
    });

    // Ear sensor caps + head + glossy visor + animated eyes
    [-64, 64].forEach((exOff, ei) => {
      element(out, slots, tag, `ear-${ei}`, 'rectangle', { x: round(hx + exOff * sc), y: hy }, {
        width: round(14 * sc), height: round(36 * sc), cornerRadius: round(6 * sc), fillColor: secondary, strokeColor: accent, strokeWidth: 1.5,
      }, `${prefix}-ear-${ei}`, { keyframes: null, loop: false, timeOffset: 0 });
    });
    element(out, slots, tag, 'head', 'rectangle', { x: hx, y: hy }, {
      width: round(126 * sc), height: round(88 * sc), cornerRadius: round(24 * sc),
      fillColor: `linear(180deg, #475569, ${primary})`, strokeColor: accent, strokeWidth: 2.5, ...ELEVATION_SHADOW,
    }, `${prefix}-head`, {
      keyframes: [t0, t1, t2, t3, t4].map((tm, ki) => ({
        time: tm, properties: { rotation: tiltAngles[ki]! }, ...(ki > 0 ? { easing: 'easeInOutSine' } : {}),
      })),
      loop: false, timeOffset: 0,
    });
    element(out, slots, tag, 'visor', 'rectangle', { x: hx, y: hy }, {
      width: round(96 * sc), height: round(40 * sc), cornerRadius: round(14 * sc),
      fillColor: '#090f24', strokeColor: accent, strokeWidth: 1.5,
    }, `${prefix}-visor`, {
      keyframes: [t0, t1, t2, t3, t4].map((tm, ki) => ({
        time: tm, properties: { rotation: tiltAngles[ki]! }, ...(ki > 0 ? { easing: 'easeInOutSine' } : {}),
      })),
      loop: false, timeOffset: 0,
    });
    [-22, 22].forEach((edx, ei) => {
      element(out, slots, tag, `eglow-${ei}`, 'circle', { x: round(hx + edx * sc), y: hy }, {
        radius: round(16 * sc), fillColor: `radial(circle closest-side at 50% 50%, ${eyeCol}, transparent)`, strokeWidth: 0, blendMode: 'screen', opacity: 0.48,
      }, `${prefix}-eg-${ei}`, { keyframes: null, loop: false, timeOffset: 0 });
      element(out, slots, tag, `eye-${ei}`, 'circle', { x: round(hx + edx * sc), y: hy }, {
        radius: round(9.5 * sc), fillColor: eyeCol, strokeColor: '#ffffff', strokeWidth: 1,
      }, `${prefix}-eye-${ei}`, {
        keyframes: [
          { time: t0, properties: { scaleY: 1, scaleX: 1 } },
          { time: round(at + dur * 0.42, 3), properties: { scaleY: 1, scaleX: 1 } },
          { time: round(at + dur * 0.46, 3), properties: { scaleY: 0.12, scaleX: 1.15 }, easing: 'easeInOutSine' },
          { time: round(at + dur * 0.52, 3), properties: { scaleY: 1, scaleX: 1 }, easing: 'easeInOutSine' },
          { time: round(at + dur * 0.78, 3), properties: { scaleY: 1.15, scaleX: 1.12 }, easing: 'easeInOutSine' },
          { time: t4, properties: { scaleY: 1, scaleX: 1 }, easing: 'easeInOutSine' },
        ],
        loop: false, timeOffset: 0,
      });
      const browSide = ei === 0 ? 'l' : 'r';
      const browRot = ei === 0 ? -8 : 8;
      element(out, slots, tag, `visor-brow-${browSide}`, 'path', { x: round(hx + edx * sc), y: round(hy - 13 * sc) }, {
        segments: [[round(-9 * sc), round(2 * sc)], [0, round(-2 * sc)], [round(9 * sc), round(2 * sc)]],
        closed: false, smooth: true, strokeColor: eyeCol, strokeWidth: 2.6, strokeCap: 'round',
      }, `${prefix}-brow-${browSide}`, {
        keyframes: [
          { time: t0, properties: { y: round(hy - 13 * sc), rotation: 0 } },
          { time: t2, properties: { y: round(hy - 16 * sc), rotation: browRot }, easing: 'easeInOutSine' },
          { time: t4, properties: { y: round(hy - 13 * sc), rotation: 0 }, easing: 'easeInOutSine' },
        ],
        loop: false, timeOffset: 0,
      });
    });
    element(out, slots, tag, 'visor-mouth', 'path', { x: hx, y: round(hy + 12 * sc) }, {
      segments: [[round(-12 * sc), round(-2 * sc)], [0, round(4 * sc)], [round(12 * sc), round(-2 * sc)]],
      closed: false, smooth: true, strokeColor: accent, strokeWidth: 2.8, strokeCap: 'round',
    }, `${prefix}-mouth`, {
      keyframes: [
        { time: t0, properties: { scaleY: 1, scaleX: 1 } },
        { time: round(at + dur * 0.25, 3), properties: { scaleY: 1.45, scaleX: 0.92 }, easing: 'easeInOutSine' },
        { time: round(at + dur * 0.50, 3), properties: { scaleY: 0.85, scaleX: 1.1 }, easing: 'easeInOutSine' },
        { time: round(at + dur * 0.75, 3), properties: { scaleY: 1.35, scaleX: 0.95 }, easing: 'easeInOutSine' },
        { time: t4, properties: { scaleY: 1, scaleX: 1 }, easing: 'easeInOutSine' },
      ],
      loop: false, timeOffset: 0,
    });
    return;
  }

  if (preset === 'human' || preset === 'character' || preset === 'actor') {
    const rawAction = String(p.action ?? 'wave').toLowerCase();
    const action = (['wave', 'talk', 'pedal', 'pour', 'idle'].includes(rawAction) ? rawAction : 'wave') as 'wave' | 'talk' | 'pedal' | 'pour' | 'idle';
    const defaultExpr = (action === 'pedal' || action === 'pour') ? 'focused' : 'happy';
    const rawExpr = String(p.expression ?? defaultExpr).toLowerCase();
    const expression = (['happy', 'focused', 'surprised', 'determined'].includes(rawExpr) ? rawExpr : defaultExpr) as 'happy' | 'focused' | 'surprised' | 'determined';

    const skin = String(p.skinColor ?? '#f3c6a5');
    const skinShade = String(p.skinShadeColor ?? '#dfa57f');
    const hairCol = String(p.hairColor ?? '#2a1b12');
    const jacket = String(p.jacketColor ?? p.primaryColor ?? '#1d4ed8');
    const jacketDark = String(p.jacketDarkColor ?? p.secondaryColor ?? '#1e3a8a');
    const pants = String(p.pantsColor ?? '#0f172a');
    const scarfCol = String(p.scarfColor ?? accent);
    const humanEyeCol = String(p.eyeColor ?? '#1e293b');
    const humanPts = (pts: Array<[number, number]>, ox = 0, oy = 0): Array<[number, number]> =>
      pts.map(([x, y]) => [round(ox + x * sc), round(oy + y * sc)]);

    const bobOffsets = action === 'pedal' ? [0, -6, 0, -5, 0] : [0, -5, 0, 4, 0];
    const times5 = [t0, t1, t2, t3, t4];
    const floorY = round(pos.y + 184 * sc);

    if (showBackdrop) {
      element(out, slots, tag, 'spot-l', 'shader', { x: 640, y: 360 }, {
        shader: 'light_cone',
        width: 1280,
        height: 720,
        shaderOriginX: 0.22,
        shaderOriginY: 0.04,
        shaderAngle: round((Math.atan2(pos.y - 30, pos.x - 280) * 180) / Math.PI),
        shaderSpread: 22,
        shaderFeather: 28,
        shaderFalloff: 1.6,
        shaderLength: 0.78,
        shaderColor: '#fde68a',
        shaderCoreColor: '#ffffff',
        shaderIntensity: 0.48,
        blendMode: 'screen',
        opacity: 0.75,
      }, `${prefix}-spot-l`, {
        keyframes: [
          { time: t0, properties: { opacity: 0.62 } },
          { time: t2, properties: { opacity: 0.84 }, easing: 'easeInOutSine' },
          { time: t4, properties: { opacity: 0.62 }, easing: 'easeInOutSine' },
        ],
        loop: false, timeOffset: 0,
      });
      element(out, slots, tag, 'floor-shad', 'ellipse', { x: pos.x, y: floorY }, {
        width: round(148 * sc), height: round(28 * sc), fillColor: 'rgba(2,6,23,0.58)', strokeWidth: 0, opacity: 0.85,
      }, `${prefix}-fshad`, {
        keyframes: times5.map((tm, ki) => ({
          time: tm, properties: { scale: bobOffsets[ki]! < 0 ? 0.92 : 1.03 }, ...(ki > 0 ? { easing: 'easeInOutSine' } : {}),
        })),
        loop: false, timeOffset: 0,
      });
    }

    // 1. Overlapping socket-locked legs (hip -> thigh -> knee -> shin -> foot)
    [-1, 1].forEach((side) => {
      const sTag = side < 0 ? 'l' : 'r';
      const hipX = round(pos.x + side * 20 * sc);
      const hipBaseY = round(pos.y + 52 * sc);
      const thighLen = 58 * sc;
      const shinLen = 58 * sc;
      const thighAng = action === 'pedal'
        ? (side < 0 ? [-18, 22, 16, -24, -18] : [18, -24, -18, 22, 18])
        : (side < 0 ? [5, 7, 4, 6, 5] : [-5, -7, -4, -6, -5]);
      const shinAng = action === 'pedal'
        ? (side < 0 ? [10, 40, 28, -6, 10] : [28, -6, 10, 40, 28])
        : (side < 0 ? [2, 3, 1, 2, 2] : [-2, -3, -1, -2, -2]);
      const legFrames = [0, 1, 2, 3, 4].map((ki) => {
        const hy = hipBaseY + bobOffsets[ki]! * sc;
        const tr = (thighAng[ki]! * Math.PI) / 180;
        const kx = hipX + Math.sin(tr) * thighLen;
        const ky = hy + Math.cos(tr) * thighLen;
        const sr = (shinAng[ki]! * Math.PI) / 180;
        const ax = kx + Math.sin(sr) * shinLen;
        const ay = ky + Math.cos(sr) * shinLen;
        return {
          hx: round(hipX), hy: round(hy),
          tcx: round((hipX + kx) * 0.5), tcy: round((hy + ky) * 0.5),
          kx: round(kx), ky: round(ky),
          scx: round((kx + ax) * 0.5), scy: round((ky + ay) * 0.5),
          ax: round(ax), ay: round(ay),
          tRot: round(-thighAng[ki]!, 1), sRot: round(-shinAng[ki]!, 1),
        };
      });
      element(out, slots, tag, `hip-${sTag}`, 'circle', { x: legFrames[0]!.hx, y: legFrames[0]!.hy }, {
        radius: round(14 * sc), fillColor: pants, strokeWidth: 0,
      }, `${prefix}-hip-${sTag}`, {
        keyframes: times5.map((tm, ki) => ({ time: tm, properties: { y: legFrames[ki]!.hy }, ...(ki > 0 ? { easing: 'easeInOutSine' } : {}) })),
        loop: false, timeOffset: 0,
      });
      element(out, slots, tag, `thigh-${sTag}`, 'path', { x: legFrames[0]!.tcx, y: legFrames[0]!.tcy }, {
        segments: humanPts([[-13, -32], [13, -32], [11, 32], [-11, 32]]),
        closed: true, smooth: true, fillColor: pants, strokeColor: 'rgba(148,163,184,0.22)', strokeWidth: 1,
      }, `${prefix}-thigh-${sTag}`, {
        keyframes: times5.map((tm, ki) => ({
          time: tm, properties: { x: legFrames[ki]!.tcx, y: legFrames[ki]!.tcy, rotation: legFrames[ki]!.tRot }, ...(ki > 0 ? { easing: 'easeInOutSine' } : {}),
        })),
        loop: false, timeOffset: 0,
      });
      element(out, slots, tag, `knee-${sTag}`, 'circle', { x: legFrames[0]!.kx, y: legFrames[0]!.ky }, {
        radius: round(11 * sc), fillColor: pants, strokeWidth: 0,
      }, `${prefix}-knee-${sTag}`, {
        keyframes: times5.map((tm, ki) => ({
          time: tm, properties: { x: legFrames[ki]!.kx, y: legFrames[ki]!.ky }, ...(ki > 0 ? { easing: 'easeInOutSine' } : {}),
        })),
        loop: false, timeOffset: 0,
      });
      element(out, slots, tag, `shin-${sTag}`, 'path', { x: legFrames[0]!.scx, y: legFrames[0]!.scy }, {
        segments: humanPts([[-11, -32], [11, -32], [9, 32], [-9, 32]]),
        closed: true, smooth: true, fillColor: pants, strokeColor: 'rgba(148,163,184,0.2)', strokeWidth: 1,
      }, `${prefix}-shin-${sTag}`, {
        keyframes: times5.map((tm, ki) => ({
          time: tm, properties: { x: legFrames[ki]!.scx, y: legFrames[ki]!.scy, rotation: legFrames[ki]!.sRot }, ...(ki > 0 ? { easing: 'easeInOutSine' } : {}),
        })),
        loop: false, timeOffset: 0,
      });
      element(out, slots, tag, `foot-${sTag}`, 'path', { x: round(legFrames[0]!.ax + side * 6 * sc), y: round(legFrames[0]!.ay + 4 * sc) }, {
        segments: humanPts([[-12, -6], [14, -5], [16, 6], [-12, 6]]),
        closed: true, smooth: true, fillColor: jacketDark, strokeColor: accent, strokeWidth: 1.2,
      }, `${prefix}-foot-${sTag}`, {
        keyframes: times5.map((tm, ki) => ({
          time: tm, properties: { x: round(legFrames[ki]!.ax + side * 6 * sc), y: round(legFrames[ki]!.ay + 4 * sc) }, ...(ki > 0 ? { easing: 'easeInOutSine' } : {}),
        })),
        loop: false, timeOffset: 0,
      });
    });

    // 2. Smooth organic torso + neck + overlapping scarf
    const torsoFrames = times5.map((tm, ki) => ({
      time: tm, properties: { y: round(pos.y + bobOffsets[ki]! * sc) }, ...(ki > 0 ? { easing: 'easeInOutSine' } : {}),
    }));
    element(out, slots, tag, 'neck', 'path', { x: pos.x, y: round(pos.y - 68 * sc) }, {
      segments: humanPts([[-12, -20], [12, -20], [14, 22], [-14, 22]]),
      closed: true, smooth: true, fillColor: skinShade, strokeWidth: 0,
    }, `${prefix}-neck`, {
      keyframes: times5.map((tm, ki) => ({
        time: tm, properties: { y: round(pos.y - 68 * sc + bobOffsets[ki]! * sc) }, ...(ki > 0 ? { easing: 'easeInOutSine' } : {}),
      })),
      loop: false, timeOffset: 0,
    });
    element(out, slots, tag, 'torso', 'path', { x: pos.x, y: pos.y }, {
      segments: humanPts([[0, -58], [46, -50], [42, 4], [36, 58], [0, 64], [-36, 58], [-42, 4], [-46, -50]]),
      closed: true, smooth: true,
      fillColor: `linear(180deg, ${jacket}, ${jacketDark})`, strokeColor: 'rgba(255,255,255,0.22)', strokeWidth: 1.5, ...ELEVATION_SHADOW,
    }, `${prefix}-torso`, { keyframes: torsoFrames, loop: false, timeOffset: 0 });
    element(out, slots, tag, 'scarf', 'path', { x: pos.x, y: round(pos.y - 46 * sc) }, {
      segments: humanPts([[-34, -8], [0, -14], [34, -8], [44, 16], [12, 12], [-18, 10], [-36, 6]]),
      closed: true, smooth: true, fillColor: scarfCol, strokeColor: 'rgba(15,23,42,0.25)', strokeWidth: 1.2,
    }, `${prefix}-scarf`, {
      keyframes: times5.map((tm, ki) => ({
        time: tm, properties: { y: round(pos.y - 46 * sc + bobOffsets[ki]! * sc), rotation: ki % 2 === 1 ? 3 : -2 }, ...(ki > 0 ? { easing: 'easeInOutSine' } : {}),
      })),
      loop: false, timeOffset: 0,
    });

    // 3. Socket-locked 2-segment arms (shoulder -> upper arm -> elbow -> forearm -> hand)
    [-1, 1].forEach((side) => {
      const sTag = side < 0 ? 'l' : 'r';
      const shX = round(pos.x + side * 42 * sc);
      const shBaseY = round(pos.y - 42 * sc);
      const uaLen = 48 * sc;
      const faLen = 46 * sc;
      const uaDegs = (() => {
        if (action === 'wave') return side > 0 ? [95, 138, 110, 134, 95] : [-12, -20, -10, -18, -12];
        if (action === 'talk') return side > 0 ? [28, 56, 34, 52, 28] : [-26, -42, -52, -32, -26];
        if (action === 'pedal') return side > 0 ? [38, 44, 36, 42, 38] : [-38, -42, -36, -44, -38];
        if (action === 'pour') return side > 0 ? [52, 74, 78, 60, 52] : [-14, -18, -14, -18, -14];
        return side > 0 ? [12, 18, 10, 16, 12] : [-12, -18, -10, -16, -12];
      })();
      const faDegs = (() => {
        if (action === 'wave') return side > 0 ? [146, 176, 140, 174, 146] : [-6, -14, -4, -12, -6];
        if (action === 'talk') return side > 0 ? [78, 118, 86, 112, 78] : [-72, -96, -114, -84, -72];
        if (action === 'pedal') return side > 0 ? [70, 78, 68, 76, 70] : [-70, -76, -68, -78, -70];
        if (action === 'pour') return side > 0 ? [82, 116, 124, 94, 82] : [-18, -24, -18, -22, -18];
        return side > 0 ? [18, 26, 16, 24, 18] : [-18, -26, -16, -24, -18];
      })();

      const armFrames = [0, 1, 2, 3, 4].map((ki) => {
        const sy = shBaseY + bobOffsets[ki]! * sc;
        const uRad = (uaDegs[ki]! * Math.PI) / 180;
        const ex = shX + Math.sin(uRad) * uaLen;
        const ey = sy + Math.cos(uRad) * uaLen;
        const fRad = (faDegs[ki]! * Math.PI) / 180;
        const wx = ex + Math.sin(fRad) * faLen;
        const wy = ey + Math.cos(fRad) * faLen;
        return {
          sx: round(shX), sy: round(sy),
          ucx: round((shX + ex) * 0.5), ucy: round((sy + ey) * 0.5),
          ex: round(ex), ey: round(ey),
          fcx: round((ex + wx) * 0.5), fcy: round((ey + wy) * 0.5),
          wx: round(wx), wy: round(wy),
          uRot: round(-uaDegs[ki]!, 1),
          fRot: round(-faDegs[ki]!, 1),
        };
      });

      element(out, slots, tag, `shldr-${sTag}`, 'circle', { x: armFrames[0]!.sx, y: armFrames[0]!.sy }, {
        radius: round(14 * sc), fillColor: jacket, strokeWidth: 0,
      }, `${prefix}-sh-${sTag}`, {
        keyframes: times5.map((tm, ki) => ({ time: tm, properties: { y: armFrames[ki]!.sy }, ...(ki > 0 ? { easing: 'easeInOutSine' } : {}) })),
        loop: false, timeOffset: 0,
      });
      element(out, slots, tag, `arm-${sTag}`, 'path', { x: armFrames[0]!.ucx, y: armFrames[0]!.ucy }, {
        segments: humanPts([[-12, -26], [12, -26], [10, 26], [-10, 26]]),
        closed: true, smooth: true, fillColor: jacket, strokeColor: 'rgba(255,255,255,0.2)', strokeWidth: 1.2,
      }, `${prefix}-arm-${sTag}`, {
        keyframes: times5.map((tm, ki) => ({
          time: tm, properties: { x: armFrames[ki]!.ucx, y: armFrames[ki]!.ucy, rotation: armFrames[ki]!.uRot }, ...(ki > 0 ? { easing: 'easeInOutSine' } : {}),
        })),
        loop: false, timeOffset: 0,
      });
      element(out, slots, tag, `elb-${sTag}`, 'circle', { x: armFrames[0]!.ex, y: armFrames[0]!.ey }, {
        radius: round(10 * sc), fillColor: jacketDark, strokeWidth: 0,
      }, `${prefix}-elb-${sTag}`, {
        keyframes: times5.map((tm, ki) => ({
          time: tm, properties: { x: armFrames[ki]!.ex, y: armFrames[ki]!.ey }, ...(ki > 0 ? { easing: 'easeInOutSine' } : {}),
        })),
        loop: false, timeOffset: 0,
      });
      element(out, slots, tag, `farm-${sTag}`, 'path', { x: armFrames[0]!.fcx, y: armFrames[0]!.fcy }, {
        segments: humanPts([[-10, -25], [10, -25], [8, 25], [-8, 25]]),
        closed: true, smooth: true, fillColor: jacketDark, strokeColor: 'rgba(255,255,255,0.18)', strokeWidth: 1,
      }, `${prefix}-farm-${sTag}`, {
        keyframes: times5.map((tm, ki) => ({
          time: tm, properties: { x: armFrames[ki]!.fcx, y: armFrames[ki]!.fcy, rotation: armFrames[ki]!.fRot }, ...(ki > 0 ? { easing: 'easeInOutSine' } : {}),
        })),
        loop: false, timeOffset: 0,
      });
      element(out, slots, tag, `hand-${sTag}`, 'circle', { x: armFrames[0]!.wx, y: armFrames[0]!.wy }, {
        radius: round(10 * sc), fillColor: skin, strokeColor: skinShade, strokeWidth: 1.2,
      }, `${prefix}-hand-${sTag}`, {
        keyframes: times5.map((tm, ki) => ({
          time: tm, properties: { x: armFrames[ki]!.wx, y: armFrames[ki]!.wy }, ...(ki > 0 ? { easing: 'easeInOutSine' } : {}),
        })),
        loop: false, timeOffset: 0,
      });
    });

    // 4. Head + Hair + Facial Acting Rig (2.5D headTurnDeg parallax, dual blinks, brows, mouth)
    const hx = pos.x;
    const hyBase = pos.y - 108 * sc;
    const tLateHead = round(t3 + (t4 - t3) * 0.55, 3);
    const headTimes = [t0, t1, t2, t3, tLateHead, t4];
    const headBobs = [0, -5, -1, 4, 2, 0];
    const headDegs = [0, -headTurnDeg, 2, headTurnDeg * 0.9, round(-headTurnDeg * 0.28, 2), 0];
    const glanceOffsets = [0, -4, 1, 4, -2, 0];

    const projectHuman = (dx: number, dy: number, ki: number, depthParallax = 0.7) => {
      const deg = headDegs[ki]!;
      const rad = (deg * Math.PI) / 180;
      const parallaxX = Math.sin(rad) * 14 * depthParallax;
      const hy = hyBase + headBobs[ki]! * sc;
      return {
        x: round(hx + (dx * Math.cos(rad) - dy * Math.sin(rad) + parallaxX) * sc),
        y: round(hy + (dx * Math.sin(rad) + dy * Math.cos(rad)) * sc),
      };
    };

    [-36, 36].forEach((exOff, ei) => {
      element(out, slots, tag, `ear-${ei}`, 'circle', projectHuman(exOff, 4, 0, 0.2), {
        radius: round(9 * sc), fillColor: skinShade, strokeWidth: 0,
      }, `${prefix}-ear-${ei}`, {
        keyframes: headTimes.map((tm, ki) => ({ time: tm, properties: projectHuman(exOff, 4, ki, 0.2), ...(ki > 0 ? { easing: 'easeInOutSine' } : {}) })),
        loop: false, timeOffset: 0,
      });
    });

    element(out, slots, tag, 'head', 'path', { x: hx, y: round(hyBase) }, {
      segments: humanPts([[0, -42], [34, -34], [38, 2], [26, 36], [0, 44], [-26, 36], [-38, 2], [-34, -34]]),
      closed: true, smooth: true, fillColor: skin, strokeColor: skinShade, strokeWidth: 1.5, ...ELEVATION_SHADOW,
    }, `${prefix}-head`, {
      keyframes: headTimes.map((tm, ki) => ({
        time: tm, properties: { y: round(hyBase + headBobs[ki]! * sc), rotation: headDegs[ki]! }, ...(ki > 0 ? { easing: 'easeInOutSine' } : {}),
      })),
      loop: false, timeOffset: 0,
    });

    element(out, slots, tag, 'hair', 'path', { x: hx, y: round(hyBase - 22 * sc) }, {
      segments: humanPts([[-40, 12], [-38, -22], [-12, -34], [18, -32], [40, -16], [42, 10], [26, -6], [0, -12], [-24, -4]]),
      closed: true, smooth: true, fillColor: hairCol, strokeWidth: 0,
    }, `${prefix}-hair`, {
      keyframes: headTimes.map((tm, ki) => {
        const pt = projectHuman(0, -22, ki, 0.55);
        return { time: tm, properties: { x: pt.x, y: pt.y, rotation: headDegs[ki]! }, ...(ki > 0 ? { easing: 'easeInOutSine' } : {}) };
      }),
      loop: false, timeOffset: 0,
    });

    [-15, 15].forEach((edx, ei) => {
      const edy = -2;
      const pStart = projectHuman(edx, edy, 0, 0.7);
      element(out, slots, tag, `eye-outer-${ei}`, 'circle', pStart, {
        radius: round(9 * sc), fillColor: '#ffffff', strokeColor: skinShade, strokeWidth: 1,
      }, `${prefix}-eo-${ei}`, {
        keyframes: headTimes.map((tm, ki) => ({ time: tm, properties: projectHuman(edx, edy, ki, 0.7), ...(ki > 0 ? { easing: 'easeInOutSine' } : {}) })),
        loop: false, timeOffset: 0,
      });
      element(out, slots, tag, `eye-iris-${ei}`, 'circle', pStart, {
        radius: round(5.5 * sc), fillColor: humanEyeCol, strokeWidth: 0,
      }, `${prefix}-ei-${ei}`, {
        keyframes: headTimes.map((tm, ki) => ({ time: tm, properties: projectHuman(edx + glanceOffsets[ki]! * 0.5, edy, ki, 0.75), ...(ki > 0 ? { easing: 'easeInOutSine' } : {}) })),
        loop: false, timeOffset: 0,
      });
      element(out, slots, tag, `eye-pupil-${ei}`, 'circle', pStart, {
        radius: round(3 * sc), fillColor: '#090d16', strokeWidth: 0,
      }, `${prefix}-ep-${ei}`, {
        keyframes: headTimes.map((tm, ki) => ({ time: tm, properties: projectHuman(edx + glanceOffsets[ki]!, edy, ki, 0.8), ...(ki > 0 ? { easing: 'easeInOutSine' } : {}) })),
        loop: false, timeOffset: 0,
      });
      element(out, slots, tag, `eye-glint-${ei}`, 'circle', projectHuman(edx - 2, edy - 2, 0, 0.8), {
        radius: round(1.5 * sc), fillColor: '#ffffff', strokeWidth: 0,
      }, `${prefix}-eg-${ei}`, {
        keyframes: headTimes.map((tm, ki) => ({ time: tm, properties: projectHuman(edx + glanceOffsets[ki]! - 2, edy - 2, ki, 0.8), ...(ki > 0 ? { easing: 'easeInOutSine' } : {}) })),
        loop: false, timeOffset: 0,
      });

      const ta0 = round(at + dur * 0.26, 3);
      const taMid = round(at + dur * 0.295, 3);
      const taEnd = round(at + dur * 0.33, 3);
      const tb0 = round(at + dur * 0.55, 3);
      const tbMid = round(at + dur * 0.60, 3);
      const tbEnd = round(at + dur * 0.66, 3);
      const lidMidPt = projectHuman(edx, edy, 2, 0.7);
      element(out, slots, tag, `eyelid-${ei}`, 'rectangle', lidMidPt, {
        width: round(19 * sc), height: round(19 * sc), cornerRadius: round(9.5 * sc),
        fillColor: skin, strokeWidth: 0, opacity: 0,
      }, `${prefix}-lid-${ei}`, {
        keyframes: [
          { time: t0, properties: { opacity: 0, scaleY: 0.1 } },
          { time: ta0, properties: { opacity: 0, scaleY: 0.1 } },
          { time: taMid, properties: { opacity: 0.98, scaleY: 1 }, easing: 'easeInOutSine' },
          { time: taEnd, properties: { opacity: 0, scaleY: 0.1 }, easing: 'easeInOutSine' },
          { time: tb0, properties: { opacity: 0, scaleY: 0.1 } },
          { time: tbMid, properties: { opacity: 1, scaleY: 1 }, easing: 'easeInOutSine' },
          { time: tbEnd, properties: { opacity: 0, scaleY: 0.1 }, easing: 'easeInOutSine' },
        ],
        loop: false, timeOffset: 0,
      });
      element(out, slots, tag, `eyelash-${ei}`, 'path', lidMidPt, {
        segments: [[round(-8 * sc), 0], [0, round(4 * sc)], [round(8 * sc), 0]],
        closed: false, smooth: true, strokeColor: hairCol, strokeWidth: 2.2, strokeCap: 'round', opacity: 0,
      }, `${prefix}-lash-${ei}`, {
        keyframes: [
          { time: t0, properties: { opacity: 0 } },
          { time: ta0, properties: { opacity: 0 } },
          { time: taMid, properties: { opacity: 0.96 }, easing: 'easeInOutSine' },
          { time: taEnd, properties: { opacity: 0 }, easing: 'easeInOutSine' },
          { time: tb0, properties: { opacity: 0 } },
          { time: tbMid, properties: { opacity: 1 }, easing: 'easeInOutSine' },
          { time: tbEnd, properties: { opacity: 0 }, easing: 'easeInOutSine' },
        ],
        loop: false, timeOffset: 0,
      });

      const browTag = ei === 0 ? 'l' : 'r';
      const browBaseY = expression === 'surprised' ? -18 : (expression === 'focused' || expression === 'determined' ? -13 : -15);
      const browBaseRot = (expression === 'focused' || expression === 'determined') ? (ei === 0 ? 10 : -10) : (expression === 'happy' ? (ei === 0 ? -5 : 5) : 0);
      element(out, slots, tag, `brow-${browTag}`, 'path', projectHuman(edx, browBaseY, 0, 0.72), {
        segments: [[round(-9 * sc), round(2 * sc)], [0, round(-2 * sc)], [round(9 * sc), round(2 * sc)]],
        closed: false, smooth: true, strokeColor: hairCol, strokeWidth: 2.8, strokeCap: 'round', rotation: browBaseRot,
      }, `${prefix}-brow-${browTag}`, {
        keyframes: headTimes.map((tm, ki) => {
          const lift = ki === 1 || ki === 3 ? -2 : 0;
          const pt = projectHuman(edx, browBaseY + lift, ki, 0.72);
          return { time: tm, properties: { x: pt.x, y: pt.y, rotation: round(browBaseRot + headDegs[ki]! * 0.4, 1) }, ...(ki > 0 ? { easing: 'easeInOutSine' } : {}) };
        }),
        loop: false, timeOffset: 0,
      });
    });

    // Articulated mouth (smile / surprise / focused / speech keyframes)
    const mouthSegs = expression === 'surprised'
      ? humanPts([[-7, -4], [7, -4], [8, 6], [-8, 6]])
      : (expression === 'focused' || expression === 'determined')
        ? humanPts([[-11, 1], [0, -1], [11, 1]])
        : humanPts([[-13, -3], [0, 5], [13, -3]]);
    const mouthClosed = expression === 'surprised';
    element(out, slots, tag, 'mouth', 'path', projectHuman(0, 21, 0, 0.78), {
      segments: mouthSegs,
      closed: mouthClosed, smooth: true,
      ...(mouthClosed ? { fillColor: '#7f1d1d', strokeColor: '#450a0a', strokeWidth: 1.5 } : { strokeColor: '#9f1239', strokeWidth: 2.8, strokeCap: 'round' }),
    }, `${prefix}-mouth`, {
      keyframes: headTimes.map((tm, ki) => {
        const pt = projectHuman(0, 21, ki, 0.78);
        const talkSy = action === 'talk' ? (ki % 2 === 1 ? 1.85 : 0.75) : (expression === 'surprised' ? 1.2 : (ki === 1 || ki === 3 ? 1.25 : 1));
        const talkSx = action === 'talk' ? (ki % 2 === 1 ? 0.92 : 1.08) : 1;
        return {
          time: tm,
          properties: { x: pt.x, y: pt.y, rotation: headDegs[ki]!, scaleX: talkSx, scaleY: talkSy },
          ...(ki > 0 ? { easing: 'easeInOutSine' } : {}),
        };
      }),
      loop: false, timeOffset: 0,
    });

    if (typeof p.title === 'string' && p.title) {
      element(out, slots, tag, 'title', 'text', { x: 60, y: 44 }, {
        content: p.title, fontSize: 28, fontWeight: 'bold', color: '#f8fafc', fontFamily, anchor: 'top-left', justification: 'left',
      }, `${prefix}-title`, { keyframes: null, loop: false, timeOffset: 0 });
    }
    return;
  }

  // Owl / bird rig
  const perchY = round(pos.y + 124 * sc);
  if (p.perch !== false) {
    element(out, slots, tag, 'perch-branch', 'path', null, {
      pathData: `M 0 ${round(perchY + 28 * sc)} Q ${round(pos.x * 0.55)} ${round(perchY + 8 * sc)} ${round(pos.x)} ${perchY} Q ${round(pos.x + 300)} ${round(perchY - 6 * sc)} 1280 ${round(perchY - 34 * sc)}`,
      strokeColor: '#4e3524', strokeWidth: round(22 * sc), strokeCap: 'round', fillColor: null,
    }, `${prefix}-branch`, { keyframes: null, loop: false, timeOffset: 0 });
    element(out, slots, tag, 'perch-twig', 'path', null, {
      pathData: `M ${round(pos.x + 280 * sc)} ${round(perchY - 12 * sc)} L ${round(pos.x + 365 * sc)} ${round(perchY - 56 * sc)}`,
      strokeColor: '#4e3524', strokeWidth: round(10 * sc), strokeCap: 'round', fillColor: null,
    }, `${prefix}-twig`, { keyframes: null, loop: false, timeOffset: 0 });
    const leaves: Array<[number, number, Array<[number, number]>]> = [
      [pos.x - 245 * sc, perchY + 2 * sc, [[-14, 0], [0, -14], [14, -4], [4, 12]]],
      [pos.x + 320 * sc, perchY - 36 * sc, [[-12, -2], [6, -16], [16, 0], [0, 12]]],
      [pos.x + 372 * sc, perchY - 54 * sc, [[-10, -4], [8, -16], [14, 2], [-2, 10]]],
    ];
    leaves.forEach(([lx, ly, pts], li) => {
      element(out, slots, tag, `leaf-${li}`, 'path', { x: round(lx), y: round(ly) }, {
        segments: pts.map(([px, py]) => [round(px * sc), round(py * sc)]),
        closed: true, smooth: true, fillColor: '#2e7d47', strokeWidth: 0,
      }, `${prefix}-leaf-${li}`, { keyframes: null, loop: false, timeOffset: 0 });
    });
  }

  // 5 Fanned smooth rounded tail feathers tucked behind torso under perch
  [-2, -1, 0, 1, 2].forEach((ti) => {
    const tx = round(pos.x + ti * 11 * sc);
    const ty = round(pos.y + 106 * sc);
    const tFill = Math.abs(ti) % 2 === 1 ? '#cfa05b' : '#b7833d';
    element(out, slots, tag, `tail-${ti + 2}`, 'path', { x: tx, y: ty }, {
      segments: [[round(-8 * sc), round(-20 * sc)], [round(8 * sc), round(-20 * sc)], [round(10 * sc), round(16 * sc)], [0, round((30 - Math.abs(ti) * 3) * sc)], [round(-10 * sc), round(16 * sc)]],
      closed: true, smooth: true,
      fillColor: tFill, strokeColor: wingTip, strokeWidth: 0.8,
    }, `${prefix}-tail-${ti + 2}`, {
      keyframes: [
        { time: t0, properties: { rotation: ti * 5 } },
        { time: t1, properties: { rotation: ti * 7 - 2 }, easing: 'easeInOutSine' },
        { time: t2, properties: { rotation: ti * 8 + 3 }, easing: 'easeInOutSine' },
        { time: t3, properties: { rotation: ti * 6 - 1.5 }, easing: 'easeInOutSine' },
        { time: t4, properties: { rotation: ti * 5 }, easing: 'easeInOutSine' },
      ],
      loop: false, timeOffset: 0,
    });
  });

  // 3-tier articulated plumage wings (primaries + secondaries + coverts + rotational spring follow-through)
  [-1, 1].forEach((side) => {
    emitArticulatedPlumageWing(out, slots, tag, prefix, pos, sc, side as -1 | 1, wingFlapDeg, t0, t1, t2, t3, t4, {
      primary: wingPrimary,
      secondary: wingSecondary,
      covert: wingCovert,
      mantle: primary,
      tip: wingTip,
    });
  });

  const smoothPts = (pts: Array<[number, number]>, ox = 0, oy = 0): Array<[number, number]> =>
    pts.map(([x, y]) => [round(ox + x * sc), round(oy + y * sc)]);

  // Organic snow-white torso + breast shield with gentle breathing + owl chest flecks
  const torsoPos = { x: pos.x, y: round(pos.y + 24 * sc) };
  const breathKfs = [
    { time: t0, properties: { scaleX: 1, scaleY: 1 } },
    { time: t1, properties: { scaleX: 1.028, scaleY: 1.018 }, easing: 'easeInOutSine' },
    { time: t2, properties: { scaleX: 0.992, scaleY: 0.995 }, easing: 'easeInOutSine' },
    { time: t3, properties: { scaleX: 1.024, scaleY: 1.015 }, easing: 'easeInOutSine' },
    { time: t4, properties: { scaleX: 1, scaleY: 1 }, easing: 'easeInOutSine' },
  ];
  element(out, slots, tag, 'torso', 'path', null, {
    segments: smoothPts([[0, -80], [52, -56], [64, 6], [46, 68], [0, 86], [-46, 68], [-64, 6], [-52, -56]], torsoPos.x, torsoPos.y),
    closed: true, smooth: true,
    fillColor: primary, strokeColor: 'rgba(148,163,184,0.35)', strokeWidth: 1.2,
  }, `${prefix}-torso`, { keyframes: breathKfs, loop: false, timeOffset: 0 });
  element(out, slots, tag, 'belly', 'path', null, {
    segments: smoothPts([[0, -54], [38, -30], [42, 16], [24, 52], [0, 62], [-24, 52], [-42, 16], [-38, -30]], pos.x, round(pos.y + 40 * sc)),
    closed: true, smooth: true,
    fillColor: bellyColor, strokeWidth: 0,
  }, `${prefix}-belly`, { keyframes: breathKfs, loop: false, timeOffset: 0 });
  [-18, 0, 18].forEach((cyOff, ci) => {
    element(out, slots, tag, `chev-${ci}`, 'path', null, {
      pathData: `M ${round(pos.x - 16 * sc)} ${round(pos.y + (34 + cyOff) * sc)} L ${round(pos.x)} ${round(pos.y + (44 + cyOff) * sc)} L ${round(pos.x + 16 * sc)} ${round(pos.y + (34 + cyOff) * sc)}`,
      strokeColor: '#a17c4c', strokeWidth: 2.0, strokeCap: 'round', strokeJoin: 'round', fillColor: null, opacity: 0.72,
    }, `${prefix}-chev-${ci}`, { keyframes: null, loop: false, timeOffset: 0 });
  });

  // Claws gripping branch
  [-22, 22].forEach((txOff, ci) => {
    const tx = round(pos.x + txOff * sc);
    const ty = round(perchY - 6 * sc);
    element(out, slots, tag, `talon-${ci}`, 'path', { x: tx, y: ty }, {
      pathData: scalePoly([[-11, -3], [-3, 9], [0, -1], [3, 9], [11, -3]]),
      strokeColor: isOwl ? '#475569' : accent, strokeWidth: 3.4, strokeCap: 'round', strokeJoin: 'round', fillColor: null,
    }, `${prefix}-talon-${ci}`, { keyframes: null, loop: false, timeOffset: 0 });
  });

  // Optional clockwork brass gears on chest / shoulder
  if (hasGears) {
    const gears: Array<[number, number, number, number, number, number]> = [
      [pos.x - 28 * sc, pos.y + 20 * sc, 10, 22 * sc, 15 * sc, 160],
      [pos.x + 30 * sc, pos.y + 42 * sc, 8, 17 * sc, 11 * sc, -200],
    ];
    gears.forEach(([gx, gy, teeth, ro, ri, rotTot], gi) => {
      element(out, slots, tag, `gear-${gi}`, 'path', { x: round(gx), y: round(gy) }, {
        pathData: buildGearPathData(teeth, ro, ri),
        fillColor: gi === 0 ? 'rgba(217,119,6,0.88)' : 'rgba(245,158,11,0.88)',
        strokeColor: '#fef3c7', strokeWidth: 1.4,
      }, `${prefix}-gear-${gi}`, {
        keyframes: [
          { time: t0, properties: { rotation: 0 } },
          { time: t4, properties: { rotation: rotTot }, easing: 'linear' },
        ],
        loop: false, timeOffset: 0,
      });
      element(out, slots, tag, `gear-hub-${gi}`, 'circle', { x: round(gx), y: round(gy) }, {
        radius: round(ri * 0.42), fillColor: '#1e1b4b', strokeColor: '#fef3c7', strokeWidth: 1.5,
      }, `${prefix}-ghub-${gi}`, { keyframes: null, loop: false, timeOffset: 0 });
    });
  }

  // Head + heart-shaped barn-owl facial disc + 2.5D head-turn parallax eyes, dual blinks, and beak
  const hx = pos.x;
  const hy = round(pos.y - 84 * sc);
  const tLateHead = round(t3 + (t4 - t3) * 0.55, 3);
  const headTimes = [t0, t1, t2, t3, tLateHead, t4];
  const headDegs = [0, -headTurnDeg, 2, headTurnDeg * 0.9, round(-headTurnDeg * 0.28, 2), 0];
  const glanceOffsets = [0, -5, 1, 5, -2, 0];

  const project = (dx: number, dy: number, deg: number, depthParallax = 0.7) => {
    const rad = (deg * Math.PI) / 180;
    const parallaxX = Math.sin(rad) * 16 * depthParallax;
    return {
      x: round(hx + (dx * Math.cos(rad) - dy * Math.sin(rad) + parallaxX) * sc),
      y: round(hy + (dx * Math.sin(rad) + dy * Math.cos(rad)) * sc),
    };
  };

  element(out, slots, tag, 'head', 'path', null, {
    segments: smoothPts([[-42, -52], [-18, -42], [0, -48], [18, -42], [42, -52], [58, -10], [44, 34], [0, 44], [-44, 34], [-58, -10]], hx, hy),
    closed: true, smooth: true,
    fillColor: primary, strokeColor: 'rgba(148,163,184,0.45)', strokeWidth: 1.4,
  }, `${prefix}-head`, {
    keyframes: headTimes.map((tm, ki) => ({
      time: tm, properties: { rotation: headDegs[ki]! }, ...(ki > 0 ? { easing: 'easeInOutSine' } : {}),
    })),
    loop: false, timeOffset: 0,
  });

  // Heart-shaped barn-owl facial disc with warm golden-ochre rim
  const browStart = project(0, 0, 0, 0.35);
  element(out, slots, tag, 'brow', 'path', null, {
    segments: smoothPts([[-42, -22], [-18, -32], [0, -12], [18, -32], [42, -22], [42, 14], [0, 32], [-42, 14]], browStart.x, browStart.y),
    closed: true, smooth: true,
    fillColor: '#ffffff', strokeColor: isOwl ? '#d4943a' : '#cbd5e1', strokeWidth: isOwl ? 2.4 : 1.5, opacity: 0.99,
  }, `${prefix}-brow`, {
    keyframes: headTimes.map((tm, ki) => {
      const pt = project(0, 0, headDegs[ki]!, 0.35);
      return { time: tm, properties: { x: pt.x, y: pt.y, rotation: headDegs[ki]! }, ...(ki > 0 ? { easing: 'easeInOutSine' } : {}) };
    }),
    loop: false, timeOffset: 0,
  });

  [-22, 22].forEach((edx, ei) => {
    const edy = -2;
    const pStart = project(edx, edy, 0, 0.65);
    element(out, slots, tag, `eye-outer-${ei}`, 'circle', pStart, {
      radius: round(20 * sc), fillColor: '#fefce8', strokeColor: isOwl ? '#b45309' : '#1e1b4b', strokeWidth: 2,
    }, `${prefix}-eo-${ei}`, {
      keyframes: headTimes.map((tm, ki) => {
        const pt = project(edx, edy, headDegs[ki]!, 0.65);
        return { time: tm, properties: { x: pt.x, y: pt.y }, ...(ki > 0 ? { easing: 'easeInOutSine' } : {}) };
      }),
      loop: false, timeOffset: 0,
    });
    element(out, slots, tag, `eye-iris-${ei}`, 'circle', pStart, {
      radius: round(14.5 * sc), fillColor: eyeCol, strokeColor: '#b45309', strokeWidth: isOwl ? 1.8 : 0,
    }, `${prefix}-ei-${ei}`, {
      keyframes: headTimes.map((tm, ki) => {
        const pt = project(edx, edy, headDegs[ki]!, 0.65);
        return { time: tm, properties: { x: pt.x, y: pt.y }, ...(ki > 0 ? { easing: 'easeInOutSine' } : {}) };
      }),
      loop: false, timeOffset: 0,
    });
    element(out, slots, tag, `eye-pupil-${ei}`, 'circle', pStart, {
      radius: round(7.5 * sc), fillColor: '#090d16', strokeWidth: 0,
    }, `${prefix}-ep-${ei}`, {
      keyframes: headTimes.map((tm, ki) => {
        const pt = project(edx + glanceOffsets[ki]!, edy, headDegs[ki]!, 0.72);
        return { time: tm, properties: { x: pt.x, y: pt.y }, ...(ki > 0 ? { easing: 'easeInOutSine' } : {}) };
      }),
      loop: false, timeOffset: 0,
    });
    const glintStart = project(edx - 4, edy - 4, 0, 0.72);
    element(out, slots, tag, `eye-glint-${ei}`, 'circle', glintStart, {
      radius: round(3.0 * sc), fillColor: '#ffffff', strokeWidth: 0,
    }, `${prefix}-eg-${ei}`, {
      keyframes: headTimes.map((tm, ki) => {
        const pt = project(edx + glanceOffsets[ki]! - 3, edy - 4, headDegs[ki]!, 0.72);
        return { time: tm, properties: { x: pt.x, y: pt.y }, ...(ki > 0 ? { easing: 'easeInOutSine' } : {}) };
      }),
      loop: false, timeOffset: 0,
    });

    // Dual natural blinks (crisp early blink 0.26..0.33*dur + primary blink centered on 0.60*dur)
    const ta0 = round(at + dur * 0.26, 3);
    const taMid = round(at + dur * 0.295, 3);
    const taEnd = round(at + dur * 0.33, 3);
    const tb0 = round(at + dur * 0.55, 3);
    const tbMid = round(at + dur * 0.60, 3);
    const tbEnd = round(at + dur * 0.66, 3);
    const lidMidPt = project(edx, edy, headDegs[2]!, 0.65);
    element(out, slots, tag, `eyelid-${ei}`, 'rectangle', lidMidPt, {
      width: round(42 * sc), height: round(42 * sc), cornerRadius: round(21 * sc),
      fillColor: '#ffffff', strokeWidth: 0, opacity: 0,
    }, `${prefix}-lid-${ei}`, {
      keyframes: [
        { time: t0, properties: { opacity: 0, scaleY: 0.1 } },
        { time: ta0, properties: { opacity: 0, scaleY: 0.1 } },
        { time: taMid, properties: { opacity: 0.96, scaleY: 0.98 }, easing: 'easeInOutSine' },
        { time: taEnd, properties: { opacity: 0, scaleY: 0.1 }, easing: 'easeInOutSine' },
        { time: tb0, properties: { opacity: 0, scaleY: 0.1 } },
        { time: tbMid, properties: { opacity: 1, scaleY: 1 }, easing: 'easeInOutSine' },
        { time: tbEnd, properties: { opacity: 0, scaleY: 0.1 }, easing: 'easeInOutSine' },
      ],
      loop: false, timeOffset: 0,
    });
    const lashW = round(14 * sc);
    element(out, slots, tag, `eyelash-${ei}`, 'path', null, {
      segments: [[round(lidMidPt.x - lashW), round(lidMidPt.y + 1)], [round(lidMidPt.x), round(lidMidPt.y + 7 * sc)], [round(lidMidPt.x + lashW), round(lidMidPt.y + 1)]],
      closed: false, smooth: true, strokeColor: '#1e293b', strokeWidth: 2.8, strokeCap: 'round', opacity: 0,
    }, `${prefix}-lash-${ei}`, {
      keyframes: [
        { time: t0, properties: { opacity: 0 } },
        { time: ta0, properties: { opacity: 0 } },
        { time: taMid, properties: { opacity: 0.96 }, easing: 'easeInOutSine' },
        { time: taEnd, properties: { opacity: 0 }, easing: 'easeInOutSine' },
        { time: tb0, properties: { opacity: 0 } },
        { time: tbMid, properties: { opacity: 1 }, easing: 'easeInOutSine' },
        { time: tbEnd, properties: { opacity: 0 }, easing: 'easeInOutSine' },
      ],
      loop: false, timeOffset: 0,
    });
  });

  // Beak locked to head rotation with forward 2.5D parallax (smooth curved silhouette)
  const beakStart = project(0, 18, 0, 1.0);
  element(out, slots, tag, 'beak', 'path', beakStart, {
    segments: smoothPts([[0, -11], [10, 0], [0, 17], [-10, 0]]),
    closed: true, smooth: true, fillColor: accent, strokeColor: '#78350f', strokeWidth: 1,
  }, `${prefix}-beak`, {
    keyframes: headTimes.map((tm, ki) => {
      const pt = project(0, 18, headDegs[ki]!, 1.0);
      return { time: tm, properties: { x: pt.x, y: pt.y, rotation: headDegs[ki]! }, ...(ki > 0 ? { easing: 'easeInOutSine' } : {}) };
    }),
    loop: false, timeOffset: 0,
  });

  if (typeof p.title === 'string' && p.title) {
    element(out, slots, tag, 'title', 'text', { x: 60, y: 44 }, {
      content: p.title, fontSize: 28, fontWeight: 'bold', color: '#f8fafc', fontFamily, anchor: 'top-left', justification: 'left',
    }, `${prefix}-title`, { keyframes: null, loop: false, timeOffset: 0 });
  }
}

/**
 * Resolve `timeline` tweens that reference self-animating macro names (e.g. `k1` from `kpi_card`, `c1` from `chart`,
 * `w1` from `wordmark`) by forwarding computed stagger/start `at` times into the macro's `params.at` and removing the
 * synthetic wrapper target before `compileBatchTimelines` runs, preventing whole-batch rollbacks. Targets referencing a
 * `ridge_layer` name redirect to its primary `<name>-poly` item.
 */
function reconcileMacroTimelines(ops: readonly Op[]): Op[] {
  const macroOps = new Map<string, Op>();
  const ridgeNames = new Set<string>();
  const cloned: Op[] = ops.map((op) => ({ ...op }));

  cloned.forEach((op) => {
    const t = String(op.type ?? '');
    const p = (op.params && typeof op.params === 'object' ? op.params : (op.properties && typeof op.properties === 'object' ? op.properties : {})) as Record<string, unknown>;
    const nm = typeof op.name === 'string' && op.name.trim() ? op.name.trim() : (typeof p.name === 'string' && p.name.trim() ? p.name.trim() : null);
    if (!nm) return;
    if (SELF_ANIM_MACROS.has(t)) macroOps.set(nm, op);
    else if (t === 'ridge_layer') ridgeNames.add(nm);
  });

  if (macroOps.size === 0 && ridgeNames.size === 0) return ops as Op[];

  const out: Op[] = [];
  for (const op of cloned) {
    if (op.type !== 'timeline' || !Array.isArray(op.tweens)) {
      out.push(op);
      continue;
    }
    const labels = (op.labels && typeof op.labels === 'object' ? op.labels : {}) as Record<string, unknown>;
    const nextTweens: Array<Record<string, unknown>> = [];
    for (const rawTw of op.tweens) {
      if (!rawTw || typeof rawTw !== 'object') { nextTweens.push(rawTw as Record<string, unknown>); continue; }
      const tw = { ...(rawTw as Record<string, unknown>) };
      const rawTo = tw.to ?? tw.targets ?? tw.target;
      if (rawTo === undefined) { nextTweens.push(tw); continue; }
      const arr = Array.isArray(rawTo) ? rawTo : [rawTo];
      const touchesMacro = arr.some((r) => {
        if (typeof r !== 'string') return false;
        const clean = r.trim().replace(/^#/, '');
        return macroOps.has(clean) || ridgeNames.has(clean);
      });
      if (!touchesMacro) { nextTweens.push(tw); continue; }

      let baseAt = 0.15;
      if (typeof tw.at === 'number' && Number.isFinite(tw.at)) baseAt = tw.at;
      else if (typeof tw.position === 'number' && Number.isFinite(tw.position)) baseAt = tw.position;
      else if (typeof tw.at === 'string' && typeof labels[tw.at] === 'number') baseAt = labels[tw.at] as number;
      const delay = typeof tw.delay === 'number' && Number.isFinite(tw.delay) ? tw.delay : 0;
      const stag = typeof tw.stagger === 'number' && Number.isFinite(tw.stagger) ? tw.stagger : 0;

      const keptRefs: unknown[] = [];
      let firstKeptIdx = -1;
      arr.forEach((r, idx) => {
        if (typeof r !== 'string') { if (firstKeptIdx < 0) firstKeptIdx = idx; keptRefs.push(r); return; }
        const clean = r.trim().replace(/^#/, '');
        const mOp = macroOps.get(clean);
        if (mOp) {
          const curParams = (mOp.params && typeof mOp.params === 'object' ? mOp.params : {}) as Record<string, unknown>;
          if (curParams.at === undefined) {
            mOp.params = { ...curParams, at: round(Math.max(0, baseAt + delay + stag * idx), 3) };
          }
          return;
        }
        if (ridgeNames.has(clean)) {
          if (firstKeptIdx < 0) firstKeptIdx = idx;
          keptRefs.push(`${clean}-poly`);
          return;
        }
        if (firstKeptIdx < 0) firstKeptIdx = idx;
        keptRefs.push(r);
      });

      if (keptRefs.length === 0) continue;
      delete tw.target;
      delete tw.targets;
      tw.to = keptRefs.length === 1 && !Array.isArray(rawTo) ? keptRefs[0] : (keptRefs.length === 1 ? keptRefs[0] : keptRefs);
      if (firstKeptIdx > 0 && stag > 0) tw.delay = round(delay + stag * firstKeptIdx, 3);
      nextTweens.push(tw);
    }
    if (nextTweens.length > 0) {
      op.tweens = nextTweens;
      out.push(op);
    }
  }
  return out;
}

const GEO_REGION_ALIAS: Record<string, string> = {
  north_america: 'americas',
  'north america': 'americas',
  na: 'americas',
  us: 'usa',
  united_states: 'usa',
  asia: 'asia_pacific',
  apac: 'asia_pacific',
  global: 'world',
  earth: 'world',
  europe: 'europe',
  pacific: 'pacific',
  north_atlantic: 'north_atlantic',
  americas: 'americas',
  asia_pacific: 'asia_pacific',
  world: 'world',
  usa: 'usa',
};

function shiftSlotRef(v: unknown, slotOffset: number): unknown {
  if (typeof v === 'string' && /^\$\d+$/.test(v)) {
    return `$${slotOffset + Number.parseInt(v.slice(1), 10)}`;
  }
  if (Array.isArray(v)) {
    return v.map((entry) => shiftSlotRef(entry, slotOffset));
  }
  return v;
}

function emitDelegatedMacroOps(
  out: Op[],
  slots: { n: number },
  registerBg: string,
  delegOp: Op,
): void {
  const tmp = expandBatchMacros([{ type: 'set_background', backgroundColor: registerBg }, delegOp]);
  const slotOffset = slots.n;
  let maxSlotSeen = -1;
  for (const emitted of tmp) {
    if (emitted.type === 'set_background') continue;
    const cloned: Op = { ...emitted };
    if (cloned.itemId !== undefined) cloned.itemId = shiftSlotRef(cloned.itemId, slotOffset);
    if (cloned.itemIds !== undefined) cloned.itemIds = shiftSlotRef(cloned.itemIds, slotOffset);
    if (cloned.sourceId !== undefined) cloned.sourceId = shiftSlotRef(cloned.sourceId, slotOffset);
    if (cloned.targetId !== undefined) cloned.targetId = shiftSlotRef(cloned.targetId, slotOffset);
    if (cloned.type === 'timeline' && Array.isArray(cloned.tweens)) {
      cloned.tweens = cloned.tweens.map((rawTw) => {
        if (!rawTw || typeof rawTw !== 'object') return rawTw;
        const tw = { ...(rawTw as Record<string, unknown>) };
        if (tw.to !== undefined) tw.to = shiftSlotRef(tw.to, slotOffset);
        if (tw.target !== undefined) tw.target = shiftSlotRef(tw.target, slotOffset);
        if (tw.targets !== undefined) tw.targets = shiftSlotRef(tw.targets, slotOffset);
        return tw;
      });
    }
    if (cloned.type === 'create' || cloned.type === 'group') {
      maxSlotSeen++;
    }
    out.push(cloned);
  }
  if (maxSlotSeen >= 0) slots.n = slotOffset + maxSlotSeen + 1;
}

function resolveCanvasSizeDims(op: Op): { width: number; height: number } | null {
  const wNum = Number(op.width);
  const hNum = Number(op.height);
  if (Number.isFinite(wNum) && wNum >= 100 && Number.isFinite(hNum) && hNum >= 100) {
    return { width: wNum, height: hNum };
  }
  const rawPreset = typeof op.preset === 'string' ? op.preset.trim().toLowerCase() : '';
  if (!rawPreset) return null;
  const presetDims: Record<string, { width: number; height: number }> = {
    '1080p': { width: 1920, height: 1080 },
    hd_1080p: { width: 1920, height: 1080 },
    youtube: { width: 1920, height: 1080 },
    youtube_1080p: { width: 1920, height: 1080 },
    '4k': { width: 3840, height: 2160 },
    uhd: { width: 3840, height: 2160 },
    youtube_4k: { width: 3840, height: 2160 },
    '720p': { width: 1280, height: 720 },
    hd: { width: 1280, height: 720 },
    hd_720p: { width: 1280, height: 720 },
    square: { width: 1080, height: 1080 },
    instagram_square: { width: 1080, height: 1080 },
    instagram_story: { width: 1080, height: 1920 },
    tiktok: { width: 1080, height: 1920 },
    reels: { width: 1080, height: 1920 },
    portrait: { width: 1080, height: 1920 },
  };
  return presetDims[rawPreset] ?? null;
}

const GEO_CITY_COORDS: Record<string, [number, number]> = {
  LONDON: [-0.128, 51.507], LON: [-0.128, 51.507],
  PARIS: [2.352, 48.857], PAR: [2.352, 48.857],
  ZURICH: [8.541, 47.377], ZRH: [8.541, 47.377],
  FRANKFURT: [8.682, 50.111], FRA: [8.682, 50.111],
  MILAN: [9.19, 45.464], MIL: [9.19, 45.464],
  MADRID: [-3.704, 40.417], MAD: [-3.704, 40.417],
  AMSTERDAM: [4.904, 52.368], AMS: [4.904, 52.368],
  BRUSSELS: [4.352, 50.85], BRU: [4.352, 50.85],
  BERLIN: [13.405, 52.52], BER: [13.405, 52.52],
  MUNICH: [11.582, 48.135], MUC: [11.582, 48.135],
  VIENNA: [16.374, 48.208], VIE: [16.374, 48.208],
  ROME: [12.496, 41.903], ROM: [12.496, 41.903],
  LISBON: [-9.139, 38.722], LIS: [-9.139, 38.722],
  DUBLIN: [-6.26, 53.35], DUB: [-6.26, 53.35],
  STOCKHOLM: [18.069, 59.329], STO: [18.069, 59.329],
  OSLO: [10.752, 59.914], COPENHAGEN: [12.568, 55.676],
  WARSAW: [21.012, 52.23], PRAGUE: [14.438, 50.076],
  ATHENS: [23.728, 37.984], ISTANBUL: [28.978, 41.008],
  GENEVA: [6.143, 46.204], BARCELONA: [2.173, 41.385],
  HAMBURG: [9.994, 53.551], LYON: [4.836, 45.764], EDINBURGH: [-3.188, 55.953],
  NYC: [-74.006, 40.713], 'NEW YORK': [-74.006, 40.713],
  BOSTON: [-71.059, 42.36], CHICAGO: [-87.63, 41.878], ORD: [-87.63, 41.878],
  SF: [-122.419, 37.775], SFO: [-122.419, 37.775], 'SAN FRANCISCO': [-122.419, 37.775],
  LA: [-118.244, 34.052], LAX: [-118.244, 34.052], 'LOS ANGELES': [-118.244, 34.052],
  SEATTLE: [-122.332, 47.606], SEA: [-122.332, 47.606],
  MIAMI: [-80.192, 25.762], MIA: [-80.192, 25.762],
  TORONTO: [-79.383, 43.653], 'MEXICO CITY': [-99.133, 19.433],
  'SAO PAULO': [-46.633, -23.551], GRU: [-46.633, -23.551], 'BUENOS AIRES': [-58.382, -34.604],
  TOKYO: [139.692, 35.69], TYO: [139.692, 35.69],
  SEOUL: [126.978, 37.567], ICN: [126.978, 37.567],
  BEIJING: [116.407, 39.904], SHANGHAI: [121.474, 31.23],
  'HONG KONG': [114.169, 22.319], HKG: [114.169, 22.319], TAIPEI: [121.565, 25.033],
  SINGAPORE: [103.82, 1.352], SIN: [103.82, 1.352],
  SYDNEY: [151.209, -33.869], SYD: [151.209, -33.869], MELBOURNE: [144.963, -37.814],
  MUMBAI: [72.878, 19.076], DELHI: [77.209, 28.614], BENGALURU: [77.595, 12.972],
  DUBAI: [55.271, 25.205], DXB: [55.271, 25.205], DOHA: [51.531, 25.285],
  CAIRO: [31.236, 30.044], JOHANNESBURG: [28.047, -26.204], NAIROBI: [36.822, -1.292], LAGOS: [3.379, 6.524],
};

function expandGeoMap(
  out: Op[],
  slots: { n: number },
  op: Op,
  index: number,
  tag: string,
  props: Record<string, unknown>,
  isDarkCanvas: boolean,
  hasSetBackground: boolean,
): void {
  const pos = point(op.position, { x: 80, y: 76 });
  const w = Math.max(420, num(op.width, 1120));
  const h = Math.max(260, num(op.height, 568));
  const p = (op.params && typeof op.params === 'object' ? op.params : props) as Record<string, unknown>;
  const prefix = String(op.name ?? p.name ?? `geomap${index}`);
  const rawRegion = String(op.region ?? p.region ?? 'world').trim().toLowerCase();
  const canonicalRegion = GEO_REGION_ALIAS[rawRegion] ?? rawRegion;
  const rawProjInput = op.projection ?? p.projection;
  const normalizedProj = typeof rawProjInput === 'string' && rawProjInput.trim()
    ? (rawProjInput.trim() === 'natural_earth' ? 'naturalEarth' : rawProjInput.trim())
    : undefined;
  const rawStyle = String(op.style ?? p.style ?? 'auto').trim().toLowerCase();
  const rawReg = String(op.register ?? p.register ?? p.theme ?? '').trim().toLowerCase();
  const useLight =
    rawStyle === 'light_atlas' ||
    rawReg === 'editorial_light' ||
    rawReg === 'light_ivory' ||
    rawReg === 'minimal' ||
    (hasSetBackground && !isDarkCanvas && rawStyle !== 'dark_atlas' && rawReg !== 'editorial_dark' && rawReg !== 'dark_slate');
  const resolvedStyle: 'editorial' | 'dark_atlas' | 'light_atlas' =
    rawStyle === 'editorial'
      ? 'editorial'
      : rawStyle === 'dark_atlas'
        ? 'dark_atlas'
        : rawStyle === 'light_atlas'
          ? 'light_atlas'
          : (useLight ? 'light_atlas' : 'dark_atlas');
  const styleIsLight = resolvedStyle === 'light_atlas' || (resolvedStyle === 'editorial' && useLight);

  const surfaceBg = String(p.bg ?? p.backgroundColor ?? (styleIsLight ? '#faf7f2' : '#0b1220'));
  const borderColor = String(p.border ?? p.borderColor ?? (styleIsLight ? '#d6d3d1' : 'rgba(148,163,184,0.22)'));
  const titleColor = String(p.titleColor ?? (styleIsLight ? '#18181b' : '#f8fafc'));
  const mutedColor = String(p.mutedColor ?? p.subtitleColor ?? (styleIsLight ? '#52525b' : '#94a3b8'));
  const accent = String(p.accent ?? p.routeColor ?? (styleIsLight ? '#115e59' : '#38bdf8'));
  const fontOpt = typeof p.fontFamily === 'string' && p.fontFamily ? { fontFamily: p.fontFamily } : {};
  const at = num(p.at, 0.08);
  const dur = Math.max(2.0, num(op.duration ?? p.duration, 3.8));
  const sustainEnd = Math.max(round(at + dur, 3), 3.8);

  // Outer editorial map frame (subtle translucent border card, paired immediately with title/subtitle)
  element(out, slots, tag, 'frame', 'rectangle', pos, {
    width: w, height: h, cornerRadius: 14, anchor: 'top-left',
    fillColor: surfaceBg, strokeColor: borderColor, strokeWidth: 1,
    opacity: 0, ...(p.flat === true ? {} : ELEVATION_SHADOW),
  }, `${prefix}-frame`, {
    keyframes: [
      { time: 0, properties: { opacity: 0 } },
      ...(at > 0.01 ? [{ time: round(at, 3), properties: { opacity: 0 } }] : []),
      { time: round(at + 0.28, 3), properties: { opacity: 1 }, easing: 'easeOutCubic' },
    ],
    loop: false, timeOffset: 0,
  });

  // Top hairline editorial accent
  element(out, slots, tag, 'hairline', 'rectangle', { x: pos.x + 14, y: pos.y + 1 }, {
    width: Math.max(24, w - 28), height: 2, anchor: 'top-left',
    fillColor: accent, strokeWidth: 0, opacity: 0,
  }, `${prefix}-hairline`, {
    keyframes: [
      { time: 0, properties: { opacity: 0 } },
      ...(at > 0.01 ? [{ time: round(at, 3), properties: { opacity: 0 } }] : []),
      { time: round(at + 0.28, 3), properties: { opacity: styleIsLight ? 0.85 : 0.72 }, easing: 'easeOutCubic' },
      { time: round((at + 0.28 + sustainEnd) * 0.5, 3), properties: { opacity: 0.96 }, easing: 'easeInOutSine' },
      { time: sustainEnd, properties: { opacity: styleIsLight ? 0.85 : 0.72 }, easing: 'easeInOutSine' },
    ],
    loop: false, timeOffset: 0,
  });

  const title = typeof op.title === 'string' ? op.title : (typeof p.title === 'string' ? p.title : '');
  const subtitle = typeof p.subtitle === 'string' ? p.subtitle : '';
  const hasHeader = Boolean(title || subtitle);
  if (title) {
    element(out, slots, tag, 'title', 'text', { x: pos.x + 26, y: pos.y + 20 }, {
      content: title, fontSize: num(p.titleFontSize, 24), fontWeight: '800', color: titleColor,
      anchor: 'top-left', justification: 'left', opacity: 0, ...fontOpt,
    }, `${prefix}-title`, {
      keyframes: [
        { time: round(at, 3), properties: { opacity: 0 } },
        { time: round(at + 0.28, 3), properties: { opacity: 1 }, easing: 'easeOutCubic' },
      ],
      loop: false, timeOffset: 0,
    });
  }
  if (subtitle) {
    element(out, slots, tag, 'subtitle', 'text', { x: pos.x + 26, y: pos.y + (title ? 50 : 22) }, {
      content: subtitle, fontSize: num(p.subtitleFontSize, 14), color: mutedColor,
      anchor: 'top-left', justification: 'left', opacity: 0, ...fontOpt,
    }, `${prefix}-subtitle`, {
      keyframes: [
        { time: round(at + 0.04, 3), properties: { opacity: 0 } },
        { time: round(at + 0.32, 3), properties: { opacity: 1 }, easing: 'easeOutCubic' },
      ],
      loop: false, timeOffset: 0,
    });
  }

  const headerOffset = hasHeader ? (subtitle ? 76 : 56) : 18;
  const mapX = round(pos.x + 18);
  const mapY = round(pos.y + headerOffset);
  const mapW = Math.max(320, round(w - 36));
  const mapH = Math.max(180, round(h - headerOffset - 18));

  const rawHubList = p.hubs ?? op.hubs ?? p.cities ?? op.cities ?? p.nodes ?? op.nodes ?? p.markers ?? op.markers ?? p.locations ?? op.locations;
  let normHubs: Array<Record<string, unknown>> | undefined;
  const hubLookup = new Map<string, string>();
  if (Array.isArray(rawHubList) && rawHubList.length > 0) {
    normHubs = [];
    rawHubList.forEach((rawH, hi) => {
      if (typeof rawH === 'string') {
        const key = rawH.trim().toUpperCase();
        const found = GEO_CITY_COORDS[key];
        const id = key;
        hubLookup.set(key, id);
        if (found) {
          normHubs!.push({ id, label: rawH.trim(), lon: found[0], lat: found[1] });
        }
        return;
      }
      if (rawH && typeof rawH === 'object') {
        const ho = rawH as Record<string, unknown>;
        const rawId = ho.id ?? ho.name ?? ho.label ?? `H${hi + 1}`;
        const rawLabel = ho.label ?? ho.name ?? ho.id ?? rawId;
        const id = String(rawId).trim();
        const label = String(rawLabel).trim();
        const coords = Array.isArray(ho.coords) ? ho.coords : null;
        let lon = Number(ho.lon ?? ho.lng ?? (coords ? coords[0] : NaN));
        let lat = Number(ho.lat ?? (coords ? coords[1] : NaN));
        if (!Number.isFinite(lon) || !Number.isFinite(lat)) {
          const hit = GEO_CITY_COORDS[id.toUpperCase()] ?? GEO_CITY_COORDS[label.toUpperCase()];
          if (hit) {
            lon = hit[0];
            lat = hit[1];
          }
        }
        if (Number.isFinite(lon) && Number.isFinite(lat)) {
          hubLookup.set(id.toUpperCase(), id);
          hubLookup.set(label.toUpperCase(), id);
          normHubs!.push({ ...ho, id, label, lon, lat });
        }
      }
    });
  }

  const rawRouteList = p.routes ?? op.routes ?? p.arcs ?? op.arcs ?? p.links ?? op.links ?? p.edges ?? op.edges ?? p.corridors ?? op.corridors;
  let normRoutes: Array<Record<string, unknown>> | undefined;
  if (Array.isArray(rawRouteList)) {
    normRoutes = [];
    for (const rawR of rawRouteList) {
      if (Array.isArray(rawR) && rawR.length >= 2) {
        const fRaw = String(rawR[0] ?? '').trim();
        const tRaw = String(rawR[1] ?? '').trim();
        if (fRaw && tRaw) {
          normRoutes.push({
            from: hubLookup.get(fRaw.toUpperCase()) ?? fRaw,
            to: hubLookup.get(tRaw.toUpperCase()) ?? tRaw,
          });
        }
      } else if (rawR && typeof rawR === 'object') {
        const ro = rawR as Record<string, unknown>;
        const fRaw = String(ro.from ?? ro.source ?? '').trim();
        const tRaw = String(ro.to ?? ro.target ?? '').trim();
        normRoutes.push({
          ...ro,
          ...(fRaw ? { from: hubLookup.get(fRaw.toUpperCase()) ?? fRaw } : {}),
          ...(tRaw ? { to: hubLookup.get(tRaw.toUpperCase()) ?? tRaw } : {}),
        });
      }
    }
  }

  let corridorFitBounds = p.fitBounds ?? op.fitBounds;
  let corridorWatermark = p.showBasinLabel ?? p.showRegionWatermark ?? op.showRegionWatermark;
  if (!corridorFitBounds && p.center === undefined && p.scale === undefined && normHubs && normHubs.length >= 2) {
    const lons = normHubs.map((h) => Number(h.lon)).filter(Number.isFinite);
    const lats = normHubs.map((h) => Number(h.lat)).filter(Number.isFinite);
    if (lons.length >= 2 && lats.length >= 2) {
      const minLon = Math.min(...lons);
      const maxLon = Math.max(...lons);
      const minLat = Math.min(...lats);
      const maxLat = Math.max(...lats);
      const lonSpan = maxLon - minLon;
      const latSpan = maxLat - minLat;
      if (lonSpan <= 45 && latSpan <= 35) {
        const padLon = Math.max(4.5, round(lonSpan * 0.45, 2));
        const padLat = Math.max(3.0, round(latSpan * 0.45, 2));
        corridorFitBounds = [[round(minLon - padLon, 2), round(minLat - padLat, 2)], [round(maxLon + padLon, 2), round(maxLat + padLat, 2)]];
        if (corridorWatermark === undefined) corridorWatermark = false;
      }
    }
  }

  // Emit normalized geo_map primitive op for code-generator / live map stage
  const normalizedGeo: Op = {
    type: 'geo_map',
    name: prefix,
    position: [mapX, mapY],
    width: mapW,
    height: mapH,
    duration: round(sustainEnd, 3),
    params: {
      ...p,
      ...(normHubs && normHubs.length ? { hubs: normHubs } : {}),
      ...(normRoutes !== undefined ? { routes: normRoutes } : {}),
      ...(corridorFitBounds !== undefined ? { fitBounds: corridorFitBounds } : {}),
      ...(corridorWatermark !== undefined ? { showBasinLabel: corridorWatermark, showRegionWatermark: corridorWatermark } : {}),
      region: canonicalRegion,
      ...(normalizedProj ? { projection: normalizedProj } : {}),
      style: resolvedStyle,
      isLight: styleIsLight,
      ...(rawReg ? { register: rawReg } : {}),
      ...(p.oceanColor !== undefined ? { oceanColor: p.oceanColor } : {}),
      landColor: p.landColor ?? (styleIsLight ? '#e7e1d5' : '#1e293b'),
      coastColor: p.coastColor ?? (styleIsLight ? '#78716c' : '#475569'),
      routeColor: p.routeColor ?? accent,
      pulseColor: p.pulseColor ?? (styleIsLight ? '#b45309' : '#22d3ee'),
      labelColor: p.labelColor ?? titleColor,
      labelFontSize: Math.max(15, num(p.labelFontSize, 15)),
      sublabelFontSize: Math.max(12, num(p.sublabelFontSize, 12)),
      _chromeEmitted: true,
    },
    _step: `${tag} stage`,
  };
  out.push(normalizedGeo);

  // Subtle living longitude scanline across the map stage (Phase 2 motion coverage)
  element(out, slots, tag, 'scan', 'line', null, {
    from: [0, round(-mapH * 0.44)], to: [0, round(mapH * 0.44)],
    strokeColor: accent, strokeWidth: 1.2, dashArray: [4, 6], opacity: 0,
  }, `${prefix}-scan`, {
    keyframes: [
      { time: 0, properties: { x: round(mapX + mapW * 0.14), y: round(mapY + mapH * 0.5), opacity: 0 } },
      { time: round(at + 0.65, 3), properties: { x: round(mapX + mapW * 0.14), y: round(mapY + mapH * 0.5), opacity: 0 } },
      { time: round(at + 1.0, 3), properties: { x: round(mapX + mapW * 0.25), y: round(mapY + mapH * 0.5), opacity: 0.24 }, easing: 'easeOutCubic' },
      { time: sustainEnd, properties: { x: round(mapX + mapW * 0.86), y: round(mapY + mapH * 0.5), opacity: 0.18 }, easing: 'easeInOutSine' },
    ],
    loop: false, timeOffset: 0,
  });
}

interface ComposeGraphContext {
  isDarkCanvas: boolean;
  hasSetBackground: boolean;
  canvasW: number;
  canvasH: number;
}

function expandDesignComponent(
  out: Op[],
  slots: { n: number },
  op: Op,
  index: number,
  tag: string,
  props: Record<string, unknown>,
  ctx: ComposeGraphContext,
  reg?: ResolvedDesignRegister,
): void {
  const p = (op.params && typeof op.params === 'object' ? op.params : props) as Record<string, unknown>;
  const resolvedReg = reg ?? resolveDesignRegister({
    register: typeof (op.register ?? p.register) === 'string' ? String(op.register ?? p.register) : undefined,
    palette: (op.palette && typeof op.palette === 'object' ? op.palette : (p.palette && typeof p.palette === 'object' ? p.palette : undefined)) as Partial<DesignPaletteTokens> | undefined,
    typography: (op.typography && typeof op.typography === 'object' ? op.typography : (p.typography && typeof p.typography === 'object' ? p.typography : undefined)) as Partial<DesignTypographyTokens> | undefined,
    motionCadence: (op.motionCadence ?? p.motionCadence) as string | Partial<DesignMotionCadence> | undefined,
    margin: op.margin !== undefined ? num(op.margin, 48) : undefined,
    gap: op.gap !== undefined ? num(op.gap, 24) : undefined,
    duration: op.duration !== undefined ? num(op.duration, 4) : undefined,
    canvasBg: ctx.isDarkCanvas ? '#0b1020' : '#faf7f2',
  });

  const cType = String(op.componentType ?? p.componentType ?? op.type ?? 'kpi_tile').trim().toLowerCase();
  const pos = point(op.position, { x: resolvedReg.margin, y: resolvedReg.margin });
  const w = Math.max(180, num(op.width, 520));
  const h = Math.max(76, num(op.height, 220));
  const prefix = String(op.name ?? p.name ?? `cmp${index}`);
  const pal = resolvedReg.palette;
  const typo = resolvedReg.typography;
  const at = num(p.at, 0.08);
  const dur = Math.max(0.6, num(op.duration ?? p.duration, resolvedReg.motionCadence.duration));
  const sustainEnd = Math.max(round(at + 2.2, 3), resolvedReg.motionCadence.sustainEnd);
  const fontOpt = { fontFamily: typo.fontFamily };

  switch (cType) {
    case 'header': {
      const eyebrow = typeof p.eyebrow === 'string' ? p.eyebrow : '';
      const titleText = String(op.title ?? p.title ?? p.text ?? 'Title');
      const subtitleText = typeof p.subtitle === 'string' ? p.subtitle : '';
      const baseHero = Math.max(42, Math.min(typo.heroSize, subtitleText ? 44 : 50));
      const availTitleW = Math.max(180, w - 16);
      const heroFont = Math.max(26, Math.min(baseHero, Math.floor(availTitleW / Math.max(1, titleText.length * 0.55))));
      const bodyFont = Math.max(18, typo.bodySize);
      const tEnter0 = round(at, 3);
      const tEnter1 = round(at + 0.32, 3);
      if ((p.imageUrl || p.media || p.videoUrl || p.backdropImage || p.overMedia === true || p.scrim === true) && p.scrim !== false) {
        element(out, slots, tag, 'hdr-scrim', 'rectangle', { x: round(pos.x - 16), y: round(pos.y - 16) }, {
          width: w + 32, height: h + 32, anchor: 'top-left', cornerRadius: 12,
          fillColor: 'linear(180deg, rgba(10,14,24,0.72), rgba(10,14,24,0))', strokeWidth: 0, opacity: 0,
        }, `${prefix}-scrim`, {
          keyframes: [
            { time: 0, properties: { opacity: 0 } },
            ...(tEnter0 > 0.01 ? [{ time: tEnter0, properties: { opacity: 0 } }] : []),
            { time: tEnter1, properties: { opacity: 1 }, easing: 'easeOutCubic' },
          ],
          loop: false, timeOffset: 0,
        });
      }
      if (eyebrow) {
        element(out, slots, tag, 'eyebrow', 'text', { x: pos.x, y: pos.y }, {
          content: eyebrow.toUpperCase(), fontSize: 13, fontWeight: '700', color: pal.accent,
          anchor: 'top-left', justification: 'left', letterSpacing: 1.8, opacity: 0, ...fontOpt,
        }, `${prefix}-eyebrow`, {
          keyframes: [
            { time: 0, properties: { opacity: 0 } },
            ...(tEnter0 > 0.01 ? [{ time: tEnter0, properties: { opacity: 0 } }] : []),
            { time: tEnter1, properties: { opacity: 1 }, easing: 'easeOutCubic' },
          ],
          loop: false, timeOffset: 0,
        });
      }
      const titleY = pos.y + (eyebrow ? 24 : 2);
      element(out, slots, tag, 'title', 'text', { x: pos.x, y: titleY }, {
        content: titleText, fontSize: heroFont, fontWeight: '800', color: pal.text,
        anchor: 'top-left', justification: 'left', maxWidth: availTitleW,
        ...(p.wordWrap !== true ? { wordWrap: false } : {}),
        opacity: 0, ...fontOpt,
      }, `${prefix}-title`, {
        keyframes: [
          { time: 0, properties: { opacity: 0 } },
          ...(tEnter0 > 0.01 ? [{ time: tEnter0, properties: { opacity: 0 } }] : []),
          { time: tEnter1, properties: { opacity: 1 }, easing: 'easeOutCubic' },
        ],
        loop: false, timeOffset: 0,
      });
      const subY = titleY + Math.round(heroFont * 1.12) + 4;
      if (subtitleText) {
        element(out, slots, tag, 'subtitle', 'text', { x: pos.x, y: subY }, {
          content: subtitleText, fontSize: bodyFont, color: pal.muted,
          anchor: 'top-left', justification: 'left', opacity: 0, ...fontOpt,
        }, `${prefix}-subtitle`, {
          keyframes: [
            { time: 0, properties: { opacity: 0 } },
            ...(tEnter0 > 0.01 ? [{ time: tEnter0, properties: { opacity: 0 } }] : []),
            { time: round(tEnter1 + 0.04, 3), properties: { opacity: 1 }, easing: 'easeOutCubic' },
          ],
          loop: false, timeOffset: 0,
        });
      }
      const minClearRuleY = subtitleText ? subY + bodyFont + 10 : titleY + heroFont + 10;
      const ruleY = Math.max(round(pos.y + h - 4), round(minClearRuleY));
      element(out, slots, tag, 'rule', 'rectangle', { x: pos.x, y: ruleY }, {
        width: w, height: 1.5, anchor: 'top-left',
        fillColor: pal.border, strokeWidth: 0, opacity: 0,
      }, `${prefix}-rule`, {
        keyframes: [
          { time: 0, properties: { opacity: 0 } },
          ...(tEnter0 > 0.01 ? [{ time: tEnter0, properties: { opacity: 0 } }] : []),
          { time: tEnter1, properties: { opacity: 1 }, easing: 'easeOutCubic' },
        ],
        loop: false, timeOffset: 0,
      });
      element(out, slots, tag, 'accent-bar', 'rectangle', { x: pos.x, y: ruleY - 1 }, {
        width: Math.min(180, Math.round(w * 0.16)), height: 3, anchor: 'top-left',
        fillColor: pal.accent, strokeWidth: 0, opacity: 0,
      }, `${prefix}-accent`, {
        keyframes: [
          { time: 0, properties: { opacity: 0, scaleX: 0.2 } },
          ...(tEnter0 > 0.01 ? [{ time: tEnter0, properties: { opacity: 0, scaleX: 0.2 } }] : []),
          { time: round(tEnter1 + 0.18, 3), properties: { opacity: 1, scaleX: 1 }, easing: 'easeOutCubic' },
          { time: round((tEnter1 + 0.18 + sustainEnd) * 0.5, 3), properties: { opacity: 0.85, scaleX: 1.08 }, easing: 'easeInOutSine' },
          { time: sustainEnd, properties: { opacity: 1, scaleX: 1 }, easing: 'easeInOutSine' },
        ],
        loop: false, timeOffset: 0,
      });
      return;
    }
    case 'kpi_tile':
    case 'kpi_card': {
      let autoViz = p.viz;
      if (autoViz === undefined) {
        const unitStr = String(p.unit ?? p.suffix ?? '');
        const numVal = typeof p.value === 'number' && Number.isFinite(p.value) ? p.value : null;
        if (unitStr.includes('%') && numVal !== null && numVal >= 0 && numVal <= 100) {
          autoViz = { type: 'ring', percent: numVal };
        } else if (numVal !== null && numVal > 0 && w >= 260) {
          autoViz = (index % 2 === 0)
            ? { type: 'bars', align: 'right', values: [round(numVal * 0.54, 2), round(numVal * 0.72, 2), round(numVal * 0.86, 2), numVal] }
            : { type: 'sparkline', align: 'right', values: [round(numVal * 0.62, 2), round(numVal * 0.79, 2), round(numVal * 0.74, 2), numVal] };
        }
      }
      const kpiOp: Op = {
        type: 'kpi_card',
        name: prefix,
        position: [pos.x, pos.y],
        width: w,
        height: h,
        duration: dur,
        register: resolvedReg.register,
        params: {
          ...p,
          ...(autoViz !== undefined ? { viz: autoViz } : {}),
          bg: p.bg ?? pal.surface,
          border: p.border ?? pal.border,
          accent: p.accent ?? pal.accent,
          valueColor: p.valueColor ?? pal.text,
          labelColor: p.labelColor ?? pal.muted,
          fontFamily: p.fontFamily ?? typo.fontFamily,
          at,
          register: resolvedReg.register,
        },
      };
      emitDelegatedMacroOps(out, slots, pal.bg, kpiOp);
      return;
    }
    case 'series_plot':
    case 'chart': {
      const rawSeries = Array.isArray(p.series) ? (p.series as Array<Record<string, unknown>>) : null;
      const enrichedSeries = rawSeries && rawSeries.length === 1 && rawSeries[0] && typeof rawSeries[0] === 'object' && rawSeries[0].endpointBadge === undefined
        ? [{ ...rawSeries[0], endpointBadge: true }]
        : p.series;
      const chartOp: Op = {
        type: 'chart',
        name: prefix,
        position: [pos.x, pos.y],
        width: w,
        height: h,
        duration: dur,
        register: resolvedReg.register,
        params: {
          ...p,
          ...(enrichedSeries !== undefined ? { series: enrichedSeries } : {}),
          bg: p.bg ?? pal.surface,
          border: p.border ?? pal.border,
          titleColor: p.titleColor ?? pal.text,
          textColor: p.textColor ?? pal.muted,
          gridColor: p.gridColor ?? (resolvedReg.isDarkCanvas ? 'rgba(255,255,255,0.08)' : 'rgba(24,24,27,0.10)'),
          fontFamily: p.fontFamily ?? typo.fontFamily,
          scrubBack: p.scrubBack === true,
          at,
          register: resolvedReg.register,
        },
      };
      emitDelegatedMacroOps(out, slots, pal.bg, chartOp);
      return;
    }
    case 'table_grid':
    case 'compare_slide': {
      const cmpOp: Op = {
        type: 'compare_slide',
        name: prefix,
        position: [pos.x, pos.y],
        width: w,
        height: h,
        duration: dur,
        layout: String(op.layout ?? p.layout ?? 'editorial_table'),
        theme: resolvedReg.isDarkCanvas ? 'dark_slate' : 'light_ivory',
        params: {
          ...p,
          bg: p.bg ?? pal.bg,
          surface: p.surface ?? pal.surface,
          border: p.border ?? pal.border,
          textColor: p.textColor ?? pal.text,
          mutedColor: p.mutedColor ?? pal.muted,
          accent: p.accent ?? pal.accent,
          accent2: p.accent2 ?? pal.accent2,
          fontFamily: p.fontFamily ?? typo.fontFamily,
          layout: String(op.layout ?? p.layout ?? 'editorial_table'),
          theme: resolvedReg.isDarkCanvas ? 'dark_slate' : 'light_ivory',
          at,
        },
      };
      expandStepCards(out, slots, cmpOp, index, tag, cmpOp.params as Record<string, unknown>, resolvedReg.isDarkCanvas, true, ctx.canvasW, ctx.canvasH);
      return;
    }
    case 'pad_matrix':
    case 'knob_bank': {
      // Container bezel + centered pad matrix or knob bank using shared hardware_panel primitives
      element(out, slots, tag, 'bezel', 'rectangle', pos, {
        width: w, height: h, cornerRadius: 14, anchor: 'top-left',
        fillColor: pal.surface, strokeColor: pal.border, strokeWidth: 1, opacity: 0,
        ...(p.flat === true ? {} : ELEVATION_SHADOW),
      }, `${prefix}-bezel`, {
        keyframes: [{ time: round(at, 3), properties: { opacity: 0 } }, { time: round(at + 0.3, 3), properties: { opacity: 1 }, easing: 'easeOutCubic' }],
        loop: false, timeOffset: 0,
      });
      if (typeof p.title === 'string' && p.title) {
        element(out, slots, tag, 'title', 'text', { x: pos.x + 20, y: pos.y + 16 }, {
          content: p.title, fontSize: 18, fontWeight: '700', color: pal.text, anchor: 'top-left', justification: 'left', opacity: 0, ...fontOpt,
        }, `${prefix}-title`, {
          keyframes: [{ time: round(at, 3), properties: { opacity: 0 } }, { time: round(at + 0.3, 3), properties: { opacity: 1 }, easing: 'easeOutCubic' }],
          loop: false, timeOffset: 0,
        });
      }
      const headH = typeof p.title === 'string' && p.title ? 48 : 16;
      const bodyX = pos.x + 20;
      const bodyY = pos.y + headH;
      const bodyW = Math.max(140, w - 40);
      const bodyH = Math.max(80, h - headH - 20);
      if (cType === 'pad_matrix') {
        const padsArr = Array.isArray(p.pads) ? (p.pads as Array<Record<string, unknown>>) : null;
        const padRows = Math.max(1, Math.min(8, Math.round(num(p.rows, padsArr ? Math.max(1, Math.ceil(padsArr.length / 4)) : 2))));
        const padCols = Math.max(1, Math.min(16, Math.round(num(p.cols, padsArr ? Math.min(8, Math.max(2, padsArr.length)) : 4))));
        const customPalette = padsArr
          ? padsArr.map((item) => String(item.color ?? pal.accent))
          : null;
        const customLabels = padsArr
          ? padsArr.map((item, pi) => String(item.label ?? String(pi + 1).padStart(2, '0')))
          : null;
        emitPadMatrix(out, slots, tag, prefix, {
          gridLeft: bodyX,
          pTop: bodyY,
          availW: bodyW,
          availH: bodyH,
          padRows,
          padCols,
          accent: pal.accent,
          fontFamily: typo.fontFamily,
          at,
          dur: Math.max(2.0, dur),
          customPalette,
          customLabels,
        });
      } else {
        const knobsArr = Array.isArray(p.knobs) ? (p.knobs as Array<Record<string, unknown>>) : null;
        const knobCount = knobsArr ? Math.max(1, Math.min(12, knobsArr.length)) : Math.max(1, Math.min(12, Math.round(num(p.knobCount, 4))));
        emitKnobBank(out, slots, tag, prefix, {
          knobCount,
          knobStartX: round(bodyX + 36),
          knobEndX: round(bodyX + bodyW - 36),
          ctrlY: round(bodyY + bodyH * 0.5),
          accent: pal.accent,
          at,
          dur: Math.max(2.0, dur),
        });
      }
      return;
    }
    case 'geo_stage':
    case 'geo_map': {
      expandGeoMap(out, slots, {
        ...op,
        type: 'geo_map',
        position: [pos.x, pos.y],
        width: w,
        height: h,
        duration: dur,
        params: {
          ...p,
          bg: p.bg ?? pal.surface,
          border: p.border ?? pal.border,
          titleColor: p.titleColor ?? pal.text,
          mutedColor: p.mutedColor ?? pal.muted,
          accent: p.accent ?? pal.accent,
          style: p.style ?? (resolvedReg.isDarkCanvas ? 'dark_atlas' : 'light_atlas'),
          register: resolvedReg.register,
          at,
        },
      }, index, tag, p, resolvedReg.isDarkCanvas, true);
      return;
    }
    case 'silk_field':
    case 'silk_waves': {
      expandSilkWaves(out, slots, {
        ...op,
        type: 'silk_waves',
        position: [pos.x, pos.y],
        width: w,
        height: h,
        duration: dur,
        variant: String(op.variant ?? p.variant ?? 'hairline_filaments'),
        params: {
          ...p,
          variant: op.variant ?? p.variant ?? 'hairline_filaments',
          colors: Array.isArray(p.colors) ? p.colors : [pal.accent, pal.accent2, pal.muted],
          at,
        },
      }, index, tag, p);
      return;
    }
    case 'flow_diagram':
    case 'diagram': {
      emitDelegatedMacroOps(out, slots, pal.bg, {
        type: 'flow_diagram',
        name: prefix,
        position: [pos.x, pos.y],
        width: w,
        height: h,
        duration: dur,
        params: {
          ...p,
          bg: p.bg ?? pal.surface,
          color: p.color ?? pal.text,
          accent: p.accent ?? pal.accent,
          fontFamily: p.fontFamily ?? typo.fontFamily,
          at,
        },
      });
      return;
    }
    case 'sequence_diagram': {
      emitDelegatedMacroOps(out, slots, pal.bg, {
        type: 'sequence_diagram',
        name: prefix,
        position: [pos.x, pos.y],
        width: w,
        height: h,
        duration: dur,
        params: {
          ...p,
          accent: p.accent ?? pal.accent,
          fontFamily: p.fontFamily ?? typo.fontFamily,
          at,
        },
      });
      return;
    }
    case 'spotlight_card': {
      emitDelegatedMacroOps(out, slots, pal.bg, {
        type: 'spotlight_card',
        name: prefix,
        position: [pos.x, pos.y],
        width: w,
        height: h,
        duration: dur,
        params: {
          ...p,
          cardBg: p.cardBg ?? pal.surface,
          textColor: p.textColor ?? pal.text,
          mutedColor: p.mutedColor ?? pal.muted,
          accent: p.accent ?? pal.accent,
          secondary: p.secondary ?? pal.accent2,
          fontFamily: p.fontFamily ?? typo.fontFamily,
          at,
        },
      });
      return;
    }
    case 'ui_transition': {
      emitDelegatedMacroOps(out, slots, pal.bg, {
        type: 'ui_transition',
        name: prefix,
        position: [pos.x, pos.y],
        width: w,
        height: h,
        duration: dur,
        params: {
          ...p,
          accent: p.accent ?? pal.accent,
          fontFamily: p.fontFamily ?? typo.fontFamily,
          at,
        },
      });
      return;
    }
    default:
      throw new BatchMacroError(`${tag}: unknown componentType "${cType}". Expected one of header, kpi_tile, series_plot, table_grid, pad_matrix, knob_bank, geo_stage, silk_field, flow_diagram, sequence_diagram, spotlight_card, ui_transition, diagram.`);
  }
}

function expandComposeGraph(
  out: Op[],
  slots: { n: number },
  op: Op,
  index: number,
  tag: string,
  props: Record<string, unknown>,
  ctx: ComposeGraphContext,
): void {
  const p = (op.params && typeof op.params === 'object' ? op.params : props) as Record<string, unknown>;
  const reg = resolveDesignRegister({
    register: typeof (op.register ?? p.register) === 'string' ? String(op.register ?? p.register) : undefined,
    palette: (op.palette && typeof op.palette === 'object' ? op.palette : (p.palette && typeof p.palette === 'object' ? p.palette : undefined)) as Partial<DesignPaletteTokens> | undefined,
    typography: (op.typography && typeof op.typography === 'object' ? op.typography : (p.typography && typeof p.typography === 'object' ? p.typography : undefined)) as Partial<DesignTypographyTokens> | undefined,
    motionCadence: (op.motionCadence ?? p.motionCadence) as string | Partial<DesignMotionCadence> | undefined,
    margin: op.margin !== undefined ? num(op.margin, 48) : (p.margin !== undefined ? num(p.margin, 48) : undefined),
    gap: op.gap !== undefined ? num(op.gap, 24) : (p.gap !== undefined ? num(p.gap, 24) : undefined),
    duration: op.duration !== undefined ? num(op.duration, 4) : undefined,
  });

  const rawComponents: Array<Record<string, unknown>> = Array.isArray(op.components)
    ? (op.components as Array<Record<string, unknown>>)
    : Array.isArray(p.components)
      ? (p.components as Array<Record<string, unknown>>)
      : Array.isArray(op.kpis ?? p.kpis)
        ? ((op.kpis ?? p.kpis) as Array<Record<string, unknown>>).map((k, ki): Record<string, unknown> => ({
            name: k?.name ?? `kpi_${ki}`,
            componentType: 'kpi_tile',
            slot: 'main',
            ...(k && typeof k === 'object' ? k : { label: `KPI ${ki + 1}`, value: k }),
          }))
        : [];
  if (rawComponents.length === 0) {
    return;
  }

  const gRec = op as Record<string, unknown>;
  const topBackdropImg = typeof (gRec['backdropImage'] ?? p.backdropImage ?? gRec['imageUrl'] ?? p.imageUrl) === 'string'
    ? String(gRec['backdropImage'] ?? p.backdropImage ?? gRec['imageUrl'] ?? p.imageUrl)
    : '';
  const hasGraphMedia = Boolean(
    topBackdropImg ||
    gRec['media'] || p.media ||
    rawComponents.some((c) => {
      const ct = String(c.componentType ?? c.type ?? '').toLowerCase();
      return ct === 'media' || ct === 'image' || ct === 'video' || ct === 'import_image' || ct === 'import_video' ||
        Boolean(c.backdropImage ?? c.imageUrl ?? c.media ?? c.videoUrl);
    }),
  );

  if (!ctx.hasSetBackground) {
    out.push({
      type: 'set_background',
      backgroundColor: reg.palette.bg,
      _step: `${tag} register background`,
    });
    ctx.hasSetBackground = true;
    ctx.isDarkCanvas = reg.isDarkCanvas;
  }
  if (topBackdropImg) {
    slots.n++;
    out.push({
      type: 'import_image',
      url: topBackdropImg,
      position: [round(ctx.canvasW * 0.5), round(ctx.canvasH * 0.5)],
      maxWidth: ctx.canvasW,
      name: `${String(op.name ?? `graph${index}`)}-backdrop`,
      _step: `${tag} backdrop media`,
    });
  }

  const layoutInputs: DesignComponentLayoutInput[] = rawComponents.map((c, ci) => {
    const posPair = Array.isArray(c.position) ? (c.position as unknown[]) : null;
    const posObj = !posPair && c.position && typeof c.position === 'object' ? (c.position as Record<string, unknown>) : null;
    const rawRel = c.relation && typeof c.relation === 'object' ? (c.relation as Record<string, unknown>) : null;
    const rawX = posPair ? posPair[0] : (posObj ? posObj.x : c.x);
    const rawY = posPair ? posPair[1] : (posObj ? posObj.y : c.y);
    return {
      id: String(c.name ?? c.id ?? `comp_${ci}`),
      componentType: String(c.componentType ?? c.type ?? 'kpi_tile'),
      slot: typeof c.slot === 'string' ? (c.slot as DesignSlotName) : undefined,
      x: typeof rawX === 'number' && Number.isFinite(rawX) ? rawX : undefined,
      y: typeof rawY === 'number' && Number.isFinite(rawY) ? rawY : undefined,
      width: typeof c.width === 'number' ? c.width : undefined,
      height: typeof c.height === 'number' ? c.height : undefined,
      ...(rawRel && typeof rawRel.type === 'string' && typeof rawRel.target === 'string'
        ? {
            relation: {
              type: rawRel.type as DesignLayoutRelationType,
              target: rawRel.target,
              gap: typeof rawRel.gap === 'number' ? rawRel.gap : undefined,
              padding: typeof rawRel.padding === 'number' ? rawRel.padding : undefined,
            },
          }
        : {}),
    };
  });

  const rawRelations = Array.isArray(op.relations)
    ? (op.relations as Array<Record<string, unknown>>)
    : Array.isArray(p.relations)
      ? (p.relations as Array<Record<string, unknown>>)
      : [];
  const relations = rawRelations
    .filter((r) => typeof r.type === 'string' && typeof r.source === 'string' && typeof r.target === 'string')
    .map((r) => ({
      type: String(r.type) as DesignLayoutRelationType,
      source: String(r.source),
      target: String(r.target),
      gap: typeof r.gap === 'number' ? r.gap : undefined,
      padding: typeof r.padding === 'number' ? r.padding : undefined,
    }));

  const resolvedBoxes = resolveDesignGraphLayout({
    canvas: { width: ctx.canvasW, height: ctx.canvasH },
    margin: reg.margin,
    gap: reg.gap,
    components: layoutInputs,
    relations,
  });

  const staggerStep = rawComponents.length > 1
    ? Math.min(0.18, Math.max(0.06, (reg.motionCadence.enterEnd * 0.75) / (rawComponents.length - 1)))
    : 0;

  rawComponents.forEach((rawComp, ci) => {
    const cid = layoutInputs[ci]!.id;
    const box = resolvedBoxes.get(cid)!;
    const cParams = (rawComp.params && typeof rawComp.params === 'object' ? rawComp.params : {}) as Record<string, unknown>;
    const compAt = num(cParams.at, round(0.06 + Math.min(0.95, ci * staggerStep), 3));
    const childTag = `${tag} [${cid}]`;
    const subType = String(rawComp.componentType ?? rawComp.type ?? 'kpi_tile');
    const mergedParams: Record<string, unknown> = {
      ...(rawComp.nodes !== undefined ? { nodes: rawComp.nodes } : {}),
      ...(rawComp.edges !== undefined ? { edges: rawComp.edges } : {}),
      ...(rawComp.stages !== undefined ? { stages: rawComp.stages } : {}),
      ...(rawComp.items !== undefined ? { items: rawComp.items } : {}),
      ...(rawComp.actors !== undefined ? { actors: rawComp.actors } : {}),
      ...(rawComp.messages !== undefined ? { messages: rawComp.messages } : {}),
      ...(rawComp.tags !== undefined ? { tags: rawComp.tags } : {}),
      ...(rawComp.cta !== undefined ? { cta: rawComp.cta } : {}),
      ...(rawComp.bullets !== undefined ? { bullets: rawComp.bullets } : {}),
      ...(rawComp.features !== undefined ? { features: rawComp.features } : {}),
      ...(rawComp.pills !== undefined ? { pills: rawComp.pills } : {}),
      ...(rawComp.fromCard !== undefined ? { fromCard: rawComp.fromCard } : {}),
      ...(rawComp.toCard !== undefined ? { toCard: rawComp.toCard } : {}),
      ...(rawComp.switchAt !== undefined ? { switchAt: rawComp.switchAt } : {}),
      ...(rawComp.mode !== undefined ? { mode: rawComp.mode } : {}),
      ...(rawComp.hubs !== undefined ? { hubs: rawComp.hubs } : {}),
      ...(rawComp.strands !== undefined ? { strands: rawComp.strands } : {}),
      ...(rawComp.ripples !== undefined ? { ripples: rawComp.ripples } : {}),
      ...(rawComp.bokeh !== undefined ? { bokeh: rawComp.bokeh } : {}),
      ...(rawComp.title !== undefined ? { title: rawComp.title } : {}),
      ...(rawComp.subtitle !== undefined ? { subtitle: rawComp.subtitle } : {}),
      ...(rawComp.eyebrow !== undefined ? { eyebrow: rawComp.eyebrow } : {}),
      ...(rawComp.label !== undefined ? { label: rawComp.label } : {}),
      ...(rawComp.value !== undefined ? { value: rawComp.value } : {}),
      ...(rawComp.unit !== undefined ? { unit: rawComp.unit } : {}),
      ...(rawComp.badge !== undefined ? { badge: rawComp.badge } : {}),
      ...(rawComp.viz !== undefined ? { viz: rawComp.viz } : {}),
      ...(rawComp.series !== undefined ? { series: rawComp.series } : {}),
      ...(rawComp.xLabels !== undefined ? { xLabels: rawComp.xLabels } : {}),
      ...(rawComp.cards !== undefined ? { cards: rawComp.cards } : {}),
      ...(rawComp.rows !== undefined ? { rows: rawComp.rows } : {}),
      ...(rawComp.pads !== undefined ? { pads: rawComp.pads } : {}),
      ...(rawComp.knobs !== undefined ? { knobs: rawComp.knobs } : {}),
      ...(rawComp.region !== undefined ? { region: rawComp.region } : {}),
      ...(rawComp.projection !== undefined ? { projection: rawComp.projection } : {}),
      ...(rawComp.routes !== undefined ? { routes: rawComp.routes } : {}),
      ...(rawComp.variant !== undefined ? { variant: rawComp.variant } : {}),
      ...(rawComp.layout !== undefined ? { layout: rawComp.layout } : {}),
      ...(rawComp.theme !== undefined ? { theme: rawComp.theme } : {}),
      ...(rawComp.style !== undefined ? { style: rawComp.style } : {}),
      ...(rawComp.columns !== undefined ? { columns: rawComp.columns } : {}),
      ...(rawComp.steps !== undefined ? { steps: rawComp.steps } : {}),
      ...(rawComp.callout !== undefined ? { callout: rawComp.callout } : {}),
      ...(rawComp.colors !== undefined ? { colors: rawComp.colors } : {}),
      ...(rawComp.imageUrl !== undefined ? { imageUrl: rawComp.imageUrl } : {}),
      ...(rawComp.backdropImage !== undefined ? { backdropImage: rawComp.backdropImage } : {}),
      ...(rawComp.media !== undefined ? { media: rawComp.media } : {}),
      ...(rawComp.videoUrl !== undefined ? { videoUrl: rawComp.videoUrl } : {}),
      ...(rawComp.scrim !== undefined ? { scrim: rawComp.scrim } : {}),
      ...(rawComp.wordWrap !== undefined ? { wordWrap: rawComp.wordWrap } : {}),
      ...(hasGraphMedia ? { overMedia: true } : {}),
      ...cParams,
      at: compAt,
    };
    const childOp: Op = {
      type: 'component',
      componentType: subType,
      name: cid,
      position: [box.x, box.y],
      width: box.width,
      height: box.height,
      duration: num(rawComp.duration, reg.motionCadence.duration),
      register: reg.register,
      params: mergedParams,
    };
    const knownComponentTypes = new Set([
      'header', 'kpi_tile', 'kpi_card', 'series_plot', 'chart',
      'table_grid', 'compare_slide', 'pad_matrix', 'knob_bank',
      'geo_stage', 'geo_map', 'silk_field', 'silk_waves',
      'flow_diagram', 'diagram', 'sequence_diagram', 'spotlight_card', 'ui_transition',
    ]);
    if (knownComponentTypes.has(subType.toLowerCase())) {
      expandDesignComponent(out, slots, childOp, index * 100 + ci, childTag, mergedParams, ctx, reg);
    } else {
      // Delegate generic macro types (e.g. hardware_panel, step_cards) through expandBatchMacros
      const delegOp: Op = {
        ...rawComp,
        type: subType,
        name: cid,
        position: [box.x, box.y],
        width: box.width,
        height: box.height,
        duration: num(rawComp.duration, reg.motionCadence.duration),
        params: {
          ...mergedParams,
          bg: mergedParams.bg ?? reg.palette.surface,
          border: mergedParams.border ?? reg.palette.border,
          accent: mergedParams.accent ?? reg.palette.accent,
          textColor: mergedParams.textColor ?? reg.palette.text,
          mutedColor: mergedParams.mutedColor ?? reg.palette.muted,
          theme: reg.isDarkCanvas ? 'dark_slate' : 'light_ivory',
          register: reg.register,
        },
      };
      emitDelegatedMacroOps(out, slots, reg.palette.bg, delegOp);
    }
  });
}

/**
 * The ops with every macro expanded. Ops that are not macros pass through
 * untouched; a malformed macro throws BatchMacroError naming the op.
 */
export function expandBatchMacros(ops: readonly Op[]): Op[] {
  const reconciled = reconcileMacroTimelines(ops);
  const hasDashboard = reconciled.some((o) => o.type === 'kpi_card' || o.type === 'chart' || o.type === 'flow_diagram');
  const hasLandscape = reconciled.some((o) => o.type === 'ridge_layer');
  let hasSetBackground = false;
  let isDarkCanvas = false;
  let canvasW = 1280;
  let canvasH = 720;
  for (const o of reconciled) {
    if (o.type === 'set_canvas_size') {
      const dims = resolveCanvasSizeDims(o);
      if (dims) {
        canvasW = dims.width;
        canvasH = dims.height;
      }
    } else if (o.type === 'set_background') {
      const bgVal = o.backgroundColor ?? o.color;
      if (typeof bgVal === 'string' && bgVal.trim()) {
        hasSetBackground = true;
        isDarkCanvas = hexLuminance(bgVal) < 0.45;
      }
    } else if (o.type === 'compose_graph' && !hasSetBackground) {
      const reg = resolveDesignRegister({
        register: typeof o.register === 'string' ? o.register : undefined,
        palette: (o.palette && typeof o.palette === 'object' ? o.palette : undefined) as Partial<DesignPaletteTokens> | undefined,
      });
      isDarkCanvas = reg.isDarkCanvas;
    }
  }
  let inferredCardBg: string | null = null;
  let inferredCardBorder: string | null = null;
  for (const o of reconciled) {
    if (o.type === 'kpi_card') {
      const p = (o.params && typeof o.params === 'object' ? o.params : (o.properties && typeof o.properties === 'object' ? o.properties : {})) as Record<string, unknown>;
      const rawBg = p.bg ?? p.backgroundColor;
      if (typeof rawBg === 'string' && rawBg.trim()) {
        inferredCardBg = rawBg;
        const rawBorder = p.border ?? p.borderColor;
        if (typeof rawBorder === 'string' && rawBorder.trim()) inferredCardBorder = rawBorder;
        break;
      }
    }
  }
  const out: Op[] = [];
  const slots = { n: 0 };
  const userKeyframeOps = new Set<Op>();
  const pendingAttachments: Array<{
    childSlot: string;
    sourceRef: string;
    childPos: Pt | null;
    targetRef: string;
    explicitOffset?: [number, number];
    pivotPt?: Pt;
    relOp: Op;
  }> = [];
  const foldTopLevelMacroParams = (rawOp: Op): Op => {
    const t = String(rawOp.type ?? '');
    if (!SELF_ANIM_MACROS.has(t) && t !== 'ridge_layer') return rawOp;
    const baseParams = (rawOp.params && typeof rawOp.params === 'object' ? rawOp.params : {}) as Record<string, unknown>;
    const folded: Record<string, unknown> = { ...baseParams };
    const topAliases: Array<[string, unknown]> = [
      ['nodes', rawOp.nodes],
      ['steps', rawOp.steps],
      ['edges', rawOp.edges],
      ['actors', rawOp.actors],
      ['messages', rawOp.messages],
      ['title', rawOp.title],
      ['subtitle', rawOp.subtitle],
      ['badge', rawOp.badge],
      ['tags', rawOp.tags],
      ['cta', rawOp.cta],
      ['cards', rawOp.cards],
      ['columns', rawOp.columns],
      ['rows', rawOp.rows],
      ['series', rawOp.series],
      ['kpis', rawOp.kpis],
      ['routes', rawOp.routes],
      ['hubs', rawOp.hubs],
      ['strands', rawOp.strands],
      ['ripples', rawOp.ripples],
      ['pads', rawOp.pads],
      ['knobs', rawOp.knobs],
      ['dryRun', rawOp.dryRun],
    ];
    for (const [k, v] of topAliases) {
      if (v !== undefined && folded[k] === undefined) folded[k] = v;
    }
    return { ...rawOp, params: folded };
  };
  reconciled.forEach((rawOp, index) => {
    const op = foldTopLevelMacroParams(rawOp);
    const tag = `op ${index} (${String(op.type)})`;
    const props = (op.properties && typeof op.properties === 'object' ? op.properties : {}) as Record<string, unknown>;
    switch (op.type) {
      case 'ring': {
        const count = Math.trunc(num(op.count, 12));
        if (count < 1 || count > MAX_ELEMENTS) throw new BatchMacroError(`${tag}: count is ${count}; a ring takes 1 to ${MAX_ELEMENTS} items.`);
        const c = point(op.center, { x: 400, y: 300 });
        const r = num(op.radius, 150);
        const startDeg = num(op.startAngle, -90); // the first item at 12 o'clock
        const prefix = String(op.name ?? `ring${index}`);
        const kfs = keyframesOf(op, tag);
        const period = num(op.period, 0);
        const stagger = num(op.stagger, period > 0 ? period / count : 0.05);
        for (let i = 0; i < count; i++) {
          const deg = startDeg + (360 * i) / count;
          const rad = (deg * Math.PI) / 180;
          // orient: true turns each item to face out from the centre (its rotation is the angle + 90).
          const p = op.orient === true ? { ...props, rotation: num(props.rotation, 0) + round(deg + 90) } : props;
          element(out, slots, tag, `item ${i}`, String(op.itemType ?? 'circle'),
            { x: c.x + r * Math.cos(rad), y: c.y + r * Math.sin(rad) }, p, `${prefix}_${i}`,
            { keyframes: kfs, duration: op.duration !== undefined ? num(op.duration, 2) : (period > 0 ? period : undefined), loop: op.loop !== false, timeOffset: i * stagger });
        }
        return;
      }
      case 'kpi_card': {
        const tl = point(op.position, { x: 60, y: 120 });
        const w = Math.max(180, num(op.width, 360));
        const h = Math.max(120, num(op.height, 180));
        const p = (op.params && typeof op.params === 'object' ? op.params : props) as Record<string, unknown>;
        const prefix = String(op.name ?? p.name ?? `kpi${index}`);
        const rawReg = String(op.register ?? p.register ?? p.theme ?? '');
        const useLightCard =
          rawReg === 'editorial_light' || rawReg === 'light_ivory' || rawReg === 'minimal' ||
          (hasSetBackground && !isDarkCanvas && !inferredCardBg && !p.bg && !p.backgroundColor && rawReg !== 'editorial_dark' && rawReg !== 'dark_slate');
        const bg = String(p.bg ?? p.backgroundColor ?? inferredCardBg ?? (useLightCard ? '#faf7f2' : '#0f172a'));
        const border = String(p.border ?? p.borderColor ?? inferredCardBorder ?? (useLightCard ? '#d6d3d1' : 'rgba(255,255,255,0.12)'));
        const accent = String(p.accent ?? p.accentColor ?? (useLightCard ? '#115e59' : '#22d3ee'));
        const valueColor = String(p.valueColor ?? (useLightCard ? '#18181b' : '#f8fafc'));
        const labelColor = String(p.labelColor ?? (useLightCard ? '#52525b' : '#94a3b8'));
        const radius = num(p.radius ?? p.cornerRadius, 14);
        const at = num(p.at, 0.15);
        const totalDur = Math.max(0.2, num(op.duration ?? p.duration, 1.5));
        const enterDur = Math.min(1.4, totalDur);
        const sustainEnd = Math.max(round(at + enterDur + 1.2, 3), 3.85);

        // 1. Bento card + subtle matched-alpha corner wash + crisp top-edge hairline accent
        // Hold opacity at 0 until `at` so staggered cards never appear as empty shells before text enters
        const cardEnterKfs = [
          { time: 0, properties: { opacity: 0 } },
          ...(at > 0.01 ? [{ time: round(at, 3), properties: { opacity: 0 } }] : []),
          { time: round(at + 0.3, 3), properties: { opacity: 1 }, easing: 'easeOutCubic' },
        ];
        element(out, slots, tag, 'card', 'rectangle', tl, {
          width: w, height: h, cornerRadius: radius, anchor: 'top-left',
          fillColor: depthCardFill(bg), strokeColor: border, strokeWidth: 1,
          ...(p.flat === true ? {} : ELEVATION_SHADOW), opacity: 0,
        }, `${prefix}-card`, {
          keyframes: cardEnterKfs,
          loop: false, timeOffset: 0,
        });
        element(out, slots, tag, 'glow', 'circle', { x: round(tl.x + w * 0.84), y: round(tl.y + h * 0.24) }, {
          radius: round(Math.min(w, h) * 0.38), fillColor: matchedAlphaRadial(accent, 0.12),
          strokeWidth: 0, opacity: 0,
        }, `${prefix}-glow`, {
          keyframes: [
            { time: 0, properties: { opacity: 0, scale: 0.94 } },
            { time: round(at + 0.15, 3), properties: { opacity: 0, scale: 0.94 } },
            { time: round(at + 0.55, 3), properties: { opacity: 0.12, scale: 1.0 }, easing: 'easeOutCubic' },
            { time: round((at + 0.55 + sustainEnd) * 0.5, 3), properties: { opacity: 0.14, scale: 1.04 }, easing: 'easeInOutSine' },
            { time: sustainEnd, properties: { opacity: 0.11, scale: 1.0 }, easing: 'easeInOutSine' },
          ],
          loop: false, timeOffset: 0,
        });
        element(out, slots, tag, 'top-accent', 'rectangle', { x: tl.x + radius, y: tl.y + 1 }, {
          width: Math.max(20, w - radius * 2), height: 2, anchor: 'top-left',
          fillColor: accent, strokeWidth: 0, opacity: 0,
        }, `${prefix}-top-accent`, {
          keyframes: [
            { time: 0, properties: { opacity: 0 } },
            ...(at > 0.01 ? [{ time: round(at, 3), properties: { opacity: 0 } }] : []),
            { time: round(at + 0.3, 3), properties: { opacity: useLightCard ? 0.85 : 0.72 }, easing: 'easeOutCubic' },
            { time: round((at + 0.3 + sustainEnd) * 0.5, 3), properties: { opacity: useLightCard ? 0.96 : 0.88 }, easing: 'easeInOutSine' },
            { time: sustainEnd, properties: { opacity: useLightCard ? 0.85 : 0.72 }, easing: 'easeInOutSine' },
          ],
          loop: false, timeOffset: 0,
        });
        element(out, slots, tag, 'specular', 'rectangle', { x: tl.x + radius, y: tl.y + 1 }, {
          width: Math.max(20, w - radius * 2), height: 1, anchor: 'top-left',
          fillColor: String(p.specularColor ?? 'rgba(255,255,255,0.20)'), opacity: 0,
        }, `${prefix}-spec`, {
          keyframes: cardEnterKfs,
          loop: false, timeOffset: 0,
        });
        // Bottom 2.5px live accent rail (keeps card visually alive past counter settle through 3.8s)
        const railW = Math.max(24, w - 44);
        const railY = round(tl.y + h - 7);
        element(out, slots, tag, 'rail-bg', 'line', null, {
          from: [round(tl.x + 22), railY], to: [round(tl.x + 22 + railW), railY],
          strokeColor: 'rgba(255,255,255,0.08)', strokeWidth: 2.5, strokeCap: 'round', opacity: 0,
        }, `${prefix}-rail-bg`, {
          keyframes: fadeInKfs(at + 0.05, 0.25, 1), loop: false, timeOffset: 0,
        });
        element(out, slots, tag, 'rail', 'line', null, {
          from: [round(tl.x + 22), railY], to: [round(tl.x + 22 + railW), railY],
          strokeColor: accent, strokeWidth: 2.5, strokeCap: 'round', opacity: 0,
        }, `${prefix}-rail`, {
          keyframes: [
            { time: 0, properties: { opacity: 0, trimEnd: 0 } },
            { time: round(at + 0.15, 3), properties: { opacity: 0.85, trimEnd: 0 } },
            { time: round(at + enterDur, 3), properties: { opacity: 0.92, trimEnd: 0.72 }, easing: 'easeOutCubic' },
            { time: round(Math.max(at + enterDur + 0.5, 2.75), 3), properties: { opacity: 1, trimEnd: 0.96 }, easing: 'easeInOutSine' },
            { time: sustainEnd, properties: { opacity: 0.78, trimEnd: 0.84 }, easing: 'easeInOutSine' },
          ],
          loop: false, timeOffset: 0,
        });

        const fontOpt = typeof p.fontFamily === 'string' && p.fontFamily ? { fontFamily: p.fontFamily } : {};
        const padX = num(p.padX, 22);
        const padY = num(p.padY, 20);
        if (typeof p.label === 'string' && p.label) {
          element(out, slots, tag, 'label', 'text', { x: tl.x + padX, y: tl.y + padY }, {
            content: String(p.label), fontSize: num(p.labelFontSize, 13), color: labelColor,
            anchor: 'top-left', justification: 'left', opacity: 0, ...fontOpt,
          }, `${prefix}-label`, {
            keyframes: [{ time: round(at), properties: { opacity: 0 } }, { time: round(at + 0.3), properties: { opacity: 1 }, easing: 'easeOutCubic' }],
            loop: false, timeOffset: 0,
          });
        }

        const valY = tl.y + padY + 26;
        const valSize = num(p.valueFontSize, Math.min(46, Math.round(h * 0.24)));
        const hasNum = typeof p.value === 'number' && Number.isFinite(p.value);
        const inferredDec = hasNum && String(p.value).includes('.') ? Math.min(3, String(p.value).split('.')[1]!.length) : 0;
        const dec = Math.max(0, Math.trunc(num(p.decimals, inferredDec)));
        const pre = typeof p.prefix === 'string' ? p.prefix : '';
        const rawUnit = typeof p.unit === 'string' ? p.unit.trim() : '';
        const autoUnit = rawUnit ? (/^[A-Za-zμµ°]/.test(rawUnit) ? ` ${rawUnit}` : rawUnit) : '';
        const suf = typeof p.suffix === 'string' ? p.suffix : autoUnit;
        const valProps: Record<string, unknown> = {
          content: typeof p.displayText === 'string'
            ? p.displayText
            : hasNum
              ? `${pre}${Number(p.value).toFixed(dec)}${suf}`
              : String(p.value ?? ''),
          fontSize: valSize, fontWeight: '800', color: valueColor,
          anchor: 'top-left', justification: 'left', tabularFigures: true, opacity: 0, ...fontOpt,
          ...(hasNum ? {
            counter: {
              from: num(p.startValue, 0), to: Number(p.value), decimals: dec,
              ...(pre ? { prefix: pre } : {}), ...(suf ? { suffix: suf } : {}),
              start: round(at + 0.08), duration: enterDur, easing: 'easeOutCubic', tabular: true,
            },
          } : {}),
        };
        element(out, slots, tag, 'value', 'text', { x: tl.x + padX, y: valY }, valProps, `${prefix}-val`, {
          keyframes: [
            { time: round(at), properties: { opacity: 0 } },
            { time: round(at + 0.3), properties: { opacity: 1 }, easing: 'easeOutCubic' },
            { time: round((at + enterDur + sustainEnd) * 0.5, 3), properties: { opacity: 0.98, scale: 1.015 }, easing: 'easeInOutSine' },
            { time: sustainEnd, properties: { opacity: 1, scale: 1 }, easing: 'easeInOutSine' },
          ],
          loop: false, timeOffset: 0,
        });

        const rawBadge = p.badge ?? p.delta ?? p.change;
        if (typeof rawBadge === 'string' && rawBadge) {
          const bTrim = rawBadge.trim();
          const isPos = /^[+▲↑]/.test(bTrim);
          const isNeg = /^[-▼↓]/.test(bTrim);
          const rawBAccent = String(p.badgeColor ?? (
            useLightCard
              ? (isPos ? '#047857' : isNeg ? '#be123c' : accent)
              : (isPos ? '#10b981' : isNeg ? '#f43f5e' : accent)
          ));
          const bAccent = useLightCard ? ensureWcagAAContrast(rawBAccent, bg, 4.5) : rawBAccent;
          const bFill = String(p.badgeBg ?? (
            useLightCard
              ? (isPos ? 'rgba(4,120,87,0.12)' : isNeg ? 'rgba(190,18,60,0.12)' : rgbaOf(bAccent, 0.10))
              : (isPos ? 'rgba(16,185,129,0.14)' : isNeg ? 'rgba(244,63,94,0.14)' : 'rgba(34,211,238,0.14)')
          ));
          const bw = Math.max(76, bTrim.length * 8.5 + 18);
          const by = valY + valSize + 10;
          const badgeKfs = [
            { time: 0, properties: { opacity: 0 } },
            { time: round(at + 0.15, 3), properties: { opacity: 0 } },
            { time: round(at + 0.45, 3), properties: { opacity: 1 }, easing: 'easeOutCubic' },
          ];
          element(out, slots, tag, 'badge-bg', 'rectangle', { x: tl.x + padX, y: by }, {
            width: bw, height: 24, cornerRadius: 6, anchor: 'top-left',
            fillColor: bFill,
            strokeColor: String(p.badgeBorder ?? bAccent), strokeWidth: 1, opacity: 0,
          }, `${prefix}-badge-bg`, {
            keyframes: badgeKfs,
            loop: false, timeOffset: 0,
          });
          element(out, slots, tag, 'badge-txt', 'text', { x: tl.x + padX + 9, y: by + 5 }, {
            content: rawBadge, fontSize: 12, fontWeight: 'bold', color: bAccent,
            anchor: 'top-left', justification: 'left', opacity: 0, ...fontOpt,
          }, `${prefix}-badge-txt`, {
            keyframes: badgeKfs,
            loop: false, timeOffset: 0,
          });
        }

        const viz = (p.viz && typeof p.viz === 'object' ? p.viz : null) as Record<string, unknown> | null;
        if (viz && viz.type === 'ring') {
          const pct = Math.max(0, Math.min(100, num(viz.percent, hasNum ? Number(p.value) : 75)));
          const vr = num(viz.radius, Math.min(h * 0.28, w * 0.14, 44));
          const sw = num(viz.strokeWidth, 8);
          const cx = tl.x + w - padX - vr - sw;
          const cy = tl.y + h * 0.56;
          element(out, slots, tag, 'ring-halo', 'circle', { x: cx, y: cy }, {
            radius: round(vr + sw + 8), fillColor: matchedAlphaRadial(String(viz.color ?? accent), 0.13),
            strokeWidth: 0, opacity: 0,
          }, `${prefix}-ring-halo`, {
            keyframes: [
              { time: 0, properties: { opacity: 0, scale: 0.96 } },
              { time: round(at + 0.35, 3), properties: { opacity: 0, scale: 0.96 } },
              { time: round(at + 0.75, 3), properties: { opacity: 0.12, scale: 1.0 }, easing: 'easeOutCubic' },
              { time: round((at + 0.75 + sustainEnd) * 0.5, 3), properties: { opacity: 0.14, scale: 1.05 }, easing: 'easeInOutSine' },
              { time: sustainEnd, properties: { opacity: 0.11, scale: 1.0 }, easing: 'easeInOutSine' },
            ],
            loop: false, timeOffset: 0,
          });
          element(out, slots, tag, 'ring-track', 'circle', { x: cx, y: cy }, {
            radius: vr, fillColor: null, strokeColor: String(viz.trackColor ?? (useLightCard ? 'rgba(24,24,27,0.12)' : 'rgba(255,255,255,0.12)')), strokeWidth: sw, opacity: 0,
          }, `${prefix}-ring-track`, {
            keyframes: [{ time: round(at), properties: { opacity: 0 } }, { time: round(at + 0.3), properties: { opacity: 1 }, easing: 'easeOutCubic' }],
            loop: false, timeOffset: 0,
          });
          const nArc = Math.max(8, Math.ceil((Math.max(2, pct) / 100) * 32));
          const aStart = -Math.PI / 2;
          const aSpan = (2 * Math.PI * Math.min(99.9, Math.max(1, pct))) / 100;
          const arcPts: number[][] = [];
          for (let ai = 0; ai <= nArc; ai++) {
            const th = aStart + (aSpan * ai) / nArc;
            arcPts.push([round(cx + vr * Math.cos(th)), round(cy + vr * Math.sin(th))]);
          }
          const tRingDone = round(at + 0.1 + enterDur, 3);
          element(out, slots, tag, 'ring-arc', 'path', null, {
            segments: arcPts, closed: false, smooth: true,
            strokeColor: String(viz.color ?? accent), strokeWidth: sw, strokeCap: 'round',
          }, `${prefix}-ring-arc`, {
            keyframes: [
              { time: 0, properties: { trimEnd: 0 } },
              { time: round(at + 0.1), properties: { trimEnd: 0 } },
              { time: tRingDone, properties: { trimEnd: 1 }, easing: 'easeOutCubic' },
              { time: round((tRingDone + sustainEnd) * 0.5, 3), properties: { trimEnd: 0.96, opacity: 0.92 }, easing: 'easeInOutSine' },
              { time: sustainEnd, properties: { trimEnd: 1, opacity: 1 }, easing: 'easeInOutSine' },
            ],
            loop: false, timeOffset: 0,
          });
          const autoCenter = typeof viz.centerText === 'string'
            ? viz.centerText
            : (typeof viz.sub === 'string' ? viz.sub : (suf.includes('%') || rawUnit === '%' ? 'OK' : `${pct}%`));
          element(out, slots, tag, 'ring-center', 'text', { x: cx, y: cy }, {
            content: autoCenter, fontSize: Math.max(11, Math.round(vr * 0.42)), fontWeight: 'bold', color: valueColor, justification: 'center', opacity: 0, ...fontOpt,
          }, `${prefix}-ring-center`, {
            keyframes: [{ time: round(at + 0.2), properties: { opacity: 0 } }, { time: round(at + 0.55), properties: { opacity: 1 }, easing: 'easeOutCubic' }],
            loop: false, timeOffset: 0,
          });
        } else if (viz && viz.type === 'dots') {
          const cols = Math.max(2, Math.min(20, Math.trunc(num(viz.cols, 12))));
          const rows = Math.max(1, Math.min(10, Math.trunc(num(viz.rows, 4))));
          const totalDots = cols * rows;
          const active = Math.max(0, Math.min(totalDots, Math.trunc(num(viz.active, totalDots))));
          const rDot = num(viz.dotRadius, 3.2);
          const gx0 = tl.x + padX;
          const gy0 = tl.y + h - padY - (rows - 1) * num(viz.gapY, 13) - rDot;
          const gapX = num(viz.gapX, Math.min(18, (w - padX * 2) / Math.max(1, cols - 1)));
          const gapY = num(viz.gapY, 13);
          const dotItems: Array<Record<string, unknown>> = [];
          for (let rr = 0; rr < rows; rr++) {
            for (let cc = 0; cc < cols; cc++) {
              const idx = rr * cols + cc;
              dotItems.push({
                x: round(gx0 + cc * gapX),
                y: round(gy0 + rr * gapY),
                fillColor: idx < active ? String(viz.color ?? accent) : String(viz.inactiveColor ?? 'rgba(255,255,255,0.14)'),
              });
            }
          }
          const createdDots = expandBatchMacros([{
            type: 'create_many', itemType: 'circle', name: `${prefix}-dot`,
            properties: { radius: rDot, strokeWidth: 0, opacity: 0 }, items: dotItems,
          }]);
          createdDots.forEach((dOp) => {
            if (dOp.type === 'create') {
              out.push(dOp);
              const ds = slots.n++;
              out.push({
                type: 'keyframe_animate', itemId: `$${ds}`,
                keyframes: [
                  { time: round(at + 0.15), properties: { opacity: 0 } },
                  { time: round(at + 0.5), properties: { opacity: 1 }, easing: 'easeOutCubic' },
                ],
                loop: false, _step: `${tag} dot`,
              });
            }
          });
        }
        const barVals = Array.isArray(viz?.values) ? viz!.values : (Array.isArray(viz?.data) ? viz!.data : null);
        const sparkVals = Array.isArray(viz?.values) ? viz!.values : (Array.isArray(viz?.data) ? viz!.data : null);
        if (viz && viz.type === 'bars' && barVals) {
          if (barVals.length > MACRO_MAX_POINTS) throw new BatchMacroError(`${tag}: viz.values has ${barVals.length} bars; a kpi_card takes up to ${MACRO_MAX_POINTS}.`);
          const vals = (barVals as unknown[]).map((v) => num(v, 0));
          const maxV = Math.max(1e-6, ...vals);
          const alignRight = viz.align === 'right' && w >= 260;
          const areaW = alignRight ? Math.max(76, Math.round(w * 0.34)) : Math.max(40, w - padX * 2);
          const barGap = alignRight ? 5 : 6;
          const bw = Math.max(6, Math.min(26, (areaW - barGap * (vals.length - 1)) / Math.max(1, vals.length)));
          const maxH = alignRight ? Math.min(num(viz.maxHeight, 52), Math.max(24, h * 0.42)) : Math.min(num(viz.maxHeight, 44), rawBadge ? 28 : 44);
          const bx0 = alignRight ? (tl.x + w - padX - (vals.length * bw + (vals.length - 1) * barGap)) : (tl.x + padX);
          const byBase = alignRight ? (tl.y + h * 0.72) : (tl.y + h - padY);
          vals.forEach((v, bi) => {
            const bh = Math.max(4, (v / maxV) * maxH);
            const cx = round(bx0 + bi * (bw + barGap) + bw * 0.5);
            const cyTarget = round(byBase - bh * 0.5);
            element(out, slots, tag, `bar-${bi}`, 'rectangle', { x: cx, y: byBase }, {
              width: round(bw), height: round(bh), cornerRadius: 3,
              fillColor: String(viz.color ?? accent), scaleY: 0.02, opacity: 0,
            }, `${prefix}-bar-${bi}`, {
              keyframes: [
                { time: round(at + 0.12 + bi * 0.04), properties: { y: byBase, scaleY: 0.02, opacity: 1 } },
                { time: round(at + 0.55 + bi * 0.04), properties: { y: cyTarget, scaleY: 1, opacity: 1 }, easing: 'easeOutCubic' },
              ],
              loop: false, timeOffset: 0,
            });
          });
        } else if (viz && viz.type === 'sparkline' && sparkVals && sparkVals.length >= 2) {
          if (sparkVals.length > MACRO_MAX_POINTS) throw new BatchMacroError(`${tag}: viz.values has ${sparkVals.length} points; a sparkline takes up to ${MACRO_MAX_POINTS}.`);
          const vals = (sparkVals as unknown[]).map((v) => num(v, 0));
          const vMin = Math.min(...vals);
          const vMax = Math.max(...vals);
          const span = Math.max(1e-6, vMax - vMin);
          const alignRight = viz.align === 'right' && w >= 260;
          const sxW = alignRight ? Math.max(80, Math.round(w * 0.34)) : Math.max(40, w - padX * 2);
          const sx0 = alignRight ? (tl.x + w - padX - sxW) : (tl.x + padX);
          const syH = alignRight ? Math.max(24, Math.min(48, Math.round(h * 0.34))) : Math.max(18, num(viz.height, 34));
          const syBot = alignRight ? (tl.y + h * 0.72) : (tl.y + h - padY);
          const sCol = String(viz.color ?? accent);
          element(out, slots, tag, 'spark-base', 'line', null, {
            from: [round(sx0), round(syBot)], to: [round(sx0 + sxW), round(syBot)],
            strokeColor: useLightCard ? 'rgba(24,24,27,0.12)' : 'rgba(255,255,255,0.10)', strokeWidth: 1, opacity: 0,
          }, `${prefix}-spark-base`, {
            keyframes: [{ time: round(at), properties: { opacity: 0 } }, { time: round(at + 0.3), properties: { opacity: 1 } }],
            loop: false, timeOffset: 0,
          });
          const rawPts = vals.map((v, si) => [
            round(sx0 + (sxW * si) / (vals.length - 1)),
            round(syBot - ((v - vMin) / span) * (syH - 4) - 2),
          ]);
          const smoothPts = catmullRomPoints(rawPts, 4);
          const tSparkDone = round(at + 0.1 + enterDur, 3);
          element(out, slots, tag, 'spark-line', 'path', null, {
            segments: smoothPts, closed: false, smooth: false,
            strokeColor: sCol, strokeWidth: num(viz.strokeWidth, 2.5), strokeCap: 'round',
          }, `${prefix}-spark-line`, {
            keyframes: [
              { time: 0, properties: { trimEnd: 0 } },
              { time: round(at + 0.1), properties: { trimEnd: 0 } },
              { time: tSparkDone, properties: { trimEnd: 1 }, easing: 'easeOutCubic' },
            ],
            loop: false, timeOffset: 0,
          });
          const lastPt = rawPts[rawPts.length - 1]!;
          element(out, slots, tag, 'spark-dot', 'circle', { x: lastPt[0]!, y: lastPt[1]! }, {
            radius: 4, fillColor: sCol, strokeColor: valueColor, strokeWidth: 1.5, opacity: 0,
          }, `${prefix}-spark-dot`, {
            keyframes: [
              { time: round(at + enterDur * 0.78), properties: { opacity: 0, scale: 0.7 } },
              { time: tSparkDone, properties: { opacity: 1, scale: 1 }, easing: 'easeOutBack' },
              { time: round((tSparkDone + sustainEnd) * 0.5, 3), properties: { opacity: 1, scale: 1.24 }, easing: 'easeInOutSine' },
              { time: sustainEnd, properties: { opacity: 1, scale: 1 }, easing: 'easeInOutSine' },
            ],
            loop: false, timeOffset: 0,
          });
        } else if (viz && viz.type === 'progress') {
          let pct: number;
          if (viz.percent !== undefined || viz.value !== undefined) {
            const rawPct = num(viz.percent ?? viz.value, hasNum ? Number(p.value) : 75);
            pct = Math.max(0, Math.min(100, rawPct > 0 && rawPct <= 1 ? rawPct * 100 : rawPct));
          } else if (num(viz.total, 0) > 0) {
            pct = Math.max(0, Math.min(100, (num(viz.active, 0) / num(viz.total, 1)) * 100));
          } else {
            pct = hasNum ? Math.max(0, Math.min(100, Number(p.value))) : 75;
          }
          const px0 = tl.x + padX;
          const pw = Math.max(40, w - padX * 2);
          const py = tl.y + h - padY - 6;
          const pCol = String(viz.color ?? accent);
          const pSw = num(viz.strokeWidth, 8);
          element(out, slots, tag, 'prog-track', 'line', null, {
            from: [round(px0), round(py)], to: [round(px0 + pw), round(py)],
            strokeColor: String(viz.trackColor ?? (useLightCard ? 'rgba(24,24,27,0.12)' : 'rgba(255,255,255,0.14)')), strokeWidth: pSw, strokeCap: 'round', opacity: 0,
          }, `${prefix}-prog-track`, {
            keyframes: [{ time: round(at), properties: { opacity: 0 } }, { time: round(at + 0.3), properties: { opacity: 1 }, easing: 'easeOutCubic' }],
            loop: false, timeOffset: 0,
          });
          const tProgDone = round(at + 0.12 + enterDur, 3);
          element(out, slots, tag, 'prog-fill', 'line', null, {
            from: [round(px0), round(py)], to: [round(px0 + Math.max(4, (pw * pct) / 100)), round(py)],
            strokeColor: pCol, strokeWidth: pSw, strokeCap: 'round',
          }, `${prefix}-prog-fill`, {
            keyframes: [
              { time: 0, properties: { trimEnd: 0 } },
              { time: round(at + 0.12), properties: { trimEnd: 0 } },
              { time: tProgDone, properties: { trimEnd: 1 }, easing: 'easeOutCubic' },
              { time: round((tProgDone + sustainEnd) * 0.5, 3), properties: { trimEnd: 0.97, opacity: 0.92 }, easing: 'easeInOutSine' },
              { time: sustainEnd, properties: { trimEnd: 1, opacity: 1 }, easing: 'easeInOutSine' },
            ],
            loop: false, timeOffset: 0,
          });
          if (typeof viz.label === 'string' && viz.label) {
            element(out, slots, tag, 'prog-lbl', 'text', { x: px0, y: py - 18 }, {
              content: viz.label, fontSize: 12, color: labelColor, anchor: 'top-left', justification: 'left', opacity: 0, ...fontOpt,
            }, `${prefix}-prog-lbl`, {
              keyframes: [{ time: round(at + 0.2), properties: { opacity: 0 } }, { time: round(at + 0.55), properties: { opacity: 1 } }],
              loop: false, timeOffset: 0,
            });
          }
        } else if (viz && (viz.type === 'micro_bars' || viz.type === 'microBars')) {
          const mwHMax = Math.min(34, Math.max(18, Math.round(h * 0.22)));
          const mwBarW = 5;
          const mwGap = 4;
          const rawVals = Array.isArray(viz.values) && viz.values.length
            ? (viz.values as unknown[]).map((v) => Math.max(0.08, num(v, 0.5)))
            : [0.42, 0.68, 0.54, 0.88, 0.72, 1.0];
          const maxRaw = Math.max(1e-6, ...rawVals);
          const mwHeights = rawVals.map((v) => (maxRaw > 1 ? v / maxRaw : v));
          const mwTotalW = mwHeights.length * mwBarW + (mwHeights.length - 1) * mwGap;
          const mwX0 = tl.x + w - padX - mwTotalW;
          const mwYBot = tl.y + h - padY - 2;
          mwHeights.forEach((f, bi) => {
            const bh = Math.max(6, Math.round(mwHMax * f));
            const bx = round(mwX0 + bi * (mwBarW + mwGap) + mwBarW * 0.5);
            const by = round(mwYBot - bh * 0.5);
            const bStart = round(at + 0.14 + bi * 0.04, 3);
            element(out, slots, tag, `mw-${bi}`, 'rectangle', { x: bx, y: by }, {
              width: mwBarW, height: bh, cornerRadius: 2.5,
              fillColor: String(viz.color ?? accent), strokeWidth: 0, opacity: 0,
            }, `${prefix}-mw-${bi}`, {
              keyframes: [
                { time: 0, properties: { opacity: 0, scaleY: 0.2 } },
                { time: bStart, properties: { opacity: 0, scaleY: 0.2 } },
                { time: round(bStart + 0.28, 3), properties: { opacity: 0.82, scaleY: 1.0 }, easing: 'easeOutCubic' },
                { time: round((bStart + 0.28 + sustainEnd) * 0.5, 3), properties: { opacity: 0.92, scaleY: bi % 2 === 0 ? 1.12 : 0.84 }, easing: 'easeInOutSine' },
                { time: sustainEnd, properties: { opacity: 0.78, scaleY: 1.0 }, easing: 'easeInOutSine' },
              ],
              loop: false, timeOffset: 0,
            });
          });
        }
        return;
      }
      case 'chart': {
        const tl = point(op.position, { x: 60, y: 340 });
        const w = Math.max(280, num(op.width, tl.x <= 120 ? 1160 : 760));
        const h = Math.max(180, num(op.height, 320));
        const p = (op.params && typeof op.params === 'object' ? op.params : props) as Record<string, unknown>;
        const prefix = String(op.name ?? p.name ?? `chart${index}`);
        const rawReg = String(op.register ?? p.register ?? p.theme ?? '');
        const useLightChart =
          rawReg === 'editorial_light' || rawReg === 'light_ivory' || rawReg === 'minimal' ||
          (hasSetBackground && !isDarkCanvas && !inferredCardBg && !p.bg && !p.backgroundColor && rawReg !== 'editorial_dark' && rawReg !== 'dark_slate');
        const bg = String(p.bg ?? p.backgroundColor ?? inferredCardBg ?? (useLightChart ? '#faf7f2' : '#0f172a'));
        const border = String(p.border ?? p.borderColor ?? inferredCardBorder ?? (useLightChart ? '#d6d3d1' : 'rgba(255,255,255,0.12)'));
        const gridColor = String(p.gridColor ?? (useLightChart ? 'rgba(24,24,27,0.10)' : 'rgba(255,255,255,0.08)'));
        const textColor = String(p.textColor ?? (useLightChart ? '#52525b' : '#94a3b8'));
        const titleColor = String(p.titleColor ?? (useLightChart ? '#18181b' : '#f8fafc'));
        const radius = num(p.radius ?? p.cornerRadius, 14);
        const at = num(p.at, 0.25);
        const totalDur = Math.max(0.3, num(op.duration ?? p.duration, 1.7));
        const enterDur = Math.min(1.4, totalDur);
        const sustainEnd = Math.max(round(at + enterDur + 1.2, 3), 3.85);
        const seriesList = Array.isArray(p.series) ? (p.series as Array<Record<string, unknown>>) : [];
        if (seriesList.length > MACRO_MAX_SERIES) throw new BatchMacroError(`${tag}: ${seriesList.length} series; a chart takes up to ${MACRO_MAX_SERIES}.`);
        seriesList.forEach((s, si) => {
          if (!s || typeof s !== 'object' || Array.isArray(s)) throw new BatchMacroError(`${tag}: series[${si}] is ${s === null ? 'null' : typeof s}; each series is an object such as { name, values: [..], color }.`);
          const sv = Array.isArray(s.values) ? s.values : (Array.isArray(s.data) ? s.data : null);
          if (sv && sv.length > MACRO_MAX_POINTS) throw new BatchMacroError(`${tag}: series[${si}].values has ${sv.length} points; a chart takes up to ${MACRO_MAX_POINTS} per series.`);
        });
        if (Array.isArray(p.xLabels) && p.xLabels.length > MACRO_MAX_LABELS) throw new BatchMacroError(`${tag}: ${p.xLabels.length} xLabels; a chart takes up to ${MACRO_MAX_LABELS}.`);

        const chartEnterKfs = [
          { time: 0, properties: { opacity: 0 } },
          ...(at > 0.01 ? [{ time: round(at, 3), properties: { opacity: 0 } }] : []),
          { time: round(at + 0.3, 3), properties: { opacity: 1 }, easing: 'easeOutCubic' },
        ];
        element(out, slots, tag, 'card', 'rectangle', tl, {
          width: w, height: h, cornerRadius: radius, anchor: 'top-left',
          fillColor: depthCardFill(bg), strokeColor: border, strokeWidth: 1,
          ...(p.flat === true ? {} : ELEVATION_SHADOW), opacity: 0,
        }, `${prefix}-card`, {
          keyframes: chartEnterKfs,
          loop: false, timeOffset: 0,
        });
        const firstSeriesColor = String(seriesList[0]?.color ?? (useLightChart ? '#115e59' : 'rgba(255,255,255,0.22)'));
        element(out, slots, tag, 'spec', 'rectangle', { x: tl.x + radius, y: tl.y + 1 }, {
          width: Math.max(20, w - radius * 2), height: useLightChart ? 2 : 1, anchor: 'top-left',
          fillColor: String(p.specularColor ?? (useLightChart ? firstSeriesColor : 'rgba(255,255,255,0.20)')), opacity: 0,
        }, `${prefix}-spec`, {
          keyframes: [
            { time: 0, properties: { opacity: 0 } },
            ...(at > 0.01 ? [{ time: round(at, 3), properties: { opacity: 0 } }] : []),
            { time: round(at + 0.3, 3), properties: { opacity: useLightChart ? 0.85 : 1 }, easing: 'easeOutCubic' },
          ],
          loop: false, timeOffset: 0,
        });

        const fontOpt = typeof p.fontFamily === 'string' && p.fontFamily ? { fontFamily: p.fontFamily } : {};
        const padL = num(p.padLeft, 64), padR = num(p.padRight, 28);
        const padT = num(p.padTop, 58), padB = num(p.padBottom, 48);
        const px = tl.x + padL, py = tl.y + padT, pw = Math.max(80, w - padL - padR), ph = Math.max(60, h - padT - padB);

        if (typeof p.title === 'string' && p.title) {
          element(out, slots, tag, 'title', 'text', { x: tl.x + 22, y: tl.y + 18 }, {
            content: p.title, fontSize: num(p.titleFontSize, 18), fontWeight: '800', color: titleColor,
            anchor: 'top-left', justification: 'left', opacity: 0, ...fontOpt,
          }, `${prefix}-title`, {
            keyframes: [{ time: round(at), properties: { opacity: 0 } }, { time: round(at + 0.3), properties: { opacity: 1 }, easing: 'easeOutCubic' }],
            loop: false, timeOffset: 0,
          });
        }

        const allVals = seriesList.flatMap((s) => {
          const sv = Array.isArray(s.values) ? s.values : (Array.isArray(s.data) ? s.data : null);
          return sv ? (sv as unknown[]).map((v) => num(v, 0)) : [];
        });
        const rawMin = allVals.length ? Math.min(...allVals) : 0;
        const rawMax = allVals.length ? Math.max(...allVals) : 100;
        const yMin = num(p.yMin, rawMin > 0 ? Math.floor(rawMin * 0.85) : rawMin);
        const yMax = num(p.yMax, rawMax === yMin ? yMin + 10 : Math.ceil(rawMax * 1.1));
        const spanY = Math.max(1e-6, yMax - yMin);
        const gridN = Math.max(2, Math.min(8, Math.trunc(num(p.gridLines, 4))));
        const yDecimals = Math.max(0, Math.trunc(num(p.yDecimals, spanY < 10 ? 1 : 0)));

        for (let gi = 0; gi < gridN; gi++) {
          const frac = gi / (gridN - 1);
          const gy = round(py + ph * (1 - frac));
          const yVal = yMin + spanY * frac;
          element(out, slots, tag, `grid-${gi}`, 'line', null, {
            from: [round(px), gy], to: [round(px + pw), gy], strokeColor: gridColor, strokeWidth: 1, opacity: 0,
          }, `${prefix}-grid-${gi}`, {
            keyframes: [{ time: round(at), properties: { opacity: 0 } }, { time: round(at + 0.25), properties: { opacity: 1 } }],
            loop: false, timeOffset: 0,
          });
          element(out, slots, tag, `ylabel-${gi}`, 'text', { x: round(px - 10), y: round(gy - 7) }, {
            content: `${yVal.toFixed(yDecimals)}${typeof p.yUnit === 'string' ? p.yUnit : ''}`,
            fontSize: num(p.yLabelFontSize, 13), color: textColor, anchor: 'top-right', justification: 'right', tabularFigures: true, opacity: 0, ...fontOpt,
          }, `${prefix}-ylabel-${gi}`, {
            keyframes: [{ time: round(at), properties: { opacity: 0 } }, { time: round(at + 0.25), properties: { opacity: 1 } }],
            loop: false, timeOffset: 0,
          });
        }

        if (Array.isArray(p.xLabels) && p.xLabels.length) {
          const xl = p.xLabels as unknown[];
          xl.forEach((lbl, xi) => {
            const lx = xl.length === 1 ? px + pw * 0.5 : px + (pw * xi) / (xl.length - 1);
            element(out, slots, tag, `xlabel-${xi}`, 'text', { x: round(lx), y: round(py + ph + 16) }, {
              content: String(lbl), fontSize: num(p.xLabelFontSize, 14), color: textColor, justification: 'center', opacity: 0, ...fontOpt,
            }, `${prefix}-xlabel-${xi}`, {
              keyframes: [{ time: round(at), properties: { opacity: 0 } }, { time: round(at + 0.25), properties: { opacity: 1 } }],
              loop: false, timeOffset: 0,
            });
          });
        }

        // Top-right series legend + curve/area emission
        let legX = tl.x + w - 24;
        seriesList.forEach((s, si) => {
          const sv = Array.isArray(s.values) ? s.values : (Array.isArray(s.data) ? s.data : null);
          const vals = sv ? (sv as unknown[]).map((v) => num(v, 0)) : [];
          if (vals.length < 2) return;
          const sCol = String(s.color ?? (useLightChart ? '#115e59' : '#22d3ee'));
          const sLabelCol = useLightChart ? ensureWcagAAContrast(sCol, bg, 4.5) : sCol;
          const sAt = num(s.at, at + 0.15 + si * 0.15);
          const sDur = Math.min(1.4, Math.max(0.2, num(s.duration, enterDur)));
          const pts = vals.map((v, vi) => [
            round(px + (pw * vi) / (vals.length - 1)),
            round(py + ph * (1 - Math.max(0, Math.min(1, (v - yMin) / spanY)))),
          ]);
          const smoothCurve = s.smooth !== false ? catmullRomPoints(pts) : pts;
          const shouldFill = s.fill !== undefined ? Boolean(s.fill) : (si === 0 && !s.dashed);
          if (shouldFill) {
            const fillA = Math.max(0.05, Math.min(0.6, num(s.fillOpacity, 0.26)));
            const gradFill = /^#[0-9a-f]{6}$/i.test(sCol)
              ? `linear(180deg, rgba(${parseInt(sCol.slice(1, 3), 16)},${parseInt(sCol.slice(3, 5), 16)},${parseInt(sCol.slice(5, 7), 16)},${fillA}), rgba(${parseInt(sCol.slice(1, 3), 16)},${parseInt(sCol.slice(3, 5), 16)},${parseInt(sCol.slice(5, 7), 16)},0))`
              : sCol;
            const areaSegs = [...smoothCurve, [round(px + pw), round(py + ph)], [round(px), round(py + ph)]];
            const tArea0 = round(sAt + sDur * 0.28, 3);
            const tArea1 = round(sAt + sDur, 3);
            const areaKfs = [
              { time: 0, properties: { opacity: 0 } },
              { time: tArea0, properties: { opacity: 0 } },
              { time: tArea1, properties: { opacity: 0.96 }, easing: 'easeOutCubic' },
              ...(tArea1 + 0.5 < 3.8 ? [
                { time: round((tArea1 + 3.8) * 0.5, 3), properties: { opacity: 0.84 }, easing: 'easeInOutSine' },
                { time: 3.8, properties: { opacity: 0.98 }, easing: 'easeInOutSine' },
              ] : []),
            ];
            element(out, slots, tag, `area-${si}`, 'path', null, {
              segments: areaSegs, closed: true, smooth: false, fillColor: gradFill, strokeWidth: 0, opacity: 0,
            }, `${prefix}-area-${si}`, {
              keyframes: areaKfs,
              loop: false, timeOffset: 0,
            });
          }
          element(out, slots, tag, `line-${si}`, 'path', null, {
            segments: smoothCurve, closed: false, smooth: false,
            strokeColor: sCol, strokeWidth: num(s.strokeWidth, s.dashed ? 2 : 3.2), strokeCap: 'round',
            ...(s.dashed ? { dashArray: Array.isArray(s.dashed) ? s.dashed : [6, 6] } : {}),
          }, `${prefix}-line-${si}`, {
            keyframes: [{ time: 0, properties: { trimEnd: 0 } }, { time: round(sAt), properties: { trimEnd: 0 } }, { time: round(sAt + sDur), properties: { trimEnd: 1 }, easing: 'easeOutCubic' }],
            loop: false, timeOffset: 0,
          });
          // Live animated tracer head, glow halo, and vertical dashed scanline (sustained through 3.8s)
          if (si === 0 && p.tracer !== false && smoothCurve.length >= 2) {
            const p0 = smoothCurve[0]!;
            const traceKfs: Array<{ time: number; properties: Record<string, unknown>; easing?: string }> = [
              { time: 0, properties: { x: p0[0]!, y: p0[1]!, opacity: 0 } },
            ];
            if (round(sAt, 3) > 0.01) {
              traceKfs.push({ time: round(sAt, 3), properties: { x: p0[0]!, y: p0[1]!, opacity: 0 } });
            }
            const tSamples = 10;
            for (let ti = 0; ti <= tSamples; ti++) {
              const frac = ti / tSamples;
              const u = 1 - Math.pow(1 - frac, 3); // match easeOutCubic progression of trimEnd
              const idx = Math.min(smoothCurve.length - 1, Math.round(u * (smoothCurve.length - 1)));
              const pt = smoothCurve[idx]!;
              const tt = round(sAt + Math.max(0.02, frac * sDur), 3);
              if (tt > traceKfs[traceKfs.length - 1]!.time + 0.004) {
                traceKfs.push({ time: tt, properties: { x: pt[0]!, y: pt[1]!, opacity: 1 }, easing: 'linear' });
              }
            }
            const tDone = traceKfs[traceKfs.length - 1]!.time;
            const tailPt = smoothCurve[smoothCurve.length - 1]!;
            if (p.scrubBack === true && tDone + 0.3 < sustainEnd) {
              // Opt-in scrub-back only when explicitly requested
              const maxVal0 = Math.max(...vals);
              const peakCurveIdx = Math.min(smoothCurve.length - 1, Math.max(Math.floor(smoothCurve.length * 0.45), Math.round((vals.indexOf(maxVal0) / Math.max(1, vals.length - 1)) * (smoothCurve.length - 1))));
              const tailIdx = smoothCurve.length - 1;
              const scanSteps = 6;
              const scanSpan = sustainEnd - tDone;
              for (let si2 = 1; si2 <= scanSteps; si2++) {
                const f2 = si2 / scanSteps;
                const curvePos = f2 <= 0.5
                  ? tailIdx + (peakCurveIdx - tailIdx) * (f2 * 2)
                  : peakCurveIdx + (tailIdx - peakCurveIdx) * ((f2 - 0.5) * 2);
                const cIdx = Math.max(0, Math.min(tailIdx, Math.round(curvePos)));
                const sPt = smoothCurve[cIdx]!;
                const tt = round(tDone + f2 * scanSpan, 3);
                if (tt > traceKfs[traceKfs.length - 1]!.time + 0.004) {
                  traceKfs.push({ time: tt, properties: { x: sPt[0]!, y: sPt[1]!, opacity: 1 }, easing: 'linear' });
                }
              }
            } else if (tDone + 0.25 < sustainEnd) {
              // Default scrubBack: false -> stay locked at terminal point with gentle Phase-2 living pulse
              traceKfs.push(
                { time: round((tDone + sustainEnd) * 0.5, 3), properties: { x: tailPt[0]!, y: tailPt[1]!, opacity: 1, scale: 1.18 }, easing: 'easeInOutSine' },
                { time: sustainEnd, properties: { x: tailPt[0]!, y: tailPt[1]!, opacity: 0.94, scale: 1.0 }, easing: 'easeInOutSine' },
              );
            }
            element(out, slots, tag, `scan-${si}`, 'line', null, {
              from: [0, round(-ph * 0.45)], to: [0, round(ph * 0.45)],
              strokeColor: sCol, strokeWidth: 1.2, dashArray: [4, 4], opacity: 0,
            }, `${prefix}-scan-${si}`, {
              keyframes: traceKfs.map((k, ki) => ({
                time: k.time,
                properties: {
                  x: k.properties.x,
                  y: round(py + ph * 0.5),
                  opacity: ki <= 1 ? 0 : 0.36,
                },
                ...(k.easing ? { easing: k.easing } : {}),
              })),
              loop: false, timeOffset: 0,
            });
            element(out, slots, tag, `thalo-${si}`, 'circle', { x: p0[0]!, y: p0[1]! }, {
              radius: 12, fillColor: matchedAlphaRadial(sCol, 0.14), strokeWidth: 0, opacity: 0,
            }, `${prefix}-thalo-${si}`, {
              keyframes: traceKfs.map((k, ki) => ({
                time: k.time,
                properties: { x: k.properties.x, y: k.properties.y, opacity: Math.min(0.14, Number(k.properties.opacity) * (ki % 2 === 0 ? 0.12 : 0.14)) },
                ...(k.easing ? { easing: k.easing } : {}),
              })),
              loop: false, timeOffset: 0,
            });
            element(out, slots, tag, `trace-${si}`, 'circle', { x: p0[0]!, y: p0[1]! }, {
              radius: 4.8, fillColor: '#ffffff', strokeColor: sCol, strokeWidth: 2.5, opacity: 0,
            }, `${prefix}-trace-${si}`, { keyframes: traceKfs, loop: false, timeOffset: 0 });
          }
          if (typeof s.name === 'string' && s.name) {
            const lw = s.name.length * 7.6 + 20;
            legX -= lw;
            element(out, slots, tag, `leg-txt-${si}`, 'text', { x: round(legX + 14), y: tl.y + 20 }, {
              content: s.name, fontSize: 13, color: sLabelCol, anchor: 'top-left', justification: 'left', opacity: 0, ...fontOpt,
            }, `${prefix}-leg-${si}`, {
              keyframes: [{ time: round(at), properties: { opacity: 0 } }, { time: round(at + 0.3), properties: { opacity: 1 } }],
              loop: false, timeOffset: 0,
            });
            legX -= 10;
          }
          const badgeSpec = s.peakBadge ?? s.endpointBadge;
          if (badgeSpec) {
            const maxVal = Math.max(...vals);
            const minVal = Math.min(...vals);
            const endVal = vals[vals.length - 1]!;
            const badgeNum = Number.parseFloat(String(badgeSpec).replace(/,/g, ''));
            const looksLikePeak = Boolean(s.peakBadge) || (Number.isFinite(badgeNum) && maxVal > minVal && Math.abs(badgeNum - maxVal) <= Math.max(0.5, maxVal * 0.025) && endVal < maxVal * 0.65);
            const targetIdx = looksLikePeak ? vals.indexOf(maxVal) : pts.length - 1;
            const anchorPt = pts[targetIdx]!;
            const tPop = looksLikePeak ? round(sAt + sDur * Math.max(0.25, targetIdx / Math.max(1, vals.length - 1))) : round(sAt + sDur);
            element(out, slots, tag, `end-halo-${si}`, 'circle', { x: anchorPt[0], y: anchorPt[1] }, {
              radius: 13, fillColor: matchedAlphaRadial(sCol, 0.14), strokeWidth: 0, opacity: 0,
            }, `${prefix}-halo-${si}`, {
              keyframes: [
                { time: 0, properties: { opacity: 0, scale: 0.92 } },
                { time: tPop, properties: { opacity: 0, scale: 0.92 } },
                { time: round(tPop + 0.25, 3), properties: { opacity: 0.14, scale: 1.04 }, easing: 'easeOutCubic' },
                { time: round((tPop + 0.25 + sustainEnd) * 0.5, 3), properties: { opacity: 0.14, scale: 1.16 }, easing: 'easeInOutSine' },
                { time: sustainEnd, properties: { opacity: 0.10, scale: 1.0 }, easing: 'easeInOutSine' },
              ],
              loop: false, timeOffset: 0,
            });
            element(out, slots, tag, `end-dot-${si}`, 'circle', { x: anchorPt[0], y: anchorPt[1] }, {
              radius: 5, fillColor: sCol, strokeColor: titleColor, strokeWidth: 2, opacity: 0,
            }, `${prefix}-dot-${si}`, {
              keyframes: [
                { time: round(Math.max(0.05, tPop - 0.15)), properties: { opacity: 0 } },
                { time: tPop, properties: { opacity: 1 }, easing: 'easeOutBack' },
                { time: sustainEnd, properties: { opacity: 1 } },
              ],
              loop: false, timeOffset: 0,
            });
            // endpointBadge/peakBadge: true labels the anchored value as the y axis does; a string or number is shown as given.
            const anchorVal = vals.length ? vals[targetIdx]! : 0;
            const bTxt = badgeSpec === true
              ? `${anchorVal.toFixed(yDecimals)}${typeof p.yUnit === 'string' ? p.yUnit : ''}`
              : String(badgeSpec);
            const bw = Math.max(60, bTxt.length * 8.2 + 16);
            const pillY = Math.max(round(py + 4), Math.min(round(py + ph - 28), round(anchorPt[1] - 30)));
            const pillX = Math.max(round(px + 4), Math.min(round(px + pw - bw - 4), looksLikePeak ? round(anchorPt[0] - bw / 2) : round(anchorPt[0] - bw - 8)));
            element(out, slots, tag, `end-pill-${si}`, 'rectangle', { x: pillX, y: pillY }, {
              width: round(bw), height: 24, cornerRadius: 6, anchor: 'top-left',
              fillColor: bg, strokeColor: sCol, strokeWidth: 1.5, opacity: 0,
            }, `${prefix}-pill-${si}`, {
              keyframes: [{ time: round(Math.max(0.05, tPop - 0.1)), properties: { opacity: 0 } }, { time: round(tPop + 0.15), properties: { opacity: 1 }, easing: 'easeOutBack' }],
              loop: false, timeOffset: 0,
            });
            element(out, slots, tag, `end-lbl-${si}`, 'text', { x: round(pillX + bw / 2), y: pillY + 12 }, {
              content: bTxt, fontSize: 13, fontWeight: 'bold', color: sLabelCol, justification: 'center', opacity: 0, ...fontOpt,
            }, `${prefix}-end-${si}`, {
              keyframes: [{ time: round(Math.max(0.05, tPop - 0.1)), properties: { opacity: 0 } }, { time: round(tPop + 0.15), properties: { opacity: 1 }, easing: 'easeOutBack' }],
              loop: false, timeOffset: 0,
            });
          }
        });
        return;
      }
      case 'wordmark': {
        const center = point(op.position, { x: 640, y: 360 });
        const p = (op.params && typeof op.params === 'object' ? op.params : props) as Record<string, unknown>;
        const rawText = String(p.text ?? 'BRAND');
        if (rawText.length > MACRO_MAX_TEXT) throw new BatchMacroError(`${tag}: text is ${rawText.length} characters; a wordmark takes up to ${MACRO_MAX_TEXT} (use a text item for longer copy).`);
        if (Array.isArray(p.beats) && p.beats.length > MACRO_MAX_BEATS) throw new BatchMacroError(`${tag}: ${p.beats.length} beats; a wordmark takes up to ${MACRO_MAX_BEATS}.`);
        const prefix = String(op.name ?? p.name ?? `wm${index}`);
        const fontSize = Math.max(24, num(p.fontSize, 96));
        const fontFamily = typeof p.fontFamily === 'string' && p.fontFamily ? p.fontFamily : 'Jost';
        const color = String(p.color ?? '#f8fafc');
        const accentColor = String(p.accentColor ?? p.emblemColor ?? '#d97706');
        const emblemColor = String(p.emblemColor ?? color);
        const tracking = num(p.tracking, fontSize * 0.24);
        const layout = String(p.layout ?? 'center');
        // Beside dashboard cards a wordmark becomes a compact header in the top band, unless the caller placed it
        // below that band: a position is honoured, so the title never lands on a card the caller laid out.
        if (hasDashboard && (op.position === undefined || center.y <= 160)) {
          const hx = 60;
          const hy = op.position !== undefined && center.y <= 70 ? Math.min(48, Math.max(24, center.y)) : 32;
          const hasEye = typeof p.eyebrow === 'string' && Boolean(p.eyebrow);
          if (hasEye) {
            element(out, slots, tag, 'eyebrow', 'text', { x: hx, y: hy }, {
              content: String(p.eyebrow), fontSize: 12, letterSpacing: 3, fontFamily, color: accentColor,
              anchor: 'top-left', justification: 'left', opacity: 0,
            }, `${prefix}-eyebrow`, {
              keyframes: [{ time: 0.05, properties: { opacity: 0 } }, { time: 0.35, properties: { opacity: 1 }, easing: 'easeOutCubic' }],
              loop: false, timeOffset: 0,
            });
          }
          const titleY = hasEye ? round(hy + 18) : hy;
          const titleSize = Math.min(fontSize, 32);
          element(out, slots, tag, 'dash-title', 'text', { x: hx, y: titleY }, {
            content: rawText.replace(/\s+/g, ' ').trim(), fontSize: titleSize, fontFamily, fontWeight: p.fontWeight ?? 'bold',
            color, anchor: 'top-left', justification: 'left', opacity: 0,
          }, `${prefix}-title`, {
            keyframes: [{ time: 0.08, properties: { opacity: 0 } }, { time: 0.4, properties: { opacity: 1 }, easing: 'easeOutCubic' }],
            loop: false, timeOffset: 0,
          });
          if (typeof p.tagline === 'string' && p.tagline) {
            element(out, slots, tag, 'tagline', 'text', { x: hx, y: round(titleY + titleSize + 8) }, {
              content: p.tagline, fontSize: 13, fontFamily, color: String(p.taglineColor ?? color),
              anchor: 'top-left', justification: 'left', opacity: 0,
            }, `${prefix}-tagline`, {
              keyframes: [{ time: 0.14, properties: { opacity: 0 } }, { time: 0.45, properties: { opacity: 0.78 }, easing: 'easeOutCubic' }],
              loop: false, timeOffset: 0,
            });
          }
          return;
        }
        const beats = Array.isArray(p.beats) ? (p.beats as Array<Record<string, unknown>>) : [];
        let tCur = num(p.beatsStart, 0);
        const beatPadW = Math.max(1280, num(op.width ?? p.width, 1280));
        const beatPadH = Math.max(720, num(op.height ?? p.height, 720));
        const beatCenter = layout === 'editorial' ? { x: round(beatPadW * 0.5), y: round(beatPadH * 0.5) } : center;
        if (!hasLandscape) beats.forEach((b, bi) => {
          if (!b || typeof b !== 'object') return;
          const durB = Math.max(0.25, num(b.duration, 0.55));
          const tEnd = round(tCur + durB, 3);
          const winKfs = (startOpacity = 1, extraStart: Record<string, unknown> = {}, extraMid: Record<string, unknown> = {}, holdBeat0 = false) => {
            const kfs: Array<Record<string, unknown>> = [];
            if (bi > 0 || tCur > 0) {
              kfs.push({ time: round(Math.max(0, tCur - 0.002), 3), properties: { opacity: 0, ...extraStart } });
              kfs.push({ time: round(tCur, 3), properties: { opacity: startOpacity, ...extraStart } });
            } else if (holdBeat0) {
              kfs.push({ time: 0, properties: { opacity: startOpacity, ...extraStart } });
            } else {
              kfs.push({ time: 0, properties: { opacity: 0, ...extraStart } });
              kfs.push({ time: round(Math.min(0.18, durB * 0.35), 3), properties: { opacity: startOpacity, ...extraMid }, easing: 'easeOutCubic' });
            }
            if ((bi > 0 || tCur > 0 || holdBeat0) && Object.keys(extraMid).length > 0) {
              kfs.push({ time: round(tCur + Math.min(0.22, durB * 0.45), 3), properties: { opacity: startOpacity, ...extraMid }, easing: 'easeOutCubic' });
            }
            kfs.push({ time: round(Math.max(tCur + 0.05, tEnd - 0.002), 3), properties: { opacity: startOpacity, ...extraMid } });
            kfs.push({ time: tEnd, properties: { opacity: 0, ...extraMid } });
            return kfs;
          };
          if (typeof b.bg === 'string' && b.bg) {
            element(out, slots, tag, `beat-bg-${bi}`, 'rectangle', { x: round(beatPadW * 0.5), y: round(beatPadH * 0.5) }, {
              width: beatPadW, height: beatPadH, fillColor: b.bg, strokeWidth: 0,
              opacity: bi === 0 && tCur <= 0 ? 1 : 0,
            }, `${prefix}-b${bi}-bg`, {
              keyframes: winKfs(1, {}, {}, bi === 0 && tCur <= 0),
              loop: false, timeOffset: 0,
            });
          }
          const beatText = String(b.text ?? '');
          const beatFontSize = Math.max(24, num(b.fontSize, Math.round(fontSize * 1.15)));
          if (beatText) {
            element(out, slots, tag, `beat-txt-${bi}`, 'text', { x: beatCenter.x, y: beatCenter.y }, {
              content: beatText, fontSize: beatFontSize, fontFamily, fontWeight: 'bold',
              color: String(b.color ?? color), justification: 'center',
              opacity: 0, scale: 0.9,
            }, `${prefix}-b${bi}-txt`, {
              keyframes: winKfs(1, { scale: 0.9, y: round(beatCenter.y + 16) }, { scale: 1, y: beatCenter.y }),
              loop: false, timeOffset: 0,
            });
          }
          if (typeof b.subtext === 'string' && b.subtext) {
            element(out, slots, tag, `beat-sub-${bi}`, 'text', { x: beatCenter.x, y: round(beatCenter.y + beatFontSize * 0.65) }, {
              content: b.subtext, fontSize: Math.max(12, Math.round(beatFontSize * 0.16)),
              letterSpacing: num(b.subtextSpacing, 5), fontFamily,
              color: String(b.accentColor ?? accentColor), justification: 'center',
              opacity: 0,
            }, `${prefix}-b${bi}-sub`, {
              keyframes: winKfs(0.92),
              loop: false, timeOffset: 0,
            });
          }
          tCur = tEnd;
        });
        const at = p.at !== undefined ? num(p.at, 0.2) : (beats.length > 0 ? round(tCur + 0.05) : 0.2);
        const dur = Math.max(0.4, num(op.duration ?? p.duration, 2.2));

        if (layout === 'editorial') {
          const rawEd = op.position !== undefined ? point(op.position, { x: 104, y: 240 }) : { x: 104, y: 240 };
          const ex = rawEd.x > 380 ? 104 : Math.max(64, rawEd.x);
          const eyBase = rawEd.x > 380 ? Math.max(170, Math.min(260, round(rawEd.y - fontSize * 1.1))) : Math.max(140, rawEd.y);
          const rx = Math.min(1020, ex + 820);
          const ry = round(eyBase + fontSize * 0.7);
          const ringBaseR = Math.max(70, num(p.ringRadius, 175));
          const isLightTheme = hexLuminance(color) < 0.45;
          const hairlineSoft = String(p.ruleSubtleColor ?? (isLightTheme ? 'rgba(18,20,26,0.18)' : 'rgba(255,255,255,0.16)'));
          const hairlineMed = String(p.ringColor ?? (isLightTheme ? 'rgba(18,20,26,0.34)' : 'rgba(255,255,255,0.28)'));

          // Top & bottom architectural framing rules + right optical seal (title-only; skipped over scenic landscapes)
          if (!hasLandscape) {
            element(out, slots, tag, 'ed-frame-top', 'line', null, {
              from: [ex, 84], to: [1280 - ex, 84],
              strokeColor: hairlineSoft, strokeWidth: 1,
            }, `${prefix}-ed-frame-top`, {
              keyframes: [{ time: 0, properties: { trimEnd: 0 } }, { time: 0.04, properties: { trimEnd: 0 } }, { time: 0.55, properties: { trimEnd: 1 }, easing: 'easeOutCubic' }],
              loop: false, timeOffset: 0,
            });
            element(out, slots, tag, 'ed-frame-bot', 'line', null, {
              from: [ex, 636], to: [1280 - ex, 636],
              strokeColor: hairlineSoft, strokeWidth: 1,
            }, `${prefix}-ed-frame-bot`, {
              keyframes: [{ time: 0, properties: { trimEnd: 0 } }, { time: 0.08, properties: { trimEnd: 0 } }, { time: 0.6, properties: { trimEnd: 1 }, easing: 'easeOutCubic' }],
              loop: false, timeOffset: 0,
            });

            // Right kinetic focal seal + concentric rings + continuously rotating outer arc + crosshair
            element(out, slots, tag, 'ed-seal', 'circle', { x: rx, y: ry }, {
              radius: round(ringBaseR * 0.56), fillColor: accentColor, strokeWidth: 0, opacity: 0, scale: 0.72,
            }, `${prefix}-ed-seal`, {
              keyframes: [
                { time: round(at + 0.04), properties: { opacity: 0, scale: 0.72 } },
                { time: round(at + 0.65), properties: { opacity: isLightTheme ? 0.88 : 0.24, scale: 1 }, easing: 'easeOutCubic' },
              ],
              loop: false, timeOffset: 0,
            });
            [1, 0.68, 0.36].forEach((frac, ri) => {
              const rr = round(ringBaseR * frac);
              element(out, slots, tag, `ed-ring-${ri}`, 'circle', { x: rx, y: ry }, {
                radius: rr, fillColor: null,
                strokeColor: ri === 1 ? accentColor : hairlineMed,
                strokeWidth: ri === 1 ? 1.5 : 1, opacity: 0,
              }, `${prefix}-ed-ring-${ri}`, {
                keyframes: [
                  { time: round(at + ri * 0.1), properties: { opacity: 0, scale: 0.84 } },
                  { time: round(at + 0.7 + ri * 0.1), properties: { opacity: ri === 1 ? 0.72 : (isLightTheme ? 0.55 : 0.32), scale: 1 }, easing: 'easeOutCubic' },
                ],
                loop: false, timeOffset: 0,
              });
            });
            const arcR = round(ringBaseR * 0.86);
            const arcPts: number[][] = [];
            for (let ai = 0; ai <= 18; ai++) {
              const th = -Math.PI * 0.45 + ((Math.PI * 0.61) * ai) / 18;
              arcPts.push([round(Math.cos(th) * arcR), round(Math.sin(th) * arcR)]);
            }
            element(out, slots, tag, 'ed-arc', 'path', { x: rx, y: ry }, {
              segments: arcPts, closed: false, smooth: true,
              strokeColor: accentColor, strokeWidth: 2.5, strokeCap: 'round', opacity: 0, rotation: 0,
            }, `${prefix}-ed-arc`, {
              keyframes: [
                { time: round(at + 0.1), properties: { opacity: 0, rotation: 0 } },
                { time: round(at + 0.5), properties: { opacity: 0.9, rotation: 24 }, easing: 'easeOutCubic' },
                { time: round(at + dur + 1.4), properties: { opacity: 0.9, rotation: 135 }, easing: 'linear' },
              ],
              loop: false, timeOffset: 0,
            });
            element(out, slots, tag, 'ed-cross-h', 'line', null, {
              from: [round(rx - ringBaseR * 1.15), ry], to: [round(rx + ringBaseR * 1.15), ry],
              strokeColor: hairlineSoft, strokeWidth: 1,
            }, `${prefix}-ed-cross-h`, {
              keyframes: [{ time: 0, properties: { trimEnd: 0 } }, { time: round(at + 0.15), properties: { trimEnd: 0 } }, { time: round(at + 0.75), properties: { trimEnd: 1 }, easing: 'easeOutCubic' }],
              loop: false, timeOffset: 0,
            });
            element(out, slots, tag, 'ed-cross-v', 'line', null, {
              from: [rx, round(ry - ringBaseR * 1.15)], to: [rx, round(ry + ringBaseR * 1.15)],
              strokeColor: hairlineSoft, strokeWidth: 1,
            }, `${prefix}-ed-cross-v`, {
              keyframes: [{ time: 0, properties: { trimEnd: 0 } }, { time: round(at + 0.2), properties: { trimEnd: 0 } }, { time: round(at + 0.8), properties: { trimEnd: 1 }, easing: 'easeOutCubic' }],
              loop: false, timeOffset: 0,
            });
          }

          if (typeof p.eyebrow === 'string' && p.eyebrow) {
            element(out, slots, tag, 'eyebrow', 'text', { x: ex, y: round(eyBase - Math.max(58, fontSize * 0.72)) }, {
              content: p.eyebrow, fontSize: Math.max(12, Math.round(fontSize * 0.16)),
              letterSpacing: num(p.eyebrowSpacing, 6), color: String(p.eyebrowColor ?? accentColor),
              fontFamily, anchor: 'top-left', justification: 'left', opacity: 0,
            }, `${prefix}-eyebrow`, {
              keyframes: [{ time: round(at), properties: { opacity: 0 } }, { time: round(at + 0.35), properties: { opacity: 1 }, easing: 'easeOutCubic' }],
              loop: false, timeOffset: 0,
            });
          }

          const lines = rawText.includes('\n')
            ? rawText.split(/\n+/).map((s) => s.trim()).filter(Boolean)
            : (rawText.trim().includes(' ') ? (() => { const parts = rawText.trim().split(/\s+/); const mid = Math.ceil(parts.length / 2); return [parts.slice(0, mid).join(' '), parts.slice(mid).join(' ')]; })() : [rawText.trim()]);
          const lineH = round(fontSize * 1.06);
          const edSpacing = num(p.lineTracking, Math.round(fontSize * 0.08));
          if (!hasLandscape) {
            element(out, slots, tag, 'ed-bar', 'line', null, {
              from: [ex - 22, round(eyBase + 6)], to: [ex - 22, round(eyBase + lines.length * lineH - 12)],
              strokeColor: accentColor, strokeWidth: 3, strokeCap: 'round',
            }, `${prefix}-ed-bar`, {
              keyframes: [{ time: 0, properties: { trimEnd: 0 } }, { time: round(at + 0.05), properties: { trimEnd: 0 } }, { time: round(at + 0.5), properties: { trimEnd: 1 }, easing: 'easeOutCubic' }],
              loop: false, timeOffset: 0,
            });
          }
          lines.forEach((lineTxt, li) => {
            const ly = round(eyBase + li * lineH);
            const tLine = round(at + 0.08 + li * 0.14);
            element(out, slots, tag, `ed-line-${li}`, 'text', { x: ex, y: ly }, {
              content: lineTxt, fontSize, fontFamily, fontWeight: p.fontWeight ?? 'bold',
              letterSpacing: edSpacing, color: li === 0 ? color : String(p.secondLineColor ?? accentColor),
              anchor: 'top-left', justification: 'left', opacity: 0,
            }, `${prefix}-ed-line-${li}`, {
              keyframes: [
                { time: tLine, properties: { opacity: 0, scale: 0.94 } },
                { time: round(tLine + 0.45), properties: { opacity: 1, scale: 1 }, easing: 'easeOutCubic' },
              ],
              loop: false, timeOffset: 0,
            });
          });

          const ruleY = round(eyBase + lines.length * lineH + 20);
          const ruleW = Math.min(540, Math.max(300, Math.round(fontSize * 4.8)));
          element(out, slots, tag, 'rule', 'line', null, {
            from: [ex, ruleY], to: [ex + ruleW, ruleY],
            strokeColor: String(p.ruleColor ?? accentColor), strokeWidth: 1.5,
          }, `${prefix}-rule`, {
            keyframes: [
              { time: 0, properties: { trimEnd: 0 } },
              { time: round(at + 0.25), properties: { trimEnd: 0 } },
              { time: round(at + 0.72), properties: { trimEnd: 1 }, easing: 'easeOutCubic' },
            ],
            loop: false, timeOffset: 0,
          });
          if (typeof p.tagline === 'string' && p.tagline) {
            element(out, slots, tag, 'tagline', 'text', { x: ex, y: round(ruleY + 18) }, {
              content: p.tagline, fontSize: Math.max(12, Math.round(fontSize * 0.16)),
              letterSpacing: num(p.taglineSpacing, 4.5), color: String(p.taglineColor ?? color),
              fontFamily, anchor: 'top-left', justification: 'left', opacity: 0,
            }, `${prefix}-tagline`, {
              keyframes: [{ time: round(at + 0.35), properties: { opacity: 0 } }, { time: round(at + 0.75), properties: { opacity: 0.9 }, easing: 'easeOutCubic' }],
              loop: false, timeOffset: 0,
            });
          }
          return;
        }

        const chars = [...rawText];
        let replaceIdx = typeof p.replaceIndex === 'number' ? Math.trunc(p.replaceIndex) : -1;
        if (replaceIdx < 0 && typeof p.replaceChar === 'string' && p.replaceChar.length > 0) {
          replaceIdx = chars.indexOf(p.replaceChar);
        }
        const emblem = typeof p.emblem === 'string' ? p.emblem : (replaceIdx >= 0 ? 'watch_dial' : 'none');
        const slotWidth = (ch: string, idx: number) =>
          ch === ' ' ? fontSize * 0.38 : idx === replaceIdx ? fontSize * 0.98 : (/[IJL1]/.test(ch) ? fontSize * 0.44 : /[MW]/.test(ch) ? fontSize * 0.88 : fontSize * 0.72);
        const widths = chars.map((ch, idx) => slotWidth(ch, idx));
        const totalW = widths.reduce((a, b) => a + b, 0) + Math.max(0, chars.length - 1) * tracking;
        let curX = center.x - totalW * 0.5;

        if (typeof p.eyebrow === 'string' && p.eyebrow) {
          element(out, slots, tag, 'eyebrow', 'text', { x: center.x, y: round(center.y - fontSize * 0.85) }, {
            content: p.eyebrow, fontSize: Math.max(12, Math.round(fontSize * 0.17)),
            letterSpacing: num(p.eyebrowSpacing, 6), color: String(p.eyebrowColor ?? accentColor),
            fontFamily, justification: 'center', opacity: 0,
          }, `${prefix}-eyebrow`, {
            keyframes: [{ time: round(at), properties: { opacity: 0 } }, { time: round(at + 0.35), properties: { opacity: 1 }, easing: 'easeOutCubic' }],
            loop: false, timeOffset: 0,
          });
        }

        chars.forEach((ch, ci) => {
          const sw = widths[ci]!;
          const cx = round(curX + sw * 0.5);
          curX += sw + tracking;
          if (ch === ' ') return;
          const tChar = round(at + ci * 0.05);
          if (ci === replaceIdx && emblem !== 'none') {
            const r = round(fontSize * 0.44);
            const cy = round(center.y - fontSize * 0.04);
            if (typeof p.faceColor === 'string' && p.faceColor) {
              element(out, slots, tag, 'emblem-face', 'circle', { x: cx, y: cy }, {
                radius: round(r * 0.92), fillColor: p.faceColor, strokeWidth: 0, opacity: 0,
              }, `${prefix}-face`, {
                keyframes: [{ time: tChar, properties: { opacity: 0 } }, { time: round(tChar + 0.35), properties: { opacity: 1 }, easing: 'easeOutCubic' }],
                loop: false, timeOffset: 0,
              });
            }
            element(out, slots, tag, 'emblem-bezel', 'circle', { x: cx, y: cy }, {
              radius: r, fillColor: null, strokeColor: emblemColor, strokeWidth: Math.max(2.5, round(fontSize * 0.045)), opacity: 0,
            }, `${prefix}-bezel`, {
              keyframes: [
                { time: tChar, properties: { opacity: 0, scale: 0.7 } },
                { time: round(tChar + 0.45), properties: { opacity: 1, scale: 1 }, easing: 'easeOutBack' },
              ],
              loop: false, timeOffset: 0,
            });
            if (emblem === 'watch_dial') {
              for (let ti = 0; ti < 12; ti++) {
                const rad = (ti * 30 * Math.PI) / 180;
                const rOut = r * 0.88;
                const rIn = ti % 3 === 0 ? r * 0.7 : r * 0.78;
                element(out, slots, tag, `tick-${ti}`, 'line', null, {
                  from: [round(cx + rIn * Math.cos(rad)), round(cy + rIn * Math.sin(rad))],
                  to: [round(cx + rOut * Math.cos(rad)), round(cy + rOut * Math.sin(rad))],
                  strokeColor: emblemColor, strokeWidth: ti % 3 === 0 ? 2 : 1, opacity: 0,
                }, `${prefix}-tick-${ti}`, {
                  keyframes: [{ time: round(tChar + 0.15), properties: { opacity: 0 } }, { time: round(tChar + 0.45), properties: { opacity: 0.85 } }],
                  loop: false, timeOffset: 0,
                });
              }
              element(out, slots, tag, 'hand-hour', 'line', null, {
                from: [cx, cy], to: [round(cx + r * 0.46), round(cy - r * 0.22)],
                strokeColor: emblemColor, strokeWidth: 3, strokeCap: 'round', opacity: 0,
              }, `${prefix}-hr`, {
                keyframes: [{ time: round(tChar + 0.2), properties: { opacity: 0 } }, { time: round(tChar + 0.45), properties: { opacity: 1 } }],
                loop: false, timeOffset: 0,
              });
              element(out, slots, tag, 'hand-min', 'line', null, {
                from: [cx, cy], to: [cx, round(cy - r * 0.64)],
                strokeColor: emblemColor, strokeWidth: 2.2, strokeCap: 'round', opacity: 0,
              }, `${prefix}-min`, {
                keyframes: [{ time: round(tChar + 0.2), properties: { opacity: 0 } }, { time: round(tChar + 0.45), properties: { opacity: 1 } }],
                loop: false, timeOffset: 0,
              });
              element(out, slots, tag, 'hand-sec-needle', 'line', null, {
                from: [round(cx - r * 0.62), cy], to: [round(cx + r * 0.62), cy],
                strokeColor: accentColor, strokeWidth: 1.6, strokeCap: 'round', opacity: 0,
              }, `${prefix}-sec-needle`, {
                keyframes: [
                  { time: round(tChar + 0.15), properties: { opacity: 0, rotation: -90 } },
                  { time: round(tChar + 0.4), properties: { opacity: 1, rotation: round(-90 + (180 * 0.25) / Math.max(0.25, dur - 0.15)) }, easing: 'linear' },
                  { time: round(tChar + dur), properties: { opacity: 1, rotation: 90 }, easing: 'linear' },
                ],
                loop: false, timeOffset: 0,
              });
              element(out, slots, tag, 'hub', 'circle', { x: cx, y: cy }, {
                radius: 3.5, fillColor: accentColor, strokeWidth: 0, opacity: 0,
              }, `${prefix}-hub`, {
                keyframes: [{ time: round(tChar + 0.15), properties: { opacity: 0 } }, { time: round(tChar + 0.4), properties: { opacity: 1 } }],
                loop: false, timeOffset: 0,
              });
            } else if (emblem === 'rings') {
              [0.68, 0.42].forEach((frac, ri) => {
                element(out, slots, tag, `ring-${ri}`, 'circle', { x: cx, y: cy }, {
                  radius: round(r * frac), fillColor: null, strokeColor: ri === 0 ? accentColor : emblemColor, strokeWidth: 2, opacity: 0,
                }, `${prefix}-ring-${ri}`, {
                  keyframes: [
                    { time: round(tChar + 0.15 + ri * 0.1), properties: { opacity: 0, scale: 0.6 } },
                    { time: round(tChar + 0.55 + ri * 0.1), properties: { opacity: 0.9, scale: 1 }, easing: 'easeOutBack' },
                  ],
                  loop: false, timeOffset: 0,
                });
              });
            } else if (emblem === 'lens') {
              element(out, slots, tag, 'lens-inner', 'circle', { x: cx, y: cy }, {
                radius: round(r * 0.62), fillColor: p.faceColor ?? 'rgba(56,189,248,0.16)', strokeColor: accentColor, strokeWidth: 2, opacity: 0,
              }, `${prefix}-lens-inner`, {
                keyframes: [{ time: round(tChar + 0.15), properties: { opacity: 0 } }, { time: round(tChar + 0.5), properties: { opacity: 1 }, easing: 'easeOutCubic' }],
                loop: false, timeOffset: 0,
              });
            }
          } else {
            element(out, slots, tag, `ch-${ci}`, 'text', { x: cx, y: round(center.y + fontSize * 0.28) }, {
              content: ch, fontSize, fontFamily, fontWeight: p.fontWeight ?? 'bold', color, justification: 'center', opacity: 0,
            }, `${prefix}-ch-${ci}`, {
              keyframes: [
                { time: tChar, properties: { opacity: 0, y: round(center.y + fontSize * 0.28 + 18) } },
                { time: round(tChar + 0.4), properties: { opacity: 1, y: round(center.y + fontSize * 0.28) }, easing: 'easeOutCubic' },
              ],
              loop: false, timeOffset: 0,
            });
          }
        });

        if (typeof p.tagline === 'string' && p.tagline) {
          const ruleW = Math.min(totalW * 0.9, 640);
          const ruleY = round(center.y + fontSize * 0.62);
          element(out, slots, tag, 'rule', 'line', null, {
            from: [round(center.x - ruleW * 0.5), ruleY], to: [round(center.x + ruleW * 0.5), ruleY],
            strokeColor: String(p.ruleColor ?? accentColor), strokeWidth: 1,
          }, `${prefix}-rule`, {
            keyframes: [{ time: 0, properties: { trimEnd: 0 } }, { time: round(at + 0.25), properties: { trimEnd: 0 } }, { time: round(at + 0.72), properties: { trimEnd: 1 }, easing: 'easeOutCubic' }],
            loop: false, timeOffset: 0,
          });
          element(out, slots, tag, 'tagline', 'text', { x: center.x, y: round(ruleY + 26) }, {
            content: p.tagline, fontSize: Math.max(12, Math.round(fontSize * 0.16)),
            letterSpacing: num(p.taglineSpacing, 4), color: String(p.taglineColor ?? color),
            fontFamily, justification: 'center', opacity: 0,
          }, `${prefix}-tagline`, {
            keyframes: [{ time: round(at + 0.35), properties: { opacity: 0 } }, { time: round(at + 0.75), properties: { opacity: 0.9 }, easing: 'easeOutCubic' }],
            loop: false, timeOffset: 0,
          });
        }
        return;
      }
      case 'ridge_layer': {
        const p = (op.params && typeof op.params === 'object' ? op.params : props) as Record<string, unknown>;
        const prefix = String(op.name ?? p.name ?? `ridge${index}`);
        const boxPos = op.position !== undefined ? point(op.position, { x: 0, y: 200 }) : null;
        const boxW = op.width !== undefined ? Math.max(200, num(op.width, 1280)) : 1280;
        const boxH = op.height !== undefined ? Math.max(80, num(op.height, 260)) : 260;
        const baseY = p.baseY !== undefined ? num(p.baseY, 460) : (boxPos ? round(boxPos.y + boxH) : 460);
        const rawColors = Array.isArray(p.colors)
          ? p.colors.filter((c): c is string => typeof c === 'string' && c.length > 0)
          : [];
        const treesRaw = p.trees && typeof p.trees === 'object' ? (p.trees as Record<string, unknown>) : null;
        const biome = String(treesRaw?.biome ?? p.biome ?? 'conifer').toLowerCase();
        const isReedBiome = ['reed', 'marsh', 'saltflat', 'grass'].includes(biome);
        const isCypressBiome = ['cypress', 'mediterranean'].includes(biome);
        const isHeatherBiome = ['heather', 'moor', 'highland', 'meadow', 'shrub', 'tundra'].includes(biome);
        const reflectSpec = p.reflect && typeof p.reflect === 'object' ? p.reflect : (props.reflect && typeof props.reflect === 'object' ? props.reflect : undefined);
        const explicitFill = p.crestColor ?? p.fillColor ?? p.color ?? p.fill ?? rawColors[0];
        const crestColor = String(explicitFill ?? '#1e293b');
        const defaultMist = rawColors.length >= 2
          ? rawColors[rawColors.length - 1]!
          : ((reflectSpec || isHeatherBiome) && p.mistColor === undefined ? '#cbd5e1' : (explicitFill ? crestColor : '#64748b'));
        const mistColor = String(p.mistColor ?? defaultMist);
        const mistHeight = Math.max(0, num(p.mistHeight, (reflectSpec || isHeatherBiome) ? 88 : 72));
        const fogOpacity = Math.max(0, Math.min(1, num(p.fogOpacity, (reflectSpec || isHeatherBiome) && p.mistColor === undefined ? 0.24 : 0.42)));
        const dur = Math.max(0.4, num(op.duration ?? p.duration, 4));

        const defaultPeaks = boxPos
          ? [
              [round(boxPos.x), round(boxPos.y + boxH * 0.48)],
              [round(boxPos.x + boxW * 0.24), round(boxPos.y + boxH * 0.14)],
              [round(boxPos.x + boxW * 0.50), round(boxPos.y + boxH * 0.42)],
              [round(boxPos.x + boxW * 0.76), round(boxPos.y + boxH * 0.08)],
              [round(boxPos.x + boxW), round(boxPos.y + boxH * 0.44)],
            ]
          : [[0, 320], [320, 220], [640, 290], [960, 200], [1280, 310]];
        const rawPeaks = Array.isArray(p.peaks) && p.peaks.length >= 2 ? p.peaks : defaultPeaks;
        const pts: number[][] = [];
        for (const item of rawPeaks) {
          const pt = point(item, { x: 0, y: 300 });
          pts.push([round(pt.x), round(pt.y)]);
        }
        pts.sort((a, b) => a[0]! - b[0]!);
        const ridgeSeed = num(p.seed, index + 1);
        const roughness = Math.max(0, Math.min(0.4, num(p.roughness, 0.14)));
        const curve = p.smooth === true ? catmullRomPoints(pts, 6) : jaggedRidgePoints(pts, ridgeSeed, roughness);
        const firstX = curve[0]![0]!;
        const lastX = curve[curve.length - 1]![0]!;

        const yAtX = (x: number): number => {
          for (let ci = 0; ci < curve.length - 1; ci++) {
            const p0 = curve[ci]!;
            const p1 = curve[ci + 1]!;
            if (x >= p0[0]! && x <= p1[0]!) {
              const span = p1[0]! - p0[0]!;
              const f = span > 1e-6 ? (x - p0[0]!) / span : 0;
              return p0[1]! + (p1[1]! - p0[1]!) * f;
            }
          }
          return curve[curve.length - 1]![1]!;
        };

        // 1. Aerial-perspective alpine ridge polygon
        element(out, slots, tag, 'poly', 'path', null, {
          segments: [...curve, [lastX, round(baseY)], [firstX, round(baseY)]],
          closed: true, smooth: false,
          fillColor: `linear(180deg, ${crestColor}, ${mistColor})`,
          strokeWidth: 0,
          opacity: num(p.opacity, 1),
          ...(reflectSpec ? { reflect: reflectSpec } : {}),
        }, `${prefix}-poly`, { keyframes: null, loop: false, timeOffset: 0 });

        if (isHeatherBiome) {
          const fhBaseY = round(baseY);
          const fhPts: number[][] = [];
          for (let fi = 0; fi <= 8; fi++) {
            const fx = round(firstX + ((lastX - firstX) * fi) / 8);
            const fy = round(Math.max(yAtX(fx) + 8, fhBaseY - 48 + Math.sin(fi * 1.15 + ridgeSeed) * 18));
            fhPts.push([fx, Math.min(fhBaseY - 4, fy)]);
          }
          element(out, slots, tag, 'foothill', 'path', null, {
            segments: [...fhPts, [lastX, fhBaseY], [firstX, fhBaseY]],
            closed: true, smooth: true,
            fillColor: 'linear(180deg, rgba(126,90,139,0.52), rgba(42,35,58,0.86))',
            strokeWidth: 0,
            ...(reflectSpec ? { reflect: reflectSpec } : {}),
          }, `${prefix}-foothill`, { keyframes: null, loop: false, timeOffset: 0 });
        }

        // Prominent summit indices (peaks above baseY - 28 that sit higher than immediate neighbors)
        const summitIndices: number[] = [];
        for (let k = 1; k < pts.length - 1; k++) {
          const pkY = pts[k]![1]!;
          if (pkY < baseY - 28 && pkY <= pts[k - 1]![1]! - 8 && pkY <= pts[k + 1]![1]! - 8) {
            summitIndices.push(k);
          }
        }
        if (summitIndices.length === 0 && pts.length >= 3) {
          let bestK = -1;
          let bestY = baseY - 28;
          for (let k = 1; k < pts.length - 1; k++) {
            if (pts[k]![1]! < bestY) { bestY = pts[k]![1]!; bestK = k; }
          }
          if (bestK > 0) summitIndices.push(bestK);
        }

        // 1b. Seamless directional shadowed mountain facets (clamped strictly to saddle nr[1], zero vertical seams)
        if (summitIndices.length > 0 && p.facets !== false) {
          const facetPaths: string[] = [];
          for (const k of summitIndices) {
            const pk = pts[k]!;
            const nr = pts[k + 1]!;
            const spineX = round(pk[0]! + (nr[0]! - pk[0]!) * 0.22);
            const spineY = round(Math.min(baseY, pk[1]! + (nr[1]! - pk[1]!) * 0.94));
            facetPaths.push(`M ${pk[0]} ${pk[1]} L ${nr[0]} ${nr[1]} L ${spineX} ${spineY} Z`);
          }
          element(out, slots, tag, 'facets', 'path', null, {
            pathData: facetPaths.join(' '),
            fillColor: String(p.shadeColor ?? 'rgba(8,12,24,0.16)'),
            strokeWidth: 0,
            opacity: num(p.opacity, 1),
          }, `${prefix}-facets`, { keyframes: null, loop: false, timeOffset: 0 });
        }

        // 2. Angular jagged summit snow-cap patches (skip shallow foreground banks unless snowForce: true)
        const snowSummits = p.snowForce === true
          ? summitIndices
          : summitIndices.filter((k) => baseY - pts[k]![1]! >= 120);
        if (typeof p.snowColor === 'string' && p.snowColor && snowSummits.length > 0) {
          const snowDrop = Math.max(0.18, Math.min(0.5, num(p.snowDrop, 0.30)));
          const snowPaths: string[] = [];
          for (const k of snowSummits) {
            const pk = pts[k]!;
            const pl = pts[k - 1]!;
            const pr = pts[k + 1]!;
            const fracL = snowDrop * (0.9 + ((k % 2) * 0.15));
            const fracR = snowDrop * (1.05 - ((k % 2) * 0.12));
            const lx = round(pk[0]! + (pl[0]! - pk[0]!) * fracL);
            const ly = round(Math.min(baseY - 2, Math.max(pk[1]!, pk[1]! + (pl[1]! - pk[1]!) * fracL)));
            const rx = round(pk[0]! + (pr[0]! - pk[0]!) * fracR);
            const ry = round(Math.min(baseY - 2, Math.max(pk[1]!, pk[1]! + (pr[1]! - pk[1]!) * fracR)));
            const t1x = round(lx + (rx - lx) * 0.28);
            const t1y = round(Math.min(baseY - 2, Math.max(pk[1]!, Math.max(ly, ry) - Math.max(8, (ly - pk[1]!) * 0.34))));
            const t2x = round(lx + (rx - lx) * 0.52);
            const t2y = round(Math.min(baseY - 2, Math.max(pk[1]!, Math.max(ly, ry) + 6)));
            const t3x = round(lx + (rx - lx) * 0.76);
            const t3y = round(Math.min(baseY - 2, Math.max(pk[1]!, Math.max(ly, ry) - Math.max(6, (ry - pk[1]!) * 0.28))));
            snowPaths.push(`M ${pk[0]} ${pk[1]} L ${lx} ${ly} L ${t1x} ${t1y} L ${t2x} ${t2y} L ${t3x} ${t3y} L ${rx} ${ry} Z`);
          }
          element(out, slots, tag, 'snow', 'path', null, {
            pathData: snowPaths.join(' '),
            fillColor: p.snowColor,
            strokeWidth: 0,
            opacity: num(p.snowOpacity, 0.88),
          }, `${prefix}-snow`, { keyframes: null, loop: false, timeOffset: 0 });
        }

        // 3. Biome vegetation silhouette layer in 1 compound SVG pathData op (conifer, reed/marsh/saltflat, cypress, or heather)
        const trees = treesRaw ?? (isReedBiome || isCypressBiome || isHeatherBiome ? { count: isReedBiome ? 18 : isHeatherBiome ? 26 : 20 } : null);
        if (trees) {
          const count = Math.max(1, Math.min(80, Math.trunc(num(trees.count, isReedBiome ? 18 : isHeatherBiome ? 26 : 24))));
          const thBase = Math.max(8, num(trees.height, isReedBiome ? 24 : isHeatherBiome ? 18 : 26));
          const treeColor = String(trees.color ?? (isHeatherBiome ? '#7e5a8b' : isReedBiome ? '#3d4c37' : crestColor));
          const seed = num(trees.seed, index + 1);
          const hash = (k: number) => {
            const s = Math.sin(seed * 127.1 + k * 311.7) * 43758.5453;
            return s - Math.floor(s);
          };
          const segs: string[] = [];
          const spanX = Math.max(40, lastX - firstX - 36);
          const candidates = count * 3;
          let placed = 0;

          if (isReedBiome) {
            for (let ci = 0; ci < candidates && placed < count; ci++) {
              const frac = candidates === 1 ? 0.5 : ci / (candidates - 1);
              const tx = round(firstX + 18 + frac * spanX + (hash(ci * 3 + 1) - 0.5) * (spanX / count) * 0.45);
              const ty = round(yAtX(tx));
              const edgeBand = tx < firstX + spanX * 0.26 || tx > lastX - spanX * 0.26;
              if (ty < baseY - 40 && !edgeBand) continue;
              placed++;
              const by = round(ty >= baseY - 40 ? Math.min(baseY + 8, ty + 3) : baseY - 1 + hash(ci * 5 + 4) * 10);
              const tuftH = round(thBase * (0.72 + hash(ci * 3 + 2) * 0.65));
              for (let bi = -2; bi <= 2; bi++) {
                const bx = round(tx + bi * 3.2);
                const sway = round(bi * 4.5 + (hash(ci * 7 + bi + 10) - 0.5) * 6);
                const hBlade = round(tuftH * (1 - Math.abs(bi) * 0.14));
                const wB = 1.6;
                const cx = round(bx + sway * 0.45);
                const cy = round(by - hBlade * 0.55);
                const tipX = round(bx + sway);
                const tipY = round(by - hBlade);
                segs.push(`M ${bx} ${by} Q ${cx} ${cy} ${tipX} ${tipY} Q ${round(cx + wB)} ${cy} ${round(bx + wB)} ${by} Z`);
              }
            }
          } else if (isHeatherBiome) {
            for (let ci = 0; ci < count; ci++) {
              const frac = count === 1 ? 0.5 : ci / (count - 1);
              const tx = round(firstX + 18 + frac * spanX + (hash(ci * 3 + 1) - 0.5) * (spanX / count) * 0.45);
              const ty = round(yAtX(tx));
              if (ty >= baseY - 8) continue;
              const clumpH = round(thBase * (0.55 + hash(ci * 3 + 2) * 0.45));
              const clumpW = round(Math.max(10, clumpH * 1.45));
              for (let mi = -1; mi <= 1; mi++) {
                const mx = round(tx + mi * clumpW * 0.42);
                const mw = round(clumpW * (mi === 0 ? 0.65 : 0.48));
                const mh = round(clumpH * (mi === 0 ? 1 : 0.72));
                const by = round(yAtX(mx) + 4);
                segs.push(
                  `M ${round(mx - mw)} ${by} Q ${round(mx - mw * 0.4)} ${round(by - mh * 1.15)} ${mx} ${round(by - mh)} Q ${round(mx + mw * 0.4)} ${round(by - mh * 1.15)} ${round(mx + mw)} ${by} Z`,
                );
              }
            }
          } else {
            for (let ci = 0; ci < count; ci++) {
              const frac = count === 1 ? 0.5 : ci / (count - 1);
              const tx = round(firstX + 18 + frac * spanX + (hash(ci * 3 + 1) - 0.5) * (spanX / count) * 0.45);
              const ty = round(yAtX(tx));
              // Strictly skip open-water shoreline segments so trees never float on the lake
              if (ty >= baseY - 12) continue;
              if (isCypressBiome) {
                const hTree = round(thBase * 1.35 * (0.68 + hash(ci * 3 + 2) * 0.68));
                const wBase = round(Math.max(2.6, hTree * 0.13));
                const wMid = round(wBase * 1.45);
                const yBase = round(ty + 4);
                const yTop = round(ty - hTree);
                const yMid = round(ty - hTree * 0.45);
                segs.push(`M ${tx} ${yTop} Q ${round(tx + wMid)} ${yMid} ${round(tx + wBase)} ${yBase} L ${round(tx - wBase)} ${yBase} Q ${round(tx - wMid)} ${yMid} ${tx} ${yTop} Z`);
              } else {
                const hTree = round(thBase * (0.65 + hash(ci * 3 + 2) * 0.78));
                const wBase = round(Math.max(3.5, hTree * (0.28 + hash(ci * 3 + 3) * 0.08)));
                const wMid = round(wBase * 0.72);
                const wTop = round(wBase * 0.44);
                const yBase = round(ty + 4);
                const yT1 = round(ty - hTree);
                const yB1 = round(ty - hTree * 0.62);
                const yI1 = round(ty - hTree * 0.66);
                const yB2 = round(ty - hTree * 0.30);
                const yI2 = round(ty - hTree * 0.34);
                segs.push(
                  `M ${tx} ${yT1} ` +
                  `L ${round(tx + wTop)} ${yB1} L ${round(tx + wTop * 0.52)} ${yI1} ` +
                  `L ${round(tx + wMid)} ${yB2} L ${round(tx + wMid * 0.58)} ${yI2} ` +
                  `L ${round(tx + wBase)} ${yBase} L ${round(tx - wBase)} ${yBase} ` +
                  `L ${round(tx - wMid * 0.58)} ${yI2} L ${round(tx - wMid)} ${yB2} ` +
                  `L ${round(tx - wTop * 0.52)} ${yI1} L ${round(tx - wTop)} ${yB1} Z`,
                );
              }
            }
          }
          if (segs.length > 0) {
            element(out, slots, tag, 'trees', 'path', null, {
              pathData: segs.join(' '),
              fillColor: treeColor, strokeWidth: 0,
              ...(reflectSpec ? { reflect: reflectSpec } : {}),
            }, `${prefix}-trees`, { keyframes: null, loop: false, timeOffset: 0 });
          }
        }

        // 4. Optional soft horizontal base mist band + mid-veil drift
        if (fogOpacity > 0 && mistHeight > 0) {
          const mHex3 = /^#([0-9a-f]{3})$/i.exec(mistColor.trim());
          const mHex6 = /^#([0-9a-f]{6})$/i.exec(mistColor.trim());
          let mistGrad = `linear(180deg, rgba(255,255,255,0), ${mistColor}, rgba(255,255,255,0))`;
          if (mHex3 || mHex6) {
            const hx = mHex6 ? mHex6[1]! : mHex3![1]!.split('').map((c) => c + c).join('');
            const r = parseInt(hx.slice(0, 2), 16), g = parseInt(hx.slice(2, 4), 16), b = parseInt(hx.slice(4, 6), 16);
            mistGrad = `linear(180deg, rgba(${r},${g},${b},0), rgba(${r},${g},${b},${fogOpacity}), rgba(${r},${g},${b},0))`;
          }
          const mistW = round(Math.max(200, lastX - firstX + 120));
          const mistX = round((firstX + lastX) * 0.5);
          const mistY = round(baseY - mistHeight * 0.28);
          const driftX = num(p.driftX, 54);
          element(out, slots, tag, 'mist', 'rectangle', { x: mistX, y: mistY }, {
            width: mistW, height: round(mistHeight),
            fillColor: mistGrad, strokeWidth: 0,
          }, `${prefix}-mist`, {
            keyframes: Math.abs(driftX) > 0.1
              ? [{ time: 0, properties: { x: mistX } }, { time: round(dur), properties: { x: round(mistX + driftX) }, easing: 'linear' }]
              : null,
            loop: false, timeOffset: 0,
          });
          if (reflectSpec) {
            element(out, slots, tag, 'mist-mid', 'rectangle', { x: mistX, y: round(baseY - mistHeight * 0.92) }, {
              width: mistW, height: round(mistHeight * 0.72),
              fillColor: mistGrad, strokeWidth: 0, opacity: 0.55,
            }, `${prefix}-mist2`, {
              keyframes: Math.abs(driftX) > 0.1
                ? [{ time: 0, properties: { x: mistX } }, { time: round(dur), properties: { x: round(mistX - Math.round(driftX * 0.6)) }, easing: 'linear' }]
                : null,
              loop: false, timeOffset: 0,
            });
          }
        }

        // 4b. When water reflect is set: subtle drifting water shimmer glints + shoreline reeds
        if (reflectSpec) {
          const hY = num((reflectSpec as Record<string, unknown>).horizonY, baseY);
          const rippleSegs: string[] = [];
          for (let ri = 0; ri < 9; ri++) {
            const ry = round(hY + 18 + ri * 24);
            if (ry >= 712) break;
            const spanHalf = 190 + (ri % 3) * 95;
            const rxC = round(firstX + (lastX - firstX) * (0.36 + (ri % 3) * 0.14));
            rippleSegs.push(`M ${round(rxC - spanHalf)} ${ry} L ${round(rxC + spanHalf)} ${ry}`);
          }
          if (rippleSegs.length > 0) {
            element(out, slots, tag, 'ripples', 'path', null, {
              pathData: rippleSegs.join(' '), strokeColor: 'rgba(226,232,240,0.22)', strokeWidth: 1.5, strokeCap: 'round', fillColor: null,
            }, `${prefix}-ripples`, {
              keyframes: [{ time: 0, properties: { x: 0 } }, { time: round(dur), properties: { x: 20 }, easing: 'linear' }],
              loop: false, timeOffset: 0,
            });
          }
          if (!isReedBiome) {
            const reedSegs: string[] = [];
            for (const xCluster of [36, 74, 118, 165, 1115, 1162, 1208, 1244]) {
              const rH = 68 + ((xCluster * 13) % 58);
              const lean = ((xCluster % 7) - 3) * 3;
              reedSegs.push(`M ${xCluster - 3} 720 Q ${round(xCluster + lean * 0.5)} ${round(720 - rH * 0.55)} ${round(xCluster + lean)} ${round(720 - rH)} Q ${round(xCluster + 3 + lean * 0.5)} ${round(720 - rH * 0.55)} ${xCluster + 3} 720 Z`);
            }
            element(out, slots, tag, 'shore-reeds', 'path', null, {
              pathData: reedSegs.join(' '), fillColor: '#1f2e24', strokeWidth: 0, opacity: 0.85,
            }, `${prefix}-shore-reeds`, { keyframes: null, loop: false, timeOffset: 0 });
          }
        }

        // 5. Optional gliding fauna silhouettes (flamingo, egret, heron, crane, condor, bird) with synchronized wings + water reflection
        const faunaSpec = p.fauna === true ? {} : (p.fauna && typeof p.fauna === 'object' ? (p.fauna as Record<string, unknown>) : null);
        if (faunaSpec) {
          const fType = String(faunaSpec.type ?? 'bird').toLowerCase();
          const fCount = Math.max(1, Math.min(12, Math.trunc(num(faunaSpec.count, 4))));
          const fDir = String(faunaSpec.direction ?? 'right').toLowerCase() === 'left' ? -1 : 1;
          const isDarkCrest = hexLuminance(crestColor) < 0.4;
          const defaultColor = fType === 'flamingo'
            ? '#fb7185'
            : (fType === 'egret' || fType === 'heron' || fType === 'crane')
              ? '#cbd5e1'
              : (isDarkCrest ? '#cbd5e1' : '#1e293b');
          const fColor = String(faunaSpec.color ?? defaultColor);
          const minPeakY = Math.min(...pts.map((pt) => pt[1]!));
          const yMin = num(faunaSpec.yMin, Math.max(76, Math.min(baseY - 210, minPeakY - 56)));
          const yMax = num(faunaSpec.yMax, Math.max(yMin + 95, baseY - 68));
          const fReflect = faunaSpec.reflect && typeof faunaSpec.reflect === 'object'
            ? faunaSpec.reflect
            : (faunaSpec.horizonY !== undefined
              ? { horizonY: num(faunaSpec.horizonY, baseY), opacity: 0.28, scaleY: 0.55 }
              : reflectSpec);
          const fSeed = num(faunaSpec.seed, index + 17);
          const fHash = (k: number) => {
            const s = Math.sin(fSeed * 91.3 + k * 217.9) * 43758.5453;
            return s - Math.floor(s);
          };
          const travelSpan = num(faunaSpec.speed, 95) * dur;
          for (let fi = 0; fi < fCount; fi++) {
            const depthFrac = fCount === 1 ? 0.65 : fi / (fCount - 1);
            const sc = round(0.84 + depthFrac * 0.42, 3);
            const sx = round((firstX + 160 + (lastX - firstX - 320) * (0.12 + 0.56 * fHash(fi * 4 + 1))) - (fDir > 0 ? travelSpan * 0.28 : -travelSpan * 0.28));
            const sy = round(yMin + (yMax - yMin) * (0.15 + 0.72 * fHash(fi * 4 + 2)));
            const ex = round(sx + fDir * travelSpan * (0.78 + depthFrac * 0.35));
            const midY = round(sy - (6 + fHash(fi * 4 + 3) * 10));
            const ey = round(sy + (fHash(fi * 4 + 4) - 0.5) * 18);
            const glideKfs = (dyOff = 0) => [
              { time: 0, properties: { x: sx, y: round(sy + dyOff) }, easing: 'linear' },
              { time: round(dur * 0.5, 3), properties: { x: round((sx + ex) * 0.5), y: round(midY + dyOff) }, easing: 'easeInOutSine' },
              { time: round(dur, 3), properties: { x: ex, y: round(ey + dyOff) }, easing: 'easeInOutSine' },
            ];

            if (fType === 'flamingo' || fType === 'egret' || fType === 'heron' || fType === 'crane') {
              const neckExtend = fType === 'flamingo' ? 28 : 22;
              const legTrail = fType === 'flamingo' ? 28 : 20;
              const d = fDir;
              const neckTipX = round(d * neckExtend * sc);
              const beakX = round(d * (neckExtend + 4) * sc);
              const tailLegX = round(-d * legTrail * sc);
              const beakDrop = fType === 'flamingo' ? round(2.8 * sc) : 0;
              // Symmetric x-extent around 0 so paper bbox center coincides cleanly with (sx, sy)
              const bodyD =
                `M ${tailLegX} ${round(2 * sc)} L ${round(-d * 10 * sc)} ${round(1.5 * sc)} ` +
                `Q ${0} ${round(5.5 * sc)} ${round(d * 11 * sc)} ${round(-1 * sc)} ` +
                `L ${neckTipX} ${round(-4 * sc)} Q ${beakX} ${round(-3.5 * sc)} ${beakX} ${beakDrop} ` +
                `L ${round(d * (neckExtend - 1.5) * sc)} ${round(-1 * sc)} L ${round(d * 10 * sc)} ${round(-4.5 * sc)} ` +
                `Q ${0} ${round(-5.5 * sc)} ${round(-d * 11 * sc)} ${round(-2 * sc)} ` +
                `L ${tailLegX} ${round(0.4 * sc)} Z`;
              element(out, slots, tag, `fauna-${fi}-body`, 'path', { x: sx, y: sy }, {
                pathData: bodyD, fillColor: fColor, strokeWidth: 0,
                ...(fReflect ? { reflect: fReflect } : {}),
              }, `${prefix}-fauna-${fi}-body`, {
                keyframes: glideKfs(0), loop: false, timeOffset: 0,
              });
              const wOff = round(-5 * sc);
              // Swept profile wing (longer trailing primary feathers + subtle leading stroke)
              element(out, slots, tag, `fauna-${fi}-wing`, 'path', { x: sx, y: round(sy + wOff) }, {
                segments: [
                  [round(sx - d * 19 * sc), round(sy + wOff - 7 * sc)],
                  [round(sx - d * 9 * sc), round(sy + wOff - 12 * sc)],
                  [sx, round(sy + wOff)],
                  [round(sx + d * 8 * sc), round(sy + wOff - 7 * sc)],
                  [round(sx + d * 15 * sc), round(sy + wOff - 2 * sc)],
                ],
                closed: false, smooth: true,
                strokeColor: fColor, strokeWidth: round(Math.max(2.6, 3.8 * sc), 2), strokeCap: 'round',
                flap: { speed: round(2.1 + (fi % 3) * 0.25, 2), amplitude: 0.72, phase: round(fi * 1.15, 2) },
                ...(fReflect ? { reflect: fReflect } : {}),
              }, `${prefix}-fauna-${fi}-wing`, {
                keyframes: glideKfs(wOff), loop: false, timeOffset: 0,
              });
            } else {
              const span = fType === 'condor' ? 28 * sc : 20 * sc;
              element(out, slots, tag, `fauna-${fi}`, 'path', { x: sx, y: sy }, {
                segments: [
                  [round(sx - span), round(sy + 4 * sc)],
                  [round(sx - span * 0.45), round(sy - 9 * sc)],
                  [sx, round(sy - 1 * sc)],
                  [round(sx + span * 0.45), round(sy - 9 * sc)],
                  [round(sx + span), round(sy + 4 * sc)],
                ],
                closed: false, smooth: true,
                strokeColor: fColor, strokeWidth: round(Math.max(2.2, 3.4 * sc), 2), strokeCap: 'round',
                flap: { speed: round((fType === 'condor' ? 1.45 : 2.2) + (fi % 3) * 0.2, 2), amplitude: 0.75, phase: round(fi * 1.25, 2) },
                ...(fReflect ? { reflect: fReflect } : {}),
              }, `${prefix}-fauna-${fi}`, {
                keyframes: glideKfs(0), loop: false, timeOffset: 0,
              });
            }
          }
        }

        // 6. Optional shoreline coastal cabins with pitched roofs, warm lit windows & water reflection
        const rawCabins = p.cabins ?? p.village;
        const cabObj = rawCabins === true
          ? {}
          : (typeof rawCabins === 'number'
            ? { count: rawCabins }
            : (rawCabins && typeof rawCabins === 'object' ? (rawCabins as Record<string, unknown>) : null));
        if (cabObj) {
          const cCount = Math.max(1, Math.min(6, Math.trunc(num(cabObj.count, 3))));
          const horizonY = num(cabObj.horizonY, baseY);
          const side = String(cabObj.side ?? 'both').toLowerCase();
          const wallColor = String(cabObj.wallColor ?? '#6b3416');
          const roofColor = String(cabObj.roofColor ?? '#9a3412');
          const windowColor = String(cabObj.windowColor ?? '#fde68a');
          const cabReflect = cabObj.reflect && typeof cabObj.reflect === 'object'
            ? cabObj.reflect
            : { horizonY: round(horizonY), opacity: 0.45, scaleY: -0.72 };
          const xStart = side === 'right' ? firstX + (lastX - firstX) * 0.62 : firstX + 140;
          const xEnd = side === 'left' ? firstX + (lastX - firstX) * 0.42 : lastX - 140;
          for (let ci = 0; ci < cCount; ci++) {
            let cx: number;
            if (side === 'both' && cCount >= 3) {
              const splitLeft = Math.ceil(cCount * 0.6);
              if (ci < splitLeft) {
                cx = round(firstX + 185 + ci * 86);
              } else {
                const ri = ci - splitLeft;
                cx = round(lastX - 245 - ri * 92);
              }
            } else {
              const frac = cCount === 1 ? 0.5 : ci / (cCount - 1);
              cx = round(xStart + (xEnd - xStart) * frac);
            }
            const cSc = num(cabObj.scale, 1) * (ci % 2 === 0 ? 1.0 : 0.86);
            const cw = round(42 * cSc);
            const ch = round(26 * cSc);
            const ov = round(8 * cSc);
            const rh = round(19 * cSc);
            const wallY = round(horizonY - ch * 0.5 - 1);
            const eaveY = round(horizonY - ch - 1);
            element(out, slots, tag, `cabin-${ci}-wall`, 'rectangle', { x: cx, y: wallY }, {
              width: cw, height: ch, fillColor: wallColor, strokeColor: '#3b1d0c', strokeWidth: 1,
              reflect: cabReflect,
            }, `${prefix}-cab-${ci}-wall`, { keyframes: null, loop: false, timeOffset: 0 });
            element(out, slots, tag, `cabin-${ci}-roof`, 'path', null, {
              segments: [[round(cx - cw * 0.5 - ov), eaveY], [cx, round(eaveY - rh)], [round(cx + cw * 0.5 + ov), eaveY]],
              closed: true, smooth: false, fillColor: roofColor, strokeColor: '#431407', strokeWidth: 1,
              reflect: cabReflect,
            }, `${prefix}-cab-${ci}-roof`, { keyframes: null, loop: false, timeOffset: 0 });
            const winCount = ci % 2 === 0 ? 2 : 1;
            for (let wi = 0; wi < winCount; wi++) {
              const wx = winCount === 2 ? round(cx + (wi === 0 ? -9 : 9) * cSc) : cx;
              const wy = round(wallY + 1);
              element(out, slots, tag, `cabin-${ci}-win-${wi}`, 'rectangle', { x: wx, y: wy }, {
                width: round(8 * cSc), height: round(8 * cSc), cornerRadius: 1,
                fillColor: windowColor, strokeColor: '#92400e', strokeWidth: 0.7,
                reflect: cabReflect,
              }, `${prefix}-cab-${ci}-win-${wi}`, {
                keyframes: [
                  { time: 0, properties: { opacity: 0.78 } },
                  { time: round(dur * 0.48), properties: { opacity: 1 }, easing: 'easeInOutSine' },
                  { time: round(dur), properties: { opacity: 0.85 }, easing: 'easeInOutSine' },
                ],
                loop: false, timeOffset: 0,
              });
            }
          }
        }
        return;
      }
      case 'flow_diagram': {
        const pos = point(op.position, { x: 60, y: 120 });
        const w = Math.max(320, num(op.width, 1160));
        const h = Math.max(200, num(op.height, 480));
        const prefix = String(op.name ?? `flow${index}`);
        const p = (op.params && typeof op.params === 'object' ? op.params : props) as Record<string, unknown>;
        const rawNodes = Array.isArray(p.nodes)
          ? p.nodes
          : Array.isArray(p.steps)
            ? p.steps
            : Array.isArray(p.stages)
              ? p.stages
              : Array.isArray(p.items)
                ? p.items
                : [];
        if (rawNodes.length < 2 || rawNodes.length > 6) {
          throw new BatchMacroError(`${tag}: flow_diagram requires 2 to 6 nodes (got ${rawNodes.length}).`);
        }
        const nodes = rawNodes.map((n, ni) => {
          if (typeof n === 'string') return { label: n, sub: '', icon: undefined as string | undefined, color: undefined as string | undefined };
          if (n && typeof n === 'object') {
            const obj = n as Record<string, unknown>;
            return {
              label: String(obj.label ?? obj.title ?? obj.name ?? `STAGE ${ni + 1}`),
              sub: String(obj.sub ?? obj.sublabel ?? obj.subtitle ?? ''),
              icon: typeof obj.icon === 'string' && obj.icon.trim() ? obj.icon.trim() : undefined,
              color: typeof obj.color === 'string' && obj.color ? obj.color : undefined,
            };
          }
          return { label: `STAGE ${ni + 1}`, sub: '', icon: undefined as string | undefined, color: undefined as string | undefined };
        });
        const rawEdges = Array.isArray(p.edges) ? (p.edges as Array<Record<string, unknown>>) : [];

        const bg = String(p.bg ?? '#0f172a');
        const color = String(p.color ?? '#f8fafc');
        const accent = String(p.accent ?? '#22d3ee');
        const fontFamily = String(p.fontFamily ?? 'Inter, sans-serif');
        const useGrid = p.grid !== false;
        const useDashed = p.dashed !== false;
        const usePulse = p.pulse !== false;
        const at = Math.max(0, num(p.at, 0.1));
        const dur = Math.max(1.2, num(op.duration ?? p.duration, 3.4));
        const flowHorizon = Math.max(at + dur, 3.85);
        const hasHdr = Boolean((typeof p.eyebrow === 'string' && p.eyebrow) || (typeof p.title === 'string' && p.title));

        if (useGrid) {
          const gridSegs: string[] = [];
          const step = 48;
          for (let gx = round(pos.x); gx <= round(pos.x + w); gx += step) {
            gridSegs.push(`M ${gx} ${round(pos.y)} L ${gx} ${round(pos.y + h)}`);
          }
          for (let gy = round(pos.y); gy <= round(pos.y + h); gy += step) {
            gridSegs.push(`M ${round(pos.x)} ${gy} L ${round(pos.x + w)} ${gy}`);
          }
          element(out, slots, tag, 'grid', 'path', null, {
            pathData: gridSegs.join(' '), strokeColor: accent, strokeWidth: 1, fillColor: null, opacity: 0.08,
          }, `${prefix}-grid`, { keyframes: null, loop: false, timeOffset: 0 });
        }

        if (typeof p.eyebrow === 'string' && p.eyebrow) {
          element(out, slots, tag, 'eyebrow', 'text', { x: round(pos.x + 12), y: round(pos.y + 12) }, {
            content: p.eyebrow, fontSize: 13, fontWeight: 'bold', letterSpacing: 2.5,
            color: accent, fontFamily, anchor: 'top-left', justification: 'left', opacity: 0,
          }, `${prefix}-eyebrow`, {
            keyframes: [{ time: round(at), properties: { opacity: 0 } }, { time: round(at + 0.35), properties: { opacity: 1 }, easing: 'easeOutCubic' }],
            loop: false, timeOffset: 0,
          });
        }
        if (typeof p.title === 'string' && p.title) {
          element(out, slots, tag, 'title', 'text', { x: round(pos.x + 12), y: round(pos.y + (p.eyebrow ? 36 : 14)) }, {
            content: p.title, fontSize: 28, fontWeight: 'bold',
            color, fontFamily, anchor: 'top-left', justification: 'left', opacity: 0,
          }, `${prefix}-title`, {
            keyframes: [{ time: round(at + 0.08), properties: { opacity: 0 } }, { time: round(at + 0.45), properties: { opacity: 1 }, easing: 'easeOutCubic' }],
            loop: false, timeOffset: 0,
          });
        }

        const nCount = nodes.length;
        const padSide = 12;
        const gap = Math.max(44, Math.min(72, round(w * 0.055)));
        const cardW = round((w - gap * (nCount - 1) - padSide * 2) / nCount);
        const cardH = round(Math.min(220, Math.max(166, h * 0.48)));
        const hdrH = hasHdr ? 98 : 0;
        const rowCy = round(pos.y + hdrH + (h - hdrH) * (hasHdr ? 0.46 : 0.5));
        const trackY = rowCy;
        const railY = round(rowCy + cardH * 0.5 + 24);
        const tNode = (ni: number) => round(at + 0.06 + ni * 0.18, 3);
        const tPulseStart = round(tNode(nCount - 1) + 0.25, 3);
        const tPulseEnd = round(Math.max(tPulseStart + 1.1, at + dur), 3);
        const pulseStep = (tPulseEnd - tPulseStart) / Math.max(1, nCount - 1);
        const centersX: number[] = [];

        nodes.forEach((node, ni) => {
          const cx = round(pos.x + padSide + cardW * 0.5 + ni * (cardW + gap));
          centersX.push(cx);
          const nc = node.color ?? accent;
          const tIn = tNode(ni);
          const tSettle = round(tIn + 0.38, 3);
          const tArrive = round(tPulseStart + pulseStep * ni, 3);

          element(out, slots, tag, `card-${ni}`, 'rectangle', { x: cx, y: rowCy }, {
            width: cardW, height: cardH, cornerRadius: 14,
            fillColor: depthCardFill(bg), strokeColor: nc, strokeWidth: 1.5, opacity: 0, scale: 0.92, ...ELEVATION_SHADOW,
          }, `${prefix}-card-${ni}`, {
            keyframes: [
              { time: tIn, properties: { opacity: 0, scale: 0.92 } },
              { time: tSettle, properties: { opacity: 0.96, scale: 1 }, easing: 'easeOutCubic' },
            ],
            loop: false, timeOffset: 0,
          });

          const hlStart = round(Math.max(0.05, tArrive - 0.14), 3);
          const hlHold = round(tArrive + Math.min(0.45, Math.max(0.18, pulseStep * 0.72)), 3);
          const fhlEnd = round(Math.max(hlHold + 0.2, flowHorizon), 3);
          element(out, slots, tag, `fhl-${ni}`, 'rectangle', { x: cx, y: rowCy }, {
            width: cardW - 6, height: cardH - 6, cornerRadius: 12,
            fillColor: nc, strokeWidth: 0, opacity: 0,
          }, `${prefix}-fhl-${ni}`, {
            keyframes: [
              { time: 0, properties: { opacity: 0 } },
              { time: hlStart, properties: { opacity: 0 } },
              { time: tArrive, properties: { opacity: 0.24 }, easing: 'easeOutCubic' },
              ...(hlHold > tArrive + 0.04 ? [{ time: hlHold, properties: { opacity: 0.11 }, easing: 'easeOutCubic' }] : []),
              ...(fhlEnd > hlHold + 0.25 ? [
                { time: round((hlHold + fhlEnd) * 0.5, 3), properties: { opacity: 0.17 }, easing: 'easeInOutSine' },
                { time: fhlEnd, properties: { opacity: ni === nCount - 1 ? 0.14 : 0.08 }, easing: 'easeInOutSine' },
              ] : []),
            ],
            loop: false, timeOffset: 0,
          });

          element(out, slots, tag, `bar-${ni}`, 'rectangle', { x: cx, y: round(rowCy - cardH * 0.5 + 1.5) }, {
            width: Math.max(24, cardW - 32), height: 3, cornerRadius: 2,
            fillColor: nc, strokeWidth: 0, opacity: 0,
          }, `${prefix}-bar-${ni}`, {
            keyframes: [
              { time: tIn, properties: { opacity: 0 } },
              { time: tSettle, properties: { opacity: 1 }, easing: 'easeOutCubic' },
            ],
            loop: false, timeOffset: 0,
          });

          element(out, slots, tag, `num-${ni}`, 'text', { x: round(cx - cardW * 0.5 + 16), y: round(rowCy - cardH * 0.5 + 16) }, {
            content: `0${ni + 1}`, fontSize: 13, fontWeight: 'bold',
            color: nc, fontFamily, anchor: 'top-left', justification: 'left', opacity: 0,
          }, `${prefix}-num-${ni}`, {
            keyframes: [{ time: tIn, properties: { opacity: 0 } }, { time: tSettle, properties: { opacity: 1 }, easing: 'easeOutCubic' }],
            loop: false, timeOffset: 0,
          });

          // Crisp vector icon inside stage card, centered cleanly above stage title
          const iconKind = node.icon ?? inferStepIcon(node.label, ni);
          const iconCy = round(rowCy - (node.sub ? 36 : 28));
          const ico = iconPathAt(iconKind, cx, iconCy, 15);
          element(out, slots, tag, `icon-ring-${ni}`, 'circle', { x: cx, y: iconCy }, {
            radius: 22, fillColor: rgbaOf(nc, 0.12), strokeColor: rgbaOf(nc, 0.36), strokeWidth: 1.2, opacity: 0,
          }, `${prefix}-icoring-${ni}`, {
            keyframes: [
              { time: 0, properties: { opacity: 0, scale: 0.85 } },
              { time: tIn, properties: { opacity: 0, scale: 0.85 } },
              { time: tSettle, properties: { opacity: 1, scale: 1 }, easing: 'easeOutCubic' },
              { time: tArrive, properties: { opacity: 1, scale: 1.12 }, easing: 'easeOutBack' },
              ...(fhlEnd > tArrive + 0.25 ? [
                { time: round((tArrive + fhlEnd) * 0.5, 3), properties: { opacity: 0.96, scale: 1.06 }, easing: 'easeInOutSine' },
                { time: fhlEnd, properties: { opacity: 1, scale: 1.0 }, easing: 'easeInOutSine' },
              ] : []),
            ],
            loop: false, timeOffset: 0,
          });
          element(out, slots, tag, `icon-${ni}`, 'path', null, {
            pathData: ico.mainD, strokeColor: nc, strokeWidth: 2.2, strokeCap: 'round', strokeJoin: 'round', fillColor: null, opacity: 0,
          }, `${prefix}-icon-${ni}`, {
            keyframes: [{ time: tIn, properties: { opacity: 0 } }, { time: tSettle, properties: { opacity: 1 }, easing: 'easeOutCubic' }],
            loop: false, timeOffset: 0,
          });
          if (ico.subD) {
            element(out, slots, tag, `icon-sub-${ni}`, 'path', null, {
              pathData: ico.subD, strokeColor: nc, strokeWidth: 2, strokeCap: 'round', strokeJoin: 'round', fillColor: null, opacity: 0,
            }, `${prefix}-iconsub-${ni}`, {
              keyframes: [{ time: tIn, properties: { opacity: 0 } }, { time: tSettle, properties: { opacity: 1 }, easing: 'easeOutCubic' }],
              loop: false, timeOffset: 0,
            });
          }

          element(out, slots, tag, `dot-${ni}`, 'circle', { x: round(cx + cardW * 0.5 - 20), y: round(rowCy - cardH * 0.5 + 23) }, {
            radius: 4.5, fillColor: nc, strokeWidth: 0, opacity: 0,
          }, `${prefix}-dot-${ni}`, {
            keyframes: [
              { time: 0, properties: { opacity: 0, scale: 0.8 } },
              { time: tSettle, properties: { opacity: 0.35, scale: 1 }, easing: 'easeOutCubic' },
              ...(tArrive > tSettle + 0.02 ? [{ time: hlStart, properties: { opacity: 0.35, scale: 1 } }] : []),
              { time: tArrive, properties: { opacity: 1, scale: 1.4 }, easing: 'easeOutBack' },
              ...(hlHold > tArrive + 0.04 ? [{ time: hlHold, properties: { opacity: 0.9, scale: 1.1 }, easing: 'easeInOutSine' }] : []),
              ...(fhlEnd > hlHold + 0.25 ? [
                { time: round((hlHold + fhlEnd) * 0.5, 3), properties: { opacity: 1, scale: 1.28 }, easing: 'easeInOutSine' },
                { time: fhlEnd, properties: { opacity: 0.85, scale: 1.0 }, easing: 'easeInOutSine' },
              ] : []),
            ],
            loop: false, timeOffset: 0,
          });

          const labelStr = String(node.label ?? '');
          const baseFs = cardW < 210 ? 17 : 20;
          const fitFs = Math.max(13, Math.min(baseFs, Math.floor((cardW - 28) / Math.max(1, labelStr.length * 0.62))));
          const labelMaxW = Math.max(80, round(cardW - 24));
          element(out, slots, tag, `lbl-${ni}`, 'text', { x: cx, y: round(rowCy + (node.sub ? 8 : 16)) }, {
            content: labelStr, fontSize: fitFs, fontWeight: '800',
            maxWidth: labelMaxW, color, fontFamily, justification: 'center', opacity: 0,
          }, `${prefix}-lbl-${ni}`, {
            keyframes: [{ time: round(tIn + 0.06, 3), properties: { opacity: 0 } }, { time: round(tSettle + 0.06, 3), properties: { opacity: 1 }, easing: 'easeOutCubic' }],
            loop: false, timeOffset: 0,
          });

          if (node.sub) {
            const subCols = Math.max(14, Math.floor((cardW - 28) / 7.5));
            element(out, slots, tag, `sub-${ni}`, 'text', { x: cx, y: round(rowCy + 34) }, {
              content: wrapLines(node.sub, subCols), fontSize: 13, maxWidth: labelMaxW, color: '#94a3b8', fontFamily, justification: 'center', opacity: 0,
            }, `${prefix}-sub-${ni}`, {
              keyframes: [{ time: round(tIn + 0.1, 3), properties: { opacity: 0 } }, { time: round(tSettle + 0.1, 3), properties: { opacity: 0.92 }, easing: 'easeOutCubic' }],
              loop: false, timeOffset: 0,
            });
          }

          if (ni === nCount - 1) {
            const ackX = round(cx + cardW * 0.5 - 24);
            const ackY = round(rowCy + cardH * 0.5 - 22);
            const ackT0 = round(tArrive + 0.05, 3);
            const ackT1 = round(ackT0 + 0.28, 3);
            const chk = iconPathAt('check', ackX, ackY, 13);
            element(out, slots, tag, 'ack-ring', 'circle', { x: ackX, y: ackY }, {
              radius: 11, fillColor: nc, strokeWidth: 0, opacity: 0,
            }, `${prefix}-ack-ring`, {
              keyframes: [
                { time: 0, properties: { opacity: 0, scale: 0.6 } },
                { time: ackT0, properties: { opacity: 0, scale: 0.6 } },
                { time: ackT1, properties: { opacity: 1, scale: 1 }, easing: 'easeOutBack' },
              ],
              loop: false, timeOffset: 0,
            });
            element(out, slots, tag, 'ack-check', 'path', null, {
              pathData: chk.mainD, strokeColor: '#0f172a', strokeWidth: 2.5, strokeCap: 'round', strokeJoin: 'round', fillColor: null, opacity: 0,
            }, `${prefix}-ack-check`, {
              keyframes: [
                { time: 0, properties: { opacity: 0, trimEnd: 0 } },
                { time: ackT0, properties: { opacity: 1, trimEnd: 0 } },
                { time: ackT1, properties: { opacity: 1, trimEnd: 1 }, easing: 'easeOutCubic' },
              ],
              loop: false, timeOffset: 0,
            });
          }

          element(out, slots, tag, `hl-${ni}`, 'rectangle', { x: cx, y: rowCy }, {
            width: cardW + 8, height: cardH + 8, cornerRadius: 17,
            fillColor: null, strokeColor: nc, strokeWidth: 3, opacity: 0,
          }, `${prefix}-hl-${ni}`, {
            keyframes: [
              { time: 0, properties: { opacity: 0 } },
              { time: hlStart, properties: { opacity: 0 } },
              { time: tArrive, properties: { opacity: 0.95 }, easing: 'easeOutCubic' },
              ...(hlHold > tArrive + 0.04 ? [{ time: hlHold, properties: { opacity: ni === nCount - 1 ? 0.72 : 0.28 }, easing: 'easeOutCubic' }] : []),
              ...(fhlEnd > hlHold + 0.25 ? [
                { time: round((hlHold + fhlEnd) * 0.5, 3), properties: { opacity: ni === nCount - 1 ? 0.95 : 0.44 }, easing: 'easeInOutSine' },
                { time: fhlEnd, properties: { opacity: ni === nCount - 1 ? 0.72 : 0.24 }, easing: 'easeInOutSine' },
              ] : []),
            ],
            loop: false, timeOffset: 0,
          });
        });

        for (let ni = 0; ni < nCount - 1; ni++) {
          const edgeObj = rawEdges[ni];
          const nc = String((edgeObj && typeof edgeObj === 'object' && typeof edgeObj.color === 'string' && edgeObj.color)
            ? edgeObj.color
            : (nodes[ni]!.color ?? accent));
          const xStart = round(centersX[ni]! + cardW * 0.5 + 6);
          const xEnd = round(centersX[ni + 1]! - cardW * 0.5 - 16);
          const tConn = round(tNode(ni) + 0.28, 3);

          element(out, slots, tag, `conn-${ni}`, 'line', null, {
            from: [xStart, trackY], to: [xEnd, trackY],
            strokeColor: nc, strokeWidth: 2.5, ...(useDashed ? { dashArray: [8, 6] } : {}),
          }, `${prefix}-conn-${ni}`, {
            keyframes: [
              { time: 0, properties: { trimEnd: 0 } },
              { time: tConn, properties: { trimEnd: 0 } },
              { time: round(tConn + 0.34, 3), properties: { trimEnd: 1 }, easing: 'easeOutCubic' },
            ],
            loop: false, timeOffset: 0,
          });

          const tipX = round(xEnd + 11);
          const baseArrX = round(xEnd - 2);
          element(out, slots, tag, `arr-${ni}`, 'path', null, {
            pathData: `M ${tipX} ${trackY} L ${baseArrX} ${round(trackY - 7)} L ${baseArrX} ${round(trackY + 7)} Z`,
            fillColor: nc, strokeWidth: 0, opacity: 0,
          }, `${prefix}-arr-${ni}`, {
            keyframes: [
              { time: round(tConn + 0.24, 3), properties: { opacity: 0 } },
              { time: round(tConn + 0.38, 3), properties: { opacity: 1 }, easing: 'easeOutCubic' },
            ],
            loop: false, timeOffset: 0,
          });
        }

        if (usePulse) {
          const x0 = centersX[0]!;
          const xEndRail = centersX[nCount - 1]!;
          const tickSegs: string[] = [];
          for (let tx = x0, ti = 0; tx <= xEndRail; tx += 24, ti++) {
            const halfTick = ti % 5 === 0 ? 7 : 4;
            tickSegs.push(`M ${round(tx)} ${round(railY - halfTick)} L ${round(tx)} ${round(railY + halfTick)}`);
          }
          const railSegs = [
            `M ${x0} ${railY} L ${xEndRail} ${railY}`,
            ...tickSegs,
            ...centersX.map((cxR) => `M ${cxR} ${round(rowCy + cardH * 0.5 + 4)} L ${cxR} ${railY}`),
          ];
          element(out, slots, tag, 'rail', 'path', null, {
            pathData: railSegs.join(' '), strokeColor: accent, strokeWidth: 1.5, fillColor: null, opacity: 0,
          }, `${prefix}-rail`, {
            keyframes: fadeInKfs(Math.max(0.05, tPulseStart - 0.35), 0.3, 0.24), loop: false, timeOffset: 0,
          });

          // Animate the traveling signal packet directly along the node-to-node connector path (y = trackY)
          const pulseStartX = round(centersX[0]! + cardW * 0.5 + 4);
          const pulseEndX = round(centersX[nCount - 1]! - cardW * 0.5 - 6);
          const makeTrackPulseKfs = (maxOp: number, delayS = 0) => {
            const t0 = round(Math.max(0.05, tPulseStart - 0.14 + delayS), 3);
            const kfs: Array<{ time: number; properties: Record<string, unknown>; easing?: string }> = [
              ...(t0 > 0 ? [{ time: 0, properties: { x: pulseStartX, y: trackY, opacity: 0 } }] : []),
              { time: t0, properties: { x: pulseStartX, y: trackY, opacity: 0 } },
              { time: round(tPulseStart + delayS, 3), properties: { x: pulseStartX, y: trackY, opacity: maxOp }, easing: 'easeOutCubic' },
            ];
            for (let ni = 1; ni < nCount - 1; ni++) {
              kfs.push({
                time: round(tPulseStart + pulseStep * ni + delayS, 3),
                properties: { x: centersX[ni]!, y: trackY, opacity: maxOp },
                easing: 'easeInOutSine',
              });
            }
            const tArrivalEnd = round(tPulseEnd + delayS, 3);
            kfs.push({
              time: tArrivalEnd,
              properties: { x: pulseEndX, y: trackY, opacity: maxOp },
              easing: 'easeInOutSine',
            });
            const tPhase2 = round(Math.max(tArrivalEnd + 0.4, flowHorizon), 3);
            kfs.push(
              { time: round((tArrivalEnd + tPhase2) * 0.5, 3), properties: { x: pulseEndX, y: trackY, opacity: round(maxOp * 0.6, 3), scale: 1.25 }, easing: 'easeInOutSine' },
              { time: tPhase2, properties: { x: pulseEndX, y: trackY, opacity: round(maxOp * 0.9, 3), scale: 1.0 }, easing: 'easeInOutSine' },
            );
            return kfs;
          };
          element(out, slots, tag, 'pulse-trail', 'circle', { x: pulseStartX, y: trackY }, {
            radius: 4.5, fillColor: accent, strokeWidth: 0, opacity: 0,
          }, `${prefix}-pulse-trail`, {
            keyframes: makeTrackPulseKfs(0.45, 0.08), loop: false, timeOffset: 0,
          });
          element(out, slots, tag, 'pulse-glow', 'circle', { x: pulseStartX, y: trackY }, {
            radius: 15, fillColor: matchedAlphaRadial(accent, 0.35), strokeWidth: 0, opacity: 0,
          }, `${prefix}-pulse-glow`, {
            keyframes: makeTrackPulseKfs(0.45), loop: false, timeOffset: 0,
          });
          element(out, slots, tag, 'pulse', 'circle', { x: pulseStartX, y: trackY }, {
            radius: 6, fillColor: '#ffffff', strokeColor: accent, strokeWidth: 2, opacity: 0,
          }, `${prefix}-pulse`, {
            keyframes: makeTrackPulseKfs(1), loop: false, timeOffset: 0,
          });
        }
        return;
      }
      case 'parametric_plot': {
        expandParametricPlot(out, slots, op, index, tag, props);
        return;
      }
      case 'hud_meter': {
        expandHudMeter(out, slots, op, index, tag, props);
        return;
      }
      case 'ui_transition': {
        expandUiTransition(out, slots, op, index, tag, props);
        return;
      }
      case 'hardware_panel': {
        expandHardwarePanel(out, slots, op, index, tag, props);
        return;
      }
      case 'silk_waves': {
        expandSilkWaves(out, slots, op, index, tag, props);
        return;
      }
      case 'step_cards': {
        expandStepCards(out, slots, op, index, tag, props, isDarkCanvas, hasSetBackground, canvasW, canvasH);
        return;
      }
      case 'spotlight_card': {
        const p = (op.params && typeof op.params === 'object' ? op.params : props) as Record<string, unknown>;
        expandStepCards(out, slots, { ...op, params: { ...p, layout: 'spotlight' } }, index, tag, props, isDarkCanvas, hasSetBackground, canvasW, canvasH);
        return;
      }
      case 'compare_slide': {
        const p = (op.params && typeof op.params === 'object' ? op.params : props) as Record<string, unknown>;
        expandStepCards(
          out, slots,
          { ...op, params: { ...p, layout: String(op.layout ?? p.layout ?? 'editorial_table'), _fromCompareSlide: true } },
          index, tag, props, isDarkCanvas, hasSetBackground, canvasW, canvasH,
        );
        return;
      }
      case 'geo_map': {
        expandGeoMap(out, slots, op, index, tag, props, isDarkCanvas, hasSetBackground);
        return;
      }
      case 'component': {
        expandDesignComponent(out, slots, op, index, tag, props, {
          isDarkCanvas,
          hasSetBackground,
          canvasW,
          canvasH,
        });
        return;
      }
      case 'compose_graph': {
        const ctx: ComposeGraphContext = {
          isDarkCanvas,
          hasSetBackground,
          canvasW,
          canvasH,
        };
        expandComposeGraph(out, slots, op, index, tag, props, ctx);
        hasSetBackground = ctx.hasSetBackground;
        isDarkCanvas = ctx.isDarkCanvas;
        return;
      }
      case 'emblem_reveal': {
        expandEmblemReveal(out, slots, op, index, tag, props, isDarkCanvas);
        return;
      }
      case 'reels_captions': {
        expandReelsCaptions(out, slots, op, index, tag, props, canvasW, canvasH, isDarkCanvas);
        return;
      }
      case 'gallery_frame': {
        expandGalleryFrame(out, slots, op, index, tag, props, canvasW, canvasH, isDarkCanvas);
        return;
      }
      case 'lower_third': {
        const p = (op.params && typeof op.params === 'object' ? op.params : props) as Record<string, unknown>;
        expandEmblemReveal(out, slots, { ...op, params: { ...p, layout: 'lower_third' } }, index, tag, props, isDarkCanvas);
        return;
      }
      case 'quote_card': {
        const p = (op.params && typeof op.params === 'object' ? op.params : props) as Record<string, unknown>;
        expandEmblemReveal(out, slots, { ...op, params: { ...p, layout: 'quote' } }, index, tag, props, isDarkCanvas);
        return;
      }
      case 'icon_morph': {
        expandIconMorph(out, slots, op, index, tag, props);
        return;
      }
      case 'route_map': {
        expandRouteMap(out, slots, op, index, tag, props);
        return;
      }
      case 'sequence_diagram': {
        expandSequenceDiagram(out, slots, op, index, tag, props);
        return;
      }
      case 'gear_mechanism': {
        expandGearMechanism(out, slots, op, index, tag, props);
        return;
      }
      case 'character_rig': {
        expandCharacterRig(out, slots, op, index, tag, props);
        return;
      }
      case 'grid': {
        const rows = Math.trunc(num(op.rows, 1));
        const cols = Math.trunc(num(op.cols, 1));
        if (rows < 1 || cols < 1 || rows * cols > MAX_ELEMENTS) throw new BatchMacroError(`${tag}: ${rows} × ${cols}; a grid takes 1 to ${MAX_ELEMENTS} items.`);
        const o = point(op.origin, { x: 100, y: 100 });
        const [dx, dy] = Array.isArray(op.spacing) ? [num(op.spacing[0], 50), num(op.spacing[1], 50)] : [num(op.spacing, 50), num(op.spacing, 50)];
        const prefix = String(op.name ?? `grid${index}`);
        const kfs = keyframesOf(op, tag);
        const stagger = num(op.stagger, 0.05);
        let i = 0;
        for (let row = 0; row < rows; row++) {
          for (let col = 0; col < cols; col++, i++) {
            element(out, slots, tag, `row ${row} col ${col}`, String(op.itemType ?? 'rectangle'),
              { x: o.x + col * dx, y: o.y + row * dy }, props, `${prefix}_${row}_${col}`,
              { keyframes: kfs, duration: op.duration !== undefined ? num(op.duration, 2) : undefined, loop: op.loop !== false, timeOffset: i * stagger });
          }
        }
        return;
      }
      case 'orbit': {
        const target = op.targetId;
        if (typeof target !== 'string' || !target) throw new BatchMacroError(`${tag}: name the item to orbit with targetId (an id, a name or $N).`);
        let source = op.sourceId;
        if (op.itemType !== undefined) {
          // Made here and placed by the relation, which sets its position from frame 0.
          out.push({ type: 'create', itemType: String(op.itemType), position: { x: 400, y: 300 }, properties: { ...props, ...(op.name ? { name: String(op.name) } : {}) }, _step: `${tag} item` });
          source = `$${slots.n++}`;
        }
        if (typeof source !== 'string' || !source) throw new BatchMacroError(`${tag}: name the orbiting item with sourceId, or pass itemType to make one.`);
        // phaseDegrees only: the relation's own `phase` is in RADIANS.
        const relationOptions: Record<string, number> = {};
        if (op.radius !== undefined) relationOptions.radius = num(op.radius, 0);
        if (op.speed !== undefined) relationOptions.speed = num(op.speed, 0);
        if (op.phaseDegrees !== undefined) relationOptions.phaseDegrees = num(op.phaseDegrees, 0);
        out.push({ type: 'relation', sourceId: source, targetId: target, relationType: 'orbits', relationOptions, _step: `${tag} relation` });
        return;
      }
      case 'stagger': {
        const ids = op.itemIds;
        if (!Array.isArray(ids) || !ids.length) throw new BatchMacroError(`${tag}: itemIds lists the items to stagger (ids, names or $N).`);
        const kfs = keyframesOf(op, tag);
        if (!kfs) throw new BatchMacroError(`${tag}: keyframes is the animation each item plays, offset by stagger seconds.`);
        const stagger = num(op.stagger, 0.1);
        ids.forEach((id, i) => out.push({
          type: 'keyframe_animate', itemId: String(id), keyframes: kfs,
          ...(op.duration !== undefined ? { duration: num(op.duration, 2) } : {}),
          loop: op.loop === true, timeOffset: round(i * stagger, 3), _step: `${tag} item ${i}`,
        }));
        return;
      }
      case 'patch': {
        // modify, addressed by name: the engine resolves a name, and the modify op refuses one held by several items.
        // A name with * is a pattern: every item named like it is changed (the modify op matches it in the page).
        // keyframes changes the track instead of the item: the keys are merged into the track the item has, so one
        // key's value can be replaced by giving that key alone.
        const target = op.itemId ?? op.name;
        if (typeof target !== 'string' || !target) throw new BatchMacroError(`${tag}: name the item to change with name (or itemId).`);
        const kfs = keyframesOf(op, tag);
        const hasProps = Object.keys(props).length > 0 || op.position !== undefined;
        if (!kfs && !hasProps) throw new BatchMacroError(`${tag}: give properties (what to change on the item) or keyframes (keys to merge into its track).`);
        if (kfs && target.includes('*')) throw new BatchMacroError(`${tag}: keyframes go to one item; ${JSON.stringify(target)} is a name pattern. Patch each item's track by its own name, or change properties across the pattern.`);
        if (hasProps) out.push({ type: 'modify', itemId: target, properties: props, ...(op.position !== undefined ? { position: op.position } : {}), _step: tag });
        if (kfs) out.push({ type: 'keyframe_animate', itemId: target, keyframes: kfs, append: true, _step: `${tag} keyframes` });
        return;
      }
      case 'create_many': {
        // A key the op would drop is refused here: BATCH_OP_READS lists generated-code ops, and this one has no code.
        const extra = Object.keys(op).filter((k) => !CREATE_MANY_KEYS.has(k));
        if (extra.length) throw new BatchMacroError(`${tag}: ${extra.join(', ')} is not read here. What every item shares goes in properties; what one item has goes on that item.`);
        if (op.duration !== undefined && (typeof op.duration !== 'number' || !Number.isFinite(op.duration) || op.duration <= 0)) {
          throw new BatchMacroError(`${tag}: duration must be a positive number of seconds.`);
        }
        if (op.loop !== undefined && typeof op.loop !== 'boolean') throw new BatchMacroError(`${tag}: loop must be true or false.`);
        if (op.easing !== undefined && typeof op.easing !== 'string') throw new BatchMacroError(`${tag}: easing must be an easing name.`);
        const items = op.items;
        if (!Array.isArray(items) || !items.length) throw new BatchMacroError(`${tag}: items lists the items: [x, y], [x, y, vx, vy], or {x, y, …what differs}.`);
        let moving = 0;
        items.forEach((item, i) => {
          const parts = manyItemParts(op, item);
          if (!parts) throw new BatchMacroError(`${tag}: items[${i}] must be [x, y], [x, y, vx, vy], or {x, y, …what differs}.`);
          if (parts.badArrayLen) throw new BatchMacroError(`${tag}: items[${i}] array must be [x, y] or [x, y, vx, vy].`);
          // An option with nothing to apply to is refused, as any other key this op does not read.
          if (parts.unread?.length) throw new BatchMacroError(`${tag}: items[${i}] has ${parts.unread.join(', ')} and no motion: ${parts.unread.length > 1 ? 'they time' : 'it times'} vx / vy, keys or keyframes on the same item.`);
          const at = finitePoint(parts.position);
          // A still line placed by its endpoints (x1/y1/x2/y2 or from/to) needs no position, as on a single create.
          const lineByEnds = parts.itemType === 'line' && !parts.motion
            && (['x1', 'y1', 'x2', 'y2'].every((k) => typeof parts.properties[k] === 'number') || (parts.properties.from !== undefined && parts.properties.to !== undefined));
          if (!at && !lineByEnds) throw new BatchMacroError(`${tag}: items[${i}] has no position: give [x, y], [x, y, vx, vy], x and y, or position.`);
          if (typeof parts.itemType !== 'string' || !parts.itemType) throw new BatchMacroError(`${tag}: items[${i}] has no type: give itemType on the op or on the item.`);
          const rawItemName = item && typeof item === 'object' && !Array.isArray(item)
            ? (item as Record<string, unknown>).name
            : undefined;
          const named = parts.properties.name === undefined && op.name !== undefined
            ? { ...parts.properties, name: `${String(op.name)}-${i}` }
            : (items.length > 1 && op.name === undefined && typeof parts.properties.name === 'string' && parts.properties.name && rawItemName === undefined
              ? { ...parts.properties, name: `${parts.properties.name}-${i}` }
              : parts.properties);
          const slot = slots.n++;
          out.push({ type: 'create', itemType: parts.itemType, ...(at ? { position: at } : {}), properties: named, _step: `${tag} items[${i}]` });

          const m = parts.motion;
          if (!m || !at) return; // a line placed by its endpoints has no motion (checked above)
          moving++;
          if (m.loop !== undefined && typeof m.loop !== 'boolean') throw new BatchMacroError(`${tag}: items[${i}] loop must be true or false.`);
          if (m.easing !== undefined && typeof m.easing !== 'string') throw new BatchMacroError(`${tag}: items[${i}] easing must be an easing name.`);
          const itemDur = m.duration ?? op.duration;
          if (itemDur !== undefined && (typeof itemDur !== 'number' || !Number.isFinite(itemDur) || itemDur <= 0)) {
            throw new BatchMacroError(`${tag}: items[${i}] duration must be a positive number of seconds.`);
          }
          if (m.vx !== undefined || m.vy !== undefined) {
            if (m.keys !== undefined || m.keyframes !== undefined) {
              throw new BatchMacroError(`${tag}: items[${i}] cannot pass both vx/vy and keys/keyframes.`);
            }
            const vx = m.vx ?? 0;
            const vy = m.vy ?? 0;
            if (typeof vx !== 'number' || !Number.isFinite(vx) || typeof vy !== 'number' || !Number.isFinite(vy)) {
              throw new BatchMacroError(`${tag}: items[${i}] vx and vy must be finite numbers.`);
            }
            if (itemDur === undefined) {
              throw new BatchMacroError(`${tag}: items[${i}] needs a positive duration (on create_many or the item) to animate vx/vy.`);
            }
            const end = { x: round(at.x + vx * itemDur), y: round(at.y + vy * itemDur) };
            if (!Number.isFinite(end.x) || !Number.isFinite(end.y)) throw new BatchMacroError(`${tag}: items[${i}] vx / vy over ${itemDur} s ends at no finite position.`);
            const easing = m.easing ?? op.easing ?? 'linear';
            const loop = m.loop ?? op.loop ?? false;
            out.push(withKeyColumns({
              type: 'keyframe_animate',
              itemId: `$${slot}`,
              keys: { time: [0, itemDur], x: [at.x, end.x], y: [at.y, end.y], easing },
              duration: itemDur,
              loop,
              _step: `${tag} items[${i}] motion`,
            }, `${tag} items[${i}]`));
            return;
          }
          if (m.keys !== undefined || m.keyframes !== undefined) {
            if (m.keys !== undefined && m.keyframes !== undefined) throw new BatchMacroError(`${tag}: items[${i}]: pass keys or keyframes, not both.`);
            const ease = m.easing ?? op.easing;
            const keysObj = m.keys && typeof m.keys === 'object' && !Array.isArray(m.keys) && (m.keys as Record<string, unknown>).easing === undefined && ease !== undefined
              ? { ...(m.keys as Record<string, unknown>), easing: ease }
              : m.keys;
            out.push(withKeyColumns({
              type: 'keyframe_animate',
              itemId: `$${slot}`,
              // The default easing reaches keyframes as it reaches keys: every key that names none of its own.
              ...(keysObj !== undefined ? { keys: keysObj } : { keyframes: ease !== undefined && Array.isArray(m.keyframes)
                ? m.keyframes.map((k) => (k && typeof k === 'object' && !Array.isArray(k) && (k as Record<string, unknown>).easing === undefined ? { ...(k as Record<string, unknown>), easing: ease } : k))
                : m.keyframes }),
              ...(itemDur !== undefined ? { duration: itemDur } : {}),
              ...(m.loop !== undefined || op.loop !== undefined ? { loop: m.loop ?? op.loop } : {}),
              _step: `${tag} items[${i}] motion`,
            }, `${tag} items[${i}]`));
          }
        });
        if (!moving) {
          const idle = ['duration', 'easing', 'loop'].filter((k) => op[k] !== undefined);
          if (idle.length) throw new BatchMacroError(`${tag}: ${idle.join(', ')} ${idle.length > 1 ? 'time' : 'times'} the items' motion, and no item moves. Give an item [x, y, vx, vy], vx / vy, keys or keyframes.`);
        }
        return;
      }
      case 'keyframe_animate': {
        const kwOp = withKeyframeDefaults(op, tag);
        userKeyframeOps.add(kwOp);
        out.push(kwOp);
        return;
      }
      default: {
        // A group or media import makes an item, so it takes a $N slot as a create does.
        const createsItem =
          op.type === 'create' ||
          op.type === 'group' ||
          op.type === 'import_image' ||
          op.type === 'import_svg' ||
          op.type === 'import_video' ||
          (op.type === 'media' && (op.action === undefined || op.action === 'upload_video'));
        const itemSlot = createsItem ? slots.n++ : -1;
        const rawProps = op.properties && typeof op.properties === 'object' && !Array.isArray(op.properties)
          ? (op.properties as Record<string, unknown>)
          : null;
        const opRec = op as Record<string, unknown>;
        const rawAttach = op.type === 'create'
          ? (op.attachTo ?? opRec['attach_to'] ?? rawProps?.attachTo ?? rawProps?.attach_to)
          : undefined;

        if (rawAttach !== undefined && itemSlot >= 0) {
          const cleanOp: Op = { ...op };
          delete cleanOp.attachTo;
          delete cleanOp.attach_to;
          const cleanProps = rawProps ? { ...rawProps } : {};
          delete cleanProps.attachTo;
          delete cleanProps.attach_to;

          let targetRef = '';
          let explicitOffset: [number, number] | undefined;
          let inheritRot = true;
          let pivotPt: Pt | undefined;

          if (typeof rawAttach === 'string' && rawAttach.trim()) {
            targetRef = rawAttach.trim();
          } else if (rawAttach && typeof rawAttach === 'object' && !Array.isArray(rawAttach)) {
            const spec = rawAttach as Record<string, unknown>;
            if (typeof spec.target === 'string' && spec.target.trim()) {
              targetRef = spec.target.trim();
            } else if (typeof spec.targetId === 'string' && spec.targetId.trim()) {
              targetRef = spec.targetId.trim();
            }
            if (Array.isArray(spec.offset) && spec.offset.length >= 2) {
              const ox = Number(spec.offset[0]);
              const oy = Number(spec.offset[1]);
              if (Number.isFinite(ox) && Number.isFinite(oy)) explicitOffset = [ox, oy];
            } else if (spec.offset && typeof spec.offset === 'object') {
              const oRec = spec.offset as Record<string, unknown>;
              const ox = Number(oRec.x);
              const oy = Number(oRec.y);
              if (Number.isFinite(ox) && Number.isFinite(oy)) explicitOffset = [ox, oy];
            }
            if (typeof spec.inherit_rotation === 'boolean') inheritRot = spec.inherit_rotation;
            else if (typeof spec.inheritRotation === 'boolean') inheritRot = spec.inheritRotation;
            if (typeof spec.pivot === 'string' && spec.pivot.trim() && cleanProps.anchor === undefined) {
              cleanProps.anchor = spec.pivot.trim();
            } else if (Array.isArray(spec.pivot) && spec.pivot.length >= 2) {
              const px = Number(spec.pivot[0]);
              const py = Number(spec.pivot[1]);
              if (Number.isFinite(px) && Number.isFinite(py)) pivotPt = { x: px, y: py };
            }
          }

          if (Object.keys(cleanProps).length > 0 || rawProps !== null) {
            cleanOp.properties = cleanProps;
          }
          out.push(cleanOp);

          if (targetRef) {
            const childName = typeof cleanProps.name === 'string' && cleanProps.name
              ? cleanProps.name
              : (typeof cleanOp.name === 'string' && cleanOp.name ? cleanOp.name : undefined);
            const sourceRef = childName || `$${itemSlot}`;
            const childPosRaw = cleanOp.position ?? (cleanProps.x !== undefined && cleanProps.y !== undefined ? { x: cleanProps.x, y: cleanProps.y } : undefined);
            const childPos = childPosRaw !== undefined ? finitePoint(childPosRaw) ?? null : null;
            const relOp: Op = {
              type: 'relation',
              sourceId: sourceRef,
              targetId: targetRef,
              relationType: 'attached_to',
              relationOptions: {
                offset: explicitOffset ?? [0, 0],
                inherit_rotation: inheritRot,
              },
              _step: `${tag} attachTo`,
            };
            out.push(relOp);
            pendingAttachments.push({
              childSlot: `$${itemSlot}`,
              sourceRef,
              childPos,
              targetRef,
              explicitOffset,
              pivotPt,
              relOp,
            });
          }
        } else {
          out.push(op);
        }
      }
    }
  });
  const seedByRef = new Map<string, Record<string, unknown>>();
  let createIdx = 0;
  for (const op of out) {
    if (
      op.type === 'create' ||
      op.type === 'group' ||
      op.type === 'import_image' ||
      op.type === 'import_svg' ||
      op.type === 'import_video' ||
      (op.type === 'media' && (op.action === undefined || op.action === 'upload_video'))
    ) {
      const pObj = op.properties && typeof op.properties === 'object' ? (op.properties as Record<string, unknown>) : {};
      const posPt = point(op.position, { x: 0, y: 0 });
      const seed = { ...pObj, ...(op.name !== undefined ? { name: op.name } : {}), ...(op.position !== undefined ? { x: posPt.x, y: posPt.y } : {}) };
      seedByRef.set(`$${createIdx}`, seed);
      if (typeof seed.name === 'string' && seed.name) seedByRef.set(seed.name, seed);
      if (typeof pObj.id === 'string' && pObj.id) seedByRef.set(pObj.id, seed);
      createIdx++;
    } else if (op.type === 'keyframe_animate' && Array.isArray(op.keyframes) && !userKeyframeOps.has(op)) {
      const seed = typeof op.itemId === 'string' ? seedByRef.get(op.itemId) : undefined;
      op.keyframes = fillKeyframePropertyGaps(op.keyframes, seed);
    }
  }
  for (const pa of pendingAttachments) {
    if (pa.explicitOffset) continue;
    const tSeed = seedByRef.get(pa.targetRef);
    const tx = typeof tSeed?.x === 'number' ? tSeed.x : undefined;
    const ty = typeof tSeed?.y === 'number' ? tSeed.y : undefined;
    const refPt = pa.childPos ?? pa.pivotPt;
    if (refPt && tx !== undefined && ty !== undefined) {
      const opts = pa.relOp.relationOptions as Record<string, unknown>;
      opts.offset = [round(refPt.x - tx), round(refPt.y - ty)];
    }
  }
  return out;
}

/** True when any op is a macro, so the handler can say the batch was expanded. */
export function hasBatchMacros(ops: readonly Op[]): boolean {
  return ops.some((op) => op.attachTo !== undefined || (op as Record<string, unknown>)['attach_to'] !== undefined || [
    'ring', 'grid', 'orbit', 'stagger', 'patch', 'create_many',
    'kpi_card', 'chart', 'wordmark', 'ridge_layer', 'flow_diagram',
    'parametric_plot', 'hud_meter', 'ui_transition', 'hardware_panel',
    'step_cards', 'emblem_reveal', 'lower_third', 'quote_card', 'spotlight_card', 'compare_slide', 'reels_captions', 'gallery_frame', 'icon_morph', 'route_map', 'geo_map', 'sequence_diagram', 'gear_mechanism', 'character_rig', 'silk_waves',
    'compose_graph', 'component',
  ].includes(String(op.type)));
}

/**
 * What the vocabulary and typo preflights read: every create_many item as the create it will be, so an item gets the
 * check a create gets, and the path each entry came from. A malformed item is left for the expansion to refuse.
 */
export function batchPreflightView(ops: readonly Op[]): { ops: Op[]; paths: string[] } {
  const view: Op[] = [];
  const paths: string[] = [];
  ops.forEach((op, i) => {
    if (op.type !== 'create_many' || !Array.isArray(op.items)) { view.push(op); paths.push(`operations[${i}]`); return; }
    op.items.forEach((item, j) => {
      const parts = manyItemParts(op, item);
      if (!parts) return;
      view.push({ type: 'create', itemType: parts.itemType, properties: parts.properties });
      paths.push(`operations[${i}].items[${j}]`);
    });
  });
  return { ops: view, paths };
}
