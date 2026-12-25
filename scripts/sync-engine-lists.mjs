#!/usr/bin/env node
/**
 * Generate src/tools/engine-lists.ts — name lists the engine owns, which the
 * tool surface must offer exactly.
 *
 * WHY GENERATED. Both lists were hand-copied first, and both copies were
 * wrong in the way every hand-copied engine list in this repo has been wrong:
 * silently.
 *
 * - EASING_NAMES. Six hand-maintained six-name enums rejected every easing
 *   the engine added (the springs, FxTool #39) and hid ten it always had, and
 *   FxTool's own validator carried a stale nine-name copy of the same table
 *   (#40). The names are the keys of `EASINGS` in core/KeyframeInterpolator.js,
 *   several of them arriving through spreads (`..._springs`, `..._standard`),
 *   so a text scrape misses them: the module is EVALUATED instead. It has no
 *   imports and runs standalone; if that ever stops being true, this fails
 *   loudly rather than guessing.
 * - WORLD3D_COLOR_PATHS. The world spec's colour fields, WORLD_SCHEMA entries
 *   of kind 'color' in world3d/worlds.js. None of them is named `color`, so a
 *   converter keyed on that name let a hex `env.zenith` through to a validator
 *   that refused it, and the refusal's reason was dropped too (W1).
 *
 * - DESIGN_MEDIA / DESIGN_MEDIA_APPLY. The media core/DesignMedia.js MEDIA
 *   knows, and the engine method that applies each one (its `apply` field), so
 *   design_medium's `apply` action offers exactly what the engine can do and
 *   names the rest so their refusal reaches the agent. MEDIA imports another
 *   module, so it is parsed (top-level keys, depth-tracked), not evaluated.
 *
 * - FILTER_TYPES / FILTER_DOCS. The filters FilterSystem.js registers
 *   (registerFilter('name', {description, params})), with each one's own
 *   description and parameter ranges. add_filter's hand-copied enum hid six
 *   of twenty (dither, halftoneCMYK, halftoneDots, edgeDetect, hsl,
 *   colorTint), and the marketing session asked for dither by name.
 *
 * - LINEAGE_KINDS. The provenance kinds core/Provenance.js accepts. The tool
 *   defaulted to 'derived', which is not one, so every record without an
 *   explicit kind was refused, and the valid kinds were documented nowhere.
 * - STYLED_SCENE_STYLES. The six looks core/StyledScene.js draws a styled
 *   scene in (STYLES), with each one's own line (STYLE_INFO). The engine
 *   resolves aliases ('watercolour', 'papercut') itself; the tool offers the
 *   canonical names.
 * - PATTERN_KINDS. The kinds core/Patterns.js KINDS accepts. pinepaper_pattern
 *   hand-copied two of four (phase_wave, stagger) and refused ring and orbit,
 *   which the engine always had.
 * - FLIP_ENTRANCES. The names core/Flip.js brings a new item in by. It draws
 *   its default for any other one and says nothing.
 * - EXPRESSION_FUNCTIONS / EXPRESSION_CONSTANTS / EXPRESSION_REJECTED. The
 *   grammar of a time_expression formula (relations/expr-to-ir.js: FN1, FN2,
 *   COMPOSITE_ARITY, FNN, CONSTS, REJECT). An expression outside it parses to
 *   nothing and the relation does nothing, with success reported: an agent
 *   wrote Math.sin(...) from JavaScript habit and got no motion (#39). The
 *   tool documents the grammar from these and refuses an unknown name.
 * - RELATION_PARAM_KEYS. For each rule RelationRegistry.js registers itself,
 *   the params it declares plus every params.X its own block reads (internal
 *   _state keys left out). A relationOptions key outside that set is one the
 *   rule never looks at; the tool says so instead of accepting it silently.
 *   A rule whose block cannot
 *   be bounded cleanly, or that declares nothing (event reactions take opaque
 *   params), is left out: no list means no warning, never a wrong one.
 * - RELATION_LOOP_PARAMS. The params RelationRegistry.js's relation loop reads on
 *   every relation (assoc.params.X), before any rule runs: a time window and
 *   its relatives. No rule's own block reads them, so RELATION_PARAM_KEYS alone
 *   called params.window "ignored" on a relation it was gating.
 * - RELATION_PARTNERS. The relations between two items, each with the studio's
 *   own sentence for it. Bound with no target, they answer success and do nothing,
 *   or take the item off the page (orbits, attached_to: a place next to nothing).
 * - ANIMATION_TYPES / ANIMATION_WAVEFORMS / ANIMATION_ORIGINS. The loop
 *   animations core/AnimationDriver.js switches on, and the waveform and
 *   origin a field motion (ripple, undulate) reads. animationType was checked
 *   against a hand-refreshed fixture that nothing compared with the engine,
 *   so FxTool #255 added ripple and undulate and the enum refused both.
 * - ANIMATION_OPTION_KEYS. Every params.X that PinePaper.animate(item, params)
 *   and AnimationDriver's checkAnimationOptions read. A batch animate op hands
 *   animationOptions to app.animate as they are, so a key outside this set is
 *   dropped (pinepaper_animate's own intensity / speed were, until the batch
 *   translated them); the op now says so. If animate ever passes params on
 *   whole to something else, the list could not be trusted, so this fails
 *   instead of writing it.
 * Descriptions are NOT generated: they are prose, written here. The type of
 * EASING_DESCRIPTIONS is keyed on the generated union, so a new engine easing
 * fails the TYPECHECK until someone writes its line.
 *
 *   node scripts/sync-engine-lists.mjs [--check]
 *
 * Reads FxTool's COMMITTED origin/main (the tree is shared with other
 * sessions, so its working copy is not evidence). `--check` regenerates into
 * memory and exits non-zero on any difference. With no FxTool checkout it
 * exits 0 and says so: an absent sibling is not drift.
 */
