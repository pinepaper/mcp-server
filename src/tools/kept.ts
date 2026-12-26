/**
 * WHAT A PROJECT FILE CANNOT HOLD, KEPT AS THE CALLS THAT MADE IT.
 *
 * The studio's project document carries items, keyframes and relations. Falling bodies, a bent shape, a group in motion, a drawn
 * figure's limbs, a turning globe, a map whose countries change colour, the objects of a 3D scene and an uploaded clip or sound are
 * none of these. A saved scene opened with them standing still or gone, and neither the save nor the opening said so.
 *
 * The page remembers the calls that made them (`window.__ppKept`), a full save writes them into the file beside the document
 * (`mcpKept`), and opening the file makes them again through the same tools, so each goes through its own checks. What a studio
 * already brings back by itself is left alone. What can be kept neither way is named, at the save and at the opening.
 */
import type { CallToolResult } from '../mcp/index.js';
import { jsLiteral } from '../utils/js-literal.js';
import { BEND_JS } from './at-rest.js';
import { BEHIND_MASK_JS } from './masked-keys.js';

type Args = Record<string, unknown>;
export interface KeptCall { tool: string; args: Args; made?: string }
type Kind = 'world3d' | 'map' | 'physics' | 'media' | 'grid' | 'rig';

interface Rule {
  kind: Kind;
  keeps: (action: string, args: Args) => boolean;
  /** An action that starts the kind over: what was kept of it before is no longer on the page. */
  restarts?: (action: string) => boolean;
}

const one = (...names: string[]) => (action: string): boolean => names.includes(action);
/** Actions that only read. */
const READS = /^(list|get|describe|export|raycast|line_of_sight|ground_height|world_to_canvas|canvas_to_ground|update_lods|constraint_types)(_|$)|_status$/;

const RULES: Readonly<Record<string, Rule>> = Object.freeze({
  pinepaper_world3d: { kind: 'world3d', keeps: (a) => !READS.test(a), restarts: one('create', 'remove_world') },
  // Its markers and labels are items, which the document holds, and its colours are kept as they stand (`regions`).
  pinepaper_map: { kind: 'map', keeps: one('load', 'import_custom', 'pan', 'zoom'), restarts: one('load', 'import_custom') },
  pinepaper_map_animation: { kind: 'map', keeps: one('animate_regions', 'animate_wave', 'stop') },
  pinepaper_globe: { kind: 'map', keeps: () => true },
  pinepaper_physics: { kind: 'physics', keeps: (a) => a !== 'get_state', restarts: one('init') },
  pinepaper_media: { kind: 'media', keeps: one('upload_video', 'upload_audio', 'remove', 'set_playback_rate', 'set_clip', 'set_time_remap', 'speed_ramp') },
  pinepaper_create_grid: { kind: 'grid', keeps: (_a, args) => args.animated === true },
  // The document holds a figure's bones and poses; what steps it from frame to frame it does not.
  pinepaper_rigging: { kind: 'rig', keeps: one('auto_walk', 'auto_jump', 'set_ground_plane', 'add_secondary_motion') },
});

/** The words for each kind, as a person would say it. */
export const KEPT_WORDS: Readonly<Record<string, string>> = Object.freeze({
  world3d: 'the 3D scene', map: 'the live map', physics: 'falling and colliding bodies', media: 'uploaded clips and sounds', grid: 'the waving grid',
  deforms: 'bent shapes', motions: 'group motion', limbs: "a figure's drawn limbs", rig: "a figure's walk", camera: 'the camera move', components: 'components',
});

/** Calls kept in one page, at most, and the length of one. A pasted video or a whole custom map is over it, and is named as lost. */
const MOST_CALLS = 400;
const LONGEST_CALL = 1_500_000;

/** Whether a call is one a project file has to carry. */
export function isKept(tool: string, args: Args): boolean {
  const rule = RULES[tool];
  return !!rule && rule.keeps(typeof args.action === 'string' ? args.action : '', args);
}

/** The registry id a call answered with, for the things that take the place of a saved one. */
export function madeBy(tool: string, result: Record<string, unknown>): string | undefined {
  const media = result.media as { registryId?: unknown } | undefined;
  const id = tool === 'pinepaper_media' ? media?.registryId : tool === 'pinepaper_map' ? result.mapId : tool === 'pinepaper_create_grid' ? result.itemId : undefined;
  return typeof id === 'string' ? id : undefined;
}

/**
 * Page code, as functions: which of the things that move by a call still do. A step of the history builds the page anew, and what fell, swayed
 * or was bent stands still from then on; the call that made it was still in the list, and an opened file moved again.
 */
