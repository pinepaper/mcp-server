// pinepaper_draw {"width":1080,"height":1080,"duration":0,"fps":30}
const arch = Array.from({ length: 13 }, (_, i) => [540 + 300 * Math.cos(Math.PI * (1 + i / 12)), 500 + 300 * Math.sin(Math.PI * (1 + i / 12))]);
const ring = Array.from({ length: 24 }, (_, i) => [540 + 180 * Math.cos(i * TAU / 24), 760 + 180 * Math.sin(i * TAU / 24)]);
function draw(ctx, t, { width, height }) {
  ctx.fillStyle = '#fef3c7'; ctx.fillRect(0, 0, width, height);
  textOn('OPEN LATE', arch, 72, '#222', { font: 'Bebas Neue' });
  textOn('ROUND AND ROUND AND ROUND', ring, 60, '#b91c1c', { font: 'Poppins', weight: 600, space: 3, start: .25, lift: 8, closed: true, edge: '#fff', edgeWidth: 3 });
}
