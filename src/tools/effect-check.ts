/**
 * NO SILENT SUCCESS, the runtime half. A call classed 'mutates'
 * (effect-class.ts) is fingerprinted before and after; a success that changed
 * nothing measurable is FLAGGED in the result text the model reads, and a
 * result that names an item not on the canvas FAILS.
 *
 * Flag, not fail: an idempotent call (a background set to the colour it
 * already is) rightly changes nothing, and refusing it would be the mirror of
 * the bug this hunts. A named item that does not exist is no such case — it
 * is a contradiction (add_marker's invented 'marker_added').
 *
 * The fingerprint is the AUTHORED scene — items' data, un-animated style and
 * placement, relations, background, canvas, map colours, placed sounds — kept
 * IN THE PAGE between the two probes; only the verdict crosses the wire. It
 * was the engine's full snapshot until the first live sweep: that carries the
 * playhead and live transforms, so during playback every no-op looked changed.
 */
import { jsLiteral } from '../utils/js-literal.js';
import { CAMERA_ASKED_JS } from './kept.js';

/** In-page fingerprint, shared by both probes. */
const FINGERPRINT_JS = `function __ppFingerprint() {
  // AUTHORED state, not the live frame. The engine's full snapshot carries the
  // playhead and every item's CURRENT transform, so while the timeline plays
  // every call looked changed — the three misses of the first live sweep
  // (re-applied colour, same canvas size, a repeated highlight). Animated
  // values are left out; what a call can author is kept.
  const o = {};
  const playing = !!app.isPlayingKeyframes;
  const plain = function (k, v) {
    if (typeof k === 'string' && (k.charAt(0) === '_' || /^(selected|hovered|isHovered|cached|lastRender|renderTick|frame|playbackTime|time)$/.test(k))) return undefined;
    if (typeof v === 'function') return undefined;
    if (v && typeof v === 'object' && (v.data instanceof Uint8ClampedArray || (typeof ImageData !== 'undefined' && v instanceof ImageData))) return undefined;
    if (v && typeof v === 'object' && typeof v.toCSS === 'function') return v.toCSS(true);
    return v;
  };
  const S = function (v) { try { return JSON.stringify(v, plain); } catch (e) { return ''; } };
  // A subsystem is read only once something has made it: reading its getter would build it.
  const had = function (name) { return !!(app._initialized && app._initialized.has(name)); };
  const bent = had('deformPresets') && app.deformPresets && app.deformPresets._active && typeof app.deformPresets._active.has === 'function' ? app.deformPresets._active : null;
  try {
    const reg = app.itemRegistry && app.itemRegistry.getAll ? app.itemRegistry.getAll() : null;
    if (reg) {
      o.items = reg.map(function (e) {
        const it = e.item || {};
        const d = it.data || {};
        const keys = Array.isArray(d.keyframes) ? d.keyframes : [];
        const animated = {};
        keys.forEach(function (k) { Object.keys((k && k.properties) || {}).forEach(function (p) { animated[p] = 1; }); });
        const moves = keys.length || (d.animationType && d.animationType !== 'none');
        const style = {};
        ['fillColor', 'strokeColor', 'strokeWidth', 'opacity', 'fontSize', 'fontFamily', 'content', 'visible', 'blendMode',
          // Drawn by the item and settable, so a change to one of them is a change (a new dash pattern read as none).
          'dashArray', 'dashOffset', 'strokeCap', 'strokeJoin', 'leading', 'letterSpacing', 'fontWeight', 'justification', 'shadowColor', 'shadowBlur'].forEach(function (p) {
          if (!animated[p] && !(p === 'fillColor' && animated.color) && it[p] !== undefined) style[p] = plain(p, it[p]);
        });
        if (!moves && it.position) style.at = [Math.round(it.position.x), Math.round(it.position.y)];
        if (!moves && it.scaling) style.scale = [Math.round(it.scaling.x * 1000), Math.round(it.scaling.y * 1000)];
        if (!moves && typeof it.rotation === 'number') style.rot = Math.round(it.rotation * 100);
        // A slant or a mirror moves the outline and leaves position, scale and rotation alone; a reorder moves only the index.
        // While the scene plays, an outline a relation or a deform is drawing moves by itself, and is left out.
        const still = !moves && !(playing && ((d.associations && (d.associations.length || Object.keys(d.associations).length)) || (bent && bent.has(e.id || e.itemId))));
        if (still && Array.isArray(it.segments)) style.outline = it.segments.slice(0, 8).map(function (s) { return [Math.round(s.point.x * 10), Math.round(s.point.y * 10)]; });
        if (still && !Array.isArray(it.segments) && it.matrix && typeof it.matrix.a === 'number') style.turn = [it.matrix.a, it.matrix.b, it.matrix.c, it.matrix.d].map(function (n) { return Math.round(n * 1000); });
        if (it.shadowOffset && it.shadowBlur && !animated.shadowOffset) style.shadowAt = [Math.round(it.shadowOffset.x), Math.round(it.shadowOffset.y)];
        // The look a cutout style gave a picture is noted under a name of the studio's own.
        if (d._cutoutStyle) style.cutout = d._cutoutStyle;
        if (typeof it.closed === 'boolean') style.closed = it.closed;
        // A clip's place, trim and speed are kept beside the item, not in its data.
        const p = e.properties || {};
        ['clipStartTime', 'inPoint', 'outPoint', 'timeRemap', 'playbackRate', 'rate', 'volume', 'muted', 'loop'].forEach(function (k) { if (p[k] !== undefined) style['clip.' + k] = p[k]; });
        if (typeof it.index === 'number') style.z = it.index;
        return (e.id || e.itemId) + '|' + (e.type || '') + '|' + S(d) + '|' + S(style);
      }).join('\\n');
    }
  } catch (e) {}
  try { const rr = app.relationRegistry; if (rr && rr.exportForSave) o.relations = S(rr.exportForSave()); } catch (e) {}
  try { if (app.listRenderHooks) o.renderHooks = S(app.listRenderHooks()); } catch (e) {}
  // Patterns are scene state of their own: a phase_wave at t=0 or before its
  // window moves no member, so the items alone read a real create or modify as
  // no change.
  try { if (app.listPatterns) o.patterns = S(app.listPatterns()); } catch (e) {}
  // Deformations live in the engine's own registry, not on the item (a deform that rendered was
  // reported NO CHANGE). Its preset, params and stack are what a deform call authors; the live geometry is not.
  try {
    // deformPresets is a lazy getter: read it only once something has made it, or every call would build it.
    const dp = app._initialized && app._initialized.has('deformPresets') ? app.deformPresets : null;
    if (dp && dp._active && typeof dp._active.forEach === 'function') {
      const ds = [];
      dp._active.forEach(function (st, id) {
        ds.push([id, st && st.presetName, st && st.params, st && st.stack ? st.stack.map(function (l) { return [l.presetName, l.params]; }) : []]);
      });
      o.deforms = S(ds);
    }
  } catch (e) {}
  // SCENE-LEVEL STATE OUTSIDE ITEMS (sweep v2: add_filter and camera_animate
  // were real changes read as none). The camera's track is a relation on the
  // pseudo-source 'camera', which no registry item carries.
  try { if (app.filterSystem && app.filterSystem.exportForSave) o.filters = S(app.filterSystem.exportForSave()); } catch (e) {}
  try {
    // Camera keyframes live in relationRegistry._cameraAnimation.params (a
    // virtual item, no registry entry), read through getCameraAnimationParams.
    // getRelations('camera') looks in the associations and is always empty
    // for them (sweep v3: camera_animate still read as no change).
    const rr = app.relationRegistry;
    const cam = rr && rr.getCameraAnimationParams ? rr.getCameraAnimationParams() : null;
    const tilt = rr && rr.cameraTilt;
    o.camera = S([cam, tilt && tilt.serialize ? tilt.serialize() : null]);
  } catch (e) {}
  try { const c = app.config || {}; o.background = S([c.currentBackgroundMode, c.currentBackgroundGenerator, c.generatorParams, app.canvasEl && app.canvasEl.style && app.canvasEl.style.backgroundColor]); } catch (e) {}
  try { const cs = app.getCanvasSize && app.getCanvasSize(); if (cs) o.canvas = cs.width + 'x' + cs.height + (cs.unbounded ? ':unbounded' : ''); } catch (e) {}
  try {
    // The view moves on its own while a camera animation plays.
    const v = app.view || (typeof paper !== 'undefined' && paper.view);
    if (!playing && v && v.center) o.view = Math.round(v.zoom * 1000) + '@' + Math.round(v.center.x) + ',' + Math.round(v.center.y);
  } catch (e) {}
  try { if (app.mapSystem && app.mapSystem.getRegionOverrideCount) o.mapColours = app.mapSystem.getRegionOverrideCount() + ':' + S(app.mapSystem._regionColorOverrides ? Array.from(app.mapSystem._regionColorOverrides.entries()) : null); } catch (e) {}
  // Connectors, charts, countries that move and loose drawings hold their own state, on no item: each of them was made, and reported as
  // "it did not happen".
  try { const cm = had('diagramSystem') && app.diagramSystem.connectorManager; if (cm && typeof cm.serialize === 'function') o.connectors = S(cm.serialize()); } catch (e) {}
  try { const ch = had('chartSystem') && app.chartSystem._charts; if (ch && typeof ch.forEach === 'function') { const cs = []; ch.forEach(function (c, id) { cs.push([id, c && c.type, c && c.renderConfig, c && c.options]); }); o.charts = S(cs); } } catch (e) {}
  try { const ms = had('mapSystem') && app.mapSystem; if (ms) o.mapMotion = S([ms._regionAnimations && ms._regionAnimations.size !== undefined ? Array.from(ms._regionAnimations.entries()) : null, !!ms._globeMode, ms.currentMap && ms.currentMap.id]); } catch (e) {}
  try { const g = app.patternGroup; if (!playing && g && g.children) o.drawings = String(g.children.length); } catch (e) {}
  try { if (app._initialized && app._initialized.has('synthSounds')) o.sounds = S(app.synthSounds.list().map(function (x) { return [x.id, x.startTime, x.duration]; })); } catch (e) {}
  return o;
}`;

