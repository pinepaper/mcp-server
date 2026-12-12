import { describe, it, expect } from 'bun:test';
import { expandBatchMacros, hasBatchMacros } from '../../tools/batch-macros.js';
import { compileBatchTimelines } from '../../tools/timeline.js';
import { normalizeBatchLineAliases } from '../../types/code-generator.js';
import { CREATE_KNOWN_KEYS } from '../../tools/create-known-keys.js';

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
    expect(k2Times[1]).toBeCloseTo(0.65, 2);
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
          reflect: { horizonY: 470, opacity: 0.28, scaleY: -0.55 },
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
      expect((wing?.properties as Record<string, unknown>)?.reflect).toEqual({ horizonY: 470, opacity: 0.28, scaleY: -0.55 });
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
});

describe('shader items', () => {
  it('refuse a name the studio does not draw, and name the ones it does', async () => {
    const { codeGenerator, SHADER_ITEM_NAMES } = await import('../../types/code-generator.js');
    const code = codeGenerator.generateCreateItem({ itemType: 'shader', position: { x: 0, y: 0 }, properties: { shader: 'sunbeams' } } as never);
    expect(code).toContain('success: false');
    expect(code).toContain('sunbeams');
    expect(code).toContain('is not one the studio draws');
    for (const n of ['water', 'liquid_metal', 'heatmap', 'gem_smoke', 'room']) expect(SHADER_ITEM_NAMES).toContain(n);
    const ok = codeGenerator.generateCreateItem({ itemType: 'shader', position: { x: 0, y: 0 }, properties: { shader: 'water' } } as never);
    expect(ok).toContain("app.create('rectangle'");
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
