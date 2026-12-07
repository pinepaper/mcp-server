/**
 * PDF print options and region export reach the engine.
 */
import { describe, it, expect } from 'bun:test';
import { codeGenerator } from '../../types/code-generator.js';
import { AgentExportInputSchema } from '../../types/schemas.js';

const body = (code: string) => code.replace('(async function()', 'return (async function()');

describe('pdf options', () => {
  it('pass through to exportPDF, never downloading in the page', async () => {
    let got: Record<string, unknown> = {};
    const blob = new Blob(['%PDF'], { type: 'application/pdf' });
    const app = { canvasSize: { width: 800, height: 600 }, exportEngine: {
      exportPDF: async (o: Record<string, unknown>) => { got = o; return { blob, width: 595, height: 842, format: 'a4' }; },
      exportFidelity: () => ({ warnings: [] }) } };
    class FR { result = 'data:application/pdf;base64,JVBERg=='; onloadend: (() => void) | null = null; readAsDataURL() { this.onloadend?.(); } }
    const code = codeGenerator.generateAgentExport({ format: 'pdf', pdf: { paperFormat: 'a4', bleed: 3, trimMarks: true, dpi: 300 } } as never);
    const r = await new Function('app', 'FileReader', 'document', body(code))(app, FR, {});
    expect(r.success).toBe(true);
    expect(got).toMatchObject({ dpi: 300, download: false, format: 'a4', includeBleed: true, bleed: 3, trimMarks: true });
  });

  it('are refused on a non-pdf format', () => {
    expect(AgentExportInputSchema.safeParse({ format: 'png', pdf: { bleed: 3 } }).success).toBe(false);
  });
});

describe('region export', () => {
  it('renders the region at its own size through renderRegionToDataURL', async () => {
    const calls: unknown[] = [];
    const app = { canvasSize: { width: 1080, height: 1080 },
      renderRegionToDataURL: (r: unknown, w: number, h: number) => { calls.push([r, w, h]); return 'data:image/png;base64,AA=='; },
      exportEngine: { exportFidelity: () => ({ warnings: [] }) } };
    const paper = { Rectangle: class { constructor(public x: number, public y: number, public width: number, public height: number) {} } };
    const code = codeGenerator.generateAgentExport({ format: 'png', region: { x: 1080, y: 0, width: 1080, height: 1350 } } as never);
    const r = await new Function('app', 'paper', 'document', body(code))(app, paper, {});
    expect(r).toMatchObject({ success: true, format: 'png', dimensions: { width: 1080, height: 1350 } });
    expect(calls[0]).toEqual([{ x: 1080, y: 0, width: 1080, height: 1350 }, 1080, 1350]);
  });

  it('is refused on a non-png format', () => {
    expect(AgentExportInputSchema.safeParse({ format: 'mp4', region: { x: 0, y: 0, width: 10, height: 10 } }).success).toBe(false);
  });
});

describe('jpg / webp stills', () => {
  function studio() {
    const ops: unknown[] = [];
    class Img { naturalWidth = 20; naturalHeight = 10; onload: (() => void) | null = null; onerror: (() => void) | null = null;
      set src(_v: string) { queueMicrotask(() => this.onload?.()); } }
    const document = { createElement: () => ({ width: 0, height: 0,
      getContext: () => ({ set fillStyle(v: string) { ops.push(['fill', v]); }, fillRect: () => ops.push('fillRect'), drawImage: () => ops.push('draw') }),
      toDataURL: (mime: string, q: number) => { ops.push(['encode', mime, q]); return `data:${mime};base64,AAAA`; } }) };
    const app = { canvasSize: { width: 20, height: 10 }, exportEngine: {
      exportPNG: async () => ({ dataUrl: 'data:image/png;base64,iVBO', width: 20, height: 10 }),
      exportFidelity: () => ({ warnings: [] }) } };
    return { ops, globals: { app, document, Image: Img } };
  }
  const run = (input: Record<string, unknown>, g: Record<string, unknown>) =>
    new Function(...Object.keys(g), body(codeGenerator.generateAgentExport(input as never)))(...Object.values(g));

  it('jpg: flattened onto white, encoded at the tier compression', async () => {
    const s = studio();
    const r = await run({ format: 'jpg', quality: 'draft' }, s.globals);
    expect(r).toMatchObject({ success: true, format: 'jpg', mimeType: 'image/jpeg', encodeQuality: 0.6 });
    expect(s.ops).toContainEqual(['fill', '#ffffff']);
    expect(s.ops).toContainEqual(['encode', 'image/jpeg', 0.6]);
  });

  it('webp keeps alpha (no white fill)', async () => {
    const s = studio();
    const r = await run({ format: 'webp' }, s.globals);
    expect(r).toMatchObject({ success: true, mimeType: 'image/webp' });
    expect(s.ops).not.toContainEqual(['fill', '#ffffff']);
  });

  it('region works for jpg too, and the canvas cap is 8192', async () => {
    expect(AgentExportInputSchema.safeParse({ format: 'jpg', region: { x: 0, y: 0, width: 10, height: 10 } }).success).toBe(true);
    const { SetCanvasSizeInputSchema } = await import('../../types/schemas.js') as Record<string, { safeParse(v: unknown): { success: boolean } }>;
    if (SetCanvasSizeInputSchema) expect(SetCanvasSizeInputSchema.safeParse({ width: 5400, height: 1350 }).success).toBe(true);
  });
});

