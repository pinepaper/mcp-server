import { describe, it, expect } from 'bun:test';
import { expandBatchMacros, hasBatchMacros, batchPreflightView, withKeyColumns } from '../../tools/batch-macros.js';
import { compileBatchTimelines } from '../../tools/timeline.js';
import { normalizeBatchLineAliases, normalizeBatchTimelineOps, codeGenerator } from '../../types/code-generator.js';
import { CREATE_KNOWN_KEYS } from '../../tools/create-known-keys.js';
import { AgentBatchOperationSchema, AgentBatchExecuteInputSchema } from '../../types/schemas.js';
import { validateBatchVocabulary, detectBatchPropertyTypos } from '../../ontology/hints.js';
import { normalizeBatchOperationNames } from '../../tools/batch-op-names.js';
import { BATCH_OP_READS } from '../../tools/handlers.js';

describe('declarative batch macros & line/reflect normalization', () => {
  it('expands kpi_card with ring, dots, and bars while preserving initial visibility & fontFamily', () => {
    const ops = [
      {
        type: 'kpi_card',
        position: [60, 120],
        width: 360,
        height: 180,
        name: 'k-ring',
        duration: 1.4,
        params: {
          label: 'UPTIME',
          value: 99.4,
          decimals: 1,
          suffix: '%',
          badge: '+0.4%',
          fontFamily: 'Inter',
          viz: { type: 'ring', percent: 99.4 },
        },
      },
      {
        type: 'kpi_card',
        position: [440, 120],
        width: 360,
        height: 180,
        name: 'k-dots',
        params: { label: 'NODES', value: 42, viz: { type: 'dots', cols: 6, rows: 2, active: 10 } },
      },
      {
        type: 'kpi_card',
        position: [820, 120],
        width: 360,
        height: 180,
        name: 'k-bars',
        params: { label: 'THROUGHPUT', value: 84, viz: { type: 'bars', values: [20, 50, 80, 100] } },
      },
    ];
    expect(hasBatchMacros(ops)).toBe(true);
    const expanded = expandBatchMacros(ops);

    const ringArc = expanded.find((o) => o.type === 'create' && (o.properties as Record<string, unknown>)?.name === 'k-ring-ring-arc');
    expect(ringArc?.itemType).toBe('path');
    expect(ringArc?.position).toBeUndefined();
    expect((expanded.find((o) => o.type === 'create' && (o.properties as Record<string, unknown>)?.name === 'k-ring-val')?.properties as Record<string, unknown>)?.fontFamily).toBe('Inter');

    const dots = expanded.filter((o) => o.type === 'create' && String((o.properties as Record<string, unknown>)?.name).startsWith('k-dots-dot-'));
    expect(dots).toHaveLength(12);
    for (const d of dots) {
      expect((d.properties as Record<string, unknown>)?.opacity).toBe(0);
    }

    const bar3 = expanded.find((o) => o.type === 'create' && (o.properties as Record<string, unknown>)?.name === 'k-bars-bar-3');
    expect((bar3?.properties as Record<string, unknown>)?.scaleY).toBe(0.02);
    expect((bar3?.properties as Record<string, unknown>)?.opacity).toBe(0);
    expect((bar3?.position as { y: number })?.y).toBe(280);
  });

  it('expands chart without overwriting path segments position and clamps endpointBadge above top padding', () => {
    const expanded = expandBatchMacros([
      {
        type: 'chart',
        position: [60, 330],
        width: 760,
        height: 320,
        name: 'c1',
        duration: 1.5,
        params: {
          title: 'Latency',
          xLabels: ['T0', 'T1', 'T2'],
          yUnit: 'ms',
          fontFamily: 'Inter',
          series: [
            { name: 'Baseline', values: [10, 20, 30], color: '#64748b', dashed: true },
            { name: 'Live', values: [12, 28, 30], color: '#22d3ee', fill: true, endpointBadge: '30ms' },
          ],
        },
      },
    ]);

    const line0 = expanded.find((o) => o.type === 'create' && (o.properties as Record<string, unknown>)?.name === 'c1-line-0');
    const area1 = expanded.find((o) => o.type === 'create' && (o.properties as Record<string, unknown>)?.name === 'c1-area-1');
    const line1 = expanded.find((o) => o.type === 'create' && (o.properties as Record<string, unknown>)?.name === 'c1-line-1');
    expect(line0?.position).toBeUndefined();
    expect(area1?.position).toBeUndefined();
    expect(line1?.position).toBeUndefined();
    expect((line0?.properties as Record<string, unknown>)?.dashArray).toEqual([6, 6]);

    // py = 330 + 56 = 386 -> pillY clamped >= 388
    const pill1 = expanded.find((o) => o.type === 'create' && (o.properties as Record<string, unknown>)?.name === 'c1-pill-1');
    expect((pill1?.position as { y: number })?.y).toBeGreaterThanOrEqual(388);
  });

  it('expands wordmark watch_dial, lens, and rings with hidden initial second-hand & hub', () => {
    const expanded = expandBatchMacros([
      {
        type: 'wordmark',
        position: [640, 360],
        name: 'wm',
        duration: 2.0,
        params: { text: 'KRONO', fontSize: 96, replaceChar: 'O', emblem: 'watch_dial', eyebrow: 'STUDIO', tagline: 'SWISS' },
      },
      {
        type: 'wordmark',
        position: [640, 500],
        name: 'wm-lens',
        params: { text: 'OPTIC', replaceChar: 'O', emblem: 'lens' },
      },
      {
        type: 'wordmark',
        position: [640, 620],
        name: 'wm-rings',
        params: { text: 'ORBIT', replaceChar: 'O', emblem: 'rings' },
      },
    ]);

    const secNeedle = expanded.find((o) => o.type === 'create' && (o.properties as Record<string, unknown>)?.name === 'wm-sec-needle');
    const hub = expanded.find((o) => o.type === 'create' && (o.properties as Record<string, unknown>)?.name === 'wm-hub');
    const secGroup = expanded.find((o) => o.type === 'group');
    expect(secNeedle?.position).toBeUndefined();
    expect((secNeedle?.properties as Record<string, unknown>)?.opacity).toBe(0);
    expect((hub?.properties as Record<string, unknown>)?.opacity).toBe(0);
    expect(secGroup).toBeUndefined();
    expect(expanded.some((o) => o.type === 'create' && (o.properties as Record<string, unknown>)?.name === 'wm-lens-lens-inner')).toBe(true);
    expect(expanded.some((o) => o.type === 'create' && (o.properties as Record<string, unknown>)?.name === 'wm-rings-ring-1')).toBe(true);
  });

  it('expands wordmark beats with hard-cut bg/text windows and auto-shifts hero lockup start time', () => {
    const expanded = expandBatchMacros([
      {
        type: 'wordmark',
        position: [640, 360],
        name: 'krono',
        duration: 2.0,
        params: {
          text: 'KRONO',
          fontSize: 96,
          replaceChar: 'O',
          emblem: 'watch_dial',
          beats: [
            { text: 'BRASS', subtext: '01 · ZURICH', bg: '#7c2d12', duration: 0.5 },
            { text: 'LENS', bg: '#0f172a', duration: 0.5 },
          ],
        },
      },
    ]);

    const b0Bg = expanded.find((o) => o.type === 'create' && (o.properties as Record<string, unknown>)?.name === 'krono-b0-bg');
    const b1Txt = expanded.find((o) => o.type === 'create' && (o.properties as Record<string, unknown>)?.name === 'krono-b1-txt');
    const b1Kf = expanded.find((o) => o.type === 'keyframe_animate' && o.itemId === '$4');
    const heroK = expanded.find((o) => o.type === 'keyframe_animate' && o.itemId === '$5');
    expect((b0Bg?.properties as Record<string, unknown>)?.opacity).toBe(1);
    expect((b1Txt?.properties as Record<string, unknown>)?.opacity).toBe(0);
    expect((b1Kf?.keyframes as Array<{ time: number }>)[0]?.time).toBe(0.498);
    // Two 0.5s beats -> hero lockup auto-starts at 1.05s
    expect((heroK?.keyframes as Array<{ time: number }>)[0]?.time).toBe(1.05);
  });

  it('normalizes SVG line {x1,y1,x2,y2} into from/to and recognizes reflect/waterReflect keys', () => {
    const normalized = normalizeBatchLineAliases([
      { type: 'create', itemType: 'line', properties: { x1: 10, y1: 20, x2: 110, y2: 120, strokeColor: '#fff' } },
      { type: 'create', itemType: 'line', properties: { from: [0, 0], to: [50, 50] } },
    ]);
    expect((normalized[0]!.properties as Record<string, unknown>)).toEqual({
      from: [10, 20],
      to: [110, 120],
      strokeColor: '#fff',
    });
    expect((normalized[1]!.properties as Record<string, unknown>)).toEqual({
      from: [0, 0],
      to: [50, 50],
    });
    expect(CREATE_KNOWN_KEYS.has('reflect')).toBe(true);
    expect(CREATE_KNOWN_KEYS.has('waterReflect')).toBe(true);
  });

  it('expands ridge_layer with aerial gradient, snow rim, compound trees pathData, mist drift, and reflect', () => {
    const ops = [
      {
        type: 'ridge_layer',
        name: 'ridge-mid',
        duration: 4,
        params: {
          baseY: 460,
          peaks: [[0, 340], [380, 240], [820, 275], [1280, 330]],
          crestColor: '#2d3a54',
          mistColor: '#9fb4c7',
          snowColor: '#e2e8f0',
          trees: { count: 18, color: '#1a2335', height: 22 },
          reflect: { horizonY: 460, opacity: 0.28, scaleY: -0.5 },
          driftX: 30,
        },
      },
    ];
    expect(hasBatchMacros(ops)).toBe(true);
    const expanded = expandBatchMacros(ops);
    const poly = expanded.find((o) => o.type === 'create' && (o.properties as Record<string, unknown>)?.name === 'ridge-mid-poly');
    const snow = expanded.find((o) => o.type === 'create' && (o.properties as Record<string, unknown>)?.name === 'ridge-mid-snow');
    const trees = expanded.find((o) => o.type === 'create' && (o.properties as Record<string, unknown>)?.name === 'ridge-mid-trees');
    const mist = expanded.find((o) => o.type === 'create' && (o.properties as Record<string, unknown>)?.name === 'ridge-mid-mist');

    expect(poly?.position).toBeUndefined();
    expect((poly?.properties as Record<string, unknown>)?.fillColor).toBe('linear(180deg, #2d3a54, #9fb4c7)');
    expect((poly?.properties as Record<string, unknown>)?.reflect).toEqual({ horizonY: 460, opacity: 0.28, scaleY: -0.5 });
    expect(snow?.position).toBeUndefined();
    expect((snow?.properties as Record<string, unknown>)?.pathData).toContain('M ');
    expect((snow?.properties as Record<string, unknown>)?.strokeWidth).toBe(0);
    expect((trees?.properties as Record<string, unknown>)?.pathData).toContain('M ');
    expect((trees?.properties as Record<string, unknown>)?.reflect).toEqual({ horizonY: 460, opacity: 0.28, scaleY: -0.5 });
    expect((mist?.properties as Record<string, unknown>)?.fillColor).toContain('rgba(159,180,199,');
  });

  it('skips ridge_layer trees over open water (yAtX >= baseY - 12) and clamps kpi_card/chart settle durations', () => {
    const ridgeBay = expandBatchMacros([
      {
        type: 'ridge_layer',
        name: 'fjord',
        params: {
          baseY: 460,
          peaks: [[0, 320], [200, 220], [500, 460], [800, 460], [1080, 210], [1280, 330]],
          crestColor: '#2d3a54',
          mistColor: '#9fb4c7',
          snowColor: '#f8fafc',
          trees: { count: 24, color: '#0f172a' },
        },
      },
    ]);
    const treeOp = ridgeBay.find((o) => (o.properties as Record<string, unknown> | undefined)?.name === 'fjord-trees');
    const pathData = String((treeOp?.properties as Record<string, unknown>)?.pathData ?? '');
    const apexMatches = [...pathData.matchAll(/M (\d+(?:\.\d+)?) /g)].map((m) => Number(m[1]));
    expect(apexMatches.length).toBeGreaterThan(0);
    // Open water gap from x=500..800 has zero floating trees
    expect(apexMatches.every((x) => x < 500 || x > 800)).toBe(true);

    const kpiLong = expandBatchMacros([
      { type: 'kpi_card', position: [60, 120], name: 'k_slow', duration: 4, params: { label: 'PWR', value: 2.94 } },
      { type: 'chart', position: [60, 330], name: 'c_slow', duration: 4, params: { title: 'T', series: [{ name: 'A', values: [1, 3] }] } },
    ]);
    const kVal = kpiLong.find((o) => (o.properties as Record<string, unknown> | undefined)?.name === 'k_slow-val');
    expect(((kVal?.properties as Record<string, unknown>)?.counter as Record<string, unknown>)?.duration).toBeLessThanOrEqual(1.8);
    const cLine = kpiLong.find((o) => o.type === 'keyframe_animate' && String((kpiLong.filter((c) => c.type === 'create')[Number(String(o.itemId).slice(1))]?.properties as Record<string, unknown> | undefined)?.name) === 'c_slow-line-0');
    const cTimes = ((cLine as Record<string, unknown>).keyframes as Array<{ time: number }>).map((k) => k.time);
    expect(Math.max(...cTimes)).toBeLessThanOrEqual(2.25);
  });

  it('bridges timeline tweens referencing kpi_card/chart/wordmark macro names without rollback', () => {
    const ops = [
      { type: 'kpi_card', position: [60, 120], width: 360, height: 180, name: 'k1', params: { label: 'PWR', value: 2.94, delta: '+61%', viz: { type: 'sparkline', values: [1.8, 2.2, 2.94] } } },
      { type: 'kpi_card', position: [450, 120], width: 360, height: 180, name: 'k2', params: { label: 'INV', value: 512, viz: { type: 'progress', active: 512, total: 520, label: '98.5% avail' } } },
      { type: 'create', itemType: 'text', position: { x: 60, y: 40 }, properties: { name: 'hdr', content: 'FLEET', opacity: 0 } },
      { type: 'timeline', tweens: [{ to: ['k1', 'k2'], from: { opacity: 0 }, vars: { opacity: 1 }, stagger: 0.2, at: 0.1 }, { to: 'hdr', from: { opacity: 0 }, vars: { opacity: 1 }, duration: 0.4, at: 0 }] },
    ];
    const expanded = expandBatchMacros(ops);
    const tl = compileBatchTimelines(expanded as ReadonlyArray<Record<string, unknown>>);
    expect(tl.errors).toEqual([]);
    const creates = expanded.filter((o) => o.type === 'create');
    const k2CardKf = expanded.find((o) => o.type === 'keyframe_animate' && ((creates[Number(String(o.itemId).slice(1))] as Record<string, unknown> | undefined)?.properties as Record<string, unknown> | undefined)?.name === 'k2-card');
    expect(k2CardKf).toBeDefined();
    const k2Times = ((k2CardKf as Record<string, unknown>).keyframes as Array<{ time: number }>).map((k) => k.time);
    expect(k2Times[0]).toBe(0);
    expect(k2Times[1]).toBeCloseTo(0.3, 2);
    expect(k2Times[k2Times.length - 1]).toBeCloseTo(0.6, 2);
    expect(expanded.some((o) => (o.properties as Record<string, unknown> | undefined)?.name === 'k1-spark-line')).toBe(true);
    expect(expanded.some((o) => (o.properties as Record<string, unknown> | undefined)?.name === 'k2-prog-fill')).toBe(true);
    const k1Badge = expanded.find((o) => (o.properties as Record<string, unknown> | undefined)?.name === 'k1-badge-txt');
    expect((k1Badge?.properties as Record<string, unknown>)?.color).toBe('#10b981');
  });

  it('expands editorial wordmark with stacked lockup, optical rings, trimEnd rule, and animated beat 0', () => {
    const ops = [
      {
        type: 'wordmark',
        position: [100, 220],
        name: 'wm_ed',
        params: {
          layout: 'editorial',
          eyebrow: 'GENEVE',
          text: 'MAISON SOLIS',
          fontSize: 80,
          color: '#f8fafc',
          accentColor: '#f59e0b',
          tagline: 'BRONZE · PRISM',
          beats: [{ text: 'PRISM', bg: '#0f172a', duration: 0.5 }],
        },
      },
    ];
    const expanded = expandBatchMacros(ops);
    expect(expanded.some((o) => (o.properties as Record<string, unknown> | undefined)?.name === 'wm_ed-ed-line-0')).toBe(true);
    expect(expanded.some((o) => (o.properties as Record<string, unknown> | undefined)?.name === 'wm_ed-ed-line-1')).toBe(true);
    expect(expanded.some((o) => (o.properties as Record<string, unknown> | undefined)?.name === 'wm_ed-ed-ring-0')).toBe(true);
    const b0 = expanded.find((o) => (o.properties as Record<string, unknown> | undefined)?.name === 'wm_ed-b0-txt');
    expect((b0?.properties as Record<string, unknown>)?.opacity).toBe(0);
    const rule = expanded.find((o) => (o.properties as Record<string, unknown> | undefined)?.name === 'wm_ed-rule');
    // The rule draws on from its first key; trimEnd is not set on create, where the studio does not read it.
    expect((rule?.properties as Record<string, unknown>)?.trimEnd).toBeUndefined();
    const ruleIdx = expanded.indexOf(rule!);
    const ruleKeys = expanded[ruleIdx + 1] as { type: string; keyframes: Array<{ properties: Record<string, unknown> }> };
    expect(ruleKeys.type).toBe('keyframe_animate');
    expect(ruleKeys.keyframes[0]!.properties.trimEnd).toBe(0);
    expect(expanded.some((o) => (o.properties as Record<string, unknown> | undefined)?.name === 'wm_ed-ed-seal')).toBe(true);
    expect(expanded.some((o) => (o.properties as Record<string, unknown> | undefined)?.name === 'wm_ed-ed-arc')).toBe(true);
    expect(expanded.some((o) => (o.properties as Record<string, unknown> | undefined)?.name === 'wm_ed-ed-frame-top')).toBe(true);

    // Light-background dark ink theme must produce dark ink contrast rules/rings instead of white
    const lightEd = expandBatchMacros([
      { type: 'wordmark', position: [104, 240], name: 'wm_lt', params: { layout: 'editorial', text: 'ATELIER NORDIK', color: '#1a1815', accentColor: '#b94a2c' } },
    ]);
    const ltFrame = lightEd.find((o) => (o.properties as Record<string, unknown> | undefined)?.name === 'wm_lt-ed-frame-top');
    expect(String((ltFrame?.properties as Record<string, unknown>)?.strokeColor)).toContain('18,20,26');

    // ridge_layer facets must never extend vertically below adjacent valley nr[1]
    const fBay = expandBatchMacros([
      { type: 'ridge_layer', name: 'dol', params: { baseY: 460, peaks: [[0, 340], [320, 180], [640, 310], [960, 190], [1280, 330]], crestColor: '#2d3a54', mistColor: '#9fb4c7' } },
    ]);
    const facetsOp = fBay.find((o) => (o.properties as Record<string, unknown> | undefined)?.name === 'dol-facets');
    const yVals = [...String((facetsOp?.properties as Record<string, unknown>)?.pathData ?? '').matchAll(/(\d+(?:\.\d+)?) (\d+(?:\.\d+)?)/g)].map((m) => Number(m[2]));
    expect(yVals.length).toBeGreaterThan(0);
    expect(Math.max(...yVals)).toBeLessThanOrEqual(330);

    // wordmark alongside kpi_card/chart must collapse to compact top-left dashboard header with zero optical rings/beats
    const dashGuarded = expandBatchMacros([
      { type: 'wordmark', position: [640, 120], name: 'wm_d', params: { layout: 'editorial', eyebrow: 'TELEMETRY', text: 'OCEAN GLIDER', fontSize: 64, tagline: 'SUBSEA', beats: [{ text: 'X', bg: '#000', duration: 0.4 }] } },
      { type: 'kpi_card', position: [60, 140], width: 360, height: 160, name: 'k1', params: { label: 'A', value: 10 } },
    ]);
    expect(dashGuarded.some((o) => (o.properties as Record<string, unknown> | undefined)?.name === 'wm_d-ed-seal')).toBe(false);
    expect(dashGuarded.some((o) => (o.properties as Record<string, unknown> | undefined)?.name === 'wm_d-ed-ring-0')).toBe(false);
    expect(dashGuarded.some((o) => (o.properties as Record<string, unknown> | undefined)?.name === 'wm_d-ed-frame-top')).toBe(false);
    expect(dashGuarded.some((o) => (o.properties as Record<string, unknown> | undefined)?.name === 'wm_d-ed-bar')).toBe(false);
    const dashTitle = dashGuarded.find((o) => (o.properties as Record<string, unknown> | undefined)?.name === 'wm_d-title');
    expect(Number((dashTitle?.properties as Record<string, unknown>)?.fontSize)).toBeLessThanOrEqual(32);

    // wordmark alongside ridge_layer must omit optical seal/rings/arcs/crosshairs/framing rules and beat cards
    const scenicGuarded = expandBatchMacros([
      { type: 'ridge_layer', name: 'r1', params: { baseY: 460, peaks: [[0, 340], [640, 220], [1280, 330]], crestColor: '#1e293b', mistColor: '#94a3b8' } },
      { type: 'wordmark', position: [104, 120], name: 'wm_s', params: { layout: 'editorial', text: 'PATAGONIA', beats: [{ text: 'X', bg: '#000', duration: 0.4 }] } },
    ]);
    expect(scenicGuarded.some((o) => (o.properties as Record<string, unknown> | undefined)?.name === 'wm_s-ed-seal')).toBe(false);
    expect(scenicGuarded.some((o) => (o.properties as Record<string, unknown> | undefined)?.name === 'wm_s-ed-ring-0')).toBe(false);
    expect(scenicGuarded.some((o) => (o.properties as Record<string, unknown> | undefined)?.name === 'wm_s-ed-arc')).toBe(false);
    expect(scenicGuarded.some((o) => (o.properties as Record<string, unknown> | undefined)?.name === 'wm_s-ed-cross-h')).toBe(false);
    expect(scenicGuarded.some((o) => (o.properties as Record<string, unknown> | undefined)?.name === 'wm_s-ed-frame-top')).toBe(false);
    expect(scenicGuarded.some((o) => (o.properties as Record<string, unknown> | undefined)?.name === 'wm_s-b0-txt')).toBe(false);
  });

  it('expands flow_diagram with cards, arrowheads, packet pulse, and reconciles with timeline & wordmark guard', () => {
    const ops = [
      {
        type: 'flow_diagram',
        position: [60, 120],
        width: 1160,
        height: 480,
        name: 'fd',
        params: {
          eyebrow: 'ARCHITECTURE',
          title: 'ZERO-TRUST PIPELINE',
          nodes: [
            { label: 'EDGE WAF', sub: 'TLS Filter', color: '#22d3ee' },
            { label: 'JWT AUTH', sub: 'RS256 Verify', color: '#38bdf8' },
            { label: 'RATE LIMIT', sub: 'Token Bucket', color: '#a78bfa' },
            { label: 'ORIGIN PODS', sub: 'gRPC Mesh', color: '#34d399' },
          ],
        },
      },
      { type: 'wordmark', position: [640, 100], name: 'wm_f', params: { layout: 'editorial', text: 'FLOW', beats: [{ text: 'X', duration: 0.4 }] } },
      { type: 'timeline', tweens: [{ to: 'fd', from: { opacity: 0 }, vars: { opacity: 1 }, at: 0.2 }] },
    ];
    expect(hasBatchMacros(ops)).toBe(true);
    const expanded = expandBatchMacros(ops);
    const creates = expanded.filter((o) => o.type === 'create');
    const nameOf = (o: Record<string, unknown>) => String((o.properties as Record<string, unknown> | undefined)?.name ?? '');

    expect(creates.some((o) => nameOf(o) === 'fd-grid')).toBe(true);
    for (let i = 0; i < 4; i++) {
      expect(creates.some((o) => nameOf(o) === `fd-card-${i}`)).toBe(true);
      expect(creates.some((o) => nameOf(o) === `fd-hl-${i}`)).toBe(true);
    }
    for (let i = 0; i < 3; i++) {
      expect(creates.some((o) => nameOf(o) === `fd-conn-${i}`)).toBe(true);
      const arr = creates.find((o) => nameOf(o) === `fd-arr-${i}`);
      expect(String((arr?.properties as Record<string, unknown>)?.pathData)).toContain(' Z');
    }
    expect(creates.some((o) => nameOf(o) === 'fd-pulse')).toBe(true);
    // wordmark collapses alongside flow_diagram without stamping rings/beats
    expect(creates.some((o) => nameOf(o) === 'wm_f-ed-seal')).toBe(false);
    expect(creates.some((o) => nameOf(o) === 'wm_f-b0-txt')).toBe(false);
    expect(compileBatchTimelines(expanded as ReadonlyArray<Record<string, unknown>>).errors).toEqual([]);
  });

  it('expands ridge_layer reed biome and articulated flamingo fauna with water reflections and glide motion', () => {
    const expanded = expandBatchMacros([
      {
        type: 'ridge_layer',
        name: 'sal',
        params: {
          baseY: 470,
          peaks: [[0, 340], [320, 220], [640, 468], [960, 210], [1280, 330]],
          crestColor: '#3b2434',
          mistColor: '#f59e8b',
          biome: 'reed',
          fauna: { type: 'flamingo', count: 3 },
          reflect: { horizonY: 470, opacity: 0.28, scaleY: 0.55 },
        },
      },
    ]);
    const creates = expanded.filter((o) => o.type === 'create');
    const trees = creates.find((o) => (o.properties as Record<string, unknown> | undefined)?.name === 'sal-trees');
    expect(String((trees?.properties as Record<string, unknown>)?.pathData)).toContain(' Q ');
    for (let fi = 0; fi < 3; fi++) {
      const body = creates.find((o) => (o.properties as Record<string, unknown> | undefined)?.name === `sal-fauna-${fi}-body`);
      const wing = creates.find((o) => (o.properties as Record<string, unknown> | undefined)?.name === `sal-fauna-${fi}-wing`);
      expect(body).toBeDefined();
      expect(wing).toBeDefined();
      expect((wing?.properties as Record<string, unknown>)?.flap).toBeDefined();
      expect((wing?.properties as Record<string, unknown>)?.reflect).toEqual({ horizonY: 470, opacity: 0.28, scaleY: 0.55 });
    }
    expect(expanded.filter((o) => o.type === 'keyframe_animate').length).toBeGreaterThanOrEqual(6);
  });

  it('infers decimals and unit suffix on kpi_card and anchors bell-curve peakBadge on chart peak', () => {
    const expanded = expandBatchMacros([
      {
        type: 'kpi_card',
        position: [60, 100],
        name: 'solar',
        params: { label: 'Solar Output', value: 84.6, unit: 'MW', delta: '+22%' },
      },
      {
        type: 'chart',
        position: [60, 320],
        width: 1160,
        height: 360,
        name: 'grid',
        params: {
          title: 'Generation vs Demand',
          xLabels: ['6a', '12p', '8p'],
          series: [{ name: 'Generation', values: [4, 84.6, 5], color: '#f59e0b', fill: true, endpointBadge: '84.6 MW' }],
        },
      },
    ]);
    const valOp = expanded.find((o) => (o.properties as Record<string, unknown> | undefined)?.name === 'solar-val');
    const valProps = (valOp?.properties ?? {}) as Record<string, any>;
    expect(valProps.content).toBe('84.6 MW');
    expect(valProps.counter?.decimals).toBe(1);
    expect(valProps.counter?.suffix).toBe(' MW');

    // Generation curve peaks at middle index 1 (84.6) while end index drops to 5 -> dot anchors above middle, not right edge
    const dotOp = expanded.find((o) => (o.properties as Record<string, unknown> | undefined)?.name === 'grid-dot-0');
    const dotPos = dotOp?.position as { x: number; y: number } | undefined;
    expect(dotPos).toBeDefined();
    expect(dotPos!.x).toBeLessThan(900);
    expect(dotPos!.y).toBeLessThan(460);
  });

  it('supports progress value/0..1 fraction, sparkline data alias, inherited chart bg, and ridge_layer cabins', () => {
    const dashOps = expandBatchMacros([
      {
        type: 'kpi_card',
        position: [60, 120],
        width: 350,
        height: 160,
        name: 'bat',
        params: { label: 'Battery', value: 92, unit: '%', bg: '#22140d', viz: { type: 'progress', value: 0.92 } },
      },
      {
        type: 'kpi_card',
        position: [440, 120],
        width: 350,
        height: 160,
        name: 'homes',
        params: { label: 'Homes', value: 41200, bg: '#22140d', viz: { type: 'sparkline', data: [10, 25, 41.2] } },
      },
      {
        type: 'chart',
        position: [60, 310],
        width: 1160,
        height: 300,
        name: 'c1',
        params: { title: 'Load', xLabels: ['6a', '12p'], series: [{ name: 'Gen', data: [10, 84.6], color: '#f59e0b' }] },
      },
    ]);
    const progFill = dashOps.find((o) => (o.properties as Record<string, unknown> | undefined)?.name === 'bat-prog-fill');
    const progTrack = dashOps.find((o) => (o.properties as Record<string, unknown> | undefined)?.name === 'bat-prog-track');
    const fillX2 = ((progFill?.properties as Record<string, unknown>)?.to as number[])[0]!;
    const trackX1 = ((progTrack?.properties as Record<string, unknown>)?.from as number[])[0]!;
    const trackX2 = ((progTrack?.properties as Record<string, unknown>)?.to as number[])[0]!;
    expect((fillX2 - trackX1) / (trackX2 - trackX1)).toBeCloseTo(0.92, 1);

    expect(dashOps.some((o) => (o.properties as Record<string, unknown> | undefined)?.name === 'homes-spark-line')).toBe(true);
    const chartCard = dashOps.find((o) => (o.properties as Record<string, unknown> | undefined)?.name === 'c1-card');
    expect((chartCard?.properties as Record<string, unknown> | undefined)?.fillColor).toBe('#22140d');

    const fjordOps = expandBatchMacros([
      {
        type: 'ridge_layer',
        name: 'fj',
        params: {
          baseY: 475,
          peaks: [[0, 380], [640, 310], [1280, 390]],
          cabins: { count: 3 },
        },
      },
    ]);
    const names = fjordOps.map((o) => (o.properties as Record<string, unknown> | undefined)?.name).filter(Boolean);
    expect(names).toContain('fj-cab-0-wall');
    expect(names).toContain('fj-cab-0-roof');
    expect(names).toContain('fj-cab-0-win-0');
    expect(names).toContain('fj-cab-2-roof');
  });
});