export const GOES_ON_JS = `({
  on: function(it) { return !!it && (typeof it.isInserted !== 'function' || it.isInserted()); },
  bend: function(st) { return !st.item || this.on(st.item); },
  motion: function(m) { return !!m && (!m.group || this.on(m.group)); },
  body: function(id) { const pw = app._initialized && app._initialized.has('physicsWorld') ? app.physicsWorld : null, b = pw && pw._bodies && pw._bodies.get(id); return !b || !b.item || this.on(b.item); },
  call: function(c) { return !c.stands || this.on(c.stands); }
})`;

/** Page code that remembers a call. */
export function rememberCallJs(tool: string, args: Args, made?: string): string {
  const rule = RULES[tool]!;
  const { allowStaleBuild: _stale, ...kept } = args; void _stale;
  const text = JSON.stringify(kept);
  const call = text.length > LONGEST_CALL ? { tool, kind: rule.kind, tooLong: true } : { tool, kind: rule.kind, args: kept, ...(made ? { made } : {}) };
  return `(function() {
  const all = Array.isArray(window.__ppKept) ? window.__ppKept : [];
  const kept = ${rule.restarts?.(String(args.action ?? '')) ? `all.filter(function(c) { return c.kind !== ${jsLiteral(rule.kind)}; })` : 'all'};
  const call = ${jsLiteral(call)};${rule.kind === 'rig' ? `
  // Where the figure set out from: a walk moves its root on and on, and a save caught it on the way.
  const R = app._initialized && app._initialized.has('riggingSystem') ? app.riggingSystem : null, sk = R && R.skeletons && call.args ? R.skeletons.get(call.args.skeletonId) : null;
  if (sk && sk.rootPosition) { const before = kept.find(function(c) { return c.home && c.args && c.args.skeletonId === call.args.skeletonId; }); call.home = before ? before.home : { x: Math.round(sk.rootPosition.x), y: Math.round(sk.rootPosition.y) }; }` : ''}
${rule.kind === 'map' && made ? `
  // Without a word a map is drawn in the style of the one before it, and the file is opened where there was none, or another.
  const style = app.mapSystem && app.mapSystem._currentStyle;
  if (style && call.args && !(call.args.options && call.args.options.style)) call.args.options = Object.assign({}, call.args.options, { style: style });` : ''}
${rule.kind === 'grid' && made ? `  // Not written into the file, only asked whether it is still on the page.
  Object.defineProperty(call, 'stands', { value: app.getItemById(call.made), enumerable: false });
` : ''}  kept.push(call);
  window.__ppKept = kept.slice(-${MOST_CALLS});
  return { ok: true };
})();`;
}

/** Page code for every place that empties the page: nothing of the scene before is kept for the next one. */
export const FORGET_KEPT_JS = `if (typeof window !== 'undefined') { window.__ppKept = []; window.__ppMotions = []; window.__ppLimbs = {}; window.__ppPageAsked = null; }`;

/**
 * Page code around a save, as two functions. `__ppRest()` puts what is moving where it belongs while it is saved and answers how to set
 * it going again: a group motion was saved where it stood at that instant, inside a group no list knows, and its members were gone
 * when the file was opened; a morph was saved as a later shape.
 */