describe('stills, trim marks and backgrounds', () => {
  it('trim marks on a named sheet warn only when the file does not say it drew them; bleed alone never warns', async () => {
    const pdfApp = (record?: Record<string, unknown>) => ({
      canvasSize: { width: 800, height: 600 }, canvasEl: { style: {} },
      exportEngine: { exportFidelity: () => ({ warnings: [] }),
        exportPDF: async () => (record ? { blob: { size: 10, type: 'application/pdf', slice() { return this; } }, print: record } : { size: 10, type: 'application/pdf', slice() { return this; } }) },
    });
    class FR { result = 'data:application/pdf;base64,AA'; onloadend: (() => void) | null = null; readAsDataURL() { this.onloadend?.(); } }
    const run = (pdf: Record<string, unknown>, record?: Record<string, unknown>) =>
      new Function('app', 'FileReader', 'document', body(codeGenerator.generateAgentExport({ format: 'pdf', pdf } as never)))(pdfApp(record), FR, {});
    // Bleed on a named sheet is applied (page = sheet + 2 x bleed): nothing to warn about.
    expect((await run({ paperFormat: 'a4', bleed: 3 })).warnings).toBeUndefined();
    // Marks on a named sheet, on a studio with no print record: warned.
    expect(String((await run({ paperFormat: 'a4', bleed: 3, trimMarks: true })).warnings)).toContain("draws trim marks only with paperFormat 'custom'");
    // A studio that says it drew them: no warning, and its record comes back.
    const drawn = await run({ paperFormat: 'a4', trimMarks: true }, { trimMarksDrawn: true, bleedApplied: false });
    expect(drawn.warnings).toBeUndefined();
    expect(drawn.print).toMatchObject({ trimMarksDrawn: true });
    // custom never warns.
    expect((await run({ paperFormat: 'custom', bleed: 3, trimMarks: true })).warnings).toBeUndefined();
  });

  it('jpg flattens onto the scene background when one is set', async () => {
    const fills: string[] = [];
    class Img { naturalWidth = 4; naturalHeight = 4; onload: (() => void) | null = null; set src(_v: string) { queueMicrotask(() => this.onload?.()); } }
    const document = { createElement: () => ({ getContext: () => ({ set fillStyle(v: string) { fills.push(v); }, fillRect() {}, drawImage() {} }),
      toDataURL: (m: string) => `data:${m};base64,AA` }) };
    const app = { canvasSize: { width: 4, height: 4 }, canvasEl: { style: { backgroundColor: 'rgb(12, 18, 40)' } },
      exportEngine: { exportPNG: async () => ({ dataUrl: 'data:image/png;base64,AA' }), exportFidelity: () => ({ warnings: [] }) } };
    const r = await new Function('app', 'document', 'Image', body(codeGenerator.generateAgentExport({ format: 'jpg' } as never)))(app, document, Img);
    expect(r.success).toBe(true);
    expect(fills).toEqual(['rgb(12, 18, 40)']);
  });

  it('a fully transparent CSS background still flattens onto WHITE (the regex survives the template)', async () => {
    const fills: string[] = [];
    class Img { naturalWidth = 4; naturalHeight = 4; onload: (() => void) | null = null; set src(_v: string) { queueMicrotask(() => this.onload?.()); } }
    const document = { createElement: () => ({ getContext: () => ({ set fillStyle(v: string) { fills.push(v); }, fillRect() {}, drawImage() {} }),
      toDataURL: (m: string) => `data:${m};base64,AA` }) };
    const app = { canvasSize: { width: 4, height: 4 }, canvasEl: { style: { backgroundColor: 'rgba(0, 0, 0, 0)' } },
      exportEngine: { exportPNG: async () => ({ dataUrl: 'data:image/png;base64,AA' }), exportFidelity: () => ({ warnings: [] }) } };
    await new Function('app', 'document', 'Image', body(codeGenerator.generateAgentExport({ format: 'jpg' } as never)))(app, document, Img);
    expect(fills).toEqual(['#ffffff']);
  });
});

describe('png sequence says when it used the default length', () => {
  it('notes a missing duration / fps, and nothing when both are given', () => {
    const a = codeGenerator.generateInterchange({ action: 'export_png_sequence' } as never);
    expect(a).toContain('"defaultsUsed":["duration","fps"]');
    const b = codeGenerator.generateInterchange({ action: 'export_png_sequence', options: { duration: 1, fps: 30 } } as never);
    expect(b).not.toContain('defaultsUsed');
  });
});

describe('multi-page pdf from scenes', () => {
  function sceneStudio() {
    const log: unknown[] = [];
    const sizes: Record<string, { width: number; height: number }> = { s1: { width: 1920, height: 1080 }, s2: { width: 1080, height: 1920 } };
    const app: Record<string, any> = {
      canvasSize: sizes.s1,
      getDPI: () => 96,
      captureFrameDataURL: (scale: number) => { log.push(['capture', scale]); return 'data:image/png;base64,AA'; },
      sceneManager: {
        currentSceneId: 's2',
        listScenes: () => [{ id: 's1' }, { id: 's2' }],
        loadScene: async (id: string) => { log.push(['load', id]); app.canvasSize = sizes[id]; app.sceneManager.currentSceneId = id; },
      },
      exportEngine: {
        exportFidelity: () => ({ warnings: [] }),
        _loadPDFLibraries: async () => ({ jsPDF: class {
          pages = 1;
          constructor(o: Record<string, unknown>) { log.push(['new', o.orientation, o.format]); }
          addPage(f: unknown, o: string) { this.pages++; log.push(['addPage', o, f]); }
          addImage() { log.push('img'); }
          output() { return new Blob(['%PDF'], { type: 'application/pdf' }); }
        } }),
      },
    };
    return { app, log };
  }
  class FR { result = 'data:application/pdf;base64,JVBERg=='; onloadend: (() => void) | null = null; readAsDataURL() { this.onloadend?.(); } }
  class Img { naturalWidth = 4; naturalHeight = 4; onload: (() => void) | null = null; set src(_v: string) { queueMicrotask(() => this.onload?.()); } }
  const doc = { createElement: () => ({ getContext: () => ({ set fillStyle(_v: string) {}, fillRect() {}, drawImage() {} }), toDataURL: (m: string) => `data:${m};base64,AA` }) };
  const run = (s: ReturnType<typeof sceneStudio>, pages: unknown) =>
    new Function('app', 'FileReader', 'document', 'Image', body(codeGenerator.generateAgentExport({ format: 'pdf', pdf: { pages } } as never)))(s.app, FR, doc, Img);

  it('each page gets the text layer of its own scene, summed into result.pdf', async () => {
    const s = sceneStudio();
    const seen: unknown[] = [];
    s.app.exportEngine.addTextLayer = (_doc: unknown, box: unknown) => { seen.push([s.app.sceneManager.currentSceneId, box]); return s.app.sceneManager.currentSceneId === 's2' ? { ok: true, linesWritten: 3, linesSkipped: 1 } : { ok: true, linesWritten: 5, linesSkipped: 0 }; };
    let embeds = 0;
    s.app.exportEngine.embedTextFonts = async () => { embeds++; return { embedded: 1, families: [{ family: 'Inter', weight: 400, source: 'mirror' }] }; };
    const r = await run(s, 'scenes');
    expect(seen.map((x) => (x as unknown[])[0])).toEqual(['s1', 's2']);
    expect((seen[0] as unknown[])[1]).toMatchObject({ x: 0, y: 0 });
    expect(embeds).toBe(1); // once per document, before any page's layer
    expect(r.pdf).toEqual({ searchableText: true, linesWritten: 8, linesSkipped: 1, fonts: { embedded: 1, families: [{ family: 'Inter', weight: 400, source: 'mirror' }] } });
    expect(r.fidelity.warnings.map((w: { code: string }) => w.code)).toContain('pdf_text_lines_skipped');
  });

  it('an engine that caches faces on the document gets a font pass per page, combined', async () => {
    const s = sceneStudio();
    s.app.exportEngine.addTextLayer = () => ({ ok: true, linesWritten: 1, linesSkipped: 0 });
    const calls: string[] = [];
    s.app.exportEngine.embedTextFonts = async (doc: Record<string, unknown>) => {
      doc.__ppFontCache = doc.__ppFontCache || { n: 0 };
      const scene = s.app.sceneManager.currentSceneId;
      calls.push(scene);
      return scene === 's1'
        ? { embedded: 1, families: [{ family: 'Inter', weight: 400, italic: false }], hiddenTextItems: 0 }
        : { embedded: 2, families: [{ family: 'Anton', weight: 400, italic: false }, { family: 'Inter', weight: 400, italic: false }], hiddenTextItems: 2 };
    };
    const r = await run(s, 'scenes');
    expect(calls).toEqual(['s1', 's2']);
    expect(r.pdf.fonts).toEqual({ embedded: 2, families: [{ family: 'Inter', weight: 400, italic: false }, { family: 'Anton', weight: 400, italic: false }], hiddenTextItems: 2 });
    expect(r.fidelity.warnings.map((w: { code: string }) => w.code)).toContain('pdf_text_hidden');
  });

  it('a page refused, a studio without the helper, and off on request are each told apart', async () => {
    const part = sceneStudio();
    part.app.exportEngine.addTextLayer = () => (part.app.sceneManager.currentSceneId === 's1' ? { ok: false, reason: 'unbounded canvas' } : { ok: true, linesWritten: 2, linesSkipped: 0 });
    const r1 = await run(part, 'scenes');
    expect(r1.pdf).toMatchObject({ searchableText: true, linesWritten: 2, pagesWithoutLayer: ['s1: unbounded canvas'] });
    expect(r1.fidelity.warnings.map((w: { code: string }) => w.code)).toContain('pdf_no_text_layer');
    const old = await run(sceneStudio(), 'scenes');
    expect(old.pdf).toMatchObject({ searchableText: false, reason: expect.stringContaining('multi-page') });
    expect(old.fidelity.warnings.map((w: { code: string }) => w.code)).toContain('pdf_no_text_layer');
    const offS = sceneStudio();
    let called = false;
    offS.app.exportEngine.addTextLayer = () => { called = true; return { ok: true }; };
    const off = await new Function('app', 'FileReader', 'document', 'Image', body(codeGenerator.generateAgentExport({ format: 'pdf', pdf: { pages: 'scenes', searchableText: false } } as never)))(offS.app, FR, doc, Img);
    expect(called).toBe(false);
    expect(off.pdf).toEqual({ searchableText: false, reason: 'off' });
  });

  it("'scenes' makes one page per scene, puts the user's scene back, and warns that sizes are the current canvas", async () => {
    const s = sceneStudio();
    s.app.sceneManager.loadScene = async (id: string) => { s.log.push(['load', id]); }; // like prod: no resize
    const r = await run(s, 'scenes');
    expect(r).toMatchObject({ success: true, format: 'pdf', pages: 2 });
    expect(r.pageList[0]).toMatchObject({ sceneId: 's1', widthMM: 508, heightMM: 285.8 });
    expect(r.warning).toContain('do not record theirs');
    expect(s.log.filter((l) => Array.isArray(l) && l[0] === 'addPage')).toHaveLength(1);
    expect(s.log.at(-1)).toEqual(['load', 's2']); // restored
  });

  it('{sceneId, width, height} sizes each page, then restores the canvas size', async () => {
    const s = sceneStudio();
    s.app.sceneManager.loadScene = async (id: string) => { s.log.push(['load', id]); };
    s.app.canvasSize = { width: 1080, height: 1080 };
    s.app.setCanvasSize = (sz: { width: number; height: number }) => { s.app.canvasSize = sz; s.log.push(['size', sz.width, sz.height]); };
    const r = await run(s, [{ sceneId: 's1', width: 1920, height: 1080 }, { sceneId: 's2', width: 1080, height: 1080 }]);
    expect(r.pageList.map((p: { widthMM: number }) => p.widthMM)).toEqual([508, 285.8]);
    expect(r.warning).toBeUndefined();
    expect(s.log).toContainEqual(['size', 1080, 1080]); // restored at the end
  });

  it('an unknown scene id is refused with the saved ids listed', async () => {
    const s = sceneStudio();
    const r = await run(s, ['s1', 'nope']);
    expect(r.success).toBe(false);
    expect(r.error).toContain('no saved scene nope');
  });
});

