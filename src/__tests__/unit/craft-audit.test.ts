import { describe, it, expect } from 'bun:test';
import { auditBatchDesignDepth } from '../../tools/craft-audit.js';

describe('auditBatchDesignDepth (universal design-depth lint)', () => {
  it('flags FLAT_SURFACE, EARLY_FREEZE, NO_ENTRANCE_STAGGER, THIN_DISPLAY_TYPE, and EDGE_MARGIN_RISK on bare stubs', () => {
    const bareStub: Array<Record<string, unknown>> = [
      { type: 'set_canvas_size', width: 1280, height: 720 },
      { type: 'set_background', backgroundColor: '#0b1120' },
      { type: 'create', itemType: 'text', position: [640, 120], properties: { content: 'HERO TITLE', fontSize: 56, fillColor: '#ffffff' } },
      { type: 'create', itemType: 'rectangle', position: [300, 360], properties: { width: 220, height: 140, fillColor: '#1e293b', name: 'card-1' } },
      { type: 'create', itemType: 'rectangle', position: [640, 360], properties: { width: 220, height: 140, fillColor: '#1e293b', name: 'card-2' } },
      { type: 'create', itemType: 'rectangle', position: [980, 360], properties: { width: 220, height: 140, fillColor: '#1e293b', name: 'card-3' } },
      { type: 'create', itemType: 'circle', position: [300, 500], properties: { radius: 14, fillColor: '#38bdf8' } },
      { type: 'create', itemType: 'rectangle', position: [640, 704], properties: { width: 200, height: 42, fillColor: '#22d3ee', name: 'cta-pill' } },
    ];
    const hints = auditBatchDesignDepth(bareStub, 4);
    expect(hints.length).toBeGreaterThanOrEqual(2);
    expect(hints.some((h) => h.startsWith('FLAT_SURFACE:'))).toBe(true);
    expect(hints.some((h) => h.startsWith('NO_ENTRANCE_STAGGER:') || h.startsWith('THIN_DISPLAY_TYPE:') || h.startsWith('EDGE_MARGIN_RISK:'))).toBe(true);
  });

  it('flags EARLY_FREEZE when motion ends before 65% of duration without continuous hold', () => {
    const frozen: Array<Record<string, unknown>> = [
      { type: 'set_canvas_size', width: 1280, height: 720 },
      { type: 'set_background', backgroundColor: 'linear(180deg, #0b1120, #1e293b)' },
      { type: 'create', itemType: 'text', position: [80, 72], properties: { content: 'TITLE', fontSize: 48, fontWeight: '800', fillColor: '#fff', anchor: 'top-left', name: 't1' } },
      { type: 'create', itemType: 'rectangle', position: [340, 360], properties: { width: 200, height: 120, fillColor: '#1e293b', shadowBlur: 18, shadowColor: 'rgba(0,0,0,0.4)', name: 'c1', opacity: 0 } },
      { type: 'create', itemType: 'rectangle', position: [640, 360], properties: { width: 200, height: 120, fillColor: '#1e293b', name: 'c2', opacity: 0 } },
      { type: 'create', itemType: 'rectangle', position: [940, 360], properties: { width: 200, height: 120, fillColor: '#1e293b', name: 'c3', opacity: 0 } },
      { type: 'timeline', tweens: [{ to: 'c1', vars: { opacity: 1 }, duration: 0.6, at: 0.2 }, { to: 'c2', vars: { opacity: 1 }, duration: 0.6, at: 0.8 }] },
    ];
    const hints = auditBatchDesignDepth(frozen, 4);
    expect(hints).toEqual([
      expect.stringContaining('EARLY_FREEZE:'),
    ]);
  });

  it('returns [] for rich, well-paced, non-clipping scenes', () => {
    const rich: Array<Record<string, unknown>> = [
      { type: 'set_canvas_size', width: 1280, height: 720 },
      { type: 'set_background', backgroundColor: 'linear(180deg, #0b132b, #1c2541)' },
      { type: 'create', itemType: 'text', position: [64, 60], properties: { content: 'HERO', fontSize: 56, fontWeight: '800', fillColor: '#f8fafc', anchor: 'top-left', name: 'hdr' } },
      { type: 'create', itemType: 'rectangle', position: [340, 360], properties: { width: 240, height: 150, fillColor: 'linear(180deg,#1e293b,#0f172a)', shadow: { color: 'rgba(0,0,0,0.45)', blur: 20, offset: [0, 8] }, opacity: 0, name: 'c1' } },
      { type: 'create', itemType: 'rectangle', position: [640, 360], properties: { width: 240, height: 150, fillColor: '#1e293b', opacity: 0, name: 'c2' } },
      { type: 'create', itemType: 'rectangle', position: [940, 360], properties: { width: 240, height: 150, fillColor: '#1e293b', opacity: 0, name: 'c3' } },
      { type: 'apply_mask', itemId: 'hdr', maskPreset: 'revealUp', maskOptions: { duration: 0.7 } },
      { type: 'add_filter', filterType: 'bloom', params: { amount: 0.35, radius: 12 } },
      { type: 'relation', sourceId: 'c1', relationType: 'time_expression', relationOptions: { property: 'y', expression: '360 + sin(t * 2) * 4' } },
    ];
    expect(auditBatchDesignDepth(rich, 4)).toEqual([]);
  });

  it('flags FIRST_FRAME_EMPTY and TEXT_BELOW_FLOOR while allowing 11px chart axis labels', () => {
    const delayedAndTiny: Array<Record<string, unknown>> = [
      { type: 'set_canvas_size', width: 1280, height: 720 },
      { type: 'set_background', backgroundColor: 'linear(180deg,#0b1120,#1e293b)' },
      { type: 'create', itemType: 'text', position: [64, 64], properties: { content: 'HEAD', fontSize: 48, fontWeight: '800', opacity: 0, name: 'h' } },
      { type: 'create', itemType: 'text', position: [64, 130], properties: { content: 'micro', fontSize: 9, opacity: 0, name: 'sub' } },
      { type: 'create', itemType: 'rectangle', position: [300, 360], properties: { width: 180, height: 120, shadowBlur: 16, opacity: 0, name: 'r1' } },
      { type: 'create', itemType: 'rectangle', position: [540, 360], properties: { width: 180, height: 120, opacity: 0, name: 'r2' } },
      { type: 'create', itemType: 'rectangle', position: [780, 360], properties: { width: 180, height: 120, opacity: 0, name: 'r3' } },
      { type: 'create', itemType: 'circle', position: [960, 360], properties: { radius: 24, opacity: 0, name: 'c1' } },
      { type: 'timeline', tweens: [{ to: 'h', vars: { opacity: 1 }, duration: 0.6, at: 0.6 }, { to: 'c1', vars: { scale: 1.1 }, duration: 2.0, at: 1.5 }] },
    ];
    const hints = auditBatchDesignDepth(delayedAndTiny, 4);
    expect(hints.some((h) => h.startsWith('FIRST_FRAME_EMPTY:'))).toBe(true);
    expect(hints.some((h) => h.startsWith('TEXT_BELOW_FLOOR:'))).toBe(true);

    const chart11px: Array<Record<string, unknown>> = [
      { type: 'set_canvas_size', width: 1280, height: 720 },
      { type: 'set_background', backgroundColor: 'linear(180deg,#0b1120,#1e293b)' },
      { type: 'create', itemType: 'text', position: [64, 64], properties: { content: 'METRICS', fontSize: 44, fontWeight: '800', name: 'title' } },
      { type: 'create', itemType: 'text', position: [80, 500], properties: { content: '100ms', fontSize: 11, name: 'axis-lbl' } },
      { type: 'create', itemType: 'rectangle', position: [400, 360], properties: { width: 320, height: 180, shadowBlur: 18, opacity: 0, name: 'c1' } },
      { type: 'create', itemType: 'rectangle', position: [800, 360], properties: { width: 320, height: 180, opacity: 0, name: 'c2' } },
      { type: 'create', itemType: 'circle', position: [400, 300], properties: { radius: 10, opacity: 0, name: 'd1' } },
      { type: 'create', itemType: 'circle', position: [800, 300], properties: { radius: 10, opacity: 0, name: 'd2' } },
      { type: 'relation', sourceId: 'd1', relationType: 'time_expression', relationOptions: { property: 'y', expression: '300+sin(t)*3' } },
    ];
    expect(auditBatchDesignDepth(chart11px, 4)).toEqual([]);
  });

  it('is register-aware on editorial light canvases and flags EMPTY_SHELL_EARLY and LOW_CONTRAST', () => {
    const editorialLight: Array<Record<string, unknown>> = [
      { type: 'set_canvas_size', width: 1280, height: 720 },
      { type: 'set_background', backgroundColor: '#faf7f2' },
      { type: 'create', itemType: 'text', position: [64, 56], properties: { content: 'QUARTERLY BRIEF', fontSize: 44, fontWeight: '800', fillColor: '#18181b', anchor: 'top-left', name: 'hdr' } },
      { type: 'create', itemType: 'text', position: [64, 114], properties: { content: 'Clean light editorial surfaces with crisp hairlines.', fontSize: 20, fillColor: '#3f3f46', anchor: 'top-left', name: 'sub' } },
      { type: 'create', itemType: 'rectangle', position: [64, 168], properties: { width: 520, height: 220, fillColor: '#f3efe6', strokeColor: '#d6d3d1', strokeWidth: 1, anchor: 'top-left', opacity: 0, name: 'panel' } },
      { type: 'create', itemType: 'text', position: [84, 192], properties: { content: 'Revenue +19%', fontSize: 22, fontWeight: '700', fillColor: '#18181b', anchor: 'top-left', opacity: 0, name: 'panel-txt' } },
      { type: 'create', itemType: 'rectangle', position: [64, 420], properties: { width: 520, height: 2, fillColor: '#0284c7', anchor: 'top-left', opacity: 0, name: 'rule' } },
      { type: 'keyframe_animate', itemId: '$2', keyframes: [{ time: 0.1, properties: { opacity: 0 } }, { time: 0.4, properties: { opacity: 1 } }] },
      { type: 'keyframe_animate', itemId: '$3', keyframes: [{ time: 0.1, properties: { opacity: 0 } }, { time: 0.4, properties: { opacity: 1 } }] },
      { type: 'keyframe_animate', itemId: '$4', keyframes: [{ time: 0.1, properties: { opacity: 0 } }, { time: 3.4, properties: { opacity: 1 } }] },
    ];
    const lightHints = auditBatchDesignDepth(editorialLight, 4);
    expect(lightHints.some((h) => h.startsWith('FLAT_SURFACE:'))).toBe(false);
    expect(lightHints.some((h) => h.startsWith('EMPTY_SHELL_EARLY:'))).toBe(false);
    expect(lightHints.some((h) => h.startsWith('LOW_CONTRAST:'))).toBe(false);

    // Delayed child text (>0.35s after container) triggers EMPTY_SHELL_EARLY; faint text triggers LOW_CONTRAST
    const emptyShellAndLowContrast: Array<Record<string, unknown>> = [
      { type: 'set_canvas_size', width: 1280, height: 720 },
      { type: 'set_background', backgroundColor: '#faf7f2' },
      { type: 'create', itemType: 'rectangle', position: [80, 140], properties: { width: 320, height: 120, fillColor: '#ffffff', strokeColor: '#d6d3d1', strokeWidth: 1, anchor: 'top-left', opacity: 0, name: 'box' } },
      { type: 'create', itemType: 'text', position: [100, 170], properties: { content: 'Delayed faint label', fontSize: 18, fillColor: '#e5e7eb', anchor: 'top-left', opacity: 0, name: 'box-txt' } },
      { type: 'keyframe_animate', itemId: '$0', keyframes: [{ time: 0.1, properties: { opacity: 0 } }, { time: 0.3, properties: { opacity: 1 } }] },
      { type: 'keyframe_animate', itemId: '$1', keyframes: [{ time: 0.9, properties: { opacity: 0 } }, { time: 3.4, properties: { opacity: 1 } }] },
    ];
    const brokenHints = auditBatchDesignDepth(emptyShellAndLowContrast, 4);
    expect(brokenHints.some((h) => h.startsWith('EMPTY_SHELL_EARLY:'))).toBe(true);
    expect(brokenHints.some((h) => h.startsWith('LOW_CONTRAST:'))).toBe(true);
  });

  it('ignores swimlane/low-opacity overlays for empty shells and checks innermost container contrast', () => {
    const ops: Array<Record<string, unknown>> = [
      { type: 'set_canvas_size', width: 1280, height: 720 },
      { type: 'set_background', backgroundColor: '#faf7f2' },
      // Swimlane and low-opacity glow scrim should not trigger EMPTY_SHELL_EARLY
      { type: 'create', itemType: 'rectangle', position: [80, 120], properties: { width: 900, height: 140, fillColor: '#e2e8f0', anchor: 'top-left', name: 'bg-lane-1' } },
      { type: 'create', itemType: 'rectangle', position: [80, 300], properties: { width: 420, height: 160, fillColor: '#38bdf8', opacity: 0.12, anchor: 'top-left', name: 'soft-scrim' } },
      { type: 'create', itemType: 'text', position: [120, 340], properties: { content: 'Delayed label over lane', fontSize: 18, fontWeight: 'bold', fillColor: '#0f172a', anchor: 'top-left', opacity: 0, name: 'lane-txt' } },
      // Outer light card + inner dark pill + white text inside inner dark pill
      { type: 'create', itemType: 'rectangle', position: [620, 120], properties: { width: 400, height: 220, fillColor: '#ffffff', anchor: 'top-left', opacity: 1, name: 'outer-card' } },
      { type: 'create', itemType: 'rectangle', position: [650, 160], properties: { width: 160, height: 48, fillColor: '#0f172a', anchor: 'top-left', opacity: 1, name: 'inner-pill' } },
      { type: 'create', itemType: 'text', position: [668, 174], properties: { content: 'DARK PILL BADGE', fontSize: 16, fontWeight: 'bold', fillColor: '#f8fafc', anchor: 'top-left', opacity: 1, name: 'pill-txt' } },
      { type: 'keyframe_animate', itemId: 'lane-txt', keyframes: [{ time: 0.8, properties: { opacity: 0 } }, { time: 3.2, properties: { opacity: 1 } }] },
    ];
    const hints = auditBatchDesignDepth(ops, 4);
    expect(hints.some((h) => h.startsWith('EMPTY_SHELL_EARLY:'))).toBe(false);
    expect(hints.some((h) => h.startsWith('LOW_CONTRAST:'))).toBe(false);
  });
});
