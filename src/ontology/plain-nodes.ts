/**
 * A design graph written plainly. The studio reads a node's size and place from the node itself and everything else
 * (words, colours, fonts, corners …) only from bags named pp:text, pp:paint and so on, so `content` or `color` beside
 * `width` was dropped in silence. Here each such key goes into its bag, and a key that has none is named.
 */

/** Which bag holds which key: the studio's own table (js/ontology/NodeFidelity.js, FACET_KEYS). */
const BAGS: Record<string, string[]> = {
  'pp:geometry': ['radius', 'radius1', 'radius2', 'sides', 'points', 'innerRadius', 'cornerRadius', 'from', 'to', 'through', 'angle',
    'size', 'segments', 'closed', 'smooth', 'pathData', 'tension', 'simplify', 'singleStroke', 'area'],
  'pp:paint': ['fillColor', 'color', 'strokeColor', 'strokeWidth', 'strokeCap', 'strokeJoin', 'dashArray', 'opacity', 'secondaryColor', 'style', 'strokePosition'],
  'pp:placement': ['rotation', 'scale', 'scaling', 'visible', 'layer', 'matrix'],
  'pp:text': ['content', 'label', 'fontSize', 'fontFamily', 'fontWeight', 'fontStyle', 'fontColor', 'alignment', 'justification', 'letterSpacing', 'lineHeight', 'textAlign'],
  'pp:effects': ['shadowColor', 'shadowBlur', 'shadowOffset', 'blendMode', 'filterChain', 'trimStart', 'trimEnd', 'trimOffset'],
  'pp:motion': ['animationType', 'animationSpeed', 'animationDuration', 'animationEasing', 'animationDelay', 'animationDirection', 'animationStartTime', 'animPivot', 'keyframes', 'mask'],
  'pp:kind': ['name', 'shapeType', 'lineStyle', 'headStyle', 'routing', 'sourceId', 'targetId', 'tailDirection', 'tailSize', 'payloadType', 'kind'],
  'pp:payload': ['src', 'svgContent', 'dataURL', 'crossOrigin'],
};
const BAG_OF = new Map(Object.entries(BAGS).flatMap(([bag, keys]) => keys.map((k) => [k, bag] as const)));
const ALSO_CALLED: Record<string, string> = { text: 'content', fill: 'fillColor', stroke: 'strokeColor', font: 'fontFamily' };
const READ_ON_THE_NODE = new Set(['id', 'type', 'x', 'y', 'width', 'height', 'description']);

type Json = Record<string, unknown>;
const isObj = (v: unknown): v is Json => !!v && typeof v === 'object' && !Array.isArray(v);

/** The document as the studio reads it, and `<node>.<key>` for each key that nothing reads. The input is not changed. */
export function withBags(doc: Json): { doc: Json; unread: string[] } {
  const at = (['pp:nodes', 'nodes', '@graph'] as const).find((k) => Array.isArray(doc[k]));
  if (!at) return { doc, unread: [] };
  const unread: string[] = [];
  const nodes = (doc[at] as unknown[]).map((n) => {
    if (!isObj(n)) return n;
    const out: Json = {};
    // A node that has bags came from a studio, and its other keys with a prefix (pp:, schema:, rdfs:) are the studio's own notes.
    const written = !Object.keys(BAGS).some((b) => isObj(n[b]));
    const put = (key: string, value: unknown): void => {
      const bare = written && key.startsWith('pp:') ? key.slice(3) : key;
      const name = ALSO_CALLED[bare] ?? bare;
      const bag = BAG_OF.get(name);
      if (BAGS[key] && isObj(value)) {
        out[key] = { ...(out[key] as Json | undefined), ...value };
      } else if (bag && value !== undefined) {
        const own = isObj(n[bag]) ? n[bag] as Json : {};
        if (own[name] === undefined) out[bag] = { ...own, ...(out[bag] as Json | undefined), [name]: value };
      } else if (bare === 'position' && (Array.isArray(value) || isObj(value))) {
        const [x, y] = Array.isArray(value) ? value : [value.x, value.y];
        if (n.x === undefined && n['pp:x'] === undefined) out.x = x;
        if (n.y === undefined && n['pp:y'] === undefined) out.y = y;
      } else if (bare === 'properties' && isObj(value)) {
        for (const [k, v] of Object.entries(value)) if (n[k] === undefined) put(k, v);
      } else {
        if (out[key] === undefined) out[key] = value;
        if (!(written ? /^(@|pp:)/ : /^@|:/).test(key) && !READ_ON_THE_NODE.has(key)) unread.push(`${String(n['@id'] ?? n.id ?? '?')}.${key}`);
      }
    };
    for (const [k, v] of Object.entries(n)) put(k, v);
    return out;
  });
  return { doc: { ...doc, [at]: nodes }, unread };
}
