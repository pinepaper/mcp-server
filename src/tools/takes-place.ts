/**
 * WHEN ONE ITEM TAKES THE PLACE OF ANOTHER.
 *
 * A painted shape, a shader graph, the pieces of a photo and a styled title are new items: the studio draws them and hides or removes
 * the one they were made from. The name, the keyframes, the loops and the relations stayed behind with it. A heart that crossed the
 * page stood still, and a move by its name answered success and moved the hidden original.
 *
 * Here the new item takes over the id and all of it, in one place for every tool that makes such an item. The original stays hidden
 * under an id of its own, so another medium is painted from it and not over the paint. A studio that does this itself hands back the
 * same id with the name and the keys on it, and nothing is moved twice.
 */
import { jsLiteral } from '../utils/js-literal.js';

/** Keys a painting or a picture cannot play: they set words, colours or outlines, and what was drawn from those stays as drawn. */
const STAYS_AS_DRAWN = ['content', 'text', 'counterValue', 'color', 'fill', 'fillColor', 'strokeColor', 'strokeWidth', 'strokePosition', 'fontSize', 'fontWeight',
  'letterSpacing', 'leading', 'dashArray', 'dashOffset', 'trimStart', 'trimEnd', 'trimOffset', 'cornerRadius', 'points', 'sides', 'radius1', 'radius2', 'segments'] as const;

/**
 * Page code: `{ open(ref, opts) }`. `open` puts the item at rest, upright and opaque, so that what is made from it has no turn, fade or
 * loop of this instant baked in, and answers `{ ref, id, close(newId, label) }`. `close` puts it back, or, when a new item took its
 * place, moves everything to that one; it answers `{ itemId, sourceId?, warning? }`.
 * With `again`, an item that was painted before is painted anew from its original.
 */
