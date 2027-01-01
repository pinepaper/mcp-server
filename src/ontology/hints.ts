/**
 * Vocabulary hints — ontology-aware suggestions for failed enum validations.
 *
 * Exposed to handlers.ts so that when Zod rejects an itemType / relationType /
 * generatorName / shapeType, the resulting error includes a typo suggestion and
 * the canonical valid list — making the next LLM call self-correcting without
 * needing a separate ontology query.
 */

import {
  ItemTypeSchema,
  RelationTypeSchema,
  GeneratorNameSchema,
  EffectTypeSchema,
  TextPropertiesSchema,
  CirclePropertiesSchema,
  StarPropertiesSchema,
  RectanglePropertiesSchema,
  PolygonPropertiesSchema,
  EllipsePropertiesSchema,
  PathPropertiesSchema,
  LinePropertiesSchema,
  ArcPropertiesSchema,
  BaseVisualPropertiesSchema,
  KEYFRAME_EASINGS,
  DISTRIBUTE_EASINGS,
} from '../types/schemas.js';
import { ITEM_TYPE_MAP, RELATION_TYPE_MAP, DIAGRAM_SHAPE_MAP } from './vocabulary.js';
import { CREATE_APPLIED_KEYS, CREATE_KNOWN_KEYS } from '../tools/create-known-keys.js';
import { ANIMATION_TYPES, RELATION_PARAM_KEYS, RELATION_LOOP_PARAMS } from '../tools/engine-lists.js';

/**
 * Known vocabulary field names → canonical valid-value list.
 * Path segments from Zod errors are matched against these keys.
 */
const VOCABULARY_FIELDS: Record<string, { values: readonly string[]; ppMap?: Record<string, string>; label: string }> = {
  itemType:       { values: ItemTypeSchema.options, ppMap: ITEM_TYPE_MAP, label: 'item type' },
  relationType:   { values: RelationTypeSchema.options, ppMap: RELATION_TYPE_MAP, label: 'relation type' },
  generatorName:  { values: GeneratorNameSchema.options, label: 'generator name' },
  effectType:     { values: EffectTypeSchema.options, label: 'effect type' },
  shapeType:      { values: Object.keys(DIAGRAM_SHAPE_MAP), ppMap: DIAGRAM_SHAPE_MAP, label: 'diagram shape type' },
  easing:         { values: KEYFRAME_EASINGS, label: 'easing function' },
  distributeEase: { values: DISTRIBUTE_EASINGS, label: 'stagger distribution easing' },
};

/** Classic Levenshtein edit distance. */
function editDistance(a: string, b: string): number {
  const m = a.length, n = b.length;
  if (m === 0) return n;
  if (n === 0) return m;
  const dp: number[][] = Array.from({ length: m + 1 }, () => new Array(n + 1).fill(0));
  for (let i = 0; i <= m; i++) dp[i][0] = i;
  for (let j = 0; j <= n; j++) dp[0][j] = j;
  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      dp[i][j] = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + cost);
    }
  }
  return dp[m][n];
}

/** Case-insensitive nearest match within edit distance ≤ 2. */
export function suggestTypo(bad: string, candidates: readonly string[]): string | null {
  if (!bad || typeof bad !== 'string') return null;
  const lower = bad.toLowerCase();
  let best: { value: string; dist: number } | null = null;
  for (const c of candidates) {
    const d = editDistance(lower, c.toLowerCase());
    if (d <= 2 && (!best || d < best.dist)) best = { value: c, dist: d };
  }
  return best?.value ?? null;
}

/**
 * Returns an ontology-enriched hint for a failed enum validation, or null if
 * the path isn't a recognized vocabulary field.
 *
 * Keeps the shape machine-readable so LLM callers can parse it:
 *   {
 *     field: 'relationType',
 *     validValues: [...],     // authoritative list
 *     suggestion: 'orbits',   // best typo match, if any
 *     ppType: 'pp:orbits',    // canonical ontology key for the suggestion
 *     reference: 'pinepaper_query_ontology?query=list_edges for descriptions'
 *   }
 */
