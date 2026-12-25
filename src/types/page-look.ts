/**
 * A page colour as it is where a file has no transparency, as page code: `(colour) => colour`. One that lets light through lies on white,
 * as a page without a colour is white. A studio painted it over the frame before: what moved left a trail, and the page grew darker.
 */
const FULL_COLOUR_JS = `((colour) => {
  try {
    const c = new paper.Color(colour), on = (v) => 1 - c.alpha * (1 - v);
    return c.alpha > 0 && c.alpha < 1 ? new paper.Color(on(c.red), on(c.green), on(c.blue)).toCSS(true) : colour;
  } catch (_) { return colour; }
})`;

/** The page in that colour while a file without transparency is made of it, as page code: `() => back`. */
export const FULL_PAGE_JS = `(() => {
  const el = app.canvasEl, was = el && el.style ? el.style.backgroundColor : '', full = was ? ${FULL_COLOUR_JS}(was) : was;
  if (full === was) return () => undefined;
  const lay = (colour) => { el.style.backgroundColor = colour; if (typeof app.syncBlendBackground === 'function') app.syncBlendBackground(); };
  lay(full);
  return () => lay(was);
})`;

/**
 * How the page is drawn when an assistant looks at it, as page code: the moments at the end of a job, a screenshot, captured frames and
 * the sheet of a film are all drawn here, and drawn as an export draws the page. Each of them left out the white that an export lays
 * under a page without a colour of its own, so white words stood clear on the dark ground of the sheet while the film was empty.
 *
 * `(kind) => { ground, draw, edges }`, for a 'still', a 'film', or a film exported 'clear', with its transparency.
 * - `ground()`: the colour an export lays under the page now, or null where it lays none. A 3D world is the ground itself, and a page
 *   made transparent on purpose keeps that in a still. A film without transparency always has a colour.
 * - `draw(options, c)`: the page as it stands, as a data URL. The colour is on the page while it is drawn and not laid under the
 *   finished picture, because what blends with the page, and a scene that fades into another, need it there.
 * - `edges(url, colour)`: the colour where a camera sees past the edge of the page, which is what the film shows there.
 */
export const PAGE_PICTURE_JS: string = `((kind) => {
  const ground = () => kind === 'clear' || app._world3d || typeof app.exportPageColor !== 'function' || (kind === 'still' && typeof app.isPageTransparent === 'function' && app.isPageTransparent()) ? null : kind === 'film' ? ${FULL_COLOUR_JS}(app.exportPageColor()) : app.exportPageColor();
  const draw = (options, c) => {
    if (typeof app.captureFrameDataURL !== 'function') return c && c.toDataURL ? c.toDataURL() : '';
    const rect = app._blendBgRect, colour = ground(), own = rect && rect.fillColor, shown = rect && rect.visible;
    const lay = !!rect && (kind === 'clear' || (!!colour && !(own && (kind === 'film' ? own.alpha >= 1 : own.alpha > 0)))), was = own && typeof own.clone === 'function' ? own.clone() : own;
    if (lay) { rect.fillColor = colour; rect.visible = true; }
    try { return options ? app.captureFrameDataURL(options) : app.captureFrameDataURL(); } finally { if (lay) { rect.fillColor = was; rect.visible = shown; } }
  };
  const edges = async (url, colour) => {
    const r = app.relationRegistry, camera = !!r && !!((r.hasCameraAnimation && r.hasCameraAnimation()) || (r.cameraDrivesView && r.cameraDrivesView()));
    if (!camera || !colour || typeof Image === 'undefined') return url;
    try {
      const img = new Image();
      img.src = url;
      await img.decode();
      const under = document.createElement('canvas');
      under.width = img.naturalWidth; under.height = img.naturalHeight;
      const ink = under.getContext('2d');
      ink.fillStyle = colour;
      ink.fillRect(0, 0, under.width, under.height);
      ink.drawImage(img, 0, 0);
      return under.toDataURL('image/png');
    } catch (_) { return url; }
  };
  return { ground: ground, draw: draw, edges: edges };
})`;
