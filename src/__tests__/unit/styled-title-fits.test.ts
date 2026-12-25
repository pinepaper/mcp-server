/** A display style makes a title wider than it was. One that no longer fits its page is said, with the size that does. */
import { describe, expect, it } from 'bun:test';
import { codeGenerator } from '../../types/code-generator.js';
import { inPage } from '../helpers/in-page.js';

type Any = any; // eslint-disable-line @typescript-eslint/no-explicit-any

const style = async (x: number, width: number, data: Record<string, unknown> = {}) => {
  const words = { className: 'PointText', content: 'ARCADE NIGHT', fontSize: 120, bounds: { x, y: 300, width, height: 144, center: { x: x + width / 2, y: 372 } } };
  const title: Any = { ...words, name: 'title', data: { id: 'item_1', registryId: 'item_1', type: 'text', ...data }, visible: true, opacity: 1, rotation: 0, parent: {}, translate() {} };
  const entry = { item: title, type: 'text', properties: {} };
  const app: Any = {
    canvasSize: { width: 1280, height: 720 }, getItemById: () => title, itemRegistry: { get: () => entry, getAll: () => [entry] },
    applyTextStyle: () => ({ ok: true, id: 'item_1', style: 'arcade', layers: 5, bounds: { width, height: 144 } }),
  };
  const code = (codeGenerator as Any).generateTextStyle({ action: 'apply_style', itemId: 'title', styleKey: 'arcade' }) as string;
  return inPage(code, { app, window: {}, paper: {} }) as Promise<Any>;
};

describe('a styled title and its page', () => {
  it('wider than the page: the reply names the size that fits', async () => {
    const r = await style(-96, 1472);
    expect(r.success).toBe(true);
    expect(r.warning).toContain('1472 px wide');
    expect(r.warning).toContain('fontSize 96');
  });
  it('narrow enough, but over an edge: the reply says which', async () => {
    expect((await style(-60, 400)).warning).toContain('left edge');
    expect((await style(1000, 400)).warning).toContain('right edge');
  });
  it('on the page, or on its way: nothing is said', async () => {
    expect((await style(200, 800)).warning).toBeUndefined();
    expect((await style(-600, 400, { keyframes: [{ time: 0, properties: { x: -400 } }] })).warning).toBeUndefined();
  });
});
