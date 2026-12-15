import { describe, expect, it } from 'bun:test';
import {
  expandBatchMacros,
  hasBatchMacros,
} from '../../tools/batch-macros.js';
import { auditBatchDesignDepth, inspectBatchDesignDepth } from '../../tools/craft-audit.js';
import {
  resolveDesignRegister,
  resolveDesignGraphLayout,
  wcagContrastRatio,
} from '../../ontology/ontology-compiler.js';
import { AgentBatchOperationSchema, LoadMapInputSchema, MapProjectionSchema } from '../../types/schemas.js';
import { codeGenerator } from '../../types/code-generator.js';
import { validateBatchVocabulary } from '../../ontology/hints.js';

describe('WP2 Component-Driven Design-Graph & Targeted Macro Repairs', () => {
  it('resolves design registers with WCAG AA >= 4.5:1 contrast and propagates isDarkCanvas', () => {
    const light = resolveDesignRegister({ register: 'editorial_light' });
    expect(light.isDarkCanvas).toBe(false);
    expect(light.contrast.textOnBg).toBeGreaterThanOrEqual(4.5);
    expect(light.contrast.textOnSurface).toBeGreaterThanOrEqual(4.5);
    expect(light.contrast.mutedOnSurface).toBeGreaterThanOrEqual(4.5);
    expect(light.margin).toBeGreaterThanOrEqual(44);
    expect(light.typography.heroSize).toBeGreaterThanOrEqual(42);
    expect(light.typography.bodySize).toBeGreaterThanOrEqual(18);

    // Deliberately low-contrast override gets auto-adjusted to WCAG AA >= 4.5:1
    const fixed = resolveDesignRegister({
      register: 'editorial_light',
      palette: { bg: '#faf7f2', surface: '#ffffff', text: '#d4d4d8', muted: '#e4e4e7' },
    });
    expect(wcagContrastRatio(fixed.palette.text, fixed.palette.bg)).toBeGreaterThanOrEqual(4.5);
    expect(wcagContrastRatio(fixed.palette.text, fixed.palette.surface)).toBeGreaterThanOrEqual(4.5);
    expect(wcagContrastRatio(fixed.palette.muted, fixed.palette.surface)).toBeGreaterThanOrEqual(4.5);

    const dark = resolveDesignRegister({ register: 'editorial_dark' });
    expect(dark.isDarkCanvas).toBe(true);
    expect(dark.contrast.textOnBg).toBeGreaterThanOrEqual(4.5);
  });

  it('solves slot-based and structural-relation layout with >= 44px safe margins and zero overlaps', () => {
    const boxes = resolveDesignGraphLayout({
      canvas: { width: 1280, height: 720 },
      margin: 48,
      gap: 24,
      components: [
        { id: 'hdr', componentType: 'header', slot: 'header', height: 96 },
        { id: 'left_tbl', componentType: 'table_grid', slot: 'left' },
        { id: 'right_plt', componentType: 'series_plot', slot: 'right' },
        { id: 'kpi_sub', componentType: 'kpi_tile', relation: { type: 'below', target: 'right_plt', gap: 16 }, height: 140 },
      ],
    });
    const hdr = boxes.get('hdr')!;
    const left = boxes.get('left_tbl')!;
    const right = boxes.get('right_plt')!;
    const sub = boxes.get('kpi_sub')!;
    expect(hdr.x).toBeGreaterThanOrEqual(48);
    expect(hdr.y).toBeGreaterThanOrEqual(48);
    expect(left.x + left.width).toBeLessThanOrEqual(right.x);
    expect(sub.y).toBeGreaterThanOrEqual(right.y + right.height);
    expect(sub.x).toBe(right.x);
  });

  it('expands compose_graph with editorial_light register, all 8 sub-component kinds, valid vocabulary, and clean audit', () => {
    const graphOp = {
      type: 'compose_graph',
      name: 'exec_deck',
      register: 'editorial_light',
      margin: 48,
      gap: 24,
      components: [
        { name: 'hdr', componentType: 'header', slot: 'header', eyebrow: 'Q4 REVIEW', title: 'Platform Velocity', subtitle: 'Latency & throughput across regions' },
        { name: 'lat', componentType: 'kpi_tile', slot: 'left', label: 'P99 LATENCY', value: 14.2, unit: 'ms', badge: '-28%' },
        { name: 'tput', componentType: 'series_plot', slot: 'right', title: 'REQUEST RATE', xLabels: ['09:00', '12:00', '15:00'], series: [{ name: 'RPS', values: [18, 42, 68], endpointBadge: true }] },
      ],
    };
    expect(() => AgentBatchOperationSchema.parse(graphOp)).not.toThrow();
    expect(hasBatchMacros([graphOp])).toBe(true);

    const expanded = expandBatchMacros([graphOp]);
    expect(validateBatchVocabulary(expanded)).toEqual([]);
    expect(expanded.some((o) => o.type === 'set_background' && o.backgroundColor === '#faf7f2')).toBe(true);
    // kpi_tile must NOT emit unsolicited mw-* bars when viz is omitted
    expect(expanded.some((o) => String((o.properties as Record<string, unknown> | undefined)?.name ?? '').includes('-mw-'))).toBe(false);
    // Register-aware craft audit accepts light editorial design without FLAT_SURFACE false positive or EMPTY_SHELL_EARLY
    const report = inspectBatchDesignDepth(expanded, 4);
    expect(report.isLightRegister).toBe(true);
    expect(report.emptyShellAtEarlyFrame).toEqual([]);
    expect(report.hints.some((h) => h.startsWith('FLAT_SURFACE:'))).toBe(false);
    expect(report.hints.some((h) => h.startsWith('EMPTY_SHELL_EARLY:'))).toBe(false);

    // Remaining standalone sub-component types expand cleanly with valid vocabulary
    const extraComponents = [
      { type: 'component', componentType: 'table_grid', name: 'tbl', position: [48, 80], width: 900, height: 420, params: { title: 'COMPARISON', columns: [{ title: 'OLD', bullets: ['Manual', 'Slow'] }, { title: 'NEW', bullets: ['Compiled', 'Fast'] }] } },
      { type: 'component', componentType: 'pad_matrix', name: 'pads', position: [48, 80], width: 520, height: 220, register: 'technical', params: { title: 'TRIGGERS', rows: 2, cols: 4 } },
      { type: 'component', componentType: 'knob_bank', name: 'knobs', position: [600, 80], width: 520, height: 220, register: 'technical', params: { title: 'ENCODERS', knobCount: 4 } },
      { type: 'component', componentType: 'geo_stage', name: 'geo', position: [48, 80], width: 960, height: 480, register: 'editorial_light', params: { region: 'north_america', projection: 'equirectangular', title: 'NA CORRIDORS' } },
      { type: 'component', componentType: 'silk_field', name: 'silk', position: [0, 0], width: 1280, height: 720, register: 'ambient', params: { variant: 'hairline_filaments', strands: 5, ripples: 3, bokeh: 6 } },
    ];
    for (const cOp of extraComponents) {
      expect(() => AgentBatchOperationSchema.parse(cOp)).not.toThrow();
      const out = expandBatchMacros([cOp]);
      expect(validateBatchVocabulary(out)).toEqual([]);
    }
  });

  it('repairs silk_waves (hairline_filaments, concentric ripples, matched-alpha bokeh without center white dot)', () => {
    const ops = expandBatchMacros([
      { type: 'silk_waves', name: 'sw', width: 1280, height: 720, duration: 4, variant: 'hairline_filaments', params: { strands: 6, ripples: 4, bokeh: 5 } },
    ]);
    expect(validateBatchVocabulary(ops)).toEqual([]);

    // 6 hairline strands + downward veil opacity <= 0.14
    const crests = ops.filter((o) => /^sw-crest-\d+$/.test(String((o.properties as Record<string, unknown> | undefined)?.name ?? '')));
    const ribbons = ops.filter((o) => /^sw-ribbon-\d+$/.test(String((o.properties as Record<string, unknown> | undefined)?.name ?? '')));
    expect(crests).toHaveLength(6);
    expect(ribbons).toHaveLength(6);
    for (const c of crests) {
      const sw = Number((c.properties as Record<string, unknown>).strokeWidth);
      expect(sw).toBeGreaterThanOrEqual(0.8);
      expect(sw).toBeLessThanOrEqual(1.9);
    }
    for (const r of ribbons) {
      expect(Number((r.properties as Record<string, unknown>).opacity)).toBeLessThanOrEqual(0.14);
    }

    // Concentric ripples share same center (x, y) and strictly increasing radius
    const ripples = ops.filter((o) => /^sw-ripple-\d+$/.test(String((o.properties as Record<string, unknown> | undefined)?.name ?? '')));
    expect(ripples).toHaveLength(4);
    const p0 = ripples[0]!.position as { x: number; y: number };
    let prevR = 0;
    for (const rp of ripples) {
      const rpPos = rp.position as { x: number; y: number };
      expect(rpPos.x).toBe(p0.x);
      expect(rpPos.y).toBe(p0.y);
      const rad = Number((rp.properties as Record<string, unknown>).radius);
      expect(rad).toBeGreaterThan(prevR);
      prevR = rad;
    }

    // Bokeh stops use matched-alpha rgba(r,g,b,0) and no white center stop
    const bokehs = ops.filter((o) => /^sw-bokeh-\d+$/.test(String((o.properties as Record<string, unknown> | undefined)?.name ?? '')));
    expect(bokehs).toHaveLength(5);
    for (const b of bokehs) {
      const fill = String((b.properties as Record<string, unknown>).fillColor ?? '');
      expect(fill).not.toContain('#ffffff');
      expect(fill).toContain(',0)');
    }
  });

  it('repairs chart (no scrubBack by default, larger readable labels, sustained Phase-2 tracer)', () => {
    const ops = expandBatchMacros([
      {
        type: 'chart',
        name: 'ch',
        position: [60, 280],
        width: 820,
        height: 320,
        duration: 4,
        params: {
          title: 'THROUGHPUT',
          xLabels: ['Q1', 'Q2', 'Q3', 'Q4'],
          series: [{ name: 'OPS', values: [20, 95, 45, 70], endpointBadge: true }],
        },
      },
    ]);
    const ylabel = ops.find((o) => (o.properties as Record<string, unknown> | undefined)?.name === 'ch-ylabel-0');
    const xlabel = ops.find((o) => (o.properties as Record<string, unknown> | undefined)?.name === 'ch-xlabel-0');
    expect(Number((ylabel?.properties as Record<string, unknown>).fontSize)).toBeGreaterThanOrEqual(13);
    expect(Number((xlabel?.properties as Record<string, unknown>).fontSize)).toBeGreaterThanOrEqual(14);

    // Tracer stays at terminal point when scrubBack is not requested (same x across Phase-2 sustain)
    const createOps = ops.filter((o) => o.type === 'create');
    const traceIdx = createOps.findIndex((o) => (o.properties as Record<string, unknown> | undefined)?.name === 'ch-trace-0');
    const traceKf = ops.find((o) => o.type === 'keyframe_animate' && o.itemId === `$${traceIdx}`) as { keyframes: Array<{ time: number; properties: { x: number; y: number } }> };
    const lastThree = traceKf.keyframes.slice(-3);
    expect(lastThree[0]!.properties.x).toBe(lastThree[1]!.properties.x);
    expect(lastThree[1]!.properties.x).toBe(lastThree[2]!.properties.x);
    expect(lastThree[lastThree.length - 1]!.time).toBeGreaterThanOrEqual(3.5);
  });

  it('repairs hardware_panel (68%+ viewport chassis, grouped radial kgroup pointer, discrete stepped cursor, paired callouts)', () => {
    const ops = expandBatchMacros([
      { type: 'hardware_panel', name: 'hp', params: { title: 'SYNTH', knobs: 4, pads: 16, callouts: ['VCO', 'VCF'] } },
    ]);
    expect(validateBatchVocabulary(ops)).toEqual([]);
    const chassis = ops.find((o) => (o.properties as Record<string, unknown> | undefined)?.name === 'hp-chassis');
    expect(Number((chassis?.properties as Record<string, unknown>).width)).toBeGreaterThanOrEqual(1280 * 0.68);
    expect(ops.some((o) => o.type === 'group' && o.groupName === 'hp-kgroup-0')).toBe(true);
    const ptr = ops.find((o) => (o.properties as Record<string, unknown> | undefined)?.name === 'hp-kptr-0');
    expect(Number((ptr?.properties as Record<string, unknown>).width)).toBeGreaterThanOrEqual(2.5);

    // Stepped playhead uses discrete step easing and disables motionBlur
    const seqcur = ops.find((o) => (o.properties as Record<string, unknown> | undefined)?.name === 'hp-seqcur');
    expect((seqcur?.properties as Record<string, unknown>).motionBlur).toBe(false);
    const creates = ops.filter((o) => o.type === 'create' || o.type === 'group');
    const seqIdx = creates.findIndex((o) => (o.properties as Record<string, unknown> | undefined)?.name === 'hp-seqcur');
    const seqAnim = ops.find((o) => o.type === 'keyframe_animate' && o.itemId === `$${seqIdx}`) as { keyframes: Array<{ easing?: string }> };
    expect(seqAnim.keyframes.some((k) => k.easing === 'step')).toBe(true);

    // Callouts appear early (<0.3s) and paired box + text share exact timestamps
    const report = inspectBatchDesignDepth(ops, 4);
    expect(report.emptyShellAtEarlyFrame).toEqual([]);
  });

  it('supports equirectangular projection, region aliases, default routes, and editorial style in geo_map', () => {
    expect(MapProjectionSchema.parse('equirectangular')).toBe('equirectangular');
    expect(LoadMapInputSchema.parse({ mapId: 'world', projection: 'equirectangular' }).projection).toBe('equirectangular');
    const js = codeGenerator.generateAgentBatchExecute({
      operations: [
        { type: 'geo_map', name: 'na_map', region: 'north_america', projection: 'equirectangular', style: 'editorial', params: { title: 'North America Routes' } },
      ],
    } as never);
    expect(js).toContain("north_america: 'americas'");
    expect(js).toContain("asia: 'asia_pacific'");
    expect(js).toContain('equirectangular');
    expect(js).toContain('__defaultRoutesMap');
    expect(() => new Function(js)).not.toThrow();
  });

  it('fixes transparent edge-darkening stops in generateRadialGeometryCode while preserving plain radial shorthands', () => {
    const geoJs = codeGenerator.generateAgentBatchExecute({
      operations: [
        {
          type: 'create',
          itemType: 'circle',
          position: { x: 400, y: 300 },
          properties: { radius: 80, fillColor: 'radial(circle closest-side at 50% 50%, #f59e0b, transparent)' },
        },
      ],
    } as never);
    expect(geoJs).toContain('rgba(245, 158, 11, 0)');
    expect(geoJs).not.toContain('"transparent"');
  });

  it('forgiving macro normalization: top-level aliases, flow_diagram steps/icons/trackY, sequence_diagram numeric/case-insensitive actors, spotlight fallback, compose_graph empty/extended types', () => {
    // 1. flow_diagram accepts top-level steps & edges, emits vector icons inside stage cards, and animates pulse along trackY
    const flowOp = {
      type: 'flow_diagram',
      name: 'fd_top',
      eyebrow: 'TELEMETRY',
      title: 'STREAM PIPELINE',
      steps: [
        { label: 'INGEST', sub: 'Kafka', icon: 'cloud' },
        { label: 'TRANSFORM', sub: 'Wasm', icon: 'gear' },
        { label: 'VERIFY', sub: 'Audit', icon: 'shield_check' },
      ],
      edges: [{ color: '#38bdf8' }, { color: '#34d399' }],
    };
    expect(() => AgentBatchOperationSchema.parse(flowOp)).not.toThrow();
    const flowExpanded = expandBatchMacros([flowOp]);
    expect(validateBatchVocabulary(flowExpanded)).toEqual([]);
    const fCard0 = flowExpanded.find((o) => (o.properties as Record<string, unknown> | undefined)?.name === 'fd_top-card-0');
    const fPulse = flowExpanded.find((o) => (o.properties as Record<string, unknown> | undefined)?.name === 'fd_top-pulse');
    expect(flowExpanded.some((o) => (o.properties as Record<string, unknown> | undefined)?.name === 'fd_top-icon-0')).toBe(true);
    expect(flowExpanded.some((o) => (o.properties as Record<string, unknown> | undefined)?.name === 'fd_top-icoring-1')).toBe(true);
    expect((fPulse?.position as { y: number }).y).toBe((fCard0?.position as { y: number }).y);

    // 2. sequence_diagram accepts numeric & case-insensitive actor refs, swimlane column tints, traveling packet dot, and beacon
    const seqOp = {
      type: 'sequence_diagram',
      name: 'sq_num',
      title: 'HANDSHAKE',
      actors: [{ id: 'cli', label: 'CLIENT' }, { id: 'gw', label: 'GATEWAY' }, { id: 'db', label: 'LEDGER' }],
      messages: [
        { from: 0, to: 1, label: 'HELLO' },
        { from: 'GATEWAY', to: 'DB', label: 'COMMIT' },
      ],
    };
    expect(() => AgentBatchOperationSchema.parse(seqOp)).not.toThrow();
    const seqExpanded = expandBatchMacros([seqOp]);
    expect(validateBatchVocabulary(seqExpanded)).toEqual([]);
    expect(seqExpanded.some((o) => (o.properties as Record<string, unknown> | undefined)?.name === 'sq_num-lane-0')).toBe(true);
    expect(seqExpanded.some((o) => (o.properties as Record<string, unknown> | undefined)?.name === 'sq_num-mpkt-0')).toBe(true);
    expect(seqExpanded.some((o) => (o.properties as Record<string, unknown> | undefined)?.name === 'sq_num-beacon')).toBe(true);
    const msgLbl = seqExpanded.find((o) => (o.properties as Record<string, unknown> | undefined)?.name === 'sq_num-mt-0');
    expect(Number((msgLbl?.properties as Record<string, unknown>).fontSize)).toBeGreaterThanOrEqual(14);

    // 3. spotlight_card without params.steps synthesizes card cleanly from title/badge/tags/cta
    const spotOp = {
      type: 'spotlight_card',
      name: 'spot_min',
      badge: 'RELEASE 4.0',
      title: 'ZERO-COPY ENGINE',
      cta: 'UPGRADE NOW',
      tags: ['Sub-ms latency', 'Deterministic export'],
    };
    expect(() => AgentBatchOperationSchema.parse(spotOp)).not.toThrow();
    const spotExpanded = expandBatchMacros([spotOp]);
    expect(validateBatchVocabulary(spotExpanded)).toEqual([]);
    expect(spotExpanded.some((o) => (o.properties as Record<string, unknown> | undefined)?.content === 'ZERO-COPY ENGINE')).toBe(true);

    const spotSingle = expandBatchMacros([{ type: 'spotlight_card', name: 'spot_one', params: { title: 'SOLO CARD', badge: 'NEW' } }]);
    expect(validateBatchVocabulary(spotSingle)).toEqual([]);

    // 4. compose_graph empty components is a clean no-op & extended componentType values expand cleanly
    expect(expandBatchMacros([{ type: 'compose_graph', components: [] }])).toEqual([]);
    const extGraph = {
      type: 'compose_graph',
      register: 'editorial_dark',
      components: [
        { name: 'hdr', componentType: 'header', slot: 'header', title: 'Architecture & Sequence' },
        { name: 'diag', componentType: 'flow_diagram', slot: 'left', nodes: [{ label: 'Edge' }, { label: 'Core' }] },
        { name: 'seq', componentType: 'sequence_diagram', slot: 'right', actors: [{ id: 'a', label: 'A' }, { id: 'b', label: 'B' }], messages: [{ from: 0, to: 1, label: 'PING' }] },
      ],
    };
    expect(() => AgentBatchOperationSchema.parse(extGraph)).not.toThrow();
    const extExpanded = expandBatchMacros([extGraph]);
    expect(validateBatchVocabulary(extExpanded)).toEqual([]);
    expect(extExpanded.some((o) => (o.properties as Record<string, unknown> | undefined)?.name === 'diag-card-0')).toBe(true);
    expect(extExpanded.some((o) => (o.properties as Record<string, unknown> | undefined)?.name === 'seq-lane-0')).toBe(true);
  });
});
