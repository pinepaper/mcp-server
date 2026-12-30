// pinepaper_draw {"width":1280,"height":720,"duration":4,"fps":30}
const route = [[80, 600], [300, 200], [620, 520], [900, 160], [1200, 420]], ring = [[640, 200], [900, 360], [640, 560], [380, 360]];
function draw(ctx, t, { width, height }) {
  ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, width, height); line(route, 6, '#ccc', true);
  const [X, Y, a] = along(route, smooth(prog(t, 0, 4))), [x, y, b] = along(ring, prog(t, 0, 4), { closed: true });
  at(X, Y, a, 1, () => poly([[30, 0], [-20, -16], [-20, 16]], '#e11d48')); at(x, y, b, 1, () => box(-14, -8, 28, 16, 4, '#2563eb'));
}
