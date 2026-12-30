// pinepaper_draw {"width":1080,"height":1920,"duration":5,"fps":30}
function draw(ctx, t, { width, height }) {
  ctx.fillStyle = '#14342b'; ctx.fillRect(0, 0, width, height);
  const b = titleBlock('Open house,\nSaturday!', 540, 160, 860, { sub: 'Come and see the garden', button: 'Say you are coming', color: '#f6d27a', subColor: '#fff', font: 'Playfair Display', titleIn: prog(t, 0, 1), subIn: prog(t, 1, 2), buttonIn: prog(t, 3, 3.6) });
  line([[100, b.bottom + 40], [980, b.bottom + 40]], 4, '#fff'); box(...b.title, 0, null, '#f00', 1);
}
