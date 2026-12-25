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
  pinepaper_map: { kind: 'map', keeps: one('load', 'import_custom', 'pan', 'zoom'), restarts: one('load', 'import_custom') },
  pinepaper_map_regions: { kind: 'map', keeps: one('highlight', 'unhighlight', 'apply_colors', 'add_marker', 'add_labels') },
  pinepaper_map_data: { kind: 'map', keeps: one('import_csv') },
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
  kept.push(call);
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
export const REST_JS = `const __ppRest = function() {
  const w = typeof window !== 'undefined' ? window : {};
  const motions = (Array.isArray(w.__ppMotions) ? w.__ppMotions : []).filter(function(m) { return m && m.group && m.group.parent; });
  motions.forEach(function(m) {
    try { if (typeof m.stop === 'function') m.stop(); } catch (_) { /* saved where it is */ }
    if (!m.wrapped || !m.group.children) return;
    const parent = m.group.parent, at = m.group.index, kids = Array.from(m.group.children);
    if (typeof parent.insertChildren === 'function') { parent.insertChildren(typeof at === 'number' ? at : parent.children.length, kids); m.group.remove(); }
  });
  const edges = app.relationRegistry && typeof app.relationRegistry.exportForSave === 'function' ? app.relationRegistry.exportForSave() : [];
  const morph = Array.isArray(edges) && edges.some(function(e) { return e && e.relation === 'morphs_to'; });
  const at = Number(app.playbackTime) || 0;
  if (morph && typeof app.sceneAt === 'function') app.sceneAt(0);
  return async function() {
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
 * Page code: what the document in `doc` does not hold, as `{ kept, saved, lost }`. `kept` goes into the file, `saved` names its kinds,
 * and `lost` says what can be kept neither way.
 */
export const KEPT_CAPTURE_JS = `const __ppKeep = function(doc) {
  const w = typeof window !== 'undefined' ? window : {};
  const had = function(name) { return !!(app._initialized && app._initialized.has(name)); };
  const clean = function(o) { try { return JSON.parse(JSON.stringify(o, function(k, v) { return typeof v === 'function' || (k.charAt(0) === '_' && k !== '_director') ? undefined : v; })); } catch (_) { return {}; } };
  const there = function(id) { return !!(app.getItemById && app.getItemById(id)); };
  const kept = {}, lost = [];
  const calls = (Array.isArray(w.__ppKept) ? w.__ppKept : []).filter(function(c) {
    if (c.tooLong) { lost.push(c.kind === 'media' ? 'an uploaded clip or sound that was sent as data and not as a file' : 'a map or 3D scene made from very long data'); return false; }
    if (c.made && !there(c.made)) return false;
    return !(c.kind === 'physics' && c.args.itemId && !there(c.args.itemId));
  });
  if (calls.length) kept.calls = calls;
  const has = function(kind) { return calls.some(function(c) { return c.kind === kind; }); };
  try {
    const active = had('deformPresets') && app.deformPresets && app.deformPresets._active, list = [];
    if (active && active.forEach) active.forEach(function(st, at) {
      // What is bent behind a mask has no id of its own: it goes under the one of the masked item.
      const unit = typeof at === 'string' ? null : st.item && st.item.parent, id = unit ? (unit.data || {}).id : at;
      if (typeof id !== 'string' || !there(id) || (unit && !unit.data.masked)) return;
      list.push(Object.assign({ id: id, layers: [[st.presetName, clean(st.params)]].concat((st.stack || []).map(function(l) { return [l.presetName, clean(l.params)]; })) }, unit ? { behindMask: true } : {}));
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
  const cam = app.relationRegistry && app.relationRegistry._cameraAnimation;
  if (cam && cam.params && Array.isArray(cam.params.keyframes) && cam.params.keyframes.length) kept.camera = clean(cam.params);
  if (app._components && app._components.size) kept.components = clean(Array.from(app._components.values()));

  // What neither holds.
  try {
    const A = w.PinePaperAgent, media = A && typeof A.listMedia === 'function' ? A.listMedia() : [];
    const known = calls.filter(function(c) { return c.kind === 'media' && c.made; }).map(function(c) { return c.made; });
    media.forEach(function(m) { if (m && known.indexOf(m.registryId) === -1) lost.push((m.kind === 'video' ? 'the clip ' : 'the sound ') + JSON.stringify(m.name || m.registryId || m.id) + (m.kind === 'video' ? ' (its first picture stays)' : '')); });
  } catch (_) { /* no media */ }
  try { const pw = had('physicsWorld') && app.physicsWorld; if (pw && pw._bodies && pw._bodies.size && !has('physics')) lost.push('falling and colliding bodies'); } catch (_) { /* none */ }
  try { const ms = had('mapSystem') && app.mapSystem; if (ms && !has('map') && ((ms._regionAnimations && ms._regionAnimations.size) || ms._globeMode)) lost.push('the movement of the map'); } catch (_) { /* none */ }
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
const ALREADY_JS = `(function() {
  const had = function(name) { return !!(app._initialized && app._initialized.has(name)); }, out = [];
  try { if (had('physicsWorld') && app.physicsWorld._bodies && app.physicsWorld._bodies.size) out.push('physics'); } catch (_) {}
  try { if (had('mapSystem') && ((app.mapSystem._regionAnimations && app.mapSystem._regionAnimations.size) || app.mapSystem._globeMode)) out.push('map'); } catch (_) {}
  try { if (app._world3d && Array.isArray(app._world3d.meshes) && app._world3d.meshes.length) out.push('world3d'); } catch (_) {}
  try { const A = window.PinePaperAgent; if (A && typeof A.listMedia === 'function' && A.listMedia().length) out.push('media'); } catch (_) {}
  return { success: true, kinds: out };
})();`;

/** Page code: the thing made again takes the place, the look and the id of the one the file held as a still. */
const takeOverJs = (old: string, fresh: string, place: 'fit' | 'matrix' | 'own'): string => `(function() {
  const reg = app.itemRegistry, was = reg.get(${jsLiteral(old)}), now = reg.get(${jsLiteral(fresh)});
  if (!was || !was.item || !now || !now.item || was.item === now.item) return { success: true, same: true };
  const d = was.item, f = now.item;
  const place = ${jsLiteral(place)};
  if (place === 'fit') {
    const a = d.bounds, b = f.bounds;
    if (a && b && b.width > 0 && a.width > 0) {
      const k = a.width / b.width;
      if (Math.abs(k - 1) > .01 && typeof f.scale === 'function') f.scale(k);
      f.position = d.position;
    }
  } else if (place === 'matrix' && d.matrix && typeof d.matrix.clone === 'function') f.matrix = d.matrix.clone();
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
      if (sk.renderedLimbs) return say('limbs', true);
      // The limbs the file holds are a drawing of one moment.
      (app.itemRegistry.getAll ? app.itemRegistry.getAll() : []).forEach(function(e) { const d = (e.item && e.item.data) || {}; if (d.isRigLimb && d.skeletonId === l.skeletonId) { e.item.remove(); app.itemRegistry.unregister(e.itemId || e.id); } });
      if (l.bones && sk.bones) Object.keys(l.bones).forEach(function(b) { const bone = sk.bones.get(b); if (bone) Object.keys(l.bones[b]).forEach(function(k) { if (bone[k] === undefined) bone[k] = l.bones[b][k]; }); });
      if (l.groundPlane && !sk.groundPlane) sk.groundPlane = l.groundPlane;
      if (typeof l.yaw === 'number' && !sk.yaw) sk.yaw = l.yaw;
      if (l.yawProject !== undefined && sk.yawProject === undefined) sk.yawProject = l.yawProject;
      if (l.home && sk.rootPosition) { sk.rootPosition.x = l.home.x; sk.rootPosition.y = l.home.y; sk._distanceTraveled = 0; }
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
  if (app.historyManager) app.historyManager.saveState();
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
  const again = async (kind: Kind): Promise<void> => {
    const mine = calls.filter((c) => RULES[c.tool]!.kind === kind);
    if (!mine.length) return;
    if (already.includes(kind)) { made.push(kind); return; }
    let ok = 0;
    const gone = new Set<string>();
    for (const c of mine) {
      // A clip that could not be uploaded again has nothing to trim.
      if (typeof c.args.id === 'string' && gone.has(c.args.id)) continue;
      const r = reply(await call(c.tool, c.args));
      if (!r.ok) { failed.push([kind, r.why]); if (c.made) gone.add(c.made); continue; }
      ok++;
      const fresh = c.made ? madeBy(c.tool, r.result) : undefined;
      if (c.made && fresh && fresh !== c.made && /^[\w-]+$/.test(c.made)) await page(takeOverJs(c.made, fresh, kind === 'media' ? 'matrix' : kind === 'map' ? 'fit' : 'own')).catch(() => undefined);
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
