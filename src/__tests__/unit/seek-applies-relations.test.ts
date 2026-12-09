/**
 * A still at a chosen time, and the accessibility sampler, evaluate the scene through app.sceneAt where the studio has
 * it: setPlaybackTime moves keyframes at once but applies relations (morphs_to, follows, orbits) on the next frame, so
 * geometry read straight after it is one sample behind.
 */
import { describe, it, expect } from 'bun:test';
import { codeGenerator } from '../../types/code-generator.js';
import { AgentExportInputSchema } from '../../types/schemas.js';

describe('seeking for a still evaluates relations', () => {
  it('a png at a time goes through sceneAt, and back through it after', () => {
    const code = codeGenerator.generateAgentExport(AgentExportInputSchema.parse({ format: 'png', time: 1.5 }) as never);
    expect(code).toContain("if (typeof app.sceneAt === 'function') app.sceneAt(__stillT); else app.setPlaybackTime(__stillT);");
    expect(code).toContain("if (typeof app.sceneAt === 'function') app.sceneAt(__prevT); else app.setPlaybackTime(__prevT);");
  });

  it('the accessibility sampler prefers sceneAt', () => {
    const src = codeGenerator.generateAccessibilityCheck.toString();
    expect(src).toContain("if (typeof app.sceneAt === 'function') app.sceneAt(t); else if (typeof app.setPlaybackTime === 'function') app.setPlaybackTime(t);");
  });
});
