/**
 * What on the page moves and until when, as page code: `async (framesMove) => { moves, last, leaves, own, chain }`. One reading for every
 * answer about a film: the advice, the moments it is looked at, the format a platform gets, and how long an export or a check runs. They
 * read different things, so a number that counts up, words that come and go and captions were called a still and went out as a picture.
 *
 * `moves` names each kind of movement; `last` is the second of the last change and `leaves` the last second something goes away, 0 when
 * nothing ends; `own` is the length of the open scene, with the time its timeline was given to play; `chain` that of a chain of scenes.
 * Some things may draw every frame and still stand still (an imported icon, a 3D world nobody moves), and others move in ways no list
 * here has. Where only those are found, `framesMove` looks at the picture itself: true, false, or null where it cannot tell.
 */
export const SCENE_MOTION_JS: string = `(async (framesMove) => {
  const moves = new Set(), perhaps = new Set();
  let last = 0, leaves = 0;
  const until = (t) => { if (Number.isFinite(t) && t > last) last = t; };
  const goes = (t) => { until(t); if (Number.isFinite(t) && t > leaves) leaves = t; };
  const has = (name) => !!(app._initialized && app._initialized.has && app._initialized.has(name));
  const count = (c) => !c ? 0 : typeof c.size === 'number' ? c.size : typeof c.length === 'number' ? c.length : Object.keys(c).length;
  (app.itemRegistry && app.itemRegistry.getAll ? app.itemRegistry.getAll() : []).forEach((entry) => {
    const data = (entry && entry.item && entry.item.data) || {};
    // 'none' is what a still item stores.
    if (data.animationType && data.animationType !== 'none') moves.add(data.animationType);
    // The keys of a mask take the place of those of the item in it, which are kept beside them.
    const keys = [].concat(Array.isArray(data.keyframes) ? data.keyframes : [], Array.isArray(data.contentKeyframes) ? data.contentKeyframes : []);
    if (keys.length > 1 || data.animation || data.keyframeAnimation) moves.add('keyframe');
    keys.forEach((k) => until((Number(data.timeOffset) || 0) + (Number(k && k.time) || 0)));
    const c = data.counter;
    if (c && typeof c.from === 'number' && typeof c.to === 'number' && c.from !== c.to) { moves.add('counter'); until((Number(c.start) || 0) + (typeof c.duration === 'number' ? c.duration : 1)); }
    // What comes and stays is given a second on the page.
    if (typeof data.bornAt === 'number' && (data.bornAt > 0 || typeof data.ttl === 'number')) { moves.add('timed'); if (typeof data.ttl === 'number') goes(data.bornAt + data.ttl); else until(data.bornAt + 1); }
    const said = (data.captionTrackSpec && data.captionTrackSpec.segments) || [];
    if (said.length) { moves.add('captions'); said.forEach((line) => goes(Number(line && line.end))); }
    if (data.isEvent && Array.isArray(data.fireAt)) data.fireAt.forEach((t) => until(Number(t) + 1));
    if (data.emitter) moves.add('particles');
    // A blink is over in a tenth of a second, between two looks at the picture.
    if (((data.associations || {}).expresses || []).some((face) => Number(face && face.params && face.params.interval) > 0)) moves.add('expresses');
    const cues = (data.speakerStageSpec && data.speakerStageSpec.cues) || [];
    if (cues.length > 1) { moves.add('speaker stage'); cues.forEach((cue) => until((Number(cue.start) || 0) + 1)); }
  });
  const rel = app.relationRegistry, cam = rel && rel._cameraAnimation && rel._cameraAnimation.params;
  if (cam) { moves.add('camera'); (Array.isArray(cam.keyframes) ? cam.keyframes : []).forEach((k) => until(Number(k && k.time) || 0)); }
  if (has('riggingSystem') && app.riggingSystem.skeletons && app.riggingSystem.skeletons.forEach) app.riggingSystem.skeletons.forEach((rig) => {
    const poses = (rig && rig.poseKeyframes) || [];
    if (poses.length > 1) { moves.add('poses'); poses.forEach((k) => until(Number(k && k.time) || 0)); }
  });
  // The studio's own reading of what moves: the links that move something by themselves, and whatever is tied to it.
  let seen = null;
  try { seen = app.exportEngine.analyzeComplexity(); } catch (_) { /* a studio without it: the links themselves are asked */ }
  if (seen) {
    if (seen.relationAnimations > 0) (seen.relationTypes && seen.relationTypes.length ? seen.relationTypes : ['relation']).forEach((t) => moves.add(t));
    if (seen.timedEvents > 0) moves.add('event');
    if (seen.timeDrawnItems > 0) perhaps.add('drawn per frame');
    if (seen.hasWorld3D) perhaps.add('3d');
  } else if (rel && typeof rel.getStats === 'function') Object.keys((rel.getStats() || {}).associationsByType || {}).forEach((t) => perhaps.add(t));
  // Generators and hooks draw from a frame callback, and effects, clips and scene chains live outside the items.
  // A speaker stage is drawn that way too, and stands still until it has a second cue.
  if (app._onFrameCallbacks && Array.from(app._onFrameCallbacks.keys()).some((id) => !/^speakerStage:/.test(id))) perhaps.add('drawn per frame');
  if (has('effectSystem') && count(app.effectSystem.activeEffects)) perhaps.add('effect');
  if (has('videoLayer') && count(app.videoLayer.videos)) moves.add('video');
  const links = has('sceneManager') && app.sceneManager.sceneChain;
  const chain = count(links) > 1 ? links.reduce((s, c) => s + (Number(c.duration) || 0) / 1000, 0) : 0;
  if (count(links) > 1) moves.add('scenes');
  const differ = moves.size || !framesMove ? null : await framesMove();
  if (differ === true && !perhaps.size) perhaps.add('drawn per frame');
  if (differ !== false) perhaps.forEach((name) => moves.add(name));
  return { moves: Array.from(moves), last: last, leaves: leaves, own: Math.max(last, Number(app.keyframeDuration) || 0), chain: chain };
})`;