/**
 * The step an undo would go back from. A call that changed the scene and recorded no step of its own (a page colour, a mirroring, a
 * new order, a pattern, a filter, an effect, a camera move) shared the step of whatever came next, or of nothing: one undo took away
 * the thing made before it as well, and redo never brought the change back. It is recorded here, once, for every such call; one that
 * records its own, or has one waiting, is left alone.
 *
 * A step that waits for the studio's timer is taken at once. Left waiting, it was taken in the middle of the next call, without what
 * that one changed, or during an export, where a studio records nothing, and was lost. Where a step takes more than an eighth of a second
 * (many thousands of items) the timer stays: from there on the studio itself waits longer and puts calls in quick succession into one step.
 */
const HISTORY_MARK_JS = `function __ppHistoryMark() {
  const h = app.historyManager;
  if (!h || !Array.isArray(h.history) || typeof h.saveState !== 'function') return null;
  return { length: h.history.length, index: h.currentIndex, top: h.history[h.currentIndex] };
}
function __ppLandStep() {
  const h = app.historyManager;
  if (h && h._saveDebounceTimer && typeof h._flushPendingSave === 'function' && !(h._lastSnapshotCostMs > 125)) h._flushPendingSave();
}`;

/**
 * The camera in those steps. A step lists the relations of the items, and the camera is on none of them: an undo left it on the page. A
 * newer studio writes it into that list itself; an older one reads it there and never writes it. So it is written where it is missing,
 * and going back to a step without one takes the camera away and shows the whole page again. Page code that runs before any call that may
 * make a camera, once for a page.
 */
