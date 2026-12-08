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
    '---',
    '',
  ];
  return [...frontmatter, ...def.bodyLines, ''].join('\n');
}

const SKILL_DEFINITIONS: SkillDefinition[] = [
  {
    name: 'pinepaper-cinema-export',
    description: 'End-to-end cinema and broadcast export workflow: pre-flight motion sampling, 10-bit HEVC pipeline, bitrate/alpha choices, and deterministic delivery.',
    compatibility: 'PinePaper MCP >=1.7.0 (browser execution required for rendering)',
    version: '1.0.0',
    bodyLines: [
      '# PinePaper Cinema Export',
      '',
      '## When to use',
      '- Exporting MP4, WebM, APNG, GIF, HTML5 ads, or broadcast captions (SRT/VTT/SCC).',
      '- Eliminating dark-gradient banding with the 10-bit RGBA16F -> `yuv420p10le` -> `x265-10bit` pipeline.',
      '',
      '## Workflow',
      '1. Load checking tools via `pinepaper_set_toolkit` (`load: ["pinepaper_lint_scene", "pinepaper_capture_frames"]`).',
      '2. Call `pinepaper_lint_scene` to verify no off-canvas clips or overlapping captions.',
      '3. Call `pinepaper_capture_frames` with 3-5 timestamps to confirm `allIdentical === false`.',
      '4. Estimate file size first with `pinepaper_agent_export` (`estimateOnly: true`).',
      '5. For seamless loops, key `t = 0` and `t = duration` identically and export that exact duration.',
      '6. For long renders, invoke `pinepaper_agent_export` with MCP task augmentation (`task: { ttl: 300000 }`) and poll `tasks/get` then `tasks/result`.',
      '',
      '## Format Selection Rules',
      '- Band-free 10-bit HDR-grade gradients: `format: "mp4"`, `encoder: "x265-10bit"`, `bitDepth: 10`, `colorSpace: "bt709"`.',
      '- Social / video: `format: "mp4"`, `platform: "youtube"`.',
      '- Transparent overlay / sticker: `format: "apng"` (`transparent: true`).',
      '- Broadcast safe: `format: "mp4"`, `broadcast: true` (BT.709, CBR floor).',
      '- Standalone soundtrack: `format: "wav"`, `sampleRate: 48000`, `bitDepth: 16`.',
    ],
  },
  {
    name: 'pinepaper-edm-stage',
    description: 'Music-reactive EDM stage visuals: beat-grid cutting, audio stems, WebGL lighting shaders, and synchronized particle bursts.',
    compatibility: 'PinePaper MCP >=1.7.0 (browser execution required for audio/WebGL)',
    version: '1.0.0',
    bodyLines: [
      '# PinePaper EDM Stage',
      '',
      '## When to use',
      '- Building concert visuals, DJ loops, lyric stages, and beat-locked motion graphics.',
      '',
      '## Workflow',
      '1. Load stage tools via `pinepaper_set_toolkit` (`load: ["pinepaper_beat_cuts", "pinepaper_sound", "pinepaper_execute_generator", "pinepaper_keyframe_animate", "pinepaper_capture_frames"]`).',
      '2. Start the canvas with `pinepaper_agent_start_job` (`canvasPreset: "youtube"`).',
      '3. Analyze or synthesize rhythm with `pinepaper_beat_cuts` or `pinepaper_sound`.',
      '4. Build layered lighting via `pinepaper_execute_generator` (e.g. `drawBokeh`, `drawWaves`, `drawGradientMesh`) and glow filters.',
      '5. Schedule drop impacts and strobe bursts using `pinepaper_keyframe_animate` aligned to beat timestamps.',
      '6. Validate audio + frame sync with `pinepaper_capture_frames` and export `mp4` via `pinepaper_agent_export`.',
    ],
  },
  {
    name: 'pinepaper-character-choreography',
    description: 'Articulated stick-figure and layered character choreography using gaits, poses, expressions, props, and timed action sequences.',
    compatibility: 'PinePaper MCP >=1.7.0',
    version: '1.0.0',
    bodyLines: [
      '# PinePaper Character Choreography',
      '',
      '## When to use',
      '- Storyboarding articulated characters, walk/run cycles, facial expressions, and prop interactions.',
      '',
      '## Workflow',
      '1. Load character tools on demand via `pinepaper_set_toolkit` (`load: ["rigging"]`).',
      '2. Create actors with `pinepaper_stick` (`action: "figure"`) or layered character rigs.',
      '3. Apply gaits (`walk`, `run`, `sneak`), poses, expressions, and held props via `pinepaper_stick`.',
      '4. Compose multi-beat blocking with `pinepaper_choreograph` or `pinepaper_keyframe_animate`.',
      '5. Verify silhouette readability at key timestamps with `pinepaper_capture_frames`.',
    ],
  },
  {
    name: 'pinepaper-3d-world',
    description: '3D scene authoring, camera director walkthroughs, procedural meshes, extrusions, and GLB/BVH export in PinePaper World3D.',
    compatibility: 'PinePaper MCP >=1.7.0 (browser WebGL context required)',
    version: '1.0.0',
    bodyLines: [
      '# PinePaper 3D World',
      '',
      '## When to use',
      '- Building 3D worlds, extruded vector logos, globe flyovers, or GLB asset pipelines.',
      '',
      '## Workflow',
      '1. Load 3D tools on demand via `pinepaper_set_toolkit` (`load: ["pinepaper_world3d", "pinepaper_interchange", "pinepaper_camera_director", "pinepaper_camera_animate"]`).',
      '2. Initialize 3D scene objects with `pinepaper_world3d` (`action: "create"`), extrude 2D paths (`action: "extrude_path"`), or bring in a model (`action: "import_gltf"`).',
      '3. Direct smooth multi-shot camera tours with `pinepaper_camera_director` or `pinepaper_camera_animate`.',
      '4. Export walkthrough video via `pinepaper_agent_export` (`framing: "camera"`, `format: "mp4"`).',
      '5. Export 3D interchange assets via `pinepaper_interchange` (`action: "export_glb"` or `action: "export_bvh"`).',
    ],
  },
  {
    name: 'pinepaper-token-efficient-lane',
    description: 'Minimal-token scripted animation workflow cutting tools/list schema overhead by 65%-92% via slim toolkits and on-demand skills.',
    compatibility: 'PinePaper MCP >=1.7.0',
    version: '1.0.0',
    bodyLines: [
      '# PinePaper Token-Efficient Agent Lane',
      '',
      '## When to use',
      '- Data animations, title cards, geometric motion graphics, and multi-shot scenes under tight context budgets.',
      '',
      '## Token-Saving Rules',
      '1. Start on `minimal` (default) or switch to `toolkit: "lane"` (8 tools, ~90% fewer tokens than `full`) via `pinepaper_set_toolkit`.',
      '2. Load only needed domain groups (`load: ["diagram"]`, `load: ["map"]`, etc.) instead of `full`.',
      '3. Read `skill://<name>/SKILL.md` for workflow recipes rather than requesting verbose schemas for unused tools.',
      '4. Clear any welcome scene with `pinepaper_clear_canvas`. The person may be asked to confirm; wait for their answer.',
      '5. Build all shapes, text, keyframes, and relations in one `pinepaper_agent_batch_execute` call (`keyframe_animate`, `event`), then `pinepaper_lint_scene` + `pinepaper_agent_export`.',
    ],
  },
  {
    name: 'pinepaper-motion-graphics-batch',
    description: 'Single-call motion graphics: kinetic cards, staggered entrances, glow/motion-blur passes, and deterministic MP4 verification.',
    compatibility: 'PinePaper MCP >=1.7.0',
    version: '1.0.0',
    bodyLines: [
      '# PinePaper Motion Graphics Batch',
      '',
      '## When to use',
      '- Social reels, kinetic typography, UI reveal cards, and multi-layer procedural motion scenes.',
      '',
      '## Workflow',
      '1. Load animation and effect tools via `pinepaper_set_toolkit` (`load: ["pinepaper_keyframe_animate", "pinepaper_stagger", "pinepaper_apply_effect", "pinepaper_capture_frames"]`).',
      '2. Set dimensions with `pinepaper_agent_start_job` (`canvasPreset: "youtube"` or `"tiktok"`).',
      '3. Author items, keyframes, relations, and staggers in a single `pinepaper_agent_batch_execute` call (use `pinepaper_stagger` or `pinepaper_keyframe_animate` for multi-beat motion).',
      '4. Layer particle or glow accents via `pinepaper_apply_effect` without bloating per-item calls.',
      '5. Export with `pinepaper_agent_export` (`format: "mp4"`, `motionBlur: "auto"` for high-speed travel, `encoder: "x265-10bit"` for smooth gradients).',
    ],
  },
  {
    name: 'pinepaper-diagrams-and-charts',
    description: 'Structured flowcharts, Mermaid imports, auto-layout graphs, and animated data charts with slim tool loading.',
    compatibility: 'PinePaper MCP >=1.7.0',
    version: '1.0.0',
    bodyLines: [
      '# PinePaper Diagrams and Charts',
      '',
      '## When to use',
      '- Architecture diagrams, flowcharts, entity pipelines, and animated bar/line/pie telemetry.',
      '',
      '## Workflow',
      '1. Load diagram and chart groups via `pinepaper_set_toolkit` (`load: ["diagram", "dataviz", "pinepaper_export_svg"]`).',
      '2. Import Mermaid definitions with `pinepaper_import_mermaid` or build nodes via `pinepaper_create_diagram_shape` and `pinepaper_connect_ports`.',
      '3. Arrange hierarchy cleanly using `pinepaper_auto_layout`.',
      '4. Add data plots via `pinepaper_create_chart` for metrics and time-series graphics.',
      '5. Render vector SVG via `pinepaper_export_svg` or animated explainer MP4 via `pinepaper_agent_export`.',
    ],
  },
  {
    name: 'pinepaper-maps-and-geodata',
    description: 'Interactive 2D/3D maps, regional choropleths, animated flight/route paths, and globe flyovers.',
    compatibility: 'PinePaper MCP >=1.7.0',
    version: '1.0.0',
    bodyLines: [
      '# PinePaper Maps and Geodata',
      '',
      '## When to use',
      '- Geopolitical explainers, regional data maps, route arcs, and 3D Earth flyovers.',
      '',
      '## Workflow',
      '1. Load only map tools via `pinepaper_set_toolkit` (`load: ["map"]`).',
      '2. Create base maps with `pinepaper_map` or 3D globes via `pinepaper_globe`.',
      '3. Style countries/states with `pinepaper_map_regions` and bind metrics using `pinepaper_map_data`.',
      '4. Animate camera pans, highlights, or route paths via `pinepaper_map_animation`.',
      '5. Export high-clarity MP4 via `pinepaper_agent_export` (`format: "mp4"`, `quality: "high"`).',
    ],
  },
  {
    name: 'pinepaper-brand-and-ui-design',
    description: 'Brand-locked artboards, design tokens, reusable UI components, and variable typography systems.',
    compatibility: 'PinePaper MCP >=1.7.0',
    version: '1.0.0',
    bodyLines: [
      '# PinePaper Brand and UI Design',
      '',
      '## When to use',
      '- Multi-format social campaigns, product UI mockups, brand guidelines, and typography-driven layouts.',
      '',
      '## Workflow',
      '1. Load design system and typography tools via `pinepaper_set_toolkit` (`load: ["design_system", "font"]`).',
      '2. Register palette and type tokens using `pinepaper_brand_kit` and load custom families via `pinepaper_font`.',
      '3. Compose layout grids with `pinepaper_compose`, multi-size targets with `pinepaper_artboard`, or components via `pinepaper_ui_kit`.',
      '4. Refine hierarchy with `pinepaper_text_style`.',
      '5. Deliver print/social assets or video via `pinepaper_agent_export`.',
    ],
  },
  {
    name: 'pinepaper-cli-warm-render',
    description: 'Fast headless CLI rendering with render/index.html harness, --warm daemon reuse, and 10-bit HEVC verification.',
    compatibility: 'PinePaper MCP >=1.7.4',
    version: '1.0.0',
    bodyLines: [
      '# PinePaper CLI Warm & 10-Bit Render',
      '',
      '## When to use',
      '- Automated pipelines, batch video renders (`pinepaper-mcp render`), and deterministic visual CI checks.',
      '',
      '## CLI Fast Path',
      '1. Headless CLI renders automatically prefer the lightweight `/render/index.html` harness when available in `PINEPAPER_STUDIO_DIR`.',
      '2. Pass `--warm` (or `PINEPAPER_AUTO_DAEMON=1`) to reuse a headless Chrome daemon across sequential CLI renders.',
      '3. For band-free gradients, run `pinepaper-mcp render scene.batch.json -f mp4 --encoder x265-10bit --bit-depth 10 --json` (`PINEPAPER_ALLOW_FFMPEG=1`).',
      '4. Inspect `pinepaper_capture_frames` (after `load: ["review", "pinepaper_capture_frames"]` in `pinepaper_set_toolkit`) or `render --json` receipts (`sha256`, `frameDigest`, `bitExact`).',
      '5. Export via `pinepaper_agent_export` when driving interactively over MCP.',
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
