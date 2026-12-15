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
  set_background_color: 'set_background',
  setBackgroundColor: 'set_background',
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
  add_image: 'import_image',
  addImage: 'import_image',
  place_image: 'import_image',
  placeImage: 'import_image',
  importImage: 'import_image',
  add_svg: 'import_svg',
  addSvg: 'import_svg',
  importSvg: 'import_svg',
  upload_video: 'import_video',
  uploadVideo: 'import_video',
  add_video: 'import_video',
  addVideo: 'import_video',
  importVideo: 'import_video',
  video_edit: 'import_video',
  composeGraph: 'compose_graph',
  designGraph: 'compose_graph',
  design_graph: 'compose_graph',
  karaoke_captions: 'reels_captions',
  pip_card: 'gallery_frame',
});

const MACRO_POSITION_OPS = new Set([
  'kpi_card', 'chart', 'wordmark', 'flow_diagram', 'step_cards', 'compare_slide',
  'spotlight_card', 'lower_third', 'quote_card', 'emblem_reveal', 'reels_captions', 'gallery_frame', 'icon_morph',
  'geo_map', 'hardware_panel', 'hud_meter', 'parametric_plot', 'ui_transition',
  'sequence_diagram', 'gear_mechanism', 'character_rig', 'component',
]);

const MACRO_HOIST_PARAM_OPS = new Set([
  'kpi_card', 'chart', 'wordmark', 'ridge_layer', 'flow_diagram',
  'parametric_plot', 'hud_meter', 'ui_transition', 'hardware_panel',
  'step_cards', 'emblem_reveal', 'lower_third', 'quote_card',
  'spotlight_card', 'compare_slide', 'reels_captions', 'gallery_frame', 'icon_morph', 'route_map',
  'geo_map', 'sequence_diagram', 'gear_mechanism', 'character_rig',
  'silk_waves', 'component',
]);

const MACRO_HOIST_PARAM_KEYS = [
  'nodes', 'steps', 'edges', 'actors', 'messages', 'title', 'subtitle',
  'badge', 'tags', 'cta', 'cards', 'columns', 'rows', 'series', 'kpis',
  'routes', 'hubs', 'strands', 'ripples', 'pads', 'knobs',
  'words', 'beats', 'pillText', 'showRecDot', 'waveformBars', 'waveformColor',
  'highlightColor', 'textColor', 'progressBar', 'progressSegments', 'safeZone', 'cornerMarkers',
  'imageUrl', 'svgUrl', 'svgString', 'matColor', 'frameColor', 'kicker', 'badgeText',
  'enterAt', 'kenBurns', 'mask', 'borderWidth', 'cornerRadius',
] as const;

const TIME_EXPRESSION_PROP_ALIASES: Readonly<Record<string, string>> = Object.freeze({
  scaleX: 'scale',
  scaleY: 'scale',
  radius: 'scale',
  width: 'scale',
  height: 'scale',
  trimEnd: 'opacity',
});

const VALID_ICON_STAGE_SET = new Set([
  'cloud', 'spinner', 'shield_check', 'check', 'lock', 'bell', 'upload', 'heart', 'star', 'bolt', 'play',
]);

const ICON_STAGE_RECOVERY_ALIASES: Readonly<Record<string, string>> = Object.freeze({
  gear: 'spinner',
  cog: 'spinner',
  settings: 'spinner',
  wrench: 'spinner',
  loading: 'spinner',
  sync: 'spinner',
  syncing: 'spinner',
  progress: 'spinner',
  ring: 'spinner',
  loader: 'spinner',
  refresh: 'spinner',
  database: 'cloud',
  server: 'cloud',
  storage: 'cloud',
  drive: 'cloud',
  cloud_sync: 'cloud',
  shield: 'shield_check',
  verified: 'shield_check',
  badge: 'shield_check',
  keychain: 'shield_check',
  security: 'shield_check',
  shield_ok: 'shield_check',
  hash: 'lock',
  key: 'lock',
  padlock: 'lock',
  encrypt: 'lock',
  crypto: 'lock',
  cipher: 'lock',
  password: 'lock',
  checkmark: 'check',
  done: 'check',
  ok: 'check',
  success: 'check',
  tick: 'check',
  cloud_upload: 'upload',
  download: 'upload',
  file: 'upload',
  sync_cloud: 'upload',
  lightning: 'bolt',
  zap: 'bolt',
  spark: 'bolt',
  flash: 'bolt',
  energy: 'bolt',
  notification: 'bell',
  alert: 'bell',
  alarm: 'bell',
  mail: 'bell',
  message: 'bell',
  inbox: 'bell',
  like: 'heart',
  love: 'heart',
  sparkle: 'star',
  favorite: 'star',
  start: 'play',
  resume: 'play',
});

