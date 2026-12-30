/**
 * What this computer cannot do, said so an agent can pass it on: what happened, what works here, and the hosted choice.
 *
 * The hosted service costs money and needs an account, so it is named only when something here failed or was slow, once, and
 * as the user's choice. Never beside 3D: whether the hosted service draws a drawing's 3D is not known here, so it is not offered for it.
 */
import { partsUsed } from './parts/index.js';

export const HOSTED_CHOICE = 'If this computer cannot do it, PinePaper Cloud (cloud.pinepaper.studio) runs on machines of its own. It is a separate, paid service: tell the user, and let them choose.';

/** How long a film may be expected to take to draw, before it is stopped up front rather than after a long wait. */
export const LONG_FILM_MS = 10 * 60_000;
const SLOW_FILM_MS = 90_000;

/**
 * The fixed quality of a drawn MP4 (H.264, 0 to 51, lower is better and larger). A target rate gave flat pages more than they
 * need and fast ones less; at this one files are about 40% smaller and their worst frame is closer to the drawing.
 */
export const DRAWN_MP4_QUALITY = 19;
/** Film grain is new in every frame, and at the quality above most of the file would go to it: a few steps less looks the same. */
export const GRAINY_MP4_QUALITY = 21;
/** The quality a drawing is filmed at. */
export const mp4QualityOf = (source: string): number => (partsUsed(source).includes('filmFinish') ? GRAINY_MP4_QUALITY : DRAWN_MP4_QUALITY);
/** What the sealed worker found when a drawing asked for 3D. `soft`: it runs, on the processor rather than a graphics chip. `scaled`: downscaled for a long film on the processor. */
export interface Graphics { asked: boolean; ok: boolean; soft: boolean; scaled?: boolean }

const minutes = (ms: number) => (ms < 90_000 ? `${Math.round(ms / 1000)} s` : `${Math.round(ms / 60_000)} minutes`);

/** Why a film is not started: its frames are too slow for this computer. Null when it may start. */
export function tooSlow(msPerFrame: number, frames: number, graphics?: Graphics, blurred = false): string | null {
  const ms = msPerFrame * frames;
  if (!(ms > LONG_FILM_MS)) return null;
  return `This would take about ${minutes(ms)} to draw on this computer (${Math.round(msPerFrame)} ms a frame, ${frames} frames), so it was not started.${graphics?.asked && graphics.soft ? ' It has no graphics chip the browser can use, so 3D runs on the processor.' : ''} Make it lighter: a smaller size, 24 fps, a shorter film, or fewer steps in the shader${blurred ? ', or no motionBlur (a fast frame is drawn many times)' : ''}.${graphics?.asked ? '' : ` ${HOSTED_CHOICE}`}`;
}

/** What to say beside a finished film about the computer it was made on. Empty on one that did all of it. */
export function deviceNotes(o: { graphics?: Graphics; asked: string; got?: string; tookMs: number }): string[] {
  const g = o.graphics, notes: string[] = [];
  if (g?.asked && !g.ok) notes.push(`This computer's browser has no 3D (WebGL), so the 3D parts were not drawn: look at the sheet, and draw them flat if anything is missing. For the 3D itself, use a computer with a current Chrome and its graphics turned on.`);
  if (g?.asked && g.soft && g.scaled) notes.push(`3D shaders ran at 720p internal resolution on the processor for this long film and upscaled cleanly; use a GPU-enabled Chrome or fewer shader steps for full native 3D resolution.`);
  if (o.got && o.got !== o.asked) notes.push(`This browser cannot make a ${o.asked.toUpperCase()} at this size, so the film is a ${o.got.toUpperCase()}. A current Google Chrome usually can.`);
  if (o.tookMs > SLOW_FILM_MS) notes.push(`It took ${minutes(o.tookMs)} on this computer${g?.asked && g.soft ? ', which draws 3D without a graphics chip' : ''}. A smaller size, 24 fps, or draft:true for checks is quicker.`);
  return notes;
}

/** Wall-clock discipline guidance after a full export of a long film (>15 s). */
export function renderDisciplineNote(o: { still: boolean; draft: boolean; duration: number; tookMs: number; faults: number; fullLongCount: number; totalLongMs: number }): string | null {
  if (o.still || o.draft || !(o.duration > 15)) return null;
  if (o.fullLongCount >= 2) return `Already rendered ${o.fullLongCount} full long exports (${Math.round(o.totalLongMs / 1000)} s total). Stop here unless a visible defect remains on the sheet; use draft:true before any further full render.`;
  if (o.faults === 0 && o.tookMs >= 30_000) return `Clean full render (0 text/layout faults, ${Math.round(o.tookMs / 100) / 10} s). Stop here if the contact sheet matches the brief; use draft:true before another full export.`;
  return null;
}
