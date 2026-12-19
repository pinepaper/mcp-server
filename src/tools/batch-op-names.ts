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
  set_background: Object.freeze({ value: 'backgroundColor', color: 'backgroundColor' }),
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

const CAMERA_OPTION_KEYS = ['keyframes', 'duration', 'loop', 'easing', 'zoom', 'focus', 'pan', 'tilt', 'pitch', 'yaw', 'mode', 'easingFunction'] as const;

export const COMPACT_OP_TYPE_ALIASES: Readonly<Record<string, string>> = Object.freeze({
  size: 'set_canvas_size',
  bg: 'set_background',
  add: 'create',
  many: 'create_many',
  kf: 'keyframe_animate',
  rel: 'relation',
  mod: 'modify',
  filt: 'add_filter',
  img: 'import_image',
  svg: 'import_svg',
  vid: 'import_video',
});

const TARGET_ALIAS_OPS = new Set(['keyframe_animate', 'modify', 'add_filter', 'apply_effect', 'delete']);
const FILTER_ENVELOPE_KEYS = new Set(['type', 'filterType', 'filter', 'name', 'effect', 'itemId', 'itemIds', 'layer', 'namePattern', 'params', '_step', 'id']);
const FILTER_FLAT_PARAM_KEYS = new Set([
  'intensity', 'value', 'radius', 'amount', 'strength', 'blur', 'stdDeviation',
  'monochrome', 'grainSize', 'refresh', 'seed', 'blend', 'color', 'falloff',
  'blendMode', 'levels', 'hue', 'saturation', 'lightness', 'size', 'angle',
  'pixelSize', 'threshold', 'range', 'frequencyX', 'frequencyY', 'octaves',
  'density', 'scale', 'amplitude', 'frequency', 'speed', 'stripHeight',
]);
const MEDIA_OP_TYPES = new Set(['import_image', 'import_svg', 'import_video']);
const MEDIA_LIFT_KEYS = [
  'name', 'opacity', 'blendMode', 'scale', 'rotation', 'maxWidth', 'maxHeight', 'width', 'height',
  'fit', 'loop', 'mask', 'smoothing', 'maxEdge', 'nativeSize', 'imageStart', 'source', 'timeOffset',
  'clipInPoint', 'clipOutPoint', 'shadowBlur', 'shadowColor', 'shadowOffset',
] as const;
const DIRECT_SHAPE_OP_TYPES = new Set([
  'rectangle', 'rect', 'rounded_rect', 'roundedrect', 'circle', 'ellipse', 'text', 'path', 'star',
  'triangle', 'polygon', 'line', 'arc', 'hexagon', 'diamond', 'arrow', 'heart',
  'shader', 'pond', 'lake', 'ocean', 'liquid', 'water',
]);
const CREATE_MEDIA_TYPE_MAP: Readonly<Record<string, 'import_image' | 'import_svg' | 'import_video'>> = Object.freeze({
  image: 'import_image',
  img: 'import_image',
  gif: 'import_image',
  svg: 'import_svg',
  video: 'import_video',
  mp4: 'import_video',
});

