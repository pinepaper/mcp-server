/**
 * What a client is told before its first call, by toolkit.
 *
 * Held to MAX_SERVED_TEXT like a tool description: the general text ran past it, and what was cut was its end, the
 * order of work and the export step. So the order of work now comes before the door table, the longest part.
 */
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { securityBoundaryNotice } from '../utils/capabilities.js';
import { existsSync } from '../utils/fs.js';
import { CHOOSE_THE_DOOR } from './definitions.js';
import { DIRECT_INSTRUCTIONS, EDIT_INSTRUCTIONS, LANE_INSTRUCTIONS, STARTER_INSTRUCTIONS } from './lane.js';
import { drawInstructions } from '../draw/instructions.js';
import type { ToolkitProfile } from './toolkits.js';

const GENERAL_INSTRUCTIONS = `PinePaper Studio makes what the user wants to see. Use these tools, NOT an HTML page, React component or CSS animation. If one fails, report the error.

A FILM, PICTURE OR PAGE TO PRINT: pinepaper_draw (canvas code in, file out). Not listed: pinepaper_set_toolkit {load: ["pinepaper_draw"]}.
A SCENE TO KEEP EDITING, or an animated SVG:
1. Only if a craft tool below fits: pinepaper_agent_start_job {canvasPreset}, then that tool.
2. pinepaper_agent_batch_execute, ONE call for the rest, with export (or pinepaper_agent_export: MP4, GIF, PNG, SVG, PDF). Draw people, animals and objects yourself: named path parts, then a group op (itemIds, groupName). An SVG import is for artwork the user has.
3. Look once, at the end. Fix all in one more call, else stop.
Other tools: pinepaper_set_toolkit {load: ["map"]}. Guide: pinepaper://docs/getting-started. Fewer tools: PINEPAPER_TOOLKIT=lane.

${CHOOSE_THE_DOOR}`;

/** The lanes bring their own text: the general one names tools they do not list. */
const BY_TOOLKIT: Partial<Record<ToolkitProfile, string>> = {
  direct: DIRECT_INSTRUCTIONS,
  lane: LANE_INSTRUCTIONS,
  edit: EDIT_INSTRUCTIONS,
  starter: STARTER_INSTRUCTIONS,
};

/** Where the Python helpers are, or null in a build without them. */
function helpersDir(): string | null {
  const dir = join(dirname(fileURLToPath(import.meta.url)), '..', 'helpers');
  return existsSync(join(dir, 'pp.py')) ? dir : null;
}

/**
 * The minimal set's own text: the agent designs the piece itself, in one short Python script on the shipped helpers. Without
 * the helpers (a build with no such folder) it says the same work in plain operations.
 */
