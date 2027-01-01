/**
 * The checks of how a film looks (src/draw/looks.ts, visualFaults), on pictures of real drawings: single frames of drawn
 * films, shrunk as the worker shrinks them, with the words that stood on them. The code under test is the worker's own.
 */
import { describe, it, expect } from 'bun:test';
import { readFileSync } from 'node:fs';
import { inflateRawSync } from 'node:zlib';
import { LOOK_CELLS, LOOKS_SOURCE } from '../../draw/looks.js';
import { readWords, STILL_SHARE, stillStretches, visualFaults, wordFaults, type Look, type ReadWordsResult } from '../../draw/words.js';

interface Word { s: string; size: number; box: number[] }
interface Shot { name: string; width: number; height: number; now: string; before?: string; words: Word[]; crop?: { of: string; w: number; h: number; rim: number; px: string } }
const shots = JSON.parse(readFileSync(new URL('../fixtures/drawn-looks.json', import.meta.url), 'utf8')) as Shot[];
const shot = (name: string) => shots.find((s) => s.name === name)!;
const rgba = (packed: string) => { const b = inflateRawSync(Buffer.from(packed, 'base64')), out = new Uint8ClampedArray((b.length / 3) * 4).fill(255); for (let i = 0; i < b.length / 3; i++) out.set(b.subarray(i * 3, i * 3 + 3), i * 4); return out; };
const { shapesIn, readingsIn, changedIn, contrastIn } = new Function('RealMath', `${LOOKS_SOURCE}\nreturn { shapesIn, readingsIn, changedIn, contrastIn };`)(Math) as {
  shapesIn: (d: Uint8ClampedArray, w: number, h: number, boxes: number[][]) => Pick<Look, 'subject' | 'spread' | 'shapes' | 'cut'>;
  readingsIn: (w: Word[]) => number; changedIn: (a: Uint8ClampedArray, b: Uint8ClampedArray) => number; contrastIn: (d: Uint8ClampedArray, w: number, h: number, rim: number) => number;
};

/** What the worker notes of this picture. */
function look(s: Shot, t = 0): Look {
  const f = LOOK_CELLS / Math.max(s.width, s.height), boxes = s.words.map((w) => w.box.map((v, i) => (v + (i < 2 ? -0.6 : 0.6) * w.size) / (i % 2 ? s.height : s.width)));
  const area = s.words.reduce((n, w) => n + (w.box[2]! - w.box[0]!) * (w.box[3]! - w.box[1]!), 0) / (s.width * s.height);
  return { t, changed: 0.05, ...shapesIn(rgba(s.now), Math.round(s.width * f), Math.round(s.height * f), boxes), texts: s.words.length, readings: readingsIn(s.words), textArea: area };
}
const none: ReadWordsResult = { words: [], found: [], holds: [], diffs: [], visual: [] };
/** The faults of a ten-second film that looks like this all through. */
const faultsOf = (s: Shot) => visualFaults({ ...none, visual: Array.from({ length: 50 }, (_, i) => look(s, i * 0.2)) }, { width: s.width, height: s.height, duration: 10, fps: 30, still: false }).map((f) => f.kind);

