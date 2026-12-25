import { describe, expect, it } from 'bun:test';
import { PinePaperCodeGenerator, PLOTS_INTO_REGIONS_JS, partnerProblem } from '../../types/code-generator.js';
import { RELATION_PARTNERS } from '../../tools/engine-lists.js';

const gen = new PinePaperCodeGenerator();
const batch = (op: Record<string, unknown>) => gen.generateAgentBatchExecute({ operations: [op] } as never);

describe('a relation between two items is not bound to one', () => {
  it('is refused by name in a single call and in a batch, with the partner that is missing', () => {
    for (const relationType of ['orbits', 'attached_to', 'mirrors', 'follows', 'points_at', 'parallax']) {
      const one = gen.generateAddRelation({ sourceId: 'b', relationType, params: {} } as never);
      expect(one).toContain('targetId is missing');
      expect(one).not.toContain('app.addRelation');
      expect(batch({ type: 'relation', sourceId: 'b', relationType })).toContain('targetId is missing');
    }
  });
  it('leaves the motions without a partner, and those that do their work without one', () => {
    for (const r of ['time_expression', 'wiggle', 'expresses', 'animates', 'camera_follows', 'ribbon_trail', 'on_complete', 'at_beat', 'on_event_play_sound', 'phase_wave', 'moves_along_path']) {
      expect(partnerProblem(r, null)).toBeNull();
    }
  });
  it('takes the item itself where that is what is meant', () => {
    for (const relationType of ['circumscribes', 'on_enter_set_property', 'on_exit_set_color']) {
      expect(gen.generateAddRelation({ sourceId: 'b', relationType, params: {} } as never)).not.toContain('targetId is missing');
      expect(batch({ type: 'relation', sourceId: 'b', relationType })).not.toContain('targetId is missing');
    }
  });
  it('takes a partner, the cursor, and a change to a relation that is bound', () => {
    expect(partnerProblem('orbits', 'a')).toBeNull();
    expect(gen.generateAddRelation({ sourceId: 'b', targetId: 'cursor', relationType: 'repels', params: {} } as never)).toContain('app.addRelation');
    expect(batch({ type: 'relation', sourceId: 'b', relationType: 'orbits', update: true, relationOptions: { radius: 5 } })).not.toContain('targetId is missing');
  });
  it('looks at the relation an event will add as well', () => {
    const code = gen.generateAddRelation({ sourceId: 'e', targetId: 'b', relationType: 'on_event_add_relation', params: { type: 'orbits' } } as never);
    expect(code).toContain('params.target is missing');
  });
  it('has a sentence with a partner in it for each', () => {
    for (const t of Object.values(RELATION_PARTNERS)) expect(t).toContain('{target}');
  });
});

describe('a plot goes to the region it was given', () => {
  const run = async (name: string, role: string, late: boolean) => {
    const moves: unknown[] = [];
    const words = { children: [] as unknown[] };
    class Reg {
      execute() {
        const draw = () => { words.children.push({ className: 'Group', applyMatrix: false, data: { generatorRole: role }, matrix: { isIdentity: () => true }, translate: (p: unknown) => moves.push(p), scale: (f: number) => moves.push(f) }); };
        if (!late) { draw(); return { success: true }; }
        return { success: true, pending: Promise.resolve().then(draw) };
      }
    }
    const app = { generatorRegistry: new Reg(), textItemGroup: words, canvasSize: { width: 1000, height: 500 } };
    class Point { constructor(public x: number, public y: number) {} subtract(o: Point) { return new Point(this.x - o.x, this.y - o.y); } }
    new Function('app', 'paper', 'window', `${PLOTS_INTO_REGIONS_JS} ${PLOTS_INTO_REGIONS_JS}`)(app, { Point }, {});
    const r = (app.generatorRegistry as unknown as { execute: (...a: unknown[]) => { pending?: Promise<unknown> } }).execute(name, {}, { region: { x: 500, y: 100, width: 200, height: 200 } });
    await r.pending;
    return moves.map((m) => (typeof m === 'number' ? m : { ...(m as object) }));
  };
  it('from the corner of the page, at once or after its wait, and once', async () => {
    expect(await run('drawFunctionPlot', 'functionPlot', false)).toEqual([{ x: 500, y: 100 }]);
    expect(await run('drawParametricCurve', 'parametricCurve', true)).toEqual([{ x: 500, y: 100 }]);
  });
  it('from the middle of the page, made smaller when it was as large as the page', async () => {
    expect(await run('draw3DSurface', '3dSurface', true)).toEqual([0.2, { x: 100, y: -50 }]);
  });
  it('and leaves every other generator alone', async () => {
    expect(await run('drawMetricCard', 'metricCard', false)).toEqual([]);
  });
});

