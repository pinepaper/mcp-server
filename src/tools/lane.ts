/**
 * THE AGENT LANE (PINEPAPER_TOOLKIT=lane): eight tools that build, animate, pattern, export and check a scene, give it
 * timed or clicked events, and start it over, plus pinepaper_set_toolkit to load more tools onto it, with
 * the lessons an agent otherwise learns by failing folded into the descriptions of the tools they belong to.
 *
 * Why it exists: an agent given the default surface loads ~170 tool schemas and can still need a
 * separate lessons file to build a simple titled animation — the keyframe shape, the words of a text going in
 * properties, a position being the item's centre. The lane makes the contract small enough to read whole (≤ 10k
 * tokens, tools + instructions), and correct enough that nothing outside it is needed.
 *
 * Every lane tool is an EXISTING tool with its existing handler. The lane changes only what the agent is shown: a
 * description written for this surface, and an input schema that is a strict subset of the tool's full one (so any
 * call the lane teaches is a call the full server accepts; lane.test.ts holds that). Nothing here is a second
 * implementation, and a lane call is billed, validated and reported exactly as the same call on the full surface.
 */

import { expressionGrammarText } from './expression-grammar.js';
import { PATTERN_KINDS } from './engine-lists.js';
import { ALLOW_STALE_BUILD_PROPERTY } from './stale-build-guard.js';

/**
 * The lane's tools. The first five are the lane as it shipped, in the order an agent uses them; O10 (mcp-server#29)
 * added the two after them, appended so nothing a lane client had moves: events (timed and clicked; their reactions
 * ride in the batch as relation ops) and clearing (start over, so a replay gets the same ids). #36 appended custom
 * relations: one definition drives many items, and a parameter edit is one call instead of a keyframe rebuild.
 * pinepaper_set_toolkit is appended last: a client offers the model only listed tools, so without it on the list an
 * agent on the lane could not load the tools a skill names. Its lane schema is `load` alone.
 */
export const LANE_TOOL_NAMES = [
  'pinepaper_agent_batch_execute', // create / batch, with names
  'pinepaper_keyframe_animate',    // animate / keyframe
  'pinepaper_pattern',             // pattern (relations ride in the batch)
  'pinepaper_agent_export',        // render / export, with the file receipt
  'pinepaper_lint_scene',          // inspect / lint
  'pinepaper_event',               // events: timed (at) or fired by a click / key (O10)
  'pinepaper_clear_canvas',        // start over (O10)
  'pinepaper_register_custom_relation', // a motion of your own, bound in the batch (mcp-server#36)
  'pinepaper_set_toolkit',         // load more tools onto the lane: a skill's load list (the only way to reach them)
] as const;

/** The one keyframe shape, said once and used by both tools that take keyframes. */
const KEYFRAME_RULE = `Keyframe: {"time": s, "properties": {…}, "easing"?: name} — values go INSIDE properties: {"time":1,"properties":{"opacity":1}}, not {"time":1,"opacity":1}. Easing: linear (default), easeIn, easeOut, easeInOut, easeOutBack, easeInOutCubic, easeOutBounce, spring, hold. Keyable: x, y, opacity, scale, scaleX, scaleY, rotation, fillColor, strokeColor, strokeWidth, width, height, radius, fontSize, trimEnd (0→1).`;