export interface VocabularyHint {
  field: string;
  label: string;
  validValues: readonly string[];
  received: unknown;
  suggestion: string | null;
  ppType?: string;
  reference: string;
}

export function vocabularyHintForPath(path: string, received: unknown): VocabularyHint | null {
  const segments = path.split('.');
  const field = segments.find((s) => s in VOCABULARY_FIELDS);
  if (!field) return null;
  const spec = VOCABULARY_FIELDS[field];
  const suggestion = typeof received === 'string' ? suggestTypo(received, spec.values) : null;
  const ppType = suggestion && spec.ppMap ? spec.ppMap[suggestion] : undefined;
  const queryKind = field === 'relationType' ? 'list_edges' : field === 'generatorName' ? 'list_generators' : field === 'effectType' ? 'list_effects' : 'list_types';
  const reference = field === 'easing' || field === 'distributeEase'
    ? 'pinepaper_tool_guide { tool: "pinepaper_keyframe_animate" }'
    : `pinepaper_query_ontology { query: "${queryKind}" }`;
  return {
    field,
    label: spec.label,
    validValues: spec.values,
    received,
    suggestion,
    ppType,
    reference,
  };
}

/** Exposed for tests + description-parity checks. */
export const VOCABULARY_FIELD_NAMES = Object.keys(VOCABULARY_FIELDS);

/**
 * Per-operation-type → which vocabulary fields to validate.
 * Used by batch preflight (pinepaper_agent_batch_execute) so an LLM that
 * typoed `circel` instead of `circle` gets a structured hint back BEFORE
 * the batch crosses the browser boundary — rather than failing silently
 * or throwing inside the generated JS.
 */
const BATCH_OP_VOCABULARY_FIELDS: Record<string, readonly string[]> = {
  create: ['itemType'],
  ring: ['itemType'],
  grid: ['itemType'],
  orbit: ['itemType'],
  relation: ['relationType'],
  apply_effect: ['effectType'],
  execute_generator: ['generatorName'],
};

/**
 * The words of these that are no loop: each was taken, nothing moved, and the answer was success. An item that is being made may also say
 * 'none' or 'keyframe', and words write themselves with 'handwriting'.
 */
export function unknownLoops(names: readonly unknown[], making?: { itemType?: unknown }): string[] {
  const taken: readonly string[] = [...ANIMATION_TYPES, 'none', ...(making ? ['keyframe'] : []), ...(making?.itemType === 'text' ? ['handwriting'] : [])];
  return [...new Set(names.filter((n): n is string => typeof n === 'string' && !taken.includes(n)))];
}

/** What is said of them, with what to use to come in from a side once. */
export const noLoopMessage = (names: readonly string[]): string => `${names.map((n) => JSON.stringify(n)).join(', ')} ${names.length > 1 ? 'are no loops' : 'is no loop'}, so nothing would move. Loops: ${ANIMATION_TYPES.join(', ')}. To slide in from a side once, use keyframe_animate with x.`;

/** What is meant by a word that is spelt like another loop, or like none. */
const LOOP_MEANT: Readonly<Record<string, string>> = { spin: 'rotate', slide: 'slideLeftRight', scroll: 'scrollLeft', type: 'typewriter' };

