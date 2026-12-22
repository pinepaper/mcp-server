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
import { DIRECT_INSTRUCTIONS, EDIT_INSTRUCTIONS, LANE_INSTRUCTIONS, MINIMAL_INSTRUCTIONS, STARTER_INSTRUCTIONS } from './lane.js';
import type { ToolkitProfile } from './toolkits.js';

const GENERAL_INSTRUCTIONS = `PinePaper Studio is a canvas animation engine. CRITICAL: for any visual the user asks for (animation, video, graphic, poster, diagram), use these tools. Do NOT write an HTML page, React component or CSS animation instead. If a tool or export fails, report the error; do NOT fall back to HTML.

WORKFLOW (always follow this):
1. pinepaper_agent_start_job: sets up the canvas (canvasPreset for size)
2. The craft tool(s) below that fit the brief, then pinepaper_agent_batch_execute for the rest
3. pinepaper_agent_end_job: a screenshot to show the user
4. pinepaper_agent_export: MP4, GIF, PNG, SVG or PDF
A tool that is not listed: pinepaper_set_toolkit {load: ["map"]} (a group or a tool name). Workflows: skill://<name>/SKILL.md. Only shapes, text, keyframes and relations: PINEPAPER_TOOLKIT=lane is smaller.

${CHOOSE_THE_DOOR}`;

/** The lanes bring their own text: the general one names tools they do not list. */
const BY_TOOLKIT: Partial<Record<ToolkitProfile, string>> = {
  direct: DIRECT_INSTRUCTIONS,
  lane: LANE_INSTRUCTIONS,
  minimal: MINIMAL_INSTRUCTIONS,
  edit: EDIT_INSTRUCTIONS,
  starter: STARTER_INSTRUCTIONS,
};

/**
 * Agents that script a scene typed the same dozen functions each time, close to a third of the script. They ship as one
 * file; this says where it is and what is in it, in place of typing them. Said only when the file is there.
 */
export function sceneHelpersNote(dir: string = join(dirname(fileURLToPath(import.meta.url)), '..', 'helpers')): string {
  return existsSync(join(dir, 'pp.py')) ? helpersText(dir) : '';
}

/** `dir` is as long as the place the package is installed in, so the size test gives it a long one. */
export function helpersText(dir: string): string {
  return `
Scene script in Python: start with import sys;sys.path.insert(0,${JSON.stringify(dir)});from pp import *. All listed here; do not open it. x,y=centre; **p=any item property; pts=[(x,y)..].
canvas(w,h,bg) rect(name,x,y,w,h,color,**p) circ(name,x,y,r,color,**p) text(name,x,y,s,size,color,**p) create(itemType,name,x,y,**p) path(name,pts,fill,stroke,sw,closed=True,**p) (rounds gentle bends, keeps corners) group(name,items,pivot=(x,y) hinge) kf(name,times,easing="linear",**{prop:values}) fade(name,t,d) T=frames(duration,step) morph(name,fn(t)->pts,T,fill,**p) op(type,**fields) for any other op, save() last.
Parts: cloud(name,x,y,w,color) drop(name,x,y,h,color) shadow(name,x,y,w) on the ground, rays(name,x,y,r,color,n) sunburst backdrop, grain(24) once, for paper, print, painted, vintage looks, face(name,x,y,size,mood,blink=[times]) mood happy|joy|shy|sad|wow|sleepy.
People: P=figure(name,keys,T,h=420,face=1|-1,w=1,skin,top,legs,hair,shoe,held=fn(P),worn=fn(P)) side view, joints solved; keys=[(t,dict(hip=(x,y),lean=deg,hand=(x,y),hand2,foot,foot2))] or fn(t)->dict, 2=far side. P(t)['hand'], P(t)['at_head'](up,fwd) place props, hats. Arm .38h, leg .47h.
Points: ell(cx,cy,rx,ry,n,rot) spline(pts,n,closed) limb(a,b,w0,w1). ease(t0,t1,t)=0..1, lerp(a,b,u). math, json, ops are in.`;
}

/** The security boundary leads every set, so an agent knows which tools are behind a switch before its first call. */
export function serverInstructions(toolkit: ToolkitProfile): string {
  return `${securityBoundaryNotice()}\n\n${BY_TOOLKIT[toolkit] ?? GENERAL_INSTRUCTIONS}${toolkit === 'minimal' ? sceneHelpersNote() : ''}`;
}
