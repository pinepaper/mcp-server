/**
 * THE AGENT LANE (PINEPAPER_TOOLKIT=lane): eight tools that build, animate, pattern, export and check a scene, give it
 * timed or clicked events, and start it over, with
 * the lessons an agent otherwise learns by failing folded into the descriptions of the tools they belong to.
 *
 * Why it exists (owner, 2026-10-26): an agent given the default surface loads ~170 tool schemas and still needed a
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
] as const;

/** The one keyframe shape, said once and used by both tools that take keyframes. */
const KEYFRAME_RULE = `A keyframe is {"time": seconds, "properties": {…}, "easing"?: name}. The values go INSIDE properties, never beside time: {"time":1,"properties":{"opacity":1}}, not {"time":1,"opacity":1} (refused). easing shapes the move ARRIVING at that key: linear (default), easeIn, easeOut, easeInOut, easeOutBack, easeInOutCubic, easeOutBounce, spring, hold. Before its first key an item holds the first key's values; after its last, the last key's. Keyable: x, y (the centre), opacity, scale, scaleX, scaleY, rotation (degrees), fillColor, strokeColor, strokeWidth, width, height, radius, fontSize, trimEnd (0→1 draws a path on).`;

/** Read by the model before any tool: what the lane is, the order of work, and what it cannot do. */
export const LANE_INSTRUCTIONS: string = `PinePaper Studio, agent lane: eight tools that build an animated scene on a live canvas and export it to a file.

ORDER OF WORK:
1. pinepaper_agent_batch_execute: ONE call with the canvas size, the background, every item, their keyframes and any relations.
2. pinepaper_lint_scene: check the scene before exporting (text running off the frame, unrelated items).
3. pinepaper_agent_export: format, duration and fps for a video. It returns the file path and the file's sha256 (a small SVG comes back inline).
Use pinepaper_keyframe_animate to re-key one item afterwards, and pinepaper_pattern to move many named items with one declaration.
Something that happens AT a time or ON a click (show, hide, recolour): make the event with pinepaper_event first, then bind it in the batch with relation ops.
To start over, call pinepaper_clear_canvas: it empties the canvas and ids start again at item_1, so the same batch gives the same ids.
MANY ITEMS OR A DENSE TRACK cost less to send in their compact forms: a create_many op (shared properties once, then what differs per item) and keys on keyframe_animate (one list per property under one time list). They run as the long forms do.
MOTION THAT IS A FUNCTION OF TIME (a bob, a pulse, a sweep, a wave) is a relation, not keyframes: a track of hundreds of keys computed from a formula is the sign of the wrong route.
- One item: a relation op {"type":"relation","sourceId":"$0","relationType":"time_expression","relationOptions":{"property":"y","expression":"360 + 40*sin(2*PI*t)"}} with no targetId; property is x, y, rotation, opacity or scale.
- Many items, each offset (a wave across dots): define it once with pinepaper_register_custom_relation (on a server started with PINEPAPER_ALLOW_CODE=1), its formula reading params.index, and bind it to a name pattern (sourceId "dot-*"): each member gets index and count. Adding members later is the same op again.

UNITS: pixels, top-left origin, y down; time in seconds; angles in degrees; colours as "#rrggbb".
Every call acts on the live canvas at once: re-sending a batch ADDS its items again (clear first to replay it). A failed atomic batch removes the items it made, so fix it and send it again (edits it made to items that already existed stay: the result says so).
Report a tool error as it is; do not write HTML or other code instead of these tools.
This lane is for scenes built from shapes, text, keyframes and relations. For characters, styled scenes, maps, diagrams or sound, the full surface is PINEPAPER_TOOLKIT=agent.`;

interface LaneTool {
  description: string;
  inputSchema: Record<string, unknown>;
}

const POSITION = {
  type: 'object',
  properties: { x: { type: 'number' }, y: { type: 'number' } },
  description: "create: where the item goes, at the op's top level. It is the item's CENTRE unless properties.anchor names a corner.",
};

const KEYFRAMES = {
  type: 'array',
  items: {
    type: 'object',
    properties: {
      time: { type: 'number', description: 'seconds' },
      properties: { type: 'object', description: 'the values at this time: {"opacity":1}, {"x":960}' },
      easing: { type: 'string', description: 'the move arriving at this key' },
    },
    required: ['time', 'properties'],
  },
};

