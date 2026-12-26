/** Whether the words fit the page and the box they stand on: a card whose last line stuck out of its pill was exported as a clean success. */
import { describe, expect, it } from 'bun:test';
import { codeGenerator } from '../../types/code-generator.js';
import { LAYOUT_CHECK_JS, layoutFaults, layoutLines, type LayoutReport } from '../../tools/layout-check.js';

type Any = Record<string, any>;

let nth = 0;
/** A thing with its middle at (x, y). `at` moves, scales or fades it at a second. */
const thing = (className: string, name: string, x: number, y: number, w: number, h: number, over: Any = {}): Any => {
  const it: Any = { id: ++nth, className, visible: true, opacity: 1, fillColor: { alpha: 1 }, home: { x, y }, dx: 0, dy: 0, ...over, data: { registryId: name, name, ...(over.data ?? {}) } };
  Object.defineProperty(it, 'bounds', { get: () => ({ x: x - w / 2 + it.dx, y: y - h / 2 + it.dy, width: w, height: h }) });
  return it;
};
const rect = (name: string, x: number, y: number, w: number, h: number, over: Any = {}) => thing('Path', name, x, y, w, h, { area: w * h * 0.97, ...over });
const disc = (name: string, x: number, y: number, r: number) => thing('Path', name, x, y, 2 * r, 2 * r, { area: Math.PI * r * r });
const text = (name: string, content: string, x: number, y: number, w: number, fontSize: number, over: Any = {}) => thing('PointText', name, x, y, w, fontSize * 1.2 * content.split('\n').length, { content, fontSize, ...over });
const group = (name: string, children: Any[], over: Any = {}): Any => {
  const g: Any = { id: ++nth, className: 'Group', visible: true, opacity: 1, children, data: { registryId: name, name }, ...over };
  children.forEach((c) => { c.parent = g; });
  return g;
};

const page = (items: Any[], over: Any = {}): Any => {
  const app: Any = {
    playbackTime: 0, canvasSize: { width: 1080, height: 1080 }, seeks: [] as number[],
    setPlaybackTime(t: number) { app.playbackTime = t; },
    sceneAt(t: number) { app.seeks.push(t); app.playbackTime = t; items.forEach((it) => it.at?.(t, it)); },
    itemRegistry: { getAll: () => items.map((item) => ({ itemId: item.data.registryId, item })) },
    ...over,
  };
  return { app, paper: { project: { layers: [{ visible: true, opacity: 1, data: {}, children: items }] } } };
};
const check = ({ app, paper }: Any, o: Any = {}): LayoutReport => {
  const back = { times: 0 };
  app.back = back;
  return new Function('app', 'paper', 'o', `return ${LAYOUT_CHECK_JS}(o)`)(app, paper, { from: 0, to: 8, still: false, holdBack: () => () => { back.times++; }, ...o });
};
const codes = (r: LayoutReport) => r.violations.map((v) => [v.code, v.severity, v.itemId]);

/** The card: a sky, a hero title, and a pill that comes in at the end. */
const comesIn = (t: number, it: Any) => { it.opacity = t < 6 ? 0 : 1; };
const card = (pillWidth: number, words: number, type: number, bottomRoom: number) => {
  const y = 1080 - bottomRoom - 36;
  return [
    rect('sky', 540, 540, 1080, 1080),
    text('hero', 'Merry Christmas,\nRobin!', 540, 420, 860, 110),
    rect('pill', 540, y, pillWidth, 72, { at: comesIn, opacity: 0 }),
    text('call', "Call me when you're free — no rush at all", 540, y, words, type, { at: comesIn, opacity: 0 }),
  ];
};

describe('the card that went out with its last line sticking out of the pill', () => {
  it('names the pill, the words, the pixels on both sides and the moment, though the pill is not there at first', () => {
    const p = page(card(504, 750, 34, 36)), r = check(p);
    expect(codes(r)).toEqual([['TEXT_PAST_BOX', 'warning', 'call'], ['CLOSE_TO_EDGE', 'info', 'call']]);
    expect(r.violations[0]).toMatchObject({ boxId: 'pill', px: { left: 123, right: 123 } });
    expect(r.violations[0]!.time).toBeGreaterThanOrEqual(6);
    expect(r.violations[0]!.message).toContain('sticks out of its box "pill" by 123 px on the left and 123 px on the right');
    expect(r.violations[1]!.px).toEqual({ bottom: 36 });
    expect(layoutFaults(r)).toHaveLength(1);
    expect(p.app.back.times).toBe(1);
  });

  it('is clean once the pill is wide enough and 48 px stay free, and says so', () => {
    const r = check(page(card(840, 705, 32, 48)));
    expect(r.violations).toEqual([]);
    expect(r).toMatchObject({ checked: true, texts: 2, frame: '1080x1080' });
    expect(layoutLines(r)).toBe('LAYOUT: 0 violations (2 texts at 10 moments).\n');
  });
});