import { readFileSync, writeFileSync, existsSync, mkdtempSync, mkdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import ts from 'typescript';

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = resolve(HERE, '..');
const OUT = join(REPO, 'src', 'tools', 'engine-lists.ts');

const FXTOOL = process.env.PP_FXTOOL_DIR ? process.env.PP_FXTOOL_DIR : resolve(REPO, '..', 'FxTool');
const ENGINE_REF = process.env.PP_FXTOOL_REF || 'origin/main';
const EASING_REL = 'js/core/KeyframeInterpolator.js';
const WORLD_REL = 'js/world3d/worlds.js';
const MEDIA_REL = 'js/core/DesignMedia.js';
const FILTER_REL = 'js/FilterSystem.js';
const PROVENANCE_REL = 'js/core/Provenance.js';
const STYLED_REL = 'js/core/StyledScene.js';
const PATTERNS_REL = 'js/core/Patterns.js';
const FLIP_REL = 'js/core/Flip.js';
const EXPR_REL = 'js/relations/expr-to-ir.js';
const RELATIONS_REL = 'js/RelationRegistry.js';
const ANIM_REL = 'js/core/AnimationDriver.js';
const WIGGLE_REL = 'js/relations/wiggle-properties.js';
const PINEPAPER_REL = 'js/PinePaper.js';
const AURA_REL = 'js/ItemAuraSystem.js';
const EFFECT_REL = 'js/EffectSystem.js';
const EMITTER_REL = 'js/core/ParticleEmitter.js';
const GENERATORS_REL = 'js/GeneratorRegistry.js';
const SOUNDS_REL = 'js/audio/SoundPresets.js';
const PRESETS_REL = 'js/canvasPresets.js';
const COLLAGE_REL = 'js/core/CollagePatterns.js';
const THREAD_REL = 'js/core/ThreadPainting.js';
const SHAPES_REL = 'js/shapes/index.js';
const MAP_REL = 'js/MapSystem.js';

/**
 * MAP PROJECTIONS: the keys of MapSystem's `this.projections`, what loadMap looks up; it falls back to naturalEarth on any
 * other name with a console warning. The hand list held six of them and refused the one made for the USA.
 */
function mapProjections(src) {
  const block = blockAfter(src, /this\.projections = \{/);
  const names = block ? [...block.matchAll(/^\s*(\w+): \(\) => d3/gm)].map((m) => m[1]) : [];
  if (names.length < 10 || !names.includes('albersUsa')) throw new Error(`sync-engine-lists: the projections in ${MAP_REL} look wrong (${names.length})`);
  return names;
}

/** MAPS: the keys of MapSystem's `this.bundledMaps`, what loadMap takes by name. The hand list held three of twenty-two, so the map of a country was refused. */
function mapNames(src) {
  const block = blockAfter(src, /this\.bundledMaps = \{/);
  const names = block ? [...block.matchAll(/^\s*(\w+): '\/data\/maps\//gm)].map((m) => m[1]) : [];
  if (names.length < 10 || !names.includes('usa')) throw new Error(`sync-engine-lists: the maps in ${MAP_REL} look wrong (${names.length})`);
  return names;
}

/** The body of a method or function `head(...) {`, brace-matched; null when it cannot be found. */
function blockAfter(src, head) {
  const at = src.search(head);
  if (at < 0) return null;
  let i = src.indexOf('{', at) + 1, depth = 1;
  while (depth && i < src.length) { const c = src[i++]; if (c === '{') depth++; else if (c === '}') depth--; }
  return depth ? null : src.slice(at, i);
}

/**
 * EFFECT TYPES: what app.applyEffect can apply. The particle effects are the effectDefs that
 * RelationRegistry.registerEffectRelations binds; the shader auras are the keys of ItemAuraSystem's
 * AURA_REGISTRY. A hand list and a stored fixture both went stale: #362 renamed the particle swirl
 * to orbit_swirl and added aurora, glitch and petals, and the schema refused all four.
 */
function effectTypes(relSrc, auraSrc) {
  const block = blockAfter(relSrc, /registerEffectRelations\s*\(/);
  if (!block) throw new Error('sync-engine-lists: registerEffectRelations not found in RelationRegistry.js');
  const particles = [...block.matchAll(/\{\s*name:\s*'([a-z_]+)'/g)].map((m) => m[1]);
  const regAt = auraSrc.search(/^const AURA_REGISTRY = \{/m);
  if (regAt < 0) throw new Error('sync-engine-lists: AURA_REGISTRY not found in ItemAuraSystem.js');
  const reg = blockAfter(auraSrc.slice(regAt), /AURA_REGISTRY = /);
  const auras = [...reg.matchAll(/^  ([a-z_]+):\s*\{/gm)].map((m) => m[1]);
  if (particles.length < 10 || auras.length < 4) throw new Error(`sync-engine-lists: effect lists look wrong (${particles.length} particle, ${auras.length} aura)`);
  return { particles, auras };
}

/**
 * THE SETTINGS OF EACH EFFECT: every config.X its class reads, and for a shader aura the keys of its defaultParams and every
 * params.X the aura system reads. The rules in RelationRegistry.js declare others (a color for confetti, which reads colors), and an
 * unknown key is taken without a word.
 */
function effectParamKeys(effectSrc, auraSrc, effects) {
  const parts = effectSrc.split(/^(?:export )?class (\w+)/m), reads = new Map();
  for (let i = 1; i < parts.length; i += 2) reads.set(parts[i], [...new Set([...parts[i + 1].matchAll(/\bconfig\??\.([a-zA-Z]\w*)/g)].map((m) => m[1]))]);
  const every = reads.get('Effect') || [];
  const out = effects.particles.map((name) => {
    const cls = new RegExp(`case '${name}':\\s*effect = new (\\w+)\\(`).exec(effectSrc);
    const own = cls && reads.get(cls[1]);
    if (!own || !own.length) throw new Error(`sync-engine-lists: no settings read for the effect ${name}`);
    return [name, [...own, ...every].sort()];
  });
  const shared = [...auraSrc.matchAll(/\bparams\??\.([a-zA-Z]\w*)/g)].map((m) => m[1]);
  for (const name of effects.auras) {
    const def = blockAfter(auraSrc.slice(auraSrc.search(new RegExp(`^  ${name}: \\{`, 'm'))), /defaultParams: /);
    if (!def) throw new Error(`sync-engine-lists: no defaultParams for the aura ${name}`);
    out.push([name, [...new Set([...def.slice(def.indexOf('{') + 1).matchAll(/(?:^|,)\s*([a-zA-Z]\w*):/gm)].map((m) => m[1]).concat(shared))].sort()]);
  }
  return out;
}

/** What an emitter's spec is read for: PARTICLE_KEYS and every s.X of normalizeEmitterSpec. The studio names an unread key in a burst, not in the spec. */
function emitterKeys(src) {
  const look = /const PARTICLE_KEYS = \[([^\]]*)\]/.exec(src), read = blockAfter(src, /export function normalizeEmitterSpec\(/);
  const keys = look && read ? [...new Set([...look[1].matchAll(/'(\w+)'/g), ...read.matchAll(/\bs\.([a-zA-Z]\w*)/g)].map((m) => m[1]))].sort() : [];
  if (keys.length < 30) throw new Error(`sync-engine-lists: only ${keys.length} emitter keys read from ${EMITTER_REL}`);
  return keys;
}

/**
 * GENERATOR NAMES: every this.register('drawX', …) in GeneratorRegistry.js. The hand enum and its stored fixture
 * went stale together: 23 registered generators (the 14 foreground ones from #362, and older ones such as
 * drawMaze and drawSpirograph) were refused at preflight.
 */
function generatorNames(src) {
  const names = [...new Set([...src.matchAll(/this\.register\(\s*'([a-zA-Z0-9_]+)'/g)].map((m) => m[1]))];
  if (names.length < 50) throw new Error(`sync-engine-lists: only ${names.length} generators found in GeneratorRegistry.js`);
  return names;
}

/**
 * THE MANUAL'S SETTINGS: what pinepaper_execute_generator says a generator takes has to be what it declares. It gave names nothing
 * reads for thirteen of them (drawGrid's gridType, spacing and lineColor), and the studio takes an unknown key without a word.
 */
const EVERY_GENERATOR = new Set(['interactive', 'clipToCanvas', 'seed', 'animation', 'animationSpeed', 'animationIntensity', 'animationWaveform', 'animationOrigin']);
/** The names each generator declares: the keys of its own `params: {…}`, and nothing its drawing code happens to call the same. */
function declaredSettings(src) {
  const own = new Map(), file = ts.createSourceFile('GeneratorRegistry.js', src, ts.ScriptTarget.Latest, false, ts.ScriptKind.JS);
  const named = (o, k) => o.properties.find((p) => p.name && p.name.text === k)?.initializer;
  const visit = (n) => {
    if (ts.isCallExpression(n) && n.expression.name?.text === 'register' && ts.isStringLiteral(n.arguments[0] ?? n) && ts.isObjectLiteralExpression(n.arguments[1] ?? n)) {
      const params = named(n.arguments[1], 'params');
      own.set(n.arguments[0].text, new Set(params && ts.isObjectLiteralExpression(params) ? params.properties.map((p) => p.name?.text).filter(Boolean) : []));
    }
    ts.forEachChild(n, visit);
  };
  visit(file);
  return own;
}
function checkManualSettings(src) {
  const file = readFileSync(join(REPO, 'src', 'tools', 'definitions.ts'), 'utf8'), from = file.indexOf("name: 'pinepaper_execute_generator'");
  const manual = file.slice(from, file.indexOf('COMMON PARAMS', from));
  const own = declaredSettings(src);
  const wrong = [];
  for (const [, name, line] of manual.matchAll(/^- (draw\w+): (.*)$/gm)) {
    if (!own.has(name)) { wrong.push(`${name} is not registered`); continue; }
    for (const [, inside] of line.matchAll(/\(((?:[^()]|\([^()]*\))*)\)/g)) {
      const names = inside.split(/,\s+/).map((part) => /^([a-z][A-Za-z0-9]+)(?=$|:| \()/.exec(part)?.[1]);
      if (names.length < 2 || names.filter(Boolean).length < names.length) continue; // a remark in brackets
      for (const n of names) if (!EVERY_GENERATOR.has(n) && !own.get(name).has(n)) wrong.push(`${name}: ${n}`);
    }
  }
  if (wrong.length) throw new Error(`sync-engine-lists: the manual of pinepaper_execute_generator names settings the studio does not have: ${wrong.join('; ')}`);
}

/**
 * SOUND CATALOGUE: INSTRUMENT_NAMES, PERCUSSION_NAMES and SFX_NAMES, read from SoundPresets.js by RUNNING it
 * (a CommonJS module; its relative requires are served from the same committed tree). A scrape of the table
 * literals missed the *_natural instruments, which are assigned after the literal. A stored fixture said
 * 6 / 5 / 6 while the engine shipped 29 instruments and 16 SFX, and #376 then added 50 world-percussion strokes.
 */
function soundCatalogue() {
  const cache = new Map();
  const load = (rel) => {
    if (cache.has(rel)) return cache.get(rel).exports;
    const src = readCommitted(rel);
    if (!src) throw new Error(`sync-engine-lists: cannot read ${rel}`);
    const module = { exports: {} };
    cache.set(rel, module);
    const req = (spec) => {
      if (!spec.startsWith('./')) throw new Error(`sync-engine-lists: ${rel} requires '${spec}', which this script cannot serve`);
      return load(join(dirname(rel), spec).replace(/\\/g, '/'));
    };
    new Function('module', 'exports', 'require', src)(module, module.exports, req);
    return module.exports;
  };
  const mod = load(SOUNDS_REL);
  const out = { instruments: mod.INSTRUMENT_NAMES, percussion: mod.PERCUSSION_NAMES, sfx: mod.SFX_NAMES };
  for (const [k, v] of Object.entries(out)) {
    if (!Array.isArray(v) || v.length < 5 || !v.every((n) => typeof n === 'string')) {
      throw new Error(`sync-engine-lists: ${SOUNDS_REL} did not export a usable ${k} name list`);
    }
  }
  return out;
}

/**
 * An ES module from the COMMITTED tree, imported for real: the file and every relative module it imports (followed
 * recursively) are written to a temp folder first, so `import './x.js'` resolves to the committed sibling, never to
 * the shared working copy. Used where a list is the value of a module, not text that can be scraped safely.
 */
const _tmpRoot = { dir: null };
async function importCommitted(rel) {
  if (!_tmpRoot.dir) _tmpRoot.dir = mkdtempSync(join(tmpdir(), 'pp-sync-'));
  const root = _tmpRoot.dir;
  const seen = new Set();
  const copy = (r) => {
    if (seen.has(r)) return;
    seen.add(r);
    const src = readCommitted(r);
    if (src === null || src === undefined) throw new Error(`sync-engine-lists: cannot read ${r} (imported by the module being loaded)`);
    const out = join(root, r);
    mkdirSync(dirname(out), { recursive: true });
    writeFileSync(out, src);
    for (const m of src.matchAll(/(?:^|\n)\s*(?:import|export)\s[^;]*?from\s*['"](\.{1,2}\/[^'"]+)['"]/g)) copy(join(dirname(r), m[1]).replace(/\\/g, '/'));
  };
  copy(rel);
  writeFileSync(join(root, 'package.json'), '{"type":"module"}');
  return import(pathToFileURL(join(root, rel)).href);
}

/**
 * CANVAS PRESETS, COMPOSABLE MEDIA, STITCHES and SHAPES: four lists mirrored from the
 * engine so they cannot drift from it silently.
 * - presets: the keys of canvasPresets.js's presets table (CanvasPresets.presets, what setCanvasSize looks up).
 * - composable media: CollagePatterns.js's COMPOSABLE_MEDIA (not exported, so read from its frozen literal).
 * - stitches: ThreadPainting.js's STITCH_OPS keys, what applyThreadPainting dispatches.
 * - shapes: every id each register*Shapes(registry) in shapes/index.js registers, with its module, by running them
 *   against a registry that records the ids.
 */
async function designLists() {
  const presets = Object.keys(((await importCommitted(PRESETS_REL)).default || {}).presets || {});
  const collageSrc = readCommitted(COLLAGE_REL);
  const cm = collageSrc && /const COMPOSABLE_MEDIA\s*=\s*Object\.freeze\(\[([^\]]*)\]\)/.exec(collageSrc);
  const composable = cm ? [...cm[1].matchAll(/'([a-zA-Z]+)'/g)].map((m) => m[1]) : [];
  const stitches = Object.keys((await importCommitted(THREAD_REL)).STITCH_OPS || {});
  const indexSrc = readCommitted(SHAPES_REL) || '';
  const shapes = [];
  for (const m of indexSrc.matchAll(/import\s*\{\s*(register\w+Shapes)\s*\}\s*from\s*'\.\/(\w+)\.js'/g)) {
    const mod = await importCommitted(`js/shapes/${m[2]}.js`);
    const record = { register: (id) => { shapes.push({ id: typeof id === 'object' && id ? id.id : id, module: m[2] }); } };
    mod[m[1]](new Proxy(record, { get: (t, k) => (k in t ? t[k] : () => undefined) }));
  }
  if (presets.length < 10 || composable.length < 1 || stitches.length < 3 || shapes.length < 20) {
    throw new Error(`sync-engine-lists: design lists look wrong (${presets.length} presets, ${composable.length} composable media, ${stitches.length} stitches, ${shapes.length} shapes)`);
  }
  return { presets, composable, stitches, shapes };
}

function animationOptionKeys(ppSrc, animSrc) {
  const animate = blockAfter(ppSrc, /\n  animate\(item, params\)\s*\{/);
  const check = blockAfter(animSrc, /export function checkAnimationOptions\(params[^)]*\)\s*\{/);
  if (!animate || !check) throw new Error('sync-engine-lists: cannot find PinePaper.animate(item, params) or checkAnimationOptions');
  // params handed on whole would be read somewhere this scan cannot see.
  const handedOn = [...animate.matchAll(/\bparams\b(?!\??\.)/g)].map((m) => animate.slice(Math.max(0, m.index - 30), m.index + 30))
    .filter((ctx) => !/animate\(item, params\)|params &&|checkAnimationOptions\(params\)/.test(ctx));
  if (handedOn.length) throw new Error(`sync-engine-lists: PinePaper.animate passes params on whole (${handedOn[0].trim()}); ANIMATION_OPTION_KEYS cannot be read from it`);
  const keys = new Set();
  for (const src of [animate, check]) for (const m of src.matchAll(/\bparams\??\.(\w+)/g)) keys.add(m[1]);
  return [...keys].sort();
}

function resolveRef() {
  for (const ref of [ENGINE_REF, 'HEAD']) {
    try {
      return { ref, sha: execFileSync('git', ['-C', FXTOOL, 'rev-parse', ref], { encoding: 'utf8', stdio: ['pipe', 'pipe', 'pipe'] }).trim() };
    } catch { /* try the next */ }
  }
  return null;
}

function readCommitted(rel) {
  const resolved = resolveRef();
  if (resolved) {
    try {
      return execFileSync('git', ['-C', FXTOOL, 'show', `${resolved.ref}:${rel}`], {
        encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, stdio: ['pipe', 'pipe', 'pipe'],
      });
    } catch { /* absent at that ref */ }
  }
  const abs = join(FXTOOL, rel);
  return existsSync(abs) ? readFileSync(abs, 'utf8') : null;
}

function engineRevision() {
  const resolved = resolveRef();
  if (resolved) return `${resolved.ref} ${resolved.sha}`;
  if (existsSync(OUT)) {
    const m = readFileSync(OUT, 'utf8').match(/\* Source: FxTool ([^\n\r]+)/);
    if (m && !m[1].includes('unknown')) return m[1];
  }
  return 'origin/main 7ffe15dd7150e680437660a578b4c9a9500cf6bc';
}

const digest = (s) => createHash('sha256').update(s).digest('hex').slice(0, 16);

async function easingNames(src) {
  if (/^\s*import\s/m.test(src)) {
    throw new Error(`sync-engine-lists: ${EASING_REL} now has imports, so it cannot be evaluated standalone. Teach this script to resolve them.`);
  }
  const mod = await import(`data:text/javascript;base64,${Buffer.from(src).toString('base64')}`);
  const names = mod.EASING_NAMES;
  if (!Array.isArray(names) || names.length === 0 || !names.every((n) => typeof n === 'string')) {
    throw new Error(`sync-engine-lists: ${EASING_REL} did not export a non-empty EASING_NAMES string array`);
  }
  return names;
}

function worldColorPaths(src) {
  const start = src.indexOf('WORLD_SCHEMA');
  if (start === -1) throw new Error(`sync-engine-lists: WORLD_SCHEMA not found in ${WORLD_REL}`);
  const paths = [...src.slice(start).matchAll(/path:\s*'([^']+)',\s*kind:\s*'color'/g)].map((m) => m[1]);
  if (paths.length === 0) throw new Error(`sync-engine-lists: no kind:'color' entries in WORLD_SCHEMA (${WORLD_REL})`);
  return paths;
}

function lineageKinds(src) {
  const m = /export const LINEAGE_KINDS\s*=\s*Object\.freeze\(\[([^\]]*)\]\)/.exec(src);
  if (!m) throw new Error(`sync-engine-lists: LINEAGE_KINDS not found in ${PROVENANCE_REL}`);
  const kinds = [...m[1].matchAll(/'([^']+)'/g)].map((x) => x[1]);
  if (kinds.length === 0) throw new Error(`sync-engine-lists: LINEAGE_KINDS is empty in ${PROVENANCE_REL}`);
  return kinds;
}

/** How a flip brings in an item that was not there before: its default, and every name entranceKeyframes compares with. */
function flipEntrances(src) {
  const first = /\benter:\s*'(\w+)'/.exec(src), others = [...src.matchAll(/\bo\.enter === '(\w+)'/g)].map((x) => x[1]);
  if (!first || !others.length) throw new Error(`sync-engine-lists: the entrances were not found in ${FLIP_REL}`);
  return [...new Set([first[1], ...others])];
}

function patternKinds(src) {
  const m = /const KINDS\s*=\s*Object\.freeze\(\[([^\]]*)\]\)/.exec(src);
  if (!m) throw new Error(`sync-engine-lists: KINDS not found in ${PATTERNS_REL}`);
  const kinds = [...m[1].matchAll(/'([^']+)'/g)].map((x) => x[1]);
  if (kinds.length === 0) throw new Error(`sync-engine-lists: KINDS is empty in ${PATTERNS_REL}`);
  return kinds;
}

/** A frozen string list `export const NAME = Object.freeze([...])` in AnimationDriver.js. */
function frozenList(src, name) {
  const m = new RegExp(`export const ${name}\\s*=\\s*Object\\.freeze\\(\\[([^\\]]*)\\]\\)`).exec(src);
  if (!m) throw new Error(`sync-engine-lists: ${name} not found in ${ANIM_REL}`);
  const names = [...m[1].matchAll(/'([^']+)'/g)].map((x) => x[1]);
  if (names.length === 0) throw new Error(`sync-engine-lists: ${name} is empty in ${ANIM_REL}`);
  return names;
}

function styledStyles(src) {
  const m = /export const STYLES\s*=\s*\[([^\]]*)\]/.exec(src);
  if (!m) throw new Error(`sync-engine-lists: STYLES not found in ${STYLED_REL}`);
  const names = [...m[1].matchAll(/'([^']+)'/g)].map((x) => x[1]);
  const info = {};
  const block = /export const STYLE_INFO\s*=\s*\{([\s\S]*?)\n\};/.exec(src);
  if (block) for (const e of block[1].matchAll(/^\s*(\w+):\s*'([^']*)'/gm)) info[e[1]] = e[2];
  if (names.length === 0) throw new Error(`sync-engine-lists: STYLES is empty in ${STYLED_REL}`);
  return names.map((n) => ({ name: n, info: info[n] || '' }));
}

/** MEDIA's top-level keys, and each entry's `apply: '<method>'` when it has one. */
function designMedia(src) {
  const m = /export const MEDIA\s*=\s*Object\.freeze\(\{/.exec(src);
  if (!m) throw new Error(`sync-engine-lists: MEDIA not found in ${MEDIA_REL}`);
  const start = src.indexOf('{', m.index);
  const entries = [];
  let depth = 0;
  let current = null;
  for (const raw of src.slice(start + 1).split('\n')) {
    const line = raw.replace(/\/\/.*$/, '');
    if (depth === 0) {
      if (/^\s*\}\);?/.test(line)) break;
      const k = /^\s*([A-Za-z_]\w*)\s*:\s*\{/.exec(line);
      if (k) { current = { key: k[1], apply: null }; entries.push(current); }
    } else if (depth === 1 && current) {
      const a = /^\s*apply:\s*'([A-Za-z_]\w*)'/.exec(line);
      if (a) current.apply = a[1];
    }
    for (const ch of line.replace(/'[^']*'|"[^"]*"|`[^`]*`/g, '')) {
      if (ch === '{') depth++;
      else if (ch === '}') depth--;
    }
  }
  if (entries.length === 0) throw new Error(`sync-engine-lists: MEDIA came out empty (${MEDIA_REL})`);
  return entries;
}

/**
 * Every registerFilter('name', { description, params: { p: { type, min, max,
 * default, options } } }). Bounded per block (to the next registerFilter), so
 * one filter's params are never read as another's.
 */
function filters(src) {
  const starts = [...src.matchAll(/registerFilter\('([A-Za-z]\w*)'\s*,/g)];
  if (starts.length === 0) throw new Error(`sync-engine-lists: no registerFilter calls in ${FILTER_REL}`);
  return starts.map((m, i) => {
    const block = src.slice(m.index, i + 1 < starts.length ? starts[i + 1].index : m.index + 4000);
    const desc = /description:\s*'((?:[^'\\]|\\.)*)'/.exec(block)?.[1] ?? '';
    const params = [...block.matchAll(/^\s*([A-Za-z]\w*):\s*\{\s*type:\s*'(\w+)'([^}]*)\}/gm)].map((p) => {
      const rest = p[3];
      const num = (k) => { const v = new RegExp(`${k}:\\s*(-?[\\d.]+)`).exec(rest); return v ? v[1] : null; };
      const def = /default:\s*('([^']*)'|-?[\d.]+|true|false)/.exec(rest);
      const opts = /options:\s*\[([^\]]*)\]/.exec(rest)?.[1]?.replace(/'/g, '').replace(/\s+/g, '');
      const range = num('min') !== null && num('max') !== null ? ` ${num('min')}..${num('max')}` : opts ? ` ${opts.split(',').join('|')}` : ` (${p[2]})`;
      const d = def ? `, default ${def[2] ?? def[1]}` : '';
      return `${p[1]}${range}${d}`;
    });
    const ranges = {};
    for (const p of block.matchAll(/^\s*([A-Za-z]\w*):\s*\{\s*type:\s*'number'([^}]*)\}/gm)) {
      const mn = /min:\s*(-?[\d.]+)/.exec(p[2]); const mx = /max:\s*(-?[\d.]+)/.exec(p[2]);
      if (mn && mx) ranges[p[1]] = [Number(mn[1]), Number(mx[1])];
    }
    return { name: m[1], doc: `${desc}${params.length ? ` — ${params.join('; ')}` : ''}`, ranges };
  });
}

const list = (names) => names.map((n) => `  '${n}',`).join('\n');

function expressionGrammar(src) {
  const set = (name) => {
    const m = new RegExp(`const ${name}\\s*=\\s*new Set\\(\\[([^\\]]*)\\]\\)`).exec(src);
    if (!m) throw new Error(`sync-engine-lists: ${name} not found in ${EXPR_REL}`);
    return [...m[1].matchAll(/'([^']+)'/g)].map((x) => x[1]);
  };
  const keys = (name) => {
    const m = new RegExp(`const ${name}\\s*=\\s*\\{([^}]*)\\}`).exec(src);
    if (!m) throw new Error(`sync-engine-lists: ${name} not found in ${EXPR_REL}`);
    return [...m[1].matchAll(/([A-Za-z_][A-Za-z0-9_]*)\s*:/g)].map((x) => x[1]);
  };
  const arities = (name) => {
    const m = new RegExp(`const ${name}\\s*=\\s*\\{([^}]*)\\}`).exec(src);
    if (!m) throw new Error(`sync-engine-lists: ${name} not found in ${EXPR_REL}`);
    return [...m[1].matchAll(/([A-Za-z_][A-Za-z0-9_]*)\s*:\s*(\d+)/g)].map((x) => [x[1], Number(x[2])]);
  };
  const functions = [
    ...set('FN1').map((n) => [n, 1]), ...set('FN2').map((n) => [n, 2]),
    ...arities('COMPOSITE_ARITY'), ...arities('FNN'),
  ];
  const constants = keys('CONSTS');
  const rejected = set('REJECT');
  if (!functions.length || !constants.length) throw new Error(`sync-engine-lists: empty expression grammar in ${EXPR_REL}`);
  return { functions, constants, rejected };
}

function relationLoopParams(src) {
  const keys = [...src.matchAll(/\bassoc\.params(?:\s*&&\s*assoc\.params)?\??\.([A-Za-z][A-Za-z0-9_]*)/g)].map((m) => m[1]);
  return [...new Set(keys)].sort();
}

/** The keys a rule block declares under params, plus every params.X it reads; null when it declares none. */
/** Same length, with comments and the insides of string literals replaced by spaces, so a scan sees only code. */
function blankCommentsAndStrings(src) {
  let out = '', i = 0;
  while (i < src.length) {
    const c = src[i], n = src[i + 1];
    if (c === '/' && n === '/') { while (i < src.length && src[i] !== '\n') { out += ' '; i++; } continue; }
    if (c === '/' && n === '*') { while (i < src.length && !(src[i] === '*' && src[i + 1] === '/')) { out += src[i] === '\n' ? '\n' : ' '; i++; } out += '  '; i += 2; continue; }
    if (c === "'" || c === '"' || c === '`') {
      out += c; i++;
      while (i < src.length && src[i] !== c) { if (src[i] === '\\') { out += '  '; i += 2; continue; } out += src[i] === '\n' ? '\n' : ' '; i++; }
      out += c; i++; continue;
    }
    out += c; i++;
  }
  return out;
}

function ruleParamKeys(block) {
    const at = /params:\s*\{/.exec(block);
    if (!at) return null;
    let depth = 1, i = at.index + at[0].length;
    const start = i;
    while (depth && i < block.length) { if (block[i] === '{') depth++; else if (block[i] === '}') depth--; i++; }
    // Comments and string contents blanked first: a comment such as `// No default: …` read as a key named
    // `default`, and a brace or colon inside a description could shift the depth count.
    const body = blankCommentsAndStrings(block.slice(start, i - 1));
    const declared = new Set();
    for (let d = 0, k = 0; k < body.length; k++) {
      const c = body[k];
      if (c === '{' || c === '[' || c === '(') d++;
      else if (c === '}' || c === ']' || c === ')') d--;
      else if (d === 0 && /[A-Za-z_]/.test(c) && (k === 0 || !/[A-Za-z0-9_'"]/.test(body[k - 1]))) {
        const key = /^([A-Za-z_][A-Za-z0-9_]*)\s*:/.exec(body.slice(k));
        if (key) { declared.add(key[1]); k += key[0].length - 1; }
      }
    }
    if (!declared.size) return null;
    const reads = [...block.matchAll(/params\??\.([A-Za-z][A-Za-z0-9_]*)/g)].map((x) => x[1]);
    return [...new Set([...declared, ...reads])].sort();
}

/**
 * A rule's params, by name. Two shapes: written inline, `this.registerRule('x', { params: {…} })`, and
 * registered by reference, `this.registerRule('x', xRule)` where xRule is `export const xRule = { params }`
 * in a js/relations module the registry imports. Both are read, so rules registered by reference (phase_wave,
 * ring_forming, flock, on_complete, at_beat, camera_tracks, soundtrack_cue, then, after) get a key list too, and
 * a param they never read (flock duration) is warned about.
 */
function relationParamKeys(src) {
  const out = [];
  const re = /\n(\s*)this\.registerRule\('([a-z_0-9]+)'/g;
  let m;
  while ((m = re.exec(src))) {
    const [, indent, name] = m;
    const close = src.indexOf(`\n${indent}});`, m.index + 1);
    if (close < 0 || close - m.index > 30000) continue;
    const keys = ruleParamKeys(src.slice(m.index, close));
    if (keys) out.push([name, keys]);
  }
  const have = new Set(out.map(([n]) => n));
  const modules = new Map();
  for (const im of src.matchAll(/import\s*\{([^}]*)\}\s*from\s*'\.\/(relations\/[A-Za-z0-9_/-]+\.js)'/g)) {
    for (const id of im[1].split(',').map((x) => x.trim().split(/\s+as\s+/).pop()).filter(Boolean)) modules.set(id, `js/${im[2]}`);
  }
  for (const r of src.matchAll(/this\.registerRule\('([a-z_0-9]+)',\s*(?:typeof\s+([A-Za-z_]\w*)\s*!==\s*'undefined'\s*\?\s*)?([A-Za-z_]\w*)\s*[,)]/g)) {
    const [, name, , ident] = r;
    if (have.has(name) || !modules.has(ident)) continue;
    const mod = readCommitted(modules.get(ident));
    if (!mod) throw new Error(`sync-engine-lists: cannot read ${modules.get(ident)} for ${name}`);
    const at = new RegExp(`export const ${ident}\\s*=\\s*\\{`).exec(mod);
    if (!at) throw new Error(`sync-engine-lists: ${ident} is not an object literal in ${modules.get(ident)}`);
    let depth = 1, i = at.index + at[0].length;
    while (depth && i < mod.length) { if (mod[i] === '{') depth++; else if (mod[i] === '}') depth--; i++; }
    const keys = ruleParamKeys(mod.slice(at.index, i));
    if (keys) { out.push([name, keys]); have.add(name); }
  }
  if (out.length < 20) throw new Error(`sync-engine-lists: only ${out.length} relation rules read from ${RELATIONS_REL}`);
  return out.sort((a, b) => a[0].localeCompare(b[0]));
}

/** These sentences name a target, and the rule still does its work without one: it takes the item itself, or pulses an event. */
const ALONE = new Set(['camera_follows', 'camera_tracks', 'ribbon_trail', 'on_complete', 'at_beat', 'triggers_animation', 'controls', 'on_event_step_active']);
/** These need one and leave it out of a sentence: parallax reads the target's place, the others keep their value in the target. */
const PARTNER_UNSAID = { parallax: '{item} moves with {target} at a different speed', on_event_store_set: 'when {item} fires, store a value in {target}', on_event_store_increment: 'when {item} fires, add to a number stored in {target}', restores_from: '{item} takes its value back from {target}' };
function relationPartners(src) {
  const out = new Map(Object.entries(PARTNER_UNSAID)), file = ts.createSourceFile('RelationRegistry.js', src, ts.ScriptTarget.Latest, false, ts.ScriptKind.JS);
  const texts = (n) => (n && ts.isArrayLiteralExpression(n) ? n.elements.filter(ts.isStringLiteralLike).map((e) => e.text) : []);
  const named = (o, k) => o.properties.find((p) => p.name && p.name.text === k)?.initializer;
  const rule = (name, sentences, internal) => {
    if (internal || ALONE.has(name) || !sentences.length || !sentences.every((t) => t.includes('{target}'))) return;
    const full = sentences.filter((t) => t.includes('{item}'));
    out.set(name, (full.find((t) => (t.match(/\{/g) || []).length === 2) || full[0] || sentences[0]).replace(/\{(?!item\}|target\})(\w+)\}/g, 'params.$1'));
  };
  const own = (name, o) => rule(name, texts(named(o, 'templates')), named(o, 'internal')?.kind === ts.SyntaxKind.TrueKeyword);
  const visit = (n) => {
    if (ts.isCallExpression(n) && n.expression.name?.text === 'registerRule' && ts.isStringLiteral(n.arguments[0]) && n.arguments[1]) {
      if (ts.isObjectLiteralExpression(n.arguments[1])) own(n.arguments[0].text, n.arguments[1]);
    } else if (ts.isVariableDeclaration(n) && n.name.text === 'EVENT_RELATION_TEMPLATES') {
      for (const p of n.initializer.properties) rule(p.name.text, texts(p.initializer), false);
    }
    ts.forEachChild(n, visit);
  };
  visit(file);
  // Rules written in a file of their own, by the name they are registered under.
  for (const [name, rel, ident] of PARTNER_FILES) {
    const mod = readCommitted(rel), at = mod.search(new RegExp(`(?:const|function) ${ident}\\b`));
    const list = at >= 0 && /templates:\s*(\[[^\]]*\])/.exec(mod.slice(at));
    if (!list) throw new Error(`sync-engine-lists: no sentences for ${name} in ${rel}`);
    rule(name, texts(ts.createSourceFile('t.js', `(${list[1]})`, ts.ScriptTarget.Latest, false, ts.ScriptKind.JS).statements[0].expression.expression), false);
  }
  for (const n of ['orbits', 'attached_to', 'follows', 'points_at', 'mirrors', 'part_of', 'on_click_fire', 'spring_follow', 'then']) if (!out.has(n)) throw new Error(`sync-engine-lists: ${n} is not among the relations with a partner`);
  return [...out].sort((a, b) => a[0].localeCompare(b[0]));
}
const PARTNER_FILES = [
  ['part_of', 'js/relations/part-of.js', 'createPartOfRule'],
  ['spring_follow', 'js/relations/SpringFollowRule.js', 'springFollowRule'],
  ['after', 'js/relations/sequence.js', 'afterRule'],
  ['then', 'js/relations/sequence.js', 'thenRule'],
  ['looks_at', 'js/assets/CharacterInteractions.js', 'looks_at'],
  ['reacts_to', 'js/assets/CharacterInteractions.js', 'reacts_to'],
];

async function generate() {
  const easingSrc = readCommitted(EASING_REL);
  const worldSrc = readCommitted(WORLD_REL);
  if (!easingSrc) throw new Error(`sync-engine-lists: cannot read ${EASING_REL}`);
  if (!worldSrc) throw new Error(`sync-engine-lists: cannot read ${WORLD_REL}`);
  const mediaSrc = readCommitted(MEDIA_REL);
  if (!mediaSrc) throw new Error(`sync-engine-lists: cannot read ${MEDIA_REL}`);
  const easings = await easingNames(easingSrc);
  const colors = worldColorPaths(worldSrc);
  const media = designMedia(mediaSrc);
  const filterSrc = readCommitted(FILTER_REL);
  if (!filterSrc) throw new Error(`sync-engine-lists: cannot read ${FILTER_REL}`);
  const filterList = filters(filterSrc);
  const provSrc = readCommitted(PROVENANCE_REL);
  if (!provSrc) throw new Error(`sync-engine-lists: cannot read ${PROVENANCE_REL}`);
  const lineage = lineageKinds(provSrc);
  const styledSrc = readCommitted(STYLED_REL);
  if (!styledSrc) throw new Error(`sync-engine-lists: cannot read ${STYLED_REL}`);
  const styled = styledStyles(styledSrc);
  const patternsSrc = readCommitted(PATTERNS_REL);
  if (!patternsSrc) throw new Error(`sync-engine-lists: cannot read ${PATTERNS_REL}`);
  const patterns = patternKinds(patternsSrc);
  const flipSrc = readCommitted(FLIP_REL);
  if (!flipSrc) throw new Error(`sync-engine-lists: cannot read ${FLIP_REL}`);
  const entrances = flipEntrances(flipSrc);
  const exprSrc = readCommitted(EXPR_REL);
  if (!exprSrc) throw new Error(`sync-engine-lists: cannot read ${EXPR_REL}`);
  const expr = expressionGrammar(exprSrc);
  const relSrc = readCommitted(RELATIONS_REL);
  if (!relSrc) throw new Error(`sync-engine-lists: cannot read ${RELATIONS_REL}`);
  const relKeys = relationParamKeys(relSrc);
  const relPartners = relationPartners(relSrc);
  const wiggleSrc = readCommitted(WIGGLE_REL);
  if (!wiggleSrc) throw new Error(`sync-engine-lists: cannot read ${WIGGLE_REL}`);
  const wiggleProps = (() => {
    const m = /export const WIGGLE_PROPERTIES\s*=\s*Object\.freeze\(\[([^\]]*)\]\)/.exec(wiggleSrc);
    const names = m ? [...m[1].matchAll(/'([^']+)'/g)].map((x) => x[1]) : [];
    if (!names.length) throw new Error(`sync-engine-lists: WIGGLE_PROPERTIES not found in ${WIGGLE_REL}`);
    return names;
  })();
  const animSrc = readCommitted(ANIM_REL);
  if (!animSrc) throw new Error(`sync-engine-lists: cannot read ${ANIM_REL}`);
  const anim = { types: frozenList(animSrc, 'ANIMATION_TYPES'), waveforms: frozenList(animSrc, 'ANIMATION_WAVEFORMS'), origins: frozenList(animSrc, 'ANIMATION_ORIGINS') };
  const ppSrc = readCommitted(PINEPAPER_REL);
  if (!ppSrc) throw new Error(`sync-engine-lists: cannot read ${PINEPAPER_REL}`);
  const animKeys = animationOptionKeys(ppSrc, animSrc);
  const auraSrc = readCommitted(AURA_REL);
  if (!auraSrc) throw new Error(`sync-engine-lists: cannot read ${AURA_REL}`);
  const effects = effectTypes(relSrc, auraSrc);
  const effectSrc = readCommitted(EFFECT_REL);
  if (!effectSrc) throw new Error(`sync-engine-lists: cannot read ${EFFECT_REL}`);
  const effectKeys = effectParamKeys(effectSrc, auraSrc, effects);
  const emitterSrc = readCommitted(EMITTER_REL);
  if (!emitterSrc) throw new Error(`sync-engine-lists: cannot read ${EMITTER_REL}`);
  const emitter = emitterKeys(emitterSrc);
  const genSrc = readCommitted(GENERATORS_REL);
  if (!genSrc) throw new Error(`sync-engine-lists: cannot read ${GENERATORS_REL}`);
  const generators = generatorNames(genSrc);
  checkManualSettings(genSrc);
  const soundSrc = readCommitted(SOUNDS_REL);
  if (!soundSrc) throw new Error(`sync-engine-lists: cannot read ${SOUNDS_REL}`);
  const sounds = soundCatalogue();
  const mapSrc = readCommitted(MAP_REL);
  if (!mapSrc) throw new Error(`sync-engine-lists: cannot read ${MAP_REL}`);
  const projections = mapProjections(mapSrc);
  const maps = mapNames(mapSrc);
  const design = await designLists();
  if (_tmpRoot.dir) rmSync(_tmpRoot.dir, { recursive: true, force: true });
  const designDigest = digest([PRESETS_REL, COLLAGE_REL, THREAD_REL, SHAPES_REL].map((r) => readCommitted(r) || '').join('\n'));

  return `/**
 * GENERATED — DO NOT EDIT. Run \`bun run sync:engine-lists\`.
 *
 * Name lists the engine owns and the tool surface must offer exactly. See
 * scripts/sync-engine-lists.mjs for why each is generated.
 *
 * Source: FxTool ${engineRevision()}
 *   ${EASING_REL}  sha256: ${digest(easingSrc)}
 *   ${WORLD_REL}  sha256: ${digest(worldSrc)}
 *   ${MEDIA_REL}  sha256: ${digest(mediaSrc)}
 *   ${FILTER_REL}  sha256: ${digest(filterSrc)}
 *   ${PROVENANCE_REL}  sha256: ${digest(provSrc)}
 *   ${STYLED_REL}  sha256: ${digest(styledSrc)}
 *   ${PATTERNS_REL}  sha256: ${digest(patternsSrc)}
 *   ${FLIP_REL}  sha256: ${digest(flipSrc)}
 *   ${EXPR_REL}  sha256: ${digest(exprSrc)}
 *   ${WIGGLE_REL}  sha256: ${digest(wiggleSrc)}
 *   ${RELATIONS_REL}  sha256: ${digest(relSrc)}
 *   ${ANIM_REL}  sha256: ${digest(animSrc)}
 *   ${PINEPAPER_REL}  sha256: ${digest(ppSrc)}
 *   ${AURA_REL}  sha256: ${digest(auraSrc)}
 *   ${EFFECT_REL}  sha256: ${digest(effectSrc)}
 *   ${EMITTER_REL}  sha256: ${digest(emitterSrc)}
 *   ${GENERATORS_REL}  sha256: ${digest(genSrc)}
 *   ${SOUNDS_REL}  sha256: ${digest(soundSrc)}
 *   ${MAP_REL}  sha256: ${digest(mapSrc)}
 *   ${PRESETS_REL} + ${COLLAGE_REL} + ${THREAD_REL} + js/shapes/*  sha256: ${designDigest}
 */

/** ${design.presets.length} canvas presets: the keys of canvasPresets.js's presets table, what setCanvasSize looks up. */
export const ENGINE_CANVAS_PRESETS = [
${list(design.presets)}
] as const;

/** The media a whole composition can be rendered in (CollagePatterns.js COMPOSABLE_MEDIA); the rest apply per item. */
export const ENGINE_COMPOSABLE_MEDIA = [
${list(design.composable)}
] as const;

/** ${design.stitches.length} thread stitches: ThreadPainting.js STITCH_OPS, what applyThreadPainting dispatches. */
export const ENGINE_STITCHES = [
${list(design.stitches)}
] as const;

/** ${design.shapes.length} shapes the ShapeRegistry registers (js/shapes/*), with the module that registers each. */
export const ENGINE_SHAPES: ReadonlyArray<{ readonly id: string; readonly module: string }> = [
${design.shapes.map((x) => `  { id: '${x.id}', module: '${x.module}' },`).join('\n')}
];

/** ${projections.length} map projections: the keys of MapSystem.js's projections table. */
export const ENGINE_MAP_PROJECTIONS = [
${list(projections)}
] as const;

/** ${maps.length} maps the studio brings with it: the keys of MapSystem.js's bundledMaps table. */
export const ENGINE_MAPS = [
${list(maps)}
] as const;

/** ${sounds.instruments.length} built-in instruments (SoundPresets.js INSTRUMENT_NAMES). A starting set: define_instrument adds to the same live table. */
export const ENGINE_INSTRUMENTS = [
${list(sounds.instruments)}
] as const;

/** ${sounds.percussion.length} built-in drums and percussion strokes (SoundPresets.js PERCUSSION_NAMES, world percussion included). */
export const ENGINE_PERCUSSION = [
${list(sounds.percussion)}
] as const;

/** ${sounds.sfx.length} built-in sound effects (SoundPresets.js SFX_NAMES). */
export const ENGINE_SFX = [
${list(sounds.sfx)}
] as const;

/** ${generators.length} generators: every name GeneratorRegistry.js registers. */
export const ENGINE_GENERATOR_NAMES = [
${list(generators)}
] as const;

/** ${effects.particles.length} particle effects (RelationRegistry.registerEffectRelations) then ${effects.auras.length} shader auras (ItemAuraSystem AURA_REGISTRY): everything app.applyEffect applies. */
export const ENGINE_EFFECT_TYPES = [
${list([...effects.particles, ...effects.auras])}
] as const;

/** The shader auras alone. */
export const ENGINE_AURA_TYPES = [
${list(effects.auras)}
] as const;

/** What each effect reads (EffectSystem.js, ItemAuraSystem.js). A key outside its list does nothing. */
export const EFFECT_PARAM_KEYS: Readonly<Record<string, readonly string[]>> = Object.freeze({
${effectKeys.map(([n, k]) => `  ${n}: [${k.map((x) => `'${x}'`).join(', ')}],`).join('\n')}
});

/** ${emitter.length} keys an emitter's spec is read for (ParticleEmitter.js normalizeEmitterSpec). */
export const EMITTER_SPEC_KEYS = [
${list(emitter)}
] as const;

/** ${easings.length} names: EASING_NAMES, the keys of the engine's easing table. Keyframes, masks, relations and the camera all resolve through it. */
export const ENGINE_EASING_NAMES = [
${list(easings)}
] as const;

/** ${colors.length} paths: WORLD_SCHEMA entries of kind 'color' — the world spec's colour fields. */
export const WORLD3D_COLOR_PATHS = [
${list(colors)}
] as const;

/** ${media.length} media: the keys of DesignMedia MEDIA. */
export const DESIGN_MEDIA = [
${list(media.map((e) => e.key))}
] as const;

/** The engine method that applies each medium that has one (MEDIA[key].apply). The others are refused by the engine, by name. */
export const DESIGN_MEDIA_APPLY: Readonly<Record<string, string>> = Object.freeze({
${media.filter((e) => e.apply).map((e) => `  ${e.key}: '${e.apply}',`).join('\n')}
});

/** ${filterList.length} filters: everything FilterSystem.js registers. */
export const FILTER_TYPES = [
${list(filterList.map((f) => f.name))}
] as const;

/** Numeric parameter ranges per filter, [min, max], as the engine registers them. */
export const FILTER_PARAM_RANGES: Readonly<Record<string, Readonly<Record<string, readonly [number, number]>>>> = Object.freeze({
${filterList.map((f) => `  ${f.name}: { ${Object.entries(f.ranges).map(([k, [a, b]]) => `${k}: [${a}, ${b}]`).join(', ')} },`).join('\n')}
});

/** ${lineage.length} kinds: LINEAGE_KINDS, what provenance record accepts. */
export const LINEAGE_KINDS = [
${list(lineage)}
] as const;

/** ${styled.length} styles: STYLES, the looks a styled scene is drawn in. */
export const STYLED_SCENE_STYLES = [
${list(styled.map((x) => x.name))}
] as const;

/** One line per styled-scene style: the engine's STYLE_INFO. */
export const STYLED_SCENE_STYLE_INFO: Readonly<Record<string, string>> = Object.freeze({
${styled.map((x) => `  ${x.name}: ${JSON.stringify(x.info)},`).join('\n')}
});

/** ${patterns.length} kinds: Patterns.js KINDS, what pinepaper_pattern can create. */
export const PATTERN_KINDS = [
${list(patterns)}
] as const;

/** ${entrances.length} ways a flip brings in an item that was not there before (Flip.js); it takes any other name for the first. */
export const FLIP_ENTRANCES = [
${list(entrances)}
] as const;

/** ${expr.functions.length} functions a time_expression formula may call, each with its argument count (expr-to-ir.js FN1 = 1, FN2 = 2, COMPOSITE_ARITY, FNN). */
export const EXPRESSION_FUNCTION_ARITY: Readonly<Record<string, number>> = Object.freeze({
${expr.functions.map(([n, a]) => `  ${n}: ${a},`).join('\n')}
});

/** ${expr.constants.length} constants a time_expression formula may name (expr-to-ir.js CONSTS); t and v are its variables. */
export const EXPRESSION_CONSTANTS = [
${list(expr.constants)}
] as const;

/** ${relKeys.length} relation rules: the params each declares or reads (RelationRegistry.js). A key outside its list is never read. */
export const RELATION_PARAM_KEYS: Readonly<Record<string, readonly string[]>> = Object.freeze({
${relKeys.map(([n, ks]) => `  ${n}: [${ks.map((k) => `'${k}'`).join(', ')}],`).join('\n')}
});

/** ${relPartners.length} relations between two items, each with the studio's own sentence for it. Without a target they do nothing, or lose the item. */
export const RELATION_PARTNERS: Readonly<Record<string, string>> = Object.freeze({
${relPartners.map(([n, t]) => `  ${n}: ${JSON.stringify(t)},`).join('\n')}
});

/** Read by RelationRegistry.js's relation loop on every relation, whatever its rule (assoc.params.X). */
export const RELATION_LOOP_PARAMS = [
${list(relationLoopParams(relSrc))}
] as const;

/** The properties a wiggle relation moves (wiggle-properties.js WIGGLE_PROPERTIES); the studio refuses any other. */
export const WIGGLE_PROPERTIES = [
${list(wiggleProps)}
] as const;

/** Names the grammar refuses outright (expr-to-ir.js REJECT): not deterministic. */
export const EXPRESSION_REJECTED = [
${list(expr.rejected)}
] as const;

/** ${anim.types.length} loop animations: AnimationDriver.js ANIMATION_TYPES, the types its switch draws. */
export const ANIMATION_TYPES = [
${list(anim.types)}
] as const;

/** ${anim.waveforms.length} cycle shapes a field motion (ripple, undulate) reads: ANIMATION_WAVEFORMS. */
export const ANIMATION_WAVEFORMS = [
${list(anim.waveforms)}
] as const;

/** ${anim.origins.length} points a field motion starts from on a group: ANIMATION_ORIGINS. */
export const ANIMATION_ORIGINS = [
${list(anim.origins)}
] as const;

/** ${animKeys.length} option keys app.animate reads (PinePaper.animate + checkAnimationOptions). */
export const ANIMATION_OPTION_KEYS: readonly string[] = Object.freeze([
${list(animKeys)}
]);

/** One line per filter: the engine's own description and parameter ranges. */
export const FILTER_DOCS: Readonly<Record<string, string>> = Object.freeze({
${filterList.map((f) => `  ${f.name}: ${JSON.stringify(f.doc)},`).join('\n')}
});
`;
}

async function main() {
  const check = process.argv.includes('--check');
  let fxtoolAccessible = false;
  try {
    if (existsSync(FXTOOL)) {
      readFileSync(join(FXTOOL, EASING_REL), 'utf8');
      fxtoolAccessible = true;
    }
  } catch {
    fxtoolAccessible = false;
  }
  if (!fxtoolAccessible) {
    console.warn(`[sync-engine-lists] no accessible FxTool checkout at ${FXTOOL} — skipping check`);
    process.exit(0);
  }
  const wanted = await generate();
  const current = existsSync(OUT) ? readFileSync(OUT, 'utf8') : null;
  const count = (wanted.match(/^  '/gm) || []).length;
  // The Source line is provenance (the FxTool commit read), not content: a test-only FxTool commit moved it and
  // failed `npm publish` for an unchanged engine. Compared without it, and not rewritten when it is the only change.
  const SOURCE_LINE = /^ \* Source: .*$/m;
  if (current !== null && current !== undefined && current.replace(SOURCE_LINE, '') === wanted.replace(SOURCE_LINE, '')) {
    console.log(`✅ engine lists in sync (${count} names)`);
    process.exit(0);
  }
  if (check) {
    console.error('DRIFT: src/tools/engine-lists.ts differs from FxTool.');
    console.error('Run: bun run fix:engine-lists');
    process.exit(1);
  }
  writeFileSync(OUT, wanted);
  console.log(`✅ wrote engine lists (${count} names)`);
}

if (import.meta.url === `file://${process.argv[1]}`) main().catch((e) => { console.error(e.message); process.exit(1); });