describe('shader items', () => {
  it('refuse a name the studio does not draw, and name the ones it does', async () => {
    const { codeGenerator, SHADER_ITEM_NAMES } = await import('../../types/code-generator.js');
    const code = codeGenerator.generateCreateItem({ itemType: 'shader', position: { x: 0, y: 0 }, properties: { shader: 'plasma_unknown' } } as never);
    expect(code).toContain('success: false');
    expect(code).toContain('plasma_unknown');
    expect(code).toContain('is not one the studio draws');
    for (const n of ['water', 'liquid_metal', 'heatmap', 'gem_smoke', 'room', 'raymarched_room', 'ray_marched_room', 'sunbeams', 'wave_field', 'light_cone', 'light_ray']) expect(SHADER_ITEM_NAMES).toContain(n);
    expect(SHADER_ITEM_NAMES).toHaveLength(11);
    const ok = codeGenerator.generateCreateItem({ itemType: 'shader', position: { x: 0, y: 0 }, properties: { shader: 'water' } } as never);
    expect(ok).toContain("app.create('rectangle'");
    const okWave = codeGenerator.generateCreateItem({ itemType: 'shader', position: { x: 0, y: 0 }, properties: { shader: 'wave_field' } } as never);
    expect(okWave).toContain("app.create('rectangle'");
    const okSun = codeGenerator.generateCreateItem({ itemType: 'shader', position: { x: 0, y: 0 }, properties: { shader: 'sunbeams' } } as never);
    expect(okSun).toContain("app.create('rectangle'");
    const okCone = codeGenerator.generateCreateItem({ itemType: 'shader', position: { x: 0, y: 0 }, properties: { shader: 'light_cone', angle: 35, spread: 22 } } as never);
    expect(okCone).toContain("app.create('rectangle'");
    expect(okCone).toContain('"shader":"light_cone"');
    expect(okCone).toContain('"shaderAngle":35');
    expect(okCone).toContain('"shaderSpread":22');
  });
});

