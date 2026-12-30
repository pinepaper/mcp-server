// pinepaper_draw {"width":1280,"height":720,"duration":3,"fps":30}
function draw(ctx, t, { width, height }) {
  ctx.fillStyle = '#0b1220'; ctx.fillRect(0, 0, width, height);
  at(420, 380, t * .1, 1, () => shade([[-140, -160], [140, -160], [180, 120], [-180, 120]], '#3b82f6', { angle: -2.2, rim: .5, edge: '#0f172a', edgeW: 3 }));
  at(420, 600, 0, 1, () => shade([[-60, -20], [60, -20], [60, 20], [-60, 20]], '#f59e0b', { soft: false, band: false, shadow: .4, rimColor: '#fde68a' }));
  callout([[520, 320], [760, 190]], 'Sensor pod', { sub: 'Depth 420 m', lineColor: '#94a3b8', in: prog(t, .5, 1.2) });
  callout([[420, 600], [820, 560]], 'Base', { align: 'left', size: 26, dot: false, bg: '#fff', color: '#111', in: prog(t, 1.5, 2) });
}