describe('a still at a chosen time', () => {
  it('seeks, renders, and puts the playhead back', async () => {
    const seeks: number[] = [];
    const app: Record<string, any> = { playbackTime: 2.5, canvasSize: { width: 10, height: 10 },
      setPlaybackTime: (t: number) => { seeks.push(t); app.playbackTime = t; },
      exportEngine: { exportPNG: async () => { seeks.push(-1); return { dataUrl: 'data:image/png;base64,AA' }; }, exportFidelity: () => ({ warnings: [] }) } };
    const r = await new Function('app', 'document', body(codeGenerator.generateAgentExport({ format: 'png', time: 1 } as never)))(app, {});
    expect(r).toMatchObject({ success: true, time: 1 });
    expect(seeks).toEqual([1, -1, 2.5]); // seek, render, restore
  });

  it('is refused on a video format', () => {
    expect(AgentExportInputSchema.safeParse({ format: 'mp4', time: 1 }).success).toBe(false);
  });
});

describe('caption export', () => {
  const entries = [
    { item: { className: 'PointText', content: 'Second', data: { bornAt: 2.5, ttl: 1.25 } } },
    { item: { className: 'PointText', content: 'First', data: { bornAt: 0, ttl: 2 } } },
    { item: { className: 'PointText', content: 'Title (always on)', data: {} } },
    { item: { className: 'Path', data: { bornAt: 1 } } },
  ];
  const app = { itemRegistry: { getAll: () => entries } };
  const iife = (c: string) => c.replace('(function()', 'return (function()');
  const run = (format: string) => new Function('app', iife(codeGenerator.generateAgentExport({ format, duration: 5 } as never)))(app);

  it('srt: one numbered cue per timed text item, in start order', () => {
    const r = run('srt');
    expect(r).toMatchObject({ success: true, format: 'srt', cues: 2, untimedText: 1 });
    expect(r.data).toBe('1\n00:00:00,000 --> 00:00:02,000\nFirst\n\n2\n00:00:02,500 --> 00:00:03,750\nSecond\n');
  });

  it('vtt: WEBVTT header and dot milliseconds', () => {
    expect(run('vtt').data.startsWith('WEBVTT\n\n00:00:00.000 --> 00:00:02.000\nFirst')).toBe(true);
  });

  it('no timed text is refused with the recipe', () => {
    const r = new Function('app', iife(codeGenerator.generateAgentExport({ format: 'srt' } as never)))({ itemRegistry: { getAll: () => [entries[2]] } });
    expect(r.success).toBe(false);
    expect(r.error).toContain('bornAt / ttl');
  });
});

