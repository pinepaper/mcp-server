/**
 * A FLOWCHART LAID OUT IN THE PAGE KEEPS ITS SHAPES AND ITS LINES APART.
 *
 * The studio plans an imported flowchart into the page, and three things of that plan cannot be read: a decision is as wide as its
 * cell and no higher than a box, a sliver of 395 by 56; the lid of a database is always 30 high and lies on its words; and a line that
 * leaves a box on the side where another arrives runs back along it, so "Yes" seemed to come from the step before. The plan is put
 * right before anything is drawn from it. A plan without these faults comes back as it was.
 */

const LID = 30;

/** Page code `(plan, nodes, edges, frame, fitLabel) => plan`. */
export const MERMAID_PLAN_JS: string = `(function(plan, nodes, edges, frame, fitLabel) {
  if (!plan || !(plan.boxes instanceof Map) || !Array.isArray(plan.routes)) return plan;
  const boxes = plan.boxes, down = plan.flow !== 'LR', all = Array.from(boxes.values());
  const step = function(axis, whole) {
    const at = all.map(function(b) { return b[axis]; }).sort(function(a, b) { return a - b; }), gaps = [];
    at.forEach(function(v, i) { if (i && v - at[i - 1] > 1) gaps.push(v - at[i - 1]); });
    return gaps.length ? Math.min.apply(null, gaps) : whole;
  };
  const dx = step('x', frame.width), dy = step('y', frame.height), arrows = function(d) { return d - Math.max(40, d * .22); }, beside = function(d) { return d - Math.max(24, d * .2); };
  const roomX = down ? beside(dx) : arrows(dx), roomY = down ? arrows(dy) : beside(dy);
  nodes.forEach(function(n) {
    const b = boxes.get(n.id);
    if (!b) return;
    const w = b.width, h = b.height;
    const wide = Math.min(roomX, 2 * Math.min(b.x - frame.x, frame.x + frame.width - b.x) - 12), high = Math.min(roomY, 2 * Math.min(b.y - frame.y, frame.y + frame.height - b.y) - 12);
    if (n.shapeType === 'decision' && (w / h > 2.6 || w / h < 1.15)) {
      for (let k = 72; k <= Math.min(high, 160); k += 4) {
        const to = Math.min(wide, k * 1.9), fit = to >= k * 1.15 ? fitLabel(n.label, to, k, { shape: 'diamond', min: b.label ? Math.max(11, b.label.fontSize) : 11 }) : null;
        if (fit) { b.width = to; b.height = k; b.label = fit; break; }
      }
    }
    if (n.shapeType === 'database') {
      const lines = b.label && b.label.lines ? b.label.lines.length : 1, px = b.label ? b.label.fontSize : 14, need = ${LID} + lines * px * 1.25 + 26;
      if (h < need && high >= need) b.height = need;
    }
    // A line that comes back lands on the outline, beside the middle.
    if (b.width !== w || b.height !== h) plan.routes.forEach(function(r) {
      if (!r || r.to !== n.id || !r.targetOffset) return;
      const x = r.targetOffset.x * b.width / w, y = r.targetOffset.y * b.height / h, last = r.waypoints && r.waypoints[r.waypoints.length - 1];
      if (last) { if (down) last.x += x - r.targetOffset.x; else last.y += y - r.targetOffset.y; }
      r.targetOffset = { x: x, y: y };
    });
  });
  const along = down ? 'y' : 'x', across = down ? 'x' : 'y', width = down ? 'width' : 'height', row = down ? dx : dy;
  const point = function(u, v) { return down ? { x: v, y: u } : { x: u, y: v }; };
  plan.routes.forEach(function(r) {
    const s = r && !r.back && boxes.get(r.from), t = r && boxes.get(r.to), way = (r && r.waypoints) || [];
    if (!s || !t || r.from === r.to || way.length < 2 || Math.abs(t[across] - s[across]) < 1) return;
    if (!plan.routes.some(function(o) { return o && o !== r && o.to === r.from && o.targetSide === r.sourceSide; })) return;
    // It leaves across the flow, on the side its end lies, and goes on in the gap between the rows it would have taken.
    const sign = t[across] > s[across] ? 1 : -1, gap = way.length > 2 ? way[1][across] : s[across] + sign * row / 2;
    if ((gap - s[across]) * sign <= s[width] / 2 + 6) return;
    const side = down ? (sign > 0 ? 'right' : 'left') : (sign > 0 ? 'bottom' : 'top');
    if (plan.routes.some(function(o) { return o && o !== r && ((o.from === r.from && o.sourceSide === side) || (o.to === r.from && o.targetSide === side && !o.targetOffset)); })) return;
    r.sourceSide = side;
    r.waypoints = [point(s[along], gap)].concat(way.length > 2 ? way.slice(2) : [point(way[0][along], gap), way[1]]);
  });
  return plan;
})`;

/** Page code `(nodes) => void`, after the import: words the lid of a database lies on go under it. */
export const UNDER_THE_LID_JS = `(function(nodes) {
  (nodes || []).forEach(function(n) {
    const it = n && n.item, words = it && it.data && it.data.labelText, body = it && it.children && it.children[0];
    if (!n || n.shapeType !== 'database' || !words || !words.bounds || !body || !body.bounds) return;
    const top = body.bounds.top + ${LID}, room = body.bounds.bottom - 4 - top;
    if (words.bounds.top < top + 1 && room >= words.bounds.height) words.position = new paper.Point(words.position.x, top + room / 2);
  });
})`;

/** Page statements around an import: \`run\` is the expression that imports, and its answer is the value. */
export const importInOrderJs = (run: string): string => `(function() {
    const bridge = app.diagramSystem && app.diagramSystem.mermaidBridge, B = bridge && bridge.constructor, plan = B && B.planFlowchartLayout;
    if (typeof plan === 'function' && typeof B.fitLabel === 'function') B.planFlowchartLayout = function(nodes, edges, frame) { return ${MERMAID_PLAN_JS}(plan.apply(this, arguments), nodes, edges, frame, B.fitLabel); };
    try { const r = ${run}; ${UNDER_THE_LID_JS}(r && r.nodes); return r; }
    finally { if (typeof plan === 'function') B.planFlowchartLayout = plan; }
  })()`;
