/**
 * Studio URL targeting, letter_collage codegen safety, camera schema shape,
 * engine symbol names and export settings.
 *
 * One describe-block per guarantee so a failure points at it by name.
 */

import { describe, it, expect } from 'bun:test';
import { sameStudioTarget, validateStudioUrl } from '../../browser/url-target.js';
import { CameraAnimatesParamsSchema, RelationTypeSchema } from '../../types/schemas.js';
import { codeGenerator } from '../../types/code-generator.js';

// =============================================================================
// browser_connect URL change-detection (port prefixes)
// =============================================================================

describe('sameStudioTarget — port prefixes are distinct targets', () => {
  // A substring check would treat ":30000" as containing ":3000" and
  // silently skip reconnection.
  it('detects port-prefix mismatch as a different target', () => {
    expect(
      sameStudioTarget(
        'http://localhost:30000/editor?agent=1&mode=agent',
        'http://localhost:3000'
      )
    ).toBe(false);
  });

  it('detects the reverse port-prefix mismatch', () => {
    expect(
      sameStudioTarget(
        'http://localhost:3000/editor?agent=1&mode=agent',
        'http://localhost:30000'
      )
    ).toBe(false);
  });

  it('treats stored "/editor?agent=…" as same target when caller passes bare origin (idempotent reconnect)', () => {
    expect(
      sameStudioTarget(
        'http://localhost:3000/editor?agent=1&mode=agent',
        'http://localhost:3000'
      )
    ).toBe(true);
  });

  it('matches when caller supplies /editor explicitly', () => {
    expect(
      sameStudioTarget(
        'http://localhost:3000/editor?agent=1&mode=agent',
        'http://localhost:3000/editor'
      )
    ).toBe(true);
  });

  it('ignores a single trailing slash on user input', () => {
    expect(
      sameStudioTarget(
        'http://localhost:3000/editor?agent=1&mode=agent',
        'http://localhost:3000/'
      )
    ).toBe(true);
  });

  it('detects scheme mismatch (http vs https)', () => {
    expect(
      sameStudioTarget(
        'http://localhost:3000/editor?agent=1&mode=agent',
        'https://localhost:3000'
      )
    ).toBe(false);
  });

  it('detects host mismatch', () => {
    expect(
      sameStudioTarget(
        'http://localhost:3000/editor?agent=1&mode=agent',
        'http://staging:3000'
      )
    ).toBe(false);
  });

  it('detects prod vs local mismatch', () => {
    expect(
      sameStudioTarget(
        'https://pinepaper.studio/editor?agent=1&mode=agent',
        'http://localhost:3000'
      )
    ).toBe(false);
  });

  it('returns true when both inputs are undefined (nothing to compare)', () => {
    expect(sameStudioTarget(undefined, undefined)).toBe(true);
  });

  it('returns false when only one side is defined', () => {
    expect(sameStudioTarget('http://localhost:3000/editor', undefined)).toBe(false);
    expect(sameStudioTarget(undefined, 'http://localhost:3000')).toBe(false);
  });

  it('falls back to string equality on unparseable URL', () => {
    expect(sameStudioTarget('not-a-url', 'not-a-url')).toBe(true);
    expect(sameStudioTarget('not-a-url', 'also-bad')).toBe(false);
  });
});

// =============================================================================
// Studio URL scheme allow-list
// =============================================================================