const KEYS = { type: 'object', description: 'keyframes by column, instead of keyframes' };

export const LANE_TOOLS: Readonly<Record<(typeof LANE_TOOL_NAMES)[number], LaneTool>> = {
  pinepaper_agent_batch_execute: {
    description: `Build the scene in ONE call: canvas, background, items, keyframes, relations. Ops run in order. "$0", "$1", … are the items THIS call made, in op order (create and group ops are numbered; a group of "$0","$1" made next is "$2"). The result lists their ids in itemIds; use those ids in later calls.

Each line is a correct op:
{"type":"set_canvas_size","width":1920,"height":1080}
{"type":"set_background","backgroundColor":"#0b1026"}
{"type":"create","itemType":"text","position":{"x":200,"y":130},"properties":{"content":"SIGNAL / NOISE","fontSize":72,"color":"#ffffff","anchor":"top-left","name":"title"}}
{"type":"create","itemType":"circle","position":{"x":300,"y":600},"properties":{"radius":40,"color":"#22d3ee","name":"dot"}}
{"type":"create","itemType":"rectangle","position":{"x":260,"y":900},"properties":{"width":120,"height":280,"color":"#38bdf8","anchor":"bottom-left","name":"bar-1"}}
{"type":"keyframe_animate","itemId":"$0","keyframes":[{"time":0,"properties":{"opacity":0}},{"time":1,"properties":{"opacity":1}}]}
{"type":"keyframe_animate","itemId":"$1","keyframes":[{"time":1,"properties":{"x":300}},{"time":7,"properties":{"x":1620},"easing":"easeInOut"}]}
{"type":"relation","sourceId":"$1","targetId":"$2","relationType":"orbits","relationOptions":{"radius":260,"speed":0.1667}}
{"type":"modify","itemId":"item_3","properties":{"color":"#f472b6"}}
{"type":"create_many","itemType":"circle","name":"dot","properties":{"radius":4},"items":[[10,60],{"x":18,"y":60,"color":"#f472b6"}]}
{"type":"keyframe_animate","itemId":"$0","keys":{"time":[0,1],"x":[100,400],"y":[300,null],"easing":"easeOut"}}
{"type":"timeline","defaults":{"ease":"power2.out"},"tweens":[{"to":"bar-*","from":{"scaleY":0},"vars":{"scaleY":1},"duration":0.8,"at":0.5,"stagger":0.15}]}
{"type":"pattern","action":"create","id":"wave","kind":"phase_wave","members":{"names":"bar-*"},"params":{"amplitude":12,"period":1.2,"wavelength":5}}
{"type":"relation","sourceId":"item_9","targetId":"$0","relationType":"on_event_set_visibility","relationOptions":{"visible":true}}
{"type":"relation","sourceId":"$1","targetId":"item_9","relationType":"on_click_fire"}
{"type":"add_filter","filterType":"blur","params":{"radius":8},"namePattern":"p-*"}

RULES (each one has cost a failed build):
- position {x,y} goes at the op's top level. content, fontSize, color, radius, width, height, opacity, name and anchor go inside properties.
- position is the item's CENTRE. A text grows both ways from it, so a title near an edge runs off the frame ("IGNAL / NOISE"). For a corner/edge ("top-left at (200, 130)"), pass properties.anchor: "top-left" (or top, top-right, left, center, right, bottom-left, bottom, bottom-right). A bar growing up from a baseline: anchor "bottom-left" at baseline, key scaleY.
- ${KEYFRAME_RULE}
- keys is keyframes by column: one list per property matching time (or "time":{"step":0.033333,"count":180}); null skips a key.
- create_many makes one item per entry: shared properties once, items as [x, y] or {x, y, …}; each takes the next "$N"; name is a prefix.
- Two keyframe_animate ops on one item merge into one track.
- timeline is GSAP JSON compiled onto keyframe tracks: tweens [{to: name/id/"$N"/array/"bar-*", vars, from, duration, at: s/"<"/">", stagger, ease, repeat, yoyo}]. x/y are offsets; scaleY on bottom-anchored holds baseline; drawSVG "0%"→"100%" draws a path. Do not mix timeline and keyframe_animate on one item.
- pattern declares phase_wave, stagger, ring or orbit over named items ("bar-*") without per-item keys.
- Name every item (properties.name). properties.id sets an item's id ("dot") for replay after pinepaper_clear_canvas.
- A shape with strokeColor and no color is an outline.
- Relations: orbits {radius, speed, direction, phaseDegrees}, follows {offset, smoothing}, attached_to {offset}, points_at, moves_along_path {path:[{x,y},…], speed}, time_expression {property, expression} (no targetId; grammar: ${expressionGrammarText()}). sourceId "dot-*" binds matching items with index and count; update: true edits an existing relation's relationOptions.
- Events (item_9 from pinepaper_event): event → item reactions (on_event_set_visibility {visible: true|false}, on_event_set_color {color}, on_event_set_property {property, value}); item → event triggers (on_click_fire, on_pointer_enter_fire, on_key_fire {key}). Hidden targets start with properties.visible: false.
- set_canvas_size first; video exports at canvas size. atomic (default) removes created items on first failure; edits to existing items stay.

itemType: text, circle, rectangle, ellipse, star, triangle, polygon, line, arc, path, hexagon, diamond, arrow, heart.`,
    inputSchema: {
      type: 'object',
      properties: {
        operations: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              type: { type: 'string', enum: ['set_canvas_size', 'set_background', 'create', 'create_many', 'modify', 'delete', 'group', 'keyframe_animate', 'relation', 'timeline', 'pattern', 'add_filter', 'apply_effect'] },
              width: { type: 'number', description: 'set_canvas_size' },
              height: { type: 'number', description: 'set_canvas_size' },
              preset: { type: 'string', description: 'set_canvas_size ("4k")' },
              backgroundColor: { type: 'string', description: 'set_background' },
              itemType: { type: 'string', description: 'create' },
              position: POSITION,
              properties: { type: 'object', description: 'create / modify: item props' },
              itemId: { type: 'string', description: 'modify / delete / keyframe_animate / add_filter / apply_effect' },
              itemIds: { type: 'array', items: { type: 'string' }, description: 'group / add_filter' },
              groupName: { type: 'string', description: 'group' },
              filterType: { type: 'string', description: 'add_filter' },
              layer: { type: 'string', description: 'add_filter' },
              namePattern: { type: 'string', description: 'add_filter glob' },
              effectType: { type: 'string', description: 'apply_effect' },
              effectParams: { type: 'object', description: 'apply_effect' },
              keyframes: { ...KEYFRAMES, description: 'keyframe_animate' },
              keys: KEYS,
              items: { type: 'array', description: 'create_many' },
              name: { type: 'string', description: 'create_many: prefix' },
              append: { type: 'boolean', description: 'keyframe_animate: append to track' },
              sourceId: { type: 'string', description: 'relation: source id or glob ("dot-*")' },
              update: { type: 'boolean', description: 'relation: update existing params' },
              targetId: { type: ['string', 'null'], description: 'relation: target id' },
              relationType: { type: 'string', description: 'relation' },
              relationOptions: { type: 'object', description: 'relation: params' },
              tweens: { type: 'array', items: { type: 'object' }, description: 'timeline: tweens' },
              defaults: { type: 'object', description: 'timeline: {ease, duration}' },
              duration: { type: 'number', description: 'timeline: clip seconds' },
              action: { type: 'string', enum: ['play', 'stop', 'seek', 'create', 'modify', 'remove'], description: 'pattern: create|modify|remove' },
              id: { type: 'string', description: 'pattern: id' },
              kind: { type: 'string', enum: [...PATTERN_KINDS], description: 'pattern: kind' },
              members: { description: 'pattern: ids/names/tag' },
              params: { type: 'object', description: 'pattern: params' },
              window: { type: 'object', properties: { from: { type: 'number' }, to: { type: 'number' }, startTime: { type: 'number' }, endTime: { type: 'number' } }, description: 'pattern: active seconds' },
            },
            required: ['type'],
          },
        },
        atomic: { type: 'boolean', description: 'default true: remove created items on first failure' },
      },
      required: ['operations'],
    },
  },

  pinepaper_keyframe_animate: {
    description: `Give ONE existing item a timed track, after the batch: re-time a move, add a fade. itemId is an id from the batch result's itemIds (item_N). It REPLACES the item's track unless append: true.

${KEYFRAME_RULE}

Many keys: send keys instead, by column: {"time":[0,1],"x":[100,400]}, or "time":{"step":0.033333,"count":180}; null means not set at that key.

EXAMPLE: {"itemId":"item_2","keyframes":[{"time":1,"properties":{"x":300}},{"time":7,"properties":{"x":1620},"easing":"easeInOut"}]}`,
    inputSchema: {
      type: 'object',
      properties: {
        itemId: { type: 'string', description: 'item_N, from the batch result' },
        keyframes: KEYFRAMES,
        keys: KEYS,
        append: { type: 'boolean', description: "add these keys to the item's track instead of replacing it" },
      },
      required: ['itemId'],
    },
  },

  pinepaper_pattern: {
    description: `Move many NAMED items with one stored declaration instead of per-item keyframes.

KINDS:
- phase_wave: sine offset across members. params: property (y|x|rotation|opacity), amplitude, period (s), wavelength (members), phase. window {from, to} or {startTime, endTime}.
- stagger: delayed starts. params: step (s), start (s), order (index|reverse|center|edges).
- ring / orbit: space members round a turning circle. params: center ([x,y] or {x,y}), target (item id/name), radius (px), period (s/turn), phase (rad), direction (1|-1|'ccw'). window optional.
members: {"names":"bar-*"}, {"ids":[...]}, {"tag":"..."}, or array of ids.
ACTIONS: create (id, kind, members, params) · modify (id + changes) · remove (id) · list · get (id).
EXAMPLE: {"action":"create","id":"wave","kind":"phase_wave","members":{"names":"bar-*"},"params":{"amplitude":12,"period":1.2,"wavelength":5}}`,
    inputSchema: {
      type: 'object',
      properties: {
        action: { type: 'string', enum: ['create', 'modify', 'remove', 'list', 'get'] },
        id: { type: 'string', description: "the pattern's name; required except for list" },
        kind: { type: 'string', enum: [...PATTERN_KINDS] },
        members: {
          description: 'array of ids, or {"names": "bar-*", "ids": [...], "tag": "..."}',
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
    description: `Render the scene to a file and return where it is.

A video needs format, duration and fps: {"format":"mp4","duration":8,"fps":30}. duration defaults to 5 s, so an 8 s piece without it is cut at 5. The file is the canvas size; leave platform out. A still: {"format":"png","time":4}.
An 8 s 1080p video takes a few minutes to render: wait for this call, and do not send it again while it runs.

RETURNS "File: <path>", plus file {sha256, bytes}: the sha256 of the file on disk. studioBuild is the rendering build. MP4 and WebM add frameDigest and frames, a digest of every rendered frame (equal frameDigest: the same pictures went into the encoder; whether the files match byte for byte is video.bitExact); unreadFrames counts frames the digest could not read. A small SVG comes back inline, with no file. video.frames {fed, distinct} says whether anything moved. fidelity.warnings names what the format could not carry. A failed export is an error naming the reason; it never reports a file it did not write.`,
    inputSchema: {
      type: 'object',
      properties: {
        format: { type: 'string', enum: ['mp4', 'webm', 'gif', 'png', 'svg', 'pdf'] },
        platform: { type: 'string', enum: ['auto', '4k', 'youtube', 'instagram'], description: 'size preset' },
        resolution: { type: 'string', enum: ['720p', '1080p', '1440p', '4k'] },
        scale: { type: 'number', description: '0.1-2 (capped at 4K)' },
        duration: { type: 'number', description: 'video: seconds (default 5)' },
        fps: { type: 'number', description: 'video: frames per second' },
        time: { type: 'number', description: 'still: the moment to render, in seconds' },
        deterministic: { type: 'boolean', description: 'mp4 / webm, on by default (false opts out). Identical frames, always; identical bytes where video.bitExact says true, and determinism_not_pinned warns where not' },
        allowStaleBuild: ALLOW_STALE_BUILD_PROPERTY,
        perScene: { type: 'boolean', description: 'mp4 / webm of a scene chain: cached per scene, so an export after an edit renders only the changed scenes (needs ffmpeg)' },
      },
      required: ['format'],
    },
  },

  pinepaper_event: {
    description: `Make an event: a named channel that reactions bound to it run on. It returns {eventId} (an item id); bind it in pinepaper_agent_batch_execute with relation ops (event → item reactions, item → event triggers such as on_click_fire).

A TIMED event fires itself at scene times, in the preview and in every video export: pass at (seconds, or a list). Without at, it fires when a trigger fires it, or when you pulse it.
{"action":"create","name":"reveal","at":2}
{"action":"create","name":"blink","at":[1,3,5]}
{"action":"create","name":"tap"}
{"action":"pulse","eventId":"item_9"}`,
    inputSchema: {
      type: 'object',
      properties: {
        action: { type: 'string', enum: ['create', 'pulse'] },
        name: { type: 'string', description: 'create: the event\'s name (required)' },
        at: { description: 'create: fire at these scene times (seconds)', oneOf: [{ type: 'number' }, { type: 'array', items: { type: 'number' } }] },
        eventId: { type: 'string', description: 'pulse: the eventId to fire now' },
      },
      required: ['action'],
    },
  },

  pinepaper_clear_canvas: {
    description: `Start over: remove every item (events included), relation, keyframe track and uploaded clip, and the background colour; the canvas size stays. Ids start again at item_1, so a batch sent after a clear returns the same ids as the first time it was sent. Takes no arguments.`,
    inputSchema: { type: 'object', properties: {} },
  },

  pinepaper_register_custom_relation: {
    description: `Needs a server started with PINEPAPER_ALLOW_CODE=1 (its bodies are JavaScript); otherwise it is refused, and time_expression relation ops do the motion instead. Define a relation of your own, then bind it in pinepaper_agent_batch_execute with relation ops: relationType is its name, relationOptions its params, targetId optional (leave it out when the motion needs no other item). One definition drives many items: bind it to a name pattern (sourceId "dot-*", each member gets index and count), and change a param later with one relation op with update: true. pinepaper_lint_scene lists the relations bound and the definitions registered. It lasts for this session: register it again after a restart.

computeFunction is a function BODY that gets fromPosition, toPosition, params, delta and time (scene seconds) and returns what apply needs. applyFunction is a body that gets item, target, computed and params and changes the item.
{"name":"bobs","params":{"amp":{"type":"number","default":40}},"computeFunction":"return {y: 360 + params.amp * Math.sin(Math.PI * time)};","applyFunction":"if (computed) item.position.y = computed.y;"}
then in the batch: {"type":"relation","sourceId":"$0","relationType":"bobs","relationOptions":{"amp":100}}`,
    inputSchema: {
      type: 'object',
      properties: {
        name: { type: 'string', description: 'the relation type name, used as relationType' },
        params: { type: 'object', description: 'its parameters: {"amp": {"type": "number", "default": 40}}' },
        computeFunction: { type: 'string', description: 'function body: (fromPosition, toPosition, params, delta, time) → computed' },
        applyFunction: { type: 'string', description: 'function body: (item, target, computed, params) → changes the item' },
        description: { type: 'string' },
      },
      required: ['name', 'computeFunction', 'applyFunction'],
    },
  },

  pinepaper_lint_scene: {
    description: `Check the live scene before exporting; read-only. Returns relations (every relation bound: from, fromName, to, type, params; the first 200), customRelations (each pinepaper_register_custom_relation definition the scene uses; its source only with withSource: true), edit (the exact ops that change the scene; only: 'edit' returns just these, which is all an edit needs), warnings (a text that runs past the frame edge, by item, side and pixels, where the studio reports it), density (how many items are tied together by relations) and suggestions (relations that would hold the layout together: {from, to, type, params}). Fix a clipped text by moving its centre in with a modify op in pinepaper_agent_batch_execute ({"type":"modify","itemId":"item_1","properties":{"x":474}}: the centre is the left edge plus half the width), or delete it and create it again with properties.anchor; a modify does not read anchor.`,
    inputSchema: {
      type: 'object',
      properties: {
        cap: { type: 'number', description: 'max suggestions (default 20)' },
        only: { type: 'string', enum: ['edit'], description: "'edit': only the ops that change this scene" },
        withSource: { type: 'boolean', description: 'include custom relation source (default false)' },
      },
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