export const REST_JS: string = `const __ppRest = function() {
  const w = typeof window !== 'undefined' ? window : {}, goes = ${GOES_ON_JS};
  if (Array.isArray(w.__ppMotions)) w.__ppMotions = w.__ppMotions.filter(function(m) { return goes.motion(m); });
  const motions = (Array.isArray(w.__ppMotions) ? w.__ppMotions : []).filter(function(m) { return m && m.group && m.group.parent; });
  motions.forEach(function(m) {
    try { if (typeof m.stop === 'function') m.stop(); } catch (_) { /* saved where it is */ }
    if (!m.wrapped || !m.group.children) return;
    const parent = m.group.parent, at = m.group.index, kids = Array.from(m.group.children);
    if (typeof parent.insertChildren === 'function') { parent.insertChildren(typeof at === 'number' ? at : parent.children.length, kids); m.group.remove(); }
  });
  // What falls and who walks is saved where it set out, not where it was at that instant.
  const had = function(name) { return !!(app._initialized && app._initialized.has(name)); }, pw = had('physicsWorld') ? app.physicsWorld : null;
  if (pw && pw._bodies && pw._bodies.size && typeof pw.resetWorld === 'function') { try { pw.resetWorld(); } catch (_) { /* saved where it is */ } }
  const walkers = [], sks = had('riggingSystem') && app.riggingSystem ? app.riggingSystem.skeletons : null;
  (Array.isArray(w.__ppKept) ? w.__ppKept : []).forEach(function(c) {
    const sk = c && c.home && c.args && sks && sks.get ? sks.get(c.args.skeletonId) : null;
    if (sk && sk.rootPosition && !walkers.some(function(k) { return k[0] === sk; })) { walkers.push([sk, sk.rootPosition.x, sk.rootPosition.y]); sk.rootPosition.x = c.home.x; sk.rootPosition.y = c.home.y; }
  });
  const edges = app.relationRegistry && typeof app.relationRegistry.exportForSave === 'function' ? app.relationRegistry.exportForSave() : [];
  const morph = Array.isArray(edges) && edges.some(function(e) { return e && e.relation === 'morphs_to'; });
  const at = Number(app.playbackTime) || 0;
  if (morph && typeof app.sceneAt === 'function') app.sceneAt(0);
  return async function() {
    walkers.forEach(function(k) { k[0].rootPosition.x = k[1]; k[0].rootPosition.y = k[2]; });
    if (morph && typeof app.sceneAt === 'function') app.sceneAt(at);
    for (const m of motions) {
      try {
        const r = await app.animateItems(m.wrapped ? m.ids : m.ids[0], m.opts);
        if (r && !r.error) { m.stop = r.stop; m.group = r.target || m.group; }
      } catch (_) { /* it stands still from here on */ }
    }
  };
};`;

/**
 * Page code: the camera move as it was asked for, `() => params | null`. A studio adds a length of 2 s to one that states none and runs
 * it to its last key all the same; written down with that length, a longer move stopped halfway when it came back.
 */
export const CAMERA_ASKED_JS = `(() => {
  const cam = app.relationRegistry && app.relationRegistry._cameraAnimation, p = cam && cam.params;
  if (!p || !Array.isArray(p.keyframes) || !p.keyframes.length) return null;
  const asked = JSON.parse(JSON.stringify(p, (k, v) => (typeof v === 'function' || (k.charAt(0) === '_' && k !== '_director') ? undefined : v)));
  if (p._durationAuto) delete asked.duration;
  return asked;
})`;

/**
 * Page code: what the document in `doc` does not hold, as `{ kept, saved, lost }`. `kept` goes into the file, `saved` names its kinds,
 * and `lost` says what can be kept neither way.
 */
