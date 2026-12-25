import { describe, expect, it } from 'bun:test';
import { BENT_IN_GROUPS_JS, GROUPS_FIRST_JS, HOLD_GROUP_JS } from '../../tools/at-rest.js';
import { MERMAID_PLAN_JS, UNDER_THE_LID_JS } from '../../tools/mermaid-plan.js';
import { PinePaperCodeGenerator } from '../../types/code-generator.js';
import { PINEPAPER_TOOLS } from '../../tools/definitions.js';

const pt = (x: number, y: number) => ({ x, y, clone: () => pt(x, y) });

describe('the parts of a group that moves', () => {
  it('a group keeps the point it is moved by, taken once and at the start of the scene', () => {
    const child: Record<string, unknown> = {};
    const g = { className: 'Group', data: { isUserGroup: true }, position: pt(300, 200), pivot: null as unknown };
    child.parent = g;
    const at: number[] = [];
    const app = { keyframeItems: new Set([child]), playbackTime: 1.5, sceneAt: (t: number) => { at.push(t); g.position = t ? pt(300, 200) : pt(100, 200); } };
    const hold = new Function('app', `return ${HOLD_GROUP_JS}`)(app);
    hold(g);
    expect(g.pivot).toMatchObject({ x: 100, y: 200 });
    expect(at).toEqual([0, 1.5]);
    g.position = pt(9, 9);
    hold(g);
    expect(g.pivot).toMatchObject({ x: 100, y: 200 });
  });
  it('a layer of the studio and a masked item are no such group', () => {
    const hold = new Function('app', `return ${HOLD_GROUP_JS}`)({});
    const layer = { className: 'Group', data: {}, position: pt(1, 1), pivot: null }, masked = { ...layer, clipped: true, data: { id: 'a' } };
    hold(layer); hold(masked);
    expect([layer.pivot, masked.pivot]).toEqual([null, null]);
  });
  it('one that is bent as a whole goes by its own points', () => {
    const g = { className: 'Group', data: { id: 'g' }, position: pt(1, 1), pivot: null };
    new Function('app', `return ${HOLD_GROUP_JS}`)({ _initialized: new Set(['deformPresets']), deformPresets: { _active: new Map([['g', { item: g }]]) } })(g);
    expect(g.pivot).toBeNull();
  });
  it('is put back before the parts inside it', () => {
    const group = { n: 'group', parent: {} }, part = { n: 'part', parent: group }, set = new Set<unknown>([part, group]);
    new Function('app', GROUPS_FIRST_JS)({ keyframeItems: set });
    expect([...set]).toEqual([group, part]);
  });
  it('a bent part goes along with its group, by as much as it was moved', () => {
    const group = { className: 'Group', data: { id: 'g' }, applyMatrix: true };
    const item = { parent: group, position: pt(400, 301) }, state: Record<string, any> = { item, snapshot: { bounds: { centerX: 400, centerY: 300 } } };
    class Presets {
      _isPlaced() { return false; }
      _trackPlacement() { /* the studio leaves it where it was bent */ }
      _markSnapshotRotation() {}
      _restorePlaced() {}
    }
    const dp = new Presets() as any;
    new Function('app', `${BENT_IN_GROUPS_JS} ${BENT_IN_GROUPS_JS}`)({ deformPresets: dp });
    dp._markSnapshotRotation(state);
    item.position = pt(450, 401);
    dp._trackPlacement(state);
    expect(state._place).toEqual({ x: 450, y: 400 });
    dp._restorePlaced(state);
    expect(state._place).toEqual({ x: 450, y: 400 });
  });
});

