/** A batch writes each helper once. With one copy a step, a hundred changes passed the size at which the studio stops guarding code. */
import { describe, expect, it } from 'bun:test';
import { GOVERNOR_MAX_CODE_CHARS } from '../../browser/puppeteer-controller.js';
import { codeGenerator } from '../../types/code-generator.js';
import { parsesAsPage } from '../helpers/in-page.js';

const step: Record<string, (i: number) => Record<string, unknown>> = {
  modify: (i) => ({ type: 'modify', itemId: `dot${i}`, properties: { color: '#ff0000', x: i, y: 50 } }),
  create: (i) => ({ type: 'create', itemType: 'circle', position: { x: i, y: 9 }, properties: { radius: 4, color: '#ff0000' } }),
  loop: (i) => ({ type: 'animate', itemId: `dot${i}`, animationType: 'pulse' }),
  effect: (i) => ({ type: 'apply_effect', itemId: `dot${i}`, effectType: 'glow' }),
  mask: (i) => ({ type: 'apply_mask', itemId: `dot${i}`, maskPreset: 'iris' }),
  delete: (i) => ({ type: 'delete', itemId: `dot${i}` }),
};

describe('a hundred steps of one kind stay well under the limit of guarded code', () => {
  for (const [kind, of] of Object.entries(step)) it(kind, () => {
    const code = codeGenerator.generateAgentBatchExecute({ operations: Array.from({ length: 100 }, (_, i) => of(i)) } as never);
    expect(code.length).toBeLessThan(GOVERNOR_MAX_CODE_CHARS * 0.6);
    parsesAsPage(code);
  });
});
