/** What the `draw` tool set says to an agent: how to draw a film, and the helpers there are. Its two tools' own text is here too. */
import { relative, isAbsolute } from 'node:path';
import { realpathSync } from '../utils/fs.js';
import { getExportDir } from '../utils/export-dir.js';
import { DRAW_FONTS } from './fonts.js';
import { capabilityAllowed } from '../utils/capabilities.js';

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
  return `You write plain canvas code; PinePaper Studio makes the film, picture or printable PDF. No HTML, libraries or Python.
1. Write ${drawingPath()}, the whole film in one go; no shell or file tool: send it as code in the call.
 Top level: constants, seeded data. Then function draw(ctx, t, {width, height, duration}) paints the WHOLE frame at t seconds, a pure function of t. ctx is Canvas 2D. Math.random only at top level (seeded).
 Photo: image("assets/photo.png") for ctx.drawImage (.width, .height). Files outside the export folder (PINEPAPER_ALLOW_LOCAL_FILES=1): ${capabilityAllowed('localFiles') ? 'ON' : 'OFF'}.
2. Call pinepaper_draw {width, height, duration, output:"output.mp4"}. The reply shows a sheet of frames: do not Read it. Something cut off, hidden, broken or empty: fix all of it once and call again. Else stop. Finish in one sentence, with what the reply says about this computer.
Already there, do not define them (pts = [[x,y],..]; soft = curve through the points):
 clamp(v,a=0,b=1) lerp(a,b,u) prog(t,t0,t1)=0..1 smooth(u) out(u) back(u)=overshoot wrap(v,m) rnd(a,b) TAU
 ik(from,to,len1,len2,dir=±1)=[x,y] of the knee or elbow
 line(pts,w,color,soft) poly(pts,fill,soft,edge,edgeW) disc(x,y,r,fill,edge,edgeW) oval(x,y,rx,ry,fill,rot,edge,edgeW) box(x,y,w,h,r,fill,edge,edgeW)
 glow(x,y,r,"r,g,b",alpha) grad(x0,y0,x1,y1,c1,c2,..)=fill at(x,y,rot,scale|[sx,sy],()=>{..draw round 0,0..})
 say(text,x,y,size,color,{font,weight,scale,rot,alpha,edge,edgeWidth,drop:true,dropColor,glow,align,space:px,lead:1}) x,y=middle; \\n=new line; shrinks to fit
3D, glass, liquid, light or smoke, when asked for: const fx = shader(\`void mainImage(out vec4 c, in vec2 p) {..}\`) at top level (GLSL ES 3.0, iTime, iResolution, your uniforms; march solids, one sample a pixel). In draw: fx(t, {name:value}, x=0,y=0,w=width,h=height) paints it and returns true, or false where there is no 3D: then draw a flat version.
 Words ON a solid: const label = art(w, h, (ctx) => {..say, box, line, any 2D..}) at top level, fx(t, {label}), uniform sampler2D label (0,0 = bottom left; .a = where it is painted), looked up in the solid's own coordinates.
 A product: its brand across two thirds of its front, facing the camera for the last 1.5 s; 75% of the frame's height. Few colours; a near black or near white backdrop with a soft pool of light, the floor fading into it. Big soft boxes slide over it as reflections; a thin bright rim on both sides. Every edge bevelled. A shoe or tool: its true side outline, then its width along the length, rounded at the ends. Glass: almost colourless, thick walls, a heavy base, bright edge lines; inside, a liquid of one natural colour, glowing in the middle, deep at the sides, its top flat below the shoulder. Metal: bright-to-dark bands, on flat faces too. Then a filmic curve.
A picture, poster, coloring sheet: output .png or .pdf, no duration, painted at t = 0. Letter paper 816x1056, A4 794x1123, white page, 40 px margins. Coloring sheet: black outlines 5 px (3 px for older children) round closed white areas big enough to color, only pupils filled; one large friendly subject, a few things that touch neither it nor the border, the title in outline letters.
Fonts: ${Object.keys(DRAW_FONTS).join(', ')}; any installed.
Draw it properly: a real subject with its parts and character, a setting in layers at different speeds, joints that bend from hip and shoulder, things that follow through and settle. An animal: neck, back and belly one smooth outline, thick thighs, thin shins, hind legs bent back at the hock. One idea with a wink; the picture changes as it goes; the name lands big and holds 1.5 s. Words clear of the subject, of each other and of all that moves, the whole film; 5% in from the edge. Hands clear of the face. A number counts with its bar. Detailed brief: do exactly that.`;
}
