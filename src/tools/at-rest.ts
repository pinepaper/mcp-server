/**
 * AN ITEM IS CHANGED, AND DRAWN FROM, WHERE IT RESTS.
 *
 * On every frame an item with keyframes is drawn from its keys and, for what they leave out, from a record of how it was when it got
 * them. A new opacity, a move across the movement of a group, any change of a skewed or a masked item were written on the item alone:
 * the next frame took them back, under a success. A new size was measured on whatever moment was shown, a tenth of the item while it
 * was growing or the sliver a wipe had opened. And a bent shape is drawn from a copy of its points: moved or scaled, it went back.
 *
 * Here the item is changed where it rests without its keys, its loops and its bend and with its mask open, and all of it is taken up
 * again. So a change made after the keys looks like the same change made before them.
 */
import { jsLiteral } from '../utils/js-literal.js';

/** Page code `(item) => names`: the loops an item runs. */
export const LOOPS_OF_JS = `(function(it) {
  const d = it.data || {}, sm = app.animationStateMachine;
  let loops = [];
  [it.id, d.id, d.registryId].forEach(function(i) { if (!loops.length && i != null && sm && typeof sm.getLoops === 'function') loops = sm.getLoops(i) || []; });
  if (!loops.length && d.animationType && d.animationType !== 'none' && d.animationType !== 'keyframe') loops = [{ type: d.animationType }];
  return loops.map(function(l) { return (l && l.type) || l; }).filter(function(t) { return t && t !== 'keyframe' && t !== 'none'; });
})`;

/**
 * Page code `(group) => group`: a group that is moved by its middle has another middle as soon as a part is changed, or moves by
 * itself, and every part jumped or slid. The point it is moved by is written down once, as it is at the start of the scene.
 */
export const HOLD_GROUP_JS: string = `(function(g) {
  if (!g || g.className !== 'Group' || g.clipped || !g.data || !(g.data.isUserGroup || g.data.registryId || g.data.id)) return g;
  const inside = function(n) { for (let p = n && n.parent; p; p = p.parent) if (p === g) return true; return false; };
  // One that is bent as a whole is drawn from points of its own every frame, and its middle goes with them.
  const dp = app._initialized && app._initialized.has('deformPresets') ? app.deformPresets : null;
  if (dp && dp._active && Array.from(dp._active.values()).some(function(st) { return st && st.item === g; })) return g;
  if (!g.pivot && g.position && g.position.clone) {
    const moves = [app.keyframeItems, app.animatedItems].some(function(set) { let any = false; if (set && set.forEach) set.forEach(function(it) { if (inside(it)) any = true; }); return any; });
    const at = Number(app.playbackTime) || 0, back = moves && typeof app.sceneAt === 'function';
    if (back) app.sceneAt(0);
    const m = g.position.clone();
    g.pivot = g.matrix && typeof g.matrix.inverseTransform === 'function' ? g.matrix.inverseTransform(m) : m;
    g.data.heldByMiddle = true;
    if (back) app.sceneAt(at);
  }
  return g;
})`;

/**
 * Page code: a group comes before the parts inside it among what is moved by keys. Before and after a film each is put back where it
 * rests, in that order and by its place on the page: a part first and its group after it, the part was moved twice, further every time.
 */
export const GROUPS_FIRST_JS = `[app.keyframeItems, app.animatedItems].forEach(function(set) {
    if (!set || typeof set.forEach !== 'function' || set.size < 2) return;
    const all = [], deep = function(n) { let d = 0; for (let p = n && n.parent; p; p = p.parent) d++; return d; };
    set.forEach(function(it) { all.push([deep(it), it]); });
    if (all.every(function(a, i) { return !i || all[i - 1][0] <= a[0]; })) return;
    set.clear();
    all.sort(function(a, b) { return a[0] - b[0]; }).forEach(function(a) { set.add(a[1]); });
  });`;

