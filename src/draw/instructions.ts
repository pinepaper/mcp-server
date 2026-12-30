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
  pinepaper_draw: 'Render Canvas 2D code (scene.js or inline) to .mp4 (default, 30 fps), .webm, .gif, .png, .jpg, or .pdf in the export folder (overwrites existing name). Returns file path, review frames, and diagnostics. Modes: {find:"surface"} (helpers: maze, wordSearch, tracing, walker, along, textOn, titleBlock, snowfall, backdrop, acting, shade, callout, camera, filmFinish; guides: ideas, motion, charts, explainer, vertical, 3d, character); {from:"latest"} to inspect; {from, change, output} to patch; {from, editable:true} for stills.',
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
      output: { type: 'string', description: 'Output filename inside the export folder; extension selects format (.mp4 default, .webm, .gif, .png, .jpg, .pdf). Overwrites if the filename already exists.' },
      from: { type: 'string', description: 'Existing rendered filename or "latest" to inspect (alone), patch (with change), or convert to editable items (with editable:true).' },
      change: { type: 'object', additionalProperties: { type: 'string' }, description: 'Used with from: map of exact text, color hex, or unique code snippet -> replacement string applied in one pass before re-rendering.' },
      find: { type: 'string', description: 'Helper or guide name/keyword to look up without rendering.' },
      editable: { type: 'boolean', description: 'Used with from on a still image or PDF (not video): converts the picture into editable scene items and saves a project file beside it.' },
      draft: { type: 'boolean', description: 'Quick try at half size, 15 fps at most; then {from, output} with that name films it whole.' },
      audio: { type: ['string', 'object'], description: 'Audio file path (or {file, volume, start, loop}) under the export folder to mux into video outputs.' },
      motionBlur: { type: ['boolean', 'number', 'object'], description: 'Shutter motion blur for fast moves in video outputs (true, shutter 0..1, or {shutter, subframes}: at most that many copies a frame).' },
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
  return `Write canvas code; PinePaper renders the film, picture or PDF. No HTML or Python.
A vague wish? Do not ask: make it, say what you assumed, unknown names blank to fill.
Helpers: maze, wordSearch, tracing, walker, along, textOn, titleBlock, snowfall, backdrop, acting, shade, callout, camera, filmFinish, surface. Guides: {find:"motion"} (ideas, charts, explainer, vertical, 3d, character).
To keep it editable: pinepaper_agent_batch_execute. Revise a film: {from:"latest"} first.
1. Write ${drawingPath()} (or inline code). A film starts with its plan in comments:
 Idea: the thing asked about does it itself, with its own parts, in one picture carrying it all (the cut pie IS the chart; the kite's string writes the name). Never swap or fade what can be seen happening.
 Place: a real setting with things that belong there: near, subject, far. Subject and words apart, not both small and centred.
 Beats: happening from 0 s; each adds to what stays; last picture complete, no gap or empty panel.
 Look: type and colours for who watches; words far lighter or darker than their ground.
 A plain or exact brief stays so.
 Constants, then function draw(ctx, t, {width, height, duration}) paints the whole frame at t (pure Canvas 2D; Math.random seeded at top level).
 Photo: image("assets/photo.png") (.width, .height). Local files (PINEPAPER_ALLOW_LOCAL_FILES=1): ${capabilityAllowed('localFiles') ? 'ON' : 'OFF'}. Stock, music, beat cuts: load ["media"]; audio:"..." adds a track.
2. Call pinepaper_draw {width, height, duration, output:"output.mp4"} (motionBlur:true for fast moves; draft:true first if >15 s). Answer the 5 review questions from the returned frames; a no on idea, place or beats is worth redrawing that part. Fix every right warning, on the last look too; leave only what you meant, and say so. One {from:"output.mp4", change:{"exact":"new"}, output:"output.mp4"} pass, look again, stop (one sentence, any device note).
Given (pts=[[x,y],..]; soft=curve):
 clamp(v,a=0,b=1) lerp(a,b,u) prog(t,t0,t1)=0..1 smooth(u) out(u) back(u) wrap(v,m) rnd(a,b) TAU ik(from,to,l1,l2,dir=±1)
 line(pts,w,c,soft) poly(pts,fill,soft,edge,edgeW) disc(x,y,r,fill,edge,edgeW) oval(x,y,rx,ry,fill,rot,edge,edgeW) box(x,y,w,h,r,fill,edge,edgeW)
 glow(x,y,r,"r,g,b",a) grad(x0,y0,x1,y1,c1,c2,..) at(x,y,rot,scale|[sx,sy],()=>{..draw round 0,0..})
 say(text,x,y,size,color,{font,weight,italic,scale,rot,alpha,edge,edgeWidth,drop,dropColor,glow,align,space,lead}) x,y=middle; \\n=newline; shrinks to fit
3D/glass/liquid/smoke: top-level const fx = shader(\`void mainImage(out vec4 c, in vec2 p){..}\`) (GLSL ES 3.0, iTime, iResolution; no inner AA loop). In draw: fx(t,uniforms,x,y,w,h); false=draw flat.
Labels ON solids: top-level const label = art(w,h,(ctx)=>{..}), uniform sampler2D label (0,0=bottom-left; .a=where painted), looked up in the solid's own coords.
Product: 65-75% height, base inside frame, brand across 2/3 front facing camera last 1.5 s. Few colours; near black/white sweep, pool of light, softbox reflections, thin bright rims, bevelled edges, filmic curve. Shoe/tool: true side outline, width along length, rounded ends. Glass: colourless, thick walls, heavy base, liquid glows inside, flat top below shoulder. Metal: bright-to-dark bands.
Still/coloring sheet: .png or .pdf, no duration. Letter 816x1056, A4 794x1123, white, 40 px margins; coloring: 5 px black outlines (3 px older kids), white areas, black pupils only.
Fonts: friendly Fredoka, Lilita One, Quicksand; loud Archivo Black, Bebas Neue; elegant (italic:true) Instrument Serif, Bodoni Moda, Playfair Display, Fraunces; plain Inter, JetBrains Mono (+16 more).
Craft: real multi-part subject, layered shading/rims, parallax, joints from hip/shoulder, follow-through and non-looping secondary motion. Animal: neck, back and belly one smooth outline, thick thighs, thin shins, hocks bent back. Name lands big, holds 1.5 s. Words, subject and parts clear of each other (5% margin, hands off face, counter synced with bar). Check wordsShown spelling.`;
}
