/**
 * Built-in Agent Skills catalog exposed over MCP (`io.modelcontextprotocol/skills`)
 * and standard MCP `resources/list` + `resources/read` (`skill://<name>/SKILL.md`).
 */
import { createHash } from 'node:crypto';
import type { SkillDescriptor } from '../mcp/types.js';

export interface SkillFile {
  path: string;
  mimeType: string;
  content: string;
  sha256: string;
  byteSize: number;
}

export interface SkillBundle {
  descriptor: SkillDescriptor;
  content: string;
  files: SkillFile[];
}

export interface SkillResourceDescriptor {
  uri: string;
  name: string;
  description: string;
  mimeType: string;
  size: number;
}

interface SkillDefinition {
  name: string;
  description: string;
  compatibility: string;
  version: string;
  bodyLines: string[];
}

function buildSkillMarkdown(def: SkillDefinition): string {
  const frontmatter = [
    '---',
    `name: ${def.name}`,
    `description: ${JSON.stringify(def.description)}`,
    `compatibility: ${JSON.stringify(def.compatibility)}`,
    'metadata:',
    `  version: ${JSON.stringify(def.version)}`,
    '  author: "PinePaper Studio"',
    '  license: "MIT"',
    '---',
    '',
  ];
  return [...frontmatter, ...def.bodyLines, ''].join('\n');
}