describe('macro input limits', () => {
  const chart = (params: Record<string, unknown>) => expandBatchMacros([{ type: 'chart', name: 'c', params } as never]);
  it('refuses a series that is not an object, by its index, instead of throwing a TypeError', () => {
    expect(() => chart({ series: [null] })).toThrow('series[0] is null');
    expect(() => chart({ series: [{ values: [1, 2] }, 3] })).toThrow('series[1] is number');
  });
  it('refuses inputs that would expand into thousands of ops, naming the limit', () => {
    expect(() => chart({ series: [{ values: Array.from({ length: 201 }, () => 1) }] })).toThrow('up to 200 per series');
    expect(() => chart({ xLabels: Array.from({ length: 61 }, (_, i) => String(i)), series: [{ values: [1, 2] }] })).toThrow('up to 60');
    expect(() => expandBatchMacros([{ type: 'wordmark', params: { text: 'x'.repeat(61) } } as never])).toThrow('up to 60');
    expect(() => expandBatchMacros([{ type: 'kpi_card', params: { value: 1, viz: { type: 'bars', values: Array.from({ length: 201 }, () => 1) } } } as never])).toThrow('up to 200');
  });
  it('labels endpointBadge: true with the last value, not the word true', () => {
    const ops = chart({ yUnit: 'k', series: [{ values: [42, 94], endpointBadge: true }] });
    const texts = ops.filter((o) => (o as { itemType?: string }).itemType === 'text').map((o) => String((o.properties as Record<string, unknown>).content));
    expect(texts).not.toContain('true');
    expect(texts.some((t) => t.startsWith('94') && t.endsWith('k'))).toBe(true);
  });
});

describe('a wordmark beside dashboard cards', () => {
  const kpi = { type: 'kpi_card', position: [60, 60], name: 'k', params: { value: 1 } };
  it('becomes the top-band header when it has no position', () => {
    const ops = expandBatchMacros([kpi, { type: 'wordmark', name: 'w', params: { text: 'ORBIT' } }] as never);
    expect(ops.some((o) => String((o as { _step?: unknown })._step).endsWith('dash-title'))).toBe(true);
  });
  it('draws where it was placed when the position is below the header band', () => {
    const ops = expandBatchMacros([kpi, { type: 'wordmark', position: [1050, 360], name: 'w', params: { text: 'ORBIT' } }] as never);
    expect(ops.some((o) => String((o as { _step?: unknown })._step).endsWith('dash-title'))).toBe(false);
  });
});

describe('a timeline refusal after macros expand', () => {
  it('says the paths count expanded operations and names the macro an operation came from', async () => {
    const { handleToolCall } = await import('../../tools/handlers.js');
    const res = await handleToolCall('pinepaper_agent_batch_execute', {
      operations: [
        { type: 'kpi_card', name: 'k', params: { value: 3 } },
        { type: 'timeline', tweens: [{ target: '$2', to: { opacity: 0.5 } }] },
      ],
    }, { executionMode: 'code' } as never);
    expect(res.isError).toBe(true);
    const text = (res.content[0] as { text: string }).text;
    expect(text).toContain('Paths count the');
    expect(text).toContain('"from"');
  });
});

describe('create_many lines', () => {
  it('take endpoints without a position, as a single create does', () => {
    const [op] = expandBatchMacros([{ type: 'create_many', itemType: 'line', properties: { strokeColor: '#fff' }, items: [{ x1: 0, y1: 0, x2: 100, y2: 50 }] }] as never);
    expect(op).toMatchObject({ type: 'create', itemType: 'line', properties: { x1: 0, x2: 100 } });
    expect((op as { position?: unknown }).position).toBeUndefined();
    expect(() => expandBatchMacros([{ type: 'create_many', itemType: 'circle', items: [{ x1: 0 }] }] as never)).toThrow();
  });
  it('are normalised to from / to before the preflight reads them', () => {
    const [op] = normalizeBatchLineAliases([{ type: 'create_many', itemType: 'line', items: [{ x1: 0, y1: 0, x2: 100, y2: 50 }] }]);
    expect((op as { items: unknown[] }).items[0]).toEqual({ from: [0, 0], to: [100, 50] });
  });
});

describe('O+G parametric macros (parametric_plot, hud_meter, ui_transition, hardware_panel)', () => {
  const cases = [
    {
      name: 'parametric_plot',
      op: {
        type: 'parametric_plot',
        position: [60, 80],
        width: 1160,
        height: 560,
        name: 'osc',
        params: {
          title: 'Damped Harmonic Oscillator',
          subtitle: 'x(t) = e^(-gamma*t) cos(omega*t)',
          preset: 'damped_oscillator',
          tracer: true,
          coupled: { type: 'spring_mass', label: 'm', showEquilibrium: true, readout: true },
        },
      },
    },
    {
      name: 'hud_meter',
      op: {
        type: 'hud_meter',
        position: [160, 120],
        width: 960,
        height: 480,
        name: 'hud',
        params: {
          label: 'EXPERIENCE',
          valueLabel: '4200 / 4200 XP',
          headline: 'LEVEL 42',
          badge: 'COMBO x12',
          fromPercent: 10,
          percent: 100,
          burst: { count: 24, shape: 'mixed', ring: true },
        },
      },
    },
    {
      name: 'ui_transition',
      op: {
        type: 'ui_transition',
        position: [180, 100],
        width: 920,
        height: 520,
        name: 'split',
        params: {
          mode: 'shared_axis_x',
          switchAt: 1.6,
          fromCard: {
            title: 'Expenses',
            subtitle: 'Dinner · 3 people',
            rows: [{ label: 'Ramen & Broth', value: '$54.00' }, { label: 'Matcha Tea', value: '$18.33' }],
            cta: 'Split expenses',
          },
          toCard: {
            title: 'Split confirmed',
            badge: '$104.33 total',
            rows: [{ label: 'Alex', value: '$34.78' }, { label: 'Sam', value: '$34.78' }, { label: 'Jordan', value: '$34.77' }],
            checkRing: true,
          },
        },
      },
    },
    {
      name: 'hardware_panel',
      op: {
        type: 'hardware_panel',
        position: [210, 170],
        width: 860,
        height: 360,
        name: 'modula',
        params: {
          title: 'MODULA-8',
          subtitle: 'MODULAR DESKTOP SYNTHESIZER',
          finish: 'brushed_silver',
          display: { type: 'spectrum', bars: 14 },
          knobs: 5,
          pads: { rows: 2, cols: 8 },
        },
      },
    },
  ];

  it('parse cleanly, expand with valid engine vocabulary, and start every animated track at t=0', () => {
    for (const c of cases) {
      expect(hasBatchMacros([c.op])).toBe(true);
      expect(() => AgentBatchOperationSchema.parse(c.op)).not.toThrow();
      const expanded = expandBatchMacros([c.op] as never);
      expect(expanded.length).toBeGreaterThan(5);
      expect(validateBatchVocabulary(expanded), c.name).toEqual([]);
      expect(detectBatchPropertyTypos(expanded), c.name).toEqual([]);

      const creates = expanded.filter((o) => o.type === 'create');
      for (const cr of creates) {
        const props = (cr.properties ?? {}) as Record<string, unknown>;
        for (const k of Object.keys(props)) {
          expect(CREATE_KNOWN_KEYS.has(k), `${c.name} unknown prop ${k}`).toBe(true);
        }
      }
      const anims = expanded.filter((o) => o.type === 'keyframe_animate');
      expect(anims.length, c.name).toBeGreaterThan(0);
      for (const a of anims) {
        const kfs = a.keyframes as Array<{ time: number }>;
        expect(kfs[0]!.time, `${c.name} start time`).toBe(0);
        for (let i = 1; i < kfs.length; i++) {
          expect(kfs[i]!.time, `${c.name} monotonic`).toBeGreaterThan(kfs[i - 1]!.time);
        }
      }
    }
  });

  it('enforces size limits with BatchMacroError on oversized inputs', () => {
    expect(() => expandBatchMacros([{ type: 'parametric_plot', params: { samples: 201 } } as never])).toThrow('exceeds limit');
    expect(() => expandBatchMacros([{ type: 'parametric_plot', params: { points: Array.from({ length: 201 }, (_, i) => [i, i]) } } as never])).toThrow('2 to 200');
    expect(() => expandBatchMacros([{ type: 'hud_meter', params: { burst: { count: 65 } } } as never])).toThrow('exceeds limit');
    expect(() => expandBatchMacros([{ type: 'ui_transition', params: { fromCard: { rows: Array.from({ length: 13 }, (_, i) => ({ label: `r${i}` })) }, toCard: {} } } as never])).toThrow('at most 12');
    expect(() => expandBatchMacros([{ type: 'hardware_panel', params: { knobs: 13 } } as never])).toThrow('up to 12');
    expect(() => expandBatchMacros([{ type: 'hardware_panel', params: { pads: { rows: 9, cols: 8 } } } as never])).toThrow('exceeds limit');
  });
});