function normalizeShadowProps(props: Record<string, unknown>, at: string, renamed: string[]): Record<string, unknown> {
  let out = props;
  const ensureCopy = () => {
    if (out === props) out = { ...props };
    return out;
  };
  for (const [from, to] of [
    ['shadowX', 'shadowOffsetX'],
    ['shadow_offset_x', 'shadowOffsetX'],
    ['shadowOffset_x', 'shadowOffsetX'],
    ['shadowY', 'shadowOffsetY'],
    ['shadow_offset_y', 'shadowOffsetY'],
    ['shadowOffset_y', 'shadowOffsetY'],
  ] as const) {
    if (out[from] !== undefined && out[to] === undefined) {
      const target = ensureCopy();
      target[to] = target[from];
      delete target[from];
      renamed.push(`${at}.${from} → ${to}`);
    }
  }
  if (isObj(out.shadowOffset) && typeof out.shadowOffset.x === 'number' && typeof out.shadowOffset.y === 'number') {
    const target = ensureCopy();
    target.shadowOffset = [out.shadowOffset.x, out.shadowOffset.y];
    renamed.push(`${at}.shadowOffset {x,y} → [x,y]`);
  }
  if (isObj(out.shadow) && out.shadow.offset === undefined) {
    const ox = out.shadow.offsetX ?? out.shadow.x;
    const oy = out.shadow.offsetY ?? out.shadow.y;
    if (typeof ox === 'number' || typeof oy === 'number') {
      const target = ensureCopy();
      const sCopy = { ...out.shadow };
      sCopy.offset = [typeof ox === 'number' ? ox : 0, typeof oy === 'number' ? oy : 0];
      delete sCopy.offsetX;
      delete sCopy.offsetY;
      delete sCopy.x;
      delete sCopy.y;
      target.shadow = sCopy;
      renamed.push(`${at}.shadow.offsetX/Y → shadow.offset`);
    }
  }
  return out;
}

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
    if (type === 'create') {
      move('attach_to', 'attachTo');
      if (isObj(op.properties)) {
        const props = { ...(op.properties as Record<string, unknown>) };
        let movedAttach = false;
        if (props.attachTo !== undefined) {
          if (op.attachTo === undefined) {
            op.attachTo = props.attachTo;
            renamed.push(`${at}.properties.attachTo → attachTo`);
          }
          delete props.attachTo;
          movedAttach = true;
        }
        if (props.attach_to !== undefined) {
          if (op.attachTo === undefined) {
            op.attachTo = props.attach_to;
            renamed.push(`${at}.properties.attach_to → attachTo`);
          }
          delete props.attach_to;
          movedAttach = true;
        }
        if (movedAttach) op.properties = props;
      }
    }

    if (ITEM_TYPE_ALIAS_OPS.has(type) && typeof op.itemType === 'string') {
      if (op.itemType === 'light_cone' || op.itemType === 'light_ray') {
        const orig = op.itemType;
        const props: Record<string, unknown> = isObj(op.properties) ? { ...op.properties } : {};
        if (props.shader === undefined) {
          props.shader = typeof op.shader === 'string' ? op.shader : orig;
        }
        if (props.blendMode === undefined && op.blendMode === undefined) {
          props.blendMode = 'screen';
        }
        op.itemType = 'shader';
        op.properties = props;
        renamed.push(`${at}.itemType "${orig}" → "shader" (shader: "${String(props.shader)}")`);
      } else {
        const mapped = ITEM_TYPE_ALIASES[op.itemType];
        if (mapped) {
          const orig = op.itemType;
          op.itemType = mapped;
          renamed.push(`${at}.itemType "${orig}" → "${mapped}"`);
        }
      }
    }

    if (type === 'import_image' || type === 'import_svg' || type === 'import_video' || type === 'media') {
      if (isObj(op.properties)) {
        const props = { ...(op.properties as Record<string, unknown>) };
        const mediaPropKeys = ['name', 'scale', 'opacity', 'rotation', 'maxWidth', 'maxHeight', 'width', 'height', 'mask', 'fit', 'blendMode', 'smoothing', 'loop', 'imageStart'];
        let movedAny = false;
        for (const k of mediaPropKeys) {
          if (props[k] !== undefined) {
            if (op[k] === undefined) {
              op[k] = props[k];
              renamed.push(`${at}.properties.${k} → ${k}`);
            }
            delete props[k];
            movedAny = true;
          }
        }
        if (movedAny) {
          if (Object.keys(props).length === 0) delete op.properties;
          else op.properties = props;
        }
      }
      move('src', 'url');
      move('path', 'url');
      move('filePath', 'url');
      move('filepath', 'url');
      move('file', 'url');
      move('source', 'url');
      if (type === 'import_svg') {
        move('svg', 'svgString');
        move('markup', 'svgString');
        if (typeof op.content === 'string' && op.content.trim().startsWith('<') && op.svgString === undefined) {
          op.svgString = op.content;
          delete op.content;
          renamed.push(`${at}.content → svgString`);
        }
      }
      if (type === 'import_image') {
        move('width', 'maxWidth');
        move('height', 'maxHeight');
        if (isObj(op.mask)) {
          const maskObj = op.mask as Record<string, unknown>;
          const shape = maskObj.shape ?? maskObj.type ?? maskObj.preset ?? maskObj.name;
          if (typeof shape === 'string' && shape.trim().length > 0) {
            op.mask = shape;
            renamed.push(`${at}.mask{shape} → "${shape}"`);
          }
        }
        if (typeof op.mask === 'string') {
          const maskMap: Record<string, string> = {
            roundedrect: 'rounded',
            rounded_rect: 'rounded',
            'rounded-rect': 'rounded',
            roundrect: 'rounded',
            pill: 'rounded',
            rect: 'rounded',
            rectangle: 'rounded',
            ellipse: 'circle',
            oval: 'circle',
            round: 'circle',
            hex: 'hexagon',
          };
          const normMask = maskMap[op.mask.trim().toLowerCase()];
          if (normMask && normMask !== op.mask) {
            const origMask = op.mask;
            op.mask = normMask;
            renamed.push(`${at}.mask "${origMask}" → "${normMask}"`);
          }
        }
      }
      if (type === 'import_video' || type === 'media') {
        move('playbackRate', 'rate');
        move('matteId', 'matteItemId');
        move('startTime', 'clipInPoint');
        move('endTime', 'clipOutPoint');
        if (op.itemId !== undefined && op.id === undefined) {
          op.id = op.itemId;
          renamed.push(`${at}.itemId → id`);
        }
        if (op.action === 'speed_ramp' && Array.isArray(op.segments)) {
          op.segments = op.segments.map((seg, si) => {
            if (!isObj(seg)) return seg;
            const ns: Record<string, unknown> = { ...seg };
            const s0 = ns.start ?? ns.from;
            const s1 = ns.end ?? ns.to;
            if (ns.duration === undefined) {
              if (ns.sec !== undefined) {
                ns.duration = ns.sec;
                delete ns.sec;
                renamed.push(`${at}.segments[${si}].sec → duration`);
              } else if (ns.seconds !== undefined) {
                ns.duration = ns.seconds;
                delete ns.seconds;
                renamed.push(`${at}.segments[${si}].seconds → duration`);
              } else if (typeof s0 === 'number' && typeof s1 === 'number' && Number.isFinite(s1 - s0) && s1 > s0) {
                ns.duration = Number((s1 - s0).toFixed(6));
                delete ns.start; delete ns.from; delete ns.end; delete ns.to;
                renamed.push(`${at}.segments[${si}].start..end → duration`);
              }
            }
            if (ns.speed === undefined) {
              if (ns.rate !== undefined) {
                ns.speed = ns.rate;
                delete ns.rate;
                renamed.push(`${at}.segments[${si}].rate → speed`);
              } else if (ns.playbackRate !== undefined) {
                ns.speed = ns.playbackRate;
                delete ns.playbackRate;
                renamed.push(`${at}.segments[${si}].playbackRate → speed`);
              }
            }
            return ns;
          });
        } else if (op.action === 'speed_ramp' && !Array.isArray(op.segments)) {
          const rawTrack = Array.isArray(op.keyframes)
            ? op.keyframes
            : (Array.isArray(op.points) ? op.points : (Array.isArray(op.remapTrack) ? op.remapTrack : null));
          if (rawTrack && rawTrack.length >= 2) {
            const parsed = rawTrack.filter(isObj).map((entry) => {
              const ep = isObj(entry.properties) ? entry.properties : {};
              const t = typeof entry.time === 'number' ? entry.time : (typeof entry.t === 'number' ? entry.t : NaN);
              const spd = entry.speed ?? entry.rate ?? entry.playbackRate ?? ep.speed ?? ep.rate ?? ep.playbackRate;
              const val = entry.value ?? entry.sourceTime ?? ep.value;
              const eas = typeof entry.easing === 'string' ? entry.easing : undefined;
              return {
                time: t,
                speed: typeof spd === 'number' && Number.isFinite(spd) ? spd : NaN,
                value: typeof val === 'number' && Number.isFinite(val) ? val : NaN,
                easing: eas,
              };
            }).filter((e) => Number.isFinite(e.time));
            const hasSpeeds = parsed.filter((e) => Number.isFinite(e.speed)).length >= 2;
            const hasValues = parsed.filter((e) => Number.isFinite(e.value)).length >= 2;
            if (hasValues && !hasSpeeds) {
              op.action = 'set_time_remap';
              op.remapTrack = parsed
                .filter((e) => Number.isFinite(e.value))
                .sort((a, b) => a.time - b.time)
                .map((e) => ({ time: e.time, value: e.value, ...(e.easing ? { easing: e.easing } : {}) }));
              delete op.keyframes;
              delete op.points;
              renamed.push(`${at}.speed_ramp{points} → set_time_remap`);
            } else if (hasSpeeds) {
              const sorted = parsed.filter((e) => Number.isFinite(e.speed)).sort((a, b) => a.time - b.time);
              op.segments = sorted.map((e, si) => ({
                duration: si < sorted.length - 1
                  ? Math.max(0.1, Number((sorted[si + 1]!.time - e.time).toFixed(4)))
                  : 1.0,
                speed: e.speed,
              }));
              delete op.keyframes;
              delete op.points;
              delete op.remapTrack;
              renamed.push(`${at}.keyframes|points → segments`);
            }
          }
        }
      }
    }

    if (type === 'keyframe_animate' && Array.isArray(op.keyframes)) {
      const kfPropKeys = [
        'opacity', 'scale', 'scaleX', 'scaleY', 'x', 'y', 'position',
        'rotation', 'fillColor', 'strokeColor', 'strokeWidth', 'fontSize',
        'trimStart', 'trimEnd', 'width', 'height', 'blur', 'color',
      ];
      let kfChanged = false;
      const nextKfs = op.keyframes.map((kf, ki) => {
        if (!isObj(kf)) return kf;
        const baseProps: Record<string, unknown> = isObj(kf.properties) ? { ...kf.properties } : {};
        let moved = !isObj(kf.properties);
        const nk: Record<string, unknown> = { ...kf };
        for (const k of kfPropKeys) {
          if (nk[k] !== undefined) {
            if (baseProps[k] === undefined) {
              baseProps[k] = nk[k];
              renamed.push(`${at}.keyframes[${ki}].${k} → properties.${k}`);
            }
            delete nk[k];
            moved = true;
          }
        }
        if (moved) {
          nk.properties = baseProps;
          kfChanged = true;
          return nk;
        }
        return kf;
      });
      if (kfChanged) op.keyframes = nextKfs;
    }

    if (type === 'set_background' && op.backgroundColor === undefined && op.color !== undefined) {
      op.backgroundColor = op.color;
      delete op.color;
      renamed.push(`${at}.color → backgroundColor`);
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
      if (op.relationType === 'time_expression' && isObj(op.relationOptions) && typeof op.relationOptions.property === 'string') {
        const origProp = op.relationOptions.property;
        const mappedProp = TIME_EXPRESSION_PROP_ALIASES[origProp];
        if (mappedProp) {
          op.relationOptions = { ...op.relationOptions, property: mappedProp };
          renamed.push(`${at}.relationOptions.property "${origProp}" → "${mappedProp}"`);
        }
      }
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

    if (type === 'create') {
      if (op.itemType !== 'line' && op.position === undefined) {
        if (typeof op.x === 'number' && typeof op.y === 'number') {
          op.position = { x: op.x, y: op.y };
          delete op.x;
          delete op.y;
          renamed.push(`${at}.x,y → position`);
        } else if (isObj(op.properties) && typeof op.properties.x === 'number' && typeof op.properties.y === 'number') {
          op.position = { x: op.properties.x, y: op.properties.y };
          const pCopy = { ...op.properties };
          delete pCopy.x;
          delete pCopy.y;
          op.properties = pCopy;
          renamed.push(`${at}.properties.x,y → position`);
        }
      }
      for (const [from, to] of [
        ['shadowX', 'shadowOffsetX'],
        ['shadow_offset_x', 'shadowOffsetX'],
        ['shadowOffset_x', 'shadowOffsetX'],
        ['shadowY', 'shadowOffsetY'],
        ['shadow_offset_y', 'shadowOffsetY'],
        ['shadowOffset_y', 'shadowOffsetY'],
      ] as const) {
        if (op[from] !== undefined && op[to] === undefined) {
          op[to] = op[from];
          delete op[from];
          renamed.push(`${at}.${from} → ${to}`);
        }
      }
      if (isObj(op.properties)) {
        op.properties = normalizeShadowProps(op.properties, `${at}.properties`, renamed);
      }
      const itemTypeStr = typeof op.itemType === 'string' ? op.itemType : '';
      if ((itemTypeStr === 'circle' || itemTypeStr === 'polygon' || itemTypeStr === 'triangle')) {
        if (op.radius === 0) {
          op.radius = 1;
          renamed.push(`${at}.radius 0 → 1 (clamped from 0; use opacity: 0 or visible: false to hide)`);
        }
        if (isObj(op.properties) && op.properties.radius === 0) {
          op.properties = { ...op.properties, radius: 1 };
          renamed.push(`${at}.properties.radius 0 → 1 (clamped from 0; use opacity: 0 or visible: false to hide)`);
        }
      } else if (itemTypeStr === 'star') {
        if (op.radius1 === 0) {
          op.radius1 = 1;
          renamed.push(`${at}.radius1 0 → 1 (clamped from 0; use opacity: 0 or visible: false to hide)`);
        }
        if (isObj(op.properties) && op.properties.radius1 === 0) {
          op.properties = { ...op.properties, radius1: 1 };
          renamed.push(`${at}.properties.radius1 0 → 1 (clamped from 0; use opacity: 0 or visible: false to hide)`);
        }
      }
    }

    if (type === 'create_many' && isObj(op.properties)) {
      let cmProps = normalizeShadowProps(op.properties, `${at}.properties`, renamed);
      const itemTypeStr = typeof op.itemType === 'string' ? op.itemType : '';
      if ((itemTypeStr === 'circle' || itemTypeStr === 'polygon' || itemTypeStr === 'triangle') && cmProps.radius === 0) {
        cmProps = { ...cmProps, radius: 1 };
        renamed.push(`${at}.properties.radius 0 → 1 (clamped from 0; use opacity: 0 or visible: false to hide)`);
      }
      op.properties = cmProps;
    }

    if (MACRO_POSITION_OPS.has(type)) {
      if (op.position === undefined && typeof op.x === 'number' && typeof op.y === 'number') {
        op.position = [op.x, op.y];
        delete op.x;
        delete op.y;
        renamed.push(`${at}.x,y → position`);
      }
      if (isObj(op.params)) {
        const pCopy = { ...op.params };
        let pChanged = false;
        if (typeof pCopy.quote === 'string' && pCopy.title === undefined && type !== 'quote_card') {
          pCopy.title = pCopy.quote;
          delete pCopy.quote;
          renamed.push(`${at}.params.quote → params.title`);
          pChanged = true;
        }
        if (type === 'quote_card' && typeof op.quote === 'string' && pCopy.quote === undefined && pCopy.title === undefined) {
          pCopy.quote = op.quote;
          delete op.quote;
          renamed.push(`${at}.quote → params.quote`);
          pChanged = true;
        }
        if (type !== 'quote_card' && typeof op.quote === 'string' && pCopy.title === undefined && op.title === undefined) {
          pCopy.title = op.quote;
          delete op.quote;
          renamed.push(`${at}.quote → params.title`);
          pChanged = true;
        }
        if (pChanged) op.params = pCopy;
      } else if (typeof op.quote === 'string' && op.title === undefined && type !== 'quote_card') {
        op.title = op.quote;
        delete op.quote;
        renamed.push(`${at}.quote → title`);
      }
    }

    if (type === 'icon_morph') {
      const normalizeStages = (list: unknown, pathPrefix: string): unknown => {
        if (!Array.isArray(list)) return list;
        let ch = false;
        const next = list.map((s, si) => {
          if (typeof s !== 'string') return s;
          const k = s.trim().toLowerCase().replace(/[\s-]+/g, '_');
          const mapped = ICON_STAGE_RECOVERY_ALIASES[k] ?? (VALID_ICON_STAGE_SET.has(k) ? k : undefined);
          if (mapped && mapped !== s) {
            renamed.push(`${pathPrefix}[${si}] "${s}" → "${mapped}"`);
            ch = true;
            return mapped;
          }
          return s;
        });
        return ch ? next : list;
      };
      if (isObj(op.params) && Array.isArray(op.params.stages)) {
        const nextStages = normalizeStages(op.params.stages, `${at}.params.stages`);
        if (nextStages !== op.params.stages) op.params = { ...op.params, stages: nextStages };
      } else if (Array.isArray(op.stages)) {
        const nextStages = normalizeStages(op.stages, `${at}.stages`);
        if (nextStages !== op.stages) op.stages = nextStages;
      }
    }

    if (MACRO_HOIST_PARAM_OPS.has(type)) {
      const baseParams: Record<string, unknown> = isObj(op.params) ? { ...op.params } : {};
      let hoisted = false;
      for (const k of MACRO_HOIST_PARAM_KEYS) {
        if (op[k] !== undefined) {
          if (baseParams[k] === undefined) {
            baseParams[k] = op[k];
            renamed.push(`${at}.${k} → params.${k}`);
          }
          delete op[k];
          hoisted = true;
        }
      }
      if (hoisted) op.params = baseParams;
    }

    if (type === 'compose_graph') {
      if ('dryRun' in op) {
        delete op.dryRun;
        dropped.push(`${at}.dryRun`);
      }
    }

    if (type === 'compose_graph' && Array.isArray(op.components)) {
      let compsChanged = false;
      const nextComps = op.components.map((rawC, ci) => {
        if (!isObj(rawC)) return rawC;
        let c: Record<string, unknown> = rawC;
        const ensureC = () => {
          if (c === rawC) c = { ...rawC };
          return c;
        };
        if (isObj(c.position) && typeof c.position.x === 'number' && typeof c.position.y === 'number') {
          ensureC().position = [c.position.x, c.position.y];
          renamed.push(`${at}.components[${ci}].position {x,y} → [x,y]`);
          compsChanged = true;
        }
        const cKind = String(c.componentType ?? c.type ?? '').toLowerCase();
        const isQuoteComp = cKind === 'quote_card' || cKind === 'quote';
        if (!isQuoteComp && typeof c.quote === 'string' && c.title === undefined) {
          const target = ensureC();
          target.title = c.quote;
          delete target.quote;
          renamed.push(`${at}.components[${ci}].quote → title`);
          compsChanged = true;
        }
        if (!isQuoteComp && isObj(c.params) && typeof c.params.quote === 'string' && c.params.title === undefined) {
          const target = ensureC();
          const pCopy = { ...c.params };
          pCopy.title = pCopy.quote;
          delete pCopy.quote;
          target.params = pCopy;
          renamed.push(`${at}.components[${ci}].params.quote → params.title`);
          compsChanged = true;
        }
        return c;
      });
      if (compsChanged) op.components = nextComps;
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
      const normShadow = normalizeShadowProps(props, `${at}.properties`, renamed);
      if (changed || normShadow !== props) op.properties = normShadow;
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