export const KEPT_CAPTURE_JS: string = `const __ppKeep = function(doc) {
  const w = typeof window !== 'undefined' ? window : {};
  const had = function(name) { return !!(app._initialized && app._initialized.has(name)); };
  const clean = function(o) { try { return JSON.parse(JSON.stringify(o, function(k, v) { return typeof v === 'function' || (k.charAt(0) === '_' && k !== '_director') ? undefined : v; })); } catch (_) { return {}; } };
  const there = function(id) { return !!(app.getItemById && app.getItemById(id)); };
  const idAt = function(ref) { const it = app.getItemById && app.getItemById(ref), d = (it && it.data) || {}; return d.registryId || d.id || ref; };
  const kept = {}, lost = [], goes = ${GOES_ON_JS};
  const falls = function(c) { return c.kind === 'physics' && c.args && c.args.action === 'add_body' && c.args.itemId; };
  const list0 = Array.isArray(w.__ppKept) ? w.__ppKept : [], bodies = list0.filter(falls), idle = bodies.length > 0 && !bodies.some(function(c) { return there(c.args.itemId) && goes.body(idAt(c.args.itemId)); });
  const all = list0.filter(function(c) { return goes.call(c) && !(c.kind === 'physics' && (idle || (falls(c) && !goes.body(idAt(c.args.itemId))))); }), ms = had('mapSystem') ? app.mapSystem : null;
  // After an undo the studio has the picture of a map, and no more: it is saved as that.
  const map = ms && ms.currentMap && ms.currentMap.projection && all.some(function(c) { return c.kind === 'map' && c.made && there(c.made); }) ? ms : null;
  // The studio put the files of these uploads into the document itself.
  const inFile = (function() { try { const A = w.PinePaperAgent; return !!(doc && doc.media) && Object.keys(doc.media).length >= (A && typeof A.listMedia === 'function' ? A.listMedia().length : Infinity); } catch (_) { return false; } })();
  const calls = all.filter(function(c) {
    if (c.tooLong && c.kind === 'media' && inFile) return false;
    if (c.tooLong) { lost.push(c.kind === 'media' ? 'an uploaded clip or sound that was sent as data and not as a file' : 'a map or 3D scene made from very long data'); return false; }
    if (c.made && !there(c.made)) return false;
    // Movement of a map that is no longer on the page.
    if (c.kind === 'map' && !map) return false;
    return !(c.kind === 'physics' && c.args.itemId && !there(c.args.itemId));
  });
  if (calls.length) kept.calls = calls;
  const has = function(kind) { return calls.some(function(c) { return c.kind === kind; }); };
  // The countries as they stand, whatever coloured them. While a tour runs, the colours are the tour's.
  try {
    if (map && !(map._worldTours && map._worldTours.size)) {
      const own = new Map();
      map.regionNameMappings.forEach(function(f) { const o = f && map.getRegionOverride(f._mapId); if (o) own.set(f._mapId, clean(o)); });
      kept.regions = Array.from(own.entries());
      // A globe that was left stands where its spin or its tour had brought it.
      if (!map._globeMode && map._mapRenderParams && map._mapRenderParams.projection === 'orthographic') kept.turn = Array.from(map._globeRotation);
    }
  } catch (_) { /* no live map */ }
  try {
    const active = had('deformPresets') && app.deformPresets && app.deformPresets._active, list = [];
    if (active && active.forEach) active.forEach(function(st, at) {
      if (!goes.bend(st)) return;
      // What is bent behind a mask has no id of its own: it goes under the one of the masked item.
      const unit = typeof at === 'string' ? null : st.item && st.item.parent, id = unit ? (unit.data || {}).id : at;
      if (typeof id !== 'string' || !there(id) || (unit && !unit.data.masked)) return;
      list.push(Object.assign({ id: id, layers: [[st.presetName, clean(st.params)]].concat((st.stack || []).map(function(l) { return [l.presetName, clean(l.params)]; })) }, unit ? { behindMask: true } : {}));
    });
    // One that plays once is off the list when it is over; the studio keeps it for the next film, and so does the file.
    const over = active && app.deformPresets._attachedSpecs;
    if (over && over.forEach) over.forEach(function(sp, id) {
      if (typeof id === 'string' && !active.has(id) && sp && sp.params && sp.params.phase === 'once' && goes.on(sp.item) && there(id)) list.push({ id: id, layers: [[sp.presetName, clean(sp.params)]] });
    });
    if (list.length) kept.deforms = list;
  } catch (_) { /* named by the check below */ }
  const motions = (Array.isArray(w.__ppMotions) ? w.__ppMotions : []).filter(function(m) { return m && Array.isArray(m.ids) && m.ids.some(there); });
  if (motions.length) kept.motions = motions.map(function(m) { return { ids: m.ids.filter(there), wrapped: !!m.wrapped, opts: clean(m.opts) }; });
  try {
    const rigs = had('riggingSystem') && app.riggingSystem && app.riggingSystem.skeletons, limbs = [];
    if (rigs && rigs.forEach) rigs.forEach(function(sk, id) { 
      if (!sk || !sk.renderedLimbs) return;
      // The document writes a bone without the side it is on: the far arm and leg came back as near ones.
      const bones = {}, written = ['id', 'name', 'parentBoneId', 'length', 'angle', 'restAngle'];
      if (sk.bones && sk.bones.forEach) sk.bones.forEach(function(b, bid) {
        Object.keys(b).forEach(function(k) { if (k.charAt(0) !== '_' && written.indexOf(k) === -1 && (typeof b[k] === 'number' || typeof b[k] === 'boolean')) { bones[bid] = bones[bid] || {}; bones[bid][k] = b[k]; } });
      });
      const walk = calls.find(function(c) { return c.home && c.args && c.args.skeletonId === id; });
      limbs.push({ skeletonId: id, style: clean((w.__ppLimbs || {})[id] || {}), bones: bones, yaw: sk.yaw, yawProject: sk.yawProject, groundPlane: clean(sk.groundPlane || null), ...(walk ? { home: walk.home } : {}) });
    });
    if (limbs.length) kept.limbs = limbs;
  } catch (_) { /* no rig */ }
  const camera = ${CAMERA_ASKED_JS}();
  if (camera) kept.camera = camera;
  // Which mesh wears a shared material: a note of our own on the mesh, which a studio that builds the world by itself does not make.
  try {
    const wears = ((app._world3d && app._world3d.meshes) || []).filter(function(m) { return m && m.id && m.material && m.ownSurface; }).map(function(m) { return { mesh: m.id, material: m.material, own: clean(m.ownSurface) }; });
    if (wears.length && has('world3d')) kept.wears = wears;
  } catch (_) { /* no world */ }
  if (app._components && app._components.size) kept.components = clean(Array.from(app._components.values()));

  // What neither holds.
  try {
    const A = w.PinePaperAgent, media = A && typeof A.listMedia === 'function' ? A.listMedia() : [];
    const known = calls.filter(function(c) { return c.kind === 'media' && c.made; }).map(function(c) { return c.made; });
    if (!inFile) media.forEach(function(m) { if (m && known.indexOf(m.registryId) === -1) lost.push((m.kind === 'video' ? 'the clip ' : 'the sound ') + JSON.stringify(m.name || m.registryId || m.id) + (m.kind === 'video' ? ' (its first picture stays)' : '')); });
  } catch (_) { /* no media */ }
  try { const pw = had('physicsWorld') && app.physicsWorld; if (pw && pw._bodies && pw._bodies.size && !has('physics')) lost.push('falling and colliding bodies'); } catch (_) { /* none */ }
  try { if (ms && !has('map') && ((ms._regionAnimations && ms._regionAnimations.size) || ms._globeMode)) lost.push('the movement of the map'); } catch (_) { /* none */ }
  try { if (app._world3d && Array.isArray(app._world3d.meshes) && app._world3d.meshes.length && !has('world3d')) lost.push('the objects of the 3D scene'); } catch (_) { /* none */ }
  if (had('worldRelight') && app.worldRelight && app.worldRelight.active) lost.push('the light set with pinepaper_relight');
  try {
    const loose = (app.textItemGroup && app.textItemGroup.children ? Array.from(app.textItemGroup.children) : []).filter(function(it) {
      const d = it.data || {};
      return !d.id && !d.registryId && !d.isSystemItem && !d.isSelectionUI && !d.isRigGhost && it.visible !== false && it.bounds && it.bounds.width > 0;
    });
    if (loose.length) lost.push(loose.length + (loose.length > 1 ? ' drawings that are' : ' drawing that is') + ' no item (pinepaper_register_item makes one of each)');
  } catch (_) { /* nothing loose */ }

  // The studio names our own helper as drawing it cannot save; the calls bring it back.
  const covered = function(u) { return !!u && has('physics') && /^pp-physics-/.test(String(u.id)); };
  if (doc && Array.isArray(doc.unserialized)) doc.unserialized = doc.unserialized.filter(function(u) { return !covered(u); });
  const ac = doc && doc.snapshot && doc.snapshot.animationConfig;
  if (ac && Array.isArray(ac.unserialized)) ac.unserialized = ac.unserialized.filter(function(u) { return !covered(u); });
  const saved = [];
  calls.forEach(function(c) { if (saved.indexOf(c.kind) === -1) saved.push(c.kind); });
  ['deforms', 'motions', 'limbs', 'camera', 'components'].forEach(function(k) { if (kept[k]) saved.push(k); });
  return { kept: saved.length ? kept : null, saved: saved, lost: lost.filter(function(x, i) { return lost.indexOf(x) === i; }) };
};`;

