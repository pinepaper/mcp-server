// pinepaper_draw {"width":640,"height":640,"duration":3,"fps":30}
const fx = shader(studioLight({ rimColor: [.5, .6, 1], keySize: .5 }) + `
float map(vec3 p) { return min(length(p - vec3(0., .1, 0.)) - .8, p.y + .7); }
void mainImage(out vec4 o, in vec2 f) {
  vec2 v = (f - .5 * iResolution.xy) / iResolution.y; vec3 ro = vec3(0., .4, 3.2), rd = normalize(vec3(v, -1.5)), c = vec3(.02); float d = 0.;
  for (int i = 0; i < 80; i++) { float h = map(ro + rd * d); if (h < .001 || d > 9.) break; d += h; }
  if (d < 9.) {
    vec3 p = ro + rd * d; vec2 e = vec2(.001, 0.);
    vec3 n = normalize(vec3(map(p + e.xyy) - map(p - e.xyy), map(p + e.yxy) - map(p - e.yxy), map(p + e.yyx) - map(p - e.yyx)));
    vec4 w = studioWood(p * (1. + .1 * sin(iTime)), vec3(.6, .35, .16), vec3(.25, .12, .05));
    c = studioShade(p, studioBump(p, n, w.w, .006), -rd, w.rgb, .3, 0., .9);
  }
  o = vec4(studioTone(c), 1.);
}`);
// Without 3D, a flat ball stands in.
function draw(ctx, t, { width, height }) {
  if (fx(t)) return;
  ctx.fillStyle = '#14161c'; ctx.fillRect(0, 0, width, height); ctx.fillStyle = '#9a5b2c'; ctx.beginPath(); ctx.arc(320, 320 + Math.sin(t) * 6, 180, 0, 7); ctx.fill();
}
