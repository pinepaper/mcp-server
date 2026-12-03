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
    description: 'End-to-end cinema and broadcast export workflow: pre-flight motion sampling, bitrate/alpha choices, and deterministic MP4/WebM/APNG delivery.',
    compatibility: 'PinePaper MCP >=1.7.0 (browser execution required for rendering)',
    version: '1.0.0',
    bodyLines: [
      '# PinePaper Cinema Export',
      '',
      '## When to use',
      '- Exporting MP4, WebM, APNG, GIF, HTML5 ads, or broadcast captions (SRT/VTT/SCC).',
      '- Ensuring animated scenes are actually moving before paying a multi-minute render.',
      '',
      '## Workflow',
      '1. Load the checking tools via `pinepaper_set_toolkit` (`load: ["pinepaper_lint_scene", "pinepaper_capture_frames"]`).',
      '2. Call `pinepaper_lint_scene` to verify no off-canvas clips or overlapping captions.',
      '3. Call `pinepaper_capture_frames` with 3-5 timestamps to confirm `allIdentical === false`.',
      '4. Estimate file size first with `pinepaper_agent_export` (`estimateOnly: true`).',
      '5. For seamless loops, key `t = 0` and `t = duration` identically and export that exact duration.',
      '6. For long renders, invoke `pinepaper_agent_export` with MCP task augmentation (`task: { ttl: 300000 }`) and poll `tasks/get` then `tasks/result`.',
      '',
      '## Format Selection Rules',
      '- Social / video: `format: "mp4"`, `platform: "youtube" | "instagram" | "tiktok"`.',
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
      '1. Load the stage tools via `pinepaper_set_toolkit` (`load: ["pinepaper_beat_cuts", "pinepaper_sound", "pinepaper_execute_generator", "pinepaper_keyframe_animate", "pinepaper_capture_frames"]`).',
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
      '1. Load character tools on demand if needed via `pinepaper_set_toolkit` (`load: ["rigging"]`).',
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
    description: 'Minimal-token scripted animation workflow using the 8-tool agent lane (batch execute, keyframes, patterns, events, lint, export).',
    compatibility: 'PinePaper MCP >=1.7.0',
    version: '1.0.0',
    bodyLines: [
      '# PinePaper Token-Efficient Agent Lane',
      '',
      '## When to use',
      '- Data animations, title cards, geometric motion tests, and batch variants under tight context budgets.',
      '',
      '## Workflow',
      '1. Switch to the compact 8-tool surface with `pinepaper_set_toolkit` (`toolkit: "lane"`).',
      '2. Clear any welcome scene with `pinepaper_clear_canvas`. The person may be asked to confirm; wait for their answer, and do not try to answer for them.',
      '3. Build all shapes, text, and relations in a single `pinepaper_agent_batch_execute` call.',
      '4. Add timed motion with `pinepaper_keyframe_animate` and interactive triggers with `pinepaper_event`.',
      '5. Run `pinepaper_lint_scene` before rendering via `pinepaper_agent_export`.',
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
