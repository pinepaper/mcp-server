// pinepaper_draw {"width":1280,"height":720,"duration":4,"fps":30}
function draw(ctx, t, { width, height }) {
  ctx.fillStyle = '#e0f2fe'; ctx.fillRect(0, 0, width, height);
  for (const [x, dir, stop] of [[-60 + t * 260, 1, 0], [1200 - t * 180, -1, .5]]) {
    const p = walker(x, 620, 380, { from: dir > 0 ? -60 : 1200, dir, stop, t });
    oval(...p.groundShadow, 'rgba(0,0,0,.2)');
    for (const [s, c] of [[p.far, '#64748b'], [p.near, '#1e293b']]) { line([p.hip, s.knee, s.ankle], 26, c); line([p.shoulder, s.elbow, s.hand], 18, c); poly([s.heel, s.ankle, s.toe], '#111'); }
    line([p.hip, p.shoulder], 44, '#2563eb'); disc(p.head[0], p.head[1], 34, '#fcd34d'); say(String(Math.round((p.torsoAngle + p.headTilt + p.hipTwist + p.stepPhase) * 1000)), p.neck[0], 80, 24, '#0f172a');
  }
}
