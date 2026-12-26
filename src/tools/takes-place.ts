/**
 * WHEN ONE ITEM TAKES THE PLACE OF ANOTHER.
 *
 * A painted shape, a shader graph, the pieces of a photo, a styled title and the outlines of a bent word are new items: the studio draws
 * them and hides or removes the one they were made from. The name, the keyframes, the loops and the relations stayed behind with it. A
 * heart that crossed the page stood still, and a move by its name answered success and moved the hidden original.
 *
 * Here the new item takes over the id and all of it, in one place for every tool that makes such an item. It stands where the item
 * stood: in its group, in its place in the stack, behind its mask. The original stays hidden under an id of its own, so another medium is
 * painted from it and not over the paint. A studio that does this itself hands back the same id with the name and the keys on it, and
 * nothing is moved twice.
 */
import { jsLiteral } from '../utils/js-literal.js';
import { AT_REST_JS, BEND_JS, KEEP_MIRROR_JS } from './at-rest.js';
import { BEHIND_MASK_JS, HELD_BY_ITS_MIDDLE_JS, ORIGINAL_JS } from './masked-keys.js';

/** Keys a painting or a picture cannot play: they set words, colours or outlines, and what was drawn from those stays as drawn. */
const STAYS_AS_DRAWN = ['content', 'text', 'counterValue', 'color', 'fill', 'fillColor', 'strokeColor', 'strokeWidth', 'strokePosition', 'fontSize', 'fontWeight',
  'letterSpacing', 'leading', 'dashArray', 'dashOffset', 'trimStart', 'trimEnd', 'trimOffset', 'cornerRadius', 'points', 'sides', 'radius1', 'radius2', 'segments'] as const;
/** Of these, what the outlines of a word can: they are filled and lined as the word was. */
const OUTLINES_PLAY = ['color', 'fill', 'fillColor', 'strokeColor', 'strokeWidth'] as const;
/** What an item was, and cannot give to what is drawn from it. */
const STAYS_BEHIND: Readonly<Record<string, string>> = { glass: 'its glass', goo: 'its goo', waterReflect: 'its reflection', counter: 'its counting', contentType: 'its live text' };

/**
 * Page code: `(group, rough, seed) => group`, the wobble of a hand, which the studio has no option for. Every point of every stitch gets
 * its own phase off the seed, so a long contour wobbles along its whole length instead of shearing at one end, and the same seed sews the
 * same irregularities every run.
 */
export const HAND_WOBBLE_JS = `(function(g, rough, seed) {
  if (rough > 0 && g && g.children) for (let i = 0; i < g.children.length; i++) {
    const line = g.children[i];
    if (!line || !line.segments) continue;
    for (let j = 0; j < line.segments.length; j++) {
      line.segments[j].point.x += Math.sin(seed + i * 2.13 + j * 1.71) * rough * 0.4;
      line.segments[j].point.y += Math.cos(seed + i * 3.47 + j * 2.29) * rough * 0.4;
    }
  }
  return g;
})`;

/**
 * Page code `(ref, was, styleKey, options) => the studio's answer`: gives the text or the styled title `was` a style, with its words where
 * they were. The studio sets the new words with their baseline on the middle of the old ones, a third of a line too high, and did it
 * again with every new word and every new size.
 */
export const STYLE_IN_PLACE_JS: string = `(function(ref, was, key, options) {
  const words = function(it) { const all = it && it.className === 'Group' ? Array.from(it.children || []).filter(function(c) { return c.className === 'PointText'; }) : it ? [it] : []; return all[all.length - 1]; };
  const middle = function(it) { const w = words(it), c = w && w.bounds && w.bounds.center; return c ? { x: c.x, y: c.y } : null; };
  const mid = middle(was), r = app.applyTextStyle(ref, key, options), e = r && r.ok && app.itemRegistry && app.itemRegistry.get(r.id), now = e && e.item, to = middle(now);
  if (mid && to && now.translate) {
    const dx = mid.x - to.x, dy = mid.y - to.y;
    now.translate([dx, dy]);
    // A loop starts from the place on record.
    [now.data && now.data.originalPosition, now.data && now.data._originalBoundsCenter].forEach(function(p) { if (p && typeof p.x === 'number') { p.x += dx; p.y += dy; } });
    // A later style reads where the words are from this record.
    const st = now.data && now.data.textStyle;
    if (st && st.rendered) { st.rendered.cx += dx; st.rendered.cy += dy; st.point = { x: mid.x, y: mid.y }; }
  }
  return r;
})`;

