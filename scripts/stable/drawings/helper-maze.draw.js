// pinepaper_draw {"width":816,"height":1056,"duration":0,"fps":30}
const sizes = ['easy', 'medium', 'hard', 'expert'].map((level, i) => maze(60 + (i % 2) * 360, 80 + (i >> 1) * 480, 330, 440, { level, seed: i + 1 }));
function draw(ctx, t, { width, height }) {
  ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, width, height);
  for (const m of sizes) { for (const s of m.walls) line(s, 3, '#222'); line(m.path, 5, '#e44'); disc(...m.start, 6, '#2e8b47'); disc(...m.end, 6, '#1d4ed8'); }
}
