/** A value the studio cannot use is replaced by one it can, and the reply an agent reads says so, on every door. */
import { describe, expect, it } from 'bun:test';
import { fixUnusableValues } from '../../tools/changed-values.js';
import { handleToolCall } from '../../tools/handlers.js';

const run = async (tool: string, args: any) => {
  const ran: string[] = [];
  const r = await handleToolCall(tool, args, { executeInBrowser: true, executionMode: 'puppeteer', browserController: { connected: true, connect: async () => undefined, executeCode: async (c: string) => { ran.push(c); return { success: true, result: { success: true, itemId: 'item_1' } }; } } as never });
  return { r, code: ran.join('\n'), text: r.content.map((c: any) => c.text ?? '').join('\n') };
};
const P = { x: 1, y: 1 };
const BAD: Array<[string, unknown, unknown, string?]> = [
  ['opacity', 1.7, 1], ['opacity', -0.5, 0], ['fillOpacity', 3, 1], ['shadowBlur', -4, 0], ['rotation', 'sideways', undefined],
  ['letterSpacing', '0.1em', undefined, 'text'], ['lineHeight', 0, undefined, 'text'], ['blendMode', 'sparkle', undefined], ['textAlign', 'diagonal', undefined, 'text'],
  ['fontWeight', 'chunky', undefined, 'text'], ['strokeCap', 'pointy', undefined], ['strokeJoin', 'soft', undefined], ['sides', 2, 3, 'polygon'], ['points', 1, 3, 'star'],
];

describe('a value the studio cannot use', () => {
  it.each(BAD)('%s: %p is replaced and named', (key, asked, used, itemType = 'circle') => {
    const { args, changed } = fixUnusableValues('pinepaper_create_item', { itemType, properties: { [key]: asked, color: '#fff' } });
    expect(args.properties).toEqual(used === undefined ? { color: '#fff' } : { [key]: used, color: '#fff' } as never);
    expect(changed).toHaveLength(1);
    expect(changed[0]!.at).toBe(`properties.${key}`);
    expect(changed[0]!.asked).toBe(asked as never);
  });
  it('is in the reply of every door, at the default verbosity', async () => {
    const doors: Array<[string, any, string]> = [
      ['pinepaper_create_item', { itemType: 'circle', position: P, properties: { opacity: 1.7 } }, 'properties.opacity'],
      ['pinepaper_modify_item', { itemId: 'item_1', properties: { opacity: 1.7 } }, 'properties.opacity'],
      ['pinepaper_batch_create', { items: [{ type: 'circle', params: { x: 1, y: 1, radius: 4, opacity: 1.7 } }] }, 'items[0].params.opacity'],
      ['pinepaper_agent_batch_execute', { operations: [{ type: 'set_canvas_size', width: 900, height: 900 }, { type: 'create', itemType: 'circle', position: P, properties: { radius: 4, opacity: 1.7 } }] }, 'operations[1].properties.opacity'],
    ];
    for (const [tool, args, at] of doors) {
      const { text, r } = await run(tool, args);
      expect(r.isError, tool).toBeFalsy();
      expect(text, tool).toContain('changedValues');
      expect(text, tool).toContain(at);
    }
  });
  it('is not listed when what was meant is what is sent', () => {
    for (const [k, v, used] of [['fontWeight', 'semi-bold', '600'], ['blendMode', 'colorDodge', 'color-dodge'], ['textAlign', 'middle', 'center'], ['rotation', '45deg', 45], ['letterSpacing', '2px', 2], ['content', 'a\u2028b\u000Bc', 'a\nb\nc']] as const) {
      const { args, changed } = fixUnusableValues('pinepaper_modify_item', { itemId: 'a', properties: { [k]: v } });
      expect((args.properties as any)[k]).toBe(used);
      expect(changed).toEqual([]);
    }
  });
  it('leaves good values, keyframes and the caller\'s own objects alone', () => {
    const args = { operations: [{ type: 'create', itemType: 'text', properties: { opacity: 0.5, fontWeight: 600, blendMode: 'luminosity', rotation: -30, points: [[0, 0]] } }, { type: 'keyframe_animate', itemId: 'a', keyframes: [{ time: 0, properties: { opacity: 2 } }] }] };
    const copy = structuredClone(args);
    expect(fixUnusableValues('pinepaper_agent_batch_execute', args)).toEqual({ args: copy, changed: [] });
    const bad = { itemId: 'a', properties: { opacity: 4 } };
    fixUnusableValues('pinepaper_modify_item', bad);
    expect(bad.properties.opacity).toBe(4);
  });
  it('does not fill the reply when every item has it', async () => {
    const { text } = await run('pinepaper_agent_batch_execute', { operations: Array.from({ length: 60 }, () => ({ type: 'create', itemType: 'circle', position: P, properties: { radius: 3, opacity: 9 } })) });
    expect(text).toContain('and 48 more');
  });
});
