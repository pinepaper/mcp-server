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
import { jsLiteral } from '../../utils/js-literal.js';

export interface Part { name: string; makes: string; words: string; call: string; example: string; source: string;
  /** What must be given, in order: n number, t text, l list, p points. A wrong call is refused by name instead of painting nothing. */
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
    name: 'tracing', takes: 'text:t x:n y:n w:n h:n', makes: 'one row of handwriting practice: guide lines, a letter to copy, then the same in dots to trace, each with a dot where the pen starts; on rows from 96 high the letter to copy has its strokes numbered', words: 'letters handwriting writing practice worksheet dotted alphabet numbers name school kids printable',
    call: 'tracing(text,x,y,w,h,{model:true, color:"#222", dots:"#8a8f98", guide:"#9db7d5", start:"#2e8b47"|false, times}) fills the row in that box: as many copies as fit, or times',
    example: 'in draw, 120 high for a small child: ["r","Aa","cat"].forEach((s,i)=>tracing(s,60,220+i*150,696,120))',
    source: `const PEN = ${jsLiteral(PEN_LETTERS)};
return (text, x, y, w, h, o = {}) => {
  const said = String(text), letters = [...said], pen = letters.every((c) => PEN[c]), dots = o.dots || '#8a8f98', color = o.color || '#222', guide = o.guide || '#9db7d5';
  // Where the pen starts, on a letter or two; the order of the strokes on one letter to copy, where the numbers have room.
  const start = o.start === false || !pen || letters.length > 2 ? '' : typeof o.start === 'string' ? o.start : '#2e8b47', order = start && letters.length === 1 && o.model !== false && h >= 96 && PEN[said][2];
  let k = h / 140; const GAP = 20;
  cx.save();
  const face = o.font || 'Poppins';
  const wide = () => { if (pen) return letters.reduce((a, c) => a + PEN[c][0] + GAP, -GAP) * k; cx.font = 100 * k * 1.35 + 'px "' + face + '"'; return cx.measureText(said).width; };
  if (wide() > w * .94) k *= w * .94 / wide();
  // The copies stand in columns across the whole row, so rows of different letters line up.
  const one = wide(), pad = start && letters.length === 1 ? 25 * k : 0, left = x + w * .015 + pad, room = w * .97 - pad, gap = 64 * k, base = y + 100 * h / 140;
  const copies = Math.max(1, Math.min(o.times || 99, Math.floor((room + gap) / (one + gap)))), column = room / copies;
  const rule = (Y, dash) => { cx.beginPath(); cx.moveTo(x, Y); cx.lineTo(x + w, Y); cx.setLineDash(dash ? [h * .07, h * .05] : []); cx.lineWidth = Math.max(1, h * .012); cx.strokeStyle = guide; cx.lineCap = 'butt'; cx.stroke(); };
  rule(base - 100 * k); rule(base - 50 * k, true); rule(base);
  cx.lineCap = cx.lineJoin = 'round';
  const spot = (X, Y, r) => { cx.beginPath(); cx.arc(X, Y, r, 0, TAU); cx.fill(); };
  for (let i = 0; i < copies; i++) {
    const solid = i === 0 && o.model !== false;
    cx.save(); cx.translate(left + i * column, base - 100 * k); cx.strokeStyle = solid ? color : dots;
    if (pen) {
      cx.scale(k, k); cx.lineWidth = solid ? 7 : 5; cx.setLineDash(solid ? [] : [.01, 10]);
      for (const c of letters) {
        const [across, strokes] = PEN[c];
        if (strokes) cx.stroke(new Path2D(strokes));
        if (strokes && start && !(solid && order)) { const [X, Y] = strokes.slice(1).split(' '); cx.fillStyle = start; spot(+X, +Y, Math.max(5, 2.6 / k)); }
        cx.translate(across + GAP, 0);
      }
      if (solid && order) {
        const r = 8.5;
        cx.translate(-PEN[said][0] - GAP, 0); cx.textAlign = 'center'; cx.textBaseline = 'middle'; cx.font = '700 ' + r * 1.45 + 'px "Poppins"';
        for (let n = 0; n < order.length; n += 2) { cx.fillStyle = start; spot(order[n], order[n + 1], r); cx.fillStyle = '#fff'; cx.fillText(n / 2 + 1, order[n], order[n + 1] + r * .1); }
      }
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
    call: 'walker(x,ground,height,{from:x where walk began, dir:1|-1, stop:0..1, stride:1, t:seconds for breath/head}) = {head, neck, shoulder, hip, torsoAngle, headTilt, hipTwist, groundShadow:[x,y,rx,ry], stepPhase, near:{knee,ankle,heel,toe,elbow,hand}, far:{same}}',
    example: 'const p=walker(X,860,420,{from:-100,t}); oval(...p.groundShadow,"rgba(0,0,0,.2)"); far limbs darker, shade() torso, near limbs: line([p.hip,p.near.knee,p.near.ankle],34,"#345"); poly([p.near.heel,p.near.ankle,p.near.toe],"#222")',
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
  const breath = o.t ? Math.sin(o.t * TAU / 3.1) * .005 * h : 0;
  const lean = (1 - stop) * 3 * deg, neck = add(hip, turn([0, -.31 * h + breath], lean)), shoulder = add(hip, turn([0, -.275 * h + breath], lean)), head = add(neck, turn([0, -.09 * h], lean * .5));
  const on = (v) => [x + v[0] * dir, ground + v[1]];
  const side = (p, apart) => {
    const f = leg(p), rest = { heel: [apart - F * .22, 0], toe: [apart + F * .78, 0], ankle: [apart, -A] }, up = Math.sin(Math.PI * stop) * .02 * h * (p > .5 ? 1 : 0);
    const g = {}; for (const n of ['heel', 'toe', 'ankle']) g[n] = [lerp(f[n][0], rest[n][0], stop), lerp(f[n][1], rest[n][1], stop) - up];
    // An arm swings against the leg of its own side, with subtle forearm follow-through lag.
    const swing = lerp(-Math.cos(p * TAU) * 24, 2, stop) * deg, bend = lerp(22 - Math.cos(p * TAU) * 10 - Math.sin(p * TAU) * 6, 8, stop) * deg, elbow = add(shoulder, turn([0, .165 * h], -swing)), hand = add(elbow, turn([0, .155 * h], -swing - bend));
    return { knee: on(ik(hip, g.ankle, L, L, -1)), ankle: on(g.ankle), heel: on(g.heel), toe: on(g.toe), elbow: on(elbow), hand: on(hand) };
  };
  const headTilt = (lean * .5 + (o.t ? Math.sin(o.t * 1.4) * .025 : 0)) * dir;
  const hipTwist = Math.sin(phase * TAU) * 4.5 * deg * (1 - stop) * dir;
  const spread = 1 + Math.abs(Math.sin(phase * TAU)) * .16 * (1 - stop);
  const groundShadow = [x, ground, .13 * h * spread, .024 * h];
  return { head: on(head), neck: on(neck), shoulder: on(shoulder), hip: on(hip), torsoAngle: lean * dir, headTilt, hipTwist, groundShadow, stepPhase: phase, near: side(phase, .02 * h), far: side(wrap(phase + .5, 1), -.02 * h), size: h };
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
  {
    name: 'titleBlock', takes: 'title:t x:n y:n width:n', makes: 'a title with a second line, a rule and a button that keep clear of each other, in sizes that fit', words: 'title heading headline subtitle lockup button pill caption greeting card wish hero',
    call: 'titleBlock(title,x middle,y top,width,{sub,button,rule:true,color,subColor,buttonColor,buttonText,font,subFont,size:most px,titleIn,subIn,buttonIn:0..1 how far each has come in}) = {title,rule,sub,button: each [x,y,w,h], size, bottom}; draws it',
    example: 'const b = titleBlock("Merry Christmas,\\nAnna!",540,120,860,{sub:"to you and your family",button:"Call me when you are free",color:"#f6d27a",font:"Playfair Display",buttonIn:prog(t,5,5.6)}); draw the rest below b.bottom',
    source: `return (title, x, y, width, o = {}) => {
  const least = Math.min(frame.width, frame.height) * .028, face = o.font || 'Poppins', plain = o.subFont || 'Poppins', ink = o.color || '#ffffff';
  const wide = (text, size, font, weight) => { cx.font = weight + ' ' + size + 'px "' + font + '"'; return cx.measureText(text).width; };
  const fit = (lines, size, font, weight, room) => { const w = Math.max(1, ...lines.map((l) => wide(l, size, font, weight))); return w > room ? size * room / w : size; };
  cx.save(); cx.letterSpacing = '0px';
  const heads = String(title).split('\\n'), tw = o.weight || 700, size = fit(heads, o.size || width * .16, face, tw, width), lead = size * 1.12;
  // The words under it are never larger than half of it, and break into lines before they get too small to read.
  const wrap = (text, want, weight, room) => {
    let s = Math.max(least, want), rows = [String(text)];
    if (fit(rows, s, plain, weight, room) < s) { const one = fit(rows, s, plain, weight, room); if (one >= least) s = one; else { s = least; rows = [[]]; for (const w of String(text).split(/\\s+/)) { const r = rows[rows.length - 1]; if (r.length && wide([...r, w].join(' '), s, plain, weight) > room) rows.push([w]); else r.push(w); } rows = rows.map((r) => r.join(' ')); s = fit(rows, s, plain, weight, room); } }
    return { s, rows, w: Math.max(...rows.map((r) => wide(r, s, plain, weight))) };
  };
  const tall = Math.max(...heads.map((l) => wide(l, size, face, tw))), made = { size, title: [x - tall / 2, y, tall, lead * heads.length] };
  let at0 = y + lead * heads.length;
  const show = (v) => (v === undefined ? 1 : clamp(v)), rise = (v) => (1 - out(v)) * size * .25;
  const write = (rows, s, step, top, font, weight, color, v) => rows.forEach((r, i) => say(r, x, top + step * (i + .5) + rise(v), s, color, { font, weight, alpha: v, fit: false }));
  write(heads, size, lead, y, face, tw, ink, show(o.titleIn));
  if (o.rule !== false && o.sub) { const w = Math.min(width, tall) * .22, h = Math.max(2, size * .035), v = show(o.subIn); at0 += size * .22; made.rule = [x - w / 2, at0, w, h]; if (v > 0) { cx.save(); cx.globalAlpha *= v; box(x - w / 2 * v, at0, w * v, h, h / 2, ink); cx.restore(); } at0 += h; }
  if (o.sub) { const q = wrap(o.sub, size * .42, 500, width), step = q.s * 1.35; at0 += size * .16; made.sub = [x - q.w / 2, at0, q.w, step * q.rows.length]; write(q.rows, q.s, step, at0, plain, 500, o.subColor || '#ffffff', show(o.subIn)); at0 += step * q.rows.length; }
  if (o.button) {
    const v = show(o.buttonIn), q = wrap(o.button, size * .34, 600, width - 2 * least * 1.4), step = q.s * 1.3, pad = q.s * .55, w = q.w + q.s * 2.2, h = step * q.rows.length + pad * 2;
    at0 += size * .34; made.button = [x - w / 2, at0, w, h];
    if (v > 0) at(x, at0 + h / 2, 0, back(v) || .001, () => { box(-w / 2, -h / 2, w, h, Math.min(h / 2, q.s * 1.2), o.buttonColor || '#b3262e'); q.rows.forEach((r, i) => say(r, 0, -h / 2 + pad + step * (i + .5), q.s, o.buttonText || '#ffffff', { font: plain, weight: 600, fit: false })); });
    at0 += h;
  }
  cx.restore(); made.bottom = at0;
  return made;
};`,
  },
  {
    name: 'snowfall', takes: 't:n', makes: 'where every flake of falling snow is, small and slow far away, large and fast in front', words: 'snow snowflake flakes winter christmas falling weather rain petals confetti leaves parallax',
    call: 'snowfall(t,{count:120,seed:1,wind:px a second,speed:1,loop:seconds after which it repeats,area:[x,y,w,h]}) = [[x,y,r,near 0..1,turn],..] far ones first; paints nothing',
    example: 'const flakes = snowfall(t,{count:140,wind:18}); for (const [X,Y,r,n] of flakes.filter((f)=>f[3]<.6)) disc(X,Y,r,`rgba(255,255,255,${.25+.7*n})`); then the subject, then the near ones over it. Petals or leaves: at(X,Y,turn,1,..)',
    source: `return (t, o = {}) => {
  const [ax, ay, aw, ah] = o.area || [0, 0, frame.width, frame.height], r = chance(o.seed), side = Math.min(aw, ah), out = [];
  for (let i = 0, n = Math.max(0, Math.min(2000, Math.round(o.count === undefined ? 120 : o.count))); i < n; i++) {
    const near = Math.pow(r(), 1.8), size = side * lerp(.0014, .0075, near), room = size * 4, H = ah + room * 2, W = aw + room * 2, x0 = r() * W, y0 = r() * H, turn = r() * TAU, sway = side * lerp(.004, .022, near) * (.5 + r());
    let fall = side * lerp(.045, .19, near) * (o.speed === undefined ? 1 : o.speed), drift = (o.wind || 0) * lerp(.4, 1.2, near), beat = lerp(.35, .8, r());
    // In a loop everything comes back to where it began: whole trips over the area, whole swings.
    if (o.loop > 0) { fall = Math.max(1, Math.round(fall * o.loop / H)) * H / o.loop; drift = Math.round(drift * o.loop / W) * W / o.loop; beat = Math.max(1, Math.round(beat * o.loop)) / o.loop; }
    out.push([ax - room + wrap(x0 + drift * t + Math.sin(t * beat * TAU + turn) * sway, W), ay - room + wrap(y0 + fall * t, H), size, near, turn + Math.sin(t * beat * TAU) * .8]);
  }
  return out.sort((a, b) => a[3] - b[3]);
};`,
  },
  {
    name: 'backdrop', takes: 't:n', makes: 'a painted sky with stars, haze and hills behind one another, to put a subject on', words: 'background sky dusk night dawn evening morning sunset stars hills mountains landscape horizon scene painted',
    call: 'backdrop(t,{time:"dusk"|"night"|"dawn"|"day",horizon:.72,hills:3,stars:70,seed:1,colors:[top,middle,low,hill],drift:0 px the hills have moved}) = {ground:y where a subject stands, colors}; draws the whole frame',
    example: 'const g = backdrop(t,{time:"dusk",hills:3}); mascot or tree with its feet at g.ground; then snowfall(t)',
    source: `const PAINTS = { dusk: ['#0f1b3d', '#4a3568', '#e08a5b', '#1a2140'], night: ['#050a1f', '#0f2148', '#24416f', '#081226'], dawn: ['#35507f', '#c98a9b', '#ffd9a8', '#31425f'], day: ['#3f8fd6', '#8fc7ee', '#e6f3f7', '#4a7d62'] };
const mix = (a, b, u) => { const p = (h) => { const q = /^#([0-9a-f]{6})$/i.exec(h); if (!q) throw new Error('backdrop: colors are four colours like #1a2b3c, not ' + String(h).slice(0, 40)); const n = parseInt(q[1], 16); return [n >> 16, (n >> 8) & 255, n & 255]; }, A = p(a), B = p(b); return 'rgb(' + A.map((v, i) => Math.round(lerp(v, B[i], u))).join(',') + ')'; };
return (t, o = {}) => {
  const time = o.time || 'dusk'; if (!Object.hasOwn(PAINTS, time)) throw new Error('backdrop time is ' + Object.keys(PAINTS).join(', '));
  const [top, mid, low, hill] = o.colors || PAINTS[time]; mix(top, mid, 0); mix(low, hill, 0);
  const W = frame.width, H = frame.height, line = H * clamp(o.horizon === undefined ? .72 : o.horizon, .2, .95), r = chance(o.seed), side = Math.min(W, H);
  cx.save(); cx.globalAlpha = 1; cx.fillStyle = grad(0, 0, 0, line, [0, top], [.55, mid], [1, low]); cx.fillRect(0, 0, W, H);
  for (let i = 0, n = Math.max(0, Math.min(600, o.stars === undefined ? (time === 'day' ? 0 : 70) : o.stars)); i < n; i++) {
    const X = r() * W, u = Math.pow(r(), 1.4), Y = u * line * .8, s = side * lerp(.0008, .0024, r()), a = (.35 + .65 * r()) * (1 - u) * (.72 + .28 * Math.sin(t * lerp(1.2, 3.4, r()) + r() * TAU));
    if (a > .02) { cx.globalAlpha = a; disc(X, Y, s, '#ffffff'); }
  }
  cx.globalAlpha = 1;
  const n = Math.max(0, Math.min(8, Math.round(o.hills === undefined ? 3 : o.hills))), f = r() * 9;
  for (let k = 0; k < n; k++) {
    // Farther hills are paler, higher and move less.
    const near = (k + 1) / n, base = lerp(line - H * .1, line + H * .02, near), tall = H * lerp(.05, .085, near), shift = (o.drift || 0) * near, pts = [];
    for (let i = -1; i <= 13; i++) { const q = (i / 12 * W + shift) / W; pts.push([i / 12 * W, base - tall * (.5 + .5 * Math.sin(q * lerp(9, 5, near) + f + k * 2.1) * .7 + .3 * Math.sin(q * 17 + k * 5 + f)) ]); }
    trace(pts, false, true); cx.lineTo(W * 1.2, H * 1.1); cx.lineTo(-W * .2, H * 1.1); cx.closePath(); cx.fillStyle = grad(0, base - tall, 0, H, [0, mix(low, hill, lerp(.38, .92, near))], [1, mix(hill, top, .35 * near)]); cx.fill();
  }
  const haze = cx.createRadialGradient(W * .5, line, 0, W * .5, line, W * .7), c = mix(low, low, 0).slice(4, -1);
  haze.addColorStop(0, 'rgba(' + c + ',.34)'); haze.addColorStop(1, 'rgba(' + c + ',0)'); cx.fillStyle = haze; cx.fillRect(0, 0, W, H);
  cx.restore();
  return { ground: Math.min(H * .96, line + H * .1), colors: [top, mid, low, hill] };
};`,
  },
  {
    name: 'acting', takes: 't:n', makes: 'how a small character moves to seem alive: it breathes, blinks, looks round, gathers itself, jumps, lands and settles', words: 'act acting mascot character animate alive cute breathe blink jump hop wave idle squash stretch bounce creature animal expression face',
    call: 'acting(t,{jump:[2,..],look:[[1,-1],[3,1]],wave:[4],jumpTime:.7,seed:1}) = {lift:0..1, sx, sy, lean, headTilt, sway:-1..1 non-looping idle, shadowScale, armSwing:-1..1, blink:0..1, look:-1..1, wave:-1..1, trail:-1..1}',
    example: 'const a=acting(t,{jump:[2],look:[[.8,-1],[1.5,0]]}); oval(540,g.ground,60*a.shadowScale,12,"rgba(0,0,0,.22)"); at(540,g.ground-a.lift*140,a.lean+a.sway*.02,[a.sx,a.sy],()=>{shade(bodyPts,"#4c7"); /* a.armSwing, a.headTilt, blink 1-a.blink */})',
    source: `return (t, o = {}) => {
  const list = (v) => (v === undefined ? [] : Array.isArray(v) ? v : [v]), T = Math.max(.2, o.jumpTime || .7), dip = .26, settle = .6;
  const swing = (u) => Math.exp(-5 * u) * Math.cos(u * 15);
  let lift = 0, sq = Math.sin(t * TAU / 3.2) * .012, trail = Math.sin(t * TAU / 3.2 - .6) * .06, lean = 0;
  for (const j of list(o.jump)) {
    const u = t - j;
    if (u > -dip && u <= 0) { const k = Math.sin(smooth((u + dip) / dip) * Math.PI / 2); sq -= .2 * k; trail -= .25 * k; }
    // Up and down as a thrown ball goes: longest where it is highest, and tall while it is fast.
    else if (u > 0 && u < T) { const q = u / T; lift = Math.max(lift, 4 * q * (1 - q)); sq += lerp(-.2, .16, smooth(q * 7)) * Math.abs(1 - 2 * q); trail += lerp(-.25, (2 * q - 1) * .8, smooth(q * 6)); }
    else if (u >= T && u < T + settle * 2) { const v = u - T, k = smooth(v * 14); sq += .16 * (1 - k) - .24 * swing(Math.max(0, v - .07)) * k; trail += .8 * swing(Math.max(0, v - .06)); }
  }
  let look = 0; const looks = list(o.look).slice().sort((a, b) => a[0] - b[0]);
  for (const [s, side] of looks) look = lerp(look, side, smooth((t - s) / .16));
  let wave = 0; for (const s of list(o.wave)) { const u = t - s; if (u > 0 && u < 1.6) wave += Math.sin(u * TAU * 2.2) * Math.sin(Math.PI * u / 1.6); }
  // Eyes shut for a moment every few seconds, never at a set beat, and for the landing.
  const r = chance(o.seed); let b = .9 + r() * 1.4, blink = 0; while (b < t + .2) { blink = Math.max(blink, 1 - clamp(Math.abs(t - b) / .075)); b += 1.8 + r() * 2.6; }
  for (const j of list(o.jump)) blink = Math.max(blink, 1 - clamp(Math.abs(t - j - T) / .09));
  const seedOff = ((Number(o.seed) || 1) * 1.618) % TAU;
  const sway = clamp(Math.sin(t * 1.13 + seedOff) * .6 + Math.sin(t * 1.91 + 1.2 + seedOff) * .4, -1, 1);
  const headTilt = sway * .045 + look * .03;
  lean = look * .03 + wave * .02;
  const sy = clamp(1 + sq, .6, 1.4);
  const shadowScale = clamp(1 - lift * .35, .55, 1.05);
  const armSwing = clamp(Math.sin(t * 1.7 + seedOff) * .2 + wave * .8 + trail * .25, -1, 1);
  return { lift, sx: 1 / sy, sy, lean, headTilt, sway, shadowScale, armSwing, blink, look, wave: clamp(wave, -1, 1), trail: clamp(trail, -1, 1) };
};`,
  },
  {
    name: 'shade', takes: 'pts:p base:t', makes: 'paints a closed shape with two-tone volume shading, an optional inner shadow crescent, a crisp rim highlight, and an outline', words: 'shading volume cel rim shadow character body torso highlight form lighting',
    call: 'shade(pts,base,{soft:true, angle:-2.2 rad light, shadow:.26, rim:.45, rimColor:"#fff", edge, edgeW:3, band:true})',
    example: 'shade([[-40,-60],[40,-60],[50,40],[-50,40]],"#3b82f6",{angle:-2.2,rim:.5,edge:"#0f172a",edgeW:3})',
    source: `const toRgb = (h) => { const s = String(h || '').trim(), m6 = /^#([0-9a-f]{6})$/i.exec(s), m3 = /^#([0-9a-f]{3})$/i.exec(s); if (m6) { const n = parseInt(m6[1], 16); return [n >> 16, (n >> 8) & 255, n & 255]; } if (m3) { const c = m3[1]; return [parseInt(c[0] + c[0], 16), parseInt(c[1] + c[1], 16), parseInt(c[2] + c[2], 16)]; } return null; };
const tone = (rgb, k) => 'rgb(' + rgb.map((v) => Math.round(clamp(v + (k >= 0 ? (255 - v) * k : v * k), 0, 255))).join(',') + ')';
return (pts, base, o = {}) => {
  const soft = o.soft !== false, xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
  const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
  const mx = (x0 + x1) / 2, my = (y0 + y1) / 2, rx = Math.max(1, (x1 - x0) / 2), ry = Math.max(1, (y1 - y0) / 2), r = Math.hypot(rx, ry);
  const ang = o.angle === undefined ? -2.2 : o.angle, dx = Math.cos(ang), dy = Math.sin(ang);
  const dark = clamp(o.shadow === undefined ? .26 : o.shadow, 0, .8), rim = clamp(o.rim === undefined ? .45 : o.rim, 0, 1);
  const rgb = toRgb(base), fillLit = rgb ? tone(rgb, .22) : base, fillDark = rgb ? tone(rgb, -dark) : base;
  cx.save();
  trace(pts, true, soft);
  cx.fillStyle = rgb ? grad(mx + dx * r, my + dy * r, mx - dx * r, my - dy * r, [0, fillLit], [.52, base], [1, fillDark]) : base;
  cx.fill();
  if (o.band !== false && dark > 0) {
    cx.save();
    trace(pts, true, soft); cx.clip();
    cx.translate(-dx * rx * .42, -dy * ry * .42);
    trace(pts, true, soft);
    cx.fillStyle = rgb ? 'rgba(' + rgb.map((v) => Math.round(v * (1 - dark * 1.4))).join(',') + ',.28)' : 'rgba(0,0,0,.2)';
    cx.fill('evenodd');
    cx.restore();
  }
  if (rim > 0) {
    cx.save();
    trace(pts, true, soft); cx.clip();
    cx.translate(-dx * 2.5, -dy * 2.5);
    trace(pts, true, soft);
    cx.strokeStyle = o.rimColor || '#ffffff';
    cx.globalAlpha *= rim;
    cx.lineWidth = Math.max(2, Math.min(8, r * .07));
    cx.lineCap = cx.lineJoin = 'round';
    cx.stroke();
    cx.restore();
  }
  if (o.edge) { trace(pts, true, soft); stroke(o.edgeW || 3, o.edge); }
  cx.restore();
};`,
  },
  {
    name: 'callout', takes: 'pts:p label:t', makes: 'a technical elbow leader line with anchor dot and crisp auto-sized label pill', words: 'callout annotation leader label diagram exploded technical pointer hud badge',
    call: 'callout(pts,label,{sub, color:"#fff", lineColor:"#64748b", bg:"rgba(15,23,42,.88)", size:20, align, in:1, dot:true, font}) = {box:[x,y,w,h], anchor, end}',
    example: 'callout([[640,420],[880,290]],"Sensor Pod",{sub:"Depth 420m",lineColor:"#94a3b8",in:prog(t,.5,1.2)})',
    source: `return (pts, label, o = {}) => {
  const u = clamp(o.in === undefined ? 1 : o.in), anchor = pts[0], rawEnd = pts[pts.length - 1];
  const right = rawEnd[0] >= anchor[0], elbow = pts.length >= 3 ? pts : [anchor, [lerp(anchor[0], rawEnd[0], .62), rawEnd[1]], rawEnd];
  const size = Math.max(10, o.size || 20), subSize = Math.round(size * .76), face = o.font || 'Inter', ink = o.color || '#f8fafc', lc = o.lineColor || '#64748b';
  const segs = []; let total = 0;
  for (let i = 1; i < elbow.length; i++) { const d = Math.hypot(elbow[i][0] - elbow[i - 1][0], elbow[i][1] - elbow[i - 1][1]); segs.push(d); total += d; }
  cx.save();
  if (o.dot !== false && u > 0) {
    const dk = clamp(u * 3);
    disc(anchor[0], anchor[1], Math.max(3, size * .22) * out(dk), lc, ink, Math.max(1.5, size * .08));
  }
  const drawLen = total * clamp(u * 1.45);
  if (drawLen > 0) {
    cx.beginPath(); cx.moveTo(elbow[0][0], elbow[0][1]);
    let left = drawLen;
    for (let i = 1; i < elbow.length && left > 0; i++) {
      const d = segs[i - 1];
      if (left >= d || d < 1e-3) { cx.lineTo(elbow[i][0], elbow[i][1]); left -= d; }
      else { const f = left / d; cx.lineTo(lerp(elbow[i - 1][0], elbow[i][0], f), lerp(elbow[i - 1][1], elbow[i][1], f)); left = 0; }
    }
    cx.strokeStyle = lc; cx.lineWidth = Math.max(1.5, size * .1); cx.lineCap = cx.lineJoin = 'round'; cx.stroke();
  }
  cx.font = '700 ' + size + 'px "' + face + '"';
  const lw = cx.measureText(String(label)).width;
  let sw = 0;
  if (o.sub) { cx.font = '500 ' + subSize + 'px "' + face + '"'; sw = cx.measureText(String(o.sub)).width; }
  const px = size * .65, py = size * .42, w = Math.max(lw, sw) + px * 2, h = size * 1.2 + (o.sub ? subSize * 1.25 : 0) + py * 2;
  const align = o.align || (right ? 'left' : 'right');
  const bx = align === 'center' ? rawEnd[0] - w / 2 : align === 'right' ? rawEnd[0] - w : rawEnd[0], by = rawEnd[1] - h / 2;
  const lv = clamp((u - .4) / .6);
  if (lv > 0) {
    cx.globalAlpha *= smooth(lv);
    box(bx, by, w, h, Math.min(10, size * .42), o.bg || 'rgba(15,23,42,.88)', lc, 1.5);
    const tx = align === 'center' ? bx + w / 2 : align === 'right' ? bx + w - px : bx + px;
    say(String(label), tx, by + py + size * .6, size, ink, { font: face, weight: 700, align, fit: false });
    if (o.sub) say(String(o.sub), tx, by + py + size * 1.2 + subSize * .62, subSize, o.subColor || '#cbd5e1', { font: face, weight: 500, align, fit: false });
  }
  cx.restore();
  return { box: [bx, by, w, h], anchor, end: rawEnd };
};`,
  },
  {
    name: 'camera', takes: 't:n', makes: 'a lightweight 2.5D camera with smooth push zoom, pan, drift, orbit yaw, tilt pitch, and perspective projection', words: 'camera zoom pan push orbit tilt perspective depth motion 2.5d turntable',
    call: 'camera(t,{cx, cy, zoom:1, panX:0, panY:0, orbit:0 rad, tilt:0 rad, focal:900, drift:0}) = {apply(fn), project(x,y,z)->[sx,sy,scale], zoom, panX, panY, yaw, pitch}',
    example: 'const cam=camera(t,{zoom:1+.15*smooth(prog(t,0,4)),orbit:t*.35,tilt:.2,drift:.02}); cam.apply(()=>{/* 2D layer */}); const [sx,sy,k]=cam.project(80,-20,120);',
    source: `return (t, o = {}) => {
  const cx0 = o.cx === undefined ? frame.width / 2 : o.cx, cy0 = o.cy === undefined ? frame.height / 2 : o.cy;
  const drift = o.drift || 0, zoom = Math.max(.05, (o.zoom === undefined ? 1 : o.zoom) + Math.sin(t * .65) * drift);
  const panX = (o.panX || 0) + Math.sin(t * .41) * drift * frame.width * .18;
  const panY = (o.panY || 0) + Math.cos(t * .53) * drift * frame.height * .12;
  const yaw = o.orbit || 0, pitch = o.tilt || 0, focal = Math.max(120, o.focal || 900);
  const cyw = Math.cos(yaw), syw = Math.sin(yaw), cpt = Math.cos(pitch), spt = Math.sin(pitch);
  const apply = (fn) => {
    cx.save();
    cx.translate(cx0 - panX * zoom, cy0 - panY * zoom);
    cx.scale(zoom, zoom);
    cx.translate(-cx0, -cy0);
    try { fn(); } finally { cx.restore(); }
  };
  const project = (x, y, z = 0) => {
    const rx = x * cyw + z * syw, rz0 = -x * syw + z * cyw;
    const ry = y * cpt - rz0 * spt, rz = y * spt + rz0 * cpt;
    const denom = Math.max(40, focal + rz), k = (focal / denom) * zoom;
    return [cx0 + (rx - panX) * k, cy0 + (ry - panY) * k, k];
  };
  return { apply, project, zoom, panX, panY, yaw, pitch };
};`,
  },
  {
    name: 'filmFinish', takes: 't:n', makes: 'adds a subtle radial depth vignette and fast cached monochrome film grain over a frame', words: 'vignette grain finish polish cinematic grade depth texture crisp',
    call: 'filmFinish(t,{vignette:.22, grain:.03, tint:"#000000", seed:1})',
    example: '/* at the end of draw() */ filmFinish(t,{vignette:.24,grain:.035})',
    source: `let tile = null, tileSeed = null;
const ensureTile = (seed) => {
  if (typeof OffscreenCanvas !== 'function') return null;
  if (tile && tileSeed === seed) return tile;
  const s = 64, c = new OffscreenCanvas(s, s), g = c.getContext('2d');
  if (!g) return null;
  const img = g.createImageData(s, s), d = img.data, r = chance(seed);
  for (let i = 0; i < d.length; i += 4) { const v = Math.round(r() * 255); d[i] = d[i + 1] = d[i + 2] = v; d[i + 3] = 255; }
  g.putImageData(img, 0, 0); tile = c; tileSeed = seed; return tile;
};
const hexRgb = (h) => { const m = /^#([0-9a-f]{6})$/i.exec(String(h || '')); if (!m) return '0,0,0'; const n = parseInt(m[1], 16); return (n >> 16) + ',' + ((n >> 8) & 255) + ',' + (n & 255); };
return (t, o = {}) => {
  const W = frame.width, H = frame.height, vig = clamp(o.vignette === undefined ? .22 : o.vignette, 0, .9), gr = clamp(o.grain === undefined ? .03 : o.grain, 0, .35);
  cx.save();
  if (vig > 0) {
    const rgb = hexRgb(o.tint || '#000000'), R = Math.hypot(W, H) * .56;
    const g = cx.createRadialGradient(W / 2, H / 2, R * .38, W / 2, H / 2, R);
    g.addColorStop(0, 'rgba(' + rgb + ',0)');
    g.addColorStop(1, 'rgba(' + rgb + ',' + vig + ')');
    cx.fillStyle = g; cx.fillRect(0, 0, W, H);
  }
  if (gr > 0) {
    const c = ensureTile(o.seed === undefined ? 1 : o.seed);
    if (c && typeof cx.createPattern === 'function') {
      const p = cx.createPattern(c, 'repeat');
      if (p) {
        const f = Math.round(t * 24), ox = (f * 37) % 64, oy = (f * 53) % 64;
        cx.globalAlpha *= gr;
        cx.translate(-ox, -oy);
        cx.fillStyle = p;
        cx.fillRect(ox, oy, W, H);
      }
    }
  }
  cx.restore();
};`,
  },
  {
    name: 'surface', takes: 'pts:p base:t', makes: 'paints a studio-lit glossy, glass, metallic, ceramic or matte 3D form with directional lighting, softbox reflection, Fresnel rim, and optional ground shadow', words: 'surface material glossy gloss glaze glass metal chrome ceramic matte shiny 3d specular reflection rim lighting product lantern bottle',
    call: 'surface(pts,base,{material:"gloss"|"glass"|"metal"|"ceramic"|"matte", light:-2.2 rad, shine:.75, rim:.6, soft:true, edge, edgeW:2, ground:true|y for contact shadow})',
    example: 'surface(bottlePts,"#d946ef",{material:"gloss",light:-2.1,shine:.85,ground:620}); /* in GLSL shaders use Fresnel + studio softbox + ACES filmic tone map */',
    source: `const toRgb = (h) => { const s = String(h || '').trim(), m6 = /^#([0-9a-f]{6})$/i.exec(s), m3 = /^#([0-9a-f]{3})$/i.exec(s); if (m6) { const n = parseInt(m6[1], 16); return [n >> 16, (n >> 8) & 255, n & 255]; } if (m3) { const c = m3[1]; return [parseInt(c[0] + c[0], 16), parseInt(c[1] + c[1], 16), parseInt(c[2] + c[2], 16)]; } return null; };
const mixRgb = (a, b, u) => [0, 1, 2].map((i) => Math.round(clamp(lerp(a[i], b[i], u), 0, 255)));
const css = (rgb, a = 1) => (a >= 1 ? 'rgb(' + rgb.join(',') + ')' : 'rgba(' + rgb.join(',') + ',' + a + ')');
return (pts, base, o = {}) => {
  const mat = o.material || 'gloss', soft = o.soft !== false;
  const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
  const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
  const w = Math.max(1, x1 - x0), h = Math.max(1, y1 - y0), mx = (x0 + x1) / 2, my = (y0 + y1) / 2, r = Math.hypot(w, h) / 2;
  const ang = o.light === undefined ? -2.2 : o.light, dx = Math.cos(ang), dy = Math.sin(ang);
  const shine = clamp(o.shine === undefined ? .75 : o.shine, 0, 1), rim = clamp(o.rim === undefined ? .6 : o.rim, 0, 1);
  const rgb = toRgb(base) || [140, 155, 175];
  // A soft outline swings out past its points: light is laid well beyond them, and the clip ends it at the edge.
  const out = Math.max(w, h) * .5, wash = () => cx.fillRect(x0 - out, y0 - out, w + 2 * out, h + 2 * out);
  const coolDark = mixRgb(mixRgb(rgb, [16, 26, 48], .62), [0, 0, 0], .18);
  const lit = mixRgb(rgb, [255, 252, 244], mat === 'metal' ? .55 : .32);
  const bounce = mixRgb(rgb, [170, 210, 255], .35);
  cx.save();
  if (o.ground !== undefined || o.castShadow) {
    const gy = typeof o.ground === 'number' ? o.ground : y1 + h * .04;
    const sh = cx.createRadialGradient(0, 0, 0, 0, 0, w * .62);
    sh.addColorStop(0, 'rgba(6,10,22,.36)');
    sh.addColorStop(.55, 'rgba(6,10,22,.14)');
    sh.addColorStop(1, 'rgba(6,10,22,0)');
    cx.save();
    cx.translate(mx - dx * w * .08, gy);
    cx.scale(1, .26);
    cx.beginPath(); cx.arc(0, 0, w * .62, 0, TAU);
    cx.fillStyle = sh; cx.fill();
    cx.restore();
  }
  trace(pts, true, soft);
  if (mat === 'metal') {
    cx.fillStyle = grad(mx + dx * r, my + dy * r, mx - dx * r, my - dy * r,
      [0, css(lit)], [.22, css(mixRgb(rgb, [255, 255, 255], .72))], [.46, css(mixRgb(rgb, coolDark, .45))],
      [.68, css(coolDark)], [.84, css(mixRgb(rgb, bounce, .65))], [1, css(mixRgb(coolDark, [10, 14, 24], .35))]);
    cx.fill();
  } else if (mat === 'glass') {
    cx.fillStyle = grad(x0, y0, x1, y1,
      [0, css(mixRgb(rgb, [255, 255, 255], .35), .24)], [.55, css(rgb, .16)], [.82, css(mixRgb(rgb, coolDark, .4), .34)], [1, css(coolDark, .52)]);
    cx.fill();
  } else {
    cx.fillStyle = grad(mx + dx * r, my + dy * r, mx - dx * r, my - dy * r,
      [0, css(lit)], [.45, css(rgb)], [.82, css(coolDark)], [1, css(mixRgb(coolDark, bounce, .28))]);
    cx.fill();
  }
  cx.save();
  trace(pts, true, soft); cx.clip();
  if (mat === 'gloss' || mat === 'ceramic') {
    const sx = mx + dx * w * .22, sy = my + dy * h * .22;
    const sb = cx.createRadialGradient(sx, sy, 0, sx, sy, Math.max(w, h) * .42);
    sb.addColorStop(0, 'rgba(255,255,255,' + (.68 * shine) + ')');
    sb.addColorStop(.32, 'rgba(255,255,255,' + (.26 * shine) + ')');
    sb.addColorStop(1, 'rgba(255,255,255,0)');
    cx.fillStyle = sb; wash();
    cx.save();
    cx.translate(mx + dx * w * .24, my + dy * h * .22);
    cx.rotate(Math.atan2(dy, dx) + Math.PI / 2);
    cx.fillStyle = 'rgba(255,255,255,' + (.55 * shine) + ')';
    cx.beginPath(); cx.ellipse(0, 0, Math.max(3, w * .14), Math.max(2, h * .055), 0, 0, TAU); cx.fill();
    cx.restore();
    if (mat === 'gloss') {
      const bf = cx.createRadialGradient(mx - dx * w * .34, my - dy * h * .3, 0, mx - dx * w * .34, my - dy * h * .3, r * .72);
      bf.addColorStop(0, css(bounce, .28 * shine));
      bf.addColorStop(1, css(bounce, 0));
      cx.fillStyle = bf; wash();
    }
  } else if (mat === 'glass') {
    cx.fillStyle = grad(x0, y0, x1, y0, [0, 'rgba(255,255,255,' + (.6 * shine) + ')'], [.16, 'rgba(255,255,255,0)'], [.86, 'rgba(255,255,255,0)'], [1, 'rgba(210,235,255,' + (.42 * shine) + ')']);
    wash();
    cx.save();
    cx.translate(mx + dx * w * .22, my);
    cx.rotate(-.08);
    cx.fillStyle = 'rgba(255,255,255,' + (.46 * shine) + ')';
    cx.beginPath(); cx.roundRect(-w * .05, -h * .4, w * .1, h * .72, w * .04); cx.fill();
    cx.restore();
    cx.fillStyle = grad(0, y1 - h * .18, 0, y1, [0, css(coolDark, 0)], [1, css(coolDark, .52)]);
    cx.fillRect(x0 - out, y1 - h * .2, w + 2 * out, h * .2 + out);
  } else if (mat === 'metal') {
    cx.save();
    cx.translate(mx + dx * w * .16, my + dy * h * .16);
    cx.rotate(ang + Math.PI / 2);
    cx.fillStyle = 'rgba(255,255,255,' + (.4 * shine) + ')';
    cx.fillRect(-r * 2, -Math.max(2, h * .04), r * 4, Math.max(4, h * .08));
    cx.restore();
  } else if (mat === 'matte') {
    const ao = cx.createRadialGradient(mx, my, r * .45, mx, my, r * 1.05);
    ao.addColorStop(0, 'rgba(0,0,0,0)');
    ao.addColorStop(1, 'rgba(10,16,32,.22)');
    cx.fillStyle = ao; wash();
  }
  if (rim > 0) {
    trace(pts, true, soft);
    cx.strokeStyle = css(mixRgb(lit, [255, 255, 255], .6), (mat === 'matte' ? .28 : .72) * rim);
    cx.lineWidth = Math.max(1.5, Math.min(8, r * (mat === 'glass' ? .07 : .045)));
    cx.lineCap = cx.lineJoin = 'round';
    cx.stroke();
  }
  cx.restore();
  if (o.edge) { trace(pts, true, soft); stroke(o.edgeW || 2, o.edge); }
  cx.restore();
};`,
  },
  {
    name: 'studioLight', takes: '', makes: 'light and surfaces for a 3D shader: a large soft light, a coloured edge light, soft shadows, glaze, metal, and wood grain, brushed metal or leather', words: '3d glsl shader light lighting studio softbox pbr raymarch raymarching shadow ao occlusion clearcoat glaze lacquer glass metal steel chrome brushed wood grain timber leather texture ceramic specular reflection rim fresnel filmic tone',
    call: 'studioLight({key,rim,rimColor,sdf:"map"|"map.x"})+GLSL. studioShade(p,n,v,b,r[,m,coat]), studioTone(c), studioEnv(ray,r). q: studioWood(q,a,b), studioBrushed(q,b), studioPebble(q,b), studioBump(p,n,w,.006)',
    example: 'shader(studioLight({sdf:"map"})+`float map(vec3 p){return length(p)-.5;}void mainImage(out vec4 c,in vec2 p){vec3 o=vec3(0,0,2),r=normalize(vec3((p-.5*iResolution.xy)/iResolution.y,-1.5));float t=0.;for(int i=0;i<48;i++){float d=map(o+r*t);if(d<.001)break;t+=d;}vec3 h=o+r*t;vec4 w=studioWood(h,vec3(.56,.37,.22),vec3(.24,.13,.07));c=vec4(studioTone(studioShade(h,studioBump(h,normalize(h),w.w,.006),-r,w.rgb,.38)),1.);}`)',
    source: `const norm3 = (v, fb) => {
  const a = Array.isArray(v) && v.length >= 3 ? v.slice(0, 3).map(Number) : fb;
  const len = Math.hypot(a[0], a[1], a[2]);
  if (!Number.isFinite(len) || len < 1e-6) return fb;
  return [a[0] / len, a[1] / len, a[2] / len];
};
const vec3f = (v, fb) => {
  const a = Array.isArray(v) && v.length >= 3 ? v.slice(0, 3).map((x) => (Number.isFinite(Number(x)) ? Number(x) : 0)) : fb;
  return 'vec3(' + a.map((x) => x.toFixed(4)).join(',') + ')';
};
const numf = (v, fb, lo, hi) => {
  const n = Number.isFinite(Number(v)) ? Number(v) : fb;
  return clamp(n, lo, hi).toFixed(4);
};
return (o = {}) => {
  if (o === null || typeof o !== 'object') throw new Error('studioLight takes an options object or no arguments');
  const key = norm3(o.key, [-0.55, 0.85, 0.55]);
  const rim = norm3(o.rim, [0.78, 0.28, -0.58]);
  const keyCol = vec3f(o.keyColor, [1.0, 0.98, 0.95]);
  const rimCol = vec3f(o.rimColor, [0.52, 0.34, 1.0]);
  const keySize = numf(o.keySize, 0.42, 0.15, 0.95);
  const rimPwr = numf(o.rimPower, 1.35, 0.0, 4.0);
  const fill = numf(o.fill, 1.0, 0.0, 2.0);
  const soft = o.soft !== undefined ? !!o.soft : (typeof OffscreenCanvas === 'function' && typeof three === 'function' && !!three() && typeof graphics === 'object' && !!graphics.soft);
  const sdf = o.sdf === undefined ? 'map' : o.sdf;
  let sdfHead = '';
  let sdfAuto = '';
  if (sdf !== false) {
    const s = String(sdf);
    const m = /^([A-Za-z_]\\w*)(\\.[xyzw])?$/.exec(s);
    if (!m) throw new Error('studioLight: sdf must be "map", "map.x", or false, not ' + s);
    const fn = m[1], sw = m[2] || '';
    sdfHead = (sw ? 'vec2 ' + fn + '(vec3 p);\\nfloat _studioDist(vec3 p){return ' + fn + '(p)' + sw + ';}\\n'
      : 'float ' + fn + '(vec3 p);\\nfloat _studioDist(vec3 p){return ' + fn + '(p);}\\n')
      + '// k is the size of the light: 4 a wide soft one, 16 a small hard one. A thin thing far off covers little of it, so it barely shades.\\n'
      + 'float studioShadow(vec3 p,vec3 rd,float k){\\n'
      + '  float res=1.0,t=0.04;\\n'
      + '  for(int i=0;i<STUDIO_SH_STEPS;i++){\\n'
      + '    float h=_studioDist(p+rd*t);\\n'
      + '    res=min(res,k*h/t);\\n'
      + '    if(res<-1.0||t>4.5)break;\\n'
      + '    t+=clamp(abs(h)*0.8,0.03,0.40);\\n'
      + '  }\\n'
      + '  res=clamp(res,-1.0,1.0);\\n'
      + '  return 0.25*(1.0+res)*(1.0+res)*(2.0-res);\\n'
      + '}\\n'
      + 'float studioAO(vec3 p,vec3 n){\\n'
      + '  float occ=0.0,sca=1.0;\\n'
      + '  for(int i=0;i<STUDIO_AO_STEPS;i++){\\n'
      + '    float h=0.025+0.115*float(i);\\n'
      + '    float d=_studioDist(p+n*h);\\n'
      + '    occ+=(h-d)*sca;sca*=0.68;\\n'
      + '  }\\n'
      + '  return clamp(1.0-2.6*occ,0.04,1.0);\\n'
      + '}\\n';
    sdfAuto = 'vec3 studioShade(vec3 p,vec3 n,vec3 v,vec3 base,float rough,float metal,float coat){\\n'
      + '  float sh=dot(n,STUDIO_KEY)>0.001?studioShadow(p+n*0.035,STUDIO_KEY,4.0):0.0;\\n'
      + '  float ao=studioAO(p,n);\\n'
      + '  return studioShade(p,n,v,base,rough,metal,coat,sh,ao);\\n'
      + '}\\n'
      + 'vec3 studioShade(vec3 p,vec3 n,vec3 v,vec3 base,float rough){\\n'
      + '  return studioShade(p,n,v,base,rough,0.0,0.0);\\n'
      + '}\\n';
  }
  return (soft ? '#define STUDIO_SIMPLE 1\\n#define STUDIO_SH_STEPS 10\\n#define STUDIO_AO_STEPS 3\\n'
               : '#define STUDIO_SH_STEPS 24\\n#define STUDIO_AO_STEPS 5\\n')
    + 'const vec3 STUDIO_KEY=' + vec3f(key, [-0.55, 0.85, 0.55]) + ';\\n'
    + 'const vec3 STUDIO_KEY_COL=' + keyCol + ';\\n'
    + 'const float STUDIO_KEY_SIZE=' + keySize + ';\\n'
    + 'const vec3 STUDIO_RIM=' + vec3f(rim, [0.78, 0.28, -0.58]) + ';\\n'
    + 'const vec3 STUDIO_RIM_COL=' + rimCol + ';\\n'
    + 'const float STUDIO_RIM_PWR=' + rimPwr + ';\\n'
    + 'const float STUDIO_FILL=' + fill + ';\\n'
    + 'float _stGGX(float nh,float r){float a=r*r,a2=a*a,d=nh*nh*(a2-1.0)+1.0;return a2/max(3.14159265*d*d,1e-5);}\\n'
    + 'float _stG1(float nv,float r){float k=(r+1.0);k=k*k*0.125;return nv/max(nv*(1.0-k)+k,1e-5);}\\n'
    + 'vec3 _stF(float ct,vec3 f0,float r){return f0+(max(vec3(1.0-r),f0)-f0)*pow(clamp(1.0-ct,0.0,1.0),5.0);}\\n'
    + '// edge: how much of the edge lamp is seen in the surface\\n'
    + 'vec3 _stEnv(vec3 r,float rough,float edge){\\n'
    + '  float rr=clamp(rough,0.03,1.0);\\n'
    + '  float soft=0.085+rr*rr*0.64;\\n'
    + '  vec3 env=mix(vec3(0.010,0.012,0.020),vec3(0.048,0.054,0.075),smoothstep(-0.25,0.85,r.y))*STUDIO_FILL;\\n'
    + '  // Curved rectangular overhead key softbox\\n'
    + '  vec3 ku=normalize(cross(abs(STUDIO_KEY.y)>0.92?vec3(0.0,0.0,1.0):vec3(0.0,1.0,0.0),STUDIO_KEY));\\n'
    + '  vec3 kv=cross(STUDIO_KEY,ku);\\n'
    + '  float kz=dot(r,STUDIO_KEY);\\n'
    + '  if(kz>-0.15){\\n'
    + '    vec2 kp=vec2(dot(r,ku),dot(r,kv))/max(kz+0.42,0.18);\\n'
    + '    vec2 kb=abs(kp)-vec2(STUDIO_KEY_SIZE*1.42,STUDIO_KEY_SIZE*0.74);\\n'
    + '    float kd=length(max(kb,0.0))+min(max(kb.x,kb.y),0.0)-0.12;\\n'
    + '    float card=1.0-smoothstep(-soft*1.6-0.10,soft*1.6,kd);\\n'
    + '    vec2 kq=kp/vec2(STUDIO_KEY_SIZE*1.42,STUDIO_KEY_SIZE*0.74);\\n'
    + '    card*=0.30+0.95*exp(-1.1*dot(kq,kq));\\n'
    + '    float fade=smoothstep(-0.12,0.38,kz);\\n'
    + '    env+=STUDIO_KEY_COL*(2.75/(1.0+rr*rr*5.5))*card*fade;\\n'
    + '  }\\n'
    + '  // Vertical coloured far-edge strip light\\n'
    + '  vec3 ru=normalize(cross(abs(STUDIO_RIM.y)>0.92?vec3(0.0,0.0,1.0):vec3(0.0,1.0,0.0),STUDIO_RIM));\\n'
    + '  vec3 rv=cross(STUDIO_RIM,ru);\\n'
    + '  float rz=dot(r,STUDIO_RIM);\\n'
    + '  if(rz>-0.15){\\n'
    + '    vec2 rp=vec2(dot(r,ru),dot(r,rv))/max(rz+0.38,0.20);\\n'
    + '    vec2 rb=abs(rp)-vec2(0.18,0.82);\\n'
    + '    float rd=length(max(rb,0.0))+min(max(rb.x,rb.y),0.0)-0.08;\\n'
    + '    float strip=1.0-smoothstep(-soft*1.3,soft*1.6,rd);\\n'
    + '    env+=STUDIO_RIM_COL*(STUDIO_RIM_PWR*2.10/(1.0+rr*rr*4.0))*strip*(0.25+0.9*exp(-6.0*rp.x*rp.x-0.8*rp.y*rp.y))*smoothstep(-0.10,0.32,rz)*edge;\\n'
    + '  }\\n'
    + '  // Subtle cool-neutral horizon band so metals show crisp dark-to-bright separation\\n'
    + '  float band=exp(-pow((r.y+0.04)*9.0,2.0));\\n'
    + '  env+=vec3(0.24,0.27,0.33)*band*(0.45+0.55*(1.0-rr))*STUDIO_FILL*mix(0.35,1.0,edge);\\n'
    + '  float under=smoothstep(0.02,-0.55,r.y);\\n'
    + '  env=mix(env,env*0.28+STUDIO_RIM_COL*0.03*STUDIO_FILL,under);\\n'
    + '  return env;\\n'
    + '}\\n'
    + 'vec3 studioEnv(vec3 r,float rough){return _stEnv(r,rough,1.0);}\\n'
    + sdfHead
    + 'vec3 studioShade(vec3 p,vec3 n,vec3 v,vec3 base,float rough,float metal,float coat,float sh,float ao){\\n'
    + '  float r=clamp(rough,0.04,1.0),m=clamp(metal,0.0,1.0),ct=clamp(coat,0.0,1.0);\\n'
    + '  float nv=max(dot(n,v),0.001);\\n'
    + '  vec3 f0=mix(vec3(0.04),base,m);\\n'
    + '  vec3 F=_stF(nv,f0,r);\\n'
    + '  vec3 kd=(1.0-F)*(1.0-m);\\n'
    + '  // Key direct (every sh-weighted term vanishes smoothly at ndl <= 0)\\n'
    + '  float ndl=dot(n,STUDIO_KEY);\\n'
    + '  float nlk=max(ndl,0.0),nlkSafe=max(ndl,0.001);\\n'
    + '  float diffK=nlk*sh+clamp((ndl+0.14)/1.14,0.0,1.0)*0.14*ao;\\n'
    + '  vec3 hk=normalize(STUDIO_KEY+v);\\n'
    + '  float nhk=max(dot(n,hk),0.0);\\n'
    + '  float specK=_stGGX(nhk,r)*_stG1(nv,r)*_stG1(nlkSafe,r)/(4.0*nv*nlkSafe+0.001);\\n'
    + '  vec3 col=(kd*base/3.14159265*diffK*2.45+F*specK*nlk*sh*1.55)*STUDIO_KEY_COL;\\n'
    + '  // Coloured edge light: a second lamp. What it adds to a surface is what that surface reflects, so paint keeps its colour\\n'
    + '  float ndr=max(dot(n,STUDIO_RIM),0.0);\\n'
    + '  vec3 hr=normalize(STUDIO_RIM+v);\\n'
    + '  float rr=max(r,0.12);\\n'
    + '  vec3 Fr=_stF(max(dot(hr,v),0.0),f0,r);\\n'
    + '  float specR=_stGGX(max(dot(n,hr),0.0),rr)*_stG1(nv,rr)*_stG1(max(ndr,0.001),rr)/(4.0*nv*max(ndr,0.001)+0.001);\\n'
    + '  col+=(kd*base/3.14159265*mix(0.3,1.0,ao)*0.55+Fr*min(specR,6.0)*0.8)*ndr*STUDIO_RIM_COL*STUDIO_RIM_PWR;\\n'
    + '  // A thin line of it along the turned-away edge of shiny things only: a matt floor has none\\n'
    + '  float shiny=max((1.0-r)*(1.0-r)*mix(0.6,1.0,m),ct*0.8);\\n'
    + '  col+=pow(clamp(1.0-nv,0.0,1.0),4.0)*smoothstep(-0.15,0.72,dot(n,STUDIO_RIM))*smoothstep(-0.10,0.65,dot(-v,STUDIO_RIM))*shiny*mix(vec3(1.0),base,0.6)*ao*0.22*STUDIO_RIM_COL*STUDIO_RIM_PWR;\\n'
    + '  // Dark studio ambient + contact occlusion\\n'
    + '  vec3 amb=mix(vec3(0.075,0.075,0.085),vec3(0.17,0.172,0.185),n.y*0.5+0.5)*STUDIO_FILL;\\n'
    + '  col+=kd*base*amb*(0.22+0.78*ao);\\n'
    + '  // Environment reflections modulated by contact AO (C0-continuous across terminator)\\n'
    + '  vec3 R=reflect(-v,n);\\n'
    + '  float specOcc=mix(0.20,1.0,ao);\\n'
    + '  col+=F*_stEnv(R,r,mix(0.2,1.0,m))*specOcc*mix(0.62*(1.0-0.8*ct),1.15,m);\\n'
    + '  // Optional glossy clearcoat layer (glaze, glass, lacquer)\\n'
    + '  if(ct>0.001){\\n'
    + '    float cr=0.068;\\n'
    + '    float fc=mix(0.045,0.24,pow(clamp(1.0-nv,0.0,1.0),5.0))*ct;\\n'
    + '    float sc=_stGGX(nhk,cr)*_stG1(nv,cr)*_stG1(nlkSafe,cr)/(4.0*nv*nlkSafe+0.001);\\n'
    + '    col*=(1.0-fc*0.55);\\n'
    + '    col+=(_stEnv(R,cr,0.12)*mix(0.28,1.0,ao)*1.05+STUDIO_KEY_COL*sc*nlk*sh*0.95)*fc;\\n'
    + '  }\\n'
    + '  return col;\\n'
    + '}\\n'
    + sdfAuto
    + 'float _stHash(vec3 p){p=fract(p*0.3183099+vec3(0.71,0.113,0.419));p*=17.0;return fract(p.x*p.y*p.z*(p.x+p.y+p.z));}\\n'
    + 'float _stNoise(vec3 x){vec3 i=floor(x),f=fract(x);f=f*f*(3.0-2.0*f);\\n'
    + '  return mix(mix(mix(_stHash(i),_stHash(i+vec3(1,0,0)),f.x),mix(_stHash(i+vec3(0,1,0)),_stHash(i+vec3(1,1,0)),f.x),f.y),mix(mix(_stHash(i+vec3(0,0,1)),_stHash(i+vec3(1,0,1)),f.x),mix(_stHash(i+vec3(0,1,1)),_stHash(i+vec3(1,1,1)),f.x),f.y),f.z);}\\n'
    + '// Detail finer than a pixel fades to its average, so nothing crawls as it turns\\n'
    + 'float _stFine(vec3 x){vec3 w=fwidth(x);return mix(_stNoise(x),0.5,smoothstep(0.35,1.0,max(w.x,max(w.y,w.z))));}\\n'
    + '// Solid textures: q is the point in the things own space. rgb is colour, w a height for studioBump.\\n'
    + 'vec4 studioWood(vec3 q,vec3 pale,vec3 dark){\\n'
    + '  vec3 g=q+0.05*vec3(0.0,_stNoise(q*vec3(1.3,3.0,3.0)),_stNoise(q*vec3(1.1,2.6,2.6)+7.0));\\n'
    + '  float d=length(g.yz-vec2(-0.62,0.35))*15.0+0.9*_stNoise(q*vec3(0.9,2.0,2.0)+3.0),a=fract(d),w=fwidth(d);\\n'
    + '  float ring=mix(smoothstep(0.15,0.86,a)*(1.0-smoothstep(0.90,0.99,a)),0.42,smoothstep(0.3,0.9,w));\\n'
    + '  float fibre=_stFine(q*vec3(5.0,120.0,120.0)),pore=smoothstep(0.66,0.92,_stFine(q*vec3(7.0,190.0,190.0)+9.0));\\n'
    + '  float t=clamp(0.08+0.60*ring+0.26*(fibre-0.5)+0.30*pore+0.24*(_stNoise(q*vec3(0.8,4.0,4.0)+5.0)-0.5),0.0,1.0);\\n'
    + '  return vec4(mix(pale,dark,t),0.5-0.30*ring+0.22*(fibre-0.5)-0.12*pore);\\n'
    + '}\\n'
    + 'vec4 studioBrushed(vec3 q,vec3 base){float a=_stFine(q*vec3(4.0,190.0,190.0)),b=_stFine(q*vec3(9.0,420.0,420.0)+3.0);return vec4(base*(0.90+0.20*a),0.6*a+0.4*b);}\\n'
    + 'vec4 studioPebble(vec3 q,vec3 base){float a=_stFine(q*34.0),b=_stFine(q*78.0+5.0),h=smoothstep(0.25,0.75,0.65*a+0.35*b);return vec4(base*(0.72+0.42*h),h);}\\n'
    + '// Tilts the normal by a height, whatever space the texture was read in\\n'
    + 'vec3 studioBump(vec3 p,vec3 n,float h,float depth){\\n'
    + '  vec3 dx=dFdx(p),dy=dFdy(p),r1=cross(dy,n),r2=cross(n,dx);float det=dot(dx,r1);\\n'
    + '  vec3 g=sign(det)*(clamp(dFdx(h),-0.5,0.5)*r1+clamp(dFdy(h),-0.5,0.5)*r2)*depth;\\n'
    + '  if(abs(det)<1e-12||length(dx)+length(dy)>0.2)return n;\\n'
    + '  return normalize(abs(det)*n-g);\\n'
    + '}\\n'
    + 'vec3 studioTone(vec3 c){\\n'
    + '  c=max(c,vec3(0.0));\\n'
    + '  c=(c*(2.51*c+0.03))/(c*(2.43*c+0.59)+0.14);\\n'
    + '  return pow(clamp(c,0.0,1.0),vec3(1.0/2.2));\\n'
    + '}\\n';
};`,
  },
];

/** What the functions above share: random numbers from a seed, and the soft curve of kit.ts measured along its length. */
const SHARED = String.raw`
const chance = (seed) => { let s = (Math.imul(Math.round(seed === undefined ? 1 : Number(seed) || 0) + 1, 0x9e3779b1)) | 0; return () => { s = (s + 0x6d2b79f5) | 0; let z = Math.imul(s ^ (s >>> 15), 1 | s); z = (z + Math.imul(z ^ (z >>> 7), 61 | z)) ^ z; return ((z ^ (z >>> 14)) >>> 0) / 4294967296; }; };
const checked = (name, call, takes, fn) => {
  const wants = takes ? takes.split(' ').map((q) => q.split(':')) : [], num = (v) => typeof v === 'number' && Number.isFinite(v);
  const is = { n: [num, 'a number'], t: [(v) => typeof v === 'string' || num(v), 'text'], l: [Array.isArray, 'a list'], p: [(v) => Array.isArray(v) && v.length > 1 && v.every((q) => Array.isArray(q) && num(q[0]) && num(q[1])), 'a list of two or more [x,y]'] };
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
  return names.length ? SHARED + PARTS.filter((p) => names.includes(p.name)).map((p) => `const ${p.name} = checked(${jsLiteral(p.name)}, ${jsLiteral(callOf(p))}, ${jsLiteral(p.takes)}, (() => {\n${p.source}\n})());\n`).join('') : '';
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
  return `${found.map((p) => `${p.name}: ${p.makes}.\n ${p.call}\n ${p.example}`).join('\n')}\nCall ${names.length > 1 ? 'them' : 'it'} in the drawing like line() or say(): already there, nothing to load. The look is yours to draw.`
    + (names.includes('surface') && !names.includes('studioLight') ? '\nIn a 3D shader() use studioLight for this: {find:"studioLight"}.' : '');
}