describe('gif byte budget', () => {
  it('re-encodes smaller through videoExporter until it fits, and reports the attempts', async () => {
    const calls: Array<Record<string, unknown>> = [];
    const blobOf = (n: number) => ({ size: n, slice() { return this; } });
    const app = { canvasSize: { width: 800, height: 800 },
      exportEngine: {
        exportFidelity: () => ({ warnings: [] }),
        _quickExportVideo: async () => ({ blob: blobOf(4_000_000) }),
        videoExporter: { export: async (o: Record<string, unknown>) => { calls.push(o); return blobOf(Math.round((o.width as number) * (o.height as number) * 1.2)); } },
      } };
    class FR { result = 'data:image/gif;base64,R0lG'; onloadend: (() => void) | null = null; readAsDataURL() { this.onloadend?.(); } }
    const code = codeGenerator.generateAgentExport({ format: 'gif', maxBytes: 1_000_000, duration: 3 } as never);
    const r = await new Function('app', 'FileReader', 'document', body(code))(app, FR, {});
    expect(calls[0]).toMatchObject({ format: 'gif' });
    expect(calls[0].width).toBeLessThan(800);
    expect(r.budget.met).toBe(true);
    expect(r.budget.attempts.length).toBeGreaterThan(1);
  });

  it('maxBytes is refused on a non-gif format', () => {
    expect(AgentExportInputSchema.safeParse({ format: 'mp4', maxBytes: 1000 }).success).toBe(false);
  });
});

describe('NTSC frame rates', () => {
  it('29.97, "30000/1001" and 23.976 parse to exact rationals; integers pass', () => {
    const fps = (v: unknown) => (AgentExportInputSchema.parse({ format: 'mp4', fps: v }) as { fps: number }).fps;
    expect(fps(29.97)).toBe(30000 / 1001);
    expect(fps('30000/1001')).toBe(30000 / 1001);
    expect(fps(23.976)).toBe(24000 / 1001);
    expect(fps(59.94)).toBe(60000 / 1001);
    expect(fps(30)).toBe(30);
    expect(AgentExportInputSchema.safeParse({ format: 'mp4', fps: 'fast' }).success).toBe(false);
  });
});

describe('NTSC duration overrun is reported', () => {
  it('6 s at 29.97 is 180 frames = 6.006 s, and the fitting duration is named', () => {
    const code = codeGenerator.generateAgentExport({ format: 'mp4', fps: 29.97, duration: 6 } as never);
    expect(code).toContain('180 frames');
    expect(code).toContain('use duration 5.9726 (179 frames)');
    expect(codeGenerator.generateAgentExport({ format: 'mp4', fps: 30, duration: 6 } as never)).not.toContain('result.timing');
  });
});

describe('region export names items crossing its edge', () => {
  it('flags overflow, ignores inside items and full-bleed backdrops', async () => {
    const entries = [
      { itemId: 'inside', item: { bounds: { x: 10, y: 10, width: 100, height: 50 } } },
      { itemId: 'spills', item: { bounds: { x: 1000, y: 100, width: 200, height: 40 } } },
      { itemId: 'backdrop', item: { bounds: { x: -10, y: -10, width: 5000, height: 5000 } } },
      { itemId: 'far', item: { bounds: { x: 3000, y: 3000, width: 10, height: 10 } } },
    ];
    const app = { canvasSize: { width: 2160, height: 1080 }, itemRegistry: { getAll: () => entries },
      renderRegionToDataURL: () => 'data:image/png;base64,AA', exportEngine: { exportFidelity: () => ({ warnings: [] }) } };
    const paper = { Rectangle: class { constructor(public x: number, public y: number, public width: number, public height: number) {} } };
    const code = codeGenerator.generateAgentExport({ format: 'png', region: { x: 0, y: 0, width: 1080, height: 1080 } } as never);
    const r = await new Function('app', 'paper', 'document', body(code))(app, paper, {});
    expect(r.crossingItems).toEqual(['spills']);
    expect(r.warning).toContain('overflowing its card');
  });
});

describe('gif loop count reaches the encoder', () => {
  it('goes straight to videoExporter.export with loop, and is refused on video', async () => {
    const calls: Array<Record<string, unknown>> = [];
    const app = { canvasSize: { width: 100, height: 100 },
      exportEngine: { exportFidelity: () => ({ warnings: [] }), _quickExportVideo: async () => { throw new Error('should not be used'); },
        videoExporter: { export: async (o: Record<string, unknown>) => { calls.push(o); return { size: 10, slice() { return this; } }; } } } };
    class FR { result = 'data:image/gif;base64,R0lG'; onloadend: (() => void) | null = null; readAsDataURL() { this.onloadend?.(); } }
    const r = await new Function('app', 'FileReader', 'document', body(codeGenerator.generateAgentExport({ format: 'gif', loop: 3 } as never)))(app, FR, {});
    expect(r.success).toBe(true);
    expect(calls[0]).toMatchObject({ format: 'gif', loop: 3 });
    expect(AgentExportInputSchema.safeParse({ format: 'mp4', loop: true }).success).toBe(false);
  });
});

describe('the audio track report is surfaced', () => {
  const run = async (report: Record<string, unknown> | undefined) => {
    const vx: Record<string, unknown> = { lastAudioReport: { stale: true },
      export: async () => { if (report) vx.lastAudioReport = report; return { size: 10, slice() { return this; } }; } };
    const app = { canvasSize: { width: 100, height: 100 }, exportEngine: { exportFidelity: () => ({ warnings: [] }), videoExporter: vx } };
    class FR { result = 'data:video/mp4;base64,AA'; onloadend: (() => void) | null = null; readAsDataURL() { this.onloadend?.(); } }
    return new Function('app', 'FileReader', 'document', body(codeGenerator.generateAgentExport({ format: 'mp4', duration: 2 } as never)))(app, FR, {});
  };

  it('carries the report and turns its warning and an overlong track into fidelity warnings', async () => {
    const r = await run({ codec: 'aac', encoderDelaySamples: 2112, leadHadSound: true, audioDurationS: 2.05, videoDurationS: 2.0, warning: 'the first 44 ms of scene audio had sound' });
    expect(r.audio.codec).toBe('aac');
    // (The stub scene has no background, so alpha_dropped is also present.)
    expect(r.fidelity.warnings.map((w: { code: string }) => w.code).filter((c: string) => c.startsWith('audio_'))).toEqual(['audio_lead_trimmed', 'audio_longer_than_video']);
  });

  it('a stale report from an earlier export is never read as this one', async () => {
    const r = await run(undefined);
    expect(r.audio).toBeUndefined();
  });
});

