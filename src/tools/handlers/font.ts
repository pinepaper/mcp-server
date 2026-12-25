/**
 * Font Studio handler — single action-dispatched tool replacing 16 thin
 * wrappers (per the v1.5.4 critical-review consolidation). Every action
 * is a one-liner against app.fontStudio.<method>(...) — bundling them
 * into one tool slot trims ~15 entries from the tool listing without
 * losing capability.
 */

import type { CallToolResult } from '../../mcp/index.js';
import { mkdir, readFile, readdir, realpath, stat, writeFile } from '../../utils/fs.js';
import { basename, extname, join, resolve, sep } from 'node:path';
import { env } from '../../utils/env.js';
import { confineAssetPath } from '../../utils/asset-paths.js';
import { errorResult, executeOrGenerate, getExecutionMode, type HandlerOptions } from '../handlers.js';
import { getBrowserController } from '../../browser/puppeteer-controller.js';
import { getExportDir, exportFileLink } from '../../utils/export-dir.js';
import { ErrorCodes } from '../../types/schemas.js';
import { emitEnsureFont } from '../../types/code-generator.js';
import { jsLiteral } from '../../utils/js-literal.js';
import { olderStudioRefusalJs } from '../../utils/older-studio.js';

/** Extensions a font file may have, and the largest one read (the bytes travel into the page as a data URI). */
const FONT_EXTENSIONS: readonly string[] = ['.ttf', '.otf', '.woff', '.woff2'];
const FONT_FILE_MAX_BYTES = 16 * 1024 * 1024;

function insideDir(path: string, dir: string): boolean {
  return path === dir || path.startsWith(dir.endsWith(sep) ? dir : dir + sep);
}

/**
 * The REAL path of a font file inside PINEPAPER_FONT_DIR, or null. Symlinks are resolved on both sides, so a link in
 * the folder that points elsewhere is not inside it; only a regular file with a font extension and a bounded size is
 * accepted.
 */
async function fontFileInDir(fontDirRaw: string, requested: string): Promise<string | null> {
  try {
    const baseReal = await realpath(resolve(fontDirRaw));
    const real = await realpath(resolve(baseReal, requested));
    if (!insideDir(real, baseReal)) return null;
    return real;
  } catch {
    return null;
  }
}

/** A refusal reason for a path that is not a plain, bounded font file; null when it is one. */
async function fontFileProblem(path: string): Promise<string | null> {
  if (!FONT_EXTENSIONS.includes(extname(path).toLowerCase())) {
    return `only ${FONT_EXTENSIONS.join(', ')} files can be registered as fonts`;
  }
  const st = await stat(path);
  if (!st.isFile()) return 'it is not a regular file';
  if (st.size > FONT_FILE_MAX_BYTES) return `it is ${st.size} bytes; the limit is ${FONT_FILE_MAX_BYTES}`;
  return null;
}

export type FontHandler = (
  args: Record<string, unknown>,
  options: HandlerOptions,
) => Promise<CallToolResult>;

/**
 * The library the studio builds letters with is fetched the first time it is needed, and only its own font panel asks for
 * it. A headless studio never opens that panel, so every action that builds a letter asks first.
 */
const FONT_LIBRARY_READY = `if (app.fontStudio && app.fontStudio.constructor && typeof app.fontStudio.constructor.ensureOpentype === 'function') await app.fontStudio.constructor.ensureOpentype();`;

/** The path on the canvas with this id: the studio's font functions take the path itself, not its id. */
const fontPathJs = (pathId: string, action: string) => `const _item = app.getItemById(${jsLiteral(pathId)});
  if (!_item) { return { success: false, error: 'no item ' + ${jsLiteral(pathId)} + ' — ${action} needs the id of a PATH already on the canvas' }; }
  if (typeof _item.clone !== 'function' || !_item.curves) {
    return { success: false, error: 'item ' + ${jsLiteral(pathId)} + ' is a ' + (_item.className || 'non-path') + '; ${action} needs a path. Convert it first, or break a group apart and pass one of its paths.' };
  }`;

