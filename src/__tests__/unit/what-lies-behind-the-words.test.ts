/** Words are judged against what lies behind their middle: a shape by its outline and not by its box, a clipped thing only where its clip lets it through. */
import { describe, expect, it } from 'bun:test';
import { codeGenerator } from '../../types/code-generator.js';
import { checkContrast } from '../../utils/a11y.js';

type Any = Record<string, any>;
type At = { x: number; y: number };

const colour = (hex: string, alpha = 1): Any => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  return { red: r! / 255, green: g! / 255, blue: b! / 255, alpha, toCSS: () => hex };
};
const box = (x: number, y: number, width: number, height: number): Any => ({ x: x - width / 2, y: y - height / 2, width, height, center: { x, y }, contains: (p: At) => Math.abs(p.x - x) <= width / 2 && Math.abs(p.y - y) <= height / 2 });
let nth = 0;
const path = (name: string, fill: string | null, bounds: Any, contains: (p: At) => boolean, over: Any = {}): Any =>
  ({ id: ++nth, className: 'Path', name, visible: true, opacity: 1, closed: true, bounds, contains, fillColor: fill ? colour(fill) : null, ...over, data: { registryId: name, ...(over.data ?? {}) } });
const rect = (name: string, fill: string | null, x: number, y: number, w: number, h: number, over?: Any): Any => { const b = box(x, y, w, h); return path(name, fill, b, b.contains, over); };
const disc = (name: string, fill: string | null, x: number, y: number, r: number, over?: Any): Any => path(name, fill, box(x, y, 2 * r, 2 * r), (p) => Math.hypot(p.x - x, p.y - y) <= r, over);
const words = (name: string, fill: string, x: number, y: number): Any => ({ ...rect(name, fill, x, y, 80, 30), className: 'PointText', content: name, fontSize: 24, position: { x, y } });
const masked = (name: string, clip: Any, inside: Any): Any => {
  const group: Any = { id: ++nth, className: 'Group', name, visible: true, opacity: 1, clipped: true, bounds: clip.bounds, data: { registryId: name } };
  group.children = [{ ...clip, clipMask: true, fillColor: null }, inside];
  group.children.forEach((c: Any) => { c.parent = group; });
  return group;
};