export const CAMERA_IN_STEPS_JS: string = `try { (() => {
  const h = app.historyManager, reg = app.relationRegistry;
  if (!h || !reg || h.__ppCamera || typeof h.captureSnapshot !== 'function' || typeof h.applySnapshot !== 'function') return;
  const take = h.captureSnapshot, put = h.applySnapshot, named = (s) => (Array.isArray(s.relationData) ? s.relationData : []).some((r) => r && r.relation === 'camera_animates');
  h.__ppCamera = true;
  h.captureSnapshot = function () {
    const s = take.apply(this, arguments), params = s && !named(s) ? ${CAMERA_ASKED_JS}() : null;
    if (params) s.relationData = (s.relationData || []).concat({ fromId: 'camera', toId: null, relation: 'camera_animates', params });
    return s;
  };
  h.applySnapshot = function (s) {
    const had = !!reg._cameraAnimation, r = put.apply(this, arguments);
    if (had && s && !named(s) && typeof app.fitView === 'function') app.fitView();
    return r;
  };
})(); } catch (e) { /* the steps are as the studio makes them */ }`;

export const EFFECT_BEFORE_JS: string = `(function () {
  ${FINGERPRINT_JS}
  ${HISTORY_MARK_JS}
  ${CAMERA_IN_STEPS_JS}
  try { __ppLandStep(); } catch (e) { /* it is taken by the studio's timer */ }
  window.__ppEffectBefore = __ppFingerprint();
  try { window.__ppHistoryBefore = __ppHistoryMark(); } catch (e) { window.__ppHistoryBefore = null; }
  return { ok: true };
})();`;

