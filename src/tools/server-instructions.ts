/**
 * What a client is told before its first call, by toolkit.
 *
 * Held to MAX_SERVED_TEXT like a tool description: the general text ran past it, and what was cut was its end, the
 * order of work and the export step. So the order of work now comes before the door table, the longest part.
 */
import { securityBoundaryNotice } from '../utils/capabilities.js';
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

/** The security boundary leads every set, so an agent knows which tools are behind a switch before its first call. */
export function serverInstructions(toolkit: ToolkitProfile): string {
  return `${securityBoundaryNotice()}\n\n${BY_TOOLKIT[toolkit] ?? GENERAL_INSTRUCTIONS}`;
}
