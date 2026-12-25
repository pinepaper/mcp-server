/** Calls that said success and drew something else: each fault here was seen in a picture first. */
import { describe, expect, it } from 'bun:test';
import { codeGenerator } from '../../types/code-generator.js';
import { compose, sceneToOps } from '../../design/design-systems.js';

type Key = { time: number; zoom?: number; center?: unknown; focus?: unknown; properties?: Record<string, unknown> };

/** Runs the camera part of a snippet on a page of 1080 x 1080 with these keys, and gives the keys back. */
function look(code: string, keyframes: Key[]): Key[] {
  const start = code.indexOf('const __cam = app.relationRegistry');
  expect(start).toBeGreaterThan(0);
  const body = code.slice(code.lastIndexOf('try {', start), code.indexOf('/* the studio\'s own framing stands */ }', start) + 40);
  const app = { relationRegistry: { _cameraAnimation: { params: { keyframes } } }, getCanvasSize: () => ({ width: 1080, height: 1080 }) };
  new Function('app', body)(app);
  return keyframes;
}
const relation = () => codeGenerator.generateAddRelation({ sourceId: 'camera', relationType: 'camera_animates', params: { keyframes: [{ time: 0, zoom: 1 }] } } as never);

describe('a camera looks at the page', () => {
  it('takes the middle of the page when no point is named', () => {
    expect(look(relation(), [{ time: 0, zoom: 1 }, { time: 2, zoom: 1.2 }]).map((k) => k.center)).toEqual([[540, 540], [540, 540]]);
  });
  it('keeps a point that is named, and holds it until the next one', () => {
    const keys = look(relation(), [{ time: 0, zoom: 1 }, { time: 1, zoom: 2, center: [300, 200] }, { time: 2, zoom: 3 }, { time: 3, zoom: 1, center: { x: 10, y: 20 } }]);
    expect(keys.map((k) => k.center)).toEqual([[540, 540], [300, 200], [300, 200], [10, 20]]);
  });
  it('keeps the last zoom when a key names none, and starts at the page\'s own size', () => {
    expect(look(relation(), [{ time: 0, center: [1, 2] }, { time: 1, zoom: 2 }, { time: 2, center: [3, 4] }]).map((k) => k.zoom)).toEqual([1, 2, 2]);
  });
  it('leaves a key that follows an item alone', () => {
    expect(look(relation(), [{ time: 0, zoom: 1, focus: 'item_1' }])[0]?.center).toBeUndefined();
  });
  it('reads a key written the way an item\'s keys are', () => {
    const [key] = look(relation(), [{ time: 0, properties: { zoom: 1.5 } }]);
    expect(key?.zoom).toBe(1.5);
    expect(key?.center).toEqual([540, 540]);
  });
  it('is the same in a batch, a template and an export', () => {
    const batch = codeGenerator.generateAgentBatchExecute({ operations: [{ type: 'relation', sourceId: 'camera', relationType: 'camera_animates', relationOptions: { keyframes: [{ time: 0, zoom: 1 }] } }] } as never);
    for (const code of [batch, codeGenerator.generateApplyTemplate({ templateId: 'road-trip' } as never), codeGenerator.generateAgentExport({ format: 'mp4' } as never)]) {
      expect(look(code, [{ time: 0, zoom: 1 }])[0]?.center).toEqual([540, 540]);
    }
  });
  it('is not in the code of any other relation', () => {
    expect(codeGenerator.generateAddRelation({ sourceId: 'a', targetId: 'b', relationType: 'orbits', params: {} } as never)).not.toContain('_cameraAnimation');
  });
});

describe('a still of a scene with a camera', () => {
  /** Runs the still's preparation, then what the studio does before it draws: put its own window back. */
  function still(camera: boolean, format = 'png') {
    const code = codeGenerator.generateAgentExport({ format, ...(format === 'mp4' ? {} : { time: 1 }) } as never);
    const from = code.indexOf('let __releaseView = null'), to = code.indexOf("  try {\n    // jpg / webp render as png", from);
    expect(from).toBeGreaterThan(0);
    const view = { zoom: 1.8, center: { x: 700, y: 540 } };
    class App { relationRegistry = { hasCameraAnimation: () => camera }; prepareForExport() { view.zoom = 1; view.center = { x: 836, y: 628 }; return 'state'; } }
    const app = new App();
    const paper = { view, Point: function (this: Record<string, number>, x: number, y: number) { this.x = x; this.y = y; } };
    const release = new Function('app', 'paper', 'format', `${code.slice(from, to)}; return () => { if (__releaseView) __releaseView(); };`)(app, paper, format) as () => void;
    return { app, view, release };
  }
  it('keeps the camera\'s view, once', () => {
    const { app, view } = still(true);
    expect(app.prepareForExport()).toBe('state');
    expect({ zoom: view.zoom, x: view.center.x, y: view.center.y }).toEqual({ zoom: 1.8, x: 700, y: 540 });
    expect(Object.hasOwn(app, 'prepareForExport')).toBe(false);
  });
  it('leaves nothing behind when the still is never drawn, and nothing at all without a camera or for a film', () => {
    const { app, release } = still(true);
    expect(Object.hasOwn(app, 'prepareForExport')).toBe(true);
    release();
    expect(Object.hasOwn(app, 'prepareForExport')).toBe(false);
    expect(Object.hasOwn(still(false).app, 'prepareForExport')).toBe(false);
    expect(Object.hasOwn(still(true, 'mp4').app, 'prepareForExport')).toBe(false);
  });
});

