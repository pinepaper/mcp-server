// pinepaper_draw {"width":960,"height":540,"duration":3,"fps":30}
const pot = [[-150, -120], [-80, -180], [80, -180], [150, -120], [160, 0], [100, 80], [-100, 80], [-160, 0]];
const kinds = ['gloss', 'glass', 'metal', 'ceramic', 'matte'];
function draw(ctx, t, { width, height }) {
  ctx.fillStyle = '#e9e2d6'; ctx.fillRect(0, 0, width, height);
  kinds.forEach((material, i) => at(110 + i * 185, 330, Math.sin(t + i) * .05, .5, () => surface(pot, '#1f4fa3', { material, ground: 84, light: -2.2 + i * .1, rim: i ? .6 : .3 })));
}
