/**
 * Compact tool descriptions for reduced context usage.
 *
 * Activated via PINEPAPER_VERBOSITY=compact env var.
 * Each description says ONLY what the tool does in 1-2 sentences.
 * Workflow instructions belong in pinepaper_tool_guide, not here.
 *
 * Vocabulary enumerations are derived from the ontology + Zod schemas so the
 * lists below never drift from what the server actually validates.
 */

import { ItemTypeSchema, RelationTypeSchema, GeneratorNameSchema, AgentExportFormatSchema, AgentBatchOperationTypeSchema, SceneAnimationSchema } from '../types/schemas.js';
import { DIAGRAM_SHAPE_MAP } from '../ontology/vocabulary.js';
import { COMPOSABLE_STYLE_COUNT } from '../design/design-systems.js';

const ITEM_TYPES = ItemTypeSchema.options.join(', ');
const RELATION_TYPES = RelationTypeSchema.options.join(', ');
const DIAGRAM_SHAPES = Object.keys(DIAGRAM_SHAPE_MAP).join(', ');
const GENERATORS = GeneratorNameSchema.options.join(', ');

export const COMPACT_DESCRIPTIONS: Record<string, string> = {

  // -------------------------------------------------------------------------
  // Minimal toolkit tools
  // -------------------------------------------------------------------------
  pinepaper_set_background_color: `Set the canvas background color. Pass a hex color string (e.g. "#0f172a").`,

  pinepaper_set_canvas_size: `Set canvas dimensions: width+height, or a studio preset key alone — instagram-post (1080x1080), instagram-story / tiktok (1080x1920), youtube-thumbnail (1280x720), full-hd-1080p (1920x1080), twitter-post (1200x675). Platform names (instagram, youtube) are not preset keys; an unknown key is refused with the list.`,

  pinepaper_get_canvas_size: `Get current canvas width and height.`,

  pinepaper_clear_canvas: `Remove all items from the canvas. Item ids start again at item_1.`,

  pinepaper_refresh_page: `Reload the PinePaper browser page for a clean start.`,

  pinepaper_browser_connect: `Connect to PinePaper Studio. Pass headless: false to show the browser window.`,

  pinepaper_browser_disconnect: `Disconnect from the browser.`,

  pinepaper_browser_screenshot: `Take a screenshot of the current canvas. time: the second to show; without it, whatever second a moving page has reached.`,

  pinepaper_browser_status: `Check browser connection status.`,

  pinepaper_agent_start_job: `CALL THIS when the user asks to create any animation, video, graphic, or visual content. Do NOT create standalone HTML pages, React apps, or use frontend design skills — PinePaper tools ARE the implementation. If tools fail, report the error — never fall back to HTML pages.

Pass description for creative direction and canvasPreset for platform sizing. WORKFLOW: start_job → batch_execute (ONE call) → end_job → export.`,

  pinepaper_agent_end_job: `Finish the current job and get a screenshot. Show it to the user.`,

  pinepaper_agent_reset: `Quick canvas reset. Faster than refresh_page.`,

  pinepaper_agent_analyze: `Analyze what's on the canvas and get export recommendations.`,

  pinepaper_tool_guide: `Get detailed docs for any tool or category. Call with no args for the full workflow guide. For a scripted build of shapes, text, keyframes and relations exported to a file, PINEPAPER_TOOLKIT=lane serves a seven-tool agent lane whose descriptions carry the whole contract.`,

  pinepaper_set_toolkit: `Add tools: {load:["sound"]} takes an everyday word (sound, captions, chart, diagram, map, brand, lottie, 3d), a group or a tool's name. Or switch sets: draw (default: films a drawing), minimal (editable scenes, stills, SVG, PDF), core, agent, diagram, map, font, full, lane (the eight-tool agent lane), starter (its first five). Verbosity: compact (default), minimal (verbose deprecated -> compact).`,

  // -------------------------------------------------------------------------
  // batch_execute
  // -------------------------------------------------------------------------
  pinepaper_agent_batch_execute: `Execute multiple operations in a single call — canvas setup, items, animations, effects, playback. Call ONCE per pipeline — calling twice doubles all items. This is the GLUE: a styled scene, a character, a story or a crafted title has its own tool (styled_scene, character, story, text_style), called first; shapes over a generator backdrop is the stock look.

OPERATION TYPES (${AgentBatchOperationTypeSchema.options.length}): ${AgentBatchOperationTypeSchema.options.join(', ')}. Pass operations or operationsFile (relative path inside cwd/export dir, never /tmp). create takes position {x, y} or [x, y]. For repeated elements or moving particles use create_many (shared properties + items [x,y] or [x,y,vx,vy] + duration). For multi-item choreography use timeline (GSAP-shaped tweens {to, vars, from, duration, at, stagger, ease, repeat, yoyo} compiled onto keyframes).

VARIABLE REFERENCES: "$0", "$1" etc. reference the items this batch makes, in op order: create and group ops (plus each create_many item) are numbered, nothing else. properties.id on a create chooses the item's id.`,

  // -------------------------------------------------------------------------
  // create_item
  // -------------------------------------------------------------------------
  pinepaper_create_item: `Create a text, shape, or graphic on the canvas. Returns an itemId for later reference; properties.id chooses it ("sun"), so replays address the same ids. A closed shape with a strokeColor and no fill is an outline.

ITEM TYPES: ${ITEM_TYPES}.
STYLING: gradients (color object with stops), shadows, blend modes, opacity. See inputSchema for properties.`,

  // -------------------------------------------------------------------------
  // p5_draw
  // -------------------------------------------------------------------------
  pinepaper_p5_draw: `Draw on canvas using p5.js-style code (circle, rect, line, fill, etc.). Code is translated to Paper.js automatically.

AVAILABLE: circle, ellipse, rect, line, triangle, quad, arc, point, fill, noFill, stroke, noStroke, strokeWeight, background, random, map, constrain, dist, lerp, radians, degrees, width, height, PI, TWO_PI, HALF_PI.
NOT SUPPORTED: setup()/draw() loop, noise(), text(), loadImage(), transforms, beginShape()/vertex().`,

  // -------------------------------------------------------------------------
  // create_scene
  // -------------------------------------------------------------------------
  pinepaper_create_scene: `Create a complete scene with items, relations, and animations in one call. Define items with name references, then use those names in relations and animations.

Item types: ${ITEM_TYPES}.
Relations: ${RELATION_TYPES}.
Animations: ${SceneAnimationSchema.shape.type.options.join(', ')}.`,

  // -------------------------------------------------------------------------
  // execute_generator
  // -------------------------------------------------------------------------
  pinepaper_execute_generator: `Run a procedural background generator (sunburst, bokeh, gradient mesh, PineMath plots, etc.).

GENERATORS (${GeneratorNameSchema.options.length}): ${GENERATORS}.`,

  // -------------------------------------------------------------------------
  // get_performance_metrics
  // -------------------------------------------------------------------------
  pinepaper_get_performance_metrics: `Get execution timing and performance data. Formats: summary, detailed, csv.`,

  // -------------------------------------------------------------------------
  // add_relation
  // -------------------------------------------------------------------------
  pinepaper_add_relation: `Add a behavior relation between two items (orbits, follows, attached_to, etc.). Relations are compositional — an item can have multiple.

RELATION TYPES: ${RELATION_TYPES}. A name registered with pinepaper_register_custom_relation this session is accepted too.
UNITS: orbits speed is revolutions per second (0.5 = one turn every 2 s); angles are degrees.`,

  // -------------------------------------------------------------------------
  // create_diagram_shape
  // -------------------------------------------------------------------------
  pinepaper_create_diagram_shape: `Create a diagram shape (process, decision, terminal, etc.) for flowcharts and UML.

SHAPE TYPES: ${DIAGRAM_SHAPES}.`,

  // -------------------------------------------------------------------------
  // search_assets
  // -------------------------------------------------------------------------
  pinepaper_search_assets: `Search for free SVG icons and illustrations from open repositories (Iconify, Font Awesome). The result's sources says how each repository answered (ok | timeout | error); one that is down does not hold up the others, and a search that names one repository fails if it is down.`,

  // -------------------------------------------------------------------------
  // connect
  // -------------------------------------------------------------------------
  pinepaper_connect: `Draw a connector/arrow between two diagram shapes. Routing: orthogonal, direct, curved. Supports labels; flow: true runs dashes toward the target. Use the connectorId the result returns (a requested id may not be honoured). Style: lineColor, lineWidth, lineStyle (strokeColor / strokeWidth accepted).`,

  // -------------------------------------------------------------------------
  // auto_layout
  // -------------------------------------------------------------------------
  pinepaper_auto_layout: `Arrange diagram items using a layout algorithm (hierarchical, force-directed, tree, radial, grid).`,

  // -------------------------------------------------------------------------
  // import_asset
  // -------------------------------------------------------------------------
  pinepaper_import_asset: `Import an SVG asset from search results or URL onto the canvas. Returns an itemId for modifications.`,

  // -------------------------------------------------------------------------
  // export_store
  // -------------------------------------------------------------------------
  pinepaper_export_store: `Recover or manage held and background exports. Actions: list (check held/background exports before re-rendering) | save (write held exportId to file) | release (drop permanently) | status (poll background exportId) | result (fetch completed export) | cancel (abort running export).`,

  // -------------------------------------------------------------------------
  // agent_export
  // -------------------------------------------------------------------------
  pinepaper_agent_export: `Export video, stills, animation, ads, captions or audio. Formats: ${AgentExportFormatSchema.options.join(', ')}. Quality: draft, standard, high — compression, and a default frame rate (15/30/60) that fps overrides. Video size control is scale 0.1-1, not a bitrate; scale 0.5 + quality draft is the fast preview. Framing: canvas (default) or camera (camera_animates viewport — video formats only). background: true answers an exportId at once (one export at a time); read it with pinepaper_export_store status/result/cancel.`,

  // -------------------------------------------------------------------------
  // design_system
  // -------------------------------------------------------------------------
  pinepaper_design_system: `Licensed design systems (Material 3, Carbon, Polaris, Fluent 2, USWDS, GOV.UK…) as W3C DTCG tokens, plus ${COMPOSABLE_STYLE_COUNT} aesthetic styles that compose a scene. list_systems | get_system | list_easings (named curves with licence + authored provenance) | list_motion (the curves plus the duration scale) | list_styles | compose (draw:false returns the scene as data; compose sets the canvas to the size it laid out for, and says so).`,

  // -------------------------------------------------------------------------
  // stick / story
  // -------------------------------------------------------------------------
  pinepaper_stick: `The vendored stick-figure kit. figure: pose, walk, travel, prop, garment, hair, expressions over time. set: kind room (floor + wall) | tabletop (object, surfaceY) | chair (facing) | table | counter | door | shelf (items) | window. Distinct from pinepaper_character, which places a figure from the design graph by concept.`,
  pinepaper_story: `Prose becomes a scene. distill (beats only, draws nothing), from_text (distill + assemble), apply_spec, plan_book.`,

  // -------------------------------------------------------------------------
  // interchange
  // -------------------------------------------------------------------------
  pinepaper_interchange: `Interchange formats the platform exporter does not cover: export_lottie, export_dotlottie, import_lottie, export_glb (needs perspective objects), export_bvh (needs a rig, skeletonId), export_png_sequence (pass duration and fps). Exports are written to a FILE; the result gives filePath. import_lottie takes the Lottie JSON itself (object or string), not a URL or path, and returns itemId.`,

  // -------------------------------------------------------------------------
  // sound
  // -------------------------------------------------------------------------
  pinepaper_sound: `Synthesis. Catalogues: list_instruments|list_percussion|list_sfx. Play: play_tone|play_chord|play_percussion|play_sfx|play_spec|play_from_text. Read: chord_frequencies|from_text|timbre_from_path. Canvas: create places a sound ({visual: {inPicture: true}} draws its wave in exports too); sequence {cues: [{t, spec | preset + note}]} places a whole bed in one call; set_placement {itemId, placement: {startTime, duration}}; remove {itemId}; stop_all. timbre_from_path reads any drawn path back as harmonic content. Define: define_instrument {name, partials} | define_percussion / define_sfx {name, partials or noise}. render_soundtrack writes every placed sound to a WAV file. play_tone takes note ('A4'), not hz; a play with no voice fails.`,

  // -------------------------------------------------------------------------
  // motion
  // -------------------------------------------------------------------------
  pinepaper_motion: `The generators' motion engine for any group. list → the engine's catalogue. apply → a GROUP motion (driftX, driftY, swayX, swayY, rotate, pulse, wave, bounce) moves the target as one; a FIELD motion (ripple, breathe, undulate) sweeps a crest through its children from an origin, with a waveform.`,

  // -------------------------------------------------------------------------
  // path
  // -------------------------------------------------------------------------
  pinepaper_path: `Destructive path ops: boolean (unite|subtract|intersect|exclude|divide — CONSUMES its operands), simplify, outline_stroke (a stroked line becomes a filled shape), toggle_closed, pattern (concentric|radial|grid|extrude), get_geometry, set_locked, unlock_all. Results name the item as itemId.`,

};