/**
 * Page code, once a page: a bent part goes along when its group moves. The studio writes the move of a group into the points of its parts,
 * and draws a bent one from points of its own, so it stayed behind. It has a step for a part that something else places on every frame
 * (a bone); a part of such a group takes that step, by as much as it was moved since the bend was last drawn.
 */
export const BENT_IN_GROUPS_JS: string = `(() => {
  const dp = app.deformPresets, own = (n, k) => Object.prototype.hasOwnProperty.call(n, k);
  if (!dp || typeof dp._trackPlacement !== 'function' || typeof dp._isPlaced !== 'function' || own(dp, '_trackPlacement')) return;
  const track = dp._trackPlacement, mark = dp._markSnapshotRotation;
  const carried = (it) => { for (let g = it && it.parent; g; g = g.parent) if (g.className === 'Group' && g.applyMatrix !== false && g.data && (g.data.registryId || g.data.id)) return true; return false; };
  const start = (st) => { const b = st.snapshot && st.snapshot.bounds, p = st.item.position; if (!b || !p || typeof b.centerX !== 'number') return false; st._place = { x: b.centerX, y: b.centerY }; st._written = { x: p.x, y: p.y }; return true; };
  // The shape was just read from the item where it stands: that is where it is placed.
  if (typeof mark === 'function') dp._markSnapshotRotation = function(st) { mark.call(this, st); if (st && st.item && !this._isPlaced(st.item) && carried(st.item)) start(st); };
  dp._trackPlacement = function(st) {
    const it = st && st.item, p = it && it.position;
    if (!p || this._isPlaced(it) || !carried(it)) return track.call(this, st);
    if (!st._place && !start(st)) return;
    const w = st._written;
    if (w) st._place = { x: st._place.x + p.x - w.x, y: st._place.y + p.y - w.y };
    st._written = { x: p.x, y: p.y };
  };
  // Put at rest to be saved, or straightened, it goes by where the group is by then.
  const rest = dp._restorePlaced;
  if (typeof rest === 'function') dp._restorePlaced = function(st) { if (st && st.item && !this._isPlaced(st.item)) this._trackPlacement(st); return rest.call(this, st); };
})();`;

/**
 * Page code `{ put(item, name, params), take(item), again(item, bent) }`. The studio measures a bend on the page and writes it on the
 * points of the item, so one with a matrix of its own (a turned or a keyed one) is bent without it. `take` takes a bend off and answers
 * what it was, or null; `again` puts that on an item.
 */
export const BEND_JS: string = `({
  put: function(it, name, params) {
    // There and back in one go: the studio's own "once" bends to the full and jumps back. At the very end it says it is done.
    if (params && params.phase === 'once' && app.deformPresets.registerPhase) app.deformPresets.registerPhase('once', function(t, f) { return t * f >= 1 ? 1 : Math.sin(Math.PI * t * f) * 0.9999; });
    ${BENT_IN_GROUPS_JS}
    for (let p = it.parent; p; p = p.parent) (${HOLD_GROUP_JS})(p);
    if (it.data && it.data.heldByMiddle) { delete it.data.heldByMiddle; if (it.applyMatrix !== false) it.pivot = null; }
    const dp = app.deformPresets, m = it.matrix, own = it.applyMatrix === false && ['Path', 'CompoundPath', 'Group'].indexOf(it.className) !== -1 && m && typeof m.clone === 'function';
    if (!own) return dp.apply(it, name, params);
    const was = m.clone(), key = (it.data || {}).id === undefined ? it.id : it.data.id;
    let r;
    it.matrix = new paper.Matrix();
    try { r = dp.apply(it, name, params); } finally { it.matrix = was; }
    // A drawing of very many points is bent as a whole, by its matrix.
    const st = dp._active && dp._active.get(key);
    if (st && st.snapshot && st.snapshot.type === 'transform') { dp.remove(it); it.matrix = was; r = dp.apply(it, name, params); }
    return r;
  },
  take: function(it) {
    const on = app._initialized && app._initialized.has('deformPresets'), dp = on ? app.deformPresets : null, id = (it.data || {}).id;
    const st = dp && dp._active && dp._active.get(id === undefined ? it.id : id);
    if (!st || st.item !== it) return null;
    const plain = function(name, p) { const o = {}; Object.keys(p || {}).forEach(function(k) { if (k.charAt(0) !== '_') o[k] = p[k]; }); return [name, o]; };
    const bent = [plain(st.presetName, st.params)].concat((st.stack || []).map(function(l) { return plain(l.presetName, l.params); }));
    dp.remove(it);
    return bent;
  },
  again: function(it, bent) {
    const ties = (it.data || {}).associations || {}, put = this.put;
    // One that is a relation puts itself on again.
    return bent.filter(function(b) { return !(ties['deform_' + b[0]] || []).length; }).every(function(b, i) { return put(it, b[0], i ? Object.assign({}, b[1], { stack: true }) : b[1]) !== false; });
  }
})`;