/** Tidy a drawn letter where it is. The studio may hand back a new outline; the item keeps its id and takes that shape. */
const fontTidyCode = (pathId: string, action: string, call: string, before = '') => `(function() {
  ${fontPathJs(pathId, action)}
  ${before}
  const _before = _item.pathData;
  const _out = ${call};
  if (_out && _out !== _item && _out.pathData) { _item.pathData = _out.pathData; if (typeof _out.remove === 'function') _out.remove(); }
  return { success: true, pathId: ${jsLiteral(pathId)}, changed: _item.pathData !== _before };
})();`;

/**
 * An older studio takes a stroke that CROSSES a larger one (a plus, a t) for a hole and cuts it out, which leaves a gap. The
 * open studio is asked with a plus sign of two bars: joined it covers 500, cut 200. One that cuts is not given such a letter.
 */
const FONT_CROSSING_STROKES = `const _joins = (() => {
    try {
      const plus = new paper.CompoundPath({ children: [[0, 10, 30, 10], [10, 0, 10, 30]].map((r) => new paper.Path.Rectangle(r)), insert: false });
      const one = app.fontStudio.removeOverlap(plus), whole = Math.abs(one.area) > 400;
      if (one !== plus) one.remove();
      plus.remove();
      return whole;
    } catch (e) { return false; }
  })();
  const _parts = _joins ? [] : (_item.children || []).slice().sort((a, b) => Math.abs(b.area) - Math.abs(a.area));
  for (let i = 1; i < _parts.length; i++) for (let j = 0; j < i; j++) {
    if (_parts[j].contains(_parts[i].bounds.center) && _parts[i].getIntersections(_parts[j]).length) {
      return { success: false, error: 'remove_overlap would cut a gap where two strokes of this letter cross, so nothing was changed. Draw the letter as one outline instead.' };
    }
  }`;

/** The font as bytes the page can hand back: an ArrayBuffer does not survive the trip out of the page, base64 does. */
const FONT_OTF_CODE = `(async function() {
  ${FONT_LIBRARY_READY}
  var fs = app.fontStudio;
  if (!fs || typeof fs.exportAsOTF !== 'function') return ${olderStudioRefusalJs('app.fontStudio.exportAsOTF unavailable — update the studio.', 'app.fontStudio.exportAsOTF')};
  var buf = fs.exportAsOTF();
  var u8 = new Uint8Array(buf && buf.buffer ? buf.buffer : buf);
  if (!u8.length) return { success: false, error: 'the font compiled to no bytes — add glyphs with create_glyph first (see get_status).' };
  var bin = '';
  for (var i = 0; i < u8.length; i += 0x8000) bin += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000));
  return { success: true, fontName: fs.fontName || 'font', glyphs: fs.glyphs && typeof fs.glyphs.size === 'number' ? fs.glyphs.size : null, bytes: u8.length, base64: btoa(bin) };
})();`;

const FONT_JSON_CODE = `(function() {
  var fs = app.fontStudio;
  if (!fs || typeof fs.exportData !== 'function') return ${olderStudioRefusalJs('app.fontStudio.exportData unavailable — update the studio.', 'app.fontStudio.exportData')};
  var data = fs.exportData();
  return { success: true, fontName: fs.fontName || 'font', glyphs: data && data.glyphs ? Object.keys(data.glyphs).length : null, json: JSON.stringify(data) };
})();`;

/** Largest font returned inline as well as on disk when the caller passes download: false. */
const FONT_INLINE_MAX_BYTES = 256 * 1024;

/**
 * export / export_data. A browser download goes nowhere in a headless studio, so the font is built in the page,
 * carried out as text, and written to the export folder by the server, and the reply names a file that exists. `download: false` also returns the content in the reply.
 */