/** Read by the model before any tool: what the lane is, the order of work, and what it cannot do. */
export const LANE_INSTRUCTIONS: string = `PinePaper Studio, agent lane (9 tools): build animated scenes on a live canvas and export files in minimal round-trips.

WORKFLOW (1-call pipeline):
1. Write a short generator script -> ./scene.batch.json in the export dir, OR compose inline ops. Skip reading mcp.json or inspecting bin/, and do NOT run ffprobe or extract frames with ffmpeg. Keep batches compact (<= 300 ops): use create_many for particles/bars/speckles and compound SVG pathData for merged strokes instead of 500+ create ops.
2. Call pinepaper_agent_batch_execute ONCE with { clearCanvas: true, operationsFile: "scene.batch.json", export: { format: "mp4", fps: 30, duration: 4, outputPath: "output.mp4", contactSheet: "sheet.png" } } (batch + clear + export + 2x2 contact sheet in ONE turn; omit separate pinepaper_clear_canvas, pinepaper_lint_scene, PNG previews, or shell cp/ffmpeg calls). Use ONE timeline op (plus create_many velocities) for scene motion — NEVER target the same item/glob with both keyframe_animate and timeline.
3. result.export already verifies filePath, fileSize, width, height, fps, durationS, frames, and outputMoves — do NOT run ffprobe, avmediainfo, or ls -la. Inspect sheet.png once and stop immediately if clean (max 1 targeted polish pass only for a real defect).
Craft & Prompt fidelity: NEVER add titles/captions/labels unless explicitly asked. Left-aligned labels: set justification:"left" and anchor:"top-left". Dashboards: asymmetric bento hierarchy with native properties.counter + tabularFigures:true on KPI metrics and live badges (e.g. 0->1.92M, 0->18.4 ms, 0->312, 0%->84%), distinct micro-viz per card (two-series bars, histogram + dashed p99 line, multi-status create_many dot matrix with per-item {x,y,color}), and hero curve chart with gridlines, dashed avg reference, linear(180deg, rgba(...,0.32), transparent) area fill, x-axis timestamps, and live pill.
Kinetic typography (multi-word/beat): NEVER show the closing lockup at t=0. Partition scenes into 4 beats by properties.name (b1-*, b2-*, b3-*, lockup-*; a timeline pattern matches names, not ids): b1-* at opacity:1 and b2-*/b3-*/lockup-* at opacity:0; hard-cut every 0.55–0.7s via timeline duration:0 ({"to":"b1-*","vars":{"opacity":0},"duration":0,"at":0.65},{"to":"b2-*","vars":{"opacity":1},"duration":0,"at":0.65}), flipping a 3-tone palette (b*-bg) + unique per-word motion metaphor (0.25–0.38s expo.out/power3.out). Single editorial bumpers: 3–4x scale contrast (14–18px eyebrow vs 72–110px display), subtle 0.06–0.12 grid hairlines, translucent fluted glass reeds (create_many strips, blendMode:"screen"), coordinate footer, and create_many speckles (never 200 individual create:circle ops).
Scenic water, wildlife & light: lakes/oceans/lagoons use sky on background + 1 itemType:"shader" ({shader:"water",shaderPalette:0|1|2,shaderIntensity:0.5-1,shaderTint:"#rrggbb",shaderSunX:0..1,behind:true}) (no opaque water-tint/150 glints) + add_filter("water_ripple",{amplitude:9,speed:2.4},namePattern:"refl-*"); split stag-body + turning stag-head; birds use path properties.flap:{speed:2,phase:0} + smooth arc/glide (NO scaleY); pulse sun/beams, cloud-*+roughen, two-tone facets, mist-*/cloud-* drift, camera_animates, fog/noise. Name items (no $N).
Use relation ops (camera_animates, time_expression, or pinepaper_register_custom_relation under PINEPAPER_ALLOW_CODE=1) for smooth motion, and pinepaper_event + pinepaper_clear_canvas only for standalone events/resets.
Units: px top-left, y down; seconds; degrees; "#rrggbb" or "linear(180deg,#a,#b)". Atomic batch rolls back on failure. MORE TOOLS (characters, maps, diagrams, audio, a skill's list): pinepaper_set_toolkit {"load":["map"]} adds a tool group or a tool by name to this lane at once.`;

interface LaneTool {
  description: string;
  inputSchema: Record<string, unknown>;
}

const POSITION = {
  type: 'object',
  properties: { x: { type: 'number' }, y: { type: 'number' } },
};

const KEYFRAMES = {
  type: 'array',
  items: {
    type: 'object',
    properties: {
      time: { type: 'number' },
      properties: { type: 'object' },
      easing: { type: 'string' },
    },
    required: ['time', 'properties'],
  },
};

const KEYS = { type: 'object' };