describe('an imported flowchart', () => {
  const frame = { x: 0, y: 0, width: 1280, height: 720 };
  const box = (x: number, y: number, width = 180, height = 56) => ({ x, y, width, height, label: { fontSize: 14, lines: ['x'] } });
  const nodes = [{ id: 'A', label: 'a', shapeType: 'process' }, { id: 'C', label: 'Emergency?', shapeType: 'decision' }, { id: 'D', label: 'd', shapeType: 'process' }, { id: 'G', label: 'g', shapeType: 'database' }];
  const make = () => ({
    flow: 'TB', boxes: new Map([['A', box(230, 360)], ['C', box(230, 580, 395)], ['D', box(640, 140)], ['G', box(1050, 140)]]),
    routes: [
      { from: 'A', to: 'C', sourceSide: 'bottom', targetSide: 'top', waypoints: [{ x: 230, y: 470 }, { x: 230, y: 470 }] },
      { from: 'C', to: 'D', sourceSide: 'top', targetSide: 'bottom', waypoints: [{ x: 230, y: 470 }, { x: 435, y: 470 }, { x: 435, y: 250 }, { x: 640, y: 250 }] },
    ],
  });
  const put = new Function(`return ${MERMAID_PLAN_JS}`)();
  const fits = (_l: string, w: number, h: number) => (w > 120 && h > 70 ? { fontSize: 14, lines: ['Emergency?'] } : null);
  it('has a decision with the shape of a diamond and a database with room under its lid', () => {
    const p = put(make(), nodes, [], frame, fits), c = p.boxes.get('C');
    expect(c.width / c.height).toBeCloseTo(1.9, 1);
    expect(p.boxes.get('G').height).toBeGreaterThan(70);
    expect(p.boxes.get('A')).toMatchObject({ width: 180, height: 56 });
  });
  it('has no line that leaves where another arrives', () => {
    const [, yes] = put(make(), nodes, [], frame, fits).routes;
    expect(yes.sourceSide).toBe('right');
    expect(yes.waypoints).toEqual([{ x: 435, y: 580 }, { x: 435, y: 250 }, { x: 640, y: 250 }]);
  });
  it('without these faults is as the studio planned it', () => {
    const plain = { flow: 'TB', boxes: new Map([['A', box(230, 200)], ['D', box(230, 500)]]), routes: [{ from: 'A', to: 'D', sourceSide: 'bottom', targetSide: 'top', waypoints: [{ x: 230, y: 350 }, { x: 230, y: 350 }] }] };
    const was = JSON.stringify([...plain.boxes, plain.routes]);
    const p = put(plain, [nodes[0], nodes[2]], [], frame, fits);
    expect(JSON.stringify([...p.boxes, p.routes])).toBe(was);
  });
  it('writes the words of a database under its lid', () => {
    const words = { bounds: { top: 130, height: 17 }, position: { x: 50, y: 140 } };
    new Function('paper', `${UNDER_THE_LID_JS}([{ shapeType: 'database', item: arguments[1] }])`)({ Point: class { constructor(public x: number, public y: number) {} } }, { data: { labelText: words }, children: [{ bounds: { top: 100, bottom: 174 } }] });
    expect(words.position.y).toBe(150);
  });
});

describe('small promises that are kept', () => {
  const gen = new PinePaperCodeGenerator();
  const run = (generatorName: string, params: Record<string, unknown>) => gen.generateExecuteGenerator({ generatorName, params } as never);
  it('a halftone of one colour is drawn in it, and one with a palette is left as it was asked for', () => {
    expect(run('drawHalftone', { dotColor: '#7c3aed' })).toContain('"colorMode": "mono"');
    expect(run('drawHalftone', { dotColor: '#7c3aed', palette: 'ember' })).not.toContain('"mono"');
  });
  it('the circles of a bokeh lie all over the page, in the sizes that were asked for', () => {
    expect(run('drawBokeh', { minSize: 0.02, maxSize: 0.1 })).toMatch(/"minSize": 0\.1,\s+"maxSize": 0\.02/);
  });
  it('the texts give the middle of the page as the place of what is made without one', () => {
    expect(JSON.stringify(PINEPAPER_TOOLS)).not.toMatch(/coordinate \(default: [34]00\)/);
  });
});
