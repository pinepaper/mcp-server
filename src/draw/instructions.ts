/** What the `draw` tool set says to an agent: how to draw a film, and the helpers there are. Its two tools' own text is here too. */
import { relative, isAbsolute } from 'node:path';
import { realpathSync } from '../utils/fs.js';
import { getExportDir } from '../utils/export-dir.js';
import { DRAW_FONTS } from './fonts.js';
import { capabilityAllowed, ffmpegAllowed } from '../utils/capabilities.js';

export const DRAW_TOOL_NAMES = ['pinepaper_draw', 'pinepaper_set_toolkit'] as const;

export const DRAW_DESCRIPTIONS: Readonly<Record<(typeof DRAW_TOOL_NAMES)[number], string>> = {
  pinepaper_draw: 'Render a drawing (file, default scene.js, or code) to a video, or to a picture or printable page (output .png, .jpg, .pdf). Replies with a sheet of frames. Words or colours of a film made before: {from:"output.mp4", change:{"old":"new"}, output:"new.mp4"}; from alone lists them.',
  pinepaper_set_toolkit: 'Only when asked for something other than a video, picture or printed page: an SVG, a maze, word search or tracing sheet ({load:["generators"]}: they come out correct), a diagram, map, editable scene, template or sound; or a video in a 3D landscape with a camera and models, {load:["physics"]}. {toolkit:"minimal"} for the scene tools, or {load:["map"]} for those and a group or tool by name.',
};
export const DRAW_SCHEMAS: Readonly<Record<(typeof DRAW_TOOL_NAMES)[number], Record<string, unknown>>> = {
  pinepaper_draw: {
    type: 'object',
    properties: { width: { type: 'integer' }, height: { type: 'integer' }, duration: { type: 'number' }, fps: { type: 'integer' }, file: { type: 'string' }, code: { type: 'string' }, output: { type: 'string' }, from: { type: 'string' }, change: { type: 'object', additionalProperties: { type: 'string' } } },
  },
  pinepaper_set_toolkit: { type: 'object', properties: { toolkit: { type: 'string' }, load: { type: 'array', items: { type: 'string' } } } },
};

/** Where the drawing goes: by its short name when the export folder is the working folder, else by its path. */
function drawingPath(): string {
  const dir = getExportDir();
  // By their real paths: a temporary folder is often reached through a link, and is the working folder all the same.
  const real = (p: string) => { try { return realpathSync(p); } catch { return p; } };
  const from = relative(real(process.cwd()), real(dir));
  return from === '' ? 'scene.js' : from.startsWith('..') || isAbsolute(from) ? `${dir}/scene.js` : `${from}/scene.js`;
}

export function drawInstructions(): string {
  return `PinePaper Studio renders plain Canvas 2D code into video, images or printable PDF. No HTML, libraries or Python.
Sealed worker (no network/files/studio; no code switch). Local files outside export dir (PINEPAPER_ALLOW_LOCAL_FILES=1): ${capabilityAllowed('localFiles') ? 'ON' : 'OFF'}; FFmpeg (PINEPAPER_ALLOW_FFMPEG=1): ${ffmpegAllowed() ? 'ON' : 'OFF'}.
1. Write ${drawingPath()} in one go (or pass code inline if you have no file/shell tool).
 Top level: constants and seeded data. Then function draw(ctx, t, {width, height, duration}) paints the WHOLE frame at t seconds as a pure function of t. ctx is Canvas 2D. Math.random only at top level (seeded).
 Photo/SVG: image("assets/photo.png") for ctx.drawImage (.width, .height).
2. Call pinepaper_draw {width, height, duration, output:"output.mp4"}. The reply shows a sheet of frames: do not Read it. If something is cut off, hidden, broken or empty, fix everything once and call again. Else stop. Finish in one sentence, noting any device/format note from the reply.
Built-in helpers (do not redefine; pts=[[x,y],..]; soft=smooth curve):
 clamp(v,a=0,b=1) lerp(a,b,u) prog(t,t0,t1)=0..1 smooth(u) out(u) back(u)=overshoot wrap(v,m) rnd(a,b) TAU
 ik(from,to,len1,len2,dir=±1)=[x,y] of knee/elbow
 line(pts,w,color,soft) poly(pts,fill,soft,edge,edgeW) disc(x,y,r,fill,edge,edgeW) oval(x,y,rx,ry,fill,rot,edge,edgeW) box(x,y,w,h,r,fill,edge,edgeW)
 glow(x,y,r,"r,g,b",alpha) grad(x0,y0,x1,y1,c1,c2,..)=fill at(x,y,rot,scale|[sx,sy],()=>{..})
 say(text,x,y,size,color,{font,weight,scale,rot,alpha,edge,edgeWidth,drop:true,dropColor,glow,align,space:px,lead:1}) x,y=center; \\n=newline; shrinks to fit
3D/glass/liquid/light/smoke (when asked for): const fx = shader(\`void mainImage(out vec4 c, in vec2 p) {..}\`) at top level (GLSL ES 3.0 with iTime, iResolution, uniforms; march solids). In draw: fx(t, {name:value}, x=0,y=0,w=width,h=height) returns true, or false if 3D is unavailable (then draw flat). Edges are smoothed.
Textures/labels ON a solid: const label = art(w, h, (ctx) => {..}) at top level, fx(t, {label}), uniform sampler2D label (0,0=bottom-left; .a=mask), sampled in solid coords.
Products: keep the brand prominent on front and readable, cohesive palette, soft studio lighting/rim highlights, bevelled edges, natural glass/liquid/metal shading, filmic tone curve.
Stills/posters/invites/coloring sheets: output .png, .jpg or .pdf (no duration, painted at t=0). Letter 816x1056, A4 794x1123, 40 px margins. Coloring sheets: closed white areas with bold 5 px black outlines (3 px older kids), pupils only filled, outline title.
Fonts: ${Object.keys(DRAW_FONTS).join(', ')}; or any installed on this machine.
Craft: match the brief's pacing, framing and palette. Build layered depth, natural anatomy/joints with follow-through and settle, clear hierarchy, and readable text clear of moving subjects and 5% from edges.`;
}
