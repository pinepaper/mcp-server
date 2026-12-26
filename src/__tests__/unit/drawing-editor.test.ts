/**
 * The local editor for drawn films: how a drawing is cut into parts, what a change writes into its file, and who may ask the editor.
 * What the picture does with a changed part is in drawing-editor-browser.test.ts.
 */
import { afterAll, beforeAll, describe, expect, it } from 'bun:test';
import { mkdtempSync, readFileSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { filmTarget } from '../../cli/film-editor.js';
import { startEditor } from '../../draw/editor/server.js';
import { EditorSession } from '../../draw/editor/session.js';
import { drawingAlone, keptText, madeAs } from '../../draw/source.js';
import { readParts, splitDrawing } from '../../draw/split.js';

const SOURCE = `const INK = '#1C1C1C', RED = '#ff0000'; // one } brace in a comment
function card(c, x) { box(x, 10, 50, 50, 4, RED); say('Your flight', x, 20, 12, INK); }
function draw(ctx, t, { width, height }) {
  ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, width, height);
  // the big sun
  disc(90, 40, 20, '#ffcc00');
  if (t < 1) { say('Hello {you}', 40, 40, 20, INK); } else { say('round', 40, 40, 20, INK); line([[0, 0], [9, 9]], 3, RED); }
  const row = (n) => { box(n, 0, 5, 5, 0, RED); };
  for (let i = 0; i < 3; i++) { row(i * 10); card(ctx, i * 60); }
  ctx.beginPath(); ctx.arc(5, 5, 4, 0, 7); ctx.fillStyle = RED; ctx.fill(); ctx.stroke();
}`;
const made = { width: 160, height: 90, duration: 2, fps: 10 };
let dir = '';
beforeAll(() => { dir = mkdtempSync(join(tmpdir(), 'pp-editor-')); });
afterAll(() => rmSync(dir, { recursive: true, force: true }));
const film = (name: string, text = keptText(SOURCE, made)) => { const f = join(dir, name); writeFileSync(f, 'film'); writeFileSync(`${f}.draw.js`, text); return f; };
const drawing = (f: string) => readFileSync(`${f}.draw.js`, 'utf8');

describe('a drawing cut into parts', () => {
  const { segments, marked } = splitDrawing(SOURCE);
  it('has a part for each thing painted, named as its writer would', () => {
    expect(segments.map((s) => s.name)).toEqual(['Page colour', 'The big sun', 'Hello {you}', 'Words', 'Line', 'Row', 'Shape']);
    expect(new Set(segments.map((s) => s.key)).size).toBe(segments.length);
  });
  it('is the same code with marks in it, on the same lines', () => {
    expect(marked.replace(/__part\(\d+\);/g, '')).toBe(SOURCE);
    expect(marked.split('\n').length).toBe(SOURCE.split('\n').length);
    expect(() => new Function(marked)).not.toThrow();
  });
  it('is not misled by comments, and is quick with a hostile one', () => {
    const odd = "function $a(c) { box(0, 0, 9, 9, 0, '#111'); }\nfunction draw(ctx) { /* } if ( */ $a(ctx); // } {\n  disc(1, 1, 1, '#222'); }";
    expect(splitDrawing(odd).segments.map((x) => x.key)).toEqual(['$a#1', 'disc#1']);
    const began = performance.now(); splitDrawing(`function draw(c) { disc(1, 1, 1, '#222'); } ${'/*a'.repeat(60_000)}`);
    expect(performance.now() - began).toBeLessThan(1500);
  });
  it('leaves code without draw() alone', () => { expect(splitDrawing('const a = 1;')).toEqual({ segments: [], marked: 'const a = 1;' }); });
  it('reads kept changes field by field', () => {
    expect(readParts({ 'disc#1': { dx: 5, dy: 'x', scale: 1e9, colours: { '#fff': '#000', '#111': 'url(x)' }, evil: 1 }, '__proto__#x': {}, 'a b#1': { dx: 1 } })).toEqual({ 'disc#1': { dx: 5, scale: 20, colours: { '#fff': '#000' } } });
    expect(readParts('no')).toBeUndefined();
  });
});

describe('an editing session', () => {
  it('writes each change into the file at once, and undoes it to the letter', async () => {
    const f = film('a.mp4'), first = drawing(f), s = await EditorSession.open(f, false), before = await s.state();
    const hello = before.words.find((w) => w.text === 'Hello {you}')!;
    expect(before.words.find((w) => w.text === 'round')?.maybe).toBe(true);
    expect(await s.change({ do: 'word', at: hello.at, was: hello.text, to: `it's "new"\\` })).toBeNull();
    expect((await s.state()).words.some((w) => w.text === `it's "new"\\`)).toBe(true);
    expect(await s.change({ do: 'parts', changes: { 'disc#1': { dx: 7, colours: { '#ffcc00': '#00ff00' } } } })).toBeNull();
    expect(await s.change({ do: 'colour', was: '#ffcc00', to: '#0000ff' })).toBeNull();
    expect(madeAs(drawing(f)).parts).toEqual({ 'disc#1': { dx: 7, colours: { '#0000ff': '#00ff00' } } });
    for (let i = 0; i < 3; i++) await s.change({ do: 'undo' });
    expect(drawing(f)).toBe(first);
    await s.change({ do: 'redo' });
    expect(drawing(f)).toContain('new');
  });
  it('refuses a word that is no longer there and a colour that is none', async () => {
    const f = film('b.mp4'), s = await EditorSession.open(f, false), text = drawing(f);
    expect(await s.change({ do: 'word', at: 3, was: 'Nope', to: 'x' })).toContain('changed meanwhile');
    expect(await s.change({ do: 'colour', was: '#ff0000', to: `red'); fetch('x` })).toContain('not a colour');
    expect(drawing(f)).toBe(text);
  });
  it('takes in a change made to the file by something else, and can undo it', async () => {
    const f = film('c.mp4'), s = await EditorSession.open(f, false), text = drawing(f), v = (await s.state()).version;
    writeFileSync(`${f}.draw.js`, text.replace('Hello', 'Bye'));
    expect(await s.look()).toBeGreaterThan(v);
    await s.change({ do: 'undo' });
    expect(drawing(f)).toBe(text);
  });
  it('keeps the drawing before when the film is made again, and says when a film is older than its drawing', async () => {
    const f = film('d.mp4'), first = drawing(f), s = await EditorSession.open(f, false);
    await s.change({ do: 'parts', changes: { 'disc#1': { hide: true } } });
    expect((await s.state()).filmIsOld).toBe(true);
    await s.filmedNow();
    expect((await s.state()).filmIsOld).toBe(false);
    expect(readFileSync(`${f}.previous.draw.js`, 'utf8')).toBe(first);
    utimesSync(f, new Date(Date.now() - 3.6e6), new Date(Date.now() - 3.6e6));
    expect((await (await EditorSession.open(f, false)).state()).filmIsOld).toBe(true);
  });
  it('still reads a drawing kept by an earlier version', () => {
    const old = keptText(SOURCE, made).split('\n').filter((l) => !l.startsWith('// To change it by hand')).join('\n');
    expect(drawingAlone(old)).toBe(SOURCE);
  });
  it('opens a film with its drawing, and says what is missing for one without', () => {
    const f = film('e.mp4'), alone = join(dir, 'alone.mp4'); writeFileSync(alone, 'x');
    expect(filmTarget(f)).toEqual({ film: f });
    expect(filmTarget(`${f}.draw.js`)).toEqual({ film: f });
    expect(filmTarget(alone)).toMatchObject({ error: expect.stringContaining('has no drawing beside it') });
    writeFileSync(join(dir, 'loose.draw.js'), 'x');
    expect(filmTarget(join(dir, 'loose.draw.js'))).toMatchObject({ error: expect.stringContaining('loose.mp4.draw.js') });
    expect(filmTarget('scene.batch.json')).toBeNull();
  });
});

describe('who may ask the editor', () => {
  // Bun's own: other tests in this process put a stand-in in the place of the global one.
  const fetch = Bun.fetch;
  it('answers its own page only, and changes nothing for anyone else', async () => {
    const f = film('g.mp4'), text = drawing(f);
    let filming = 0, finish = () => {};
    const e = await startEditor({ session: await EditorSession.open(f, false), resolvePicture: async () => ({ error: 'none' }), film: () => { filming++; return new Promise((r) => { finish = () => r(null); }); } });
    try {
      const own = new URL(e.url).origin, body = JSON.stringify({ do: 'parts', changes: { 'disc#1': { dx: 1 } } });
      const ask = async (url: string, init: RequestInit = {}) => (await fetch(url, init)).status;
      expect(own.startsWith('http://127.0.0.1:')).toBe(true);
      expect(await ask(`${e.url}state`)).toBe(200);
      expect(await ask(`${own}/`)).toBe(403);
      expect(await ask(`${own}/${'a'.repeat(32)}/state`)).toBe(403);
      expect(await ask(`${e.url}state`, { headers: { host: 'site.example' } })).toBe(403);
      expect(await ask(`${e.url}change`, { method: 'POST', body })).toBe(403);
      expect(await ask(`${e.url}change`, { method: 'POST', body, headers: { origin: 'https://site.example' } })).toBe(403);
      expect(await ask(`${e.url}film`, { method: 'POST', headers: { origin: 'null' } })).toBe(403);
      expect(drawing(f)).toBe(text);
      expect(filming).toBe(0);
      // While the film is made its drawing stays as it is.
      const making = fetch(`${e.url}film`, { method: 'POST', headers: { origin: own } });
      while (!filming) await Bun.sleep(5);
      expect(((await (await fetch(`${e.url}change`, { method: 'POST', body, headers: { origin: own } })).json()) as { error?: string }).error).toContain('being made');
      finish(); await making;
      expect(((await (await fetch(`${e.url}change`, { method: 'POST', body, headers: { origin: own } })).json()) as { error?: string }).error).toBeUndefined();
      expect(drawing(f)).not.toBe(text);
    } finally { await e.close(); }
  });
  it('gives the page and the sealed frame their own rules', async () => {
    const e = await startEditor({ session: await EditorSession.open(film('h.mp4'), false), resolvePicture: async () => ({ error: 'none' }), film: async () => null });
    try {
      const page = await fetch(e.url), frame = await fetch(`${e.url}frame`);
      expect(page.headers.get('content-security-policy')).toMatch(/^default-src 'none'; script-src 'nonce-/);
      expect(page.headers.get('content-security-policy')).not.toContain('unsafe');
      expect(frame.headers.get('content-security-policy')).toMatch(/^sandbox allow-scripts; default-src 'none'/);
    } finally { await e.close(); }
  });
});
