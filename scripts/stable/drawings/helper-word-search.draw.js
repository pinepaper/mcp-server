// pinepaper_draw {"width":816,"height":1056,"duration":0,"fps":30}
const ws = wordSearch(['APPLE', 'PEAR', 'BANANA', 'CHERRY', 'FIG'], 108, 220, 600, { cells: 12, seed: 3 });
function draw(ctx, t, { width, height }) {
  ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, width, height);
  for (const a of ws.answers) line([a.from, a.to], ws.cell * .8, 'rgba(255,200,0,.5)');
  for (const [c, X, Y] of ws.letters) say(c, X, Y, ws.cell * .62, '#222');
}
