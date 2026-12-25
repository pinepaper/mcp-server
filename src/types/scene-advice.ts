/**
 * What is on the canvas and how to export it, as page code: read by agent_analyze and by agent_end_job, which had two
 * copies that gave different advice. A scene moves when something in it changes with time. A link alone does not make it
 * move: a label tied to a still shape is still.
 */
export const SCENE_ADVICE_JS: string = `(function() {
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
  const moves = new Set();
  let end = 0;
  items.forEach(function(entry) {
    const item = entry.item, data = (item && item.data) || {};
    if (!item) return;
    if (entry.type === 'text' || item.className === 'PointText') analysis.hasText = true;
    if (item.className === 'Raster') analysis.hasImages = true;
    // 'none' is what a still item stores.
    if (data.animationType && data.animationType !== 'none') moves.add(data.animationType);
    const keys = Array.isArray(data.keyframes) ? data.keyframes : [];
    if (keys.length > 1 || data.animation || data.keyframeAnimation) moves.add('keyframe');
    keys.forEach(function(k) { end = Math.max(end, (Number(data.timeOffset) || 0) + (Number(k && k.time) || 0)); });
    if (data.emitter) moves.add('particles');
    const cues = data.speakerStageSpec && data.speakerStageSpec.cues;
    if (cues && cues.length > 1) { moves.add('speaker stage'); cues.forEach(function(c) { end = Math.max(end, (Number(c.start) || 0) + 1); }); }
    if ((item.fillColor && item.fillColor.gradient) || (item.strokeColor && item.strokeColor.gradient)) analysis.hasGradients = true;
    if (item.shadowColor && item.shadowBlur) analysis.hasShadows = true;
  });
  const has = function(name) { return !!(app._initialized && app._initialized.has && app._initialized.has(name)); };
  const count = function(c) { return !c ? 0 : typeof c.size === 'number' ? c.size : typeof c.length === 'number' ? c.length : Object.keys(c).length; };
  const rel = app.relationRegistry;
  if (rel) {
    const stats = typeof rel.getStats === 'function' ? rel.getStats() : null;
    analysis.relationTypes = Object.keys((stats && stats.associationsByType) || {});
    analysis.hasRelations = !!stats && (stats.activeItems > 0 || analysis.relationTypes.length > 0);
    const cam = rel._cameraAnimation && rel._cameraAnimation.params;
    if (cam) { moves.add('camera'); (Array.isArray(cam.keyframes) ? cam.keyframes : []).forEach(function(k) { end = Math.max(end, Number(k && k.time) || 0); }); }
  }
  // The studio's own reading of what moves: the links that move something by themselves, and whatever is tied to it.
  let seen = null;
  try { seen = app.exportEngine.analyzeComplexity(); } catch (_) { /* a studio without it: the links themselves are asked */ }
  if (seen) {
    if (seen.relationAnimations > 0) (seen.relationTypes && seen.relationTypes.length ? seen.relationTypes : ['relation']).forEach(function(t) { moves.add(t); });
    if (seen.timedEvents > 0) moves.add('event');
    if (seen.timeDrawnItems > 0) moves.add('drawn per frame');
    if (seen.hasWorld3D) moves.add('3d');
  } else analysis.relationTypes.forEach(function(t) { moves.add(t); });
  // Generators and hooks draw from a frame callback, and effects, clips and scene chains live outside the items.
  // A speaker stage is drawn that way too, and stands still until it has a second cue.
  if (app._onFrameCallbacks && Array.from(app._onFrameCallbacks.keys()).some(function(id) { return !/^speakerStage:/.test(id); })) moves.add('drawn per frame');
  if (has('effectSystem') && count(app.effectSystem.activeEffects)) moves.add('effect');
  if (has('videoLayer') && count(app.videoLayer.videos)) moves.add('video');
  const chain = has('sceneManager') && app.sceneManager.sceneChain;
  if (count(chain) > 1) { moves.add('scenes'); end = chain.reduce(function(s, c) { return s + (Number(c.duration) || 0) / 1000; }, 0); }
  // The last frame of a chain is where it starts over, so the last look falls just before it.
  const length = end, lastLook = count(chain) > 1 ? end * 0.94 : end;

  analysis.animationTypes = Array.from(moves);
  analysis.hasAnimations = moves.size > 0;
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
})()`;