/** Every loop an op of a batch names that does not exist, with the field it stands in. */
function batchLoopViolations(op: Record<string, unknown>, opIndex: number, opType: string): BatchVocabularyViolation[] {
  const props = (op.properties && typeof op.properties === 'object' ? op.properties : {}) as Record<string, unknown>;
  const making = opType === 'animate' ? undefined : { itemType: op.itemType };
  const named: Array<[string, unknown]> = [
    ...(opType === 'animate' || opType === 'create' ? [['animationType', op.animationType] as [string, unknown]] : []),
    ...(opType === 'animate' && Array.isArray(op.animations) ? op.animations.map((l, i): [string, unknown] => [`animations[${i}]`, l]) : []),
    ['properties.animationType', props.animationType],
  ];
  return named.filter(([, loop]) => unknownLoops([loop], making).length).map(([field, received]) => ({
    opIndex, opType, field,
    hint: { field: 'animationType', label: 'loop', validValues: ANIMATION_TYPES, received, suggestion: LOOP_MEANT[received as string] ?? suggestTypo(received as string, ANIMATION_TYPES), reference: 'pinepaper_animate lists what each does; to slide in from a side once, use keyframe_animate with x' },
  }));
}

export interface BatchVocabularyViolation {
  opIndex: number;
  opType: string;
  field: string;
  hint: VocabularyHint;
}

/**
 * Known property keys per itemType — derived from existing per-shape Zod
 * schemas at module load. Used for batch-preflight typo detection: a key
 * within Levenshtein-2 of a known key in the same itemType is flagged with
 * a suggestion. Keys that aren't close to any known key pass through, so
 * legitimate extras like `gradient`, `data`, custom internals don't false-
 * positive. Mirrors the suggestTypo / vocabularyHintForPath shape used for
 * top-level vocabulary fields.
 */
function shapeKeys(schema: unknown): string[] {
  // zod 4 keeps an object's shape as an object (zod 3 had a function); both are read.
  const def = (schema as { _def?: { shape?: Record<string, unknown> | (() => Record<string, unknown>) } })._def;
  if (!def?.shape) return [];
  return Object.keys(typeof def.shape === 'function' ? def.shape() : def.shape);
}

const baseVisualKeys = shapeKeys(BaseVisualPropertiesSchema);
const KNOWN_PROPERTY_KEYS_BY_ITEM_TYPE: Record<string, readonly string[]> = {
  text: shapeKeys(TextPropertiesSchema),
  circle: [...shapeKeys(CirclePropertiesSchema), ...baseVisualKeys],
  star: [...shapeKeys(StarPropertiesSchema), ...baseVisualKeys],
  rectangle: [...shapeKeys(RectanglePropertiesSchema), ...baseVisualKeys],
  triangle: [...shapeKeys(PolygonPropertiesSchema), ...baseVisualKeys], // triangle uses polygon shape
  polygon: [...shapeKeys(PolygonPropertiesSchema), ...baseVisualKeys],
  ellipse: [...shapeKeys(EllipsePropertiesSchema), ...baseVisualKeys],
  path: [...shapeKeys(PathPropertiesSchema), ...baseVisualKeys],
  line: [...shapeKeys(LinePropertiesSchema), ...baseVisualKeys],
  arc: [...shapeKeys(ArcPropertiesSchema), ...baseVisualKeys],
};

export interface BatchPropertyTypoViolation {
  opIndex: number;
  opType: 'create';
  itemType: string;
  property: string;
  suggestion: string;
  validKeys: readonly string[];
}

/**
 * Detect clear property-key typos in batch_execute `create` operations.
 * Returns ONLY keys that are Levenshtein-≤2 from a known key for the
 * given itemType — legitimate extras (gradient, custom internals) won't
 * match anything close, so they pass through silently. This deliberately
 * narrow scope avoids false positives while still catching the typo class
 * (radiues vs radius, fontSiz vs fontSize, corneRadius vs cornerRadius).
 *
 * Empty itemType / unknown itemType → empty result (let the vocabulary
 * preflight handle the upstream type error first).
 */
