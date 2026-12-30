/**
 * The small helpers a drawing may use, as source text that runs beside it in the sealed worker (sandbox.ts).
 *
 * They are the lines every drawing was writing for itself (easing, boxes, glows, an outlined title, the bend of a knee),
 * so a drawing is shorter without being less free: each one is optional, a drawing may define its own of the same name,
 * and everything else is plain Canvas 2D. `cx` is the context of the frame being drawn.
 */
export const KIT_NAMES = [
  'TAU', 'clamp', 'lerp', 'prog', 'smooth', 'out', 'back', 'wrap', 'rnd', 'ik',
  'line', 'poly', 'disc', 'oval', 'box', 'glow', 'grad', 'at', 'say', 'art', 'shader',
] as const;

export const KIT_SOURCE = String.raw`
const TAU = Math.PI * 2;
const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const lerp = (a, b, u) => a + (b - a) * u;
const prog = (t, a, b) => clamp((t - a) / (b - a || 1e-9));
const smooth = (u) => { u = clamp(u); return u * u * (3 - 2 * u); };
const out = (u) => 1 - Math.pow(1 - clamp(u), 3);
const back = (u, k = 1.9) => { u = clamp(u) - 1; return 1 + (k + 1) * u * u * u + k * u * u; };
const wrap = (v, m) => ((v % m) + m) % m;
const rnd = (a = 1, b) => (b === undefined ? random() * a : a + random() * (b - a));
const ik = (a, b, l1, l2, dir = 1) => {
  const dx = b[0] - a[0], dy = b[1] - a[1], d = clamp(Math.hypot(dx, dy), Math.abs(l1 - l2) + .01, l1 + l2 - .01);
  const g = Math.atan2(dy, dx) + dir * Math.acos(clamp((l1 * l1 + d * d - l2 * l2) / (2 * l1 * d), -1, 1));
  return [a[0] + Math.cos(g) * l1, a[1] + Math.sin(g) * l1];
};
const trace = (pts, closed, soft) => {
  cx.beginPath();
  const n = pts.length;
  if (!soft || n < 3) pts.forEach((p, i) => (i ? cx.lineTo(p[0], p[1]) : cx.moveTo(p[0], p[1])));
  else {
    const P = (i) => (closed ? pts[(i + n) % n] : pts[clamp(i, 0, n - 1)]);
    cx.moveTo(pts[0][0], pts[0][1]);
    for (let i = 0; i < (closed ? n : n - 1); i++) {
      const a = P(i - 1), b = P(i), c = P(i + 1), d = P(i + 2);
      cx.bezierCurveTo(b[0] + (c[0] - a[0]) / 6, b[1] + (c[1] - a[1]) / 6, c[0] - (d[0] - b[0]) / 6, c[1] - (d[1] - b[1]) / 6, c[0], c[1]);
    }
  }
  if (closed) cx.closePath();
};
const stroke = (w, c) => { cx.lineWidth = w; cx.strokeStyle = c; cx.lineCap = cx.lineJoin = 'round'; cx.stroke(); };
const paint = (fill, edge, w) => { if (edge) stroke(w * 2, edge); if (fill) { cx.fillStyle = fill; cx.fill(); } };
const line = (pts, w, color, soft) => { trace(pts, false, soft); stroke(w, color); };
const poly = (pts, fill, soft, edge, w = 4) => { trace(pts, true, soft); paint(fill, edge, w); };
const disc = (x, y, r, fill, edge, w = 4) => { cx.beginPath(); cx.arc(x, y, Math.max(0, r), 0, TAU); paint(fill, edge, w); };
const oval = (x, y, rx, ry, fill, rot = 0, edge, w = 4) => { cx.beginPath(); cx.ellipse(x, y, Math.max(0, rx), Math.max(0, ry), rot, 0, TAU); paint(fill, edge, w); };
const box = (x, y, w, h, r, fill, edge, ew = 4) => { cx.beginPath(); cx.roundRect(x, y, w, h, Array.isArray(r) ? r : Math.max(0, r || 0)); paint(fill, edge, ew); };
const glow = (x, y, r, rgb, a = .6) => {
  const g = cx.createRadialGradient(x, y, 0, x, y, r);
  g.addColorStop(0, 'rgba(' + rgb + ',' + a + ')'); g.addColorStop(1, 'rgba(' + rgb + ',0)');
  cx.fillStyle = g; cx.fillRect(x - r, y - r, r * 2, r * 2);
};
const grad = (x0, y0, x1, y1, ...stops) => {
  const g = cx.createLinearGradient(x0, y0, x1, y1);
  // Also as place, colour, place, colour, the way addColorStop takes them.
  if (stops.length > 1 && stops.length % 2 === 0 && stops.every((s, i) => (typeof s === 'number') === (i % 2 === 0))) stops = stops.flatMap((s, i) => (i % 2 ? [] : [[s, stops[i + 1]]]));
  stops.forEach((s, i) => (Array.isArray(s) ? g.addColorStop(s[0], s[1]) : g.addColorStop(stops.length > 1 ? i / (stops.length - 1) : 0, s)));
  return g;
};
const at = (x, y, rot, scale, fn) => {
  // Left out: the scale (at(x,y,rot,fn)), or both. A lone 1 or a pair is a scale: nothing is turned by exactly one radian.
  if (typeof rot === 'function') { fn = rot; rot = 0; scale = 1; }
  else if (typeof scale === 'function') { fn = scale; scale = 1; if (Array.isArray(rot) || rot === 1) { scale = rot; rot = 0; } }
  const s = Array.isArray(scale) ? scale : [scale, scale];
  if (!s[0] || !s[1]) return;
  cx.save(); cx.translate(x, y); cx.rotate(rot); cx.scale(s[0], s[1]);
  try { fn(); } finally { cx.restore(); }
};
const say = (text, x, y, size, color, o = {}) => {
  const k = o.scale === undefined ? 1 : o.scale, a = o.alpha === undefined ? 1 : o.alpha;
  if (k <= 0 || a <= 0) return 0;
  cx.save();
  cx.translate(x, y); cx.rotate(o.rot || 0);
  const size0 = size, lines = String(text).split('\n'), face = o.font || 'Poppins', weight = o.weight || '', style = o.italic ? 'italic' : (o.style || '');
  const set = (s) => { cx.font = ((style ? style + ' ' : '') + weight + ' ' + s + 'px "' + face + '"').trim(); cx.letterSpacing = (o.space || 0) * s / size0 + 'px'; };
  set(size);
  let wide = Math.max(...lines.map((l) => cx.measureText(l).width));
  const align = o.align || 'center', room = (align === 'center' ? Math.min(x, frame.width - x) * 2 : align === 'left' ? frame.width - x : x) - frame.width * .08;
  if (o.fit !== false && x > 0 && x < frame.width && wide > room && room > 0) { size *= room / wide; set(size); wide = room; }
  cx.scale(k, k);
  cx.globalAlpha *= a; cx.textAlign = align; cx.textBaseline = 'middle'; cx.lineJoin = 'round';
  const lead = size * (o.lead || 1), w = o.edgeWidth === undefined ? size * .14 : o.edgeWidth, drop = o.drop === undefined ? 0 : o.drop === true ? size * .07 : o.drop;
  lines.forEach((l, i) => {
    const ly = (i - (lines.length - 1) / 2) * lead;
    if (drop) { cx.fillStyle = cx.strokeStyle = o.dropColor || o.edge || 'rgba(0,0,0,.45)'; if (o.edge) { cx.lineWidth = w; cx.strokeText(l, drop, ly + drop); } cx.fillText(l, drop, ly + drop); }
    if (o.edge) { cx.strokeStyle = o.edge; cx.lineWidth = w; cx.strokeText(l, 0, ly); }
    if (o.glow) { cx.shadowColor = o.glow; cx.shadowBlur = size * .35; }
    cx.fillStyle = color; cx.fillText(l, 0, ly); cx.shadowBlur = 0;
  });
  cx.restore();
  return wide * k;
};
// A picture drawn with the same helpers, for a shader to wear: a label, a face, a pattern.
const art = (w, h, fn) => {
  const c = new OffscreenCanvas(w, h), was = [cx, frame];
  cx = c.getContext('2d'); frame = { ...frame, width: w, height: h };
  if (typeof hearFonts === 'function') hearFonts(cx);
  try { fn(cx, w, h); } finally { [cx, frame] = was; }
  return c;
};
// The most pixels a shader is given to smooth its edges with.
const SMOOTH_PIXELS = 3840 * 2160;
const SOFT_LONG_PIXELS = 1280 * 720;
// A shader over a box of the frame. One 3D context serves the whole drawing; without one, every shader answers false.
let gl3d;
const three = () => {
  if (gl3d !== undefined) return gl3d;
  const c = new OffscreenCanvas(1, 1), gl = c.getContext('webgl2', { premultipliedAlpha: false, antialias: true });
  return gl3d = gl ? { c, gl } : null;
};
const shader = (src) => {
  const g = three();
  if (!g) return () => false;
  const gl = g.gl, body = String(src).replace(/^\s*#version[^\n]*\n/, '').replace(/^\s*precision\s[^;]*;/m, '').replace(/^\s*uniform\s+\w+\s+(iTime|iResolution)\s*;/gm, '');
  const head = '#version 300 es\nprecision highp float; precision highp int; uniform vec3 iResolution; uniform float iTime; ';
  const whole = /\bvoid\s+main\s*\(/.test(body) ? head + '\n#line 1\n' + body : head + 'out vec4 pp_out;\n#line 1\n' + body + '\nvoid main() { vec4 c = vec4(0., 0., 0., 1.); mainImage(c, gl_FragCoord.xy); pp_out = c; }';
  const part = (kind, text) => {
    const s = gl.createShader(kind); gl.shaderSource(s, text); gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) { if (gl.isContextLost()) return null; throw new Error('the shader does not compile: ' + String(gl.getShaderInfoLog(s)).replace(/\0/g, '').trim().slice(0, 260)); }
    return s;
  };
  const v = part(gl.VERTEX_SHADER, '#version 300 es\nvoid main() { vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2); gl_Position = vec4(p * 2. - 1., 0., 1.); }'), f = v && part(gl.FRAGMENT_SHADER, whole);
  if (!f) return () => false;
  const p = gl.createProgram(); gl.attachShader(p, v); gl.attachShader(p, f); gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error('the shader does not link: ' + String(gl.getProgramInfoLog(p)).trim().slice(0, 260));
  const kinds = {}, places = {}, units = {}, worn = {};
  for (let i = 0, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i < n; i++) { const u = gl.getActiveUniform(p, i), name = u.name.replace(/\[0\]$/, ''); kinds[name] = u.type; places[name] = gl.getUniformLocation(p, u.name); if (u.type === gl.SAMPLER_2D) units[name] = Object.keys(units).length; }
  const put = (name, value) => {
    const at = places[name], k = kinds[name];
    if (!at) return;
    if (k === gl.SAMPLER_2D) {
      if (!value || !value.width) throw new Error('shader uniform "' + name + '" is a sampler2D: give it art(w, h, ..) or image("path")');
      gl.activeTexture(gl.TEXTURE0 + units[name]);
      if (!worn[name] || worn[name].of !== value) {
        if (worn[name]) gl.deleteTexture(worn[name].texture);
        // By way of a canvas: a bitmap would ignore the flip that puts 0,0 at the bottom left.
        let from = value;
        if (!(value instanceof OffscreenCanvas)) { from = new OffscreenCanvas(value.width, value.height); from.getContext('2d').drawImage(value, 0, 0); }
        const texture = gl.createTexture(), far = gl.getExtension('EXT_texture_filter_anisotropic');
        gl.bindTexture(gl.TEXTURE_2D, texture); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, from); gl.generateMipmap(gl.TEXTURE_2D);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        if (far) gl.texParameterf(gl.TEXTURE_2D, far.TEXTURE_MAX_ANISOTROPY_EXT, 8);
        worn[name] = { of: value, texture };
      } else gl.bindTexture(gl.TEXTURE_2D, worn[name].texture);
      gl.uniform1i(at, units[name]);
      return;
    }
    const a = (Array.isArray(value) ? value.flat() : [value]).map(Number);
    if (k === gl.INT || k === gl.BOOL) gl.uniform1iv(at, a);
    else if (k === gl.FLOAT) gl.uniform1fv(at, a);
    else if (k === gl.FLOAT_VEC2) gl.uniform2fv(at, a);
    else if (k === gl.FLOAT_VEC3) gl.uniform3fv(at, a);
    else if (k === gl.FLOAT_VEC4) gl.uniform4fv(at, a);
    else throw new Error('shader uniform "' + name + '" must be a float, an int, a vec2 to vec4 or a sampler2D');
  };
  return (t, uniforms = {}, x = 0, y = 0, w = frame.width, h = frame.height) => {
    if (gl.isContextLost()) throw new Error('the 3D context was lost: call again, with a lighter shader');
    const k0 = canvas.width / frame.width;
    // Supersample on GPU for smooth anti-aliased edges (including films longer than 12 s); downscale on software WebGL only for long films above 720p.
    const longFilm = !(typeof words === 'object' && words.still) && frame.duration * frame.fps > 360;
    const px = w * h * k0 * k0;
    let k = k0;
    if (!graphics.soft) {
      if (px * 4 <= SMOOTH_PIXELS) k = k0 * 2;
      else if (px * 2.25 <= SMOOTH_PIXELS) k = k0 * 1.5;
    } else if (longFilm && px > SOFT_LONG_PIXELS) {
      k = k0 * Math.sqrt(SOFT_LONG_PIXELS / px);
      graphics.scaled = true;
    }
    const W = Math.max(1, Math.round(w * k)), H = Math.max(1, Math.round(h * k));
    if (g.c.width !== W || g.c.height !== H) { g.c.width = W; g.c.height = H; }
    gl.viewport(0, 0, W, H); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); gl.useProgram(p);
    put('iTime', t); put('iResolution', [W, H, 1]);
    for (const n of Object.keys(uniforms)) put(n, uniforms[n]);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    const q = cx.imageSmoothingQuality; cx.imageSmoothingQuality = 'high'; cx.drawImage(g.c, x, y, w, h); cx.imageSmoothingQuality = q;
    return true;
  };
};
`;
