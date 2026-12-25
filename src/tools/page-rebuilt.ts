/**
 * WHEN THE STUDIO BUILDS THE PAGE ANEW.
 *
 * An undo, a redo and an opened file make every item again. What the studio kept beside the items still points at the old ones: a button
 * no longer knows its words, a chart draws into a picture that is nowhere. The items carry enough to find each other again, and that is
 * done here, for every tool that needs it. A studio that finds them itself is left as it is.
 *
 * The lines of a diagram are here too: the studio draws them anew when it builds the page, and not when a box is moved or taken away.
 */

/** Page code `(item) => { words, shape, diagram } | null`: the words written on a shape and the shape under them, for a labelled item and for a diagram shape. */
export const LABEL_JS: string = `(function(it) {
  const d = it && it.data, kids = Array.from((it && it.children) || []), on = function(k) { return !!k && (!kids.length || k.parent === it); }, text = function(k) { return 'content' in k; };
  if (!d) return null;
  if (d.hasLabel) {
    if (!on(d.labelItem)) {
      const mark = function(m) { return kids.find(function(k) { return k.data && k.data[m]; }); };
      const words = mark('isLabel') || kids.find(text);
      if (!words) return null;
      const box = mark('isLabelBackground'), shape = kids.find(function(k) { return k !== words && k !== box; }) || box || null;
      [['labelItem', words], ['labelBackground', box || (d.labelConfig && d.labelConfig.backgroundColor ? shape : null)], ['shapeItem', shape]].forEach(function(l) { Object.defineProperty(d, l[0], { value: l[1], enumerable: false, writable: true, configurable: true }); });
    }
    return { words: d.labelItem, shape: d.shapeItem || null, diagram: !!d.diagramShape };
  }
  if (!d.diagramShape) return null;
  const words = kids.find(text), rest = kids.filter(function(k) { return !text(k); });
  return words ? { words: words, shape: rest.length === 1 ? rest[0] : null, diagram: true } : null;
})`;

/**
 * Page code `(chartId, figures) => { chart } | { error }`: a chart with the group and the picture that are on the page. Its rows and options
 * are written on its item (`ppChart`), so a step of the history and an opened file bring them back with it, and the chart is made from them
 * again. `figures` gives the tool that dresses a chart, and is asked for only then; null leaves the picture as it is.
 */
export const CHART_JS: string = `(function(id, figures) {
  const cs = app.chartSystem, chart = cs.getChart(id), reg = app.itemRegistry, rows = reg && typeof reg.getAll === 'function' ? reg.getAll() : [];
  const idOf = function(it) { return (it && it.data && (it.data.registryId || it.data.id)) || null; }, here = function(it) { return !!it && (!it.isInserted || it.isInserted()); };
  const kept = function(it) { return (it && it.data && it.data.ppChart) || null; }, mine = chart && chart.group ? idOf(chart.group) : null;
  const ours = rows.filter(function(e) { return e && here(e.item) && (kept(e.item) ? kept(e.item).id === id : mine && /Chart$/.test(String(e.type)) && idOf(e.item) === mine); });
  const row = ours.find(function(e) { return idOf(e.item) === mine; }) || ours[0], live = !!chart && (!chart.group || here(chart.group));
  if (!row && !live) return { error: chart
    ? 'chart ' + id + ' is no longer on the page: it was deleted, or a step of the history took it off. Make it again with action "create".'
    : 'Chart not found: ' + id + '. A chart that was saved without its rows is a picture and answers to no chartId: delete its item (pinepaper_get_items lists it) and make it again with action "create".' };
  const k = row && kept(row.item);
  if (live && (!k || chart.ppKept === undefined || chart.ppKept === JSON.stringify(k))) return { chart: chart };
  const item = row.item, kids = Array.from(item.children || []), raster = kids.find(function(c) { return c.className === 'Raster'; });
  if (!raster || (!chart && !k)) return { error: 'chart ' + id + ' stands on the page as something else than a chart now (item ' + idOf(item) + '). Delete that item and make the chart again with action "create".' };
  const one = chart || { id: id, type: k.type };
  one.group = item; one.raster = raster; one.titleText = kids.find(function(c) { return 'content' in c; }) || null;
  if (!k) return { chart: one };
  const config = figures && typeof cs._buildRenderConfig === 'function' ? cs._buildRenderConfig(k.type, k.rows, k.options, k.width, k.height) : null;
  if (figures && !config) return { error: 'chart ' + id + ' cannot be drawn again on this studio. Delete its item (' + idOf(item) + ') and make it again with action "create".' };
  if (!config) { cs._charts.set(id, one); return { chart: one }; }
  if (!one.offCtx || one.offscreen.width !== k.width || one.offscreen.height !== k.height) {
    one.offscreen = document.createElement('canvas'); one.offscreen.width = k.width; one.offscreen.height = k.height; one.offCtx = one.offscreen.getContext('2d');
  }
  Object.assign(one, { type: k.type, options: Object.assign({}, k.options), renderConfig: config, animation: k.options.animation || null });
  cs._charts.set(id, one);
  if (one.animation && !cs._callbackId && typeof cs._startAnimationLoop === 'function') cs._startAnimationLoop();
  figures().dress(id, k.rows);
  return { chart: one };
})`;

