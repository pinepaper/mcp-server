/**
 * A REVEAL AND KEYFRAMES ON ONE ITEM.
 *
 * A mask draws a copy of the item inside a clipped group. The copy was taken as the item stood at that instant: a title that begins at
 * opacity 0 was hidden inside its own mask for good. And keys given after a reveal were written where the studio keeps the curve of
 * the mask, which it does not play as movement: the item stood still under a success.
 */
import { jsLiteral } from '../utils/js-literal.js';

/** What a group plays; words, colours and sizes belong to the item inside it. The studio's own split. */
const MOVES_THE_GROUP = '|x|y|position|scale|scaleX|scaleY|rotation|skewX|skewY|opacity|transform|';

/** Page code `(item) => void`, before a mask: puts what its keys change back to what it was without them, and full opacity. */
export const REST_BEFORE_MASK_JS = `(function(it) {
  const d = (it && it.data) || {}, k = d.originalKeyframeState, keys = d._maskKeyframesMirrored ? [] : d.keyframes || [], on = {};
  keys.forEach(function(f) { Object.keys((f && f.properties) || {}).forEach(function(p) { on[p] = 1; }); });
  if (on.opacity) it.opacity = 1;
  if (!k) return;
  if ((on.scale || on.scaleX || on.scaleY) && k.scaling && !it.applyMatrix) it.scaling = k.scaling;
  if (on.rotation && typeof k.rotation === 'number') { if (typeof app.setAbsoluteRotation === 'function') app.setAbsoluteRotation(it, k.rotation); else it.rotation = k.rotation; }
  if ((on.x || on.y || on.position) && k.position) it.position = k.position;
})`;

/** Page code `(item) => void`, before keys are added: the curve of a mask stands aside, and keys the item had before the mask are its own again. */
export const KEYS_BESIDE_MASK_JS = `(function(it) {
  const d = it && it.data;
  if (!d || !d._maskKeyframesMirrored) return;
  const had = Array.isArray(d.contentKeyframes) ? d.contentKeyframes : null;
  d.keyframes = had ? had.map(function(f) { const c = Object.assign({}, f); delete c.isContentKeyframe; return c; }) : [];
  delete d.contentKeyframes; delete d._maskKeyframesMirrored;
  // Its place at rest is the middle of what is inside: that of the clip is a sliver when a wipe begins.
  if (!had) { it.applyMatrix = false; delete d.originalKeyframeState; }
})`;

/** Page code `(item) => void`, after keys were added: a masked item's words, colours and sizes are played by what is inside the mask. */
export const KEYS_INSIDE_MASK_JS = `(function(it) {
  const d = it && it.data, inside = it && it.clipped && d && (d.maskAnimation || d.maskType) && (it.children || []).filter(function(c) { return c && !c.clipMask; })[0];
  if (!inside || !Array.isArray(d.keyframes) || d._maskKeyframesMirrored) return;
  const moves = function(p) { return ${jsLiteral(MOVES_THE_GROUP)}.indexOf('|' + p + '|') !== -1; };
  const part = function(keep) { return d.keyframes.map(function(f) { const p = {}; Object.keys((f && f.properties) || {}).forEach(function(q) { if (keep(q)) p[q] = f.properties[q]; }); return Object.assign({}, f, { properties: p }); }).filter(function(f) { return Object.keys(f.properties).length; }); };
  const own = part(function(p) { return !moves(p); });
  if (!own.length) return;
  d.keyframes = part(moves);
  app.addAnimation.call(app, inside, own, { history: false, timeUnits: 'seconds', loop: d.keyframeLoop === true, append: true });
})`;