/**
 * Page code: `{ open(ref, opts), draw(ref, opts, label, paint), relook(ref, look, change) }`.
 *
 * `open` puts the item at rest, upright, opaque and in sight, so that what is made from it has no turn, fade, bend or absence of this
 * instant baked in, and answers `{ ref, item, id, close(newId, label) }`. `close` puts it back, or, when a new item took its place, moves
 * everything to that one; it answers `{ itemId, sourceId?, warning? }`. `opts.as` says what is made (paint, style, outlines, pieces,
 * picture), `opts.again` of which of these the hidden original is taken instead, `opts.takes` that nothing of the item stays, `opts.by`
 * how it is drawn again.
 *
 * `draw` does this for one item, or for each part of a group whose parts have names, movement or words of their own: painted as one, the
 * words and pictures between them were gone and a moving part stood still. `paint(ref)` answers `{ ok, id }`, `draw` answers `{ r, took }`.
 *
 * `relook` changes what an item is drawn from, its words, size, colours or outline, and draws it again as it was: a promise of the reply
 * of `change()`, during which the id stands for that original; `rest` is what is to be changed on the item itself afterwards. Null for an item that wears nothing.
 */
export const TAKE_PLACE_JS = `(() => {
  const reg = app.itemRegistry, stays = ${jsLiteral(STAYS_AS_DRAWN)}, outlinesPlay = ${jsLiteral(OUTLINES_PLAY)}, left0 = ${jsLiteral(STAYS_BEHIND)};
  const bend = ${BEND_JS}, atRest = ${AT_REST_JS}, behind = ${BEHIND_MASK_JS};
  const entry = function(ref) { return typeof ref === 'string' && reg && typeof reg.get === 'function' ? reg.get(ref) : null; };
  const find = function(ref) { if (ref && typeof ref === 'object') return ref; const e = entry(ref); return (e && e.item) || (typeof app.getItemById === 'function' ? app.getItemById(ref) : null) || null; };
  const idOf = function(it) { const d = (it && it.data) || {}; return [d.id, d.registryId].filter(function(i) { const e = entry(i); return !!e && e.item === it; })[0] || d.id || d.registryId || null; };
  const nameOf = function(it) { return it.name || (it.data || {}).name || idOf(it); };
  const turnOf = function(it) { const d = it.data || {}; return (Number(d._bakedRotation) || 0) + (Number(it.rotation) || 0) - (Number(d._flipRotationOffset) || 0); };
  const keysOf = function(d) { const k = d._maskKeyframesMirrored ? d.contentKeyframes : d.keyframes; return Array.isArray(k) ? k : []; };
  const upright = function(it, degrees) { if (typeof app.setAbsoluteRotation === 'function') app.setAbsoluteRotation(it, degrees); else it.rotate(degrees - turnOf(it)); };
  const any = function(it, test) { return test(it) || Array.from(it.children || []).some(function(c) { return c && c.visible !== false && any(c, test); }); };
  const original = ${ORIGINAL_JS};
  const rest = function(it) {
    const shown = it.visible, keys = atRest(it, ['x']), moved = [];
    const walk = function(n) { Array.from(n.children || []).forEach(function(c) { if (!c || c.clipMask) return; const back = atRest(c, ['x']); if (back.moves) moved.push({ item: c, back: back }); walk(c); }); };
    walk(it);
    it.visible = true;
    const turn = turnOf(it), see = it.opacity;
    let was = null;
    if (Math.abs(turn) > .01) {
      // A turn that was drawn into the points is taken out of them, or it could not be given back.
      if (typeof app._unbakeRotation === 'function') app._unbakeRotation(it);
      if (it.applyMatrix === false && it.matrix && typeof it.matrix.clone === 'function') was = it.matrix.clone();
      upright(it, 0);
    }
    if (typeof see === 'number') it.opacity = 1;
    const pose = function() { if (typeof see === 'number') it.opacity = see; if (was) it.matrix = was; else if (Math.abs(turn) > .01) upright(it, turn); };
    return { opacity: typeof see === 'number' ? see : 1, turn: turn, position: it.position && it.position.clone ? it.position.clone() : it.position, width: it.bounds ? it.bounds.width : 0,
      loops: keys.loops, bent: keys.bent, moved: moved, shown: shown, pose: pose, back: function() { pose(); it.visible = shown; keys(); moved.forEach(function(m) { m.back(); }); } };
  };
  // Of a group it is the shadow of the part that casts one.
  const casts = function(it) { return it.className !== 'Group' ? (it.shadowColor ? it : null) : Array.from(it.children || []).filter(function(c) { return c && !c.clipMask && c.visible !== false; }).map(casts).filter(Boolean)[0] || null; };
  const shade = function(was, now) {
    const from = was.shadowColor ? was : casts(was);
    if (!from || now.className === 'Raster') return true;
    // Every letter casts its shadow on the one before it: as one outline they cast it on the page.
    if ((now.data || {}).textOutlines && now.children && now.children.length > 1 && typeof paper !== 'undefined' && paper.CompoundPath) {
      const first = now.children[0], whole = new paper.CompoundPath({ insert: false }), look = { fillColor: first.fillColor, strokeColor: first.strokeColor, strokeWidth: first.strokeWidth, strokeJoin: first.strokeJoin };
      Array.from(now.children).forEach(function(g) { (g.children ? Array.from(g.children) : [g]).forEach(function(p) { whole.addChild(p); }); g.remove(); });
      Object.keys(look).forEach(function(k) { if (look[k] !== undefined && look[k] !== null) whole[k] = look[k]; });
      whole.fillRule = 'nonzero'; whole.data = { isTextOutlineGlyph: true };
      now.addChild(whole);
    }
    // It falls from the lowest layer, and not from every stroke on the next; one that is cut out by a clip could cast none.
    let low = now;
    while (low.className === 'Group') { if (low.clipped) { low = now; break; } const next = Array.from(low.children || []).filter(function(c) { return c && !c.clipMask && c.visible !== false; })[0]; if (!next) break; low = next; }
    // Lines alone cast the shadow of the first of them.
    if (!low.fillColor && !low.clipped && low.className !== 'PointText') return false;
    low.shadowColor = from.shadowColor; low.shadowBlur = from.shadowBlur; if (from.shadowOffset) low.shadowOffset = from.shadowOffset;
    return true;
  };
  // The line of a text lies behind its letters, and that of an outline over them, twice as wide to see.
  const lined = function(text, now) {
    if (!(now.data || {}).textOutlines || !text.strokeColor || !(text.strokeWidth > 0) || !text.fillColor || (text.data || {}).strokePosition === 'center') return;
    const letters = Array.from(now.children || []);
    if (!letters.length || typeof letters[0].clone !== 'function') return;
    letters.map(function(c) { const line = c.clone({ insert: false }); c.strokeColor = null; c.shadowColor = null; return line; }).forEach(function(line, i) { now.insertChild(i, line); });
  };
  // The studio reads an outline on the page and puts what it draws into the group: in a turned or moved one it was turned and moved twice.
  const flatten = function(it) {
    const was = [];
    for (let up = it && it.parent; up && up.className === 'Group' && up !== app.textItemGroup; up = up.parent) if (up.applyMatrix === false && up.matrix && typeof up.matrix.clone === 'function') was.push([up, up.matrix.clone()]);
    was.forEach(function(w) { w[0].matrix = new paper.Matrix(); });
    return function() { was.forEach(function(w) { w[0].matrix = w[1]; }); };
  };
  // What goes takes its parts with it: the pieces of a first cut had left the picture and still answered to their ids.
  const drop = function(it) {
    const own = [], rr = app.relationRegistry;
    (function walk(n) { Array.from(n.children || []).forEach(function(c) { if (!c) return; const i = idOf(c), e = entry(i); if (e && e.item === c) own.push([i, c]); walk(c); }); })(it);
    it.remove();
    const tied = own.filter(function(o) { return rr && typeof rr.getIncomingRelations === 'function' && (rr.getIncomingRelations(o[0]) || []).length; }).map(function(o) { return o[0]; });
    own.forEach(function(o) {
      [app.keyframeItems, app.animatedItems].forEach(function(set) { if (set) set.delete(o[1]); });
      reg.unregister(o[0]);
    });
    return tied;
  };
  const over = function(from, now, at, to) {
    const d = from.data || (from.data = {}), own = now.data || (now.data = {}), id = to.id, e = entry(id), fresh = idOf(now), n = entry(fresh), opts = to.opts;
    const name = from.name || d.name || (e && e.properties && e.properties.name), left = [], wide = now.bounds ? now.bounds.width : 0, was = from.bounds, up = to.place.parent;
    // Under the item that hides, so that what is behind a mask stays the first thing behind it; or, when that is gone, where it was.
    if (from.parent && typeof now.insertBelow === 'function') now.insertBelow(from);
    else if (up && typeof up.insertChild === 'function') up.insertChild(Math.min(to.place.index, up.children.length), now);
    if (Math.abs(at.turn) > .01) { if (typeof app._applyChangesToItem === 'function') app._applyChangesToItem(now, { rotation: at.turn }); else now.rotate(at.turn); }
    if (typeof now.opacity === 'number' && at.opacity !== 1) now.opacity = at.opacity;
    if (from.blendMode && from.blendMode !== 'normal' && now.blendMode === 'normal') now.blendMode = from.blendMode;
    if (!shade(from, now)) left.push('its shadow (lines cast none; pinepaper_modify_item { shadowColor } gives them one)');
    lined(to.source || from, now);
    const type = n && n.type, more = n && n.properties;
    if (id) {
      if (fresh !== id && reg && typeof reg.repointEntry === 'function') reg.repointEntry(id, now);
      own.id = id; own.registryId = id;
      if (name) { now.name = name; own.name = name; }
      const mine = entry(id);
      if (mine && type) mine.type = type;
      if (mine) mine.properties = Object.assign({}, more, name ? { name: name } : {});
    } else {
      // A part without an id of its own, or what is behind a mask: the group is the item.
      if (fresh && typeof reg.unregister === 'function') reg.unregister(fresh);
      delete own.id; delete own.registryId;
    }
    const motion = {};
    Object.keys(d).forEach(function(k) {
      if (/^animation[A-Z]/.test(k) && !/^animation(StartTime|Phase|Rejected)$/.test(k)) motion[k] = d[k];
      if (/^(bornAt|ttl|sustain|ambientHold|anchor|alias|aliases|timeOffset|clipInPoint|clipOutPoint|keyframeLoop|keyframeDuration|typewriterOnce|typewriterSpeed)$/.test(k) && own[k] === undefined) own[k] = d[k];
      if (/^(motionBlur|rgbSplit|onionSkin|stepTiming|screenSpace|zIndex|_zCreateOrder|softHalo|feather)$/.test(k) && own[k] === undefined) own[k] = d[k];
      if (/^(selectable|isDraggable|isDecorative)$/.test(k)) own[k] = d[k];
      if (/^(effects|aura|auras|associations)$/.test(k) && (!own[k] || !Object.keys(own[k]).length)) { own[k] = d[k]; delete d[k]; }
      if (left0[k] && d[k] && own[k] === undefined) left.push(left0[k]);
    });
    // One that is not on the page yet comes when the item would have come.
    if (at.shown === false && (own.bornAt !== undefined || own.ttl !== undefined)) now.visible = false;
    // An effect that is a relation is put on again by it, on the next frame. Made here, inside a call, a glow lay over its item.
    const tied = function(type) { return !!((own.associations || {})['effect_' + type] || []).length; };
    if (Array.isArray(own.effects)) {
      const es = app.effectSystem;
      if (es && es.removeEffectByType) own.effects.slice().forEach(function(x) { if (x && tied(x.type)) es.removeEffectByType(from, x.type); });
      own.effects = own.effects.filter(function(x) { return x && !tied(x.type); });
    }
    if (Array.isArray(own.auras)) own.auras = own.auras.filter(function(x) { return x && !tied(x.name); });
    if (own.aura && tied(own.aura.name)) delete own.aura;
    const dead = opts.as === 'outlines' ? stays.filter(function(p) { return outlinesPlay.indexOf(p) === -1; }) : stays, unplayed = [];
    const keys = keysOf(d).map(function(f) {
      const p = Object.assign({}, f && f.properties), had = Object.keys(p).length;
      Object.keys(p).forEach(function(q) { if (dead.indexOf(q) !== -1) { if (unplayed.indexOf(q) === -1) unplayed.push(q); delete p[q]; } });
      return had && !Object.keys(p).length ? null : Object.assign({}, f, { properties: p });
    }).filter(Boolean);
    if (unplayed.length) left.push('its keys for ' + unplayed.join(', ') + ' (a drawing keeps one look)');
    const shown = at.loops.filter(function(l) { return l !== 'typewriter'; });
    if (at.loops.length) {
      delete motion.animationType;
      if (shown.length > 1) app.animate(now, Object.assign(motion, { animations: shown.map(function(l) { return { type: l }; }) }));
      else if (shown.length) app.animate(now, Object.assign(motion, { animationType: shown[0] }));
      if (shown.length < at.loops.length) left.push('its typing');
    }
    // A loop that starts late has one key that sets nothing beside it.
    if (keys.length === 1 && !Object.keys(keys[0].properties).length) own.keyframes = keys;
    else if (keys.length) app.addAnimation(now, keys, { history: false, timeUnits: 'seconds', mode: 'replace' });
    if (at.bent) {
      // Letters and pictures have no points to bend.
      if (any(now, function(c) { return c.className === 'PointText' || c.className === 'Raster'; })) left.push('its bend');
      else bend.again(now, at.bent);
    }
    if (at.moved.length) left.push('the movement of its parts (' + at.moved.map(function(m) { return nameOf(m.item); }).filter(Boolean).slice(0, 4).join(', ') + ')');
    if (app.keyframeItems) app.keyframeItems.delete(from);
    if (app.animatedItems) app.animatedItems.delete(from);
    if (typeof app.rebindItemReferences === 'function') app.rebindItemReferences(from, now);
    const rr = app.relationRegistry;
    if (own.associations && rr && typeof rr.rebuildActiveRelations === 'function') rr.rebuildActiveRelations();
    // The original waits, hidden, under an id of its own and without the movement: two items with one id do not survive a saved file.
    const src = to.source || from;
    let sourceId = null;
    if (opts.takes && src === from && src.parent && src !== now) drop(src);
    if (src.parent && src !== now) {
      if (src === from) {
        ['id', 'registryId', 'name', 'keyframes', 'contentKeyframes', 'originalKeyframeState', 'bornAt', 'ttl', 'sustain', 'ambientHold', 'outlinedBy'].forEach(function(k) { delete src.data[k]; });
        src.data.animationType = 'none';
        src.name = (name || 'the shape') + ' before ' + to.label;
        if (id) sourceId = reg.register(src, d.type || 'shape', {}, d.source || 'user');
        else src.data.waitKey = 'waits_' + src.id;
      } else sourceId = entry(idOf(src)) ? idOf(src) : null;
      src.visible = false;
      own.drawnFrom = sourceId || src.data.waitKey; own.drawnAs = opts.as; own.drawnWidth = wide / (at.grown || 1);
      if (opts.by) own.drawnBy = opts.by;
      if (opts.rough) own.drawnRough = opts.rough;
      ['mediumSourceId', 'threadSourceId', 'threadSourceGroupId', 'hatchSourceId'].forEach(function(k) { if (own[k] !== undefined) own[k] = own.drawnFrom; });
      if (own.shaderGraph) own.shaderGraph.sourceId = own.drawnFrom;
      if (own.textOutlines) { own.textOutlines.sourceId = own.outlineOf = own.drawnFrom; own.textOutlines.sourceName = src.name; }
    }
    if (from !== src && from.parent) {
      const tied = drop(from);
      if (tied.length) left.push('the relations to its parts of before (' + tied.slice(0, 4).join(', ') + ')');
    }
    if (to.unit) {
      const ms = app.maskingSystem, held = ms && ms.maskedItems && ms.maskedItems.get(to.unit.id), b = now.bounds;
      if (held) held.contentItem = now;
      // A plate behind a word is larger than the word its mask was cut for.
      if (held && was && b && typeof ms.refitMaskToContent === 'function' && (b.width > was.width + 4 || b.height > was.height + 4)) ms.refitMaskToContent(to.unit);
    }
    return Object.assign({ itemId: id || idOf(to.unit) }, sourceId ? { sourceId: sourceId } : {},
      left.length ? { warning: 'It took over the name and the movement of the item, but not ' + left.join(', ') + '.' } : {});
  };
  const open = function(ref, opts) {
    opts = opts || {};
    const asked = find(ref), inside = behind(asked), unit = inside ? asked : null, seen = inside || asked;
    if (!seen || !reg) return { ref: ref, item: null, id: null, close: function(newId) { return newId ? { itemId: newId } : {}; } };
    // While it plays, the page may show still items as one picture: then nothing is in the place it seems to have.
    if (typeof app._teardownStaticCache === 'function') app._teardownStaticCache();
    const d = seen.data || {}, source = (opts.again || []).indexOf(d.drawnAs) !== -1 ? original(seen) : null, from = source || seen;
    const id = unit || !entry(idOf(seen)) ? null : idOf(seen), place = { parent: seen.parent, index: seen.index || 0 }, at = rest(from), had = source ? rest(seen) : null, back = flatten(seen);
    const grown = had && had.width && Number(d.drawnWidth) ? had.width / d.drawnWidth : 1;
    return { ref: entry(idOf(from)) ? idOf(from) : from, item: from, id: id || idOf(unit), close: function(newId, label) {
      back();
      const now = newId ? find(newId) : null, kept = !source && !!from.parent && !opts.takes && from.visible !== false;
      if (!now || now === from || now === seen) { at.back(); if (had) had.back(); return now ? { itemId: id || idOf(unit) || newId } : {}; }
      if (kept) {
        const moves = keysOf(from.data || {}).length || at.loops.length;
        at.back();
        if (unit && typeof now.insertAbove === 'function') now.insertAbove(from);
        return Object.assign({ itemId: idOf(now) }, moves ? { warning: 'The item stays as it was and goes on moving; what was drawn from it is an item of its own (' + idOf(now) + ') and stands still.' } : {});
      }
      const to = { id: id, unit: unit, place: place, source: source, label: label, opts: opts };
      at.pose();
      if (!source) return over(seen, now, at, to);
      had.pose();
      if (Math.abs(grown - 1) > .01 && typeof now.scale === 'function') now.scale(grown);
      if (had.position) now.position = had.position;
      had.grown = grown;
      return over(seen, now, had, to);
    } };
  };
  // What of a group can be drawn from, each once, and what cannot. Null when it is one drawing.
  const partsOf = function(g) {
    if (!g || g.className !== 'Group' || (g.data || {}).drawnFrom) return null;
    const can = [], other = [];
    let own = false;
    const walk = function(n) {
      const kids = Array.from(n.children || []).filter(Boolean), waits = kids.map(function(c) { return (c.data || {}).drawnFrom; }).filter(Boolean);
      kids.forEach(function(c) {
        const d = c.data || {};
        if (c.clipMask || d.isSystemItem || waits.some(function(w) { return w === d.id || w === d.waitKey; })) return;
        if (c.visible === false && d.bornAt === undefined && d.ttl === undefined) return;
        if (c.className === 'Group' && !d.drawnFrom) { walk(c); return; }
        if (d.drawnFrom || c.className === 'CompoundPath' || c.className === 'Raster' || (c.className === 'Path' && c.closed)) { can.push(c); own = own || !!entry(idOf(c)) || c.className === 'CompoundPath' || !!d.drawnFrom; }
        else other.push(c);
      });
    };
    walk(g);
    return can.length && (own || other.length) ? { can: can, other: other } : null;
  };
  const called = function(c) { return c.className === 'PointText' ? 'the text ' + JSON.stringify(String(c.content || '').slice(0, 40)) : (c.className === 'Raster' ? 'the picture' : 'the line') + (nameOf(c) ? ' ' + nameOf(c) : ''); };
  const draw = async function(ref, opts, label, paint) {
    const it = find(ref), inside = behind(it) || it, parts = partsOf(inside);
    const one = async function(what) {
      const at = open(what, opts);
      let r = null, took = {};
      try { r = await paint(at.ref); } finally { took = at.close(r && r.ok !== false && r.id, label); }
      return { r: r, took: took };
    };
    // A picture is painted where it is.
    if (inside && inside.className === 'Raster') return { r: await paint(inside === it ? ref : inside), took: { itemId: idOf(it) } };
    if (!parts) return one(ref);
    // The group itself holds still, unbent, while its parts are exchanged.
    const back = atRest(inside, ['x']), made = [], said = [], plain = parts.other.map(called);
    let why = null;
    try {
      for (const p of parts.can.slice(0, 40)) {
        const flat = p.className === 'Raster', m = flat ? { r: await paint(p), took: {} } : await one(p);
        if (m.r && m.r.ok !== false && (flat || m.r.id)) { made.push(m.r); if (m.took.warning) said.push((nameOf(p) || 'a part') + ': ' + m.took.warning); }
        else { why = m.r || why; plain.push(p.className === 'Raster' ? called(p) : nameOf(p) || 'a shape'); }
      }
    } finally { back(); }
    if (!made.length) return { r: why, took: {} };
    if (parts.can.length > 40) plain.push((parts.can.length - 40) + ' more shapes');
    if (plain.length) said.unshift('Left as they are: ' + plain.slice(0, 6).join(', ') + (plain.length > 6 ? ' and ' + (plain.length - 6) + ' more' : '') + '.');
    return { r: Object.assign({}, made[0], { id: idOf(it) }), all: made, took: Object.assign({ itemId: idOf(it), parts: made.length }, said.length ? { warning: said.join(' ') } : {}) };
  };
  // Words painted in layers and marked sameWords (draw/editable.ts): letters and type change in all, the colour on top, the edge in its own.
  const reword = function(it, look, rest) {
    const ls = Array.from(it.children).filter((c) => c.className === 'PointText'), top = ls[ls.length - 1], left = [], lines = ls.filter((c) => c !== top && c.strokeColor), edge = lines[lines.length - 1];
    if (!top) return Promise.resolve({ success: false, error: 'the words of this item are gone' });
    const by = Number(look.fontSize) > 0 ? Number(look.fontSize) / top.fontSize : 1;
    Object.keys(look).forEach(function(k) {
      const v = look[k];
      if (k === 'content' || k === 'text') ls.forEach((c) => { c.content = String(v); });
      else if (/^(fontFamily|fontWeight|letterSpacing)$/.test(k)) ls.forEach((c) => { c[k] = k === 'letterSpacing' && typeof v === 'number' ? v + 'px' : v; });
      else if (k === 'fontSize') ls.forEach((c) => { c.fontSize *= by; if (c.strokeWidth) c.strokeWidth *= by; });
      else if (/^(color|fill|fillColor)$/.test(k)) top.fillColor = v;
      else if (k === 'strokeColor' && edge) edge.strokeColor = v;
      else if (k === 'strokeWidth' && edge) edge.strokeWidth = Number(v);
      else left.push(k);
    });
    const id = it.data.id || it.data.registryId;
    if (rest && Object.keys(rest).length) app.modifyItem(id, rest);
    // By this name: a batch takes the plain call out of each step and saves once itself.
    const steps = app.historyManager; if (steps) steps.saveState();
    return Promise.resolve({ success: true, itemId: id, layers: ls.length, ...(left.length ? { warning: 'Not changed on words made of layers: ' + left.join(', ') + '.' } : {}) });
  };
  const relook = function(ref, look, change, rest) {
    const same = app.getItemById && app.getItemById(ref);
    if (same && same.data && same.data.sameWords === true && same.children) return reword(same, look, rest);
    const top = find(ref), inside = behind(top), shown = inside || top, worn = [];
    if (!shown || !reg) return null;
    const walk = function(it) { const d = it.data || {}; if ((d.drawnBy && original(it)) || (d.textStyle && !d.drawnAs)) worn.push(it); else Array.from(it.children || []).forEach(function(c) { if (c && c.visible !== false) walk(c); }); };
    walk(shown);
    if (!worn.length && !inside) return null;
    const style = shown.data && shown.data.textStyle && !original(shown) ? shown.data.textStyle : null, asked = Object.keys(look), id = idOf(top), e = entry(id);
    return (async function() {
      let r = { success: true, itemId: id };
      if (style) {
        const words = {};
        ['content', 'fontSize', 'fontFamily'].forEach(function(k) { const v = k === 'content' && look.content === undefined ? look.text : look[k]; if (v !== undefined) words[k] = v; });
        const other = asked.filter(function(k) { return ['content', 'text', 'fontSize', 'fontFamily'].indexOf(k) === -1; });
        const why = other.join(', ') + (other.length > 1 ? ' were' : ' was') + ' not changed: a styled title takes its colours and lines from its style. Give pinepaper_text_style { action: "apply_style" } again with another palette or styleKey.';
        if (!Object.keys(words).length) return { success: false, itemId: id, error: why };
        const at = open(ref, { as: 'style', takes: true });
        let made = null, took = {};
        try { made = ${STYLE_IN_PLACE_JS}(inside ? shown : at.ref, inside ? shown : at.item, style.style, Object.assign({ fontFamily: style.fontFamily }, style.palette ? { palette: style.palette } : {}, style.variant !== undefined && style.variant !== null ? { variant: style.variant } : {}, words)); }
        finally { took = at.close(made && made.ok && made.id, 'the style'); }
        if (!made || !made.ok) return { success: false, itemId: id, error: (made && made.error) || 'the title could not be set again' };
        const said = [took.warning, other.length ? why : ''].filter(Boolean).join(' ');
        r = Object.assign(r, { restyled: style.style }, said ? { warning: said } : {});
      } else {
        const own = original(shown), target = own || shown, d = target.data || (target.data = {}), was = { id: d.id, registryId: d.registryId, name: d.name }, called = target.name, kind = e && e.type, hm = app.historyManager, saves = hm ? ['saveState', 'saveStateDebounced'].filter(function(k) { return typeof hm[k] === 'function'; }) : [];
        if ((look.content !== undefined || look.text !== undefined) && (own || inside) && !any(target, function(c) { return c.className === 'PointText'; })) return { success: false, itemId: id, error: 'this item has no words to change' };
        // One step to undo, and never the moment in between.
        const door = app.modifyItem, owned = Object.prototype.hasOwnProperty.call(app, 'modifyItem'), kept = saves.map(function(k) { return [k, Object.prototype.hasOwnProperty.call(hm, k), hm[k]]; });
        saves.forEach(function(k) { hm[k] = function() {}; });
        try {
          // What is for the item itself does not go to its original.
          if (rest) app.modifyItem = function(ref, c) { const only = Object.assign({}, c); Object.keys(rest).forEach(function(k) { delete only[k]; }); return door.call(app, ref, only); };
          if (e && target !== top) { e.item = target; if (own && d.type) e.type = d.type; d.id = id; d.registryId = id; d.name = target.name = top.name || (top.data || {}).name; }
          try { r = await change(); } finally {
            if (rest) { if (owned) app.modifyItem = door; else delete app.modifyItem; }
            if (e && target !== top) { e.item = top; e.type = kind; target.name = called; Object.keys(was).forEach(function(k) { if (was[k] === undefined) delete d[k]; else d[k] = was[k]; }); }
          }
          if (!r || r.success === false) return r;
          const not = [];
          for (const w of worn) {
            const by = w.data.drawnBy;
            if (!by || !original(w) || typeof app[by[0]] !== 'function') continue;
            const at = open(w === shown ? ref : w, { as: w.data.drawnAs, again: [w.data.drawnAs], by: by, rough: w.data.drawnRough });
            let made = null;
            try { made = await app[by[0]].apply(app, [at.ref].concat(JSON.parse(JSON.stringify(by.slice(1))))); if (w.data.drawnRough) ${HAND_WOBBLE_JS}(made, w.data.drawnRough[0], w.data.drawnRough[1]); }
            finally { at.close(made && made.ok !== false && (made.className ? made.data.id : made.id), original(w).name ? original(w).name.split(' before ').pop() : 'it'); }
            if (!made || made.ok === false) not.push((made && made.error) || 'no reason given');
          }
          if (not.length) return { success: false, itemId: id, error: 'the change was made, but the item could not be drawn again from it, so it looks as before: ' + not[0] };
        } finally { kept.forEach(function(k) { if (k[1]) hm[k[0]] = k[2]; else delete hm[k[0]]; }); }
      }
      if (inside) {
        const now = behind(top), ms = app.maskingSystem;
        if (now && ms && typeof ms.refitMaskToContent === 'function') ms.refitMaskToContent(top);
        ${HELD_BY_ITS_MIDDLE_JS}(top);
      }
      const e2 = rest && find(id);
      if (e2) { const done = atRest(e2, Object.keys(rest)), mirror = ${KEEP_MIRROR_JS}(e2); app.modifyItem(id, rest); mirror(); done();
        const keyed = Object.keys(rest).filter(function(k) { return keysOf(e2.data || {}).some(function(f) { const p = (f && f.properties) || {}; return p[k] !== undefined || (k === 'position' && (p.x !== undefined || p.y !== undefined)); }); });
        if (keyed.length) r = Object.assign({}, r, { warning: [r.warning, keyed.join(', ') + ' is keyframed on this item, so its keys set it on every frame and this change does not show. Write a key instead with pinepaper_keyframe_animate { append: true }.'].filter(Boolean).join(' ') });
      }
      const steps = app.historyManager;
      if (steps) steps.saveState();
      return r;
    })();
  };
  return { open: open, draw: draw, relook: relook };
})()`;