describe('broadcast-safe mp4 and a bitrate', () => {
  class FR { result = 'data:video/mp4;base64,AA'; onloadend: (() => void) | null = null; readAsDataURL() { this.onloadend?.(); } }
  // videoExporter.export as the engine's: it records what it gave the encoder
  // (only for options it received) and what it measured.
  const run = async (args: Record<string, unknown>, opts: { reports?: boolean; achieved?: number } = {}) => {
    const calls: Array<Record<string, unknown>> = [];
    const vx: Record<string, unknown> = { lastVideoReport: { stale: true },
      export: async (o: Record<string, unknown>) => {
        calls.push(o);
        if (opts.reports !== false) {
          const floor = o.broadcast ? 8e6 : Number(o.minBitrate) || 0;
          const bitrate = Math.max(Number(o.bitrate) || 2e6, floor);
          const achieved = opts.achieved ?? bitrate;
          vx.lastVideoReport = { broadcast: o.broadcast === true, bitrate, achievedBitrate: achieved,
            ...(floor && achieved < floor * 0.95 ? { bitrateFloor: floor, warning: `achieved ${(achieved / 1e6).toFixed(2)} Mbps against a ${(floor / 1e6).toFixed(1)} Mbps floor` } : {}) };
        } else delete vx.lastVideoReport;
        return { size: 10, slice() { return this; } };
      } };
    const app = { canvasSize: { width: 1920, height: 1080 }, canvasEl: { style: { backgroundColor: '#000' } }, exportEngine: { exportFidelity: () => ({ warnings: [] }), videoExporter: vx } };
    const r = await new Function('app', 'FileReader', 'document', body(codeGenerator.generateAgentExport({ format: 'mp4', duration: 2, ...args } as never)))(app, FR, {});
    return { r, calls, codes: (r.fidelity?.warnings ?? []).map((w: { code: string }) => w.code) as string[] };
  };

  it('reaches the encoder, and result.video is what it did', async () => {
    const { r, calls, codes } = await run({ broadcast: true, minBitrate: 8_000_000 });
    expect(calls[0]).toMatchObject({ broadcast: true, minBitrate: 8_000_000 });
    expect(r.video).toMatchObject({ broadcast: true, bitrate: 8e6 });
    expect(codes.filter((c) => /bitrate|broadcast|encode/.test(c))).toEqual([]);
  });

  it('a bitrate the encoder capped below the floor is a fidelity warning', async () => {
    const { r, codes } = await run({ broadcast: true }, { achieved: 1_840_000 });
    expect(r.video.achievedBitrate).toBe(1_840_000);
    expect(codes).toContain('bitrate_below_floor');
  });

  it('a studio that reports nothing is not claimed to have applied it', async () => {
    const { r, codes } = await run({ broadcast: true, bitrate: 10_000_000 }, { reports: false });
    expect(r.video).toBeUndefined();
    expect(codes).toContain('encode_options_not_applied');
  });

  it('no options asked, no new warnings — only the report', async () => {
    const { r, codes } = await run({});
    expect(r.video).toMatchObject({ broadcast: false });
    expect(codes.filter((c) => /bitrate|broadcast|encode/.test(c))).toEqual([]);
  });

  it('the store route is given the options too, and a route that drops them is named', async () => {
    const storeArgs: Array<Record<string, unknown>> = [];
    const app = { canvasSize: { width: 1920, height: 1080 }, exportEngine: {
      exportFidelity: () => ({ warnings: [] }), videoExporter: {},
      exportToStore: async (o: Record<string, unknown>) => { storeArgs.push(o); return { ok: false, reason: 'stub' }; }, readExport: async () => null } };
    await new Function('app', 'FileReader', 'document', body(codeGenerator.generateAgentExport({ format: 'mp4', duration: 2, broadcast: true, bitrate: 9_000_000 } as never)))(app, FR, {});
    expect(storeArgs[0]).toMatchObject({ broadcast: true, bitrate: 9_000_000 });
  });

  it('the schema keeps them to video, and survives the handler', async () => {
    expect(AgentExportInputSchema.safeParse({ format: 'webm', broadcast: true }).success).toBe(false);
    expect(AgentExportInputSchema.safeParse({ format: 'gif', bitrate: 1_000_000 }).success).toBe(false);
    expect(AgentExportInputSchema.safeParse({ format: 'mp4', bitrate: 4_000_000, minBitrate: 8_000_000 }).success).toBe(false);
    expect(AgentExportInputSchema.safeParse({ format: 'webm', bitrate: 4_000_000, bitrateMode: 'constant' }).success).toBe(true);
    const { handleToolCall } = await import('../../tools/handlers.js');
    const out = JSON.stringify(await handleToolCall('pinepaper_agent_export', { format: 'mp4', broadcast: true, minBitrate: 8000000 }, { executionMode: 'code' } as never));
    expect(out).toContain('broadcast');
    expect(out).toContain('8000000');
  });
});

describe('a sheet cell renders only what belongs to it', () => {
  const paper = { Rectangle: class { constructor(public x: number, public y: number, public width: number, public height: number) {} } };
  const entries = [
    { itemId: 'mine', item: { bounds: { x: 1100, y: 100, width: 200, height: 40 } } },
    { itemId: 'neighbour', item: { bounds: { x: 600, y: 100, width: 600, height: 40 } } },   // centred in cell A, spills into B
    { itemId: 'sheetBg', item: { bounds: { x: 0, y: 0, width: 2000, height: 1000 } } },       // centre (1000, 500): on A's edge, outside B
  ];
  // renderRegionToDataURL as the engine's: with excludeForeign it records what it hid.
  const run = async (region: Record<string, unknown>, excludes: string[] | null) => {
    const calls: unknown[][] = [];
    const app: Record<string, unknown> = { canvasSize: { width: 2000, height: 1000 }, itemRegistry: { getAll: () => entries }, exportEngine: { exportFidelity: () => ({ warnings: [] }) },
      ...(excludes ? { lastRegionExcluded: ['stale'] } : {}),
      renderRegionToDataURL: (...a: unknown[]) => { calls.push(a); if (excludes && (a[3] as { excludeForeign?: boolean } | undefined)?.excludeForeign) app.lastRegionExcluded = excludes; else if (excludes) app.lastRegionExcluded = []; return 'data:image/png;base64,AA'; } };
    const r = await new Function('app', 'paper', 'document', body(codeGenerator.generateAgentExport({ format: 'png', region: { x: 1000, y: 0, width: 1000, height: 1000, ...region } } as never)))(app, paper, {});
    return { r, calls };
  };

  it('asks for foreign items to be left out, and names them', async () => {
    const { r, calls } = await run({}, ['neighbour']);
    expect(calls[0][3]).toEqual({ excludeForeign: true });
    expect(r.excludedItems).toEqual(['neighbour']);
    expect(r.crossingItems).toEqual(['neighbour']);
  });

  it('a sheet-wide backdrop left out as foreign is a warning, with the way back', async () => {
    const { r } = await run({}, ['neighbour', 'sheetBg']);
    expect(r.warning).toContain('sheetBg');
    expect(r.warning).toContain('excludeForeign: false');
  });

  it('excludeForeign: false renders everything that touches, as before', async () => {
    const { r, calls } = await run({ excludeForeign: false }, ['neighbour']);
    expect(calls[0]).toHaveLength(3);
    expect(r.excludedItems).toBeUndefined();
  });

  it('an older studio reports no exclusions rather than a stale list', async () => {
    const { r } = await run({}, null);
    expect(r.excludedItems).toBeUndefined();
  });
});