/**
 * What is on the canvas and how to export it, as page code: `(motion) => advice`, read by agent_analyze and by agent_end_job, which had two
 * copies that gave different advice. A scene moves when something in it changes with time. A link alone does not make it move: a label
 * tied to a still shape is still.
 */
export const SCENE_ADVICE_JS: string = `((motion) => {
  const analysis = {
    hasAnimations: false, animationTypes: [], colorComplexity: 'simple', itemCount: 0, canvasSize: { width: 0, height: 0 },
    hasRelations: false, relationTypes: [], hasGradients: false, hasShadows: false, hasText: false, hasImages: false,
  };
  // The page the caller set, not the canvas element: that one is in device pixels, by a factor nobody can divide back out.
  const page = (typeof app.getCanvasSize === 'function' && app.getCanvasSize()) || app.canvasSize;
  if (page && page.width) analysis.canvasSize = { width: page.width, height: page.height };
  else if (app.canvasEl) analysis.canvasSize = { width: app.canvasEl.width, height: app.canvasEl.height, backingStore: true };

  const items = app.itemRegistry ? app.itemRegistry.getAll() : [];
  analysis.itemCount = items.length;
  items.forEach(function(entry) {
    const item = entry.item;
    if (!item) return;
    if (entry.type === 'text' || item.className === 'PointText') analysis.hasText = true;
    if (item.className === 'Raster') analysis.hasImages = true;
    if ((item.fillColor && item.fillColor.gradient) || (item.strokeColor && item.strokeColor.gradient)) analysis.hasGradients = true;
    if (item.shadowColor && item.shadowBlur) analysis.hasShadows = true;
  });
  const rel = app.relationRegistry;
  if (rel) {
    const stats = typeof rel.getStats === 'function' ? rel.getStats() : null;
    analysis.relationTypes = Object.keys((stats && stats.associationsByType) || {});
    analysis.hasRelations = !!stats && (stats.activeItems > 0 || analysis.relationTypes.length > 0);
  }
  // The last frame of a chain is where it starts over, and at the second words leave they are gone: the last look falls just before.
  const end = motion.chain || motion.last, length = motion.chain || motion.own, lastLook = motion.chain || motion.leaves >= motion.last ? end * 0.94 : end;

  analysis.animationTypes = motion.moves;
  analysis.hasAnimations = motion.moves.length > 0;
  if (analysis.hasGradients) analysis.colorComplexity = 'gradient';
  else if (analysis.itemCount > 20 || analysis.hasShadows) analysis.colorComplexity = 'complex';

  // A platform's file has that platform's shape, so one is named only when the page has it already.
  const w = analysis.canvasSize.width, h = analysis.canvasSize.height;
  const shaped = function(list) { return list.filter(function(p) { return w > 0 && h > 0 && Math.abs((w / h) / p[0] - 1) < 0.012; }).map(function(p) { return p[1]; }); };
  const paper = shaped([[8.5 / 11, 'print-letter'], [11 / 8.5, 'print-letter-landscape'], [1 / Math.SQRT2, 'print-a4'], [Math.SQRT2, 'print-a4-landscape']]);
  const screens = shaped([[9 / 16, 'instagram-story'], [9 / 16, 'tiktok'], [1, 'instagram'], [16 / 9, 'youtube'], [16 / 9, 'twitter'], [1200 / 627, 'linkedin']]);
  const fit = screens[0] || 'auto';
  const recommendations = [];
  if (analysis.hasAnimations) {
    recommendations.push({ platform: fit, format: 'mp4', confidence: 0.95, reason: 'It moves: MP4 plays everywhere and keeps the whole picture. Pass duration.', ...(length > 0 ? { duration: Math.ceil(length * 10) / 10 } : {}) });
    recommendations.push({ platform: 'auto', format: 'gif', confidence: 0.6, reason: 'For a place that takes no video. Short pieces only.', warnings: ['Limited to 256 colors'] });
  } else if (paper.length) {
    recommendations.push({ platform: paper[0], format: 'pdf', confidence: 0.95, reason: 'The page has a paper size: PDF prints at that size.' });
    recommendations.push({ platform: 'auto', format: 'png', confidence: 0.7, reason: 'A picture of the page, for a screen.' });
  } else {
    recommendations.push({ platform: fit, format: 'png', confidence: 0.9, reason: 'A still picture: PNG opens everywhere.' });
    if (analysis.colorComplexity === 'simple' && !analysis.hasImages) recommendations.push({ platform: 'auto', format: 'svg', confidence: 0.8, reason: 'Plain shapes: SVG stays sharp at every size.' });
  }
  // Where to look: a still once, a film at four moments up to its last change.
  const last = analysis.hasAnimations ? Math.min(600, lastLook > 0 ? lastLook : 2) : 0;
  const moments = last ? [0.1, 0.4, 0.7, 1].map(function(p) { return Math.round(last * p * 100) / 100; }) : [0];
  return { analysis: analysis, recommendations: recommendations, suggestedPlatforms: paper.length && !analysis.hasAnimations ? paper : screens.length ? screens : ['auto'], moments: moments };
})`;