const SKILL_DEFINITIONS: SkillDefinition[] = [
  {
    name: 'pinepaper-cinema-export',
    description: 'Studio-grade cinema & broadcast workflow: layered atmospheric scenes, camera drift, 10-bit HEVC pipeline, pre-flight motion checks, and deterministic delivery.',
    compatibility: 'PinePaper MCP >=1.7.0 (browser execution required for rendering)',
    version: '1.0.0',
    bodyLines: [
      '# PinePaper Cinema Export',
      '',
      '## When to use',
      '- Delivering broadcast MP4, WebM alpha, APNG, HTML5 ads, or SRT/VTT/SCC captions.',
      '- Eliminating dark-gradient banding with `RGBA16F -> yuv420p10le -> x265-10bit` BT.709.',
      '',
      '## Studio Workflow & Art Direction',
      '1. Load tools via `pinepaper_set_toolkit` (`toolkit: "lane"`, `load: ["pinepaper_styled_scene", "pinepaper_camera_animate", "pinepaper_lint_scene", "pinepaper_capture_frames"]`).',
      '2. Compose with depth: use `pinepaper_styled_scene` (e.g. `watercolor`, `cut`, `ink`) or dark gradient lighting + luminous typography inside `>= 80px` safe margins.',
      '3. Add subtle camera drift (`pinepaper_camera_animate`) or glow/keyframe motion so nothing sits static.',
      '4. Inspect 3-5 frames via `pinepaper_capture_frames` (`allIdentical === false`) and fix clipping with `pinepaper_lint_scene`.',
      '5. Estimate size via `pinepaper_agent_export` (`estimateOnly: true`), then export.',
      '',
      '## Format Selection Rules',
      '- Band-free dark gradients: `format: "mp4"`, `encoder: "x265-10bit"`, `bitDepth: 10`, `colorSpace: "bt709"`.',
      '- Social / web: `format: "mp4"`, `platform: "youtube"` · Transparent sticker: `format: "apng"`, `transparent: true`.',
      '- Seamless loops: match `t = 0` and `t = duration` keyframes; add `task: { ttl: 300000 }` on long renders.',
    ],
  },
  {
    name: 'pinepaper-edm-stage',
    description: 'Music-reactive stage visuals combining procedural energy backdrops, synchronized WebGL emitters, beat-grid camera pulses, and high-contrast live typography.',
    compatibility: 'PinePaper MCP >=1.7.0 (browser execution required for rendering)',
    version: '1.0.0',
    bodyLines: [
      '# PinePaper EDM Stage',
      '',
      '## When to use',
      '- Festival stage backdrops, DJ lyric loops, visualizer reels, and beat-locked particle shows.',
      '',
      '## Studio Workflow & Art Direction',
      '1. Load tools via `pinepaper_set_toolkit` (`toolkit: "lane"`, `load: ["pinepaper_execute_generator", "pinepaper_emitter", "pinepaper_sound", "pinepaper_beat_cuts", "pinepaper_keyframe_animate", "pinepaper_capture_frames"]`).',
      '2. Build a reactive stage base FIRST via `pinepaper_execute_generator` (`drawSunburst`, `drawWaves`, or `drawGrid`) in deep indigo/obsidian tones.',
      '3. Layer `pinepaper_emitter` (spark/ember/radial burst) behind bold stencil/display type (`contrast >= 7:1`) and keep margins `>= 60px`.',
      '4. Drive rhythm with `pinepaper_sound` (synth sequences or BPM cues) + `pinepaper_beat_cuts` camera/scale hits.',
      '5. Render smoothly at 30/60 FPS (`motionBlur: "auto"`), and verify beat motion across frames via `pinepaper_capture_frames`.',
    ],
  },
  {
    name: 'pinepaper-character-choreography',
    description: 'Studio character direction using customizable original characters, design-graph rigs, expressive beats, and scenic backdrops instead of bare primitives.',
    compatibility: 'PinePaper MCP >=1.7.0',
    version: '1.0.0',
    bodyLines: [
      '# PinePaper Character Choreography',
      '',
      '## When to use',
      '- Expressive animated mascots, hero explainers, dialogue beats, and multi-shot character acting.',
      '',
      '## Studio Workflow & Art Direction',
      '1. Load character tools via `pinepaper_set_toolkit` (`toolkit: "lane"`, `load: ["pinepaper_original_character", "pinepaper_character", "pinepaper_choreograph", "pinepaper_styled_scene", "pinepaper_capture_frames"]`).',
      '2. Always set a rich scenic stage FIRST (`pinepaper_styled_scene` or atmospheric sky/ground) — never drop characters onto a flat void.',
      '3. Prefer `pinepaper_original_character` (`action: "describe"` -> `"create"` with look `paper-cutout`/`ink`/`charcoal` & accessories) or `pinepaper_character` (`concept: "pp:Character"` or `"pp:Pigeon"` with dialogue/blink/hop beats). For batch actor rigs use `character_rig` (`preset=human|robot|owl`, `expression=happy|focused|surprised|determined`, `action=wave|talk|pedal|pour|idle`) with curved brows, eyelids/eyelashes, speaking mouth, and 2-segment limbs. For custom vector anatomy/hair/cloth, use smooth cubic-Bezier `pathData` (`C`/`Q`) or `segments`+`smooth:true` (avoid angular triangle polygons), join limbs/cables via shared `group`+`pivot` or `create.attachTo` (`{target,offset,inheritRotation}` -> `attached_to`) so connected parts never drift, and use `shader: "light_cone"` for soft beams.',
      '4. Drive weight, squash-and-stretch, and travel arcs with `pinepaper_choreograph` (`pop`, `hop`, `bounce`, `wave`).',
      '5. Verify mid-action silhouettes and zero caption overlap via `pinepaper_capture_frames`.',
    ],
  },
  {
    name: 'pinepaper-3d-world',
    description: 'Real 3D terrain worlds, atmospheric sky domes, PBR lighting, camera flythroughs, and crisp 2D HUD telemetry overlays in PinePaper World3D.',
    compatibility: 'PinePaper MCP >=1.7.0 (WebGL browser runtime required)',
    version: '1.0.0',
    bodyLines: [
      '# PinePaper 3D World',
      '',
      '## When to use',
      '- Terrain flyovers (`snowMountain`, `forest`, `jungle`), architectural showcases, PBR meshes, and GLB/BVH exports.',
      '',
      '## Studio Workflow & Art Direction',
      '1. Load 3D tools via `pinepaper_set_toolkit` (`toolkit: "lane"`, `load: ["pinepaper_world3d", "pinepaper_interchange", "pinepaper_camera_director", "pinepaper_capture_frames"]`).',
      '2. Initialize a cohesive biome first with `pinepaper_world3d` (`action: "create"`, `spec: "snowMountain" | "forest" | "jungle"`, optional `character: true`) so sky, fog, shadows, and terrain compose together.',
      '3. Add architectural hero geometry (`extrude_path`, `cube_field`, `add_light`) and set PBR look via `set_env_map` + `set_post_fx`.',
      '4. Animate a deliberate orbit/dolly path (`set_camera`, `dolly_camera`, `pan_camera`, or `pinepaper_camera_director`).',
      '5. Layer a clean translucent vector title card (`>= 60px` margin) over the WebGL world and confirm `allIdentical === false` with `pinepaper_capture_frames`.',
    ],
  },
  {
    name: 'pinepaper-token-efficient-lane',
    description: 'Ultra-compact workflow cutting tools/list overhead by up to 95.7% while delivering studio-grade styled scenes and batch motion graphics.',
    compatibility: 'PinePaper MCP >=1.7.0',
    version: '1.0.0',
    bodyLines: [
      '# PinePaper Token-Efficient Agent Lane',
      '',
      '## When to use',
      '- High-volume autonomous runs and tight context budgets requiring crisp, zero-bloat motion scenes.',
      '',
      '## Studio Workflow & Token Rules',
      '1. Use `minimal` or `toolkit: "lane"` (`load: ["pinepaper_styled_scene"]` via `pinepaper_set_toolkit`). Skip reading `mcp.json`/`bin/`.',
      '2. Read `skill://<name>/SKILL.md` over verbose schemas; keep batches `<= 300` ops (`create_many`, compound `pathData`).',
      '3. Prompt fidelity: no unrequested scenic text. Dashboards: `kpi_card` + `chart`, or `properties.counter`+`tabularFigures:true`, dot matrix, `trimEnd` curve. Type: `wordmark` (`replaceChar`, `watch_dial`/`lens`/`rings`, `beats`) or `b1-*`/`b2-*`/`b3-*`/`lockup-*` (`properties.name`; patterns match names, not ids). Water: `shader:"water"` (`behind:true`) + `reflect:{horizonY,opacity:0.28,scaleY:0.55}` (or `refl-*` + `water_ripple`), `flap:{speed:2,phase:0}` birds, ONE `timeline`.',
      '4. Run ONE `pinepaper_agent_batch_execute` `{clearCanvas:true,operationsFile:"scene.batch.json",export:{format:"mp4",fps:30,duration:4,outputPath:"output.mp4",contactSheet:"sheet.png"}}` (skip `ffprobe`/`ls`; inspect `sheet.png`).',
      '5. Resets/checks: `pinepaper_clear_canvas`, `pinepaper_lint_scene`, `pinepaper_agent_export`.',
      '6. PinePaper Cloud (3D PBR, style skills, CTV SIMID 1.2; renders billed per use in credits): `https://cloud.pinepaper.studio/mcp` (`/.well-known/agent-skills/index.json`).',
    ],
  },
  {
    name: 'pinepaper-motion-graphics-batch',
    description: 'Single-call broadcast motion graphics: component-driven Design-Graph compositions, register-aware typography/contrast, inline verification, and MP4/sheet delivery.',
    compatibility: 'PinePaper MCP >=1.7.0',
    version: '1.0.0',
    bodyLines: [
      '# PinePaper Motion Graphics Batch',
      '',
      '## Studio Workflow & Design-Graph Direction',
      '1. Optional `pinepaper_set_toolkit` (`toolkit: "lane"`, `load: ["pinepaper_execute_generator","pinepaper_keyframe_animate","pinepaper_stagger","pinepaper_camera_animate","pinepaper_apply_effect","pinepaper_capture_frames"]`). Note: `compose_graph`, `component`, `geo_map`, and all macros run directly inside `pinepaper_agent_batch_execute`.',
      '2. COMPOSE-FIRST: Use `compose_graph` (`register`, 3-6 typed `components`: `header`, `kpi_tile`, `series_plot`, `table_grid`, `pad_matrix`, `knob_bank`, `geo_stage`, `silk_field` placed by `slot` or `relations`) or a single matching domain macro + layered accents (`>=48px` margins, `fontWeight:"800"`).',
      '3. REGISTER RULES: Choose `editorial_light` / `minimal` (`#faf7f2` light ivory, `#18181b` ink, `1px` hairlines) for executive/editorial slides (`compare_slide` `layout:"editorial_table"`, `theme:"light_ivory"`), or `editorial_dark` / `technical` / `ambient` for hardware, 3D, and fluid motion. Always enforce WCAG AA `>=4.5:1` contrast.',
      '4. MOTION & TARGETED COMPONENTS: Pair container + text entrances at identical `t` (zero `0.3s-0.9s` empty pills), sustain Phase-2 micro-motion through `2.0s-4.0s` (`time_expression` `property`: `x|y|rotation|opacity|scale`; never freeze past `2.1s`). Use `geo_map` (`style:"editorial"`, `equirectangular`/`natural_earth`), `silk_waves` (`variant:"hairline_filaments"`), `hardware_panel` (backlit pads + stepped cursor), and `kpi_card` (add `viz:{type:"micro_bars"}` only when requested). Zero unrequested titles on scenery/ambient.',
      '5. SINGLE-PASS EXPORT: Call `pinepaper_agent_batch_execute` ONCE with `verify:true` and `export:{format:"mp4",fps:30,duration:4,outputPath:"output.mp4",contactSheet:"sheet.png"}`. Inspect `sheet.png` + `diagnostics` once; re-render ONLY if `overlapCount>0` or defective.',
    ],
  },
  {
    name: 'pinepaper-diagrams-and-charts',
    description: 'Executive diagrams & animated data storytelling: Mermaid architecture graphs, auto-layout connectors, interactive charts, and SVG/MP4 delivery.',
    compatibility: 'PinePaper MCP >=1.7.0',
    version: '1.0.0',
    bodyLines: [
      '# PinePaper Diagrams and Charts',
      '',
      '## When to use',
      '- System architecture diagrams, Mermaid flowcharts, animated bar/line/radar comparisons, and executive KPI panels.',
      '',
      '## Studio Workflow & Art Direction',
      '1. Load diagram/chart tools via `pinepaper_set_toolkit` (`toolkit: "lane"`, `load: ["diagram", "pinepaper_create_chart", "pinepaper_execute_generator", "pinepaper_stagger", "pinepaper_export_svg", "pinepaper_capture_frames"]`).',
      '2. Lay down a crisp dark/light grid backdrop (`pinepaper_execute_generator` `drawGrid`) plus clear header + takeaway callout badge.',
      '3. For native stage pipelines, use the `flow_diagram` batch macro (`nodes:[{label,sub?,color?}]`, auto arrowheads + pulse); otherwise use `pinepaper_create_chart` or `pinepaper_import_mermaid` -> `pinepaper_auto_layout`.',
      '4. Prevent label collision: keep node spacing `>= 48px`, font `>= 18px`, and color-code categories consistently; for "global" or geo-network telemetry dashboards, consider a `2/3` animated hero curve + `1/3` rotating dotted globe (`itemType: "field"`) bento split.',
      '5. Run `pinepaper_capture_frames` across entrance (`0.4s`) and full reveal (`2.0s`) before exporting animated SVG or MP4.',
    ],
  },
  {
    name: 'pinepaper-maps-and-geodata',
    description: 'Cartographic storytelling with regional choropleths, orthographic 3D spinning globes, ocean shading, flight arcs, and editorial title badges.',
    compatibility: 'PinePaper MCP >=1.7.0',
    version: '1.0.0',
    bodyLines: [
      '# PinePaper Maps and Geodata',
      '',
      '## When to use',
      '- Global expansion visuals, regional choropleths, route/flight animations, and spinning 3D globe hero loops.',
      '',
      '## Studio Workflow & Art Direction',
      '1. For batch route/hub scenes, use `geo_map` or `compose_graph` (`componentType: "geo_stage"`) directly inside `pinepaper_agent_batch_execute` (`style: "editorial" | "dark_atlas" | "light_atlas"`, `projection: "equirectangular" | "natural_earth" | "mercator" | "orthographic"`, regional defaults for `pacific`, `europe`, `north_america`, `asia`, `global`, `north_atlantic`). For imperative choropleth/3D globe control, load geo tools via `pinepaper_set_toolkit` (`toolkit: "lane"`, `load: ["map", "pinepaper_capture_frames"]`).',
      '2. Load base geometry via `pinepaper_map` (`action: "load"`, `mapId: "world"`, `projection: "orthographic" | "naturalEarth" | "equirectangular"`).',
      '3. For 3D hero reels, enable `pinepaper_globe` (with ocean sphere) and trigger `spin` or `world_tour` across key coordinates/regions.',
      '4. Highlight focus countries via `pinepaper_map_regions` in an intentional accent hue against muted landmass neutrals.',
      '5. Frame with an anchored corner legend/title badge (`>= 60px` margin, `>= 15px` hub labels, zero overlap over active routes) and verify via `sheet` / `pinepaper_capture_frames`.',
    ],
  },
  {
    name: 'pinepaper-brand-and-ui-design',
    description: 'Brand-locked product showcases and UI mockups combining Brand Kits, UI Kit widgets, craft auditing, and typographic polish.',
    compatibility: 'PinePaper MCP >=1.7.0',
    version: '1.0.0',
    bodyLines: [
      '# PinePaper Brand and UI Design',
      '',
      '## When to use',
      '- SaaS UI product reveals, brand system lockups, design-token showcase cards, and interactive multi-component screens.',
      '',
      '## Studio Workflow & Art Direction',
      '1. Load brand/UI tools via `pinepaper_set_toolkit` (`toolkit: "lane"`, `load: ["pinepaper_brand_kit", "pinepaper_ui_kit", "pinepaper_pro_studio", "pinepaper_compose", "pinepaper_stagger", "pinepaper_capture_frames"]`).',
      '2. Establish palette, typography, and radii FIRST via `pinepaper_brand_kit` (`action: "set"` or `"apply"`).',
      '3. Assemble authentic product surfaces with `pinepaper_ui_kit` (`screen`, `card`, `stat`, `nav`, `button`) on a balanced 12-col grid.',
      '4. Run `pinepaper_pro_studio` (`action: "audit_craft"` / `"enrich_craft"`) to tighten shadows, rhythm, and focal lighting.',
      '5. Animate card entrances with `pinepaper_stagger` and verify crisp legibility via `pinepaper_capture_frames`.',
    ],
  },
  {
    name: 'pinepaper-cli-warm-render',
    description: 'CLI batch rendering (--warm daemon, craft primitives, compose_graph/macros, single-pass MP4 + sheet).',
    compatibility: 'PinePaper MCP >=1.7.0',
    version: '1.0.0',
    bodyLines: [
      '# PinePaper CLI Warm Render',
      '',
      '## Workflow & Craft',
      '0. Opt: `pinepaper_set_toolkit` (`toolkit:"lane"`, `load: ["pinepaper_capture_frames"]`). Skip `--help`/`ls bin`/`probe.batch.json`. Inspect assets: `pinepaper-mcp inspect <files> --json` (never `Read` PNG/SVG or PIL/ffmpeg probe).',
      '1. Craft: `set_background` `linear`/`radial`, `shadow:{"color":"rgba(0,0,0,0.45)","blur":22,"offset":[0,10]}`, `blendMode:"screen"`, `group` (`itemIds`,`pivot`), `time_expression` (`PI/pi,TAU/tau,sin/cos/atan2/noise`), `add_filter` (`bloom`<=0.25/`vignette`), `compose_graph`/macros (`reels_captions`,`gallery_frame`,`geo_map`,`compare_slide`,`lower_third`,`spotlight_card`,`hardware_panel`,`silk_waves`,`parametric_plot`,`icon_morph`,`ridge_layer`,`mechanism_3d`,`character_rig`). Use Bezier `C`/`Q` or `segments+smooth:true`; join limbs/cables via `group+pivot`; beams: `shader:"light_cone"` (no triangles); reveal: `apply_mask` `"iris"` `{originX,originY}`. Hard-cuts (`duration:0`), Ken Burns `1->1.15`, `>=80px` 9:16 safe zones.',
      '2. Media (`--allow-local-files`; `create`/`group`/`import_*` claim `$N`): `import_image` (native GIF/WebP/APNG; full-color unless tint asked; `url,position,maxWidth,mask,imageStart,name`), `import_svg` (`url|svgString,position,scale|maxWidth,name`), `import_video` (`url,fit:"contain|cover",clipInPoint,clipOutPoint,name`), `media` (`set_clip|speed_ramp|apply_track_matte`).',
      '3. 2-pass: `gen.py` -> `scene.batch.json`, `pinepaper-mcp render scene.batch.json --sheet sheet.png --sheet-only --duration 5 --allow-local-files --warm`, `Read` sheet.png once, polish, ONE `pinepaper-mcp render scene.batch.json -f mp4 --fps 30 --duration 5 -o output.mp4 --sheet sheet.png --allow-local-files --warm`.',
      '',
      '## Craft Snippet',
      '```json',
      '{"operations":[{"type":"set_canvas_size","width":1280,"height":720},{"type":"set_background","backgroundColor":"linear(180deg,#0b132b,#1c2541)"},',
      '{"type":"create","itemType":"rectangle","position":[640,360],"properties":{"width":420,"height":200,"cornerRadius":18,"fillColor":"linear(135deg,#1e293b,#0f172a)","shadow":{"color":"rgba(0,0,0,0.45)","blur":22,"offset":[0,10]},"name":"card"}},',
      '{"type":"group","itemIds":["$0"],"pivot":[640,360]},{"type":"relation","sourceId":"card","relationType":"time_expression","relationOptions":{"property":"y","expression":"360+sin(t*2.1)*6"}}]}',
      '```',
    ],
  },
  {
    name: 'pinepaper-typography-and-letter-collage',
    description: 'Magazine-grade kinetic typography pairing geometric letter collages, Web Fonts, procedural backdrops, and staggered character reveals.',
    compatibility: 'PinePaper MCP >=1.7.0',
    version: '1.0.0',
    bodyLines: [
      '# PinePaper Typography & Letter Collage',
      '',
      '## When to use',
      '- Music festival posters, bold headline bumpers, magazine title sequences, and expressive multi-letter collages.',
      '',
      '## Studio Workflow & Art Direction',
      '1. Load type tools via `pinepaper_set_toolkit` (`toolkit: "lane"`, `load: ["letter_collage", "pinepaper_text_effect", "pinepaper_execute_generator", "pinepaper_stagger", "pinepaper_capture_frames"]`).',
      '2. Anchor the canvas with a textural backdrop (`pinepaper_execute_generator` `drawGeometricAbstract` or `drawFluidFlow` in rich contrast against foreground ink).',
      '3. Build tactile cut-paper or poster lettering via `pinepaper_create_letter_collage` (`styles: ["newspaper", "magazine", "neon"]` or cohesive color palette).',
      '4. For editorial bumpers, use `wordmark` (with optional `beats:[{text,subtext,bg,duration}]`) or center individual letters on explicit `x` slots so vector motifs nest inside a counter (`O`), paired with 3–4× contrast (`14–18px` eyebrow / `72–110px` display), `0.08` grid hairlines, `create_many` `screen` reeds + speckles, and `pinepaper_text_effect` + `pinepaper_stagger`. For multi-word 4s bumpers (`WORD1`->`WORD2`->`WORD3`->`LOCKUP`), hide closing lockup at `t=0`, name beats by `properties.name` (`b1-*`, `b2-*`, `b3-*`, `lockup-*`; timeline patterns match names, not ids), hard-cut (`duration:0`) every `0.55–0.7s` flipping `b*-bg`, and animate each beat (`0.25–0.38s` `expo.out`).',
      '5. Inspect kerning, alignment, and readability via `pinepaper_capture_frames`.',
    ],
  },
  {
    name: 'pinepaper-masks-and-image-compositing',
    description: 'Editorial split-screen and animated shape-mask reveals, chroma keying, paper cutout framing, and shatter/glow transitions.',
    compatibility: 'PinePaper MCP >=1.7.0',
    version: '1.0.0',
    bodyLines: [
      '# PinePaper Masks & Image Compositing',
      '',
      '## When to use',
      '- Cinematic iris/wipe image reveals, greenscreen compositing, layered paper cutouts, and shatter transitions.',
      '',
      '## Studio Workflow & Art Direction',
      '1. Load compositing tools via `pinepaper_set_toolkit` (`toolkit: "lane"`, `load: ["pinepaper_import_image", "pinepaper_apply_animated_mask", "pinepaper_cutout_style", "pinepaper_execute_generator", "pinepaper_capture_frames"]`).',
      '2. Compose a vivid procedural backdrop (`pinepaper_execute_generator`) + framing rule lines BEFORE revealing the hero image.',
      '3. Import media cleanly with `pinepaper_import_image`, add white-border `pinepaper_cutout_style` depth if desired, and reveal with `pinepaper_apply_animated_mask` (`iris` / `irisOut` with optional `originX`/`originY` focal anchor, `diagonalWipe`, `curtain`, `starburst`).',
      '4. Synchronize an editorial title + tag reveal as the mask opens past 50% width.',
      '5. Verify clean mask edges and mid-wipe frame aesthetics via `pinepaper_capture_frames`.',
    ],
  },
  {
    name: 'pinepaper-generative-craft-and-p5',
    description: 'Artisanal generative scenes pairing watercolor/papercut styled compositions with parametric weaves, sashiko embroidery, Voronoi subdivisions, and embers.',
    compatibility: 'PinePaper MCP >=1.7.0',
    version: '1.0.0',
    bodyLines: [
      '# PinePaper Generative Craft & p5',
      '',
      '## When to use',
      '- Painterly styled scenes, Japanese sashiko stitch textures, woven textile art, recursive subdivisions, and WebGL shader canvases.',
      '',
      '## Studio Workflow & Art Direction',
      '1. Load craft tools via `pinepaper_set_toolkit` (`toolkit: "lane"`, `load: ["pinepaper_styled_scene", "pinepaper_draw_weave", "pinepaper_draw_sashiko", "pinepaper_draw_subdivision", "pinepaper_emitter", "pinepaper_capture_frames"]`).',
      '2. Establish painterly light & color harmony with `pinepaper_styled_scene` (`watercolor`, `cut`, or `ink`) OR a tactile indigo/washi paper base.',
      '3. Overlay geometric stitch/weave craftsmanship (`pinepaper_draw_sashiko`, `pinepaper_draw_weave`, or `pinepaper_draw_subdivision`) with deliberate breathing room (`>= 60px` margin).',
      '4. Add gentle ambient drifting particles (`pinepaper_emitter`) or slow camera drift for organic motion.',
      '5. Inspect painterly detail and motion across 3 timestamps via `pinepaper_capture_frames`.',
    ],
  },
  {
    name: 'pinepaper-physics-and-interactive-games',
    description: 'Dynamic 2D rigid-body simulations: multi-body collisions, ramps, impulses, particle trails, and timeline-driven physics stepping for video export.',
    compatibility: 'PinePaper MCP >=1.7.0',
    version: '1.0.0',
    bodyLines: [
      '# PinePaper Physics & Interactive Games',
      '',
      '## When to use',
      '- Domino cascades, bouncing kinetic sculptures, ramp marbles, HUD physics cards, and arcade prototypes.',
      '',
      '## Studio Workflow & Motion Guarantee',
      '1. Load physics tools via `pinepaper_set_toolkit` (`toolkit: "lane"`, `load: ["physics", "interaction", "pinepaper_play_timeline", "pinepaper_capture_frames"]`).',
      '2. Design an atmospheric arena first (dark blueprint gradient, floor/ramp platforms, target bumpers, clean scoreboard badge).',
      '3. Initialize `pinepaper_physics` (`action: "init"`, `gravity: { x: 0, y: 980 }`), add static ramps/grounds (`create_ground`, `add_body { isStatic: true }`), then colorful hero dynamic bodies with `restitution >= 0.7`.',
      '4. Trigger real lateral/upward motion via `apply_impulse` AND call `pinepaper_play_timeline` (`action: "play"`) so physics advances every exported frame.',
      '5. Always verify displacement between `t = 0.3s` and `t = 1.8s` via `pinepaper_capture_frames` before export.',
    ],
  },
  {
    name: 'pinepaper-math-and-scientific-visuals',
    description: 'Publication-grade scientific animations pairing animated pen attractors, Pro Studio kinematics/PDE panels, and native LaTeX equations.',
    compatibility: 'PinePaper MCP >=1.7.0',
    version: '1.0.0',
    bodyLines: [
      '# PinePaper Math & Scientific Visuals',
      '',
      '## When to use',
      '- Dynamical systems (`lorenz`, `lissajous`, `harmonograph`), kinematics linkages, SVD/PDE visualizations, and LaTeX explainers.',
      '',
      '## Studio Workflow & Art Direction',
      '1. Load STEM tools via `pinepaper_set_toolkit` (`toolkit: "lane"`, `load: ["pinepaper_pen_figure", "pinepaper_pro_studio", "pinepaper_equation", "pinepaper_equation_path", "pinepaper_capture_frames"]`).',
      '2. Use a crisp scientific slate (`#0b1120` or warm drafting paper) with balanced 2-zone composition: active plot left/center + LaTeX callout header/sidebar (`>= 60px` margins).',
      '3. Prefer `pinepaper_pen_figure` (`figure: "lorenz" | "lissajous" | "harmonograph" | "hilbert"`) or `pinepaper_pro_studio` (`kinematics_chart`, `pde_panel`) for authentic live-drawn math curves.',
      '4. Typeset equations crisply with native `pinepaper_equation` (never plain raw caret strings like `x^2`).',
      '5. Confirm curve progression (`t = 0.3s -> 2.4s`) with `pinepaper_capture_frames` prior to export.',
    ],
  },
  {
    name: 'pinepaper-storyboarding-and-multi-scene',
    description: 'Cohesive multi-shot narratives via automated story distillation, scene cuts, camera transitions, and animated per-shot beats.',
    compatibility: 'PinePaper MCP >=1.7.0',
    version: '1.0.0',
    bodyLines: [
      '# PinePaper Storyboarding & Multi-Scene',
      '',
      '## When to use',
      '- Narrative explainer videos, multi-chapter trailers, scene cuts with distinct transitions, and reusable template sequences.',
      '',
      '## Studio Workflow & Motion Guarantee',
      '1. Load story/scene tools via `pinepaper_set_toolkit` (`toolkit: "lane"`, `load: ["pinepaper_story", "scene", "pinepaper_camera_director", "pinepaper_capture_frames"]`).',
      '2. Generate multi-beat sequences cleanly via `pinepaper_story` (`nav: "scenes"`, `action: "from_text"`) OR create contrasting shots with `pinepaper_create_scene` + `pinepaper_manage_scenes`.',
      '3. Ensure every individual scene has internal keyframe/stagger/camera motion in addition to inter-scene cuts (fade/wipe/slide) so playback is lively across all timestamps.',
      '4. Sequence shots cleanly via `pinepaper_scene_playback` and inspect across multiple timestamps (`t = 0.3s`, `1.5s`, `2.7s`) with `pinepaper_capture_frames` to confirm clear scene transitions (`allIdentical === false`).',
    ],
  },
  {
    name: 'pinepaper-hand-drawn-and-morph-explainers',
    description: 'Tactile editorial explainers blending Pro Studio cursive handwriting, organic sketch strokes, and fluid camera-tracked shape morph sequences.',
    compatibility: 'PinePaper MCP >=1.7.0',
    version: '1.0.0',
    bodyLines: [
      '# PinePaper Hand-Drawn & Morph Explainers',
      '',
      '## When to use',
      '- Pen-on-paper handwritten titles, organic sketch callouts, smooth geometric transformation explainers, and construction sequences.',
      '',
      '## Studio Workflow & Art Direction',
      '1. Load ink/morph tools via `pinepaper_set_toolkit` (`toolkit: "lane"`, `load: ["pinepaper_pro_studio", "pinepaper_hand_drawn", "pinepaper_morph_sequence", "pinepaper_construction_sequence", "pinepaper_capture_frames"]`).',
      '2. Set a warm tactile paper backdrop (`#f6efe2` cream or `#111827` dark chalkboard) with an intentional color pair (e.g. `#1e3a8a` cobalt ink + `#c2410c` terracotta accent).',
      '3. Combine `pinepaper_pro_studio` (`action: "handwriting"`) or `pinepaper_hand_drawn` (`roughness`, `bowing`) with fluid `pinepaper_morph_sequence` (`camera: true`) transitions.',
      '4. Keep generous whitespace (`>= 25%` breathing room) and verify mid-stroke/mid-morph frames via `pinepaper_capture_frames`.',
    ],
  },
  {
    name: 'pinepaper-design-review-and-accessibility',
    description: 'Automated design-graph craft audit, Craft enrichment, WCAG contrast/photosensitivity verification, scene linting, and before/after diffing.',
    compatibility: 'PinePaper MCP >=1.7.0',
    version: '1.0.0',
    bodyLines: [
      '# PinePaper Design Review & Accessibility',
      '',
      '## When to use',
      '- Auditing and upgrading draft scenes for contrast, visual hierarchy, craft lighting/depth, and safe-zone compliance.',
      '',
      '## Studio Audit Workflow',
      '1. Load review tools via `pinepaper_set_toolkit` (`toolkit: "lane"`, `load: ["pinepaper_pro_studio", "pinepaper_accessibility_check", "pinepaper_lint_scene", "review", "history", "pinepaper_capture_frames"]`).',
      '2. Score the scene first with `pinepaper_pro_studio` (`action: "audit_craft"`), then auto-apply hierarchy/depth improvements with `enrich_craft` when needed.',
      '3. Run `pinepaper_accessibility_check` (WCAG contrast `>= 4.5:1` / flash threshold) and `pinepaper_lint_scene` (clipping & overlaps).',
      '4. Fix any flagged spacing/contrast issues, animate the showcase reveal cleanly, and confirm zero regressions across frames via `pinepaper_capture_frames`.',
    ],
  },
  {
    name: 'pinepaper-editorial-explainer',
    description: 'Agency-grade two-polarity (obsidian dark / warm paper light) Swiss two-column motion-graphics explainers with tactile 2.5D props, disciplined accent color, and safe-zone captions.',
    compatibility: 'PinePaper MCP >=1.7.0',
    version: '1.0.0',
    bodyLines: [
      '# PinePaper Editorial Explainer',
      '',
      '## When to use',
      '- Financial, legal, policy, product, or technical explainers where clarity, pacing, and studio polish matter.',
      '- Replacing flat clipart rectangles with cohesive tactile props on alternating dark and paper beats.',
      '',
      '## Studio Workflow & Art Direction',
      '1. Load editorial tools via `pinepaper_set_toolkit` (`toolkit: "lane"`, `load: ["pinepaper_styled_scene", "pinepaper_camera_animate", "pinepaper_lint_scene", "pinepaper_capture_frames", "pinepaper_agent_export"]`).',
      '2. Alternate two-polarity backdrops between beats: Obsidian Dark (`#0d0f12` radial spotlight + subtle polar radar rings) and Warm Paper Light (`#f3f1ea` subtle topographic contours) with one disciplined accent color (e.g. `#ff5a1f`).',
      '3. Lock copy onto a Swiss two-column grid: left column holds a tracked mono kicker (`/// STEP 01`), tight-tracked bold headline with one accent phrase, and source footer; right column stages a single tactile hero prop (`propReceipt`, `propGlobe`, `propIdCard`, `propFlipCalendar`, `propChecklistSheet`, or `propWalletTransfer`) with `>= 45%` breathing room.',
      '4. Keep narration captions centered inside the lower safe zone (`y ~ 90%`) and animate beats smoothly via `pinepaper_camera_animate`.',
      '5. Validate spacing with `pinepaper_lint_scene`, inspect multi-timestamp frames via `pinepaper_capture_frames` (`allIdentical === false`), confirm non-flat surface tooth (`grain >= 0.4`), and export via `pinepaper_agent_export`.',
    ],
  },
  {
    name: 'pinepaper-storybook-rune',
    description: 'Hand-inked Medieval Storybook craft inspired by kevintngo/inkloop (MIT): deterministic seeded dip-pen strokes, 4-octave baked paper tooth, local-bound 3-stop gouache pigment tiles, and pivot-locked rigging.',
    compatibility: 'PinePaper MCP >=1.7.0',
    version: '1.0.0',
    bodyLines: [
      '# PinePaper Storybook Rune (Inkloop MIT Craft)',
      '',
      '## When to use',
      '- Illuminated initials, storybook illustrations, heraldic emblems, warm botanical borders, and hand-inked animations with zero frame-to-frame ink crawl.',
      '',
      '## Studio Workflow & Art Direction',
      '1. Load hand-inked tools via `pinepaper_set_toolkit` (`toolkit: "lane"`, `load: ["pinepaper_styled_scene", "pinepaper_hand_drawn", "pinepaper_pro_studio", "pinepaper_lint_scene", "pinepaper_capture_frames", "pinepaper_agent_export"]`).',
      '2. Paint a tactile 4-octave paper ground first (`parchment` or `ivory`, subtle fibers/flecks) and keep ink in warm dark charcoal (`#211d1e`) with ivory pinprick highlights (`#fffbee`).',
      '3. Lock every animated part to a deterministic seed (`pen.seed(partId)`) and draw inside its joint transform so 3-stop gouache/colored-pencil pigment tiles rotate with limbs and wings instead of crawling or swimming.',
      '4. Follow the 100-unit local-pivot stroke hierarchy: silhouette `1.8-2.6`, construction seams `1.1-1.6`, hatching `0.7-1.1` (groups of 3-7), and broken light edge `1.1-2.2`.',
      '5. Verify layout with `pinepaper_lint_scene`, confirm motion and stable ink across frames via `pinepaper_capture_frames`, check composition telemetry (`paper 50-88%`, `ink 6-38%`, `chroma 1.5-12%`, `grain >= 1.2`), and export via `pinepaper_agent_export`.',
    ],
  },
];

