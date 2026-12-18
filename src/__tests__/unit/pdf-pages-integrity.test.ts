/**
 * Tests for multi-page PDF export integrity:
 * - partial object entries name the entry and missing field(s)
 * - unsaved live canvas edits and original canvas dimensions survive pages export
 * - pages: "scenes" uses each scene's recorded dimensions when present
 * - cropped / padded / clamped pages disclose warnings in fidelity and omit "loses nothing"
 */
import { describe, it, expect } from 'bun:test';
import { AgentExportInputSchema } from '../../types/schemas.js';
import { codeGenerator } from '../../types/code-generator.js';

const body = (code: string) => code.replace(/^(\s*\/\/.*\n)+/, '').replace(/^(?:\(async function\(\) \{|\(function\(\) \{)/, 'return (async function() {').replace(/\}\)\(\);?$/, '})();');

function mockPdfStudio(opts: {
  scenes: Array<{ id: string; dimensions?: { width: number; height: number } }>;
  liveItems?: number;
  initialSize?: { width: number; height: number };
  clampMaxMM?: number;
}) {
  const initial = opts.initialSize ?? { width: 1600, height: 900 };
  const log: unknown[] = [];
  const state = {
    canvasSize: { ...initial },
    liveItems: opts.liveItems ?? 7,
    restoredExact: false,
  };
  const app: Record<string, any> = {
    get canvasSize() { return state.canvasSize; },
    set canvasSize(v: { width: number; height: number }) { state.canvasSize = v; },
    setCanvasSize: (sz: { width: number; height: number }) => {
      state.canvasSize = { width: sz.width, height: sz.height };
      log.push(['setCanvasSize', sz.width, sz.height]);
    },
    getDPI: () => 96,
    captureFrameDataURL: () => 'data:image/png;base64,AA',
    exportTemplateExact: () => ({
      items: Array.from({ length: state.liveItems }, (_, i) => ({ id: `item_${i + 1}` })),
      canvasSize: { ...state.canvasSize },
    }),
    loadScene: async (snap: { items?: unknown[]; canvasSize?: { width: number; height: number } }) => {
      state.liveItems = Array.isArray(snap?.items) ? snap.items.length : 0;
      state.restoredExact = true;
      log.push(['loadSceneSnapshot', state.liveItems]);
    },
    sceneManager: {
      currentSceneId: opts.scenes[0]?.id ?? 's1',
      listScenes: () => opts.scenes,
      loadScene: async (id: string) => {
        state.liveItems = 2; // loading a saved scene overwrites unsaved live items
        app.sceneManager.currentSceneId = id;
        log.push(['loadScene', id]);
      },
    },
    exportEngine: {
      exportFidelity: () => ({ checked: { animated: false }, warnings: [] }),
      _loadPDFLibraries: async () => ({
        jsPDF: class {
          wMM: number;
          hMM: number;
          internal: { pageSize: { getWidth: () => number; getHeight: () => number } };
          constructor(o: { format: [number, number] }) {
            const cap = opts.clampMaxMM ?? Infinity;
            this.wMM = Math.min(o.format[0], cap);
            this.hMM = Math.min(o.format[1], cap);
            this.internal = { pageSize: { getWidth: () => this.wMM, getHeight: () => this.hMM } };
          }
          addPage(f: [number, number]) {
            const cap = opts.clampMaxMM ?? Infinity;
            this.wMM = Math.min(f[0], cap);
            this.hMM = Math.min(f[1], cap);
          }
          addImage() {}
          output() { return new Blob(['%PDF'], { type: 'application/pdf' }); }
        },
      }),
    },
  };
  return { app, state, log };
}

class FR { result = 'data:application/pdf;base64,JVBERg=='; onloadend: (() => void) | null = null; readAsDataURL() { this.onloadend?.(); } }
class Img { naturalWidth = 4; naturalHeight = 4; onload: (() => void) | null = null; set src(_v: string) { queueMicrotask(() => this.onload?.()); } }
const doc = { createElement: () => ({ getContext: () => ({ set fillStyle(_v: string) {}, fillRect() {}, drawImage() {} }), toDataURL: (m: string) => `data:${m};base64,AA` }) };
const runExport = (app: Record<string, any>, pages: unknown) =>
  new Function('app', 'FileReader', 'document', 'Image', body(codeGenerator.generateAgentExport({ format: 'pdf', pdf: { pages } } as never)))(app, FR, doc, Img);

describe('pdf.pages validation and integrity', () => {
  it('names the exact entry and missing width/height fields for partial page objects', () => {
    const noWidth = AgentExportInputSchema.safeParse({ format: 'pdf', pdf: { pages: [{ sceneId: 's1', height: 720 }] } });
    expect(noWidth.success).toBe(false);
    if (!noWidth.success) {
      expect(noWidth.error.issues.some((i) => i.message.includes('pdf.pages[0]: width is required'))).toBe(true);
    }
    const noScene = AgentExportInputSchema.safeParse({ format: 'pdf', pdf: { pages: ['s1', { width: 800, height: 600 }] } });
    expect(noScene.success).toBe(false);
    if (!noScene.success) {
      expect(noScene.error.issues.some((i) => i.message.includes('pdf.pages[1]: sceneId is required'))).toBe(true);
    }
  });

  it('preserves unsaved live canvas items and original canvas dimensions across pages export', async () => {
    const { app, state } = mockPdfStudio({
      scenes: [{ id: 's1', dimensions: { width: 1280, height: 720 } }],
      liveItems: 7,
      initialSize: { width: 1600, height: 900 },
    });
    const res = await runExport(app, ['s1']);
    expect(res.success).toBe(true);
    expect(state.restoredExact).toBe(true);
    expect(state.liveItems).toBe(7);
    expect(state.canvasSize).toEqual({ width: 1600, height: 900 });
  });

  it('sizes each page from recorded scene dimensions for pages: "scenes"', async () => {
    const { app, state } = mockPdfStudio({
      scenes: [
        { id: 's1', dimensions: { width: 1920, height: 1080 } },
        { id: 's2', dimensions: { width: 720, height: 1280 } },
      ],
      initialSize: { width: 1600, height: 900 },
    });
    const res = await runExport(app, 'scenes');
    expect(res.success).toBe(true);
    expect(res.pageList.map((p: { widthMM: number; heightMM: number }) => [p.widthMM, p.heightMM])).toEqual([
      [508, 285.8],
      [190.5, 338.7],
    ]);
    expect(res.warning).toBeUndefined();
    expect(state.canvasSize).toEqual({ width: 1600, height: 900 });
  });

  it('warns in fidelity and drops "loses nothing" when object-form page size crops or pads a scene', async () => {
    const { app } = mockPdfStudio({
      scenes: [{ id: 's1', dimensions: { width: 1440, height: 810 } }],
    });
    const res = await runExport(app, [{ sceneId: 's1', width: 720, height: 405 }]);
    expect(res.success).toBe(true);
    expect(res.fidelity.note).toBeUndefined();
    expect(res.fidelity.warnings.some((w: { code: string }) => w.code === 'pdf_page_size_mismatch')).toBe(true);
  });

  it('warns pdf_page_clamped in fidelity when requested dimensions exceed PDF 1.7 MediaBox limits', async () => {
    const { app } = mockPdfStudio({
      scenes: [{ id: 's1', dimensions: { width: 20000, height: 10000 } }],
      clampMaxMM: 5080,
    });
    const res = await runExport(app, [{ sceneId: 's1', width: 20000, height: 10000 }]);
    expect(res.success).toBe(true);
    expect(res.fidelity.note).toBeUndefined();
    expect(res.fidelity.warnings.some((w: { code: string }) => w.code === 'pdf_page_clamped')).toBe(true);
  });
});