export const TAKE_PLACE_JS = `(function() {
  const reg = app.itemRegistry, dead = ${jsLiteral(STAYS_AS_DRAWN)};
  const entry = function(ref) { return typeof ref === 'string' && reg && typeof reg.get === 'function' ? reg.get(ref) : null; };
  const find = function(ref) { const e = entry(ref); return (e && e.item) || (typeof app.getItemById === 'function' ? app.getItemById(ref) : null) || null; };
  const idOf = function(it) { const d = (it && it.data) || {}; return [d.id, d.registryId].filter(function(i) { const e = entry(i); return !!e && e.item === it; })[0] || d.id || d.registryId || null; };
  const turnOf = function(it) { const d = it.data || {}; return (Number(d._bakedRotation) || 0) + (Number(it.rotation) || 0) - (Number(d._flipRotationOffset) || 0); };
  const keysOf = function(d) { const k = d._maskKeyframesMirrored ? d.contentKeyframes : d.keyframes; return Array.isArray(k) ? k : []; };
  const loopsOf = function(it) {
    const d = it.data || {}, sm = app.animationStateMachine;
    let loops = [];
    [it.id, d.id, d.registryId].forEach(function(i) { if (!loops.length && i != null && sm && typeof sm.getLoops === 'function') loops = sm.getLoops(i) || []; });
    if (!loops.length && d.animationType && d.animationType !== 'none' && d.animationType !== 'keyframe') loops = [{ type: d.animationType }];
    return loops.map(function(l) { return (l && l.type) || l; }).filter(function(t) { return t && t !== 'keyframe' && t !== 'none'; });
  };
  const upright = function(it, degrees) { if (typeof app.setAbsoluteRotation === 'function') app.setAbsoluteRotation(it, degrees); else it.rotate(degrees - turnOf(it)); };
  const rest = function(it) {
    const d = it.data || {}, k = d.originalKeyframeState || {}, keyed = {}, loops = loopsOf(it);
    keysOf(d).forEach(function(f) { Object.keys((f && f.properties) || {}).forEach(function(p) { keyed[p] = 1; }); });
    const was = { matrix: it.matrix && it.matrix.clone ? it.matrix.clone() : null, own: !it.applyMatrix, position: it.position && it.position.clone ? it.position.clone() : it.position,
      opacity: it.opacity, size: it.fontSize, turn: turnOf(it), moving: !!(app.keyframeItems && app.keyframeItems.has(it)), looping: !!(app.animatedItems && app.animatedItems.has(it)) };
    // A frame may be drawn while the new item is being made: this one holds still until then.
    if (was.moving) app.keyframeItems.delete(it);
    if (was.looping) app.animatedItems.delete(it);
    if (loops.length) {
      if (was.own && Number(d.originalScaleX) && Number(d.originalScaleY) && it.scaling && it.className !== 'PointText') it.scaling = [d.originalScaleX, d.originalScaleY];
      if (it.className === 'PointText' && Number(d.originalFontSize)) it.fontSize = d.originalFontSize;
      if (typeof d.originalRotation === 'number') { it.rotation = d.originalRotation; was.turn = turnOf(it); }
      if (d.originalPosition && !keyed.x && !keyed.y && !keyed.position) it.position = d.originalPosition;
    }
    if ((keyed.scale || keyed.scaleX || keyed.scaleY || keyed.width || keyed.height || keyed.radius) && was.own && k.scaling && it.scaling) it.scaling = k.scaling;
    if (keyed.rotation && typeof k.rotation === 'number') was.turn = k.rotation;
    if (Math.abs(turnOf(it)) > .01) upright(it, 0);
    const turned = !it.matrix || !was.matrix || typeof it.matrix.equals !== 'function' || !it.matrix.equals(was.matrix) || Math.abs(was.turn) > .01;
    const see = keyed.opacity && typeof k.opacity === 'number' ? k.opacity : typeof it.opacity === 'number' ? it.opacity : 1;
    if (typeof it.opacity === 'number') it.opacity = 1;
    const at = it.position && it.position.clone ? it.position.clone() : it.position;
    return { opacity: see, turn: was.turn, position: at, width: it.bounds ? it.bounds.width : 0, loops: loops, back: function() {
      if (typeof was.opacity === 'number') it.opacity = was.opacity;
      if (was.size !== undefined && it.fontSize !== was.size) it.fontSize = was.size;
      // What was not turned or scaled for this is left as the tool made it.
      if (!turned) { /* where it was */ }
      else if (was.own && was.matrix) it.matrix = was.matrix;
      else { if (Math.abs(was.turn) > .01) upright(it, was.turn); if (was.position) it.position = was.position; }
      if (was.moving) app.keyframeItems.add(it);
      if (was.looping) app.animatedItems.add(it);
    } };
  };
  const over = function(from, id, now, at, source, label, again) {
    const d = from.data || (from.data = {}), own = now.data || (now.data = {}), e = entry(id), fresh = idOf(now), n = entry(fresh);
    const name = from.name || d.name || (e && e.properties && e.properties.name), left = [], wide = now.bounds ? now.bounds.width : 0;
    if (Math.abs(at.turn) > .01) { if (typeof app._applyChangesToItem === 'function') app._applyChangesToItem(now, { rotation: at.turn }); else now.rotate(at.turn); }
    if (typeof now.opacity === 'number' && at.opacity !== 1) now.opacity = at.opacity;
    const type = n && n.type, more = n && n.properties;
    if (fresh !== id && reg && typeof reg.repointEntry === 'function') reg.repointEntry(id, now);
    own.id = id; own.registryId = id;
    if (name) { now.name = name; own.name = name; }
    const mine = entry(id);
    if (mine && type) mine.type = type;
    if (mine) mine.properties = Object.assign({}, more, name ? { name: name } : {});
    const motion = {};
    Object.keys(d).forEach(function(k) {
      if (/^animation[A-Z]/.test(k) && !/^animation(StartTime|Phase|Rejected)$/.test(k)) motion[k] = d[k];
      if (/^(bornAt|ttl|sustain|ambientHold|anchor|alias|aliases|timeOffset|clipInPoint|clipOutPoint|keyframeLoop|keyframeDuration|typewriterOnce|typewriterSpeed)$/.test(k) && own[k] === undefined) own[k] = d[k];
      if (/^(effects|aura|auras|associations)$/.test(k) && (!own[k] || !Object.keys(own[k]).length)) { own[k] = d[k]; delete d[k]; }
    });
    // An effect that is a relation is put on again by it, on the next frame. Made here, inside a call, a glow lay over its item.
    const tied = function(type) { return !!((own.associations || {})['effect_' + type] || []).length; };
    if (Array.isArray(own.effects)) {
      const es = app.effectSystem;
      if (es && es.removeEffectByType) own.effects.slice().forEach(function(x) { if (x && tied(x.type)) es.removeEffectByType(from, x.type); });
      own.effects = own.effects.filter(function(x) { return x && !tied(x.type); });
    }
    if (Array.isArray(own.auras)) own.auras = own.auras.filter(function(x) { return x && !tied(x.name); });
    if (own.aura && tied(own.aura.name)) delete own.aura;
    const keys = keysOf(d).map(function(f) {
      const p = Object.assign({}, f && f.properties), had = Object.keys(p).length;
      Object.keys(p).forEach(function(q) { if (dead.indexOf(q) !== -1) { if (left.indexOf(q) === -1) left.push(q); delete p[q]; } });
      return had && !Object.keys(p).length ? null : Object.assign({}, f, { properties: p });
    }).filter(Boolean);
    const shown = at.loops.filter(function(l) { return l !== 'typewriter'; });
    if (at.loops.length) {
      delete motion.animationType;
      if (shown.length > 1) app.animate(now, Object.assign(motion, { animations: shown.map(function(l) { return { type: l }; }) }));
      else if (shown.length) app.animate(now, Object.assign(motion, { animationType: shown[0] }));
      if (shown.length < at.loops.length) left.push('the typing');
    }
    // A loop that starts late has one key that sets nothing beside it.
    if (keys.length === 1 && !Object.keys(keys[0].properties).length) own.keyframes = keys;
    else if (keys.length) app.addAnimation(now, keys, { history: false, timeUnits: 'seconds', mode: 'replace' });
    if (d.maskAnimation || d.maskType) left.push('its mask');
    if (app.keyframeItems) app.keyframeItems.delete(from);
    if (app.animatedItems) app.animatedItems.delete(from);
    if (typeof app.rebindItemReferences === 'function') app.rebindItemReferences(from, now);
    const rr = app.relationRegistry;
    if (own.associations && rr && typeof rr.rebuildActiveRelations === 'function') rr.rebuildActiveRelations();
    // The original waits, hidden, under an id of its own and without the movement: two items with one id do not survive a saved file.
    const src = source || from;
    let sourceId = null;
    if (src.parent && src !== now) {
      if (src === from) {
        ['id', 'registryId', 'name', 'keyframes', 'contentKeyframes', 'originalKeyframeState', 'bornAt', 'ttl', 'sustain', 'ambientHold'].forEach(function(k) { delete src.data[k]; });
        src.data.animationType = 'none';
        src.name = (name || 'the shape') + ' before ' + label;
        sourceId = reg.register(src, d.type || 'shape', {}, d.source || 'user');
      } else sourceId = idOf(src);
      src.visible = false;
      if (again) { own.drawnFrom = sourceId; own.drawnWidth = wide / (at.grown || 1); }
      ['mediumSourceId', 'threadSourceId', 'threadSourceGroupId', 'hatchSourceId'].forEach(function(k) { if (own[k] !== undefined) own[k] = sourceId; });
      if (own.shaderGraph) own.shaderGraph.sourceId = sourceId;
    }
    if (from !== src && from.parent) from.remove();
    return Object.assign({ itemId: id }, sourceId ? { sourceId: sourceId } : {},
      left.length ? { warning: 'It took over the name and the movement of the item, except ' + left.join(', ') + ': what is drawn now keeps the look it was drawn with. Set those first and draw it again.' } : {});
  };
  return { open: function(ref, opts) {
    const seen = find(ref);
    if (!seen || !reg || (opts && opts.again && seen.className === 'Raster')) return { ref: ref, close: function(newId) { return newId ? { itemId: newId } : {}; } };
    const source = opts && opts.again && seen.data && seen.data.drawnFrom ? find(seen.data.drawnFrom) : null;
    const before = source && source !== seen && source.parent ? seen : null, from = before ? source : seen;
    const id = idOf(seen), at = rest(from), had = before ? rest(before) : null, shown = from.visible;
    const grown = had && had.width && Number(before.data.drawnWidth) ? had.width / before.data.drawnWidth : 1;
    return { ref: idOf(from) || ref, id: id, close: function(newId, label) {
      const e = entry(newId), now = e && e.item, gone = !from.parent, hidden = from.visible === false;
      at.back();
      if (had) had.back();
      if (!now || now === from || now === seen) return newId ? { itemId: newId } : {};
      if (!before && !gone && (!hidden || !shown)) {
        const moves = keysOf(from.data || {}).length || at.loops.length;
        return Object.assign({ itemId: newId }, moves ? { warning: 'The item stays as it was and goes on moving; what was drawn from it is an item of its own (' + newId + ') and stands still.' } : {});
      }
      if (!before) return over(seen, id, now, at, null, label, opts && opts.again);
      if (Math.abs(grown - 1) > .01 && typeof now.scale === 'function') now.scale(grown);
      if (had.position) now.position = had.position;
      had.grown = grown;
      return over(seen, id, now, had, source, label, true);
    } };
  } };
})()`;