/** After-probe: compares against the before fingerprint; checks the named ids exist. */
export function effectAfterJs(ids: string[]): string {
  return `(function () {
  ${FINGERPRINT_JS}
  ${HISTORY_MARK_JS}
  const a = window.__ppEffectBefore || null;
  const b = __ppFingerprint();
  window.__ppEffectBefore = null;
  const checked = Object.keys(b);
  const changed = a ? checked.filter(function (k) { return a[k] !== b[k]; }) : null;
  let stepSaved = false;
  try {
    const was = window.__ppHistoryBefore, h = app.historyManager, now = was && changed && changed.length ? __ppHistoryMark() : null;
    if (now && now.length === was.length && now.index === was.index && now.top === was.top && !h.batchMode && !h._saveDebounceTimer) {
      if (typeof h.saveStateDebounced === 'function') h.saveStateDebounced(); else h.saveState();
      stepSaved = true;
    }
    __ppLandStep();
  } catch (e) { /* the change stands without a step of its own */ }
  window.__ppHistoryBefore = null;
  const ids = ${jsLiteral(ids)};
  const missing = ids.filter(function (id) {
    try {
      if (app.getItemById && app.getItemById(id)) return false;
      if (app.itemRegistry && app.itemRegistry.get && app.itemRegistry.get(id)) return false;
    } catch (e) {}
    return true;
  });
  return { ok: !!a, checked: checked, changed: changed, missing: missing, stepSaved: stepSaved };
})();`;
}

/** The item ids a result names as made or touched (itemId, itemIds, ids). */
export function namedItemIds(result: unknown): string[] {
  if (!result || typeof result !== 'object') return [];
  const r = result as Record<string, unknown>;
  const out: string[] = [];
  const add = (v: unknown) => { if (typeof v === 'string' && /^item_\d+$/.test(v)) out.push(v); };
  add(r.itemId);
  for (const k of ['itemIds', 'ids']) if (Array.isArray(r[k])) (r[k] as unknown[]).forEach(add);
  return [...new Set(out)].slice(0, 50);
}

/** Calls whose returned id is legitimately gone afterwards. */
export function idMayBeGone(tool: string, action: string | undefined): boolean {
  return /delete|remove|clear|ungroup|break_apart|unhighlight/.test(`${tool}:${action ?? ''}`);
}

export const NO_CHANGE_NOTE = (checked: string[]) =>
  `⚠️ NO CHANGE: this call reported success, but nothing it could have changed did (checked: ${checked.join(', ')}). `
  + 'If you expected a change, it did not happen — check the ids and arguments before building on it. '
  + '(Re-applying a value an item already has is the one case where this is expected.)';