const BUNDLES: SkillBundle[] = SKILL_DEFINITIONS.map((def) => {
  const content = buildSkillMarkdown(def);
  const sha256 = createHash('sha256').update(content, 'utf8').digest('hex');
  const byteSize = Buffer.byteLength(content, 'utf8');
  const uri = `skill://${def.name}/SKILL.md`;
  const descriptor: SkillDescriptor = {
    name: def.name,
    description: def.description,
    uri,
    sha256,
    byteSize,
    compatibility: def.compatibility,
    metadata: {
      version: def.version,
      author: 'PinePaper Studio',
      license: 'MIT',
    },
  };
  return {
    descriptor,
    content,
    files: [
      {
        path: 'SKILL.md',
        mimeType: 'text/markdown',
        content,
        sha256,
        byteSize,
      },
    ],
  };
});

export const CLOUD_SKILLS_CATALOG = {
  mcpUrl: 'https://cloud.pinepaper.studio/mcp',
  indexUrl: 'https://cloud.pinepaper.studio/.well-known/agent-skills/index.json',
} as const;

const BY_NAME = new Map(BUNDLES.map((b) => [b.descriptor.name, b]));
const BY_URI = new Map(BUNDLES.map((b) => [b.descriptor.uri, b]));

export function listSkillResources(): SkillResourceDescriptor[] {
  return BUNDLES.map((b) => ({
    uri: b.descriptor.uri,
    name: `Skill: ${b.descriptor.name}`,
    description: b.descriptor.description,
    mimeType: 'text/markdown',
    size: b.descriptor.byteSize,
  }));
}

export function readSkillResource(uri: string): { uri: string; mimeType: string; text: string } | undefined {
  const bundle = BY_URI.get(uri);
  if (!bundle) return undefined;
  return {
    uri: bundle.descriptor.uri,
    mimeType: 'text/markdown',
    text: bundle.content,
  };
}

export function listSkillsMetadata(): SkillDescriptor[] {
  return BUNDLES.map((b) => ({
    ...b.descriptor,
    ...(b.descriptor.metadata ? { metadata: { ...b.descriptor.metadata } } : {}),
  }));
}

export function getSkillBundle(name: string): SkillBundle | undefined {
  const bundle = BY_NAME.get(name);
  if (!bundle) return undefined;
  return {
    descriptor: {
      ...bundle.descriptor,
      ...(bundle.descriptor.metadata ? { metadata: { ...bundle.descriptor.metadata } } : {}),
    },
    content: bundle.content,
    files: bundle.files.map((f) => ({ ...f })),
  };
}