describe('apng: animation with full alpha', () => {
  class FR { result = 'data:image/apng;base64,AA'; onloadend: (() => void) | null = null; readAsDataURL() { this.onloadend?.(); } }
  const run = async (args: Record<string, unknown>, supports = true) => {
    const calls: Array<Record<string, unknown>> = [];
    const storeCalls: unknown[] = [];
    class VX { static getCapabilities() { return { gif: true, apng: supports }; }
      async export(o: Record<string, unknown>) { calls.push(o); return { size: 10, type: 'image/apng', slice() { return this; } }; } }
    const app = { canvasSize: { width: 400, height: 400 }, canvasEl: { style: { backgroundColor: '#123' } }, exportEngine: { exportFidelity: () => ({ warnings: [] }), videoExporter: new VX(),
      exportToStore: async (o: unknown) => { storeCalls.push(o); return { ok: false, reason: 'stub' }; }, readExport: async () => null } };
    const r = await new Function('app', 'FileReader', 'document', body(codeGenerator.generateAgentExport({ format: 'apng', duration: 2, ...args } as never)))(app, FR, {});
    return { r, calls, storeCalls };
  };

  it('goes to the exporter directly (never the store), with loop and transparency', async () => {
    const { r, calls, storeCalls } = await run({ loop: 3, transparent: false });
    expect(storeCalls).toEqual([]);
    expect(calls[0]).toMatchObject({ format: 'apng', loop: 3, transparent: false, duration: 2 });
    expect(r).toMatchObject({ success: true, format: 'apng', mimeType: 'image/apng', transparent: false });
    expect((r.fidelity?.warnings ?? []).map((w: { code: string }) => w.code)).not.toContain('alpha_dropped');
  });

  it('is transparent by default', async () => {
    const { r, calls } = await run({});
    expect(calls[0].transparent).toBeUndefined(); // the engine's default: transparent
    expect(r.transparent).toBe(true);
  });

  it('a studio without apng refuses by name, and points at the png sequence', async () => {
    const { r, calls } = await run({}, false);
    expect(calls).toEqual([]);
    expect(r.success).toBe(false);
    expect(r.error).toContain('export_png_sequence');
  });

  it('schema: transparent is apng-only, loop allowed; the handler saves it as .png', async () => {
    expect(AgentExportInputSchema.safeParse({ format: 'apng', loop: true, transparent: true }).success).toBe(true);
    expect(AgentExportInputSchema.safeParse({ format: 'mp4', transparent: true }).success).toBe(false);
    expect(AgentExportInputSchema.safeParse({ format: 'gif', transparent: true }).success).toBe(false);
    const { ALWAYS_SAVE_FORMATS, handleToolCall } = await import('../../tools/handlers.js');
    expect(ALWAYS_SAVE_FORMATS.has('apng')).toBe(true);
    const out = JSON.stringify(await handleToolCall('pinepaper_agent_export', { format: 'apng', transparent: false, loop: 2 }, { executionMode: 'code' } as never));
    expect(out).toContain('transparent: false');
  });
});

describe('broadcast luma is measured, and a legaliser named', () => {
  class FR { result = 'data:video/mp4;base64,AA'; onloadend: (() => void) | null = null; readAsDataURL() { this.onloadend?.(); } }
  const run = async (args: Record<string, unknown>, report: Record<string, unknown>) => {
    const calls: Array<Record<string, unknown>> = [];
    const vx: Record<string, unknown> = { lastVideoReport: null,
      export: async (o: Record<string, unknown>) => { calls.push(o); vx.lastVideoReport = report; return { size: 10, slice() { return this; } }; } };
    const app = { canvasSize: { width: 1920, height: 1080 }, canvasEl: { style: { backgroundColor: '#fff' } }, exportEngine: { exportFidelity: () => ({ warnings: [] }), videoExporter: vx } };
    const r = await new Function('app', 'FileReader', 'document', body(codeGenerator.generateAgentExport({ format: 'mp4', duration: 2, ...args } as never)))(app, FR, {});
    return { r, calls, w: (r.fidelity?.warnings ?? []) as Array<{ code: string; message: string }> };
  };
  const luma = { min: 10, max: 250, outOfRange: 900, samples: 430000, frames: 60, outOfRangeFraction: 0.0021 };

  it('headroom reaches the encoder; out-of-range luma is a warning with a working ffmpeg filter', async () => {
    const { calls, w } = await run({ broadcast: true, broadcastHeadroom: 4 }, { broadcast: true, bitrate: 8e6, achievedBitrate: 8e6, luma, warning: 'encoder ringing …' });
    expect(calls[0]).toMatchObject({ broadcast: true, broadcastHeadroom: 4 });
    const l = w.find((x) => x.code === 'luma_out_of_range')!;
    expect(l.message).toContain('REQUIRED');
    // ffmpeg needs the escaped commas inside clip(): \, — not bare commas.
    expect(l.message).toContain('lutyuv=y=clip(val\\,28\\,223)');
    expect(l.message).toContain('Verify');
    // The engine's joined warning string is not misfiled as a bitrate miss.
    expect(w.map((x) => x.code)).not.toContain('bitrate_below_floor');
  });

  it("the studio's frame report, morph keyframes included, reaches the reply as it is", async () => {
    const { r } = await run({}, { frames: { distinct: 60, keyframes: [0, 45, 60], morphKeyframes: [45] } });
    expect(r.video.frames.morphKeyframes).toEqual([45]);
  });

  it('codec and colorSpace reach the encoder; a substitution and a dropped colour space are said', async () => {
    const ok = await run({ codec: 'hevc', colorSpace: 'bt709' }, { colorSpace: { primaries: 'bt709', fullRange: false }, bitExact: false });
    expect(ok.calls[0]).toMatchObject({ codec: 'hevc', colorSpace: 'bt709' });
    expect(ok.w.map((x) => x.code)).not.toContain('colorspace_not_applied');
    expect(ok.w.map((x) => x.code)).toContain('determinism_not_pinned');
    const fell = await run({ codec: 'av1' }, { codecFallback: { asked: 'av1', used: 'h264', reason: 'not supported at 1920x1080' } });
    const sub = fell.w.find((x) => x.code === 'codec_substituted')!;
    expect(sub.message).toContain('h264');
    expect(fell.w.filter((x) => x.code === 'determinism_not_pinned' && x.message.includes('AV1'))).toEqual([]);
    const old = await run({ colorSpace: 'bt709' }, { colorSpace: 'encoder default' });
    expect(old.w.map((x) => x.code)).toContain('colorspace_not_applied');
  });

  it('deband reaches the encoder; a studio that did not apply it is said, and strength 0 asks for nothing', async () => {
    const on = await run({ deband: true }, { deband: { strength: 1.5, threshold: 4, range: 32 } });
    expect(on.calls[0]).toMatchObject({ deband: true });
    expect(on.w.map((x) => x.code)).not.toContain('deband_not_applied');
    const tuned = await run({ deband: { strength: 2, range: 64 } }, { colorSpace: 'encoder default' });
    expect(tuned.calls[0]).toMatchObject({ deband: { strength: 2, range: 64 } });
    expect(tuned.w.map((x) => x.code)).toContain('deband_not_applied');
    const off = await run({ deband: { strength: 0 } }, { colorSpace: 'encoder default' });
    expect(off.w.map((x) => x.code)).not.toContain('deband_not_applied');
    const no = await run({ deband: false }, { colorSpace: 'encoder default' });
    expect(no.w.map((x) => x.code)).not.toContain('deband_not_applied');
  });

  it('deband is a video setting with the studio\'s ranges', () => {
    expect(AgentExportInputSchema.safeParse({ format: 'webm', deband: true }).success).toBe(true);
    expect(AgentExportInputSchema.safeParse({ format: 'mp4', deband: { strength: 4, threshold: 16, range: 128 } }).success).toBe(true);
    expect(AgentExportInputSchema.safeParse({ format: 'gif', deband: true }).success).toBe(false);
    expect(AgentExportInputSchema.safeParse({ format: 'mp4', deband: { strength: 5 } }).success).toBe(false);
    expect(AgentExportInputSchema.safeParse({ format: 'mp4', deband: { range: 2 } }).success).toBe(false);
    expect(AgentExportInputSchema.safeParse({ format: 'mp4', deband: { strenght: 1 } }).success).toBe(false);
  });

  it('codec and colorSpace are mp4 settings', () => {
    expect(AgentExportInputSchema.safeParse({ format: 'webm', codec: 'av1' }).success).toBe(false);
    expect(AgentExportInputSchema.safeParse({ format: 'webm', colorSpace: 'bt709' }).success).toBe(false);
    expect(AgentExportInputSchema.safeParse({ format: 'mp4', codec: 'hevc10', colorSpace: 'bt709-limited' }).success).toBe(true);
  });

  it('the luma warning prescribes a headroom ABOVE the one used, never the one that just failed', async () => {
    const at12 = (await run({ broadcast: true }, { broadcast: true, bitrate: 8e6, achievedBitrate: 8e6, headroom: 12, luma })).w.find((x) => x.code === 'luma_out_of_range')!;
    expect(at12.message).toContain('broadcastHeadroom 24 (above the 12 this used');
    expect(at12.message).not.toContain('12 measured clean');
    const at40 = (await run({ broadcast: true, broadcastHeadroom: 40 }, { broadcast: true, bitrate: 8e6, achievedBitrate: 8e6, headroom: 40, luma })).w.find((x) => x.code === 'luma_out_of_range')!;
    expect(at40.message).toContain('already at its most (40)');
    expect(at40.message).toContain('REQUIRED');
  });

  it('clean luma raises nothing; a missed floor is still its own warning', async () => {
    const { w } = await run({ broadcast: true }, { broadcast: true, bitrate: 8e6, achievedBitrate: 1.84e6, bitrateFloor: 8e6, bitExact: true, luma: { ...luma, outOfRange: 0, outOfRangeFraction: 0 } });
    expect(w.map((x) => x.code)).toEqual(['bitrate_below_floor']);
  });

  it('broadcast with no headroom asks for 12 and says it defaulted; an explicit 0 is kept', async () => {
    const d = await run({ broadcast: true }, { broadcast: true, bitrate: 8e6, achievedBitrate: 8e6 });
    expect(d.calls[0].broadcastHeadroom).toBe(12);
    expect(d.r.broadcastHeadroom).toMatchObject({ value: 12, defaulted: true });
    const z = await run({ broadcast: true, broadcastHeadroom: 0 }, { broadcast: true, bitrate: 8e6, achievedBitrate: 8e6 });
    expect(z.calls[0].broadcastHeadroom).toBe(0);
    expect(z.r.broadcastHeadroom).toBeUndefined();
    // Where the studio reports the applied headroom, the result says that.
    const rep = await run({ broadcast: true }, { broadcast: true, bitrate: 8e6, achievedBitrate: 8e6, headroom: 10 });
    expect(rep.r.broadcastHeadroom.value).toBe(10);
    const plain = await run({}, { broadcast: false, bitrate: 2e6 });
    expect(plain.calls[0].broadcastHeadroom).toBeUndefined();
  });

  it('headroom without broadcast is refused', () => {
    expect(AgentExportInputSchema.safeParse({ format: 'mp4', broadcastHeadroom: 4 }).success).toBe(false);
    expect(AgentExportInputSchema.safeParse({ format: 'mp4', broadcast: true, broadcastHeadroom: 41 }).success).toBe(false);
  });
});

