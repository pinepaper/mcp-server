/**
 * The local editor's page: the film's files, its parts and words on the left, the picture, what can be changed on the right, and when
 * each part is seen below. Everything shown is put in as text, never as HTML.
 *
 * Two sealed frames run the drawing. One paints the picture. The other is small and works out where each part is, so that finding out
 * never holds the picture up.
 */
const STYLE: string = String.raw`
*{box-sizing:border-box}html,body{height:100%}body{margin:0;background:#0f1426;color:#e7eaf3;font:14px/1.4 Inter,system-ui,sans-serif;display:grid;grid-template:54px minmax(0,1fr) 216px/250px minmax(0,1fr) 290px;overflow:hidden}body.still{grid-template-rows:54px minmax(0,1fr) 150px}
header{grid-column:1/4;display:flex;align-items:center;gap:14px;padding:0 16px;background:#1b2238;border-bottom:1px solid #2b3452;white-space:nowrap}header b{font-size:16px}#said{flex:1;color:#7ddc9a;font-size:13px;overflow:hidden;text-overflow:ellipsis}#said.bad{color:#ff9b9b}
button{font:inherit;color:#e7eaf3;background:#27304c;border:1px solid #36416a;border-radius:8px;padding:7px 13px;cursor:pointer}button:hover{background:#303b5e}button:disabled{opacity:.45;cursor:default}button.pri{background:#4f3fe6;border-color:#4f3fe6;font-weight:600}:focus-visible{outline:2px solid #9aa8ff;outline-offset:1px}
aside{background:#161c31;border-right:1px solid #2b3452;padding:12px;overflow:auto;min-height:0}aside.r{border:0;border-left:1px solid #2b3452}h2{font-size:12px;color:#9aa5c7;margin:16px 0 6px;font-weight:600}h2:first-child{margin-top:0}
.row{display:flex;width:100%;align-items:center;gap:8px;padding:5px 8px;border-radius:6px;border:0;background:none;text-align:left;white-space:nowrap}button.row:hover{background:#222b49}.row.on,button.row.on:hover{background:#33408a}.row .n{overflow:hidden;text-overflow:ellipsis;flex:1}.row .x{color:#8f9bc0;font-size:12px}.k{width:14px;color:#8aa0ff;text-align:center}.off .n{text-decoration:line-through;color:#8f9bc0}
main{position:relative;display:grid;place-items:center;background:#0b1020;min-height:0;overflow:hidden}#pic{position:relative;touch-action:none}#pic canvas{display:block;width:100%;height:100%;border-radius:3px}.sel{position:absolute;border:2px solid #6d7dff;pointer-events:none}.sel i{position:absolute;width:12px;height:12px;background:#fff;border:2px solid #6d7dff;border-radius:2px;pointer-events:auto}.tag{position:absolute;left:-2px;bottom:100%;background:#5a6af0;color:#fff;font-size:12px;padding:2px 8px;border-radius:4px;white-space:nowrap;max-width:320px;overflow:hidden;text-overflow:ellipsis}.sel.low .tag{bottom:auto;top:0}
#wrong{position:absolute;left:16px;right:16px;bottom:16px;background:#4a1f2b;border:1px solid #a5485f;border-radius:8px;padding:10px 14px;white-space:pre-wrap}[hidden]{display:none!important}
label{display:block;color:#9aa5c7;font-size:12px;margin:10px 0 4px}input,textarea{width:100%;font:inherit;color:#e7eaf3;background:#0f1426;border:1px solid #36416a;border-radius:6px;padding:7px 9px}textarea{resize:vertical}.words>*{margin-bottom:6px}.two{display:grid;grid-template-columns:1fr 1fr;gap:0 8px}.sw{display:grid;grid-template-columns:30px 1fr;gap:4px 8px;align-items:center;margin:6px 0}.sw input[type=color]{padding:0;height:30px;border-radius:6px;cursor:pointer}.sw small,.hint{color:#8f9bc0;font-size:12px}.sw small,.sw .small{grid-column:2;justify-self:start}.small{padding:2px 9px;font-size:12px}.btns{display:flex;gap:8px;margin-top:14px;flex-wrap:wrap}
footer{grid-column:1/4;display:grid;grid-template-columns:minmax(0,1fr) 470px;background:#141a2e;border-top:1px solid #2b3452;min-height:0}.still footer{grid-template-columns:1fr}#tl{padding:10px 16px;display:flex;flex-direction:column;min-height:0}.still #tl{display:none}#go{display:flex;gap:10px;align-items:center;margin-bottom:8px}#play{padding:3px 12px}#bars{position:relative;overflow:auto;flex:1;cursor:pointer;touch-action:none}.bar{display:grid;grid-template-columns:150px 1fr;align-items:center;height:22px;font-size:12px;color:#b9c2dd}.bar>span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;padding-right:8px}.bar div{position:relative;height:14px;background:#1d2540;border-radius:4px;overflow:hidden}.bar em{position:absolute;top:0;bottom:0;background:#3d4c86}.bar.on em{background:#6d7dff}#ph{position:absolute;top:0;width:2px;background:#ff6b6b;pointer-events:none}
#code{display:flex;flex-direction:column;min-height:0;background:#0b1020;border-left:1px solid #2b3452}#code>div{display:flex;align-items:center;gap:8px;padding:6px 14px;color:#8f9bc0;font-size:12px}#code>div span{flex:1}#code button{padding:3px 10px;font-size:12px}pre,#edit{margin:0;padding:4px 14px 10px;font:12px/1.55 ui-monospace,Menlo,Consolas,monospace;color:#c9d2ee;overflow:auto;flex:1;white-space:pre;tab-size:2}#edit{border:0;border-radius:0;background:#0b1020;resize:none}pre mark{background:#33408a;color:#fff;border-radius:3px}
.stage{position:absolute;width:1px;height:1px;left:-9px;border:0;opacity:0}`;