describe('the edge of the page', () => {
  it('words cut by it are found whatever they are anchored to', () => {
    const r = check(page([text('late', 'A long line that runs on', 900, 300, 500, 40)]));
    expect(r.violations[0]).toMatchObject({ code: 'TEXT_PAST_PAGE', severity: 'warning', itemId: 'late', px: { right: 70 } });
  });
  it('words on their way in are not cut, and those that wait beside the page are not either', () => {
    const slides = text('in', 'Hello there', 540, 300, 300, 40, { at: (t: number, it: Any) => { it.dx = t < 2 ? -700 + t * 350 : 0; } });
    const waits = text('beside', 'Later', 1400, 300, 200, 40);
    expect(check(page([slides, waits])).violations).toEqual([]);
  });
  it('shapes that run past it are counted and are no fault', () => {
    const r = check(page([disc('hill', 540, 1100, 400), text('title', 'Snow', 540, 300, 300, 80)]));
    expect(r.violations).toEqual([]);
    expect(r.pastEdge).toEqual({ count: 1, items: [{ itemId: 'hill', px: { bottom: 420 } }] });
  });
  it('a thing inside a moved group is where the group puts it', () => {
    const inner = text('inner', 'Moved with its group', 300, 100, 400, 40);
    const g = group('row', [inner], { getGlobalMatrix: () => ({ a: 1, b: 0, c: 0, d: 1, tx: 700, ty: 200 }) });
    expect(check(page([g])).violations[0]).toMatchObject({ code: 'TEXT_PAST_PAGE', px: { right: 120 } });
  });
});

describe('what may be meant is not called a mistake', () => {
  it('words on a disc, over a line, or across a corner of a block are left alone', () => {
    expect(check(page([disc('sun', 540, 300, 100), text('on the sun', 'A wide title', 540, 300, 600, 80)])).violations).toEqual([]);
    expect(check(page([rect('line', 540, 300, 200, 6), text('struck', 'A wide title', 540, 300, 600, 80)])).violations).toEqual([]);
    expect(check(page([rect('swatch', 540, 300, 100, 100), text('across', 'A wide title', 540, 300, 600, 80)])).violations).toEqual([]);
  });
  it('a title across a large colour block is a note and does not stop strict', () => {
    const r = check(page([rect('block', 540, 500, 500, 700), text('poster', 'BIG SALE', 540, 500, 760, 160)]));
    expect(codes(r)).toEqual([['TEXT_PAST_BOX', 'info', 'poster']]);
    expect(layoutFaults(r)).toEqual([]);
  });
  it('what a mask lets through is not judged by its box', () => {
    expect(check(page([group('reveal', [rect('clip', 540, 300, 100, 60, { clipMask: true }), text('masked', 'Wide words', 540, 300, 1400, 40)], { clipped: true })])).violations).toEqual([]);
  });
});

it('type too small for a phone is named with the size that can be read', () => {
  const r = check(page([text('legal', 'Terms apply', 540, 500, 90, 16)]));
  expect(r.violations[0]).toMatchObject({ code: 'SMALL_TEXT', severity: 'info', itemId: 'legal' });
  expect(r.violations[0]!.message).toContain('From 24 px');
  expect(r.smallestText).toEqual({ itemId: 'legal', px: 16 });
});

it('a picture is judged at its own second, and an older studio at the page as it stands', () => {
  const p = page(card(504, 750, 34, 36));
  expect(check(p, { from: 7, still: true }).violations[0]!.code).toBe('TEXT_PAST_BOX');
  expect(p.app.seeks).toEqual([7]);
  const old = page(card(504, 750, 34, 36).map((i) => ({ ...i, bounds: i.bounds, opacity: 1 })), { sceneAt: undefined });
  expect(check(old).violations[0]!.code).toBe('TEXT_PAST_BOX');
});

it('a check that could not run says so and is not a clean page', () => {
  const r = check(page([text('a', 'b', 1, 1, 1, 40)], { sceneAt() { throw new Error('no clock'); } }));
  expect(r).toMatchObject({ checked: false, violations: [] });
  expect(layoutLines(r)).toContain('not checked (the layout could not be read: no clock)');
});

describe('the export', () => {
  class Reader { result = 'data:video/mp4;base64,eA=='; onload: (() => void) | null = null; onloadend: (() => void) | null = null; readAsDataURL() { queueMicrotask(() => { this.onload?.(); this.onloadend?.(); }); } }
  const run = async (input: Any, items: Any[]) => {
    const p = page(items), made: string[] = [];
    Object.assign(p.app, {
      canvasEl: { style: {} }, historyManager: { saveState() { /* none */ } }, estimateExportSize: () => ({}),
      exportEngine: { videoExporter: { export: async () => { made.push('film'); return new Blob(['x'], { type: 'video/mp4' }); } } },
    });
    const code = codeGenerator.generateAgentExport({ platform: 'auto', quality: 'standard', framing: 'canvas', ...input } as never), at = code.search(/^\(/m);
    const AsyncFunction = Object.getPrototypeOf(async function () { /* its constructor */ }).constructor;
    const result = await new AsyncFunction('app', 'paper', 'window', 'document', 'FileReader', `${code.slice(0, at)}return ${code.slice(at)}`)(p.app, p.paper, { app: p.app }, {}, Reader);
    return { result, made };
  };
  it('strict films nothing that does not fit, and names it', async () => {
    const { result, made } = await run({ format: 'mp4', duration: 8, strict: true }, card(504, 750, 34, 36));
    expect(result).toMatchObject({ success: false, code: 'layout_violations' });
    expect(result.error).toContain('"pill" by 123 px on the left');
    expect(made).toEqual([]);
  });
  it('without strict the film is made and carries the finding; a clean one carries an empty list', async () => {
    const bad = await run({ format: 'mp4', duration: 8 }, card(504, 750, 34, 36));
    expect(bad.result.success).toBe(true);
    expect(bad.result.layout.violations[0].code).toBe('TEXT_PAST_BOX');
    const good = await run({ format: 'mp4', duration: 8, strict: true }, card(840, 705, 32, 48));
    expect(good.made).toEqual(['film']);
    expect(good.result.layout.violations).toEqual([]);
  });
  it('strict with a crop is refused, for a crop is not the page', async () => {
    expect((await run({ format: 'png', region: { x: 0, y: 0, width: 100, height: 100 }, strict: true }, card(840, 705, 32, 48))).result.code).toBe('layout_not_checked');
  });
});