const SIZES = ['scale', 'scaleX', 'scaleY', 'width', 'height', 'radius'] as const;

/**
 * Page code `(item, names) => close`. Before a change of the properties `names`: puts the item at rest, with its mask open; `close()`
 * takes the record again and shows the moment that was shown. An item nothing moves is left alone (no `close.moves`). `close.loops` and
 * `close.bent` say what was taken off, for one that takes its place.
 */
export const AT_REST_JS = `(function(it, names) {
  const d = it && it.data, sizes = ${jsLiteral(SIZES)}, bend = ${BEND_JS}, asked = function(list) { return list.some(function(p) { return names.indexOf(p) !== -1; }); };
  const left = function() {}; left.loops = []; left.bent = null;
  if (!d || !names.length) return left;
  const clip = it.clipped && d.maskAnimation && it.children && it.children[0] && it.children[0].clipMask ? it.children[0] : null;
  const keys = (d._maskKeyframesMirrored ? d.contentKeyframes : d.keyframes || d.contentKeyframes) || [], was = d.originalKeyframeState, on = {};
  if (Array.isArray(keys)) keys.forEach(function(f) { Object.keys((f && f.properties) || {}).forEach(function(p) { on[p] = 1; }); });
  // One keyed by matrices rests nowhere else.
  const keyed = !!was && Object.keys(on).length > 0 && !on.transform, loops = ${LOOPS_OF_JS}(it), bent = bend.take(it);
  if (!keyed && !clip && !bent && !loops.length) return left;
  const sized = sizes.some(function(p) { return on[p]; }), matrix = function(m) { return new paper.Matrix(m[0], m[1], m[2], m[3], m[4], m[5]); };
  // The groups it is in stand at rest too: its place is recorded on the page, and was that of the moment of a group on its way.
  const above = [];
  for (let g = it.parent; keyed && g; g = g.parent) {
    const r = g.data && g.data.originalKeyframeState, p = g.position;
    if (r && r.position && p && g.applyMatrix !== false && app.keyframeItems && app.keyframeItems.has(g)) { above.push([g, p.clone ? p.clone() : p]); g.position = r.position; }
  }
  // A frame may be drawn while a font loads: this one holds still until it is changed.
  const held = [app.keyframeItems, app.animatedItems].filter(function(set) { return set && set.has(it); }), moving = held.indexOf(app.keyframeItems) !== -1;
  held.forEach(function(set) { set.delete(it); });
  if (loops.length && !(typeof app._restoreLoopRest === 'function' && app._restoreLoopRest(it, { hasFade: loops.indexOf('fade') !== -1, keepPhase: true }))) {
    if (!it.applyMatrix && Number(d.originalScaleX) && Number(d.originalScaleY) && it.scaling && it.className !== 'PointText') it.scaling = [d.originalScaleX, d.originalScaleY];
    if (it.className === 'PointText' && Number(d.originalFontSize)) it.fontSize = d.originalFontSize;
    if (typeof d.originalRotation === 'number') it.rotation = d.originalRotation;
    if (d.originalPosition) it.position = d.originalPosition;
  }
  if (keyed) {
    const skew = d._skewPose && d._skewPose.m, rest = it.clipped && was.contentCenter && was.restMatrix;
    if (skew || rest) { it.applyMatrix = false; it.matrix = matrix(rest || skew); delete d._skewApplied; }
    else {
      if (sized && was.scaling && !it.applyMatrix) it.scaling = was.scaling;
      if (on.rotation && typeof was.rotation === 'number') it.rotation = was.rotation;
      const at = was.position && it.position, x = on.x || on.position, y = on.y || on.position || (sized && /^(top|bottom)$/.test(it.anchor || d.anchor || ''));
      if (at && (x || y)) { const p = at.clone ? at.clone() : Object.assign({}, at); if (x) p.x = was.position.x; if (y) p.y = was.position.y; it.position = p; }
    }
    if (on.opacity && typeof was.opacity === 'number') it.opacity = was.opacity;
  }
  if (clip) { it.applyMatrix = false; it.clipped = false; clip.visible = false; }
  let open = true;
  const close = function() {
    if (!open) return;
    open = false;
    if (clip) { clip.visible = true; it.clipped = true; }
    if (keyed) {
      // The scale keys of an outline are measured on its points, so its new size goes into them.
      const drawn = it.className === 'Path' || it.className === 'CompoundPath', s = it.scaling || { x: 1, y: 1 }, turn = it.rotation || 0;
      if (drawn && sized && asked(sizes) && !it.applyMatrix && (Math.abs(s.x - 1) > 1e-6 || Math.abs(s.y - 1) > 1e-6)) {
        if (turn) it.rotation = 0;
        it.applyMatrix = true; it.applyMatrix = false;
        if (turn) it.rotation = turn;
        delete d.authoredScale;
      }
      delete d.originalKeyframeState; delete d._skewPose; delete d._settledKfState; delete d._kfSettle;
      if (typeof app._prepareKeyframeTransformState === 'function') app._prepareKeyframeTransformState(it, keys);
      const copy = function(v) { return v && typeof v.clone === 'function' ? v.clone() : v; };
      const now = d.originalKeyframeState || { position: copy(it.position), scaling: copy(it.scaling), rotation: it.rotation || 0, opacity: it.opacity, bounds: copy(it.bounds) };
      // What a key paints is not what the item was painted, and whether it was made of its points is still known from before.
      const paint = Object.assign({}, now.paint);
      Object.keys(was.paint || {}).forEach(function(p) { if (on[p] || (p === 'fillColor' && on.color)) paint[p] = was.paint[p]; });
      d.originalKeyframeState = Object.assign({}, was, now, { applyMatrix: was.applyMatrix, paint: paint }, asked(['visible']) ? {} : { visible: was.visible });
    }
    above.reverse().forEach(function(a) { a[0].position = a[1]; });
    if (bent) bend.again(it, bent);
    held.forEach(function(set) { set.add(it); });
    if (moving && typeof app._applyItemKeyframesAt === 'function') app._applyItemKeyframesAt(it, typeof app.keyframeClockTime === 'function' ? app.keyframeClockTime() : app.playbackTime || 0);
  };
  close.moves = true; close.loops = loops; close.bent = bent;
  return close;
})`;

/**
 * Page code `(item) => close`, for an item at rest whose size is about to change. An item flipped from left to right is held as turned by
 * half and mirrored from top to bottom; a studio that writes a new scale without the mirror leaves the half turn, and it stood on its head.
 */
export const KEEP_MIRROR_JS = `(function(it) {
  const flipped = function() { const s = it && it.scaling; return !!s && s.x * s.y < 0; }, was = flipped();
  return function() {
    if (!was || flipped()) return;
    const d = it.data || {};
    it.scaling = [it.scaling.x, -it.scaling.y];
    if (d.originalScaleY > 0) d.originalScaleY = -d.originalScaleY;
  };
})`;
