import { describe, it, expect } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { codeGenerator, canvasPresetFor } from '../../types/code-generator.js';
import {
  AgentBatchExecuteInputSchema,
  AgentExportInputSchema,
  AddFilterInputSchema,
  CreateSceneInputSchema,
  AgentStartJobInputSchema,
} from '../../types/schemas.js';

describe('4K presets, export scaling, per-layer filter targeting, and timeouts', () => {
  it('maps 4k / uhd / 3840x2160 / youtube-4k / 4k-portrait presets cleanly', () => {
    expect(canvasPresetFor('4k')).toBe('uhd-4k-16x9');
    expect(canvasPresetFor('uhd')).toBe('uhd-4k-16x9');
    expect(canvasPresetFor('3840x2160')).toBe('uhd-4k-16x9');
    expect(canvasPresetFor('youtube-4k')).toBe('uhd-4k-16x9');
    expect(canvasPresetFor('4k-portrait')).toBe('dooh-4k-portrait');

    expect(AgentStartJobInputSchema.parse({ canvasPreset: '4k' }).canvasPreset).toBe('4k');
    expect(codeGenerator.generateAgentStartJob({ canvasPreset: '4k', clearCanvas: true, screenshotPolicy: 'none' }))
      .toContain('"uhd-4k-16x9"');
    expect(codeGenerator.generateSetCanvasSize({ preset: '4k' })).toContain('"uhd-4k-16x9"');
  });

  it('allows pinepaper_create_scene with width/height and optional items', () => {
    const parsed = CreateSceneInputSchema.parse({ name: 'uhd', width: 3840, height: 2160 });
    expect(parsed.items).toEqual([]);
    const code = codeGenerator.generateCreateScene({ name: 'uhd', width: 3840, height: 2160, items: [] });
    expect(code).toContain('app.setCanvasSize({ width: 3840, height: 2160 })');
  });

  it('supports platform "4k", resolution "4k", and scale <= 2 clamped at 3840x2160 on agent_export', () => {
    expect(AgentExportInputSchema.parse({ format: 'mp4', platform: '4k' }).platform).toBe('4k');
    expect(AgentExportInputSchema.parse({ format: 'mp4', resolution: '4k' }).resolution).toBe('4k');
    expect(AgentExportInputSchema.parse({ format: 'mp4', platform: 'youtube', scale: 2 }).scale).toBe(2);

    expect(codeGenerator.generateAgentExport({ format: 'mp4', platform: '4k' })).toContain('"width":3840,"height":2160');
    expect(codeGenerator.generateAgentExport({ format: 'mp4', resolution: '4k' })).toContain('"width":3840,"height":2160');
    expect(codeGenerator.generateAgentExport({ format: 'mp4', platform: 'youtube', scale: 2 })).toContain('"width":3840,"height":2160');
    // scale 2 on 4k clamps back to 3840x2160
    expect(codeGenerator.generateAgentExport({ format: 'mp4', platform: '4k', scale: 2 })).toContain('"width":3840,"height":2160');
  });

  it('emits per-layer / per-item / namePattern targets in pinepaper_add_filter and batch add_filter', () => {
    const parsedFilter = AddFilterInputSchema.parse({ filterType: 'blur', params: { radius: 8 }, namePattern: 'p-*' });
    expect(parsedFilter.namePattern).toBe('p-*');
    const standalone = codeGenerator.generateAddFilter('blur', { radius: 8 }, { namePattern: 'p-*', layer: 'particles' });
    expect(standalone).toContain('app.filterSystem.addFilter("blur"');
    expect(standalone).toContain('"namePattern":"p-*"');
    expect(standalone).toContain('"layer":"particles"');

    const batch = AgentBatchExecuteInputSchema.parse({
      operations: [
        { type: 'create', itemType: 'circle', position: [100, 100], properties: { radius: 20, name: 'p-0' } },
        { type: 'add_filter', filterType: 'blur', params: { radius: 8 }, itemId: '$0', namePattern: 'p-*' },
      ],
    });
    expect(batch.operations).toHaveLength(2);
    const batchCode = codeGenerator.generateAgentBatchExecute(batch);
    expect(batchCode).toContain('app.filterSystem.addFilter');
    expect(batchCode).toContain('namePattern: "p-*"');
  });

  it('raises Puppeteer protocol and governor export timeout floors above 300s', () => {
    const puppSrc = readFileSync(join(import.meta.dir, '../../browser/puppeteer-controller.ts'), 'utf8');
    const handSrc = readFileSync(join(import.meta.dir, '../../tools/handlers.ts'), 'utf8');
    expect(puppSrc).toContain('const MIN_PROTOCOL_TIMEOUT_MS = 900_000;');
    expect(handSrc).toContain('const EXPORT_GOVERNOR_DEFAULT_MS = 600_000;');
  });
});
