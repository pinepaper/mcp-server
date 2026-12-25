/**
 * The drawing part of the design graph: functions a drawing can call for what is hard to get right by hand. An assistant
 * looks one up (pinepaper_draw {find}), reads two lines, and calls it like the other helpers. Only those a drawing calls are sent
 * with it. They give places and shapes; how the thing looks stays the drawing's own.
 *
 * This list is the one place they are described. It is read by the lookup, by pinepaper_query_ontology (drawing_functions),
 * and by the record kept of each film (ontology/designs.ts), so the films that use one can be found by its name.
 *
 * Each source is the body of a function that returns the helper. It runs in the sealed worker beside kit.ts and may use its
 * names. `chance(seed)` gives random numbers of its own: a maze made in every frame is the same maze.
 */
import { codeAlone } from '../source.js';
import { PEN_LETTERS } from './letters.js';
import { STUDIO_MAZE, STUDIO_WORD_SEARCH } from './studio.js';

export interface Part { name: string; makes: string; words: string; call: string; example: string; source: string;
  /** What must be given, in order: n number, t text, l list, p points, f function. A wrong call is refused by name instead of painting nothing. */
  takes: string }

export const PARTS: readonly Part[] = [
  {
    name: 'maze', takes: 'x:n y:n w:n h:n', makes: 'a maze with exactly one way through, and that way', words: 'labyrinth puzzle printable worksheet path game kids',
    call: 'maze(x,y,w,h,{level:"easy"|"medium"|"hard"|"expert", seed:1}) = {walls:[[[x,y],[x,y]],..], path:[[x,y],..] the way through, start:[x,y] top left, end:[x,y] bottom right, cell}',
    example: 'const m = maze(80,200,656,760,{level:"medium"}); then in draw: for (const s of m.walls) line(s,4,"#222"); line(m.path,8,"#e44") only on the answer page',
    source: `${STUDIO_MAZE}
return (x, y, w, h, o = {}) => {
  const level = o.level || 'medium';
  if (!DIFFICULTY_CELLS[level]) throw new Error('maze level is ' + Object.keys(DIFFICULTY_CELLS).join(', '));
  const g = gridFor(w, h, { difficulty: level }), m = carveMaze(g.cols, g.rows, chance(o.seed));
  const X = x + (w - g.cols * g.cell) / 2, Y = y + (h - g.rows * g.cell) / 2, on = (a, b) => [X + a * g.cell, Y + b * g.cell];
  const start = on(.5, 0), end = on(g.cols - .5, g.rows);
  return { walls: wallRuns(m).map((r) => [on(r[0], r[1]), on(r[2], r[3])]), path: [start, ...solveMaze(m).map((i) => on(i % g.cols + .5, Math.floor(i / g.cols) + .5)), end], start, end, cell: g.cell, cols: g.cols, rows: g.rows };
};`,
  },
  {
    name: 'wordSearch', takes: 'words:l x:n y:n size:n', makes: 'a word search with every word in it once, and where each is', words: 'puzzle find words letters grid printable worksheet game kids',
    call: 'wordSearch(["APPLE",..],x,y,size,{cells:12, seed:1}) = {letters:[[letter,x,y],..], answers:[{word, from:[x,y], to:[x,y]},..], cell} for a square of that size; A to Z only',
    example: 'const ws = wordSearch(["APPLE","PEAR"],108,220,600); in draw: for (const [c,X,Y] of ws.letters) say(c,X,Y,ws.cell*.62,"#222"); answers: line([a.from,a.to],ws.cell*.8,"rgba(255,200,0,.5)")',
    source: `${STUDIO_WORD_SEARCH}
return (words, x, y, size, o = {}) => {
  if (!words.length) throw new Error('wordSearch needs a list of words');
  const plain = words.map((w) => String(w).toUpperCase().replace(/[\\s'-]/g, ''));
  const odd = plain.findIndex((w) => !/^[A-Z]{2,20}$/.test(w));
  if (odd >= 0) throw new Error('wordSearch takes words of 2 to 20 letters A to Z, not "' + words[odd] + '"');
  if (new Set(plain).size < plain.length) throw new Error('wordSearch has a word twice');
  const rand = chance(o.seed), ways = [[0, 1], [1, 0], [1, 1], [1, -1], [0, -1], [-1, 0], [-1, -1], [-1, 1]];
  for (let n = Math.max(6, o.cells || 12, ...plain.map((w) => w.length)); n <= 20; n++) for (let tries = 0; tries < 40; tries++) {
    const g = generateWordSearch({ words: plain, size: n }, rand);
    if (g.dropped.length) continue;
    // Nowhere else may the letters spell a word again, by chance or across two words. Only inside a longer word (EEL in STEEL).
    const lines = g.placed.map((p) => new Set([...p.word].map((_, k) => (p.row + k * DIRECTIONS[p.dir][0]) * n + p.col + k * DIRECTIONS[p.dir][1])));
    const spells = (w, r, c, dr, dc) => { const own = []; for (let k = 0; k < w.length; k++) { const R = r + k * dr, C = c + k * dc; if (!g.grid[R] || g.grid[R][C] !== w[k]) return null; own.push(R * n + C); } return own; };
    const twice = plain.some((w) => g.grid.some((row, r) => row.some((_, c) => ways.some(([dr, dc]) => { const own = spells(w, r, c, dr, dc); return own && !lines.some((l) => own.every((i) => l.has(i))); }))));
    if (twice) continue;
    const cell = size / n, on = (r, c) => [x + (c + .5) * cell, y + (r + .5) * cell];
    return { letters: g.grid.flatMap((row, r) => row.map((l, c) => [l, ...on(r, c)])), answers: plain.map((w, i) => { const p = g.placed.find((q) => q.word === w); return { word: String(words[i]), from: on(p.row, p.col), to: on(p.endRow, p.endCol) }; }), cell, cells: n };
  }
  throw new Error('wordSearch could not place every word: use fewer or shorter words');
};`,
  },
  {
    name: 'tracing', takes: 'text:t x:n y:n w:n h:n', makes: 'one row of handwriting practice: guide lines, a letter to copy, then the same in dots to trace', words: 'letters handwriting writing practice worksheet dotted alphabet numbers name school kids printable',
    call: 'tracing(text,x,y,w,h,{model:true, color:"#222", dots:"#8a8f98", guide:"#9db7d5", times}) draws a row in that box; as many copies as fit, or times',
    example: 'in draw: ["Aa","Bb","cat"].forEach((s,i)=>tracing(s,60,220+i*150,696,120))',
    source: `const PEN = ${JSON.stringify(PEN_LETTERS)};
return (text, x, y, w, h, o = {}) => {
  const said = String(text), letters = [...said], pen = letters.every((c) => PEN[c]), dots = o.dots || '#8a8f98', color = o.color || '#222', guide = o.guide || '#9db7d5';
  let k = h / 140; const GAP = 20;
  cx.save();
  const face = o.font || 'Poppins';
  const wide = () => { if (pen) return letters.reduce((a, c) => a + PEN[c][0] + GAP, -GAP) * k; cx.font = 100 * k * 1.35 + 'px "' + face + '"'; return cx.measureText(said).width; };
  if (wide() > w * .94) k *= w * .94 / wide();
  const one = wide(), gap = 52 * k, base = y + 100 * h / 140, copies = Math.max(1, Math.min(o.times || 99, Math.floor((w * .97 + gap) / (one + gap))));
  const rule = (Y, dash) => { cx.beginPath(); cx.moveTo(x, Y); cx.lineTo(x + w, Y); cx.setLineDash(dash ? [h * .07, h * .05] : []); cx.lineWidth = Math.max(1, h * .012); cx.strokeStyle = guide; cx.lineCap = 'butt'; cx.stroke(); };
  rule(base - 100 * k); rule(base - 50 * k, true); rule(base);
  cx.lineCap = cx.lineJoin = 'round';
  for (let i = 0; i < copies; i++) {
    const solid = i === 0 && o.model !== false;
    cx.save(); cx.translate(x + w * .015 + i * (one + gap), base - 100 * k); cx.strokeStyle = solid ? color : dots;
    if (pen) {
      cx.scale(k, k); cx.lineWidth = solid ? 7 : 5; cx.setLineDash(solid ? [] : [.01, 10]);
      for (const c of letters) { if (PEN[c][1]) cx.stroke(new Path2D(PEN[c][1])); cx.translate(PEN[c][0] + GAP, 0); }
    } else {
      cx.textAlign = 'left'; cx.textBaseline = 'alphabetic'; cx.lineWidth = 2.4 * k; cx.setLineDash(solid ? [] : [.01, 6 * k]);
      if (solid) { cx.fillStyle = color; cx.fillText(said, 0, 100 * k); } else cx.strokeText(said, 0, 100 * k);
    }
    cx.restore();
  }
  cx.restore();
  return copies;
};`,
  },
  {
    name: 'walker', takes: 'x:n ground:n height:n', makes: 'where every joint of a walking person is; the feet stay put on the ground', words: 'walk walking person people man woman child character figure legs stroll run step stick',
    call: 'walker(x,ground,height,{from:x where the walk began, dir:1|-1, stop:0..1 comes to stand, stride:1}) = {head, neck, shoulder, hip, near:{knee,ankle,heel,toe,elbow,hand}, far:{same}}, each [x,y]',
    example: 'const X = lerp(-100,700,prog(t,0,4)), p = walker(X,860,420,{from:-100,stop:prog(t,4,4.4)}); draw far limbs, body, near limbs: line([p.hip,p.near.knee,p.near.ankle],34,"#345"); poly([p.near.heel,p.near.ankle,p.near.toe],"#222")',
    source: `return (x, ground, h, o = {}) => {
  const dir = o.dir < 0 ? -1 : 1, S = .62 * h * Math.min(1.1, o.stride || 1), stop = smooth(o.stop || 0), d = (x - (o.from || 0)) * dir, L = .25 * h, F = .125 * h, A = .045 * h;
  const deg = Math.PI / 180, turn = (v, q) => [v[0] * Math.cos(q) - v[1] * Math.sin(q), v[0] * Math.sin(q) + v[1] * Math.cos(q)], add = (a, b) => [a[0] + b[0], a[1] + b[1]];
  // A foot as heel, toe and ankle about the point that touches the ground; forward is +x, up is -y.
  const foot = (at, q) => (q >= 0 ? { toe: at, heel: add(at, turn([-F, 0], q)), ankle: add(at, turn([-F * .78, -A], q)) } : { heel: at, toe: add(at, turn([F, 0], q)), ankle: add(at, turn([F * .22, -A], q)) });
  // While it carries weight a foot does not move on the ground: over the ground it goes back exactly as fast as the body goes on.
  const planted = (p) => { const heel = (.3 - p) * S - F * .22; return p < .1 ? foot([heel, 0], lerp(-18, 0, p / .1) * deg) : p > .36 ? foot([heel + F, 0], lerp(0, 48, smooth((p - .36) / .24)) * deg) : { heel: [heel, 0], toe: [heel + F, 0], ankle: [heel + F * .22, -A] }; };
  const leg = (p) => {
    if (p <= .6) return planted(p);
    const u = (p - .6) / .4, a = planted(.6).ankle, b = planted(0).ankle, m = -S * .4, u2 = u * u, u3 = u2 * u;
    const ax = (2 * u3 - 3 * u2 + 1) * a[0] + (u3 - 2 * u2 + u) * m + (3 * u2 - 2 * u3) * b[0] + (u3 - u2) * m, ay = lerp(a[1], b[1], smooth(u)) - Math.sin(Math.PI * u) * .035 * h, q = lerp(48, -18, smooth(u * 1.15)) * deg;
    return { ankle: [ax, ay], heel: add([ax, ay], turn([-F * .22, A], q)), toe: add([ax, ay], turn([F * .78, A], q)) };
  };
  const phase = wrap(d / S, 1), bob = Math.cos(phase * TAU * 2) * .02 * h * (1 - stop), hip = [0, -(.522 * h - bob + .02 * h * stop)];
  const lean = (1 - stop) * 3 * deg, neck = add(hip, turn([0, -.31 * h], lean)), shoulder = add(hip, turn([0, -.275 * h], lean)), head = add(neck, turn([0, -.09 * h], lean * .5));
  const on = (v) => [x + v[0] * dir, ground + v[1]];
  const side = (p, apart) => {
    const f = leg(p), rest = { heel: [apart - F * .22, 0], toe: [apart + F * .78, 0], ankle: [apart, -A] }, up = Math.sin(Math.PI * stop) * .02 * h * (p > .5 ? 1 : 0);
    const g = {}; for (const n of ['heel', 'toe', 'ankle']) g[n] = [lerp(f[n][0], rest[n][0], stop), lerp(f[n][1], rest[n][1], stop) - up];
    // An arm swings against the leg of its own side.
    const swing = lerp(-Math.cos(p * TAU) * 24, 2, stop) * deg, bend = lerp(22 - Math.cos(p * TAU) * 10, 8, stop) * deg, elbow = add(shoulder, turn([0, .165 * h], -swing)), hand = add(elbow, turn([0, .155 * h], -swing - bend));
    return { knee: on(ik(hip, g.ankle, L, L, -1)), ankle: on(g.ankle), heel: on(g.heel), toe: on(g.toe), elbow: on(elbow), hand: on(hand) };
  };
  return { head: on(head), neck: on(neck), shoulder: on(shoulder), hip: on(hip), near: side(phase, .02 * h), far: side(wrap(phase + .5, 1), -.02 * h), size: h };
};`,
  },
  {
    name: 'chart', takes: 'values:l x:n y:n w:n h:n', makes: 'bars, a line and round axis numbers that match the figures', words: 'bar line graph data statistics numbers report growth sales plot axis infographic percent',
    call: 'chart([3,8,5],x,y,w,h,{u:0..1 grown so far, min, max, gap:.35}) = {bars:[{x,y,w,h,v grown value, value, cx},..], line:[[x,y],..] as far as u, points:[[x,y],..], ticks:[{v,y,label},..], zero:y}',
    example: 'const c = chart(sales,140,160,800,420,{u:out(prog(t,.4,2))}); for (const k of c.ticks) { line([[140,k.y],[940,k.y]],1,"#ddd"); say(k.label,110,k.y,22,"#777") } for (const b of c.bars) { box(b.x,b.y,b.w,b.h,8,"#2a7"); say(Math.round(b.v),b.cx,b.y-22,28,"#222") }',
    source: `return (values, x, y, w, h, o = {}) => {
  const vs = values, bad = vs.findIndex((v) => typeof v !== 'number' || !Number.isFinite(v));
  if (!vs.length || bad >= 0) throw new Error(vs.length ? 'chart takes numbers, and value ' + (bad + 1) + ' is ' + JSON.stringify(vs[bad]) : 'chart needs a list of numbers');
  const low = o.min === undefined ? Math.min(0, ...vs) : o.min, high = o.max === undefined ? Math.max(0, ...vs) : o.max, span = high - low || 1;
  const rough = span / 4, ten = Math.pow(10, Math.floor(Math.log10(rough))), step = [1, 2, 2.5, 5, 10].find((m) => m * ten >= rough * .999) * ten;
  const from = o.min === undefined ? Math.floor(low / step + 1e-9) * step : low, to = o.max === undefined ? Math.ceil(high / step - 1e-9) * step || step : high;
  const u = clamp(o.u === undefined ? 1 : o.u), Y = (v) => y + h - (v - from) / (to - from) * h, zero = Y(clamp(0, from, to)), each = w / vs.length, gap = o.gap === undefined ? .35 : o.gap;
  const digits = Math.max(0, Math.min(6, -Math.floor(Math.log10(step) + 1e-9) + (Math.abs(step / ten - 2.5) < 1e-6 ? 1 : 0))), label = (v) => v.toFixed(digits).replace(/^-(0(\\.0+)?)$/, '$1').replace(/\\B(?=(\\d{3})+(?!\\d))(?<!\\.\\d*)/g, ',');
  const ticks = []; for (let i = Math.ceil(from / step - 1e-9); i * step <= to + step * 1e-6; i++) ticks.push({ v: i * step, y: Y(i * step), label: label(i * step) });
  const points = vs.map((v, i) => [x + (i + .5) * each, Y(v)]), far = u * (vs.length - 1), n = Math.floor(far), line = points.slice(0, n + 1);
  if (far > n) line.push([lerp(points[n][0], points[n + 1][0], far - n), lerp(points[n][1], points[n + 1][1], far - n)]);
  return { bars: vs.map((value, i) => { const top = lerp(zero, Y(value), u); return { x: x + (i + gap / 2) * each, y: Math.min(top, zero), w: each * (1 - gap), h: Math.abs(zero - top), v: value * u, value, cx: x + (i + .5) * each }; }), line, points, ticks, zero };
};`,
  },
  {
    name: 'fit', takes: 'oldWidth:n oldHeight:n drawing:f', makes: 'a drawing made for one shape placed whole in another, such as square to tall or wide', words: 'resize reframe size shape aspect vertical portrait landscape story reel tall wide square format',
    call: 'fit(oldWidth,oldHeight,(e)=>{..draw with the old numbers..},{x:.5,y:.5 where it sits, cover:false}); e = {left,top,right,bottom} of the new frame in the old numbers',
    example: 'a square film made tall in one call: {from:"a.mp4",width:1080,height:1920,output:"tall.mp4",change:{"its line that paints the backdrop":"the same line fit(1080,1080,(e)=>{","its last line":"the same line },{y:.6});"}}. A ground inside runs from e.left to e.right, down to e.bottom',
    source: `return (w0, h0, fn, o = {}) => {
  const k = (o.cover ? Math.max : Math.min)(frame.width / w0, frame.height / h0), X = (frame.width - w0 * k) * (o.x === undefined ? .5 : o.x), Y = (frame.height - h0 * k) * (o.y === undefined ? .5 : o.y), was = across;
  cx.save(); cx.translate(X, Y); cx.scale(k, k); across = w0;
  try { fn({ left: 0 - X / k, top: 0 - Y / k, right: (frame.width - X) / k, bottom: (frame.height - Y) / k }); } finally { across = was; cx.restore(); }
};`,
  },
  {
    name: 'along', takes: 'pts:p u:n', makes: 'the place and direction part way along a curve, at an even speed', words: 'path route road follow motion move travel plane car bee flight trail curve map',
    call: 'along(pts,u 0..1,{closed:false}) = [x,y,angle] on the same soft curve that line(pts,w,color,true) draws',
    example: 'const [X,Y,a] = along(route,smooth(prog(t,0,4))); line(route,6,"#ccc",true); at(X,Y,a,1,()=>{..a plane that points right..})',
    source: `return (pts, u, o = {}) => curve(pts, o.closed).at(clamp(u));`,
  },
  {
    name: 'textOn', takes: 'text:t pts:p size:n color:t', makes: 'words set letter by letter along a curve', words: 'text curved arc circle badge logo stamp ring lettering curve path arch',
    call: 'textOn(text,pts,size,color,{font,weight,space:px,start:.5 the middle of the words along the curve,lift:px off it,closed,edge,edgeWidth}); shrinks to fit the curve',
    example: 'an arch: const arch = Array.from({length:13},(_,i)=>[540+300*Math.cos(Math.PI*(1+i/12)),500+300*Math.sin(Math.PI*(1+i/12))]); textOn("OPEN LATE",arch,72,"#222",{font:"Bebas Neue"})',
    source: `return (text, pts, size, color, o = {}) => {
  const c = curve(pts, o.closed), letters = [...String(text)];
  cx.save(); cx.textAlign = 'center'; cx.textBaseline = 'alphabetic'; cx.lineJoin = 'round';
  const set = (s) => { cx.font = ((o.weight || '') + ' ' + s + 'px "' + (o.font || 'Poppins') + '"').trim(); }, space = o.space || 0;
  const widths = () => letters.map((l) => cx.measureText(l).width + space * size / size0), size0 = size;
  set(size); let ws = widths(), all = ws.reduce((a, b) => a + b, 0);
  if (all > c.length) { size *= c.length / all; set(size); ws = widths(); all = ws.reduce((a, b) => a + b, 0); }
  let s = Math.max(0, Math.min(c.length - all, c.length * (o.start === undefined ? .5 : o.start) - all / 2));
  letters.forEach((l, i) => {
    const [X, Y, a] = c.at((s + ws[i] / 2) / c.length); s += ws[i];
    cx.save(); cx.translate(X, Y); cx.rotate(a); cx.translate(0, -(o.lift || 0));
    if (o.edge) { cx.strokeStyle = o.edge; cx.lineWidth = o.edgeWidth || size * .14; cx.strokeText(l, 0, 0); }
    cx.fillStyle = color; cx.fillText(l, 0, 0); cx.restore();
  });
  cx.restore();
};`,
  },
];

