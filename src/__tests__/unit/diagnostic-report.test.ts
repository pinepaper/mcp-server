/**
 * Diagnostic Report Tool Tests
 *
 * Validates:
 * - Tool exists in PINEPAPER_TOOLS
 * - Schema validates correctly
 * - Tool registered in toolkit tag group
 */

import { describe, it, expect } from 'bun:test';
import { mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { handleToolCall } from '../../tools/handlers.js';
import { errorKind } from '../../utils/error-kind.js';
import { PINEPAPER_TOOLS } from '../../tools/definitions.js';
import { DiagnosticReportInputSchema } from '../../types/schemas.js';
import { TOOL_TAGS } from '../../tools/toolkits.js';

describe('pinepaper_diagnostic_report', () => {
  it('exists in PINEPAPER_TOOLS', () => {
    const tool = PINEPAPER_TOOLS.find(t => t.name === 'pinepaper_diagnostic_report');
    expect(tool).toBeDefined();
    expect(tool!.annotations?.readOnlyHint).toBe(true);
  });

  it('schema accepts empty input (all optional)', () => {
    const result = DiagnosticReportInputSchema.parse({});
    expect(result).toEqual({});
  });

  it('schema accepts all options', () => {
    const result = DiagnosticReportInputSchema.parse({
      includeMetrics: false,
      includeCanvas: true,
      metricsLimit: 50,
    });
    expect(result.includeMetrics).toBe(false);
    expect(result.includeCanvas).toBe(true);
    expect(result.metricsLimit).toBe(50);
  });

  it('schema rejects invalid metricsLimit', () => {
    expect(() => DiagnosticReportInputSchema.parse({ metricsLimit: 0 })).toThrow();
    expect(() => DiagnosticReportInputSchema.parse({ metricsLimit: 2000 })).toThrow();
  });

  it('is registered in the performance toolkit tag', () => {
    expect(TOOL_TAGS.performance).toContain('pinepaper_diagnostic_report');
  });

  // It is a file to send to someone, and it says "no user content": a refused call's message named the item it was about.
  it('holds nothing of the scene, and names the tool set in use', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'pp-report-')), was = process.env.PINEPAPER_EXPORT_DIR;
    process.env.PINEPAPER_EXPORT_DIR = dir;
    try {
      const controller = { connected: true, agentMode: true, studioUrl: 'http://127.0.0.1/', connect: async () => undefined, executeCode: async (code: string) => (code.includes('app.modifyItem(')
        ? { success: true, result: { success: false, error: 'no item Birthday poster — nothing was modified' } }
        : code.includes('recentItems') ? { success: true, result: { itemCount: 2, recentItems: [{ id: 'item_1', type: 'text' }, { id: 'birthday-poster', type: 'text' }] } } : { success: true, result: { success: true } }) };
      const options = { executeInBrowser: true, executionMode: 'puppeteer', browserController: controller, toolkit: 'map' } as never;
      await handleToolCall('pinepaper_modify_item', { itemId: 'Birthday poster', properties: { color: '#ff0000' } }, options);
      await handleToolCall('pinepaper_diagnostic_report', {}, options);
      const text = readFileSync(join(dir, readdirSync(dir).find((f) => f.startsWith('pinepaper_diagnostic_'))!), 'utf8');
      expect(text).not.toMatch(/birthday/i);
      const report = JSON.parse(text);
      expect(report.server.toolkit).toBe('map');
      expect(report.metrics.entries.filter((e: { error?: string }) => e.error).at(-1).error).toBe('not_found');
    } finally { if (was === undefined) delete process.env.PINEPAPER_EXPORT_DIR; else process.env.PINEPAPER_EXPORT_DIR = was; rmSync(dir, { recursive: true, force: true }); }
  });
  it('tells kinds of failure apart without their words', () => {
    expect(['no item x', 'app.y unavailable — the studio page is older', 'net::ERR', 'PP_TIMEOUT: z', 'width must be a number', 'boom'].map(errorKind)).toEqual(['not_found', 'studio_lacks_it', 'network', 'PP_TIMEOUT', 'refused', 'failed']);
  });
});