describe('what a film looks like, from pictures of real drawings', () => {
  it('names the edge that cuts the subject', () => {
    expect(look(shot('lamp-cut-below')).cut).toEqual(['bottom']);
    expect(look(shot('cat-cut-below')).cut).toEqual(['bottom']);
    expect(look(shot('face-cut-right')).cut).toEqual(['right']);
    expect(look(shot('bicycle-cut-right')).cut).toEqual(['right']);
    expect(look(shot('phone-cut-left')).cut).toEqual(['left']);
  });

  it('takes ground, hills, sky, a rug and a tablecloth for what they are', () => {
    for (const name of ['cat-on-grass', 'moving-hills', 'example-bee', 'example-robot', 'example-pizza', 'example-drummer', 'phone', 'mug-and-title']) expect(faultsOf(shot(name)), name).toEqual([]);
  });

  it('does not call a chart crowded: its scale, its names and its values are one thing to read each', () => {
    for (const name of ['twelve-months-chart', 'rain-by-day-chart', 'example-books-chart', 'example-budget-chart', 'example-kpi', 'example-rain-chart', 'example-visitors-chart']) {
      expect(look(shot(name)).readings, name).toBeLessThanOrEqual(7);
      expect(faultsOf(shot(name)), name).toEqual([]);
    }
  });

  it('calls a frame crowded for its words or for its shapes', () => {
    for (const name of ['fourteen-topics', 'labelled-flower', 'moons-and-dashes']) expect(faultsOf(shot(name)), name).toEqual(['cluttered']);
  });

  it('counts the letters of one word as one', () => {
    const letters = [...'LEEWARD'].map((s, i) => ({ s, size: 90, box: [100 + i * 70, 200 + (i % 2) * 12, 160 + i * 70, 265 + (i % 2) * 12] }));
    expect(readingsIn(letters)).toBe(1);
  });

  it('finds a tiny subject, and none on a title card', () => {
    for (const name of ['tiny-plant', 'tiny-bicycle']) expect(faultsOf(shot(name)), name).toEqual(['subject_small']);
    for (const name of ['title-card', 'one-step']) expect(faultsOf(shot(name)), name).toEqual([]);
  });

  it('measures faint words, and clear ones, by the pixels round them', () => {
    const contrast = (name: string) => { const c = shot(name).crop!; return contrastIn(rgba(c.px), c.w, c.h, c.rim); };
    for (const name of ['faint-on-dark', 'faint-on-cream']) expect(contrast(name), name).toBeLessThan(3);
    for (const name of ['title-card', 'phone', 'mug-and-title']) expect(contrast(name), name).toBeGreaterThan(4.2);
  });

  it('tells a film that stands still under its grain from one that moves a little', () => {
    const changed = (name: string) => changedIn(rgba(shot(name).now), rgba(shot(name).before!));
    expect(changed('title-under-grain')).toBeLessThan(STILL_SHARE);
    for (const name of ['moving-hills', 'phone']) expect(changed(name), name).toBeGreaterThan(STILL_SHARE);
  });
});

describe('the faults over the length of a film', () => {
  const made = { width: 1280, height: 720, duration: 12, fps: 30, still: false };
  const film = (changed: (t: number) => number, seconds = 12) => Array.from({ length: seconds * 5 }, (_, i) => ({ ...look(shot('phone'), i / 5), changed: i ? changed(i / 5) : null }));
  const kinds = (visual: Look[], duration = 12) => visualFaults({ ...none, visual, holds: stillStretches(visual) }, { ...made, duration }).map((f) => f.kind);

  it('an ending in which nothing moves for a third of the film, also after a calm start', () => {
    expect(kinds(film((t) => (t < 5 ? 0.01 : 0)))).toEqual(['quiet_final_third']);
    expect(kinds(film(() => 0.008))).toEqual([]);
    // A finished chart that stands two seconds to be read is not an ending that died.
    expect(kinds(film((t) => (t < 10 ? 0.05 : 0)))).toEqual([]);
  });

  it('a subject on its way in is not cut off', () => {
    const cut = look(shot('phone-cut-left')).cut;
    expect(kinds(film(() => 0.05).map((v) => (v.t < 4 ? { ...v, cut } : v)))).toEqual([]);
    expect(kinds(film(() => 0.05).map((v) => ({ ...v, cut })))).toEqual(['subject_clipped']);
  });

  it('faint words are named once, by the check that knows why, and not while they fade in', () => {
    const faint = { kind: 'faint', a: 'Rainproof', from: 0.7, to: 8, times: 70, much: 1.6, sure: true, size: 84, minCR: 3, clear: 0 };
    const said = readWords(JSON.stringify({ found: [faint] }));
    expect(visualFaults(said, made).map((f) => f.kind)).toEqual(['faint_text']);
    expect(wordFaults(said, made)).toEqual([]);
    expect(visualFaults(readWords(JSON.stringify({ found: [{ ...faint, times: 6, clear: 60 }] })), made)).toEqual([]);
  });

  it('reads its notes as data', () => {
    const odd = readWords(JSON.stringify({ visual: [{ t: 1, changed: 'x', subject: 9, cut: ['bottom', 'up', 4], shapes: null }, { t: 'no' }, 7] }));
    expect(odd.visual).toHaveLength(1);
    expect(odd.visual[0]).toMatchObject({ t: 1, changed: null, subject: 1, cut: ['bottom'], shapes: 0 });
  });
});