/**
 * Page code, run once a connector is there: from then on every step of the history first draws the lines of the diagram to where their
 * shapes stand, and takes away the lines of a shape that is gone. At that one place it holds for every tool, and once for a batch.
 */
export const CONNECTORS_FOLLOW_JS: string = `(() => {
  const hm = app.historyManager;
  const follow = () => {
    const ds = app._initialized && app._initialized.has('diagramSystem') ? app.diagramSystem : null, cm = ds && ds.connectorManager, reg = app.itemRegistry;
    if (!cm || !Array.isArray(cm.connectors) || !cm.connectors.length) return;
    const idOf = (it) => (it && it.data && (it.data.registryId || it.data.id)) || null, there = (it) => !!it && (!it.isInserted || it.isInserted());
    // Off the page, and it or what held it is no longer known. Off the page alone is not gone: the studio lifts what stands still out while a film plays.
    const gone = (it) => { if (!it) return true; if (there(it)) return false; for (let n = it; n; n = n.parent) if (idOf(n) && !reg.get(idOf(n))) return true; return false; };
    // A shape that was given words is inside a group now, and the group has its id.
    cm.connectors.forEach((c) => [c.sourceItem, c.targetItem].forEach((it) => { const g = it && !idOf(it) && it.data && it.data.parentGroup; if (g && g.data && g.data.hasLabel && cm.rebindItem) cm.rebindItem(it, g); }));
    cm.connectors.filter((c) => gone(c.sourceItem) || gone(c.targetItem)).forEach((c) => cm.removeConnector(c));
    // A new item that took a shape's place has the line and not the port, and the line was lost with the next step back.
    cm.connectors.forEach((c) => [[c.sourceItem, c.sourcePortData], [c.targetItem, c.targetPortData]].forEach((e) => {
      const d = e[1] && e[0] && e[0].data;
      if (d && !(d.ports || []).some((p) => p && p.id === e[1].id)) { d.ports = (d.ports || []).concat(e[1]); d.hasPorts = true; }
    }));
    // The side of a shape a line leaves by, and whether the other shape lies behind it: the line would run back through the shape.
    const other = { left: 'right', right: 'left', top: 'bottom', bottom: 'top' };
    const behind = (it, port, to) => {
      const b = it && it.bounds, o = to && to.bounds && to.bounds.center, side = String(port && port.position);
      if (!b || !o || it === to) return '';
      return side.split('-').filter((p) => p === 'left' ? o.x > b.right : p === 'right' ? o.x < b.left : p === 'top' ? o.y > b.bottom : p === 'bottom' ? o.y < b.top : false).join('-');
    };
    const at = (c) => { const s = c.sourcePosition, t = c.targetPosition; return { s: { x: s.x, y: s.y }, t: { x: t.x, y: t.y }, corners: JSON.stringify(c.waypoints || []), sb: behind(c.sourceItem, c.sourcePortData, c.targetItem), tb: behind(c.targetItem, c.targetPortData, c.sourceItem) }; };
    const turn = (c, item, port, was, now) => {
      if (!now || now === was || !ds.portManager || typeof ds.portManager.getPort !== 'function') return;
      const next = ds.portManager.getPort(c[item], String(c[port].position).split('-').map((p) => now.split('-').includes(p) ? other[p] : p).join('-'));
      if (next) c[port] = next;
    };
    const straight = [], bent = [];
    cm.connectors.forEach((c) => {
      const was = c.__ppAt, now = at(c);
      c.__ppAt = now;
      if (!was) return;
      const from = { x: now.s.x - was.s.x, y: now.s.y - was.s.y }, to = { x: now.t.x - was.t.x, y: now.t.y - was.t.y };
      if (Math.max(Math.abs(from.x), Math.abs(from.y), Math.abs(to.x), Math.abs(to.y)) < 0.01) return;
      if ((c.waypoints || []).length && was.corners === now.corners) {
        // The corners of a laid out line are fixed places on the page: they go along with both ends, or are found anew.
        if (Math.abs(from.x - to.x) < 0.01 && Math.abs(from.y - to.y) < 0.01) c.waypoints = c.waypoints.map((w) => ({ x: w.x + from.x, y: w.y + from.y }));
        else {
          const w = c.waypoints[0], len = Math.hypot(was.t.x - was.s.x, was.t.y - was.s.y) || 1;
          (c.waypoints.length === 1 && Math.abs((was.t.x - was.s.x) * (w.y - was.s.y) - (was.t.y - was.s.y) * (w.x - was.s.x)) / len < 1 ? straight : bent).push(c);
          c.waypoints = [];
        }
      }
      turn(c, 'sourceItem', 'sourcePortData', was.sb, now.sb);
      turn(c, 'targetItem', 'targetPortData', was.tb, now.tb);
      c.refresh();
      c.__ppAt = at(c);
    });
    const le = ds.layoutEngine;
    if (le && typeof le._rerouteConnectors === 'function') [[straight, true], [bent, false]].forEach((g) => {
      if (!g[0].length) return;
      le._connectorsAmong = () => g[0];
      try { le._rerouteConnectors(Array.from(new Set(cm.connectors.flatMap((c) => [c.sourceItem, c.targetItem]))), null, { _straight: g[1] }); } finally { delete le._connectorsAmong; }
      g[0].forEach((c) => { c.__ppAt = at(c); });
    });
  };
  // Where the step is taken, not where it is asked for: the studio holds back what a call asks, and takes one step at its end.
  if (hm && typeof hm.captureSnapshot === 'function' && !hm.captureSnapshot.ppFollows) {
    const take = hm.captureSnapshot;
    hm.captureSnapshot = function() { try { follow(); } catch (e) { console.warn('connectors:', e && e.message); } return take.apply(this, arguments); };
    hm.captureSnapshot.ppFollows = true;
  }
  try { follow(); } catch (e) { /* the lines stay as the studio drew them */ }
})()`;

/** Page code: everything above for the whole page, right after it was built anew. `figures`: the code of the tool that dresses a chart. */
export const pageRebuiltJs = (figures: () => string): string => `(() => {
  const all = app.itemRegistry && typeof app.itemRegistry.getAll === 'function' ? app.itemRegistry.getAll() : [];
  all.forEach((e) => { try { ${LABEL_JS}(e && e.item); } catch (x) { /* found when it is changed */ } });
  const cs = app._initialized && app._initialized.has('chartSystem') ? app.chartSystem : null, ids = new Set(cs && cs._charts ? cs._charts.keys() : []);
  all.forEach((e) => { const k = e && e.item && e.item.data && e.item.data.ppChart; if (k && k.id) ids.add(k.id); });
  if (ids.size && app.chartSystem) {
    let made = null;
    const figures = () => made || (made = ${figures()});
    ids.forEach((id) => { try { ${CHART_JS}(id, figures); } catch (x) { console.warn('chart:', x && x.message); } });
  }
  ${CONNECTORS_FOLLOW_JS};
})()`;
