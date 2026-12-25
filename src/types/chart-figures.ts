/**
 * What a chart needs so that a person can read it, as page code: a loss that goes down, points in the order of their rows,
 * the names under them and the figures beside them. The studio draws the marks; it draws a loss as a gain, puts every point
 * without a number for x on the left axis, and writes no figures. The marks stay the studio's (animation, colours, layout of
 * the names under bars): each bar is only moved to its side of a zero line, and what is missing is written round them. The
 * studio is never handed a value below zero, so a studio that draws losses itself draws the same picture.
 *
 * An object: `rows(rows, x, y, type)` gives the rows with numbers for figures, or `error`; `dress(id, rows)` finishes a chart that
 * was made or changed, and gives what the reply has to say; `size(options)` gives the size of a chart of which nothing was said, from
 * the page; `lies(id)` gives its size, and a warning where it leaves the page or covers another chart.
 */
export const chartFiguresJs = (pageIsLight: string): string => `(() => {
  const cs = app.chartSystem, FONT = 'system-ui, sans-serif';
  const num = (v) => typeof v === 'number' ? v : typeof v === 'string' && v.trim() !== '' ? Number(v) : NaN;
  const write = (v) => v !== 0 && Math.abs(v) < 1e-4 ? String(v) : v.toLocaleString('en-US', { maximumFractionDigits: 6 });
  const wide = (ctx, size, words) => { ctx.font = '600 ' + size + 'px ' + FONT; return Math.max(0, ...words.map((w) => ctx.measureText(w).width)); };
  // Methods of a canvas context replaced while the studio draws; delete gives the real ones back.
  const during = (ctx, own, draw) => { Object.assign(ctx, own); try { draw(); } finally { for (const k of Object.keys(own)) delete ctx[k]; } };
  const studio = cs._renderChart && (cs._renderChart.studio || cs._renderChart);
  const inner = new WeakMap();

  // Names the studio would cut are written here, in room taken off the bars: beside flat ones, under upright ones.
  const drawBarsNamed = (ctx, type, time, c, f) => {
    const flat = c.orient === 'horizontal', g = f.written, size = g.size;
    studio.call(cs, ctx, type, time, { ...c, figures: null, bars: [], showGrid: false });
    // Without names the studio keeps 20 px beside flat bars and 8 under upright ones.
    const dx = flat ? g.room - 20 : 0, foot = flat ? 0 : g.room - 8 + (c.axisLabel ? size * 1.4 : 0), ends = [];
    ctx.save(); ctx.translate(dx, 0);
    during(ctx, { clearRect() {} }, () => drawBars(ctx, type, time, { ...c, width: c.width - dx, height: c.height - foot, showLabels: false, bgColor: null, borderWidth: 0, ...(flat ? {} : { axisLabel: null }) }, f, ends));
    ctx.restore();
    ctx.fillStyle = c.labelColor; ctx.font = size + 'px ' + FONT;
    ctx.textAlign = flat ? 'right' : 'center'; ctx.textBaseline = flat ? 'middle' : 'top';
    // On end or slanted: the last line nearest the next bar, each ending at the foot of its bar.
    if (g.turn) ends.forEach((at, i) => {
      ctx.save(); ctx.translate(at, c.height - foot - 8 + 4 + (g.turn < 1 ? size * 0.3 : 0)); ctx.rotate(-Math.PI / 2 * g.turn); ctx.textAlign = 'right'; ctx.textBaseline = 'middle';
      g.lines[i].forEach((l, k) => ctx.fillText(l, 0, (k - (g.lines[i].length - 1) / 2) * size * 1.15));
      ctx.restore();
    });
    else ends.forEach((at, i) => g.lines[i].forEach((l, k) => flat
      ? ctx.fillText(l, g.room - size * 0.4, at + (k - (g.lines[i].length - 1) / 2) * size * 1.15)
      : ctx.fillText(l, at, c.height - foot - 8 + 4 + k * size * 1.15)));
    if (!flat && c.axisLabel) { ctx.textBaseline = 'bottom'; ctx.fillText(c.axisLabel, c.width / 2, c.height - 2); }
  };

  const drawBars = (ctx, type, time, c, f, middles) => {
    const P = Object.getPrototypeOf(ctx), flat = c.orient === 'horizontal', ends = [], n = c.bars.length;
    const whole = (x, y, w, h) => x === 0 && y === 0 && w === c.width && h === c.height;
    let zero = null, from = Infinity, to = -Infinity;
    const bar = (x, y, w, h, r) => {
      const v = f.values[ends.length], down = v < 0;
      if (middles) middles.push(flat ? y + h / 2 : x + w / 2);
      const full = flat ? c.width - 10 - x : y + h - 10;
      const room = f.size ? f.room : 0, low = f.below ? room * 1.3 : 0;
      const k = Math.max(0.05, (full - room - low) / full), len = (flat ? w : h) * k;
      if (flat) {
        zero = x + low + full * k * f.below;
        from = Math.min(from, y); to = Math.max(to, y + h);
        P.roundRect.call(ctx, down ? zero - len : zero, y, len, h, down ? [r, 0, 0, r] : [0, r, r, 0]);
      } else {
        zero = y + h - low - full * k * f.below;
        from = Math.min(from, x); to = Math.max(to, x + w);
        P.roundRect.call(ctx, x, down ? zero : zero - len, w, len, down ? [0, 0, r, r] : [r, r, 0, 0]);
      }
      ends.push(flat ? [down ? zero - len : zero + len, y + h / 2] : [x + w / 2, down ? zero + len : zero - len]);
    };
    during(ctx, {
      roundRect(x, y, w, h, r) { if (ends.length >= n || whole(x, y, w, h)) return P.roundRect.call(ctx, x, y, w, h, r); bar(x, y, w, h, Math.max(...r)); },
      fillRect(x, y, w, h) { if (ends.length >= n || whole(x, y, w, h)) return P.fillRect.call(ctx, x, y, w, h); ctx.beginPath(); bar(x, y, w, h, 0); ctx.fill(); },
      // With losses the line the bars stand on is the zero line, drawn below; the studio's own at the foot would read as zero.
      stroke() { if (f.below && !ends.length && !ctx.getLineDash().length) return; P.stroke.call(ctx); },
    }, () => studio.call(cs, ctx, type, time, c));
    f.placed = ends.length;
    if (f.below && zero !== null) {
      ctx.strokeStyle = c.axisColor || '#334155'; ctx.lineWidth = Math.max(1, f.names / 16);
      ctx.beginPath();
      if (flat) { ctx.moveTo(zero, from - 5); ctx.lineTo(zero, to + 5); } else { ctx.moveTo(from - 5, zero); ctx.lineTo(to + 5, zero); }
      ctx.stroke();
    }
    if (!f.size) return;
    ctx.font = '600 ' + f.size + 'px ' + FONT; ctx.fillStyle = c.labelColor;
    ends.forEach((e, i) => {
      const down = f.values[i] < 0, gap = f.size * 0.25;
      ctx.textAlign = flat ? (down ? 'right' : 'left') : 'center';
      ctx.textBaseline = flat ? 'middle' : down ? 'top' : 'bottom';
      ctx.fillText(f.figures[i], e[0] + (flat ? (down ? -gap : gap) : 0), e[1] + (flat ? 0 : down ? gap : -gap));
    });
  };

  const drawPoints = (ctx, type, time, c, f) => {
    // The frame first (the studio's, with no marks), then the marks on a canvas of their own that leaves room for the words.
    studio.call(cs, ctx, type, time, { ...c, figures: null, points: [], showGrid: false });
    const w = c.width - f.left - f.right, h = c.height - f.top - f.foot;
    let sheet = inner.get(f);
    if (!sheet) { sheet = document.createElement('canvas'); sheet.width = Math.ceil(w); sheet.height = Math.ceil(h); inner.set(f, sheet); }
    const s = sheet.getContext('2d'), P = Object.getPrototypeOf(s), at = [], box = [];
    // The axis is drawn first: down the left side, then along the foot. With losses the foot of the axis and of the filled area is zero.
    const y0 = (y) => box.length > 1 && f.zero !== null && y >= box[1][1] - 0.01 ? box[1][1] - f.zero * (box[1][1] - box[0][1]) : y;
    const axis = (x, y) => { if (box.length < 3) box.push([x, y]); };
    during(s, {
      moveTo(x, y) { if (!s.getLineDash().length) axis(x, y); P.moveTo.call(s, x, y0(y)); },
      lineTo(x, y) { if (!s.getLineDash().length) axis(x, y); P.lineTo.call(s, x, y0(y)); },
      arc(x, y, r, a, b) { const own = type === 'scatter' ? r : Math.max(r, c.lineWidth * 1.4); at.push([x, y, own]); P.arc.call(s, x, y, own, a, b); },
    }, () => studio.call(cs, s, type, time, { ...c, figures: null, width: w, height: h, bgColor: null, borderWidth: 0, xLabel: null, yLabel: null }));
    ctx.drawImage(sheet, f.left, f.top);
    if (box.length < 3) return;
    const L = f.left + box[0][0], T = f.top + box[0][1], B = f.top + box[1][1], R = f.left + box[2][0];
    ctx.fillStyle = c.labelColor; ctx.textAlign = 'center'; ctx.textBaseline = 'top';
    ctx.font = f.names + 'px ' + FONT;
    let last = -Infinity;
    f.x.forEach((t) => {
      const x = L + t[0] * (R - L), lines = t.slice(1), half = Math.max(...lines.map((l) => ctx.measureText(l).width)) / 2;
      if (x - half < last && !f.few) return;
      lines.forEach((l, i) => ctx.fillText(l, x, B + f.names * (0.4 + 1.1 * i))); last = x + half + f.names * 0.4;
    });
    ctx.textAlign = 'right'; ctx.textBaseline = 'middle';
    f.y.forEach((t) => ctx.fillText(t[1], L - f.names * 0.4, B - t[0] * (B - T)));
    if (c.xLabel) { ctx.textAlign = 'center'; ctx.textBaseline = 'bottom'; ctx.fillText(c.xLabel, (L + R) / 2, c.height - 2); }
    if (c.yLabel) { ctx.save(); ctx.translate(f.names * 0.7, (T + B) / 2); ctx.rotate(-Math.PI / 2); ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(c.yLabel, 0, 0); ctx.restore(); }
    if (!f.size) return;
    ctx.font = '600 ' + f.size + 'px ' + FONT; ctx.textAlign = 'center';
    at.slice(0, f.figures.length).forEach((p, i) => {
      // Under a point that lies lower than its neighbours, where the line does not run; over all others.
      const y = f.top + p[1], ny = (j) => c.points[j] ? c.points[j].y : 0, me = c.points[i].y;
      const under = type !== 'scatter' && at.length > 1 && [i - 1, i + 1].every((j) => !c.points[j] || ny(j) > me) && y + p[2] + f.size * 1.5 < B;
      ctx.textBaseline = under ? 'top' : 'bottom';
      ctx.fillText(f.figures[i], f.left + p[0], y + (under ? 1 : -1) * (p[2] + f.size * 0.3));
    });
  };

  if (studio && !cs._renderChart.studio) {
    cs._renderChart = function (ctx, type, time, config) {
      const f = config && config.figures;
      if (!f) return studio.call(cs, ctx, type, time, config);
      return (type === 'bar' ? (f.written ? drawBarsNamed : drawBars) : drawPoints)(ctx, type, time, config, f);
    };
    cs._renderChart.studio = studio;
  }

  // Words broken at their spaces into lines of a width.
  const broken = (measure, words, width) => words.split(' ').reduce((l, part) => {
    const more = l.length ? l[l.length - 1] + ' ' + part : part;
    if (l.length && measure(more) > width) l.push(part); else l[Math.max(0, l.length - 1)] = more;
    return l;
  }, []);
  // The names of bars whose names would be cut by the studio: { size, room, lines, cut, turn }, or null where all are whole; turn 1 stands on end, 0.5 slants.
  const nameBars = (ctx, c, names, size, given) => {
    const flat = c.orient === 'horizontal', how = c.labelArrangement || 'auto', slot = c.barWidth + c.barGap, least = given ? size : Math.max(11, Math.round(size * 0.55));
    const w = (px, words) => { ctx.font = px + 'px ' + FONT; return Math.max(0, ...words.map((t) => ctx.measureText(t).width)); };
    // Cut at its end, with dots, so that its beginning is read. The studio cuts the beginning off.
    const short = (px, t, room, more) => { if (!more && w(px, [t]) <= room) return t; let k = t; while (k.length > 1 && w(px, [k + '…']) > room) k = k.slice(0, -1); return k.trimEnd() + '…'; };
    if (how === 'truncate' || c.showLabels === false) return null;
    if (flat && (how === 'slanted' || how === 'vertical')) return null;
    // Names in at most so many lines of a width, in the largest letters that do: broken at spaces, and a word that is too long for the
    // smallest letters is broken with a hyphen. What still does not fit is cut at its end.
    const set = (width, most, narrow) => {
      let px = size, lines = [], whole = false;
      for (; px >= least; px--) {
        lines = names.map((n) => broken((t) => w(px, [t]), n, narrow ? Math.min(width, narrow(px)) : width));
        whole = w(px, lines.flat()) <= width && lines.every((l) => l.length <= most(px));
        if (whole || px === least) break;
      }
      if (whole) return { px, lines, cut: [] };
      const parts = (word) => { const out = []; while (w(px, [word]) > width && word.length > 3) { let k = word.length - 1; while (k > 2 && w(px, [word.slice(0, k) + '-']) > width) k--; if (word.length - k < 2) k = word.length - 2; out.push(word.slice(0, k) + '-'); word = word.slice(k); } return out.concat(word); };
      const cut = [], fits = Math.max(1, most(px));
      lines = names.map((n, i) => {
        let l = n.split(' ').reduce((all, word) => { const p = parts(word), last = all[all.length - 1]; if (last !== undefined && w(px, [last + ' ' + p[0]]) <= width) { all[all.length - 1] = last + ' ' + p[0]; return all.concat(p.slice(1)); } return all.concat(p); }, []);
        if (l.length <= fits) return l;
        cut.push(n); l = l.slice(0, fits); l[fits - 1] = short(px, l[fits - 1], width, true);
        return l;
      });
      return { px, lines, cut };
    };
    // Up to so much of the height for names under upright bars, where the studio gives a quarter or a third.
    const deep = Math.max(120, c.height) * 0.4 - 10, onEnd = () => { const r = set(deep, (px) => Math.max(1, Math.floor(slot * 0.95 / (px * 1.15)))); return { size: r.px, lines: r.lines, cut: r.cut, turn: 1, room: Math.ceil(w(r.px, r.lines.flat()) + 12) }; };
    if (how === 'slanted' || how === 'vertical') {
      const take = how === 'slanted' ? 0.7071 : 1, room = Math.floor(Math.max(120, c.height) * (how === 'slanted' ? 0.25 : 0.35)) - 10;
      if (w(size, names) * take <= room) return null;
      if (how === 'vertical') return onEnd();
      // The first name must not run out over the left edge either.
      const r = set(Math.min(deep, (c.width - slot * names.length + c.barGap) / 2 + c.barWidth / 2) / take - size, () => 1);
      return r.lines.some((l) => l.length > 1) || r.cut.length ? onEnd() : { size: r.px, lines: r.lines, cut: [], turn: 0.5, room: Math.ceil(w(r.px, r.lines.flat()) * take + r.px + 12) };
    }
    // As the studio breaks a name in two: at the last space before its middle, and through the word where there is none.
    const halves = (t) => { if (t.length < 6) return [t]; const mid = Math.ceil(t.length / 2), at = t.lastIndexOf(' ', mid); return at > 0 ? [t.slice(0, at), t.slice(at + 1)] : null; };
    const wraps = how === 'wrap', own = wraps ? names.map(halves) : names.map((n) => [n]), most = w(size, own.flatMap((l) => l || []));
    if (!own.includes(null) && (flat ? w(size, names) + 10 <= 160 || (wraps && most + 6 <= 150) : most <= slot - 2 || (how === 'auto' && (most <= 60 || most + 10 <= Math.floor(Math.max(120, c.height) * 0.35))))) return null;
    const widest = flat ? c.width * 0.4 : slot * 0.95, high = flat ? slot * 0.95 : c.height * 0.3;
    // Wrapped as asked: as narrow as two lines let it be.
    const two = (px) => Math.max(...names.map((n) => { const p = n.split(' '); return Math.min(w(px, [n]), ...p.slice(1).map((_, i) => w(px, [p.slice(0, i + 1).join(' '), p.slice(i + 1).join(' ')]))); }));
    const r = set(widest, (px) => Math.max(1, Math.floor(high / (px * 1.15))), wraps && flat ? (px) => two(px) + 1 : null);
    // Many upright bars: their names stand on end, as the studio sets them, on as many lines as there is room for.
    if (!flat && how === 'auto' && (r.cut.length || r.lines.some((l, i) => l.join(' ') !== names[i]))) return onEnd();
    return { size: r.px, lines: r.lines, cut: r.cut, room: Math.ceil(flat ? w(r.px, r.lines.flat()) + r.px * 0.8 : Math.max(...r.lines.map((l) => l.length)) * r.px * 1.15 + 10) };
  };

  // Four to six round figures over a range, for an axis.
  const steps = (lo, hi) => {
    const raw = (hi - lo) / 5, p = Math.pow(10, Math.floor(Math.log10(raw))), step = [1, 2, 5, 10].find((m) => m * p >= raw) * p, out = [];
    for (let i = Math.ceil(lo / step - 1e-9); i * step <= hi + step * 1e-9; i++) out.push(Number((i * step).toPrecision(12)));
    return out;
  };

  return {
    rows(rows, x, y, type) {
      if (rows.length < 2 && (type === 'line' || type === 'area')) return { error: 'a ' + type + ' needs at least two rows; one figure is a bar, or text.' };
      for (let i = 0; i < rows.length; i++) {
        const v = rows[i] ? num(rows[i][y]) : NaN;
        if (!Number.isFinite(v)) return { error: 'row ' + (i + 1) + (rows[i] && rows[i][x] !== undefined ? ' (' + rows[i][x] + ')' : '') + ' has no number in ' + JSON.stringify(y) + ': it holds ' + JSON.stringify(rows[i] ? rows[i][y] : rows[i]) + '. Nothing was drawn, because it would stand as zero. Give a plain number, or leave the row out.' };
      }
      return { rows: rows.map((d) => ({ ...d, [y]: num(d[y]) })) };
    },
    // Only a chart of which neither the place nor the size was said fills the page. Two that were set side by side lay over each other.
    size(o) {
      const page = app.canvasSize || { width: 800, height: 600 }, w = page.width * 0.8;
      if (['x', 'y', 'width', 'height'].some((k) => Number.isFinite(o[k]))) return {};
      return { width: Math.round(w), height: Math.round(Math.min(page.height * 0.65, w * 1.2)) };
    },
    lies(id) {
      const c = cs.getChart(id), b = c.group && c.group.bounds, page = app.canvasSize, size = { width: c.renderConfig.width, height: c.renderConfig.height };
      if (!b || !page) return { size };
      const wrong = [
        b.left < -1 || b.top < -1 || b.right > page.width + 1 || b.bottom > page.height + 1 ? 'reaches over the edge of the page' : '',
        cs._charts && Array.from(cs._charts.values()).some((o) => o !== c && o.group && o.group.parent && o.group.bounds.intersects(b)) ? 'lies over another chart' : '',
      ].filter(Boolean);
      return { size, ...(wrong.length ? { warning: 'the chart ' + wrong.join(' and ') + ': give x and y (its middle), width and height.' } : {}) };
    },
    dress(id, rows) {
      const chart = cs.getChart(id), c = chart.renderConfig, o = chart.options, type = chart.type, ctx = chart.offCtx;
      const X = o.xField || 'x', Y = o.yField || 'y', values = rows.map((d) => d[Y]), n = rows.length;
      const light = (() => { try { return o.bgColor ? new paper.Color(o.bgColor).gray > 0.5 : ${pageIsLight}; } catch (e) { return true; } })();
      const names = Number(o.labelFontSize) || Math.max(12, Math.round(Math.min(c.width, c.height) * 0.05));
      const set = { labelColor: o.labelColor || c.labelColor || (light ? '#475569' : '#cbd5e1'), axisColor: o.axisColor || (light ? '#334155' : '#94a3b8') };
      for (const k of ['bgColor', 'borderRadius', 'borderWidth', 'borderColor', 'showGrid', 'gridColor', 'showLabels']) if (o[k] !== undefined && c[k] === undefined) set[k] = o[k];
      // A line or a point knows two ways to move, and stood still for any other word.
      if (o.animation && type !== 'bar') {
        const ways = type === 'scatter' ? ['entrance', 'pulse'] : ['progressive', 'wave'];
        set.animation = { ...o.animation, type: ways.includes(o.animation.type) ? o.animation.type : ways[0] };
      }
      let cut = [];
      const figures = values.map(write), f = { rows, values, figures, names, size: 0 };
      const fit = (space) => { let s = names; while (s >= 10 && wide(ctx, s, figures) > space) s--; return o.showValues === false || s < 10 ? 0 : s; };
      if (type === 'bar') {
        const up = Math.max(0, ...values), down = Math.max(0, ...values.map((v) => -v)), span = up + down || 1, flat = c.orient === 'horizontal';
        set.bars = c.bars.map((b, i) => ({ ...b, value: Math.abs(values[i]) / span, amplitude: b.amplitude ? Math.abs(values[i]) / span : 0 }));
        f.below = down / span;
        const g = nameBars(ctx, c, c.bars.map((b) => String(b.label)), c.labelFontSize || names, Number(o.labelFontSize) > 0);
        if (g) f.written = g;
        if (g && g.cut.length) cut = g.cut;
        f.size = flat ? Math.min(names, Math.floor((c.barWidth + c.barGap) * 0.8)) : fit((c.barWidth + c.barGap) * 0.95);
        if (o.showValues === false || f.size < 10) f.size = 0;
        f.room = flat ? wide(ctx, f.size || 10, figures) + f.size * 0.6 : f.size * 1.5;
      } else {
        const xs = rows.map((d) => d[X]), numbers = n > 1 && xs.every((v) => typeof v === 'number' && Number.isFinite(v)) && new Set(xs).size > 1;
        const crowd = type === 'scatter' && numbers;
        const x0 = Math.min(...(numbers ? xs : [0])), x1 = Math.max(...(numbers ? xs : [0])), nx = numbers ? (v) => 0.05 + 0.9 * (v - x0) / (x1 - x0) : (v, i) => (i + 0.5) / n;
        const words = xs.map((v, i) => String(v === undefined || v === null ? i + 1 : v));
        const slot = numbers ? (c.width - 40) * 0.9 / Math.max(1, n - 1) : (c.width - 40) / n;
        if (!crowd) f.size = fit(slot * 0.95);
        else if (rows.some((d) => d.label)) { f.size = f.names; f.figures = rows.map((d) => d.label ? String(d.label) : ''); }
        // A few long names are broken at their spaces and written smaller, so that all of them are there; of many, every so many is.
        const few = !numbers && n <= 12, lines = (w) => !few ? [w] : w.split(' ').reduce((l, part) => {
          const more = l.length ? l[l.length - 1] + ' ' + part : part;
          if (l.length && wide(ctx, f.names, [more]) > slot * 0.95) l.push(part); else l[Math.max(0, l.length - 1)] = more;
          return l;
        }, []);
        while (few && f.names > 11 && f.names > names * 0.55 && wide(ctx, f.names, words.flatMap(lines)) > slot * 0.95) f.names--;
        // An area is read from zero; a line may start nearer its lowest point, and its figures say where.
        let lo = Math.min(...values), hi = Math.max(...values);
        if (type === 'area') { lo = Math.min(0, lo); hi = Math.max(0, hi); }
        const air = (hi - lo || Math.abs(hi) || 1);
        if (type !== 'area' || lo < 0) lo -= air * (f.size ? 0.16 : 0.06);
        hi += air * 0.04;
        const ny = (v) => (v - lo) / (hi - lo);
        set.points = rows.map((d, i) => ({ ...(c.points[i] || {}), x: nx(xs[i], i), y: ny(values[i]), ...(type === 'scatter' ? { label: null } : {}) }));
        if (type === 'scatter' && !o.dotRadius) set.points.forEach((p, i) => { if (!rows[i].size) p.size = Math.max(5, Math.round(names * 0.4)); });
        if (type !== 'scatter' && !o.lineWidth) set.lineWidth = Math.max(2, Math.round(names / 7));
        else if (type === 'scatter') set.lineWidth = 0;
        f.few = few;
        f.zero = lo < 0 && hi > 0 ? ny(0) : null;
        // Years are written without the comma of a number, and there is none between two of them.
        const years = numbers && xs.every((v) => Number.isInteger(v) && v >= 1500 && v <= 2100);
        f.x = crowd ? steps(x0, x1).filter((v) => !years || Number.isInteger(v)).map((v) => [nx(v), years ? String(v) : write(v)]) : words.map((w, i) => [nx(xs[i], i), ...lines(w)]);
        f.y = f.size && !crowd ? [] : steps(lo, hi).map((v) => [ny(v), write(v)]);
        const label = f.names * 1.3;
        f.left = Math.max(0, wide(ctx, f.names, f.y.map((t) => t[1])) + f.names * 0.8 + (o.yLabel ? label : 0) - 30, wide(ctx, f.names, f.x[0].slice(1)) / 2 - 30);
        f.right = Math.max(0, wide(ctx, f.names, f.x[f.x.length - 1].slice(1)) / 2 - 10);
        f.foot = Math.max(0, f.names * (0.6 + 1.1 * Math.max(...f.x.map((t) => t.length - 1))) + (o.xLabel ? label : 0) - 30);
        f.top = f.size * 1.6;
      }
      cs.reconfigure(id, { ...set, figures: f });
      // What the chart is made from goes with its item, through a step of the history and into a file.
      if (chart.group && chart.group.data) {
        chart.group.data.ppChart = JSON.parse(JSON.stringify({ id, type, options: o, rows, width: c.width, height: c.height }));
        chart.ppKept = JSON.stringify(chart.group.data.ppChart);
      }
      // A loss is put below the line while the studio draws its bar. Where that did not happen it stands as a gain, and the chart must not stay.
      if (f.below && f.placed !== n) return { failed: 'this studio draws its bars in a way that would show a loss as a gain, so the chart was not made. Draw it as a line, which goes below zero.' };
      const said = cut.length ? { nameWarning: 'there is no room for the whole of ' + cut.slice(0, 4).map((n) => JSON.stringify(n)).join(', ') + (cut.length > 4 ? ' and ' + (cut.length - 4) + ' more' : '') + ': give shorter names, a larger chart, a smaller labelFontSize' + (c.orient === 'horizontal' ? '.' : ', or orient "horizontal".') } : {};
      return f.size || o.showValues === false || f.y ? said : { ...said, note: 'the bars stand too close for a figure at each: give fewer rows, a wider chart, or orient "horizontal".' };
    },
  };
})()`;
