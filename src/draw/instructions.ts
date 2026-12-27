/** What the `draw` tool set says to an agent: how to draw a film, and the helpers there are. Its tools' own text is here too. */
import { relative, isAbsolute } from 'node:path';
import { realpathSync } from '../utils/fs.js';
import { getExportDir } from '../utils/export-dir.js';
import { capabilityAllowed } from '../utils/capabilities.js';

export const DRAW_TOOL_NAMES = ['pinepaper_draw', 'pinepaper_set_toolkit'] as const;

/**
 * Listed beside the drawing tool, so that "keep it editable" has somewhere to go without a switch first: one call builds
 * separate items, one writes a file, one saves the project. A film or a picture still goes to pinepaper_draw. The batch
 * and the export keep the starter set's text (tools/lane.ts), after a first line that says when to use them.
 */
export const DRAW_EDIT_WHEN = {
  pinepaper_agent_batch_execute: 'For something the person will keep changing (editable title, layout, scene), or an animated SVG: separate, named items. Draw a person, animal or object yourself: a named path per part (pathData with curves), then a group op. Finished film or picture: pinepaper_draw. ',
  pinepaper_agent_export: 'Writes what pinepaper_agent_batch_execute built. ',
} as const;
export const DRAW_SAVE_SCENE = {
  description: 'Save what pinepaper_agent_batch_execute built as a project file: {full:true, name}. The person opens it in PinePaper Studio (pinepaper.studio/editor, Projects, Open file) with every item, keyframe and link still editable. Send it whenever they want to edit the result themselves; an SVG or video is not that.',
  inputSchema: { type: 'object', properties: { full: { type: 'boolean' }, name: { type: 'string' } }, required: ['full'] },
} as const;

export const DRAW_DESCRIPTIONS: Readonly<Record<(typeof DRAW_TOOL_NAMES)[number], string>> = {
  pinepaper_draw: 'Render a drawing (file, default scene.js, or code) to a video, picture or printable page. {find:"maze"} tells how to call what is hard to draw right: maze, wordSearch, tracing, walker, along, textOn. To change a film: {from:"latest"} shows its drawing. Then every edit in one call: {from:"output.mp4", change:{"old words, colour or exact code":"new"}, output:"new.mp4"}, width and height for a new shape. {from:"poster.png", editable:true} makes a picture (no film) editable items.',
  pinepaper_set_toolkit: 'More tools, only when the listed ones do not cover it, by an everyday word: {load:["sound"]}, or captions, chart, diagram, map, template, brand, lottie; 3d for a landscape with a camera and models. {toolkit:"minimal"} for the scene tools.',
};
export const DRAW_SCHEMAS: Readonly<Record<(typeof DRAW_TOOL_NAMES)[number], Record<string, unknown>>> = {
  pinepaper_draw: {
    type: 'object',
    properties: { width: { type: 'integer' }, height: { type: 'integer' }, duration: { type: 'number' }, fps: { type: 'integer' }, file: { type: 'string' }, code: { type: 'string' }, output: { type: 'string' }, from: { type: 'string' }, change: { type: 'object', additionalProperties: { type: 'string' } }, find: { type: 'string' }, editable: { type: 'boolean' } },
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
  return `Write canvas code; PinePaper makes the film, picture or PDF. No HTML, libraries or Python.
A vague wish ("something for my bakery")? Do not ask: make a film, picture or page and say what you assumed; leave an unknown name or number blank to fill.
Ready made: maze, wordSearch, tracing, walker, along, textOn.
To keep it editable: pinepaper_agent_batch_execute. To change a film: pinepaper_draw {from:"latest"} first.
1. Write ${drawingPath()}, the whole film at once, or send it as code.
 Constants, then function draw(ctx, t, {width, height, duration}) paints the WHOLE frame at t seconds, a pure function of t. ctx is Canvas 2D. Math.random only at top level (seeded).
 Photo: image("assets/photo.png") for ctx.drawImage (.width, .height). Files elsewhere (PINEPAPER_ALLOW_LOCAL_FILES=1): ${capabilityAllowed('localFiles') ? 'ON' : 'OFF'}.
2. Call pinepaper_draw {width, height, duration, output:"output.mp4"}. The reply shows the frames: do not Read it. Anything cut off, hidden or broken: fix it all in one {from:"output.mp4", change:{"exact code":"new"}, output:"output.mp4"}, no shell. Else stop: one sentence, and any note on this computer.
Given, do not define (pts = [[x,y],..]; soft = curve through the points):
 clamp(v,a=0,b=1) lerp(a,b,u) prog(t,t0,t1)=0..1 smooth(u) out(u) back(u)=overshoot wrap(v,m) rnd(a,b) TAU
 ik(from,to,len1,len2,dir=±1)=[x,y] of knee or elbow
 line(pts,w,color,soft) poly(pts,fill,soft,edge,edgeW) disc(x,y,r,fill,edge,edgeW) oval(x,y,rx,ry,fill,rot,edge,edgeW) box(x,y,w,h,r,fill,edge,edgeW)
 glow(x,y,r,"r,g,b",alpha) grad(x0,y0,x1,y1,c1,c2,..)=fill at(x,y,rot,scale|[sx,sy],()=>{..draw round 0,0..})
 say(text,x,y,size,color,{font,weight,italic,scale,rot,alpha,edge,edgeWidth,drop:true,dropColor,glow,align,space:px,lead:1}) x,y=middle; \\n=new line; shrinks to fit
3D, glass, liquid, smoke, when asked: const fx = shader(\`void mainImage(out vec4 c, in vec2 p) {..}\`) at top level (GLSL ES 3.0, iTime, iResolution, your uniforms; march solids, one sample a pixel). In draw: fx(t, {name:value}, x=0,y=0,w=width,h=height) paints it; false = no 3D here: draw a flat version.
 Words ON a solid: const label = art(w, h, (ctx) => {..any 2D..}) at top level, fx(t, {label}), uniform sampler2D label (0,0 = bottom left; .a = where it is painted), looked up in the solid's own coordinates.
 A product: its brand across two thirds of its front, facing the camera for the last 1.5 s; 75% of the frame's height. Few colours; near black or white backdrop, a soft pool of light, the floor fading into it. Big soft boxes slide over it, reflected; thin bright rims. Every edge bevelled. A shoe or tool: its true side outline, then its width along the length, rounded at the ends. Glass: colourless, thick walls, a heavy base, bright edge lines; inside, a liquid of one natural colour, glowing in the middle, deep at the sides, its top flat below the shoulder. Metal: bright-to-dark bands, on flat faces too. A filmic curve.
Picture, coloring sheet: output .png or .pdf, no duration. Letter 816x1056, A4 794x1123, white, 40 px margins. Coloring sheet: black outlines 5 px (3 px for older children) round closed white areas big enough to color, only pupils black; one large friendly subject, a few things clear of it, the title in outline letters.
Fonts (italic:true): Instrument Serif, Bodoni Moda, Playfair Display, Fraunces, Shrikhand, Syne, Barlow, Space Grotesk, Archivo Black, Bebas Neue, JetBrains Mono, Inter (+15 more).
Draw it properly: a real subject with its parts and character, a setting in layers at different speeds, joints bending from hip and shoulder, things that follow through and settle. An animal: neck, back and belly one smooth outline, thick thighs, thin shins, hind legs bent at the hock. One idea with a wink; the picture changes as it goes; the name lands big and holds 1.5 s. Words clear of the subject, each other and all that moves, all film; 5% in from the edge. Hands clear of the face. A number counts with its bar. Detailed brief: do exactly that.`;
}
