/**
 * PinePaper MCP Tool Definitions
 *
 * This file contains all the tool definitions for the MCP server.
 * Each tool has a name, description, and JSON schema for inputs.
 *
 * Note: Tool descriptions remain in English for optimal AI/LLM understanding.
 * User-facing messages (errors, success) are translated via i18n.
 */

import { EXPORT_PRESET_NAMES } from './chat-fit.js';
import { SCENE_GUIDE } from '../scene/guide.js';
import { Tool } from '../mcp/index.js';
import { I18nManager } from '../i18n/index.js';
import { COMPACT_DESCRIPTIONS } from './compact-descriptions.js';
import { MINIMAL_DESCRIPTIONS } from './minimal-descriptions.js';
import { craftToolDefinitions } from './craft-tools.js';
import { TOOL_TAGS } from './toolkits.js';
import { GUARDED_TOOLS, ALLOW_STALE_BUILD_PROPERTY } from './stale-build-guard.js';
import { STICK_GAITS, STICK_POSES, STICK_SEQUENCES, STICK_EXPRESSIONS, STICK_PROPS } from './stick-vocabulary.js';
import { AgentBatchOperationTypeSchema, GeneratorNameSchema, ItemTypeSchema, GRADIENT_DITHER_DOC } from '../types/schemas.js';
import { MASK_KEYS_SENTENCE } from '../types/mask-keys.js';
import { expressionGrammarText } from './expression-grammar.js';
import { VIDEO_TO_ANIMATION_DESCRIPTION, VIDEO_TO_ANIMATION_JSON_SCHEMA } from './video-to-animation.js';
import { FLIP_ENTRANCES, ENGINE_MAPS, ENGINE_MAP_PROJECTIONS, ENGINE_SHAPES, ENGINE_EASING_NAMES, WIGGLE_PROPERTIES, RELATION_PARAM_KEYS, DESIGN_MEDIA, DESIGN_MEDIA_APPLY, FILTER_TYPES, FILTER_DOCS, LINEAGE_KINDS, STYLED_SCENE_STYLES, STYLED_SCENE_STYLE_INFO, PATTERN_KINDS, ANIMATION_TYPES, ANIMATION_WAVEFORMS, ANIMATION_ORIGINS, ENGINE_EFFECT_TYPES } from './engine-lists.js';
import {
  EffectTypeSchema,
  AgentExportFormatSchema,
  RelationTypeSchema,
  CAPTION_PALETTE_NAMES,
  STAGE_LOOK_NAMES,
  STAGE_MODE_NAMES,
  STAGE_MASK_NAMES,
  STAGE_FRAME_NAMES,
  STAGE_BACKDROP_NAMES,
  SimpleAnimationTypeSchema,
  EasingSchema,
  KEYFRAME_EASINGS,
  EASING_DESCRIPTIONS,
  KEYFRAME_EASING_JSON_SCHEMA,
  GEOMETRY_OPERATIONS,
  THREAD_STITCHES,
} from '../types/schemas.js';

/**
 * Vocabulary lists derived from Zod schemas so tool descriptions stay in
 * sync automatically. The description-schema-parity test
 * (src/__tests__/unit/description-schema-parity.test.ts) fails CI if any
 * tool description that names a vocabulary slot drops or invents values
 * relative to the source-of-truth schema.
 */
const EFFECT_TYPES_LIST = EffectTypeSchema.options.join(', ');
const SIMPLE_ANIMATION_TYPES_LIST = SimpleAnimationTypeSchema.options.join(', ');
// The easings a keyframe accepts, derived from the schema so a description
// can never list one keyframe_animate rejects.
const KEYFRAME_EASINGS_LIST = EasingSchema.options.join(', ');
const EASING_LINES = KEYFRAME_EASINGS.map((e) => `- ${e}: ${EASING_DESCRIPTIONS[e]}`).join('\n');

// =============================================================================
// AI AGENT GUIDE (exported for pinepaper_tool_guide)
// =============================================================================

/**
 * THE DOOR CHOICE. "Everything in ONE batch_execute" and "use generators for
 * rich backgrounds" lead to the stock result (a procedural backdrop, primitive
 * shapes, a pulse) the quality bar rejects. Higher-level tools go first; the
 * batch is the glue. One copy, so the places
 * a model reads it cannot drift apart.
 */
/** One row of the door table: a request type and the tools that answer it, in preference order. */
type Door = { when: string; doors: Array<{ tool?: string; text: string }>; always?: boolean };
const DOORS: Door[] = [
  { when: 'A scene or landscape drawn in an art style (cut paper, ink, watercolour, dither, flow, ASCII)', doors: [{ tool: 'pinepaper_styled_scene', text: 'pinepaper_styled_scene' }] },
  { when: 'Make THIS item, character or scene look like a style (8-bit, blueprint, ink sketch, halftone, paper cutout…)', doors: [{ tool: 'pinepaper_look', text: 'pinepaper_look (describe first)' }] },
  { when: 'A story or several beats from prose: a video in N parts, or a click-through widget', doors: [{ tool: 'pinepaper_story', text: "pinepaper_story (from_text; nav: 'scenes' for a VIDEO, 'panels' for a widget)" }, { tool: 'pinepaper_scene_playback', text: 'scene chains (pinepaper_scene_playback: cutSound, play)' }] },
  { when: 'An ORIGINAL character from a description, or a cast of variants', doors: [{ tool: 'pinepaper_original_character', text: 'pinepaper_original_character (describe first, then create)' }] },
  { when: 'A character that acts (expressions, poses, walks)', doors: [{ tool: 'pinepaper_character', text: 'pinepaper_character' }, { tool: 'pinepaper_stick', text: 'pinepaper_stick' }, { tool: 'pinepaper_rigging', text: 'pinepaper_rigging' }, { tool: 'pinepaper_deform', text: 'squash and stretch via pinepaper_deform' }] },
  { when: 'A number that counts up (KPI, year, timer)', doors: [{ tool: 'pinepaper_create_item', text: 'create_item text with counter; years: counter {from: -30000, to: 2026, era: true}' }] },
  { when: 'An item that moves with intent (pops in, hops, bounces, rolls, flies, lands)', doors: [{ tool: 'pinepaper_choreograph', text: 'pinepaper_choreograph: beats, not hand-timed keyframes' }] },
  { when: 'One element that becomes the next with no cuts (a pill → a field → a card)', doors: [{ tool: 'pinepaper_morph_sequence', text: 'pinepaper_morph_sequence' }] },
  { when: 'A title or caption with craft', doors: [{ tool: 'pinepaper_text_style', text: 'pinepaper_text_style (display styles; cursive with animate writes itself on)' }, { tool: 'pinepaper_text_effect', text: 'pinepaper_text_effect' }] },
  { when: 'A poster or layout in an aesthetic, or a collage', doors: [{ tool: 'pinepaper_design_system', text: 'pinepaper_design_system (compose)' }, { tool: 'pinepaper_compose', text: 'a collage: pinepaper_compose' }] },
  { when: 'A painted, stitched, hatched, inked or cut-paper look on shapes or photos', doors: [{ tool: 'pinepaper_design_medium', text: 'pinepaper_design_medium' }, { tool: 'pinepaper_image_filter', text: 'photos also pinepaper_image_filter (watercolor, painterly)' }] },
  { when: 'A brand', doors: [{ tool: 'pinepaper_brand_kit', text: 'pinepaper_brand_kit set (first): every item made afterwards inherits it' }] },
  { when: 'Sound, music & stock media', doors: [{ tool: 'pinepaper_sound', text: 'pinepaper_sound' }, { tool: 'pinepaper_audio_beats', text: 'pinepaper_audio_beats' }, { tool: 'pinepaper_beat_cuts', text: 'pinepaper_beat_cuts' }, { tool: 'pinepaper_stock_media', text: 'pinepaper_stock_media' }] },
  { when: 'Thousands to a million similar marks (a crowd, swarm, starfield, rain)', doors: [{ tool: 'pinepaper_instances', text: 'pinepaper_instances (rules first): one item, not one per mark' }] },
  { when: 'Particles that survive save and export (confetti bursts, a trail), or custom per-frame drawing', doors: [{ tool: 'pinepaper_emitter', text: 'pinepaper_emitter' }, { tool: 'pinepaper_render_hook', text: 'custom drawing: pinepaper_render_hook' }] },
  { when: 'A camera move through the piece, or 3D', doors: [{ tool: 'pinepaper_camera_director', text: 'pinepaper_camera_director' }, { tool: 'pinepaper_world3d', text: '3D: pinepaper_world3d' }, { tool: 'pinepaper_relight', text: 'pinepaper_relight' }] },
  { when: 'Typeset LaTeX equations, term-matching morphs, derivations', doors: [{ tool: 'pinepaper_equation', text: 'pinepaper_equation' }] },
];

/**
 * The door block for a host's tool list. A host
 * that offers only some tools passes their names: a row keeps only the doors
 * that host has, and a row with none is dropped — so the model is never told
 * to "use pinepaper_X" for a tool it cannot see. With no list, every door.
 */
export function buildDoorBlock(available?: Iterable<string>): string {
  const has = available ? new Set(available) : null;
  const rows = DOORS.map((d) => {
    const doors = d.doors.filter((x) => !has || !x.tool || has.has(x.tool));
    return doors.length ? `- ${d.when} → ${doors.map((x) => x.text).join('; ')}` : null;
  }).filter(Boolean);
  return [
    'CHOOSE THE HIGHEST-LEVEL TOOL FIRST. Primitive shapes over a generator backdrop with a pulse is the stock result users reject; reach for it only when nothing below fits the brief.',
    ...rows,
    'pinepaper_agent_batch_execute then does the glue in ONE call: extra items, keyframes, relations, masks, effects, playback.',
    'If no tool reaches what the brief asks, tell the user what is missing instead of handing over a lesser result as done.',
  ].join('\n');
}

/** The full door block (every tool), for the guide and a local server. */
export const CHOOSE_THE_DOOR = buildDoorBlock();

/** The tools the door table sends a model to (the core profile's `craft` seed is held equal to this). */
export const DOOR_TOOLS: readonly string[] = [...new Set(DOORS.flatMap((d) => d.doors.map((x) => x.tool).filter((t): t is string => !!t)))];

export const AI_AGENT_GUIDE = `You are connected to PinePaper Studio. For anything the person wants to SEE (a film, a picture, a diagram, a page to print), these tools make it. Do not hand over an HTML page, a React component or a CSS animation in their place, and if a tool fails, say so.
That rule is about SUBSTITUTION, not about formats: \`pinepaper_export_widget_html\` exports a scene as a self-contained web page, \`pinepaper_export_widget\` as an embeddable widget, and \`pinepaper_execute_custom_code\` runs your own Paper.js on the canvas where the host allows it.

─── CHOOSE BY WHAT THE PERSON WILL DO WITH IT ───

A FILM, A PICTURE OR A PAGE TO PRINT → pinepaper_draw. You write canvas code, one call makes the file. How: pinepaper://docs/draw. Not in your tool list: pinepaper_set_toolkit {load: ["pinepaper_draw"]}.

A SCENE THEY WILL KEEP EDITING, OR AN ANIMATED SVG → separate, named items on the canvas. The rest of this guide is about that.

${CHOOSE_THE_DOOR}

─── WORKFLOW FOR AN EDITABLE SCENE ───

1. Only when a craft tool above fits the brief: pinepaper_agent_start_job (canvasPreset) clears and sizes the canvas, then call the craft tool.
2. pinepaper_agent_batch_execute, ONE call for the rest: canvas size, background, items, motion, and the export. With no craft tool, start it with clearCanvas: true. After one, leave clearCanvas out: it would erase its work.
3. Look at the result ONCE, at the end: the export's contact sheet, or pinepaper_agent_end_job. Something wrong: fix all of it in one more call. Else stop.
4. To hand over something editable: pinepaper_export_scene {full: true, name}. The person opens the file in PinePaper Studio.

Every call acts on the live canvas at once. Sending the same batch twice makes every item twice: change items with modify and delete, or start again with clearCanvas: true.

─── DRAW IT YOURSELF ───

People, animals, vehicles, buildings, products: DRAW THEM. One path item per part (pathData with C and Q curves), each part named, then a "group" op (itemIds, groupName). Later items are drawn over earlier ones. Circles and rectangles alone look like a placeholder. A whole animal, ready to run: pinepaper://docs/getting-started

An SVG is for artwork the person already has (their logo): pinepaper_import_svg. For a stock icon they ask for: pinepaper_search_assets, then pinepaper_import_asset. An imported SVG is ONE item; pinepaper_group {action: "break_apart"} splits it into parts.

Photos: pinepaper_import_image. pinepaper_detect_objects finds what is in one (asNodes: true gives items a relation can hold on to: a hat that follows a head), pinepaper_extract_object cuts one thing out.

COMPOSITE OBJECTS: group the parts of ONE object (a car: body, wheels, windows). Ungrouped, dragging the car moves only the piece that was grabbed. Refer to items made in the same batch by name, or as "$0", "$1" in the order they were made. Do not group a whole scene whose things move separately. Grouping can be undone: pinepaper_group {action: "ungroup"}.

─── BATCH OPERATIONS ───

Canvas:  set_canvas_size (width and height, or preset), set_background, execute_generator
Items:   create, modify, delete, group, import_image, import_svg
Motion:  keyframe_animate (set times), relation (a behaviour that lasts), animate (a loop: pulse, bounce, swing…), pattern and stagger (many items), timeline
Look:    apply_mask (uncover), apply_effect (glow, sparkle, confetti…), add_filter

Items: text, path, circle, rectangle, ellipse, triangle, polygon, star, line, arc, arrow, heart and more. A shader item (water, liquid metal) or a field item (one formula, many marks) is drawn per frame.
One item can have a loop, keyframes, a relation and a mask at once.

MOVE vs ANIMATE:
- "Put X at (x, y)", "move X to the corner" → modify {x, y}: at once, no motion.
- "Slide it over 2 s", "have it drift to the corner" → keyframe_animate with two keyframes. Setting animationType to "keyframe" without keyframes moves nothing.
- "Follow these points" → one moves_along_path relation with path: [[x, y], …].
- "The moon orbits the earth", "the label follows the car", a bob or a sway → a relation (orbits, attached_to, time_expression): one line, and it still holds when the other thing moves.

─── VISUAL COMPOSITION ───

- Subject first, large: about half of the canvas. Then what it stands on. Then what is behind it, if the piece needs that.
- Colours come from the subject and the brief: three strong ones, with clear contrast between text and what is under it.
- Keep everything 5% in from the edge. Set the canvas size in the call and place things for that size.
- Lines of text: each has its own y, at least 1.4 × the font size apart, and clear of everything that moves.
- One look carries the piece. No sparkles, rays or grain without a reason.

─── GENERATORS ───

A generator is a BACKDROP under a subject; on its own it is the stock look. A plain colour is often better. Soft: drawGradientMesh, drawBokeh, drawOrganicFlow. Technical: drawGrid, drawCircuit. Natural: drawSunsetScene, drawWaves. Exact pages: drawMaze, drawWordSearch, drawTracingSheet.
Most of what a generator paints is not registered as items, so it cannot be picked or changed afterwards: run it again with other params.

─── TOOLS OF THEIR OWN (not batch operations) ───

Load a group with pinepaper_set_toolkit {load: ["map"]}. Guides: pinepaper://docs/{map-tools,diagrams,masks,generators,effects-and-filters,fonts,custom-paths,relations}
- Diagrams: pinepaper_import_mermaid makes shapes, arrows and layout from a few lines of text. To place shapes yourself: pinepaper_create_diagram_shape, pinepaper_connect, pinepaper_auto_layout.
- Maps: pinepaper_map, pinepaper_map_regions, pinepaper_globe
- Charts: pinepaper_create_chart
- Bending and squashing: pinepaper_deform. Game sprites: pinepaper_sprite_sheet
- Gravity and collisions: pinepaper_physics. Reacting to the pointer: pinepaper_interaction
- Rulers and snapping: pinepaper_measurement

Fewer tools, for a scene of shapes, text, keyframes and relations alone: pinepaper_set_toolkit {toolkit: "lane"}, or start the server with PINEPAPER_TOOLKIT=lane.

─── CANVAS & EXPORT ───

Presets: instagram-post (1080x1080), instagram-story and tiktok (1080x1920), youtube-thumbnail (1280x720), full-hd-1080p (1920x1080), twitter-post (1200x675). Platform names (instagram, youtube) belong to pinepaper_agent_export, not to the canvas.
pinepaper_agent_export: MP4, GIF, WebM, SVG, PNG, PDF, or WAV for the sound alone. "sheet" shows several moments in one picture.
`;

/*
 * The AI_AGENT_GUIDE constant above is included as a comment in verbose/compact modes
 * and served on-demand via pinepaper_tool_guide in minimal mode.
 */

// =============================================================================
// TOOL DEFINITIONS
// =============================================================================

export const PINEPAPER_TOOLS: Tool[] = [

  // ---------------------------------------------------------------------------
  // LAYER 1 — ATOMS: CANVAS TOOLS
  // ---------------------------------------------------------------------------
  {
    name: 'pinepaper_set_background_color',
    annotations: {
      title: 'Set Background Color',
      readOnlyHint: false,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
    description: `Set the canvas background color.

USE WHEN:
- Changing scene background
- Setting up canvas before adding items`,
    inputSchema: {
      type: 'object',
      properties: {
        color: {
          type: 'string',
          description: 'Background color (hex, rgb, or named)',
        },
      },
      required: ['color'],
    },
  },

  {
    name: 'pinepaper_set_canvas_size',
    annotations: {
      title: 'Set Canvas Size',
      readOnlyHint: false,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
    description: `Change the canvas dimensions.

IMPORTANT: Call this BEFORE creating items if you need a specific canvas size. Without it the page has no edges: it counts as 1920x1080, video has that size, and a still is cut to what is drawn.

USE WHEN:
- Starting a new design - SET SIZE FIRST before adding items
- Setting up for specific format (Instagram, YouTube, etc.)
- Custom canvas size requirements
- Design elements extend beyond current canvas bounds

COMMON PRESETS (studio keys or platform aliases; an unknown key is refused with the full list):
- instagram-post: 1080x1080 · instagram-portrait · instagram-story: 1080x1920
- youtube-thumbnail: 1280x720 · youtube-short · tiktok: 1080x1920
- twitter-post: 1200x675 · facebook-post · linkedin-post · pinterest-pin
- full-hd-1080p: 1920x1080 · hd-720p: 1280x720 · 4k / uhd / 3840x2160 / uhd-4k-16x9: 3840x2160 · 4k-portrait: 2160x3840 · a4-portrait / a4-landscape and other print sizes

Max canvas size: 16384 per side (a 12000 px DOOH or projection canvas fits); above 8192 Safari / iOS may not render it, Chrome and Firefox do. For wedding invitations, event cards, or detailed designs, use at least 1080x1080 or larger.`,
    inputSchema: {
      type: 'object',
      properties: {
        width: { type: 'number', description: 'Canvas width in pixels (100-16384)' },
        height: { type: 'number', description: 'Canvas height in pixels (100-16384)' },
        preset: {
          type: 'string',
          description: "A studio preset key instead of width/height, e.g. 'instagram-post', 'instagram-story', 'youtube-thumbnail', 'tiktok', 'full-hd-1080p'. An unknown key is refused with the known ones.",
        },
      },
      // width + height, or preset alone (enforced by the Zod schema).
    },
  },

  {
    name: 'pinepaper_get_canvas_size',
    annotations: {
      title: 'Get Canvas Size',
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
    description: `[Utility] Get the current canvas dimensions.

USE WHEN:
- Need to know current canvas size before positioning items
- Checking if canvas needs to be resized
- Calculating positions relative to canvas bounds`,
    inputSchema: {
      type: 'object',
      properties: {},
    },
  },

  {
    name: 'pinepaper_clear_canvas',
    annotations: {
      title: 'Clear Canvas',
      readOnlyHint: false,
      destructiveHint: true,
      idempotentHint: true,
      openWorldHint: false,
    },
    description: `Clear all items from the canvas, removing everything including any welcome template items.

USE WHEN:
- User wants to start fresh with an empty canvas
- Need to remove all existing items before creating new ones
- Clearing the welcome template that appears for first-time visitors
- User says "clear everything", "start over", "reset canvas", "remove all items"

IMPORTANT NOTES:
- This removes ALL items from the canvas permanently
- The welcome template (shown to first-time visitors) will be cleared
- After clearing, use pinepaper_get_items to verify the canvas is empty
- Item ids start again at item_1 (one past any id still on the canvas), so a batch replayed after a clear gets the same ids
- If items persist after clearing, try pinepaper_refresh_page instead`,
    inputSchema: {
      type: 'object',
      properties: {},
    },
  },

  {
    name: 'pinepaper_refresh_page',
    annotations: {
      title: 'Refresh Page',
      readOnlyHint: false,
      destructiveHint: true,
      idempotentHint: true,
      openWorldHint: true,
    },
    description: `Refresh the PinePaper Studio page in the browser. This is the most reliable way to get a completely clean canvas.

USE WHEN:
- pinepaper_clear_canvas didn't fully remove all items
- Need a guaranteed clean slate
- Want to remove the welcome template completely
- Troubleshooting issues with the canvas state
- User explicitly asks to "refresh" or "reload"

IMPORTANT NOTES:
- This reloads the entire page, which resets everything
- All unsaved work will be lost
- You may need to wait a moment after refresh before executing other commands

WHAT YOU ACTUALLY GET, which is not always an empty canvas:
- The template picker and a "Restore your previous work?" dialog can both
  appear after a reload — observed in agent mode. A screenshot taken straight
  afterwards shows those, not your scene, so do not read one as evidence that
  the canvas is broken or that your items failed to draw.
- Dismiss or clear whatever appears before judging the result, and prefer
  pinepaper_agent_reset when you want a clean canvas rather than a clean PAGE:
  it skips the reload and the dialogs entirely.
- Neither an absent welcome template nor an empty canvas is guaranteed after
  a reload.`,
    inputSchema: {
      type: 'object',
      properties: {},
    },
  },

  // ---------------------------------------------------------------------------
  // LAYER 1 — ATOMS: ITEM TOOLS
  // ---------------------------------------------------------------------------
  {
    name: 'pinepaper_create_item',
    annotations: {
      title: 'Create Item',
      readOnlyHint: false,
      destructiveHint: false,
      idempotentHint: false,
      openWorldHint: false,
    },
    description: `Create an item on the PinePaper canvas. Returns an itemId (e.g., "item_1") that you MUST save to reference this item later.

USE WHEN:
- User wants to add text, shapes, or graphics to the canvas
- Creating new visual elements (circles, stars, rectangles, etc.)
- Starting a new scene or composition

IMPORTANT:
- Save the returned itemId! You need it for pinepaper_add_relation, pinepaper_modify_item, pinepaper_delete_item, etc.
- properties.id chooses the itemId yourself ("sun", "title"): the same call names the same item on every run, so a replay after pinepaper_clear_canvas addresses the same ids. An id a live item already holds gets a suffix ("sun_2"); the returned itemId is always the one to use. Letters, digits, spaces, - and _: an id with a quote, backslash or line break is refused. Without it, ids are item_1, item_2, … and start again at item_1 after a clear.
- A closed shape with a strokeColor and no fill (fillColor, color) is an OUTLINE; name a fillColor to fill it.
- If there's a welcome template on the canvas, use pinepaper_clear_canvas first
- Position defaults to the middle of the page. Use position: {x, y} or [x, y] (both forms accepted) to place elsewhere. Position is the item's bounding-box CENTRE, not its top-left corner.
- ROTATION is a property, at creation: properties: { rotation: 45 } — degrees, clockwise, about the item's own centre. It does not need a second call, and pinepaper_modify_item takes the same property afterwards; keyframe_animate and the driven_by relation both animate it. A radial figure — a sunburst of thin triangles, a clock face, a compass rose — is N creates at rotation: i * (360/N), which is what pinepaper_agent_batch_execute is for. Nothing here needs to be faked with arcs or chevrons.
  ⚠️ Rotation applies at create and in keyframes; it is BAKED INTO THE GEOMETRY, so reading item.rotation back returns 0. Verify by geometry or pixels, never by re-reading the property — a 12-ray sunburst has 12 visibly different rays that every report rotation 0, and checking the property is how you conclude a working feature does nothing.
- DO NOT take screenshots after every create operation. Trust the API response - if it returns success, the item was created. Take ONE screenshot at the end to verify the final result.

DRAWING A PERSON, AN ANIMAL OR AN OBJECT ("draw a witch", "a cat face", "a bus"):
- Draw it yourself: one itemType "path" per part (pathData with C and Q curves), each part named, then group the parts. Ten to twenty parts make a good character.
- Send them as one pinepaper_agent_batch_execute call, not one call per part. A worked example: pinepaper://docs/getting-started
- Circles and rectangles alone look like a placeholder: use curves for the outline, plain shapes for eyes and wheels.
- For a film, a picture or a page to print there is a shorter way: pinepaper://docs/draw

ITEM TYPES:

EVERY type below also takes an anchor, which says WHICH CORNER your x/y meant.
Position is the bounding-box CENTRE by default. Anything that computed a layout
box — a design system, or any CSS-shaped mental model — authored the TOP-LEFT
instead, and passing those coordinates straight in displaces every item by half
its own size. anchor: 'top-left' (also top, top-right, left, center, right, bottom-left, bottom,
bottom-right; origin is an alias for the parameter) fixes that without you computing
bounds you cannot know until the item exists. It is applied after size and
rotation, so it uses the item's real box.
PIXEL-EXACT SLOTS (a spec'd 615x345 end-screen box, a UI frame): use anchor
'top-left' with WHOLE-NUMBER x, y, width and height. A centred box with an odd
width or height has its edges on half pixels, which renders 1 px short with a
soft anti-aliased edge (measured: 615x345 centred came out 614x344).

EVERY type below also takes a label, which wraps the item in a labelled group —
you do not need a second create call and a hand-computed position to caption a
shape. A string is the short form; the object form places and styles it:
label: { content: 'Start', position: 'top', offset: [0, 10], fontSize: 14,
fontFamily: 'Inter, sans-serif', color: '#ffffff', backgroundColor: null }.
position takes center (default), top, bottom, left, right or a corner. Use
label.position for placement: it works here today, and where the sibling
labelPosition spelling is also accepted, label.position wins.
Labelling a text item gives you TWO text items in the group — the body and the
label. That is what you want for a caption; it is a surprise if you expected
the label to replace the content.

- text: Text content with font styling (properties: content, fontSize, color, fontFamily, justification, fontWeight, fontStyle, leading, lineHeight, letterSpacing, wordSpacing, textTransform, textDecoration, maxWidth)
  maxWidth: wrap the text onto lines no wider than this (canvas px) at its font size, keeping the edge it was placed by (justification across, anchor top / bottom, else the centre); wrapWidth and wordWrap: true with width mean the same. A text is as wide as its words, so width alone is not read on text. The result's textWrap gives {lines, overflow, bounds}; overflow means one word is wider than maxWidth. A phone caption: maxWidth = canvas width minus margins. To also shrink the font to fit a box, use fit instead. modify_item maxWidth sets a new width; maxWidth: null unwraps.
  fontWeight: 400 / 700 / 'bold'. A weight the font has no face for draws as the nearest face (900 as 700 on most system fonts); where the studio measures it, governor.engineWarnings carries font_weight_no_face { weight, drawsAs }. fontStyle: 'italic'. leading: line spacing in px; lineHeight: a multiple of fontSize (<= 4) or px. Multi-line content splits on \n.
  Current studio: wordSpacing (px, or a CSS length in px / em; it animates), textTransform ('uppercase' / 'lowercase' / 'capitalize' / 'none'), textDecoration ('underline' / 'line-through' / 'overline', combinable as 'underline overline'; 'none' clears) and textAlign: 'justify' (every line but the last stretched at its spaces) are drawn, on create, modify and keyframes; the result's typography reads back what the item holds. An older studio does not draw them, and its result says so (typography.applied: false; keyframes name them in ignoredProperties).
  fit: {maxWidth, maxHeight?, minFontSize? (8), maxFontSize? (current), wrap? (true), hold? ('top' | 'center' | …)} — auto-size the text into a box, keeping its anchored edge. The box is remembered: changing content later refits (shrinks, or grows back to maxFontSize); modify_item {fit: {...}} sets a new box; {fit: null} stops fitting. The result's textFit says {fontSize, lines, fits}; fits:false means it overflows even at minFontSize. Studios without auto-fit say so in textFit. Every export's fidelity then lists text_overflow for any text past its box or off the frame — the check to run before a batch of variants.
  direction: 'auto' (default: the first strong letter decides, so Arabic and Hebrew need nothing) | 'ltr' | 'rtl' — the paragraph's base direction, which places neutrals like the final period (aliases textDirection, dir). The result's direction says whether the studio applied it; a studio without RTL support lays text out left-to-right and says so. justification: 'right' is alignment, not direction.
  tabularFigures: true (or fontVariantNumeric: 'tabular-nums', or fontFeatures containing 'tnum') — fixed-width digits, so a counter, price or timer does not jitter as it changes. The result's tabularFigures.applied is measured on the current studio: true only when the layout moves a digit's advance; false with a reason (font-digits-already-equal: the font's digits are one width already, so nothing changes and steadyWidth is true; rtl; not-requested); 'unverified' on an older studio that records the request but cannot measure it.
  strokePosition: 'outside' — the stroke sits entirely outside the letters (drawn under the fill at twice strokeWidth), so a thick caption / meme outline keeps the letterform; 'center' (default) is the ordinary stroke. The result's strokePosition says whether the studio applied it.
- circle: Circular shape (properties: radius, color, strokeColor, strokeWidth)
- star: Star shape (properties: radius1, radius2, innerRadius, points, starPoints, color)
  radius1 is the OUTER radius and is what sizes the star; radius or
  width/height size it equally well. radius2 (or innerRadius) sets the inner
  waist radius; innerRadiusRatio sets that waist ratio directly and needs no
  radii at all. points (or starPoints) defaults to 5.
- equation: Native LaTeX equation (properties: latex, fontSize, color, displayMode) — renders fractions, integrals, sums, limits, matrices, and scripts cleanly; for morphing, ValueTrackers, and alwaysRedraw, use pinepaper_equation.
  A star is always radially symmetric — given width and height it uses the
  smaller — and the size you give is the radius BOX, the circle the tips
  touch. The visible bounds are never larger than that box and usually
  smaller — they fill it only when points is a multiple of 4.
- rectangle: Rectangle (properties: width, height, color, cornerRadius)
- triangle: Triangular shape (properties: width, height, color, angles, kind)
  Defaults to a 100x86 isosceles. For any OTHER triangle, do not hand-build it
  from a path — name it: kind: 'right' | 'equilateral' | 'isosceles' |
  'obtuse' | 'acute' | 'scalene', or give exact interior angles in degrees,
  angles: [30, 60] (the third is inferred) or [30, 60, 90]. Angles that nearly
  sum to 180 are normalized, so rounding is safe. With angles or kind the
  triangle scales UNIFORMLY into the width x height box — the angles are fixed
  and win, so one axis comes out smaller than requested. That is the only way
  to keep a 'right' triangle actually right.
  An angle set the engine cannot use — fewer than two entries, or any angle
  outside 0.5-179.5 degrees — falls back to the default isosceles SILENTLY,
  with no error. If you asked for a right triangle and got an isosceles one,
  the angles were rejected.
- polygon: Regular polygon with N sides (properties: sides, radius, color)
  points additionally accepts an explicit VERTEX LIST — [[x, y], ...] or
  [{x, y}, ...], three or more, in canvas coordinates — which builds that
  exact, possibly IRREGULAR polygon and ignores sides. Reach for this before
  path when the outline is straight-edged. A plain number in points is not a
  vertex list and falls through to sides (default 6).
  In the vertex-list form the coordinates are ABSOLUTE canvas coordinates and
  position is ignored — the polygon lands where its points say, not where you
  positioned it. Offset the points yourself, or use sides + radius + position.
- ellipse: Oval shape (properties: width, height, color) — defaults to 100x60
- path: Custom path with segments or SVG data (properties: segments, pathData, strokeColor, fillColor, closed, smooth)
  color on a path: a CLOSED path (closed:true, or pathData ending in Z) is FILLED with it; an OPEN path is STROKED with it. Pass fillColor / strokeColor to say exactly which.
- line: Line between two points (properties: from, to, strokeColor, strokeWidth)
- arc: Curved arc through three points (properties: from, through, to, strokeColor)
- pentagon: Regular 5-sided polygon (properties: radius, color)
- hexagon: Regular 6-sided polygon (properties: radius, color)
- diamond: 4-sided diamond/rhombus (properties: radius, color)
- arrow: Right-pointing block arrow (properties: width, height, color)
- heart: Heart shape (properties: width, height, color) — defaults to 80x80
- disk: Filled disk — the region inside a circle (properties: radius, color)
- circle-outline: The circle CURVE — stroked, no interior (properties: radius,
  strokeColor, strokeWidth)
- arrow-right: Alias for arrow — the same definition under the name the shape
  grids use. Identical output and the same width, height and color; both are
  listed because both are accepted.

SPEECH AND ANNOTATION SHAPES — the engine draws these; use one instead of
hand-building an outline from a path. All take width, height and color, and the
descriptions below are the engine's own. Three further parameters are each
read by six of these eight shapes, and THE THREE SIXES ARE NOT THE SAME SIX —
a shape missing from a list ignores that parameter silently, so check before
you pass it:
  cornerRadius — speech-bubble, speech-bubble-pointed, comment-box,
    callout-box, double-bubble, quote-bubble
  tailDirection (bottom-left | bottom-right | bottom | top-left | top-right |
    top | left | right) — speech-bubble, speech-bubble-square,
    speech-bubble-pointed, thought-bubble, comment-box, callout-box
  tailSize (0-1, default 0.35) — speech-bubble, speech-bubble-square,
    speech-bubble-pointed, comment-box, callout-box, double-bubble
- speech-bubble: Classic round speech bubble with triangular tail.
- speech-bubble-square: Rectangular speech bubble with sharp corners and
  pointed tail.
- speech-bubble-pointed: Tooltip-style bubble with arrow pointer (tail defaults
  to "bottom").
- thought-bubble: Cloud-like thought bubble with trailing dots.
- comment-box: Modern chat message bubble with high corner radius.
- callout-box: Annotation callout with narrow arrow (tail defaults to "left").
- double-bubble: Two overlapping bubbles for conversation (properties:
  secondaryColor).
- quote-bubble: Stylized bubble with quotation marks.

PATH FOR CUSTOM SHAPES:
Use itemType: "path" with either:
- segments: Array of [x,y] points for polygons, e.g. [[100,100], [200,50], [300,100]]
- pathData: SVG path string for curves, e.g. "M 100 100 C 150 50, 250 50, 300 100 Z"
  With a position, pathData is placed by the CENTRE OF ITS BOUNDS at (x, y). For data authored around its own (0,0) (an SVG symbol, a star), anchor: 'origin' puts that (0,0) at (x, y) instead, so an asymmetric shape is not shifted by its bounds' offset.

ADVANCED STYLING (NEW):
All shapes support these additional properties:
- No fill (stroke-only outlines, line art): fillColor: null, 'transparent' or 'none', with a strokeColor and strokeWidth.
- fillOpacity (0..1): the solid fill's own alpha, apart from opacity (which fades the stroke too) — on text, fillOpacity: 0.3 with a strokeColor is a see-through letter with a solid outline. Not applied to a gradient fill. The result's fillOpacity says whether the studio applied it (an older studio ignores the key and says so).
- Gradients: color can be an object: {type: "linear"|"radial", stops: [{color: "#fff", offset: 0}, {color: "#000", offset: 1}], origin: [x,y], destination: [x,y]}. Without origin / destination a radial gradient is centred on the item's own bounds and reaches its right edge, wherever anchor put it; a linear one runs top to bottom across the item's bounds. Pass origin and destination (canvas px) for any other direction.
- Shadows: shadowColor, shadowBlur (pixels), shadowOffset: [x, y]
- Blend modes: blendMode: "multiply"|"screen"|"overlay"|"darken"|"lighten"|etc.
- Opacity: opacity (0-1)

EXAMPLES:
- "Create red text saying HELLO" → itemType: "text", properties: {content: "HELLO", color: "#ef4444", fontSize: 48}
- "Add a blue circle" → itemType: "circle", properties: {radius: 50, color: "#3b82f6"}
- "Create a 5-pointed gold star" → itemType: "star", properties: {radius1: 60, radius2: 30, points: 5, color: "#fbbf24"}
- "Draw a heart" → itemType: "path", properties: {pathData: "M 300 350 C 300 300, 250 250, 200 250 C 150 250, 100 300, 100 350 C 100 450, 300 550, 300 550 C 300 550, 500 450, 500 350 C 500 300, 450 250, 400 250 C 350 250, 300 300, 300 350 Z", fillColor: "#ef4444"}
- "Circle with radial gradient" → itemType: "circle", properties: {radius: 50, color: {type: "radial", stops: [{color: "#ff6b6b", offset: 0}, {color: "#c0392b", offset: 1}]}}
- "Rectangle with shadow" → itemType: "rectangle", properties: {width: 100, height: 50, color: "#3b82f6", shadowColor: "rgba(0,0,0,0.5)", shadowBlur: 10, shadowOffset: [5, 5]}

ITEM PROVENANCE:
Items on the canvas can originate from multiple sources — all become first-class items with itemIds:
- pinepaper_create_item: Direct shape creation (this tool)
- pinepaper_import_svg: SVG file import → becomes a full item
- pinepaper_import_image: Raster image import → becomes a full item
- pinepaper_import_asset: Pre-made asset import → becomes a full item
All imported items participate in the relation and animation systems just like natively created items.

RENDER-TIME SURFACES — 'shader' and 'field':
These are not shapes. A shape is built as an item and drawn from its geometry; a
surface has no geometry — it is evaluated, per pixel or per sample, as each frame
is drawn. Use them for things a vector cannot be: an open sea, a drifting field
of marks, a lit material.
- shader: pick one of water | pond | lake | ocean | liquid | liquid_metal | heatmap | gem_smoke, give it width
  and height, and set behind:true to place it UNDER the vector art — which is
  what scenery wants, a sea the boats float ON rather than a sheen over them.
- field: xExpr/yExpr/count draw many marks from one expression, re-evaluated
  every frame against t. rExpr varies the size of each mark.
Both draw fully in a cloud render; on a local canvas they stand in as a flat
plate of their own colour so the layout still reads.

LIFETIMES — bornAt and ttl, on any item:
The only way to build a piece that CUTS between shots. Without them every item
is on screen for the whole render, which is what makes a long piece read as one
crowded frame instead of a sequence.

WORKFLOW TIP:
After creating items, use pinepaper_add_relation to animate them (e.g., orbits, follows, attached_to).
For glossy 3D spheres, use pinepaper_create_glossy_sphere instead. For diagonal stripes, use pinepaper_create_diagonal_stripes.`,
    inputSchema: {
      type: 'object',
      properties: {
        screenSpace: { type: 'boolean', description: 'HUD: true keeps the item fixed in the FRAME under camera moves; its x/y, keyframes and relations are then frame coordinates. Exports (mp4, webm, gif, png, pdf) honour it; the live preview still tilts it; SVG and Lottie ignore it (agent_export warns). A studio without it refuses.' },
        counter: { description: "TEXT only: a number that counts on the scene clock, exact on every exported frame. {from, to, start? (s), duration? (s, 1), easing? (engine name or [x1,y1,x2,y2]), decimals?, prefix?, suffix?, locale?, grouping?, padStart?, steps?, tabular? (true: steady width)}; null removes it. A year counter: {from: -30000, to: 2026, era: true} reads '30,000 BCE' … '2026 CE' (eraNegative / eraPositive relabel; no year 0); a KPI: {from: 1.67, to: 5.58, suffix: '%'}. A studio without counters refuses.", oneOf: [{ type: 'object', additionalProperties: true }, { type: 'null' }] },
        stepTiming: { description: "Animate 'on twos': N or {every: N, baseFps?} (every N frames of a 30 fps base unless baseFps), {fps}, or null to turn off. A stepped group steps its children; follows, spring_follow, auras, rigging and GPU generators are not stepped. A studio without it refuses.", oneOf: [{ type: 'integer', minimum: 1 }, { type: 'object', properties: { every: { type: 'integer', minimum: 1 }, baseFps: { type: 'number' }, fps: { type: 'number' } } }, { type: 'null' }] },
        itemType: {
          type: 'string',
          enum: ['text', 'circle', 'star', 'rectangle', 'triangle', 'polygon', 'ellipse', 'path', 'line', 'arc', 'pentagon', 'hexagon', 'diamond', 'arrow', 'heart', 'disk', 'circle-outline', 'arrow-right', 'speech-bubble', 'speech-bubble-square', 'speech-bubble-pointed', 'thought-bubble', 'double-bubble', 'quote-bubble', 'comment-box', 'callout-box', 'shader', 'field', 'equation'],
          description: "Type of item to create. 'shader' and 'field' are RENDER-TIME SURFACES drawn per pixel, in the studio and in a cloud render. 'equation' creates a native LaTeX math item.",
        },
        position: {
          oneOf: [
            {
              type: 'object',
              properties: {
                x: { type: 'number', description: 'X coordinate (default: the middle of the page)' },
                y: { type: 'number', description: 'Y coordinate (default: the middle of the page)' },
              },
            },
            {
              type: 'array',
              items: { type: 'number' },
              minItems: 2,
              maxItems: 2,
              description: '[x, y] tuple — array shorthand for position',
            },
          ],
          description: 'Position on canvas. Either {x, y} object or [x, y] array.',
        },
        properties: {
          type: 'object',
          description: `Type-specific properties (content, radius, color, fontSize, etc.)

LIFETIME — on ANY item, and the only way to build a piece that CUTS between shots:
- bornAt: seconds. The item does not exist before this instant.
- ttl: seconds it lives for. Omit for "until the end". A numeric lifetime is
  read as ttl, except on an emitter, where lifetime is each particle's life.
Without these every item is on screen for the whole render, which is what makes
a long piece read as one crowded frame instead of a sequence of shots.
They set the item's VISIBILITY for [bornAt, bornAt + ttl) — not its opacity —
so they compose with any keyframes, opacity fades included. Re-timing with
pinepaper_modify_item {bornAt, ttl} replaces the previous lifetime — pass both.
The result's lifetime field says whether it was applied, and persists: true
when it is saved with the scene; without that, re-time a reopened scene.

SHADER (itemType 'shader') — a lit surface, drawn per pixel:
- shader: 'water' (sea/river, painterly or shaderStyle:'pbr') | 'pond' (top-down PBR ripples+caustics) | 'lake' (calm PBR Fresnel reflection) | 'ocean' (choppy PBR swells+foam) | 'liquid' (reflective fluid/mercury) | 'caustics' (transparent optical caustic filament overlay, blendMode:'screen', behind:false) | 'liquid_metal' (chrome) | 'heatmap' (thermal halo) | 'gem_smoke' (smoke) | 'sunbeams' | 'wave_field' | 'light_cone' | 'light_ray' | 'room' (item effects: electric_arc, vortex, rain_veil, ink_bleed use apply_effect)
- width, height: the quad it fills
- shaderIntensity: 0..2, the effect's amplitude (water: chop)
- shaderPalette: 0 day | 1 low sun | 2 night
- behind: true draws it UNDER the vector art, which is what scenery needs —
  a sea the boats float ON rather than a sheen laid over them. Default false.

FIELD (itemType 'field') — one expression, many marks. The generative form:
a whole surface as a function of the sample index and the clock, rather than
thousands of authored items.
- xExpr, yExpr: expressions for each mark's position
- rExpr: optional, the radius of each mark times radius. <= 0 is skipped,
  so subtracting a threshold draws only the crests of a wave.
- fill (or color): the marks' colour. opacity: the strength of all marks
  together, or aExpr for one that changes with t (it is read once a frame,
  not for each mark).
- count: how many marks (up to 200000)
- Variables in scope: i (0..count-1), n (count), t (seconds), u (i/n), pi, e, tau.
  Functions: sin cos tan asin acos atan sinh cosh tanh exp ln log10 log2 sqrt
  cbrt abs floor ceil round sign atan2 min max pow hypot, and % for modulo.
- Example — a rolling swell: xExpr "(i % 120) * 8", yExpr "400 + sin((i % 120) * 0.4 - t * 2) * 12", count 3600`,
          additionalProperties: true,
        },
        anchor: {
          type: 'string',
          enum: ['center', 'top-left', 'top', 'top-right', 'left', 'right', 'bottom-left', 'bottom', 'bottom-right', 'origin'],
          description: "Which point of the item `position` names (default center). Same as properties.anchor — for a pixel-exact slot use 'top-left' with whole numbers. 'origin' (a path from pathData only): the data's own (0,0).",
        },
        data: {
          type: 'object',
          description: 'Item data flags for selection and behavior control',
          properties: {
            selectable: { type: 'boolean', description: 'Whether item can be selected (default: true for text layer items)' },
            isDraggable: { type: 'boolean', description: 'Whether item can be dragged (default: true for text layer items)' },
            isDecorative: { type: 'boolean', description: 'Mark as decorative/non-interactive (skipped by selection)' },
            gradientDither: { anyOf: [{ type: 'boolean' }, { type: 'string', enum: ['bayer', 'blue-noise', 'tpdf'] }, { type: 'object', additionalProperties: false, properties: { mode: { type: 'string', enum: ['bayer', 'blue-noise', 'tpdf'] }, amplitude: { type: 'number', minimum: 0 } } }], description: GRADIENT_DITHER_DOC },
          },
        },
        animationType: {
          type: 'string',
          description: "Animation type to apply on creation (e.g., 'pulse', 'bounce', 'rotate', 'fade', 'slideLeftRight', 'scrollUp', 'typewriter', 'keyframe'). There is no 'slide': with a name pinepaper_animate does not list the item is made and stands still, and the reply says so.",
        },
        animationSpeed: {
          type: 'number',
          description: 'Animation speed multiplier (for simple animations, default: 1.0)',
        },
        animationIntensity: {
          type: 'number',
          description: 'Loop animation amplitude (0.1 = ±10%, default 0.15); drives pulse/wobble/bounce/breathe amplitude and is honored by SVG/SMIL/widget export.',
        },
        animationDelay: {
          type: 'number',
          description: 'Loop animation start delay in seconds.',
        },
        keyframes: {
          type: 'array',
          description: "Keyframe array for inline keyframe animation (requires animationType: 'keyframe')",
          items: {
            type: 'object',
            properties: {
              time: { type: 'number', description: 'Time in seconds' },
              properties: { type: 'object', description: 'Animatable properties (x, y, scale, opacity, rotation, fillColor, etc.)' },
              easing: { type: 'string', description: 'Easing function: linear, easeIn, easeOut, easeInOut, bounce, elastic' },
              leadIn: { type: 'number', description: "Seconds the move into a first key takes, from the item's own look" },
            },
          },
        },
      },
      required: ['itemType'],
    },
  },

  {
    name: 'pinepaper_modify_item',
    annotations: {
      title: 'Modify Item',
      readOnlyHint: false,
      destructiveHint: true,
      idempotentHint: true,
      openWorldHint: false,
    },
    description: `Modify an existing item's properties.

DO NOT USE FOR ANIMATIONS:
- For looping animations → pinepaper_animate
- For keyframe/timed animations → pinepaper_keyframe_animate
- animationType passed here will be IGNORED

USE WHEN:
- Changing color, size, position of an existing item
- Updating text content
- Adjusting styling properties
- Adding/changing gradients, shadows, or blend modes

MODIFIABLE PROPERTIES:
- position: {x, y} or separate x, y
- color/fillColor: Fill color (solid string OR gradient object); null, 'transparent' or 'none' removes the fill
- fillOpacity (0..1): the solid fill's own alpha, apart from opacity; on the current studio it is kept when a later fillColor changes the fill. The result's fillOpacity says whether the studio applied it.
- strokeColor: Outline color (solid string OR gradient object)
- strokeWidth: Outline thickness; dashArray, dashOffset, strokeCap, strokeJoin
- radius (circle, polygon, star), points / radius1 / radius2 (star), sides (polygon), cornerRadius (rectangle; 0 squares it)
- fontSize: Text size
- content: Text content
- opacity: Transparency (0-1)
- rotation: Rotation in degrees
- width, height: a photo given one of them keeps its proportions; both together stretch it. A shape with a label keeps its letters and round corners in form
- skewX / skewY: shear in degrees about the item's centre; matrix: [a, b, c, d, tx, ty] affine. For mockups (a box face, a screen at an angle). APPLIED to the current shape, so calling again compounds — the result's affine says so.
- scale / scaleX / scaleY: an ABSOLUTE scale factor (1 = the item unscaled). It replaces any earlier scale, including the fit an imported image was given by maxWidth / maxHeight; a keyframed scale is different, it multiplies the scale the item already has
- shadowColor: Shadow color
- shadowBlur: Shadow blur radius
- shadowOffset: Shadow offset [x, y]
- blendMode: Blend mode (normal, multiply, screen, overlay, etc.)
- pathData: SVG path data — RESHAPE the geometry itself, not just its styling. Written around 0 0 (from its corner, about its middle, or as an icon in its box) the item keeps its place; written anywhere else it is in PAGE coordinates and is drawn there. The item's own turn and scale stay on it. The result's position says where its middle is. This is how you straighten a hand-drawn box or correct a traced outline without deleting and recreating the item, which would lose its id and every relation and keyframe pointing at it. Requires a studio from 2026-08 or later: before that the property was silently dropped while the same call applied the fill and stroke and reported success.

GRADIENT OBJECT FORMAT:
{type: "linear"|"radial", stops: [{color: "#fff", offset: 0}, {color: "#000", offset: 1}], origin: [x,y], destination: [x,y]}

LETTER-COLLAGE PROPS (non-destructive — registry ids, animations, relations, effects, deformations all preserved):
- palette (collage group): Swap palette name in-place. e.g. "wordle", "spring", "sunset", "magazine". Walks existing letters, rewrites tile + text fills. No geometry change.
- collageStyle (collage group): Swap visual style — "tile" | "magazine" | "paperCut" | "fold" | "gradient" | "image" | "particle". Geometry rebuilds; every registryId is preserved via graft.
- palette + collageStyle (collage group): Combine in one call to apply both atomically.
- bgColor (single letter group, child of a collage): Tile/background fill for that one letter.
- textColor (single letter group): PointText fill for that one letter.
Use the collage group's id for palette/collageStyle; use a child letter's id for bgColor/textColor. Prefer this over destructive recreation.`,
    inputSchema: {
      type: 'object',
      properties: {
        screenSpace: { type: 'boolean', description: 'HUD: true keeps the item fixed in the FRAME under camera moves; its x/y, keyframes and relations are then frame coordinates. Exports (mp4, webm, gif, png, pdf) honour it; the live preview still tilts it; SVG and Lottie ignore it (agent_export warns). A studio without it refuses.' },
        counter: { description: "TEXT only: a number that counts on the scene clock, exact on every exported frame. {from, to, start? (s), duration? (s, 1), easing? (engine name or [x1,y1,x2,y2]), decimals?, prefix?, suffix?, locale?, grouping?, padStart?, steps?, tabular? (true: steady width)}; null removes it. A year counter: {from: -30000, to: 2026, era: true} reads '30,000 BCE' … '2026 CE' (eraNegative / eraPositive relabel; no year 0); a KPI: {from: 1.67, to: 5.58, suffix: '%'}. A studio without counters refuses.", oneOf: [{ type: 'object', additionalProperties: true }, { type: 'null' }] },
        stepTiming: { description: "Animate 'on twos': N or {every: N, baseFps?} (every N frames of a 30 fps base unless baseFps), {fps}, or null to turn off. A stepped group steps its children; follows, spring_follow, auras, rigging and GPU generators are not stepped. A studio without it refuses.", oneOf: [{ type: 'integer', minimum: 1 }, { type: 'object', properties: { every: { type: 'integer', minimum: 1 }, baseFps: { type: 'number' }, fps: { type: 'number' } } }, { type: 'null' }] },
        itemId: {
          type: 'string',
          description: 'Registry ID of the item (e.g., "item_1")',
        },
        properties: {
          type: 'object',
          description: 'Properties to update: x, y, width, height, scale, scaleX, scaleY, rotation, opacity, color, strokeColor, strokeWidth, fontSize, content. Letter-collage non-destructive props (preserve ids/animations/relations): palette, collageStyle (collage group); bgColor, textColor (single letter). DO NOT pass animationType here — use pinepaper_animate or pinepaper_keyframe_animate instead.',
          additionalProperties: true,
        },
        data: {
          type: 'object',
          description: 'Update item data flags',
          properties: {
            selectable: { type: 'boolean', description: 'Whether item can be selected' },
            isDraggable: { type: 'boolean', description: 'Whether item can be dragged' },
            isDecorative: { type: 'boolean', description: 'Mark as decorative/non-interactive' },
            gradientDither: { anyOf: [{ type: 'boolean' }, { type: 'string', enum: ['bayer', 'blue-noise', 'tpdf'] }, { type: 'object', additionalProperties: false, properties: { mode: { type: 'string', enum: ['bayer', 'blue-noise', 'tpdf'] }, amplitude: { type: 'number', minimum: 0 } } }], description: GRADIENT_DITHER_DOC },
          },
        },
        atTime: { type: 'number', minimum: 0, description: 'AUTO-KEY: instead of a static edit, write these properties as keyframes at this time (seconds) — the same as a user dragging with auto-key on. Eased from the previous value; other keys and other properties\' curves are kept. "At 4 s make it orange" is { properties: { fillColor: "orange" }, atTime: 4 }.' },
        easing: { type: 'string', description: 'atTime: easing of the segment arriving at the new key (default linear).' },
      },
      required: ['itemId', 'properties'],
    },
  },

  {
    name: 'pinepaper_delete_item',
    annotations: {
      title: 'Delete Item',
      readOnlyHint: false,
      destructiveHint: true,
      idempotentHint: true,
      openWorldHint: false,
    },
    description: `Delete a single item from the canvas by its registry ID.

USE WHEN:
- Removing a specific unwanted item
- Cleaning up individual elements
- Undoing a creation mistake

HOW TO FIND ITEM IDs:
1. The itemId is returned when you create an item (e.g., "item_1", "item_2")
2. Use pinepaper_get_items to list all items and their IDs
3. Items are typically named sequentially: item_1, item_2, item_3, etc.

IF DELETION FAILS:
- Verify the itemId exists with pinepaper_get_items first
- If the item is part of the welcome template, use pinepaper_clear_canvas instead
- For stubborn items, try pinepaper_refresh_page to reset the entire canvas

TO DELETE ALL ITEMS:
Use pinepaper_clear_canvas instead of deleting items one by one.`,
    inputSchema: {
      type: 'object',
      properties: {
        itemId: {
          type: 'string',
          description: 'Registry ID of the item to delete (e.g., "item_1")',
        },
      },
      required: ['itemId'],
    },
  },

  // ---------------------------------------------------------------------------
  // LAYER 1 — ATOMS: HIGH-LEVEL DESIGN TOOLS
  // ---------------------------------------------------------------------------
  {
    name: 'pinepaper_create_glossy_sphere',
    annotations: {
      title: 'Create Glossy Sphere',
      readOnlyHint: false,
      destructiveHint: false,
      idempotentHint: false,
      openWorldHint: false,
    },
    description: `Create a 3D-looking glossy sphere with realistic lighting effects. This is a HIGH-LEVEL tool that creates a complete glossy sphere with radial gradient, specular highlights, and optional shadow - all in one operation.

USE WHEN:
- User wants a "3D sphere", "glossy ball", "shiny orb"
- Creating realistic looking spheres/balls
- Need a sphere with lighting effects
- Making glass-like or metallic spheres

DO NOT USE for flat circles - use pinepaper_create_item with itemType: "circle" instead.

PARAMETERS:
- position: Center point of the sphere {x, y}
- radius: Sphere radius in pixels
- baseColor: Main color of the sphere (e.g., "#F97316" for orange)
- lightDirection: Where the light comes from (top-left, top-right, top, left, right, bottom-left, bottom-right, bottom)
- glossiness: Shininess level 0-1 (default 0.7)
- castShadow: Whether to show shadow underneath (default true)
- shadowIntensity: Shadow darkness 0-1 (default 0.3)

EXAMPLES:
- "Orange glossy sphere" → baseColor: "#F97316", radius: 60
- "Purple shiny ball with strong highlight" → baseColor: "#7C3AED", glossiness: 0.9
- "Matte red sphere" → baseColor: "#DC2626", glossiness: 0.3
- "Glass-like sphere" → baseColor: "#60A5FA", glossiness: 1.0, opacity via modify later`,
    inputSchema: {
      type: 'object',
      properties: {
        position: {
          type: 'object',
          properties: {
            x: { type: 'number', description: 'X coordinate (default: the middle of the page)' },
            y: { type: 'number', description: 'Y coordinate (default: the middle of the page)' },
          },
          description: 'Center position of the sphere',
        },
        radius: {
          type: 'number',
          description: 'Sphere radius in pixels',
        },
        baseColor: {
          type: 'string',
          description: 'Main sphere color (hex, rgb, or named color)',
        },
        lightDirection: {
          type: 'string',
          enum: ['top-left', 'top-right', 'top', 'left', 'right', 'bottom-left', 'bottom-right', 'bottom'],
          description: 'Direction of light source (default: top-left)',
        },
        glossiness: {
          type: 'number',
          description: 'Shininess level 0-1 (default: 0.7)',
        },
        castShadow: {
          type: 'boolean',
          description: 'Show shadow underneath (default: true)',
        },
        shadowIntensity: {
          type: 'number',
          description: 'Shadow darkness 0-1 (default: 0.3)',
        },
      },
      required: ['radius', 'baseColor'],
    },
  },

  {
    name: 'pinepaper_create_diagonal_stripes',
    annotations: {
      title: 'Create Diagonal Stripes',
      readOnlyHint: false,
      destructiveHint: false,
      idempotentHint: false,
      openWorldHint: false,
    },
    description: `Create a diagonal stripe pattern. This is a HIGH-LEVEL tool that creates multiple stripes at an angle with automatic clipping to a rectangular area.

USE WHEN:
- User wants "diagonal stripes", "angled lines", "striped background"
- Creating candy-cane or barber-pole style patterns
- Making geometric stripe designs
- Need alternating color bands at an angle

PARAMETERS:
- position: Center point of the stripe area {x, y}
- width: Total width of the stripe area
- height: Total height of the stripe area
- stripeWidth: Width of each stripe (default: 50)
- colors: Array of colors to alternate (minimum 2), e.g., ["#F97316", "#7C3AED"]
- angle: degrees: 0 = upright stripes, 90 = level ones, -45 (default) = from top left to bottom right, 45 = from top right to bottom left
- gap: Space between stripes (default: 0)

EXAMPLES:
- "Orange and purple diagonal stripes" → colors: ["#F97316", "#7C3AED"], angle: -45
- "Candy cane stripes" → colors: ["#DC2626", "#FFFFFF"], stripeWidth: 30, angle: -45
- "Three-color stripes" → colors: ["#3B82F6", "#10B981", "#F59E0B"], stripeWidth: 40
- "Wide horizontal stripes" → colors: ["#000000", "#FFFFFF"], angle: 90, stripeWidth: 80`,
    inputSchema: {
      type: 'object',
      properties: {
        position: {
          type: 'object',
          properties: {
            x: { type: 'number', description: 'X coordinate (default: the middle of the page)' },
            y: { type: 'number', description: 'Y coordinate (default: the middle of the page)' },
          },
          description: 'Center position of the stripe area',
        },
        width: {
          type: 'number',
          description: 'Total width of the stripe area',
        },
        height: {
          type: 'number',
          description: 'Total height of the stripe area',
        },
        stripeWidth: {
          type: 'number',
          description: 'Width of each stripe (default: 50)',
        },
        colors: {
          type: 'array',
          items: { type: 'string' },
          description: 'Array of colors to alternate between (minimum 2)',
        },
        angle: {
          type: 'number',
          description: 'Degrees: 0 upright, 90 level, -45 (default) top left to bottom right, 45 top right to bottom left',
        },
        gap: {
          type: 'number',
          description: 'Gap between stripes in pixels (default: 0)',
        },
      },
      required: ['width', 'height', 'colors'],
    },
  },

  // ---------------------------------------------------------------------------
  // LAYER 1 — ATOMS: IMPORT TOOLS
  // ---------------------------------------------------------------------------
  {
    name: 'pinepaper_import_motion_capture',
    annotations: {
      title: 'Import Motion Capture (BVH)',
      readOnlyHint: false,
      destructiveHint: false,
      idempotentHint: false,
      openWorldHint: true,
    },
    description: `Import a BVH motion-capture clip (CMU, Mixamo) as an animated skeleton, or retarget one onto a rig that already exists.

TWO MODES, and picking the right one is the whole decision:
- mode:'import'   → builds a NEW skeleton shaped like the capture file. Use when there is no character yet.
- mode:'retarget' → drives an EXISTING rig named by skeletonId. Proportions stay the character's; only the MOTION comes from the clip. Use whenever the character already exists.

USE WHEN:
- The user supplies a .bvh clip, or asks for real captured motion rather than a simple animationType
- A rigged character should perform a walk / run / gesture
- Simple animation (pulse, bounce, rotate) is too coarse for the request

DO NOT USE FOR:
- Simple property animation → pinepaper_animate
- Timed keyframe tracks you author yourself → pinepaper_keyframe_animate

RESULT: the clip plays from 0 s, once, and carries the figure over the page the way the person went; then the last pose is held.
- import   → { skeletonId, bones, poses, duration, plays, travels }
- retarget → { skeletonId, matched, unmatchedSource, unmatchedTarget, plays, travels }
To walk on the spot: pinepaper_rigging stop_root_track.

BONE MATCHING: a BVH edge is named for the joint it ENDS at, so "LeftLeg" is the thigh and "LeftFoot" the shin — the alias table accounts for this. Anything it cannot place is reported in unmatchedSource/unmatchedTarget rather than silently driving half the rig; pass boneMap to resolve those explicitly.

SAMPLING: CMU records at 120fps. fps defaults to 15 because 120 poses per second is unusable on a canvas timeline; fps:0 keeps every frame.`,
    inputSchema: {
      type: 'object',
      properties: {
        bvh: { type: 'string', description: 'BVH clip text.' },
        mode: { type: 'string', enum: ['import', 'retarget'], description: "'import' = new skeleton from the file; 'retarget' = drive the existing rig in skeletonId, keeping its proportions. Default 'import'." },
        skeletonId: { type: 'string', description: "Rig to drive. REQUIRED when mode='retarget'." },
        fps: { type: 'number', description: 'Pose sampling rate; 0 keeps every frame. Default 15.' },
        height: { type: 'number', description: 'Skeleton height on canvas in px (import mode). Default 320.' },
        position: {
          type: 'object',
          description: 'Where the ROOT joint stands (import mode).',
          properties: { x: { type: 'number' }, y: { type: 'number' } },
        },
        name: { type: 'string', description: 'Name for the created skeleton (import mode).' },
        boneMap: { type: 'object', description: "BVH edge name → this rig's bone name; overrides the alias table.", additionalProperties: { type: 'string' } },
      },
      required: ['bvh'],
    },
  },
  {
    name: 'pinepaper_video_to_animation',
    annotations: {
      title: 'Video to Animation (copy a performance onto a rig)',
      readOnlyHint: false,
      destructiveHint: false,
      idempotentHint: false,
      openWorldHint: false,
    },
    description: VIDEO_TO_ANIMATION_DESCRIPTION,
    inputSchema: VIDEO_TO_ANIMATION_JSON_SCHEMA as unknown as Tool['inputSchema'],
  },
  {
    name: 'pinepaper_import_svg',
    annotations: {
      title: 'Import SVG',
      readOnlyHint: false,
      destructiveHint: false,
      idempotentHint: false,
      openWorldHint: true,
    },
    description: `Import an SVG string or SVG from URL onto the canvas. Returns an itemId for the imported graphic.

USE WHEN:
- The person gives you an SVG, or a link to one: their logo, an icon, a drawing
- An SVG file has to become part of the scene

NOT FOR a character, an animal or an object you were asked to draw: draw it as named path items (pinepaper_agent_batch_execute), so every part stays editable.

EXAMPLES:
- Import a simple star SVG: svgString: '<svg viewBox="0 0 100 100"><polygon points="50,5 61,40 98,40 68,62 79,96 50,75 21,96 32,62 2,40 39,40" fill="#fbbf24"/></svg>'
- Import from URL: url: "https://example.com/icon.svg"

POSITIONING:
- Use position to place the imported SVG at specific coordinates
- Use scale to resize (1.0 = original size)

Returns the itemId of the imported SVG group, which can be used with pinepaper_add_relation for animation.`,
    inputSchema: {
      type: 'object',
      properties: {
        svgString: {
          type: 'string',
          description: 'SVG markup string to import',
        },
        url: {
          type: 'string',
          description: 'URL to fetch SVG from (alternative to svgString)',
        },
        position: {
          type: 'object',
          properties: {
            x: { type: 'number', description: 'X coordinate' },
            y: { type: 'number', description: 'Y coordinate' },
          },
          description: 'Position to place the imported SVG',
        },
        scale: {
          type: 'number',
          description: 'Scale factor (1.0 = original size)',
        },
      },
    },
  },

  {
    name: 'pinepaper_import_mermaid',
    annotations: {
      title: 'Import Mermaid Diagram',
      readOnlyHint: false,
      destructiveHint: true,
      idempotentHint: false,
      openWorldHint: false,
    },
    description: `Import a Mermaid diagram source string and render it onto the canvas as native diagram shapes + connectors. Faster than building a flowchart shape-by-shape with pinepaper_create_diagram_shape + pinepaper_connect.

USE WHEN:
- User asks for a flowchart, sequence diagram, ER diagram, class diagram, or state machine
- You have Mermaid source from another tool / docs / the user's clipboard
- You want to author multi-node diagrams in one call instead of N create+connect operations

SUPPORTED DIAGRAM TYPES (auto-detected from the first non-blank line):
- flowchart / graph: shapes + edges + subgraphs + chained edges (TD, LR, RL, BT directions)
- stateDiagram(-v2): states, transitions, [*] start/end, stereotypes, nested states
- sequenceDiagram: participants, messages, activations / lifelines
- erDiagram: entities + relationships + attributes
- classDiagram: classes, fields, methods, visibility, inheritance / association

OPTIONS:
- autoLayout (default true): run hierarchical/force layout after import. Set false to keep coordinates exactly as parsed.
- clearExisting (default false): empty the page first (its colour stays). Default is additive — diagram is appended.

EXAMPLE (flowchart):
{
  "mermaidText": "flowchart TD\\n  A[Start] --> B{Decision}\\n  B -->|Yes| C[Action]\\n  B -->|No| D[End]"
}

EXAMPLE (sequenceDiagram):
{
  "mermaidText": "sequenceDiagram\\n  Alice->>Bob: Hello\\n  Bob-->>Alice: Hi back\\n  Note right of Bob: Thinking..."
}

Returns { success, nodeCount, edgeCount, nodeItemIds, nodeIdMap?, edgeIds?, nodes, edges, errors }. nodeItemIds are the CANVAS ids of the shapes (item_N): pass THOSE to pinepaper_auto_layout, pinepaper_animate, pinepaper_add_relation. The mermaid ids (A, B…) in edges[].from/to name nodes in the source text and resolve to nothing on the canvas; nodeIdMap (where the studio returns it) maps one to the other, and edgeIds are the connectors' canvas ids.

NOTE: Import-only — there is no MCP equivalent of the studio's exportMermaid. Mermaid lacks animation primitives, so a round-trip would silently drop animations.`,
    inputSchema: {
      type: 'object',
      properties: {
        mermaidText: {
          type: 'string',
          description: 'Mermaid diagram source. First line picks the type (flowchart, stateDiagram, sequenceDiagram, erDiagram, classDiagram).',
        },
        autoLayout: {
          type: 'boolean',
          description: 'Run auto-layout after import (default: true).',
        },
        clearExisting: {
          type: 'boolean',
          description: 'Clear existing canvas items first (default: false).',
        },
      },
      required: ['mermaidText'],
    },
  },

  {
    name: 'pinepaper_import_image',
    annotations: {
      title: 'Import Image',
      readOnlyHint: false,
      destructiveHint: false,
      idempotentHint: false,
      openWorldHint: true,
    },
    description: `Import a raster image onto the canvas from an http(s) URL, a data: URL, or a LOCAL FILE PATH (the server reads the file). Returns an itemId for the imported image.

USE WHEN:
- User wants to add a photo, PNG, JPG, or other raster image
- Importing images from URLs
- Adding backgrounds or reference images
- User provides an image URL

IMPORTANT - IMPORTED IMAGES ARE FULL ITEMS:
The imported image becomes a first-class item in PinePaper's registry. It gets an itemId and
can participate in the full relation and animation system — you can orbit it, attach things to it,
apply masks, animate it with keyframes, etc., just like any natively created shape.

OPTIONAL MASK:
Apply a mask shape during import to clip the image:
- circle: Circular crop
- rounded: Rounded rectangle crop
- hexagon: Hexagonal crop
- star: Star-shaped crop

SIZE CONSTRAINTS:
Use maxWidth/maxHeight to constrain the image dimensions while preserving aspect ratio.
- maxEdge: the longest edge the studio STORES the image at (px), or 'native' to keep its full size. The result says when it was stored smaller, and when a large image with no transparency was stored as JPEG.
- An image larger than the page is made smaller to fit it, unless maxWidth, maxHeight, scale or nativeSize says otherwise.
- nativeSize: true places the image at its source footprint even if it was stored smaller.
- smoothing: 'off' (nearest-neighbour, for pixel art) | 'low' (default) | 'medium' | 'high'. Chromium draws 'low', 'medium' and 'high' the same; the visible choice is 'off' or not. Asking for 'medium' or 'high' is applied, and the reply says so in smoothingNote.
- shadowColor / shadowBlur / shadowOffset: a drop shadow on the placed image, the same keys pinepaper_modify_item takes.
- name: a name for the image, so a batch patch or any tool that takes an item can address it by name instead of its id.

EXAMPLES:
- Import photo: url: "https://example.com/photo.jpg"
- Import with mask: url: "https://example.com/avatar.png", mask: "circle"
- Import at position: url: "https://example.com/bg.jpg", position: {x: 400, y: 300}, maxWidth: 800`,
    inputSchema: {
      type: 'object',
      properties: {
        opacity: { type: 'number', minimum: 0, maximum: 1, description: 'Opacity, 0 to 1. The same as pinepaper_modify_item after the import.' },
        blendMode: { type: 'string', description: "How it composites over what is below: 'multiply', 'screen' and the other pinepaper_modify_item blend modes." },
        scale: { type: 'number', exclusiveMinimum: 0, description: 'Multiplies the size the image was placed at: scale 2 beside maxWidth 200 draws 400 wide.' },
        rotation: { type: 'number', description: 'Degrees, clockwise, about the image centre: the image is placed already turned. The same as pinepaper_modify_item after the import.' },
        loop: { anyOf: [{ type: 'boolean' }, { type: 'integer', minimum: 1 }, { type: 'string', enum: ['forever'] }], description: "An animated GIF, WebP or APNG: true or 'forever' loops, false plays once and holds, n plays n times. Left out, the file's own loop count. Change it later with pinepaper_modify_item's loop, and its start time with imageStart. An APNG plays too, except a remote file named .png, which stays a still." },
        imageStart: { type: 'number', minimum: 0, description: "An animated GIF, WebP or APNG: the scene time, in seconds, at which its first frame shows: a delay before it starts playing, not a seek into the file. Left out, 0. Change it later with pinepaper_modify_item's imageStart. The reply's playback says what the studio stored." },
        url: {
          type: 'string',
          description: 'URL of the image to import',
        },
        position: {
          type: 'object',
          properties: {
            x: { type: 'number', description: 'X coordinate' },
            y: { type: 'number', description: 'Y coordinate' },
          },
          description: 'Position to place the imported image (defaults to center)',
        },
        maxWidth: {
          type: 'number',
          description: 'Maximum width constraint in pixels',
        },
        maxHeight: {
          type: 'number',
          description: 'Maximum height constraint in pixels',
        },
        maxEdge: { anyOf: [{ type: 'integer', minimum: 1 }, { type: 'string', enum: ['native'] }], description: "The longest edge the studio STORES the image at (px); 'native' keeps the source's full size and every pixel, as PNG (an older studio may still store a large image with no transparency as JPEG; the result says so). Default: the studio's cap: the canvas's long edge on desktop, and never below a floor of 2560 px, so a small canvas does not lower it. The result says when the image was stored smaller than its source." },
        nativeSize: { type: 'boolean', description: 'Place the image at its source footprint even if it was stored smaller.' },
        name: { type: 'string', description: 'A name for the image, so a batch patch (or any tool that takes an item) can address it by name instead of its id.' },
        mask: {
          type: 'string',
          enum: ['circle', 'rounded', 'hexagon', 'star'],
          description: 'Optional mask shape to apply to the image',
        },
        smoothing: {
          type: 'string',
          enum: ['off', 'low', 'medium', 'high'],
          description: "Resampling when the image is scaled. 'off' = nearest-neighbour, hard pixel edges — use it for pixel art. Default 'low'. In Chromium 'low', 'medium' and 'high' draw the same (its filter is already near the exact average, measured within 0.6 RMSE of each other), so the visible choice is 'off' or not. Change it later with pinepaper_modify_item {smoothing}.",
        },
        shadowColor: { type: 'string', description: 'Drop shadow colour (hex, rgb(a) or a name), applied to the placed image — the mask group when masked. result.shadow says whether it applied.' },
        shadowBlur: { type: 'number', description: 'Drop shadow blur radius in px.' },
        shadowOffset: { type: 'array', items: { type: 'number' }, minItems: 2, maxItems: 2, description: 'Drop shadow offset [x, y] in px.' },
      },
      required: ['url'],
    },
  },

  // ---------------------------------------------------------------------------
  // LAYER 1 — ATOMS: ASSET TOOLS
  // ---------------------------------------------------------------------------
  {
    name: 'pinepaper_search_assets',
    annotations: {
      title: 'Search Assets',
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: true,
    },
    description: `Search for free SVG assets from open repositories (Iconify, Font Awesome). The result's sources says how each repository answered (ok | timeout | error); one that is down does not hold up the others, and a search that names one repository fails if it is down.

USE WHEN:
- The person asks for a stock icon or clip art
- A screen or a diagram needs standard icons (search, cart, settings), or a brand's own mark

NOT FOR a character, an animal or a scene you were asked to draw: draw it, as named path items (pinepaper_agent_batch_execute) or with pinepaper_draw.

REPOSITORIES:
- Iconify: 200,000+ icon sets (various licenses)
- Font Awesome: 2,000+ free icons (CC BY 4.0)

WORKFLOW:
1. Search for assets: pinepaper_search_assets(query: "rocket")
2. Review results (you'll see assetIds, previews, licenses)
3. Import chosen asset: pinepaper_import_asset(assetId: "iconify_mdi_rocket")

IMPORTANT NOTES:
- Always respect license terms (check license field in results)
- CC-BY licenses require attribution (metadata is tracked automatically)
- CC0 (Public Domain) assets have no restrictions
- Search queries work best with simple, specific terms
- Results include preview URLs (for user reference) and download URLs

EXAMPLES:
- "rocket icon" → Returns various rocket SVGs
- "user avatar" → Returns user/profile icons
- "arrow" → Returns arrow symbols in various styles
- "heart" → Returns heart shapes and icons

PERFORMANCE:
- Search is asynchronous and may take 1-2 seconds
- Results are not cached (fresh search each time)
- Import caches downloaded SVGs for reuse
- When includeSvgContent is true, search takes longer as each SVG must be fetched

SVG CONTENT RETRIEVAL:
- Set includeSvgContent: true to fetch and include actual SVG strings
- Each result will include an 'svgContent' field with the SVG markup
- Useful for AI to display, describe, or analyze the icons before importing
- Increases response time proportionally to the number of results
- Consider using a lower limit when includeSvgContent is true`,
    inputSchema: {
      type: 'object',
      properties: {
        query: {
          type: 'string',
          description: 'Search term (e.g., "rocket", "heart", "user icon")',
        },
        repository: {
          type: 'string',
          enum: ['all', 'iconify', 'fontawesome'],
          description: 'Which repository to search (default: all)',
        },
        limit: {
          type: 'number',
          description: 'Max results to return (default: 10, max: 50)',
        },
        includeSvgContent: {
          type: 'boolean',
          description: 'Include actual SVG content for each result (default: false). When true, fetches and returns the SVG string for each asset.',
        },
      },
      required: ['query'],
    },
  },

  {
    name: 'pinepaper_import_asset',
    annotations: {
      title: 'Import Asset',
      readOnlyHint: false,
      destructiveHint: false,
      idempotentHint: false,
      openWorldHint: true,
    },
    description: `Import an SVG asset from search results or direct URL onto the canvas.

USE WHEN:
- After searching with pinepaper_search_assets, import the chosen asset
- User provides a direct URL to an SVG file
- Need to add pre-made graphics to the scene

WORKFLOW:
1. Search: pinepaper_search_assets(query: "rocket")
2. Choose: Review results, pick one with desired license
3. Import: pinepaper_import_asset(assetId: "iconify_mdi_rocket", position: {x: 400, y: 300})
4. Modify: Use pinepaper_modify_item to adjust size, color, etc.
5. Animate: Use pinepaper_animate or pinepaper_add_relation for motion

PARAMETERS:
- assetId: From search results (e.g., "iconify_mdi_rocket")
- url: Alternative to assetId - direct URL to SVG
- position: Where to place on canvas (default: center)
- scale: Size multiplier (default: 1.0)
- color: Override color for monochrome icons (optional)

LICENSE TRACKING:
- Asset metadata (including license) is automatically tracked
- CC-BY licenses will have attribution added to canvas metadata
- Public domain (CC0) assets have no attribution requirement
- Check license in search results before importing

CACHING:
- Downloaded SVGs are cached in memory
- Re-importing same asset is instant (uses cache)
- Cache persists for session duration
- No disk storage (memory only)

EXAMPLES:
- Import from search: {assetId: "iconify_mdi_rocket", position: {x: 400, y: 300}, scale: 2.0}
- Import from URL: {url: "https://example.com/icon.svg", position: {x: 500, y: 400}}
- Import with color override: {assetId: "iconify_mdi_heart", position: {x: 400, y: 300}, color: "#ef4444"}

RETURNS:
- itemId: ID of the imported SVG group (use for further modifications)
- metadata: Asset information including license`,
    inputSchema: {
      type: 'object',
      properties: {
        assetId: {
          type: 'string',
          description: 'Asset ID from search results (e.g., "iconify_mdi_rocket")',
        },
        url: {
          type: 'string',
          description: 'Direct URL to SVG (alternative to assetId)',
        },
        position: {
          type: 'object',
          properties: {
            x: { type: 'number' },
            y: { type: 'number' },
          },
          description: 'Position on canvas',
        },
        scale: {
          type: 'number',
          description: 'Scale factor (default: 1.0)',
        },
        color: {
          type: 'string',
          description: 'Override color for monochrome icons',
        },
      },
    },
  },

  // ---------------------------------------------------------------------------
  // LAYER 1 — ATOMS: BATCH OPERATION TOOLS
  // ---------------------------------------------------------------------------
  {
    name: 'pinepaper_batch_create',
    annotations: {
      title: 'Batch Create Items',
      readOnlyHint: false,
      destructiveHint: false,
      idempotentHint: false,
      openWorldHint: false,
    },
    description: `Create multiple items at once with a single history save. This is more efficient than creating items one by one.

USE WHEN:
- Creating many items at once (stars, circles, grid elements, etc.)
- Setting up a scene with multiple shapes
- Performance-critical batch creation

ADVANTAGES:
- Single undo step for all items
- Better performance (one history save)
- Cleaner code for related items

EXAMPLE:
items: [
  { type: "circle", params: { x: 100, y: 100, radius: 30, color: "#ef4444" } },
  { type: "circle", params: { x: 200, y: 100, radius: 30, color: "#3b82f6" } },
  { type: "text", params: { content: "Hello", x: 150, y: 200, fontSize: 24 } }
]`,
    inputSchema: {
      type: 'object',
      properties: {
        items: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              type: {
                type: 'string',
                enum: ['text', 'circle', 'star', 'rectangle', 'triangle', 'polygon', 'ellipse', 'path', 'line', 'arc'],
                description: 'Type of item to create',
              },
              params: {
                type: 'object',
                description: 'Item parameters including position (x, y) and properties',
                additionalProperties: true,
              },
            },
            required: ['type', 'params'],
          },
          description: 'Array of items to create',
        },
      },
      required: ['items'],
    },
  },

  {
    name: 'pinepaper_batch_modify',
    annotations: {
      title: 'Batch Modify Items',
      readOnlyHint: false,
      destructiveHint: true,
      idempotentHint: true,
      openWorldHint: false,
    },
    description: `Modify multiple items at once with a single history save. This is more efficient than modifying items one by one.

USE WHEN:
- Changing properties of many items (e.g., changing all colors, resizing multiple items)
- Applying the same or different changes to multiple items
- Performance-critical batch updates

ADVANTAGES:
- Single undo step for all modifications
- Better performance (one history save)
- An item that is not found is named in the reply; the others are changed all the same

EXAMPLE:
modifications: [
  { itemId: "item_1", params: { color: "#ef4444", scale: 1.5 } },
  { itemId: "item_2", params: { x: 200, y: 300 } },
  { itemId: "item_3", params: { rotation: 45, opacity: 0.8 } }
]`,
    inputSchema: {
      type: 'object',
      properties: {
        modifications: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              itemId: {
                type: 'string',
                description: 'Registry ID of the item to modify',
              },
              params: {
                type: 'object',
                description: 'Properties to update on this item',
                additionalProperties: true,
              },
            },
            required: ['itemId', 'params'],
          },
          description: 'Array of modifications to apply',
        },
      },
      required: ['modifications'],
    },
  },

  {
    name: 'pinepaper_create_grid',
    annotations: {
      title: 'Create Grid',
      readOnlyHint: false,
      destructiveHint: false,
      idempotentHint: false,
      openWorldHint: false,
    },
    description: `Create a grid of lines on the canvas. This is a convenience method that handles all coordinate calculations automatically.

USE WHEN:
- User wants a grid background
- Creating graph paper style layouts
- Need evenly spaced lines across canvas

PARAMETERS:
- cols: Number of columns (default: 10)
- rows: Number of rows (default: 10)
- strokeColor: Line color (default: '#888888')
- strokeWidth: Line thickness (default: 1)
- animated: Enable wave animation (default: false)
- waveSpeed: Animation speed if animated (default: 2)
- waveAmplitude: Wave intensity in pixels (default: 2)

EXAMPLE:
{ cols: 30, rows: 30, strokeColor: "#444444", strokeWidth: 1, animated: true }`,
    inputSchema: {
      type: 'object',
      properties: {
        cols: {
          type: 'number',
          description: 'Number of columns (default: 10)',
        },
        rows: {
          type: 'number',
          description: 'Number of rows (default: 10)',
        },
        strokeColor: {
          type: 'string',
          description: 'Line color (default: #888888)',
        },
        strokeWidth: {
          type: 'number',
          description: 'Line thickness (default: 1)',
        },
        animated: {
          type: 'boolean',
          description: 'Enable wave animation (default: false)',
        },
        waveSpeed: {
          type: 'number',
          description: 'Animation speed (default: 2)',
        },
        waveAmplitude: {
          type: 'number',
          description: 'Wave intensity in pixels (default: 2)',
        },
      },
    },
  },

  {
    name: 'pinepaper_geometry',
    annotations: {
      title: 'Geometry Construction',
      readOnlyHint: false,
      destructiveHint: false,
      idempotentHint: false,
      openWorldHint: false,
    },
    description: `Run an exact geometric construction (the studio's app.geometry library) and optionally create a canvas item from the result. Use this instead of hand-computing vertices, intersections, or centers — it returns precise coordinates and never NaN (degenerate inputs return null with an explanatory error).

Compose it with the create tools, e.g. compute a pentagon's vertices then drop them straight into a polygon. With createAs it does both in one call.

OPERATIONS (args are positional; points are {x,y}, lines are {p1,p2}, circles are {center,radius}, angles in radians):
- Points: point(x,y) · distance(a,b) · midpoint(a,b) · lerpPoint(a,b,t) · centroid([pts]) · translatePoint(p,dx,dy) · rotatePoint(p,center,angleRad) · scalePoint(p,center,factor)
- Polygons (→ vertex list): regularPolygon(cx,cy,radius,sides,rotation?) · star(cx,cy,outerR,innerR,points,rotation?) · polygonFromVertices([pts])
- Lines (→ {p1,p2}): lineThrough(a,b) · lineDirection(line) · lineIntersection(l1,l2) · projectPointToLine(p,line) · perpendicular(line,through) · parallel(line,through) · perpendicularBisector(a,b) · reflectPoint(p,line)
- Angles: angle(a,b,c) → radians at vertex b · angleBisector(a,vertex,c) → line
- Circles: circle(cx,cy,r) · pointOnCircle(circ,angleRad) · circumcenter(a,b,c) · circleThrough(a,b,c) → circumcircle · incenter(a,b,c) · tangentPointsFromExternal(circ,p) → up to 2 touch points

createAs (optional): also create an item from the result — a vertex-list result → polygon (one or two points: a marker on each, itemIds), a circle result → circle, a point result → a small marker. Style keys (color/fillColor/strokeColor/strokeWidth) pass through to app.create. Omit for compute-only.

RETURNS: { success, operation, result, itemId } — result is the raw geometry; itemId is set only when createAs created something. null/degenerate constructions return { success:false, ..., error }.

EXAMPLES:
- Pentagon: { operation: "regularPolygon", args: [400, 300, 120, 5], createAs: { fillColor: "#FF6B6B" } }
- Circumcircle of a triangle: { operation: "circleThrough", args: [{x:100,y:100},{x:300,y:120},{x:200,y:300}], createAs: { strokeColor: "#333", fillColor: "transparent" } }
- Intersection of two lines (compute only): { operation: "lineIntersection", args: [{p1:{x:0,y:0},p2:{x:100,y:100}}, {p1:{x:0,y:100},p2:{x:100,y:0}}] }

For figures that must stay correct as anchors move (GeoGebra-style), use the geometric constraint relations on pinepaper_add_relation (is_midpoint_of, is_circumcenter_of, …) instead.`,
    inputSchema: {
      type: 'object',
      properties: {
        operation: {
          type: 'string',
          enum: [...GEOMETRY_OPERATIONS],
          description: 'Which geometry construction helper to run.',
        },
        args: {
          type: 'array',
          description: 'Positional arguments in order. Points are {x,y} objects; lines {p1,p2}; circles {center,radius}; angles in radians.',
        },
        createAs: {
          type: 'object',
          description: 'When present, also create an item from the result (vertex list → polygon, circle → circle, one or two points → markers). Style keys pass through to app.create. Optional itemType / radius for point markers.',
        },
      },
      required: ['operation'],
    },
  },

  {
    name: 'pinepaper_equation_path',
    annotations: {
      title: 'Equation-Driven Path',
      readOnlyHint: false,
      destructiveHint: false,
      idempotentHint: false,
      openWorldHint: false,
    },
    description: `Create a path ITEM from a math equation (the studio's app.createEquationPath, on the Expression IR). Deterministic: the math strings are PARSED (expr-to-ir, no eval) and sampled on the Expression IR, so the same input always yields the same curve. Use this instead of hand-computing points for a curve.

KINDS:
- function (default): y = f(variable). expr, e.g. "sin(x) * 80". variable defaults to 'x'.
- parametric: x = fx(param), y = fy(param). xExpr + yExpr, e.g. xExpr "cos(3*t)*120", yExpr "sin(2*t)*80". param defaults to 't'.
- fourier: sum of harmonics. harmonics: [{ freq, amp, phase? }, …].
- preset: a curated curve. preset ∈ spiral | rose | lissajous | astroid | heart | spirograph (preset-specific tuning passed as top-level fields, e.g. { kind:"preset", preset:"rose", k:5, r:140 }).

SAMPLING & PLACEMENT: min/max (sample range) · samples (default 200) · scale (multiply coords) · x/y (canvas origin, default canvas center) · flipY (math y-up → screen y-down, default true) · style (strokeColor/strokeWidth/fillColor forwarded to create).

warp (optional): chained parametric warp(s) — displace each sampled point by { dx, dy }, expressions of x, y (point coords) and t (0..1 along the path). Pass one object or an array to chain.

RETURNS: { success, kind, itemId } — itemId is the created path. Bad expressions / empty ranges return { success:false, error }.

To make an item TRAVEL along an equation curve (instead of drawing it), use pinepaper_add_relation relationType moves_along_path with params.equation. The same flipY applies there: by default y is math-up, so the item rides the curve mirrored about cy compared with screen coordinates (y down). Pass flipY: false to author the curve in screen coordinates.

EXAMPLES:
- Sine wave: { kind: "function", expr: "sin(x/40) * 60", min: -300, max: 300, style: { strokeColor: "#4f46e5" } }
- Lissajous: { kind: "parametric", xExpr: "cos(3*t)*120", yExpr: "sin(2*t)*80", min: 0, max: 6.2832 }
- Rose preset: { kind: "preset", preset: "rose", k: 5, r: 140 }`,
    inputSchema: {
      type: 'object',
      properties: {
        kind: { type: 'string', enum: ['function', 'parametric', 'fourier', 'preset'], description: "Equation kind (default 'function')" },
        expr: { type: 'string', description: "y = f(variable) — kind 'function'" },
        xExpr: { type: 'string', description: "x = fx(param) — kind 'parametric'" },
        yExpr: { type: 'string', description: "y = fy(param) — kind 'parametric'" },
        harmonics: { type: 'array', description: "kind 'fourier': [{ freq, amp, phase? }, …]" },
        preset: { type: 'string', enum: ['spiral', 'rose', 'lissajous', 'astroid', 'heart', 'spirograph'], description: "kind 'preset': curated curve" },
        variable: { type: 'string', description: "Sample variable for 'function' (default 'x')" },
        param: { type: 'string', description: "Sample variable for 'parametric'/'preset' (default 't')" },
        min: { type: 'number', description: 'Sample range start' },
        max: { type: 'number', description: 'Sample range end' },
        samples: { type: 'number', description: 'Sample count (default 200)' },
        scale: { type: 'number', description: 'Multiply equation coords (default 1)' },
        x: { type: 'number', description: 'Canvas origin x (default: canvas center)' },
        y: { type: 'number', description: 'Canvas origin y (default: canvas center)' },
        flipY: { type: 'boolean', description: 'Math y-up → screen y-down (default true)' },
        style: { type: 'object', description: 'Path style forwarded to create (strokeColor, strokeWidth, fillColor, …)' },
        solveOde: { type: 'object', description: "Integrate an ODE instead of plotting a closed form, and return the SOLUTION rather than drawing it: { equations, initialState, tEnd?, dt?, method? ('rk4' default, or 'euler' — faster and visibly wrong on anything stiff) }. STATE VARIABLES ARE POSITIONAL: each expression is written in terms of t, y0, y1, y2 ... where yN is the Nth entry of initialState. There is no x or y, so a Lorenz system is ['10*(y1-y0)', 'y0*(28-y2)-y1', 'y0*y1-(8/3)*y2'] with initialState [1,1,1] — writing it as '10*(y-x)' fails with \"Undefined symbol y\". The trajectory comes back as data, to inspect, feed to a path, or drive keyframes with." },
        warp: {
          anyOf: [{ type: 'object' }, { type: 'array', items: { type: 'object' } }],
          description: 'Chained parametric warp(s): { dx, dy } expressions of x, y, t — one object or an array',
        },
      },
    },
  },

  {
    name: 'pinepaper_event',
    annotations: {
      title: 'Event Channel',
      readOnlyHint: false,
      destructiveHint: true,
      idempotentHint: false,
      openWorldHint: false,
    },
    description: `Manage the pp:event channel — the backbone of EVENT-DRIVEN SCENE CHAINS. An event is a fireable channel; relations with an event as their source run when it fires. This is how you author a LONG scene as a graph of timed beats instead of a keyframe track.

ACTIONS:
- create: make an event. { name (required), payloadType?, x?, y? } → returns { eventId }. Use the eventId as the sourceId of on_event_* relations (pinepaper_add_relation).
- pulse: fire an event now. { eventId (required), payload? }. Kicks off a chain.

TYPICAL SCENE CHAIN:
1. pinepaper_event create → e0, e1, e2 (one per beat).
2. Chain them: add_relation on_event_fire_after from e0→e1 (params.delay, timeline:'canvas'), e1→e2, …
3. Give each beat reactions: on_event_add_relation (spawn an orbit/path), on_event_set_color, on_event_set_property, on_event_set_visibility (all via pinepaper_add_relation, sourceId=the event).
4. pinepaper_event pulse e0 to start. Canvas-timed fires are scrub/loop/replay-stable.

RULES (contraptions): a rule runs when an event fires: { action: 'add_contraption', sourceEvent, actions, condition?, thenTrigger?, elseTrigger?, contraptionId? }. sourceEvent is the eventId that create returned (e.g. item_3; its timer and pulse fire that id, NOT the event's name), any other channel name you pulse yourself, or 'state:<key>' when that variable changes. actions: setVariable { key, value? }, incrementVariable { key, by? }, toggleVariable { key }, modifyItem { targetId, properties: { visible, opacity, fillColor, strokeColor, content, position } }, toggleItemVisible { targetId }, animateItem { targetId, animation?, speed? }, playSound { preset?, note?, gain?, duration? }, playTimeline { duration?, loop? }. list_contraptions shows each rule's fireCount, which is how to tell a LIVE pulse ran it (a pulse runs its rules on the next frame); runs during an export or a frame capture count too on a current studio, while an older studio puts fireCount back with the rest of the scene after an export, so there a count of 0 after an export proves nothing: check the frames. An event's NAME given as sourceEvent is resolved to its id on studios that do so (the reply's sourceEventResolvedTo); elsewhere the reply warns. remove_contraption takes contraptionId.
- In an export, what a rule changes is put back afterwards, so the next export starts from the same scene. animateItem cannot be put back, and the export warns. A change from a pulse outside an export stays.
- An export is silent to playSound and refuses playTimeline, since it already steps the timeline. For sound in a video, use on_event_play_sound (above).
- pinepaper_clear_canvas removes rules, and so does clear_contraptions. They are saved with the scene.

VARIABLES: set_variable { key, value }, get_variable { key, fallback? }, increment_variable { key, by? }, each with an optional scope. They live in the page's storage, so they survive pinepaper_clear_canvas: set the ones a scene reads when it starts. Nothing private belongs in them.

clear_variables { scope? } removes every variable in a scope, and no rule fires for it.

BOUND TEXT: bind_text { itemId, template: "Score: {score}" } keeps a text item showing the variables it names.

A studio without the contraption engine refuses these actions, naming the method it lacks.

RETURNS: create → { success, action, eventId }; pulse → { success, action, eventId }; add_contraption → { success, action, contraptionId, warning? }.`,
    inputSchema: {
      type: 'object',
      properties: {
        at: { description: 'create: fire this event at these scene times (seconds) — a timed trigger that runs on the timeline and in video exports. The widget player does not run timed triggers.', oneOf: [{ type: 'number' }, { type: 'array', items: { type: 'number' } }] },
        action: { type: 'string', enum: ['create', 'pulse', 'add_contraption', 'remove_contraption', 'list_contraptions', 'set_variable', 'get_variable', 'increment_variable', 'bind_text', 'clear_contraptions', 'clear_variables'], description: "'create' a pp:event · 'pulse' it to fire · 'add_contraption' / 'remove_contraption' / 'list_contraptions' a rule · 'set_variable' / 'get_variable' / 'increment_variable' a variable · 'bind_text' a text item to variables" },
        name: { type: 'string', description: "Event name — required for action 'create'" },
        payloadType: { type: 'string', description: "Payload type label (default 'Pulse') — action 'create'" },
        x: { type: 'number', description: 'Canvas x for the event marker — action create' },
        y: { type: 'number', description: 'Canvas y for the event marker — action create' },
        eventId: { type: 'string', description: "Event id to fire — required for action 'pulse'" },
        payload: {
          anyOf: [{ type: 'string' }, { type: 'number' }, { type: 'boolean' }, { type: 'object' }, { type: 'array' }],
          description: "Optional value forwarded to listeners — action 'pulse'",
        },
        contraptionId: { type: 'string', description: "The rule's id: optional for add_contraption, required for remove_contraption" },
        sourceEvent: { type: 'string', description: "add_contraption: what runs the rule: the eventId create returned (its timer and pulse fire the id, not the event's name), any other channel you pulse yourself, or 'state:<key>' when that variable changes" },
        condition: {
          type: 'object',
          description: 'add_contraption: the rule runs its actions only when this holds',
          properties: {
            key: { type: 'string' },
            op: { type: 'string', enum: ['==', '===', '!=', '>', '>=', '<', '<=', 'eq', 'neq', 'gt', 'gte', 'lt', 'lte', 'truthy', 'falsy', 'in'], description: "Default '=='" },
            value: { description: 'What to compare with' },
            scope: { type: 'string' },
            source: { type: 'string', enum: ['state', 'payload'], description: "Read key from a variable (default) or from the event's payload" },
          },
        },
        actions: {
          type: 'array',
          description: 'add_contraption: what the rule does',
          items: {
            type: 'object',
            properties: {
              type: { type: 'string', enum: ['setVariable', 'incrementVariable', 'toggleVariable', 'modifyItem', 'toggleItemVisible', 'animateItem', 'playSound', 'playTimeline'] },
              key: { type: 'string', description: 'The variable' },
              value: { description: 'setVariable: left out, the event payload' },
              by: { type: 'number', description: 'incrementVariable: default 1' },
              scope: { type: 'string' },
              targetId: { type: 'string', description: 'modifyItem, toggleItemVisible, animateItem: the item' },
              animation: { type: 'string', description: "animateItem: an animationType. Default 'pulse'" },
              speed: { type: 'number', description: 'animateItem: default 1' },
              preset: { type: 'string', description: "playSound: default 'pop'" },
              note: { type: 'string', description: 'playSound' },
              gain: { type: 'number', description: 'playSound' },
              duration: { type: 'number', description: 'playSound; playTimeline: seconds, default 5' },
              loop: { type: 'boolean', description: 'playTimeline' },
              properties: {
                type: 'object',
                description: 'modifyItem: only these',
                properties: {
                  visible: { type: 'boolean' },
                  opacity: { type: 'number' },
                  fillColor: { type: 'string' },
                  strokeColor: { type: 'string' },
                  content: { type: 'string' },
                  position: { description: '[x, y] or {x, y}' },
                },
              },
            },
            required: ['type'],
          },
        },
        thenTrigger: { type: 'object', description: 'add_contraption: the event to fire after the actions', properties: { eventId: { type: 'string' }, delay: { type: 'number', description: 'Seconds' }, payload: {} }, required: ['eventId'] },
        elseTrigger: { type: 'object', description: 'add_contraption: the event to fire when the condition does not hold', properties: { eventId: { type: 'string' }, delay: { type: 'number', description: 'Seconds' }, payload: {} }, required: ['eventId'] },
        enabled: { type: 'boolean', description: 'add_contraption: false registers it switched off' },
        key: { type: 'string', description: 'The variable, for set_variable, get_variable and increment_variable' },
        value: { description: 'set_variable: its new value' },
        by: { type: 'number', description: 'increment_variable: default 1' },
        fallback: { description: 'get_variable: returned when the variable is not set' },
        scope: { type: 'string', description: "Variable namespace (default 'default')" },
        itemId: { type: 'string', description: 'bind_text: the text item' },
        template: { type: 'string', description: 'bind_text: the text, with {variable} where a value goes: "Score: {score}"' },
      },
      required: ['action'],
    },
  },

  {
    name: 'pinepaper_construction_sequence',
    annotations: {
      title: 'Construction Sequence',
      readOnlyHint: false,
      destructiveHint: true,
      idempotentHint: false,
      openWorldHint: false,
    },
    description: `Reveal a geometric figure step by step (the studio's app.constructionSequence). Each step hides its items and attaches a timeline-driven construction_reveal relation, so playing the timeline draws the construction one step at a time — replayable, scrubbable, and editable as relation graph data (not a one-shot script). Builds on the construction_reveal relation; pair it with pinepaper_geometry / the geometric constraint relations.

ACTIONS:
- build: { steps, stepDuration?, fadeIn? } — steps is an ordered array; each step is an array of item ids (or { items: [ids], label }) revealed together. Step i reveals at i * stepDuration seconds. Items are hidden until their step opens. Extends the keyframe timeline to fit. Returns { sequenceId, stepCount, totalDuration }.
- play: { sequenceId?, loop?, duration? } — play the sequence on the timeline (defaults to the most recently built one).
- clear: { sequenceId? } — remove the reveal relations and restore items to full opacity.
- list: enumerate built sequences.

EXAMPLE (reveal two points, then their midpoint, then a circle):
{ action: "build", steps: [["pt_a","pt_b"], ["mid_ab"], ["circ"]], stepDuration: 1 }
then { action: "play", loop: true }`,
    inputSchema: {
      type: 'object',
      properties: {
        action: {
          type: 'string',
          enum: ['build', 'play', 'clear', 'list'],
          description: 'build a sequence, play it, clear it, or list sequences.',
        },
        steps: {
          type: 'array',
          description: 'For build: ordered steps; each is an array of item ids or { items: [ids], label }. Step i reveals at i * stepDuration seconds.',
        },
        stepDuration: { type: 'number', description: 'For build: seconds between steps (default 1).' },
        fadeIn: { type: 'number', description: 'For build: per-step fade-in seconds (default 0.3).' },
        sequenceId: { type: 'string', description: 'For play/clear: the cseq_ id from build (default = most recent).' },
        loop: { type: 'boolean', description: 'For play: loop the timeline (default false).' },
        duration: { type: 'number', description: 'For play: override total duration in seconds.' },
      },
      required: ['action'],
    },
  },

  {
    name: 'pinepaper_group',
    annotations: {
      title: 'Group / Ungroup',
      readOnlyHint: false,
      destructiveHint: true,
      idempotentHint: false,
      openWorldHint: false,
    },
    description: `Combine several items into ONE entity that selects, drags, and animates as a single unit — or ungroup one back into loose items.

⚠️ GROUP THE PARTS OF A COMPOSITE OBJECT. When you build a specific named object out of multiple primitives — a car (body + wheels + windows), a robot, a house, a tree, a character — the pieces are independent until you group them. WITHOUT grouping, dragging the "car" only moves the one shape you grabbed; the wheels stay behind. After creating all the parts, group them so the object behaves as one thing. Grouping is non-destructive and always safe: the user (or you, via action "ungroup") can break it apart later. In a single pipeline, prefer the "group" operation inside pinepaper_agent_batch_execute (reference the parts as "$0","$1",… ) so the object is grouped the moment it's built.

Do NOT group a whole scene/infographic whose elements are meant to move independently — only group the parts that form ONE object.

ACTIONS:
- group: combine itemIds (registry IDs) into a new group. Optional groupName. Returns { groupId, itemCount }.
- ungroup: dissolve the group with groupId back into its individual items, which keep their ids and the place, size and turn they are seen in. Returns { ungrouped: true }.
- break_apart: split an IMPORTED SVG / group / compound-path (itemId) into its individually movable sub-parts, re-wrapped as one group. Use this after pinepaper_import_asset / import_svg when the user wants to move or recolor the PARTS of an imported object (a wheel, a window) — an imported icon is a single opaque item until broken apart. Each part gets its own registry id. Returns { groupId, partIds, partCount }.

EXAMPLES:
- Group a car you built: { action: "group", itemIds: ["body_1","wheel_2","wheel_3","window_4"], groupName: "car" }
- Ungroup it: { action: "ungroup", groupId: "group_17" }
- Make an imported SVG's parts movable: { action: "break_apart", itemId: "svg_5" }`,
    inputSchema: {
      type: 'object',
      properties: {
        action: {
          type: 'string',
          enum: ['group', 'ungroup', 'break_apart'],
          description: 'group: combine itemIds into one entity. ungroup: dissolve a group. break_apart: split an imported SVG/group/compound-path into movable parts.',
        },
        itemIds: {
          type: 'array',
          items: { type: 'string' },
          description: 'For group: registry IDs of the items to combine.',
        },
        itemId: { type: 'string', description: 'For break_apart: registry ID of the imported SVG / group / compound-path to decompose.' },
        groupName: { type: 'string', description: 'For group: optional name (e.g. "car", "robot").' },
        name: { type: 'string', description: 'The same as groupName.' },
        groupId: { type: 'string', description: 'For ungroup: registry ID of the group to dissolve.' },
      },
      required: ['action'],
    },
  },

  {
    name: 'pinepaper_beat_cuts',
    annotations: { title: 'Beat-Snapped Cuts', readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
    description: `Cut on the music: analyse a track's beats (or take beat times you already have), fit a beat grid, and return cut points on every beat, every bar, or every N beats — optionally splitting a video or audio clip at each one.

The song is the backbone of the edit: when the music is generated, cut the picture to its beats and bars and use the whole song. Do not trim the song to fit shots that were planned first.

- source: the music — an upload id, URL, data: URL or local file path. Or beats: [seconds] to skip the analysis.
- every: 'beat' (default) | 'bar' | N beats. beatsPerBar (default 4). range: [from, to] seconds.
- bpm: the tempo, if you know it (the grid's phase is still fitted to the music). Otherwise the studio's detection and its usual confusions (double, half, 3:4, 4:3 …) are scored against the music and the best is used; bpmHint: [min, max] keeps the choice in a range. The result lists the candidates, and says lowConfidence with a warning when the tempo is uncertain — pass bpm then.
- clipId: split this clip at each cut, in order; cuts outside the clip are skipped and listed.

Returns cuts (seconds), the grid (bpm, phase, period, confidence) and, with clipId, the pieces' ids.`,
    inputSchema: {
      type: 'object',
      properties: {
        source: { type: 'string' },
        beats: { type: 'array', items: { type: 'number' } },
        bpm: { type: 'number' },
        bpmHint: { type: 'array', items: { type: 'number' }, minItems: 2, maxItems: 2, description: '[min, max] bpm to choose within.' },
        includeOnsets: { type: 'boolean', description: 'Also return the detected onsets (for diagnosing a tempo pick).' },
        every: { anyOf: [{ type: 'string', enum: ['beat', 'bar'] }, { type: 'integer', minimum: 1, maximum: 64 }] },
        beatsPerBar: { type: 'integer', minimum: 1, maximum: 16 },
        range: { type: 'array', items: { type: 'number' }, minItems: 2, maxItems: 2 },
        clipId: { type: 'string' },
      },
    },
  },

  {
    name: 'pinepaper_query_mutations',
    annotations: { title: 'Query Property Keyframes', readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    description: `A property's values over time: the item's keyframe series ({t, frame, value, easing} per key), for one property or all, optionally within [from, to] seconds. The read side of modify_item { atTime } (auto-key): "what changed at 4 s?", "show the colour over time". It reads the item's keyframe track; an item that a loop or a relation moves has no keys, and the reply names what moves it. It does not yet say WHO made each change or the value before it — that needs the studio's mutation log.`,
    inputSchema: {
      type: 'object',
      properties: {
        itemId: { type: 'string' },
        property: { type: 'string', description: 'One property (color and position find their keys too); all animated properties when omitted.' },
        range: { type: 'array', items: { type: 'number' }, minItems: 2, maxItems: 2, description: '[from, to] seconds.' },
        fps: { type: 'number', description: 'For the frame numbers (default 30).' },
      },
      required: ['itemId'],
    },
  },

  {
    name: 'pinepaper_accessibility_check',
    annotations: {
      title: 'Accessibility Check',
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
    description: `Check the live scene for two accessibility failures that stop ads and broadcast spots: low text contrast and flashing.

- contrast: WCAG 1.4.3 AA — 4.5:1, or 3:1 for large text (24 px, or 18.66 px bold). Each text's fill, at its opacity, against what lies under it, or the page background. Text over a photo, or over a gradient it reads on only in part, is skipped and listed.
- flash: WCAG 2.3.1 general flash — samples the timeline (duration, fps) and fails any region of the frame with more than 3 flashes in a second. It seeks deterministically, so playback is not disturbed. The reply says which seconds were looked at.

Both are heuristic screens and say so: not a certified photosensitive-epilepsy (PSE) test, and red flashes are not checked. Needs a live studio for verdicts; in code-only mode it returns the measuring code.

EXAMPLE: { checks: ["contrast", "flash"], duration: 6, fps: 20 }`,
    inputSchema: {
      type: 'object',
      properties: {
        checks: { type: 'array', items: { type: 'string', enum: ['contrast', 'flash'] }, description: 'Which checks (default both).' },
        duration: { type: 'number', exclusiveMinimum: 0, maximum: 120, description: 'Seconds to look at (default: the scene\'s own length, up to 60; 5 when nothing in it ends): flash samples it at fps; contrast at 0 s, inside each text lifetime, at keyframe times and every second.' },
        fps: { type: 'integer', minimum: 10, maximum: 60, description: 'flash: samples per second (default 20).' },
      },
    },
  },

  {
    name: 'pinepaper_generate',
    annotations: { title: 'Generate Image (cloud)', readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true },
    execution: { taskSupport: 'optional' },
    description: `Generate images with an AI model in the PinePaper cloud, and optionally place the first one on the canvas. CHARGED per output — price it first with pinepaper_generate_estimate (free).

PLAN FIRST; GENERATE ONLY WHAT THE EDIT USES. Every output is paid in full whether or not it is used, so generate-then-trim is waste:
- Plan the whole timeline (shots, lengths, roles) before the first paid call, and price the whole plan with pinepaper_generate_estimate.
- Reuse before generating: an image you already generated is referenced by its ref "/scene-assets/<id>".
- Video: choose each shot's length from the lengths the model allows (listModels; Veo takes 4, 6 or 8 s) and re-time the edit to them. Do not generate long and crop.
- Music: the song is the backbone. Its length only loosely follows the request, so cut the picture to its beats and bars with pinepaper_beat_cuts and use the whole song, rather than trimming it to fit the picture.

Needs a service-account key in PINEPAPER_API_KEY (pp_sa_…, render:create scope). The cloud decides which accounts may generate; when it refuses, the result gives the cloud's own reason and nothing is charged. Every refusal says whether anything was charged.

- model or useCase: a model id from pinepaper_generate_estimate {listModels: true}, or a use case and the cloud picks its default (hero stills, plates, text in the image, character-consistent edits).
- input: { prompt, aspect ('16:9' | '9:16' | '1:1' | '4:5'), n (1-4), seed?, negativePrompt?, imageUrls? (https references for edit models) }.
- brief / designRef: always passed on; the cloud records each generation against the design.
- place: 'cover' (fill the canvas, centred; default when true) or 'contain' — places the first asset: an image as an image item, a video as a video layer (with its durationSeconds). The fit uses the asset's delivered size, not the requested aspect.
- timeoutSec: how long to wait (default 180). A job that outlives it keeps running and is only charged if it delivers; collect it with pinepaper_generate_status.

WORDS ARE VECTOR: give words as input.text [{content, role?: headline|subhead|caption|cta|label, font?}]. The model makes a text-free plate; the words come back as textLayers (plus a hint), and with place they are added as real, editable text over it: headline top-left (Anton by default), subhead below, caption / cta bottom-left, label top-right, inside title-safe, each contrast-checked against the plate (a dark scrim is added only where it falls short of WCAG 4.5:1, or 3:1 for large text). Their item ids are in placement.text.

The result: assets [{assetId, ref, width, height}] — the sizes the files HAVE (a model may pick its own size for an aspect), chargedUsd, and any model notes (e.g. a SynthID watermark) to pass on.`,
    inputSchema: {
      type: 'object',
      properties: {
        model: { type: 'string' },
        useCase: { type: 'string' },
        input: {
            type: 'object',
            properties: {
              prompt: { type: 'string' },
              aspect: { type: 'string', enum: ['16:9', '9:16', '1:1', '4:5'] },
              n: { type: 'integer', minimum: 1, maximum: 4 },
              seed: { type: 'integer' },
              negativePrompt: { type: 'string' },
              imageUrls: { type: 'array', items: { type: 'string' }, maxItems: 14, description: 'Reference / start-frame images: https URLs, or your own generated images as their ref "/scene-assets/<id>" (chain a still into a video or a character edit).' },
              seconds: { type: 'number', exclusiveMinimum: 0, maximum: 60, description: 'Video models: clip length; each model allows its own lengths (listModels).' },
              text: { type: 'array', maxItems: 12, items: { type: 'object', properties: { content: { type: 'string' }, role: { type: 'string', enum: ['headline', 'subhead', 'caption', 'cta', 'label'] }, font: { type: 'string' } }, required: ['content'] }, description: 'Words for the design. The model never draws them: the plate comes back text-free and these return as textLayers — with place, laid out as real PinePaper text.' },
              allowText: { type: 'boolean', description: 'Let the MODEL draw text — eval-tier models only (e.g. ideogram-v3); refused (422) elsewhere. Prefer text.' },
            },
            required: ['prompt'],
          },
        brief: { type: 'string' },
        designRef: { type: 'object', properties: { kind: { type: 'string' }, id: { type: 'string' } }, required: ['kind', 'id'] },
        place: { anyOf: [{ type: 'boolean' }, { type: 'string', enum: ['cover', 'contain'] }] },
        timeoutSec: { type: 'integer', minimum: 10, maximum: 1800 },
      },
      required: ['input'],
    },
  },

  {
    name: 'pinepaper_generate_estimate',
    annotations: { title: 'Estimate Generation (free)', readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true },
    description: `Free: price a pinepaper_generate call before making it, or list the models. Estimate the WHOLE plan (every asset the edit needs, at the lengths it will use) before generating any of it, not call by call. { listModels: true } returns every model you may use with its price per output, use cases, licence notes and the defaults per use case; { model | useCase, input } returns the estimate for that request. Needs PINEPAPER_API_KEY, like pinepaper_generate.`,
    inputSchema: {
      type: 'object',
      properties: {
        model: { type: 'string' },
        useCase: { type: 'string' },
        input: {
            type: 'object',
            properties: {
              prompt: { type: 'string' },
              aspect: { type: 'string', enum: ['16:9', '9:16', '1:1', '4:5'] },
              n: { type: 'integer', minimum: 1, maximum: 4 },
              seed: { type: 'integer' },
              negativePrompt: { type: 'string' },
              imageUrls: { type: 'array', items: { type: 'string' }, maxItems: 14, description: 'Reference / start-frame images: https URLs, or your own generated images as their ref "/scene-assets/<id>" (chain a still into a video or a character edit).' },
              seconds: { type: 'number', exclusiveMinimum: 0, maximum: 60, description: 'Video models: clip length; each model allows its own lengths (listModels).' },
              text: { type: 'array', maxItems: 12, items: { type: 'object', properties: { content: { type: 'string' }, role: { type: 'string', enum: ['headline', 'subhead', 'caption', 'cta', 'label'] }, font: { type: 'string' } }, required: ['content'] }, description: 'Words for the design. The model never draws them: the plate comes back text-free and these return as textLayers — with place, laid out as real PinePaper text.' },
              allowText: { type: 'boolean', description: 'Let the MODEL draw text — eval-tier models only (e.g. ideogram-v3); refused (422) elsewhere. Prefer text.' },
            },
            required: ['prompt'],
          },
        listModels: { type: 'boolean' },
      },
    },
  },

  {
    name: 'pinepaper_generate_status',
    annotations: { title: 'Generation Status', readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: true },
    description: `Collect a pinepaper_generate job that outlived its timeoutSec: its status, and when done its assets and chargedUsd. place: 'cover' | 'contain' places the first image, as pinepaper_generate does.`,
    inputSchema: {
      type: 'object',
      properties: {
        jobId: { type: 'string' },
        place: { anyOf: [{ type: 'boolean' }, { type: 'string', enum: ['cover', 'contain'] }] },
      },
      required: ['jobId'],
    },
  },

  {
    name: 'pinepaper_render_batch',
    annotations: {
      title: 'Render Batch',
      readOnlyHint: false,
      destructiveHint: false,
      idempotentHint: false,
      openWorldHint: false,
    },
    execution: { taskSupport: 'optional' },
    description: `Render one creative per row of data from the current scene: for each row, apply its changes (modify_item per item, and / or a template's params), then export with the shared export options. For variants, translations and dynamic creative (DCO).

Each row runs through the same tools you would call yourself, so every check applies per row: unread properties, text fit, export fidelity. A row that fails is reported by index and the batch continues.

ROWS DO NOT RESET: row 2 starts from the scene row 1 left. Give every row every field that varies (all headlines, all prices), not only what differs from the row before. Pair with text fit so longer copy still fits its box, and read each row's fidelity for text_overflow.

Needs a live studio (it renders); in code-only mode it is refused. Max 100 rows; estimateOnly checks the rows first.

EXAMPLE:
{ rows: [
    { id: "en", changes: { headline: { content: "Summer Sale" }, price: { content: "$19" } } },
    { id: "de", changes: { headline: { content: "Sommerschlussverkauf" }, price: { content: "19 €" } } } ],
  export: { format: "png", platform: "instagram" } }`,
    inputSchema: {
      type: 'object',
      properties: {
        rows: {
          type: 'array', minItems: 1, maxItems: 100,
          description: 'One entry per creative.',
          items: {
            type: 'object',
            properties: {
              id: { type: 'string', description: 'A name for the row, echoed in its result.' },
              changes: { type: 'object', additionalProperties: { type: 'object' }, description: 'itemId → properties (as modify_item takes them).' },
              template: { type: 'object', properties: { templateId: { type: 'string' }, params: { type: 'object' } }, required: ['templateId', 'params'], description: 'template_params apply for this row.' },
            },
          },
        },
        export: { type: 'object', description: 'pinepaper_agent_export options for every row (format, platform, quality, duration, ad, …). With outputPath each row gets a file of its own: "card.png" becomes card-en.png, card-de.png (the row id, or its number).' },
        estimateOnly: { type: 'boolean', description: 'Validate and return the plan without rendering.' },
      },
      required: ['rows', 'export'],
    },
  },

  {
    name: 'pinepaper_camera_director',
    annotations: {
      title: 'Camera Director',
      readOnlyHint: false,
      destructiveHint: false,
      idempotentHint: false,
      openWorldHint: false,
    },
    description: `Direct a cinematic camera walkthrough of the scene from a high-level SHOT LIST. Compiles to a single camera_animates keyframe track (one camera — WYSIWYG between the editor view and any export size). Great for "give me a camera tour", "pan across the scene", "zoom into each item in turn".

ACTIONS:
- auto: auto-generate a walkthrough — one medium push-in shot per top-level item, smooth eased moves. Options: order ("reading" default | "reverse" | "creation"), hold (dwell seconds), establishing (open on a wide shot of everything), loop. Returns the generated shots.
- shots: apply an explicit shot list. Each shot: { subjects: "everything" | [item ids or names], framing: "tight"|"medium"|"wide" (or a number: up to 1 is the share of the frame the subject fills, above 1 a zoom), hold, moveIn ("push-in"|"pan"), ease ("smooth"|"linear"|"settle"|"snap"), transition (seconds to travel in) }.

Pair with pinepaper_agent_export (framing: "camera") to render the walkthrough as video.

EXAMPLES:
- Auto tour: { action: "auto", establishing: true, hold: 1.5, loop: true }
- Explicit: { action: "shots", shots: [ { subjects: "everything", framing: "wide", hold: 1 }, { subjects: ["hero_1"], framing: "tight", moveIn: "push-in", hold: 2 } ] }`,
    inputSchema: {
      type: 'object',
      properties: {
        action: { type: 'string', enum: ['auto', 'shots'], description: 'auto: generate a walkthrough. shots: apply an explicit shot list.' },
        shots: {
          type: 'array',
          description: 'For "shots": ordered shot list. Each: { subjects, framing, hold, moveIn, ease, transition }.',
          items: {
            type: 'object',
            properties: {
              subjects: { description: '"everything" or an array of item ids or names' },
              framing: { description: '"tight" | "medium" | "wide", or a number: up to 1 is the share of the frame the subject fills, above 1 a zoom. A shot never shows more than the page.' },
              hold: { type: 'number' },
              moveIn: { type: 'string' },
              ease: { type: 'string', enum: ['smooth', 'linear', 'settle', 'snap'] },
              transition: { type: 'number' },
            },
          },
        },
        order: { type: 'string', enum: ['reading', 'reverse', 'creation'], description: 'For "auto": item visiting order.' },
        hold: { type: 'number', description: 'For "auto": per-shot dwell seconds.' },
        establishing: { type: 'boolean', description: 'For "auto": open with a wide establishing shot.' },
        loop: { type: 'boolean', description: 'Loop the walkthrough.' },
      },
      required: ['action'],
    },
  },

  {
    name: 'pinepaper_detect_objects',
    annotations: {
      title: 'Detect Objects',
      readOnlyHint: false,
      destructiveHint: false,
      idempotentHint: false,
      openWorldHint: false,
    },
    description: `Run on-device object detection (fully local — no upload) over an imported image and either draw labeled boxes or promote each detection to a design node. bbox detection, not pixel-mask segmentation.

First import an image (pinepaper_import_image / pinepaper_import_asset), then call this on it.

MODELS:
- Default (no queries): DETR — fast, fixed 80 COCO classes (person, car, dog, chair, …).
- queries given: OWL-ViT open-vocabulary (zero-shot) — finds WHATEVER you describe ("red umbrella", "traffic light", "logo"), not limited to 80 classes. Larger one-time on-device model download. Pass queries as a list or comma-separated string.

MODES:
- Default (asNodes omitted/false): draws a labeled rectangle over each detection. Returns { ok, drawn, detections: [{label, confidence}] }.
- asNodes: true — RELATIONAL COMPOSITING. Instead of boxes, promotes each detection to a typed, image-anchored DESIGN NODE: a registered relation target carrying a pp:Detected* type aliased (rdfs:subClassOf) to a Wikidata entity, plus its confidence. Returns { ok, promoted, count, nodes: [{id, label, ppType, wikidata, confidence}] }. You can then bind a shape on/around/at a detected object with a relation (e.g. follows / attached_to) and it tracks the image as it moves.

PARAMS: itemId (image; default = most recent image), threshold (0-1, default ~0.35), asNodes.

EXAMPLE (relational compositing — put a hat on a detected person):
1) { } → detect, or { asNodes: true } → get nodes [{ id: "det_3", label: "person", ... }]
2) create the hat → pinepaper_add_relation { sourceId: hatId, targetId: "det_3", relationType: "follows" }

NOTE: requires a studio build that exposes on-device detection (app.detectObjects). Returns { success: false, error } with a hint otherwise.`,
    inputSchema: {
      type: 'object',
      properties: {
        itemId: { type: 'string', description: 'Registry ID of the image to scan (default: most recent image).' },
        threshold: { type: 'number', description: 'Confidence threshold 0-1 (default ~0.35 DETR, ~0.1 open-vocab).' },
        asNodes: { type: 'boolean', description: 'Promote each detection to a typed, image-anchored design node (relation target) instead of drawing a box.' },
        queries: {
          description: 'Open-vocabulary search (OWL-ViT): a list of strings (or comma-separated string) describing what to find — e.g. ["red umbrella","logo"]. Omit for the default 80-class DETR detector.',
          oneOf: [
            { type: 'array', items: { type: 'string' } },
            { type: 'string' },
          ],
        },
      },
    },
  },

  {
    name: 'pinepaper_extract_object',
    annotations: {
      title: 'Extract Object',
      readOnlyHint: false,
      destructiveHint: false,
      idempotentHint: false,
      openWorldHint: false,
    },
    description: `Detect objects in an imported image and crop the best match into a NEW item — e.g. pull the cat out of a photo. On-device, no upload.

PARAMS: label (what to extract, e.g. "cat", "person"; default = highest-confidence detection), itemId (source image; default = most recent), x/y (optional hint to disambiguate which instance), threshold (0-1).

RETURNS: { ok, object (matched label), extracted, itemId (the new item) }.

EXAMPLE: { label: "cat" } — find the cat and crop it into its own movable item.

NOTE: requires a studio build that exposes on-device detection (app.extractObject).`,
    inputSchema: {
      type: 'object',
      properties: {
        label: { type: 'string', description: 'What to extract (e.g. "cat", "person"). Default = highest-confidence detection.' },
        itemId: { type: 'string', description: 'Registry ID of the source image (default: most recent image).' },
        x: { type: 'number', description: 'Optional hint X (canvas coords) to disambiguate which detection to extract.' },
        y: { type: 'number', description: 'Optional hint Y (canvas coords).' },
        threshold: { type: 'number', description: 'Confidence threshold 0-1.' },
      },
    },
  },

  {
    name: 'pinepaper_arrange',
    annotations: {
      title: 'Arrange (Z-Order)',
      readOnlyHint: false,
      destructiveHint: false,
      idempotentHint: false,
      openWorldHint: false,
    },
    description: `Change an item's stacking order (z-order) — which items draw on top of which.

ACTIONS:
- front: bring the item to the TOP of the stack (drawn over everything).
- back: send it to the BOTTOM (behind everything; drops to the background layer if needed).
- forward: move it up ONE step.
- backward: move it down ONE step.

USE WHEN:
- A shape is hidden behind another and should be on top ("bring the logo to the front").
- Layering a composition (move a background panel behind the text).

EXAMPLE: { itemId: "circle_3", action: "front" }`,
    inputSchema: {
      type: 'object',
      properties: {
        itemId: { type: 'string', description: 'Registry ID of the item to reorder.' },
        action: {
          type: 'string',
          enum: ['front', 'back', 'forward', 'backward'],
          description: 'front: to top. back: to bottom. forward: up one. backward: down one.',
        },
      },
      required: ['itemId', 'action'],
    },
  },

  {
    name: 'pinepaper_validate_scene',
    annotations: {
      title: 'Validate Scene',
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
    description: `Audit the LIVE canvas with the studio's OntologyValidator and get structured, actionable diagnostics instead of console warnings. Each diagnostic is { code, severity, message, target, context, fix } — so you can re-plan from the feedback.

CHECKS: unknown item types, dangling relation targets / missing anchors, unknown properties, malformed keyframes, and relation cycles.

USE WHEN:
- Confirming a scene is well-formed after a batch of edits
- Diagnosing why a relation/animation isn't behaving
- Pre-flighting proposed mutations before applying them

MODES:
- No args → audit the current scene. Returns { ok, diagnosticCount, diagnostics }.
- ops → validate a batch of PROPOSED ops against the live scene WITHOUT applying them. Each op is { kind: "addRelation"|"create"|"modify"|"delete", ... }. Ids created earlier in the batch count as existing for later ops, so forward references don't false-error.

This complements pinepaper_validate_design (which validates a definition object, not the live scene).

EXAMPLE (pre-flight): { ops: [ { kind: "create", id: "c1", itemType: "circle" }, { kind: "addRelation", from: "c1", to: "missing", relation: "orbits" } ] } (source / target / relationType are accepted as the same fields)`,
    inputSchema: {
      type: 'object',
      properties: {
        ops: {
          type: 'array',
          description: 'Optional: proposed ops to validate against the live scene instead of auditing the current scene. Each is { kind, ... }.',
        },
      },
    },
  },

  {
    name: 'pinepaper_capture_frames',
    annotations: {
      title: 'Capture Frames (Deterministic)',
      readOnlyHint: false,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
    description: `Deterministically render the scene at a list of times and snapshot each frame (the studio's app.captureFramesAt). Math.random is seeded ONCE around the whole sequence and the scene is evaluated at each time via sceneAt(t), so the same scene + same { times, seed } produces identical frames every run — even with random generators/particles.

By default returns a cheap per-frame hash + byte size (token-light), plus uniqueHashes / allIdentical, so you can:
- Verify determinism: run twice with the same seed → identical hashes.
- Detect motion: uniqueHashes > 1 means frames actually change over time (allIdentical: true on a multi-time capture usually means nothing is animating).

Set includeDataUrls: true to also get each frame as a PNG data URL (large — only for a few frames).

LOOK AT YOUR OWN FILM — sheet: one tiled image of many frames, saved to a file (filePath), plus a review rubric to score it against. Structure checks cannot see what a frame looks like; this can. Pick the frames with times (e.g. the music's beat times), or:
- sheet.every + sheet.duration: one frame every N seconds.
- sheet.strip {at, count?, step?}: consecutive frames around a moment (a transition, a stutter).
- sheet.loopSeam + sheet.duration: the last frame beside the first.
tileWidth defaults to 360 px, phone width: if a word cannot be read in its tile, it cannot be read on a phone. Then open the file, score review.criteria 1-10, and go through review.checklist.
EXAMPLE: { sheet: { every: 1, duration: 15 } } → one ~15-tile JPEG.

USE WHEN:
- Verifying an animation is deterministic / reproducible
- Checking whether a scene actually animates across a time range
- Grabbing reproducible frames for a regression baseline

EXAMPLE: { times: [0, 0.5, 1, 1.5, 2], seed: 42 }`,
    inputSchema: {
      type: 'object',
      properties: {
        times: {
          type: 'array',
          items: { type: 'number' },
          description: 'Capture times in seconds, rendered in order.',
        },
        seed: {
          type: 'number',
          description: 'Seed for reproducible random generators/particles (default 0).',
        },
        includeDataUrls: {
          type: 'boolean',
          description: 'Include each frame as a PNG data URL (large). Default false → hashes only.',
        },
        sheet: {
          type: 'object',
          description: 'Return ONE tiled image saved to a file, plus a critique rubric, instead of per-frame hashes. times is then optional.',
          properties: {
            every: { type: 'number', description: 'One frame every N seconds from 0 to duration.' },
            duration: { type: 'number', description: 'Scene length in seconds (for every and loopSeam).' },
            strip: {
              type: 'object',
              properties: { at: { type: 'number' }, count: { type: 'integer', minimum: 2, maximum: 24 }, step: { type: 'number' } },
              required: ['at'],
              description: 'Consecutive frames around a moment: count (default 8), step seconds apart (default 1/30).',
            },
            loopSeam: { type: 'boolean', description: 'The last frame beside the first.' },
            tileWidth: { type: 'integer', minimum: 120, maximum: 1080, description: 'Tile width in px (default 360, phone width).' },
            columns: { type: 'integer', minimum: 1, maximum: 12 },
            format: { type: 'string', enum: ['jpeg', 'png'], description: 'Default jpeg (small).' },
            labels: { type: 'boolean', description: 'Stamp each tile with its time (default true).' },
          },
        },
      },
    },
  },

  {
    name: 'pinepaper_media',
    annotations: {
      title: 'Media (Video / Audio)',
      readOnlyHint: false,
      destructiveHint: true,
      idempotentHint: false,
      openWorldHint: true,
    },
    description: `Bring VIDEO and AUDIO onto the canvas from a URL, and control playback. Uploaded video is a first-class canvas item (drag, scale, animate, export like any shape); audio rides the timeline.

ACTIONS:
- upload_video: { url (required), position?, fit? ('contain' default | 'cover' | 'none' = source pixels), scale? (a multiplier on that fit — with fit 'none', on the source pixels), timeOffset? (timeline start, s) or atPlayhead?: true (start at the current playback time), clipInPoint?, clipOutPoint? (trim, s) } → { id, duration, width, height, name }
- upload_audio: { url (required), volume? (0–1, default 1), loop?, muted?, timeOffset? or atPlayhead? } → { id, registryId, duration, name }. Pass loop EXPLICITLY — loop:true for a music bed, loop:false for a voice-over or sting; when omitted, the studio's own default applies and differs between builds.
- list: → all media [{ id, kind, duration, … }]
- remove: { id } → removed boolean
- set_playback_rate: { id, rate (0.25–4) } → applies to video or audio
- set_clip: { id, inPoint, outPoint (media-time s, outPoint > inPoint), timeOffset? (canvas s: also MOVE the clip to start there) } → re-trim an ALREADY-uploaded clip (video or audio). A studio that cannot move clips refuses timeOffset rather than ignoring it.
- split: { id, at (canvas s) } → cut a clip in two: { leftId, rightId, leftMediaId, rightMediaId, at }. The first half keeps its id. Refused (not claimed) where the studio cannot split or the time is outside the clip.
- add_transition: { fromItemId (ends at the cut), toItemId (starts at it), transition?: { type: 'crossfade'|'dip', seconds, color } } → the same in preview and export. Split a clip, then transition between its halves, or join two clips that meet.
- sequence: { ids?, imageSeconds? } → put the videos and images on the canvas back to back from 0 s, in the order of ids or, without ids, in their current timeline order (an image with no time window goes last): { placed: [{ id, start, end }], duration }. Each image is resized to fit the canvas and held for imageSeconds. Audio is left where it is. An id that names no video or image is skipped, and the result says how many were. Export with that duration. Refused (not claimed) where the studio cannot sequence, there is no video or image, or no id matches.
- For an IMAGE on the timeline, import it with pinepaper_import_image, then give it bornAt / ttl (seconds on screen) with pinepaper_modify_item.

NOTES:
- The server fetches the URL (or reads a local path / data: URL) and hands the page the bytes, so it does not need to be CORS-permitted.
- Use the returned id with set_playback_rate / set_clip / remove, and (for video) modify/animate it like any item.

VIDEO EDITING:
- set_time_remap: { id, remapTrack: [{time, value, easing?}, …] | null } — canvas-time → SOURCE-time curve: speed ramps, freeze frames, reverse. null restores 1:1.
- speed_ramp: { id, segments: [{duration, speed}, …] } — the human way to say a remap. speed 0 freezes, negative reverses.
- match_cut: { fromItemId, toItemId, subject? (detect|bounds), label?, at?, settle?, fade?, consent? } — cut between two shots with the SUBJECT aligned across the cut (on-device detection; first use returns {needsConsent, cost} until consent: true).
- apply_track_matte: { id, matteItemId, channel? (luma|alpha|red), invert?, strength?, hideMatte?, live? } — the matte item's pixels drive the target's alpha. The classic: a headline filled with footage. live: true keeps the cut tracking an ANIMATING matte (kinetic mask reveal); otherwise it bakes once, destructively (recorded in data.filterChain for round-trip).
- stop_live_matte: { id } — stop a live matte, keep the last cut.
- remove_track_matte: { id } — take the matte off: the image goes back to its uncut pixels (its other filters re-run) and a live matte stops. Applying a matte to an image that already has one replaces it (the result says replaced); where the uncut pixels were not kept the new matte cuts the old cut, and the result says stacked. A text matte (route 'glyph') is one group around everything it masks: removing it from one item takes it off every item that shares it.

MAKE ONE LIKE THIS — a reference video's FORMAT, never its content:
- analyze_reference: { id, thumbnails? } — the uploaded reference clip (upload_video it first) → cuts (to the frame), shots (length, colours), pacing, beat, and card: the same facts as plain text. Read the card before planning.
- remake_from_reference: { texts, duration?, clear? } — builds a new piece on the last analysed reference: one card per shot, cut at its cut times, in each shot's colours, the headline popping on its beats. texts are YOUR words, one per shot. Nothing of the footage, its words or its sound is copied; the reference clip stays in the project muted. One undo step.

EXAMPLE: { action: 'upload_video', url: 'https://…/clip.mp4', scale: 0.5, timeOffset: 1 }`,
    inputSchema: {
      type: 'object',
      properties: {
        action: { type: 'string', enum: ['upload_video', 'upload_audio', 'list', 'remove', 'set_playback_rate', 'set_clip', 'split', 'add_transition', 'sequence', 'set_time_remap', 'speed_ramp', 'match_cut', 'apply_track_matte', 'stop_live_matte', 'remove_track_matte', 'analyze_reference', 'remake_from_reference'], description: "Media action" },
        ids: { type: 'array', items: { type: 'string' }, minItems: 1, description: 'sequence: the videos and images to place, in this order (item ids, media ids or names). Default: every video and image, in their current timeline order.' },
        imageSeconds: { type: 'number', exclusiveMinimum: 0, description: 'sequence: how long each image holds, in seconds.' },
        transition: { type: 'object', properties: { type: { type: 'string', enum: ['crossfade', 'dip'] }, seconds: { type: 'number', exclusiveMinimum: 0, maximum: 10 }, color: { type: 'string' } }, description: "add_transition: { type ('crossfade' default | 'dip'), seconds, color (dip) }." },
        atPlayhead: { type: 'boolean', description: 'upload_video / upload_audio: start at the current playback time (instead of timeOffset).' },
        remapTrack: { type: 'array', items: { type: 'object', properties: { time: { type: 'number' }, value: { type: 'number' }, easing: { type: 'string' } }, required: ['time', 'value'] }, description: 'set_time_remap: canvas-seconds → source-seconds curve (≥2 points). null clears the remap.' },
        segments: { type: 'array', items: { type: 'object', properties: { duration: { type: 'number' }, speed: { type: 'number' } }, required: ['duration', 'speed'] }, description: 'speed_ramp: consecutive {duration, speed} segments. speed 0 = freeze frame, negative = reverse.' },
        fromItemId: { type: 'string', description: 'match_cut: outgoing shot item id.' },
        toItemId: { type: 'string', description: 'match_cut: incoming shot item id.' },
        subject: { type: 'string', enum: ['detect', 'bounds'], description: "match_cut: subject source — 'detect' (on-device DETR, needs consent on first use) or 'bounds'." },
        label: { type: 'string', description: 'match_cut: narrow detection to one class ("person") when the biggest object is not the subject.' },
        at: { type: 'number', description: 'match_cut: cut time in seconds (default 0). split: the canvas time to cut at (required).' },
        settle: { type: 'number', description: 'match_cut: seconds to relax to natural framing (default 0.8).' },
        fade: { type: 'number', description: 'match_cut: crossfade seconds; 0 = hard cut (default 0.12).' },
        consent: { type: 'boolean', description: 'match_cut: allow the detection model download (a first run without it returns needsConsent instead of downloading silently).' },
        matteItemId: { type: 'string', description: 'apply_track_matte: the item whose pixels drive the alpha — a headline, a gradient, any raster or vector.' },
        channel: { type: 'string', enum: ['luma', 'alpha', 'red'], description: 'apply_track_matte: matte channel (default luma).' },
        invert: { type: 'boolean', description: 'apply_track_matte: invert the matte.' },
        strength: { type: 'number', description: 'apply_track_matte: 0–1.' },
        hideMatte: { type: 'boolean', description: 'apply_track_matte: hide the matte item after applying.' },
        live: { type: 'boolean', description: 'apply_track_matte: keep re-cutting as the matte moves/animates — the kinetic mask reveal. Omitted = bake once, destructively.' },
        url: { type: 'string', description: "Required for upload_video / upload_audio: an http(s) URL, a data: URL, or a PATH TO A LOCAL FILE. Remote URLs and local files are fetched/read by the server (the page may not fetch third-party hosts), so stock music and SFX links work; the HTTP status or content-type is named if one does not. Up to 48 MB." },
        id: { type: 'string', description: 'Media id — required for remove / set_playback_rate / set_clip / analyze_reference.' },
        texts: { type: 'array', items: { type: 'string' }, description: 'remake_from_reference: your words, one per shot of the reference.' },
        duration: { type: 'number', description: 'remake_from_reference: total seconds (default the reference\'s own).' },
        clear: { type: 'boolean', description: 'remake_from_reference: empty the canvas first (media survives).' },
        thumbnails: { type: 'boolean', description: 'analyze_reference: include a small image per shot (default false; token-heavy).' },
        rate: { type: 'number', description: 'Playback rate 0.25–4 — set_playback_rate.' },
        inPoint: { type: 'number', description: 'Clip in-point (media-time s) — set_clip.' },
        outPoint: { type: 'number', description: 'Clip out-point (media-time s, > inPoint) — set_clip.' },
        position: { type: 'object', properties: { x: { type: 'number' }, y: { type: 'number' } }, description: 'Canvas position — upload_video.' },
        scale: { type: 'number', description: "upload_video: a multiplier on the fit (contain by default), not on the source pixels; with fit: 'none', of the source pixels." },
        fit: { type: 'string', enum: ['contain', 'cover', 'none'], description: "upload_video: size before scale — 'contain' (default), 'cover', or 'none' (source pixels)." },
        timeOffset: { type: 'number', description: 'Timeline start offset (s) — upload_video / upload_audio; set_clip: move the clip to start here.' },
        clipInPoint: { type: 'number', description: 'Trim in-point (s) — upload_video.' },
        clipOutPoint: { type: 'number', description: 'Trim out-point (s) — upload_video.' },
        volume: { type: 'number', description: 'Volume 0–1 (default 1) — upload_audio.' },
        loop: { type: 'boolean', description: 'upload_audio: true = loop (music beds), false = play once (voice-over, stings). Pass it explicitly; the default when omitted is the studio\'s and differs between builds.' },
        muted: { type: 'boolean', description: 'Start muted — upload_audio.' },
      },
      required: ['action'],
    },
  },


  {
    name: 'pinepaper_text_style',
    annotations: {
      title: 'Text Styles (Display Titles / Variable Fonts)',
      readOnlyHint: false,
      destructiveHint: false,
      idempotentHint: false,
      openWorldHint: false,
    },
    description: `Display TEXT STYLES and variable-font axes — the stacked-layer titles a fill+stroke+shadow cannot make, and weight/width/slant as animatable properties.

ACTIONS:
- apply_style: { itemId, styleKey, palette?, variant?, content?, fontFamily?, fontSize? } — render a text item as a layered display title (offset copies, outlines, fills). The result stands where the text stood and takes over its id, name, movement and relations. Styles write in CAPITALS, except sticker, highlighter, cutout, caption and gradient. fontFamily: 'suggested' opts into the face the style was designed around (arcade wants a pixel face — a layer stack can outline any typeface but cannot pixellate one); never automatic.
- set_font_axes: { itemId, axes: { weight?, width?, slant? } } — STANDARD variable-font axes only (Canvas 2D has no font-variation-settings, so custom foundry axes are unreachable — platform limit, stated, not silent). Returns {applied, rejected}: CHECK rejected — an axis silently ignored is the failure this surface exists to prevent. All three are ordinary animatable properties: keyframe fontWeight and type breathes between weights.
- list_styles: {} — styles + palettes + axes, for pickers. Call this first; styleKey strings come from here.
- list: {} — the same as list_styles.
- cursive: { text, cursiveOptions?: { x?, y?, scale? (1), strokeColor? (dark on a light page, white on a dark one), strokeWidth? (2), nib? ('monoline' | 'broad' | {angle?, width?, contrast?, taper?}), animate? (false), duration? (2), easing? ('easeOut'), timeOffset? (0), singleStroke?, showGhost?, tension? } } → { itemId, strokes, width } — writes the words as STROKED handwriting, a path rather than a glyph. x, y is where the pen STARTS (the left end of the first letter), not the centre: to centre a word, set x to the centre minus half its width (the returned width; about 200 to 240 × scale px for nine letters). showGhost adds a faint full-word outline under the write-on; it does not move the word. animate: true writes it on by itself over duration seconds (from timeOffset), no keyframes needed; otherwise pinepaper_animate's draw-on applies to it. Unknown cursiveOptions keys are refused. It writes a to z with their accents, ß æ œ ø ł đ ð ħ ı, digits and the signs of a keyboard; a text with any other letter is refused, with the letters named.
- wrap: { itemId, maxWidth } — breaks a text item into lines no wider than maxWidth (canvas units). unwrap: { itemId } — restores the single line; wrap is not destructive.
- to_collage: { itemId, text?, collageOptions? } — rebuilds a text item as a letter collage (same vocabulary as pinepaper_create_letter_collage), under its name, with its turn and at its size. The cards stand wider than the letters did: a row that would run off the page is made smaller, and the reply says the size (collageOptions.fontSize sets your own). text defaults to the item's content.

OVER PHOTOGRAPHS, PASS A PALETTE — NEVER THE DEFAULT. Measured on a real
render of captions over photographs: highlighter, sticker, caption and badge
read correctly at the default palette. neon needs one on a dark photo. chrome,
cutout and glitch are off-brief at the default palette over any photograph —
they are designed against flat backgrounds and the default palette assumes one.
A style that is hard to read still reports success, so this is a judgement the
tool cannot make for you.

MEASURE THE WIDTH BEFORE COMMITTING TO A SIZE. glitch at 80px in a monospace
face overflows a 1920 canvas at 36 characters. Layered styles draw offset
copies, so the group is WIDER than the text — use 'wrap' first, or shorten the
line, rather than discovering it in an export.

EXAMPLE: { action: 'apply_style', itemId: 'title_1', styleKey: 'arcade', fontFamily: 'suggested' }`,
    inputSchema: {
      type: 'object',
      properties: {
        action: { type: 'string', enum: ['apply_style', 'set_font_axes', 'list_styles', 'list', 'cursive', 'wrap', 'unwrap', 'to_collage'], description: "Text style operation. 'list' is accepted as an alias for 'list_styles', because pinepaper_text_effect spells the same action 'list' and an agent moving between them guesses wrong. 'cursive' draws text as STROKED handwriting — a path, not a glyph, so draw-on animation and outline_stroke both apply. 'wrap'/'unwrap' break a text item to a width, reversibly. 'to_collage' converts an EXISTING text item into a letter collage in place." },
        text: { type: 'string', description: 'cursive: the words to write. to_collage: the text to build from, if it differs from the item.' },
        maxWidth: { type: 'number', description: 'wrap: the width to break at, in canvas units. unwrap restores the original, so this is not destructive.' },
        cursiveOptions: { type: 'object', description: "cursive: { x?, y?, scale?, strokeColor?, strokeWidth?, nib?, animate?, duration?, easing?, timeOffset?, singleStroke?, showGhost?, tension? }. animate: true writes the line on over duration seconds. nib: 'monoline' for one even line, 'broad' (or {angle, width, contrast, taper}) for thick/thin; omitted, the studio's default pen." },
        collageOptions: { type: 'object', description: 'to_collage: style, palette and the rest — same vocabulary as pinepaper_create_letter_collage.' },
        itemId: { type: 'string', description: 'Text item id — apply_style / set_font_axes.' },
        styleKey: { type: 'string', description: 'apply_style: style name from list_styles.' },
        palette: {
          anyOf: [{ type: 'string' }, { type: 'array', items: { type: 'string' } }],
          description: 'apply_style: a palette by name (list_styles), or four colours in this order: main, second (the plate of sticker and highlighter), dark, light. Or one or two: the first for the plate (for the letters, where the style has none), the second for the letters on it (or what lines them).',
        },
        variant: { type: 'number', description: 'apply_style: variation index within the style.' },
        content: { type: 'string', description: 'apply_style: replace the text while styling.' },
        fontFamily: { type: 'string', description: "apply_style: font override; 'suggested' = the face the style was designed around." },
        fontSize: { type: 'number', description: 'apply_style: font size (defaults to the item\'s).' },
        axes: { type: 'object', properties: { weight: { type: 'number' }, width: {}, slant: { type: 'number' } }, description: 'set_font_axes: weight (wght), width (wdth), slant (slnt).' },
      },
      required: ['action'],
    },
  },
  {
    name: 'pinepaper_design_medium',
    annotations: {
      title: 'Design Medium (What Makes The Marks)',
      readOnlyHint: false,
      destructiveHint: false,
      idempotentHint: false,
      openWorldHint: false,
    },
    description: `The THIRD design axis: the MEDIUM — what physically makes the marks.

Register is which design language a piece speaks; level is how well it is executed; a medium is a set of physical constraints that produce characteristic marks. All three are independent: an embroidered schematic is a technical register at a refined level in a thread medium, and no single better/worse ranking can say that.

READ THIS BEFORE PROMISING A MEDIUM. Naming a medium does not create its marks. Every medium declares a FIDELITY:
- native — the characteristic marks ARE vector geometry (vector, thread, ink, cutPaper)
- stylised — a recognisable impression; the limitation is stated on the entry (charcoal, oil)
- absent — no vertex-level expression; the tool REFUSES with the reason instead of producing flat shapes in its colours (encaustic)

Call resolve before telling a user you will render in a medium. "yes, but as an impression" is the true answer for half of them, and a flat approximation misrepresents a medium rather than approximating it.

ACTIONS:
- apply: { itemId, medium, options? } — on a PHOTO (an image item), watercolor and oil run as the watercolor / painterly image filters and report fidelity 'stylised' (an image filter, not paint simulated over geometry); other media are refused for photos, with the reason. On shapes — render an item in ANY medium the engine can make: ${Object.keys(DESIGN_MEDIA_APPLY).join(', ')}. One engine entry point; a medium this studio cannot apply is refused with the reason: pass it on. ink / charcoal (where the studio applies them) restyle a path, text, or group of them IN PLACE — same itemId, keyframes and relations kept — with a boiling hand-drawn line; raster and video exports boil, SVG/Lottie get the colour and width only. Their options: color, amplitude (px), wavelength (px), fps (boil rate, 12), seed, boil (default true), width (px, paths), keepColor. watercolor options: color, brush, water 0..1, opacity, edge 0..1 (the dark rim), angle, bleed, seed. oil (stylised): color, brush, length, density, toneRange, relief, angle, seed. cutPaper (vector: survives SVG/PDF/video): color, facet, jitter, shadow, shadowColor, shadowOpacity, shadowOffset [dx, dy], seed. The result replaces the source in the stacking order and hides it; applying again replaces; one undo step.
- ink colour: unless options.color or options.keepColor is given, ink marks are drawn in the brush default, a near-black (#16141c), whatever the item's own colour. On a dark background they disappear: pass options.color (a light ink) or options.keepColor: true (the item's own colour).
- list_media: every medium with fidelity, definition and limitation. Read it rather than assuming a fixed set — the catalogue grows (hatch and watercolor are recent additions).
- resolve: { medium } → { ok, fidelity, reason, markMaker }. ok:false with a reason is a real answer — pass it on rather than trying anyway.
- list_stitches: the thread stitches with their params.
- apply_thread: render an item in thread. Its own silhouette is the region and its own fill is the thread colour, so an existing drawing becomes stitched rather than needing to be redrawn. As with every medium that draws a new item, the result takes over the source's id, name, movement and relations; the source stays hidden under an id of its own (sourceId).
- apply_hatch: rule an item with hatching. Same deal — silhouette is the region, source is hidden, re-hatching replaces.
- list_flow_fields: the 7 fields that bend a hatch line.
- list_hatch_options: the hatch defaults.
- sdf_stroke: { points, width? (8), softness? (0.2), color?, opacity?, resolution? (2), name? } → itemId — a smooth, anti-aliased brush stroke along points ({x, y, pressure?} or [x, y, pressure?], canvas px; pressure 0..1 thins the line there), made as an image item (registered, one undo step). Runs on the CPU; a stroke too large for its bitmap budget is refused with the fix. A studio without the SDF brush refuses with the reason.

THE DIRECTION FIELD IS THE WHOLE THING. Stitches that all lie the same way are hatching; stitches that follow the form are needlepainting. Use { kind: 'radial', cx, cy } for anything that radiates (a flower, an eye), { kind: 'spine', spine: [...] } to run them along a midrib or feather shaft, { kind: 'constant', angle } when you actually want flat hatch.

STITCH CHOICE: longAndShort (default) is the shading fill — the length variance IS the blend. satin spans the shape edge to edge in one sheet, which is right for a petal or a letter stroke and wrong for a round shape. seed is texture, not direction. stem is an OUTLINE mark and leaves the interior bare — that is the stitch, not a bug.

An unknown stitch is refused rather than defaulted, and re-stitching an item REPLACES its previous stitching instead of stacking.

HATCHING STATES VALUE THROUGH LINE DENSITY, not colour. The same shape at distance 6 and at distance 3 reads as light and dark with nothing else changed — that is the whole medium, and it is why distance is the parameter to reach for rather than a lighter ink. gradient makes the density fall off across the shape, which is a shaded ramp rather than a flat tone.

The straight ruling is what a printer makes; flowField is what makes it read as DRAWN. hand is the small correlated wander of a hand-drawn line, waves for water/hair/contours, spiral for wood grain around a knot, columns for rake marks. continuous joins the whole set into one serpentine path — a pen that never leaves the paper, and one item instead of many.

Hatching needs a CLOSED outline. Text has none: convert it to glyph paths (pinepaper_text_style) and hatch the result. A group is hatched child by child, up to 40 paths; past that the result says so rather than quietly stopping.

Note that a thread field and a hatch flowField are different things and are named differently for it: 'field' steers stitches around a form, 'flowField' bends a ruling line the way a hand drifts.

EXAMPLE — a hatched shadow side, drawn rather than printed:
{ "action": "apply_hatch", "itemId": "item_3", "distance": 3, "angle": 30, "flowField": "hand", "rand": 0.2 }

EXAMPLE — a stitched leaf:
{ "action": "apply_thread", "itemId": "item_3", "stitch": "longAndShort",
  "field": { "kind": "spine", "spine": [{"x":400,"y":200},{"x":400,"y":520}] },
  "stitchLen": 26, "variance": 0.45 }`,
    inputSchema: {
      type: 'object',
      properties: {
        action: { type: 'string', enum: ['list_media', 'resolve', 'list_stitches', 'apply_thread', 'apply_hatch', 'list_flow_fields', 'list_hatch_options', 'apply', 'sdf_stroke'], description: 'Medium operation' },
        medium: { type: 'string', enum: [...DESIGN_MEDIA], description: `resolve / apply: the medium. apply works for ${Object.keys(DESIGN_MEDIA_APPLY).join(', ')}; the rest are refused by the engine with the reason. Call list_media for each one's fidelity and limitation.` },
        options: { type: 'object', description: 'apply: the medium\'s own options (see the description; color takes hex).' },
        points: { type: 'array', items: {}, description: 'sdf_stroke: [{x, y, pressure?}] or [[x, y, pressure?]] in canvas px' },
        softness: { type: 'number', description: 'sdf_stroke: edge softness 0..1 (default 0.2)' },
        opacity: { type: 'number', description: 'sdf_stroke: 0..1 (default 1)' },
        resolution: { type: 'number', description: 'sdf_stroke: bitmap px per canvas px (default 2)' },
        name: { type: 'string', description: 'sdf_stroke: item name' },
        itemId: { type: 'string', description: 'apply / apply_thread / apply_hatch: a closed path, compound path (holes kept), or a group of them (applied per path).' },
        stitch: { type: 'string', enum: [...THREAD_STITCHES], description: "apply_thread: default longAndShort. These six are the stitches the engine publishes; call 'list_stitches' for each one's description and its own parameters. An unknown name is refused rather than quietly stitched as a default fill." },
        field: { type: 'object', description: "apply_thread: { kind: 'radial'|'spine'|'constant', cx, cy, angle, spine[], across } — default radial from the shape centre. spine is a list of points, each {x, y} or [x, y], e.g. [{x:400,y:200},{x:400,y:520}]; this tool normalises [x, y] to {x, y} before the engine sees it." },
        stitchLen: { type: 'number', description: 'apply_thread: nominal stitch length px (default 18).' },
        rowGap: { type: 'number', description: 'apply_thread: row spacing px; defaults from thread width so rows abut.' },
        variance: { type: 'number', description: 'apply_thread: length jitter 0..1 (default 0.35) — the long-and-short shading.' },
        width: { type: 'number', description: 'apply_thread: thread width px (default 2).' },
        sheen: { type: 'boolean', description: 'apply_thread: highlight along each stitch (default true).' },
        color: { type: 'string', description: "apply_thread: thread colour (defaults to the item's fill)." },
        seed: { type: 'number', description: 'apply_thread: PRNG seed (default 1) — same seed stitches the same way.' },
        count: { type: 'number', description: 'apply_thread: stitch count for seed/satin.' },
        slant: { type: 'number', description: 'apply_thread: stitch slant in DEGREES — satin (default 0) and stem (default 22).' },
        overlap: { type: 'number', description: 'apply_thread: how far consecutive stem stitches overlap (default 0.4) — what makes a stem outline read as rope.' },
        stagger: { type: 'number', description: 'apply_thread: offsets alternate longAndShort rows (default 0.5) — stops stitch ends lining up into seams.' },
        gapLen: { type: 'number', description: 'apply_thread: gap between runningSeam stitches, px (default 4) — with stitchLen, the dash rhythm of a machine seam.' },
        gridSize: { type: 'number', description: 'apply_thread: crossStitch grid pitch, px (default 12) — the size of each X, and so the resolution of the fill.' },
        roughness: { type: 'number', description: 'apply_thread: hand wobble. Jitters every point of every stitch after the engine lays them, so the fill reads as sewn rather than plotted. 0 is machine-exact; reproducible for a given seed. Applied by the tool, not the engine.' },
        distance: { type: 'number', description: 'apply_hatch: line spacing px (default 6). THE VALUE CONTROL — 6 vs 3 is light vs dark.' },
        angle: { type: 'number', description: 'apply_hatch: ruling angle in DEGREES (default 45).' },
        gradient: { type: 'number', description: 'apply_hatch: 0..1 spacing growth per line (default 0, even) — a shaded ramp rather than a flat tone.' },
        rand: { type: 'number', description: 'apply_hatch: jitter as a fraction of distance (default 0) — takes the mechanical evenness off.' },
        continuous: { type: 'boolean', description: 'apply_hatch: join the lines into ONE serpentine path (default false).' },
        flowField: {
          type: 'string',
          enum: ['hand', 'curved', 'zigzag', 'waves', 'seabed', 'spiral', 'columns'],
          description: 'apply_hatch: bend each line along a flow field — what makes it read as drawn rather than printed.',
        },
        t: { type: 'number', description: 'apply_hatch: flow-field time offset — advances the field without changing the seed.' },
      },
      required: ['action'],
    },
  },
  {
    name: 'pinepaper_text_effect',
    annotations: {
      title: 'Text Effects (37 Character-Level Animations)',
      readOnlyHint: false,
      destructiveHint: true,
      idempotentHint: false,
      openWorldHint: false,
    },
    description: `Animate text CHARACTER BY CHARACTER — the terminaltexteffects vocabulary, reimplemented from source).

⚠️ THIS REPLACES THE TEXT ITEM. Unlike pinepaper_text_style (which ADOPTS the text's registry id), this EXPLODES the text into one item per character and REMOVES the original. Any relation, keyframe, or handle pointing at the source id DIES with it. Pass keepSource: true to leave the original in place. The returned \`ids\` array is your entire new handle set.

ACTIONS:
- list: {} — every effect as {key, label, definition}. Call this first; effect keys come from here.
- apply: { itemId, effect, duration?, seed?, gradient?, gradientStops?, gradientDirection?, gradientSteps?, keepSource?, options? } — explode and animate.

WHAT YOU GET: ordinary keyframe-animated items. It scrubs on the timeline, survives undo and session restore, and exports through the existing MP4 / SMIL / Lottie paths — this is not a frame-callback effect that renders on screen and vanishes from your export. Every effect ends AT REST, so \`duration\` is the settle time and the text is readable afterwards.

COLOR: by default the resting characters are painted with a GRADIENT across the text block — that is what the upstream effects do and what their reference frames show. Dark text on a light page keeps its own colour, because most of those gradients end in white. Pass gradient: true or false to decide it, or gradientStops to choose your own.

DETERMINISM: seed defaults to 1, so the same text + effect + seed animates identically every run. Vary seed for a different scatter of the same effect.

EFFECT KEYS (37): scattered, expand, spray, slice, bouncyballs, pour, slide, print, randomsequence, wipe, sweep, highlight, middleout, fireworks, blackhole, unstable, crumble, rings, swarm, orbittingvolley, overflow, decrypt, errorcorrect, matrix, binarypath, rain, burn, smoke, thunderstorm, bubbles, waves, beams, laseretch, spotlights, synthgrid, vhstape, colorshift.

EXAMPLE: { action: 'apply', itemId: 'title_1', effect: 'decrypt', duration: 3, gradientStops: ['#00ff9c', '#0066ff'] }`,
    inputSchema: {
      type: 'object',
      properties: {
        action: { type: 'string', enum: ['apply', 'list'], description: 'Text effect operation' },
        itemId: { type: 'string', description: 'apply: the text item to animate (must have non-whitespace content).' },
        effect: { type: 'string', description: "apply: effect key from 'list'." },
        duration: { type: 'number', description: 'apply: seconds for the whole effect (default 2.5); ends at rest.' },
        seed: { type: 'number', description: 'apply: PRNG seed (default 1) — same seed reproduces the animation exactly.' },
        gradient: { type: 'boolean', description: "apply: false keeps the text's authored fill. Default true (gradient across the block), except for dark text on a light page." },
        gradientStops: { type: 'array', items: { type: 'string' }, description: 'apply: hex colors overriding the effect gradient.' },
        gradientDirection: { type: 'string', enum: ['vertical', 'horizontal', 'radial', 'diagonal'], description: 'apply: gradient axis.' },
        gradientSteps: { type: 'number', description: 'apply: quantization steps in the gradient ramp.' },
        keepSource: { type: 'boolean', description: 'apply: keep the original text item — use when relations/keyframes reference its id.' },
        options: { type: 'object', description: 'apply: per-effect knobs, passed through verbatim.' },
      },
      required: ['action'],
    },
  },
  {
    name: 'pinepaper_crop_image',
    annotations: {
      title: 'Crop Image',
      readOnlyHint: false,
      destructiveHint: true,
      idempotentHint: false,
      openWorldHint: false,
    },
    description: `Crop an imported image to a rectangle — one shot, no interactive session. The replacement raster KEEPS the item's registry id (relations, animations, and connectors stay attached).

USE WHEN:
- Trimming an imported photo/screenshot to the region that matters
- Preparing an image before filters, detection, or chroma key (operations compose in any order)

NOTES:
- rect is in canvas coordinates (same space as item positions) and is clamped into the image bounds.
- For non-rectangular crops use pinepaper_apply_custom_mask (shape masks) or pinepaper_lasso (freehand).

EXAMPLE: { itemId: 'item_12', rect: { x: 340, y: 220, width: 320, height: 180 }, aspectRatio: '16:9' }`,
    inputSchema: {
      type: 'object',
      properties: {
        itemId: { type: 'string', description: 'Registry id of the raster item (or a group containing one)' },
        rect: {
          type: 'object',
          properties: {
            x: { type: 'number', description: 'Left edge (canvas coords)' },
            y: { type: 'number', description: 'Top edge (canvas coords)' },
            width: { type: 'number', description: 'Crop width' },
            height: { type: 'number', description: 'Crop height' },
          },
          required: ['x', 'y', 'width', 'height'],
          description: 'Crop rectangle in canvas coordinates',
        },
        aspectRatio: {
          type: 'string',
          enum: ['free', '1:1', '16:9', '9:16', '4:3', '3:4', '3:2', '2:3'],
          description: 'Optional aspect-ratio constraint',
        },
      },
      required: ['itemId', 'rect'],
    },
  },

  {
    name: 'pinepaper_chroma_key',
    annotations: {
      title: 'Chroma Key (Remove Background Color)',
      readOnlyHint: false,
      destructiveHint: false,
      idempotentHint: false,
      openWorldHint: false,
    },
    description: `Remove a background color from an imported image (green-screen style) — one shot, no interactive session. Pixels near the key color become transparent, with smoothed edges. The replacement raster KEEPS the item's registry id.

USE WHEN:
- Removing a green/blue screen from a photo
- Knocking out a flat background color before compositing

NOTES:
- Omit threshold/smoothing to auto-estimate from the image's color histogram.
- color accepts '#rrggbb' or a preset: green, chromaGreen, blue, chromaBlue, magenta (default: green).
- For irregular subjects on busy backgrounds use pinepaper_lasso or pinepaper_extract_object instead.

EXAMPLE: { itemId: 'item_7', color: 'green' }
EXAMPLE: { itemId: 'item_7', color: '#00b140', threshold: 60, smoothing: 12 }`,
    inputSchema: {
      type: 'object',
      properties: {
        itemId: { type: 'string', description: 'Registry id of the raster item (or a group containing one)' },
        color: { type: 'string', description: "Key color: '#rrggbb' or preset (green, chromaGreen, blue, chromaBlue, magenta). Default green." },
        threshold: { type: 'number', description: 'Color-distance threshold 0–255 for full transparency. Omit to auto-estimate.' },
        smoothing: { type: 'number', description: 'Edge-smoothing range past the threshold. Omit to auto-estimate.' },
      },
      required: ['itemId'],
    },
  },


  {
    name: 'pinepaper_shatter_image',
    annotations: {
      title: 'Shatter Image (Grid of Tiles)',
      readOnlyHint: false,
      destructiveHint: false,
      idempotentHint: false,
      openWorldHint: false,
    },
    description: `Split a raster into a GRID OF TILES — the primitive under every "photo breaks apart / assembles from pieces" effect.

Deliberately INERT: the pieces land exactly where the picture was, so the canvas looks unchanged until something animates them (per-tile keyframes, blast/scatter relations, physics bodies, staggered_with). The GROUP takes over the original's id, name, movement and relations.

Params: { itemId, pieces? (≈100; grid solves for square-ish tiles at source aspect, so 100 of a 3:2 photo → 12×8), rows?/cols? (exact grid, override pieces) }. The photo stays, hidden, under an id of its own (sourceId): a second call by the name cuts it anew, and the earlier pieces go.
Returns: { groupId (= the original id, adopted), tiles, rows, cols }

RECIPE — assemble-from-pieces: shatter with keepSource, keyframe each tile from a random offscreen position to {x:0,y:0} delta, stagger by index, then swap the source back on completion.`,
    inputSchema: {
      type: 'object',
      properties: {
        itemId: { type: 'string', description: 'The raster to shatter (or a group containing one).' },
        pieces: { type: 'number', description: 'Approximate piece count (default 100).' },
        rows: { type: 'number', description: 'Exact grid rows — overrides pieces.' },
        cols: { type: 'number', description: 'Exact grid cols — overrides pieces.' },
        keepSource: { type: 'boolean', description: 'No longer needed: the photo is always kept, hidden, for the next cut.' },
      },
      required: ['itemId'],
    },
  },
  {
    name: 'pinepaper_import_layered_character',
    annotations: {
      title: 'Import Layered Character (Decomposer Output)',
      readOnlyHint: false,
      destructiveHint: false,
      idempotentHint: false,
      openWorldHint: true,
    },
    description: `Land a DECOMPOSED character illustration as one Group of role-bound parts — eyes that blink with ZERO further wiring, a mouth to key.

Input is the output of a single-image layer decomposer (See-through — one flat anime drawing in, ~20 occlusion-inpainted layers out — or any PSD-style layer dump with the same manifest shape). The decomposition model does NOT run here: it needs a GPU and minutes per image; run it where it fits and import the folder.

Layer tags resolve to the role tokens the expresses presets read: decomposer tags (eyel / eyer, iridesl / iridesr, eyebrowl / eyebrowr, hairf, mouth, face…) and the role tokens themselves (eye_left, pupil_right…) both work, in any case and with _ or - separators, so blink works on the imported character immediately — through an 'expresses' RELATION (pinepaper_add_relation { sourceId: <groupId>, relationType: "expresses", params: { expression: "blink" } }; also wink, surprise; talk, smile and frown bend a drawn outline, which a picture has not: key the mouth's scaleY for those), which is the only thing that drives them. pinepaper_animate applies ambient motion (bounce, pulse, wobble) and cannot blink: asking it to is a silent no-op.

Params: { info — the decomposer manifest, whose parts live under info.parts (or info.tag2pinfo) as an OBJECT KEYED BY TAG, not a layers[] array: { eyel: { xyxy: [x0,y0,x1,y1], depth_median: <draw order> }, … } plus frame_size [h,w]. An array here imports nothing and reports no parts. images ({tag: PNG data URL or CORS-reachable https URL} — data URLs are the reliable path; ~20 layers of base64 is a big call, use URLs when you can), position?, scale?, name? }
A supplied image that does not land (no manifest entry, no usable xyxy) FAILS the call by name, with skipped: [...] and the groupId of what did land; layers that imported without a role are listed in unroled.
Returns: { groupId, parts, roles, rolesWired, warnings }

CHECK rolesWired: a character importing with 0 roles renders perfectly and silently refuses to animate — that number is the difference between a picture and a puppet.`,
    inputSchema: {
      type: 'object',
      properties: {
        info: { type: 'object', description: 'Decomposer manifest (See-through meta.json contents).' },
        images: { type: 'object', description: 'Layer tag → PNG data URL (or https URL, CORS permitting).' },
        position: { type: 'object', properties: { x: { type: 'number' }, y: { type: 'number' } }, description: 'Placement (default canvas center).' },
        scale: { type: 'number', description: 'Uniform scale after the frame→canvas fit.' },
        name: { type: 'string', description: 'Group name.' },
      },
      required: ['info', 'images'],
    },
  },

  {
    name: 'pinepaper_game',
    annotations: {
      title: 'Game Logic (Pathfinding / Tilemaps)',
      readOnlyHint: false,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
    description: `GAME-LOGIC primitives as pure computation: A* pathfinding and tilemap boards. Nothing here draws — the outputs plug into the surfaces that do.

ACTIONS:
- pathfind: { grid: { cols, rows, cellSize?, origin?, blocked?|obstacles? }, start, goal, diagonal? } → { path: [{x,y}], waypoints }
  start/goal are WORLD coordinates (what items have). obstacles is world rects — pass item bounds and the walls block the board. Deterministic (fixed tie-breaking): same board, same route, every time — replays hold. Diagonal never cuts corners. FEED path DIRECTLY into pinepaper_add_relation moves_along_path (params.path) or a keyframe track: that is the movement system, this is only the route.
- create_tilemap: { cols, rows, tileSize? (32), origin?, tileset? ([{id (1-based; 0=empty), solid?, name?, fill?}]), fills? ([{x0,y0,x1,y1,tileId}] tile-space rects, painted in order) } → { map, grid, collisionRects, rectCount }
  map is DATA — persist it in item.data or the project document; render tiles only if the design wants them drawn (a 60×40 board should not be 2,400 canvas items for pure logic). grid feeds pathfind unchanged. collisionRects are greedy-merged (a 60-tile wall is ONE rect) — hand them to pinepaper_physics as static bodies.

RECIPE — a playable maze: create_tilemap with wall fills → batch_create colored rects from map data where you want visuals → pathfind player→exit → moves_along_path along the result. Multiplayer sync is deliberately NOT here: it is a live client-runtime protocol (EventSync), not a canvas op.`,
    inputSchema: {
      type: 'object',
      properties: {
        action: { type: 'string', enum: ['pathfind', 'create_tilemap'], description: 'Game operation' },
        grid: { type: 'object', properties: { cols: { type: 'number' }, rows: { type: 'number' }, cellSize: { type: 'number' }, origin: { type: 'object' }, blocked: { type: 'array', items: { type: 'number' } }, obstacles: { type: 'array', items: { type: 'object' } } }, description: 'pathfind: the board.' },
        start: { type: 'object', properties: { x: { type: 'number' }, y: { type: 'number' } }, description: 'pathfind: start (world coords).' },
        goal: { type: 'object', properties: { x: { type: 'number' }, y: { type: 'number' } }, description: 'pathfind: goal (world coords).' },
        diagonal: { type: 'boolean', description: 'pathfind: 8-way movement (default true).' },
        cols: { type: 'number', description: 'create_tilemap: board width in tiles.' },
        rows: { type: 'number', description: 'create_tilemap: board height in tiles.' },
        tileSize: { type: 'number', description: 'create_tilemap: world units per tile (default 32).' },
        origin: { type: 'object', properties: { x: { type: 'number' }, y: { type: 'number' } }, description: 'create_tilemap: world position of tile (0,0).' },
        tileset: { type: 'array', items: { type: 'object' }, description: 'create_tilemap: [{id, solid?, name?, fill?}] — 1-based ids.' },
        fills: { type: 'array', items: { type: 'object' }, description: 'create_tilemap: [{x0,y0,x1,y1,tileId}] painted in order.' },
      },
      required: ['action'],
    },
  },

  {
    name: 'pinepaper_design_system',
    annotations: {
      title: 'Design System',
      readOnlyHint: false,
      destructiveHint: false,
      idempotentHint: false,
      openWorldHint: false,
    },
    description: `The design vocabulary, as data you can read — and eighteen styles that can build a scene.

TWO DIFFERENT THINGS, kept apart on purpose:

A DESIGN SYSTEM is a real, licensed, versioned product — Material Design 3, IBM Carbon, Shopify Polaris, Fluent 2, Adobe Spectrum, GitHub Primer, USWDS, GOV.UK, Shadcn/Radix, SLDS 2, Tailwind, Chakra and more. Its tokens are facts with a licence attached, in the W3C DTCG format ($value, $type, $description). Twenty-one of them are here. Where a motion curve had to be filled in because the published system does not specify one, the token is marked "pinepaper:authored" — so you can tell a vendor's curve from ours instead of treating both as equally official.

An AESTHETIC STYLE is a look: Bauhaus, Art Deco, Swiss typographic, De Stijl, vaporwave, risograph, brutalist, Memphis, claymorphism, op art, pixel art. No licence, no vendor. Thirty-three are named; eighteen can COMPOSE a scene rather than only be described, and 'list_styles' says which.

- list_systems / get_system: the licensed systems and their tokens, filterable by token type.
- list_easings: every motion curve across every system as a named easing, with its licence and whether it was authored here. Use these to make a motion match a system it has to sit beside.
- list_motion: those curves AND the duration scale sitting beside them — the other half of a motion token, published nowhere until now. A curve is a shape; a motion is a shape over a length, and matching a system's easing while inventing its timing gets only the easy half right. Durations come back in ms and in seconds, because every animation tool here takes seconds. These are the licensed SYSTEMS' motion scales: an aesthetic style carries no upstream motion data, so pair one of these with a style rather than expecting the style to name its own.
- list_styles: every style with its TOKENS — palette, background, font stacks, type sizes and any variants — derived by composing it, so they are what the generator will actually draw. Read these to hand-build in a style rather than reverse-engineering its colours.
- compose: build a titled scene in a style. Layout is decided in this server by a pure function, so 'compose' with draw:false returns the scene and the ops as DATA and draws nothing — read it before committing, the same way pinepaper_story's distill works. Element boxes are converted to the centre anchor app.create wants, and text carries its alignment, so a left-aligned headline starts at its x instead of centring on it. A style's circles are drawn as circles, a clip-path frame keeps its angled corners, a neon glow becomes a shadow, and a scanline overlay is drawn as lines. At a width/height the style was not laid out for, text can land on a shape it clears at its own default size; the result names each such pair in layoutCollisions rather than drawing it as intended.

A partial composition reports as a failure with the elements that did not create, rather than as a success with half a poster.`,
    inputSchema: {
      type: 'object',
      properties: {
        action: { type: 'string', enum: ['list_systems', 'get_system', 'list_easings', 'list_motion', 'list_styles', 'compose'], description: 'Which design-system operation.' },
        systemId: { type: 'string', description: "get_system: e.g. 'material_3', 'ibm_carbon', 'uswds'. Call list_systems for ids." },
        tokenType: { type: 'string', enum: ['dimension', 'duration', 'cubicBezier', 'color', 'fontFamily', 'fontWeight', 'number', 'shadow', 'grid'], description: 'get_system: return only tokens of this DTCG type.' },
        style: { type: 'string', description: "compose: the aesthetic style, e.g. 'bauhaus_geometric'. Call list_styles for the composable ones." },
        title: { type: 'string', description: 'compose: the headline most styles build around.' },
        subtitle: { type: 'string', description: 'compose: the supporting line.' },
        body: { type: 'string', description: 'compose: body copy, where the style has room for it.' },
        width: { type: 'number', description: 'compose: canvas width. Without width and height, compose lays out at the CURRENT canvas size, so your canvas is kept. compose sets the canvas to the size it laid out for: most styles honour the size; a few lay out at their own fixed size, and the result warns when the size was not used. canvasResized says when the canvas changed. With draw: false and no size, the scene comes back at the style\'s own default size.' },
        height: { type: 'number', description: 'compose: canvas height.' },
        variant: { type: 'string', description: "compose: a style-specific variant, e.g. art deco's 'emerald'." },
        draw: { type: 'boolean', description: 'compose: draw it (default true). false returns the scene and ops as data and draws nothing.' },
        authoredOnly: { type: 'boolean', description: 'list_easings: true for only the curves authored here, false for only what vendors publish.' },
      },
      required: ['action'],
    },
  },
  {
    name: 'pinepaper_stick',
    annotations: {
      title: 'Stick Figure Kit',
      readOnlyHint: false,
      destructiveHint: false,
      idempotentHint: false,
      openWorldHint: false,
    },
    description: `The vendored stick-figure kit — a rigged figure posed, walking, travelling, holding a prop, with a garment and hair, plus the set it stands on and among.

A different construction from pinepaper_character, which places a figure from the DESIGN GRAPH by concept ("pp:Pigeon"). This is the stick kit specifically.

TO MAKE IT ACT, not just stand: gait is how it walks and is never just walking; poses is the body over time, [{at, pose}]; sequence is a named track of those. Pass gait and travel in the SAME call to cross the frame — they share one track and two calls fight over it. A mistyped gait, pose or sequence comes back NAMED in warnings with the valid list, and the figure is still built.

action 'figure' builds the figure. action 'set' builds the floor, the wall and the objects around it, so a figure has somewhere to be. set takes kind: 'room' (floor and wall: groundY?, wall?, floor?), 'tabletop' (object, surfaceY), 'chair' (facing), 'table', 'counter', 'door', 'shelf' (items), 'window'; all take at and scale.`,
    inputSchema: {
      type: 'object',
      properties: {
        action: { type: 'string', enum: ['figure', 'set'], description: "'figure' or 'set'." },
        id: { type: 'string', description: 'Prefix for the created items.' },
        kind: { type: 'string', description: 'figure: which figure. set: room | tabletop | chair | table | counter | door | shelf | window (an unknown one is refused with the current list).' },
        at: { type: 'object', description: "{ x?, y? } — where it goes. For a figure, y is where its FEET stand, so at.y = a room's groundY stands it on the floor (travel points' y likewise); a figure in pose 'sit' is placed by its seat, so at = a chair's anchor seats it. The reply's anchor says which rule this studio used: 'feet', or 'hip' on an older studio that put the hip at y." },
        scale: { type: 'number', description: 'Size multiplier.' },
        facing: { type: 'string', enum: ['left', 'right'], description: "set: which way a CHAIR faces. A figure has none and passing it here is refused — a figure faces the way it travels." },
        pose: { type: 'string', enum: [...STICK_POSES], description: 'figure: ONE pose, held.' },
        poseAt: { type: 'number', description: 'figure: seconds at which that pose is struck.' },
        poses: {
          type: 'array',
          description: 'figure: THE BODY OVER TIME — [{at: seconds, pose: name}]. The counterpart of expressions, and the difference between a figure that acts and one that holds a single attitude while captions do the work.',
          items: { type: 'object', properties: { at: { type: 'number' }, pose: { type: 'string', enum: [...STICK_POSES] } }, required: ['at', 'pose'] },
        },
        gait: { type: 'string', enum: [...STICK_GAITS], description: 'figure: HOW it walks, and it is never just walking — trudge leans away from where it is going, sneak crouches, tiptoe raises the cadence. Pass travel in the SAME call to cross the frame; they share one track.' },
        gaitSeconds: { type: 'number', description: 'figure: how long the gait runs. Defaults to durationSeconds.' },
        gaitFrom: { type: 'number', description: 'figure: when the gait starts, in seconds.' },
        sequence: { type: 'string', enum: [...STICK_SEQUENCES], description: 'figure: a named pose track. Shorthand that resolves to beats and joins any poses you also pass.' },
        sequenceFrom: { type: 'number', description: 'figure: when the sequence starts (default 0).' },
        sequenceSeconds: { type: 'number', description: 'figure: how long it spans (default 4).' },
        expression: { type: 'string', enum: [...STICK_EXPRESSIONS], description: 'figure: one face. An unknown name costs the face, not the figure.' },
        expressions: {
          type: 'array',
          description: 'figure: faces over time — [{at: seconds, expression: name}]. Pass durationSeconds with these or the last face lasts one second.',
          items: { type: 'object', properties: { at: { type: 'number' }, expression: { type: 'string', enum: [...STICK_EXPRESSIONS] } }, required: ['at', 'expression'] },
        },
        walk: {
          anyOf: [{ type: 'boolean' }, { type: 'array', items: { type: 'object', properties: { seconds: { type: 'number' }, from: { type: 'number' } } } }],
          description: 'figure: walk cycles — true for one default cycle, or [{seconds, from}] for several. For anything other than a plain walk, use gait.',
        },
        travel: {
          type: 'array',
          description: 'figure: waypoints [{t, x, y}] carrying the figure across the scene rather than walking in place. FEWER THAN TWO IS IGNORED. Pass walk or gait in the same call or it slides without moving its legs.',
          items: { type: 'object', properties: { t: { type: 'number' }, x: { type: 'number' }, y: { type: 'number' } }, required: ['t', 'x', 'y'] },
        },
        prop: { type: 'string', enum: [...STICK_PROPS], description: 'figure: something held in hand.' },
        propSide: { type: 'string', enum: ['L', 'R'], description: "figure: which hand. 'left'/'right' are accepted and normalised." },
        garment: { type: 'string', description: 'figure: clothing colour.' },
        trouser: { type: 'string', description: 'figure: legwear colour.' },
        hair: { type: 'string', description: 'figure: hair colour. Giving one draws the hair.' },
        ink: { type: 'string', description: 'figure: line colour (near black; light when what is behind the figure is dark).' },
        skin: { type: 'string', description: 'figure: face colour (white; dark when the lines are light).' },
        withHair: { type: 'boolean', description: 'figure: draw hair at all.' },
        groundY: { type: 'number', description: 'set: the y a ROOM floor sits at.' },
        surfaceY: { type: 'number', description: 'set: the y a TABLETOP object sits on.' },
        durationSeconds: { type: 'number', description: 'figure: when the tracks end, on the same clock as expressions, poses and travel.' },
        object: { type: 'string', description: "set: the NAME of the thing to put on a surface, with kind 'tabletop'." },
        items: { type: 'number', description: 'set: how many things stand on a shelf (default 3). A COUNT, not a list.' },
        floor: { type: 'string', description: "set: the floor COLOUR, for kind 'room'." },
        wall: { type: 'string', description: "set: the wall COLOUR, for kind 'room'." },
      },
      required: ['action'],
    },
  },

  {
    name: 'pinepaper_story',
    annotations: {
      title: 'Story to Scene',
      readOnlyHint: false,
      destructiveHint: false,
      idempotentHint: false,
      openWorldHint: false,
    },
    description: `FORM — nav: 'scenes' is the VIDEO story: one scene per part on a scene chain that cuts in time (export as MP4); each part's length follows its role (hook 2.5 s, stat 3 s, section 3.5 s, quote 3 s, exit 3 s; 0.4 s transitions), and the reply carries the cut times. nav: 'panels' (the default) is the WIDGET story: tabs a viewer clicks through (export_widget_html). A video brief needs 'scenes'.

A piece of prose becomes a scene.

- distill: reduce an article to its story beats and draw NOTHING. This is the half worth having on its own — a caller can read what the distiller made of the text, edit the beats, and only then assemble. Discovering the reading by looking at a finished scene is the expensive way round.
- from_text: distill and assemble in one call, when the reading does not need checking.
- apply_spec: assemble a spec you already have, usually a distilled one you edited.
- plan_book: lay images out as pages.`,
    inputSchema: {
      type: 'object',
      properties: {
        nav: { type: 'string', enum: ['panels', 'scenes'], description: "'scenes' = the video form (a scene chain that cuts); 'panels' = the widget form (default)" },
        action: { type: 'string', enum: ['distill', 'from_text', 'apply_spec', 'plan_book'], description: 'Which story operation.' },
        text: { type: 'string', description: 'distill / from_text: the prose.' },
        spec: { type: 'object', description: 'apply_spec: the story spec, usually a distilled one you edited.' },
        images: { type: 'array', items: { anyOf: [{ type: 'string' }, { type: 'object' }] }, description: 'plan_book: images as ids or specs.' },
        options: { type: 'object', description: 'Assembly or layout options.' },
      },
      required: ['action'],
    },
  },
  {
    name: 'pinepaper_interchange',
    annotations: {
      title: 'Interchange Formats',
      readOnlyHint: false,
      destructiveHint: false,
      idempotentHint: false,
      openWorldHint: false,
    },
    description: `The formats other tools read and write — Lottie, dotLottie, GLB, BVH, PNG sequence.

pinepaper_agent_export covers the PLATFORM formats: png, svg, mp4, webm, gif, pdf, sized for Instagram or YouTube. These are the interchange ones — a Lottie an app plays, a GLB a 3D tool opens, a BVH a rig imports, a PNG sequence an editor ingests. Import is here too, because a format you can only write is half a bridge.

Three of these refuse quietly in the engine: exportGLB with no perspective objects and exportBVH with no rigging system both warn to the console and return nothing, and the production build strips the console. Over MCP there is no console to read, so the precondition is checked BEFORE the call and named — "no perspective objects to export — create one with createObject3D first" rather than an empty result and a guess.

EXPORTS ARE FILES. Each export is written to a file in the export directory and the result returns { format, filePath, bytes } instead of the data — the bytes are not inlined. An export that produced nothing is refused by name.

EXPORT:
- export_lottie: { options?: { fps?, duration? (s), includeRelations? } } → a .json Lottie file
- export_dotlottie: { options?: { fps?, duration? (s), id?, loop?, autoplay? } } → a .lottie file (the zipped Lottie plus manifest)
- export_glb: { } → a .glb file of the perspective 3D objects (createObject3D) or active World3D scene meshes (the world3d tool). Refused when neither exists.
- export_bvh: { skeletonId (required), options?: { fps? } } → a .bvh file of that skeleton's motion. Refused when nothing is rigged.
- export_png_sequence: { options?: { duration (s), fps, width?, height?, transparent? } } → a .zip of one PNG per frame. PASS duration and fps: the studio does not size the sequence to the scene, and the result's defaultsUsed says when its own default length was used. To encode the frames into an MP4 that repeats, use your own FFmpeg (the server does not provide it): ffmpeg -framerate <fps> -i frame_%05d.png -c:v libx264 -pix_fmt yuv420p -crf 18 -threads 1 out.mp4

IMPORT:
- import_lottie: { data (the Lottie JSON — an object or a JSON string), options?: { fitToCanvas?, autoPlay?, centerOnCanvas?, scale? } } → { itemId, itemIds, items, duration, bounds }; a failed import fails with the importer's errors. data is parsed as JSON, so a URL or a file path does not work; read the file and pass its contents. There is no .lottie, GLB or BVH import here: a glTF goes into a 3D world with the world3d tool's import_gltf, a BVH onto a rig with the rigging tool's import_bvh / retarget_bvh.`,
    inputSchema: {
      type: 'object',
      properties: {
        action: { type: 'string', enum: ['export_lottie', 'export_dotlottie', 'import_lottie', 'export_glb', 'export_bvh', 'export_png_sequence'], description: 'Which interchange operation.' },
        options: { type: 'object', description: "Format options passed through to the exporter. export_png_sequence: { duration (seconds), fps, width, height, transparent (keep alpha; default false fills the background) } — PASS duration and fps: the studio does not size the sequence to the scene, and without them it writes its own default length, which does not follow the scene (runs have measured 45 and 90 frames). The result's defaultsUsed says when that happened." },
        data: { anyOf: [{ type: 'string' }, { type: 'object' }], description: 'import_lottie: the Lottie JSON — object or JSON string (a URL or path is not fetched).' },
        skeletonId: { type: 'string', description: "export_bvh: which skeleton to write. A BVH is one skeleton's motion." },
      },
      required: ['action'],
    },
  },
  {
    name: 'pinepaper_sound',
    annotations: {
      title: 'Sound Synthesis & Soundtrack',
      readOnlyHint: false,
      destructiveHint: true,
      idempotentHint: false,
      openWorldHint: false,
    },
    description: `Make sounds, place them on the timeline, mix them to a file.

pinepaper_audio_beats ANALYSES audio that already exists; this MAKES audio.

- Catalogues: list_instruments, list_percussion, list_sfx. Call one before naming a drum or effect — the names are the engine's.
- Play: play_tone ('A4'), play_chord (root + kind: major, minor, maj7, dim…), play_percussion, play_sfx (beep, pop, whoosh, zap, and more: list_sfx), play_spec, play_from_text.
- Read without playing: chord_frequencies (the Hz a chord resolves to), from_text (a plain-language description — "a soft warm bell on A4" — resolved to a spec you can inspect or edit before committing), timbre_from_path.

SOUND AND DRAWING:
- create places a sound and marks it on the canvas with its wave. The mark is for the editor; visual.inPicture: true draws it in pictures and films too. Reshaping the wave does not change the sound.
- timbre_from_path reads ANY drawn path as harmonic content. A curve someone drew by hand becomes the partials of a note.

A name, note, chord or waveform the studio does not have is refused by name and that sound is not placed or played; the good cues of a sequence are. A spec key it does not read is named in warning.

A path with no length cannot be a timbre, and the engine answers a flat single-partial timbre for anything that is not one — a real answer and a refusal look identical — so the item is checked before the call and a non-path is refused by name.

THE CATALOGUE IS A STARTING SET, NOT THE LIMIT. define_instrument, define_percussion and define_sfx register a new one at runtime — a gamelan gong, a specific synth patch — and it is first-class from then on: it appears in the list_* catalogues and plays by name like any built-in.
- A melodic instrument needs a partial table, because one with no partials renders silence. Percussion and SFX may be pure noise instead, because a hat and a whoosh are.
- For a drum, pass pitch: { from, tau }. The glide is what makes a kick a kick; without it you get a beep.
- A name is one word, [a-z][a-z0-9_-], up to 32 letters. Register 'Gong' and the response returns canonicalName 'gong' — play THAT.

ARGUMENTS BY ACTION. A sound spec is { note? ('A4') | hz? | chord? + root?, instrument? (a catalogue name), waveform? ('sine' | 'square' | 'sawtooth' | 'triangle'), partials? ([{ h, amp }]), envelope? ({ attack, decay, sustain, release }), gain? (0..1), pan? (-1..1), duration? (seconds, 1 without it) }. Without a pitch it is an A4.

CATALOGUES:
- list_instruments / list_percussion / list_sfx: {} → the engine's names, built-in and defined.

PLAY — each returns { played }. When the studio returns no voice (it may have no audio output) the call fails and says so; placed sounds and render_soundtrack need no audio output:
- play_tone: { note ('A4', required), options? } — options is merged into the spec, so { duration, gain, pan, instrument, envelope, waveform } all work, and options.hz overrides the note. A top-level hz is NOT play_tone's: it belongs to define_percussion / define_sfx, and play_tone without note is refused.
- play_chord: { root ('C4'), chord? ('major' default; 'minor', 'maj7', 'dim' …), options? }
- play_percussion / play_sfx: { name (from the catalogue), options? }
- play_spec: { spec, options? } — options is merged into the spec.
- play_from_text: { text, options? } — options is merged into the resolved spec.

READ WITHOUT PLAYING:
- chord_frequencies: { root, chord?, options? } → { frequencies } (Hz)
- from_text: { text ('a soft warm bell on A4') } → { spec } to inspect or edit, then play_spec or create
- timbre_from_path: { itemId (a path with length), samples? (256) } → { timbre: { partials } }

ON THE CANVAS — a placed sound is a timeline item:
- create: { spec?, visual?: { width? (220), height? (64), position? ({ x, y }), color?, inPicture?, startTime? (s), duration? (s) } } → { itemId, placement? } — startTime / duration place it in the same call.
- sequence: { cues: [{ t (s, required), spec? | preset? (an instrument name) + note?, duration?, visual? }] } → { placed, itemIds, cues, failed? } — a whole bed in ONE call. When a cue is refused the call is an error, but the other cues are in place: send only those in failed again, or the rest is heard twice. preset is shorthand for spec: { instrument: preset, note }.
- set_placement: { itemId or name, placement: { startTime?, duration? } } (seconds; no other keys are read) → { placed }
- remove: { itemId } → { removed } · stop_all: {} → { stopped } — stops everything sounding now; placed sounds stay placed.

DEFINE (name is normalised to [a-z][a-z0-9_-]; play the returned canonicalName):
- define_instrument: { name, partials (required, ≥1), envelope?, gain? (0.8), aliases? } → { canonicalName, requestedName, normalised, listed }
- define_percussion / define_sfx: { name, partials? or noise? (0..1; one of the two is required), noiseFreq? (Hz), hz? (base Hz), pitch? ({ from (Hz), tau (s, ≤5) }), envelope?, gain?, aliases? }

RENDER:
- render_soundtrack: { duration? (s, ≤600), sampleRate? (48000), bitDepth? (16 | 32) } → a WAV FILE; the result names filePath, fileSize, placed and any dropped. Refused by name when no sound is placed.

render_soundtrack mixes every placed sound to a WAV and writes it to a file. It runs offline, with no Web Audio and no playback, so it works in a headless studio. An empty scene is refused by name rather than producing a silent file, and any sound that could not be mixed is reported as dropped — a soundtrack missing a track otherwise looks exactly like a complete one.`,
    inputSchema: {
      type: 'object',
      properties: {
        action: { type: 'string', enum: ['list_instruments', 'list_percussion', 'list_sfx', 'play_tone', 'play_chord', 'chord_frequencies', 'play_percussion', 'play_sfx', 'play_spec', 'from_text', 'play_from_text', 'create', 'sequence', 'timbre_from_path', 'set_placement', 'remove', 'stop_all', 'define_instrument', 'define_percussion', 'define_sfx', 'render_soundtrack'], description: 'Which sound operation.' },
        cues: { type: 'array', description: "sequence: every cue in ONE call — [{t, spec|preset, note?, duration?, visual?}]. Each is created and placed at its own t, so a music bed is one call rather than one per cue. Failures come back by index in failed[], because a bed where three of a hundred cues did not sound is neither a success nor a failure.", items: { type: 'object' } },
        partials: { type: 'array', items: { type: 'object' }, description: 'define_*: [{ h, amp }] — the harmonic table that IS the timbre. Required for define_instrument.' },
        envelope: { type: 'object', description: 'define_*: { attack, decay, sustain, release } — seconds, except sustain which is a level 0-1.' },
        gain: { type: 'number', description: 'define_*: output level 0-1 (0.8 instrument, 0.85 percussion, 0.65 sfx).' },
        aliases: { type: 'array', items: { type: 'string' }, description: "define_*: extra names for the same sound. An alias never shadows a real catalogue entry." },
        noise: { type: 'number', description: 'define_percussion / define_sfx: noise content 0-1. A hat and a clap are pure noise, so these kinds take partials OR noise.' },
        noiseFreq: { type: 'number', description: 'define_percussion / define_sfx: noise band centre in Hz.' },
        hz: { type: 'number', description: 'define_percussion / define_sfx: base frequency in Hz.' },
        pitch: { type: 'object', description: 'define_percussion / define_sfx: { from, tau } pitch glide. The glide IS the drum — omit it and a kick comes out a beep.' },
        duration: { type: 'number', description: 'render_soundtrack: seconds to render (options.duration also works; this wins if both are given). Without either, the studio uses the timeline length (3 s when there is none).' },
        sampleRate: { type: 'number', description: 'render_soundtrack: samples per second (default 48000).' },
        bitDepth: { type: 'number', enum: [16, 32], description: 'render_soundtrack: 16 (default) or 32-bit float.' },
        note: { type: 'string', description: "play_tone: scientific pitch, e.g. 'A4'." },
        root: { type: 'string', description: "play_chord / chord_frequencies: root note, e.g. 'C4'." },
        chord: { type: 'string', description: "play_chord / chord_frequencies: chord kind (default 'major')." },
        name: { type: 'string', description: 'play_percussion / play_sfx: the named drum or effect — list them first.' },
        text: { type: 'string', description: "from_text / play_from_text: a plain-language description. 'from_text' resolves WITHOUT playing." },
        spec: { type: 'object', description: 'play_spec / create: the sound spec, usually one from from_text or a catalogue.' },
        options: { type: 'object', description: 'Playback options for the play_* actions.' },
        itemId: { type: 'string', description: 'timbre_from_path: the path whose shape becomes the timbre. set_placement / remove: the sound item.' },
        samples: { type: 'number', description: 'timbre_from_path: points sampled along the path (default 256).' },
        placement: { type: 'object', description: 'set_placement: where and when the sound sits on the timeline.' },
        visual: { anyOf: [{ type: 'object' }, { type: 'boolean', const: false }], description: 'create: { width?, height?, position?, color?, inPicture?, startTime?, duration? }. The wave marks the sound in the editor; inPicture: true draws it in pictures and films too. false = no drawing options.' },
      },
      required: ['action'],
    },
  },
  {
    name: 'pinepaper_motion',
    annotations: {
      title: 'Group & Field Motion',
      readOnlyHint: false,
      destructiveHint: false,
      idempotentHint: false,
      openWorldHint: false,
    },
    description: `The generators' Animation knob, pointed at anything — the same motion engine every generator's own animation runs on, reachable for any group or list of items.

Two kinds, and the second is the one nothing else here can do:
- GROUP motions (driftX, driftY, swayX, swayY, rotate, pulse, wave, bounce) move the target as one.
- FIELD motions (ripple, breathe, undulate) sweep a crest THROUGH the children from an origin, with a chosen waveform — each element moves at its own moment in the cycle. That is a wave passing through a crowd, not a crowd moving together.

Call action 'list' first. It returns the engine's own catalogue — every motion, waveform and origin it will accept — so the names come from the engine rather than from an enum here that can drift away from it.

Origins apply to field motions: center, the four corners, the four edges, 'random' (every element on its own phase — a twinkle rather than a wave), and 'roam' (hopping between the corners and the centre). Pass a seed to make 'random' reproducible.

Waveform 'spike' is a narrow bump. It was called 'pulse' until the engine noticed that one word was naming both a waveform and an animation; saved scenes still carry the old spelling and it is still accepted, but 'spike' is the name.

This is not pinepaper_animate: that applies a loop preset to ONE item. This moves a group, or moves a wave through one.`,
    inputSchema: {
      type: 'object',
      properties: {
        action: { type: 'string', enum: ['list', 'apply'], description: "'list' the catalogue · 'apply' a motion." },
        itemId: { type: 'string', description: 'apply: a group or single item.' },
        itemIds: { type: 'array', items: { type: 'string' }, description: 'apply: several items, wrapped in a new group that hosts the motion. Members keep their own ids.' },
        motion: { type: 'string', description: "apply: the motion name. Call 'list' for the set the engine accepts." },
        speed: { type: 'number', description: 'apply: roughly cycles per second.' },
        intensity: { type: 'number', description: 'apply: amplitude (0.15 is the usual default elsewhere).' },
        waveform: { type: 'string', enum: ['sine', 'triangle', 'square', 'sawtooth', 'spike'], description: 'apply: the shape of one cycle.' },
        origin: { type: 'string', enum: ['center', 'topLeft', 'topRight', 'bottomLeft', 'bottomRight', 'left', 'right', 'top', 'bottom', 'random', 'roam'], description: 'apply, field motions only: where the crest sweeps from.' },
        seed: { type: 'number', description: "apply: makes a 'random' origin reproducible." },
      },
      required: ['action'],
    },
  },
  {
    name: 'pinepaper_path',
    annotations: {
      title: 'Path Operations',
      readOnlyHint: false,
      destructiveHint: true,
      idempotentHint: false,
      openWorldHint: false,
    },
    description: `Destructive path operations — the ones that REPLACE or ADD items rather than restyling them.

- boolean: unite | subtract | intersect | exclude | divide. CONSUMES its operands and leaves one result, so the input ids stop existing. The first id is the base; the rest apply to it in order. divide leaves its pieces as one item with one fill: pinepaper_group { action: "break_apart" } separates them.
- simplify: fewer segments, same shape. Higher tolerance is fewer points and a looser curve.
- outline_stroke: a stroked line becomes a FILLED SHAPE of the same width — the thing you do before exporting to a format with no stroke model, or before a boolean against a line.
- toggle_closed: open a closed path or close an open one.
- pattern: repeat an item — concentric rings, a radial ring, a grid, or a depth-wise extrude stack.
- get_geometry: read the segments back (anchor and handle coordinates).
- set_locked / unlock_all: a locked item is also unselectable and undraggable, so it cannot be grabbed by accident.

These live apart from pinepaper_modify_item on purpose: modify restyles an item and keeps its id, every action here changes what items EXIST. A boolean's operands are gone afterwards, and their relations and keyframes go with them.

The engine names each refusal — "a boolean needs at least two paths", "that path has no stroke to outline", "simplify needs a path" — and those come back verbatim rather than being reworded here.`,
    inputSchema: {
      type: 'object',
      properties: {
        action: { type: 'string', enum: ['boolean', 'simplify', 'outline_stroke', 'toggle_closed', 'pattern', 'get_geometry', 'set_locked', 'unlock_all'], description: 'Which path operation.' },
        itemId: { type: 'string', description: 'The item to operate on — every action except boolean and unlock_all.' },
        itemIds: { type: 'array', items: { type: 'string' }, description: 'boolean: at least two path ids. The first is the base.' },
        op: { type: 'string', enum: ['unite', 'subtract', 'intersect', 'exclude', 'divide'], description: 'boolean: which operation (default unite).' },
        tolerance: { type: 'number', description: 'simplify: how far the new curve may stray, in canvas units (default 2.5). outline_stroke: flattening tolerance.' },
        kind: { type: 'string', enum: ['concentric', 'radial', 'grid', 'extrude'], description: 'pattern: which repeat (default radial).' },
        pattern: {
          type: 'object',
          description: 'pattern options. Angles are DEGREES, distances px.',
          properties: {
            count: { type: 'number', description: 'How many copies (2 to 200).' },
            radius: { type: 'number', description: 'radial: distance from the original.' },
            angle: { type: 'number', description: 'radial: how much of the circle to spread over (default 360). extrude: which way the stack runs (default 45, down to the right).' },
            phase: { type: 'number', description: 'radial: where the first copy stands (0 right, 90 below).' },
            rows: { type: 'number', description: 'grid.' },
            cols: { type: 'number', description: 'grid.' },
            gapX: { type: 'number', description: 'grid: middle to middle, across.' },
            gapY: { type: 'number', description: 'grid: middle to middle, down.' },
            step: { type: 'number', description: 'concentric: size of each ring against the one before (default 1.25; below 1 goes inward), or, above 3, the gap in px. extrude: px per copy, in place of depth.' },
            depth: { type: 'number', description: 'extrude: depth of the whole stack (default 72).' },
            rotateItems: { type: 'boolean', description: 'radial: turn each copy with the circle (default true).' },
            fade: { type: 'boolean', description: 'concentric: rings fade as they grow (default true).' },
            shade: { type: 'boolean', description: 'extrude: darker with depth (default true).' },
            shadeStrength: { type: 'number', description: 'extrude: 0 to 1 (default 0.55).' },
          },
        },
        locked: { type: 'boolean', description: 'set_locked: true locks, false unlocks (default true).' },
      },
      required: ['action'],
    },
  },
  {
    name: 'pinepaper_pro_studio',
    annotations: {
      title: 'Pro Studio (technical drawing, handwriting)',
      readOnlyHint: false,
      destructiveHint: false,
      idempotentHint: false,
      openWorldHint: false,
    },
    description: `Technical pieces drawn on the canvas.

ACTIONS:
- kinematics_chart: { chart: { type: 'crank_slider' | 'planetary_gear' | 'cam_follower', …dimensions }, rect?, theme? ('drafting_paper' | 'blueprint_cyan'), title?, bindings? } → { itemId } — position, velocity and acceleration over one cycle. bindings drive 3D world nodes (crank, flywheel, pistons, rods) from the same mechanism on scene time.
- pde_panel: { width?, height? } → { itemId } — a panel of partial-differential-equation fields (heat, waves, reaction-diffusion) that evolves on scene time, so a video export shows it moving. With mode: 'eckart' (and x?, y? for its centre) it draws the Eckart-Young low-rank approximation still instead.
- handwriting: { text, handwriting?: { x?, y?, fontSize?, maxWidth?, slant? (RADIANS), letterSpacing?, lineSpacing?, cursive?, seed?, tremor?, speed?, color? } } → { itemId, strokes, totalTime } — a hand-drawn rendering of the text, drawn whole; the same seed writes the same strokes. Without x or y it is centred on the page; lines break between words at maxWidth (default: the page). A word wider than that is written smaller, unless fontSize is given: then the reply names the size that fits. Plain letters, digits and common signs only: é is written e, and what it cannot write is named in the reply.

Every drawn piece is a canvas item: move, restyle, delete, save and undo it by its itemId.`,
    inputSchema: {
      type: 'object',
      properties: {
        action: { type: 'string', enum: ['kinematics_chart', 'pde_panel', 'handwriting'] },
        mode: { type: 'string', description: "pde_panel: 'eckart' for the Eckart-Young still." },
        chart: { type: 'object', description: "kinematics_chart: { type ('crank_slider' | 'planetary_gear' | 'cam_follower'), crankRadius?, rodLength?, cylinders?, cylinderSpacing?, omega?, sampleCount?, planetCount?, orbitRadius?, baseRadius?, lift? }" },
        rect: { type: 'object', additionalProperties: false, properties: { x: { type: 'number' }, y: { type: 'number' }, width: { type: 'number' }, height: { type: 'number' } }, description: 'kinematics_chart: placement (default x 18, y 540, 520 x 156).' },
        theme: { type: 'string', enum: ['drafting_paper', 'blueprint_cyan'] },
        title: { type: 'string' },
        bindings: { type: 'object', description: 'kinematics_chart: { crankId?, flywheelId?, flywheelOffset?, pistons?, rods?, crankPins?, origin? } — 3D world node ids.' },
        width: { type: 'integer', minimum: 320, maximum: 4096, description: 'pde_panel: pixels (default 1280).' },
        height: { type: 'integer', minimum: 240, maximum: 4096, description: 'pde_panel: pixels (default 720).' },
        x: { type: 'number', description: "pde_panel with mode 'eckart': centre x." },
        y: { type: 'number', description: "pde_panel with mode 'eckart': centre y." },
        text: { type: 'string', description: 'handwriting: what to write.' },
        handwriting: { type: 'object', description: 'handwriting: { x?, y?, fontSize?, maxWidth?, slant?, letterSpacing?, lineSpacing?, cursive?, seed?, tremor?, speed?, startTime?, color? }' },
      },
      required: ['action'],
    },
  },
  {
    name: 'pinepaper_world3d',
    annotations: {
      title: '3D World (Terrain / Actors / Camera)',
      readOnlyHint: false,
      destructiveHint: true,
      idempotentHint: false,
      openWorldHint: false,
    },
    description: `A real 3D WORLD under the canvas — depth-buffered terrain, sky, sun shadows, an addressable actor stage and a directed camera. ADDITIVE: Paper.js keeps every vector item, hit-test and export path; the world composites underneath the (transparent) Paper canvas.

ACTIONS:
- create: { spec? ('forest' | 'snowMountain' | 'field' | 'jungle' | 'studio' | a full spec object), character? (true or a config: a blocky figure that can walk; none by default), control? (true: a viewer walks the character with the keyboard — arrows/WASD, Space jumps, Shift runs — when the scene plays in the studio; the editor's own shortcuts pause while it is on) } → { configurableKeys, control }
- describe: {} → the ENGINE'S OWN parameter schema — every world parameter with type, range and description. Call this before configure; the tool does not restate the schema, so it cannot drift from the engine.
- configure: { patch } — live deep-merged change to anything describe lists (colours, fog, sun, terrain amplitude/ridge, seed…). Schema-validated: a wrong key errors NAMING the right one, never a silent no-op.
- add_actor: { actorId?, x, z, height?, sprite? (a canvas item id), live? } → { actorId }. live: true re-rasterizes the item as it animates — a RIGGED character (walk cycle, expressions) PERFORMS in the world instead of standing there as a photograph of itself.
- remove_actor / list_actors / set_actor_pose: { actorId, pose: { x?, z?, angle? } } — the setter a timeline, sequencer or agent drives frame by frame.
- set_camera: { camera: { mode: 'follow' (target: an actor; a world has one with character: true or add_actor) | 'orbit' (target, radius?, speed?) | 'fixed' (eye, lookAt) } }. An orbit's target, eye and lookAt are [x, y, z] or the id of an actor, an object or a mesh.
- add_object: { object: { x, z, height?, color?, material? } } — a box (y defaults to sitting ON the terrain); the studio lights it darker than its colour: cube_field with cols 1, rows 1 shows the true one / remove_object: { objectId }
- remove_world: {} — tears the world down; the Paper canvas was always its own layer and is untouched.

UNITS: positions, sizes, ranges and radii are WORLD units (metres). rotY is RADIANS everywhere on the mesh path (pass mesh.rotYDegrees to write degrees); lathe arc is DEGREES. Colours take hex or [r, g, b] in 0..1. These act on an existing world: call create first.

MESHES — a canvas path becomes real geometry:
- extrude_path: { pathId, mesh?: { id?, depth? (1), unitsPerPixel? (0.01: canvas px → world units), upright? (stand the drawing up; default flat, a floor plan), placement? ('centered' default: centred on x/z, base at y | 'canvas'), caps?, segments?, flatness?, x?, y?, z?, rotY?, rotYDegrees?, scale?, doubleSided?, color?, metalness?, roughness?, material?, uniforms? } } → { meshId }. The path is unchanged.
- lathe_path: { pathId, mesh?: same fields, plus arc? (DEGREES, 360 = full solid); segments? = steps round the revolution } → { meshId }
- list_meshes: {} → { count, meshes } (long vertex arrays summarised to their length)
- remove_mesh: { meshId }
- set_mesh_instances: { meshId, instances: [[x, y, z, scale, rotY (RADIANS), variant], …] } — replaces the copies a mesh draws, six numbers each.
- cube_field: { cols, rows, spacing?, size? (1), height? (size), color?, x?, y?, z?, meshId?, motion? | keyframes?, loop?, spec? (the world to make when there is none, default 'field') } → { meshId, count, driver, createdWorld? }. A grid of boxes drawn as ONE instanced mesh: a pin-art board, a block city, a bar field. cols × rows is at most 10000. Pass instances in place of cols and rows to place every box yourself. It makes a world when none exists (spec names which; it is not read when a world is already there, and the reply says so). The field is centred on x, z: a large one left at the origin surrounds the camera, so place it ahead (z: -8 is in front of the default view).
- animate_mesh_instances: { meshId, motion: { y: "0.6*sin(d*1.5 - t*3)" } } or { meshId, keyframes: [{ t, instances }, …], loop? } → { mode, count }. Moves the copies on the scene clock, so the same scene exports the same frames every time. motion is one expression per channel (x, y, z, scale, rotY, variant) with variables t, i, n, col, row, cols, rows, u, v, d (distance from the field centre) and the base x, y, z, scale, rotY, variant. With neither motion nor keyframes it stops the motion and puts the base copies back. The studio refuses a bad expression naming the channel and the name it did not know.

LIGHTS — point lights, at most 8 (the ninth is refused by name):
- add_light: { light: { id?, x? (0), y? (3), z? (0), color? (hex or linear [r, g, b], may exceed 1), intensity? (6), range? (20) } } → { lightId, light }
- set_light: { lightId, light: any of the add_light fields } — moves or retunes in place.
- remove_light: { lightId } · list_lights: {} → { lights }

MATERIALS — a NAMED, SHARED surface: one edit restyles everything that names its id as material (an object: its colour and glow; a mesh of extrude_path or lathe_path: all of it).
- add_material: { material: { id?, color?, emissive?, emissiveIntensity?, metalness? (0..1), roughness? (0..1), clearcoat?, clearcoatRoughness?, sheenColor?, sheenRoughness? } } → { materialId, material }.
- set_material: { materialId, material: any of the add_material fields } · remove_material: { materialId } · list_materials: {} → { materials }

IMPORT:
- import_obj: { source (the .obj file TEXT), importOptions?: { id?, x?, y?, z?, rotY? (RADIANS), scale?, doubleSided?, uniforms?, color? ([r, g, b] 0..1; .mtl is never read) } } → { meshIds, warnings }
- import_gltf: { source (the .gltf JSON TEXT, buffers embedded), importOptions?: { id?, x?, y?, z?, rotY?, scale?, doubleSided?, uniforms?, merge? (default true) } } → { meshIds, warnings }. A URL, a data: URI or a file path is NOT fetched — the string is parsed as glTF JSON. Unsupported features come back named in warnings.
- list_mesh_clips: { meshId } → { clips } (the animation clips a skinned import carries)
- set_mesh_clip: { meshId, clip, crossfade? (seconds) }

NAVIGATION, PICKING, CAMERA:
- set_nav_target: { navTarget: '2d' | '3d' } — which layer the pointer drives · get_nav_target: {} → { navTarget }
- ground_height: { point: { x, z } (WORLD) } → { height } of the terrain there
- raycast: { origin: [x, y, z], direction: [x, y, z] (need not be normalised) } → { hit (registry id, point …) | null, missed }
- line_of_sight: { from: [x, y, z], to: [x, y, z] } → { clear }
- world_to_canvas: { point: { x, y, z? } (WORLD) } → { point: { x, y } } in canvas px; refused when the point is behind the camera
- canvas_to_ground: { point: { x, y } (CANVAS px) } → { ground } where that pixel lands on the terrain
- dolly_camera: { multiplier } (>1 away, <1 closer) → { camera }
- pan_camera: { dx, dy } (SCREEN px) → { camera }

LOOK — image-based lighting and a post-processing stack:
- set_env_map: { envMap: 'studio_softbox' | 'pro_studio_cyc' | 'warm_loft' | 'outdoor_sky' | 'neon_stage' | { preset, intensity?, rotation? (RADIANS), backdrop? (also show it as the sky) } | false } — lights every PBR surface from a procedural environment.
- set_post_fx: { postFx: { ao?, bloom?, exposure?, vignette?, dof?, focusDist?, focusRange?, ssr?, toneMapping? ('aces'|'agx'|'reinhard'|'none'), inkOutline? } | false } — merged into what is set; what you do not name stays off. Made for spec 'studio': in an open-air world any of them but a vignette alone swaps the ground for a studio floor.
- procedural_material: { materialPreset: 'brushed_metal' | 'anodized_grain' | 'carbon_fiber' | 'leatherette' | 'walnut_wood' | 'optical_engraving' | 'silk_weave' | 'water_surface' | 'pond_water' | 'lake_water' | 'liquid_metal', materialOptions? } → the bake's size and uniforms. The textures stay in the studio: on a cloth, pass simulation.proceduralMaterial with the preset name.

SIMULATIONS — each takes { simulation: {…} } and returns the studio's id and stats; positions and sizes in world units:
- add_cloth: { id?, width?, height?, cols? / rows? (or segX / segY), position? / x, y, z, orientation? ('vertical' default | 'horizontal'), mass?, color?, proceduralMaterial? (a preset name) } — a cloth patch that drapes and collides.
- add_soft_body: { id?, shape? ('box' default | 'sphere'), radius? / size?, subdivisions? (or nx, ny, nz), position? / x, y, z, mass?, color?, metalness?, roughness?, subsurface? } — a squashy volume.
- add_thermal_mesh: { id?, x?, y?, z?, material? ('aluminum' default), ambientTempK?, maxTempK?, diffusivity?, convectionCoeff?, heatSources?: [{ min, max, tempK } or { radius, tempK }], emissiveStrength?, initialTime? } — a mesh that conducts heat and glows where it is hot.
- add_gas: { id?, mode? ('particles' for parcels; default a volumetric grid), bounds? ({ min, max }), nx?, ny?, nz?, sourceBounds?, sourceTempK?, ambientTempK?, vorticity?, dissipation?, coolingRate?, colliders?, initialTime? } — a buoyant smoke or gas plume.
- add_collider: { collider: { min: [x, y, z], max: [x, y, z] } } — a solid box that rigid bodies and gas flow around.

DRAFTING:
- blueprint_overlay: { overlay: { theme?, drawFrame?, drawGrid?, showLabels?, callouts?: [{ number?, label?, sublabel?, point: [x, y, z] }], titleBlock? } } → { itemId } — numbered balloons on the canvas pointing at world points, with a title block; a canvas item like any other.

NODE CONSTRAINTS — one world node follows, copies or is bound to another, applied every frame on scene time (after physics, before the world draws, in the order added), saved with the world and restored by undo:
- add_constraint: { constraint: { node, type, target?, params? } } → { constraintId }. node and target are world node ids: an actor, object, mesh, light, group or camera.
${(['tracks_to_world', 'copies_transform_world', 'child_of_world', 'follows_path_world', 'limits_transform_world'] as const).map((t) => `  - ${t}${t === 'follows_path_world' || t === 'limits_transform_world' ? ' (no target)' : ' (needs target)'}: params ${(RELATION_PARAM_KEYS[t] ?? []).join(', ') || 'none'}`).join('\n')}
  An unknown node, a missing target or a param the rule does not declare is refused with the reason, and nothing changes.
- remove_constraint: { constraintId } · list_constraints: {} → { constraints: [{ id, type, node, target, params }] } · constraint_types: {} → { types }

PHYSICS — narrow by design: spheres and capsules under gravity colliding with terrain, objects, actors and meshes. No stacking, no joints (pinepaper_physics is the 2D world and has those).
- add_body: { body: { id?, kind? ('sphere' default | 'capsule'), position? ([x, y, z]), velocity? ([x, y, z]), radius? (0.5), height? (1.8, capsule), mass? (1), restitution? (0.3), friction? (0.6), gravityScale? (1), kinematic?, ignoreIds?, ttl? (seconds), data? } } → { bodyId, body }
- fire_projectile: { body: { id?, position?, direction? ([0, 0, -1]), speed? (40), radius? (0.15), restitution? (0), gravityScale? (0.35), ttl? (6 s), ignoreIds? (e.g. the shooter), data? } } → { id, body } — a SWEPT sphere, so it cannot tunnel through a thin wall.
- impulse: { bodyId, vector: [x, y, z] } · set_velocity: { bodyId, vector: [x, y, z] }
- step_physics: { dt (seconds) } → { contacts, removed } · remove_body: { bodyId } · list_bodies: {} → { bodies }

THREE.JS PARITY, SCALE, MULTI-PASS & PORTAL COMPOSITOR:
- Hierarchy & morphs: reparent_node { nodeId, parentId?, keepWorldTransform? } · get_node_matrix { nodeId } · get_node_position { nodeId } · set_mesh_morph_weights { meshId, weights }
- Procedural 3D & graphs: add_geometry_graph { graph } · add_material_graph { graph } · add_text3d { text3d } · add_csg { csg } · add_convex_hull { convexHull }
- Controls: enable_orbit_controls { controls? } · disable_orbit_controls · attach_transform_controls { nodeId | meshId, controls? } · detach_transform_controls · set_transform_mode { transformMode }
- Scale & XR: add_lod { id, lod? } · add_lod_level { id, nodeId | meshId, distance?, hysteresis? } · remove_lod { id } · list_lods · update_lods { cameraPos? } · enable_chunked_terrain { terrain? } · disable_chunked_terrain · chunked_terrain_status · add_instanced_mesh { id, instancedMesh? } · list_instanced_meshes · xr_status · enable_xr { enabled? }
- Multi-pass render graph & shaders: create_render_target { id, renderTarget? } · remove_render_target { id } · list_render_targets · add_render_pass / add_scene_pass / add_simulation_pass / add_bloom_pass { id, renderPass? } · remove_render_pass { id } · list_render_passes · set_render_pipeline_mode { pipelineMode: 'default'|'graph' } · register_texture { id, texture? } · remove_texture { id } · list_textures · register_shader_material { id, shaderMaterial? } · remove_shader_material { id } · list_shader_materials · add_three_mesh { id, threeMesh } · update_mesh_attribute { meshId | id, attrName, attrData }
- 2D <-> 3D portal compositor: set_portal_mask / update_portal_mask { portalMask } · remove_portal_mask · get_portal_mask · list_world_capabilities

RECIPE — a character walking through a forest: create {spec:'forest'} → import/rig a character on the canvas → add_actor {sprite: itemId, live: true} → set_camera {mode:'follow', target} → drive set_actor_pose over time (or let the built-in character control walk).`,
    inputSchema: {
      type: 'object',
      properties: {
        action: { type: 'string', enum: ['create', 'describe', 'configure', 'add_actor', 'remove_actor', 'list_actors', 'set_actor_pose', 'set_camera', 'add_object', 'remove_object', 'remove_world', 'extrude_path', 'lathe_path', 'list_meshes', 'remove_mesh', 'add_light', 'set_light', 'remove_light', 'list_lights', 'add_material', 'set_material', 'remove_material', 'list_materials', 'import_obj', 'import_gltf', 'list_mesh_clips', 'set_mesh_clip', 'set_nav_target', 'get_nav_target', 'ground_height', 'raycast', 'dolly_camera', 'pan_camera', 'world_to_canvas', 'canvas_to_ground', 'add_body', 'remove_body', 'list_bodies', 'step_physics', 'impulse', 'set_velocity', 'fire_projectile', 'line_of_sight', 'set_mesh_instances', 'cube_field', 'animate_mesh_instances', 'add_constraint', 'remove_constraint', 'list_constraints', 'constraint_types', 'set_env_map', 'set_post_fx', 'add_cloth', 'add_soft_body', 'add_thermal_mesh', 'add_gas', 'add_collider', 'blueprint_overlay', 'procedural_material', 'reparent_node', 'get_node_matrix', 'get_node_position', 'set_mesh_morph_weights', 'add_geometry_graph', 'add_material_graph', 'add_text3d', 'add_csg', 'add_convex_hull', 'enable_orbit_controls', 'disable_orbit_controls', 'attach_transform_controls', 'detach_transform_controls', 'set_transform_mode', 'add_lod', 'add_lod_level', 'remove_lod', 'list_lods', 'update_lods', 'enable_chunked_terrain', 'disable_chunked_terrain', 'chunked_terrain_status', 'add_instanced_mesh', 'list_instanced_meshes', 'xr_status', 'enable_xr', 'create_render_target', 'remove_render_target', 'list_render_targets', 'add_render_pass', 'remove_render_pass', 'list_render_passes', 'add_scene_pass', 'add_simulation_pass', 'add_bloom_pass', 'set_render_pipeline_mode', 'register_texture', 'remove_texture', 'list_textures', 'register_shader_material', 'remove_shader_material', 'list_shader_materials', 'add_three_mesh', 'update_mesh_attribute', 'set_portal_mask', 'update_portal_mask', 'remove_portal_mask', 'get_portal_mask', 'list_world_capabilities'], description: 'World operation. extrude_path/lathe_path turn a canvas path into real geometry; lights are capped at 8; a material is shared by every object referencing it; also exposes Three.js parity, LOD, ChunkedTerrain, InstancedMesh, XR, custom ShaderMaterial, multi-pass render graph, and 2D<->3D portal compositor.' },
        spec: {
          anyOf: [{ type: 'string' }, { type: 'object' }],
          description: "create: preset id ('forest'|'snowMountain'|'field'|'jungle'|'studio') or a full spec object.",
        },
        character: {
          anyOf: [{ type: 'boolean' }, { type: 'object' }],
          description: 'create: include the walkable character (boolean or config).',
        },
        control: {
          type: 'boolean',
          description: 'create: true lets a viewer walk the character with the keyboard (arrows/WASD, Space jumps, Shift runs) when the scene plays in the studio. Needs the character (not character: false).',
        },
        patch: { type: 'object', description: 'configure: partial world spec, validated against describe. Colours (env.zenith, env.horizon, env.fogColor, env.sunColor, env.ambient, env.lowColor … env.propColorB) take hex ("#03050c") or [r, g, b] in 0..1.' },
        actorId: { type: 'string', description: 'Actor id.' },
        x: { type: 'number', description: 'add_actor: world x.' },
        z: { type: 'number', description: 'add_actor: world z.' },
        height: { type: 'number', description: 'add_actor: world-unit size.' },
        sprite: { type: 'string', description: 'add_actor: canvas item id for the sprite.' },
        live: { type: 'boolean', description: 'add_actor: re-rasterize as the item animates.' },
        pose: { type: 'object', description: 'set_actor_pose: { x?, z?, angle? }.' },
        camera: { type: 'object', description: "set_camera: { mode: follow|fixed|orbit, target?, radius?, speed?, eye?, lookAt? }. follow needs an actor as target." },
        object: { type: 'object', description: 'add_object: { x, z, height?, color?, y?, material? (a shared material\'s id) }. metalness/roughness are accepted and IGNORED here — a plain object is drawn by the prop shader, which declares no such uniform. They render on the mesh path only.' },
        pathId: { type: 'string', description: 'extrude_path / lathe_path: the canvas path to turn into geometry. The path itself is unchanged.' },
        mesh: { type: 'object', description: 'extrude_path / lathe_path options: { id?, depth? (WORLD units, default 1), unitsPerPixel? (canvas px → world units, default 0.01), upright? (extrude: stand the drawing up, extruded along Z; default flat, a floor plan extruded along Y), placement? (extrude: \'centered\' default: centred on x/z, base at y; \'canvas\': the outline\'s canvas position), caps?, segments?, arc?, flatness?, x?, y?, z?, rotY?, rotYDegrees?, scale?, doubleSided?, color?, metalness?, roughness?, material? (a shared material\'s id) }. color is hex or [r,g,b] (default light grey); it becomes the shader\'s diffuse uniform. arc is DEGREES; rotY is RADIANS (fed straight to cos/sin in the shader) — pass rotYDegrees to write degrees. These names are the ones the engine records as the mesh provenance, so a captured meshProvenance.opts spreads straight back in.' },
        meshId: { type: 'string', description: 'The mesh id: remove_mesh, set_mesh_instances, animate_mesh_instances, mesh clips. On cube_field it names the new field (generated if omitted).' },
        light: { type: 'object', description: 'add_light / set_light: { id?, x?, y?, z?, color? (hex or linear [r, g, b], may exceed 1), intensity?, range? }. At most 8 point lights; the ninth is refused by name because the shader array is fixed-size.' },
        lightId: { type: 'string', description: 'set_light / remove_light: the light id.' },
        material: { type: 'object', description: 'add_material / set_material: MeshPhysicalMaterial surface (hex or [r,g,b] in 0..1). Supports id, color, emissive, emissiveIntensity, metalness, roughness, opacity, doubleSided, envMapIntensity, normalMap, normalScale, metallicRoughnessMap, aoMap, aoMapIntensity, emissiveMap, emissiveMapStrength, alphaMap, clearcoat, clearcoatRoughness, transmission, ior, thickness, attenuationColor, attenuationDistance, dispersion, iridescence, iridescenceIOR, iridescenceThickness, specularIntensity, specularColor, sheenColor, sheenRoughness, anisotropy, anisotropyRotation.' },
        materialId: { type: 'string', description: 'set_material / remove_material: the material id.' },
        constraint: { type: 'object', additionalProperties: false, required: ['node', 'type'], properties: { node: { type: 'string' }, type: { type: 'string', enum: ['tracks_to_world', 'copies_transform_world', 'child_of_world', 'follows_path_world', 'limits_transform_world'] }, target: { type: ['string', 'null'] }, params: { type: 'object' } }, description: 'add_constraint: { node, type, target?, params? }. node and target are world node ids (actor, object, mesh, light, group or camera). tracks_to_world, copies_transform_world and child_of_world need a target; follows_path_world and limits_transform_world take none.' },
        constraintId: { type: 'string', description: 'remove_constraint: the id add_constraint returned.' },
        envMap: { anyOf: [{ type: 'boolean', enum: [false] }, { type: 'string', enum: ['studio_softbox', 'pro_studio_cyc', 'warm_loft', 'outdoor_sky', 'neon_stage', 'none'] }, { type: 'object', additionalProperties: false, properties: { preset: { type: 'string', enum: ['studio_softbox', 'pro_studio_cyc', 'warm_loft', 'outdoor_sky', 'neon_stage', 'none'] }, intensity: { type: 'number', minimum: 0 }, rotation: { type: 'number', description: 'RADIANS' }, backdrop: { type: 'boolean' } } }], description: "set_env_map: a preset name, { preset, intensity, rotation (RADIANS), backdrop }, or false / 'none' to remove it." },
        postFx: { anyOf: [{ type: 'boolean', enum: [false] }, { type: 'object', additionalProperties: false, properties: { enabled: { type: 'boolean' }, ao: { type: 'number', minimum: 0 }, bloom: { type: 'number', minimum: 0 }, exposure: { type: 'number', minimum: 0 }, vignette: { type: 'number', minimum: 0 }, dof: { type: 'number', minimum: 0 }, focusDist: { type: 'number', minimum: 0 }, focusRange: { type: 'number', minimum: 0 }, ssr: { type: 'number', minimum: 0 }, toneMapping: { type: 'string', enum: ['aces', 'agx', 'reinhard', 'none'] }, inkOutline: { anyOf: [{ type: 'boolean' }, { type: 'object' }] } } }], description: 'set_post_fx: merged into the current stack; false turns it off.' },
        simulation: { type: 'object', description: 'add_cloth / add_soft_body / add_thermal_mesh / add_gas: the spec (see SIMULATIONS above).' },
        collider: { type: 'object', required: ['min', 'max'], properties: { min: { type: 'array', items: { type: 'number' }, minItems: 3, maxItems: 3 }, max: { type: 'array', items: { type: 'number' }, minItems: 3, maxItems: 3 } }, description: 'add_collider: a solid box in world units.' },
        overlay: { type: 'object', description: "blueprint_overlay: { theme? ('drafting_paper' | 'blueprint_cyan'), drawFrame?, drawGrid?, showLabels?, callouts?: [{ number?, label?, sublabel?, point: [x, y, z], radius? }], titleBlock?: { title?, subtitle?, drawingNo?, scale?, revision?, projection? }, name? }" },
        materialPreset: { type: 'string', enum: ['brushed_metal', 'anodized_grain', 'carbon_fiber', 'leatherette', 'walnut_wood', 'optical_engraving', 'silk_weave', 'water_surface', 'pond_water', 'lake_water', 'liquid_metal'], description: 'procedural_material: the surface to bake.' },
        materialOptions: { type: 'object', description: 'procedural_material: bake options, such as size and colour.' },
        source: { type: 'string', description: 'import_obj: the OBJ file TEXT. import_gltf: the .gltf JSON TEXT, buffers embedded (a URL, data: URI or path is not fetched; .glb is not supported here).' },
        importOptions: { type: 'object', description: 'import_obj / import_gltf: placement and scale options, passed through.' },
        clip: { type: 'string', description: 'set_mesh_clip: which imported animation clip a skinned mesh plays.' },
        crossfade: { type: 'number', description: 'set_mesh_clip: seconds to blend out of the previous clip (blended in LOCAL pose space).' },
        navTarget: { type: 'string', enum: ['2d', '3d'], description: "set_nav_target: which layer the pointer drives." },
        point: { type: 'object', description: 'ground_height: { x, z } in WORLD coordinates (y is read as z if z is absent). canvas_to_ground: { x, y } in canvas pixels. world_to_canvas: { x, y, z? } in world coordinates.' },
        origin: { type: 'array', items: { type: 'number' }, description: 'raycast: ray origin [x, y, z].' },
        direction: { type: 'array', items: { type: 'number' }, description: 'raycast: ray direction [x, y, z], need not be normalised.' },
        multiplier: { type: 'number', description: 'dolly_camera: >1 away, <1 closer.' },
        dx: { type: 'number', description: 'pan_camera: horizontal pan in SCREEN pixels.' },
        dy: { type: 'number', description: 'pan_camera: vertical pan in SCREEN pixels.' },
        body: { type: 'object', description: 'add_body / fire_projectile: the body spec. NARROW by design — a sphere or capsule under gravity colliding with the world. No stacking solver, no joints; pinepaper_physics is the 2D world and has those.' },
        bodyId: { type: 'string', description: 'remove_body / impulse / set_velocity: the body id.' },
        vector: { type: 'array', items: { type: 'number' }, description: 'impulse / set_velocity: [x, y, z].' },
        dt: { type: 'number', description: 'step_physics: seconds to advance. Returns contacts made and bodies removed.' },
        from: { type: 'array', items: { type: 'number' }, description: 'line_of_sight: eye point [x, y, z].' },
        to: { type: 'array', items: { type: 'number' }, description: 'line_of_sight: target point [x, y, z].' },
        instances: { type: 'array', items: { type: 'array', items: { type: 'number' } }, description: 'set_mesh_instances / cube_field: one entry per copy, six numbers — x, y, z, scale, rotY (RADIANS), variant.' },
        cols: { type: 'integer', minimum: 1, description: 'cube_field: boxes across. cols × rows is at most 10000.' },
        rows: { type: 'integer', minimum: 1, description: 'cube_field: boxes deep.' },
        spacing: { type: 'number', exclusiveMinimum: 0, description: 'cube_field: distance between box centres, world units (default size × 1.2).' },
        size: { type: 'number', exclusiveMinimum: 0, description: 'cube_field: width and depth of each box, world units (default 1). height sets how tall.' },
        color: { anyOf: [{ type: 'string' }, { type: 'array', items: { type: 'number' } }], description: 'cube_field: one colour for the field, hex or [r, g, b].' },
        y: { type: 'number', description: 'cube_field: world y of the field (omit to sit on the terrain).' },
        motion: { type: 'object', additionalProperties: { type: 'string' }, description: 'cube_field / animate_mesh_instances: an expression per channel (x, y, z, scale, rotY, variant). Variables: t, i, n, col, row, cols, rows, u, v, d and the base x, y, z, scale, rotY, variant. Example: { "y": "0.6*sin(d*1.5 - t*3)" }. Give motion OR keyframes.' },
        keyframes: { type: 'array', items: { type: 'object', properties: { t: { type: 'number', minimum: 0 }, instances: { type: 'array', items: { type: 'array', items: { type: 'number' } } } }, required: ['t', 'instances'] }, description: 'cube_field / animate_mesh_instances: whole-field poses, each with every copy.' },
        loop: { type: 'boolean', description: 'cube_field / animate_mesh_instances: repeat the keyframes.' },
        objectId: { type: 'string', description: 'remove_object: object id.' },
        id: { type: 'string', description: 'Resource id for LOD, InstancedMesh, RenderTarget, RenderPass, ScenePass, SimulationPass, BloomPass, Texture, ShaderMaterial, or ThreeMesh actions.' },
        nodeId: { type: 'string', description: 'World node id for reparent_node, get_node_matrix, get_node_position, attach_transform_controls, or add_lod_level.' },
        parentId: { type: ['string', 'null'], description: 'reparent_node: new parent node id, or null for scene root.' },
        keepWorldTransform: { type: 'boolean', description: 'reparent_node: preserve world-space transform when changing parent.' },
        weights: { type: 'array', items: { type: 'number' }, description: 'set_mesh_morph_weights: morphTargetInfluences array.' },
        graph: { type: 'object', description: 'add_geometry_graph / add_material_graph: node graph spec.' },
        text3d: { type: 'object', description: 'add_text3d: extruded 3D text spec.' },
        csg: { type: 'object', description: 'add_csg: CSG boolean spec ({ op, a, b, ... }).' },
        convexHull: { type: 'object', description: 'add_convex_hull: watertight 3D convex hull spec ({ points, ... }).' },
        controls: { type: 'object', description: 'enable_orbit_controls / attach_transform_controls options.' },
        transformMode: { type: 'string', enum: ['translate', 'rotate', 'scale'], description: 'set_transform_mode: gizmo mode.' },
        lod: { type: 'object', description: 'add_lod: LOD controller options.' },
        distance: { type: 'number', description: 'add_lod_level: camera distance threshold in world units.' },
        hysteresis: { type: 'number', description: 'add_lod_level: hysteresis margin in world units.' },
        cameraPos: { type: 'array', items: { type: 'number' }, minItems: 3, maxItems: 3, description: 'update_lods: camera position [x, y, z].' },
        terrain: { type: 'object', description: 'enable_chunked_terrain: streaming chunk terrain spec.' },
        instancedMesh: { type: 'object', description: 'add_instanced_mesh: Three.js InstancedMesh spec.' },
        enabled: { type: 'boolean', description: 'enable_xr: enable or disable WebXR support.' },
        renderTarget: { type: 'object', description: 'create_render_target: WebGLRenderTarget options.' },
        renderPass: { type: 'object', description: 'add_render_pass / add_scene_pass / add_simulation_pass / add_bloom_pass spec.' },
        pipelineMode: { type: 'string', enum: ['default', 'graph'], description: 'set_render_pipeline_mode: default or graph.' },
        texture: { type: 'object', description: 'register_texture: DataTexture or CanvasTexture spec.' },
        shaderMaterial: { type: 'object', description: 'register_shader_material: GLSL ShaderMaterial spec.' },
        threeMesh: { type: 'object', description: 'add_three_mesh: { geometry, material?, ...opts }.' },
        attrName: { type: 'string', description: 'update_mesh_attribute: vertex attribute name.' },
        attrData: { type: 'array', items: { type: 'number' }, description: 'update_mesh_attribute: flat float array.' },
        portalMask: { type: 'object', description: 'set_portal_mask / update_portal_mask: 2D <-> 3D portal compositor spec.' },
      },
      required: ['action'],
    },
  },
  {
    name: 'pinepaper_character',
    annotations: {
      title: 'Character (place and direct a figure from the graph)',
      readOnlyHint: false,
      destructiveHint: false,
      idempotentHint: false,
      openWorldHint: false,
    },
    description: `Place a CHARACTER from the design graph and DIRECT it — no geometry, no bones, no poses.

The knowledge of how a figure is built and how it moves lives in the graph; this asks for it by name and states WHAT happens. The alternative is thirty-odd exactly-right calls — create the skeleton, add each bone with the right parent and angle, create each shape, attach each to the right bone, then author poses — where one mistake anywhere leaves a broken figure.

  { concept: "pp:Character", at: { x: 470, y: 250 }, height: 300,
    beats: [ { at: 1.0, channel: "blink" },
             { at: 1.8, channel: "say", until: 4.2 },
             { at: 5.0, channel: "headTurn", value: -0.8 } ] }

CHANNELS ARE DECLARED BY THE CONCEPT, not by you: a beat that names another is refused with the ones it has. Four kinds exist:
- transform: one part deformed with an attack, a hold and a release — a blink is the eyes flattening in scaleY and easing back. This is what gives a gesture a MIDDLE; a swap between two drawings has only two ends and reads as flashing.
- cycle: a repeating throw that runs for as long as you ask — a pigeon's head bob, a tail flick. Amplitude is a fraction of the part, so it means the same at any size.
- shift: every part moved together, for a turn a flat drawing cannot rotate into.
- alternate / speak: swaps between drawn states, for shapes that genuinely differ rather than deform.

BEATS ARE INSTANTS OR SPANS. \`at\` is when it happens; \`until\` is how long for a channel that occupies time. \`value\` is how far, for channels that take a magnitude.

WHAT YOU GET BACK: the items and keyframe tracks the beats compile to. They are ordinary scene items afterwards — modify, animate and relate them like anything else.

DRAWINGS: pp:Character (a HEAD, no body), pp:Bird, pp:Pigeon, pp:Tree, pp:Cloud, pp:Room, pp:Building, pp:House, pp:Vehicle, pp:Bus, pp:Sailboat, pp:Lighthouse. A whole person: pinepaper_original_character.

WALKING, POSES, ACTIONS: a concept character moves through its channels and has no skeleton, so a walk, a pose or a rigging call acts on nothing (and the reply says so). For a figure that walks, poses and acts, make it with pinepaper_original_character, which is rigged.

NOT LIP SYNC. \`say\` with \`until\` opens and closes the mouth three to four times a second for the length of the line. With the word timings of a voice track pass \`timings\`: each entry is one opening.`,
    inputSchema: {
      type: 'object',
      properties: {
        concept: {
          type: 'string',
          description: 'Concept id from the design graph, e.g. "pp:Character" or "pp:Pigeon". Its parts, rig and channels come with it.',
        },
        at: {
          type: 'object',
          properties: {
            x: { type: 'number', description: 'X of the figure\'s centre' },
            y: { type: 'number', description: 'Y of the figure\'s centre' },
          },
          description: 'Where the figure stands.',
        },
        height: { type: 'number', description: 'Drawn height in pixels. Every amplitude in the graph is a fraction, so the performance scales with it.' },
        position: { type: 'object', description: 'Where the figure stands — a synonym for `at`, because the rest of this surface says position. `at` wins if both are sent.' },
        scale: { type: 'number', description: 'Size as a multiplier of the 300px default, for callers who think in scale rather than pixels. `height` wins if both are sent.' },
        palette: { type: 'object', description: "The drawing's own colours by role: pp:Character has skin, hair, ink; pp:Bird body, breast, wing, beak, foot; pp:Bus paint, glass, tyre, trim. An unknown name is said in notes, with the names there are." },
        ink: { type: 'string', description: 'Ink colour for the stroked copies that make the figure read as drawn rather than filled. Overrides the style\'s own.' },
        id: { type: 'string', description: 'Prefix for the created items (default: the concept name).' },
        style: { type: 'string', description: 'Style id for the depiction (default: the concept\'s own).' },
        variant: { type: 'string', description: 'Depiction variant (default: "default").' },
        durationSeconds: { type: 'number', description: 'Length of the piece, so every track spans it. A track that starts late leaves the figure invisible until it does.' },
        beats: {
          type: 'array',
          description: 'What happens, in order. Channels the concept does not declare are ignored rather than approximated.',
          items: {
            type: 'object',
            properties: {
              at: { type: 'number', description: 'When, in seconds' },
              channel: { type: 'string', description: 'A channel the concept declares — blink, say, headTurn, bob, tailFlick…' },
              until: { type: 'number', description: 'For a channel that occupies a span rather than an instant' },
              value: { type: 'number', description: 'How far, for a channel that takes a magnitude' },
            },
            required: ['at', 'channel'],
          },
        },
        timings: {
          type: 'array',
          description: 'Optional word or syllable timings from a voice track. Each entry drives one mouth opening, which is what turns the shape of speech into lip sync.',
          items: {
            type: 'object',
            properties: {
              at: { type: 'number', description: 'Start, in seconds' },
              until: { type: 'number', description: 'End, in seconds' },
            },
            required: ['at'],
          },
        },
      },
      required: ['concept'],
    },
  },
  {
    name: 'pinepaper_rigging',
    annotations: {
      title: 'Rigging (Skeleton / Bones / IK / Poses)',
      readOnlyHint: false,
      destructiveHint: false,
      idempotentHint: false,
      openWorldHint: false,
    },
    description: `Rig and animate with SKELETONS — bones, IK chains, and pose keyframes (the studio's RiggingSystem). Build a skeleton, attach canvas items to bones, then drive it with poses. Includes the "breakdown-pose" controls that turn robotic pose-to-pose into believable motion.

WORKFLOW: create_skeleton → add_bone (×N, parent them into a hierarchy) → attach_item (bind shapes to bones) → optionally create_ik_chain → animate with add_pose_keyframe (or save_pose then reference it).

POSE MOTION — build a performance out of saved poses:
- START HERE on a rig you did not build yourself: list_bones gives the ids an inline pose needs ({ boneId: angleDeg }) and each bone's current angle as angleDeg, and list_pose_libraries + load_pose_library give a fresh rig a stock walk/run/jump set to work with. A newly rigged character has ZERO saved poses, so without one of these there is nothing to sequence.
- save_pose / list_poses / load_pose / interpolate_poses: the pose library. A pose is a snapshot of bone angles; everything below is a graph over these.
- play_pose_sequence: one clip — { skeletonId, sequence: [{ t (seconds), pose (a saved pose id) | angles ({ boneId: angleDeg }), ease? }], loop? }. Angles are DEGREES, relative to the parent bone, as in add_pose_keyframe. ONE sequence per skeleton — starting another replaces it.
- stitch_poses: join CLIPS into one continuous performance (walk ×3 → jump → land → idle) and install it as a single sequence. This is how you get a transition rather than a cut.
  · A cyclic clip (loop: true) is entered at the phase CLOSEST to where the previous clip ended, so the legs do not teleport mid-stride. matchPhase: false to disable.
  · Every seam reports 'residual' — the angular mismatch, in degrees, that the blend could not remove. Near zero is a real match; a large number means the blend is HIDING a cut. Read it.
  · plan: true returns the seams without touching the skeleton, so you can check the joins first.
- move_root: a deterministic locomotion track, keyed in SCENE SECONDS on the same clock as the pose sequence. Without it a walk cycle is a march on the spot; with a last keyframe shorter than the performance, the figure arrives early and stands there.
- auto_walk / auto_breath / auto_idle / auto_jump: one-call procedural layers. breath and idle find their bones BY NAME (spine/chest/body, head/hip/spine) and refuse with that list if the rig uses other names.
- bake_animation: { skeletonId, options?: { duration? (2), fps? (30), detach? (true), write? (true) } } → { written, keyframes, detached, wrote } — freeze the whole rig into plain item keyframes for export. Needs items ATTACHED to bones. It DETACHES the items (the bones stop driving them, so the keyframes are what plays); pass options.detach:false to keep the rig driving.
- add_secondary_motion: spring chains for tails, hair, cloth. skin_path: per-vertex deformation of a curved path.

ACTIONS:
- create_skeleton: { name?, rootPosition? } → { skeletonId }
- add_bone: { skeletonId, name?, parentBoneId? (omit for root), length? (80), angle? (deg), flexibility? (0 rigid…1), segments? } → { boneId }
- attach_item: { skeletonId, boneId, itemId, attachPoint? (0 joint…1 tip, 0.5) }
- create_ik_chain: { skeletonId, boneIds[] (≥2, ordered), solverType? (fabrik|two_bone|ccd), iterations?, tolerance?, strength?, poleVector? } → { chainId }
- add_pose_keyframe: { skeletonId, time (s), pose (a saved pose id OR a { boneId: angleDeg } map), easing?, and BREAKDOWN controls: favor? (−1..1 spacing bias), breakdown? (flag), curve? ([x1,y1,x2,y2] cubic-bezier ease, overrides easing), boneOffsets? ({ boneId: 0..0.95 lag } for overlap/follow-through), movingHold? (drift a held pose toward the next key), holdDrift? }
- set_target_path: { skeletonId, chainId, waypoints[] ({x,y,out?,in?} bezier tangents), duration?, loop? } — the IK effector travels an ARC, not a straight line
- save_pose: { skeletonId, name? } → { poseId } (snapshot current bone angles)
- save_shape_key: { skeletonId, name? } → { shapeKeyId } (per-item visual delta for facial-style blends)
- import_bvh: { bvhText, view? (side|front), fps? (15; 0 = every frame), height? (320px), rootPosition?, name? } → { skeletonId, poses, duration, warnings } — build a NEW rig from a BVH mocap clip (CMU / Mixamo), stick figure included. It plays from 0 s, once, and travels (stop_root_track: on the spot).
- retarget_bvh: { bvhText, skeletonId, fps?, name? } → { skeletonId, matched, unmatchedSource, unmatchedTarget, poses, duration } — drive an EXISTING rig with a BVH clip, bones matched by name; plays from 0 s, once. CHECK matched/unmatched in the result: a retarget that matched 2 of 15 bones "succeeds" and looks broken.
- import_spine: { spineJson, rootPosition?, name? } → { skeletonId, bones, placeholders, animations, warnings } — import a Spine editor JSON export (bones, poses, attachment placeholders); its first animation plays.
- list_skeletons: {} → { skeletons: [{ id, name, boneCount, rootBoneId, hasIK, hasPhysics }], count } — needs no skeletonId; the place to find one on a rig you did not build.
- stop_pose_sequence: { skeletonId } — stops the playing pose sequence; joints go back to their poses / rest. Refused (a no-op, not a fault) when nothing was playing.
- apply_pose_transition: { skeletonId, transitionName, poseIdMap? ({ transitionPoseName: savedPoseId }) } — plays a named stock transition (walk, run, flap …; list_pose_libraries returns the names). It plays poses BY NAME, so load_pose_library first; poseIdMap is built from list_poses by name when omitted.
- stop_root_track: { skeletonId } — stops a move_root locomotion track; the figure stays where it is. Refused (a no-op) when no track was running.
- set_ik_target: { skeletonId, chainId, targetItemId } — bind an IK chain target to a canvas item (id or name).
- apply_bone_angles: { skeletonId, boneAngles ({ boneIdOrName: angleDeg }) } — apply relative bone angles immediately in degrees.
- apply_rig_preset: { preset, name?, rootPosition? (the hip), options? } → { skeletonId, bones, boneMap } — build a preset skeleton (humanoid, quadruped, bird, fish).
- render_limbs: { skeletonId, style? } → { count, sockets } — auto-render tapered capsules, torso, head, headband/sash, and named tip sockets directly from solved FK.
- set_ground_plane: { skeletonId, groundY, footBones?, footRadius?, mode? } — clamp/pin feet to a floor y.
- plants_on: { skeletonId, shinBoneId, targetItemId, options? } — two-bone IK foot plant.
- reaches_for: { skeletonId, endBoneId, targetItemId, options? } — two-bone IK reach.
- list_shape_keys: { skeletonId } → { shapeKeys: [{ id, name }], count }
- load_shape_key: { skeletonId, shapeKeyId, weight? (0..1, default 1) } — blends the attached items toward a shape key saved with save_shape_key.

BREAKDOWN POSES: a breakdown keyframe shapes the ARC + SPACING between key poses (favor biases spacing; boneOffsets lag bones so a tip drags its root — follow-through; movingHold keeps a hold alive). This is the difference between mechanical and lifelike motion.`,
    inputSchema: {
      type: 'object',
      properties: {
        action: { type: 'string', enum: ['create_skeleton', 'add_bone', 'attach_item', 'create_ik_chain', 'set_ik_target', 'add_pose_keyframe', 'apply_bone_angles', 'apply_rig_preset', 'render_limbs', 'set_ground_plane', 'plants_on', 'reaches_for', 'set_target_path', 'save_pose', 'save_shape_key', 'import_bvh', 'retarget_bvh', 'import_spine', 'list_skeletons', 'list_bones', 'list_pose_libraries', 'load_pose_library', 'list_poses', 'load_pose', 'interpolate_poses', 'play_pose_sequence', 'stop_pose_sequence', 'stitch_poses', 'apply_pose_transition', 'auto_walk', 'auto_breath', 'auto_idle', 'auto_jump', 'move_root', 'stop_root_track', 'add_secondary_motion', 'skin_path', 'bake_animation', 'list_shape_keys', 'load_shape_key'], description: 'Rigging operation' },
        bvhText: { type: 'string', description: 'import_bvh / retarget_bvh: the .bvh file contents.' },
        spineJson: { type: 'string', description: 'import_spine: the Spine JSON export, as a string.' },
        view: { type: 'string', enum: ['side', 'front'], description: 'import_bvh: 3D→2D projection plane. CMU walks read best from the side (default).' },
        fps: { type: 'number', description: 'import_bvh / retarget_bvh: pose sampling rate (default 15; 0 keeps every frame).' },
        height: { type: 'number', description: 'import_bvh: skeleton height on canvas, px (default 320).' },
        skeletonId: { type: 'string', description: 'Skeleton id — every action except create_skeleton.' },
        boneId: { type: 'string', description: 'Bone id — attach_item.' },
        itemId: { type: 'string', description: 'Canvas item id — attach_item.' },
        chainId: { type: 'string', description: 'IK chain id — set_target_path.' },
        name: { type: 'string', description: 'Name — create_skeleton / add_bone / create_ik_chain / save_pose / save_shape_key.' },
        poseId: { type: 'string', description: 'Saved pose id — load_pose.' },
        libraryName: { type: 'string', description: 'Stock pose set — load_pose_library. list_pose_libraries for the names.' },
        boneMap: { type: 'object', description: 'Bone NAME → bone id — load_pose_library. Omit to build it from list_bones.' },
        poseIdA: { type: 'string', description: 'First pose — interpolate_poses.' },
        poseIdB: { type: 'string', description: 'Second pose — interpolate_poses.' },
        t: { type: 'number', description: 'Blend 0=A … 1=B — interpolate_poses.' },
        sequence: { type: 'array', items: { type: 'object' }, description: 'Pose keys [{ t, pose | angles, ease }] — play_pose_sequence. t is seconds; pose is a saved pose id; angles is { boneId: angleDeg }, in degrees.' },
        clips: { type: 'array', items: { type: 'object' }, description: 'Clips in order for stitch_poses: [{ keys | poses, duration, repeat, loop, blend, matchPhase }]. A clip key names a SAVED pose id or an inline { boneId: angleDeg } map.' },
        blend: { type: 'number', description: 'Seam overlap in seconds (default 0.25) — stitch_poses.' },
        blendSteps: { type: 'number', description: 'Keys emitted across a seam (default 6) — stitch_poses.' },
        matchPhase: { type: 'boolean', description: 'Enter a cyclic clip at the phase closest to where the last one ended (default true) — stitch_poses.' },
        plan: { type: 'boolean', description: 'stitch_poses: return the seams WITHOUT installing the result.' },
        transitionName: { type: 'string', description: 'Named transition — apply_pose_transition.' },
        poseIdMap: { type: 'object', description: 'Transition pose name → saved pose id — apply_pose_transition.' },
        boneNames: { type: 'array', items: { type: 'string' }, description: 'Ordered bone names for a spring chain — add_secondary_motion.' },
        keyframes: { type: 'array', items: { type: 'object' }, description: 'World root positions [{ t, x, y, ease }] — move_root. `t` is SCENE SECONDS on the same clock as the pose sequence, not a 0..1 fraction: match the last keyframe to the performance duration or the figure arrives early and stands still for the rest.' },
        shapeKeyId: { type: 'string', description: 'Saved shape key id — load_shape_key.' },
        weight: { type: 'number', description: 'Shape key weight (default 1) — load_shape_key.' },
        options: { type: 'object', description: 'Pass-through options — auto_* / bake_animation / move_root / skin_path / play_pose_sequence.' },
        rootPosition: { type: 'object', properties: { x: { type: 'number' }, y: { type: 'number' } }, description: 'Skeleton root position — create_skeleton, apply_rig_preset, import_bvh, import_spine.' },
        parentBoneId: { type: 'string', description: 'Parent bone id (omit for root) — add_bone.' },
        length: { type: 'number', description: 'Bone length px (default 80) — add_bone.' },
        angle: { type: 'number', description: 'Bone rest angle deg — add_bone.' },
        flexibility: { type: 'number', description: '0 rigid…1 flexible — add_bone.' },
        segments: { type: 'number', description: 'Curve segments (0 auto) — add_bone.' },
        attachPoint: { type: 'number', description: 'Along-bone 0 joint…1 tip (0.5) — attach_item.' },
        offset: { type: 'array', items: { type: 'number' }, minItems: 2, maxItems: 2, description: 'Local [dx, dy] offset from bone point — attach_item.' },
        inheritRotation: { type: 'boolean', description: 'Inherit bone delta rotation (default true) — attach_item.' },
        targetItemId: { type: 'string', description: 'Target item id or name — set_ik_target.' },
        preset: { type: 'string', description: 'Rig preset name — apply_rig_preset.' },
        boneAngles: { type: 'object', additionalProperties: { type: 'number' }, description: '{ boneIdOrName: angleDeg } — apply_bone_angles.' },
        style: { type: 'object', description: 'Style — render_limbs.' },
        groundY: { type: 'number', description: 'Floor y — set_ground_plane.' },
        footBones: { type: 'array', items: { type: 'string' }, description: 'Foot bone names — set_ground_plane.' },
        footRadius: { type: 'number', description: 'Foot radius px — set_ground_plane.' },
        shinBoneId: { type: 'string', description: 'Shin bone — plants_on.' },
        endBoneId: { type: 'string', description: 'End bone — reaches_for.' },
        boneScales: { type: 'object', additionalProperties: { type: 'number' }, description: 'Per-bone length scales.' },
        mode: { type: 'string', description: 'clamp | pin — set_ground_plane.' },
        side: { type: 'number', description: '-1 L | 0 | +1 R — add_bone.' },
        socketOffset: { type: 'number', description: 'Lateral socket offset px — add_bone.' },
        boneIds: { type: 'array', items: { type: 'string' }, description: 'Ordered bone ids (≥2) — create_ik_chain.' },
        solverType: { type: 'string', enum: ['fabrik', 'two_bone', 'ccd'], description: 'IK solver (fabrik) — create_ik_chain.' },
        iterations: { type: 'number', description: 'Solver iterations (10) — create_ik_chain.' },
        tolerance: { type: 'number', description: 'Solver tolerance px (0.5) — create_ik_chain.' },
        strength: { type: 'number', description: 'Chain strength 0..1 (1) — create_ik_chain.' },
        poleVector: { type: 'object', properties: { x: { type: 'number' }, y: { type: 'number' } }, description: 'Pole vector hint — create_ik_chain.' },
        time: { type: 'number', description: 'Keyframe time s — add_pose_keyframe.' },
        pose: {
          anyOf: [{ type: 'string' }, { type: 'object', additionalProperties: { type: 'number' } }],
          description: 'Saved pose id (string) OR { boneId: angleDeg } map — add_pose_keyframe.',
        },
        easing: { type: 'string', description: 'Named easing (linear) — add_pose_keyframe.' },
        favor: { type: 'number', description: 'Breakdown spacing bias −1..1 — add_pose_keyframe.' },
        breakdown: { type: 'boolean', description: 'Mark as breakdown pose — add_pose_keyframe.' },
        curve: { type: 'array', items: { type: 'number' }, description: 'Cubic-bezier ease [x1,y1,x2,y2] — add_pose_keyframe.' },
        boneOffsets: { type: 'object', description: 'Per-bone lag { boneId: 0..0.95 } — add_pose_keyframe.' },
        movingHold: { type: 'boolean', description: 'Drift a held pose toward the next key — add_pose_keyframe.' },
        holdDrift: { type: 'number', description: 'Moving-hold drift fraction (0.06) — add_pose_keyframe.' },
        waypoints: { type: 'array', items: { type: 'object' }, description: 'IK path [{x,y,out?,in?}] — set_target_path.' },
        duration: { type: 'number', description: 'Path duration s (1) — set_target_path.' },
        loop: { type: 'boolean', description: 'Cycle the path — set_target_path.' },
      },
      required: ['action'],
    },
  },

  {
    name: 'pinepaper_instantiate_ontology',
    annotations: {
      title: 'Instantiate Ontology → Scene',
      readOnlyHint: false,
      destructiveHint: false,
      idempotentHint: false,
      openWorldHint: false,
    },
    description: `Compile a design ONTOLOGY (a pp:-namespaced JSON-LD graph of typed nodes + structural edges) into a real scene — the reverse of scene→graph extraction. "Author the graph, get the design."

Give it typed nodes (pp:Circle, pp:Text, …) and STRUCTURAL edges (pp:onTopOf, pp:below, pp:beside, pp:inside, pp:centeredOn, pp:alignedWith, or their runtime names on_top_of/…). The compiler:
- With placement: 'authored' (default), explicit node coordinates are preserved. With placement: 'derived', only ROOT nodes (never the source of a structural relation) are placed at absolute coordinates, tiling connected components across the canvas, and every other node is positioned AT RUNTIME by its relations — move a root and its dependents follow.
- Emits app.create + app.addRelation for the whole graph in one call, returns { itemIds, diagnostics, errors }.

Accepts the DesignGraph.toJsonLd shape (pp:nodes / pp:edges), a plain { nodes, edges }, or nodes carrying inline pp: relation properties. Unknown @types fall back to a rectangle with a diagnostic (compilation never hard-fails).

USE WHEN: you have a structured description of a composition (a graph) and want it built as a live, relation-driven scene rather than placing each item by hand.

A node takes its look the plain way too: color, strokeColor, strokeWidth, opacity, radius, content, fontSize, fontFamily, keyframes …; a key nothing reads is named in the reply.

EXAMPLE doc: { "nodes": [ {"id":"bar","type":"pp:Rectangle","width":300,"height":40,"color":"#1d4ed8"}, {"id":"glass","type":"pp:Circle","width":60,"height":60} ], "edges": [ {"type":"on_top_of","source":"glass","target":"bar","params":{"gap":2}} ] } → bar is placed; glass rides on top of it.`,
    inputSchema: {
      type: 'object',
      properties: {
        doc: {
          type: 'object',
          description: 'The design graph: pp:nodes / pp:edges, or { nodes, edges }, or nodes with inline pp: relation properties.',
        },
        canvas: {
          type: 'object',
          properties: {
            width: { type: 'number' },
            height: { type: 'number' },
          },
          description: 'Canvas size to lay out for (default: the live canvas). The result returns registry itemIds, the document ids as docIds, and idMap pairing them.',
        },
        defaultGeometry: {
          type: 'object',
          description: 'Per-type default { width, height } overrides, e.g. { "text": { "width": 300, "height": 60 } }.',
        },
        placement: {
          type: 'string',
          enum: ['authored', 'derived'],
          description: "'authored' (default) keeps explicit node coordinates; 'derived' drops non-root coordinates so structural relations place them.",
        },
      },
      required: ['doc'],
    },
  },

  {
    name: 'pinepaper_lint_scene',
    annotations: {
      title: 'Lint Scene (Relational Density)',
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
    description: `Audit the LIVE scene's relational structure — read-only, nothing is changed. Answers "is this scene composed with relations, or just a pile of absolutely-positioned items?" and proposes fixes.

RETURNS:
- relations: every relation bound — [{ from, fromName?, to, type, params }], the first 200 (relationCount says how many when there are more). Relations bound by a name pattern ("dot-*") are listed once per group in edit.groups instead (groupedRelations counts them). Use it to find the relation to change, then a batch relation op with update: true.
- customRelations: each pinepaper_register_custom_relation definition the scene uses (name, params; computeFunction / applyFunction with withSource: true). registeredUnused names any registered that no relation uses.
- edit: the exact ops that change this scene (per relation, per group with add / remove member ops; per custom motion with withSource: true, since the call that redefines one needs its source). With only: 'edit' the reply is just this section.
- density: { itemCount, relationalItemCount, relationalDensity (0..1 — fraction of items touching the relation graph), edgeCount, componentCount }. A low relationalDensity means items are placed by hardcoded coordinates and won't hold together if something moves.
- layout: whether the words fit, looked at over the whole scene without exporting: { checked, texts, violations: [{ code, itemId, px per side, time, message }], pastEdge, smallestText }. TEXT_PAST_PAGE and TEXT_PAST_BOX are mistakes to fix; CLOSE_TO_EDGE and SMALL_TEXT may be meant. An empty violations list means it all fits.
- suggestions: structural relations for unrelated item pairs that ALREADY sit in a structural configuration — [{ from, to, type (on_top_of/below/beside/inside/centered_on/aligned_with), params, confidence }], ranked by confidence. Apply the good ones with pinepaper_add_relation to make the layout robust.

USE WHEN:
- After building a scene, to check it's relation-driven rather than coordinate-driven
- To discover which items SHOULD be related (labels on shapes, a badge on a card, stacked elements) but aren't
- Before export, as a composition-quality gate

PARAMS: { eps? (bounds-match tolerance px, default 4), cap? (max suggestions, default 20), only? ('edit'), withSource? (custom relation source, default false) }`,
    inputSchema: {
      type: 'object',
      properties: {
        eps: { type: 'number', description: 'Bounds-match tolerance in px for structural-configuration detection (default 4).' },
        cap: { type: 'number', description: 'Max suggestions to return, ranked by confidence (default 20).' },
        only: { type: 'string', enum: ['edit'], description: "'edit': return only the edit section (the ops that change this scene)." },
        withSource: { type: 'boolean', description: "Include each custom relation's computeFunction / applyFunction source (default false)." },
      },
    },
  },

  // ---------------------------------------------------------------------------
  // LAYER 2 — RULES: RELATION TOOLS (KEY FOR ANIMATION)
  // ---------------------------------------------------------------------------
  {
    name: 'pinepaper_add_relation',
    annotations: {
      title: 'Add Relation',
      readOnlyHint: false,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
    description: `Create a behavior relationship between two items. Relations are the PRIMARY way to add animation in PinePaper - they describe HOW items should behave relative to each other.

MOVES_ALONG_PATH — ride a path (a hand tracing a stroke, a car on a road):
- sourceId: the item that moves. The path comes from ONE of: targetId (or params.pathId) naming a PATH ITEM, sampled into points for you; params.path as points [[x, y], …]; or params.equation.
- params.duration: seconds for one traversal (or pass speed directly, 1 ≈ 150 px/s). params.delay: seconds on the timeline before it starts; until then the item waits at the path start. params.offset: [dx, dy] added to the point on the path — set it to (centre - pen tip) so a hand image's TIP, not its centre, rides the stroke. closed (loop back to the start; default from the path item), phase (0–1 start point), easing (linear | easeIn | easeOut | easeInOut | sine | bounce | pingpong), signal (deterministic, frame-rate-invariant — prefer it for export).
- The item travels at CONSTANT SPEED along the route: the fraction of the duration elapsed is the fraction of the route's LENGTH covered, not of the equation's parameter or of the point count. Where the curve is long it moves the same speed as where it is short; easing reshapes that progress. For a route timed by the parameter instead, key the position with pinepaper_keyframe_animate.
- params.equation is in math coordinates with y UP (flipY: true by default), placed at cx, cy: on screen the curve is mirrored about cy. Write flipY: false to author it in screen coordinates (y down).
- With no path from any of those it is refused, not accepted as a still item.

USE WHEN:
- "moon orbits earth" → relationType: orbits
- "label follows player" → relationType: follows
- "hat attached to character" → relationType: attached_to
- "keep satellite 200px from station" → relationType: maintains_distance
- "arrow points at target" → relationType: points_at
- "reflection mirrors original" → relationType: mirrors
- "background moves with parallax" → relationType: parallax
- "player stays in arena" → relationType: bounds_to
- "M is the midpoint of A and B" → relationType: is_midpoint_of (params.other: B)
- "O is the circumcenter of the triangle" → relationType: is_circumcenter_of
- "reveal each step in turn" → relationType: construction_reveal (params.revealAt, fadeIn)
- "bar height driven by the slider's x" / "tint the dot by the planet's position" → relationType: driven_by
- "make it bob with sin(t)" / "property follows a math expression of time" → relationType: time_expression
- Creating physics-based or behavioral animations
- Building live geometric constructions (GeoGebra-style — dragging an anchor updates the dependent)

RELATION TYPES:
- orbits: Circular motion around target (params: radius, speed, direction, phaseDegrees). speed is REVOLUTIONS PER SECOND: 0.5 is one turn every 2 s, 0.1 one turn every 10 s (not radians, not a period). Use phaseDegrees. 'phase' is the one parameter in the whole relation vocabulary measured in RADIANS — the documented exception to "angles are DEGREES", kept only for scenes that already set it. phaseDegrees wins when both are given.
- follows: Move toward target with smoothing (params: offset, smoothing, delay, startOnTarget). It starts where the follower was made and closes in; startOnTarget: true puts it on the target at t=0.
- attached_to: Fixed offset from target (params: offset, inherit_rotation)
- maintains_distance: Stay fixed distance from target (params: distance, strength)
- points_at: Rotate to face target (params: offset_angle, smoothing)
- mirrors: Mirror position across axis (params: axis, center)
- parallax: Move relative by depth (params: depth, origin)
- bounds_to: Stay within bounds (params: padding, bounce)
- anchored_in_world: Pin the item to a 3D world position so it tracks the world camera.
- spring_follow: Follow with spring dynamics rather than smoothing — it can overshoot and settle. stiffness (0-1) sets how quick the spring is; damping is a damping ratio (1 = critical: at 1 or above it settles without overshooting, below 1 it overshoots more the lower it goes); a heavier mass is slower. Older studio builds differ: some let a heavy mass overshoot even at damping 1 or above, and some ignore mass: check the motion if it matters.
- repels: Move away from the target inside a radius and ease back when it leaves (params: force, maxDistance, minDistance, returnSpeed). Crowd avoidance, and reacting to a cursor without being dragged by it.
- wiggle: Continuous procedural noise on the item. Richer than a sine: it does not repeat visibly. params: amplitude, frequency, octaves, seed; property is one of ${WIGGLE_PROPERTIES.join(', ')} (position is the default; x and y wiggle one axis and leave the other alone). A studio refuses any other property, and an older one stores it and moves nothing. dimensions 2 (default) moves x and y, 1 moves x only.
- syncs_with: Run the source's animation on the TARGET's timeline (params: offset, speedRatio) — they share a clock and stay in step even when the target's timing changes, which merely starting together does not give you.
- triggers_animation: On a condition (params: trigger, delay, atTime) reveal a hidden target and pulse an event. It does not re-time the target's keyframes: to start B's track when A ends, use then / after.
- tours / synced_to_audio: Move through a sequence of targets; bind playback to an audio track.
- localizes_sound: a sound pans with an item. sourceId is the sound item (pinepaper_sound create's itemId), targetId the item it follows; the sound's stereo position follows the item across the frame, in the preview and in exported audio. params: axis (x | y, default x), spread (0..1: pan at the frame edge, default 0.85), reference (camera | canvas, default camera), distanceGain (true also quietens it away from the centre), smoothing (ms, default 80).
- connects_to: Diagram edge from source to target (params: via = the connector's item id, sourcePort / targetPort = auto | top | bottom | left | right, label). A RECORD of the connection: it draws nothing itself.
- attached_to_tail / head_points_to: source = the connector, target = the item; params: port (auto | top | bottom | left | right). They record which port each end belongs to; the diagram system is what moves a connector's ends when an item moves, and it does so only for connectors made with pinepaper_connect. On a plain line (create itemType 'line') they record the structure and move nothing: for a connector that follows the items, make it with pinepaper_connect.
- expresses: Play a facial expression over a root's part_of children (params: expression — blink|smile|surprise…, interval, duration, easing). No interval means sustained. It walks part_of from the ROOT, so parts with roles but no parent are INERT: the relation applies to nothing and reports success, which is what makes an unparented pair of eyes look finished while being unable to blink.
- part_of: Semantic membership with a named role (params: role, offset, structural). structural: true records the part WITHOUT driving its position — the right choice when the parent is a group that already transforms its children, since driving it too would fight the group.
- then / after: re-time a follower's whole track to start when the source's ends (then: target after source; after: source after target), params delay, offset. Extending the source re-times the follower. A loop (a → b → a) is refused.
- on_complete / at_beat: when the source's track ends (on_complete) or at a beat (at_beat: beat, bpm, or at in seconds, from the source's start) they pulse params.event (default: the target's id). A reaction hears an event by its id, so params.event is an event id; a name exactly one event holds is bound as that event's id (eventResolvedTo in the reply) and reveal the target if it is hidden (visible: false). The reveal is only for a target that STARTS hidden: one that starts shown is never theirs to show, so a later hide stands, including one from a reaction to their own pulse. They do NOT re-time the target's keyframes: for "B starts when A ends" use then. Bind reactions to the pulsed event for anything else.
- phase_wave / ring_forming / flock: declared ONCE over a set: params.members { ids | names | tag } or a group as the source. Each member's phase, ring slot or boid comes from its rank in that set, so one relation per item gives every member slot 0. A batch relation op with a name pattern (sourceId "disc-*") binds them once over the matches. ring_forming centres on params.center or the target. To limit flock in time, params.window { start, end } works on every studio; a studio that names delay / duration in its params takes those too (an unread one is named in the reply).
- soundtrack_cue: a sound at a beat or at the source's start / end (params sound, anchor, beat, bpm, offset, gain). gain is RELATIVE: the finished soundtrack is mastered to one fixed loudness, so a cue's gain sets its level against the other sounds, not an absolute level, and the same gain can come out louder or softer depending on what else plays. WHEN IT FIRES: with no anchor it is on beat 1 at 120 bpm, 0.5 s after the source starts, and offset is ADDED to that (offset 0.5 fires at 1.0 s). For a set time use anchor: 'at' with at: seconds on the source's track clock (plus offset); anchor: 'start' or 'complete' fire at the source's start or end (plus offset). What an export plays depends on the studio build: check the exported audio, and use on_event_play_sound on a timed event for a sound you need exactly.
- camera_tracks / camera_follows: bind on the tracked item with a null target ('camera' as the source is refused). Whether they move the EXPORTED frame depends on the studio build: check the frames, and for a camera move you need in a video use camera_animates or pinepaper_camera_director.
- staggered_with: Delay an item's animation by its place in a sequence (params: index, stagger, effect). For a SHAPED stagger — outward from the centre, converging from the edges, across a grid — also pass count (required: without it there is no "end" to measure distance from), plus from (start|end|center|edges|random), amount (total seconds for the whole run, overrides stagger), grid ("rows,cols" or "auto"), axis (x|y) and distributeEase. Plain index x stagger still works and is taken first. To stagger items directly rather than through a relation, use pinepaper_stagger.

INTERACTIVE RELATIONS — the state machine lives in the graph.
An event channel (pinepaper_event) is the hub: something FIRES it, and reactions bound to it run. Nothing here is a callback; it is all queryable graph, so it scrubs, exports and survives a reload.

- Input triggers (item → event): on_click_fire, on_pointer_enter_fire, on_pointer_exit_fire, on_key_fire (params: key, modifiers, global, preventDefault). { key: 'Enter' } makes Enter activate a button exactly as a click does. The chord is matched EXACTLY in both directions — { key: 'Enter' } does NOT fire on Ctrl+Enter, and { key: 's' } does not steal the browser's Ctrl+S; ask for a modifier with modifiers: { ctrl: true }. Listens only while the source item has focus unless global: true, so it will not take keys from the rest of the page.
- Event reactions (event → item). Each reads its own params:
  · on_event_set_property { property, value } / _set_color { color, which } / _set_data { property, value } (into item.data) — write a value.
  · on_event_set_visibility { visible } — true shows, false hides (value is not read, and is refused).
  · on_event_set_property_from_template — write a value built from a '{token}' TEMPLATE read off item.data, so the text can quote live state ("Score: {score}") instead of a literal fixed when you authored it.
  · on_event_increment (params: property, by) / on_event_toggle — counters and flip-flops.
  · on_event_fire_after (params: delay, timeline) — chain one beat to the next.
  · on_event_fire_if (params: predicate, event, else?) — the only reaction that TESTS graph state rather than mutating it. When the source fires it evaluates params.predicate and pulses the EVENT params.event if it holds (params.else if not); its target is not fired, so the visible change comes from a reaction on that second event. params.predicate is an ExpressionIR object, not a string: { op:'const', value } · { op:'cmp', cmp: eq|neq|gt|gte|lt|lte, a, b } · { op:'logic', logic: and|or|not, args:[…] } · { op:'graph', read: data|active|visible, item, property } (data reads item.data[property]). A string predicate, or no event, is refused.
  · on_event_add_relation / on_event_remove_relation — the scene rewires itself.
  · on_event_play_sound (source = the EVENT, target null; params: sound, gain?, note?) — play a sound when the event fires: a catalogue name (effect, drum or instrument; aliases accepted) or a define_sfx spec; gain is a multiplier capped at full scale; note is for instruments (default C5). An unknown sound is refused with the catalogue. Wire a click sound as on_click_fire (button → event) + on_event_play_sound (event → null). For a sound at a TIME, pinepaper_event create { at: seconds | [seconds] } fires the event on the timeline (and in video exports); a scene chain's cutSound puts one on every cut. LIMITS: the exported widget player does not run timed triggers, and a browser may block sound until the viewer's first click or key.
  · on_event_store_set / on_event_store_increment / restores_from — persistent state. The target is a store node whose id is the storage SCOPE, so two stores in a scene and two widgets on a page do not collide. restores_from is the read half and fires ONCE at load.
- Proximity (pointer over an item): on_enter_* / on_exit_* mirror the on_event_* reactions above (set_color, set_property, set_property_from_template, set_visibility, set_data, increment, toggle) — hover states without a single line of script.
- Exclusive state: exclusive_group makes at most one member active — tabs, steppers, quiz cards. MEMBERSHIP is pairwise: bind exclusive_group from one member to each other member with the same relationOptions.groupName (default '_default'); nothing else adds an item to the group. Being active has NO LOOK OF ITS OWN: give each member on_enter_set_property / on_exit_set_property (say opacity 1 / 0.3), with the member as both source and target, and those reactions draw the change, in exports too. A current studio starts the group with its first member entered (relationOptions.initial: '<itemId>' picks another, 'none' starts with none), firing its on_enter reactions at t=0; an older studio starts with none entered, so every member shows its un-entered look until the first step. on_event_set_active activates its target. on_event_step_active moves the active member by relationOptions.delta (default +1) for next / previous arrows, wrapping unless wrap: false; a current studio runs it with no target, an older one needs a targetId (any item, e.g. one member) and is refused without one, and its relationOptions.items only sets the step order of items already in the group. menubar_group is the same grouping WITHOUT the mutex.

This list names the families rather than every member. For the live catalogue — what exists in THIS build, with definitions — call pinepaper_query_capabilities { kind: 'relation' }, which reads the engine's registry rather than a list written down here.

RELATION COMPATIBILITY:
- Universal relations (position-based) work with ALL item types including imported SVGs/images:
  orbits, follows, attached_to, maintains_distance, points_at, mirrors, parallax, bounds_to
- morphs_to has type-specific behavior:
  Path→Path: point interpolation
  Circle→Circle: radius interpolation
  Text→Text: glyph by glyph; shared glyphs travel, the rest cross-dissolve. params.mode: 'auto' (default), 'glyphs' (the same), 'dissolve' or 'particles' (the whole item cross-fades). Any other mode is refused.
  Cross-type: particle denoising transition
  A source with its own keyframes: on a channel its track keys, the target takes over at the keyed pose and the morph follows the track; an axis the track does not key travels to the target and stays there. A target that keys a channel keeps its own. A track that ended before the morph began sets no pose. Opacity keyed on the source is carried through the settle like position, and is written every frame while the relation exists, so a manual opacity change on the target is overridden until the relation is removed.
- group_morphs_to: pair-by-index morph between two paper.Groups (any two — graph vertices+edges, letter collages, dashboard clusters). Path.Line children deform via endpoints; other children translate; excess children fade. Params: duration, hold, loop, easing (linear|easeIn|easeOut|easeInOut), deformLines.
- moves_along_path: self-relation (targetId=null); item is driven along a path. Source the path EITHER from params.path (array of {x,y} or [x,y]) OR from params.equation — a math curve the item TRAVERSES, sampled deterministically on the Expression IR: params.equation = { kind: function|parametric|fourier|preset, expr | xExpr/yExpr | harmonics | preset, min, max, samples, scale, cx, cy, flipY, warp } (same equation contract as pinepaper_equation_path, but origin is cx/cy, default 0). y is MATH-UP by default (flipY: true): on screen the curve is mirrored about cy, so a curve written in screen coordinates (y down) needs flipY: false. Params: path OR equation, speed, closed, phase, easing (linear|easeIn|easeOut|easeInOut|sine|bounce|pingpong).

GEOMETRIC CONSTRUCTION CONSTRAINTS (Layer 2) — the source item is RE-DERIVED every frame from its anchor item(s), so dragging an anchor updates the dependent live (GeoGebra-style), and the construction persists as relation graph data (edit it by editing relations, not by re-running code). Anchor A is the relation target; extra anchors ride in params:
- is_midpoint_of: source = midpoint(target, params.other). params.other = id of the second endpoint (B).
- lies_on_line: source held on the line target→params.other at fraction params.t (0=A, 1=B; default 0.5). params.other (B), params.t.
- is_centroid_of: source = centroid(target, ...params.others). params.others = array of the remaining point ids.
- is_circumcenter_of: source = circumcenter(target, params.other1, params.other2); holds position when the three anchors are collinear. params.other1 (B), params.other2 (C).
- concentric_with: source stays centered on the target (shared center).
- construction_reveal: self-relation (targetId=null); opacity 0→1 starting at params.revealAt (timeline seconds) over params.fadeIn seconds — loop- and scrub-correct. Pair with pinepaper_construction_sequence to reveal a figure one step at a time.

PROCEDURAL / DETERMINISTIC BINDING (Expression IR) — bind a property to another property or to a math function of time. Pass params.signal:true to route through the pure, seed/frame-deterministic signal interpreter (replay-stable — same time → identical output); omit it for the per-frame compute fallback.
- driven_by: source's sourceProperty = target's targetProperty * multiplier + offset (optionally clamped). sourceProperty ∈ x|y|rotation|opacity|scale|strokeWidth|fillColor|strokeColor; targetProperty ∈ x|y|rotation|opacity|scale. For fillColor/strokeColor the (clamped 0..1) driven value interpolates colorFrom→colorTo — so a relation drives COLOR. NEEDS a target (the property source). params: sourceProperty, targetProperty, multiplier, offset, clamp {min,max}, colorFrom, colorTo, signal. e.g. tint a dot by a planet's x: sourceProperty 'fillColor', targetProperty 'x', colorFrom '#0055ff', colorTo '#ff3300', signal true.
- time_expression: self-relation (targetId=null); the source's params.property (x, y, rotation, opacity, scale, scaleX, scaleY, strokeWidth, or trimEnd) is driven by a formula of t (scene time) and v (params.baseValue). params: property (default 'y'), expression (e.g. 'sin(t*2)*50 + v'), baseValue, signal (true also evaluates it as a pure f(t) via the Expression IR). The formula grammar: ${expressionGrammarText()}. A name outside it, or a wrong argument count, is refused by name: it would parse to nothing and the item would not move.

EVENT-DRIVEN SCENE CHAINS — build a LONG scene as a graph of timed events, not a keyframe track. First make events with pinepaper_event (action:'create' → eventId). The relations below have an EVENT as their sourceId; firing the event runs the reaction. Chain beats over animation time with on_event_fire_after (timeline:'canvas'), have beats mutate the scene with on_event_add_relation, then kick it off with pinepaper_event action:'pulse'. Because canvas-timed fires are on the animation clock, the whole chain is scrub-, loop-, and replay-stable.
- on_event_fire_after: sourceId=event, targetId=the NEXT event. When source fires, pulse target after params.delay ms. params.timeline: 'canvas' (animation clock — use for scene chains) | 'wall' (real setTimeout). This is the chaining primitive.
- on_event_fire_if: sourceId=event, targetId=any item (it is not fired). params.event = the event to pulse when params.predicate holds, params.else = the one when it does not. A branch is two relations: A —on_event_fire_if { predicate, event: B }→ any item; B —on_event_set_color→ lamp. Example predicate, "score is at least 3": { op:'cmp', cmp:'gte', a:{ op:'graph', read:'data', item:'item_3', property:'score' }, b:{ op:'const', value:3 } }.
- on_event_add_relation: sourceId=event, targetId=the item to affect. When the event fires, ADD a relation FROM that item: params { type (relation type, e.g. orbits/moves_along_path/driven_by), target (id or null for self), params (that relation's params) }. The scene evolves itself — new orbits/paths appear on a beat.
- on_event_remove_relation: sourceId=event, targetId=item. Tears down a previously-added relation: params { type, target }.
- on_event_set_color: sourceId=event, targetId=item. params { color, which: 'fill'|'stroke' }.
- on_event_set_property: sourceId=event, targetId=item. params { property, value } — set any item property (opacity, rotation, strokeWidth, …).
- on_event_set_visibility: sourceId=event, targetId=item. params { visible } (default true; false hides). params.value is not read: it is refused.

STRUCTURAL LAYOUT — express STATIC COMPOSITION as relations instead of hardcoded x/y. Placement is computed from the TARGET'S BOUNDS and re-derived every frame, so moving or resizing the target moves the dependent with it, and the layout survives as editable graph data. Reach for these whenever the intent is "on", "under", "next to", "inside", or "lined up with" — a create_item with literal coordinates cannot express that intent and silently breaks when the target moves. All six need a target; all accept params.signal (deterministic IR port) and params.window.
- on_top_of: source's BOTTOM edge rests on the target's TOP edge — stacking (a cocktail on a bar). params { gap (px between edges, default 0), align: 'left'|'center'(default)|'right', overhang (extra signed x-offset) }.
- below: mirror of on_top_of — source's TOP edge rests on the target's BOTTOM edge. params { gap, align, overhang }.
- beside: source flanks the target horizontally. params { side: 'left'|'right' (default 'right'), gap, align: 'top'|'center'(default)|'bottom' }.
- inside: source is placed within the target's bounds at a 9-way anchor. params { anchor: 'center'(default)|'top-left'|'top'|'top-right'|'left'|'right'|'bottom-left'|'bottom'|'bottom-right', padding (inset from the target edge) }. Contrast bounds_to, which CLAMPS a moving item; inside PLACES it.
- centered_on: source center = target center + offset. params { offsetX, offsetY } — concentric rings at zero offset.
- aligned_with: matches the target's center on ONE axis, leaving the other free (a partial write — use it to column-align a label while it still moves vertically). params { axis: 'x'|'y' — REQUIRED, the relation is inert without it, offset }.

CURSOR / MOUSE AS TARGET — a relation can target the live pointer instead of an item by passing the reserved targetId 'cursor' (aliases 'mouse' / 'pointer'); collaborator cursors are 'cursor:<peerId>'. e.g. make an item flee the mouse: relationType 'repels', targetId 'cursor', params { returnSpeed: 0.08 }. The cursor is a virtual target (no canvas item) and its interactions are inspectable in the studio's "Mouse / Cursor" registry section.

TEMPORAL VALIDITY WINDOWS (temporal-model v1) — ANY relation may carry params.window = { start, end?, repeat? } (scene seconds) to gate WHEN it is active. The engine only applies the relation inside the window and feeds it window-relative local time. A once window includes its end, so the frame at end draws the window's last pose, as flat startTime / endTime do; loop and pingpong windows exclude it, and an older studio excludes it for once too (so an orbit/wave starts its phase at the window open, not at scene 0). repeat ∈ once (default) | loop | pingpong. Omit end for open-ended. Windowless relations are always active. A window gates on_event_* reactions too: outside it the event does not trigger the reaction. e.g. params: { ...relationParams, window: { start: 2, end: 5 } } makes the relation live only from 2s to 5s.

KEYED PARAMETERS — ANY relation may carry params.paramKeyframes = [{ time, <param>: value, easing? }, …]: time in scene seconds, keys in time order. A number is interpolated between keys; any other value switches at the midpoint. easing goes on the key whose segment it shapes (the one the motion runs INTO): linear | easeIn | easeOut | easeInOut | easeInCubic | easeOutCubic | easeInOutCubic. e.g. a wiggle that calms down: params: { amplitude: 30, paramKeyframes: [{ time: 0, amplitude: 30 }, { time: 3, amplitude: 0, easing: 'easeOut' }] }. An older studio applies them in the editor and in frame captures but draws the base params in a video export: check one exported frame.

VERIFYING ANIMATION WORKS:
After adding a relation, verify the animation is running:
1. Use pinepaper_browser_screenshot to see the canvas
2. Wait 1-2 seconds and take another screenshot - items should have moved
3. Use pinepaper_query_relations to confirm the relation was added

Relations are COMPOSITIONAL - an item can have multiple relations that work together!`,
    inputSchema: {
      type: 'object',
      properties: {
        sourceId: {
          type: 'string',
          description: 'The source item (the one that will be affected): its id, or its name when exactly one item holds that name. The reply gives the id it resolved to.',
        },
        targetId: {
          type: ['string', 'null'],
          description: 'The target item (the one being related to): its id, or its name when exactly one item holds that name. null for self-animations such as animates.',
        },
        relationType: {
          type: 'string',
          enum: [...RelationTypeSchema.options],
          description: 'Type of relationship. A name registered with pinepaper_register_custom_relation in this session is accepted too.',
        },
        params: {
          type: 'object',
          description: 'Relation-specific parameters',
          additionalProperties: true,
        },
        presetId: {
          type: 'string',
          description: "Adopt a community relation PRESET instead of naming a type and params yourself — a tuned motion with its symbols exposed as knobs. List them with pinepaper_query_capabilities { action: 'catalogue', catalogue: 'relation_presets' }. The preset decides the relationType, so relationType is not needed alongside it.",
        },
        presetValues: {
          type: 'object',
          description: 'presetId: symbol → number. An omitted symbol takes the midpoint of its declared range, so a preset applies sensibly with no values at all.',
          additionalProperties: true,
        },
      },
      required: ['sourceId'],
    },
  },

  {
    name: 'pinepaper_remove_relation',
    annotations: {
      title: 'Remove Relation',
      readOnlyHint: false,
      destructiveHint: true,
      idempotentHint: true,
      openWorldHint: false,
    },
    description: `Remove a relationship between items.

USE WHEN:
- Stopping an orbital animation
- Detaching items from each other
- Removing behavioral connections`,
    inputSchema: {
      type: 'object',
      properties: {
        sourceId: { type: 'string', description: 'Source item: its id, or its name when one item holds it' },
        targetId: { type: ['string', 'null'], description: 'Target item: its id, or its name when one item holds it. Leave it out for a motion without a partner (time_expression, wiggles, expresses). Nothing to remove is an error, not a success.' },
        relationType: {
          type: 'string',
          enum: [...RelationTypeSchema.options],
          description: 'Specific relation type to remove (optional - removes all if not specified)',
        },
      },
      required: ['sourceId'],
    },
  },

  {
    name: 'pinepaper_query_relations',
    annotations: {
      title: 'Query Relations',
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
    description: `[Utility] Query relationships for an item.

USE WHEN:
- Finding what items orbit a central object
- Checking existing relations before adding new ones
- Debugging animation behaviors`,
    inputSchema: {
      type: 'object',
      properties: {
        itemId: { type: 'string', description: 'Item to query relations for: its id, or its name when one item holds it' },
        relationType: {
          type: 'string',
          enum: [...RelationTypeSchema.options],
          description: 'Filter by relation type (optional)',
        },
        direction: {
          type: 'string',
          enum: ['outgoing', 'incoming'],
          description: 'outgoing = relations FROM item, incoming = relations TO item',
        },
      },
      required: ['itemId'],
    },
  },

  {
    name: 'pinepaper_register_custom_relation',
    annotations: {
      title: 'Register Custom Relation (needs PINEPAPER_ALLOW_CODE)',
      readOnlyHint: false,
      destructiveHint: false,
      idempotentHint: false,
      openWorldHint: false,
    },
    description: `SECURITY SWITCH: needs a server started with PINEPAPER_ALLOW_CODE=1 (off by default; only the person running the server can turn it on). Otherwise it is refused and nothing runs.

PARAMS ARE DEFINITIONS, not values: { gap: { type: 'number', default: 60, min: 0 } } (type is number | string | boolean | array | object). Once registered, the name is a valid relationType for pinepaper_add_relation in this session.

Register a custom relation type with compute and apply functions. For motion without code, use time_expression.

USE WHEN:
- Building a motion no built-in relation makes (repels, orbits, follows and attached_to are built in; a name the studio has is refused)
- Implementing game mechanics (health bars following characters, damage indicators)
- Creating procedural animations (wobble, shake, spring physics)

COMPUTE FUNCTION (runs in Web Worker - pure math only):
- Receives: ctx = { fromPosition: {x,y}, toPosition: {x,y}, params, delta, time }
- Must return: object with computed values (e.g., { x, y, rotation, scale, opacity })
- No DOM access, no Paper.js - pure JavaScript only
- Work the result out from time and toPosition (the target). fromPosition is where the last frame left the item: a step added to it (with delta) depends on how long the page has been open, and the exported film does not match what you saw

APPLY FUNCTION (runs on main thread - can use Paper.js):
- Receives: item (paper.Item), target (paper.Item), computed (from compute), params
- Updates actual Paper.js item properties
- Can access full Paper.js API

EXAMPLE - a moth that circles a lamp on a wavering path (params: { reach: { type: 'number', default: 120 }, turns: { type: 'number', default: 0.25 } }):
computeFunction: \`
  const a = time * params.turns * 2 * Math.PI;
  const r = params.reach * (1 + 0.25 * Math.sin(3 * a));
  return { x: toPosition.x + r * Math.cos(a), y: toPosition.y + 0.6 * r * Math.sin(a) };
\`
applyFunction: \`
  if (computed) { item.position.x = computed.x; item.position.y = computed.y; }
\``,
    inputSchema: {
      type: 'object',
      properties: {
        name: { type: 'string', description: 'A name the studio does not have yet (e.g. "circles_like_a_moth")' },
        description: { type: 'string', description: 'Human-readable description' },
        params: {
          type: 'object',
          description: 'Parameter schema with defaults. Keys are param names, values are { type, default, description }',
          additionalProperties: {
            type: 'object',
            properties: {
              type: { type: 'string', enum: ['number', 'string', 'boolean', 'array', 'object'] },
              default: { description: 'Default value' },
              description: { type: 'string' },
              options: { type: 'array', items: { type: 'string' }, description: 'Valid options for string type' },
              min: { type: 'number', description: 'Minimum for number type' },
              max: { type: 'number', description: 'Maximum for number type' },
            },
          },
        },
        computeFunction: { type: 'string', description: 'Compute function body (pure JS). Context: fromPosition, toPosition, params, delta, time' },
        applyFunction: { type: 'string', description: 'Apply function body (Paper.js). Params: item, target, computed, params' },
        templates: { type: 'array', items: { type: 'string' }, description: 'Natural language templates (e.g., "{item} repels from {target}")' },
        continuous: { type: 'boolean', description: 'Update every frame (default: true)' },
        priority: { type: 'number', description: 'Execution order - lower runs first (default: 0)' },
      },
      required: ['name', 'computeFunction', 'applyFunction'],
    },
  },

  {
    name: 'pinepaper_execute_custom_code',
    annotations: {
      title: 'Execute Custom Code (needs PINEPAPER_ALLOW_CODE)',
      readOnlyHint: false,
      destructiveHint: true,
      idempotentHint: false,
      openWorldHint: true,
    },
    description: `SECURITY SWITCH: needs a server started with PINEPAPER_ALLOW_CODE=1 (off by default; only the person running the server can turn it on). Otherwise it is refused and nothing runs.

Execute arbitrary JavaScript code in the PinePaper context.

USE WHEN:
- Advanced Paper.js operations not covered by other tools
- Complex mathematical calculations
- Custom item registration
- Accessing PinePaper APIs directly
- Prototyping new features
- A scene whose repetition is the point: dozens of items built in a loop. This is the cheapest route by an order of magnitude — a 63-item animated scene is ~4k characters here against ~147k as keyframe tool calls — because the loop collapses the repetition instead of restating it per item. Synchronous build work is bounded by the governor's 4s deadline, which such a scene fits easily.

ENGINE SEMANTICS THAT BITE RAW-JS AUTHORS. The tool schemas protect tool callers from these; writing JS opts out of that protection, and each of these fails SILENTLY:
- app.create() returns a Paper.js item whose .id is a NUMBER. The id every tool and relation wants is the STRING at item.data.registryId ('item_1'). Passing the number to addAnimation throws "Cannot create property 'data' on number".
- app.create() with an unknown type returns undefined and creates nothing — 'rect' is not 'rectangle'. The schema catches that for tool callers; a loop does not.
- app.addAnimation(id, keyframeArray, options) takes a real ARRAY. A JSON string installs nothing, silently, and the scene exports frozen. It also returns without error on an id that does not resolve.
- Keyframes live at item.data.keyframes. app.keyframeItems is not the live store, so probing it reports false negatives.
- transformOrigin is IGNORED by the keyframe engine: rotation always pivots on the item's bounding-box centre (the same point as its position). On an asymmetric shape (triangle, star, text) that is not the shape's centroid, so it swings slightly off the visual middle; a full turn returns it home. For true joint pivots use pinepaper_rigging bones, or keyframe computed x/y per joint.
- Bone angles are RADIANS in the engine and relative to the parent, though pinepaper_rigging converts degrees for you — that conversion is the tool's, not the engine's.

WHAT THE CHEAP ROUTE COSTS, so the choice is deliberate: items built and animated in raw JS carry NO behavioral record. No graph edge, nothing SMIL or widget export can lift, nothing the ontology can read — the scene renders and cannot describe itself. Relations are the canonical behavior surface here, so for motion that is a function of time prefer pinepaper_add_relation with 'time_expression' (still ~5.7x cheaper than keyframes), and for a whole group moving together staggered_with or wave_through. Reach for a loop when the geometry is procedural, not merely to avoid the typing.

AVAILABLE GLOBALS:
- app: PinePaper application instance
  - app.create(type, params): Create items
  - app.executeGenerator(name, params): Run a generator — including a CUSTOM one you defined as app.<name> = function(params, options) { ...draw with paper... }. That is the whole draw contract: no registration step is required
  - app.registerItem(item, type, properties): THE DECISION THAT MATTERS when you draw your own. It returns a registry id and makes that item a first-class object: the USER can click it, select it and change its colour, and you can address it afterwards with modify_item, animate it, keyframe it, point a relation at it, or read it back through get_items and the ontology. An UNregistered path is pixels — it renders and exports identically, and nothing can ever touch it again without redrawing the scene. So register what someone might want to change (the kettle, the title, the sun) and leave the bulk unregistered (a thousand snow specks, a hatch field), which is exactly why generator output is only partly registered: it is a memory decision, and when you write the generator it is YOUR decision
  - app.addAnimation(itemId, keyframes, options): Attach keyframe TRACKS programmatically — the other half of a procedural scene, and what makes the loop route cheap: the keyframes are generated, not typed. Accepts an id or the item itself; options.timeUnits ('seconds'|'ms') overrides the ms auto-detect, which long-form timelines need
  - app.animate(item, params): Attach a LOOP animation (pulse, bounce, wobble, …) — the other kind of motion, and not what addAnimation does
  - app.addRelation(sourceId, targetId, type, params): Add relations
  - app.registerRelationRule(name, definition): Register custom relations
  - app.itemRegistry: Access all registered items
  - app.relationRegistry: Access relation definitions
- paper: Full Paper.js library
  - paper.Path, paper.Shape, paper.PointText, etc.
  - paper.view: Current view/canvas
  - paper.project: Active project

EXAMPLE - Boolean operation:
code: \`
const outer = new paper.Path.Circle({ center: [400, 300], radius: 80 });
const inner = new paper.Path.Circle({ center: [400, 300], radius: 40 });
const ring = outer.subtract(inner);
ring.fillColor = '#8b5cf6';
const id = app.registerItem(ring, 'ring', { source: 'mcp' });
outer.remove();
inner.remove();
return { success: true, itemId: id };
\``,
    inputSchema: {
      type: 'object',
      properties: {
        code: { type: 'string', description: 'JavaScript code to execute. Use return statement for results.' },
        description: { type: 'string', description: 'What the code does (for logging/debugging)' },
      },
      required: ['code'],
    },
  },

  // ---------------------------------------------------------------------------
  // LAYER 3 — PROPERTIES: ANIMATION TOOLS
  // ---------------------------------------------------------------------------
  {
    name: 'pinepaper_animate',
    annotations: {
      title: 'Animate Item',
      readOnlyHint: false,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
    description: `Apply one or more simple LOOP animations to an item. These are continuous animations that repeat infinitely and compose alongside existing keyframes. Pass animationType for a single loop, or animations (array) to run multiple concurrent loops together.

USE WHEN:
- "make it pulse" → animationType: pulse
- "rotating logo" → animationType: rotate
- "bouncing text" → animationType: bounce
- "fading effect" → animationType: fade
- "wobbling button" → animationType: wobble
- "sliding header" → animationType: slideLeftRight (or slideUpDown)
- "scrolling banner" → animationType: scrollLeft (also scrollRight/Up/Down)
- "typewriter effect" → animationType: typewriter (text only)

DO NOT USE WHEN:
- User specifies exact timing ("fade in over 3 seconds") → Use keyframe animation
- User wants sequential animations ("first fade, then rotate") → Use keyframe animation
- User describes relationships ("orbit around") → Use relations

ANIMATION TYPES (${ANIMATION_TYPES.length} — the list the driver actually switches on):
- pulse: Scale up/down rhythmically
- breathe: A slower, softer pulse
- rotate: Continuous rotation
- swing: Rotation to and fro about the item's middle
- bounce: Vertical bouncing motion
- jelly: Squash-and-stretch wobble
- shake: Rapid small displacement
- wobble: Side-to-side wobbling
- fade: Opacity cycling
- glow: Cycling luminance
- slideLeftRight / slideUpDown: Sliding on one axis
- scrollLeft / scrollRight / scrollUp / scrollDown: Continuous scroll, wrapping
- path: along a path drawn for the item in the editor; refused when it has none. From here, send an item along a path with the relation moves_along_path
- typewriter: types the text once, letter by letter, and leaves it there (speed 1 is 16 letters a second); with delay nothing shows before it starts
- ripple: An opacity wave. On a GROUP it sweeps through the children outward from origin, each a little later; on a single item it pulses the item.
- undulate: A vertical lift wave, swept through a group's children the same way (intensity 0.4 ≈ 14 px).
  ripple and undulate take waveform (the shape of one cycle) and origin (where the wave starts on a group). SVG and Lottie exports draw them static; export MP4, WebM or GIF to keep the wave.

There is NO 'slide': a name that is not in this list is refused. To come in from a side once, use pinepaper_keyframe_animate with x.`,
    inputSchema: {
      type: 'object',
      properties: {
        itemId: { type: 'string', description: 'Registry ID of the item' },
        animationType: {
          type: 'string',
          enum: [...ANIMATION_TYPES],
          description: 'Type of animation (omit when passing animations array)',
        },
        animations: {
          type: 'array',
          items: { type: 'string', enum: [...ANIMATION_TYPES] },
          minItems: 1,
          description: 'Apply multiple concurrent loop animations simultaneously (e.g. ["bounce", "pulse", "scrollLeft"]). Composes alongside existing keyframes.',
        },
        speed: {
          type: 'number',
          description: 'Animation speed multiplier (default: 1.0)',
        },
        intensity: {
          type: 'number',
          description: 'Animation amplitude (0.1 = ±10%, default 0.15): drives pulse/wobble/bounce/breathe amplitude and is honored by SVG/SMIL/widget export.',
        },
        delay: {
          type: 'number',
          description: 'Animation start delay in seconds.',
        },
        waveform: { type: 'string', enum: [...ANIMATION_WAVEFORMS], description: 'ripple / undulate: the shape of one cycle (default sine).' },
        origin: { type: 'string', enum: [...ANIMATION_ORIGINS], description: 'ripple / undulate on a group: where the wave starts (default center).' },
      },
      required: ['itemId'],
    },
  },

  {
    name: 'pinepaper_keyframe_animate',
    annotations: {
      title: 'Keyframe Animation',
      readOnlyHint: false,
      destructiveHint: true,
      idempotentHint: true,
      openWorldHint: false,
    },
    description: `Apply keyframe-based animation with precise timing and property control.

USE WHEN:
- "fade in over 3 seconds"
- "move from left to right in 2 seconds"
- "change color from red to blue"
- "first fade in, then rotate, then fade out"
- Any animation with specific timing or sequential stages

BEFORE AUTHORING DENSE TRACKS — three routes are cheaper, and two of them keep the scene describable. Measured on the same 63-item, 32-keyframes-each scene:
- Motion that is a FUNCTION OF TIME (bob, pulse, sweep, phase-offset wave) → pinepaper_add_relation with relationType 'time_expression'. One call per property instead of one keyframe per sample: 26k characters against 147k. It also survives into the design graph, save/reload and widget export, which keyframes generated from a formula do not describe.
- PER-ITEM VARIATION across many items → staggered_with or wave_through express the whole group in ONE call. That collapses the 63-fold repetition a per-item time_expression still pays for.
- GENUINELY PROCEDURAL scenes → pinepaper_execute_custom_code with app.create + app.addAnimation (which attaches keyframe tracks programmatically, so the keyframes are generated rather than typed), at 4k characters for the same scene — cheapest by an order of magnitude, because a loop collapses the repetition entirely. The trade is real and worth making deliberately: raw JS leaves NO behavioral record — no graph edge, nothing SMIL or widget export can lift, nothing the ontology can read. Scene building fits the governor's 4s synchronous deadline easily (it is the injected loop guards, not the 10s async-tail budget, that bites a build loop).

- TEXT THAT CHANGES OVER TIME -> 'content' IS keyframeable, and it is DISCRETE: it holds the current word until the next keyframe and does not tween. One thing worth knowing before you build a cascade out of it. A cascade of N words is N keyframes you have to write out, which is the reason to prefer the call below rather than any limitation. For the common case prefer pinepaper_execute_custom_code with app.textSequence(itemOrId, words, { interval }): ONE item cycling its words in one call, against one item per word with opacity tracks faking the cut. It returns { ok: false, reason } on an id it cannot resolve.

Keyframes are for motion that is AUTHORED, not computed. A track of hundreds of entries produced from a formula is the signal that one of the three above is the right route.

ANIMATABLE PROPERTIES:
- position: [x, y] array (a { x, y } object is also accepted and normalized)
- x, y: Individual coordinates
- scale: Uniform scale
- scaleX, scaleY: Axis scaling
- rotation: Degrees. Keys interpolate as plain numbers, with no short way round: 350 to 10 sweeps back through 180. Key 350 to 370 to cross zero.
- opacity: 0-1
- fillColor: Color string
- strokeColor: Color string
- strokeWidth, width, height, radius, shadowBlur, shadowColor: Numbers / colours
- fontSize: Number
- skewX, skewY (current studio): degrees, clamped to ±89; they combine with rotation and scale. An older studio stores them without drawing and the result names them in ignoredProperties; there, a shear is a transform matrix track.
- TEXT (current studio): fontStyle ('normal' / 'italic' / 'oblique', discrete — switches at the next key), textAlign ('left' / 'center' / 'right', discrete; the anchor stays put), lineHeight (px, or a multiple of fontSize up to 5), letterSpacing (px, or a CSS length such as '0.1em'), wordSpacing (px or a CSS length), textTransform and textDecoration (discrete). An older studio stores these keys without drawing them; the result names any it did not animate (ignoredProperties). fontWeight keys STEP: a font with fixed weights switches from one weight to the next once, partway through the move, and does not ramp (a variable font ramps). Key fontSize or scale for a smooth change. Where the studio measures it, the reply's governor.engineWarnings says so: font_weight_snap { from, to, at, atTime } (at: the weight where the face changes; null when both ends draw one face).
- STROKE DRAW-ON (paths): trimStart, trimEnd (0-1 of the path's length), trimOffset (shifts the visible window along it), dashArray. A draw-on is trimEnd 0 -> 1.
The authoritative list for a given item is pinepaper_get_animatable_properties — ask it rather than guessing.

EASING — BY DEFAULT IT SHAPES THE SEGMENT ARRIVING AT THE KEYFRAME IT IS ON. It belongs to the key, not to one property: 'step' on a key holds every property in that key, so keep a stepped property in its own call from one that moves.
The move from keyframe A to keyframe B is eased by B's easing, not A's. So by default the FIRST keyframe's easing has no effect (no segment arrives at it) — a Ken Burns with easing only on its first key plays linear. Put the easing on the key you are moving TO, or pass easingAt: 'departure' for the other reading: each key's easing shapes the move LEAVING it, so the first key's easing eases the first move (current studio; an older one reads arrival and the result says so). 'hold' / 'step' stay on the key they mark either way.
${EASING_LINES}
- or a custom cubic-bezier [x1, y1, x2, y2] — x in 0..1, y may exceed 0..1 for overshoot. keyframe_animate and camera_animate only.
COUNTERS: a text item with a counter (create_item / modify_item counter) also animates the numeric property counterValue, drawn through the counter's format — keyframe it to shape a count by hand (hold on a number, then race). Its keys override the counter's own from / to.

HOLD KEYS (where the studio has them): interpolation: 'hold' on a key holds ITS value until the next key, then cuts — no in-between. Easing 'hold' / 'step' on the ARRIVING key does the same. A studio without hold keys refuses rather than interpolate; there, two keys a frame apart make the cut. For a whole layer 'on twos', set stepTiming on the item (create_item / modify_item). A DISCRETE change (a bar turning red at 2 s, a label switching colour) needs this too: without hold / step every key ramps from the one before it, so the colour fades across the whole gap instead of switching. This applies to batch keyframe ops the same way.

Every easing renders exactly in video, GIF and APNG. Lottie and CSS get the closest single Bézier: springPlayful loses its wobble, and the in-out quart/quint/expo/circ curves are within 2–4 %. SMIL is exact for springs and those four.

CLIP WINDOW (optional — Premiere/Canva-style clip behavior):
- timeOffset: Shift the whole clip in canvas time (seconds). The animation only runs while canvas time is in [timeOffset, timeOffset + (clipOutPoint - clipInPoint)].
- clipInPoint: Skip the first N seconds of keyframe data (head trim).
- clipOutPoint: Stop at N seconds into the keyframe data (tail trim). Default: lastKeyframeTime.
Outside the clip window the item is hidden via item.visible=false (opacity is left alone, so opacity-keyframes still work inside the window).

EXAMPLE — Reveal at 2s, skip first second of keyframe data, end at 4s of keyframe data:
{ itemId, timeOffset: 2, clipInPoint: 1, clipOutPoint: 4, keyframes: [...] }
// Item visible during canvas time 2..5s; keyframes shifted so kf time=1 plays at canvas 2s.`,
    inputSchema: {
      type: 'object',
      properties: {
        itemId: { type: 'string', description: 'Registry ID of the item' },
        timeUnits: { type: 'string', enum: ['seconds', 'ms'], description: "Explicit units for keyframe times/duration. Pass 'seconds' for long-form timelines — values over 100 are otherwise auto-read as milliseconds." },
        keyframes: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              time: { type: 'number', description: 'Time in seconds' },
              properties: {
                type: 'object',
                description: 'Property values at this keyframe',
                additionalProperties: true,
              },
              easing: {
                ...KEYFRAME_EASING_JSON_SCHEMA,
                description: "Shapes the segment ARRIVING at this keyframe (from the previous one), so by default it has no effect on the first keyframe; with easingAt: 'departure', the segment LEAVING it. A name, or a custom cubic-bezier [x1, y1, x2, y2] — x in 0..1, y may exceed 0..1 for overshoot.",
              },
              leadIn: { type: 'number', description: "Seconds the move INTO this key takes. The item keeps its own look until then and moves from it, so one key is a whole move: {time: 2, leadIn: 2, properties: {opacity: 1}} brightens a faint item from 0 to 2 s. For a property's first key; without it that key's value shows from the start." },
            },
            required: ['time', 'properties'],
          },
          description: 'Array of keyframes',
        },
        duration: {
          type: 'number',
          description: 'Total animation duration in seconds',
        },
        loop: {
          type: 'boolean',
          description: 'Whether to loop the animation',
        },
        timeOffset: {
          type: 'number',
          description: 'Shift the whole clip in canvas time (seconds). Item is hidden outside [timeOffset, timeOffset+window].',
        },
        clipInPoint: {
          type: 'number',
          description: 'Skip the first N seconds of keyframe data (head trim).',
        },
        clipOutPoint: {
          type: 'number',
          description: 'Stop at N seconds into the keyframe data (tail trim). Default: lastKeyframeTime.',
        },
        append: {
          type: 'boolean',
          description: 'Add these keys to the item\'s existing track (same-time keys merge, new values win) instead of replacing it — e.g. a button press after an entrance. Without it, a second call replaces the track. result.track says whether the track was appended to or replaced; studios without merge replace, and say so.',
        },
        mode: {
          type: 'string',
          enum: ['replace', 'merge'],
          description: "The studio's spelling of append, accepted so its keyframe_track_replaced warning (\"Pass { mode: 'merge' }\") can be followed as written: 'merge' is append: true; 'replace' is the default. append and mode that disagree are refused as a contradiction.",
        },
        keys: {
          type: 'object',
          description: 'The keyframes by column, instead of keyframes, and far cheaper to send for a track of many keys: {"time":[0,1,2],"x":[100,400,700],"y":[300,null,500],"easing":"easeOut"}. One list per property, each as long as time; a null means that key does not set that property; easing is one name, or a list with one per key. Evenly spaced keys take "time":{"step":0.033333,"count":180} (from defaults to 0). Passing both keys and keyframes is refused.',
        },
        easing: {
          ...KEYFRAME_EASING_JSON_SCHEMA,
          description: 'The easing of every key that names none of its own (a key\'s own easing wins).',
        },
        easingAt: {
          type: 'string',
          enum: ['arrival', 'departure'],
          description: "Which segment a key's easing shapes. 'arrival' (default): the move ARRIVING at the key, so the first key's easing has no effect. 'departure': the move LEAVING the key, so an ease placed where a motion starts applies there. Current studio; an older one reads arrival and the result says so.",
        },
      },
      required: ['itemId'],
    },
  },

  {
    name: 'pinepaper_play_timeline',
    annotations: {
      title: 'Play Timeline',
      readOnlyHint: false,
      destructiveHint: false,
      idempotentHint: false,
      openWorldHint: false,
    },
    description: `Control keyframe animation playback.

USE WHEN:
- Starting/stopping/pausing timeline playback
- Seeking to specific time
- Controlling animation state

PLAYBACK: play { duration?, loop? } · pause {} (holds the playhead) · stop {} (stops and rewinds) · seek { time (s) }

SEEK shows the whole scene (keyframes, relations, loops, generators) at that second and holds it there, so a picture taken later still shows it. play without duration goes on from there with the timeline's own length and loop. For one picture, pinepaper_browser_screenshot { time } needs no seek and leaves the page playing.

RATE (set_time_scale / get_time_scale): 1 is real time, 0.5 half speed, 0 freezes the clock WITHOUT stopping playback, and a negative rate runs the scene backwards. Changing it preserves the current position — the clock is rebased, so the playhead does not jump. Export is deliberately unaffected: a scene watched at 0.5x still exports its real duration rather than a file twice as long.

PROGRESS (get_progress / set_progress): the timeline as 0..1, which is the unit a scrubber or a progress bar actually has. set_progress holds the page there, as seek does, and returns the seconds it landed on.

SCROLL (bind_scroll / unbind_scroll / list_scrub_anchors): drive the timeline from how far the reader has scrolled instead of from a clock — what makes a scroll-told story a story rather than a video that happens to be on the page. Anchors ('top bottom' = the moment the element appears, 'bottom top' = the moment it is gone) say where the range starts and ends; scrub is a smoothing time constant so the playhead chases the scroll instead of snapping to it. Chiefly for embeds and generated code — nothing scrolls a headless page. ALWAYS unbind before rebinding or navigating away: the listener holds the scene alive. bind_scroll releases a previous binding for you, and unbind_scroll on nothing bound answers { bound: false } rather than failing.`,
    inputSchema: {
      type: 'object',
      properties: {
        action: {
          type: 'string',
          enum: [
            'play', 'pause', 'stop', 'seek',
            'set_time_scale', 'get_time_scale',
            'get_progress', 'set_progress',
            'bind_scroll', 'unbind_scroll', 'list_scrub_anchors',
          ],
          description: 'Playback action',
        },
        rate: {
          type: 'number',
          description: 'set_time_scale: 1 real time, 0.5 half speed, 0 freezes without stopping, negative runs backwards. Export is unaffected.',
        },
        progress: {
          type: 'number',
          description: 'set_progress: how far through the timeline, 0..1',
        },
        scroll: {
          type: 'object',
          properties: {
            elementId: { type: 'string', description: 'DOM id of the element to track (defaults to the canvas)' },
            start: { type: 'string', description: "Anchor where the range begins, e.g. 'top bottom' — see list_scrub_anchors" },
            end: { type: 'string', description: "Anchor where the range ends, e.g. 'bottom top'" },
            scrub: { type: 'number', description: 'Seconds of smoothing so the playhead chases the scroll (default 0.3; 0 snaps)' },
            range: { type: 'array', items: { type: 'number' }, description: '[from, to] seconds — drive only a sub-range of the timeline' },
          },
          description: 'bind_scroll options',
        },
        duration: {
          type: 'number',
          description: 'Duration for play action',
        },
        loop: {
          type: 'boolean',
          description: 'Whether to loop',
        },
        time: {
          type: 'number',
          description: 'Time to seek to (for seek action)',
        },
        deterministic: {
          type: 'boolean',
          description: 'For seek: not needed any more, every seek shows the full scene at the exact time.',
        },
      },
      required: ['action'],
    },
  },

  // ---------------------------------------------------------------------------
  // LAYER 3 — PROPERTIES: MASK TOOLS
  // ---------------------------------------------------------------------------
  {
    name: 'pinepaper_apply_animated_mask',
    annotations: {
      title: 'Apply Animated Mask',
      readOnlyHint: false,
      destructiveHint: false,
      idempotentHint: false,
      openWorldHint: false,
    },
    description: `Apply an animated mask reveal to an item. Supports three usage modes:

MODE 1 - PRESET: Use built-in animation presets
- Quick and easy reveal effects
- Example: wipeLeft, iris, curtainHorizontal

MODE 2 - FULL CONTROL: Define exact keyframes
- Complete control over mask animation
- Specify maskType + keyframes array

MODE 3 - HYBRID: Preset with keyframe override
- Start from preset, customize timing
- Combine preset + keyframes

ANIMATION PRESETS:
- wipeLeft/wipeRight/wipeUp/wipeDown: Directional reveals
- iris/irisOut: Circle expands/shrinks from center
- star/heart: Shape scales up
- curtainHorizontal/curtainVertical: Opens from center
- cinematic: Letterbox bars animate
- diagonalWipe: Angled reveal from corner
- revealUp/revealDown: Text slides within mask

MASK TYPES: rectangle, circle, ellipse, star, triangle, hexagon, heart, rounded

KEYFRAMES: time is in SECONDS on the scene clock (set options.duration to cover the last key). What moves the mask depends on its shape: ${MASK_KEYS_SENTENCE}. Keys that give none of these leave the mask still, and the result's warnings say so. A keyframe's easing shapes the move ARRIVING at it, so it has no effect on the first key.`,
    inputSchema: {
      type: 'object',
      properties: {
        itemId: { type: 'string', description: 'Registry ID of the item to mask' },
        preset: {
          type: 'string',
          enum: ['wipeLeft', 'wipeRight', 'wipeUp', 'wipeDown', 'iris', 'irisOut', 'star', 'heart', 'curtainHorizontal', 'curtainVertical', 'cinematic', 'diagonalWipe', 'revealUp', 'revealDown'],
          description: 'Animation preset name (Mode 1 & 3)',
        },
        maskType: {
          type: 'string',
          enum: ['rectangle', 'circle', 'ellipse', 'star', 'triangle', 'hexagon', 'heart', 'rounded'],
          description: 'Mask shape type (Mode 2)',
        },
        keyframes: {
          type: 'array',
          description: 'Custom keyframes (Mode 2 & 3)',
          items: {
            type: 'object',
            properties: {
              time: { type: 'number', description: 'Time in seconds on the scene clock' },
              properties: { type: 'object', description: `What the mask is at this key: ${MASK_KEYS_SENTENCE}.` },
              easing: { type: 'string', enum: [...KEYFRAME_EASINGS] },
            },
            required: ['time', 'properties'],
          },
        },
        options: {
          type: 'object',
          description: 'Animation options (Mode 1)',
          properties: {
            startTime: { type: 'number', description: 'Start time in seconds', default: 0 },
            duration: { type: 'number', description: 'Duration in seconds', default: 0.8 },
            easing: { type: 'string', enum: [...KEYFRAME_EASINGS], default: 'easeOut' },
            reversed: { type: 'boolean', description: 'Reverse animation (hide instead of reveal)', default: false },
            loop: { type: 'boolean', description: 'Loop the animation', default: false },
          },
        },
        maskOptions: {
          type: 'object',
          description: 'Mask shape options',
          properties: {
            points: { type: 'number', description: 'Number of points (star mask)' },
            innerRadius: { type: 'number', description: 'Inner radius ratio (star mask)' },
          },
        },
      },
      required: ['itemId'],
    },
  },

  {
    name: 'pinepaper_apply_custom_mask',
    annotations: {
      title: 'Apply Custom Mask',
      readOnlyHint: false,
      destructiveHint: false,
      idempotentHint: false,
      openWorldHint: false,
    },
    description: `Direct helper for applying custom keyframe-based masks.

USE WHEN:
- You need full control over mask animation
- Creating complex reveal sequences
- Building custom transitions

Requires maskType and keyframes array.

KEYFRAMES: time is in SECONDS on the scene clock. What moves the mask depends on its shape: ${MASK_KEYS_SENTENCE}. Keys that give none of these leave the mask still, and the result's warnings say so. A keyframe's easing shapes the move ARRIVING at it, so it has no effect on the first key.

COORDINATES: a 'rectangle' or 'rounded' mask's x / y are its TOP-LEFT corner (measured: {x:540, y:620, width:800, height:800} reads back as bounds [540, 620, 800, 800]) — unlike items, which are placed by their centre. Convert before masking an item you placed by centre.

PIVOT: a keyed rotation or scale turns the mask about the point it was drawn around, and x / y place that point. For a rectangle, circle, ellipse and hexagon that is the item's centre and the mask turns in place. A star, triangle and heart are not centred in their bounding box (a triangle's box centre sits about an eighth of the item's height above the item's centre): a current studio turns them about their drawn centre too, but an older studio pivots on the box centre, so they swing around that point and can clip a vertex. pinepaper_get_items reports the masked item's position as the box centre.`,
    inputSchema: {
      type: 'object',
      properties: {
        itemId: { type: 'string', description: 'Registry ID of the item to mask' },
        maskType: {
          type: 'string',
          enum: ['rectangle', 'circle', 'ellipse', 'star', 'triangle', 'hexagon', 'heart', 'rounded'],
          description: 'Mask shape type',
        },
        keyframes: {
          type: 'array',
          description: 'Keyframes defining the animation',
          items: {
            type: 'object',
            properties: {
              time: { type: 'number', description: 'Time in seconds on the scene clock' },
              properties: { type: 'object', description: 'What the mask is at this key, as said above.' },
              easing: { type: 'string', enum: [...KEYFRAME_EASINGS], description: 'Shapes the move arriving at this key.' },
            },
          },
        },
        maskOptions: {
          type: 'object',
          properties: {
            points: { type: 'number' },
            innerRadius: { type: 'number' },
          },
        },
      },
      required: ['itemId', 'maskType', 'keyframes'],
    },
  },

  {
    name: 'pinepaper_remove_mask',
    annotations: {
      title: 'Remove Mask',
      readOnlyHint: false,
      destructiveHint: true,
      idempotentHint: true,
      openWorldHint: false,
    },
    description: `Remove mask from an item, restoring original appearance.`,
    inputSchema: {
      type: 'object',
      properties: {
        itemId: { type: 'string', description: 'Registry ID of the masked item' },
      },
      required: ['itemId'],
    },
  },

  {
    name: 'pinepaper_get_animatable_properties',
    annotations: {
      title: 'Get Animatable Properties',
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
    description: `Which properties can be animated — on an ITEM, or on each mask type.

- With { itemId }: what THAT item can animate, filtered by its type, from the engine's own table. Each entry carries an 'interpolates' flag, and two of them are FALSE: content and blendMode are DISCRETE — they hold until the next keyframe rather than blending toward it. Treating content as tweenable is what makes every word in a cycler land half a beat early. The result also reports the default easing and every easing name the engine accepts.
- With no itemId: what each MASK shape can animate.

Needs a studio that publishes the item-side table; without one, the tool says so and pinepaper_keyframe_animate's own ANIMATABLE PROPERTIES section is the fallback.`,
    inputSchema: {
      type: 'object',
      properties: {
        itemId: { type: 'string', description: 'Ask about THIS item rather than the mask-type table. Answers what its own type can animate, and which of those are discrete.' },
      },
    },
  },

  {
    name: 'pinepaper_get_available_easings',
    annotations: {
      title: 'Get Available Easings',
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
    description: `[Utility] List the easing names the studio accepts: one table serves keyframes, masks, relations and the camera. Reads the live engine's list when it reports one.`,
    inputSchema: {
      type: 'object',
      properties: {},
    },
  },

  {
    name: 'pinepaper_get_mask_types',
    annotations: {
      title: 'Get Mask Types',
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
    description: `[Utility] Get available mask shape types.`,
    inputSchema: {
      type: 'object',
      properties: {},
    },
  },

  {
    name: 'pinepaper_get_mask_animations',
    annotations: {
      title: 'Get Mask Animations',
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
    description: `[Utility] Get available mask animation presets.`,
    inputSchema: {
      type: 'object',
      properties: {},
    },
  },

  // ---------------------------------------------------------------------------
  // LAYER 3 — PROPERTIES: CAMERA TOOLS
  // ---------------------------------------------------------------------------
  {
    name: 'pinepaper_camera_animate',
    annotations: {
      title: 'Camera Animate',
      readOnlyHint: false,
      destructiveHint: false,
      idempotentHint: false,
      openWorldHint: false,
    },
    description: `Animate camera with keyframe-based zoom, pan, and 3D tilt sequence for cinematic effects.

USE WHEN:
- Creating cinematic camera movements
- Building presentation zoom sequences
- Making dramatic reveals with camera motion
- Tour animations showing different parts of canvas

The camera follows a keyframe sequence. For an orbit-style camera (revolving
around a subject), add 4-8 keyframes around the pivot using pathMode: "arc"
with pivot + arcDirection on each segment. There is no separate "orbit" mode
— it is expressible as keyframes + arc paths.

KEYFRAME PROPERTIES:
- time: Time in seconds
- zoom: Zoom level (1=normal, 2=2x zoom in, 0.5=zoom out)
- focus: Camera target, resolved live against the scene graph. Accepts:
    [x, y]                         literal position
    'item id or name'              the item's centre (tracks the item as it moves); one that is not on the canvas is refused
    { item: 'id or name', offset: [dx, dy] } item centre + offset
- center: [x, y] — legacy alias, honored only when focus is absent
- pitch / yaw: 3D tilt in degrees. Rendered by studio builds that support camera tilt; on others they are accepted with NO visible effect — the result's tiltRenders says which this studio is, and a note appears when a tilt would be invisible.
- easing: Timing function for the move LEAVING this keyframe (any name pinepaper_get_available_easings lists, or a cubic-bezier). Put it on the keyframe a move starts from: on the last keyframe it has no effect, and the result says so. This is the opposite of pinepaper_keyframe_animate, where an easing shapes the move arriving at its key.

CURVED INTER-KEYFRAME PATHS (optional; default is linear):
- pathOut: [dx, dy] — bezier tangent handle when LEAVING this keyframe
- pathIn:  [dx, dy] — bezier tangent handle when ARRIVING at this keyframe
    Either handle alone promotes the segment to a cubic bezier.
- pathMode: 'arc' — arc around a pivot. Requires pivot: [x, y]; optional arcDirection: 'ccw'|'cw'
- pathMode: 'custom' + path: 'M x y C ...' — sample any SVG path string (falls back to linear when Paper.js is unavailable)
Endpoints always match the resolved focus of each keyframe — handles only shape the curve between them.

EXAMPLE (with 3D tilt):
{
  "duration": 6,
  "loop": true,
  "fov": 60,
  "keyframes": [
    { "time": 0, "zoom": 1, "focus": [400, 300], "pitch": 0, "yaw": 0, "easing": "easeInOut" },
    { "time": 2, "zoom": 2, "focus": "hero-character", "pitch": 12, "yaw": -5, "easing": "easeOut" },
    { "time": 4, "zoom": 2, "focus": { "item": "villain", "offset": [0, -40] }, "pitch": 8, "yaw": 3, "easing": "easeInOut" },
    { "time": 6, "zoom": 1, "focus": [400, 300], "pitch": 0, "yaw": 0 }
  ]
}

EXAMPLE (curved arc between waypoints):
{
  "duration": 4,
  "keyframes": [
    { "time": 0, "zoom": 1, "focus": [200, 300], "pathOut": [120, -60] },
    { "time": 2, "zoom": 1.5, "focus": [800, 300], "pathIn": [-120, -60], "pathMode": "arc", "pivot": [500, 450], "arcDirection": "ccw" },
    { "time": 4, "zoom": 1, "focus": [200, 300] }
  ]
}`,
    inputSchema: {
      type: 'object',
      properties: {
        keyframes: {
          type: 'array',
          description: 'Array of camera keyframes',
          items: {
            type: 'object',
            properties: {
              time: { type: 'number', description: 'Time in seconds' },
              zoom: { type: 'number', description: 'Zoom level (1=normal, 2=2x zoom in)' },
              focus: {
                description: 'Camera target, resolved live against the scene graph. Accepts [x, y], an item id or name, or { item: "id or name", offset: [dx, dy] }. Takes precedence over center.',
              },
              center: {
                type: 'array',
                items: { type: 'number' },
                description: 'Legacy view center [x, y] — honored only when focus is absent',
              },
              pitch: { type: 'number', description: '3D tilt in degrees — rendered where the studio supports camera tilt (result.tiltRenders).' },
              yaw: { type: 'number', description: '3D rotation in degrees — rendered where the studio supports camera tilt (result.tiltRenders).' },
              easing: {
                ...KEYFRAME_EASING_JSON_SCHEMA,
                description: 'A name, or a custom cubic-bezier [x1, y1, x2, y2] — x in 0..1, y may exceed 0..1 for overshoot.',
              },
              pathOut: {
                type: 'array',
                items: { type: 'number' },
                description: 'Bezier tangent handle [dx, dy] when leaving this keyframe. Promotes segment to cubic bezier.',
              },
              pathIn: {
                type: 'array',
                items: { type: 'number' },
                description: 'Bezier tangent handle [dx, dy] when arriving at this keyframe. Promotes segment to cubic bezier.',
              },
              pathMode: {
                type: 'string',
                enum: ['arc', 'custom'],
                description: 'arc: curve around pivot (requires pivot). custom: sample an SVG path (requires path).',
              },
              pivot: {
                type: 'array',
                items: { type: 'number' },
                description: 'Arc center [x, y] when pathMode is "arc"',
              },
              arcDirection: {
                type: 'string',
                enum: ['ccw', 'cw'],
                description: 'Arc sweep direction when pathMode is "arc" (default: ccw)',
              },
              path: {
                type: 'string',
                description: 'SVG path string (e.g. "M 100 200 C 150 100 350 100 400 200") when pathMode is "custom"',
              },
            },
          },
        },
        duration: { type: 'number', description: 'Total animation duration in seconds. Optional: omitted, the camera runs to its last keyframe.' },
        loop: { type: 'boolean', description: 'Loop the animation' },
        delay: { type: 'number', description: 'Delay before animation starts' },
        fov: { type: 'number', description: 'Field of view in degrees for 3D perspective (default: 60)' },
      },
      required: ['keyframes'],
    },
  },
  {
    name: 'pinepaper_camera',
    annotations: {
      title: 'Camera Control',
      readOnlyHint: false,
      destructiveHint: false,
      idempotentHint: false,
      openWorldHint: false,
    },
    description: `Camera control: zoom, pan, move, reset, stop, get state. Single action-dispatched tool replaces six thin wrappers. For keyframe walkthroughs / 3D pitch+yaw / curved paths, use pinepaper_camera_animate (a separate, richer tool).

ACTIONS:
- zoom    — { direction: "in"|"out", level?: number, duration?: number }
            level defaults to 2 (in) or 0.5 (out). duration default 0.5s.
- pan     — { direction?: "left"|"right"|"up"|"down", amount?: number, x?: number, y?: number, duration?: number }
            Either direction+amount (default 100px) OR x+y for panTo.
- move_to — { x, y, zoom, duration?: number }
            Combined zoom + pan in one motion.
- reset   — { duration?: number }
            Back to center + zoom 1.
- stop    — {}
            Cancel any active animation.
- state   — {}
            Returns { zoom, center, isAnimating }.
- fit_view — {}
            Fit canvas content to the viewport (calls app.fitView()).

EXAMPLES:
{ action: "zoom", direction: "in", level: 2.5 }
{ action: "pan", x: 200, y: 200, duration: 1 }
{ action: "move_to", x: 600, y: 400, zoom: 2 }
{ action: "reset" }
{ action: "state" }`,
    inputSchema: {
      type: 'object',
      properties: {
        action: {
          type: 'string',
          enum: ['zoom', 'pan', 'move_to', 'reset', 'stop', 'state', 'fit_view'],
          description: 'Camera action to perform',
        },
        direction: {
          type: 'string',
          description: 'For zoom: "in"|"out". For pan: "left"|"right"|"up"|"down".',
        },
        level: { type: 'number', description: 'Zoom level (zoom action; default 2 for in, 0.5 for out)' },
        amount: { type: 'number', description: 'Pixels to pan (pan action with direction; default 100)' },
        x: { type: 'number', description: 'Target X coordinate (pan with x+y, or move_to)' },
        y: { type: 'number', description: 'Target Y coordinate (pan with x+y, or move_to)' },
        zoom: { type: 'number', description: 'Target zoom level (move_to)' },
        duration: { type: 'number', description: 'Animation duration in seconds (default 0.5)' },
      },
      required: ['action'],
    },
  },

  // ---------------------------------------------------------------------------
  // LAYER 4 — COMPOSITIONS: SCENE TOOLS
  // ---------------------------------------------------------------------------
  {
    name: 'pinepaper_create_scene',
    annotations: {
      title: 'Create Scene',
      readOnlyHint: false,
      destructiveHint: false,
      idempotentHint: false,
      openWorldHint: false,
    },
    description: `Create a complete scene with multiple items, relations, and animations in a single operation. This is the MOST EFFICIENT way to create complex animated scenes.

USE WHEN:
- Creating a solar system, bouncing balls, or any multi-item animated scene
- User describes a scene with multiple related elements
- Performance is important (reduces 4+ tool calls to 1)
- Setting up multiple items that will interact with each other

ADVANTAGES:
- 4-8x faster than calling individual tools
- Single undo step for entire scene
- Automatic name-to-ID mapping for relations
- Cleaner, more atomic scene creation

HOW IT WORKS:
1. Define items with "name" references (e.g., "sun", "earth", "moon")
2. Define relations using those names (e.g., source: "earth", target: "sun")
3. Define animations using names (e.g., target: "sun", type: "pulse")
4. The server creates all items, then establishes relations and animations

EXAMPLE - Solar System:
{
  "backgroundColor": "#0a0a0a",
  "items": [
    { "name": "sun", "itemType": "circle", "position": {"x": 400, "y": 300}, "properties": {"radius": 50, "color": "#fbbf24"} },
    { "name": "earth", "itemType": "circle", "position": {"x": 550, "y": 300}, "properties": {"radius": 20, "color": "#3b82f6"} },
    { "name": "moon", "itemType": "circle", "position": {"x": 590, "y": 300}, "properties": {"radius": 8, "color": "#9ca3af"} }
  ],
  "relations": [
    { "source": "earth", "target": "sun", "type": "orbits", "params": {"radius": 150, "speed": 0.5} },
    { "source": "moon", "target": "earth", "type": "orbits", "params": {"radius": 40, "speed": 1.5} }
  ],
  "animations": [
    { "target": "sun", "type": "pulse", "speed": 0.3 }
  ]
}

EXAMPLE - Bouncing Balls:
{
  "backgroundColor": "#1e293b",
  "items": [
    { "name": "ball1", "itemType": "circle", "position": {"x": 200, "y": 300}, "properties": {"radius": 30, "color": "#ef4444"} },
    { "name": "ball2", "itemType": "circle", "position": {"x": 400, "y": 300}, "properties": {"radius": 30, "color": "#22c55e"} },
    { "name": "ball3", "itemType": "circle", "position": {"x": 600, "y": 300}, "properties": {"radius": 30, "color": "#3b82f6"} }
  ],
  "animations": [
    { "target": "ball1", "type": "bounce", "speed": 1.0 },
    { "target": "ball2", "type": "bounce", "speed": 0.8 },
    { "target": "ball3", "type": "bounce", "speed": 1.2 }
  ]
}

SUPPORTED ITEM TYPES: text, circle, star, rectangle, triangle, polygon, ellipse, path, line, arc
SUPPORTED RELATIONS: orbits, follows, attached_to, maintains_distance, points_at, mirrors, parallax, bounds_to, animates, grows_from, staggered_with, indicates, circumscribes, wave_through, camera_follows, camera_animates, morphs_to, group_morphs_to, moves_along_path, is_midpoint_of, lies_on_line, is_centroid_of, is_circumcenter_of, concentric_with, construction_reveal
SUPPORTED ANIMATIONS: bounce, breathe, fade, glow, jelly, path, pulse, rotate, scrollDown, scrollLeft, scrollRight, scrollUp, shake, slideLeftRight, slideUpDown, swing, typewriter, wobble`,
    inputSchema: {
      type: 'object',
      properties: {
        name: {
          type: 'string',
          description: 'Optional scene name',
        },
        width: {
          type: 'number',
          description: 'Optional canvas width in pixels (100-16384)',
        },
        height: {
          type: 'number',
          description: 'Optional canvas height in pixels (100-16384)',
        },
        canvasPreset: {
          type: 'string',
          description: 'Optional canvas size preset (e.g. "4k", "youtube", "instagram")',
        },
        items: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              name: {
                type: 'string',
                description: 'Reference name for this item (used in relations/animations)',
              },
              itemType: {
                type: 'string',
                enum: [...ItemTypeSchema.options],
                description: 'Type of item to create. Every type the engine has.',
              },
              position: {
                type: 'object',
                properties: {
                  x: { type: 'number' },
                  y: { type: 'number' },
                },
                description: 'Position on canvas',
              },
              properties: {
                type: 'object',
                description: 'Item-specific properties (color, radius, content, etc.)',
                additionalProperties: true,
              },
            },
            required: ['name', 'itemType'],
          },
          description: 'Array of items to create with reference names',
        },
        relations: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              source: { type: 'string', description: 'Name of source item' },
              target: { type: 'string', description: 'Name of target item' },
              type: {
                type: 'string',
                enum: [...RelationTypeSchema.options],
              },
              params: {
                type: 'object',
                description: 'Relation parameters (radius, speed, distance, etc.)',
                additionalProperties: true,
              },
            },
            required: ['source', 'target', 'type'],
          },
          description: 'Relations between items',
        },
        animations: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              target: { type: 'string', description: 'Name of item to animate' },
              type: {
                type: 'string',
                enum: ['bounce', 'breathe', 'fade', 'glow', 'jelly', 'path', 'pulse', 'rotate', 'scrollDown', 'scrollLeft', 'scrollRight', 'scrollUp', 'shake', 'slideLeftRight', 'slideUpDown', 'swing', 'typewriter', 'wobble'],
              },
              speed: { type: 'number', description: 'Animation speed (default: 1.0)' },
              params: {
                type: 'object',
                description: 'Animation-specific parameters',
                additionalProperties: true,
              },
            },
            required: ['target', 'type'],
          },
          description: 'Animations to apply to items',
        },
        backgroundColor: {
          type: 'string',
          description: 'Background color for the scene (hex, rgb, or named)',
        },
        backgroundGenerator: {
          type: 'string',
          description: 'Name of generator to use for background (e.g., "drawSunburst")',
        },
        clearFirst: {
          type: 'boolean',
          description: 'Clear canvas before creating scene (default: true)',
        },
      },
      required: [],
    },
  },

  // --- Scene Management ---
  {
    name: 'pinepaper_manage_scenes',
    annotations: {
      title: 'Manage Scenes',
      readOnlyHint: false,
      destructiveHint: true,
      idempotentHint: false,
      openWorldHint: false,
    },
    description: `Manage multiple saved scenes (canvas snapshots). Save, load, organize, and transfer scenes for multi-scene storyboards and presentations.

ACTIONS:
- save: Save current canvas state as a named scene. Params: name (string)
- load: Load a saved scene onto canvas. Params: sceneId, transition (none|fade|zoom-in|zoom-out)
- list: List all saved scenes with metadata
- delete: Delete a scene. Params: sceneId
- rename: Rename a scene. Params: sceneId, name
- duplicate: Clone a scene. Params: sceneId
- reorder: Reorder scenes. Params: sceneIds (ordered array)
- info: Get scene details. Params: sceneId
- export: Export all scenes as JSON
- import: Import scenes from JSON. Params: scenesJson, merge (boolean)

WORKFLOW — Multi-Scene Storyboard:
1. Create your first scene → save(name: "Intro")
2. Clear canvas, create second scene → save(name: "Chapter 1")
3. Repeat for all scenes
4. Use pinepaper_scene_playback to play them as a slideshow`,
    inputSchema: {
      type: 'object',
      properties: {
        action: {
          type: 'string',
          enum: ['save', 'load', 'list', 'delete', 'rename', 'duplicate', 'reorder', 'info', 'export', 'import'],
          description: 'Scene management action',
        },
        name: { type: 'string', description: 'Scene name (for save, rename)' },
        sceneId: { type: 'string', description: 'Scene identifier (for load, delete, rename, duplicate, info)' },
        transition: {
          type: 'string',
          enum: ['none', 'fade', 'zoom-in', 'zoom-out'],
          description: 'Transition effect when loading a scene',
        },
        sceneIds: {
          type: 'array',
          items: { type: 'string' },
          description: 'Ordered array of scene IDs (for reorder)',
        },
        scenesJson: { type: 'string', description: 'JSON string of scenes to import' },
        merge: { type: 'boolean', description: 'Merge with existing scenes on import (default: replace)' },
      },
      required: ['action'],
    },
  },
  {
    name: 'pinepaper_scene_playback',
    annotations: {
      title: 'Scene Playback',
      readOnlyHint: false,
      destructiveHint: false,
      idempotentHint: false,
      openWorldHint: false,
    },
    description: `Control sequential scene chain playback — play saved scenes as a slideshow presentation.

ACTIONS:
- create_chain: Create a playback chain from scene IDs. Params: sceneIds (array), loop (bool), autoPlay (bool), defaultDuration (seconds), defaultTransition (none|fade|zoom-in|zoom-out), transitionDuration (seconds)
- play: Start playing the chain
- pause: Pause playback
- resume: Resume paused playback
- stop: Stop playback and reset
- toggle_loop: Enable/disable looping. Params: enabled (bool)
- jump: Jump to specific scene index. Params: index (0-based)

NOTE: defaultDuration and transitionDuration are in SECONDS (converted to ms internally).

EXAMPLE — Slideshow:
1. Save 3 scenes with pinepaper_manage_scenes
2. create_chain with sceneIds, defaultDuration: 5, loop: true
3. play`,
    inputSchema: {
      type: 'object',
      properties: {
        cutSound: { description: "create_chain: a sound at every cut — a catalogue name, or {sound, gain?, offset? (s)}. The scene_cut event also fires at each cut.", oneOf: [{ type: 'string' }, { type: 'object', additionalProperties: true }] },
        action: {
          type: 'string',
          enum: ['create_chain', 'play', 'pause', 'resume', 'stop', 'toggle_loop', 'jump'],
          description: 'Playback control action',
        },
        sceneIds: {
          type: 'array',
          items: { type: 'string' },
          description: 'Scene IDs for the chain (create_chain)',
        },
        loop: { type: 'boolean', description: 'Loop the chain (create_chain)' },
        autoPlay: { type: 'boolean', description: 'Start playing immediately (create_chain)' },
        defaultDuration: { type: 'number', description: 'Duration per scene in seconds (create_chain)' },
        defaultTransition: {
          type: 'string',
          enum: ['none', 'fade', 'zoom-in', 'zoom-out'],
          description: 'Default transition between scenes',
        },
        transitionDuration: { type: 'number', description: 'Transition duration in seconds (create_chain)' },
        enabled: { type: 'boolean', description: 'Enable/disable loop (toggle_loop)' },
        index: { type: 'number', description: '0-based scene index (jump)' },
      },
      required: ['action'],
    },
  },
  {
    name: 'pinepaper_sequence',
    annotations: {
      title: 'Timeline Sequencing (Relative Positions)',
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
    description: `Work out WHEN clips start, said relative to each other instead of in absolute seconds. A pure planner — it computes times and touches nothing on the canvas. (For revealing a geometric construction step by step, that is pinepaper_construction_sequence, a different tool.)

Nobody thinks "the subtitle starts at 1.85s"; they think "a quarter of a second after the title finishes". This resolves the second into the first, and re-resolves it when an earlier clip changes length.

ACTIONS:
- place: thread a whole run of clips, each resolved against the ones before it. Returns { placed: [{start, end, duration}], labels, duration }.
- resolve: answer a single position spec against a context you supply.
- list_forms: the accepted grammar, each form with what it means.

POSITION FORMS:
- 3 — exactly 3s from the start of the timeline
- "<" / ">" — when the previous clip STARTED / ENDED
- "<2" / ">2" — 2s after the previous clip started / ended
- "+=1" / "-=1" — 1s after the timeline ends (a gap) / 1s before it (an overlap)
- "intro" / "intro+=0.5" — at a label, or half a second after it
- omitted — append at the end, which is what appending has always meant

THE ONE THING TO GET RIGHT: a percentage means different things in different forms.
- "-=25%" and "+=25%" scale against the clip BEING INSERTED — "overlap the previous clip by a quarter of MY length".
- "<25%" and ">25%" scale against the PREVIOUS clip — "start a quarter of the way THROUGH it".
They agree only when the two clips are the same length, which is rarely, and getting it backwards yields timings that look almost right.

A label names the moment a clip STARTS, so "label+=0" lands on the clip rather than skipping it. The timeline only ever grows — placing something early with "-=" never pulls the end back.

EXAMPLE:
{
  "action": "place",
  "clips": [
    { "id": "title",    "duration": 2, "label": "intro" },
    { "id": "subtitle", "duration": 4, "position": "-=25%" },
    { "id": "cta",      "duration": 1, "position": "intro+=0.5" }
  ]
}`,
    inputSchema: {
      type: 'object',
      properties: {
        action: {
          type: 'string',
          enum: ['place', 'resolve', 'list_forms'],
          description: 'place (a run of clips), resolve (one position), or list_forms (default: place)',
        },
        clips: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              id: { type: 'string', description: 'Your own name for the clip — echoed back on the placement' },
              duration: { type: 'number', description: 'How long the clip runs, in seconds' },
              position: {
                anyOf: [{ type: 'number' }, { type: 'string' }],
                description: 'Where it starts. Omit to append at the end of the run so far.',
              },
              label: { type: 'string', description: 'Name this moment for later clips to position against. Marks where the clip STARTS.' },
            },
            required: ['duration'],
          },
          description: 'place: the run of clips, in order',
        },
        position: {
          anyOf: [{ type: 'number' }, { type: 'string' }],
          description: 'resolve: the single position spec to resolve',
        },
        context: {
          type: 'object',
          properties: {
            timelineEnd: { type: 'number', description: 'Where the timeline currently ends — what "+=1" counts from' },
            prevStart: { type: 'number', description: 'Start of the most recent clip — what "<" means' },
            prevEnd: { type: 'number', description: 'End of the most recent clip — what ">" means' },
            insertDuration: { type: 'number', description: 'Duration of the clip being placed — the basis for a "+=25%" percentage' },
          },
          description: 'resolve: what the spec is measured against',
        },
        labels: {
          type: 'object',
          additionalProperties: { type: 'number' },
          description: 'Named moments in seconds, addressable as "name" or "name+=0.5"',
        },
        startAt: { type: 'number', description: 'place: where the run begins (default 0)' },
      },
    },
  },
  {
    name: 'pinepaper_pattern',
    annotations: {
      title: 'Pattern',
      readOnlyHint: false,
      destructiveHint: true,
      idempotentHint: false,
      openWorldHint: false,
    },
    description: `Move many items with ONE stored declaration instead of a keyframe track on each: a wave running through a row of letters, a stagger spreading across a grid. The pattern is kept as a node: change its amplitude once and every member follows; remove it and the members go back to where they were. It is saved with the scene, undone as one step and restored on load.

KINDS:
- phase_wave — members move on a sine, each a phase later than the one before. params: property ('y' default, 'x', 'rotation', 'opacity'), amplitude (px, degrees or 0..1), period (seconds per cycle), wavelength (members per full cycle), phase (radians). window { from, to } limits when it plays; time counts from \`from\`.
- stagger — each member's animationDelay, derived from its place. params: step (s between neighbours), start (s), order: index | reverse | center | edges.
- ring / orbit (the same motion) — members spaced evenly round a circle that turns. params: center ([x, y] or {x, y}; default 960, 540), target (an item id or name: the centre follows it), radius (px, default 200), period (seconds per turn, default 6), phase (RADIANS, the first member's angle), direction (1 clockwise, -1 or 'ccw'). Each member's own position is overwritten while it plays and comes back when the pattern is removed. window as for phase_wave.
- STACKING. phase_wave patterns on the same member and property add their offsets to one shared base on the current studio, so sequenced windows combine without drift (an older studio re-based them on each other's writes and could leave the member displaced: there, give a member one pattern per property and sequence by modifying its params and window). ring and orbit write the member's absolute position, so two of them on one member conflict: give each member one ring or orbit.

MEMBERS — by names (a '*' matches any run: "letter-*"), ids, or a tag, in the order they are given; an array is taken as ids or names. A name that matches nothing is reported in the result, not ignored.

ACTIONS: create (needs id, kind, members) · modify (id + params, members or window) · remove (id) · list · get (id: the pattern and the items it holds).

EXAMPLE — a word waving, letter after letter:
{ "action": "create", "id": "wave", "kind": "phase_wave", "members": { "names": "letter-*" }, "params": { "amplitude": 12, "period": 1.2, "wavelength": 6 } }`,
    inputSchema: {
      type: 'object',
      properties: {
        action: { type: 'string', enum: ['create', 'modify', 'remove', 'list', 'get'], description: 'create · modify · remove · list · get' },
        id: { type: 'string', description: "the pattern's name; required except for list" },
        kind: { type: 'string', enum: [...PATTERN_KINDS], description: 'create: ' + PATTERN_KINDS.join(', ') },
        members: {
          description: 'which items: an array of ids or names, or { ids, names, tag }',
          oneOf: [
            { type: 'array', items: { type: 'string' } },
            {
              type: 'object',
              properties: {
                ids: { type: 'array', items: { type: 'string' } },
                names: { oneOf: [{ type: 'string' }, { type: 'array', items: { type: 'string' } }] },
                tag: { type: 'string' },
              },
            },
          ],
        },
        params: { type: 'object', description: 'phase_wave: property, amplitude, period, wavelength, phase · stagger: step, start, order · ring / orbit: center, target, radius, period, phase, direction' },
        window: {
          type: ['object', 'null'],
          properties: {
            from: { type: 'number' },
            to: { type: 'number' },
            startTime: { type: 'number' },
            endTime: { type: 'number' },
          },
          description: 'phase_wave, ring, orbit: when it plays, in scene seconds',
        },
      },
      required: ['action'],
    },
  },
  {
    name: 'pinepaper_stagger',
    annotations: {
      title: 'Stagger',
      readOnlyHint: false,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
    description: `Shape a delay across many items. What makes a stagger read as designed rather than as a queue is where it STARTS and how it SPREADS — a grid lighting up outward from the centre, a row converging from both edges.

Delays go where each kind of animation reads them: loop presets take animationDelay, and an item that already has a KEYFRAME track has that track's start offset (timeOffset) shifted by its delay — so apply the stagger after the keyframes, and re-applying replaces the shift rather than adding to it. The result's shiftedKeyframeTracks says how many tracks moved.

ACTIONS:
- apply: write the delays onto real items, in the order you list them (row-major for a grid).
- preview: the delays for a count, without touching the canvas.
- list_origins: the origins, each with what it means.

each VS amount — alternatives, not a pair:
- each fixes the gap between NEIGHBOURS, so more items make a longer sequence.
- amount fixes the TOTAL, so more items crowd together. It overrides each.

ORIGINS (from):
- start — the first item goes first, in order. The plain queue.
- end — the last goes first; the sequence runs backwards.
- center — spreads outward from the middle of the run or grid.
- edges — starts at both ends at once and converges on the middle.
- random — a shuffled ORDER, not random delays: every item still lands on one of the same slots, so the rhythm survives. Seeded.
from also takes an item index, or [fx, fy] fractions for a grid ([0.5, 0.5] is the centre).

ease distributes the START TIMES. It is not the items' own animation curve.

EXAMPLE — a 3x3 grid lighting up from the middle:
{ "action": "apply", "itemIds": ["a","b","c","d","e","f","g","h","i"], "opts": { "each": 0.1, "from": "center", "grid": [3, 3] } }`,
    inputSchema: {
      type: 'object',
      properties: {
        action: {
          type: 'string',
          enum: ['apply', 'preview', 'list_origins'],
          description: 'apply (to items), preview (delays only), or list_origins (default: apply)',
        },
        itemIds: {
          type: 'array',
          items: { type: 'string' },
          description: 'apply: registry IDs in the order the stagger should follow (row-major for a grid)',
        },
        count: { type: 'number', description: 'preview: how many items to compute delays for' },
        opts: {
          type: 'object',
          properties: {
            each: { type: 'number', description: 'Seconds between neighbours (default 0.1)' },
            amount: { type: 'number', description: 'Total seconds for the whole run — overrides each' },
            from: {
              anyOf: [
                { type: 'string', enum: ['start', 'end', 'center', 'edges', 'random'] },
                { type: 'number' },
                { type: 'array', items: { type: 'number' } },
              ],
              description: 'Named origin, an item index, or [fx, fy] fractions for a grid',
            },
            grid: { type: 'array', items: { type: 'number' }, description: '[rows, columns] for a 2D stagger' },
            axis: { type: 'string', enum: ['x', 'y'], description: 'Restrict a grid stagger to one axis' },
            ease: {
              type: 'string',
              enum: ['linear', 'easeIn', 'easeOut', 'easeInOut', 'easeInCubic', 'easeOutCubic'],
              description: "Curve that distributes the START TIMES — not the items' own animation",
            },
            seed: { type: 'number', description: "from: 'random' — same seed, same shuffle (default 1)" },
          },
          description: 'Shape of the stagger',
        },
      },
    },
  },
  {
    name: 'pinepaper_flip',
    annotations: {
      title: 'Flip (Derived Transition)',
      readOnlyHint: false,
      destructiveHint: false,
      idempotentHint: false,
      openWorldHint: false,
    },
    description: `Animate a layout change WITHOUT describing the motion. Every other animation tool asks you to say what the movement is; this asks the opposite — record where things are, rearrange them however you like, and the transition is derived from the difference.

That is what makes it usable for changes nobody could enumerate in advance: a re-sort, an auto-layout pass, a filter, a drag.

THE ORDER MATTERS:
1. action: 'record' — capture the current positions.
2. Rearrange, with any tools you like (move, align, sort, re-layout).
3. action: 'apply' — the motion between the two states is worked out and written.

Recording after the change, or skipping step 2, produces nothing to animate.

It writes ordinary keyframes, so the transition scrubs on the timeline, exports through the MP4 / SMIL / Lottie paths, and survives a reload. Only properties that ACTUALLY changed are written — a track that also pinned the unchanged ones would fight anything else animating them, and a flip of position would quietly freeze an item's own pulse.

Rotation is compared on the shortest arc: 359 to 1 degrees is a two-degree move, not a near-full spin the wrong way.

READ THE RESULT: 'entered' are items that appeared during the change and were given an entrance rather than popping in. 'left' are items that went away — they cannot be animated out, because they are already gone. Remove things AFTER the flip, not before.

EXAMPLE:
{ "action": "apply", "duration": 0.6, "easing": "easeInOut", "stagger": { "each": 0.05, "from": "center" } }`,
    inputSchema: {
      type: 'object',
      properties: {
        action: {
          type: 'string',
          enum: ['record', 'apply'],
          description: "'record' before the change, 'apply' after it (default: record)",
        },
        itemIds: {
          type: 'array',
          items: { type: 'string' },
          description: 'record: which items to capture (defaults to everything on the item layer)',
        },
        duration: { type: 'number', description: 'apply: seconds the transition runs' },
        easing: { type: 'string', enum: [...ENGINE_EASING_NAMES], description: 'apply: named easing for the generated keyframes (default easeInOut)' },
        enter: { type: 'string', enum: [...FLIP_ENTRANCES], description: 'apply: how items that appeared during the change come in: fade (default), scale (grow from nothing), none (there at once)' },
        stagger: {
          type: 'object',
          properties: {
            each: { type: 'number', description: 'Seconds between neighbours' },
            amount: { type: 'number', description: 'Total seconds for the whole run — overrides each' },
            from: {
              anyOf: [
                { type: 'string', enum: ['start', 'end', 'center', 'edges', 'random'] },
                { type: 'number' },
                { type: 'array', items: { type: 'number' } },
              ],
              description: 'Named origin, an item index, or [fx, fy] fractions for a grid',
            },
            grid: { type: 'array', items: { type: 'number' }, description: '[rows, columns]' },
            axis: { type: 'string', enum: ['x', 'y'], description: 'Restrict a grid stagger to one axis' },
            ease: {
              type: 'string',
              enum: ['linear', 'easeIn', 'easeOut', 'easeInOut', 'easeInCubic', 'easeOutCubic'],
              description: 'Curve that distributes the START TIMES',
            },
            seed: { type: 'number', description: 'Seed for the random origin' },
          },
          description: "apply: stagger the transition across the items, in the items' own order",
        },
      },
    },
  },
  {
    name: 'pinepaper_scene_graph',
    annotations: {
      title: 'Scene Graph (Interactive Stories / Quizzes)',
      readOnlyHint: false,
      destructiveHint: false,
      idempotentHint: false,
      openWorldHint: false,
    },
    description: `Create an interactive multi-node story or quiz card graph. Compiles cards, answer buttons, click-to-event routing, exclusive-group mutex visibility, and scoring into native items and relations.

ACTIONS:
- create (default): build the graph on the canvas.
- validate: run the same structural check WITHOUT drawing anything. Returns errors, warnings, the nodes reachable from start, and any cycles. Cheap — use it on a graph you generated before committing a canvas full of cards to it.

HOW IT WORKS:
1. Provide a graph with nodes and choices (start node, question cards with answers pointing to other node IDs, end cards with outcome text).
2. The engine compiles the card stack, creates panel rectangles and styled text items, wires on_click_fire -> event -> on_event_set_active relations, and binds active card mutex state.
3. If scoreItemId is provided, correct answers automatically wire on_event_increment to track score.

TWO WAYS OUT OF A CARD: 'answers' waits for a click (a quiz). 'next' advances on its own after 'duration' seconds (a linear story beat). Every non-terminal node needs one or the other, or the player is stuck; mark outcome cards kind: 'end'.

READ THE RESULT: 'failed' counts relations that did not wire. A graph can render completely and still be inert, and that count is the only thing that says so. 'cycles' reports loops — legitimate for a retry, an accidental one is a game that never ends.

EXAMPLE — Interactive Quiz:
{
  "graph": {
    "start": "q1",
    "nodes": [
      {
        "id": "q1",
        "prompt": "Which planet is known as the Red Planet?",
        "answers": [
          { "text": "Mars", "correct": true, "to": "win" },
          { "text": "Venus", "to": "lose" }
        ]
      },
      { "id": "win", "kind": "end", "text": "Correct! Mars is rich in iron oxide." },
      { "id": "lose", "kind": "end", "text": "Not quite! Mars is the Red Planet." }
    ]
  },
  "opts": {
    "style": { "panelColor": "#1E1B4B", "textColor": "#F8FAFC", "answerColor": "#93C5FD" }
  }
}`,
    inputSchema: {
      type: 'object',
      properties: {
        action: {
          type: 'string',
          enum: ['create', 'validate'],
          description: "'create' builds it (default) · 'validate' checks it without drawing",
        },
        graph: {
          type: 'object',
          properties: {
            start: { type: 'string', description: 'Initial active node id' },
            nodes: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  id: { type: 'string', description: 'Unique node id' },
                  prompt: { type: 'string', description: 'Prompt text for question cards' },
                  text: { type: 'string', description: 'Text for message/end cards' },
                  kind: { type: 'string', enum: ['node', 'card', 'end'], description: "Card kind: 'node'/'card' (content) or 'end' (terminal)" },
                  answers: {
                    type: 'array',
                    items: {
                      type: 'object',
                      properties: {
                        text: { type: 'string', description: 'Answer button text' },
                        correct: { type: 'boolean', description: 'Is correct answer' },
                        to: { type: 'string', description: 'Destination node id' },
                      },
                      required: ['text', 'to'],
                    },
                    description: 'Interactive answer buttons — the card waits for a click',
                  },
                  next: { type: 'string', description: 'Unconditional destination — the card auto-advances instead of waiting for a click. Use INSTEAD of answers.' },
                  duration: { type: 'number', description: 'Seconds the card holds before `next` fires (default 3). Ignored without `next`.' },
                  outcome: { type: 'string', enum: ['win', 'lose'], description: 'Force a terminal node\u2019s outcome. Without it the engine infers it from the wording, which only works in English.' },
                },
                required: ['id'],
              },
              description: 'List of graph nodes',
            },
          },
          required: ['nodes'],
          description: 'Scene graph definition',
        },
        opts: {
          type: 'object',
          properties: {
            width: { type: 'number', description: 'Layout width' },
            height: { type: 'number', description: 'Layout height' },
            centerX: { type: 'number', description: 'Center X coordinate' },
            centerY: { type: 'number', description: 'Center Y coordinate' },
            groupName: { type: 'string', description: 'Seed / prefix for IDs' },
            scoreItemId: { type: 'string', description: 'Scoreboard item ID to increment on correct answers' },
            subject: { type: 'string', description: "Theme of the piece, folded into each card's text-effect selection (e.g. 'space exploration')" },
            plain: { type: 'boolean', description: 'Plain mode without entrance/text effects' },
            style: {
              type: 'object',
              properties: {
                panelColor: { type: 'string', description: 'Card panel background color' },
                textColor: { type: 'string', description: 'Card text color' },
                answerColor: { type: 'string', description: 'Answer button text color' },
                headlineSize: { type: 'number', description: 'Prompt font size' },
                bodySize: { type: 'number', description: 'Answer/body font size' },
              },
            },
          },
          description: 'Layout and styling options',
        },
      },
      required: ['graph'],
    },
  },

  // ---------------------------------------------------------------------------
  // LAYER 4 — COMPOSITIONS: SELECTION, TRANSFORM & HISTORY TOOLS
  // ---------------------------------------------------------------------------
  {
    name: 'pinepaper_selection',
    annotations: {
      title: 'Selection',
      readOnlyHint: false,
      destructiveHint: true,
      idempotentHint: false,
      openWorldHint: false,
    },
    description: `Manage item selection on canvas.

ACTIONS:
- select: Select items by ID. Params: itemIds (string[]), mode (replace|add|remove)
- select_all: Select all items on canvas
- deselect_all: Clear selection
- get: Get currently selected items with bounds
- delete_selected: Delete all selected items`,
    inputSchema: {
      type: 'object',
      properties: {
        action: {
          type: 'string',
          enum: ['select', 'select_all', 'deselect_all', 'get', 'delete_selected'],
          description: 'Selection action',
        },
        itemIds: {
          type: 'array',
          items: { type: 'string' },
          description: 'Item IDs to select (for select action)',
        },
        mode: {
          type: 'string',
          enum: ['replace', 'add', 'remove'],
          description: 'Selection mode: replace (default), add to, or remove from current selection',
        },
      },
      required: ['action'],
    },
  },
  {
    name: 'pinepaper_transform',
    annotations: {
      title: 'Transform',
      readOnlyHint: false,
      destructiveHint: false,
      idempotentHint: false,
      openWorldHint: false,
    },
    description: `Transform items: fit to the canvas, nudge position, flip, or change z-order.

ACTIONS:
- fit: Scale + centre an item to the EXPORT FRAME. Params: itemId, mode (contain|cover, default contain).
  Use this after uploading a video or image — an uploaded clip lands at its NATIVE size, so a 640x360
  source occupies a fraction of a 1920x1080 canvas until you fit it. Accepts a canvas item id OR a
  media id (vraster_…) returned by pinepaper_media upload_video. 'contain' letterboxes, 'cover' crops.
  Idempotent: fitting twice is the same as fitting once.
- nudge: Move item by dx/dy offset. Params: itemId, dx, dy
- flip: Mirror item. Params: itemId, direction (horizontal|vertical)
- reorder: Change z-order. Params: itemId, order (bringToFront|sendToBack|moveUp|moveDown)`,
    inputSchema: {
      type: 'object',
      properties: {
        action: {
          type: 'string',
          enum: ['fit', 'nudge', 'flip', 'reorder'],
          description: 'Transform action',
        },
        mode: {
          type: 'string',
          enum: ['contain', 'cover'],
          description: 'For fit: contain (whole item visible, may letterbox) or cover (fill frame, crop overflow)',
        },
        itemId: { type: 'string', description: 'Target item ID' },
        dx: { type: 'number', description: 'Horizontal offset (for nudge)' },
        dy: { type: 'number', description: 'Vertical offset (for nudge)' },
        direction: {
          type: 'string',
          enum: ['horizontal', 'vertical'],
          description: 'Flip direction',
        },
        order: {
          type: 'string',
          enum: ['bringToFront', 'sendToBack', 'moveUp', 'moveDown'],
          description: 'Z-order operation',
        },
      },
      required: ['action'],
    },
  },
  {
    name: 'pinepaper_compose',
    annotations: {
      title: 'Compose', readOnlyHint: false, destructiveHint: false,
      idempotentHint: false, openWorldHint: false,
    },
    description: `Arrange items into a NAMED COMPOSITION and film it — "here are four photos, lay them out
nicely and give me a clip".

ACTIONS:
- list_patterns: ~25 patterns with slot counts and when-to-use definitions. CALL THIS FIRST and
  CHOOSE FROM THE LIST — do not fall back to a remembered favourite. The catalogue spans media
  grids, no-crop mosaics, typographic cards (title, quote, magazine cover, before/after), vector
  slots (badge, logo lockup), and video shapes (lower-third, picture-in-picture).
- list_reveals: temporal reveals (how items ARRIVE over time — staggers, cascades, beat-driven
  hard cuts). A composition without a reveal is a still.
- list_styles: visual style bundles (tone treatments + spacing + the motion each implies).
- apply: Arrange items. Params: pattern, itemIds (IN SLOT ORDER — the order is the composition),
  reveal + revealOptions ({ duration, beats }), style, text (fills the pattern's own text slots),
  assets (SVG for vector slots), audio + grid (beat-sync the cuts to a track), treatment,
  applyCamera, craft.
- list_treatments / set_treatment: camera treatments; re-film via rootId.

PICKING WELL: match the pattern to the CONTENT (count, aspect ratios, whether type or video is
involved) — the list_patterns definitions state this per pattern. Vary reveals and styles across a
session; identical choices on every scene is a sign the list was never consulted.

WHAT THIS RETURNS, AND WHY IT MATTERS: apply positions ONE root and wires structural relations
(beside / below / on_top_of) for the rest — it does not set a coordinate per item. The composition
therefore stays live: move the root and everything follows, swap in a taller image and its
neighbours re-flow. It also records pp:composedAs / pp:fillsSlot so the scene can be queried and
re-filmed later.

Prefer this over positioning images yourself. Hand-placed coordinates are what pinepaper_lint_scene
flags as a badly-composed scene, and they do not survive an artboard change.`,
    inputSchema: {
      type: 'object',
      properties: {
        register: { type: 'string', enum: ['naive', 'playful', 'poster', 'editorial', 'technical'], description: 'Which design language. Resolves gutter, margin, hue budget and type scale together; an explicit craft still overrides it.' },
        level: { type: 'number', description: 'Craft level 1-4 within the register: sketch, competent, refined, art-directed.' },
        medium: { type: 'string', enum: ['vector', 'thread'], description: "What makes the marks. 'thread' stitches every closed path AFTER arranging; photographs and text cannot be stitched and return in medium.skipped with the reason. Other media are refused with their own reason rather than faked." },
        stitch: { type: 'string', enum: [...THREAD_STITCHES], description: 'Which stitch when medium is thread (default longAndShort) — the same six pinepaper_design_medium offers.' },
        stitchBudget: { type: 'number', description: 'Total marks across the composition (default 6000); the stitch scales to fit rather than the fill being cut short.' },
        action: { type: 'string', enum: ['list_patterns', 'list_treatments', 'list_reveals', 'list_styles', 'apply', 'set_treatment'] },
        pattern: { type: 'string', description: 'Pattern key from list_patterns' },
        itemIds: { type: 'array', items: { type: 'string' }, description: 'Items in slot order' },
        treatment: { type: 'string', description: 'Camera treatment key' },
        rootId: { type: 'string', description: 'Composition root (from apply) — for set_treatment' },
        applyCamera: { type: 'boolean', description: 'false to arrange without compiling a camera track' },
        loop: { type: 'boolean' },
        craft: { type: 'object', description: 'Override craft ratios (gutter, margin…), as fractions of the short canvas edge' },
        // Listed here as well as in the Zod schema and the description, so a
        // client sees them.
        reveal: { type: ['string', 'null'], description: 'apply: temporal reveal key from list_reveals — items arriving over time' },
        revealOptions: { type: 'object', description: 'apply: reveal tuning { duration, beat, fade, beats: number[] }; explicit beats sync cuts to audio' },
        style: { type: 'string', description: 'apply: visual style bundle from list_styles (treatments + spacing + motion defaults)' },
        text: { type: 'array', items: { type: 'string' }, description: "apply: content for the pattern's TEXT slots (headline, caption…), in slot order" },
        assets: { type: 'array', items: { type: 'string' }, description: "apply: SVG markup for the pattern's VECTOR slots (badge, logo mark), in slot order" },
        audio: { type: 'string', description: 'apply: audio source to beat-sync the reveal to' },
        grid: { type: 'boolean', description: 'apply with audio: snap to an even tempo grid instead of raw onsets' },
      },
      required: ['action'],
    },
  },
  {
    name: 'pinepaper_brand_kit',
    annotations: {
      title: 'Brand Kit', readOnlyHint: false, destructiveHint: true,
      idempotentHint: true, openWorldHint: true,
    },
    description: `Apply a brand kit — colours, fonts and roles — across the scene.

ACTIONS:
- plan: Report what WOULD change (count, per-role breakdown, WCAG contrast audit) WITHOUT touching
  the canvas. Call this first on an unfamiliar scene; a whole-scene recolour is hard to eyeball afterwards.
- apply: Commit it. A history snapshot is taken FIRST, so one undo puts everything back.
- set: { kit } — apply it AND make it the ACTIVE brand for the rest of the piece: every shape created afterwards (create_item, batch create, agent_batch_execute) takes colors.primary, and every text colors.text with the heading font from 32 px up (body below), wherever the call names none. Pass noBrand: true in an item's properties to opt it out. Use set at the start of a multi-beat piece so beat 5 matches beat 1. It lives with the studio session: set it again after a reload.
- get: the active brand (or null).   clear: stop inheriting (what is on the canvas keeps its colours).
- load: { path?, apply? } — read a brand kit file from disk (defaults to pinepaper.kit.md → pinepaper.kit.json → DESIGN.md → design.md), return its tokens + prose rules, and activate it in Studio when connected. Also auto-discovered by pinepaper_draw when a drawing references brand.
- save: { kit, format?, path?, notes? } — write pinepaper.kit.md (default, YAML frontmatter + motion/brand rules) or pinepaper.kit.json to the export folder so Studio and future sessions share it.
- from_url: { url, screenshots? } — read the product's REAL brand from its own site before animating anything: screenshots down the page, the logo (header image or SVG, else the site icon), and a proposed kit from the colours and fonts the site's CSS computes (buttons and links weigh most). Saved to files; the result lists them. Read in an isolated browser context: the studio is not touched. Review the kit against the screenshots, then plan / apply / save it. Use the brand you are given, never an invented one.

KIT SHAPE — only name and colors.primary are required:
  { "name": "Acme", "colors": { "primary": "#e11d48", "secondary": "#0ea5e9",
    "accent": "#f59e0b", "background": "#ffffff", "text": "#111111" },
    "fonts": { "heading": "Inter", "body": "Inter" }, "motion": "editorial", "radius": 12 }
Missing roles are filled from what is present (secondary←primary, accent←secondary, background←white,
text←whatever is readable on the background) and reported as warnings, so a kit with just a primary is
a valid thing to send. See docs/BRAND_KIT.md for the pinepaper.kit.md template.

Items are matched to roles by their current styling. Pass selectionOnly to restrict to the selection.
Both actions return a WCAG contrast audit, so you can see failing pairs before shipping them.`,
    inputSchema: {
      type: 'object',
      properties: {
        action: { type: 'string', enum: ['plan', 'apply', 'from_url', 'set', 'get', 'clear', 'load', 'save'], description: 'plan (dry run), apply (once), set (apply + every new item inherits it), get, clear, load (read pinepaper.kit.md / .kit.json / DESIGN.md), save (write kit file), or from_url (read a site into a proposed kit)' },
        url: { type: 'string', description: "from_url: the product's site, http(s)." },
        screenshots: { type: 'integer', minimum: 1, maximum: 6, description: 'from_url: screenshots down the page (default 3).' },
        path: { type: 'string', description: 'load/save: file path (relative to project/export folder).' },
        format: { type: 'string', enum: ['md', 'json'], description: 'save: md (pinepaper.kit.md, default) or json (pinepaper.kit.json).' },
        notes: { type: 'string', description: 'save: Markdown motion, pacing, and brand rules written under frontmatter.' },
        apply: { type: 'boolean', description: 'load: true applies to existing items; default sets active brand for new items.' },
        kit: {
          type: 'object',
          description: 'Brand kit. Requires name and colors.primary; other roles are inferred.',
          properties: {
            name: { type: 'string' },
            colors: {
              type: 'object',
              properties: {
                primary: { type: 'string' },
                secondary: { type: 'string' },
                accent: { type: 'string' },
                background: { type: 'string' },
                text: { type: 'string' },
              },
              required: ['primary'],
            },
            fonts: {
              type: 'object',
              properties: { heading: { type: 'string' }, body: { type: 'string' } },
            },
            logo: { type: 'string' },
            motion: { type: 'string' },
            radius: { type: 'number', minimum: 0 },
          },
          required: ['name', 'colors'],
        },
        selectionOnly: { type: 'boolean', description: 'Restrict to current selection' },
      },
      required: ['action'],
    },
  },
  {
    name: 'pinepaper_component',
    annotations: {
      title: 'Component', readOnlyHint: false, destructiveHint: true,
      idempotentHint: false, openWorldHint: false,
    },
    description: `Reusable components with per-instance overrides, typed props, variants, and slots — a master and its instances.

ACTIONS:
- define: Turn items into a component master. Params: itemIds[], name, props?, variants?, slots?. A prop needs bind: { componentKey, property } to change anything, e.g. props: { title: { type: 'string', default: 'Starter', bind: { componentKey: 'ck_1', property: 'content' } } }, variants: { pro: { props: { title: 'Pro' } } }.
- list: All defined components
- instantiate: Place an instance. Params: componentId, position, overrides?, props?, variant?, slots? → { instanceId, parts: [{key, type, content?}], orphaned, orphanedSlots }. overrides is { <componentKey>: { <prop>: value } } — keys come from list (each component's parts) or from a previous instantiate.
- set_override: Change ONE part of ONE instance without detaching it. Params: instanceId, componentKey, prop, value
- set_props: Apply parameterized props and/or a named variant onto an existing instance. Params: instanceId, props?, variant?
- sync: Rebuild every instance from the stored master (overrides are preserved). Params: componentId. The master is a copy made by define: changing the original items afterwards changes neither it nor any instance.
- update_from_instance: To change them all, change ONE instance (its parts are items) and call this: its edits become the master and every instance follows. Params: instanceId
- detach: Make an instance an ordinary independent item. Params: instanceId

Overrides are the point: an instance can differ from its master and still receive master updates.

Instances carry the master's LOOK (geometry, style, text), not its animation: instantiate and sync copy what the master is, not its keyframes or animations. To animate instances, animate each one (keyframe_animate on its instanceId, or stagger across them).`,
    inputSchema: {
      type: 'object',
      properties: {
        action: {
          type: 'string',
          enum: ['define', 'list', 'instantiate', 'set_override', 'set_props', 'sync', 'update_from_instance', 'detach'],
        },
        itemIds: { type: 'array', items: { type: 'string' }, description: 'Items to define a component from, by id or name' },
        componentId: { type: 'string', description: 'The component: its id, or the name it was defined with' },
        instanceId: { type: 'string', description: 'The copy: its id, or its name' },
        name: { type: 'string', description: 'define: what the component is called; instantiate: a name for this copy' },
        position: {
          type: 'object',
          properties: { x: { type: 'number' }, y: { type: 'number' } },
        },
        componentKey: { type: 'string', description: 'Which part of the copy to override: its key, or its name' },
        prop: { type: 'string', description: 'Property to override, e.g. fillColor or content' },
        value: {
          anyOf: [{ type: 'string' }, { type: 'number' }, { type: 'boolean' }, { type: 'object' }, { type: 'array' }],
          description: 'Override value',
        },
        overrides: { type: 'object', description: 'instantiate: { <componentKey>: { <prop>: value } } — keys are listed in parts by list and instantiate. A key the component does not have is reported in orphaned, not applied silently.' },
        props: { type: 'object', description: "define: { name: { type? ('string' | 'number' | 'boolean' | 'color' | 'enum'), default?, values? (enum choices), min?, max?, bind: { componentKey, property } or a list of them } } — bind is what the prop changes; property is content | fillColor | strokeColor | visible | opacity | fontSize. instantiate / set_props: { name: value }." },
        variants: { type: 'object', description: 'define: { variantName: { props?: { name: value }, overrides?: { componentKey: { property: value } } } }' },
        variant: { type: 'string', description: 'instantiate / set_props: active variant name defined on the component' },
        slots: { type: 'object', description: 'define: slot name -> componentKey map; instantiate: slot name -> text string or property patch' },
      },
      required: ['action'],
    },
  },
  {
    name: 'pinepaper_artboard',
    annotations: {
      title: 'Artboard', readOnlyHint: false, destructiveHint: false,
      idempotentHint: true, openWorldHint: false,
    },
    description: `Resize the artboard and control how items reflow when it changes.

ACTIONS:
- list_presets: Named artboard sizes (social, print, web…)
- set: Resize. Params: preset OR width+height. Items reflow according to their constraints.
- set_constraints: Declare how ONE item behaves on resize. Params: itemId, horizontal, vertical
  (left|right|center|scale|both). Without constraints an item just scales with the frame, which is
  wrong for things that should stay pinned to an edge.

Use this to retarget a finished design to another aspect ratio instead of rebuilding it.`,
    inputSchema: {
      type: 'object',
      properties: {
        action: { type: 'string', enum: ['list_presets', 'set', 'set_constraints'] },
        preset: { type: 'string', description: 'Preset key from list_presets' },
        width: { type: 'number' },
        height: { type: 'number' },
        itemId: { type: 'string' },
        horizontal: { type: 'string', description: 'left | right | center | scale | both' },
        vertical: { type: 'string', description: 'top | bottom | center | scale | both' },
      },
      required: ['action'],
    },
  },
  {
    name: 'pinepaper_comment',
    annotations: {
      title: 'Comment', readOnlyHint: false, destructiveHint: true,
      idempotentHint: false, openWorldHint: false,
    },
    description: `Notes pinned to a place and a moment — review feedback on a scene.

ACTIONS:
- add: Params: text, plus AT LEAST ONE anchor — itemId (the pin follows the item), x+y (a point on the
  canvas), or time (a moment on the timeline). They combine: "the exit is too fast" on item_4 at 4.2s.
- list: Comments with their CURRENT resolved position. Params: time (only those visible at that
  moment), includeResolved
- resolve: Mark done. Params: id, resolved. The comment is KEPT — the thread is the record.
- delete: Remove outright. Params: id

An unanchored comment is refused: a note with no anchor is a text file with extra steps. Deleting an
item ORPHANS its comments rather than dropping them, and they report themselves as orphaned.`,
    inputSchema: {
      type: 'object',
      properties: {
        action: { type: 'string', enum: ['add', 'list', 'resolve', 'delete'] },
        id: { type: 'string' },
        text: { type: 'string' },
        author: { type: 'string' },
        itemId: { type: 'string', description: 'Anchor to an item — the pin follows it' },
        x: { type: 'number' },
        y: { type: 'number' },
        time: { type: 'number', description: 'Anchor to a moment (seconds)' },
        resolved: { type: 'boolean' },
        includeResolved: { type: 'boolean' },
      },
      required: ['action'],
    },
  },
  {
    name: 'pinepaper_provenance',
    annotations: {
      title: 'Provenance', readOnlyHint: true, destructiveHint: false,
      idempotentHint: true, openWorldHint: false,
    },
    description: `Where an item came from and what depends on it.

ACTIONS:
- get: Who created and last touched this item (human vs agent), and when. Params: itemId
- lineage: Walk back to the roots — the chain of imports/derivations that produced it. Params: itemId
- dependents: What breaks if you delete it. Params: itemId — check this BEFORE removing something
  other items were built from.
- record: Note where this item came from. Params: itemId, kind (${LINEAGE_KINDS.join(' | ')}; default derivedFrom), sourceRef (an item id, or asset:… / component:…), meta`,
    inputSchema: {
      type: 'object',
      properties: {
        action: { type: 'string', enum: ['get', 'lineage', 'dependents', 'record'] },
        itemId: { type: 'string' },
        kind: { type: 'string', enum: [...LINEAGE_KINDS], description: 'record: lineage kind (default derivedFrom)' },
        sourceRef: { type: 'string', description: 'What it came from (item id, asset id, URL)' },
        meta: { type: 'object' },
      },
      required: ['action', 'itemId'],
    },
  },
  {
    name: 'pinepaper_scene_diff',
    annotations: {
      title: 'Scene Diff', readOnlyHint: true, destructiveHint: false,
      idempotentHint: true, openWorldHint: false,
    },
    description: `What changed between two states of the scene — added, removed and modified items.

ACTIONS:
- history: Compare two undo states. Params: indexA, indexB (see pinepaper_history get_state for the range)
- version: Compare the LIVE scene against a saved version. Params: versionId

Use this to check your own work: snapshot the history index before a batch, run it, then diff to
confirm the calls produced the scene you intended rather than assuming a success result means the
graph is right. Also the safe way to preview a destructive change — diff first, then decide.`,
    inputSchema: {
      type: 'object',
      properties: {
        action: { type: 'string', enum: ['history', 'version'] },
        indexA: { type: 'number' },
        indexB: { type: 'number' },
        versionId: { type: 'string' },
      },
      required: ['action'],
    },
  },
  {
    name: 'pinepaper_audio_beats',
    annotations: {
      title: 'Audio Beats', readOnlyHint: false, destructiveHint: false,
      idempotentHint: false, openWorldHint: false,
    },
    description: `Detect beats in audio and bake an item's animation onto them.

ACTIONS:
- analyze: Onsets, BPM, confidence and duration. Params: source (asset id, data URL or URL),
  sensitivity, minGap. Read-only — run it first to see what the track gives you.
- animate_to_beat: Write a keyframe track that pulses on the beat. Params: itemId, plus EITHER
  source (analyze first) OR beats[] (times you already have). grid:true uses an even pulse from the
  detected tempo instead of the raw onsets — the difference between following the rhythm and
  following the beat. property (default scale), base, accent, decay shape the hit.

Analysis runs ONCE and produces keyframes, deliberately not a live analyser: a keyframe track
survives MP4, SVG/SMIL and Lottie export, and gives the same answer on every run. A live analyser
node survives none of them.`,
    inputSchema: {
      type: 'object',
      properties: {
        action: { type: 'string', enum: ['analyze', 'animate_to_beat'] },
        source: { type: 'string', description: 'Asset id, data URL, URL — or an uploaded clip\'s id / registryId from pinepaper_media upload_audio / upload_video.' },
        itemId: { type: 'string' },
        beats: { type: 'array', items: { type: 'number' }, description: 'Beat times (s) you already have' },
        grid: { type: 'boolean', description: 'Even pulse from the tempo instead of raw onsets' },
        property: { type: 'string', description: 'Property to pulse (default scale)' },
        base: { type: 'number' },
        accent: { type: 'number' },
        decay: { type: 'number' },
        sensitivity: { type: 'number', description: 'Lower it if no beats are detected' },
        minGap: { type: 'number', description: 'Minimum seconds between onsets' },
      },
      required: ['action'],
    },
  },
  {
    name: 'pinepaper_template_params',
    annotations: {
      title: 'Template Params', readOnlyHint: false, destructiveHint: false,
      idempotentHint: true, openWorldHint: false,
    },
    description: `Templates that take typed inputs — the same scene rebuilt for your text and colours.

ACTIONS:
- get: The template's declared params with their defaults, types and ranges. Params: templateId.
  Call this first to discover what a template will accept; most templates declare none.
- apply: Load the template with your values. Params: templateId, params

A value of the wrong type or out of range is replaced by the nearest or the default one, and the reply says which. The reply lists the
words on the page with their ids (texts): what is not a parameter, such as the figures of stat-band, is a sample. Set your own with
pinepaper_modify_item.`,
    inputSchema: {
      type: 'object',
      properties: {
        action: { type: 'string', enum: ['get', 'apply'] },
        templateId: { type: 'string' },
        params: { type: 'object', description: 'key → value, coerced to the declared types' },
      },
      required: ['action', 'templateId'],
    },
  },
  {
    name: 'pinepaper_history',
    annotations: {
      title: 'History',
      readOnlyHint: false,
      destructiveHint: true,
      idempotentHint: false,
      openWorldHint: false,
    },
    description: `Undo/redo and history state inspection.

ACTIONS:
- undo: Undo last canvas action. Creates and animations made in quick succession can share one step, so one undo may take back more than one item or track; check pinepaper_get_items after an undo, or delete_item / remove the single thing instead. On a very large scene the studio may stop taking undo steps (and stop saving the session) rather than run out of memory; the reply's receipts say so (history_snapshot_skipped, session_not_saved), and undo then cannot go back past that point.
- redo: Redo last undone action
- get_state: Get history stack state (canUndo, canRedo, count)`,
    inputSchema: {
      type: 'object',
      properties: {
        action: {
          type: 'string',
          enum: ['undo', 'redo', 'get_state'],
          description: 'History action',
        },
      },
      required: ['action'],
    },
  },

  // ---------------------------------------------------------------------------
  // LAYER 4 — COMPOSITIONS: IMAGE PROCESSING TOOLS
  // ---------------------------------------------------------------------------
  {
    name: 'pinepaper_image_filter',
    annotations: {
      title: 'Image Filter',
      readOnlyHint: false,
      destructiveHint: false,
      idempotentHint: false,
      openWorldHint: false,
    },
    description: `Apply image filters to raster items: a GPU set, plus painted watercolor / painterly looks for photos.

ACTIONS:
- apply: Apply a single filter. Params: itemId, filterName, params
- chain: Apply multiple filters in sequence. Params: itemId, filters (array of {name, params})
- analyze_palette: { itemId, maxSwatches? (8) } → { swatches: [{hex, share}…] largest-area-first } — READ an image's palette. The natural loop: analyze image A → recolor_palette (or the paletteMap filter) on image B with A's hexes.
- recolor_palette: { itemId, mapping ({from,to}[] or {'#old':'#new'}), amount?, preserveShading? } — swap colours, keep the shading (GPU).

Available filters (GPU raster set):
- Color: grayscale, sepia, brightness, contrast, saturation, invert, posterize (levels), hsl (hue/saturation/lightness), colorTint (color, intensity, blendMode), colorMatrix (matrix), duotone (shadow, highlight, mix), paletteMap (swatches[], amount, preserveShading — recolor to a fixed palette)
- Stylize: vignette (intensity, radius), edgeDetect, halftoneDots (size, angle), halftoneCMYK (size), dither (levels), grain (amount, seed), scanlines (intensity, period), chromaticAberration (amount), blur (radius)
- Light (additive): bloom (amount, threshold, radius), glow, halation (warm-fringed bloom; color), lightShafts (amount, threshold, decay, density, x, y, color — volumetric rays from a point)
- Keying: lumaKey (threshold, softness, invert)
- Pixel art: pixelate (size or cells across, levels, dither, palette [colours] — e.g. a PICO-8 set), where the studio has it
- Painted (CPU, STILL images only, where the studio has them): watercolor (strength, seed, radius, edges, bleed, granulation, paper, washes — layered washes, pigment rims, paper grain), painterly (strength, seed, radius, stroke, texture, edges, vivid — brush strokes along the form). About 1 s per 1080p image; the same seed paints the same picture; values are clamped and unknown params are warned about. A video is refused (they cannot run per frame): apply to a still or a captured frame. A studio without them refuses with its list of filters.
- SECOND-INPUT (params.map = another item's id, resolved to its pixels): displace (amount, dispersion, map, mapChannel — the map's brightness pushes pixels), refract (displace with per-channel dispersion — glass), trackMatte (channel, invert, strength — prefer pinepaper_media apply_track_matte for the live version), datamosh (amount, block, map? — self-moshes without a map)

RECIPE — grunge poster: chain [grain, scanlines, vignette]. Glass header: refract with map = a gradient item.
HARD-EDGED LOOKS NEED SMOOTHING OFF: posterize, dither, halftone and pixel looks are exact at 1:1, but a raster that is then scaled, skewed or rotated is RESAMPLED with smoothing, which blends the flat levels back into a gradient (measured: posterize then skew → 256 tones again). Set smoothing 'off' on the image (pinepaper_import_image, or pinepaper_modify_item {smoothing: 'off'}) to keep the levels.
CHAIN ORDER MATTERS: each filter runs on the previous one's output. duotone then halftoneDots comes out grey (the ink colour is lost); halftoneDots then duotone keeps it. If a chain loses its colour, move the colour-mapping filter (duotone, paletteMap, colorTint) to the end.
(Scene-wide filters — sharpen/emboss/noise/vintage etc. — are a different surface: use pinepaper_add_filter.)`,
    inputSchema: {
      type: 'object',
      properties: {
        action: {
          type: 'string',
          enum: ['apply', 'chain', 'analyze_palette', 'recolor_palette'],
          description: 'Filter action',
        },
        itemId: { type: 'string', description: 'Target raster item ID' },
        filterName: { type: 'string', description: 'Filter name (for apply)' },
        params: {
          type: 'object',
          description: "Filter parameters, named per filter in the list above. Blur takes {radius: 5} — a misspelled parameter is ignored rather than refused, so check the name. For blur only, 'amount' is accepted as an alias for radius; every other filter that lists amount reads amount.",
        },
        filters: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              name: { type: 'string' },
              params: { type: 'object' },
            },
            required: ['name'],
          },
          description: 'Filter chain (for chain action). Order matters — see CHAIN ORDER above.',
        },
        maxSwatches: { type: 'integer', minimum: 1, maximum: 32, description: 'analyze_palette: swatch count cap (default 8).' },
        mapping: {
          oneOf: [
            { type: 'array', items: { type: 'object', properties: { from: { type: 'string' }, to: { type: 'string' } }, required: ['from', 'to'] } },
            { type: 'object', additionalProperties: { type: 'string' } },
          ],
          description: "recolor_palette: {from,to}[] or {'#old':'#new'} — colours swap, shading survives.",
        },
        amount: { type: 'number', minimum: 0, maximum: 1, description: 'recolor_palette: blend 0–1. (A filter\'s own amount goes in params.)' },
        preserveShading: { type: 'number', minimum: 0, maximum: 1, description: 'recolor_palette: how much of the original luminance detail survives (default 1).' },
      },
      required: ['action', 'itemId'],
    },
  },
  {
    name: 'pinepaper_lasso',
    annotations: {
      title: 'Lasso',
      readOnlyHint: false,
      destructiveHint: true,
      idempotentHint: false,
      openWorldHint: false,
    },
    description: `Cut a region out of an image along a polygon — the subject cutout behind 2.5D parallax, stickers and collage.

ACTIONS:
- cut: { itemId, points: [[x, y], …] (canvas coordinates, at least 3 vertices, in order around the subject), keepOriginal? (default true) } → { cutoutId, originalId, originalKept }. The cutout is a NEW image item, placed exactly over the region it came from, transparent outside the polygon. keepOriginal:false consumes the source image (the studio's own lasso deletes it); the default keeps it, so you can layer the cutout over the photo.
- activate / apply: the interactive, mouse-driven lasso. Refused over MCP — use cut.

Vertices closer than 12 px to the FIRST vertex are skipped (the lasso reads a click there as "close the shape"), so trace with points at least that far from where you started.`,
    inputSchema: {
      type: 'object',
      properties: {
        action: {
          type: 'string',
          enum: ['cut', 'activate', 'apply'],
          description: 'Lasso action — cut is the one that works over MCP',
        },
        itemId: { type: 'string', description: 'The image item to cut from' },
        points: {
          type: 'array',
          description: 'cut: polygon vertices in canvas coordinates, [x, y] or {x, y}, at least 3',
          items: { anyOf: [{ type: 'array', items: { type: 'number' }, minItems: 2, maxItems: 2 }, { type: 'object', properties: { x: { type: 'number' }, y: { type: 'number' } }, required: ['x', 'y'] }] },
        },
        keepOriginal: { type: 'boolean', description: 'cut: keep the source image (default true). false = the source is consumed.' },
      },
      required: ['action'],
    },
  },
  {
    name: 'pinepaper_cutout_style',
    annotations: {
      title: 'Cutout Style',
      readOnlyHint: false,
      destructiveHint: false,
      idempotentHint: false,
      openWorldHint: false,
    },
    description: `Apply decorative cutout styles to image items (sticker effects, torn edges, etc.).

ACTIONS:
- apply: Apply a cutout preset. Params: itemId, preset, options
- list: List available cutout style presets`,
    inputSchema: {
      type: 'object',
      properties: {
        action: {
          type: 'string',
          enum: ['apply', 'list'],
          description: 'Cutout style action',
        },
        itemId: { type: 'string', description: 'Target image item ID (for apply)' },
        preset: { type: 'string', description: 'Cutout style preset name' },
        options: { type: 'object', description: 'Additional style options' },
      },
      required: ['action'],
    },
  },

  // ---------------------------------------------------------------------------
  // LAYER 4 — COMPOSITIONS: PRECOMP, VIEW & BACKGROUND TOOLS
  // ---------------------------------------------------------------------------
  {
    name: 'pinepaper_precomp',
    annotations: {
      title: 'Precomp',
      readOnlyHint: false,
      destructiveHint: true,
      idempotentHint: false,
      openWorldHint: false,
    },
    description: `Nested compositions — group items into reusable animated precomps.

ACTIONS:
- create: Create precomp from items. Params: itemIds (string[]), name, loop (bool), duration (seconds)
- add: Add item to existing precomp. Params: precompId, itemId
- remove: Remove item from precomp. Params: precompId, itemId`,
    inputSchema: {
      type: 'object',
      properties: {
        action: {
          type: 'string',
          enum: ['create', 'add', 'remove'],
          description: 'Precomp action',
        },
        itemIds: {
          type: 'array',
          items: { type: 'string' },
          description: 'Item IDs to group (for create)',
        },
        name: { type: 'string', description: 'Precomp name' },
        loop: { type: 'boolean', description: 'Loop precomp animation' },
        duration: { type: 'number', description: 'Precomp duration in seconds' },
        precompId: { type: 'string', description: 'Target precomp ID (for add/remove)' },
        itemId: { type: 'string', description: 'Item to add/remove' },
      },
      required: ['action'],
    },
  },
  {
    name: 'pinepaper_background',
    annotations: {
      title: 'Background',
      readOnlyHint: false,
      destructiveHint: true,
      idempotentHint: false,
      openWorldHint: false,
    },
    description: `Set, clear, or query the canvas background.

ACTIONS:
- set: a page colour (color), a field of shapes (pattern: dots, squares, triangles, hexagons, stars, diamonds) or a drawing (generator: a generator's name, with generatorParams). Give color beside a pattern or a drawing for the page behind it; a page colour set before is kept.
- clear: Remove background entirely
- get: the colour, and the drawing on it`,
    inputSchema: {
      type: 'object',
      properties: {
        action: {
          type: 'string',
          enum: ['set', 'clear', 'get'],
          description: 'Background action',
        },
        mode: {
          type: 'string',
          enum: ['color', 'pattern', 'generator'],
          description: 'For set: taken from what is given when left out',
        },
        color: { type: 'string', description: 'Page colour, alone or behind a pattern or drawing' },
        pattern: { type: 'string', description: 'dots | squares | triangles | hexagons | stars | diamonds' },
        generator: { type: 'string', description: 'A generator name' },
        generatorParams: { type: 'object', description: 'Settings of the drawing; for a pattern those of drawGrid (color1, color2, size, gap, colorMode, rows, cols)' },
      },
      required: ['action'],
    },
  },

  // ---------------------------------------------------------------------------
  // LAYER 4 — COMPOSITIONS: CANVAS QUERY TOOLS
  // ---------------------------------------------------------------------------
  {
    name: 'pinepaper_query',
    annotations: {
      title: 'Canvas Query',
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
    description: `Query canvas items and spatial information.

ACTIONS:
- get_by_id: Get detailed item info (words, colours, place). Params: itemId (or its name)
- hit_test: Find what is seen at coordinates. Params: x, y, tolerance, all (bool). unseen: items there that are invisible
- is_empty: Whether anything is on the page, a drawn background included`,
    inputSchema: {
      type: 'object',
      properties: {
        action: {
          type: 'string',
          enum: ['get_by_id', 'hit_test', 'is_empty'],
          description: 'Query action',
        },
        itemId: { type: 'string', description: 'Item ID (for get_by_id)' },
        x: { type: 'number', description: 'X coordinate (for hit_test)' },
        y: { type: 'number', description: 'Y coordinate (for hit_test)' },
        all: { type: 'boolean', description: 'Return all hits (default: first only)' },
        tolerance: { type: 'number', description: 'Hit test tolerance in pixels (default: 5)' },
      },
      required: ['action'],
    },
  },
  {
    name: 'pinepaper_query_capabilities',
    annotations: {
      title: 'Query Capabilities',
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
    description: `Discover and match capabilities across the engine — text styles, character-level text effects, generators, vertex deforms, and behavioral relations.

ACTIONS:
- list: {} → the kinds, how many of each, and some. { kind } → every entry of it, with the call that uses it (use).
- choose: { mood and / or subject } → up to five that fit, best first, each with its call (use: tool and arguments). A mood it does not know is named.
- coverage: Report total indexable and describable capabilities across categories.
- find: { key } → one entry, described, with the call that uses it.
- catalogue: { catalogue: 'rig_presets' | 'shader_effects' | 'stroke_decorations' | 'precomps' | 'images' | 'segment_edit_kinds' | 'shatter_orders' | 'world_meshes' | 'relation_presets' } — the registries 'list' does not gather.
- studio: {} — which engine methods THIS studio has, so you learn what will refuse before calling it.

MOOD VOCABULARY FOR CHOOSE:
- reveal: resolve, reveal, appear, emerge, decode, decrypt, unscramble, form, assemble
- triumphant: burst, launch, firework, bloom, spark, explode, shine, glow, celebrate, rise
- failure: crumble, fall, collapse, burn, decay, dissolve, break, shatter, sink, error
- calm: drift, float, gentle, slow, settle, fade, wave, ripple, pour
- technical: binary, matrix, grid, scan, code, digital, circuit, data, print, terminal
- energetic: bounce, swarm, spray, shoot, fast, rapid, scatter, slam, volley

EXAMPLE — Choose effect for a victory card:
{
  "action": "choose",
  "kind": "effect",
  "mood": "triumphant",
  "subject": "celebrate correct answer",
  "seed": "quiz_q1"
}`,
    inputSchema: {
      type: 'object',
      properties: {
        action: {
          type: 'string',
          enum: ['list', 'choose', 'coverage', 'find', 'catalogue', 'studio'],
          description: "Query mode: list, choose, coverage, find, catalogue, or studio (default: list). 'catalogue' reads a registry the aggregate does not gather. 'studio' reports which engine METHODS this studio has, so you learn what will refuse BEFORE calling it — long-form export needs exportEngine.exportToStore, mesh authoring needs extrudeToMesh, and this is how you find out without trying each.",
        },
        catalogue: {
          type: 'string',
          enum: ['rig_presets', 'shader_effects', 'stroke_decorations', 'precomps', 'images', 'segment_edit_kinds', 'shatter_orders', 'world_meshes', 'relation_presets'],
          description: "action 'catalogue': which registry to read. These sit OUTSIDE the aggregate, which already covers styles, effects, deforms, animations, collages, palettes, masks, maskShapes and cutouts — 'list' reaches all of those.",
        },
        kind: {
          anyOf: [{ type: 'string' }, { type: 'array', items: { type: 'string' } }],
          description: 'Filter by capability kind (style, effect, deform, animation, generator, collage, palette, mask, cutout, relation)',
        },
        mood: {
          anyOf: [{ type: 'string' }, { type: 'array', items: { type: 'string' } }],
          description: "Target feeling for choose: reveal, triumphant, failure, calm, technical, energetic",
        },
        subject: {
          type: 'string',
          description: 'Contextual prompt/subject text to score against capability definitions',
        },
        avoid: {
          anyOf: [{ type: 'string' }, { type: 'array', items: { type: 'string' } }],
          description: 'Mood keys to penalize — only the six vocabulary keys above are matched, arbitrary words are ignored',
        },
        seed: {
          type: 'string',
          description: 'Deterministic seed string for reproducible selection',
        },
        key: {
          type: 'string',
          description: 'Capability key to look up (for find action)',
        },
        exclude: {
          type: 'array',
          items: { type: 'string' },
          description: 'Keys to exclude from choose recommendation',
        },
        warm: {
          type: 'boolean',
          description: 'Load the lazy registries before answering (default true). Generators and the rigging/blending/deform relation rules only exist once touched, so a cold answer omits them — pass false only to cheaply re-read what is already resident.',
        },
      },
    },
  },

  // ---------------------------------------------------------------------------
  // DEFORMATION, SPRITE SHEETS, INTERACTION
  // ---------------------------------------------------------------------------
  {
    name: 'pinepaper_deform',
    annotations: {
      title: 'Deformation',
      readOnlyHint: false,
      destructiveHint: true,
      idempotentHint: false,
      openWorldHint: false,
    },
    description: `Apply vertex deformation presets to items for organic motion effects.

ACTIONS:
- apply: Apply looping deformation. Params: itemId, preset, frequency, amplitude (0-1), phase, loop (false: once, there and back, in 1/frequency s), axis, turns, waves, maxDisplacement, speed, steps
- trigger: One-shot deformation (auto-removes). Params: itemId, preset, amplitude, speed
- remove: Restore original geometry. Params: itemId

Words, alone or in a group, are bent as outlines of their letters, under the same name and id: move, recolour, animate or reword them as before. That needs a web font in a weight it has a file for (Poppins without a fontWeight); other words, and most styled titles, only move as a whole, and the reply says so. A picture cannot be bent: it is only stretched, turned or moved, and the reply says so.

PRESETS: fold, squeeze, squash, pinch, bulge, twist, ripple, wave, breathe, melt, shear, inflate, wobble, fluid_bleed

PHASES: sin, blink, linear, pingpong, once, elastic, heartbeat, stepped`,
    inputSchema: {
      type: 'object',
      properties: {
        action: {
          type: 'string',
          enum: ['apply', 'trigger', 'remove'],
          description: 'Deformation action',
        },
        itemId: { type: 'string', description: 'Target item ID' },
        preset: {
          type: 'string',
          enum: ['fold', 'squeeze', 'squash', 'pinch', 'bulge', 'twist', 'ripple', 'wave', 'breathe', 'melt', 'shear', 'inflate', 'wobble', 'fluid_bleed'],
          description: 'Deformation preset name',
        },
        frequency: { type: 'number', description: 'Oscillation speed (default: 1)' },
        amplitude: { type: 'number', description: 'Deformation strength 0-1 (default: 1; fold and pinch 0.4, at 1 they close to nothing)' },
        phase: {
          type: 'string',
          enum: ['sin', 'blink', 'linear', 'pingpong', 'once', 'elastic', 'heartbeat', 'stepped'],
          description: 'Phase driver for animation timing',
        },
        loop: { type: 'boolean', description: 'Loop the deformation (default: true). false plays it once.' },
        axis: { type: 'string', enum: ['horizontal', 'vertical'], description: 'Axis for fold/wave presets' },
        turns: { type: 'number', description: 'Rotation amount for twist preset' },
        waves: { type: 'number', description: 'Wave count for ripple/wave presets' },
        maxDisplacement: { type: 'number', description: 'Maximum displacement in pixels' },
        speed: { type: 'number', description: 'Animation speed multiplier' },
        steps: { type: 'number', description: 'Quantization levels for stepped phase' },
      },
      required: ['action'],
    },
  },

  {
    name: 'pinepaper_hand_drawn',
    annotations: {
      title: 'Hand-Drawn Line',
      readOnlyHint: false,
      destructiveHint: false,
      idempotentHint: false,
      openWorldHint: false,
    },
    description: `Give a path a hand-drawn look: a rough, bowed outline (sketchy), or a stroke that draws itself on (reveal).

USE WHEN:
- "give it a hand-drawn / sketchy / rough outline"
- "draw the line on like ink" (reveal)

STYLES:
- 'sketchy' (default): one-time seeded jitter of the path's points and curve handles. Saved with the scene; exports as drawn.
- 'reveal' (alias 'ink_reveal'): keyframes the item's stroke trimEnd 0 -> 1 over duration seconds, merged with any keyframes it already has. Needs itemId.
- 'wobble', 'stop_motion': refused, nothing changed. A line that boils frame to frame in exports is pinepaper_design_medium medium 'ink'; the refusal returns that call, with fps as the boil rate.

PARAMETERS:
- itemId: target item registry id (sketchy falls back to the selection)
- style / mode: 'sketchy' | 'reveal' | 'ink_reveal' | 'wobble' | 'stop_motion'
- roughness: point jitter in px (default 2)
- bowing: curve handle jitter factor (default 1)
- seed: same seed, same jitter (default 1)
- duration: reveal seconds (default 2)
- fps / posterizeFps: boil rate passed on in the wobble/stop_motion refusal (default 12)`,
    inputSchema: {
      type: 'object',
      properties: {
        itemId: { type: 'string', description: 'Target item registry ID (or current selection if omitted)' },
        style: {
          type: 'string',
          enum: ['sketchy', 'reveal', 'ink_reveal', 'wobble', 'stop_motion'],
          description: "Hand-drawn style (default: sketchy). wobble and stop_motion are refused with the pinepaper_design_medium call that does it",
        },
        mode: {
          type: 'string',
          enum: ['sketchy', 'reveal', 'ink_reveal', 'wobble', 'stop_motion'],
          description: 'Alias for style',
        },
        roughness: { type: 'number', description: 'Noise magnitude in pixels (default: 2)' },
        bowing: { type: 'number', description: 'Line bowing curve handle factor (default: 1)' },
        fps: { type: 'number', description: 'wobble/stop_motion: the boil rate handed to pinepaper_design_medium (default: 12)' },
        posterizeFps: { type: 'number', description: 'Alias for fps' },
        seed: { type: 'number', description: 'Random seed for deterministic vertex displacement (default: 1)' },
        duration: { type: 'number', description: 'reveal: seconds to draw the stroke on (default: 2)' },
      },
    },
  },

  {
    name: 'pinepaper_pen_figure',
    annotations: {
      title: 'Pen Figure',
      readOnlyHint: false,
      destructiveHint: false,
      idempotentHint: false,
      openWorldHint: false,
    },
    description: `Draw a mathematical figure with a pen: the tip travels the figure and the ink appears behind it, in the editor and in every export.

USE WHEN:
- "draw a Lorenz attractor / Lissajous / Hilbert curve being drawn"
- "a pen plotting a curve", "a harmonograph drawing itself"

The figures are the studio's catalogue of declarative maths (parametric and polar curves, ODE attractors, iterated maps, L-systems). action 'list' returns it: id, title, kind. A figure is fitted into its box by one uniform scale, so it is the same figure on any canvas size.

ACTIONS:
- create (default): { figure, box?, margin?, duration?, delay?, loop?, pen?, strokeColor?, penColor?, strokeWidth? } → { inkId, penId, title, strokes }. The ink is a group, one child per pen stroke; the pen is a circle joined to it by the draws_figure relation. pen: false draws the ink complete, with no pen and no animation. An unknown figure is refused with the catalogue's ids.
- list: the catalogue.

To draw a static curve from your own equation, use pinepaper_equation_path.

EXAMPLES:
- { figure: 'lorenz', duration: 8 }
- { figure: 'hilbert', box: { x: 100, y: 100, width: 600, height: 600 }, strokeColor: '#0f766e' }
- { figure: 'harmonograph', pen: false }`,
    inputSchema: {
      type: 'object',
      properties: {
        action: { type: 'string', enum: ['create', 'list'], description: "'create' (default) draws a figure; 'list' returns the catalogue." },
        figure: {
          anyOf: [{ type: 'string' }, { type: 'object' }],
          description: "create: a catalogue id from action 'list' (e.g. 'lorenz', 'lissajous', 'hilbert', 'harmonograph'), or an inline figure spec object.",
        },
        box: {
          type: 'object',
          properties: { x: { type: 'number' }, y: { type: 'number' }, width: { type: 'number' }, height: { type: 'number' } },
          required: ['x', 'y', 'width', 'height'],
          description: 'Where to draw, in canvas px (default: the whole canvas).',
        },
        margin: { type: 'number', description: 'Fraction of the box left clear (default 0.06).' },
        duration: { type: 'number', description: 'Seconds the pen takes for the whole figure, pen-up travel included (default 6).' },
        delay: { type: 'number', description: 'Seconds before the pen starts (default 0).' },
        loop: { type: 'boolean', description: 'Draw the figure again after it finishes (default false: it stays drawn).' },
        pen: { type: 'boolean', description: 'false: the ink only, fully drawn, no animation (default true).' },
        strokeColor: { type: 'string', description: "Ink colour (default '#1e293b')." },
        penColor: { type: 'string', description: "Pen tip colour (default '#e11d48')." },
        strokeWidth: { type: 'number', description: 'Ink width in px (default 2).' },
      },
    },
  },

  {
    name: 'pinepaper_sprite_sheet',
    annotations: {
      title: 'Sprite Sheet',
      readOnlyHint: false,
      destructiveHint: false,
      idempotentHint: false,
      openWorldHint: false,
    },
    description: `Generate, play, and export sprite sheets from skeleton poses.

ACTIONS:
- generate: Create sprite sheet from skeleton. Params: skeletonId, poses, transition, bakedAnimation, animations, padding, name
- play: Play sprite animation on canvas. Params: spriteSheetId, x, y, animation, fps, scale
- export: Save the sheet. Params: spriteSheetId, format (png|webp) → { filePath, metadataPath (JSON: where each frame lies) }`,
    inputSchema: {
      type: 'object',
      properties: {
        action: {
          type: 'string',
          enum: ['generate', 'play', 'export'],
          description: 'Sprite sheet action',
        },
        skeletonId: { type: 'string', description: 'Skeleton ID (for generate)' },
        spriteSheetId: { type: 'string', description: 'Sprite sheet ID (for play/export)' },
        name: { type: 'string', description: 'Sheet name' },
        poses: {
          type: 'array',
          items: { type: 'object', properties: { name: { type: 'string' }, poseId: { type: 'string' } }, required: ['name', 'poseId'] },
          description: 'Explicit pose list',
        },
        transition: {
          type: 'object',
          properties: { poseIdA: { type: 'string' }, poseIdB: { type: 'string' }, frameCount: { type: 'number' }, name: { type: 'string' } },
          description: 'Interpolate between two poses',
        },
        bakedAnimation: {
          type: 'object',
          properties: { duration: { type: 'number' }, fps: { type: 'number' }, name: { type: 'string' } },
          description: 'Bake timeline animation into frames',
        },
        animations: {
          type: 'object',
          additionalProperties: { type: 'object', properties: { frames: { type: 'array', items: { type: 'string' } }, fps: { type: 'number' }, loop: { type: 'boolean' } } },
          description: 'Animation definitions mapping name to frame sequences',
        },
        padding: { type: 'number', description: 'Padding between frames (default: 1)' },
        x: { type: 'number', description: 'X position for playback' },
        y: { type: 'number', description: 'Y position for playback' },
        animation: { type: 'string', description: 'Animation name to play' },
        fps: { type: 'number', description: 'Frame rate (default: 12)' },
        scale: { type: 'number', description: 'Scale factor (default: 1)' },
        format: { type: 'string', enum: ['png', 'webp'], description: 'Export format (default: png)' },
      },
      required: ['action'],
    },
  },

  {
    name: 'pinepaper_interaction',
    annotations: {
      title: 'Interaction',
      readOnlyHint: false,
      destructiveHint: true,
      idempotentHint: false,
      openWorldHint: false,
    },
    description: `Add continuous behaviors that answer the pointer on a LIVE page, and trigger interaction actions. Nothing of a behavior is in a film or a picture: for movement in a film use pinepaper_add_relation (orbits, follows, avoids) or keyframes.

ACTIONS:
- add_behavior: Attach a continuous behavior. Params: itemId, behaviorType, params
- remove_behavior: Remove a behavior. Params: itemId, behaviorId
- trigger_action: Fire an interaction action. Params: actionType, params
- get_state: Get interaction state (score, progress, step)

BEHAVIOR TYPES: repel, attract, follow, orbit, slingshot, physics_body, draggable_constrained
- repel params: strength, maxDistance, minDistance, returnSpeed (0–1, default 0.08 — how fast the item eases back to its home position once the target/cursor leaves; returnSpeed: 0 freezes it scattered instead of reforming).

ACTION TYPES: navigate, show, hide, animate, stopAnimation, setState, incrementScore, playTimeline, pauseTimeline, seekTimeline, showFeedback, complete
ACTION PARAMS: show / hide / stopAnimation: { items: [ids] } (itemId is accepted); animate: { items, animation?, speed? }; incrementScore: { points } (default 1; amount is accepted); setState: { key, value }.`,
    inputSchema: {
      type: 'object',
      properties: {
        action: {
          type: 'string',
          enum: ['add_behavior', 'remove_behavior', 'trigger_action', 'get_state'],
          description: 'Interaction action',
        },
        itemId: { type: 'string', description: 'Target item ID' },
        behaviorType: {
          type: 'string',
          enum: ['repel', 'attract', 'follow', 'orbit', 'slingshot', 'physics_body', 'draggable_constrained'],
          description: 'Continuous behavior type',
        },
        behaviorId: { type: 'string', description: 'Behavior ID (for remove_behavior)' },
        actionType: {
          type: 'string',
          enum: ['navigate', 'show', 'hide', 'animate', 'stopAnimation', 'setState', 'incrementScore', 'playTimeline', 'pauseTimeline', 'seekTimeline', 'showFeedback', 'complete'],
          description: 'Interaction action type (for trigger_action)',
        },
        params: {
          type: 'object',
          description: 'Action-specific or behavior-specific parameters',
        },
      },
      required: ['action'],
    },
  },

  // ---------------------------------------------------------------------------
  // WIDGET EXPORT
  // ---------------------------------------------------------------------------
  {
    name: 'pinepaper_export_widget',
    annotations: {
      title: 'Export Widget',
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
    description: `Export current scene as a PineWidget (pp:PinePaper ontology JSON v0.4.3).

Returns portable scene data with items, relations, animations, masks, and interactions serialized in the pp:PinePaper semantic format. Includes embed code snippet for external sites. Contraption rules, bound text, layout constraints and relation windows run in the widget; a rule with a custom action function is left out, with a warning (widget-contraption-custom).

Params: download (bool), filename, includeInteractions (bool, default true), minify (bool)`,
    inputSchema: {
      type: 'object',
      properties: {
        download: { type: 'boolean', description: 'Trigger browser download (default: false)' },
        filename: { type: 'string', description: 'Output filename (default: widget-scene.json)' },
        includeInteractions: { type: 'boolean', description: 'Include interaction triggers (default: true)' },
        minify: { type: 'boolean', description: 'Minify JSON output (default: false)' },
      },
    },
  },

  {
    name: 'pinepaper_export_widget_html',
    annotations: {
      title: 'Export Widget HTML',
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
    description: `Export current scene as a self-contained HTML page with tree-shaken PineWidget runtime.

Generates a single HTML file (<20KB typical) with inline scene data and only the JavaScript code needed for the specific items, relations, and features used. No external dependencies.

Params: title (page title), download (bool)`,
    inputSchema: {
      type: 'object',
      properties: {
        title: { type: 'string', description: 'HTML page title (default: PinePaper Widget)' },
        lang: { type: 'string', description: 'BCP 47 language tag for the page (default en), e.g. "ar", "hi", "zh-Hans".' },
        dir: { type: 'string', enum: ['ltr', 'rtl', 'auto'], description: 'Text direction for the page — "rtl" for Arabic / Hebrew.' },
        alt: { type: 'string', description: 'Text alternative for the animation: the canvas gets role="img" and this as its aria-label, and the page a meta description. Screen readers otherwise announce nothing.' },
        download: { type: 'boolean', description: 'Trigger browser download (default: false)' },
      },
    },
  },

  // ---------------------------------------------------------------------------
  // DOMAIN: TEMPLATE TOOL
  // ---------------------------------------------------------------------------
  {
    name: 'pinepaper_apply_template',
    annotations: {
      title: 'Apply Template',
      readOnlyHint: false,
      destructiveHint: true,
      idempotentHint: false,
      openWorldHint: false,
    },
    description: `Load a pre-built template design onto the canvas, or list available templates.

USE WHEN:
- User wants to start from a pre-made design
- User asks for a template, preset, or starter layout
- User wants to see what templates are available
- Need a quick starting point for social media, presentations, etc.

⚠️ DESTRUCTIVE: Loading a template replaces the current canvas content.

MODES:
1. LIST MODE: Set listOnly: true (or omit templateId) to browse available templates
   - Optionally filter by category
2. LOAD MODE: Provide a templateId to apply that template

TEMPLATE CATEGORIES (13):
- social-media, meme, business, education, creative, tech, global,
  indigenous, seasonal, masking, scenes, diagrams, maps

EXAMPLES:
- List all templates: { "listOnly": true }
- List by category: { "category": "social-media", "listOnly": true }
- Load template: { "templateId": "solar-system-education" }`,
    inputSchema: {
      type: 'object',
      properties: {
        templateId: {
          type: 'string',
          description: 'Template ID to load (omit to list templates)',
        },
        category: {
          type: 'string',
          enum: ['social-media', 'meme', 'business', 'education', 'creative', 'tech', 'global', 'indigenous', 'seasonal', 'masking', 'scenes', 'diagrams', 'maps'],
          description: 'Filter templates by category',
        },
        listOnly: {
          type: 'boolean',
          description: 'If true, only list available templates without loading (default: false)',
        },
      },
    },
  },

  // ---------------------------------------------------------------------------
  // DOMAIN: DIAGRAM TOOLS
  // ---------------------------------------------------------------------------
  {
    name: 'pinepaper_create_diagram_shape',
    annotations: {
      title: 'Create Diagram Shape',
      readOnlyHint: false,
      destructiveHint: false,
      idempotentHint: false,
      openWorldHint: false,
    },
    description: `Create a diagram shape on the canvas. Diagram shapes are specialized shapes for flowcharts, UML diagrams, network diagrams, and similar technical drawings.

USE WHEN:
- Creating flowcharts, process diagrams, or workflows
- Building UML class diagrams, use case diagrams, or sequence diagrams
- Designing network topology diagrams
- Making organizational charts or decision trees
- Any technical or architectural diagram

SHAPE TYPES:

Flowchart shapes:
- process: Rectangle for process steps
- decision: Diamond for yes/no decisions
- terminal: Rounded rectangle for start/end
- data: Parallelogram for data I/O
- document: Wavy-bottom rectangle for documents
- database: Cylinder for database/storage
- preparation: Hexagon for preparation steps

UML shapes:
- uml-class: Class box with name/attributes/methods sections
- uml-usecase: Ellipse for use case
- uml-actor: Stick figure for actor

Network shapes:
- cloud: Cloud shape for cloud services
- server: Server rack shape

Basic shapes and speech bubbles: every other name in shapeType (pinepaper_get_diagram_shapes gives sizes)

All shapes:
- Have connection ports for connectors
- Support labels inside the shape (below a stick figure and a server)
- Can be connected using pinepaper_connect or pinepaper_connect_ports

EXAMPLES:
- Flowchart start: {shapeType: "terminal", label: "Start", position: {x: 400, y: 100}}
- Decision node: {shapeType: "decision", label: "Is valid?", position: {x: 400, y: 200}}
- Database: {shapeType: "database", label: "Users DB", position: {x: 600, y: 200}}
- UML Class: {shapeType: "uml-class", label: "User", width: 180, height: 150}

WORKFLOW TIP:
After creating shapes, use pinepaper_connect to draw connectors between them.
Use pinepaper_auto_layout to automatically arrange shapes in a clean layout.`,
    inputSchema: {
      type: 'object',
      properties: {
        shapeType: {
          type: 'string',
          enum: ENGINE_SHAPES.map((x) => x.id),
          description: 'Type of diagram shape to create',
        },
        name: {
          type: 'string',
          description: 'Name of the shape: later calls take it in place of the id',
        },
        position: {
          type: 'object',
          properties: {
            x: { type: 'number', description: 'X coordinate (default: the middle of the page)' },
            y: { type: 'number', description: 'Y coordinate (default: the middle of the page)' },
          },
          description: 'Position on canvas',
        },
        width: {
          type: 'number',
          description: 'Shape width in pixels. Without a size the kind keeps its own, and grows with its words',
        },
        height: {
          type: 'number',
          description: 'Shape height in pixels',
        },
        label: {
          type: 'string',
          description: 'Words of the shape: set as large as the box allows, over several lines if need be',
        },
        style: {
          type: 'object',
          properties: {
            fillColor: { type: 'string', description: 'Fill color' },
            strokeColor: { type: 'string', description: 'Stroke color' },
            strokeWidth: { type: 'number', description: 'Stroke width' },
          },
          description: 'Visual styling options',
        },
      },
      required: ['shapeType'],
    },
  },

  {
    name: 'pinepaper_connect',
    annotations: {
      title: 'Connect Items',
      readOnlyHint: false,
      destructiveHint: false,
      idempotentHint: false,
      openWorldHint: false,
    },
    description: `Connect two items with a smart connector. This is the primary way to draw lines/arrows between diagram shapes.

USE WHEN:
- Drawing arrows between flowchart steps
- Connecting UML classes with associations
- Creating network connections between nodes
- Any diagram that needs lines/arrows between elements

CONNECTOR FEATURES:
- Automatic port selection (finds nearest ports)
- Smart routing to avoid overlapping shapes
- flow: the line runs as moving dashes toward the target
- Arrow heads on either or both ends
- Labels on connectors

ROUTING TYPES:
- orthogonal: Right-angle turns only (default, best for flowcharts)
- direct: Straight line between points
- curved: Bezier curve with adjustable curvature

ARROW STYLES:
- classic: Standard filled arrow (default for head)
- stealth: Narrow sharp arrow
- sharp: Simple pointed arrow
- open: Outline arrow (not filled)
- diamond: Diamond shape (for UML aggregation)
- circle: Circle (for UML composition)
- none: No arrowhead (default for tail)

LINE STYLES:
- solid: Continuous line (default)
- dashed: Dashed line (for optional relationships)
- dotted: Dotted line (for dependencies)

FLOW:
flow: true turns the line into dashes that run toward the target, in the studio and in a film.

EXAMPLES:
- Simple arrow: {sourceItemId: "shape_1", targetItemId: "shape_2"}
- Curved line: {sourceItemId: "a", targetItemId: "b", routing: "curved", curvature: 0.7}
- Dashed dependency: {sourceItemId: "a", targetItemId: "b", lineStyle: "dashed", headStyle: "open"}
- Two-way arrow: {sourceItemId: "a", targetItemId: "b", headStyle: "classic", tailStyle: "classic"}
- Labeled connection: {sourceItemId: "a", targetItemId: "b", label: "1..*"}

RETURNS:
- connectorId: ID of the connector (use for updates/removal)
- sourceItemId, targetItemId: Connected items
- alreadyConnected: the two were joined there before; that line took what this call wrote, and no second one was drawn`,
    inputSchema: {
      type: 'object',
      properties: {
        id: {
          type: 'string',
          description: 'Requested connector id. The studio may not honour it (the result says idHonoured): always use the connectorId the result returns in pinepaper_update_connector / pinepaper_remove_connector.',
        },
        sourceItemId: {
          type: 'string',
          description: 'Registry ID of the source item (where arrow starts)',
        },
        targetItemId: {
          type: 'string',
          description: 'Registry ID of the target item (where arrow points)',
        },
        routing: {
          type: 'string',
          enum: ['direct', 'orthogonal', 'curved'],
          description: 'Connector routing style (default: orthogonal)',
        },
        lineColor: {
          type: 'string',
          description: 'Line color (default: #4B5563)',
        },
        lineWidth: {
          type: 'number',
          description: 'Line width in pixels (default: 2)',
        },
        lineStyle: {
          type: 'string',
          enum: ['solid', 'dashed', 'dotted'],
          description: 'Line style (default: solid)',
        },
        headStyle: {
          type: 'string',
          enum: ['classic', 'stealth', 'sharp', 'open', 'diamond', 'circle', 'none'],
          description: 'Arrow head style at target (default: classic)',
        },
        tailStyle: {
          type: 'string',
          enum: ['classic', 'stealth', 'sharp', 'open', 'diamond', 'circle', 'none'],
          description: 'Arrow style at source (default: none)',
        },
        label: {
          type: 'string',
          description: 'Text label on the connector',
        },
        curvature: {
          type: 'number',
          description: 'Curve intensity for curved routing (0.1-1.0, default: 0.5)',
        },
        flow: {
          type: 'boolean',
          description: 'The line runs as moving dashes toward the target (default: false)',
        },
      },
      required: ['sourceItemId', 'targetItemId'],
    },
  },

  {
    name: 'pinepaper_connect_ports',
    annotations: {
      title: 'Connect Specific Ports',
      readOnlyHint: false,
      destructiveHint: false,
      idempotentHint: false,
      openWorldHint: false,
    },
    description: `Connect two specific ports on items. Use this when you need precise control over which ports the connector attaches to.

USE WHEN:
- Need connector to attach to specific side of shape
- Creating complex diagrams where automatic port selection isn't ideal
- Building circuit-like diagrams with specific entry/exit points
- Connecting specific input/output ports

PORT POSITIONS:
Standard positions:
- top, bottom, left, right: Center of each edge
- top-left, top-right, bottom-left, bottom-right: Corners
- center: Center of the shape

Line/path specific:
- start: Beginning of path
- end: End of path
- path_0, path_1, ...: the ports pinepaper_add_ports sets along a path

EXAMPLES:
- Top to bottom: {sourceItemId: "a", sourcePort: "bottom", targetItemId: "b", targetPort: "top"}
- Left to right: {sourceItemId: "a", sourcePort: "right", targetItemId: "b", targetPort: "left"}
- Corner connection: {sourceItemId: "a", sourcePort: "bottom-right", targetItemId: "b", targetPort: "top-left"}

CONFIG OPTIONS:
Same as pinepaper_connect: routing, lineColor, lineWidth, lineStyle, headStyle, tailStyle, label, curvature, flow`,
    inputSchema: {
      type: 'object',
      properties: {
        id: {
          type: 'string',
          description: 'Requested connector id. The studio may not honour it (the result says idHonoured): always use the connectorId the result returns in pinepaper_update_connector / pinepaper_remove_connector.',
        },
        sourceItemId: {
          type: 'string',
          description: 'Registry ID of the source item',
        },
        sourcePort: {
          type: 'string',
          description: 'Port on the source item: top, bottom, left, right, top-left, top-right, bottom-left, bottom-right, center, start, end, or path_0, path_1, ...',
        },
        targetItemId: {
          type: 'string',
          description: 'Registry ID of the target item',
        },
        targetPort: {
          type: 'string',
          description: 'Port on the target item: top, bottom, left, right, top-left, top-right, bottom-left, bottom-right, center, start, end, or path_0, path_1, ...',
        },
        config: {
          type: 'object',
          properties: {
            routing: { type: 'string', enum: ['direct', 'orthogonal', 'curved'] },
            lineColor: { type: 'string' },
            lineWidth: { type: 'number' },
            lineStyle: { type: 'string', enum: ['solid', 'dashed', 'dotted'] },
            headStyle: { type: 'string', enum: ['classic', 'stealth', 'sharp', 'open', 'diamond', 'circle', 'none'] },
            tailStyle: { type: 'string', enum: ['classic', 'stealth', 'sharp', 'open', 'diamond', 'circle', 'none'] },
            label: { type: 'string' },
            curvature: { type: 'number' },
            flow: { type: 'boolean' },
          },
          description: 'Connector configuration options',
        },
      },
      required: ['sourceItemId', 'sourcePort', 'targetItemId', 'targetPort'],
    },
  },

  {
    name: 'pinepaper_add_ports',
    annotations: {
      title: 'Add Ports to Item',
      readOnlyHint: false,
      destructiveHint: false,
      idempotentHint: false,
      openWorldHint: false,
    },
    description: `Add connection ports to an existing item. Ports are anchor points where connectors can attach.

USE WHEN:
- Adding custom port positions to shapes
- Enabling connections on items that don't have ports
- Creating specialized connection points for complex diagrams

PORT TYPES:
- standard: Standard 4 ports (top, bottom, left, right)
- line: 2 ports (start, end) for a line or an open path
- path: count ports (default 4) spread along an outline: path_0, path_1, ...
- custom: User-defined port positions

CUSTOM PORTS:
Define specific ports with position and type:
- position: where on the item (top, bottom, left, right, corners)
- type: input (accept incoming), output (start outgoing), or both
A place that has a port already keeps it, and it takes the type given: every diagram shape has the standard four.

EXAMPLES:
- Standard 4 ports: {itemId: "shape_1", portType: "standard"}
- Line endpoints: {itemId: "line_1", portType: "line"}
- Path with 5 ports: {itemId: "path_1", portType: "path", count: 5}
- Custom ports: {itemId: "shape_1", portType: "custom", ports: [{position: "top", type: "input"}, {position: "bottom", type: "output"}]}`,
    inputSchema: {
      type: 'object',
      properties: {
        itemId: {
          type: 'string',
          description: 'Registry ID of the item to add ports to',
        },
        portType: {
          type: 'string',
          enum: ['standard', 'line', 'path', 'custom'],
          description: 'Type of port configuration (default: standard)',
        },
        ports: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              position: {
                type: 'string',
                enum: ['top', 'bottom', 'left', 'right', 'top-left', 'top-right', 'bottom-left', 'bottom-right', 'center', 'start', 'end'],
              },
              type: {
                type: 'string',
                enum: ['input', 'output', 'both'],
              },
            },
          },
          description: 'Custom port definitions (for portType: "custom")',
        },
        count: {
          type: 'number',
          description: 'Number of ports for path type',
        },
      },
      required: ['itemId'],
    },
  },

  {
    name: 'pinepaper_auto_layout',
    annotations: {
      title: 'Auto Layout',
      readOnlyHint: false,
      destructiveHint: false,
      idempotentHint: false,
      openWorldHint: false,
    },
    description: `Automatically arrange diagram items using a layout algorithm. This reorganizes items for cleaner, more readable diagrams.

USE WHEN:
- Diagram items are messy or overlapping
- Want to create a professional-looking layout automatically
- After adding many items, need to organize them
- Creating hierarchical structures (org charts, trees)

LAYOUT TYPES:

hierarchical:
- Best for: flowcharts, org charts, dependency graphs
- Arranges items in levels from top to bottom (or other directions)
- Respects connector direction for parent-child relationships
- Options: direction (TB/BT/LR/RL), levelSpacing, nodeSpacing

force-directed:
- Best for: network diagrams, relationship graphs
- Uses physics simulation (attraction/repulsion)
- Good for showing clusters and relationships
- Options: iterations, attraction, repulsion

tree:
- Best for: hierarchies, file systems, family trees
- Similar to hierarchical but optimized for tree structures
- Options: direction, levelSpacing, nodeSpacing (the gaps between the boxes)

radial:
- Best for: mind maps, hub-and-spoke diagrams
- Places items in rings around a center, as wide as the page lets them
- Options: centerX, centerY, startRadius, radiusStep (then the rings are circles of that size)

grid:
- Best for: equal-importance items, component libraries
- Arranges items in rows and columns
- Options: columns, cellWidth, cellHeight

ANIMATION:
By default, items animate smoothly to their new positions.
Set animate: false for instant repositioning.

EXAMPLES:
- Flowchart layout: {layoutType: "hierarchical", options: {direction: "TB", levelSpacing: 100}}
- Network diagram: {layoutType: "force-directed", options: {iterations: 200, repulsion: 2000}}
- Mind map: {layoutType: "radial", options: {centerX: 400, centerY: 300}}
- Grid of icons: {layoutType: "grid", options: {columns: 4, cellWidth: 120}}

WHAT IS LAID OUT:
Without itemIds: the diagram shapes and whatever a connector joins; a title or a picture stays where it is. On a page without a diagram, every item. With itemIds only those, by id or name. They are CANVAS ids (item_N) — after pinepaper_import_mermaid, use its nodeItemIds, not the mermaid ids (A, B…), which lay out nothing.`,
    inputSchema: {
      type: 'object',
      properties: {
        layoutType: {
          type: 'string',
          enum: ['hierarchical', 'force-directed', 'tree', 'radial', 'grid'],
          description: 'Layout algorithm to use',
        },
        itemIds: {
          type: 'array',
          items: { type: 'string' },
          description: 'Canvas item ids (item_N) to layout (default: all diagram items). After import_mermaid, its nodeItemIds.',
        },
        options: {
          type: 'object',
          properties: {
            direction: {
              type: 'string',
              enum: ['TB', 'BT', 'LR', 'RL'],
              description: 'Layout direction (TB=top-to-bottom, LR=left-to-right, etc.)',
            },
            levelSpacing: {
              type: 'number',
              description: 'Spacing between levels',
            },
            nodeSpacing: {
              type: 'number',
              description: 'Spacing between the nodes of a level',
            },
            iterations: {
              type: 'number',
              description: 'Iterations for force-directed layout (default: 100)',
            },
            attraction: {
              type: 'number',
              description: 'Attraction force for connected nodes (default: 0.01)',
            },
            repulsion: {
              type: 'number',
              description: 'Repulsion force between all nodes (default: 1000)',
            },
            columns: {
              type: 'number',
              description: 'Number of columns for grid layout',
            },
            cellWidth: {
              type: 'number',
              description: 'Cell width for grid layout (default: 150)',
            },
            cellHeight: {
              type: 'number',
              description: 'Cell height for grid layout (default: 100)',
            },
            centerX: {
              type: 'number',
              description: 'Center X for radial layout',
            },
            centerY: {
              type: 'number',
              description: 'Center Y for radial layout',
            },
            startRadius: {
              type: 'number',
              description: 'Radius of the first ring, for radial layout',
            },
            radiusStep: {
              type: 'number',
              description: 'Distance from ring to ring, for radial layout',
            },
            animate: {
              type: 'boolean',
              description: 'Animate transition to new positions (default: true)',
            },
            animationDuration: {
              type: 'number',
              description: 'Animation duration in ms (default: 300)',
            },
          },
          description: 'Layout-specific options',
        },
      },
      required: ['layoutType'],
    },
  },

  {
    name: 'pinepaper_get_diagram_shapes',
    annotations: {
      title: 'Get Diagram Shapes',
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
    description: `[Utility] Get a list of available diagram shapes with their properties.

USE WHEN:
- Need to see what diagram shapes are available
- Want to know default sizes and styling for shapes
- Building dynamic UI that shows shape options

CATEGORIES:
- flowchart: process, decision, terminal, data, document, database, preparation
- uml: uml-class, uml-usecase, uml-actor
- network: cloud, server
- basic: rectangle, circle, triangle, star, hexagon, heart, arrow and more
- comment: speech bubbles

RETURNS:
Array of shape definitions including:
- id: What to pass as shapeType
- name, category, description
- defaultSize: { width, height } when none is given
- defaultStyle: Default colors and stroke`,
    inputSchema: {
      type: 'object',
      properties: {
        category: {
          type: 'string',
          enum: ['flowchart', 'uml', 'network', 'basic', 'comment'],
          description: 'Filter by category (optional - returns all if not specified)',
        },
      },
    },
  },

  {
    name: 'pinepaper_update_connector',
    annotations: {
      title: 'Update Connector',
      readOnlyHint: false,
      destructiveHint: true,
      idempotentHint: true,
      openWorldHint: false,
    },
    description: `Update the style or label of an existing connector.

USE WHEN:
- Changing connector appearance after creation
- Updating connector labels
- Changing arrow styles or colors

UPDATABLE PROPERTIES:
- style: lineColor, lineWidth, headStyle, tailStyle, routing, lineStyle
- flow: true makes the line run as moving dashes toward the target, false stops it
- label: Text label on the connector
- labelPosition: Position along path (0-1, where 0.5 is middle)

EXAMPLES:
- Change color: {connectorId: "conn_1", style: {lineColor: "#ef4444"}}
- Add label: {connectorId: "conn_1", label: "data flow"}
- Change to dashed: {connectorId: "conn_1", style: {lineStyle: "dashed"}}
- Move label: {connectorId: "conn_1", labelPosition: 0.25}`,
    inputSchema: {
      type: 'object',
      properties: {
        connectorId: {
          type: 'string',
          description: 'ID of the connector to update',
        },
        style: {
          type: 'object',
          properties: {
            lineColor: { type: 'string' },
            lineWidth: { type: 'number' },
            headStyle: { type: 'string', enum: ['classic', 'stealth', 'sharp', 'open', 'diamond', 'circle', 'none'] },
            tailStyle: { type: 'string', enum: ['classic', 'stealth', 'sharp', 'open', 'diamond', 'circle', 'none'] },
            routing: { type: 'string', enum: ['direct', 'orthogonal', 'curved'] },
            lineStyle: { type: 'string', enum: ['solid', 'dashed', 'dotted'] },
            flow: { type: 'boolean' },
          },
          description: 'Style properties to update',
        },
        flow: {
          type: 'boolean',
          description: 'true: moving dashes toward the target; false: a line that stands still',
        },
        label: {
          type: 'string',
          description: 'New label text',
        },
        labelPosition: {
          type: 'number',
          description: 'Label position along path (0-1)',
        },
      },
      required: ['connectorId'],
    },
  },

  {
    name: 'pinepaper_remove_connector',
    annotations: {
      title: 'Remove Connector',
      readOnlyHint: false,
      destructiveHint: true,
      idempotentHint: true,
      openWorldHint: false,
    },
    description: `Remove a connector from the canvas.

USE WHEN:
- Deleting a connection between items
- Removing incorrect links
- Restructuring diagram connections`,
    inputSchema: {
      type: 'object',
      properties: {
        connectorId: {
          type: 'string',
          description: 'ID of the connector to remove',
        },
      },
      required: ['connectorId'],
    },
  },

  {
    name: 'pinepaper_diagram_mode',
    annotations: {
      title: 'Diagram Mode',
      readOnlyHint: false,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
    description: `Control the diagram mode for interactive editing.

USE WHEN:
- Switching between drawing and selection modes
- Enabling/disabling diagram-specific UI
- Setting up the canvas for diagram creation

ACTIONS:
- activate: Enable diagram mode (shows grid, snap, port indicators)
- deactivate: Return to normal canvas mode
- toggle: Switch between diagram and normal mode
- setMode: Set specific tool mode (select, connect, shape, pan)

TOOL MODES (for setMode action):
- select: Selection and moving items
- connect: Drawing connectors between items
- shape: Drawing new shapes (optionally specify shapeType)
- pan: Panning the canvas

EXAMPLES:
- Enter diagram mode: {action: "activate"}
- Exit diagram mode: {action: "deactivate"}
- Set to connect mode: {action: "setMode", mode: "connect"}
- Set to draw rectangles: {action: "setMode", mode: "shape", shapeType: "process"}`,
    inputSchema: {
      type: 'object',
      properties: {
        action: {
          type: 'string',
          enum: ['activate', 'deactivate', 'toggle', 'setMode'],
          description: 'Action to perform',
        },
        mode: {
          type: 'string',
          enum: ['select', 'connect', 'shape', 'pan'],
          description: 'Tool mode (for setMode action)',
        },
        shapeType: {
          type: 'string',
          enum: ENGINE_SHAPES.map((x) => x.id),
          description: 'Shape type for shape mode',
        },
      },
      required: ['action'],
    },
  },



  // ---------------------------------------------------------------------------
  // DOMAIN: MAP TOOLS — four action-dispatched tools replace 23 wrappers
  // ---------------------------------------------------------------------------
  {
    name: 'pinepaper_map',
    annotations: {
      title: 'Map: Load + Viewport',
      readOnlyHint: false,
      destructiveHint: false,
      idempotentHint: false,
      openWorldHint: false,
    },
    description: `Load a map and import/export its config. Call action: "load" first.

ACTIONS:
- load           — { mapId, projection?, center?: [lon, lat], options? } — mapId: world or worldHighRes (countries; worldHighRes in more detail), usa (states), usaCounties (known by name: all that share one take a colour together), canadaProvinces, indiaStates, or one region or country cut out of the world: africa, europe, france, …. options.fitBounds: [[west, south], [east, north]] in degrees fills the page with that area (mercator, naturalEarth, equalEarth): the sure way to show a country among its neighbours. Or center with options.scale, which puts that place in the middle; scale is the projection's own, unit-less number (about 1300 for India, 4000 for Texas on a 1080-tall page). center alone turns the whole world to face that longitude. "usa" whole is drawn with Alaska and Hawaii as insets (albersUsa)
- pan, zoom      — REFUSED: the map has no view transform, and a camera move would change only the studio view, which a canvas export ignores. For a moving frame, keyframe a camera animation and export with framing:"camera"
- export_config  — {}
- import_custom  — { geojson | url, projection?, fillColor?, strokeColor?, strokeWidth?, options? (as for load) } — the studio page may not read most addresses: pass the contents as geojson

For region styling/selection use pinepaper_map_regions; for animations use pinepaper_map_animation; for CSV/GeoJSON/source-info use pinepaper_map_data.`,
    inputSchema: {
      type: 'object',
      properties: {
        action: { type: 'string', enum: ['load', 'pan', 'zoom', 'export_config', 'import_custom'], description: 'Map action' },
        mapId: { type: 'string', enum: [...ENGINE_MAPS], description: 'Which map (load)' },
        projection: { type: 'string', enum: [...ENGINE_MAP_PROJECTIONS], description: 'Projection (load / import_custom)' },
        fillColor: { type: 'string', description: 'Colour of the land' },
        strokeColor: { type: 'string', description: 'Colour of the borders' },
        strokeWidth: { type: 'number', description: 'Width of the borders' },
        center: { type: 'array', items: { type: 'number' }, minItems: 2, maxItems: 2, description: 'load: [lon, lat] the projection centres on' },
        options: { type: 'object', description: 'Map options (load)', additionalProperties: true },
        lat: { type: 'number', description: 'Latitude (pan)' },
        lon: { type: 'number', description: 'Longitude (pan)' },
        level: { type: 'number', description: 'Zoom level (zoom)' },
        duration: { type: 'number', description: 'Animation duration (pan, zoom; default 0.5)' },
        url: { type: 'string', description: 'GeoJSON/TopoJSON URL (import_custom)' },
        geojson: { type: 'object', description: 'Inline GeoJSON (import_custom)' },
      },
      required: ['action'],
    },
  },
  {
    name: 'pinepaper_map_regions',
    annotations: {
      title: 'Map: Region Styling + Selection',
      readOnlyHint: false,
      destructiveHint: false,
      idempotentHint: false,
      openWorldHint: false,
    },
    description: `Highlight, color, label, and select map regions. Requires a map loaded via pinepaper_map { action: "load" } first.

ACTIONS:
- highlight        — { regionIds: string[], color?, opacity? }   opacity 0..1 tints over the land: pre-blended over the region's land fill, drawn opaque
- unhighlight      — { regionIds?: string[] }              omit to clear all
- apply_colors     — { data: Record<regionId, value>, options? }   choropleth coloring
- add_marker       — { lat, lon, label?, color?, size?, shape?: circle|pin|star }   a pin's tip is the place
- add_labels       — { regions?: string[], style?: { fontSize, color, backgroundColor }, formatter? }   without regions every one that has room gets its name; formatter is a text with {name}, {code} or {value}, e.g. "{name}: {value}". Each gets an itemId, and moves with the colour behind it; the words of one that has a colour behind it are its label, as on any labelled shape
- get_at_point     — { x, y }                              region id + name at canvas coords, and its (lon, lat)
- select           — { regionIds: string[] }
- deselect         — { regionIds?: string[] }              omit to deselect all
- get_highlighted  — {}                                    every region highlight OR apply_colors coloured (one colour channel)

highlight and apply_colors return the regions they coloured, by id, and name any id not on the map (notFound / unmatched).`,
    inputSchema: {
      type: 'object',
      properties: {
        action: { type: 'string', enum: ['highlight', 'unhighlight', 'apply_colors', 'add_marker', 'add_labels', 'get_at_point', 'select', 'deselect', 'get_highlighted'], description: 'Region action' },
        regionIds: { type: 'array', items: { type: 'string' } },
        color: { type: 'string', description: 'fillColor is the same' },
        fillColor: { type: 'string', description: 'The same as color' },
        opacity: { type: 'number' },
        data: { type: 'object', description: 'Region → value (apply_colors)', additionalProperties: true },
        options: { type: 'object', additionalProperties: true },
        lat: { type: 'number' },
        lon: { type: 'number' },
        label: { type: 'string' },
        size: { type: 'number' },
        shape: { type: 'string', enum: ['circle', 'pin', 'star'] },
        regions: { type: 'array', items: { type: 'string' } },
        style: { type: 'object', additionalProperties: true },
        formatter: { type: 'string' },
        x: { type: 'number' },
        y: { type: 'number' },
      },
      required: ['action'],
    },
  },
  {
    name: 'pinepaper_map_animation',
    annotations: {
      title: 'Map: Region Animations',
      readOnlyHint: false,
      destructiveHint: false,
      idempotentHint: false,
      openWorldHint: false,
    },
    description: `Animate map regions with keyframes or wave effects.

ACTIONS:
- animate_regions  — { regions: { [regionId]: [{ time, fillColor (or color), opacity?, easing? }, …at least 2] }, duration?, loop? }
- animate_wave     — { colors: [at least 2], waveDirection? (horizontal | vertical | radial), waveSpeed?, duration?, loop? } — the wave runs across ALL regions
- stop             — { regionIds?: string[], resetColors? }   without regionIds all of them stop
- get_animated     — {}`,
    inputSchema: {
      type: 'object',
      properties: {
        action: { type: 'string', enum: ['animate_regions', 'animate_wave', 'stop', 'get_animated'], description: 'Animation action' },
        regions: { description: 'animate_regions: an object of keyframes per region id.' },
        regionIds: { type: 'array', items: { type: 'string' }, description: 'stop: the regions to stop (omit for all).' },
        resetColors: { type: 'boolean', description: 'stop: reset regions to their default colours (default true).' },
        colors: { type: 'array', items: { type: 'string' }, description: 'animate_wave: colours the wave cycles through (at least 2).' },
        waveDirection: { type: 'string', enum: ['horizontal', 'vertical', 'radial'] },
        waveSpeed: { type: 'number' },
        duration: { type: 'number' },
        loop: { type: 'boolean' },
      },
      required: ['action'],
    },
  },
  {
    name: 'pinepaper_map_data',
    annotations: {
      title: 'Map: Data Import + Export',
      readOnlyHint: false,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
    description: `CSV / GeoJSON import-export and source-info introspection.

ACTIONS:
- export_csv               — { onlyColoured?, includeColors?, includeHighlighted?, includeSelected?, download?, filename? } — one row per region of the loaded map (id, name, highlighted, selected, colours, value), or only those that have a colour
- import_csv               — { csv (or csvText): string, applyColors?, applyHighlight?, applySelection? } — the CSV export_csv writes (one row per region id)
- export_geojson           — { includeStyles?, includeMetadata?, selectedOnly?, download?, filename? }
- export_original_geojson  — { download?, filename? }   source GeoJSON before styling
- source_info              — {}                          { source, projection, quality, regionCount, hasOriginalGeoJSON, isCustomImport }`,
    inputSchema: {
      type: 'object',
      properties: {
        action: { type: 'string', enum: ['export_csv', 'import_csv', 'export_geojson', 'export_original_geojson', 'source_info'], description: 'Data action' },
        csv: { type: 'string', description: 'import_csv: the CSV text (csvText is accepted too).' },
        csvText: { type: 'string' },
        applyColors: { type: 'boolean' },
        applyHighlight: { type: 'boolean' },
        applySelection: { type: 'boolean' },
        onlyColoured: { type: 'boolean' },
        includeColors: { type: 'boolean' },
        includeHighlighted: { type: 'boolean' },
        includeSelected: { type: 'boolean' },
        includeStyles: { type: 'boolean' },
        includeMetadata: { type: 'boolean' },
        selectedOnly: { type: 'boolean' },
        download: { type: 'boolean' },
        filename: { type: 'string' },
      },
      required: ['action'],
    },
  },
  {
    name: 'pinepaper_globe',
    annotations: {
      title: 'Map: Globe + World Tour',
      readOnlyHint: false,
      destructiveHint: false,
      idempotentHint: false,
      openWorldHint: false,
    },
    description: `Turn a loaded map into a spinning 3D globe and swing it on a cinematic world tour. Requires a map loaded via pinepaper_map { action: "load" } first; call action: "enable" to switch to globe (orthographic) mode.

ACTIONS:
- enable      — { rotation?: [lambda,phi,gamma], momentum?, showOcean? }     switch to globe mode
- disable     — {}                                                           leave globe mode: stops spin, drag and rotation (reload the map for a flat projection)
- rotate_to   — { lon, lat, duration? }                                       versor-slerp the globe to face a coordinate
- spin        — { speed?, axis?: "longitude"|"latitude", duration? }          continuous auto-rotation
- world_tour  — { regions?: string[] | coords?: [lon,lat][] with names?: string[], dwell?, travel?, tilt?, loop?, easing?, highlightColors?: string[], showLabels?, labelColor? }   the globe swings to each stop, colours the country and writes its name above (requires regions OR coords); the reply says how many seconds one round takes
- stop_tour   — { id? }                                                       omit id to stop all tours
- pin_item    — { itemId, lon, lat, hideOnFarSide? }                          pin a canvas item to the globe surface
- tour_item   — { itemId, regions?: string[] | coords?: [lon,lat][], dwell?, travel?, loop?, orient? }   move a canvas item along the globe (requires regions OR coords); orient turns it so that its right side leads: draw it pointing right`,
    inputSchema: {
      type: 'object',
      properties: {
        action: { type: 'string', enum: ['enable', 'disable', 'rotate_to', 'spin', 'world_tour', 'stop_tour', 'pin_item', 'tour_item'], description: 'Globe action' },
        rotation: { type: 'array', items: { type: 'number' }, description: 'Initial rotation [lambda, phi, gamma] (enable)' },
        momentum: { type: 'boolean', description: 'Drag-spin inertia (enable)' },
        showOcean: { type: 'boolean', description: 'Render ocean sphere (enable)' },
        lon: { type: 'number', description: 'Longitude (rotate_to, pin_item)' },
        lat: { type: 'number', description: 'Latitude (rotate_to, pin_item)' },
        duration: { type: 'number', description: 'Animation duration in seconds (rotate_to, spin)' },
        speed: { type: 'number', description: 'Spin speed deg/sec (spin)' },
        axis: { type: 'string', enum: ['longitude', 'latitude'], description: 'Spin axis (spin)' },
        regions: { type: 'array', items: { type: 'string' }, description: 'Region IDs to visit (world_tour, tour_item)' },
        coords: { type: 'array', items: { type: 'array', items: { type: 'number' } }, description: 'Coordinate stops [lon,lat][] (world_tour, tour_item)' },
        names: { type: 'array', items: { type: 'string' }, description: 'A name for each stop of coords (world_tour); without one, its country' },
        dwell: { type: 'number', description: 'Seconds dwelling at each stop' },
        travel: { type: 'number', description: 'Seconds travelling between stops' },
        tilt: { type: 'number', description: 'Camera tilt per stop (world_tour)' },
        loop: { type: 'boolean', description: 'Loop the tour' },
        easing: { type: 'string', description: 'Swing easing curve (world_tour)' },
        highlightColors: { type: 'array', items: { type: 'string' }, description: 'Highlight colors cycled per stop (world_tour)' },
        showLabels: { type: 'boolean', description: 'Label each stop (world_tour)' },
        labelColor: { type: 'string', description: 'Label text color (world_tour)' },
        id: { type: 'string', description: 'Tour id to stop (stop_tour)' },
        itemId: { type: 'string', description: 'Canvas item id (pin_item, tour_item)' },
        hideOnFarSide: { type: 'boolean', description: 'Hide item on far side of globe (pin_item)' },
        orient: { type: 'boolean', description: 'Turn the item so that its right side leads (tour_item)' },
      },
      required: ['action'],
    },
  },

  // ---------------------------------------------------------------------------
  // DOMAIN: FONT TOOLS — single action-dispatched tool replaces 16 wrappers
  // ---------------------------------------------------------------------------
  {
    name: 'pinepaper_font',
    annotations: {
      title: 'Font Studio',
      readOnlyHint: false,
      destructiveHint: true,
      idempotentHint: false,
      openWorldHint: false,
    },
    description: `Fonts: which ones you can USE, and authoring new ones.

Most of this tool is glyph authoring — drawing a typeface. If you just want to know what font families are available to set on a text item, that is ONE action:

- list_available       — { category?, loadedOnly? }  every family the studio can render, with whether its file is loaded yet
- load                 — { name }                    load a family NOW: the studio's catalogue first, then Google Fonts (e.g. Monoton). Returns available + via. Text tools also load on first use, so this is for checking up front.
- check                — { name, text? }             is this family really there, and can it draw THIS string? "available: false" means NOT LOADED YET — the result says whether it is loadable; use load. Pass the text: a font with four glyphs is installed and will still render most characters in the fallback face, and that second answer is the one that decides the pixels. Do NOT rely on document.fonts.check() — it returns true for a family that does not exist.
- fallbacks            — {}                          which text items on the canvas are silently drawing in something other than the family they asked for
- measure_text         — { content, fontFamily?, fontSize?, maxWidth?, ... } exact typography metrics {width, height, ascent, descent, lines, lineCount, fits, overflow} without screenshot loops
- register_font        — { family, url | dataUrl | base64 | filePath, descriptors? } register a custom/open-source TTF/OTF/WOFF2 font into the studio
- load_google_font     — { family, weights? }        explicitly fetch & register a Google Fonts family in the studio (the studio page contacts Google Fonts, which sees this machine's IP address; it needs the network even with PINEPAPER_OFFLINE=1, which only controls where the studio comes from)
- list_local_fonts     — {}                          list .ttf/.otf/.woff/.woff2 fonts in PINEPAPER_FONT_DIR

ACTIONS (authoring):
- show_studio          — {}                          open the Font Studio UI
- set_name             — { name }                    name the in-progress font
- get_required_chars   — { set?: string }            list chars to draw (default: minimum)
- get_status           — {}                          completion status
- create_glyph         — { character, pathId }       attach a path as a glyph
- create_space         — { width? }                  create a space glyph
- remove_glyph         — { character }
- set_metrics          — { metrics: { unitsPerEm?, ascender?, descender?, xHeight?, capHeight? } } (or top-level keys)
- export               — { download?: boolean }      write the font as an .otf file in the export folder; the reply gives its path (download: false also returns it as base64)
- load_into_document   — {}                          load the font for use in this canvas
- export_data          — { download?: boolean }      write the editable font data as a .json file in the export folder (download: false also returns it in the reply)
- import_data          — { data: object }            import from JSON
- clear                — {}                          reset everything
- remove_overlap       — { pathId }                  path cleanup
- correct_direction    — { pathId }                  path cleanup
- cleanup_path         — { pathId, removeOverlap?, correctDirection?, smooth?, smoothTolerance? }`,
    inputSchema: {
      type: 'object',
      properties: {
        action: {
          type: 'string',
          enum: [
            'list_available', 'check', 'load', 'fallbacks',
            'measure_text', 'register_font', 'load_google_font', 'list_local_fonts',
            'show_studio', 'set_name', 'get_required_chars', 'get_status',
            'create_glyph', 'create_space', 'remove_glyph', 'set_metrics',
            'export', 'load_into_document', 'export_data', 'import_data',
            'clear', 'remove_overlap', 'correct_direction', 'cleanup_path',
          ],
          description: 'Font Studio action',
        },
        text: { type: 'string', description: 'check: the string you intend to draw. Without it you learn only whether the family is installed, not whether it has glyphs for your characters.' },
        category: { type: 'string', description: 'list_available: narrow to one category (e.g. display, serif, mono).' },
        loadedOnly: { type: 'boolean', description: 'list_available: only families whose font file has already loaded. Unloaded ones still render once the studio fetches them.' },
        name: { type: 'string', description: 'Font family (check, load) or the font being built (set_name). family / fontFamily are accepted for it.' },
        family: { type: 'string', description: 'Alias of name, for check / load.' },
        set: { type: 'string', description: 'Character set name (get_required_chars; default "minimum")' },
        character: { type: 'string', description: 'Single-character glyph identifier (create_glyph, remove_glyph)' },
        pathId: { type: 'string', description: 'Item id of the path source (create_glyph, remove_overlap, correct_direction, cleanup_path)' },
        width: { type: 'number', description: 'Space-glyph width (create_space)' },
        download: { type: 'boolean', description: 'Trigger browser download (export, export_data); default true' },
        metrics: {
          type: 'object',
          description: 'Font metrics (set_metrics)',
          properties: {
            unitsPerEm: { type: 'number' },
            ascender: { type: 'number' },
            descender: { type: 'number' },
            xHeight: { type: 'number' },
            capHeight: { type: 'number' },
          },
        },
        data: { type: 'object', description: 'Font JSON payload (import_data)' },
        removeOverlap: { type: 'boolean', description: 'cleanup_path option' },
        correctDirection: { type: 'boolean', description: 'cleanup_path option' },
        smooth: { type: 'boolean', description: 'cleanup_path option (default true)' },
        smoothTolerance: { type: 'number', description: 'cleanup_path tolerance (default 2.5)' },
        content: { type: 'string', description: 'measure_text: text string to measure.' },
        fontFamily: { type: 'string', description: 'measure_text / register_font: CSS font family name.' },
        fontSize: { type: 'number', description: 'measure_text: font size in px.' },
        fontWeight: { anyOf: [{ type: 'string' }, { type: 'number' }], description: 'measure_text: font weight.' },
        fontStyle: { type: 'string', description: 'measure_text: normal | italic.' },
        letterSpacing: { anyOf: [{ type: 'number' }, { type: 'string' }], description: 'measure_text: letter spacing.' },
        wordSpacing: { anyOf: [{ type: 'number' }, { type: 'string' }], description: 'measure_text: word spacing.' },
        leading: { type: 'number', description: 'measure_text: line spacing in px.' },
        lineHeight: { type: 'number', description: 'measure_text: line-height multiplier or px.' },
        maxWidth: { type: 'number', description: 'measure_text: wrap width in px.' },
        maxHeight: { type: 'number', description: 'measure_text: max box height in px for fits calculation.' },
        textTransform: { type: 'string', description: 'measure_text: none | uppercase | lowercase | capitalize.' },
        url: { type: 'string', description: 'register_font: font URL.' },
        dataUrl: { type: 'string', description: 'register_font: data: URL containing font bytes.' },
        base64: { type: 'string', description: 'register_font: raw base64-encoded TTF/OTF/WOFF2 font bytes.' },
        filePath: { type: 'string', description: 'register_font: path of a .ttf/.otf/.woff/.woff2 file inside PINEPAPER_FONT_DIR (or an allowed folder), at most 16 MiB; symlinks that lead outside are refused.' },
        descriptors: { type: 'object', description: 'register_font: FontFace descriptors (weight, style, etc.).' },
        weights: { type: 'array', items: { anyOf: [{ type: 'number' }, { type: 'string' }] }, description: 'load_google_font: weights to load, e.g. [400, 600, 700].' },
      },
      required: ['action'],
    },
  },

  // ---------------------------------------------------------------------------
  // DOMAIN: LETTER COLLAGE TOOLS (Text Design)
  // ---------------------------------------------------------------------------
  {
    name: 'pinepaper_create_letter_collage',
    annotations: {
      title: 'Create Letter Collage',
      readOnlyHint: false,
      destructiveHint: false,
      idempotentHint: false,
      openWorldHint: false,
    },
    description: `Create stylized text with per-letter customization. Perfect for word games, ransom notes, gradient text, and creative typography.

USE WHEN:
- Creating Wordle-style word displays
- Making magazine cutout/ransom note text
- Designing gradient-filled text
- Building creative typography effects
- Creating paper craft style lettering

STYLE TYPES:
- tile: Wordle/Scrabble colored backgrounds (use with tile palettes)
- magazine: Mixed fonts/colors like cutouts
- paperCut: Shadow/depth like cut paper
- fold: Origami-style folded letters
- gradient: Each letter with gradient fill (gradientPalette, default rainbow)
- image: the letters are cut out of a picture on the page: imageItemId, its id or name (a photo; for a second word it is copied)
- particle: Each glyph sampled into a cloud of colored dots (re-typable "particle font"); reuses tile palettes. Optional particleSpacing / particleDotSize tune density.

TILE PALETTES:
- Game: wordle, scrabble
- Vibrant: candy, neon, rainbow
- Soft: pastel, cotton
- Natural: earth, ocean, forest, sunset
- Professional: corporate, minimal, slate
- Seasonal: christmas, halloween, spring
- Magazine: magazine, newspaper, vintage
- Paper Craft: paperCraft, origami, craftPaper

GRADIENT PALETTES:
rainbow, sunset, ocean, fire, gold, rose, ice, cyberpunk, neonGlow, purplePink

EXAMPLES:
- Wordle style: {text: "HELLO", style: "tile", palette: "wordle"}
- Ransom note: {text: "SECRET", style: "magazine", palette: "newspaper"}
- Gradient text: {text: "RAINBOW", style: "gradient", gradientPalette: "rainbow"}
- Neon style: {text: "GLOW", style: "tile", palette: "neon"}`,
    inputSchema: {
      type: 'object',
      properties: {
        text: {
          type: 'string',
          description: 'The text to stylize',
        },
        style: {
          type: 'string',
          enum: ['tile', 'magazine', 'paperCut', 'fold', 'gradient', 'image', 'particle'],
          description: 'Style type (default: tile)',
        },
        palette: {
          type: 'string',
          enum: [
            'wordle', 'scrabble',
            'candy', 'neon', 'rainbow',
            'pastel', 'cotton',
            'earth', 'ocean', 'forest', 'sunset',
            'corporate', 'minimal', 'slate',
            'christmas', 'halloween', 'spring',
            'magazine', 'newspaper', 'vintage',
            'paperCraft', 'origami', 'craftPaper',
          ],
          description: 'Color palette for tile/magazine styles',
        },
        position: {
          type: 'object',
          properties: {
            x: { type: 'number' },
            y: { type: 'number' },
          },
          description: 'Position on canvas (defaults to center)',
        },
        fontSize: {
          type: 'number',
          description: 'Base font size in pixels (default: 48)',
        },
        fontFamily: {
          type: 'string',
          description: 'Font family (default: Inter, sans-serif)',
        },
        spacing: {
          type: 'number',
          description: 'Letter spacing multiplier (default: 1.1)',
        },
        gradientPalette: {
          type: 'string',
          enum: ['rainbow', 'sunset', 'ocean', 'fire', 'gold', 'rose', 'ice', 'cyberpunk', 'neonGlow', 'purplePink'],
          description: 'Gradient palette (for style="gradient")',
        },
        imageItemId: { type: 'string', description: 'style image: the picture on the page the letters are cut out of (id or name)' },
        gradientDirection: {
          type: 'string',
          enum: ['vertical', 'horizontal', 'diagonal', 'radial'],
          description: 'Gradient direction (default: vertical)',
        },
        cornerRadius: {
          type: 'number',
          description: 'Corner radius for tile backgrounds (default: 4)',
        },
        shadowEnabled: {
          type: 'boolean',
          description: 'Enable drop shadows (default: true)',
        },
        particleSpacing: {
          type: 'number',
          description: 'Dot spacing for style="particle" (smaller = denser cloud; default ~fontSize*0.11)',
        },
        particleDotSize: {
          type: 'number',
          description: 'Base dot radius for style="particle" (default ~particleSpacing*0.44)',
        },
      },
      required: ['text'],
    },
  },
  {
    name: 'pinepaper_animate_letter_collage',
    annotations: {
      title: 'Animate Letter Collage',
      readOnlyHint: false,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
    description: `Apply animation to all letters in a collage with staggered timing.

USE WHEN:
- Adding entrance animations to text
- Creating typewriter-style reveals
- Making text bounce or pulse
- Adding dynamic effects to lettering

ANIMATION TYPES:
- pulse: Scale up and down rhythmically
- bounce: Bouncing motion
- fade: Fade in/out
- wobble: Side-to-side wobble
- rotate: Spinning rotation

STAGGER EFFECT:
Use staggerDelay to create wave-like animations where each letter starts slightly after the previous one. 0.1s is a good default for smooth wave effects.

EXAMPLES:
- Wave entrance: {collageId: "collage_1", animationType: "bounce", staggerDelay: 0.1}
- Pulsing text: {collageId: "collage_1", animationType: "pulse", staggerDelay: 0.05}
- Fast typewriter: {collageId: "collage_1", animationType: "fade", staggerDelay: 0.15}`,
    inputSchema: {
      type: 'object',
      properties: {
        collageId: {
          type: 'string',
          description: 'Collage ID from create_letter_collage',
        },
        animationType: {
          type: 'string',
          enum: ['pulse', 'bounce', 'fade', 'wobble', 'rotate'],
          description: 'Animation type to apply',
        },
        staggerDelay: {
          type: 'number',
          description: 'Delay between each letter animation start in seconds (default: 0.1)',
        },
        animationSpeed: {
          type: 'number',
          description: 'Animation speed multiplier (default: 1)',
        },
      },
      required: ['collageId', 'animationType'],
    },
  },
  // ---------------------------------------------------------------------------
  // DOMAIN: GENERATOR TOOLS
  // ---------------------------------------------------------------------------
  // @engine-surface-exempt drawMyArt — it is the ILLUSTRATIVE NAME in the draw
  // contract example below, not a call. Exempted narrowly rather than by
  // exempting tool descriptions wholesale: descriptions DO name real engine
  // methods, and checking them is what caught app.setTimeOffset being taught in
  // the agent guide when no such method exists.
  {
    name: 'pinepaper_execute_generator',
    annotations: {
      title: 'Execute Generator',
      readOnlyHint: false,
      destructiveHint: true,
      idempotentHint: false,
      openWorldHint: false,
    },
    description: `Execute a background generator to create procedural patterns.

CUSTOM GENERATORS — the draw contract. Define one as an app method through pinepaper_execute_custom_code:
  app.drawMyArt = function(params, options) { ...draw with paper... };
then invoke it with await app.executeGenerator('drawMyArt', params) in custom code, or through the batch execute_generator op with skipValidation:true. NO REGISTRATION IS REQUIRED — that is the whole contract. If you do register with app.generatorRegistry.register(), definition.fn (or the legacy onGenerate) is mandatory and a {draw} shape is refused by name.

THIS TOOL cannot invoke a custom generator: it hard-rejects any name outside its enum, deliberately, because the enum is what makes the built-ins discoverable and typo-proof. The two routes above are how you run your own.

Generator output is only PARTLY registered — drawSunsetScene registers 6 of its 27 objects, drawPattern none of 15 — so pinepaper_get_items and ontology queries see a partial view or nothing. The engine records the invocation instead: re-invoke with new params to "edit".

WHEN YOU WRITE THE GENERATOR, THAT IS YOUR CHOICE TO MAKE, and it is the important one. app.registerItem(item, type, properties) returns an id and makes the item selectable by the USER and addressable by you — colour changes, modify_item, keyframes, relations, ontology. Unregistered output is pixels: identical on screen and in the export, and untouchable afterwards without redrawing. Register the handful anyone might want to edit; leave the dense decorative bulk out, which is the memory reason the built-ins do the same.

USE WHEN:
- "add a sunburst background", "bokeh effect", "gradient mesh"
- "create wave pattern", "wind field", "fluid flow"
- "grid background", "geometric abstract", "noise texture"
- Creating dynamic procedural backgrounds

GENERATORS (highlights; all ${GeneratorNameSchema.options.length} are in the generatorName enum):
- FOREGROUND (product and story content, drawn as editable items rather than a backdrop): drawChatThread, drawPhoneFrame, drawBrowserMockup, drawTerminalTyping, drawMetricCard, drawFunnel, drawRoadmapTimeline, drawComparisonSplit, drawBeatCaptions. The output is editable by default: a foreground generator (the studio's ui, infographics and captions categories) runs with params.interactive: true unless you pass false, so each text and card is an item, and pinepaper_group ungroup on the composition (pinepaper_get_items lists it, with the generator name as its type) releases it into separate items. The reply says interactive: true when the default was applied. params.interactive: false gives one flat drawing.

Classic:
- drawSunburst: Radial rays from center (rayCount, colors, bgColor, opacity, rayGap, gradientRays)
- drawSunsetScene: Animated sunset with clouds (skyColors, sunCoreColor, sunGlowColor, cloudCount, skyOpacity, starCount, starColor, reflectionEnabled, reflectionOpacity)
- drawGrid: A field of shapes in rows and columns (shape: circle|square|diamond|triangle|star|hexagon, rows, cols, color1, color2, size: 0.1-1 of a cell, gap, randomRotation, colorMode: checkerboard|gradient|random|rows|columns, strokeColor, strokeWidth, opacity). A grid of LINES is pinepaper_create_grid.
- drawStackedCircles: Overlapping circles (circleCount, minRadius, maxRadius, colors, distribution: random|poisson|golden, opacityMin, opacityMax, blendMode, strokeWidth, strokeColor, sizeGradient, animation: pulse|float|none)
- drawCircuit: Tech circuit board (lineColor, nodeColor, density, traceOpacity, nodeOpacity, diagonalPaths, chipDensity: auto|none|low|medium|high)
- drawWaves: Layered wave pattern (waveCount, colors, amplitude, frequency, opacity, fill, fillOpacity, amplitudeVariation, blendMode)
- drawPattern: Shapes on a ring (baseShape: circle|square|triangle|hexagon|star|pentagon, repetitions, colors, shapeSize, orbitRadius, opacity, blendMode, layers: 1-5, layerScaleDecay)

New — Effects:
- drawBokeh: Soft-focus circles (circleCount, colors, minSize, maxSize, blurAmount, spread, blendMode, animated)

New — Organic:
- drawGradientMesh: Radial gradient blobs with screen blending (colors, blobCount, minSize, maxSize, blurRadius, blendMode, animated)
- drawFluidFlow: Sinusoidal stream paths (streamCount, colors, flowSpeed, turbulence, streamWidth, direction: horizontal|vertical|diagonal)
- drawOrganicFlow: Aurora/silk layers (layerCount, colors, amplitude, speed, blendMode, fillEnabled)

New — Geometric:
- drawGeometricAbstract: Mixed translucent shapes (shapeCount, shapeTypes: mixed|triangles|rectangles|circles|hexagons, colors, minSize, maxSize, blendMode, rotationRange)

New — Particles:
- drawWindField: Directional wind particles with noise turbulence (particleCount, colors, windDirection (degrees), windSpeed, turbulence, trailLength, trailWidth, opacity, bgColor; direction / speed are accepted for windDirection / windSpeed)

New — Textures:
- drawNoiseTexture: Perlin/grain/stipple noise (noiseType: perlin|grain|stipple, color, scale, density, intensity, animated)

New — Tech:
- drawGlobeWireframe: A wireframe globe (bgColor, globeColor, lineColor, nodeColor, lineWidth, lineOpacity, meridianCount, latitudeCount, globeRadius, nodeCount, nodeSize, animated, pulseSpeed)

PineMath — Math/Science:
- drawFunctionPlot: Plot y=f(x) (expression, xMin, xMax, yMin, yMax, color, lineWidth, showAxes, showGrid, steps, animate: none|scroll-right|scroll-left|oscillate|bounce|wipe|custom)
- drawParametricCurve: Plot (x(t),y(t)) Lissajous/spirals/roses (xExpression, yExpression, tMin, tMax, color, steps, scale, animate: none|linear|slow|fast|wave|bounce, trailFade)
- drawSimulation: Dynamic systems with ODE solvers (preset: pendulum|springMass|lorenz|doublePendulum|vanderpol, solver: euler|rk4|rk45, timeScale, showTrail, trailLength, trailColor, objectColor)
- drawSpectrumAnalyzer: FFT signal visualization (waveform: sine|square|sawtooth|triangle|noise|composite, frequency, amplitude, sampleRate, window: none|hann|hamming|blackman, waveColor, spectrumColor)
- draw3DSurface: 3D surfaces from equations (preset: torus|sphere|wave|klein|mobius|custom, xExpr, yExpr, zExpr, uSteps, vSteps, scale, rotateSpeed)

S6 Procedural (seeded, OKLCH palettes, curated presets, optional Motion). All take: palette (ocean|neon|ember|slate|dusk|pastel|mint|lagoon…), colorMode (gradient|random|mono), bgColor, seed (same seed → identical output), animation (none|driftX|driftY|rotate|pulse), animationSpeed:
- drawTruchet: Truchet tiles — interlocking arcs/diagonals (tileSize, lineWidth, variant: arcs|diagonals, lineColor). Presets: Ocean Maze, Neon Circuit, Ember Weave, Slate Diagonals.
- drawHalftone: halftone dot field (toneMode: radial|noise|linear, dotSpacing, maxDotRadius, contrast, palette, colorMode: gradient|mono, dotColor, opacity). dotColor alone makes every dot that colour; with a palette it needs colorMode mono. Presets: Sunburst Dots, Noise Field, Pop Ramp, Soft Mono.
- drawRibbons: flowing Bézier ribbons (ribbonCount, ribbonWidth, amplitude, waviness, opacity). Presets: Deep Current, Aurora, Silk, Mint Flow.

GPU / GLSL math-art (transpiled to a fragment shader, 60fps; all take renderScale 0.25–1, transparentBg, speed):
- drawFormulaArt: type a math expression in x,y,t → scalar mapped through a 3-stop palette (formula, domain, color1/color2/color3). Try sin(x*5+t)*cos(y*3).
- drawParametricCollection: N circles or line segments indexed by k, expressions in k,N,t — Yeganeh-style (mode: circles|lines, count, xExpression/yExpression/radiusExpression or x1..y2Expression, scale, palette, bgColor).
- drawShaderArt: a GLSL fragment shader. PASSING fragmentSource ALONE DOES NOTHING — preset defaults to 'wavefield' and wins, so your shader is ignored and a preset renders instead, reporting success. Pass preset: 'custom' to use fragmentSource verbatim. The shader is GLSL ES 3.00: inputs 'in vec2 v_uv', output 'out vec4 outColor' — NOT gl_FragColor, and there is no u_uv. Uniforms: u_time, u_resolution (vec2), u_color1/2/3 (vec3). Other presets: wavefield, gradient_glow, noise_clouds, voronoi, simplex_noise, perlin, pulsing_border. renderScale 0.25-1 (default 0.5) trades resolution for speed.
- drawYeganehMountains: GLSL port of Hamid Naderi Yeganeh's "Mountains" (mountainCount, timeOffset, skyTop, skyBottom, ridgeColor, valleyColor).

OKLCH seeded backgrounds (palette + seed → reproducible):
- drawBlobs: soft organic blobs (smoothed jittered circles). Dreamy/soft backgrounds.
- drawLowPoly: triangulated low-poly facets (gradient-filled). Modern/geometric.
- drawPeaks: stacked zig-zag mountain ridgeline bands.
- drawStackedWaves: layered cubic-bézier wave bands — hero/section-divider background.
- drawScatter: scattered field of small shapes (circles/triangles/squares), palette-colored.
- draw3DParametricCurve: plot a 3D curve (x(t),y(t),z(t)) projected to canvas. Try Helix: sin(t),cos(t),t/4.

COMMON PARAMS (the settings of any one: pinepaper_list_generators { generatorName }; a name it does not have is said in the reply):
- bgColor: the drawing's own sheet, on most of them. On a page whose colour was set it is left out unless given ("none"/"transparent" for no background)
- interactive: Make generated items selectable/draggable (default false)
- clipToCanvas: Clip output to canvas bounds (default true, set false for overflow)`,
    inputSchema: {
      type: 'object',
      properties: {
        generatorName: {
          type: 'string',
          enum: [...GeneratorNameSchema.options],
          description: 'Generator name',
        },
        params: {
          type: 'object',
          description: 'Generator-specific parameters',
          additionalProperties: true,
        },
        region: {
          type: 'object',
          description: 'Optional sub-region {x, y, width, height} (canvas coords) — generator draws into a clipped, translated sub-group instead of full-canvas. Region runs imply preserve (won\'t wipe the canvas). An instance is the generator plus its box, or an explicit region.id: re-running with the same box (or id) replaces it, and the same generator in a different box adds another — so one generator several times, or several generators side by side, is regions. Older studios keep one region per generator (a second box replaces the first). Invalid/zero-size regions fall back to full-canvas. shape clips the region to a rounded rect, ellipse, circle, polygon or star, or to an existing path ({itemId}: x/y/width/height may then be omitted and default to its bounds). A studio without region shapes says so in the result (regionShapeApplied: false). On older studios, some generators also paint a page-wide background when confined to a region.',
          properties: {
            x: { type: 'number', description: 'Region top-left X in canvas coords' },
            y: { type: 'number', description: 'Region top-left Y in canvas coords' },
            width: { type: 'number', minimum: 1, description: 'Region width in pixels' },
            height: { type: 'number', minimum: 1, description: 'Region height in pixels' },
            shape: { anyOf: [{ type: 'string', enum: ['rect', 'roundedRect', 'ellipse', 'circle', 'polygon', 'star'] }, { type: 'object', properties: { itemId: { type: 'string' } }, required: ['itemId'] }], description: "Clip shape (default 'rect'), or {itemId} to clip to that path's geometry." },
            radius: { type: 'number', minimum: 0, description: 'roundedRect corner radius (default 20% of the shorter side).' },
            sides: { type: 'integer', minimum: 3, maximum: 64, description: 'polygon sides (default 6).' },
            points: { type: 'integer', minimum: 3, maximum: 64, description: 'star points (default 5).' },
            innerRatio: { type: 'number', minimum: 0.05, maximum: 0.95, description: 'star inner radius / outer (default 0.5).' },
            id: { type: 'string', minLength: 1, maxLength: 64, description: 'Names this region instance, so re-running under the same id replaces it even if its box moved.' },
          },
        },
      },
      required: ['generatorName'],
    },
  },

  {
    name: 'pinepaper_list_generators',
    annotations: {
      title: 'List Generators',
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
    description: `[Utility] The background generators this studio has: a line about each, by group. With generatorName, the settings of one: what each takes and what it is when left out. With category, those of a whole group.

USE WHEN:
- User asks "what backgrounds are available?"
- Before pinepaper_execute_generator with params: the names and values it takes`,
    inputSchema: {
      type: 'object',
      properties: {
        generatorName: { type: 'string', description: 'One generator, with its settings (for example drawGrid)' },
        category: { type: 'string', description: 'One group, with the settings of each (a group name from the list)' },
      },
    },
  },

  // ---------------------------------------------------------------------------
  // DOMAIN: EFFECT TOOLS
  // ---------------------------------------------------------------------------
  {
    name: 'pinepaper_apply_effect',
    annotations: {
      title: 'Apply Effect',
      readOnlyHint: false,
      destructiveHint: false,
      idempotentHint: false,
      openWorldHint: false,
    },
    description: `Apply a visual effect to an item.

EFFECT OR EMITTER: apply_effect is a live look on an item. For particles a saved scene, a template, the cloud render and every export must reproduce frame for frame — confetti at 2 s, a trail behind a moving item — use pinepaper_emitter: its particles are a pure function of its spec and the scene time.

USE WHEN:
- Adding sparkle/glitter effects
- Creating burst/explosion, fire, smoke effects
- Weather effects (rain, snow)
- Celebration effects (confetti)
- Enhancing visual impact (ripple, glow, electric)

SIZE: of a glow it is how many times its own width it swells to (1.15 to 1.6; default 1.25), and 30 fills the page. Of rain it is a multiplier as well (default 1.5). Of every other effect it is the size of a particle in pixels.
The same effect again on the same item replaces the one it has. A setting an effect does not have is named in the reply.

EFFECTS (${EffectTypeSchema.options.length}: particles, then the shader auras from heatmap on):
- sparkle: Glitter/sparkle particles (color, speed, size)
- blast: Explosion burst effect (color, radius, count)
- smoke: Rising smoke plumes (color, speed, size, count, spread, drift, height)
- fire: Animated fire/flames (color, colors, speed, size, height, turbulence)
- rain: Falling rain drops (color, count, speed, angle, spread)
- snow: Falling snowflakes (color, count, speed, spread, particleLife)
- confetti: Celebration confetti (colors, count, radius, gravity, size, spread, interval, repeat)
- ripple: Expanding ring ripples (color, speed, maxRadius, ringCount, strokeWidth)
- glow: Soft radial glow halo behind an item, aspect-matched for wide items (color drives the shadow/halo; speed, intensity default 0.45, size multiplier default 1.25; optional fill — interior tint decoupled from color; fillOpacity 0..1 multiplies intensity opacity). For tight crisp neon lettering without a diffused backlight wash, set shadowColor/shadowBlur on the text item or a SelectiveBloom node in pinepaper_shader_graph.
- electric: Lightning bolts (color, speed, boltCount, length, flickerRate)
- bubbles: Rising transparent bubbles (color drives the rim; count, speed, size, spread; optional fill — interior tint, default null = outlined-only; fillOpacity 0..1, default 0.25 when fill is set)
- dust: Ambient drifting motes (color, count, speed, size, spread)
- fireflies: Glowing wandering dots (color, count, speed, size, spread)
- shockwave: Expanding concentric rings — burst type (speed, maxRadius, count, thickness)
- trail: Fading afterimages following movement (speed, count, size, fadeRate)
- aurora: Shimmering northern-lights curtain ribbons undulating around the item (color, speed, count, size, spread)
- orbit_swirl: Small glowing orbs circling the item on spiralling elliptical orbits (color, speed, count, size, maxRadius). The particle swirl; vortex is the shader aura
- glitch: RGB chromatic-aberration slices jittering across the item bounds (color, speed, count, size)
- petals: Blossom petals tumbling and swaying across the item (color, speed, count, size, spread)

SHADER AURAS (WebGL2, silhouette-clipped — same tool, routed to the aura system):
- heatmap: Thermal shimmer aura (palette 0=Hot 1=Cool 2=Violet)
- liquid_metal: Flowing metallic sheen (palette 0=Chrome 1=Gold 2=Copper)
- gem_smoke: Crystalline smoke wisps
- electric_arc: Branching discharge filaments with a hot core and inverse-square bloom. Stepped flicker, not a sine — a stroke is a train of return strokes, which reads far more electric than a smooth pulse.
- vortex: The bright band is a RING, not a disc — condensation tracks the steepest pressure gradient, so the core is hollow, and differential rotation shears the field rather than spinning one picture round.
- rain_veil: Drifting sheets of falling rain across the silhouette.
- caustics: Refracted light patterns, as through moving water.
- ink_bleed: Ink wicking outward into the surface, as on absorbent paper. Routable since the engine began publishing every aura name and warming the subsystem before routing; it was defined-but-unreachable before that, which is why it arrived last.
Aura params: { intensity, radius, palette, mode ('inside'|'outside'|'overlay'), tint, tintStrength, offsetX, offsetY, channels: { a: {speed, curve}, b: {speed, curve} } } — curves: linear, sawtooth, sine, triangle, pulse, ease, bounce, noise.

EXAMPLE — bubbles with magenta interior over a blue rim:
{ effectType: "bubbles", params: { color: "#93c5fd", fill: "#ff00aa", fillOpacity: 0.4 } }
EXAMPLE — gold liquid-metal aura outside a logo:
{ effectType: "liquid_metal", params: { palette: 1, mode: "outside", intensity: 0.8 } }`,
    inputSchema: {
      type: 'object',
      properties: {
        itemId: { type: 'string', description: 'Registry ID of the item' },
        effectType: {
          type: 'string',
          enum: [...ENGINE_EFFECT_TYPES],
          description: 'Type of effect',
        },
        params: {
          type: 'object',
          description: 'Effect parameters',
          additionalProperties: true,
        },
      },
      required: ['itemId', 'effectType'],
    },
  },

  // ---------------------------------------------------------------------------
  // DOMAIN: FILTER TOOLS
  // ---------------------------------------------------------------------------
  {
    name: 'pinepaper_add_filter',
    annotations: {
      title: 'Add Filter',
      readOnlyHint: false,
      destructiveHint: false,
      idempotentHint: false,
      openWorldHint: false,
    },
    description: `Add a visual filter effect to the canvas, or target a specific layer, item, or name glob pattern.

USE WHEN:
- User wants visual effects like blur, grayscale, vintage look, dither
- Creating mood or atmosphere (cinematic, dreamy, noir)
- Post-processing either the whole scene or only specific items/layers (pass layer, itemId, itemIds, or namePattern — leaving crisp typography or hero subjects unblurred)

AVAILABLE FILTERS (the engine's own list, with each one's parameters):
${FILTER_TYPES.map((f) => `- ${f}: ${FILTER_DOCS[f]}`).join('\n')}
'saturate' is accepted as saturation.

EXAMPLES:
- "Make it black and white" → filterType: "grayscale"
- "Add vintage look" → filterType: "vintage", params: {intensity: 0.8}
- "Blur the background particles only" → filterType: "blur", params: {radius: 8}, namePattern: "p-*"
- "Increase contrast" → filterType: "contrast", params: {value: 30}
- "Print it like a comic" → filterType: "halftoneCMYK", params: {size: 6}
- "8-bit / retro screen" → filterType: "dither", params: {levels: 4}

Filters can be stacked - call multiple times to combine effects.`,
    inputSchema: {
      type: 'object',
      properties: {
        filterType: {
          type: 'string',
          enum: [...FILTER_TYPES],
          description: 'Type of filter to apply',
        },
        params: {
          type: 'object',
          description: 'Filter-specific parameters',
          additionalProperties: true,
        },
        layer: {
          type: 'string',
          description: 'Optional target layer name or id (isolates filter pass to items on that layer)',
        },
        itemId: {
          type: 'string',
          description: 'Optional single target item ID (isolates filter pass to that item)',
        },
        itemIds: {
          type: 'array',
          items: { type: 'string' },
          description: 'Optional list of target item IDs',
        },
        namePattern: {
          type: 'string',
          description: 'Optional glob matching item names (e.g. "p-*" to blur particles while keeping typography sharp)',
        },
      },
      required: ['filterType'],
    },
  },

  // ---------------------------------------------------------------------------
  // INFRASTRUCTURE: QUERY TOOLS
  // ---------------------------------------------------------------------------
  {
    name: 'pinepaper_get_items',
    annotations: {
      title: 'Get Items',
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
    description: `[Utility] Get all or filtered items from the canvas.

USE WHEN:
- Listing REGISTERED items
- Finding items by type
- Checking animated items
- Scene inspection

THE WHOLE SCENE IN ONE CALL: graph: true returns every item with its words, colours, size, keyframe track and its relations (edges with targets and params), plus the declared patterns, so the scene can be read back without a call per item. An image always reports scale and size; other items report scale, rotation and opacity only when they differ from the default. A group names its members. atSeconds is the second the places belong to while the scene moves.

AFTER A GENERATOR, THIS IS A PARTIAL VIEW. A generator may register some, all or none of what it paints: measured on a cleared canvas, drawSunsetScene registers 6 of its 27 objects, drawSunburst 1 of 18, and drawPattern none of its 15. That is by design — a large procedural field would cost memory per path — but it means the canvas can look partly addressable while the rest is silently absent, which is worse for a caller than either extreme. Do not infer canvas contents from this after running a generator; ask app.config.currentBackgroundGenerator / generatorParams for what ran.`,
    inputSchema: {
      type: 'object',
      properties: {
        graph: { type: 'boolean', description: 'true: the scene as a graph in this one call. Each item adds keyframes (its track: time, easing, properties), animation (a loop animation and its settings) and edges (its relations, each with type, to and params) in place of the relation-type names; the reply adds patterns (the declared patterns) and graph (counts).' },
        filter: {
          type: 'object',
          properties: {
            type: {
              type: 'string',
              enum: [...ItemTypeSchema.options, 'image', 'group'],
              description: 'Filter by item type',
            },
            source: {
              type: 'string',
              enum: ['user', 'generator', 'import'],
              description: 'Filter by item source',
            },
            hasAnimation: {
              type: 'boolean',
              description: 'Filter by animation status',
            },
            hasRelation: {
              type: 'boolean',
              description: 'Filter by relation status',
            },
          },
        },
      },
    },
  },

  {
    name: 'pinepaper_get_relation_stats',
    annotations: {
      title: 'Get Relation Stats',
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
    description: `[Utility] Get statistics about active relations in the scene.

USE WHEN:
- Debugging relation system
- Understanding scene complexity
- Analytics and reporting`,
    inputSchema: {
      type: 'object',
      properties: {},
    },
  },

  // ---------------------------------------------------------------------------
  // INFRASTRUCTURE: EXPORT TOOLS
  // ---------------------------------------------------------------------------
  {
    name: 'pinepaper_equation',
    annotations: {
      title: 'LaTeX Equations & Math Animation',
      readOnlyHint: false,
      destructiveHint: false,
      idempotentHint: false,
      openWorldHint: false,
    },
    description: `Native LaTeX equation typesetting, term-matching morphs, and ValueTracker/alwaysRedraw math derivations.

ACTIONS:
- create: { latex, position?, x?, y?, fontSize?, color?, displayMode?, id? } — render a LaTeX equation (\\frac, \\int, \\sum, \\lim, matrices, scripts, \\sqrt, Greek, accents).
- morph: { sourceId, targetId, startTime?, duration?, easing?, keyMap? } — morph matching terms between two equations.
- create_tracker: { name, initialValue?, keyframes?, expression? } — create a numeric ValueTracker variable on the timeline.
- animate_tracker: { name, keyframes } — animate a ValueTracker over time [{time, value, easing?}].
- get_tracker: { name, time? } — inspect ValueTracker value at the given time.
- always_redraw: { id, preset, fn?, trackers?, ... } — dynamically redraw an item (tangent_line/tangentLine, secant_line/secantLine, riemann_sum/riemannRects, area_under_curve/areaUnderCurve, derivative_callout/valueReadout, point_on_curve/pointOnCurve) every frame as ValueTrackers move. x, y: where the readout's line starts.`,
    inputSchema: {
      type: 'object',
      properties: {
        action: { type: 'string', enum: ['create', 'morph', 'create_tracker', 'animate_tracker', 'get_tracker', 'always_redraw'], description: 'Equation / math animation action.' },
        latex: { type: 'string', description: 'create: LaTeX math string.' },
        position: { oneOf: [{ type: 'object', properties: { x: { type: 'number' }, y: { type: 'number' } } }, { type: 'array', items: { type: 'number' }, minItems: 2, maxItems: 2 }], description: 'create: canvas position.' },
        x: { type: 'number' },
        y: { type: 'number' },
        fontSize: { type: 'number' },
        color: { type: 'string' },
        displayMode: { type: 'boolean' },
        id: { type: 'string', description: 'create: custom itemId; always_redraw: target itemId.' },
        sourceId: { type: 'string', description: 'morph: source equation id.' },
        targetId: { type: 'string', description: 'morph: target equation id.' },
        startTime: { type: 'number' },
        duration: { type: 'number' },
        easing: { type: 'string' },
        keyMap: { type: 'object', additionalProperties: { type: 'string' } },
        name: { type: 'string', description: 'ValueTracker name.' },
        initialValue: { type: 'number' },
        keyframes: { type: 'array', items: { type: 'object' } },
        expression: { type: 'string' },
        time: { type: 'number' },
        preset: {
          type: 'string',
          enum: [
            'tangent_line', 'secant_line', 'point_on_curve', 'riemann_sum', 'area_under_curve', 'derivative_callout',
            'tangentLine', 'secantLine', 'pointOnCurve', 'riemannRects', 'areaUnderCurve', 'valueReadout',
          ],
        },
        fn: { type: 'string' },
        trackers: { type: 'array', items: { type: 'string' } },
        xRange: { type: 'array', items: { type: 'number' } },
        yRange: { type: 'array', items: { type: 'number' } },
        rect: { type: 'object' },
        domain: { type: 'array', items: { type: 'number' } },
        n: { type: 'integer', minimum: 1 },
        sample: { type: 'string', enum: ['left', 'right', 'midpoint'], description: 'riemann_sum: where each bar takes its height (default left).' },
        samples: { type: 'integer', minimum: 2 },
        style: { type: 'object' },
        decimals: { type: 'integer', minimum: 0 },
        template: { type: 'string' },
        span: { type: 'number' },
      },
      required: ['action'],
    },
  },

  {
    name: 'pinepaper_export_svg',
    annotations: {
      title: 'Export SVG',
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
    description: `Export the scene as SVG (SMIL animated, CSS animated, or static), optionally converting text to vector paths and reporting a round-trip visual parity audit.

PORTABILITY OPTIONS:
- mode: 'smil' (default) | 'css' | 'static'
- textToPath: true converts text glyphs to vector <path> outlines so embeds need no font files.
- includeParityReport: true attaches structured warnings listing any scene effects/masks/shaders that degrade in SVG.
- auditOnly: true returns only the parity report without serializing SVG markup.
- Local Lottie / .lottie interchange needs NO cloud key: call pinepaper_interchange { action: "export_lottie" | "export_dotlottie" }.`,
    inputSchema: {
      type: 'object',
      properties: {
        animated: {
          type: 'boolean',
          description: 'Include CSS/SMIL animations (default: true)',
        },
        mode: {
          type: 'string',
          enum: ['smil', 'css', 'static'],
          description: "SVG animation mode: 'smil' (default), 'css', or 'static'.",
        },
        textToPath: {
          type: 'boolean',
          description: 'Convert text items to vector <path> outlines for portable embedding.',
        },
        includeParityReport: {
          type: 'boolean',
          description: 'Include structured SVG round-trip parity report.',
        },
        auditOnly: {
          type: 'boolean',
          description: 'Run parity audit only without building SVG string.',
        },
      },
    },
  },

  {
    name: 'pinepaper_export_training_data',
    annotations: {
      title: 'Export Training Data',
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
    description: `Export relation data as training pairs for LLM fine-tuning. This generates instruction/code pairs from the current scene's relations.

USE WHEN:
- Generating training data for fine-tuning
- Creating examples from current scene
- Building custom animation model training sets

OUTPUT FORMAT:
- json: Array of {instruction, code, relation, params}
- jsonl: JSONL format with messages array for chat fine-tuning`,
    inputSchema: {
      type: 'object',
      properties: {
        format: {
          type: 'string',
          enum: ['json', 'jsonl'],
          description: 'Output format (default: json)',
        },
        includeMetadata: {
          type: 'boolean',
          description: 'Include relation metadata (default: true)',
        },
      },
    },
  },

  {
    name: 'pinepaper_export_scene',
    annotations: {
      title: 'Export Scene',
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
    description: `Export the scene: a SUMMARY for inspection by default, or with full: true a RESTORABLE project document saved to a file.

SUMMARY (default) — for reading the scene, not for saving it:
- items (id, type, name, words, colours, position, bounds, active window), relations, a drawn background, decorative items, backgroundColor, canvasSize
- It does NOT carry keyframe tracks, rigging or scene chains, so a scene rebuilt from it has no motion. The result says so (note).

FULL (full: true) — to save work and restore it later:
- The engine's own project document (relations, keyframes, rigging, connectors, scene chains, animation config), written to a file because it can be megabytes.
- Returns filePath, bytes and counts (items, animated items, keyframes, relations). Restore with pinepaper_import_scene { path } and compare the counts.

USE WHEN:
- full: true — saving a scene to come back to, a backup, a hand-off to another session
- summary — debugging composition, checking what is on the canvas`,
    inputSchema: {
      type: 'object',
      properties: {
        full: { type: 'boolean', description: 'Save a restorable project document to a file instead of returning the summary.' },
        name: { type: 'string', description: 'full: a name recorded in the document.' },
        projectId: { type: 'string', description: 'Persistent project key under PINEPAPER_SCENE_DIR (~/.pinepaper/scenes by default). Implies full: true and allows cross-session restore by projectId.' },
        description: { type: 'string', description: 'Optional description stored alongside the projectId entry.' },
        listProjects: { type: 'boolean', description: 'List saved persistent projects in PINEPAPER_SCENE_DIR without connecting to the browser.' },
      },
    },
  },

  {
    name: 'pinepaper_styled_scene',
    annotations: {
      title: 'Styled Scene',
      readOnlyHint: false,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
    description: `One composition, drawn in a built-in STYLE, as one canvas item that redraws itself every exported frame. No drawing code: pick a style, optionally shape the composition, then export.

STYLES: ${STYLED_SCENE_STYLES.map((k) => `${k} (${STYLED_SCENE_STYLE_INFO[k]})`).join('; ')}. Default watercolor; the studio also takes its aliases (watercolour, papercut, 1bit…), and an unknown style is refused with the list.

THE COMPOSITION is data (spec). Every key is optional; omitted keys take the 'valley' preset, a valley with a village, laid out for the page: size [W, H], duration, camera {zoom: [from, to], pan}, palette, sun, clouds, ridges, foreground, river, settlements, vegetation, effects {steam, ripples, scars}, hud {label}. transition {name, start, length}, structure {x, w, h} or pylons [x, …] make it change on the way: from start on it turns grey and a power station rises. Places and sizes are shares of the page, 0 to 1 (structure {x: 0.56, w: 0.33, h: 0.16}: x is its left edge, and it stands on the ground).

THEN EXPORT: the result carries duration, and agent_export without a duration makes the film that long. A shorter one cuts the scene, a longer one holds its last frame.

KNOW:
- Calling again with the same id REPLACES the scene, which is how to change style.
- dither and ascii need a Chrome renderer (WebKit ignores the canvas filter they use).
- The scene redraws every frame through a render hook. After a page reload it is a still image until this is called again.
- It sits below every other item, sized to cover the canvas, so titles and overlays go on top as usual.

EXAMPLE: { style: 'ink', duration: 6 }`,
    inputSchema: {
      type: 'object',
      properties: {
        style: { type: 'string', description: `${STYLED_SCENE_STYLES.join(' | ')} (default watercolor)` },
        duration: { type: 'number', description: 'Seconds the scene runs (default 8).' },
        id: { type: 'string', description: 'Scene id (default "styled-scene"); the same id replaces the scene.' },
        spec: { type: 'object', description: "The composition; omitted keys take the 'valley' preset.", additionalProperties: true },
      },
    },
  },
  {
    name: 'pinepaper_look',
    annotations: { title: 'Look', readOnlyHint: false, destructiveHint: true, idempotentHint: false, openWorldHint: false },
    description: `Restyle what is already drawn — one item, a group and everything in it, or the WHOLE SCENE — as a named look: palette remapped in place (colour keyframes too), strokes, type, image treatment, texture, background and a framing device. Ids, keyframes and relations are kept; it survives a project round trip; remove restores it pixel for pixel. This is "the same subject, in style X".

ACTIONS:
- list: every look with its FIDELITY — the engine's own grade: native (the medium itself), faithful (close, its approximations named), impression (an evocation, not the real style).
- describe: { look } — the recipe, its fidelity, what it approximates, and the engine call per part. Read it before promising a look.
- apply: { look, target? ('scene' default | an itemId), scope? ('item' | 'subtree' | 'scene') } → what it restyled, and the fidelity. An impression comes with a warning — present it as an approximation, not the finished style; a faithful look lists what it approximates.
- remove: { target } — restore what was there.   get: { target } — the look on it now.
- grid: { looks?, cols?, cellWidth?, t? } — a contact sheet of the scene in several looks, to choose from: shown in the reply and saved as a PNG file (filePath), with cells [{ id, name, fidelity }].

look is an id from list, or a look spec. An unknown look is refused with the known ones.
Looks act on what is THERE: they restyle a drawing, they do not redraw a subject from scratch in another medium.`,
    inputSchema: {
      type: 'object',
      properties: {
        action: { type: 'string', enum: ['list', 'describe', 'apply', 'remove', 'get', 'grid'] },
        look: { description: 'a look id, or a look spec', oneOf: [{ type: 'string' }, { type: 'object', additionalProperties: true }] },
        target: { type: 'string', description: "an itemId, or 'scene' (default)" },
        scope: { type: 'string', enum: ['item', 'subtree', 'scene'] },
        looks: { type: 'array', items: { type: 'string' } },
        cols: { type: 'integer' }, cellWidth: { type: 'number' }, t: { type: 'number' },
      },
      required: ['action'],
    },
  },
  {
    name: 'pinepaper_original_character',
    annotations: { title: 'Original Character', readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
    description: `Make an ORIGINAL character from a base rig and a declarative variant — no drawing code, and nothing anyone else owns. Every variant keeps its base's parts and rig, so expressions, walks, poses and pinepaper_choreograph (which drives its root) all work on it.

ACTIONS:
- bases: the bases (person, robot, cat, bird, blob) with their roles.
- describe: { base? } — every legal palette key, feature value, accessory (and its slot), proportion range and look. READ IT FIRST: a value it does not list is refused by name and nothing is drawn.
- random: { base, seed, fixed? } — a distinct, valid variant; the same seed gives the same one. fixed is shared by every member (a look, proportions) while each draws its own signature — a cast of 12 is twelve seeds with one fixed.
- create: { base, variant?: { palette, features, look, seed, name }, at: { x, y }, height? (320) | scale?, rig? (true) } → itemId (the root), rigId, parts { role: id }. y is the FEET.

FEATURES: hair, eyes, eyeColor, nose, mouth, ears, brows, accessories (12 slots, one per slot), proportions { headScale, bodyScale, limbLength }.
LOOKS on a rig: flat, ink, charcoal, paper-cutout, pixel. watercolor / oil / hatch are refused with the reason.

INTERACTION (pinepaper_add_relation, source = the character's itemId):
- looks_at → an item id, or target 'cursor': the face follows it.
- reacts_to → an event or another character; params reaction (hop | jolt | shake | nod | an expression), after, duration, amount.
- drag_to_turn (no target): dragging turns the head; params max, sensitivity, turn (keyframeable), spring.
- a sound on the reaction: on_event_play_sound on the same event.

EXAMPLE: { action: 'create', base: 'person', at: { x: 480, y: 900 }, variant: { palette: { skin: '#e8b48a', hair: '#2b1d16', outfit: '#3a7bd5', accent: '#f2c14e' }, features: { hair: 'bun', eyes: 'almond', mouth: 'smile', accessories: ['cape'] }, look: 'ink', name: 'Mira' } }`,
    inputSchema: {
      type: 'object',
      properties: {
        action: { type: 'string', enum: ['bases', 'describe', 'random', 'create'] },
        base: { type: 'string' }, variant: { type: 'object', additionalProperties: true },
        seed: { type: 'integer' }, fixed: { type: 'object', additionalProperties: true },
        at: { type: 'object', properties: { x: { type: 'number' }, y: { type: 'number' } } },
        height: { type: 'number' }, scale: { type: 'number' }, rig: { type: 'boolean' },
      },
      required: ['action'],
    },
  },
  {
    name: 'pinepaper_morph_sequence',
    annotations: { title: 'Morph Sequence', readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
    description: `ONE element through many states, with no cuts: each state grows out of the last (a pill becomes an input field becomes a dot becomes a card). The one-take UI-launch idiom, from one call.

{ itemId, states: [{ at, duration? (0.8), to: itemId | shape: { itemType, position, properties? }, hideTarget?, easing? }], easing?, camera?, sound?, hideTarget? }
- Each state is the shape the element morphs INTO, starting at \`at\` seconds. Name an existing item (to) or describe one (shape); either way the reference is hidden (hideTarget: false keeps it visible, per state or for the whole call) and the element keeps its own id throughout. States run one after another; an overlap is refused.
- easing: any easing the studio names (default easeInOut), for every morph; a state's own easing wins for the morph into that state.
- camera: true (or { fill, easing }) keys the camera on the SAME timing: it holds while a state rests and moves with each morph, framing the new state to \`fill\` of the frame (default 0.45). Each camera move takes its morph's easing; camera.easing sets one for all of them.
- sound: true puts a whoosh at each morph start (or name any catalogue sound).

Shapes morph by kind: path → path point by point, circle → circle by radius, text → text by font, across kinds by a particle transition. Colours and size morph too.

RETURNS: states [{ at, duration, targetId }], end (seconds), camera { keyframes }, sounds.

EXAMPLE — pill → field → dot:
{ itemId: "item_1", camera: true, sound: true, states: [
  { at: 1, shape: { itemType: "rectangle", position: { x: 960, y: 540 }, properties: { width: 640, height: 88, cornerRadius: 44, color: "#ffffff" } } },
  { at: 3, shape: { itemType: "circle", position: { x: 960, y: 540 }, properties: { radius: 18, color: "#111111" } } } ] }`,
    inputSchema: {
      type: 'object',
      properties: {
        itemId: { type: 'string' },
        states: { type: 'array', items: { type: 'object', properties: { at: { type: 'number' }, duration: { type: 'number' }, to: { type: 'string' }, shape: { type: 'object', additionalProperties: true }, hideTarget: { type: 'boolean' }, easing: { type: 'string', enum: [...ENGINE_EASING_NAMES], description: "Easing of the morph into this state (default: the call's easing)." } }, required: ['at'] } },
        hideTarget: { type: 'boolean', description: 'Default for every state; false keeps the reference items visible (default true).' },
        easing: { type: 'string', enum: [...ENGINE_EASING_NAMES], description: 'Default easeInOut; back and elastic easings work too.' },
        camera: { description: "true, or {fill, easing}. easing: one easing for every camera move (default: each move takes its morph's easing).", oneOf: [{ type: 'boolean' }, { type: 'object', additionalProperties: true }] },
        sound: { description: 'true, or a catalogue sound name', oneOf: [{ type: 'boolean' }, { type: 'string' }] },
      },
      required: ['itemId', 'states'],
    },
  },
  {
    name: 'pinepaper_emitter',
    annotations: { title: 'Particle Emitter', readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
    description: `Particles as an ITEM whose every frame is a pure function of its spec and the scene time — so the preview, capture_frames, every export, a saved project, a template and the cloud render all draw the same particles, scrubbing backwards included. The serialisable, cloud-safe choice; pinepaper_apply_effect is a live look on an item.

ACTIONS:
- create: { spec } → itemId
- set: { itemId, spec } — merges the spec's top-level keys onto the emitter's. An array it names replaces the old array whole: set with bursts: [one] leaves one burst. To add a burst, pass all of them; the reply's burstsReplaced gives the counts before and after.

SPEC:
- mode: 'burst' (default) — bursts: [{ t, x, y, count, …per-burst overrides }]: a pop of particles at scene time t. A burst belongs to the emitter item, and how the item is moved decides what its particles do. Moved by a relation (attached_to a moving item), its bursts move with it, the particles already in the air included. Moved by its OWN keyframes, each burst fires where the emitter is at that burst's t and its particles stay there while the emitter moves on; a burst's x / y are then read as an offset from the emitter's centre, not as a canvas point. For particles that stay where they were shed while the source moves on, use mode 'trail' with a target (or 'continuous' for stationary/point continuous emission), which sheds in canvas space.
- mode: 'trail' (or give target) — target (an item id), rate (per second), emitWindows [[t0, t1], …] (when it sheds), window [t0, t1] (when the WHOLE trail shows: it switches on and off at those times, with what was shed before t0 already there), offset ([dx, dy] or {x, y}): particles shed from a moving item.
- mode: 'continuous' — continuous rate-based stream at fixed canvas point (x, y) (or optional target), using rate (per second), start, end, emitWindows, window, and lifetime. No target required. rate, start, end and emitWindows are continuous/trail settings: a burst emitter does not read them.
- look and physics (per emitter or per burst): shape ('circle' | 'rect' | 'dash' | 'star' | 'confetti', or an array; size is a circle's diameter, a rect's or confetti's width (height is half of it), and a star's extent is 0.8 of it; a dash is a thin line drawn forward from the particle along its velocity; confetti tumbles, with a seeded tilt and a darker back, and a rect does not), palette [colours] with paletteMode ('cycle', the default: particle i takes palette[i % length], as sizes takes sizes[i % length], so a palette and a sizes list whose lengths share a factor pair each colour with the same sizes; 'random': a seeded pick per particle), colorEnd (a colour, or a list cycled like palette) and opacityEnd (a number or [min, max]): what each particle ramps to over its life, as sizeEnd (an older studio drops both), size / sizes / sizeEnd, speed + angle ranges or velocities ([[vx, vy], …] px/s, or [{x, y}, …]; particle i takes velocities[i % length], so give one per particle — the reply warns when count and the list differ), gravity (px/s², +down), drag (slows the launch velocity only: what gravity adds is not damped, so a falling particle has no terminal velocity), friction, lifetime, fadeIn / fadeOut, spin, opacity, jitter, jitterGrow, seed.
UNITS (a number, or a [min, max] range picked per particle where it says range):
- spawn: where particles start, as a box [width, height] in px on the canvas axes, centred on the burst point (one number is a square). It is not a range and does not turn with angle: spawn [0, 200] is a vertical line of start points whatever the angle. Default [0, 0], a single point.
- count: particles per burst, at most 10000 on the current studio (2000 on older studios) — a larger count is drawn at the cap and the reply warns with the number drawn. For more, add a second burst at the same t.
- speed: px/s (range). angle: degrees, 0 = right, 90 = down (range). gravity: px/s². lifetime: seconds (range, > 0). size: px (range); confetti without one is 14 to 28 px on a page 1080 high.
- gravity, drag, friction, opacity, sizeEnd and jitter also take a range on the current studio, sampled per particle; an older studio draws the midpoint and warns emitter-range-not-read.
- fadeIn / fadeOut: SECONDS at the start / end of each particle's life. fadeOut is capped at that particle's lifetime (a 0.5 s life cannot fade for 2 s; it fades over its whole life instead), and the current studio warns when it caps one. Omitted (or fade: 'linear'), the particle fades linearly over its WHOLE life; fade: 'none' turns both off.
- spin: DEGREES PER SECOND, positive = clockwise on screen (range; spinAlternate flips every other particle). It turns rect, confetti, star and dash particles; a circle has no orientation, so spin on circles shows nothing (the current studio warns when every particle is a circle).
- jitter: PIXELS — on the current studio each particle is displaced up to ±jitter px on each axis from its path, at full size from birth; jitterGrow: true keeps the older ramp (zero at birth, the full ±jitter at the end of life). Older studios (before jitterGrow) displace up to ±jitter/2, growing from 0 at birth. jitterHz: how many times a second that offset is re-rolled (0, the default, keeps one offset per particle).
An unknown shape, mode or bad range is refused with the engine's reason — never defaulted.

EXAMPLE — confetti at 2 s:
{ action: 'create', spec: { bursts: [{ t: 2, x: 960, y: 400, count: 80 }], shape: 'confetti', palette: ['#f43f5e', '#facc15', '#22d3ee'], speed: [300, 700], angle: [-150, -30], gravity: 900, lifetime: 2.5, seed: 7 } }`,
    inputSchema: {
      type: 'object',
      properties: {
        action: { type: 'string', enum: ['create', 'set'] },
        itemId: { type: 'string', description: 'set: the emitter' },
        spec: { type: 'object', additionalProperties: true, description: 'create: the whole spec; set: the keys to change' },
      },
      required: ['action', 'spec'],
    },
  },
  {
    name: 'pinepaper_instances',
    annotations: {
      title: 'Instances (swarms)',
      readOnlyHint: false,
      destructiveHint: false,
      idempotentHint: false,
      openWorldHint: false,
    },
    description: `Thousands to a million similar marks as ONE item: a crowd, a swarm, a starfield, rain, sand, a confetti field. Reach for it past about 5,000 similar marks; ordinary items cost memory and time per item, and this costs one item. For bursts that are born and die, use pinepaper_emitter.

ACTIONS:
- rules: the motion rules (with their params and determinism), layouts and shapes this studio has. Read it before create; the lists are the studio's, not a copy.
- create: { count, seed?, palette? (up to 16), size? (px or [min, max]), shape?, colorMode? ('random' | 'gradient'), opacity?, x?, y?, init?: { layout, width?, height?, radius?, thickness?, length?, angle? }, motion?: { rule, ...params } } → { itemId, count, drawn, subsampled, path, rule, determinism }. x, y is the swarm's middle; without them, a size or a palette it fills the page in a colour that shows on it.
- modify: { itemId, ...the fields to change } — motion and init merge field by field.
- describe: { itemId } → its spec, count, drawn, path and determinism.

WHAT THE REPLY TELLS YOU: drawn is how many marks are actually drawn. When the studio draws a subset (a cap for its drawing path), drawn is less than count and subsampled is true: the same marks every frame, and the receipt says so. determinism.scope 'everywhere' means every mark is in the same place at the same time on any machine, so two exports give the same frames (compare their frameDigest). Whether the encoded file is byte-identical is the encoder's business, not the swarm's: see the export's bitExact. A rule whose scope is narrower says so in rules and in the export receipt.

A rule, layout or shape the studio does not have is refused by name with its list.`,
    inputSchema: {
      type: 'object',
      properties: {
        action: { type: 'string', enum: ['create', 'modify', 'describe', 'rules'], description: "'create' a swarm · 'modify' its spec · 'describe' it · 'rules' what this studio offers" },
        itemId: { type: 'string', description: 'modify / describe: the swarm item.' },
        x: { type: 'number' }, y: { type: 'number' },
        count: { type: 'integer', minimum: 1, maximum: 1000000, description: 'How many marks (up to 1,000,000).' },
        seed: { type: 'integer', description: 'The same seed is the same swarm.' },
        palette: { type: 'array', items: { type: 'string' }, maxItems: 16, description: 'Up to 16 colours.' },
        size: { anyOf: [{ type: 'number' }, { type: 'array', items: { type: 'number' }, minItems: 2, maxItems: 2 }], description: 'Mark size in px (0.25-64), or [min, max].' },
        shape: { type: 'string', description: "e.g. 'dot' or 'square'; rules lists them." },
        colorMode: { type: 'string', enum: ['random', 'gradient'] },
        opacity: { type: 'number', minimum: 0, maximum: 1 },
        init: { type: 'object', additionalProperties: true, description: 'Where the marks start: { layout, width, height, radius, thickness, length, angle }. Layouts come from rules.' },
        motion: { type: 'object', additionalProperties: true, description: 'How they move: { rule, ...params }. Rules and their params come from rules.' },
        name: { type: 'string' },
      },
      required: ['action'],
    },
  },
  {
    name: 'pinepaper_draw',
    annotations: { title: 'Draw a Film', readOnlyHint: false, destructiveHint: true, idempotentHint: true, openWorldHint: true },
    description: `A whole film, a picture or a page to print, from one drawing: plain Canvas 2D code that paints every frame. Exports the video and replies with a sheet of frames; a scene that is open is put back afterwards.

The drawing (file, default scene.js in the export folder, or code) has constants, helpers and seeded data at the top, then function draw(ctx, t, {width, height, duration}), which paints the whole frame at t seconds from nothing. image("path or URL") gives a picture for ctx.drawImage. It runs sealed off: no page, no files, no network, and Math.random is seeded. The result is one picture per frame, not editable items; to build editable items use pinepaper_agent_batch_execute.

The drawing is kept beside its film (output.mp4.draw.js). To change a film: from: "latest" (the newest one, or its name) alone shows its drawing, words and colours and films nothing; then from, output and change {"old words": "new", "#ff0000": "#00aa77", "lerp(80,120,u)": "lerp(80,300,u)"} film a new version, with no file to write. A film made in this session may keep its name, to fix it; one the person has should get a new one. If a newer version of the film exists, the first call says so and films nothing. A key is words or a colour in the drawing's strings, or a piece of its code exactly as it stands, found once; to add something, send the line before it, followed by the new code. An SVG arrives with its long side at 2048 px or more: give drawImage a width and height.

For what is hard to get right by hand, find: "surface" (or maze, wordSearch, tracing, walker, along, textOn, titleBlock, snowfall, backdrop, acting, shade, callout, camera, filmFinish; or guides: ideas, motion, charts, explainer, vertical, 3d, character) says how to call a function or follow a craft guide; it films nothing. The drawing then calls helpers like line().

output ends in .mp4 (default output.mp4), .webm or .gif; or in .png, .jpg or .pdf for a still or a page to print, painted at t = 0, with no duration. A PDF page is a picture at print sharpness.

from with editable: true turns a picture or page into a scene of named items, open for pinepaper_agent_batch_execute and saved beside it (poster.png.pinepaper.json). Not a film. An error names the line and the moment it failed.`,
    inputSchema: {
      type: 'object',
      properties: {
        width: { type: 'integer' }, height: { type: 'integer' }, duration: { type: 'number', description: 'seconds' },
        fps: { type: 'integer', description: 'default 30' },
        find: { type: 'string', description: 'words for a function a drawing can call; films nothing' },
        file: { type: 'string' }, code: { type: 'string', description: 'the drawing itself, instead of file' },
        output: { type: 'string' },
        from: { type: 'string', description: 'a film made before, to change, or "latest"' },
        change: { type: 'object', additionalProperties: { type: 'string' }, description: 'with from: old words, colours or exact code to new' },
        editable: { type: 'boolean', description: 'with from, a picture or page: make it a scene of named items and real text, open to edit' },
        draft: { type: 'boolean', description: 'a film at half size and at most 15 frames a second, in about a third of the time, to check a change; then {from, output} with the same name films it whole. With a .png output: a sketch, shown and not saved' },
        audio: { type: ['string', 'object'], description: 'optional audio file path (or {file, volume, start, loop}) under the export folder to mux into video outputs' },
        motionBlur: { type: ['boolean', 'number', 'object'], description: 'optional shutter motion blur for fast moves in video outputs (true, shutter 0..1, or {shutter, subframes}: at most that many copies a frame, 32 unless given)' },
      },
    },
  },
  {
    name: 'pinepaper_stock_media',
    annotations: { title: 'Stock Media (API-Backed, License-Verified)', readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true },
    description: `Search and download license-verified stock images, video clips, music, and sound effects through official JSON APIs only (never scrapes web pages).

PROVIDERS:
- Zero API key: Openverse (images, audio, sfx) and Wikimedia Commons (images, video, audio).
- Optional free API keys (user accepts provider ToS): PEXELS_API_KEY (HD stock video & photos), PIXABAY_API_KEY (stock video & photos), FREESOUND_API_KEY (CC0 sound effects).

LICENSE VERIFICATION:
- commercial: true (default) enforces a strict allowlist (CC0, PDM, Public Domain, CC-BY, Pexels License, Pixabay Content License) and refuses NC, ND, All Rights Reserved, or missing/unknown licenses.
- Every downloaded asset is saved strictly under .media/<type>/ in the export folder, recorded in .media/ledger.json, and appended to CREDITS.md with attribution and release-verification notice.

ACTIONS:
- search: { query, type?: 'image'|'video'|'audio'|'sfx', provider?, orientation?, commercial?, limit? }
- download: { candidateId } or { url, type, license, author?, title?, sourceUrl?, filename? }
- credits: returns .media/ledger.json and CREDITS.md contents.`,
    inputSchema: {
      type: 'object',
      properties: {
        action: { type: 'string', enum: ['search', 'download', 'credits'], description: 'Stock media action.' },
        type: { type: 'string', enum: ['image', 'video', 'audio', 'sfx'], description: 'Asset type (default image).' },
        query: { type: 'string', description: 'search: keywords.' },
        provider: { type: 'string', enum: ['auto', 'openverse', 'wikimedia', 'pexels', 'pixabay', 'freesound'], description: 'API provider (default auto).' },
        orientation: { type: 'string', enum: ['landscape', 'portrait', 'square'], description: 'Optional framing filter for Pexels/Pixabay.' },
        commercial: { type: 'boolean', description: 'Enforce commercial-permissive allowlist (default true).' },
        limit: { type: 'integer', minimum: 1, maximum: 15, description: 'search: max results (default 6).' },
        candidateId: { type: 'string', description: 'download: ID returned by search.' },
        url: { type: 'string', description: 'download: direct asset URL (verified against license allowlist).' },
        license: { type: 'string', description: 'download: structured license name when passing url directly.' },
        author: { type: 'string', description: 'download: creator attribution name.' },
        title: { type: 'string', description: 'download: asset title.' },
        sourceUrl: { type: 'string', description: 'download: original provider page URL.' },
        filename: { type: 'string', description: 'download: optional base filename.' },
      },
      required: ['action'],
    },
  },
  {
    name: 'pinepaper_render_hook',
    annotations: { title: 'Render Hook (register needs PINEPAPER_ALLOW_CODE)', readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
    description: `SECURITY SWITCH: register needs a server started with PINEPAPER_ALLOW_CODE=1 (off by default; only the person running the server can turn it on). list and unregister always work.

Custom per-frame drawing that a saved scene CARRIES: SOURCE TEXT, compiled and run under the governor's loop guards with seeded Math, saved in the project document, the template and undo, and re-installed on load. (A raw function added with code is not saved — pinepaper_export_scene { full: true } names any such as unserialized.)

ACTIONS:
- register: { id, source, layer? ('above' | 'below'), deterministic? (true), seed? } — source evaluates to (ctx, t, info) => {}: ctx in canvas coordinates, t the scene time in seconds, info { width, height, frame (0-based), fps (the export's frame rate, 30 in the editor), seed }. There is no duration or totalFrames in info: pass them in source if the hook needs them. 'above' draws over every item, 'below' under them. deterministic reseeds Math.random from (seed, frame) each call, so a frame always draws the same.
- unregister: { id }   list: the saved hooks.

Reach for it when no tool draws the look (a scanline overlay, a custom texture pass). For particles, pinepaper_emitter is data rather than code.

EXAMPLE: { action: 'register', id: 'scanlines', layer: 'above', source: "(ctx, t, info) => { ctx.globalAlpha = 0.08; for (let y = (t * 40) % 4; y < info.height; y += 4) ctx.fillRect(0, y, info.width, 1); }" }`,
    inputSchema: {
      type: 'object',
      properties: {
        action: { type: 'string', enum: ['register', 'unregister', 'list'] },
        id: { type: 'string' }, source: { type: 'string' },
        layer: { type: 'string', enum: ['above', 'below'] },
        deterministic: { type: 'boolean' }, seed: { type: 'integer' },
      },
      required: ['action'],
    },
  },
  {
    name: 'pinepaper_choreograph',
    annotations: {
      title: 'Choreograph an Actor',
      readOnlyHint: false,
      destructiveHint: false,
      idempotentHint: false,
      openWorldHint: false,
    },
    description: `Make any item ACT: a list of beats compiled to one keyframe track with anticipation, squash and stretch, contact and settle — the timing a hand animator would key, from one call.

BEATS run one after another: [{ at, verb, ...params }]. Positions are the actor's CENTRE in canvas px; a squash keeps its BOTTOM on the ground.
- pop: scales up from nothing with an overshoot (an entrance in place).
- drop { to? }: falls and lands with a squash. Already in the air (after a fly), it falls from where it is; on the ground or below the landing point, it comes in from above the frame.
- hop { to?, height? }: crouch, launch stretched, arc, land squashed, settle. Without to it hops in place.
- bounce { times? (3), height?, decay? (0.6), to? }: bounces that lose height; with to it travels while bouncing.
- roll { to }: rolls without slipping — it turns by the distance over its radius (right = clockwise).
- fly { to, arc? }: an arc through the air, nose up on the rise and down on the fall. arc is the control point's height; the path rises about half of it.
- peek { edge (left|right|top|bottom), amount? (0.5), hold? (1) }: slides partly in from a frame edge, waits, ducks back out.
- shake { intensity? }: a startled shiver.   squash { amount? }: an in-place squash and recover (a reaction, a landing hit).
- enter { from (edge), to? }: slides in from an edge with an overshoot.   exit { edge }: a small anticipation, then away off that edge.
Each verb has a default duration; pass duration to change it.

WHAT IT RETURNS: keyframes written, the duration, and where the actor ends (and whether that is on screen). Beats may be sent in several calls and in any order: an earlier beat added later has the ones after it planned again to follow on. Beats that overlap inside one call, an unknown verb, or roll / fly without a destination are refused by name. A cross-call overlap merges with a warning by default (1.7.7 behavior); pass onOverlap: "refuse" to reject overlapping calls without changing the track.

ACTORS: a shape, a group, an imported SVG character, a photo cut-out — anything with one transform. Its own scale and rotation are kept (a beat squashes relative to them). A figure placed by pinepaper_character is several parts with their own tracks and no single transform, so choreograph its parts' group only if you grouped a STATIC figure; otherwise direct it with character beats.

SOUND: sound: true puts a sound on every moment the motion makes — the pop, each launch, every landing (a bounce's landings get quieter as the bounces shrink), a shake — placed on the timeline and baked into the video. sound: { contact: 'kick', whoosh: false, gain: 0.6 } picks or silences them by catalogue name (SFX such as beep, pop, whoosh, zap; drums such as kick, snare, clap, tabla-na, djembe-tone; or your own from define_sfx; pinepaper_sound list_percussion and list_sfx name them all). The reply lists the sounds placed. A sound due before 0.06 s is placed at 0.06 s (movedFrom says so): an MP4 encoder swallows the first ~50 ms of audio.

MIX WITH: pinepaper_character / text expressions on top; pinepaper_apply_effect (confetti, shockwave) at a landing; pinepaper_sound at the same times. Call choreograph BEFORE keyframing the actor's other properties (colour, fill): the beat keys carry position, scale, rotation and opacity only, and the result warns if the actor already animates something else.

EXAMPLE — a ball comes to life and crosses the frame:
{ itemId: "item_1", beats: [ { at: 0, verb: "pop" }, { at: 0.6, verb: "bounce", times: 3, to: [700, 820] }, { at: 2.4, verb: "roll", to: [1200, 820] }, { at: 3.5, verb: "fly", to: [1600, 300] } ] }`,
    inputSchema: {
      type: 'object',
      properties: {
        itemId: { type: 'string', description: 'The actor (any item with one transform).' },
        onOverlap: { type: 'string', enum: ['merge', 'refuse'], description: 'Cross-call track overlap handling: "merge" (default, warns) or "refuse" (rejects without changing the track).' },
        sound: { description: "true, or {pop?, whoosh?, contact?, shake? (catalogue name or false), gain? 0..1}: a sound on every pop, launch, landing and shake.", oneOf: [{ type: 'boolean' }, { type: 'object', additionalProperties: true }] },
        beats: {
          type: 'array',
          description: 'Beats in time order: [{at, verb, to?, duration?, height?, times?, decay?, arc?, edge?, from?, amount?, hold?, intensity?}]. to is required for roll and fly (where it ends up, canvas px) and optional for hop, bounce, drop and enter; exit takes edge instead. intensity is the amplitude of shake in px; no other verb reads it.',
          items: {
            type: 'object',
            properties: {
              at: { type: 'number' },
              verb: { type: 'string', enum: ['pop', 'drop', 'hop', 'bounce', 'roll', 'fly', 'peek', 'shake', 'squash', 'enter', 'exit'] },
              to: { description: '[x, y] or {x, y}: the actor centre at the end of the beat' },
              duration: { type: 'number' }, height: { type: 'number' }, times: { type: 'integer' }, decay: { type: 'number' },
              arc: { type: 'number' }, edge: { type: 'string', enum: ['left', 'right', 'top', 'bottom'] }, from: { type: 'string', enum: ['left', 'right', 'top', 'bottom'] },
              amount: { type: 'number' }, hold: { type: 'number' }, intensity: { type: 'number' },
            },
            required: ['at', 'verb'],
          },
        },
      },
      required: ['itemId', 'beats'],
    },
  },
  {
    name: 'pinepaper_relight',
    annotations: {
      title: 'Relight the 3D World',
      readOnlyHint: false,
      destructiveHint: true,
      idempotentHint: true,
      openWorldHint: false,
    },
    description: `Light the 3D world layer (pinepaper_world3d) with point and directional lights — a post pass, so the lit side of every surface reads brighter in the preview and the export.

ACTIONS:
- set: { lights, ambient?, strength?, enabled?, preview? } — install or replace the rig. Up to 8 lights:
    point:       { type: 'point', x, y, z? (120), radius? (400), color?, intensity? (1), specular? (32) }
    directional: { type: 'directional', dir: [dx, dy, dz], color?, intensity? }   [0, 0, -1] faces the viewer
  Coordinates are export-frame px; colours are '#rrggbb' or [r, g, b]. ambient default 0.2, strength (normal-map) default 2.
  The result reports cost (GPU-accelerated WebGL2/WebGPU DepthRelightingPass where available, with CPU fallback ~0.42 s per 1080p frame).
- get: the current rig.
- clear: remove it.
- list_lights: the light types.

LIMITS — say them before you promise a look:
- Applied in the preview and in PNG, PDF, MP4 and WebM exports. GIF and APNG are NOT relit (agent_export says so when it happens).
- Normals come from the world's brightness, not real depth, so it reads as raking light over the picture rather than true 3D shading.
- It lights the 3D world layer only, not 2D items drawn over it.
- The rig is NOT saved with the project: set it again after reloading.
- A studio without the relight pass refuses with the reason.

EXAMPLE: { action: 'set', lights: [{ type: 'point', x: 1500, y: 200, z: 300, radius: 1200, color: '#ffd9a0', intensity: 1.4 }], ambient: 0.15 }`,
    inputSchema: {
      type: 'object',
      properties: {
        action: { type: 'string', enum: ['set', 'get', 'clear', 'list_lights'], description: 'Relight operation' },
        lights: { type: 'array', items: { type: 'object', additionalProperties: true }, description: "set: up to 8 lights, {type:'point', x, y, z?, radius?, color?, intensity?, specular?} or {type:'directional', dir:[dx,dy,dz], color?, intensity?}" },
        ambient: { type: 'number', description: 'set: ambient light (default 0.2)' },
        strength: { type: 'number', description: 'set: normal-map strength (default 2)' },
        enabled: { type: 'boolean', description: 'set: false keeps the rig but turns it off' },
        preview: { description: 'set: true / false, or {maxSide} for the live preview overlay', oneOf: [{ type: 'boolean' }, { type: 'object', properties: { maxSide: { type: 'number' } } }] },
      },
      required: ['action'],
    },
  },
  {
    name: 'pinepaper_shader_graph',
    annotations: {
      title: 'Shader Graph',
      readOnlyHint: false,
      destructiveHint: true,
      idempotentHint: false,
      openWorldHint: false,
    },
    description: `Build a pixel-processing graph from nodes (normal map, relighting, depth of field, bloom) and run it over an item or the whole scene.

ACTIONS:
- node_types: the node vocabulary with each node's params. Call this first.
- validate: { graph } — check it, store nothing. Errors are named (unknown type, duplicate id, dangling edge, cycle, branching), and a node on no line from source to output is warned of: the studio runs it all the same.
- create: { graph } → graphId — validate and store.
- get / remove: { graphId }.  list: the stored graphs.
- apply: { target, graph | graphId, keepSource?, asItem? }
    target = an itemId → the item's pixels become a NEW image item in its place, under its id and name and with its movement; the source stays hidden under an id of its own (sourceId), or in place with keepSource:true. One undo step.
    target = 'scene' → the rendered frame is processed, saved as a PNG file and shown in the reply; the scene does not change. asItem:true adds it as an image item instead.

GRAPH: { nodes: [{ id, type, params? }], edges: [{ from, to }] } — a LINEAR chain from SourceInput to OutputCompositor. A NormalGen feeds a Relighting node; a DepthMap feeds DepthOfField.

PARAMS come from node_types, which is the studio's own list. SelectiveBloom: threshold 0..1, intensity 0..10, and radius 0..64 px (the glow's reach past the bright pixels; 0 keeps the glow inside them) where the studio has it. A glow can make the new item LARGER than its source, centred on it: read its bounds from the reply rather than reusing the source's.

The graph runs on the CPU. Stored graphs live for the session, not in the project. A studio without the shader graph refuses with the reason.

EXAMPLE: { action: 'apply', target: 'item_4', graph: { nodes: [{ id: 'in', type: 'SourceInput' }, { id: 'bloom', type: 'SelectiveBloom', params: { threshold: 0.6, intensity: 2 } }, { id: 'out', type: 'OutputCompositor' }], edges: [{ from: 'in', to: 'bloom' }, { from: 'bloom', to: 'out' }] } }`,
    inputSchema: {
      type: 'object',
      properties: {
        action: { type: 'string', enum: ['node_types', 'validate', 'create', 'get', 'list', 'remove', 'apply'], description: 'Shader graph operation' },
        graph: { type: 'object', description: 'validate / create / apply: {id?, nodes: [{id, type, params?}], edges: [{from, to}]}', additionalProperties: true },
        graphId: { type: 'string', description: 'get / remove / apply: a stored graph id' },
        target: { type: 'string', description: "apply: an itemId, or 'scene'" },
        keepSource: { type: 'boolean', description: 'apply to an item: keep the source visible' },
        asItem: { type: 'boolean', description: "apply to 'scene': add the result as an image item" },
      },
      required: ['action'],
    },
  },

  {
    name: 'pinepaper_place_on_surface',
    annotations: {
      title: 'Place on Surface',
      readOnlyHint: false,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
    description: `Put a UI ONTO A SCREEN inside a photo: a phone, a monitor, a billboard. It is corner-pinned into the screen's perspective, matted by the photo's own brightness so a thumb or hand stays IN FRONT, softened to the photo, and keeps a little glass glare and light spill. A card laid over a phone photo reads as a sticker; this reads as the screen.

- photoId: the photo (an image item). sourceId: the UI, any canvas item or group (rendered at about twice the screen's size), or an image.
- quad: the screen's corners TL, TR, BR, BL in the photo's pixels (quadSpace 'canvas' for canvas coordinates). Omit it to DETECT the screen (the largest bright, neutral region); the result's quad and detected say what was found. If nothing is found it refuses: pass quad.
- The result is BAKED INTO THE PHOTO'S PIXELS, so a zoom or camera move on the photo carries it. Placing again in the same slot replaces it; use different slots for several screens. Undo restores the photo.
- Tuning: occlusion ('luma' | 'none'), key, erode, matteBlur, soften, glare, spill, spillRadius, tint [r, g, b]. hideSource (default true) hides the UI item once placed.`,
    inputSchema: {
      type: 'object',
      properties: {
        photoId: { type: 'string', description: 'The photo (an image item).' },
        sourceId: { type: 'string', description: 'The UI to place (any item or group, or an image).' },
        quad: { type: 'array', items: { type: 'array', items: { type: 'number' }, minItems: 2, maxItems: 2 }, minItems: 4, maxItems: 4, description: 'Corners TL, TR, BR, BL as [x, y]; omit to detect.' },
        quadSpace: { type: 'string', enum: ['image', 'canvas'], description: "quad's coordinates (default 'image', the photo's pixels)." },
        occlusion: { type: 'string', enum: ['luma', 'none'], description: "'luma' (default) keeps a hand in front of the screen." },
        key: { type: 'number', description: 'Brightness that counts as screen (default: found from the photo).' },
        erode: { type: 'number', description: 'Pull the matte in from the bezel, px (default 2).' },
        matteBlur: { type: 'number', description: 'Matte edge softness (default 0.8).' },
        soften: { type: 'number', description: 'Soften the UI to the photo (default 0.5).' },
        glare: { type: 'number', description: 'Glass glare 0..1 (default 0.04).' },
        spill: { type: 'number', description: 'Light spill 0..1 (default 0.1): on what is around the screen, and as a haze over it.' },
        spillRadius: { type: 'number', description: 'Spill reach, px (default 40).' },
        tint: { type: 'array', items: { type: 'number' }, minItems: 3, maxItems: 3, description: 'Multiply the UI by [r, g, b] 0..1 to match white balance.' },
        slot: { type: 'string', description: "Screen name (default 'screen'); the same slot replaces." },
        hideSource: { type: 'boolean', description: 'Hide the UI item after placing (default true).' },
      },
      required: ['photoId', 'sourceId'],
    },
  },

  {
    name: 'pinepaper_import_scene',
    annotations: {
      title: 'Import Scene',
      readOnlyHint: false,
      destructiveHint: true,
      idempotentHint: true,
      openWorldHint: false,
    },
    description: `Restore a scene from a project document saved by pinepaper_export_scene { full: true }. REPLACES the current scene.

The engine validates the document before applying it: a truncated file, a foreign JSON blob or a document from a newer major version is refused, not half-applied. Returns counts (items, animated items, keyframes, relations): compare them with the export's to confirm nothing was lost.

- path: the file the export wrote (absolute, or relative to the server's working directory).
- strict: false loads a document with validation problems anyway and returns them as warnings (default true: refuse).
- registerCustomRelations: true registers the custom relation definitions the file carries (a full export saves them with the scene) before loading, so its relations of those types run. Their compute and apply code runs in the studio, so pass it only for a file you trust; without it the result names them and they stay unregistered.`,
    inputSchema: {
      type: 'object',
      properties: {
        path: { type: 'string', description: 'The project document file.' },
        projectId: { type: 'string', description: 'Persistent project key saved in PINEPAPER_SCENE_DIR via pinepaper_export_scene { projectId }.' },
        strict: { type: 'boolean', description: 'Refuse a document with validation problems (default true).' },
        registerCustomRelations: { type: 'boolean', description: 'Register the custom relation definitions saved in the file first (their code runs in the studio: only for a file you trust).' },
      },
      required: [],
    },
  },

  {
    name: 'pinepaper_browser_connect',
    annotations: {
      title: 'Connect to Browser',
      readOnlyHint: false,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: true,
    },
    description: `Connect to PinePaper Studio in a browser. Auto-connects headless on first tool call. Call with headless: false to show the browser window, or headless: true to hide it. Can be called mid-session to toggle visibility.`,
    inputSchema: {
      type: 'object',
      properties: {
        headless: {
          type: 'boolean',
          description: 'Run in headless mode (default: false when explicitly called)',
        },
        url: {
          type: 'string',
          description: 'Studio URL to connect to (e.g. "http://localhost:3000" for local dev). Must be http:// or https:// — file:/data:/javascript: are rejected. Overrides the PINEPAPER_STUDIO_URL env var and the prod default. "/editor" and agent-mode params are added automatically. Passing a URL with a different origin/pathname reconnects.',
        },
        projectId: {
          type: 'string',
          description: 'Optional persistent project key in PINEPAPER_SCENE_DIR (or falls back to PINEPAPER_SCENE_PROJECT env var). If a saved scene exists under that key, restores it automatically after connecting.',
        },
      },
    },
  },

  {
    name: 'pinepaper_browser_disconnect',
    annotations: {
      title: 'Disconnect from Browser',
      readOnlyHint: false,
      destructiveHint: true,
      idempotentHint: true,
      openWorldHint: true,
    },
    description: `Disconnect from the browser and close PinePaper Studio.

USE WHEN:
- Done working with PinePaper
- Need to clean up browser resources
- Switching to a different project`,
    inputSchema: {
      type: 'object',
      properties: {},
    },
  },

  {
    name: 'pinepaper_browser_screenshot',
    annotations: {
      title: 'Take Screenshot',
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: true,
    },
    description: `Take a screenshot of the current PinePaper canvas.

USE WHEN:
- User explicitly asks to "see" or "show" the canvas
- Final verification after completing a creative task
- Debugging visual issues or unexpected behavior
- One moment of a moving scene: pass time (seconds). The page is held there for the picture, then goes on; the reply says the second shown

⚠️ PERFORMANCE BEST PRACTICE:
Take ONE screenshot per creative task, NOT per operation!
- BAD: Create circle → screenshot → create text → screenshot → add relation → screenshot
- GOOD: Create circle → create text → add relation → screenshot (once at end)

Trust the API responses - if a tool returns success, the operation worked.
Only screenshot when you need visual confirmation of the FINAL result.

Returns a base64-encoded PNG image of the canvas.`,
    inputSchema: {
      type: 'object',
      properties: {
        canvasOnly: {
          type: 'boolean',
          description: 'The picture of the design alone (default: true). Where the studio offers its own frame, the picture is that frame: the artboard cropped to its edges at any zoom or pan, at most 1280 px wide, without the selection marks, on the page colour an export has (white when none was set). Otherwise the canvas\'s own pixels are read when they are what the page shows in its box. The editor\'s own controls over the canvas (zoom buttons, artboard label, panel toggle) are left out, as before, and named in controlsLeftOut. When the pixels are not the picture (transparent pixels over the page, another element above the canvas or showing through it, a CSS transform, filter, clip, mask or opacity), the canvas element is captured as the page shows it. The reply names the method (frame, canvas or element) and, on a fallback, the reason. Pass false to always capture the element (or fullPage: true for the viewport).',
        },
        fallback: {
          type: 'boolean',
          description: 'With canvasOnly (default true): pass false to get the canvas\'s own pixels as they are, even when the page shows something else there (transparent where nothing was drawn). The studio\'s frame is not asked for. The reply then says how the pixels differ from the page, in differsFromPage.',
        },
        fullPage: {
          type: 'boolean',
          description: 'Capture the full browser viewport instead of cropping to the canvas (default: false).',
        },
        time: {
          type: 'number',
          description: 'The second to show, on a scene chain the second of the chain. Without it the picture is whatever second the page has reached.',
        },
      },
    },
  },

  {
    name: 'pinepaper_browser_status',
    annotations: {
      title: 'Browser Status',
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: true,
    },
    description: `Check the current browser connection status.

USE WHEN:
- Need to verify if connected to PinePaper
- Debugging connection issues
- Before executing commands`,
    inputSchema: {
      type: 'object',
      properties: {},
    },
  },

  // ---------------------------------------------------------------------------
  // INFRASTRUCTURE: PERFORMANCE TOOLS
  // ---------------------------------------------------------------------------
  {
    name: 'pinepaper_get_performance_metrics',
    annotations: {
      title: 'Get Performance Metrics',
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
    description: `[Utility] Get execution performance metrics to identify bottlenecks and optimize workflows.

USE WHEN:
- Analyzing tool performance
- Debugging slow operations
- Optimizing complex workflows
- Identifying performance regressions

RETURNS:
- Per-tool timing breakdown (validation, code gen, execution, screenshot)
- Aggregate statistics (avg, p50, p95, p99, min, max)
- Success rates and error counts
- Historical metrics (configurable retention)

METRICS TRACKED:
- Validation: Input parsing and validation time
- Code Generation: Time to generate PinePaper code
- Browser Execution: Time to execute code in browser via Puppeteer
- Screenshot: Time to capture and encode screenshots
- Total: End-to-end execution time; a refused call counts too, as a failure
- Response size: bytes of the reply

FORMAT OPTIONS:
- 'summary': Human-readable summary with slowest tools first
- 'detailed': Full JSON export of all metrics
- 'csv': CSV format for spreadsheet analysis

FILTER OPTIONS:
- toolName: Filter by specific tool (e.g., 'pinepaper_create_item')
- phase: Filter by execution phase
- since: Unix timestamp - metrics since this time
- limit: Maximum number of results

EXAMPLES:
- Get summary of all metrics: {}
- Get last 50 create_item operations: {toolName: 'pinepaper_create_item', limit: 50}
- Get recent slow operations: {since: <timestamp>, format: 'summary'}
- Export all metrics as CSV: {format: 'csv'}

PERFORMANCE OPTIMIZATION WORKFLOW:
1. Run your workflow normally
2. Call pinepaper_get_performance_metrics with format='summary'
3. Identify slowest operations (sorted by avg duration)
4. Check if batch operations can be used instead
5. Verify screenshot mode is 'on_request' for best performance
6. Re-run and compare metrics

TYPICAL PERFORMANCE BASELINES:
- Validation: 1-5ms (should be very fast)
- Code Generation: 5-20ms (depends on complexity)
- Browser Execution: 30-100ms (depends on operation)
- Screenshot: 100ms (only if mode='always' or explicit request)
- Total (without screenshot): 40-125ms
- Total (with screenshot): 140-225ms

If you see significantly higher numbers, investigate:
- Network latency (browser connection)
- Complex operations that could be batched
- Screenshot mode set to 'always' (change to 'on_request')`,
    inputSchema: {
      type: 'object',
      properties: {
        toolName: {
          type: 'string',
          description: 'Filter by tool name (optional)',
        },
        phase: {
          type: 'string',
          enum: ['validation', 'code_generation', 'browser_execution', 'screenshot', 'total', 'response_size'],
          description: 'Filter by execution phase (optional)',
        },
        since: {
          type: 'number',
          description: 'Unix timestamp - metrics since this time (optional)',
        },
        limit: {
          type: 'number',
          description: 'Maximum number of results to return (default: 100)',
        },
        format: {
          type: 'string',
          enum: ['summary', 'detailed', 'csv'],
          description: 'Export format (default: summary)',
        },
      },
    },
  },

  // ---------------------------------------------------------------------------
  // INFRASTRUCTURE: DIAGNOSTIC REPORT
  // ---------------------------------------------------------------------------
  {
    name: 'pinepaper_diagnostic_report',
    annotations: {
      title: 'Generate Diagnostic Report',
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
    description: `[Utility] Generate a diagnostic report for bug reporting. Collects server config, browser state, session history, canvas snapshot, performance metrics, and token usage estimates into a JSON file.

USE WHEN:
- User encounters an error or unexpected behavior
- Filing a bug report and need debugging context
- Troubleshooting performance or connection issues
- Checking token consumption per tool call to optimize costs

RETURNS:
- JSON file saved to disk with full diagnostic data
- Summary text with key state information
- Token usage breakdown: estimated response tokens per tool, top consumers, total payload size

PRIVACY: No screenshots, no tool call arguments, no user content — only structural/timing data.`,
    inputSchema: {
      type: 'object',
      properties: {
        includeMetrics: {
          type: 'boolean',
          description: 'Include performance metrics (default: true)',
        },
        includeCanvas: {
          type: 'boolean',
          description: 'Include canvas state snapshot (default: true)',
        },
        metricsLimit: {
          type: 'number',
          description: 'Max metrics entries to include (default: 100)',
        },
      },
    },
  },

  {
    name: 'pinepaper_report_bug',
    annotations: {
      title: 'Report Bug (Cloud)',
      readOnlyHint: false,
      destructiveHint: false,
      idempotentHint: false,
      openWorldHint: true,
    },
    description: `Submit an authenticated bug report to the PinePaper cloud triage queue (/v1/report, free). Requires PINEPAPER_API_KEY (account holder or org service-account key); unauthenticated calls are refused.

Pass a clear summary, optional expected/actual observations, minimal reproCode, toolName, and includeDiagnostics: true to attach bounded live session context.

The text is scrubbed before it is sent (API keys, bearer tokens, header values, query secrets, your home directory) and the reply says how many items were removed and what was sent. Do not paste secrets or private content. PINEPAPER_BUG_REPORTS=off turns this tool off on the machine.`,
    inputSchema: {
      type: 'object',
      properties: {
        summary: { type: 'string', description: 'Short, specific summary of the bug or regression (5-500 chars).' },
        category: { type: 'string', enum: ['animation', 'effects', 'export', 'text', 'rigging', 'audio', 'ui', 'api', 'other'], description: 'Problem area (default: other).' },
        severity: { type: 'string', enum: ['low', 'medium', 'high', 'blocker'], description: 'Impact level (default: medium).' },
        expected: { type: 'string', description: 'What you expected to happen.' },
        actual: { type: 'string', description: 'What actually happened (errors, measurements, frame diffs).' },
        reproCode: { type: 'string', description: 'Minimal reproducible code or steps (optional).' },
        toolName: { type: 'string', description: 'MCP tool name where the issue occurred, if applicable.' },
        includeDiagnostics: { type: 'boolean', description: 'Attach bounded live canvas/browser diagnostics (<= 8 KB) when connected (default: false).' },
      },
      required: ['summary'],
    },
  },

  // ---------------------------------------------------------------------------
  // INFRASTRUCTURE: AGENT FLOW MODE TOOLS
  // ---------------------------------------------------------------------------
  {
    name: 'pinepaper_agent_start_job',
    annotations: {
      title: 'Create Animation/Video/Graphic — Start Here',
      readOnlyHint: false,
      destructiveHint: false,
      idempotentHint: false,
      openWorldHint: false,
    },
    description: `Start a new agent job for creating animations, videos, graphics, or any visual content. Do not hand-write HTML or React INSTEAD OF calling these tools — but if the user wants an HTML page or an embeddable widget, that is pinepaper_export_widget_html and pinepaper_export_widget, and they are the right answer rather than a fallback.

⚠️ Call ONCE per pipeline. NEVER restart — creates duplicates.

WORKFLOW: start_job → the craft tool(s) that fit the brief (styled_scene, story, character, text_style, compose, design_medium…) → batch_execute for the primitive glue, in ONE call → end_job (screenshot) → show user → iterate if needed. Primitive shapes over a generator backdrop is the stock look; use it only when no higher-level tool fits.

RETURNS: canvasSize {width, height} — use this to position items within bounds. Without a canvasPreset, an unbounded canvas is fixed at that size, so stills and video both export it (the result says so in note). Also returns ontology: a pp: triples + item summary snapshot of the (typically empty) canvas. Reuse this baseline across the same agent turn instead of calling pinepaper_get_canvas_ontology unless you've mutated the canvas. When clearCanvas is false, the ontology captures whatever's already on the canvas.

CANVAS PRESETS: instagram (1080x1080), instagram-story (1080x1920), tiktok (1080x1920), youtube (1920x1080), youtube-thumbnail (1280x720), twitter (1200x675), linkedin (1200x627), web, print-a4, print-letter, print-a4-landscape, print-letter-landscape (print presets carry 300 dpi, so a PDF comes out at paper size)`,
    inputSchema: {
      type: 'object',
      properties: {
        name: {
          type: 'string',
          description: 'Optional job name for tracking',
        },
        screenshotPolicy: {
          type: 'string',
          enum: ['on_complete', 'on_error', 'none', 'on_request', 'never'],
          description: "When to take screenshots (default: on_complete). 'never' is accepted as 'none'.",
        },
        canvasPreset: {
          type: 'string',
          enum: ['instagram', 'instagram-story', 'tiktok', 'youtube', 'youtube-4k', '4k', 'uhd', '3840x2160', '4k-portrait', 'youtube-thumbnail', 'twitter', 'linkedin', 'whatsapp', 'facebook', 'web', 'print-a4', 'print-letter', 'print-a4-landscape', 'print-letter-landscape'],
          description: 'Set canvas size to platform preset',
        },
        canvasSize: {
          type: 'object',
          properties: { width: { type: 'number' }, height: { type: 'number' } },
          required: ['width', 'height'],
          description: 'Page size in px, when no preset has it',
        },
        backgroundColor: { type: 'string', description: 'Colour of the page' },
        clearCanvas: {
          type: 'boolean',
          description: 'Clear canvas when starting job (default: true)',
        },
        includeOntology: {
          type: 'boolean',
          description: 'Include canvas ontology snapshot in the result (default: true). Pre-bundles a pp: triples baseline so the agent can reason about composition without a follow-up pinepaper_get_canvas_ontology call.',
        },
      },
    },
  },

  {
    name: 'pinepaper_agent_end_job',
    annotations: {
      title: 'Finish & Show Screenshot to User',
      readOnlyHint: false,
      destructiveHint: false,
      idempotentHint: false,
      openWorldHint: false,
    },
    description: `End the current agent job, get summary + screenshot for user validation.

After calling this, SHOW the screenshot to the user and ask if they want changes.
If user wants changes: modify specific items or start a new job.

USE WHEN:
- Finishing batch_execute — ready to show user the result
- Need screenshot to validate the design with user
- Want export format recommendations

RETURNS:
- the picture itself: a still once, a film at four moments. It is also a PNG file (filePath).
- analysis: what is on the page and what moves
- recommendations: the format and platform to export, best first: MP4 for a film, PDF for a letter or A4 page, PNG (or SVG) for other stills`,
    inputSchema: {
      type: 'object',
      properties: {
        includeScreenshot: {
          type: 'boolean',
          description: 'Show the picture (default: true)',
        },
        analyzeContent: {
          type: 'boolean',
          description: 'Analyze content and provide export recommendations (default: true)',
        },
      },
    },
  },

  {
    name: 'pinepaper_agent_reset',
    annotations: {
      title: 'Agent Reset Canvas',
      readOnlyHint: false,
      destructiveHint: true,
      idempotentHint: true,
      openWorldHint: false,
    },
    description: `Fast canvas reset without browser refresh. Much faster than pinepaper_refresh_page.

USE WHEN:
- Starting a new scene in a batch workflow
- Clearing canvas between job iterations
- Need fast reset during automation pipelines
- Preserving browser state while clearing content

PERFORMANCE:
- pinepaper_agent_reset: ~200ms (recommended)
- pinepaper_refresh_page: ~3000ms (browser refresh)

OPTIONS:
- canvasPreset: Set canvas to platform dimensions
- backgroundColor: Set background color after reset
- preserveBackground: Keep existing background (don't reset)

EXAMPLES:
- Quick reset: {} (just clears canvas)
- Reset for Instagram: {canvasPreset: "instagram", backgroundColor: "#ffffff"}
- Reset preserving background: {preserveBackground: true}`,
    inputSchema: {
      type: 'object',
      properties: {
        canvasPreset: {
          type: 'string',
          enum: ['instagram', 'instagram-story', 'tiktok', 'youtube', 'youtube-4k', '4k', 'uhd', '3840x2160', '4k-portrait', 'youtube-thumbnail', 'twitter', 'linkedin', 'whatsapp', 'facebook', 'web', 'print-a4', 'print-letter', 'print-a4-landscape', 'print-letter-landscape'],
          description: 'Set canvas size to platform preset after reset',
        },
        backgroundColor: {
          type: 'string',
          description: 'Set background color after reset (e.g., "#ffffff")',
        },
        preserveBackground: {
          type: 'boolean',
          description: 'Keep existing background generator/color',
        },
      },
    },
  },

  {
    name: 'pinepaper_agent_batch_execute',
    annotations: {
      title: 'Build Scene — Items, Animations, Effects in One Call',
      readOnlyHint: false,
      destructiveHint: true,
      idempotentHint: false,
      openWorldHint: false,
    },
    description: `Execute the primitive operations of a scene in a single call — canvas setup, backgrounds, items, animations, masks, effects, and playback. It is the GLUE: a styled scene, a character, a story or a crafted title has its own tool (styled_scene, character, story, text_style), called first.

NOTE: For diagrams (flowcharts, UML), use pinepaper_create_diagram_shape + pinepaper_connect instead.

⚠️ EVERY operation executes LIVE on the canvas. Calling this twice DOUBLES all items. Call ONCE per pipeline.

⚠️ SIZING: All positions/sizes MUST fit within the canvas. start_job returns canvasSize. Keep items within 5%-95% of canvas width/height. Max canvas: 16384 per side (above 8192, Safari / iOS may fail).

ONTOLOGY PREFLIGHT: Before code generation, this tool validates itemType, relationType, effectType, and generatorName against the canonical PinePaper vocabulary. A typo (e.g. "circel") returns a structured VALIDATION_ERROR with the operation index, the offending field, the canonical valid list, and a suggested fix — fix and retry rather than guessing. Pass skipValidation: true to bypass when intentionally using experimental vocabulary.

WORKFLOW:
1. pinepaper_agent_start_job → 2. the craft tools that fit the brief (styled_scene, story, character, text_style, compose…) → 3. pinepaper_agent_batch_execute (the primitive glue, in one call) → 4. pinepaper_agent_end_job (screenshot for validation)
After validation: user reviews screenshot → feedback → modify/recreate as needed.

OPERATION TYPES (${AgentBatchOperationTypeSchema.options.length}) — use in this order:
Each op also takes its standalone tool's names: params (relation, apply_effect, execute_generator), preset / options (apply_mask), region (execute_generator), intensity / speed / delay / waveform / origin (animate, at the top or in animationOptions), and a modify op's changes flat beside itemId. The reply lists what it translated in translatedArguments.

A WHOLE PICTURE IN ONE OP:
  scene — a short description that becomes items and keyframes; {type:"scene",change:{things,remove}} edits the one drawn last. A scene clears the canvas unless clearCanvas:false is sent.
${SCENE_GUIDE}

CANVAS SETUP:
  set_canvas_size — {width, height} or {preset: "instagram-post"|"instagram-story"|"youtube-thumbnail"|"tiktok"|"full-hd-1080p"|...} (studio preset keys, not platform names; an unknown one is refused with the list)
  set_background — {backgroundColor: "#hex"}
  execute_generator — {generatorName, generatorParams} → fills canvas with procedural art (paints WITHOUT fully registering items — see get_items; custom generator names need skipValidation:true)
    Generators: drawBokeh, drawGradientMesh, drawWaves, drawSunburst, drawSunsetScene, drawGrid, drawCircuit, drawPattern, drawStackedCircles, drawGeometricAbstract, drawWindField, drawFluidFlow, drawOrganicFlow, drawNoiseTexture, drawGlobeWireframe
    PineMath: drawFunctionPlot (y=f(x) plots), drawParametricCurve (x(t),y(t)), drawSimulation (pendulum, Lorenz, spring-mass), drawSpectrumAnalyzer (FFT), draw3DSurface (torus, sphere, Klein bottle)

ITEMS:
  create — {itemType, position: {x,y} or [x,y], properties}
    itemType: text, circle, rectangle, star, triangle, polygon, ellipse, path, line, arc, pentagon, hexagon, diamond, arrow, heart
    Properties per type:
      text: {content, fontSize, fontFamily, color, fontWeight}
      circle: {radius, color, strokeColor, strokeWidth}
      rectangle: {width, height, color, cornerRadius}
      star: {radius1, radius2, points, color}
      ellipse: {radiusX, radiusY, color}
      triangle/polygon: {width/sides, height/radius, color}
    All: opacity, shadowColor, shadowBlur, blendMode, strokeColor, strokeWidth
  modify — {itemId, properties} — instant reposition/restyle. To MOVE an item, set {x,y} here (a one-shot position change, not an animation).
  delete — {itemId}
  group — {itemIds: ["$0","$1",...], groupName, pivot?: [x,y] on the canvas, the hinge it turns about} — combine the parts of a composite object into ONE draggable/animatable entity. ALWAYS group a specific named object (car, robot, house, character) after creating its parts. Returns {groupId}, and the group takes the next "$N" like a create; safe — user can ungroup. Do NOT group a whole scene whose pieces move independently.

ANIMATION:
  animate — Loop animation: {itemId, animationType, animationOptions}
    animationType: ${SIMPLE_ANIMATION_TYPES_LIST}
  keyframe_animate — Timed animation: {itemId, keyframes: [{time, properties, easing, leadIn}], duration, loop, append}. leadIn: seconds the move into a property's first key takes, from the item's own look, so one key is a whole move; without it that key's value shows from the start. Replaces the item's track unless append: true (or mode: 'merge', the studio's spelling); two ops on one item in a batch are merged into one.
    Animatable properties: opacity, scale, scaleX, scaleY, x, y, rotation, fillColor, strokeColor, strokeWidth, width, height, radius, fontSize, trimStart/trimEnd/trimOffset (path draw-on)
    Easing (on the keyframe being moved TO): ${KEYFRAME_EASINGS_LIST}
  timeline — GSAP's timeline as JSON, compiled onto keyframe tracks (nothing is evaluated): {defaults: {ease, duration}, tweens: [{to: name | id | "$N" | [...] | "bar-*", vars: end values, from: start values, duration, delay, at: seconds | "<" | ">" | "+=0.2" | label, stagger: N | {each, from}, ease: "power2.out" | "none" | "back.out" | …, repeat, yoyo, repeatDelay}], duration?, labels?}. x/y are OFFSETS from where the item was created (as in GSAP); scale/scaleY on a bottom-anchored item (or transformOrigin "bottom") holds its edge; drawSVG "0%"→"100%" draws a path on; fill/color → fillColor. Every track is as long as the timeline. A tween it cannot carry is refused by name; the result has a receipt per tween.
    {type: "timeline", defaults: {ease: "power2.out"}, tweens: [{to: "bar-*", from: {scaleY: 0}, vars: {scaleY: 1}, duration: 0.8, at: 0.5, stagger: 0.15}, {to: "ring", vars: {rotation: 480}, duration: 8, ease: "none", at: 0}]}
  relation — Behavioral link: {sourceId, targetId, relationType, relationOptions}
    relationType: orbits, follows, attached_to, points_at, mirrors, parallax, wave_through, morphs_to, group_morphs_to, moves_along_path (+ 9 more in schema)

  MOVE vs ANIMATE vs PATH (pick by intent): instant reposition → modify {x,y}. Animated A→B move → keyframe_animate two keyframes [{time:0,{x,y}},{time:T,{x',y'}}]. Follow a multi-point path the user lists → relation moves_along_path {params:{path:[{x,y},…]}}.

EFFECTS:
  apply_mask — Reveal effect: {itemId, maskPreset, maskOptions}, or a shape with keys of its own: {itemId, maskType, keyframes: [{time, properties: {scale}}, …]}
    maskPreset: wipeLeft, wipeRight, wipeUp, wipeDown, iris, irisOut, star, heart, curtainHorizontal, curtainVertical, cinematic, diagonalWipe, revealUp, revealDown
  apply_effect — Visual effect: {itemId, effectType, effectParams}
    effectType: ${EFFECT_TYPES_LIST}

PLAYBACK:
  play_timeline — {action: "play"|"pause"|"stop"|"seek", duration, loop, time}; seek holds the page there until play

COMPACT FORMS (they run as the long forms do, and cost a third as much to send on a dense scene):
  create_many — {itemType, name, properties, items}: one create per item. properties is what they share; an item is [x, y] or {x, y, …what differs}. name is a prefix (name-0, name-1 …) unless an item names itself. An item that moves is [x, y, vx, vy] or {x, y, vx, vy}: it travels vx, vy units a second for duration seconds (duration on the op, or on the item). An item may carry keys or keyframes instead. easing and loop on the op are the defaults for every moving item (linear, no loop). A batch saves and draws once, so thousands are fast (2,000 in under a second).
  keys on keyframe_animate — {"time":[0,1,2],"x":[100,400,700],"y":[300,null,500],"easing":"easeOut"} in place of keyframes: one list per property, each as long as time; a null means that key does not set that property; easing is a name or a list with one per key. Evenly spaced keys: "time":{"step":0.033333,"count":180}.

VARIABLE REFERENCES: "$0", "$1" etc. reference the items this batch makes, in op order: create and group ops each take the next number (a ring / grid / orbit / create_many that makes items takes one per item); no other op does. [create, create, group, …] makes the group "$2". Place the ops that make an item before any op that references it.

ANIMATION NOTES:
- keyframe_animate position accepts [x, y] or { x, y } (normalized). fillColor/strokeColor accept rgba() for alpha. The create "opacity" and "blendMode" props are applied to the item.
- For MP4/GIF export the keyframe timeline is rendered once across the duration; author motion to fill the clip and use loop:false. 

EXAMPLE — Animated sky scene with timed reveals:
{operations: [
  {type: "set_canvas_size", preset: "full-hd-1080p"},
  {type: "execute_generator", generatorName: "drawGradientMesh", generatorParams: {colors: ["#1e3a5f", "#87CEEB", "#fbbf24"], bgColor: "#0c1445", blobCount: 4}},
  {type: "create", itemType: "circle", position: {x: 1600, y: 150}, properties: {radius: 80, color: "#fbbf24", shadowColor: "#fbbf24", shadowBlur: 40}},
  {type: "create", itemType: "ellipse", position: {x: 400, y: 180}, properties: {radiusX: 100, radiusY: 35, color: "#ffffff", opacity: 0.8}},
  {type: "create", itemType: "ellipse", position: {x: 900, y: 120}, properties: {radiusX: 120, radiusY: 40, color: "#ffffff", opacity: 0.7}},
  {type: "create", itemType: "text", position: {x: 960, y: 500}, properties: {content: "Dream Big", fontSize: 96, color: "#ffffff", fontWeight: "bold"}},
  {type: "animate", itemId: "$0", animationType: "pulse", animationOptions: {animationSpeed: 0.3}},
  {type: "animate", itemId: "$1", animationType: "slideLeftRight", animationOptions: {animationSpeed: 0.2}},
  {type: "animate", itemId: "$2", animationType: "slideLeftRight", animationOptions: {animationSpeed: 0.15}},
  {type: "keyframe_animate", itemId: "$3", keyframes: [{time: 0, properties: {opacity: 0, scale: 0.8}}, {time: 2, properties: {opacity: 1, scale: 1}, easing: "easeOutBack"}], duration: 3},
  {type: "apply_mask", itemId: "$3", maskPreset: "wipeLeft"},
  {type: "play_timeline", action: "play", duration: 5, loop: true}
]}`,
    inputSchema: {
      type: 'object',
      properties: {
        operations: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              type: {
                type: 'string',
                enum: ['scene', 'set_canvas_size', 'set_background', 'execute_generator', 'create', 'modify', 'delete', 'group', 'animate', 'keyframe_animate', 'relation', 'apply_mask', 'apply_effect', 'add_filter', 'play_timeline', 'ring', 'grid', 'orbit', 'link', 'stagger', 'patch', 'create_many', 'timeline', 'pattern', 'import_image', 'import_svg', 'import_video', 'media', 'rigging'],
                description: 'Operation type. timeline compiles a GSAP-shaped timeline onto keyframe tracks. pattern declares a phase_wave / stagger / ring / orbit motion across named items. ring / grid make many items in one op (each a create, so each fills a $N slot in order), orbit binds an orbits relation (making the orbiting item when itemType is given), stagger plays the same keyframes on itemIds one after another, patch changes the item with that name (refused when several items hold it): properties change the item, keyframes are merged into the track it has, so one key can be replaced by giving that key alone. A name with * ("accent-*") is a pattern, in patch and in modify: every item named like it gets the properties, and the reply lists the ids.',
              },
              // Canvas setup
              width: { type: 'number', description: 'Canvas width for set_canvas_size (100-16384)' },
              height: { type: 'number', description: 'Canvas height for set_canvas_size (100-16384)' },
              preset: { type: 'string', description: 'Canvas preset for set_canvas_size' },
              backgroundColor: { type: 'string', description: 'For set_background: hex color' },
              color: { type: 'string', description: 'For set_background: same as backgroundColor. For create: same as fillColor.' },
              generatorName: {
                type: 'string',
                enum: [...GeneratorNameSchema.options],
                description: 'For execute_generator: generator name',
              },
              generatorParams: { type: 'object', description: 'For execute_generator: parameters' },
              // Items
              itemType: {
                type: 'string',
                enum: [...ItemTypeSchema.options],
                description: 'For create: item type',
              },
              position: {
                oneOf: [
                  { type: 'object', properties: { x: { type: 'number' }, y: { type: 'number' } } },
                  { type: 'array', items: { type: 'number' }, minItems: 2, maxItems: 2 },
                ],
                description: 'For create: position {x, y} or [x, y]',
              },
              properties: { type: 'object', description: 'For create/modify: item properties' },
              itemId: { type: 'string', description: 'Target item ID or $N reference' },
              // Group (combine composite-object parts into one entity)
              itemIds: { type: 'array', items: { type: 'string' }, description: 'For group: item IDs or $N refs to combine into one entity (the parts of a composite object).' },
              groupName: { type: 'string', description: 'For group: optional group name (e.g. "car").' },
              pivot: { type: 'array', items: { type: 'number' }, minItems: 2, maxItems: 2, description: 'For group: [x, y] on the canvas it turns and scales about.' },
              // Loop animation
              animationType: {
                type: 'string',
                enum: [...SimpleAnimationTypeSchema.options],
                description: 'For animate: loop animation type',
              },
              animationOptions: { type: 'object', description: 'For animate: {speed, amplitude, direction}' },
              // Keyframe animation
              keyframes: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    time: { type: 'number' },
                    properties: { type: 'object' },
                    easing: { type: 'string' },
                    leadIn: { type: 'number' },
                    t: { type: 'number' },
                    x: { type: 'number' },
                    y: { type: 'number' },
                    yaw: { type: 'number' },
                    rotation: { type: 'number' },
                    grounded: { type: 'boolean' },
                    ease: { type: 'string' },
                  },
                },
                description: 'For keyframe_animate: [{time, properties, easing, leadIn?}], or send keys instead',
              },
              keys: { type: 'object', description: 'For keyframe_animate, ring, grid and stagger: the keyframes by column instead of keyframes: {"time":[0,1],"x":[100,400],"easing":"easeOut"}. One list per property, each as long as time; a null means that key does not set that property. time may be {step, count, from?} for evenly spaced keys.' },
              items: { type: 'array', description: 'For create_many: each item, as [x, y], [x, y, vx, vy] (moves for duration seconds), or {x, y, vx?, vy?, keys?, keyframes?, duration?, easing?, loop?, …what differs from properties}' },
              duration: { type: 'number', description: 'Duration in seconds for keyframe_animate or play_timeline; for create_many, how long its moving items travel' },
              easing: { type: 'string', description: 'For create_many: the easing of its moving items (default linear); an item or a key may name its own. For keyframe_animate: the easing of every key that names none.' },
              loop: { type: 'boolean', description: 'Loop for keyframe_animate or play_timeline; for create_many, whether its moving items loop' },
              append: { type: 'boolean', description: "For keyframe_animate: add these keys to the item's existing track instead of replacing it (a key at the same time merges, the new values win). Without it the op replaces the track; the op's result says which happened." },
              mode: { type: 'string', description: "For keyframe_animate: the studio's spelling of append — 'merge' is append: true; 'replace' (the default) replaces the track." },
              // Relations
              sourceId: { type: 'string', description: 'For relation: source item ID or $N, or a name pattern ("dot-*"): every item named like it, in name order, each with index and count added to relationOptions; re-sending it after adding members binds the new ones and updates index and count' },
              update: { type: 'boolean', description: 'relation: true changes the relationOptions of the relation already bound (same sourceId, targetId, relationType) instead of binding another' },
              targetId: { type: ['string', 'null'], description: 'For relation: target item ID or $N; omit or null for a self-relation' },
              relationType: {
                type: 'string',
                enum: [...RelationTypeSchema.options],
                description: 'For relation: type',
              },
              relationOptions: { type: 'object', description: 'For relation: options' },
              // Masks
              maskPreset: {
                type: 'string',
                enum: ['wipeLeft', 'wipeRight', 'wipeUp', 'wipeDown', 'iris', 'irisOut', 'star', 'heart', 'curtainHorizontal', 'curtainVertical', 'cinematic', 'diagonalWipe', 'revealUp', 'revealDown'],
                description: 'For apply_mask: preset',
              },
              maskType: { type: 'string', description: 'For apply_mask: mask shape' },
              maskOptions: { type: 'object', description: 'For apply_mask: options' },
              // Effects & Filters
              effectType: {
                type: 'string',
                enum: [...EffectTypeSchema.options],
                description: 'For apply_effect: effect type',
              },
              effectParams: { type: 'object', description: 'For apply_effect: parameters' },
              filterType: {
                type: 'string',
                enum: [...FILTER_TYPES],
                description: 'For add_filter: filter type (blur, grayscale, dither, noise, etc.)',
              },
              layer: { type: 'string', description: 'For add_filter: optional target layer name/id' },
              namePattern: { type: 'string', description: 'For add_filter: glob matching item names (e.g. "p-*")' },
              // Timeline, Pattern & Rigging action
              action: {
                type: 'string',
                description: 'Action for play_timeline (play|pause|stop|seek), pattern, or rigging (create_skeleton, add_bone, render_limbs, set_ground_plane, plants_on, reaches_for, attach_item, skin_path, add_pose_keyframe, move_root, etc.)',
              },
              time: { type: 'number', description: 'For play_timeline seek or rigging add_pose_keyframe: time in seconds' },
              // Rigging fields
              skeletonId: { type: 'string' },
              rootPosition: { type: ['object', 'array'] },
              parentBoneId: { type: 'string' },
              boneId: { type: 'string' },
              boneIds: { type: 'array' },
              boneNames: { type: 'array' },
              length: { type: 'number' },
              angle: { type: 'number' },
              flexibility: { type: 'number' },
              segments: { type: 'number' },
              attachPoint: { type: 'number' },
              offset: { type: 'array' },
              inheritRotation: { type: 'boolean' },
              chainId: { type: 'string' },
              solverType: { type: 'string', enum: ['fabrik', 'two_bone', 'ccd'] },
              iterations: { type: 'number' },
              tolerance: { type: 'number' },
              strength: { type: 'number' },
              poleVector: { type: ['object', 'array'] },
              pose: { type: ['string', 'object'] },
              boneAngles: { type: 'object' },
              favor: { type: 'number' },
              breakdown: { type: 'boolean' },
              curve: { type: 'array' },
              boneOffsets: { type: 'object' },
              movingHold: { type: 'boolean' },
              holdDrift: { type: 'number' },
              waypoints: { type: 'array' },
              targetItemId: { type: 'string' },
              sequence: { type: 'array' },
              poseId: { type: 'string' },
              poseIdA: { type: 'string' },
              poseIdB: { type: 'string' },
              t: { type: 'number' },
              shapeKeyId: { type: 'string' },
              weight: { type: 'number' },
              style: { type: 'object' },
              groundY: { type: 'number' },
              footBones: { type: 'array' },
              footRadius: { type: 'number' },
              shinBoneId: { type: 'string' },
              endBoneId: { type: 'string' },
              boneScales: { type: 'object' },
              side: { type: 'number' },
              socketOffset: { type: 'number' },
              options: { type: 'object' },
              // Macros
              count: { type: 'integer', minimum: 1, maximum: 200, description: 'ring: how many items (default 12)' },
              center: { type: 'object', properties: { x: { type: 'number' }, y: { type: 'number' } }, description: 'ring: the centre {x, y} (default 400, 300)' },
              radius: { type: 'number', description: 'ring: the circle the items sit on (default 150). orbit: the orbit radius.' },
              startAngle: { type: 'number', description: 'ring: degrees of the first item, clockwise from 3 o\'clock (default -90, the top)' },
              orient: { type: 'boolean', description: 'ring: turn each item to face out from the centre' },
              period: { type: 'number', description: 'ring: seconds for the stagger to travel once round (stagger = period / count)' },
              stagger: { type: 'number', description: 'ring, grid, stagger: seconds between one item\'s keyframes and the next' },
              rows: { type: 'integer', minimum: 1, description: 'grid: rows' },
              cols: { type: 'integer', minimum: 1, description: 'grid: columns (rows × cols up to 200)' },
              origin: { type: 'object', properties: { x: { type: 'number' }, y: { type: 'number' } }, description: 'grid: the first item {x, y} (default 100, 100)' },
              spacing: { oneOf: [{ type: 'number' }, { type: 'array', items: { type: 'number' }, minItems: 2, maxItems: 2 }], description: 'grid: gap between centres, or [dx, dy] (default 50)' },
              name: { type: 'string', description: 'ring, grid: name prefix (items are name_0, name_1 … or name_row_col). orbit: the made item\'s name. patch: the item to change, or a pattern with * for every item named like it.' },
              speed: { type: 'number', description: 'orbit: the orbits relation\'s speed (its own units; omit for the studio default)' },
              phaseDegrees: { type: 'number', description: 'orbit: starting angle in degrees' },
              // GSAP-shaped timeline (src/tools/timeline.ts)
              tweens: { type: 'array', items: { type: 'object' }, description: 'For timeline: [{to, vars, from, duration, delay, at, stagger, ease, repeat, yoyo, repeatDelay}]' },
              defaults: { type: 'object', description: 'For timeline: {ease, duration} for tweens that give none' },
              labels: { type: 'object', description: 'For timeline: {name: seconds}, for at: "name" or "name+=0.5"' },
              // Declarative pattern (phase_wave | stagger | ring | orbit)
              id: { type: 'string', description: 'For pattern: pattern identifier' },
              kind: { type: 'string', enum: [...PATTERN_KINDS], description: 'For pattern create: ' + PATTERN_KINDS.join(', ') },
              members: {
                description: 'For pattern: array of ids/names, or { ids, names, tag }',
                oneOf: [
                  { type: 'array', items: { type: 'string' } },
                  {
                    type: 'object',
                    properties: {
                      ids: { type: 'array', items: { type: 'string' } },
                      names: { oneOf: [{ type: 'string' }, { type: 'array', items: { type: 'string' } }] },
                      tag: { type: 'string' },
                    },
                  },
                ],
              },
              params: { type: 'object', description: 'For pattern: kind-specific parameters' },
              window: {
                type: ['object', 'null'],
                properties: {
                  from: { type: 'number' },
                  to: { type: 'number' },
                  startTime: { type: 'number' },
                  endTime: { type: 'number' },
                },
                description: 'For pattern: active time window in seconds',
              },
              url: { type: 'string', description: 'For import_image/import_svg/import_video: URL, data: URL, or local file path' },
              svgString: { type: 'string', description: 'For import_svg: inline SVG markup' },
              maxWidth: { type: 'number', description: 'For import_image/import_svg: max width in px' },
              maxHeight: { type: 'number', description: 'For import_image/import_svg: max height in px' },
              scale: { type: 'number', description: 'For import_image/import_svg/import_video: scale factor' },
              fit: { type: 'string', enum: ['contain', 'cover', 'none'], description: 'For import_video: fit mode' },
              opacity: { type: 'number', description: 'For import_image/import_svg/import_video: opacity (0-1)' },
              rotation: { type: 'number', description: 'For import_image/import_video: rotation in degrees' },
              blendMode: { type: 'string', description: 'For import_image/import_video: blend mode' },
            },
            required: ['type'],
            // Open, as the zod schema is (.passthrough()): a create op takes its
            // properties flat (content, fontSize, x, y …) and a keyframe op takes
            // timeOffset / timeUnits / clipInPoint / clipOutPoint at the top.
            // create_item's own check still names a property the studio ignores.
            additionalProperties: true,
          },
          description: 'Array of operations to execute in order',
        },
        operationsFile: {
          type: 'string',
          description: 'Optional path to a JSON file ({operations:[...]} or [...]) inside the export folder (or cwd/PINEPAPER_ASSET_DIRS with PINEPAPER_ALLOW_LOCAL_FILES=1). Use instead of inline operations for dense scenes emitted by a script.',
        },
        clearCanvas: {
          type: 'boolean',
          description: 'Clear canvas before executing batch operations (avoids a separate pinepaper_clear_canvas round-trip).',
        },
        export: {
          type: 'object',
          description: 'Optional immediate export options after batch succeeds (e.g. { format: "mp4", fps: 30, duration: 4, outputPath: "output.mp4", contactSheet: "sheet.png" }).',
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
        atomic: {
          type: 'boolean',
          description: 'If true, all operations succeed or all fail (default: true)',
        },
        skipValidation: {
          type: 'boolean',
          description: 'Skip the ontology preflight that catches vocabulary typos before browser execution (default: false). Only set true when knowingly using experimental values.',
        },
        verbose: {
          type: 'boolean',
          description: 'One result entry per operation. By default an entry that only echoes the id, type and position you sent is left out (itemIds lists every id; resultsOmitted counts them); failures and anything with a note are kept.',
        },
      },
    },
  },

  {
    name: 'pinepaper_export_store',
    annotations: {
      title: 'Export Store',
      readOnlyHint: false,
      destructiveHint: true,
      idempotentHint: false,
      openWorldHint: false,
    },
    description: `Recover an export the studio is still holding.

A long export is not returned inline — the studio keeps the encoded file and pinepaper_agent_export pages it out to a file for you. When that PAGING half fails, the render has already succeeded and the bytes are sitting in the store. This is how you go and get them, instead of re-rendering something that already exists.

ACTIONS:
- list: {} — what is held, newest first: {id, format, size, createdAt}, plus active/recent background exports.
- save: {exportId} — page it out to a file and release it once the file is whole.
- release: {exportId} — drop it WITHOUT saving. The store is the only copy; this is not undoable.
- status: {exportId} — poll a background export (agent_export { background: true }) for status, percent, and phase.
- result: {exportId} — retrieve the completed result payload of a background export.
- cancel: {exportId} — abort a running background export.

WHEN TO REACH FOR IT:
- An export failed with "Failed to write data to data pipe". That is the browser's transport refusing to carry one oversized value, not the encoder failing — the bytes may already be in the store. Call 'list' BEFORE re-rendering.
- An export error named an exportId and a byte count reached. That error is a true promise: call 'save' with the id.

RETENTION, AND THE ONE WAY TO LOSE WORK:
Held exports last until released, or until a LATER export needs the space — and eviction drops the OLDEST first. Rendering five chunks and paging them out at the end can evict chunk 1 to make room for chunk 5. Save or release each export before starting the next one. An id dropped this way usually says "evicted" rather than "not found", including after a page reload — but that record is best-effort browser storage, so a miss can still be genuinely ambiguous. Treat the absence of "evicted" as "unknown", never as proof the export never existed.`,
    inputSchema: {
      type: 'object',
      properties: {
        action: {
          type: 'string',
          enum: ['list', 'save', 'release', 'status', 'result', 'cancel'],
          description: "'list' (studio held exports + background exports), 'save' (page held studio export to a file, then release), 'release' (drop held studio export unsaved), 'status' (poll background export percent/state), 'result' (fetch completed background export result), 'cancel' (abort running background export).",
        },
        exportId: {
          type: 'string',
          description: "Required for 'save', 'release', 'status', 'result', and 'cancel'.",
        },
        platform: {
          type: 'string',
          description: "save: a label for the saved filename only. Defaults to 'recovered'.",
        },
      },
      required: ['action'],
    },
  },

  {
    name: 'pinepaper_agent_export',
    annotations: {
      title: 'Export Video, Stills, Animation, Ads, Captions or Audio',
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
    execution: { taskSupport: 'optional' },
    description: `Smart export with automatic format detection and platform optimization.

WHAT quality ACTUALLY SETS, because it bundles three things and only one of them is "quality": draft = 15fps / 72dpi / compression 0.6, standard = 30fps / 150dpi / 0.85, high = 60fps / 300dpi / 0.95. So asking for high DOUBLES the frame count and the render time against standard. Override either half directly - fps for frame rate, scale for resolution.
The compression half is weaker than its name for VIDEO: on mp4 / webm it scales the encoder's resolution-derived target bitrate, and the browser encoder treats that target as a CEILING. A simple scene encodes well under either ceiling, so draft and high at the same fps can come out within bytes of each other; a scene with grain is encoded at a fixed quantizer and ignores it. To change a video's size or quality, use scale, or bitrate (with bitrateMode 'constant' to hold it); result.video.achievedBitrate says what the encoder produced. In this server's headless browser, bitrate is a target the encoder may exceed on dense scenes, and not every H.264 encoder takes a quantizer (video.quantizer and video.encoderRan say what was used); enforceBitrate: true makes bitrate a hard cap by re-encoding with ffmpeg when it is installed, at a quality cost on dense scenes. On jpg / webp stills compression IS the encoder quality, and lower means a smaller file.

DOES THIS SURVIVE EXPORT? It is a PATH fact, not a per-feature one, so the rule is short and does not go stale as capabilities land: IF IT TICKS INSIDE THE ENGINE'S UPDATE LOOP, IT EXPORTS. Loop presets (pinepaper_animate), relations, keyframes, generators and camera moves all do - measured frame-by-frame, not assumed. What does NOT survive is anything driven by the wall clock outside that loop, or anything on the realtime recorder path.

SEAMLESS LOOPS: there is no loop switch on export. Key the animation to the SAME state at t = 0 and at t = duration, and export exactly that duration — the export renders t = 0 up to one frame before duration, so no frame is doubled at the wrap. A GIF's play count is the loop parameter.

If exported frames look frozen, check the SAMPLING before believing it: a loop animation at animationSpeed 1 has a one-second period, so two frames a whole second apart are identical by design. Compare frames that are not a whole number of periods apart.

PLATFORMS & OPTIMAL FORMATS:
| Platform        | Dimensions | Static | Animated |
|-----------------|------------|--------|----------|
| instagram       | 1080x1080  | PNG    | MP4      |
| instagram-story | 1080x1920  | PNG    | MP4      |
| tiktok          | 1080x1920  | PNG    | MP4@60fps|
| youtube         | 1920x1080  | PNG    | MP4      |
| twitter         | 1200x675   | PNG    | GIF      |
| web             | flexible   | SVG    | SVG      |

A preset's dimensions assume the canvas has the same aspect. When it does not, the canvas aspect is KEPT (never stretched) and its short edge takes the preset's short edge — a 4:5 canvas on instagram exports 1080x1350 — and the result carries platformFit saying so.

FORMATS: ${AgentExportFormatSchema.options.join(', ')}.
QUALITY: draft, standard, high.
FRAMING: canvas (default, full canvas) | camera (camera_animates first-keyframe viewport — video formats only, requires a keyframe-mode walkthrough on the canvas; camera animation still drives motion within the fixed output frame).

⚠️ If export fails, do NOT retry with different formats — report the error to the user.
⚠️ When user asks for "video", always use format: "mp4".

EXAMPLES:
- {platform: "instagram"} — the format of the table: a film of the scene's own length when it moves (a gif stops at 15 s), else a picture (a time, a region or a file name with an ending decides first). With a format given and no duration a film is 5 s (a styled scene: its own length), and the reply says what that leaves out
- {platform: "instagram", format: "mp4"} — force MP4
- {platform: "web", format: "svg"} — animated SVG
- {platform: "youtube", format: "mp4", framing: "camera"} — render only what the camera frames during the walkthrough
- {platform: "youtube", format: "mp4", duration: 30, estimateOnly: true} — how big would that be, and what would it lose? (renders nothing)

Every export answers the second question too: the result carries "fidelity", which says whether the check could run at all (available), what this scene loses to the format you chose (warnings), and what that verdict was derived from (checked). An empty warnings list with a note means this SCENE loses nothing to this format — not that the format is lossless.

VERIFY MOTION BEFORE YOU RENDER. An export takes seconds to minutes and shows you the result only at the end, by which time a frozen animation has cost you the whole render. pinepaper_capture_frames samples the timeline and reports allIdentical plus per-frame hashes, so a scene that is not moving is one cheap call away — it is the fastest way to catch a frozen chart, an animation whose tail never fires, or a curve that was never drawn. Run it before a long export, not after.`,
    inputSchema: {
      type: 'object',
      properties: {
        platform: {
          type: 'string',
          enum: ['auto', 'instagram', 'instagram-story', 'tiktok', 'youtube', 'youtube-4k', '4k', 'uhd', '3840x2160', '4k-portrait', 'youtube-thumbnail', 'twitter', 'linkedin', 'whatsapp', 'facebook', 'web', 'print-a4', 'print-letter', 'print-a4-landscape', 'print-letter-landscape'],
          description: "Target platform, which sets the output DIMENSIONS. 'auto' (the default) renders the canvas at its own size — use it when the canvas is already the size you want, otherwise a preset ('4k' / 'youtube-4k' for 3840x2160, etc.) sets the output SIZE from the platform's short edge. The canvas aspect is kept, never stretched. To get the exact frame, set the canvas to the platform's aspect first.",
        },
        format: {
          type: 'string',
          enum: ['svg', 'png', 'gif', 'apng', 'mp4', 'webm', 'pdf', 'jpg', 'webp', 'srt', 'vtt', 'wav', 'scc', 'html5-ad', 'playable', 'sheet', 'auto'],
          description: "Override format (auto-detected if not specified). 'sheet' renders a fast 2x2 4-frame preview PNG without encoding video. 'scc' is broadcast CEA-608 captions (CC1, pop-on, 29.97 drop-frame; two rows of 32 characters, Latin set) from the same timed text as srt / vtt — the result names captions cut, characters dropped and captions that had to go on late. 'html5-ad' is a display-network HTML5 ad (Google Ads, DV360 / CM360, most DSPs): a zip with index.html carrying the ad.size meta and a clickTag click target (the whole ad, or ad.ctaItemId's box), plus a backup PNG saved beside it; the result checks the zip against ad.maxBytes (default 150000) and lists any external requests. 'playable' is an MRAID playable: one HTML file loading mraid.js, whose CTA (ad.ctaItemId, required) opens ad.clickUrl (required) through mraid.open. Both are built from the standalone widget page at the canvas size. 'apng' is animation with FULL alpha (stepped PNG frames, saved as .png; transparent unless transparent: false) — the answer for an animated overlay or sticker, since webm here cannot carry alpha and gif's transparency is 1-bit. 'jpg' / 'webp' are stills for a byte budget (ad specs): the png render re-encoded at the quality tier's compression — draft 0.6, standard 0.85, high 0.95 — so lower quality means a smaller file; 'srt' / 'vtt' write a caption file from every text item that has a lifetime (bornAt / ttl) — one cue each, in start order; duration closes a caption with no ttl. jpg has no transparency: it is flattened onto the scene's background colour, or white when none is set. 'wav' exports the SOUNDTRACK ON ITS OWN, with no frames rendered — no platform preset resolves to it, so it must be asked for by name, and platform dimensions, framing and quality do not apply.",
        },
        preset: { type: 'string', enum: [...EXPORT_PRESET_NAMES], description: "Where the film goes. 'chat': a GIF of at most 480 px, 4 s and 1 MB, for chats that show a larger one as a still picture. 'whatsapp' | 'social': an MP4 with AAC sound, which chat and social apps play by themselves: the safer choice for sending to a person. What you set yourself (format, duration, fps, scale, maxBytes) wins." },
        sampleRate: {
          type: 'number',
          description: 'wav only: samples per second (default 48000). Rejected for any other format.',
        },
        bitDepth: {
          type: 'number',
          enum: [8, 10, 16, 32],
          description: "mp4: 8 (default) or 10 (true 10-bit RGBA16F -> yuv420p10le GPU pipeline with encoder 'x265-10bit'); wav: 16 (default) or 32-bit float.",
        },
        ad: {
          type: 'object',
          description: 'html5-ad / playable options.',
          properties: {
            clickUrl: { type: 'string', description: 'html5-ad: the clickTag value for testing (networks replace it at serve time). playable: the store / landing URL the CTA opens (required).' },
            ctaItemId: { type: 'string', description: 'The item whose bounds are the click target. Optional for html5-ad (default: whole ad); required for playable. Static: where the item is at export time.' },
            maxBytes: { type: 'integer', minimum: 1, description: 'Upload size budget (zip for html5-ad, HTML for playable). html5-ad default 150000 (Google Ads display); set your network figure.' },
          },
        },
        transparent: { type: 'boolean', description: 'png / webp still: true keeps the alpha channel; without it a page with no background is filled with the studio page colour (white) and fidelity says so. apng: keep the alpha channel (the default on a page without a colour; a coloured page keeps its colour unless true). webm: true writes a VP9 alpha channel where the studio supports it; result.video.alpha confirms it, and fidelity says when it did not. Not for mp4 / gif.' },
        alphaQuantizer: { type: 'integer', minimum: 0, maximum: 63, description: 'webm with transparent: alpha-stream quality, 0 = lossless … 63.' },
        loop: { anyOf: [{ type: 'boolean' }, { type: 'integer', minimum: 0, maximum: 1000 }], description: 'gif / apng: true = loop forever, false / 0 / 1 = play once, n = play n times (email clients often want a few plays, not forever). Refused on video formats — see SEAMLESS LOOPS.' },
        codec: { type: 'string', enum: ['h264', 'hevc', 'h265', 'hevc10', 'h265-10bit', 'hevc-10bit', 'av1'], description: "mp4 only: the video codec. 'h264' (the default) | 'hevc' (or 'h265') | 'hevc10' (10-bit; also 'h265-10bit', 'hevc-10bit') | 'av1'. HEVC and AV1 give a smaller file at the same quality; H.264 plays everywhere. The studio checks the browser can encode it at this size first, and falls back hevc10 \u2192 hevc \u2192 h264 when it cannot: the result then carries codecFallback { asked, used, reason } and the warning codec_substituted. deterministic covers H.264 only: an HEVC or AV1 file is not pinned to repeat byte for byte. An older studio ignores codec and writes H.264." },
        encoder: { type: 'string', enum: ['browser', 'x264', 'x265', 'x265-10bit', 'hevc-vt-10bit', 'hevc-nvenc-10bit', 'hevc-vaapi-10bit'], description: "mp4 only: 'browser' (default WebCodecs encode) | 'x264' (libx264 CRF + aq-mode=3 BT.709 via the user's FFmpeg, PINEPAPER_ALLOW_FFMPEG=1) | 'x265' (libx265 hvc1 CRF + aq-mode=3 BT.709 via the user's FFmpeg) | 'x265-10bit' (libx265 Main10 yuv420p10le) | 'hevc-vt-10bit' | 'hevc-nvenc-10bit' | 'hevc-vaapi-10bit' (hardware Main10 HEVC with libx265 fallback)." },
        colorSpace: { type: 'string', enum: ['bt709', 'bt709-limited'], description: "mp4 only: 'bt709' or 'bt709-limited' (the same: BT.709, limited range, tagged) for players and edit suites that expect it. broadcast and transparent exports are BT.709 already, so it changes nothing there. result.video.colorSpace says what was written; the result warns colorspace_not_applied when the studio used its encoder default. frameHashes / frameDigest of a colorSpace or broadcast export may be taken over the encoder's BT.709 input rather than RGB, so compare them only with exports made with the same colour settings." },
        deband: { anyOf: [{ type: 'boolean' }, { type: 'object', additionalProperties: false, properties: { strength: { type: 'number', minimum: 0, maximum: 4 }, threshold: { type: 'number', minimum: 1, maximum: 16 }, range: { type: 'integer', minimum: 4, maximum: 128 } } }], description: 'mp4 / webm: smooth the banding a soft gradient shows after encoding (sky, glow, vignette), edges kept. true = strength 1.5, threshold 4, range scaled to the output width; or { strength 0..4, threshold 1..16, range 4..128 }; strength 0 = off. result.video.deband says what was used; deband_not_applied warns when the studio did not apply it.' },
        broadcast: { type: 'boolean', description: 'mp4 only: broadcast-safe — BT.709, limited range (16-235), tagged bt709, constant bitrate with an 8 Mbps floor at 720p+ (4 below). result.video reports what the encoder did. The floor is asked of the encoder, not guaranteed: the browser encoder does not pad, so simple content comes out far below it and the result says so (bitrate_below_floor). The 720 line is the OUTPUT height, so scale moves it. For a delivery bitrate, re-encode outside the studio.' },
        frames: { type: 'integer', minimum: 1, maximum: 36000, description: 'Animated formats: exactly this many frames instead of duration. A duration makes ceil(duration x fps) frames (7.91667 s at 24 fps is 191, not 190), so use frames for frame-exact segments.' },
        deterministic: { type: 'boolean', description: 'mp4 / webm, on by default (false opts out): identical encoder input for the same scene, seed and settings (the receipt\'s frameHashes / frameDigest), and a container identical apart from the encoded samples. WebM is byte-identical. An MP4 can be byte-identical only when result.video reports encoderRepeats: true (same machine and browser build): the encoder was tried and gave the same bytes for the same pictures. The scene is not tried: compare frameDigest of two exports for that; a software H.264 MP4 at 640x480 and above is not, and warns determinism_not_pinned. To check two MP4s drew the same frames, compare frameDigest, not sha256. frameDigest hashes the pictures handed to the encoder, before encoding: equal digests mean the same pictures went in, and say nothing about the bytes of the file or about what a decoder gets back out. The claim about the encoder is encoderRepeats. Where a shape morph (morphs_to, group_morphs_to) ends, a current studio starts a new keyframe on the next frame, so the old outline cannot linger in the file until the next regular keyframe; result.video.frames.morphKeyframes lists those frames (empty when there is no morph).' },
        motionBlur: {
          type: 'object',
          description: 'mp4 / webm: real motion blur. Each frame is rendered `subframes` times across the shutter and averaged, so fast movement smears instead of strobing. Costs subframes× the render time: run estimateOnly first (it reports renders and renderCost). The result carries motionBlur (what the exporter applied).',
          properties: {
            subframes: { type: 'integer', minimum: 1, maximum: 32, description: 'Renders per frame (default 8; 1 = no blur).' },
            shutter: { type: 'number', minimum: 0, maximum: 1, description: 'Fraction of the frame interval the shutter is open (default 0.5).' },
          },
        },
        broadcastHeadroom: { type: 'integer', minimum: 0, maximum: 40, description: 'mp4 with broadcast only, default 12: luma codes kept clear at both ends, which cuts encoder ringing outside 16-235 (4 = ~100x fewer out-of-range samples, 12 = ~1000x; not zero on every picture, and more headroom narrows the luma range of the picture). Fidelity raises luma_out_of_range with the legaliser command when any remain.' },
        bitrate: { type: 'integer', minimum: 100000, maximum: 200000000, description: 'mp4 / webm: target bits/s, replacing the quality-derived one. The browser encoder treats it as a CEILING; result.video.achievedBitrate is what it produced.' },
        enforceBitrate: { type: 'boolean', description: "mp4 only, with bitrate: make bitrate a hard cap. Forwards browser-side quantizer ceiling probing where supported, and where the server may run the user's own FFmpeg (PINEPAPER_ALLOW_FFMPEG=1, or the Claude Desktop extension, with ffmpeg on PATH) re-encodes an over-cap MP4 with ffmpeg (libx264, audio copied). Elsewhere result.bitrateCap says why not." },
        boundedEffects: { anyOf: [{ type: 'boolean' }, { type: 'string', enum: ['decompose'] }], description: "mp4 / webm: opt-in faster effects/4K rendering (up to ~4-6/255 channel tolerance). true tightens effect buffer bounds to item + shadow reach; 'decompose' also splits blend+shadow into two faster passes. Needs a studio that has it: on one that does not, the export is the ordinary render and fidelity.warnings carries bounded_effects_not_applied." },
        layerCache: { anyOf: [{ type: 'boolean', enum: [false] }, { type: 'string', enum: ['exact', 'layers'] }], description: "mp4 / webm: frame cache ('exact' default, 'layers' faster, false off); studios that predate it ignore it." },
        minBitrate: { type: 'integer', minimum: 100000, maximum: 200000000, description: 'mp4 / webm: a floor; a miss is a fidelity warning naming the re-encode a delivery spec needs.' },
        bitrateMode: { type: 'string', enum: ['constant', 'variable'], description: "mp4 / webm: 'constant' (the default with broadcast) or 'variable'. A browser H.264 encoder may not hold 'constant' (Chromium's software encoder does not: the file comes out as with 'variable'); the result then says bitrate_not_honoured." },
        quantizer: { type: 'integer', minimum: 0, maximum: 63, description: "mp4 / webm: a fixed quality instead of a bitrate (H.264 0-51, VP9 0-63; lower is better and bigger). A deterministic export already uses one (23 for H.264). Lower it when faint, fine detail (thin low-contrast lines, soft gradients) holds or freezes between frames in the file: the encoder skips blocks it judges unchanged at the default. Not with bitrate, minBitrate, bitrateMode or broadcast. The receipt's video.quantizer says what was used. Where the encoder has no quantizer mode for the codec it is not used, and the result says quantizer_not_applied." },
        audioCodec: { type: 'string', enum: ['any', 'aac'], description: "mp4 only: 'aac' demands an AAC soundtrack. Chromium on Linux has no AAC encoder (macOS and Windows do) and could only make Opus: there the server re-encodes the audio with the user's own FFmpeg when it may run it, and otherwise the export is refused (code audio_codec_unavailable, no file) with how to allow it. 'any' (default) muxes Opus there with the audio_codec_opus warning (whatsappSafe: false). Silent MP4s are AAC everywhere. Without it: where the browser could only make Opus (Chromium on Linux), the audio is re-encoded to AAC with FFmpeg (video copied; result.audioDelivered, and file.sha256 is the delivered file). FFmpeg is the user's to install and allow: PINEPAPER_ALLOW_FFMPEG=1 in the server's env, or the Claude Desktop extension; PinePaper provides none. Without it, a social platform (instagram, instagram-story, tiktok, twitter, linkedin, whatsapp, facebook) is refused by name and anything else keeps the Opus file with a note." },
        maxBytes: { type: 'integer', minimum: 1, description: 'gif only: size budget in bytes (email: 1000000). Over it, the GIF is re-encoded smaller: up to three smaller frame sizes, then two lower frame rates. result.budget reports each attempt and met; met: false with a warning means the smallest try is still over.' },
        strict: { type: 'boolean', description: 'Refuse to export (code layout_violations, no file) when words are cut by the page or stick out of their box. Without it the file is made and result.layout.violations names each item and the pixels per side.' },
        time: { type: 'number', minimum: 0, description: 'Stills only (png / jpg / webp / svg / pdf): render at this time in seconds; the playhead is put back afterwards. Without it a still is the first frame, or, where only the background is there at first, the moment when everything has come; a page held by a seek is shown as it is held. The reply names the second.' },
        pdf: {
          type: 'object',
          description: "pdf only: print options. paperFormat 'a4' | 'a3' | 'letter' | … | 'custom' (canvas size, default); orientation; bleed in mm (> 0 includes the bleed area); trimMarks adds crop marks; dpi 72–600. With paperFormat 'custom' the page is the canvas plus bleed; on a named size the trim is that sheet and the page is the sheet plus 2 x bleed. trimMarks adds an 8 mm margin per side for the marks where the studio draws them; a studio that draws none on a named size says so in the result's warnings, and the result's print record (where present) says what the page carries. The canvas's physical size comes from its preset's DPI: start the job with canvasPreset 'print-a4' / 'print-letter' / 'print-a4-landscape' / 'print-letter-landscape' (300 dpi) for print; a hand-sized canvas is read at 96 dpi.",
          properties: {
            paperFormat: { type: 'string' },
            orientation: { type: 'string', enum: ['portrait', 'landscape'] },
            bleed: { type: 'number', minimum: 0, maximum: 20 },
            trimMarks: { type: 'boolean' },
            searchableText: { type: 'boolean', description: 'Default true: invisible searchable text layer.' },
            vectorText: { type: 'boolean', description: 'Vector text where fonts embed.' },
            embedFonts: { type: 'boolean', description: 'Embed TTF fonts.' },
            perScene: { type: 'boolean', description: 'Alias for pages: "scenes".' },
            hyperlinks: { type: 'boolean', description: 'Clickable link annotations.' },
            tagged: { type: 'boolean', description: 'PDF structure/bookmark outline.' },
            pdfA: { type: 'boolean', description: 'PDF/A XMP metadata.' },
            metadata: { type: 'object', description: '{ title?, author?, subject?, keywords?, lang? }.' },
            links: { type: 'array', description: '[{ url, x, y, width, height, page? }] (http/https/mailto/tel).' },
            dpi: { type: 'integer', minimum: 72, maximum: 600 },
            pages: { anyOf: [{ type: 'string', enum: ['scenes'] }, { type: 'array', items: { anyOf: [{ type: 'string' }, { type: 'object', properties: { sceneId: { type: 'string' }, width: { type: 'number' }, height: { type: 'number' } }, required: ['sceneId', 'width', 'height'] }] }, minItems: 1 }], description: "Multi-page PDF: 'scenes' or ordered scene ids / {sceneId, width, height} (JPEG per page)." },
          },
        },
        svg: {
          type: 'object',
          description: 'svg only: portability & parity options (mode: smil|css|static, textToPath, includeParityReport, auditOnly).',
          properties: {
            mode: { type: 'string', enum: ['smil', 'css', 'static'] },
            textToPath: { type: 'boolean' },
            includeParityReport: { type: 'boolean' },
            auditOnly: { type: 'boolean' },
          },
        },
        region: {
          type: 'object',
          description: 'png / jpg / webp crop region in canvas px ({x,y top-left,width,height,outputWidth?,outputHeight?}).',
          properties: {
            x: { type: 'number' }, y: { type: 'number' },
            width: { type: 'number', exclusiveMinimum: 0 }, height: { type: 'number', exclusiveMinimum: 0 },
            outputWidth: { type: 'integer', minimum: 1, maximum: 16384 }, outputHeight: { type: 'integer', minimum: 1, maximum: 16384 },
            excludeForeign: { type: 'boolean', description: 'Default true: an item reaching into the region but centred outside it (a neighbouring card overflow) is left out of this image; result.excludedItems names them. false renders everything that touches the region.' },
          },
          required: ['x', 'y', 'width', 'height'],
        },
        quality: {
          type: 'string',
          enum: ['draft', 'standard', 'high'],
          description: 'Compression level (default: standard). It ALSO carries a default frame rate — draft 15, standard 30, high 60 — so "high" doubles the frame count and the render time against "standard" unless you set fps yourself. For mp4 / webm the compression only scales a bitrate CEILING the encoder rarely reaches on a simple scene, so it may not change the file at all — use scale or bitrate to control size. For jpg / webp it is the encoder quality.',
        },
        fps: {
          anyOf: [{ type: 'number', minimum: 1, maximum: 120 }, { type: 'string', pattern: '^[0-9]+/[0-9]+$' }],
          description: 'Video only: frames per second, overriding whatever `quality` implies. Integers, NTSC rates (23.976, 29.97, 59.94 — snapped to the exact 24000/1001, 30000/1001, 60000/1001, which CTV / OTT specs require) or a rational string "30000/1001". At an NTSC rate a duration of N seconds is round(N x fps) frames, so 6 s at 29.97 is 180 frames = 6.006 s — the result says when that overruns the duration you asked for. The bitrate is a ceiling. A picture that needs it gets fewer bits per frame at a higher fps, at about the same size; one under it costs what its frames need, so its file grows with fps.',
        },
        resolution: {
          type: 'string',
          enum: ['720p', '1080p', '1440p', '4k', 'uhd', '3840x2160'],
          description: 'Optional output resolution tier (e.g. "4k" -> 3840x2160).',
        },
        scale: {
          type: 'number',
          minimum: 0.1,
          maximum: 2,
          description: 'Video only: render at this multiplier of the preset or canvas dimensions (0.1-2, capped at 3840x2160). scale 0.5 with quality "draft" is a fast preview; scale 2 on 1080p renders 4K (3840x2160). Rounded to even dimensions.',
        },
        framing: {
          type: 'string',
          enum: ['canvas', 'camera'],
          description: 'Output framing. "canvas" (default) renders the full canvas. "camera" renders only the first-keyframe viewport of a camera_animates walkthrough — video formats only.',
        },
        startTime: { type: 'number', description: 'mp4 / webm: start at this time (seconds) on the timeline, the chain\'s when there is one; duration is the length of the range. Frames match a full export. The frames before startTime are always stepped, and painted too unless the studio can skip that (see prerollDraw). result.video.range says where it snapped and what the pre-roll did.' },
        prerollDraw: { type: 'string', enum: ['auto', 'always'], description: "mp4 / webm with startTime: 'auto' (default) lets a studio that can skip painting compatible pre-roll frames before startTime do so; 'always' forces full pre-roll painting. A studio without the option paints every pre-roll frame either way; the frames are the same." },
        perScene: { type: 'boolean', description: 'mp4 / webm of a scene chain: one cached segment per scene, joined (video copied, audio re-encoded), so after an edit only the scenes that changed render again. Needs your own ffmpeg on PATH and PINEPAPER_ALLOW_FFMPEG=1 (or the Claude Desktop extension); a chain with crossfades or cut sounds is exported whole and the result says why.' },
        parallel: { type: 'integer', minimum: 1, maximum: 8, description: 'mp4 / webm: render contiguous whole-frame segments across up to N isolated browser pages in parallel and join them: an mp4 without sound is joined by the server, sound and webm are joined with ffmpeg (-c copy). Clamped by host CPU cores; pairs with boundedEffects: "decompose" for heavy multi-card scenes. Left out, a film of 3840x2160 or more and 480 frames or more is split automatically when the scene allows; 1 keeps a single page. Falls back to single-page export with a note when the segments cannot be joined or the scene cannot split.' },
        estimateOnly: {
          type: 'boolean',
          description: 'Preflight only — return the estimated file size for these exact settings and render nothing. Modeled for mp4/webm/gif; png/pdf/svg report confidence "none" (no dimension-based model exists for them); wav reports confidence "exact", because uncompressed PCM size is arithmetic. Also answers what THIS scene would lose to this format — a png of an animated scene is one frame, a gif drops the soundtrack — under "fidelity", which is present only when there is something to lose.',
        },
        background: {
          type: 'boolean',
          description: 'Start the export asynchronously and return { exportId, status: "running" } right away without blocking. Poll progress with pinepaper_export_store { action: "status", exportId } and retrieve the completed reply with { action: "result", exportId }.',
        },
        duration: {
          type: 'number',
          minimum: 0.5,
          maximum: 600,
          description: 'Video duration in seconds for mp4/webm/gif (default 5). Max 600 for mp4/webm (past about a minute the file is paged back from the studio\'s export store); GIF is capped at 15 because it has no bitrate target, so size scales with frames × dimensions — use mp4/webm for longer clips. The file has ceil(duration × fps) frames — for an exact count use frames instead. Frame n shows time n / fps, so the last frame shows (frames − 1) / fps, one frame before duration, and a keyframe at exactly t = duration is never drawn (a loop does not repeat its first frame): to end ON a pose, key it one frame early or hold it and export a frame longer. Static formats ignore this. If you set play_timeline to N seconds, pass the same N here.',
        },
        outputPath: {
          type: 'string',
          minLength: 1,
          description: 'Relative filename or subpath inside the export folder (e.g. "output.mp4"). Moves the exported file there cleanly instead of keeping an auto-timestamped filename.',
        },
        contactSheet: {
          oneOf: [{ type: 'boolean' }, { type: 'string', minLength: 1 }],
          description: 'Video exports (mp4/webm/gif): a 4x2 sheet of 8 frames as one PNG, to check the video with one read (true -> "<stem>_sheet.png", or a filename like "sheet.png"). Drawn from the file when FFmpeg is allowed, otherwise from the scene; contactSheetFrom in the reply says which.',
        },
        contactSheetOnly: {
          type: 'boolean',
          description: 'Skip video encode and render a fast 2x2 4-frame browser preview PNG.',
        },
      },
      // Nothing is required: platform defaults to 'auto', which is the canvas's
      // own size. Requiring it forced every caller to pick a preset, and a
      // preset silently replaces the dimensions they had already chosen.
      required: [],
    },
  },

  {
    name: 'pinepaper_agent_analyze',
    annotations: {
      title: 'Analyze Content',
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
    description: `Analyze canvas content to get export recommendations and content insights.

USE WHEN:
- Need to know what formats work best for current content
- Want to understand content complexity
- Checking if content has animations
- Getting platform recommendations

ANALYSIS INCLUDES:
- hasAnimations: whether anything changes with time (a label tied to a still shape does not)
- animationTypes: Types of animations used
- colorComplexity: simple | gradient | complex
- itemCount: Number of items on canvas
- canvasSize: Current canvas dimensions
- hasRelations: Whether items have relationships
- relationTypes: Types of relations used
- hasGradients: Whether gradients are used
- hasShadows: Whether shadows are used
- hasText: Whether text items exist
- hasImages: Whether raster images exist

RECOMMENDATIONS (best first): platform, format, reason. A film: mp4. A letter or A4 page: pdf. Any other still: png, and svg for plain shapes. A platform is named only when the page has its shape already; else 'auto', which keeps the page.
suggestedPlatforms: the platforms whose shape the page has.`,
    inputSchema: {
      type: 'object',
      properties: {},
    },
  },

  // ---------------------------------------------------------------------------
  // COMPATIBILITY: P5.JS TOOLS
  // ---------------------------------------------------------------------------
  {
    name: 'pinepaper_p5_draw',
    annotations: {
      title: 'p5.js Draw (needs PINEPAPER_ALLOW_CODE)',
      readOnlyHint: false,
      destructiveHint: false,
      idempotentHint: false,
      openWorldHint: false,
    },
    description: `SECURITY SWITCH: needs a server started with PINEPAPER_ALLOW_CODE=1 (off by default; only the person running the server can turn it on). Otherwise it is refused and nothing runs.

Execute p5.js-style drawing code on the PinePaper canvas.

AI assistants can use familiar p5.js syntax - the code is translated to Paper.js automatically.
This is a SUBSET of p5.js functions optimized for static drawings.

AVAILABLE FUNCTIONS:

Shapes:
- circle(x, y, diameter) - Draw a circle (note: uses diameter, not radius)
- ellipse(x, y, width, [height]) - Draw an ellipse
- rect(x, y, width, height, [cornerRadius]) - Draw a rectangle
- line(x1, y1, x2, y2) - Draw a line between two points
- triangle(x1, y1, x2, y2, x3, y3) - Draw a triangle
- quad(x1, y1, x2, y2, x3, y3, x4, y4) - Draw a quadrilateral
- arc(x, y, width, height, startAngle, stopAngle) - Draw an arc (angles in radians)
- point(x, y) - Draw a single point

Style:
- fill(r, g, b) or fill(gray) or fill('#hex') - Set fill color for subsequent shapes
- noFill() - Disable fill for subsequent shapes
- stroke(r, g, b) or stroke('#hex') - Set stroke color
- noStroke() - Disable stroke
- strokeWeight(weight) - Set stroke width in pixels
- background(r, g, b) or background('#hex') - Set canvas background color

Math:
- random(min, max) or random(max) - Random number in range
- map(value, start1, stop1, start2, stop2) - Re-map a number from one range to another
- constrain(value, min, max) - Limit a value to a range
- dist(x1, y1, x2, y2) - Calculate distance between two points
- lerp(start, stop, amount) - Linear interpolation between two values
- radians(degrees) - Convert degrees to radians
- degrees(radians) - Convert radians to degrees

Canvas Properties:
- width - Canvas width in pixels
- height - Canvas height in pixels

Mode Functions:
- rectMode(CENTER|CORNER) - Set rectangle positioning mode
- ellipseMode(CENTER|CORNER) - Set ellipse positioning mode

Constants:
- PI, TWO_PI, HALF_PI, QUARTER_PI - Math constants
- CENTER, CORNER - Mode constants

NOT SUPPORTED (use native PinePaper tools instead):
- setup()/draw() animation loop - Use pinepaper_animate or pinepaper_add_relation
- noise() - Perlin noise not available
- text() - Use pinepaper_create_item with type: 'text'
- loadImage()/image() - Use pinepaper_import_svg
- push()/pop()/translate()/rotate()/scale() - Use pinepaper_modify_item
- beginShape()/vertex()/endShape() - Use pinepaper_create_item with type: 'path'

USAGE:
- Code runs directly - NO setup() or draw() wrapper needed
- Items created are automatically registered with PinePaper's ItemRegistry
- All items are selectable, animatable, and exportable
- State (fill, stroke) persists between calls within the same code block

EXAMPLE - Random Circles:
\`\`\`
background(30);
noStroke();
for (let i = 0; i < 20; i++) {
  fill(random(255), random(255), random(255));
  circle(random(width), random(height), random(20, 80));
}
\`\`\`

EXAMPLE - Gradient Grid:
\`\`\`
background(20);
noStroke();
const cols = 10;
const rows = 10;
const cellW = width / cols;
const cellH = height / rows;
for (let i = 0; i < cols; i++) {
  for (let j = 0; j < rows; j++) {
    const r = map(i, 0, cols, 50, 255);
    const b = map(j, 0, rows, 50, 255);
    fill(r, 100, b);
    rect(i * cellW, j * cellH, cellW - 2, cellH - 2);
  }
}
\`\`\`

EXAMPLE - Concentric Circles:
\`\`\`
background(240);
noFill();
strokeWeight(2);
const centerX = width / 2;
const centerY = height / 2;
for (let i = 10; i > 0; i--) {
  stroke(map(i, 0, 10, 0, 200), 50, map(i, 0, 10, 200, 50));
  circle(centerX, centerY, i * 50);
}
\`\`\``,
    inputSchema: {
      type: 'object',
      properties: {
        code: {
          type: 'string',
          description: 'p5.js-style drawing code to execute',
        },
      },
      required: ['code'],
    },
  },

  // ---------------------------------------------------------------------------
  // ESCAPE HATCH: PAPER.JS DIRECT ACCESS TOOLS
  // ---------------------------------------------------------------------------
  {
    name: 'pinepaper_register_item',
    annotations: {
      title: 'Register Item',
      readOnlyHint: false,
      destructiveHint: false,
      idempotentHint: false,
      openWorldHint: false,
    },
    description: `Register a Paper.js item created externally. This allows items created via custom code or imported Paper.js JSON to be tracked in the registry for use with relations, animations, and other tools.

USE WHEN:
- Registering items created via pinepaper_execute_custom_code
- Importing Paper.js items from external sources
- Integrating programmatically created graphics
- Adding custom items to the registry for relation tracking

EXAMPLES:
- Register custom item: {itemJson: ["Path", {...}], itemType: "custom-shape"}
- With properties: {itemJson: ["Group", {...}], itemType: "logo", properties: {source: "external"}}`,
    inputSchema: {
      type: 'object',
      properties: {
        itemJson: {
          anyOf: [{ type: 'array', items: {} }, { type: 'string' }, { type: 'object' }],
          description: 'What item.exportJSON() gave: its text, or the list in it, such as ["Path", {"segments": [[0,0],[80,0],[40,60]], "closed": true, "fillColor": [0.1,0.6,0.2]}]',
        },
        itemType: {
          type: 'string',
          description: 'Type name for registry (e.g., "custom-shape", "logo")',
        },
        properties: {
          type: 'object',
          description: 'Custom properties to store with the item',
        },
      },
      required: ['itemJson', 'itemType'],
    },
  },

  // ---------------------------------------------------------------------------
  // ONTOLOGY TOOLS (Design Knowledge Graph)
  // ---------------------------------------------------------------------------
  {
    name: 'pinepaper_get_canvas_ontology',
    annotations: {
      title: 'Get Canvas Ontology',
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
    description: `Capture the REGISTERED canvas as compact pp: ontology triples + a structured item summary.

It reads the item registry, so it inherits the same blind spot as pinepaper_get_items: a generator may register some, all or none of what it paints — drawSunsetScene 6 of 27 objects, drawPattern none of 15 — so a scene built by a generator is described partially or not at all. That is deliberate (memory per path), not a gap to work around.

USE THIS instead of pinepaper_get_items when you need to REASON about composition (what's on the canvas, how items relate, what's animated). Typical scenes shrink 3-10× compared to a raw item dump while preserving relations, animations, effects, masks, and collage styling.

OUTPUT (a snapshot of the studio's canvas state):
- canvasWidth, canvasHeight, canvasPreset
- itemCount, itemTypes ([unique]), hasAnimations, relationCount
- items: capped item summaries with positions, colors, group structure, collage metadata, keyframes, effects, deformations
- triples: a TripleLanguage-serialized pp: triple block (compact tokenized form). Read this for structural reasoning.
- viewport (when includeViewport: true): zoom + center + hasCameraAnimation flag

OPTIONS:
- maxItems (default 50): cap on item summaries. Larger scenes are truncated, not paginated — pinepaper_query_ontology and pinepaper_get_items remain available for full enumeration.
- maxChildren (default 10): cap on per-group child summaries.
- includeViewport (default false): include zoom/pan/camera-animation flag.

NOTE: Requires a studio build with the canvas ontology export. Returns { success: false, error } with a clear hint when running against an older build.`,
    inputSchema: {
      type: 'object',
      properties: {
        maxItems: { type: 'number', description: 'Cap on item summaries (default 50, max 500).' },
        maxChildren: { type: 'number', description: 'Cap on per-group child summaries (default 10, max 50).' },
        includeViewport: { type: 'boolean', description: 'Include zoom/pan/camera-animation state (default false).' },
      },
    },
  },

  {
    name: 'pinepaper_analyze_design',
    annotations: {
      title: 'Analyze Design',
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
    description: `The open scene, or a template definition, as a design graph: what is in it and how its parts are related.

Extracts a typed graph with pp: namespace nodes, edges, patterns, math functions, semantic metadata, and a structural fingerprint. Also produces a JSON-LD export.

INPUT: nothing, to read the open scene; or definition: { id, name, category, data: { items: [...], relations: [...] } }.
The jsonLd in the reply holds every item's shape, colours, text, place and keyframes: pinepaper_instantiate_ontology { doc: jsonLd } builds the same scene from it.

RETURNS: Graph analysis including node/edge type counts, detected patterns (orbitalComposition, staggeredReveal, maskReveal, etc.), math functions used, semantic inference (mood, intent, audience, contentType), and JSON-LD.

USE WHEN:
- Understanding the structural composition of a design
- Comparing design complexity before/after changes
- Generating metadata for design catalogs`,
    inputSchema: {
      type: 'object',
      properties: {
        definition: {
          type: 'object',
          description: 'Leave out to read the open scene. Or a template or scene definition object',
        },
      },
    },
  },
  {
    name: 'pinepaper_validate_design',
    annotations: {
      title: 'Validate Design',
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
    description: `Validate the open scene (send nothing), or validate and score a template definition, against the PinePaper ontology.

Three-phase analysis:
1. Schema validation — checks required fields, known item/relation types, keyframe structure, semantic vocabulary compliance
2. Quality scoring, for a definition only (an open scene has no description, tags or moods to score) — rates across 6 dimensions: completeness (0.17), animationDesign (0.22, left out when nothing moves), semanticRichness (0.17), compositionUse (0.12), structuralDepth (0.17), relationalDensity (0.15)
3. Semantic diagnostics — the studio's OntologyValidator (the same "one validator, two surfaces" library the Cloud pre-render gate runs), executed Node-side over the definition: dangling relation targets and unknown item/relation types (with nearest-id suggestions), duplicate edges, relation cycles, and keyframe order/easing issues. Returns { ok, diagnostics:[{code, severity, message, target, fix}], validatorVersion } under "diagnostics".

Quality tiers: basic (<0.4), fair (0.4-0.6), good (0.6-0.8), excellent (>=0.8)

DEFINITION SHAPE, when you send one (a template document; id, name, category and data are REQUIRED, the rest optional; items and relations sit under data):
{ id, name, category, dimensions?: { width, height }, duration? (s), description?, tags?: [..], semantics?: {..},
  data: {
    items: [{ id, type ('circle', 'text' …), x?, y? | position?: [x, y], content?, animationType?, keyframes?: [{ time, properties: {..}, easing? }], mask?: { type } }],
    relations: [{ type ('orbits' …), source | from, target | to, params? }],
    backgroundGenerator?, backgroundGeneratorParams?
  } }

USE WHEN:
- Checking a template for structural issues before publishing
- Comparing quality scores between template variants
- Validating that all item/relation types are in the vocabulary
- Catching dangling references / cycles in a definition before it runs (use pinepaper_validate_scene for the LIVE canvas equivalent)`,
    inputSchema: {
      type: 'object',
      properties: {
        definition: {
          type: 'object',
          description: 'Template or scene definition object to validate',
        },
      },
    },
  },

  {
    name: 'pinepaper_validate',
    annotations: {
      title: 'Validate Scene/Op',
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
    description: `Semantically validate the LIVE scene (or a proposed mutation before you apply it) and get back STRUCTURED diagnostics — not just pass/fail.

Distinct from pinepaper_validate_design (which scores a template *definition* object). This runs against the live canvas and checks references, relation types, params, and reference cycles, returning:
  { ok, diagnostics: [{ code, severity, message, target?, context?, fix? }] }

Codes: TARGET_NOT_FOUND / SOURCE_NOT_FOUND (with a nearest-id "did you mean?" fix), UNKNOWN_RELATION, UNKNOWN_ITEM_TYPE, PARAM_TYPE, PARAM_ENUM / PARAM_RANGE (with a replace/clamp fix), RELATION_CYCLE (with the cycle path), DUPLICATE_RELATION. severity is error|warning|hint; ok is false only when an error is present. Advisory — it never mutates; fix.apply is a proposed op you may run.

USE WHEN:
- Before adding a relation, to confirm the target exists and the edge won't create a cycle (mode:'op')
- After building a scene, to lint references/types/params (mode:'scene')
- To recover from a failed op with an actionable suggestion instead of guessing

mode:'scene' (default) audits the whole canvas. mode:'op' validates a single proposed mutation passed in 'op'.`,
    inputSchema: {
      type: 'object',
      properties: {
        mode: {
          type: 'string',
          enum: ['scene', 'op'],
          description: "'scene' audits the whole live canvas (default); 'op' validates a proposed mutation before applying it",
        },
        op: {
          type: 'object',
          description: "Required when mode='op'. The proposed mutation: { kind:'addRelation'|'create'|'modify', from?, to?, relation?, params?, type?, id?, changes? }",
          properties: {
            kind: { type: 'string', enum: ['addRelation', 'create', 'modify'] },
            from: { type: 'string', description: 'Source item id (addRelation)' },
            to: { type: 'string', description: 'Target item id (addRelation)' },
            relation: { type: 'string', description: 'Relation type (addRelation)' },
            params: { type: 'object', description: 'Relation params (addRelation)' },
            type: { type: 'string', description: 'Item type (create)' },
            id: { type: 'string', description: 'Item id (modify)' },
            changes: { type: 'object', description: 'Property changes (modify)' },
          },
          required: ['kind'],
        },
      },
    },
  },

  {
    name: 'pinepaper_design_proof',
    annotations: {
      title: 'Design Proof (a measured proof as a graph node)',
      readOnlyHint: false,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
    description: `Record what a build PROVED, as a node others can query: "this design was built by this route, on these builds, at this cost, and it held (or did not)". A proof is a pp:DesignProof node in JSON-LD. It is knowledge about a design, not a drawing: nothing is put on the canvas, and it works in every execution mode.

USE WHEN: you have just built and measured something worth not re-deriving — a diagram type made natively, a technique that needed custom code, a route that turned out infeasible — or before building, to see whether it has been proved already.

ACTIONS:
- schema: the node's fields, its edges and an example. Read it before writing a proof.
- validate: { proof } → every problem by name, or the node as it would be stored (pp: keys, references as { "@id" }, an @id made from the content when none is given). Nothing is written.
- record: { proof } → validates, then writes one .jsonld file under proofs/ in the export folder and returns filePath and sha256. The same proof recorded twice is one file. A proof is not edited: a different proof under an @id already recorded is refused; record the new measurement and name the old one in supersedes.
- list: { filter?: { verdict, route, exercises (a tool name), subject (text), current (true: leave out superseded proofs) } } → the recorded proofs, each with its builds and cost.

THE NODE: @type "pp:DesignProof"; subject; route (native | custom-js | relations | mixed); verdict (feasible | feasible-with-gaps | infeasible); engineBuild { serverVersion, studioBuildId } — the studio build is studioBuild in any export reply. Optional: technique, sceneSpec and artifact (a path or URL, or { "@id", sha256 }), cost { wireBytes, tokens, toolCalls, wallMs }, measuredAt, notes.
EDGES, each one reference or a list: exercises (what it used: "tool:<name>" is checked against this server), verifies and refutes (claims), exhibits (findings), supersedes (an earlier proof of the same design), instanceOf (the pattern).

THE STORE IS LOCAL: the files are in this machine's export folder. Sharing a proof means sending its file on; this tool does not publish it anywhere.`,
    inputSchema: {
      type: 'object',
      properties: {
        action: { type: 'string', enum: ['schema', 'validate', 'record', 'list'] },
        proof: { type: 'object', additionalProperties: true, description: 'validate, record: the pp:DesignProof node. Keys with or without the pp: prefix.' },
        filter: {
          type: 'object',
          description: 'list: which proofs.',
          properties: {
            verdict: { type: 'string', enum: ['feasible', 'feasible-with-gaps', 'infeasible'] },
            route: { type: 'string', enum: ['native', 'custom-js', 'relations', 'mixed'] },
            exercises: { type: 'string', description: 'A tool name, or a "tool:<name>" reference.' },
            subject: { type: 'string', description: 'Text the subject contains.' },
            current: { type: 'boolean', description: 'true: leave out proofs that another proof supersedes.' },
          },
        },
      },
      required: ['action'],
    },
  },
  {
    name: 'pinepaper_query_ontology',
    annotations: {
      title: 'Query Ontology',
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
    description: `Query the PinePaper design knowledge graph — explore types, properties, edges, hierarchy, and patterns.

USE WHEN:
- Discovering available item types, relation types, or generators
- Checking what properties a type supports and which are animatable
- Navigating the type hierarchy (parent/child relationships)
- Understanding how types relate to each other

QUERIES (16):
What was made before:
- designs: films, pictures and saved projects made on this computer, newest first. search: words to find in their name, the words they show, their parts, fonts, brand or colours ("bakery", "green", "#2f855a"). Each gives its file, size, words, colours and fonts.

For a drawing:
- drawing_functions: what a pinepaper_draw drawing can call for things that are hard to get right (a maze, a word search, a walking person, words on a curve), each with how to call it. search: words for one. A film's record names those it uses, so designs finds "maze" too.

Listing:
- list_types: All item types (category: shape, text, container, diagram… = a kind they belong to; includeAbstract)
- list_edges: All relation/edge types (filter by category)
- list_generators: every generator the engine can run — the built-ins AND the registry, merged and awaited, asked of the open studio. A generator you registered at runtime DOES appear. A custom draw function passed to execute_generator does not, because it was never registered; that is the one gap. If the registry chunk has not finished loading the result says partial: true and names the retry rather than presenting the built-ins as the whole set, and an older studio that cannot merge the registry answers with the built-ins under that same flag.
- list_effects: All visual effect types
- list_patterns: All detected design patterns
- list_math_functions: All math functions used in animations (filter by category)

Hierarchy:
- type_hierarchy: Ancestry chain for a ppType (e.g. pp:Circle → pp:CanvasShape → pp:CanvasElement)
- type_children: Direct subtypes of a ppType
- is_subtype: Check if typeA is a subtype of typeB

Properties:
- type_properties: All properties for a ppType (inherited + direct)
- animatable_properties: Only animatable properties for a ppType

Lookup:
- node_type: Map an itemType string (e.g. "circle") to its pp: type
- edge_type: Map a relationName string (e.g. "orbits") to its pp: edge
- edge_info: Full metadata for an edge type`,
    inputSchema: {
      type: 'object',
      properties: {
        query: {
          type: 'string',
          enum: [
            'list_types', 'list_edges', 'list_generators', 'list_effects',
            'list_patterns', 'list_math_functions',
            'type_hierarchy', 'type_children', 'type_properties', 'animatable_properties',
            'is_subtype', 'edge_info', 'node_type', 'edge_type', 'designs', 'drawing_functions',
          ],
          description: 'Query type',
        },
        search: { type: 'string', description: 'Words to find — for designs and drawing_functions' },
        ppType: { type: 'string', description: 'A type, "pp:Circle" or "circle" — for hierarchy/property queries' },
        itemType: { type: 'string', description: 'PinePaper item type string (e.g. "circle") — for node_type lookup' },
        relationName: { type: 'string', description: 'Relation name (e.g. "orbits") — for edge_type/edge_info lookup' },
        typeA: { type: 'string', description: 'First type for is_subtype check' },
        typeB: { type: 'string', description: 'Second type (ancestor) for is_subtype check' },
        category: { type: 'string', description: 'Filter by category for list queries' },
        includeAbstract: { type: 'boolean', description: 'Include abstract types in list_types (default: false)' },
      },
      required: ['query'],
    },
  },

  // ---------------------------------------------------------------------------
  // ON-DEMAND TOOL GUIDE (RLM-inspired — query detailed docs in minimal mode)
  // ---------------------------------------------------------------------------
  {
    name: 'pinepaper_tool_guide',
    annotations: {
      title: 'Tool Guide',
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
    description: `Get detailed guidance for PinePaper tools on demand.

USE WHEN: You need full parameter docs, examples, or workflow guidance — especially in minimal verbosity mode where tool descriptions are short summaries.

PREFER RESOURCES WHERE POSSIBLE: The full AI Agent Guide is also available via the MCP resources API at pinepaper://docs/agent-guide — clients that support resources should pull it that way rather than calling this tool. Per-domain references live at pinepaper://docs/{getting-started,draw,custom-paths,relations,map-tools,diagrams,masks,generators,effects-and-filters,fonts}. Use this tool when the client doesn't support resources or when you want a specific tool's verbose description.

THE AGENT LANE: for a scene built from shapes, text, keyframes and relations and exported to a file, an eight-tool lane carries the whole contract in its descriptions (no guide, no lessons file), and lists pinepaper_set_toolkit to load more onto it: start the server with PINEPAPER_TOOLKIT=lane, or pinepaper_set_toolkit {toolkit: "lane"}.

THE STARTER: toolkit "starter" is the lane's first five tools, the fewest that make a first scene: the batch (create, with relations as ops), keyframes, patterns, export and lint. Events, starting over and custom relations need the lane.

MODES:
- No args → returns the full AI Agent Guide (same content as pinepaper://docs/agent-guide)
- tool: "pinepaper_agent_batch_execute" → returns that tool's full verbose description
- category: "animation" → returns all tools in that category with full descriptions

CATEGORIES: ${Object.keys(TOOL_TAGS).join(', ')}`,
    inputSchema: {
      type: 'object',
      properties: {
        tool: {
          type: 'string',
          description: 'Tool name, with or without pinepaper_ (e.g. "agent_batch_execute")',
        },
        category: {
          type: 'string',
          description: 'Category/tag name to list all tools with descriptions (e.g., "animation", "map")',
        },
      },
    },
  },

  // ---------------------------------------------------------------------------
  // RUNTIME TOOLKIT SWITCHING
  // ---------------------------------------------------------------------------
  {
    name: 'pinepaper_set_toolkit',
    annotations: {
      title: 'Set Toolkit',
      readOnlyHint: false,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
    description: `Load more tools, or switch the toolkit profile and/or verbosity, at runtime. The tools/list updates immediately.

A session starts on DRAW (one tool that films a drawing). The MINIMAL tools (the agent workflow, browser, canvas, export and the guide) build editable scenes. Everything else loads on demand:
- load: ["sound"] adds the tools an everyday word stands for (sound, captions, chart, diagram, map, brand, lottie, 3d); a group's name or a tool's own name works too. Loaded tools stay for the session, and the tools they name come with them.
- Groups: ${Object.keys(TOOL_TAGS).join(', ')}.

USE WHEN:
- You need the craft tools, create/modify/animate and the query tools → load: ["core"] (or toolkit: 'core')
- You need a tool that is not listed (maps, diagrams, fonts, physics, ontology…) → load its group or its name
- You want everything at once → toolkit: 'full' (or 'agent', which leaves out three diagnostics)
- You want more/less detail in tool descriptions → switch verbosity

PROFILES:
- core: the craft tools and what they name, the agent workflow, canvas and query
- full: Every tool, no filtering
- agent: Every tool except the diagnostics (get_performance_metrics, diagnostic_report) and register_item
- diagram: Diagram/flowchart tools
- map: Map/choropleth tools
- font: Font creation tools
- draw: one drawing tool and this one, for a video drawn in plain canvas code — default
- minimal: the agent workflow, browser, canvas, export and the guide, for editable scenes, stills, SVG and PDF
- starter: the lane's first five tools (batch_execute, keyframe_animate, pattern, agent_export, lint_scene), for a first scene
- lane: the agent lane — eight tools (batch_execute, keyframe_animate, pattern, agent_export, lint_scene, event, clear_canvas, register_custom_relation) whose descriptions carry everything needed to build and export a shape/text/keyframe scene, plus this tool with load alone, to add a tool group or a skill's tools on top.

VERBOSITY:
- verbose: Full descriptions
- compact: Shorter descriptions for 13 largest tools — default
- minimal: 1-line summaries (use pinepaper_tool_guide for details)`,
    inputSchema: {
      type: 'object',
      properties: {
        toolkit: {
          type: 'string',
          description: 'Toolkit profile: draw (default), minimal, core, full, agent, diagram, map, font, lane, edit, starter',
          enum: ['core', 'full', 'agent', 'diagram', 'map', 'font', 'minimal', 'lane', 'edit', 'starter', 'draw'],
        },
        load: {
          type: 'array',
          items: { type: 'string' },
          description: `Tool groups or tool names to add to the list for this session. Groups: ${Object.keys(TOOL_TAGS).join(', ')}.`,
        },
        verbosity: {
          type: 'string',
          description: 'Description verbosity: verbose, compact, minimal',
          enum: ['verbose', 'compact', 'minimal'],
        },
      },
    },
  },

  // ---------------------------------------------------------------------------
  // DATA VISUALIZATION (CHARTS)
  // ---------------------------------------------------------------------------
  {
    name: 'pinepaper_create_chart',
    annotations: {
      title: 'Create Chart',
      readOnlyHint: false,
      destructiveHint: true,
      idempotentHint: false,
      openWorldHint: false,
    },
    description: `Create and manage data visualizations on the canvas.

ACTIONS:
- create: Create a chart. Params: chartType, data (array of objects), options
- update: New rows, and options if you like. Params: chartId, data, options. Size and place stay as made
- reconfigure: Change options, keep the rows. Params: chartId, options
- remove: Delete a chart. Params: chartId

CHART TYPES: bar, line, scatter, area

DATA FORMAT: Array of objects, e.g. [{category: "A", value: 10}, {category: "B", value: 20}]. Every row needs a plain number; a row without one is refused by name, not drawn as zero. A loss goes below a zero line. Names (months, teams) stand in the order of the rows; numbers for x (years) at their true distance.

OPTIONS (vary by chart type):
- Common: title, width, height, x, y, colors, axisColor, labelColor, labelFontSize, bgColor, showValues (false leaves out the figures at the marks)
- animation: { type, duration } plays once: bars grow; line and area 'progressive' (draws itself) or 'wave'; scatter 'entrance' or 'pulse'
  With none of x, y, width and height a chart fills the page (80% of its width, up to 65% of its height). With any of them it is 400 x 300 where no width or height is given: two charts side by side need both.
  x / y are the chart's CENTRE (measured: x 1000, y 300 at 800x600 reads back as bounds [600, -25, 800, 625]) — pass the centre of the rect you want it in, not its top-left.
- Bar: barWidth, barGap, xLabel, yLabel
    orient: 'horizontal' flips bars to grow rightward from a left Y-axis — best for long category names
    labelArrangement: 'auto'|'horizontal'|'slanted'|'vertical'|'truncate'|'wrap'
      auto      — smart: measures widest label and picks horizontal → slanted (−45°) → vertical (−90°) by slot width
      slanted   — force −45° rotation
      vertical  — force −90° rotation
      truncate  — ellipsis when label exceeds slot (uses ctx.measureText; override char cap with labelTruncateMaxChars)
      wrap      — over two lines, broken at a space
    Names that would be cut are broken at their spaces, written smaller (down to 11 px, unless labelFontSize is given) and given more room; one that still is cut is named in nameWarning.
- Line: lineColor, lineWidth, xLabel, yLabel
- Scatter: dotColor, dotRadius
- Area: fillColor, lineColor, lineWidth

Data field mapping: use xField/yField in options to specify which data keys to use for axes.`,
    inputSchema: {
      type: 'object',
      properties: {
        action: {
          type: 'string',
          enum: ['create', 'update', 'reconfigure', 'remove'],
          description: 'Chart action',
        },
        chartType: {
          type: 'string',
          enum: ['bar', 'line', 'scatter', 'area'],
          description: 'Chart type (for create)',
        },
        chartId: { type: 'string', description: 'Chart ID (for update/reconfigure/remove)' },
        data: {
          type: 'array',
          items: { type: 'object' },
          description: 'Data array of objects (for create/update)',
        },
        options: {
          type: 'object',
          description: 'Chart options (colors, title, dimensions, field mapping, animation)',
        },
      },
      required: ['action'],
    },
  },

  // ---------------------------------------------------------------------------
  // MAGIC SYSTEM
  // ---------------------------------------------------------------------------
  {
    name: 'pinepaper_magic',
    annotations: {
      title: 'Magic',
      readOnlyHint: false,
      destructiveHint: false,
      idempotentHint: false,
      openWorldHint: false,
    },
    description: `Ontology-aware auto-animation and style remixing.

ACTIONS:
- animate: Apply mood-driven animations, effects, and deformations. Params: mood, selectionOnly
- remix: Non-destructive style cycling (colors, fonts, shadows). Params: selectionOnly

MOODS: calm, professional, energetic, dramatic, whimsical

The magic system analyzes canvas content via the design graph, selects type-appropriate treatments (animations for shapes, collage for text, filters for images), and tracks provenance.`,
    inputSchema: {
      type: 'object',
      properties: {
        action: {
          type: 'string',
          enum: ['animate', 'remix'],
          description: 'Magic action',
        },
        mood: {
          type: 'string',
          enum: ['calm', 'professional', 'energetic', 'dramatic', 'whimsical'],
          description: 'Energy/mood for animation selection',
        },
        selectionOnly: { type: 'boolean', description: 'Only affect selected items (default: false)' },
      },
      required: ['action'],
    },
  },

  // ---------------------------------------------------------------------------
  // PHYSICS (RIGID BODY SIMULATION)
  // ---------------------------------------------------------------------------
  {
    name: 'pinepaper_physics',
    annotations: {
      title: 'Physics',
      readOnlyHint: false,
      destructiveHint: true,
      idempotentHint: false,
      openWorldHint: false,
    },
    description: `Rigid body physics simulation (Box2D/Planck.js).

ACTIONS:
- init: Start physics world. Params: gravity ({x, y}, default {x:0, y:980})
- add_body: Register item as physics body. Params: itemId, bodyType (dynamic; static stands; kinematic follows its item, so animate the item), mass (1, whatever its size), friction, restitution, fixedRotation, shape (auto|circle|rect)
- remove_body: Remove from physics. Params: itemId
A push (the next three) is given at the START of the film, every time it is exported.
- apply_force: One short push, in px/s². Params: itemId, force ({x, y})
- apply_impulse: Instant velocity change. Params: itemId, impulse ({x, y})
- set_velocity: Set the speed of a dynamic body, px/s. Params: itemId, velocity ({x, y})
- get_state: Get body position/velocity/rotation. Params: itemId
- create_ground: Static floor; things rest on y. Params: y, width
- create_joint: Connect two bodies. Params: itemId, targetItemId, jointType (revolute|distance|weld|prismatic), jointParams`,
    inputSchema: {
      type: 'object',
      properties: {
        action: {
          type: 'string',
          enum: ['init', 'add_body', 'remove_body', 'apply_force', 'apply_impulse', 'set_velocity', 'get_state', 'create_ground', 'create_joint'],
          description: 'Physics action',
        },
        itemId: { type: 'string', description: 'Target item ID' },
        gravity: {
          type: 'object',
          properties: { x: { type: 'number' }, y: { type: 'number' } },
          description: 'Gravity vector (for init)',
        },
        bodyType: {
          type: 'string',
          enum: ['static', 'dynamic', 'kinematic'],
          description: 'Physics body type',
        },
        mass: { type: 'number', description: 'Body mass (default: 1)' },
        friction: { type: 'number', description: 'Surface friction (default: 0.3)' },
        restitution: { type: 'number', description: 'Bounciness 0-1 (default: 0.3)' },
        fixedRotation: { type: 'boolean', description: 'Prevent rotation' },
        shape: { type: 'string', enum: ['auto', 'circle', 'rect'], description: 'Collision shape (default: auto)' },
        force: {
          type: 'object',
          properties: { x: { type: 'number' }, y: { type: 'number' } },
          description: 'Force vector in px/s²',
        },
        impulse: {
          type: 'object',
          properties: { x: { type: 'number' }, y: { type: 'number' } },
          description: 'Impulse vector',
        },
        velocity: {
          type: 'object',
          properties: { x: { type: 'number' }, y: { type: 'number' } },
          description: 'Velocity vector',
        },
        y: { type: 'number', description: 'Ground Y position' },
        width: { type: 'number', description: 'Ground width' },
        targetItemId: { type: 'string', description: 'Second item for joint' },
        jointType: {
          type: 'string',
          enum: ['revolute', 'distance', 'weld', 'prismatic'],
          description: 'Joint type',
        },
        jointParams: {
          type: 'object',
          description: 'Joint-specific parameters (anchor, enableMotor, motorSpeed, etc.)',
        },
      },
      required: ['action'],
    },
  },

  // ---------------------------------------------------------------------------
  // MEASUREMENT SYSTEM
  // ---------------------------------------------------------------------------
  {
    name: 'pinepaper_measurement',
    annotations: {
      title: 'Measurement',
      readOnlyHint: false,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
    description: `Rulers, grid overlay, snap-to-grid, and dimension readout.

ACTIONS:
- set_rulers: Show/hide rulers. Params: enabled (bool)
- set_grid: Show/hide unit grid. Params: enabled (bool)
- get_dimensions: Get item bounds. Params: itemId → returns {x, y, width, height, rotation}
- set_snap: Enable/disable snapping a DRAG or RESIZE in the studio to the unit grid (only while the grid is on). Params: enabled (bool). Items placed by tools are not snapped.`,
    inputSchema: {
      type: 'object',
      properties: {
        action: {
          type: 'string',
          enum: ['set_rulers', 'set_grid', 'get_dimensions', 'set_snap'],
          description: 'Measurement action',
        },
        enabled: { type: 'boolean', description: 'Enable/disable (for set_rulers, set_grid, set_snap)' },
        itemId: { type: 'string', description: 'Item ID (for get_dimensions)' },
      },
      required: ['action'],
    },
  },

  // ---------------------------------------------------------------------------
  // STITCHCRAFT PROCEDURAL EMBROIDERY & THREAD, SUBDIVISION, UI KIT
  // The cloud's craft tools, shared: schemas vendored from mcp-cloud, local
  // words and behaviour in craft-tools.ts.
  // ---------------------------------------------------------------------------
  {
    name: 'pinepaper_captions',
    annotations: { title: 'Kinetic Captions', readOnlyHint: false, destructiveHint: true, idempotentHint: false, openWorldHint: false },
    description: 'Create, import (SRT/VTT), transcribe, style, place, list, remove, or export kinetic speech-synced caption tracks. Actions: create (segments), from_script (script, aligned offline), import_srt (srt), import_vtt (vtt), transcribe (sourceMediaId), update_style (stylePreset, which brings its own background, backgroundMode, palette), update_placement (placement), update_segment (segments), list, remove, export_srt (itemId, or the newest track). The update actions and remove take itemId (or the track\'s name). placement.mode: auto-avoid, top-safe, bottom-safe, chest-line, shoulder-callout, diagram-docked.',
    inputSchema: {
      type: 'object',
      properties: {
        action: { type: 'string', enum: ['from_script', 'import_srt', 'import_vtt', 'transcribe', 'update_style', 'update_placement', 'update_segment', 'create', 'list', 'remove', 'export_srt'], description: 'Caption track operation.' },
        script: { type: 'string', description: 'from_script: spoken text script to align offline into a caption track.' },
        srt: { type: 'string', description: 'import_srt: SRT subtitle file contents.' },
        vtt: { type: 'string', description: 'import_vtt: WebVTT subtitle file contents.' },
        itemId: { type: 'string', description: 'Target caption track item ID (for update/remove/export_srt).' },
        sourceMediaId: { type: 'string', description: 'transcribe: canvas video/audio item or registry ID.' },
        duration: { type: 'number', description: 'Optional clip duration in seconds.' },
        stylePreset: { type: 'string', enum: ['editorial-sticker', 'highlighter-swipe', 'adaptive-glass', 'editorial-paper', 'mixed-emphasis', 'slot-roll'], description: 'Caption style preset.' },
        backgroundMode: { type: 'string', enum: ['none', 'highlighter-swipe', 'adaptive-glass', 'paper-strip', 'offset-badge'], description: 'What is behind the words.' },
        palette: { anyOf: [{ type: 'string', enum: [...CAPTION_PALETTE_NAMES] }, { type: 'object' }], description: 'Colours by name, or your own: { text, stroke, highlightBg, highlightText, shadow }. The reply says where the studio keeps its own instead (editorial-paper on its paper, words over a video or beside a speaker).' },
        placement: { type: 'object', description: 'Placement configuration ({ mode, safeInsets, anchorItemId }).' },
        segments: { type: 'array', description: 'Caption track segments array.' },
        name: { type: 'string', description: 'Optional alias/name for the created caption track.' },
      },
      required: ['action'],
    },
  },
  {
    name: 'pinepaper_speaker_stage',
    annotations: { title: 'Speaker Stage Director', readOnlyHint: false, destructiveHint: true, idempotentHint: false, openWorldHint: false },
    description: 'Compose a multi-mask speaker video stage with 8 vector mask shapes, 6 frame styles, 6 procedural backdrops, timed morph cues, and 4 Creative Looks. Actions: create, update, add_cue (start, and what changes of where and how the speaker is shown), remove_cue (cueId), list, remove, enable_depth_behind. All but create and list take itemId.',
    inputSchema: {
      type: 'object',
      properties: {
        action: { type: 'string', enum: ['create', 'update', 'add_cue', 'remove_cue', 'list', 'remove', 'enable_depth_behind'], description: 'Speaker stage operation.' },
        itemId: { type: 'string', description: 'Target speaker stage item ID.' },
        cueId: { type: 'string', description: 'remove_cue: cue ID to remove.' },
        look: { type: 'string', enum: [...STAGE_LOOK_NAMES], description: 'Creative look preset.' },
        mode: { type: 'string', enum: [...STAGE_MODE_NAMES], description: 'Where the speaker is: the whole page, a tall card at the left (workspace-left), a small picture in a place (pip-…), or the top half (split-vertical).' },
        maskShape: { type: 'string', enum: [...STAGE_MASK_NAMES], description: 'Mask shape.' },
        frameStyle: { type: 'string', enum: [...STAGE_FRAME_NAMES], description: 'Frame treatment.' },
        backdrop: { type: 'string', enum: [...STAGE_BACKDROP_NAMES], description: 'Procedural backdrop.' },
        ringColor: { type: 'string', description: 'Frame/ring hex color.' },
        pipScale: { type: 'number', description: 'Size of the small picture, as a part of the shorter side of the page (0.14-0.42).' },
        start: { type: 'number', description: 'add_cue: cue start timestamp in seconds.' },
        speakerItemId: { type: 'string', description: 'create, update: the picture or clip that speaks, by id or name. A photo in a mask comes without it: maskShape is the shape of the frame.' },
        name: { type: 'string', description: 'Optional alias/name for the created stage.' },
      },
      required: ['action'],
    },
  },
  {
    name: 'pinepaper_explainer_prop',
    annotations: { title: 'Explainer Props', readOnlyHint: false, destructiveHint: true, idempotentHint: false, openWorldHint: false },
    description: 'Create, update, list, remove, or clear speech-cued native Paper.js explainer props (note-card, equation-steps, slot-cards, pill-stack, sequence-jumps, table-reveal). Actions: create (type, title, items or headers and rows, start, end), update (itemId), list, remove (itemId), clear (all of them).',
    inputSchema: {
      type: 'object',
      properties: {
        action: { type: 'string', enum: ['create', 'update', 'list', 'remove', 'clear'], description: 'Explainer prop operation.' },
        itemId: { type: 'string', description: 'Target explainer prop item ID.' },
        type: { type: 'string', enum: ['note-card', 'equation-steps', 'slot-cards', 'pill-stack', 'sequence-jumps', 'table-reveal'], description: 'Explainer prop visual type.' },
        title: { type: 'string', description: 'Short heading displayed on the prop.' },
        items: { type: 'array', items: { type: 'string' }, description: 'Bullet/step/pill strings for list-based prop types.' },
        headers: { type: 'array', items: { type: 'string' }, description: 'table-reveal: column header labels.' },
        rows: { type: 'array', items: { type: 'array', items: { type: 'string' } }, description: 'table-reveal: data rows.' },
        start: { type: 'number', description: 'Start time in seconds.' },
        end: { type: 'number', description: 'End time in seconds.' },
        accentColor: { type: 'string', description: 'Accent hex color.' },
        zone: { type: 'string', description: 'Canvas placement zone.' },
        name: { type: 'string', description: 'Optional alias/name for the created prop.' },
      },
      required: ['action'],
    },
  },
  {
    name: 'pinepaper_auto_direct_captions',
    annotations: { title: 'Auto-Direct Captions Scene', readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
    description: 'Automatically direct active captions into a matched Speaker Stage look and speech-cued Explainer Props in a single undoable snapshot.',
    inputSchema: {
      type: 'object',
      properties: {
        look: { type: 'string', enum: [...STAGE_LOOK_NAMES], description: 'Creative look preset.' },
        maxProps: { type: 'number', description: 'Maximum number of explainer props to generate (1-8).' },
        accentColor: { type: 'string', description: 'Optional accent hex color override.' },
        replaceExisting: { type: 'boolean', description: 'Replace existing explainer props before placing new ones.' },
      },
    },
  },

  ...craftToolDefinitions(),
];

// Every tool that renders or exports from the studio page (and pinepaper_interchange's export actions) takes allowStaleBuild (stale-build-guard.ts).
for (const tool of PINEPAPER_TOOLS) {
  if (!GUARDED_TOOLS.has(tool.name)) continue;
  const schema = tool.inputSchema as { properties?: Record<string, unknown> };
  schema.properties = { ...(schema.properties ?? {}), allowStaleBuild: ALLOW_STALE_BUILD_PROPERTY };
}

/**
 * Get a tool definition by name
 */
export function getToolByName(name: string): Tool | undefined {
  return PINEPAPER_TOOLS.find((t) => t.name === name);
}

/**
 * Get all tool names
 */
export function getToolNames(): string[] {
  return PINEPAPER_TOOLS.map((t) => t.name);
}

/**
 * Get tools with localized descriptions from i18n manager
 * Tool descriptions remain in English for AI, but names can be localized for UI
 */
export function getLocalizedTools(i18n: I18nManager): Tool[] {
  return PINEPAPER_TOOLS.map((tool) => ({
    ...tool,
    // Tool descriptions intentionally kept in English for AI understanding
    // The i18n manager provides translated tool names for UI purposes
    description: i18n.getToolDescription(tool.name) || tool.description,
  }));
}

/**
 * Tool description verbosity level.
 * - 'verbose': Full descriptions (~42K tokens for full toolkit)
 * - 'compact': Trimmed descriptions for the 13 largest tools (~37K tokens)
 * - 'minimal': 1-line summaries for all tools (~22K tokens). Use pinepaper_tool_guide for details.
 */
export type ToolVerbosity = 'verbose' | 'compact' | 'minimal';

const MAX_COMPACT_SCHEMA_DESC = 36;
const COMPACT_UNIT_WORD = /\b(?:degrees?|radians?|seconds?|ms|milliseconds?|px|pixels?|percent)\b|%|\b0(?:\.0)?\s*(?:-|–|to)\s*1\b/i;

function trimCompactSchemaDesc(text: string, max = MAX_COMPACT_SCHEMA_DESC): string {
  if (text.length <= max) return text;
  for (const sep of ['. ', ' — ', '; ']) {
    const idx = text.indexOf(sep);
    if (idx >= 16 && idx <= max) {
      return text.slice(0, idx + (sep === '. ' ? 1 : 0)).trim();
    }
  }
  const cut = text.slice(0, max - 1);
  const space = cut.lastIndexOf(' ');
  return (space > 20 ? cut.slice(0, space) : cut).trim() + '…';
}

function compactSchemaNode(node: unknown, mode: 'compact' | 'minimal', depth = 0): unknown {
  if (Array.isArray(node)) return node.map((item) => compactSchemaNode(item, mode, depth));
  if (!node || typeof node !== 'object') return node;
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(node as Record<string, unknown>)) {
    if (k === 'description' && typeof v === 'string') {
      if (mode === 'minimal') continue;
      // A unit or range is the part of a description a model cannot guess: an angle in RADIANS where the rest
      // take degrees, a duration in seconds, a 0-1 amount. Such a description is kept, whole when a cut would lose it.
      const unit = COMPACT_UNIT_WORD.test(v);
      if (depth > 2 && !unit) continue;
      let trimmed = trimCompactSchemaDesc(v);
      if (unit && !COMPACT_UNIT_WORD.test(trimmed)) {
        const longer = trimCompactSchemaDesc(v, 72);
        trimmed = COMPACT_UNIT_WORD.test(longer) ? longer : v;
      }
      out[k] = trimmed;
    } else {
      out[k] = compactSchemaNode(v, mode, depth + 1);
    }
  }
  return out;
}

/**
 * Fallback description for tools in `'compact'` mode that lack a dedicated entry
 * in `COMPACT_DESCRIPTIONS`: reuse their 1-line `MINIMAL_DESCRIPTIONS` summary
 * (instead of leaking multi-KB verbose prose) and append any undocumented `action`
 * enum names so `compact` mode remains self-describing without full docs.
 */
function buildCompactFallbackDescription(tool: Tool): string {
  const base = MINIMAL_DESCRIPTIONS[tool.name] ?? tool.description;
  const actions = (tool.inputSchema?.properties as Record<string, { enum?: string[] }> | undefined)?.action?.enum;
  if (!Array.isArray(actions) || actions.length === 0) return base;
  const missing = actions.filter((a) => !new RegExp(`\\b${a}\\b`).test(base));
  return missing.length > 0 ? `${base} Actions: ${missing.join(', ')}.` : base;
}

const verbosityToolsCache = new Map<ToolVerbosity, Tool[]>();

/**
 * Get tools with the specified verbosity level.
 * Compact mode swaps in curated compact descriptions (falling back to concise
 * minimal summaries + action enums rather than full verbose docs) and trims
 * oversized nested schema prose (full docs remain available via pinepaper_tool_guide).
 * Minimal mode swaps in 1-line summaries and strips nested property descriptions.
 */
export function getToolsForVerbosity(verbosity: ToolVerbosity): Tool[] {
  if (verbosity === 'verbose') return PINEPAPER_TOOLS;
  const cached = verbosityToolsCache.get(verbosity);
  if (cached) return cached;

  const isMinimal = verbosity === 'minimal';
  const mode = isMinimal ? 'minimal' : 'compact';
  const built = PINEPAPER_TOOLS.map((tool) => {
    const description = isMinimal
      ? (MINIMAL_DESCRIPTIONS[tool.name] ?? tool.description)
      : (COMPACT_DESCRIPTIONS[tool.name] ?? buildCompactFallbackDescription(tool));
    return {
      ...tool,
      description,
      inputSchema: compactSchemaNode(tool.inputSchema, mode) as Tool['inputSchema'],
    };
  }) as Tool[];
  verbosityToolsCache.set(verbosity, built);
  return built;
}