describe('6 general-purpose scene macros (step_cards, emblem_reveal, icon_morph, route_map, sequence_diagram, gear_mechanism)', () => {
  const cases = [
    {
      name: 'step_cards_steps',
      op: {
        type: 'step_cards',
        position: [60, 76],
        width: 1160,
        height: 580,
        name: 'dac',
        params: {
          layout: 'steps',
          title: 'DIRECT AIR CAPTURE',
          subtitle: '3-STAGE CARBON CYCLE',
          steps: [
            { title: 'AIR INTAKE', subtitle: 'Ambient capture fan', icon: 'fan' },
            { title: 'SORBENT BED', subtitle: 'CO2 binding bars', icon: 'bars' },
            { title: 'MINERAL STORE', subtitle: 'Basalt layers', icon: 'layers' },
          ],
          particles: { count: 12, dir: 'down' },
        },
      },
    },
    {
      name: 'step_cards_compare',
      op: {
        type: 'step_cards',
        position: [60, 76],
        width: 1160,
        height: 580,
        name: 'cmp',
        params: {
          layout: 'compare',
          title: 'ENTERPRISE ADOPTION',
          callout: '+3.4x SPEED',
          steps: [
            { title: 'BEFORE', bullets: ['Manual pipeline', 'Slow iteration'] },
            { title: 'AFTER', bullets: ['Automated render', 'Deterministic output'] },
          ],
        },
      },
    },
    {
      name: 'step_cards_spotlight',
      op: {
        type: 'step_cards',
        position: [60, 76],
        width: 1160,
        height: 580,
        name: 'spot',
        params: {
          layout: 'spotlight',
          badge: 'NEW IN V2',
          title: 'NEXT-GEN ENGINE',
          callout: 'TRY TODAY',
          steps: [{ title: '10-BIT HEVC' }, { title: 'ZERO JITTER' }, { title: 'LOCAL CLI' }],
        },
      },
    },
    {
      name: 'emblem_reveal_aperture',
      op: {
        type: 'emblem_reveal',
        position: [80, 80],
        width: 1120,
        height: 560,
        name: 'helios',
        params: { layout: 'aperture', title: 'HELIOS OPTICS', subtitle: 'PRECISION APERTURE', blades: 6, sheen: true },
      },
    },
    {
      name: 'emblem_reveal_lower_third',
      op: {
        type: 'emblem_reveal',
        position: [72, 528],
        width: 580,
        height: 112,
        name: 'lt',
        params: { layout: 'lower_third', title: 'DR. ELENA VANCE', subtitle: 'CHIEF ROBOTICS ARCHITECT' },
      },
    },
    {
      name: 'emblem_reveal_quote',
      op: {
        type: 'emblem_reveal',
        position: [120, 100],
        width: 1040,
        height: 520,
        name: 'qt',
        params: { layout: 'quote', title: 'FORM FOLLOWS FLOW · DESIGN FOR MOTION BEFORE ORNAMENT', attribution: 'NORDIC MOTION ARCHIVE' },
      },
    },
    {
      name: 'icon_morph',
      op: {
        type: 'icon_morph',
        position: [240, 120],
        width: 800,
        height: 480,
        name: 'sync',
        params: { stages: ['cloud', 'spinner', 'shield_check'], captions: ['Syncing...', 'Uploading...', 'All Synced'], ripple: true },
      },
    },
    {
      name: 'route_map',
      op: {
        type: 'route_map',
        position: [40, 40],
        width: 1200,
        height: 640,
        name: 'cable',
        params: { title: 'NORTH ATLANTIC CORRIDOR', region: 'north_atlantic' },
      },
    },
    {
      name: 'sequence_diagram',
      op: {
        type: 'sequence_diagram',
        position: [80, 76],
        width: 1120,
        height: 560,
        name: 'raft',
        params: {
          title: 'RAFT CONSENSUS',
          actors: [{ id: 'c', label: 'CLIENT' }, { id: 'l', label: 'LEADER' }, { id: 'f', label: 'FOLLOWER' }],
          messages: [
            { from: 'c', to: 'l', label: 'AppendEntries' },
            { from: 'l', to: 'f', label: 'Replicate' },
            { from: 'f', to: 'l', label: 'LogAck', dashed: true },
          ],
        },
      },
    },
    {
      name: 'gear_mechanism',
      op: {
        type: 'gear_mechanism',
        position: [100, 60],
        width: 1080,
        height: 600,
        name: 'planet',
        params: { title: 'EPICYCLIC PLANETARY GEARSET', planets: 3, sunTeeth: 12, planetTeeth: 10, ringTeeth: 32 },
      },
    },
  ];

  it('parse cleanly, expand with valid engine vocabulary, and have monotonic keyframe timestamps starting at t=0', () => {
    for (const c of cases) {
      expect(hasBatchMacros([c.op])).toBe(true);
      expect(() => AgentBatchOperationSchema.parse(c.op)).not.toThrow();
      const expanded = expandBatchMacros([c.op] as never);
      expect(expanded.length).toBeGreaterThan(4);
      expect(validateBatchVocabulary(expanded), c.name).toEqual([]);
      expect(detectBatchPropertyTypos(expanded), c.name).toEqual([]);

      const creates = expanded.filter((o) => o.type === 'create');
      for (const cr of creates) {
        const props = (cr.properties ?? {}) as Record<string, unknown>;
        for (const k of Object.keys(props)) {
          expect(CREATE_KNOWN_KEYS.has(k), `${c.name} unknown prop ${k}`).toBe(true);
        }
      }
      const anims = expanded.filter((o) => o.type === 'keyframe_animate');
      expect(anims.length, c.name).toBeGreaterThan(0);
      for (const a of anims) {
        const kfs = a.keyframes as Array<{ time: number }>;
        expect(kfs[0]!.time, `${c.name} start time`).toBe(0);
        for (let i = 1; i < kfs.length; i++) {
          expect(kfs[i]!.time, `${c.name} monotonic`).toBeGreaterThan(kfs[i - 1]!.time);
        }
      }
    }
  });

  it('enforces validation and bounds limits with BatchMacroError', () => {
    expect(() => expandBatchMacros([{ type: 'step_cards', params: { steps: [] } } as never])).toThrow('at least 1');
    expect(() => expandBatchMacros([{ type: 'step_cards', params: { steps: Array.from({ length: 9 }, (_, i) => ({ title: `S${i}` })) } } as never])).toThrow('at most 8');
    expect(() => expandBatchMacros([{ type: 'step_cards', params: { steps: [{ title: 'A' }], particles: { count: 41 } } } as never])).toThrow('exceeds limit');
    expect(() => expandBatchMacros([{ type: 'icon_morph', params: { stages: ['cloud'] } } as never])).toThrow('2 to 5');
    expect(() => expandBatchMacros([{ type: 'icon_morph', params: { stages: ['cloud', 'bogus'] } } as never])).toThrow('unknown');
    expect(() => expandBatchMacros([{ type: 'route_map', params: { hubs: [{ id: 'A', x: 0.2, y: 0.2 }], routes: [{ from: 'A', to: 'Z' }] } } as never])).toThrow('unknown hub');
    expect(() => expandBatchMacros([{ type: 'sequence_diagram', params: { actors: [{ id: 'a', label: 'A' }], messages: [{ from: 'a', to: 'a', label: 'M' }] } } as never])).toThrow('2 to 8');
    expect(() => expandBatchMacros([{ type: 'sequence_diagram', params: { actors: [{ id: 'a', label: 'A' }, { id: 'b', label: 'B' }], messages: [{ from: 'a', to: 'z', label: 'M' }] } } as never])).toThrow('unknown actor');
  });

  it('passes geo_map through expandBatchMacros and compiles native D3 MapSystem codegen', () => {
    const ops = [
      { type: 'set_canvas_size', width: 1280, height: 720 },
      {
        type: 'geo_map',
        params: {
          region: 'north_atlantic',
          title: 'CORRIDOR',
          highlightRegions: ['Ireland', 'Portugal'],
          hubs: [
            { id: 'NYC', lon: -74, lat: 40.7 },
            { id: 'DUB', lon: -6.3, lat: 53.3 },
          ],
          routes: [{ from: 'NYC', to: 'DUB', label: '58 ms' }],
        },
      },
    ];
    expect(() => AgentBatchOperationSchema.parse(ops[1])).not.toThrow();
    expect(hasBatchMacros(ops)).toBe(true);
    const expanded = expandBatchMacros(ops as never);
    expect(expanded.length).toBeGreaterThanOrEqual(2);
    expect(expanded.some((o) => o.type === 'geo_map')).toBe(true);
    expect(validateBatchVocabulary(expanded)).toEqual([]);

    const js = codeGenerator.generateAgentBatchExecute({ operations: ops as never });
    expect(js).toContain("ensureHeavyLoaded('MapSystem')");
    expect(js).toContain('app.mapSystem.loadMap');
    expect(js).toContain('app.mapSystem.highlightRegions');
    expect(js).toContain('app.mapSystem.geoToCanvas');
    expect(js).toContain('trimEnd');
    expect(js).toContain('app.addAnimation');
    expect(() => new Function(js)).not.toThrow();
  });

  it('supports lower_third, quote_card, spotlight_card, compare_slide aliases and restricts >= 100 dim check to set_canvas_size', () => {
    const aliases = [
      { type: 'lower_third', width: 480, height: 92, params: { title: 'DR. ELENA VANCE', subtitle: 'CHIEF ROBOTICS ARCHITECT' } },
      { type: 'quote_card', width: 900, height: 420, params: { title: 'FORM FOLLOWS FLOW', attribution: 'ARCHIVE 2026' } },
      { type: 'spotlight_card', width: 960, height: 520, params: { badge: 'NEW IN V2', title: 'FEATURE DROP', callout: 'TRY NOW', steps: [{ title: '10-BIT HEVC' }, { title: 'ZERO JITTER' }] } },
      { type: 'compare_slide', width: 960, height: 520, params: { title: 'ADOPTION', callout: '+3.4x SPEED', steps: [{ title: 'BEFORE', bullets: ['Manual'] }, { title: 'AFTER', bullets: ['Auto'] }] } },
    ];
    for (const op of aliases) {
      expect(hasBatchMacros([op])).toBe(true);
      expect(() => AgentBatchOperationSchema.parse(op)).not.toThrow();
      const expanded = expandBatchMacros([op] as never);
      expect(validateBatchVocabulary(expanded), op.type).toEqual([]);
      expect(expanded.some((e) => e.type === 'keyframe_animate')).toBe(true);
    }
    // Non-canvas ops allow compact positive width/height (< 100), while set_canvas_size still requires >= 100
    expect(AgentBatchOperationSchema.safeParse({ type: 'create', itemType: 'rectangle', width: 48, height: 44 }).success).toBe(true);
    expect(AgentBatchExecuteInputSchema.safeParse({ operations: [{ type: 'create', itemType: 'rectangle', width: 48, height: 44 }] }).success).toBe(true);
    expect(AgentBatchExecuteInputSchema.safeParse({ operations: [{ type: 'set_canvas_size', width: 80, height: 60 }] }).success).toBe(false);
    const flatCreateJs = codeGenerator.generateAgentBatchExecute({
      operations: [{ type: 'create', itemType: 'rectangle', position: [100, 100], width: 240, height: 44, properties: { fillColor: '#22d3ee' } }] as never,
    });
    expect(flatCreateJs).toContain('"width": 240');
    expect(flatCreateJs).toContain('"height": 44');
  });

  it('supports spotlight_card pills/features/cta aliases, ridge_layer color/box/snow clamping, and flow_diagram t=0 start frames', () => {
    const spotOps = expandBatchMacros([{
      type: 'spotlight_card',
      position: [120, 80],
      width: 1040,
      height: 560,
      name: 'spot',
      params: {
        badge: 'NEW IN V2',
        title: 'FAST ENGINE',
        pills: ['10-BIT HEVC', 'ZERO JITTER', 'LOCAL CLI'],
        cta: 'UPDATE NOW',
      },
    }] as never);
    expect(spotOps.some((o) => o.type === 'create' && (o.properties as any)?.name === 'spot-hbar')).toBe(true);
    expect(spotOps.some((o) => o.type === 'create' && (o.properties as any)?.name === 'spot-mbox')).toBe(true);
    expect(spotOps.some((o) => o.type === 'create' && (o.properties as any)?.name === 'spot-cht-2' && (o.properties as any)?.content === 'LOCAL CLI')).toBe(true);
    expect(spotOps.some((o) => o.type === 'create' && (o.properties as any)?.name === 'spot-calt' && (o.properties as any)?.content === 'UPDATE NOW')).toBe(true);

    const ridgeOps = expandBatchMacros([{
      type: 'ridge_layer',
      position: [0, 180],
      width: 1280,
      height: 240,
      name: 'twilight',
      params: {
        fillColor: '#5b3d8f',
        snowColor: '#fff4f0',
        biome: 'reed',
      },
    }] as never);
    const ridgePoly = ridgeOps.find((o) => (o.properties as any)?.name === 'twilight-poly');
    expect((ridgePoly?.properties as any)?.fillColor).toContain('#5b3d8f');
    const snowOp = ridgeOps.find((o) => (o.properties as any)?.name === 'twilight-snow');
    expect(snowOp).toBeDefined();
    const snowPath = String((snowOp?.properties as any)?.pathData ?? '');
    const yVals = [...snowPath.matchAll(/[ML]\s*[-\d.]+\s+([-\d.]+)/g)].map((m) => Number(m[1]));
    expect(yVals.length).toBeGreaterThan(0);
    for (const y of yVals) {
      expect(y).toBeGreaterThanOrEqual(180);
      expect(y).toBeLessThanOrEqual(420);
    }

    const flowOps = expandBatchMacros([{
      type: 'flow_diagram',
      name: 'fl',
      params: { nodes: [{ label: 'EDGE' }, { label: 'ORIGIN' }] },
    }] as never);
    const hl0 = flowOps.find((o) => o.type === 'keyframe_animate' && String(o._step).includes('hl-0'));
    const pulse = flowOps.find((o) => o.type === 'keyframe_animate' && String(o._step).includes('pulse'));
    expect((hl0?.keyframes as Array<{ time: number }>)?.[0]?.time).toBe(0);
    expect((pulse?.keyframes as Array<{ time: number }>)?.[0]?.time).toBe(0);

    // parametric_plot accepts spring_mass:true and coupled:'spring_mass'
    for (const extraParams of [{ spring_mass: true }, { coupled: 'spring_mass' }]) {
      const springOps = expandBatchMacros([{
        type: 'parametric_plot',
        name: 'osc',
        params: { preset: 'damped_oscillator', ...extraParams },
      }] as never);
      expect(springOps.some((o) => String((o.properties as any)?.name ?? '').includes('-sp'))).toBe(true);
    }

    // compare_slide / step_cards accepts items or detail fallback in addition to bullets (two_column dark_slate mode)
    const compareOps = expandBatchMacros([{
      type: 'compare_slide',
      name: 'cmp',
      layout: 'two_column',
      params: {
        title: 'ENTERPRISE ADOPTION',
        theme: 'dark_slate',
        columns: [
          { title: 'BEFORE', items: ['Manual scripts', 'Slow renders'] },
          { title: 'AFTER', detail: 'Automated batch\nDeterministic MP4' },
        ],
        callout: '+3.4x SPEED',
      },
    }] as never);
    expect(compareOps.some((o) => (o.properties as any)?.content === 'Manual scripts')).toBe(true);
    expect(compareOps.some((o) => (o.properties as any)?.content === 'Deterministic MP4')).toBe(true);
    expect(compareOps.some((o) => (o.properties as any)?.content === '+3.4x SPEED')).toBe(true);
    expect(compareOps.some((o) => (o.properties as any)?.color === '#f87171')).toBe(true);
    expect(compareOps.some((o) => (o.properties as any)?.color === '#34d399')).toBe(true);
  });

  it('expands character_rig (owl/clockwork & robot), smooth 160-pt parametric_plot, standalone spring_mass, low-bank ridge guard, and batch normalization', () => {
    for (const presetParams of [
      { preset: 'owl', style: 'clockwork' },
      { preset: 'robot', accentColor: '#22d3ee' },
    ]) {
      const rigOp = { type: 'character_rig', name: 'rig', params: presetParams };
      expect(hasBatchMacros([rigOp])).toBe(true);
      expect(() => AgentBatchOperationSchema.parse(rigOp)).not.toThrow();
      const expanded = expandBatchMacros([rigOp] as never);
      expect(validateBatchVocabulary(expanded)).toEqual([]);
      expect(detectBatchPropertyTypos(expanded)).toEqual([]);
      const creates = expanded.filter((o) => o.type === 'create');
      expect(creates.some((o) => o.itemType === 'text')).toBe(false);
      for (const cr of creates) {
        const props = (cr.properties ?? {}) as Record<string, unknown>;
        for (const k of Object.keys(props)) expect(CREATE_KNOWN_KEYS.has(k)).toBe(true);
      }
      const anims = expanded.filter((o) => o.type === 'keyframe_animate');
      expect(anims.length).toBeGreaterThan(4);
      for (const a of anims) {
        const kfs = a.keyframes as Array<{ time: number }>;
        expect(kfs[0]!.time).toBe(0);
        for (let i = 1; i < kfs.length; i++) expect(kfs[i]!.time).toBeGreaterThan(kfs[i - 1]!.time);
      }
    }

    // parametric_plot uses 160 samples by default and renders standalone spring_mass
    const spiralOps = expandBatchMacros([{ type: 'parametric_plot', name: 'osc', params: { preset: 'damped_oscillator' } }] as never);
    const curveOp = spiralOps.find((o) => (o.properties as any)?.name === 'osc-curve');
    const segCount = String((curveOp?.properties as any)?.pathData ?? '').split(' L ').length;
    expect(segCount).toBe(160);

    const standaloneSpring = expandBatchMacros([{ type: 'parametric_plot', name: 'sm', params: { preset: 'spring_mass' } }] as never);
    expect(standaloneSpring.some((o) => (o.properties as any)?.name === 'sm-spring')).toBe(true);
    expect(standaloneSpring.some((o) => (o.properties as any)?.name === 'sm-mass')).toBe(true);
    expect(standaloneSpring.some((o) => (o.properties as any)?.name === 'sm-curve')).toBe(false);

    // Low foreground bank skips mountain snow caps unless snowForce is true
    const lowBank = expandBatchMacros([{
      type: 'ridge_layer',
      name: 'bank',
      position: [0, 600],
      width: 1280,
      height: 120,
      params: { snowColor: '#ffffff', biome: 'reed' },
    }] as never);
    expect(lowBank.some((o) => (o.properties as any)?.name === 'bank-snow')).toBe(false);

    // OP_TYPE_ALIASES & numeric string coercion in normalizeBatchOperationNames
    const norm = normalizeBatchOperationNames({
      operations: [
        { type: 'resize_canvas', width: '1280', height: '720' },
        { type: 'create', itemType: 'circle', duration: '4', position: [640, 360], properties: { radius: 20 } },
      ],
    });
    const normOps = norm.args.operations as Array<Record<string, unknown>>;
    expect(normOps[0]!.type).toBe('set_canvas_size');
    expect(normOps[0]!.width).toBe(1280);
    expect(normOps[0]!.height).toBe(720);
    expect(normOps[1]!.duration).toBe(4);

    // create_many auto-suffixes shared properties.name while honoring per-item overrides
    const manyOps = expandBatchMacros([{
      type: 'create_many',
      itemType: 'rectangle',
      properties: { width: 40, height: 24, name: 'padA' },
      items: [[100, 100], [160, 100], [220, 100], { x: 280, y: 100, name: 'custom' }],
    }] as never);
    const createdNames = manyOps.filter((o) => o.type === 'create').map((o) => (o.properties as any)?.name);
    expect(createdNames).toEqual(['padA-0', 'padA-1', 'padA-2', 'custom']);

    // hardware_panel accepts numeric pads and string callout labels
    const hwOps = expandBatchMacros([{
      type: 'hardware_panel',
      name: 'hw',
      params: { title: 'MODULAR SYNTH', knobs: 3, pads: 4, callouts: ['DUAL VCO', 'ANALOG FILTER', 'MIDI-CV'] },
    }] as never);
    expect(hwOps.filter((o) => String((o.properties as any)?.name ?? '').startsWith('hw-pad-'))).toHaveLength(4);
    expect(hwOps.some((o) => (o.properties as any)?.content === 'DUAL VCO')).toBe(true);
    expect(hwOps.some((o) => (o.properties as any)?.content === 'ANALOG FILTER')).toBe(true);
    expect(hwOps.some((o) => (o.properties as any)?.content === 'MIDI-CV')).toBe(true);

    // create_many itemType:"line" accepts x1/y1/x2/y2 (nested in properties too) and normalizes to from/to before preflight
    const manyLineOp = {
      type: 'create_many',
      itemType: 'line',
      name: 'tick',
      properties: { strokeColor: '#38bdf8', strokeWidth: 2 },
      items: [
        { properties: { x1: 100, y1: 100, x2: 140, y2: 100 } },
        { x1: 200, y1: 100, x2: 240, y2: 100 },
      ],
    };
    const [normLineOp] = normalizeBatchLineAliases([manyLineOp] as never);
    const preView = batchPreflightView([normLineOp] as never);
    expect(detectBatchPropertyTypos(preView.ops, preView.paths)).toEqual([]);
    const expandedLines = expandBatchMacros([normLineOp] as never);
    expect((expandedLines[0]?.properties as any)?.from).toEqual([100, 100]);
    expect((expandedLines[0]?.properties as any)?.to).toEqual([140, 100]);
    expect((expandedLines[0]?.properties as any)?.x1).toBeUndefined();

    // chart at position [60, 330] with omitted width defaults to full-width 1160px
    const fullChart = expandBatchMacros([{
      type: 'chart',
      position: [60, 330],
      name: 'fc',
      params: { xLabels: ['0', '9'], series: [{ values: [4, 9] }] },
    }] as never);
    expect((fullChart[0]?.properties as any)?.width).toBe(1160);

    // quote_card expands frame, eyebrow, quote/title, subtitle, attribution with valid CREATE_KNOWN_KEYS
    const quoteOps = expandBatchMacros([{
      type: 'quote_card',
      name: 'qc',
      params: {
        eyebrow: 'EXHIBITION 07 · ON MOTION',
        quote: 'FORM FOLLOWS FLOW',
        subtitle: 'DESIGN FOR MOTION BEFORE ORNAMENT',
        attribution: '— NORDIC MOTION ARCHIVE, 2026',
      },
    }] as never);
    expect(quoteOps.some((o) => (o.properties as any)?.name === 'qc-qframe')).toBe(true);
    expect(quoteOps.some((o) => (o.properties as any)?.name === 'qc-qeye')).toBe(true);
    expect(quoteOps.some((o) => (o.properties as any)?.content === 'FORM FOLLOWS FLOW')).toBe(true);
    expect(quoteOps.some((o) => (o.properties as any)?.content === 'DESIGN FOR MOTION BEFORE ORNAMENT')).toBe(true);
    expect(quoteOps.some((o) => (o.properties as any)?.content === '— NORDIC MOTION ARCHIVE, 2026')).toBe(true);
    for (const cr of quoteOps.filter((o) => o.type === 'create')) {
      for (const k of Object.keys((cr.properties ?? {}) as Record<string, unknown>)) {
        expect(CREATE_KNOWN_KEYS.has(k), `quote_card unknown key ${k}`).toBe(true);
      }
    }

    // hud_meter supports optional eyebrow + subtitle alongside headline, track, fill, badge, and burst
    const hudOps = expandBatchMacros([{
      type: 'hud_meter',
      name: 'hud',
      params: {
        eyebrow: 'QUEST COMPLETE',
        headline: 'LEVEL 42',
        subtitle: 'XP +4800',
        percent: 100,
        badge: 'COMBO x12',
      },
    }] as never);
    expect(hudOps.some((o) => (o.properties as any)?.name === 'hud-eye')).toBe(true);
    expect(hudOps.some((o) => (o.properties as any)?.name === 'hud-sub')).toBe(true);
    expect(hudOps.some((o) => (o.properties as any)?.name === 'hud-head')).toBe(true);
    expect(hudOps.some((o) => (o.properties as any)?.name === 'hud-bbg')).toBe(true);
    expect(hudOps.some((o) => (o.properties as any)?.name === 'hud-fill')).toBe(true);
    expect(hudOps.some((o) => (o.properties as any)?.name === 'hud-rays')).toBe(true);
    expect(hudOps.some((o) => (o.properties as any)?.name === 'hud-gloss')).toBe(true);
    const partIdx = hudOps.findIndex((o) => (o.properties as any)?.name === 'hud-p-0');
    const headIdx = hudOps.findIndex((o) => (o.properties as any)?.name === 'hud-head');
    expect(partIdx).toBeGreaterThan(-1);
    expect(headIdx).toBeGreaterThan(partIdx);

    // parametric_plot animates grid fade-in and progressive axis draw-on (trimEnd 0 -> 1)
    const plotOps = expandBatchMacros([{
      type: 'parametric_plot',
      name: 'osc',
      params: { preset: 'damped_oscillator', coupled: { type: 'spring_mass' } },
    }] as never);
    const findCreateIdx = (name: string) => plotOps.findIndex((o) => o.type === 'create' && (o.properties as any)?.name === name);
    const findAnimFor = (createIdx: number) => plotOps.find((o) => o.type === 'keyframe_animate' && o.itemId === `$${plotOps.slice(0, createIdx + 1).filter((x) => x.type === 'create').length - 1}`);
    const gridIdx = findCreateIdx('osc-grid');
    const axIdx = findCreateIdx('osc-ax');
    const ayIdx = findCreateIdx('osc-ay');
    expect(gridIdx).toBeGreaterThan(-1);
    expect(axIdx).toBeGreaterThan(-1);
    expect(ayIdx).toBeGreaterThan(-1);
    expect((plotOps[gridIdx]!.properties as any).opacity).toBe(0);
    expect((plotOps[axIdx]!.properties as any).opacity).toBe(0);
    expect((plotOps[ayIdx]!.properties as any).opacity).toBe(0);
    const axAnim = findAnimFor(axIdx) as any;
    const ayAnim = findAnimFor(ayIdx) as any;
    expect(axAnim?.keyframes?.[0]?.properties?.trimEnd).toBe(0);
    expect(axAnim?.keyframes?.at(-1)?.properties?.trimEnd).toBe(1);
    expect(ayAnim?.keyframes?.[0]?.properties?.trimEnd).toBe(0);
    expect(ayAnim?.keyframes?.at(-1)?.properties?.trimEnd).toBe(1);
  });

  it('normalizes parameterized back/elastic eases and merges compatible multi-timeline ops', () => {
    const rawOps = [
      { type: 'create', itemType: 'star', position: [300, 300], properties: { name: 's0', opacity: 0 } },
      { type: 'create', itemType: 'circle', position: [500, 300], properties: { name: 'c0', opacity: 0 } },
      {
        type: 'timeline',
        defaults: { ease: 'elastic.out(1.2, 0.4)', duration: 0.4 },
        tweens: [{ to: 's0', vars: { opacity: 1, scale: 1.2 }, ease: 'back.out(2.5)', at: 0.1 }],
      },
      {
        type: 'timeline',
        defaults: { ease: 'power2.out', duration: 0.6 },
        tweens: [
          { to: 's0', vars: { opacity: 0, scale: 0.5 }, at: 1.2 },
          { to: 'c0', vars: { opacity: 1 } },
        ],
      },
    ];
    const norm = normalizeBatchTimelineOps(rawOps as never) as Array<Record<string, unknown>>;
    expect(norm.filter((o) => o.type === 'timeline')).toHaveLength(1);
    const tl = compileBatchTimelines(norm);
    expect(tl.errors).toEqual([]);

    // Non-fixed curves like steps(5) remain untouched so invalid eases still error loudly
    const untouched = normalizeBatchTimelineOps([
      { type: 'create', itemType: 'circle', properties: { name: 'd0' } },
      { type: 'timeline', tweens: [{ to: 'd0', vars: { x: 10 }, ease: 'steps(5)' }] },
    ] as never) as Array<Record<string, unknown>>;
    expect((untouched[1]!.tweens as Array<Record<string, unknown>>)[0]!.ease).toBe('steps(5)');
    expect(compileBatchTimelines(untouched).errors.length).toBeGreaterThan(0);
  });

  it('systemic visual depth: font weight loading, pivoted/clipped groups, shadow shorthand, and upgraded macro depth', () => {
    const heavyFontCode = codeGenerator.generateCreateItem({
      itemType: 'text',
      position: { x: 64, y: 64 },
      properties: { content: 'SOLSTICE ARCH', fontFamily: 'Montserrat', fontWeight: '800', fontSize: 64 },
    } as never);
    expect(heavyFontCode).toContain(':wght@300;400;500;600;700;800;900');
    expect(heavyFontCode).toContain('800 16px \\"Montserrat\\"');
    expect(heavyFontCode).toContain('l._ppTriedBare = true');

    const groupBatchCode = codeGenerator.generateAgentBatchExecute({
      operations: [
        { type: 'create', itemType: 'rectangle', position: [300, 300], properties: { width: 120, height: 60, shadow: { color: '#120E2B', blur: 18, offset: [6, 8] }, name: 'panel' } },
        { type: 'group', itemIds: ['$0'], groupName: 'arm', pivot: [240, 300], clipRect: [100, 100, 600, 400], clipRadius: 12 },
      ],
    } as never);
    expect(groupBatchCode).toContain('item.shadowColor = "#120E2B"');
    expect(groupBatchCode).toContain('item.shadowBlur = 18');
    expect(groupBatchCode).toContain('new paper.Point(6, 8)');
    expect(groupBatchCode).toContain('group.pivot = new paper.Point(__pivot[0], __pivot[1])');
    expect(groupBatchCode).toContain('__clip.clipMask = true');
    expect(groupBatchCode).toContain('group.clipped = true');

    const flowOps = expandBatchMacros([{
      type: 'flow_diagram', name: 'fl2',
      params: { nodes: [{ label: 'WRITE' }, { label: 'CACHE' }, { label: 'ACK' }] },
    }] as never);
    expect(flowOps.some((o) => (o.properties as any)?.name === 'fl2-fhl-0')).toBe(true);
    expect(flowOps.some((o) => (o.properties as any)?.name === 'fl2-ack-check')).toBe(true);
    expect(flowOps.some((o) => (o.properties as any)?.name === 'fl2-pulse-trail')).toBe(true);

    const hwOps = expandBatchMacros([{
      type: 'hardware_panel', name: 'hw2', params: { title: 'CONSOLE', knobs: 3, pads: 4 },
    }] as never);
    expect(hwOps.filter((o) => String((o.properties as any)?.name ?? '').startsWith('hw2-pad-'))).toHaveLength(4);
    expect(hwOps.some((o) => (o.properties as any)?.name === 'hw2-karc-val-0')).toBe(true);
    expect(hwOps.some((o) => (o.properties as any)?.name === 'hw2-plbl-0-0')).toBe(true);

    const spotOps = expandBatchMacros([{
      type: 'spotlight_card', name: 'sp2', position: [120, 80], width: 1040, height: 630,
      params: { title: 'SUMMIT 2026', callout: 'REGISTER NOW', steps: [{ title: 'LIVE' }] },
    }] as never);
    expect(spotOps.some((o) => (o.properties as any)?.name === 'sp2-twipe')).toBe(true);
    expect(spotOps.some((o) => (o.properties as any)?.name === 'sp2-hshad')).toBe(true);
    expect(spotOps.some((o) => (o.properties as any)?.name === 'sp2-burst')).toBe(true);
    const cal = spotOps.find((o) => (o.properties as any)?.name === 'sp2-cal');
    expect(Number((cal?.position as any)?.y ?? 0)).toBeLessThanOrEqual(675);

    const plotOps = expandBatchMacros([{
      type: 'parametric_plot', name: 'pl2', params: { preset: 'damped_oscillator', coupled: { type: 'spring_mass' } },
    }] as never);
    expect(plotOps.some((o) => (o.properties as any)?.name === 'pl2-vfield')).toBe(true);
    expect(plotOps.some((o) => (o.properties as any)?.name === 'pl2-curve-ref')).toBe(true);
    expect(plotOps.some((o) => (o.properties as any)?.name === 'pl2-xtcurve')).toBe(true);
    expect(plotOps.some((o) => (o.properties as any)?.name === 'pl2-xtdot')).toBe(true);

    const robOps = expandBatchMacros([{ type: 'character_rig', name: 'rb2', params: { preset: 'robot' } }] as never);
    expect(robOps.some((o) => (o.properties as any)?.name === 'rb2-spot-l')).toBe(true);
    expect(robOps.some((o) => (o.properties as any)?.name === 'rb2-antr')).toBe(true);
    expect(robOps.some((o) => (o.properties as any)?.name === 'rb2-chest')).toBe(true);
    expect(robOps.filter((o) => o.type === 'create' && o.itemType === 'text')).toHaveLength(0);

    // Headless fallback: group works cleanly via paper.Group + itemRegistry even without app.groupManager
    const headlessGroupJs = codeGenerator.generateGroup({
      itemIds: ['item_1'],
      groupName: 'arm',
    } as never);
    const createdGroups: any[] = [];
    const registered: any[] = [];
    const childPos = { x: 120, y: 240, clone: () => ({ x: 120, y: 240 }) };
    const childItem = { id: 'item_1', data: { registryId: 'item_1' }, position: childPos, parent: null };
    const stubPaper = {
      Group: class {
        children: any[] = [];
        data: Record<string, unknown> = {};
        constructor(public opts: Record<string, unknown>) { createdGroups.push(this); }
        addChild(c: any) { this.children.push(c); c.parent = this; }
      },
      project: { activeLayer: { id: 'layer1' } },
    };
    const stubApp = {
      getItemById: (id: string) => (id === 'item_1' ? childItem : null),
      itemRegistry: {
        register: (it: any, typeName: string, props: Record<string, unknown>) => {
          it.data.registryId = 'item_group_1';
          registered.push({ typeName, props });
          return 'item_group_1';
        },
      },
    };
    const gRes = new Function('app', 'paper', `return ${headlessGroupJs.replace(/^\/\/[^\n]*\n/, '')}`)(stubApp, stubPaper);
    expect(gRes).toMatchObject({ success: true, groupId: 'item_group_1', groupName: 'arm', itemCount: 1 });
    expect(createdGroups).toHaveLength(1);
    expect(createdGroups[0].children).toHaveLength(1);
    expect(registered).toEqual([{ typeName: 'group', props: { groupName: 'arm' } }]);
  });

  it('adds layered depth, shadows, bold type, and living hold motion across upgraded macros and hoists keys.easingAt', () => {
    const kpiOps = expandBatchMacros([{ type: 'kpi_card', name: 'kd', position: [60, 120], params: { label: 'LAT', value: 42, unit: 'ms', viz: { type: 'ring', percent: 84 } } }] as never);
    const kdCard = kpiOps.find((o) => (o.properties as any)?.name === 'kd-card')?.properties as any;
    const kdVal = kpiOps.find((o) => (o.properties as any)?.name === 'kd-val')?.properties as any;
    expect(String(kdCard?.fillColor)).toContain('linear(');
    expect(kdCard?.shadowBlur).toBeGreaterThan(0);
    expect(kdVal?.fontWeight).toBe('800');
    expect(kpiOps.some((o) => (o.properties as any)?.name === 'kd-glow')).toBe(true);
    expect(kpiOps.some((o) => (o.properties as any)?.name === 'kd-ring-halo')).toBe(true);

    const chartOps = expandBatchMacros([{ type: 'chart', name: 'chd', position: [60, 340], params: { title: 'TPUT', series: [{ values: [12, 48, 84], color: '#38bdf8', endpointBadge: true }] } }] as never);
    const chCard = chartOps.find((o) => (o.properties as any)?.name === 'chd-card')?.properties as any;
    expect(String(chCard?.fillColor)).toContain('linear(');
    expect(chCard?.shadowBlur).toBeGreaterThan(0);
    expect(chartOps.some((o) => (o.properties as any)?.name === 'chd-area-0')).toBe(true);
    expect(chartOps.some((o) => (o.properties as any)?.name === 'chd-halo-0')).toBe(true);

    const uiOps = expandBatchMacros([{ type: 'ui_transition', name: 'uit', params: { fromCard: { title: 'OLD' }, toCard: { title: 'NEW', badge: 'LIVE' } } }] as never);
    const uiBox = uiOps.find((o) => (o.properties as any)?.name === 'uit-to-box')?.properties as any;
    expect(String(uiBox?.fillColor)).toContain('linear(');
    expect(uiBox?.shadowBlur).toBeGreaterThan(0);
    expect(uiOps.some((o) => (o.properties as any)?.name === 'uit-to-rhalo')).toBe(true);

    const ltOps = expandBatchMacros([{ type: 'lower_third', name: 'lt2', params: { title: 'ALEX CHEN', subtitle: 'PRINCIPAL ARCHITECT' } }] as never);
    const ltPlate = ltOps.find((o) => (o.properties as any)?.name === 'lt2-plate')?.properties as any;
    const ltTtl = ltOps.find((o) => (o.properties as any)?.name === 'lt2-ttl')?.properties as any;
    expect(String(ltPlate?.fillColor)).toContain('linear(');
    expect(ltPlate?.shadowBlur).toBeGreaterThan(0);
    expect(ltTtl?.fontWeight).toBe('800');
    expect(ltOps.some((o) => (o.properties as any)?.name === 'lt2-bglow')).toBe(true);

    const seqOps = expandBatchMacros([{ type: 'sequence_diagram', name: 'sq2', params: { title: 'AUTH', actors: [{ id: 'a', label: 'A' }, { id: 'b', label: 'B' }], messages: [{ from: 'a', to: 'b', label: 'TOKEN' }] } }] as never);
    const seqActor = seqOps.find((o) => (o.properties as any)?.name === 'sq2-a-0')?.properties as any;
    const seqAb = seqOps.find((o) => (o.properties as any)?.name === 'sq2-ab-0')?.properties as any;
    expect(String(seqActor?.fillColor)).toContain('linear(');
    expect(seqActor?.shadowBlur).toBeGreaterThan(0);
    expect(seqOps.some((o) => (o.properties as any)?.name === 'sq2-mp-0')).toBe(true);
    expect(seqAb?.shadow?.blur).toBeGreaterThan(0);

    const hudOps = expandBatchMacros([{ type: 'hud_meter', name: 'hd2', params: { bg: '#0f172a', eyebrow: 'UP', headline: 'LVL 9', badge: 'X2' } }] as never);
    expect(hudOps.some((o) => (o.properties as any)?.name === 'hd2-bh')).toBe(true);

    const iconOps = expandBatchMacros([{ type: 'icon_morph', name: 'ic2', params: { stages: ['cloud', 'check'], captions: ['A', 'B'] } }] as never);
    expect(iconOps.some((o) => (o.properties as any)?.name === 'ic2-glow')).toBe(true);

    const hoisted = withKeyColumns({
      type: 'keyframe_animate',
      itemId: 'x1',
      keys: { time: [0, 1], x: [100, 300], easing: 'easeOut', easingAt: 'departure' },
    }, 'op 0');
    expect((hoisted as any).easingAt).toBe('departure');
    expect((hoisted as any).keyframes).toHaveLength(2);

    // v31 weaker-model forgiveness & visual polish:
    const iconAliasOps = expandBatchMacros([{
      type: 'icon_morph', name: 'ic3', params: { stages: ['hash', 'loading', 'shield'], captions: ['Lock', 'Sync', 'Verified'] },
    }] as never);
    expect(validateBatchVocabulary(iconAliasOps)).toEqual([]);
    expect(iconAliasOps.some((o) => (o.properties as any)?.name === 'ic3-st-0')).toBe(true);
    expect(() => expandBatchMacros([{ type: 'icon_morph', params: { stages: ['lock', 'bogus'] } } as never])).toThrow('is unknown');

    const spotFastOps = expandBatchMacros([{
      type: 'spotlight_card', name: 'sp3', position: [120, 80], width: 1040, height: 630,
      params: { badge: 'OPEN', title: 'BUILD', callout: 'APPLY', steps: [{ title: '$50K PRIZES' }, { title: '48 HOURS' }, { title: 'REMOTE + SF' }] },
    }] as never);
    const spHero = spotFastOps.find((o) => o.type === 'keyframe_animate' && String(o._step).includes('hero-card'));
    const spHeroKfs = (spHero?.keyframes as any[]) ?? [];
    expect(spHeroKfs[spHeroKfs.length - 1]?.time).toBeLessThanOrEqual(0.4);
    expect(detectBatchPropertyTypos(spotFastOps)).toEqual([]);

    const owlBlinkOps = expandBatchMacros([{ type: 'character_rig', name: 'ow3', params: { preset: 'owl' } }] as never);
    const lidAnim = owlBlinkOps.find((o) => o.type === 'keyframe_animate' && String(o._step).includes('eyelid-0'));
    const lidKfs = (lidAnim?.keyframes as any[]) ?? [];
    const peakBlink = lidKfs.find((k) => Number(k?.properties?.opacity) === 1);
    expect(peakBlink?.time).toBeCloseTo(2.4, 2);
    expect(owlBlinkOps.some((o) => (o.properties as any)?.name === 'ow3-lash-0')).toBe(true);

    expect(CREATE_KNOWN_KEYS.has('shadowOffsetX')).toBe(true);
    expect(CREATE_KNOWN_KEYS.has('shadowOffsetY')).toBe(true);
    expect(detectBatchPropertyTypos([{
      type: 'create', itemType: 'rectangle', position: [200, 200],
      properties: { width: 100, height: 60, shadowColor: '#000', shadowBlur: 10, shadowOffsetX: 2, shadowOffsetY: 6 },
    }])).toEqual([]);

    // Haiku-hardening macro fixes:
    const flowPulseOps = expandBatchMacros([{
      type: 'flow_diagram', name: 'fd', position: [60, 120], width: 1160, height: 480,
      params: { nodes: [{ label: 'VOXEL FUSION ENGINE' }, { label: 'OCCUPANCY NET LAYER' }, { label: 'PLANNER OUTPUT' }] },
    }] as never);
    const fdLbl0 = flowPulseOps.find((o) => (o.properties as any)?.name === 'fd-lbl-0');
    const fdCard0 = flowPulseOps.find((o) => (o.properties as any)?.name === 'fd-card-0');
    const fdPulse = flowPulseOps.find((o) => (o.properties as any)?.name === 'fd-pulse');
    expect((fdLbl0?.properties as any)?.maxWidth).toBeGreaterThan(80);
    expect((fdLbl0?.properties as any)?.fontSize).toBeLessThanOrEqual(20);
    expect((fdPulse?.position as any)?.y).toBe((fdCard0?.position as any)?.y);
    expect(flowPulseOps.some((o) => (o.properties as any)?.name === 'fd-rail')).toBe(true);

    const spiralOps = expandBatchMacros([{
      type: 'parametric_plot', name: 'sp4', position: [60, 80], width: 1160, height: 560,
      params: { preset: 'spiral', axes: ['x', 'y'] },
    }] as never);
    expect(spiralOps.some((o) => (o.properties as any)?.name === 'sp4-ticks')).toBe(true);
    expect(spiralOps.some((o) => (o.properties as any)?.name === 'sp4-tlbl-0')).toBe(true);
    const t0Pos = spiralOps.find((o) => (o.properties as any)?.name === 'sp4-tlbl-0')?.position as { x: number; y: number };
    const t1Pos = spiralOps.find((o) => (o.properties as any)?.name === 'sp4-tlbl-3')?.position as { x: number; y: number };
    const t2Pos = spiralOps.find((o) => (o.properties as any)?.name === 'sp4-tlbl-4')?.position as { x: number; y: number };
    const t3Pos = spiralOps.find((o) => (o.properties as any)?.name === 'sp4-tlbl-7')?.position as { x: number; y: number };
    const spanX = Math.abs(t1Pos.x - t0Pos.x);
    const spanY = Math.abs(t3Pos.y - t2Pos.y);
    expect(spanX / Math.max(1, spanY)).toBeCloseTo(1, 1);

    const symQuoteOps = expandBatchMacros([{
      type: 'quote_card', name: 'qc2', position: [140, 190],
      params: { quote: 'ARCHITECTURE STARTS BEFORE COMPUTATION', attribution: 'K. TANAKA' },
    }] as never);
    const qcFrame = symQuoteOps.find((o) => (o.properties as any)?.name === 'qc2-qframe');
    const qcText = symQuoteOps.find((o) => (o.properties as any)?.name === 'qc2-q');
    expect((qcFrame?.position as any)?.x).toBe(640);
    expect((qcFrame?.properties as any)?.width).toBe(1000);
    expect((qcText?.properties as any)?.maxWidth).toBeGreaterThan(400);

    const stepIconOps = expandBatchMacros([{
      type: 'step_cards', name: 'st2',
      params: { steps: [{ title: '1', icon: 'gear' }, { title: '2', icon: 'verify' }, { title: '3', icon: 'unknown_custom' }] },
    }] as never);
    const stIco0 = stepIconOps.find((o) => (o.properties as any)?.name === 'st2-ico-0');
    const stIco2 = stepIconOps.find((o) => (o.properties as any)?.name === 'st2-ico-2');
    expect(String((stIco0?.properties as any)?.pathData)).toContain('Z');
    expect(String((stIco2?.properties as any)?.pathData)).toContain('Z');
    expect(stepIconOps.filter((o) => String((o.properties as any)?.name ?? '').startsWith('st2-icosub-'))).toHaveLength(3);

    const embOps = expandBatchMacros([{
      type: 'emblem_reveal', name: 'em2', params: { title: 'HELIOS', blades: 6, sheen: true },
    }] as never);
    const sheenCreate = embOps.find((o) => (o.properties as any)?.name === 'em2-sheen');
    expect((sheenCreate?.properties as any)?.blendMode).toBe('screen');

    const heatherOps = expandBatchMacros([{
      type: 'ridge_layer', name: 'ht1', position: [0, 260], width: 1280, height: 260,
      params: { biome: 'heather', peaks: [[0, 320], [420, 220], [880, 240], [1280, 300]] },
    }] as never);
    const heatherTrees = heatherOps.find((o) => (o.properties as any)?.name === 'ht1-trees');
    expect(heatherTrees).toBeDefined();
    expect((heatherTrees?.properties as any)?.fillColor).toBe('#7e5a8b');

    // v31c Haiku quality upgrades:
    const darkQuoteOps = expandBatchMacros([
      { type: 'set_background', backgroundColor: 'radial(50% 45%,#2a3442,#141a24)' },
      {
        type: 'quote_card', name: 'qd', position: [140, 190],
        params: { title: 'EVERY CURVE IS A DIFFERENTIAL EQUATION AT REST', accentColor: '#f0a500' },
      },
    ] as never);
    const qdText = darkQuoteOps.find((o) => (o.properties as any)?.name === 'qd-q');
    const qdRule = darkQuoteOps.find((o) => (o.properties as any)?.name === 'qd-qrule');
    const qdLines = String((qdText?.properties as any)?.content ?? '').split('\n');
    expect((qdText?.properties as any)?.color).toBe('#f8fafc');
    expect((qdRule?.properties as any)?.fillColor).toBe('#f0a500');
    expect(qdLines[qdLines.length - 1]!.trim().length).toBeGreaterThan(6);

    const centerEmbOps = expandBatchMacros([{
      type: 'emblem_reveal', name: 'ce1', position: [640, 250],
      params: { title: 'KRONOS AERO', blades: 6, colors: { primary: '#7d8ba0', accent: '#1f4fd8' } },
    }] as never);
    const ceRing = centerEmbOps.find((o) => (o.properties as any)?.name === 'ce1-ring');
    expect((ceRing?.position as any)?.x).toBe(640);
    expect((ceRing?.position as any)?.y).toBe(250);
    expect((ceRing?.properties as any)?.strokeColor).toBe('#1f4fd8');

    const centerGearOps = expandBatchMacros([{
      type: 'gear_mechanism', name: 'cg1', position: [1000, 430], params: { planets: 3, title: 'VERIFY' },
    }] as never);
    const cgTitle = centerGearOps.find((o) => (o.properties as any)?.name === 'cg1-ttl');
    expect((cgTitle?.position as any)?.x).toBeLessThan(600);

    const autoStepOps = expandBatchMacros([{
      type: 'step_cards', name: 'as1',
      params: { steps: [{ title: '1. WITNESS COMMIT', icon: 'fan' }, { title: '2. CIRCUIT PROVE' }, { title: '3. TINY VERIFY' }] },
    }] as never);
    expect(autoStepOps.some((o) => (o.properties as any)?.name === 'as1-ico-1')).toBe(true);
    expect(autoStepOps.some((o) => (o.properties as any)?.name === 'as1-icosub-2')).toBe(true);
    expect(autoStepOps.some((o) => (o.properties as any)?.name === 'as1-ptrack')).toBe(true);
    expect(autoStepOps.some((o) => (o.properties as any)?.name === 'as1-pfill')).toBe(true);
    const asCard0 = autoStepOps.find((o) => (o.properties as any)?.name === 'as1-card-0');
    expect((asCard0?.properties as any)?.height).toBeLessThanOrEqual(340);

    const fullHeatherOps = expandBatchMacros([{
      type: 'ridge_layer', name: 'fh1', position: [0, 0],
      params: {
        baseY: 430, peaks: [[0, 300], [420, 210], [860, 240], [1280, 240]],
        biome: 'heather', fauna: { type: 'heron' }, reflect: { horizonY: 460 },
      },
    }] as never);
    const fhTreesD = String((fullHeatherOps.find((o) => (o.properties as any)?.name === 'fh1-trees')?.properties as any)?.pathData ?? '');
    const fhMaxX = Math.max(...[...fhTreesD.matchAll(/[MLQ]\s*(-?\d+(?:\.\d+)?)/g)].map((m) => Number(m[1])));
    expect(fhMaxX).toBeGreaterThan(950);
    expect(fullHeatherOps.some((o) => (o.properties as any)?.name === 'fh1-foothill')).toBe(true);
    expect(fullHeatherOps.some((o) => (o.properties as any)?.name === 'fh1-ripples')).toBe(true);
    expect(fullHeatherOps.some((o) => (o.properties as any)?.name === 'fh1-shore-reeds')).toBe(true);
    expect(fullHeatherOps.some((o) => (o.properties as any)?.name === 'fh1-fauna-0-body')).toBe(true);

    const spiralBigOps = expandBatchMacros([{
      type: 'parametric_plot', name: 'sp5', params: { preset: 'spiral' },
    }] as never);
    expect(spiralBigOps.some((o) => (o.properties as any)?.name === 'sp5-pring-0')).toBe(true);
    expect(spiralBigOps.some((o) => (o.properties as any)?.content === '-2')).toBe(true);
    expect((spiralBigOps.find((o) => (o.properties as any)?.name === 'sp5-tlbl-0')?.properties as any)?.fontSize).toBe(13);

    const flowTickOps = expandBatchMacros([{
      type: 'flow_diagram', name: 'fd2', params: { nodes: [{ label: 'A' }, { label: 'B' }, { label: 'C' }] },
    }] as never);
    const fd2Card1Anim = flowTickOps.find((o) => o.type === 'keyframe_animate' && String(o._step).includes('card-1'));
    expect((fd2Card1Anim?.keyframes as any[])[0]?.time).toBeLessThanOrEqual(0.35);
    const fd2RailD = String((flowTickOps.find((o) => (o.properties as any)?.name === 'fd2-rail')?.properties as any)?.pathData ?? '');
    expect(fd2RailD.split('M ').length).toBeGreaterThan(10);
  });

  it('expands owl character_rig with 3-tier articulated plumage wings & spring_follow and generates mechanism_3d ops', () => {
    const owlOps = expandBatchMacros([{
      type: 'character_rig', name: 'snowy', params: { preset: 'owl' },
    }] as never);
    expect(validateBatchVocabulary(owlOps)).toEqual([]);
    expect(detectBatchPropertyTypos(owlOps)).toEqual([]);

    const groupOps = owlOps.filter((o) => o.type === 'group');
    const groupNames = groupOps.map((g) => String((g as any).groupName ?? ''));
    expect(groupNames).toContain('snowy-wing-l-prim-0');
    expect(groupNames).toContain('snowy-wing-l-prim-4');
    expect(groupNames).toContain('snowy-wing-l-sec');
    expect(groupNames).toContain('snowy-wing-l-cov');
    expect(groupNames).toContain('snowy-wing-r-prim-4');
    expect(groupNames).toContain('snowy-wing-r-cov');
    for (const g of groupOps) {
      expect(Array.isArray((g as any).pivot)).toBe(true);
    }

    const springRels = owlOps.filter((o) => o.type === 'relation' && o.relationType === 'spring_follow');
    expect(springRels.length).toBe(12); // 5 primaries + 1 secondary per side × 2 wings
    for (const rel of springRels) {
      expect((rel.relationOptions as any)?.followRotation).toBe(true);
      expect((rel.relationOptions as any)?.followPosition).toBe(false);
    }

    const mechOp = {
      type: 'mechanism_3d',
      preset: 'open_differential',
      theme: 'blueprint_cyan',
      title: 'OPEN DIFFERENTIAL',
      subtitle: '40T RING / 12T PINION',
      turnStart: 1.6,
      turnEnd: 2.3,
      duration: 4.0,
      showCallouts: true,
      showReadouts: true,
    };
    expect(() => AgentBatchOperationSchema.parse(mechOp)).not.toThrow();
    expect(BATCH_OP_READS.mechanism_3d).toEqual(expect.arrayContaining(['preset', 'theme', 'turnStart', 'turnEnd', 'showCallouts', 'showReadouts']));

    const js = codeGenerator.generateAgentBatchExecute({ operations: [mechOp] } as never);
    expect(js).toContain('addWorldMechanicalMesh');
    expect(js).toContain('setKinematicDriver');
    expect(js).toContain('projectToCanvas');
    expect(js).toContain('turnRamp');
    expect(js).toContain('__ppBatchBgGrad');
    expect(js).toContain("setBackgroundColor('transparent')");
    expect(js).toContain('shadingMix: 0.92');
    expect(js).toContain('SPIDER PINION FREE BODY');
    expect(js).toContain('τL = τR = τring / 2');
    expect(js).toContain('ωL + ωR = 2·ωC');
    expect(js).toContain('creases: false');
    expect(js).toContain("sym: 'τL'");
    expect(js).toContain("sym: 'τR'");
    expect(js).not.toContain('τ_L');
    expect(js).not.toContain('τ_R');
    expect(js).toContain('coneAngleDeg: 57.9946');
    expect(js).toContain('coneAngleDeg: 32.0054');
    expect(js).toContain('coneAngleDeg: 71.5651');
    expect(js).toContain('coneAngleDeg: 18.4349');
    expect(js).toContain('phaseOffset: Math.PI / 12');
    expect(js).toContain("pinion_grp', { ry: '5.4 * t'");
    expect(js).toContain("spider_top', { ry: '-1.6 * turnRamp");
    expect(js).toContain("spider_bot', { ry: '1.6 * turnRamp");
    expect(js).toContain("'= τring / 2'");
    expect(js).toContain("'0.44'");
    expect(js).toContain("'1.56'");
    expect(js).toContain('LEFT AXLE · 50%');
    expect(js).toContain('RIGHT AXLE · 50%');
    expect(js).toContain('DRIVE PINION');
    expect(js).toContain('RING + CARRIER');
    expect(js).toContain('SPIDERS ×2');
    expect(js).toContain('#f472b6');

    const jsWithBg = codeGenerator.generateAgentBatchExecute({
      operations: [
        { type: 'set_background', backgroundColor: '#0a2a52' },
        { type: 'set_background', backgroundColor: 'linear(180deg,#0a2a52,#06182f)' },
        mechOp,
      ],
    } as never);
    expect(jsWithBg).toContain('app._world3d');
    expect(jsWithBg).toContain('appliedToWorld3D: true');

    const bevelOp = { type: 'mechanism_3d', preset: 'bevel_drive', duration: 3.5 };
    const jsBevel = codeGenerator.generateAgentBatchExecute({ operations: [bevelOp] } as never);
    expect(jsBevel).toContain('ring_gear');
    expect(jsBevel).toContain('pinion_gear');
  });

  it('upgrades geo_map fallback, chart/kpi sustained motion, 64-pad hardware_panel, and compare_slide visuals', () => {
    const geoJs = codeGenerator.generateAgentBatchExecute({
      operations: [
        {
          type: 'geo_map',
          name: 'pac',
          params: {
            region: 'trans-pacific',
            hubs: [
              { id: 'TYO', lon: 139.7, lat: 35.7 },
              { id: 'SYD', lon: 151.2, lat: -33.9 },
            ],
            routes: [{ from: 'TYO', to: 'SYD' }],
          },
        },
      ],
    } as never);
    expect(geoJs).toContain("trans_pacific: 'pacific'");
    expect(geoJs).toContain("worldHighRes");
    expect(geoJs).toContain('"-pkth-"'.replace(/"/g, "'"));
    expect(geoJs).toContain('"pac"');

    const dashOps = expandBatchMacros([
      { type: 'kpi_card', name: 'k1', position: [60, 120], params: { label: 'PPFD', value: 860 } },
      { type: 'chart', name: 'ch1', position: [60, 330], params: { title: '24H PPFD', series: [{ values: [120, 480, 640, 310], peakBadge: 'PEAK 640' }] } },
    ] as never);
    expect(dashOps.some((o) => (o.properties as any)?.name === 'k1-rail')).toBe(true);
    expect(dashOps.some((o) => (o.properties as any)?.name === 'ch1-trace-0')).toBe(true);
    expect(dashOps.some((o) => (o.properties as any)?.name === 'ch1-scan-0')).toBe(true);

    const hwOps = expandBatchMacros([
      {
        type: 'hardware_panel',
        name: 'eu',
        width: 960,
        height: 480,
        params: { title: 'EURORACK SEQUENCER', finish: 'slate', knobs: 6, pads: 64 },
      },
    ] as never);
    expect(validateBatchVocabulary(hwOps)).toEqual([]);
    expect(hwOps.some((o) => (o.properties as any)?.name === 'eu-pad-3-15')).toBe(true);
    expect(hwOps.some((o) => (o.properties as any)?.name === 'eu-ogate')).toBe(true);
    expect(hwOps.some((o) => (o.properties as any)?.name === 'eu-jn-5')).toBe(true);
    expect(hwOps.some((o) => (o.properties as any)?.name === 'eu-seqcur')).toBe(true);

    const cmpOps = expandBatchMacros([
      {
        type: 'compare_slide',
        name: 'cmp',
        width: 1120,
        height: 580,
        layout: 'two_column',
        params: {
          title: 'SUPPLY CHAIN DEMAND PLANNING',
          callout: '+19% MARGIN LIFT',
          theme: 'dark_slate',
          columns: [
            { title: 'BEFORE', bullets: ['Monthly spreadsheets', 'Manual overrides'] },
            { title: 'AFTER', bullets: ['Live telemetry graph', 'Automated reorders'] },
          ],
        },
      },
    ] as never);
    expect(validateBatchVocabulary(cmpOps)).toEqual([]);
    expect(cmpOps.some((o) => (o.properties as any)?.name === 'cmp-mgh-0-0')).toBe(true);
    expect(cmpOps.some((o) => (o.properties as any)?.name === 'cmp-mc-1')).toBe(true);
    expect(cmpOps.some((o) => (o.properties as any)?.name === 'cmp-carr-bg')).toBe(true);
    expect(cmpOps.some((o) => (o.properties as any)?.name === 'cmp-cal-halo')).toBe(true);

    // Default compare_slide uses editorial_table + light_ivory with paired header/pill entrances and Phase-2 row highlight
    const editorialCmp = expandBatchMacros([
      {
        type: 'compare_slide',
        name: 'ecmp',
        width: 1120,
        height: 580,
        params: {
          title: 'PLANNING ENGINE',
          callout: '+19% MARGIN',
          columns: [
            { title: 'LEGACY', bullets: ['Manual spreadsheets', 'Static batch'] },
            { title: 'MODERN', bullets: ['Live graph', 'Continuous flow'] },
          ],
        },
      },
    ] as never);
    expect(validateBatchVocabulary(editorialCmp)).toEqual([]);
    expect(editorialCmp.some((o) => (o.properties as any)?.name === 'ecmp-tbl')).toBe(true);
    expect(editorialCmp.some((o) => (o.properties as any)?.name === 'ecmp-rhl-0')).toBe(true);
  });

  it('expands silk_waves, upgrades geo_map cartography & kpi_card micro-viz, and supports sheet preview format', async () => {
    expect(hasBatchMacros([{ type: 'silk_waves' }])).toBe(true);
    const silkOps = expandBatchMacros([
      { type: 'silk_waves', name: 'silk', width: 1280, height: 720, duration: 4, params: { strands: 4, ripples: 2, bokeh: 6 } },
    ] as never);
    expect(validateBatchVocabulary(silkOps)).toEqual([]);
    expect(silkOps.some((o) => (o.properties as any)?.name === 'silk-ribbon-0')).toBe(true);
    expect(silkOps.some((o) => (o.properties as any)?.name === 'silk-crest-3')).toBe(true);
    expect(silkOps.some((o) => (o.properties as any)?.name === 'silk-ripple-1')).toBe(true);
    expect(silkOps.some((o) => (o.properties as any)?.name === 'silk-bokeh-5')).toBe(true);
    const crest0 = silkOps.find((o) => (o.properties as any)?.name === 'silk-crest-0');
    expect((crest0?.properties as any)?.opacity).toBeGreaterThan(0);
    for (const o of silkOps) {
      if (o.type === 'keyframe_animate') {
        const times = ((o.keyframes as Array<{ time: number }>) || []).map((k) => k.time);
        expect(times[0]).toBe(0);
        for (let i = 1; i < times.length; i++) expect(times[i]!).toBeGreaterThan(times[i - 1]!);
      }
    }

    const geoJs = codeGenerator.generateBatchOperationCode(
      { type: 'geo_map', name: 'pac', params: { region: 'pacific', hubs: [{ id: 'TYO', lon: 139.7, lat: 35.7 }], routes: [] } },
      'pac',
    );
    expect(geoJs).toContain('maxBend');
    expect(geoJs).toContain('PACIFIC OCEAN');
    expect(geoJs).toContain('0° EQ');
    expect(geoJs).toContain('autoCoords');

    const kpiOps = expandBatchMacros([
      { type: 'kpi_card', name: 'k_def', position: [60, 120], width: 340, height: 160, params: { label: 'LATENCY', value: 18 } },
      { type: 'kpi_card', name: 'k_mw', position: [60, 320], width: 340, height: 160, params: { label: 'LOAD', value: 64, viz: { type: 'micro_bars', values: [0.4, 0.65, 0.85, 1.0] } } },
      { type: 'kpi_card', name: 'k_pct', position: [420, 120], width: 340, height: 160, params: { label: 'UPTIME', value: 99.9, unit: '%', viz: { type: 'ring', percent: 99.9 } } },
    ] as never);
    expect(kpiOps.some((o) => (o.properties as any)?.name === 'k_def-mw-0')).toBe(false);
    expect(kpiOps.some((o) => (o.properties as any)?.name === 'k_mw-mw-0')).toBe(true);
    expect(kpiOps.some((o) => (o.properties as any)?.name === 'k_mw-mw-3')).toBe(true);
    const ringCenter = kpiOps.find((o) => (o.properties as any)?.name === 'k_pct-ring-center');
    expect((ringCenter?.properties as any)?.content).toBe('OK');

    const { AgentExportInputSchema } = await import('../../types/schemas.js');
    expect(AgentExportInputSchema.parse({ format: 'sheet', duration: 4, fps: 30 }).format).toBe('sheet');
    const { handleToolCall } = await import('../../tools/handlers.js');
    const res = await handleToolCall('pinepaper_agent_export', { format: 'sheet', duration: 4 }, { executionMode: 'code' } as never);
    expect(res.isError).not.toBe(true);
    const txt = (res.content[0] as { text: string }).text;
    expect(txt).toContain('Preview contact sheet');
  });

  it('eliminates keyframe property_gaps across macros and infers Lissajous / micro-viz defaults', () => {
    const ops = expandBatchMacros([
      {
        type: 'compose_graph',
        register: 'editorial_light',
        components: [
          { id: 'k1', componentType: 'kpi_tile', params: { label: 'UPTIME', value: 99.4, unit: '%' } },
          { id: 'k2', componentType: 'kpi_tile', params: { label: 'THROUGHPUT', value: 412, unit: 'req/s' } },
          { id: 'sp', componentType: 'series_plot', params: { title: 'Latency', series: [{ label: 'p95', values: [18, 22, 19, 25, 21] }] } },
        ],
      },
      { type: 'kpi_card', name: 'kc1', position: [60, 400], width: 320, height: 150, params: { label: 'ERROR RATE', value: 0.4, unit: '%' } },
      { type: 'chart', name: 'ch1', position: [420, 400], width: 420, height: 180, params: { title: 'Load', series: [{ label: 'cpu', values: [20, 40, 35, 60] }] } },
      { type: 'compare_slide', name: 'cs1', position: [860, 400], width: 360, height: 180, params: { title: 'Diff', columns: [{ title: 'A', bullets: ['x'] }, { title: 'B', bullets: ['y'] }] } },
    ] as never);

    expect(validateBatchVocabulary(ops)).toEqual([]);
    for (const op of ops) {
      if (op.type !== 'keyframe_animate' || !Array.isArray(op.keyframes) || op.keyframes.length < 2) continue;
      const keySets = (op.keyframes as Array<{ properties?: Record<string, unknown> }>).map((kf) =>
        Object.keys(kf.properties ?? {}).sort().join(','),
      );
      expect(new Set(keySets).size).toBe(1);
    }

    // Percentage kpi_tile gets ring micro-viz; numeric kpi_tile gets right-aligned bars/sparkline; single-series gets endpointBadge
    expect(ops.some((o) => String((o.properties as any)?.name || '').includes('-ring'))).toBe(true);
    expect(ops.some((o) => /-(mw|spark)/.test(String((o.properties as any)?.name || '')))).toBe(true);
    expect(ops.some((o) => String((o.properties as any)?.name || '').includes('-dot-0'))).toBe(true);
    expect(ops.some((o) => String((o.properties as any)?.name || '').includes('-pill-0'))).toBe(true);

    // parametric_plot infers lissajous from xExpr/yExpr without preset and honors curveColor + drawDuration
    const lisOps = expandBatchMacros([
      {
        type: 'parametric_plot',
        name: 'lis',
        position: [100, 80],
        width: 800,
        height: 520,
        params: {
          title: 'Phase Portrait',
          xExpr: 'cos(3*t)',
          yExpr: 'sin(2*t)',
          curveColor: '#a855f7',
          drawDuration: 2.5,
        },
      },
    ] as never);
    expect(validateBatchVocabulary(lisOps)).toEqual([]);
    const curve = lisOps.find((o) => (o.properties as any)?.name === 'lis-curve');
    expect((curve?.properties as any)?.strokeColor).toBe('#a855f7');
    const curveAnim = lisOps[lisOps.indexOf(curve!) + 1];
    expect(curveAnim?.type).toBe('keyframe_animate');
    const lastKfTime = (curveAnim?.keyframes as Array<{ time: number }>).slice(-1)[0]?.time ?? 0;
    expect(lastKfTime).toBeGreaterThanOrEqual(2.5);
    expect(lastKfTime).toBeLessThanOrEqual(3.2);
  });

  it('normalizes geo_map cities/routes/corridor bounds, lower_third name aliases/hold, and multi-asset batch ops', async () => {
    // 1. geo_map accepts string cities + tuple routes + computes corridor fitBounds + hides basin watermark
    const geoStrOps = expandBatchMacros([
      {
        type: 'geo_map',
        name: 'eu',
        region: 'europe',
        params: {
          cities: ['LONDON', 'PARIS', 'ZURICH', 'FRANKFURT', 'MILAN'],
          routes: [['LONDON', 'PARIS'], ['PARIS', 'ZURICH'], ['ZURICH', 'MILAN']],
        },
      },
    ] as never);
    const gmStr = geoStrOps.find((o) => o.type === 'geo_map') as Record<string, any>;
    expect(Array.isArray(gmStr.params.hubs)).toBe(true);
    expect(gmStr.params.hubs.length).toBe(5);
    expect(gmStr.params.routes).toEqual([
      { from: 'LONDON', to: 'PARIS' },
      { from: 'PARIS', to: 'ZURICH' },
      { from: 'ZURICH', to: 'MILAN' },
    ]);
    expect(Array.isArray(gmStr.params.fitBounds)).toBe(true);
    expect(gmStr.params.showRegionWatermark).toBe(false);
    const geoJs = codeGenerator.generateBatchOperationCode(gmStr as never, 0);
    expect(geoJs).toContain('ZURICH');

    // 2. lower_third resolves name+title aliases, expands plate width, and holds visible through sustainEnd
    const ltOps = expandBatchMacros([
      {
        type: 'lower_third',
        name: 'lt',
        params: { name: 'KENJI TAKAHASHI', title: 'HEAD OF MACRO STRATEGY', accentColor: '#0047ab' },
      },
    ] as never);
    expect(validateBatchVocabulary(ltOps)).toEqual([]);
    const ltTitle = ltOps.find((o) => (o.properties as any)?.name === 'lt-ttl');
    const ltSub = ltOps.find((o) => (o.properties as any)?.name === 'lt-sub');
    expect((ltTitle?.properties as any)?.content).toBe('KENJI TAKAHASHI');
    expect((ltSub?.properties as any)?.content).toBe('HEAD OF MACRO STRATEGY');
    const ltTitleAnim = ltOps[ltOps.indexOf(ltTitle!) + 1] as { keyframes: Array<{ time: number; properties: Record<string, unknown> }> };
    const ltLast = ltTitleAnim.keyframes[ltTitleAnim.keyframes.length - 1]!;
    expect(ltLast.time).toBeGreaterThanOrEqual(3.6);
    expect(ltLast.properties.opacity).toBe(1);

    // 3. Multi-asset batch ops (import_image, import_svg, import_video, media) allocate $N slots and emit valid code
    const { normalizeBatchOperationNames } = await import('../../tools/batch-op-names.js');
    const normRes = normalizeBatchOperationNames({
      operations: [
        { type: 'add_image', src: 'data:image/png;base64,iVBORw0KGgo=', position: [640, 360], maxWidth: 600, name: 'photo' },
        { type: 'add_svg', svgString: '<svg width="40" height="40"><circle cx="20" cy="20" r="10"/></svg>', position: [200, 120], name: 'badge' },
        { type: 'upload_video', path: 'data:video/mp4;base64,AAAA', fit: 'cover', clipInPoint: 0, clipOutPoint: 4, name: 'clip' },
        { type: 'keyframe_animate', itemId: '$0', keyframes: [{ time: 0, properties: { opacity: 0 } }, { time: 0.5, properties: { opacity: 1 } }] },
        { type: 'media', action: 'apply_track_matte', itemId: '$2', matteId: '$0', live: true },
      ],
    });
    const normOps = normRes.args.operations as Array<Record<string, unknown>>;
    expect(normOps[0]!.type).toBe('import_image');
    expect(normOps[0]!.url).toBe('data:image/png;base64,iVBORw0KGgo=');
    expect(normOps[1]!.type).toBe('import_svg');
    expect(normOps[2]!.type).toBe('import_video');
    expect(validateBatchVocabulary(normOps)).toEqual([]);
    const code = codeGenerator.generateAgentBatchExecute({ operations: normOps } as never);
    expect(code).toContain('app.imageTools');
    expect(code).toContain('app.importSVG');
    expect(code).toContain('A.uploadVideo');
    expect(code).toContain('__ref(2)');
    expect(code).toContain('__ref(0)');
  });

  it('avoids __ref TDZ on media $N refs, counts import_* slots in batch-refs, and expands reels_captions & gallery_frame', async () => {
    const { PinePaperCodeGenerator } = await import('../../types/code-generator.js');
    const { findBadItemRefs } = await import('../../cli/batch-refs.js');
    const codeGenerator = new PinePaperCodeGenerator();

    // 1. generateAgentBatchExecute with media action targeting $0 must use __mediaRef (no TDZ `const __ref = __ref(0)`)
    const mediaCode = codeGenerator.generateAgentBatchExecute({
      operations: [
        { type: 'import_video', url: 'https://example.com/v.mp4', fit: 'cover' },
        { type: 'media', action: 'set_clip', itemId: '$0', inPoint: 0.5, outPoint: 3.5 },
      ],
    } as never);
    expect(mediaCode).toContain('const __mediaRef = __ref(0)');
    expect(mediaCode).not.toContain('const __ref = __ref(0)');

    // 2. findBadItemRefs counts import_image, import_svg, import_video, and upload_video media as 1 slot each
    const refsOps: Array<Record<string, unknown>> = [
      { type: 'import_image', url: 'https://example.com/a.png' },
      { type: 'import_svg', svgString: '<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"/>' },
      { type: 'import_video', url: 'https://example.com/c.mp4' },
      { type: 'media', action: 'set_clip', id: '$2', inPoint: 0, outPoint: 2 },
      { type: 'keyframe_animate', itemId: '$1', keyframes: [{ time: 0, properties: { opacity: 0 } }, { time: 1, properties: { opacity: 1 } }] },
    ];
    expect(findBadItemRefs(refsOps)).toEqual([]);
    expect(findBadItemRefs([...refsOps, { type: 'keyframe_animate', itemId: '$3', keyframes: [{ time: 0, properties: { opacity: 1 } }] }])).toHaveLength(1);

    // 3. reels_captions & gallery_frame macro expansion & vocabulary check
    const rawMacroOps = normalizeBatchOperationNames({
      operations: [
        { type: 'set_canvas_size', width: 1080, height: 1920 },
        { type: 'set_background', backgroundColor: '#0b1025' },
        {
          type: 'karaoke_captions',
          width: 920,
          pillText: 'FOUNDER NOTES · EP 42',
          waveformBars: 14,
          words: ['SPEED', 'BEATS', 'PERFECTION'],
          progressSegments: 3,
          cornerMarkers: true,
          duration: 5,
        },
        {
          type: 'pip_card',
          width: 720,
          height: 720,
          imageUrl: 'https://example.com/card.jpg',
          svgString: '<svg xmlns="http://www.w3.org/2000/svg" width="80" height="80"><circle cx="40" cy="40" r="30"/></svg>',
          kicker: 'CURATED · 2026',
          title: 'Studio Edition',
          badgeText: 'FEATURED',
          kenBurns: true,
          duration: 5,
        },
      ],
    }).args.operations as Array<Record<string, unknown>>;

    expect(rawMacroOps[2]!.type).toBe('reels_captions');
    expect(rawMacroOps[3]!.type).toBe('gallery_frame');
    expect(hasBatchMacros(rawMacroOps as never)).toBe(true);
    const expanded = expandBatchMacros(rawMacroOps);
    expect(validateBatchVocabulary(expanded)).toEqual([]);
    expect(expanded.some((o) => o.type === 'import_image')).toBe(true);
    expect(expanded.some((o) => o.type === 'import_svg')).toBe(true);
    expect(expanded.some((o) => o.type === 'keyframe_animate')).toBe(true);
  });

  it('expands compare_slide with before/after params without triggering step_cards empty-steps error', () => {
    const expanded = expandBatchMacros([
      { type: 'set_canvas_size', width: 1080, height: 1920 },
      {
        type: 'compare_slide',
        params: {
          title: 'BEFORE VS AFTER',
          before: { title: 'BEFORE', bullets: ['Cluttered'] },
          after: { title: 'AFTER', bullets: ['Crisp'] },
        },
      },
    ]);
    expect(expanded.length).toBeGreaterThan(2);
    expect(validateBatchVocabulary(expanded)).toEqual([]);
  });

  it('silk_waves screens by default and draws plainly with blend "normal", for a light ground', () => {
    const blends = (params: Record<string, unknown>) => (expandBatchMacros([{ type: 'silk_waves', params } as never]) as Array<Record<string, any>>)
      .filter((o) => o.type === 'create' && o.properties?.blendMode).map((o) => o.properties.blendMode);
    expect(new Set(blends({}))).toEqual(new Set(['screen']));
    expect(new Set(blends({ blend: 'normal' }))).toEqual(new Set(['normal']));
  });

  it('compare_slide writes no chart caption the caller did not give', () => {
    const texts = (cols: unknown[]) => (expandBatchMacros([{ type: 'compare_slide', height: 500, params: { title: 'VS', layout: 'two_column', columns: cols } } as never]) as Array<Record<string, any>>)
      .filter((o) => o.type === 'create' && o.itemType === 'text').map((o) => String(o.properties?.content));
    const plain = texts([{ title: 'BEFORE', bullets: ['Manual'] }, { title: 'AFTER', bullets: ['Live'] }]);
    expect(plain.some((t) => /TELEMETRY|BASELINE|SNAPSHOT/.test(t))).toBe(false);
    expect(texts([{ title: 'BEFORE', bullets: ['Manual'], vizLabel: 'SNAP' }, { title: 'AFTER', bullets: ['Live'], vizLabel: 'STREAM' }])).toEqual(expect.arrayContaining(['SNAP', 'STREAM']));
  });

  describe('mechanism_3d presets and custom parts', () => {
    const gen = (op: Record<string, unknown>) => codeGenerator.generateAgentBatchExecute({ operations: [{ type: 'mechanism_3d', ...op }] } as never);

    it('custom parts draw no preset title, callouts or readouts', () => {
      const js = gen({ params: { parts: [{ kind: 'bevel_gear', id: 'g1', teeth: 20 }], drivers: { g1: { ry: '-5.4 * t' } } } });
      expect(js).toContain('const _preset = "custom"');
      expect(js).not.toContain('OPEN DIFFERENTIAL');
      expect(js).not.toContain('BEVEL GEAR DRIVE');
      expect(js).toContain("_preset === 'open_differential' && _proj");
    });

    it('a requested title still shows over custom parts', () => {
      expect(gen({ title: 'MY GEARBOX', params: { parts: [{ kind: 'spur_gear' }] } })).toContain('MY GEARBOX');
    });

    it('reports refused parts and drivers, and drivers on unknown ids', () => {
      const js = gen({ params: { parts: [{ kind: 'bevel_gear' }], drivers: { mesh_1: { ry: 't' } } } });
      expect(js).toContain("_mechErrors.push('part '");
      expect(js).toContain('no part has that id');
      expect(js).toContain('_dr.ok === false');
      expect(js).toContain('if (_mechErrors.length)');
    });

    it('bevel_drive turns its output group about the crown axis, not the world origin', () => {
      const js = gen({ preset: 'bevel_drive' });
      expect(js).toContain("addWorldGroup({ id: 'out_grp', position: [0, _cy, 0]");
      expect(js).not.toContain("addWorldGroup({ id: 'out_grp', position: [0, 0, 0]");
    });

    it('widens the preset field of view on studios that crop exports through the live view, unless fov is given', () => {
      expect(gen({})).toContain('_camFov = 2 * Math.atan(Math.tan(_camFov * Math.PI / 360) * _vr)');
      expect(gen({ camera: { fov: 40 } })).toContain('const _camCfg = {"fov":40}');
    });

    it('callouts are mapped from the 3D canvas aspect onto the frame', () => {
      const js = gen({});
      expect(js).toContain('(_wc.width / _wc.height) / (_w / _h)');
      expect(js).toContain('app.capabilities.world3dExportCropsToFrame === true) {');
      expect(js).toContain('_projSkipped = true; return null;');
      expect(js).toContain('app.capabilities.world3dExportCropsThroughLiveView === true) return _p;');
      expect(js).toContain('could not place them on the parts');
    });
  });
});