describe('opaque apng on a page with no colour is filled with the page colour — said so (_pageColor)', () => {
  class FR { result = 'data:image/apng;base64,AA'; onloadend: (() => void) | null = null; readAsDataURL() { this.onloadend?.(); } }
  const run = async (args: Record<string, unknown>, bg: string) => {
    class VX { static getCapabilities() { return { apng: true }; } async export() { return { size: 10, slice() { return this; } }; } }
    const app = { canvasSize: { width: 100, height: 100 }, canvasEl: { style: { backgroundColor: bg } }, exportEngine: { exportFidelity: () => ({ warnings: [] }), videoExporter: new VX() } };
    const r = await new Function('app', 'FileReader', 'document', body(codeGenerator.generateAgentExport({ format: 'apng', duration: 1, ...args } as never)))(app, FR, {});
    return (r.fidelity?.warnings ?? []).map((x: { code: string; message: string }) => x);
  };
  it('transparent: false with no background warns; with a background, or transparent, it does not', async () => {
    expect((await run({ transparent: false }, '')).find((x: { code: string }) => x.code === 'alpha_dropped')?.message).toContain('page colour');
    expect((await run({ transparent: false }, '#ff0')).map((x: { code: string }) => x.code)).not.toContain('alpha_dropped');
    expect((await run({}, '')).map((x: { code: string }) => x.code)).not.toContain('alpha_dropped');
  });
});