export function detectBatchPropertyTypos(
  operations: ReadonlyArray<Record<string, unknown>>,
): BatchPropertyTypoViolation[] {
  const violations: BatchPropertyTypoViolation[] = [];
  operations.forEach((op, opIndex) => {
    if (op.type !== 'create') return;
    const itemType = typeof op.itemType === 'string' ? op.itemType : '';
    const knownKeys = KNOWN_PROPERTY_KEYS_BY_ITEM_TYPE[itemType];
    if (!knownKeys || knownKeys.length === 0) return;
    const props = op.properties;
    if (!props || typeof props !== 'object') return;
    for (const key of Object.keys(props)) {
      // A key create acts on is never a typo, whatever it is close to (ttl on a line read as "to").
      if (knownKeys.includes(key) || CREATE_KNOWN_KEYS.has(key) || CREATE_APPLIED_KEYS.has(key)) continue;
      const suggestion = suggestTypo(key, knownKeys);
      if (!suggestion) continue;
      violations.push({
        opIndex,
        opType: 'create',
        itemType,
        property: key,
        suggestion,
        validKeys: knownKeys,
      });
    }
  });
  return violations;
}

/**
 * Walk a batch operations array and return a vocabulary-violation list. Each
 * entry carries the op index, the op type, the offending field, and a
 * VocabularyHint with the canonical valid list and a typo suggestion.
 *
 * Operation shape kept loose (Record<string, unknown>) so the helper is
 * callable without depending on the generated Zod types.
 */
export function validateBatchVocabulary(
  operations: ReadonlyArray<Record<string, unknown>>,
  /** Values valid this session beyond the built-in vocabulary, by field: relationType gets the names registered with register_custom_relation. */
  sessionValues: Readonly<Record<string, ReadonlySet<string>>> = {},
): BatchVocabularyViolation[] {
  const violations: BatchVocabularyViolation[] = [];
  operations.forEach((op, opIndex) => {
    const opType = typeof op.type === 'string' ? op.type : '';
    violations.push(...batchLoopViolations(op, opIndex, opType));
    const fields = BATCH_OP_VOCABULARY_FIELDS[opType];
    if (!fields) return;
    for (const field of fields) {
      const value = op[field];
      if (value === undefined || value === null) continue;
      if (typeof value !== 'string') continue;
      const hint = vocabularyHintForPath(field, value);
      if (!hint) continue;
      const isValid = (hint.validValues as readonly string[]).includes(value) || !!sessionValues[field]?.has(value);
      if (!isValid) violations.push({ opIndex, opType, field, hint });
    }
  });
  return violations;
}

/**
 * Semantic alias suggestions for common LLM guesses on built-in relationOptions keys.
 * Every suggested target is verified against the relation's allowed keys before emitting.
 */
export const RELATION_OPTION_SEMANTIC_ALIASES: Readonly<Record<string, Readonly<Record<string, string>>>> = {
  orbits: {
    angle: 'phaseDegrees',
    startAngle: 'phaseDegrees',
    angleDegrees: 'phaseDegrees',
    dir: 'direction',
    dist: 'radius',
    r: 'radius',
  },
  time_expression: {
    expr: 'expression',
    formula: 'expression',
    prop: 'property',
    base: 'baseValue',
  },
  phase_wave: {
    amp: 'amplitude',
    freq: 'period',
    prop: 'property',
    waveLength: 'wavelength',
  },
  follows: {
    smooth: 'smoothing',
    damping: 'smoothing',
    distance: 'offset',
    delaySeconds: 'delay',
  },
  attached_to: {
    smooth: 'smoothing',
    damping: 'smoothing',
    distance: 'offset',
    delaySeconds: 'delay',
  },
  points_at: {
    angle: 'offset_angle',
    angleOffset: 'offset_angle',
    smooth: 'smoothing',
  },
  maintains_distance: {
    dist: 'distance',
  },
  beside: {
    spacing: 'gap',
    margin: 'gap',
  },
  on_top_of: {
    spacing: 'gap',
    margin: 'gap',
  },
  below: {
    spacing: 'gap',
    margin: 'gap',
  },
  inside: {
    inset: 'padding',
    margin: 'padding',
  },
  centered_on: {
    dx: 'offsetX',
    dy: 'offsetY',
    x: 'offsetX',
    y: 'offsetY',
  },
  staggered_with: {
    delay: 'stagger',
    totalDuration: 'amount',
  },
  moves_along_path: {
    points: 'path',
    loop: 'closed',
  },
  driven_by: {
    from: 'targetProperty',
    to: 'sourceProperty',
    scale: 'multiplier',
    mult: 'multiplier',
  },
  bounds_to: {
    margin: 'padding',
  },
  grows_from: {
    anchor: 'origin',
    dur: 'duration',
  },
  wave_through: {
    amp: 'amplitude',
    freq: 'frequency',
    dur: 'duration',
  },
  wiggle: {
    amp: 'amplitude',
    freq: 'frequency',
    prop: 'property',
  },
};

