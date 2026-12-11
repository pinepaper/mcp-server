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

import { PATTERN_KINDS } from './engine-lists.js';
import { expressionGrammarText } from './expression-grammar.js';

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
const KEYFRAME_RULE = `Keyframe: {"time":s,"properties":{…},"easing"?:name} — values go INSIDE properties: {"time":1,"properties":{"opacity":1}}, not {"time":1,"opacity":1}. Keyable: x, y, opacity, scale, scaleX, scaleY, rotation, fillColor, strokeColor, strokeWidth, width, height, radius, fontSize, trimEnd.`;

/** Read by the model before any tool: what the lane is, the order of work, and what it cannot do. */
export const LANE_INSTRUCTIONS: string = `PinePaper Studio, agent lane (9 tools): build animated canvas scenes & export MP4/PNG/SVG in minimal turns.

WORKFLOW (single pass):
1. Write & run gen.py -> ./scene.batch.json in 1 Bash call (<=300 ops via create_many + pathData). Skip mcp.json, bin/, ffprobe, ffmpeg.
2. Call pinepaper_agent_batch_execute ONCE with {clearCanvas:true,operationsFile:"scene.batch.json",export:{format:"mp4",fps:30,duration:4,outputPath:"output.mp4",contactSheet:"sheet.png"}} (ONE timeline + create_many velocities; never mix keyframe_animate + timeline on one item; use bare eases like back.out, not back.out(1.4)). Read sheet.png once and stop unless defective (NO extra exports).

CRAFT & MACROS:
- Zero unrequested titles. Left labels: justification:"left", anchor:"top-left".
- Dashboards: kpi_card (ring/dots/bars) + chart (gridlines, dashed baseline, gradient fill, endpointBadge), or counter+tabularFigures bento cards.
- Type: wordmark (replaceChar, watch_dial/lens/rings, beats:[{text,bg,duration}]) or b1-*/b2-*/b3-*/lockup-* (properties.name; timeline patterns match names, not ids) + duration:0 cuts every 0.55–0.7s.
- Scenery: shader:"water" (behind:true) + properties.reflect:{horizonY,opacity:0.28,scaleY:-0.55} (or refl-* under water_ripple); split body+head; birds flap:{speed:2,phase:0}; line from/to or x1/y1/x2/y2; fog/noise/vignette/camera_animates.

Tools: pinepaper_clear_canvas, pinepaper_event, pinepaper_register_custom_relation (PINEPAPER_ALLOW_CODE=1). MORE TOOLS: pinepaper_set_toolkit {"load":["map"]} adds a tool group or named tool at once. Units: px top-left, s, deg, "#rrggbb"/"linear(...)"/"radial(...)".`;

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
    description: `Execute ops in ONE call (operations:[...] OR operationsFile:"scene.batch.json" + clearCanvas/export). "$0","$1",… index created items (create and group ops).

Ops:
{"type":"set_canvas_size","width":1920,"height":1080}
{"type":"set_background","backgroundColor":"#0b1026"}
{"type":"create","itemType":"text","position":{"x":200,"y":130},"properties":{"content":"SIGNAL / NOISE","fontSize":72,"color":"#ffffff","anchor":"top-left","name":"title"}}
{"type":"create","itemType":"path","properties":{"segments":[[0,580],[640,510],[1280,580],[1280,720],[0,720]],"closed":true,"smooth":true,"fillColor":"#2d5a4c","name":"hill"}}
{"type":"create","itemType":"shader","position":{"x":640,"y":580},"properties":{"shader":"water","shaderPalette":1,"width":1280,"height":280,"behind":true,"name":"water-surface"}}
{"type":"create_many","itemType":"circle","name":"dot","properties":{"radius":4},"items":[[10,60],{"x":18,"y":60,"color":"#f472b6"}]}
{"type":"keyframe_animate","itemId":"$0","keys":{"time":[0,1],"x":[100,400],"y":[300,null],"easing":"easeOut"}}
{"type":"timeline","defaults":{"ease":"power2.out"},"tweens":[{"to":"dot-*","from":{"scale":0},"vars":{"scale":1},"duration":0.8,"at":0.5,"stagger":0.1}]}
{"type":"relation","sourceId":"camera","relationType":"camera_animates","relationOptions":{"keyframes":[{"time":0,"zoom":1,"focus":[640,360]},{"time":4,"zoom":1.05,"focus":[656,356]}],"duration":4}}
{"type":"relation","sourceId":"item_9","targetId":"$0","relationType":"on_event_set_visibility","relationOptions":{"visible":true}}
{"type":"relation","sourceId":"$0","targetId":"item_9","relationType":"on_click_fire"}
{"type":"add_filter","filterType":"blur","params":{"radius":8},"namePattern":"p-*"}

Rules:
- position {x,y} goes at the op's top level; position is the item's CENTRE ("anchor":"top-left" for edges). Name (properties.name) or set properties.id.
- ${KEYFRAME_RULE}
- keys: columnar track ("time":[...],"time":{"step":0.033333,"count":180}); null skips. create_many: [x,y] or [x,y,vx,vy] + duration. timeline: GSAP JSON (do not mix with keyframe_animate on same item).
- Bare eases (linear, easeIn/Out/InOut, power2.out, back.out, expo.out — NOT back.out(1.4)). atomic (default true) rolls back creates on error.
- Relations: orbits, follows, attached_to, points_at, moves_along_path, time_expression (${expressionGrammarText()}); sourceId "dot-*" binds globs; update: true edits params.
- Events (item_9 from pinepaper_event): on_event_set_visibility {visible}, on_event_set_color {color}, on_event_set_property {property,value}; on_click_fire, on_pointer_enter_fire, on_key_fire {key}. Hidden starts with properties.visible: false.
- itemType: text, circle, rectangle, ellipse, star, triangle, polygon, line, arc, path, hexagon, diamond, arrow, heart, shader, field. Colors: "#rrggbb", "linear(180deg,#a,#b)", or "radial(ellipse closest-side at 50% 40%, #a, transparent)".`,
    inputSchema: {
      type: 'object',
      properties: {
        operations: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              type: { type: 'string', enum: ['set_canvas_size', 'set_background', 'create', 'create_many', 'modify', 'delete', 'group', 'keyframe_animate', 'relation', 'timeline', 'pattern', 'add_filter', 'apply_effect', 'kpi_card', 'chart', 'wordmark'] },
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
    description: `Animate itemId (properties: {"time":1,"properties":{"opacity":1}} or keys).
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
    description: `Stored motion pattern (phase_wave, stagger, ring, orbit).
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
    description: `Export scene (duration defaults to 5 s). Ex: {"format":"mp4","duration":4,"fps":30} or {"format":"png","time":2}.`,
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
        allowStaleBuild: { type: 'boolean' },
        perScene: { type: 'boolean' },
        outputPath: { type: 'string' },
        contactSheet: { oneOf: [{ type: 'boolean' }, { type: 'string' }] },
      },
      required: ['format'],
    },
  },

  pinepaper_event: {
    description: `Timed/triggered event channel:
{"action":"create","name":"reveal","at":2}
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
    description: `Clear canvas (keeps size; ids restart item_1).`,
    inputSchema: { type: 'object', properties: {} },
  },

  pinepaper_register_custom_relation: {
    description: `Register JS relation (needs PINEPAPER_ALLOW_CODE=1): computeFunction(from,to,params,delta,time), applyFunction(item,target,computed,params).`,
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
    description: `Read-only lint: clipping, density, edit ops (only:'edit'), relations.`,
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

export const DIRECT_TOOL_NAMES = ['pinepaper_agent_batch_execute', 'pinepaper_lint_scene'] as const;

export const DIRECT_INSTRUCTIONS: string = `PinePaper direct: build & export in ONE pinepaper_agent_batch_execute call (clearCanvas:true, export:{format:"mp4",fps:30,duration:4,outputPath:"output.mp4",contactSheet:"sheet.png"}).
ops<=30: pass operations inline (skip Bash/Python). >30 ops: write scene.batch.json + operationsFile. Check sheet.png once.
MACROS (set colors, fonts, bounds, data):
- kpi_card: {type:"kpi_card",position:[x,y],width,height,name,duration,params:{label,value,decimals,prefix,suffix,badge,bg,border,accent,viz:{type:"ring",percent}|{type:"dots",cols,rows,active}|{type:"bars",values:[]}}}
- chart: {type:"chart",position:[x,y],width,height,name,duration,params:{title,bg,border,xLabels,yUnit,series:[{name,values:[],color,dashed,fill,endpointBadge}]}}
- wordmark: {type:"wordmark",position:[x,y],name,duration,params:{text,fontSize,fontFamily,color,accentColor,replaceChar,emblem:"watch_dial"|"lens"|"rings",eyebrow,tagline,beats:[{text,subtext,bg,color,duration}]}}
SCENE: timeline tween {to:"id",from:{},vars:{},duration,at}; reflect:{horizonY,opacity:0.28,scaleY:-0.55}; flap:{speed:2}; shader:"water"; line x1/y1/x2/y2; bare eases.`;

export const DIRECT_DESCRIPTIONS: Partial<Record<string, string>> = {
  pinepaper_agent_batch_execute: `Run batch ops (atomic, sequential; "$0","$1" reference prior creates/groups) and export in one call.
{"type":"set_canvas_size","width":1280,"height":720}
{"type":"set_background","backgroundColor":"linear(180deg,#080d1a,#0f172a)"}
{"type":"kpi_card","position":[60,120],"width":360,"height":180,"name":"k1","duration":1.4,"params":{"label":"UPTIME","value":99.4,"decimals":1,"suffix":"%","bg":"#0f172a","accent":"#22d3ee","viz":{"type":"ring","percent":99.4}}}
{"type":"chart","position":[60,330],"width":760,"height":320,"name":"c1","duration":1.6,"params":{"title":"Throughput","xLabels":["00h","06h","12h","18h"],"yUnit":"k","series":[{"name":"Live","values":[42,58,79,94],"color":"#22d3ee","fill":true,"endpointBadge":"94k"}]}}
{"type":"wordmark","position":[640,360],"name":"wm","duration":2.2,"params":{"text":"KRONO","fontSize":96,"color":"#f8fafc","accentColor":"#f59e0b","replaceChar":"O","emblem":"watch_dial","tagline":"PRECISION","beats":[{"text":"BRASS","bg":"#78350f","duration":0.55}]}}
{"type":"create","itemType":"path","properties":{"segments":[[-18,4],[0,-10],[18,4]],"smooth":true,"fillColor":"#1e293b","flap":{"speed":2,"phase":0},"reflect":{"horizonY":420,"opacity":0.28,"scaleY":-0.55},"name":"bird"}}
{"type":"create_many","itemType":"circle","name":"snow","properties":{"radius":2,"fillColor":"#ffffff"},"items":[[120,40,-12,35]],"duration":4}
{"type":"timeline","defaults":{"ease":"power2.out"},"tweens":[{"to":"bird","from":{"x":120},"vars":{"x":980},"duration":3.5,"at":0.2}]}`,
  pinepaper_lint_scene: `Read-only lint: check bounds, clipping, density, and relations.`,
};

export const DIRECT_SCHEMAS: Partial<Record<string, Record<string, unknown>>> = {
  pinepaper_agent_batch_execute: LANE_TOOLS.pinepaper_agent_batch_execute.inputSchema,
  pinepaper_lint_scene: LANE_TOOLS.pinepaper_lint_scene.inputSchema,
};

export function applyLane<T extends ToolLike>(tools: T[], names: readonly string[] = LANE_TOOL_NAMES): T[] {
  const byName = new Map(tools.map((t) => [t.name, t]));
  const overrides = names === EDIT_TOOL_NAMES ? EDIT_DESCRIPTIONS : names === STARTER_TOOL_NAMES ? STARTER_DESCRIPTIONS : names === DIRECT_TOOL_NAMES ? DIRECT_DESCRIPTIONS : {};
  const schemaOverrides = names === DIRECT_TOOL_NAMES ? DIRECT_SCHEMAS : undefined;
  const out: T[] = [];
  for (const name of names as readonly (typeof LANE_TOOL_NAMES)[number][]) {
    const tool = byName.get(name);
    if (!tool) continue;
    const description = overrides[name] || LANE_TOOLS[name].description;
    out.push({ ...tool, description, inputSchema: schemaOverrides?.[name] ?? LANE_TOOLS[name].inputSchema } as T);
  }
  return out;
}

/** The contract an agent loads for the lane: the instructions plus the lane tools as tools/list sends them. */
export function laneContractText(tools: ToolLike[]): string {
  return LANE_INSTRUCTIONS + JSON.stringify(applyLane(tools));
}