export const LANE_TOOLS: Readonly<Record<(typeof LANE_TOOL_NAMES)[number], LaneTool>> = {
  pinepaper_agent_batch_execute: {
    description: `Execute ops in ONE call (returns itemIds; pass operations:[...] OR operationsFile:"scene.batch.json" inside the export dir for script-generated scenes). "$0", "$1", … index items created in order (create and group ops count; create_many entries increment "$N").

Ops:
{"type":"set_canvas_size","width":1920,"height":1080}
{"type":"set_background","backgroundColor":"#0b1026"}
{"type":"create","itemType":"text","position":{"x":200,"y":130},"properties":{"content":"SIGNAL / NOISE","fontSize":72,"color":"#ffffff","anchor":"top-left","name":"title"}}
{"type":"create","itemType":"text","position":{"x":120,"y":200},"properties":{"content":"0.00M","fontSize":52,"color":"#ffffff","anchor":"top-left","tabularFigures":true,"counter":{"from":0,"to":1.92,"decimals":2,"suffix":"M","start":0.3,"duration":1.8,"easing":"easeOutCubic","tabular":true},"name":"kpi-1"}}
{"type":"create","itemType":"circle","position":{"x":300,"y":600},"properties":{"radius":40,"color":"#22d3ee","name":"dot"}}
{"type":"create","itemType":"rectangle","position":{"x":260,"y":900},"properties":{"width":120,"height":280,"color":"#38bdf8","anchor":"bottom-left","name":"bar-1"}}
{"type":"create","itemType":"path","properties":{"segments":[[0,580],[420,490],[860,560],[1280,500],[1280,720],[0,720]],"closed":true,"smooth":true,"fillColor":"#2d5a4c","name":"hill"}}
{"type":"create","itemType":"shader","position":{"x":640,"y":580},"properties":{"shader":"water","shaderPalette":1,"shaderIntensity":0.7,"width":1280,"height":280,"behind":true,"name":"water-surface"}}
{"type":"create_many","itemType":"circle","name":"dot","properties":{"radius":4},"items":[[10,60],{"x":18,"y":60,"color":"#f472b6"}]}
{"type":"keyframe_animate","itemId":"$0","keys":{"time":[0,1],"x":[100,400],"y":[300,null],"easing":"easeOut"}}
{"type":"timeline","defaults":{"ease":"power2.out"},"tweens":[{"to":"bar-*","from":{"scaleY":0},"vars":{"scaleY":1},"duration":0.8,"at":0.5,"stagger":0.15}]}
{"type":"pattern","action":"create","id":"wave","kind":"phase_wave","members":{"names":"bar-*"},"params":{"amplitude":12,"period":1.2,"wavelength":5}}
{"type":"relation","sourceId":"$1","targetId":"$2","relationType":"orbits","relationOptions":{"radius":260,"speed":0.1667}}
{"type":"relation","sourceId":"camera","relationType":"camera_animates","relationOptions":{"keyframes":[{"time":0,"zoom":1,"focus":[640,360],"easing":"easeInOut"},{"time":4,"zoom":1.055,"focus":[658,354]}],"duration":4}}
{"type":"modify","itemId":"item_3","properties":{"color":"#f472b6"}}
{"type":"relation","sourceId":"item_9","targetId":"$0","relationType":"on_event_set_visibility","relationOptions":{"visible":true}}
{"type":"relation","sourceId":"$1","targetId":"item_9","relationType":"on_click_fire"}
{"type":"add_filter","filterType":"blur","params":{"radius":8},"namePattern":"p-*"}

Rules:
- position {x,y} goes at the op's top level; item props go inside properties.
- position is the item's CENTRE (use properties.anchor "top-left" etc. for edges; bottom-anchored bars scale upward with scaleY).
- ${KEYFRAME_RULE}
- keys: columnar track ("time":[...],"time":{"step":0.033333,"count":180}); null skips. create_many: [x,y] or [x,y,vx,vy] + duration. timeline: GSAP JSON (do not mix with keyframe_animate on same item).
- Name items (properties.name) or set properties.id (for replay after pinepaper_clear_canvas). Stroke without color = outline. set_canvas_size first. atomic (default true) rolls back creates on error.
- Relations: orbits, follows, attached_to, points_at, moves_along_path, time_expression (${expressionGrammarText()}); sourceId "dot-*" binds globs; update: true edits params.
- Events (item_9 from pinepaper_event): on_event_set_visibility {visible}, on_event_set_color {color}, on_event_set_property {property,value}; triggers: on_click_fire, on_pointer_enter_fire, on_key_fire {key}. Hidden starts with properties.visible: false.

itemType: text, circle, rectangle, ellipse, star, triangle, polygon, line, arc, path, hexagon, diamond, arrow, heart, shader, field.
Tips: NEVER add unrequested titles/text; set_background/fillColor take "#rrggbb", "linear(180deg,#a,#b)", or "radial(circle, #a, #b)"/"radial(ellipse closest-side at 50% 40%, #a, transparent)"; dashboards use properties.counter + tabularFigures:true on KPI numbers, multi-status create_many dot matrices, card micro-charts, and gridlines + gradient area fill under trimEnd curves; editorial uses 3–4x scale contrast + create_many fluted screen reeds/speckles (1–3 ops); landscapes use shader:"water" ({shaderPalette:0|1|2,shaderIntensity:0.5-1,shaderTint:"#rrggbb",shaderSunX:0..1,behind:true}) (no opaque water-tint/150 glints) + water_ripple({amplitude:9,speed:2.4},namePattern:"refl-*"), stag-body+head, bird path flap:{speed:2,phase:0}+arc (NO scaleY birds), pulsing sun/beams, cloud-* roughen(28,blur:2), two-tone facets, fog({color:"#f6d9ac",frequencyX:0.007,frequencyY:0.028,blur:10},namePattern:"mist-*"), roughen(10,namePattern:"ridge-*"), noise(intensity:8,refresh:0), vignette, radial(...) halos — named refs (no $N), 1 timeline (no keyframe_animate mix); bare eases (power2.out,back.out).`,
    inputSchema: {
      type: 'object',
      properties: {
        operations: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              type: { type: 'string', enum: ['set_canvas_size', 'set_background', 'create', 'create_many', 'modify', 'delete', 'group', 'keyframe_animate', 'relation', 'timeline', 'pattern', 'add_filter', 'apply_effect'] },
              width: { type: 'number' },
              height: { type: 'number' },
              preset: { type: 'string' },
              backgroundColor: { type: 'string' },
              itemType: { type: 'string' },
              position: POSITION,
              properties: { type: 'object' },
              itemId: { type: 'string' },
              itemIds: { type: 'array', items: { type: 'string' } },
              groupName: { type: 'string' },
              filterType: { type: 'string' },
              layer: { type: 'string' },
              namePattern: { type: 'string' },
              effectType: { type: 'string' },
              effectParams: { type: 'object' },
              keyframes: KEYFRAMES,
              keys: KEYS,
              items: { type: 'array' },
              name: { type: 'string' },
              append: { type: 'boolean' },
              sourceId: { type: 'string' },
              update: { type: 'boolean' },
              targetId: { type: ['string', 'null'] },
              relationType: { type: 'string' },
              relationOptions: { type: 'object' },
              tweens: { type: 'array', items: { type: 'object' } },
              defaults: { type: 'object' },
              duration: { type: 'number' },
              action: { type: 'string', enum: ['play', 'stop', 'seek', 'create', 'modify', 'remove'] },
              id: { type: 'string' },
              kind: { type: 'string', enum: [...PATTERN_KINDS] },
              members: {},
              params: { type: 'object' },
              window: { type: 'object', properties: { from: { type: 'number' }, to: { type: 'number' }, startTime: { type: 'number' }, endTime: { type: 'number' } } },
            },
            required: ['type'],
          },
        },
        operationsFile: { type: 'string' },
        clearCanvas: { type: 'boolean' },
        export: {
          type: 'object',
          properties: {
            format: { type: 'string' },
            duration: { type: 'number' },
            fps: { type: 'number' },
            quality: { type: 'string', enum: ['draft', 'standard', 'high'] },
            platform: { type: 'string' },
            encoder: { type: 'string' },
            bitDepth: { type: 'number' },
            outputPath: { type: 'string' },
            contactSheet: { oneOf: [{ type: 'boolean' }, { type: 'string' }] },
          },
          additionalProperties: true,
        },
        atomic: { type: 'boolean' },
      },
    },
  },

  pinepaper_keyframe_animate: {
    description: `Animate an existing item (itemId from itemIds). Replaces track unless append: true.
Values go INSIDE properties: {"time":1,"properties":{"opacity":1}}, not {"time":1,"opacity":1}. Dense tracks can use keys: {"time":[0,1],"x":[100,400]}.
EXAMPLE: {"itemId":"item_2","keyframes":[{"time":1,"properties":{"x":300}},{"time":7,"properties":{"x":1620},"easing":"easeInOut"}]}`,
    inputSchema: {
      type: 'object',
      properties: {
        itemId: { type: 'string' },
        keyframes: KEYFRAMES,
        keys: KEYS,
        append: { type: 'boolean' },
      },
      required: ['itemId'],
    },
  },

  pinepaper_pattern: {
    description: `Move named items with one stored pattern (phase_wave, stagger, ring, orbit).
members: {"names":"bar-*"}, {"ids":[...]}, {"tag":"..."}, or id array. Actions: create, modify, remove, list, get.
EXAMPLE: {"action":"create","id":"wave","kind":"phase_wave","members":{"names":"bar-*"},"params":{"amplitude":12,"period":1.2,"wavelength":5}}`,
    inputSchema: {
      type: 'object',
      properties: {
        action: { type: 'string', enum: ['create', 'modify', 'remove', 'list', 'get'] },
        id: { type: 'string' },
        kind: { type: 'string', enum: [...PATTERN_KINDS] },
        members: {
          oneOf: [
            { type: 'array', items: { type: 'string' } },
            { type: 'object', properties: { names: { oneOf: [{ type: 'string' }, { type: 'array', items: { type: 'string' } }] }, ids: { type: 'array', items: { type: 'string' } }, tag: { type: 'string' } } },
          ],
        },
        params: { type: 'object' },
        window: { type: 'object', properties: { from: { type: 'number' }, to: { type: 'number' }, startTime: { type: 'number' }, endTime: { type: 'number' } } },
      },
      required: ['action'],
    },
  },

  pinepaper_agent_export: {
    description: `Render scene to file and return File path + file {sha256, bytes} + video.frames {fed, distinct}.
Video needs format, duration (duration defaults to 5 s), fps: {"format":"mp4","duration":8,"fps":30}. Still: {"format":"png","time":4}.`,
    inputSchema: {
      type: 'object',
      properties: {
        format: { type: 'string', enum: ['mp4', 'webm', 'gif', 'png', 'svg', 'pdf'] },
        platform: { type: 'string', enum: ['auto', '4k', 'youtube', 'instagram'] },
        resolution: { type: 'string', enum: ['720p', '1080p', '1440p', '4k'] },
        scale: { type: 'number' },
        duration: { type: 'number' },
        fps: { type: 'number' },
        time: { type: 'number' },
        deterministic: { type: 'boolean' },
        allowStaleBuild: ALLOW_STALE_BUILD_PROPERTY,
        perScene: { type: 'boolean' },
        outputPath: { type: 'string' },
        contactSheet: { oneOf: [{ type: 'boolean' }, { type: 'string' }] },
      },
      required: ['format'],
    },
  },

  pinepaper_event: {
    description: `Create timed/triggered event channel (returns eventId for batch relation ops).
{"action":"create","name":"reveal","at":2}
{"action":"create","name":"blink","at":[1,3,5]}
{"action":"create","name":"tap"}
{"action":"pulse","eventId":"item_9"}`,
    inputSchema: {
      type: 'object',
      properties: {
        action: { type: 'string', enum: ['create', 'pulse'] },
        name: { type: 'string' },
        at: { oneOf: [{ type: 'number' }, { type: 'array', items: { type: 'number' } }] },
        eventId: { type: 'string' },
      },
      required: ['action'],
    },
  },

  pinepaper_clear_canvas: {
    description: `Clear items, events, keyframes and relations (keeps canvas size); ids restart at item_1.`,
    inputSchema: { type: 'object', properties: {} },
  },

  pinepaper_register_custom_relation: {
    description: `Requires PINEPAPER_ALLOW_CODE=1 (else use time_expression in batch). Register JS relation (computeFunction(fromPosition,toPosition,params,delta,time), applyFunction(item,target,computed,params) — pass function body or arrow/function expression; params: {k:{type,default}} or {k:default}) and bind via relation op ("dot-*" sets index & count).`,
    inputSchema: {
      type: 'object',
      properties: {
        name: { type: 'string' },
        params: { type: 'object' },
        computeFunction: { type: 'string' },
        applyFunction: { type: 'string' },
        description: { type: 'string' },
      },
      required: ['name', 'computeFunction', 'applyFunction'],
    },
  },

  pinepaper_lint_scene: {
    description: `Read-only scene check: returns relations, customRelations (withSource: true), edit ops (only:'edit'), clipping warnings, density and suggestions.`,
    inputSchema: {
      type: 'object',
      properties: {
        cap: { type: 'number' },
        only: { type: 'string', enum: ['edit'] },
        withSource: { type: 'boolean' },
      },
    },
  },

  pinepaper_set_toolkit: {
    description: `Add tools to this lane for the session; the list updates at once. load: tool groups or tools by name (a skill's SKILL.md gives its list). An unknown name refuses the whole call.
EXAMPLE: {"load":["map","diagram"]}`,
    inputSchema: {
      type: 'object',
      properties: {
        load: { type: 'array', items: { type: 'string' } },
      },
      required: ['load'],
    },
  },
};

