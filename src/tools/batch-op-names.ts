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

import { RELATION_PARAM_KEYS } from './engine-lists.js';

/** Op-level renames: the standalone tool's name → the batch op's name. */
export const BATCH_OP_RENAMES: Readonly<Record<string, Readonly<Record<string, string>>>> = Object.freeze({
  set_background: Object.freeze({ value: 'backgroundColor', color: 'backgroundColor' }),
  relation: Object.freeze({ params: 'relationOptions', options: 'relationOptions' }),
  apply_effect: Object.freeze({ params: 'effectParams', options: 'effectParams' }),
  apply_mask: Object.freeze({ preset: 'maskPreset', options: 'maskOptions' }),
  execute_generator: Object.freeze({ params: 'generatorParams', region: 'generatorRegion' }),
  group: Object.freeze({ name: 'groupName' }),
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
  rig: 'rigging',
});

const TARGET_ALIAS_OPS = new Set(['keyframe_animate', 'modify', 'add_filter', 'apply_effect', 'delete', 'animate', 'apply_mask', 'pattern']);
const RELATION_ENVELOPE_KEYS = new Set([
  'type', 'op', 'relationType', 'relation', 'sourceId', 'source', 'from',
  'targetId', 'target', 'to', 'relationOptions', 'params', 'options',
  'update', 'id', 'itemId', '_step',
]);
const UNIVERSAL_RELATION_WINDOW_KEYS = new Set(['startTime', 'endTime', 'window', 'autoRemove']);
const TIME_EXPR_PROPS = new Set([
  'x', 'y', 'rotation', 'opacity', 'scale', 'scaleX', 'scaleY', 'strokeWidth', 'trimEnd',
]);
const RELATION_OPTION_ALIASES: Readonly<Record<string, string>> = Object.freeze({
  expr: 'expression',
  formula: 'expression',
  prop: 'property',
  base: 'baseValue',
});
const IMAGE_EXT_RE = /\.(?:gif|webp|apng|png|jpe?g)$/i;
const IMAGE_DATA_RE = /^data:image\//i;
/** An image by its file ending (what follows the first ? or # is not part of the name) or as image data. */
export function isImageUrl(url: string): boolean {
  const u = url.trim();
  return IMAGE_DATA_RE.test(u) || IMAGE_EXT_RE.test(u.split(/[?#]/, 1)[0]!);
}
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
  'shader', 'caustics', 'pond', 'lake', 'ocean', 'liquid', 'water',
]);
const CREATE_MEDIA_TYPE_MAP: Readonly<Record<string, 'import_image' | 'import_svg' | 'import_video'>> = Object.freeze({
  image: 'import_image',
  img: 'import_image',
  gif: 'import_image',
  svg: 'import_svg',
  video: 'import_video',
  mp4: 'import_video',
});

const CREATE_SHADER_SHORTHAND_MAP: Readonly<Record<string, { shader: string; shaderStyle?: string; behind?: boolean }>> = Object.freeze({
  caustics: { shader: 'caustics', behind: false },
  'pp:causticsfield': { shader: 'caustics', behind: false },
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
});

const FLAT_CREATE_PROP_KEYS = new Set([
  'width', 'height', 'radius', 'radius1', 'radius2', 'points', 'sides',
  'color', 'fill', 'fillColor', 'fillOpacity', 'strokeColor', 'strokeWidth', 'strokeCap', 'strokeJoin',
  'dashArray', 'dashOffset', 'opacity', 'blendMode', 'shadowBlur', 'shadowColor', 'shadowOffset', 'shadowOffsetX', 'shadowOffsetY',
  'cornerRadius', 'borderRadius', 'content', 'fontSize', 'fontFamily', 'fontWeight', 'letterSpacing', 'lineHeight',
  'anchor', 'pivot', 'zIndex', 'justification', 'textAlign', 'maxWidth', 'pathData', 'segments', 'closed', 'smooth',
  'name', 'id', 'rotation', 'scale', 'scaleX', 'scaleY', 'scaling', 'visible', 'trimStart', 'trimEnd', 'trimOffset',
  'startAngle', 'endAngle', 'from', 'to', 'bornAt', 'ttl', 'src', 'imageUrl', 'videoUrl', 'url', 'svgString',
  'shader', 'shaderStyle', 'shaderPalette', 'shaderSpeed', 'shaderIntensity', 'shaderSunX', 'shaderOffsetX', 'shaderTint',
  'ior', 'roughness', 'metalness', 'clarity', 'caustics', 'foam', 'ripples', 'chop', 'edgeFeather', 'dispersion',
  'shallowColor', 'deepColor', 'skyColor', 'glintColor', 'behind',
  'glass', 'motionBlur', 'rgbSplit', 'onionSkin', 'waterReflect', 'reflect', 'relight',
  'paintedMedium', 'goo', 'stepTiming', 'counter',
  'wordSpacing', 'textTransform', 'textDecoration', 'justify',
]);

export function normalizeBatchOperationNames(args: Record<string, unknown>): { args: Record<string, unknown>; renamed: string[]; dropped: string[] } {
  if (!Array.isArray(args.operations)) return { args, renamed: [], dropped: [] };
  const renamed: string[] = [];
  const dropped: string[] = [];
  const normalizePropertyAliases = (props: Op, atPath: string): boolean => {
    let changed = false;
    // The CSS name for rounded corners.
    if (props.borderRadius !== undefined && props.cornerRadius === undefined) {
      props.cornerRadius = props.borderRadius;
      delete props.borderRadius;
      renamed.push(`${atPath}.borderRadius → cornerRadius`);
      changed = true;
    } else if (props.borderRadius !== undefined) {
      // Both names for one setting: the studio's own wins, and the batch is not refused over it.
      renamed.push(`${atPath}.borderRadius → cornerRadius (both given: cornerRadius is used)`);
      delete props.borderRadius;
      changed = true;
    }
    if (props.justify !== undefined && props.justification === undefined) {
      if (typeof props.justify === 'string' && props.justify.trim()) {
        props.justification = props.justify;
        delete props.justify;
        renamed.push(`${atPath}.justify → justification`);
        changed = true;
      } else if (props.justify === true) {
        props.justification = 'justify';
        delete props.justify;
        renamed.push(`${atPath}.justify → justification`);
        changed = true;
      }
    }
    if (props.scaling !== undefined) {
      const sc = props.scaling;
      let sx: number | undefined;
      let sy: number | undefined;
      if (Array.isArray(sc) && sc.length >= 2) {
        if (typeof sc[0] === 'number' && Number.isFinite(sc[0])) sx = sc[0];
        if (typeof sc[1] === 'number' && Number.isFinite(sc[1])) sy = sc[1];
      } else if (isObj(sc)) {
        if (typeof sc.x === 'number' && Number.isFinite(sc.x)) sx = sc.x;
        if (typeof sc.y === 'number' && Number.isFinite(sc.y)) sy = sc.y;
      }
      if (sx !== undefined || sy !== undefined) {
        if (sx !== undefined && props.scaleX === undefined) props.scaleX = sx;
        if (sy !== undefined && props.scaleY === undefined) props.scaleY = sy;
        delete props.scaling;
        renamed.push(`${atPath}.scaling → scaleX/scaleY`);
        changed = true;
      }
    }
    if (Array.isArray(props.scale) && props.scale.length === 2 && props.scale.every((el) => typeof el === 'number' && Number.isFinite(el))) {
      const [sx, sy] = props.scale as [number, number];
      if (props.scaleX === undefined) props.scaleX = sx;
      if (props.scaleY === undefined) props.scaleY = sy;
      delete props.scale;
      renamed.push(`${atPath}.scale → scaleX/scaleY`);
      changed = true;
    }
    if (isObj(props.scale)) {
      const sc = props.scale;
      const sx = typeof sc.x === 'number' && Number.isFinite(sc.x) ? sc.x : undefined;
      const sy = typeof sc.y === 'number' && Number.isFinite(sc.y) ? sc.y : undefined;
      if (sx !== undefined || sy !== undefined) {
        if (sx !== undefined && props.scaleX === undefined) props.scaleX = sx;
        if (sy !== undefined && props.scaleY === undefined) props.scaleY = sy;
        delete props.scale;
        renamed.push(`${atPath}.scale → scaleX/scaleY`);
        changed = true;
      }
    }
    return changed;
  };
  const normalizeTrackArray = (arr: unknown[], atPath: string): unknown[] =>
    arr.map((rawKf, ki) => {
      if (!isObj(rawKf)) return rawKf;
      const kf: Op = { ...rawKf };
      if (kf.t !== undefined && kf.time === undefined) {
        kf.time = kf.t;
        delete kf.t;
        renamed.push(`${atPath}[${ki}].t → time`);
      }
      const props: Op = isObj(kf.properties) ? { ...kf.properties } : {};
      let moved = false;
      for (const k of Object.keys(kf)) {
        if (k === 'time' || k === 'easing' || k === 'properties' || k === 'ease'
          || k === 'hold' || k === 'interpolation' || k === 'leadIn' || k === 'enterDuration'
          || kf[k] === undefined) continue;
        if (props[k] === undefined) {
          props[k] = kf[k];
          delete kf[k];
          moved = true;
          renamed.push(`${atPath}[${ki}].${k} → properties.${k}`);
        }
      }
      if (normalizePropertyAliases(props, `${atPath}[${ki}].properties`)) moved = true;
      if (moved || !isObj(kf.properties)) kf.properties = props;
      if (kf.ease !== undefined && kf.easing === undefined) {
        kf.easing = kf.ease;
        delete kf.ease;
        renamed.push(`${atPath}[${ki}].ease → easing`);
      }
      return kf;
    });
  const expandMixedScaleInTrack = (arr: unknown[], atPath: string): unknown[] => {
    const hasScale = arr.some((k) => isObj(k) && isObj(k.properties) && (k.properties as Op).scale !== undefined);
    const hasAxis = arr.some((k) => isObj(k) && isObj(k.properties) && ((k.properties as Op).scaleX !== undefined || (k.properties as Op).scaleY !== undefined));
    const hasNegativeScale = arr.some((k) => isObj(k) && isObj(k.properties) && typeof (k.properties as Op).scale === 'number' && ((k.properties as Op).scale as number) < 0);
    if (!hasScale || (!hasAxis && !hasNegativeScale)) return arr;
    renamed.push(`${atPath}.scale → scaleX/scaleY`);
    return arr.map((rawKf) => {
      if (!isObj(rawKf) || !isObj(rawKf.properties)) return rawKf;
      const p: Op = { ...(rawKf.properties as Op) };
      if (p.scale !== undefined) {
        if (p.scaleX === undefined) p.scaleX = p.scale;
        if (p.scaleY === undefined) p.scaleY = p.scale;
        delete p.scale;
      }
      return { ...rawKf, properties: p };
    });
  };
  const normalizeLineSvgCoords = (target: Op, atPath: string, container?: Op): boolean => {
    const src = container ?? target;
    const x1 = src.x1;
    const y1 = src.y1;
    const x2 = src.x2;
    const y2 = src.y2;
    if (
      typeof x1 !== 'number' || !Number.isFinite(x1)
      || typeof y1 !== 'number' || !Number.isFinite(y1)
      || typeof x2 !== 'number' || !Number.isFinite(x2)
      || typeof y2 !== 'number' || !Number.isFinite(y2)
    ) return false;
    const hasFrom = target.from !== undefined || (isObj(target.properties) && target.properties.from !== undefined);
    const hasTo = target.to !== undefined || (isObj(target.properties) && target.properties.to !== undefined);
    if (hasFrom || hasTo) return false;
    if (container) {
      container.from = [x1, y1];
      container.to = [x2, y2];
      delete container.x1;
      delete container.y1;
      delete container.x2;
      delete container.y2;
    } else {
      const nextProps: Op = isObj(target.properties) ? { ...target.properties } : {};
      nextProps.from = [x1, y1];
      nextProps.to = [x2, y2];
      target.properties = nextProps;
      delete target.x1;
      delete target.y1;
      delete target.x2;
      delete target.y2;
    }
    if (target.position === undefined && target.x === undefined && target.y === undefined) {
      target.position = [(x1 + x2) / 2, (y1 + y2) / 2];
    }
    renamed.push(`${atPath}.x1/y1/x2/y2 → from/to`);
    return true;
  };
  const deriveShapeCentroid = (item: Op, shapeType: string): { x: number; y: number } | null => {
    const low = shapeType.toLowerCase();
    if (low === 'line' && item.from !== undefined && item.to !== undefined) {
      const f = Array.isArray(item.from) ? { x: Number(item.from[0]), y: Number(item.from[1]) } : (isObj(item.from) ? { x: Number(item.from.x), y: Number(item.from.y) } : null);
      const t = Array.isArray(item.to) ? { x: Number(item.to[0]), y: Number(item.to[1]) } : (isObj(item.to) ? { x: Number(item.to.x), y: Number(item.to.y) } : null);
      if (f && t && Number.isFinite(f.x) && Number.isFinite(f.y) && Number.isFinite(t.x) && Number.isFinite(t.y)) {
        return { x: (f.x + t.x) / 2, y: (f.y + t.y) / 2 };
      }
    }
    if (low === 'path' && Array.isArray(item.segments) && item.segments.length > 0) {
      let sx = 0, sy = 0, n = 0;
      for (const seg of item.segments) {
        const px = Array.isArray(seg) ? Number(seg[0]) : (isObj(seg) ? Number(seg.x) : NaN);
        const py = Array.isArray(seg) ? Number(seg[1]) : (isObj(seg) ? Number(seg.y) : NaN);
        if (Number.isFinite(px) && Number.isFinite(py)) { sx += px; sy += py; n++; }
      }
      if (n > 0) return { x: sx / n, y: sy / n };
    }
    return null;
  };
  const operations = (args.operations as unknown[]).flatMap((raw, i): unknown[] => {
    if (!isObj(raw)) return [raw];
    const op: Op = { ...raw };
    const at = `operations[${i}]`;
    if (typeof op.op === 'string') {
      if ((op.op === 'add' || op.op === 'create') && typeof op.type === 'string' && DIRECT_SHAPE_OP_TYPES.has(op.type.toLowerCase())) {
        const shapeType = op.type;
        op.itemType = typeof op.itemType === 'string' && op.itemType ? op.itemType : shapeType;
        op.type = 'create';
        delete op.op;
        renamed.push(`${at}.op "${op.itemType}" → create(${op.itemType})`);
      } else if (op.type === undefined) {
        op.type = op.op;
        delete op.op;
        renamed.push(`${at}.op → type`);
      }
    }
    if (op.type === undefined && typeof op.action === 'string') {
      const UNAMBIGUOUS_ACTION_OPS = new Set([
        'size', 'bg', 'add', 'many', 'kf', 'rel', 'mod', 'filt', 'img', 'svg', 'vid', 'rig',
        'set_canvas_size', 'set_background', 'keyframe_animate', 'relation', 'timeline',
        'add_filter', 'apply_effect', 'import_image', 'import_svg', 'import_video', 'rigging',
      ]);
      if (UNAMBIGUOUS_ACTION_OPS.has(op.action) || (op.action === 'create' && typeof op.itemType === 'string')) {
        op.type = op.action;
        delete op.action;
        renamed.push(`${at}.action → type`);
      }
    }
    const rawType = typeof op.type === 'string' ? op.type : 'create';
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
    if (type === 'group') {
      if (op.itemIds === undefined) {
        for (const alias of ['items', 'ids', 'children', 'members']) {
          if (Array.isArray(op[alias])) {
            op.itemIds = op[alias];
            delete op[alias];
            renamed.push(`${at}.${alias} → itemIds`);
            break;
          }
        }
      }
      const GROUP_PROPS = ['onionSkin', 'motionBlur', 'rgbSplit', 'opacity', 'blendMode', 'zIndex', 'shadowBlur', 'shadowColor'];
      let gp: Op | null = isObj(op.properties) ? op.properties : null;
      for (const k of GROUP_PROPS) {
        if (op[k] !== undefined) {
          if (!gp) { gp = {}; op.properties = gp; }
          if (gp[k] === undefined) gp[k] = op[k];
          delete op[k];
          renamed.push(`${at}.${k} → properties.${k}`);
        }
      }
    }
    if (type === 'relation') {
      if (op.relationType === undefined && typeof op.relation === 'string' && op.relation) {
        op.relationType = op.relation;
        delete op.relation;
        renamed.push(`${at}.relation → relationType`);
      }
      const SELF_RELATIONS = new Set(['time_expression', 'ribbon_trail', 'path_wave', 'camera_animates']);
      if (op.sourceId === undefined) {
        const srcAliases = typeof op.relationType === 'string' && SELF_RELATIONS.has(op.relationType)
          ? ['source', 'from', 'itemId']
          : ['source', 'from'];
        for (const alias of srcAliases) {
          if (typeof op[alias] === 'string' && op[alias]) {
            op.sourceId = op[alias];
            delete op[alias];
            renamed.push(`${at}.${alias} → sourceId`);
            break;
          }
        }
      }
      if (op.targetId === undefined) {
        for (const alias of ['target', 'to']) {
          if (typeof op[alias] === 'string' || op[alias] === null) {
            op.targetId = op[alias];
            delete op[alias];
            renamed.push(`${at}.${alias} → targetId`);
            break;
          }
        }
      }
    }
    if (type === 'timeline' && op.duration === undefined && Array.isArray(op.tweens)) {
      const needsDuration = op.tweens.some((rawTw) => {
        if (!isObj(rawTw)) return false;
        const rep = rawTw.repeat;
        if (typeof rep !== 'number' || rep >= 0) return false;
        return rawTw.stagger !== undefined || (rawTw.at !== undefined && rawTw.at !== 0) || (op.tweens as unknown[]).length > 1;
      });
      if (needsDuration) {
        const expDur = isObj(args.export) && typeof args.export.duration === 'number' && Number.isFinite(args.export.duration) && args.export.duration > 0
          ? args.export.duration
          : null;
        if (expDur !== null) {
          op.duration = expDur;
        } else {
          let maxEnd = 0;
          for (const rawTw of op.tweens) {
            if (!isObj(rawTw)) continue;
            const atN = typeof rawTw.at === 'number' && Number.isFinite(rawTw.at) ? rawTw.at : 0;
            const durN = typeof rawTw.duration === 'number' && Number.isFinite(rawTw.duration) ? rawTw.duration : 1;
            if (atN + durN > maxEnd) maxEnd = atN + durN;
          }
          op.duration = Math.max(maxEnd, 10);
        }
        renamed.push(`${at}.duration inferred (${op.duration}s) for repeat:-1`);
      }
    }
    if (type === 'create_many' && Array.isArray(op.items) && op.items.length === 0) {
      dropped.push(`${at} (create_many with empty items[]) dropped as no-op`);
      return [];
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
    if (type === 'keyframe_animate' && Array.isArray(op.keys) && op.keyframes === undefined) {
      op.keyframes = op.keys;
      delete op.keys;
      renamed.push(`${at}.keys → keyframes`);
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
    // target / id → itemId alias for action ops (pattern keeps its own id).
    if (TARGET_ALIAS_OPS.has(type) && op.target !== undefined && op.itemId === undefined && typeof op.target === 'string') {
      op.itemId = op.target;
      delete op.target;
      renamed.push(`${at}.target → itemId`);
    }
    if (type !== 'pattern' && TARGET_ALIAS_OPS.has(type) && op.id !== undefined && op.itemId === undefined && typeof op.id === 'string') {
      op.itemId = op.id;
      delete op.id;
      renamed.push(`${at}.id → itemId`);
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
          const pick = (k: string) => (op[k] !== undefined ? op[k] : p[k]);
          if (op.position !== undefined) {
            mediaOp.position = op.position;
          } else if (p.position !== undefined) {
            mediaOp.position = p.position;
          } else {
            const px = pick('x');
            const py = pick('y');
            if ((typeof px === 'number' && Number.isFinite(px)) || (typeof py === 'number' && Number.isFinite(py))) {
              mediaOp.position = {
                x: typeof px === 'number' && Number.isFinite(px) ? px : 400,
                y: typeof py === 'number' && Number.isFinite(py) ? py : 300,
              };
            }
          }
          if (src !== undefined) mediaOp.url = String(src);
          if (mTarget === 'import_svg' && svgStr !== undefined) mediaOp.svgString = String(svgStr);
          for (const k of ['id', 'maxWidth', 'maxHeight', 'scale', 'rotation', 'opacity', 'blendMode', 'name', 'fit', 'loop', 'mask', 'smoothing', 'maxEdge', 'nativeSize', 'imageStart', 'source', 'timeOffset', 'clipInPoint', 'clipOutPoint', 'shadowBlur', 'shadowColor', 'shadowOffset', 'zIndex', 'anchor', 'pivot', 'keyframes', 'keys', 'animationType', 'duration', 'easing']) {
            const v = pick(k);
            if (v !== undefined) mediaOp[k] = v;
          }
          if (mediaOp.maxWidth === undefined && pick('width') !== undefined) mediaOp.maxWidth = pick('width');
          if (mediaOp.maxHeight === undefined && pick('height') !== undefined) mediaOp.maxHeight = pick('height');
          if (Array.isArray(mediaOp.keys) && mediaOp.keyframes === undefined) {
            mediaOp.keyframes = mediaOp.keys;
            delete mediaOp.keys;
            renamed.push(`${at}.keys → keyframes`);
          }
          if (Array.isArray(mediaOp.keyframes)) {
            mediaOp.keyframes = expandMixedScaleInTrack(normalizeTrackArray(mediaOp.keyframes, `${at}.keyframes`), `${at}.keyframes`);
          }
          if (op._step !== undefined) mediaOp._step = op._step;
          renamed.push(`${at}.create(${op.itemType}) → ${mTarget}`);
          return [mediaOp];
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
        if (nextProps.behind === undefined && op.behind === undefined) {
          nextProps.behind = sTarget.behind !== undefined ? sTarget.behind : !hasEdgeFeather;
        }
        renamed.push(`${at}.create(${op.itemType}) → shader(${sTarget.shader})`);
        op.itemType = 'shader';
        op.properties = nextProps;
      }
    }
    // src / filePath → url on media batch ops, and auto-route image/GIF files from import_video → import_image
    if (MEDIA_OP_TYPES.has(type) || (type === 'media' && (op.action === undefined || op.action === 'upload_video'))) {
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
      if ((type === 'import_video' || type === 'media') && typeof op.url === 'string' && isImageUrl(op.url)) {
        const origType = type;
        op.type = 'import_image';
        if (type === 'media') delete op.action;
        type = 'import_image';
        renamed.push(`${at}.type "${origType}" → "import_image" (image/GIF asset)`);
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
      if (Array.isArray(op.keys) && op.keyframes === undefined) {
        op.keyframes = op.keys;
        delete op.keys;
        renamed.push(`${at}.keys → keyframes`);
      }
      if (Array.isArray(op.keyframes)) {
        op.keyframes = expandMixedScaleInTrack(normalizeTrackArray(op.keyframes, `${at}.keyframes`), `${at}.keyframes`);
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
      return [normalized];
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
      for (const alias of ['filter']) {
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
      const isText = typeof op.itemType === 'string' && op.itemType.toLowerCase() === 'text';
      const isLine = typeof op.itemType === 'string' && op.itemType.toLowerCase() === 'line';
      if (isLine) {
        if (!normalizeLineSvgCoords(op, at) && isObj(op.properties)) {
          const pCopy: Op = { ...op.properties };
          if (normalizeLineSvgCoords(op, `${at}.properties`, pCopy)) op.properties = pCopy;
        }
      }
      const props: Record<string, unknown> = isObj(op.properties) ? { ...op.properties } : {};
      let changed = false;
      for (const k of Object.keys(op)) {
        if (!FLAT_CREATE_PROP_KEYS.has(k) || op[k] === undefined || props[k] !== undefined) continue;
        props[k] = op[k];
        delete op[k];
        renamed.push(`${at}.${k} → properties.${k}`);
        changed = true;
      }
      if (isText) {
        if (props.content === undefined && typeof props.text === 'string') {
          props.content = props.text;
          delete props.text;
          renamed.push(`${at}.properties.text → properties.content`);
          changed = true;
        } else if (props.content === undefined && typeof op.text === 'string') {
          props.content = op.text;
          delete op.text;
          renamed.push(`${at}.text → properties.content`);
          changed = true;
        }
      }
      if (normalizePropertyAliases(props, `${at}.properties`)) changed = true;
      if (changed) op.properties = props;
    }
    if (type === 'relation') {
      const rOpts: Op = isObj(op.relationOptions) ? { ...op.relationOptions } : {};
      const relType = typeof op.relationType === 'string' ? op.relationType : '';
      const knownRelParams = relType ? RELATION_PARAM_KEYS[relType] : undefined;
      let rChanged = false;
      for (const k of Object.keys(op)) {
        const isNumericWindowBound = (k === 'from' || k === 'to') && typeof op[k] === 'number' && Number.isFinite(op[k]);
        if ((RELATION_ENVELOPE_KEYS.has(k) && !isNumericWindowBound) || op[k] === undefined) continue;
        const aliasTarget = isNumericWindowBound ? (k === 'from' ? 'startTime' : 'endTime') : RELATION_OPTION_ALIASES[k];
        const canon = aliasTarget ?? k;
        const inEngineList = Array.isArray(knownRelParams) && knownRelParams.includes(canon);
        const isAllowed = inEngineList
          || UNIVERSAL_RELATION_WINDOW_KEYS.has(k)
          || isNumericWindowBound
          || (relType === 'time_expression' && TIME_EXPR_PROPS.has(k));
        if (!isAllowed) continue;
        if (rOpts[canon] === undefined) {
          rOpts[canon] = op[k];
          delete op[k];
          renamed.push(`${at}.${k} → relationOptions.${canon}`);
          rChanged = true;
        }
      }
      if (typeof rOpts.from === 'number' && Number.isFinite(rOpts.from) && rOpts.startTime === undefined) {
        rOpts.startTime = rOpts.from;
        delete rOpts.from;
        renamed.push(`${at}.relationOptions.from → relationOptions.startTime`);
        rChanged = true;
      }
      if (typeof rOpts.to === 'number' && Number.isFinite(rOpts.to) && rOpts.endTime === undefined) {
        rOpts.endTime = rOpts.to;
        delete rOpts.to;
        renamed.push(`${at}.relationOptions.to → relationOptions.endTime`);
        rChanged = true;
      }
      for (const [alias, canon] of Object.entries(RELATION_OPTION_ALIASES)) {
        if (rOpts[alias] !== undefined && rOpts[canon] === undefined) {
          rOpts[canon] = rOpts[alias];
          delete rOpts[alias];
          renamed.push(`${at}.relationOptions.${alias} → relationOptions.${canon}`);
          rChanged = true;
        }
      }
      if (rChanged || isObj(op.relationOptions)) {
        op.relationOptions = rOpts;
      }
      // Multi-property time_expression shorthand: { x: "640+20*sin(t)", y: "360+10*cos(t)" }
      if (op.relationType === 'time_expression' && isObj(op.relationOptions) && op.relationOptions.property === undefined && op.relationOptions.expression === undefined) {
        const ro = op.relationOptions;
        const propEntries = Object.entries(ro).filter(([k, v]) => TIME_EXPR_PROPS.has(k) && typeof v === 'string' && v.trim().length > 0);
        if (propEntries.length > 0) {
          const extras: Op = {};
          for (const [k, v] of Object.entries(ro)) {
            if (!TIME_EXPR_PROPS.has(k)) extras[k] = v;
          }
          renamed.push(`${at}.relationOptions.{${propEntries.map(([k]) => k).join(',')}} → ${propEntries.length} time_expression op(s)`);
          return propEntries.map(([prop, expr]) => ({
            ...op,
            relationOptions: { ...extras, property: prop, expression: expr },
          }));
        }
      }
    }
    if (type === 'create' || type === 'modify') {
      if (op.fill !== undefined && op.fillColor === undefined && op.color === undefined) {
        op.fillColor = op.fill;
        delete op.fill;
        renamed.push(`${at}.fill → fillColor`);
      } else if (isObj(op.properties) && op.properties.fill !== undefined && op.properties.fillColor === undefined && op.properties.color === undefined) {
        const nextProps: Op = { ...op.properties, fillColor: op.properties.fill };
        delete nextProps.fill;
        op.properties = nextProps;
        renamed.push(`${at}.properties.fill → properties.fillColor`);
      }
    }
    if (type === 'keyframe_animate' && Array.isArray(op.keyframes)) {
      op.keyframes = expandMixedScaleInTrack(normalizeTrackArray(op.keyframes, `${at}.keyframes`), `${at}.keyframes`);
    }
    if (type === 'create' && Array.isArray(op.keyframes)) {
      op.keyframes = expandMixedScaleInTrack(normalizeTrackArray(op.keyframes, `${at}.keyframes`), `${at}.keyframes`);
    }
    if (type === 'create_many') {
      const isTextMany = typeof op.itemType === 'string' && op.itemType.toLowerCase() === 'text';
      const props: Op = isObj(op.properties) ? { ...op.properties } : {};
      let cmChanged = false;
      for (const k of Object.keys(op)) {
        if (!FLAT_CREATE_PROP_KEYS.has(k) || k === 'name' || op[k] === undefined || props[k] !== undefined) continue;
        props[k] = op[k];
        delete op[k];
        renamed.push(`${at}.${k} → properties.${k}`);
        cmChanged = true;
      }
      if (isTextMany) {
        if (props.content === undefined && typeof props.text === 'string') {
          props.content = props.text;
          delete props.text;
          renamed.push(`${at}.properties.text → properties.content`);
          cmChanged = true;
        } else if (props.content === undefined && typeof op.text === 'string') {
          props.content = op.text;
          delete op.text;
          renamed.push(`${at}.text → properties.content`);
          cmChanged = true;
        }
      }
      if (normalizePropertyAliases(props, `${at}.properties`)) cmChanged = true;
      if (cmChanged) {
        if (props.fill !== undefined && props.fillColor === undefined && props.color === undefined) {
          props.fillColor = props.fill;
          delete props.fill;
          renamed.push(`${at}.properties.fill → properties.fillColor`);
        }
        op.properties = props;
      }
      if (Array.isArray(op.items) && typeof op.itemType === 'string') {
        const isLineMany = op.itemType.toLowerCase() === 'line';
        op.items = op.items.map((rawIt, ii) => {
          if (!isObj(rawIt)) return rawIt;
          const it: Op = { ...rawIt };
          normalizePropertyAliases(it, `${at}.items[${ii}]`);
          if (isTextMany && it.content === undefined && typeof it.text === 'string') {
            it.content = it.text;
            delete it.text;
            renamed.push(`${at}.items[${ii}].text → content`);
          }
          if (isObj(it.properties)) {
            const pCopy: Op = { ...it.properties };
            let pChanged = normalizePropertyAliases(pCopy, `${at}.items[${ii}].properties`);
            if (isTextMany && pCopy.content === undefined && typeof pCopy.text === 'string') {
              pCopy.content = pCopy.text;
              delete pCopy.text;
              renamed.push(`${at}.items[${ii}].properties.text → properties.content`);
              pChanged = true;
            }
            if (pChanged) it.properties = pCopy;
          }
          if (isLineMany) {
            if (!normalizeLineSvgCoords(it, `${at}.items[${ii}]`, it) && isObj(it.properties)) {
              const pCopy: Op = { ...it.properties };
              if (normalizeLineSvgCoords(it, `${at}.items[${ii}].properties`, pCopy)) it.properties = pCopy;
            }
          }
          if (it.position === undefined && it.x === undefined && it.y === undefined) {
            const c = deriveShapeCentroid(it, String(op.itemType));
            if (c) {
              it.position = [c.x, c.y];
              renamed.push(`${at}.items[${ii}].position derived from geometry`);
            }
          }
          if (Array.isArray(it.keyframes)) {
            it.keyframes = expandMixedScaleInTrack(normalizeTrackArray(it.keyframes, `${at}.items[${ii}].keyframes`), `${at}.items[${ii}].keyframes`);
          }
          return it;
        });
      }
    }
    if (type === 'rigging') {
      const rigAct = typeof op.action === 'string' ? op.action : '';
      if (op.skeletonId === undefined && typeof op.skeleton === 'string') {
        op.skeletonId = op.skeleton;
        delete op.skeleton;
        renamed.push(`${at}.skeleton → skeletonId`);
      }
      if (op.boneId === undefined && typeof op.bone === 'string') {
        op.boneId = op.bone;
        delete op.bone;
        renamed.push(`${at}.bone → boneId`);
      }
      if (rigAct === 'add_bone' && op.parentBoneId === undefined && typeof op.parent === 'string') {
        op.parentBoneId = op.parent;
        delete op.parent;
        renamed.push(`${at}.parent → parentBoneId`);
      }
      if ((rigAct === 'set_ik_target' || rigAct === 'plants_on' || rigAct === 'reaches_for')
        && op.targetItemId === undefined && typeof op.target === 'string') {
        op.targetItemId = op.target;
        delete op.target;
        renamed.push(`${at}.target → targetItemId`);
      }
      if (rigAct === 'move_root' && op.keyframes === undefined && Array.isArray(op.keys)) {
        op.keyframes = op.keys;
        delete op.keys;
        renamed.push(`${at}.keys → keyframes`);
      }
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
      if (normalizePropertyAliases(props, `${at}.properties`)) changed = true;
      if (changed) op.properties = props;
    }
    return [op];
  });
  return renamed.length || dropped.length ? { args: { ...args, operations }, renamed, dropped } : { args, renamed, dropped };
}

export interface BatchConflictDisclosure {
  opIndex: number;
  code: 'bg_conflict' | 'fill_conflict' | 'stroke_conflict' | 'position_conflict' | 'opacity_conflict' | 'rotation_conflict' | 'radius_conflict' | 'circle_size_conflict';
  winner: string;
  overridden: string;
  winnerValue: unknown;
  message: string;
}

/**
 * Pure conflict check on raw batch operations BEFORE alias normalization.
 * Discloses sibling-key precedence so callers never get silent winner selection.
 */
export function collectBatchConflictDisclosures(
  operations: ReadonlyArray<Record<string, unknown>>,
): BatchConflictDisclosure[] {
  const out: BatchConflictDisclosure[] = [];
  const sameVal = (a: unknown, b: unknown): boolean => {
    if (a === b) return true;
    if (isObj(a) && isObj(b)) return a.x === b.x && a.y === b.y;
    return false;
  };
  const pickFirst = (candidates: Array<[string, unknown]>): Array<[string, unknown]> =>
    candidates.filter(([, v]) => v !== undefined);

  for (let i = 0; i < operations.length; i++) {
    const op = operations[i];
    if (!isObj(op)) continue;
    const rawType = typeof op.type === 'string' ? op.type : 'create';
    const type = COMPACT_OP_TYPE_ALIASES[rawType] ?? rawType;
    const p = isObj(op.properties) ? op.properties : null;

    if (type === 'set_background') {
      const bgPresent = pickFirst([
        ['backgroundColor', op.backgroundColor],
        ['color', op.color],
        ['properties.color', p?.color],
        ['properties.backgroundColor', p?.backgroundColor],
        ['value', op.value],
      ]);
      if (bgPresent.length > 1) {
        const [winKey, winVal] = bgPresent[0]!;
        for (const [loseKey, loseVal] of bgPresent.slice(1)) {
          if (!sameVal(winVal, loseVal)) {
            out.push({
              opIndex: i, code: 'bg_conflict', winner: winKey, overridden: loseKey,
              winnerValue: winVal,
              message: `set_background received both ${winKey} (${JSON.stringify(winVal)}) and ${loseKey} (${JSON.stringify(loseVal)}); ${winKey} won.`,
            });
          }
        }
      }
      continue;
    }

    if (type === 'create' || type === 'modify') {
      const fillPresent = pickFirst([
        ['properties.fillColor', p?.fillColor],
        ['properties.color', p?.color],
        ['properties.fill', p?.fill],
        ['fillColor', op.fillColor],
        ['color', op.color],
        ['fill', op.fill],
      ]);
      if (fillPresent.length > 1) {
        const [winKey, winVal] = fillPresent[0]!;
        for (const [loseKey, loseVal] of fillPresent.slice(1)) {
          if (!sameVal(winVal, loseVal)) {
            out.push({
              opIndex: i, code: 'fill_conflict', winner: winKey, overridden: loseKey, winnerValue: winVal,
              message: `${type} received both ${winKey} (${JSON.stringify(winVal)}) and ${loseKey} (${JSON.stringify(loseVal)}); ${winKey} won.`,
            });
          }
        }
      }

      const strokePresent = pickFirst([
        ['properties.strokeColor', p?.strokeColor],
        ['properties.stroke', p?.stroke],
        ['strokeColor', op.strokeColor],
        ['stroke', op.stroke],
      ]);
      if (strokePresent.length > 1) {
        const [winKey, winVal] = strokePresent[0]!;
        for (const [loseKey, loseVal] of strokePresent.slice(1)) {
          if (!sameVal(winVal, loseVal)) {
            out.push({
              opIndex: i, code: 'stroke_conflict', winner: winKey, overridden: loseKey, winnerValue: winVal,
              message: `${type} received both ${winKey} (${JSON.stringify(winVal)}) and ${loseKey} (${JSON.stringify(loseVal)}); ${winKey} won.`,
            });
          }
        }
      }

      // Runtime precedence: properties.x/y > op-level x/y > position{x,y}
      const propXY = p && (p.x !== undefined || p.y !== undefined) ? { x: p.x, y: p.y } : undefined;
      const opXY = (op.x !== undefined || op.y !== undefined) ? { x: op.x, y: op.y } : undefined;
      const posObj = op.position !== undefined ? op.position : p?.position;
      const posPresent = pickFirst([
        ['properties.x/y', propXY],
        ['x/y', opXY],
        ['position', posObj],
      ]);
      if (posPresent.length > 1) {
        const [winKey, winVal] = posPresent[0]!;
        for (const [loseKey, loseVal] of posPresent.slice(1)) {
          if (!sameVal(winVal, loseVal)) {
            out.push({
              opIndex: i, code: 'position_conflict', winner: winKey, overridden: loseKey, winnerValue: winVal,
              message: `${type} received both ${winKey} (${JSON.stringify(winVal)}) and ${loseKey} (${JSON.stringify(loseVal)}); ${winKey} won.`,
            });
          }
        }
      }

      // Opacity precedence: properties.opacity > op-level opacity > properties.alpha > op-level alpha
      const opacityPresent = pickFirst([
        ['properties.opacity', p?.opacity],
        ['opacity', op.opacity],
        ['properties.alpha', p?.alpha],
        ['alpha', op.alpha],
      ]);
      if (opacityPresent.length > 1) {
        const [winKey, winVal] = opacityPresent[0]!;
        for (const [loseKey, loseVal] of opacityPresent.slice(1)) {
          if (!sameVal(winVal, loseVal)) {
            out.push({
              opIndex: i, code: 'opacity_conflict', winner: winKey, overridden: loseKey, winnerValue: winVal,
              message: `${type} received both ${winKey} (${JSON.stringify(winVal)}) and ${loseKey} (${JSON.stringify(loseVal)}); ${winKey} won.`,
            });
          }
        }
      }

      // Rotation precedence: properties.rotation > op-level rotation
      if (p?.rotation !== undefined && op.rotation !== undefined && p.rotation !== op.rotation) {
        out.push({
          opIndex: i, code: 'rotation_conflict', winner: 'properties.rotation', overridden: 'rotation', winnerValue: p.rotation,
          message: `${type} received both properties.rotation (${JSON.stringify(p.rotation)}) and rotation (${JSON.stringify(op.rotation)}); properties.rotation won.`,
        });
      }

      const itemType = typeof op.itemType === 'string' ? (ITEM_TYPE_ALIASES[op.itemType] ?? op.itemType).toLowerCase() : '';
      const rad = p?.radius !== undefined ? p.radius : op.radius;
      const wVal = p?.width !== undefined ? p.width : (type === 'create' ? undefined : op.width);
      const hVal = p?.height !== undefined ? p.height : (type === 'create' ? undefined : op.height);
      const hasRadius = rad !== undefined;
      const hasWidth = wVal !== undefined;
      const hasHeight = hVal !== undefined;
      const hasCorner = (p && p.cornerRadius !== undefined) || op.cornerRadius !== undefined;

      if (type === 'create' && itemType === 'circle') {
        if (hasRadius && (hasWidth || hasHeight)) {
          out.push({
            opIndex: i, code: 'circle_size_conflict', winner: hasWidth && hasHeight ? 'width/height' : 'radius',
            overridden: hasWidth && hasHeight ? 'radius' : (hasWidth ? 'width' : 'height'),
            winnerValue: hasWidth && hasHeight ? Math.min(Number(wVal), Number(hVal)) : rad,
            message: `circle create received both radius (${JSON.stringify(rad)}) and ${hasWidth && hasHeight ? `width/height (${JSON.stringify(wVal)}x${JSON.stringify(hVal)}); diameter min(width, height) wins over radius.` : `${hasWidth ? 'width' : 'height'} (${JSON.stringify(hasWidth ? wVal : hVal)}); the lone axis is ignored and radius wins.`}`,
          });
        } else if (hasWidth && hasHeight && wVal !== hVal) {
          out.push({
            opIndex: i, code: 'circle_size_conflict', winner: 'min(width,height)', overridden: 'width/height',
            winnerValue: Math.min(Number(wVal), Number(hVal)),
            message: `circle create received unequal width (${JSON.stringify(wVal)}) and height (${JSON.stringify(hVal)}); collapsed to diameter ${Math.min(Number(wVal), Number(hVal))}. Use itemType "ellipse" for unequal axes.`,
          });
        } else if (hasWidth !== hasHeight && !hasRadius) {
          const axis = hasWidth ? 'width' : 'height';
          out.push({
            opIndex: i, code: 'circle_size_conflict', winner: 'default_radius', overridden: axis,
            winnerValue: 40,
            message: `circle create received a lone ${axis} (${JSON.stringify(hasWidth ? wVal : hVal)}) without ${hasWidth ? 'height' : 'width'} or radius; it is ignored and the default radius (40) is drawn.`,
          });
        }
      } else if (type === 'modify' && hasRadius && (hasWidth || hasHeight)) {
        out.push({
          opIndex: i, code: 'circle_size_conflict', winner: 'radius', overridden: hasWidth && hasHeight ? 'width/height' : (hasWidth ? 'width' : 'height'),
          winnerValue: rad,
          message: `modify received both radius (${JSON.stringify(rad)}) and ${hasWidth && hasHeight ? 'width/height' : (hasWidth ? 'width' : 'height')}; radius wins.`,
        });
      }

      if ((itemType === 'rectangle' || itemType === 'rect' || type === 'modify') && hasRadius && hasCorner) {
        const w = p && p.cornerRadius !== undefined ? p.cornerRadius : op.cornerRadius;
        const o = rad;
        if (w !== o) {
          out.push({
            opIndex: i, code: 'radius_conflict', winner: 'cornerRadius', overridden: 'radius', winnerValue: w,
            message: `${type} received both cornerRadius (${JSON.stringify(w)}) and radius (${JSON.stringify(o)}); cornerRadius won.`,
          });
        }
      }
    }
  }
  return out;
}

export interface BatchRiggingWarning {
  code: 'move_root_overwritten';
  skeletonId: string;
  count: number;
  message: string;
}

/**
 * Pure advisory check mirroring engine replace semantics for rigging root tracks.
 * Never mutates or merges operations.
 */
export function collectBatchRiggingWarnings(
  operations: ReadonlyArray<Record<string, unknown>>,
): BatchRiggingWarning[] {
  const counts = new Map<string, number>();
  for (const op of operations) {
    if (!isObj(op)) continue;
    if (op.type !== 'rigging' || op.action !== 'move_root') continue;
    const rawId = typeof op.skeletonId === 'string' && op.skeletonId.trim()
      ? op.skeletonId.trim()
      : (typeof op.skeleton === 'string' && op.skeleton.trim() ? op.skeleton.trim() : '$sk0');
    counts.set(rawId, (counts.get(rawId) ?? 0) + 1);
  }
  const warnings: BatchRiggingWarning[] = [];
  for (const [skeletonId, count] of counts.entries()) {
    if (count > 1) {
      warnings.push({
        code: 'move_root_overwritten',
        skeletonId,
        count,
        message: `move_root was called ${count} times for ${skeletonId}; each call replaces the previous root track — pass all [{t,x,y}] keyframes in one move_root call.`,
      });
    }
  }
  return warnings;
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

/**
 * Collapse repetitive per-index alias rewrite entries when a batch emits more
 * than `threshold` entries. Singletons keep their exact concrete path; patterns
 * that repeat carry an explicit `(N×)` count so nothing is hidden silently.
 */
export function compactRenamedArguments(renamed: readonly string[], threshold = 16): string[] {
  if (renamed.length <= threshold) return [...renamed];
  const counts = new Map<string, { first: string; count: number }>();
  for (const entry of renamed) {
    const pattern = entry.replace(/\[\d+\]/g, '[*]');
    const existing = counts.get(pattern);
    if (existing) existing.count += 1;
    else counts.set(pattern, { first: entry, count: 1 });
  }
  const out: string[] = [];
  for (const [pattern, info] of counts.entries()) {
    out.push(info.count === 1 ? info.first : `${pattern} (${info.count}×)`);
  }
  return out;
}

/** The reply's line for what was translated, so a name that changed never changes in silence. */
export function renamedArgumentsNote(renamed: string[]): string {
  const compacted = compactRenamedArguments(renamed);
  const shown = compacted.slice(0, 20);
  return `Read under the batch op's own names: ${shown.join(', ')}${compacted.length > shown.length ? ` (and ${compacted.length - shown.length} more)` : ''}.`;
}
