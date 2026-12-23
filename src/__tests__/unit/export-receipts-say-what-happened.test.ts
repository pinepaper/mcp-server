/**
 * Four export replies say what the file is.
 *
 * - A whole-board png / webp of a page with no background is filled white by the studio unless the export asks for
 *   alpha, so the server asks, accepts `transparent`, and the jpg warning's advice holds.
 * - The bitrate_exceeded advice is the same in video.warnings and in fidelity.warnings.
 * - prerollDraw: 'always' on a studio whose export route drops it is named.
 * - A scene look counts an imported picture it restyled through the scene filter in images.
 */
import { describe, it, expect } from 'bun:test';
import { codeGenerator } from '../../types/code-generator.js';
import { AgentExportInputSchema } from '../../types/schemas.js';
import { noteEncoderRan } from '../../tools/handlers.js';

const exportCode = (input: Record<string, unknown>) => codeGenerator.generateAgentExport(input as never);

describe('png / webp stills and the alpha channel', () => {
  it('transparent is accepted for png and webp, and still refused where no alpha can be carried', () => {
    for (const format of ['png', 'webp', 'apng', 'webm']) expect(AgentExportInputSchema.safeParse({ format, transparent: true }).success).toBe(true);
    for (const format of ['jpg', 'mp4', 'gif']) {
      const r = AgentExportInputSchema.safeParse({ format, transparent: true });
      expect(r.success).toBe(false);
      if (!r.success) expect(JSON.stringify(r.error.issues)).not.toContain('keeps alpha already');
    }
  });

  it('the still asks the studio for alpha only when the caller did', () => {
    expect(exportCode({ format: 'png', transparent: true })).toContain(': {}), transparent: true });');
    expect(exportCode({ format: 'webp', transparent: false })).toContain(': {}), transparent: false });');
    expect(exportCode({ format: 'png' })).toContain('{ time: __stillT } : {}) });');
  });

  // The page function, run against a studio that fills an unset page (isPageTransparent() === false).
  const alphaLoss = (input: Record<string, unknown>, app: Record<string, unknown>) => {
    const code = exportCode(input);
    const start = code.indexOf('function alphaLoss(fmt) {');
    const end = code.indexOf('\n  }\n', start) + 4;
    const fn = new Function('app', `${code.slice(start, end)}\nreturn alphaLoss;`)(app) as (fmt: string) => Array<{ code: string; message: string }>;
    return fn(String(input.format));
  };
  const bare = { canvasEl: { style: { backgroundColor: '' } }, isPageTransparent: () => false };

  it('a whole-board png / webp of a page with no background says the alpha was filled, and how to keep it', () => {
    for (const format of ['png', 'webp']) {
      const w = alphaLoss({ format }, bare);
      expect(w.map((x) => x.code)).toEqual(['alpha_dropped']);
      expect(w[0]!.message).toContain('transparent: true');
    }
  });

  it('a gif of a page with no background says it was filled; with a background it does not', () => {
    expect(alphaLoss({ format: 'gif' }, bare).map((x) => x.code)).toEqual(['alpha_dropped']);
    expect(alphaLoss({ format: 'gif' }, { ...bare, canvasEl: { style: { backgroundColor: '#123456' } } })).toEqual([]);
  });

  it('with no format given (auto, which a still resolves to png in the page) it is said too', () => {
    const code = exportCode({});
    const start = code.indexOf('function alphaLoss(fmt) {');
    const fn = new Function('app', `${code.slice(start, code.indexOf('\n  }\n', start) + 4)}\nreturn alphaLoss;`)(bare) as (fmt: string) => Array<{ code: string }>;
    expect(fn('png').map((x) => x.code)).toEqual(['alpha_dropped']);
  });

  it('not when alpha was asked for, the page is marked transparent, a background is set, or it is a region', () => {
    expect(alphaLoss({ format: 'png', transparent: true }, bare)).toEqual([]);
    expect(alphaLoss({ format: 'png' }, { ...bare, isPageTransparent: () => true })).toEqual([]);
    expect(alphaLoss({ format: 'png' }, { ...bare, canvasEl: { style: { backgroundColor: 'rgb(10, 10, 10)' } } })).toEqual([]);
    expect(alphaLoss({ format: 'png', region: { x: 0, y: 0, width: 100, height: 100 } }, bare)).toEqual([]);
    // a studio that cannot say whether it fills the page is not guessed at
    expect(alphaLoss({ format: 'png' }, { canvasEl: bare.canvasEl })).toEqual([]);
  });

  it('the jpg warning no longer sends the caller to a format that fills the same way', () => {
    const w = alphaLoss({ format: 'jpg' }, bare);
    expect(w[0]!.message).toContain('png or webp with transparent: true');
  });
});

describe('bitrate_exceeded says one thing in every list of the reply', () => {
  it('the copy in fidelity.warnings is corrected with the others', () => {
    const stale = "the 0.10 Mbps target was exceeded. To land under it: lower fps or resolution; or bitrateMode: 'constant', which held VP9 closer; or bitrateMode: 'quantizer' with a higher quantizer.";
    const r: any = {
      video: { encode: { codec: 'avc1.640028' }, hardwareAcceleration: 'prefer-software', bitrateMode: 'variable', bitrateCeilingHeld: false, warnings: [{ code: 'bitrate_exceeded', message: stale }] },
      fidelity: { warnings: [{ code: 'bitrate_exceeded', message: stale }] },
    };
    noteEncoderRan(r);
    for (const m of [r.video.warnings[0].message, r.fidelity.warnings[0].message] as string[]) {
      expect(m).toContain('The encoder that ran: avc1.640028');
      expect(m).not.toContain("bitrateMode: 'constant'");
      expect(m).not.toContain('To land under it');
    }
    expect(r.fidelity.warnings[0].message).toBe(r.video.warnings[0].message);
  });
});

describe("prerollDraw: 'always' is confirmed from the studio's range receipt", () => {
  it('the check is in the export code only when it was asked for', () => {
    const asked = exportCode({ format: 'mp4', duration: 1, startTime: 2, prerollDraw: 'always' });
    expect(asked).toContain("code: 'preroll_draw_not_applied'");
    expect(asked).toContain('__vr.range.preroll.drawn !== true');
    expect(exportCode({ format: 'mp4', duration: 1, startTime: 2 })).not.toContain('preroll_draw_not_applied');
    expect(exportCode({ format: 'mp4', duration: 1, startTime: 2, prerollDraw: 'auto' })).not.toContain('preroll_draw_not_applied');
  });
});

describe('a scene look says why images is 0 when it restyled an image', () => {
  it('the apply reply carries imagesNote, built from the items the look restyled', () => {
    const code = codeGenerator.generateLook({ action: 'apply', look: '8-bit', target: 'scene' } as never);
    expect(code).toContain('res.imagesNote = ');
    expect(code).toContain("it.className === 'Raster'");
  });
});
