/**
 * WHAT A MADE FIGURE DOES WHEN IT IS TOLD TO: wave, nod, idle, dance, jump, walk, run.
 *
 * Each is a round of poses of the figure's own bones, in degrees away from each bone's rest, so the trunk stays up and no joint comes
 * apart. It plays on the scene's clock, as pinepaper_rigging play_pose_sequence does: a film of it is the same every time and begins
 * where the figure was put, and it is saved with the scene.
 */
import { jsLiteral } from '../utils/js-literal.js';

interface Act {
  /** What a person sees, after "it". */
  does: string;
  /** Seconds from one pose to the next. */
  every: number;
  /** Bone name to degrees away from its rest. */
  poses?: Array<Record<string, number>>;
  /** The studio's saved poses to go through instead. */
  library?: string[];
  /** How high the figure is in each pose, as a part of its height. */
  lift?: number[];
  /** How far one round carries it over the ground, as a part of its height. */
  stride?: number;
}

/** By a bone the rig has. Where the studio's joint lies far from the part it turns (a cat's head, a bird's wing) the angles are small. */
const FIGURES: ReadonlyArray<{ has: string; acts: Record<string, Act> }> = [
  {
    has: 'upperArm_R', // a person, a robot
    acts: {
      wave: { does: 'raises an arm and waves it', every: 0.35, poses: [{ upperArm_R: 125 }, { upperArm_R: 165 }] },
      nod: { does: 'tips its head and brings it back', every: 0.3, poses: [{}, { head: 12 }, {}] },
      idle: { does: 'stands and sways a little', every: 1.5, poses: [{ spine: -1, head: 2 }, { spine: 1, head: -2, upperArm_L: -5, upperArm_R: 5 }] },
      dance: {
        does: 'sways from leg to leg with its arms out', every: 0.5,
        poses: [{ spine: 6, head: -8, upperArm_L: -100, upperArm_R: 25, upperLeg_R: 14 }, { spine: -6, head: 8, upperArm_L: -25, upperArm_R: 100, upperLeg_L: -14 }],
      },
      jump: { does: 'hops', every: 0.3, poses: [{}, { upperArm_L: -60, upperArm_R: 60, upperLeg_L: -6, upperLeg_R: 6 }, {}], lift: [0, 0.17, 0] },
      walk: { does: 'walks', every: 0.125, library: ['walk_00', 'walk_01', 'walk_02', 'walk_03', 'walk_04', 'walk_05', 'walk_06', 'walk_07'], stride: 0.57 },
      run: { does: 'runs', every: 0.15, library: ['run_contact_L', 'run_flight', 'run_contact_R', 'run_flight'], stride: 1.2 },
    },
  },
  {
    has: 'frontUpper_R', // a cat
    acts: {
      wave: { does: 'lifts a front paw and waves it', every: 0.35, poses: [{ leg_front_left: 60 }, { leg_front_left: 85 }] },
      nod: { does: 'dips its head and brings it back', every: 0.3, poses: [{}, { head: -3 }, {}] },
      idle: { does: 'stands, its head and tail moving a little', every: 1.5, poses: [{ head: 0.8, tail: -7 }, { head: -0.8, tail: 7 }] },
      dance: {
        does: 'steps from side to side and swings its tail', every: 0.4,
        poses: [{ chest: 2, head: -1, tail: -14, leg_front_left: 14, leg_back_right: 14 }, { chest: -2, head: 1, tail: 14, leg_front_right: -14, leg_back_left: -14 }],
      },
      jump: { does: 'hops', every: 0.3, poses: [{}, { tail: -14, leg_front_left: 25, leg_front_right: 25, leg_back_left: -25, leg_back_right: -25 }, {}], lift: [0, 0.2, 0] },
      walk: {
        does: 'walks', every: 0.5, stride: 0.33,
        poses: [{ head: 0.8, tail: -6, leg_front_left: 20, leg_back_right: 20, leg_front_right: -20, leg_back_left: -20 }, { head: -0.8, tail: 6, leg_front_left: -20, leg_back_right: -20, leg_front_right: 20, leg_back_left: 20 }],
      },
      run: {
        does: 'runs', every: 0.2, stride: 0.5,
        poses: [{ head: 1, tail: -10, leg_front_left: 34, leg_front_right: 26, leg_back_left: -34, leg_back_right: -26 }, { head: -1, tail: 10, leg_front_left: -26, leg_front_right: -34, leg_back_left: 26, leg_back_right: 34 }],
      },
    },
  },
  {
    has: 'wing_upper_R', // a bird
    acts: {
      wave: { does: 'raises a wing and waves it', every: 0.3, poses: [{ wing_upper_L: 12 }, { wing_upper_L: 36 }] },
      nod: { does: 'dips its head and brings it back', every: 0.3, poses: [{}, { head: -9 }, {}] },
      idle: { does: 'stands, its head and wings moving a little', every: 1.5, poses: [{ head: 2 }, { head: -2, wing_upper_L: 5, wing_upper_R: -5 }] },
      dance: { does: 'steps from leg to leg and beats its wings', every: 0.4, poses: [{ wing_upper_L: 10, wing_upper_R: -30, leg_left: 12 }, { wing_upper_L: 32, leg_right: -12 }] },
      jump: { does: 'hops, its wings up', every: 0.3, poses: [{}, { wing_upper_L: 30, wing_upper_R: -30, leg_left: 8, leg_right: -8 }, {}], lift: [0, 0.2, 0] },
      walk: { does: 'walks', every: 0.4, stride: 0.22, poses: [{ head: 2, leg_left: 20, leg_right: -20 }, { head: -2, leg_left: -20, leg_right: 20 }] },
      run: { does: 'runs, its wings a little up', every: 0.2, stride: 0.33, poses: [{ head: 2, wing_upper_L: 14, wing_upper_R: -14, leg_left: 30, leg_right: -30 }, { head: -2, wing_upper_L: 8, wing_upper_R: -8, leg_left: -30, leg_right: 30 }] },
    },
  },
  {
    has: 'upperArm', // a blob
    acts: {
      wave: { does: 'raises an arm and waves it', every: 0.3, poses: [{ upperArm: 20 }, { upperArm: 60 }] },
      nod: { does: 'dips and comes up again', every: 0.3, poses: [{}, {}, {}], lift: [0, -0.05, 0] },
      idle: { does: 'bobs a little', every: 1.2, poses: [{}, { upperArm: 6 }], lift: [0, 0.012] },
      dance: { does: 'bounces and swings an arm', every: 0.35, poses: [{}, { upperArm: 45 }], lift: [0, 0.07] },
      jump: { does: 'hops', every: 0.3, poses: [{}, { upperArm: 40 }, {}], lift: [0, 0.25, 0] },
    },
  },
];