interface ToolLike {
  name: string;
  description?: string;
  inputSchema: unknown;
}

/** The edit profile (#43): an agent changing a scene that exists reads it with lint, changes it with the batch. */
export const EDIT_TOOL_NAMES = [
  'pinepaper_lint_scene',
  'pinepaper_agent_batch_execute',
  'pinepaper_register_custom_relation',
  'pinepaper_agent_export',
] as const;

/** Read by an editing agent before any tool. */
export const EDIT_INSTRUCTIONS: string = `PinePaper Studio, edit profile: four tools for changing a scene that is already on the canvas.

1. pinepaper_lint_scene { only: 'edit' } first. Its edit section lists every relation with the exact op that changes it, complete as given (you do not need the batch op schema to send it), every custom motion (add withSource: true for the complete call that redefines one), and for a group bound by a name pattern ("dot-*"), the ops that add or remove a member.
2. Send those ops, with your values, in ONE pinepaper_agent_batch_execute call.
3. pinepaper_agent_export to render; perScene: true on a scene chain renders only what changed.
Change a custom motion's formula by sending its pinepaper_register_custom_relation call again with the new body (the server must be started with PINEPAPER_ALLOW_CODE=1).
Units: pixels, top-left origin, y down; seconds; degrees. Report a tool error as it is.`;