describe('validateStudioUrl — scheme allow-list', () => {
  it('accepts http://', () => {
    const v = validateStudioUrl('http://localhost:3000');
    expect(v.ok).toBe(true);
  });

  it('accepts https://', () => {
    const v = validateStudioUrl('https://pinepaper.studio');
    expect(v.ok).toBe(true);
  });

  it('rejects file://', () => {
    const v = validateStudioUrl('file:///etc/passwd');
    expect(v.ok).toBe(false);
    if (!v.ok) expect(v.error).toContain('file:');
  });

  it('rejects javascript:', () => {
    const v = validateStudioUrl('javascript:alert(1)');
    expect(v.ok).toBe(false);
    if (!v.ok) expect(v.error).toContain('javascript:');
  });

  it('rejects data:', () => {
    const v = validateStudioUrl('data:text/html,<script>alert(1)</script>');
    expect(v.ok).toBe(false);
    if (!v.ok) expect(v.error).toContain('data:');
  });

  it('rejects malformed URLs', () => {
    const v = validateStudioUrl('not a url at all');
    expect(v.ok).toBe(false);
    if (!v.ok) expect(v.error).toContain('Invalid');
  });
});

// =============================================================================
// letter_collage codegen (failure is reported, no comment injection)
// =============================================================================

describe('letter_collage codegen — failure reporting and comment safety', () => {
  const code = codeGenerator.generateCreateLetterCollage({
    text: 'hello',
    fontSize: 48,
    fontFamily: 'Arial',
    spacing: 0.5,
    cornerRadius: 4,
    shadowEnabled: false,
  });

  it('returns success: false when collageId cannot be resolved', () => {
    // The failure branch must exist, so the IIFE never returns
    // { success: true, collageId: null }.
    expect(code).toContain('if (!collageId)');
    expect(code).toContain("success: false");
    expect(code).toContain('createLetterCollage returned no id');
  });

  it('does not interpolate raw text into the leading // comment', () => {
    // The comment is static. The first non-whitespace line of the
    // generated code must NOT contain the user-supplied text — otherwise
    // a newline in text could break out and inject code.
    const leadingComment = code.split('\n').find((l) => l.startsWith('//')) || '';
    expect(leadingComment).not.toContain('hello');
  });

  it('keeps text safely JSON.stringify-escaped in the runtime value', () => {
    // The actual text usage on line `const text = ${JSON.stringify(text)}`
    // must remain — it's the safe interpolation point.
    expect(code).toContain('const text = "hello"');
  });

  it('survives a text containing a newline + injection attempt without breaking out of the comment', () => {
    const evil = 'hi\n  app.deleteAll(); //';
    const code = codeGenerator.generateCreateLetterCollage({
      text: evil,
      fontSize: 48,
      fontFamily: 'Arial',
      spacing: 0.5,
      cornerRadius: 4,
      shadowEnabled: false,
    });
    // The newline in `text` must be JSON-escaped to "\n" so the const text =
    // "..." line stays on one line — no real newline can break out of the
    // string literal into executable code.
    expect(code).toContain('const text = "hi\\n  app.deleteAll(); //";');
    // The dangerous substring must NEVER appear in the leading comment
    // (which is static).
    const leadingComment = code.split('\n').find((l) => l.startsWith('//')) || '';
    expect(leadingComment).not.toContain('app.deleteAll');
    // Round-trip sanity: the generated code parses as valid JS.
    expect(() => new Function('app', code)).not.toThrow();
  });
});

// =============================================================================
// 'particle' letter-collage style (re-typable dot-cloud font)
// =============================================================================

describe("letter_collage 'particle' style", () => {
  it('emits style particle and forwards the density knobs when given', () => {
    const code = codeGenerator.generateCreateLetterCollage({
      text: 'DOTS',
      style: 'particle',
      palette: 'neon',
      particleSpacing: 3,
      particleDotSize: 1.5,
    });
    expect(code).toContain('"style": "particle"');
    expect(code).toContain('"particleSpacing": 3');
    expect(code).toContain('"particleDotSize": 1.5');
  });

  it('omits the density knobs when not supplied (FxTool derives defaults)', () => {
    const code = codeGenerator.generateCreateLetterCollage({ text: 'DOTS', style: 'particle' });
    expect(code).toContain('"style": "particle"');
    expect(code).not.toContain('particleSpacing');
    expect(code).not.toContain('particleDotSize');
  });
});