describe('a styled scene', () => {
  const run = async (spec: Record<string, unknown>, page = { width: 1000, height: 500 }) => {
    let got: Record<string, unknown> = {};
    const lives: unknown[] = [], drawn: number[] = [];
    const scenes = new Map<string, { raster: unknown; plate: { drawAt: (t: number) => unknown } }>();
    const app = {
      getCanvasSize: () => page, _styledScenes: scenes,
      setLifetime: (_r: unknown, a: number, b: number | null) => { lives.push([a, b]); },
      styledScene: async (sp: Record<string, unknown>, o: { duration?: number; id?: string }) => {
        got = sp;
        scenes.set(o.id ?? 's', { raster: { parent: {}, data: { styledScene: { duration: o.duration ?? 8 } } }, plate: { drawAt: (t) => drawn.push(t) } });
        return { ok: true, id: 'item_1', duration: o.duration ?? 8 };
      },
    };
    const call = (duration: number, id: string) => new Function('app', `return ${gen.generateStyledScene({ style: 'ink', duration, id, spec } as never).replace(/^\/\/.*\n/, '').trim()}`)(app) as Promise<{ notes: string[] }>;
    const r = await call(4, 'a');
    scenes.get('a')!.plate.drawAt(6);
    return { got, r, lives, drawn, call };
  };
  it('stays on the page after its end, on its last frame; the shorter of two still ends', async () => {
    const { lives, drawn, call } = await run({});
    expect(lives).toEqual([[0, null]]);
    expect(drawn).toEqual([3.999]);
    await call(9, 'b');
    expect(lives.slice(1)).toEqual([[0, 4], [0, null]]);
  });
  it('takes a power station given in pixels as shares of the page, and says so', async () => {
    const { got, r } = await run({ structure: { x: 500, y: 300, w: 300, h: 100 }, pylons: [100, 900] });
    expect(got.structure).toEqual({ x: 0.5, w: 0.3, h: 0.2 });
    expect(got.pylons).toEqual([0.1, 0.9]);
    expect(r.notes.join(' ')).toContain('shares of the page');
  });
  it('leaves shares as they are and says nothing', async () => {
    const { got, r } = await run({ structure: { x: 0.5, w: 0.3, h: 0.2 } });
    expect(got.structure).toEqual({ x: 0.5, w: 0.3, h: 0.2 });
    expect(r.notes.join(' ')).not.toContain('shares');
  });
});

describe('a camera is pointed at a box of add_object by its id', () => {
  const run = (camera: Record<string, unknown>) => {
    let got: unknown = null;
    const app = { _world3d: { objects: [{ id: 'obj_1', x: 4, y: 1.5, z: -3 }] }, listWorldActors: () => [], getWorldNodePosition: () => null, setWorldCamera: (c: unknown) => { got = c; return { ok: true }; }, historyManager: { saveState: () => {} } };
    const code = gen.generateWorld3D({ action: 'set_camera', camera } as never).replace(/^\/\/.*\n/, '');
    const r = new Function('app', `return ${code}`)(app) as { success: boolean };
    return Promise.resolve(r).then((v) => ({ v, got }));
  };
  it('at the place and height it stands at', async () => {
    const { got } = await run({ mode: 'orbit', target: 'obj_1', radius: 10 });
    expect(got).toMatchObject({ target: [4, 1.5, -3] });
  });
  it('and refuses one that is not there', async () => {
    const { v, got } = await run({ mode: 'orbit', target: 'obj_9' });
    expect(v.success).toBe(false);
    expect(got).toBeNull();
  });
});