export function designText(dir: string | null, loaded: readonly string[] = []): string {
  const how = dir === null
    ? `1. Write the whole piece as operations (or a short script that writes scene.batch.json) in ONE go.`
    : `1. First and only Bash call (no ls): cat > s.py <<'E' ... E; python3 s.py Script: import sys;sys.path.insert(0,${JSON.stringify(dir)});from pp import * (all below: do not open it), canvas(..) first, back to front, save() last.`;
  return `PinePaper Studio: you design, PinePaper draws. No HTML/CSS. ${loaded.length
    ? `You loaded ${loaded.join(', ')}: use those tools for what they are for. The rest of the picture is made as below, in the same scene, without clearCanvas once their work is on it.`
    : 'NEVER load render_hook/execute_custom_code, start_job, tool_guide.'}
${how}
2. pinepaper_agent_batch_execute {clearCanvas:true,${dir === null ? 'operations:[..]' : 'operationsFile:"scene.batch.json"'},export:{format:"mp4",fps:30,duration:D,outputPath:"output.mp4",contactSheet:true}}
No shell: send operations:[..] in the call instead.
3. The reply shows the sheet: do not Read it. Cut off, hidden or missing: fix all once (edit s.py, run, export). Else stop.
DESIGN. One idea with a wink, in 2-3 shots, not one layout held: hook by 0.5 s; mid-way the WHOLE picture changes (act(): new ground colour, layout, distance); last shot = the name, big, one line under it, held 1.5 s. Each shot: one large subject or one large word, few things, clear space, 3 strong colours. Something always moves; layers at different speeds. One title font, one for labels. No grain, confetti or rays without a reason. Calm or premium: slower, serif. Dark shots: bright subject. People: figure(), or an animal or object with a face; a stick figure only when asked for. Photo: the hero; details, then the whole; words clear of it. Detailed brief: do exactly that.
${dir === null ? '' : `x,y=centre, px, y down; t=s; **p=any item property (opacity, rotation, shadowColor, shadowBlur, strokeColor, strokeWidth, cornerRadius, blendMode); colours hex, rgba(), linear(180deg,#a,#b 50%), radial(circle,#a,rgba(..)).
canvas(w,h,bg,seconds) rect(name,x,y,w,h,c) circ(name,x,y,r,c) create("ellipse",name,x,y,width=,height=,color=) text(name,x,y,s,size,c,fontFamily=) path(name,pts,fill,stroke,sw,closed=True) ell(cx,cy,rx,ry) spline(pts,n,closed)=pts
title(name,s,x,y,size,c|[per line],t,how,font,edge=c,tilt=deg,arc=deg)->names; \\n=new line. label(name,s,x,y,size,plate,c,t,tilt=)
Fonts: Luckiest Guy, Lilita One, Bungee, Fredoka; Anton, Archivo Black, Oswald; Playfair Display, Cormorant Garamond; Shrikhand; Space Grotesk, Poppins; Caveat.
SHOTS: act(t,bg,"up|down|wipe|iris|fade|cut"): bg and all made after it are the new shot, in place by t. Its main thing needs no enter: no blank frame.
MOTION, adds up; names=one or a list: enter(names,t,how,d,each=.05) pop rise drop slam left right fade spin grow; leave(names,t,how,d) fade up down left right shrink; drift(names,dx,dy,t,d,s=scale,r=deg,how="linear|smooth|out"); sway(names,deg,dx=,dy=,s=.05,every=s) Several parts as one: group(name,[names],pivot=(x,y)), then move the group. Path that draws: kf(name,[t0,t1],trimEnd=[0,1]).
WORLD: rays(name,x,y,r,c,n,turn=deg) ground(name,y,amp,c,seed,sharp=True,x1=right end if it drifts)->fn(x)=height tree(name,x,y,h,c,"pine|round")->names cloud(name,x,y,w) light(name,x,y,r,"r,g,b",a) shade(a=.7,edge="all|top|bottom") burst(name,x,y,t,[colours],r=) shadow(name,x,y,w) grain(24)
PHOTO: photo(name,"assets/x.png",[(t,zoom,u,v),(t,zoom,u,v,"cut")..]) u,v 0-1 of the picture.
PEOPLE: figure(name,runner(x,groundY,h,hop=[(t,px)]),h=,top=,legs=,skin=,hair=) runs; walker(x,groundY,h); acting(x,groundY,h,[(t,"idle|wave|point|cheer|hold|phone|sit|bow")]); or keys [(t,dict(hip=(x,y),lean=,hand=,hand2=,foot=,foot2=))], leg .47h, arm .38h. face(name,x,y,size,"happy|joy|wow|sleepy",blink=[t]).
morph(name,fn(t)->pts,frames(D,.05),c) math, random, ease(t0,t1,t) are in.`}`;
}

/** The security boundary leads every set, so an agent knows which tools are behind a switch before its first call. */
export function serverInstructions(toolkit: ToolkitProfile, loaded: readonly string[] = []): string {
  // Its one drawing tool is behind no switch: what a drawing runs in is sealed off (draw/sandbox.ts).
  if (toolkit === 'draw') return drawInstructions();
  if (toolkit === 'minimal') return `${securityBoundaryNotice()}\n\n${designText(helpersDir(), loaded)}`;
  return `${securityBoundaryNotice()}\n\n${BY_TOOLKIT[toolkit] ?? GENERAL_INSTRUCTIONS}`;
}

/** How tools loaded beside the drawing ones are used with them. The way of working told at the start stays the only one. */
export function besideDrawing(added: readonly string[]): string {
  const sound = added.includes('pinepaper_sound');
  return `Everything you were told about drawing still holds. A drawing is a file of its own; these tools work on the open scene instead.
Mostly what a loaded tool makes (a map, a chart, a diagram): build it in the scene. Size the page first (set_canvas_size in pinepaper_agent_batch_execute), call the tool, add the rest with pinepaper_agent_batch_execute (no clearCanvas), look once with pinepaper_browser_screenshot, then pinepaper_agent_export.
Anything else: draw it with pinepaper_draw.${sound ? '\nMusic or an effect for a film you draw: pinepaper_sound sequence (or create) places the sounds, render_soundtrack saves them as one file, and pinepaper_draw takes that file as audio.' : ''}`;
}
