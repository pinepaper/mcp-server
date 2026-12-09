/**
 * Unit tests for P1 parameterized component schemas (`props`, `variants`, `slots`)
 * and the `set_props` action on `pinepaper_component`.
 */

import { describe, expect, it } from 'bun:test';
import { runInNewContext } from 'node:vm';
import { handleToolCall } from '../../tools/handlers.js';
import { codeGenerator } from '../../types/code-generator.js';
import { ComponentInputSchema } from '../../types/schemas.js';

describe('pinepaper_component P1 props, variants, slots & set_props parity', () => {
  it('validates define, instantiate, and set_props inputs through ComponentInputSchema', () => {
    const def = ComponentInputSchema.parse({
      action: 'define',
      name: 'PricingCard',
      itemIds: ['item_1', 'item_2'],
      props: { title: { type: 'string', target: 'ck_1', prop: 'content', default: 'Starter' } },
      variants: { pro: { title: 'Pro' } },
      slots: { cta: 'ck_2' },
    });
    expect(def.action).toBe('define');
    expect(def.variants).toEqual({ pro: { title: 'Pro' } });

    const inst = ComponentInputSchema.parse({
      action: 'instantiate',
      componentId: 'comp_1',
      position: { x: 400, y: 300 },
      variant: 'pro',
      props: { title: 'Enterprise' },
      slots: { cta: 'Buy Now' },
    });
    expect(inst.variant).toBe('pro');
    expect(inst.slots).toEqual({ cta: 'Buy Now' });

    const upd = ComponentInputSchema.parse({
      action: 'set_props',
      instanceId: 'item_9',
      variant: 'pro',
      props: { title: 'Updated' },
    });
    expect(upd.action).toBe('set_props');
  });

  it('generates and executes define, instantiate, and set_props against mock engine API', async () => {
    const defineCalls: unknown[] = [];
    const instantiateCalls: unknown[] = [];
    const setPropsCalls: unknown[] = [];

    const app = {
      itemRegistry: new Map([['item_1', { item: { id: 1 } }]]),
      defineComponent: (items: unknown[], opts: unknown) => {
        defineCalls.push({ items, opts });
        return { ok: true, id: 'comp_1', name: 'Card' };
      },
      instantiateComponent: (id: string, opts: unknown) => {
        instantiateCalls.push({ id, opts });
        return {
          ok: true,
          id: 'inst_1',
          item: { data: { componentKey: 'ck_1' }, className: 'PointText', content: 'Enterprise' },
          orphaned: [],
          orphanedSlots: ['missing_slot'],
        };
      },
      setComponentProps: (instanceId: string, props: unknown, variant?: string) => {
        setPropsCalls.push({ instanceId, props, variant });
        return { ok: true, id: instanceId };
      },
    };

    const defineCode = codeGenerator.generateComponent({
      action: 'define',
      itemIds: ['item_1'],
      name: 'Card',
      props: { headline: { type: 'string', target: 'ck_1', prop: 'content', default: 'Hi' } },
      variants: { dark: { headline: 'Night' } },
      slots: { body: 'ck_1' },
    });
    const defOut = runInNewContext(defineCode, { app }) as { success: boolean; id: string };
    expect(defOut.success).toBe(true);
    expect(defineCalls[0]).toEqual({
      items: [{ id: 1 }],
      opts: {
        name: 'Card',
        props: { headline: { type: 'string', target: 'ck_1', prop: 'content', default: 'Hi' } },
        variants: { dark: { headline: 'Night' } },
        slots: { body: 'ck_1' },
      },
    });

    const instCode = codeGenerator.generateComponent({
      action: 'instantiate',
      componentId: 'comp_1',
      position: { x: 100, y: 200 },
      variant: 'dark',
      props: { headline: 'Custom' },
      slots: { body: 'Body Text' },
    });
    const instOut = runInNewContext(instCode, { app }) as {
      success: boolean;
      instanceId: string;
      orphanedSlots: string[];
    };
    expect(instOut.success).toBe(true);
    expect(instOut.instanceId).toBe('inst_1');
    expect(instOut.orphanedSlots).toEqual(['missing_slot']);
    expect(instantiateCalls[0]).toEqual({
      id: 'comp_1',
      opts: {
        position: { x: 100, y: 200 },
        variant: 'dark',
        props: { headline: 'Custom' },
        slots: { body: 'Body Text' },
      },
    });

    const setPropsCode = codeGenerator.generateComponent({
      action: 'set_props',
      instanceId: 'inst_1',
      props: { headline: 'Synced' },
      variant: 'dark',
    });
    const spOut = (await runInNewContext(setPropsCode, { app })) as { success: boolean };
    expect(spOut.success).toBe(true);
    expect(setPropsCalls[0]).toEqual({
      instanceId: 'inst_1',
      props: { headline: 'Synced' },
      variant: 'dark',
    });

    // Missing setComponentProps degrades cleanly
    const missingCode = codeGenerator.generateComponent({
      action: 'set_props',
      instanceId: 'inst_1',
      props: { headline: 'Fallback' },
    });
    const missOut = (await runInNewContext(missingCode, { app: {} })) as { success: boolean; error: string };
    expect(missOut.success).toBe(false);
    expect(missOut.error).toContain('setComponentProps');
  });

  it('emits setComponentProps via handleToolCall in code mode', async () => {
    const res = await handleToolCall(
      'pinepaper_component',
      { action: 'set_props', instanceId: 'inst_2', props: { badge: 'Beta' }, variant: 'compact' },
      { executionMode: 'code' },
    );
    expect(res.isError).not.toBe(true);
    const text = res.content.map((c) => (c.type === 'text' ? c.text : '')).join('\n');
    expect(text).toContain('setComponentProps');
    expect(text).toContain('inst_2');
  });
});