// =============================================================================
// camera_animate schema shape
// =============================================================================

describe('CameraAnimatesParamsSchema — no mode or target', () => {
  it('does not include mode or target in its shape', () => {
    // Zod's .shape exposes the declared keys.
    const keys = Object.keys(CameraAnimatesParamsSchema.shape);
    expect(keys).not.toContain('mode');
    expect(keys).not.toContain('target');
  });

  it('strips mode/target when present in input (graceful for old clients)', () => {
    const parsed = CameraAnimatesParamsSchema.parse({
      keyframes: [],
      duration: 2,
      mode: 'fly_to',
      target: { x: 100, y: 200 },
    });
    // Default Zod parsing strips unknown keys silently — confirm that's what
    // happens here, so a stale client sending old fields does not error.
    expect((parsed as Record<string, unknown>).mode).toBeUndefined();
    expect((parsed as Record<string, unknown>).target).toBeUndefined();
  });
});

// =============================================================================
// FxTool alignment — new relations are wired everywhere
// =============================================================================

describe('Relation alignment — group_morphs_to + moves_along_path', () => {
  it('includes both new relations in RelationTypeSchema', () => {
    expect(RelationTypeSchema.options).toContain('group_morphs_to');
    expect(RelationTypeSchema.options).toContain('moves_along_path');
  });
});

// =============================================================================
// agent_export MP4/WebM bitrate
// =============================================================================

// =============================================================================
// MCP→FxTool symbol names
// =============================================================================

describe('Mask codegen — FxTool mask symbols', () => {
  // FxTool exposes app.applyMask/applyAnimatedMask/removeMask as convenience
  // wrappers (PinePaper's applyMask / applyAnimatedMask / removeMask), plus
  // app.maskingSystem.applyCustomMask
  // for keyframe-based masks. There is no app.maskSystem.*; calling it would
  // always throw "Masks aren't available in this build".

  it('batch_execute apply_mask: resolves item from id and calls app.applyAnimatedMask(item, preset, options)', () => {
    const code = codeGenerator.generateAgentBatchExecute({
      operations: [{ type: 'apply_mask', itemId: '$0', maskPreset: 'iris', maskOptions: { duration: 1.2 } }],
    });
    expect(code).not.toContain('app.maskSystem');
    expect(code).toContain('app.getItemById(targetId)');
    expect(code).toContain('app.applyAnimatedMask(item,');
    expect(code).toContain('(item, "iris", ');
    expect(code).toContain('"duration":1.2');
  });

  it('pinepaper_apply_mask: uses app.applyAnimatedMask with positional preset', () => {
    const code = codeGenerator.generateApplyAnimatedMask({
      itemId: 'item_5',
      preset: 'wipeLeft',
      options: { duration: 0.8 },
    });
    expect(code).not.toContain('app.maskSystem');
    expect(code).toContain('app.applyAnimatedMask(item,');
    expect(code).toContain('(item, "wipeLeft", ');
    expect(code).toContain('app.getItemById');
  });

  // The door of the page itself, not maskingSystem's: only that one keeps the keys an item has.
  it('pinepaper_apply_mask (custom keyframes): goes through the same door, with the shape and its keys', () => {
    const code = codeGenerator.generateApplyAnimatedMask({
      itemId: 'item_5',
      maskType: 'star',
      keyframes: [{ time: 0, properties: {} }, { time: 1, properties: {} }],
    });
    expect(code).toContain('app.applyAnimatedMask(item,');
    expect(code).toContain('maskType: "star"');
  });

  it('pinepaper_apply_custom_mask: goes through the same door', () => {
    const code = codeGenerator.generateApplyCustomMask({
      itemId: 'item_5',
      maskType: 'star',
      keyframes: [{ time: 0, properties: {} } as any, { time: 1, properties: {} } as any],
      maskOptions: { repeat: 2 },
    } as any);
    expect(code).not.toContain('app.maskSystem');
    expect(code).toContain('app.applyAnimatedMask(item,');
    expect(code).toContain('maskType: "star"');
    expect(code).toContain('"star"');
    expect(code).toContain('app.getItemById');
  });

  it('pinepaper_remove_mask: resolves item and passes the masked group to app.removeMask', () => {
    const code = codeGenerator.generateRemoveMask({ itemId: 'item_5' });
    expect(code).not.toContain('app.maskSystem');
    expect(code).toContain('app.removeMask(');
    expect(code).toContain('(maskedGroup);');
    expect(code).toContain('app.getItemById');
  });
});

