import { describe, expect, it } from 'bun:test';
import { expandBatchMacros } from '../../tools/batch-macros.js';
import { inspectBatchDesignDepth } from '../../tools/craft-audit.js';
import { codeGenerator } from '../../types/code-generator.js';
import { normalizeBatchOperationNames } from '../../tools/batch-op-names.js';

describe('Macro & Codegen Contract Regressions', () => {
  it('geo_map preserves region names containing "s" (usa, americas, asia_pacific) without regex corruption', () => {
    for (const [region, expectedPreset] of [
      ['usa', 'usa'],
      ['north_america', 'americas'],
      ['asia', 'asia_pacific'],
    ] as const) {
      const js = codeGenerator.generateAgentBatchExecute({
        operations: [{ type: 'geo_map', name: 'gm', region }],
      } as never);

      // Must escape \s inside template literal so replace(/[\s-]+/g, '_') never turns 's' into '_'
      expect(js).not.toContain('.replace(/[s-]+/g');
      expect(js).toContain('.replace(/[\\s-]+/g');

      const regionMatch = js.match(/const __gp = .*?;[\s\S]*?const __preset = __presets\[__region\] \|\| __presets\.north_atlantic;/);
      expect(regionMatch).not.toBeNull();
      const resolved = new Function(`${regionMatch![0]}\nreturn { __rawRegion, __region, __preset };`)() as {
        __rawRegion: string;
        __region: string;
        __preset: { mapId: string; projection: string; fitBounds?: unknown };
      };
      expect(resolved.__region).toBe(expectedPreset);
      if (expectedPreset === 'usa') {
        expect(resolved.__preset.mapId).toBe('usa');
        expect(resolved.__preset.projection).toBe('albersUsa');
      } else {
        expect(resolved.__preset.fitBounds).not.toEqual([[-84, 24], [18, 66]]);
      }
    }
  });

  it('geo_map preserves preset projections when omitted and normalizes natural_earth to naturalEarth', () => {
    const pacificJs = codeGenerator.generateAgentBatchExecute({
      operations: [{ type: 'geo_map', name: 'gm_pac', region: 'pacific' }],
    } as never);
    const pacMatch = pacificJs.match(/const __gp = .*?;[\s\S]*?const __proj = __rawProj;/);
    expect(pacMatch).not.toBeNull();
    const pacResolved = new Function(`${pacMatch![0]}\nreturn { __proj };`)() as { __proj: string };
    expect(pacResolved.__proj).toBe('mercator');

    const natJs = codeGenerator.generateAgentBatchExecute({
      operations: [{ type: 'geo_map', name: 'gm_nat', region: 'world', projection: 'natural_earth' }],
    } as never);
    const natMatch = natJs.match(/const __gp = .*?;[\s\S]*?const __proj = __rawProj;/);
    expect(natMatch).not.toBeNull();
    const natResolved = new Function(`${natMatch![0]}\nreturn { __proj };`)() as { __proj: string };
    expect(natResolved.__proj).toBe('naturalEarth');
  });

  it('compose_graph delegates hardware_panel with shifted $N slots on group.itemIds', () => {
    const expanded = expandBatchMacros([
      {
        type: 'compose_graph',
        register: 'technical',
        components: [
          { name: 'hdr', componentType: 'header', slot: 'header', title: 'Synth Rack' },
          { name: 'hw', componentType: 'hardware_panel', slot: 'main', params: { title: 'SEQ-64', knobs: 2, pads: 16 } },
        ],
      },
    ]);

    const createsAndGroups = expanded.filter((o) => o.type === 'create' || o.type === 'group');
    const kcap0Idx = createsAndGroups.findIndex((o) => (o.properties as Record<string, unknown> | undefined)?.name === 'hw-kc-0');
    const kptr0Idx = createsAndGroups.findIndex((o) => (o.properties as Record<string, unknown> | undefined)?.name === 'hw-kptr-0');
    const kgroup0 = expanded.find((o) => o.type === 'group' && o.groupName === 'hw-kgroup-0');

    expect(kcap0Idx).toBeGreaterThanOrEqual(0);
    expect(kptr0Idx).toBeGreaterThanOrEqual(0);
    expect(kgroup0).toBeDefined();
    expect(kgroup0!.itemIds).toEqual([`$${kcap0Idx}`, `$${kptr0Idx}`]);
  });

  it('compose_graph with editorial_light register meets WCAG AA contrast across series_plot labels', () => {
    const expanded = expandBatchMacros([
      {
        type: 'compose_graph',
        register: 'editorial_light',
        margin: 48,
        gap: 24,
        components: [
          { name: 'hdr', componentType: 'header', slot: 'header', eyebrow: 'Q4 REVIEW', title: 'Platform Velocity' },
          { name: 'lat', componentType: 'kpi_tile', slot: 'left', label: 'P99 LATENCY', value: 14.2, unit: 'ms' },
          { name: 'tput', componentType: 'series_plot', slot: 'right', title: 'REQUEST RATE', xLabels: ['09:00', '12:00'], series: [{ name: 'RPS', values: [18, 68], endpointBadge: true }] },
        ],
      },
    ]);

    const report = inspectBatchDesignDepth(expanded, 4);
    expect(report.contrastIssues).toEqual([]);
    expect(report.hints.some((h) => h.startsWith('LOW_CONTRAST:'))).toBe(false);
  });

  it('compose_graph geo_stage forwards style:"editorial" and uses light ink/halo under editorial_light', () => {
    const js = codeGenerator.generateAgentBatchExecute({
      operations: [
        {
          type: 'compose_graph',
          register: 'editorial_light',
          components: [
            { name: 'hdr', componentType: 'header', slot: 'header', title: 'Pacific Corridors' },
            { name: 'geo', componentType: 'geo_stage', slot: 'main', region: 'pacific', style: 'editorial', params: { title: 'PACIFIC' } },
          ],
        },
      ],
    } as never);

    const gpLine = js.match(/const __gp = .*?;/)?.[0];
    const rawStyleLine = js.match(/const __rawStyle = .*?;/)?.[0];
    const lightLine = js.match(/const __isLightAtlas = .*?;/)?.[0];
    const inkLine = js.match(/const __inkPrimary = .*?;/)?.[0];
    const haloLine = js.match(/const __haloFill = .*?;/)?.[0];
    expect(gpLine && rawStyleLine && lightLine && inkLine && haloLine).toBeTruthy();
    const ink = new Function(`${gpLine}\n${rawStyleLine}\n${lightLine}\n${inkLine}\n${haloLine}\nreturn { __rawStyle, __inkPrimary, __haloFill };`)() as {
      __rawStyle: string;
      __inkPrimary: string;
      __haloFill: string;
    };
    expect(ink.__rawStyle).toBe('editorial');
    expect(ink.__inkPrimary).toBe('#18181b');
    expect(ink.__haloFill).toContain('250,247,242');
  });

  it('weak-model normalization recovers compose_graph component params.quote and raw expandBatchMacros honors {x,y} position', () => {
    const norm = normalizeBatchOperationNames({
      operations: [
        {
          type: 'compose_graph',
          register: 'editorial_light',
          components: [
            { componentType: 'header', slot: 'header', params: { quote: 'Header Quote' } },
          ],
        },
      ],
    });
    const comp = (norm.args.operations as Array<Record<string, unknown>>)[0].components as Array<Record<string, unknown>>;
    expect((comp[0].params as Record<string, unknown>).title).toBe('Header Quote');

    const rawExpanded = expandBatchMacros([
      {
        type: 'compose_graph',
        register: 'editorial_light',
        components: [
          { name: 'k1', componentType: 'kpi_tile', position: { x: 100, y: 200 }, width: 300, height: 180, label: 'A', value: 5 },
        ],
      },
    ]);
    const card = rawExpanded.find((o) => (o.properties as Record<string, unknown> | undefined)?.name === 'k1-card');
    expect(card?.position).toEqual({ x: 100, y: 200 });
  });
});
