/** The scene that was open when a drawing is filmed: whether there is one, so that it can be put back afterwards. */
export const OPEN_SCENE_CODE = `(function() {
  const n = (g) => (g && g.children ? g.children.length : 0);
  const agent = window.PinePaperAgent;
  const media = agent && typeof agent.listMedia === 'function' ? agent.listMedia().length : 0;
  const items = app.itemRegistry && typeof app.itemRegistry.getAll === 'function' ? app.itemRegistry.getAll().length : 0;
  const hooks = typeof app.listRenderHooks === 'function' ? app.listRenderHooks().length : 0;
  return { success: true, open: items + n(app.textItemGroup) + n(app.patternGroup) + media + hooks > 0 || !!app._world3d, media, brand: window.__ppActiveBrand || null };
})();`;
