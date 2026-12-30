// pinepaper_draw {"width":816,"height":1056,"duration":0,"fps":30}
function draw(ctx, t, { width, height }) {
  ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, width, height);
  ['r', 'Aa', 'cat', 'Zebra 5'].forEach((s, i) => tracing(s, 60, 120 + i * 180, 696, 130, { start: i === 2 ? false : '#2e8b47', times: i === 1 ? 3 : undefined, model: i !== 3 }));
}