/** As much of Paper as the steps below use: a point, a matrix, and a square that carries its place in its points. */
class P {
  constructor(public x: number, public y: number) {}
  add(o: P) { return new P(this.x + o.x, this.y + o.y); }
  subtract(o: P) { return new P(this.x - o.x, this.y - o.y); }
  multiply(k: number) { return new P(this.x * k, this.y * k); }
  divide(k: number) { return new P(this.x / k, this.y / k); }
}
class M {
  constructor(public a = 1, public b = 0, public c = 0, public d = 1, public tx = 0, public ty = 0) {}
  clone() { return new M(this.a, this.b, this.c, this.d, this.tx, this.ty); }
  isIdentity() { return this.a === 1 && this.b === 0 && this.c === 0 && this.d === 1 && this.tx === 0 && this.ty === 0; }
  at(p: P) { return new P(this.a * p.x + this.c * p.y + this.tx, this.b * p.x + this.d * p.y + this.ty); }
  append(o: M) { const t = this.at(new P(o.tx, o.ty)); return new M(this.a * o.a + this.c * o.b, this.b * o.a + this.d * o.b, this.a * o.c + this.c * o.d, this.b * o.c + this.d * o.d, t.x, t.y); }
  translate(p: P) { return this.append(new M(1, 0, 0, 1, p.x, p.y)); }
  invert() { const k = this.a * this.d - this.b * this.c, i = new M(this.d / k, -this.b / k, -this.c / k, this.a / k); const t = i.at(new P(this.tx, this.ty)); i.tx = -t.x; i.ty = -t.y; return i; }
}
const square = (x: number, y: number, w: number, m = new M()) => {
  const pts = [[x, y], [x + w, y], [x + w, y + w], [x, y + w]].map(([a, b]) => m.at(new P(a, b)));
  const it = { className: 'Path', data: { componentKey: 'k' } as Record<string, unknown>, segments: pts.map((point) => ({ point })), localToGlobal: (p: P) => p, opacity: 1, applyMatrix: true,
    transform(by: M) { it.segments.forEach((s) => { s.point = by.at(s.point); }); } };
  return it;
};
const corners = (it: ReturnType<typeof square>) => it.segments.map((s) => [Math.round(s.point.x), Math.round(s.point.y)]);

describe('what is not changed stays as it was', () => {
  it('a copy of a component keeps its size and turn when it is built anew', async () => {
    const copy = (part: ReturnType<typeof square>) => ({ className: 'Group', name: 'three', matrix: new M(), applyMatrix: true, pivot: null, data: { componentId: 'c' }, children: [part], localToGlobal: (p: P) => p, transform(by: M) { part.transform(by); } });
    // Turned a quarter and twice the size, about the corner the studio measures by.
    const was = square(0, 0, 10, new M(0, 2, -2, 0, 100, 50)), before = corners(was), entry = { itemId: 'i', item: copy(was) };
    const app = {
      itemRegistry: { getAll: () => [entry], get: () => entry }, historyManager: { saveState: () => {} }, listComponents: () => [{ id: 'c', name: 'C' }],
      syncComponent: () => { entry.item = copy(square(100, 50, 10)); return { ok: true }; },
    };
    const code = gen.generateComponent({ action: 'sync', componentId: 'c' } as never).replace(/^\/\/.*\n/, '');
    const r = await new Function('app', 'paper', `return ${code}`)(app, { Point: P, Matrix: M });
    expect(r.success).toBe(true);
    expect(r.warning).toBeUndefined();
    expect(corners(entry.item.children[0])).toEqual(before);
  });
  it('the parts of a group stay where they are seen when it is taken apart', async () => {
    const part = square(0, 0, 10), seen: unknown[] = [];
    const group = { data: { isUserGroup: true }, matrix: new M(2, 0, 0, 2, 30, 40), opacity: 0.5, applyMatrix: false, children: [part] };
    const app = { getItemById: () => group, textItemGroup: {}, groupManager: { ungroupAll: () => { seen.push(group.matrix.isIdentity()); } } };
    const code = gen.generateGroup({ action: 'ungroup', groupId: 'g' } as never).replace(/^\/\/.*\n/, '');
    const r = await new Function('app', 'paper', `return ${code}`)(app, { Point: P, Matrix: M });
    expect(r.success).toBe(true);
    expect(corners(part)).toEqual([[30, 40], [50, 40], [50, 60], [30, 60]]);
    expect(part.opacity).toBe(0.5);
    expect(seen).toEqual([true]);
  });
  it('a group takes its name by either word', () => {
    expect(gen.generateGroup({ action: 'group', itemIds: ['a'], name: 'pair' } as never)).toContain('createGroup("pair")');
  });
});
