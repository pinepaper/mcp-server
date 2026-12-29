/**
 * Minimal tool descriptions for maximum context savings.
 *
 * Activated via PINEPAPER_VERBOSITY=minimal env var.
 * Each tool gets a single-line summary (~40-100 chars).
 * Full descriptions available on-demand via pinepaper_tool_guide.
 *
 * Vocabulary enumerations (item/relation/shape/generator types) are derived
 * from the ontology + Zod schemas at module load, so the descriptions here
 * stay in sync with what the server actually validates.
 */

import { ItemTypeSchema, RelationTypeSchema } from '../types/schemas.js';
import { DIAGRAM_SHAPE_MAP } from '../ontology/vocabulary.js';
import { STYLED_SCENE_STYLES } from './engine-lists.js';
import { COMPOSABLE_STYLE_COUNT } from '../design/design-systems.js';

/** Joins a vocabulary list; truncates to `maxShown` with a pointer to the ontology query tool. */
function shortList(items: readonly string[], maxShown: number): string {
  if (items.length <= maxShown) return items.join('|');
  return `${items.slice(0, maxShown).join('|')}…(${items.length} total via pinepaper_query_ontology)`;
}

// TRUNCATED ON PURPOSE, AND IT HIDES NOTHING. Listing all 28 blows the
// minimal tier's 200-char budget. getToolsForVerbosity swaps DESCRIPTIONS only
// — inputSchema is identical at every tier — so the complete itemType enum is
// served to a minimal client regardless, and the pointer says where to look.
const ITEM_TYPES = shortList(ItemTypeSchema.options, 8);
const RELATION_TYPES = shortList(RelationTypeSchema.options, 8);
const DIAGRAM_SHAPES = shortList(Object.keys(DIAGRAM_SHAPE_MAP), 12);

