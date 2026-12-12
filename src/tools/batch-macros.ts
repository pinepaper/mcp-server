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
  const h3 = /^#([0-9a-f]{3})$/i.exec(raw.trim());
  const h6 = /^#([0-9a-f]{6})$/i.exec(raw.trim());
  const hex = h6 ? h6[1]! : h3 ? h3[1]!.split('').map((c) => c + c).join('') : null;
  if (!hex) return 0.9;
  const r = parseInt(hex.slice(0, 2), 16) / 255;
  const g = parseInt(hex.slice(2, 4), 16) / 255;
  const b = parseInt(hex.slice(4, 6), 16) / 255;
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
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
  return { ...rest, keyframes: expandKeyColumns(keys, tag) } as unknown as T;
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
    out.push({
      type: 'keyframe_animate', itemId: `$${slot}`, keyframes: anim.keyframes,
      ...(anim.duration !== undefined ? { duration: anim.duration } : {}),
      loop: anim.loop, timeOffset: round(anim.timeOffset, 3), _step: `${macro} ${label} keyframes`,
    });
  }
}

const SELF_ANIM_MACROS = new Set(['kpi_card', 'chart', 'wordmark', 'flow_diagram']);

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

/**
 * The ops with every macro expanded. Ops that are not macros pass through
 * untouched; a malformed macro throws BatchMacroError naming the op.
 */