/** A page with these things, back to front, and a studio whose own lint takes the box of a thing for the thing, as the real one does. */
function page(items: Any[], colourOfPage = '#ffffff'): Any {
  const leaves = (list: Any[]): Any[] => list.filter((i) => i.visible).flatMap((i) => (i.children ? leaves(i.children) : [i]));
  const app: Any = {
    playbackTime: 0, runs: 0, setPlaybackTime(t: number) { app.playbackTime = t; }, canvasEl: { style: { backgroundColor: colourOfPage } }, exportPageColor: () => colourOfPage,
    itemRegistry: { getAll: () => items.map((item) => ({ itemId: item.data.registryId, item })), get: (id: string) => { const item = items.find((i) => i.data.registryId === id); return item ? { item } : undefined; } },
    lintScene() {
      app.runs++;
      const all = leaves(items);
      const warnings = all.flatMap((t, i) => {
        if (t.className !== 'PointText') return [];
        const under = all.slice(0, i).reverse().find((b) => b.className !== 'PointText' && b.fillColor && b.bounds.contains(t.bounds.center));
        const behind = under ? under.fillColor.toCSS() : colourOfPage;
        return Math.abs(parseInt(behind.slice(1, 3), 16) - parseInt(t.fillColor.toCSS().slice(1, 3), 16)) < 60 ? [{ code: 'TEXT_LOW_CONTRAST', itemId: t.name, background: behind, message: `Text "${t.content}" has low APCA contrast` }] : [];
      });
      return { density: {}, warnings: [{ code: 'OTHER', message: 'stays' }, ...warnings] };
    },
  };
  return { app, paper: { project: { layers: [{ visible: true, opacity: 1, data: {}, children: items }] }, Color: class { alpha = 1; toCSS() { return colourOfPage; } } } };
}
const run = async (code: string, { app, paper }: Any): Promise<Any> => {
  const AsyncFunction = Object.getPrototypeOf(async function () { /* its constructor */ }).constructor;
  const at = code.search(/^\(/m);
  return await new AsyncFunction('app', 'paper', 'window', 'document', `${code.slice(0, at)}return ${code.slice(at)}`)(app, paper, { app }, {});
};
const contrast = async (p: Any, colourOfPage = { r: 255, g: 255, b: 255, a: 1 }) => {
  const m = await run(codeGenerator.generateAccessibilityCheck({ checks: ['contrast'], duration: 1 }), p);
  // The same words are looked at in every sampled second.
  return [...new Map(checkContrast(m.texts, colourOfPage).failing.map((f) => [f.id, f.against]))];
};
const lint = async (p: Any) => (await run(codeGenerator.generateLintScene({} as never), p)).warnings;
const low = (warnings: Any[]) => warnings.filter((w) => w.code === 'TEXT_LOW_CONTRAST').map((w) => [w.itemId, w.background]);

const dark = '#111827', cream = '#fef3c7';

describe('a masked sheet lies only where its mask is open', () => {
  const sheet = () => masked('sheet', disc('clip', null, 400, 300, 80), rect('inner', '#0b1020', 400, 300, 800, 600));
  it('words beside the opening stand on the page, words in it on the sheet', async () => {
    const items = () => [sheet(), words('beside', dark, 100, 500), words('inside', dark, 400, 300)];
    expect(await contrast(page(items()))).toEqual([['inside', 'item sheet']]);
    expect(low(await lint(page(items())))).toEqual([['inside', '#0b1020']]);
  });

  it('words that their own mask still hides are not judged', async () => {
    const hidden = masked('reveal', rect('clip', null, 0, 0, 10, 10), words('later', '#fefefe', 400, 300));
    expect(await contrast(page([hidden]))).toEqual([]);
  });
});

describe('a round shape does not reach into the corners of its box', () => {
  const items = () => [disc('disc', dark, 400, 300, 280), words('beside', dark, 170, 60), words('on it', dark, 400, 300)];
  it('dark words in the corner are read on the cream page, the same words on the disc are not', async () => {
    expect(await contrast(page(items(), cream), { r: 254, g: 243, b: 199, a: 1 })).toEqual([['on it', 'item disc']]);
    const p = page(items(), cream), warnings = await lint(p);
    expect(low(warnings)).toEqual([['on it', dark]]);
    // Everything else the studio said is still there, and what was hidden to ask again is back.
    expect(warnings[0]).toEqual({ code: 'OTHER', message: 'stays' });
    expect(p.app.itemRegistry.getAll().every((e: Any) => e.item.visible)).toBe(true);
  });

  it('words that cannot be read there are found, though the box of a pale disc says they can', async () => {
    const p = page([disc('moon', '#ffffff', 400, 300, 280), words('lost', dark, 170, 60)], '#0b1020');
    expect(low(await lint(p))).toEqual([['lost', '#0b1020']]);
  });

  it('a page without such shapes is looked at once', async () => {
    const p = page([rect('card', '#ffffff', 400, 300, 300, 200), words('plain', dark, 400, 300)], '#0b1020');
    expect(low(await lint(p))).toEqual([]);
    expect(p.app.runs).toBe(1);
  });
});

describe('words on a picture are not judged against the page behind it', () => {
  const photo = () => ({ ...rect('photo', null, 400, 300, 800, 600), className: 'Raster' });
  it('on a photo and on a 3D world nothing is said, by either check', async () => {
    const onPhoto = () => page([photo(), words('title', '#ffffff', 400, 300)]);
    const onWorld = () => { const p = page([words('title', '#ffffff', 400, 300)]); p.app._world3d = {}; return p; };
    for (const p of [onPhoto, onWorld]) {
      expect(low(await lint(p()))).toEqual([]);
      expect(await contrast(p())).toEqual([]);
    }
  });

  it('on a card over the photo, and beside the photo, they are', async () => {
    const card = [photo(), rect('card', '#ffffff', 400, 300, 200, 100), words('title', '#ffffff', 400, 300)];
    expect(low(await lint(page(card)))).toEqual([['title', '#ffffff']]);
    const small = { ...rect('photo', null, 700, 500, 100, 100), className: 'Raster' };
    expect(low(await lint(page([small, words('title', '#ffffff', 400, 300)])))).toEqual([['title', '#ffffff']]);
  });
});

describe('a colour for branded words is picked for what lies behind them', () => {
  it('the page beside a dark disc, the disc on it', async () => {
    const at = codeGenerator.generateCreateItem({ itemType: 'text', position: { x: 100, y: 100 }, properties: { content: 'Buy' } } as never);
    const pick = /const __c = __bk\.colors[\s\S]*?__own;/.exec(at)![0];
    class Color { alpha = 1; red: number; green: number; blue: number; constructor(public css: string) { const c = colour(css); this.red = c.red; this.green = c.green; this.blue = c.blue; } }
    const ink = async (word: Any) => {
      const p = page([disc('disc', dark, 400, 300, 280), word], cream);
      return run(`(function() { const __bm = {}, item = app.word, __bk = { colors: { primary: '${dark}', background: '${cream}' } }; ${pick} return __bm.color; })()`, { app: { ...p.app, word }, paper: { ...p.paper, Color } });
    };
    expect(await ink(words('beside', dark, 170, 60))).toBe(dark);
    expect(await ink(words('on it', dark, 400, 300))).toBe(cream);
  });
});

describe('the layers of a styled title', () => {
  const styled = (...fills: string[]): Any => {
    const group: Any = { id: ++nth, className: 'Group', name: 'title', visible: true, opacity: 1, bounds: box(200, 200, 80, 30), data: { registryId: 'title', textStyle: { key: 'arcade' } } };
    group.children = fills.map((f) => ({ ...words('NIGHT', f, 200, 200), id: ++nth, parent: group }));
    return group;
  };
  it('a dark shadow under bright letters is not an unreadable word', async () => {
    expect(low(await lint(page([styled('#101010', '#ffcc00')], dark)))).toEqual([]);
  });
  it('a title of which nothing stands out is', async () => {
    expect(low(await lint(page([styled('#101010', '#181818')], dark))).length).toBeGreaterThan(0);
  });
});
