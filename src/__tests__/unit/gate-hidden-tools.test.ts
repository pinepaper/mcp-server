/**
 * Hidden tools (PINEPAPER_TOOLKIT=full) behave as documented.
 */
import { describe, it, expect } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { PinePaperCodeGenerator } from '../../types/code-generator.js';

const gen = new PinePaperCodeGenerator() as any;
const src = (rel: string) => readFileSync(join(import.meta.dir, '..', '..', rel), 'utf-8');

describe('hidden tools', () => {
  it('register_item registers through the engine and refuses a non-item', () => {
    const code = gen.generateRegisterItem({ itemJson: ['Path', {}], itemType: 'circle' });
    expect(code).toContain('app.itemRegistry.register(item, "circle"');
    expect(code).not.toMatch(/^\s*app\.itemRegistry\.set\(/m);
    // Pictures, films and saved files are made from this layer: beside it the item was listed and never seen.
    expect(code).toContain('app.textItemGroup.addChild(item)');
    expect(code).toContain('!(item instanceof paper.Item)');
  });

  it('a call whose own result failed is recorded as a failure', () => {
    const h = src('tools/handlers.ts');
    expect(h).toContain('success: result.success && !innerVerdict');
  });

  it('canvas state reads the engine registry, not a window.pinepaper that does not exist', () => {
    const c = src('execution/canvas-state.ts');
    expect(c).toContain('app.itemRegistry.getAll()');
    expect(c).not.toMatch(/=\s*window\.pinepaper\.getItems\(\)/);
  });

  it('a still item ("none") is not reported as animated', () => {
    const code = gen.generateGetItems ? gen.generateGetItems({}) : '';
    expect(code).toContain("animationType !== 'none'");
  });
});
