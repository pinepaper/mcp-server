/**
 * THE AGENT LANE (PINEPAPER_TOOLKIT=lane): nine tools that build, animate, pattern, export and check a scene, give it
 * timed or clicked events, start it over, register custom relations, and load more tools onto it via pinepaper_set_toolkit.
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
const KEYFRAME_RULE = `KF: {"time":1,"properties":{"opacity":1}}, not {"time":1,"opacity":1}. Easing: linear,easeIn,easeOut,easeInOut,easeOutBack,easeInOutCubic,easeOutBounce,spring,hold. Props: x,y,opacity,scale,scaleX,scaleY,rotation,zIndex,fillColor,strokeColor,strokeWidth,shadowBlur,shadowColor,dashOffset,width,height,radius,fontSize,trimStart,trimEnd,segments,counterValue,content.`;

/**
 * The longest tool description or server instructions a client is known to pass on whole. What is past it is cut
 * without a word to the server, so text over it documents things no agent can read. Newer sections go before the lookup lists.
 */
export const MAX_SERVED_TEXT = 4096;

/** Read by the model before any tool: what the lane is, the order of work, and what it cannot do. */
export const LANE_INSTRUCTIONS: string = `PinePaper lane (9 tools): minimal turns, no probes/path search.
1. Write ./scene.batch.json in cwd (no empty ops[]). Parts that move together: relation/link ops, not a solver or baked KF; script only bulk repeats.
2. Call pinepaper_agent_batch_execute ONCE: {clearCanvas:true,operationsFile:"scene.batch.json",export:{format:"mp4",fps:30,duration:4,outputPath:"output.mp4",contactSheet:true}} (skip extra clear/lint/ffmpeg).
3. The reply shows the 8-frame sheet: do not Read it or export again; stop if clean (max 1 polish).
pinepaper_event/pinepaper_clear_canvas for events/resets; pinepaper_set_toolkit {"load":["map","diagram"]} only if needed.
Units: px (y down), s, deg. KF x/y=abs; timeline=offset. Craft: back-to-front, grounded, continuous motion; filled bodies; blur light, shadow and far planes; text only if asked.`;

