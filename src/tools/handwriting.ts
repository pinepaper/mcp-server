/**
 * HANDWRITING KNOWS THE KEYBOARD'S LETTERS ONLY.
 *
 * The studio's pen skips a letter it has no strokes for: "Señor Müller, café" was written "Seor Mller, caf" under a success. An accent is
 * a stroke or two over a letter it does have, so those are put together here; what cannot be put together is named and nothing is drawn.
 */

/** Page code `(text) => { text, missing, left }`: teaches the pen the accented letters of the text. `missing` are letters, `left` are signs. */
export const HANDWRITING_LETTERS_JS: string = `(function(text) {
  const pen = app.cursiveFont, same = { '\\u2018': "'", '\\u2019': "'", '\\u201c': '"', '\\u201d': '"', '\\u2013': '-', '\\u2014': '-', '\\u2026': '...', '\\u00a0': ' ' };
  let out = String(text).normalize('NFC').replace(/[\\u2018\\u2019\\u201c\\u201d\\u2013\\u2014\\u2026\\u00a0]/g, function(c) { return same[c]; });
  if (!pen || typeof pen.hasGlyph !== 'function' || typeof pen.registerGlyph !== 'function' || !pen._glyphs) return { text: out, missing: [], left: [] };
  const dot = function(x, y) { return [[x - 1, y + 1], [x - 1, y - 1], [x + 1, y - 1], [x + 1, y + 1], [x - 1, y + 1]]; };
  // Strokes over the middle of a letter, 0 being just above it, or just below its foot.
  const over = {
    '\\u0300': [[[-4, -7], [2, 0]]], '\\u0301': [[[-2, 0], [4, -7]]], '\\u0302': [[[-5, 0], [0, -6], [5, 0]]], '\\u030c': [[[-5, -6], [0, 0], [5, -6]]],
    '\\u0303': [[[-7, -1], [-3.5, -4], [0, -2.5], [3.5, -1], [7, -4]]], '\\u0304': [[[-5, -2], [5, -2]]], '\\u0306': [[[-5, -5], [-3, -1], [0, 0], [3, -1], [5, -5]]],
    '\\u0307': [dot(0, -2)], '\\u0308': [dot(-4.5, -2), dot(4.5, -2)], '\\u030a': [[[0, 0], [-3, -3], [0, -6], [3, -3], [0, 0]]], '\\u030b': [[[-5, 0], [-1, -7]], [[1, 0], [5, -7]]],
    '\\u0309': [[[-2, -6], [0, -8], [2, -6], [0, -3], [0, 0]]],
  };
  const under = { '\\u0327': [[[0, 0], [-1, 4], [3, 6], [2, 9], [-3, 9]]], '\\u0328': [[[1, 0], [-2, 4], [-1, 8], [3, 8]]], '\\u0326': [[[1, 3], [-1, 9]]], '\\u0323': [dot(0, 7)] };
  // A horn, as of the Vietnamese o and u, stands at the shoulder of the letter.
  const beside = { '\\u031b': [[[2, 4], [7, 1], [8, -4]]] };
  // Letters with a bar, without their dot or grown out of two: [letters, stroke in parts of the first letter's own box].
  const made = { '\\u00f8': ['o', [-.05, 1.12, .7, -.12]], '\\u00d8': ['O', [0, 1.06, .95, -.06]], '\\u0142': ['l', [-.05, .62, .95, .36]], '\\u0141': ['L', [.08, .62, .6, .4]],
    '\\u0111': ['d', [.55, .24, 1.05, .24]], '\\u0110': ['D', [-.02, .5, .45, .5]], '\\u0131': ['i'], '\\u00f0': ['d', [.45, .34, 1.05, .16]], '\\u00d0': ['D', [-.02, .5, .45, .5]], '\\u0127': ['h', [-.05, .24, .75, .24]], '\\u0126': ['H', [-.05, .28, 1, .28]], '\\u00e6': ['ae', .55], '\\u0153': ['oe', .62], '\\u00c6': ['AE', .55], '\\u0152': ['OE', .7] };
  const sharp = { advance: 23, strokes: [{ waypoints: [[0, 0], [3, -14], [6, -28], [10, -36], [15, -37], [18, -33], [16, -27], [11, -22], [16, -19], [19, -13], [17, -5], [12, 0], [8, -1]] }] };
  const size = function(strokes) { let a = Infinity, b = -Infinity, c = Infinity, d = -Infinity; strokes.forEach(function(s) { s.waypoints.forEach(function(p) { a = Math.min(a, p[0]); b = Math.max(b, p[0]); c = Math.min(c, p[1]); d = Math.max(d, p[1]); }); }); return { mid: (a + b) / 2, left: a, right: b, top: c, foot: d, reach: Math.max(b - a, d - c) }; };
  const missing = [], left = [];
  Array.from(new Set(Array.from(out))).forEach(function(ch) {
    if (/\\s/.test(ch) || pen.hasGlyph(ch) || (ch.length === 1 && pen.hasGlyph(ch.toLowerCase()) && ch.toLowerCase() !== ch && !/[^\\x00-\\x7f]/.test(ch))) return;
    const how = made[ch], first = how && pen._glyphs[how[0][0]], next = how && how[0][1] && pen._glyphs[how[0][1]];
    if (ch === '\\u00df' || ch === '\\u1e9e') { pen.registerGlyph(ch, sharp); return; }
    if (first && (!how[0][1] || next)) {
      const b = size(first.strokes), plain = first.strokes.map(function(s) { return { waypoints: s.waypoints }; }), at = how[1];
      if (next) pen.registerGlyph(ch, { advance: first.advance * at + next.advance, strokes: plain.concat(next.strokes.map(function(s) { return { waypoints: s.waypoints.map(function(p) { return [p[0] + first.advance * at, p[1]]; }) }; })) });
      else pen.registerGlyph(ch, { advance: first.advance, strokes: at ? plain.concat([{ waypoints: [[b.left + (b.right - b.left) * at[0], b.top + (b.foot - b.top) * at[1]], [b.left + (b.right - b.left) * at[2], b.top + (b.foot - b.top) * at[3]]] }]) : plain.filter(function(s) { return size([s]).reach >= 3; }) });
      return;
    }
    const turned = { '\\u00bf': '?', '\\u00a1': '!' }[ch], parts = Array.from(ch.normalize('NFD'));
    const base = pen._glyphs[turned || parts[0]];
    const marks = parts.slice(1);
    if (base && turned) {
      const b = size(base.strokes);
      pen.registerGlyph(ch, { advance: base.advance, strokes: base.strokes.map(function(s) { return { waypoints: s.waypoints.map(function(p) { return [b.left + b.right - p[0], b.top + b.foot - p[1] + 10]; }) }; }) });
    } else if (base && marks.length && marks.every(function(m) { return over[m] || under[m] || beside[m]; })) {
      const above = marks.some(function(m) { return over[m]; });
      // An accent takes the place of the dot of an i or a j.
      const strokes = base.strokes.filter(function(s) { return !(above && base.strokes.length > 1 && size([s]).reach < 3); }), b = size(strokes);
      let lift = 0;
      const more = [];
      marks.forEach(function(m) {
        (over[m] || under[m] || beside[m]).forEach(function(s) { more.push({ waypoints: s.map(function(p) { return over[m] ? [b.mid + p[0], b.top - 6 - lift + p[1]] : beside[m] ? [b.mid + p[0], b.top + p[1]] : [b.mid + p[0], Math.max(0, Math.min(b.foot, 4)) + 1 + p[1]]; }) }); });
        if (over[m]) lift += 9;
      });
      pen.registerGlyph(ch, { advance: base.advance, strokes: strokes.map(function(s) { return { waypoints: s.waypoints }; }).concat(more) });
    } else (/[\\p{L}\\p{N}]/u.test(ch) ? missing : left).push(ch);
  });
  return { text: out, missing: missing, left: left };
})`;