async function exportFontFile(kind: 'otf' | 'json', args: Record<string, unknown>, options: HandlerOptions): Promise<CallToolResult> {
  const code = kind === 'otf' ? FONT_OTF_CODE : FONT_JSON_CODE;
  const label = kind === 'otf' ? 'Export font as OTF' : 'Export font data as JSON';
  if ((options.executionMode ?? getExecutionMode()) === 'code' || !options.executeInBrowser) {
    return executeOrGenerate(code, label, options, 'pinepaper_font');
  }
  const controller = options.browserController || getBrowserController();
  if (!controller.connected) {
    try { await controller.connect(); } catch (e) {
      return errorResult(ErrorCodes.BROWSER_NOT_CONNECTED, `could not start the browser: ${e instanceof Error ? e.message : String(e)}`, {}, { toolName: 'pinepaper_font' });
    }
  }
  const run = await controller.executeCode(code, false);
  const r = run.result as { success?: boolean; error?: string; fontName?: string; glyphs?: number | null; bytes?: number; base64?: string; json?: string } | undefined;
  if (!run.success || !r || r.success !== true) {
    return errorResult(ErrorCodes.EXECUTION_ERROR, `font ${kind === 'otf' ? 'export' : 'export_data'} failed: ${r?.error || run.error || 'the studio returned nothing'}`, {}, { toolName: 'pinepaper_font' });
  }
  const content = kind === 'otf' ? Buffer.from(r.base64 || '', 'base64') : Buffer.from(r.json || '', 'utf8');
  if (!content.length || (kind === 'otf' && content.length !== r.bytes)) {
    return errorResult(ErrorCodes.EXECUTION_ERROR, `font ${kind === 'otf' ? 'export' : 'export_data'} failed: ${content.length} bytes arrived from the studio${kind === 'otf' ? `, ${r.bytes} were built` : ''}. No file was written.`, {}, { toolName: 'pinepaper_font' });
  }
  const safe = String(r.fontName || 'font').replace(/[^A-Za-z0-9._-]+/g, '_').replace(/^[._]+/, '').slice(0, 60) || 'font';
  const dir = getExportDir();
  await mkdir(dir, { recursive: true });
  const filePath = join(dir, `${safe}_${Date.now()}.${kind}`);
  await writeFile(filePath, content);
  const inline = args.download === false && content.length <= FONT_INLINE_MAX_BYTES;
  const result: Record<string, unknown> = {
    success: true,
    format: kind,
    fontName: r.fontName,
    ...(typeof r.glyphs === 'number' ? { glyphs: r.glyphs } : {}),
    filePath,
    fileSize: content.length,
    ...(kind === 'otf' ? { signature: content.subarray(0, 4).toString('latin1') } : {}),
    ...(inline ? (kind === 'otf' ? { base64: r.base64 } : { data: JSON.parse(r.json || 'null') }) : {}),
    ...(args.download === false && !inline ? { note: `the content is over ${FONT_INLINE_MAX_BYTES} bytes, so it is in the file only` } : {}),
  };
  return {
    structuredContent: result,
    content: [
      { type: 'text' as const, text: `${kind === 'otf' ? 'Font' : 'Font data'} saved to file:\n\nFile: ${filePath}\nFormat: ${kind}\nSize: ${content.length} bytes\n\nResult: ${JSON.stringify(result, null, 2)}` },
      exportFileLink(filePath, content.length),
    ],
  };
}