const CREATE_SHADER_SHORTHAND_MAP: Readonly<Record<string, { shader: string; shaderStyle?: string }>> = Object.freeze({
  pond: { shader: 'pond' },
  'schema:pond': { shader: 'pond' },
  'pp:pond': { shader: 'pond' },
  lake: { shader: 'lake' },
  'schema:lakebodyofwater': { shader: 'lake' },
  'pp:lake': { shader: 'lake' },
  ocean: { shader: 'ocean' },
  sea: { shader: 'ocean' },
  'schema:oceanbodyofwater': { shader: 'ocean' },
  'schema:seabodyofwater': { shader: 'ocean' },
  'pp:ocean': { shader: 'ocean' },
  'pp:sea': { shader: 'ocean' },
  water: { shader: 'water', shaderStyle: 'pbr' },
  river: { shader: 'water', shaderStyle: 'pbr' },
  waterfall: { shader: 'water', shaderStyle: 'pbr' },
  canal: { shader: 'water', shaderStyle: 'pbr' },
  'schema:bodyofwater': { shader: 'water', shaderStyle: 'pbr' },
  'schema:riverbodyofwater': { shader: 'water', shaderStyle: 'pbr' },
  'schema:waterfall': { shader: 'water', shaderStyle: 'pbr' },
  'schema:canal': { shader: 'water', shaderStyle: 'pbr' },
  'pp:bodyofwater': { shader: 'water', shaderStyle: 'pbr' },
  'pp:river': { shader: 'water', shaderStyle: 'pbr' },
  'pp:waterfall': { shader: 'water', shaderStyle: 'pbr' },
  'pp:canal': { shader: 'water', shaderStyle: 'pbr' },
  liquid: { shader: 'liquid' },
  'pp:liquidsurface': { shader: 'liquid' },
  'schema:substance': { shader: 'liquid' },
});

const FLAT_CREATE_PROP_KEYS = new Set([
  'width', 'height', 'radius', 'radius1', 'radius2', 'points', 'sides',
  'color', 'fillColor', 'fillOpacity', 'strokeColor', 'strokeWidth', 'strokeCap', 'strokeJoin',
  'dashArray', 'dashOffset', 'opacity', 'blendMode', 'shadowBlur', 'shadowColor', 'shadowOffset',
  'cornerRadius', 'content', 'fontSize', 'fontFamily', 'fontWeight', 'letterSpacing', 'lineHeight',
  'anchor', 'justification', 'textAlign', 'maxWidth', 'pathData', 'segments', 'closed', 'smooth',
  'name', 'id', 'rotation', 'scale', 'scaleX', 'scaleY', 'visible', 'trimStart', 'trimEnd',
  'startAngle', 'endAngle', 'from', 'to', 'bornAt', 'ttl', 'src', 'imageUrl', 'videoUrl', 'url', 'svgString',
  'shader', 'shaderStyle', 'shaderPalette', 'shaderSpeed', 'shaderIntensity', 'shaderSunX', 'shaderOffsetX', 'shaderTint',
  'ior', 'roughness', 'metalness', 'clarity', 'caustics', 'foam', 'ripples', 'chop', 'edgeFeather',
  'shallowColor', 'deepColor', 'skyColor', 'glintColor', 'behind',
]);

