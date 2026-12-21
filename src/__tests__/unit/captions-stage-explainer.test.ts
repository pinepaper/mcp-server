import { describe, expect, test } from 'bun:test';
import {
  CaptionsInputSchema,
  SpeakerStageInputSchema,
  ExplainerPropInputSchema,
  AutoDirectCaptionsInputSchema,
} from '../../types/schemas.js';
import { codeGenerator } from '../../types/code-generator.js';
import { handleToolCall } from '../../tools/handlers.js';

describe('Captions, SpeakerStage, ExplainerProp & AutoDirect tools', () => {
  test('Zod schemas validate valid and reject invalid payloads', () => {
    expect(CaptionsInputSchema.safeParse({ action: 'from_script', script: 'Hello world' }).success).toBe(true);
    expect(CaptionsInputSchema.safeParse({ action: 'bogus' }).success).toBe(false);

    expect(SpeakerStageInputSchema.safeParse({ action: 'create', look: 'editorial-arch', maskShape: 'arch', pipScale: 0.28 }).success).toBe(true);
    expect(SpeakerStageInputSchema.safeParse({ action: 'create', pipScale: 2 }).success).toBe(false);

    expect(ExplainerPropInputSchema.safeParse({ action: 'create', type: 'equation-steps', items: ['2+2', '=4'] }).success).toBe(true);
    expect(ExplainerPropInputSchema.safeParse({ action: 'create', type: 'nope' }).success).toBe(false);

    expect(AutoDirectCaptionsInputSchema.safeParse({ look: 'tech-blueprint', maxProps: 4 }).success).toBe(true);
    expect(AutoDirectCaptionsInputSchema.safeParse({ maxProps: 99 }).success).toBe(false);
  });

  test('codeGenerator emits guarded async subsystem calls', () => {
    const cap = codeGenerator.generateCaptions({ action: 'from_script', script: 'Craft live motion.' });
    expect(cap).toContain('app.captions.fromScript');
    expect(cap).toContain('app.captions unavailable');

    const stage = codeGenerator.generateSpeakerStage({ action: 'create', look: 'tech-blueprint', maskShape: 'hexagon' });
    expect(stage).toContain('app.speakerStage.create');
    expect(stage).toContain('tech-blueprint');

    const prop = codeGenerator.generateExplainerProp({ action: 'create', type: 'sequence-jumps', title: 'Flow', items: ['A', 'B'] });
    expect(prop).toContain('app.explainerProps.create');
    expect(prop).toContain('sequence-jumps');

    const auto = codeGenerator.generateAutoDirectCaptions({ look: 'editorial-arch', maxProps: 3 });
    expect(auto).toContain('app.explainerDirector.autoDirectScene');
  });

  test('handleToolCall dispatches all 4 tools in code-generation mode', async () => {
    const r1 = await handleToolCall('pinepaper_captions', { action: 'list' }, { mode: 'code' } as any);
    const r2 = await handleToolCall('pinepaper_speaker_stage', { action: 'list' }, { mode: 'code' } as any);
    const r3 = await handleToolCall('pinepaper_explainer_prop', { action: 'list' }, { mode: 'code' } as any);
    const r4 = await handleToolCall('pinepaper_auto_direct_captions', { look: 'editorial-arch' }, { mode: 'code' } as any);
    expect(r1.isError).not.toBe(true);
    expect(r2.isError).not.toBe(true);
    expect(r3.isError).not.toBe(true);
    expect(r4.isError).not.toBe(true);
  });
});
