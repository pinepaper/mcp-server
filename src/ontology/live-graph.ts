/**
 * The open scene as a design graph.
 *
 * The studio's own DesignGraph captures every item with its geometry, paint, text, place and keyframes, and
 * pinepaper_instantiate_ontology builds a scene back from that document. This is the page code that asks for it, and the
 * way back from the document to the plain definition the analysis and scoring here read.
 */
import { ITEM_TYPE_MAP, RELATION_TYPE_MAP } from './vocabulary.js';
import type { TemplateDefinition, TemplateItem, TemplateRelation } from './types.js';

/**
 * Page code: { success, doc }. Taken at 0 s, so a scene that is playing gives the same document each time, and the playhead
 * goes back after. Six things are put right here: see-through colours and shapes without a fill, the spacing of letters, the page colour is added, a moving group gets both its axes, the keyframes of an animated
 * mask are not also given to the item under it (they shrank it to nothing), and the outline of a shape
 * that its type alone cannot redraw (a turned or rounded rectangle came back upright and square), which goes as a path.
 */
export const CAPTURE_GRAPH_CODE: string = `(function() {
  const dg = app.designGraph;
  if (!dg || typeof dg.extractFromCanvas !== 'function' || typeof dg.toJsonLd !== 'function') {
    return { success: false, error: 'this studio cannot give its scene as a design graph (reload the page with pinepaper_refresh_page)' };
  }
  const was = typeof app.playbackTime === 'number' ? app.playbackTime : 0;
  const at = function(t) { if (typeof app.sceneAt === 'function') app.sceneAt(t); else if (typeof app.setPlaybackTime === 'function') app.setPlaybackTime(t); };
  let doc;
  try { at(0); doc = dg.toJsonLd(dg.extractFromCanvas()); } finally { at(was); }
  const OWN = { path: 1, line: 1 };
  const ITEM = ['x', 'y', 'position', 'opacity', 'rotation', 'scale', 'scaleX', 'scaleY', 'skewX', 'skewY', 'fillColor', 'strokeColor', 'strokeWidth'];
  // The studio writes a colour without its strength, says nothing where there is no fill (an outline came back filled), and leaves spacing out.
  const soft = function(c) { return !!c && typeof c.alpha === 'number' && c.alpha < 1; };
  const css = function(c) { return c.alpha === 0 ? 'transparent' : 'rgba(' + [c.red, c.green, c.blue].map(function(v) { return Math.round(v * 255); }).join(',') + ',' + Math.round(c.alpha * 1000) / 1000 + ')'; };
  (doc['pp:nodes'] || []).forEach(function(n) {
    const own = app.itemRegistry && app.itemRegistry.get ? app.itemRegistry.get(String(n['@id'] || '').replace('pp:node/', '')) : null, it = own && own.item;
    if (it && it.className !== 'Group' && it.className !== 'Raster') {
      const paint = n['pp:paint'] = n['pp:paint'] || {};
      ['fillColor', 'strokeColor'].forEach(function(k) {
        const c = it[k];
        if (c && c.gradient) { ((paint[k] && paint[k].stops) || []).forEach(function(s, i) { const live = c.gradient.stops[i]; if (live && soft(live.color)) s.color = css(live.color); }); }
        else if (soft(c)) paint[k] = css(c);
        else if (!c && k === 'fillColor') paint[k] = 'transparent';
      });
      ['letterSpacing', 'wordSpacing'].forEach(function(k) { const v = it[k] !== undefined && it[k] !== null ? it[k] : it.data && it.data[k]; if (it.className === 'PointText' && v && n['pp:text'] && n['pp:text'][k] === undefined) n['pp:text'][k] = v; });
    }
    const move = n['pp:motion'], mask = move && move.mask;
    if (mask && mask.animated && mask.animation && Array.isArray(move.keyframes) && !move.keyframes.some(function(k) { return Object.keys(k.properties || {}).some(function(p) { return ITEM.indexOf(p) >= 0; }); })) delete move.keyframes;
    // A group is rebuilt empty and filled after, so a move keyed on one axis only took the other from an empty group.
    const keys = n['pp:runtimeType'] === 'group' && n['pp:motion'] && n['pp:motion'].keyframes, rest = (n['pp:placement'] || {}).position;
    if (Array.isArray(keys) && Array.isArray(rest)) ['x', 'y'].forEach(function(axis, i) {
      if (!keys.some(function(k) { return k.properties && (axis in k.properties || 'position' in k.properties); })) keys.forEach(function(k) { k.properties = Object.assign({}, k.properties); k.properties[axis] = rest[i]; });
    });
    const g = n['pp:geometry'], p = n['pp:placement'] || {}, type = n['pp:runtimeType'];
    if (!g || g.space !== 'position-relative' || !Array.isArray(g.segments) || OWN[type]) return;
    // A plain filled shape is rebuilt as itself. An unfilled or dashed one would come back filled and solid.
    const paint = n['pp:paint'] || {}, simple = paint.fillColor && paint.fillColor !== 'transparent' && !paint.dashArray;
    if (simple && (type === 'circle' || type === 'disk' || (type === 'rectangle' && !p.rotation && g.segments.length === 4))) return;
    n['pp:shapeOf'] = type;
    n['pp:runtimeType'] = 'path';
  });
  const page = (app.canvasEl && app.canvasEl.style && app.canvasEl.style.backgroundColor) || null;
  if (page) doc['pp:backgroundColor'] = page;
  return { success: true, doc: doc };
})();`;