export function normalizeBatchOperationNames(args: Record<string, unknown>): { args: Record<string, unknown>; renamed: string[]; dropped: string[] } {
  if (!Array.isArray(args.operations)) return { args, renamed: [], dropped: [] };
  const renamed: string[] = [];
  const dropped: string[] = [];
  const operations = (args.operations as unknown[]).map((raw, i) => {
    if (!isObj(raw)) return raw;
    const op: Op = { ...raw };
    const rawType = typeof op.type === 'string' ? op.type : 'create';
    const at = `operations[${i}]`;
    const shortMapped = COMPACT_OP_TYPE_ALIASES[rawType];
    let type = shortMapped ?? rawType;
    if (shortMapped) {
      op.type = shortMapped;
      renamed.push(`${at}.type "${rawType}" → "${shortMapped}"`);
    }
    if (DIRECT_SHAPE_OP_TYPES.has(type.toLowerCase())) {
      const orig = type;
      op.type = 'create';
      op.itemType = typeof op.itemType === 'string' && op.itemType ? op.itemType : orig;
      type = 'create';
      renamed.push(`${at}.type "${orig}" → create(${op.itemType})`);
    }
    if (type === 'timeline' && Array.isArray(op.tweens)) {
      op.tweens = op.tweens.map((rawTw, ti) => {
        if (!isObj(rawTw)) return rawTw;
        const tw: Op = { ...rawTw };
        const from = isObj(tw.from) ? { ...tw.from } : null;
        const vars = isObj(tw.vars) ? { ...tw.vars } : null;
        const objs: Op[] = [from, vars, tw].filter((x): x is Op => x !== null);
        const hasScale = objs.some((o) => o.scale !== undefined);
        const hasAxisScale = objs.some((o) => o.scaleX !== undefined || o.scaleY !== undefined);
        if (hasScale && hasAxisScale) {
          for (const o of objs) {
            if (o.scale !== undefined) {
              if (o.scaleX === undefined) o.scaleX = o.scale;
              if (o.scaleY === undefined) o.scaleY = o.scale;
              delete o.scale;
            }
          }
          if (from) tw.from = from;
          if (vars) tw.vars = vars;
          renamed.push(`${at}.tweens[${ti}].scale → scaleX/scaleY`);
        }
        return tw;
      });
    }
    if (type === 'keyframe_animate' && op.keys !== undefined && op.keyframes !== undefined) {
      if (Array.isArray(op.keyframes) && op.keyframes.length > 0) {
        delete op.keys;
        renamed.push(`${at}.keys dropped (keyframes provided)`);
      } else {
        delete op.keyframes;
        renamed.push(`${at}.keyframes dropped (keys provided)`);
      }
    }
    // target → itemId alias for action ops
    if (TARGET_ALIAS_OPS.has(type) && op.target !== undefined && op.itemId === undefined && typeof op.target === 'string') {
      op.itemId = op.target;
      delete op.target;
      renamed.push(`${at}.target → itemId`);
    }
    // Auto-normalize create { itemType: 'image'|'gif'|'svg'|'video', src|url|svgString } → import_image/svg/video
    if (type === 'create' && typeof op.itemType === 'string') {
      const mTarget = CREATE_MEDIA_TYPE_MAP[op.itemType.toLowerCase()];
      if (mTarget) {
        const p = isObj(op.properties) ? op.properties : {};
        const src = op.url ?? op.src ?? op.filePath ?? p.url ?? p.src ?? p.filePath;
        const svgStr = op.svgString ?? p.svgString;
        if (src !== undefined || (mTarget === 'import_svg' && svgStr !== undefined)) {
          const mediaOp: Op = { type: mTarget };
          if (op.position !== undefined) mediaOp.position = op.position;
          if (src !== undefined) mediaOp.url = String(src);
          if (mTarget === 'import_svg' && svgStr !== undefined) mediaOp.svgString = String(svgStr);
          const pick = (k: string) => (op[k] !== undefined ? op[k] : p[k]);
          for (const k of ['maxWidth', 'maxHeight', 'scale', 'rotation', 'opacity', 'blendMode', 'name', 'fit', 'loop', 'mask', 'smoothing', 'maxEdge', 'nativeSize', 'imageStart', 'source', 'timeOffset', 'clipInPoint', 'clipOutPoint']) {
            const v = pick(k);
            if (v !== undefined) mediaOp[k] = v;
          }
          if (mediaOp.maxWidth === undefined && pick('width') !== undefined) mediaOp.maxWidth = pick('width');
          if (mediaOp.maxHeight === undefined && pick('height') !== undefined) mediaOp.maxHeight = pick('height');
          if (op._step !== undefined) mediaOp._step = op._step;
          renamed.push(`${at}.create(${op.itemType}) → ${mTarget}`);
          return mediaOp;
        }
      }
      const sTarget = CREATE_SHADER_SHORTHAND_MAP[op.itemType.toLowerCase()];
      if (sTarget) {
        const nextProps: Record<string, unknown> = isObj(op.properties) ? { ...op.properties } : {};
        if (nextProps.shader === undefined) nextProps.shader = sTarget.shader;
        if (sTarget.shaderStyle && nextProps.shaderStyle === undefined && op.shaderStyle === undefined) {
          nextProps.shaderStyle = sTarget.shaderStyle;
        }
        const hasEdgeFeather = nextProps.edgeFeather !== undefined || op.edgeFeather !== undefined;
        if (nextProps.behind === undefined && op.behind === undefined) nextProps.behind = !hasEdgeFeather;
        renamed.push(`${at}.create(${op.itemType}) → shader(${sTarget.shader})`);
        op.itemType = 'shader';
        op.properties = nextProps;
      }
    }
    // src / filePath → url on media batch ops
    if (MEDIA_OP_TYPES.has(type)) {
      if (op.url === undefined && op.src !== undefined) {
        op.url = op.src;
        delete op.src;
        renamed.push(`${at}.src → url`);
      }
      if (op.url === undefined && op.filePath !== undefined) {
        op.url = op.filePath;
        delete op.filePath;
        renamed.push(`${at}.filePath → url`);
      }
      if (isObj(op.properties)) {
        const mp = op.properties;
        for (const k of MEDIA_LIFT_KEYS) {
          if (mp[k] !== undefined && op[k] === undefined) {
            op[k] = mp[k];
            delete mp[k];
            renamed.push(`${at}.properties.${k} → ${k}`);
          }
        }
        if (Object.keys(mp).length === 0) {
          delete op.properties;
        }
      }
      if (type === 'import_image' || type === 'import_svg') {
        if (op.maxWidth === undefined && op.width !== undefined) {
          op.maxWidth = op.width;
          delete op.width;
          renamed.push(`${at}.width → maxWidth`);
        }
        if (op.maxHeight === undefined && op.height !== undefined) {
          op.maxHeight = op.height;
          delete op.height;
          renamed.push(`${at}.height → maxHeight`);
        }
      }
    }
    // Standalone pinepaper_camera_animate alias → canonical batch relation(camera_animates)
    if (type === 'camera_animate' || type === 'camera_animates') {
      const baseOpts = isObj(op.relationOptions)
        ? { ...op.relationOptions }
        : (isObj(op.params) ? { ...op.params } : (isObj(op.options) ? { ...op.options } : {}));
      for (const k of CAMERA_OPTION_KEYS) {
        if (op[k] !== undefined && baseOpts[k] === undefined) baseOpts[k] = op[k];
      }
      const normalized: Op = {
        type: 'relation',
        sourceId: 'camera',
        relationType: 'camera_animates',
        relationOptions: baseOpts,
      };
      if (op._step !== undefined) normalized._step = op._step;
      if (op.id !== undefined) normalized.id = op.id;
      renamed.push(`${at}.type "${type}" → relation(camera_animates)`);
      return normalized;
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

    if (type === 'add_filter') {
      for (const alias of ['filter', 'name', 'effect']) {
        if (op.filterType === undefined && typeof op[alias] === 'string' && op[alias]) {
          op.filterType = op[alias];
          delete op[alias];
          renamed.push(`${at}.${alias} → filterType`);
        }
      }
      const fparams: Record<string, unknown> = isObj(op.params) ? { ...op.params } : {};
      let fChanged = false;
      for (const k of Object.keys(op)) {
        if (FILTER_ENVELOPE_KEYS.has(k) || !FILTER_FLAT_PARAM_KEYS.has(k) || op[k] === undefined || fparams[k] !== undefined) continue;
        fparams[k] = op[k];
        delete op[k];
        renamed.push(`${at}.${k} → params.${k}`);
        fChanged = true;
      }
      if (fChanged) op.params = fparams;
    }
    if (type === 'create') {
      const props: Record<string, unknown> = isObj(op.properties) ? { ...op.properties } : {};
      let changed = false;
      for (const k of Object.keys(op)) {
        if (!FLAT_CREATE_PROP_KEYS.has(k) || op[k] === undefined || props[k] !== undefined) continue;
        props[k] = op[k];
        delete op[k];
        renamed.push(`${at}.${k} → properties.${k}`);
        changed = true;
      }
      if (changed) op.properties = props;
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
