/**
 * A scene in shots: [{for:1, back:"main", things:[…]}, {for:2.5, place:"hills", camera:[…], things:[…]}]. Each shot has its own
 * clock, backdrop, camera and things, and a hard cut stands between two of them. They are laid end to end here as one plain
 * scene, so everything after this knows only things, places and camera keys on one clock.
 */
import { moveLines } from './shorthand.js';

type Rec = Record<string, unknown>;
const isRec = (v: unknown): v is Rec => !!v && typeof v === 'object' && !Array.isArray(v);
const num = (v: unknown, f: number): number => {
  const n = typeof v === 'string' ? parseFloat(v) : Number(v);
  return v === undefined || v === null || v === '' || !Number.isFinite(n) ? f : n;
};
const listOf = (v: unknown): Rec[] => (Array.isArray(v) ? v : isRec(v) ? [v] : []).filter(isRec);

/** The part of a flattened scene that no caller writes: the clock each thing belongs to. */
export interface Clock {
  from: number;
  to: number;
  /** Times at which something that stays through the clip is covered by a plain card. */
  hidden?: Array<[number, number]>;
}
export interface Flat {
  scene: Rec;
  clocks: Map<Rec, Clock>;
  backs: Map<number, string>;
  wrong: string[];
  notes: string[];
}
const SHOT = ['for', 'back', 'place', 'camera', 'things', 'name'];

const shotsOf = (op: Rec): Rec[] => listOf(op.shots);
/** How long a scene runs: what it says, or its shots added up. */
export function secondsOf(op: Rec): number {
  const said = op.seconds ?? op.duration,
    shots = shotsOf(op);
  if (said !== undefined || !shots.length) return num(said, 5);
  return Number(shots.reduce((t, s) => t + Math.max(0, num(s.for, 1)), 0).toFixed(3));
}