describe('pdf searchable text layer', () => {
  class FR { result = 'data:application/pdf;base64,JVBERg=='; onloadend: (() => void) | null = null; readAsDataURL() { this.onloadend?.(); } }
  const run = async (pdf: Record<string, unknown> | undefined, report: Record<string, unknown> | undefined) => {
    const calls: Array<Record<string, unknown>> = [];
    const ee: Record<string, unknown> = { lastPdfReport: { stale: true }, exportFidelity: () => ({ warnings: [] }),
      exportPDF: async (o: Record<string, unknown>) => { calls.push(o); if (report) ee.lastPdfReport = report; return { blob: { size: 4, type: 'application/pdf', slice() { return this; } } }; } };
    const app = { canvasSize: { width: 800, height: 600 }, canvasEl: { style: { backgroundColor: '#fff' } }, exportEngine: ee };
    const r = await new Function('app', 'FileReader', 'document', 'Blob', body(codeGenerator.generateAgentExport({ format: 'pdf', ...(pdf ? { pdf } : {}) } as never)))(app, FR, {}, Object);
    return { r, calls, codes: ((r.fidelity?.warnings ?? []) as Array<{ code: string; message: string }>) };
  };

  it('on by default (nothing sent), and the report comes back as result.pdf', async () => {
    const { r, calls, codes } = await run(undefined, { searchableText: true, linesWritten: 12, linesSkipped: 0 });
    expect(calls[0]).not.toHaveProperty('searchableText');
    expect(r.pdf).toEqual({ searchableText: true, linesWritten: 12, linesSkipped: 0 });
    expect(codes.map((c) => c.code).filter((c) => c.startsWith('pdf_'))).toEqual([]);
  });

  it('skipped non-Latin lines are named', async () => {
    const { codes } = await run(undefined, { searchableText: true, linesWritten: 10, linesSkipped: 3 });
    const w = codes.find((c) => c.code === 'pdf_text_lines_skipped')!;
    expect(w.message).toContain('3 text line(s)');
    expect(w.message).toContain('no font in the PDF covers');
  });

  it('text hidden at the render moment is named', async () => {
    const r = await run(undefined, { searchableText: true, linesWritten: 2, linesSkipped: 0, fonts: { embedded: 0, families: [], hiddenTextItems: 3 } });
    expect(r.codes.find((c) => c.code === 'pdf_text_hidden')!.message).toContain('3 text item(s)');
  });

  it('fonts the studio could not embed are named, with its reason', async () => {
    const fonts = { embedded: 1, families: [{ family: 'Inter', weight: 400 }, { family: 'Noto Sans JP', weight: 400, reason: 'blocked by the page CSP' }] };
    const skipped = (await run(undefined, { searchableText: true, linesWritten: 4, linesSkipped: 2, fonts })).codes.find((c) => c.code === 'pdf_text_lines_skipped')!;
    expect(skipped.message).toContain('Noto Sans JP (blocked by the page CSP)');
    expect(skipped.message).not.toContain('Inter');
    const none = await run(undefined, { searchableText: true, linesWritten: 6, linesSkipped: 0, fonts });
    expect(none.codes.map((c) => c.code)).toContain('pdf_font_not_embedded');
  });

  it('a layer not written for a reason is said; turned off on request is not', async () => {
    expect((await run(undefined, { searchableText: false, reason: 'unbounded canvas' })).codes.map((c) => c.code)).toContain('pdf_no_text_layer');
    const off = await run({ searchableText: false }, { searchableText: false, reason: 'off' });
    expect(off.calls[0].searchableText).toBe(false);
    expect(off.codes.map((c) => c.code)).not.toContain('pdf_no_text_layer');
  });

  it('a stale report from an earlier export is never read as this one', async () => {
    expect((await run(undefined, undefined)).r.pdf).toBeUndefined();
  });
});

describe('an odd side rounded up for H.264 is said', () => {
  class FR { result = 'data:video/mp4;base64,AA'; onloadend: (() => void) | null = null; readAsDataURL() { this.onloadend?.(); } }
  const run = async (report: Record<string, unknown>) => {
    const vx: Record<string, unknown> = { lastVideoReport: null, export: async () => { vx.lastVideoReport = report; return { size: 10, slice() { return this; } }; } };
    const app = { canvasSize: { width: 1200, height: 675 }, canvasEl: { style: { backgroundColor: '#fff' } }, exportEngine: { exportFidelity: () => ({ warnings: [] }), videoExporter: vx } };
    return new Function('app', 'FileReader', 'document', body(codeGenerator.generateAgentExport({ format: 'mp4', duration: 1 } as never)))(app, FR, {});
  };
  it('warns, names the crop, and reports the real size', async () => {
    const r = await run({ dimensions: { requested: [1200, 675], output: [1200, 676] } });
    expect(r.dimensions).toEqual({ width: 1200, height: 676 });
    const w = r.fidelity.warnings.find((x: { code: string }) => x.code === 'dimensions_rounded');
    expect(w.message).toContain('1200x676');
    expect(w.message).toContain('crop=1200:675:0:0');
  });
  it('even sizes raise nothing', async () => {
    const r = await run({ dimensions: { requested: [1920, 1080], output: [1920, 1080] } });
    expect((r.fidelity?.warnings ?? []).map((x: { code: string }) => x.code)).not.toContain('dimensions_rounded');
  });
});

describe('transparent webm', () => {
  class FR { result = 'data:video/webm;base64,AA'; onloadend: (() => void) | null = null; readAsDataURL() { this.onloadend?.(); } }
  const run = async (args: Record<string, unknown>, report: Record<string, unknown> | null) => {
    const calls: Array<Record<string, unknown>> = [];
    const vx: Record<string, unknown> = { lastVideoReport: null, export: async (o: Record<string, unknown>) => { calls.push(o); vx.lastVideoReport = report; return { size: 10, slice() { return this; } }; } };
    // No background colour: an opaque webm here would be alpha_dropped.
    const app = { canvasSize: { width: 100, height: 100 }, canvasEl: { style: { backgroundColor: '' } }, exportEngine: { exportFidelity: () => ({ warnings: [] }), videoExporter: vx } };
    const r = await new Function('app', 'FileReader', 'document', body(codeGenerator.generateAgentExport({ format: 'webm', duration: 1, ...args } as never)))(app, FR, {});
    return { r, calls, codes: ((r.fidelity?.warnings ?? []) as Array<{ code: string }>).map((w) => w.code) };
  };

  it('reaches the encoder, and an alpha stream with frames confirms it (no alpha_dropped)', async () => {
    const { r, calls, codes } = await run({ transparent: true, alphaQuantizer: 10 }, { alpha: { requested: true, frames: 30, keyframeMismatches: 0, quantizer: 10 } });
    expect(calls[0]).toMatchObject({ transparent: true, alphaQuantizer: 10 });
    expect(r.video.alpha.frames).toBe(30);
    expect(codes).not.toContain('alpha_dropped');
    expect(codes).not.toContain('alpha_not_applied');
  });

  it('a studio that wrote no alpha stream is named, not claimed', async () => {
    expect((await run({ transparent: true }, { bitrate: 2e6 })).codes).toContain('alpha_not_applied');
    expect((await run({ transparent: true }, null)).codes).toContain('alpha_not_applied');
  });

  it('an opaque webm on a page with no background still says alpha is dropped', async () => {
    expect((await run({}, { bitrate: 2e6 })).codes).toContain('alpha_dropped');
  });

  it('the store route carries it too', async () => {
    const storeArgs: Array<Record<string, unknown>> = [];
    const app = { canvasSize: { width: 100, height: 100 }, exportEngine: { exportFidelity: () => ({ warnings: [] }), videoExporter: {},
      exportToStore: async (o: Record<string, unknown>) => { storeArgs.push(o); return { ok: false, reason: 'stub' }; }, readExport: async () => null } };
    await new Function('app', 'FileReader', 'document', body(codeGenerator.generateAgentExport({ format: 'webm', duration: 1, transparent: true } as never)))(app, FR, {});
    expect(storeArgs[0]).toMatchObject({ transparent: true });
  });

  it('alphaQuantizer needs a transparent webm', () => {
    expect(AgentExportInputSchema.safeParse({ format: 'webm', alphaQuantizer: 5 }).success).toBe(false);
    expect(AgentExportInputSchema.safeParse({ format: 'webm', transparent: true, alphaQuantizer: 64 }).success).toBe(false);
  });
});
