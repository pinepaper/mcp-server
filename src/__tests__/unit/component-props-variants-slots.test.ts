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
      props: { title: { type: 'string', default: 'Starter', bind: { componentKey: 'ck_1', property: 'content' } } },
      variants: { pro: { props: { title: 'Pro' } } },
      slots: { cta: 'ck_2' },
    });
    expect(def.action).toBe('define');
    expect(def.variants).toEqual({ pro: { props: { title: 'Pro' } } });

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
      itemRegistry: new Map<string, { item: object }>([['item_1', { item: { id: 1 } }], ['inst_1', { item: { data: { componentId: 'comp_1' } } }]]),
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
      props: { headline: { type: 'string', default: 'Hi', bind: { componentKey: 'ck_1', property: 'content' } } },
      variants: { dark: { props: { headline: 'Night' } } },
      slots: { body: 'ck_1' },
    });
    const defOut = runInNewContext(defineCode, { app }) as { success: boolean; id: string };
    expect(defOut.success).toBe(true);
    expect(defineCalls[0]).toEqual({
      items: [{ id: 1 }],
      opts: {
        name: 'Card',
        props: { headline: { type: 'string', default: 'Hi', bind: { componentKey: 'ck_1', property: 'content' } } },
        variants: { dark: { props: { headline: 'Night' } } },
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
    expect(missOut.error).toContain('older');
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

  it("refuses the shapes the studio would accept and then apply to nothing", () => {
    const err = (v: Record<string, unknown>) => {
      const r = ComponentInputSchema.safeParse({ action: 'define', itemIds: ['a'], name: 'C', ...v });
      return r.success ? '' : r.error.issues.map((i) => i.message).join(' | ');
    };
    expect(err({ props: { t: { type: 'string', target: 'ck_1', prop: 'content' } } })).toContain('bind');
    expect(err({ props: { t: { type: 'enum', enum: ['a'], bind: { componentKey: 'ck_1', property: 'content' } } } })).toContain('values');
    expect(err({ props: { t: { bind: { componentKey: 'ck_1', property: 'rotation' } } } })).toContain('cannot be bound');
    expect(err({ variants: { pro: { title: 'Pro' } } })).toContain('props?');
    expect(err({ props: { t: { type: 'number', min: 0, bind: [{ componentKey: 'ck_1', property: 'fontSize' }] } }, variants: { big: { props: { t: 40 }, overrides: { ck_2: { opacity: 0.5 } } } } })).toBe('');
    // instantiate takes values, not schemas
    expect(ComponentInputSchema.safeParse({ action: 'instantiate', componentId: 'c', props: { t: 'x' }, variant: 'pro' }).success).toBe(true);
  });

  it('says which props and variant the component does not declare, and refuses on an older studio', () => {
    const app = {
      itemRegistry: new Map([['inst_1', { item: { data: { componentId: 'comp_1' } } }]]),
      listComponents: () => [{ id: 'comp_1', props: ['title'], variants: ['pro'], slots: [] }],
      instantiateComponent: () => ({ ok: true, id: 'inst_1', item: {}, orphaned: [] }),
      setComponentProps: () => ({ ok: true }),
    };
    const inst = runInNewContext(codeGenerator.generateComponent({ action: 'instantiate', componentId: 'comp_1', props: { title: 'A', price: 9 }, variant: 'gold' }), { app }) as { success: boolean; warning: string };
    expect(inst.success).toBe(true);
    expect(inst.warning).toContain('props price');
    expect(inst.warning).toContain('variant "gold"');
    const ok = runInNewContext(codeGenerator.generateComponent({ action: 'set_props', instanceId: 'inst_1', props: { title: 'B' }, variant: 'pro' }), { app }) as Record<string, unknown>;
    expect(ok).toEqual({ success: true });
    const sp = runInNewContext(codeGenerator.generateComponent({ action: 'set_props', instanceId: 'inst_1', props: { nope: 1 } }), { app }) as { warning: string };
    expect(sp.warning).toContain('props nope');
    const older = { itemRegistry: new Map([['x', { item: {} }]]), defineComponent: () => { throw new Error('should not run'); }, instantiateComponent: () => { throw new Error('should not run'); } };
    for (const input of [
      { action: 'define' as const, itemIds: ['x'], name: 'C', slots: { body: 'ck_1' } },
      { action: 'instantiate' as const, componentId: 'comp_1', variant: 'pro' },
    ]) {
      const r = runInNewContext(codeGenerator.generateComponent(input), { app: older }) as { success: boolean; error: string };
      expect(r.success).toBe(false);
      expect(r.error).toContain('older');
    }
    // A plain component still works on an older studio.
    const plain = runInNewContext(codeGenerator.generateComponent({ action: 'define', itemIds: ['x'], name: 'C' }), { app: { ...older, defineComponent: () => ({ ok: true, id: 'c1' }) } }) as { success: boolean };
    expect(plain.success).toBe(true);
  });
});