export function expandBatchMacros(ops: readonly Op[]): Op[] {
  const reconciled = reconcileMacroTimelines(ops);
  const hasDashboard = reconciled.some((o) => o.type === 'kpi_card' || o.type === 'chart' || o.type === 'flow_diagram');
  const hasLandscape = reconciled.some((o) => o.type === 'ridge_layer');
  const out: Op[] = [];
  const slots = { n: 0 };
  reconciled.forEach((op, index) => {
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
        const bg = String(p.bg ?? p.backgroundColor ?? '#0f172a');
        const border = String(p.border ?? p.borderColor ?? 'rgba(255,255,255,0.12)');
        const accent = String(p.accent ?? p.accentColor ?? '#22d3ee');
        const valueColor = String(p.valueColor ?? '#f8fafc');
        const labelColor = String(p.labelColor ?? '#94a3b8');
        const radius = num(p.radius ?? p.cornerRadius, 14);
        const at = num(p.at, 0.15);
        const dur = Math.min(1.8, Math.max(0.2, num(op.duration ?? p.duration, 1.3)));

        // 1. Bento card + top 1px specular hairline
        element(out, slots, tag, 'card', 'rectangle', tl, {
          width: w, height: h, cornerRadius: radius, anchor: 'top-left',
          fillColor: bg, strokeColor: border, strokeWidth: 1, opacity: 0,
        }, `${prefix}-card`, {
          keyframes: [{ time: 0, properties: { opacity: 0 } }, { time: round(at + 0.35), properties: { opacity: 1 }, easing: 'easeOutCubic' }],
          loop: false, timeOffset: 0,
        });
        element(out, slots, tag, 'specular', 'rectangle', { x: tl.x + radius, y: tl.y + 1 }, {
          width: Math.max(20, w - radius * 2), height: 1, anchor: 'top-left',
          fillColor: String(p.specularColor ?? 'rgba(255,255,255,0.20)'), opacity: 0,
        }, `${prefix}-spec`, {
          keyframes: [{ time: 0, properties: { opacity: 0 } }, { time: round(at + 0.35), properties: { opacity: 1 }, easing: 'easeOutCubic' }],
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
        const autoUnit = rawUnit ? (/^[A-Za-z]/.test(rawUnit) ? ` ${rawUnit}` : rawUnit) : '';
        const suf = typeof p.suffix === 'string' ? p.suffix : autoUnit;
        const valProps: Record<string, unknown> = {
          content: typeof p.displayText === 'string'
            ? p.displayText
            : hasNum
              ? `${pre}${Number(p.value).toFixed(dec)}${suf}`
              : String(p.value ?? ''),
          fontSize: valSize, fontWeight: 'bold', color: valueColor,
          anchor: 'top-left', justification: 'left', tabularFigures: true, opacity: 0, ...fontOpt,
          ...(hasNum ? {
            counter: {
              from: num(p.startValue, 0), to: Number(p.value), decimals: dec,
              ...(pre ? { prefix: pre } : {}), ...(suf ? { suffix: suf } : {}),
              start: round(at + 0.08), duration: dur, easing: 'easeOutCubic', tabular: true,
            },
          } : {}),
        };
        element(out, slots, tag, 'value', 'text', { x: tl.x + padX, y: valY }, valProps, `${prefix}-val`, {
          keyframes: [{ time: round(at), properties: { opacity: 0 } }, { time: round(at + 0.3), properties: { opacity: 1 }, easing: 'easeOutCubic' }],
          loop: false, timeOffset: 0,
        });

        const rawBadge = p.badge ?? p.delta ?? p.change;
        if (typeof rawBadge === 'string' && rawBadge) {
          const bTrim = rawBadge.trim();
          const isPos = /^[+▲↑]/.test(bTrim);
          const isNeg = /^[-▼↓]/.test(bTrim);
          const bAccent = String(p.badgeColor ?? (isPos ? '#10b981' : isNeg ? '#f43f5e' : accent));
          const bFill = String(p.badgeBg ?? (isPos ? 'rgba(16,185,129,0.14)' : isNeg ? 'rgba(244,63,94,0.14)' : 'rgba(34,211,238,0.14)'));
          const bw = Math.max(76, bTrim.length * 8.5 + 18);
          const by = valY + valSize + 10;
          element(out, slots, tag, 'badge-bg', 'rectangle', { x: tl.x + padX, y: by }, {
            width: bw, height: 24, cornerRadius: 6, anchor: 'top-left',
            fillColor: bFill,
            strokeColor: String(p.badgeBorder ?? bAccent), strokeWidth: 1, opacity: 0,
          }, `${prefix}-badge-bg`, {
            keyframes: [{ time: round(at + 0.15), properties: { opacity: 0 } }, { time: round(at + 0.45), properties: { opacity: 1 }, easing: 'easeOutCubic' }],
            loop: false, timeOffset: 0,
          });
          element(out, slots, tag, 'badge-txt', 'text', { x: tl.x + padX + 9, y: by + 5 }, {
            content: rawBadge, fontSize: 12, fontWeight: 'bold', color: bAccent,
            anchor: 'top-left', justification: 'left', opacity: 0, ...fontOpt,
          }, `${prefix}-badge-txt`, {
            keyframes: [{ time: round(at + 0.15), properties: { opacity: 0 } }, { time: round(at + 0.45), properties: { opacity: 1 }, easing: 'easeOutCubic' }],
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
          element(out, slots, tag, 'ring-track', 'circle', { x: cx, y: cy }, {
            radius: vr, fillColor: null, strokeColor: String(viz.trackColor ?? 'rgba(255,255,255,0.12)'), strokeWidth: sw, opacity: 0,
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
          element(out, slots, tag, 'ring-arc', 'path', null, {
            segments: arcPts, closed: false, smooth: true,
            strokeColor: String(viz.color ?? accent), strokeWidth: sw, strokeCap: 'round',
          }, `${prefix}-ring-arc`, {
            keyframes: [
              { time: 0, properties: { trimEnd: 0 } },
              { time: round(at + 0.1), properties: { trimEnd: 0 } },
              { time: round(at + 0.1 + dur), properties: { trimEnd: 1 }, easing: 'easeOutCubic' },
            ],
            loop: false, timeOffset: 0,
          });
          const centerTxt = typeof viz.centerText === 'string' ? viz.centerText : `${pct}%`;
          element(out, slots, tag, 'ring-center', 'text', { x: cx, y: cy }, {
            content: centerTxt, fontSize: Math.max(11, Math.round(vr * 0.42)), fontWeight: 'bold', color: valueColor, justification: 'center', opacity: 0, ...fontOpt,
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
        } else if (viz && viz.type === 'bars' && Array.isArray(viz.values)) {
          if (viz.values.length > MACRO_MAX_POINTS) throw new BatchMacroError(`${tag}: viz.values has ${viz.values.length} bars; a kpi_card takes up to ${MACRO_MAX_POINTS}.`);
          const vals = (viz.values as unknown[]).map((v) => num(v, 0));
          const maxV = Math.max(1e-6, ...vals);
          const barGap = 6;
          const bw = Math.max(6, Math.min(26, ((w - padX * 2) - barGap * (vals.length - 1)) / Math.max(1, vals.length)));
          const maxH = num(viz.maxHeight, 44);
          const bx0 = tl.x + padX;
          const byBase = tl.y + h - padY;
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
        } else if (viz && viz.type === 'sparkline' && Array.isArray(viz.values) && viz.values.length >= 2) {
          if (viz.values.length > MACRO_MAX_POINTS) throw new BatchMacroError(`${tag}: viz.values has ${viz.values.length} points; a sparkline takes up to ${MACRO_MAX_POINTS}.`);
          const vals = (viz.values as unknown[]).map((v) => num(v, 0));
          const vMin = Math.min(...vals);
          const vMax = Math.max(...vals);
          const span = Math.max(1e-6, vMax - vMin);
          const sx0 = tl.x + padX;
          const sxW = Math.max(40, w - padX * 2);
          const syH = Math.max(18, num(viz.height, 34));
          const syBot = tl.y + h - padY;
          const sCol = String(viz.color ?? accent);
          element(out, slots, tag, 'spark-base', 'line', null, {
            from: [round(sx0), round(syBot)], to: [round(sx0 + sxW), round(syBot)],
            strokeColor: 'rgba(255,255,255,0.10)', strokeWidth: 1, opacity: 0,
          }, `${prefix}-spark-base`, {
            keyframes: [{ time: round(at), properties: { opacity: 0 } }, { time: round(at + 0.3), properties: { opacity: 1 } }],
            loop: false, timeOffset: 0,
          });
          const rawPts = vals.map((v, si) => [
            round(sx0 + (sxW * si) / (vals.length - 1)),
            round(syBot - ((v - vMin) / span) * (syH - 4) - 2),
          ]);
          const smoothPts = catmullRomPoints(rawPts, 4);
          element(out, slots, tag, 'spark-line', 'path', null, {
            segments: smoothPts, closed: false, smooth: false,
            strokeColor: sCol, strokeWidth: num(viz.strokeWidth, 2.5), strokeCap: 'round',
          }, `${prefix}-spark-line`, {
            keyframes: [
              { time: 0, properties: { trimEnd: 0 } },
              { time: round(at + 0.1), properties: { trimEnd: 0 } },
              { time: round(at + 0.1 + dur), properties: { trimEnd: 1 }, easing: 'easeOutCubic' },
            ],
            loop: false, timeOffset: 0,
          });
          const lastPt = rawPts[rawPts.length - 1]!;
          element(out, slots, tag, 'spark-dot', 'circle', { x: lastPt[0]!, y: lastPt[1]! }, {
            radius: 4, fillColor: sCol, strokeColor: valueColor, strokeWidth: 1.5, opacity: 0,
          }, `${prefix}-spark-dot`, {
            keyframes: [{ time: round(at + dur * 0.85), properties: { opacity: 0 } }, { time: round(at + 0.1 + dur), properties: { opacity: 1 }, easing: 'easeOutBack' }],
            loop: false, timeOffset: 0,
          });
        } else if (viz && viz.type === 'progress') {
          const pct = viz.percent !== undefined
            ? Math.max(0, Math.min(100, num(viz.percent, 75)))
            : (num(viz.total, 0) > 0 ? Math.max(0, Math.min(100, (num(viz.active, 0) / num(viz.total, 1)) * 100)) : 75);
          const px0 = tl.x + padX;
          const pw = Math.max(40, w - padX * 2);
          const py = tl.y + h - padY - 6;
          const pCol = String(viz.color ?? accent);
          const pSw = num(viz.strokeWidth, 8);
          element(out, slots, tag, 'prog-track', 'line', null, {
            from: [round(px0), round(py)], to: [round(px0 + pw), round(py)],
            strokeColor: String(viz.trackColor ?? 'rgba(255,255,255,0.14)'), strokeWidth: pSw, strokeCap: 'round', opacity: 0,
          }, `${prefix}-prog-track`, {
            keyframes: [{ time: round(at), properties: { opacity: 0 } }, { time: round(at + 0.3), properties: { opacity: 1 }, easing: 'easeOutCubic' }],
            loop: false, timeOffset: 0,
          });
          element(out, slots, tag, 'prog-fill', 'line', null, {
            from: [round(px0), round(py)], to: [round(px0 + Math.max(4, (pw * pct) / 100)), round(py)],
            strokeColor: pCol, strokeWidth: pSw, strokeCap: 'round',
          }, `${prefix}-prog-fill`, {
            keyframes: [
              { time: 0, properties: { trimEnd: 0 } },
              { time: round(at + 0.12), properties: { trimEnd: 0 } },
              { time: round(at + 0.12 + dur), properties: { trimEnd: 1 }, easing: 'easeOutCubic' },
            ],
            loop: false, timeOffset: 0,
          });
          if (typeof viz.label === 'string' && viz.label) {
            element(out, slots, tag, 'prog-lbl', 'text', { x: px0, y: py - 18 }, {
              content: viz.label, fontSize: 11, color: labelColor, anchor: 'top-left', justification: 'left', opacity: 0, ...fontOpt,
            }, `${prefix}-prog-lbl`, {
              keyframes: [{ time: round(at + 0.2), properties: { opacity: 0 } }, { time: round(at + 0.55), properties: { opacity: 1 } }],
              loop: false, timeOffset: 0,
            });
          }
        }
        return;
      }
      case 'chart': {
        const tl = point(op.position, { x: 60, y: 340 });
        const w = Math.max(280, num(op.width, 760));
        const h = Math.max(180, num(op.height, 320));
        const p = (op.params && typeof op.params === 'object' ? op.params : props) as Record<string, unknown>;
        const prefix = String(op.name ?? p.name ?? `chart${index}`);
        const bg = String(p.bg ?? p.backgroundColor ?? '#0f172a');
        const border = String(p.border ?? p.borderColor ?? 'rgba(255,255,255,0.12)');
        const gridColor = String(p.gridColor ?? 'rgba(255,255,255,0.08)');
        const textColor = String(p.textColor ?? '#94a3b8');
        const titleColor = String(p.titleColor ?? '#f8fafc');
        const radius = num(p.radius ?? p.cornerRadius, 14);
        const at = num(p.at, 0.25);
        const dur = Math.min(1.8, Math.max(0.3, num(op.duration ?? p.duration, 1.5)));
        const seriesList = Array.isArray(p.series) ? (p.series as Array<Record<string, unknown>>) : [];
        if (seriesList.length > MACRO_MAX_SERIES) throw new BatchMacroError(`${tag}: ${seriesList.length} series; a chart takes up to ${MACRO_MAX_SERIES}.`);
        seriesList.forEach((s, si) => {
          if (!s || typeof s !== 'object' || Array.isArray(s)) throw new BatchMacroError(`${tag}: series[${si}] is ${s === null ? 'null' : typeof s}; each series is an object such as { name, values: [..], color }.`);
          if (Array.isArray(s.values) && s.values.length > MACRO_MAX_POINTS) throw new BatchMacroError(`${tag}: series[${si}].values has ${s.values.length} points; a chart takes up to ${MACRO_MAX_POINTS} per series.`);
        });
        if (Array.isArray(p.xLabels) && p.xLabels.length > MACRO_MAX_LABELS) throw new BatchMacroError(`${tag}: ${p.xLabels.length} xLabels; a chart takes up to ${MACRO_MAX_LABELS}.`);

        element(out, slots, tag, 'card', 'rectangle', tl, {
          width: w, height: h, cornerRadius: radius, anchor: 'top-left',
          fillColor: bg, strokeColor: border, strokeWidth: 1, opacity: 0,
        }, `${prefix}-card`, {
          keyframes: [{ time: 0, properties: { opacity: 0 } }, { time: round(at + 0.3), properties: { opacity: 1 }, easing: 'easeOutCubic' }],
          loop: false, timeOffset: 0,
        });
        element(out, slots, tag, 'spec', 'rectangle', { x: tl.x + radius, y: tl.y + 1 }, {
          width: Math.max(20, w - radius * 2), height: 1, anchor: 'top-left',
          fillColor: String(p.specularColor ?? 'rgba(255,255,255,0.20)'), opacity: 0,
        }, `${prefix}-spec`, {
          keyframes: [{ time: 0, properties: { opacity: 0 } }, { time: round(at + 0.3), properties: { opacity: 1 }, easing: 'easeOutCubic' }],
          loop: false, timeOffset: 0,
        });

        const fontOpt = typeof p.fontFamily === 'string' && p.fontFamily ? { fontFamily: p.fontFamily } : {};
        const padL = num(p.padLeft, 58), padR = num(p.padRight, 28);
        const padT = num(p.padTop, 56), padB = num(p.padBottom, 42);
        const px = tl.x + padL, py = tl.y + padT, pw = Math.max(80, w - padL - padR), ph = Math.max(60, h - padT - padB);

        if (typeof p.title === 'string' && p.title) {
          element(out, slots, tag, 'title', 'text', { x: tl.x + 22, y: tl.y + 18 }, {
            content: p.title, fontSize: num(p.titleFontSize, 16), fontWeight: 'bold', color: titleColor,
            anchor: 'top-left', justification: 'left', opacity: 0, ...fontOpt,
          }, `${prefix}-title`, {
            keyframes: [{ time: round(at), properties: { opacity: 0 } }, { time: round(at + 0.3), properties: { opacity: 1 }, easing: 'easeOutCubic' }],
            loop: false, timeOffset: 0,
          });
        }

        const allVals = seriesList.flatMap((s) => Array.isArray(s.values) ? (s.values as unknown[]).map((v) => num(v, 0)) : []);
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
          element(out, slots, tag, `ylabel-${gi}`, 'text', { x: round(px - 10), y: round(gy - 6) }, {
            content: `${yVal.toFixed(yDecimals)}${typeof p.yUnit === 'string' ? p.yUnit : ''}`,
            fontSize: 11, color: textColor, anchor: 'top-right', justification: 'right', tabularFigures: true, opacity: 0, ...fontOpt,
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
              content: String(lbl), fontSize: 11, color: textColor, justification: 'center', opacity: 0, ...fontOpt,
            }, `${prefix}-xlabel-${xi}`, {
              keyframes: [{ time: round(at), properties: { opacity: 0 } }, { time: round(at + 0.25), properties: { opacity: 1 } }],
              loop: false, timeOffset: 0,
            });
          });
        }

        // Top-right series legend + curve/area emission
        let legX = tl.x + w - 24;
        seriesList.forEach((s, si) => {
          const vals = Array.isArray(s.values) ? (s.values as unknown[]).map((v) => num(v, 0)) : [];
          if (vals.length < 2) return;
          const sCol = String(s.color ?? '#22d3ee');
          const sAt = num(s.at, at + 0.15 + si * 0.15);
          const sDur = Math.max(0.2, num(s.duration, dur));
          const pts = vals.map((v, vi) => [
            round(px + (pw * vi) / (vals.length - 1)),
            round(py + ph * (1 - Math.max(0, Math.min(1, (v - yMin) / spanY)))),
          ]);
          const smoothCurve = s.smooth !== false ? catmullRomPoints(pts) : pts;
          if (s.fill) {
            const fillA = Math.max(0.05, Math.min(0.6, num(s.fillOpacity, 0.26)));
            const gradFill = /^#[0-9a-f]{6}$/i.test(sCol)
              ? `linear(180deg, rgba(${parseInt(sCol.slice(1, 3), 16)},${parseInt(sCol.slice(3, 5), 16)},${parseInt(sCol.slice(5, 7), 16)},${fillA}), rgba(${parseInt(sCol.slice(1, 3), 16)},${parseInt(sCol.slice(3, 5), 16)},${parseInt(sCol.slice(5, 7), 16)},0))`
              : sCol;
            const areaSegs = [...smoothCurve, [round(px + pw), round(py + ph)], [round(px), round(py + ph)]];
            element(out, slots, tag, `area-${si}`, 'path', null, {
              segments: areaSegs, closed: true, smooth: false, fillColor: gradFill, strokeWidth: 0, opacity: 0,
            }, `${prefix}-area-${si}`, {
              keyframes: [{ time: round(sAt + 0.15), properties: { opacity: 0 } }, { time: round(sAt + sDur * 0.85), properties: { opacity: 1 }, easing: 'easeOutCubic' }],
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
          if (typeof s.name === 'string' && s.name) {
            const lw = s.name.length * 6.8 + 18;
            legX -= lw;
            element(out, slots, tag, `leg-txt-${si}`, 'text', { x: round(legX + 14), y: tl.y + 20 }, {
              content: s.name, fontSize: 11, color: sCol, anchor: 'top-left', justification: 'left', opacity: 0, ...fontOpt,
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
            element(out, slots, tag, `end-dot-${si}`, 'circle', { x: anchorPt[0], y: anchorPt[1] }, {
              radius: 5, fillColor: sCol, strokeColor: titleColor, strokeWidth: 2, opacity: 0,
            }, `${prefix}-dot-${si}`, {
              keyframes: [{ time: round(Math.max(0.05, tPop - 0.15)), properties: { opacity: 0 } }, { time: tPop, properties: { opacity: 1 }, easing: 'easeOutBack' }],
              loop: false, timeOffset: 0,
            });
            // endpointBadge/peakBadge: true labels the anchored value as the y axis does; a string or number is shown as given.
            const anchorVal = vals.length ? vals[targetIdx]! : 0;
            const bTxt = badgeSpec === true
              ? `${anchorVal.toFixed(yDecimals)}${typeof p.yUnit === 'string' ? p.yUnit : ''}`
              : String(badgeSpec);
            const bw = Math.max(54, bTxt.length * 7.2 + 14);
            const pillY = Math.max(round(py + 2), round(anchorPt[1] - 28));
            const pillX = looksLikePeak
              ? Math.max(round(px + 4), Math.min(round(px + pw - bw - 4), round(anchorPt[0] - bw / 2)))
              : round(anchorPt[0] - bw - 8);
            element(out, slots, tag, `end-pill-${si}`, 'rectangle', { x: pillX, y: pillY }, {
              width: round(bw), height: 22, cornerRadius: 6, anchor: 'top-left',
              fillColor: bg, strokeColor: sCol, strokeWidth: 1.5, opacity: 0,
            }, `${prefix}-pill-${si}`, {
              keyframes: [{ time: round(Math.max(0.05, tPop - 0.1)), properties: { opacity: 0 } }, { time: round(tPop + 0.15), properties: { opacity: 1 }, easing: 'easeOutBack' }],
              loop: false, timeOffset: 0,
            });
            element(out, slots, tag, `end-lbl-${si}`, 'text', { x: round(pillX + bw / 2), y: pillY + 11 }, {
              content: bTxt, fontSize: 11, fontWeight: 'bold', color: sCol, justification: 'center', opacity: 0, ...fontOpt,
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
        const baseY = num(p.baseY, 460);
        const crestColor = String(p.crestColor ?? '#1e293b');
        const mistColor = String(p.mistColor ?? '#64748b');
        const mistHeight = Math.max(0, num(p.mistHeight, 72));
        const fogOpacity = Math.max(0, Math.min(1, num(p.fogOpacity, 0.42)));
        const dur = Math.max(0.4, num(op.duration ?? p.duration, 4));
        const reflectSpec = p.reflect && typeof p.reflect === 'object' ? p.reflect : (props.reflect && typeof props.reflect === 'object' ? props.reflect : undefined);

        const rawPeaks = Array.isArray(p.peaks) && p.peaks.length >= 2
          ? p.peaks
          : [[0, 320], [320, 220], [640, 290], [960, 200], [1280, 310]];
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

        // 2. Angular jagged summit snow-cap patches (replaces flat stroke outlines)
        if (typeof p.snowColor === 'string' && p.snowColor && summitIndices.length > 0) {
          const snowDrop = Math.max(0.18, Math.min(0.5, num(p.snowDrop, 0.30)));
          const snowPaths: string[] = [];
          for (const k of summitIndices) {
            const pk = pts[k]!;
            const pl = pts[k - 1]!;
            const pr = pts[k + 1]!;
            const fracL = snowDrop * (0.9 + ((k % 2) * 0.15));
            const fracR = snowDrop * (1.05 - ((k % 2) * 0.12));
            const lx = round(pk[0]! + (pl[0]! - pk[0]!) * fracL);
            const ly = round(pk[1]! + (pl[1]! - pk[1]!) * fracL);
            const rx = round(pk[0]! + (pr[0]! - pk[0]!) * fracR);
            const ry = round(pk[1]! + (pr[1]! - pk[1]!) * fracR);
            const t1x = round(lx + (rx - lx) * 0.28);
            const t1y = round(Math.max(ly, ry) - Math.max(8, (ly - pk[1]!) * 0.34));
            const t2x = round(lx + (rx - lx) * 0.52);
            const t2y = round(Math.min(baseY - 4, Math.max(ly, ry) + 6));
            const t3x = round(lx + (rx - lx) * 0.76);
            const t3y = round(Math.max(ly, ry) - Math.max(6, (ry - pk[1]!) * 0.28));
            snowPaths.push(`M ${pk[0]} ${pk[1]} L ${lx} ${ly} L ${t1x} ${t1y} L ${t2x} ${t2y} L ${t3x} ${t3y} L ${rx} ${ry} Z`);
          }
          element(out, slots, tag, 'snow', 'path', null, {
            pathData: snowPaths.join(' '),
            fillColor: p.snowColor,
            strokeWidth: 0,
            opacity: num(p.snowOpacity, 0.88),
          }, `${prefix}-snow`, { keyframes: null, loop: false, timeOffset: 0 });
        }

        // 3. Biome vegetation silhouette layer in 1 compound SVG pathData op (conifer, reed/marsh/saltflat, or cypress)
        const treesRaw = p.trees && typeof p.trees === 'object' ? (p.trees as Record<string, unknown>) : null;
        const biome = String(treesRaw?.biome ?? p.biome ?? 'conifer').toLowerCase();
        const isReedBiome = ['reed', 'marsh', 'saltflat', 'grass'].includes(biome);
        const isCypressBiome = ['cypress', 'mediterranean'].includes(biome);
        const trees = treesRaw ?? (isReedBiome || isCypressBiome ? { count: isReedBiome ? 18 : 20 } : null);
        if (trees) {
          const count = Math.max(1, Math.min(80, Math.trunc(num(trees.count, isReedBiome ? 18 : 24))));
          const thBase = Math.max(8, num(trees.height, isReedBiome ? 24 : 26));
          const treeColor = String(trees.color ?? (isReedBiome ? '#3d4c37' : crestColor));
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
          } else {
            for (let ci = 0; ci < candidates && placed < count; ci++) {
              const frac = candidates === 1 ? 0.5 : ci / (candidates - 1);
              const tx = round(firstX + 18 + frac * spanX + (hash(ci * 3 + 1) - 0.5) * (spanX / count) * 0.45);
              const ty = round(yAtX(tx));
              // Strictly skip open-water shoreline segments so trees never float on the lake
              if (ty >= baseY - 12) continue;
              placed++;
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

        // 4. Optional soft horizontal base mist band with optional slow drift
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
        }

        // 5. Optional gliding fauna silhouettes (flamingo, egret, condor, bird) with synchronized wings + water reflection
        const faunaSpec = p.fauna === true ? {} : (p.fauna && typeof p.fauna === 'object' ? (p.fauna as Record<string, unknown>) : null);
        if (faunaSpec) {
          const fType = String(faunaSpec.type ?? 'bird').toLowerCase();
          const fCount = Math.max(1, Math.min(12, Math.trunc(num(faunaSpec.count, 4))));
          const fDir = String(faunaSpec.direction ?? 'right').toLowerCase() === 'left' ? -1 : 1;
          const defaultColor = fType === 'flamingo' ? '#fb7185' : fType === 'egret' ? '#f8fafc' : '#1e293b';
          const fColor = String(faunaSpec.color ?? defaultColor);
          const yMin = num(faunaSpec.yMin, baseY - 210);
          const yMax = num(faunaSpec.yMax, baseY - 68);
          const fReflect = faunaSpec.reflect && typeof faunaSpec.reflect === 'object'
            ? faunaSpec.reflect
            : (faunaSpec.horizonY !== undefined
              ? { horizonY: num(faunaSpec.horizonY, baseY), opacity: 0.28, scaleY: -0.55 }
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

            if (fType === 'flamingo' || fType === 'egret') {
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
        return;
      }
      case 'flow_diagram': {
        const pos = point(op.position, { x: 60, y: 120 });
        const w = Math.max(320, num(op.width, 1160));
        const h = Math.max(200, num(op.height, 480));
        const prefix = String(op.name ?? `flow${index}`);
        const p = (op.params && typeof op.params === 'object' ? op.params : props) as Record<string, unknown>;
        const rawNodes = Array.isArray(p.nodes) ? p.nodes : [];
        if (rawNodes.length < 2 || rawNodes.length > 6) {
          throw new BatchMacroError(`${tag}: flow_diagram requires 2 to 6 nodes (got ${rawNodes.length}).`);
        }
        const nodes = rawNodes.map((n, ni) => {
          if (typeof n === 'string') return { label: n, sub: '', color: undefined as string | undefined };
          if (n && typeof n === 'object') {
            const obj = n as Record<string, unknown>;
            return {
              label: String(obj.label ?? obj.title ?? obj.name ?? `STAGE ${ni + 1}`),
              sub: String(obj.sub ?? obj.sublabel ?? obj.subtitle ?? ''),
              color: typeof obj.color === 'string' && obj.color ? obj.color : undefined,
            };
          }
          return { label: `STAGE ${ni + 1}`, sub: '', color: undefined as string | undefined };
        });

        const bg = String(p.bg ?? '#0f172a');
        const color = String(p.color ?? '#f8fafc');
        const accent = String(p.accent ?? '#22d3ee');
        const fontFamily = String(p.fontFamily ?? 'Inter, sans-serif');
        const useGrid = p.grid !== false;
        const useDashed = p.dashed !== false;
        const usePulse = p.pulse !== false;
        const at = Math.max(0, num(p.at, 0.1));
        const dur = Math.max(1.2, num(op.duration ?? p.duration, 3.4));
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
          element(out, slots, tag, 'title', 'text', { x: round(pos.x + 12), y: round(pos.y + (p.eyebrow ? 34 : 14)) }, {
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
        const cardH = round(Math.min(186, Math.max(132, h * 0.42)));
        const hdrH = hasHdr ? 92 : 24;
        const rowCy = round(pos.y + hdrH + (h - hdrH) * 0.46);
        const trackY = round(rowCy + cardH * 0.30);
        const tNode = (ni: number) => round(at + 0.12 + ni * 0.28, 3);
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
            fillColor: bg, strokeColor: nc, strokeWidth: 1.5, opacity: 0, scale: 0.92,
          }, `${prefix}-card-${ni}`, {
            keyframes: [
              { time: tIn, properties: { opacity: 0, scale: 0.92 } },
              { time: tSettle, properties: { opacity: 0.96, scale: 1 }, easing: 'easeOutCubic' },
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

          element(out, slots, tag, `dot-${ni}`, 'circle', { x: round(cx + cardW * 0.5 - 20), y: round(rowCy - cardH * 0.5 + 23) }, {
            radius: 4, fillColor: nc, strokeWidth: 0, opacity: 0,
          }, `${prefix}-dot-${ni}`, {
            keyframes: [{ time: tIn, properties: { opacity: 0 } }, { time: tSettle, properties: { opacity: 1 }, easing: 'easeOutCubic' }],
            loop: false, timeOffset: 0,
          });

          element(out, slots, tag, `lbl-${ni}`, 'text', { x: cx, y: round(rowCy - (node.sub ? 22 : 12)) }, {
            content: node.label, fontSize: cardW < 210 ? 18 : 21, fontWeight: 'bold',
            color, fontFamily, justification: 'center', opacity: 0,
          }, `${prefix}-lbl-${ni}`, {
            keyframes: [{ time: round(tIn + 0.06, 3), properties: { opacity: 0 } }, { time: round(tSettle + 0.06, 3), properties: { opacity: 1 }, easing: 'easeOutCubic' }],
            loop: false, timeOffset: 0,
          });

          if (node.sub) {
            element(out, slots, tag, `sub-${ni}`, 'text', { x: cx, y: round(rowCy + 8) }, {
              content: node.sub, fontSize: 13, color: '#94a3b8', fontFamily, justification: 'center', opacity: 0,
            }, `${prefix}-sub-${ni}`, {
              keyframes: [{ time: round(tIn + 0.1, 3), properties: { opacity: 0 } }, { time: round(tSettle + 0.1, 3), properties: { opacity: 0.92 }, easing: 'easeOutCubic' }],
              loop: false, timeOffset: 0,
            });
          }

          const hlStart = round(Math.max(0.05, tArrive - 0.14), 3);
          const hlHold = round(tArrive + Math.min(0.45, Math.max(0.18, pulseStep * 0.72)), 3);
          element(out, slots, tag, `hl-${ni}`, 'rectangle', { x: cx, y: rowCy }, {
            width: cardW + 8, height: cardH + 8, cornerRadius: 17,
            fillColor: null, strokeColor: nc, strokeWidth: 3, opacity: 0,
          }, `${prefix}-hl-${ni}`, {
            keyframes: [
              { time: hlStart, properties: { opacity: 0 } },
              { time: tArrive, properties: { opacity: 0.95 }, easing: 'easeOutCubic' },
              { time: hlHold, properties: { opacity: 0.25 }, easing: 'easeOutCubic' },
            ],
            loop: false, timeOffset: 0,
          });
        });

        for (let ni = 0; ni < nCount - 1; ni++) {
          const nc = nodes[ni]!.color ?? accent;
          const xStart = round(centersX[ni]! + cardW * 0.5 + 4);
          const xEnd = round(centersX[ni + 1]! - cardW * 0.5 - 14);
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
          const makePulseKfs = (maxOp: number) => {
            const kfs: Array<{ time: number; properties: Record<string, unknown>; easing?: string }> = [
              { time: round(Math.max(0.05, tPulseStart - 0.14), 3), properties: { x: x0, y: trackY, opacity: 0 } },
              { time: tPulseStart, properties: { x: x0, y: trackY, opacity: maxOp }, easing: 'easeOutCubic' },
            ];
            for (let ni = 1; ni < nCount; ni++) {
              kfs.push({
                time: round(tPulseStart + pulseStep * ni, 3),
                properties: { x: centersX[ni]!, y: trackY, opacity: maxOp },
                easing: 'easeInOutSine',
              });
            }
            kfs.push({
              time: round(tPulseEnd + 0.15, 3),
              properties: { x: centersX[nCount - 1]!, y: trackY, opacity: round(maxOp * 0.85, 3) },
              easing: 'easeOutCubic',
            });
            return kfs;
          };
          element(out, slots, tag, 'pulse-glow', 'circle', { x: x0, y: trackY }, {
            radius: 13, fillColor: accent, strokeWidth: 0, opacity: 0,
          }, `${prefix}-pulse-glow`, {
            keyframes: makePulseKfs(0.38), loop: false, timeOffset: 0,
          });
          element(out, slots, tag, 'pulse', 'circle', { x: x0, y: trackY }, {
            radius: 5.5, fillColor: '#ffffff', strokeColor: accent, strokeWidth: 2, opacity: 0,
          }, `${prefix}-pulse`, {
            keyframes: makePulseKfs(1), loop: false, timeOffset: 0,
          });
        }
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
          const named = parts.properties.name === undefined && op.name !== undefined ? { ...parts.properties, name: `${String(op.name)}-${i}` } : parts.properties;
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
      case 'keyframe_animate':
        out.push(withKeyframeDefaults(op, tag));
        return;
      default:
        // A group makes an item, so it takes a $N slot as a create does (O2).
        if (op.type === 'create' || op.type === 'group') slots.n++;
        out.push(op);
    }
  });
  return out;
}

/** True when any op is a macro, so the handler can say the batch was expanded. */
export function hasBatchMacros(ops: readonly Op[]): boolean {
  return ops.some((op) => ['ring', 'grid', 'orbit', 'stagger', 'patch', 'create_many', 'kpi_card', 'chart', 'wordmark', 'ridge_layer', 'flow_diagram'].includes(String(op.type)));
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
