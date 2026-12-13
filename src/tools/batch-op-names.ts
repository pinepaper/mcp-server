/**
 * A batch op takes the names its standalone tool takes.
 *
 * Each op type grew its own prefixed names (relationOptions, effectParams, generatorParams, maskPreset …) while the
 * standalone tools say params / options / preset / region, and pinepaper_animate takes intensity / speed / delay at
 * its top level. An agent that learned one tool writes the other's names, and untranslated the value would be dropped:
 * reported as an ignored argument at best, and in silence where the name belongs to another op type (`speed` on an
 * animate op, `preset` on a mask op).
 *
 * So the batch translates them before anything runs, and the reply lists each translation. The batch's own name
 * wins when both are given: the other one is left in place, where the ignored-argument check reports it.
 */

/** Op-level renames: the standalone tool's name → the batch op's name. */
export const BATCH_OP_RENAMES: Readonly<Record<string, Readonly<Record<string, string>>>> = Object.freeze({
  relation: Object.freeze({ params: 'relationOptions' }),
  apply_effect: Object.freeze({ params: 'effectParams' }),
  apply_mask: Object.freeze({ preset: 'maskPreset', options: 'maskOptions' }),
  execute_generator: Object.freeze({ params: 'generatorParams', region: 'generatorRegion' }),
});

/** pinepaper_animate's names → the engine's, which the batch hands to app.animate as they are. */
export const ANIMATION_OPTION_NAMES: Readonly<Record<string, string>> = Object.freeze({
  speed: 'animationSpeed',
  intensity: 'animationIntensity',
  delay: 'animationDelay',
  waveform: 'animationWaveform',
  origin: 'animationOrigin',
});

/**
 * Not folded into a modify op's properties: what the op reads at its top level, and pinepaper_modify_item's other
 * arguments, which the batch op does not support (folded, they would become property writes; left, the
 * ignored-argument check names them). Any other key is a change to the item, as on create.
 */
const MODIFY_NOT_PROPERTIES = new Set(['type', 'itemId', 'properties', 'position', '_step', 'id',
  'data', 'atTime', 'easing', 'screenSpace', 'stepTiming', 'counter']);

type Op = Record<string, unknown>;
const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);

const ITEM_TYPE_ALIAS_OPS = new Set(['create', 'create_many', 'ring', 'grid', 'orbit']);

export const ITEM_TYPE_ALIASES: Readonly<Record<string, string>> = Object.freeze({
  rect: 'rectangle',
  rounded_rect: 'rectangle',
  roundedRect: 'rectangle',
});

export const OP_TYPE_ALIASES: Readonly<Record<string, string>> = Object.freeze({
  setCanvasSize: 'set_canvas_size',
  resize_canvas: 'set_canvas_size',
  resizeCanvas: 'set_canvas_size',
  canvas_size: 'set_canvas_size',
  setBackground: 'set_background',
  background: 'set_background',
  createMany: 'create_many',
  keyframeAnimate: 'keyframe_animate',
  addRelation: 'relation',
  add_relation: 'relation',
  executeGenerator: 'execute_generator',
  applyEffect: 'apply_effect',
  applyMask: 'apply_mask',
  addFilter: 'add_filter',
  playTimeline: 'play_timeline',
  createItem: 'create',
});