/** Page code, after a file was opened: the kinds a studio already set going again by itself. */
const ALREADY_JS = `(async function() {
  // A studio that brings things back by itself may still be at it when the document is in.
  const L = typeof app.lastRestored === 'object' ? app.lastRestored : null;
  if (L && L.ready) await Promise.race([L.ready, new Promise(function(r) { setTimeout(r, 15000); })]).catch(function() {});
  const had = function(name) { return !!(app._initialized && app._initialized.has(name)); }, out = [];
  try { if (had('physicsWorld') && app.physicsWorld._bodies && app.physicsWorld._bodies.size) out.push('physics'); } catch (_) {}
  // The map of the scene before leaves its colours and its globe behind; without a projection there is no live map on this page.
  try { const ms = had('mapSystem') ? app.mapSystem : null; if (ms && ms.currentMap && ms.currentMap.projection && ((ms._regionAnimations && ms._regionAnimations.size) || ms._globeMode)) out.push('map'); } catch (_) {}
  try { if (app._world3d && Array.isArray(app._world3d.meshes) && app._world3d.meshes.length) out.push('world3d'); } catch (_) {}
  const files = L && L.media && Array.isArray(L.media.restored) ? L.media.restored : null;
  try { const A = window.PinePaperAgent; if (!files && A && typeof A.listMedia === 'function' && A.listMedia().length) out.push('media'); } catch (_) {}
  return { success: true, kinds: out, files: files || [] };
})();`;

/** Page code: the call is remembered under the id the thing keeps, or the next save would find nothing it made. */
const sameIdJs = (old: string, fresh: string): string => `(Array.isArray(window.__ppKept) ? window.__ppKept : []).forEach(function(c) { if (c.made === ${jsLiteral(fresh)}) c.made = ${jsLiteral(old)}; });`;