/**
 * The starter profile (PINEPAPER_TOOLKIT=starter): the five tools the lane shipped with, for a first scene. It shows
 * only what these five can reach, so an agent is never told to call a tool it does not have.
 */
export const STARTER_TOOL_NAMES = LANE_TOOL_NAMES.slice(0, 5) as readonly (typeof LANE_TOOL_NAMES)[number][];

/** Read by the model before any tool. */
export const STARTER_INSTRUCTIONS: string = `PinePaper Studio, starter profile: five tools that build an animated scene on a live canvas and export it to a file.

ORDER OF WORK:
1. pinepaper_agent_batch_execute: ONE call with the canvas size, the background, every item, their keyframes and any relations.
2. pinepaper_lint_scene: check the scene before exporting (text running off the frame, unrelated items).
3. pinepaper_agent_export: format, duration and fps for a video. It returns the file path and the file's sha256 (a small SVG comes back inline).
Use pinepaper_keyframe_animate to re-key one item afterwards, and pinepaper_pattern to move many named items with one declaration.
MOTION THAT IS A FUNCTION OF TIME (a bob, a pulse, a sweep, a wave) is a time_expression relation op in the batch, not hundreds of keys.

UNITS: pixels, top-left origin, y down; time in seconds; angles in degrees; colours as "#rrggbb".
Every call acts on the live canvas at once: re-sending a batch ADDS its items again, so delete them first to replay it.
Report a tool error as it is; do not write HTML or other code instead of these tools.
Events, starting over and custom relations are in the eight-tool lane, PINEPAPER_TOOLKIT=lane. For characters, styled scenes, maps, diagrams or sound, the full surface is PINEPAPER_TOOLKIT=agent.`;