const GLOBAL_RELATION_OPTION_ALIASES: Readonly<Record<string, string>> = {
  start: 'startTime',
  end: 'endTime',
  dur: 'duration',
  targetProperty: 'property',
};

export interface RelationOptionViolation {
  key: string;
  suggestion: string | null;
  validKeys: readonly string[];
  message: string;
}

export interface BatchRelationOptionViolation extends RelationOptionViolation {
  opIndex: number;
  relationType: string;
}

/**
 * Validate relationOptions / params keys for a built-in relationType against
 * RELATION_PARAM_KEYS[relationType] + RELATION_LOOP_PARAMS (+ glob-injected keys).
 * Unknown / custom relationTypes return [] so custom relations pass through.
 */
export function validateRelationOptionKeys(
  relationType: string,
  options: Record<string, unknown> | undefined | null,
  opts?: { isGlob?: boolean },
): RelationOptionViolation[] {
  if (!options || typeof options !== 'object' || Array.isArray(options)) return [];
  const paramKeys = RELATION_PARAM_KEYS[relationType];
  if (!paramKeys) return [];

  const allowedKeys = [
    ...paramKeys,
    ...RELATION_LOOP_PARAMS,
    ...(opts?.isGlob ? ['index', 'count', 'pattern'] : []),
  ];
  const allowedSet = new Set(allowedKeys);
  const relAliases = RELATION_OPTION_SEMANTIC_ALIASES[relationType];
  const violations: RelationOptionViolation[] = [];

  for (const key of Object.keys(options)) {
    if (key.startsWith('_') || allowedSet.has(key)) continue;
    const semantic = relAliases?.[key] ?? GLOBAL_RELATION_OPTION_ALIASES[key];
    const suggestion = (semantic && allowedSet.has(semantic))
      ? semantic
      : suggestTypo(key, allowedKeys);
    violations.push({
      key,
      suggestion,
      validKeys: allowedKeys,
      message: `Unknown relation option "${key}" on "${relationType}"${suggestion ? ` — did you mean "${suggestion}"?` : ''}. Valid keys: ${allowedKeys.join(', ')}.`,
    });
  }

  return violations;
}

/**
 * Detect invalid relationOptions keys across batch `relation` operations.
 */
export function detectBatchRelationOptionViolations(
  operations: ReadonlyArray<Record<string, unknown>>,
): BatchRelationOptionViolation[] {
  const violations: BatchRelationOptionViolation[] = [];
  operations.forEach((op, opIndex) => {
    if (op.type !== 'relation') return;
    const relationType = typeof op.relationType === 'string' ? op.relationType : '';
    if (!relationType) return;
    const options = op.relationOptions;
    if (!options || typeof options !== 'object' || Array.isArray(options)) return;
    const isGlob = typeof op.sourceId === 'string' && op.sourceId.includes('*');
    for (const v of validateRelationOptionKeys(relationType, options as Record<string, unknown>, { isGlob })) {
      violations.push({
        opIndex,
        relationType,
        ...v,
      });
    }
  });
  return violations;
}