describe('Widget export codegen — route through app.exportEngine', () => {
  // FxTool exposes exportWidget / exportWidgetHTML only on app.exportEngine
  // (ExportEngine.exportWidget / ExportEngine.exportWidgetHTML), not on the app
  // object; calling them there would return "Widget export not available".

  it('pinepaper_export_widget: calls app.exportEngine.exportWidget', () => {
    const code = codeGenerator.generateExportWidget({ download: false } as any);
    expect(code).not.toMatch(/app\.exportWidget\(/);
    expect(code).toContain('app.exportEngine.exportWidget(');
  });

  it('pinepaper_export_widget_html: calls app.exportEngine.exportWidgetHTML', () => {
    const code = codeGenerator.generateExportWidgetHtml({ download: false } as any);
    expect(code).not.toMatch(/app\.exportWidgetHTML\(/);
    expect(code).toContain('app.exportEngine.exportWidgetHTML(');
  });
});

describe('Other FxTool symbol names', () => {
  // Three smaller engine names the codegen must use.

  it('create_scene relations: calls app.addRelation(srcId, tgtId, …), not app.relationManager.addRelation(item, item, …)', () => {
    // The relations-in-scene codegen lives in generateCreateScene.
    const code = codeGenerator.generateCreateScene({
      items: [
        { name: 'a', itemType: 'circle', position: { x: 0, y: 0 } },
        { name: 'b', itemType: 'circle', position: { x: 100, y: 0 } },
      ],
      relations: [{ source: 'a', target: 'b', type: 'orbits' }],
    } as any);
    expect(code).not.toContain('app.relationManager');
    expect(code).toMatch(/app\.addRelation\(\s*sourceId,\s*targetId,\s*"orbits"/);
  });

  it('selection codegen: uses app.getSelectedItems() (FxTool has no getSelection)', () => {
    const selectAll = codeGenerator.generateSelection({ action: 'select_all' } as any);
    const get = codeGenerator.generateSelection({ action: 'get' } as any);
    const deleteSel = codeGenerator.generateSelection({ action: 'delete_selected' } as any);
    for (const code of [selectAll, get, deleteSel]) {
      expect(code).not.toMatch(/app\.getSelection\(/);
      expect(code).toContain('app.getSelectedItems()');
    }
  });

  it('background get codegen: uses app.getBackgroundMode() and returns {mode}', () => {
    const code = codeGenerator.generateBackground({ action: 'get' } as any);
    expect(code).not.toMatch(/app\.getBackground\(\)/);
    expect(code).toContain('app.getBackgroundMode');
    expect(code).toContain('mode');
  });
});

// =============================================================================
// pinepaper_camera fit_view action
// =============================================================================

describe('pinepaper_camera fit_view action', () => {
  // FxTool's app.fitView() serves this action and mobile gestures. The MCP
  // surfaces it as an action on the camera umbrella.
  it('is documented in the pinepaper_camera tool description', async () => {
    const { PINEPAPER_TOOLS } = await import('../../tools/definitions.js');
    const camera = PINEPAPER_TOOLS.find((t) => t.name === 'pinepaper_camera');
    expect(camera).toBeDefined();
    expect(camera!.description).toContain('fit_view');
  });

  it('dispatcher emits app.fitView() and rejects on unknown action lists fit_view as valid', async () => {
    const { handleToolCall } = await import('../../tools/handlers.js');
    const result = await handleToolCall('pinepaper_camera', { action: 'fit_view' });
    expect(result.isError).toBeFalsy();
    const text = (result.content[0] as { type: string; text: string }).text;
    expect(text).toContain('app.fitView');
  });
});

describe('generateAgentExport — VideoEncoder gets a numeric bitrate', () => {
  // Without care the encoder throws:
  //   "Failed to read the 'bitrate' property from 'VideoEncoderConfig':
  //    Value is not of type 'unsigned long long'."
  // because FxTool's ExportEngine._quickExportVideo hardcodes
  // quality:undefined for mp4/webm, then _calculateBitrate(w, h, undefined)
  // → Math.round(base * undefined) → NaN. The MCP must (1) pass a numeric
  // `quality` (not just `bitrate`, which FxTool ignores) and (2) skip
  // _quickExportVideo for mp4/webm so the quality reaches the encoder.

  const baseInput = {
    platform: 'instagram' as const,
    quality: 'high' as const,
    framing: 'canvas' as const,
  };

  it('mp4: emits numeric `quality` in baseVideoSettings, not just `bitrate`', () => {
    const code = codeGenerator.generateAgentExport({ ...baseInput, format: 'mp4' });
    expect(code).toMatch(/baseVideoSettings\s*=\s*\{[^}]*quality:\s*settings\.compression/);
    // Compression preset for 'high' is 0.95 — must appear in the settings literal.
    expect(code).toContain('"compression":0.95');
  });

  it('mp4: prefers videoExporter.export over _quickExportVideo (bypasses the undefined-quality clobber)', () => {
    const code = codeGenerator.generateAgentExport({ ...baseInput, format: 'mp4' });
    // The mp4/webm branch must run before the _quickExportVideo branch.
    // Compare the *call sites*, not bare mentions — comments contain the symbol.
    const mp4Branch = code.indexOf("(format === 'mp4' || format === 'webm')");
    const quickCall = code.indexOf('app.exportEngine._quickExportVideo(');
    expect(mp4Branch).toBeGreaterThan(-1);
    expect(quickCall).toBeGreaterThan(-1);
    expect(mp4Branch).toBeLessThan(quickCall);
  });

  it('webm: same direct-path bypass as mp4', () => {
    const code = codeGenerator.generateAgentExport({ ...baseInput, format: 'webm' });
    expect(code).toMatch(/baseVideoSettings\s*=\s*\{[^}]*quality:\s*settings\.compression/);
    expect(code).toContain("(format === 'mp4' || format === 'webm')");
  });

  it('gif: still routes through _quickExportVideo (which handles gifQuality correctly)', () => {
    const code = codeGenerator.generateAgentExport({ ...baseInput, format: 'gif' });
    // GIF should NOT take the mp4/webm-only branch — gif uses _quickExportVideo
    // because that path forwards gifQuality to gif.js.
    expect(code).toContain('_quickExportVideo');
  });

  it('uses each quality tier\'s compression value (draft/standard/high)', () => {
    const draft = codeGenerator.generateAgentExport({ ...baseInput, format: 'mp4', quality: 'draft' });
    const standard = codeGenerator.generateAgentExport({ ...baseInput, format: 'mp4', quality: 'standard' });
    const high = codeGenerator.generateAgentExport({ ...baseInput, format: 'mp4', quality: 'high' });
    expect(draft).toContain('"compression":0.6');
    expect(standard).toContain('"compression":0.85');
    expect(high).toContain('"compression":0.95');
  });

  // baseVideoSettings.duration must respect the request; a fixed 5s would
  // silently truncate any longer play_timeline.
  it('respects requested duration for animated formats, not a fixed 5s', () => {
    const nineSec = codeGenerator.generateAgentExport({ ...baseInput, format: 'mp4', duration: 9 });
    // baseVideoSettings is a JS object literal in the generated IIFE — unquoted key.
    expect(nineSec).toMatch(/baseVideoSettings\s*=\s*\{[^}]*duration:\s*9\b/);

    const twentySec = codeGenerator.generateAgentExport({ ...baseInput, format: 'webm', duration: 20 });
    expect(twentySec).toMatch(/baseVideoSettings\s*=\s*\{[^}]*duration:\s*20\b/);

    const gifTwelve = codeGenerator.generateAgentExport({ ...baseInput, format: 'gif', duration: 12 });
    expect(gifTwelve).toMatch(/baseVideoSettings\s*=\s*\{[^}]*duration:\s*12\b/);
  });

  it('falls back to 5s default when duration is omitted', () => {
    const code = codeGenerator.generateAgentExport({ ...baseInput, format: 'mp4' });
    expect(code).toMatch(/baseVideoSettings\s*=\s*\{[^}]*duration:\s*5\b/);
  });

  // The ceiling is VIDEO_MAX_DURATION_S because mp4/webm are held in the studio's
  // export store and paged into a file — a duration past the inline ceiling on
  // a studio WITHOUT that store is refused by the emitted code, by name, so a
  // higher cap cannot turn into an out-of-memory.
  it('Zod rejects out-of-range duration', async () => {
    const { AgentExportInputSchema, VIDEO_MAX_DURATION_S } = await import('../../types/schemas.js');
    expect(() => AgentExportInputSchema.parse({ platform: 'instagram', duration: 0 })).toThrow();
    expect(() => AgentExportInputSchema.parse({ platform: 'instagram', duration: VIDEO_MAX_DURATION_S + 1 })).toThrow();
    expect(() => AgentExportInputSchema.parse({ platform: 'instagram', duration: 30 })).not.toThrow();
    // A ten-minute export is accepted.
    expect(() => AgentExportInputSchema.parse({ platform: 'youtube', format: 'mp4', duration: 600 })).not.toThrow();
  });

  // GIF is not codec-bounded: _exportGIF hands gif.js a quality level, not a
  // bitrate target, so size scales with frames × dimensions instead of settling
  // near bitrate × duration. The editor UI has always stopped GIF presets at 15s
  // while video goes to 60; the cap keeps the agent surface from requesting
  // durations no human could pick through the UI.
  describe('GIF duration cap', () => {
    it('rejects a GIF longer than the cap, naming duration as the offending field', async () => {
      const { AgentExportInputSchema, GIF_MAX_DURATION_S } = await import('../../types/schemas.js');
      const result = AgentExportInputSchema.safeParse({
        platform: 'twitter', format: 'gif', duration: GIF_MAX_DURATION_S + 1,
      });
      expect(result.success).toBe(false);
      if (!result.success) {
        const issue = result.error.issues.find((i) => i.path.includes('duration'));
        expect(issue).toBeDefined();
        // The message has to tell the agent what to do instead, or it will retry
        // the same call verbatim.
        expect(issue!.message).toMatch(/mp4|webm/i);
      }
    });

    it('accepts a GIF exactly at the cap', async () => {
      const { AgentExportInputSchema, GIF_MAX_DURATION_S } = await import('../../types/schemas.js');
      expect(() => AgentExportInputSchema.parse({
        platform: 'twitter', format: 'gif', duration: GIF_MAX_DURATION_S,
      })).not.toThrow();
    });

    it('leaves the 60s ceiling intact for codec-bounded formats', async () => {
      const { AgentExportInputSchema } = await import('../../types/schemas.js');
      for (const format of ['mp4', 'webm'] as const) {
        expect(() => AgentExportInputSchema.parse({ platform: 'youtube', format, duration: 60 }))
          .not.toThrow();
      }
    });

    it('does not fire on format "auto" — auto never resolves to gif', async () => {
      const { AgentExportInputSchema } = await import('../../types/schemas.js');
      // generateAgentExport resolves auto via preset.staticFormat (png/svg/pdf),
      // so a long "auto" export is never a GIF and must not be blocked.
      expect(() => AgentExportInputSchema.parse({ platform: 'twitter', duration: 60 })).not.toThrow();
      expect(() => AgentExportInputSchema.parse({ platform: 'twitter', format: 'auto', duration: 60 }))
        .not.toThrow();
    });

    it('is enforced on the code-generation path too, not just the handler', () => {
      // generateAgentExport re-parses its input, so the cap holds even for
      // callers that reach the emitter directly.
      expect(() => codeGenerator.generateAgentExport({ ...baseInput, format: 'gif', duration: 45 }))
        .toThrow();
    });
  });
});

// =============================================================================
// generator region (mirrors FxTool)
// =============================================================================

describe('pinepaper_execute_generator — optional region', () => {
  // FxTool added `options.region = {x, y, width, height}` to executeGenerator
  // so generators can draw into a clipped sub-region instead of full-canvas.
  // MCP exposes it via ExecuteGeneratorInputSchema.region.

  it('codegen passes the three-arg signature (name, params, options) when no region', () => {
    const code = codeGenerator.generateExecuteGenerator({
      generatorName: 'drawBokeh',
      params: { bgColor: '#0b0f1a' },
    });
    // No region → options is {} but still positionally present.
    // The params are built first (a foreground generator may get interactive: true), then passed.
    expect(code).toMatch(/const __gp = \{[^}]*"bgColor":\s*"#0b0f1a"[^}]*\};/);
    expect(code).toMatch(/app\.executeGenerator\("drawBokeh",\s*__gp,\s*__gopts\)/);
    expect(code).toContain('const __gopts = {};');
  });

  it('codegen routes region into options.region (FxTool reads it from arg #3)', () => {
    const code = codeGenerator.generateExecuteGenerator({
      generatorName: 'drawBokeh',
      params: {},
      region: { x: 100, y: 200, width: 400, height: 300 },
    });
    expect(code).toMatch(/app\.executeGenerator\("drawBokeh",\s*__gp,\s*__gopts\)/);
    expect(code).toContain('const __gopts = {"region":{"x":100,"y":200,"width":400,"height":300}};');
  });

  it('codegen surfaces region in the return payload for agent feedback', () => {
    const code = codeGenerator.generateExecuteGenerator({
      generatorName: 'drawGrid',
      params: {},
      region: { x: 0, y: 0, width: 200, height: 200 },
    });
    expect(code).toContain('region: {"x":0,"y":0,"width":200,"height":200}');
  });

  it('Zod rejects invalid regions (width/height must be positive)', async () => {
    const { ExecuteGeneratorInputSchema } = await import('../../types/schemas.js');
    expect(() => ExecuteGeneratorInputSchema.parse({
      generatorName: 'drawBokeh',
      region: { x: 0, y: 0, width: 0, height: 100 },
    })).toThrow();
    expect(() => ExecuteGeneratorInputSchema.parse({
      generatorName: 'drawBokeh',
      region: { x: 0, y: 0, width: 100, height: -50 },
    })).toThrow();
    expect(() => ExecuteGeneratorInputSchema.parse({
      generatorName: 'drawBokeh',
      region: { x: 0, y: 0, width: 100, height: 100 },
    })).not.toThrow();
  });

  it('agent_batch_execute execute_generator op accepts generatorRegion', () => {
    const code = codeGenerator.generateAgentBatchExecute({
      operations: [{
        type: 'execute_generator',
        generatorName: 'drawWaves',
        generatorParams: {},
        generatorRegion: { x: 50, y: 50, width: 300, height: 150 },
      }],
    });
    expect(code).toMatch(/app\.executeGenerator\("drawWaves",\s*__gp,\s*__gopts\)/);
    expect(code).toContain('const __gopts = {"region":{"x":50,"y":50,"width":300,"height":150}};');
  });
});
