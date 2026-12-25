/**
 * A REVEAL AND WHAT ITS ITEM ALREADY DOES.
 *
 * A mask draws a copy of the item inside a clipped group. The copy was taken as the item stood at that instant: a title that begins at
 * opacity 0, or that comes in later, was hidden inside its own mask for good. And keys given after a reveal were written where the
 * studio keeps the curve of the mask, which it does not play as movement: the item stood still under a success.
 */
import { jsLiteral } from '../utils/js-literal.js';
import { AT_REST_JS, BEND_JS, GROUPS_FIRST_JS, HOLD_GROUP_JS } from './at-rest.js';

/** What a group plays; words, colours and sizes belong to the item inside it. The studio's own split. */
const MOVES_THE_GROUP = '|x|y|position|scale|scaleX|scaleY|rotation|skewX|skewY|opacity|transform|';

/** Page code `(item) => item | null`: what is seen through the mask of an item, null for one without. What waits hidden beside it is not it. */
export const BEHIND_MASK_JS = `(function(it) {
  if (!it || !it.clipped || !(it.data || {}).masked) return null;
  const all = (it.children || []).filter(function(c) { return c && !c.clipMask; }), waits = all.map(function(c) { return (c.data || {}).drawnFrom; }).filter(Boolean);
  return all.filter(function(c) { const d = c.data || {}; return !waits.some(function(w) { return w === d.id || w === d.waitKey; }); })[0] || null;
})`;

/**
 * Page code `(group) => group`. The place of a group is the middle of what it shows, which is a sliver at its side while a wipe
 * begins: moved, turned, scaled or pulsing, it did so about that. Here it is the middle of the whole item, whatever the mask shows.
 */
export const HELD_BY_ITS_MIDDLE_JS = `(function(group) {
  const inside = ${BEHIND_MASK_JS}(group);
  if (inside && inside.position) group.pivot = inside.position.clone ? inside.position.clone() : inside.position;
  return group;
})`;

/** Page code: `(item) => item | null`, what a drawn item was drawn from. It waits beside it; one that never had an id is known by a key. */
export const ORIGINAL_JS = `(function(it) {
  const from = it && (it.data || {}).drawnFrom, up = it && it.parent, near = function(g) { return from && g && g.children ? Array.from(g.children) : []; };
  // Of one behind a mask it may stand beside the mask.
  const beside = near(up).concat(up && up.clipped ? near(up.parent) : []);
  const src = !from ? null : beside.filter(function(c) { return c && c.data && (c.data.waitKey === from || c.data.id === from); })[0] || (app.getItemById && app.getItemById(from));
  return src && src !== it && src.parent ? src : null;
})`;

/**
 * Page code `(group) => item`: takes the mask off. The studio puts the item back where the group is, upright and at its first size; a
 * turn, a size and a bend it was given while it was masked go with it.
 */
export const MASK_OFF_JS = `(function(group) {
  const d = group.data || {}, inside = ${BEHIND_MASK_JS}(group), bend = ${BEND_JS}, bent = inside ? bend.take(inside) : null;
  const rest = (d.originalKeyframeState || {}).restMatrix, own = rest ? new paper.Matrix(rest[0], rest[1], rest[2], rest[3], rest[4], rest[5]) : group.applyMatrix === false && group.matrix ? group.matrix.clone() : null;
  const as = own && typeof own.decompose === 'function' ? own.decompose() : null;
  const waits = ${ORIGINAL_JS}(inside), drawn = (inside && inside.data) || {};
  const item = app.removeMask(${HELD_BY_ITS_MIDDLE_JS}(group));
  if (!item) return item;
  // What it was painted from, behind the mask, comes out with it.
  if (waits && item.parent) { item.parent.insertChild(item.index, waits); waits.visible = false; Object.keys(drawn).forEach(function(k) { if (/^drawn/.test(k)) item.data[k] = drawn[k]; }); }
  if (as && as.scaling && (Math.abs(as.rotation) > .01 || Math.abs(as.scaling.x - 1) > 1e-6 || Math.abs(as.scaling.y - 1) > 1e-6)) {
    const done = ${AT_REST_JS}(item, ['rotation', 'width', 'height']);
    item.scale(as.scaling.x, as.scaling.y);
    if (Math.abs(as.rotation) > .01) app.modifyItem(item, { rotation: (typeof app.authoredRotation === 'function' ? app.authoredRotation(item) : item.rotation || 0) + as.rotation });
    done();
  }
  if (bent) bend.again(item, bent);
  return item;
})`;