export const MINIMAL_DESCRIPTIONS: Record<string, string> = {
  // --- Canvas ---
  pinepaper_set_background_color: 'Set background. color: hex string (e.g. "#0f172a").',
  pinepaper_set_canvas_size: 'Set canvas size. width+height OR preset: instagram|youtube|tiktok|twitter|a4|letter.',
  pinepaper_get_canvas_size: 'Get current canvas width and height.',
  pinepaper_clear_canvas: 'Remove all items from canvas.',
  pinepaper_refresh_page: 'Reload the PinePaper browser page.',

  // --- Item CRUD ---
  pinepaper_create_item: `Create item. itemType: ${ITEM_TYPES} (all in the itemType enum). position: {x,y}. properties: {color, radius, ...}.`,
  pinepaper_modify_item: 'Modify item. itemId, properties: {color, opacity, x, y, scaleX, scaleY, rotation, ...}. Letter-collage non-destructive: palette, collageStyle, bgColor, textColor.',
  pinepaper_delete_item: 'Remove item by itemId.',
  pinepaper_create_glossy_sphere: 'Create a 3D-looking glossy sphere with lighting.',
  pinepaper_create_diagonal_stripes: 'Create a diagonal stripe pattern.',
  pinepaper_import_motion_capture: "Import a BVH clip as a new skeleton, or retarget it onto an existing rig (skeletonId) so proportions stay and only motion comes from the capture.",
  pinepaper_video_to_animation: "Copy a person's movement from a video (uploaded with pinepaper_media) or pose landmarks onto a rigged character as pose keys; faithful unless style is given.",
  pinepaper_import_svg: "Import SVG markup or a URL. source:'figma' normalises Figma Copy-as-SVG first (root fill=none makes everything invisible; missing viewBox; global ids like clip0 collide across imports).",
  pinepaper_import_mermaid: 'Import a Mermaid diagram (flowchart|graph|stateDiagram|sequenceDiagram|erDiagram|classDiagram). mermaidText, autoLayout, clearExisting.',
  pinepaper_import_image: 'Import a raster image (PNG/JPG/WebP) onto the canvas.',
  pinepaper_search_assets: 'Search SVG icons (Iconify, Font Awesome); sources says which answered.',
  pinepaper_import_asset: 'Place a search result asset onto the canvas.',
  pinepaper_batch_create: 'Create multiple items in one call with single history save.',
  pinepaper_batch_modify: 'Modify multiple items in one call with single history save.',
  pinepaper_create_grid: 'Create a grid of lines on canvas.',
  pinepaper_geometry: 'Exact geometry construction (polygon vertices, intersections, circumcircle, tangents); optionally creates an item from the result. {operation, args, createAs?}',
  pinepaper_equation_path: 'Path item from a math equation (deterministic). kind: function|parametric|fourier|preset (spiral/rose/lissajous/astroid/heart/spirograph). {expr|xExpr/yExpr|harmonics|preset, min, max, samples}',
  pinepaper_event: "Event channel: create {name}→eventId, pulse {eventId}; react with on_event_* relations. Rules and state: add_contraption, set_variable, get_variable, bind_text…",
  pinepaper_construction_sequence: 'Reveal a figure step by step on the timeline (build/play/clear/list). {action, steps?, stepDuration?}',
  pinepaper_group: 'Group a composite object\'s parts into ONE entity, ungroup, or break_apart an imported SVG into movable parts. {action: group|ungroup|break_apart, itemIds?, itemId?, groupName?, groupId?}',
  pinepaper_generate: 'Cloud AI images/video, charged. Plan + estimate the whole timeline first; video lengths from listModels, re-time not crop. {model|useCase, input:{prompt, aspect, n, seconds?}, place?}',
  pinepaper_generate_estimate: 'Free: price a generation (estimate the whole plan before generating), or listModels: true for models, prices, lengths. {model|useCase, input} | {listModels: true}',
  pinepaper_generate_status: 'Collect a generation that outlived its timeout. {jobId, place?}',
  pinepaper_render_batch: 'One creative per data row: apply each row (item changes / template params), then export. Rows do not reset. {rows:[{id?, changes?:{itemId:{…}}, template?}], export:{…agent_export}, estimateOnly?}',
  pinepaper_camera_director: 'Cinematic camera walkthrough from a shot list (auto: one shot per item, or explicit shots). Compiles to one camera_animates track. {action: auto|shots, shots?, order?, establishing?, loop?}',
  pinepaper_detect_objects: 'On-device image detection: DETR 80-class, or queries:[…] open-vocabulary (OWL-ViT). asNodes:true → image-anchored design nodes. {itemId?, threshold?, asNodes?, queries?}',
  pinepaper_extract_object: 'Detect + crop the best-matching object out of an imported image into a new item. {label?, itemId?, x?, y?, threshold?}',
  pinepaper_arrange: 'Change an item\'s z-order (stacking). {itemId, action: front|back|forward|backward}',
  pinepaper_design_system: `DTCG design systems + ${COMPOSABLE_STYLE_COUNT} composable aesthetic styles. {action: list_systems|get_system|list_easings|list_motion|list_styles|compose, systemId, style, title}`,
  pinepaper_stick: 'Stick-figure kit. {action: figure|set, pose, walk, travel, prop, garment, hair, at, scale}',
  pinepaper_story: 'Prose to scene. {action: distill|from_text|apply_spec|plan_book, text, spec, images}',
  pinepaper_interchange: 'Lottie / dotLottie / GLB / BVH / PNG-sequence import and export. action: export_lottie|export_dotlottie|import_lottie|export_glb|export_bvh|export_png_sequence. {options, data, skeletonId}',
  pinepaper_sound: 'Synthesis: tones, chords, percussion, SFX, sound-from-text, and a two-way bridge between a sound and a drawn path. action: list_instruments|play_tone|play_chord|… {note|root|name|text|itemId}',
  pinepaper_motion: 'Generator motion engine for a group. {action: list|apply, itemId|itemIds, motion, speed, intensity, waveform, origin}',
  pinepaper_path: 'Destructive path ops. {action: boolean|simplify|outline_stroke|toggle_closed|pattern|get_geometry|set_locked|unlock_all, itemId|itemIds, op, kind}',
  pinepaper_validate_scene: 'Audit the live canvas (dangling refs, unknown types/props, keyframes, cycles) → structured diagnostics. Optional ops[] to pre-validate proposed mutations.',
  pinepaper_capture_frames: 'Deterministic frames at given times: per-frame hashes, or sheet: one tiled image file + critique rubric. {times?, seed?, sheet?: {every+duration|strip|loopSeam, tileWidth?}}',
  pinepaper_instantiate_ontology: 'Compile a pp: JSON-LD graph (typed nodes + structural edges like on_top_of) into a scene — roots placed, rest positioned by relations. {doc, canvas?, defaultGeometry?} → {itemIds, diagnostics}.',
  pinepaper_lint_scene: 'Read-only relational-density audit of the live scene → {density, suggestions}. Flags coordinate-driven scenes and proposes structural relations for unrelated items already in position. {eps?, cap?}',
  pinepaper_media: "Video/audio + editing. action: upload_video|upload_audio|list|remove|set_playback_rate|set_clip|sequence|set_time_remap|speed_ramp|match_cut|apply_track_matte|stop_live_matte|remove_track_matte|…",
  pinepaper_world3d: "3D world under the canvas: create (forest|snowMountain|field|jungle)|describe (engine schema)|configure|add_actor (live sprites)|set_actor_pose|set_camera|objects|cube_field|animate_mesh_instances|…",
  pinepaper_game: "Game logic: pathfind (A* world-coords waypoints for moves_along_path)|create_tilemap (board data + grid + merged collision rects). Pure data, draws nothing.",
  pinepaper_shatter_image: "Split a raster into a grid of tiles (inert until animated). Group adopts the original id. {itemId, pieces?|rows?+cols?, keepSource?}",
  pinepaper_import_layered_character: "Import decomposer output (layer manifest + images) as role-bound parts; blink works immediately. CHECK rolesWired>0; skipped names images that did not land. {info, images}",
  pinepaper_text_style: "Display text styles + variable fonts. action: apply_style (stacked-layer title, adopts the text id)|set_font_axes (weight/width/slant, animatable)|list_styles|list|cursive|wrap|unwrap|to_collage.",
  pinepaper_text_effect: "Character-level text animations (list for the keys). action: list|apply {itemId, effect}. REPLACES the text with one keyframed item per character (source id dies; keepSource:true to keep it).",
  pinepaper_crop_image: 'One-shot crop of an image item to a canvas-coords rect (clamped; keeps the registry id). {itemId, rect: {x,y,width,height}, aspectRatio?}',
  pinepaper_chroma_key: "One-shot green-screen background removal on an image item (keeps the registry id). Omit threshold/smoothing to auto-estimate. {itemId, color?, threshold?, smoothing?}",
  pinepaper_character: "Place a character from the graph and direct it. {concept, at, height, beats:[{at, channel, until?, value?}]}. The concept declares its channels — blink, say, headTurn, bob.",
  pinepaper_rigging: "Skeletal rigging + animation. action: create_skeleton, add_bone, attach_item, create_ik_chain, save/load/list/interpolate poses, play + stitch_poses, auto_walk|idle|jump, move_root, bake_animation, …",
  pinepaper_design_medium: "What makes the marks. action: list_media|resolve (refuses what it cannot render)|list_stitches|apply_thread|apply_hatch|list_flow_fields|list_hatch_options|apply|sdf_stroke (brush stroke).",

  // --- Relations ---
  pinepaper_add_relation: `Add relation. sourceId, targetId, type: ${RELATION_TYPES}. params: {speed, ...}.`,
  pinepaper_remove_relation: 'Remove relation. sourceId, targetId, type.',
  pinepaper_query_relations: 'Query relations for itemId.',
  pinepaper_register_custom_relation: 'Register a custom relation type with JavaScript update function.',

  // --- Custom code ---
  pinepaper_execute_custom_code: 'Execute arbitrary JavaScript in the PinePaper browser context.',

  // --- Animation ---
  pinepaper_animate: 'Animate item with one or more concurrent loop animations (itemId, animationType or animations[], speed, intensity, delay).',
  pinepaper_keyframe_animate: 'Keyframe animate. itemId, keyframes: [{time, properties:{opacity,scale,x,y,rotation,...}, easing}], duration. Clip window: timeOffset, clipInPoint, clipOutPoint.',
  pinepaper_play_timeline: 'Playback: play|pause|stop|seek|set_time_scale|get_time_scale|get_progress|set_progress|bind_scroll|unbind_scroll|list_scrub_anchors. seek holds until play. rate 0 freezes, <0 reverses.',

  // --- Masks ---
  pinepaper_apply_animated_mask: 'Apply mask. itemId, preset: wipeLeft|wipeRight|iris|irisOut|star|heart|curtainH|curtainV|cinematic|diagonalWipe|revealUp|revealDown.',
  pinepaper_apply_custom_mask: 'Apply a custom mask shape to an item.',
  pinepaper_remove_mask: 'Remove mask from an item.',
  pinepaper_get_mask_types: 'List available mask types.',
  pinepaper_get_mask_animations: 'List available mask animation presets.',

  // --- Animation info ---
  pinepaper_get_animatable_properties: 'List animatable properties for an item type.',
  pinepaper_get_available_easings: 'List available easing functions.',

  // --- Camera ---
  pinepaper_camera_animate: 'Camera keyframes. Per-kf: zoom, focus ([x,y]|id|{item,offset}), pitch, yaw, easing; curved via pathOut/pathIn or pathMode:arc+pivot / custom+path.',
  pinepaper_camera: 'Camera control. action: zoom|pan|move_to|reset|stop|state|fit_view. zoom: direction in|out, level. pan: direction or {x,y}, amount. move_to: {x,y,zoom}. duration default 0.5s.',

  // --- Scenes & Templates ---
  pinepaper_create_scene: 'Create scene. items: [{name, itemType, position, properties}], relations: [{source, target, type}], animations: [{target, type}].',
  pinepaper_manage_scenes: 'Scene CRUD. action: save|load|list|delete|rename|duplicate|reorder|info|export|import. name, sceneId, transition: none|fade|zoom-in|zoom-out.',
  pinepaper_scene_playback: 'Scene chain playback. action: create_chain|play|pause|resume|stop|toggle_loop|jump. sceneIds, defaultDuration (secs), loop.',
  pinepaper_sequence: 'Relative clip timing. action: place|resolve|list_forms. clips:[{duration, position?, label?}]. Forms: "<" ">" "+=1" "-=25%" label. "-=25%"=% of INSERTED clip, "<25%"=% of PREVIOUS.',
  pinepaper_pattern: 'One stored declaration moves many items (no per-item keys). action: create|modify|remove|list|get. id, kind: phase_wave|stagger|ring|orbit, members:{names|ids|tag}, params, window.',
  pinepaper_stagger: 'Delay across items. action: apply|preview|list_origins. itemIds (in order), count, opts:{each|amount, from: start|end|center|edges|random, grid:[r,c], axis, ease, seed}.',
  pinepaper_flip: 'Animate a layout change without describing it. action: record (before the change) | apply (after). itemIds, duration, easing, enter, stagger. Writes keyframes.',
  pinepaper_scene_graph: 'Interactive story/quiz scene graph. action: create|validate. graph: {start, nodes:[{id, prompt?, text?, kind?, answers?, next?, duration?, outcome?}]}, opts: {style?, scoreItemId?, subject?}.',
  pinepaper_apply_template: 'Apply pre-built template (templateId), or list available (listOnly:true). DESTRUCTIVE: replaces canvas.',

  // --- Diagrams ---
  pinepaper_create_diagram_shape: `Create diagram shape. shapeType: ${DIAGRAM_SHAPES}. position: {x,y}. label: string. name.`,
  pinepaper_connect: 'Connect items. sourceId, targetId. style: arrow|line. routing: orthogonal|straight|curved.',
  pinepaper_connect_ports: 'Connect specific ports on items.',
  pinepaper_add_ports: 'Add connection ports to an existing item.',
  pinepaper_auto_layout: 'Auto-layout diagrams. algorithm: hierarchical|force|radial|grid. direction: TB|BT|LR|RL.',
  pinepaper_get_diagram_shapes: 'List available diagram shape types.',
  pinepaper_update_connector: 'Update connector style, label, routing or flow.',
  pinepaper_remove_connector: 'Remove a connector.',
  pinepaper_diagram_mode: 'Toggle diagram editing mode. action: activate|deactivate|toggle|setMode.',

  // --- Maps ---
  pinepaper_map: 'Map load. action: load|export_config|import_custom (pan/zoom refuse: move a camera). mapId: world|usa|usaCounties|europe|india|... options.fitBounds: [[west,south],[east,north]] shows one area.',
  pinepaper_map_regions: 'Map region styling/selection. action: highlight|unhighlight|apply_colors|add_marker|add_labels|get_at_point|select|deselect|get_highlighted.',
  pinepaper_map_animation: 'Map region animation. action: animate_regions|animate_wave|stop|get_animated. duration, loop.',
  pinepaper_map_data: 'Map import/export. action: export_csv|import_csv|export_geojson|export_original_geojson|source_info.',
  pinepaper_globe: 'Globe mode + world tour. action: enable|disable|rotate_to|spin|world_tour|stop_tour|pin_item|tour_item. world_tour needs regions or coords.',

  // --- Fonts ---
  pinepaper_font: 'Font Studio. action: show_studio|set_name|create_glyph|create_space|remove_glyph|set_metrics|export|cleanup_path|… (the rest are in the action enum; see pinepaper_tool_guide).',

  // --- Letter Collage ---
  pinepaper_create_letter_collage: 'Create stylized text with per-letter customization (Wordle, magazine, gradient).',
  pinepaper_animate_letter_collage: 'Animate letter collage with staggered effects.',

  // --- Generators ---
  pinepaper_execute_generator: 'Run generator. name: drawBokeh|drawGrid|drawWaves|drawSunburst|drawFunctionPlot|drawSimulation|draw3DSurface|... params: {colors, interactive}.',
  pinepaper_list_generators: 'List available background generators with parameters.',

  // --- Effects & Filters ---
  pinepaper_apply_effect: 'Apply visual effect. effectType: sparkle|blast|smoke|fire|rain|snow|confetti|ripple|glow|electric|bubbles|dust|fireflies|shockwave|trail. params: {color, speed, ...}.',
  pinepaper_add_filter: 'Add SVG filter to canvas (blur, glow, shadow, etc.).',

  // --- Query ---
  pinepaper_get_items: 'Get all items on canvas with positions and properties.',
  pinepaper_get_relation_stats: 'Get relation statistics and counts.',

  // --- Export ---
  pinepaper_export_svg: 'Export canvas as SVG (SMIL/CSS/static, textToPath outlines, or parity audit); for Lottie JSON/.lottie locally use pinepaper_interchange.',
  pinepaper_export_training_data: 'Export instruction/code pairs for LLM training.',
  pinepaper_export_scene: 'Scene summary; full: true saves a restorable project file; projectId saves it in the scene store (first save may ask). {full?, name?, projectId?, description?, listProjects?}',
  pinepaper_look: "Restyle an item / subtree / the scene as a look (8-bit, blueprint, ink sketch…). action: list|describe (fidelity!)|apply {look, target}|remove|get|grid.",
  pinepaper_original_character: 'Original characters from a base (person|robot|cat|bird|blob) + variant. action: bases|describe (read first)|random {base, seed}|create {base, variant, at}.',
  pinepaper_morph_sequence: 'One element through N states, no cuts: {itemId, states:[{at, to | shape}], camera?: true (rides the morphs), sound?: true}.',
  pinepaper_instances: "Thousands to a million similar marks as ONE item (swarm, starfield, rain, crowd). {action: rules|create|modify|describe, count, seed, palette, size, shape, init{layout}, motion{rule}}",
  pinepaper_emitter: "Particles as a saved, deterministic item (cloud-safe). action: create|set {spec: bursts[{t,x,y,count}] | target+rate (trail), shape, palette, speed, gravity…}.",
  pinepaper_render_hook: 'Per-frame drawing saved as source (survives save/load). action: register {id, source "(ctx,t,info)=>{}", layer}|unregister|list.',
  pinepaper_draw: 'A whole film from one drawing: canvas code that paints every frame, run sealed off.',
  pinepaper_choreograph: 'Acting for any item: beats [{at, verb: pop|drop|hop|bounce|roll|fly|peek|shake|squash|enter|exit, to?}] → squash-and-stretch track; sound:true adds SFX on the action.',
  pinepaper_relight: 'Light the 3D world with point/directional lights (post pass; PNG/PDF/MP4/WebM, ~0.4 s per 1080p frame; not saved). action: set|get|clear|list_lights.',
  pinepaper_shader_graph: "Pixel graphs (normals, relight, depth of field, bloom) over an item or 'scene'. action: node_types|validate|create|get|list|remove|apply.",
  pinepaper_styled_scene: `One composition in a built-in style (${STYLED_SCENE_STYLES.join('|')}) as one item; a film without a duration is as long as it. {style, duration, id, spec}`,
  pinepaper_place_on_surface: 'Put a UI onto a screen in a photo (corner-pinned, hand stays in front), baked into the photo. {photoId, sourceId, quad?, slot?}',
  pinepaper_draw_weave: 'Woven cloth as vector threads over the canvas: plain, twill, basket or herringbone. {weave?, warpColor?, weftColor?, density?, bounds?}',
  pinepaper_draw_knots: 'Embroidered knots (french_knot, bullion_roll, knot_anchor) with shadow and highlight, where you place them. {points, knotType?, threadColor?}',
  pinepaper_draw_sashiko: 'Japanese sashiko running-stitch pattern on ground cloth: seigaiha, asanoha, hishi, kaki_no_hana. {pattern?, threadColor?, groundColor?, scale?}',
  pinepaper_draw_subdivision: 'Recursive rectangle composition: mondrian, swiss, bauhaus, minimal. {preset?, seed?, maxDepth?, accentColors?, bounds?}',
  pinepaper_ui_kit: 'Product UI mockups on brand. action: phone_lock_screen (notifications + typing prompt) | notification | prompt_box | toggle | ad_card | calendar_card. {action, brand?}',
  pinepaper_import_scene: 'Restore a scene from a full export file or a stored projectId (replaces the scene); returns counts. {path | projectId, strict?, registerCustomRelations?}',

  // --- Browser ---
  pinepaper_browser_connect: 'Connect to PinePaper Studio browser instance.',
  pinepaper_browser_disconnect: 'Disconnect from browser.',
  pinepaper_equation: 'LaTeX equations, term morphs and ValueTracker math. action: create|morph|create_tracker|animate_tracker|get_tracker|always_redraw.',
  pinepaper_browser_screenshot: 'Take canvas screenshot. time: the second to show. canvasOnly (default) strips UI chrome; fullPage captures the viewport.',
  pinepaper_browser_status: 'Check browser connection status.',

  // --- Performance ---
  pinepaper_get_performance_metrics: 'Get execution timing and performance statistics.',
  pinepaper_diagnostic_report: 'Generate diagnostic report with token budget analysis.',
  pinepaper_report_bug: 'Report a PinePaper bug (authenticated; requires PINEPAPER_API_KEY). {title, description, category?, severity?, stepsToReproduce?}',

  // --- Agent Flow ---
  pinepaper_agent_start_job: 'Start job. clearCanvas: true, canvasPreset: instagram|youtube|tiktok, or canvasSize {width, height}; backgroundColor. Returns canvasSize.',
  pinepaper_agent_end_job: 'End job and get summary with screenshot.',
  pinepaper_agent_reset: 'Quick canvas reset without page refresh.',
  pinepaper_agent_batch_execute: 'Primitive ops in ONE call: canvas, items, keyframes ("$0","$1"), relations, masks, effects, play_timeline (REQUIRED). Styled scenes, characters, titles: their own tools first.',
  pinepaper_agent_export: 'Export video, stills, apng, ads, captions or wav (format enum). platform: instagram|tiktok|youtube|twitter. framing: canvas|camera. scale 0.1-1. background: true→exportId. Fail: export_store list.',
  pinepaper_export_store: 'Recover held exports & poll background exports. action: list|save|release|status|result|cancel (most need exportId).',
  pinepaper_agent_analyze: 'Analyze canvas content for export recommendations.',

  // --- Misc ---
  pinepaper_p5_draw: 'Execute p5.js-style drawing code on canvas.',
  pinepaper_register_item: 'Register an existing Paper.js item in the PinePaper registry.',

  // --- Ontology ---
  pinepaper_get_canvas_ontology: 'Capture live canvas as compact pp: triples + item summary. Prefer over get_items for composition reasoning. maxItems, maxChildren, includeViewport.',
  pinepaper_analyze_design: 'The open scene (send nothing) or a template definition → typed graph, patterns, math functions, semantics, fingerprint, JSON-LD.',
  pinepaper_validate_design: 'Validate + score template definition. 5-dimension quality scoring: completeness, animation, semantics, composition, structure.',
  pinepaper_beat_cuts: 'Cut points on the music (beats/bars), optionally splitting a clip at each. The song is the backbone: cut picture to it. {source|beats, every?: beat|bar|N, range?, clipId?}',
  pinepaper_query_mutations: "A property's keyframe series over time (t, frame, value, easing). {itemId, property?, range?: [from, to]}",
  pinepaper_accessibility_check: 'Text contrast (WCAG 1.4.3 AA) and flashing (2.3.1, >3/sec) check of the live scene; heuristic. {checks?: [contrast, flash], duration?, fps?}',
  pinepaper_validate: "Semantic validation of the live scene/op → structured diagnostics {code, severity, message, fix}. mode:'scene'|'op'. Catches missing targets (+did-you-mean), bad params, cycles.",
  pinepaper_pro_studio: 'Technical pieces. action: kinematics_chart {chart}|pde_panel|handwriting {text}. Pieces return an itemId.',
  pinepaper_design_proof: 'Measured design proof as a pp:DesignProof node; draws nothing. action: schema|validate|record|list. proof: {subject, route, verdict, engineBuild, cost?, exercises?}. schema first.',
  pinepaper_query_ontology: 'Query the design knowledge graph: list_types|list_edges|list_generators|list_effects|type_properties|… or designs {search}: films and projects made here before.',

  // --- Selection, Transform & History ---
  pinepaper_selection: 'Manage selection. action: select|select_all|deselect_all|get|delete_selected. itemIds, mode: replace|add|remove.',
  // The "call this after uploading a video" hint lives in the full and compact
  // tiers; minimal is for token-starved clients and has a hard 200-char cap.
  pinepaper_transform: 'Transform items. action: fit|nudge|flip|reorder. fit: mode contain|cover, scales+centres to the export frame. dx,dy. direction: horizontal|vertical. order: bringToFront|sendToBack|moveUp|moveDown.',
  pinepaper_history: 'Undo/redo. action: undo|redo|get_state.',
  // "Wires relations, not coordinates" earns its place even at this tier: it is
  // what stops a model positioning the images itself and getting a dead layout.
  pinepaper_compose: 'Named collage layout + camera. action: list_patterns (first: fixed slot counts)|apply {pattern, itemIds in slot order}|list_treatments|set_treatment|list_reveals|list_styles. Wires relations.',
  pinepaper_brand_kit: 'Brand colours+fonts by role. action: plan|apply|set|get|clear|from_url|load (kit.md/.json/DESIGN.md)|save. kit: {name, colors:{primary,…,text?}, fonts?, motion?, radius?}.',
  pinepaper_component: 'Components: define|list|instantiate|set_override|set_props|sync|update_from_instance|detach. {itemIds?, componentId?, instanceId?, props?, variant?, slots?, componentKey?, overrides?}',
  pinepaper_artboard: 'Resize the artboard and control reflow. action: list_presets|set|set_constraints. {preset? | width+height, itemId?, horizontal?, vertical?}',
  pinepaper_comment: 'Notes pinned to an item, a point and/or a time. action: add|list|resolve|delete. add needs text + at least one anchor. {text?, itemId?, x?, y?, time?, id?}',
  pinepaper_provenance: 'Where an item came from, what depends on it. action: get|lineage|dependents|record. {itemId, kind?, sourceRef?}',
  pinepaper_audio_beats: 'Beat detection + bake to keyframes. action: analyze {source} | animate_to_beat {itemId, source|beats[], grid?, property?, base?, accent?, decay?}.',
  pinepaper_stock_media: 'License-verified stock media via official JSON APIs. action: search|download|credits. type: image|video|audio|sfx. commercial default true; writes .media/ledger.json + CREDITS.md.',
  pinepaper_template_params: 'Templates with typed inputs. action: get {templateId} (discover params) | apply {templateId, params}. Values are coerced + range-checked.',
  pinepaper_scene_diff: 'What changed between two scene states. action: history {indexA,indexB}|version {versionId}. Use it to verify a batch produced the scene you intended.',

  // --- Image Processing ---
  pinepaper_image_filter: 'Image filters (GPU set + watercolor/painterly for photos). action: apply|chain|analyze_palette|recolor_palette. itemId, filterName, params, filters[].',
  pinepaper_lasso: 'Lasso selection. action: activate|apply|cut. itemId.',
  pinepaper_cutout_style: 'Style cutouts. action: apply|list. itemId, preset, options.',

  // --- Composition & View ---
  pinepaper_precomp: 'Nested compositions. action: create|add|remove. itemIds, name, precompId, itemId.',
  pinepaper_background: 'Background. action: set|clear|get. mode: color|pattern|generator.',

  // --- Canvas Query ---
  pinepaper_query: 'Canvas queries. action: get_by_id|hit_test|is_empty. itemId, x, y, tolerance.',
  pinepaper_query_capabilities: 'Query and recommend capabilities across text styles, text effects, generators, deforms, and relations. action: list|choose|coverage|find|catalogue|studio. kind, mood, subject, seed, key, warm.',

  // --- Deformation, Sprite Sheets, Interaction ---
  pinepaper_deform: 'Vertex deformation. action: apply|trigger|remove. itemId, preset: fold|squeeze|squash|twist|ripple|wave|breathe|wobble..., phase, amplitude.',
  pinepaper_pen_figure: "A pen draws a mathematical figure (Lorenz, Lissajous, Hilbert…), ink appearing behind it. action: create|list. figure, box?, duration?, delay?, loop?, pen?, strokeColor?, penColor?, strokeWidth?",
  pinepaper_hand_drawn: 'Hand-drawn line: sketchy (rough jitter) or reveal (stroke draws on). itemId, style: sketchy|reveal; roughness, bowing, seed, duration. wobble/stop_motion refused: use pinepaper_design_medium ink.',
  pinepaper_sprite_sheet: 'Sprite sheets. action: generate|play|export. skeletonId, spriteSheetId, poses, animations, format.',
  pinepaper_interaction: 'Behaviors on a LIVE page (never in a film: use add_relation there). action: add_behavior|remove_behavior|trigger_action|get_state. behaviorType: repel|attract|follow|orbit|slingshot.',

  // --- Widget Export ---
  pinepaper_export_widget: 'Export scene as pp:PinePaper ontology JSON. download, filename, includeInteractions, minify.',
  pinepaper_export_widget_html: 'Export scene as self-contained HTML with tree-shaken runtime. title, download.',

  // --- Data Visualization, Magic, Physics, Measurement ---
  pinepaper_create_chart: 'Charts. action: create|update|reconfigure|remove. chartType: bar|line|scatter|area. data, options, chartId. Bar opts: orient:"horizontal", labelArrangement: auto|slanted|vertical|truncate|wrap.',
  pinepaper_magic: 'Auto-animation. action: animate|remix. mood: calm|professional|energetic|dramatic|whimsical. selectionOnly.',
  pinepaper_physics: 'Rigid body sim. action: init|add_body|remove_body|apply_force|apply_impulse|set_velocity|get_state|create_ground|create_joint. gravity, bodyType, mass, friction.',
  pinepaper_measurement: 'Rulers/grid. action: set_rulers|set_grid|get_dimensions|set_snap. enabled, itemId.',

  pinepaper_captions: 'Kinetic caption tracks. action: from_script|import_srt|import_vtt|transcribe|update_style|update_placement|update_segment|create|list|remove|export_srt.',
  pinepaper_speaker_stage: 'Multi-mask speaker video stage. action: create|update|add_cue|remove_cue|list|remove|enable_depth_behind. look, mode, maskShape, frameStyle, backdrop.',
  pinepaper_explainer_prop: 'Speech-cued explainer props. action: create|update|list|remove|clear. type: note-card|equation-steps|slot-cards|pill-stack|sequence-jumps|table-reveal.',
  pinepaper_auto_direct_captions: 'Auto-direct active captions into a matched Speaker Stage look and Explainer Props in one undo snapshot.',

  // --- Guide & runtime config ---
  pinepaper_tool_guide: 'Get detailed guidance for any tool, category, or the full AI Agent Guide. An eight-tool agent lane for scripted builds: PINEPAPER_TOOLKIT=lane.',
  pinepaper_set_toolkit: 'Switch toolkit (draw default|minimal|core|full|agent|diagram|map|font|lane) or load: ["core"] / a group and/or verbosity (compact|minimal; verbose deprecated).',
};
