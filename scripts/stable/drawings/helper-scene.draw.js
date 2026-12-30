// pinepaper_draw {"width":1080,"height":1080,"duration":5,"fps":30}
function draw(ctx, t, { width }) {
  const times = ['dusk', 'night', 'dawn', 'day'], g = backdrop(t, { time: times[Math.min(3, Math.floor(t * .9))], hills: 3, drift: t * 20, seed: 4 });
  const flakes = snowfall(t, { count: 80, wind: 18, seed: 2, loop: 5 });
  for (const [X, Y, r, n] of flakes.filter((f) => f[3] < .6)) disc(X, Y, r, `rgba(255,255,255,${.25 + .7 * n})`);
  const a = acting(t, { jump: [2], look: [[.8, -1], [1.5, 1]], wave: [3.5], seed: 3 });
  oval(540, g.ground, 90 * a.shadowScale, 14, 'rgba(0,0,0,.25)');
  at(540, g.ground - a.lift * 160, a.lean + a.sway * .02, [a.sx, a.sy], () => {
    box(-70, -200, 140, 200, 50, '#f97316'); at(0, -200, a.headTilt, 1, () => { disc(0, -40, 60, '#fed7aa'); for (const x of [-22, 22]) oval(x + a.look * 10, -46, 8, 10 * (1 - a.blink) + 1, '#111'); });
    line([[70, -150], [120, -150 - 60 * a.wave - 20 * a.armSwing]], 22, '#f97316'); line([[-70, -150], [-120, -90 + 30 * a.trail]], 22, '#f97316');
  });
  for (const [X, Y, r, n, turn] of flakes.filter((f) => f[3] >= .6)) at(X, Y, turn, 1, () => box(-r, -r / 2, r * 2, r, 2, '#fff'));
}