/** The lane's batch and lint descriptions, without the tools this profile leaves out. */
const STARTER_DESCRIPTIONS: Partial<Record<string, string>> = {
  pinepaper_agent_batch_execute: LANE_TOOLS.pinepaper_agent_batch_execute.description
    .split('\n')
    .filter((line) => !/on_event_|on_click_fire|pinepaper_event/.test(line))
    .join('\n')
    .replace(/ after pinepaper_clear_canvas/g, ''),
  pinepaper_lint_scene: LANE_TOOLS.pinepaper_lint_scene.description
    .replace('each pinepaper_register_custom_relation definition the scene uses', 'each custom definition the scene uses'),
};

/** The lane (or another set of lane tools): in order, each shown with its lane description and schema. */
/**
 * The edit profile's batch description (#43). The lane's is 6 KB of op examples for BUILDING a scene; an editing
 * agent sends the ops lint_scene hands it, so it gets those rules and the few shapes an edit adds, nothing more.
 * The schema is the lane's, unchanged.
 */
export const EDIT_BATCH_DESCRIPTION: string = `Change the scene in ONE call. Send the ops pinepaper_lint_scene { only: 'edit' } gave you, as given, with your values in relationOptions; they are complete (a group's change, addMember and removeMember ops included). Ops run in order; "$0", "$1" are the items this call made.

Other shapes an edit may need:
{"type":"modify","itemId":"dot-3","properties":{"x":480,"color":"#ff5252"}}
{"type":"delete","itemId":"dot-3"}
{"type":"create","itemType":"circle","position":[480,300],"properties":{"radius":10,"name":"dot-21"}}
{"type":"keyframe_animate","itemId":"title","keyframes":[{"time":0,"properties":{"opacity":0}},{"time":1,"properties":{"opacity":1}}]}
A relation op with update: true changes that relation's options in place; without it, a second relation is added.
Units: pixels, top-left origin, y down; seconds; degrees. atomic (default true): a failure undoes the whole call. The reply lists failures and notes; verbose: true lists every op.`;

const EDIT_DESCRIPTIONS: Partial<Record<string, string>> = { pinepaper_agent_batch_execute: EDIT_BATCH_DESCRIPTION };

export function applyLane<T extends ToolLike>(tools: T[], names: readonly string[] = LANE_TOOL_NAMES): T[] {
  const byName = new Map(tools.map((t) => [t.name, t]));
  const overrides = names === EDIT_TOOL_NAMES ? EDIT_DESCRIPTIONS : names === STARTER_TOOL_NAMES ? STARTER_DESCRIPTIONS : {};
  const out: T[] = [];
  for (const name of names as readonly (typeof LANE_TOOL_NAMES)[number][]) {
    const tool = byName.get(name);
    if (!tool) continue;
    const description = overrides[name] || LANE_TOOLS[name].description;
    out.push({ ...tool, description, inputSchema: LANE_TOOLS[name].inputSchema } as T);
  }
  return out;
}

/** The contract an agent loads for the lane: the instructions plus the lane tools as tools/list sends them. */
export function laneContractText(tools: ToolLike[]): string {
  return LANE_INSTRUCTIONS + JSON.stringify(applyLane(tools));
}
