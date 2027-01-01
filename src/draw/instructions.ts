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
  pinepaper_agent_export: 'Exports what pinepaper_agent_batch_execute built without modifying the canvas. ',
} as const;
export const DRAW_SAVE_SCENE = {
  description: 'Save what pinepaper_agent_batch_execute built as a project file: {full:true, name}. The person opens it in PinePaper Studio (pinepaper.studio/editor, Projects, Open file) with every item, keyframe and link still editable. Send it whenever they want to edit the result themselves; an SVG or video is not that.',
  inputSchema: {
    type: 'object',
    properties: {
      full: { type: 'boolean', description: 'Must be true to save the complete editable project file with all items, keyframes, and relations.' },
      name: { type: 'string', description: 'Optional project filename (without path); saved inside the export folder and overwrites an existing file of the same name.' },
    },
    required: ['full'],
  },
} as const;

export const DRAW_DESCRIPTIONS: Readonly<Record<(typeof DRAW_TOOL_NAMES)[number], string>> = {
  pinepaper_draw: 'Render a Canvas 2D drawing (scene.js default or inline code) to video (.mp4 default, .webm, .gif), still (.png, .jpg), or print PDF (.pdf) in the export folder. Defaults: output "output.mp4", 30 fps; stills render at t=0. Re-using an output name overwrites it. Returns file path, preview sheet, and diagnostics. Modes: {find:"maze"} (or wordSearch, tracing, walker, along, textOn, titleBlock, snowfall, backdrop, acting, shade, callout, camera, filmFinish, surface, studioLight) for helper docs; {from:"latest"} to inspect; {from:"output.mp4", change:{"old":"new"}, output:"new.mp4"} to patch and re-render; {from:"poster.png", editable:true} to convert a still into editable scene items.',
  pinepaper_set_toolkit: 'Load additional tools into this session only when the listed tools do not cover the request. Pass load to add domain groups, plain keywords, or individual tool names on top of the active list (for example {load:["sound"]}, or captions, chart, diagram, map, template, brand, lottie; 3d for a 3D scene with cameras and models); loaded tools persist for the rest of the session. Pass toolkit to replace the active session profile (for example {toolkit:"minimal"} for editable scene tools, or {toolkit:"draw"} to reset to the default set). Returns the updated tool list and any newly relevant instructions.',
};
export const DRAW_SCHEMAS: Readonly<Record<(typeof DRAW_TOOL_NAMES)[number], Record<string, unknown>>> = {
  pinepaper_draw: {
    type: 'object',
    properties: {
      width: { type: 'integer', description: 'Canvas width in pixels (default 1280, or inferred from the drawing/source).' },
      height: { type: 'integer', description: 'Canvas height in pixels (default 720, or inferred from the drawing/source).' },
      duration: { type: 'number', description: 'Video length in seconds (omit for .png, .jpg, or .pdf stills, which paint at t=0).' },
      fps: { type: 'integer', description: 'Frames per second for video outputs (default 30).' },
      file: { type: 'string', description: 'Path to the drawing script to render (defaults to scene.js in the export folder when code and from are omitted).' },
      code: { type: 'string', description: 'Inline JavaScript drawing code defining draw(ctx, t, info), used instead of reading file.' },
      time: { type: 'number', description: 'For a picture: the second it shows.' },
      output: { type: 'string', description: 'Output filename inside the export folder; extension selects format (.mp4 default, .webm, .gif, .png, .jpg, .pdf). Overwrites if the filename already exists.' },
      from: { type: 'string', description: 'Existing rendered filename or "latest" to inspect (alone), patch (with change), or convert to editable items (with editable:true).' },
      change: { type: 'object', additionalProperties: { type: 'string' }, description: 'Used with from: map of exact text, color hex, or unique code snippet -> replacement string applied in one pass before re-rendering.' },
      find: { type: 'string', description: 'Helper name or keyword (maze, wordSearch, tracing, walker, along, textOn, titleBlock, snowfall, backdrop, acting, shade, callout, camera, filmFinish, surface, studioLight) without rendering.' },
      editable: { type: 'boolean', description: 'Used with from on a still image or PDF (not video): converts the picture into editable scene items and saves a project file beside it.' },
      draft: { type: 'boolean', description: 'Quick try at half size, 15 fps at most; then {from, output} with that name films it whole.' },
      audio: { type: ['string', 'object'], description: 'Sound file in export folder, or {file, volume, start, loop}. load "sound" makes one.' },
      motionBlur: { type: ['boolean', 'number', 'object'], description: 'Blur fast moves in a film: true, shutter 0..1, or {shutter, subframes}.' },
    },
  },
  pinepaper_set_toolkit: {
    type: 'object',
    properties: {
      toolkit: {
        type: 'string',
        enum: ['draw', 'minimal', 'lane', 'starter', 'edit', 'direct', 'core', 'agent', 'diagram', 'map', 'font', 'full'],
        description: 'Replace the active tool profile for this session ("draw" resets to default, "minimal" loads editable scene tools, "full" enables all tools).',
      },
      load: {
        type: 'array',
        items: { type: 'string' },
        description: 'Add domain groups, plain keywords ("sound", "captions", "chart", "diagram", "map", "template", "brand", "lottie", "3d"), or exact tool names onto the current session list; persists for the session.',
      },
    },
  },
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
  return `Write canvas code; PinePaper makes the film, picture or PDF. No HTML or Python.
A vague wish ("something for my bakery")? Do not ask: make a film, picture or page and say what you assumed; leave an unknown name or number blank to fill.
Ready made: maze, wordSearch, tracing, walker, along, textOn, titleBlock, snowfall, backdrop, acting, shade, callout, camera, filmFinish.
To keep it editable: pinepaper_agent_batch_execute. To change a film: pinepaper_draw {from:"latest"} first.
1. Write ${drawingPath()}, the whole film at once, or send it as code.
 Constants, then function draw(ctx, t, {width, height, duration}) paints the WHOLE frame at t seconds, a pure function of t. ctx is Canvas 2D. Math.random only at top level (seeded).
 Photo: image("assets/photo.png") for ctx.drawImage (.width, .height). Files elsewhere (PINEPAPER_ALLOW_LOCAL_FILES=1): ${capabilityAllowed('localFiles') ? 'ON' : 'OFF'}.
2. Call pinepaper_draw {width, height, duration, output:"output.mp4"}. A long film (>15 s): draft:true first, then one final export. The reply shows the frames: do not Read it. Fix issues in one {from:"output.mp4", change:{"exact code":"new"}, output:"output.mp4"}, no shell. Else stop: one sentence, and any note on this computer.
Given, do not define (pts = [[x,y],..]; soft = curve through points):
 clamp(v,a=0,b=1) lerp(a,b,u) prog(t,t0,t1)=0..1 smooth(u) out(u) back(u)=overshoot wrap(v,m) rnd(a,b) TAU
 ik(from,to,len1,len2,dir=±1)=[x,y] of knee or elbow
 line(pts,w,color,soft) poly(pts,fill,soft,edge,edgeW) disc(x,y,r,fill,edge,edgeW) oval(x,y,rx,ry,fill,rot,edge,edgeW) box(x,y,w,h,r,fill,edge,edgeW)
 glow(x,y,r,"r,g,b",alpha) grad(x0,y0,x1,y1,c1,c2,..)=fill at(x,y,rot,scale|[sx,sy],()=>{..draw round 0,0..})
 say(text,x,y,size,color,{font,weight,italic,scale,rot,alpha,edge,edgeWidth,drop:true,dropColor,glow,align,space:px,lead:1}) x,y=middle; \\n=new line; shrinks to fit
3D, glass, liquid, smoke, when asked: const fx = shader(\`void mainImage(out vec4 c, in vec2 p) {..}\`) at top level (GLSL ES 3.0, iTime, iResolution, your uniforms; 1 sample/pixel, no inner AA loop). In draw: fx(t, {name:value}, x=0,y=0,w=width,h=height) paints it; false = no 3D here: draw a flat version.
 Words ON a solid: const label = art(w, h, (ctx) => {..any 2D..}) at top level, fx(t, {label}), uniform sampler2D label (0,0 = bottom left; .a = where painted), looked up in solid's own coords.
 Product: brand across two thirds of front, facing camera last 1.5 s; 75% height. Few colours; near black/white backdrop, soft pool of light, big soft boxes reflected, thin bright rims, bevelled edges. Shoe/tool: true side outline, width along length, rounded ends. Glass: colourless, thick walls, heavy base, bright edges; liquid glows inside, flat top below shoulder. Metal: bright-to-dark bands. Filmic curve.
Picture, coloring sheet: output .png or .pdf, no duration. Letter 816x1056, A4 794x1123, white, 40 px margins. Coloring sheet: black outlines 5 px (3 px older kids) round closed white areas, only pupils black; one large subject, outline title.
Fonts (italic:true): Instrument Serif, Bodoni Moda, Playfair Display, Fraunces, Archivo Black, Bebas Neue, JetBrains Mono, Inter (+19 more).
Draw it properly: real subject with parts, layered shading/rim highlights, parallax setting, joints bending from hip/shoulder, follow-through and varied non-looping secondary motion. Animal: neck, back and belly one smooth outline, thick thighs, thin shins, hind legs bent at hock. One idea with a wink; picture evolves; name lands big and holds 1.5 s. Keep stacked headlines, words, subject and moving parts clear of each other all film; 5% inside edge. Hands clear of face. Counter moves with its bar. Check wordsShown for spelling typos and avoid dead static holds over 2.5 s (use subtle camera drift or ambient motion). Detailed brief: do exactly that.`;
}