/** What the functions above share: random numbers from a seed, and the soft curve of kit.ts measured along its length. */
const SHARED = String.raw`
const chance = (seed) => { let s = (Math.imul(Math.round(seed === undefined ? 1 : Number(seed) || 0) + 1, 0x9e3779b1)) | 0; return () => { s = (s + 0x6d2b79f5) | 0; let z = Math.imul(s ^ (s >>> 15), 1 | s); z = (z + Math.imul(z ^ (z >>> 7), 61 | z)) ^ z; return ((z ^ (z >>> 14)) >>> 0) / 4294967296; }; };
const checked = (name, call, takes, fn) => {
  const wants = takes.split(' ').map((q) => q.split(':')), num = (v) => typeof v === 'number' && Number.isFinite(v);
  const is = { n: [num, 'a number'], t: [(v) => typeof v === 'string' || num(v), 'text'], l: [Array.isArray, 'a list'], f: [(v) => typeof v === 'function', 'a function'], p: [(v) => Array.isArray(v) && v.length > 1 && v.every((q) => Array.isArray(q) && num(q[0]) && num(q[1])), 'a list of two or more [x,y]'] };
  return (...given) => {
    wants.forEach(([what, kind], i) => { if (!is[kind][0](given[i])) { let had; try { had = typeof given[i] === 'number' ? String(given[i]) : JSON.stringify(given[i]); } catch (e) { had = typeof given[i]; } throw new Error(name + ': ' + what + ' must be ' + is[kind][1] + ', not ' + String(had || (given[i] === undefined ? 'left out' : typeof given[i])).slice(0, 60) + '. Call it as ' + call); } });
    return fn(...given);
  };
};
const curve = (pts, closed) => {
  const n = pts.length, P = (i) => (closed ? pts[(i + n) % n] : pts[clamp(i, 0, n - 1)]), dots = [[pts[0][0], pts[0][1], 0]];
  if (n < 2) return { length: 0, at: () => [pts[0][0], pts[0][1], 0] };
  for (let i = 0; i < (closed ? n : n - 1); i++) {
    const a = P(i - 1), b = P(i), c = P(i + 1), d = P(i + 2), p = n < 3 ? [b, b, c, c] : [b, [b[0] + (c[0] - a[0]) / 6, b[1] + (c[1] - a[1]) / 6], [c[0] - (d[0] - b[0]) / 6, c[1] - (d[1] - b[1]) / 6], c];
    for (let k = 1; k <= 24; k++) { const u = k / 24, v = 1 - u, q = [0, 1].map((j) => v * v * v * p[0][j] + 3 * v * v * u * p[1][j] + 3 * v * u * u * p[2][j] + u * u * u * p[3][j]), was = dots[dots.length - 1]; dots.push([q[0], q[1], was[2] + Math.hypot(q[0] - was[0], q[1] - was[1])]); }
  }
  const length = dots[dots.length - 1][2];
  return { length, at: (u) => {
    const s = u * length; let lo = 1, hi = dots.length - 1;
    while (lo < hi) { const m = (lo + hi) >> 1; if (dots[m][2] < s) lo = m + 1; else hi = m; }
    const a = dots[lo - 1], b = dots[lo], k = b[2] > a[2] ? (s - a[2]) / (b[2] - a[2]) : 0;
    return [lerp(a[0], b[0], k), lerp(a[1], b[1], k), Math.atan2(b[1] - a[1], b[0] - a[0])];
  } };
};
`;