/** Page code before a map is loaded for the still one of the file: the studio takes a map it finds for its own, and takes it off the page, with its markers, when it loads another. */
const STILL_STAYS_JS = `(function() {
  if (app._initialized && app._initialized.has('mapSystem')) app.mapSystem.mapGroup = null;
  return { success: true };
})();`;

/**
 * Page code after it: the live map draws into the still one, which stays where it lay, with its markers and labels, their ids and what was
 * changed on them. Only its picture is exchanged. What a call draws when it is made again (`ppAgain`) does not stay beside it.
 */
const liveMapJs = (old: string, fresh?: string): string => `(function() {
  const reg = app.itemRegistry, ms = app.mapSystem, e = reg.get(${jsLiteral(old)}), map = e && e.item, n = ${fresh ? `reg.get(${jsLiteral(fresh)})` : 'null'}, made = n && n.item;
  if (!ms || !map || made === map) return { success: true };
  const picture = function(g) { return Array.from((g && g.children) || []).find(function(c) { return c.data && c.data.type === 'map-raster'; }); };
  const live = picture(made), still = picture(map);
  if (!live) { if (!ms.mapGroup) ms.mapGroup = map; return { success: true }; }
  if (still) {
    const at = still.matrix.clone();
    if (still.width > 0 && still.height > 0) at.scale(still.width / live.width, still.height / live.height);
    live.insertAbove(still);
    live.matrix = at;
    still.remove();
  } else map.insertChild(0, live);
  Array.from(map.children).forEach(function(c) { if (c.data && c.data.ppAgain) c.remove(); });
  made.remove();
  reg.unregister(${jsLiteral(fresh ?? '')});
  ms.mapGroup = map;
  ${fresh ? sameIdJs(old, fresh) : ''}
  return { success: true };
})();`;

/** Page code: the thing made again takes the place, the look and the id of the one the file held as a still. */
const takeOverJs = (old: string, fresh: string, place: 'matrix' | 'own'): string => `(function() {
  const reg = app.itemRegistry, was = reg.get(${jsLiteral(old)}), now = reg.get(${jsLiteral(fresh)});
  ${sameIdJs(old, fresh)}
  if (!was || !was.item || !now || !now.item || was.item === now.item) return { success: true, same: true };
  const d = was.item, f = now.item;
  if (${jsLiteral(place)} === 'matrix' && d.matrix && typeof d.matrix.clone === 'function') f.matrix = d.matrix.clone();
  f.opacity = d.opacity; if (d.blendMode) f.blendMode = d.blendMode; f.visible = d.visible; if (d.name) f.name = d.name;
  const keep = d.data || {}, own = f.data || {};
  f.data = Object.assign({}, keep, own, { name: keep.name !== undefined ? keep.name : own.name, keyframes: keep.keyframes, originalPosition: f.position && f.position.clone ? f.position.clone() : own.originalPosition });
  if (f.data.keyframes === undefined) delete f.data.keyframes;
  if (typeof f.insertAbove === 'function') f.insertAbove(d);
  [app.keyframeItems, app.animatedItems].forEach(function(set) { if (set && set.has && set.has(d)) { set.delete(d); set.add(f); } });
  d.remove();
  if (typeof reg.repointEntry === 'function') reg.repointEntry(${jsLiteral(old)}, f);
  if (f.data) f.data.registryId = ${jsLiteral(old)};
  const e = reg.get(${jsLiteral(old)});
  if (e && now.properties) e.properties = Object.assign({}, now.properties, { name: (was.properties || {}).name });
  return { success: true };
})();`;

