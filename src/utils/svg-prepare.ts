/**
 * WHAT AN SVG LOSES ON THE WAY IN IS REPAIRED HERE, OR NAMED.
 *
 * The studio's importer drops several things a browser draws, and the import still said "success": a `<use>` copy, all
 * that sits inside a link, an `<image>` written with a plain href, a second text line, a pattern (drawn black). This
 * pass runs before the import. What can be written another way with the same picture is rewritten: copies are expanded,
 * links become groups, nested `<svg>` gets its transform, currentColor its colour, text its own element per line, and a
 * mask of one white shape becomes a clip. Everything else that will not be drawn is listed, and the reply carries the
 * list as `notDrawn`. An SVG that needs neither comes back byte for byte.
 *
 * It parses strictly: markup with tags that do not match is returned as it was, with no claim about it. Shapes outside
 * a symbol's own viewBox are drawn, where a browser would crop them.
 */

/** Where the code being written now puts its notes. Code is written synchronously, so two calls cannot mix. */
let into: string[] | undefined;
export function collectNotDrawn<T>(list: string[] | undefined, write: () => T): T {
  const outer = into;
  into = list;
  try { return write(); } finally { into = outer; }
}
export function noteNotDrawn(lines: readonly string[], list = into): void {
  if (list) for (const l of lines) if (!list.includes(l)) list.push(l);
}

export interface PreparedSvg { svg: string; notDrawn: string[] }

interface Attr { name: string; value: string }
interface El { name: string; attrs: Attr[]; kids: Node[] }
type Node = El | string;
const isEl = (n: Node | undefined): n is El => typeof n === 'object';

/** A copy of a copy of a copy grows fast; past this many added elements the rest is reported instead. */
const MAX_ADDED = 20_000;
const MAX_ADDED_CHARS = 4 * 1024 * 1024;
const MAX_NESTED_COPIES = 40;
const MAX_DEPTH = 200;
const MAX_OUT = 8 * 1024 * 1024;