const BODY = `<header><b>PinePaper</b><span id="film"></span><span id="said" role="status"></span><button id="undo">Undo</button><button id="redo">Redo</button><button id="scene" hidden title="Every part an item of its own and every word real text, in PinePaper Studio">Make editable</button><button id="save" class="pri">Save film</button></header>
<aside aria-label="Film"><h2>Files</h2><div id="files"></div><h2>Parts</h2><div id="parts"></div><h2 id="allwords">All words</h2><div id="words"></div></aside>
<main><div id="pic"><canvas id="show"></canvas><div id="sels"></div></div><div id="wrong" role="alert" hidden></div></main>
<aside class="r" aria-label="This part"><div id="one"></div></aside>
<footer><div id="tl"><div id="go"><button id="play" aria-label="Play">▶</button><span id="now"></span></div><div id="bars"><div id="ph"></div></div></div>
<div id="code"><div><span id="codeof"></span><button id="write">Edit code</button><button id="keep" hidden>Use this code</button><button id="drop" hidden>Cancel</button></div><pre id="read" tabindex="0"></pre><textarea id="edit" spellcheck="false" aria-label="The drawing's code" hidden></textarea></div></footer>`;

const SCRIPT: string = String.raw`
'use strict';
const $ = (id) => document.getElementById(id), el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; };
const get = async (path) => { const r = await fetch(path, { cache: 'no-store' }); if (!r.ok) throw new Error('the editor answered ' + r.status); return r.json(); };
const post = async (path, body) => { const r = await fetch(path, { method: 'POST', body: JSON.stringify(body || {}) }); if (!r.ok && r.status !== 500) throw new Error('the editor answered ' + r.status); return r.json(); };
let state = null, picture = null, scout = null, whole = false, time = 0, playing = false, filming = false, boxes = [], hits = null, seen = null, picked = new Set(), local = null, shownSource = '', asking = 0, used = []; const heard = new Set();
const plain = document.createElement('canvas').getContext('2d'), own = (c) => { plain.fillStyle = '#000'; plain.fillStyle = c; return plain.fillStyle; };
const wordsNow = () => state.words.filter((w) => !w.maybe || heard.has(w.text.trim())), hear = (r) => { const n = heard.size; for (const s of r.heard || []) heard.add(String(s)); (r.used || []).forEach((u, i) => { used[i] = used[i] || new Set(); for (const c of u) used[i].add(c); }); return heard.size > n; };

// ── The sealed frames
const bytes = (b) => Uint8Array.from(atob(b), (c) => c.charCodeAt(0)).buffer;
const pixels = async (p) => {
  const img = new Image(); img.src = 'data:image/svg+xml;base64,' + p.bytes; await img.decode();
  const w = img.naturalWidth || 300, h = img.naturalHeight || 150, k = Math.min(4096 / Math.max(w, h), Math.max(1, 2048 / Math.max(w, h))), c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(w * k)); c.height = Math.max(1, Math.round(h * k)); c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
  return bytes(c.toDataURL('image/png').split(',')[1]);
};
async function openStage(sent, scale) {
  const f = el('iframe', 'stage'); f.setAttribute('sandbox', 'allow-scripts'); f.setAttribute('aria-hidden', 'true'); f.tabIndex = -1; f.src = 'frame';
  const up = new Promise((r) => { f.onload = r; }); document.body.append(f); await up;
  const ch = new MessageChannel(), waiting = new Map(); let n = 0, dead = null;
  const s = {
    end(why) { if (dead) return; dead = why || 'closed'; f.remove(); ch.port1.close(); removeEventListener('message', broken); for (const w of waiting.values()) w({ ok: false, error: dead }); waiting.clear(); },
    get dead() { return dead; },
    ask(m, limit) {
      if (dead) return Promise.resolve({ ok: false, error: dead });
      return new Promise((done) => { const id = ++n, timer = setTimeout(() => s.end('It took over ' + limit / 1000 + ' s, so it was stopped.'), limit); waiting.set(id, (r) => { clearTimeout(timer); waiting.delete(id); done(r); }); ch.port1.postMessage(Object.assign({}, m, { id }), []); });
    },
  };
  const broken = (e) => {
    if (e.source !== f.contentWindow || !e.data || typeof e.data.ppDraw !== 'string') return;
    const line = Number(e.data.line) - sent.firstLine + 1;
    s.end(e.data.ppDraw.replace(/^Uncaught /, '').slice(0, 300) + (line >= 1 && line <= sent.source.split('\n').length ? ' (line ' + line + ')' : ''));
  };
  addEventListener('message', broken);
  ch.port1.onmessage = (e) => { const m = e.data || {}, w = waiting.get(m.id); if (w) w(m.ok === true ? m : { ok: false, error: String(m.error).slice(0, 400) }); };
  f.contentWindow.postMessage(sent.script, '*', [ch.port2]);
  const pictures = await Promise.all(sent.pictures.map(async (p) => ({ name: p.name, bytes: p.svg ? await pixels(p) : bytes(p.bytes) })));
  const m = state.made, r = await s.ask({ do: 'load', width: m.width, height: m.height, duration: m.duration, fps: m.fps, scale, still: state.still, source: sent.source, parts: sent.parts, fonts: sent.fonts.map((x) => Object.assign({}, x, { bytes: bytes(x.bytes) })), pictures, brand: sent.brand }, 20000);
  if (!r.ok) { s.end(r.error); throw new Error(r.error); }
  return s;
}
const wrong = (text) => { $('wrong').hidden = !text; $('wrong').textContent = text || ''; };
let loading = 0;
async function load() {
  const mine = ++loading, m = state.made, long = Math.max(m.width, m.height);
  shownSource = state.source;
  const pair = async (sent) => {
    if (sent.error) throw new Error(sent.error);
    const a = await openStage(sent, Math.min(1, 1600 / long));
    try {
      const first = await a.ask({ do: 'frame', t: at() }, 8000); if (!first.ok) throw new Error(first.error);
      return [a, await openStage(sent, Math.min(1, 480 / long)), first.bitmap];
    } catch (e) { a.end(); throw e; }
  };
  let got, plain = false;
  try { got = await pair(await get('stage')); }
  catch (e) {
    // Marked for its parts it does not run. As it was written it may: then its words and colours can still be changed.
    try { got = await pair(await get('stage-whole')); plain = true; } catch (again) { if (mine === loading) wrong('This drawing does not run: ' + again.message + (picture ? '\nThe picture is the last one that did. Undo, or correct the code.' : '')); return; }
  }
  if (mine !== loading) { got[0].end(); got[1].end(); got[2].close(); return; }
  if (picture) picture.end(); if (scout) scout.end();
  used = []; picture = got[0]; scout = got[1]; whole = plain; seen = null; paint(got[2]); wrong('');
  if (plain) { picked.clear(); boxes = []; }
  list(); await where(); times(mine);
}
const at = () => (state.still ? 0 : Math.min(Math.max(0, time), state.made.duration - 1 / state.made.fps));
function paint(bitmap) { const c = $('show'); if (c.width !== bitmap.width || c.height !== bitmap.height) { c.width = bitmap.width; c.height = bitmap.height; } const x = c.getContext('2d'); x.clearRect(0, 0, c.width, c.height); x.drawImage(bitmap, 0, 0); bitmap.close(); }
// One frame at a time; while one is painted only the newest wish is kept.
let busy = false, again = false;
async function frame() {
  if (busy) { again = true; return; }
  busy = true;
  do { again = false; const p = picture; if (!p) break; const r = await p.ask({ do: 'frame', t: at() }, 8000); if (r.ok) { if (p === picture) paint(r.bitmap); else r.bitmap.close(); } else if (p === picture) wrong('At ' + at().toFixed(2) + ' s: ' + r.error); } while (again);
  busy = false;
}
async function where() {
  if (whole || !scout || !state.parts.length) { boxes = []; hits = null; select(); return; }
  const mine = ++asking, s = scout, r = await s.ask({ do: 'where', t: at(), count: state.parts.length, map: true }, 30000);
  if (mine !== asking || s !== scout) return;
  if (r.ok) { if (hear(r)) list(); boxes = r.boxes; hits = { map: r.map, w: r.w, h: r.h }; }
  select();
}
// When each part is seen: looked at through the film, little by little.
async function times(mine) {
  if (state.still || whole || !state.parts.length) return bars();
  const N = 32, got = state.parts.map(() => []);
  for (let i = 0; i < N; i++) {
    const s = scout, r = await s.ask({ do: 'where', t: Math.min((i + .5) / N * state.made.duration, state.made.duration - 1 / state.made.fps), count: state.parts.length }, 30000);
    if (mine !== loading || !r.ok) return;
    hear(r); r.boxes.forEach((b, k) => { if (got[k]) got[k].push(!!b); });
    if (i % 4 === 3) { seen = { N, got }; bars(); }
  }
  list(); if (!$('one').contains(document.activeElement)) side();
}

// ── What is shown beside it
const size = (n) => (n > 1e6 ? (n / 1e6).toFixed(1) + ' MB' : Math.max(1, Math.round(n / 1e3)) + ' KB');
const isWord = (p) => wordsNow().some((w) => w.part === p.place);
const row = (icon, name, extra, on, act) => { const b = el(act ? 'button' : 'div', 'row' + (on ? ' on' : '')); b.append(el('span', 'k', icon), el('span', 'n', name)); if (extra) b.append(el('span', 'x', extra)); b.title = name; if (act) b.onclick = act; return b; };
const span = (k) => { const g = seen && seen.got[k]; if (!g || !g.length || g.every(Boolean)) return ''; const a = g.indexOf(true), b = g.lastIndexOf(true); if (a < 0) return ''; const s = (i) => (i / seen.N * state.made.duration).toFixed(1); return s(a) + '–' + s(b + 1) + ' s'; };
const fill = (box, kids) => { const top = box.scrollTop; box.replaceChildren(...kids); box.scrollTop = top; };
function list() {
  $('film').textContent = state.film; document.title = state.film + ' · PinePaper'; document.body.classList.toggle('still', state.still);
  $('save').textContent = filming ? 'Making it…' : state.still ? 'Save picture' : 'Save film'; $('save').disabled = filming; $('scene').hidden = !state.still; $('scene').disabled = filming; if (sceneOf !== null && sceneOf !== state.source + JSON.stringify(state.made)) { sceneOf = null; $('scene').textContent = 'Make editable'; } $('undo').disabled = filming || !state.canUndo; $('redo').disabled = filming || !state.canRedo;
  fill($('files'), state.files.map((f) => (f.kind === 'before' ? row('↺', 'the version before', 'bring back', false, () => change({ do: 'before' })) : row(f.kind === 'film' ? '▶' : '✎', f.name, size(f.bytes)))));
  fill($('parts'), whole || !state.parts.length ? [el('div', 'hint', 'This code is written as one piece, so it stays one part. Its words, colours and code can be changed.')] : state.parts.map((p) => {
    const r = row(isWord(p) ? 'T' : '◻', p.name, p.change.hide ? 'hidden' : span(p.place), picked.has(p.key), (e) => { pick(p.key, e.shiftKey || e.metaKey || e.ctrlKey); goTo(p); }); if (p.change.hide) r.classList.add('off'); r.setAttribute('aria-pressed', picked.has(p.key)); return r; }));
  $('allwords').textContent = 'All words (' + wordsNow().length + ')';
  fill($('words'), wordsNow().map((w) => row('', w.text.replace(/\n/g, ' '), '', false, () => { const p = state.parts[w.part]; picked = new Set(p && !whole ? [p.key] : []); lone = p && !whole ? null : w.at; all(); if (p && !whole) goTo(p); const box = document.querySelector('[data-at="' + w.at + '"]'); if (box) { box.focus(); box.select(); } })));
  bars(); clock();
}
let lone = null, sceneOf = null;
// A part picked in a list that is not seen now: the film goes to the middle of when it is.
function goTo(p) { const g = seen && seen.got[p.place]; if (playing || boxes[p.place] || !g || !picked.has(p.key)) return; const on = g.map((v, i) => (v ? i : -1)).filter((i) => i >= 0); if (!on.length) return; time = (on[on.length >> 1] + .5) / seen.N * state.made.duration; clock(); frame(); where().then(() => { if (!$('one').contains(document.activeElement)) side(); }); }
function bars() {
  if (state.still) return;
  const ps = whole ? [] : state.parts.filter((p) => !p.change.hide), kids = ps.map((p) => {
    const b = el('div', 'bar' + (picked.has(p.key) ? ' on' : '')), d = el('div'), g = seen && seen.got[p.place]; b.append(el('span', '', p.name), d);
    if (g) for (let i = 0; i < g.length; i++) if (g[i]) { let j = i; while (j < g.length && g[j]) j++; const e = el('em'); e.style.left = i / seen.N * 100 + '%'; e.style.width = (j - i) / seen.N * 100 + '%'; d.append(e); i = j; }
    return b; });
  if (!kids.length) { const b = el('div', 'bar'), d = el('div'), e = el('em'); e.style.left = 0; e.style.width = '100%'; d.append(e); b.append(el('span', '', 'The film'), d); kids.push(b); }
  fill($('bars'), kids.concat($('ph'))); $('ph').style.height = kids.length * 22 + 'px'; clock();
}
function clock() { if (state.still) return; const d = state.made.duration; $('now').textContent = at().toFixed(1) + ' s of ' + (+d.toFixed(2)) + ' s'; $('ph').style.left = 'calc(150px + (100% - 150px) * ' + at() / d + ')'; $('play').textContent = playing ? '❚❚' : '▶'; $('play').setAttribute('aria-label', playing ? 'Pause' : 'Play'); }

const chosen = () => state.parts.filter((p) => picked.has(p.key));
const changeOf = (p) => (local && local[p.key]) || p.change;
function select() {
  const kids = [];
  if (!playing) for (const p of chosen()) {
    const b = boxes[p.place]; if (!b) continue;
    const m = state.made, s = el('div', 'sel' + (b[1] < m.height * .06 ? ' low' : '')), tag = el('span', 'tag', p.name);
    s.style.left = b[0] / m.width * 100 + '%'; s.style.top = b[1] / m.height * 100 + '%'; s.style.width = (b[2] - b[0]) / m.width * 100 + '%'; s.style.height = (b[3] - b[1]) / m.height * 100 + '%'; s.append(tag);
    if (picked.size === 1) for (const [x, y] of [[0, 0], [1, 0], [0, 1], [1, 1]]) { const i = el('i'); i.style[x ? 'right' : 'left'] = '-7px'; i.style[y ? 'bottom' : 'top'] = '-7px'; i.style.cursor = x === y ? 'nwse-resize' : 'nesw-resize'; i.onpointerdown = (e) => resize(e, p, b); s.append(i); }
    kids.push(s);
  }
  $('sels').replaceChildren(...kids);
}
const hex = (c) => { const m = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(c); return m ? '#' + (m[1].length === 3 ? m[1].replace(/./g, '$&$&') : m[1]).toLowerCase() : null; };
function colours(places) {
  const cs = state.colours.filter((c) => !places || c.parts.some((i) => places.includes(i)) || places.some((i) => used[i] && used[i].has(own(c.text)))); if (!cs.length) return [];
  const ps = places ? places.map((i) => state.parts[i]) : [];
  return [el('label', '', 'Colours')].concat(cs.map((c) => {
    // In a part that paints with it, the colour is changed there alone, unless nothing else has it.
    const here = ps.filter((p) => used[p.place] && used[p.place].has(own(c.text))), shared = state.parts.some((p) => !places || (!places.includes(p.place) && (c.parts.includes(p.place) || (used[p.place] && used[p.place].has(own(c.text)))))) || c.times > 1, only = here.length > 0 && shared;
    const mine = ps.length && ps[0].change.colours && ps[0].change.colours[c.text], now = mine || c.text, d = el('div', 'sw'), t = el('input'), h = hex(now), s = h ? el('input') : el('span'); t.value = now; t.setAttribute('aria-label', 'Colour ' + now);
    const put = (to) => { to = to.trim(); if (!to || to === now) return; if (!CSS.supports('color', to)) { say(to + ' is not a colour like #1C1C1C.', true); t.value = now; return; } if (only) partly(() => Object.fromEntries(fresh(here.map((p) => p.key)).map((p) => [p.key, Object.assign({}, p.change, { colours: Object.assign({}, p.change.colours, { [c.text]: to }) })]))); else change({ do: 'colour', was: c.text, to }); };
    if (h) { s.type = 'color'; s.value = h; s.setAttribute('aria-label', 'Pick another colour for ' + now); s.onchange = () => put(s.value); } t.onchange = () => put(t.value); d.append(s, t);
    if (only) { if (mine) { const b = el('button', 'small', 'Use it everywhere'); b.onclick = () => change({ do: 'colour', was: c.text, to: mine }); d.append(b); } else d.append(el('small', '', 'changes in this part only')); }
    else if (places ? shared : c.times > 1 || c.parts.length > 1) d.append(el('small', '', 'changes everywhere it is used')); return d; }));
}
const words = (ws) => (ws.length ? [el('label', '', 'Words')].concat([(() => { const d = el('div', 'words'); d.append(...ws.map((w) => { const i = el(w.text.includes('\n') ? 'textarea' : 'input'); i.value = w.text; i.dataset.at = w.at; i.setAttribute('aria-label', 'Words: ' + w.text); i.onchange = () => { if (i.value !== w.text) change({ do: 'word', at: w.at, was: w.text, to: i.value }); }; return i; })); return d; })()]) : []);
function side() {
  const ps = chosen(), kids = [], keys = ps.map((p) => p.key), each = (make) => partly(() => Object.fromEntries(fresh(keys).map((p) => [p.key, make(p)])));
  if (!ps.length) {
    kids.push(el('h2', '', 'Nothing picked'), el('p', 'hint', whole ? 'Pick a word in the list to change it.' : 'Click something in the picture, or in the list. Hold Shift to pick several.'));
    const w = state.words.filter((x) => x.at === lone); kids.push(...words(w), ...colours(null));
  } else {
    kids.push(el('h2', '', ps.length === 1 ? 'This part' : ps.length + ' parts'));
    if (ps.length === 1) {
      const p = ps[0], n = el('input'); n.value = p.name; n.id = 'name'; n.onchange = () => { const name = n.value.trim() || undefined; each((q) => Object.assign({}, q.change, { name })); }; const l = el('label', '', 'Name'); l.htmlFor = 'name'; kids.push(l, n);
      kids.push(...words(wordsNow().filter((w) => w.part === p.place)));
    }
    kids.push(...colours(ps.map((p) => p.place)));
    const two = el('div', 'two'), field = (name, value, end, put) => { const d = el('div'), l = el('label', '', name), i = el('input'); l.htmlFor = i.id = 'f' + name; i.value = value + end; i.onchange = () => { const v = parseFloat(i.value); if (Number.isFinite(v)) put(v); else i.value = value + end; }; d.append(l, i); two.append(d); };
    const c = ps[0].change;
    if (ps.length === 1) { field('Across', c.dx || 0, '', (v) => each((p) => Object.assign({}, p.change, { dx: v }))); field('Down', c.dy || 0, '', (v) => each((p) => Object.assign({}, p.change, { dy: v }))); field('Size', Math.round((c.scale === undefined ? 1 : c.scale) * 100), '%', (v) => { if (v > 0) each((p) => about(p, { scale: v / 100 })); }); field('Turn', c.rot || 0, '°', (v) => each((p) => about(p, { rot: v }))); kids.push(two); }
    const b = el('div', 'btns'), hide = el('button', '', ps.every((p) => p.change.hide) ? 'Show' : 'Hide'), back = el('button', '', 'Put back as drawn'), hid = !ps.every((p) => p.change.hide);
    hide.onclick = () => each((p) => Object.assign({}, p.change, { hide: hid || undefined })); back.onclick = () => each((p) => (p.change.name ? { name: p.change.name } : {})); back.disabled = ps.every((p) => !Object.keys(p.change).some((k) => k !== 'name')); b.append(hide, back); kids.push(b);
    if (ps.length === 1 && !boxes[ps[0].place] && !ps[0].change.hide && !state.still) kids.push(el('p', 'hint', 'It is not seen at this moment. Its bar below shows when it is.'));
  }
  fill($('one'), kids);
}
function code() {
  const p = chosen()[0], s = state.source, pre = $('read'); $('codeof').textContent = p ? 'The code of this part' : 'The code'; pre.replaceChildren();
  if (!p) { pre.textContent = s; return; }
  const m = el('mark', '', s.slice(p.start, p.end)); pre.append(s.slice(0, p.start), m, s.slice(p.end)); pre.scrollTop = Math.max(0, m.offsetTop - pre.offsetTop - 30); pre.scrollLeft = 0;
}
const all = () => { list(); select(); side(); code(); };
function pick(key, more) { lone = null; if (more) { if (picked.has(key)) picked.delete(key); else picked.add(key); } else picked = new Set(key ? [key] : []); all(); const on = document.querySelector('#parts .on'); if (on) on.scrollIntoView({ block: 'nearest' }); }

// ── Changes
const say = (text, bad) => { $('said').textContent = text; $('said').classList.toggle('bad', !!bad); };
const partsNow = () => { const o = {}; for (const p of state.parts) { const c = changeOf(p); if (Object.keys(c).length) o[p.place] = c; } return o; };
const sendParts = (s) => (s ? s.ask({ do: 'parts', parts: partsNow() }, 5000) : null);
async function take(next, error) {
  state = next; local = null; for (const k of picked) if (!state.parts.some((p) => p.key === k)) picked.delete(k);
  if (error) say(error, true); else say(state.filmIsOld ? 'Saved in ' + state.film + '.draw.js. Press ' + (state.still ? 'Save picture' : 'Save film') + ' to make it.' : 'Up to date');
  all();
  if (state.source !== shownSource) return load();
  sendParts(picture); sendParts(scout); frame(); await where(); side();
}
// One after the other, each from what the one before it left: two quick changes both count.
let line = Promise.resolve();
const change = (c) => (line = line.then(() => send(typeof c === 'function' ? c() : c)));
async function send(c) { try { const r = await post('change', c); if (r.state) await take(r.state, r.error); else say(r.error || 'It was not changed.', true); } catch (e) { say('The editor is closed. Start it again to go on. (' + e.message + ')', true); } }
const partly = (make) => change(() => ({ do: 'parts', changes: typeof make === 'function' ? make() : make }));
const fresh = (keys) => state.parts.filter((p) => keys.includes(p.key));
// Turned and resized about the middle of where it is now, as it was before any change.
const about = (p, more) => { const c = p.change, b = boxes[p.place], o = Object.assign({}, c, more); if (c.cx === undefined && b) { o.cx = (b[0] + b[2]) / 2 - (c.dx || 0); o.cy = (b[1] + b[3]) / 2 - (c.dy || 0); } return o; };
const live = (l) => { local = l; sendParts(picture); frame(); };
function drag(e, move, done) {
  e.preventDefault(); const x0 = e.clientX, y0 = e.clientY, k = state.made.width / $('pic').clientWidth; let went = false;
  const mv = (v) => { const dx = (v.clientX - x0) * k, dy = (v.clientY - y0) * k; if (!went && Math.hypot(v.clientX - x0, v.clientY - y0) < 3) return; went = true; move(dx, dy, v); }, up = () => { removeEventListener('pointermove', mv); removeEventListener('pointerup', up); removeEventListener('pointercancel', up); done(went); };
  addEventListener('pointermove', mv); addEventListener('pointerup', up); addEventListener('pointercancel', up);
}
const commit = () => { const l = local; if (l) partly(l); /* kept in local until the answer, so the picture does not jump back */ };
function resize(e, p, b) {
  if (filming) return; e.stopPropagation(); const cx = (b[0] + b[2]) / 2, cy = (b[1] + b[3]) / 2, r = $('pic').getBoundingClientRect(), k = state.made.width / r.width, far = (v) => Math.hypot((v.clientX - r.left) * k - cx, (v.clientY - r.top) * k - cy), from = Math.max(4, far(e)), was = p.change.scale === undefined ? 1 : p.change.scale;
  drag(e, (_x, _y, v) => { const f = far(v) / from, s = document.querySelector('.sel'); live({ [p.key]: about(p, { scale: Math.round(Math.max(.05, was * f) * 1000) / 1000 }) }); if (s) { s.style.transform = 'scale(' + f + ')'; } }, (went) => { if (went) commit(); });
}
$('pic').onpointerdown = (e) => {
  if (whole || !hits || e.button) return; if (playing) stop();
  const r = $('pic').getBoundingClientRect(), x = (e.clientX - r.left) / r.width, y = (e.clientY - r.top) / r.height; let place = -1;
  // The point itself, else the nearest painted one close by: letters are thin.
  for (const d of [0, 1, 2, 4]) { for (let a = 0; a < (d ? 8 : 1) && place < 0; a++) { const px = Math.floor(x * hits.w) + Math.round(d * Math.cos(a * Math.PI / 4)), py = Math.floor(y * hits.h) + Math.round(d * Math.sin(a * Math.PI / 4)); if (px >= 0 && py >= 0 && px < hits.w && py < hits.h) place = hits.map[py * hits.w + px] - 1; } if (place >= 0) break; }
  const inside = chosen().find((p) => { const b = boxes[p.place]; return b && x * state.made.width >= b[0] && x * state.made.width <= b[2] && y * state.made.height >= b[1] && y * state.made.height <= b[3]; });
  const more = e.shiftKey || e.metaKey, p = state.parts[place]; if (!p && !inside) { pick(null); return; }
  if (more) { if (p) pick(p.key, true); return; }
  // What is picked can be taken by any point in its frame; a click there without a move picks what is under it.
  if (!inside) pick(p.key);
  if (filming) return;
  const moving = chosen();
  drag(e, (dx, dy) => { const l = {}; for (const q of moving) l[q.key] = Object.assign({}, q.change, { dx: Math.round((q.change.dx || 0) + dx), dy: Math.round((q.change.dy || 0) + dy) }); live(l); const w = $('pic').clientWidth / state.made.width; for (const s of document.querySelectorAll('.sel')) s.style.transform = 'translate(' + dx * w + 'px,' + dy * w + 'px)'; }, (went) => { if (went) commit(); else if (inside && p) pick(p.key); });
};
addEventListener('keydown', (e) => {
  const typing = /^(INPUT|TEXTAREA)$/.test(e.target.tagName), cmd = e.metaKey || e.ctrlKey;
  if (cmd && e.key.toLowerCase() === 'z' && !typing) { e.preventDefault(); $(e.shiftKey ? 'redo' : 'undo').click(); return; }
  if (cmd && e.key.toLowerCase() === 's') { e.preventDefault(); if (typing) e.target.blur(); $(!$('keep').hidden ? 'keep' : 'save').click(); return; }
  if (typing || cmd) return;
  if (e.key === ' ' && e.target.tagName !== 'BUTTON') { e.preventDefault(); $('play').click(); }
  else if (e.key === 'Escape') pick(null);
  else if (/^Arrow/.test(e.key) && picked.size && !filming) { e.preventDefault(); const n = e.shiftKey ? 10 : 1, dx = e.key === 'ArrowLeft' ? -n : e.key === 'ArrowRight' ? n : 0, dy = e.key === 'ArrowUp' ? -n : e.key === 'ArrowDown' ? n : 0; partly(() => Object.fromEntries(chosen().map((p) => [p.key, Object.assign({}, p.change, { dx: (p.change.dx || 0) + dx, dy: (p.change.dy || 0) + dy })]))); }
});
$('undo').onclick = () => change({ do: 'undo' }); $('redo').onclick = () => change({ do: 'redo' });
$('save').onclick = async () => {
  filming = true; list(); const began = Date.now(), tick = setInterval(() => say('Making ' + state.film + '… ' + Math.round((Date.now() - began) / 1000) + ' s'), 500);
  try { const r = await post('film'); clearInterval(tick); filming = false; if (r.state) await take(r.state, r.error); else say(r.error, true); if (r.error) wrong(r.error); else say(state.film + ' is made (' + Math.round((Date.now() - began) / 1000) + ' s)'); }
  catch (e) { say('It was not made: ' + e.message, true); } finally { clearInterval(tick); filming = false; list(); }
};
// First it is made, and the button then opens it. A change to the drawing asks for a new one.
$('scene').onclick = async () => {
  const open = sceneOf !== null; filming = true; list(); say(open ? 'Opening PinePaper Studio…' : 'Making every part an item of its own…');
  try { const r = await post(open ? 'open-scene' : 'editable'); filming = false; if (r.error) { say(open ? 'It could not be opened' : 'It was not made', true); wrong(r.error); } else if (open) say('Open in PinePaper Studio, in its own window'); else { wrong(''); sceneOf = state.source + JSON.stringify(state.made); $('scene').textContent = 'Open in PinePaper'; say(r.items + ' items in ' + r.file + '. ' + r.note); } }
  catch (e) { say('It was not made: ' + e.message, true); } finally { filming = false; list(); }
};
const writing = (on) => { $('edit').hidden = $('keep').hidden = $('drop').hidden = !on; $('read').hidden = $('write').hidden = on; };
$('write').onclick = () => { const p = chosen()[0], t = $('edit'); writing(true); t.value = state.source; t.focus(); if (p) { t.setSelectionRange(p.start, p.end); t.scrollTop = Math.max(0, (state.source.slice(0, p.start).split('\n').length - 2) * 18.6); } };
$('drop').onclick = () => writing(false); $('keep').onclick = async () => { const to = $('edit').value; writing(false); await change({ do: 'code', to }); };

// ── Time
let began = 0;
const stop = () => { playing = false; clock(); where().then(side); };
$('play').onclick = () => { if (playing) return stop(); if (time >= state.made.duration - .05) time = 0; playing = true; began = performance.now() - time * 1000; select(); (async function run() { while (playing) { time = (performance.now() - began) / 1000; if (time >= state.made.duration) { time = state.made.duration; stop(); break; } clock(); await frame(); await new Promise(requestAnimationFrame); } })(); };
$('bars').onpointerdown = (e) => { const go = (v) => { const r = $('bars').getBoundingClientRect(), u = (v.clientX - r.left - 150) / (r.width - 150); time = Math.max(0, Math.min(1, u)) * state.made.duration; clock(); frame(); }; if (playing) { playing = false; } const row = e.target.closest('.bar'), r = $('bars').getBoundingClientRect(); if (e.clientX - r.left < 150) { const n = [...$('bars').children].indexOf(row), p = state.parts.filter((q) => !q.change.hide)[n]; if (p && !whole) { pick(p.key, e.shiftKey); goTo(p); } return; } $('sels').replaceChildren(); go(e); const up = () => { removeEventListener('pointermove', go); removeEventListener('pointerup', up); clock(); where().then(side); }; addEventListener('pointermove', go); addEventListener('pointerup', up); };
const fit = () => { const m = $('pic').parentElement, w = m.clientWidth - 40, h = m.clientHeight - 60, k = Math.min(w / state.made.width, h / state.made.height); $('pic').style.width = state.made.width * k + 'px'; $('pic').style.height = state.made.height * k + 'px'; };
addEventListener('resize', fit);

// ── Begin, and follow what is changed elsewhere
(async () => {
  try { state = await get('state'); } catch (e) { say(e.message, true); return; }
  // The first look is at a moment with something in it.
  time = state.still ? 0 : state.made.duration * .4; fit(); say(state.filmIsOld ? 'Changed since it was made' : 'Ready'); all(); await load(); side(); document.body.dataset.ready = '1';
  let gone = 0;
  for (;;) { await new Promise((r) => setTimeout(r, 1000)); if (filming || local) continue; try { const v = await get('version'); gone = 0; if (v.version > state.version) { const next = await get('state'); if (next.version > state.version) { await take(next); say('Changed in its file, and shown here'); } } } catch (e) { if (++gone === 3) say('The editor is closed. Start it again to go on.', true); } }
})();`;

/** The whole page. Its script and style run by the nonce only. */
export const editorPage = (nonce: string): string => `<!doctype html><html lang="en"><meta charset="utf-8"><link rel="icon" href="data:,"><meta name="viewport" content="width=device-width"><title>PinePaper</title><style nonce="${nonce}">${STYLE}</style><body>${BODY}<script nonce="${nonce}">${SCRIPT}</script></body></html>`;