/** Page code: what is kept as a state and not as calls. */
const stateJs = (kept: Record<string, unknown>): string => `(async function() {
  const kept = ${jsLiteral(kept)}, made = [], failed = [];
  const item = function(id) { const e = app.itemRegistry && app.itemRegistry.get(id); return (e && e.item) || (app.getItemById && app.getItemById(id)); };
  const say = function(kind, ok, why) { if (ok) { if (made.indexOf(kind) === -1) made.push(kind); } else failed.push([kind, String(why || 'the studio did not take it')]); };
  if (kept.components && kept.components.length) {
    if (!app._components || !app._components.size) { app._components = app._components || new Map(); kept.components.forEach(function(c) { if (c && c.id) app._components.set(c.id, c); }); }
    say('components', true);
  }
  (kept.wears || []).forEach(function(k) {
    const m = ((app._world3d && app._world3d.meshes) || []).find(function(x) { return x.id === k.mesh; });
    if (m && !m.material) { m.material = k.material; m.ownSurface = k.own; }
  });
  const ms = kept.regions && app._initialized && app._initialized.has('mapSystem') ? app.mapSystem : null;
  if (ms && ms.currentMap && ms.currentMap.projection) {
    if (kept.turn) ms._globeRotation = kept.turn;
    ms.unhighlightRegions('all');
    kept.regions.forEach(function(r) {
      if (r[1] && r[1].kind === 'selected') (ms._selectedRegions = ms._selectedRegions || new Set()).add(r[0]);
      ms._setRegionOverride(r[0], r[1]);
    });
  }
  (kept.deforms || []).forEach(function(d) {
    const own = item(d.id), it = d.behindMask ? ${BEHIND_MASK_JS}(own) : own, dp = app.deformPresets;
    if (!it || !dp) return say('deforms', false, 'no item ' + d.id);
    if (dp._active && dp._active.has(d.behindMask ? it.id : d.id)) return say('deforms', true);
    say('deforms', (${BEND_JS}).again(it, d.layers), d.id + ' was not bent');
  });
  for (const m of kept.motions || []) {
    const ids = m.ids.filter(function(id) { return !!item(id); });
    if (!ids.length || typeof app.animateItems !== 'function') { say('motions', false, 'its items are gone'); continue; }
    const r = await app.animateItems(m.wrapped ? ids : ids[0], m.opts);
    say('motions', !!r && !r.error, r && r.error);
    if (r && !r.error) { window.__ppMotions = window.__ppMotions || []; window.__ppMotions.push({ ids: ids, wrapped: m.wrapped, opts: m.opts, stop: r.stop, group: r.target || item(ids[0]) }); }
  }
  if ((kept.limbs || []).length) {
    if (typeof app.ensureRigging === 'function') await app.ensureRigging();
    const R = app.riggingSystem;
    kept.limbs.forEach(function(l) {
      const sk = R && R.skeletons && R.skeletons.get(l.skeletonId);
      if (!sk) return say('limbs', false, 'no skeleton ' + l.skeletonId);
      // Also where the studio drew the limbs by itself: the file may hold the figure on its way.
      if (l.home && sk.rootPosition) { sk.rootPosition.x = l.home.x; sk.rootPosition.y = l.home.y; sk._distanceTraveled = 0; }
      if (sk.renderedLimbs) return say('limbs', true);
      // The limbs the file holds are a drawing of one moment.
      (app.itemRegistry.getAll ? app.itemRegistry.getAll() : []).forEach(function(e) { const d = (e.item && e.item.data) || {}; if (d.isRigLimb && d.skeletonId === l.skeletonId) { e.item.remove(); app.itemRegistry.unregister(e.itemId || e.id); } });
      if (l.bones && sk.bones) Object.keys(l.bones).forEach(function(b) { const bone = sk.bones.get(b); if (bone) Object.keys(l.bones[b]).forEach(function(k) { if (bone[k] === undefined) bone[k] = l.bones[b][k]; }); });
      if (l.groundPlane && !sk.groundPlane) sk.groundPlane = l.groundPlane;
      if (typeof l.yaw === 'number' && !sk.yaw) sk.yaw = l.yaw;
      if (l.yawProject !== undefined && sk.yawProject === undefined) sk.yawProject = l.yawProject;
      const ok = R.renderLimbs(l.skeletonId, l.style || {});
      if (ok) { window.__ppLimbs = window.__ppLimbs || {}; window.__ppLimbs[l.skeletonId] = l.style || {}; }
      say('limbs', !!ok, 'they were not drawn');
    });
  }
  if (kept.camera) {
    const reg = app.relationRegistry;
    if (reg && reg._cameraAnimation && reg._cameraAnimation.params) say('camera', true);
    else say('camera', app.addRelation('camera', null, 'camera_animates', kept.camera) !== false);
  }
  return { success: true, made: made, failed: failed };
})();`;

const ORDER: readonly Kind[] = ['world3d', 'map', 'physics', 'media', 'grid'];
const plain = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const reply = (r: CallToolResult): { ok: boolean; result: Record<string, unknown>; why: string } => {
  const text = r.content?.find((c): c is { type: 'text'; text: string } => c.type === 'text')?.text ?? '';
  let o: { result?: Record<string, unknown>; error?: { message?: string } } = {};
  try { o = JSON.parse(text); } catch { /* words only */ }
  return { ok: !r.isError, result: plain(o.result) ? o.result : {}, why: (o.error?.message ?? text).split('\n')[0]!.slice(0, 200) };
};