const FACETS = ['pp:geometry', 'pp:paint', 'pp:placement', 'pp:text', 'pp:effects', 'pp:motion', 'pp:kind', 'pp:payload', 'pp:extra'] as const;
const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const list = (v: unknown): Record<string, unknown>[] => (Array.isArray(v) ? v.filter(isObj) : []);
const plain = (id: unknown): string | undefined => (typeof id === 'string' ? id.replace(/^pp:node\//, '') : undefined);
const invert = (map: Readonly<Record<string, string>>) => {
  const out: Record<string, string> = {};
  for (const [name, pp] of Object.entries(map)) out[pp] ??= name;
  return out;
};
const ITEM_OF = invert(ITEM_TYPE_MAP);
const RELATION_OF = invert(RELATION_TYPE_MAP);

/** A captured document as a scene definition: { id, name, category, dimensions, duration, data: { items, relations } }. */
export function definitionOfGraph(doc: Record<string, unknown>): TemplateDefinition {
  const size = isObj(doc['pp:dimensions']) ? doc['pp:dimensions'] : {};
  const length = isObj(doc['pp:duration']) ? /^PT([\d.]+)S$/.exec(String(doc['pp:duration']['@value'])) : null;
  const items = list(doc['pp:nodes']).map((n) => {
    const item: Record<string, unknown> = { id: plain(n['@id']), type: n['pp:shapeOf'] ?? n['pp:runtimeType'] ?? ITEM_OF[String(n['@type'])] };
    for (const f of FACETS) if (isObj(n[f])) Object.assign(item, n[f]);
    if (n['pp:itemGenerator']) { item.generator = n['pp:itemGenerator']; item.generatorParams = n['pp:itemGeneratorParams']; }
    return item as TemplateItem;
  });
  // pp:contains says which group an item is in; that is structure, not a relation the scene runs.
  const relations = list(doc['pp:edges']).filter((e) => e['@type'] !== 'pp:contains').map((e) => ({
    type: RELATION_OF[String(e['@type'])] ?? String(e['@type']).replace(/^pp:/, ''),
    source: plain(e['pp:source']), target: plain(e['pp:target']), params: isObj(e['pp:params']) ? e['pp:params'] : {},
  }) as TemplateRelation);
  return {
    id: 'open-scene', name: 'Open scene', category: 'live',
    ...(typeof size['schema:width'] === 'number' && typeof size['schema:height'] === 'number' ? { dimensions: { width: size['schema:width'], height: size['schema:height'] } } : {}),
    ...(length ? { duration: Number(length[1]) } : {}),
    data: { items, relations },
  };
}

/** Which facet of a node each authored key belongs to. A key not named here still travels, in pp:extra. */
const FACET_OF: Readonly<Record<string, string>> = Object.fromEntries(Object.entries({
  'pp:geometry': 'radius width height radius1 radius2 sides points innerRadius cornerRadius from to through angle size segments closed smooth pathData tension simplify singleStroke area',
  'pp:paint': 'fillColor color strokeColor strokeWidth strokeCap strokeJoin dashArray opacity secondaryColor style strokePosition',
  'pp:placement': 'position x y rotation scale scaling visible layer matrix',
  'pp:text': 'content label fontSize fontFamily fontWeight fontStyle fontColor alignment justification letterSpacing lineHeight textAlign',
  'pp:effects': 'shadowColor shadowBlur shadowOffset blendMode filterChain trimStart trimEnd trimOffset',
  'pp:motion': 'animationType animationSpeed animationDuration animationEasing animationDelay animationDirection animationStartTime animPivot keyframes mask',
  'pp:kind': 'name shapeType lineStyle headStyle routing sourceId targetId tailDirection tailSize payloadType kind',
  'pp:payload': 'src svgContent dataURL crossOrigin',
}).flatMap(([facet, keys]) => keys.split(' ').map((k) => [k, facet])));
const NOT_CARRIED = new Set(['id', 'type', 'generator', 'generatorParams', 'generatorRole', 'meshProvenance', 'data', 'onClick', 'onLoad', 'interactive', 'selectable', 'draggable']);

/** Writes what an authored item holds onto its graph node, in the form the studio builds from. */
export function carryItem(node: Record<string, unknown>, item: TemplateItem): void {
  for (const [key, value] of Object.entries(item as unknown as Record<string, unknown>)) {
    if (value === undefined || value === null || typeof value === 'function' || NOT_CARRIED.has(key)) continue;
    const facet = FACET_OF[key] ?? 'pp:extra';
    (node[facet] ??= {} as Record<string, unknown>);
    (node[facet] as Record<string, unknown>)[key] = value;
  }
  if (item.type) node['pp:runtimeType'] = item.type;
  const at = item.position ?? (item.x != null && item.y != null ? [item.x, item.y] : null);
  if (at) { node['pp:x'] = at[0]; node['pp:y'] = at[1]; }
  const { width, height } = item as unknown as { width?: unknown; height?: unknown };
  if (typeof width === 'number') node['pp:width'] = width;
  if (typeof height === 'number') node['pp:height'] = height;
}