export const MINIMAL_INSTRUCTIONS: string = `PinePaper Studio (minimal default): describe a scene; PinePaper works out light, depth, joints, camera. Do NOT substitute standalone HTML/React/CSS pages or scripts: every style, isometric too, is a scene. NEVER load render_hook/execute_custom_code.
1. No files or probes: pinepaper_agent_batch_execute {clearCanvas:true,operations:[SCENE],export:{format:"mp4",fps:30,duration:5,outputPath:"output.mp4",contactSheet:true}}
2. The reply shows an 8-frame sheet: do not Read or export another. Only if something is cut off, hidden, unreadable or missing, call once more with just the change: operations:[{"type":"scene","change":{"things":[{"name":"log","at":0.7}],"remove":["x"]}}]. Else reply in two lines.
SCENE={"type":"scene","size":[1280,720],"seconds":5,"look":"paper","colours":["rust","navy","cream"],"place":"hills dusk leaves","things":[
{"name":"log","at":0.63,"h":0.14,"draw":"M0 9 L4 0 L56 0 L64 60 L-4 60 Z wood; oval 30 2 27 6 wood++","do":"1.5 break"},
{"name":"man","person":{"top":"rust","legs":"navy","hat":"beanie","beard":true},"at":0.45,"h":0.6,"act":"0 walk to=0.5; 1 lift; 1.5 strike","holds":{"tool":true,"h":0.34,"draw":"box 8 0 5 100 wood; M13 4 L34 0 L36 26 L13 20 Z metal"}},
{"text":"Chop","at":"top"}]}
look: flat paper print ink paint clay gloss glow pixel blueprint chalk glass modern. colours: main, second, accent (hex or names). dark:true.
place: hills forest peaks desert city sea reef space cave room kitchen stage sky studio grid plain + dawn dusk night storm rain snow leaves embers confetti table sunburst halftone frame; [[0,"a"],[3,"b"]] changes it ("b cut"). scroll:0.4 runs the ground past. camera:[[0,1],[3,1.6,"man"]] time, zoom, thing or [x,y], "cut"; or "still".
Things back to front. at: x or [x,y] centre, 0-1 of the frame; x alone stands on the ground; h or w 0-1. No at, h, w: draw is in frame pixels. on:"table" or a thing. copies:[[x,y,size]..] | row:n | scatter:n | ring:[n,r]; every:s apart. show:[from,to]. turn, face:-1, depth 0-1.
draw, y down, fitted to h: SVG path | circle x y r | oval x y rx ry | box x y w h corner | line, curve, blob, poly x y .. | star x y r n | cube x y w d h (isometric) | can x y r h | text x y size colour "words"; then colour: main second accent light ink ground wood metal skin or a name, + lighter - darker; then part=wing w=line width, mirror=x repeat=n,dx,dy ring=n,x,y a=opacity glow.
do: time verb, part= d=seconds by= to=x,y about=x,y|top every= from=: pop rise drop slide(from=side|x,y) fade grow draw | out shrink fall leave | go(to|by|path=x,y,x,y.. arc=) turn size jump squash shake colour(to=) morph(into="M..") burst break | lasting: float sway swing spin pulse flicker steam sparks drip.
person: top legs skin hair shoes; hat cap brim helmet hood beanie chef top crown, style short long bun ponytail bald, beard dress apron glasses. act, pose reached at its time: walk run stand ready lift strike reach reachup work wipe wave point cheer think crouch kneel sit bow windup throw pull push carry jump tuck hang fly kick read sad sleep. sit+reach joins legs and arms. holds: tool:true swings with the arm; a thing with held:"man",from:1,until:2 is picked up, let go.
text: role title|label|number|note, size, colour, plate; count:[0,87],suffix:"%". chart: bars|rows|line|area|ring, data, labels, unit, best, every:s; at:"label" puts a thing on that bar.
You draw the subject: large (h 0.5-0.75), clear outline, 10-20 shapes, 3-5 tones, moving parts. 3-5 timed events, cause then effect; 2-3 props. Show all the brief names; text only if asked.`;

interface LaneTool {
  description: string;
  inputSchema: Record<string, unknown>;
}