const TAG_NAME = /^[A-Za-z_][\w:.-]*/;
const ATTR = /\s*([^\s=/>"']+)\s*=\s*(?:"([^"]*)"|'([^']*)')/y;

/** Elements, and every other run of the source kept as text. Null when the tags do not match up. */
function parse(src: string): Node[] | null {
  const top: Node[] = [];
  const stack: El[] = [];
  const add = (n: Node) => { (stack.length ? stack[stack.length - 1]!.kids : top).push(n); };
  let i = 0;
  while (i < src.length) {
    const lt = src.indexOf('<', i);
    if (lt < 0) { add(src.slice(i)); break; }
    if (lt > i) add(src.slice(i, lt));
    const special = ([['<!--', '-->'], ['<![CDATA[', ']]>'], ['<?', '?>']] as const).find(([a]) => src.startsWith(a, lt));
    if (special) {
      const e = src.indexOf(special[1], lt + special[0].length);
      if (e < 0) return null;
      i = e + special[1].length;
      add(src.slice(lt, i));
      continue;
    }
    if (src[lt + 1] === '!') {
      const e = src.indexOf('>', lt);
      if (e < 0 || src.slice(lt, e).includes('[')) return null;
      add(src.slice(lt, e + 1)); i = e + 1; continue;
    }
    let gt = lt + 1;
    for (let q = ''; gt < src.length; gt++) {
      const ch = src[gt]!;
      if (q) { if (ch === q) q = ''; } else if (ch === '"' || ch === "'") q = ch; else if (ch === '>') break;
    }
    if (gt >= src.length) return null;
    if (src[lt + 1] === '/') {
      if (stack.pop()?.name !== src.slice(lt + 2, gt).trim()) return null;
      i = gt + 1; continue;
    }
    const closed = src[gt - 1] === '/';
    const body = src.slice(lt + 1, closed ? gt - 1 : gt);
    const name = TAG_NAME.exec(body.slice(0, 80))?.[0];
    if (!name) return null;
    const attrs: Attr[] = [];
    ATTR.lastIndex = name.length;
    let end = name.length;
    for (let m = ATTR.exec(body); m; m = ATTR.exec(body)) { attrs.push({ name: m[1]!, value: m[2] ?? m[3]!.replace(/"/g, '&quot;') }); end = ATTR.lastIndex; }
    if (body.slice(end).trim() !== '') return null;
    const el: El = { name, attrs, kids: [] };
    add(el);
    if (!closed) { stack.push(el); if (stack.length > MAX_DEPTH) return null; }
    i = gt + 1;
  }
  return stack.length ? null : top;
}

function write(n: Node, out: string[]): void {
  if (!isEl(n)) { out.push(n); return; }
  out.push('<', n.name);
  for (const a of n.attrs) out.push(' ', a.name, '="', a.value, '"');
  if (!n.kids.length) { out.push('/>'); return; }
  out.push('>');
  for (const k of n.kids) write(k, out);
  out.push('</', n.name, '>');
}

const get = (el: El, name: string) => el.attrs.find((a) => a.name === name)?.value;
const without = (el: El, ...names: string[]) => el.attrs.filter((a) => !names.includes(a.name));
const set = (el: El, name: string, value: string) => { el.attrs = [...without(el, name), { name, value }]; };
/** A property from the element's own style, or else its attribute. */
function prop(el: El, name: string): string | undefined {
  let found: string | undefined;
  for (const d of (get(el, 'style') ?? '').split(';')) {
    const c = d.indexOf(':');
    if (c > 0 && d.slice(0, c).trim().toLowerCase() === name) found = d.slice(c + 1).replace(/!important/i, '').trim();
  }
  return found ?? get(el, name)?.trim();
}
const linkOf = (el: El) => get(el, 'href') ?? get(el, 'xlink:href');
const urlId = (v: string | undefined) => (v ? /^url\(\s*(?:&quot;|['"])?#([^'")&]+)/.exec(v)?.[1] : undefined);
const round = (n: number) => String(Math.round(n * 1e4) / 1e4);

/** A length in px, or null when it can't be known here. */
function px(v: string | undefined, whole: number, em = 16): number | null {
  const m = /^([-+]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[-+]?\d+)?)(px|pt|em|%)?$/i.exec((v ?? '').trim());
  if (!m) return null;
  const n = Number(m[1]);
  const unit = m[2]?.toLowerCase();
  return unit === '%' ? n * whole / 100 : unit === 'em' ? n * em : unit === 'pt' ? n * 4 / 3 : n;
}
interface Box { w: number; h: number }
function viewBox(el: El): { x: number; y: number; w: number; h: number } | null {
  const n = (get(el, 'viewBox') ?? '').trim().split(/[\s,]+/).map(Number);
  return n.length === 4 && n.every(Number.isFinite) && n[2]! > 0 && n[3]! > 0 ? { x: n[0]!, y: n[1]!, w: n[2]!, h: n[3]! } : null;
}
/** The transform that puts a `<symbol>` or a nested `<svg>` in its place. */
function placed(el: El, x: number, y: number, w: number, h: number): string {
  const vb = viewBox(el);
  if (!vb) return x || y ? `translate(${round(x)} ${round(y)})` : '';
  const [align = 'xMidYMid', mode = 'meet'] = (get(el, 'preserveAspectRatio') ?? 'xMidYMid meet').trim().split(/\s+/);
  let sx = w / vb.w, sy = h / vb.h;
  if (align !== 'none') sx = sy = mode === 'slice' ? Math.max(sx, sy) : Math.min(sx, sy);
  const room = (a: string, free: number) => (align === 'none' || a === 'Min' ? 0 : a === 'Max' ? free : free / 2);
  const tx = x + room(align.slice(1, 4), w - vb.w * sx) - vb.x * sx;
  const ty = y + room(align.slice(5, 8), h - vb.h * sy) - vb.y * sy;
  return `translate(${round(tx)} ${round(ty)}) scale(${round(sx)} ${round(sy)})`;
}

/** Pixel size of a PNG, GIF or JPEG data: address, from its first bytes. */
function pictureSize(href: string): Box | null {
  const m = /^data:image\/(png|gif|jpe?g);base64,/i.exec(href.slice(0, 40).trim());
  if (!m) return null;
  let b: Uint8Array;
  try { const head = href.trim().slice(m[0].length, m[0].length + 262_144).replace(/\s+/g, ''); b = Uint8Array.from(atob(head.slice(0, head.length - (head.length % 4))), (c) => c.charCodeAt(0)); } catch { return null; }
  const v = new DataView(b.buffer);
  const box = (w: number, h: number) => (w > 0 && h > 0 ? { w, h } : null);
  if (m[1]!.toLowerCase() === 'png') return b.length > 24 ? box(v.getUint32(16), v.getUint32(20)) : null;
  if (m[1]!.toLowerCase() === 'gif') return b.length > 10 ? box(v.getUint16(6, true), v.getUint16(8, true)) : null;
  for (let i = 2; i + 9 < b.length && b[i] === 0xff;) {
    const t = b[i + 1]!;
    if (t >= 0xc0 && t <= 0xcf && t !== 0xc4 && t !== 0xc8 && t !== 0xcc) return box(v.getUint16(i + 7), v.getUint16(i + 5));
    i += 2 + v.getUint16(i + 2);
  }
  return null;
}

const MOVES = new Set(['animate', 'animateTransform', 'animateMotion', 'animateColor', 'set']);
/** Never drawn where they stand. */
const HIDDEN = new Set(['defs', 'symbol', 'style', 'title', 'desc', 'metadata', 'script', 'clipPath', 'mask', 'marker', 'pattern', 'filter', 'linearGradient', 'radialGradient', 'view', 'font']);
const SHAPES = new Set(['path', 'rect', 'circle', 'ellipse', 'polygon']);
const TEXTY = new Set(['tspan', 'textPath', 'a', 'tref']);

export function prepareSvg(src: string): PreparedSvg {
  const asIs = { svg: src, notDrawn: [] };
  const doc = src.length > MAX_OUT ? null : parse(src);
  const root = doc?.find(isEl);
  if (!doc || !root || root.name !== 'svg') return asIs;

  const lost = new Map<string, number>();
  const lose = (what: string) => { lost.set(what, (lost.get(what) ?? 0) + 1); };
  let changed = false, added = 0, addedChars = 0;

  const byId = new Map<string, El>();
  let css = '';
  const index = (el: El) => {
    const id = get(el, 'id');
    if (id && !byId.has(id)) byId.set(id, el);
    if (el.name === 'style') css += el.kids.filter((k) => !isEl(k)).join('');
    for (const k of el.kids) if (isEl(k)) index(k);
  };
  index(root);
  css = css.replace(/\/\*[^*]*\*+(?:[^/*][^*]*\*+)*\//g, '');
  const cssIds = /#[A-Za-z_][\w-]*\s*[{,.:>+~\s]/.test(css);

  const rootBox = viewBox(root);
  const page: Box = { w: rootBox?.w ?? px(get(root, 'width'), 300) ?? 300, h: rootBox?.h ?? px(get(root, 'height'), 150) ?? 150 };

  interface Weight { els: number; chars: number }
  const weigh = (n: Node, w: Weight): Weight => {
    if (!isEl(n)) { w.chars += n.length; return w; }
    w.els++;
    for (const a of n.attrs) w.chars += a.name.length + a.value.length + 4;
    for (const k of n.kids) weigh(k, w);
    return w;
  };
  const weights = new Map<string, Weight>();
  const weightOf = (id: string, el: El): Weight => { let w = weights.get(id); if (!w) weights.set(id, w = weigh(el, { els: 0, chars: 0 })); return w; };
  const copy = (n: Node): Node => (isEl(n) ? { name: n.name, attrs: (cssIds ? n.attrs : without(n, 'id')).map((a) => ({ ...a })), kids: n.kids.map(copy) } : n);

  /** Copies, links, nested drawings and switches: rewritten in place, children after parents so a copy's own copies follow. */
  const expand = (el: El, box: Box, open: readonly string[]): void => {
    if (el.name === 'switch') {
      const pick = el.kids.find((k): k is El => isEl(k) && k.name !== 'foreignObject' && !HIDDEN.has(k.name) && !get(k, 'systemLanguage') && !get(k, 'requiredExtensions'));
      if (el.kids.some((k) => isEl(k) && k.name === 'foreignObject')) lose(pick ? 'web page content (foreignObject): its plain fallback is drawn' : 'web page content (foreignObject)');
      if (pick) { el.name = 'g'; el.kids = [pick]; changed = true; }
    } else if (el.name === 'a') {
      el.name = 'g'; el.attrs = without(el, 'href', 'xlink:href', 'target', 'rel', 'download', 'xlink:title', 'xlink:show'); changed = true;
    } else if (el.name === 'image' && get(el, 'href') !== undefined) {
      const href = get(el, 'href')!;
      el.attrs = without(el, 'href'); set(el, 'xlink:href', href); changed = true;
    } else if (el.name === 'use') {
      const ref = linkOf(el) ?? '';
      const id = ref.startsWith('#') ? ref.slice(1) : '';
      const target = byId.get(id);
      const n = target ? weightOf(id, target) : { els: 0, chars: 0 };
      const kids = el.kids.filter((k) => isEl(k) && MOVES.has(k.name));
      const x = px(get(el, 'x') ?? '0', box.w) ?? 0, y = px(get(el, 'y') ?? '0', box.h) ?? 0;
      let inner: Node[] = [];
      let place = x || y ? `translate(${round(x)} ${round(y)})` : '';
      if (!target || open.includes(id)) lose(id ? `a copy (use) of ${/^[\w.:-]{1,40}$/.test(id) ? `"${id}"` : 'a part'}, which ${target ? 'contains itself' : 'is not in the file'}` : 'a copy (use) of something in another file');
      else if (added + n.els > MAX_ADDED || addedChars + n.chars > MAX_ADDED_CHARS || open.length > MAX_NESTED_COPIES) lose('a copy (use): this file has too many to expand');
      else {
        added += n.els; addedChars += n.chars;
        const made = copy(target) as El;
        if (made.name === 'symbol' || made.name === 'svg') {
          const w = px(get(el, 'width') ?? get(made, 'width') ?? '100%', box.w) ?? box.w, h = px(get(el, 'height') ?? get(made, 'height') ?? '100%', box.h) ?? box.h;
          place = placed(made, x, y, w, h);
          made.name = 'g';
          made.attrs = without(made, 'viewBox', 'preserveAspectRatio', 'x', 'y', 'width', 'height');
        }
        inner = [made];
      }
      el.name = 'g';
      const t = [get(el, 'transform'), place].filter(Boolean).join(' ');
      el.attrs = without(el, 'href', 'xlink:href', 'x', 'y', 'width', 'height', 'transform');
      if (t) set(el, 'transform', t);
      el.kids = [...kids, ...inner];
      changed = true;
      for (const k of inner) if (isEl(k)) expand(k, box, [...open, id]);
      return;
    } else if (el.name === 'svg' && el !== root) {
      const w = px(get(el, 'width') ?? '100%', box.w) ?? box.w, h = px(get(el, 'height') ?? '100%', box.h) ?? box.h;
      const vb = viewBox(el);
      const t = placed(el, px(get(el, 'x') ?? '0', box.w) ?? 0, px(get(el, 'y') ?? '0', box.h) ?? 0, w, h);
      el.name = 'g'; el.attrs = without(el, 'viewBox', 'preserveAspectRatio', 'x', 'y', 'width', 'height', 'transform', 'xmlns', 'version');
      if (t) set(el, 'transform', t);
      box = vb ?? { w, h }; changed = true;
    }
    for (const k of el.kids) if (isEl(k)) expand(k, box, open);
  };
  // The definitions are copied from as they were written, so what is drawn is expanded and they are left alone.
  // Inside a clip only a shape or a text counts, not a group: the copy takes the use's place and its transform.
  const clipCopies = (el: El): void => {
    if (el.name === 'clipPath' || el.name === 'mask') el.kids = el.kids.map((k) => {
      if (!isEl(k) || k.name !== 'use') return k;
      const target = byId.get((linkOf(k) ?? '').slice(1));
      if (!target || !(SHAPES.has(target.name) || target.name === 'text')) { lose('a clipping shape that is a copy (use) of a group'); return k; }
      const made = copy(target) as El;
      const x = px(get(k, 'x') ?? '0', page.w) ?? 0, y = px(get(k, 'y') ?? '0', page.h) ?? 0;
      const t = [get(k, 'transform'), x || y ? `translate(${round(x)} ${round(y)})` : '', get(made, 'transform')].filter(Boolean).join(' ');
      if (t) set(made, 'transform', t);
      for (const a of without(k, 'href', 'xlink:href', 'x', 'y', 'width', 'height', 'transform', 'id', 'overflow')) if (get(made, a.name) === undefined) made.attrs.push(a);
      changed = true;
      return made;
    });
    for (const k of el.kids) if (isEl(k)) clipCopies(k);
  };
  clipCopies(root);
  const drawnKids = (el: El): void => { for (const k of el.kids) if (isEl(k) && !HIDDEN.has(k.name)) expand(k, page, []); };
  drawnKids(root);

  /** One element per line, when every line says where it starts. */
  const lines = (text: El, font: number): El[] | null => {
    interface Run { attrs: Attr[]; words: string; x?: string; y?: string; dx?: string; dy?: string }
    const runs: Run[] = [];
    let odd = false;
    const walk = (el: El, attrs: Attr[], at: Partial<Run>) => {
      let here = at;
      for (const k of el.kids) {
        if (!isEl(k)) { if (k.startsWith('<!--')) continue; runs.push({ attrs, words: k, ...here }); if (k.trim()) here = {}; continue; }
        if (k.name === 'title' || k.name === 'desc') continue;
        if (MOVES.has(k.name)) { lose('movement (animation)'); continue; }
        if (k.name !== 'tspan' && k.name !== 'g') { odd = true; continue; }
        const own = without(k, 'x', 'y', 'dx', 'dy', 'id', 'xml:space');
        const next = [...attrs];
        for (const a of own) {
          const i = next.findIndex((b) => b.name === a.name);
          const joined = i >= 0 && (a.name === 'style' || a.name === 'class') ? `${next[i]!.value}${a.name === 'style' ? ';' : ' '}${a.value}` : a.value;
          if (i >= 0) next[i] = { name: a.name, value: joined }; else next.push(a);
          if (a.name !== 'style' && a.name !== 'class') { // an attribute here beats a style from further out
            const s = next.find((b) => b.name === 'style');
            if (s && s !== a) next[next.indexOf(s)] = { name: 'style', value: `${s.value};${a.name}:${a.value}` };
          }
        }
        const step = { ...here, ...Object.fromEntries(['x', 'y', 'dx', 'dy'].filter((n) => get(k, n) !== undefined).map((n) => [n, get(k, n)!])) };
        const before = runs.length;
        walk(k, next, step);
        if (runs.slice(before).some((r) => r.words.trim())) here = {};
      }
    };
    walk(text, without(text, 'x', 'y', 'dx', 'dy'), { x: get(text, 'x') ?? '0', y: get(text, 'y') ?? '0', ...(get(text, 'dx') ? { dx: get(text, 'dx') } : {}), ...(get(text, 'dy') ? { dy: get(text, 'dy') } : {}) });
    if (odd) return null;
    const keep = get(text, 'xml:space') === 'preserve';
    let y = 0;
    const out: Array<{ x: number; y: number; attrs: Attr[]; words: string; look: string }> = [];
    for (const r of runs) {
      if (!r.words.trim()) { if (out.length && r.words) out[out.length - 1]!.words += ' '; continue; }
      const em = px(prop({ name: '', attrs: r.attrs, kids: [] }, 'font-size'), 0, font) ?? font;
      const dx = r.dx === undefined ? 0 : px(r.dx, page.w, em), dy = r.dy === undefined ? 0 : px(r.dy, page.h, em);
      const look = JSON.stringify(r.attrs);
      if (r.x === undefined) {
        const last = out[out.length - 1];
        if (!last || r.y !== undefined || dx || dy || dx === null || dy === null || look !== last.look) return null;
        last.words += r.words; continue;
      }
      const ax = px(r.x, page.w, em), ay = r.y === undefined ? y : px(r.y, page.h, em);
      if (ax === null || ay === null || dx === null || dy === null) return null;
      y = ay + dy;
      out.push({ x: ax + dx, y, attrs: r.attrs, words: r.words, look });
    }
    if (!out.length) return null;
    return out.map((l, i) => ({
      name: 'text',
      attrs: [{ name: 'x', value: round(l.x) }, { name: 'y', value: round(l.y) }, ...l.attrs.filter((a) => i === 0 || a.name !== 'id')],
      kids: [keep ? l.words : l.words.replace(/\s+/g, ' ').trim()],
    }));
  };

  /** A stand-in for a pattern: the colour of a rect that fills its tile, or else a faint tint, so dots or thin lines don't become a solid block. */
  const standIn = (pat: El): { colour: string; faint: boolean } => {
    const solid = (v: string | undefined) => (v && !/^(none|transparent|url|inherit|currentColor|var)/i.test(v) ? v : undefined);
    let ink: string | undefined, base: string | undefined;
    const look = (el: El) => {
      for (const k of el.kids) if (isEl(k)) {
        const f = solid(prop(k, 'fill'));
        const spans = (side: string) => { const v = get(k, side) ?? ''; return v === '100%' || Number.parseFloat(v) >= Number.parseFloat(get(pat, side) ?? 'NaN'); };
        if (k.name === 'rect' && f && !base && spans('width') && spans('height')) base = f;
        ink ??= f ?? solid(prop(k, 'stroke'));
        look(k);
      }
    };
    look(pat);
    return base ? { colour: base, faint: false } : { colour: ink ?? '#808080', faint: true };
  };
  const clips: El[] = [];
  const cssColour = /(?:^|[;{\s])color\s*:/.test(css);

  /** The importer stretches a picture to its box; a browser keeps its shape unless told otherwise. */
  const fitPicture = (el: El): void => {
    const [align = 'xMidYMid', mode = 'meet'] = (get(el, 'preserveAspectRatio') ?? '').trim().split(/\s+/).filter(Boolean);
    const w = px(get(el, 'width'), page.w), h = px(get(el, 'height'), page.h);
    if (align === 'none' || !w || !h) return;
    const real = pictureSize(linkOf(el) ?? '');
    if (!real || Math.abs(real.w / real.h - w / h) < 0.005 * (w / h)) return;
    if (mode === 'slice') { lose('a picture cropped to its box: it is stretched to it instead'); return; }
    const k = Math.min(w / real.w, h / real.h), nw = real.w * k, nh = real.h * k;
    const room = (a: string, free: number) => (a === 'Min' ? 0 : a === 'Max' ? free : free / 2);
    set(el, 'x', round((px(get(el, 'x') ?? '0', page.w) ?? 0) + room(align.slice(1, 4), w - nw)));
    set(el, 'y', round((px(get(el, 'y') ?? '0', page.h) ?? 0) + room(align.slice(5, 8), h - nh)));
    set(el, 'width', round(nw)); set(el, 'height', round(nh)); changed = true;
  };

  /** What is drawn, walked once: the last repairs, and the list of what is left out. */
  const walk = (el: El, colour: string, font: number): void => {
    if (prop(el, 'display') === 'none') return;
    const seen = prop(el, 'visibility');
    if (seen === 'hidden' || seen === 'collapse') {
      const shows = (n: El): boolean => n.kids.some((k) => isEl(k) && (prop(k, 'visibility') === 'visible' || shows(k)));
      if (!shows(el)) { set(el, 'display', 'none'); changed = true; return; }
      lose('a hidden group with visible parts: all of it is drawn');
    }
    const c = prop(el, 'color');
    if (c && c !== 'inherit' && !/^currentcolor$/i.test(c)) colour = c;
    font = px(prop(el, 'font-size'), font, font) ?? font;
    for (const a of el.attrs) if (a.name !== 'id' && /currentcolor/i.test(a.value)) {
      if (cssColour) lose('a colour set by the style sheet for currentColor');
      a.value = a.value.replace(/currentcolor/gi, colour); changed = true;
    }
    for (const p of ['fill', 'stroke']) {
      const id = urlId(prop(el, p));
      const pat = id ? byId.get(id) : undefined;
      if (pat?.name !== 'pattern') continue;
      const link = linkOf(pat) ?? '';
      const { colour: tint, faint } = standIn(pat.kids.some(isEl) ? pat : byId.get(link.slice(1)) ?? pat);
      lose(`a pattern fill: ${faint ? 'a faint flat tint' : 'its background colour'} is drawn instead`);
      const st = get(el, 'style');
      for (const [name, value] of [[p, tint], ...(faint ? [[`${p}-opacity`, '0.25']] : [])] as Array<[string, string]>) {
        if (st) set(el, 'style', `${get(el, 'style')};${name}:${value}`);
        set(el, name, value);
      }
      changed = true;
    }
    const maskId = urlId(prop(el, 'mask'));
    if (maskId) {
      const mask = byId.get(maskId);
      const inside = mask?.kids.filter(isEl) ?? [];
      const one = inside.length === 1 && SHAPES.has(inside[0]!.name) ? inside[0]! : undefined;
      const white = one && /^(#fff(fff)?|white|rgb\(255,\s*255,\s*255\))$/i.test(prop(one, 'fill') ?? '')
        && ['stroke', 'opacity', 'fill-opacity', 'filter', 'mask', 'class', 'clip-path'].every((p) => { const v = prop(one, p); return v === undefined || v === 'none' || v === '1'; });
      if (white && !get(mask!, 'maskContentUnits') && get(el, 'mask') && !prop(el, 'clip-path')) {
        const cid = `${maskId}-clip`;
        if (!byId.has(cid)) {
          const clip: El = { name: 'clipPath', attrs: [{ name: 'id', value: cid }], kids: [copy(one!)] };
          byId.set(cid, clip); clips.push(clip);
        }
        el.attrs = without(el, 'mask'); set(el, 'clip-path', `url(#${cid})`); changed = true;
      } else lose('a mask: the whole shape is drawn');
    }
    if (['marker', 'marker-start', 'marker-mid', 'marker-end'].some((p) => urlId(prop(el, p)))) lose('arrowheads or line ends (marker)');
    const f = byId.get(urlId(prop(el, 'filter')) ?? '');
    if (f && f.kids.some((k) => isEl(k) && k.name !== 'feGaussianBlur')) lose('a filter effect other than blur (a shadow, for example)');
    if (el.name === 'image' && !/^(data:|https?:)/i.test((linkOf(el) ?? '').trim())) lose('a picture kept in a separate file (put it in the SVG as a data: address)');

    if (el.name === 'image') fitPicture(el);

    const kids: Node[] = [];
    for (const k of el.kids) {
      if (!isEl(k)) { kids.push(k); continue; }
      if (k.name === 'defs') { kids.push(k); continue; }
      if (HIDDEN.has(k.name)) { kids.push(k); continue; }
      if (MOVES.has(k.name)) { lose('movement (animation)'); kids.push(k); continue; }
      if (k.name === 'foreignObject') { lose('web page content (foreignObject)'); kids.push(k); continue; }
      walk(k, colour, font);
      if (k.name === 'text' && k.kids.some((n) => isEl(n))) {
        const kidEls = k.kids.filter(isEl);
        if (kidEls.some((n) => TEXTY.has(n.name) || n.name === 'g')) {
          const split = lines(k, px(prop(k, 'font-size'), font, font) ?? font);
          if (split) { kids.push(...split); changed = true; continue; }
          const curved = JSON.stringify(k.kids).includes('"name":"textPath"');
          if (curved && get(k, 'y') === undefined) {
            const find = (n: El): string | undefined => { for (const c3 of n.kids) if (isEl(c3)) { const r = c3.name === 'textPath' ? linkOf(c3) : find(c3); if (r) return r; } return undefined; };
            const at = /^\s*[Mm]\s*([-+\d.eE]+)[\s,]+([-+\d.eE]+)/.exec(get(byId.get((find(k) ?? '').slice(1)) ?? k, 'd') ?? '');
            if (at) { set(k, 'x', at[1]!); set(k, 'y', at[2]!); changed = true; }
          }
          lose(curved ? 'text along a curve: drawn as a straight line' : 'a different look or offset inside one line of text: the line is drawn in one style');
        }
      }
      if (k.name === 'text' && /[\s,]\S/.test((get(k, 'x') ?? '').trim())) lose('letters placed one by one: the text is drawn as one run');
      kids.push(k);
    }
    el.kids = kids;
  };
  // CSS variables: the importer reads var(--x) as black. One value for the name in the whole file is that value.
  const vars = new Map<string, string | null>();
  const readVars = (text: string) => { for (const m of text.matchAll(/(--[\w-]+)\s*:\s*([^;{}]+)/g)) { const v = m[2]!.trim(); vars.set(m[1]!, vars.has(m[1]!) && vars.get(m[1]!) !== v ? null : v); } };
  const fillVars = (text: string, depth = 0): string => (depth > 5 || !text.includes('var(') ? text : fillVars(text.replace(/var\(\s*(--[\w-]+)\s*(?:,([^()]*))?\)/g, (all, n: string, other?: string) => {
    const v = vars.get(n);
    if (v === undefined && other !== undefined) return other.trim();
    if (!v) { lose('a style that uses a CSS variable with no single value'); return 'black'; }
    return v;
  }), depth + 1));
  if (src.includes('var(')) {
    readVars(css);
    const styles = (el: El, run: (el: El) => void): void => { run(el); for (const k of el.kids) if (isEl(k)) styles(k, run); };
    styles(root, (el) => readVars(get(el, 'style') ?? ''));
    styles(root, (el) => {
      for (const a of el.attrs) if (a.value.includes('var(')) { a.value = fillVars(a.value); changed = true; }
      if (el.name === 'style') el.kids = el.kids.map((k) => { if (isEl(k) || !k.includes('var(')) return k; changed = true; return fillVars(k); });
    });
  }

  walk(root, 'black', 16);
  if (clips.length) root.kids.unshift({ name: 'defs', attrs: [], kids: clips });

  if (/@keyframes|(?:^|[;{\s])animation(?:-name)?\s*:/.test(css)) lose('movement (animation)');
  if (/[;{\s]mask(?:-image)?\s*:\s*url/.test(css)) lose('a mask: the whole shape is drawn');
  if (/[;{\s]marker(?:-\w+)?\s*:\s*url/.test(css)) lose('arrowheads or line ends (marker)');

  const notDrawn = [...lost].map(([what, n]) => (n > 1 ? `${what} (${n} times)` : what));
  if (!changed) return { svg: src, notDrawn };
  const out: string[] = [];
  if (!get(root, 'xmlns:xlink')) root.attrs.push({ name: 'xmlns:xlink', value: 'http://www.w3.org/1999/xlink' });
  for (const n of doc) write(n, out);
  return { svg: out.join(''), notDrawn };
}