/**
 * Page code `(item, how, options) => group`: puts a mask on an item. `how` is the name of a reveal, or a function of the item at rest
 * that answers `{ maskType, keyframes }`. What the item plays goes on with the group: its keys through the studio's own door, its loops
 * and its bend here.
 */
export const PUT_MASK_JS = `(function(item, how, options) {
  // The studio keeps the outline of a first mask and gives it the movement of the second: nothing was left to see.
  if (item.clipped && (item.data || {}).masked) item = ${MASK_OFF_JS}(item) || item;
  const rest = ${AT_REST_JS}(item, ['mask']), loops = rest.loops, bent = rest.bent, d = item.data || {}, shown = item.visible;
  if ((d.keyframes || []).some(function(f) { return f && f.properties && f.properties.opacity !== undefined; })) item.opacity = 1;
  item.visible = true;
  let group = null;
  try { group = app.applyAnimatedMask(item, typeof how === 'function' ? how(item) : how, options); } finally { if (!group) { item.visible = shown; rest(); } }
  if (!group || group === item) return group;
  ${HELD_BY_ITS_MIDDLE_JS}(group);
  const inside = ${BEHIND_MASK_JS}(group);
  // The copy has the loop, the effects and the life span of the item in its data as well: a saved scene played them twice.
  if (inside && inside.data) { if (loops.length) inside.data.animationType = 'none'; ['effects', 'aura', 'auras', 'associations', 'bornAt', 'ttl'].forEach(function(k) { delete inside.data[k]; }); }
  if (bent && inside) (${BEND_JS}).again(inside, bent);
  if (loops.length) {
    const own = {}, open = ${AT_REST_JS}(group, ['mask']);
    Object.keys(d).forEach(function(k) { if (/^animation(Speed|Intensity|Delay|Waveform|Origin)$/.test(k)) own[k] = d[k]; });
    ['originalPosition', 'originalScaleX', 'originalScaleY', 'originalRotation', '_originalBoundsCenter', '_lastPulseScaleFactor'].forEach(function(k) { delete group.data[k]; });
    if (loops.length > 1) app.animate(group, Object.assign(own, { animations: loops.map(function(l) { return { type: l }; }) }));
    else app.animate(group, Object.assign(own, { animationType: loops[0] }));
    open();
  }
  return group;
})`;

/** Page code `(item) => void`, before keys are added: a group keeps the point it is moved by; the curve of a mask stands aside, and keys the item had before the mask are its own again. */
export const KEYS_BESIDE_MASK_JS: string = `(function(it) {
  const d = it && it.data;
  (${HOLD_GROUP_JS})(it);
  if (!d || !d._maskKeyframesMirrored) return;
  const had = Array.isArray(d.contentKeyframes) ? d.contentKeyframes : null;
  d.keyframes = had ? had.map(function(f) { const c = Object.assign({}, f); delete c.isContentKeyframe; return c; }) : [];
  delete d.contentKeyframes; delete d._maskKeyframesMirrored;
  // Its place at rest is the middle of what is inside: that of the clip is a sliver when a wipe begins.
  if (!had) { it.applyMatrix = false; delete d.originalKeyframeState; }
})`;

/** Page code `(item) => void`, after keys were added: a masked item's words, colours and sizes are played by what is inside the mask. */
export const KEYS_INSIDE_MASK_JS = `(function(it) {
  ${GROUPS_FIRST_JS}
  const d = it && it.data, inside = it && it.clipped && d && (d.maskAnimation || d.maskType) && (it.children || []).filter(function(c) { return c && !c.clipMask; })[0];
  if (!inside || !Array.isArray(d.keyframes) || d._maskKeyframesMirrored) return;
  const moves = function(p) { return ${jsLiteral(MOVES_THE_GROUP)}.indexOf('|' + p + '|') !== -1; };
  const part = function(keep) { return d.keyframes.map(function(f) { const p = {}; Object.keys((f && f.properties) || {}).forEach(function(q) { if (keep(q)) p[q] = f.properties[q]; }); return Object.assign({}, f, { properties: p }); }).filter(function(f) { return Object.keys(f.properties).length; }); };
  const own = part(function(p) { return !moves(p); });
  if (!own.length) return;
  d.keyframes = part(moves);
  app.addAnimation.call(app, inside, own, { history: false, timeUnits: 'seconds', loop: d.keyframeLoop === true, append: true });
})`;
