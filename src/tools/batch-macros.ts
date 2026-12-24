/**
 * Batch macros: ring, grid, orbit, link, stagger, patch and create_many (and keys on any of them that animate), expanded into the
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

import { expandScenes, SceneError } from '../scene/scene.js';

type Op = Record<string, unknown>;
type Pt = { x: number; y: number };

const MAX_ELEMENTS = 200;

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
  for (const reserved of ['properties', 'interpolation', 'hold', 'leadIn', 'enterDuration']) {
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
  // A first key with a lead-in has a move arriving at it.
  const ledIn = rest.easingAt !== 'departure' && Array.isArray(kfs) && kfs.some((k) => k && typeof k === 'object' && Number((k as Record<string, unknown>).time) === Math.min(...times)
    && Number((k as Record<string, unknown>).leadIn ?? (k as Record<string, unknown>).enterDuration) > 0);
  const idle = appended || ledIn || times.length < 2 ? NaN : (rest.easingAt === 'departure' ? Math.max(...times) : Math.min(...times));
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

const LINK_KEYS = new Set(['type', 'from', 'to', 'length', 'thickness', 'name', 'properties', '_step']);

/** The outline of a round-ended bar lying along x, `w0` thick at its left end and `w1` at its right, centred on `at`. */
function capsule(at: Pt, length: number, w0: number, w1: number): number[][] {
  const CAP = 8;
  const cap = (cx: number, r: number, from: number) => Array.from({ length: CAP + 1 }, (_, i) => {
    const a = ((from + (180 * i) / CAP) * Math.PI) / 180;
    return [round(at.x + cx + r * Math.cos(a)), round(at.y + r * Math.sin(a))];
  });
  return [...cap(length / 2, w1 / 2, -90), ...cap(-length / 2, w0 / 2, 90)];
}

/** One element: a create, and a keyframe_animate on its slot when the macro animates. */
function element(
  out: Op[], slots: { n: number }, macro: string, label: string,
  itemType: string, at: Pt, props: Record<string, unknown>, name: string,
  anim: { keyframes: unknown[] | null; duration?: number; loop: boolean; timeOffset: number },
): void {
  out.push({ type: 'create', itemType, position: { x: round(at.x), y: round(at.y) }, properties: { ...props, name }, _step: `${macro} ${label}` });
  const slot = slots.n++;
  if (anim.keyframes) {
    out.push({
      type: 'keyframe_animate', itemId: `$${slot}`, keyframes: anim.keyframes,
      ...(anim.duration !== undefined ? { duration: anim.duration } : {}),
      loop: anim.loop, timeOffset: round(anim.timeOffset, 3), _step: `${macro} ${label} keyframes`,
    });
  }
}

/**
 * The ops with every macro expanded. Ops that are not macros pass through
 * untouched; a malformed macro throws BatchMacroError naming the op.
 */
export function expandBatchMacros(given: readonly Op[]): Op[] {
  let ops = given;
  try { if (given.some((o) => o?.type === 'scene')) ops = expandScenes(given).ops; } catch (e) { throw e instanceof SceneError ? new BatchMacroError(e.message) : e; }
  const out: Op[] = [];
  const slots = { n: 0 };
  /** Where each item created so far rests, by name and by $N: a link between two of them needs no length. */
  const rest = new Map<string, Pt>();
  ops.forEach((op, index) => {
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
      case 'link': {
        const extra = Object.keys(op).filter((k) => !LINK_KEYS.has(k));
        if (extra.length) throw new BatchMacroError(`${tag}: ${extra.join(', ')} is not read here. A link takes from, to, length, thickness and name; how it looks goes in properties.`);
        const { from, to } = op;
        if (typeof from !== 'string' || !from || typeof to !== 'string' || !to) throw new BatchMacroError(`${tag}: from and to name the two items the bar joins (an id, a name or $N).`);
        if (from === to) throw new BatchMacroError(`${tag}: from and to are both ${JSON.stringify(from)}; a bar joins two items.`);
        const a = rest.get(from);
        const b = rest.get(to);
        const length = op.length === undefined ? (a && b ? Math.hypot(b.x - a.x, b.y - a.y) : NaN) : op.length;
        if (typeof length !== 'number' || !Number.isFinite(length) || length <= 0) {
          throw new BatchMacroError(`${tag}: length is the bar's length in px between the two centres${op.length === undefined ? ', and it is needed here: from and to were not both created earlier in this batch at different positions' : ', a positive number'}.`);
        }
        const [w0, w1] = (Array.isArray(op.thickness) ? op.thickness : [op.thickness ?? 8, op.thickness ?? 8]) as number[];
        if (![w0, w1].every((w) => typeof w === 'number' && Number.isFinite(w) && w > 0)) throw new BatchMacroError(`${tag}: thickness is px, or [at from, at to] for a tapered bar.`);
        const at = a && b ? { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 } : { x: 400, y: 300 };
        out.push({
          type: 'create', itemType: 'path',
          properties: { ...props, ...(op.name ? { name: String(op.name) } : {}), segments: capsule(at, length, w0, w1), closed: true },
          _step: `${tag} bar`,
        });
        const self = `$${slots.n++}`;
        // First, while the bar still lies along x: its length then follows the two items (see LINK_LENGTH_RULE_JS).
        out.push({ type: 'relation', sourceId: self, targetId: to, relationType: 'link_length', relationOptions: { other: from, rest: length, cap: w0 / 2 }, _step: `${tag} length` });
        out.push({ type: 'relation', sourceId: self, targetId: from, relationType: 'lies_on_line', relationOptions: { other: to, t: 0.5 }, _step: `${tag} position` });
        out.push({ type: 'relation', sourceId: self, targetId: to, relationType: 'points_at', relationOptions: {}, _step: `${tag} angle` });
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
          if (!at) throw new BatchMacroError(`${tag}: items[${i}] has no position: give [x, y], [x, y, vx, vy], x and y, or position.`);
          if (typeof parts.itemType !== 'string' || !parts.itemType) throw new BatchMacroError(`${tag}: items[${i}] has no type: give itemType on the op or on the item.`);
          const named = parts.properties.name === undefined && op.name !== undefined ? { ...parts.properties, name: `${String(op.name)}-${i}` } : parts.properties;
          const slot = slots.n++;
          out.push({ type: 'create', itemType: parts.itemType, position: at, properties: named, _step: `${tag} items[${i}]` });

          const m = parts.motion;
          if (!m) return;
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
        if (op.type === 'create') {
          const at = finitePoint(op.position);
          if (at) for (const key of [`$${slots.n}`, props.name ?? op.name]) if (typeof key === 'string') rest.set(key, at);
        }
        // A group makes an item, so it takes a $N slot as a create does (O2).
        if (op.type === 'create' || op.type === 'group') slots.n++;
        out.push(op);
    }
  });
  return out;
}

/** True when any op is a macro, so the handler can say the batch was expanded. */
export function hasBatchMacros(ops: readonly Op[]): boolean {
  return ops.some((op) => ['ring', 'grid', 'orbit', 'link', 'stagger', 'patch', 'create_many'].includes(String(op.type)));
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
