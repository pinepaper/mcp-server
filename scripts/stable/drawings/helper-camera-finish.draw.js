// pinepaper_draw {"width":1280,"height":720,"duration":4,"fps":30}
function draw(ctx, t, { width, height }) {
  ctx.fillStyle = '#111827'; ctx.fillRect(0, 0, width, height);
  const cam = camera(t, { zoom: 1 + .15 * smooth(prog(t, 0, 4)), panX: t * 10, orbit: t * .35, tilt: .2, drift: .02 });
  cam.apply(() => { for (let i = 0; i < 8; i++) box(80 + i * 150, 500 - i * 20, 90, 160, 8, `hsl(${i * 40} 70% 55%)`); });
  for (let i = 0; i < 12; i++) { const [x, y, k] = cam.project(200 * Math.cos(i * TAU / 12), 40 * (i % 3) - 40, 200 * Math.sin(i * TAU / 12)); disc(x, y, 14 * k, '#fff'); }
  filmFinish(t, { vignette: .24, grain: .035, seed: 2 });
}
