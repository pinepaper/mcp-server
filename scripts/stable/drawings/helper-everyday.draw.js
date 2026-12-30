// pinepaper_draw {"width":1280,"height":720,"duration":4,"fps":30}
const dots = Array.from({ length: 12 }, () => [rnd(1280), rnd(300, 700), rnd(4)]);
const tile = art(120, 120, () => { box(0, 0, 120, 120, 18, grad(0, 0, 120, 120, '#0ea5e9', '#1e3a8a')); disc(60, 60, 30, '#fff', '#111', 3); });
const room = shader('void main(){ o = vec4(uv, 0., 1.); }', 320, 180);
function draw(ctx, t, { width, height, duration }) {
  ctx.fillStyle = grad(0, 0, 0, height, '#0f172a', .5, '#334155', 1, '#f59e0b'); ctx.fillRect(0, 0, width, height);
  glow(900, 160, 220, '255,220,160', .5);
  for (const [x, y, r] of dots) disc(wrap(x + t * 60, width), y, 2 + r, '#fff');
  const u = smooth(prog(t, 0, 2)), v = back(prog(t, 1, 2)), w = out(prog(t, 2, 3));
  const hip = [400, 380], foot = [lerp(330, 520, u), 600], knee = ik(hip, foot, 120, 130, -1);
  line([hip, knee, foot], 26, '#e2e8f0', true); poly([[600, 500], [700, 420 - 40 * v], [800, 500]], '#22c55e', true, '#052e16', 5);
  oval(980, 520, 90, 40 * clamp(w, .2, 1), '#e11d48', Math.sin(t * TAU / duration), '#fff', 3);
  at(200, 200, t * .4, [1 + .1 * v, 1], () => { if (tile) ctx.drawImage(tile, -60, -60); });
  if (room) ctx.drawImage(room.at ? room.at(t) : room, 900, 60, 320, 180);
  say('Same words, same place\nevery time', 640, 90, 46, '#f8fafc', { font: 'Poppins', weight: 700, width: 700, edge: '#0f172a', edgeWidth: 4 });
  say('italic', 1100, 660, 34, '#fde68a', { font: 'Fraunces', italic: true, rot: -.05, alpha: w });
}