export const FIGURE_ACTS = ['wave', 'nod', 'idle', 'dance', 'jump', 'walk', 'run'] as const;

/**
 * Page code: `(skeletonId, { speed, direction, duration }) => { does, ended? } | { error }`. One action at a time: what the figure did
 * before ends, and it stands at its rest where it was put. Nothing is changed when it is refused.
 */
export const figureActJs = (act: string): string => `(function(id, o) {
  const rs = app.riggingSystem, sk = rs.skeletons.get(id), act = ${jsLiteral(act)}, S = JSON.stringify, round = Math.round;
  const root = sk.rootItem && app.getItemById(sk.rootItem.id), made = (root && root.data && root.data.characterRig) || {}, parts = made.parts || {};
  const bones = function() { return Array.from(sk.bones.values()); }, bone = function(name) { return bones().find(function(b) { return b.name === name; }); };
  const holder = function(itemId) { return bones().find(function(b) { return (b.attachedItemIds || []).indexOf(itemId) >= 0; }); };
  const rig = ${jsLiteral(FIGURES)}.find(function(f) { return bone(f.has); }), move = rig && rig.acts[act];
  if (!move) return { error: 'this figure cannot ' + act + (rig ? '. It can ' + Object.keys(rig.acts).join(', ') + '.' : ': its rig has no arm, wing or leg this tool knows. Pose its bones with pinepaper_rigging.') };
  const saved = {};
  rs.poses.forEach(function(p) { if (p.skeletonId === id) saved[p.name] = p.boneAngles; });
  const through = move.library && move.library.map(function(name) { return saved[name]; });
  if (through && !through.every(Boolean)) return { error: 'the poses of its ' + act + ' are not loaded: pinepaper_rigging { action: "load_pose_library", skeletonId: ' + S(id) + ', libraryName: "humanoid" }, then ask again.' };
  const mine = sk.rootTrack && sk.rootTrack.act, keyed = ((root && root.data && root.data.keyframes) || []).some(function(k) { const p = (k && k.properties) || {}; return p.x !== undefined || p.y !== undefined || p.position !== undefined; });
  const onItsWay = keyed || (sk.rootTrack && !mine);
  if (act === 'jump' && onItsWay) return { error: 'this figure moves along a path of its own, and a jump on the spot would take it off it. Hops on the way are beats of pinepaper_choreograph: { at, verb: "hop", to }.' };

  // One action at a time. A studio walk is a layer over every bone, with a step to the side in every frame.
  const walks = (sk.poseLayers || []).some(function(l) { return l.id === 'walk_' + id; }), was = (sk.activePoseSeq && sk.activePoseSeq.act) || (walks ? 'walk' : null);
  if (was) {
    rs.stopPoseSequence(id);
    if (walks) { rs.removePoseLayer(id, 'walk_' + id); if (typeof app.removeOnFrameCallback === 'function') app.removeOnFrameCallback('walk_move_' + id); }
    if (mine) { const start = sk.rootTrack.seq[0]; rs.stopRootTrack(id); sk.rootPosition.x = start.x; sk.rootPosition.y = start.y; }
    bones().forEach(function(b) { b.angle = b.restAngle; });
  }
  rs.solveFK(id);

  // The studio leaves the legs of a cat and a bird, and the trunk of a blob, on no bone. A leg gets one of its own, from its top down.
  const poses = move.poses || [], names = Array.from(new Set([].concat.apply([], poses.map(Object.keys))));
  if (move.lift && root && !holder(sk.rootItem.id)) rs.attachItem(id, sk.rootBoneId, sk.rootItem.id, { attachPoint: 0, inheritRotation: false });
  const trunk = root && holder(sk.rootItem.id);
  names.forEach(function(name) {
    const leg = /^leg_/.test(name) && !bone(name) && parts[name] && !holder(parts[name]) && app.getItemById(parts[name]);
    if (!leg || !trunk) return;
    const dx = leg.bounds.center.x - trunk.endPosition.x, dy = leg.bounds.top - trunk.endPosition.y, way = Math.atan2(dy, dx);
    const hip = rs.addBone(id, { name: 'hip_' + name, parentBoneId: trunk.id, length: Math.hypot(dx, dy), angle: way - trunk._worldTransform.angle });
    rs.attachItem(id, rs.addBone(id, { name: name, parentBoneId: hip, length: leg.bounds.height, angle: Math.PI / 2 - way }), parts[name], {});
  });

  const carries = function(b) { return (b.attachedItemIds || []).length > 0 || (b.childBoneIds || []).some(function(c) { const k = sk.bones.get(c); return !!k && carries(k); }); };
  const used = names.map(bone).filter(function(b) { return b && carries(b); });
  const x = sk.rootPosition.x, y = sk.rootPosition.y, tall = made.authoredHeight || 300, n = (through || poses).length;
  const travels = (act === 'walk' || act === 'run') && !onItsWay && (o.speed !== undefined || o.direction !== undefined), speed = Math.abs(o.speed) || (act === 'run' ? 200 : 100);
  const step = move.every / (travels ? Math.max(.5, Math.min(3, speed * n * move.every / (move.stride * tall))) : 1);
  const rounds = o.duration > 0 ? Math.max(1, round(o.duration / (n * step))) : 1, end = rounds * n * step;
  const pose = function(i) { const a = Object.assign({}, through && through[i % n]); used.forEach(function(b) { a[b.id] = b.restAngle + (poses[i % n][b.name] || 0) * Math.PI / 180; }); return { t: i * step, angles: a, ease: through ? 'linear' : 'easeInOut' }; };
  const seq = [];
  for (let i = 0; i <= rounds * n; i++) seq.push(pose(i));
  if (o.duration > 0) seq.push({ t: end + .3, angles: Object.fromEntries(Object.keys(seq[0].angles).map(function(b) { return [b, sk.bones.get(b).restAngle]; })), ease: 'easeInOut' });
  if (!rs.playPoseSequence(id, seq, { loop: !(o.duration > 0) })) return { error: 'the studio did not take the poses of ' + act + '.' };
  sk.activePoseSeq.act = act;

  // Up and down, or across the page, is a track of the figure's root: it goes with the scene's clock too.
  let left = o.direction < 0;
  if (travels) {
    const face = app.getItemById(parts.beak || parts.head);
    if (o.direction === undefined && face && face.bounds.center.x < root.bounds.center.x - root.bounds.width / 10) left = true;
    const long = o.duration > 0 ? end : 600;
    rs.moveRoot(id, [{ t: 0, x: x, y: y }, { t: long, x: x + (left ? -1 : 1) * speed * long, y: y }], {});
  } else if (move.lift && !onItsWay) {
    rs.moveRoot(id, seq.map(function(k, i) { const up = i <= rounds * n ? move.lift[i % n] : 0; return { t: k.t, x: x, y: y - up * tall, ease: i && up > move.lift[(i - 1) % n] ? 'easeOut' : 'easeIn' }; }), { loop: !(o.duration > 0) });
  }
  if (sk.rootTrack && !onItsWay) sk.rootTrack.act = act;
  if (app.historyManager) app.historyManager.saveState();

  let does = 'it ' + move.does;
  const stops = o.duration > 0 ? ', for ' + round(end * 10) / 10 + ' s' : '';
  if (travels) {
    const room = left ? x : ((app.canvasSize && app.canvasSize.width) || 0) - x;
    does += ' to the ' + (left ? 'left' : 'right') + ' at ' + round(speed) + ' px a second from where it stands' + stops + (room > 0 && !(stops && room > speed * end) ? ' (out of the page after about ' + round(room / speed * 10) / 10 + ' s)' : '');
  } else if (act === 'walk' || act === 'run') {
    does += onItsWay ? ' along the path it already has' + stops + (o.speed !== undefined || o.direction !== undefined ? '; speed and direction were not used' : '')
      : ' on the spot' + stops + '. To cross the page pass speed (px a second) and direction (1 right, -1 left), or give it a path: pinepaper_rigging { action: "move_root", skeletonId: ' + S(id)
      + ', keyframes: [{ t: 0, x: ' + round(x) + ', y: ' + round(y) + ' }, { t: 3, x: ' + round(x + 1.5 * tall) + ', y: ' + round(y) + ' }] }';
  } else does += (act === 'jump' ? ' on the spot' : '') + (stops || ', over and over');
  return Object.assign({ does: does }, was && was !== act ? { ended: was } : {});
})`;