async function dispatchFontAction(args: Record<string, unknown>, options: HandlerOptions): Promise<CallToolResult> {
  const action = args.action as string;
  // `family` / `fontFamily` are what create_item and CSS call it; `name` is
  // this tool's word. Both are accepted, so check and load do not ask for
  // { name } from a caller who passed the family under its usual name.
  if (args.name === undefined && (typeof args.family === 'string' || typeof args.fontFamily === 'string')) {
    args = { ...args, name: (args.family ?? args.fontFamily) as string };
  }
  switch (action) {
    case 'check': {
      const { name, text } = args as { name?: string; text?: string };
      if (typeof name !== 'string' || !name) {
        return errorResult(ErrorCodes.INVALID_INPUT, 'font check requires { name } — the font family to test.');
      }
      // INSTALLED and CAN-DRAW-MY-STRING are different answers, and the second
      // is the one that decides the pixels. A font with four glyphs is present
      // and will still render most text in the fallback face — which is the
      // shape Font Studio produces, and the shape a naive probe gets wrong.
      const code = `(async function() {
  if (typeof app.checkFont !== 'function') {
    return ${olderStudioRefusalJs('app.checkFont unavailable — update the studio. document.fonts.check() is not a substitute: it returns true for a family that does not exist.', 'app.checkFont')};
  }
  const r = app.checkFont(${jsLiteral(name)}${text !== undefined ? `, ${jsLiteral(text)}` : ''});
  // LOADED, BUT DRAWS NONE OF THIS TEXT. The studio measures availability against the text given, so a
  // loaded family (Anton) checked against characters it has no glyphs for came back available: false, which this tool
  // calls "not loaded yet". Checked again without the text: if the family is loaded, that is what is said.
  if (r && r.available === false && ${text !== undefined ? 'true' : 'false'} && typeof r.covered === 'string' && r.covered === '') {
    const bare = app.checkFont(${jsLiteral(name)});
    if (bare && bare.available === true) {
      r.available = true;
      r.drawsText = false;
      r.note = r.family + ' is loaded, but has no glyph for any of these characters (' + (r.missing || '') + '), so all of them render in the fallback face.';
      delete r.reason;
    }
  }
  // "Unavailable" read as "cannot be used" — while create_item then loaded and
  // drew the same family (Caveat). Unavailable here means NOT LOADED YET; say
  // whether this studio can load it, and how.
  if (r && r.available === false) {
    r.loadable = 'unknown until tried';
    if (typeof app.listFonts === 'function') {
      try {
        const l = await app.listFonts({});
        const fam = ${jsLiteral(name.split(',')[0].trim().replace(/^['"]|['"]$/g, ''))}.toLowerCase();
        const hit = l && Array.isArray(l.families) && l.families.find(function(f) { return String(f.name || f.family || '').toLowerCase() === fam; });
        if (hit) r.loadable = 'yes — in the studio catalogue';
      } catch (_) { /* keep unknown */ }
    }
    r.hint = 'not loaded yet. create_item / modify_item load a family on first use, or call pinepaper_font {action:"load", name} to load it now (studio catalogue first, then Google Fonts).';
  }
  return { success: true, ...r };
})();`;
      return executeOrGenerate(code, `Check font "${name}"${text ? ' against the given text' : ''}`, options, 'pinepaper_font');
    }
    case 'load': {
      // A way to LOAD a family, not just ask about it: the check says "load it
      // first", and this is the action that does. Same loader
      // create_item uses — studio catalogue, then Google Fonts.
      const { name } = args as { name?: string };
      if (typeof name !== 'string' || !name.trim()) {
        return errorResult(ErrorCodes.INVALID_INPUT, 'font load requires { name } — the font family to load.');
      }
      const code = `(async function() {
  if (typeof app.checkFont !== 'function') {
    return ${olderStudioRefusalJs('app.checkFont unavailable — update the studio.', 'app.checkFont')};
  }${emitEnsureFont(name)}
  if (__font && __font.available === false) return { success: false, action: 'load', ...__font, error: __font.warning };
  return { success: true, action: 'load', family: ${jsLiteral(name)}, available: true, ...(__font || { alreadyLoaded: true }) };
})();`;
      return executeOrGenerate(code, `Load font "${name}"`, options, 'pinepaper_font');
    }
    case 'fallbacks': {
      // Which text items are SILENTLY drawing in something other than what
      // they asked for — the failure nobody notices until the export.
      // A face still downloading measures as a fallback, so without a wait this
      // would list fonts that are merely LOADING. Wait for the fonts in
      // flight first — bounded, so a stalled download cannot hang the call.
      const code = `(async function() {
  if (typeof app.fontFallbacks !== 'function') {
    return ${olderStudioRefusalJs('app.fontFallbacks unavailable — update the studio.', 'app.fontFallbacks')};
  }
  if (typeof document !== 'undefined' && document.fonts && document.fonts.ready) {
    await Promise.race([document.fonts.ready, new Promise(function(r) { setTimeout(r, 5000); })]);
  }
  const items = app.fontFallbacks();
  return { success: true, fallingBack: items, count: Array.isArray(items) ? items.length : 0 };
})();`;
      return executeOrGenerate(code, 'Find text items rendering in a fallback font', options, 'pinepaper_font');
    }
    case 'list_available': {
      const { category, loadedOnly } = args as { category?: string; loadedOnly?: boolean };
      const opts: Record<string, unknown> = {};
      if (category) opts.category = category;
      if (loadedOnly) opts.loadedOnly = true;
      // Guarded: listFonts is newer than some studios. Everything else in this
      // tool authors a font; this is the one action that answers "what can I
      // already use".
      const code = `(async function() {
  if (typeof app.listFonts !== 'function') {
    return ${olderStudioRefusalJs('app.listFonts unavailable — update the studio. Font families can still be SET by name on a text item; this action only lists them.', 'app.listFonts')};
  }
  const r = await app.listFonts(${jsLiteral(opts)});
  return { success: true, ...r };
})();`;
      return executeOrGenerate(code, 'List available font families', options, 'pinepaper_font');
    }
    case 'show_studio': {
      // FontStudio has no `show`. The panel is FontStudioUI's, and nothing on
      // the app facade opens it — the old call resolved to null and reported
      // success, so an agent believed it had opened a UI that never appeared.
      return errorResult(
        ErrorCodes.INVALID_INPUT,
        'show_studio cannot be driven from here: opening the Font Studio panel is a UI action with no engine entry point. '
        + 'Every other font action works headlessly — create_glyph, set_name, get_status, export — so build the font through those '
        + 'and open the panel by hand in the studio if you want to look at it.',
      );
    }
    case 'set_name': {
      const { name } = args as { name: string };
      if (typeof name !== 'string') return errorResult(ErrorCodes.INVALID_INPUT, 'font set_name requires { name: string }');
      const code = `(function() { return app.fontStudio.setFontName(${jsLiteral(name)}); })();`;
      return executeOrGenerate(code, `Set font name to "${name}"`, options, 'pinepaper_font');
    }
    case 'get_required_chars': {
      const { set } = args as { set?: string };
      const setArg = set ? jsLiteral(set) : '"minimum"';
      const code = `(function() { return app.fontStudio.getRequiredCharacters(${setArg}); })();`;
      return executeOrGenerate(code, `Get required characters (${set || 'minimum'} set)`, options, 'pinepaper_font');
    }
    case 'get_status': {
      const code = `(function() { return app.fontStudio.getCompletionStatus(); })();`;
      return executeOrGenerate(code, 'Get font completion status', options, 'pinepaper_font');
    }
    case 'create_glyph': {
      const { character, pathId } = args as { character: string; pathId: string };
      if (typeof character !== 'string' || typeof pathId !== 'string') {
        return errorResult(ErrorCodes.INVALID_INPUT, 'font create_glyph requires { character, pathId }');
      }
      // createGlyph(char, paperPath) wants the PAPER PATH — it clones it and
      // reads .bounds and .curves. This passed the registry id string, so the
      // engine read .curves off a string and built a glyph from nothing.
      const code = `(async function() {
  ${fontPathJs(pathId, 'create_glyph')}
  ${FONT_LIBRARY_READY}
  const _glyph = app.fontStudio.createGlyph(${jsLiteral(character)}, _item);
  return { success: true, character: ${jsLiteral(character)}, pathId: ${jsLiteral(pathId)}, advanceWidth: _glyph && _glyph.advanceWidth };
})();`;
      return executeOrGenerate(code, `Create glyph for "${character}" from path ${pathId}`, options, 'pinepaper_font');
    }
    case 'create_space': {
      const { width } = args as { width?: number };
      if (width !== undefined && (typeof width !== 'number' || !Number.isFinite(width))) {
        return errorResult(ErrorCodes.INVALID_INPUT, `font create_space width must be a finite number; got ${JSON.stringify(width) ?? String(width)}.`);
      }
      // The studio takes the width from its spacing setting, not as an argument.
      const code = `(async function() {
  ${FONT_LIBRARY_READY}
  ${width !== undefined ? `app.fontStudio.setSpacing({ wordSpacing: ${width} });` : ''}
  const _glyph = app.fontStudio.createSpaceGlyph();
  return { success: true, character: ' ', advanceWidth: _glyph && _glyph.advanceWidth };
})();`;
      return executeOrGenerate(code, `Create space glyph${width ? ` (width: ${width})` : ''}`, options, 'pinepaper_font');
    }
    case 'remove_glyph': {
      const { character } = args as { character: string };
      if (typeof character !== 'string') return errorResult(ErrorCodes.INVALID_INPUT, 'font remove_glyph requires { character }');
      const code = `(function() { return app.fontStudio.removeGlyph(${jsLiteral(character)}); })();`;
      return executeOrGenerate(code, `Remove glyph for "${character}"`, options, 'pinepaper_font');
    }
    case 'set_metrics': {
      const metrics = (args.metrics ?? args) as Record<string, unknown>;
      const cleanMetrics: Record<string, unknown> = {};
      for (const k of ['unitsPerEm', 'ascender', 'descender', 'xHeight', 'capHeight']) {
        if (metrics[k] !== undefined) cleanMetrics[k] = metrics[k];
      }
      const code = `(function() { return app.fontStudio.setMetrics(${jsLiteral(cleanMetrics)}); })();`;
      return executeOrGenerate(code, 'Set font metrics', options, 'pinepaper_font');
    }
    case 'export':
      return exportFontFile('otf', args, options);
    case 'load_into_document': {
      const code = `(async function() { ${FONT_LIBRARY_READY} return app.fontStudio.loadIntoDocument(); })();`;
      return executeOrGenerate(code, 'Load font into document', options, 'pinepaper_font');
    }
    case 'export_data':
      return exportFontFile('json', args, options);
    case 'import_data': {
      const { data } = args as { data: object };
      if (!data || typeof data !== 'object') return errorResult(ErrorCodes.INVALID_INPUT, 'font import_data requires { data: object }');
      const code = `(async function() { ${FONT_LIBRARY_READY} return app.fontStudio.importData(${jsLiteral(data)}); })();`;
      return executeOrGenerate(code, 'Import font data from JSON', options, 'pinepaper_font');
    }
    case 'clear': {
      const code = `(function() { return app.fontStudio.clear(); })();`;
      return executeOrGenerate(code, 'Clear all glyphs and reset font', options, 'pinepaper_font');
    }
    case 'remove_overlap': {
      const { pathId } = args as { pathId: string };
      if (typeof pathId !== 'string') return errorResult(ErrorCodes.INVALID_INPUT, 'font remove_overlap requires { pathId }');
      const code = fontTidyCode(pathId, action, 'app.fontStudio.removeOverlap(_item)', FONT_CROSSING_STROKES);
      return executeOrGenerate(code, `Remove overlaps from path ${pathId}`, options, 'pinepaper_font');
    }
    case 'correct_direction': {
      const { pathId } = args as { pathId: string };
      if (typeof pathId !== 'string') return errorResult(ErrorCodes.INVALID_INPUT, 'font correct_direction requires { pathId }');
      const code = fontTidyCode(pathId, action, 'app.fontStudio.correctDirection(_item)');
      return executeOrGenerate(code, `Correct path direction for ${pathId}`, options, 'pinepaper_font');
    }
    case 'cleanup_path': {
      const { pathId, removeOverlap, correctDirection, smooth, smoothTolerance } = args as {
        pathId: string;
        removeOverlap?: boolean;
        correctDirection?: boolean;
        smooth?: boolean;
        smoothTolerance?: number;
      };
      if (typeof pathId !== 'string') return errorResult(ErrorCodes.INVALID_INPUT, 'font cleanup_path requires { pathId }');
      const optsObj: Record<string, unknown> = {};
      if (removeOverlap !== undefined) optsObj.removeOverlap = removeOverlap;
      if (correctDirection !== undefined) optsObj.correctDirection = correctDirection;
      if (smooth !== undefined) optsObj.smooth = smooth;
      if (smoothTolerance !== undefined) optsObj.smoothTolerance = smoothTolerance;
      const code = fontTidyCode(pathId, action, `app.fontStudio.cleanupPath(_item, ${jsLiteral(optsObj)})`);
      return executeOrGenerate(code, `Cleanup path ${pathId}`, options, 'pinepaper_font');
    }
    case 'measure_text': {
      const {
        content, text, fontFamily, family, name: nameArg, fontSize, fontWeight, fontStyle,
        letterSpacing, wordSpacing, leading, lineHeight, maxWidth, maxHeight, textTransform,
      } = args as Record<string, unknown>;
      const measuredContent = typeof content === 'string' ? content : typeof text === 'string' ? text : undefined;
      if (measuredContent === undefined) {
        return errorResult(ErrorCodes.INVALID_INPUT, 'font measure_text requires { content: string } (or { text: string }).');
      }
      const spec: Record<string, unknown> = { content: measuredContent };
      const fam = typeof fontFamily === 'string' ? fontFamily : typeof family === 'string' ? family : typeof nameArg === 'string' ? nameArg : undefined;
      if (fam !== undefined) spec.fontFamily = fam;
      if (typeof fontSize === 'number') spec.fontSize = fontSize;
      if (fontWeight !== undefined) spec.fontWeight = fontWeight;
      if (typeof fontStyle === 'string') spec.fontStyle = fontStyle;
      if (letterSpacing !== undefined) spec.letterSpacing = letterSpacing;
      if (wordSpacing !== undefined) spec.wordSpacing = wordSpacing;
      if (typeof leading === 'number') spec.leading = leading;
      if (typeof lineHeight === 'number') spec.lineHeight = lineHeight;
      if (typeof maxWidth === 'number') spec.maxWidth = maxWidth;
      if (typeof maxHeight === 'number') spec.maxHeight = maxHeight;
      if (typeof textTransform === 'string') spec.textTransform = textTransform;
      const code = `(function() {
  if (typeof app.measureText !== 'function') {
    return ${olderStudioRefusalJs('app.measureText unavailable — update the studio.', 'app.measureText')};
  }
  const m = app.measureText(${jsLiteral(spec)});
  return { success: true, action: 'measure_text', ...(m || {}) };
})();`;
      return executeOrGenerate(code, 'Measure text layout & metrics', options, 'pinepaper_font');
    }
    case 'register_font': {
      const { name, url, dataUrl, base64, filePath, descriptors } = args as {
        name?: string;
        url?: string;
        dataUrl?: string;
        base64?: string;
        filePath?: string;
        descriptors?: Record<string, string>;
      };
      if (typeof name !== 'string' || !name.trim()) {
        return errorResult(ErrorCodes.INVALID_INPUT, 'font register_font requires { family | name }.');
      }
      let source: string | undefined = typeof dataUrl === 'string' && dataUrl
        ? dataUrl
        : typeof url === 'string' && url
          ? url
          : undefined;
      if (!source && typeof base64 === 'string' && base64.trim()) {
        source = base64.trim().startsWith('data:') ? base64.trim() : `data:font/ttf;base64,${base64.trim()}`;
      }
      if (!source && typeof filePath === 'string' && filePath.trim()) {
        const fontDirRaw = (env('PINEPAPER_FONT_DIR') || '').trim();
        let resolvedPath: string | null = null;
        if (fontDirRaw) resolvedPath = await fontFileInDir(fontDirRaw, filePath);
        if (!resolvedPath) {
          const confined = await confineAssetPath(filePath);
          if ('error' in confined) {
            return errorResult(ErrorCodes.INVALID_PARAMS, confined.error, { filePath }, { toolName: 'pinepaper_font' });
          }
          resolvedPath = confined.path;
        }
        let problem: string | null;
        try { problem = await fontFileProblem(resolvedPath); } catch (err) { problem = (err instanceof Error ? err.message : String(err)).split(resolvedPath).join(basename(resolvedPath)); }
        if (problem) {
          return errorResult(ErrorCodes.INVALID_PARAMS, `font register_font cannot use "${filePath}": ${problem}.`, { filePath }, { toolName: 'pinepaper_font' });
        }
        try {
          const bytes = await readFile(resolvedPath);
          const ext = extname(resolvedPath).slice(1).toLowerCase() || 'ttf';
          const mime = ext === 'otf' ? 'font/otf' : ext === 'woff2' ? 'font/woff2' : ext === 'woff' ? 'font/woff' : 'font/ttf';
          source = `data:${mime};base64,${bytes.toString('base64')}`;
        } catch (err) {
          // The file's name only, as the listing gives it: an absolute path names the person's own folders. Node's
          // own message repeats the path, so it is cut down to the name there too.
          const fileName = basename(resolvedPath);
          const why = (err instanceof Error ? err.message : String(err)).split(resolvedPath).join(fileName);
          return errorResult(ErrorCodes.EXECUTION_ERROR, `Failed to read font file ${fileName}: ${why}`);
        }
      }
      if (!source) {
        return errorResult(ErrorCodes.INVALID_INPUT, 'font register_font requires one of { url, dataUrl, base64, filePath }.');
      }
      const descLiteral = descriptors ? jsLiteral(descriptors) : 'undefined';
      const code = `(async function() {
  if (typeof app.registerFont !== 'function') {
    return ${olderStudioRefusalJs('app.registerFont unavailable — update the studio.', 'app.registerFont')};
  }
  const r = await app.registerFont(${jsLiteral(name.trim())}, ${jsLiteral(source)}, ${descLiteral});
  return { success: true, action: 'register_font', ...(r || { family: ${jsLiteral(name.trim())} }) };
})();`;
      return executeOrGenerate(code, `Register font "${name.trim()}"`, options, 'pinepaper_font');
    }
    case 'load_google_font': {
      const { name, weights } = args as { name?: string; weights?: Array<number | string> };
      if (typeof name !== 'string' || !name.trim()) {
        return errorResult(ErrorCodes.INVALID_INPUT, 'font load_google_font requires { family | name }.');
      }
      const weightsArg = Array.isArray(weights) && weights.length ? jsLiteral(weights) : 'undefined';
      const code = `(async function() {
  if (typeof app.loadGoogleFont !== 'function') {
    return ${olderStudioRefusalJs('app.loadGoogleFont unavailable — update the studio.', 'app.loadGoogleFont')};
  }
  const r = await app.loadGoogleFont(${jsLiteral(name.trim())}, ${weightsArg});
  return { success: true, action: 'load_google_font', ...(r || { family: ${jsLiteral(name.trim())} }) };
})();`;
      return executeOrGenerate(code, `Load Google Font "${name.trim()}"`, options, 'pinepaper_font');
    }
    case 'list_local_fonts': {
      const rawDir = (env('PINEPAPER_FONT_DIR') || '').trim();
      if (!rawDir) {
        return {
          content: [{
            type: 'text' as const,
            text: JSON.stringify({
              success: true,
              configured: false,
              fontDir: null,
              fonts: [],
              note: 'PINEPAPER_FONT_DIR is not set. Set PINEPAPER_FONT_DIR=/path/to/fonts in MCP server env to expose local .ttf/.otf/.woff/.woff2 files, or use load_google_font / register_font { url }.',
            }, null, 2),
          }],
        };
      }
      const fontDir = resolve(rawDir);
      // FILE NAMES, NOT THE PERSON'S FOLDER PATH. The listing goes to the model, and
      // an absolute path names the person's own folders (often their user name). register_font { filePath } takes the
      // file name and finds it in PINEPAPER_FONT_DIR, so the name is all a caller needs; `filePath` keeps its key and
      // holds that name, and `fontDir` is the folder's own name.
      const folderName = basename(fontDir) || 'PINEPAPER_FONT_DIR';
      try {
        const fontDirReal = await realpath(fontDir);
        const entries = await readdir(fontDir);
        const fonts: Array<{ family: string; filename: string; filePath: string; format: string; bytes: number }> = [];
        for (const entry of entries) {
          const ext = extname(entry).toLowerCase();
          if (!['.ttf', '.otf', '.woff', '.woff2'].includes(ext)) continue;
          const fp = join(fontDir, entry);
          // Only a regular file that really lives in the folder: a link that leads out is not listed, and its size is not read.
          let real: string;
          try { real = await realpath(fp); } catch { continue; }
          if (!insideDir(real, fontDirReal)) continue;
          const st = await stat(real);
          if (!st.isFile()) continue;
          fonts.push({
            family: entry.slice(0, -ext.length).replace(/[-_]+/g, ' '),
            filename: entry,
            filePath: entry,
            format: ext.slice(1),
            bytes: st.size,
          });
        }
        return {
          content: [{
            type: 'text' as const,
            text: JSON.stringify({ success: true, configured: true, fontDir: folderName, count: fonts.length, fonts }, null, 2),
          }],
        };
      } catch (err) {
        const why = (err instanceof Error ? err.message : String(err)).split(fontDir).join(folderName);
        return errorResult(ErrorCodes.EXECUTION_ERROR, `Could not list PINEPAPER_FONT_DIR (${folderName}): ${why}`);
      }
    }
    default:
      return errorResult(
        ErrorCodes.INVALID_INPUT,
        `Unknown font action "${action}". Valid: check, load, fallbacks, list_available, measure_text, register_font, load_google_font, list_local_fonts, show_studio, set_name, get_required_chars, get_status, create_glyph, create_space, remove_glyph, set_metrics, export, load_into_document, export_data, import_data, clear, remove_overlap, correct_direction, cleanup_path.`,
      );
  }
}

export const fontHandlers: Record<string, FontHandler> = {
  pinepaper_font: dispatchFontAction,
};
