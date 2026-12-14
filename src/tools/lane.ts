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
export const LANE_INSTRUCTIONS: string = `PinePaper Studio, agent lane (9 tools): build animated scenes & export MP4/PNG/SVG in minimal turns.

WORKFLOW (Component-Driven Design-Graph):
1. COMPOSE IN ONE BATCH: Use \`compose_graph\` (register + 3-6 typed \`components\` with \`slot\`/\`relations\`) OR 1 domain macro (\`geo_map\`, \`hardware_panel\`, \`compare_slide\`, \`silk_waves\`, \`mechanism_3d\`, \`character_rig\`, \`ridge_layer\`, \`wordmark\`) + accents. \`geo_map\`/\`geo_stage\` run directly inside \`pinepaper_agent_batch_execute\` — no extra map tools needed.
2. REGISTER, DEPTH & PACING: Match register (\`editorial_light\`/\`minimal\` ivory #faf7f2 vs \`editorial_dark\`/\`technical\`/\`ambient\`), safe >=48px margins, WCAG AA >=4.5:1 contrast. Stagger entrances 0.1-1.2s (pair container + text at same t; parametric_plot supports preset:"lissajous",xExpr/freqX/freqY; ridge_layer for landscapes with mistHeight>=80 + soft radial sky glow), Phase-2 living sustain 2.0-4.0s (\`time_expression\` property: x|y|rotation|opacity|scale). Zero unrequested titles on scenery/ambient.
3. SINGLE-PASS EXPORT (AVOID MULTI-MP4 LOOPS): If unsure, preview draft with \`export:{format:"sheet",duration:4}\` (~1.5s, no video encode) first; otherwise run ONE \`pinepaper_agent_batch_execute\` with \`verify:true\` and \`export:{format:"mp4",fps:30,duration:4,outputPath:"output.mp4",contactSheet:"sheet.png"}\`. If \`overlapCount===0\`, \`clippedIds.length===0\`, and \`sheet.png\` looks clean, stop immediately (max 1 re-encode).

Tools: pinepaper_clear_canvas, pinepaper_event, pinepaper_register_custom_relation (PINEPAPER_ALLOW_CODE=1), pinepaper_set_toolkit (only for extra tools like font/diagram). Units: px top-left, s, deg.`;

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
    description: `Execute ops in ONE call (operations:[...] OR operationsFile:"scene.batch.json", clearCanvas, export, verify). "$0","$1",… index created items (create and group ops).

Ops & 6 Compositional Patterns:
{"type":"set_canvas_size","width":1280,"height":720}
{"type":"set_background","backgroundColor":"linear(180deg,#0b1026,#172042)"}
{"type":"create","itemType":"text","position":[60,48],"properties":{"content":"SIGNAL / NOISE","fontFamily":"Montserrat","fontWeight":"800","fontSize":64,"color":"#ffffff","anchor":"top-left","name":"title","id":"t1"}}
{"type":"create","itemType":"rectangle","position":[640,360],"properties":{"width":420,"height":200,"cornerRadius":18,"fillColor":"radial(ellipse closest-side at 50% 40%, #a, transparent)","shadow":{"color":"rgba(0,0,0,0.45)","blur":22,"offset":[0,10]},"name":"panel"}}
{"type":"group","itemIds":["$0","$1"],"groupName":"hero","pivot":[640,360],"clipRect":[60,48,1160,624]}
{"type":"create_many","itemType":"circle","name":"dot","properties":{"radius":4},"items":[[10,60],{"x":18,"y":60,"color":"#f472b6"}]}
{"type":"keyframe_animate","itemId":"$0","keys":{"time":[0,1],"x":[100,400],"y":[300,null],"easing":"easeOut"}}
{"type":"timeline","defaults":{"ease":"power2.out"},"tweens":[{"to":"dot-*","from":{"scale":0},"vars":{"scale":1},"duration":0.8,"at":0.5,"stagger":0.1}]}
{"type":"relation","sourceId":"panel","relationType":"time_expression","relationOptions":{"property":"y","expression":"360+sin(t*2.1)*5"}}
{"type":"relation","sourceId":"item_9","targetId":"$0","relationType":"on_event_set_visibility","relationOptions":{"visible":true}}
{"type":"relation","sourceId":"$0","targetId":"item_9","relationType":"on_click_fire"}
{"type":"apply_mask","itemId":"title","maskPreset":"revealUp","maskOptions":{"duration":0.7}}
{"type":"add_filter","filterType":"bloom","params":{"amount":0.25,"radius":12}}
{"type":"compose_graph","register":"editorial_light","margin":48,"gap":24,"components":[{"name":"h","componentType":"header","slot":"header","title":"Velocity"},{"name":"k","componentType":"kpi_tile","slot":"left","label":"P99","value":14.2,"unit":"ms"},{"name":"p","componentType":"series_plot","slot":"right","title":"RPS","xLabels":["09:00","12:00"],"series":[{"name":"RPS","values":[18,68],"endpointBadge":true}]}]}
{"type":"compose_graph","register":"editorial_light","components":[{"name":"t","componentType":"table_grid","slot":"main","layout":"editorial_table","params":{"title":"VS","columns":[{"title":"A","bullets":["x"]},{"title":"B","bullets":["y"]}],"callout":"+3x"}}]}
{"type":"compose_graph","register":"technical","components":[{"name":"pm","componentType":"pad_matrix","slot":"left","params":{"title":"SEQ","rows":2,"cols":4}},{"name":"kb","componentType":"knob_bank","slot":"right","params":{"title":"MIX","knobCount":4}}]}
{"type":"compose_graph","register":"editorial_light","components":[{"name":"g","componentType":"geo_stage","slot":"main","region":"pacific","projection":"natural_earth","style":"editorial","params":{"title":"ROUTES"}}]}
{"type":"compose_graph","register":"ambient","components":[{"name":"sw","componentType":"silk_field","slot":"main","variant":"hairline_filaments","params":{"strands":6,"ripples":4,"bokeh":8}}]}
Media ops (ALL import_* claim a $N slot in create order): import_image (url,position,maxWidth,mask:circle|rounded|hexagon|star,imageStart,name), import_svg (url|svgString,position,scale,name), import_video (url,fit:contain|cover|fill,clipInPoint,clipOutPoint,name), media (action:set_clip|speed_ramp|apply_track_matte).
Macros: reels_captions ({pillText,waveformBars,words|beats,progressSegments,cornerMarkers}), gallery_frame ({imageUrl,svgUrl,kicker,title,subtitle,badgeText,kenBurns,mask}).
{"type":"component","componentType":"kpi_tile","position":[60,120],"width":360,"height":180,"register":"editorial_dark","params":{"label":"KPI","value":99,"unit":"%","viz":{"type":"ring","percent":99}}}

Registers: editorial_light|editorial_dark|technical|minimal|ambient (+palette,layout,variant,style,region,projection). Components: header|kpi_tile|series_plot|table_grid|pad_matrix|knob_bank|geo_stage|silk_field (slots: header|left|right|main|footer; relations: below|beside|inside|centered_on). Macros: geo_map, hardware_panel, compare_slide, silk_waves, kpi_card, chart, ridge_layer, wordmark, mechanism_3d, character_rig, gear_mechanism, parametric_plot, hud_meter, flow_diagram, ui_transition, sequence_diagram, step_cards, spotlight_card, emblem_reveal, lower_third, quote_card, reels_captions, gallery_frame, icon_morph.
Rules:
- position {x,y} goes at the op's top level; position is the item's CENTRE ("anchor":"top-left" for edges). Name via properties.name or properties.id.
- ${KEYFRAME_RULE}
- keys: columnar track ("time":[...]); null skips. create_many name:"p"->p-0..p-(N-1). Don't mix timeline & keyframe_animate on same item. Bare eases (easeOut, power2.out, expo.out). atomic (default true).
- Relations: orbits, follows, attached_to, points_at, moves_along_path, time_expression (property: x|y|rotation|opacity|scale; ${expressionGrammarText()}); sourceId "dot-*" globs; update:true.
- Events (item_9 from pinepaper_event): on_event_set_visibility {visible}, on_event_set_color {color}, on_event_set_property {property,value}; on_click_fire, on_pointer_enter_fire, on_key_fire {key}.
- itemType: text, circle, rectangle, ellipse, star, triangle, polygon, line, arc, path, hexagon, diamond, arrow, heart, shader, field. Colors: "#rrggbb", "linear(180deg,#a,#b)", "radial(...)".`,
    inputSchema: {
      type: 'object',
      properties: {
        operations: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              type: { type: 'string', enum: ['set_canvas_size', 'set_background', 'create', 'create_many', 'modify', 'delete', 'group', 'import_image', 'import_svg', 'import_video', 'media', 'keyframe_animate', 'relation', 'timeline', 'pattern', 'apply_mask', 'add_filter', 'apply_effect', 'compose_graph', 'component', 'kpi_card', 'chart', 'wordmark', 'ridge_layer', 'flow_diagram', 'parametric_plot', 'hud_meter', 'ui_transition', 'hardware_panel', 'step_cards', 'emblem_reveal', 'lower_third', 'quote_card', 'spotlight_card', 'compare_slide', 'reels_captions', 'gallery_frame', 'icon_morph', 'geo_map', 'route_map', 'sequence_diagram', 'gear_mechanism', 'mechanism_3d', 'character_rig', 'silk_waves'] },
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
              pivot: {},
              clipRect: {},
              clipRadius: { type: 'number' },
              maskPreset: { type: 'string' },
              maskType: { type: 'string' },
              maskOptions: { type: 'object' },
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
              register: { type: 'string' },
              palette: { type: 'object' },
              typography: { type: 'object' },
              motionCadence: { type: 'string' },
              components: { type: 'array' },
              componentType: { type: 'string' },
              slot: { type: 'string' },
              relations: { type: 'array' },
              gap: { type: 'number' },
              margin: { type: 'number' },
              layout: { type: 'string' },
              variant: { type: 'string' },
              region: { type: 'string' },
              projection: { type: 'string' },
              style: { type: 'string' },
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
            contactSheetOnly: { type: 'boolean' },
          },
          additionalProperties: true,
        },
        atomic: { type: 'boolean' },
        verify: { type: 'boolean' },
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
    description: `Export scene (duration defaults to 5 s). Ex: {"format":"sheet"} (~2s draft), {"format":"mp4","duration":4,"fps":30}, or {"format":"png","time":2}.`,
    inputSchema: {
      type: 'object',
      properties: {
        format: { type: 'string', enum: ['mp4', 'webm', 'gif', 'png', 'svg', 'pdf', 'sheet'] },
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
        contactSheetOnly: { type: 'boolean' },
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

export const DIRECT_TOOL_NAMES = ['pinepaper_agent_batch_execute', 'pinepaper_lint_scene', 'pinepaper_set_toolkit'] as const;

export const DIRECT_INSTRUCTIONS: string = `PinePaper direct: ALWAYS start with set_canvas_size; run ONE pinepaper_agent_batch_execute (clearCanvas:true, verify:true, export:{format:"mp4",fps:30,duration:4,outputPath:"output.mp4",contactSheet:"sheet.png"}). Inspect local workspace assets via Read/shell first (no 4-op batch probes).
COMPOSE-FIRST: Prefer compose_graph (register + 3-6 typed components) or 1 matching macro (geo_map, parametric_plot xExpr/freqX/freqY, ridge_layer mistHeight>=80, icon_morph) + accents. Safe >=48px margins, WCAG AA, paired entrances, Phase-2 sustain (2.1-3.8s) + Ken Burns scale (1.0->1.15) & drift to duration. Draft fast with export:{format:"sheet"} (~1.5s) before 1 final MP4 export — stop if overlapCount=0 & clean.`;

export const DIRECT_DESCRIPTIONS: Partial<Record<string, string>> = {
  pinepaper_agent_batch_execute: `Compose scenes in ONE call (compose_graph / component / macros + primitives):
{"type":"set_canvas_size","width":1280,"height":720}
{"type":"set_background","backgroundColor":"linear(180deg,#0b132b,#1c2541)"}
{"type":"create","itemType":"text","position":[60,48],"properties":{"content":"T","fontFamily":"Inter","fontWeight":"800","fontSize":52,"fillColor":"#f8fafc","anchor":"top-left","name":"hdr"}}
{"type":"create","itemType":"rectangle","position":[640,360],"properties":{"width":420,"height":200,"cornerRadius":18,"fillColor":"#0f172a","shadow":{"color":"#000","blur":20,"offset":[0,8]},"name":"card"}}
{"type":"group","itemIds":["$0","$1"],"groupName":"rig","pivot":[640,360]}
{"type":"relation","sourceId":"card","relationType":"time_expression","relationOptions":{"property":"y","expression":"360+sin(t*2.1)*4"}}
{"type":"compose_graph","register":"editorial_light","margin":48,"gap":24,"components":[{"name":"hdr","componentType":"header","slot":"header","eyebrow":"Q4","title":"Velocity"},{"name":"kpi","componentType":"kpi_tile","slot":"left","label":"P99","value":14.2,"unit":"ms"},{"name":"plt","componentType":"series_plot","slot":"right","title":"RPS","xLabels":["09:00","12:00"],"series":[{"name":"RPS","values":[18,68],"endpointBadge":true}]}]}
{"type":"compose_graph","register":"editorial_light","components":[{"name":"tbl","componentType":"table_grid","slot":"main","layout":"editorial_table","params":{"title":"VS","columns":[{"title":"BEFORE","bullets":["x"]},{"title":"AFTER","bullets":["y"]}],"callout":"+3x"}}]}
{"type":"compose_graph","register":"technical","components":[{"name":"pads","componentType":"pad_matrix","slot":"left","params":{"title":"SEQ","rows":2,"cols":4}},{"name":"knobs","componentType":"knob_bank","slot":"right","params":{"title":"MIX","knobCount":4}}]}
{"type":"compose_graph","register":"editorial_light","components":[{"name":"geo","componentType":"geo_stage","slot":"main","region":"pacific","projection":"natural_earth","style":"editorial","params":{"title":"ROUTES"}}]}
{"type":"compose_graph","register":"ambient","components":[{"name":"silk","componentType":"silk_field","slot":"main","variant":"hairline_filaments","params":{"strands":6,"ripples":4,"bokeh":8}}]}
{"type":"flow_diagram","params":{"nodes":[{"label":"A","sub":"In"},{"label":"B","sub":"Out"}]}}
{"type":"sequence_diagram","params":{"actors":[{"id":"a","label":"A"},{"id":"b","label":"B"}],"messages":[{"from":"a","to":"b","label":"REQ"}]}}
{"type":"mechanism_3d","preset":"open_differential","theme":"blueprint_cyan"}
{"type":"character_rig","params":{"preset":"owl","style":"clockwork"}}
{"type":"ridge_layer","params":{"baseY":460,"peaks":[[0,340],[640,250],[1280,330]],"snowColor":"#fff","biome":"conifer","fauna":{"type":"bird"},"reflect":{"horizonY":460}}}
Media (each import_* takes next $N slot): import_image (url,position,maxWidth,mask:circle|rounded|hexagon|star,imageStart,name), import_svg (.svg/svgString,position,scale,name), import_video (.mp4,fit:contain|cover,clipInPoint,clipOutPoint,name), media (action:set_clip|speed_ramp|apply_track_matte).
time_expression property:x|y|rotation|opacity|scale; registers:editorial_light|editorial_dark|technical|minimal|ambient; slots:header|left|right|main|footer; components:header|kpi_tile|series_plot|table_grid|pad_matrix|knob_bank|geo_stage|silk_field; macros:geo_map|hardware_panel|compare_slide|silk_waves|kpi_card|chart|wordmark|parametric_plot|hud_meter|ui_transition|step_cards|spotlight_card|emblem_reveal|lower_third|quote_card|reels_captions|gallery_frame|icon_morph|gear_mechanism (fields inside params:{...}); geo:world|north_atlantic|pacific|europe|north_america|asia|global|usa.`,
  pinepaper_lint_scene: `Read-only lint.`,
  pinepaper_set_toolkit: `Extra tools ONLY (["font"]). geo_map, compose_graph & all macros run directly in pinepaper_agent_batch_execute.`,
};

export const DIRECT_SCHEMAS: Partial<Record<string, Record<string, unknown>>> = {
  pinepaper_agent_batch_execute: {
    type: 'object',
    properties: {
      operations: { type: 'array', items: { type: 'object', properties: { type: { type: 'string' } }, required: ['type'] } },
      operationsFile: { type: 'string' },
      clearCanvas: { type: 'boolean' },
      export: { type: 'object' },
      verify: { type: 'boolean' },
    },
  },
  pinepaper_lint_scene: {
    type: 'object',
    properties: { only: { type: 'string', enum: ['edit'] } },
  },
  pinepaper_set_toolkit: {
    type: 'object',
    properties: {
      load: { type: 'array', items: { type: 'string' } },
      toolkit: { type: 'string', enum: ['lane', 'minimal'] },
    },
  },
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