export function flattenShots(op: Rec, fps: number): Flat {
  const clocks = new Map<Rec, Clock>(),
    backs = new Map<number, string>(),
    wrong: string[] = [],
    notes: string[] = [],
    shots = shotsOf(op);
  if (!shots.length) return { scene: op, clocks, backs, wrong, notes };
  const end = secondsOf(op),
    snap = (t: number): number => Number((Math.round(t * fps) / fps).toFixed(5)),
    lengths = shots.map((s) => num(s.for, NaN)),
    open = lengths.filter((v) => Number.isNaN(v)).length,
    given = lengths.reduce((a, v) => a + (Number.isNaN(v) ? 0 : v), 0);
  if (open)
    for (const [i, v] of lengths.entries()) if (Number.isNaN(v)) lengths[i] = Math.max(0.4, (end - given) / open);
  const total = lengths.reduce((a, v) => a + v, 0),
    off = end - total;
  if (Math.abs(off) > 0.02) {
    const n = lengths.length - 1;
    if (lengths[n]! + off < 0.4)
      wrong.push(
        `the shots add up to ${Number(total.toFixed(2))} s and seconds is ${end}; make the for values add up to it`,
      );
    else {
      lengths[n]! += off;
      notes.push(
        `the shots add up to ${Number(total.toFixed(2))} s: the last one was ${off > 0 ? 'held' : 'cut'} to end at ${end} s`,
      );
    }
  }
  const starts: number[] = [];
  lengths.reduce((t, v, i) => {
    starts[i] = snap(t);
    return t + v;
  }, 0);
  starts.push(end);

  const places: unknown[][] = [],
    camera: unknown[][] = [],
    things: Rec[] = [],
    names = new Set(
      listOf(op.things)
        .map((t) => String(t.name ?? ''))
        .filter(Boolean),
    ),
    hidden: Array<[number, number]> = [];
  const top =
    typeof op.place === 'string'
      ? op.place
      : Array.isArray(op.place)
        ? String((op.place[0] as unknown[])?.[1] ?? '')
        : '';
  let at = '';
  shots.forEach((s, i) => {
    const from = starts[i]!,
      to = starts[i + 1]!;
    for (const k of Object.keys(s))
      if (!SHOT.includes(k)) wrong.push(`shot ${i + 1}: ${k} is not read; a shot takes ${SHOT.join(', ')}`);
    // ---- where it is
    const here = s.back !== undefined ? `back ${String(s.back)}` : String(s.place ?? top);
    if (i === 0 || here !== at) {
      places.push([from, `${s.back !== undefined ? 'plain' : here}${i ? ' cut' : ''}`]);
      if (s.back !== undefined) backs.set(places.length - 1, String(s.back));
    }
    at = here;
    if (s.back !== undefined) hidden.push([from, to]);
    // ---- the names in it: two shots may both have a "man", and each means its own
    const list = listOf(s.things),
      own = new Map<string, string>();
    for (const t of list) {
      const n = String(t.name ?? '');
      if (!n) continue;
      let v = n;
      for (let k = i + 1; names.has(v); k++) v = `${n}~${k}`;
      names.add(v);
      own.set(n, v);
    }
    const ref = (v: unknown): unknown => (typeof v === 'string' ? (own.get(v) ?? v) : v),
      later = (v: unknown): unknown =>
        moveLines(v).map((d) =>
          Array.isArray(d)
            ? [
                num(d[0], 0) + from,
                d[1],
                isRec(d[2]) ? { ...d[2], ...(d[2].to === undefined ? {} : { to: ref(d[2].to) }) } : d[2],
              ]
            : [from, d],
        );
    // ---- how it is filmed: a slow move in, unless it says otherwise
    if (op.camera !== 'still' || s.camera !== undefined) {
      const keys =
        s.camera === 'still' || s.camera === false
          ? [[0, 1]]
          : Array.isArray(s.camera) && s.camera.length
            ? Array.isArray(s.camera[0])
              ? (s.camera as unknown[][])
              : [[0, ...(s.camera as unknown[])]]
            : [
                [0, 1],
                [to - from, s.back === undefined ? 1.06 : 1],
              ];
      keys
        .map((k) => [num(k[0], 0), ...k.slice(1)] as unknown[])
        .sort((a, b) => (a[0] as number) - (b[0] as number))
        .filter((k, j) => !j || (k[0] as number) < to - from + 1e-6)
        .forEach((k, j) => {
          const [t, z, on, ...rest] = k,
            target = on === 'cut' ? undefined : ref(on);
          camera.push([
            j ? from + (t as number) : from,
            z ?? 1,
            ...(target === undefined ? [[0.5, 0.5]] : [target]),
            ...rest.filter((v) => v !== 'cut'),
            ...(j === 0 || k.includes('cut') ? ['cut'] : []),
          ]);
        });
    }
    // ---- what is in it
    for (const t of list) {
      const show = Array.isArray(t.show) ? t.show : [0, to - from],
        a = from + Math.max(0, num(show[0], 0)),
        b = Math.min(to, from + num(show[1], to - from)),
        words = t.text !== undefined || t.count !== undefined,
        head = !t.role || /title|head|big|number|hero|stat/.test(String(t.role)),
        v: Rec = { ...t, show: [a, b] };
      if (own.has(String(t.name ?? ''))) v.name = own.get(String(t.name));
      if (t.do !== undefined) v.do = later(t.do);
      else if (words) v.do = [[a, head ? 'slam' : 'rise', head ? {} : { d: 0.35 }]];
      if (t.act !== undefined) v.act = later(t.act);
      for (const k of ['on', 'held', 'at']) if (typeof v[k] === 'string') v[k] = ref(v[k]);
      for (const k of ['from', 'until']) if (t[k] !== undefined) v[k] = from + num(t[k], 0);
      if (t.t !== undefined || t.chart !== undefined || t.count !== undefined) v.t = from + num(t.t, 0.15);
      things.push(v);
      clocks.set(v, { from, to });
    }
  });
  const stay = listOf(op.things).map((t) => {
    const v = { ...t };
    if (hidden.length) clocks.set(v, { from: 0, to: end, hidden });
    return v;
  });
  const { shots: _shots, duration: _duration, ...rest } = op;
  void _shots;
  void _duration;
  return {
    scene: {
      ...rest,
      seconds: end,
      place: places,
      camera: camera.length ? camera : op.camera,
      things: [...stay, ...things],
    },
    clocks,
    backs,
    wrong,
    notes,
  };
}
