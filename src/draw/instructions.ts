/** What the `draw` tool set says to an agent: how to draw a film, and the helpers there are. Its tools' own text is here too. */
import { relative, isAbsolute } from 'node:path';
import { realpathSync } from '../utils/fs.js';
import { getExportDir } from '../utils/export-dir.js';
import { DRAW_FONTS } from './fonts.js';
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
  return `Write canvas code; PinePaper renders film, image or PDF. No HTML/libraries/Python.
A vague wish ("something for my bakery")? Do not ask: make it, say what you assumed; leave unknown names/numbers blank to fill.
Ready made: maze, wordSearch, tracing, walker, along, textOn ({find:"name"} tells how).
To keep it editable: pinepaper_agent_batch_execute. Change a film: pinepaper_draw {from:"latest"} first.
1. Write ${drawingPath()} (or pass code). Constants, then function draw(ctx, t, {width, height, duration}) paints the WHOLE frame at t (pure Canvas 2D; Math.random top level only, seeded).
 Photo: image("assets/photo.png") for ctx.drawImage (.width,.height). Files elsewhere (PINEPAPER_ALLOW_LOCAL_FILES=1): ${capabilityAllowed('localFiles') ? 'ON' : 'OFF'}.
2. Call pinepaper_draw {width, height, duration, output:"output.mp4"}. Reply shows frames: do not Read it. Anything clipped/hidden/broken: fix all in one {from:"output.mp4", change:{"exact":"new"}, output:"output.mp4"}, no shell. Else stop: 1 sentence + any note.
Given (do not define; pts=[[x,y],..], soft=curve):
 clamp(v,a=0,b=1) lerp(a,b,u) prog(t,t0,t1)=0..1 smooth(u) out(u) back(u) wrap(v,m) rnd(a,b) TAU
 ik(from,to,len1,len2,dir=±1)=[x,y] of knee/elbow
 line(pts,w,color,soft) poly(pts,fill,soft,edge,edgeW) disc(x,y,r,fill,edge,edgeW) oval(x,y,rx,ry,fill,rot,edge,edgeW) box(x,y,w,h,r,fill,edge,edgeW)
 glow(x,y,r,"r,g,b",alpha) grad(x0,y0,x1,y1,c1,c2,..)=fill at(x,y,rot,scale|[sx,sy],()=>{..round 0,0..})
 say(text,x,y,size,color,{font,weight,scale,rot,alpha,edge,edgeWidth,drop:true,dropColor,glow,align,space:px,lead:1}) x,y=center; \\n=newline; auto-fits
3D/glass/liquid/smoke (when asked): const fx = shader(\`void mainImage(out vec4 c, in vec2 p){..}\`) top level (GLSL ES 3.0, iTime, iResolution, uniforms; march solids, 1 sample/px). In draw: fx(t,{u:v},x=0,y=0,w=width,h=height); false=no 3D, draw flat.
 Label ON solid: const label = art(w,h,(ctx)=>{..}) top level, fx(t,{label}), uniform sampler2D label (0,0=bottom-left; .a=alpha) in solid coords.
 Product: brand across 2/3 of front, facing camera last 1.5s; 75% height; few colours, dark/white backdrop, soft light pool, fading floor, softbox reflections, thin bright rims, bevelled edges. Shoe/tool: side profile + width taper, rounded ends. Glass: colourless, thick walls/base, bright edges; liquid glows center, deep sides, flat meniscus. Metal: bright-to-dark bands. Filmic curve.
Still/coloring sheet: output .png/.pdf, no duration. Letter 816x1056, A4 794x1123, white, 40px margins. Coloring: 5px black outlines (3px older kids), closed white areas, pupils-only black; 1 big friendly subject, outline title.
Fonts: ${Object.keys(DRAW_FONTS).join(', ')}; any installed.
Craft: real subject with parts/character, parallax layers, shoulder/hip joints, follow-through/settle. Animals: smooth neck-back-belly curve, thick thighs, thin shins, bent hock. One idea with a wink; evolves over time; name lands big, holds 1.5s. Text clear of subject/motion all film, 5% margin; hands clear of face; numbers count with bars. Detailed brief: follow exactly.`;
}
