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
      '2. Start with the subject: the performer, the name or the drop, drawn large. Add a stage behind it only if the piece needs one (`pinepaper_execute_generator`, dark and quiet).',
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
      '3. Prefer `pinepaper_original_character` (`action: "describe"` -> `"create"` with look `paper-cutout`/`ink`/`charcoal` & accessories) or `pinepaper_character` (`concept: "pp:Character"` or `"pp:Pigeon"` with dialogue/blink/hop beats). Reserve bare stick figures only when stick-figure art is explicitly requested.',
      '4. Drive weight, squash-and-stretch, and travel arcs with `pinepaper_choreograph` (`pop`, `hop`, `bounce`, `wave`).',
      '5. Verify mid-action silhouettes and zero caption overlap via `pinepaper_capture_frames`.',
      '6. When drawing Canvas 2D characters in `pinepaper_draw`, use `shade()` for directional two-tone volume and rim lighting, and read `walker()` (`hipTwist`, `groundShadow`, `stepPhase`) and `acting()` (`shadowScale`, `armSwing`) for grounded, non-sliding motion.',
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
      '## Workflow & Contract',
      '1. Switch to `minimal` or `lane`, or start with `direct` (`pinepaper_set_toolkit` with `load: ["map"]` adds extra groups such as `map`, `diagram`, `captions`).',
      '2. Read `skill://<name>/SKILL.md` only for the subsystem you need.',
      '3. Execute batches via `pinepaper_agent_batch_execute` using inline `operations` or `operationsFile` (optionally with `clearCanvas` and `export` in the same call).',
      '4. Coordinate contract: `keyframe_animate` and `time_expression` use **absolute** canvas center coordinates; `timeline` `x`/`y` are **offsets from rest** (`0` = created position). `create_many` names items 0-based (`name-0`, `name-1`, ...). `time_expression` takes `{ property, expression }` for `x|y|rotation|opacity|scale|scaleX|scaleY|strokeWidth|trimEnd`.',
      '5. Media & shaders: `import_image` (png/jpg/webp/gif), `import_svg`, `import_video` (mp4/webm/mov). Optional `shader` items include transparent optical `caustics` (`blendMode: "screen"`, `behind: false`) and surface shaders (`water`, `pond`, `lake`, `ocean`, `liquid`, `liquid_metal`, `heatmap`, `gem_smoke`, `sunbeams`, `wave_field`, `light_cone`, `light_ray`, `room`).',
      '6. Inspect exported outputs or contact sheets as needed and iterate with targeted `modify`/`delete` ops or a revised batch.',
    ],
  },
  {
    name: 'pinepaper-motion-graphics-batch',
    description: 'Single-call batch motion graphics: typography, shapes, gradients, media, filters, relations, and export.',
    compatibility: 'PinePaper MCP >=1.7.0',
    version: '1.0.0',
    bodyLines: [
      '# PinePaper Motion Graphics Batch',
      '- `pinepaper_set_toolkit` (`toolkit: "minimal"`, extras `load: ["pinepaper_execute_generator", "pinepaper_keyframe_animate", "pinepaper_stagger", "pinepaper_camera_animate", "pinepaper_apply_effect", "pinepaper_capture_frames"]`).',
      '- Layout: `anchor: "top-left"` (etc.) aligns edges; `justification: "left"` aligns text; `pivot: "top"|"bottom"|"left"|"right"|[dx,dy]` sets rotation hinge.',
      '- Styling: `#rrggbb`, `linear(deg,#a,#b)`, `radial(ellipse closest-side at 50% 40%,#a,transparent)`, `blendMode`, `shadowBlur`/`shadowColor`/`shadowOffset`, `dashArray`/`dashOffset`/`trimStart`/`trimEnd`, curved `pathData`/`segments+smooth`, bundled offline fonts (`Inter`, `Roboto`, `Roboto Mono`, `Oswald`, `Noto Serif`, handwriting faces) + `letterSpacing`.',
      '- Media & surfaces: `import_image` (png/jpg/webp/gif), `import_svg`, `import_video` (mp4/webm/mov); optional `shader` items include transparent optical `caustics` (`blendMode: "screen"`, `behind: false`) and surface shaders (`water|pond|lake|ocean|liquid|liquid_metal|heatmap|gem_smoke|room|light_cone`).',
      '- Whole picture: `scene` op (see `pinepaper_tool_guide`).',
      '- Motion: `timeline` `x`/`y` are **offsets from rest** (`0`=rest); `keyframe_animate` and `time_expression` use **absolute** canvas coords; `segments` keyframes morph curves/cloth/ribbons. Parts that move together are relations: `link` (`from`, `to`, `length`, `thickness`) joins two items with a bar (`[18,190]` + `screen`: a following spotlight), `maintains_distance` to each neighbour makes a hinge, `is_midpoint_of`/`lies_on_line` (`other`). Also `time_expression`, `attached_to` (`inherit_rotation`, `angleOffset`), `points_at`, `ribbon_trail` (`minSpeed`, `fadeRate`), `path_wave`, `orbits`, `follows`, `camera_animates`.',
      '- Composition & motion: add text only when the brief asks; soften light, shadow and distant planes (`add_filter` `blur`). Layer back-to-front (backdrop → connectors/moving indicators → opaque containers/cards → foreground text); keep motion going throughout; keep lead subjects prominent and grounded (no unintended clipping).',
      '- Author rich or repetitive graphics via `operationsFile` or `create_many`+`timeline` over stripped inline JSON; inspect exported frames and fix any overlap, contrast, or static-frame defect.',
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
      '2. Start with the message: a header that says the finding, and the chart or diagram that shows it. A plain background; a grid only if the reader measures against it.',
      '3. Use `pinepaper_create_chart` (with palette, axis labels, and staggered bar/line growth) or `pinepaper_import_mermaid` -> `pinepaper_auto_layout`.',
      '4. Prevent label collision: keep node spacing `>= 48px`, font `>= 18px`, and color-code categories consistently.',
      '5. Run `pinepaper_capture_frames` across entrance (`0.4s`) and full reveal (`2.0s`) before exporting animated SVG or MP4.',
      '6. When building technical explainers or exploded diagrams in `pinepaper_draw`, use `callout()` for elbow-leader labels and `camera()` for smooth 2.5D push, pan, and orbit projection.',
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
      '1. Load geo tools via `pinepaper_set_toolkit` (`toolkit: "lane"`, `load: ["map", "pinepaper_capture_frames"]`).',
      '2. Load base geometry via `pinepaper_map` (`action: "load"`, `mapId: "world"`, `projection: "orthographic" | "naturalEarth"`).',
      '3. For 3D hero reels, enable `pinepaper_globe` (with ocean sphere) and trigger `spin` or `world_tour` across key coordinates/regions.',
      '4. Highlight focus countries via `pinepaper_map_regions` in an intentional accent hue against muted landmass neutrals.',
      '5. Frame with an anchored corner legend/title badge (`>= 60px` margin, zero overlap over active routes) and verify motion via `pinepaper_capture_frames`.',
    ],
  },
  {
    name: 'pinepaper-brand-and-ui-design',
    description: 'Brand-locked product showcases and UI mockups combining Brand Kits, UI Kit widgets, and typographic polish.',
    compatibility: 'PinePaper MCP >=1.7.0',
    version: '1.0.0',
    bodyLines: [
      '# PinePaper Brand and UI Design',
      '',
      '## When to use',
      '- SaaS UI product reveals, brand system lockups, design-token showcase cards, and interactive multi-component screens.',
      '',
      '## Studio Workflow & Art Direction',
      '1. Load brand/UI tools via `pinepaper_set_toolkit` (`toolkit: "lane"`, `load: ["pinepaper_brand_kit", "pinepaper_ui_kit", "pinepaper_accessibility_check", "pinepaper_compose", "pinepaper_stagger", "pinepaper_capture_frames"]`).',
      '2. Check for an existing `pinepaper.kit.md`, `pinepaper.kit.json`, or `DESIGN.md` with `pinepaper_brand_kit` (`action: "load"`), or scrape the real site with `action: "from_url"` then persist via `action: "save"` (`format: "md"`). Follow any Motion & Pacing and Brand Rules prose in `notes`.',
      '3. When using `pinepaper_draw`, reference `brand.name`, `brand.colors.*`, `brand.fonts.*`, `brand.motion`, and `brand.radius` — PinePaper auto-loads the project kit file if no active session brand is set. Pair from 27 curated fonts (editorial serifs, display sans, monospace) and use `italic: true` in `say()` for true optical italic serif glyphs. Use `surface()` for glossy, glass, metal, ceramic, or matte lighting, `{find: "motion"}` (plus `charts`, `explainer`, `vertical`, `3d`, `character`) for category guides, `motionBlur: true` for fast moves, and `filmFinish()` for vignette and non-repeating grain. Review the returned full-size key frames, cut strip, phone preview, `wordsShown`, `visualChecks`, and `pacingNotes` against the 6 review questions before stopping.',
      '4. Assemble authentic product surfaces with `pinepaper_ui_kit` (`screen`, `card`, `stat`, `nav`, `button`) on a balanced 12-col grid.',
      '5. Look at the page with `pinepaper_capture_frames` and check contrast with `pinepaper_accessibility_check`; tighten spacing, sizes and shadows by hand.',
      '6. Animate card entrances with `pinepaper_stagger` and verify crisp legibility via `pinepaper_capture_frames`.',
    ],
  },
  {
    name: 'pinepaper-cli-warm-render',
    description: 'CLI batch render via --warm: operations, media, filters, relations, and contact sheet flags.',
    compatibility: 'PinePaper MCP >=1.7.0',
    version: '1.0.0',
    bodyLines: [
      '# PinePaper CLI Render',
      '1. Write `./scene.json`: `{"operations":[{"type":"size","width":1280,"height":720},{"type":"bg","backgroundColor":"#0f172a"},{"type":"create","itemType":"circle","position":[640,360],"radius":40}]}`',
      '2. `pinepaper-mcp check scene.json && pinepaper-mcp render scene.json -f mp4 --fps 30 --duration 4 -o output.mp4 --sheet sheet.png --warm --json`',
      '3. Read 4x2 `sheet.png` (`__ppLint`); stop (max 1 polish).',
      'Aliases:size,bg,add,many,kf,rel,mod,filt,img,svg,vid,rig;[x,y]|{x,y};$N|name.',
      '- create:text,circle,ellipse,star,triangle,polygon,line,arc,path,hexagon,diamond,arrow,heart,shader(pos=ctr;anchor,pivot,zIndex;linear(180deg,oklch(0.2 0.02 250),#1e293b)).',
      '- path:pathData|segments+closed+smooth;blendMode,shadow*,dash*,trimStart/End. many:name-0.. {"type":"group","itemIds":["$0"],"groupName":"g"}.',
      '- Craft:glass,motionBlur,onionSkin({count,step,times,opacity,tint}),rgbSplit,waterReflect,relight,paintedMedium,goo,stepTiming,counter({suffix});letterSpacing,wordSpacing,textTransform,textDecoration,justification.',
      '- Media/FX:import_image(url,maxWidth,fit),import_svg,import_video(fit);filt:blur,fog,roughen,water_ripple,noise,vignette,deband,colorTint;execute_generator(bgColor:"none").',
      '- kf(abs,shadowBlur/Color,dashOffset,trimStart/End,zIndex,segments,counterValue,content):keys|keyframes. timeline(offset):defaults,tweens.',
      '- link({from,to,length,thickness});rel:maintains_distance(1 per neighbour=hinge),lies_on_line(other,t),time_expression,attached_to,ribbon_trail(self:targetId:null;localOffset,minSpeed,fadeRate,maxPoints,taper,smooth,color),spring_follow,points_at,path_wave,camera_animates,orbits,follows,moves_along_path.',
      '- rig:create_skeleton->$sk0,add_bone({skeletonId:"$sk0",name,parentBoneId,length,angle}),render_limbs({skeletonId:"$sk0",style:{color,torsoColor,headColor,limbWidth,headRadius}}),add_pose_keyframe({skeletonId:"$sk0",time,pose:{bone:deg}}),move_root({skeletonId:"$sk0",keyframes:[{t,x,y}]}).',
      '- shader(behind:false,edgeFeather):caustics|water|pond|lake|ocean|liquid|liquid_metal|heatmap|gem_smoke|sunbeams|wave_field|light_cone|light_ray|room.',
      '- Craft:back-to-front;grounded;filled limbs;blur light/far planes;text only if asked. Fonts:Inter,Roboto,Roboto Mono,Oswald,Noto Serif,Caveat,Dancing Script,Great Vibes,Kaushan Script,Lobster,Pacifico,Sacramento,Satisfy. `load: ["map"]`',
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
      '2. Start with the words: they are the picture. A flat colour behind them; a texture (`pinepaper_execute_generator` `drawNoiseTexture`) only if the piece needs one.',
      '3. Build tactile cut-paper or poster lettering via `pinepaper_create_letter_collage` (`styles: ["newspaper", "magazine", "neon"]` or cohesive color palette).',
      '4. Pair with a crisp subtitle banner inside `>= 60px` margins and animate wave/pop motion with `pinepaper_text_effect` + `pinepaper_stagger`.',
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
      '2. Start with the hero image and how it is uncovered. Add framing lines or a backdrop only if the piece needs one.',
      '3. Import media cleanly with `pinepaper_import_image`, add white-border `pinepaper_cutout_style` depth if desired, and reveal with `pinepaper_apply_animated_mask` (`iris`, `diagonalWipe`, `curtainHorizontal`, `star`).',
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
    description: 'WCAG contrast/photosensitivity verification, scene linting, and before/after diffing.',
    compatibility: 'PinePaper MCP >=1.7.0',
    version: '1.0.0',
    bodyLines: [
      '# PinePaper Design Review & Accessibility',
      '',
      '## When to use',
      '- Auditing and upgrading draft scenes for contrast, visual hierarchy, craft lighting/depth, and safe-zone compliance.',
      '',
      '## Studio Audit Workflow',
      '1. Load review tools via `pinepaper_set_toolkit` (`toolkit: "lane"`, `load: ["pinepaper_accessibility_check", "pinepaper_lint_scene", "pinepaper_modify_item", "review", "history", "pinepaper_capture_frames"]`).',
      '2. Look at the scene first with `pinepaper_capture_frames`: one clear focus, sizes that differ, even margins. Mend what is off with `pinepaper_modify_item`.',
      '3. Run `pinepaper_accessibility_check` (WCAG contrast `>= 4.5:1` / flash threshold) and `pinepaper_lint_scene` (clipping & overlaps).',
      '4. Fix any flagged spacing/contrast issues, animate the showcase reveal cleanly, and confirm zero regressions across frames via `pinepaper_capture_frames`.',
    ],
  },
  {
    name: 'pinepaper-media-and-stock',
    description: 'Source license-verified stock images, B-roll video, music, and SFX via official JSON APIs with auto CREDITS.md, beat-snapped cuts, and muxed audio tracks.',
    compatibility: 'PinePaper MCP >=1.7.18',
    version: '1.0.0',
    bodyLines: [
      '# PinePaper Media & Stock Assets',
      '',
      '## When to use',
      '- Real-world photography, HD stock B-roll reels, music beds, sound effects, and beat-locked edits with verifiable commercial licenses.',
      '- Keep procedural vector/3D drawing (`pinepaper_draw`) for illustrated, stylized, data, or geometric requests where custom artwork fits best.',
      '',
      '## Workflow',
      '1. Load media tools via `pinepaper_set_toolkit` (`load: ["media", "pinepaper_beat_cuts"]`, adding `pinepaper_stock_media`, `pinepaper_media`, `pinepaper_audio_beats`, and `pinepaper_beat_cuts`).',
      '2. Search official JSON APIs with `pinepaper_stock_media` (`action: "search"`, `type: "image" | "video" | "audio" | "sfx"`). Never scrape raw HTML pages.',
      '   - Works with zero API key: Openverse (`CC0`/`CC-BY` images, audio, SFX) and Wikimedia Commons.',
      '   - Optional free keys: `PEXELS_API_KEY`, `PIXABAY_API_KEY`, `FREESOUND_API_KEY` for HD MP4 B-roll and CC0 SFX.',
      '3. Download chosen assets with `pinepaper_stock_media` (`action: "download"`, `candidateId`). The server checks the commercial allowlist, stores files under `.media/<type>/`, records `.media/ledger.json`, and updates `CREDITS.md`.',
      '4. Combine media cleanly:',
      '   - In `pinepaper_draw`: reference downloaded images via `image(".media/image/...")` and mux music/audio via `audio: ".media/audio/..."` (or `{ file, volume, start, loop }`).',
      '   - In editable timelines: place video/audio via `pinepaper_media` (`upload_video`, `upload_audio`, `set_clip`, `sequence`) and snap cuts with `pinepaper_audio_beats` / `pinepaper_beat_cuts`.',
      '5. Always remind the user to review `CREDITS.md` and verify model/property releases and trademarks before commercial publication.',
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