export function normalizeBatchOperationNames(args: Record<string, unknown>): { args: Record<string, unknown>; renamed: string[]; dropped: string[] } {
  if (!Array.isArray(args.operations)) return { args, renamed: [], dropped: [] };
  const renamed: string[] = [];
  const dropped: string[] = [];
  const operations = (args.operations as unknown[]).map((raw, i) => {
    if (!isObj(raw)) return raw;
    const op: Op = { ...raw };
    const at = `operations[${i}]`;
    if (typeof op.type === 'string') {
      const mappedType = OP_TYPE_ALIASES[op.type];
      if (mappedType) {
        const origType = op.type;
        op.type = mappedType;
        renamed.push(`${at}.type "${origType}" → "${mappedType}"`);
      }
    }
    const type = typeof op.type === 'string' ? op.type : 'create';
    for (const nk of ['width', 'height', 'duration'] as const) {
      const v = op[nk];
      if (typeof v === 'string' && v.trim() !== '') {
        const parsed = Number(v);
        if (Number.isFinite(parsed)) {
          op[nk] = parsed;
          renamed.push(`${at}.${nk} string → number`);
        }
      }
    }
    const move = (from: string, to: string) => {
      if (op[from] === undefined || op[to] !== undefined) return;
      op[to] = op[from];
      delete op[from];
      renamed.push(`${at}.${from} → ${to}`);
    };
    for (const [from, to] of Object.entries(BATCH_OP_RENAMES[type] ?? {})) move(from, to);

    if (ITEM_TYPE_ALIAS_OPS.has(type) && typeof op.itemType === 'string') {
      const mapped = ITEM_TYPE_ALIASES[op.itemType];
      if (mapped) {
        const orig = op.itemType;
        op.itemType = mapped;
        renamed.push(`${at}.itemType "${orig}" → "${mapped}"`);
      }
    }

    // A `_` key in a relation's parameters is the studio's working state, never a parameter (the engine drops them all at
    // its own save boundary). An update op writes what it is given into the live relation, and the engine only fills an
    // empty slot, so a copied snapshot of its registry would replace the live one for good.
    if (type === 'relation' && isObj(op.relationOptions)) {
      const kept = Object.entries(op.relationOptions).filter(([k]) => {
        if (!k.startsWith('_')) return true;
        dropped.push(`${at}.relationOptions.${k}`);
        return false;
      });
      if (kept.length !== Object.keys(op.relationOptions).length) op.relationOptions = Object.fromEntries(kept);
    }

    if (type === 'animate') {
      const opts: Record<string, unknown> = isObj(op.animationOptions) ? { ...op.animationOptions } : {};
      let changed = false;
      for (const [short, long] of Object.entries(ANIMATION_OPTION_NAMES)) {
        if (opts[short] !== undefined && opts[long] === undefined) {
          opts[long] = opts[short];
          delete opts[short];
          renamed.push(`${at}.animationOptions.${short} → animationOptions.${long}`);
          changed = true;
        }
        if (op[short] !== undefined && opts[long] === undefined) {
          opts[long] = op[short];
          delete op[short];
          renamed.push(`${at}.${short} → animationOptions.${long}`);
          changed = true;
        }
      }
      if (changed) op.animationOptions = opts;
    }

    if (type === 'modify') {
      const props: Record<string, unknown> = isObj(op.properties) ? { ...op.properties } : {};
      let changed = false;
      for (const k of Object.keys(op)) {
        if (MODIFY_NOT_PROPERTIES.has(k) || op[k] === undefined || props[k] !== undefined) continue;
        props[k] = op[k];
        delete op[k];
        renamed.push(`${at}.${k} → properties.${k}`);
        changed = true;
      }
      if (changed) op.properties = props;
    }

    if (type === 'add_filter') {
      if (op.filterType === undefined) {
        if (typeof op.filter === 'string' && op.filter.trim()) {
          op.filterType = op.filter.trim();
          delete op.filter;
          renamed.push(`${at}.filter → filterType`);
        } else if (typeof op.name === 'string' && op.name.trim()) {
          op.filterType = op.name.trim();
          delete op.name;
          renamed.push(`${at}.name → filterType`);
        } else if (isObj(op.params)) {
          for (const k of ['filterType', 'type', 'filter'] as const) {
            const v = op.params[k];
            if (typeof v === 'string' && v.trim()) {
              const rest = { ...op.params };
              delete rest[k];
              op.params = rest;
              op.filterType = v.trim();
              renamed.push(`${at}.params.${k} → filterType`);
              break;
            }
          }
        }
      }
      const fParams: Record<string, unknown> = isObj(op.params) ? { ...op.params } : {};
      let fParamsChanged = false;
      for (const k of ['amount', 'radius', 'intensity', 'strength', 'threshold', 'softness', 'color', 'quality', 'blur'] as const) {
        if (op[k] !== undefined && fParams[k] === undefined) {
          fParams[k] = op[k];
          delete op[k];
          renamed.push(`${at}.${k} → params.${k}`);
          fParamsChanged = true;
        }
      }
      if (typeof op.filterType === 'string' && ['bloom', 'vignette'].includes(op.filterType.toLowerCase()) && fParams.amount === undefined) {
        if (fParams.intensity !== undefined) {
          fParams.amount = fParams.intensity;
          delete fParams.intensity;
          renamed.push(`${at}.params.intensity → params.amount`);
          fParamsChanged = true;
        } else if (fParams.strength !== undefined) {
          fParams.amount = fParams.strength;
          delete fParams.strength;
          renamed.push(`${at}.params.strength → params.amount`);
          fParamsChanged = true;
        }
      }
      if (fParamsChanged) op.params = fParams;
    }
    return op;
  });
  return renamed.length || dropped.length ? { args: { ...args, operations }, renamed, dropped } : { args, renamed, dropped };
}

/** The same rule for the other tools that take a relation's parameters from the caller. */
export function dropPrivateRelationParams(toolName: string, args: Record<string, unknown>): { args: Record<string, unknown>; dropped: string[] } {
  const dropped: string[] = [];
  const clean = (params: unknown, at: string): unknown => {
    if (!isObj(params)) return params;
    const kept = Object.entries(params).filter(([k]) => {
      if (!k.startsWith('_')) return true;
      dropped.push(`${at}.${k}`);
      return false;
    });
    return kept.length === Object.keys(params).length ? params : Object.fromEntries(kept);
  };
  if (toolName === 'pinepaper_add_relation') {
    const params = clean(args.params, 'params');
    return dropped.length ? { args: { ...args, params }, dropped } : { args, dropped };
  }
  if (toolName === 'pinepaper_create_scene' && Array.isArray(args.relations)) {
    const relations = (args.relations as unknown[]).map((r, i) => (isObj(r) && isObj(r.params) ? { ...r, params: clean(r.params, `relations[${i}].params`) } : r));
    return dropped.length ? { args: { ...args, relations }, dropped } : { args, dropped };
  }
  return { args, dropped };
}

export const RENAMED_ARGUMENTS_META_KEY = 'pinepaper.studio/renamedArguments';

/** The reply's line for what was translated, so a name that changed never changes in silence. */
export function renamedArgumentsNote(renamed: string[]): string {
  const shown = renamed.slice(0, 20);
  return `Read under the batch op's own names: ${shown.join(', ')}${renamed.length > shown.length ? ` (and ${renamed.length - shown.length} more)` : ''}.`;
}
