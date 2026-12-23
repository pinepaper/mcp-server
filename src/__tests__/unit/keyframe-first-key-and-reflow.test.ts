/**
 * Two things a keyframe track does that the reply says:
 *
 * - A track whose first key is later than 0 shows that key's values from the start: an item created at x 300,
 *   opacity 1 with a first key at t=1 {x: 800, opacity: 0.2} is drawn at 800 / 0.2 from t=0.
 * - A wrapped text keeps the line breaks it was created with: fontSize keyed 30 -> 90 on a 400 px wrap stays three
 *   lines and grows to 1106 px wide.
 */
import { describe, it, expect } from 'bun:test';
import { codeGenerator } from '../../types/code-generator.js';

const run = (keyframes: Array<Record<string, unknown>>, data: Record<string, unknown> = {}, extra: Record<string, unknown> = {}) => {
  const item: any = { data: { ...data }, content: 'a\nb' };
  const entry = { item, id: 'item_1' };
  const app: any = {
    getItemById: () => item, itemRegistry: { get: () => entry, getAll: () => [entry] }, historyManager: { saveState() {} },
    addAnimation: (_id: unknown, keys: any[]) => { item.data.keyframes = keys; },
  };
  const code = codeGenerator.generateKeyframeAnimate({ itemId: 'item_1', keyframes, ...extra } as never);
  return new Function('app', 'return ' + code.replace(/^\/\/.*\n/, '').replace(/;\s*$/, ''))(app) as { success: boolean; firstKeyWarning?: string; reflowWarning?: string };
};

describe('a first key later than 0', () => {
  it('says the item shows that key from the start, and how to stage the created look', () => {
    const r = run([{ time: 1, properties: { x: 800, opacity: 0.2 } }, { time: 2, properties: { x: 1000, opacity: 1 } }]);
    expect(r.success).toBe(true);
    expect(r.firstKeyWarning).toContain('first key is at time 1');
    expect(r.firstKeyWarning).toContain('x, opacity');
    expect(r.firstKeyWarning).toContain('time 0');
  });
  it('is silent for hold-then-move: a first key that repeats the created values changes nothing', () => {
    const created = { originalKeyframeState: { position: { x: 300, y: 300 }, scaling: { x: 1, y: 1 }, rotation: 0, opacity: 1, paint: { fontSize: 40 } } };
    expect(run([{ time: 1, properties: { x: 300, opacity: 1 } }, { time: 2, properties: { x: 900, opacity: 1 } }], created).firstKeyWarning).toBeUndefined();
    const r = run([{ time: 1, properties: { x: 300, opacity: 0.2, fillColor: '#00ff00' } }, { time: 2, properties: { x: 900, opacity: 1, fillColor: '#00ff00' } }], created);
    expect(r.firstKeyWarning).toContain('opacity, fillColor');
    expect(r.firstKeyWarning).not.toContain("key's x");
  });
  it('is silent when the track starts at 0', () => {
    const r = run([{ time: 0, properties: { x: 300 } }, { time: 2, properties: { x: 1000 } }]);
    expect(r.firstKeyWarning).toBeUndefined();
  });
  it('is silent for an appended tail, which continues a track that already starts earlier', () => {
    const r = run([{ time: 3, properties: { x: 5 } }], { keyframes: [{ time: 0, properties: { x: 0 } }] }, { append: true });
    expect(r.firstKeyWarning).toBeUndefined();
  });
});

describe('fontSize keyed on a wrapped text', () => {
  const keys = [{ time: 0, properties: { fontSize: 30 } }, { time: 2, properties: { fontSize: 90 } }];
  it('says the wrap does not follow', () => {
    const r = run(keys, { wrapWidth: 400 });
    expect(r.reflowWarning).toContain('wrapped to 400 px');
    expect(r.reflowWarning).toContain('line breaks');
  });
  it('is silent on text that is not wrapped, and for keys that do not change the size', () => {
    expect(run(keys).reflowWarning).toBeUndefined();
    expect(run([{ time: 0, properties: { x: 1 } }, { time: 1, properties: { x: 2 } }], { wrapWidth: 400 }).reflowWarning).toBeUndefined();
  });
  it('the batch op carries both warnings too', () => {
    const batch = codeGenerator.generateAgentBatchExecute({ operations: [{ type: 'keyframe_animate', itemId: 'item_1', keyframes: [{ time: 1, properties: { fontSize: 30 } }, { time: 2, properties: { fontSize: 90 } }] }] } as never);
    expect(batch).toContain('firstKeyWarning');
    expect(batch).toContain('reflowWarning');
  });
});

describe('a property whose first key comes late', () => {
  const late = (keyframes: Array<Record<string, unknown>>, item: Record<string, unknown>, track: unknown[] = [], extra: Record<string, unknown> = { append: true }) => {
    const it: any = { data: track.length ? { keyframes: track } : {}, ...item };
    const entry = { item: it, id: 'item_1' };
    const app: any = { getItemById: () => it, itemRegistry: { get: () => entry, getAll: () => [entry] }, historyManager: { saveState() {} }, addAnimation: (_: unknown, keys: any[]) => { it.data.keyframes = [...track, ...keys]; } };
    const code = codeGenerator.generateKeyframeAnimate({ itemId: 'item_1', keyframes, ...extra } as never);
    return (new Function('app', 'return ' + code.replace(/^\/\/.*\n/, '').replace(/;\s*$/, ''))(app) as { lateKeyWarning?: string }).lateKeyWarning;
  };
  const red = { toCSS: () => '#ff0000' }, base = [{ time: 0, properties: { x: 5 } }];
  it('is said when it is the only track the item has', () => {
    const said = late([{ time: 2, properties: { opacity: 1 } }], { opacity: 0.2 });
    expect(said).toContain('opacity (first key at 2 s, now 0.2)'); expect(said).toContain('key it at time 0');
  });
  it('is silent when the value does not change, or the key is at 0', () => {
    expect(late([{ time: 2, properties: { opacity: 1 } }, { time: 3, properties: { opacity: 0 } }], { opacity: 1 })).toBeUndefined();
    expect(late([{ time: 0, properties: { opacity: 1 } }], { opacity: 0.2 })).toBeUndefined();
  });
  it('after an earlier key, is said for a colour and not for a number, which moves from its own value', () => {
    expect(late([{ time: 2, properties: { fillColor: '#0000ff' } }], { fillColor: red }, base)).toContain('fillColor');
    expect(late([{ time: 2, properties: { opacity: 1 } }], { opacity: 0.2 }, base)).toBeUndefined();
    expect(late([{ time: 2, properties: { x: 9 } }], { position: { x: 5, y: 0 } }, base)).toBeUndefined();
  });
  it('is not said twice for a new track that starts late', () => {
    expect(late([{ time: 2, properties: { opacity: 1 } }], { opacity: 0.2 }, [], {})).toBeUndefined();
  });
  it('is written into a batch that joins two ops on one item, from the keys as they were given', () => {
    const code = codeGenerator.generateAgentBatchExecute({ operations: [
      { type: 'keyframe_animate', itemId: 'item_1', keyframes: [{ time: 0, properties: { x: 5 } }, { time: 3, properties: { x: 5 } }] },
      { type: 'keyframe_animate', itemId: 'item_1', append: true, keyframes: [{ time: 2, properties: { rotation: 90 } }] }] } as never);
    expect(code).toContain('lateKeyWarning'); expect(code).toContain('"p":"rotation","t":2,"v":90,"after":false');
  });
});