/**
 * After a file was opened: makes again what its document could not hold. A call is one of the kept ones or it is not made, whatever
 * the file says, and goes through the tool's own checks. Answers the words for the reply.
 */
export async function makeKeptAgain(
  json: string,
  call: (tool: string, args: Args) => Promise<CallToolResult>,
  page: (code: string) => Promise<unknown>,
): Promise<{ madeAgain?: string[]; warnings: string[] }> {
  let kept: Record<string, unknown> | null = null;
  try { const doc = JSON.parse(json) as { mcpKept?: unknown }; kept = plain(doc.mcpKept) ? doc.mcpKept : null; } catch { /* checked before */ }
  if (!kept) return { warnings: [] };
  const made: string[] = [], failed: Array<[string, string]> = [];
  const calls = (Array.isArray(kept.calls) ? kept.calls : []).filter((c): c is KeptCall => plain(c) && typeof c.tool === 'string' && plain(c.args) && isKept(c.tool, c.args)).slice(0, MOST_CALLS);
  const state = await page(ALREADY_JS).catch(() => null);
  const already = plain(state) && Array.isArray(state.kinds) ? state.kinds as string[] : [];
  const files = plain(state) && Array.isArray(state.files) ? (state.files as unknown[]).filter((f): f is string => typeof f === 'string') : [];
  const again = async (kind: Kind): Promise<void> => {
    let mine = calls.filter((c) => RULES[c.tool]!.kind === kind);
    if (!mine.length) return;
    if (kind === 'media' && files.length) {
      // Those whose file the studio had are back with their trim and pace; only the others are uploaded again.
      const others = new Set(mine.filter((c) => c.made && !files.includes(c.made)).map((c) => c.made));
      if (!others.size) { made.push(kind); return; }
      mine = mine.filter((c) => (c.made ? others.has(c.made) : typeof c.args.id === 'string' && others.has(c.args.id)));
    }
    if (already.includes(kind)) { made.push(kind); return; }
    let ok = 0;
    const gone = new Set<string>();
    for (const c of mine) {
      // A clip that could not be uploaded again has nothing to trim.
      if (typeof c.args.id === 'string' && gone.has(c.args.id)) continue;
      const old = c.made && /^[\w-]+$/.test(c.made) ? c.made : undefined, map = kind === 'map' && !!old;
      if (map) await page(STILL_STAYS_JS).catch(() => undefined);
      // A globe is where it was turned to, and does not turn there once more.
      const r = reply(await call(c.tool, c.args.action === 'rotate_to' ? { ...c.args, duration: 0 } : c.args));
      const fresh = r.ok && old ? madeBy(c.tool, r.result) : undefined;
      if (map) await page(liveMapJs(old, fresh)).catch(() => undefined);
      if (!r.ok) { failed.push([kind, r.why]); if (c.made) gone.add(c.made); if (map) break; continue; }
      ok++;
      if (!map && old && fresh && fresh !== old) await page(takeOverJs(old, fresh, kind === 'media' ? 'matrix' : 'own')).catch(() => undefined);
    }
    if (ok) made.push(kind);
  };
  for (const kind of ORDER) await again(kind);
  const { calls: _calls, ...rest } = kept; void _calls;
  if (Object.keys(rest).length) {
    const r = await page(stateJs(rest)).catch((e: unknown) => ({ made: [], failed: [['scene', String(e)]] }));
    if (plain(r)) { made.push(...(r.made as string[] ?? [])); failed.push(...(r.failed as Array<[string, string]> ?? [])); }
  }
  // A figure walks once it stands where it set out from.
  await again('rig');
  // An undo goes back to the scene as it was opened, and not to a half of it.
  if (made.length) await page(`(function() { if (app.historyManager) app.historyManager.clearHistory(); return { success: true }; })();`).catch(() => undefined);
  return {
    ...(made.length ? { madeAgain: [...new Set(made)].map((k) => KEPT_WORDS[k] ?? k) } : {}),
    warnings: failed.slice(0, 12).map(([kind, why]) => `${KEPT_WORDS[kind] ?? kind}: not made again (${why})`),
  };
}

/** The words of a save about what the document does not hold itself. */
export function keptNote(saved: readonly string[], lost: readonly string[]): { alsoSaved?: string[]; note?: string; warning?: string } {
  return {
    ...(saved.length ? {
      alsoSaved: saved.map((k) => KEPT_WORDS[k] ?? k),
      note: 'Also saved, as the calls that made them, and made again when pinepaper_import_scene opens the file. Opened in the studio itself they stand still.',
    } : {}),
    ...(lost.length ? { warning: `NOT in the file: ${lost.join('; ')}.` } : {}),
  };
}