describe('shapes are what their names say', () => {
  const create = (itemType: string, properties: Record<string, unknown> = {}) => codeGenerator.generateCreateItem({ itemType, position: { x: 100, y: 100 }, properties } as never);
  const turned = (corners: Array<[number, number]>) => {
    const code = create('diamond', { radius: 10 });
    const body = code.slice(code.indexOf('if (item && item.segments'), code.indexOf('item.rotate(45);') + 'item.rotate(45);\n}'.length);
    let turns = 0;
    const xs = corners.map((c) => c[0]), ys = corners.map((c) => c[1]);
    const item = { segments: corners.map(([x, y]) => ({ point: { x, y } })), bounds: { left: Math.min(...xs), right: Math.max(...xs), top: Math.min(...ys), bottom: Math.max(...ys) }, rotate: () => { turns++; } };
    new Function('item', body)(item);
    return turns;
  };
  it('a diamond stands on its point', () => {
    expect(turned([[0, 0], [10, 0], [10, 10], [0, 10]])).toBe(1);
  });
  it('a diamond that stands on its point already is not turned', () => {
    expect(turned([[5, 0], [10, 5], [5, 10], [0, 5]])).toBe(0);
  });
  it('a circle-outline is a line, in the colour asked for', () => {
    const code = create('circle-outline', { radius: 40, color: '#357abd' });
    expect(code).toContain('"strokeColor": "#357abd"');
    expect(code).not.toContain('"color"');
    expect(code).toContain('item.fillColor = null;');
    expect(create('circle-outline', { radius: 40 })).toContain('item.fillColor = null;');
    expect(create('circle-outline', { radius: 40, color: '#357abd', fillColor: '#357abd' })).toContain('item.fillColor = null;');
    expect(create('circle-outline', { radius: 40, fillColor: '#ffffff' })).not.toContain('item.fillColor = null;');
  });
});

describe('a poster fills the page', () => {
  it('paints the ground of a style with one size of its own over the whole page', () => {
    const scene = compose('mid_century_upa', { title: 'Kite Day' })!;
    const ops = sceneToOps(scene) as Array<Record<string, unknown>>;
    const fitted = codeGenerator.generateDesignCompose(scene, ops, 'mid_century_upa', undefined, {}, { width: 1920, height: 1080 });
    const ground = ops.find((o) => o.type === 'rectangle' && Number(o.width) >= scene.width)!.fillColor;
    expect(fitted).toContain(`app.setBackgroundColor(${JSON.stringify(ground)})`);
  });
});

describe('words stay readable', () => {
  const effect = (more: Record<string, unknown> = {}) => codeGenerator.generateTextEffect({ action: 'apply', itemId: 't', effect: 'expand', ...more } as never);
  const colour = (hex: string) => ({ red: parseInt(hex.slice(1, 3), 16) / 255, green: parseInt(hex.slice(3, 5), 16) / 255, blue: parseInt(hex.slice(5, 7), 16) / 255 });
  const gradientOn = async (letters: string, page: string, more: Record<string, unknown> = {}) => {
    let seen: Record<string, unknown> = {};
    const app = {
      exportPageColor: () => page, getItemById: () => ({ fillColor: colour(letters) }), getItemsByName: () => [],
      applyTextEffect: (_id: string, _key: string, opts: Record<string, unknown>) => { seen = opts; return { ok: true, effect: 'expand', ids: [], count: 0, duration: 1 }; },
    };
    const paper = { Color: function (this: Record<string, number>, c: string) { Object.assign(this, colour(c)); } };
    const reply = await new Function('app', 'paper', `return ${effect(more).replace(/^\s*\/\/.*$/m, '').trim()}`)(app, paper);
    return { gradient: seen.gradient, said: reply.colour as string | undefined };
  };
  it('dark letters on a light page keep their colour, and the reply says so', async () => {
    const r = await gradientOn('#223344', '#ffffff');
    expect(r.gradient).toBe(false);
    expect(r.said).toContain('gradient: true');
  });
  it('a dark page, light letters and colours asked for keep the effect\'s own', async () => {
    expect((await gradientOn('#223344', '#101820')).gradient).toBeUndefined();
    expect((await gradientOn('#ffffff', '#ffffff')).gradient).toBeUndefined();
    expect((await gradientOn('#223344', '#ffffff', { gradient: true })).gradient).toBe(true);
    expect((await gradientOn('#223344', '#ffffff', { gradientStops: ['#ff0000', '#0000ff'] })).gradient).toBeUndefined();
  });
  it('every word in a diagram shape is coloured, and a shape of lines is seen', () => {
    const code = codeGenerator.generateCreateDiagramShape({ shapeType: 'uml-class', position: { x: 0, y: 0 }, label: 'Orders' } as never);
    expect(code).toContain("parts.filter((c) => 'content' in c)");
    expect(code).toContain('line.strokeColor = pageLight');
    expect(codeGenerator.generateCreateDiagramShape({ shapeType: 'uml-actor', position: { x: 0, y: 0 }, style: { strokeColor: '#eeeeee' } } as never)).toContain('if (false && parts.length');
  });
});

describe('a still says what it cannot show', () => {
  it('names the effects that grow only in a film', () => {
    expect(codeGenerator.generateAgentExport({ format: 'png', time: 2 } as never)).toContain('grows only while a film plays');
  });
});