const POSITION = {
  oneOf: [
    { type: 'object', properties: { x: { type: 'number' }, y: { type: 'number' } } },
    { type: 'array', items: { type: 'number' }, minItems: 2, maxItems: 2 },
  ],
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
    description: `Run ops (operations|operationsFile in cwd). "$0".. index create and group ops (+import_*,create_many); prefer item name over $N with group; itemId=name; properties.id sets id.
{"type":"set_canvas_size","width":1280,"height":720}
{"type":"set_background","backgroundColor":"linear(180deg,#121826,#1e293b)"}
{"type":"create","itemType":"text","position":[80,80],"properties":{"content":"SIGNAL / NOISE","fontSize":56,"color":"#f1f5f9","anchor":"top-left","name":"title"}}
{"type":"create","itemType":"rectangle","position":[260,600],"properties":{"width":120,"height":240,"color":"oklch(0.68 0.14 210)","anchor":"bottom-left","pivot":"bottom","name":"bar-0"}}
{"type":"create","itemType":"path","properties":{"segments":[[0,500],[400,430]],"smooth":true,"strokeColor":"#38bdf8","strokeWidth":4,"name":"curve"}}
{"type":"link","from":"hip","to":"knee","length":165,"thickness":[44,30],"name":"thigh","properties":{"fillColor":"#e76f51"}}
{"type":"create_many","itemType":"circle","name":"dot","properties":{"radius":4},"items":[[10,60],[18,60]]}
{"type":"group","itemIds":["$0","$1"],"groupName":"g1"}
{"type":"keyframe_animate","itemId":"$0","keys":{"time":[0,1],"x":[100,400],"y":[300,null],"easing":"easeOut"}}
{"type":"timeline","duration":5,"tweens":[{"to":"bar-*","from":{"scaleY":0},"vars":{"scaleY":1},"duration":0.8,"at":0.2,"stagger":0.15}]}
{"type":"relation","sourceId":"$0","targetId":null,"relationType":"time_expression","relationOptions":{"property":"rotation","expression":"sin(t*2)*15"}}
{"type":"pattern","action":"create","id":"w","kind":"phase_wave","members":{"names":"bar-*"},"params":{"amplitude":12,"period":1.2,"wavelength":5}}
{"type":"relation","sourceId":"item_9","targetId":"$0","relationType":"on_event_set_visibility","relationOptions":{"visible":true}}
{"type":"relation","sourceId":"$1","targetId":"item_9","relationType":"on_click_fire"}
Rules:
- position {x,y} goes at the op's top level; position is the item's CENTRE (anchor,pivot). ${KEYFRAME_RULE} segments KF: the whole point list.
- Rel:attached_to(offset,inherit_rotation),maintains_distance(distance; one per neighbour=hinge),is_midpoint_of(other),lies_on_line(other,t),points_at,driven_by,ribbon_trail(self:targetId:null;localOffset,velocityWidth,minSpeed,fadeRate,maxPoints,taper,smooth,color),spring_follow,path_wave,orbits,follows,moves_along_path,camera_animates.
- Rig(type rigging,action):create_skeleton->$sk0; then with skeletonId:"$sk0": add_bone(name,parentBoneId,length,angle),render_limbs(style:{color,torsoColor,headColor,limbWidth,headRadius}),add_pose_keyframe(time,pose:{bone:deg}),move_root(keyframes:[{t,x,y}]),set_ground_plane,plants_on,reaches_for,attach_item,skin_path,create_ik_chain,set_ik_target,add_secondary_motion.
- counter:{suffix,decimals}+KF counterValue;content(hold);dashArray+trimEnd;onionSkin:{count,step,opacity,tint}|{times,persist}.
- Color:oklch/oklab/hex,linear,radial(ellipse closest-side at 50% 40%, #a, transparent);blendMode,shadow*.
- Craft:glass,motionBlur,rgbSplit,waterReflect,relight,paintedMedium,goo,stepTiming;letterSpacing,wordSpacing,textTransform,textDecoration,justification.
- FX:execute_generator(bgColor:"none"),add_filter(filterType,params,namePattern:"glow-*"):blur{radius},fog,roughen,water_ripple,noise,vignette,deband,colorTint.
- Media:import_image(url,maxWidth,fit),import_svg,import_video(fit).
- Shaders(shaderIntensity,scale,edgeFeather;caustics: screen,behind:false):caustics|water|pond|lake|ocean|liquid|liquid_metal|heatmap|gem_smoke|sunbeams|wave_field|light_cone|light_ray|room.
- Fonts:Inter,Roboto,Roboto Mono,Oswald,Noto Serif,Caveat,Dancing Script,Great Vibes,Kaushan Script,Lobster,Pacifico,Sacramento,Satisfy.`,
    inputSchema: {
      type: 'object',
      properties: {
        operations: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              type: { type: 'string', enum: ['set_canvas_size', 'set_background', 'execute_generator', 'create', 'create_many', 'modify', 'delete', 'group', 'animate', 'apply_mask', 'play_timeline', 'keyframe_animate', 'relation', 'timeline', 'pattern', 'ring', 'grid', 'orbit', 'link', 'stagger', 'patch', 'add_filter', 'apply_effect', 'import_image', 'import_svg', 'import_video', 'media', 'rigging'] },
              width: { type: 'number' },
              height: { type: 'number' },
              preset: { type: 'string' },
              backgroundColor: { type: 'string' },
              url: { type: 'string' },
              svgString: { type: 'string' },
              maxWidth: { type: 'number' },
              maxHeight: { type: 'number' },
              scale: { type: 'number' },
              fit: { type: 'string', enum: ['contain', 'cover', 'none'] },
              opacity: { type: 'number' },
              rotation: { type: 'number' },
              blendMode: { type: 'string' },
              loop: { type: 'boolean' },
              generatorName: { type: 'string' },
              generatorParams: { type: 'object' },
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
              action: { type: 'string' },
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
        contactSheetOnly: { type: 'boolean' },
          },
          additionalProperties: true,
        },
        atomic: { type: 'boolean' },
      },
    },
  },

  pinepaper_keyframe_animate: {
    description: `Re-key: {"time":1,"properties":{"opacity":1}} or keys:{time,x}.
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
    description: `Pattern (phase_wave,stagger,ring,orbit).
EXAMPLE: {"action":"create","id":"w","kind":"phase_wave","members":{"names":"bar-*"},"params":{"amplitude":12}}`,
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
    description: `Export (duration defaults to 5 s). {"format":"mp4","duration":8,"fps":30} or {"format":"png","time":4}.`,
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
        allowStaleBuild: ALLOW_STALE_BUILD_PROPERTY,
        perScene: { type: 'boolean' },
        outputPath: { type: 'string' },
        contactSheet: { oneOf: [{ type: 'boolean' }, { type: 'string' }] },
        contactSheetOnly: { type: 'boolean' },
      },
      required: ['format'],
    },
  },

  pinepaper_event: {
    description: `Event channel (eventId for rel ops).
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
    description: `Clear canvas (resets ids).`,
    inputSchema: { type: 'object', properties: {} },
  },

  pinepaper_register_custom_relation: {
    description: `Needs PINEPAPER_ALLOW_CODE=1. Prefer batch ops (segments KF, ribbon_trail, time_expression, counterValue) first. Register JS relation.`,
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
    description: `Check relations, edit ops (only:'edit'), clipping.`,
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
    description: `Load extra tools. EXAMPLE: {"load":["map","diagram"]}`,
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
3. pinepaper_agent_export: format, duration and fps for a video. It returns the file path and the file's sha256 (SVG is saved to a file like other formats).
Use pinepaper_keyframe_animate to re-key one item afterwards, and pinepaper_pattern to move many named items with one declaration.
MOTION THAT IS A FUNCTION OF TIME (a bob, a pulse, a sweep, a wave) is a time_expression relation op in the batch, not hundreds of keys.

UNITS: pixels, top-left origin, y down; time in seconds; angles in degrees; colours as "#rrggbb".
Every call acts on the live canvas at once: re-sending a batch ADDS its items again, so delete them first to replay it.
Report a tool error as it is; do not write HTML or other code instead of these tools.
Events, starting over and custom relations are in the nine-tool lane, PINEPAPER_TOOLKIT=lane. For characters, styled scenes, maps, diagrams or sound, the full surface is PINEPAPER_TOOLKIT=agent.`;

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

/** Opt-in ultra-lean 2-tool surface (PINEPAPER_TOOLKIT=direct): batch build + export under <= 3,600 B total. */
export const DIRECT_TOOL_NAMES = [
  'pinepaper_agent_batch_execute',
  'pinepaper_agent_export',
] as const;

export const DIRECT_INSTRUCTIONS: string = `PinePaper direct (2 tools): write ./scene.batch.json, call batch ONCE {clearCanvas:true,operationsFile,export:{format:"mp4",fps:30,duration:4,contactSheet:true}}. No probes; max 1 polish. px(y down),s,deg; pos=CTR; KF abs; timeline offset; joined parts=link/rel, not baked KF; blur light/far planes; text only if asked; back-to-front; grounded.`;

export const DIRECT_DESCRIPTIONS: Readonly<Partial<Record<string, string>>> = {
  pinepaper_agent_batch_execute: `Op:{"type":"size"|"bg"|"add"|"many"|"kf"|"rel"|"mod"|"filt"|"img"|"svg"|"vid"|"rig"|"link",...} (operations|operationsFile in cwd;clearCanvas,export,atomic). "$0"..&names(prefer name w/ group);group({itemIds,groupName,onionSkin});many:name-0..
Shapes:text,circle,rectangle,ellipse,star,triangle,polygon,line({from,to}),arc,path(pathData|segments+closed+smooth,dashArray,dashOffset,trimStart,trimEnd),hexagon,diamond,arrow,heart,shader.
Color:oklch(L C H),oklab,hex,linear(deg,..),radial(ellipse closest-side at x% y%,a,transparent);blendMode,shadow*,anchor,pivot,zIndex.
Craft:glass,motionBlur,onionSkin({count,step,times,opacity,tint}),rgbSplit,waterReflect,relight,paintedMedium,goo,stepTiming,counter({suffix,decimals}). Type:letterSpacing,wordSpacing,textTransform,textDecoration,justification. Fonts:Inter,Roboto,Roboto Mono,Oswald,Noto Serif,Caveat,Dancing Script,Great Vibes,Kaushan Script,Lobster,Pacifico,Sacramento,Satisfy.
FX/gen:add_filter(blur|fog|roughen|water_ripple|noise|vignette|deband|colorTint),apply_mask,execute_generator(bgColor:"none").
Shaders:caustics(screen,behind:false)|water|pond|lake|ocean|liquid|liquid_metal|heatmap|gem_smoke|sunbeams|wave_field|light_cone|light_ray|room.
Media:import_image(url,maxWidth,fit),import_svg,import_video(fit).
KF/rel:kf({itemId,keys:{time:[0,1],x:[0,100]}|keyframes} shadowBlur/Color,dashOffset,trimStart/End,zIndex,segments,counterValue,content),timeline,pattern(phase_wave|stagger|ring|orbit),link({from,to,length,thickness}),rel(maintains_distance(1 per neighbour=hinge),is_midpoint_of(other),lies_on_line(other,t),time_expression,attached_to,ribbon_trail(self:targetId:null,localOffset,minSpeed,fadeRate,maxPoints,taper,smooth,color),spring_follow,path_wave,points_at,orbits,follows,moves_along_path,camera_animates).
Rig:create_skeleton->$sk0,add_bone({skeletonId:"$sk0",name,parentBoneId,length,angle}),render_limbs({skeletonId:"$sk0",style:{color,torsoColor,headColor,limbWidth,headRadius}}),add_pose_keyframe({skeletonId:"$sk0",time,pose:{bone:deg}}),move_root({skeletonId:"$sk0",keyframes:[{t,x,y}]}).`,
  pinepaper_agent_export: `Export to mp4, webm, gif, png, svg, pdf, sheet (duration,fps,time,outputPath,contactSheet 4x2,contactSheetOnly).`,
};

export const DIRECT_SCHEMAS: Readonly<Partial<Record<string, Record<string, unknown>>>> = {
  pinepaper_agent_batch_execute: {
    type: 'object',
    properties: {
      operations: { type: 'array', items: { type: 'object' } },
      operationsFile: { type: 'string' },
      clearCanvas: { type: 'boolean' },
      export: { type: 'object' },
      atomic: { type: 'boolean' },
    },
  },
  pinepaper_agent_export: {
    type: 'object',
    properties: {
      format: { type: 'string' },
      duration: { type: 'number' },
      fps: { type: 'number' },
      time: { type: 'number' },
      outputPath: { type: 'string' },
      contactSheet: { oneOf: [{ type: 'boolean' }, { type: 'string' }] },
      contactSheetOnly: { type: 'boolean' },
    },
    required: ['format'],
  },
};

export function applyLane<T extends ToolLike>(tools: T[], names: readonly string[] = LANE_TOOL_NAMES, mode: 'lane' | 'direct' = 'lane'): T[] {
  const byName = new Map(tools.map((t) => [t.name, t]));
  const overrides = mode === 'direct' ? DIRECT_DESCRIPTIONS : names === EDIT_TOOL_NAMES ? EDIT_DESCRIPTIONS : names === STARTER_TOOL_NAMES ? STARTER_DESCRIPTIONS : {};
  const schemaOverrides = mode === 'direct' ? DIRECT_SCHEMAS : {};
  const out: T[] = [];
  for (const name of names as readonly (typeof LANE_TOOL_NAMES)[number][]) {
    const tool = byName.get(name);
    if (!tool) continue;
    const description = overrides[name] || LANE_TOOLS[name].description;
    const inputSchema = schemaOverrides[name] || LANE_TOOLS[name].inputSchema;
    out.push({ ...tool, description, inputSchema } as T);
  }
  return out;
}

/** The contract an agent loads for the lane: the instructions plus the lane tools as tools/list sends them. */
export function laneContractText(tools: ToolLike[]): string {
  return LANE_INSTRUCTIONS + JSON.stringify(applyLane(tools));
}
