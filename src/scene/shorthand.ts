/** The short forms of a scene: shapes, moves and poses written as lines, and a change sent in place of the whole scene. */
import { splitTone } from './looks.js';

type Rec = Record<string, unknown>;
const isRec = (v: unknown): v is Rec => !!v && typeof v === 'object' && !Array.isArray(v);

const one = (v: string): unknown =>
  v.trim() !== '' && Number.isFinite(Number(v)) ? Number(v) : v === 'true' ? true : v;
/** key=value words of a line: a number, a word, a,list or "quoted text". */
function options(line: string): { rest: string; o: Rec } {
  const o: Rec = {};
  const rest = line.replace(
    /\b([A-Za-z]\w{0,30})=("[^"]*"|'[^']*'|\[[^[\]]*\]|[^\s;]+)/g,
    (_, k: string, v: string) => {
      const s = v.replace(/^["'[]|["'\]]$/g, '');
      o[k] = /^["']/.test(v) ? s : s.includes(',') ? s.split(',').map(one) : one(s);
      return ' ';
    },
  );
  return { rest: rest.trim(), o };
}
/** Lines are split at ; or a new line, but not inside quotes. */
const lines = (v: string): string[] => (v.match(/(?:"[^"]*"|[^;\n"])+/g) ?? []).map((s) => s.trim()).filter(Boolean);

/** "circle 50 50 46 none white w=2": no fill, then the colour of the line. */
function outlined(shape: string, o: Rec): string {
  if (!/\s(?:none|transparent)$/i.test(shape.slice(-14))) return shape;
  o.w ??= 3;
  return shape.slice(0, shape.lastIndexOf(shape.slice(-14).split(/\s/).pop()!)).trimEnd();
}
/** "circle 50 50 20 accent part=eye; M0 0 L9 0 Z wood" as [shape, colour, options] */
export function shapeLines(v: unknown): unknown[] {
  const list =
    typeof v === 'string'
      ? lines(v)
      : Array.isArray(v)
        ? v.flatMap((x) => (typeof x === 'string' ? lines(x) : [x]))
        : [];
  return list.map((x) => {
    if (typeof x !== 'string') return x;
    const { rest, o } = options(x);
    let s = rest.replace(/^path[\s:=]+(?=[Mm][\s\d.,-])/i, '');
    if (/^text\b/i.test(s))
      s = s
        .replace(/"([^"]*)"/, (_, t: string) => {
          o.text = t;
          return ' ';
        })
        .trim();
    if (/\sglow$/.test(s)) {
      o.glow = true;
      s = s.slice(0, -4).trimEnd();
    }
    // The last word is the colour when it reads as one; the rest is the shape.
    const word = s.slice(-40).split(/\s/).pop()!,
      shape = s.slice(0, s.length - word.length),
      isColour = /^(?:#[0-9a-fA-F]{3,8}|[A-Za-z][A-Za-z-]+)$/.test(splitTone(word)[1]);
    return isColour && word.length < 40 && shape.trim() !== '' && shape !== shape.trimEnd()
      ? [outlined(shape.trimEnd(), o), word, o]
      : [s, undefined, o];
  });
}
/** "0.5 pop; 2 turn part=arm by=40" as [time, word, options] */
export function moveLines(v: unknown): unknown[] {
  const list =
    typeof v === 'string'
      ? lines(v)
      : Array.isArray(v)
        ? v.flatMap((x) => (typeof x === 'string' && /\s|\d/.test(x) ? lines(x) : [x]))
        : v === undefined
          ? []
          : [v];
  return list.map((x) => {
    if (typeof x !== 'string') return x;
    const { rest, o } = options(x),
      m = /^(-?[\d.]+)?\s*(\S+)?/.exec(rest)!;
    return [m[1] === undefined ? 0 : Number(m[1]), m[2] ?? '', o];
  });
}

const keyOf = (t: Rec): string =>
  String(t.name ?? (typeof t.person === 'string' ? t.person : (t.text ?? t.chart ?? '')));
let last: Rec | null = null;
/** What a later change is a change to. */
export function remember(scene: Rec): void {
  last = JSON.parse(JSON.stringify(scene)) as Rec;
}
/** The scene with a change applied: its own keys replaced, things matched by name, new ones added, the removed left out. */
export function applyChange(op: Rec): { scene?: Rec; why?: string } {
  if (!isRec(op.change)) return { why: 'change is an object: {"things":[{"name":"log","at":0.7}],"remove":["cloud"]}' };
  if (!last) return { why: 'there is no earlier scene to change here; send the whole scene' };
  const { things, remove, ...top } = op.change,
    scene: Rec = { ...(JSON.parse(JSON.stringify(last)) as Rec), ...top },
    shots = (Array.isArray(scene.shots) ? scene.shots : []) as Rec[],
    all = (Array.isArray(scene.things) ? scene.things : []) as Rec[],
    home = new Map<Rec, Rec>(),
    list = [
      ...all,
      ...shots.flatMap((s) => ((Array.isArray(s.things) ? s.things : []) as Rec[]).map((t) => (home.set(t, s), t))),
    ],
    gone = new Set((Array.isArray(remove) ? remove : remove === undefined ? [] : [remove]).map(String)),
    missing = [...gone].filter((n) => !list.some((t) => keyOf(t) === n));
  if (missing.length)
    return { why: `remove names ${missing.join(', ')}, and the scene has ${list.map(keyOf).join(', ')}` };
  let next = list.filter((t) => !gone.has(keyOf(t)));
  for (const t of (Array.isArray(things) ? things : isRec(things) ? [things] : []) as Rec[]) {
    const n = keyOf(t),
      i = next.findIndex((x) => keyOf(x) === n),
      { before, ...own } = t;
    if (i >= 0) {
      const was = next[i]!,
        now: Rec = { ...was, ...own };
      for (const k of ['person', 'holds']) if (isRec(was[k]) && isRec(own[k])) now[k] = { ...was[k], ...own[k] };
      next[i] = now;
      if (home.has(was)) home.set(now, home.get(was)!);
      if (typeof before === 'string') {
        next = next.filter((x) => x !== now);
        const j = next.findIndex((x) => keyOf(x) === before);
        next.splice(j < 0 ? next.length : j, 0, now);
      }
    } else if (['draw', 'picture', 'person', 'text', 'count', 'chart'].some((k) => own[k] !== undefined)) {
      const j = typeof before === 'string' ? next.findIndex((x) => keyOf(x) === before) : -1;
      const { shot, ...thing } = own,
        s = shots[Number(shot) - 1] ?? (j >= 0 ? home.get(next[j]!) : undefined);
      if (s) home.set(thing, s);
      next.splice(j < 0 ? next.length : j, 0, thing);
    } else return { why: `there is no thing called "${n}"; the scene has ${next.map(keyOf).join(', ')}` };
  }
  scene.things = next.filter((t) => !home.has(t));
  for (const s of shots) s.things = next.filter((t) => home.get(t) === s);
  return { scene };
}