/** The functions a drawing calls, by its code alone: a name in a word or a comment is not a call. */
export function partsUsed(source: string): string[] {
  const code = codeAlone(source);
  return PARTS.filter((p) => new RegExp(`(?<![\\w$.])${p.name}\\s*\\(`).test(code) && !new RegExp(`\\bfunction\\s+${p.name}\\b|\\b(?:const|let|var)\\s+${p.name}\\s*=`).test(code)).map((p) => p.name);
}
/** The call alone, without what it gives back. */
const callOf = (p: Part) => p.call.split(/ = | draws |; /)[0]!;
/** Their code, to run before the drawing; nothing when it calls none. */
export function partsSource(names: readonly string[]): string {
  return names.length ? SHARED + PARTS.filter((p) => names.includes(p.name)).map((p) => `const ${p.name} = checked(${JSON.stringify(p.name)}, ${JSON.stringify(callOf(p))}, ${JSON.stringify(p.takes)}, (() => {\n${p.source}\n})());\n`).join('') : '';
}

/** What fits a search, best first; every word counts and none has to. */
export function findParts(ask: string): Part[] {
  const terms = ask.toLowerCase().split(/[^a-z0-9]+/).filter((t) => t.length > 2).map((t) => t.replace(/(ing|s)$/, ''));
  const score = (p: Part) => { const name = p.name.toLowerCase(), text = p.words.split(' '); return terms.reduce((n, t) => n + (name === t || (t.length > 3 && name.includes(t)) ? 3 : 0) + (text.some((w) => w === t || w.replace(/(ing|s)$/, '') === t) ? 1 : 0), 0); };
  return PARTS.map((p) => ({ p, n: score(p) })).filter((x) => x.n > 0).sort((a, b) => b.n - a.n).map((x) => x.p);
}
/** The lookup's reply: how to call each one that fits, or every name with what it makes. */
export function partsText(ask: string): string {
  const found = findParts(ask).slice(0, 4), names = found.map((p) => p.name);
  if (!found.length) return `Nothing fits ${JSON.stringify(ask.slice(0, 80))}: draw it yourself. There are: ${PARTS.map((p) => `${p.name} (${p.makes})`).join('; ')}. {find:"name"} shows how to call one.`;
  return `${found.map((p) => `${p.name}: ${p.makes}.\n ${p.call}\n ${p.example}`).join('\n')}\nCall ${names.length > 1 ? 'them' : 'it'} in the drawing like line() or say(): already there, nothing to load. The look is yours to draw.`;
}
