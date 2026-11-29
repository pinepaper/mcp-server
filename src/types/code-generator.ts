/**
 * PinePaper Code Generator
 * 
 * Converts MCP tool inputs to executable PinePaper JavaScript code.
 * This code is designed to run in the browser context where window.PinePaper is available.
 */

import { compileChoreography } from '../tools/choreograph.js';
import { compileBatchTimelines, emitTimelineOpBody, type TimelinePlan } from '../tools/timeline.js';
import { normalizeSvgSize } from '../utils/svg-size.js';
import { ENGINE_GENERATOR_NAMES, WORLD3D_COLOR_PATHS, PATTERN_KINDS, EXPRESSION_FUNCTION_ARITY, EXPRESSION_CONSTANTS, EXPRESSION_REJECTED, RELATION_PARAM_KEYS, RELATION_LOOP_PARAMS, ANIMATION_OPTION_KEYS, FILTER_TYPES, FILTER_PARAM_RANGES } from '../tools/engine-lists.js';
import { expressionGrammarText } from '../tools/expression-grammar.js';
import { REQUIRED_ENGINE_METHODS, OPTIONAL_ENGINE_METHODS } from '../tools/engine-methods.js';
import { NORMALIZE_PARAM_READS, MODIFY_CHANGE_READS } from '../tools/shape-params.js';
import { CREATE_KNOWN_KEYS } from '../tools/create-known-keys.js';
import { jsLiteral } from '../utils/js-literal.js';

/** A value spliced into a generated `//` comment, on one line: a line break in caller text would end the comment and run the rest as code. */
/** How many relations pinepaper_lint_scene lists back; past it the result says how many there are. */
const RELATIONS_READBACK_CAP = 200;

/**
 * A relation's parameters as a caller may read them: the engine's own rule for what leaves a relation
 * (RelationRegistry.stripTransientParams, its save boundary), applied in the page because that is where the value is.
 *
 * The engine keeps its working state in the stored params: _itemRegistry (written on the first frame), _initialized,
 * _startTime, _affectedItems, listeners as functions. Read back raw, a reply carried the registry, so it failed the page
 * bridge's structured clone and took the walker's path, where the whole reply was truncated to fit. Sent back in an update
 * op, the same keys overwrite live state: the engine fills those slots only when empty, so a stale copy stays for good.
 */
const RELATION_PUBLIC_PARAMS_JS = "((p) => Object.fromEntries(Object.entries(p || {}).filter(([k, v]) => k.charAt(0) !== '_' && typeof v !== 'function')))";

/**
 * An item reference as its id. Tools that take an item take its name as well (modify, keyframes, patch, add_relation);
 * the relation readers and remove_relation passed a name straight to the studio, which keys relations by id, so a
 * name read back nothing and removed nothing while answering success. An id is returned as it is; a name held by
 * exactly one item becomes that item's id; anything else is returned unchanged for the studio to answer.
 */
const ITEM_REF_ID_JS = "(function(ref) { if (typeof ref !== 'string') return ref; const reg = app.itemRegistry; const all = reg && typeof reg.getAll === 'function' ? reg.getAll() : []; if (all.some(function(e) { return (e.id || e.itemId) === ref; })) return ref; const hits = all.filter(function(e) { const it = (e && e.item) || {}; return (it.name || e.name || (it.data && it.data.name)) === ref; }); return hits.length === 1 ? (hits[0].id || hits[0].itemId) : ref; })";

/**
 * play_pose_sequence keys with their inline angles in the engine's unit. The tool documents an inline pose as
 * { boneId: angleDeg }, as add_pose_keyframe and stitch_poses take it, and the engine's playPoseSequence reads
 * RADIANS: the keys went through unconverted, so 10 degrees was drawn as 10 radians (213 degrees) and a swing's
 * size bore no relation to the number given (measured on production 2026-11-29; POSEWEAK170 describes the same
 * curve). A key naming a saved pose by id is untouched: saved poses are already in the engine's unit.
 */
function poseSequenceInRadians(sequence: readonly unknown[]): unknown[] {
  return sequence.map((key) => {
    const k = key as { angles?: unknown };
    if (!k || typeof k !== 'object' || !k.angles || typeof k.angles !== 'object') return key;
    return { ...k, angles: Object.fromEntries(Object.entries(k.angles as Record<string, unknown>).map(([bone, deg]) => [bone, typeof deg === 'number' ? (deg * Math.PI) / 180 : deg])) };
  });
}

function oneLine(v: unknown): string {
  return String(v).replace(/[\r\n\u2028\u2029]+/g, ' ');
}

function normalizePatternWindow(w: unknown): { from?: number; to?: number } | null | undefined {
  if (w === null) return null;
  if (!w || typeof w !== 'object') return undefined;
  const o = w as { from?: unknown; to?: unknown; startTime?: unknown; endTime?: unknown };
  const from = o.from ?? o.startTime;
  const to = o.to ?? o.endTime;
  const out: { from?: number; to?: number } = {};
  if (typeof from === 'number') out.from = from;
  if (typeof to === 'number') out.to = to;
  return out;
}

function emitBatchPatternJs(p: {
  action?: unknown;
  id?: unknown;
  kind?: unknown;
  members?: unknown;
  params?: unknown;
  window?: unknown;
}): string {
  const S = (x: unknown) => JSON.stringify(x);
  const action = String(p.action || 'create');
  const id = typeof p.id === 'string' && p.id.trim() ? p.id.trim() : null;
  const normWin = normalizePatternWindow(p.window);
  const resolveHelpers = `
const __resolvePatRef = (v) => (typeof v === 'string' && /^\\$\\d+$/.test(v) ? __ref(Number(v.slice(1))) : v);
const __resolvePatMembers = (m) => {
  if (Array.isArray(m)) return m.map(__resolvePatRef);
  if (m && typeof m === 'object') {
    const out = Object.assign({}, m);
    if (Array.isArray(out.ids)) out.ids = out.ids.map(__resolvePatRef);
    if (Array.isArray(out.refs)) out.refs = out.refs.map(__resolvePatRef);
    return out;
  }
  return m;
};
const __resolvePatParams = (pr) => {
  if (!pr || typeof pr !== 'object') return {};
  const out = Object.assign({}, pr);
  if (typeof out.target === 'string') out.target = __resolvePatRef(out.target);
  return out;
};`;

  if (!id) {
    return `return { success: false, error: ${S(`pattern ${action} needs an id`)} };`;
  }

  switch (action) {
    case 'create': {
      return `${resolveHelpers}
if (typeof app.addPattern !== 'function') return { success: false, error: 'app.addPattern unavailable — update FxTool' };
if (!${S(p.kind ?? null)}) return { success: false, error: ${S('pattern create needs kind: ' + PATTERN_KINDS.join(', '))} };
if (!${S(p.members ?? null)}) return { success: false, error: 'pattern create needs members: { names: [...] }, { ids: [...] }, { tag } or an array' };
const __patSpec = {
  id: ${S(id)},
  kind: ${S(p.kind)},
  members: __resolvePatMembers(${S(p.members)}),
  params: __resolvePatParams(${S(p.params || {})}),
  ${normWin ? `window: ${S(normWin)},` : ''}
};
const __patRes = app.addPattern(__patSpec);
if (__patRes && __patRes.ok) __createdPatterns.push(${S(id)});
return Object.assign({ success: !!(__patRes && __patRes.ok) }, __patRes || {});`.trim();
    }
    case 'modify': {
      return `${resolveHelpers}
if (typeof app.modifyPattern !== 'function') return { success: false, error: 'app.modifyPattern unavailable — update FxTool' };
const __patCh = {};
if (${S(p.params !== undefined)}) __patCh.params = __resolvePatParams(${S(p.params || {})});
if (${S(p.members !== undefined)}) __patCh.members = __resolvePatMembers(${S(p.members)});
if (${S(normWin !== undefined)}) __patCh.window = ${S(normWin)};
if (!__patCh.members) {
  const __cur = typeof app.getPattern === 'function' ? app.getPattern(${S(id)}) : null;
  const __m = __cur && __cur.spec && __cur.spec.members;
  if (__m && Array.isArray(__m.refs)) __patCh.members = __m.refs.slice();
}
const __patRes = app.modifyPattern(${S(id)}, __patCh);
return Object.assign({ success: !!(__patRes && __patRes.ok) }, __patRes || {});`.trim();
    }
    case 'remove':
      return `
if (typeof app.removePattern !== 'function') return { success: false, error: 'app.removePattern unavailable — update FxTool' };
const __hadPat = app.removePattern(${S(id)});
return __hadPat ? { success: true, removed: ${S(id)} } : { success: false, error: ${S(`no pattern "${id}"`)} };`.trim();
    default:
      return `return { success: false, error: ${S(`pattern batch op action "${action}" must be create, modify, or remove`)} };`;
  }
}
import { generateP5DrawCode } from '../tools/p5-compat/p5-helpers.js';
import { expandBatchMacros } from '../tools/batch-macros.js';
import {
  ItemType,
  SimpleAnimationType,
  RelationType,
  GeneratorName,
  CreateItemInputSchema,
  ScreenSpaceSchema,
  StepTimingSchema,
  CounterSchema,
  ImportMotionCaptureInputSchema,
  ModifyItemInputSchema,
  AddRelationInputSchema,
  AnimateItemInputSchema,
  KeyframeAnimateInputSchema,
  ExecuteGeneratorInputSchema,
  ApplyEffectInputSchema,
  SetBackgroundColorInputSchema,
  SetCanvasSizeInputSchema,
  Keyframe,
  CreateGlossySphereInputSchema,
  CreateDiagonalStripesInputSchema,
  LightDirection,
  Gradient,
  BatchCreateInputSchema,
  BatchModifyInputSchema,
  CreateGridInputSchema,
  BatchCreateItem,
  BatchModifyItem,
  CreateSceneInputSchema,
  CreateSceneInput,
  // Diagram types
  CreateDiagramShapeInputSchema,
  CreateDiagramShapeInput,
  ConnectInputSchema,
  ConnectInput,
  ConnectPortsInputSchema,
  ConnectPortsInput,
  AddPortsInputSchema,
  AddPortsInput,
  AutoLayoutInputSchema,
  AutoLayoutInput,
  GetDiagramShapesInputSchema,
  GetDiagramShapesInput,
  UpdateConnectorInputSchema,
  UpdateConnectorInput,
  RemoveConnectorInputSchema,
  RemoveConnectorInput,
  DiagramModeInputSchema,
  DiagramModeInput,
  // Agent flow mode types
  AgentStartJobInputSchema,
  AgentStartJobInput,
  AgentEndJobInputSchema,
  AgentEndJobInput,
  AgentResetInputSchema,
  AgentResetInput,
  AgentBatchExecuteInputSchema,
  AgentBatchExecuteInput,
  AgentExportInputSchema,
  AgentExportInput,
  AgentAnalyzeInputSchema,
  AgentAnalyzeInput,
  // Letter collage types
  CreateLetterCollageInputSchema,
  CreateLetterCollageInput,
  AnimateLetterCollageInputSchema,
  AnimateLetterCollageInput,
  // Map types
  LoadMapInputSchema,
  LoadMapInput,
  HighlightRegionsInputSchema,
  HighlightRegionsInput,
  UnhighlightRegionsInputSchema,
  UnhighlightRegionsInput,
  ApplyDataColorsInputSchema,
  ApplyDataColorsInput,
  ApplyTemplateInput,
  AddMarkerInputSchema,
  AddMarkerInput,
  AddMapLabelsInputSchema,
  AddMapLabelsInput,
  PanMapInputSchema,
  PanMapInput,
  ZoomMapInputSchema,
  ZoomMapInput,
  ImportCustomMapInputSchema,
  ImportCustomMapInput,
  GetRegionAtPointInputSchema,
  GetRegionAtPointInput,
  // Map animation/CSV types
  AnimateMapRegionsInputSchema,
  AnimateMapRegionsInput,
  AnimateMapWaveInputSchema,
  AnimateMapWaveInput,
  StopMapAnimationsInputSchema,
  StopMapAnimationsInput,
  ExportMapRegionCSVInputSchema,
  ExportMapRegionCSVInput,
  ImportMapRegionCSVInputSchema,
  ImportMapRegionCSVInput,
  SelectMapRegionsInputSchema,
  SelectMapRegionsInput,
  DeselectMapRegionsInputSchema,
  DeselectMapRegionsInput,
  // Globe + world tour types
  GlobeEnableInputSchema,
  GlobeEnableInput,
  GlobeRotateToInputSchema,
  GlobeRotateToInput,
  GlobeSpinInputSchema,
  GlobeSpinInput,
  WorldTourInputSchema,
  WorldTourInput,
  StopWorldTourInputSchema,
  StopWorldTourInput,
  PinToGlobeInputSchema,
  PinToGlobeInput,
  TourItemInputSchema,
  TourItemInput,
  // Custom relation/code types
  RegisterCustomRelationInputSchema,
  RegisterCustomRelationInput,
  ExecuteCustomCodeInputSchema,
  ExecuteCustomCodeInput,
  // Mask types
  ApplyAnimatedMaskInputSchema,
  ApplyAnimatedMaskInput,
  ApplyCustomMaskInputSchema,
  ApplyCustomMaskInput,
  RemoveMaskInputSchema,
  RemoveMaskInput,
  // Image import types
  ImportImageInput,
  // Scene management types
  ManageScenesInput,
  ScenePlaybackInput,
  SceneGraphInput,
  SceneGraphInputSchema,
  SequenceInput,
  SequenceInputSchema,
  StaggerInput,
  StaggerInputSchema,
  PatternInputSchema,
  type PatternInput,
  FlipInput,
  FlipInputSchema,
  // New consolidated tool types
  SelectionInput,
  TransformInput,
  BrandKitInput,
  ComponentInput,
  ArtboardInput,
  CommentInput,
  ProvenanceInput,
  SceneDiffInput,
  AudioBeatsInput,
  TemplateParamsInput,
  ComposeInput,
  HistoryInput,
  ImageFilterInput,
  LassoInput,
  CutoutStyleInput,
  PrecompInput,
  BackgroundInput,
  QueryInput,
  QueryCapabilitiesInput,
  QueryCapabilitiesInputSchema,
  // New parity tools
  DeformInput,
  HandDrawnInput,
  PenFigureInput,
  CreateCharacterInput,
  CharacterActionInput,
  CharacterPoseInput,
  SpriteSheetInput,
  InteractionInput,
  ExportWidgetInput,
  ExportWidgetHtmlInput,
  CreateChartInput,
  MagicInput,
  PhysicsInput,
  MeasurementInput,
  GeometryInput,
  EquationPathInput,
  EventInput,
  ConstructionSequenceInput,
  ValidateSceneInput,
  CaptureFramesInput,
  CaptureSheet,
  PlaceOnSurfaceInputSchema,
  AccessibilityCheckInput,
  InstantiateOntologyInput,
  LintSceneInput,
  MediaInput, TextStyleInput, TextEffectInput, DesignMediumInput, RelightInput, ShaderGraphInput, ChoreographInput, EmitterInput, RenderHookInput, MorphSequenceInput, OriginalCharacterInput, LookInput, ShatterImageInput, ImportLayeredCharacterInput, GameInput, World3DInput,
  CropImageInput,
  PathOpInput,
  MotionInput,
  SoundInput,
  InterchangeInput,
  StickInput,
  InstancesInput,
  StoryInput,
  ChromaKeyInput,
  RiggingInput,
  GroupInput,
  CameraDirectorInput,
  DetectObjectsInput,
  ExtractObjectInput,
  ArrangeInput,
  GeneratorRegion,
  KEYFRAME_EASINGS,
  EASING_DESCRIPTIONS,
  MaskTypeSchema,
  MaskPresetSchema,
  StyledSceneInput,
} from './schemas.js';
import { OntologyCompiler } from '../ontology/ontology-compiler.js';
import { z } from 'zod';

// =============================================================================
// HELPER FUNCTIONS
// =============================================================================

/**
 * Check if a color value is a gradient object
 */
function isGradient(color: unknown): color is Gradient {
  return typeof color === 'object' && color !== null && 'type' in color && 'stops' in color;
}

/**
 * A soundtrack render's sounds as a reply carries them (SNDGAIN37, FxTool #423). `sounds` became the per-cue list
 * ({id, start, end, soundingEnd, tailCut?}, one per placed occurrence, loops included) with the count moved to
 * `soundCount`; an older studio's `sounds` is the count. The list is capped so a looping score cannot flood a reply.
 */
const SOUNDTRACK_SOUNDS_JS = `...(function (r) {
      var list = Array.isArray(r.sounds) ? r.sounds : null;
      var count = typeof r.soundCount === 'number' ? r.soundCount : (typeof r.sounds === 'number' ? r.sounds : (list ? list.length : undefined));
      return Object.assign({},
        count !== undefined ? { soundCount: count } : {},
        typeof r.soundingEnd === 'number' ? { soundingEnd: r.soundingEnd } : {},
        list ? { sounds: list.slice(0, 50) } : {},
        list && list.length > 50 ? { soundsTruncated: list.length - 50 } : {});
    })(r)`;

/**
 * A colour OBJECT is a gradient spec, checked before it reaches the engine.
 *
 * {gradient: true, stops: ['#a', '#b']} — no type, bare-string stops, invalid
 * hex — went to the engine as a plain colour and drew NOTHING, with success
 * (round 9 ads, 1.82). The shape the tools document is {type: 'linear' |
 * 'radial', stops: [{color, offset}], origin?, destination?}. Near-misses are
 * normalised (a missing type is linear; bare stops get even offsets); what
 * cannot be read is refused by name, with the shape.
 */
function normalizeGradientSpec(v: unknown, key: string): { gradient: Gradient } | { error: string } {
  const o = v as Record<string, unknown>;
  const rawStops = Array.isArray(o.stops) ? o.stops : null;
  const shape = `${key} as a gradient is {type: 'linear' | 'radial', stops: [{color: '#rrggbb', offset: 0..1}, …], origin?: [x, y], destination?: [x, y]}.`;
  if (!rawStops || rawStops.length < 2) return { error: `${key} is an object but not a gradient with at least 2 stops, so nothing would be drawn. ${shape}` };
  const hexOk = (c: string) => !c.startsWith('#') || /^#([0-9a-f]{3}|[0-9a-f]{4}|[0-9a-f]{6}|[0-9a-f]{8})$/i.test(c);
  const n = rawStops.length;
  const stops: Array<{ color: string; offset: number }> = [];
  for (let i = 0; i < n; i++) {
    const st = rawStops[i] as unknown;
    const color = typeof st === 'string' ? st : (st && typeof (st as { color?: unknown }).color === 'string' ? (st as { color: string }).color : null);
    const offset = typeof st === 'string' ? i / (n - 1) : Number((st as { offset?: unknown }).offset ?? i / (n - 1));
    if (!color || !hexOk(color.trim())) return { error: `${key} stop ${i} has colour ${JSON.stringify(color)}, which is not a colour (a hex needs 3, 4, 6 or 8 digits). ${shape}` };
    if (!(offset >= 0 && offset <= 1)) return { error: `${key} stop ${i} has offset ${JSON.stringify((st as { offset?: unknown }).offset)}; offsets run 0 to 1. ${shape}` };
    stops.push({ color: color.trim(), offset });
  }
  // THE ENDS AS [x, y] (MILKYRIDGE36 re-run). {x, y} was read as point[0] / point[1], both undefined: the studio
  // stored a gradient with NaN ends, create said success, and every export then failed in createLinearGradient.
  // {x, y} is read; anything else is refused by name.
  const ends: Record<string, [number, number]> = {};
  for (const end of ['origin', 'destination'] as const) {
    const p = o[end] as unknown;
    if (p === undefined || p === null) continue;
    const xy: unknown[] | null = Array.isArray(p) ? p : (typeof p === 'object' ? [(p as { x?: unknown }).x, (p as { y?: unknown }).y] : null);
    if (!xy || xy.length < 2 || !Number.isFinite(Number(xy[0])) || !Number.isFinite(Number(xy[1])) || typeof xy[0] === 'boolean' || typeof xy[1] === 'boolean' || xy[0] === '' || xy[1] === '') {
      return { error: `${key} ${end} ${JSON.stringify(p)} is not a point: give [x, y] or {x, y} in canvas pixels. ${shape}` };
    }
    ends[end] = [Number(xy[0]), Number(xy[1])];
  }
  const type = o.type === 'radial' ? 'radial' : 'linear';
  return { gradient: { ...(o as object), ...ends, type, stops } as unknown as Gradient };
}

/**
 * Generate Paper.js gradient code for a fill color
 */
function generateGradientCode(
  gradient: Gradient,
  itemVarName: string,
  position: { x: number; y: number },
  propertyName: 'fillColor' | 'strokeColor' = 'fillColor'
): string {
  const { type, stops, origin, destination } = gradient;
  const stopsCode = stops.map(s => `[${jsLiteral(s.color)}, ${s.offset}]`).join(', ');

  if (type === 'radial') {
    // A RADIAL CORE BELONGS ON THE ITEM, NOT ON THE NUMBER ASKED FOR (17
    // RADIALOFFSET). The origin was the REQUESTED position and the radius a
    // fixed 50 px: whenever (x, y) placed the item as a corner (an anchor, a
    // default position) the core landed up-left by half the item, and a 300 px
    // circle got a 50 px core. Read from the created item's bounds instead —
    // centre and right-centre, as the engine's own _parseColor does — with the
    // request only as the fallback when the item has no bounds. An origin or
    // destination the caller gave is kept as given.
    const fx = position.x, fy = position.y;
    const o = origin ? `[${origin[0]}, ${origin[1]}]` : `(__gb ? [__gb.x + __gb.width / 2, __gb.y + __gb.height / 2] : [${fx}, ${fy}])`;
    const d = destination ? `[${destination[0]}, ${destination[1]}]`
      : origin ? `(__gb ? [${origin[0]} + __gb.width / 2, ${origin[1]}] : [${origin[0]} + 50, ${origin[1]}])`
      : `(__gb ? [__gb.x + __gb.width, __gb.y + __gb.height / 2] : [${fx + 50}, ${fy}])`;
    return `
${itemVarName}.${propertyName} = (function() {
  const __b = ${itemVarName} && ${itemVarName}.bounds;
  const __gb = __b && isFinite(__b.x) && isFinite(__b.y) && __b.width > 0 && __b.height > 0 ? __b : null;
  return {
    gradient: {
      stops: [${stopsCode}],
      radial: true
    },
    origin: ${o},
    destination: ${d}
  };
})();`;
  }

  // A LINEAR RAMP FITS THE ITEM, top to bottom, as the engine's own app.create does (FIREFLY31). This was a fixed
  // 100 px diagonal at the requested position. Leaving the ends out is not enough here: this assigns straight to
  // Paper, where a gradient with no ends is zero-length. An end the caller gave is kept as given.
  const fx = position.x, fy = position.y;
  const o = origin ? `[${origin[0]}, ${origin[1]}]`
    : destination ? `[${destination[0]}, __gb ? __gb.y : ${fy - 50}]`
    : `(__gb ? [__gb.x + __gb.width / 2, __gb.y] : [${fx}, ${fy - 50}])`;
  const d = destination ? `[${destination[0]}, ${destination[1]}]`
    : origin ? `[${origin[0]}, __gb ? __gb.y + __gb.height : ${fy + 50}]`
    : `(__gb ? [__gb.x + __gb.width / 2, __gb.y + __gb.height] : [${fx}, ${fy + 50}])`;
  return `
${itemVarName}.${propertyName} = (function() {
  const __b = ${itemVarName} && ${itemVarName}.bounds;
  const __gb = __b && isFinite(__b.x) && isFinite(__b.y) && __b.width > 0 && __b.height > 0 ? __b : null;
  return {
    gradient: {
      stops: [${stopsCode}],
      radial: false
    },
    origin: ${o},
    destination: ${d}
  };
})();`;
}

/**
 * Generate shadow code for an item
 */
function generateShadowCode(
  itemVarName: string,
  shadowColor?: string,
  shadowBlur?: number,
  shadowOffset?: [number, number]
): string {
  const lines: string[] = [];

  if (shadowColor) {
    lines.push(`${itemVarName}.shadowColor = ${jsLiteral(shadowColor)};`);
  }
  if (shadowBlur !== undefined) {
    lines.push(`${itemVarName}.shadowBlur = ${shadowBlur};`);
  }
  if (shadowOffset) {
    lines.push(`${itemVarName}.shadowOffset = new paper.Point(${shadowOffset[0]}, ${shadowOffset[1]});`);
  }

  return lines.join('\n');
}

/**
 * Generate blend mode code for an item
 */
function generateBlendModeCode(itemVarName: string, blendMode: string): string {
  return `${itemVarName}.blendMode = ${jsLiteral(blendMode)};`;
}

// =============================================================================
// CODE TEMPLATES
// =============================================================================

/**
 * Template for creating items with support for gradients, shadows, and blend modes
 */
const UNSAFE_ID_CHARS = /['"`\\\n\r\u2028\u2029]/;

function generateCreateItemCode(
  itemType: ItemType,
  position: { x: number; y: number },
  properties: Record<string, unknown>,
  dataFlags?: Record<string, unknown>,
  positionGiven = true,
): string {
  // AN ID OF YOUR OWN IS SPLICED INTO LATER CALLS' CODE. Most tools now quote it,
  // not all yet, so an id carrying a quote, a backslash or a line break would
  // break those later calls: refused here, by name, before anything is made.
  if (typeof properties.id === 'string' && UNSAFE_ID_CHARS.test(properties.id)) {
    return `
// Create ${oneLine(itemType)} — refused: an id later calls could not address
({ success: false, error: ${jsLiteral(`properties.id ${JSON.stringify(properties.id)} has a quote, backslash or line break, so later calls could not address the item. Nothing was made. Use letters, digits, spaces, - and _ (e.g. "bobs-hat").`)} });`.trim();
  }
  // Colour objects are gradient specs: normalised, or refused by name.
  for (const key of ['color', 'fillColor', 'strokeColor']) {
    const v = properties[key];
    if (v && typeof v === 'object' && !Array.isArray(v)) {
      const g = normalizeGradientSpec(v, key);
      if ('error' in g) {
        return `
// Create ${oneLine(itemType)} — refused: an unreadable gradient would draw nothing
({ success: false, error: ${JSON.stringify(g.error)} });`.trim();
      }
      properties = { ...properties, [key]: g.gradient };
    }
  }

  // Aliases for text items: text -> content (B66), textAlign / align -> justification (B89)
  if (properties.content === undefined && properties.text !== undefined) {
    properties = { ...properties, content: properties.text };
  }
  // The alias replaces the key: left beside justification, the engine's receipt
  // reported textAlign 'justify' as refused while it had been applied.
  if (properties.justification === undefined) {
    const alignKey = properties.textAlign !== undefined ? 'textAlign' : properties.align !== undefined ? 'align' : null;
    if (alignKey) {
      const { [alignKey]: alignValue, ...rest } = properties;
      properties = { ...rest, justification: cssAlignToJustification(alignValue) };
    }
  }

  // Extract special properties that need separate handling
  const {
    color,
    fillColor,
    strokeColor,
    shadowColor,
    shadowBlur,
    shadowOffset,
    blendMode,
    opacity,
    contentType,
    contentFormat,
    countdownTarget,
    countdownEndText,
    ...baseProperties
  } = properties;

  // A PATH KEEPS ITS OWN COORDINATES WHEN NO POSITION WAS ASKED FOR (round 9
  // HH, 1.81). The schema defaults position to (400, 300), and the engine
  // places pathData AT x / y (so origin-centred data can be positioned) — so a
  // pathData path authored in canvas coordinates was moved to the default,
  // off by (+99.5, -170). The segments form was untouched only by accident of
  // the engine's branch. With no position from the caller, a coordinate-built
  // item (path from pathData / segments, line, arc) gets no x / y at all.
  const omitXY = !positionGiven && isCoordinateBuilt(itemType, properties);
  // `fit` is applied through app.fitText after creation (below), not sent to
  // create(), so a studio without it cannot half-read it.
  const textFit = itemType === 'text' && baseProperties.fit && typeof baseProperties.fit === 'object' ? baseProperties.fit as Record<string, unknown> : null;
  const { fit: _fitDropped, ...createProps } = baseProperties;
  void _fitDropped;
  // Wrap keys on text (TXTWRAP40): consumed here and applied through app.wrapText after create; never sent to create().
  const textWrap = itemType === 'text' ? textWrapRequest(properties) : null;
  // width alone stays in: create() records it on the item (data.width), it just does not size a text.
  if (textWrap) for (const k of [...textWrap.consumed, ...Object.keys(textWrap.ignoredHints)]) if (!(k === 'width' && !textWrap.consumed.includes('width'))) delete createProps[k];
  let textDirection = itemType === 'text' ? takeDirection(createProps) : null;
  // RIGHT-TO-LEFT TEXT WITH NO DIRECTION GIVEN. The engine's default is auto,
  // but it records nothing, so nothing could confirm it. For content with any
  // RTL script, auto is sent explicitly — recorded, so checkable — and the
  // result says which way it resolved.
  if (itemType === 'text' && !textDirection && typeof createProps.content === 'string' && RTL_SCRIPT.test(createProps.content)) {
    createProps.direction = 'auto';
    textDirection = { value: 'auto' };
  }
  if (textDirection && 'value' in textDirection && textDirection.value === 'auto' && typeof createProps.content === 'string') {
    textDirection.resolved = baseDirection(createProps.content);
  }
  const textTabular = itemType === 'text' && wantsTabular(createProps) === true;
  const textTypography = itemType === 'text' ? typographyRequest(createProps) : [];
  const createFillOpacity = createProps.fillOpacity !== undefined;
  const textStrokePos = itemType === 'text' ? takeStrokePosition(createProps, false) : null;
  const params: Record<string, unknown> = {
    ...(omitXY ? {} : { x: position.x, y: position.y }),
    ...withRadiusAxes(createProps),
  };

  // "NO FILL" HAS THREE SPELLINGS, AND NONE OF THEM WORKED (round 7 AA, 1.50).
  // fillColor:null was dropped by a truthiness check, so the engine's default
  // blue applied; 'transparent' reached Paper, which read it as black. A
  // stroke-only rectangle — whiteboard line art — could not be made at create.
  // All three now mean no fill, applied after the item exists.
  const noFill = (v: unknown) => v === null || (typeof v === 'string' && /^(transparent|none)$/i.test(v.trim()));
  const clearFill = (fillColor !== undefined && noFill(fillColor)) || (fillColor === undefined && color !== undefined && noFill(color));
  // A STROKE WITH NO FILL IS AN OUTLINE (issue #29 O7). A closed shape given
  // only a strokeColor took the engine's default fill, so a ring came out as a
  // blue disc with a red rim. Naming a stroke and no fill now means no fill.
  const outlineOnly = isStrokeOnly(itemType, properties) && !clearFill;

  // `color` ON A CLOSED PATH IS ITS FILL.
  //
  // The engine's path branch paints `color` as the STROKE whenever no fillColor
  // is given — right for an open line, and the opposite of every shape, where
  // color is the fill. So a closed blob or hand-drawn badge passed {color} came
  // out as a hollow outline (round 6 U, 1.41). A closed path (closed:true, or
  // pathData ending in Z) now takes color as its fill; an open one keeps the
  // stroke it always had, so existing line drawings are unchanged.
  const pathData = typeof baseProperties.pathData === 'string' ? baseProperties.pathData.trim() : '';
  const closedPath = itemType === 'path'
    && (baseProperties.closed === true || /z$/i.test(pathData));
  if (closedPath && color && !isGradient(color) && fillColor === undefined && strokeColor === undefined) {
    params.fillColor = color;
  }

  // Handle simple solid colors in params
  if (color && !isGradient(color) && !noFill(color)) {
    params.color = color;
  }
  if (fillColor && !isGradient(fillColor) && !noFill(fillColor)) {
    params.fillColor = fillColor;
  }
  if (strokeColor && !isGradient(strokeColor)) {
    params.strokeColor = strokeColor;
  }

  // RENDER-TIME SURFACES ARE A TAGGED PLATE.
  //
  // `shader` and `field` are drawn per pixel from the scene document. What is
  // created is a rectangle carrying the id, position, size and colour, tagged
  // data.renderAs + data.renderParams. The studio adopts that plate and draws
  // the surface over it in the live view, stills and every export (FxTool D19);
  // the cloud rasterizer draws it from the same tags. A studio too old to adopt
  // it still shows a readable, addressable plate rather than a hole, which is
  // why this does not call create('shader').
  if (itemType === 'shader' || itemType === 'field') {
    const plate: Record<string, unknown> = {
      x: position.x,
      y: position.y,
      width: (params.width as number) ?? 200,
      height: (params.height as number) ?? 200,
      fillColor: (params.fillColor as string) ?? (params.fill as string) ?? '#334155',
    };
    if (params.id) plate.id = params.id;
    if (params.opacity != null) plate.opacity = params.opacity;
    return `
// ${oneLine(itemType)} — a render-time surface: a plate tagged with what to draw over it.
const item = app.create('rectangle', ${JSON.stringify(plate, null, 2)});
if (item && item.data) { item.data.renderAs = ${JSON.stringify(itemType)}; item.data.renderParams = ${JSON.stringify(params)}; }
// The snippet's value is its last statement's, which was the assignment above:
// the caller got renderParams back and no itemId to address the item by.
// ONE outer paren pair: the governor's wrapTrailingReturn reads a top-level
// \`}\` as a statement end, so a bare ternary of object literals is not wrapped
// and its value is lost.
((item && item.data)
  ? { itemId: item.data.registryId, type: ${JSON.stringify(itemType)}, position: { x: ${position.x}, y: ${position.y} } }
  : { success: false, error: 'the plate for this ' + ${jsLiteral(itemType)} + ' was not created.' });`;
  }

  // AN UNKNOWN ANCHOR IS INVISIBLE OVER MCP.
  //
  // The engine names a bad anchor through console.warn and leaves (x, y) as
  // the centre — good behaviour in the editor, and nothing at all here, since
  // the production build strips console.warn. A typo would therefore displace
  // the item by half its own size, which is the exact bug `anchor` exists to
  // remove, arriving silently. Checked before it is sent instead.
  const ANCHORS = ['top-left', 'top', 'top-right', 'left', 'center', 'centre', 'right', 'bottom-left', 'bottom', 'bottom-right'];
  const ACCEPTED_ANCHORS = ['top-left', 'top', 'top-right', 'left', 'center', 'right', 'bottom-left', 'bottom', 'bottom-right'];
  const anchorGiven = params.anchor ?? params.origin;
  if (anchorGiven !== undefined) {
    const normalized = String(anchorGiven).toLowerCase().replace(/[\s_]+/g, '-');
    if (!ANCHORS.includes(normalized)) {
      return `
// Create ${oneLine(itemType)} — refused, rather than silently centred
({ success: false, error: ${JSON.stringify(
        `anchor ${JSON.stringify(String(anchorGiven))} is not one of ${ACCEPTED_ANCHORS.join(', ')}. `
        + 'The engine would leave x/y as the CENTRE and say so only in a console this tool cannot read, '
        + 'so the item would land half its own size away with nothing to explain it.',
      )} });`.trim();
    }
    if (params.anchor !== undefined) params.anchor = normalized;
    if (params.origin !== undefined) params.origin = normalized;
  }

  // AN UNREAD PROPERTY IS DROPPED WITHOUT A WORD — SO SAY THE WORD HERE.
  //
  // `properties` is free-form and create() returns an item whatever it is
  // given, so {blur: 12, backdropFilter: 'blur(8px)'} produced a crisp shape and
  // a successful call; the caller learned only by rendering. The allowlist is
  // generated from the engine (what create() and normalizeParams() read), and
  // the handful this emitter consumes itself are added. Reported back, not
  // refused: the item is still what the caller asked for in every other way,
  // and a refusal would cost a re-issue over one typo.
  //
  // The generated allowlist says what create() READS, for any type; the text
  // keys it reads apply only to text (the engine gates them on PointText). So
  // on another type they are reported whatever the list says. `direction` is
  // not among them: an arc reads it as its sweep.
  const textOnly = (k: string) => (TEXT_STYLE_KEYS as readonly string[]).includes(k) || k === 'fit' || k === 'textDirection' || k === 'dir'
    || (TABULAR_KEYS as readonly string[]).includes(k) || k === 'strokePosition' || k === 'maxWidth' || k === 'wrapWidth' || k === 'wordWrap';
  // SCALE AT CREATE (CROWMOON, mcp-cloud #25). create() reads no scale, so a
  // squashed circle (a crescent's cutter) came back round and the keys were
  // reported ignored. They are applied right after create through
  // app.modifyItem, the engine's own modify path: ABSOLUTE scaling (Paper's
  // item.scale() is relative, so a later modify_item {scaleX} would multiply on
  // top of it). `scale` sets both axes; scaleX / scaleY override it.
  const createScale: { scaleX?: number; scaleY?: number } = {};
  const num = (v: unknown) => (typeof v === 'number' || typeof v === 'string') && Number.isFinite(Number(v)) && Number(v) > 0 ? Number(v) : undefined;
  const uniform = num(properties.scale);
  if (uniform !== undefined) { createScale.scaleX = uniform; createScale.scaleY = uniform; }
  if (num(properties.scaleX) !== undefined) createScale.scaleX = num(properties.scaleX);
  if (num(properties.scaleY) !== undefined) createScale.scaleY = num(properties.scaleY);
  const hasCreateScale = Object.keys(createScale).length > 0;
  const SCALE_KEYS = ['scale', 'scaleX', 'scaleY'];
  // VISIBLE AT CREATE. create() does not read visible, so a shape made hidden (a morph target, a reveal) was
  // drawn; it was reported ignored. A boolean is applied to the item right after create.
  const createVisible = typeof properties.visible === 'boolean' ? properties.visible : undefined;
  // SHADOW OFFSET PER AXIS (SHADOFFX37 / SHADOFFY37). shadowOffsetX / shadowOffsetY are the names a keyframe animates,
  // and create reported them ignored ("check the spelling"), so a static offset at create was unobtainable. Applied
  // to the item's shadowOffset right after create, merged with a shadowOffset pair if one is also given.
  const finiteOf = (v: unknown) => (typeof v === 'number' || (typeof v === 'string' && v.trim() !== '')) && Number.isFinite(Number(v)) ? Number(v) : undefined;
  const createShadowX = finiteOf(properties.shadowOffsetX), createShadowY = finiteOf(properties.shadowOffsetY);
  const ignored = Object.keys(properties).filter((k) => !(k === 'shadowOffsetX' && createShadowX !== undefined) && !(k === 'shadowOffsetY' && createShadowY !== undefined)).filter((k) => !(k === 'visible' && createVisible !== undefined)).filter((k) => !(hasCreateScale && SCALE_KEYS.includes(k) && num(properties[k]) !== undefined)).filter((k) => itemType === 'text'
    ? (!CREATE_KNOWN_KEYS.has(k) && !textOnly(k) && !(DIRECTION_KEYS as readonly string[]).includes(k))
      || (k === 'letterSpacing' && letterSpacingCss(properties[k]) === undefined)
    : !CREATE_KNOWN_KEYS.has(k) || textOnly(k))
    .filter((k) => !(textWrap && (textWrap.consumed.includes(k) || textWrap.ignoredHints[k])));
  // Wrap keys on text that could not be applied: reported with the spelling that works (width was silent, TXTWRAP40).
  const wrapIgnored = textWrap ? Object.keys(textWrap.ignoredHints) : [];

  // Build the code
  let code = `
// Create ${oneLine(itemType)} item
const item = app.create(${jsLiteral(itemType)}, ${JSON.stringify(params, null, 2)});`;

  // Add gradient support for colors
  if (color && isGradient(color)) {
    code += generateGradientCode(color, 'item', position, 'fillColor');
  }
  if (fillColor && isGradient(fillColor)) {
    code += generateGradientCode(fillColor as Gradient, 'item', position, 'fillColor');
  }
  if (strokeColor && isGradient(strokeColor)) {
    code += generateGradientCode(strokeColor as Gradient, 'item', position, 'strokeColor');
  }
  // A GRADIENT FILL GETS NO STROKE IT WAS NOT GIVEN (GRADTRAIL37 / GRADRIM36). The gradient is assigned after
  // create(), which therefore saw no fill, and the studio's path branch gives a path with no fill its default
  // indigo stroke: a hairline round the shape, and a speckle trail behind it as it moved. Asked-for strokes stand.
  if (((color && isGradient(color)) || (fillColor && isGradient(fillColor)))
      && strokeColor === undefined && properties.strokeWidth === undefined && !(itemType === 'path' && !closedPath)) {
    code += `
if (item) item.strokeColor = null;`;
  }

  // Add shadow support
  const shadowCode = generateShadowCode(
    'item',
    shadowColor as string | undefined,
    shadowBlur as number | undefined,
    shadowOffset as [number, number] | undefined
  );
  if (shadowCode) {
    code += '\n' + shadowCode;
  }

  // Add blend mode support
  if (blendMode) {
    code += '\n' + generateBlendModeCode('item', blendMode as string);
  }

  if (clearFill || outlineOnly) code += `\nitem.fillColor = null;`;

  // DASHES, CAPS AND JOINS FOR EVERY SHAPE (round 7 Z, 1.54). create() applies
  // them only in its path / line / pattern branches; the shared tail sets a
  // stroke's colour and width for every type but not these, so a dashed circle
  // rendered solid and nothing said so (the key is on create()'s read list, so
  // the unread-property report could not catch it). Re-applied here for every
  // type; on a path it repeats the engine's own value.
  const strokeStyle: string[] = [];
  if (Array.isArray(properties.dashArray)) strokeStyle.push(`item.dashArray = ${JSON.stringify(properties.dashArray)};`);
  if (typeof properties.strokeCap === 'string') strokeStyle.push(`item.strokeCap = ${JSON.stringify(properties.strokeCap)};`);
  if (typeof properties.strokeJoin === 'string') strokeStyle.push(`item.strokeJoin = ${JSON.stringify(properties.strokeJoin)};`);
  if (strokeStyle.length) code += `\n${strokeStyle.join('\n')}`;

  // Add opacity support
  if (opacity !== undefined) {
    code += `\nitem.opacity = ${opacity};`;
  }
  if (createVisible !== undefined) {
    code += `
if (item) item.visible = ${createVisible};`;
  }
  if (hasCreateScale) {
    code += `
const __scale = (function(it) {
  // A studio whose create() applies scale (FxTool #262) already has it: nothing to redo.
  const __want = ${JSON.stringify(createScale)};
  const __s0 = (it && it.scaling) || { x: 1, y: 1 };
  const __near = function(a, b) { return b === undefined || Math.abs(a - b) < 1e-6; };
  if (__near(__s0.x, __want.scaleX) && __near(__s0.y, __want.scaleY)) return { applied: true, x: __s0.x, y: __s0.y };
  if (!it || !it.data || typeof app.modifyItem !== 'function') return { applied: false, note: 'this studio has no app.modifyItem, so the scale was not applied at create; set it with pinepaper_modify_item.' };
  app.modifyItem(it.data.registryId, __want);
  const s = it.scaling || { x: 1, y: 1 };
  return { applied: true, x: s.x, y: s.y };
})(item);`;
  }

  if (itemType === 'text') code += emitTextStyle('item', properties);
  // The vertical hold follows the anchor, as the engine's own create step
  // derives it (1.90): without it the fit held the centre, and a top-left
  // anchored headline's top edge drifted on every refit.
  if (textDirection) code += emitDirectionCheck('item', textDirection);
  if (textTabular) code += emitTabularCheck('item');
  if (textTypography.length) code += emitTypographyCheck('item', textTypography);
  if (createFillOpacity) code += emitFillOpacityCheck('item');
  if (createShadowX !== undefined || createShadowY !== undefined) {
    code += `\nif (item && typeof paper !== 'undefined') { const __so = item.shadowOffset || { x: 0, y: 0 }; item.shadowOffset = new paper.Point(${createShadowX ?? '__so.x'}, ${createShadowY ?? '__so.y'}); }`;
  }
  if (textStrokePos) code += emitStrokePositionCheck('item', textStrokePos);
  if (textFit) code += `\nlet __textFit = null;${emitTextFit('item', textFit, JSON.stringify(anchorHold(properties.anchor ?? properties.origin) ?? null))}`;
  const wrapWidth = textWrap?.width;
  if (wrapWidth !== undefined && !textFit) code += emitTextWrap('item', wrapWidth, anchorHold(properties.anchor ?? properties.origin));

  // After opacity, so the "on" level of the lifetime is the item's own.
  // A numeric `lifetime` is the studio's alias of ttl on create (FxTool B125;
  // emitters, where it means each particle's life, are not made here).
  // Resolved here too: with bornAt beside it, passing ttl undefined would reset
  // the item to "until the end" after create() had set the alias.
  const createTtl = properties.ttl ?? (typeof properties.lifetime === 'number' ? properties.lifetime : undefined);
  const hasLifetime = properties.bornAt !== undefined || createTtl !== undefined;
  if (hasLifetime) {
    code += `\nlet __lifetime = null;${emitLifetime('item', properties.bornAt, createTtl)}`;
  }

  // Ensure item is visible above backgrounds/generators
  code += `\nif (item.bringToFront) item.bringToFront();`;

  // selectable / isDraggable / isDecorative live on item.data, not in params.
  if (dataFlags && Object.keys(dataFlags).length > 0) {
    code += `\nif (item.data) Object.assign(item.data, ${JSON.stringify(dataFlags)});`;
  }

  // Add dynamic content support for text items
  if (contentType && itemType === 'text') {
    const opts: Record<string, unknown> = {};
    if (contentFormat) opts.format = contentFormat;
    if (countdownTarget !== undefined) opts.countdownTarget = countdownTarget;
    if (countdownEndText) opts.countdownEndText = countdownEndText;
    code += `\nif (app.setDynamicContent) app.setDynamicContent(item, ${jsLiteral(contentType)}, ${JSON.stringify(opts)});`;
  }

  const loadsFont = itemType === 'text' && typeof properties.fontFamily === 'string' && properties.fontFamily.trim() !== '';
  // A LINE WITH `from` IS DRAWN WHERE from AND to SAY (issue #29 O8). They are
  // canvas coordinates, so position does not move it, and the result reported
  // the position asked for while the line sat at the top-left: a line from
  // [0, 0] to [200, 0] "created at (400, 300)". The result reads where it is.
  const lineIgnoresPosition = itemType === 'line' && properties.from !== undefined && positionGiven;
  const reportActualPosition = omitXY || lineIgnoresPosition;
  const warnings: string[] = [];
  if (ignored.length > 0) {
    warnings.push(`${ignored.join(', ')} ${ignored.length > 1 ? 'are' : 'is'} not read when creating an item, so ${ignored.length > 1 ? 'they had' : 'it had'} no effect. `
      + 'Check the spelling against this item type\'s documented properties.');
  }
  for (const k of wrapIgnored) warnings.push(`${k} had no effect: ${textWrap!.ignoredHints[k]}.`);
  if (wrapWidth !== undefined && textFit) warnings.push('maxWidth was not applied separately: fit wraps the text to fit.maxWidth, and the studio keeps the fit box on later refits.');
  if (lineIgnoresPosition) {
    warnings.push('a line runs from `from` to `to` in canvas coordinates, so position did not move it: position is where the line is now. Give the endpoints where the line goes.');
  }

  code += `
const itemId = item.data.registryId;
// Debounced where the studio has it: a full snapshot per create made one-call-per-item building O(items) a call.
app.historyManager[app.historyManager.saveStateDebounced ? 'saveStateDebounced' : 'saveState']();

// Return item info
({ itemId, type: ${jsLiteral(itemType)}${outlineOnly ? `, fill: ${JSON.stringify(OUTLINE_NOTE)}` : ''}${textFit ? ', textFit: __textFit' : ''}${wrapWidth !== undefined && !textFit ? ', textWrap: __textWrap' : ''}${textDirection ? ', direction: __direction' : ''}${textTabular ? ', tabularFigures: __tabular' : ''}${textTypography.length ? ', typography: __typography' : ''}${createFillOpacity ? ', fillOpacity: __fillOpacity' : ''}${textStrokePos ? ', strokePosition: __strokePos' : ''}${hasCreateScale ? ', scale: __scale' : ''}, position: ${reportActualPosition ? `(item.position ? { x: item.position.x, y: item.position.y } : null)` : `{ x: ${position.x}, y: ${position.y} }`}${hasLifetime ? ', lifetime: __lifetime' : ''}${loadsFont ? ', ...(__font ? { font: __font } : {})' : ''}${ignored.length + wrapIgnored.length > 0
    ? `, ignoredProperties: ${JSON.stringify([...ignored, ...wrapIgnored])}` : ''}${warnings.length > 0 ? `, warning: ${JSON.stringify(warnings.join(' '))}` : ''} });`;

  // Loading a font is async, and it has to happen BEFORE create() measures the
  // text — so only this case becomes an async IIFE; every other create stays a
  // plain snippet ending in its (-led result.
  if (loadsFont) {
    const body = code.trim().replace(/\(\{ itemId([\s\S]*)\}\);$/, 'return { itemId$1 };');
    return `(async function() {${emitEnsureFont(properties.fontFamily as string)}\n${body}\n})();`;
  }

  return code.trim();
}

/**
 * Every `properties` key modify_item can act on: what the engine's modify path
 * and normalizeParams() read (generated), plus what generateModifyItemCode
 * applies itself (dynamic content, audio level, lifetime, raster smoothing,
 * the text properties modifyItem does not pass on).
 */
const MODIFY_KNOWN_KEYS: ReadonlySet<string> = new Set([
  ...MODIFY_CHANGE_READS,
  ...NORMALIZE_PARAM_READS,
  'contentType', 'contentFormat', 'countdownTarget', 'countdownEndText',
  'audioGain', 'volume', 'gain', 'bornAt', 'ttl', 'smoothing',
  'fontStyle', 'leading', 'lineHeight', 'skewX', 'skewY', 'matrix', 'fit', 'direction', 'textDirection', 'dir', 'tabularFigures', 'fontVariantNumeric', 'fontFeatures', 'strokePosition', 'fillOpacity',
]);

/** Spellings callers reach for, and the key the engine actually reads. */
const MODIFY_DID_YOU_MEAN: Readonly<Record<string, string>> = {
  scaling: 'scale', size: 'width / height', rotate: 'rotation', angle: 'rotation', shear: 'skewX / skewY', skew: 'skewX / skewY',
  alpha: 'opacity', text: 'content', stroke_width: 'strokeWidth', lineWidth: 'strokeWidth',
};


/**
 * Load a font family before text is drawn with it, and say if it still is not there.
 *
 * `font list_available` names ~60 families, and drawing with one (Anton,
 * Playfair Display) came out in a serif fallback with a console warning
 * nobody over MCP can read. They are real — the studio's decorative Google
 * Fonts sheet carries them — but it is fetched only when the editor's own UI
 * asks, and text measures its bounds at creation, so a face arriving later
 * leaves the layout measured in the fallback.
 *
 * So: ask checkFont; if missing, ensureFontsLoaded('all') and force the fetch
 * with document.fonts.load (a registered @font-face is not a fetched one),
 * then ask again. `__font` is set only when the first answer was "missing",
 * so an available font adds nothing to the result. Needs an async context.
 */
export function emitEnsureFont(family: string): string {
  const primary = family.split(',')[0].trim().replace(/^['"]|['"]$/g, '');
  return `
let __font = null;
if (typeof app.checkFont === 'function') {
  const __v0 = app.checkFont(${jsLiteral(family)});
  if (__v0 && __v0.available === false) {
    if (typeof app.ensureFontsLoaded === 'function') { try { await app.ensureFontsLoaded('all'); } catch (_) { /* reported below */ } }
    try { if (typeof document !== 'undefined' && document.fonts) await document.fonts.load('16px ' + ${jsLiteral(jsLiteral(primary))}); } catch (_) { /* reported below */ }
    let __v1 = app.checkFont(${jsLiteral(family)});
    let __via = 'studio';
    // Not in the studio's own sheets (Monoton, a common neon face, is not):
    // the page's CSP allows fonts.googleapis.com stylesheets and
    // fonts.gstatic.com files, so ask Google Fonts for the family directly.
    if (!(__v1 && __v1.available === true) && typeof document !== 'undefined' && document.head) {
      __via = 'google-fonts';
      await new Promise(function(res) {
        const id = 'pp-gf-' + ${jsLiteral(primary)}.replace(/[^a-z0-9]+/gi, '-');
        if (document.getElementById(id)) return res();
        const l = document.createElement('link');
        l.id = id; l.rel = 'stylesheet';
        l.href = 'https://fonts.googleapis.com/css2?family=' + encodeURIComponent(${jsLiteral(primary)}).replace(/%20/g, '+') + '&display=swap';
        l.onload = res; l.onerror = res; setTimeout(res, 5000);
        document.head.appendChild(l);
      });
      try { if (document.fonts) await document.fonts.load('16px ' + ${jsLiteral(jsLiteral(primary))}); } catch (_) { /* reported below */ }
      __v1 = app.checkFont(${jsLiteral(family)});
    }
    __font = (__v1 && __v1.available === true)
      ? { family: ${jsLiteral(primary)}, available: true, loadedNow: true, via: __via }
      : { family: ${jsLiteral(primary)}, available: false,
          warning: ${jsLiteral(primary)} + ' could not be loaded, so this text is drawn in a fallback face. '
            + ((__v1 && __v1.reason) || '') + ' font list_available names the families this studio can load.' };
  }
}`;
}

/**
 * Auto-fit a text item to a box (FxTool 661224ef: app.fitText). Text that
 * overran its slot — a German translation, a long name on a certificate, a
 * feed value in a variant matrix — was the #1 blocker in rounds 6–9. The box
 * is remembered by the engine, so later content changes refit. On a studio
 * without fitText the result says so rather than leaving the text as it was
 * in silence. `__textFit` must be declared by the caller.
 */
/**
 * A text paragraph's base direction (FxTool a3b4e7c3, gap 1.16): 'auto' (the
 * first strong character decides), 'ltr' or 'rtl', under three spellings.
 *
 * Pulled out of the changes and normalised to `direction`, the one spelling
 * the engine reads on both create and modify (modify does not read `dir`). A
 * value that is not a direction is refused here: the engine only console.warns
 * it, which production strips.
 */
const DIRECTION_KEYS = ['direction', 'textDirection', 'dir'] as const;
type DirectionRequest = { value: 'auto' | 'ltr' | 'rtl'; resolved?: 'ltr' | 'rtl' } | { error: string };

// The engine's rule (FxTool js/core/TextDirection.js, UAX #9 P2/P3): the
// first STRONG character decides. Mirrored so a result can say which way
// 'auto' went.
const RTL_SCRIPT = /[\p{Script=Hebrew}\p{Script=Arabic}\p{Script=Syriac}\p{Script=Thaana}\p{Script=Nko}\p{Script=Samaritan}\p{Script=Mandaic}\p{Script=Adlam}\p{Script=Hanifi_Rohingya}]/u;
/**
 * cursiveOptions as createCursiveText reads them. The engine takes `nib` as a
 * boolean or a tuning object; the tool also takes the words 'monoline' and
 * 'broad', which the engine would read as truthy (= broad) both times.
 */
export function cursiveEngineOptions(o: TextStyleInput['cursiveOptions']): Record<string, unknown> {
  if (!o) return {};
  const { nib, ...rest } = o;
  if (nib === undefined) return rest;
  return { ...rest, nib: nib === 'monoline' ? false : nib === 'broad' ? true : nib };
}

function baseDirection(text: string): 'ltr' | 'rtl' {
  for (const ch of text) {
    if (RTL_SCRIPT.test(ch)) return 'rtl';
    if (/\p{L}/u.test(ch)) return 'ltr';
  }
  return 'ltr';
}
function takeDirection(props: Record<string, unknown>): DirectionRequest | null {
  const key = DIRECTION_KEYS.find((k) => props[k] !== undefined && props[k] !== null && props[k] !== '');
  const raw = key ? props[key] : undefined;
  for (const k of DIRECTION_KEYS) delete props[k];
  if (raw === undefined) return null;
  const v = String(raw).trim().toLowerCase();
  if (v === 'auto' || v === 'ltr' || v === 'rtl') {
    props.direction = v;
    return { value: v };
  }
  return { error: `direction ${JSON.stringify(String(raw))} is not one of auto, ltr, rtl — the text keeps its current direction.` };
}

/**
 * Sets `__direction` (declared here) to whether the studio took the direction:
 * an engine without RTL support accepts the key and draws left-to-right, so
 * the only evidence is the value it records on the item.
 */
function emitDirectionCheck(itemExpr: string, req: DirectionRequest): string {
  if ('error' in req) return `
const __direction = ${jsLiteral({ applied: false, error: req.error })};`;
  const v = jsLiteral(req.value);
  return `
const __direction = (function(it) {
  if (!it || it.className !== 'PointText') return { applied: false, note: 'direction applies to text items only.' };
  return it.data && it.data.direction === ${v}
    ? { applied: true, value: ${v}${req.resolved ? `, resolved: ${jsLiteral(req.resolved)}` : ''} }
    : { applied: false, note: 'this studio does not set a paragraph direction (it needs an engine with RTL text support): the text is laid out left-to-right.' };
})(${itemExpr});`;
}

/**
 * Tabular (fixed-width) figures (FxTool 3354d51c): a counter or price column
 * that does not jitter as its digits change. The engine reads all three
 * spellings on create and modify itself; this only reports whether it took
 * them, because an engine without them accepts the key and draws
 * proportional digits.
 */
const TABULAR_KEYS = ['tabularFigures', 'fontVariantNumeric', 'fontFeatures'] as const;
function wantsTabular(p: Record<string, unknown>): boolean | null {
  if (!TABULAR_KEYS.some((k) => p[k] !== undefined)) return null;
  if (p.tabularFigures === true) return true;
  if (typeof p.fontVariantNumeric === 'string' && /tabular-nums/.test(p.fontVariantNumeric)) return true;
  const f = p.fontFeatures;
  const list = Array.isArray(f) ? f.map(String) : typeof f === 'string' ? [f] : f && typeof f === 'object' ? Object.keys(f).filter((k) => (f as Record<string, unknown>)[k]) : [];
  return list.some((x) => /\btnum\b/.test(x));
}
/**
 * Whether tabular figures CHANGED the layout is the engine's to measure: the
 * request flag (data.tabularFigures) is set even when the font's digits are
 * already one width, where the layout moves nothing (9 TABNUM: DejaVu Sans
 * reported applied while every advance matched the control). A studio with
 * app.tabularFiguresReport measures the item's own font, and only its answer
 * is reported as applied. One without it can only say the flag was recorded:
 * 'unverified', never true.
 */
function emitTabularCheck(itemExpr: string): string {
  return `
const __tabular = (function(it) {
  if (!it || it.className !== 'PointText') return { applied: false, note: 'tabular figures apply to text items only.' };
  if (typeof app.tabularFiguresReport === 'function') {
    let r = null;
    try { r = app.tabularFiguresReport(it); } catch (e) { return { applied: 'unverified', note: 'the studio could not measure tabular figures on this text (' + ((e && e.message) || e) + ').' }; }
    if (r && typeof r === 'object') {
      const out = { applied: r.applied === true };
      if (typeof r.steadyWidth === 'boolean') out.steadyWidth = r.steadyWidth;
      if (r.reason) out.reason = r.reason;
      if (r.note) out.note = r.note;
      else if (r.reason === 'rtl') out.note = 'right-to-left text keeps proportional digits.';
      else if (r.reason === 'not-requested') out.note = 'the studio did not record the request, so digits keep their proportional widths.';
      if (typeof r.spread === 'number') out.digitSpread = r.spread;
      if (r.width && typeof r.width === 'object') out.width = r.width;
      return out;
    }
    return { applied: 'unverified', note: 'the studio returned no tabular-figures report for this text.' };
  }
  return it.data && it.data.tabularFigures === true
    ? { applied: 'unverified', note: 'this studio recorded tabular figures but cannot measure whether they change the layout (it has no tabularFiguresReport): with a font whose digits are already one width they change nothing.' }
    : { applied: false, note: 'this studio does not lay out tabular figures (it needs an engine with them): digits keep their proportional widths. A monospaced font is the fallback.' };
})(${itemExpr});`;
}

/**
 * fillOpacity (FxTool 12 STROKEFILL): a solid fill's own alpha, apart from the
 * item's opacity and its stroke, so an outline-only type is fillOpacity: 0.
 * The engine records it on data.fillOpacity and re-applies it when a later
 * modify changes the fill colour. A studio without it ignores the key, so the
 * reply is read from the item: the recorded value and the fill's alpha.
 */
function emitFillOpacityCheck(itemExpr: string): string {
  return `
const __fillOpacity = (function(it) {
  if (!it) return { applied: false, note: 'no item to check.' };
  const v = it.data && it.data.fillOpacity;
  if (typeof v !== 'number') return { applied: false, note: 'this studio does not read fillOpacity (it needs an engine with it): the fill keeps its own alpha. opacity fades the whole item, stroke included; an rgba() fill sets the fill alone.' };
  const c = it.fillColor;
  if (!c) return { applied: true, value: v, note: 'the item has no fill now, so there is nothing to see; a fill colour set later with modify_item takes this alpha.' };
  if (c.gradient) return { applied: false, value: v, note: 'a gradient fill keeps its own stop colours: put the alpha in the stops (rgba) instead.' };
  return (typeof c.alpha === 'number' && Math.abs(c.alpha - v) > 0.01)
    ? { applied: false, value: v, note: 'the studio recorded fillOpacity but the fill is drawn at alpha ' + c.alpha + '.' }
    : { applied: true, value: v };
})(${itemExpr});`;
}

/**
 * Text stroke OUTSIDE the glyph (FxTool 3e22c0df): the stroke is drawn under
 * the fill at twice the width, so a thick outline (captions, memes) no longer
 * eats the letterform. 'center' is the ordinary stroke. A bad value is
 * refused here — the engine only console.warns it — and 'outside' is
 * confirmed from what the engine records, since an older one ignores it.
 */
type StrokePositionRequest = { value: 'outside' | 'center' } | { error: string };
function takeStrokePosition(props: Record<string, unknown>, allowNull: boolean): StrokePositionRequest | null {
  if (!('strokePosition' in props)) return null;
  const raw = props.strokePosition;
  if (raw === null && allowNull) { props.strokePosition = 'center'; return { value: 'center' }; }
  const v = String(raw ?? '').trim().toLowerCase();
  if (v === 'outside') { props.strokePosition = 'outside'; return { value: 'outside' }; }
  if (v === 'center' || v === 'centre') { props.strokePosition = 'center'; return { value: 'center' }; }
  delete props.strokePosition;
  return { error: `strokePosition ${JSON.stringify(raw)} is not 'outside' or 'center' — the stroke is unchanged.` };
}
function emitStrokePositionCheck(itemExpr: string, req: StrokePositionRequest): string {
  if ('error' in req) return `\nconst __strokePos = ${jsLiteral({ applied: false, error: req.error })};`;
  if (req.value === 'center') return `\nconst __strokePos = { applied: true, value: 'center' };`;
  return `
const __strokePos = (function(it) {
  if (!it || it.className !== 'PointText') return { applied: false, note: 'strokePosition applies to text items only.' };
  if (!(it.data && it.data.strokePosition === 'outside')) return { applied: false, note: 'this studio does not draw text strokes outside the glyph (it needs an engine with strokePosition): the stroke is centred on the outline, so a thick stroke thins the letters.' };
  return (it.strokeColor && it.strokeWidth > 0) ? { applied: true, value: 'outside' } : { applied: true, value: 'outside', note: 'the text has no stroke yet: set strokeColor and strokeWidth to see it.' };
})(${itemExpr});`;
}

/** 'top' / 'bottom' from a top-* / bottom-* anchor, as the engine derives it. */
function anchorHold(anchor: unknown): 'top' | 'bottom' | undefined {
  const a = String(anchor ?? '').toLowerCase();
  return /^top/.test(a) ? 'top' : /^bottom/.test(a) ? 'bottom' : undefined;
}

/**
 * wordSpacing, textTransform, textDecoration and justify (FxTool #289, WORDSPC).
 * The engine stores them on item.data and its text layer draws them; a studio
 * before #289 has no such layer and the keys are lost. These keys are on the
 * current engine's read list (shape-params.ts), so the unread-key report no
 * longer names them; the reply instead reads item.data, so an older studio is
 * still named rather than reported as done.
 */
/**
 * textAlign / align, the CSS names, as Paper's justification: start / end read
 * left / right and centre reads center, as the engine's own textAlign door does.
 * Anything else passes through for the engine to judge (and report).
 */
function cssAlignToJustification(v: unknown): unknown {
  if (typeof v !== 'string') return v;
  const k = v.trim().toLowerCase();
  return ({ start: 'left', end: 'right', centre: 'center', left: 'left', center: 'center', right: 'right', justify: 'justify' } as Record<string, string>)[k] ?? v;
}

const TYPOGRAPHY_KEYS = ['wordSpacing', 'textTransform', 'textDecoration'] as const;
function typographyRequest(props: Record<string, unknown>): string[] {
  const keys: string[] = TYPOGRAPHY_KEYS.filter((k) => props[k] !== undefined);
  const align = props.justification ?? props.textAlign ?? props.align;
  if (typeof align === 'string' && align.trim().toLowerCase() === 'justify') keys.push('justify');
  return keys;
}
function emitTypographyCheck(itemExpr: string, keys: readonly string[]): string {
  return `
const __typography = (function(it, keys) {
  if (!it || it.className !== 'PointText') return { applied: false, note: keys.join(', ') + ' apply to text items only.' };
  const d = it.data || {};
  if (typeof app._applyTextTypography !== 'function') return { applied: false, ignored: keys, note: 'this studio does not draw ' + keys.join(', ') + ' (it needs an engine with text typography): the text is drawn without ' + (keys.length > 1 ? 'them' : 'it') + '. Set the case in the content itself; for an underline, a line item under the text.' };
  const out = { applied: true };
  const unset = [];
  for (const k of keys) {
    const v = k === 'justify' ? (d.justify === true ? true : undefined) : d[k];
    out[k] = v === undefined ? null : v;
    if (v === undefined) unset.push(k);
  }
  if (unset.length) out.note = unset.join(', ') + (unset.length > 1 ? ' are' : ' is') + ' not set on the item now: a clearing value (none / normal / 0) removes it, and a value the studio cannot draw is refused by name in the engine receipt.';
  return out;
})(${itemExpr}, ${JSON.stringify(keys)});`;
}

/**
 * WRAP A TEXT TO A WIDTH FROM create_item / modify_item (TXTWRAP40).
 *
 * A caption longer than a phone frame came out as one line clipped off both
 * edges, and the three spellings an agent reaches for did nothing: maxWidth and
 * wordWrap were reported ignored, and width was accepted silently (create()
 * reads width for shapes, not for text). The studio has wrapped text all along
 * (app.wrapText, reached through text_style wrap and fit.maxWidth); these keys
 * now reach it:
 *
 * - maxWidth (or wrapWidth) on text: wrap to that width;
 * - wordWrap: true with width: the CSS habit, the same thing;
 * - width alone on text, or wordWrap: true with no width: reported ignored with
 *   the spelling that works, because width on text is not a wrap box elsewhere
 *   and guessing it into one would redefine it for one item type;
 * - fit given as well: fit wraps to its own maxWidth and the studio prefers it
 *   on every later refit, so the separate wrap is not applied and the reply
 *   says so;
 * - modify_item maxWidth: null unwraps (app.unwrapText), as fit: null stops
 *   fitting.
 *
 * wrapText keeps the first line's baseline, so a centred caption grew
 * downward and sat below where it was asked for. The edge the caller placed is
 * held instead: horizontally by justification, vertically by the anchor (top /
 * bottom), else the centre. The reply's textWrap gives lines, overflow (a single
 * word wider than the width overruns its line) and the bounds after the wrap.
 */
export interface TextWrapRequest { width?: number; unwrap?: boolean; consumed: string[]; ignoredHints: Record<string, string> }

export function textWrapRequest(properties: Record<string, unknown>, opts: { modify?: boolean } = {}): TextWrapRequest | null {
  const pos = (v: unknown): number | undefined => (typeof v === 'number' || (typeof v === 'string' && v.trim() !== '')) && Number.isFinite(Number(v)) && Number(v) > 0 ? Number(v) : undefined;
  const has = (k: string) => Object.prototype.hasOwnProperty.call(properties, k);
  if (!has('maxWidth') && !has('wrapWidth') && !has('wordWrap') && !(has('width') && !opts.modify)) return null;
  const out: TextWrapRequest = { consumed: [], ignoredHints: {} };
  const wrapKey = has('maxWidth') ? 'maxWidth' : has('wrapWidth') ? 'wrapWidth' : null;
  const wordWrap = properties.wordWrap;
  if (wrapKey) {
    const v = properties[wrapKey];
    if (opts.modify && v === null) { out.unwrap = true; out.consumed.push(wrapKey); }
    else if (pos(v) !== undefined) { out.width = pos(v); out.consumed.push(wrapKey); }
    else out.ignoredHints[wrapKey] = `${wrapKey} must be a positive number of canvas pixels${opts.modify ? ' (null unwraps)' : ''}`;
    if (wrapKey === 'maxWidth' && has('wrapWidth')) out.consumed.push('wrapWidth');
    if (has('wordWrap') && wordWrap !== false) out.consumed.push('wordWrap');
  } else if (wordWrap === true) {
    const w = opts.modify ? undefined : pos(properties.width);
    if (w !== undefined) { out.width = w; out.consumed.push('wordWrap', 'width'); }
    else out.ignoredHints.wordWrap = 'wordWrap: true needs a width to wrap to: pass maxWidth (canvas pixels)';
  }
  if (has('wordWrap') && wordWrap === false && !out.consumed.includes('wordWrap')) out.consumed.push('wordWrap');
  if (has('wordWrap') && wordWrap !== true && wordWrap !== false && !out.consumed.includes('wordWrap')) out.ignoredHints.wordWrap = 'wordWrap takes true or false';
  if (!opts.modify && has('width') && !out.consumed.includes('width')) {
    out.ignoredHints.width = 'a text item is as wide as its words, so width does not size it (the studio records the value and draws the text unchanged): to wrap it to a width, pass maxWidth (or fit: {maxWidth} to also shrink the font to fit a box)';
  }
  return out;
}

/**
 * A TURNED TEXT IS WRAPPED AND FITTED UPRIGHT (WRAPROT170 / FONTFAMROT170).
 *
 * The studio's wrapText and fitText measure a line by the item's bounds, and the bounds of a turned text are the
 * upright box round the slanted line: a 280 px limit at 45 degrees let a 316 px line through (two lines where
 * the same text upright made three), and at 90 degrees nothing wrapped at all. Rotation given at create is
 * already on the item when the wrap runs, so create with rotation laid the text out differently from create
 * followed by a rotation. The text is stood upright about its centre for the wrap or fit and turned back about
 * its centre afterwards, so maxWidth is always the width of the text's own lines, whatever the studio measures.
 */
const UPRIGHT_OPEN = (v: string) => `const __ur = (${v} && typeof ${v}.rotate === 'function' && Number.isFinite(Number(${v}.rotation)) && Math.abs(Number(${v}.rotation)) > 1e-9) ? Number(${v}.rotation) : 0;
  if (__ur) ${v}.rotate(-__ur, ${v}.bounds.center);`;
const UPRIGHT_CLOSE = (v: string) => `if (__ur) ${v}.rotate(__ur, ${v}.bounds.center);`;

/** The wrap itself, after the item exists: sets __textWrap. widthOrNull null unwraps. */
export function emitTextWrap(itemExpr: string, widthOrNull: number | null, vHold: 'top' | 'bottom' | undefined): string {
  const unwrap = widthOrNull === null;
  return `
let __textWrap = null;
{
  const __wi = ${itemExpr};
  if (!__wi || typeof __wi.content !== 'string') { __textWrap = { applied: false, note: 'not a text item, so there is nothing to wrap' }; }
  else if (typeof app.${unwrap ? 'unwrapText' : 'wrapText'} !== 'function') { __textWrap = { applied: false, ${unwrap ? '' : `maxWidth: ${widthOrNull}, `}note: 'this studio cannot ${unwrap ? 'unwrap' : 'wrap'} text (no app.${unwrap ? 'unwrapText' : 'wrapText'}): the text ${unwrap ? 'keeps its line breaks' : 'stays on one line and may run past the frame'}.' }; }
  else {
    // The edge held is read on the text as drawn, before and after: for a turned text that is the corner or centre
    // of its drawn box, which is what the studio anchored at create.
    let __wr = null;
    const __j = String(__wi.justification || 'left');
    const __b0 = __wi.bounds;
    const __hx = __j === 'center' ? __b0.center.x : __j === 'right' ? __b0.right : __b0.left;
    const __hy = ${vHold === 'top' ? '__b0.top' : vHold === 'bottom' ? '__b0.bottom' : '__b0.center.y'};
    ${UPRIGHT_OPEN('__wi')}
    try { __wr = app.${unwrap ? 'unwrapText(__wi)' : `wrapText(__wi, ${widthOrNull})`}; } finally { ${UPRIGHT_CLOSE('__wi')} }
    if (__wr && __wr.ok !== false) {
      const __b1 = __wi.bounds;
      const __nx = __j === 'center' ? __b1.center.x : __j === 'right' ? __b1.right : __b1.left;
      const __ny = ${vHold === 'top' ? '__b1.top' : vHold === 'bottom' ? '__b1.bottom' : '__b1.center.y'};
      __wi.position = __wi.position.add([__hx - __nx, __hy - __ny]);
    }
    if (!__wr || __wr.ok === false) { __textWrap = { applied: false, ${unwrap ? '' : `maxWidth: ${widthOrNull}, `}note: (__wr && __wr.error) || 'the studio refused the ${unwrap ? 'unwrap' : 'wrap'}' }; }
    else {
      const __b = __wi.bounds;
      __textWrap = Object.assign({ applied: true, ${unwrap ? 'unwrapped: true' : `maxWidth: ${widthOrNull}, lines: __wr.lines, overflow: !!__wr.overflow`},
        bounds: { x: Math.round(__b.x * 10) / 10, y: Math.round(__b.y * 10) / 10, width: Math.round(__b.width * 10) / 10, height: Math.round(__b.height * 10) / 10 } },
        __wr.overflow ? { warning: 'a single word is wider than maxWidth, so it overruns its line: shorten it, widen maxWidth or lower fontSize.' } : {});
    }
  }
}`;
}

export function emitTextFit(itemExpr: string, box: Record<string, unknown>, holdFallback = 'undefined'): string {
  return `
if (typeof app.fitText === 'function') {
  const __fbox = ${jsLiteral(box)};
  if (__fbox.hold === undefined) { const __h = ${holdFallback}; if (__h) __fbox.hold = __h; }
  const __fi = ${itemExpr};
  let __fr = null;
  ${UPRIGHT_OPEN('__fi')}
  try { __fr = app.fitText(__fi, __fbox); } finally { ${UPRIGHT_CLOSE('__fi')} }
  __textFit = __fr && __fr.ok !== false
    ? Object.assign({ applied: true }, __fr, __fr.fits === false ? { warning: 'the text does not fit its box even at the minimum font size — shorten it or widen the box.' } : {})
    : { applied: false, error: (__fr && __fr.error) || 'the studio refused the fit box' };
} else {
  __textFit = { applied: false, note: 'this studio cannot auto-fit text (no app.fitText): the text keeps its font size and may overrun the box.' };
}`;
}

/**
 * Paper text properties the engine's create() and modifyItem() never pass on.
 *
 * Line spacing, weight and italic are what editorial, Swiss and zine layouts
 * are made of, and all three were dropped without a word: create('text')
 * builds a PointText from content / fontFamily / fontSize / justification
 * only. PointText itself supports them (`leading`, and `fontWeight`, which
 * Paper writes into the canvas font shorthand — so italic rides in it as
 * "italic 700"). Set after the fact, then re-anchored to the edge the engine
 * anchored to, because a heavier weight or taller leading moves the bounds.
 *
 * lineHeight is the CSS habit: <= 4 is a multiple of fontSize, above that px.
 */
/**
 * THE FRAME A MOTION IS AUTHORED AGAINST.
 *
 * app.exportFrameRect() is the export frame. On a bounded canvas that is the
 * artboard. On an UNBOUNDED canvas (prod's default) it is the region the items
 * currently occupy, padded: with one actor on the canvas it is the actor
 * itself, so choreograph called every move "off screen" and the morph camera
 * framed against the hero alone. An unbounded canvas has no fixed frame, so
 * motion is checked against its nominal artboard instead, flagged unbounded so
 * the caller can say so.
 */
function authoringFrameJs(name: string): string {
  return `const ${name} = (function() {
    const cs = app.getCanvasSize && app.getCanvasSize();
    if (cs && cs.unbounded && cs.width > 0 && cs.height > 0) return { x: 0, y: 0, width: cs.width, height: cs.height, unbounded: true };
    return (typeof app.exportFrameRect === 'function' && app.exportFrameRect()) || cs || { width: 1920, height: 1080 };
  })();`;
}

const TEXT_STYLE_KEYS = ['fontWeight', 'fontStyle', 'leading', 'lineHeight', 'letterSpacing', 'textAlign', 'align', 'text'] as const;
/**
 * letterSpacing as the studio draws it, or undefined if it cannot be. create()
 * and modifyItem() do not read it (B108); the studio draws the item's own
 * letterSpacing, a CSS length, as its keyframes set it, and a number is px.
 */
function letterSpacingCss(v: unknown): string | undefined {
  if (typeof v === 'number' && Number.isFinite(v)) return `${v}px`;
  if (typeof v === 'string' && /^-?\d*\.?\d+(px|em)?$/.test(v.trim())) return /\d$/.test(v.trim()) ? `${v.trim()}px` : v.trim();
  return undefined;
}

function emitTextStyle(itemExpr: string, props: Record<string, unknown>): string {
  const weight = props.fontWeight;
  const italic = props.fontStyle === 'italic' || props.fontStyle === 'oblique';
  const lh = typeof props.lineHeight === 'number' ? props.lineHeight : undefined;
  const leading = typeof props.leading === 'number' ? props.leading : undefined;
  const ls = letterSpacingCss(props.letterSpacing);
  if (weight === undefined && props.fontStyle === undefined && leading === undefined && lh === undefined && ls === undefined) return '';
  return `
(function(it) {
  if (!it || it.className !== 'PointText') return;
  const j = it.justification;
  const edge = function(b) { return j === 'left' ? b.left : j === 'right' ? b.right : b.center.x; };
  const b0 = it.bounds, ax = edge(b0), ay = b0.center.y;
  ${weight !== undefined || props.fontStyle !== undefined
    ? `it.fontWeight = ${jsLiteral(`${italic ? 'italic ' : ''}${weight ?? 'normal'}`)};`
    : ''}
  ${leading !== undefined ? `it.leading = ${leading};` : ''}
  ${lh !== undefined ? `it.leading = ${lh} <= 4 ? ${lh} * it.fontSize : ${lh};` : ''}
  ${ls !== undefined ? `it.letterSpacing = ${jsLiteral(ls)};` : ''}
  const b1 = it.bounds;
  it.position = it.position.add([ax - edge(b1), ay - b1.center.y]);
})(${itemExpr});`;
}

/**
 * Which data keys a chart plots, when the caller did not say.
 *
 * ChartSystem defaults to fields named `x` and `y`. The tool's own documented
 * example is [{category, value}], so that example drew NO bars — index labels
 * "0 1 2 3 4" and success:true, dataPoints:5 (round 7 Z, 1.53). Inferred here
 * from the data instead: x is a label-like key (category/label/name/…, else
 * the first text key), y is value-like (value/count/…, else the first number
 * key other than x). stackedBar picks its own series from every numeric key,
 * so only x is inferred for it. A y that cannot be found is refused by name,
 * listing the keys that were there, rather than drawn as nothing.
 */
function resolveChartFields(
  chartType: string,
  data: Array<Record<string, unknown>>,
  options: Record<string, unknown>,
): { options: Record<string, unknown>; inferred?: { xField?: string; yField?: string } } | { error: string } {
  // No rows yet (a chart created empty and filled by update): nothing to infer.
  if (data.length === 0) return { options };
  const row = data.find((d) => d && typeof d === 'object') ?? {};
  const keys = Object.keys(row);
  const out = { ...options };
  const inferred: { xField?: string; yField?: string } = {};
  const has = (k: string) => keys.includes(k);
  if (out.xField === undefined && !has('x')) {
    const x = ['category', 'label', 'name', 'date', 'month', 'year', 'key'].find(has)
      ?? keys.find((k) => typeof row[k] === 'string') ?? keys[0];
    if (x !== undefined) { out.xField = x; inferred.xField = x; }
  }
  const xf = (out.xField as string | undefined) ?? 'x';
  if (chartType !== 'stackedBar' && out.yField === undefined && !has('y')) {
    const numeric = keys.filter((k) => k !== xf && typeof row[k] === 'number');
    const y = ['value', 'count', 'amount', 'total', 'score'].find((k) => numeric.includes(k)) ?? numeric[0];
    if (y === undefined) {
      return { error: `no numeric field to plot: the data rows have ${keys.length ? keys.join(', ') : 'no keys'}, and none but ${xf} is a number. Pass options.yField naming the numeric key.` };
    }
    out.yField = y; inferred.yField = y;
  }
  return Object.keys(inferred).length ? { options: out, inferred } : { options: out };
}

/**
 * A lifetime (bornAt / ttl, seconds) as a VISIBILITY WINDOW, [bornAt, bornAt + ttl).
 *
 * THE ENGINE HAS NO LIFETIME, and the first answer here (5bfc480) wrote one as
 * hard-cut opacity keys merged into the item's own track. That failed four
 * ways once items also had keyframes (ads production): keyframe_animate
 * replaced the track and the ttl cut was lost (1.83); opacity-only cut keys
 * broke the position track through the engine's missing-property rule (2.30 →
 * 1.84); authored opacity and the cuts blended instead of multiplying (1.85);
 * and exact-time hand-offs left a blank frame (1.86).
 *
 * So it is no longer keys. ONE frame callback ('pp_lifetimes') sets
 * item.visible from the window for every item with a lifetime, reading each
 * item's live data.bornAt / ttl, from the frame's own time: event.sceneTime,
 * which both the export's step and sceneAt supply, else app.playbackTime. The
 * export runs frame callbacks inside app.update() before it draws each step
 * (VideoExporter._advanceToTime), so exports honour it. visible, not opacity,
 * so it composes with any keyframes — the engine's own clip window hides the
 * same way for the same reason. A 1-microsecond tolerance makes a hand-off at
 * an exact frame time show exactly one item.
 *
 * The callback is the FALLBACK, for a studio without app.setLifetime: it is
 * not saved, so a reopened scene keeps data.bornAt / ttl (the cloud renderer
 * reads those) but not the hiding. app.setLifetime persists; the result's
 * lifetime field says which ran. Lifetimes applied the old way are migrated:
 * their tagged opacity keys are removed.
 */
function emitLifetime(itemExpr: string, bornAt: unknown, ttl: unknown): string {
  const b = Number(bornAt);
  const t = Number(ttl);
  const born = Number.isFinite(b) && b > 0 ? b : 0;
  const span = Number.isFinite(t) && t > 0 ? t : null;
  return `
(function(it) {
  if (!it || !it.data) return;
  it.data.bornAt = ${born};
  ${span === null ? 'delete it.data.ttl;' : `it.data.ttl = ${span};`}
  if (Array.isArray(it.data.keyframes) && it.data.keyframes.some(function(k) { return k && k._lifetime; })) {
    it.data.keyframes = it.data.keyframes.filter(function(k) { return !(k && k._lifetime); });
  }
  // THE STUDIO'S OWN LIFETIME, WHEN IT HAS ONE (FxTool bf1a656b): same window,
  // same tolerance, applied in the frame loop, on scrub and in export — and it
  // PERSISTS through save / reload, which the callback below cannot. Passed
  // straight through; the callback is only the fallback for older studios.
  if (typeof app.setLifetime === 'function') {
    const __r = app.setLifetime(it, ${born}, ${span === null ? 'null' : span});
    if (!__r || __r.ok === false) {
      __lifetime = { bornAt: ${born}, ttl: ${span}, applied: false, error: (__r && __r.error) || 'the studio refused the lifetime' };
      return;
    }
    const __G = globalThis.__ppMcp;
    if (__G && __G.lifetimeApp === app && __G.lifetimeIds) __G.lifetimeIds.delete(it.data.registryId || it.data.id);
    __lifetime = { bornAt: ${born}, ttl: ${span}, applied: true, via: 'engine', persists: true };
    return;
  }
  const rid = it.data.registryId || it.data.id;
  // MCP-owned page state lives on globalThis, not on app: it is not an engine
  // member, and the engine-surface guard reads app.X as a claim that it is.
  const __pp = globalThis.__ppMcp = globalThis.__ppMcp || {};
  // Keyed to THIS studio: a re-initialised app has none of the old one's
  // callbacks, so the registration and the id set start again with it.
  if (__pp.lifetimeApp !== app) { __pp.lifetimeApp = app; __pp.lifetimeIds = new Set(); }
  if (typeof app.addOnFrameCallback !== 'function' || !rid) {
    __lifetime = { bornAt: ${born}, ttl: ${span}, applied: false, note: 'stored on the item, but this studio has no frame callbacks, so it shows for the whole local render (a cloud render honours it).' };
    return;
  }
  __pp.lifetimeIds = __pp.lifetimeIds || new Set();
  __pp.lifetimeIds.add(rid);
  const within = function(x, now) {
    const b0 = x.data.bornAt, t0 = x.data.ttl;
    return now >= b0 - 1e-6 && (typeof t0 !== 'number' || now < b0 + t0 - 1e-6);
  };
  // The visibility pass itself, kept where a still export can call it too
  // (a seek alone does not run frame callbacks).
  __pp.applyLifetimes = function(now) {
    __pp.lifetimeIds.forEach(function(id) {
      const e = app.itemRegistry && app.itemRegistry.get(id);
      const x = e && e.item;
      if (!x || !x.data || typeof x.data.bornAt !== 'number') { __pp.lifetimeIds.delete(id); return; }
      const vis = within(x, now);
      if (x.visible !== vis) x.visible = vis;
    });
  };
  // Registered EVERY time, not once behind a flag: clearCanvas / start_job
  // remove frame callbacks, and a stale "already registered" flag left every
  // later scene's lifetimes doing nothing (retest of 28a4a0e). Re-adding the
  // same id replaces it.
  app.addOnFrameCallback('pp_lifetimes', function(ev) {
    const now = ev && typeof ev.sceneTime === 'number' ? ev.sceneTime : (typeof app.playbackTime === 'number' ? app.playbackTime : 0);
    __pp.applyLifetimes(now);
  });
  it.visible = within(it, typeof app.playbackTime === 'number' ? app.playbackTime : 0);
  __lifetime = { bornAt: ${born}, ttl: ${span}, applied: true, via: 'visibility',
    note: 'applied as visibility, so it composes with keyframes. Runtime-only until the studio reads bornAt / ttl itself: a scene reopened in the editor keeps the fields (and a cloud render honours them) but must be re-timed to play locally.' };
  if (it.data.clipInPoint !== undefined || it.data.clipOutPoint !== undefined) {
    __lifetime.warning = 'this item also has a clip window (clipInPoint / clipOutPoint), which hides it by the same means — the two can fight. Use one.';
  }
})(${itemExpr});`;
}

/**
 * Template for modifying items
 */
function generateModifyItemCode(
  itemId: string,
  properties: Record<string, unknown>,
  dataFlags?: Record<string, unknown>
): string {
  // The id as a quoted literal everywhere below: an id is caller text ("Bob's hat" is a valid properties.id), and a
  // quote spliced raw ended the string and broke the whole call.
  const ID = jsLiteral(itemId);
  const { contentType, contentFormat, countdownTarget, countdownEndText, ...restProperties } = properties;
  // Aliases for text items: text -> content (B66), textAlign / align -> justification (B89).
  // A key consumed here was applied, so the unread-key report below must not
  // call it "no effect".
  const aliased = new Set<string>();
  if (restProperties.justification === undefined) {
    if (restProperties.textAlign !== undefined) {
      restProperties.justification = cssAlignToJustification(restProperties.textAlign);
      delete restProperties.textAlign;
      aliased.add('textAlign');
    } else if (restProperties.align !== undefined) {
      restProperties.justification = cssAlignToJustification(restProperties.align);
      delete restProperties.align;
      aliased.add('align');
    }
  }
  if (restProperties.content === undefined && restProperties.text !== undefined) {
    restProperties.content = restProperties.text;
    delete restProperties.text;
    aliased.add('text');
  }
  // A new fit box is applied here (emitTextFit, with the hold carried over),
  // not by modifyItem: the engine's modify fits it with no hold, overwriting
  // the one this reads back. fit: null still goes through — that is the
  // engine's "stop fitting".
  if (restProperties.fit && typeof restProperties.fit === 'object') delete restProperties.fit;
  // Wrap keys (TXTWRAP40): applied through app.wrapText / unwrapText below, never handed to modifyItem.
  const modWrap = textWrapRequest(restProperties, { modify: true });
  if (modWrap) {
    for (const k of modWrap.consumed) { delete restProperties[k]; aliased.add(k); }
    for (const k of Object.keys(modWrap.ignoredHints)) delete restProperties[k];
  }
  const modDirection = takeDirection(restProperties);
  const modTabular = wantsTabular(restProperties) === true;
  const modTypography = typographyRequest(restProperties);
  const modFillOpacity = restProperties.fillOpacity !== undefined;
  const modStrokePos = takeStrokePosition(restProperties, true);

  // modifyItem(id, changes), NOT select() + modify().
  //
  // modify() operates on the SELECTION, so this selected an id and then edited
  // whatever was selected — on an id that does not resolve, select changes
  // nothing and modify edits the PREVIOUS selection instead. modifyItem takes
  // the reference and returns false when it cannot resolve it, which is the
  // answer this emitter needs and never asked for.
  //
  // The warning the engine logs on that path is console.warn, which production
  // strips, so the failure was invisible twice over.
  let code = `
// Modify item ${ID}
let _modified = true;`;

  // NEW WORDS KEEP THE WRAP. The studio's modify writes content and the wrap source but does not wrap again, so a
  // maxWidth-wrapped text came back as one line with its width still recorded. What is needed to wrap the new
  // words is read before the change: the recorded width and the point the block is held at. A studio that does
  // re-wrap makes the second wrap a no-op. A fit box is the studio's own refit and is left to it.
  const rewrapsContent = typeof restProperties.content === 'string';
  if (rewrapsContent) {
    code += `
const __rw = (function () {
  const it = app.getItemById(${ID}); const d = it && it.data;
  if (!it || typeof it.content !== 'string' || !d || d.fitBox || d._wrapSource === undefined || !(Number(d.wrapWidth) > 0) || typeof app.wrapText !== 'function') return null;
  const b = it.bounds, j = String(it.justification || 'left'), a = String(d.anchor || d.origin || '');
  const v = a.indexOf('top') === 0 ? 'top' : a.indexOf('bottom') === 0 ? 'bottom' : 'center';
  return { w: Number(d.wrapWidth), j: j, v: v, x: j === 'center' ? b.center.x : j === 'right' ? b.right : b.left, y: v === 'top' ? b.top : v === 'bottom' ? b.bottom : b.center.y };
})();`;
  }

  if (Object.keys(restProperties).length > 0) {
    code += `
_modified = app.modifyItem(${ID}, ${jsLiteral(restProperties, 2)}) !== false;
if (!_modified) { return { success: false, error: 'no item ' + ${ID} + ' — nothing was modified' }; }`;
  } else {
    code += `
if (!app.getItemById(${ID})) { return { success: false, error: 'no item ' + ${ID} }; }`;
  }

  // Handle dynamic content type changes
  if (contentType !== undefined) {
    if (contentType === null || contentType === 'none' || contentType === '') {
      // Remove dynamic content
      code += `
const entry = app.itemRegistry.get(${ID});
if (entry && entry.item && app.removeDynamicContent) app.removeDynamicContent(entry.item);`;
    } else {
      // Set dynamic content
      const opts: Record<string, unknown> = {};
      if (contentFormat) opts.format = contentFormat;
      if (countdownTarget !== undefined) opts.countdownTarget = countdownTarget;
      if (countdownEndText) opts.countdownEndText = countdownEndText;
      code += `
const entry = app.itemRegistry.get(${ID});
if (entry && entry.item && app.setDynamicContent) app.setDynamicContent(entry.item, ${jsLiteral(contentType)}, ${jsLiteral(opts)});`;
    }
  }

  // AN AUDIO ITEM'S LEVEL IS NOT AN ITEM PROPERTY. modifyItem applies changes
  // to the Paper item (an audio item's is an invisible sentinel), so
  // {audioGain} / {volume} answered success and moved nothing (measured 0.0 dB).
  // The mix reads registry properties.audioGain; the live player has its own
  // volume. Both are set, and gain is kept in step for the editor.
  const levelKey = ['audioGain', 'volume', 'gain'].find((k) => typeof properties[k] === 'number');
  if (levelKey) {
    const level = Math.max(0, Math.min(1, properties[levelKey] as number));
    code += `
const _ae = app.itemRegistry.get(${ID});
if (_ae && _ae.type === 'audio') {
  _ae.properties = _ae.properties || {};
  _ae.properties.audioGain = ${level};
  _ae.properties.gain = ${level};
  const _A = (typeof window !== 'undefined') && window.PinePaperAgent;
  const _m = _A && typeof _A.listMedia === 'function' ? _A.listMedia().find(function(x) { return x.registryId === ${ID}; }) : null;
  if (_m && app.audioLayer && typeof app.audioLayer.setVolume === 'function') app.audioLayer.setVolume(${level}, _m.id);
}`;
  }

  // Raster resampling (pixel art: 'off'). A Paper Raster property modifyItem
  // does not pass on; applied to a raster, or to the raster an image group holds.
  if (typeof properties.smoothing === 'string') {
    code += `
const _sm = app.itemRegistry.get(${ID});
const _smR = _sm && _sm.item && (_sm.item.className === 'Raster' ? _sm.item
  : (typeof _sm.item.getItem === 'function' ? _sm.item.getItem({ className: 'Raster' }) : null));
if (_smR) _smR.smoothing = ${jsLiteral(properties.smoothing)};`;
  }

  // No fill on modify too: null / 'transparent' / 'none' clear it outright,
  // after modifyItem, which would otherwise read 'transparent' as black.
  const fillNone = (v: unknown) => v === null || (typeof v === 'string' && /^(transparent|none)$/i.test(v.trim()));
  if (fillNone(properties.fillColor) || (properties.fillColor === undefined && properties.color !== undefined && fillNone(properties.color))) {
    code += `
const _nf = app.itemRegistry.get(${ID});
if (_nf && _nf.item) _nf.item.fillColor = null;`;
  }

  // SKEW AND AFFINE, FOR MOCKUPS (round 9 HH). A box face or a phone screen in
  // perspective-ish mockups is a shear / affine map; modify_item reported
  // skewX / shear / matrix as ignored and the only route was custom code.
  // Paper does both: item.shear(tan x, tan y) about the centre, and
  // item.transform(Matrix). They are APPLIED to the current shape — a second
  // call compounds — not stored as settable properties; the result says so.
  const skewX = typeof properties.skewX === 'number' ? properties.skewX : 0;
  const skewY = typeof properties.skewY === 'number' ? properties.skewY : 0;
  const matrix = Array.isArray(properties.matrix) && properties.matrix.length === 6 && properties.matrix.every((n) => typeof n === 'number')
    ? properties.matrix as number[] : null;
  const affine = skewX !== 0 || skewY !== 0 || matrix !== null;
  if (affine) {
    code += `
const _af = app.itemRegistry.get(${ID});
const _afi = _af && _af.item;
if (_afi) {
  ${skewX !== 0 || skewY !== 0 ? `_afi.shear(Math.tan(${skewX} * Math.PI / 180), Math.tan(${skewY} * Math.PI / 180), _afi.bounds.center);` : ''}
  ${matrix ? `_afi.transform(new paper.Matrix(${matrix.join(', ')}));` : ''}
}`;
  }

  const modFit = properties.fit && typeof properties.fit === 'object' ? properties.fit as Record<string, unknown> : null;
  if (modFit) {
    code += `
let __textFit = null;
const _tf = app.itemRegistry.get(${ID});${emitTextFit('_tf && _tf.item', modFit, jsLiteral(anchorHold(properties.anchor ?? properties.origin) ?? null) + " || (_tf && _tf.item && _tf.item.data && _tf.item.data.fitBox && _tf.item.data.fitBox.hold)")}`;
  }

  const modFitGiven = !!(properties.fit && typeof properties.fit === 'object');
  const modWrapApplies = !!modWrap && (modWrap.unwrap || modWrap.width !== undefined) && !modFitGiven;
  if (modWrapApplies) {
    code += `
const _tw = app.itemRegistry.get(${ID});${emitTextWrap('_tw && _tw.item', modWrap!.unwrap ? null : modWrap!.width!, anchorHold(properties.anchor ?? properties.origin))}`;
  }

  const modRewrap = rewrapsContent && !modFitGiven && !modWrapApplies;
  if (modRewrap) {
    code += `
let __textRewrap = null;
if (__rw) {
  const __ri = app.getItemById(${ID});
  let __rr = null;
  ${UPRIGHT_OPEN('__ri')}
  try { __rr = app.wrapText(__ri, __rw.w); } finally { ${UPRIGHT_CLOSE('__ri')} }
  if (__rr && __rr.ok !== false) {
    const __b1 = __ri.bounds;
    __ri.position = __ri.position.add([__rw.x - (__rw.j === 'center' ? __b1.center.x : __rw.j === 'right' ? __b1.right : __b1.left), __rw.y - (__rw.v === 'top' ? __b1.top : __rw.v === 'bottom' ? __b1.bottom : __b1.center.y)]);
    const __b = __ri.bounds;
    __textRewrap = Object.assign({ applied: true, maxWidth: __rw.w, lines: __rr.lines, overflow: !!__rr.overflow, kept: 'the text was wrapped to maxWidth, so the new words were wrapped to it too (maxWidth: null unwraps)',
      bounds: { x: Math.round(__b.x * 10) / 10, y: Math.round(__b.y * 10) / 10, width: Math.round(__b.width * 10) / 10, height: Math.round(__b.height * 10) / 10 } },
      __rr.overflow ? { warning: 'a single word is wider than maxWidth, so it overruns its line: shorten it, widen maxWidth or lower fontSize.' } : {});
  }
}`;
  }

  const textStyle = emitTextStyle('_ts && _ts.item', properties);
  if (textStyle) {
    code += `
const _ts = app.itemRegistry.get(${ID});${textStyle}`;
  }

  const modLifetime = properties.bornAt !== undefined || properties.ttl !== undefined;
  if (modLifetime) {
    code += `
let __lifetime = null;
const _lt = app.itemRegistry.get(${ID});${emitLifetime('_lt && _lt.item', properties.bornAt, properties.ttl)}`;
  }

  if (dataFlags && Object.keys(dataFlags).length > 0) {
    code += `
const _flagged = app.itemRegistry.get(${ID});
if (_flagged && _flagged.item && _flagged.item.data) Object.assign(_flagged.item.data, ${jsLiteral(dataFlags)});`;
  }

  const modFont = typeof properties.fontFamily === 'string' && properties.fontFamily.trim() !== '';

  // AN UNREAD KEY HAD NO EFFECT, AND THE CALL SAID SUCCESS. {scaling: 8} on a
  // raster answered success and left it 16 px; the engine reads `scale`. Same
  // report create_item gives, against the engine's modify path (generated).
  if (textStyle && letterSpacingCss(properties.letterSpacing) !== undefined) aliased.add('letterSpacing');
  const wrapHints = modWrap ? modWrap.ignoredHints : {};
  const modIgnored = Object.keys(properties).filter((k) => !MODIFY_KNOWN_KEYS.has(k) && !aliased.has(k) && !wrapHints[k]);
  const modWrapIgnored = Object.keys(wrapHints);
  const modWrapNotes = [
    ...modWrapIgnored.map((k) => ` ${k} had no effect: ${wrapHints[k]}.`),
    ...(modWrap && modFitGiven && (modWrap.unwrap || modWrap.width !== undefined) ? [' maxWidth was not applied separately: fit wraps the text to fit.maxWidth, and the studio keeps the fit box on later refits.'] : []),
  ];
  const modWarning = modIgnored.length + modWrapIgnored.length === 0 && modWrapNotes.length === 0 ? '' : `${modIgnored.length + modWrapIgnored.length ? `, ignoredProperties: ${jsLiteral([...modIgnored, ...modWrapIgnored])}` : ''}, warning: ${jsLiteral(
    ((modIgnored.length ? `${modIgnored.join(', ')} ${modIgnored.length > 1 ? 'are' : 'is'} not read when modifying an item, so ${modIgnored.length > 1 ? 'they had' : 'it had'} no effect.`
    + modIgnored.filter((k) => MODIFY_DID_YOU_MEAN[k]).map((k) => ` Did you mean ${MODIFY_DID_YOU_MEAN[k]} (not ${k})?`).join('') : '')
    + modWrapNotes.join('')).trim(),
  )}`;
  code += `
app.historyManager.saveState();
${properties.content !== undefined ? `
// CONTENT UNDER A CONTENT TRACK (round 10, 10.13): the keyframes set the text
// on every frame, so a direct edit is overwritten at once — it answered
// success and changed nothing visible.
const __ctItem = app.getItemById(${ID});
const __ctKeys = (__ctItem && __ctItem.data && Array.isArray(__ctItem.data.keyframes))
  ? __ctItem.data.keyframes.filter(function(k) { return k && k.properties && Object.prototype.hasOwnProperty.call(k.properties, 'content'); }).length : 0;` : ''}
${modDirection ? emitDirectionCheck(`app.getItemById(${ID})`, modDirection) : ''}${modTabular ? emitTabularCheck(`app.getItemById(${ID})`) : ''}${modTypography.length ? emitTypographyCheck(`app.getItemById(${ID})`, modTypography) : ''}${modFillOpacity ? emitFillOpacityCheck(`app.getItemById(${ID})`) : ''}${modStrokePos ? emitStrokePositionCheck(`app.getItemById(${ID})`, modStrokePos) : ''}
${typeof properties.imageStart === 'number' ? `
// imageStart AS STORED (IMAGESTART37, modify route): the change answered success with nothing to read, and a studio
// that kept 0 was not said. Read back the way the import reads it, and compared with the ask.
let __mpb = null;
{
  let __pb = null;
  try { __pb = typeof app.getImagePlayback === 'function' ? app.getImagePlayback(${ID}) : null; } catch (_) { __pb = null; }
  if (__pb) {
    __mpb = Object.assign({ applied: true }, __pb);
    if (Math.abs((Number(__pb.imageStart) || 0) - ${properties.imageStart}) > 1e-6) {
      __mpb.applied = false;
      __mpb.warning = 'imageStart was not applied: asked ${properties.imageStart} s, the studio stored ' + (Number(__pb.imageStart) || 0) + ' s, so the image starts at that time.';
    }
  } else {
    __mpb = { applied: false, warning: 'imageStart could not be confirmed: this item is not an animated image, or this studio does not report image playback (app.getImagePlayback).' };
  }
}` : ''}
return { success: true, itemId: ${ID}${typeof properties.imageStart === 'number' ? ', playback: __mpb' : ''}${properties.content !== undefined ? `, ...(__ctKeys ? { contentTrackWarning: 'this text\\'s content is keyframed (' + __ctKeys + ' key(s)), so the track sets it on every frame and this edit does not show. Change the content keys with pinepaper_keyframe_animate (append: true replaces same-time keys), or animate another property.' } : {})` : ''}${modFit ? ', textFit: __textFit' : ''}${modWrapApplies ? ', textWrap: __textWrap' : ''}${modRewrap ? ', ...(__textRewrap ? { textWrap: __textRewrap } : {})' : ''}${modDirection ? ', direction: __direction' : ''}${modTabular ? ', tabularFigures: __tabular' : ''}${modTypography.length ? ', typography: __typography' : ''}${modFillOpacity ? ', fillOpacity: __fillOpacity' : ''}${modStrokePos ? ', strokePosition: __strokePos' : ''}${affine ? `, affine: ${jsLiteral({ skewX, skewY, matrix, note: 'applied to the current shape: calling again compounds it. To undo, apply the inverse (negative skew, or the inverse matrix).' })}` : ''}${modLifetime ? ', lifetime: __lifetime' : ''}${modFont ? ', ...(__font ? { font: __font } : {})' : ''}${modWarning} };`;

  // Wrapped, because the body now RETURNS early on a miss rather than falling
  // through to an unconditional success. Async only when a font must load
  // before modifyItem re-measures the text.
  if (modFont) {
    return `(async function() {${emitEnsureFont(properties.fontFamily as string)}\n${code.trim()}\n})();`;
  }
  return `(function() {\n${code.trim()}\n})();`;
}

/**
 * Template for deleting items
 */
function generateDeleteItemCode(itemId: string): string {
  const ID = jsLiteral(itemId); // caller text: a quoted literal, never spliced raw
  return `
// Delete item ${ID}
//
// Delegate to app.deleteItem rather than hand-rolling the removal. The old
// inline version called \`app.itemRegistry.remove(...)\`, which does not exist —
// the method is \`unregister\` — so the Paper item left the canvas while its
// REGISTRY ROW SURVIVED, pointing at a detached object. The scene then reported
// nodes that were not on screen, agents could still address them, and relations
// to them looked alive. It also skipped the identity-keyed trackers
// (animatedItems / keyframeItems / selectedItems), so a deleted item that was
// animating kept being ticked every frame.
//
// app.deleteItem does all of that, plus the redraw, the history snapshot and
// the collaboration mutation event, and it resolves any ref form.
(function () {
  if (typeof app.deleteItem !== 'function') {
    return { success: false, error: 'app.deleteItem unavailable — update FxTool' };
  }
  const ok = app.deleteItem(${ID});
  if (!ok) {
    return { success: false, error: 'Item not found: ' + ${ID} };
  }
  return { success: true, itemId: ${ID} };
})();
`.trim();
}

/**
 * Template for adding relations
 */
/**
 * A JS expression: the studio's own reason for refusing a relation of `typeJs`,
 * or null. addRelation answers a bare false; the WHY (B119: "relation
 * 'spring_follow' is not loaded yet…") is recorded with app.noteWarning, which
 * reaches the reply only as a governor warning. Read here without draining it.
 */
export function relationRefusalReasonJs(typeJs: string): string {
  return `(function(){ var ws = (app && app._engineWarnings) || []; for (var i = ws.length - 1; i >= 0; i--) { var w = ws[i]; if (w && w.relation === ${typeJs} && typeof w.message === 'string') return w.message; } return null; })()`;
}

/**
 * on_event_fire_if FAILS SILENTLY ON A BAD SPEC (1.6.24 probe). The engine
 * evaluates params.predicate with the ExpressionIR interpreter, which is total:
 * a string such as "1 > 0" has no `op`, evaluates to 0 and takes the else
 * branch without a warning. And it pulses params.event, never the target, so a
 * relation with no event fires nothing at all. Both are refused here with the
 * shape that works. Only the predicate ops' own fields are checked; any other
 * op passes, so an op the engine adds later is not refused by a stale list.
 */
export function fireIfProblem(params: Record<string, unknown> | undefined): string | null {
  const p = params ?? {};
  const example = 'e.g. predicate: { op: "cmp", cmp: "eq", a: { op: "graph", read: "data", item: "item_3", property: "score" }, b: { op: "const", value: 3 } }, event: "<event to fire when it holds>"';
  const walk = (n: unknown, path: string, depth: number): string | null => {
    if (depth > 32) return `${path} nests deeper than 32 levels`;
    if (!n || typeof n !== 'object' || Array.isArray(n) || typeof (n as { op?: unknown }).op !== 'string') {
      return `${path} must be an ExpressionIR node (an object with an "op"), got ${JSON.stringify(n)}`;
    }
    const node = n as Record<string, unknown>;
    if (node.op === 'cmp') {
      if (!['eq', 'neq', 'gt', 'gte', 'lt', 'lte'].includes(node.cmp as string)) return `${path}.cmp must be eq, neq, gt, gte, lt or lte, got ${JSON.stringify(node.cmp)}`;
      return walk(node.a, `${path}.a`, depth + 1) ?? walk(node.b, `${path}.b`, depth + 1);
    }
    if (node.op === 'logic') {
      if (!['and', 'or', 'not'].includes(node.logic as string)) return `${path}.logic must be and, or or not, got ${JSON.stringify(node.logic)}`;
      if (!Array.isArray(node.args) || !node.args.length) return `${path}.args must be a non-empty array of nodes`;
      for (let i = 0; i < node.args.length; i++) {
        const bad = walk(node.args[i], `${path}.args[${i}]`, depth + 1);
        if (bad) return bad;
      }
      return null;
    }
    if (node.op === 'graph') {
      if (!['data', 'active', 'visible'].includes(node.read as string)) return `${path}.read must be data, active or visible, got ${JSON.stringify(node.read)}`;
      if (typeof node.item !== 'string' || !node.item) return `${path}.item must name the item to read`;
      if (node.read === 'data' && (typeof node.property !== 'string' || !node.property)) return `${path}.property must name the item.data key to read`;
    }
    return null;
  };
  const bad = walk(p.predicate, 'params.predicate', 0);
  if (bad) return `${bad}. ${example}.`;
  const named = (v: unknown) => typeof v === 'string' && v.length > 0;
  if (!named(p.event) && !named(p.else)) {
    return 'params.event is missing, so nothing would fire: on_event_fire_if pulses params.event when the predicate holds (and params.else when it does not), never its target. '
      + 'Make the event to fire with pinepaper_event and pass its id as params.event.';
  }
  return null;
}

/**
 * A TARGET-LESS on_event_step_active runs only on a studio that says so. An older studio runs an event reaction only
 * when its target exists (a sound alone was exempt), and step_active acts on its GROUP, not its target, so one bound
 * with no target reported success and never stepped (beta STEPACT30). FxTool #281 runs it target-less and lists it in
 * PinePaper.TARGETLESS_EVENT_RELATIONS, the set _bindOnEventRelation itself reads, so the marker cannot say yes while
 * the engine says no. The refusal is decided in the page (STEP_ACTIVE_TARGETLESS_JS); here, only whether to ask.
 */
export function targetlessStepProblem(relationType: unknown, target: unknown): string | null {
  if (relationType !== 'on_event_step_active' || (target != null && target !== '')) return null;
  return 'on_event_step_active needs a targetId on this studio. It steps the group named in params.groupName, not its target, but this studio runs an event reaction only when its target exists: without one it binds, reports success and never runs. Point it at any item, for example one member of the group (a current studio runs it without one).';
}

/** True in the page when the studio runs on_event_step_active with no target. */
export const STEP_ACTIVE_TARGETLESS_JS = "(typeof app !== 'undefined' && !!app && app.TARGETLESS_EVENT_RELATIONS?.has?.('on_event_step_active') === true)";

/**
 * fireIfProblem for any relation a tool is about to add: an on_event_fire_if
 * itself, or one an on_event_add_relation will add when its event fires
 * (params.type / params.params). Every path that adds relations asks this, so
 * the check does not depend on which tool built the relation.
 */
export function relationSpecProblem(relationType: unknown, params: unknown, ...target: [unknown?, 'no-page'?]): string | null {
  const p = (params && typeof params === 'object' ? params : {}) as Record<string, unknown>;
  // A target-less on_event_step_active is decided in the page, not here (targetlessStepProblem): it runs on a studio
  // that lists it in TARGETLESS_EVENT_RELATIONS and does nothing on an older one. Only a caller with no page to ask
  // (create_scene, which binds no relation without a target) refuses it outright.
  if (target.length > 1 && target[1] === 'no-page' && targetlessStepProblem(relationType, target[0])) return targetlessStepProblem(relationType, target[0]);
  if (relationType === 'on_event_fire_if') return fireIfProblem(p);
  if (relationType === 'time_expression' && typeof p.expression === 'string') return expressionProblem(p.expression);
  if (typeof relationType === 'string' && VISIBILITY_REACTION.test(relationType)) return visibilityProblem(relationType, p);
  if (relationType === 'on_event_add_relation' && (p.type === 'on_event_fire_if' || (typeof p.type === 'string' && VISIBILITY_REACTION.test(p.type)))) {
    const innerParams = (p.params && typeof p.params === 'object' ? p.params : {}) as Record<string, unknown>;
    const inner = p.type === 'on_event_fire_if' ? fireIfProblem(innerParams) : visibilityProblem(p.type as string, innerParams);
    return inner ? `the ${String(p.type)} it adds: ${inner.replace(/params\./g, 'params.params.')}` : null;
  }
  return null;
}

/**
 * A time_expression formula outside the engine's grammar parses to nothing, and the relation then does nothing with
 * success reported (#39: Math.sin(...) from JavaScript habit, no motion). Names are checked against the grammar the
 * engine publishes (engine-lists, generated from expr-to-ir.js); syntax is the engine's to judge.
 */
function expressionProblem(expr: string): string | null {
  const allowed = new Set<string>([...Object.keys(EXPRESSION_FUNCTION_ARITY), ...EXPRESSION_CONSTANTS, 't', 'v']);
  const grammar = expressionGrammarText();
  for (let i = 0; i < expr.length;) {
    const c = expr[i];
    if (/[0-9]/.test(c) || (c === '.' && /[0-9]/.test(expr[i + 1] ?? ''))) {
      i++;
      while (i < expr.length && /[0-9.]/.test(expr[i])) i++;
      if (/[eE]/.test(expr[i] ?? '') && /[0-9+-]/.test(expr[i + 1] ?? '')) { i += 2; while (i < expr.length && /[0-9]/.test(expr[i])) i++; }
      continue;
    }
    if (/[A-Za-z_]/.test(c)) {
      let j = i + 1;
      while (j < expr.length && /[A-Za-z0-9_]/.test(expr[j])) j++;
      const name = expr.slice(i, j);
      if (expr[j] === '.') {
        const member = /^[A-Za-z_][A-Za-z0-9_]*/.exec(expr.slice(j + 1))?.[0] ?? '';
        return `expression ${JSON.stringify(expr)} uses ${name}.${member}, and the formula is not JavaScript: it would parse to nothing and the item would not move. Write ${member || 'the function'}(…) without ${name}. The grammar: ${grammar}.`;
      }
      if ((EXPRESSION_REJECTED as readonly string[]).includes(name)) {
        return `expression ${JSON.stringify(expr)} uses ${name}(), which the engine refuses: a formula must give the same value at the same time in every export. Use noise(t) for a varying value that repeats.`;
      }
      const arity = EXPRESSION_FUNCTION_ARITY[name];
      if (arity !== undefined) {
        // Count the call's top-level arguments: a wrong count parses to nothing as well (min(1, 2, 3)).
        let k = j; while (expr[k] === ' ') k++;
        if (expr[k] === '(') {
          let depth = 0, args = 0, any = false;
          for (let q = k; q < expr.length; q++) {
            const ch = expr[q];
            if (ch === '(') { depth++; continue; }
            if (ch === ')') { depth--; if (depth === 0) break; continue; }
            if (depth === 1 && ch === ',') args++;
            if (depth >= 1 && ch.trim()) any = true;
          }
          const given = any ? args + 1 : 0;
          if (given !== arity) return `expression ${JSON.stringify(expr)} calls ${name} with ${given} argument${given === 1 ? '' : 's'}; it takes ${arity}, and any other count parses to nothing, so the item would not move.`;
        }
      }
      if (!allowed.has(name)) {
        const near = [...allowed].find((a) => a.toLowerCase() === name.toLowerCase());
        return `expression ${JSON.stringify(expr)} names ${name}, which the formula grammar does not have, so it would parse to nothing and the item would not move.${near ? ` Did you mean ${near}?` : ''} The grammar: ${grammar}.`;
      }
      i = j;
      continue;
    }
    i++;
  }
  return null;
}

/**
 * A relationOptions key the rule never reads, said instead of accepted in silence. The list is the engine's own
 * (RELATION_PARAM_KEYS: what each rule declares or reads); a rule without one (custom, event reactions) gets no
 * warning. `injected` are keys the tool added itself (a name pattern's index and count).
 */
/** Levenshtein distance, for a "did you mean" on a misspelt key. */
function editDistance(a: string, b: string): number {
  const row = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    let prev = row[0]; row[0] = i;
    for (let j = 1; j <= b.length; j++) { const t = row[j]; row[j] = Math.min(row[j] + 1, row[j - 1] + 1, prev + (a[i - 1] === b[j - 1] ? 0 : 1)); prev = t; }
  }
  return row[b.length];
}

/**
 * The params keys a custom relation reads, worked out when it is registered: what it declares, every `params.X` its
 * compute / apply source reads, and the index / count a name pattern adds. null when the source uses params any other
 * way (params[k], destructuring, handing params on), because then the list could not be trusted and a warning could
 * name a key that works; null means no check, never a wrong one (RELWARN27: a bogus option on a built-in relation was
 * named, the same option on a custom one was stored in silence).
 */
export function customRelationReads(params: unknown, computeFunction: unknown, applyFunction: unknown): string[] | null {
  const src = `${String(computeFunction ?? '')}\n${String(applyFunction ?? '')}`.replace(/\/\*[\s\S]*?\*\/|\/\/[^\n]*/g, '');
  const bare = [...src.matchAll(/\bparams\b(?!\s*\??\.\s*[A-Za-z_$])/g)];
  if (bare.length) return null;
  const keys = new Set<string>(['index', 'count']);
  if (params && typeof params === 'object') Object.keys(params as Record<string, unknown>).forEach((k) => keys.add(k));
  for (const m of src.matchAll(/\bparams\s*\??\.\s*([A-Za-z_$][\w$]*)/g)) keys.add(m[1]);
  return [...keys].sort();
}

/**
 * A relation's options checked against a CUSTOM relation's read list, in the page (the rule was registered there, maybe
 * in an earlier call). A fragment for a result object: `, ...{ key: warning }` or nothing. Built-ins are checked here
 * already (relationOptionWarning), so only a type without a built-in list is asked about.
 */
function customOptionWarningJs(relationType: unknown, params: unknown, key: 'warning' | 'optionWarning', injected: readonly string[] = []): string {
  if (typeof relationType !== 'string' || RELATION_PARAM_KEYS[relationType] || !params || typeof params !== 'object') return '';
  const keys = Object.keys(params as Record<string, unknown>);
  if (!keys.length) return '';
  return `, ...(function () { try {
    var cr = typeof window !== 'undefined' && window.__ppCustomRelations && window.__ppCustomRelations[${jsLiteral(relationType)}];
    if (!cr) return {};
    // A custom relation whose compute takes params whole cannot be checked key by key. That is said: a bogus option
    // was stored in silence, where a built-in relation would have named it (RELWARN27, custom leg).
    if (!Array.isArray(cr.reads)) return { optionsNotChecked: ${JSON.stringify(keys)}, optionsNote: ${jsLiteral(relationType)} + ' is a custom relation whose code uses params as a whole, so which of these options it reads could not be checked. A misspelt option is stored and has no effect.' };
    var skip = ${JSON.stringify([...injected, ...RELATION_LOOP_PARAMS])};
    var un = ${JSON.stringify(keys)}.filter(function (k) { return cr.reads.indexOf(k) < 0 && skip.indexOf(k) < 0; });
    if (!un.length) return {};
    return { ignoredOptions: un, ${key}: ${jsLiteral(relationType)} + ' does not read ' + un.join(', ') + ', so ' + (un.length > 1 ? 'they were' : 'it was') + ' ignored. ' + ${jsLiteral(relationType)} + ' reads: ' + cr.reads.join(', ') + '.' };
  } catch (e) { return {}; } })()`;
}

export function relationOptionWarning(relationType: unknown, params: unknown, injected: readonly string[] = []): string | null {
  const flip = equationFlipNote(relationType, params);
  const unread = unreadOptionWarning(relationType, params, injected);
  return unread && flip ? `${unread} ${flip}` : unread ?? flip;
}

/**
 * An equation route is in math coordinates, y up, unless flipY: false. Authored
 * as screen coordinates it rode the curve mirrored about cy, every centroid
 * within a pixel of the mirror and up to 300 px off the curve as written, with
 * nothing said (ORBDUR26, ASYMORB27). Said when the caller left flipY to the default.
 */
function equationFlipNote(relationType: unknown, params: unknown): string | null {
  if (relationType !== 'moves_along_path' || !params || typeof params !== 'object') return null;
  const eq = (params as Record<string, unknown>).equation;
  if (!eq || typeof eq !== 'object' || (eq as Record<string, unknown>).flipY !== undefined) return null;
  return 'params.equation is read with y UP (flipY defaults to true), so on screen the curve is mirrored about cy. If you wrote it in screen coordinates (y down), add flipY: false to the equation.';
}

/** What a built-in relation reads: its rule's params, and what the relation loop reads on every relation. */
function relationReads(relationType: unknown): readonly string[] | undefined {
  const keys = typeof relationType === 'string' ? RELATION_PARAM_KEYS[relationType] : undefined;
  return keys ? [...keys, ...RELATION_LOOP_PARAMS] : undefined;
}

function unreadOptionWarning(relationType: unknown, params: unknown, injected: readonly string[]): string | null {
  const keys = relationReads(relationType);
  return keys ? unreadKeysWarning(String(relationType), keys, params, injected) : null;
}

const unreadKeys = (keys: readonly string[] | undefined, params: unknown, injected: readonly string[] = []): string[] =>
  keys && params && typeof params === 'object' ? Object.keys(params as Record<string, unknown>).filter((k) => !keys.includes(k) && !injected.includes(k)) : [];

/**
 * A relation reply's fields for its options: the unread keys as data (ignoredOptions, which the reply's
 * ignoredArguments is built from) beside the sentence. Built-ins are known here, a custom relation only in the page.
 */
function relationOptionFields(relationType: unknown, params: unknown, key: 'warning' | 'optionWarning', injected: readonly string[] = []): string {
  const unread = unreadKeys(relationReads(relationType), params, injected);
  const warning = relationOptionWarning(relationType, params, injected);
  return `${unread.length ? `, ignoredOptions: ${jsLiteral(unread)}` : ''}${warning ? `, ${key}: ${jsLiteral(warning)}` : ''}${customOptionWarningJs(relationType, params, key, injected)}`;
}

/** The keys of `params` outside `keys`, named with a "did you mean" and the list that is read; null when all are read. */
function unreadKeysWarning(reader: string, keys: readonly string[], params: unknown, injected: readonly string[] = []): string | null {
  if (!params || typeof params !== 'object') return null;
  const unknown = Object.keys(params as Record<string, unknown>).filter((k) => !keys.includes(k) && !injected.includes(k));
  if (!unknown.length) return null;
  const norm = (x: string) => x.replace(/_/g, '').toLowerCase();
  const hint = unknown.map((k) => keys.find((x) => norm(x) === norm(k)) ?? keys.find((x) => editDistance(norm(x), norm(k)) <= (k.length > 5 ? 2 : 1))).map((x, i) => (x ? `${unknown[i]} → ${x}?` : '')).filter(Boolean);
  return `${reader} does not read ${unknown.join(', ')}, so ${unknown.length > 1 ? 'they were' : 'it was'} ignored${hint.length ? ` (${hint.join('; ')})` : ''}. ${reader} reads: ${keys.join(', ')}.`;
}

/**
 * An animationOptions key app.animate never reads (ANIMATION_OPTION_KEYS, generated from the engine). The batch hands
 * the options over as they are, so an unknown key was dropped with the op reported done. pinepaper_animate's own
 * names (intensity, speed …) are translated before this (batch-op-names.ts), so they never reach it.
 */
export function animationOptionWarning(options: unknown): string | null {
  return unreadKeysWarning('animationOptions', ANIMATION_OPTION_KEYS, options);
}

const VISIBILITY_REACTION = /^on_(event|enter|exit)_set_visibility$/;

/** The relations that PULSE params.event (FxTool js/relations/triggers.js dispatchTrigger). */
const EVENT_PULSING_RELATIONS: ReadonlySet<string> = new Set(['on_complete', 'at_beat']);

/**
 * ONCOMP34: AN EVENT'S NAME IS NOT ITS CHANNEL, here as in DBLEXP33. on_complete / at_beat pulse params.event
 * verbatim, and a reaction listens on its source's id, so {event: 'done'} (the name of event item_4) pulsed a
 * channel nothing listens on: bound, stored, no warning, never seen. A name exactly one event holds, and that no
 * item has as its id, is put back as that event's id before the bind; a name two events share is named instead.
 * Statements, run in the page; `paramsVar` is mutated in place and `__ev` holds the reply fields.
 */
function eventNameResolveJs(relationType: unknown, paramsVar: string): string {
  if (!EVENT_PULSING_RELATIONS.has(String(relationType))) return 'const __ev = {};';
  return `const __ev = {};
  (function(p) {
    if (!p || typeof p.event !== 'string' || !p.event) return;
    // An id, not a name: getItemById also finds an item by its NAME, so a hit alone said 'done' was an id and the
    // name was never resolved (ONCOMP35: no eventResolvedTo in eight sessions). Only an exact registry id counts.
    const __hit = app.getItemById(p.event);
    if (__hit && __hit.data && (__hit.data.registryId === p.event || __hit.data.id === p.event)) return;
    const ids = (app.itemRegistry && app.itemRegistry.getAll ? app.itemRegistry.getAll() : [])
      .filter(function(e) { return e && e.item && e.item.data && e.item.data.isEvent && e.item.data.eventName === p.event; })
      .map(function(e) { return e.id || e.itemId; });
    if (ids.length === 1) { __ev.eventResolvedFrom = p.event; __ev.eventResolvedTo = ids[0]; p.event = ids[0]; }
    else if (ids.length > 1) __ev.warning = ids.length + ' events are named ' + JSON.stringify(p.event) + ' (' + ids.join(', ') + '), so params.event cannot say which one: it pulses the literal name, which no reaction bound to an event hears. Pass one event id as params.event.';
  })(${paramsVar});`;
}

/** Spread into a reply after its own fields: the resolve fields, with an event warning joined onto any warning. */
const EV_MERGE_JS = (replyVar: string, key = 'warning') => `Object.keys(__ev).forEach(function(k) { if (k !== 'warning') ${replyVar}[k] = __ev[k]; });
  if (__ev.warning) ${replyVar}.${key} = ${replyVar}.${key} ? ${replyVar}.${key} + ' ' + __ev.warning : __ev.warning;`;

/**
 * A visibility reaction reads params.visible and nothing else: absent means show. `value`, which the other set_*
 * reactions take, was ignored, so {value: false} SHOWED the item and a hide did nothing (issue #29 O4).
 */
function visibilityProblem(relationType: string, p: Record<string, unknown>): string | null {
  if (p.visible !== undefined || !('value' in p)) return null;
  return `${relationType} reads params.visible (true shows, false hides; absent shows), not params.value, so this would `
    + `${p.value === false || p.value === 0 || p.value === 'hidden' ? 'show the item instead of hiding it' : 'do nothing the value says'}. Pass params.visible: ${JSON.stringify(p.value === false || p.value === 0 || p.value === 'hidden' ? false : true)}.`;
}

function generateAddRelationCode(
  sourceId: string,
  targetId: string,
  relationType: RelationType,
  params: Record<string, unknown>,
  noTarget = false
): string {
  // AN UNKNOWN ENDPOINT IS REFUSED, NOT STORED (round 9 GG, 1.74). The engine
  // stores a relation to an id it cannot resolve, returns true, and says "it
  // will be skipped every frame and nothing will move" only in a warning this
  // tool never sees. Its own test for that warning — _isKnownRelationEndpoint:
  // an item, the camera, a cursor target — is asked first here, after the same
  // '#id' forgiveness the engine applies.
  return `
// Add ${oneLine(relationType)} relation: ${oneLine(sourceId)} -> ${oneLine(targetId)}
(function() {
  const norm = function(id) { return typeof app._resolveRelationEndpoint === 'function' ? app._resolveRelationEndpoint(id) : id; };
  // A NAME IS AN ADDRESS HERE TOO. modify, keyframes and patch take an item's name; this tool took ids only and told
  // a caller that "hub" was not on the canvas. An endpoint the studio does not know as an id is looked up as a name:
  // one holder becomes its id, several is refused by count, none falls through to the refusal below.
  const __named = {};
  const __end = function(id) {
    if (typeof app._isKnownRelationEndpoint !== 'function' || app._isKnownRelationEndpoint(norm(id))) return id;
    const all = app.itemRegistry && typeof app.itemRegistry.getAll === 'function' ? app.itemRegistry.getAll() : [];
    const hits = all.filter(function(e) { const it = (e && e.item) || {}; return (it.name || e.name || (it.data && it.data.name)) === id; });
    if (hits.length > 1) return { ambiguous: id, count: hits.length };
    if (hits.length === 1) { const rid = hits[0].id || hits[0].itemId; __named[rid] = id; return rid; }
    return id;
  };
  const __src = __end(${jsLiteral(sourceId)});
  const __tgt = __end(${jsLiteral(targetId)});
  const __amb = [__src, __tgt].filter(function(e) { return e && typeof e === 'object'; });
  if (__amb.length) {
    return { success: false, relationType: ${jsLiteral(relationType)}, error: __amb.map(function(e) { return JSON.stringify(e.ambiguous) + ' is the name of ' + e.count + ' items'; }).join(' and ') + ', so it does not say which one to relate. Use an id (pinepaper_get_items lists them), or give the items different names.' };
  }
  if (typeof app._isKnownRelationEndpoint === 'function') {
    const bad = [__src, __tgt].filter(function(id) { return !app._isKnownRelationEndpoint(norm(id)); });
    if (bad.length) {
      return { success: false, relationType: ${jsLiteral(relationType)}, error: bad.map(function(id) { return JSON.stringify(id); }).join(' and ')
        + ' ' + (bad.length > 1 ? 'are not items' : 'is not an item') + ' on the canvas, so the relation would be stored and skipped every frame. Check the id (pinepaper_get_items lists them).'
        // A stick figure's id is the prefix of its parts, not an item (SPRINGSTICK40): name a part that is one.
        + bad.filter(function(id) { return app._isKnownRelationEndpoint(norm(id + '_torso')); }).map(function(id) { return ' ' + JSON.stringify(id) + ' is the id of a stick figure, which is the prefix of its parts: relate to a part, such as ' + JSON.stringify(id + '_torso') + ' or ' + JSON.stringify(id + '_head') + '.'; }).join('') };
    }
  }
  const __params = ${JSON.stringify(params, null, 2)};
  ${eventNameResolveJs(relationType, '__params')}
  const success = app.addRelation(__src, __tgt, ${jsLiteral(relationType)}, __params);
  if (!success) {
    const __why = ${relationRefusalReasonJs(jsLiteral(relationType))};
    return { success: false, relationType: ${jsLiteral(relationType)}, error: 'the studio refused the ' + ${jsLiteral(relationType)} + ${noTarget ? `' relation on ' + __src + ' (no target)'` : `' relation between ' + __src + ' and ' + __tgt`} + (__why ? ': ' + __why : '.') };
  }
  app.historyManager.saveState();
  const __reply = { success: true, sourceId: __src, targetId: ${noTarget ? 'null' : '__tgt'}, ...(Object.keys(__named).length ? { resolvedNames: __named } : {}), relationType: ${jsLiteral(relationType)}${relationOptionFields(relationType, params, 'warning')} };
  ${EV_MERGE_JS('__reply')}
  return __reply;
})();
`.trim();
}

/**
 * The per-burst particle cap of the CURRENT studio (FxTool ParticleEmitter
 * MAX_BURST_COUNT, B144). Studios before that change capped at
 * EMITTER_LEGACY_MAX_PER_BURST, in silence. Which one a studio has is read
 * back from the spec it stored (generateEmitter), not assumed.
 */
export const EMITTER_MAX_PER_BURST = 10000;
/** The cap of studios before B144 (normalizeLook clamped at 2000 without a word). */
export const EMITTER_LEGACY_MAX_PER_BURST = 2000;

/**
 * Every count in an emitter spec (the spec's own and each burst's) that some
 * studio may cap: above the legacy cap. `index` is null for the spec's own
 * count (each burst without its own inherits it).
 */
export function emitterCountsToCheck(spec: Record<string, unknown> | undefined): Array<{ where: string; index: number | null; asked: number }> {
  const out: Array<{ where: string; index: number | null; asked: number }> = [];
  if (!spec || typeof spec !== 'object') return out;
  const capped = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && Math.round(v) > EMITTER_LEGACY_MAX_PER_BURST;
  if (capped(spec.count)) out.push({ where: 'count', index: null, asked: Math.round(spec.count) });
  if (Array.isArray(spec.bursts)) {
    spec.bursts.forEach((b, i) => {
      const c = b && typeof b === 'object' ? (b as Record<string, unknown>).count : undefined;
      if (capped(c)) out.push({ where: `bursts[${i}].count`, index: i, asked: Math.round(c) });
    });
  }
  return out;
}

/**
 * What can be said about the counts WITHOUT the studio's answer: above the
 * current cap is capped on every studio; between the two caps depends on the
 * studio. Used when the stored spec cannot be read back.
 */
export function emitterCountWarnings(spec: Record<string, unknown> | undefined): string[] {
  return emitterCountsToCheck(spec).map(({ where, asked }) => asked > EMITTER_MAX_PER_BURST
    ? `${where} ${asked} is over the ${EMITTER_MAX_PER_BURST}-particle cap per burst of the current studio (${EMITTER_LEGACY_MAX_PER_BURST} on older studios), so it draws at most ${EMITTER_MAX_PER_BURST}. Split it into bursts at the same t for more.`
    : `${where} ${asked} is over the ${EMITTER_LEGACY_MAX_PER_BURST}-particle cap per burst of studios before the ${EMITTER_MAX_PER_BURST} cap, and this studio did not report what it drew: on an older studio it draws ${EMITTER_LEGACY_MAX_PER_BURST}. Split it into bursts at the same t to be sure.`);
}

/**
 * The scene lint every batch and custom-code call runs asks for warnings only.
 * Only lintScene().warnings (the text-clipping rule) is used, and a full
 * lintScene first runs RelationalLinter.analyze, a pairwise pass over every
 * item, whose result was thrown away. FxTool #220 added { warningsOnly: true },
 * which skips it and returns the same warnings; a studio before that ignores
 * the option and runs the full lint, as it always did.
 */
/**
 * An emitter spec as the studio reads it, and what the reply says about it.
 *
 * The studio reads velocities and offsets as [x, y] pairs only and drops any
 * other entry, so velocities: [{x, y}] made particles with no velocity and no
 * word (VELOC23). Point objects are turned into pairs here. And a burst draws
 * `count` particles, the i-th taking velocities[i % length]: with fewer
 * velocities than particles the extras repeat a velocity and draw on top of an
 * earlier particle, and with more the extras go unused, both in silence
 * (VELOCMISMATCH23). That is said, not changed: cycling is the studio's rule.
 * `assumeDefaultCount` is false for a set, whose spec is only the keys changed.
 */
export function normalizeEmitterSpec(spec: Record<string, unknown>, assumeDefaultCount = true): { spec: Record<string, unknown>; warnings: string[] } {
  const warnings: string[] = [];
  if (!spec || typeof spec !== 'object') return { spec, warnings };
  const pairs = (v: unknown): unknown => (Array.isArray(v)
    ? v.map((p) => (p && typeof p === 'object' && !Array.isArray(p) && ('x' in p || 'y' in p)
      ? [Number((p as { x?: unknown }).x ?? 0), Number((p as { y?: unknown }).y ?? 0)]
      : p))
    : v);
  const fix = (o: Record<string, unknown>): Record<string, unknown> => {
    const out = { ...o };
    for (const k of ['velocities', 'offsets']) if (out[k] !== undefined) out[k] = pairs(out[k]);
    // A trail's single offset is one pair; the studio reads [x, y] and dropped {x, y} with nothing said (TRAILOFF31).
    const off = out.offset as { x?: unknown; y?: unknown } | undefined;
    if (off && typeof off === 'object' && !Array.isArray(off) && typeof off.x === 'number' && typeof off.y === 'number') out.offset = [off.x, off.y];
    return out;
  };
  const out = fix(spec);
  // rate, start and end drive a trail. Beside bursts they drew nothing and said nothing (EMITCONT31).
  // emitWindows gates a trail's emission the same way and is as unread on a burst (TRAILBURST170).
  const trailOnly = ['rate', 'start', 'end', 'emitWindows'].filter((k) => spec[k] !== undefined);
  if (trailOnly.length && Array.isArray(spec.bursts) && spec.mode !== 'trail' && spec.target === undefined) {
    warnings.push(`${trailOnly.join(', ')} ${trailOnly.length > 1 ? 'are' : 'is'} not read by a burst emitter, so ${trailOnly.length > 1 ? 'they had' : 'it had'} no effect: only the bursts' own count is drawn. For particles over time, add bursts, or use mode 'trail' with a target.`);
  }
  if (Array.isArray(spec.bursts)) out.bursts = spec.bursts.map((b) => (b && typeof b === 'object' ? fix(b as Record<string, unknown>) : b));
  // The studio's default count per burst (ParticleEmitter DEFAULT_LOOK).
  const DEFAULT_COUNT = 12;
  const mismatch = (where: string, count: unknown, velocities: unknown) => {
    if (!Array.isArray(velocities) || !velocities.length) return;
    // A count given as a range is not read (said below); comparing it as the default 12 would be a false warning.
    if (Array.isArray(count)) return;
    const n = typeof count === 'number' && Number.isFinite(count) ? Math.round(count) : (assumeDefaultCount ? DEFAULT_COUNT : null);
    if (n === null || n === velocities.length) return;
    warnings.push(n > velocities.length
      ? `${where}: count ${n} with ${velocities.length} velocities: particle i takes velocities[i % ${velocities.length}], so ${n - velocities.length} particles repeat an earlier particle's path and draw on top of it. Give one velocity per particle, or set count to ${velocities.length}.`
      : `${where}: count ${n} with ${velocities.length} velocities: only the first ${n} velocities are used. Set count to ${velocities.length} to draw them all.`);
  };
  // The spec's own pair once; a burst only where it sets either itself (it inherits the rest).
  const bursts = Array.isArray(out.bursts) ? out.bursts as unknown[] : [];
  const inherited = bursts.some((b) => !b || typeof b !== 'object' || ((b as Record<string, unknown>).count === undefined && (b as Record<string, unknown>).velocities === undefined));
  if (out.velocities !== undefined && (out.count !== undefined || inherited)) mismatch('spec', out.count, out.velocities);
  bursts.forEach((b, i) => {
    const own = (b && typeof b === 'object' ? b : {}) as Record<string, unknown>;
    if (own.count !== undefined || own.velocities !== undefined) mismatch(`bursts[${i}]`, own.count ?? out.count, own.velocities ?? out.velocities);
  });
  // A SIZES LIST SHORTER THAN THE COUNT CYCLES (SIZESWARN37): particle i takes sizes[i % n] (ParticleEmitter), the same
  // rule as velocities, which already warned. A list that cycles evenly is usually meant; one that does not is said.
  const sizesShort = (where: string, count: unknown, sizes: unknown) => {
    if (!Array.isArray(sizes) || !sizes.length || Array.isArray(count)) return;
    const n = typeof count === 'number' && Number.isFinite(count) ? Math.round(count) : (assumeDefaultCount ? DEFAULT_COUNT : null);
    if (n === null || n === sizes.length) return;
    // LONGER than the count was silent while shorter warned (SIZELONG170): the extras are never drawn.
    if (n < sizes.length) {
      warnings.push(`${where}: count ${n} with ${sizes.length} sizes: only the first ${n} sizes are used, so the last ${sizes.length - n} draw nothing. Set count to ${sizes.length} to draw them all.`);
      return;
    }
    warnings.push(`${where}: count ${n} with ${sizes.length} sizes: particle i takes sizes[i % ${sizes.length}], so the sizes repeat in that order across the ${n} particles. Give one size per particle for no repeat, or the key size (not sizes) as a range, size: [min, max], for a random size each.`);
  };
  if (out.sizes !== undefined && (out.count !== undefined || inherited)) sizesShort('spec', out.count, out.sizes);
  bursts.forEach((b, i) => {
    const own = (b && typeof b === 'object' ? b : {}) as Record<string, unknown>;
    if (own.count !== undefined || own.sizes !== undefined) sizesShort(`bursts[${i}]`, own.count ?? out.count, own.sizes ?? out.sizes);
  });
  // sizes WINS OVER size (SIZELIST170): with both, the range was never drawn and nothing said so.
  const sizeBeside = (where: string, size: unknown, sizes: unknown) => {
    if (size === undefined || !Array.isArray(sizes) || !sizes.length) return;
    warnings.push(`${where}: size ${JSON.stringify(size)} is not read beside sizes: sizes is the list each particle's size is taken from, so size had no effect. Keep one of the two: sizes for a size per particle, or size: [min, max] for a random size each.`);
  };
  sizeBeside('spec', out.size, out.sizes);
  bursts.forEach((b, i) => {
    const own = (b && typeof b === 'object' ? b : {}) as Record<string, unknown>;
    if (own.size !== undefined || own.sizes !== undefined) {
      if (!(own.size === undefined && own.sizes === undefined) && !(own.size === out.size && own.sizes === out.sizes)) sizeBeside(`bursts[${i}]`, own.size ?? out.size, own.sizes ?? out.sizes);
    }
  });
  // A RANGE IS TWO NUMBERS (SIZEENDLIST170, SIZEENDDISC170, SPEED3EL170). The studio reads [min, max] from these keys
  // and nothing after: speed [100, 300, 500] drew as [100, 300], and a four-value sizeEnd was not a list of sizes.
  const RANGE_KEYS = ['size', 'sizeEnd', 'speed', 'angle', 'lifetime', 'spin', 'gravity', 'drag', 'friction', 'opacity', 'opacityEnd', 'jitter'];
  const longRanges = (where: string, o: Record<string, unknown>) => {
    for (const k of RANGE_KEYS) {
      const v = o[k];
      if (!Array.isArray(v) || v.length <= 2 || !v.every((x) => typeof x === 'number')) continue;
      warnings.push(`${where}.${k} ${JSON.stringify(v)} has ${v.length} values, and ${k} is read as a range of two, [min, max]: only ${JSON.stringify(v.slice(0, 2))} is used and the other ${v.length - 2} ${v.length - 2 > 1 ? 'have' : 'has'} no effect.${k === 'size' ? ' For a size per particle, use sizes.' : k === 'sizeEnd' ? ' There is no per-particle list of end sizes; give [min, max] or one number.' : ''}`);
    }
  };
  longRanges('spec', out);
  bursts.forEach((b, i) => { if (b && typeof b === 'object') longRanges(`bursts[${i}]`, b as Record<string, unknown>); });
  // SPAWN IS A BOX ON THE CANVAS AXES (ParticleEmitter: x += (u - 0.5) * spawn[0], y += (u - 0.5) * spawn[1]), not a
  // range and not along the burst's angle. spawn [0, 200] beside angle 0 drew a vertical column of particles that
  // then flew right (SPAWNAX36). Said once, where a spawn box meets an aimed angle.
  const fullCircle = (a: unknown) => a === undefined || (Array.isArray(a) && Number(a[1]) - Number(a[0]) >= 360);
  const aimed = [{ where: 'spec', own: out }, ...bursts.map((b, i) => ({ where: `bursts[${i}]`, own: (b && typeof b === 'object' ? b : {}) as Record<string, unknown> }))]
    .find(({ own }) => (own.spawn ?? out.spawn) !== undefined && !fullCircle(own.angle ?? out.angle));
  if (aimed) {
    const sp = aimed.own.spawn ?? out.spawn;
    const box = Array.isArray(sp) ? `${sp[0]} wide and ${sp[1]} tall` : `${sp} by ${sp}`;
    warnings.push(`${aimed.where}: spawn is a box on the canvas axes centred on the burst point (here ${box}), not a range and not turned to the burst's angle: particles start anywhere in it and fly along angle. To spread them across the direction of travel, size the box on that axis (spawn [w, 0] spreads along x, [0, h] along y).`);
  }
  // A RANGE WHERE THE STUDIO READS ONE NUMBER is not drawn as a range (1.6.24
  // probe: count [a, b] → 0 on older studios, the middle on FxTool #228). Only
  // the keys that take one number on EVERY build are named here. gravity, drag,
  // friction, opacity, sizeEnd and jitter were too, until the studio began to
  // sample them per particle: the tester measured drag 101–206 against this text
  // saying one value. What a given studio does with a range on those is its own
  // to say (emitter-range-not-read, in engineWarnings), so it is true for
  // whichever studio the server is pointed at.
  const SCALAR_ONLY = ['fadeIn', 'fadeOut', 'strokeWidth', 'jitterHz', 'aspect', 'count'];
  const SPEC_ONLY = ['rate', 'start', 'end', 'seed'];
  const OUTCOME: Record<string, string> = {
    count: 'an older studio reads a range here as 0 and draws no particles',
  };
  const scalarRanges = (where: string, o: Record<string, unknown>, keys: string[]) => {
    for (const k of keys) {
      const v = o[k];
      if (Array.isArray(v) && v.length >= 2) {
        warnings.push(`${where}.${k} ${JSON.stringify(v)} is not drawn as a range: ${k} takes one number, so the studio draws one value for every particle (its default, or the middle of the range, depending on the build${OUTCOME[k] ? `; ${OUTCOME[k]}` : ''}). Pass the single value you want.`);
      }
    }
    const f = o.fade;
    if (f && typeof f === 'object' && !Array.isArray(f)) scalarRanges(`${where}.fade`, f as Record<string, unknown>, ['in', 'out']);
    // fade takes 'none', 'linear' (or true / false) or { in, out }. Any other word is not read, so the
    // particles keep the default linear fade over their life: fade 'out' looked like an option (EMITFADE34).
    if (typeof f === 'string' && f !== 'none' && f !== 'linear') {
      warnings.push(`${where}.fade ${JSON.stringify(f)} is not a fade the studio reads, so the particles keep the default linear fade over their whole life. Use 'none', 'linear', or { in, out } in seconds (or fadeIn / fadeOut).`);
    }
  };
  scalarRanges('spec', out, [...SCALAR_ONLY, ...SPEC_ONLY]);
  bursts.forEach((b, i) => { if (b && typeof b === 'object') scalarRanges(`bursts[${i}]`, b as Record<string, unknown>, SCALAR_ONLY); });
  return { spec: out, warnings };
}

/**
 * moves_along_path, from the parameters a caller actually writes.
 *
 * The rule is a SELF relation reading params.path as a point array, with speed
 * (1 = 150 px/s), closed, phase, easing, signal, equation. The natural call —
 * targetId: <a path item>, params {pathId, duration, delay} — named none of
 * those, so the relation had no path, returned success:true, and the whiteboard
 * hand never moved (round 7 AA, 2.25). Here:
 *   - a path ITEM (targetId other than the source, or params.pathId) is
 *     sampled into points in the page, closed taken from the item;
 *   - duration (seconds for one traversal) becomes speed;
 *   - delay becomes the relation's window start (relation time is
 *     window-relative, so the ride starts at `delay`);
 *   - with neither points, a path item nor an equation, it is refused by name.
 */
function generateMovesAlongPathCode(sourceId: string, targetId: string | undefined, raw: Record<string, unknown>): string {
  const { pathId, duration, delay, offset, ...params } = raw;
  const ref = (typeof pathId === 'string' && pathId) || (targetId && targetId !== sourceId ? targetId : null);
  const off = Array.isArray(offset) && offset.length >= 2 ? [Number(offset[0]) || 0, Number(offset[1]) || 0] : null;
  const hasDuration = typeof duration === 'number' && duration > 0;
  const hasDelay = typeof delay === 'number' && delay > 0;
  return `
// moves_along_path: ${oneLine(sourceId)}${ref ? ` along ${oneLine(ref)}` : ''}
(function() {
  // The item and the path may be given by name, as in the other relation doors.
  const __ms = ${ITEM_REF_ID_JS}(${jsLiteral(sourceId)});
  const __mr = ${ref ? `${ITEM_REF_ID_JS}(${jsLiteral(ref)})` : 'null'};
  const params = ${JSON.stringify(params)};
  const hasPoints = Array.isArray(params.path) && params.path.length >= 2;
  // A STUDIO THAT RIDES THE PATH ITSELF. From FxTool c16c9dd3 the rule
  // declares duration / delay / offset and, with a path item as its target and
  // no points, follows that path's LIVE geometry on the playhead. Sampling it
  // into static points here would shadow that, so on such a build everything
  // is passed straight through and the target is the route.
  const rule = app.relationRegistry && typeof app.relationRegistry.getRule === 'function'
    ? app.relationRegistry.getRule('moves_along_path') : null;
  const native = !!(rule && rule.params && rule.params.duration);
  if (native && !hasPoints && !params.equation ${ref ? '' : '&& false'}) {
    ${hasDuration ? `params.duration = ${duration};` : ''}
    ${hasDelay ? `params.delay = ${delay};` : ''}
    ${off ? `params.offset = ${JSON.stringify(off)};` : ''}
    const okN = app.addRelation(__ms, (__mr === null ? __ms : __mr), 'moves_along_path', params);
    if (!okN) return { success: false, error: 'the studio refused the moves_along_path relation.' };
    app.historyManager.saveState();
    return { success: true, sourceId: __ms, relationType: 'moves_along_path', route: 'live-path', target: __mr, params: params };
  }
  if (!hasPoints && !params.equation) {
    ${ref ? `const e = app.itemRegistry && app.itemRegistry.get(__mr);
    let p = e && e.item;
    if (p && p.className !== 'Path' && p.className !== 'CompoundPath' && typeof p.getItem === 'function') {
      p = p.getItem({ className: 'Path' });
    }
    if (!p || typeof p.getPointAt !== 'function' || !(p.length > 0)) {
      return { success: false, error: __mr + ' is not a path with length — moves_along_path needs a path item, or params.path as points [[x, y], …].' };
    }
    const N = Math.min(240, Math.max(16, Math.ceil(p.length / 6)));
    params.path = Array.from({ length: N + 1 }, function(_, i) { const q = p.getPointAt(Math.min(p.length, p.length * i / N)); return [q.x, q.y]; });
    if (params.closed === undefined) params.closed = !!p.closed;` : `return { success: false, error: 'moves_along_path needs a path: pass targetId (or params.pathId) naming a path item, or params.path as points [[x, y], …], or params.equation. With none, the item would not move.' };`}
  }
  ${off ? `// offset, with the ENGINE's meaning (c16c9dd3): [dx, dy] is added to the
  // point on the path to place the item — so a hand whose pen tip sits
  // (-dx, -dy) from its centre keeps the tip on the stroke. The same value
  // therefore behaves the same on a build that reads offset natively.
  if (Array.isArray(params.path)) params.path = params.path.map(function(q) {
    const x = Array.isArray(q) ? q[0] : q.x, y = Array.isArray(q) ? q[1] : q.y;
    return [x + ${off[0]}, y + ${off[1]}];
  });` : ''}
  ${hasDuration ? `if (params.speed === undefined && Array.isArray(params.path)) {
    const pts = params.path.map(function(q) { return Array.isArray(q) ? { x: q[0], y: q[1] } : q; });
    const len = pts.slice(1).reduce(function(acc, q, i) { return acc + Math.hypot(q.x - pts[i].x, q.y - pts[i].y); }, 0);
    if (len > 0) params.speed = len / (150 * ${duration});
    if (params.closed === undefined) params.closed = false;
  }` : ''}
  // AN EQUATION ROUTE WITH A DURATION (queue item 22, ORBITDUR). There are no
  // points here to turn a duration into speed, so it was dropped and the curve
  // ran at the default speed. A studio whose rule times an equation (FxTool
  // claude/engine-core-queue: its equation param says duration times it) gets
  // duration, and delay on the same playhead clock instead of a window (a
  // window would start the timed ride part-way through). An older studio hands
  // a timed equation to the arm that cannot read one and loses the curve, so it
  // keeps today's untimed ride and is told.
  const __warnings = [];
  let __eqTimed = false;
  ${hasDuration ? `if (params.equation && !hasPoints) {
    const eqDesc = rule && rule.params && rule.params.equation && rule.params.equation.description;
    if (typeof eqDesc === 'string' && /duration/.test(eqDesc)) {
      __eqTimed = true;
      params.duration = ${duration};
      ${hasDelay ? `params.delay = ${delay};` : ''}
    } else {
      __warnings.push('duration ${duration} was not applied: this studio cannot time an equation route (a timed equation loses its curve there), so the route stays untimed at speed ' + (params.speed !== undefined ? params.speed : 1) + ' (1 = 150 px/s). Update the studio, or pass params.path as points.');
    }
  }` : ''}
  ${hasDelay ? `if (!__eqTimed && !params.window) params.window = { start: ${delay} };` : ''}
  // Before its window opens the relation does not run, so the item stays where
  // it was left — the retest saw it parked at the path END. Put it at the start.
  if (Array.isArray(params.path) && params.path.length) {
    const src = app.itemRegistry && app.itemRegistry.get(__ms);
    const q0 = params.path[0];
    if (src && src.item && src.item.position) { src.item.position.x = Array.isArray(q0) ? q0[0] : q0.x; src.item.position.y = Array.isArray(q0) ? q0[1] : q0.y; }
  }
  const ok = app.addRelation(__ms, __ms, 'moves_along_path', params);
  if (!ok) return { success: false, error: 'the studio refused the moves_along_path relation.' };
  app.historyManager.saveState();
  return { success: true, sourceId: __ms, relationType: 'moves_along_path', route: 'sampled-points',
    points: Array.isArray(params.path) ? params.path.length : 0, speed: params.speed, closed: params.closed,
    ${ref ? `pathFrom: __mr,` : ''} window: params.window,
    ...(__eqTimed ? { duration: params.duration } : {}), ...(__warnings.length ? { warnings: __warnings } : {}) };
})();`.trim();
}

/**
 * Parameter names a generator's docs used that the engine does not read.
 *
 * drawWindField was documented with `direction` and `speed`; the engine reads
 * windDirection and windSpeed, so the documented call drew wind blowing the
 * default way (round 8 BB, 5.56). The docs are corrected, and the published
 * spellings are mapped because callers followed them. An explicit engine name
 * always wins.
 */
const GENERATOR_PARAM_ALIASES: Readonly<Record<string, Readonly<Record<string, string>>>> = {
  drawWindField: { direction: 'windDirection', speed: 'windSpeed' },
};
function aliasGeneratorParams(name: string, params: Record<string, unknown>): Record<string, unknown> {
  const map = GENERATOR_PARAM_ALIASES[name];
  if (!map) return params;
  const out = { ...params };
  for (const [from, to] of Object.entries(map)) {
    if (out[from] !== undefined && out[to] === undefined) { out[to] = out[from]; delete out[from]; }
  }
  return out;
}

/**
 * Template for removing relations
 */
function generateRemoveRelationCode(
  sourceId: string,
  targetId: string,
  relationType?: RelationType
): string {
  const relationArg = relationType ? jsLiteral(relationType) : 'undefined';
  return `
// Remove relation: ${oneLine(sourceId)} -> ${oneLine(targetId)}${relationType ? ` (${oneLine(relationType)})` : ''}
const __rs = ${ITEM_REF_ID_JS}(${jsLiteral(sourceId)});
const __rt = ${ITEM_REF_ID_JS}(${jsLiteral(targetId)});
const __countRel = () => { try { return app.getRelations(__rs).filter(r => (r.target ?? r.targetId) === __rt).length; } catch (_) { return null; } };
const __before = __countRel();
app.removeRelation(__rs, __rt, ${relationArg});
const __after = __countRel();
const __removed = (__before === null || __after === null) ? null : __before - __after;
if (__removed !== 0) app.historyManager.saveState();

// A remove that found nothing to remove is not a success: it used to answer success for any pair of strings.
(__removed === 0
  ? { success: false, sourceId: __rs, targetId: __rt, removed: 0, error: 'there is no ' + ${relationType ? jsLiteral(relationType + ' ') : "''"} + 'relation from ' + __rs + ' to ' + __rt + ', so nothing was removed. pinepaper_query_relations on the source lists what it has.' }
  : { success: true, sourceId: __rs, targetId: __rt, ...(__removed === null ? {} : { removed: __removed }) });
`.trim();
}

/**
 * Template for querying relations
 */
function generateQueryRelationsCode(
  itemId: string,
  relationType?: RelationType,
  direction: 'outgoing' | 'incoming' = 'outgoing'
): string {
  const ID = jsLiteral(itemId); // caller text: a quoted literal, never spliced raw
  if (direction === 'outgoing') {
    const typeArg = relationType ? jsLiteral(relationType) : 'undefined';
    return `
// Query outgoing relations for ${ID}
const relations = app.getRelations(${ITEM_REF_ID_JS}(${ID}), ${typeArg});

// Format results
const formatted = relations.map(r => ({
  sourceId: r.sourceId || ${ITEM_REF_ID_JS}(${ID}),
  // RelationRegistry.getAssociations returns { relation, target, params } —
  // there is no \`targetId\` on it. Reading the wrong field made EVERY edge come
  // back with an undefined destination, so the graph was unreadable through
  // this tool even though it was wired correctly on the canvas.
  targetId: r.target ?? r.targetId ?? null,
  relationType: r.relation || r.type,
  params: ${RELATION_PUBLIC_PARAMS_JS}(r.params)
}));

({ relations: formatted });
`.trim();
  } else {
    const typeArg = relationType ? jsLiteral(relationType) : 'undefined';
    return `
// Query incoming relations for ${ID}
const results = app.queryByRelationTarget(${ITEM_REF_ID_JS}(${ID}), ${typeArg});

// Format results
const relations = results.map(r => ({
  sourceId: r.itemId,
  targetId: ${ITEM_REF_ID_JS}(${ID}),
  // queryByTarget returns the real relation name on each result. Hardcoding
  // the filter string labelled every edge 'unknown' on an unfiltered query —
  // which is exactly the query you make when exploring an unfamiliar graph.
  relationType: r.relation || ${relationType ? jsLiteral(relationType) : "'unknown'"},
  params: ${RELATION_PUBLIC_PARAMS_JS}(r.params)
}));

({ relations });
`.trim();
  }
}

/**
 * Template for simple animation
 */
function generateAnimateCode(
  itemId: string,
  animationType: SimpleAnimationType,
  speed: number,
  intensity?: number,
  delay?: number,
  waveform?: string,
  origin?: string
): string {
  const ID = jsLiteral(itemId); // caller text: a quoted literal, never spliced raw
  const extra =
    (intensity !== undefined ? `,\n  animationIntensity: ${intensity}` : '') +
    (delay !== undefined ? `,\n  animationDelay: ${delay}` : '') +
    (waveform !== undefined ? `,\n  animationWaveform: ${jsLiteral(waveform)}` : '') +
    (origin !== undefined ? `,\n  animationOrigin: ${jsLiteral(origin)}` : '');
  // A studio from before field motions (FxTool #255) drops waveform and origin
  // without a word, and the wave runs as sine from the centre. Read them back.
  const optionCheck = waveform === undefined && origin === undefined ? '' : `
  const __unset = [${waveform !== undefined ? `['waveform', 'animationWaveform', ${jsLiteral(waveform)}]` : ''}${waveform !== undefined && origin !== undefined ? ', ' : ''}${origin !== undefined ? `['origin', 'animationOrigin', ${jsLiteral(origin)}]` : ''}]
    .filter(function (o) { return !item.data || item.data[o[1]] !== o[2]; }).map(function (o) { return o[0]; });
  if (__unset.length) out.warning = __unset.join(' and ') + ' did not take: this studio predates field-motion options (or refused the value), so the wave runs as sine from the centre. Update the studio.';`;
  return `
// Apply ${oneLine(animationType)} animation to ${ID}
const item = app.getItemById(${ID});
if (!item) {
  throw new Error('Item not found: ' + ${ID});
}
app.animate(item, {
  animationType: ${jsLiteral(animationType)},
  animationSpeed: ${speed}${extra}
});

// The engine records a refused type on the item rather than throwing, because
// animate() is on too many paths for a throw to be safe. It used to warn only
// to a console the production build strips, so an unknown type left the item
// still and every caller told it had worked. Read the record back.
(() => {
  const r = item.data && item.data.animationRejected;
  if (r) {
    return {
      success: false,
      itemId: ${ID},
      error: 'Unknown animationType "' + r.requested + '" — nothing will move.',
      requested: r.requested,
      known: r.known,
    };
  }
  const out = { success: true, itemId: ${ID}, animationType: ${jsLiteral(animationType)} };${optionCheck}
  return out;
})();
`.trim();
}

/**
 * PinePaper's keyframe interpolator only tweens `position` when it is an [x, y]
 * ARRAY. Callers (and other agents) routinely pass a { x, y } object, which is
 * silently ignored — the item then stays frozen for the whole animation. Accept
 * both shapes by normalizing { x, y } -> [x, y] before the keyframes are emitted.
 */
function normalizeKeyframePositions<T extends { properties?: Record<string, unknown> }>(keyframes: T[]): T[] {
  return (keyframes || []).map((kf) => {
    const rawProps = (kf as any)?.properties;
    const props = rawProps && typeof rawProps === 'object' ? rawProps : {};
    const p = props.position ?? (kf as any)?.position;
    if (p) {
      if (Array.isArray(p) && p.length >= 2) {
        return { ...kf, properties: { ...props, position: [p[0], p[1]] } } as T;
      }
      if (typeof p === 'object' && 'x' in p && 'y' in p) {
        return { ...kf, properties: { ...props, position: [p.x, p.y] } } as T;
      }
    }
    if ((kf as any)?.x !== undefined && (kf as any)?.y !== undefined && props.position === undefined && props.x === undefined && props.y === undefined) {
      return { ...kf, properties: { ...props, position: [(kf as any).x, (kf as any).y] } } as T;
    }
    if (rawProps === undefined && Object.keys(props).length > 0) {
      return { ...kf, properties: props } as T;
    }
    return kf;
  });
}

/**
 * Template for keyframe animation
 */
/**
 * AN UNKNOWN itemId IS A SILENT SUCCESS, ACROSS A WHOLE FAMILY OF TOOLS.
 *
 * `app.addAnimation('c0', …)` on an id that does not exist calls
 * console.warn and returns undefined — and production strips console.warn, so
 * over MCP nothing is said at all. The emitter then returned
 * `{success: true}` because the call did not throw. A pilot animated a
 * connector id that was never registered and got success for every keyframe.
 *
 * Emitted as a shared preamble so the check reads the same everywhere and a
 * new tool taking an itemId can adopt it in one line. It resolves through the
 * registry the way the engine does, and names the id it could not find —
 * "item_7 is not on the canvas" is actionable, silence is not.
 */
function requireItem(itemId: string, what: string): string {
  const ID = jsLiteral(itemId); // caller text: a quoted literal, never spliced raw
  const isRef = typeof itemId === 'string' && itemId.startsWith('$');
  const targetExpr = isRef
    ? `((typeof window !== 'undefined' && window.__pinepaper_batch_item_ids && window.__pinepaper_batch_item_ids[${itemId.substring(1)}]) || ${ID})`
    : `${ID}`;
  return `
const _targetId = ${targetExpr};
const _target = (app.getItemById && app.getItemById(_targetId))
  || (app.itemRegistry && app.itemRegistry.get && app.itemRegistry.get(_targetId));
if (!_target) {
  return { success: false, error: ${JSON.stringify(itemId)} + ' is not on the canvas, so ' + ${JSON.stringify(what)} + ' would have done nothing. Check the id with pinepaper_get_items — create returns the registry id, not the Paper id.' };
}`.trim();
}

/**
 * Text keys a studio may or may not animate (queue item 2, FxTool
 * claude/engine-core-queue): fontStyle, textAlign, lineHeight and letterSpacing
 * apply as keyframes on the current studio, which lists them (textAlign as
 * justification, lineHeight as leading) in listAnimatableProperties. An older
 * studio stores the keys and draws nothing, so the check runs IN THE PAGE
 * against that list, and only the keys it does not name are reported.
 */
const TEXT_KEY_ENGINE_NAMES: Readonly<Record<string, readonly string[]>> = {
  fontStyle: ['fontStyle'],
  textAlign: ['textAlign', 'justification'],
  lineHeight: ['lineHeight', 'leading'],
  letterSpacing: ['letterSpacing'],
  // Text style keys no studio has animated so far. Keyed, they were stored and
  // drew nothing, with success:true (WORDSPC26). Checked against the same list,
  // so a studio that learns one is believed and the warning stops.
  wordSpacing: ['wordSpacing'],
  textDecoration: ['textDecoration'],
  textTransform: ['textTransform'],
  // Not text, same failure (SHEARKEY, mcp-cloud #29): a studio before FxTool
  // #263 has no skew channel, so skew keys were stored and drew nothing. The
  // current one animates skewX / skewY. `shear` is no channel on any studio:
  // keyed, it drew nothing with no word (measured on 56c79202), so it is named
  // unless a studio ever lists `shear` itself.
  skewX: ['skewX'],
  skewY: ['skewY'],
  shear: ['shear'],
  // A studio before FxTool #400 stored a keyed strokePosition and drew nothing (STROKEPOSKEY37); the current one lists it.
  strokePosition: ['strokePosition'],
};

/** A JS expression (run in the page) → the keys of `keys` this studio does not animate. '' when none are text keys. */
function unanimatedTextKeysJs(keys: readonly string[]): string {
  const spec = [...new Set(keys)].filter((k) => k in TEXT_KEY_ENGINE_NAMES).map((k) => ({ key: k, names: TEXT_KEY_ENGINE_NAMES[k] }));
  if (!spec.length) return '';
  return `(function() {
    let __l = null;
    try { __l = typeof app.listAnimatableProperties === 'function' ? app.listAnimatableProperties() : null; } catch (_) { __l = null; }
    const __names = ((__l && __l.properties) || []).map(function(p) { return p && p.name; });
    return ${JSON.stringify(spec)}.filter(function(s) { return !s.names.some(function(n) { return __names.indexOf(n) >= 0; }); }).map(function(s) { return s.key; });
  })()`;
}

/**
 * An image filter's parameter as a key: keyframe_animate stores it, and a filter does not read a track, so the item
 * never changes with success:true (FILTKEY31). Asked of the same list, so a studio that starts animating one is believed.
 */
const FILTER_PARAM_KEYS: ReadonlySet<string> = new Set<string>([...Object.values(FILTER_PARAM_RANGES).flatMap((p) => Object.keys(p)), ...FILTER_TYPES].filter((k) => !['color', 'opacity', 'scale', 'x', 'y', 'rotation', 'size', 'radius', 'width', 'height', 'value', 'amount'].includes(k)));
function unanimatedFilterKeysJs(keys: readonly string[]): string {
  const filterKeys = [...new Set(keys)].filter((k) => FILTER_PARAM_KEYS.has(k));
  if (!filterKeys.length) return '[]';
  // A studio that reports its own dead keys (app._reportUnanimatedKeys, FxTool #400; read back as notAnimated) is
  // the judge: since FILTKEY35 (FxTool f12ef274) a still image's scalar filter settings DO animate without being in
  // listAnimatableProperties, so this list check would call a working key dead there.
  return `(function() {
    if (typeof app._reportUnanimatedKeys === 'function') return [];
    let __l = null;
    try { __l = typeof app.listAnimatableProperties === 'function' ? app.listAnimatableProperties() : null; } catch (_) { __l = null; }
    if (!__l || !__l.properties) return [];
    const __names = __l.properties.map(function(p) { return p && p.name; });
    return ${JSON.stringify(filterKeys)}.filter(function(k) { return __names.indexOf(k) < 0; });
  })()`;
}
const UNANIMATED_FILTER_KEYS_SENTENCE = `' is an image filter setting and not an animatable property, so the key had no effect. Set a fixed value with pinepaper_image_filter or pinepaper_add_filter, and animate opacity or scale for a change over time.'`;

/** The sentence for the keys unanimatedTextKeysJs found, built in the page. */
const UNANIMATED_TEXT_KEYS_SENTENCE = `' is not an animatable property in this studio (app.listAnimatableProperties does not list it), so it had no effect: a key animates only where that list names it. Here, set a fixed value with pinepaper_modify_item, or animate fontSize or scaleX. For a skew, key skewX / skewY (degrees) where the studio lists them, else a transform matrix track.'`;

/**
 * The warnings a keyframe track's result carries, as object-literal fields (", key: value" …): keys that leave out a
 * property, x beside fontSize on an older studio, easing on the first key. One function for
 * pinepaper_keyframe_animate and the batch keyframe_animate op: the batch had its own copy of the emitter and none
 * of these (SIZEKEY-PAIR: the same keys warned through the tool and not through the batch).
 */
/**
 * EASESTART40: easing on the first keyframe of a track does nothing by default (easing shapes the move ARRIVING at
 * its key, and nothing arrives at the first). The reply said so in a note; a runner that reads only warnings saw a
 * clean success. The sentence, or null when the first key's easing does apply (departure reading, hold / step, or an
 * append, whose first new key may follow an existing one).
 */
export function firstKeyEasingNoEffect(keyframes: readonly Keyframe[], { append = false, easingAt, loop = false }: { append?: boolean; easingAt?: 'arrival' | 'departure'; loop?: boolean } = {}): string | null {
  if (append || keyframes.length < 2) return null;
  // EASELAST170, the mirror: read as DEPARTURE, an easing shapes the move leaving its key, and nothing leaves the
  // last one. It drew linear with no word. A looping track is left alone: its last key may lead back to the first.
  if (easingAt === 'departure') {
    if (loop) return null;
    const last = [...keyframes].sort((a, b) => a.time - b.time).pop() as { easing?: unknown } | undefined;
    const le = last?.easing;
    if (le === undefined || le === null || le === 'linear' || le === 'hold' || le === 'step') return null;
    const lname = JSON.stringify(le);
    return `easing ${lname} is on the last keyframe, where it has no effect with easingAt: 'departure': there an easing shapes the move LEAVING its key, and nothing leaves the last one (unless the track loops back to its first key). Put it on the keyframe the move starts from.`;
  }
  const first = [...keyframes].sort((a, b) => a.time - b.time)[0] as { easing?: unknown } | undefined;
  const e = first?.easing;
  if (e === undefined || e === null || e === 'linear' || e === 'hold' || e === 'step') return null;
  const name = typeof e === 'string' ? `'${e}'` : JSON.stringify(e);
  return `easing ${name} is on the first keyframe, where it has no effect by default: easing shapes the segment ARRIVING at a keyframe. Put it on the keyframe you are moving to, or pass easingAt: 'departure' to read every easing as the move LEAVING its key (current studio).`;
}

function keyframeResultNotes(keyframes: readonly Keyframe[], { append = false, easingAt, itemExpr }: { append?: boolean; easingAt?: 'arrival' | 'departure'; itemExpr?: string } = {}): string {
  // A KEY THAT LEAVES A PROPERTY OUT (round 9 HH, engine 2.30): the engine
  // treats the gap as a break in that property's track rather than holding or
  // interpolating across it, silently. Named here — which keys lack which
  // properties — with the fix a caller can make now: give every key the full set.
  const propSets = keyframes.map((k) => Object.keys((k as { properties?: object }).properties ?? {}));
  const allProps = [...new Set(propSets.flat())];
  const gaps = keyframes
    .map((k, i) => ({ time: k.time, missing: allProps.filter((p) => !propSets[i].includes(p)) }))
    .filter((g) => g.missing.length);
  // With append the gaps that matter are the MERGED track's (an earlier key
  // with no scale beside a new key with one), so that check runs in the page
  // on the result instead (below).
  const gapNote = !append && gaps.length && keyframes.length > 1
    ? `, propertyGaps: ${JSON.stringify(gaps.slice(0, 10))}, gapWarning: ${JSON.stringify(`${gaps.length} keyframe(s) leave out a property other keys animate (${[...new Set(gaps.flatMap((g) => g.missing))].join(', ')}). The engine can break that property's track at such a key; repeat the value on every key — hold it by repeating the previous value.`)}`
    : '';
  // SIZEKEY-PAIR (mcp-cloud #28): on a studio before FxTool #262, x (or
  // position) keyed beside fontSize on one text item drifted in an export: the
  // size was applied after the position, and a text resizes around its anchor.
  // Said there, with the two ways that hold; a current studio is quiet.
  const sizekeyPairNote = (allProps.includes('x') || allProps.includes('position')) && allProps.includes('fontSize')
    // A studio that writes text size before position (FxTool #262, which also brought _applyScaleParams) holds x.
    ? `, ...(typeof app._applyScaleParams !== 'function' ? { sizekeyPairWarning: ${JSON.stringify('x (or position) and fontSize keyed on the same text item drift off the keyed position in an export on this studio (SIZEKEY-PAIR). Animate scaleX / scaleY instead of fontSize, or move a group that holds the text; or update the studio.')} } : {})`
    : '';
  const firstEase = firstKeyEasingNoEffect(keyframes, { append, easingAt });
  const easingNote = firstEase ? `, note: ${JSON.stringify(firstEase)}` : '';
  // HOLD BEFORE THE FIRST KEY (FONTSZFS40 … IMGSCALE170). The studio draws the first key's values from the start of
  // the timeline, whatever the item was created with, so a track that begins later than 0 cannot stage an entrance
  // pose unless that is said. An appended tail continues a track that already starts earlier.
  const firstKey = keyframes.length ? keyframes.reduce((a, k) => (k.time < a.time ? k : a)) : null;
  const firstProps = firstKey ? Object.keys((firstKey as { properties?: object }).properties ?? {}) : [];
  // Only for what really changes: a first key that repeats the created values is the ordinary hold-then-move, and
  // saying "not the ones it was created with" there would be false. The studio keeps the pre-track state on the item
  // (data.originalKeyframeState); a property it cannot be compared on (a colour, a position object) is still named.
  const firstKeyHead = firstKey ? `the first key is at time ${firstKey.time}: until then the item is drawn with that key's ` : '';
  const firstKeyTail = ', not the value it was created with. To hold the created look first, add a key at time 0 with the created values, and a second one where the move should begin.';
  const firstKeyNote = firstKey && firstKey.time > 0 && !append && firstProps.length
    ? (itemExpr
      ? `, ...((function() { const fk = ${JSON.stringify((firstKey as { properties?: object }).properties ?? {})}; const it = app.getItemById ? app.getItemById(${itemExpr}) : null; const o = it && it.data && it.data.originalKeyframeState; const cur = o ? { x: o.position && o.position.x, y: o.position && o.position.y, opacity: o.opacity, rotation: o.rotation, scale: o.scaling && o.scaling.x, scaleX: o.scaling && o.scaling.x, scaleY: o.scaling && o.scaling.y, fontSize: o.paint && o.paint.fontSize } : {}; const diff = Object.keys(fk).filter(function(k) { return !(typeof cur[k] === 'number' && typeof fk[k] === 'number' && Math.abs(cur[k] - fk[k]) < 1e-6); }); return diff.length ? { firstKeyWarning: ${JSON.stringify(firstKeyHead)} + diff.join(', ') + ${JSON.stringify(firstKeyTail)} } : {}; })())`
      : `, firstKeyWarning: ${JSON.stringify(firstKeyHead + firstProps.join(', ') + firstKeyTail)}`)
    : '';
  // A WRAP IS COMPUTED ONCE (FITREFLOW40, TXTFLOW170): the studio does not re-break lines as a keyed size changes.
  const reflowNote = itemExpr && allProps.includes('fontSize')
    ? `, ...((function() { const w = app.getItemById ? app.getItemById(${itemExpr}) : null; return w && w.data && typeof w.data.wrapWidth === 'number' ? { reflowWarning: 'this text is wrapped to ' + w.data.wrapWidth + ' px, and the wrap does not follow a keyed fontSize: the line breaks stay as they were made, so the block grows or shrinks past that width as the size changes. For a size change that keeps the wrap, key scale; or re-wrap at the final size with pinepaper_modify_item.' } : {}; })())`
    : '';
  return `${easingNote}${sizekeyPairNote}${gapNote}${firstKeyNote}${reflowNote}`;
}

/**
 * KEYS THE STUDIO STORES AND DOES NOT DRAW, IN ITS OWN WORDS (FILTKEY35, STROKEPOSKEY37). A current studio's addAnimation
 * names them on its receipt (keyframe_property_not_animated, FxTool #400): a keyed paletteMap amount, which no list here
 * caught, among them. Read right after the write, into the reply as notAnimated / notAnimatedWarning.
 */
function deadKeysJs(name: string): string {
  return `const ${name} = (function () { try {
    const __r = app.lastReceipt; const __ws = __r && Array.isArray(__r.warnings) ? __r.warnings : [];
    const __d = __ws.filter(function (w) { return w && w.code === 'keyframe_property_not_animated'; });
    return __d.length ? { notAnimated: __d.reduce(function (a, w) { return a.concat(w.properties || []); }, []), notAnimatedWarning: __d.map(function (w) { return w.message; }).join(' ') } : null;
  } catch (_) { return null; } })();`;
}

/**
 * READ BACK THE KEY TIMES (LONGKEY36). A studio that rescales keyframe times (one that reads any time over 100 as
 * milliseconds, whatever timeUnits says) stored a 120 s track as 0.12 s, and the export froze at its end state from
 * the first half second while every reply said success. After the write, each asked time must be on the stored
 * track. If it is not: a track that spans 100 s or less is rewritten from 0 with its first key as the clip's
 * timeOffset (which the studio keeps), so it plays at the asked times; otherwise the earlier track is put back and
 * the call fails with the times asked and stored. A studio that keeps the times passes on the first read.
 *
 * `before` goes just before the addAnimation call, `after` just after it (it may `return` a failure), and `field`
 * is spread into the success reply.
 */
function keyTimeGuard(a: {
  target: string; item: string; keyframes: Keyframe[]; timeUnits?: 'seconds' | 'ms'; append: boolean;
  timeOffsetGiven: boolean; loop: unknown; opts: Record<string, unknown>; duration: unknown;
}): { before: string; after: string; field: string } {
  const scale = a.timeUnits === 'ms' ? 0.001 : 1;
  const asked = a.keyframes.map((k) => (Number(k.time) || 0) * scale).sort((x, y) => x - y);
  const first = asked.length ? asked[0] : 0;
  const end = asked.length ? asked[asked.length - 1] : 0;
  const canShift = !a.append && !a.timeOffsetGiven && first > 0 && end - first <= 100;
  const shiftedKfs = canShift ? normalizeKeyframePositions(a.keyframes.map((k) => ({ ...k, time: (Number(k.time) || 0) * scale - first })) as Keyframe[]) : [];
  const shiftedOpts = canShift ? { ...a.opts, timeUnits: 'seconds', timeOffset: first, duration: Math.max(end - first, (Number(a.duration) || 0) * scale - first) } : {};
  const advice = end - first > 100
    ? 'This studio cannot hold a keyframe track whose keys span more than 100 s. Split the motion: key the first part on this item and the rest on a copy that starts later (timeOffset), or keep each track within 100 s.'
    : a.append
      ? 'This studio cannot hold a key past 100 s in a merged track. Key the late part on its own track with timeOffset instead of appending.'
      : 'Keep each track within 100 s, or start it later with timeOffset.';
  const it = a.item;
  const before = `
  // The whole earlier track, so a write the studio got wrong can be undone.
  const __prevKfs = (${it} && ${it}.data && Array.isArray(${it}.data.keyframes)) ? ${it}.data.keyframes.map(function(k) { return Object.assign({}, k, { properties: Object.assign({}, k && k.properties) }); }) : [];`;
  const after = `
  const __asked = ${JSON.stringify(asked)};
  const __storedTimes = function() { return (${it} && ${it}.data && Array.isArray(${it}.data.keyframes)) ? ${it}.data.keyframes.map(function(k) { return k && k.time; }) : []; };
  const __landed = function(shift) { const st = __storedTimes(); return __asked.every(function(t) { return st.some(function(x) { return Math.abs(x + shift - t) < 1e-6; }); }); };
  let __shifted = null;
  // Only a track the studio wrote and this can read is checked; one stored elsewhere is not judged.
  if (${it} && __storedTimes().length && !__landed(0)) {
    const __wrong = __storedTimes();
    ${canShift ? `app.addAnimation(${a.target}, ${JSON.stringify(shiftedKfs)}, ${JSON.stringify(shiftedOpts)});
    if (__landed(${first}) && Math.abs((Number(${it}.data.timeOffset) || 0) - ${first}) < 1e-6) {
      __shifted = { by: ${first}, note: 'this studio cannot hold a key past 100 s in one track, so the keys were written from 0 and the track starts at ${first} s (timeOffset). It plays at the times asked.' };
    } else ` : ''}{
      if (__prevKfs.length) app.addAnimation(${a.target}, __prevKfs, { timeUnits: 'seconds', loop: ${a.loop === true} });
      else if (typeof app.clearKeyframes === 'function') app.clearKeyframes(${it});
      return { success: false, itemId: ${a.target}, code: 'keyframe_times_not_kept',
        error: 'the studio did not keep the key times: asked ' + __asked[0] + '..' + __asked[__asked.length - 1] + ' s, it stored ' + __wrong.slice(0, 3).join(', ') + (__wrong.length > 3 ? ', ...' : '') + ' s. ' + ${JSON.stringify(advice)} + (__prevKfs.length ? ' The earlier track was put back.' : ' The track was removed.'),
        askedTimes: __asked.slice(0, 20), storedTimes: __wrong.slice(0, 20) };
    }
  }`;
  return { before, after, field: ', ...(__shifted ? { shifted: __shifted } : {})' };
}

function generateKeyframeAnimateCode(
  itemId: string,
  keyframes: Keyframe[],
  duration?: number,
  loop: boolean = false,
  timeOffset?: number,
  clipInPoint?: number,
  clipOutPoint?: number,
  timeUnits?: 'seconds' | 'ms',
  append = false,
  easingAt?: 'arrival' | 'departure'
): string {
  const ID = jsLiteral(itemId); // caller text: a quoted literal, never spliced raw
  const keyframesJson = JSON.stringify(normalizeKeyframePositions(keyframes), null, 2);
  const calculatedDuration = duration || Math.max(...keyframes.map(k => k.time));

  const opts: Record<string, unknown> = { duration: calculatedDuration, loop };
  if (timeOffset !== undefined) opts.timeOffset = timeOffset;
  if (clipInPoint !== undefined) opts.clipInPoint = clipInPoint;
  if (clipOutPoint !== undefined) opts.clipOutPoint = clipOutPoint;
  // TIMES ARE SECONDS UNLESS THE CALLER SAYS ms. Left unset, the studio guesses (TimeUnits.js): any time over 100
  // made it read EVERY time as milliseconds, so a 120 s track ran in 0.12 s and the export showed its end state from
  // the first half second, reported as a success (GRIEF). The tool documents seconds, so the server says seconds.
  opts.timeUnits = timeUnits ?? 'seconds';
  // addAnimation SETS the item's track; mode 'merge' adds to it (FxTool
  // 2475333b). An engine without merge ignores the option and replaces.
  if (append) opts.mode = 'merge';
  // EASEPLACE (queue item 5): which side of a key its easing shapes. The
  // current studio reads (and removes) the option; an older one leaves it on
  // the options object, which is how the result can say it was not applied.
  if (easingAt !== undefined) opts.easingAt = easingAt;

  // A FADE ON AN AUDIO ITEM WAS ACCEPTED AND NEVER HEARD. addAnimation keyframes
  // the audio item's sentinel, and the mix reads one static audioGain per clip,
  // so {audioGain: 0→1} answered success, duration 15, and exported at a flat
  // level (measured). Refused by name, before anything is added, and only for
  // audio items — a `volume` key on a shape is some other thing.
  const levelKeys = [...new Set(keyframes.flatMap((k) => Object.keys((k as { properties?: object }).properties ?? {})))]
    .filter((k) => k === 'audioGain' || k === 'volume' || k === 'gain');
  // UNLESS THE STUDIO ANIMATES IT. From FxTool fcec0194 keyed gain / volume
  // are real — fades and ducks bake into the export at the measured level —
  // and listAnimatableProperties lists them with appliesTo 'audio'. That list
  // is the feature check: a key it names for audio passes through, anything
  // else on an audio item is still refused (prod, until that build ships).
  const audioLevelGuard = levelKeys.length === 0 ? '' : `
  const __ae = app.itemRegistry && app.itemRegistry.get(_targetId);
  let __audioKeyed = [];
  try {
    const __l = typeof app.listAnimatableProperties === 'function' ? app.listAnimatableProperties() : null;
    __audioKeyed = ((__l && __l.properties) || []).filter(function(p) { return p && p.appliesTo === 'audio'; }).map(function(p) { return p.name; });
  } catch (_) { /* treat as unsupported */ }
  const __unsupported = ${JSON.stringify(levelKeys)}.filter(function(k) { return __audioKeyed.indexOf(k) === -1; });
  if (__ae && __ae.type === 'audio' && __unsupported.length) {
    return { success: false, itemId: _targetId, error: __unsupported.join(', ') + ' cannot be keyframed on an audio item in this studio: it mixes each audio clip at one fixed level, so a fade would be accepted and not heard. Nothing was added. '
      + (__audioKeyed.length ? 'Keyable on audio here: ' + __audioKeyed.join(', ') + '. ' : '')
      + 'Set a static level with pinepaper_modify_item {audioGain: 0..1}.' };
  }`;

  // Easing is read from the DESTINATION keyframe, so easing on the first one
  // never applies — a Ken Burns eased only there rendered linear. Said in the
  // result rather than silently moved: moving it would change what the other
  // keys the caller wrote mean.
  const __notes = keyframeResultNotes(keyframes, { append, easingAt, itemExpr: ID });
  const textKeysJs = unanimatedTextKeysJs(keyframes.flatMap((k) => Object.keys((k as { properties?: object }).properties ?? {})));
  const textKeyCheck = textKeysJs ? `
  const __ignored = ${textKeysJs};
  if (__ignored.length) __warn.push(__ignored.join(', ') + ${UNANIMATED_TEXT_KEYS_SENTENCE});` : '';
  const filterKeyCheck = `
  const __filterIgnored = ${unanimatedFilterKeysJs(keyframes.flatMap((k) => Object.keys((k as { properties?: object }).properties ?? {})))};
  if (__filterIgnored.length) __warn.push(__filterIgnored.join(', ') + ${UNANIMATED_FILTER_KEYS_SENTENCE});`;
  const __firstEase = firstKeyEasingNoEffect(keyframes, { append, easingAt, loop });
  const firstEaseWarn = __firstEase ? `
  __warn.push(${JSON.stringify(__firstEase)});` : '';
  const easingAtCheck = easingAt !== undefined ? `
  if (__opts && Object.prototype.hasOwnProperty.call(__opts, 'easingAt')) __warn.push('easingAt ' + ${JSON.stringify(JSON.stringify(easingAt))} + ' was not applied: this studio predates it, so every easing was read as the move ARRIVING at its key. Put each easing on the key the move goes to instead.');` : '';
  const runtimeWarning = `, ...(${textKeysJs ? '__ignored.length || ' : ''}__filterIgnored.length ? { ignoredProperties: ${textKeysJs ? '__ignored.concat(__filterIgnored)' : '__filterIgnored'} } : {}), ...(__warn.length ? { warning: __warn.join(' ') } : {})`;

  // Said where the old guess would have read this track differently: a time over 100 with no unit given.
  const __lastTime = Math.max(0, ...keyframes.map((k) => Number(k.time) || 0), Number(duration) || 0);
  const unitsNote = timeUnits === undefined && __lastTime > 100
    ? `\n  __warn.push(${JSON.stringify(`times are read as seconds: the track ends at ${__lastTime} s (${(__lastTime / 60).toFixed(1)} min). If you meant milliseconds, pass timeUnits: 'ms'.`)});`
    : '';
  const addAnimTarget = itemId.startsWith('$') ? '_targetId' : `${ID}`;
  const guard = keyTimeGuard({ target: addAnimTarget, item: '__ki', keyframes, timeUnits, append, timeOffsetGiven: timeOffset !== undefined, loop, opts, duration: calculatedDuration });

  return `
// Apply keyframe animation to ${ID}
(function() {
  ${requireItem(itemId, 'the animation')}${audioLevelGuard}
  // The track as it was, so the result can say what happened to it: merged
  // (every earlier key still there) or replaced. That is the evidence of
  // merge support — an older engine takes the option and replaces anyway.
  const __ki = _target && (_target.item || _target);
  const __prev = (__ki && __ki.data && Array.isArray(__ki.data.keyframes)) ? __ki.data.keyframes.map(function(k) { return k && k.time; }) : [];
  // SQUASH35: a merge whose new key lands on an existing key's time takes the new key's easing, in silence. The
  // earlier keys' easings, by time, so a collision that changed one can be named.
  const __prevEase = (__ki && __ki.data && Array.isArray(__ki.data.keyframes)) ? __ki.data.keyframes.map(function(k) { return [k && k.time, (k && k.easing) || 'linear']; }) : [];
  const __opts = ${JSON.stringify(opts)};
${guard.before}
  // A ROTATION TRACK ON A HORIZONTALLY FLIPPED ITEM (FLIPKEY0). The studio stores that flip as a vertical mirror plus
  // a half turn, and a rotation key replaces rotation outright, so a key at 0 drew the item flipped vertically.
  // Read before the keys are added. A vertical flip is stored with no rotation and is not affected.
  const __flipRot = ${keyframes.some((k) => k && k.properties && Object.prototype.hasOwnProperty.call(k.properties, 'rotation')) ? `(function() {
    try {
      if (!__ki || !__ki.scaling || !(__ki.scaling.x * __ki.scaling.y < 0)) return null;
      const rot = typeof app.authoredRotation === 'function' ? app.authoredRotation(__ki) : (((__ki.data && __ki.data._bakedRotation) || 0) + (__ki.rotation || 0));
      const turn = ((rot % 360) + 360) % 360;
      return Math.abs(turn - 180) < 1 ? Math.round(rot * 1000) / 1000 : null;
    } catch (_) { return null; }
  })()` : 'null'};
  app.addAnimation(${addAnimTarget}, ${keyframesJson}, __opts);
  const __warn = [];${unitsNote}
  if (__flipRot !== null) __warn.push('this item is flipped horizontally, which the studio stores as a vertical mirror plus a rotation of ' + __flipRot + ' degrees. A rotation key replaces that rotation outright, so where a key is 0 the item is drawn flipped vertically, not horizontally. Add ' + __flipRot + ' to every rotation key (start the track at ' + __flipRot + ', not 0), or animate scale instead, which keeps the flip.');
${guard.after}
  ${deadKeysJs('__deadKeys')}${easingAtCheck}${firstEaseWarn}${textKeyCheck}${filterKeyCheck}
  const __now = (__ki && __ki.data && Array.isArray(__ki.data.keyframes)) ? __ki.data.keyframes.map(function(k) { return k && k.time; }) : [];
  const __kept = __prev.every(function(t) { return __now.indexOf(t) >= 0; });${append ? `
  // Property gaps across the merged track (the same check a single call makes
  // on its own keys at generation time).
  const __all = (__ki && __ki.data && Array.isArray(__ki.data.keyframes)) ? __ki.data.keyframes : [];
  const __props = __all.reduce(function(acc, k) { Object.keys((k && k.properties) || {}).forEach(function(p) { if (acc.indexOf(p) < 0) acc.push(p); }); return acc; }, []);
  const __collide = __prevEase.map(function(pe) {
    const k = __all.find(function(n) { return n && n.time === pe[0]; });
    const ne = k ? (k.easing || 'linear') : null;
    return (ne && ne !== pe[1]) ? { time: pe[0], was: pe[1], now: ne } : null;
  }).filter(Boolean);
  if (__collide.length) __warn.push('append: ' + __collide.length + ' new key(s) landed on the time of an existing key and replaced its easing (' + __collide.slice(0, 5).map(function(c) { return 't=' + c.time + ' ' + c.was + ' -> ' + c.now; }).join(', ') + '). Pass the easing you want on the colliding key, or move the new key off that time.');
  const __gaps = __all.length > 1 ? __all.map(function(k) { const have = Object.keys((k && k.properties) || {}); return { time: k && k.time, missing: __props.filter(function(p) { return have.indexOf(p) < 0; }) }; }).filter(function(g) { return g.missing.length; }) : [];` : ''}
  const __track = !__prev.length ? null
    : ${append ? `(__kept
      ? { appended: true, previousKeys: __prev.length, keys: __now.length }
      : { appended: false, replaced: true, previousKeys: __prev.length, warning: 'append was asked for, but this studio replaced the existing track (' + __prev.length + ' key(s)) instead of adding to it: it has no merge mode. Put every key in one keyframe_animate call.' })`
    : `{ replaced: true, previousKeys: __prev.length, note: 'the item already had a keyframe track (' + __prev.length + ' key(s)); this call replaced it. To add keys to it instead, pass append: true.' }`};
  return { success: true, itemId: ${addAnimTarget}, duration: ${calculatedDuration}, loop: ${loop}${append ? ', append: true' : ''}${guard.field}, ...(__track ? { track: __track } : {})${append ? `, ...(__gaps.length ? { propertyGaps: __gaps.slice(0, 10), gapWarning: __gaps.length + ' key(s) of the merged track leave out a property other keys animate (' + __gaps.reduce(function(a, g) { g.missing.forEach(function(p) { if (a.indexOf(p) < 0) a.push(p); }); return a; }, []).join(', ') + '). The engine can break that property at such a key; give each key the full set — hold a value by repeating it.' } : {})` : ''}${timeOffset !== undefined ? `, timeOffset: ${timeOffset}` : ''}${clipInPoint !== undefined ? `, clipInPoint: ${clipInPoint}` : ''}${clipOutPoint !== undefined ? `, clipOutPoint: ${clipOutPoint}` : ''}${__notes}${runtimeWarning}, ...(__deadKeys || {}) };
})();
`.trim();
}

/**
 * Template for executing generators
 */
function generateImportMotionCaptureCode(
  bvh: string,
  mode: 'import' | 'retarget',
  skeletonId?: string,
  opts: Record<string, unknown> = {}
): string {
  // Both FxTool entry points are async and return {ok, ...} rather than throwing, so the failure
  // path is a value the model can read (unmatchedSource/unmatchedTarget tell it exactly which bone
  // names to put in boneMap) instead of an opaque exception.
  const bvhLiteral = JSON.stringify(bvh);
  const optsLiteral = JSON.stringify(opts);
  if (mode === 'retarget') {
    return `
// Retarget a BVH clip onto an existing rig — proportions from the rig, motion from the capture
(async function() {
  const res = await app.retargetBVH(${bvhLiteral}, ${JSON.stringify(skeletonId ?? '')}, ${optsLiteral});
  if (!res || res.ok === false) {
    return { success: false, error: (res && res.error) || 'retarget failed',
             unmatchedSource: res && res.unmatchedSource, unmatchedTarget: res && res.unmatchedTarget };
  }
  return { success: true, skeletonId: res.skeletonId, matched: res.matched,
           unmatchedSource: res.unmatchedSource, unmatchedTarget: res.unmatchedTarget };
})()`;
  }
  return `
// Import a BVH clip as a NEW skeleton
(async function() {
  const res = await app.importBVH(${bvhLiteral}, ${optsLiteral});
  if (!res || res.ok === false) {
    return { success: false, error: (res && res.error) || 'import failed' };
  }
  return { success: true, skeletonId: res.skeletonId, bones: res.bones, poses: res.poses,
           duration: res.duration };
})()`;
}

function generateExecuteGeneratorCode(
  generatorName: GeneratorName,
  params: Record<string, unknown>,
  region?: GeneratorRegion
): string {
  const where = !region ? '' : region.width !== undefined
    ? ` in region ${region.width}×${region.height} @ (${region.x},${region.y})`
    : ` in the shape of ${(region.shape as { itemId: string }).itemId}`;
  return `
// Execute ${oneLine(generatorName)} generator${oneLine(where)}
(async function() {${emitGeneratorRun(generatorName, JSON.stringify(params, null, 2), region)}
})();
`.trim();
}

/**
 * Run a generator, optionally into a region, and return its result. Shared by
 * execute_generator and the batch op. FxTool signature:
 * app.executeGenerator(name, params, options), region in options (c81781c).
 *
 * A SHAPED REGION (c68524a2) falls back to a plain rectangle with only a
 * console.warn — for a missing item, or one that is not a path — and an older
 * engine drops the shape without a word (and, given only {itemId}, has no box
 * at all and draws full-canvas). So the item is checked first and refused by
 * name, and the result says whether this studio clips to shapes.
 */
/** Relations the studio declares ONCE over a set (multiInstance: false in js/relations/collection.js). */
export const COLLECTION_RELATIONS: ReadonlySet<string> = new Set(['phase_wave', 'ring_forming', 'flock']);

/**
 * The part of an export region that is rendered: the region itself, or, when
 * outputWidth / outputHeight have another aspect, the largest box of that aspect
 * centred in it (a cover crop). Never larger than the region.
 */
export function regionCoverCrop(r: { x: number; y: number; width: number; height: number; outputWidth?: number; outputHeight?: number }):
  { x: number; y: number; width: number; height: number; cropped: boolean } {
  const outW = r.outputWidth ?? Math.round(r.width);
  const outH = r.outputHeight ?? Math.round(r.height);
  const want = outW / outH, have = r.width / r.height;
  // Under half a source pixel of difference on either side is the same box.
  if (!(outW > 0 && outH > 0) || Math.abs(r.width - r.height * want) < 0.5 && Math.abs(r.height - r.width / want) < 0.5) {
    return { x: r.x, y: r.y, width: r.width, height: r.height, cropped: false };
  }
  const round = (v: number) => Math.round(v * 1000) / 1000;
  if (want > have) {
    const h = r.width / want;
    return { x: r.x, y: round(r.y + (r.height - h) / 2), width: r.width, height: round(h), cropped: true };
  }
  const w = r.height * want;
  return { x: round(r.x + (r.width - w) / 2), y: r.y, width: round(w), height: r.height, cropped: true };
}

function emitGeneratorRun(generatorName: string, paramsJson: string, region?: GeneratorRegion): string {
  const options = JSON.stringify(region ? { region } : {});
  const itemId = region && typeof region.shape === 'object' ? region.shape.itemId : null;
  const shaped = !!region && region.shape !== undefined && region.shape !== 'rect';
  return `${itemId ? `
  {
    const __se = app.itemRegistry && app.itemRegistry.get(${JSON.stringify(itemId)});
    const __si = __se && __se.item;
    if (!__si) return { success: false, error: ${JSON.stringify(`region.shape names no item "${itemId}" — nothing was drawn. List items with pinepaper_get_items.`)} };
    if (__si.className !== 'Path' && __si.className !== 'CompoundPath') return { success: false, error: ${JSON.stringify(`region.shape item "${itemId}" is a `)} + __si.className + ', and a clip needs a path (a shape, not text, a group or an image) — nothing was drawn.' };
  }` : ''}
  // FOREGROUND GENERATORS DEFAULT TO EDITABLE PARTS (owner, 2026-11-14). The studio files ui, infographics and
  // captions generators as foreground; with interactive on, each part (a bubble, a button, a label) is its own item,
  // which is what a phone frame or a chat thread is for, and what pinepaper_group ungroup releases. The studio's
  // own default is false for every generator, so unless the caller says, a foreground one runs with true.
  const __gp = ${paramsJson};
  let __interactiveDefault = false;
  if (__gp && __gp.interactive === undefined && app.generatorRegistry && app.generatorRegistry.get) {
    const __gd = app.generatorRegistry.get(${jsLiteral(generatorName)});
    const __gc = __gd && __gd.category;
    if (__gc === 'ui' || __gc === 'infographics' || __gc === 'captions') { __gp.interactive = true; __interactiveDefault = true; }
  }
  // THE STUDIO'S OWN LIST DECIDES. This server's names come from the engine's source and can be ahead of the build a
  // studio serves; the studio answered success for a name it did not have and drew nothing. A studio that cannot say
  // what it has (no list, an empty one, or one still loading) is not second-guessed, and a custom generator defined
  // as an app method (the draw contract: no registration) is not in any list and still runs.
  if (typeof app.listGenerators === 'function') {
    const __gl = await app.listGenerators();
    const __gn = Array.isArray(__gl) && __gl.pending !== true ? __gl.map(function(g) { return typeof g === 'string' ? g : g && g.name; }).filter(Boolean) : [];
    if (__gn.length && __gn.indexOf(${jsLiteral(generatorName)}) === -1 && typeof app[${jsLiteral(generatorName)}] !== 'function') {
      return { success: false, error: 'this studio has no generator ' + ${jsLiteral(JSON.stringify(generatorName))} + ', so nothing was drawn. ${(ENGINE_GENERATOR_NAMES as readonly string[]).includes(generatorName) ? 'It is in the list this server ships, which can be newer than the studio that is running.' : 'It is not a built-in name, and no app method of that name is defined: a custom generator has to be defined on app before it is run.'} pinepaper_list_generators shows the ' + __gn.length + ' this studio has.' };
    }
  }
  await app.executeGenerator(${jsLiteral(generatorName)}, __gp, ${options});${shaped ? `
  const __shapes = !!(app.generatorRegistry && typeof app.generatorRegistry._regionClipPath === 'function');` : ''}
  return { success: true, generator: ${jsLiteral(generatorName)}, ...(__interactiveDefault ? { interactive: true, interactiveNote: 'a foreground generator: its parts are editable items (interactive: true by default for ui, infographics and captions generators). Pass params.interactive: false for one flattened composition.' } : {})${region ? `, region: ${JSON.stringify(region)}` : ''}${shaped ? `, ...(__shapes ? {} : { regionShapeApplied: false, warning: ${JSON.stringify(`this studio does not clip generator regions to a shape, so ${typeof region!.shape === 'object' ? 'the region had no box and the generator drew across the whole canvas' : `the ${region!.shape} was drawn as a rectangle`}. It needs an engine with region shapes.`)} })` : ''} };`;
}

/**
 * Template for applying effects
 */
function generateApplyEffectCode(
  itemId: string,
  effectType: string,
  params: Record<string, unknown>
): string {
  const ID = jsLiteral(itemId); // caller text: a quoted literal, never spliced raw
  return `
// Apply ${oneLine(effectType)} effect to ${ID}
const item = app.getItemById(${ID});
if (!item) {
  throw new Error('Item not found: ' + ${ID});
}
app.applyEffect(item, ${jsLiteral(effectType)}, ${JSON.stringify(params, null, 2)});

({ success: true, itemId: ${ID}, effectType: ${jsLiteral(effectType)} });
`.trim();
}

/**
 * Template for getting items
 */
/**
 * radiusX / radiusY REACH NOTHING.
 *
 * The engine's create() feeds a shape's config from width, height and radius.
 * radiusX and radiusY are not among them, so an ellipse asked for
 * `{radiusX: 250, radiusY: 72}` was built at the DEFAULT 100x60 and reported
 * success — measured from production as "about 90x50". This package documented
 * that exact pair as the ellipse's properties and used it in two worked
 * examples, so a model following the guide got the wrong size every time and
 * nothing anywhere said why.
 *
 * Mapped rather than merely re-documented: the radii are the natural way to
 * describe an ellipse, the conversion is unambiguous (a radius is half its
 * axis), and a caller who already wrote radiusX should not have to rewrite it.
 * An explicit width/height wins, so nothing that works today changes.
 *
 * A COMPATIBILITY SHIM WITH A REMOVAL CONDITION. FxTool aaaf98ae aliases the
 * same pair in the engine's shared param normaliser, which is the better place
 * — it fixes every door at once, not just this one. This stays until that
 * reaches the studios this package is pointed at, which is not the same moment
 * it reaches origin/main: mcp-server ships independently and drives whatever
 * studio it is given. The two cannot fight, because this deletes radiusX
 * before the call, so the engine's alias never sees it.
 *
 * Delete this when a studio without aaaf98ae is no longer worth supporting.
 */
function withRadiusAxes(props: Record<string, unknown>): Record<string, unknown> {
  const { radiusX, radiusY, ...rest } = props;
  if (radiusX === undefined && radiusY === undefined) return props;
  const out: Record<string, unknown> = { ...rest };
  if (typeof radiusX === 'number' && out.width === undefined) out.width = radiusX * 2;
  if (typeof radiusY === 'number' && out.height === undefined) out.height = radiusY * 2;
  return out;
}

/**
 * One get_items entry. What create applied is read back here, so an agent can check it: the name a patch addresses
 * the item by, and scale, rotation and opacity when they are not the default (CROWSCALE30: a create-time scale
 * rendered exactly and get_items did not show it; PATCHIMG29: an import's name was not shown either). Defaults are
 * left out, so a plain item's entry stays as small as before.
 */
const GET_ITEMS_ENTRY_JS = `entry => {
  const it = entry.item || {};
  const out = {
    id: entry.id || entry.itemId,
    type: entry.type,
    position: it.position ? { x: it.position.x, y: it.position.y } : null,
    hasAnimation: !!((it.data?.animationType && it.data.animationType !== 'none') || (Array.isArray(it.data?.keyframes) && it.data.keyframes.length > 0)),
    relations: app.getRelations(entry.id || entry.itemId).map(r => r.relation || r.type)
  };
  const name = it.name || entry.name || (it.data && it.data.name);
  if (name) out.name = name;
  const r2 = (v) => Math.round(v * 1000) / 1000;
  // An image always says its scale and drawn size, and so does anything with a keyed scale: left out at 1, the field
  // vanished from a masked import (a group at scaling 1) and from an import whose scale track sat at 1 when read
  // (NATIVEMASK170, IMGSCALE170), which read as "no scale" rather than "scale 1".
  const isImage = entry.type === 'image' || it.className === 'Raster' || !!(it.data && it.data.masked);
  const scaleKeyed = Array.isArray(it.data?.keyframes) && it.data.keyframes.some(k => k && k.properties && ('scale' in k.properties || 'scaleX' in k.properties || 'scaleY' in k.properties));
  if (it.scaling && (isImage || scaleKeyed || Math.abs(it.scaling.x - 1) > 1e-6 || Math.abs(it.scaling.y - 1) > 1e-6)) out.scale = { x: r2(it.scaling.x), y: r2(it.scaling.y) };
  if (isImage && it.bounds) out.size = { width: r2(it.bounds.width), height: r2(it.bounds.height) };
  if (typeof it.rotation === 'number' && Math.abs(it.rotation) > 1e-6) out.rotation = r2(it.rotation);
  if (typeof it.opacity === 'number' && it.opacity !== 1) out.opacity = r2(it.opacity);
  // The mask an import was given (MASKMASK170: the import's reply said it and the list did not).
  if (it.data && it.data.masked && it.data.maskType) out.mask = it.data.maskType;
  // An animated image's playback as stored (IMAGESTART37: imageStart was nowhere to be read). Images only.
  if ((entry.type === 'image' || it.className === 'Raster') && typeof app.getImagePlayback === 'function') {
    try { const pb = app.getImagePlayback(it); if (pb) out.playback = pb; } catch (_) { /* a read never fails the list */ }
  }
  return out;
}`;

/**
 * THE SCENE AS A GRAPH, IN ONE CALL (get_items graph: true). The plain list says an item has an animation and names
 * its relation types; reading the tracks and the edges took a call per item (query_relations) or none at all
 * (keyframes were not readable through any tool). With graph, each item carries its keyframe track and its outgoing
 * edges with their targets and public params, and the reply carries the declared patterns. Everything is read from
 * where the studio stores it; nothing is recomputed.
 */
const GET_ITEMS_GRAPH_JS = `(out, entry) => {
  const it = entry.item || {};
  const id = entry.id || entry.itemId;
  const d = it.data || {};
  if (d.animationType && d.animationType !== 'none' && d.animationType !== 'keyframe') out.animation = { type: d.animationType, ...(typeof d.animationSpeed === 'number' ? { speed: d.animationSpeed } : {}), ...(typeof d.animationIntensity === 'number' ? { intensity: d.animationIntensity } : {}) };
  if (Array.isArray(d.keyframes) && d.keyframes.length) {
    out.keyframes = d.keyframes.map(k => ({ time: k.time, ...(k.easing && k.easing !== 'linear' ? { easing: k.easing } : {}), properties: k.properties || {} }));
    if (d.keyframeLoop) out.keyframesLoop = true;
  }
  out.edges = app.getRelations(id).map(r => ({ type: r.relation || r.type, to: r.target ?? r.targetId ?? null, params: ${RELATION_PUBLIC_PARAMS_JS}(r.params) }));
  delete out.relations;
  return out;
}`;

const GET_ITEMS_GRAPH_TAIL_JS = `
let patterns = [];
try { if (typeof app.listPatterns === 'function') patterns = JSON.parse(JSON.stringify(app.listPatterns() || [])); } catch (_) { patterns = []; }
const graph = { items: items.length, edges: items.reduce((n, i) => n + (i.edges ? i.edges.length : 0), 0), tracks: items.filter(i => i.keyframes).length, patterns: Array.isArray(patterns) ? patterns.length : 0 };
`;

function generateGetItemsCode(filter?: {
  type?: ItemType;
  source?: string;
  hasAnimation?: boolean;
  hasRelation?: boolean;
}, graph = false): string {
  const mapJs = graph ? `entry => (${GET_ITEMS_GRAPH_JS})((${GET_ITEMS_ENTRY_JS})(entry), entry)` : GET_ITEMS_ENTRY_JS;
  const tail = graph ? `${GET_ITEMS_GRAPH_TAIL_JS}\n({ items, count: items.length, patterns, graph });` : '({ items, count: items.length });';
  // A filter OBJECT is not the same as a filter. `{}` is already handled, but
  // so is `{ type: undefined }` and anything whose keys this function does not
  // recognise: those have a non-zero key count and contribute no conditions,
  // and the emitted `entries.filter(entry => )` is a SYNTAX ERROR rather than
  // a wrong answer — the whole call dies before it runs. Decide on the
  // conditions, not on the keys.
  const conditions: string[] = [];
  if (filter?.type) conditions.push(`entry.type === ${jsLiteral(filter.type)}`);
  if (filter?.source) conditions.push(`entry.source === ${jsLiteral(filter.source)}`);
  if (filter?.hasAnimation !== undefined) {
    // 'none' is what the engine stores on a still item, and !!'none' is true
    // (gate H5): animated means a real loop animation OR keyframes.
    conditions.push(`!!((entry.item.data?.animationType && entry.item.data.animationType !== 'none') || (Array.isArray(entry.item.data?.keyframes) && entry.item.data.keyframes.length > 0)) === ${filter.hasAnimation}`);
  }
  if (filter?.hasRelation !== undefined) {
    conditions.push(`(app.getRelations(entry.id || entry.itemId).length > 0) === ${filter.hasRelation}`);
  }

  if (conditions.length === 0) {
    return `
// Get all items
const entries = app.itemRegistry.getAll();
const items = entries.map(${mapJs});
${tail}
`.trim();
  }

  return `
// Get items with filter
const entries = app.itemRegistry.getAll();
const filtered = entries.filter(entry => ${conditions.join(' && ')});
const items = filtered.map(${mapJs});
${tail}
`.trim();
}

/**
 * Template for timeline control
 */
/** Options for the playback-rate and input-driven actions. */
export interface PlayTimelineExtra {
  rate?: number;
  progress?: number;
  scroll?: {
    elementId?: string;
    start?: string;
    end?: string;
    scrub?: number;
    range?: number[];
  };
}

// Where a scroll binding parks its unbind function. `bindTimelineToScroll`
// returns a FUNCTION, which cannot cross the tool boundary — so it lives on the
// page, where a later unbind_scroll call can still reach it.
const SCRUB_UNBIND_KEY = '__ppScrubUnbind';

function generatePlayTimelineCode(
  action: 'play' | 'pause' | 'stop' | 'seek' | 'set_time_scale' | 'get_time_scale'
  | 'get_progress' | 'set_progress' | 'bind_scroll' | 'unbind_scroll' | 'list_scrub_anchors',
  duration?: number,
  loop?: boolean,
  time?: number,
  deterministic?: boolean,
  extra?: PlayTimelineExtra
): string {
  const S = (v: unknown) => JSON.stringify(v);
  switch (action) {
    case 'set_time_scale': {
      // Deliberately not clamped: 0 freezes the clock without stopping, and a
      // negative rate runs the scene backwards.
      const rate = extra?.rate ?? 1;
      return `
// pp:TimeScale — the rate the scene clock runs at.
(function() {
  if (typeof app.setTimeScale !== 'function') {
    return { success: false, error: 'app.setTimeScale unavailable — update FxTool' };
  }
  // Changing the rate rebases the clock so the CURRENT position is preserved;
  // without that, doubling the rate mid-play jumps the playhead to twice its
  // elapsed time, which reads as a glitch rather than a speed change.
  const rate = app.setTimeScale(${S(rate)});
  // Export drives time itself, so a scene watched at 0.5x still exports its
  // real duration rather than a file twice as long.
  return { success: true, action: 'set_time_scale', rate, affectsExport: false };
})();
`.trim();
    }
    case 'get_time_scale':
      return `
(function() {
  if (typeof app.getTimeScale !== 'function') {
    return { success: false, error: 'app.getTimeScale unavailable — update FxTool' };
  }
  return { success: true, action: 'get_time_scale', rate: app.getTimeScale() };
})();
`.trim();
    case 'get_progress':
      return `
(function() {
  if (typeof app.getProgress !== 'function') {
    return { success: false, error: 'app.getProgress unavailable — update FxTool' };
  }
  return { success: true, action: 'get_progress', progress: app.getProgress() };
})();
`.trim();
    case 'set_progress':
      return `
// Seek by proportion rather than by seconds — the unit a scrubber has.
(function() {
  if (typeof app.setProgress !== 'function') {
    return { success: false, error: 'app.setProgress unavailable — update FxTool' };
  }
  const time = app.setProgress(${S(extra?.progress ?? 0)});
  return { success: true, action: 'set_progress', progress: ${S(extra?.progress ?? 0)}, time };
})();
`.trim();
    case 'list_scrub_anchors':
      return `
(function() {
  if (typeof app.listScrubAnchors !== 'function') {
    return { success: false, error: 'app.listScrubAnchors unavailable — update FxTool' };
  }
  const anchors = app.listScrubAnchors();
  return { success: true, action: 'list_scrub_anchors', count: anchors.length, anchors };
})();
`.trim();
    case 'bind_scroll': {
      const scroll = extra?.scroll || {};
      return `
// pp:InputDrivenPlayback — drive the timeline from scroll instead of a clock.
(function() {
  if (typeof app.bindTimelineToScroll !== 'function') {
    return { success: false, error: 'app.bindTimelineToScroll unavailable — update FxTool' };
  }
  const cfg = ${S(scroll)};
  // The listener holds the app instance, so rebinding without unbinding leaks
  // the old binding AND leaves two of them scrubbing the same timeline. Always
  // release the previous one first.
  let replaced = false;
  if (typeof window !== 'undefined' && typeof window.${SCRUB_UNBIND_KEY} === 'function') {
    try { window.${SCRUB_UNBIND_KEY}(); replaced = true; } catch (e) { /* already gone */ }
    window.${SCRUB_UNBIND_KEY} = null;
  }
  const el = cfg.elementId && typeof document !== 'undefined'
    ? document.getElementById(cfg.elementId)
    : undefined;
  if (cfg.elementId && !el) {
    return { success: false, error: 'No element with id "' + cfg.elementId + '" — bind_scroll tracks a real DOM element' };
  }
  const unbind = app.bindTimelineToScroll({
    ...(el ? { element: el } : {}),
    ...(cfg.start !== undefined ? { start: cfg.start } : {}),
    ...(cfg.end !== undefined ? { end: cfg.end } : {}),
    ...(cfg.scrub !== undefined ? { scrub: cfg.scrub } : {}),
    ...(cfg.range !== undefined ? { range: cfg.range } : {}),
  });
  if (typeof window !== 'undefined') window.${SCRUB_UNBIND_KEY} = unbind;
  return { success: true, action: 'bind_scroll', bound: true, replaced, config: cfg };
})();
`.trim();
    }
    case 'unbind_scroll':
      return `
(function() {
  // Nothing bound is an answer, not an error — an agent tidying up should not
  // have to know whether it bound anything.
  if (typeof window === 'undefined' || typeof window.${SCRUB_UNBIND_KEY} !== 'function') {
    return { success: true, action: 'unbind_scroll', bound: false };
  }
  window.${SCRUB_UNBIND_KEY}();
  window.${SCRUB_UNBIND_KEY} = null;
  return { success: true, action: 'unbind_scroll', bound: true };
})();
`.trim();
    case 'play':
      return `
// Play keyframe timeline
app.playKeyframeTimeline(${duration || 5}, ${loop ?? false}, { timeUnits: 'seconds' });
({ success: true, action: 'play', duration: ${duration || 5}, loop: ${loop ?? false} });
`.trim();
    case 'pause':
      return `
// Pause keyframe timeline
app.pauseKeyframeTimeline();
({ success: true, action: 'pause' });
`.trim();
    case 'stop':
      return `
// Stop keyframe timeline
app.stopKeyframeTimeline();
({ success: true, action: 'stop' });
`.trim();
    case 'seek':
      if (deterministic) {
        return `
// Deterministic seek — evaluate the whole scene at the exact time (keyframes + relations + generators)
(function() {
  const t = ${time || 0};
  if (typeof app.sceneAt === 'function') { app.sceneAt(t); return { success: true, action: 'seek', time: t, deterministic: true }; }
  // Fallback for older FxTool builds without sceneAt
  app.setPlaybackTime(t);
  return { success: true, action: 'seek', time: t, deterministic: false, note: 'app.sceneAt unavailable — used setPlaybackTime (keyframe state only); update FxTool for deterministic relations/generators' };
})();
`.trim();
      }
      return `
// Seek to time
app.setPlaybackTime(${time || 0});
({ success: true, action: 'seek', time: ${time || 0} });
`.trim();
  }
}

/**
 * Template for setting background color
 */
function generateSetBackgroundColorCode(color: string): string {
  return `
// Set background color
app.setBackgroundColor(${jsLiteral(color)});
({ success: true, color: ${jsLiteral(color)} });
`.trim();
}

/**
 * Template for canvas size
 */
function generateSetCanvasSizeCode(
  width: number | undefined,
  height: number | undefined,
  preset?: string
): string {
  const sizeArg = preset
    ? JSON.stringify(preset)
    : `{ width: ${width}, height: ${height} }`;
  return `
// Set canvas size
(function() {
  // READ THE VERDICT. This called setCanvasSize and then declared success with
  // the dimensions it had ASKED for — so an unknown preset, or a width of -5,
  // came back as a successful resize while the canvas was left exactly as it
  // was. The engine now refuses by name; older builds return undefined, which
  // is not a refusal and must not be read as one.
  const r = app.setCanvasSize(${sizeArg});
  if (r && r.ok === false) {
    return { success: false, error: r.reason || 'the canvas size was refused',
      ...(r.known ? { knownPresets: r.known } : {}) };
  }
  app.historyManager.saveState();
  // Report what the canvas ACTUALLY took where the engine says so, rather than
  // echoing the request back.
  const __sz = app.getCanvasSize ? app.getCanvasSize() : null;
  return { success: true, width: (r && r.width) || (__sz && __sz.width) || ${width ?? null}, height: (r && r.height) || (__sz && __sz.height) || ${height ?? null},
    ...(r && r.preset ? { preset: r.preset } : {}),
    ...(r && r.unbounded !== undefined ? { unbounded: r.unbounded } : {})${!preset && ((width ?? 0) > 8192 || (height ?? 0) > 8192) ? `,
    note: 'above 8192 px per side: Chrome and Firefox render it (the studio allows up to 16384 safely), but Safari and iOS may produce a blank or corrupt canvas — export from Chrome.'` : ''} };
})();
`.trim();
}

/**
 * Template for getting canvas size
 */
function generateGetCanvasSizeCode(): string {
  return `
// Get current canvas size
const size = app.getCanvasSize();
({ width: size.width, height: size.height });
`.trim();
}

/**
 * Uploaded audio / video, removed through the media pipeline.
 *
 * clearCanvas empties the item groups and registries, but an uploaded clip
 * also lives in the audio / video layers — so a video from the previous job
 * survived agent_start_job {clearCanvas:true} and played in the next scene
 * (round 8 retest, 1.66). removeMedia is the full removal (registry entry,
 * stored blob, layer). Run before clearCanvas; forEach, not a generated loop.
 */
const MEDIA_PURGE = `
  let __mediaRemoved = 0;
  const __PA = (typeof window !== 'undefined') && window.PinePaperAgent;
  if (__PA && typeof __PA.listMedia === 'function' && typeof __PA.removeMedia === 'function') {
    __PA.listMedia().forEach(function(m) { try { if (__PA.removeMedia(m.id)) __mediaRemoved++; } catch (_) { /* keep clearing */ } });
  }`;

/**
 * THE ITEM-ID COUNTER STARTS AGAIN AFTER A CLEAR (O1, mcp-server#29). Run after clearCanvas.
 *
 * The studio's clearCanvas keeps uploaded clips, so it calls itemRegistry.clear with preserveTypes, and that branch
 * never resets nextId: a batch that made item_1 made item_2 when replayed after a clear. The rule: the next id is one
 * past the highest item_N still registered, so 1 on an empty canvas and never an id a kept clip holds. (An undo of
 * the clear restores the old items through rebuildFromCanvas, which moves nextId past them, as the studio's own
 * full clear already relies on.) The previous batch's $N ids named items that are gone, so they are forgotten too.
 */
const ID_COUNTER_RESET = `
  if (app.itemRegistry && typeof app.itemRegistry.nextId === 'number' && typeof app.itemRegistry.getAll === 'function') {
    let __maxLive = 0;
    app.itemRegistry.getAll().forEach(function (e) {
      const m = /^item_(\\d+)$/.exec((e && (e.id || e.itemId || (e.item && e.item.data && (e.item.data.registryId || e.item.data.id)))) || '');
      if (m) __maxLive = Math.max(__maxLive, Number(m[1]));
    });
    app.itemRegistry.nextId = __maxLive + 1;
  }
  if (typeof window !== 'undefined') window.__pinepaper_batch_item_ids = [];`;

/**
 * Template for clearing all items from canvas
 */
function generateClearCanvasCode(): string {
  return `
// Clear all items from canvas. Prefer app.clearCanvas() — the canonical
// reset that also tears down relations, the (virtual) camera animation,
// generators, effects and background. The old manual loop here was broken:
// it keyed item lookups on entry.id/entry.itemId (the registry getAll()
// entries don't expose those — getItemById wants the registry id), so it
// removed 0 items, and it called the non-existent app.clearAllRelations.
const before = app.itemRegistry ? app.itemRegistry.getAll().length : 0;
${MEDIA_PURGE}

if (typeof app.clearCanvas === 'function') {
  app.clearCanvas();
} else {
  // Fallback for older builds without clearCanvas().
  if (app.textItemGroup) app.textItemGroup.removeChildren();
  if (app.patternGroup) app.patternGroup.removeChildren();
  if (app.itemRegistry) app.itemRegistry.clear();
  if (app.relationRegistry) app.relationRegistry.clear();
}
${ID_COUNTER_RESET}
// A rule outlives app.clearCanvas, and would go on running in the next scene against its item ids.
let __rulesRemoved = 0;
if (typeof app.listContraptions === 'function' && typeof app.removeContraption === 'function') {
  app.listContraptions().map((c) => c.id).forEach((id) => { if (app.removeContraption(id)) __rulesRemoved++; });
}

if (app.historyManager) app.historyManager.saveState();

const remaining = app.itemRegistry ? app.itemRegistry.getAll().length : 0;

({ success: true, ...(__rulesRemoved ? { contraptionsRemoved: __rulesRemoved } : {}), removedCount: Math.max(0, before - remaining), remainingItems: remaining, mediaRemoved: __mediaRemoved });
`.trim();
}

/**
 * Template for SVG export
 */
function generateExportSVGCode(): string {
  return `
// Export animated SVG. An export that produced nothing is a failure, named, not a success with an empty string.
const svgString = app.exportAnimatedSVG();
(typeof svgString !== 'string' || svgString.length === 0)
  ? ({ success: false, step: 'export', error: 'export failed at the export step: exportAnimatedSVG returned ' + (svgString === '' ? 'an empty string' : (svgString === null ? 'null' : typeof svgString)) + ', so there is no SVG to return' })
  : ({ success: true, svgString, hasAnimations: svgString.includes('<animate') });
`.trim();
}

/**
 * Template for training data export
 */
function generateExportTrainingDataCode(
  format: 'json' | 'jsonl' = 'json',
  includeMetadata: boolean = true
): string {
  if (format === 'jsonl') {
    return `
// Export training data as JSONL
const data = app.exportRelationTrainingData();
const jsonl = data.map(entry => JSON.stringify({
  messages: [
    { role: 'user', content: entry.instruction },
    { role: 'assistant', content: entry.code }
  ]${includeMetadata ? `,
  metadata: { relation: entry.relation, params: entry.params }` : ''}
})).join('\\n');

({ trainingData: jsonl, count: data.length, format: 'jsonl' });
`.trim();
  }

  return `
// Export training data as JSON
const trainingData = app.exportRelationTrainingData();
({ trainingData, count: trainingData.length, format: 'json' });
`.trim();
}

/**
 * Template for relation stats
 */
function generateGetRelationStatsCode(): string {
  return `
// Get relation statistics
const stats = app.getRelationStats();
({ stats });
`.trim();
}

/**
 * Template for list generators
 */
function generateListGeneratorsCode(): string {
  return `
// List available generators
//
// THREE OF SEVENTY-FOUR. getAvailableBackgroundGenerators() returned a
// hand-written literal of three names while the registry held 74 — nothing was
// broken, the other seventy-one executed fine BY NAME, they were simply
// invisible to anyone asking what exists. listGenerators() merges the registry
// and awaits it; it is newer than some studios, so the old call stays as the
// fallback and the result says which answer you got.
//
// Wrapped in an async IIFE deliberately: a bare top-level await parses under
// the governor and is a syntax error on the eval path.
(async function() {
  let generators;
  let complete = true;
  if (typeof app.listGenerators === 'function') {
    generators = await app.listGenerators();
  } else {
    generators = app.getAvailableBackgroundGenerators();
    // The merged array carries a non-enumerable pending flag when the registry
    // chunk has not landed, so a cold page honestly answers three.
    complete = !generators || generators.pending !== true;
  }
  // PARAMS ARE THE WHOLE POINT OF ASKING.
  //
  // The tool says it lists generators "with their parameters" and this mapper
  // dropped the params key, so every answer was a name and a sentence. A
  // caller who wanted to know what drawGradientMesh accepts had to guess, and
  // an unknown generatorParams key is accepted in silence — so a guess that
  // was wrong looked exactly like one that was right.
  const formatted = (generators || []).map(g => ({
    name: g.name,
    displayName: g.displayName || g.name,
    category: g.category || 'background',
    description: g.description || '',
    ...(g.params ? { params: g.params } : {})
  }));

  return {
    generators: formatted,
    count: formatted.length,
    ...(complete ? {} : {
      partial: true,
      note: 'the generator registry had not finished loading, so this is a partial list — the built-ins only. Retry for the full set.',
    }),
  };
})();
`.trim();
}

/**
 * True when app.create() derives this item's geometry from explicit coordinates
 * and therefore ignores params.position:
 *   - path  built from `segments` or `pathData`
 *   - line  built from `from`/`to`
 *   - arc   built from `from`/`through`/`to`
 * Without those coordinate props these types fall back to the position-derived
 * point, so create() already places them correctly and we must not interfere.
 */
export function isCoordinateBuilt(
  itemType: string | undefined,
  props: Record<string, unknown>,
): boolean {
  switch (itemType) {
    case 'path':
      return props.segments !== undefined || props.pathData !== undefined;
    case 'line':
      return props.from !== undefined || props.to !== undefined;
    case 'arc':
      return props.from !== undefined || props.through !== undefined || props.to !== undefined;
    default:
      return false;
  }
}

interface KeyframeLike { time: number; properties?: Record<string, unknown>; easing?: string }

export interface KeyframeMergePlan {
  /** index → merged keyframe payload to emit in place of the op's own */
  merged: Map<number, { keyframes: KeyframeLike[]; duration: number; loop: boolean }>;
  /** index → index of the op its keyframes were folded into (emit a no-op) */
  foldedInto: Map<number, number>;
}

/** A keyframe's properties, with the flat spellings (x, opacity, ...) lifted in beside `properties`. */
function extractKfPropsMap(kf: KeyframeLike | undefined): Record<string, unknown> {
  const props: Record<string, unknown> = (kf && kf.properties && typeof kf.properties === 'object') ? { ...kf.properties } : {};
  if (kf) {
    const flat = kf as unknown as Record<string, unknown>;
    for (const key of ['x', 'y', 'opacity', 'scale', 'scaleX', 'scaleY', 'rotation', 'position', 'fill', 'fillColor', 'stroke', 'strokeColor', 'width', 'height', 'radius', 'lineHeight']) {
      if (flat[key] !== undefined && props[key] === undefined) props[key] = flat[key];
    }
  }
  return props;
}

/**
 * One op's track sampled at time t: held before its first key and after its last, linear in between
 * (numbers and equal-length number arrays; anything else holds until the next key is reached).
 */
function sampleOpTrack(kfs: KeyframeLike[], t: number): Record<string, unknown> {
  if (!kfs.length) return {};
  if (kfs.length === 1 || t <= kfs[0]!.time) return extractKfPropsMap(kfs[0]);
  if (t >= kfs[kfs.length - 1]!.time) return extractKfPropsMap(kfs[kfs.length - 1]);
  let i = 0;
  for (let j = 0; j < kfs.length - 1; j++) {
    if (t >= kfs[j]!.time && t <= kfs[j + 1]!.time) { i = j; break; }
  }
  const k0 = kfs[i]!, k1 = kfs[i + 1]!;
  const p0 = extractKfPropsMap(k0), p1 = extractKfPropsMap(k1);
  const f = Math.max(0, Math.min(1, (t - k0.time) / (k1.time - k0.time || 1)));
  const out: Record<string, unknown> = {};
  for (const k of new Set([...Object.keys(p0), ...Object.keys(p1)])) {
    const v0 = p0[k], v1 = p1[k];
    if (typeof v0 === 'number' && typeof v1 === 'number') {
      out[k] = v0 + (v1 - v0) * f;
    } else if (Array.isArray(v0) && Array.isArray(v1) && v0.length === v1.length && typeof v0[0] === 'number') {
      out[k] = v0.map((n, idx) => Number(n) + (Number(v1[idx]) - Number(n)) * f);
    } else {
      out[k] = (v1 !== undefined && f >= 1) ? v1 : (v0 !== undefined ? v0 : v1);
    }
  }
  return out;
}

/**
 * app.addAnimation() REPLACES data.keyframes wholesale, so two
 * keyframe_animate ops targeting one item meant the first track was silently
 * discarded — the batch still reported success while (e.g.) a rotation channel
 * vanished because a later op set a colour channel on the same item.
 *
 * Plan a merge: fold every duplicate target's keyframes into its FIRST op
 * (keeping author order), union by timestamp with later ops winning on a
 * per-property conflict. Op slots are preserved so `results` stays 1:1 with
 * `operations` and `$N` indices are untouched; the folded slots emit an
 * explicit `{ merged: true }` marker so the merge is visible to the caller
 * rather than being another silent rewrite.
 */
export function planKeyframeMerges(
  operations: ReadonlyArray<{ type: string; itemId?: string; keyframes?: KeyframeLike[]; duration?: number; loop?: boolean }>,
): KeyframeMergePlan {
  const byTarget = new Map<string, number[]>();
  operations.forEach((op, i) => {
    if (op.type !== 'keyframe_animate' || !op.itemId) return;
    const list = byTarget.get(op.itemId) || [];
    list.push(i);
    byTarget.set(op.itemId, list);
  });

  const plan: KeyframeMergePlan = { merged: new Map(), foldedInto: new Map() };

  for (const indices of byTarget.values()) {
    if (indices.length < 2) continue;
    const first = indices[0];

    let duration = 0;
    let loop = false;
    for (const i of indices) {
      const op = operations[i];
      const opMax = op.keyframes?.length ? Math.max(...op.keyframes.map(k => k.time)) : 0;
      duration = Math.max(duration, op.duration || opMax);
      loop = loop || op.loop === true;
      if (i !== first) plan.foldedInto.set(i, first);
    }

    // B120: at every key time of ANY op, each op contributes its own track SAMPLED there (held outside
    // its keys, interpolated between them), later ops winning. A plain union by timestamp left a key
    // holding only one op's properties, so the engine broke the other op's channel at that key.
    const allTimes = [...new Set(indices.flatMap((i) => (operations[i].keyframes || []).map((k) => k.time)))].sort((a, b) => a - b);
    const mergedKeyframes: KeyframeLike[] = allTimes.map((t) => {
      let properties: Record<string, unknown> = {};
      let easing: string | undefined;
      for (const i of indices) {
        const kfs = operations[i].keyframes || [];
        properties = { ...properties, ...sampleOpTrack(kfs, t) };
        const exact = kfs.find((k) => k.time === t);
        if (exact && exact.easing !== undefined) easing = exact.easing;
      }
      return { time: t, properties, ...(easing !== undefined ? { easing } : {}) };
    });

    plan.merged.set(first, {
      keyframes: mergedKeyframes,
      duration: duration || 5,
      loop,
    });
  }

  return plan;
}

/**
 * A create / modify snippet as the body of a function that RETURNS its value.
 * Such a snippet's value is its last top-level (-led statement; the
 * font-loading form is an async IIFE, which is awaited instead.
 */
/**
 * The active brand's defaults for a new item (D69): only what the caller did
 * not name. Closed shapes take colors.primary; text takes colors.text (or
 * primary) and the heading font from 32 px up, else the body font. Applied
 * through modifyItem after create, so the engine's own bookkeeping runs.
 */
const BRAND_FILL_TYPES = new Set(['circle', 'star', 'rectangle', 'triangle', 'polygon', 'ellipse', 'pentagon', 'hexagon', 'diamond', 'arrow', 'heart']);

/** A closed shape given a stroke colour and no fill of any spelling: drawn as an outline (issue #29 O7). */
function isStrokeOnly(itemType: string, props: Record<string, unknown>): boolean {
  if (!BRAND_FILL_TYPES.has(itemType)) return false;
  if (props.strokeColor === undefined || props.strokeColor === null) return false;
  return ['color', 'fillColor', 'fill', 'gradient'].every((k) => props[k] === undefined);
}
const OUTLINE_NOTE = 'none: a strokeColor with no fill draws an outline. Pass fillColor to fill it.';

function withBrandDefaults(code: string, itemType: string, props: Record<string, unknown>): string {
  if (props.noBrand === true) return code;
  const isText = itemType === 'text';
  if (!isText && !BRAND_FILL_TYPES.has(itemType)) return code;
  // An outline is a colour choice: the brand does not fill it in.
  const hasColor = ['color', 'fillColor', 'fill'].some((k) => props[k] !== undefined) || isStrokeOnly(itemType, props);
  const hasFont = props.fontFamily !== undefined;
  if (hasColor && (!isText || hasFont)) return code;
  const size = typeof props.fontSize === 'number' ? props.fontSize : 36;
  const anchor = 'const itemId = item.data.registryId;';
  if (!code.includes(anchor)) return code;
  const patch = `
// Active brand (D69): fill in what this call did not name.
const __bk = (typeof window !== 'undefined' && window.__ppActiveBrand) || null;
let __brand = null;
if (__bk && __bk.colors && app.modifyItem) {
  const __bm = {};
  ${hasColor ? '' : `__bm.color = ${isText ? '__bk.colors.text || __bk.colors.primary' : '__bk.colors.primary'};`}
  ${isText && !hasFont ? `const __f = __bk.fonts && (${size >= 32 ? '__bk.fonts.heading || __bk.fonts.body' : '__bk.fonts.body || __bk.fonts.heading'}); if (__f) __bm.fontFamily = __f;` : ''}
  if (Object.keys(__bm).length) { app.modifyItem(itemId, __bm); __brand = __bm; }
}`;
  return code.replace(anchor, anchor + patch).replace(/\(\{ itemId, type:/, '({ itemId, ...(__brand ? { brand: __brand } : {}), type:');
}

/**
 * Per-item engine setters run after create / modify: screen space (FxTool D20)
 * and step timing (D11). They go through their own engine calls rather than
 * as create params, because an engine without them ignores an unknown param
 * in silence; here a missing setter fails BEFORE anything is changed, and a
 * refusal comes back with the engine's reason.
 */
type ItemSetters = { screenSpace?: boolean; stepTiming?: unknown; counter?: unknown };
const ITEM_SETTERS = [
  { key: 'screenSpace', fn: 'setScreenSpace', what: 'screen-space (HUD) items', since: 'D20' },
  { key: 'stepTiming', fn: 'setStepTiming', what: 'step timing', since: 'D11' },
  { key: 'counter', fn: 'setCounter', what: 'counters', since: 'D70' },
] as const;

/** Lift screenSpace / hud / stepTiming out of a properties bag (mutated), explicit fields winning. */
function takeItemSetters(props: Record<string, unknown>, explicit: ItemSetters = {}): ItemSetters {
  const out: ItemSetters = {};
  // From properties a caller may write hud: 1; it means on. The top-level
  // field is still a strict boolean.
  const ss = explicit.screenSpace ?? (props.screenSpace ?? props.hud);
  if (ss !== undefined) out.screenSpace = explicit.screenSpace !== undefined ? ScreenSpaceSchema.parse(ss) : !!ss;
  const st = explicit.stepTiming !== undefined ? explicit.stepTiming : props.stepTiming;
  if (st !== undefined) out.stepTiming = StepTimingSchema.parse(st);
  // A counter from properties is lifted only when it is a valid spec; anything
  // else stays where it was, for the engine to read and refuse by name.
  let liftCounter = explicit.counter !== undefined;
  if (liftCounter) out.counter = CounterSchema.parse(explicit.counter);
  else if (props.counter !== undefined && CounterSchema.safeParse(props.counter).success) { out.counter = props.counter; liftCounter = true; }
  delete props.screenSpace; delete props.hud; delete props.stepTiming;
  if (liftCounter) delete props.counter;
  return out;
}

function hasItemSetters(s: ItemSetters): boolean {
  return s.screenSpace !== undefined || s.stepTiming !== undefined || s.counter !== undefined;
}

/** Statements: refuse, before anything changes, when a requested setter is missing. */
function itemSettersPreflightJs(s: ItemSetters): string {
  return ITEM_SETTERS.filter((d) => (s as Record<string, unknown>)[d.key] !== undefined).map((d) =>
    `  if (typeof app.${d.fn} !== 'function') { return { success: false, error: 'this studio has no ${d.what} (app.${d.fn}) — it predates FxTool ${d.since}; nothing was changed.' }; }`,
  ).join('\n');
}

/** Statements: apply each setter to idExpr, folding the verdict into resVar. */
function itemSettersApplyJs(s: ItemSetters, idExpr: string, resVar: string): string {
  return ITEM_SETTERS.filter((d) => (s as Record<string, unknown>)[d.key] !== undefined).map((d) => {
    const arg = JSON.stringify((s as Record<string, unknown>)[d.key]);
    return `  {
    const __sr = app.${d.fn}(${idExpr}, ${arg});
    if (!__sr || __sr.ok === false) {
      return Object.assign({}, ${resVar}, { success: false, error: '${d.key} was not applied to ' + ${idExpr} + ': ' + ((__sr && (__sr.reason || __sr.error)) || 'refused by the studio') });
    }
    ${resVar}.${d.key} = ${d.key === 'screenSpace' ? arg : `(__sr.${d.key} !== undefined ? __sr.${d.key} : ${arg})`};${d.key === 'counter' ? `\n    if (__sr.text !== undefined) ${resVar}.counterText = __sr.text;` : ''}
  }`;
  }).join('\n');
}

/** Wrap a create / modify snippet so the setters run after it, on its item. */
function withItemSetters(code: string, s: ItemSetters, idExpr: string): string {
  if (!hasItemSetters(s)) return code;
  return `(async function() {
${itemSettersPreflightJs(s)}
  const __res = await (async function() {
${asReturningBody(code)}
  })();
  if (!__res || __res.success === false) return __res;
  const __sid = ${idExpr};
  if (!__sid) return __res;
${itemSettersApplyJs(s, '__sid', '__res')}
  if (__res.success === undefined) __res.success = true;
  return __res;
})();`;
}

/**
 * A batch op's item reference as a JS expression: `$N` is the Nth item this
 * batch created, anything else is an id, quoted. Only digits follow the `$` —
 * the raw splice it replaces put `$1);…;(` straight into the snippet, and an id
 * with a quote in it broke the batch's syntax.
 */
export function batchRef(raw: string | undefined): string {
  return typeof raw === 'string' && /^\$\d+$/.test(raw) ? `__ref(${raw.slice(1)})` : JSON.stringify(String(raw));
}

/**
 * Page statements that refuse an easing NAME the running studio's own table
 * lacks (listAnimatableProperties().easings), before anything is written. The
 * list in this package is the newest engine's, and the package ships without
 * the studio: a name the studio does not hold was accepted in silence
 * (measured: success, no warning). A studio that publishes no list is not
 * second-guessed. Empty when no key names an easing. The batch timeline op makes the
 * same check in emitTimelineOpBody (tools/timeline.ts).
 */
export function missingEasingsJs(keyframes: ReadonlyArray<unknown>, extra = ''): string {
  const named = [...new Set((keyframes || []).map((k) => (k as { easing?: unknown } | null)?.easing).filter((e): e is string => typeof e === 'string'))];
  if (named.length === 0) return '';
  return `  let __live = null;
  try { const __p = typeof app.listAnimatableProperties === 'function' ? app.listAnimatableProperties() : null; if (__p && Array.isArray(__p.easings) && __p.easings.length) __live = __p.easings; } catch (e) { __live = null; }
  const __missing = __live ? ${JSON.stringify(named)}.filter(function(n) { return __live.indexOf(n) === -1; }) : [];
  if (__missing.length) { return { success: false${extra}, error: 'this studio has no easing named ' + __missing.join(', ') + '; nothing was written. pinepaper_get_available_easings lists the ones it has.', missingEasings: __missing }; }`;
}

/** Run `checks` (statements that may return a refusal) ahead of an emitted snippet, keeping it as synchronous as it was. */
function withChecksAhead(code: string, checks: string): string {
  if (!checks) return code;
  return code.trim().startsWith('(async function()')
    ? `(async function() {\n${checks}\n  return await (async function() {\n${asReturningBody(code)}\n  })();\n})();`
    : `(function() {\n${checks}\n  return (function() {\n${asReturningBody(code)}\n  })();\n})();`;
}

/**
 * The relations whose easing the studio reads from its one easing table (grows_from, morphs_to, the keys of
 * animates and camera_animates). A name that table lacks ran linear with no word (measured 2026-11-28: grows_from with easing
 * 'notAnEasing' drew the linear ramp). moves_along_path and group_morphs_to have their own short lists, checked
 * by their schemas, and are left alone.
 */
const TABLE_EASED_RELATIONS: ReadonlySet<string> = new Set(['grows_from', 'morphs_to', 'animates', 'camera_animates']);

/** The same check for a batch `relation` op, whose refusal is a throw: one statement, its names in a scope of its own. */
function relationEasingGuardJs(relationType: unknown, params: unknown): string {
  if (typeof relationType !== 'string' || !TABLE_EASED_RELATIONS.has(relationType) || !params || typeof params !== 'object') return '';
  const p = params as Record<string, unknown>;
  const keys = Array.isArray(p.keyframes) ? p.keyframes as unknown[] : [];
  const named = [...new Set([...keys, { easing: p.easing }].map((k) => (k as { easing?: unknown } | null)?.easing).filter((e): e is string => typeof e === 'string'))];
  if (named.length === 0) return '';
  return `(function() { let l = null; try { const q = typeof app.listAnimatableProperties === 'function' ? app.listAnimatableProperties() : null; if (q && Array.isArray(q.easings) && q.easings.length) l = q.easings; } catch (e) { l = null; } const m = l ? ${JSON.stringify(named)}.filter(function(n) { return l.indexOf(n) === -1; }) : []; if (m.length) throw new Error(${JSON.stringify(relationType + ': this studio has no easing named ')} + m.join(', ') + '; nothing was written. pinepaper_get_available_easings lists the ones it has.'); })();\n`;
}

function relationEasingCheckJs(relationType: string, params: Record<string, unknown> | undefined): string {
  if (!TABLE_EASED_RELATIONS.has(relationType) || !params) return '';
  const keys = Array.isArray(params.keyframes) ? params.keyframes as unknown[] : [];
  return missingEasingsJs([...keys, { easing: params.easing }], `, relationType: ${JSON.stringify(relationType)}`);
}

/**
 * WHAT A CUSTOM MASK'S KEYS DID (measured 2026-11-28 on production): a mask whose keys the studio's mask animation
 * does not read came back success and never moved (rectangle keys with width and height and no x). The check is
 * behavioural, so it holds on any studio: the mask is stepped to each key time and half-way between, and when its
 * outline is the same at every one the reply says so. An easing on the first key is said too: a mask reads the
 * easing of the key a move ARRIVES at.
 */
function maskKeyWarningsJs(keyframes: ReadonlyArray<{ time: number; properties?: object; easing?: unknown }>): string {
  const sorted = [...keyframes].sort((a, b) => a.time - b.time);
  const times = sorted.map((k) => k.time);
  const probe = [...new Set(times.flatMap((t, i) => (i + 1 < times.length ? [t, (t + times[i + 1]) / 2] : [t])))];
  const given = [...new Set(sorted.flatMap((k) => Object.keys(k.properties ?? {})))];
  const fe = sorted.length > 1 ? sorted[0].easing : undefined;
  const firstEase = typeof fe === 'string' && fe !== 'linear'
    ? `easing ${JSON.stringify(fe)} is on the first mask keyframe, where it has no effect: a mask keyframe's easing shapes the move ARRIVING at it. Put it on the keyframe the mask moves to.`
    : null;
  const still = `The mask's outline is the same at every keyframe on this studio, so nothing will animate. Keys given: ${given.join(', ') || 'none'}. A rectangle mask moves when its keys give x, y, width and height together (canvas coordinates; x / y the top-left corner), a circle takes radius, and the other shapes take scale.`;
  const keyed = given;
  const spin = 'On this studio a keyed mask rotation is added again on every frame drawn, so the mask keeps turning instead of reaching the keyed angle (drawing one time twice turned it twice). Leave rotation out of the mask keys here; to turn a masked picture, rotate the item.';
  return `    const __mw = ${JSON.stringify(firstEase ? [firstEase] : [])};
    try {
      const __ms = app.maskingSystem;
      const __d = __ms && __ms.maskedItems && maskedGroup ? __ms.maskedItems.get(maskedGroup.id) : null;
      if (${probe.length > 1} && __d && __d.maskPath && typeof __ms.updateAnimatedMasks === 'function') {
        const __back = typeof __ms._lastTime === 'number' ? __ms._lastTime : 0;
        const __sig = function() {
          const b = __d.maskPath.bounds, c = __d.contentItem && __d.contentItem.position;
          const v = __d.maskPath.segments && __d.maskPath.segments[0] ? __d.maskPath.segments[0].point : null;
          return [b.x, b.y, b.width, b.height, v ? v.x : 0, v ? v.y : 0, c ? c.x : 0, c ? c.y : 0].map(function(v) { return Math.round((Number(v) || 0) * 100); }).join(',');
        };
        const __seen = {};
        ${JSON.stringify(probe)}.forEach(function(t) { __ms.updateAnimatedMasks(t); __seen[__sig()] = 1; });
        if (${keyed.includes('rotation')}) {
          // A keyed rotation that is ADDED on every draw (measured 2026-11-28: 0 to 90 over 2 s turned the mask 495
          // degrees in 11 frames, and went on turning on a second pass). Drawn twice at one time, a mask that
          // holds its angle has the same outline; one that turned again is said.
          const __t = ${JSON.stringify(probe[probe.length - 1] ?? 0)};
          __ms.updateAnimatedMasks(__t); const __one = __sig();
          __ms.updateAnimatedMasks(__t); const __two = __sig();
          if (__one !== __two) __mw.push(${JSON.stringify(spin)});
        }
        __ms.updateAnimatedMasks(__back);
        if (Object.keys(__seen).length < 2) __mw.push(${JSON.stringify(still)});
      }
    } catch (e) { /* the check is advice: a studio it cannot read is left unjudged */ }`;
}

function asReturningBody(snippet: string): string {
  const single = snippet.trim();
  if (single.startsWith('(async function()')) return `return await ${single.replace(/;\s*$/, '')};`;
  const lines = single.split('\n');
  let at = -1;
  lines.forEach((l, i) => { if (l.startsWith('(')) at = i; });
  if (at >= 0) lines[at] = 'return ' + lines[at];
  return lines.join('\n');
}

/**
 * Template for batch create — create_item for each item, one history save.
 *
 * This called app.batchCreate, a third create path, and dropped fontWeight
 * (and every other create_item fix) with no ignoredProperties (round 9 II,
 * 1.79) — the same drift f1d0b05 removed from agent_batch_execute. Each item
 * now runs create_item's own emitter with its per-item history save taken
 * out, and the batch saves once at the end, which is what batchCreate was
 * for. An item that fails is reported by index; the rest are still created.
 */
/**
 * A create inside a batch skips the engine's per-item select, snapshot and redraw (`_bulkCreate`, the template
 * loader's path); the batch saves and draws once at the end. A governed run gets this from the engine already, but a
 * batch over the governor's size limit runs ungoverned, and there every create redrew the whole scene: 400 creates
 * on 2,000 items spent 2 of 5 s in full redraws.
 */
function asBulkCreate(code: string): string {
  return code.replace(/(const item = app\.create\((?:\x22[^\x22\n]*\x22|\x27[^\x27\n]*\x27), )\{/g, '$1{ _bulkCreate: true, ');
}

function generateBatchCreateCode(items: BatchCreateItem[]): string {
  const blocks = items.map((it, i) => {
    const { x, y, position, ...props } = (it.params || {}) as Record<string, unknown>;
    const p = Array.isArray(position) ? { x: Number(position[0]), y: Number(position[1]) }
      : (position && typeof position === 'object') ? { x: Number((position as { x: unknown }).x), y: Number((position as { y: unknown }).y) }
        : { x: typeof x === 'number' ? x : 400, y: typeof y === 'number' ? y : 300 };
    const given = position !== undefined || typeof x === 'number' || typeof y === 'number';
    const body = asBulkCreate(asReturningBody(generateCreateItemCode(it.type as ItemType, p, props, undefined, given)))
      .replace(/app\.historyManager(?:\.saveState\(\)|\[app\.historyManager\.saveStateDebounced \? 'saveStateDebounced' : 'saveState'\]\(\));/g, '');
    return `
  try {
    const r${i} = await (async function() {
${body}
    })();
    if (r${i} && r${i}.success === false) errors.push({ index: ${i}, error: r${i}.error });
    else results.push(Object.assign({ index: ${i} }, r${i}));
  } catch (e) { errors.push({ index: ${i}, error: (e && e.message) || String(e) }); }`;
  });
  return `
// Batch create ${oneLine(items.length)} items — create_item for each, one history save
(async function() {
  const results = [];
  const errors = [];
${blocks.join('\n')}
  if (app.historyManager) app.historyManager.saveState();
  // Bulk creates skipped their redraws: one for the batch.
  try { if (typeof paper !== 'undefined' && paper.view) paper.view.draw(); } catch (_) { /* the frame loop draws */ }
  return { success: errors.length === 0, items: results, count: results.length, errors: errors };
})();`.trim();
}

/**
 * Template for batch modify — modify_item for each item, one history save.
 *
 * This called app.batchModify, which applies raw params and so missed every
 * modify_item fix (text weight / leading, font loading, audio level, no-fill,
 * lifetimes, smoothing, the unread-property report) — the drift f1d0b05 and
 * 8f9b075 removed from the other batch paths. Each item now runs modify_item's
 * own emitter with its history save removed; the batch saves once. The
 * result keeps the old shape (count, requested, skipped with reasons, and an
 * error naming the skipped when any were).
 */
function generateBatchModifyCode(modifications: BatchModifyItem[]): string {
  const blocks = modifications.map((m, i) => {
    const snippet = generateModifyItemCode(m.itemId, (m.params || {}) as Record<string, unknown>).trim()
      .replace(/app\.historyManager\.saveState\(\);/g, '')
      .replace(/;\s*$/, '');
    return `
  try {
    const r${i} = await ${snippet};
    if (r${i} && r${i}.success === false) skipped.push({ itemId: ${JSON.stringify(m.itemId)}, reason: r${i}.error || 'not modified' });
    else { count++; if (r${i} && r${i}.ignoredProperties) ignored.push({ itemId: ${JSON.stringify(m.itemId)}, ignoredProperties: r${i}.ignoredProperties }); }
  } catch (e) { skipped.push({ itemId: ${JSON.stringify(m.itemId)}, reason: (e && e.message) || String(e) }); }`;
  });
  return `
// Batch modify ${oneLine(modifications.length)} items — modify_item for each, one history save
(async function() {
  let count = 0;
  const skipped = [];
  const ignored = [];
${blocks.join('\n')}
  if (app.historyManager) app.historyManager.saveState();
  return {
    success: skipped.length === 0 && count === ${modifications.length},
    count: count,
    requested: ${modifications.length},
    skipped: skipped,
    ...(ignored.length ? { ignoredProperties: ignored } : {}),
    ...(skipped.length ? { error: 'batch_modify changed ' + count + ' of ${modifications.length} items; skipped: ' + skipped.map(function(s) { return s.itemId + ' (' + s.reason + ')'; }).join(', ') } : {}),
  };
})();`.trim();
}

/**
 * Template for create grid - convenience method for creating line grids
 */
function generateCreateGridCode(
  cols: number,
  rows: number,
  strokeColor: string,
  strokeWidth: number,
  animated: boolean,
  waveSpeed: number,
  waveAmplitude: number
): string {
  return `
// Create grid with ${oneLine(cols)} columns and ${oneLine(rows)} rows
const grid = app.createGrid({
  cols: ${cols},
  rows: ${rows},
  strokeColor: ${jsLiteral(strokeColor)},
  strokeWidth: ${strokeWidth},
  animated: ${animated},
  waveSpeed: ${waveSpeed},
  waveAmplitude: ${waveAmplitude}
});

// Return grid info
({
  success: true,
  lineCount: grid.lines?.length || 0,
  groupId: grid.group?.data?.registryId || null,
  callbackId: grid.callbackId || null,
  animated: ${animated}
});
`.trim();
}

// =============================================================================
// CODE GENERATOR CLASS
// =============================================================================

/**
 * Agent PLATFORM name → the engine's canvas-preset key.
 *
 * AgentPlatformSchema is an export-target vocabulary ('instagram', 'youtube')
 * that was also being handed straight to app.setCanvasSize(), which keys on
 * 'instagram-post' and 'full-hd-1080p'. Seven of the ten names matched nothing:
 * the engine fell through to its default and resized the artboard to 800x600
 * while recording the preset as applied, so an agent asking for an Instagram
 * canvas silently got neither the size nor an error. (FxTool 496d3910 now
 * refuses an unknown key instead — better, but it warns to a console the
 * production build strips, so the agent still learns nothing.)
 *
 * Mapping rather than renaming: 'instagram' is the right word for an export
 * TARGET and a poor one for a canvas SIZE, and only the second use was wrong.
 */
const PLATFORM_TO_CANVAS_PRESET: Record<string, string> = {
  instagram: 'instagram-post',       // 1080x1080
  'instagram-story': 'instagram-story',
  tiktok: 'tiktok',
  youtube: 'full-hd-1080p',          // the video frame, 1920x1080
  'youtube-thumbnail': 'youtube-thumbnail',
  twitter: 'twitter-post',
  linkedin: 'linkedin-post',
  web: 'hd-720p',                    // 1280x720
  'print-a4': 'a4-portrait',
  'print-letter': 'letter-portrait',
  'print-a4-landscape': 'a4-landscape',
  'print-letter-landscape': 'letter-landscape',
};

/** The engine key for a platform, falling back to the value itself. */
export function canvasPresetFor(platform: string): string {
  return PLATFORM_TO_CANVAS_PRESET[platform] || platform;
}

/**
 * Largest export the emitted code will hand back as an inline base64 data URL.
 *
 * Only reached on a studio with no `app.exportEngine.exportToStore` — with the
 * store, mp4/webm never base64 in the page at all. Set above what that legacy
 * path could already deliver (60 s at 8 Mbps is roughly 60 MB, ~80 MB once
 * base64'd) so raising the duration cap cannot make a previously working
 * export start refusing; past it the code names the ceiling instead of dying
 * inside the encode.
 */
export const INLINE_MAX_BYTES = 96 * 1024 * 1024;

/**
 * Wait for the export subsystem before reading it.
 *
 * `app.exportEngine` is a LAZY getter over a code-split chunk: it returns
 * undefined until `ensureHeavyModules()` has run, which the engine idle-prefetches
 * roughly 1.2s after boot. An agent connecting and exporting immediately —
 * which is the whole shape of an automated session — beats that prefetch, so
 * every `app.exportEngine.*` read below found undefined and the generated code
 * reported the studio as too old to export. The build was fine; the chunk had
 * not landed yet. Awaiting it is the difference between a check and a race.
 *
 * The guards that follow this are left exactly as they are: after the await,
 * an absent exportEngine really does mean a studio that cannot export.
 *
 * Emitted only into the two doors an agent can reach cold. `readExport` and
 * `releaseExport` are only reachable after an export has already succeeded, by
 * which point the chunk is resident by construction.
 */
const ENSURE_EXPORT_ENGINE = `
  if (!app.exportEngine && typeof app.ensureHeavyModules === 'function') {
    try { await app.ensureHeavyModules(); } catch (_) { /* the guards below still speak */ }
  }`;

/**
 * A REMOTE <image> INSIDE AN SVG TAINTS THE CANVAS, PERMANENTLY.
 *
 * paper.importSVG draws a cross-origin raster straight onto the canvas. The
 * canvas then has an origin-dirty flag, and every export afterwards throws
 * "Tainted canvases may not be exported" — not just the one containing the
 * image. Nothing recovers it but a page reload, so ONE import poisons the
 * whole session, long after the call that did it returned success.
 *
 * Reported from production: import_svg with a picsum href answered
 * success/itemsCreated:0 and then broke every later export.
 *
 * So each remote href is fetched and inlined as a data: URL before the SVG
 * goes anywhere near the importer — the same thing import_image does, for the
 * same reason. An href that CANNOT be inlined has its element removed: a
 * missing picture is a visible, local, recoverable problem, and leaving it in
 * is an unrecoverable one that surfaces somewhere else entirely.
 */
const INLINE_REMOTE_IMAGES = `
  async function inlineRemoteImages(svgText) {
    const notes = [];
    const hrefs = [];
    const re = /(?:xlink:)?href\\s*=\\s*("|')(https?:\\/\\/[^"']+)\\1/gi;
    let m;
    while ((m = re.exec(svgText)) !== null) if (hrefs.indexOf(m[2]) === -1) hrefs.push(m[2]);
    if (hrefs.length === 0) return { svg: svgText, notes: notes };
    for (const href of hrefs) {
      let dataUrl = null;
      try {
        const r = await fetch(href, { mode: 'cors' });
        if (r.ok) {
          const blob = await r.blob();
          dataUrl = await new Promise(function(res, rej) {
            const fr = new FileReader();
            fr.onload = function() { res(fr.result); };
            fr.onerror = function() { rej(new Error('could not read ' + href)); };
            fr.readAsDataURL(blob);
          });
        }
      } catch (e) { /* fall through to removal */ }
      if (dataUrl) {
        svgText = svgText.split(href).join(dataUrl);
      } else {
        // Drop the element rather than let it taint the canvas.
        const esc = href.replace(/[.*+?^\\\${}()|[\\]\\\\]/g, '\\\\$&');
        svgText = svgText.replace(new RegExp('<image\\\\b[^>]*' + esc + '[^>]*\\\\/?>', 'gi'), '');
        svgText = svgText.replace(new RegExp('<image\\\\b[^>]*' + esc + '[\\\\s\\\\S]*?<\\\\/image>', 'gi'), '');
        notes.push({
          url: href,
          action: 'removed',
          reason: 'unfetchable',
          message: 'removed an embedded image this page could not fetch (' + href + '). It was dropped rather than imported, because a cross-origin raster taints the canvas and every later export would have failed with "Tainted canvases may not be exported" until a reload.',
        });
      }
    }
    return { svg: svgText, notes: notes };
  }
`;

/**
 * A HEX COLOUR IN THE 3D WORLD POISONS EVERY LATER EXPORT.
 *
 * addWorldObject hands `color` to a WebGL uniform — its own example is
 * `color: [0.9, 0.3, 0.2]`, three floats in 0..1. Give it '#ef4444' and
 * uniform3fv throws "cannot be converted to a sequence"; the object is
 * reported as added, and then EVERY subsequent MP4 export fails, because the
 * broken uniform is in the scene from then on. Same shape as the tainted
 * canvas: one bad value, success reported, and the damage surfaces somewhere
 * else entirely.
 *
 * Converted here. A caller writing '#ef4444' is not wrong — it is the colour
 * spelling every other tool in this package takes — so the emitter absorbs the
 * difference rather than the caller learning a second convention.
 */
function world3dColor(value: unknown): unknown {
  if (Array.isArray(value)) {
    // Already a triple. Accept 0-255 too, since that is the other common form.
    const nums = value.filter((v): v is number => typeof v === 'number');
    if (nums.length < 3) return value;
    return nums.slice(0, 3).map((n) => (n > 1 ? n / 255 : n));
  }
  if (typeof value !== 'string') return value;
  const hex = value.trim().replace(/^#/, '');
  const full = hex.length === 3 ? hex.split('').map((c) => c + c).join('') : hex;
  // A string that is not hex is refused HERE, naming both forms: passed on,
  // the engine answered "must be [r,g,b]", which contradicted the docs
  // saying hex works (gate A, 1.6.19).
  if (!/^[0-9a-f]{6}$/i.test(full)) throw new Error(`"${value}" is not a colour: use hex ("#03050c" or "#abc") or [r, g, b]`);
  return [0, 2, 4].map((i) => parseInt(full.slice(i, i + 2), 16) / 255);
}

/**
 * The world spec's colour fields: GENERATED from FxTool WORLD_SCHEMA's kind
 * 'color' entries (scripts/sync-engine-lists.mjs). None of them is named
 * `color`, so world3dColors never touched them and a hex `env.zenith` reached
 * the engine as a string, where the validator refused it.
 */
export { WORLD3D_COLOR_PATHS };

/** A hex colour to [r, g, b] 0..1; anything else unchanged (arrays too: light colours may exceed 1). */
export function world3dHex(value: unknown): unknown {
  return typeof value === 'string' ? world3dColor(value) : value;
}

/** Convert hex strings at the world spec's colour paths (configure / create). */
export function world3dSpecColors<T>(spec: T): T {
  if (!spec || typeof spec !== 'object' || Array.isArray(spec)) return spec;
  const out = JSON.parse(JSON.stringify(spec)) as Record<string, unknown>;
  for (const path of WORLD3D_COLOR_PATHS) {
    const [group, key] = path.split('.');
    const g = out[group] as Record<string, unknown> | undefined;
    if (g && typeof g === 'object' && key in g) g[key] = world3dHex(g[key]);
  }
  return out as T;
}

/** A light or material spec with hex colours (color, emissive, sheenColor) converted; an array is left exactly as given. */
function world3dHexColor(spec: Record<string, unknown> | undefined): Record<string, unknown> {
  const out = { ...(spec ?? {}) };
  for (const key of ['color', 'emissive', 'sheenColor']) {
    if (typeof out[key] === 'string') out[key] = world3dColor(out[key]);
  }
  return out;
}

/** Recursively convert every `color` field in a world3d payload. */
function world3dColors<T>(value: T): T {
  if (Array.isArray(value)) return value.map((v) => world3dColors(v)) as unknown as T;
  if (!value || typeof value !== 'object') return value;
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
    out[k] = k === 'color' ? world3dColor(v) : world3dColors(v);
  }
  return out as unknown as T;
}

/** At most this many tiles in one contact sheet: past it, the tiles are too small to judge. */
export const SHEET_MAX_TILES = 48;

/**
 * The times a contact sheet captures, and a label for each. Pure, so the
 * modes are testable without a browser. Explicit `times` win; otherwise
 * every / strip / loopSeam. Rounded to the millisecond, clamped at 0.
 */
export function sheetTimes(times: number[] | undefined, sheet: CaptureSheet): { times: number[]; labels: string[] } {
  const r = (t: number) => Math.max(0, Math.round(t * 1000) / 1000);
  const fmt = (t: number) => `${t.toFixed(2)}s`;
  let out: number[] = [];
  let labels: string[] | null = null;
  if (times && times.length) {
    out = times.map(r);
  } else if (sheet.strip) {
    const { at, count, step } = sheet.strip;
    const first = at - Math.floor(count / 2) * step;
    out = Array.from({ length: count }, (_, i) => r(first + i * step));
  } else if (sheet.loopSeam && sheet.duration) {
    // The frame BEFORE the loop wraps, then the first: a jump between them is the stutter.
    out = [r(sheet.duration - 1 / 30), 0];
    labels = [`end ${fmt(out[0])}`, 'start 0.00s'];
  } else if (sheet.every && sheet.duration) {
    for (let t = 0; t < sheet.duration - 1e-9 && out.length < SHEET_MAX_TILES; t += sheet.every) out.push(r(t));
  }
  out = out.slice(0, SHEET_MAX_TILES);
  return { times: out, labels: labels ?? out.map(fmt) };
}

/**
 * The critique an agent applies to a contact sheet. One scale, the same every
 * time, so two passes over one film can be compared.
 */
export const SHEET_RUBRIC = {
  scale: 'Score each 1-10. Under 7 on any line is a fix before export.',
  criteria: [
    'hook: does something worth watching happen in the first 2 s?',
    'phone readability: at 360 px wide, can every word be read?',
    'motion quality: do moves ease in and out, with nothing jumping or sliding at constant speed?',
    'variety: does something change every 2-4 s, with no stretch that looks the same?',
    'composition: is there a clear subject, with nothing crammed against an edge?',
    'brand accuracy: are the colours, fonts and logo the brand\'s own?',
    'sound sync: do cuts and hits land on the beat (check against pinepaper_beat_cuts)?',
  ],
  checklist: [
    'text overlapping text or a subject',
    'dead beats: adjacent tiles that are the same picture',
    'labels or logos cut off in a corner',
    'a jump between the last and first frame of a loop (loopSeam)',
  ],
};

/**
 * Page code: what a project holds, counted the same way before a save and
 * after a load, so a round trip can be checked (keyframes in = keyframes out).
 */
const SCENE_COUNTS_JS = `function __ppSceneCounts() {
  const all = (app.itemRegistry && typeof app.itemRegistry.getAll === 'function') ? app.itemRegistry.getAll() : [];
  let animated = 0, keyframes = 0;
  all.forEach(function (e) {
    const k = e && e.item && e.item.data && e.item.data.keyframes;
    if (Array.isArray(k) && k.length) { animated++; keyframes += k.length; }
  });
  const rel = (app.relationRegistry && typeof app.relationRegistry.exportForSave === 'function') ? app.relationRegistry.exportForSave().length : null;
  return { items: all.length, animatedItems: animated, keyframes: keyframes, relations: rel };
}`;

/**
 * Page code: the REGISTRY id for a Paper item, walking up from a child (a hit
 * test lands on a group's inner path). Results used to fall back to Paper's
 * internal numeric id (gate D9/D10, 1.6.19), which no other tool can address.
 */
const REG_ID_JS = `function __ppRegId(it) {
  for (let n = it; n; n = n.parent) {
    const id = n.data && (n.data.id || n.data.registryId);
    if (id && app.itemRegistry && app.itemRegistry.get(id)) return id;
  }
  const all = (app.itemRegistry && typeof app.itemRegistry.getAll === 'function') ? app.itemRegistry.getAll() : [];
  for (let n = it; n; n = n.parent) { const e = all.find(function (x) { return x && x.item === n; }); if (e) return e.itemId; }
  return null;
}`;

/**
 * Page code: any binary an engine export returns (Blob, ArrayBuffer, typed
 * array) as a data URL, so it crosses the bridge as bytes and the handler can
 * write a file. A Uint8Array crossed as a JSON object of byte indices
 * ({"0": 80, "1": 75, ...}): export_dotlottie was unusable (gate D7, 1.6.19).
 */
const TO_DATA_URL_JS = `async function __ppToDataUrl(out, mime) {
  if (typeof out === 'string') return out.indexOf('data:') === 0 ? out : null;
  let blob = null;
  if (out instanceof Blob) blob = out;
  else if (out instanceof ArrayBuffer || ArrayBuffer.isView(out)) blob = new Blob([out], { type: mime });
  if (!blob) return null;
  return await new Promise(function (res, rej) { const r = new FileReader(); r.onload = function () { res(r.result); }; r.onerror = rej; r.readAsDataURL(blob); });
}`;

/** Why map pan / zoom refuse, and what to do instead. */
const MAP_VIEW_REFUSAL = (action: 'pan' | 'zoom') =>
  `map ${action} is not supported: the map has no view transform, and moving the camera changes only the studio view, `
  + 'which a canvas export ignores. To frame part of a map in an export: keyframe the camera with pinepaper_camera_animate '
  + 'and export with framing:"camera".';

export class PinePaperCodeGenerator {
  /**
   * Generate code for creating an item
   */
  generateCreateItem(input: z.infer<typeof CreateItemInputSchema>): string {
    const validated = CreateItemInputSchema.parse(input);
    const positionGiven = (input as { position?: unknown }).position !== undefined;
    const properties = { ...(validated.properties as Record<string, unknown>) };
    if (validated.animationType !== undefined) properties.animationType = validated.animationType;
    if (validated.animationSpeed !== undefined) properties.animationSpeed = validated.animationSpeed;
    if (validated.animationIntensity !== undefined) properties.animationIntensity = validated.animationIntensity;
    if (validated.animationDelay !== undefined) properties.animationDelay = validated.animationDelay;
    if (validated.keyframes !== undefined) properties.keyframes = validated.keyframes;
    if (validated.anchor !== undefined && properties.anchor === undefined && properties.origin === undefined) properties.anchor = validated.anchor;
    const setters = takeItemSetters(properties, { screenSpace: validated.screenSpace, stepTiming: validated.stepTiming, counter: validated.counter });
    const brandProps = { ...properties };
    delete properties.noBrand;
    return withItemSetters(withBrandDefaults(generateCreateItemCode(
      validated.itemType,
      validated.position,
      properties,
      validated.data,
      positionGiven,
    ), validated.itemType, brandProps), setters, '__res.itemId');
  }

  /**
   * Generate code for modifying an item
   */
  generateModifyItem(input: z.infer<typeof ModifyItemInputSchema>): string {
    const validated = ModifyItemInputSchema.parse(input);
    const props = { ...(validated.properties as Record<string, unknown>) };
    const setters = takeItemSetters(props, { screenSpace: validated.screenSpace, stepTiming: validated.stepTiming, counter: validated.counter });
    const idExpr = JSON.stringify(validated.itemId);
    if (validated.atTime !== undefined) {
      return withItemSetters(generateAutoKeyCode(validated.itemId, props, validated.atTime, validated.easing), setters, idExpr);
    }
    // Only a setter asked for: no property edit to run.
    if (hasItemSetters(setters) && Object.keys(props).length === 0 && !validated.data) {
      return withItemSetters(`({ success: true, itemId: ${idExpr} });`, setters, idExpr);
    }
    return withItemSetters(generateModifyItemCode(
      validated.itemId,
      props,
      validated.data
    ), setters, idExpr);
  }

  /**
   * Generate code for deleting an item
   */
  generateDeleteItem(itemId: string): string {
    return generateDeleteItemCode(itemId);
  }

  /**
   * Generate code for adding a relation
   */
  generateAddRelation(input: z.infer<typeof AddRelationInputSchema>, customName = false): string {
    // The handler has already parsed, and a session-registered custom
    // relation name is not in the enum (gate D2); the handler says so, and the
    // name is re-parsed with a built-in stand-in and put back.
    const rt = input.relationType as string | undefined;
    const validated = AddRelationInputSchema.parse(customName ? { ...input, relationType: 'orbits' } : input);
    if (customName) (validated as { relationType?: string }).relationType = rt;

    // A PRESET decides its own relationType and params, so this is a different
    // call, not a defaulted one. applyRelationPreset refuses with
    // `{ok:false, errors:[{field, reason}]}` — a third refusal shape on this
    // surface, after {ok, reason} and {error} — so the errors are joined rather
    // than read as a single string, which would render "[object Object]".
    if (validated.presetId) {
      return `
// Adopt relation preset ${jsLiteral(validated.presetId)} on ${jsLiteral(validated.sourceId)}
(async function() {
  if (typeof app.applyRelationPreset !== 'function') { return { success: false, error: 'app.applyRelationPreset unavailable — update FxTool' }; }
  const r = await app.applyRelationPreset(${ITEM_REF_ID_JS}(${jsLiteral(validated.sourceId)}), ${JSON.stringify(validated.presetId)}, ${JSON.stringify(validated.presetValues ?? {})});
  if (!r || r.ok === false) {
    const why = (r && Array.isArray(r.errors))
      ? r.errors.map(function(e) { return e.field + ': ' + e.reason; }).join('; ')
      : 'the preset did not apply';
    return { success: false, error: why };
  }
  // The preset's own type and resolved values come back, so the caller learns
  // what it actually adopted rather than only that something worked.
  return { success: true, presetId: ${JSON.stringify(validated.presetId)}, relationType: r.relationType, params: r.params, values: r.values };
})();`.trim();
    }

    {
      const problem = relationSpecProblem(validated.relationType, validated.params, validated.targetId);
      if (problem) return `(function() { return { success: false, relationType: ${jsLiteral(validated.relationType)}, error: ${jsLiteral(problem)} }; })();`;
    }

    if (validated.relationType === 'moves_along_path') {
      return generateMovesAlongPathCode(validated.sourceId, validated.targetId ?? undefined, (validated.params ?? {}) as Record<string, unknown>);
    }

    const built = generateAddRelationCode(
      validated.sourceId,
      validated.targetId || validated.sourceId,
      validated.relationType as RelationType,
      validated.params as Record<string, unknown>,
      !validated.targetId
    );
    // Target-less step_active: refused in the page, only on a studio that would drop it (targetlessStepProblem).
    const stepNoTarget = targetlessStepProblem(validated.relationType, validated.targetId);
    const stepped = stepNoTarget
      ? `(function() {
  if (!${STEP_ACTIVE_TARGETLESS_JS}) return { success: false, relationType: 'on_event_step_active', error: ${jsLiteral(stepNoTarget)} };
  ${asReturningBody(built)}
})();`
      : built;
    const code = withChecksAhead(stepped, relationEasingCheckJs(validated.relationType as string, validated.params as Record<string, unknown> | undefined));
    // NO TARGET (event reactions like on_event_play_sound, self-relations): the
    // engine is handed the source as the target, but the reply must not say
    // "item_2 → item_2" — a model reads that as the event wired to itself.
    return code;
  }

  /**
   * Generate code for removing a relation
   */
  generateRemoveRelation(
    sourceId: string,
    targetId: string,
    relationType?: RelationType
  ): string {
    return generateRemoveRelationCode(sourceId, targetId, relationType);
  }

  /**
   * Generate code for querying relations
   */
  generateQueryRelations(
    itemId: string,
    relationType?: RelationType,
    direction: 'outgoing' | 'incoming' = 'outgoing'
  ): string {
    return generateQueryRelationsCode(itemId, relationType, direction);
  }

  /**
   * Generate code for simple animation
   */
  generateAnimate(input: z.infer<typeof AnimateItemInputSchema>): string {
    const validated = AnimateItemInputSchema.parse(input);
    return generateAnimateCode(
      validated.itemId,
      validated.animationType,
      validated.speed,
      validated.intensity,
      validated.delay,
      validated.waveform,
      validated.origin
    );
  }

  /**
   * Generate code for keyframe animation
   */
  generateKeyframeAnimate(input: z.infer<typeof KeyframeAnimateInputSchema>): string {
    const validated = KeyframeAnimateInputSchema.parse(input);
    // Hold keys (FxTool D11) on an engine without them would interpolate in
    // silence; refuse before anything is written. setStepTiming ships in the
    // same change, so it is the probe.
    const holds = validated.keyframes.some((k) => k.interpolation === 'hold' || k.hold === true);
    const code = generateKeyframeAnimateCode(
      validated.itemId,
      validated.keyframes,
      validated.duration,
      validated.loop,
      validated.timeOffset,
      validated.clipInPoint,
      validated.clipOutPoint,
      validated.timeUnits,
      // mode: 'merge' is the studio's name for append (B147).
      validated.append === true || validated.mode === 'merge',
      validated.easingAt
    );
    const easingCheck = missingEasingsJs(validated.keyframes);
    if (!holds && !easingCheck) return code;
    const checks: string[] = [];
    if (holds) checks.push(`  if (!(typeof app.setStepTiming === 'function')) { return { success: false, error: 'this studio has no hold keys (interpolation: \\'hold\\') — it predates FxTool D11; nothing was written. Use two keys a frame apart for a cut.' }; }`);
    if (easingCheck) checks.push(easingCheck);
    // The hold probe always answered a promise; an easing check alone keeps
    // the call as synchronous as the code it wraps.
    const isAsync = holds || code.trim().startsWith('(async function()');
    return isAsync
      ? `(async function() {
${checks.join('\n')}
  return await (async function() {
${asReturningBody(code)}
  })();
})();`
      : `(function() {
${checks.join('\n')}
  return (function() {
${asReturningBody(code)}
  })();
})();`;
  }

  /**
   * Generate code for importing / retargeting a motion-capture clip
   */
  generateImportMotionCapture(input: z.infer<typeof ImportMotionCaptureInputSchema>): string {
    const v = ImportMotionCaptureInputSchema.parse(input);
    if (v.mode === 'retarget' && !v.skeletonId) {
      throw new Error("pinepaper_import_motion_capture: mode='retarget' requires skeletonId (the rig to drive)");
    }
    const opts: Record<string, unknown> = {};
    if (v.fps !== undefined) opts.fps = v.fps;
    if (v.height !== undefined) opts.height = v.height;
    if (v.position !== undefined) opts.position = v.position;
    if (v.name !== undefined) opts.name = v.name;
    if (v.boneMap !== undefined) opts.boneMap = v.boneMap;
    return generateImportMotionCaptureCode(v.bvh, v.mode, v.skeletonId, opts);
  }

  /**
   * Generate code for executing a generator
   */
  generateExecuteGenerator(input: z.infer<typeof ExecuteGeneratorInputSchema>): string {
    const validated = ExecuteGeneratorInputSchema.parse(input);
    return generateExecuteGeneratorCode(
      validated.generatorName,
      aliasGeneratorParams(validated.generatorName, (validated.params ?? {}) as Record<string, unknown>),
      validated.region
    );
  }

  /**
   * Generate code for applying an effect
   */
  generateApplyEffect(input: z.infer<typeof ApplyEffectInputSchema>): string {
    const validated = ApplyEffectInputSchema.parse(input);
    return generateApplyEffectCode(
      validated.itemId,
      validated.effectType,
      validated.params as Record<string, unknown>
    );
  }

  /**
   * Generate code for getting items
   */
  generateGetItems(filter?: {
    type?: ItemType;
    source?: string;
    hasAnimation?: boolean;
    hasRelation?: boolean;
  }, graph = false): string {
    return generateGetItemsCode(filter, graph);
  }

  /**
   * Generate code for timeline control
   */
  generatePlayTimeline(
    action: 'play' | 'pause' | 'stop' | 'seek' | 'set_time_scale' | 'get_time_scale'
  | 'get_progress' | 'set_progress' | 'bind_scroll' | 'unbind_scroll' | 'list_scrub_anchors',
    duration?: number,
    loop?: boolean,
    time?: number,
    deterministic?: boolean,
    extra?: PlayTimelineExtra
  ): string {
    return generatePlayTimelineCode(action, duration, loop, time, deterministic, extra);
  }

  /**
   * Generate code for setting background color
   */
  generateSetBackgroundColor(input: z.infer<typeof SetBackgroundColorInputSchema>): string {
    const validated = SetBackgroundColorInputSchema.parse(input);
    return generateSetBackgroundColorCode(validated.color);
  }

  /**
   * Generate code for setting canvas size
   */
  generateSetCanvasSize(input: z.infer<typeof SetCanvasSizeInputSchema>): string {
    const validated = SetCanvasSizeInputSchema.parse(input);
    return generateSetCanvasSizeCode(
      validated.width,
      validated.height,
      validated.preset
    );
  }

  /**
   * Generate code for SVG export
   */
  generateExportSVG(): string {
    return generateExportSVGCode();
  }

  /**
   * Generate code for training data export
   */
  generateExportTrainingData(
    format: 'json' | 'jsonl' = 'json',
    includeMetadata: boolean = true
  ): string {
    return generateExportTrainingDataCode(format, includeMetadata);
  }

  /**
   * Generate code for relation stats
   */
  generateGetRelationStats(): string {
    return generateGetRelationStatsCode();
  }

  /**
   * Generate code for listing generators
   */
  generateListGenerators(): string {
    return generateListGeneratorsCode();
  }

  /**
   * Generate code for getting canvas size
   */
  generateGetCanvasSize(): string {
    return generateGetCanvasSizeCode();
  }

  /**
   * Generate code for clearing all items from canvas
   */
  generateClearCanvas(): string {
    return generateClearCanvasCode();
  }

  /**
   * Generate code for importing SVG
   */
  generateImportSVG(
    svgString?: string,
    url?: string,
    position: { x: number; y: number } = { x: 400, y: 300 },
    scale: number = 1.0,
    source?: 'generic' | 'figma'
  ): string {
    // Figma is an OPTION on this tool rather than a tool of its own: it is the
    // same import with a normalisation pass in front, and the tool count is
    // already the thing the consolidation backlog objects to.
    //
    // The pass is not cosmetic. Figma's "Copy as SVG" carries a root
    // fill="none" that INHERITS (everything renders invisible — the classic "I
    // pasted my icon and got nothing"), frequently no viewBox, and global ids
    // like `clip0` that make a second import silently adopt the first one's
    // clipPath.
    const importExpr = (varName: string) => source === 'figma'
      ? `(function () {
  if (typeof app.importFigmaSVG !== 'function') {
    return { item: app.importSVG(${varName}), changes: ['figma normalisation unavailable — update PinePaper Studio'] };
  }
  const r = app.importFigmaSVG(${varName});
  return { item: r.item || null, changes: r.changes || [] };
})()`
      : `{ item: app.importSVG(${varName}), changes: [] }`;

    if (url) {
      return `
// Import SVG from URL${oneLine(source === 'figma' ? ' (Figma-normalised)' : '')}
// WRAPPED, because these were bare top-level statements with an await. That
// parses under the governor, which builds an AsyncFunction, and is a SYNTAX
// ERROR on the eval fallback — so importing an SVG by URL never ran at all on
// a studio without runGenerated. A paren-led async IIFE parses on both and
// still gives the governor a trailing expression to capture.
(async function() {
  let response;
  try {
    response = await fetch(${jsLiteral(url)});
  } catch (netErr) {
    return { success: false, error: 'could not reach ' + ${jsLiteral(url)} + ' — ' + ((netErr && netErr.message) || 'network request failed') };
  }
  if (!response.ok) {
    return { success: false, error: 'the server refused ' + ${jsLiteral(url)} + ' — HTTP ' + response.status + ' ' + (response.statusText || ''), status: response.status };
  }
  let svgText = await response.text();
${INLINE_REMOTE_IMAGES}
  const _inl = await inlineRemoteImages(svgText);
  svgText = _inl.svg;
  const _r = ${importExpr('svgText')};
  const imported = _r.item;
  if (!imported) {
    return { success: false, error: 'the response from ' + ${jsLiteral(url)} + ' did not parse as SVG. Check the URL serves the file itself rather than a page around it.' };
  }
  imported.position = new paper.Point(${position.x}, ${position.y});
  imported.scale(${scale});
  const itemId = app.registerItem(imported, 'svg-import', { source: 'mcp' });
  app.historyManager.saveState();
  const _b = imported.bounds;
  const _tiny = _b && _b.width < 16 && _b.height < 16;
  return { success: true, itemId, changes: _r.changes, position: { x: ${position.x}, y: ${position.y} },
    size: _b ? { width: Math.round(_b.width * 10) / 10, height: Math.round(_b.height * 10) / 10 } : null,
    ...(_tiny ? { warning: 'the SVG came in at ' + _b.width.toFixed(1) + 'x' + _b.height.toFixed(1) + ' px — too small to see (a root sized in em or % reads as 1 px). Pass scale, or give the SVG a width / height in px.' } : {}),
    ...(_inl.notes.length ? { imageWarnings: _inl.notes } : {}) };
})();
`.trim();
    }

    if (svgString) {
      // A root sized in em / % (icon sets) renders ~5 px: sized from the
      // viewBox instead, and the result says so (see utils/svg-size.ts).
      const sized = normalizeSvgSize(svgString);
      svgString = sized.svg;
      const sizeFix = sized.fix;
      // Escape the SVG string for embedding in code
      const escapedSvg = svgString.replace(/\\/g, '\\\\').replace(/`/g, '\\`').replace(/\$/g, '\\$');
      return `
// Import SVG string${oneLine(source === 'figma' ? ' (Figma-normalised)' : '')}
(async function() {
let svgString = \`${escapedSvg}\`;
${INLINE_REMOTE_IMAGES}
const _inl = await inlineRemoteImages(svgString);
svgString = _inl.svg;
const _r = ${importExpr('svgString')};
const imported = _r.item;
if (!imported) {
  throw new Error('Failed to import SVG');
}
imported.position = new paper.Point(${position.x}, ${position.y});
imported.scale(${scale});
const itemId = app.registerItem(imported, 'svg-import', { source: 'mcp' });
app.historyManager.saveState();
// A SPECK IS NOT A SUCCESS WORTH REPORTING QUIETLY: under 16 px both ways,
// the import is said to be tiny, with the fix.
const _b = imported.bounds;
const _tiny = _b && _b.width < 16 && _b.height < 16;
return { success: true, itemId, changes: _r.changes, position: { x: ${position.x}, y: ${position.y} },
  size: _b ? { width: Math.round(_b.width * 10) / 10, height: Math.round(_b.height * 10) / 10 } : null,
  ${sizeFix ? `sizeFix: ${JSON.stringify(sizeFix)},` : ''}
  ...(_tiny ? { warning: 'the SVG came in at ' + _b.width.toFixed(1) + 'x' + _b.height.toFixed(1) + ' px — too small to see. Pass scale, or give the SVG a width / height in px.' } : {}),
  ...(_inl.notes.length ? { imageWarnings: _inl.notes } : {}) };
})();
`.trim();
    }

    return `
// Error: No SVG source provided
throw new Error('Either svgString or url must be provided');
`.trim();
  }

  /**
   * Generate code for importing a Mermaid diagram (flowchart, stateDiagram,
   * sequenceDiagram, erDiagram, classDiagram).
   */
  generateImportMermaid(
    mermaidText: string,
    options: { autoLayout?: boolean; clearExisting?: boolean } = {}
  ): string {
    const escaped = mermaidText.replace(/\\/g, '\\\\').replace(/`/g, '\\`').replace(/\$/g, '\\$');
    const optsJson = JSON.stringify(options);
    return `
// Import Mermaid diagram
(function() {
  if (!app.importMermaid) return { success: false, error: 'importMermaid not available — diagramSystem missing' };
  const mermaidText = \`${escaped}\`;
  const result = app.importMermaid(mermaidText, ${optsJson});

  // NEVER RETURN THE RAW NODES. They are Paper.js items, and a Paper item
  // refers to its project, which refers back — JSON.stringify dies on the cycle
  // with "property '_scope' closes the circle", and the tool reported "Failed
  // to execute code in browser" for an import that had worked. Summarised to
  // ids, labels and bounds, which is what a caller can act on anyway.
  const safeNode = (n) => {
    const item = n && (n.item || n);
    const b = item && item.bounds;
    return {
      id: (item && item.data && item.data.registryId) || (n && n.id) || null,
      label: (n && (n.label ?? n.text)) ?? null,
      bounds: b ? { x: Math.round(b.x), y: Math.round(b.y), width: Math.round(b.width), height: Math.round(b.height) } : null,
    };
  };
  const nodes = (result.nodes || []).map(safeNode);
  const edges = (result.edges || []).map((e) => ({ from: e?.from ?? e?.source ?? null, to: e?.to ?? e?.target ?? null, label: e?.label ?? null }));

  // A zero-item import is NOT a success. The engine reported success:true with
  // itemsCreated:0 and the tool passed it on, so a diagram that drew nothing
  // read as a diagram that drew.
  if (!nodes.length) {
    return {
      success: false,
      error: 'the mermaid import created no items. The text parsed but produced nothing to draw — check the diagram type is one this build supports, and that the body is not empty.',
      nodeCount: 0, edgeCount: edges.length, errors: result.errors || [],
    };
  }

  return {
    success: !!result.success,
    nodeCount: nodes.length,
    edgeCount: edges.length,
    // CANVAS ids, the ones auto_layout / animate / add_relation take. The
    // engine's own nodeIds are the MERMAID ids (A, B…), which resolve to
    // nothing on the canvas (gate D45). Newer engines return nodeItemIds;
    // otherwise they are read off the registered nodes.
    nodeItemIds: Array.isArray(result.nodeItemIds) && result.nodeItemIds.length
      ? result.nodeItemIds
      : nodes.map((n) => n.id).filter((id) => typeof id === 'string' && /^item_/.test(id)),
    ...(result.nodeIdMap && typeof result.nodeIdMap === 'object' ? { nodeIdMap: result.nodeIdMap } : {}),
    ...(Array.isArray(result.edgeIds) && result.edgeIds.length ? { edgeIds: result.edgeIds } : {}),
    nodes,
    edges,
    errors: result.errors || [],
  };
})();
`.trim();
  }

  /**
   * Generate code for capturing the canvas as pp: ontology. Wraps FxTool's
   * app.exportCanvasOntology() — defined in PinePaper.js after the
   * canvas-state-to-ontology promotion. Output mirrors the cloud-sync
   * postMessage contract: { canvasWidth, canvasHeight, itemCount,
   * itemTypes, hasAnimations, relationCount, items, triples, [viewport] }.
   *
   * Failure modes: app missing the method → return { success: false, error }
   * with a clear FxTool-version hint. Internal exceptions propagate from
   * the browser-side function (TripleLanguage warns to console; we don't
   * fail the tool call on triple-only failures).
   */
  generateGetCanvasOntology(
    options: { maxItems?: number; maxChildren?: number; includeViewport?: boolean } = {},
  ): string {
    const optsJson = JSON.stringify(options);
    return `
// Capture canvas as pp: ontology
(function() {
  if (!app.exportCanvasOntology) {
    return {
      success: false,
      error: 'app.exportCanvasOntology not available — requires FxTool with canvas-ontology promotion. Falling back to pinepaper_get_items is acceptable but loses the triples representation.',
    };
  }
  const ctx = app.exportCanvasOntology(${optsJson});
  // SAY WHEN THE ANSWER IS PARTIAL. The engine returns itemCount =
  // allItems.length (the TRUE total) beside items = allItems.slice(0,
  // maxItems), and childCount beside a children array capped at maxChildren.
  // So a caller receives itemCount 800 with 500 items and nothing marking the
  // gap — an answer indistinguishable from a complete one unless the reader
  // thinks to compare two fields. That is the silent-refusal shape this repo
  // has fixed elsewhere; the marker below is the same idiom generateHatching
  // uses for its 40-path cap.
  var _shown = Array.isArray(ctx.items) ? ctx.items.length : 0;
  var _total = typeof ctx.itemCount === 'number' ? ctx.itemCount : _shown;
  var _clipped = (Array.isArray(ctx.items) ? ctx.items : []).filter(function (i) {
    return i && typeof i.childCount === 'number' && Array.isArray(i.children)
      && i.children.length < i.childCount;
  });
  return {
    success: true,
    ...(_total > _shown ? { truncated:
      'showing ' + _shown + ' of ' + _total + ' items. Raise maxItems (up to 500) '
      + 'to see more; past 500 the scene is truncated rather than paginated, so '
      + 'narrow with pinepaper_get_items or read a group at a time.' } : {}),
    ...(_clipped.length ? { childrenTruncated: _clipped.map(function (i) {
      return i.id + ': ' + i.children.length + ' of ' + i.childCount + ' children';
    }) } : {}),
    canvasWidth: ctx.canvasWidth,
    canvasHeight: ctx.canvasHeight,
    canvasPreset: ctx.canvasPreset,
    itemCount: ctx.itemCount,
    itemTypes: ctx.itemTypes,
    hasAnimations: ctx.hasAnimations,
    relationCount: ctx.relationCount,
    items: ctx.items,
    triples: ctx.triples,
    viewport: ctx.viewport,
  };
})();
`.trim();
  }

  /**
   * Generate code for semantic validation (FxTool OntologyValidator) — runs in the
   * browser against the live scene and returns structured diagnostics.
   */
  generateValidate(input: { mode?: 'scene' | 'op'; op?: Record<string, unknown> }): string {
    const mode = input.mode || 'scene';
    const opJson = JSON.stringify(input.op ?? null);
    return `
// Semantic validation — structured diagnostics
(function() {
  if (typeof app.validateScene !== 'function' || typeof app.validateOp !== 'function') {
    return {
      success: false,
      error: 'app.validateScene/validateOp not available — requires FxTool with OntologyValidator v1 (commit 7f151f4 or later).',
    };
  }
  var mode = ${JSON.stringify(mode)};
  var result = (mode === 'op') ? app.validateOp(${opJson}) : app.validateScene();
  return { success: true, mode: mode, ok: result.ok, diagnostics: result.diagnostics };
})();
`.trim();
  }

  /**
   * Generate code for adding a filter
   */
  generateAddFilter(
    filterType: string,
    params: Record<string, unknown> = {}
  ): string {
    return `
// Add ${oneLine(filterType)} filter
const filterId = app.filterSystem.addFilter(${jsLiteral(filterType)}, ${JSON.stringify(params, null, 2)});
({ success: true, filterId, filterType: ${jsLiteral(filterType)} });
`.trim();
  }

  /**
   * Generate code for creating a glossy 3D sphere effect
   */
  generateCreateGlossySphere(input: z.infer<typeof CreateGlossySphereInputSchema>): string {
    const validated = CreateGlossySphereInputSchema.parse(input);
    const { position, radius, baseColor, lightDirection, glossiness, castShadow, shadowIntensity } = validated;

    // Calculate light offset based on direction
    const lightOffsets: Record<LightDirection, { x: number; y: number }> = {
      'top-left': { x: -0.3, y: -0.3 },
      'top-right': { x: 0.3, y: -0.3 },
      'top': { x: 0, y: -0.4 },
      'left': { x: -0.4, y: 0 },
      'right': { x: 0.4, y: 0 },
      'bottom-left': { x: -0.3, y: 0.3 },
      'bottom-right': { x: 0.3, y: 0.3 },
      'bottom': { x: 0, y: 0.4 },
    };

    const lightOffset = lightOffsets[lightDirection];
    const lightX = position.x + radius * lightOffset.x;
    const lightY = position.y + radius * lightOffset.y;

    // Specular highlight position (opposite of shadow direction)
    const highlightX = position.x + radius * lightOffset.x * 0.6;
    const highlightY = position.y + radius * lightOffset.y * 0.6;

    return `
// Create glossy 3D sphere effect
const sphereGroup = new paper.Group({ parent: app.textItemGroup });
const baseColor = new paper.Color(${jsLiteral(baseColor)});

${castShadow ? `// Shadow underneath
const shadow = new paper.Path.Ellipse({
  center: [${position.x + 10}, ${position.y + radius + 8}],
  size: [${radius * 1.6}, ${radius * 0.4}],
  fillColor: 'rgba(0, 0, 0, ${shadowIntensity})',
  parent: sphereGroup
});
shadow.shadowBlur = 15;
shadow.shadowColor = 'rgba(0, 0, 0, ${shadowIntensity * 0.5})';` : '// Shadow disabled'}

// Base sphere with radial gradient
const sphere = new paper.Path.Circle({
  center: [${position.x}, ${position.y}],
  radius: ${radius},
  parent: sphereGroup
});

// Create radial gradient for 3D effect
const lightColor = baseColor.clone();
lightColor.lightness = Math.min(1, lightColor.lightness + 0.3);
const darkColor = baseColor.clone();
darkColor.lightness = Math.max(0, darkColor.lightness - 0.3);

sphere.fillColor = {
  gradient: {
    stops: [
      [lightColor.toCSS(true), 0.0],
      [baseColor.toCSS(true), 0.5],
      [darkColor.toCSS(true), 1.0]
    ],
    radial: true
  },
  origin: [${lightX}, ${lightY}],
  destination: [${position.x + radius * 0.8}, ${position.y + radius * 0.8}]
};

// Specular highlight (glossy shine)
const highlight = new paper.Path.Ellipse({
  center: [${highlightX}, ${highlightY}],
  size: [${radius * 0.5 * glossiness}, ${radius * 0.25 * glossiness}],
  fillColor: 'rgba(255, 255, 255, ${glossiness * 0.8})',
  parent: sphereGroup
});
highlight.rotate(${lightDirection === 'top-left' ? -30 : lightDirection === 'top-right' ? 30 : 0});

// Secondary highlight for extra realism
const secondaryHighlight = new paper.Path.Ellipse({
  center: [${highlightX - radius * 0.1}, ${highlightY + radius * 0.05}],
  size: [${radius * 0.2 * glossiness}, ${radius * 0.1 * glossiness}],
  fillColor: 'rgba(255, 255, 255, ${glossiness * 0.4})',
  parent: sphereGroup
});

// Register the group
const itemId = app.registerItem(sphereGroup, 'glossy-sphere', { source: 'mcp' });
app.historyManager.saveState();

({ itemId, type: 'glossy-sphere', position: { x: ${position.x}, y: ${position.y} }, radius: ${radius} });
`.trim();
  }

  /**
   * Generate code for creating diagonal stripes pattern
   */
  generateCreateDiagonalStripes(input: z.infer<typeof CreateDiagonalStripesInputSchema>): string {
    const validated = CreateDiagonalStripesInputSchema.parse(input);
    const { position, width, height, stripeWidth, colors, angle, gap } = validated;

    const colorsJson = JSON.stringify(colors);

    return `
// Create diagonal stripes pattern
const stripesGroup = new paper.Group({ parent: app.textItemGroup });
const colors = ${colorsJson};
const stripeWidth = ${stripeWidth};
const gap = ${gap};
const totalStripeWidth = stripeWidth + gap;
const angle = ${angle};

// Calculate the diagonal length needed to cover the area
const diagonalLength = Math.sqrt(${width} * ${width} + ${height} * ${height}) * 1.5;
const numStripes = Math.ceil(diagonalLength / totalStripeWidth) + 2;

// Create a clipping mask for the stripe area
const clipRect = new paper.Path.Rectangle({
  point: [${position.x - width / 2}, ${position.y - height / 2}],
  size: [${width}, ${height}]
});

// Create stripes
for (let i = -numStripes; i < numStripes; i++) {
  const color = colors[((i % colors.length) + colors.length) % colors.length];
  const stripe = new paper.Path.Rectangle({
    point: [${position.x} - diagonalLength / 2 + i * totalStripeWidth, ${position.y} - diagonalLength / 2],
    size: [stripeWidth, diagonalLength],
    fillColor: color,
    parent: stripesGroup
  });
}

// Rotate the entire group
stripesGroup.rotate(angle, [${position.x}, ${position.y}]);

// Apply clipping mask
const clippedGroup = new paper.Group({
  children: [clipRect, stripesGroup],
  clipped: true,
  parent: app.textItemGroup
});

// Remove the original group since it's now in the clipped group
// stripesGroup is already a child of clippedGroup

// Register the clipped group
const itemId = app.registerItem(clippedGroup, 'diagonal-stripes', { source: 'mcp' });
app.historyManager.saveState();

({ itemId, type: 'diagonal-stripes', position: { x: ${position.x}, y: ${position.y} }, stripeCount: numStripes * 2 });
`.trim();
  }

  /**
   * Generate code for batch creating multiple items
   */
  generateBatchCreate(input: z.infer<typeof BatchCreateInputSchema>): string {
    const validated = BatchCreateInputSchema.parse(input);
    return generateBatchCreateCode(validated.items);
  }

  /**
   * Generate code for batch modifying multiple items
   */
  generateBatchModify(input: z.infer<typeof BatchModifyInputSchema>): string {
    const validated = BatchModifyInputSchema.parse(input);
    return generateBatchModifyCode(validated.modifications);
  }

  /**
   * Generate code for creating a grid
   */
  generateCreateGrid(input: z.infer<typeof CreateGridInputSchema>): string {
    const validated = CreateGridInputSchema.parse(input);
    return generateCreateGridCode(
      validated.cols,
      validated.rows,
      validated.strokeColor,
      validated.strokeWidth,
      validated.animated,
      validated.waveSpeed,
      validated.waveAmplitude
    );
  }

  /**
   * Generate code for executing p5.js-style drawing code
   */
  generateP5Draw(code: string): string {
    return generateP5DrawCode(code);
  }

  /**
   * Generate code for creating a complete scene with items, relations, and animations
   */
  generateCreateScene(input: CreateSceneInput): string {
    const validated = CreateSceneInputSchema.parse(input);
    const {
      items,
      relations = [],
      animations = [],
      backgroundColor,
      backgroundGenerator,
      clearFirst = true,
    } = validated;

    const codeParts: string[] = [];

    // Start with a comment
    codeParts.push('// Create complete scene');
    codeParts.push('const nameToId = {};');
    codeParts.push('const results = { items: [], relations: [], animations: [] };');

    // Clear canvas if requested
    if (clearFirst) {
      codeParts.push(`
// Clear canvas
(function() {
  const items = app.itemRegistry.getAll();
  items.forEach(item => {
    try { item.remove(); } catch(e) {}
  });
  app.itemRegistry.clear();
})();
`);
    }

    // Set background color if provided
    if (backgroundColor) {
      codeParts.push(`
// Set background color
paper.project.activeLayer.children.forEach(c => {
  if (c.name === 'background') c.remove();
});
const bg = new paper.Path.Rectangle({
  point: [0, 0],
  size: [paper.view.size.width, paper.view.size.height],
  fillColor: ${jsLiteral(backgroundColor)},
  name: 'background'
});
bg.sendToBack();
`);
    }

    // Execute background generator if provided
    if (backgroundGenerator) {
      codeParts.push(`
// Execute background generator
const _gen = app.generatorRegistry?.get(${jsLiteral(backgroundGenerator)});
if (typeof _gen === 'function') {
  _gen();
} else if (_gen && typeof _gen.generate === 'function') {
  _gen.generate();
}
`);
    }

    // Create all items
    for (const item of items) {
      const { name, itemType, position = { x: 400, y: 300 }, properties = {} } = item;

      // Build properties string
      // CREATE_SCENE HAND-BUILT ITS OWN SHAPES, AND MOST OF THEM WERE WRONG.
      //
      // This emitted a per-type switch of raw Paper constructors — a parallel
      // implementation of app.create covering four cases, whose DEFAULT branch
      // made a 30px circle. So ellipse, triangle, polygon, path, line and arc —
      // six of the ten types this schema declares — silently rendered as a
      // small blue circle, and every property the switch did not name was
      // dropped. A pilot reported ellipse width/height being ignored; the same
      // values work through batch because batch calls app.create.
      //
      // Routed through app.create now, which is the only thing that knows all
      // 28 item types, the shape registry's own parameters, anchor, label,
      // rotation and the registry id. Deleting the copy is the fix: a second
      // implementation of "make a shape" could only ever drift from the first.
      const sceneParams: Record<string, unknown> = {
        x: position.x,
        y: position.y,
        ...properties,
      };

      codeParts.push(`
// Create item: ${oneLine(name)}
(function() {
  const item = app.create(${jsLiteral(itemType)}, ${JSON.stringify(sceneParams)});
  if (!item) {
    results.items.push({ name: ${jsLiteral(name)}, error: 'app.create returned nothing for type ' + ${jsLiteral(itemType)} + ' — check the type and its properties.' });
    return;
  }
  // create() registers and mints the id; only fall back for an older studio.
  const itemId = (item.data && item.data.id)
    ? item.data.id
    : app.registerItem(item, ${jsLiteral(itemType)}, { source: 'mcp-scene' });
  if (item.bringToFront) item.bringToFront();
  nameToId[${jsLiteral(name)}] = itemId;
  results.items.push({ name: ${jsLiteral(name)}, itemId, type: ${jsLiteral(itemType)} });
})();`);
    }

    // Establish relations
    for (const [relationIndex, relation] of relations.entries()) {
      const { source, target, type, params = {} } = relation;
      const paramsStr = JSON.stringify(params);
      const specProblem = relationSpecProblem(type, params, target, 'no-page');
      if (specProblem) {
        codeParts.push(`
// Refused relation: ${oneLine(source)} ${oneLine(type)} ${oneLine(target)}
(results.relationsRefused = results.relationsRefused || []).push(${JSON.stringify({ source, target, type, reason: specProblem })});
results.success = false;
results.error = 'refused ' + results.relationsRefused.length + ' relation(s): ' + results.relationsRefused.map(function(r) { return r.type + ' ' + r.source + ' -> ' + r.target + ' (' + r.reason + ')'; }).join('; ') + '. The items were created.';`);
        continue;
      }

      codeParts.push(`
// Add relation: ${oneLine(source)} ${oneLine(type)} ${oneLine(target)}
(function() {
  const sourceId = nameToId[${jsLiteral(source)}];
  const targetId = nameToId[${jsLiteral(target)}];
  if (sourceId && targetId) {
    const params = ${paramsStr};
    ${eventNameResolveJs(type, 'params')}
    // A refused relation is not listed as made (owner rule 1).
    if (app.addRelation(sourceId, targetId, ${jsLiteral(type)}, params)) {
      results.relations.push(Object.assign({ source: ${jsLiteral(source)}, target: ${jsLiteral(target)}, type: ${jsLiteral(type)} }, __ev.eventResolvedTo ? { eventResolvedFrom: __ev.eventResolvedFrom, eventResolvedTo: __ev.eventResolvedTo } : {}));
      if (__ev.warning) (results.optionWarnings = results.optionWarnings || []).push(__ev.warning);
      const __o = { _: 0${relationOptionFields(type, params, 'warning')} };
      if (__o.warning) (results.optionWarnings = results.optionWarnings || []).push(__o.warning);
      if (__o.ignoredOptions) (results.ignoredOptions = results.ignoredOptions || []).push.apply(results.ignoredOptions, __o.ignoredOptions.map(function(k) { return 'relations[${relationIndex}].params.' + k; }));
    } else {
      const __why = ${relationRefusalReasonJs(jsLiteral(type))};
      (results.relationsRefused = results.relationsRefused || []).push({ source: ${jsLiteral(source)}, target: ${jsLiteral(target)}, type: ${jsLiteral(type)}, reason: __why || 'the studio refused it' });
      results.success = false;
      results.error = 'the studio refused ' + results.relationsRefused.length + ' relation(s): ' + results.relationsRefused.map(function(r) { return r.type + ' ' + r.source + ' -> ' + r.target + ' (' + r.reason + ')'; }).join('; ') + '. The items were created.';
    }
  }
})();
`);
    }

    // Apply animations
    for (const animation of animations) {
      const { target, type, speed = 1.0, startTime, params = {} } = animation;
      const paramsStr = JSON.stringify({
        ...params,
        speed,
        ...(startTime !== undefined ? { animationDelay: startTime } : {}),
      });

      codeParts.push(`
// Apply animation: ${oneLine(type)} to ${oneLine(target)}
(function() {
  const targetId = nameToId[${jsLiteral(target)}];
  if (targetId) {
    const targetItem = app.itemRegistry.get(targetId);
    if (targetItem) {
      const params = ${paramsStr};
      // startTime becomes animationDelay, which is what the engine reads
      // (PinePaper.js stores it on item.data.animationDelay). These are ambient
      // loops with no end, so there is no duration to map and none is invented
      // — staggering the STARTS is what makes a scene read as choreographed
      // rather than everything moving at once from frame zero.
      app.animate(targetItem, { animationType: ${jsLiteral(type)}, ...params });
      results.animations.push({ target: ${jsLiteral(target)}, type: ${jsLiteral(type)}${startTime !== undefined ? `, startTime: ${startTime}` : ''} });
    }
  }
})();
`);
    }

    // Save history and return results
    codeParts.push(`
// Save history and return results
app.historyManager.saveState();
return results;
`);

    // ONE (-led FUNCTION (gate C4, 1.6.19). This was a statement list ending
    // in a bare \`results;\`, and the governor keeps only a (-led snippet's
    // value, so every created id was collected and then dropped.
    return `(async function() {\n${codeParts.join('\n')}\n})();`;
  }

  // =============================================================================
  // DIAGRAM TOOLS
  // =============================================================================

  /**
   * Generate code for creating a diagram shape
   */
  generateCreateDiagramShape(input: CreateDiagramShapeInput): string {
    const validated = CreateDiagramShapeInputSchema.parse(input);
    const { shapeType, position, width, height, label, style } = validated;

    const styleStr = style ? JSON.stringify(style) : '{}';
    const widthVal = width || 120;
    const heightVal = height || 60;
    // JSON.stringify emits a complete escaped literal — hand-rolled quote
    // escaping missed backslashes (CodeQL js/incomplete-sanitization: an input
    // ending in \ escapes the closing quote; 'x\\'; evil()' breaks out).
    const labelStr = label ? JSON.stringify(label) : 'null';

    return `
// Create diagram shape: ${oneLine(shapeType)}
// POSITIONAL: createShape(shapeType, config). The type was being passed
// INSIDE the config object, where nothing reads it.
const shapeConfig = {
  position: { x: ${position.x}, y: ${position.y} },
  width: ${widthVal},
  height: ${heightVal},
  label: ${labelStr},
  style: ${styleStr}
};

const shape = app.diagramSystem.createShape(${jsLiteral(shapeType)}, shapeConfig);
if (!shape) throw new Error('createShape returned nothing for shapeType ' + ${jsLiteral(shapeType)} + ' — call pinepaper_get_diagram_shapes for the registered types.');
const itemId = shape.data?.registryId || shape.id;
app.historyManager.saveState();

({ itemId, shapeType: ${jsLiteral(shapeType)}, position: { x: ${position.x}, y: ${position.y} } });
`.trim();
  }

  /**
   * Generate code for connecting two items
   */
  generateConnect(input: ConnectInput): string {
    const validated = ConnectInputSchema.parse(input);
    const {
      id,
      sourceItemId,
      targetItemId,
      routing,
      lineColor,
      lineWidth,
      lineStyle,
      headStyle,
      tailStyle,
      label,
      curvature,
      boltEnabled,
      boltColor,
    } = validated;

    const config: Record<string, unknown> = {
      routing,
      lineStyle,
      headStyle,
      tailStyle,
      curvature,
      boltEnabled,
      boltColor,
    };

    // A caller-supplied id is honoured by Connector (`config.id || <generated>`),
    // and it is the ONLY way a caller can address this connector afterwards:
    // update/remove take a connectorId, and the fallback the engine mints is
    // `connector_${Date.now()}_${random}` — unpredictable, and different on
    // every run of the same scene.
    if (id) config.id = id;

    if (lineColor) config.lineColor = lineColor;
    if (lineWidth) config.lineWidth = lineWidth;
    if (label) config.label = label;

    return `
// Connect items: ${oneLine(sourceItemId)} -> ${oneLine(targetItemId)}
const sourceItem = app.getItemById(${jsLiteral(sourceItemId)});
const targetItem = app.getItemById(${jsLiteral(targetItemId)});

if (!sourceItem) throw new Error('Source item not found: ' + ${jsLiteral(sourceItemId)});
if (!targetItem) throw new Error('Target item not found: ' + ${jsLiteral(targetItemId)});

const config = ${JSON.stringify(config, null, 2)};
const connector = app.diagramSystem.connect(sourceItem, targetItem, config);
const connectorId = connector.data?.registryId || connector.id;
app.historyManager.saveState();

// A REQUESTED id IS NOT NECESSARILY THE id YOU GOT.
//
// Connector itself honours 'config.id || <generated>', but DiagramSystem.connect
// rebuilds the config from an allowlist — routing, lineColor, lineWidth,
// headStyle, headSize, boltEnabled — and 'id' is not on it. So a caller's id is
// dropped before the Connector sees it and a timestamp id is minted instead,
// which then makes update_connector / remove_connector say "not found" for the
// id the caller chose. Engine-side, raised with fxtool; until it lands, the
// mismatch is REPORTED rather than left for a later call to trip over.
({
  connectorId,
  sourceItemId: ${jsLiteral(sourceItemId)},
  targetItemId: ${jsLiteral(targetItemId)},
  ...(${JSON.stringify(id ?? null)} && connectorId !== ${JSON.stringify(id ?? null)}
    ? { requestedId: ${JSON.stringify(id ?? null)},
        idHonoured: false,
        note: 'this studio dropped the id you asked for and minted its own — use connectorId above for update_connector and remove_connector, not the one you passed.' }
    : {}),
});
`.trim();
  }

  /**
   * Generate code for connecting specific ports
   */
  generateConnectPorts(input: ConnectPortsInput): string {
    const validated = ConnectPortsInputSchema.parse(input);
    const { id, sourceItemId, sourcePort, targetItemId, targetPort, config } = validated;

    // `id` sits at the TOP level of the tool's input but belongs inside the
    // engine's config object, which is where Connector reads it from. Merged
    // here rather than asking callers to nest it, since every other style
    // option they pass is nested and the id is not a style.
    const merged = id ? { ...(config ?? {}), id } : config;
    const configStr = merged ? JSON.stringify(merged, null, 2) : '{}';

    return `
// Connect ports: ${oneLine(sourceItemId)}:${oneLine(sourcePort)} -> ${oneLine(targetItemId)}:${oneLine(targetPort)}
const sourceItem = app.getItemById(${jsLiteral(sourceItemId)});
const targetItem = app.getItemById(${jsLiteral(targetItemId)});

if (!sourceItem) throw new Error('Source item not found: ' + ${jsLiteral(sourceItemId)});
if (!targetItem) throw new Error('Target item not found: ' + ${jsLiteral(targetItemId)});

const config = ${configStr};
// connectPorts(sourcePort, targetPort, config) takes PORT OBJECTS (gate C8,
// 1.6.19). This passed (item, name, item, name, config): five arguments to a
// three-argument method, so the engine got an item where a port belongs,
// returned null, and connector.data threw. Ports are resolved by name or
// position first; an item with none gets the standard diagram ports.
const __pm = app.diagramSystem.portManager;
const __port = function (item, name) {
  let p = __pm.getPort(item, name);
  if (!p && !(__pm.getPorts(item) || []).length) { app.diagramSystem.addPorts(item); p = __pm.getPort(item, name); }
  return p;
};
const __sp = __port(sourceItem, ${JSON.stringify(sourcePort)});
const __tp = __port(targetItem, ${JSON.stringify(targetPort)});
if (!__sp || !__tp) {
  const __names = function (item) { return (__pm.getPorts(item) || []).map(function (p) { return p.position || p.id; }).join(', '); };
  return { success: false, error: 'no such port: ' + (!__sp ? ${JSON.stringify(sourcePort)} + ' on ' + ${JSON.stringify(sourceItemId)} + ' (has: ' + __names(sourceItem) + ')' : ${JSON.stringify(targetPort)} + ' on ' + ${JSON.stringify(targetItemId)} + ' (has: ' + __names(targetItem) + ')') };
}
const connector = app.diagramSystem.connectPorts(__sp, __tp, config);
if (!connector) { return { success: false, error: 'the diagram system did not create the connector' }; }
const connectorId = connector.id || connector.data?.registryId;
app.historyManager.saveState();

({ connectorId, sourceItemId: ${jsLiteral(sourceItemId)}, sourcePort: ${jsLiteral(sourcePort)}, targetItemId: ${jsLiteral(targetItemId)}, targetPort: ${jsLiteral(targetPort)} });
`.trim();
  }

  /**
   * Generate code for adding ports to an item
   */
  generateAddPorts(input: AddPortsInput): string {
    const validated = AddPortsInputSchema.parse(input);
    const { itemId, portType, ports, count } = validated;

    // THE SCHEMA PROMISES MORE THAN THE ENGINE HAS. `addPorts(item, type)` takes
    // a type string and lays out that type's port set; there is no per-port
    // placement and no count. The old emitter passed {portType, ports, count}
    // as the second argument, which the engine tried to iterate — "t.forEach is
    // not a function" — so every call failed and the two extra fields looked
    // like they might have worked. Refused by name instead of dropped.
    if (ports !== undefined || count !== undefined) {
      const named = [ports !== undefined && 'ports', count !== undefined && 'count'].filter(Boolean).join(' and ');
      throw new Error(
        `add_ports cannot honour ${named}: this engine lays out a whole port SET by type `
        + `(portType ${jsLiteral(portType)}), with no per-port placement or count. Drop ${named}, or place `
        + 'individual connection points as items and join them with pinepaper_connect.',
      );
    }

    return `
// Add ports to item: ${oneLine(itemId)}
const item = app.getItemById(${jsLiteral(itemId)});
if (!item) throw new Error('Item not found: ' + ${jsLiteral(itemId)});

// The second argument is a TYPE STRING, not a config object. Passing an
// object made the engine iterate it as a list — "t.forEach is not a function".
const result = app.diagramSystem.addPorts(item, ${jsLiteral(portType)});
app.historyManager.saveState();

// addPorts returns the ports it made; older builds returned a count object.
const _added = Array.isArray(result) ? result.length : (result?.portsAdded ?? 0);
({ itemId: ${jsLiteral(itemId)}, portsAdded: _added, portType: ${jsLiteral(portType)} });
`.trim();
  }

  /**
   * Generate code for auto-layout
   */
  generateAutoLayout(input: AutoLayoutInput): string {
    const validated = AutoLayoutInputSchema.parse(input);
    const { layoutType, itemIds, options } = validated;

    const itemIdsStr = itemIds ? JSON.stringify(itemIds) : 'null';
    const optionsStr = options ? JSON.stringify(options, null, 2) : '{}';

    return `
// Apply auto-layout: ${oneLine(layoutType)}
// Wrapped: applyLayout is async, and a bare top-level await only works on the
// governed path. A paren-led IIFE also keeps the trailing-expression capture.
(async function() {
const itemIds = ${itemIdsStr};
const options = ${optionsStr};

// applyLayout(items, type, options) — ITEMS first, and it takes live items
// rather than ids. It is async, and it resolves to undefined: reading
// result.itemsAffected off that throws, which is how a layout that worked
// reported as a crash.
const items = itemIds
  ? itemIds.map((id) => app.getItemById(id)).filter(Boolean)
  : (app.itemRegistry?.getAll?.() ?? []);
if (!items.length) throw new Error('auto_layout found no items to lay out' + (itemIds ? ' for the given itemIds' : ' on the canvas'));

await app.diagramSystem.applyLayout(items, ${jsLiteral(layoutType)}, options);
app.historyManager.saveState();

return { layoutType: ${jsLiteral(layoutType)}, itemsAffected: items.length, success: true };
})();
`.trim();
  }

  /**
   * Generate code for getting available diagram shapes
   */
  generateGetDiagramShapes(input: GetDiagramShapesInput): string {
    const validated = GetDiagramShapesInputSchema.parse(input);
    const { category } = validated;

    const categoryFilter = category ? jsLiteral(category) : 'null';

    return `
// Get available diagram shapes
const category = ${categoryFilter};
// The library is the registry; diagramSystem has no getAvailableShapes.
const _lib = app.diagramSystem?.shapeLibrary;
if (!_lib) throw new Error('app.diagramSystem.shapeLibrary unavailable — update FxTool');
const shapes = category ? _lib.getByCategory(category) : _lib.getAll();

({ shapes, count: shapes.length, category: ${categoryFilter} || 'all' });
`.trim();
  }

  /**
   * Generate code for updating a connector
   */
  generateUpdateConnector(input: UpdateConnectorInput): string {
    const validated = UpdateConnectorInputSchema.parse(input);
    const { connectorId, style, label, labelPosition } = validated;

    return `
// Update connector: ${oneLine(connectorId)}
(function() {
  // CONNECTORS LIVE IN THE DIAGRAM SYSTEM, NOT THE ITEM REGISTRY (gate D1,
  // 1.6.19): getItemById never resolves the id connect returned.
  const __cid = ${JSON.stringify(connectorId)};
  const ds = app.diagramSystem;
  const connector = ds && typeof ds.getConnector === 'function' ? ds.getConnector(__cid) : null;
  if (!connector) return { success: false, error: 'Connector not found: ' + __cid + '. Use the connectorId pinepaper_connect returned.' };
  // updateConnector(id, style) takes the STYLE BAG ITSELF. This passed
  // { style: {...}, label } (gate run 2, 1.6.19), so the engine merged a key
  // named "style" into the connector's style, changed nothing it draws, and
  // the tool reported updated:true over an unchanged connector.
  const style = ${JSON.stringify(style ?? {})};
  const label = ${label === undefined ? 'undefined' : JSON.stringify(label)};
  const labelPosition = ${labelPosition === undefined ? 'undefined' : labelPosition};
  const keys = Object.keys(style);
  if (!keys.length && label === undefined && labelPosition === undefined) {
    return { success: false, error: 'nothing to update: pass style, label or labelPosition' };
  }
  const applied = [];
  if (keys.length) {
    if (typeof ds.updateConnector !== 'function') {
      return { success: false, error: 'this studio has no per-connector update (app.diagramSystem.updateConnector); update the studio' };
    }
    const res = ds.updateConnector(__cid, style);
    if (!res || res.ok === false) return { success: false, error: (res && res.reason) || 'the connector could not be updated' };
    const unchanged = keys.filter(function (k) { return connector.style[k] !== style[k]; });
    if (unchanged.length) return { success: false, error: 'the studio did not take ' + unchanged.join(', ') };
    keys.forEach(function (k) { applied.push('style.' + k); });
  }
  if (label !== undefined || labelPosition !== undefined) {
    connector.setLabel(label !== undefined ? label : connector.label, labelPosition !== undefined ? labelPosition : connector.labelPosition);
    applied.push(label !== undefined ? 'label' : 'labelPosition');
  }
  app.historyManager.saveState();
  // What it now DRAWS, read off the path, so a caller can check rather than trust.
  const p = connector.path;
  return {
    success: true, connectorId: __cid, updated: true, applied: applied,
    drawn: p ? { stroke: p.strokeColor ? p.strokeColor.toCSS(true) : null, width: p.strokeWidth, dash: p.dashArray || [] } : null,
    label: connector.label || null,
  };
})();
`.trim();
  }

  /**
   * Generate code for removing a connector
   */
  generateRemoveConnector(input: RemoveConnectorInput): string {
    const validated = RemoveConnectorInputSchema.parse(input);
    const { connectorId } = validated;

    return `
// Remove connector: ${oneLine(connectorId)}
// Resolved through the diagram system (gate D1, 1.6.19), as update_connector is.
const __cid = ${JSON.stringify(connectorId)};
const connector = (app.diagramSystem && app.diagramSystem.getConnector(__cid)) || app.getItemById(__cid);
if (!connector) throw new Error('Connector not found: ' + __cid);

app.diagramSystem.connectorManager.removeConnector(connector);
app.historyManager.saveState();

({ connectorId: ${jsLiteral(connectorId)}, removed: true });
`.trim();
  }

  /**
   * Generate code for diagram mode control
   */
  generateDiagramMode(input: DiagramModeInput): string {
    const validated = DiagramModeInputSchema.parse(input);
    const { action, mode, shapeType } = validated;

    switch (action) {
      case 'activate':
        return `
// Activate diagram mode
app.diagramSystem.activate();
({ action: 'activate', active: true });
`.trim();

      case 'deactivate':
        return `
// Deactivate diagram mode
app.diagramSystem.deactivate();
({ action: 'deactivate', active: false });
`.trim();

      case 'toggle':
        return `
// Toggle diagram mode
const isActive = app.diagramSystem.toggle();
({ action: 'toggle', active: isActive });
`.trim();

      case 'setMode':
        const modeStr = mode ? jsLiteral(mode) : "'select'";
        const shapeStr = shapeType ? `, ${jsLiteral(shapeType)}` : '';
        return `
// Set diagram tool mode
app.diagramSystem.setMode(${modeStr}${shapeStr});
({ action: 'setMode', mode: ${modeStr}${shapeType ? `, shapeType: ${jsLiteral(shapeType)}` : ''} });
`.trim();

      default:
        return `
// Unknown diagram mode action
throw new Error('Unknown diagram mode action: ' + ${jsLiteral(action)});
`.trim();
    }
  }

  // ===========================================================================
  // AGENT FLOW MODE CODE GENERATORS
  // ===========================================================================

  /**
   * Generate code for starting an agent job
   */
  generateAgentStartJob(input: AgentStartJobInput): string {
    const validated = AgentStartJobInputSchema.parse(input);
    const { name, screenshotPolicy, canvasPreset, clearCanvas, includeOntology } = validated;

    const nameStr = name ? JSON.stringify(name) : 'null';
    const policyStr = screenshotPolicy || 'on_complete';
    const shouldClear = clearCanvas !== false;
    const wantOntology = includeOntology !== false;

    let code = `
// Start agent job
(async function() {
  const jobOptions = {
    name: ${nameStr},
    screenshotPolicy: ${jsLiteral(policyStr)},
    agentMode: true
  };
`;

    if (shouldClear) {
      code += `
  // Clear canvas — uploaded media first (it lives outside the item groups)${MEDIA_PURGE}
  if (app.clearCanvas) {
    app.clearCanvas();
  } else {
    if (app.textItemGroup) app.textItemGroup.removeChildren();
    if (app.patternGroup) app.patternGroup.removeChildren();
    if (app.itemRegistry) app.itemRegistry.clear();
    if (app.relationRegistry) app.relationRegistry.clear();
  }${ID_COUNTER_RESET}
`;
    }

    if (canvasPreset) {
      code += `
  // Set canvas size to preset (platform name → engine preset key)
  app.setCanvasSize(${jsLiteral(canvasPresetFor(canvasPreset))});
  // Allow canvas resize to take effect
  await new Promise(r => setTimeout(r, 50));
`;
    } else {
      code += `
  // BOUND THE BOARD IT REPORTS (gate D57). An UNBOUNDED canvas still answers
  // getCanvasSize with its 1920x1080 fallback, which is what this job reports
  // and what every sizing rule here is relative to; but its stills export the
  // artwork's bounds plus a margin (432x232 for one rectangle), while video
  // exports the board. Fixing it at the size reported makes the two agree.
  let _boundedFrom = null;
  if (app.canvasSize && app.canvasSize.unbounded && typeof app.setCanvasSize === 'function') {
    const _u = app.getCanvasSize ? app.getCanvasSize() : app.canvasSize;
    if (_u && _u.width > 0 && _u.height > 0) {
      const _r = app.setCanvasSize({ width: _u.width, height: _u.height });
      if (!(_r && _r.ok === false)) _boundedFrom = 'unbounded';
    }
  }
`;
    }

    if (wantOntology) {
      code += `
  // Capture initial canvas ontology so the agent has baseline context
  // without a follow-up pinepaper_get_canvas_ontology call. After
  // clearCanvas this is a tiny empty-state payload; with clearCanvas:false
  // it captures whatever's already on the canvas. Older FxTool builds
  // without exportCanvasOntology produce an _ontologyUnavailable: true
  // marker so the agent knows to fall back to pinepaper_get_items.
  let _ontology = null;
  let _ontologyUnavailable = false;
  try {
    if (app.exportCanvasOntology) {
      _ontology = app.exportCanvasOntology();
    } else {
      _ontologyUnavailable = true;
    }
  } catch (e) {
    _ontologyUnavailable = true;
  }
`;
    }

    code += `
  // Return job context with canvas size${oneLine(wantOntology ? ' + initial ontology' : '')}
  const _cs = app.getCanvasSize ? app.getCanvasSize() : { width: 800, height: 600 };
  return {
    success: true,
    jobStarted: true,
    name: ${nameStr},
    screenshotPolicy: ${jsLiteral(policyStr)},
    canvasPreset: ${canvasPreset ? jsLiteral(canvasPreset) : 'null'},
    canvasCleared: ${shouldClear},
    canvasSize: { width: _cs.width || 800, height: _cs.height || 600 }${canvasPreset ? '' : `,
    ...(_boundedFrom ? { note: 'the canvas was unbounded (it exported the artwork, not the board); it is now fixed at ' + (_cs.width || 800) + 'x' + (_cs.height || 600) + ', so stills and video both export that size.' } : {})`}${wantOntology ? `,
    ontology: _ontology,
    ontologyUnavailable: _ontologyUnavailable || undefined` : ''}
  };
})();
`;

    return code.trim();
  }

  /**
   * Generate code for ending an agent job
   */
  generateAgentEndJob(input: AgentEndJobInput): string {
    const validated = AgentEndJobInputSchema.parse(input);
    const { analyzeContent } = validated;
    // includeScreenshot is the published name; takeScreenshot the older one.
    const takeScreenshot = validated.includeScreenshot ?? validated.takeScreenshot;

    const shouldAnalyze = analyzeContent !== false;

    let code = `
// End agent job
(async function() {
  // Close the studio's job (D92). It never reloads.
  try { if (typeof window !== 'undefined' && window.PinePaperAgent && window.PinePaperAgent.endJob) window.PinePaperAgent.endJob(); } catch (_) { /* older studio */ }
  const result = {
    success: true,
    jobEnded: true
  };
`;

    if (shouldAnalyze) {
      code += `
  // Analyze content
  const analysis = {
    hasAnimations: false,
    animationTypes: [],
    colorComplexity: 'simple',
    itemCount: 0,
    canvasSize: { width: 0, height: 0 },
    hasRelations: false,
    relationTypes: [],
    hasGradients: false,
    hasShadows: false,
    hasText: false,
    hasImages: false,
  };

  // THE ARTBOARD, NOT THE BACKING STORE.
  //
  // canvasEl.width and paper.view.size are both in device pixels, so a
  // 1920x1080 artboard was reported as 2233x1472 — measured from production.
  // That is not even the device pixel ratio (a 2233px store in a 924px box is
  // 2.4166), so a caller cannot divide it back out. Anything derived from it
  // is wrong by an unknown factor, and synthetic clicks computed from it miss
  // in silence. getCanvasSize() is the artboard the caller set.
  if (typeof app.getCanvasSize === 'function') {
    const cs = app.getCanvasSize();
    if (cs && cs.width) analysis.canvasSize = { width: cs.width, height: cs.height };
  }
  if (!analysis.canvasSize.width) {
    if (app.canvasSize && app.canvasSize.width) {
      analysis.canvasSize = { width: app.canvasSize.width, height: app.canvasSize.height };
    } else if (app.canvasEl) {
      // Last resort on a studio with neither: a backing-store size is better
      // than zero, and it is flagged so nobody treats it as the artboard.
      analysis.canvasSize = { width: app.canvasEl.width, height: app.canvasEl.height, backingStore: true };
    } else if (paper.view) {
      analysis.canvasSize = { width: paper.view.size.width, height: paper.view.size.height, backingStore: true };
    }
  }

  // Count items and analyze
  const items = app.itemRegistry ? app.itemRegistry.getAll() : [];
  analysis.itemCount = items.length;

  const animationSet = new Set();
  const relationSet = new Set();

  items.forEach(entry => {
    const item = entry.item;
    const data = item.data || {};

    if (entry.type === 'text' || item.className === 'PointText') analysis.hasText = true;
    if (item.className === 'Raster') analysis.hasImages = true;
    // 'none' is what a still item stores (gate C5, 1.6.19): it is not an animation.
    if (data.animationType && data.animationType !== 'none') {
      analysis.hasAnimations = true;
      animationSet.add(data.animationType);
    }
    // Detect keyframe animations (added via app.addAnimation with keyframes array)
    if ((Array.isArray(data.keyframes) && data.keyframes.length > 0) || data.animation || data.keyframeAnimation) {
      analysis.hasAnimations = true;
      animationSet.add('keyframe');
    }
    if (item.fillColor && item.fillColor.gradient) analysis.hasGradients = true;
    if (item.shadowColor || item.shadowBlur) analysis.hasShadows = true;
  });

  // FxTool has no animationManager — animations are detected via item.data.animationType walk above
  // Check timeline for active animations
  if (app.timelineState?.isPlaying || app.animatedItems?.size > 0) {
    analysis.hasAnimations = true;
    animationSet.add('timeline');
  }

  analysis.animationTypes = Array.from(animationSet);

  // Check relations
  if (app.relationRegistry) {
    // getAll() has never existed on the registry, so this branch always took
    // the empty fallback and every analysis reported NO relations. getStats()
    // is the real accessor and answers both questions directly:
    // associationsByType is keyed by relation type.
    const relStats = typeof app.relationRegistry.getStats === 'function'
      ? app.relationRegistry.getStats()
      : null;
    (Object.keys((relStats && relStats.associationsByType) || {})).forEach(t => relationSet.add(t));
    analysis.relationTypes = Array.from(relationSet);
    analysis.hasRelations = !!relStats && (relStats.activeItems > 0 || analysis.relationTypes.length > 0);
    if (analysis.hasRelations) analysis.hasAnimations = true;
  }

  // Determine color complexity
  if (analysis.hasGradients) {
    analysis.colorComplexity = 'gradient';
  } else if (analysis.itemCount > 20 || analysis.hasShadows) {
    analysis.colorComplexity = 'complex';
  }

  result.analysis = analysis;

  // Generate recommendations
  const recommendations = [];
  if (analysis.hasAnimations) {
    if (analysis.hasGradients || analysis.colorComplexity === 'complex') {
      recommendations.push({ platform: 'web', format: 'webm', confidence: 0.9, reason: 'Animated content with gradients' });
      recommendations.push({ platform: 'instagram', format: 'mp4', confidence: 0.85, reason: 'Social media video' });
    } else {
      recommendations.push({ platform: 'web', format: 'svg', confidence: 0.95, reason: 'Simple animations as SVG' });
      recommendations.push({ platform: 'twitter', format: 'gif', confidence: 0.8, reason: 'Social media GIF' });
    }
  } else {
    if (analysis.colorComplexity === 'simple' && !analysis.hasImages) {
      recommendations.push({ platform: 'web', format: 'svg', confidence: 0.95, reason: 'Vector graphics' });
    } else {
      recommendations.push({ platform: 'instagram', format: 'png', confidence: 0.9, reason: 'High quality static' });
    }
  }
  result.recommendations = recommendations;
`;
    }

    if (takeScreenshot) {
      code += `
  // Capture screenshot
  const canvas = document.querySelector('canvas');
  if (canvas) {
    result.screenshot = canvas.toDataURL('image/png');
  }
`;
    }

    code += `
  return result;
})();
`;

    return code.trim();
  }

  /**
   * Generate code for fast canvas reset
   */
  generateAgentReset(input: AgentResetInput): string {
    const validated = AgentResetInputSchema.parse(input);
    const { canvasPreset, backgroundColor, preserveBackground } = validated;

    let code = `
// Fast canvas reset
(async function() {
`;

    if (!preserveBackground) {
      code += `
  // Clear canvas completely
  if (app.clearCanvas) {
    app.clearCanvas();
  } else {
    if (app.textItemGroup) app.textItemGroup.removeChildren();
    if (app.patternGroup) app.patternGroup.removeChildren();
    if (app.itemRegistry) app.itemRegistry.clear();
    if (app.relationRegistry) app.relationRegistry.clear();
  }${ID_COUNTER_RESET}
`;
    } else {
      code += `
  // Clear items but preserve background
  if (app.textItemGroup) app.textItemGroup.removeChildren();
  if (app.itemRegistry) app.itemRegistry.clear();
  if (app.relationRegistry) app.relationRegistry.clear();${ID_COUNTER_RESET}
`;
    }

    if (canvasPreset) {
      code += `
  // Set canvas to preset (platform name → engine preset key)
  app.setCanvasSize(${jsLiteral(canvasPresetFor(canvasPreset))});
  // Allow canvas resize to take effect
  await new Promise(r => setTimeout(r, 50));
`;
    }

    if (backgroundColor && !preserveBackground) {
      code += `
  // Set background color
  app.setBackgroundColor(${jsLiteral(backgroundColor)});
`;
    }

    code += `
  // Save state
  if (app.historyManager) app.historyManager.saveState();
  const _cs = app.getCanvasSize ? app.getCanvasSize() : { width: 800, height: 600 };
  return { success: true, reset: true, canvasPreset: ${canvasPreset ? jsLiteral(canvasPreset) : 'null'}, canvasSize: { width: _cs.width || 800, height: _cs.height || 600 } };
})();
`;

    return code.trim();
  }

  /**
   * Generate code for batch execute
   */
  generateAgentBatchExecute(input: AgentBatchExecuteInput): string {
    const validated = AgentBatchExecuteInputSchema.parse(input);
    const { atomic } = validated;
    // ring / grid / orbit / stagger / patch become the batch's own ops (batch-macros.ts).
    const operations = expandBatchMacros(validated.operations as Array<Record<string, unknown>>) as typeof validated.operations;
    const isAtomic = atomic !== false;
    // Fold duplicate keyframe_animate targets so a later op can't silently
    // clobber an earlier track (app.addAnimation replaces, never merges).
    const mergePlan = planKeyframeMerges(operations as never);
    // Timeline ops compile here, on the server: the handler refuses a batch whose timeline does not compile before
    // anything runs; a direct caller gets the op's own failure instead.
    const timelines = compileBatchTimelines(operations as never);

    let code = `
// Batch execute ${oneLine(operations.length)} operations
(async function() {
  // An op's own verdict. Deliberately narrow, matching the server-side rule:
  // only an explicit success:false or ok:false is a failure, because most ops
  // return a bare value (an id, a count) and treating a missing field as
  // refusal would fail every one of them.
  const _opFailure = (v) => {
    if (!v || typeof v !== 'object') return null;
    if (v.success !== false && v.ok !== false) return null;
    return (typeof v.error === 'string' && v.error)
      || (typeof v.reason === 'string' && v.reason)
      || 'the operation reported failure without naming a reason';
  };
  // $N is the Nth item THIS batch made (the documented contract): create and group ops take a slot each, in op
  // order (O2, mcp-server#29: a group is an item every later op addresses, and it had no slot). The
  // previous batch's ids are kept only to name the right id when a $N reaches
  // past what this batch has made: picking it silently shifted every $N in a
  // batch that also creates (B115 follow-up).
  const itemIds = [];
  const __createdPatterns = [];
  const __prevBatchIds = ((typeof window !== 'undefined' && window.__pinepaper_batch_item_ids) || []).slice();
  const __ref = function (n) {
    if (itemIds[n] !== undefined) return itemIds[n];
    const prev = __prevBatchIds[n];
    throw new Error('$' + n + ' is item number ' + n + ' THIS batch made (create and group ops are numbered, in op order, from $0), and it has made ' + itemIds.length + ' so far.'
      + (prev ? ' In the previous batch $' + n + ' was ' + prev + ' — pass that id instead.' : ' Put the ops that make it first, or pass the item id.'));
  };
  // A failure names the item, not the "$1" that addressed it; the ref as written when the batch never made it.
  const __refName = function (n) { return itemIds[n] !== undefined ? itemIds[n] : '$' + n; };
  const results = [];
  let success = true;
  // A failure's words, never "undefined" for a thrown non-Error.
  const _why = (e, fb) => (e && typeof e.message === 'string' && e.message.trim()) ? e.message
    : (typeof e === 'string' && e.trim()) ? e : fb;
  // THE SCENE LINT AFTER THE CODE (FxTool lintScene().warnings): what the scene will show wrong without anything
  // failing (a centred title that runs out of the frame). Carried out under __ppLint; the server moves it beside the
  // result. A studio without lintScene says nothing.
  const __ppLintNow = function () {
    try {
      if (typeof app === 'undefined' || !app || typeof app.lintScene !== 'function') return [];
      const r = app.lintScene({ warningsOnly: true });
      return r && Array.isArray(r.warnings) ? r.warnings : [];
    } catch (e) {
      return [{ code: 'LINT_FAILED', severity: 'info', message: 'the scene lint could not run: ' + ((e && typeof e.message === 'string' && e.message) || 'no reason given') }];
    }
  };
  // Every failed op as { step, itemId, reason }, beside the per-op results.
  const _failures = () => results.filter((r) => !r.success).map((r) => ({ step: r.step, itemId: r.itemId, reason: r.reason }));
  // ONE UNDO SNAPSHOT FOR THE BATCH, NOT ONE PER OP. Each create saved a full-project snapshot
  // (exportJSON), so a batch on a big scene cost O(items) per op: 200 creates on 2,000 items took
  // 14 s against 0.76 s for the bare creates. History batch mode skips the per-op saves; the batch
  // saves once at the end, as it always did.
  const __hm = app.historyManager && app.historyManager.beginBatch ? app.historyManager : null;
  if (__hm) __hm.beginBatch();
  let __hmOpen = !!__hm;
  const __hmEnd = () => {
    if (__hmOpen) { __hmOpen = false; __hm.endBatch(false); }
    // Bulk creates skipped their redraws: one for the batch.
    try { if (typeof paper !== 'undefined' && paper.view) paper.view.draw(); } catch (_) { /* the frame loop draws */ }
  };

  try {
  // ONE WRAPPER FOR EVERY OP.
  // Not throwing is not succeeding: an op that RETURNS { success: false } (a guard that found a facade missing, a
  // preset the engine does not have) raises nothing, and was recorded as a success. Atomic: throw WITHOUT
  // recording and let the catch record it once (doing both put two entries in for one failed op).
  const __op = async (index, type, step, opItem, claims, fn) => {
    try {
      const result = await fn();
      const failed = _opFailure(result);
      if (failed) {
        const itemId = (result && typeof result.itemId === 'string') ? result.itemId : opItem();
        ${isAtomic ? "const e = new Error(failed); e.itemId = itemId; throw e;" : "results.push({ index, success: false, step, itemId, reason: failed, error: failed, result }); success = false;"}
      } else {
        results.push({ index, success: true, result });
        if (claims && result && result.itemId) itemIds.push(result.itemId);
      }
    } catch (opError) {
      const r = _why(opError, 'operation ' + index + ' (' + type + ') threw with no message');
      results.push({ index, success: false, step, itemId: (opError && typeof opError.itemId === 'string') ? opError.itemId : opItem(), reason: r, error: r });
      ${isAtomic ? 'throw opError;' : 'success = false;'}
    }
  };

`;

    operations.forEach((op, index) => {
      const opCode = op.type === 'timeline'
        ? (timelines.plans.has(index)
          ? emitTimelineOpBody(timelines.plans.get(index) as TimelinePlan, (t) => (t.startsWith('$') ? `__ref(${t.substring(1)})` : JSON.stringify(t)))
          : `return { success: false, error: ${JSON.stringify(timelines.errors.filter((e) => e.path.startsWith(`operations[${index}]`)).map((e) => `${e.path}: ${e.message}`).join('; ') || 'the timeline did not compile')} };`)
        : this.generateBatchOperationCode(op, index, mergePlan);
      // $N variable references are documented as "items CREATED in earlier
      // operations" — only `create` results may extend the itemIds array.
      // animate/keyframe_animate/modify/delete also return { itemId } (the
      // TARGET's id), and unconditionally pushing those shifted every later
      // $N reference: a batch of [create ×5, keyframe_animate ×5, create ×5,
      // keyframe_animate ×5] silently re-animated the FIRST five items and
      // left the second five without keyframes (mis-oriented/mis-animated
      // vehicles, 2026-07-30). A `group` MAKES an item (the group), so it
      // claims a slot too (O2, mcp-server#29): [create, create, group,
      // keyframe_animate "$2"] keys the group.
      const claimsItemSlot = op.type === 'create' || op.type === 'group';
      // The item this op acts on, for a failure's itemId: its own id field, else what its result names.
      const o = op as Record<string, unknown>;
      const opItem = [o.itemId, o.targetId, o.sourceId, o.id].find((v) => typeof v === 'string') ?? null;
      const opItemJs = typeof opItem === 'string' && /^\$\d+$/.test(opItem) ? `__refName(${opItem.slice(1)})` : JSON.stringify(opItem);
      const opStep = typeof o._step === 'string' ? `op ${index}: ${o._step}` : `op ${index} (${op.type})`;
      // The wrapper is the shared __op helper (emitted once, below the history batch), not a copy per op: the
      // copied try/catch and its comments were ~1.5 KB of every op, 4.8 MB of code for 2,000 creates.
      code += `
    // Operation ${oneLine(index)}: ${oneLine(op.type)}
    await __op(${index}, ${JSON.stringify(op.type)}, ${JSON.stringify(opStep)}, () => ${opItemJs}, ${claimsItemSlot}, async () => {
        ${opCode}
    });
`;
    });

    code += `
    // Save state
    __hmEnd();
    if (app.historyManager) app.historyManager.saveState();

    const _cs = app.getCanvasSize ? app.getCanvasSize() : { width: 800, height: 600 };
    // Name WHICH ops failed on the result itself. A caller reading a failed
    // 60-op batch should not have to scan sixty entries to learn that op 41
    // could not find a preset.
    const _failed = results.filter((r) => !r.success);
    // A batch that created nothing keeps the previous batch's ids on record.
    if (typeof window !== 'undefined' && itemIds.length) {
      window.__pinepaper_batch_item_ids = itemIds;
    }
    return { success, itemIds, results, operationCount: ${operations.length},
      failedCount: _failed.length,
      ...(_failed.length ? { error: _failed.map((r) => 'op ' + r.index + ': ' + r.error).join('; '), failures: _failures() } : {}),
      canvasSize: { width: _cs.width || 800, height: _cs.height || 600 }, ...((function () { const l = __ppLintNow(); return l.length ? { __ppLint: l } : {}; })()) };
  } catch (e) {
    __hmEnd();
    ${isAtomic ? `for (let __pi = __createdPatterns.length - 1; __pi >= 0; __pi--) {
      try { if (typeof app.removePattern === 'function') app.removePattern(__createdPatterns[__pi]); } catch (_) {}
    }` : ''}
    // A batch that created nothing keeps the previous batch's ids on record.
    if (typeof window !== 'undefined' && itemIds.length) {
      window.__pinepaper_batch_item_ids = itemIds;
    }
    const _cs = app.getCanvasSize ? app.getCanvasSize() : { width: 800, height: 600 };
    const __fails = _failures();
    const __reason = _why(e, 'the batch failed with no message');
    return { success: false, error: __reason, itemIds, results, operationCount: ${operations.length},
      failures: __fails.length ? __fails : [{ step: 'batch', itemId: null, reason: __reason }],
      canvasSize: { width: _cs.width || 800, height: _cs.height || 600 }, ...((function () { const l = __ppLintNow(); return l.length ? { __ppLint: l } : {}; })()) };
  }
})();
`;

    return code.trim();
  }

  /**
   * Generate code for a single batch operation
   */
  private generateBatchOperationCode(op: z.infer<typeof AgentBatchExecuteInputSchema>['operations'][0], index: number, mergePlan?: KeyframeMergePlan): string {
    switch (op.type) {
      case 'create': {
        // THE SAME CREATE AS create_item, NOT A SECOND ONE.
        //
        // This case was its own app.create call, and every create_item fix since
        // — fontWeight / leading, font loading, countdown content, no-fill,
        // dashes, lifetimes, the unread-property report — passed it by: a batch
        // read fontWeight 700 back as normal and a countdown stayed at 00:10
        // for a 12 s MP4 (round 8 DD, 1.67). It now runs generateCreateItemCode,
        // the exact emitter create_item uses, adapted to return its result
        // inside this op's function.
        const anyOp = op as Record<string, unknown>;
        let pos = op.position;
        if (!pos && (typeof anyOp.x === 'number' || typeof anyOp.y === 'number')) {
          pos = { x: (anyOp.x as number) ?? 400, y: (anyOp.y as number) ?? 300 };
        }
        if (!pos) {
          pos = { x: 400, y: 300 };
        }
        const opProps = { ...(op.properties || {}) } as Record<string, unknown>;
        const batchKeys = new Set([
          'type', 'itemType', 'position', 'properties', 'screenSpace', 'stepTiming', 'counter',
          'itemId', 'itemIds', 'groupName', 'animationType', 'animationOptions',
          'sourceId', 'targetId', 'relationType', 'relationOptions',
          'backgroundColor', 'generatorName', 'generatorParams', 'generatorRegion',
          'width', 'height', 'preset', 'keyframes', 'duration', 'loop',
          'maskPreset', 'maskType', 'maskOptions', 'effectType', 'effectParams',
          'action', 'time', 'append', '_step'
        ]);
        for (const [k, v] of Object.entries(anyOp)) {
          if (!batchKeys.has(k) && v !== undefined && opProps[k] === undefined) {
            opProps[k] = v;
          }
        }
        if (opProps.content === undefined && opProps.text !== undefined) {
          opProps.content = opProps.text;
        }
        if (opProps.fillColor === undefined && opProps.color !== undefined) {
          opProps.fillColor = opProps.color;
        }
        const opSetters = takeItemSetters(opProps, { screenSpace: op.screenSpace, stepTiming: op.stepTiming, counter: op.counter });
        const createProps = withRadiusAxes(opProps);
        const opBrand = { ...opProps };
        delete opProps.noBrand;
        const returning = asBulkCreate(asReturningBody(withBrandDefaults(generateCreateItemCode(op.itemType as ItemType, pos, { ...opProps }, undefined, op.position !== undefined || typeof anyOp.x === 'number' || typeof anyOp.y === 'number'), op.itemType as string, opBrand)));
        let createCode = `${hasItemSetters(opSetters) ? `\n${itemSettersPreflightJs(opSetters)}` : ''}
const __created = await (async function() {
${returning}
})();${hasItemSetters(opSetters) ? `
if (__created && __created.success !== false && __created.itemId) {
${itemSettersApplyJs(opSetters, '__created.itemId', '__created')}
}` : ''}`;
        // Coordinate-built items (path from segments/pathData, line/arc from
        // from/through/to) derive their geometry from those coordinates and
        // IGNORE params.position — so `create` at a point silently produced an
        // item at its raw coordinates instead. Re-seat it after create when the
        // caller explicitly asked for a position. Guarded on an explicit
        // op.position so absolute-coordinate geometry (the common case, which
        // passes no position) is never snapped to the injected default.
        if ((op.position || typeof anyOp.x === 'number' || typeof anyOp.y === 'number') && isCoordinateBuilt(op.itemType, createProps)) {
          createCode += `
// create() builds this item type from its own coordinates and ignores
// params.position — apply the caller's explicit position after the fact.
const __it = __created && __created.itemId ? app.getItemById(__created.itemId) : null;
if (__it && __it.position) __it.position = new paper.Point(${pos.x}, ${pos.y});`;
        }
        createCode += `
return __created;
`;
        return createCode;
      }

      case 'modify': {
        const itemRef = batchRef(op.itemId);
        // modify_item's own emitter, as create is create_item's (see above):
        // the batch's modifyItem call missed text styles, font loading, audio
        // level, no-fill, lifetimes, smoothing and the unread-property report.
        // The emitter embeds the id as a literal; a batch ref ($N) is only known
        // at run time, so it is generated with a placeholder and the runtime
        // variable put in its place.
        // A TOP-LEVEL position moves the item, as it places one on create (#42: it reported modified:true and the
        // item stayed put; only properties were read). properties.x / y / position, when given, win.
        const modProps: Record<string, unknown> = { ...((op.properties || {}) as Record<string, unknown>) };
        const pos = op.position as unknown;
        const hasOwn = modProps.x !== undefined || modProps.y !== undefined || modProps.position !== undefined;
        if (pos !== undefined && !hasOwn) {
          const [px, py] = Array.isArray(pos) ? pos : [(pos as { x?: unknown }).x, (pos as { y?: unknown }).y];
          if (typeof px === 'number') modProps.x = px;
          if (typeof py === 'number') modProps.y = py;
        }
        if (!Object.keys(modProps).length) {
          return `
return { success: false, itemId: ${itemRef}, error: 'modify changes nothing: pass properties ({"x": 700}, {"fillColor": "#f00"}) or a top-level position.' };
`;
        }
        const single = generateModifyItemCode('__MID__', modProps).trim()
          .replace(/"__MID__"/g, '__mid')
          .replace(/__MID__/g, "' + __mid + '")
          .replace(/;\s*$/, '');
        // A NAME PATTERN ("accent-*") CHANGES EVERY ITEM NAMED LIKE IT, IN ONE OP. A two-value edit across a row of
        // items was one op per item, or a rebuild; the relation op already bound a pattern this way.
        if (typeof op.itemId === 'string' && op.itemId.includes('*') && !/^\$\d+$/.test(op.itemId)) {
          return `
const __pat = ${jsLiteral(op.itemId)};
const __segs = __pat.split('*');
const __like = function(n) {
  if (typeof n !== 'string') return false;
  let p = 0;
  for (let i = 0; i < __segs.length; i++) {
    const sg = __segs[i];
    if (i === 0) { if (n.indexOf(sg) !== 0) return false; p = sg.length; }
    else if (i === __segs.length - 1) return sg === '' || (n.length - sg.length >= p && n.lastIndexOf(sg) === n.length - sg.length);
    else { const k = n.indexOf(sg, p); if (k < 0) return false; p = k + sg.length; }
  }
  return n.length === p;
};
const __entries = app.itemRegistry && typeof app.itemRegistry.getAll === 'function' ? app.itemRegistry.getAll() : [];
const __hits = __entries.filter(function(e) { const it = (e && e.item) || {}; return __like(it.name || e.name || (it.data && it.data.name)); }).map(function(e) { return e.id || e.itemId; });
if (!__hits.length) return { success: false, itemId: __pat, error: 'no item has a name matching ' + JSON.stringify(__pat) + ', so nothing was changed. pinepaper_get_items lists the names.' };
const __done = [];
const __failed = [];
for (const __mid of __hits) {
  const __r = await ${single};
  if (__r && __r.success !== false) __done.push(__mid); else __failed.push({ itemId: __mid, error: (__r && __r.error) || 'not modified' });
}
return { success: __failed.length === 0, pattern: __pat, modified: __done.length > 0, count: __done.length, itemIds: __done, ...(__failed.length ? { failed: __failed, error: __failed.length + ' of ' + __hits.length + ' items matching ' + JSON.stringify(__pat) + ' were not changed: ' + __failed[0].error } : {}) };
`;
        }
        return `
const __mid = ${itemRef};
if (app.itemRegistry && app.itemRegistry.getItem && !app.itemRegistry.getItem(__mid) && typeof app.getItemsByName === 'function') {
  // A NAME HELD BY SEVERAL ITEMS is refused, not resolved: getItemById answers
  // the first holder, so a patch by name would change whichever came first.
  const __held = app.getItemsByName(__mid) || [];
  if (__held.length > 1) {
    return { success: false, itemId: __mid, error: __held.length + ' items are named ' + JSON.stringify(__mid) + ' (' + __held.map(function (h) { return (h && h.data && h.data.id) || '?'; }).join(', ') + '); pass one of their ids.' };
  }
}
const __r = await ${single};
if (__r && __r.success !== false) __r.modified = true;
return __r;
`;
      }

      case 'animate':
        const animItemRef = batchRef(op.itemId);
        const animOpts = JSON.stringify(op.animationOptions || {});
        return `
const targetId = ${animItemRef};
const item = app.getItemById(targetId);
if (!item) throw new Error('Item not found: ' + targetId);
app.animate(item, { animationType: ${JSON.stringify(String(op.animationType))}, ...${animOpts} });
return { itemId: targetId, animationType: ${JSON.stringify(String(op.animationType))}${(() => { const w = animationOptionWarning(op.animationOptions); return w ? `, ignoredOptions: ${jsLiteral(unreadKeys(ANIMATION_OPTION_KEYS, op.animationOptions))}, warning: ${jsLiteral(w)}` : ''; })()} };
`;

      case 'relation':
        const srcRef = batchRef(op.sourceId);
        const tgtRef = batchRef(op.targetId);
        const relOpts = JSON.stringify(op.relationOptions || {});
        const fireIf = relationSpecProblem(op.relationType, op.relationOptions, op.targetId);
        // Target-less step_active: refused in the page, only on a studio that would drop it (targetlessStepProblem).
        const stepNoTarget = targetlessStepProblem(op.relationType, op.targetId);
        const stepGuard = (stepNoTarget ? `if (!${STEP_ACTIVE_TARGETLESS_JS}) throw new Error(${jsLiteral('on_event_step_active: ' + stepNoTarget)});\n` : '')
          // An easing name the studio lacks, as pinepaper_add_relation refuses it.
          + relationEasingGuardJs(op.relationType, op.relationOptions);
        if (fireIf) return `
throw new Error(${JSON.stringify(String(op.relationType) + ': ' + fireIf)});
`;
        // No targetId is a relation on the item alone (the engine takes a null target, as staggered_with does); a
        // custom relation whose compute ignores the target needed a stand-in before.
        const noTarget = op.targetId === undefined || op.targetId === null || op.targetId === '';
        // A NAME PATTERN AND AN UPDATE (mcp-server#37). sourceId "dot-*" binds every item named like it, in name
        // order (dot-2 before dot-10), each with index and count added to its params, so "12 → 20 dots" is
        // adding members. update: true changes the params of the relation already bound instead of adding one.
        const glob = typeof op.sourceId === 'string' && op.sourceId.includes('*') && !op.sourceId.startsWith('$');
        if (glob || op.update === true) {
          const type = jsLiteral(String(op.relationType));
          const members = glob
            ? `const __re = new RegExp(${jsLiteral('^' + String(op.sourceId).split('*').map((p) => p.replace(/[.+?^${}()|[\]\\]/g, '\\$&')).join('.*') + '$')});
const __members = app.itemRegistry.getAll()
  .map((e) => ({ id: e.id || e.itemId, name: (e.item && ((e.item.data && e.item.data.name) || e.item.name)) || '' }))
  .filter((m) => __re.test(m.name))
  .sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
if (!__members.length) throw new Error('no item is named like ' + ${jsLiteral(op.sourceId)} + ': name items with properties.name');`
            : `const __members = [{ id: ${srcRef} }];
if (!app.getItemById(__members[0].id)) throw new Error('Source not found: ' + __members[0].id);`;
          // A COLLECTION RULE IS DECLARED ONCE OVER THE SET (PHASEWAVE32, RINGFORM33). phase_wave, ring_forming
          // and flock take their members from params.members (or a group's children) and space them by rank in
          // that list; one relation per item gave each a set of one, so every disc took slot 0 (all at phase 0,
          // all on the angle-0 point of the ring). Bound once, on the first match, with the matches as members.
          const rel = String(op.relationType);
          const relParams = (op.relationOptions ?? {}) as Record<string, unknown>;
          if (glob && op.update !== true && COLLECTION_RELATIONS.has(rel)) {
            // ring_forming centres on the source's own bounds by default, and the source is a member that
            // moves: the centre is fixed at the members' centre as bound, unless a target or center was given.
            const ringCentre = rel === 'ring_forming' && noTarget && relParams.center === undefined;
            return `
${members}
const targetId = ${noTarget ? 'null' : tgtRef};
const target = ${noTarget ? 'null' : 'app.getItemById(targetId)'};
${noTarget ? '' : "if (!target) throw new Error('Target not found: ' + targetId);\n"}const __ids = __members.map((m) => m.id);
const __p = Object.assign({}, ${relOpts}${relParams.members === undefined ? ', { members: { ids: __ids } }' : ''});
${ringCentre ? `{
  let __b = null;
  __ids.forEach((id) => { const it = app.getItemById(id); if (it && it.bounds) __b = __b ? __b.unite(it.bounds) : it.bounds.clone(); });
  if (__b) __p.center = { x: __b.center.x, y: __b.center.y };
}
` : ''}const __src = app.getItemById(__ids[0]);
const __existing = app.relationRegistry && app.relationRegistry.getAssociations
  && app.relationRegistry.getAssociations(__ids[0], ${type}).some((a) => a.target === targetId || (targetId === null && a.target == null));
const ok = (__existing && typeof app.modifyRelationParams === 'function')
  ? (app.modifyRelationParams(__ids[0], targetId, ${type}, __p) || (targetId === null && app.modifyRelationParams(__ids[0], undefined, ${type}, __p)))
  : app.addRelation(__src, target, ${type}, __p);
if (!ok) {
  const __why = ${relationRefusalReasonJs(type)};
  return { success: false, relationType: ${type}, sourceIds: [__ids[0]], error: 'the studio refused the ' + ${type} + ' relation over ' + __ids.length + ' members — nothing was bound' + (__why ? ': ' + __why : '.') };
}
return { success: true, relationType: ${type}, bound: [__ids[0]], members: __ids, count: __ids.length, targetId${ringCentre ? ', center: __p.center' : ''}${relationOptionFields(op.relationType, op.relationOptions, 'optionWarning', ['members'])} };
`;
          }
          return `
${stepGuard}${members}
const targetId = ${noTarget ? 'null' : tgtRef};
const target = ${noTarget ? 'null' : 'app.getItemById(targetId)'};
${noTarget ? '' : "if (!target) throw new Error('Target not found: ' + targetId);\n"}${op.update === true ? "if (typeof app.modifyRelationParams !== 'function') throw new Error('this studio cannot change a bound relation (app.modifyRelationParams): update PinePaper Studio');\n" : ''}const __done = [], __failed = [];
__members.forEach((m, i) => {
  const __p = Object.assign({}, ${relOpts}${glob ? `, { index: i, count: __members.length, pattern: ${jsLiteral(op.sourceId)} }` : ''});
  const ok = ${op.update === true
    ? `app.modifyRelationParams(m.id, targetId, ${type}, __p) || (targetId === null && app.modifyRelationParams(m.id, undefined, ${type}, __p))`
    : glob
      // Already bound (a re-run after adding members): its params change, so index and count follow the new set.
      ? `((app.relationRegistry && app.relationRegistry.getAssociations(m.id, ${type}).some((a) => a.target === targetId || (targetId === null && a.target == null)) && typeof app.modifyRelationParams === 'function')
      ? (app.modifyRelationParams(m.id, targetId, ${type}, __p) || (targetId === null && app.modifyRelationParams(m.id, undefined, ${type}, __p)))
      : app.addRelation(app.getItemById(m.id), target, ${type}, __p))`
      : `app.addRelation(app.getItemById(m.id), target, ${type}, __p)`};
  (ok ? __done : __failed).push(m.id);
});
if (!__done.length) {
  const __why = ${op.update === true ? `'no ' + ${type} + ' relation is bound from ' + __failed.join(', ') + (targetId === null ? '' : ' to ' + targetId) + ' to change: bind it first (a relation op without update)'` : relationRefusalReasonJs(type)};
  return { success: false, relationType: ${type}, sourceIds: __failed, error: ${op.update === true ? '__why' : `'the studio refused the ' + ${type} + ' relation for ' + __failed.join(', ') + ' — nothing was bound' + (__why ? ': ' + __why : '.')`} };
}
return { success: true, relationType: ${type}, ${op.update === true ? 'updated' : 'bound'}: __done, targetId${glob ? ', count: __members.length' : ''}${relationOptionFields(op.relationType, op.relationOptions, 'optionWarning', ['index', 'count', 'pattern'])}, ...(__failed.length ? { failed: __failed, warning: __failed.length + ' of ' + __members.length + ' were not ${op.update === true ? 'changed' : 'bound'}: ' + __failed.join(', ') } : {}) };
`;
        }
        return `
${stepGuard}const sourceId = ${srcRef};
const targetId = ${noTarget ? 'null' : tgtRef};
const source = app.getItemById(sourceId);
const target = ${noTarget ? 'null' : 'app.getItemById(targetId)'};
if (!source) throw new Error('Source not found: ' + sourceId);
${noTarget ? '' : "if (!target) throw new Error('Target not found: ' + targetId);\n"}const __relOpts = ${relOpts};
${eventNameResolveJs(op.relationType, '__relOpts')}
const relationId = app.addRelation(source, target, ${JSON.stringify(String(op.relationType))}, __relOpts);
// NOT BOUND IS NOT A SUCCESS (owner rule 1, B119). addRelation answers false
// when it refuses — spring_follow "not loaded yet" — and this op returned
// { relationId: false } with nothing marking it failed, so the batch said
// success over a relation that does not exist.
if (!relationId) {
  const __why = ${relationRefusalReasonJs(jsLiteral(op.relationType))};
  return { success: false, relationId: false, sourceId, targetId, relationType: ${JSON.stringify(op.relationType)},
    error: 'the studio refused the ' + ${JSON.stringify(op.relationType)} + ' relation between ' + sourceId + ' and ' + targetId + ' — nothing was bound' + (__why ? ': ' + __why : '.') };
}
const __reply = { relationId, sourceId, targetId, relationType: ${JSON.stringify(String(op.relationType))}${relationOptionFields(op.relationType, op.relationOptions, 'warning')} };
${EV_MERGE_JS('__reply')}
return __reply;
`;

      case 'delete':
        const delRef = batchRef(op.itemId);
        return `
const targetId = ${delRef};
const item = app.getItemById(targetId);
if (!item) throw new Error('Item not found: ' + targetId);
item.remove();
if (app.itemRegistry) app.itemRegistry.unregister(targetId);
return { itemId: targetId, deleted: true };
`;

      case 'group': {
        // Resolve each ref ($N → itemIds[N]; literal → quoted id) into a JS array.
        const refs = (op.itemIds || []).map((ref) =>
          batchRef(ref),
        );
        const idsArrayExpr = `[${refs.join(', ')}]`;
        const nameExpr = op.groupName !== undefined ? JSON.stringify(op.groupName) : 'undefined';
        // Returns { groupId, itemId }: the group takes the next $N slot (O2), as a create does.
        return `
return (function() {${this.groupCodeBody(idsArrayExpr, nameExpr)}
})();
`;
      }

      case 'set_background':
        const bgColor = op.backgroundColor || (op as any).color || (op.properties as any)?.backgroundColor || (op.properties as any)?.color || '#000000';
        return `
app.setBackgroundColor(${JSON.stringify(String(bgColor))});
return { success: true, backgroundColor: ${JSON.stringify(String(bgColor))} };
`;

      case 'execute_generator':
        const genName = op.generatorName || 'drawSunburst';
        const genParams = JSON.stringify(aliasGeneratorParams(genName, (op.generatorParams || {}) as Record<string, unknown>));
        return `${emitGeneratorRun(genName, genParams, op.generatorRegion as GeneratorRegion | undefined)}
`;

      case 'set_canvas_size': {
        const w = op.width || 1080;
        const h = op.height || 1080;
        const sizeArg = op.preset ? JSON.stringify(op.preset) : `{ width: ${w}, height: ${h} }`;
        return `
// Read the verdict, as the standalone tool now does: an unknown preset or an
// out-of-range dimension is refused by name, and reporting the size we ASKED
// for left the batch claiming a resize that never happened.
const _cs = app.setCanvasSize(${sizeArg});
if (_cs && _cs.ok === false) {
  return { success: false, error: _cs.reason || 'the canvas size was refused',
    ...(_cs.known ? { knownPresets: _cs.known } : {}) };
}
await new Promise(r => setTimeout(r, 50));
return { success: true, width: (_cs && _cs.width) || ${w}, height: (_cs && _cs.height) || ${h} };
`;
      }

      case 'keyframe_animate': {
        // Folded into an earlier op on the same target (see planKeyframeMerges).
        const foldTarget = mergePlan?.foldedInto.get(index);
        if (foldTarget !== undefined) {
          return `
// Keyframes merged into operation ${oneLine(foldTarget)} (same target). A keyframe track
// is replaced wholesale, so emitting both here would silently drop one.
return { itemId: ${batchRef(op.itemId)}, merged: true, mergedInto: ${foldTarget} };
`;
        }
        const mergedPayload = mergePlan?.merged.get(index);
        const rawItemId = String(op.itemId ?? op.id ?? (op.properties as any)?.itemId ?? (op.properties as any)?.id);
        const kfItemRef = batchRef(rawItemId);
        const kfSource = mergedPayload
          ? mergedPayload.keyframes
          : (op.keyframes || (op.properties && (op.properties as any).keyframes) || ((op as any).params && (op as any).params.keyframes) || []);
        const kfJson = JSON.stringify(normalizeKeyframePositions(kfSource as never));
        const kfDuration = mergedPayload
          ? mergedPayload.duration
          : (op.duration || (op.properties as any)?.duration || ((kfSource as any[]).length ? Math.max(...(kfSource as any[]).map((k) => Number(k.time) || 0)) : 5));
        const kfLoop = mergedPayload ? mergedPayload.loop : (op.loop ?? (op.properties as any)?.loop ?? false);
        // Same contract as pinepaper_keyframe_animate: replace unless append.
        // mode: 'merge' is the studio's spelling (its keyframe_track_replaced
        // warning names it), so it means append here too (B147).
        const kfAppend = (op as { append?: boolean }).append === true || (op.properties as any)?.append === true
          || (op as { mode?: unknown }).mode === 'merge' || (op.properties as any)?.mode === 'merge';
        // Batch ops are passthrough, so these arrive unvalidated: numbers only, and timeUnits from its enum.
        const kfExtra: string[] = [];
        for (const key of ['timeOffset', 'clipInPoint', 'clipOutPoint'] as const) {
          const v = Number((op as any)[key]);
          if ((op as any)[key] !== undefined && Number.isFinite(v)) kfExtra.push(`${key}: ${v}`);
        }
        // Seconds unless the op says ms: the studio's own guess read every time as ms once one passed 100 (GRIEF).
        const kfUnitsGiven = (op as any).timeUnits === 'seconds' || (op as any).timeUnits === 'ms';
        const kfUnits = kfUnitsGiven ? (op as any).timeUnits : 'seconds';
        kfExtra.push(`timeUnits: ${jsLiteral(kfUnits)}`);
        const kfLast = Math.max(0, ...((kfSource || []) as any[]).map((k) => Number(k && k.time) || 0), Number(kfDuration) || 0);
        const kfUnitsNote = !kfUnitsGiven && kfLast > 100
          ? `, timeUnitsNote: ${JSON.stringify(`times are read as seconds: the track ends at ${kfLast} s (${(kfLast / 60).toFixed(1)} min). If you meant milliseconds, pass timeUnits: 'ms'.`)}`
          : '';
        const kfExtraStr = kfExtra.length > 0 ? `, ${kfExtra.join(', ')}` : '';
        const kfGuard = keyTimeGuard({ target: 'targetId', item: '_kfItem', keyframes: (kfSource || []) as Keyframe[], timeUnits: kfUnits as 'seconds' | 'ms',
          append: kfAppend, timeOffsetGiven: (op as any).timeOffset !== undefined, loop: kfLoop,
          opts: { duration: kfDuration, loop: kfLoop, ...(kfAppend ? { mode: 'merge' } : {}) }, duration: kfDuration });
        const kfTextKeysJs = unanimatedTextKeysJs(((kfSource || []) as any[]).flatMap((k) => Object.keys((k as { properties?: object }).properties ?? {})));
        const kfFilterKeysJs = unanimatedFilterKeysJs(((kfSource || []) as any[]).flatMap((k) => Object.keys((k as { properties?: object }).properties ?? {})));
        const kfTextCheck = `\nconst _kfIgnored = ${kfTextKeysJs || '[]'};\nconst _kfFilterIgnored = ${kfFilterKeysJs};`;
        const kfIgnored = `, ...(_kfIgnored.length || _kfFilterIgnored.length ? { ignoredProperties: _kfIgnored.concat(_kfFilterIgnored), warning: [_kfIgnored.length ? _kfIgnored.join(', ') + ${UNANIMATED_TEXT_KEYS_SENTENCE} : '', _kfFilterIgnored.length ? _kfFilterIgnored.join(', ') + ${UNANIMATED_FILTER_KEYS_SENTENCE} : ''].filter(Boolean).join(' ') } : {})`;
        return `
const targetId = ${kfItemRef};
const _target = (app.getItemById && app.getItemById(targetId))
  || (app.itemRegistry && app.itemRegistry.get && app.itemRegistry.get(targetId));
if (!_target) {
  return { success: false, itemId: targetId, error: 'Item not found: ' + targetId };
}
const _kfItem = _target.item || _target;
const _prevKeys = (_kfItem.data && Array.isArray(_kfItem.data.keyframes)) ? _kfItem.data.keyframes.length : 0;
${missingEasingsJs((kfSource || []) as unknown[], ', itemId: targetId')}
${kfGuard.before}
app.addAnimation(targetId, ${kfJson}, { duration: ${kfDuration}, loop: ${kfLoop}${kfAppend ? ", mode: 'merge'" : ''}${kfExtraStr} });${kfGuard.after}
${deadKeysJs('_deadKeys')}${kfTextCheck}
return { success: true, itemId: targetId, duration: ${kfDuration}, loop: ${kfLoop}${kfAppend ? ', append: true' : ''}${kfGuard.field}${keyframeResultNotes(kfSource as never, { append: kfAppend, itemExpr: 'targetId' })}${kfAppend ? '' : `, ...(_prevKeys ? { track: { replaced: true, previousKeys: _prevKeys, note: 'the item already had a keyframe track; this op replaced it. To add keys to it instead, pass append: true.' } } : {})`}${kfUnitsNote}${kfIgnored}, ...(_deadKeys || {}) };
`;
      }

      case 'apply_mask': {
        const maskItemRef = batchRef(op.itemId);
        const maskOpts = JSON.stringify(op.maskOptions || {});
        const preset = op.maskPreset || op.maskType || 'wipeLeft';
        return `
const targetId = ${maskItemRef};
const item = app.getItemById(targetId);
if (!item) throw new Error('Item not found: ' + targetId);
if (!app.applyAnimatedMask) throw new Error('Mask system not available');
const maskedGroup = app.applyAnimatedMask(item, ${jsLiteral(preset)}, ${maskOpts});
const maskRej = maskedGroup && maskedGroup.data && maskedGroup.data.maskAnimationRejected;
if (maskRej) {
  return { success: false, itemId: targetId, error: 'Masked, but animation preset "' + maskRej.requested + '" is unknown — it will NOT animate.', requested: maskRej.requested, known: maskRej.known };
}
return { success: !!maskedGroup, itemId: targetId, preset: ${jsLiteral(preset)} };
`;
      }

      case 'apply_effect': {
        const effItemRef = batchRef(op.itemId);
        const effParams = JSON.stringify(op.effectParams || {});
        return `
const targetId = ${effItemRef};
const item = app.getItemById(targetId);
if (!item) throw new Error('Item not found: ' + targetId);
// PROPAGATE the engine's verdict. This discarded it and returned its own
// shape, so an effect the engine refused — an unknown preset, a facade that
// is not loaded — was recorded as applied. The batch cannot report what the
// op never tells it.
const _eff = app.applyEffect(item, ${jsLiteral(op.effectType || 'sparkle')}, ${effParams});
if (_eff && (_eff.success === false || _eff.ok === false)) {
  return { success: false, itemId: targetId, effectType: ${jsLiteral(op.effectType || 'sparkle')},
    error: _eff.error || _eff.reason || 'the effect was refused without a reason' };
}
return { itemId: targetId, effectType: ${jsLiteral(op.effectType || 'sparkle')} };
`;
      }

      case 'play_timeline': {
        const ptAction = op.action || 'play';
        const ptDuration = op.duration || 5;
        const ptLoop = op.loop ?? false;
        if (ptAction === 'play') {
          return `
app.playKeyframeTimeline(${ptDuration}, ${ptLoop}, { timeUnits: 'seconds' });
return { success: true, action: 'play', duration: ${ptDuration}, loop: ${ptLoop} };
`;
        } else if (ptAction === 'stop') {
          return `
app.stopKeyframeTimeline();
return { success: true, action: 'stop' };
`;
        } else {
          return `
app.setPlaybackTime(${op.time || 0});
return { success: true, action: 'seek', time: ${op.time || 0} };
`;
        }
      }

      case 'pattern': {
        return emitBatchPatternJs({
          action: op.action,
          id: op.id,
          kind: op.kind,
          members: op.members,
          params: op.params,
          window: op.window,
        });
      }

      default:
        return `throw new Error('Unknown operation type: ${(op as any).type}');`;
    }
  }

  /**
   * Generate code for smart export
   */
  /**
   * Read one slice of a held export, base64-encoded.
   *
   * The handler calls this in a loop and appends each chunk to the file it was
   * going to write anyway, so no more than one chunk is ever in memory on
   * either side of the bridge. Every refusal the engine can give is passed
   * through untouched — a bad range names the real size, and an id that was
   * EVICTED to make room says so rather than reporting not-found, because
   * those are different bugs from the caller's side.
   */
  generateReadExportChunk(exportId: string, offset: number, length?: number): string {
    const range: Record<string, number> = { offset };
    if (typeof length === 'number') range.length = length;
    return `
// Read export chunk at ${oneLine(offset)}
(async function() {
  if (!app.exportEngine || typeof app.exportEngine.readExport !== 'function') {
    return { ok: false, reason: 'app.exportEngine.readExport unavailable — update FxTool' };
  }
  return await app.exportEngine.readExport(${JSON.stringify(exportId)}, ${JSON.stringify(range)});
})();`.trim();
  }

  /**
   * What the studio is still holding.
   *
   * `id` IS the OPFS filename and OPFS is origin-persistent, so this survives a
   * page reload: an export whose id was lost — to a dropped tool result, a
   * crashed session, a reload — is recoverable from here rather than only by
   * rendering it again. Newest first, which is the order a caller looking for
   * "the one I just made" wants.
   */
  generateListExports(): string {
    return `
// What the export store is holding
(async function() {${ENSURE_EXPORT_ENGINE}
  if (!app.exportEngine || typeof app.exportEngine.listExports !== 'function') {
    return { ok: false, reason: 'app.exportEngine.listExports unavailable — update FxTool' };
  }
  return { ok: true, exports: await app.exportEngine.listExports() };
})();`.trim();
  }

  /**
   * Drop a held export once its bytes are safely on disk here.
   *
   * Called only after the whole file has been written. A release before that
   * would be unrecoverable: the store is the only copy.
   */
  generateReleaseExport(exportId: string): string {
    return `
// Release held export
(async function() {
  if (!app.exportEngine || typeof app.exportEngine.releaseExport !== 'function') {
    return { ok: false, reason: 'app.exportEngine.releaseExport unavailable — update FxTool' };
  }
  return await app.exportEngine.releaseExport(${JSON.stringify(exportId)});
})();`.trim();
  }

  generateAgentExport(input: AgentExportInput): string {
    const validated = AgentExportInputSchema.parse(input);
    const { platform, format, quality, framing, duration, estimateOnly, scale, fps, pdf: pdfOpts, region, time: stillTime, maxBytes, loop: gifLoopAsked, broadcast, broadcastHeadroom, bitrate, minBitrate, bitrateMode, quantizer, enforceBitrate, boundedEffects, prerollDraw, audioCodec, transparent, alphaQuantizer, deterministic: askedDeterministic, motionBlur, ad: adOpts, frames, startTime } = validated;
    // loop 0 PLAYS ONCE (the schema's promise: false / 0 / 1 = play once). The APNG writer reads a number as the
    // file's num_plays, where 0 means forever, so 0 played for ever there (LOOPZERO37). Sent as false.
    const gifLoop = gifLoopAsked === 0 ? false : gifLoopAsked;
    // What an estimateOnly reply cannot know, said in it rather than implied away.
    const estimateLimits: string[] = [];
    if (format === 'gif' && maxBytes !== undefined) {
      estimateLimits.push(`the ${maxBytes}-byte GIF budget: the export shrinks the GIF (smaller dimensions, up to three retries, then two lower frame rates) until it fits or reports budget.met: false, so its size and dimensions can differ from this estimate`);
    }
    if (format === 'mp4' || format === 'webm' || format === undefined || format === 'auto') {
      estimateLimits.push('encoder support: if this browser cannot encode the format at this size, the export delivers another one (format_substituted) and its size differs from this estimate');
    }
    const regionSrc = region ? regionCoverCrop(region) : undefined;
    // Every video is deterministic unless the caller opts out (owner, 2026-11-07), so every receipt says whether its file repeats.
    const deterministic = askedDeterministic ?? (format === 'mp4' || format === 'webm');
  // Encoder options (FxTool 16719759); the schema keeps them to mp4 / webm.
  const videoEncodeOpts: Record<string, unknown> = {};
  // A RANGE of the timeline (FxTool #250): frames for t in [startTime, startTime + duration), each exactly the frame
  // a full export has at that time (compatible scenes skip painting pre-roll frames unless prerollDraw: 'always').
  if (startTime !== undefined) videoEncodeOpts.startTime = startTime;
  if (prerollDraw !== undefined) videoEncodeOpts.prerollDraw = prerollDraw;
  if (boundedEffects !== undefined) videoEncodeOpts.boundedEffects = boundedEffects;
  if (enforceBitrate === true) videoEncodeOpts.enforceBitrate = true;
  if (broadcast) videoEncodeOpts.broadcast = true;
  // Headroom defaults to 12 with broadcast (retest of caa9560): on a
  // hard-edged white-on-black scene it measured 17-233 with nothing out of
  // range, where 0 left 0.34% out and a post-hoc clip made it worse. 0 is
  // still available by asking for it.
  const headroomDefaulted = !!broadcast && broadcastHeadroom === undefined;
  if (broadcast) videoEncodeOpts.broadcastHeadroom = broadcastHeadroom ?? 12;
  if (bitrate !== undefined) videoEncodeOpts.bitrate = bitrate;
  if (minBitrate !== undefined) videoEncodeOpts.minBitrate = minBitrate;
  if (bitrateMode !== undefined) videoEncodeOpts.bitrateMode = bitrateMode;
  // A fixed quality (HOOKSTALL37: faint 1 px lines held between frames at the deterministic default 23).
  if (quantizer !== undefined) { videoEncodeOpts.bitrateMode = 'quantizer'; videoEncodeOpts.quantizer = quantizer; }
  // B45 (FxTool #288): 'aac' makes the studio refuse an MP4 whose soundtrack would be Opus (code
  // audio_codec_unavailable) rather than write a file WhatsApp rejects. 'any' is the engine's default, so not sent.
  if (audioCodec === 'aac') videoEncodeOpts.audioCodec = 'aac';
  // Determinism (B31, the contract signed off in FxTool #290): identical encoder
  // input and a container identical apart from the encoded samples; the file
  // itself repeats only where the studio reports bitExact: true.
  if (deterministic) videoEncodeOpts.deterministic = true;
  // Motion blur (FxTool #55): the engine forwards it on every mp4/webm path
  // (quickExport, the agent paths, the export store, videoExporter.export).
  if (motionBlur) videoEncodeOpts.motionBlur = motionBlur;
  // A transparent WebM (FxTool 1833b397) rides the store route too.
  const webmAlpha = format === 'webm' && transparent === true;
  if (webmAlpha) { videoEncodeOpts.transparent = true; if (alphaQuantizer !== undefined) videoEncodeOpts.alphaQuantizer = alphaQuantizer; }
  const encodeOptsJs = Object.keys(videoEncodeOpts).length ? `, ...${JSON.stringify(videoEncodeOpts)}` : '';
    const qualityLevel = quality || 'standard';
    let videoDuration = duration ?? 5;

    // Quality settings (bitrate in bps for VideoEncoder)
    const qualitySettings = {
      draft: { compression: 0.6, fps: 15, dpi: 72, bitrate: 2_000_000 },
      standard: { compression: 0.85, fps: 30, dpi: 150, bitrate: 5_000_000 },
      high: { compression: 0.95, fps: 60, dpi: 300, bitrate: 8_000_000 },
    }[qualityLevel];

    // FRAMES, EXACTLY (showcase film, 11.1). The engine makes ceil(duration x
    // fps) frames for mp4 / webm / gif and floor(...) for apng, so 7.91667 s
    // at 24 fps was 191 frames, not 190 — and N / fps itself can land a hair
    // above N in floating point (190 / 24 * 24 > 190). The duration is nudged
    // a microsecond toward the side that rounds to N.
    if (frames !== undefined) {
      const fpsEff = fps ?? qualitySettings.fps;
      videoDuration = frames / fpsEff + (format === 'apng' ? 1e-6 : -1e-6);
    }

    // Platform presets
    const platformPresets: Record<string, { width: number; height: number; staticFormat: string; animatedFormat: string }> = {
      'instagram': { width: 1080, height: 1080, staticFormat: 'png', animatedFormat: 'mp4' },
      'instagram-story': { width: 1080, height: 1920, staticFormat: 'png', animatedFormat: 'mp4' },
      'tiktok': { width: 1080, height: 1920, staticFormat: 'png', animatedFormat: 'mp4' },
      'youtube': { width: 1920, height: 1080, staticFormat: 'png', animatedFormat: 'mp4' },
      'youtube-thumbnail': { width: 1280, height: 720, staticFormat: 'png', animatedFormat: 'png' },
      'twitter': { width: 1200, height: 675, staticFormat: 'png', animatedFormat: 'gif' },
      'linkedin': { width: 1200, height: 627, staticFormat: 'png', animatedFormat: 'gif' },
      'web': { width: 800, height: 600, staticFormat: 'svg', animatedFormat: 'svg' },
      'print-a4': { width: 2480, height: 3508, staticFormat: 'pdf', animatedFormat: 'pdf' },
      'print-letter': { width: 2550, height: 3300, staticFormat: 'pdf', animatedFormat: 'pdf' },
      'print-a4-landscape': { width: 3508, height: 2480, staticFormat: 'pdf', animatedFormat: 'pdf' },
      'print-letter-landscape': { width: 3300, height: 2550, staticFormat: 'pdf', animatedFormat: 'pdf' },
    };

    const preset = platformPresets[platform] || platformPresets['web'];

    // SCALE is the only honest size control this surface has.
    //
    // A caller who wants a smaller file reaches for a bitrate, and there is
    // nowhere to put one: VideoExporter computes its own target from
    // resolution, quality and fps via _calculateBitrate and never reads a
    // caller-supplied value — passing one would be a knob that silently does
    // nothing. Resolution is an INPUT to that calculation, so halving the
    // frame genuinely halves the encode target, and it is also what makes a
    // preview render fast. One number, both jobs, and it is real.
    //
    // Rounded to EVEN: H.264 chroma subsampling is 4:2:0, and an odd dimension
    // is rejected by the encoder rather than rounded for you.
    const even = (n: number) => Math.max(2, Math.round(n / 2) * 2);
    const scaled = scale !== undefined && scale !== 1
      ? { width: even(preset.width * scale), height: even(preset.height * scale) }
      : { width: preset.width, height: preset.height };
    // 'auto' MEANS THE CANVAS, NOT A PRESET THAT HAPPENS TO BE FIRST.
    //
    // `platform` defaults to 'auto', 'auto' is not a key in platformPresets,
    // and the lookup falls through to `web` — so an export that named no
    // platform silently rendered 800x600. A beta probe measured exactly that:
    // three exports of a 960x540 canvas all came back 800x600, reported as a
    // dimension mismatch because from outside it is one. Nothing said the
    // canvas had been replaced by a preset.
    //
    // Resolved in the generated code rather than here, because the canvas size
    // is only known in the page. The preset stays the fallback for a studio
    // too old to report one, and `scale` still applies either way.
    const usesCanvasSize = !platformPresets[platform];
    // Resolve "auto" format to the platform's recommended format
    const exportFormat = (!format || format === 'auto') ? preset.staticFormat : format;

    // AUDIO-ONLY EXPORT, off the visual path entirely.
    //
    // It takes the OFFLINE renderer, not exportEngine.exportAudio. The latter
    // is async, needs the videoExporter's Web Audio path, hands back a Blob
    // that cannot cross page.evaluate, and downloads unless told not to.
    // renderSoundtrackWav is synchronous, returns bytes, and needs no audio
    // context — the engine commit that added it is titled "the soundtrack
    // without Web Audio", and this is the context it was written for.
    //
    // No platform preset resolves to wav, so reaching here means it was asked
    // for by name. Dimensions, framing, fps and bitrate are all absent rather
    // than passed and ignored.
    // @engine-methods renderSoundtrackWav exportEngine.sceneHasAudio ensureHeavyModules
    // CAPTIONS AS A FILE (round 8 EE, 8.19). format 'srt' was "Invalid input",
    // yet caption text staged with bornAt / ttl already carries frame-exact
    // times on item.data — the cues are in the scene. Every text item with a
    // lifetime becomes one cue, in start order; a text item without one is
    // on screen for the whole piece and is not a caption, so it is left out
    // and counted.
    // scc (CEA-608, 8.37) takes the same cues; the server encodes them
    // (src/utils/scc.ts), where the byte work is testable.
    if (exportFormat === 'srt' || exportFormat === 'vtt' || exportFormat === 'scc') {
      const fmt = exportFormat;
      return `
// Export: captions (${oneLine(fmt)}) from text items with a lifetime
(function() {
  if (!app.itemRegistry || typeof app.itemRegistry.getAll !== 'function') {
    return { success: false, format: ${jsLiteral(fmt)}, error: 'this studio cannot list items (app.itemRegistry.getAll) — update PinePaper Studio.' };
  }
  const texts = app.itemRegistry.getAll().filter(function(e) {
    const it = e && e.item;
    return it && it.className === 'PointText' && typeof it.content === 'string' && it.content.trim() !== '';
  });
  const timed = texts.filter(function(e) { return e.item.data && typeof e.item.data.bornAt === 'number'; });
  if (!timed.length) {
    return { success: false, format: ${jsLiteral(fmt)}, error: 'no captions to export: no text item has a lifetime. Stage each caption with properties.bornAt / ttl (seconds) on create_item or modify_item, then export ${fmt}.', untimedText: texts.length };
  }
  const end = ${videoDuration};
  const ts = function(t, sep) {
    const ms = Math.max(0, Math.round(t * 1000));
    const h = Math.floor(ms / 3600000), m = Math.floor(ms / 60000) % 60, s = Math.floor(ms / 1000) % 60, r = ms % 1000;
    const p = function(n, w) { return String(n).padStart(w, '0'); };
    return p(h, 2) + ':' + p(m, 2) + ':' + p(s, 2) + sep + p(r, 3);
  };
  const cues = timed.map(function(e) {
    const d = e.item.data;
    const start = d.bornAt;
    const stop = typeof d.ttl === 'number' ? start + d.ttl : end;
    return { start: start, stop: Math.max(start, stop), text: e.item.content.trim() };
  }).sort(function(a, b) { return a.start - b.start; });
${fmt === 'scc' ? `  return { success: true, format: 'scc', sccCues: cues, cues: cues.length, untimedText: texts.length - timed.length };
` : ''}  const body = cues.map(function(c, i) {
    return ${fmt === 'srt' ? `(i + 1) + '\\n' + ts(c.start, ',') + ' --> ' + ts(c.stop, ',')` : `ts(c.start, '.') + ' --> ' + ts(c.stop, '.')`} + '\\n' + c.text;
  }).join('\\n\\n') + '\\n';
  const text = ${fmt === 'vtt' ? `'WEBVTT\\n\\n' + body` : 'body'};
  return { success: true, format: ${jsLiteral(fmt)}, data: text, mimeType: ${jsLiteral(fmt === 'srt' ? 'application/x-subrip' : 'text/vtt')}, size: text.length, cues: cues.length, untimedText: texts.length - timed.length };
})();`.trim();
    }

    if (exportFormat === 'wav') {
      const sr = (validated as { sampleRate?: number }).sampleRate ?? 48000;
      const bd = (validated as { bitDepth?: number }).bitDepth ?? 16;
      return `
// Export: the soundtrack on its own, rendered offline
(async function() {${ENSURE_EXPORT_ENGINE}
  if (typeof app.renderSoundtrackWav !== 'function') {
    return { success: false, format: 'wav', error: 'app.renderSoundtrackWav unavailable — update FxTool. This build cannot export audio on its own; mp4/webm still mux the soundtrack into the video.' };
  }
  // EXACT, not estimated. Uncompressed PCM is header + rate x bytes x channels
  // x seconds, so a model is not needed and would only be less true. The mix
  // is mono — the engine encodes a single channel.
  var exact = 44 + Math.round(${sr} * (${bd} / 8) * 1 * ${videoDuration});
  if (${estimateOnly ? 'true' : 'false'}) {
    return { success: true, estimateOnly: true, format: 'wav', bytes: exact,
      expected: exact, confidence: 'exact',
      note: 'uncompressed PCM: ' + ${videoDuration} + 's at ' + ${sr} + ' Hz, ' + ${bd} + '-bit mono' };
  }
  var r = app.renderSoundtrackWav({ duration: ${videoDuration}, sampleRate: ${sr}, bitDepth: ${bd} });
  if (!r || !r.wav) {
    // WHY IT IS EMPTY, NOT JUST THAT IT IS. The offline renderer bakes
    // SYNTHESIZED sounds only, while the engine's sceneHasAudio() counts
    // uploaded audio files too. A scene carrying an uploaded track would
    // otherwise be told it has no audio, which is false and sends the caller
    // to add a sound they already have.
    var anyAudio = null;
    try {
      if (app.exportEngine && typeof app.exportEngine.sceneHasAudio === 'function') {
        anyAudio = app.exportEngine.sceneHasAudio();
      }
    } catch (_) { /* predicate absent — fall back to the generic answer */ }
    return {
      success: false, format: 'wav',
      error: anyAudio === true
        ? 'this scene has audio, but it is uploaded file(s) rather than synthesized sounds, and the offline renderer bakes only what it can synthesize. Export mp4 or webm to get that audio muxed with the picture.'
        : 'no synthesized sounds are placed on this scene, so there is no soundtrack to render. Create one with pinepaper_sound action "create", or place an existing one with "set_placement".',
      sceneHasAudio: anyAudio,
    };
  }
  var bytes = r.wav;
  // Chunked: String.fromCharCode.apply over a multi-megabyte array blows the
  // stack, and a ten-minute soundtrack is tens of megabytes.
  var bin = '';
  for (var i = 0; i < bytes.length; i += 8192) {
    bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 8192));
  }
  return {
    success: true, format: 'wav', platform: ${jsLiteral(platform)},
    data: 'data:audio/wav;base64,' + btoa(bin),
    size: bytes.length,
    duration: r.duration, sampleRate: r.sampleRate, ${SOUNDTRACK_SOUNDS_JS}, placed: r.placed,
    // A mix that dropped sounds is a valid file quietly missing tracks.
    ...(r.dropped > 0 ? { dropped: r.dropped, incomplete:
      'mixed ' + r.placed + ' sound(s); ' + r.dropped + ' could not be rendered and are absent from this file' } : {}),
  };
})();`.trim();
    }

    return `
// Smart export for ${oneLine(platform)}
(async function() {${ENSURE_EXPORT_ENGINE}
  const platform = ${jsLiteral(platform)};
  const format = ${jsLiteral(exportFormat)};${startTime !== undefined ? `
  if (format !== 'mp4' && format !== 'webm') return { success: false, format, error: 'startTime exports a range of the timeline, which only mp4 and webm can: ' + format + ' would start from 0.' };
  if (!(app.exportEngine && app.exportEngine.supportsTimeRange === true)) return { success: false, format, error: 'this studio cannot export a range of the timeline (startTime): update PinePaper Studio, or export from 0.' };` : ''}
  const quality = ${jsLiteral(qualityLevel)};
  const framing = ${jsLiteral(framing)};
  // An explicit fps wins over the tier's. The tiers bundle frame rate with
  // compression (draft 15 / standard 30 / high 60), so "higher quality" also
  // doubled the frame count and the render time — a surprise the schema used
  // to hide because there was no way to ask for one without the other.
  const settings = ${JSON.stringify(fps !== undefined ? { ...qualitySettings, fps } : qualitySettings)};
${usesCanvasSize ? `  // 'auto': the canvas's own size, with the preset only as a fallback for a
  // studio too old to report one. Named platforms emit a plain object literal
  // just below, so what they render stays readable in the code itself.
  const __presetDims = ${JSON.stringify(scaled)};
  const __canvasDims = app.canvasSize || (app.view && app.view.viewSize) || null;
  const __even = (n) => Math.max(2, Math.round((n * ${scale !== undefined ? scale : 1}) / 2) * 2);
  const dimensions = (__canvasDims && __canvasDims.width && __canvasDims.height)
    ? { width: __even(__canvasDims.width), height: __even(__canvasDims.height) }
    : __presetDims;
  const __fit = null;` : `  // A PRESET IS A SIZE, NOT PERMISSION TO STRETCH.
  //
  // 'instagram' is 1080x1080, and a 4:5 (1080x1350) canvas exported under it
  // came out squashed to 0.8 vertically, text distorted, with nothing said —
  // 4:5 is itself a valid Instagram feed size. When the canvas aspect differs
  // from the preset's, the canvas aspect is kept and its SHORT edge takes the
  // preset's short edge: 4:5 on instagram is 1080x1350, a square canvas on
  // youtube is 1080x1080. The result says so in platformFit.
  const __presetBox = ${JSON.stringify(scaled)};
  const __cv = app.canvasSize || (app.view && app.view.viewSize) || null;
  let dimensions = __presetBox;
  let __fit = null;
  if (__cv && __cv.width > 0 && __cv.height > 0) {
    const ca = __cv.width / __cv.height, pa = __presetBox.width / __presetBox.height;
    if (Math.abs(ca / pa - 1) > 0.01) {
      const short = Math.min(__presetBox.width, __presetBox.height);
      const ev = (n) => Math.max(2, Math.round(n / 2) * 2);
      dimensions = ca >= 1 ? { width: ev(short * ca), height: ev(short) } : { width: ev(short), height: ev(short / ca) };
      __fit = { preset: __presetBox.width + 'x' + __presetBox.height, used: dimensions.width + 'x' + dimensions.height,
        canvas: __cv.width + 'x' + __cv.height,
        note: 'the canvas aspect differs from the ' + platform + ' preset, so the canvas aspect was kept rather than stretched. Resize the canvas to the preset to get exactly ' + __presetBox.width + 'x' + __presetBox.height + '.' };
    }
  }`}

  // WHAT THIS SCENE LOSES TO THIS FORMAT, asked at the moment you would care.
  //
  // exportFidelity walks the actual scene: a PNG of an animated scene is one
  // frame, a GIF with a soundtrack drops it, a wav of a silent scene is
  // silence. The engine derived it so that 117 tool descriptions would not
  // have to answer "does this survive export?" by hand and drift.
  //
  // THREE STATES, ALL DISTINGUISHABLE. This used to be reported only when
  // there was something to report, so that an empty list could not be misread
  // as "this format is lossless". That solved one misreading and created a
  // worse one: a caller could not tell "checked, nothing lost" from "never
  // checked", and a pilot reported fidelity as null in EVERY scene with no way
  // to know whether that was good news or a broken check.
  //
  // So it is always present: available:false when the studio cannot check,
  // warnings:[] plus a note when it checked and found nothing, and the
  // warnings themselves otherwise. The note carries the caveat that absence
  // was standing in for.

  // TRANSPARENCY THE FORMAT CANNOT CARRY. A scene with no background exported
  // to webm came out on BLACK while the engine's check said it lost nothing
  // (round 7, 8.12). Only said when the scene is evidently transparent — no
  // solid CSS background colour AND nothing in the background layer — so a
  // generator or pattern backdrop never trips it.
  function alphaLoss(fmt) {
    try {
      if (['mp4', 'jpg'${format === 'webm' && transparent === true ? '' : ", 'webm'"}${format === 'apng' && transparent === false ? ", 'apng'" : ''}].indexOf(fmt) === -1) return [];
      const bg = app.canvasEl && app.canvasEl.style && app.canvasEl.style.backgroundColor;
      const hasColor = !!bg && !/^(transparent|rgba\\([^)]*,\\s*0\\))$/i.test(bg);
      const hasBgItems = !!(app.patternGroup && app.patternGroup.children && app.patternGroup.children.length);
      // A 3D world under the canvas IS the background: since FxTool #50
      // (747315e3) jpg/webp stills composite it, so nothing turns white/black.
      const hasWorld = !!app._world3d;
      // So does a styled scene: one raster sized to COVER the frame (gate run 3:
      // every export after styled_scene warned of black areas it does not have).
      const hasStyledScene = !!(app.textItemGroup && app.textItemGroup.children
        && app.textItemGroup.children.some(function (it) { return it && it.data && it.data.styledScene && it.visible !== false; }));
      if (hasColor || hasBgItems || hasWorld || hasStyledScene) return [];
      // The fill is the studio's page colour, not black: every opaque export
      // path asks the engine's _pageColor, which is white when no page colour
      // is set (an older engine fell back to black for video). An apng was
      // measured white (bitrate sweep, 11.02), so name the page colour, not a hue.
      return [{ code: 'alpha_dropped', message: fmt === 'apng'
        ? 'apng with transparent: false and no background colour: the frames are filled with the studio page colour (white in current studios), not a colour this scene chose. Set a background colour, or drop transparent: false to keep the alpha.'
        : fmt === 'jpg'
        ? 'jpg has no transparency and this scene has no background, so transparent areas are filled white. Use png or webp to keep them.'
        : fmt + ' is exported without transparency and this scene has no background, so transparent areas are filled with the studio page colour (white in current studios), not a colour this scene chose. Set a background colour, or export apng (animated, full alpha) or png to keep it.' }];
    } catch (e) { return []; }
  }
  // TEXT THAT DOES NOT FIT (FxTool 661224ef: textOverflowReport) — text past
  // its fit box at the minimum size, or off the frame. The pre-batch check for
  // certificates, speaker cards and localised variants, on every export.
  function textOverflow() {
    try {
      const rep = (typeof app.textOverflowReport === 'function' && app.textOverflowReport()) || [];
      return rep.slice(0, 10).map(function(o) {
        return { code: 'text_overflow', message: (o.id || 'a text item') + ' (' + JSON.stringify(String(o.content || '').slice(0, 40)) + '): ' + (o.reason || 'overflows'), items: [o.id] };
      });
    } catch (e) { return []; }
  }
  function fidelity(fmt) {
    const own = alphaLoss(fmt).concat(textOverflow());
    try {
      if (!app.exportEngine || typeof app.exportEngine.exportFidelity !== 'function') {
        return { fidelity: { available: false, reason: 'this studio cannot check export fidelity — update PinePaper Studio.', ...(own.length ? { warnings: own } : {}) } };
      }
      const r = app.exportEngine.exportFidelity(fmt);
      if (!r) { return { fidelity: { available: false, reason: 'the fidelity check returned nothing.', ...(own.length ? { warnings: own } : {}) } }; }
      const warnings = (r.warnings || []).concat(own);
      // A FORMAT WITH NO AUDIO TRACK DROPS THE SOUNDTRACK (AUDFALSE37). The studio says so for gif, png, pdf and svg;
      // apng, webp and jpg came back "this scene loses nothing" for a scene with a soundtrack. Said once, by code.
      try {
        const __noAudio = ['gif', 'apng', 'webp', 'png', 'jpg', 'jpeg', 'pdf', 'svg'].indexOf(fmt) >= 0;
        if (__noAudio && !warnings.some(function (w) { return w && w.code === 'audio'; })
            && typeof app.exportEngine.sceneHasAudio === 'function' && app.exportEngine.sceneHasAudio()) {
          warnings.push({ code: 'audio', message: 'A ' + fmt.toUpperCase() + ' carries no audio, so the soundtrack of this scene will be missing. Export mp4 or webm to keep it, or wav for the audio on its own.' });
        }
      } catch (_) { /* no verdict without the audio check */ }
      // A STILL OF A MOVING SCENE (WEBPFID37). A studio before the fix left webp and jpg out of its still-format rule and
      // said "loses nothing to webp" for a scene its own check had found animated. Said by code from that same check.
      try {
        const __still = ['png', 'webp', 'jpg', 'jpeg', 'pdf'].indexOf(fmt) >= 0;
        if (__still && r.checked && r.checked.animated === true && !warnings.some(function (w) { return w && w.code === 'animation'; })) {
          warnings.push({ code: 'animation', message: 'A ' + fmt.toUpperCase() + ' is a single frame, so the animation of this scene will not be in it. Export mp4 or webm for motion, gif or apng for a looping picture.' });
        }
      } catch (_) { /* no verdict without the animation check */ }
      return {
        fidelity: {
          available: true,
          warnings: warnings,
          checked: r.checked,
          ...(warnings.length === 0
            ? { note: 'this scene loses nothing to ' + fmt + '. That is a statement about THIS SCENE, not a claim that the format is lossless.' }
            : {}),
        },
      };
    } catch (e) {
      return { fidelity: { available: false, reason: (e && e.message) || 'the fidelity check threw.', ...(own.length ? { warnings: own } : {}) } };
    }
  }

  // Preflight: same resolved settings as the real export, but render nothing.
  // Branching HERE rather than in a separate tool is deliberate — the estimate
  // has to see the same platform dimensions, fps and quality the export would
  // use, and a parallel tool would re-derive them and drift.
  if (${estimateOnly ? 'true' : 'false'}) {
    if (typeof app.estimateExportSize !== 'function') {
      return { success: false, estimateOnly: true, error: 'This PinePaper build has no estimateExportSize() — update the editor to preflight export size.' };
    }
    const est = await app.estimateExportSize({
      format,
      duration: ${videoDuration},
      fps: settings.fps,
      quality,
      width: dimensions.width,
      height: dimensions.height,${format === 'gif' && maxBytes !== undefined ? `
      // The studio runs the GIF budget rule over its size model when it is given the budget (ESTGIF37).
      maxBytes: ${maxBytes},` : ''}${motionBlur ? `
      // The estimate reports renders (frames x subframes) and renderCost.
      motionBlur: ${JSON.stringify(motionBlur)},` : ''}
    });
    return {
      success: true,
      estimateOnly: true,
      platform, format, quality,
      duration: ${videoDuration},
      fps: settings.fps,
      dimensions: dimensions.width + 'x' + dimensions.height,
      estimate: est,
      // WHAT THE ESTIMATE DOES NOT RUN (ESTGIF37, ESTSUB37). It models the size; it does not run the encoder or the
      // GIF budget, so a GIF with maxBytes (shrunk to fit, up to three tries) and an mp4 the browser cannot encode at
      // this size (delivered as WebM, format_substituted) came back with a size and dimensions the export did not keep.
      // A studio that ran one (est.budget, est.delivery) answered it: only what it did not run is listed.
      ...(function () {
        const __nm = ${JSON.stringify(estimateLimits)}.filter(function (l) {
          if (/GIF budget/.test(l) && est && est.budget) return false;
          if (/^encoder support/.test(l) && est && est.delivery) return false;
          return true;
        });
        return __nm.length ? { notModelled: __nm } : {};
      })(),
      ...fidelity(format),
    };
  }

  // Resolve camera-view framing dims when requested. Reads the first
  // camera_animates keyframe's zoom and divides the canvas dims by it
  // (mirrors the camera-view framing block in FxTool's
  // ExportEngine.showVideoExportOptions). Cited by METHOD, not by line: the
  // previous citation named a line range that had rotted to point at
  // DPI/canvas-size code in a file nobody here edits. A cross-file line range
  // cannot be kept accurate — it breaks on any edit above it — so this repo
  // does not use them. Camera animation still
  // drives motion during export — framing only fixes the output frame.
  // THE SCENE LINT, BEFORE THE EXPORT (FxTool lintScene().warnings): what the file will show wrong without
  // anything failing — a centre-anchored text that runs out of the frame exports as "IGNAL" for "SIGNAL". Read from the
  // scene as it is, never a refusal; a studio without the rule says nothing, a lint that throws says so.
  const __lint = (function () {
    if (typeof app.lintScene !== 'function') return null;
    try {
      const r = app.lintScene({ warningsOnly: true });
      return r && Array.isArray(r.warnings) ? r.warnings : null;
    } catch (e) {
      return [{ code: 'LINT_FAILED', severity: 'info', message: 'the scene lint could not run before the export: ' + ((e && typeof e.message === 'string' && e.message) || 'no reason given') }];
    }
  })();

  let cameraDims = null;
  if (framing === 'camera') {
    if (!['gif', 'apng', 'mp4', 'webm'].includes(format)) {
      return { success: false, platform, format, framing, error: 'framing: "camera" is only supported for animated formats (gif, apng, mp4, webm). Use format: "mp4" / "gif" / "webm" or omit framing.' };
    }
    const rr = app.relationRegistry;
    const hasWalkthrough = rr && typeof rr.hasCameraAnimation === 'function' && rr.hasCameraAnimation();
    if (!hasWalkthrough) {
      return { success: false, platform, format, framing, error: 'framing: "camera" requires a camera_animates walkthrough on the canvas. Add one or omit framing.' };
    }
    const params = rr.getCameraAnimationParams ? rr.getCameraAnimationParams() : null;
    if (!params || (params.mode || 'keyframes') !== 'keyframes' || !params.keyframes || !params.keyframes.length) {
      return { success: false, platform, format, framing, error: 'framing: "camera" requires a keyframe-mode camera walkthrough with at least one keyframe.' };
    }
    // MATCH THE ENGINE'S FRAME EXACTLY, AND DO NOT SECOND-GUESS THE ZOOM.
    //
    // This divided canvasEl.width — device pixels — so a camera export came
    // out 2234x1472 whatever the board was. That is fixed by reading the
    // artboard, and the chain below is deliberately the same one the engine's
    // own _exportFrameSize() uses: getCanvasSize(), then app.canvasSize, then
    // a known frame. Two places computing one number is how they drift.
    //
    // The zoom divide is gone too, and that is the part worth explaining.
    // VideoExporter._frameCropRect returns the WHOLE canvas element whenever a
    // camera animation exists — the camera owns the view, so it captures
    // everything the camera frames. Dividing by the first keyframe's zoom
    // therefore never reframed anything; it only shrank the output, so a
    // zoom-2 export produced a half-size video of the same content. Asking for
    // the artboard's own size is both simpler and right.
    //
    // NOTE: the engine currently scales that whole-canvas crop into the output
    // frame without preserving aspect, so the picture is squashed by the ratio
    // between the workspace canvas and the board (measured: 1.17 landscape,
    // 0.37 portrait). That is VideoExporter._frameCropRect, not this — raised
    // with fxtool-f2. Matching frames here means that when it is fixed, these
    // two cannot disagree about the aspect on top of it.
    let camBase = null;
    if (typeof app.getCanvasSize === 'function') {
      const cs = app.getCanvasSize();
      if (cs && cs.width > 0) camBase = { width: cs.width, height: cs.height };
    }
    if (!camBase && app.canvasSize && app.canvasSize.width > 0) {
      camBase = { width: app.canvasSize.width, height: app.canvasSize.height };
    }
    if (!camBase) camBase = { width: dimensions.width, height: dimensions.height };
    // scale applies here too: it was dropped, so scale 0.5 rendered full
    // size and nothing said so (gate C7).
    const __cs = ${scale !== undefined ? scale : 1};
    const __ev = (n) => Math.max(2, Math.round((n * __cs) / 2) * 2);
    cameraDims = { width: __ev(camBase.width), height: __ev(camBase.height) };
  }

  // AN EXPORTER ANSWERS A BLOB OR A RECORD AROUND ONE.
  //
  // Declared ABOVE the switch. They used to be consts inside the video case's
  // block, so the pdf case — which 04ea8d2 pointed at asBlob — threw
  // "asBlob is not defined" on every PDF export.
  //
  // exportPDF resolves to {blob, width, height, format}, and this passed
  // the whole record to FileReader.readAsDataURL — "parameter 1 is not of
  // type 'Blob'", every PDF export, with an error naming FileReader and
  // nothing about PDFs. The engine has the same normaliser for the same
  // reason (AgentMode._asBlob), so this matches its behaviour rather than
  // inventing a second convention.
  const asBlob = (r) => {
    if (typeof Blob !== 'undefined' && r instanceof Blob) return r;
    if (r && typeof Blob !== 'undefined' && r.blob instanceof Blob) return r.blob;
    // Duck-typed last resort: a studio may hand back something Blob-like
    // that fails instanceof across a realm boundary.
    if (r && typeof r.size === 'number' && typeof r.slice === 'function') return r;
    if (r && r.blob && typeof r.blob.size === 'number') return r.blob;
    return null;
  };
  const blobToDataUrl = (b) => new Promise(resolve => {
    const r = new FileReader();
    r.onloadend = () => resolve(r.result);
    r.readAsDataURL(b);
  });

  let result = { success: false, platform, format, quality, framing };
  // THE MOMENT A STILL SHOWS (issue #29 O6). With no time, a still of a scene
  // that is playing was whatever frame the live playhead had reached when the
  // call landed: an orbiting planet sat at a different angle on every run, and
  // nowhere near its place in the video's first frame. A playing scene's still
  // is now its first frame (time 0), and the result says so; a stopped
  // playhead is a moment someone chose, and is kept.
  let __stillT = ${stillTime !== undefined ? stillTime : 'null'};
  let __stillTimeNote = null;
${stillTime === undefined ? `  if (['png', 'jpg', 'webp', 'svg', 'pdf'].indexOf(format) !== -1 && typeof app.setPlaybackTime === 'function') {
    const __tr = app.transport;
    let __playing = !!(__tr && __tr.isPlaying) || !!(app.isPlayingKeyframes && !app.isAnimationPaused);
    if (!__playing && typeof app.playbackTime === 'number') {
      // The flags are not the only clock: watch the playhead for two frames.
      const __t0 = app.playbackTime;
      await new Promise((r) => { if (typeof requestAnimationFrame === 'function') requestAnimationFrame(() => requestAnimationFrame(r)); else setTimeout(r, 40); });
      __playing = app.playbackTime !== __t0;
    }
    if (__playing) {
      __stillT = 0;
      __stillTimeNote = 'the scene was playing, so this still is its first frame (time 0), the frame a video starts on. Pass time for another moment.';
    }
  }
` : ''}  // A STILL SHOWS WHAT IS ALIVE AT ITS MOMENT. Lifetimes that fall back to the
  // MCP's frame callback are applied by the frame loop, and a seek does not run
  // it — so a png at time 0.8 s drew nothing staged at 0.8 s, and an item past
  // its ttl still showed (retest). The visibility pass runs here for stills.
  if (['png', 'jpg', 'webp', 'svg', 'pdf'].indexOf(format) !== -1) {
    const __L = globalThis.__ppMcp;
    if (__L && __L.lifetimeApp === app && typeof __L.applyLifetimes === 'function') {
      try { __L.applyLifetimes(__stillT !== null ? __stillT : (typeof app.playbackTime === 'number' ? app.playbackTime : 0)); } catch (_) { /* the still renders either way */ }
    }
  }
  // The engine's report on the audio track of THIS export (FxTool b41860aa:
  // encoder delay compensated, padding past the picture dropped). Cleared
  // first so a report left by an earlier export is never read as this one's.
  const __vx = app.exportEngine && app.exportEngine.videoExporter;
  if (__vx && 'lastAudioReport' in __vx) __vx.lastAudioReport = null;
  if (__vx && 'lastVideoReport' in __vx) __vx.lastVideoReport = null;
  // A STILL AT A CHOSEN MOMENT (round 7 X, 1.57). Without this a png is
  // whatever frame the playhead is on — two identical builds gave PNGs that
  // differed in the animated streak while their MP4s were byte-identical.
  // Seek, render, and put the playhead back afterwards.
  const __prevT = typeof app.playbackTime === 'number' ? app.playbackTime : 0;
  // A PDF STILL HOLDS ITS MOMENT (PDFEXP34 a). exportPDF awaits its PDF library
  // and then captures the live view, so a playing timeline ran on past the seek
  // and the page showed about t=1.3 s whatever time asked for. The timeline is
  // paused for the PDF and resumed after it.
  let __pausedForStill = false;
  let __pdfEvaluated = false;
  if (__stillT !== null) {
    if (typeof app.setPlaybackTime !== 'function') {
      return { success: false, platform, format, error: 'app.setPlaybackTime unavailable — this studio cannot render a still at a chosen time.' };
    }
    if (format === 'pdf' && app.isPlayingKeyframes && !app.isAnimationPaused) {
      try { app.pauseKeyframeTimeline(); __pausedForStill = true; } catch (_) { /* the seek below still applies */ }
    }
    app.setPlaybackTime(__stillT);
    if (typeof paper !== 'undefined' && paper.view && typeof paper.view.update === 'function') paper.view.update();
  }

  try {
    // jpg / webp render as png, then re-encode below.
    switch ((format === 'jpg' || format === 'webp') ? 'png' : format) {
      case 'svg':
        const svgString = app.exportAnimatedSVG ? app.exportAnimatedSVG() : app.exportSVGWithCSS();
        result = {
          success: true,
          platform,
          format: 'svg',
          data: svgString,
          mimeType: 'image/svg+xml',
          size: new Blob([svgString]).size,
          hasAnimations: svgString.includes('<animate') || svgString.includes('@keyframes')
        };
        break;

      case 'png':
        ${region ? `// A REGION, not the whole board — carousel slices, crops. renderRegionToDataURL
        // re-renders that world rect offscreen without touching the live view;
        // it was reachable only from custom code. A differing output aspect is
        // cropped here first (regionCoverCrop), so the engine only scales.
        if (typeof app.renderRegionToDataURL !== 'function') {
          result = { success: false, platform, format: 'png', error: 'app.renderRegionToDataURL unavailable — update PinePaper Studio to export a region.' };
          break;
        }
        {
          const rw = ${region.outputWidth ?? Math.round(region.width)}, rh = ${region.outputHeight ?? Math.round(region.height)};
          // OWNERSHIP BY CENTRE (1.78, FxTool 78ec5916): excludeForeign hides, for
          // this render, a top-level item that reaches in but is centred outside —
          // a neighbouring card's overflowing headline. Older studios ignore the
          // fourth argument, and leave lastRegionExcluded unset.
          if ('lastRegionExcluded' in app) app.lastRegionExcluded = null;
          // A video in the region is waited for at this time (round 12, 12.5):
          // the render drew before the clip's seek landed.
          if (typeof app.awaitMediaAt === 'function') await app.awaitMediaAt(__stillT !== null ? __stillT : (typeof app.playbackTime === 'number' ? app.playbackTime : 0));
          const regionUrl = app.renderRegionToDataURL(new paper.Rectangle(${regionSrc!.x}, ${regionSrc!.y}, ${regionSrc!.width}, ${regionSrc!.height}), rw, rh${region.excludeForeign === false ? '' : ', { excludeForeign: true }'});
          const __excluded = Array.isArray(app.lastRegionExcluded) ? app.lastRegionExcluded.filter(function(id) { return id; }) : null;
          // ITEMS THAT CROSS THE REGION'S EDGE (round 9 II, 1.78). In the sheet
          // recipe — one big canvas, one region per card — text that overflows
          // its cell spills into the next card's export (up to 5,826 foreign px),
          // silently. A region cannot know which card an item belongs to, so it
          // cannot clip per card; it can name every item that is only partly
          // inside it, which is exactly the overflow in either direction.
          const __rx = ${regionSrc!.x}, __ry = ${regionSrc!.y}, __rr = ${regionSrc!.x + regionSrc!.width}, __rb = ${regionSrc!.y + regionSrc!.height};
          const crossing = [], coveringExcluded = [];
          if (app.itemRegistry && typeof app.itemRegistry.getAll === 'function') {
            app.itemRegistry.getAll().forEach(function(e) {
              const b = e && e.item && e.item.visible !== false && e.item.bounds;
              if (!b || !(b.width > 0)) return;
              const r = b.x + b.width, bt = b.y + b.height;
              const intersects = b.x < __rr && r > __rx && b.y < __rb && bt > __ry;
              const inside = b.x >= __rx - 0.5 && r <= __rr + 0.5 && b.y >= __ry - 0.5 && bt <= __rb + 0.5;
              const covers = b.x <= __rx && r >= __rr && b.y <= __ry && bt >= __rb; // a full-bleed backdrop is not overflow
              if (intersects && !inside && !covers && crossing.length < 20) crossing.push(e.itemId);
              if (covers && __excluded && (__excluded.indexOf(e.itemId) >= 0 || (e.item.data && __excluded.indexOf(e.item.data.id) >= 0))) coveringExcluded.push(e.itemId);
            });
          }
          result = { success: true, platform, format: 'png', data: regionUrl, mimeType: 'image/png',
            size: Math.round(String(regionUrl).length * 0.75), dimensions: { width: rw, height: rh },
            region: ${JSON.stringify({ x: region.x, y: region.y, width: region.width, height: region.height })}${regionSrc!.cropped ? `,
            // A DIFFERENT OUTPUT ASPECT IS A CROP (REGION34). The studio grew the box to
            // the output's aspect instead, drawing content from outside the region and
            // black past the canvas edge. The server now trims the region about its
            // centre to the output's aspect, so the studio is only asked to scale.
            croppedTo: ${JSON.stringify({ x: regionSrc!.x, y: regionSrc!.y, width: regionSrc!.width, height: regionSrc!.height })},
            cropNote: ${JSON.stringify('the output aspect differs from the region\'s, so the region was cropped about its centre to fit (croppedTo); nothing outside the region is drawn.')}` : ''} };
          if (__excluded && __excluded.length) {
            result.excludedItems = __excluded;
            result.excludedNote = 'centred outside this region, so treated as belonging to a neighbouring region and left out of this image.';
          }
          if (coveringExcluded.length) {
            result.warning = 'backdrop item(s) ' + coveringExcluded.join(', ') + ' cover this whole region but are centred outside it, so they were left out as foreign — this image has no background from them. Re-export with region.excludeForeign: false, or give each card its own backdrop.';
          }
          if (crossing.length) {
            result.crossingItems = crossing;
            result.warning = (result.warning ? result.warning + ' ' : '') + crossing.length + ' item(s) are only partly inside this region, so part of them is cut off here or spills into a neighbouring region: ' + crossing.join(', ') + '. In a sheet of cards this is text overflowing its card — shorten it, shrink it, or wrap it.';
          }
        }
        break;` : ''}
        if (app.exportEngine && app.exportEngine.exportPNG) {
          // PNG IGNORED THE PLATFORM ENTIRELY.
          //
          // exportPNG takes dpi or scale and no dimensions, so passing only
          // dpi scaled the CANVAS by dpi/96 and the preset was never applied:
          // platform 'youtube-thumbnail' (1280x720) and platform 'auto' on a
          // 1920x1080 board both returned 3000x1688, which is 1920 x 150/96.
          // Third member of the same family as the camera dims and analyze —
          // a pixel count that came from the rendering scale rather than from
          // what the caller asked for.
          //
          // dimensions is already resolved: the preset for a named platform,
          // the board itself for auto. Turning it into a scale is the only
          // lever exportPNG offers, so that is what it gets.
          const pngBoard = (typeof app.getCanvasSize === 'function' && app.getCanvasSize())
            || app.canvasSize
            || { width: dimensions.width, height: dimensions.height };
          const pngScale = pngBoard.width > 0 ? dimensions.width / pngBoard.width : 1;
          // The engine evaluates the scene at time itself (keyframes, relations, loops); without it, a playing
          // scene's still is left as the live frame.
          const png = await app.exportEngine.exportPNG({ scale: pngScale, ...(__stillT !== null ? { time: __stillT } : {}) });
          const dataUrl = (png && png.dataUrl) ? png.dataUrl : png;
          result = {
            success: true,
            platform,
            format: 'png',
            data: dataUrl,
            mimeType: 'image/png',
            size: Math.round(String(dataUrl).length * 0.75),
            dimensions: (png && png.width)
              ? { width: png.width, height: png.height }
              : { width: dimensions.width, height: dimensions.height },
          };
          // An unbounded canvas exports its ARTWORK (bounds plus a margin), not
          // the board getCanvasSize reports (gate D57). Say so rather than
          // hand back a size nobody asked for unexplained.
          if (app.canvasSize && app.canvasSize.unbounded) {
            result.warning = (result.warning ? result.warning + ' ' : '') + 'this canvas is unbounded, so the still is cropped to the artwork, not the ' + pngBoard.width + 'x' + pngBoard.height + ' board. pinepaper_set_canvas_size {width, height} fixes the board; video exports the board either way.';
          }
        } else {
          const canvas = document.querySelector('canvas');
          if (canvas) {
            const dataUrl = canvas.toDataURL('image/png');
            result = {
              success: true,
              platform,
              format: 'png',
              data: dataUrl,
              mimeType: 'image/png',
              size: Math.round(dataUrl.length * 0.75)
            };
          }
        }
        break;

      case 'html5-ad':
      case 'playable': {
        // AN AD FROM THE WIDGET PAGE (8.21 / 8.24). The page is the studio's
        // standalone widget; the server adds the network's wrapper and builds
        // the zip (src/utils/ad-package.ts). Here: the page, its size, the CTA
        // box in percent of the canvas, and a backup image for html5-ad.
        if (!app.exportEngine || typeof app.exportEngine.exportWidgetHTML !== 'function') {
          result = { success: false, platform, format, error: 'this studio cannot export its standalone widget page (no exportWidgetHTML), which an ad is built from.' };
          break;
        }
        // The artboard, never the canvas element: its backing store is scaled
        // by the renderer, and an ad's size is what was asked for.
        const __as = (typeof app.getCanvasSize === 'function' && app.getCanvasSize()) || app.canvasSize || { width: 0, height: 0 };
        const __cw = __as.width, __ch = __as.height;
        let __cta = null;
        ${adOpts?.ctaItemId ? `{
          const __ce = app.itemRegistry && app.itemRegistry.get(${JSON.stringify(adOpts.ctaItemId)});
          const __cb = __ce && __ce.item && __ce.item.bounds;
          if (!__cb || !(__cb.width > 0) || !(__cw > 0)) {
            result = { success: false, platform, format, error: ${JSON.stringify(`ad.ctaItemId "${adOpts.ctaItemId}" is not an item on the canvas with a size — nothing was exported. List items with pinepaper_get_items.`)} };
            break;
          }
          __cta = { left: __cb.x / __cw * 100, top: __cb.y / __ch * 100, width: __cb.width / __cw * 100, height: __cb.height / __ch * 100 };
        }` : ''}
        const __w = await app.exportEngine.exportWidgetHTML({ download: false });
        if (!__w || typeof __w.html !== 'string' || !__w.html) {
          result = { success: false, platform, format, error: 'the studio returned no widget page to build the ad from.' };
          break;
        }
        let __backup = null;
        if (format === 'html5-ad' && typeof app.captureFrameDataURL === 'function') {
          try { __backup = app.captureFrameDataURL(1); } catch (_) { __backup = null; }
        }
        // The background the PNG export uses (the canvas element's). The widget
        // page prefers another record that can be stale, which served a white
        // page under white text (8.9 again); the server pins this one.
        const __bgc = (app.canvasEl && app.canvasEl.style && app.canvasEl.style.backgroundColor) || null;
        result = { success: true, platform, format, adPage: __w.html, adSize: { width: __cw, height: __ch }, cta: __cta, backupImage: __backup, background: __bgc };
        break;
      }

      case 'gif':
      case 'apng':
      case 'mp4':
      case 'webm': {
        const videoMimeType = { mp4: 'video/mp4', webm: 'video/webm', gif: 'image/gif', apng: 'image/apng' }[format];
        // FxTool VideoExporter._calculateBitrate multiplies a per-resolution
        // base by settings.quality (0.5-1.0). Our existing per-tier compression
        // values (0.6 / 0.85 / 0.95) map directly to that scale. Without this,
        // ExportEngine._quickExportVideo overrides quality with undefined for
        // mp4/webm, _calculateBitrate yields NaN, and VideoEncoder.configure
        // rejects with 'malformed bitrate value'.
        // width/height ride along ONLY when a scale was asked for. The buffered
        // fallback paths otherwise export at canvas size, and quietly changing
        // that for every existing caller is not what a new optional knob does.
        // loop rides in the BASE settings for a gif, so every route carries it:
        // the direct one below, and also camera framing and a studio without
        // _quickExportVideo, which build from these and used to drop it.
        const baseVideoSettings = { format, fps: settings.fps, quality: settings.compression, duration: ${videoDuration}${scale !== undefined && scale !== 1 ? ', width: dimensions.width, height: dimensions.height' : ''}${gifLoop !== undefined ? `, ...(format === 'gif' || format === 'apng' ? { loop: ${JSON.stringify(gifLoop)} } : {})` : ''}${encodeOptsJs}${transparent !== undefined ? `, transparent: ${transparent}` : ''} };

        // THE EXPORT STORE. A long export cannot come back as one base64
        // string: base64 of a gigabyte is larger than the gigabyte, and it
        // crosses the browser→server bridge as a single page.evaluate return
        // value. exportToStore() streams the encode straight to the studio's
        // origin-private store and hands back an id, so the bytes stay on disk
        // and the handler pages them into the file it was going to write
        // anyway. mp4/webm ALWAYS land in a file on the server side, so there
        // is no size at which building a data URL for them is worth doing —
        // the id goes back at every size and nothing is base64'd in the page.
        // gif is refused by name by the store (it has its own encoder and
        // never streams), so gif keeps the buffered path below.
        const store = (app.exportEngine
          && typeof app.exportEngine.exportToStore === 'function'
          && typeof app.exportEngine.readExport === 'function')
          ? app.exportEngine : null;

        if (store && format !== 'gif' && format !== 'apng') {
          const stored = await store.exportToStore({
            format,
            duration: baseVideoSettings.duration,
            fps: settings.fps,
            // A NUMBER, not the quality tier's name. _calculateBitrate
            // multiplies by it, and a non-finite value used to survive its
            // Math.max(100000, NaN) "floor" all the way to
            // VideoEncoder.configure.
            quality: settings.compression,
            width: cameraDims ? cameraDims.width : dimensions.width,
            height: cameraDims ? cameraDims.height : dimensions.height,${encodeOptsJs ? `
            // Broadcast / bitrate. A store that rebuilds its options without
            // them is caught by the video report below, not assumed.
            ${encodeOptsJs.slice(2)},` : ''}
          });
          if (!stored || stored.ok === false) {
            result = { success: false, platform, format, error: (stored && stored.reason) || 'the export store refused the export without saying why',
              // The studio's code for a refusal (audio_codec_unavailable, B45), for a caller to branch on.
              ...(stored && typeof stored.code === 'string' ? { code: stored.code } : {}) };
          } else {
            let chunkBytes = 4 * 1024 * 1024;
            try {
              const declared = app.exportEngine.constructor && app.exportEngine.constructor.EXPORT_CHUNK_BYTES;
              if (typeof declared === 'number' && declared > 0) chunkBytes = declared;
            } catch (_) { /* keep the default */ }
            result = {
              success: true, platform, framing,
              // Trust the container the store reports over the one asked for:
              // mp4 falls back to WebM without WebCodecs, and WebM bytes named
              // .mp4 fail in container-validating players.
              format: stored.format || format,
              retained: true,
              exportId: stored.exportId,
              mimeType: stored.mimeType || videoMimeType,
              size: stored.size,
              chunkBytes: chunkBytes,
              dimensions: cameraDims || dimensions,
            };
          }
          break;
        }

        // NO EXPORT STORE ON THIS STUDIO, or gif. Both remaining failures are
        // named rather than left to blow up: a streamed export hands back a
        // marker instead of a Blob and FileReader throws on it, and an export
        // past the inline ceiling used to die somewhere in the base64 rather
        // than say so. The ceiling sits above what this path could already do
        // (60 s at 8 Mbps is roughly 60 MB) so nothing that works today starts
        // refusing.
        const INLINE_MAX_BYTES = ${INLINE_MAX_BYTES};
        const mb = (n) => (n / (1024 * 1024)).toFixed(1);
        const deliver = async (raw) => {
          // Normalise first: a {blob, …} record would otherwise be reported as
          // "streamed to a file instead of returning bytes", which is a true
          // sentence about the wrong problem.
          const blob = asBlob(raw) || raw;
          if (!blob || typeof blob.size !== 'number' || typeof blob.slice !== 'function') {
            return {
              success: false, platform, format,
              error: 'this export streamed to a file instead of returning bytes, and this studio has no app.exportEngine.exportToStore to page it back from — update FxTool for long-form export',
            };
          }
          if (blob.size > INLINE_MAX_BYTES) {
            return {
              success: false, platform, format, size: blob.size,
              error: 'export is ' + mb(blob.size) + ' MB, over the ' + mb(INLINE_MAX_BYTES)
                + ' MB inline ceiling, and this studio has no app.exportEngine.exportToStore to page it out of — update FxTool, or lower duration/quality',
            };
          }
          // The container the file IS: an encoder that cannot do H.264 at this
          // size writes VP9 WebM (round 12: mp4 at 12000 px came back WebM),
          // and naming it .mp4 breaks players. Said below in fidelity.
          const __mime = (blob.type && String(blob.type).split(';')[0]) || videoMimeType;
          const __fmt = __mime === 'video/webm' ? 'webm' : __mime === 'video/mp4' ? 'mp4' : format;
          return { success: true, platform, format: __fmt, framing, data: await blobToDataUrl(blob), mimeType: __mime, size: blob.size };
        };

        // Camera framing requires going direct to videoExporter so width/height
        // pass through — _quickExportVideo strips dim fields.
        // ANIMATED PNG (8.12, FxTool 76312a55): stepped PNG frames with full
        // alpha, transparent unless transparent: false. Asked of the exporter
        // directly; a studio that lacks it says so in its capability table, and
        // is refused by name rather than handed a format it would reject.
        const __apngVx = format === 'apng' ? (app.exportEngine && app.exportEngine.videoExporter) : null;
        if (format === 'apng' && !(__apngVx && typeof __apngVx.export === 'function' && __apngVx.constructor
            && typeof __apngVx.constructor.getCapabilities === 'function' && __apngVx.constructor.getCapabilities().apng)) {
          result = { success: false, platform, format, error: 'this studio cannot export APNG (it needs an engine with animated PNG). For animation with alpha, export a png sequence (pinepaper_interchange export_png_sequence with options.transparent: true); gif keeps only 1-bit transparency.' };
        } else if (format === 'apng') {
          const blob = await __apngVx.export(cameraDims ? { ...baseVideoSettings, width: cameraDims.width, height: cameraDims.height } : baseVideoSettings);
          result = await deliver(blob);
          if (result.success) result.transparent = ${transparent !== false};
          if (result.success && cameraDims) result.dimensions = cameraDims;
        } else if (cameraDims && app.exportEngine && app.exportEngine.videoExporter) {
          const blob = await app.exportEngine.videoExporter.export({ ...baseVideoSettings, width: cameraDims.width, height: cameraDims.height });
          result = await deliver(blob);
          if (result.success) result.dimensions = cameraDims;
        } else if ((format === 'mp4' || format === 'webm') && app.exportEngine && app.exportEngine.videoExporter) {
          // Bypass _quickExportVideo for mp4/webm — it hardcodes
          // quality:undefined for these formats and produces a NaN bitrate.
          const blob = await app.exportEngine.videoExporter.export(baseVideoSettings);
          result = await deliver(blob);
        } else if (app.exportEngine && app.exportEngine._quickExportVideo) {
          // THE STUDIO RUNS THE GIF BUDGET ITSELF where it says so (FxTool #418, GIFBUDGET38): the same size retries
          // and fps steps as the loop below, in the exporter. The loop stays for a studio without the marker.
          const __engineBudget = ${maxBytes !== undefined ? "format === 'gif' && app.exportEngine.supportsGifBudget === true" : 'false'};
          // GIF path (working): _quickExportVideo forwards gifQuality to
          // gif.js. Also serves as the fallback if videoExporter is absent.
          ${gifLoop !== undefined ? `// A LOOP COUNT (8.30): _quickExportVideo rebuilds its settings without
          // it, so a GIF with loop set goes straight to videoExporter.export.
          // true = forever, false / 0 / 1 = once, n = n plays (engine 952d6d35).
          const videoResult = __engineBudget ? await app.exportEngine._quickExportVideo('gif', Object.assign({}, baseVideoSettings, { maxBytes: ${maxBytes} }), false) : (format === 'gif' && app.exportEngine.videoExporter && typeof app.exportEngine.videoExporter.export === 'function')
            ? { blob: await app.exportEngine.videoExporter.export(Object.assign({}, baseVideoSettings, { format: 'gif', loop: ${JSON.stringify(gifLoop)} })) }
            : await app.exportEngine._quickExportVideo(format, baseVideoSettings, false);` : `const videoResult = __engineBudget ? await app.exportEngine._quickExportVideo('gif', Object.assign({}, baseVideoSettings, { maxBytes: ${maxBytes} }), false) : await app.exportEngine._quickExportVideo(format, baseVideoSettings, false);`}
          if (videoResult && videoResult.blob) {
            result = await deliver(videoResult.blob);
          } else {
            result = { success: false, error: format.toUpperCase() + ' export returned no data' };
          }
          if (__engineBudget && result && result.success && videoResult && videoResult.budget) {
            result.budget = videoResult.budget;
            if (videoResult.dimensions) result.dimensions = videoResult.dimensions;
            if (videoResult.fpsReduced) result.fpsReduced = videoResult.fpsReduced;
            if (videoResult.warning) result.warning = videoResult.warning;
            const __dd = videoResult.dimensions;
            if (__dd && (__dd.width !== dimensions.width || __dd.height !== dimensions.height)) {
              result.downscaled = { from: { width: dimensions.width, height: dimensions.height }, to: { width: __dd.width, height: __dd.height }, reason: (videoResult.budget.attempts || []).length > 1 ? 'maxBytes' : 'studio' };
            }
            result.budget.by = 'studio';
          }
          ${maxBytes !== undefined ? `// A studio that takes the budget but answers with no budget block left an over-budget GIF unsaid
          // (GIFMAXBYTES23): neither rule had run, and the file was reported as an ordinary success.
          if (format === 'gif' && __engineBudget && result && result.success && !(videoResult && videoResult.budget) && result.size > ${maxBytes}) {
            result.budget = { maxBytes: ${maxBytes}, met: false, by: 'not reported' };
            result.warning = 'the GIF is ' + result.size + ' bytes, over the ' + ${maxBytes} + '-byte budget, and the studio did not report shrinking it. Lower scale or fps, or shorten the duration.';
          }
          ` : ''}${maxBytes !== undefined ? `// A BYTE BUDGET (round 9 GG, 8.31 — email wants <= 1 MB). gif.js has no
          // colour-count knob, so size is the lever: GIF bytes scale roughly with
          // pixel count, so the frame is shrunk by sqrt(budget / size) with a
          // margin and re-encoded, at most three times. Every attempt is reported.
          if (format === 'gif' && !__engineBudget && result && result.success && result.size > ${maxBytes}) {
            // THE FILE'S OWN SIZE, from its header (GIFMAX34). The first GIF comes from _quickExportVideo, which
            // may not render at the canvas size, so shrinking "the canvas" could ask for a LARGER frame: a
            // 20 kB budget turned a 74 kB GIF into a 170 kB one. Each attempt is measured, a retry never asks for
            // more pixels than the file it replaces, and the smallest file wins.
            const __gifDims = async (b) => {
              try {
                const a = new Uint8Array(await (asBlob(b) || b).slice(0, 10).arrayBuffer());
                if (a[0] === 0x47 && a[1] === 0x49 && a[2] === 0x46) return { width: a[6] | (a[7] << 8), height: a[8] | (a[9] << 8) };
              } catch (_) { /* the canvas size stands in */ }
              return null;
            };
            const __d0 = (videoResult && videoResult.blob && await __gifDims(videoResult.blob)) || { width: dimensions.width, height: dimensions.height };
            const attempts = [{ width: __d0.width, height: __d0.height, bytes: result.size }];
            let best = result, bestDims = __d0;
            let w = __d0.width, h = __d0.height;
            // Three retries, not two (GIFMAXLAD37: at a 60 kB budget the third file came out 1.5% over and the loop stopped).
            for (let k = 0; k < 3 && best.size > ${maxBytes}; k++) {
              const f = Math.sqrt(${maxBytes} / best.size) * 0.9;
              w = Math.max(16, Math.min(bestDims.width - 2, Math.round(bestDims.width * f / 2) * 2));
              h = Math.max(16, Math.min(bestDims.height - 2, Math.round(bestDims.height * f / 2) * 2));
              // videoExporter.export, not _quickExportVideo: the latter rebuilds
              // its settings without width / height, so a "smaller" retry
              // through it came out the same size.
              if (!app.exportEngine.videoExporter || typeof app.exportEngine.videoExporter.export !== 'function') break;
              const again = await app.exportEngine.videoExporter.export(Object.assign({}, baseVideoSettings, { format: 'gif', width: w, height: h }${gifLoop !== undefined ? `, { loop: ${JSON.stringify(gifLoop)} }` : ''}));
              if (!again) break;
              const r2 = await deliver(again);
              const d2 = (await __gifDims(again)) || { width: w, height: h };
              attempts.push({ width: d2.width, height: d2.height, bytes: r2.size });
              if (r2.success && r2.size < best.size) { best = r2; bestDims = d2; }
            }
            // THEN FEWER FRAMES (GIFMAX34, FxTool #402). Smaller frames stop paying once the palette and the frame
            // count dominate. Two steps down in fps at the best size, same duration; quality is not a step, as a
            // GIF's size does not follow it (GIFDRAFT37). Each is an attempt like the others.
            const __fps0 = Number(settings.fps) || 30;
            let bestFps = __fps0;
            for (const __f of [Math.round(__fps0 * 2 / 3), Math.round(__fps0 / 2)]) {
              if (best.size <= ${maxBytes}) break;
              if (!(__f >= 5) || __f >= bestFps) continue;
              if (!app.exportEngine.videoExporter || typeof app.exportEngine.videoExporter.export !== 'function') break;
              const again = await app.exportEngine.videoExporter.export(Object.assign({}, baseVideoSettings, { format: 'gif', fps: __f, width: bestDims.width, height: bestDims.height }${gifLoop !== undefined ? `, { loop: ${JSON.stringify(gifLoop)} }` : ''}));
              if (!again) break;
              const r2 = await deliver(again);
              const d2 = (await __gifDims(again)) || { width: bestDims.width, height: bestDims.height };
              attempts.push({ width: d2.width, height: d2.height, fps: __f, bytes: r2.size });
              if (r2.success && r2.size < best.size) { best = r2; bestDims = d2; bestFps = __f; }
            }
            result = best;
            if (result.success && bestFps !== __fps0) result.fpsReduced = { from: __fps0, to: bestFps, reason: 'maxBytes' };
            result.budget = { maxBytes: ${maxBytes}, met: !!(result.success && result.size <= ${maxBytes}), attempts: attempts };
            // The file delivered is said by its own size, met or not (GIFMAX34: a missed budget kept the
            // requested dimensions in the reply).
            if (result.success) result.dimensions = { width: bestDims.width, height: bestDims.height };
            if (result.success && (bestDims.width !== dimensions.width || bestDims.height !== dimensions.height)) {
              result.downscaled = { from: { width: dimensions.width, height: dimensions.height }, to: { width: bestDims.width, height: bestDims.height }, reason: bestDims === __d0 ? 'studio' : 'maxBytes' };
            }
            if (result.success && result.size > ${maxBytes}) {
              result.warning = 'still ' + result.size + ' bytes at ' + bestDims.width + 'x' + bestDims.height + ', the smallest of ' + attempts.length + ' tries (smaller frames, then fewer frames per second) — over the ' + ${maxBytes} + '-byte budget. Shorten the duration, or simplify the scene (fewer colours, less moving detail); the size of a GIF does not follow quality (GIFDRAFT37: draft came out the same size as standard).';
            }
          }` : ''}
        } else if (app.exportEngine && app.exportEngine.videoExporter) {
          const blob = await app.exportEngine.videoExporter.export(baseVideoSettings);
          result = await deliver(blob);
        } else {
          result = { success: false, error: format.toUpperCase() + ' export not available' };
        }
        break;
      }

      case 'pdf':
        ${pdfOpts?.pages ? `// ONE PAGE PER SCENE (round 7 Z, 8.16). exportPDF renders the current
        // canvas only, so a deck of 8 saved scenes exported 1 page. Built here
        // the way exportPDF builds its one page — the engine's jsPDF, a frame
        // from captureFrameDataURL, the scene's own size at the canvas DPI —
        // one scene at a time, and the scene the user was on is put back.
        {
          const SM = app.sceneManager;
          if (!SM || typeof SM.listScenes !== 'function' || typeof SM.loadScene !== 'function') {
            result = { success: false, platform, format: 'pdf', error: 'scenes are unavailable on this studio (app.sceneManager) — a multi-page PDF needs saved scenes.' }; break;
          }
          if (!app.exportEngine || typeof app.exportEngine._loadPDFLibraries !== 'function' || typeof app.captureFrameDataURL !== 'function') {
            result = { success: false, platform, format: 'pdf', error: 'this studio cannot build a multi-page PDF (no PDF library loader or frame capture) — update PinePaper Studio.' }; break;
          }
          const all = SM.listScenes();
          const wanted = ${JSON.stringify(pdfOpts.pages)};
          // A page is { id, size? }. Scenes do not record their canvas size —
          // their "dimensions" is the browser viewport and loadScene does not
          // resize the canvas — so without a size every page is the current
          // canvas (the retest: three pages, all square).
          const pageSpecs = wanted === 'scenes'
            ? all.map(function(sc) { return { id: sc.id }; })
            : wanted.map(function(w) { return typeof w === 'string' ? { id: w } : { id: w.sceneId, size: { width: w.width, height: w.height } }; });
          const ids = pageSpecs.map(function(p) { return p.id; });
          const sized = pageSpecs.some(function(p) { return p.size; });
          const missing = ids.filter(function(id) { return !all.some(function(sc) { return sc.id === id; }); });
          if (!ids.length || missing.length) {
            result = { success: false, platform, format: 'pdf', error: ids.length ? 'no saved scene ' + missing.join(', ') + '. Saved: ' + all.map(function(sc) { return sc.id; }).join(', ') : 'there are no saved scenes — save each page with pinepaper_manage_scenes first.' }; break;
          }
          const back = SM.currentSceneId;
          const backSize = app.canvasSize ? { width: app.canvasSize.width, height: app.canvasSize.height } : null;
          const lib = await app.exportEngine._loadPDFLibraries();
          const targetDpi = ${pdfOpts.dpi ?? 'settings.dpi'};
          // JPEG pages: a PNG per page made a 3-slide deck 34 MB.
          const toJpeg = function(url) {
            return new Promise(function(resolve) {
              const img = new Image();
              img.onload = function() {
                const c = document.createElement('canvas');
                c.width = img.naturalWidth; c.height = img.naturalHeight;
                const x = c.getContext('2d');
                x.fillStyle = '#ffffff'; x.fillRect(0, 0, c.width, c.height);
                x.drawImage(img, 0, 0);
                resolve(c.toDataURL('image/jpeg', settings.compression));
              };
              img.onerror = function() { resolve(null); };
              img.src = url;
            });
          };
          let doc = null;
          const pagesOut = [];
          // A SEARCHABLE TEXT LAYER PER PAGE (8.10, FxTool 3e22c0df): the
          // engine lays the loaded scene's text invisibly over the page box;
          // the per-page reports are summed into result.pdf.
          const __wantLayer = ${pdfOpts.searchableText !== false};
          const __layer = __wantLayer && typeof app.exportEngine.addTextLayer === 'function';
          const __tl = { written: 0, skipped: 0, reasons: [], fonts: null };
          try {
            for (const spec of pageSpecs) {
              const id = spec.id;
              await SM.loadScene(id);
              if (spec.size && typeof app.setCanvasSize === 'function') app.setCanvasSize({ width: spec.size.width, height: spec.size.height });
              const cs = app.canvasSize || { width: app.canvasEl.width, height: app.canvasEl.height };
              const dpi = (typeof app.getDPI === 'function' && app.getDPI()) || 96;
              const wMM = cs.width / dpi * 25.4, hMM = cs.height / dpi * 25.4;
              const orient = wMM > hMM ? 'landscape' : 'portrait';
              const png = app.captureFrameDataURL(Math.max(1, targetDpi / dpi));
              const jpg = await toJpeg(png);
              const __first = !doc;
              if (!doc) doc = new lib.jsPDF({ orientation: orient, unit: 'mm', format: [wMM, hMM] });
              else doc.addPage([wMM, hMM], orient);
              // The scene's fonts (FxTool dbe8441d). Once per document on an
              // engine whose repeat call re-registers over page 1's face; per
              // page (this page's scene) where the engine caches faces on the
              // document — it leaves doc.__ppFontCache after the first call
              // (3b9499f2), which is the evidence, not a version guess.
              if (__layer && typeof app.exportEngine.embedTextFonts === 'function' && (__first || doc.__ppFontCache)) {
                try {
                  const fr = await app.exportEngine.embedTextFonts(doc);
                  if (!__tl.fonts) __tl.fonts = fr;
                  else if (fr) {
                    const seen = {};
                    __tl.fonts.families = (__tl.fonts.families || []).concat(fr.families || []).filter(function(f) {
                      const k = f && (f.family + '|' + f.weight + '|' + f.italic);
                      if (!k || seen[k]) return false; seen[k] = true; return true;
                    });
                    if (typeof fr.embedded === 'number') __tl.fonts.embedded = fr.embedded; // cumulative for the document
                    if (typeof fr.hiddenTextItems === 'number') __tl.fonts.hiddenTextItems = (__tl.fonts.hiddenTextItems || 0) + fr.hiddenTextItems;
                  }
                } catch (e) { if (!__tl.fonts) __tl.fonts = { embedded: 0, reason: (e && typeof e.message === 'string' && e.message) || 'embedding the text fonts failed with no reason given' }; }
              }
              if (jpg) doc.addImage(jpg, 'JPEG', 0, 0, wMM, hMM); else doc.addImage(png, 'PNG', 0, 0, wMM, hMM);
              if (__layer) {
                try {
                  const tr = await app.exportEngine.addTextLayer(doc, { x: 0, y: 0, width: wMM, height: hMM });
                  if (tr && tr.ok !== false) { __tl.written += tr.linesWritten || 0; __tl.skipped += tr.linesSkipped || 0; }
                  else __tl.reasons.push(id + ': ' + ((tr && tr.reason) || 'refused'));
                } catch (e) { __tl.reasons.push(id + ': ' + ((e && typeof e.message === 'string' && e.message) || 'the text layer failed with no reason given')); }
              }
              pagesOut.push({ sceneId: id, widthMM: Math.round(wMM * 10) / 10, heightMM: Math.round(hMM * 10) / 10 });
            }
          } finally {
            if (sized && backSize && typeof app.setCanvasSize === 'function') { try { app.setCanvasSize(backSize); } catch (_) { /* best effort */ } }
            if (back && typeof SM.loadScene === 'function') { try { await SM.loadScene(back); } catch (_) { /* reported by the page count */ } }
          }
          const blob = doc.output('blob');
          const dataUrl = await blobToDataUrl(blob);
          result = { success: true, platform, format: 'pdf', data: dataUrl, mimeType: 'application/pdf', size: blob.size, pages: pagesOut.length, pageList: pagesOut,
            pdf: !__wantLayer ? { searchableText: false, reason: 'off' }
              : !__layer ? { searchableText: false, reason: 'this studio adds no text layer to multi-page PDFs' }
              : Object.assign({ searchableText: __tl.written > 0 || __tl.reasons.length < pagesOut.length, linesWritten: __tl.written, linesSkipped: __tl.skipped },
                  __tl.fonts ? { fonts: __tl.fonts } : {},
                  __tl.reasons.length ? { pagesWithoutLayer: __tl.reasons } : {},
                  __tl.written === 0 && __tl.reasons.length === pagesOut.length ? { reason: __tl.reasons.join('; ') } : {}) };
          if (!sized) result.warning = 'every page used the current canvas size: saved scenes do not record theirs. To give a page its own size, pass pages as [{sceneId, width, height}, …].';
        }
        break;` : ''}
        if (app.exportEngine && app.exportEngine.exportPDF) {
          // Print options reach the engine (they were engine-only before), and
          // download:false, because the tool delivers the bytes itself.
          // lastPdfReport is a report PROPERTY (9917cfa5), read through the
          // engine object like the exporter's audio / video reports, and only
          // when present.
          const __pee = app.exportEngine;
          if ('lastPdfReport' in __pee) __pee.lastPdfReport = null;
          // exportPDF does not evaluate the scene at the playhead as exportPNG
          // does (relations, timed events), so the same engine step runs here,
          // and what its timed events changed is put back after the page.
          if (__stillT !== null && typeof __pee._evaluateStillAt === 'function') {
            try { __pee._evaluateStillAt(__stillT); __pdfEvaluated = true; } catch (_) { /* the page renders either way */ }
            if (typeof paper !== 'undefined' && paper.view && typeof paper.view.update === 'function') paper.view.update();
          }
          const pdfOut = await app.exportEngine.exportPDF({
            dpi: ${pdfOpts?.dpi ?? 'settings.dpi'},
            download: false,${pdfOpts?.searchableText === false ? '\n            searchableText: false,' : ''}${pdfOpts?.paperFormat ? `\n            format: ${JSON.stringify(pdfOpts.paperFormat)},` : ''}${pdfOpts?.orientation ? `\n            orientation: ${JSON.stringify(pdfOpts.orientation)},` : ''}${pdfOpts?.bleed !== undefined ? `\n            includeBleed: ${pdfOpts.bleed > 0}, bleed: ${pdfOpts.bleed},` : ''}${pdfOpts?.trimMarks !== undefined ? `\n            trimMarks: ${pdfOpts.trimMarks},` : ''}
          });
          const blob = asBlob(pdfOut);
          if (!blob) {
            const got = pdfOut === null ? 'null'
              : typeof pdfOut === 'object' ? 'an object with keys [' + Object.keys(pdfOut).join(', ') + ']'
                : typeof pdfOut;
            result = { success: false, platform, format: 'pdf',
              error: 'the PDF export did not produce a file: expected a Blob, got ' + got + '.' };
            break;
          }
          const dataUrl = await blobToDataUrl(blob);
          result = {
            success: true, platform, format: 'pdf', data: dataUrl,
            mimeType: 'application/pdf', size: blob.size, dpi: settings.dpi,
            // The record carries the page geometry the engine chose; it is the
            // only place a caller can learn it.
            ...(pdfOut && pdfOut.width ? { dimensions: { width: pdfOut.width, height: pdfOut.height } } : {}),
            ...(pdfOut && pdfOut.format ? { paperFormat: pdfOut.format } : {}),
            // What the page carries for print (FxTool #347): marks drawn, bleed applied, page and trim boxes.
            ...(pdfOut && pdfOut.print && typeof pdfOut.print === 'object' ? { print: pdfOut.print } : {}),${pdfOpts?.paperFormat && pdfOpts.paperFormat !== 'custom' && pdfOpts.trimMarks ? `
            // TRIM MARKS ON A NAMED SHEET. Bleed is applied there (page = sheet + 2 x bleed, TrimBox = sheet), but
            // a studio before FxTool #347 draws no marks on a named sheet. Said unless the file's own record
            // says it drew them.
            ...((pdfOut && pdfOut.print && pdfOut.print.trimMarksDrawn) || (__pee.lastPdfReport && __pee.lastPdfReport.trimMarksDrawn) ? {} : {
              warnings: [${JSON.stringify(`trimMarks were passed with paperFormat '${pdfOpts.paperFormat}', and this studio draws trim marks only with paperFormat 'custom' (the page is the canvas plus bleed), so this page has none. Any bleed was applied. For marks, pass paperFormat 'custom' on a canvas sized by a print preset (canvasPreset 'print-a4' etc., 300 dpi).`)}],
            }),` : ''}
          };
        } else {
          result = { success: false, error: 'PDF export failed' };
        }
        break;

      default:
        result = { success: false, error: 'Unknown format: ' + format };
    }
  } catch (e) {
    result = { success: false, error: (e && typeof e.message === 'string' && e.message) || (typeof e === 'string' && e) || ('the ' + format + ' export threw with no message'), platform, format,
      ...(e && typeof e.code === 'string' ? { code: e.code } : {}) };
  }

  // One site, after every branch has set its result: a successful export says
  // what this scene lost to this format, rather than the caller finding out by
  // opening the file. Only when there is something to say — see fidelity().
  // RE-ENCODE A STILL FOR A BYTE BUDGET. The png path rendered it (whole board
  // or region); the browser's own encoder makes jpg / webp at the tier's
  // compression. jpg has no alpha, so it is flattened onto the scene background
  // (white when there is none) rather than left to the encoder's black.
  if (result && result.success && (format === 'jpg' || format === 'webp') && typeof result.data === 'string') {
    const mime = format === 'jpg' ? 'image/jpeg' : 'image/webp';
    try {
      const encoded = await new Promise(function(resolve, reject) {
        const img = new Image();
        img.onload = function() {
          const c = document.createElement('canvas');
          c.width = img.naturalWidth; c.height = img.naturalHeight;
          const x = c.getContext('2d');
          // The scene's own background when one is set — white text on a
          // transparent board vanished into a white flatten. White otherwise.
          if (mime === 'image/jpeg') {
            const bg = app.canvasEl && app.canvasEl.style && app.canvasEl.style.backgroundColor;
            x.fillStyle = (bg && !/^(transparent|rgba\\([^)]*,\\s*0\\))$/i.test(bg)) ? bg : '#ffffff';
            x.fillRect(0, 0, c.width, c.height);
          }
          x.drawImage(img, 0, 0);
          resolve(c.toDataURL(mime, settings.compression));
        };
        img.onerror = function() { reject(new Error('the rendered frame could not be decoded for re-encoding')); };
        img.src = result.data;
      });
      if (String(encoded).indexOf('data:' + mime) !== 0) {
        result = { success: false, platform, format, error: 'this browser cannot encode ' + format + ' (it returned ' + String(encoded).slice(5, 20) + '…).' };
      } else {
        result = Object.assign({}, result, { format, data: encoded, mimeType: mime, size: Math.round(String(encoded).length * 0.75), encodeQuality: settings.compression });
      }
    } catch (e) {
      result = { success: false, platform, format, error: (e && typeof e.message === 'string' && e.message) || (typeof e === 'string' && e) || ('re-encoding the still as ' + format + ' failed with no message') };
    }
  }

  if (result && result.success) Object.assign(result, fidelity(format));
  // MOTION FROM RELATIONS IS MOTION. The studio's check counts keyframe tracks
  // and simple animations only, so an orbit (or attached_to a moving item, a
  // generator, the camera) exported with animated:false while the frames moved,
  // and callers rebuilt the scene with keyframes. When it says false, the
  // frames decide: four captures across the export. The times are uneven so a
  // loop cannot land on whole periods and look still. After the export, so it
  // cannot touch the file. A capture leaves the pose of the last time it drew,
  // so the samples end on 0 again: the canvas is left at rest, as found.
  if (result && result.success && ['mp4', 'webm', 'gif', 'apng'].indexOf(format) !== -1
      && result.fidelity && result.fidelity.checked && result.fidelity.checked.animated === false
      && typeof app.captureFramesAt === 'function') {
    try {
      const __mt = [0, 0.17, 0.43, 0.71].map((k) => Math.round(k * ${videoDuration} * 1000) / 1000);
      const __mcap = typeof app.captureFramesAtAsync === 'function' ? app.captureFramesAtAsync.bind(app) : app.captureFramesAt.bind(app);
      const __mf = await __mcap(__mt.concat([0]), { seed: 0, capture: (c) => (typeof app.captureFrameDataURL === 'function' ? app.captureFrameDataURL() : (c && c.toDataURL ? c.toDataURL() : '')) });
      const __mu = new Set((__mf || []).filter((u) => typeof u === 'string' && u.length > 0));
      if (__mu.size > 1) {
        result.fidelity.checked.animated = true;
        result.fidelity.checked.motion = 'frames differ across the export (sampled at ' + __mt.join(', ') + ' s): the motion comes from relations, generators or the camera, not keyframe tracks';
      }
    } catch (e) { /* the studio's answer stands */ }
  }
  if (result && result.success && __lint && __lint.length && !result.lintWarnings) {
    result.lintWarnings = __lint;
    result.fidelity = result.fidelity || { warnings: [] };
    result.fidelity.warnings = (result.fidelity.warnings || []).concat(__lint.map(function (w) {
      return { code: String(w.code || 'lint'), message: String(w.message || w.code || 'scene lint warning'), ...(w.itemId ? { items: [w.itemId] } : {}) };
    }));
    if (result.fidelity.note) delete result.fidelity.note;
  }
  if (result && result.success && __fit) result.platformFit = __fit;
${usesCanvasSize ? '' : `  // A PRESET SIZE IS NOT THE CANVAS SIZE, AND THAT IS SAID (21 PLATFORMOVERRIDE).
  // A named platform renders the FILE at the preset's size; the canvas is not
  // resized, so the scene keeps the canvas's layout, scaled to fill the file.
  // A 640x360 canvas under youtube came back 1920x1080 with nothing said. The
  // size the route reports is compared with the canvas; the current studio's
  // video report warns about an upscale too, but as plain text this reply does
  // not pass on, so it is said here for every studio.
  // Not said for camera framing (the camera chooses that frame) or an
  // unbounded canvas (its stills crop to the artwork, said on their own), and
  // a scale the caller asked for is theirs, not the preset's.
  if (result && result.success && framing !== 'camera' && __cv && !__cv.unbounded && __cv.width > 0 && __cv.height > 0
    && result.dimensions && typeof result.dimensions === 'object' && result.dimensions.width > 0 && result.dimensions.height > 0) {
    const __fw = result.dimensions.width, __fh = result.dimensions.height;
    const __us = ${scale !== undefined ? scale : 1};
    if (Math.abs(__fw - __cv.width * __us) > 2 || Math.abs(__fh - __cv.height * __us) > 2) {
      const __k = Math.round((__fw / __cv.width) * 1000) / 1000;
      result.platformSize = { preset: __presetBox.width + 'x' + __presetBox.height, canvas: __cv.width + 'x' + __cv.height, file: __fw + 'x' + __fh, scale: __k, canvasResized: false };
      result.fidelity = result.fidelity || { warnings: [] };
      result.fidelity.warnings = (result.fidelity.warnings || []).concat([{ code: 'platform_size_differs_from_canvas',
        message: 'the ' + platform + ' preset made the file ' + __fw + 'x' + __fh + ' while the canvas is ' + __cv.width + 'x' + __cv.height + ': the scene is drawn ' + (__k > 1 ? 'larger' : 'smaller') + ' (x' + __k + ') with the canvas\\'s layout, and the canvas itself is unchanged. For a file at the canvas size, export with platform: \\'auto\\'; for a scene laid out at ' + __fw + 'x' + __fh + ', resize the canvas (pinepaper_set_canvas_size) and re-lay it.' }]);
      if (result.fidelity.note) delete result.fidelity.note;
    }
  }
`}  // A LANDSCAPE CANVAS FOR A PORTRAIT PLATFORM (or the reverse) is not an
  // aspect nuance but the wrong deliverable: tiktok on a 16:9 canvas came out
  // 1920x1080 with only a note (round 10, 10.7). Said where a caller looks.
  if (result && result.success && __fit) {
    const __pw = __fit.preset.split('x').map(Number), __uw = __fit.used.split('x').map(Number);
    if ((__pw[0] > __pw[1]) !== (__uw[0] > __uw[1]) && __pw[0] !== __pw[1]) {
      result.fidelity = result.fidelity || { warnings: [] };
      result.fidelity.warnings = (result.fidelity.warnings || []).concat([{ code: 'platform_orientation_mismatch',
        message: platform + ' is ' + (__pw[0] > __pw[1] ? 'landscape' : 'portrait') + ' (' + __fit.preset + '), but the canvas is ' + (__uw[0] > __uw[1] ? 'landscape' : 'portrait') + ', so the file is ' + __fit.used + '. For a ' + platform + ' deliverable, resize the canvas to ' + __fit.preset + ' (pinepaper_set_canvas_size) and re-lay the scene for it; the export does not reframe a scene.' }]);
      if (result.fidelity.note) delete result.fidelity.note;
    }
  }
  // AUDIO TIMING, WHERE THE STUDIO REPORTS IT (6.27). An MP4's AAC track used
  // to start ~44 ms late and run past the picture — a 6.000 s bumper with sound
  // then failed its cap. The engine now reports the track; it is surfaced as
  // result.audio, and its warning (sound in the trimmed lead-in) and any audio
  // longer than the picture go into fidelity.warnings, where a caller looks.
  // WHAT THE ENCODER WAS GIVEN AND WHAT IT MADE (FxTool 16719759, 8.34-8.36).
  // The browser's H.264 treats a bitrate as a ceiling, so an 8 Mbps broadcast
  // request can come out at 1.8 — the engine measures it and warns. A request
  // the report does not reflect (an engine without the options, or a route
  // that rebuilt its settings without them) is named, not assumed.
  // A PDF'S TEXT LAYER (8.10, FxTool 9917cfa5): invisible text at each line's
  // drawn position, so the PDF is searchable and screen-readable. The built-in
  // font is WinAnsi only, so Arabic / Hebrew / CJK lines are left out of the
  // layer (drawn, but not selectable) — counted by the engine, said here.
  const __ee = app.exportEngine;
  const __pr = format === 'pdf' && ((result && result.pdf) || (__ee && __ee.lastPdfReport));
  if (result && result.success && __pr && typeof __pr === 'object') {
    result.pdf = __pr;
    const __pw = [];
    // Which scripts a PDF can carry depends on the studio: older ones have
    // only the built-in Latin font, newer ones embed the scene's fonts. So the
    // cause is the engine's report (fonts it could not embed), not a claim here.
    const __ff = (__pr.fonts && Array.isArray(__pr.fonts.families)) ? __pr.fonts.families.filter(function(f) { return f && f.reason; }) : [];
    const __fnames = __ff.slice(0, 4).map(function(f) { return f.family + ' (' + f.reason + ')'; }).join('; ');
    if (__pr.searchableText && __pr.linesSkipped > 0) __pw.push({ code: 'pdf_text_lines_skipped', message: __pr.linesSkipped + ' text line(s) are not in the searchable layer — no font in the PDF covers their characters — so they are drawn but cannot be selected, searched or read by a screen reader.' + (__fnames ? ' Fonts that could not be embedded: ' + __fnames + '.' : '') });
    // Text hidden at the render moment (a lifetime window, visible: false,
    // opacity 0) is in neither the picture nor the layer (FxTool 3b9499f2).
    const __hid = __pr.fonts && typeof __pr.fonts.hiddenTextItems === 'number' ? __pr.fonts.hiddenTextItems : 0;
    if (__hid > 0) __pw.push({ code: 'pdf_text_hidden', message: __hid + ' text item(s) were hidden when the PDF was rendered (outside their bornAt / ttl window, visible: false, or opacity 0), so they are not in it. Export at a time they show (time), or change their lifetime.' });
    if (__ff.length && !(__pr.linesSkipped > 0)) __pw.push({ code: 'pdf_font_not_embedded', message: 'these fonts could not be embedded, so their text uses a fallback font in the searchable layer: ' + __fnames + '.' });
    if (__pr.searchableText && __pr.pagesWithoutLayer) __pw.push({ code: 'pdf_no_text_layer', message: 'some pages have no searchable text layer — ' + __pr.pagesWithoutLayer.join('; ') });
    if (!__pr.searchableText && __pr.reason && __pr.reason !== 'off') __pw.push({ code: 'pdf_no_text_layer', message: 'no searchable text layer was written (' + __pr.reason + '): the text is drawn but cannot be selected, searched or read by a screen reader.' });
    if (__pw.length) {
      result.fidelity = result.fidelity || { warnings: [] };
      result.fidelity.warnings = (result.fidelity.warnings || []).concat(__pw);
      if (result.fidelity.note) delete result.fidelity.note;
    }
  }
  const __vr = __vx && __vx.lastVideoReport;
  if (result && result.success && __vr && typeof __vr === 'object') result.video = __vr;${webmAlpha ? `
  // A TRANSPARENT WEBM is confirmed from the encoder's own record: an alpha
  // stream with frames in it. A studio without WebM alpha writes an opaque
  // file that looks like it worked.
  if (result && result.success) {
    const __al = __vr && __vr.alpha;
    const __aw = [];
    if (!(__al && __al.frames > 0)) __aw.push({ code: 'alpha_not_applied', message: 'transparent was asked for, but this studio wrote no alpha stream: the WebM is opaque (transparent areas black). Export apng, or a png sequence, for transparency here.' });
    else if (__al.keyframeMismatches > 0) __aw.push({ code: 'alpha_keyframe_mismatch', message: __al.keyframeMismatches + ' frame(s) had colour and alpha keyframes out of step; some players may show those frames without transparency.' });
    if (__aw.length) {
      result.fidelity = result.fidelity || { warnings: [] };
      result.fidelity.warnings = (result.fidelity.warnings || []).concat(__aw);
      if (result.fidelity.note) delete result.fidelity.note;
    }
  }` : ''}${boundedEffects === true || boundedEffects === 'decompose' ? `
  // BOUNDED EFFECTS are confirmed from the studio's own record. A studio that predates the option ignores it
  // without a word and writes the same frames as a plain export, which read as "applied, no faster".
  if (result && result.success && !(__vr && __vr.boundedEffects && __vr.boundedEffects.on)) {
    result.fidelity = result.fidelity || { warnings: [] };
    result.fidelity.warnings = (result.fidelity.warnings || []).concat([{ code: 'bounded_effects_not_applied', message: 'boundedEffects was asked for, but this studio did not report applying it: the export is the ordinary full-buffer render, correct and no faster. The option needs a studio that has it.' }]);
    if (result.fidelity.note) delete result.fidelity.note;
  }` : ''}${headroomDefaulted ? `
  // The applied value is the engine's own report where it gives one
  // (5adfcf1c: lastVideoReport.headroom), so the result and the report agree.
  if (result && result.success) result.broadcastHeadroom = { value: (__vr && typeof __vr.headroom === 'number') ? __vr.headroom : 12, defaulted: true, note: 'broadcast defaults to 12 luma codes of headroom, which keeps encoder ringing legal; pass broadcastHeadroom: 0 for the full range.' };` : ''}
  // FROZEN OUTPUT (round 12, 12.3): constant bitrate at 3552x1080 answered
  // success with 600 identical frames. The file cannot be decoded here on the
  // store route, so this is a size check: an animated scene whose video
  // carries under 0.002 bits per pixel per frame is almost certainly one
  // frame repeated. Labelled as a suspicion, with how to confirm it.
  if (result && result.success && (result.format === 'mp4' || result.format === 'webm') && result.fidelity && result.fidelity.checked && result.fidelity.checked.animated && typeof result.size === 'number') {
    const __d = result.dimensions || dimensions;
    const __frames = Math.max(1, Math.round(${videoDuration} * (settings.fps || 30)));
    const __bpp = (result.size * 8) / Math.max(1, __d.width * __d.height * __frames);
    // The studio's own count of distinct frames it fed the encoder, where it
    // reports one, decides; the size is only the fallback (a small dot moving on
    // a flat field is also a tiny file).
    const __vf = __vr && __vr.frames;
    const __distinct = __vf && typeof __vf.distinct === 'number' ? __vf.distinct : null;
    // The studio's decoded-output test (output_frozen) is the real answer for
    // an encoder freeze; the size guess stays out when it has spoken.
    const __engineFrozen = !!(__vr && Array.isArray(__vr.warnings) && __vr.warnings.some(function(w) { return w && w.code === 'output_frozen'; }));
    if (!__engineFrozen && (__distinct !== null ? __distinct <= 1 : __bpp < 0.002)) {
      result.fidelity.warnings = (result.fidelity.warnings || []).concat([{ code: 'possibly_frozen',
        message: __distinct !== null
          ? 'the scene animates, but the studio rendered ' + __distinct + ' distinct frame(s) for the encoder — the animation did not play during the export (not an encoder fault). Check that the animation runs on the timeline over the exported range.'
          : 'the video carries ' + __bpp.toFixed(5) + ' bits per pixel per frame (' + result.size + ' bytes for ' + __frames + ' frames at ' + __d.width + 'x' + __d.height + ') — the encoder has most likely repeated one frame. Check two frames (ffprobe, or pinepaper_capture_frames against the scene); a smaller size, bitrateMode variable, or format webm usually avoids it.' }]);
      if (result.fidelity.note) delete result.fidelity.note;
    }
  }
  // THE STUDIO'S OWN CODED VIDEO WARNINGS (e.g. an output-side freeze the
  // input-frame count cannot see): passed through when they carry a code this
  // tool does not already raise from the numbers. Plain-string warnings are
  // the bitrate / luma texts, raised above from their numbers instead.
  if (result && result.success && __vr && Array.isArray(__vr.warnings)) {
    // format_substituted is NOT here: the studio's own (agreed with FxTool)
    // is the better-informed one, so it passes and this tool's is skipped.
    const __mine = ['bitrate_below_floor', 'luma_out_of_range', 'determinism_not_pinned', 'dimensions_rounded', 'possibly_frozen', 'alpha_not_applied', 'alpha_keyframe_mismatch'];
    const __extra = __vr.warnings.filter(function(w) { return w && typeof w === 'object' && typeof w.code === 'string' && __mine.indexOf(w.code) < 0; })
      .map(function(w) { return { code: w.code, message: String(w.message || w.code) }; });
    if (__extra.length) {
      result.fidelity = result.fidelity || { warnings: [] };
      result.fidelity.warnings = (result.fidelity.warnings || []).concat(__extra);
      if (result.fidelity.note) delete result.fidelity.note;
    }
  }
  // A DIFFERENT CONTAINER THAN ASKED (round 12, 12.7): the file is named by
  // what it is, and the substitution is said, not left to a player to find.
  const __studioSaidFormat = !!(__vr && Array.isArray(__vr.warnings) && __vr.warnings.some(function(w) { return w && w.code === 'format_substituted'; }));
  if (!__studioSaidFormat && result && result.success && (result.format === 'mp4' || result.format === 'webm') && result.format !== format && (format === 'mp4' || format === 'webm')) {
    result.fidelity = result.fidelity || { warnings: [] };
    result.fidelity.warnings = (result.fidelity.warnings || []).concat([{ code: 'format_substituted',
      message: format + ' was asked for, but the browser encoder could not make ' + format + ' at ' + ((result.dimensions && result.dimensions.width) || '') + 'x' + ((result.dimensions && result.dimensions.height) || '') + ((__vr && __vr.codecFallback && __vr.codecFallback.reason) ? ' (' + __vr.codecFallback.reason + ')' : '') + ', so the file is ' + result.format + ' (saved with that extension). For ' + format + ' at this size, export smaller (scale) and upscale, or re-encode the ' + result.format + '.' }]);
    if (result.fidelity.note) delete result.fidelity.note;
  }
  // AN ODD SIDE ROUNDED UP (FxTool e64a5260). H.264 needs even dimensions, so
  // 1200x675 came out 1200x676 — and platform specs are exact-pixel. The
  // result's dimensions become what the file IS, and fidelity says why.
  const __vd = __vr && __vr.dimensions;
  if (result && result.success && __vd && Array.isArray(__vd.requested) && Array.isArray(__vd.output)
      && (__vd.requested[0] !== __vd.output[0] || __vd.requested[1] !== __vd.output[1])) {
    result.dimensions = { width: __vd.output[0], height: __vd.output[1] };
    result.fidelity = result.fidelity || { warnings: [] };
    result.fidelity.warnings = (result.fidelity.warnings || []).concat([{ code: 'dimensions_rounded',
      message: 'the file is ' + __vd.output[0] + 'x' + __vd.output[1] + ', not the requested ' + __vd.requested[0] + 'x' + __vd.requested[1] + ': H.264 needs even dimensions, so an odd side was rounded up by 1 px (the extra row / column is background). For an exact-pixel spec, use an even canvas size, or crop the extra line when re-encoding (ffmpeg -vf crop=' + __vd.requested[0] + ':' + __vd.requested[1] + ':0:0).' }]);
    if (result.fidelity.note) delete result.fidelity.note;
  }
${deterministic ? `  // DETERMINISTIC: the container timestamps are pinned either way; the PIXELS
  // are only identical run to run on the software encoder, because the
  // browser may pick a different hardware backend each time (FxTool
  // e34ae03d: 92/255 between backends, 2/255 run to run on hardware). The
  // engine requests software and reports what it got.
  // Where the studio says outright whether the file repeats (bitExact, FxTool
  // PR #31: it test-encodes and keeps whichever encoder does — often the
  // HARDWARE one on a Mac, since Chrome's software H.264 is not repeatable at
  // some sizes), that answer decides; the encoder name is only the fallback
  // for studios that do not report it.
  if (result && result.success) {
    const __hw = __vr && __vr.hardwareAcceleration;
    const __exact = __vr && typeof __vr.bitExact === 'boolean' ? __vr.bitExact : null;
    if (__exact === false) {
      result.fidelity = result.fidelity || { warnings: [] };
      result.fidelity.warnings = (result.fidelity.warnings || []).concat([{ code: 'determinism_not_pinned',
        ...(__vr && __vr.determinism && __vr.determinism.cause ? { cause: __vr.determinism.cause } : {}),
        message: 'this file will not repeat byte for byte: no encoder on this machine repeats at this size (the studio test-encoded and checked' + (__vr && __vr.determinism && __vr.determinism.cause === 'h264-threaded' ? ': the software H.264 encoder varies run to run at this size on this many CPUs' : '') + '). What still holds: the frames fed to the encoder are identical (compare frameDigest, not sha256), and the container is identical apart from the encoded samples. Do not cache this file by hash. For a byte-identical file, export WebM, or export_png_sequence (pinepaper_interchange) and encode the frames with your own FFmpeg, which the server does not provide.' }]);
      if (result.fidelity.note) delete result.fidelity.note;
    } else if (__exact === null && __hw !== 'prefer-software') {
      result.fidelity = result.fidelity || { warnings: [] };
      result.fidelity.warnings = (result.fidelity.warnings || []).concat([{ code: 'determinism_not_pinned',
        message: __hw
          ? 'this file may not repeat byte for byte: the encoder ran with hardwareAcceleration ' + JSON.stringify(__hw) + ': the container is pinned, the pixels may still differ slightly between runs (hardware encoders vary). Do not cache this file by hash.'
          : 'deterministic pinned the container timestamps, but this studio does not report which encoder backend ran, so the pixels may differ slightly between runs if the browser switches between hardware and software encoding. Do not rely on byte-identical files from this studio.' }]);
      if (result.fidelity.note) delete result.fidelity.note;
    }
  }
` : ''}  // LUMA OUTSIDE 16-235 (8.35, FxTool 4f1ec3ae). The broadcast encode is
  // decoded back and measured: H.264 ringing at hard edges puts a fraction of
  // a percent of samples out of range, which QC rejects. broadcastHeadroom
  // cuts it but never to zero, so a legaliser pass is the requirement.
  if (result && result.success && __vr && __vr.luma && __vr.luma.outOfRange > 0 && result.fidelity) {
    result.fidelity.warnings = (result.fidelity.warnings || []).concat([{ code: 'luma_out_of_range',
      message: 'broadcast QC will reject this as delivered: ' + ((__vr.luma.outOfRangeFraction || 0) * 100).toFixed(3) + '% of decoded luma is outside 16-235 (min ' + __vr.luma.min + ', max ' + __vr.luma.max + ', broadcastHeadroom ' + (typeof __vr.headroom === 'number' ? __vr.headroom : ${JSON.stringify(broadcastHeadroom ?? 12)}) + '). ' + (function () { const __h = typeof __vr.headroom === 'number' ? __vr.headroom : ${JSON.stringify(broadcastHeadroom ?? 12)}; return __h < 40 ? 'First re-export with broadcastHeadroom ' + Math.min(40, __h + 12) + ' (above the ' + __h + ' this used; 40 is the most): each step leaves fewer samples out of range and narrows the luma range of the picture, so check the result. ' : 'broadcastHeadroom is already at its most (40). '; })() + 'Otherwise a legaliser pass is REQUIRED before delivery — clip into a NARROWER band and re-encode at high quality, because a plain 16-235 clip followed by a re-encode brings the edge overshoot back: ffmpeg -i in.mp4 -vf "lutyuv=y=clip(val\\\\,28\\\\,223):u=clip(val\\\\,16\\\\,240):v=clip(val\\\\,16\\\\,240)" -c:v libx264 -crf 18 -color_range tv -colorspace bt709 -color_primaries bt709 -color_trc bt709 -c:a copy out.mp4 (measured 20-229). Verify the luma range after re-encoding.' }]);
    if (result.fidelity.note) delete result.fidelity.note;
  }
${Object.keys(videoEncodeOpts).length ? `  if (result && result.success) {
    const __asked = ${JSON.stringify(videoEncodeOpts)};
    const __vw = [];
    // The engine joins its warnings into one string (bitrate floor, then
    // luma), so each is raised from its own numbers, not from that text.
    // The studio's own measured bitrate_not_honoured, where it sends one,
    // replaces this estimate.
    const __engineBitrate = !!(__vr && Array.isArray(__vr.warnings) && __vr.warnings.some(function(w) { return w && w.code === 'bitrate_not_honoured'; }));
    if (!__engineBitrate && __vr && typeof __vr.achievedBitrate === 'number' && typeof __vr.bitrateFloor === 'number' && __vr.achievedBitrate < __vr.bitrateFloor * 0.95) {
      __vw.push({ code: 'bitrate_below_floor', message: 'achieved ' + (__vr.achievedBitrate / 1e6).toFixed(2) + ' Mbps against a ' + (__vr.bitrateFloor / 1e6).toFixed(1) + ' Mbps floor: the browser encoder treats the bitrate as a ceiling and does not pad simple content. Re-encode for delivery (e.g. ffmpeg -b:v with -minrate / -bufsize) if the spec requires the floor.' });
    }
    // Broadcast with an explicit bitrate: the studio reports a bitrateFloor only for its own default floor, so this
    // case came back with no bitrate warning while the file was a twelfth of the constant rate asked for (BCASTBIT170).
    if (!__engineBitrate && __vr && __asked.broadcast && __vr.bitrateMode === 'constant' && typeof __asked.bitrate === 'number' && typeof __vr.bitrateFloor !== 'number' && typeof __vr.achievedBitrate === 'number' && __vr.achievedBitrate < __asked.bitrate * 0.95) {
      __vw.push({ code: 'bitrate_below_floor', message: 'achieved ' + (__vr.achievedBitrate / 1e6).toFixed(2) + ' Mbps against the ' + (__asked.bitrate / 1e6).toFixed(1) + ' Mbps constant rate this broadcast export asked for: the browser encoder treats the bitrate as a ceiling and does not pad simple content. Re-encode for delivery (e.g. ffmpeg -b:v with -minrate / -bufsize) if the spec requires the rate.' });
    }
    if (!__vr || typeof __vr !== 'object') {
      __vw.push({ code: 'encode_options_not_applied', message: 'this studio did not report its encode, so ' + Object.keys(__asked).join(', ') + ' cannot be confirmed — it likely has no broadcast / bitrate support, and the file is an ordinary web encode.' });
    } else {
      if (__asked.broadcast && __vr.broadcast !== true) __vw.push({ code: 'broadcast_not_applied', message: 'broadcast was asked for but the encode was not broadcast-safe (the export route dropped the option): full-range, untagged colour.' });
      if (__asked.bitrate !== undefined && typeof __vr.bitrate === 'number' && __vr.bitrate < __asked.bitrate * 0.99) __vw.push({ code: 'bitrate_not_applied', message: 'bitrate ' + __asked.bitrate + ' was asked for; the encoder was given ' + __vr.bitrate + '.' });
      // A quantizer the encoder has no mode for is kept out of the encode, and the receipt then showed a bitrate mode
      // and a target the caller never gave (BITREC170). video.quantizer is what the encoder was given.
      if (__asked.quantizer !== undefined && __vr.quantizer !== __asked.quantizer) __vw.push({ code: 'quantizer_not_applied', message: 'quantizer ' + __asked.quantizer + ' was asked for and was not used' + (typeof __vr.quantizer === 'number' ? ' (the encoder was given ' + __vr.quantizer + ')' : '') + ': the encoder that ran has no quantizer mode for this codec (the software H.264 encoder in Chromium has none; a hardware one may). The file was encoded in bitrateMode ' + (__vr.bitrateMode || 'variable') + (typeof __vr.bitrate === 'number' ? ' at a target of ' + (__vr.bitrate / 1e6).toFixed(2) + ' Mbps that the studio chose, not one you gave' : '') + ". For a fixed quality use format 'webm'." });
    }
    // Said even where the studio sent no fidelity block: the warning was dropped with it.
    if (__vw.length) {
      result.fidelity = result.fidelity || {};
      result.fidelity.warnings = (result.fidelity.warnings || []).concat(__vw);
      if (result.fidelity.note) delete result.fidelity.note;
    }
  }
` : ''}${motionBlur ? `  // What the exporter actually did with motionBlur (FxTool #55 records it as
  // lastMotionBlur, with renders = frames x subframes). A studio that predates
  // it ignores the option silently, so that is said by name.
  if (result && result.success) {
    const __mb = __vx && __vx.lastMotionBlur;
    if (__mb) result.motionBlur = __mb;
    else if (${motionBlur.subframes === 1 ? 'false' : 'true'}) {
      // subframes: 1 is one render per frame, which is no blur: there is nothing for the studio to report (SUBBLUR170).
      result.fidelity = result.fidelity || { warnings: [] };
      result.fidelity.warnings = (result.fidelity.warnings || []).concat([{ code: 'motion_blur_not_applied', message: 'motionBlur was asked for, but this studio did not report applying it: it predates motion blur (FxTool #55), so the video has none.' }]);
    }
  }
` : ''}  const __ar = __vx && __vx.lastAudioReport;
  if (result && result.success && __ar && typeof __ar === 'object') {
    result.audio = __ar;
    const __aw = [];
    if (__ar.warning) __aw.push({ code: 'audio_lead_trimmed', message: String(__ar.warning) });
    if (typeof __ar.audioDurationS === 'number' && typeof __ar.videoDurationS === 'number' && __ar.audioDurationS > __ar.videoDurationS + 0.0105) {
      __aw.push({ code: 'audio_longer_than_video', message: 'the audio track is ' + __ar.audioDurationS.toFixed(4) + ' s against ' + __ar.videoDurationS.toFixed(4) + ' s of picture — a platform with a hard length cap may read the longer one.' });
    }
    if (__aw.length && result.fidelity) {
      result.fidelity.warnings = (result.fidelity.warnings || []).concat(__aw);
      if (result.fidelity.note) delete result.fidelity.note;
    }
  }
${(() => {
    // A DURATION THAT OVERRUNS AT AN NTSC RATE (round 9 FF, 1.76): 6 s at
    // 29.97 is round(6 x 30000/1001) = 180 frames = 6.006 s, over a 6.000 s
    // bumper cap, silently. Said, with the longest duration that fits.
    if (fps === undefined || Number.isInteger(fps)) return '';
    const frames = Math.round(videoDuration * fps);
    const actual = frames / fps;
    if (actual <= videoDuration + 1e-9) return '';
    const fit = Math.floor(videoDuration * fps) / fps;
    return `  if (result && result.success && ['mp4', 'webm', 'gif', 'apng'].indexOf(format) !== -1) result.timing = ${JSON.stringify({
      frames, seconds: Math.round(actual * 1e6) / 1e6, requested: videoDuration,
      warning: `${frames} frames at ${Math.round(fps * 1000) / 1000} fps is ${actual.toFixed(3)} s — ${((actual - videoDuration) * 1000).toFixed(1)} ms over the ${videoDuration} s asked for. For a hard cap (e.g. a 6 s bumper) use duration ${fit.toFixed(4)} (${Math.floor(videoDuration * fps)} frames).`,
    })};\n`;
  })()}
  if (__pdfEvaluated && typeof app._restoreReactionJournal === 'function') {
    try { app._restoreReactionJournal(); } catch (_) { /* the page is already rendered */ }
  }
  if (__stillT !== null) {
    try { app.setPlaybackTime(__prevT); } catch (_) { /* the still is already rendered */ }
    if (__pausedForStill) { try { app.resumeKeyframeTimeline(); } catch (_) { /* the still is already rendered */ } }
    if (result && result.success) { result.time = __stillT; if (__stillTimeNote) result.stillTimeNote = __stillTimeNote; }
  }
  // SCREEN-SPACE ITEMS (FxTool D20): SVG and Lottie write geometry, not the
  // camera's frame map, so a HUD item is placed as if the camera had not moved.
  if (result && result.success && typeof app.screenSpaceItems === 'function' && ['svg', 'lottie', 'dotlottie'].indexOf(${JSON.stringify(format)}) !== -1) {
    try {
      const __hud = app.screenSpaceItems() || [];
      if (__hud.length) {
        result.fidelity = result.fidelity || { warnings: [] };
        result.fidelity.warnings = (result.fidelity.warnings || []).concat([{ code: 'screen_space_ignored', message: __hud.length + ' screen-space (HUD) item(s) are written at their frame coordinates in world space: ${format} has no camera frame, so they do not stay fixed under the camera move. Export mp4, webm, gif or png to keep them fixed.' }]);
      }
    } catch (_) { /* the export stands */ }
  }
  // A SOUND PAST THE END (SNDTAIL31): placed, accepted, and not in the file. The video's length decides, as it should; it is said.
  if (result && result.success && ['mp4', 'webm'].indexOf(${JSON.stringify(format)}) !== -1 && app.itemRegistry && typeof app.itemRegistry.getAll === 'function') {
    try {
      const __end = (result.video && result.video.durationS) || ${JSON.stringify(duration ?? null)};
      const __late = __end ? app.itemRegistry.getAll().filter(function (e) { const d = (e.item || e).data; return d && d.isSoundChip && typeof d.clipStartTime === 'number' && d.clipStartTime >= __end; }) : [];
      if (__late.length) {
        result.fidelity = result.fidelity || { warnings: [] };
        result.fidelity.warnings = (result.fidelity.warnings || []).concat([{ code: 'sound_after_end', message: __late.length + ' sound(s) start at or after the end of this ' + __end + ' s export, so they are not in the file: ' + __late.map(function (e) { return (e.item || e).data.registryId + ' at ' + (e.item || e).data.clipStartTime + ' s'; }).slice(0, 10).join(', ') + '.' }]);
      }
    } catch (_) { /* the export stands */ }
  }
  // WHICH STUDIO MADE THIS FILE (D92): a service worker can serve a stale
  // build right after a deploy, and a retest then judges old code. The
  // engine's own identity, version + build sha, rides on every export reply.
  try { if (result && typeof result === 'object' && app.buildId) result.studioBuild = app.buildId; } catch (_) { /* older studio */ }
  // A STALE STUDIO (D92): the file was made by an old build. Said in the
  // fidelity warnings the reply shows, not only as a field.
  try {
    const __bs = app.buildStatus ? app.buildStatus() : null;
    if (result && typeof result === 'object' && __bs) {
      result.liveBuild = __bs.liveBuildId;
      if (__bs.stale) {
        result.stale = true;
        result.fidelity = result.fidelity || { warnings: [] };
        result.fidelity.warnings = (result.fidelity.warnings || []).concat([{ code: 'stale_build', message: 'this studio is running an old build (' + __bs.buildId + '; the live build is ' + __bs.liveBuildId + '): this file was made by the old code, so it may differ from what the live build makes. pinepaper_clear_canvas (or pinepaper_agent_start_job) loads the live build; it empties the canvas, so rebuild the scene and export again if the difference matters.' }]);
      }
    }
  } catch (_) { /* older studio */ }
  // RELIGHT (FxTool D5): applied to png / pdf / mp4 / webm, not gif / apng
  // or the vector formats; and it is what makes a video export slow.
  if (result && result.success && typeof app.getRelight === 'function') {
    try {
      const __rl = app.getRelight();
      if (__rl && __rl.enabled) {
        result.fidelity = result.fidelity || { warnings: [] };
        if (['png', 'jpg', 'webp', 'pdf', 'mp4', 'webm'].indexOf(${JSON.stringify(format)}) === -1) {
          result.fidelity.warnings = (result.fidelity.warnings || []).concat([{ code: 'relight_not_applied', message: 'a relight rig is set, but ' + ${jsLiteral(format)} + ' is not relit. Export png, pdf, mp4 or webm to keep the lighting.' }]);
        } else {
          result.relight = { applied: true, lights: (__rl.lights || []).length };
        }
      }
    } catch (_) { /* the export stands */ }
  }

  return result;
})();
`.trim();
  }

  /**
   * Generate code for content analysis
   */
  generateAgentAnalyze(input: AgentAnalyzeInput): string {
    AgentAnalyzeInputSchema.parse(input);

    return `
// Analyze canvas content
(function() {
  const analysis = {
    hasAnimations: false,
    animationTypes: [],
    colorComplexity: 'simple',
    itemCount: 0,
    canvasSize: { width: 0, height: 0 },
    hasRelations: false,
    relationTypes: [],
    hasGradients: false,
    hasShadows: false,
    hasText: false,
    hasImages: false,
  };

  // THE ARTBOARD, NOT THE BACKING STORE.
  //
  // canvasEl.width and paper.view.size are both in device pixels, so a
  // 1920x1080 artboard was reported as 2233x1472 — measured from production.
  // That is not even the device pixel ratio (a 2233px store in a 924px box is
  // 2.4166), so a caller cannot divide it back out. Anything derived from it
  // is wrong by an unknown factor, and synthetic clicks computed from it miss
  // in silence. getCanvasSize() is the artboard the caller set.
  if (typeof app.getCanvasSize === 'function') {
    const cs = app.getCanvasSize();
    if (cs && cs.width) analysis.canvasSize = { width: cs.width, height: cs.height };
  }
  if (!analysis.canvasSize.width) {
    if (app.canvasSize && app.canvasSize.width) {
      analysis.canvasSize = { width: app.canvasSize.width, height: app.canvasSize.height };
    } else if (app.canvasEl) {
      // Last resort on a studio with neither: a backing-store size is better
      // than zero, and it is flagged so nobody treats it as the artboard.
      analysis.canvasSize = { width: app.canvasEl.width, height: app.canvasEl.height, backingStore: true };
    } else if (paper.view) {
      analysis.canvasSize = { width: paper.view.size.width, height: paper.view.size.height, backingStore: true };
    }
  }

  // Count items and analyze types
  const items = app.itemRegistry ? app.itemRegistry.getAll() : [];
  analysis.itemCount = items.length;

  const animationSet = new Set();
  const relationSet = new Set();
  let hasGradient = false;
  let hasShadow = false;

  items.forEach(entry => {
    const item = entry.item;
    const data = item.data || {};

    if (entry.type === 'text' || item.className === 'PointText') analysis.hasText = true;
    if (item.className === 'Raster') analysis.hasImages = true;

    // 'none' is what a still item stores (gate C5, 1.6.19): it is not an animation.
    if (data.animationType && data.animationType !== 'none') {
      analysis.hasAnimations = true;
      animationSet.add(data.animationType);
    }
    // Detect keyframe animations (added via app.addAnimation with keyframes array)
    if ((Array.isArray(data.keyframes) && data.keyframes.length > 0) || data.animation || data.keyframeAnimation) {
      analysis.hasAnimations = true;
      animationSet.add('keyframe');
    }

    if (item.fillColor && item.fillColor.gradient) hasGradient = true;
    if (item.strokeColor && item.strokeColor.gradient) hasGradient = true;
    if (item.shadowColor || item.shadowBlur) hasShadow = true;
  });

  // FxTool has no animationManager — animations are detected via item.data.animationType walk above
  // Check timeline for active animations
  if (app.timelineState?.isPlaying || app.animatedItems?.size > 0) {
    analysis.hasAnimations = true;
    animationSet.add('timeline');
  }

  analysis.animationTypes = Array.from(animationSet);
  analysis.hasGradients = hasGradient;
  analysis.hasShadows = hasShadow;

  // Check relations
  if (app.relationRegistry) {
    // getAll() has never existed on the registry, so this branch always took
    // the empty fallback and every analysis reported NO relations. getStats()
    // is the real accessor and answers both questions directly:
    // associationsByType is keyed by relation type.
    const relStats = typeof app.relationRegistry.getStats === 'function'
      ? app.relationRegistry.getStats()
      : null;
    (Object.keys((relStats && relStats.associationsByType) || {})).forEach(t => relationSet.add(t));
    analysis.relationTypes = Array.from(relationSet);
    analysis.hasRelations = !!relStats && (relStats.activeItems > 0 || analysis.relationTypes.length > 0);
    if (analysis.hasRelations) analysis.hasAnimations = true;
  }

  // Determine color complexity
  if (hasGradient) {
    analysis.colorComplexity = 'gradient';
  } else if (analysis.itemCount > 20 || hasShadow) {
    analysis.colorComplexity = 'complex';
  }

  // Generate recommendations
  const recommendations = [];
  const { width, height } = analysis.canvasSize;
  const aspectRatio = width / height;

  if (analysis.hasAnimations) {
    if (analysis.hasGradients || analysis.colorComplexity === 'complex') {
      recommendations.push({ platform: 'web', format: 'webm', confidence: 0.9, reason: 'Animated content with gradients renders best as WebM' });
      recommendations.push({ platform: 'instagram', format: 'mp4', confidence: 0.85, reason: 'MP4 for social media compatibility' });
    } else {
      recommendations.push({ platform: 'web', format: 'svg', confidence: 0.95, reason: 'Simple animations export well as animated SVG' });
      recommendations.push({ platform: 'twitter', format: 'gif', confidence: 0.8, reason: 'GIF for social media', warnings: ['Limited to 256 colors'] });
    }
  } else {
    if (analysis.colorComplexity === 'simple' && !analysis.hasImages) {
      recommendations.push({ platform: 'web', format: 'svg', confidence: 0.95, reason: 'Vector graphics best as SVG for scalability' });
    } else {
      recommendations.push({ platform: 'instagram', format: 'png', confidence: 0.9, reason: 'High quality static export as PNG' });
    }
  }

  // Platform suggestions based on aspect ratio
  const suggestedPlatforms = [];
  if (Math.abs(aspectRatio - 1) < 0.1) suggestedPlatforms.push('instagram');
  if (aspectRatio < 0.7) suggestedPlatforms.push('instagram-story', 'tiktok');
  if (aspectRatio > 1.5) suggestedPlatforms.push('youtube', 'twitter', 'linkedin');
  suggestedPlatforms.push('web');

  return {
    success: true,
    analysis,
    recommendations,
    suggestedPlatforms
  };
})();
`.trim();
  }

  // ===========================================================================
  // LETTER COLLAGE CODE GENERATORS
  // ===========================================================================

  /**
   * Generate code to create a letter collage
   */
  generateCreateLetterCollage(input: CreateLetterCollageInput): string {
    const validated = CreateLetterCollageInputSchema.parse(input);
    const {
      text,
      style = 'tile',
      palette,
      position,
      fontSize = 48,
      fontFamily = 'Inter, sans-serif',
      spacing = 1.1,
      gradientPalette,
      gradientDirection = 'vertical',
      cornerRadius = 4,
      shadowEnabled = true,
      particleSpacing,
      particleDotSize,
    } = validated;

    // Build options object
    const options: Record<string, unknown> = {
      style,
      fontSize,
      fontFamily,
      spacing,
      cornerRadius,
      shadowEnabled,
    };

    if (palette) options.palette = palette;
    if (position) options.position = position;
    if (gradientPalette) options.gradientPalette = gradientPalette;
    if (gradientDirection) options.gradientDirection = gradientDirection;
    if (particleSpacing !== undefined) options.particleSpacing = particleSpacing;
    if (particleDotSize !== undefined) options.particleDotSize = particleDotSize;

    return `
// Create letter collage
(function() {
  const text = ${JSON.stringify(text)};
  const options = ${JSON.stringify(options, null, 2)};

  if (!app.createLetterCollage) {
    return { success: false, error: 'Letter collage feature not available' };
  }

  const result = app.createLetterCollage(text, options);

  if (app.historyManager) {
    app.historyManager.saveState('create_letter_collage');
  }

  // Return a SERIALIZABLE summary — never the raw result. result.group and
  // result.letters are live Paper.js objects (circular parent/children refs,
  // methods, canvas handles); the browser round-trip (page.evaluate / CDP
  // return-by-value) can't serialize them, so returning result throws
  // "Failed to execute code in browser" even though the collage was already
  // created — a false negative. Surface registry ids instead.
  const collageId = (result && (result.collageId
    || (result.group && result.group.data && (result.group.data.id || result.group.data.registryId)))) || null;
  const letterIds = (result && Array.isArray(result.letters))
    ? result.letters.map(function(l){ return (l && l.data && (l.data.id || l.data.registryId)) || null; }).filter(Boolean)
    : [];
  if (!collageId) {
    return { success: false, error: 'createLetterCollage returned no id', letterCount: letterIds.length, letterIds: letterIds };
  }
  return { success: true, collageId: collageId, itemId: collageId, letterCount: letterIds.length, letterIds: letterIds };
})();
`.trim();
  }

  /**
   * Generate code to animate a letter collage
   */
  generateAnimateLetterCollage(input: AnimateLetterCollageInput): string {
    const validated = AnimateLetterCollageInputSchema.parse(input);
    const {
      collageId,
      animationType,
      staggerDelay = 0.1,
      animationSpeed = 1,
    } = validated;

    return `
// Animate letter collage: ${oneLine(collageId)}
(function() {
  const collageId = ${JSON.stringify(collageId)};
  const animationType = ${JSON.stringify(animationType)};
  const staggerDelay = ${staggerDelay};
  const animationSpeed = ${animationSpeed};

  if (!app.animateLetterCollage) {
    return { success: false, error: 'Letter collage animation not available' };
  }

  // POSITIONAL, and it was not: the engine signature is
  // animateLetterCollage(collageId, animationType, options), in PinePaper.js.
  // Passing one object put it in the animationType slot, so the type the caller
  // asked for was discarded on EVERY call and the collage animated as whatever
  // the engine falls back to. Silent: the call still returned, still reported
  // success, and the collage still moved a little, which is why it read as
  // "the flagship text effect doesn't survive export" rather than as a
  // dropped argument.
  const result = app.animateLetterCollage(collageId, animationType, {
    staggerDelay,
    animationSpeed
  });

  return result;
})();
`.trim();
  }

  // ===========================================================================
  // MAP CODE GENERATORS
  // ===========================================================================

  /**
   * Generate code to load a geographic map
   */
  generateLoadMap(input: LoadMapInput): string {
    const validated = LoadMapInputSchema.parse(input);
    const { mapId, ...raw } = validated;

    // THIS SCHEMA AND loadMap() SHARED ALMOST NO VOCABULARY.
    //
    // loadMap(source, options) destructures projection, center, scale, rotate,
    // fitBounds, parent, styles, style, interactive, selectable, showOcean,
    // oceanColor, quality, smoothPaths and simplifyTolerance. Of the twelve
    // options this tool offered, SEVEN were none of those: the styling keys
    // live nested under `styles` and are spelled differently there, and the two
    // interactivity flags have other names entirely. Every one was accepted,
    // JSON-stringified into the call and dropped — a caller who set fillColor
    // got the default grey with no indication why.
    const { fillColor, strokeColor, strokeWidth, hoverFill, hoverStroke, enableHover, enableClick, options: extraOptions, ...passthrough } = raw;

    // The engine's own style vocabulary — see stylePresets in MapSystem.js.
    const styles: Record<string, unknown> = {};
    if (fillColor !== undefined) styles.fill = fillColor;
    if (strokeColor !== undefined) styles.stroke = strokeColor;
    // strokeWidth only survives inside `styles`; the merge overwrites a
    // top-level one with the quality preset's value.
    if (strokeWidth !== undefined) styles.strokeWidth = strokeWidth;
    if (hoverFill !== undefined) styles.hoverFill = hoverFill;
    // hoverStroke reads from mergedStyles beside hoverFill, so it belongs in
    // the same place. It landed late — the two MCP specs documented it for a
    // long time before any source file did — and an older studio merges it,
    // finds nothing that reads it, and leaves the outline at the base stroke.
    // Mapped rather than stripped so it simply starts working on such a studio
    // without a change here, and reported below so a caller on an older one
    // learns why their outline did not move.
    if (hoverStroke !== undefined) styles.hoverStroke = hoverStroke;

    // `options` was declared by the tool's description and stripped by the
    // schema, so `{style: 'dark'}` never reached loadMap. It carries the
    // options not named individually above — style presets, showOcean,
    // fitBounds, preserve — and is spread FIRST so an explicitly named field
    // still wins over the same key inside it.
    const engineOptions: Record<string, unknown> = {
      ...(extraOptions && typeof extraOptions === 'object' ? extraOptions as Record<string, unknown> : {}),
      ...passthrough,
    };
    if (Object.keys(styles).length > 0) engineOptions.styles = styles;
    if (enableHover !== undefined) engineOptions.interactive = enableHover;
    if (enableClick !== undefined) engineOptions.selectable = enableClick;

    const ignored = hoverStroke !== undefined ? ['hoverStroke'] : [];
    const optionsStr = Object.keys(engineOptions).length > 0 ? JSON.stringify(engineOptions) : '{}';
    const warn = ignored.length
      ? `\n      conditional: ${JSON.stringify(ignored)},\n      note: 'hoverStroke needs a studio recent enough to read it; an older one ignores it and the hover outline stays the base stroke.',`
      : '';

    return `
// Load geographic map
(async function() {
  if (!app.mapSystem) {
    return { success: false, error: 'Map system not available' };
  }

  try {
    const result = await app.mapSystem.loadMap(${jsLiteral(mapId)}, ${optionsStr});
    return {
      success: true,
      mapId: result.mapId || ${jsLiteral(mapId)},
      // regionPaths is a Map: .length was undefined, so every load reported
      // regions: 0 (gate D3). size, with the feature count as a fallback.
      regions: (result.regions && (result.regions.size ?? result.regions.length)) || (result.geoData && result.geoData.features ? result.geoData.features.length : 0),
      bounds: result.bounds,
      center: result.center,${warn}
    };
  } catch (error) {
    return { success: false, error: error.message };
  }
})();
`.trim();
  }

  /**
   * Emitted helpers for reading a map's region colours back.
   *
   * highlightRegions and applyDataColors both write ONE channel — a colour
   * override keyed on the feature's _mapId — and log a console.warn for an id
   * they cannot resolve, which production strips. getHighlightedRegions reads
   * path.data.highlighted over regionPaths, which a rasterised map leaves
   * empty, so it saw nothing either tool did (gate D51). The override, read
   * through the public getRegionOverride, is the record the engine leaves.
   * Ids resolve the way the engine resolves them: exact, then lower-case.
   */
  private mapRegionReadbackJs(): string {
    return `
  function __resolve(id) {
    const m = app.mapSystem.regionNameMappings;
    if (!m || typeof m.get !== 'function') return null;
    return m.get(id) || m.get(String(id).toLowerCase()) || null;
  }
  function __features() {
    const seen = new Map();
    app.mapSystem.regionNameMappings.forEach(function (f) { if (f && !seen.has(f._mapId)) seen.set(f._mapId, f); });
    return Array.from(seen.values());
  }
  function __row(f, asked) {
    const o = app.mapSystem.getRegionOverride(f._mapId);
    const r = { regionId: f._mapId, name: f._mapName, fill: o ? o.fill : null };
    if (asked !== undefined) r.asked = asked;
    return r;
  }
  function __overridden() {
    return __features().filter(function (f) { return !!app.mapSystem.getRegionOverride(f._mapId); })
      .map(function (f) { return __row(f); });
  }
  // No map loaded: every id is "not on this map", which blames the ids.
  const __noMap = { success: false, error: 'no map is loaded. Load one with pinepaper_map {action: "load"} first.' };
  function __sampleIds() {
    return __features().slice(0, 8).map(function (f) { return f._mapId + ' (' + f._mapName + ')'; }).join(', ');
  }
  function __check(asked) {
    const done = [], notFound = [], notApplied = [];
    asked.forEach(function (id) {
      const f = __resolve(id);
      if (!f) { notFound.push(id); return; }
      const r = __row(f, id);
      (r.fill ? done : notApplied).push(r);
    });
    return { done: done, notFound: notFound, notApplied: notApplied };
  }`;
  }

  /**
   * Generate code to highlight map regions
   */
  generateHighlightRegions(input: HighlightRegionsInput): string {
    const validated = HighlightRegionsInputSchema.parse(input);
    const regionIds = JSON.stringify(validated.regionIds);

    // highlightRegions(ids, style) reads style.fill / .stroke / .strokeWidth.
    // This passed fillColor / strokeColor / strokeWidth, so the first two were
    // dropped and every highlight came out the default blue. A caller reaching
    // for `color` — the obvious name, and the one a pilot actually used — was
    // rejected by the schema before it got this far; it is accepted now and
    // means the fill.
    const ho = (validated.options ?? {}) as Record<string, unknown>;
    const style: Record<string, unknown> = {};
    const fill = ho.color ?? ho.fillColor ?? ho.fill;
    if (fill !== undefined) style.fill = fill;
    // OPACITY IS A TINT OVER THE LAND (gate D59). The override REPLACES a
    // region's land fill rather than drawing over it, and an rgba fill lost
    // its alpha on the way to the exported pixels, so the readback reported a
    // blend the PNG did not draw. The colour is blended over each region's own
    // land fill in the browser and sent opaque: export and readback agree.
    const opacity = typeof ho.opacity === 'number' ? ho.opacity : null;
    const stroke = ho.strokeColor ?? ho.stroke;
    if (stroke !== undefined) style.stroke = stroke;
    if (ho.strokeWidth !== undefined) style.strokeWidth = ho.strokeWidth;
    for (const [k, v] of Object.entries(ho)) {
      if (!['color', 'fillColor', 'fill', 'strokeColor', 'stroke', 'strokeWidth', 'opacity'].includes(k) && v !== undefined) {
        style[k] = v;
      }
    }
    const optionsStr = JSON.stringify(style);

    return `
// Highlight map regions
(function() {
  if (!app.mapSystem) {
    return { success: false, error: 'Map system not available' };
  }

  try {${this.mapRegionReadbackJs()}
    if (!__features().length) return __noMap;
    const __style = ${optionsStr};
    const __op = ${JSON.stringify(opacity)};
    const __expected = {};
    const __unblended = [];
    if (__op !== null && typeof __style.fill === 'string') {
      const __rgb = function (c) {
        const m = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(String(c || ''));
        if (!m) return null;
        const x = m[1].length === 3 ? m[1].replace(/./g, function (ch) { return ch + ch; }) : m[1];
        return [0, 2, 4].map(function (i) { return parseInt(x.slice(i, i + 2), 16); });
      };
      const __src = __rgb(__style.fill);
      const __p = app.mapSystem._mapRenderParams;
      const __ms = (__p && __p.mergedStyles) || {};
      const __user = (app.mapSystem.currentMap && app.mapSystem.currentMap.geoData && app.mapSystem.currentMap.geoData.features) || [];
      ${regionIds}.forEach(function (id) {
        const f = __resolve(id);
        if (!f) return;
        // The land the engine paints under this region: a user feature takes
        // the map's fill, a basemap country its basemapFill.
        const __land = __rgb(__user.indexOf(f) !== -1 ? __ms.fill
          : (__ms.basemapFill || (app.mapSystem.defaultStyles || {}).basemapFill));
        let __fill = __style.fill;
        if (__src && __land) {
          __fill = '#' + [0, 1, 2].map(function (i) {
            return ('0' + Math.round(__src[i] * __op + __land[i] * (1 - __op)).toString(16)).slice(-2);
          }).join('');
        } else {
          __unblended.push(id);
        }
        __expected[id] = __fill;
        app.mapSystem.highlightRegions([id], Object.assign({}, __style, { fill: __fill }));
      });
    } else {
      app.mapSystem.highlightRegions(${regionIds}, __style);
    }
    // READ BACK (gate D16, D51): every id is resolved and its colour read.
    const __r = __check(${regionIds});
    if (!__r.done.length) {
      return { success: false, notFound: __r.notFound, notApplied: __r.notApplied,
        error: 'no region was highlighted.'
          + (__r.notFound.length ? ' Not on this map: ' + __r.notFound.join(', ') + '. Ids on this map include ' + __sampleIds() + '; names work too.' : '') };
    }
    // The colour asked for must be the colour drawn (gate D59: the readback
    // reported #3b82f6 for a #e11d48 request and still said success).
    const __want = ${JSON.stringify(style.fill ?? null)};
    if (__want) {
      const __exp = function (d) { return __expected[d.asked] || __want; };
      const __off = __r.done.filter(function (d) { return String(d.fill).toLowerCase() !== String(__exp(d)).toLowerCase(); });
      if (__off.length === __r.done.length) {
        return { success: false, highlighted: __r.done, error: 'the regions were highlighted in ' + __off[0].fill + ', not the ' + __exp(__off[0]) + ' asked for.' };
      }
      if (__off.length) __r.wrongFill = __off;
    }
    const __res = { success: true, highlighted: __r.done };
    if (__unblended.length) { __res.unblended = __unblended; __res.warning = 'opacity needs a hex colour and a hex land fill; drawn at full strength: ' + __unblended.join(', ') + '.'; }
    if (__r.wrongFill) { __res.wrongFill = __r.wrongFill; __res.warning = 'some regions were not drawn in ' + __want + ': ' + __r.wrongFill.map(function (d) { return d.regionId; }).join(', ') + '.'; }
    if (__r.notFound.length) { __res.notFound = __r.notFound; __res.warning = 'not on this map, so not highlighted: ' + __r.notFound.join(', ') + '. Ids on this map include ' + __sampleIds() + '.'; }
    if (__r.notApplied.length) __res.notApplied = __r.notApplied;
    return __res;
  } catch (error) {
    return { success: false, error: error.message };
  }
})();
`.trim();
  }

  /**
   * Generate code to unhighlight map regions
   */
  generateUnhighlightRegions(input: UnhighlightRegionsInput): string {
    const validated = UnhighlightRegionsInputSchema.parse(input);
    const regionIds = validated.regionIds === 'all' ? "'all'" : JSON.stringify(validated.regionIds);

    return `
// Unhighlight map regions
(function() {
  if (!app.mapSystem) {
    return { success: false, error: 'Map system not available' };
  }

  try {
    app.mapSystem.unhighlightRegions(${regionIds});
    return { success: true };
  } catch (error) {
    return { success: false, error: error.message };
  }
})();
`.trim();
  }

  /**
   * Generate code to apply data-driven colors (choropleth)
   */
  generateApplyDataColors(input: ApplyDataColorsInput): string {
    const validated = ApplyDataColorsInputSchema.parse(input);
    const dataStr = JSON.stringify(validated.data);

    // THE ENGINE TAKES A COLOUR RAMP, NOT THE NAME OF ONE.
    //
    // applyDataColors destructures `colorScale = ['#f7fbff', '#08519c']` — two
    // endpoints it interpolates between — plus `domain` and `legend`. This tool
    // published a preset NAME ('greens'), which the engine then indexed as an
    // array: colorScale[0] of a string is 'g', and every region came out
    // near-black. It also published minValue/maxValue/showLegend, none of which
    // the engine reads.
    //
    // Translated here rather than in the schema: the names are the friendlier
    // surface and this is ordinary cross-repo vocabulary drift, which is what
    // the emitter exists to absorb.
    const RAMPS: Record<string, [string, string]> = {
      blues: ['#f7fbff', '#08519c'],
      greens: ['#f7fcf5', '#006d2c'],
      reds: ['#fff5f0', '#a50f15'],
      oranges: ['#fff5eb', '#a63603'],
      purples: ['#fcfbfd', '#54278f'],
      heat: ['#ffffb2', '#bd0026'],
    };
    const o = validated.options ?? {};
    const engineOptions: Record<string, unknown> = {};
    if (o.colorScale) engineOptions.colorScale = RAMPS[o.colorScale] ?? RAMPS.blues;
    if (o.minValue !== undefined || o.maxValue !== undefined) {
      const values = Object.values(validated.data);
      engineOptions.domain = [
        o.minValue ?? Math.min(...values),
        o.maxValue ?? Math.max(...values),
      ];
    }
    if (o.showLegend !== undefined) engineOptions.legend = o.showLegend;
    for (const [k, v] of Object.entries(o)) {
      if (!['colorScale', 'minValue', 'maxValue', 'showLegend'].includes(k) && v !== undefined) {
        engineOptions[k] = v;
      }
    }
    const optionsStr = JSON.stringify(engineOptions);

    return `
// Apply choropleth data colors
(function() {
  if (!app.mapSystem) {
    return { success: false, error: 'Map system not available' };
  }

  try {${this.mapRegionReadbackJs()}
    if (!__features().length) return __noMap;
    const __legend = app.mapSystem.applyDataColors(${dataStr}, ${optionsStr});
    // READ BACK (gate D51): the engine skips a key it cannot resolve with a
    // console warning, which production strips, so a misspelt key looked coloured.
    const __r = __check(${JSON.stringify(Object.keys(validated.data))});
    if (!__r.done.length) {
      return { success: false, unmatched: __r.notFound,
        error: 'no region was coloured: none of the keys is on this map. Ids on this map include ' + __sampleIds() + '; names work too.' };
    }
    const __res = { success: true, regionsColored: __r.done.length, colored: __r.done };
    if (__legend && __legend.id !== undefined) __res.legendId = __legend.id;
    if (__r.notFound.length) { __res.unmatched = __r.notFound; __res.warning = 'not on this map, so not coloured: ' + __r.notFound.join(', ') + '.'; }
    return __res;
  } catch (error) {
    return { success: false, error: error.message };
  }
})();
`.trim();
  }

  /**
   * Generate code to add a map marker
   */
  generateAddMarker(input: AddMarkerInput): string {
    const validated = AddMarkerInputSchema.parse(input);
    const options: Record<string, unknown> = {
      lat: validated.lat,
      lon: validated.lon,
    };
    if (validated.label) options.label = validated.label;
    if (validated.color) options.color = validated.color;
    if (validated.size) options.size = validated.size;
    if (validated.pulse !== undefined) options.pulse = validated.pulse;
    if (validated.shape) options.shape = validated.shape;

    return `
// Add map marker
(function() {
  if (!app.mapSystem) {
    return { success: false, error: 'Map system not available' };
  }

  try {
    // addMarker(longitude, latitude, options). One object went in as the
    // longitude, projected to NaN, and the engine returned null while this
    // reported success with the made-up id 'marker_added' (gate D51).
    const __o = ${JSON.stringify(options)};
    const marker = app.mapSystem.addMarker(__o.lon, __o.lat, __o);
    if (!marker) {
      return { success: false, error: 'no marker was added: [' + __o.lat + ', ' + __o.lon + '] (lat, lon) is outside the visible map, or no map is loaded.' };
    }
    // A REGISTRY id, so modify / animate / delete can take it. register()
    // leaves the marker inside the map group; registerItem would move it out,
    // and it would stop panning and clearing with the map.
    const markerId = app.itemRegistry.register(marker, 'mapMarker', { lat: __o.lat, lon: __o.lon, label: __o.label || null }, 'user');
    return { success: true, markerId: markerId, position: [marker.position.x, marker.position.y] };
  } catch (error) {
    return { success: false, error: error.message };
  }
})();
`.trim();
  }

  /**
   * Generate code to add map labels
   */
  generateAddMapLabels(input: AddMapLabelsInput): string {
    const validated = AddMapLabelsInputSchema.parse(input);
    const regionsStr = validated.regions ? JSON.stringify(validated.regions) : 'null';
    const optionsStr = validated.options ? JSON.stringify(validated.options) : '{}';

    return `
// Add map labels
(function() {
  if (!app.mapSystem) {
    return { success: false, error: 'Map system not available' };
  }

  try {
    // addLabels() has never existed. addRegionLabel(regionId, options) is the
    // engine's own per-region call, and this tool's input is a list of regions,
    // so the loop IS the mapping — applyCustomLabels takes a
    // {regionId: text} map instead, which is a different question.
    const _labelled = [];
    const _missed = [];
    for (const _r of ${regionsStr}) {
      const _item = app.mapSystem.addRegionLabel(_r, ${optionsStr});
      (_item ? _labelled : _missed).push(_r);
    }
    return { success: _labelled.length > 0, labelled: _labelled, count: _labelled.length,
      ...(_missed.length ? { notLabelled: _missed, note: 'no region on this map matched these ids — check get_highlighted_map_regions or the map you loaded.' } : {}) };
  } catch (error) {
    return { success: false, error: error.message };
  }
})();
`.trim();
  }

  /**
   * Generate code to pan the map
   */
  generatePanMap(input: PanMapInput): string {
    const validated = PanMapInputSchema.parse(input);
    const options: Record<string, unknown> = {};
    if (validated.animate !== undefined) options.animate = validated.animate;
    if (validated.duration !== undefined) options.duration = validated.duration;

    // REFUSED, HONESTLY (gate run 2, 1.6.19). Run 1 turned pan into a camera
    // pan, which moves the studio VIEW but not the map: a canvas-framed export
    // ignores the camera, so the call reported success and the export was
    // unchanged. The map itself cannot be moved without breaking geoToCanvas
    // (it projects against the untransformed map, so markers would land in the
    // wrong place). Until the engine has a map view transform, say so.
    return `(function() { return { success: false, error: ${jsLiteral(MAP_VIEW_REFUSAL('pan'))} }; })();`;
  }

  /**
   * Generate code to zoom the map
   */
  generateZoomMap(input: ZoomMapInput): string {
    const validated = ZoomMapInputSchema.parse(input);
    const options: Record<string, unknown> = {};
    if (validated.animate !== undefined) options.animate = validated.animate;
    if (validated.duration !== undefined) options.duration = validated.duration;

    // Refused for the same reason as pan (see generatePanMap).
    return `(function() { return { success: false, error: ${jsLiteral(MAP_VIEW_REFUSAL('zoom'))} }; })();`;
  }

  /**
   * Generate code to export map configuration
   */
  generateExportMap(): string {
    return `
// Export map configuration
(function() {
  if (!app.mapSystem) {
    return { success: false, error: 'Map system not available' };
  }

  try {
    // exportMap() has never existed. exportGeoJSON() is the real one, and it
    // returns the geometry rather than a "configuration" — named accordingly
    // instead of being spread into a shape the caller cannot rely on.
    if (typeof app.mapSystem.exportGeoJSON !== 'function') {
      return { success: false, error: 'this studio cannot export map data — app.mapSystem.exportGeoJSON is unavailable.' };
    }
    const geojson = app.mapSystem.exportGeoJSON();
    const info = typeof app.mapSystem.getMapSourceInfo === 'function' ? app.mapSystem.getMapSourceInfo() : null;
    return { success: true, geojson, ...(info ? { source: info } : {}) };
  } catch (error) {
    return { success: false, error: error.message };
  }
})();
`.trim();
  }

  /**
   * Generate code to import a custom map
   */
  generateImportCustomMap(input: ImportCustomMapInput): string {
    const validated = ImportCustomMapInputSchema.parse(input);
    const optionsStr = validated.options ? JSON.stringify(validated.options) : '{}';

    if (validated.url) {
      return `
// Import custom map from URL
(async function() {
  if (!app.mapSystem) {
    return { success: false, error: 'Map system not available' };
  }

  try {
    const result = await app.mapSystem.importCustomMap(${jsLiteral(validated.url)}, ${optionsStr});
    // A summary, not the engine's return: that carries the Paper group and
    // the region Map, which serialised into a raw Paper.js dump (gate N1).
    const __r = result && result.regions;
    const __n = (__r && (__r.size ?? __r.length)) || (result && result.geoData && result.geoData.features ? result.geoData.features.length : 0);
    return { success: !!result, mapId: (result && result.mapId) || null, regions: __n, regionIds: (__r && __r.size ? Array.from(__r.keys()) : ((result && result.geoData && result.geoData.features) || []).map(function (f) { return (f.properties && f.properties.name) || f.id; })).slice(0, 50) };
  } catch (error) {
    return { success: false, error: error.message };
  }
})();
`.trim();
    } else if (validated.geoJson) {
      return `
// Import custom GeoJSON map
(async function() {
  if (!app.mapSystem) {
    return { success: false, error: 'Map system not available' };
  }

  try {
    const result = await app.mapSystem.importCustomMap(${JSON.stringify(validated.geoJson)}, ${optionsStr});
    // A summary, not the engine's return: that carries the Paper group and
    // the region Map, which serialised into a raw Paper.js dump (gate N1).
    const __r = result && result.regions;
    const __n = (__r && (__r.size ?? __r.length)) || (result && result.geoData && result.geoData.features ? result.geoData.features.length : 0);
    return { success: !!result, mapId: (result && result.mapId) || null, regions: __n, regionIds: (__r && __r.size ? Array.from(__r.keys()) : ((result && result.geoData && result.geoData.features) || []).map(function (f) { return (f.properties && f.properties.name) || f.id; })).slice(0, 50) };
  } catch (error) {
    return { success: false, error: error.message };
  }
})();
`.trim();
    }

    return `
// Import custom map - no source provided
(function() {
  return { success: false, error: 'Either url or geoJson must be provided' };
})();
`.trim();
  }

  /**
   * Generate code to get region at a point (hit testing)
   */
  generateGetRegionAtPoint(input: GetRegionAtPointInput): string {
    const validated = GetRegionAtPointInputSchema.parse(input);

    return `
// Get region at canvas point
(function() {
  if (!app.mapSystem) {
    return { success: false, error: 'Map system not available' };
  }

  try {
    if (!app.mapSystem.currentMap) {
      return { success: false, error: 'no map is loaded. Load one with pinepaper_map {action: "load"} first.' };
    }
    // canvasToGeo takes ONE [x, y] argument; (x, y) handed it a bare number.
    const coord = typeof app.mapSystem.canvasToGeo === 'function' ? app.mapSystem.canvasToGeo([${validated.x}, ${validated.y}]) : null;
    // The hit test the studio's own hover uses (getRegionAtPoint never existed).
    const f = app.mapSystem._findFeatureAtCanvasPoint(${validated.x}, ${validated.y});
    if (!f) return { success: true, regionId: null, coordinate: coord, message: 'no region at this point (off the map, or ocean)' };
    const p = f.properties || {};
    return { success: true, regionId: f._mapId !== undefined ? f._mapId : (p.id || p.ISO_A3 || p.name || null),
      regionName: f._mapName || p.name || p.NAME || null, coordinate: coord, properties: p };
  } catch (error) {
    return { success: false, error: error.message };
  }
})();
`.trim();
  }

  // ===========================================================================
  // MAP ANIMATION/CSV CODE GENERATORS
  // ===========================================================================

  /**
   * Generate code to animate map regions with keyframes
   */
  generateAnimateMapRegions(input: AnimateMapRegionsInput): string {
    const validated = AnimateMapRegionsInputSchema.parse(input);
    const regionsStr = JSON.stringify(validated.regions);

    return `
// Animate map regions with keyframes
(function() {
  if (!app.mapSystem) {
    return { success: false, error: 'Map system not available' };
  }

  try {
    const result = app.mapSystem.animateRegions({
      duration: ${validated.duration || 5},
      loop: ${validated.loop !== false},
      regions: ${regionsStr}
    });
    return { success: true, animatedRegions: Object.keys(${regionsStr}), duration: ${validated.duration || 5}, errors: result?.errors || [] };
  } catch (error) {
    return { success: false, error: error.message };
  }
})();
`.trim();
  }

  /**
   * Generate code to create wave animation across map regions
   */
  generateAnimateMapWave(input: AnimateMapWaveInput): string {
    const validated = AnimateMapWaveInputSchema.parse(input);
    const colorsStr = validated.colors ? JSON.stringify(validated.colors) : '["#ef4444", "#fbbf24", "#22c55e", "#3b82f6"]';

    return `
// Create wave animation across map regions
(function() {
  if (!app.mapSystem) {
    return { success: false, error: 'Map system not available' };
  }

  try {
    const result = app.mapSystem.animateRegionsWave({
      duration: ${validated.duration || 10},
      loop: ${validated.loop !== false},
      colors: ${colorsStr},${validated.waveSpeed !== undefined ? `
      waveSpeed: ${validated.waveSpeed},` : ''}
      waveDirection: ${jsLiteral(validated.waveDirection || 'horizontal')}
    });
    return { success: true, animatedRegions: result?.animatedRegions || [], totalRegions: result?.totalRegions || 0 };
  } catch (error) {
    return { success: false, error: error.message };
  }
})();
`.trim();
  }

  /**
   * Generate code to stop map animations
   */
  generateStopMapAnimations(input: StopMapAnimationsInput): string {
    const validated = StopMapAnimationsInputSchema.parse(input);
    const regionsStr = validated.regions ? JSON.stringify(validated.regions) : 'null';

    return `
// Stop map region animations
(function() {
  if (!app.mapSystem) {
    return { success: false, error: 'Map system not available' };
  }

  try {
    app.mapSystem.stopRegionAnimations({
      regions: ${regionsStr},
      resetColors: ${validated.resetColors !== false}
    });
    return { success: true };
  } catch (error) {
    return { success: false, error: error.message };
  }
})();
`.trim();
  }

  /**
   * Generate code to get animated map regions
   */
  generateGetAnimatedMapRegions(): string {
    return `
// Get animated map regions
(function() {
  if (!app.mapSystem) {
    return { success: false, error: 'Map system not available' };
  }

  try {
    const result = app.mapSystem.getAnimatedRegions();
    return { animatedRegions: result?.animatedRegions || [], count: result?.count || 0 };
  } catch (error) {
    return { success: false, error: error.message };
  }
})();
`.trim();
  }

  /**
   * Generate code to export map region data as CSV
   */
  generateExportMapRegionCSV(input: ExportMapRegionCSVInput): string {
    const validated = ExportMapRegionCSVInputSchema.parse(input);

    return `
// Export map region data as CSV
(function() {
  if (!app.mapSystem) {
    return { success: false, error: 'Map system not available' };
  }

  try {
    const result = app.mapSystem.exportRegionDataCSV({
      includeHighlighted: ${validated.includeHighlighted !== false},
      includeSelected: ${validated.includeSelected !== false},
      includeColors: ${validated.includeColors !== false},
      download: ${validated.download === true},
      filename: ${jsLiteral(validated.filename || 'map-regions.csv')}
    });
    return { success: true, csv: result?.csv || '', regionCount: result?.regionCount || 0 };
  } catch (error) {
    return { success: false, error: error.message };
  }
})();
`.trim();
  }

  /**
   * Generate code to import CSV data to update map regions
   */
  generateImportMapRegionCSV(input: ImportMapRegionCSVInput): string {
    const validated = ImportMapRegionCSVInputSchema.parse(input);
    // Escape the CSV text for JavaScript string
    const escapedCsv = validated.csvText.replace(/\\/g, '\\\\').replace(/`/g, '\\`').replace(/\$/g, '\\$');

    return `
// Import CSV data to update map regions
(function() {
  if (!app.mapSystem) {
    return { success: false, error: 'Map system not available' };
  }

  try {
    // importRegionDataCSV(csvText, options) — the TEXT is positional, and it
    // was being passed inside the options bag where nothing read it.
    const result = app.mapSystem.importRegionDataCSV(\`${escapedCsv}\`, {
      applyColors: ${validated.applyColors !== false},
      applyHighlight: ${validated.applyHighlight !== false},
      applySelection: ${validated.applySelection !== false}
    });
    return { success: true, updatedRegions: result?.updatedRegions || 0, notFound: result?.notFound || [], errors: result?.errors || [] };
  } catch (error) {
    return { success: false, error: error.message };
  }
})();
`.trim();
  }

  /**
   * Generate code to select map regions
   */
  generateSelectMapRegions(input: SelectMapRegionsInput): string {
    const validated = SelectMapRegionsInputSchema.parse(input);
    const regionIds = JSON.stringify(validated.regionIds);

    return `
// Select map regions
(function() {
  if (!app.mapSystem) {
    return { success: false, error: 'Map system not available' };
  }

  try {
    app.mapSystem.selectRegions(${regionIds});
    return { success: true, selected: ${regionIds} };
  } catch (error) {
    return { success: false, error: error.message };
  }
})();
`.trim();
  }

  /**
   * Generate code to deselect map regions
   */
  generateDeselectMapRegions(input: DeselectMapRegionsInput): string {
    const validated = DeselectMapRegionsInputSchema.parse(input);
    const regionIds = validated.regionIds ? JSON.stringify(validated.regionIds) : 'null';

    return `
// Deselect map regions
(function() {
  if (!app.mapSystem) {
    return { success: false, error: 'Map system not available' };
  }

  try {
    app.mapSystem.deselectRegions(${regionIds});
    return { success: true };
  } catch (error) {
    return { success: false, error: error.message };
  }
})();
`.trim();
  }

  /**
   * Generate code to get highlighted map regions
   */
  generateGetHighlightedMapRegions(): string {
    return `
// Get highlighted map regions
(function() {
  if (!app.mapSystem) {
    return { success: false, error: 'Map system not available' };
  }

  try {${this.mapRegionReadbackJs()}
    // getHighlightedRegions returns an ARRAY of {regionId, name, path}; this
    // read result.highlighted off it and always answered [] (gate D51). It also
    // walks regionPaths, empty on a rasterised map, so the override channel is
    // read as well.
    const __byId = new Map();
    (app.mapSystem.getHighlightedRegions() || []).forEach(function (r) { __byId.set(r.regionId, { regionId: r.regionId, name: r.name }); });
    __overridden().forEach(function (r) { __byId.set(r.regionId, r); });
    const __list = Array.from(__byId.values());
    return { success: true, highlighted: __list, count: __list.length,
      note: 'highlight and apply_colors share one colour channel, so this lists every region either has coloured.' };
  } catch (error) {
    return { success: false, error: error.message };
  }
})();
`.trim();
  }

  // -------------------------------------------------------------------------
  // Globe + World Tour
  // -------------------------------------------------------------------------

  /**
   * Generate code to enable globe (orthographic) mode
   */
  generateGlobeEnable(input: GlobeEnableInput): string {
    const validated = GlobeEnableInputSchema.parse(input);
    const optionsStr = JSON.stringify(validated);

    return `
// Enable globe mode
(function() {
  if (!app.mapSystem) {
    return { success: false, error: 'Map system not available' };
  }
  if (typeof app.mapSystem.enableGlobeMode !== 'function') {
    return { success: false, error: 'enableGlobeMode unavailable on this build (update the canvas)' };
  }

  try {
    app.mapSystem.enableGlobeMode(${optionsStr});
    return { success: true };
  } catch (error) {
    return { success: false, error: error.message };
  }
})();
`.trim();
  }

  /**
   * Generate code to rotate the globe to a coordinate (versor slerp)
   */
  generateGlobeRotateTo(input: GlobeRotateToInput): string {
    const validated = GlobeRotateToInputSchema.parse(input);
    const durationArg = validated.duration !== undefined ? `, ${validated.duration}` : '';

    return `
// Rotate globe to coordinate
(function() {
  if (!app.mapSystem) {
    return { success: false, error: 'Map system not available' };
  }
  if (typeof app.mapSystem.rotateGlobeTo !== 'function') {
    return { success: false, error: 'rotateGlobeTo unavailable on this build (update the canvas)' };
  }

  try {
    app.mapSystem.rotateGlobeTo(${validated.lon}, ${validated.lat}${durationArg});
    return { success: true, rotateTo: [${validated.lon}, ${validated.lat}] };
  } catch (error) {
    return { success: false, error: error.message };
  }
})();
`.trim();
  }

  /**
   * Generate code to continuously spin the globe
   */
  generateGlobeSpin(input: GlobeSpinInput): string {
    const validated = GlobeSpinInputSchema.parse(input);
    const optionsStr = JSON.stringify(validated);

    return `
// Spin globe continuously
(function() {
  if (!app.mapSystem) {
    return { success: false, error: 'Map system not available' };
  }
  if (typeof app.mapSystem.animateGlobeRotation !== 'function') {
    return { success: false, error: 'animateGlobeRotation unavailable on this build (update the canvas)' };
  }

  try {
    const callbackId = app.mapSystem.animateGlobeRotation(${optionsStr});
    return { success: true, callbackId: callbackId || null };
  } catch (error) {
    return { success: false, error: error.message };
  }
})();
`.trim();
  }

  /**
   * Generate code to run a world tour across regions or coordinates
   */
  generateWorldTour(input: WorldTourInput): string {
    const validated = WorldTourInputSchema.parse(input);
    const optionsStr = JSON.stringify(validated);

    return `
// World tour across regions / coordinates
(function() {
  if (!app.mapSystem) {
    return { success: false, error: 'Map system not available' };
  }
  if (typeof app.mapSystem.worldTour !== 'function') {
    return { success: false, error: 'worldTour unavailable on this build (update the canvas)' };
  }

  try {
    const tourId = app.mapSystem.worldTour(${optionsStr});
    return { success: true, tourId: tourId || null };
  } catch (error) {
    return { success: false, error: error.message };
  }
})();
`.trim();
  }

  /**
   * Generate code to stop a running world tour
   */
  generateStopWorldTour(input: StopWorldTourInput): string {
    const validated = StopWorldTourInputSchema.parse(input);
    const idArg = validated.id !== undefined ? JSON.stringify(validated.id) : '';

    return `
// Stop world tour
(function() {
  if (!app.mapSystem) {
    return { success: false, error: 'Map system not available' };
  }
  if (typeof app.mapSystem.stopWorldTour !== 'function') {
    return { success: false, error: 'stopWorldTour unavailable on this build (update the canvas)' };
  }

  try {
    app.mapSystem.stopWorldTour(${idArg});
    return { success: true };
  } catch (error) {
    return { success: false, error: error.message };
  }
})();
`.trim();
  }

  /**
   * Generate code to pin a canvas item to a globe surface coordinate
   */
  generatePinToGlobe(input: PinToGlobeInput): string {
    const validated = PinToGlobeInputSchema.parse(input);
    const itemId = validated.itemId;
    const opts = JSON.stringify({ hideOnFarSide: validated.hideOnFarSide });

    return `
// Pin item to globe coordinate
(function() {
  if (!app.mapSystem) {
    return { success: false, error: 'Map system not available' };
  }
  if (typeof app.mapSystem.pinItemToGlobe !== 'function') {
    return { success: false, error: 'pinItemToGlobe unavailable on this build (update the canvas)' };
  }

  const item = (app.getItemById && app.getItemById(${JSON.stringify(itemId)})) || (app.itemRegistry && app.itemRegistry.get && app.itemRegistry.get(${JSON.stringify(itemId)}) && (app.itemRegistry.get(${JSON.stringify(itemId)}).item || app.itemRegistry.get(${JSON.stringify(itemId)})));
  if (!item) {
    return { success: false, error: 'Item ' + ${jsLiteral(itemId)} + ' not found' };
  }

  try {
    const pinned = app.mapSystem.pinItemToGlobe(item, ${validated.lon}, ${validated.lat}, ${opts});
    return { success: !!pinned, pinned: !!pinned };
  } catch (error) {
    return { success: false, error: error.message };
  }
})();
`.trim();
  }

  /**
   * Generate code to tour a canvas item along regions or coordinates
   */
  generateTourItem(input: TourItemInput): string {
    const validated = TourItemInputSchema.parse(input);
    const itemId = validated.itemId;
    const { itemId: _omit, regions, coords, ...rest } = validated;
    const optsStr = JSON.stringify(rest);

    return `
// Tour item along regions / coordinates
(function() {
  if (!app.mapSystem) {
    return { success: false, error: 'Map system not available' };
  }

  const item = (app.getItemById && app.getItemById(${JSON.stringify(itemId)})) || (app.itemRegistry && app.itemRegistry.get && app.itemRegistry.get(${JSON.stringify(itemId)}) && (app.itemRegistry.get(${JSON.stringify(itemId)}).item || app.itemRegistry.get(${JSON.stringify(itemId)})));
  if (!item) {
    return { success: false, error: 'Item ' + ${jsLiteral(itemId)} + ' not found' };
  }

  try {
    ${regions
      ? `if (typeof app.mapSystem.tourRegions !== 'function') { return { success: false, error: 'tourRegions unavailable on this build (update the canvas)' }; }
    const tourId = app.mapSystem.tourRegions(item, ${JSON.stringify(regions)}, ${optsStr});`
      : `if (typeof app.mapSystem.tourItemAlongCoords !== 'function') { return { success: false, error: 'tourItemAlongCoords unavailable on this build (update the canvas)' }; }
    const tourId = app.mapSystem.tourItemAlongCoords(item, ${JSON.stringify(coords || [])}, ${optsStr});`}
    return { success: true, tourId: tourId || null };
  } catch (error) {
    return { success: false, error: error.message };
  }
})();
`.trim();
  }

  /**
   * Generate code to export the complete scene state
   */
  /**
   * pinepaper_place_on_surface (FxTool #56): app.placeOnSurface corner-pins
   * the UI into the photo's screen, mattes it so a hand stays in front, and
   * BAKES it into the photo's pixels. Async. Only plain fields come back.
   */
  generatePlaceOnSurface(input: z.infer<typeof PlaceOnSurfaceInputSchema>): string {
    // Named, not spread: a spread makes every field look consumed, which is
    // how an accepted-and-ignored option hides (the guard test reads these).
    const opts: Record<string, unknown> = {};
    if (input.quad !== undefined) opts.quad = input.quad;
    if (input.quadSpace !== undefined) opts.quadSpace = input.quadSpace;
    if (input.occlusion !== undefined) opts.occlusion = input.occlusion;
    if (input.key !== undefined) opts.key = input.key;
    if (input.erode !== undefined) opts.erode = input.erode;
    if (input.matteBlur !== undefined) opts.matteBlur = input.matteBlur;
    if (input.soften !== undefined) opts.soften = input.soften;
    if (input.glare !== undefined) opts.glare = input.glare;
    if (input.spill !== undefined) opts.spill = input.spill;
    if (input.spillRadius !== undefined) opts.spillRadius = input.spillRadius;
    if (input.tint !== undefined) opts.tint = input.tint;
    if (input.slot !== undefined) opts.slot = input.slot;
    if (input.hideSource !== undefined) opts.hideSource = input.hideSource;
    const { photoId, sourceId } = input;
    return `
// Place a UI onto a screen in a photo
(async function() {
  if (typeof app.placeOnSurface !== 'function') { return { success: false, error: 'app.placeOnSurface unavailable — update FxTool' }; }
  const r = await app.placeOnSurface(${JSON.stringify(photoId)}, ${JSON.stringify(sourceId)}, ${JSON.stringify(opts)});
  if (!r || r.ok === false) { return { success: false, error: (r && r.error) || 'the UI could not be placed' }; }
  return { success: true, photoId: r.id, slot: r.slot, quad: r.quad, detected: r.detected || null,
    key: r.key, matteCoverage: r.matteCoverage, ...(r.lostSlots && r.lostSlots.length ? { lostSlots: r.lostSlots } : {}) };
})();`.trim();
  }

  /**
   * A RESTORABLE project document (D28): app.captureProjectDocument, the
   * engine's own durable format (core/ProjectDocument.js), which carries
   * relations, rigging, connectors, scene chains and animation config.
   * NOT exportProjectJSON: the engine documents that one as a bare Paper tree
   * that drops roughly half of a non-trivial scene.
   */
  generateCaptureProject(name?: string): string {
    return `
// Capture a restorable project document
(function() {
  if (typeof app.captureProjectDocument !== 'function') { return { success: false, error: 'app.captureProjectDocument unavailable — update FxTool' }; }
  ${SCENE_COUNTS_JS}
  const doc = app.captureProjectDocument(${JSON.stringify(name ? { name } : {})});
  // What the document CANNOT carry (D29): render hooks added as raw functions
  // and frame callbacks from generated code. Named, never dropped in silence.
  const __un = (doc && Array.isArray(doc.unserialized)) ? doc.unserialized
    : (app.listUnserializedCallbacks ? app.listUnserializedCallbacks() : []);
  return { success: true, json: JSON.stringify(doc), counts: __ppSceneCounts(), unserialized: __un };
})();`.trim();
  }

  /** Load a staged project document (window.__ppStage.projectDoc), replacing the scene. */
  generateLoadProject(strict: boolean): string {
    return `
// Load a project document, replacing the current scene
(function() {
  if (typeof app.loadProjectDocument !== 'function') { return { success: false, error: 'app.loadProjectDocument unavailable — update FxTool' }; }
  ${SCENE_COUNTS_JS}
  const text = window.__ppStage && window.__ppStage.projectDoc;
  if (typeof text !== 'string' || !text) { return { success: false, error: 'no project document was staged' }; }
  // Second guard, in the page: nothing but a project document reaches the loader.
  let __doc = null;
  try { __doc = JSON.parse(text); } catch (e) { return { success: false, error: 'not a PinePaper scene file (not JSON); nothing was changed' }; }
  if (!__doc || __doc.kind !== 'pinepaper.project') { return { success: false, error: 'not a PinePaper scene file (no kind "pinepaper.project"); nothing was changed' }; }
  const r = app.loadProjectDocument(__doc, { strict: ${strict ? 'true' : 'false'} });
  if (!r || r.ok === false) { return { success: false, error: 'the document was refused: ' + ((r && r.errors && r.errors.join('; ')) || 'invalid project document'), warnings: (r && r.warnings) || [] }; }
  return { success: true, counts: __ppSceneCounts(), warnings: r.warnings || [], meta: r.meta || null };
})();`.trim();
  }

  generateExportScene(): string {
    return `
// Export complete scene state
(function() {
  try {
    const items = [];
    const relations = [];
    const decorative = [];

    // Collect items from registry.
    //
    // ItemRegistry exposes get/getAll — never \`entries()\`. Iterating a
    // non-existent method threw on EVERY call, so this tool has never once
    // returned a scene. getAll() yields registry ENTRIES
    // ({ itemId, item, type, properties }), not bare Paper items, so the
    // geometry has to be read off entry.item.
    if (app.itemRegistry && typeof app.itemRegistry.getAll === 'function') {
      for (const entry of app.itemRegistry.getAll()) {
        const item = entry.item;
        if (!item) continue;
        const itemData = {
          id: entry.itemId,
          type: entry.type || item.data?.type || item.className?.toLowerCase() || 'unknown',
          position: item.position ? { x: item.position.x, y: item.position.y } : null,
          bounds: item.bounds ? {
            x: item.bounds.x,
            y: item.bounds.y,
            width: item.bounds.width,
            height: item.bounds.height
          } : null,
          properties: {}
        };

        // Collect common properties
        if (item.fillColor) itemData.properties.fillColor = item.fillColor.toCSS ? item.fillColor.toCSS() : item.fillColor;
        if (item.strokeColor) itemData.properties.strokeColor = item.strokeColor.toCSS ? item.strokeColor.toCSS() : item.strokeColor;
        if (item.strokeWidth) itemData.properties.strokeWidth = item.strokeWidth;
        if (item.opacity !== undefined) itemData.properties.opacity = item.opacity;
        // TRUE ROTATION, not the property. create() BAKES an angle into the path
        // segments under Paper's applyMatrix default, so item.rotation reads back 0 on
        // an item that is visibly rotated. Reporting that 0 is why "I could not rotate
        // a rectangle" was filed against an engine that rotates correctly. The engine
        // records the baked offset at item.data._bakedRotation and sums the two itself
        // (PinePaper.js does exactly this); read the same sum rather than the half of
        // it that happens to be zero.
        const _rot = typeof app.authoredRotation === 'function' ? app.authoredRotation(item) : ((item.data?._bakedRotation || 0) + (item.rotation || 0));
        if (_rot) itemData.properties.rotation = _rot;
        if (item.data?.content) itemData.properties.content = item.data.content;
        if (item.visible === false) itemData.properties.visible = false;

        // THE SECOND TIMELINE. A video/audio item carries its own clip window
        // (media-time in/out) plus where that window sits on the project
        // timeline. Without it a consumer sees "there is a video here" and has
        // no idea which 5 seconds of it play, or when.
        const p = entry.properties || {};
        if (p.inPoint !== undefined || p.outPoint !== undefined || p.clipStartTime !== undefined) {
          itemData.clip = {
            clipStartTime: p.clipStartTime ?? 0,   // project-timeline start, s
            inPoint: p.inPoint ?? 0,               // media-time in, s
            outPoint: p.outPoint ?? null           // media-time out, s
          };
        }

        // When this item is on screen at all, merged across keyframe clip
        // window / loop / mask / relation windows / effects / media clip.
        // null end = open-ended. Static items report null.
        if (typeof app.activeWindowOf === 'function') {
          try {
            const w = app.activeWindowOf(entry.itemId);
            if (w) itemData.activeWindow = w;
          } catch (_) { /* non-fatal — an item without a window is just static */ }
        }

        if (item.data?.isDecorative) {
          decorative.push(itemData);
        } else {
          items.push(itemData);
        }
      }
    }

    // Collect relations — the EDGE LIST, which with the items above is the
    // scene DAG.
    //
    // \`app.getRelations()\` takes an itemId; called bare it returns [], so the
    // old code emitted an empty edge list for every scene. exportForSave() is
    // the canonical whole-graph dump (the same one history persistence uses)
    // and returns { fromId, toId, relation, params }.
    if (app.relationRegistry && typeof app.relationRegistry.exportForSave === 'function') {
      for (const rel of app.relationRegistry.exportForSave()) {
        relations.push({
          sourceId: rel.fromId,
          targetId: rel.toId ?? null,   // null = self-relation, not a missing edge
          type: rel.relation,
          params: rel.params
        });
      }
    }

    // Get background color and canvas size
    const backgroundColor = app.canvasEl?.style?.backgroundColor || null;
    const canvasSize = app.getCanvasSize ? app.getCanvasSize() : { width: 800, height: 600 };

    return {
      success: true,
      items: items,
      relations: relations,
      decorative: decorative,
      backgroundColor: backgroundColor,
      canvasSize: canvasSize,
      itemCount: items.length,
      relationCount: relations.length,
      // NOT A BACKUP (D28). This summary carries positions and bounds, not
      // keyframe tracks, rigging or scene chains: a scene saved this way and
      // rebuilt from it has no motion. Said in the result, not only in docs.
      note: 'summary for inspection: animation tracks, rigging and scene chains are not included and this cannot be restored. To save a restorable scene: pinepaper_export_scene with full: true, then pinepaper_import_scene.'
    };
  } catch (error) {
    return { success: false, error: error.message };
  }
})();
`.trim();
  }

  /**
   * Generate code to export map as GeoJSON with current styling
   */
  generateExportMapGeoJson(options: {
    includeStyles?: boolean;
    includeMetadata?: boolean;
    selectedOnly?: boolean;
    download?: boolean;
    filename?: string;
  } = {}): string {
    const includeStyles = options.includeStyles !== false;
    const includeMetadata = options.includeMetadata !== false;
    const selectedOnly = options.selectedOnly || false;
    const download = options.download || false;
    const filename = options.filename || 'map-export.geojson';

    return `
// Export map as GeoJSON
(function() {
  if (!app.mapSystem) {
    return { success: false, error: 'Map system not available' };
  }

  try {
    const result = app.mapSystem.exportGeoJSON({
      includeStyles: ${includeStyles},
      includeMetadata: ${includeMetadata},
      selectedOnly: ${selectedOnly},
      download: ${download},
      filename: ${JSON.stringify(filename)}
    });
    return result;
  } catch (error) {
    return { success: false, error: error.message };
  }
})();
`.trim();
  }

  /**
   * Generate code to export original map GeoJSON (unmodified boundaries)
   */
  generateExportOriginalMapGeoJson(options: {
    download?: boolean;
    filename?: string;
  } = {}): string {
    const download = options.download || false;
    const filename = options.filename || 'map-source.geojson';

    return `
// Export original map GeoJSON
(function() {
  if (!app.mapSystem) {
    return { success: false, error: 'Map system not available' };
  }

  try {
    // Two methods, not one with a flag: getOriginalGeoJSON() returns the data,
    // downloadOriginalGeoJSON(filename) hands it to the browser.
    // exportOriginalGeoJSON has never existed.
    const result = ${download}
      ? app.mapSystem.downloadOriginalGeoJSON(${JSON.stringify(filename)})
      : app.mapSystem.getOriginalGeoJSON();
    if (result === null || result === undefined) {
      return { success: false, error: 'no map is loaded, so there is no source GeoJSON to return' };
    }
    return result;
  } catch (error) {
    return { success: false, error: error.message };
  }
})();
`.trim();
  }

  /**
   * Generate code to get map source info
   */
  generateGetMapSourceInfo(): string {
    return `
// Get map source info
(function() {
  if (!app.mapSystem) {
    return { success: false, error: 'Map system not available' };
  }

  try {
    const result = app.mapSystem.getMapSourceInfo();
    return result;
  } catch (error) {
    return { success: false, error: error.message };
  }
})();
`.trim();
  }

  /**
   * Generate code to register a Paper.js item
   */
  generateRegisterItem(input: {
    itemJson: object;
    itemType: string;
    properties?: Record<string, unknown>;
  }): string {
    const itemJsonStr = JSON.stringify(input.itemJson);
    const propertiesStr = input.properties ? JSON.stringify(input.properties) : '{}';

    return `
// Register Paper.js item
(function() {
  try {
    // Import the Paper.js item from JSON
    const item = paper.project.importJSON(${itemJsonStr});
    // importJSON accepts anything: { bogus: true } came back as an object with
    // no bounds and was registered as an item (found by the 1.6.19 gate). Only
    // a real Paper item with geometry may be registered.
    if (!item || !(item instanceof paper.Item) || !item.bounds) {
      try { if (item && typeof item.remove === 'function') item.remove(); } catch (e) {}
      return { success: false, error: 'itemJson is not a Paper.js item (pass the output of item.exportJSON())' };
    }

    // REGISTER THROUGH THE ENGINE (gate H1, 1.6.19). This used to call
    // app.itemRegistry.set(), which does not exist ("not a function", nothing
    // registered), with an id invented from .size (undefined, so 'item_NaN',
    // or a collision), and it moved every item into the TEXT group. The
    // registry's own register() mints the id, never steals a live one, treats
    // re-registration as an update, and returns the id it assigned.
    // importJSON already put the item in the active layer.
    if (!app.itemRegistry || typeof app.itemRegistry.register !== 'function') {
      try { item.remove(); } catch (e) {}
      return { success: false, error: 'app.itemRegistry.register unavailable — update FxTool' };
    }
    const customProps = ${propertiesStr};
    const itemId = app.itemRegistry.register(item, ${JSON.stringify(input.itemType)}, customProps, 'import');
    if (!itemId) {
      try { item.remove(); } catch (e) {}
      return { success: false, error: 'the registry refused the item' };
    }
    try { if (paper.view) paper.view.update(); } catch (e) {}

    return {
      success: true,
      itemId: itemId,
      type: ${JSON.stringify(input.itemType)},
      position: item.position ? { x: item.position.x, y: item.position.y } : null,
      bounds: item.bounds ? {
        x: item.bounds.x,
        y: item.bounds.y,
        width: item.bounds.width,
        height: item.bounds.height
      } : null
    };
  } catch (error) {
    return { success: false, error: error.message };
  }
})();
`.trim();
  }

  // =============================================================================
  // CUSTOM RELATION & CODE GENERATORS
  // =============================================================================

  generateRegisterCustomRelation(input: RegisterCustomRelationInput): string {
    const validated = RegisterCustomRelationInputSchema.parse(input);
    const paramsStr = validated.params ? JSON.stringify(validated.params) : '{}';
    const templatesStr = validated.templates ? JSON.stringify(validated.templates) : '[]';

    return `
// Register custom relation: ${oneLine(validated.name)}
(function() {
  try {
    app.registerRelationRule(${jsLiteral(validated.name)}, {
      description: ${JSON.stringify(validated.description || '')},
      params: ${paramsStr},
      compute: (ctx) => {
        const { fromPosition, toPosition, params, delta, time } = ctx;
        ${validated.computeFunction}
      },
      apply: (item, target, computed, params) => {
        ${validated.applyFunction}
      },
      templates: ${templatesStr},
      continuous: ${validated.continuous !== false},
      priority: ${validated.priority || 0}
    });
    // The definition as given, kept on the page so a later call can read it back (pinepaper_lint_scene
    // customRelations): the engine keeps the compiled rule, not the text an agent would edit.
    window.__ppCustomRelations = window.__ppCustomRelations || {};
    window.__ppCustomRelations[${jsLiteral(validated.name)}] = ${jsLiteral({ name: validated.name, ...(validated.description ? { description: validated.description } : {}), params: validated.params ?? {}, computeFunction: validated.computeFunction, applyFunction: validated.applyFunction, reads: customRelationReads(validated.params, validated.computeFunction, validated.applyFunction) })};
    return { success: true, relationName: ${jsLiteral(validated.name)}, message: 'Custom relation registered successfully' };
  } catch (error) {
    return { success: false, error: error.message };
  }
})();
`.trim();
  }

  generateExecuteCustomCode(input: ExecuteCustomCodeInput): string {
    const validated = ExecuteCustomCodeInputSchema.parse(input);
    const description = validated.description || 'Execute custom code';

    // ASYNC, because the code inside is not ours.
    //
    // This wrapped the caller's snippet in a SYNC IIFE, which does two things
    // to async work. A top-level `await` is a syntax error inside a
    // non-async function, so a snippet that awaits anything fails to parse at
    // all. And async work started without await returns a promise nobody
    // holds: the IIFE returns immediately, the tool reports success, and the
    // next call reads a canvas where the work has not happened yet.
    //
    // That is the whole async half of the engine — export, image import,
    // rigging bake, layout — unreachable from the one tool whose entire
    // purpose is reaching things the tool surface does not cover.
    //
    // An async IIFE is still a `(`-led expression statement, so the governor
    // captures its value, and executeCode's eval fallback already resolves a
    // returned promise. Both paths await it; neither needed changing.
    //
    // The code runs inside its own async arrow so its `return` is still its value; the value comes back under
    // __ppValue with the scene lint beside it, and a throw comes back as { step, itemId, reason }, never a bare
    // message (and never "undefined" for a thrown non-Error).
    return `
// ${oneLine(description)}
(async function() {
  // THE SCENE LINT AFTER THE CODE (FxTool lintScene().warnings): what the scene will show wrong without anything
  // failing (a centred title that runs out of the frame). Carried out under __ppLint; the server moves it beside the
  // result. A studio without lintScene says nothing.
  const __ppLintNow = function () {
    try {
      if (typeof app === 'undefined' || !app || typeof app.lintScene !== 'function') return [];
      const r = app.lintScene({ warningsOnly: true });
      return r && Array.isArray(r.warnings) ? r.warnings : [];
    } catch (e) {
      return [{ code: 'LINT_FAILED', severity: 'info', message: 'the scene lint could not run: ' + ((e && typeof e.message === 'string' && e.message) || 'no reason given') }];
    }
  };
  let __ppValue;
  try {
    __ppValue = await (async () => {
    ${validated.code}
    })();
  } catch (error) {
    const __ppReason = (error && typeof error.message === 'string' && error.message.trim()) ? error.message
      : (typeof error === 'string' && error.trim()) ? error : 'the custom code threw with no message';
    return { success: false, step: 'execute_custom_code', itemId: (error && typeof error.itemId === 'string') ? error.itemId : null,
      reason: __ppReason, error: __ppReason, ...((function () { const l = __ppLintNow(); return l.length ? { __ppLint: l } : {}; })()) };
  }
  // Only wrapped when the lint has something to say: otherwise the value is returned exactly as before.
  // __ppWrapped marks the wrapper itself: a code that returned undefined loses the __ppValue key on its way out
  // of the page (JSON drops undefined), and without the mark the server read the bare wrapper as the value, {}.
  const __ppL = __ppLintNow();
  return __ppL.length ? { __ppWrapped: true, __ppValue: __ppValue, __ppLint: __ppL } : __ppValue;
})();
`.trim();
  }

  // =============================================================================
  // MASK GENERATORS
  // =============================================================================

  generateApplyAnimatedMask(input: ApplyAnimatedMaskInput): string {
    const validated = ApplyAnimatedMaskInputSchema.parse(input);
    const optionsStr = validated.options ? JSON.stringify(validated.options) : '{}';
    const keyframesStr = validated.keyframes ? JSON.stringify(validated.keyframes) : 'null';
    const maskOptionsStr = validated.maskOptions ? JSON.stringify(validated.maskOptions) : '{}';

    const preset = validated.preset || validated.maskType || 'wipeLeft';

    // MODE 3 PASSED AN ANIMATION PRESET WHERE A MASK SHAPE GOES.
    //
    // applyCustomMask(item, maskType, keyframes, options) wants a SHAPE —
    // 'rectangle', 'circle', 'star'. With preset + keyframes this handed it
    // 'iris' or 'wipeLeft', which is an animation name, so the shape was
    // whatever the engine falls back to and the keyframes drove the wrong
    // geometry. maskType is the field that carries the shape, and it is only
    // used as the preset above when no preset was given at all.
    const customShape = validated.maskType && validated.maskType !== preset
      ? validated.maskType
      : 'rectangle';
    // An easing name the studio lacks is refused before the item is masked (the schema's list can be ahead of an
    // older studio's table).
    const maskEasingCheck = missingEasingsJs([...(validated.keyframes ?? []), { easing: validated.options?.easing }], `, itemId: ${JSON.stringify(validated.itemId)}`);
    // Per-preset options. Custom keyframes are an animated-mask extension —
    // when supplied, fall through to maskingSystem.applyCustomMask instead.
    return `
// Apply animated mask to ${oneLine(validated.itemId)}
(function() {
  if (!app.applyAnimatedMask) {
    return { success: false, error: 'Mask system not available' };
  }
  const item = app.getItemById(${jsLiteral(validated.itemId)});
  if (!item) return { success: false, error: 'Item not found: ' + ${jsLiteral(validated.itemId)} };

${maskEasingCheck}
  try {
    const mergedOpts = Object.assign({}, ${optionsStr}, ${maskOptionsStr});
    let maskedGroup;
    if (${keyframesStr} && app.maskingSystem && app.maskingSystem.applyCustomMask) {
      maskedGroup = app.maskingSystem.applyCustomMask(item, ${jsLiteral(customShape)}, ${keyframesStr}, mergedOpts);
    } else {
      maskedGroup = app.applyAnimatedMask(item, ${jsLiteral(preset)}, mergedOpts);
    }
    // A mask with an unknown ANIMATION preset still masks — the item just never
    // animates — so !!maskedGroup is true either way. The engine records which.
    const rej = maskedGroup && maskedGroup.data && maskedGroup.data.maskAnimationRejected;
    if (rej) {
      return {
        success: false,
        itemId: ${jsLiteral(validated.itemId)},
        error: 'Masked, but the animation preset "' + rej.requested + '" is unknown — it will NOT animate.',
        requested: rej.requested,
        known: rej.known,
      };
    }
${validated.keyframes ? maskKeyWarningsJs(validated.keyframes) : '    const __mw = [];'}
    return Object.assign({ success: !!maskedGroup, itemId: ${jsLiteral(validated.itemId)}, preset: ${jsLiteral(preset)} }, __mw.length ? { warnings: __mw } : {});
  } catch (error) {
    return { success: false, error: error.message };
  }
})();
`.trim();
  }

  generateApplyCustomMask(input: ApplyCustomMaskInput): string {
    const validated = ApplyCustomMaskInputSchema.parse(input);
    const keyframesStr = JSON.stringify(validated.keyframes);
    const maskOptionsStr = validated.maskOptions ? JSON.stringify(validated.maskOptions) : '{}';

    return `
// Apply custom mask to ${oneLine(validated.itemId)}
(function() {
  if (!app.maskingSystem || !app.maskingSystem.applyCustomMask) {
    return { success: false, error: 'Mask system not available' };
  }
  const item = app.getItemById(${jsLiteral(validated.itemId)});
  if (!item) return { success: false, error: 'Item not found: ' + ${jsLiteral(validated.itemId)} };

${missingEasingsJs(validated.keyframes, `, itemId: ${JSON.stringify(validated.itemId)}`)}
  try {
    const maskedGroup = app.maskingSystem.applyCustomMask(item, ${jsLiteral(validated.maskType)}, ${keyframesStr}, ${maskOptionsStr});
${maskKeyWarningsJs(validated.keyframes)}
    return Object.assign({ success: !!maskedGroup, itemId: ${jsLiteral(validated.itemId)}, maskType: ${jsLiteral(validated.maskType)} }, __mw.length ? { warnings: __mw } : {});
  } catch (error) {
    return { success: false, error: error.message };
  }
})();
`.trim();
  }

  generateRemoveMask(input: RemoveMaskInput): string {
    const validated = RemoveMaskInputSchema.parse(input);

    return `
// Remove mask from ${oneLine(validated.itemId)}
(function() {
  if (!app.removeMask) {
    return { success: false, error: 'Mask system not available' };
  }
  // The item id may point at either the masked group OR the original item;
  // app.removeMask expects the masked group, so resolve and walk up if needed.
  const item = app.getItemById(${jsLiteral(validated.itemId)});
  if (!item) return { success: false, error: 'Item not found: ' + ${jsLiteral(validated.itemId)} };
  const maskedGroup = (item.data && item.data.isMaskedGroup) ? item : (item.parent && item.parent.data && item.parent.data.isMaskedGroup ? item.parent : item);

  try {
    app.removeMask(maskedGroup);
    return { success: true, itemId: ${jsLiteral(validated.itemId)}, message: 'Mask removed' };
  } catch (error) {
    return { success: false, error: error.message };
  }
})();
`.trim();
  }

  /**
   * What THIS item can animate, from the engine's own table.
   *
   * The table is derived from the applier rather than written beside it, so it
   * cannot drift from what actually gets applied — and it is filtered by item
   * type, because the trim/dash four only exist on a path and a rectangle has
   * no fontSize.
   *
   * `interpolates: false` is passed through VERBATIM and never flattened away.
   * `content` and `blendMode` are DISCRETE — they hold their value until the
   * next keyframe rather than blending toward it — and treating content as
   * tweenable is what made every word in a cycler appear half a beat early.
   * A list that says only "animatable" rebuilds that bug in the next agent.
   */
  generateListItemAnimatableProperties(itemId: string): string {
    return `
// Animatable properties of ${JSON.stringify(itemId)}
(function() {
  if (typeof app.listAnimatableProperties !== 'function') {
    return { success: false, error: 'app.listAnimatableProperties unavailable — update the studio. The keyframe tool lists the properties it accepts in its own description meanwhile.' };
  }
  const item = app.getItemById(${JSON.stringify(itemId)});
  if (!item) { return { success: false, error: 'no item ' + ${jsLiteral(itemId)} }; }
  const r = app.listAnimatableProperties(item);
  return { success: true, ...r };
})();`.trim();
  }

  generateGetAnimatableProperties(): string {
    return `
// Get animatable properties for mask types
(function() {
  return {
    rectangle: {
      properties: ['x', 'y', 'width', 'height', 'rotation', 'opacity'],
      description: 'Rectangular mask with position and size'
    },
    circle: {
      properties: ['x', 'y', 'radius', 'scale', 'opacity'],
      description: 'Circular mask with center and radius'
    },
    ellipse: {
      properties: ['x', 'y', 'radiusX', 'radiusY', 'rotation', 'scale', 'opacity'],
      description: 'Elliptical mask with separate radii'
    },
    star: {
      properties: ['x', 'y', 'radius', 'scale', 'rotation', 'opacity'],
      description: 'Star mask with configurable points'
    },
    triangle: {
      properties: ['x', 'y', 'scale', 'rotation', 'opacity'],
      description: 'Triangular mask'
    },
    hexagon: {
      properties: ['x', 'y', 'scale', 'rotation', 'opacity'],
      description: 'Hexagonal mask'
    },
    heart: {
      properties: ['x', 'y', 'scale', 'rotation', 'opacity'],
      description: 'Heart-shaped mask'
    },
    rounded: {
      properties: ['x', 'y', 'width', 'height', 'cornerRadius', 'rotation', 'opacity'],
      description: 'Rounded rectangle mask'
    }
  };
})();
`.trim();
  }

  generateGetAvailableEasings(): string {
    // The engine's own list wins: listAnimatableProperties().easings is its
    // EASING_NAMES, read from the easing table itself. The static list is the
    // fallback for studios that predate it (fixture-pinned, easing-parity test).
    return `
// Get available easing functions
(function() {
  const fallback = ${JSON.stringify(KEYFRAME_EASINGS)};
  const descriptions = ${JSON.stringify(EASING_DESCRIPTIONS)};
  let live = null;
  try {
    const r = typeof app !== 'undefined' && app && typeof app.listAnimatableProperties === 'function'
      ? app.listAnimatableProperties() : null;
    if (r && Array.isArray(r.easings) && r.easings.length) live = r.easings;
  } catch (e) { live = null; }
  return {
    easings: live || fallback,
    source: live ? 'engine' : 'mcp-server fallback list',
    descriptions,
    exportNote: 'Every easing renders exactly in video, GIF and APNG. Lottie and CSS get the closest single Bezier: springPlayful loses its wobble, and the in-out quart/quint/expo/circ curves are within 2-4%. SMIL is exact for springs and those four.'
  };
})();
`.trim();
  }

  generateGetMaskTypes(): string {
    return `
// Get available mask types
(function() {
  return {
    // From the enum the mask tools validate against: this listed 'custom',
    // which both refuse (1.6.19 gate).
    maskTypes: ${JSON.stringify(MaskTypeSchema.options)}
  };
})();
`.trim();
  }

  generateGetMaskAnimations(): string {
    return `
// Get available mask animation presets
(function() {
  return {
    animations: ${JSON.stringify(MaskPresetSchema.options)}
  };
})();
`.trim();
  }

  // =============================================================================
  // TEMPLATE
  // =============================================================================

  generateApplyTemplate(input: ApplyTemplateInput): string {
    const { templateId, category, listOnly } = input;

    if (listOnly || !templateId) {
      const categoryFilter = category ? jsLiteral(category) : 'null';
      return `
// List available templates
(async function() {
  if (!app.templateManager) {
    return { error: 'Template manager not available. Make sure PinePaper Studio is loaded.' };
  }
  // The built-in catalogue loads lazily; a fresh page listed none (1.6.19 gate).
  try { if (app.templateManager._ensureTemplateData) await app.templateManager._ensureTemplateData(); } catch (e) {}
  const allTemplates = app.templateManager.getAllTemplates();
  const category = ${categoryFilter};
  const filtered = category
    ? allTemplates.filter(t => t.category === category)
    : allTemplates;
  return {
    templates: filtered.map(t => ({
      id: t.id,
      name: t.name,
      category: t.category,
      description: t.description || ''
    })),
    count: filtered.length,
    categories: [...new Set(allTemplates.map(t => t.category))]
  };
})();
`.trim();
    }

    return `
// Apply template: ${oneLine(templateId)}
(async function() {
  if (!app.templateManager) {
    return { error: 'Template manager not available. Make sure PinePaper Studio is loaded.' };
  }
  // AN UNKNOWN ID IS AN ERROR, NOT A SUCCESS (gate C1, 1.6.19). loadTemplate
  // on an id that does not exist changed nothing and this still reported
  // "Template applied successfully"; the description's own example id
  // ('solar-system') was one of them. The nearest real ids are offered.
  const __tid = ${JSON.stringify(templateId)};
  // The built-in catalogue loads LAZILY: on a fresh page getAllTemplates() is
  // [] until it does, which made every id look unknown. Load it first, as
  // loadTemplate itself does, and count the cloud templates it falls back to.
  try { if (app.templateManager._ensureTemplateData) await app.templateManager._ensureTemplateData(); } catch (e) {}
  const __cloud = (app.templateManager.cloudSync && app.templateManager.cloudSync.cloudTemplates) || [];
  const __all = app.templateManager.getAllTemplates().concat(__cloud.filter(Boolean));
  if (__all.length && !__all.some(function(t) { return t && t.id === __tid; })) {
    const __lev = function(a, b) { const m = a.length, n = b.length; const d = Array.from({ length: m + 1 }, function(_, i) { return [i]; }); for (let j = 1; j <= n; j++) d[0][j] = j; for (let i = 1; i <= m; i++) for (let j = 1; j <= n; j++) d[i][j] = Math.min(d[i-1][j] + 1, d[i][j-1] + 1, d[i-1][j-1] + (a[i-1] === b[j-1] ? 0 : 1)); return d[m][n]; };
    const __near = __all.map(function(t) { const id = String(t.id); return { id: id, d: id.indexOf(__tid) >= 0 || __tid.indexOf(id) >= 0 ? 0 : __lev(__tid, id) }; })
      .sort(function(a, b) { return a.d - b.d; }).slice(0, 5).map(function(x) { return x.id; });
    return { success: false, error: 'no template "' + __tid + '". Nearest: ' + __near.join(', ') + '. List them with listOnly: true.' };
  }
  try {
    await app.templateManager.loadTemplate(__tid, true);

    // DID THE CLIPPED CHARACTER PARTS SURVIVE?
    //
    // A clipped character group is saved with its nested texture and mask in
    // paperJSON. A studio whose restore predates the reader for that key
    // rebuilds it through the generic group branch instead — an empty,
    // unclipped group — so the part is written to the template correctly and
    // dropped on the way back in, with nothing raised.
    //
    // Checked by BEHAVIOUR, not by version: the template says how many clipped
    // groups it carries, the canvas says how many came back. An engine that
    // restores them makes this condition unreachable, so it needs no removing
    // later; an older studio is exactly where it still matters, and this
    // package ships independently of the studio it drives.
    //
    // THE WARNING MATTERS MORE THAN THE LOAD. Loading is harmless and
    // reversible — the file on disk still holds the paperJSON, so the same
    // template reloads intact on a studio that can read it. Re-SAVING from
    // this canvas is not: the exporter would serialise the empty group it can
    // see, and the texture and mask would leave the file for good.
    let fidelity = {};
    try {
      const tpl = (app.templateManager.getAllTemplates() || [])
        .find(function(t) { return t && (t.id === ${jsLiteral(templateId)} || t.templateId === ${jsLiteral(templateId)}); });
      const items = tpl && tpl.data && Array.isArray(tpl.data.items) ? tpl.data.items : null;
      const declared = items ? items.filter(function(i) { return i && i.type === 'group' && i.paperJSON; }).length : 0;
      if (declared > 0 && app.itemRegistry && typeof app.itemRegistry.getAll === 'function') {
        const clipped = (app.itemRegistry.getAll() || []).filter(function(e) {
          const it = e && (e.item || e);
          return it && it.className === 'Group' && it.clipped === true;
        }).length;
        if (clipped === 0) {
          fidelity = {
            clippedPartsLost: declared,
            warning: 'This template carries ' + declared + ' clipped character part(s) with a nested texture and mask, '
              + 'and this studio restored none of them — they are on the canvas as empty groups. '
              + 'DO NOT SAVE THIS CANVAS BACK OVER THE TEMPLATE: the export would write the empty groups and the '
              + 'texture would be lost from the file permanently. The template itself is still intact; update the '
              + 'studio and load it again.',
          };
        }
      }
    } catch (e) { /* a check that cannot run must not fail the load */ }

    return { success: true, templateId: ${jsLiteral(templateId)}, message: 'Template applied successfully. Canvas has been replaced with template content.', ...fidelity };
  } catch (e) {
    return { error: 'Failed to apply template: ' + e.message };
  }
})();
`.trim();
  }

  generateImportImage(input: ImportImageInput): string {
    const { url, position, maxWidth, maxHeight, mask, smoothing, maxEdge, nativeSize, shadowColor, shadowBlur, shadowOffset, name, opacity, blendMode, scale, rotation, loop, imageStart } = input;
    const look: Record<string, unknown> = { ...(opacity !== undefined ? { opacity } : {}), ...(blendMode !== undefined ? { blendMode } : {}), ...(scale !== undefined ? { scale } : {}), ...(rotation !== undefined ? { rotation } : {}) };
    const hasLook = Object.keys(look).length > 0;
    // IMPORTSHADOW: the shadow keys, applied through the engine's own modify
    // door once the image is placed (and masked) — the route modify_item takes.
    const shadow: Record<string, unknown> = {};
    if (shadowColor !== undefined) shadow.shadowColor = shadowColor;
    if (shadowBlur !== undefined) shadow.shadowBlur = shadowBlur;
    if (shadowOffset !== undefined) shadow.shadowOffset = shadowOffset;
    const hasShadow = Object.keys(shadow).length > 0;

    // Each fragment used to be written with a LEADING comma, as if it followed
    // an entry that no longer exists — so the first one opened the object with
    // `{, position: …}` and the emitted code was a syntax error. Passing any
    // option at all therefore failed 100% of the time, which is why imported
    // images could never be positioned, sized or masked. Join instead, so the
    // separators come from the number of options rather than from each one.
    const optParts = [
      position ? `position: { x: ${position.x}, y: ${position.y} }` : '',
      maxWidth !== undefined ? `maxWidth: ${maxWidth}` : '',
      maxHeight !== undefined ? `maxHeight: ${maxHeight}` : '',
      nativeSize ? 'nativeSize: true' : '',
      loop !== undefined ? `loop: ${JSON.stringify(loop)}` : '',
      imageStart !== undefined ? `imageStart: ${imageStart}` : '',
    ].filter(Boolean);
    const optsLiteral = optParts.length ? `{ ${optParts.join(', ')} }` : '{}';

    return `
// Import image from URL
(async function() {
  if (!app.imageTools) {
    return { error: 'Image tools not available. Make sure PinePaper Studio is loaded.' };
  }
  try {
    // FETCH IT OURSELVES FIRST, to find out WHY when it fails.
    //
    // uploadFromURL sets img.src and rejects with a bare "Failed to load image
    // from URL" — an <img> onerror genuinely carries no reason, so that message
    // is the browser's limit rather than the engine being unhelpful. fetch()
    // has the reason: a status code, a CORS rejection, a refused connection, a
    // DNS failure. A caller cannot debug what the tool will not show them.
    //
    // The bytes then go in as a DATA URL, which img.src loads without touching
    // the network again — so a host that allows fetch but blocks the image
    // load (CORS on <img>, a tainted-canvas refusal) now works too.
    let src = ${jsLiteral(url)};
    // A STAGED KEY, not the bytes. The handler writes anything over ~64KB to
    // window.__ppStage and passes the key instead, because the governor's
    // loop-guard transform bails on a code string that large and takes the
    // run's return value with it. See ExecuteCodeOptions.stage.
    if (src.indexOf('__ppStage:') === 0) {
      const _key = src.slice('__ppStage:'.length);
      const _staged = window.__ppStage && window.__ppStage[_key];
      if (!_staged) {
        return { success: false, error: 'the image bytes were staged as ' + _key + ' and are not on the page — this is a bug in the MCP server, not your call.' };
      }
      src = _staged;
    }
    if (!src.startsWith('data:')) {
      let res;
      try {
        res = await fetch(src);
      } catch (netErr) {
        return { success: false, error: 'could not reach ' + src + ' — ' + (netErr && netErr.message ? netErr.message : 'network request failed')
          + '. The failure is in the browser network stack: check the host resolves, the port is open, and that any proxy passes plain HTTP as well as HTTPS CONNECT.' };
      }
      if (!res.ok) {
        return { success: false, error: 'the server refused ' + src + ' — HTTP ' + res.status + ' ' + (res.statusText || ''), status: res.status };
      }
      const blob = await res.blob();
      if (!blob.type.startsWith('image/')) {
        return { success: false, error: src + ' returned ' + (blob.type || 'an unknown content type') + ', not an image. Check the URL serves the file itself rather than a web page around it.', contentType: blob.type };
      }
      src = await new Promise((resolve, reject) => {
        const fr = new FileReader();
        fr.onloadend = () => resolve(fr.result);
        fr.onerror = () => reject(new Error('could not read the downloaded image'));
        fr.readAsDataURL(blob);
      });
    }
    const entry = await app.imageTools.uploadFromURL(src${maxEdge !== undefined ? `, { maxEdge: ${maxEdge === 'native' ? 'Infinity' : maxEdge} }` : ''});
    const opts = ${optsLiteral};
    const raster = await app.imageTools.placeImage(entry.id, Object.keys(opts).length > 0 ? opts : undefined);
${smoothing ? `    // Pixel art wants 'off': Paper's Raster draws with smoothing 'low' by
    // default, which blurs every scaled-up pixel edge. Read at every draw,
    // export frames included. Set before a mask, which clones the raster.
    if (raster && 'smoothing' in raster) raster.smoothing = ${JSON.stringify(smoothing)};\n` : ''}    // The REGISTRY id is \`data.id\`. \`data.itemId\` has never existed, so this
    // fell through to \`raster.id\` — a Paper.js NUMBER — and the handle the tool
    // returned could not be used as a relation endpoint or with modify/animate.
    // Register the raster if placeImage somehow left it unregistered, so the
    // caller always gets a usable id rather than a number that looks like one.
    let itemId = raster.data?.id;
    if (!itemId && typeof app.registerItem === 'function') {
      itemId = app.registerItem(raster, 'image', { source: 'mcp-import' });
    }
    if (!itemId) {
      return { error: 'Image placed but not registered — no usable item id. This is a bug; report the scene.' };
    }
    let placed = raster;
${mask ? `    // A MASK REPLACES THE RASTER (round 8 DD, 4.10). applyMask builds a
    // clipping group from a CLONE and removes the original, so the id and bounds
    // read off \`raster\` afterwards described an item no longer on the canvas.
    // The group is what is drawn: the registry id is rebound to it (the
    // registry's own method for exactly this), and a mask that did not apply is
    // refused instead of answered with the raster's bounds.
    const masked = app.imageTools.applyMask(raster, ${JSON.stringify(mask)});
    if (!masked) {
      return { success: false, itemId: itemId, error: 'the ' + ${jsLiteral(mask)} + ' mask was not applied — the image may not be a raster yet. The unmasked image is on the canvas as ' + itemId + '.' };
    }
    if (app.itemRegistry && typeof app.itemRegistry.rebind === 'function') app.itemRegistry.rebind(itemId, masked);
    placed = masked;
` : ''}${hasLook ? `    // opacity, blendMode, scale: read by modify, on what is drawn. They were not import arguments (OPACIMP31, BLENDIMP31, IMGSCALE31).
    let __look = null;
    {
      let __ok = false;
      const __lk = ${JSON.stringify(look)};
      // scale MULTIPLIES THE PLACED SIZE (SCALEWIDTH170, SCALEMAX170). modify sets a raster's scaling outright, which
      // threw away the fit maxWidth / maxHeight had given it: a 400x200 source with maxWidth 200 and scale 2 drew at
      // 800x400, twice the source, not twice the 200 asked for. A masked image is a group at scaling 1 already.
      const __fit = placed && placed.className === 'Raster' && placed.scaling && Number.isFinite(placed.scaling.x) && placed.scaling.x > 0 ? placed.scaling.x : 1;
      if (typeof __lk.scale === 'number') __lk.scale = __lk.scale * __fit;
      try { __ok = app.modifyItem(itemId, __lk) !== false; } catch (_) { __ok = false; }
      __look = __ok
        ? { applied: true, opacity: placed.opacity, blendMode: placed.blendMode${scale !== undefined ? `, scale: ${JSON.stringify(scale)}` : ''}${rotation !== undefined ? ', rotation: Math.round((placed.rotation || 0) * 1000) / 1000' : ''} }
        : { applied: false, warning: 'the image was imported but ' + ${jsLiteral(Object.keys(look).join(', '))} + ' was not applied: set it with pinepaper_modify_item on ' + itemId + '.' };
    }
` : ''}${hasShadow ? `    // The shadow goes on what is DRAWN, after a mask has replaced the raster.
    let __shadow = null;
    {
      const __want = ${JSON.stringify(shadow)};
      let __ok = false;
      try { __ok = app.modifyItem(itemId, __want) !== false; } catch (_) { __ok = false; }
      __shadow = __ok
        ? { applied: true, shadowColor: placed.shadowColor ? String(placed.shadowColor.toCSS ? placed.shadowColor.toCSS(true) : placed.shadowColor) : null, shadowBlur: placed.shadowBlur }
        : { applied: false, warning: 'the image was imported but its shadow was not applied — set it with pinepaper_modify_item on ' + itemId + '.' };
    }
` : ''}${name ? `    // PATCHIMG24: an image had no name, so a batch patch (which addresses by
    // name) could not reach it. Set where the registry's name lookup reads it,
    // on what is drawn (the mask group when masked).
    placed.name = ${JSON.stringify(name)};
    if (placed.data) placed.data.name = ${JSON.stringify(name)};
` : ''}    const b = placed.bounds;
    if (!b || !(b.width > 0) || !(b.height > 0)) {
      return { success: false, itemId: itemId, error: 'the image was placed with no size (' + (b ? b.width + 'x' + b.height : 'no bounds') + ') — it may not have loaded. Nothing visible was drawn.' };
    }${loop !== undefined || imageStart !== undefined ? `
    // PLAYBACK AS STORED (IMAGESTART37): imageStart was never sent, and the reply could not say so. Read back from
    // the studio (app.getImagePlayback, FxTool #410), else the raster's own record, and compared with the ask.
    let __pb = null;
    try { __pb = typeof app.getImagePlayback === 'function' ? app.getImagePlayback(itemId) : null; } catch (_) { __pb = null; }
    const __anim = raster && raster.data && raster.data.animatedImage;
    let __playback;
    if (__pb || __anim) {
      __playback = __pb ? Object.assign({ applied: true }, __pb) : { applied: true, plays: __anim.loop, imageStart: __anim.start || 0 };
      ${imageStart !== undefined ? `if (Math.abs((Number(__playback.imageStart) || 0) - ${imageStart}) > 1e-6) {
        __playback.applied = false;
        __playback.warning = 'imageStart was not applied: asked ${imageStart} s, the studio stored ' + (Number(__playback.imageStart) || 0) + ' s, so the image starts at that time. Update the studio, or set it with pinepaper_modify_item imageStart.';
      }` : ''}
    } else {
      __playback = { applied: false, warning: ${JSON.stringify(`${loop !== undefined && imageStart !== undefined ? 'loop and imageStart were' : loop !== undefined ? 'loop was' : 'imageStart was'} not applied: this image does not animate in this studio. Animated GIF, WebP and APNG do.`)} };
    }` : ''}
    return {
      success: true,
      itemId: itemId,
      message: 'Image imported and placed on canvas.',${name ? `\n      name: ${JSON.stringify(name)},` : ''}
      bounds: { x: b.x, y: b.y, width: b.width, height: b.height }${mask ? `,\n      mask: ${jsLiteral(mask)}` : ''}${hasShadow ? ',\n      shadow: __shadow' : ''}${loop !== undefined || imageStart !== undefined ? `,\n      playback: __playback` : ''}${hasLook ? ',\n      look: __look' : ''},
      // Stored smaller than its source (the studio's cap): said, with the
      // way to keep every pixel. The studio reports native size where it can.
      ...((entry && entry.nativeWidth && entry.width && entry.nativeWidth > entry.width)
        ? { stored: { width: entry.width, height: entry.height }, native: { width: entry.nativeWidth, height: entry.nativeHeight },
            note: 'the studio stored this image at ' + entry.width + 'x' + entry.height + ' (its source is ' + entry.nativeWidth + 'x' + entry.nativeHeight + '). Pass maxEdge: "native" to keep every pixel.' }
        : {}),
      // IMGNOUPSCALE23, SVG leg: an SVG that comes in here is drawn ONCE into pixels at its own size and scaled as
      // a bitmap from then on. Said when it is an SVG, with the door that keeps it a vector.
      ...((typeof src === 'string' && src.slice(0, 14).toLowerCase() === 'data:image/svg')
        ? { rasterized: true,
            svgNote: 'this SVG was turned into pixels once' + (entry && entry.width ? ' at ' + entry.width + 'x' + entry.height : '') + ' and is a bitmap from here on: scaled past that size it goes soft. To keep it a vector that stays sharp at any size, bring it in with pinepaper_import_svg.' }
        : {})
    };
  } catch (e) {
    return { error: 'Failed to import image: ' + e.message };
  }
})();
`.trim();
  }
  generateManageScenes(input: ManageScenesInput): string {
    const guard = `if (!app.sceneManager) return { error: 'SceneManager not available' };`;

    switch (input.action) {
      case 'save':
        return `
// Save current canvas as scene
(async function() {
  ${guard}
  try {
    const result = await app.sceneManager.saveCurrentAsScene(${JSON.stringify(input.name || 'Untitled Scene')});
    return { success: true, action: 'save', sceneId: result?.id || result, name: ${JSON.stringify(input.name || 'Untitled Scene')} };
  } catch (e) {
    return { error: 'Failed to save scene: ' + e.message };
  }
})();
`.trim();

      case 'load':
        return `
// Load scene
(async function() {
  ${guard}
  try {
    await app.sceneManager.loadScene(${JSON.stringify(input.sceneId)}${input.transition ? `, { transition: ${JSON.stringify(input.transition)} }` : ''});
    return { success: true, action: 'load', sceneId: ${JSON.stringify(input.sceneId)}${input.transition ? `, transition: ${JSON.stringify(input.transition)}` : ''} };
  } catch (e) {
    return { error: 'Failed to load scene: ' + e.message };
  }
})();
`.trim();

      case 'list':
        return `
// List all scenes
(function() {
  ${guard}
  const scenes = app.sceneManager.listScenes();
  return { success: true, action: 'list', scenes: scenes, count: scenes.length };
})();
`.trim();

      case 'delete':
        return `
// Delete scene
(function() {
  ${guard}
  app.sceneManager.deleteScene(${JSON.stringify(input.sceneId)});
  return { success: true, action: 'delete', sceneId: ${JSON.stringify(input.sceneId)} };
})();
`.trim();

      case 'rename':
        return `
// Rename scene
(function() {
  ${guard}
  app.sceneManager.renameScene(${JSON.stringify(input.sceneId)}, ${JSON.stringify(input.name)});
  return { success: true, action: 'rename', sceneId: ${JSON.stringify(input.sceneId)}, name: ${JSON.stringify(input.name)} };
})();
`.trim();

      case 'duplicate':
        return `
// Duplicate scene
(function() {
  ${guard}
  const result = app.sceneManager.duplicateScene(${JSON.stringify(input.sceneId)});
  return { success: true, action: 'duplicate', originalId: ${JSON.stringify(input.sceneId)}, newScene: result };
})();
`.trim();

      case 'reorder':
        return `
// Reorder scenes
(function() {
  ${guard}
  app.sceneManager.reorderScenes(${JSON.stringify(input.sceneIds)});
  return { success: true, action: 'reorder', order: ${JSON.stringify(input.sceneIds)} };
})();
`.trim();

      case 'info':
        return `
// Get scene info
(function() {
  ${guard}
  const scene = app.sceneManager.getScene(${JSON.stringify(input.sceneId)});
  if (!scene) return { error: 'Scene not found: ' + ${jsLiteral(input.sceneId)} };
  return { success: true, action: 'info', scene: scene };
})();
`.trim();

      case 'export':
        return `
// Export all scenes
(function() {
  ${guard}
  const data = app.sceneManager.exportScenes();
  return { success: true, action: 'export', data: data };
})();
`.trim();

      case 'import':
        return `
// Import scenes
(function() {
  ${guard}
  try {
    const json = ${JSON.stringify(input.scenesJson)};
    app.sceneManager.importScenes(json${input.merge !== undefined ? `, { merge: ${input.merge} }` : ''});
    return { success: true, action: 'import'${input.merge !== undefined ? `, merge: ${input.merge}` : ''} };
  } catch (e) {
    return { error: 'Failed to import scenes: ' + e.message };
  }
})();
`.trim();

      default:
        return `(function() { return { error: 'Unknown manage_scenes action: ${(input as any).action}' }; })();`;
    }
  }

  generateScenePlayback(input: ScenePlaybackInput): string {
    const guard = `if (!app.sceneManager) return { error: 'SceneManager not available' };`;

    switch (input.action) {
      case 'create_chain': {
        const opts: string[] = [];
        if (input.loop !== undefined) opts.push(`loop: ${input.loop}`);
        if (input.autoPlay !== undefined) opts.push(`autoPlay: ${input.autoPlay}`);
        if (input.defaultDuration !== undefined) opts.push(`defaultDuration: ${input.defaultDuration * 1000}`);
        if (input.defaultTransition !== undefined) opts.push(`defaultTransition: ${JSON.stringify(input.defaultTransition)}`);
        if (input.transitionDuration !== undefined) opts.push(`transitionDuration: ${input.transitionDuration * 1000}`);
        if (input.cutSound !== undefined) opts.push(`cutSound: ${JSON.stringify(input.cutSound)}`);
        const optsStr = opts.length > 0 ? `, { ${opts.join(', ')} }` : '';
        return `
// Create scene chain for sequential playback
(function() {
  ${guard}
  const __cr = app.sceneManager.createChain(${JSON.stringify(input.sceneIds)}${optsStr});
  // An unknown cut sound comes back {ok:false, reason} (FxTool D85); a
  // studio without cut sounds ignores the option, which the cuts readback shows.
  if (__cr && __cr.ok === false) { return { success: false, action: 'create_chain', error: __cr.reason || 'the chain was refused' }; }
  const __res = { success: true, action: 'create_chain', sceneIds: ${JSON.stringify(input.sceneIds)}${input.loop !== undefined ? `, loop: ${input.loop}` : ''}${input.defaultDuration !== undefined ? `, defaultDuration: ${input.defaultDuration}` : ''} };
${input.cutSound !== undefined ? `  const __cuts = (__cr && __cr.cuts) || (app.sceneManager.getChainCuts ? app.sceneManager.getChainCuts() : null);
  if (__cuts) __res.cuts = __cuts;
  else __res.warning = 'this studio placed no cut sounds: it predates them (FxTool D85). The chain plays without them.';
` : ''}  return __res;
})();
`.trim();
      }

      case 'play':
        return `
// Play scene chain
(async function() {
  ${guard}
  try {
    await app.sceneManager.playChain();
    return { success: true, action: 'play' };
  } catch (e) {
    return { error: 'Failed to play chain: ' + e.message };
  }
})();
`.trim();

      case 'pause':
        return `
// Pause scene chain
(function() {
  ${guard}
  app.sceneManager.pauseChain();
  return { success: true, action: 'pause' };
})();
`.trim();

      case 'resume':
        return `
// Resume scene chain
(function() {
  ${guard}
  app.sceneManager.resumeChain();
  return { success: true, action: 'resume' };
})();
`.trim();

      case 'stop':
        return `
// Stop scene chain
(function() {
  ${guard}
  app.sceneManager.stopChain();
  return { success: true, action: 'stop' };
})();
`.trim();

      case 'toggle_loop':
        return `
// Toggle loop mode
(function() {
  ${guard}
  // chainLoop is a PROPERTY, set by createChain({loop}) and read by the chain
  // advance. setLoop has never existed, so this reported a toggle it had not
  // performed — and a chain built without loop went on not looping.
  if (typeof app.sceneManager.setLoop === 'function') {
    app.sceneManager.setLoop(${input.enabled ?? true});
  } else if ('chainLoop' in app.sceneManager) {
    app.sceneManager.chainLoop = ${input.enabled ?? true};
  } else {
    return { success: false, action: 'toggle_loop',
      error: 'this build has no chain-loop control to set. Pass loop:true to create_chain instead, which is where the setting is read from.' };
  }
  if (!app.sceneManager.sceneChain || !app.sceneManager.sceneChain.length) {
    return { success: true, action: 'toggle_loop', enabled: ${input.enabled ?? true},
      note: 'no chain exists yet — this setting applies to the next one created, and create_chain takes loop directly.' };
  }
  return { success: true, action: 'toggle_loop', enabled: ${input.enabled ?? true} };
})();
`.trim();

      case 'jump':
        return `
// Jump to scene index
(async function() {
  ${guard}
  try {
    await app.sceneManager.jumpToChainIndex(${input.index ?? 0});
    return { success: true, action: 'jump', index: ${input.index ?? 0} };
  } catch (e) {
    return { error: 'Failed to jump to index: ' + e.message };
  }
})();
`.trim();

      default:
        return `(function() { return { error: 'Unknown scene_playback action: ${(input as any).action}' }; })();`;
    }
  }

  generateSceneGraph(input: SceneGraphInput): string {
    const validated = SceneGraphInputSchema.parse(input);
    const S = (v: unknown) => JSON.stringify(v);

    if (validated.action === 'validate') {
      return `
// Check a scene graph WITHOUT drawing it — the same check createSceneGraph runs,
// so an author can fix the graph before committing to a canvas full of cards.
(function() {
  if (typeof app.validateSceneGraph !== 'function') {
    return { success: false, error: 'app.validateSceneGraph unavailable — update FxTool' };
  }
  const r = app.validateSceneGraph(${S(validated.graph)});
  return {
    success: true,
    action: 'validate',
    ok: r ? r.ok : false,
    errors: (r && r.errors) || [],
    // Cycles are legitimate (a retry loop) but reported: an accidental one
    // looks exactly like a game that never ends.
    warnings: (r && r.warnings) || [],
    reachable: (r && r.reachable) || [],
    cycles: (r && r.cycles) || [],
  };
})();
`.trim();
    }

    return `
// Create interactive scene graph (story / quiz cards)
(async function() {
  if (typeof app.createSceneGraph !== 'function') {
    return { success: false, error: 'app.createSceneGraph unavailable — update FxTool' };
  }
  const result = await app.createSceneGraph(${S(validated.graph)}, ${S(validated.opts || {})});
  if (!result) return { success: false, error: 'No result returned' };
  return {
    success: result.ok !== false,
    ok: result.ok,
    errors: result.errors || [],
    warnings: result.warnings || [],
    // The engine reports these and this tool used to drop them. \`failed\` is the
    // one that matters: a graph can compile, render, and still leave N click
    // relations unwired — it looks built and is inert, and nothing else in the
    // result says so. A refused plan returns early without them, hence the
    // defaults.
    wired: result.wired,
    failed: result.failed,
    cycles: result.cycles || [],
    entranced: result.entranced,
    start: result.start,
    ids: result.ids || {},
  };
})();
`.trim();
  }

  // ===========================================================================
  // RELATIVE TIMING, STAGGERS, FLIP
  // ===========================================================================

  generateSequence(input: SequenceInput): string {
    const validated = SequenceInputSchema.parse(input);
    const S = (v: unknown) => JSON.stringify(v);

    if (validated.action === 'list_forms') {
      return `
(function() {
  if (typeof app.listPositionForms !== 'function') {
    return { success: false, error: 'app.listPositionForms unavailable — update FxTool' };
  }
  const forms = app.listPositionForms();
  return { success: true, action: 'list_forms', count: forms.length, forms };
})();
`.trim();
    }

    if (validated.action === 'resolve') {
      return `
// Resolve ONE relative position to absolute seconds.
(function() {
  if (typeof app.resolveTimelinePosition !== 'function') {
    return { success: false, error: 'app.resolveTimelinePosition unavailable — update FxTool' };
  }
  const ctx = { ...${S(validated.context || {})}, labels: ${S(validated.labels || {})} };
  const seconds = app.resolveTimelinePosition(${S(validated.position ?? null)}, ctx);
  return { success: true, action: 'resolve', position: ${S(validated.position ?? null)}, seconds, context: ctx };
})();
`.trim();
    }

    return `
// Place a run of clips in order, each resolved against the ones before it.
(function() {
  if (typeof app.placeSequence !== 'function') {
    return { success: false, error: 'app.placeSequence unavailable — update FxTool' };
  }
  const clips = ${S(validated.clips || [])};
  const result = app.placeSequence(clips, {
    startAt: ${S(validated.startAt ?? 0)},
    labels: ${S(validated.labels || {})},
  });
  // Echo the caller's own clip ids back onto the placements — placeSequence
  // answers positionally, and an agent that named its clips should get the
  // names back rather than having to re-zip two arrays by index.
  const placed = (result.placed || []).map((p, i) => (
    clips[i] && clips[i].id ? { id: clips[i].id, ...p } : p
  ));
  return {
    success: true,
    action: 'place',
    placed,
    labels: result.labels,
    // The timeline only ever grows: a clip placed early with "-=" must not pull
    // the end back and silently truncate everything after it.
    duration: result.duration,
  };
})();
`.trim();
  }

  /**
   * pinepaper_pattern (AR-2 P2): one stored declaration moves many items (FxTool app.addPattern / modifyPattern /
   * removePattern / listPatterns / getPattern). No keyframes are written; the engine evaluates the node per frame.
   */
  generatePattern(input: PatternInput): string {
    const v = PatternInputSchema.parse(input);
    const S = (x: unknown) => JSON.stringify(x);
    const need = (fn: string) => `if (typeof app.${fn} !== 'function') return { success: false, error: 'app.${fn} unavailable — this studio predates patterns (FxTool AR-2 P1); update it' };`;
    const idNeeded = v.action !== 'list' && !v.id ? `return { success: false, error: '${v.action} needs the pattern id' };` : '';
    let body: string;
    switch (v.action) {
      case 'create': {
        const normWin = normalizePatternWindow(v.window);
        const spec = { id: v.id, kind: v.kind, members: v.members, params: v.params || {}, ...(normWin ? { window: normWin } : {}) };
        body = `${need('addPattern')}
  if (!${S(v.kind ?? null)}) return { success: false, error: ${S('create needs kind: ' + PATTERN_KINDS.join(', '))} };
  if (!${S(v.members ?? null)}) return { success: false, error: 'create needs members: { names: [...] }, { ids: [...] }, { tag } or an array' };
  const r = app.addPattern(${S(spec)});
  return Object.assign({ success: !!(r && r.ok) }, r || {}, app.lastReceipt ? { receipt: app.lastReceipt } : {});`;
        break;
      }
      case 'modify': {
        const normWin = normalizePatternWindow(v.window);
        const ch = { ...(v.params ? { params: v.params } : {}), ...(v.members ? { members: v.members } : {}), ...(normWin !== undefined ? { window: normWin } : {}) };
        // A pattern made with members as a plain array is stored as { refs }, a
        // shape the engine's own re-check does not accept, so a params-only
        // modify of it failed with "members is …" (PATIMG24). The stored refs
        // are handed back as the array they came from.
        const keep = v.members ? '' : `
  const __cur = typeof app.getPattern === 'function' ? app.getPattern(${S(v.id)}) : null;
  const __m = __cur && __cur.spec && __cur.spec.members;
  if (__m && Array.isArray(__m.refs)) __ch.members = __m.refs.slice();`;
        body = `${need('modifyPattern')}
  const __ch = ${S(ch)};${keep}
  const r = app.modifyPattern(${S(v.id)}, __ch);
  return Object.assign({ success: !!(r && r.ok) }, r || {}, app.lastReceipt ? { receipt: app.lastReceipt } : {});`;
        break;
      }
      case 'remove':
        body = `${need('removePattern')}
  const had = app.removePattern(${S(v.id)});
  return had ? { success: true, removed: ${S(v.id)} } : { success: false, error: 'no pattern ' + ${S(JSON.stringify(v.id ?? ''))} };`;
        break;
      case 'get':
        body = `${need('getPattern')}
  const p = app.getPattern(${S(v.id)});
  return p ? Object.assign({ success: true }, p) : { success: false, error: 'no pattern ' + ${S(JSON.stringify(v.id ?? ''))} };`;
        break;
      default:
        body = `${need('listPatterns')}
  const list = app.listPatterns();
  return { success: true, count: list.length, patterns: list };`;
    }
    return `(function() {
  ${idNeeded}
  ${body}
})();`;
  }

  generateStagger(input: StaggerInput): string {
    const validated = StaggerInputSchema.parse(input);
    const S = (v: unknown) => JSON.stringify(v);

    if (validated.action === 'list_origins') {
      return `
(function() {
  if (typeof app.listStaggerOrigins !== 'function') {
    return { success: false, error: 'app.listStaggerOrigins unavailable — update FxTool' };
  }
  const origins = app.listStaggerOrigins();
  return { success: true, action: 'list_origins', count: origins.length, origins };
})();
`.trim();
    }

    if (validated.action === 'preview') {
      return `
// Delays for a count, without touching the canvas — plan before committing.
(function() {
  if (typeof app.staggerDelays !== 'function') {
    return { success: false, error: 'app.staggerDelays unavailable — update FxTool' };
  }
  const delays = app.staggerDelays(${S(validated.count ?? 0)}, ${S(validated.opts || {})});
  return {
    success: true,
    action: 'preview',
    count: ${S(validated.count ?? 0)},
    delays,
    span: delays.length ? Math.max(...delays) : 0,
  };
})();
`.trim();
    }

    return `
// Apply a stagger to real items, in the order given.
(function() {
  if (typeof app.staggerItems !== 'function') {
    return { success: false, error: 'app.staggerItems unavailable — update FxTool' };
  }
  const ids = ${S(validated.itemIds || [])};
  if (!ids.length) {
    return { success: false, error: 'apply needs itemIds, in the order the stagger should follow (row-major for a grid)' };
  }
  const r = app.staggerItems(ids, ${S(validated.opts || {})});
  // KEYFRAME TRACKS DO NOT READ animationDelay (round 7 X, 2.2). staggerItems
  // writes the delay to data.animationDelay, which the loop presets honour;
  // a tile that already had a keyframe fly-in ignored it, and all 64 tiles of
  // a shatter mosaic arrived on the same frames. A keyframed item's clock is
  // its clip offset, data.timeOffset, so the delay goes there too — on top of
  // the offset it had before the first stagger (remembered), so re-staggering
  // replaces rather than stacks.
  let shiftedTracks = 0;
  if (r && r.ok && Array.isArray(r.delays)) {
    const items = ids.map(function(id) { const e = app.itemRegistry && app.itemRegistry.get(id); return e && e.item; }).filter(Boolean);
    items.forEach(function(item, i) {
      if (!item.data || !Array.isArray(item.data.keyframes) || !item.data.keyframes.length) return;
      if (item.data._staggerBaseOffset === undefined) item.data._staggerBaseOffset = Number(item.data.timeOffset) || 0;
      item.data.timeOffset = item.data._staggerBaseOffset + (Number(r.delays[i]) || 0);
      shiftedTracks++;
    });
  }
  return {
    success: r && r.ok === true,
    action: 'apply',
    shiftedKeyframeTracks: shiftedTracks,
    // 'applied' can be lower than the ids given — an id that resolves to
    // nothing is skipped, and a stagger that silently covered fewer items than
    // asked for is the failure worth seeing.
    requested: ids.length,
    applied: r ? r.applied : 0,
    delays: r ? r.delays : [],
    span: r ? r.span : 0,
  };
})();
`.trim();
  }

  generateFlip(input: FlipInput): string {
    const validated = FlipInputSchema.parse(input);
    const S = (v: unknown) => JSON.stringify(v);

    if (validated.action === 'record') {
      return `
// pp:Flip step one — record where things are NOW, before the change.
//
// The record stays ON THE PAGE rather than travelling back through the tool
// result: it is one snapshot per item of raw geometry, useless to read and
// expensive to carry, and \`apply\` is the only thing that ever wants it.
(function() {
  if (typeof app.recordFlipState !== 'function') {
    return { success: false, error: 'app.recordFlipState unavailable — update FxTool' };
  }
  const ids = ${S(validated.itemIds || null)};
  const record = ids && ids.length ? app.recordFlipState(ids) : app.recordFlipState();
  if (typeof window !== 'undefined') window.__ppFlipRecord = record;
  return {
    success: true,
    action: 'record',
    recorded: (record.snapshots || []).length,
    takenAt: record.takenAt,
    ids: (record.snapshots || []).map(s => s.id),
  };
})();
`.trim();
    }

    const opts: Record<string, unknown> = {};
    if (validated.duration !== undefined) opts.duration = validated.duration;
    if (validated.easing !== undefined) opts.easing = validated.easing;
    if (validated.enter !== undefined) opts.enter = validated.enter;
    if (validated.stagger !== undefined) opts.stagger = validated.stagger;

    return `
// pp:Flip step two — animate from the recorded state to wherever things are now.
// Writes ordinary keyframes, so the transition scrubs, exports to SMIL and
// Lottie, and survives a reload.
(function() {
  if (typeof app.flipItems !== 'function') {
    return { success: false, error: 'app.flipItems unavailable — update FxTool' };
  }
  const record = typeof window !== 'undefined' ? window.__ppFlipRecord : null;
  if (!record || !(record.snapshots || []).length) {
    return { success: false, error: 'Nothing was recorded — run pinepaper_flip { action: "record" } BEFORE the change, then rearrange, then apply' };
  }
  const r = app.flipItems(record, ${S(opts)});
  return {
    success: r && r.ok === true,
    action: 'apply',
    moved: r ? r.moved : 0,
    entered: r ? r.entered : [],
    // Items that LEFT during the change cannot be animated out — they are gone
    // already. Remove them after the flip, not before.
    left: r ? r.left : [],
    duration: r ? r.duration : 0,
  };
})();
`.trim();
  }

  // ===========================================================================
  // SELECTION, TRANSFORM & HISTORY
  // ===========================================================================

  generateSelection(input: SelectionInput): string {
    switch (input.action) {
      case 'select': {
        const ids = JSON.stringify(input.itemIds || []);
        const mode = input.mode || 'replace';
        return `
// Select items
(function() {
  const ids = ${ids};
  if (ids.length === 0) return { error: 'No itemIds provided' };
  ${mode === 'replace' ? 'app.deselectAll();' : ''}
  const selected = [];
  for (const id of ids) {
    const entry = app.itemRegistry.get(id);
    if (entry && entry.item) {
      ${mode === 'remove' ? 'entry.item.selected = false;' : 'app.select(entry.item, false);'}
      selected.push(id);
    }
  }
  return { success: true, action: 'select', mode: ${jsLiteral(mode)}, selected };
})();`.trim();
      }
      case 'select_all':
        return `
// Select all items
(function() {
  ${REG_ID_JS}
  app.selectAll();
  const items = app.getSelectedItems().map(i => __ppRegId(i)).filter(Boolean);
  return { success: true, action: 'select_all', count: items.length, items };
})();`.trim();
      case 'deselect_all':
        return `
// Deselect all items
(function() {
  app.deselectAll();
  return { success: true, action: 'deselect_all' };
})();`.trim();
      case 'get':
        return `
// Get current selection
(function() {
  ${REG_ID_JS}
  const items = app.getSelectedItems().map(i => ({
    itemId: __ppRegId(i),
    type: i.data?.itemType || i.className,
    bounds: i.bounds ? { x: i.bounds.x, y: i.bounds.y, width: i.bounds.width, height: i.bounds.height } : null
  }));
  return { success: true, action: 'get', count: items.length, items };
})();`.trim();
      case 'delete_selected':
        return `
// Delete selected items
(function() {
  ${REG_ID_JS}
  const selection = app.getSelectedItems();
  const deleted = selection.map(i => __ppRegId(i)).filter(Boolean);
  app.deleteSelected();
  return { success: true, action: 'delete_selected', deleted, count: deleted.length };
})();`.trim();
      default:
        return `(function() { return { error: 'Unknown selection action: ${(input as any).action}' }; })();`;
    }
  }

  /**
   * @private Guard + call one PinePaper facade, uniformly.
   *
   * Every one of the 1.6.4 tools wraps a facade that a given editor build may
   * not have yet — the server ships independently of the app. A missing method
   * has to come back as a NAMED error, not a TypeError inside runGenerated:
   * this repo has shipped three emitters that called methods which never
   * existed (`imageTools.applyFilter`, `itemRegistry.entries`,
   * `itemRegistry.remove`) and each reported success or an opaque throw.
   */
  private _facadeCall(method: string, args: string, label: string): string {
    return `
// ${oneLine(label)}
(async function() {
  if (typeof app.${method} !== 'function') {
    return { success: false, error: 'app.${method}() unavailable — update PinePaper Studio to a build that has it.' };
  }
  const r = await app.${method}(${args});
  // Facades report { ok } — normalise to { success } so every tool result reads
  // the same way, while keeping the original payload intact.
  if (r && typeof r === 'object' && 'ok' in r) {
    return { success: r.ok !== false, ...r };
  }
  return { success: true, result: r };
})();`.trim();
  }

  generateBrandKit(input: BrandKitInput): string {
    // THE ACTIVE BRAND (D69). apply recolours what is on the canvas once; a
    // later beat's new items knew nothing of it. 'set' applies AND makes the
    // kit the studio's active brand, which every create reads (withBrandDefaults).
    // It lives in the PAGE, not this process: one cloud server serves many
    // studios, and a brand must not cross between them.
    if (input.action === 'get' || input.action === 'clear') {
      return `
// Brand kit: ${oneLine(input.action)} the active brand
(function() {
  const b = (typeof window !== 'undefined' && window.__ppActiveBrand) || null;
  ${input.action === 'clear' ? 'if (typeof window !== "undefined") window.__ppActiveBrand = null;' : ''}
  return { success: true, action: ${JSON.stringify(input.action)}, ${input.action === 'clear' ? 'cleared: !!b' : 'brand: b'} };
})();`.trim();
    }
    if (input.action === 'set') {
      const applied = this.generateBrandKit({ ...input, action: 'apply' });
      return `
// Brand kit: apply, then make it the active brand every new item inherits
(async function() {
  const out = await ${applied.replace(/^\/\/[^\n]*\n/, '').replace(/;\s*$/, '')};
  if (out && (out.success === false || out.ok === false)) return out;
  if (typeof window !== 'undefined') window.__ppActiveBrand = ${JSON.stringify(input.kit)};
  return Object.assign({}, out, { success: true, action: 'set', active: true,
    note: 'new shapes take colors.primary and new text colors.text with the heading (32 px and up) or body font, wherever the call names none; noBrand: true opts an item out. The active brand lives with this studio session: set it again after a reload.' });
})();`.trim();
    }
    const opts = JSON.stringify({ ...(input.selectionOnly ? { selectionOnly: true } : {}) });
    const method = input.action === 'plan' ? 'planBrandKit' : 'applyBrandKit';
    const facade = this._facadeCall(method, `${JSON.stringify(input.kit)}, ${opts}`,
      `Brand kit: ${input.action}`);
    // A KIT'S FONTS ARE LOADED BEFORE IT RESTYLES TEXT — the same fallback as
    // create_item (see emitEnsureFont): the kit named Anton, the headings were
    // re-measured in Times. Each family is checked, loaded if missing, and the
    // outcome for any that needed it rides on the facade's own result.
    const fonts = (input.kit as { fonts?: Record<string, unknown> }).fonts;
    const families = [...new Set(Object.values(fonts ?? {}).filter((f): f is string => typeof f === 'string' && f.trim() !== ''))];
    if (input.action !== 'apply' || families.length === 0) return facade;
    const loads = families.map((f) => `  r = await (async function() {${emitEnsureFont(f).replace(/\n/g, '\n  ')}\n    return __font;\n  })();\n  if (r) __fonts.push(r);`).join('\n');
    return `
// Brand kit: load the kit's fonts, then apply
(async function() {
  const __fonts = [];
  let r;
${loads}
  const out = await ${facade.replace(/^\/\/[^\n]*\n/, '').replace(/;\s*$/, '')};
  return __fonts.length && out && typeof out === 'object' ? { ...out, fonts: __fonts } : out;
})();`.trim();
  }

  generateComponent(input: ComponentInput): string {
    const ids = JSON.stringify(input.itemIds || []);
    switch (input.action) {
      case 'define':
        // defineComponent takes ITEMS, not ids — resolve through the registry
        // here so the tool can speak the id space every other tool speaks.
        return `
// Component: define
(function() {
  if (typeof app.defineComponent !== 'function') {
    return { success: false, error: 'app.defineComponent() unavailable — update PinePaper Studio.' };
  }
  const items = ${ids}.map((id) => app.itemRegistry.get(id)?.item).filter(Boolean);
  if (!items.length) return { success: false, error: 'no live items for the given ids' };
  const r = app.defineComponent(items, ${JSON.stringify({ name: input.name })});
  return { success: r.ok !== false, ...r };
})();`.trim();
      // A COMPONENT'S PARTS, BY THE KEY AN OVERRIDE NEEDS (round 9 II, 1.80).
      // Overrides are {componentKey: {prop: value}}, and the keys are generated
      // names (ck_12) — list gave only a count and instantiate returned a raw
      // Paper item with no id, so the component route to batch creative was
      // unusable. Both now return parts: each key with its part's type, name and
      // text, which is how a caller finds the headline's key.
      case 'list':
        return `
// Component: list, with each definition's parts
(function() {
  if (typeof app.listComponents !== 'function') return { success: false, error: 'app.listComponents() unavailable — update PinePaper Studio.' };
  const partsOf = function(root) {
    const out = [];
    const walk = function(n) { if (!n) return; if (n.data && n.data.componentKey) out.push(Object.assign({ key: n.data.componentKey, type: n.className }, typeof n.content === 'string' ? { content: n.content } : {}, n.name ? { name: n.name } : {})); (n.children || []).forEach(walk); };
    (root && root.children || []).forEach(walk);
    return out;
  };
  const defs = app._components;
  const components = app.listComponents().map(function(c) {
    let parts = null;
    try {
      const d = defs && typeof defs.get === 'function' ? defs.get(c.id) : null;
      if (d && d.json && typeof paper !== 'undefined') {
        const g = new paper.Group({ insert: false });
        g.importJSON(d.json);
        parts = partsOf(g.children.length === 1 && g.children[0].children ? g.children[0] : g);
        g.remove();
      }
    } catch (_) { /* parts unknown on this build */ }
    return Object.assign({}, c, parts ? { parts: parts } : {});
  });
  return { success: true, components: components, count: components.length };
})();`.trim();
      case 'instantiate':
        return `
// Component: instantiate — the instance id, and the keys its overrides use
(function() {
  if (typeof app.instantiateComponent !== 'function') return { success: false, error: 'app.instantiateComponent() unavailable — update PinePaper Studio.' };
  const r = app.instantiateComponent(${JSON.stringify(input.componentId || '')}, ${JSON.stringify({
    ...(input.position ? { position: input.position } : {}),
    ...(input.overrides ? { overrides: input.overrides } : {}),
  })});
  if (!r || r.ok === false) return { success: false, error: (r && r.error) || 'the component was not placed' };
  const parts = [];
  const walk = function(n) { if (!n) return; if (n.data && n.data.componentKey) parts.push(Object.assign({ key: n.data.componentKey, type: n.className }, typeof n.content === 'string' ? { content: n.content } : {}, n.name ? { name: n.name } : {})); (n.children || []).forEach(walk); };
  walk(r.item);
  return { success: true, instanceId: r.id, itemId: r.id, parts: parts, orphaned: r.orphaned || [],
    ...(r.orphaned && r.orphaned.length ? { warning: 'overrides for ' + r.orphaned.map(function(o) { return o.key; }).join(', ') + ' matched no part of this component and were not applied. parts lists the keys it has.' } : {}) };
})();`.trim();
      case 'set_override':
        return this._facadeCall('setComponentOverride',
          `${JSON.stringify(input.instanceId || '')}, ${JSON.stringify(input.componentKey || '')}, ${JSON.stringify(input.prop || '')}, ${JSON.stringify(input.value ?? null)}`,
          'Component: set override');
      case 'sync':
        return this._facadeCall('syncComponent', JSON.stringify(input.componentId || ''), 'Component: sync');
      case 'update_from_instance':
        return this._facadeCall('updateComponentFromInstance', JSON.stringify(input.instanceId || ''), 'Component: update from instance');
      case 'detach':
        return this._facadeCall('detachComponentInstance', JSON.stringify(input.instanceId || ''), 'Component: detach');
    }
  }

  generateArtboard(input: ArtboardInput): string {
    switch (input.action) {
      case 'list_presets':
        return this._facadeCall('listArtboardPresets', '', 'Artboard: list presets');
      case 'set': {
        const target = input.preset
          ? JSON.stringify(input.preset)
          : JSON.stringify({ width: input.width, height: input.height });
        return this._facadeCall('setArtboard', target, 'Artboard: set');
      }
      case 'set_constraints':
        return this._facadeCall('setItemConstraints',
          `${JSON.stringify(input.itemId || '')}, ${JSON.stringify({
            ...(input.horizontal ? { horizontal: input.horizontal } : {}),
            ...(input.vertical ? { vertical: input.vertical } : {}),
          })}`, 'Artboard: set constraints');
    }
  }

  generateComment(input: CommentInput): string {
    switch (input.action) {
      case 'add':
        return this._facadeCall('addComment', JSON.stringify({
          text: input.text,
          ...(input.author ? { author: input.author } : {}),
          ...(input.itemId ? { itemId: input.itemId } : {}),
          ...(input.x !== undefined ? { x: input.x } : {}),
          ...(input.y !== undefined ? { y: input.y } : {}),
          ...(input.time !== undefined ? { time: input.time } : {}),
        }), 'Comment: add');
      case 'list':
        return this._facadeCall('listComments', JSON.stringify({
          ...(input.time !== undefined ? { time: input.time } : {}),
          ...(input.includeResolved ? { includeResolved: true } : {}),
        }), 'Comment: list');
      case 'resolve':
        return this._facadeCall('resolveComment',
          `${JSON.stringify(input.id || '')}, ${input.resolved === false ? 'false' : 'true'}`, 'Comment: resolve');
      case 'delete':
        return this._facadeCall('deleteComment', JSON.stringify(input.id || ''), 'Comment: delete');
    }
  }

  generateProvenance(input: ProvenanceInput): string {
    const id = JSON.stringify(input.itemId);
    switch (input.action) {
      case 'get': return this._facadeCall('getItemProvenance', id, 'Provenance: get');
      case 'lineage': return this._facadeCall('getLineage', id, 'Provenance: lineage');
      case 'dependents': return this._facadeCall('getDependents', id, 'Provenance: dependents');
      case 'record':
        return this._facadeCall('recordLineage',
          `${id}, ${JSON.stringify(input.kind || 'derivedFrom')}, ${JSON.stringify(input.sourceRef || '')}, ${JSON.stringify(input.meta || {})}`,
          'Provenance: record lineage');
    }
  }

  generateCompose(input: ComposeInput): string {
    switch (input.action) {
      case 'list_patterns':
        return this._facadeCall('listCollagePatterns', '', 'Compose: list patterns');
      case 'list_treatments':
        return this._facadeCall('listCameraTreatments', '', 'Compose: list treatments');
      case 'list_reveals':
        return this._facadeCall('listReveals', '', 'Compose: list reveals');
      case 'list_styles':
        return this._facadeCall('listStyles', '', 'Compose: list styles');
      case 'set_treatment':
        return this._facadeCall('setCollageTreatment',
          `${JSON.stringify(input.rootId || '')}, ${JSON.stringify(input.treatment || '')}, ${JSON.stringify({ ...(input.loop ? { loop: true } : {}) })}`,
          'Compose: set treatment');
      case 'apply':
      default:
        // Forward the WHOLE surface. The first version forwarded only
        // treatment/camera/loop/craft — the temporal (reveal), style, text,
        // vector and audio halves of composeCollage were unreachable through
        // MCP, so agents converged on the four static patterns the description
        // happened to name. A capability gap reads as model bias from outside.
        {
          const apply = this._facadeCall('composeCollage',
          `${JSON.stringify(input.pattern || '')}, ${JSON.stringify(input.itemIds || [])}, ${JSON.stringify({
            ...(input.treatment ? { treatment: input.treatment } : {}),
            ...(input.applyCamera === false ? { applyCamera: false } : {}),
            ...(input.loop ? { loop: true } : {}),
            ...(input.craft ? { craft: input.craft } : {}),
            ...(input.reveal !== undefined ? { reveal: input.reveal } : {}),
            ...(input.revealOptions ? { revealOptions: input.revealOptions } : {}),
            ...(input.style ? { style: input.style } : {}),
            ...(input.text ? { text: input.text } : {}),
            ...(input.assets ? { assets: input.assets } : {}),
            ...(input.audio ? { audio: input.audio } : {}),
            ...(input.grid ? { grid: true } : {}),
            // The design axes. A register resolves the craft (gutter, margin,
            // hue budget, type scale); a medium says what makes the marks and
            // is REFUSED when a composition cannot be rendered in it.
            ...(input.register ? { register: input.register } : {}),
            ...(input.level !== undefined ? { level: input.level } : {}),
            ...(input.medium ? { medium: input.medium } : {}),
            ...(input.stitch ? { stitch: input.stitch } : {}),
            ...(input.stitchBudget !== undefined ? { stitchBudget: input.stitchBudget } : {}),
          })}`, 'Compose: apply pattern');;
          if (typeof input.reveal !== 'string' || !input.reveal) return apply;
          // CHECK THE REVEAL FIRST (gate C3). composeCollage lays the items out
          // and wires their relations BEFORE it reaches an unknown reveal, so a
          // typo errored with the grid already applied and nothing reverted.
          return `
// Compose: check the reveal, then apply
(async function() {
  if (typeof app.listReveals === 'function') {
    const __keys = (app.listReveals() || []).map(function (r) { return r && r.key; });
    if (__keys.length && __keys.indexOf(${JSON.stringify(input.reveal)}) === -1) {
      return { success: false, error: 'unknown reveal ' + ${JSON.stringify(JSON.stringify(input.reveal))} + ' — known: ' + __keys.join(', ') + '. Nothing was changed.' };
    }
  }
  return await ${apply.replace(/^\/\/[^\n]*\n/, '').replace(/;\s*$/, '')};
})();`.trim();
        }
    }
  }

  generateAudioBeats(input: AudioBeatsInput): string {
    // UPLOADED MEDIA IS THE AUDIO A CALLER HAS, AND IT WAS NOT A SOURCE.
    //
    // analyzeAudio treats a bare id as a storage asset and wants its data as a
    // string, so the id or registryId that upload_audio returned gave "could not
    // decode audio" — while the detector itself is accurate (3.4 ms mean error,
    // measured). An uploaded clip's player already holds its bytes at a blob:
    // URL, which analyzeAudio does accept; either id resolves to that here.
    // Anything else (asset id, data:, URL) passes through untouched.
    // @engine-methods analyzeAudio animateToBeat
    const resolveSource = `  let __src = ${JSON.stringify(input.source || '')};
  // A large source was staged beside the code (see the handler); read it back.
  if (__src.indexOf('__ppStage:') === 0) {
    const __staged = window.__ppStage && window.__ppStage[__src.slice('__ppStage:'.length)];
    if (!__staged) return { success: false, error: 'the staged audio did not reach the page — try again, or upload it with pinepaper_media upload_audio and pass the returned id.' };
    __src = __staged;
  }
  const __A = (typeof window !== 'undefined') && window.PinePaperAgent;
  const __m = (__src && __A && typeof __A.listMedia === 'function')
    ? __A.listMedia().find(function(x) { return x.id === __src || x.registryId === __src; })
    : null;
  if (__m) {
    const layer = __m.kind === 'video' ? app.videoLayer && app.videoLayer.videos : app.audioLayer && app.audioLayer.audios;
    const raster = layer && typeof layer.get === 'function' ? layer.get(__m.id) : null;
    if (!raster || !raster.url) {
      return { success: false, error: 'uploaded media ' + JSON.stringify(__src) + ' has no playable source to analyse in this studio.' };
    }
    __src = raster.url;
  }`;
    const call = (method: string, args: string, label: string) => `
// ${oneLine(label)}
(async function() {
  if (typeof app.${method} !== 'function') {
    return { success: false, error: 'app.${method}() unavailable — update PinePaper Studio to a build that has it.' };
  }
${resolveSource}
  const r = await app.${method}(${args});
  if (r && typeof r === 'object' && 'ok' in r) {
    return { success: r.ok !== false, ...r };
  }
  // Nothing back is not a result: it was reported as success with an empty
  // body (gap 5.5), which reads as "analysed, no beats".
  if (r === undefined || r === null) {
    return { success: false, error: '${method} returned nothing, so there is no result to report. If the source is large, upload it with pinepaper_media upload_audio and pass the returned id.' };
  }
  return { success: true, result: r };
})();`.trim();

    if (input.action === 'analyze') {
      return call('analyzeAudio',
        `__src, ${JSON.stringify({
          ...(input.sensitivity !== undefined ? { sensitivity: input.sensitivity } : {}),
          ...(input.minGap !== undefined ? { minGap: input.minGap } : {}),
        })}`, 'Audio: analyze beats');
    }
    const opts = JSON.stringify({
      ...(input.beats ? { beats: input.beats } : {}),
      ...(input.grid ? { grid: true } : {}),
      ...(input.property ? { property: input.property } : {}),
      ...(input.base !== undefined ? { base: input.base } : {}),
      ...(input.accent !== undefined ? { accent: input.accent } : {}),
      ...(input.decay !== undefined ? { decay: input.decay } : {}),
      ...(input.sensitivity !== undefined ? { sensitivity: input.sensitivity } : {}),
    });
    return call('animateToBeat',
      `${JSON.stringify(input.itemId || '')}, Object.assign(${opts}, __src ? { source: __src } : {})`,
      'Audio: animate to beat');
  }

  generateTemplateParams(input: TemplateParamsInput): string {
    if (input.action === 'get') {
      return this._facadeCall('getTemplateParams', JSON.stringify(input.templateId), 'Template params: get');
    }
    // AN UNDECLARED PARAM CHANGED NOTHING, AND THE CALL SAID SUCCESS.
    // apply {templateId:'sale-announcement', params:{headline, date}} loaded
    // the template, left its text untouched, and answered success:true — and 0
    // of 195 templates declare any params (round 7 Z, 1.52). The template's own
    // declaration is read first and anything outside it is named in the result;
    // the template still loads, because the caller did ask for it.
    // @engine-methods getTemplateParams applyTemplateWithParams
    const params = input.params || {};
    return `
// Template params: apply, naming params the template does not declare
(async function() {
  if (typeof app.applyTemplateWithParams !== 'function') {
    return { success: false, error: 'app.applyTemplateWithParams() unavailable — update PinePaper Studio to a build that has it.' };
  }
  const given = ${JSON.stringify(Object.keys(params))};
  let declared = null;
  if (typeof app.getTemplateParams === 'function') {
    try {
      const d = await app.getTemplateParams(${JSON.stringify(input.templateId)});
      if (d && Array.isArray(d.params)) declared = d.params.map(function(p) { return p && (p.name || p.key || p.id); }).filter(Boolean);
    } catch (_) { /* reported as unknown below */ }
  }
  const r = await app.applyTemplateWithParams(${JSON.stringify(input.templateId)}, ${JSON.stringify(params)});
  const out = (r && typeof r === 'object' && 'ok' in r) ? Object.assign({ success: r.ok !== false }, r)
    : { success: r !== false, templateId: ${JSON.stringify(input.templateId)} };
  if (given.length && declared) {
    const ignored = given.filter(function(k) { return declared.indexOf(k) === -1; });
    if (ignored.length) {
      out.ignoredParams = ignored;
      out.declaredParams = declared;
      out.warning = declared.length === 0
        ? 'this template declares no parameters, so ' + ignored.join(', ') + ' changed nothing — the template loaded as designed. Edit its text items with pinepaper_modify_item instead.'
        : ignored.join(', ') + ' ' + (ignored.length > 1 ? 'are' : 'is') + ' not declared by this template and changed nothing. It declares: ' + declared.join(', ') + '.';
    }
  } else if (given.length && !declared) {
    out.warning = 'could not read which parameters this template declares, so whether ' + given.join(', ') + ' applied is unverified.';
  }
  return out;
})();`.trim();
  }

  generateSceneDiff(input: SceneDiffInput): string {
    if (input.action === 'version') {
      return this._facadeCall('diffAgainstVersion', JSON.stringify(input.versionId || ''), 'Scene diff: vs version');
    }

    // "NO CHANGES" AND "THE SNAPSHOTS DO NOT REFLECT THE CANVAS" ARE DIFFERENT
    // ANSWERS.
    //
    // A pilot added six items and six tracks and was told nothing had changed,
    // with unchanged:0 — the tell, since a real "no changes" compares items and
    // finds them equal, so it can never report zero of everything.
    //
    // I FIRST DIAGNOSED THIS WRONG, and the wrong cause was in this file's
    // emitted error for one commit. I read that HistoryManager stores entries
    // as JSON strings and concluded diffScenes never parsed them. It does:
    // SceneDiff's asObject() JSON.parses a string at the extraction entry, and
    // fxtool-f2 verified it two ways — a stringified Paper tree diffs correctly,
    // and a live browser run on string-stored history returned real added ids.
    //
    // The actual cause was GeneratedCodeRunner writing its single history entry
    // only when items were CREATED, so a run that merely applied an effect, a
    // style or a keyframe track wrote none. The two entries in those histories
    // were both empty scenes, and two empty snapshots honestly diffed ARE "no
    // changes". Fixed in FxTool c95c1d72.
    //
    // The backstop stays, for a reason that outlives that fix: a snapshot pair
    // that does not reflect the canvas must never present as an affirmative
    // nothing-changed. HistoryManager's own _itemIdsOf states the rule —
    // "null means could not tell, never empty" — and this is the same rule at
    // the tool boundary. It no longer guesses WHY, because guessing why is
    // exactly what went wrong.
    return `
// Scene diff: what changed between two history states
(function() {
  if (typeof app.diffHistoryStates !== 'function') {
    return { success: false, error: 'app.diffHistoryStates unavailable — update PinePaper Studio.' };
  }
  const d = app.diffHistoryStates(${input.indexA ?? 0}, ${input.indexB ?? 0});
  if (!d || d.ok === false) {
    return { success: false, error: (d && (d.error || d.reason)) || 'the diff refused without saying why' };
  }
  const saw = (d.added || []).length + (d.removed || []).length + (d.changed || []).length + (d.unchanged || 0);
  const live = (app.itemRegistry && typeof app.itemRegistry.getAll === 'function')
    ? (app.itemRegistry.getAll() || []).length
    : 0;
  if (saw === 0 && live > 0) {
    return {
      success: false,
      error: 'the diff read NO items from either history state while the canvas holds ' + live
        + ' — so those snapshots do not reflect this canvas, which is not the same as "nothing changed". '
        + 'The usual cause is that no history entry was written for the changes you made: some studio builds '
        + 'snapshot only when items are CREATED, so applying an effect, a style or a keyframe track records nothing. '
        + 'Compare with pinepaper_get_items before and after instead, or use action "version".',
      liveItems: live,
      raw: d,
    };
  }
  return { success: true, ...d };
})();`.trim();
  }

  generateTransform(input: TransformInput): string {
    // Every id is a quoted literal: an id with a quote in it was a syntax error, and an id is caller text.
    const ID = JSON.stringify(input.itemId || '');
    switch (input.action) {
      case 'fit': {
        const mode = input.mode || 'contain';
        return `
// Fit item to the export frame (${oneLine(mode)})
(function() {
  // Route through the agent facade, not app.fitToFrame directly: an agent that
  // just called upload_video holds a MEDIA id (vraster_…), which is a different
  // id space from canvas item ids. PinePaperAgent.fitToFrame resolves either.
  const A = (typeof window !== 'undefined') && window.PinePaperAgent;
  if (A && typeof A.fitToFrame === 'function') {
    const ok = A.fitToFrame(${ID}, ${JSON.stringify(mode)});
    return ok
      ? { success: true, action: 'fit', itemId: ${ID}, mode: ${JSON.stringify(mode)} }
      : { success: false, error: 'Item not found or not fittable: ' + ${ID} };
  }
  if (typeof app.fitToFrame !== 'function') {
    return { success: false, error: 'fitToFrame unavailable — update FxTool' };
  }
  const ok = app.fitToFrame(${ID}, ${JSON.stringify(mode)});
  return ok
    ? { success: true, action: 'fit', itemId: ${ID}, mode: ${JSON.stringify(mode)} }
    : { success: false, error: 'Item not found: ' + ${ID} };
})();`.trim();
      }
      case 'nudge': {
        const dx = Number(input.dx ?? 0);
        const dy = Number(input.dy ?? 0);
        // THROUGH modifyItem (issue #29 O8). Writing item.position directly
        // skipped the engine's bookkeeping: an item with a loop animation kept
        // its old home (data.originalPosition), and the change check, which
        // reads authored state, reported the move as no change.
        return `
// Nudge item position
(function() {
  const entry = app.itemRegistry.get(${ID});
  if (!entry || !entry.item) return { error: 'Item not found: ' + ${ID} };
  const x = entry.item.position.x + ${dx};
  const y = entry.item.position.y + ${dy};
  if (typeof app.modifyItem === 'function') app.modifyItem(${ID}, { x: x, y: y });
  else { entry.item.position.x = x; entry.item.position.y = y; }
  return { success: true, action: 'nudge', itemId: ${ID}, dx: ${dx}, dy: ${dy}, position: { x: entry.item.position.x, y: entry.item.position.y } };
})();`.trim();
      }
      case 'flip': {
        const dir = input.direction || 'horizontal';
        return `
// Flip item ${oneLine(dir)}ly
(function() {
  const entry = app.itemRegistry.get(${ID});
  if (!entry || !entry.item) return { error: 'Item not found: ' + ${ID} };
  ${dir === 'horizontal' ? 'entry.item.scale(-1, 1);' : 'entry.item.scale(1, -1);'}
  return { success: true, action: 'flip', itemId: ${ID}, direction: ${JSON.stringify(dir)} };
})();`.trim();
      }
      case 'reorder': {
        const order = input.order || 'bringToFront';
        const methodMap: Record<string, string> = {
          bringToFront: 'bringToFront',
          sendToBack: 'sendToBack',
          moveUp: 'moveAbove',
          moveDown: 'moveBelow',
        };
        const method = methodMap[order] || 'bringToFront';
        const needsSibling = order === 'moveUp' || order === 'moveDown';
        if (needsSibling) {
          const siblingExpr = order === 'moveUp' ? 'entry.item.nextSibling' : 'entry.item.previousSibling';
          return `
// Reorder item: ${oneLine(order)}
(function() {
  const entry = app.itemRegistry.get(${ID});
  if (!entry || !entry.item) return { error: 'Item not found: ' + ${ID} };
  const sibling = ${siblingExpr};
  if (sibling) entry.item.${method}(sibling);
  return { success: true, action: 'reorder', itemId: ${ID}, order: ${JSON.stringify(order)} };
})();`.trim();
        }
        return `
// Reorder item: ${oneLine(order)}
(function() {
  const entry = app.itemRegistry.get(${ID});
  if (!entry || !entry.item) return { error: 'Item not found: ' + ${ID} };
  entry.item.${method}();
  return { success: true, action: 'reorder', itemId: ${ID}, order: ${JSON.stringify(order)} };
})();`.trim();
      }
      default:
        return `(function() { return { error: 'Unknown transform action: ${(input as any).action}' }; })();`;
    }
  }

  generateHistory(input: HistoryInput): string {
    const guard = `if (!app.historyManager) return { error: 'HistoryManager not available' };`;
    switch (input.action) {
      case 'undo':
        return `
// Undo last action
(function() {
  ${guard}
  app.historyManager.undo();
  return { success: true, action: 'undo' };
})();`.trim();
      case 'redo':
        return `
// Redo last undone action
(function() {
  ${guard}
  app.historyManager.redo();
  return { success: true, action: 'redo' };
})();`.trim();
      case 'get_state':
        return `
// Get history state
(function() {
  ${guard}
  const state = app.historyManager.getInfo();
  return { success: true, action: 'get_state', ...state };
})();`.trim();
      default:
        return `(function() { return { error: 'Unknown history action: ${(input as any).action}' }; })();`;
    }
  }

  // ===========================================================================
  // IMAGE PROCESSING
  // ===========================================================================

  generateImageFilter(input: ImageFilterInput): string {
    // BLUR TAKES `radius`, AND THIS TOOL'S OWN EXAMPLE SAID `amount`.
    //
    // FilterSystem's blur reads params.radius and does Math.floor(undefined) =
    // NaN, which passes its own `radius <= 0` guard and then blurs by nothing.
    // So {amount: 18} was accepted, ran, and changed no pixels — while the
    // schema example told callers to write exactly that. The example is fixed;
    // the alias stays because the wrong spelling was documented and anyone who
    // followed it should not have to discover the difference twice.
    //
    // BLUR ONLY. grain, bloom, chromaticAberration, displace, datamosh and
    // paletteMap all read a real `amount`; renaming it for them would turn a
    // working call into the same silent no-op this alias exists to prevent.
    const blurAlias = (name: string | undefined, params: Record<string, unknown> | undefined) => {
      const out: Record<string, unknown> = { ...(params ?? {}) };
      if (name === 'blur' && out.amount !== undefined && out.radius === undefined) {
        out.radius = out.amount;
        delete out.amount;
      }
      return out;
    };
    const filterParams = blurAlias(input.filterName, input.params as Record<string, unknown> | undefined);
    const chainFilters = (input.filters || []).map((f) => ({ ...f, params: blurAlias(f.name, f.params as Record<string, unknown> | undefined) }));
    // Resolve the raster from the registry id (unwrapping groups when the
    // build has the _resolveRaster helper), then use the real GPU-filter
    // facades. The previous emitter called app.imageTools.applyFilter, a
    // method that never existed — the tool errored on every use.
    const resolve = `  const item = (typeof app._resolveRaster === 'function')
    ? app._resolveRaster(${JSON.stringify(input.itemId)})
    : (app.itemRegistry ? app.itemRegistry.getItem(${JSON.stringify(input.itemId)}) : null);
  if (!item) return { success: false, error: 'Item not found or not a raster: ' + ${JSON.stringify(input.itemId)} };
  if (typeof app.applyImageFilter !== 'function') return { success: false, error: 'GPU image filters unavailable — update FxTool' };`;
    switch (input.action) {
      case 'apply':
        return `
// Apply image filter
(async function() {
${resolve}
  try {
    const r = await app.applyImageFilter(item, ${JSON.stringify(input.filterName || '')}, ${JSON.stringify(filterParams)});
    // applyImageFilter THROWS for a missing raster and answers the item
    // otherwise; a falsy answer is a refusal it did not raise.
    if (r === false || r === null) {
      return { success: false, action: 'apply', itemId: ${JSON.stringify(input.itemId)},
        error: 'the filter did not apply — ' + ${jsLiteral(input.filterName || '')} + ' may not be available on this studio.' };
    }
    return { success: true, action: 'apply', itemId: ${JSON.stringify(input.itemId)}, filter: ${JSON.stringify(input.filterName || '')}${input.filterName === 'bloom' ? `, ...(typeof app._writeRasterPixels !== 'function' ? { warning: 'on this studio bloom is drawn inside the image\\'s own pixels, so its halo stops at the image edge (BLOOMCLIP). For a halo past the edge, use pinepaper_apply_effect glow or a shadow, or update the studio.' } : {})` : ''} };
  } catch (e) {
    return { success: false, action: 'apply', error: 'Failed to apply filter: ' + e.message };
  }
})();`.trim();
      case 'chain':
        return `
// Apply filter chain
(async function() {
${resolve}
  try {
    const filters = ${JSON.stringify(chainFilters)};
    await app.applyImageFilterChain(item, filters);
    return { success: true, action: 'chain', itemId: ${JSON.stringify(input.itemId)}, filterCount: filters.length };
  } catch (e) {
    return { success: false, action: 'chain', error: 'Failed to apply filter chain: ' + e.message };
  }
})();`.trim();
      default:
        return `(function() { return { error: 'Unknown image_filter action: ${(input as any).action}' }; })();`;
case 'analyze_palette':
        return `
// Analyze palette: the dominant colours, largest area first (GPU path)
(async function() {
  if (typeof app.analyzePalette !== 'function') { return { success: false, error: 'app.analyzePalette unavailable — update FxTool to a palette-capable build' }; }
  try {
    const r = await app.analyzePalette(${JSON.stringify(input.itemId)}, ${JSON.stringify({ ...(input.maxSwatches !== undefined ? { maxSwatches: input.maxSwatches } : {}) })});
    // swatches: [{hex, share, …}] largest-first — feed hex values straight into
    // recolor_palette mapping or the paletteMap filter's swatches[].
    return { success: true, width: r.width, height: r.height, opaquePixels: r.opaquePixels, swatches: r.swatches };
  } catch (e) {
    return { success: false, error: e && e.message ? e.message : String(e) };
  }
})();`.trim();
      case 'recolor_palette':
        return `
// Recolor palette: swap colours, keep the shading (GPU path)
(async function() {
  if (typeof app.recolorPalette !== 'function') { return { success: false, error: 'app.recolorPalette unavailable — update FxTool to a palette-capable build' }; }
  try {
    await app.recolorPalette(${JSON.stringify(input.itemId)}, ${JSON.stringify(input.mapping)}, ${JSON.stringify({ ...(input.amount !== undefined ? { amount: input.amount } : {}), ...(input.preserveShading !== undefined ? { preserveShading: input.preserveShading } : {}) })});
    return { success: true, action: 'recolor_palette', itemId: ${JSON.stringify(input.itemId)} };
  } catch (e) {
    return { success: false, error: e && e.message ? e.message : String(e) };
  }
})();`.trim();
    }
  }

  generateLasso(input: LassoInput): string {
    // LASSO IS A MOUSE TOOL. IT HAS NO HEADLESS FORM.
    //
    // These called app.imageTools.activateLasso and .applyLasso, neither of
    // which exists — imageTools is an ImageToolsManager and the lasso lives on
    // app.lassoTool. `activate` is real there, but the extraction is driven by
    // startStroke / continueStroke / endStroke: a freehand path the USER draws.
    // There is no applyLasso to finish it, so wiring activate alone would leave
    // a caller in a mode it cannot get out of or complete.
    //
    // Refused by name, with the tools that do the same job without a pointer.
    const why = 'activate / apply drive the interactive, mouse-based lasso. Use action "cut" with itemId and points (a polygon in canvas coordinates) — it drives the same lasso headlessly. '
      + 'To cut a region without a pointer, use pinepaper_extract_object (detects and extracts by description), '
      + 'or pinepaper_cutout_style / the mask actions on pinepaper_image_tools to shape an existing raster.';
    switch (input.action) {
      case 'cut': {
        // A POLYGON CUT, DRIVEN THROUGH THE LASSO'S OWN CLICK PATH (round 7 X,
        // 1.55). The interactive tool has no headless form, but its polygon
        // mode is click-by-click: startStroke/endStroke at a point adds a vertex,
        // and a click within 12 px of the first vertex closes the shape. That is
        // public API, so this drives it exactly as a user would, then applies.
        //
        // applyLasso DELETES the image it cut from ("chosen behaviour" in the
        // editor). Over MCP that removed the photo a parallax needs underneath,
        // silently. keepOriginal (default) cuts from a temporary clone, which is
        // what gets consumed; the result says which happened.
        const pts = (input.points ?? []).map((p) => (Array.isArray(p) ? { x: p[0], y: p[1] } : p));
        if (!input.itemId) return `({ success: false, action: 'cut', error: 'cut needs itemId — the image to cut from.' });`;
        if (pts.length < 3) return `({ success: false, action: 'cut', error: 'cut needs at least 3 points (canvas coordinates) around the region.' });`;
        const keep = input.keepOriginal !== false;
        return `
// Lasso cut along a polygon
(async function() {
  const L = app.lassoTool;
  if (!L || typeof L.activate !== 'function' || typeof L.applyLasso !== 'function') {
    return { success: false, action: 'cut', error: 'app.lassoTool unavailable — update PinePaper Studio.' };
  }
  const entry = app.itemRegistry && app.itemRegistry.get(${JSON.stringify(input.itemId)});
  const original = entry && entry.item;
  if (!original) return { success: false, action: 'cut', error: 'no item ' + ${JSON.stringify(input.itemId)} };
  const target = ${keep} ? original.clone() : original;
  // A clone carries a COPY of data — including the registry id — and
  // applyLasso deletes by that id, which would take the original anyway.
  if (${keep} && target.data) {
    target.data = Object.assign({}, target.data);
    delete target.data.registryId; delete target.data.id;
  }
  const pts = ${JSON.stringify(pts)}.map(function(p) { return new paper.Point(p.x, p.y); });
  const first = pts[0];
  let skipped = 0;
  L.activate(target);
  // POLYGON MODE, SET — not assumed. On production the lasso's remembered mode
  // was 'freehand', where a click adds no vertex, so every cut was refused as
  // "did not close". The user's own mode is put back afterwards.
  const __prevMode = L._forcedMode;
  if (typeof L.setMode === 'function') L.setMode('polygon');
  try {
    L.startStroke(first); L.endStroke(first);
    for (let i = 1; i < pts.length; i++) {
      if (pts[i].getDistance(first) < 12) { skipped++; continue; }
      L.startStroke(pts[i]); L.endStroke(pts[i]);
    }
    L.startStroke(first); L.endStroke(first); // a click at the first vertex closes it
    if (!L.isDrawn()) {
      L.cancel();
      if (${keep}) target.remove();
      return { success: false, action: 'cut', error: 'the polygon did not close — it needs at least 3 vertices at least 12 px from the first one.', skipped: skipped };
    }
    const cutout = await L.applyLasso();
    if (!cutout) {
      if (${keep} && target.parent) target.remove();
      return { success: false, action: 'cut', error: 'the lasso produced no cutout — the item may not be an image.' };
    }
    let cutoutId = cutout.data && (cutout.data.registryId || cutout.data.id);
    if (!cutoutId && typeof app.registerItem === 'function') cutoutId = app.registerItem(cutout, 'image', { source: 'mcp-lasso' });
    return { success: true, action: 'cut', cutoutId: cutoutId, originalId: ${JSON.stringify(input.itemId)},
      originalKept: ${keep}, vertices: pts.length - skipped, skipped: skipped,
      bounds: { x: cutout.bounds.x, y: cutout.bounds.y, width: cutout.bounds.width, height: cutout.bounds.height } };
  } catch (e) {
    try { L.cancel(); } catch (_) { /* already down */ }
    if (${keep} && target && target.parent) target.remove();
    return { success: false, action: 'cut', error: (e && e.message) || String(e) };
  } finally {
    if (typeof L.setMode === 'function' && __prevMode) { try { L.setMode(__prevMode); } catch (_) { /* cosmetic */ } }
  }
})();`.trim();
      }
      case 'activate':
      case 'apply':
        return `
// Lasso — refused, rather than calling into a method that does not exist
({ success: false, action: ${JSON.stringify(input.action)}, error: ${JSON.stringify(why)} });`.trim();
      default:
        return `(function() { return { error: 'Unknown lasso action: ${(input as any).action}' }; })();`;
    }
  }

  generateCutoutStyle(input: CutoutStyleInput): string {
    // THE FACADE WAS THE WRONG ONE ENTIRELY.
    //
    // These called app.imageTools.applyCutoutStyle / .getCutoutStyles, and
    // neither exists anywhere in the engine — imageTools is an
    // ImageToolsManager and knows nothing about cutout presets. Reported from
    // production as "apply returns success:true with the error nested inside",
    // which is what awaiting a call on undefined inside a try looks like.
    //
    // The real surface is app.cutoutStyles (a CutoutStylePresets), with
    // applyPreset(item, name, options) and getPresets(). The parity guard
    // could not see this: readFacades resolved a class by CONVENTION —
    // imageTools -> ImageTools, which is not the class's name — so the facade
    // was never mapped, and an unmapped facade is not checked.
    const guard = `if (!app.cutoutStyles) return { success: false, error: 'cutout styles are unavailable on this studio (app.cutoutStyles is absent) — update PinePaper Studio.' };`;
    switch (input.action) {
      case 'apply':
        return `
// Apply cutout style
(async function() {
  ${guard}
  try {
    const target = app.getItemById && app.getItemById(${JSON.stringify(input.itemId || '')});
    if (!target) {
      return { success: false, action: 'apply', error: 'no item ' + ${JSON.stringify(input.itemId || '')} + ' — applyPreset takes a live item, so the id has to resolve first.' };
    }
    const result = await app.cutoutStyles.applyPreset(target, ${JSON.stringify(input.preset || '')}, ${JSON.stringify(input.options || {})});
    // An unknown preset returns the very item it was given, unchanged — so a
    // truthy result proves nothing. The engine records the refusal on it.
    const cutRej = result && result.data && result.data.cutoutStyleRejected;
    if (cutRej) {
      return { success: false, action: 'apply', itemId: ${JSON.stringify(input.itemId || '')}, error: 'Unknown cutout preset "' + cutRej.requested + '" — the item is UNCHANGED.', requested: cutRej.requested, known: cutRej.known };
    }
    return { success: true, action: 'apply', itemId: ${JSON.stringify(input.itemId || '')}, preset: ${JSON.stringify(input.preset || '')} };
  } catch (e) {
    return { error: 'Failed to apply cutout style: ' + e.message };
  }
})();`.trim();
      case 'list':
        return `
// List available cutout styles
(function() {
  ${guard}
  const styles = typeof app.getCutoutStylePresets === 'function'
    ? app.getCutoutStylePresets()
    : app.cutoutStyles.getPresets();
  return { success: true, action: 'list', styles };
})();`.trim();
      default:
        return `(function() { return { error: 'Unknown cutout_style action: ${(input as any).action}' }; })();`;
    }
  }

  // ===========================================================================
  // COMPOSITION & VIEW
  // ===========================================================================

  generatePrecomp(input: PrecompInput): string {
    switch (input.action) {
      case 'create': {
        const opts: Record<string, unknown> = {};
        if (input.name) opts.name = input.name;
        if (input.loop !== undefined) opts.loop = input.loop;
        if (input.duration !== undefined) opts.duration = input.duration;
        return `
// Create precomp from items
(function() {
  const itemIds = ${JSON.stringify(input.itemIds || [])};
  const opts = ${JSON.stringify(opts)};

  // createPrecomp wants LIVE ITEMS. Handing it registry ids put strings into
  // Paper.js's insertChildren, which fails as "l._remove is not a function" —
  // a minified internal, from a schema that promises ids work. Resolved here,
  // and a missing one is named rather than silently dropped from the group.
  const items = [];
  const missing = [];
  for (const id of itemIds) {
    const item = app.getItemById(id);
    if (item) items.push(item); else missing.push(id);
  }
  if (missing.length) return { success: false, error: 'precomp: no such item(s): ' + missing.join(', ') };
  if (!items.length) return { success: false, error: 'precomp needs at least one item' };

  const precomp = app.createPrecomp(items, opts);
  if (!precomp) return { success: false, error: 'createPrecomp returned nothing' };
  // STRINGIFIED, because the schema declares precompId as a string and the
  // engine mints a NUMBER. Returning the number meant the id could not be
  // round-tripped: pass it back to add/remove and zod rejects it before the
  // call is made.
  // THE REGISTRY ID, not Paper's. createPrecomp returns the group, whose
  // .id is Paper's numeric id ("49"), which no tool accepts back ("precomp:
  // no such item(s): 49", round 10, 10.11). The registry id — what
  // listPrecomps and every other tool use — is on the group's data.
  const _d = (precomp && precomp.data) || {};
  const _pid = _d.registryId || _d.id || (precomp && precomp.id !== undefined ? precomp.id : precomp);
  return { success: true, action: 'create', precompId: String(_pid), itemCount: items.length, name: ${JSON.stringify(input.name || '')} };
})();`.trim();
      }
      case 'add':
        return `
// Add item to precomp
(function() {
  // addToPrecomp answers falsy when the precomp or the item is not found, and
  // this reported success regardless — the same silent-success shape as an
  // unknown itemId elsewhere.
  // The engine takes the ITEM, not its id (it clones it); an id string made
  // add throw and could never have worked. Resolved here, and a miss named.
  const _item = app.getItemById(${JSON.stringify(input.itemId || '')});
  if (!_item) return { success: false, action: 'add', error: 'no item ' + ${JSON.stringify(JSON.stringify(input.itemId || ''))} + ' on the canvas — check the id with pinepaper_get_items.' };
  const _ok = app.addToPrecomp(${JSON.stringify(input.precompId || '')}, _item);
  if (_ok === false || _ok === null || _ok === undefined) {
    return { success: false, action: 'add', error: 'nothing was added — check the precompId (create returns it as a string) and the itemId with pinepaper_get_items.' };
  }
  return { success: true, action: 'add', precompId: ${JSON.stringify(input.precompId || '')}, itemId: ${JSON.stringify(input.itemId || '')} };
})();`.trim();
      case 'remove':
        return `
// Remove item from precomp
(function() {
  // The item, not its id (the engine checks item.parent); and its answer is
  // read — null meant nothing was removed, and this said success regardless.
  const _item = app.getItemById(${JSON.stringify(input.itemId || '')});
  if (!_item) return { success: false, action: 'remove', error: 'no item ' + ${JSON.stringify(JSON.stringify(input.itemId || ''))} + ' on the canvas — check the id with pinepaper_get_items.' };
  const _r = app.removeFromPrecomp(${JSON.stringify(input.precompId || '')}, _item);
  if (_r === null || _r === undefined || _r === false) {
    return { success: false, action: 'remove', error: 'nothing was removed — the item is not in that precomp, or the precompId is not a precomp (create returns it; list shows them).' };
  }
  return { success: true, action: 'remove', precompId: ${JSON.stringify(input.precompId || '')}, itemId: ${JSON.stringify(input.itemId || '')} };
})();`.trim();
      default:
        return `(function() { return { error: 'Unknown precomp action: ${(input as any).action}' }; })();`;
    }
  }

  generateBackground(input: BackgroundInput): string {
    switch (input.action) {
      case 'set': {
        const mode = input.mode || 'color';
        if (mode === 'generator') {
          return `
// Set background via generator
(async function() {
  try {
    await app.executeGenerator(${JSON.stringify(input.generator || '')}, ${JSON.stringify(input.generatorParams || {})});
    return { success: true, action: 'set', mode: 'generator', generator: ${JSON.stringify(input.generator || '')} };
  } catch (e) {
    return { error: 'Failed to set generator background: ' + e.message };
  }
})();`.trim();
        }
        if (mode === 'pattern') {
          return `
// Set background pattern
(function() {
  app.setBackgroundPattern(${JSON.stringify(input.pattern || '')});
  return { success: true, action: 'set', mode: 'pattern', pattern: ${JSON.stringify(input.pattern || '')} };
})();`.trim();
        }
        // default: color
        return `
// Set background color
(function() {
  app.setBackgroundColor(${JSON.stringify(input.color || '#ffffff')});
  return { success: true, action: 'set', mode: 'color', color: ${JSON.stringify(input.color || '#ffffff')} };
})();`.trim();
      }
      case 'clear':
        return `
// Clear background
(function() {
  // clearBackground() removes generated patterns, drawings and the image, but
  // not the colour; the tool promises "remove entirely" and left #1e293b
  // behind (gate C6, 1.6.19). The colour goes too, to transparent.
  app.clearBackground();
  if (typeof app.setBackgroundColor === 'function') app.setBackgroundColor('transparent');
  return { success: true, action: 'clear', removed: ['pattern', 'drawing', 'image', 'color'] };
})();`.trim();
      case 'get':
        return `
// Get background info
(function() {
  // getBackgroundMode() returns only the mode, so 'color' came back with no
  // colour (gate C6, 1.6.19). The colour is read from the canvas, as hex.
  const mode = app.getBackgroundMode ? app.getBackgroundMode() : null;
  const css = (app.canvasEl && app.canvasEl.style && app.canvasEl.style.backgroundColor) || '';
  // No regex: this is a template literal, and \\( or \\s here reach the page
  // without their backslash (that was the #NaN293b).
  const open = css.indexOf('('), close = css.indexOf(')');
  let color = css || null;
  if (css.indexOf('rgb') === 0 && open > 0 && close > open) { const p = css.slice(open + 1, close).split(',').join(' ').split('/').join(' ').split(' ').filter(Boolean).map(function (x) { return parseFloat(x); }); color = (p.length > 3 && p[3] === 0) ? 'transparent' : '#' + p.slice(0, 3).map(function (v) { return Math.round(v).toString(16).padStart(2, '0'); }).join(''); }
  const patterns = app.patternGroup && app.patternGroup.children ? app.patternGroup.children.length : 0;
  return { success: true, action: 'get', mode, color, hasPattern: patterns > 0, hasImage: !!(app.config && app.config.backgroundImage) };
})();`.trim();
      default:
        return `(function() { return { error: 'Unknown background action: ${(input as any).action}' }; })();`;
    }
  }

  // ===========================================================================
  // CANVAS QUERIES
  // ===========================================================================

  generateQuery(input: QueryInput): string {
    switch (input.action) {
      case 'get_by_id':
        return `
// Get item details by ID
(function() {
  const entry = app.itemRegistry.get(${JSON.stringify(input.itemId || '')});
  if (!entry || !entry.item) return { error: 'Item not found: ' + ${jsLiteral(input.itemId)} };
  const item = entry.item;
  return {
    success: true, action: 'get_by_id',
    itemId: ${JSON.stringify(input.itemId || '')},
    type: item.data?.itemType || item.className,
    position: { x: item.position.x, y: item.position.y },
    bounds: item.bounds ? { x: item.bounds.x, y: item.bounds.y, width: item.bounds.width, height: item.bounds.height } : null,
    visible: item.visible,
    opacity: item.opacity,
    rotation: typeof app.authoredRotation === 'function' ? app.authoredRotation(item) : ((item.data?._bakedRotation || 0) + (item.rotation || 0)),
    selected: item.selected,
  };
})();`.trim();
      case 'hit_test': {
        const tolerance = input.tolerance ?? 5;
        const all = input.all ?? false;
        return `
// Hit test at point
(function() {
  ${REG_ID_JS}
  const point = new paper.Point(${input.x ?? 0}, ${input.y ?? 0});
  ${all
    ? `const results = app.hitTestAll(point, { tolerance: ${tolerance} });
  const hits = results.map(r => ({
    itemId: __ppRegId(r.item),
    type: r.item?.data?.type || r.item?.className,
    point: r.point ? { x: r.point.x, y: r.point.y } : null
  }));
  return { success: true, action: 'hit_test', x: ${input.x ?? 0}, y: ${input.y ?? 0}, hits, count: hits.length };`
    : `const result = app.hitTest(point, { tolerance: ${tolerance} });
  if (!result) return { success: true, action: 'hit_test', x: ${input.x ?? 0}, y: ${input.y ?? 0}, hit: null };
  return {
    success: true, action: 'hit_test',
    x: ${input.x ?? 0}, y: ${input.y ?? 0},
    hit: { itemId: __ppRegId(result.item), type: result.item?.data?.type || result.item?.className, point: result.point ? { x: result.point.x, y: result.point.y } : null }
  };`}
})();`.trim();
      }
      case 'is_empty':
        return `
// Check if canvas is empty
(function() {
  const items = app.itemRegistry.getAll();
  return { success: true, action: 'is_empty', empty: items.length === 0, count: items.length };
})();`.trim();
      default:
        return `(function() { return { error: 'Unknown query action: ${(input as any).action}' }; })();`;
    }
  }

  generateQueryCapabilities(input: QueryCapabilitiesInput): string {
    const validated = QueryCapabilitiesInputSchema.parse(input);
    const S = (v: unknown) => JSON.stringify(v);
    // Warming is the engine's default and the honest answer, so the argument is
    // omitted unless the caller explicitly opted out — no reason to spend bytes
    // restating a default.
    const warmArg = validated.warm === undefined ? '' : S({ warm: validated.warm });
    return `
// Query capabilities / recommend treatments from the engine's LIVE registries.
//
// Reads app.getCapabilities(), which warms the lazily-constructed registries
// before answering and returns a coverage report saying what it read from.
// \`warm: false\` skips that and answers from whatever is already resident —
// cheaper, and the coverage report labels itself \`warmed: false\` when it does.
// This tool previously rebuilt that index itself, and because generatorRegistry
// is null until ensureHeavyModules() lands (~1.2s after boot) and the rigging /
// blending / deform relation rules only register when their subsystem is first
// touched, an early call reported ZERO generators and ~77 of ~100 relations as
// if that were the whole engine.
(async function() {
  const action = ${S(validated.action || 'list')};
  const kind = ${S(validated.kind)};
  const mood = ${S(validated.mood)};
  const subject = ${S(validated.subject)};
  const avoid = ${S(validated.avoid)};
  const seed = ${S(validated.seed)};
  const key = ${S(validated.key)};
  const exclude = ${S(validated.exclude)};

  // WHICH ENGINE METHODS THIS STUDIO HAS.
  //
  // Every tool guards the methods it needs and refuses by name without them,
  // which is right per call and useless in advance: an agent otherwise learns a
  // studio is too old one tool at a time. getCapabilities cannot answer this —
  // it reports the engine's VOCABULARY (styles, palettes, relations), not which
  // of its methods exist.
  //
  // The list is DERIVED from the emitters' own guards by
  // scripts/sync-engine-methods.mjs, so it cannot drift from what the tools
  // actually check. Required and optional are kept apart because an older
  // studio that degrades is not an unusable one.
  if (action === 'studio') {
    const required = ${S(REQUIRED_ENGINE_METHODS)};
    const optional = ${S(OPTIONAL_ENGINE_METHODS)};
    const has = (path) => {
      // Dotted paths: thirteen methods live behind a sub-facade
      // (exportEngine.exportToStore, mapSystem.worldTour).
      let node = app;
      for (const part of path.split('.')) {
        if (!node) return false;
        node = node[part];
      }
      return typeof node === 'function';
    };
    const missingRequired = required.filter((m) => !has(m));
    const missingOptional = optional.filter((m) => !has(m));
    return {
      success: true,
      studio: {
        requiredTotal: required.length,
        requiredPresent: required.length - missingRequired.length,
        missingRequired: missingRequired,
        optionalTotal: optional.length,
        missingOptional: missingOptional,
        // A studio missing nothing required can serve every tool this server
        // publishes. Missing something optional only narrows an answer.
        complete: missingRequired.length === 0,
      },
    };
  }

  // The registries getCapabilities does NOT aggregate. Each is a capability an
  // agent otherwise has to guess at, which by this project's rule is the same
  // as its not existing. Read one at a time and name a missing facade rather
  // than answering with an empty list, which would read as "none exist".
  if (action === 'catalogue') {
    const READERS = {
      rig_presets: 'listRigPresets', shader_effects: 'listShaderEffects',
      stroke_decorations: 'listStrokeDecorations', precomps: 'listPrecomps',
      images: 'listImages', segment_edit_kinds: 'listSegmentEditKinds',
      shatter_orders: 'listShatterOrders', world_meshes: 'listWorldMeshes',
      relation_presets: 'loadRelationPresets',
    };
    const want = ${S(validated.catalogue)};
    const fn = READERS[want];
    if (!fn) { return { success: false, error: 'unknown catalogue ' + JSON.stringify(want) + ' — try ' + Object.keys(READERS).join(', ') }; }
    if (typeof app[fn] !== 'function') { return { success: false, error: 'app.' + fn + ' unavailable — update FxTool' }; }
    const entries = await app[fn]();
    // loadRelationPresets answers {presets, rejected, source} rather than a bare
    // array, and REJECTED is the half worth surfacing: a preset this build
    // cannot use is a named absence, where dropping it silently would read as
    // the catalogue simply being smaller.
    if (entries && !Array.isArray(entries) && Array.isArray(entries.presets)) {
      return {
        success: true, catalogue: want, reader: 'app.' + fn,
        count: entries.presets.length, entries: entries.presets,
        rejected: entries.rejected || [], source: entries.source || null,
      };
    }
    return { success: true, catalogue: want, reader: 'app.' + fn, count: Array.isArray(entries) ? entries.length : undefined, entries: entries };
  }

  if (typeof app.getCapabilities !== 'function') {
    return { success: false, error: 'app.getCapabilities unavailable — update FxTool' };
  }

  let caps = [], report = null;
  try {
    const res = await app.getCapabilities(${warmArg});
    caps = (res && res.capabilities) || [];
    report = (res && res.coverage) || null;
  } catch (e) {
    return { success: false, error: 'Failed to inspect capabilities: ' + e.message };
  }

  if (action === 'coverage') {
    // The engine's own report: totals per kind, the entries that can be applied
    // but not RANKED (no label, no definition), the kinds with no source wired,
    // and which lazy registries were live when it answered.
    return { success: true, action: 'coverage', ...(report || {}), total: caps.length };
  }

  if (action === 'find') {
    if (!key) return { success: false, error: 'find action requires key' };
    const found = caps.find(c => c.key === String(key));
    return found ? { success: true, action: 'find', capability: found } : { success: false, error: 'Capability not found: ' + key };
  }

  let filtered = caps;
  if (kind) {
    const kinds = new Set(Array.isArray(kind) ? kind : [kind]);
    filtered = caps.filter(c => kinds.has(c.kind));
  }

  if (action === 'list') {
    return {
      success: true,
      action: 'list',
      count: filtered.length,
      total: caps.length,
      unwiredKinds: report ? report.unwiredKinds : undefined,
      capabilities: filtered.map(c => ({
        key: c.key, kind: c.kind, label: c.label,
        definition: c.definition, applyWith: c.applyWith, describable: c.describable
      }))
    };
  }

  if (action === 'choose') {
    const STOP = new Set(['the', 'a', 'an', 'and', 'or', 'of', 'to', 'in', 'into', 'at', 'on', 'as', 'is', 'are', 'then', 'their', 'they', 'it', 'its', 'each', 'from', 'with', 'that', 'characters', 'character', 'letters', 'letter', 'text', 'frame', 'real']);
    const tokenize = (t) => String(t || '').toLowerCase().split(/[^a-z0-9]+/).filter(w => w.length > 2 && !STOP.has(w));
    const MOOD_TERMS = {
      reveal: ['resolve', 'resolves', 'reveal', 'appear', 'emerge', 'decode', 'decrypt', 'unscramble', 'form', 'assemble', 'converge'],
      triumphant: ['burst', 'launch', 'firework', 'bloom', 'spark', 'explode', 'shine', 'glow', 'celebrate', 'rise'],
      failure: ['crumble', 'fall', 'collapse', 'burn', 'decay', 'dissolve', 'break', 'shatter', 'sink', 'error', 'corrupt'],
      calm: ['drift', 'float', 'gentle', 'slow', 'settle', 'fade', 'wave', 'ripple', 'pour'],
      technical: ['binary', 'matrix', 'grid', 'scan', 'code', 'digital', 'circuit', 'data', 'print', 'terminal'],
      energetic: ['bounce', 'swarm', 'spray', 'shoot', 'fast', 'rapid', 'scatter', 'slam', 'volley']
    };

    // Deterministic tiebreak. Equal-scoring candidates used to fall out in
    // array order, which made \`seed\` — documented as giving reproducible
    // selection — do nothing at all. FNV-1a over seed+key gives a stable
    // shuffle per seed; with no seed the order is stable by key, so a repeated
    // call still answers the same way.
    const tiebreak = (k) => {
      if (!seed) return null;
      let h = 2166136261;
      const s = String(seed) + '|' + k;
      for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
      return h >>> 0;
    };

    const exSet = new Set(Array.isArray(exclude) ? exclude : []);
    const scored = filtered.filter(c => !exSet.has(c.key)).map(c => {
      const words = new Set(tokenize(c.text || (c.label + ' ' + c.definition)));
      if (!words.size) return { item: c, score: 0 };
      let score = 0;
      const moods = Array.isArray(mood) ? mood : (mood ? [mood] : []);
      for (const m of moods) {
        for (const term of (MOOD_TERMS[m] || [])) { if (words.has(term)) score += 12; }
      }
      for (const w of tokenize(subject)) { if (words.has(w)) score += 7; }
      for (const av of (Array.isArray(avoid) ? avoid : (avoid ? [avoid] : []))) {
        for (const term of (MOOD_TERMS[av] || [])) { if (words.has(term)) score -= 10; }
      }
      return { item: c, score };
    });

    scored.sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score;
      const ha = tiebreak(a.item.key), hb = tiebreak(b.item.key);
      if (ha !== null && ha !== hb) return ha - hb;
      return a.item.key.localeCompare(b.item.key);
    });
    const top = scored.slice(0, 5).map(s => ({ ...s.item, score: s.score }));
    return {
      success: true,
      action: 'choose',
      recommendation: top[0] || null,
      topCandidates: top,
      // A chooser scores on description, so entries without one can never be
      // recommended. Saying so beats silently never offering them.
      unrankable: report ? report.unrankable : undefined
    };
  }

  return { success: false, error: 'Unknown capabilities action: ' + action };
})();
`.trim();
  }

  // ===========================================================================
  // DEFORMATION
  // ===========================================================================

  generateDeform(input: DeformInput): string {
    const guard = `if (!app.deformPresets) return { error: 'DeformPresets not available' };`;
    switch (input.action) {
      case 'apply': {
        if (!input.itemId) return `(function() { return { error: 'itemId is required for deform apply' }; })();`;
        if (!input.preset) return `(function() { return { error: 'preset is required for deform apply' }; })();`;
        const params: Record<string, unknown> = {};
        if (input.frequency !== undefined) params.frequency = input.frequency;
        if (input.amplitude !== undefined) params.amplitude = input.amplitude;
        if (input.phase) params.phase = input.phase;
        if (input.loop !== undefined) params.loop = input.loop;
        if (input.axis) params.axis = input.axis;
        if (input.turns !== undefined) params.turns = input.turns;
        if (input.waves !== undefined) params.waves = input.waves;
        if (input.maxDisplacement !== undefined) params.maxDisplacement = input.maxDisplacement;
        if (input.speed !== undefined) params.speed = input.speed;
        if (input.steps !== undefined) params.steps = input.steps;
        const itemIdStr = JSON.stringify(input.itemId);
        return `
// Apply deformation preset
(function() {
  ${guard}
  const entry = app.itemRegistry.get(${itemIdStr});
  if (!entry || !entry.item) return { error: 'Item not found: ' + ${itemIdStr} };
  // The engine refuses by name (deform-unknown-preset, deform-no-item, deform-no-geometry), in its return and in the
  // receipt. The return was ignored, so a refused deform said success.
  const __r = app.deformPresets.apply(entry.item, ${jsLiteral(input.preset)}, ${JSON.stringify(params)});
  const __rw = (app.lastReceipt && Array.isArray(app.lastReceipt.warnings) ? app.lastReceipt.warnings : [])
    .filter(function (w) { return w && /^deform-/.test(String(w.kind || w.code || '')); });
  if (__r === false || (__r && (__r.ok === false || __r.success === false)) || __rw.length) {
    const __why = (__r && (__r.reason || __r.error)) || __rw.map(function (w) { return w.message || w.reason || w.kind || w.code; }).join(' ') || 'the studio did not apply the deform';
    return { success: false, action: 'apply', itemId: ${itemIdStr}, preset: ${jsLiteral(input.preset)}, error: __why, ...(__rw.length ? { code: __rw[0].kind || __rw[0].code } : {}) };
  }
  return { success: true, action: 'apply', itemId: ${itemIdStr}, preset: ${jsLiteral(input.preset)} };
})();`.trim();
      }
      case 'trigger': {
        if (!input.itemId) return `(function() { return { error: 'itemId is required for deform trigger' }; })();`;
        if (!input.preset) return `(function() { return { error: 'preset is required for deform trigger' }; })();`;
        const params: Record<string, unknown> = {};
        if (input.amplitude !== undefined) params.amplitude = input.amplitude;
        if (input.speed !== undefined) params.speed = input.speed;
        const itemIdStr = JSON.stringify(input.itemId);
        return `
// Trigger one-shot deformation
(function() {
  ${guard}
  const entry = app.itemRegistry.get(${itemIdStr});
  if (!entry || !entry.item) return { error: 'Item not found: ' + ${itemIdStr} };
  app.deformPresets.trigger(entry.item, ${jsLiteral(input.preset)}, ${JSON.stringify(params)});
  return { success: true, action: 'trigger', itemId: ${itemIdStr}, preset: ${jsLiteral(input.preset)} };
})();`.trim();
      }
      case 'remove': {
        if (!input.itemId) return `(function() { return { error: 'itemId is required for deform remove' }; })();`;
        const itemIdStr = JSON.stringify(input.itemId);
        return `
// Remove deformation and restore geometry
(function() {
  ${guard}
  const entry = app.itemRegistry.get(${itemIdStr});
  if (!entry || !entry.item) return { error: 'Item not found: ' + ${itemIdStr} };
  app.deformPresets.remove(entry.item);
  return { success: true, action: 'remove', itemId: ${itemIdStr} };
})();`.trim();
      }
      default:
        return `(function() { return { error: 'Unknown deform action: ${(input as any).action}' }; })();`;
    }
  }

  // ===========================================================================
  // HAND-DRAWN SKETCHY ANIMATION & JITTER
  // ===========================================================================

  generateHandDrawn(input: HandDrawnInput): string {
    const S = jsLiteral;
    // style carries no schema default: with one, `mode` (its alias) was never read.
    const requested = input.style ?? input.mode ?? 'sketchy';
    const style = requested === 'ink_reveal' ? 'reveal' : requested;
    const roughness = input.roughness ?? 2;
    const bowing = input.bowing ?? 1;
    const fps = input.fps ?? input.posterizeFps ?? 12;
    const seed = input.seed ?? 1;
    const duration = input.duration ?? 2;

    // WOBBLE AND STOP_MOTION ANSWERED SUCCESS AND EXPORTED NOTHING. The engine's
    // wobble draws one frame per call (updateHandDrawnWobble(item, frameIndex)),
    // so a single call is a static jitter; stop_motion is a per-frame timing
    // helper with no item to apply to, and applyHandDrawnStyle throws for it by
    // name. The fallback hung an onFrame on the path, which is neither saved
    // nor exported. The boiling line the studio does save and export is the ink
    // medium, so the refusal hands over that call with these arguments.
    if (style === 'wobble' || style === 'stop_motion') {
      const use = {
        tool: 'pinepaper_design_medium',
        args: { action: 'apply', itemId: input.itemId ?? '<itemId>', medium: 'ink', options: { keepColor: true, fps, seed, amplitude: roughness } },
      };
      const error = `'${style}' has no animated form this studio saves or exports, so it would have shown in the editor and not in a video. Nothing was changed. For a hand-drawn line that boils frame to frame in exports, call pinepaper_design_medium with the arguments in \`use\` (fps is the boil rate). For a one-off rough line, use style 'sketchy'.`;
      return `(function() { return { success: false, style: ${S(style)}, error: ${S(error)}, use: ${S(use)} }; })();`;
    }

    // REVEAL WAS AN onFrame DASH ANIMATION, which no export plays. A draw-on the
    // studio saves is a trimEnd 0 -> 1 keyframe track, merged so the item's
    // other keyframes survive.
    if (style === 'reveal') {
      if (!input.itemId) {
        return `(function() { return { success: false, style: 'reveal', error: 'reveal needs an itemId: it keyframes that item\\'s stroke. Nothing was changed.' }; })();`;
      }
      // A trimEnd track on text or an image is kept and draws nothing (measured
      // on prod: a PointText answered success and never changed), so the item
      // is checked for a stroke first.
      const track = generateKeyframeAnimateCode(
        input.itemId,
        [
          { time: 0, properties: { trimEnd: 0 }, easing: 'linear' },
          { time: duration, properties: { trimEnd: 1 }, easing: 'linear' },
        ],
        duration,
        false,
        undefined, undefined, undefined, undefined,
        true
      ).replace(/;\s*$/, '');
      return `
// Hand-drawn draw-on: a trimEnd track on a stroked path
(function() {
  const found = app.getItemById(${S(input.itemId)}) || (app.itemRegistry && app.itemRegistry.get(${S(input.itemId)}));
  const it = found && found.item ? found.item : found;
  const isPath = function(p) { return !!(p && p.segments && p.segments.length); };
  if (it && !isPath(it) && !(it.children && it.children.some(isPath))) {
    return { success: false, itemId: ${S(input.itemId)}, error: 'reveal draws a stroke on, and this item has no path to draw (' + (it.className || 'not a path') + '). Nothing was changed. For words that write themselves on, use pinepaper_text_style cursive with animate: true.' };
  }
  return (
${track}
  );
})();`.trim();
    }

    const targetId = input.itemId ? S(input.itemId) : 'null';
    return `
// Hand-drawn sketchy stroke jitter
(function() {
  const targetId = ${targetId};
  const found = targetId ? (app.getItemById(targetId) || (app.itemRegistry && app.itemRegistry.get(targetId))) : (app.selectedItems && app.selectedItems[0]);
  const item = found && found.item ? found.item : found;
  if (!item) {
    return { success: false, error: 'Target item not found for hand-drawn styling' };
  }
  // The registry id, which every other tool takes — not Paper's numeric item.id.
  const itemId = targetId || (item.data && (item.data.registryId || item.data.id)) || null;

  // 1. The engine's own sketchy jitter.
  if (typeof HandDrawn !== 'undefined' && HandDrawn && typeof HandDrawn.applyHandDrawnStyle === 'function') {
    try {
      HandDrawn.applyHandDrawnStyle(item, 'sketchy', { roughness: ${roughness}, bowing: ${bowing}, seed: ${seed} });
      if (app._scheduleRepaint) app._scheduleRepaint();
      if (app.historyManager) app.historyManager.saveState();
      return { success: true, itemId: itemId, style: 'sketchy', engine: 'HandDrawn' };
    } catch (e) {
      console.warn('[HandDrawn] Engine error, falling back to procedural jitter:', e);
    }
  }

  if (typeof app.applyHandDrawnJitter === 'function') {
    app.applyHandDrawnJitter(item, { roughness: ${roughness}, bowing: ${bowing}, seed: ${seed} });
    if (app._scheduleRepaint) app._scheduleRepaint();
    if (app.historyManager) app.historyManager.saveState();
    return { success: true, itemId: itemId, style: 'sketchy', engine: 'app.applyHandDrawnJitter' };
  }

  // 2. Procedural mulberry32 PRNG vertex jitter fallback
  function mulberry32(a) {
    return function() {
      var t = a += 0x6D2B79F5;
      t = Math.imul(t ^ t >>> 15, t | 1);
      t ^= t + Math.imul(t ^ t >>> 7, t | 61);
      return ((t ^ t >>> 14) >>> 0) / 4294967296;
    };
  }

  const targets = (item.children && item.children.length) ? item.children : [item];
  let moved = 0;
  targets.forEach((t, itemIdx) => {
    if (!t.segments || !t.segments.length) return;
    const rand = mulberry32(${seed} + itemIdx * 777);
    for (let i = 0; i < t.segments.length; i++) {
      const seg = t.segments[i];
      seg.point.x += (rand() - 0.5) * ${roughness} * 2;
      seg.point.y += (rand() - 0.5) * ${roughness} * 2;
      if (seg.handleIn && (seg.handleIn.x !== 0 || seg.handleIn.y !== 0)) {
        seg.handleIn.x += (rand() - 0.5) * ${bowing} * 1.5;
        seg.handleIn.y += (rand() - 0.5) * ${bowing} * 1.5;
      }
      if (seg.handleOut && (seg.handleOut.x !== 0 || seg.handleOut.y !== 0)) {
        seg.handleOut.x += (rand() - 0.5) * ${bowing} * 1.5;
        seg.handleOut.y += (rand() - 0.5) * ${bowing} * 1.5;
      }
      moved++;
    }
  });
  if (!moved) {
    return { success: false, itemId: itemId, error: 'sketchy moves path points, and this item has none (text or an image?). Nothing was changed.' };
  }

  if (app._scheduleRepaint) app._scheduleRepaint();
  if (app.historyManager) app.historyManager.saveState();
  return { success: true, itemId: itemId, style: 'sketchy', roughness: ${roughness}, points: moved };
})();`.trim();
  }

  // ===========================================================================
  // PEN FIGURES
  // ===========================================================================

  generatePenFigure(input: PenFigureInput): string {
    const S = (v: unknown) => JSON.stringify(v);
    const missing = `if (typeof app.listFigures !== 'function' || typeof app.createFigure !== 'function') {
    return { success: false, error: 'This studio has no pen figures (app.createFigure). Nothing was drawn.' };
  }`;
    if (input.action === 'list') {
      return `
// The pen figure catalogue
(function() {
  ${missing}
  const figures = app.listFigures();
  return { success: true, action: 'list', count: figures.length, figures: figures };
})();`.trim();
    }
    if (input.figure === undefined) {
      return `(function() { return { success: false, error: "figure is required: a catalogue id (action 'list' names them) or an inline figure spec. Nothing was drawn." }; })();`;
    }
    const opts: Record<string, unknown> = {};
    for (const k of ['box', 'margin', 'duration', 'delay', 'loop', 'pen', 'strokeColor', 'penColor', 'strokeWidth'] as const) {
      if (input[k] !== undefined) opts[k] = input[k];
    }
    // createFigure answers null for an unknown id or a bad spec, and says why
    // only in a console.warn, which production strips. The refusal is built
    // here instead, naming the catalogue.
    return `
// Draw a figure with a pen (draws_figure)
(function() {
  ${missing}
  const figure = ${S(input.figure)};
  const out = app.createFigure(figure, ${S(opts)});
  if (!out || !out.ink) {
    const known = app.listFigures().map(function(f) { return f.id; });
    return { success: false, error: (typeof figure === 'string' && known.indexOf(figure) < 0
      ? 'No figure "' + figure + '". Known: ' + known.join(', ') + '.'
      : 'The figure spec could not be drawn (it produced no strokes or did not parse).') + ' Nothing was drawn.' };
  }
  if (app._scheduleRepaint) app._scheduleRepaint();
  if (app.historyManager) app.historyManager.saveState();
  return out.pen
    ? { success: true, inkId: out.ink, penId: out.pen, title: out.title, strokes: out.strokes, duration: ${S(input.duration ?? 6)},
        note: 'The pen draws the ink over duration seconds (relation draws_figure, pen → ink).' }
    : { success: true, inkId: out.ink, penId: null, title: out.title, strokes: out.strokes, note: 'pen: false — the ink is fully drawn, with no pen and no animation.' };
})();`.trim();
  }

  // ===========================================================================
  // SPRITE SHEETS
  // ===========================================================================

  generateSpriteSheet(input: SpriteSheetInput): string {
    // spriteSystem is _defineLazyHeavy: undefined until ensureHeavyModules()
    // lands, so the bare guard reported "not available" on a fresh session for
    // a studio that has it. Same bug as app.exportEngine in 1.6.9.
    const guard = `if (!app.spriteSystem && typeof app.ensureHeavyModules === 'function') { try { await app.ensureHeavyModules(); } catch (_) {} }
if (!app.spriteSystem) return { error: 'SpriteSheetSystem not available' };`;
    switch (input.action) {
      case 'generate': {
        const opts: Record<string, unknown> = {};
        if (input.poses) opts.poses = input.poses;
        if (input.transition) opts.transition = input.transition;
        if (input.bakedAnimation) opts.bakedAnimation = input.bakedAnimation;
        if (input.animations) opts.animations = input.animations;
        if (input.padding !== undefined) opts.padding = input.padding;
        if (input.name) opts.name = input.name;
        return `
// Generate sprite sheet from skeleton
(async function() {
  ${guard}
  const sheet = await app.generateSpriteSheet(${JSON.stringify(input.skeletonId || '')}, ${JSON.stringify(opts)});
  return { success: true, action: 'generate', spriteSheetId: sheet.id, name: sheet.name, width: sheet.atlasWidth, height: sheet.atlasHeight, frameCount: sheet.frames?.size ?? sheet.frames?.length ?? 0 };
})();`.trim();
      }
      case 'play': {
        const opts: Record<string, unknown> = {};
        if (input.x !== undefined) opts.x = input.x;
        if (input.y !== undefined) opts.y = input.y;
        if (input.animation) opts.animation = input.animation;
        if (input.fps !== undefined) opts.fps = input.fps;
        if (input.scale !== undefined) opts.scale = input.scale;
        return `
// Play sprite sheet animation
(async function() {
  ${guard}
  const player = await app.playSpriteSheet(${JSON.stringify(input.spriteSheetId || '')}, ${JSON.stringify(opts)});
  return { success: true, action: 'play', playerId: player.id };
})();`.trim();
      }
      case 'export':
        return `
// Export sprite sheet
(async function() {
  ${guard}
  const result = await app.exportSpriteSheet(${JSON.stringify(input.spriteSheetId || '')}, { format: ${jsLiteral(input.format || 'png')}, download: true, includeMetadata: true });
  return { success: true, action: 'export', format: ${jsLiteral(input.format || 'png')} };
})();`.trim();
      default:
        return `(function() { return { error: 'Unknown sprite sheet action: ${(input as any).action}' }; })();`;
    }
  }

  // ===========================================================================
  // INTERACTION
  // ===========================================================================

  generateInteraction(input: InteractionInput): string {
    const guard = `if (!app.interactionSystem) return { error: 'InteractionSystem not available' };`;
    switch (input.action) {
      case 'add_behavior': {
        const itemIdStr = JSON.stringify(input.itemId || '');
        const params = JSON.stringify(input.params || {});
        return `
// Add behavior to item
(function() {
  ${guard}
  const entry = app.itemRegistry.get(${itemIdStr});
  if (!entry || !entry.item) return { error: 'Item not found: ' + ${itemIdStr} };
  const behaviorId = app.interactionSystem.addContinuousBehavior(entry.item, ${jsLiteral(input.behaviorType)}, ${params});
  return { success: true, action: 'add_behavior', itemId: ${itemIdStr}, behaviorType: ${jsLiteral(input.behaviorType)}, behaviorId };
})();`.trim();
      }
      case 'remove_behavior': {
        const itemIdStr = JSON.stringify(input.itemId || '');
        const behaviorIdStr = JSON.stringify(input.behaviorId || '');
        return `
// Remove behavior from item
(function() {
  ${guard}
  const entry = app.itemRegistry.get(${itemIdStr});
  if (!entry || !entry.item) return { error: 'Item not found: ' + ${itemIdStr} };
  // The engine's remove returns nothing, and this used to echo its inputs, so
  // a wrong behaviorId still "succeeded" (gate run 2). Count what went.
  const __list = function () { const m = app.interactionSystem.continuousBehaviors; const l = m && m.get ? m.get(${itemIdStr}) : null; return (l || []).map(function (b) { return b.id; }); };
  const __before = __list();
  const __bid = ${behaviorIdStr};
  if (__bid && __before.indexOf(__bid) === -1) {
    return { success: false, error: 'no behavior ' + JSON.stringify(__bid) + ' on ' + ${itemIdStr} + (__before.length ? '; it has: ' + __before.join(', ') : '; it has none') + '. Use the behaviorId add_behavior returned, or omit it to remove all.' };
  }
  if (__bid) app.interactionSystem.removeContinuousBehavior(entry.item, __bid);
  else {
    // "Remove all" means the behaviors a caller ADDED. The engine's own
    // selectable / draggable go too with a bare remove, which left the item
    // impossible to select or drag (gate run 3, N4).
    const __sys = ['selectable', 'draggable'];
    const __m = app.interactionSystem.continuousBehaviors;
    ((__m && __m.get ? __m.get(${itemIdStr}) : null) || []).slice()
      .filter(function (b) { return __sys.indexOf(b.type) === -1; })
      .forEach(function (b) { app.interactionSystem.removeContinuousBehavior(entry.item, b.id); });
  }
  const __after = __list();
  const removed = __before.filter(function (id) { return __after.indexOf(id) === -1; });
  return { success: removed.length > 0, action: 'remove_behavior', itemId: ${itemIdStr}, removed: removed, remaining: __after, ...(removed.length ? {} : { error: 'nothing was removed: the item has no behaviors added to it (the built-in selectable / draggable are kept)' }) };
})();`.trim();
      }
      case 'trigger_action': {
        // The engine's handlers read params.items (ids) for show / hide /
        // animate / stopAnimation, and params.points for incrementScore. The
        // tool documented neither, so { itemId } hid nothing and { amount: 5 }
        // scored 1 (gate D13, 1.6.19). The natural names are accepted too.
        const raw = { ...((input.params || {}) as Record<string, unknown>) };
        if (raw.items === undefined) {
          const one = raw.itemId ?? raw.targetItemId;
          const many = raw.itemIds;
          if (Array.isArray(many)) raw.items = many; else if (typeof one === 'string') raw.items = [one];
        }
        if (input.actionType === 'incrementScore' && raw.points === undefined && typeof raw.amount === 'number') raw.points = raw.amount;
        const params = JSON.stringify(raw);
        return `
// Trigger interaction action
(function() {
  ${guard}
  app.interactionSystem.executeAction(${jsLiteral(input.actionType)}, ${params});
  return { success: true, action: 'trigger_action', actionType: ${jsLiteral(input.actionType)} };
})();`.trim();
      }
      case 'get_state':
        return `
// Get interaction state
(function() {
  ${guard}
  const state = app.interactionSystem.getState ? app.interactionSystem.getState() : {};
  return { success: true, action: 'get_state', ...state };
})();`.trim();
      default:
        return `(function() { return { error: 'Unknown interaction action: ${(input as any).action}' }; })();`;
    }
  }

  // ===========================================================================
  // WIDGET EXPORT
  // ===========================================================================

  generateExportWidget(input: ExportWidgetInput): string {
    const opts: Record<string, unknown> = {};
    if (input.download !== undefined) opts.download = input.download;
    if (input.filename) opts.filename = input.filename;
    if (input.includeInteractions !== undefined) opts.includeInteractions = input.includeInteractions;
    if (input.minify !== undefined) opts.minify = input.minify;
    return `
// Export widget (pp:PinePaper ontology JSON)
(async function() {
  if (!app.exportEngine || !app.exportEngine.exportWidget) return { error: 'Widget export not available' };
  const result = await app.exportEngine.exportWidget(${JSON.stringify(opts)});
  if (!result || typeof result.json !== 'string' || result.json.length === 0) {
    return { success: false, step: 'export', error: 'export failed at the export step: exportWidget returned no scene JSON' + (result && result.error ? ' (' + result.error + ')' : '') };
  }
  // THE EMBED BOX WAS ALWAYS 16:9, AND IT IS NOT SELF-CONTAINED (round 9 GG,
  // 8.32). The engine writes aspect-ratio: 16/9 and max-width: 800px whatever
  // the scene, so a 300x250 ad sat letterboxed in a wide box. The box is sized
  // from the canvas here. The embed also loads PineWidget.js from
  // pinepaper.studio and fetches the scene JSON at runtime — said, with the
  // zero-dependency alternative.
  const cs = (typeof app.getCanvasSize === 'function' && app.getCanvasSize()) || app.canvasSize || null;
  let embedCode = String(result.embedCode || '');
  if (cs && cs.width > 0 && cs.height > 0) {
    // RegExp from strings with no backslashes — a template literal eats them.
    embedCode = embedCode
      .replace(new RegExp('aspect-ratio:[ ]*[0-9.]+[ ]*/[ ]*[0-9.]+'), 'aspect-ratio: ' + cs.width + '/' + cs.height)
      .replace(new RegExp('max-width:[ ]*[0-9.]+px'), 'max-width: ' + cs.width + 'px');
  }
  const deps = [];
  const scriptSrc = /<script[^>]+src="([^"]+)"/.exec(embedCode);
  if (scriptSrc) deps.push({ kind: 'script', url: scriptSrc[1] });
  if (result.filename) deps.push({ kind: 'scene-json', url: result.filename, note: 'fetched at runtime — host it beside the page' });
  return { success: true, json: result.json, filename: result.filename, embedCode: embedCode, metadata: result.data?.metadata,
    size: cs ? { width: cs.width, height: cs.height } : null,
    dependencies: deps,
    note: 'this embed needs the files in dependencies at runtime. For a single self-contained file with no network calls (ads, email-safe hosting), use pinepaper_export_widget_html.' };
})();`.trim();
  }

  generateExportWidgetHtml(input: ExportWidgetHtmlInput): string {
    const opts: Record<string, unknown> = {};
    if (input.title) opts.title = input.title;
    if (input.download !== undefined) opts.download = input.download;
    return `
// Export widget as self-contained HTML
(async function() {
  if (!app.exportEngine || !app.exportEngine.exportWidgetHTML) return { error: 'Widget HTML export not available' };
  const result = await app.exportEngine.exportWidgetHTML(${JSON.stringify(opts)});
  if (!result || typeof result.html !== 'string' || result.html.length === 0) {
    return { success: false, step: 'export', error: 'export failed at the export step: exportWidgetHTML returned no page' + (result && result.error ? ' (' + result.error + ')' : '') };
  }
  ${input.lang || input.dir || input.alt ? `// lang / dir / alt on the engine's page (it writes <html lang="en"> and no
  // text alternative). Applied as string edits on the one <html> tag and the
  // first <canvas>; the result says which landed.
  const __esc = function(v) { return String(v).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;'); };
  let __html = String(result.html || '');
  const __applied = [];
  ${input.lang || input.dir ? `__html = __html.replace(/<html\\b[^>]*>/i, function() { __applied.push('html'); return '<html lang="' + __esc(${jsLiteral(input.lang ?? 'en')}) + '"' + ${jsLiteral(input.dir ? ` dir="${input.dir}"` : '')} + '>'; });` : ''}
  ${input.alt ? `// The engine's widget draws its canvas from script, so there is no <canvas>
  // tag to label (prod retest): its accessible name is div#w's aria-label,
  // mirrored in the screen-reader text #w-desc. Both carry the alt; a literal
  // <canvas> is labelled too when a page has one. RegExp from strings, so no
  // backslash escapes pass through this template.
  const __alt = __esc(${JSON.stringify(input.alt)});
  __html = __html.replace(new RegExp('<div id="w"([^>]*?)aria-label="[^"]*"', 'i'), function(m, mid) { __applied.push('widget-label'); return '<div id="w"' + mid + 'aria-label="' + __alt + '"'; });
  __html = __html.replace(new RegExp('(<div[^>]*id="w-desc"[^>]*>)[^<]*(</div>)', 'i'), function(m, open, close) { __applied.push('widget-desc'); return open + __alt + close; });
  __html = __html.replace(new RegExp('<canvas(?=[\\\\s>])', 'i'), function(m) { __applied.push('canvas'); return m + ' role="img" aria-label="' + __alt + '"'; });
  __html = __html.replace(/<head>/i, function(m) { __applied.push('meta'); return m + '<meta name="description" content="' + __esc(${JSON.stringify(input.alt)}) + '">'; });` : ''}
  result.html = __html;
  result.a11y = __applied;` : ''}
  return { success: true, html: result.html,${input.lang || input.dir || input.alt ? ' a11y: result.a11y,' : ''} estimatedSize: result.estimatedSize, analysis: { itemTypes: [...result.analysis.itemTypes], relationTypes: [...result.analysis.relationTypes], hasSimpleAnimations: result.analysis.hasSimpleAnimations, hasKeyframeAnimations: result.analysis.hasKeyframeAnimations, hasMasks: result.analysis.hasMasks } };
})();`.trim();
  }
  // ===========================================================================
  // DATA VISUALIZATION (CHARTS)
  // ===========================================================================

  generateChart(input: CreateChartInput): string {
    const guard = `if (!app.chartSystem) return { error: 'ChartSystem not available' };`;
    switch (input.action) {
      case 'create': {
        if (!input.chartType) return `(function() { return { error: 'chartType is required for create' }; })();`;
        if (!input.data) return `(function() { return { error: 'data is required for create' }; })();`;
        const fields = resolveChartFields(input.chartType, input.data, input.options || {});
        if ('error' in fields) return `(function() { return { success: false, error: ${jsLiteral(fields.error)} }; })();`;
        const dataStr = JSON.stringify(input.data);
        const optsStr = JSON.stringify(fields.options);
        return `
// Create chart
(function() {
  ${guard}
  const group = app.createChart(${JSON.stringify(input.chartType)}, ${dataStr}, ${optsStr});
  if (!group) return { error: 'Failed to create chart' };
  const chartId = app.chartSystem.getLastChartId();
  return { success: true, action: 'create', chartType: ${JSON.stringify(input.chartType)}, chartId, dataPoints: ${input.data.length}${fields.inferred ? `, fields: ${JSON.stringify(fields.inferred)}` : ''} };
})();`.trim();
      }
      case 'update': {
        if (!input.chartId) return `(function() { return { error: 'chartId is required for update' }; })();`;
        const chartIdStr = JSON.stringify(input.chartId);
        const dataStr = JSON.stringify(input.data || []);
        const optsStr = JSON.stringify(input.options || {});
        return `
// Update chart data
(function() {
  ${guard}
  const chart = app.chartSystem.getChart(${chartIdStr});
  if (!chart) return { error: 'Chart not found: ' + ${chartIdStr} };
  app.chartSystem.update(${chartIdStr}, ${dataStr}, ${optsStr});
  return { success: true, action: 'update', chartId: ${chartIdStr} };
})();`.trim();
      }
      case 'reconfigure': {
        if (!input.chartId) return `(function() { return { error: 'chartId is required for reconfigure' }; })();`;
        const chartIdStr = JSON.stringify(input.chartId);
        const optsStr = JSON.stringify(input.options || {});
        return `
// Reconfigure chart styling
(function() {
  ${guard}
  const chart = app.chartSystem.getChart(${chartIdStr});
  if (!chart) return { error: 'Chart not found: ' + ${chartIdStr} };
  app.chartSystem.reconfigure(${chartIdStr}, ${optsStr});
  return { success: true, action: 'reconfigure', chartId: ${chartIdStr} };
})();`.trim();
      }
      case 'remove': {
        if (!input.chartId) return `(function() { return { error: 'chartId is required for remove' }; })();`;
        const chartIdStr = JSON.stringify(input.chartId);
        return `
// Remove chart
(function() {
  ${guard}
  app.chartSystem.remove(${chartIdStr});
  return { success: true, action: 'remove', chartId: ${chartIdStr} };
})();`.trim();
      }
      default:
        return `(function() { return { error: 'Unknown chart action: ${(input as any).action}' }; })();`;
    }
  }

  // ===========================================================================
  // MAGIC SYSTEM
  // ===========================================================================

  generateMagic(input: MagicInput): string {
    const guard = `if (!app.magicSystem) return { error: 'MagicSystem not available' };`;
    switch (input.action) {
      case 'animate': {
        const opts: Record<string, unknown> = {};
        if (input.mood) opts.energy = input.mood;
        if (input.selectionOnly !== undefined) opts.selectionOnly = input.selectionOnly;
        return `
// Magic auto-animate
(async function() {
  ${guard}
  const result = await app.magicSystem.autoAnimate(${JSON.stringify(opts)});
  return { success: true, action: 'animate', itemsAnimated: result.count, mood: result.energy, type: result.type };
})();`.trim();
      }
      case 'remix': {
        const opts: Record<string, unknown> = {};
        if (input.selectionOnly !== undefined) opts.selectionOnly = input.selectionOnly;
        return `
// Magic style remix
(async function() {
  ${guard}
  const result = await app.magicSystem.remixStyle(${JSON.stringify(opts)});
  return { success: true, action: 'remix', itemsRemixed: result.count, palette: result.palette };
})();`.trim();
      }
      default:
        return `(function() { return { error: 'Unknown magic action: ${(input as any).action}' }; })();`;
    }
  }

  // ===========================================================================
  // PHYSICS (RIGID BODY SIMULATION)
  // ===========================================================================

  generatePhysics(input: PhysicsInput): string {
    const guard = `if (!app.physicsWorld) return { error: 'PhysicsWorld not available' };`;
    switch (input.action) {
      case 'init': {
        const gravity = JSON.stringify(input.gravity || { x: 0, y: 980 });
        return `
// Initialize physics world
(function() {
  ${guard}
  app.physicsWorld.init({ gravity: ${gravity} });
  return { success: true, action: 'init', gravity: ${gravity} };
})();`.trim();
      }
      case 'add_body': {
        if (!input.itemId) return `(function() { return { error: 'itemId is required for add_body' }; })();`;
        const itemIdStr = JSON.stringify(input.itemId);
        const config: Record<string, unknown> = {};
        if (input.bodyType) config.type = input.bodyType;
        if (input.mass !== undefined) config.mass = input.mass;
        if (input.friction !== undefined) config.friction = input.friction;
        if (input.restitution !== undefined) config.restitution = input.restitution;
        if (input.fixedRotation !== undefined) config.fixedRotation = input.fixedRotation;
        if (input.shape) config.shape = input.shape;
        return `
// Add physics body
(function() {
  ${guard}
  const entry = (app.getItemById && app.getItemById(${itemIdStr})) || (app.itemRegistry && (app.itemRegistry.getItem ? app.itemRegistry.getItem(${itemIdStr}) : app.itemRegistry.get(${itemIdStr})));
  const it = entry && (entry.item || entry);
  if (!it) return { error: 'Item not found: ' + ${itemIdStr} };
  const ok = app.physicsWorld.addBody(${itemIdStr}, ${JSON.stringify(config)});
  return { success: ok, action: 'add_body', itemId: ${itemIdStr}, bodyType: ${JSON.stringify(input.bodyType || 'dynamic')} };
})();`.trim();
      }
      case 'remove_body': {
        if (!input.itemId) return `(function() { return { error: 'itemId is required for remove_body' }; })();`;
        const itemIdStr = JSON.stringify(input.itemId);
        return `
// Remove physics body
(function() {
  ${guard}
  app.physicsWorld.removeBody(${itemIdStr});
  return { success: true, action: 'remove_body', itemId: ${itemIdStr} };
})();`.trim();
      }
      case 'apply_force': {
        if (!input.itemId) return `(function() { return { error: 'itemId is required for apply_force' }; })();`;
        if (!input.force) return `(function() { return { error: 'force is required for apply_force' }; })();`;
        const itemIdStr = JSON.stringify(input.itemId);
        return `
// Apply continuous force
(function() {
  ${guard}
  app.physicsWorld.applyForce(${itemIdStr}, ${JSON.stringify(input.force)});
  return { success: true, action: 'apply_force', itemId: ${itemIdStr}, force: ${JSON.stringify(input.force)} };
})();`.trim();
      }
      case 'apply_impulse': {
        if (!input.itemId) return `(function() { return { error: 'itemId is required for apply_impulse' }; })();`;
        if (!input.impulse) return `(function() { return { error: 'impulse is required for apply_impulse' }; })();`;
        const itemIdStr = JSON.stringify(input.itemId);
        return `
// Apply instant impulse
(function() {
  ${guard}
  app.physicsWorld.applyImpulse(${itemIdStr}, ${JSON.stringify(input.impulse)});
  return { success: true, action: 'apply_impulse', itemId: ${itemIdStr}, impulse: ${JSON.stringify(input.impulse)} };
})();`.trim();
      }
      case 'set_velocity': {
        if (!input.itemId) return `(function() { return { error: 'itemId is required for set_velocity' }; })();`;
        if (!input.velocity) return `(function() { return { error: 'velocity is required for set_velocity' }; })();`;
        const itemIdStr = JSON.stringify(input.itemId);
        return `
// Set body velocity
(function() {
  ${guard}
  app.physicsWorld.setVelocity(${itemIdStr}, ${JSON.stringify(input.velocity)});
  return { success: true, action: 'set_velocity', itemId: ${itemIdStr}, velocity: ${JSON.stringify(input.velocity)} };
})();`.trim();
      }
      case 'get_state': {
        if (!input.itemId) return `(function() { return { error: 'itemId is required for get_state' }; })();`;
        const itemIdStr = JSON.stringify(input.itemId);
        return `
// Get physics body state
(function() {
  ${guard}
  const state = app.physicsWorld.getBodyState(${itemIdStr});
  if (!state) return { error: 'No physics body for item: ' + ${itemIdStr} };
  return { success: true, action: 'get_state', itemId: ${itemIdStr}, ...state };
})();`.trim();
      }
      case 'create_ground': {
        const y = input.y !== undefined ? input.y : 500;
        const w = input.width !== undefined ? input.width : 2000;
        return `
// Create ground plane
(function() {
  ${guard}
  const groundId = app.physicsWorld.createGround(${y}, ${w});
  return { success: true, action: 'create_ground', groundId, y: ${y}, width: ${w} };
})();`.trim();
      }
      case 'create_joint': {
        if (!input.itemId) return `(function() { return { error: 'itemId is required for create_joint' }; })();`;
        if (!input.targetItemId) return `(function() { return { error: 'targetItemId is required for create_joint' }; })();`;
        if (!input.jointType) return `(function() { return { error: 'jointType is required for create_joint' }; })();`;
        const itemIdStr = JSON.stringify(input.itemId);
        const targetStr = JSON.stringify(input.targetItemId);
        const params = JSON.stringify({ type: input.jointType, ...(input.jointParams || {}) });
        return `
// Create physics joint
(function() {
  ${guard}
  const joint = app.physicsWorld.createJoint(${itemIdStr}, ${targetStr}, ${params});
  if (!joint) return { error: 'Failed to create joint between ' + ${itemIdStr} + ' and ' + ${targetStr} };
  return { success: true, action: 'create_joint', itemId: ${itemIdStr}, targetItemId: ${targetStr}, jointType: ${JSON.stringify(input.jointType)} };
})();`.trim();
      }
      default:
        return `(function() { return { error: 'Unknown physics action: ${(input as any).action}' }; })();`;
    }
  }

  // ===========================================================================
  // MEASUREMENT SYSTEM
  // ===========================================================================

  generateMeasurement(input: MeasurementInput): string {
    const guard = `if (!app.measurementSystem) return { error: 'MeasurementSystem not available' };`;
    switch (input.action) {
      case 'set_rulers': {
        const enabled = input.enabled !== false;
        return `
// Toggle rulers
(function() {
  ${guard}
  // showRulers()/hideRulers(), not a boolean setter — setRulersVisible never existed.
  app.measurementSystem[${enabled} ? 'showRulers' : 'hideRulers']();
  return { success: true, action: 'set_rulers', enabled: ${enabled} };
})();`.trim();
      }
      case 'set_grid': {
        const enabled = input.enabled !== false;
        return `
// Toggle grid
(function() {
  ${guard}
  // setUnitGridEnabled shows/hides the grid AND records the setting that
  // set_snap depends on; showGrid() alone left snapping inert (1.6.19 gate).
  if (typeof app.setUnitGridEnabled === 'function') app.setUnitGridEnabled(${enabled});
  else app.measurementSystem[${enabled} ? 'showGrid' : 'hideGrid']();
  return { success: true, action: 'set_grid', enabled: ${enabled} };
})();`.trim();
      }
      // No measurementSystem guard — reads from itemRegistry directly
      case 'get_dimensions': {
        if (!input.itemId) return `(function() { return { error: 'itemId is required for get_dimensions' }; })();`;
        const itemIdStr = JSON.stringify(input.itemId);
        return `
// Get item dimensions
(function() {
  const entry = app.itemRegistry.get(${itemIdStr});
  if (!entry || !entry.item) return { error: 'Item not found: ' + ${itemIdStr} };
  const b = entry.item.bounds;
  return { success: true, action: 'get_dimensions', itemId: ${itemIdStr}, x: b.x, y: b.y, width: b.width, height: b.height, rotation: typeof app.authoredRotation === 'function' ? app.authoredRotation(entry.item) : ((entry.item.data?._bakedRotation || 0) + (entry.item.rotation || 0)) };
})();`.trim();
      }
      case 'set_snap': {
        // The engine has setSnapToUnitEnabled now; this refused, saying it had
        // never existed (1.6.19 gate). It is an EDITOR setting: it snaps a
        // drag or resize to the unit grid's ticks, and does nothing while that
        // grid is off. Tool-placed items are not snapped, and the result says so.
        return `
// Snap to unit grid (drag / resize in the studio)
(function() {
  if (typeof app.setSnapToUnitEnabled !== 'function') { return { success: false, action: 'set_snap', error: 'this studio has no snap-to-unit setting; update FxTool' }; }
  const enabled = app.setSnapToUnitEnabled(${input.enabled !== false});
  const gridOn = typeof app.getUnitGridEnabled === 'function' ? app.getUnitGridEnabled() : null;
  return { success: true, action: 'set_snap', enabled: enabled, unitGrid: gridOn,
    note: 'snaps dragging and resizing in the studio to the unit grid' + (gridOn === false ? ', which is OFF, so nothing snaps until it is on (set_grid)' : '') + '. Items placed by tools are not snapped: give them grid multiples.' };
})();`.trim();
      }
      default:
        return `(function() { return { error: 'Unknown measurement action: ${(input as any).action}' }; })();`;
    }
  }

  /**
   * Z-order: select the item, then call the matching app stacking method
   * (bringToFront / sendToBack / bringForward / sendBackward).
   */
  generateArrange(input: ArrangeInput): string {
    // @engine-methods bringToFront sendToBack bringForward sendBackward
    const method = {
      front: 'bringToFront',
      back: 'sendToBack',
      forward: 'bringForward',
      backward: 'sendBackward',
    }[input.action];
    const id = JSON.stringify(input.itemId);
    return `
// Arrange ${oneLine(input.itemId)} → ${oneLine(input.action)}
(function() {
  const item = app.getItemById(${id});
  if (!item) return { success: false, error: 'Item not found: ' + ${id} };
  if (typeof app.${method} !== 'function') return { success: false, error: 'app.${method} unavailable — update FxTool' };
  app.select(${id});
  app.${method}();
  return { success: true, itemId: ${id}, action: ${jsLiteral(input.action)} };
})();`.trim();
  }

  /**
   * On-device object detection (FxTool ImageWorkflow). Finds objects in an image;
   * with asNodes promotes each detection to a typed, image-anchored design node
   * (pp:Detected*) instead of a labeled box. Async (runs an on-device ML model).
   */
  // THE MODEL CANNOT BE DOWNLOADED, AND THE ERROR SAID ONLY "Failed to fetch".
  //
  // Detection runs transformers.js in the page, which pulls the model weights
  // from huggingface.co. pinepaper.studio's connect-src lists neither that host
  // nor its CDN (checked against the served header), so the download is refused
  // for every page on production — an agent read "Failed to fetch
  // (huggingface.co)" and could not tell whether to retry, pass another image,
  // or give up. It is a deployment fix (allow the host, or serve the weights
  // from the studio's own origin), and the error now says so.
  private static readonly MODEL_FETCH_HINT = `function(msg) {
    if (/fail(ed)? to fetch|networkerror|load failed/i.test(msg) && /huggingface|hf\\.co/i.test(msg)) {
      return 'the detection model could not be downloaded: the page could not fetch its weights from huggingface.co. '
        + 'The studio has to allow that host in its content-security policy, or serve the weights itself — no argument to this call works around it, and retrying will not help. '
        + 'Other image tools are unaffected. (' + msg + ')';
    }
    return msg;
  }`;

  generateDetectObjects(input: DetectObjectsInput): string {
    const args = JSON.stringify({
      ...(input.itemId !== undefined ? { itemId: input.itemId } : {}),
      ...(input.threshold !== undefined ? { threshold: input.threshold } : {}),
      ...(input.asNodes !== undefined ? { asNodes: input.asNodes } : {}),
      ...(input.queries !== undefined ? { queries: input.queries } : {}),
    });
    return `
// Detect objects${oneLine(input.queries !== undefined ? ' (open-vocabulary / OWL-ViT)' : '')}${oneLine(input.asNodes ? ' (asNodes — relational compositing)' : '')}
(async function() {
  if (typeof app.detectObjects !== 'function') {
    return { success: false, error: 'app.detectObjects unavailable — update FxTool to a build that exposes on-device object detection on app' };
  }
  try {
    const res = await app.detectObjects(${args});
    const out = Object.assign({ success: !!(res && res.ok) }, res || {});
    if (!out.success && typeof out.error === 'string') out.error = (${PinePaperCodeGenerator.MODEL_FETCH_HINT})(out.error);
    return out;
  } catch (e) { return { success: false, error: (${PinePaperCodeGenerator.MODEL_FETCH_HINT})(String((e && e.message) || e)) }; }
})();`.trim();
  }

  /**
   * Extract the best-matching detected region from an image as a NEW item (FxTool
   * ImageWorkflow.extractObject). Async (runs detection first).
   */
  /**
   * pinepaper_styled_scene (FxTool K2). app.styledScene answers {ok:false,
   * error} rather than rejecting, so the verdict is read, not assumed. The
   * result carries the duration to export for: the scene item lives that long,
   * and an export left at its own default would cut it short or pad it.
   */
  generateStyledScene(input: StyledSceneInput): string {
    const opts = {
      ...(input.style !== undefined ? { style: input.style } : {}),
      ...(input.duration !== undefined ? { duration: input.duration } : {}),
      ...(input.id !== undefined ? { id: input.id } : {}),
    };
    return `
// Styled scene${input.style ? ` (${oneLine(input.style.replace(/[\r\n]/g, ' '))})` : ''}
(async function() {
  if (typeof app.styledScene !== 'function') { return { success: false, error: 'app.styledScene unavailable — update FxTool' }; }
  const r = await app.styledScene(${JSON.stringify(input.spec ?? {})}, ${JSON.stringify(opts)});
  if (!r || r.ok === false) { return { success: false, error: (r && r.error) || 'the styled scene was refused' }; }
  const notes = ['export for ' + r.duration + ' s (agent_export duration: ' + r.duration + '): the scene runs that long'];
  if (r.style === 'dither' || r.style === 'ascii') notes.push(r.style + ' needs a Chrome renderer (WebKit ignores the canvas filter it uses)');
  notes.push('the scene redraws every exported frame; after a page reload it is a still until styled_scene is called again');
  return { success: true, itemId: r.id, style: r.style, width: r.width, height: r.height, duration: r.duration, firstFrameMs: r.firstFrameMs, notes: notes };
})();`.trim();
  }

  generateExtractObject(input: ExtractObjectInput): string {
    const args = JSON.stringify({
      ...(input.label !== undefined ? { label: input.label } : {}),
      ...(input.itemId !== undefined ? { itemId: input.itemId } : {}),
      ...(input.x !== undefined ? { x: input.x } : {}),
      ...(input.y !== undefined ? { y: input.y } : {}),
      ...(input.threshold !== undefined ? { threshold: input.threshold } : {}),
    });
    return `
// Extract object${input.label ? ` ${jsLiteral(input.label)}` : ''} from the image
(async function() {
  if (typeof app.extractObject !== 'function') {
    return { success: false, error: 'app.extractObject unavailable — update FxTool to a build that exposes on-device object detection on app' };
  }
  try {
    const res = await app.extractObject(${args});
    // A numeric itemId is Paper's own id: the engine's register fallback did
    // not take, so the new item was unaddressable and uncounted (gate run 2:
    // itemId 226, itemsCreated 0). Register it here and hand back that id.
    if (res && res.ok && typeof res.itemId === 'number' && typeof paper !== 'undefined' && paper.project) {
      const __n = res.itemId;
      const __it = paper.project.getItem({ match: function (i) { return i.id === __n; } });
      const __rid = __it && app.itemRegistry && app.itemRegistry.register ? app.itemRegistry.register(__it, 'image', { source: 'extract' }, 'import') : null;
      if (typeof __rid === 'string') res.itemId = __rid;
      else return { success: false, error: 'the object was extracted but could not be registered, so it has no usable id (Paper id ' + __n + ')' };
    }
    const out = Object.assign({ success: !!(res && res.ok) }, res || {});
    if (!out.success && typeof out.error === 'string') out.error = (${PinePaperCodeGenerator.MODEL_FETCH_HINT})(out.error);
    return out;
  } catch (e) { return { success: false, error: (${PinePaperCodeGenerator.MODEL_FETCH_HINT})(String((e && e.message) || e)) }; }
})();`.trim();
  }

  /**
   * Camera director (FxTool DirectorCompiler): compile a shot list into ONE
   * camera_animates walkthrough. 'auto' derives a shot per item; 'shots' applies
   * an explicit list. WYSIWYG between editor and any export size (one camera).
   */
  generateCameraDirector(input: CameraDirectorInput): string {
    if (input.action === 'shots') {
      const shotsJson = JSON.stringify(input.shots ?? []);
      const opts = JSON.stringify({ loop: !!input.loop });
      return `
// Camera director — apply explicit shot list
(function() {
  if (typeof app.applyDirectorShots !== 'function') {
    return { success: false, error: 'app.applyDirectorShots unavailable — update FxTool to a build with the camera director' };
  }
  const shots = ${shotsJson};
  const ok = app.applyDirectorShots(shots, ${opts});
  return { success: !!ok, mode: 'shots', shotCount: shots.length, loop: ${!!input.loop} };
})();`.trim();
    }
    const opts = JSON.stringify({
      ...(input.order !== undefined ? { order: input.order } : {}),
      ...(input.hold !== undefined ? { hold: input.hold } : {}),
      ...(input.establishing !== undefined ? { establishing: input.establishing } : {}),
      loop: !!input.loop,
    });
    return `
// Camera director — auto-direct a walkthrough of the scene
(function() {
  if (typeof app.autoDirectStory !== 'function') {
    return { success: false, error: 'app.autoDirectStory unavailable — update FxTool to a build with the camera director' };
  }
  const shots = app.autoDirectStory(${opts});
  if (!shots) return { success: false, mode: 'auto', error: 'No items to direct — add content first' };
  return { success: true, mode: 'auto', shotCount: shots.length, shots: shots };
})();`.trim();
  }

  /**
   * Inner JS that groups resolved item ids into ONE draggable entity via the
   * GroupManager (createGroup → addItemsToGroup). idsArrayExpr is a JS expression
   * evaluating to an array of id strings; nameExpr is a JS string expression or 'undefined'.
   * Shared by the standalone pinepaper_group tool and the batch "group" operation.
   */
  private groupCodeBody(idsArrayExpr: string, nameExpr: string): string {
    return `
  if (!app.groupManager) return { success: false, error: 'GroupManager not available — update FxTool' };
  const ids = (${idsArrayExpr}).filter(function(x) { return x != null; });
  const items = ids.map(function(id) { return app.getItemById(id); }).filter(Boolean);
  if (!items.length) return { success: false, error: 'No valid items to group (check the ids / $N refs)' };
  const group = app.groupManager.createGroup(${nameExpr});
  if (!group) return { success: false, error: 'Failed to create group' };
  app.groupManager.addItemsToGroup(items, group);
  if (app.historyManager) app.historyManager.saveState();
  const groupId = (group.data && (group.data.registryId || group.data.groupId)) || null;
  // itemId too (round 8 BB, 1.70): every other create answers itemId, and a
  // group is an item every other tool addresses by that id. In a batch it
  // claims the next $N slot, as a create does (O2).
  return { success: true, groupId: groupId, itemId: groupId, groupName: group.data && group.data.groupName, itemCount: items.length };`;
  }

  /**
   * Group a set of items into one draggable entity, or ungroup one back into loose
   * items. Grouping is non-destructive — ungroup restores the individual items.
   */
  generateGroup(input: GroupInput): string {
    if (input.action === 'break_apart') {
      const idExpr = JSON.stringify(input.itemId || '');
      return `
// Break apart ${oneLine(input.itemId || '')} into movable parts
(function() {
  if (typeof app.breakApart !== 'function') return { success: false, error: 'app.breakApart unavailable — update FxTool to a build with SVG/group segmentation' };
  const target = app.getItemById(${idExpr});
  if (!target) return { success: false, error: 'Item not found: ' + ${idExpr} };
  const result = app.breakApart(target);
  if (!result || !result.parts || !result.parts.length) return { success: false, error: 'Nothing to break apart (no sub-parts found)' };
  const partIds = result.parts.map(function(p) { return p && p.data && (p.data.registryId || p.data.id); }).filter(Boolean);
  const groupId = (result.group && result.group.data && (result.group.data.registryId || result.group.data.groupId)) || null;
  return { success: true, action: 'break_apart', groupId: groupId, itemId: groupId, partIds: partIds, partCount: partIds.length };
})();`.trim();
    }
    if (input.action === 'ungroup') {
      const idExpr = JSON.stringify(input.groupId || '');
      return `
// Ungroup ${oneLine(input.groupId || '')}
(function() {
  if (!app.groupManager) return { success: false, error: 'GroupManager not available — update FxTool' };
  const gid = ${idExpr};
  const group = app.getItemById(gid) || (app.groupManager.getGroupById ? app.groupManager.getGroupById(gid) : null);
  if (!group) return { success: false, error: 'Group not found: ' + gid };
  // A FOREGROUND GENERATOR'S OUTPUT (a chat thread, a phone frame) is a generator composition, not a user group:
  // the studio releases it into ordinary items through releaseParts (what Ungroup / app.ungroupSelection does).
  // The group manager's ungroup does not know its parts.
  const __gd = group.data || {};
  if ((__gd.generatorParts === true || (__gd.generatorPart && __gd.generatorPart !== 'text')) && app.generatorRegistry && app.generatorRegistry.releaseParts) {
    const r = app.generatorRegistry.releaseParts(group);
    if (!r || !r.ok) return { success: false, error: (r && r.reason) || 'the studio did not release the generator composition' };
    if (app.historyManager) app.historyManager.saveState();
    const ids = (r.items || []).map(function (it) { return it && it.data && (it.data.registryId || it.data.id); }).filter(Boolean);
    return { success: true, ungrouped: true, groupId: gid, generator: true, itemIds: ids, count: ids.length };
  }
  app.groupManager.ungroupAll(group);
  if (app.historyManager) app.historyManager.saveState();
  return { success: true, ungrouped: true, groupId: gid };
})();`.trim();
    }
    const idsArrayExpr = JSON.stringify(input.itemIds ?? []);
    const nameExpr = input.groupName !== undefined ? JSON.stringify(input.groupName) : 'undefined';
    return `
// Group ${oneLine((input.itemIds || []).length)} items${input.groupName ? ` as ${jsLiteral(input.groupName)}` : ''}
(function() {${this.groupCodeBody(idsArrayExpr, nameExpr)}
})();`.trim();
  }

  /**
   * Audit the live scene (or pre-validate a batch of proposed ops) with FxTool's
   * OntologyValidator — structured { ok, diagnostics } feedback instead of console warnings.
   */
  generateValidateScene(input: ValidateSceneInput): string {
    const guard = `const v = app.sceneValidator;
  if (!v) return { success: false, error: 'app.sceneValidator unavailable — update FxTool to a build with the OntologyValidator' };`;
    if (input.ops) {
      const opsJson = JSON.stringify(input.ops);
      return `
// Pre-validate proposed ops against the live scene
(function() {
  ${guard}
  if (typeof v.validateOps !== 'function') return { success: false, error: 'validateOps unavailable in this FxTool build' };
  const r = v.validateOps(${opsJson});
  return { success: true, mode: 'ops', ok: r.ok, diagnosticCount: r.diagnostics.length, diagnostics: r.diagnostics };
})();`.trim();
    }
    return `
// Audit the current scene
(function() {
  ${guard}
  const r = v.validateScene();
  return { success: true, mode: 'scene', ok: r.ok, diagnosticCount: r.diagnostics.length, diagnostics: r.diagnostics };
})();`.trim();
  }

  /**
   * Deterministic headless frame capture (S3): app.captureFramesAt(times, { seed })
   * seeds Math.random once around the sequence and evaluates the scene at each time via
   * sceneAt(t). Returns a cheap per-frame hash by default (token-light) so an agent can
   * verify determinism (re-run → identical hashes) and whether frames actually change.
   */
  /**
   * Measurements for pinepaper_accessibility_check; the verdicts are made on
   * the server (src/utils/a11y.ts). Text: fill, size, weight, and the solid
   * fill of the topmost item under its centre. Flash: mean relative luminance
   * of a 3 x 3 grid per sampled frame, through captureFramesAt (deterministic
   * seek). Pixel work is native reduce / Array.from, not generated loops, so
   * the loop budget does not count it.
   */
  generateAccessibilityCheck(input: AccessibilityCheckInput): string {
    const checks = input.checks ?? ['contrast', 'flash'];
    const fps = input.fps ?? 20;
    const duration = input.duration ?? 5;
    const n = Math.min(1200, Math.max(3, Math.round(duration * fps)));
    return `
// Accessibility measurements (${oneLine(checks.join(', '))})
(async function() {
  const out = { success: true, fps: ${fps}, duration: ${duration} };
  const rgba = function(c) {
    if (!c || c.gradient || typeof c.red !== 'number') return null;
    return { r: Math.round(c.red * 255), g: Math.round(c.green * 255), b: Math.round(c.blue * 255), a: typeof c.alpha === 'number' ? c.alpha : 1 };
  };
  out.page = (app.canvasEl && app.canvasEl.style && app.canvasEl.style.backgroundColor) || null;
${checks.includes('contrast') ? `  // SAMPLED OVER TIME (round 12, 12.9): text is judged where it is on screen.
  // Reading only the current playhead found no visible text in a scene of
  // timed captions and passed with nothing checked. The times: 0, inside each
  // text's lifetime, every keyframe time, and every second of the duration —
  // the playhead is moved, lifetimes applied, and put back.
  const all = (app.itemRegistry && typeof app.itemRegistry.getAll === 'function') ? app.itemRegistry.getAll() : [];
  const snap = function(t) {
    const texts = all.filter(function(e) { return e && e.item && e.item.className === 'PointText' && e.item.visible !== false && e.item.opacity !== 0 && String(e.item.content || '').trim() !== ''; });
    const solids = all.filter(function(e) { return e && e.item && e.item.className !== 'PointText' && e.item.visible !== false && rgba(e.item.fillColor) && e.item.bounds; });
    return texts.map(function(e) {
      const it = e.item, c = it.bounds.center;
      const under = solids.filter(function(s) { return s.item.bounds.contains(c) && typeof s.item.isBelow === 'function' && s.item.isBelow(it); });
      const top = under.reduce(function(best, s) { return (!best || (typeof s.item.isAbove === 'function' && s.item.isAbove(best.item))) ? s : best; }, null);
      const w = String(it.fontWeight || '');
      return { id: e.itemId, t: t, content: String(it.content), fill: rgba(it.fillColor), fontSize: it.fontSize || 0,
        bold: w === 'bold' || Number(w) >= 700, behind: top ? rgba(top.item.fillColor) : null, behindId: top ? top.itemId : undefined };
    });
  };
  const times = [0];
  all.forEach(function(e) {
    const d = (e && e.item && e.item.data) || {};
    if (typeof d.bornAt === 'number') times.push(d.bornAt + Math.min(0.1, (typeof d.ttl === 'number' ? d.ttl : 1) / 2));
    if (Array.isArray(d.keyframes)) d.keyframes.forEach(function(k) { if (k && typeof k.time === 'number') times.push(k.time); });
  });
  Array.from({ length: Math.floor(${duration}) + 1 }, function(_, i) { times.push(i); });
  const uniq = times.filter(function(t, i) { return t >= 0 && t <= ${duration} + 1e-6 && times.indexOf(t) === i; }).sort(function(a, b) { return a - b; }).slice(0, 60);
  const L = globalThis.__ppMcp;
  const at = function(t) {
    if (typeof app.setPlaybackTime === 'function') app.setPlaybackTime(t);
    if (L && L.lifetimeApp === app && typeof L.applyLifetimes === 'function') { try { L.applyLifetimes(t); } catch (_) { /* sampled as is */ } }
    if (typeof paper !== 'undefined' && paper.view && typeof paper.view.update === 'function') paper.view.update();
  };
  const prevT = typeof app.playbackTime === 'number' ? app.playbackTime : 0;
  out.texts = [];
  if (typeof app.setPlaybackTime === 'function') {
    uniq.forEach(function(t) { at(t); out.texts = out.texts.concat(snap(t)); });
    at(prevT);
    out.sampledTimes = uniq.length;
  } else {
    out.texts = snap(prevT);
    out.sampledTimes = 1;
  }
` : ''}${checks.includes('flash') ? `  if (typeof app.captureFramesAt !== 'function') {
    out.flashUnavailable = 'this studio has no deterministic frame capture (app.captureFramesAt), so flashing was not checked.';
  } else {
    const W = 48, H = 27;
    const small = document.createElement('canvas');
    small.width = W; small.height = H;
    const ctx = small.getContext('2d', { willReadFrequently: true });
    const lut = Array.from({ length: 256 }, function(_, v) { const x = v / 255; return x <= 0.04045 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4); });
    const times = Array.from({ length: ${n} }, function(_, i) { return i / ${fps}; });
    // Waits for video per frame where the studio can (12.6).
    const __cap = typeof app.captureFramesAtAsync === 'function' ? app.captureFramesAtAsync.bind(app) : app.captureFramesAt.bind(app);
    out.series = await __cap(times, { capture: function(c) {
      // Transparent canvas shows the page's CSS background, so composite on it.
      ctx.fillStyle = out.page || '#ffffff';
      ctx.fillRect(0, 0, W, H);
      ctx.drawImage(c, 0, 0, W, H);
      const px = ctx.getImageData(0, 0, W, H).data;
      const acc = Array.prototype.reduce.call(px, function(a, v, k) {
        if (k % 4 !== 3) return a;
        const p = (k - 3) / 4, x = p % W, y = (p - x) / W;
        const cell = Math.min(2, Math.floor(y * 3 / H)) * 3 + Math.min(2, Math.floor(x * 3 / W));
        a.sum[cell] += 0.2126 * lut[px[k - 3]] + 0.7152 * lut[px[k - 2]] + 0.0722 * lut[px[k - 1]];
        a.n[cell] += 1;
        return a;
      }, { sum: [0, 0, 0, 0, 0, 0, 0, 0, 0], n: [0, 0, 0, 0, 0, 0, 0, 0, 0] });
      return acc.sum.map(function(s, i) { return acc.n[i] ? s / acc.n[i] : 0; });
    } });
  }
` : ''}  return out;
})();`.trim();
  }

  generateCaptureFrames(input: CaptureFramesInput): string {
    const timesJson = JSON.stringify(input.times ?? []);
    const seed = input.seed !== undefined ? input.seed : 0;
    const includeDataUrls = !!input.includeDataUrls;
    return `
// Deterministic frame capture
(async function() {
  if (typeof app.captureFramesAt !== 'function') {
    return { success: false, error: 'app.captureFramesAt unavailable — update FxTool to a build with the deterministic capture entrypoint' };
  }
  const includeDataUrls = ${includeDataUrls};
  // THE HASH LOOP RAN ONCE PER CHARACTER OF A DATA URL, inside generated code,
  // where every loop site is budgeted at 2,000,000 iterations — so any frame
  // over ~2 MB (three photos, a shader backdrop) died "Loop budget exceeded".
  // app.hashFrame is the same djb2-xor in engine code, outside the budget, so
  // hashes stay comparable with builds that only have the fallback.
  const hashStr = (typeof app.hashFrame === 'function')
    ? function(s) { return app.hashFrame(s); }
    // The fallback must not be a for loop either: the budget is per loop SITE
    // across the whole run, so 50 frames of ~40 KB data URLs exhausted it on a
    // plain 9-text scene (round 7 X, #7) on studios without hashFrame. A native
    // reduce is not a generated loop and is not counted; same djb2-xor.
    : function(s) { return Array.prototype.reduce.call(s, function(h, c) { return (((h << 5) + h) ^ c.charCodeAt(0)) >>> 0; }, 5381).toString(16); };
  // A VIDEO ON SCREEN IS WAITED FOR (round 12, 12.6): the sync capture drew
  // before a clip's seek landed, so a frame showed the previous time's
  // picture. captureFramesAtAsync waits per frame; older studios keep the
  // sync one (and say video-not-synced themselves).
  //
  // What is REPORTED is what happened, not what exists (retest of 009f00e: a
  // "videoSynced: true" capture right after an upload showed the video black).
  // videoWait says whether the studio waited per frame; firstSeek is the
  // studio's own answer for the first time (seeked / timedOut / skipped).
  // A seek that times out later is an engine warning (video-seek-timeout),
  // forwarded in governor.engineWarnings.
  const __waits = typeof app.captureFramesAtAsync === 'function';
  let __firstSeek = null;
  if (typeof app.awaitMediaAt === 'function' && ${timesJson}.length) {
    try { __firstSeek = await app.awaitMediaAt(${timesJson}[0]); } catch (e) { __firstSeek = { error: String(e && e.message || e) }; }
  }
  const __cap = __waits ? app.captureFramesAtAsync.bind(app) : app.captureFramesAt.bind(app);
  const frames = await __cap(${timesJson}, {
    seed: ${seed},
    capture: function(c, t, i) {
      // Prefer app.captureFrameDataURL(): it renders only the used region, so an
      // unbounded canvas's fill-workspace margin is never baked into the frame.
      // Fall back to the raw canvas toDataURL on pre-capture-region FxTool builds.
      const url = (typeof app.captureFrameDataURL === 'function')
        ? app.captureFrameDataURL()
        : ((c && c.toDataURL) ? c.toDataURL() : '');
      const f = { index: i, time: t, hash: hashStr(url), bytes: url.length };
      if (includeDataUrls) f.dataUrl = url;
      return f;
    }
  });
  const uniqueHashes = new Set(frames.map(function(f) { return f.hash; })).size;
  return { success: true, seed: ${seed}, frameCount: frames.length, uniqueHashes: uniqueHashes, allIdentical: uniqueHashes <= 1,
    videoWait: __waits ? 'awaited per frame' : 'not supported by this studio (frames may show a video before its seek lands)',
    ...(__firstSeek ? { firstSeek: __firstSeek } : {}),
    ...(__firstSeek && __firstSeek.timedOut > 0 ? { videoWarning: 'the video seek for the first frame timed out: its video may show an earlier picture. Retry after the clip has loaded.' } : {}),
    frames: frames };
})();`.trim();
  }

  /**
   * A contact sheet (G3): capture at the planned times and tile them into one
   * image in the page. On a studio with sized capture (FxTool #42:
   * captureFramesAt(times, { width, format })) the engine renders each frame
   * small; on an older one the full frame is scaled while tiling.
   */
  generateCaptureSheet(input: CaptureFramesInput): string {
    const sheet = input.sheet!;
    const { times, labels } = sheetTimes(input.times, sheet);
    const n = times.length;
    const columns = sheet.columns ?? Math.min(6, Math.max(1, Math.ceil(Math.sqrt(n))));
    const mime = sheet.format === 'png' ? 'image/png' : 'image/jpeg';
    const S = (v: unknown) => JSON.stringify(v);
    return `
// Contact sheet of ${oneLine(n)} frame(s)
(async function() {
  if (typeof app.captureFramesAt !== 'function') {
    return { success: false, error: 'app.captureFramesAt unavailable — update FxTool to a build with the deterministic capture entrypoint' };
  }
  const times = ${S(times)};
  const labels = ${S(labels)};
  const tileW = ${sheet.tileWidth};
  const columns = ${columns};
  const sized = typeof app._frameCapture === 'function';
  const cap = typeof app.captureFramesAtAsync === 'function' ? app.captureFramesAtAsync.bind(app) : app.captureFramesAt.bind(app);
  const urls = sized
    ? await cap(times, { seed: ${input.seed ?? 0}, width: tileW, format: 'png' })
    : await cap(times, { seed: ${input.seed ?? 0}, capture: function(c) {
        return typeof app.captureFrameDataURL === 'function' ? app.captureFrameDataURL() : (c && c.toDataURL ? c.toDataURL() : '');
      } });
  const imgs = await Promise.all(urls.map(function(u) {
    return new Promise(function(res) { const im = new Image(); im.onload = function() { res(im); }; im.onerror = function() { res(null); }; im.src = u; });
  }));
  const first = imgs.find(function(im) { return im && im.naturalWidth; });
  if (!first) return { success: false, error: 'no frame could be captured' };
  const tileH = Math.max(1, Math.round(tileW * first.naturalHeight / first.naturalWidth));
  const rows = Math.ceil(imgs.length / columns);
  const gap = 4;
  const cv = document.createElement('canvas');
  cv.width = columns * tileW + (columns + 1) * gap;
  cv.height = rows * tileH + (rows + 1) * gap;
  const g = cv.getContext('2d');
  g.fillStyle = '#202020'; g.fillRect(0, 0, cv.width, cv.height);
  imgs.forEach(function(im, i) {
    const x = gap + (i % columns) * (tileW + gap);
    const y = gap + Math.floor(i / columns) * (tileH + gap);
    if (im) g.drawImage(im, x, y, tileW, tileH);
    else { g.fillStyle = '#802020'; g.fillRect(x, y, tileW, tileH); }
    if (${sheet.labels ? 'true' : 'false'}) {
      const text = labels[i];
      g.font = '600 13px system-ui, sans-serif';
      const w = g.measureText(text).width + 10;
      g.fillStyle = 'rgba(0,0,0,0.65)'; g.fillRect(x + 4, y + 4, w, 20);
      g.fillStyle = '#fff'; g.fillText(text, x + 9, y + 19);
    }
  });
  const dataUrl = cv.toDataURL(${S(mime)}${sheet.format === 'png' ? '' : ', 0.82'});
  return { success: true, dataUrl: dataUrl, tiles: imgs.length, columns: columns, rows: rows,
    width: cv.width, height: cv.height, tileWidth: tileW, times: times,
    missing: imgs.filter(function(im) { return !im; }).length,
    sizedCapture: sized };
})();`.trim();
  }

  /**
   * Ontology→scene compiler (S12-E3). Compiles the JSON-LD design graph SERVER-SIDE
   * (deterministic, unit-tested) into create/addRelation ops, then emits code that
   * applies them. Only root nodes carry coordinates; structural relations place the
   * rest at runtime. Compile diagnostics are baked into the emitted result.
   */
  generateInstantiateOntology(input: InstantiateOntologyInput): string {
    const { ops, diagnostics } = new OntologyCompiler({
      canvas: input.canvas,
      defaultGeometry: input.defaultGeometry,
    }).compile(input.doc);
    // A fire_if the doc declares is checked before anything is built: refused, the whole document is, with every reason.
    const specProblems = ops
      .filter((o) => o.op === 'addRelation')
      .map((o) => { const r = o as { from?: string; to?: string; relation?: string; params?: unknown }; const why = relationSpecProblem(r.relation, r.params, r.to); return why ? `${r.from} -> ${r.to} (${r.relation}): ${why}` : null; })
      .filter((x): x is string => !!x);
    if (specProblems.length) {
      return `(function() { return { success: false, error: ${jsLiteral('nothing was built: ' + specProblems.join(' | '))} }; })();`;
    }
    // Target-less step_active relations refuse the whole document in the page, only on a studio that would drop them.
    const stepNoTarget = ops
      .filter((o) => o.op === 'addRelation')
      .map((o) => { const r = o as { from?: string; to?: string; relation?: string }; const why = targetlessStepProblem(r.relation, r.to); return why ? `${r.from} -> (no target) (${r.relation}): ${why}` : null; })
      .filter((x): x is string => !!x);
    const stepDocGuard = stepNoTarget.length
      ? `if (!${STEP_ACTIVE_TARGETLESS_JS}) return { success: false, error: ${jsLiteral('nothing was built: ' + stepNoTarget.join(' | '))} };\n`
      : '';
    const opsJson = JSON.stringify(ops, null, 2);
    const diagJson = JSON.stringify(diagnostics);
    const docJson = JSON.stringify(input.doc);
    // awaitImages: the studio decorates a raster (fit, keyframes, mask) on its
    // 'load' event and re-runs its finalize steps when the last one lands; a
    // tool call that screenshots next wants that to have happened.
    const engineOptsJson = JSON.stringify({ canvas: input.canvas, defaultGeometry: input.defaultGeometry, awaitImages: true });
    return `
// Instantiate ontology → scene (${oneLine(ops.filter((o) => o.op === 'create').length)} items, ${oneLine(ops.filter((o) => o.op === 'addRelation').length)} relations)
(async function() {
  ${stepDocGuard}  // Engine door first: the studio's own OntologyCompiler reads every node facet
  // (geometry, paint, text, the keyframe track, masks) and builds through the
  // template loader's paths — the round trip the studio's pixel tests verify
  // (e2e/graph-instantiate-parity.spec.js). The server-side compile above is
  // kept for the diagnostics preview and for studios that predate the facade,
  // which get the box loop below and a note saying so.
  const doc = ${docJson};
  if (typeof app.instantiateOntology === 'function') {
    // THE LIVE CANVAS, unless one was given: the engine lays out for 1080x1080
    // otherwise, which put items at (540,540) on a 640x360 canvas (gate run 3).
    const __opts = ${engineOptsJson};
    if (!__opts.canvas && app.getCanvasSize) { const __c = app.getCanvasSize(); if (__c && __c.width > 0) __opts.canvas = { width: __c.width, height: __c.height }; }
    // REGISTRY IDS. The engine returns the DOCUMENT's ids ("bar"), which no
    // other tool resolves; the new registry entries are found by diffing.
    const __all = function () { return (app.itemRegistry && app.itemRegistry.getAll) ? app.itemRegistry.getAll() : []; };
    const __before = new Set(__all().map(function (e) { return e.itemId; }));
    const r = await app.instantiateOntology(doc, __opts);
    const diags = r.diagnostics || [];
    const __new = __all().filter(function (e) { return !__before.has(e.itemId) && e.item && e.item.data && e.item.data._origin === 'ontology'; }).map(function (e) { return e.itemId; });
    const docIds = r.itemIds || [];
    const idMap = {};
    if (__new.length === docIds.length) docIds.forEach(function (d, i) { idMap[d] = __new[i]; });
    return {
      success: !diags.some(function(d) { return d && d.level === 'error'; }) && !r.imagesFailed,
      engine: 'studio',
      itemIds: __new, itemCount: __new.length, docIds: docIds,
      ...(Object.keys(idMap).length ? { idMap: idMap } : { note: 'document ids could not be paired with registry ids one to one; use itemIds' }),
      canvas: __opts.canvas || null,
      // Every count the engine returns, not a chosen three. imagesFailed is the
      // one that matters most: a raster that never decoded leaves a scene that
      // looks built and is not, and dropping the count is how that becomes
      // invisible. relationsApplied and connectorsApplied are the only way to
      // tell "the doc declared no edges" from "the edges did not bind".
      keyframesApplied: r.keyframesApplied, masksApplied: r.masksApplied, deferred: r.deferred,
      relationsApplied: r.relationsApplied, connectorsApplied: r.connectorsApplied,
      interactionsApplied: r.interactionsApplied, effectsApplied: r.effectsApplied,
      groupsCreated: r.groupsCreated, nested: r.nested,
      imagesFailed: r.imagesFailed, backgroundApplied: r.backgroundApplied, duration: r.duration,
      diagnostics: diags, errors: [],
    };
  }
  if (typeof app.create !== 'function' || typeof app.addRelation !== 'function') {
    return { success: false, error: 'app.create / app.addRelation unavailable' };
  }
  const ops = ${opsJson};
  const diagnostics = ${diagJson};
  const itemIds = [];
  const errors = [];
  for (const op of ops) {
    try {
      if (op.op === 'create') {
        app.create(op.type, { id: op.id, x: op.x, y: op.y, width: op.width, height: op.height });
        itemIds.push(op.id);
      } else if (op.op === 'addRelation') {
        if (!app.addRelation(op.from, op.to, op.relation, op.params || {})) {
          errors.push({ op: op.op, id: op.from + '->' + op.to, error: 'the studio refused the ' + op.relation + ' relation' });
        }
      }
    } catch (e) {
      errors.push({ op: op.op, id: op.id || (op.from + '->' + op.to), error: e && e.message });
    }
  }
  if (app.historyManager) app.historyManager.saveState();
  return { success: errors.length === 0, engine: 'server-box', note: 'this studio predates app.instantiateOntology: items were placed as boxes without paint, text, keyframes or masks', itemIds: itemIds, itemCount: itemIds.length, diagnostics: diagnostics, errors: errors };
})();`.trim();
  }

  /**
   * Relational-density lint of the live scene (S12-E2) via app.lintScene(). Reports
   * relationalDensity + edge/component counts and suggests structural relations for
   * unrelated item pairs already in a structural configuration. Read-only/advisory.
   */
  generateLintScene(input: LintSceneInput): string {
    const optsJson = JSON.stringify({
      ...(input.eps !== undefined ? { eps: input.eps } : {}),
      ...(input.cap !== undefined ? { cap: input.cap } : {}),
    });
    return `
// Relational-density lint (advisory)
(function() {
  if (typeof app.lintScene !== 'function') {
    return { success: false, error: 'app.lintScene unavailable — update FxTool to a build with the relational linter (S12-E2)' };
  }
  const result = app.lintScene(${optsJson});
  // THE RELATIONS AS BOUND, so a later agent can find the one to edit without exporting the scene to read it:
  // from, to, type and params, capped. And the custom relation definitions registered on this page, as given.
  const __rels = [];
  let __relCount = 0;
  try {
    const __rr = app.relationRegistry;
    const __active = __rr && typeof __rr.queryActive === 'function' ? __rr.queryActive() : [];
    __active.forEach((e) => (e.associations || []).forEach((a) => {
      __relCount++;
      if (__rels.length >= ${RELATIONS_READBACK_CAP}) return;
      const __name = e.item && e.item.data && e.item.data.name;
      __rels.push({ from: e.itemId, ...(__name ? { fromName: __name } : {}), to: a.target === undefined ? null : a.target, type: a.relation, params: ${RELATION_PUBLIC_PARAMS_JS}(a.params) });
    }));
  } catch (e) { /* the relations are an addition; the lint stands without them */ }
  // CUSTOM RELATIONS THIS SCENE USES (#43): one registered before a clear_canvas stayed in the read-back of the scene
  // after it. Those in use are listed; the rest are named in registeredUnused. Their source (computeFunction /
  // applyFunction) only with withSource: true, since an edit of params never needs it.
  const __usedTypes = new Set();
  try { const __rr2 = app.relationRegistry; (__rr2 && typeof __rr2.queryActive === 'function' ? __rr2.queryActive() : []).forEach((e) => (e.associations || []).forEach((a) => __usedTypes.add(a.relation))); } catch (e) { /* none known */ }
  const __allCustom = (typeof window !== 'undefined' && window.__ppCustomRelations) ? Object.values(window.__ppCustomRelations) : [];
  const __strip = (d) => { if (${input.withSource === true ? 'true' : 'false'}) return d; const o = Object.assign({}, d); delete o.computeFunction; delete o.applyFunction; return o; };
  const __custom = __allCustom.filter((d) => __usedTypes.has(d.name)).map(__strip);
  const __unusedCustom = __allCustom.filter((d) => !__usedTypes.has(d.name)).map((d) => d.name);
  // HOW TO CHANGE IT (#43): an editing agent needs the op, not the schemas. Each relation comes with the batch op that
  // changes it; a group bound by a name pattern ("dot-*", recorded in each member's params) comes once, with the ops
  // that add and remove a member; a custom motion with the call that redefines it.
  const __edit = { hint: 'To change this scene, send the ops below (your values in relationOptions) in ONE pinepaper_agent_batch_execute call; a custom motion changes by sending its pinepaper_register_custom_relation call again (withSource: true gives the complete call).', groups: [], relations: [], customRelations: [] };
  try {
    const __byPat = new Map();
    __rels.forEach((r) => {
      const pat = r.params && r.params.pattern;
      if (typeof pat === 'string') {
        const k = pat + '|' + r.type + '|' + r.to;
        if (!__byPat.has(k)) __byPat.set(k, { pattern: pat, type: r.type, to: r.to, members: [] });
        __byPat.get(k).members.push(r);
        return;
      }
      __edit.relations.push({ from: r.from, ...(r.fromName ? { fromName: r.fromName } : {}), to: r.to, relationType: r.type,
        change: { type: 'relation', sourceId: r.fromName || r.from, ...(r.to != null ? { targetId: r.to } : {}), relationType: r.type, update: true, relationOptions: r.params } });
    });
    __byPat.forEach((g) => {
      const base = Object.assign({}, g.members[0].params); delete base.index; delete base.count; delete base.pattern;
      const names = g.members.map((m) => m.fromName).filter(Boolean).sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
      const prefix = g.pattern.split('*')[0];
      const nums = names.map((n) => Number(n.slice(prefix.length))).filter((n) => Number.isFinite(n));
      const next = prefix + (nums.length ? Math.max.apply(null, nums) + 1 : g.members.length + 1);
      const firstEntry = app.itemRegistry.get(g.members[0].from);
      const bind = { type: 'relation', sourceId: g.pattern, ...(g.to != null ? { targetId: g.to } : {}), relationType: g.type, relationOptions: base };
      __edit.groups.push({ pattern: g.pattern, relationType: g.type, members: g.members.length, ...(names.length ? { first: names[0], last: names[names.length - 1] } : {}), relationOptions: base,
        change: Object.assign({}, bind, { update: true }),
        addMember: [{ type: 'create', itemType: (firstEntry && firstEntry.type) || 'circle', position: [0, 0], properties: { name: next } }, bind],
        ...(names.length ? { removeMember: [{ type: 'delete', itemId: names[names.length - 1] }, bind] } : {}) });
    });
    // The register call requires its source, so without withSource there is no call to offer: an op that can only be
    // refused is not one to send. reads is the server's own working-out from that source, not an argument of the call.
    __custom.forEach((d) => {
      const args = Object.assign({}, d); delete args.reads;
      __edit.customRelations.push(${input.withSource === true ? "{ name: d.name, change: { tool: 'pinepaper_register_custom_relation', args } }" : "args"});
    });
  } catch (e) { /* the read-back stands without the edit ops */ }
  if (!${input.withSource === true ? 'true' : 'false'} && __custom.length) __edit.customHint = 'custom relations are listed without their source, and the call that redefines one needs it: pass withSource: true to get each complete pinepaper_register_custom_relation call.';
  // A GROUP IS LISTED ONCE (#43): members bound by a name pattern repeated the same relation once per item in
  // \`relations\`; they are in edit.groups, and counted here.
  const __loose = __rels.filter((r) => !(r.params && typeof r.params.pattern === 'string'));
  const __grouped = __rels.length - __loose.length;
  const __editOut = __edit.groups.length || __edit.relations.length || __edit.customRelations.length ? { edit: __edit } : {};
  if (${input.only === 'edit' ? 'true' : 'false'}) {
    return Object.assign({ success: true }, __editOut.edit ? __editOut : { edit: { hint: 'nothing to change: this scene binds no relations.' } },
      __unusedCustom.length ? { registeredUnused: __unusedCustom } : {});
  }
  // warnings: what the engine's own rules found (TEXT_CLIPS_FRAME: a centre-anchored text running past the
  // frame edge). Passed through when the studio reports them; an older studio has none to pass.
  return { success: true, density: result.density, suggestions: result.suggestions,
    ...(Array.isArray(result.warnings) && result.warnings.length ? { warnings: result.warnings } : {}),
    relations: __loose, ...(__grouped ? { groupedRelations: __grouped, groupedNote: 'relations bound by a name pattern are listed once per group in edit.groups' } : {}),
    ...(__relCount > __rels.length ? { relationsShown: __rels.length, relationCount: __relCount } : {}),
    ...(__custom.length ? { customRelations: __custom } : {}),
    ...(__unusedCustom.length ? { registeredUnused: __unusedCustom } : {}),
    ...__editOut };
})();`.trim();
  }

  /**
   * Media (video/audio) via window.PinePaperAgent. Upload is URL-based (the agent
   * hands a URL, FxTool fetches → File). Async IIFE so uploads resolve before the
   * value is returned (the governor awaits it).
   */
  generateMedia(input: MediaInput): string {
    const guard = `  const A = (typeof window !== 'undefined') && window.PinePaperAgent;
  if (!A || typeof A.uploadVideo !== 'function') { return { success: false, error: 'window.PinePaperAgent media API unavailable — update FxTool to a media-capable build' }; }`;
    // The URL to upload from: the staged bytes when the handler put a large
    // data: URL on window.__ppStage (see pinepaper_media in handlers.ts).
    //
    // A data: URL IS DECODED HERE INTO A File, NOT HANDED OVER AS A URL. The
    // engine's upload fetch()es a string, and production's CSP refuses fetch()
    // of data: — so every data: upload failed on prod with "Failed to fetch ()"
    // at every size (a local engine without the CSP accepted small ones, which
    // is what made it look like a size limit). uploadAudio/uploadVideo take a
    // File directly. Uint8Array.from with a map, not a for loop: a generated
    // loop is budgeted per iteration and a few MB of audio would exhaust it.
    const srcExpr = (url: string | undefined, kind: 'audio' | 'video') => `(function(u) {
    if (u.indexOf('__ppStage:') === 0) {
      const k = u.slice('__ppStage:'.length);
      const v = window.__ppStage && window.__ppStage[k];
      if (!v) throw new Error('the media bytes were staged as ' + k + ' and are not on the page — a bug in the MCP server, not your call.');
      u = v;
    }
    if (u.indexOf('data:') !== 0) return u;
    const comma = u.indexOf(',');
    const meta = u.slice(5, comma);
    const mime = meta.split(';')[0] || ${jsLiteral(kind === 'audio' ? 'audio/mpeg' : 'video/mp4')};
    const body = u.slice(comma + 1);
    const bin = /;base64/i.test(meta) ? atob(body) : decodeURIComponent(body);
    const bytes = Uint8Array.from(bin, function(c) { return c.charCodeAt(0); });
    const ext = (mime.split('/')[1] || ${jsLiteral(kind === 'audio' ? 'mp3' : 'mp4')}).replace(/[^a-z0-9]/gi, '');
    return new File([bytes], '${kind}.' + ext, { type: mime });
  })(${JSON.stringify(url ?? '')})`;
    // TWO ID SPACES, AND THE CALLER HOLDS THE WRONG ONE.
    //
    // upload answers {id, registryId}; every other tool on this surface speaks
    // registry ids (item_N), so that is the one callers keep. But remove,
    // setMediaPlaybackRate and setMediaClip look the id up in the audio/video
    // layers, which are keyed by MEDIA id — so set_playback_rate with the
    // registryId returned false, reported as a failure with no reason. Either
    // form is resolved here; a miss names the id and what was looked for.
    const resolveMedia = `  const __ref = ${JSON.stringify(input.id ?? '')};
  const __m = (typeof A.listMedia === 'function')
    ? A.listMedia().find(function(x) { return x.id === __ref || x.registryId === __ref; })
    : null;
  const __mid = __m ? __m.id : __ref;
  const __miss = { success: false, error: 'no uploaded audio or video matches ' + JSON.stringify(__ref) + ' — pass the id or registryId that upload returned (media list shows both).' };`;
    switch (input.action) {
      case 'upload_video': {
        const opts = JSON.stringify({
          ...(input.position ? { position: input.position } : {}),
          ...(input.scale !== undefined ? { scale: input.scale } : {}),
          ...(input.fit !== undefined ? { fit: input.fit } : {}),
          ...(input.timeOffset !== undefined ? { timeOffset: input.timeOffset } : {}),
          ...(input.clipInPoint !== undefined ? { clipInPoint: input.clipInPoint } : {}),
          ...(input.clipOutPoint !== undefined ? { clipOutPoint: input.clipOutPoint } : {}),
        });
        return `
// Upload video from URL
(async function() {
${guard}
  const info = await A.uploadVideo(${srcExpr(input.url, 'video')}, ${input.atPlayhead ? `Object.assign(${opts}, { timeOffset: Number(app.playbackTime) || 0 })` : opts});
  return { success: true, action: 'upload_video', media: info };
})();`.trim();
      }
      case 'upload_audio': {
        const opts = JSON.stringify({
          ...(input.volume !== undefined ? { volume: input.volume } : {}),
          ...(input.loop !== undefined ? { loop: input.loop } : {}),
          ...(input.muted !== undefined ? { muted: input.muted } : {}),
          ...(input.timeOffset !== undefined ? { timeOffset: input.timeOffset } : {}),
        });
        return `
// Upload audio from URL
(async function() {
${guard}
  const info = await A.uploadAudio(${srcExpr(input.url, 'audio')}, ${input.atPlayhead ? `Object.assign(${opts}, { timeOffset: Number(app.playbackTime) || 0 })` : opts});${input.volume !== undefined ? `
  // THE LEVEL IS STORED UNDER ONE KEY AND EXPORTED FROM ANOTHER. The upload
  // records volume as \`gain\` on the registry entry; the video exporter's mix
  // reads \`audioGain\`. So a bed uploaded at 0.25 exported at unity (measured:
  // 0.0 dB change). Written to both until the engine reads one.
  const __ae = info && info.registryId && app.itemRegistry ? app.itemRegistry.get(info.registryId) : null;
  if (__ae) { __ae.properties = __ae.properties || {}; __ae.properties.audioGain = ${input.volume}; }` : ''}
  return { success: true, action: 'upload_audio', media: info };
})();`.trim();
      }
      case 'list':
        return `
// List media
(function() {
${guard}
  return { success: true, action: 'list', media: A.listMedia() };
})();`.trim();
      case 'remove':
        return `
// Remove media
(function() {
${guard}
${resolveMedia}
  if (!__m) return __miss;
  const removed = A.removeMedia(__mid);
  return removed
    ? { success: true, action: 'remove', id: __mid, registryId: __m.registryId, removed: true }
    : { success: false, action: 'remove', id: __mid, error: 'the studio did not remove ' + __mid + '.' };
})();`.trim();
      case 'set_playback_rate':
        return `
// Set media playback rate
(function() {
${guard}
${resolveMedia}
  if (!__m) return __miss;
  const ok = A.setMediaPlaybackRate(__mid, ${input.rate});
  return ok
    ? { success: true, action: 'set_playback_rate', id: __mid, registryId: __m.registryId, rate: ${input.rate} }
    : { success: false, action: 'set_playback_rate', id: __mid, error: 'the studio refused rate ${input.rate} for ' + __mid + '.' };
})();`.trim();
      case 'set_clip':
        return `
// Re-trim an existing media clip (media-time seconds)
(function() {
${guard}
  if (typeof A.setMediaClip !== 'function') { return { success: false, error: 'setMediaClip unavailable — update FxTool' }; }
${resolveMedia}
  if (!__m) return __miss;
${input.timeOffset !== undefined ? `  // Moving the clip is the 4th argument, which older studios' setMediaClip
  // does not take (it dropped it silently): its declared arity is the tell.
  if (A.setMediaClip.length < 4) {
    return { success: false, action: 'set_clip', id: __mid, error: 'this studio can re-trim a clip but not move it (setMediaClip takes no start time here) — nothing was changed. Update the studio, or remove and re-upload the clip with timeOffset.' };
  }
` : ''}  const ok = A.setMediaClip(__mid, ${input.inPoint}, ${input.outPoint}${input.timeOffset !== undefined ? `, ${input.timeOffset}` : ''});
  return ok
    ? { success: true, action: 'set_clip', id: __mid, registryId: __m.registryId, inPoint: ${input.inPoint}, outPoint: ${input.outPoint}${input.timeOffset !== undefined ? `, timeOffset: ${input.timeOffset}` : ''} }
    : { success: false, action: 'set_clip', id: __mid, error: 'the studio refused the clip window ${input.inPoint}–${input.outPoint} for ' + __mid + '.' };
})();`.trim();

      // Split and transitions (FxTool, verified on main): the engine's own
      // refusals come back as {ok:false, reason} and are errors here.
      case 'split':
        return `
// Split a media clip at canvas time ${oneLine(input.at)}
(async function() {
${guard}
  if (typeof A.splitMedia !== 'function') { return { success: false, action: 'split', error: 'this studio is too old to split a clip (no splitMedia) — nothing was changed.' }; }
  const r = await A.splitMedia(${JSON.stringify(input.id)}, ${input.at});
  if (!r || r.ok === false) return { success: false, action: 'split', error: (r && r.reason) || 'the studio refused the split' };
  return Object.assign({ success: true, action: 'split' }, r);
})();`.trim();

      // Back to back from 0 s. The studio owns the order and the timing; this
      // only asks and reads the answer, so a refusal is an error here.
      case 'sequence': {
        const seqOpts: Record<string, unknown> = {};
        if (input.ids) seqOpts.ids = input.ids;
        if (input.imageSeconds !== undefined) seqOpts.imageSeconds = input.imageSeconds;
        return `
// Put the uploaded videos and photos back to back
(async function() {
${guard}
  if (typeof A.sequenceMedia !== 'function') { return { success: false, action: 'sequence', error: 'this studio is too old to sequence media (no sequenceMedia) — nothing was changed.' }; }
  const r = await A.sequenceMedia(${JSON.stringify(seqOpts)});
  if (!r || r.ok === false) return { success: false, action: 'sequence', error: (r && r.reason) || 'the studio refused the sequence' };
  const __n = Array.isArray(r.placed) ? r.placed.length : 0;
  const __asked = ${input.ids ? input.ids.length : 0};
  const __skipped = __asked > __n ? __asked - __n : 0;
  return Object.assign({ success: true, action: 'sequence', placed: r.placed, count: __n, duration: r.duration },
    __skipped ? { skipped: __skipped, warning: __skipped + ' of the ' + __asked + ' ids named no video or image on the canvas (audio is not placed) and were skipped; placed lists the ones that were.' } : {});
})();`.trim();
      }

      case 'add_transition':
        return `
// ${oneLine(input.transition?.type ?? 'crossfade')} between ${oneLine(input.fromItemId)} and ${oneLine(input.toItemId)}
(function() {
${guard}
  if (typeof A.addTransition !== 'function') { return { success: false, action: 'add_transition', error: 'this studio is too old for clip transitions (no addTransition) — nothing was changed.' }; }
  const r = A.addTransition(${JSON.stringify(input.fromItemId)}, ${JSON.stringify(input.toItemId)}, ${JSON.stringify(input.transition ?? {})});
  if (!r || r.ok === false) return { success: false, action: 'add_transition', error: (r && r.reason) || 'the studio refused the transition' };
  return Object.assign({ success: true, action: 'add_transition' }, r);
})();`.trim();

      // ── Video-editing actions (v1.6.4) — these live on `app` (PinePaper
      // facades), not the agent media API, so they carry their own guards.
      // The facades snapshot history themselves; no saveState here.
      case 'set_time_remap': {
        const S = (v: unknown) => JSON.stringify(v);
        return `
// Remap a clip's time — speed ramps, freeze frames, reverse (null clears)
(function() {
  // A media id (vraster_ / araster_, what upload returns) is resolved to the
  // registry id these app facades take (round 10, 10.12).
  const __reg = function(r) { const __A = window.PinePaperAgent; const __m = (__A && typeof __A.listMedia === 'function') ? __A.listMedia().find(function(x) { return x.id === r; }) : null; return (__m && __m.registryId) || r; };
  if (typeof app.setTimeRemap !== 'function') { return { success: false, error: 'app.setTimeRemap unavailable — update FxTool to a time-remap-capable build' }; }
  const r = app.setTimeRemap(__reg(${S(input.id)}), ${S(input.remapTrack ?? null)});
  if (!(r && r.ok)) return { success: false, error: (r && r.error) || 'remap failed' };
  // WHAT THE REMAP CANNOT DO, READ BACK FROM WHAT WAS STORED. The clip is on
  // the timeline only for its trimmed window, and past that it is HIDDEN
  // whatever the curve says — a remap to 6.5 s on a 5 s clip cut to black at
  // 5.0 s. Source values outside [inPoint, outPoint] are clamped, so that part
  // of the curve is a hold. Both answered success before.
  const __rid = typeof app._resolveId === 'function' ? app._resolveId(__reg(${S(input.id)})) : ${S(input.id)};
  const __e = __rid && app.itemRegistry && app.itemRegistry.get(__rid);
  const __p = (__e && __e.properties) || {};
  const __tr = Array.isArray(__p.timeRemap) ? __p.timeRemap : [];
  const __warnings = [];
  const __out = typeof __p.outPoint === 'number' ? __p.outPoint : __p.duration;
  if (__tr.length > 1 && Number.isFinite(__out)) {
    const __in = typeof __p.inPoint === 'number' ? __p.inPoint : 0;
    const __start = typeof __p.clipStartTime === 'number' ? __p.clipStartTime : 0;
    const __end = __start + Math.max(0.001, __out - __in);
    const __last = __tr[__tr.length - 1].time;
    if (__last > __end + 0.001) {
      __warnings.push('the remap runs to ' + __last + ' s but the clip is on the timeline only until ' + __end.toFixed(3) + ' s (start + trimmed length); after that it is hidden, not extended. Lengthen the clip window first.');
    }
    const __vals = __tr.map(function(k) { return k.value; });
    const __hi = Math.max.apply(null, __vals), __lo = Math.min.apply(null, __vals);
    if (__hi > __out + 0.001 || __lo < __in - 0.001) {
      __warnings.push('remap source times run ' + __lo.toFixed(3) + '–' + __hi.toFixed(3) + ' s but the clip only has ' + __in.toFixed(3) + '–' + __out.toFixed(3) + ' s; the part outside is clamped, which plays as a hold.');
    }
  }
  return Object.assign({ success: true, action: 'set_time_remap', points: r.points }, __warnings.length ? { warnings: __warnings } : {});
})();`.trim();
      }
      case 'speed_ramp': {
        const S = (v: unknown) => JSON.stringify(v);
        return `
// Speed ramp: consecutive {duration, speed} segments compiled to a remap curve
(function() {
  // A media id (vraster_ / araster_, what upload returns) is resolved to the
  // registry id these app facades take (round 10, 10.12).
  const __reg = function(r) { const __A = window.PinePaperAgent; const __m = (__A && typeof __A.listMedia === 'function') ? __A.listMedia().find(function(x) { return x.id === r; }) : null; return (__m && __m.registryId) || r; };
  if (typeof app.speedRamp !== 'function') { return { success: false, error: 'app.speedRamp unavailable — update FxTool to a time-remap-capable build' }; }
  const r = app.speedRamp(__reg(${S(input.id)}), ${S(input.segments)});
  if (!(r && r.ok)) return { success: false, error: (r && r.error) || 'speed ramp failed' };
  // WHAT THE REMAP CANNOT DO, READ BACK FROM WHAT WAS STORED. The clip is on
  // the timeline only for its trimmed window, and past that it is HIDDEN
  // whatever the curve says — a remap to 6.5 s on a 5 s clip cut to black at
  // 5.0 s. Source values outside [inPoint, outPoint] are clamped, so that part
  // of the curve is a hold. Both answered success before.
  const __rid = typeof app._resolveId === 'function' ? app._resolveId(__reg(${S(input.id)})) : ${S(input.id)};
  const __e = __rid && app.itemRegistry && app.itemRegistry.get(__rid);
  const __p = (__e && __e.properties) || {};
  const __tr = Array.isArray(__p.timeRemap) ? __p.timeRemap : [];
  const __warnings = [];
  const __out = typeof __p.outPoint === 'number' ? __p.outPoint : __p.duration;
  if (__tr.length > 1 && Number.isFinite(__out)) {
    const __in = typeof __p.inPoint === 'number' ? __p.inPoint : 0;
    const __start = typeof __p.clipStartTime === 'number' ? __p.clipStartTime : 0;
    const __end = __start + Math.max(0.001, __out - __in);
    const __last = __tr[__tr.length - 1].time;
    if (__last > __end + 0.001) {
      __warnings.push('the remap runs to ' + __last + ' s but the clip is on the timeline only until ' + __end.toFixed(3) + ' s (start + trimmed length); after that it is hidden, not extended. Lengthen the clip window first.');
    }
    const __vals = __tr.map(function(k) { return k.value; });
    const __hi = Math.max.apply(null, __vals), __lo = Math.min.apply(null, __vals);
    if (__hi > __out + 0.001 || __lo < __in - 0.001) {
      __warnings.push('remap source times run ' + __lo.toFixed(3) + '–' + __hi.toFixed(3) + ' s but the clip only has ' + __in.toFixed(3) + '–' + __out.toFixed(3) + ' s; the part outside is clamped, which plays as a hold.');
    }
  }
  return Object.assign({ success: true, action: 'speed_ramp', points: r.points }, __warnings.length ? { warnings: __warnings } : {});
})();`.trim();
      }
      case 'match_cut': {
        const S = (v: unknown) => JSON.stringify(v);
        const opts = S({
          ...(input.subject !== undefined ? { subject: input.subject } : {}),
          ...(input.label !== undefined ? { label: input.label } : {}),
          ...(input.at !== undefined ? { at: input.at } : {}),
          ...(input.settle !== undefined ? { settle: input.settle } : {}),
          ...(input.fade !== undefined ? { fade: input.fade } : {}),
          ...(input.consent !== undefined ? { consent: input.consent } : {}),
        });
        return `
// Match cut: align the SUBJECT across the cut (on-device detection)
(async function() {
  // A media id (vraster_ / araster_, what upload returns) is resolved to the
  // registry id these app facades take (round 10, 10.12).
  const __reg = function(r) { const __A = window.PinePaperAgent; const __m = (__A && typeof __A.listMedia === 'function') ? __A.listMedia().find(function(x) { return x.id === r; }) : null; return (__m && __m.registryId) || r; };
  if (typeof app.matchCut !== 'function') { return { success: false, error: 'app.matchCut unavailable — update FxTool to a match-cut-capable build' }; }
  const r = await app.matchCut(__reg(${S(input.fromItemId)}), __reg(${S(input.toItemId)}), ${opts});
  if (r && r.needsConsent) { return { success: false, needsConsent: true, cost: r.cost, error: 'Detection model download needs consent — re-call with consent: true' }; }
  if (!r || !r.ok) { return { success: false, error: (r && r.error) || 'match cut failed' }; }
  return { success: true, action: 'match_cut', aspectMismatch: r.aspectMismatch || false };
})();`.trim();
      }
      case 'apply_track_matte': {
        const S = (v: unknown) => JSON.stringify(v);
        const opts = S({
          ...(input.channel !== undefined ? { channel: input.channel } : {}),
          ...(input.invert !== undefined ? { invert: input.invert } : {}),
          ...(input.strength !== undefined ? { strength: input.strength } : {}),
          ...(input.hideMatte !== undefined ? { hideMatte: input.hideMatte } : {}),
          ...(input.live !== undefined ? { live: input.live } : {}),
        });
        return `
// Track matte: the matte item's ${oneLine(input.channel || 'luma')} drives the target's alpha${oneLine(input.live ? ' (LIVE — re-cuts as the matte animates)' : '')}
(async function() {
  // A media id (vraster_ / araster_, what upload returns) is resolved to the
  // registry id these app facades take (round 10, 10.12).
  const __reg = function(r) { const __A = window.PinePaperAgent; const __m = (__A && typeof __A.listMedia === 'function') ? __A.listMedia().find(function(x) { return x.id === r; }) : null; return (__m && __m.registryId) || r; };
  if (typeof app.applyTrackMatte !== 'function') { return { success: false, error: 'app.applyTrackMatte unavailable — update FxTool to a track-matte-capable build' }; }
  try {
    await app.applyTrackMatte(__reg(${S(input.id)}), __reg(${S(input.matteItemId)}), ${opts});
    return { success: true, action: 'apply_track_matte', id: ${S(input.id)}, matte: ${S(input.matteItemId)}, live: ${S(!!input.live)} };
  } catch (e) {
    // The facade throws on a missing raster/matte rather than returning {ok:false}.
    return { success: false, error: e && e.message ? e.message : String(e) };
  }
})();`.trim();
      }
      case 'analyze_reference': {
        const S = (v: unknown) => JSON.stringify(v);
        return `
// Measure a reference video's FORMAT: cuts, shot lengths, colours, pacing, beat
(async function() {
  if (typeof app.analyzeReferenceVideo !== 'function') { return { success: false, error: 'app.analyzeReferenceVideo unavailable — update FxTool' }; }
  const r = await app.analyzeReferenceVideo(${S(input.id)}, { thumbnails: ${input.thumbnails ? 'true' : 'false'} });
  if (!r || !r.ok) { return { success: false, error: (r && r.error) || 'the reference could not be analysed' }; }
  // Kept in the page for remake_from_reference, so the analysis does not have
  // to travel back through the agent.
  window.__ppLastReference = { analysis: r, id: ${S(input.id)} };
  const shots = Array.isArray(r.shots) ? r.shots : [];
  return { success: true, referenceId: ${S(input.id)}, duration: r.duration, aspect: r.aspect, width: r.width, height: r.height,
    cuts: r.cuts, shots: shots, pacing: r.pacing, audio: r.audio, card: r.card,
    ...(r.truncated ? { truncated: true } : {}),
    next: 'remake_from_reference with texts: your own words, ' + shots.length + ' (one per shot). Nothing of the footage, its words or its sound is copied.' };
})();`.trim();
      }

      case 'remake_from_reference': {
        const S = (v: unknown) => JSON.stringify(v);
        const opts = {
          texts: input.texts ?? [],
          ...(input.duration !== undefined ? { duration: input.duration } : {}),
          ...(input.clear !== undefined ? { clear: input.clear } : {}),
        };
        return `
// Build a new piece on the analysed reference's structure, in your own words
(async function() {
  if (typeof app.remakeFromReference !== 'function') { return { success: false, error: 'app.remakeFromReference unavailable — update FxTool' }; }
  const last = window.__ppLastReference;
  if (!last || !last.analysis) { return { success: false, error: 'no analysed reference in this session: call pinepaper_media analyze_reference first' }; }
  // reference: the analysed clip stays in the project MUTED; without it the
  // reference's own sound is exported under the new cards.
  const r = await app.remakeFromReference(last.analysis, Object.assign(${S(opts)}, { reference: last.id }));
  return r && r.ok
    ? { success: true, action: 'remake_from_reference', duration: r.duration, shots: r.shots, items: r.items, referenceMuted: last.id }
    : { success: false, error: (r && r.error) || 'the remake could not be built' };
})();`.trim();
      }

      case 'stop_live_matte': {
        const S = (v: unknown) => JSON.stringify(v);
        return `
// Stop a live matte, leaving the last cut in place
(function() {
  // A media id (vraster_ / araster_, what upload returns) is resolved to the
  // registry id these app facades take (round 10, 10.12).
  const __reg = function(r) { const __A = window.PinePaperAgent; const __m = (__A && typeof __A.listMedia === 'function') ? __A.listMedia().find(function(x) { return x.id === r; }) : null; return (__m && __m.registryId) || r; };
  if (typeof app.stopLiveMatte !== 'function') { return { success: false, error: 'app.stopLiveMatte unavailable — update FxTool' }; }
  const r = app.stopLiveMatte(__reg(${S(input.id)}));
  return r && r.ok ? { success: true, action: 'stop_live_matte' } : { success: false, error: (r && r.error) || 'no live matte on that item' };
})();`.trim();
      }
    }
  }

  /**
   * pinepaper_text_style — display styles + variable-font axes.
   * All three facades return their own {ok, …} envelopes; forwarded as-is.
   */
  generateTextStyle(input: TextStyleInput): string {
    const S = (v: unknown) => JSON.stringify(v);
    switch (input.action) {
      case 'apply_style': {
        const opts = S({
          ...(input.palette !== undefined ? { palette: input.palette } : {}),
          ...(input.variant !== undefined ? { variant: input.variant } : {}),
          ...(input.content !== undefined ? { content: input.content } : {}),
          ...(input.fontFamily !== undefined ? { fontFamily: input.fontFamily } : {}),
          ...(input.fontSize !== undefined ? { fontSize: input.fontSize } : {}),
        });
        return `
// Display text style: ${oneLine(input.styleKey)} — stacked-layer title, id adopted from the text
(async function() {
  if (typeof app.applyTextStyle !== 'function') { return { success: false, error: 'app.applyTextStyle unavailable — update FxTool to a text-styles build' }; }
  // LOAD THE FACES FIRST. The decorative stylesheet is fetched on pointerenter
  // over the style grid — a gesture no agent ever makes — so every decorative
  // family was missing in production and a style asking for one silently drew
  // the fallback and reported success. ensureFontsLoaded is the fix; guarded,
  // because a studio without it behaves as it always did.
  if (typeof app.ensureFontsLoaded === 'function') {
    try { await app.ensureFontsLoaded('decorative'); } catch (_) { /* the pending flag below still reports it */ }
  }
  const r = app.applyTextStyle(${S(input.itemId)}, ${S(input.styleKey)}, ${opts});
  if (!r || !r.ok) { return { success: false, error: (r && r.error) || 'style failed' }; }
  // fontPending: the face is not there YET, so this drew in the fallback. Said
  // out loud rather than left to be discovered in the export.
  if (r.fontPending) {
    return { success: true, action: 'apply_style', id: r.id, style: r.style, layers: r.layers,
      palette: r.palette, bounds: r.bounds, fontPending: true,
      warning: 'the face for this style had not loaded, so it drew in a FALLBACK font. Re-apply the style, or call pinepaper_font check with the family and your text to see what is really being used.' };
  }
  // The styled group ADOPTS the text item's registry id — r.id is the SAME id
  // the caller passed, so their handle keeps working. Say so in the result.
  return { success: true, action: 'apply_style', id: r.id, style: r.style, layers: r.layers, palette: r.palette, bounds: r.bounds };
})();`.trim();
      }
      case 'set_font_axes': {
        return `
// Variable-font axes (standard trio: weight/width/slant — Canvas 2D has no custom axes)
(function() {
  if (typeof app.setFontAxes !== 'function') { return { success: false, error: 'app.setFontAxes unavailable — update FxTool to a variable-font build' }; }
  const r = app.setFontAxes(${S(input.itemId)}, ${S(input.axes)});
  if (!r || !r.ok) { return { success: false, error: (r && r.error) || 'axes failed' }; }
  // rejected is the interesting half: an axis silently ignored is the failure
  // mode this surface exists to prevent. And NOTHING applied while something
  // was rejected is not a success — it is the call doing nothing under a
  // success, which is the same shape as an empty batch reporting ok.
  const _applied = r.applied || {};
  const _rejected = r.rejected || [];
  const _appliedCount = Array.isArray(_applied) ? _applied.length : Object.keys(_applied).length;
  if (_appliedCount === 0 && _rejected.length) {
    return { success: false, action: 'set_font_axes', applied: _applied, rejected: _rejected,
      error: 'no axis was applied. The font does not have: ' + _rejected.join(', ')
        + (r.note ? '. ' + r.note : '') };
  }
  return { success: true, action: 'set_font_axes', applied: _applied, rejected: _rejected,
    ...(r.note ? { note: r.note } : {}) };
})();`.trim();
      }
      // 'list' is the spelling pinepaper_text_effect uses for the same action,
      // accepted here so moving between the two tools does not dead-end.
      case 'list':
      case 'list_styles': {
        return `
// Text styles + palettes + font axes — the picker surface
(function() {
  if (typeof app.listTextStyles !== 'function') { return { success: false, error: 'app.listTextStyles unavailable — update FxTool to a text-styles build' }; }
  return {
    success: true,
    styles: app.listTextStyles(),
    palettes: typeof app.listTextPalettes === 'function' ? app.listTextPalettes() : [],
    fontAxes: typeof app.listFontAxes === 'function' ? app.listFontAxes() : null,
  };
})();`.trim();
      }

      case 'cursive':
        return `
// Text: write it as STROKED handwriting — a path, not a glyph
(function() {
  if (typeof app.createCursiveText !== 'function') { return { success: false, error: 'app.createCursiveText unavailable — update FxTool' }; }
  // createCursiveText answers { items, group, totalWidth, bounds } — not an
  // item — so reading .data.id off the answer returned no id, every time. The
  // group is registered only on one of its two branches; the other is
  // registered here so the caller always gets an addressable id.
  // nib goes to the engine as a boolean or a tuning object. A STRING is
  // truthy there, so 'monoline' would have selected the broad nib (D31).
  const r = app.createCursiveText(${S(input.text)}, ${S(cursiveEngineOptions(input.cursiveOptions))});
  const g = r && (r.group || (r.data ? r : null));
  if (!g) { return { success: false, error: 'the cursive text produced no path' }; }
  let itemId = g.data && (g.data.id || g.data.registryId);
  if (!itemId && app.itemRegistry && typeof app.itemRegistry.register === 'function') {
    itemId = app.itemRegistry.register(g, 'cursiveText', { content: ${S(input.text)} }, 'user');
  }
  if (!itemId) { return { success: false, error: 'the cursive text was drawn but not registered — no usable item id.' }; }
  return { success: true, itemId: itemId, strokes: (r.items || []).length, width: r.totalWidth };
})();`.trim();

      case 'wrap':
        return `
// Text: break to a width — reversibly
(function() {
  if (typeof app.wrapText !== 'function') { return { success: false, error: 'app.wrapText unavailable — update FxTool' }; }
  // Upright for the measure, then turned back (WRAPROT170): see UPRIGHT_OPEN.
  const __ti = typeof app.getItemById === 'function' ? app.getItemById(${S(input.itemId)}) : null;
  ${UPRIGHT_OPEN('__ti')}
  let r = null;
  try { r = app.wrapText(__ti || ${S(input.itemId)}, ${S(input.maxWidth)}); } finally { ${UPRIGHT_CLOSE('__ti')} }
  if (!r || r.ok === false) { return { success: false, error: (r && r.error) || 'that item could not be wrapped' }; }
  return { success: true, ...r };
})();`.trim();

      case 'unwrap':
        return `
// Text: restore the single line wrap replaced
(function() {
  if (typeof app.unwrapText !== 'function') { return { success: false, error: 'app.unwrapText unavailable — update FxTool' }; }
  // 'not wrapped' is the engine's own refusal and is more useful than
  // anything this layer could infer, so it is passed through.
  const r = app.unwrapText(${S(input.itemId)});
  if (!r || r.ok === false) { return { success: false, error: (r && r.error) || 'that item is not wrapped' }; }
  return { success: true, ...r };
})();`.trim();

      case 'to_collage':
        return `
// Text: turn an EXISTING text item into a letter collage, in place
(function() {
  if (typeof app.convertTextToCollage !== 'function') { return { success: false, error: 'app.convertTextToCollage unavailable — update FxTool' }; }
  const item = app.getItemById ? app.getItemById(${S(input.itemId)}) : null;
  if (!item) { return { success: false, error: 'no such item: ' + ${S(input.itemId)} }; }
  // Returns null when there is no letterCollage subsystem — a bare null that
  // would otherwise read as "the conversion did nothing to your text".
  const r = app.convertTextToCollage(item, ${S(input.text ?? null)} || item.content, ${S(input.collageOptions ?? {})});
  if (!r) { return { success: false, error: 'the collage system is unavailable in this build, so the text was left as it was' }; }
  // A summary, not the collage's Paper group (that was a raw dump, gate run 3).
  ${REG_ID_JS}
  const __g = (r && (r.group || r.item)) || (r && typeof r.className === 'string' ? r : null);
  return { success: true, itemId: __g ? __ppRegId(__g) : null, letters: __g && __g.children ? __g.children.length : undefined,
    bounds: __g && __g.bounds ? { x: __g.bounds.x, y: __g.bounds.y, width: __g.bounds.width, height: __g.bounds.height } : undefined };
})();`.trim();
    }
  }

  /**
   * pinepaper_text_effect — the 37 character-level text effects.
   *
   * `applyTextEffect` is ASYNC (it lazy-`import()`s the effects chunk), so this
   * emits an async IIFE — a sync wrapper would hand the bridge a pending
   * Promise instead of the result.
   *
   * The returned `items` are live Paper objects and cannot cross the bridge;
   * only ids/count/duration are forwarded. `ids` is the whole handle set the
   * caller now has, since the source item is gone.
   */
  /**
   * pinepaper_relight — FxTool D5's relight post pass over the 3D world layer.
   * The rig is not saved with the project, GIF / APNG are not relit, and it
   * costs ~0.42 s per 1080p frame on the CPU, so a set says what an export
   * will pay.
   */
  /**
   * pinepaper_choreograph (D67). The compiler runs IN THE STUDIO, serialised
   * by toString, because the track depends on the actor's live size, scale,
   * rotation and the export frame. Merged into the actor's track, read back
   * the way keyframe_animate reads its own.
   */
  generateChoreograph(input: ChoreographInput): string {
    const S = (v: unknown) => JSON.stringify(v);
    const id = S(input.itemId);
    return `
// Choreograph ${oneLine(input.beats.length)} beat(s) for ${oneLine(input.itemId)}
(function() {
  const __it = (app.getItemById && app.getItemById(${id}))
    || (app.itemRegistry && app.itemRegistry.get && (app.itemRegistry.get(${id}) || {}).item);
  if (!__it || !__it.bounds) { return { success: false, error: ${id} + ' is not on the canvas — check the id with pinepaper_get_items.' }; }
  const __sc = __it.scaling || { x: 1, y: 1 };
  const __b = __it.bounds;
  const __baked = (__it.data && typeof __it.data._bakedRotation === 'number') ? __it.data._bakedRotation : 0;
  ${authoringFrameJs('__fr')}
  const __frame = { x: __fr.x || 0, y: __fr.y || 0, width: __fr.width, height: __fr.height };
  // THE ACTOR AT THE FIRST BEAT, not where the playhead left it (B154 /
  // HOOKCLOCK3). Live values of a keyframed item depend on the playhead, so a
  // second call anchored at +0 / +57 / +22 / +43 px from session to session
  // and multiplied scales the first track had applied. app.poseAt (FxTool,
  // claude/engine-core-queue) answers at a track time; older studios fall back
  // to the live read.
  const __at0 = ${S(Math.min(...input.beats.map((b: any) => Number(b && b.at) || 0)))};
  // A track that already keys the beat properties defines the pose before the
  // first beat; the B109 hold key at 0 would overwrite its key there. A track
  // of other properties (a colour) still needs the hold key.
  const __beatProps = ['x', 'y', 'scaleX', 'scaleY', 'scale', 'rotation', 'opacity', 'position'];
  const __hasTrack = !!(__it.data && Array.isArray(__it.data.keyframes) && __it.data.keyframes.some(function (k) {
    return Object.keys((k && k.properties) || {}).some(function (p) { return __beatProps.indexOf(p) >= 0; });
  }));
  let __pose = null;
  let __poseErr = null;
  if (typeof app.poseAt === 'function') {
    try { __pose = app.poseAt(__it, __at0); } catch (e) { __poseErr = (e && e.message) || String(e); }
    if (__pose && !(isFinite(__pose.x) && isFinite(__pose.y) && __pose.width > 0 && __pose.height > 0)) __pose = null;
  }
  const __anchorWarnings = [];
  if (!__pose && __hasTrack) {
    __anchorWarnings.push((__poseErr ? 'app.poseAt failed (' + __poseErr + ')' : 'this studio has no app.poseAt')
      + ', so the beats start from the actor\\'s LIVE transform, which on a keyframed actor is wherever the playhead left it: the first move can jump. Update the studio, or seek to ' + __at0 + ' s before choreographing.');
  }
  if (!__pose && __it.className === 'Raster' && ${S(input.beats.some((b: any) => b && b.verb === 'roll'))}) {
    __anchorWarnings.push((__poseErr ? 'app.poseAt failed' : 'this studio has no app.poseAt')
      + ', so the roll turns on the picture\\'s half-box, not its drawn radius: a picture with a transparent margin slides as it rolls.');
  }
  if (__it.data && __it.data.characterRig && !(__pose && __pose.feetBelow > 0)) {
    __anchorWarnings.push('this studio does not report the character\\'s whole figure (app.poseAt feetBelow), so the beats are sized on the root item (the torso): default heights and arcs come out about a third of the figure\\'s, and a squash plants the torso, not the feet. Update the studio, or give height / arc in px.');
  }
  const __actor = __pose
    ? { x: __pose.x, y: __pose.y, w: __pose.width, h: __pose.height, sx: __pose.scaleX || 1, sy: __pose.scaleY || 1, rot: isFinite(__pose.rotation) ? __pose.rotation : (__it.rotation || 0) + __baked, hasTrack: __hasTrack,
        rollRadius: __pose.drawnHeight ? __pose.drawnHeight / 2 : undefined,
        // A character root: the whole figure's reach (SQUASHRIG37 / CHOREOHEIGHT37). width/height are the torso's.
        feetBelow: __pose.feetBelow, headAbove: __pose.headAbove, leftOf: __pose.leftOf, rightOf: __pose.rightOf }
    : { x: __it.position.x, y: __it.position.y,
      w: __b.width / (Math.abs(__sc.x) || 1), h: __b.height / (Math.abs(__sc.y) || 1),
      sx: __sc.x || 1, sy: __sc.y || 1, rot: (__it.rotation || 0) + __baked, hasTrack: __hasTrack };
  const __r = (${compileChoreography.toString()})(__actor, __frame, ${S(input.beats)});
  if (__r.error) { return { success: false, itemId: ${id}, error: __r.error }; }
  const __prev = (__it.data && Array.isArray(__it.data.keyframes)) ? __it.data.keyframes : [];
  const __prevTimes = __prev.map(function (k) { return k && k.time; });
  const __ours = ['x', 'y', 'scaleX', 'scaleY', 'rotation', 'opacity'];
  const __other = __prev.reduce(function (acc, k) { Object.keys((k && k.properties) || {}).forEach(function (p) { if (__ours.indexOf(p) < 0 && acc.indexOf(p) < 0) acc.push(p); }); return acc; }, []);
  app.addAnimation(${id}, __r.keyframes, { duration: Math.max(__r.end, __prev.reduce(function (m, k) { return Math.max(m, (k && k.time) || 0); }, 0)), loop: false, mode: 'merge', timeUnits: 'seconds' });
  const __now = (__it.data && Array.isArray(__it.data.keyframes)) ? __it.data.keyframes.map(function (k) { return k && k.time; }) : [];
  const __warnings = __anchorWarnings.concat(__r.warnings || []);
  if (__prevTimes.length && !__prevTimes.every(function (t) { return __now.indexOf(t) >= 0; })) {
    __warnings.push('this studio replaced the existing track of the actor (' + __prevTimes.length + ' key(s)) instead of merging: put the other keys in after choreographing.');
  }
  if (__other.length) {
    __warnings.push('the actor already animates ' + __other.join(', ') + '; the beat keys leave those out, which the engine can break at the beat keys. Re-key ' + __other.join(', ') + ' with every key carrying them, after choreographing.');
  }
  // The centre point: a figure that is only partly cut off is named by its own warning, with the fix.
  if (__r.final && (__r.final.centreOnScreen === undefined ? !__r.final.onScreen : !__r.final.centreOnScreen)) __warnings.push('after the last beat the actor is off screen at [' + __r.final.x + ', ' + __r.final.y + '].');
  if (__fr.unbounded && __warnings.some(function (w) { return /off screen/.test(w); })) __warnings.push('the canvas is unbounded, so it has no fixed frame: on-screen was checked against its nominal ' + __fr.width + 'x' + __fr.height + ' artboard. Set a canvas size or preset to fix the frame.');
  const __res = { success: true, itemId: ${id}, beats: ${input.beats.length}, keyframes: __r.keyframes.length, duration: __r.end, final: __r.final, ...(__r.defaultsUsed ? { defaultsUsed: __r.defaultsUsed } : {}) };
${input.sound ? `  // SOUND ON THE ACTION (D68): one placed sound per moment the motion makes —
  // pop, launch, contact, shake — loud as the moment is strong. A sound that
  // does not place is reported; it never undoes the motion.
  const __map = Object.assign({ pop: 'pop', whoosh: 'whoosh', contact: 'tom', shake: 'hat' }, ${S(typeof input.sound === 'object' ? Object.fromEntries(Object.entries(input.sound).filter(([k]) => k !== 'gain')) : {})});
  const __gain = ${S(typeof input.sound === 'object' && input.sound.gain !== undefined ? input.sound.gain : 0.8)};
  const __sounds = [];
  const __silent = [];
  if (typeof app.createSound !== 'function' || (typeof app.sfxSpec !== 'function' && typeof app.percussionSpec !== 'function')) {
    __warnings.push('no sound was placed: this studio cannot place synthesized sounds (app.createSound / sfxSpec). The motion is written.');
  } else {
    (__r.events || []).forEach(function (e) {
      const name = __map[e.kind];
      if (name === false || name === undefined) return;
      const base = (typeof app.sfxSpec === 'function' && app.sfxSpec(name)) || (typeof app.percussionSpec === 'function' && app.percussionSpec(name));
      if (!base) { if (__silent.indexOf(name) < 0) __silent.push(name); return; }
      const spec = Object.assign({}, base, { gain: Math.round(((base.gain || 0.8) * __gain * (0.35 + 0.65 * e.strength)) * 1000) / 1000 });
      // MP4 (AAC) encoder priming swallows the first ~50 ms of audio, and this
      // muxer writes no edit list (the engine reports audio_lead_trimmed): a pop
      // at 0 s exported as silence (prod retest of D68). 60 ms later is in sync
      // to the eye and audible in every format.
      const at = e.time < 0.06 ? 0.06 : e.time;
      const it = app.createSound(spec, { startTime: at, duration: spec.duration || 0.5 });
      if (it && it.data) __sounds.push(Object.assign({ t: at, kind: e.kind, sound: name, itemId: it.data.id }, at !== e.time ? { movedFrom: e.time } : {}));
    });
    if (__silent.length) __warnings.push('not in the sound catalogue, so silent: ' + __silent.join(', ') + ' (pinepaper_sound list_sfx / list_percussion for the names).');
  }
  __res.sounds = __sounds;
` : ''}
  if (__warnings.length) __res.warnings = __warnings;
  return __res;
})();`.trim();
  }

  /**
   * pinepaper_morph_sequence (D73): ONE element through N states — R8's pill →
   * input → dot → grid → composer → orb. The engine already chains morphs_to
   * on one shape (per-relation state since gap 2.27); what a model could not
   * do was time the chain, make the reference shapes, and ride the camera on
   * the same curve. Compiled here to that chain, a camera track and sounds.
   */
  generateMorphSequence(input: MorphSequenceInput): string {
    const S = (v: unknown) => JSON.stringify(v);
    // hideTarget (HIDETARGET, mcp-cloud #44): per state, else the call's, else true (the reference is hidden, as
    // before). morphs_to reads it: false keeps a named target on screen.
    const states = [...input.states].sort((a, b) => a.at - b.at).map((st) => ({ at: st.at, duration: st.duration ?? 0.8, to: st.to ?? null, shape: st.shape ?? null,
      hideTarget: st.hideTarget !== undefined ? st.hideTarget : (input.hideTarget !== undefined ? input.hideTarget : true) }));
    const cam = input.camera === true ? { fill: 0.45 } : (input.camera || null);
    const sound = input.sound === true ? 'whoosh' : (input.sound || null);
    return `
// Morph sequence: ${oneLine(states.length)} state(s)
(function() {
  const src = app.getItemById && app.getItemById(${S(input.itemId)});
  if (!src) { return { success: false, error: ${S(input.itemId)} + ' is not on the canvas.' }; }
  if (typeof app.addRelation !== 'function') { return { success: false, error: 'this studio cannot add relations.' }; }
  const states = ${S(states)};
  const done = [];
  for (let i = 0; i < states.length; i++) {
    const st = states[i];
    let tid = st.to;
    if (!tid) {
      const p = Object.assign({}, st.shape.properties || {}, { x: st.shape.position.x, y: st.shape.position.y });
      const made = app.create(st.shape.itemType, p);
      if (made) { made.visible = false; }
      tid = made && made.data && made.data.registryId;
      if (!tid) { return { success: false, error: 'state ' + i + ': could not make the ' + st.shape.itemType + ' reference shape', states: done }; }
    } else if (!(app.getItemById && app.getItemById(tid))) {
      return { success: false, error: 'state ' + i + ': ' + tid + ' is not on the canvas', states: done };
    }
    const ok = app.addRelation(${S(input.itemId)}, tid, 'morphs_to', { duration: st.duration, delay: st.at, easing: ${S(input.easing ?? 'easeInOut')}, hideTarget: st.hideTarget !== false });
    if (ok === false) { return { success: false, error: 'state ' + i + ': the studio refused the morph into ' + tid, states: done }; }
    done.push({ at: st.at, duration: st.duration, targetId: tid });
  }
  const res = { success: true, itemId: ${S(input.itemId)}, states: done, end: done[done.length - 1].at + done[done.length - 1].duration };
  const n = app.getRelations ? app.getRelations(${S(input.itemId)}, 'morphs_to').length : null;
  if (n !== null && n < done.length) res.warning = 'only ' + n + ' of ' + done.length + ' morphs are on the element.';
${cam ? `  // The camera rides the SAME timing: framing each state as its morph lands.
  {
    ${authoringFrameJs('fr')}
    const fill = ${S(cam.fill ?? 0.45)};
    const frameOf = function (it) { const b = it.bounds; return { focus: [b.center.x, b.center.y], zoom: Math.max(0.2, Math.min(8, fill * Math.min(fr.width / Math.max(1, b.width), fr.height / Math.max(1, b.height)))) }; };
    const f0 = frameOf(src);
    const kfs = [{ time: 0, zoom: f0.zoom, focus: f0.focus }];
    done.forEach(function (d) {
      const t = app.getItemById(d.targetId);
      const f = frameOf(t);
      const prev = kfs[kfs.length - 1];
      // A camera key's easing shapes the move LEAVING it (measured 2026-11-28), so it sits on the hold key the
      // move starts from. On the arriving key it shaped the next hold, and every camera move drew linear.
      kfs.push({ time: d.at, zoom: prev.zoom, focus: prev.focus, easing: ${S((cam as { easing?: string }).easing ?? 'easeInOut')} });
      kfs.push({ time: d.at + d.duration, zoom: f.zoom, focus: f.focus });
    });
    // The SAME door pinepaper_camera_animate uses: app.camera.animate where the
    // build has it, else the camera_animates relation — prod has only the
    // relation, and probing app.camera.animate alone reported "no camera" there.
    const r = app.camera && app.camera.animate
      ? app.camera.animate(kfs, res.end, false, 0, {})
      : app.addRelation('camera', 'camera', 'camera_animates', { keyframes: kfs, duration: res.end, loop: false, delay: 0 });
    // Read the track back where the engine keeps it.
    const rr = app.relationRegistry;
    const written = rr && rr.getCameraAnimationParams ? rr.getCameraAnimationParams() : null;
    if (r === false || (rr && rr.getCameraAnimationParams && !written)) {
      res.warning = (res.warning ? res.warning + ' ' : '') + 'the camera track was not written; the morphs run without it.';
    } else {
      res.camera = { keyframes: kfs.length };
    }
  }
` : ''}${sound ? `  // A sound on each morph (D68's placement, with its MP4-lead nudge).
  const base = (app.sfxSpec && app.sfxSpec(${S(sound)})) || (app.percussionSpec && app.percussionSpec(${S(sound)}));
  if (base && app.createSound) {
    res.sounds = done.map(function (d) { const at = d.at < 0.06 ? 0.06 : d.at; const it = app.createSound(Object.assign({}, base), { startTime: at, duration: base.duration || 0.5 }); return { t: at, itemId: it && it.data && it.data.id }; });
  } else { res.warning = (res.warning ? res.warning + ' ' : '') + ${S(`no sound placed: ${sound} is not in the catalogue, or this studio cannot place sounds.`)}; }
` : ''}  return res;
})();`.trim();
  }

  /**
   * pinepaper_original_character (D66): app.createCharacter and its schema
   * helpers. The helpers read the SAME table the validator uses, so a model
   * reads the legal values (describe) before it guesses; a wrong one is
   * refused by name and nothing is drawn.
   */
  generateOriginalCharacter(input: OriginalCharacterInput): string {
    const S = (v: unknown) => JSON.stringify(v);
    const guard = `if (typeof app.createCharacter !== 'function') { return { success: false, error: 'this studio has no original characters (app.createCharacter) — it predates FxTool D66.' }; }`;
    switch (input.action) {
      case 'bases':
        return `(function() {\n  ${guard}\n  return { success: true, action: 'bases', bases: app.listCharacterBases() };\n})();`;
      case 'describe':
        return `(function() {\n  ${guard}\n  return { success: true, action: 'describe', schema: app.describeCharacterVariantSchema(${input.base ? S(input.base) : ''}) };\n})();`;
      case 'random':
        return `(function() {\n  ${guard}\n  const r = app.randomCharacterVariant(${S(input.base)}, ${S(input.seed)}${input.fixed ? `, { fixed: ${S(input.fixed)} }` : ''});\n  if (!r || r.ok === false) return { success: false, action: 'random', error: (r && r.errors && r.errors.join('; ')) || 'no variant' };\n  return { success: true, action: 'random', base: ${S(input.base)}, seed: ${S(input.seed)}, variant: r.variant };\n})();`;
      default: {
        const spec = { base: input.base, ...(input.variant ? { variant: input.variant } : {}), ...(input.at ? { x: input.at.x, y: input.at.y } : {}),
          ...(input.height !== undefined ? { height: input.height } : {}), ...(input.scale !== undefined ? { scale: input.scale } : {}), ...(input.rig !== undefined ? { rig: input.rig } : {}) };
        return `
// Original character: create
(async function() {
  ${guard}
  const r = await app.createCharacter(${S(spec)});
  if (!r || r.ok === false) return { success: false, action: 'create', errors: (r && r.errors) || [], error: (r && r.errors && r.errors.join('; ')) || 'the character was refused' };
  return { success: true, action: 'create', itemId: r.id, rigId: r.rigId, parts: r.parts, name: r.name, base: r.base, look: r.look, variant: r.variant };
})();`.trim();
      }
    }
  }

  /**
   * Character tool aliases (pinepaper_create_character, pinepaper_character_action, pinepaper_character_pose)
   * Routing on-device / local model calls cleanly to the engine.
   */
  /**
   * pinepaper_create_character's last door: no layered bundle, and no concept the design graph can draw. It used to
   * draw a purple placeholder circle and say success. It now makes a RIGGED character (app.createCharacter), the
   * owner's rule for anything that should move: a base named outright, or one mapped from the request (a pigeon is
   * a bird, a kitten a cat, a hero a person). A request that maps to no rigged base is refused with the five, never
   * fitted onto the nearest rig in silence (a dog on the cat rig is a product call, not this function's).
   */
  generateCreateCharacter(input: CreateCharacterInput): string {
    const S = (v: unknown) => JSON.stringify(v);
    const asked = String(input.base || input.preset || input.concept || '').trim();
    const word = asked.replace(/^pp:/i, '').toLowerCase();
    const MAP: Array<[RegExp, string]> = [
      [/^(person|people|human|character|child|kid|hero|heroine|man|woman|boy|girl|figure|adult|player)$/, 'person'],
      [/^(robot|bot|android|mech|droid|cyborg)$/, 'robot'],
      [/^(cat|kitten|kitty|feline)$/, 'cat'],
      [/^(bird|pigeon|crow|raven|sparrow|parrot|robin|owl|seagull|gull|finch|duck|chick)$/, 'bird'],
      [/^(blob|slime|jelly)$/, 'blob'],
    ];
    // An explicit base goes to the studio as written (it refuses an unknown one with its list); a concept is mapped.
    const base = input.base ? String(input.base) : (!word ? 'person' : (MAP.find(([re]) => re.test(word)) || [null, null])[1]);
    if (!base) {
      return `(function() { return { success: false, error: ${S(`no rigged character fits "${asked}": the rigged bases are person, robot, cat, bird and blob. Pass base: one of those (with variant for its look), or for a figure that does not need to move, a concept pinepaper_query_ontology lists.`)} }; })();`;
    }
    const spec: Record<string, unknown> = { base };
    if (typeof input.x === 'number') spec.x = input.x;
    if (typeof input.y === 'number') spec.y = input.y;
    if (typeof input.scale === 'number') spec.scale = input.scale;
    if (input.variant) spec.variant = input.variant;
    if (input.name) spec.name = input.name;
    const mapped = input.base ? null : (word ? { from: asked, to: base } : null);
    return `
// Create a rigged character (base ${oneLine(base)})
(async function() {
  // @engine-methods createCharacter
  if (typeof app.createCharacter !== 'function') { return { success: false, error: 'this studio has no rigged characters (app.createCharacter): update PinePaper Studio' }; }
  const r = await app.createCharacter(${S(spec)});
  if (!r || r.ok === false) { return { success: false, error: (r && Array.isArray(r.errors) && r.errors.join('; ')) || (r && r.reason) || 'the studio made no character from that spec' }; }
  if (app.historyManager) app.historyManager.saveState();
  return { success: true, characterId: ${S(input.characterId || input.name || null)} || r.id, itemId: r.id, rigId: r.rigId || null, base: r.base || ${S(base)}, parts: r.parts${mapped ? `, baseFrom: ${S(mapped)}` : ''},
    ...(r.rigId ? {} : { warning: 'the character was drawn but its rig failed, so it cannot walk, pose or act: treat it as still artwork' }),
    note: 'y is where the feet stand' };
})();`.trim();
  }

  generateCharacterAction(input: CharacterActionInput): string {
    const S = (v: unknown) => JSON.stringify(v);
    const targetId = input.characterId || input.itemId;
    const act = String(input.action || 'walk').toLowerCase();
    const speed = input.speed || 100;

    return `
// Character Action
(function() {
  const targetId = ${S(targetId)};
  const act = ${S(act)};
  const speed = ${speed};

  const charItem = targetId
    ? (app.getItemById(targetId) || (app.getAllItems && app.getAllItems().find(i => (i.data && i.data.characterId === targetId) || i.name === targetId)))
    : (app.selectedItems && app.selectedItems[0]);

  if (!charItem) {
    return { success: false, error: 'Character not found: ' + targetId };
  }

  const itemId = charItem.id || (charItem.data && charItem.data.id) || targetId;
  const skelId = (charItem.data && charItem.data.characterId) ? 'character_' + charItem.data.characterId : null;

  // WHAT WAS APPLIED, NOT ASSUMED. A concept character (pinepaper_character) has parts and keyframes but no
  // skeleton, so the skeleton branch did nothing and the call still said success.
  const rs = app.riggingSystem;
  const hasSkeleton = !!(skelId && rs && rs.skeletons && rs.skeletons.has(skelId));
  const applied = [];
  if (act === 'walk' || act === 'run' || act === 'locomotion') {
    if (typeof app.addRelation === 'function' && app.addRelation(itemId, null, 'locomotion', { skeletonId: skelId, speed: speed, cycleDistance: 150 })) applied.push('locomotion relation');
  } else if (hasSkeleton && typeof rs.applyBoneAngles === 'function') {
    rs.applyBoneAngles(skelId, { spine: 0.1, left_arm: -0.5, right_arm: 0.5 });
    if (typeof rs.solveFK === 'function') rs.solveFK(skelId);
    applied.push('bone angles');
  }

  if (typeof app.animate === 'function' && (act === 'wave' || act === 'dance' || act === 'jump' || act === 'idle')) {
    app.animate(charItem, { animationType: act === 'jump' ? 'bounce' : (act === 'idle' ? 'breathe' : 'wobble') });
    applied.push('whole-figure ' + (act === 'jump' ? 'bounce' : (act === 'idle' ? 'breathe' : 'wobble')));
  }

  if (app._scheduleRepaint) app._scheduleRepaint();
  const note = hasSkeleton ? null : 'this character has no skeleton (a concept character is parts and keyframes), so bone actions and rigging calls on it act on nothing' + (applied.length ? '; what ran: ' + applied.join(', ') : '') + '. For a figure that walks, poses and acts, make it with pinepaper_original_character (rigged); pinepaper_character directs a concept through its channels (beats).';
  if (!applied.length) return { success: false, characterId: targetId || itemId, action: act, error: note || ('nothing was applied for action ' + act) };
  return { success: true, characterId: targetId || itemId, action: act, applied: applied, skeleton: hasSkeleton, ...(note ? { warning: note } : {}) };
})();`.trim();
  }

  generateCharacterPose(input: CharacterPoseInput): string {
    const S = (v: unknown) => JSON.stringify(v);
    const targetId = input.characterId || input.itemId;
    const expr = String(input.expression || 'smile').toLowerCase();
    const duration = input.duration !== undefined ? input.duration : null;
    const interval = input.interval !== undefined ? input.interval : null;

    return `
// Character Pose / Expression
(function() {
  const targetId = ${S(targetId)};
  const expr = ${S(expr)};

  const charItem = targetId
    ? (app.getItemById(targetId) || (app.getAllItems && app.getAllItems().find(i => (i.data && i.data.characterId === targetId) || i.name === targetId)))
    : (app.selectedItems && app.selectedItems[0]);

  if (!charItem) {
    return { success: false, error: 'Character not found: ' + targetId };
  }

  const itemId = charItem.id || (charItem.data && charItem.data.id) || targetId;

  // Touch riggingSystem first to ensure expression rules are initialized
  const rs = app.riggingSystem;
  if (typeof app.addRelation === 'function') {
    app.addRelation(itemId, null, 'expresses', {
      expression: expr,
      duration: ${duration === null ? 'null' : duration},
      interval: ${interval === null ? 'null' : interval},
    });
  }

  if (app._scheduleRepaint) app._scheduleRepaint();
  return { success: true, characterId: targetId || itemId, expression: expr };
})();`.trim();
  }

  /**
   * pinepaper_look (D64): one look over an item, a subtree or the whole scene
   * — ids, keys and relations kept, removable pixel for pixel. Every apply
   * carries the look's own FIDELITY grade, and anything below 'convincing'
   * says so in the reply, so a weak approximation is never handed over as
   * the finished style.
   */
  generateLook(input: LookInput): string {
    const S = (v: unknown) => JSON.stringify(v);
    const guard = `if (typeof app.applyLook !== 'function') { return { success: false, error: 'this studio has no looks (app.applyLook) — it predates FxTool D64.' }; }`;
    const target = S(input.target ?? 'scene');
    switch (input.action) {
      case 'list':
        return `(function() {\n  ${guard}\n  return { success: true, action: 'list', looks: app.listLooks(), note: 'fidelity is the engine grade: native (the medium itself), faithful (close, approximations named), impression (an evocation, not the real style). Describe one before promising it.' };\n})();`;
      case 'describe':
        return `(function() {\n  ${guard}\n  const r = app.describeLook(${S(input.look)});\n  if (!r || r.ok === false) return { success: false, action: 'describe', error: (r && r.error) || 'unknown look', known: r && r.known };\n  return { success: true, action: 'describe', fidelity: r.look && r.look.fidelity, approximations: (r.look && r.look.approximations) || [], recipe: r.look, enginePaths: r.enginePaths, sceneOnly: r.sceneOnly };\n})();`;
      case 'get':
        return `(function() {\n  ${guard}\n  return { success: true, action: 'get', target: ${target}, look: app.getLook(${target}) || null };\n})();`;
      case 'remove':
        return `
// Look: remove (restores what was there)
(async function() {
  ${guard}
  const r = await app.removeLook(${target});
  if (!r || r.ok === false) return { success: false, action: 'remove', error: (r && r.error) || 'nothing to remove' };
  return { success: true, action: 'remove', target: ${target}, removed: r.removed, scene: r.scene, ...(typeof app._applySkewKeyframePose !== 'function' ? { note: 'this studio restores colours, strokes, shadows, fonts and pixels when a look is removed, not geometry; it has been measured leaving a multi-part character rig about 1 px off its pose (LOOKRESTORE). Check the pose if pixel-exact alignment matters, or update the studio.' } : {}) };
})();`.trim();
      case 'grid':
        return `
// Look: a contact sheet of looks over the current scene
(async function() {
  ${guard}
  const r = await app.renderLookGrid(${input.looks ? S(input.looks) : 'undefined'}, ${S({ ...(input.cols ? { cols: input.cols } : {}), ...(input.cellWidth ? { cellWidth: input.cellWidth } : {}), ...(input.t !== undefined ? { t: input.t } : {}) })});
  if (!r || r.ok === false || !r.dataURL) return { success: false, action: 'grid', error: (r && r.error) || 'the grid did not render' };
  return { success: true, action: 'grid', data: r.dataURL, mimeType: 'image/png', cells: (r.cells || []).map(function (c) { return { id: c.id, name: c.name, fidelity: c.fidelity }; }), cols: r.cols, rows: r.rows };
})();`.trim();
      default: {
        const opts = input.scope ? { scope: input.scope } : {};
        return `
// Look: apply
(async function() {
  ${guard}
  const d = app.describeLook(${S(input.look)});
  const r = await app.applyLook(${target}, ${S(input.look)}, ${S(opts)});
  if (!r || r.ok === false) return { success: false, action: 'apply', error: (r && r.error) || 'the look was refused', known: r && r.known };
  const fidelity = (d && d.look && d.look.fidelity) || (r.look && r.look.fidelity) || null;
  const res = { success: true, action: 'apply', target: ${target}, look: r.look && (r.look.id || r.look.name), fidelity: fidelity,
    restyled: r.restyled, texts: r.texts, images: r.images, brushed: r.brushed, keyframes: r.keyframes, filters: r.filters, ids: r.ids,
    approximations: r.approximations || [], warnings: r.warnings || [] };
  // filters lists the SCENE filters a look added. On an item or subtree the same effects are drawn as passes over
  // that item's own raster, which the reply left out: a subtree apply answered filters: [] while the frame was
  // pixelated (LOOKFILT37). Both are passed on, with what a scene-only effect was skipped for.
  if (r.scope) res.scope = r.scope;
  if (Array.isArray(r.rasterPasses) && r.rasterPasses.length) {
    res.rasterPasses = r.rasterPasses;
    if (typeof r.rasterRoots === 'number') res.rasterRoots = r.rasterRoots;
    if (!Array.isArray(res.filters) || !res.filters.length) res.filtersNote = 'filters lists scene-wide filters only. This look drew ' + r.rasterPasses.join(', ') + ' as passes over the raster of the target itself (rasterPasses), which is why filters is empty.';
  }
  if (Array.isArray(r.sceneOnlySkipped) && r.sceneOnlySkipped.length) res.sceneOnlySkipped = r.sceneOnlySkipped;
  if (typeof r.figureParts === 'number') res.figureParts = r.figureParts;
  // The engine's grades: native (the medium itself), faithful (close, with
  // named approximations), impression (an evocation), custom (an ad-hoc spec).
  const __approx = (res.approximations && res.approximations.length) ? res.approximations.join('; ') : '';
  if (fidelity === 'impression') {
    res.warning = 'this look is an IMPRESSION of the style (the engine\\'s grade)' + (__approx ? ' — it approximates: ' + __approx : '') + '. Present it as an approximation of the style, not the finished style.';
  } else if (fidelity === 'faithful' && __approx) {
    res.note = 'a faithful look; what it approximates: ' + __approx + '.';
  } else if (fidelity === 'custom') {
    res.note = 'a custom look spec: the engine has no fidelity grade for it.';
  }
  return res;
})();`.trim();
      }
    }
  }

  /** pinepaper_emitter (D29): create('emitter', spec) / setEmitter(id, patch). */
  generateEmitter(raw: EmitterInput): string {
    const S = jsLiteral;
    const normalized = normalizeEmitterSpec(raw.spec as Record<string, unknown>, raw.action !== 'set');
    const input = { ...raw, spec: normalized.spec } as EmitterInput;
    // A COUNT OVER THE CAP IS SAID (B144). The cap is 10000 a burst on the
    // current studio and was 2000 before it, clamped in silence (2300 drew
    // ~1940). Which applies is read from the spec the studio STORED — its
    // normalised count is what it draws — so the reply names the number
    // actually drawn on whichever studio ran it. Only when nothing can be read
    // back does it fall back to what is known without the studio.
    const checks = emitterCountsToCheck(input.spec);
    const fallback = emitterCountWarnings(input.spec);
    const capFn = checks.length ? `
  function __capWarnings(stored) {
    const checks = ${S(checks)};
    if (!stored || typeof stored !== 'object') return ${S(fallback)};
    const out = [];
    for (const c of checks) {
      const b = c.index === null ? null : (Array.isArray(stored.bursts) ? stored.bursts[c.index] : null);
      const drawn = b && typeof b.count === 'number' ? b.count : stored.count;
      if (typeof drawn !== 'number') return ${S(fallback)};
      if (drawn < c.asked) out.push(c.where + ' ' + c.asked + ' is over this studio\\'s per-burst cap, so it draws ' + drawn + '. Split it into bursts at the same t for more.');
    }
    return out;
  }` : '';
    const fixed = normalized.warnings;
    const capJs = (stored: string) => checks.length || fixed.length
      ? `, ...((function(w) { return w.length ? { warnings: w } : {}; })(${S(fixed)}.concat(${checks.length ? `__capWarnings(${stored})` : '[]'})))`
      : '';
    if (input.action === 'set') {
      return `
// Emitter: change a spec
(function() {
  if (typeof app.setEmitter !== 'function') { return { success: false, error: 'this studio has no emitter item (app.setEmitter) — it predates FxTool D29.' }; }${capFn}
  // set merges the spec's TOP-LEVEL keys; an array it names (bursts) replaces the old one whole (EMSETBURST36).
  const __b0 = (function () { try { const it = app.getItemById(${S(input.itemId)}); const b = it && it.data && it.data.emitter && it.data.emitter.bursts; return Array.isArray(b) ? b.length : null; } catch (_) { return null; } })();
  const r = app.setEmitter(${S(input.itemId)}, ${S(input.spec)});
  if (!r || r.ok === false) { return { success: false, error: (r && r.error) || 'the emitter change was refused' }; }
  const __b1 = r.spec && Array.isArray(r.spec.bursts) ? r.spec.bursts.length : null;
  const __out = { success: true, action: 'set', itemId: ${S(input.itemId)}, spec: r.spec${capJs('r.spec')}${Array.isArray((input.spec as Record<string, unknown> | undefined)?.bursts) ? `,
    burstsReplaced: { before: __b0, after: __b1, note: 'bursts replaces the whole array: the emitter now has only the bursts this call passed. To add one, pass the existing bursts with it.' }` : ''} };
  // Fewer bursts than before is a loss the caller may not have meant, so it is a warning as well as a field.
  if (__b0 !== null && __b1 !== null && __b1 < __b0) {
    __out.warnings = (__out.warnings || []).concat(['bursts was replaced, not merged: the emitter had ' + __b0 + ' burst' + (__b0 === 1 ? '' : 's') + ' and now has ' + __b1 + ', so ' + (__b0 - __b1) + ' earlier burst' + (__b0 - __b1 === 1 ? ' is' : 's are') + ' gone. To add a burst, pass the existing bursts together with the new one.']);
  }
  return __out;
})();`.trim();
    }
    return `
// Emitter: create
(function() {
  if (typeof app.setEmitter !== 'function') { return { success: false, error: 'this studio has no emitter item (app.setEmitter) — it predates FxTool D29.' }; }${capFn}
  const it = app.create('emitter', ${S(input.spec)});
  // A bad spec comes back null with an emitter-invalid warning; the reason
  // reaches this reply through the governor's warnings.
  if (!it) { return { success: false, error: 'the emitter spec was refused' }; }
  const id = it.data && (it.data.registryId || it.data.id);
  if (!id) { return { success: false, error: 'the emitter was made but not registered — no usable id' }; }
  return { success: true, action: 'create', itemId: id${capJs('it.data && it.data.emitter')} };
})();`.trim();
  }

  /** pinepaper_render_hook (D29): drawing saved as source, re-installed on load. */
  generateRenderHook(input: RenderHookInput): string {
    const S = (v: unknown) => JSON.stringify(v);
    const guard = `if (typeof app.registerRenderHook !== 'function') { return { success: false, error: 'this studio has no saved render hooks (app.registerRenderHook) — it predates FxTool D29.' }; }`;
    if (input.action === 'list') {
      return `(function() {\n  ${guard}\n  return { success: true, action: 'list', hooks: app.listRenderHooks() };\n})();`;
    }
    if (input.action === 'unregister') {
      return `(function() {\n  ${guard}\n  const had = app.unregisterRenderHook(${S(input.id)});\n  if (!had) return { success: false, error: 'no render hook ' + ${S(input.id)} };\n  return { success: true, action: 'unregister', id: ${S(input.id)} };\n})();`;
    }
    const spec = { id: input.id, source: input.source, ...(input.layer ? { layer: input.layer } : {}), ...(input.deterministic !== undefined ? { deterministic: input.deterministic } : {}), ...(input.seed !== undefined ? { seed: input.seed } : {}) };
    return `
// Render hook: register (saved as source)
(function() {
  ${guard}
  const r = app.registerRenderHook(${S(spec)});
  if (!r || r.ok === false) { return { success: false, error: (r && r.error) || 'the render hook was refused' }; }
  return { success: true, action: 'register', id: r.id, layer: r.layer, deterministic: r.deterministic, seed: r.seed };
})();`.trim();
  }

  generateRelight(input: RelightInput): string {
    const S = (v: unknown) => JSON.stringify(v);
    const missing = (fn: string) => `if (typeof app.${fn} !== 'function') { return { success: false, action: ${S(input.action)}, error: 'this studio has no relight pass (app.${fn}) — it predates FxTool D5.' }; }`;
    switch (input.action) {
      case 'set': {
        const spec = S({
          ...(input.lights !== undefined ? { lights: input.lights } : {}),
          ...(input.ambient !== undefined ? { ambient: input.ambient } : {}),
          ...(input.strength !== undefined ? { strength: input.strength } : {}),
          ...(input.enabled !== undefined ? { enabled: input.enabled } : {}),
          ...(input.preview !== undefined ? { preview: input.preview } : {}),
        });
        return `
// Relight: set the rig
(function() {
  ${missing('setRelight')}
  const r = app.setRelight(${spec});
  if (!r || r.ok === false) { return { success: false, action: 'set', error: (r && ((r.errors && r.errors.join('; ')) || r.reason)) || 'the relight rig was refused' }; }
  // What an export will pay: ~418 ms per 1920x1080 frame, scaled by pixels.
  const __f = (typeof app.exportFrameRect === 'function' && app.exportFrameRect()) || (app.getCanvasSize && app.getCanvasSize()) || { width: 1920, height: 1080 };
  const __ms = Math.round(418 * (__f.width * __f.height) / (1920 * 1080));
  const res = { success: true, action: 'set', active: r.active, relight: r.relight,
    cost: { msPerFrame: __ms, frame: { width: __f.width, height: __f.height },
      tenSecondsAt30fps: Math.round(__ms * 300 / 1000) + ' s extra' },
    note: 'applied in the preview and in PNG, PDF, MP4 and WebM exports; GIF and APNG are not relit. The rig is NOT saved with the project — set it again after a reload.' };
  if (r.reason) res.reason = r.reason;
  if (r.active === false) res.warning = 'the rig is set but not active' + (r.reason ? ': ' + r.reason : '') + ' — relight needs a 3D world (pinepaper_world3d create).';
  return res;
})();`.trim();
      }
      case 'get':
        return `
// Relight: the current rig
(function() {
  ${missing('getRelight')}
  return Object.assign({ success: true, action: 'get' }, app.getRelight());
})();`.trim();
      case 'clear':
        return `
// Relight: remove the rig
(function() {
  ${missing('clearRelight')}
  const r = app.clearRelight();
  return { success: true, action: 'clear', cleared: !!(r && r.cleared) };
})();`.trim();
      case 'list_lights':
        return `
// Relight: light types
(function() {
  ${missing('listRelightLights')}
  return { success: true, action: 'list_lights', lights: app.listRelightLights() };
})();`.trim();
    }
  }

  /**
   * pinepaper_shader_graph — FxTool D5's JSON pixel graphs. Applying to an
   * item makes a NEW image item and hides the source (one undo step);
   * applying to 'scene' returns the processed frame and changes nothing.
   */
  generateShaderGraph(input: ShaderGraphInput): string {
    const S = (v: unknown) => JSON.stringify(v);
    const ref = input.graph ?? input.graphId;
    const head = `  if (!app.shaderGraph || typeof app.shaderGraph.create !== 'function') { return { success: false, action: ${S(input.action)}, error: 'this studio has no shader graph (app.shaderGraph) — it predates FxTool D5.' }; }`;
    const fail = `(r && ((r.errors && r.errors.join('; ')) || r.reason)) || 'the shader graph call failed'`;
    const body = (() => {
      switch (input.action) {
        case 'node_types': return `  return { success: true, action: 'node_types', nodeTypes: app.shaderGraph.nodeTypes() };`;
        case 'list': return `  const r = app.shaderGraph.list();\n  return { success: true, action: 'list', graphs: (r && r.graphs) || [] };`;
        case 'validate': return `  const r = app.shaderGraph.validate(${S(input.graph)});\n  if (!r || !r.ok) return { success: false, action: 'validate', errors: (r && r.errors) || [], error: ${fail} };\n  return { success: true, action: 'validate', order: r.order };`;
        case 'create': return `  const r = app.shaderGraph.create(${S(input.graph)});\n  if (!r || !r.ok) return { success: false, action: 'create', errors: (r && r.errors) || [], error: ${fail} };\n  return { success: true, action: 'create', graphId: r.id, order: r.order, nodes: r.nodes, replaced: r.replaced };`;
        case 'get': return `  const r = app.shaderGraph.get(${S(input.graphId)});\n  if (!r || !r.ok) return { success: false, action: 'get', error: ${fail} };\n  return { success: true, action: 'get', graph: r.graph };`;
        case 'remove': return `  const r = app.shaderGraph.remove(${S(input.graphId)});\n  if (!r || !r.ok) return { success: false, action: 'remove', error: ${fail} };\n  return { success: true, action: 'remove', removed: r.removed };`;
        case 'apply': {
          const opts = S({ ...(input.keepSource !== undefined ? { keepSource: input.keepSource } : {}), ...(input.asItem !== undefined ? { asItem: input.asItem } : {}) });
          return `  if (typeof app.applyShaderGraph !== 'function') { return { success: false, action: 'apply', error: 'this studio has no app.applyShaderGraph — it predates FxTool D5.' }; }
  const r = await app.applyShaderGraph(${S(input.target)}, ${S(ref)}, ${opts});
  if (!r || !r.ok) return { success: false, action: 'apply', errors: (r && r.errors) || undefined, error: ${fail} };
  if (r.target === 'item') {
    if (!r.id) return { success: false, action: 'apply', error: 'the graph ran but made no item' };
    // The new item's OWN bounds: a bloom with reach (FxTool D60) is larger
    // than its source, centred on it, so the source's bounds are not these.
    const __ne = app.itemRegistry && typeof app.itemRegistry.get === 'function' ? app.itemRegistry.get(r.id) : null;
    const __ni = __ne && __ne.item;
    // An image item made from a data URL decodes ASYNCHRONOUSLY and has 0x0
    // bounds until it does (prod read {width:0, height:0}); wait for it.
    if (__ni && __ni.className === 'Raster' && !__ni.loaded && typeof __ni.once === 'function') {
      await new Promise(function (resolve) { const t = setTimeout(resolve, 5000); __ni.once('load', function () { clearTimeout(t); resolve(); }); });
    }
    const __nb = __ni && __ni.bounds && __ni.bounds.width > 0 ? __ni.bounds : null;
    return { success: true, action: 'apply', target: 'item', itemId: r.id, sourceId: r.sourceId, sourceHidden: r.sourceHidden, graphId: r.graphId, width: r.width, height: r.height,
      ...(__nb ? { bounds: { x: __nb.x, y: __nb.y, width: __nb.width, height: __nb.height } } : {}) };
  }
  const res = { success: true, action: 'apply', target: 'scene', graphId: r.graphId, width: r.width, height: r.height };
  if (r.id) { res.itemId = r.id; } else { res.data = r.dataURL; res.mimeType = 'image/png'; res.note = 'the processed frame; the scene is unchanged. asItem: true adds it as an image item instead.'; }
  return res;`;
        }
      }
    })();
    return `
// Shader graph: ${oneLine(input.action)}
(async function() {
${head}
${body}
})();`.trim();
  }

  /**
   * The medium axis. `list_media` and `resolve` are READS — they exist so an
   * agent can find out what this build can honestly make before it promises a
   * medium in prose, which is the failure the axis was built to prevent.
   */
  generateDesignMedium(input: DesignMediumInput): string {
    const S = (v: unknown) => JSON.stringify(v);
    const wrap = (comment: string, body: string) => `\n// ${comment}\n(function() {\n${body}\n})();`.trim();
    switch (input.action) {
      case 'apply':
        // One engine entry point (FxTool #54): app.applyMedium dispatches to the
        // medium's own method (DesignMedia MEDIA[key].apply) and refuses an absent
        // or brush-only medium with the reason. The Paper item it returns is not
        // passed back (it cannot cross the bridge); its id is.
        return `
// Medium: apply ${oneLine(input.medium)}
(async function() {
  if (typeof app.applyMedium !== 'function') { return { success: false, error: 'app.applyMedium unavailable — update FxTool' }; }
${input.medium === 'ink' && input.options && (input.options as Record<string, unknown>).keepColor && !(input.options as Record<string, unknown>).color ? `  // INKCOLOR (mcp-cloud #30): keepColor keeps the item's colour, but with no
  // color the ink MARKS take the brush default (#16141c). They take the item's
  // own colour instead.
  const __mopts = ${S(input.options)};
  // A studio from FxTool #261 on (which also brought _writeRasterPixels) picks the item's colour itself, gradients
  // and text included, and says so in colorNote: leave it to the studio there.
  const __e0 = typeof app._writeRasterPixels === 'function' ? null : app.itemRegistry && app.itemRegistry.get(${S(input.itemId)});
  const __it0 = typeof app._writeRasterPixels === 'function' ? null : ((__e0 && __e0.item) || (app.getItemById ? app.getItemById(${S(input.itemId)}) : null));
  const __css = function(c) { try { return c && typeof c.toCSS === 'function' ? c.toCSS(true) : null; } catch (_) { return null; } };
  const __c0 = __it0 && (__css(__it0.strokeColor) || __css(__it0.fillColor));
  if (__c0) __mopts.color = __c0;
  const r = await app.applyMedium(${S(input.itemId)}, ${S(input.medium)}, __mopts);` : `  const r = await app.applyMedium(${S(input.itemId)}, ${S(input.medium)}, ${S(input.options ?? {})});`}
  if (!r || r.ok === false) {
    return { success: false, error: (r && (r.error || r.reason)) || 'the medium could not be applied', medium: ${S(input.medium)}, ...(r && r.fidelity ? { fidelity: r.fidelity } : {}) };
  }
  // ink / charcoal restyle IN PLACE (FxTool D32): the same item, marked with
  // data.brushStyle on its paths and texts. Read the mark back, so an item
  // the engine passed over is a failure rather than a success (gate D32).
  if (${S(input.medium)} === 'ink' || ${S(input.medium)} === 'charcoal') {
    const __e = app.itemRegistry && app.itemRegistry.get(r.id || ${S(input.itemId)});
    const __it = (__e && __e.item) || r.item;
    let __styled = 0;
    const __walk = function (n) {
      if (!n) return;
      if (n.data && n.data.brushStyle) __styled++;
      (n.children || []).forEach(__walk);
    };
    __walk(__it);
    if (!__styled) {
      return { success: false, action: 'apply', medium: ${S(input.medium)}, error: 'the studio reported ' + ${S(input.medium)} + ' applied, but no path or text in ' + ${S(input.itemId)} + ' carries it. Ink and charcoal restyle paths and text; a primitive shape is skipped.' };
    }
    return { success: true, action: 'apply', medium: ${S(input.medium)}, fidelity: r.fidelity, itemId: r.id || ${S(input.itemId)}, inPlace: true, styled: __styled, ...(r.note ? { note: r.note } : {}) };
  }
  return { success: true, action: 'apply', medium: r.medium || ${S(input.medium)}, fidelity: r.fidelity, itemId: r.id, ...(r.filter ? { filter: r.filter } : {}), ...(r.note ? { note: r.note } : {}) };
})();`.trim();
      case 'sdf_stroke': {
        // FxTool D5: an SDF capsule stroke rendered to a bitmap and created as a
        // registered, undoable image item. CPU-backed.
        const opts = S({
          ...(input.width !== undefined ? { width: input.width } : {}),
          ...(input.softness !== undefined ? { softness: input.softness } : {}),
          ...(input.color !== undefined ? { color: input.color } : {}),
          ...(input.opacity !== undefined ? { opacity: input.opacity } : {}),
          ...(input.resolution !== undefined ? { resolution: input.resolution } : {}),
          ...(input.name !== undefined ? { name: input.name } : {}),
        });
        return wrap('Medium: SDF brush stroke',
          `  if (typeof app.sdfBrushStroke !== 'function') { return { success: false, action: 'sdf_stroke', error: 'this studio has no SDF brush (app.sdfBrushStroke) — it predates FxTool D5.' }; }
  const r = app.sdfBrushStroke(${S(input.points)}, ${opts});
  if (!r || r.ok === false) { return { success: false, action: 'sdf_stroke', error: (r && ((r.errors && r.errors.join('; ')) || r.reason)) || 'the stroke was not drawn' }; }
  if (!r.id) { return { success: false, action: 'sdf_stroke', error: 'the stroke was drawn but returned no item id' }; }
  return { success: true, action: 'sdf_stroke', itemId: r.id, bounds: r.bounds, pixelSize: r.pixelSize, backend: r.backend };`);
      }
      case 'list_media':
        return wrap('Medium: list',
          `  if (typeof app.listDesignMedia !== 'function') { return { success: false, error: 'medium axis unavailable — update FxTool' }; }
  const media = app.listDesignMedia();
  return { success: true, action: 'list_media', media: media, native: media.filter(function(m) { return m.fidelity === 'native'; }).map(function(m) { return m.key; }) };`);
      case 'resolve':
        return wrap('Medium: resolve',
          `  if (typeof app.resolveDesignMedium !== 'function') { return { success: false, error: 'medium axis unavailable — update FxTool' }; }
  const v = app.resolveDesignMedium(${S(input.medium)});
  return Object.assign({ success: true, action: 'resolve' }, v);`);
      case 'list_stitches':
        return wrap('Medium: list stitches',
          `  if (typeof app.listStitches !== 'function') { return { success: false, error: 'thread medium unavailable — update FxTool' }; }
  const stitches = app.listStitches();
  return { success: true, action: 'list_stitches', stitches: stitches, count: stitches.length };`);
      case 'apply_thread': {
        const opts = S({
          ...(input.stitch !== undefined ? { stitch: input.stitch } : {}),
          ...(input.field !== undefined ? { field: input.field } : {}),
          ...(input.stitchLen !== undefined ? { stitchLen: input.stitchLen } : {}),
          ...(input.rowGap !== undefined ? { rowGap: input.rowGap } : {}),
          ...(input.variance !== undefined ? { variance: input.variance } : {}),
          ...(input.width !== undefined ? { width: input.width } : {}),
          ...(input.sheen !== undefined ? { sheen: input.sheen } : {}),
          ...(input.color !== undefined ? { color: input.color } : {}),
          ...(input.seed !== undefined ? { seed: input.seed } : {}),
          ...(input.count !== undefined ? { count: input.count } : {}),
          ...(input.slant !== undefined ? { slant: input.slant } : {}),
          ...(input.overlap !== undefined ? { overlap: input.overlap } : {}),
          ...(input.stagger !== undefined ? { stagger: input.stagger } : {}),
          ...(input.gapLen !== undefined ? { gapLen: input.gapLen } : {}),
          ...(input.gridSize !== undefined ? { gridSize: input.gridSize } : {}),
        });
        const roughStr = JSON.stringify(input.roughness ?? 0);
        const seedStr = JSON.stringify(input.seed ?? 1);
        return wrap('Medium: render in thread',
          `  if (typeof app.applyThreadPainting !== 'function') { return { success: false, error: 'thread medium unavailable — update FxTool' }; }
  const entry = app.itemRegistry && app.itemRegistry.get(${S(input.itemId)});
  const src = entry && entry.item;
  if (!src) { return { success: false, action: 'apply_thread', error: 'no item ' + ${S(input.itemId)} }; }
  // Check the shape BEFORE calling, so the refusal can name the fix. The
  // engine warns to a console production strips, which an agent never sees.
  if (src.content !== undefined && typeof src.getPointAt !== 'function') {
    return { success: false, action: 'apply_thread', error: 'a text item has no outline to stitch. Convert it to glyph paths first (pinepaper_text_style), then stitch the result — the collage it produces is a group of closed paths, which this accepts.' };
  }
  const g = app.applyThreadPainting(${S(input.itemId)}, ${opts});
  if (!g) { return { success: false, action: 'apply_thread', error: 'nothing stitchable here — thread needs a CLOSED path, a compound path, or a group containing them. An open stroke, a raster and an empty group all land here. (If you passed a stitch name, check it against list_stitches.)' }; }
  // HAND WOBBLE, applied here rather than in the engine, which has no such
  // option. Every point of every stitch gets its own phase off the seed, so a
  // long contour wobbles along its whole length instead of shearing at one end,
  // and the same seed sews the same irregularities every run.
  const rough = ${roughStr};
  if (rough > 0 && g.children) {
    const rseed = ${seedStr};
    for (let i = 0; i < g.children.length; i++) {
      const line = g.children[i];
      if (!line || !line.segments) continue;
      for (let j = 0; j < line.segments.length; j++) {
        line.segments[j].point.x += Math.sin(rseed + i * 2.13 + j * 1.71) * rough * 0.4;
        line.segments[j].point.y += Math.cos(rseed + i * 3.47 + j * 2.29) * rough * 0.4;
      }
    }
  }
  return { success: true, action: 'apply_thread', groupId: (g.data && g.data.id) || null, stitches: g.children.length, roughness: rough };`);
      }
      case 'list_flow_fields':
        return wrap('Medium: list flow fields',
          `  if (typeof app.listFlowFields !== 'function') { return { success: false, error: 'hatch medium unavailable — update FxTool' }; }
  const fields = app.listFlowFields();
  return { success: true, action: 'list_flow_fields', fields: fields, count: fields.length };`);
      case 'list_hatch_options':
        return wrap('Medium: hatch defaults',
          `  if (typeof app.listHatchOptions !== 'function') { return { success: false, error: 'hatch medium unavailable — update FxTool' }; }
  return { success: true, action: 'list_hatch_options', defaults: app.listHatchOptions() };`);
      case 'apply_hatch': {
        const opts = S({
          ...(input.distance !== undefined ? { distance: input.distance } : {}),
          ...(input.angle !== undefined ? { angle: input.angle } : {}),
          ...(input.gradient !== undefined ? { gradient: input.gradient } : {}),
          ...(input.rand !== undefined ? { rand: input.rand } : {}),
          ...(input.continuous !== undefined ? { continuous: input.continuous } : {}),
          ...(input.flowField !== undefined ? { field: input.flowField } : {}),
          ...(input.t !== undefined ? { t: input.t } : {}),
          ...(input.width !== undefined ? { width: input.width } : {}),
          ...(input.color !== undefined ? { color: input.color } : {}),
          ...(input.seed !== undefined ? { seed: input.seed } : {}),
        });
        return wrap('Medium: rule an item with hatching',
          `  if (typeof app.applyHatching !== 'function') { return { success: false, error: 'hatch medium unavailable — update FxTool' }; }
  const entry = app.itemRegistry && app.itemRegistry.get(${S(input.itemId)});
  const src = entry && entry.item;
  if (!src) { return { success: false, action: 'apply_hatch', error: 'no item ' + ${S(input.itemId)} }; }
  // Every refusal below is one the engine only console.warns, and production
  // strips the console — so an agent would otherwise get a bare null and no
  // idea which of five different things went wrong.
  if (src.content !== undefined && typeof src.getPointAt !== 'function') {
    return { success: false, action: 'apply_hatch', error: 'a text item has no outline to hatch. Convert it to glyph paths first (pinepaper_text_style), then hatch the result — the collage it produces is a group of closed paths, which this accepts.' };
  }
  // Count the closed paths BEFORE the call, so a truncated group can be
  // reported as truncated rather than looking complete.
  let closed = 0;
  const isGroup = src.children && !(typeof src.getPointAt === 'function' && src.closed);
  if (isGroup) {
    const walk = function(n) {
      for (const c of (n.children || [])) {
        if (c.children && typeof c.getPointAt !== 'function') walk(c);
        else if (typeof c.getPointAt === 'function' && c.closed && c.length > 0) closed++;
      }
    };
    walk(src);
    if (!closed) { return { success: false, action: 'apply_hatch', error: 'that group contains no closed paths to hatch — hatching needs a closed outline, and open strokes, rasters and empty groups all land here.' }; }
  }
  const b = src.bounds;
  const g = app.applyHatching(${S(input.itemId)}, ${opts});
  if (!g) {
    // Spacing wider than the shape is the usual cause and is otherwise a
    // silent no-op: the item just vanishes behind an empty group.
    return { success: false, action: 'apply_hatch', error: 'nothing was ruled. Most often the spacing exceeds the shape — distance is ' + ${S(input.distance ?? 6)} + 'px against bounds ' + Math.round(b.width) + 'x' + Math.round(b.height) + '. Otherwise the item has no closed outline: hatching needs a closed path, a compound path, or a group of them.' };
  }
  const parts = (g.data && g.data.parts) || null;
  return {
    success: true,
    action: 'apply_hatch',
    groupId: (g.data && g.data.id) || null,
    lines: g.children ? g.children.length : 0,
    angle: (g.data && g.data.angle) !== undefined ? g.data.angle : null,
    spacing: (g.data && g.data.spacing) !== undefined ? g.data.spacing : null,
    // The engine hatches at most 40 paths from a group and warns about the rest.
    ...(parts !== null ? { parts: parts } : {}),
    ...(closed > 40 ? { truncated: 'hatched the first 40 of ' + closed + ' closed paths' } : {}),
    // Re-hatching REPLACES: a second set of lines over the first is
    // indistinguishable from nothing having happened, so trying spacings in
    // turn is safe and is the flow this exists for.
    note: 'the source item is now hidden behind the hatching; re-hatching replaces rather than stacks',
  };`);
      }
      default:
        return wrap('Medium: unknown action', `  return { success: false, error: 'unknown action' };`);
    }
  }

  generateTextEffect(input: TextEffectInput): string {
    const S = (v: unknown) => JSON.stringify(v);
    switch (input.action) {
      case 'apply': {
        // options spreads FIRST so the named fields win on collision — the
        // schema advertises that precedence, so it has to be real here.
        const opts = S({
          ...(input.options ?? {}),
          ...(input.duration !== undefined ? { duration: input.duration } : {}),
          ...(input.seed !== undefined ? { seed: input.seed } : {}),
          ...(input.gradient !== undefined ? { gradient: input.gradient } : {}),
          ...(input.gradientStops !== undefined ? { gradientStops: input.gradientStops } : {}),
          ...(input.gradientDirection !== undefined ? { gradientDirection: input.gradientDirection } : {}),
          ...(input.gradientSteps !== undefined ? { gradientSteps: input.gradientSteps } : {}),
          ...(input.keepSource !== undefined ? { keepSource: input.keepSource } : {}),
        });
        return `
// Text effect: ${oneLine(input.effect)} — the text becomes one animated item PER CHARACTER
(async function() {
  if (typeof app.applyTextEffect !== 'function') { return { success: false, error: 'app.applyTextEffect unavailable — update FxTool to a text-effects build' }; }
  const r = await app.applyTextEffect(${S(input.itemId)}, ${S(input.effect)}, ${opts});
  if (!r || !r.ok) { return { success: false, error: (r && r.error) || 'text effect failed' }; }
  // r.items are live Paper objects — NOT serializable, deliberately dropped.
  // The source item id is GONE unless keepSource was set, so r.ids is now the
  // caller's entire handle set; returning it is what makes the tool usable.
  // EVERY EFFECT PLAYS FROM t=0, so in a multi-shot video they all fire on the
  // opening frame and only the first title reads. The engine has no start
  // delay, so the keyframes it just wrote are shifted here — the same thing a
  // caller was doing by hand through execute_custom_code.
  //
  // Shifted, then held: without an explicit invisible keyframe at 0 the
  // characters sit in their FIRST pose until the effect starts, which for most
  // of the 37 is a scatter that looks like a bug. hideAfter closes the other
  // end, because they otherwise survive to the end of the clip.
  const _startAt = ${S(input.startAt ?? 0)};
  const _hideAfter = ${S(input.hideAfter ?? null)};
  let _shifted = 0;
  if ((_startAt > 0 || _hideAfter) && Array.isArray(r.ids)) {
    for (const _id of r.ids) {
      const _it = app.getItemById && app.getItemById(_id);
      const _kfs = _it && _it.data && _it.data.keyframes;
      if (!Array.isArray(_kfs) || _kfs.length === 0) continue;
      if (_startAt > 0) {
        for (const _k of _kfs) _k.time += _startAt;
        _kfs.unshift({ time: 0, properties: { opacity: 0 }, easing: 'linear' });
        _kfs.splice(1, 0, { time: Math.max(0, _startAt - 0.001), properties: { opacity: 0 }, easing: 'linear' });
      }
      if (_hideAfter) {
        _kfs.push({ time: Math.max(0, _hideAfter - 0.001), properties: { opacity: 1 }, easing: 'linear' });
        _kfs.push({ time: _hideAfter, properties: { opacity: 0 }, easing: 'linear' });
      }
      _kfs.sort((a, b) => a.time - b.time);
      _shifted++;
    }
  }
  return {
    success: true, action: 'apply', effect: r.effect, ids: r.ids, count: r.count,
    duration: (r.duration || 0) + _startAt, sourceRemoved: ${S(input.keepSource !== true)},
    ...(_startAt > 0 ? { startAt: _startAt } : {}),
    ...(_hideAfter ? { hideAfter: _hideAfter } : {}),
    ...((_startAt > 0 || _hideAfter) ? { retimed: _shifted } : {}),
  };
})();`.trim();
      }
      case 'list': {
        return `
// The 37 character-level text effects — the picker surface
(async function() {
  if (typeof app.listTextEffects !== 'function') { return { success: false, error: 'app.listTextEffects unavailable — update FxTool to a text-effects build' }; }
  const effects = await app.listTextEffects();
  return { success: true, effects, count: effects.length };
})();`.trim();
      }
    }
  }

  /**
   * Shatter a raster into a grid of tiles. The group INHERITS the original's
   * registry id (relations/handles keep pointing at the thing in its place),
   * and the result is deliberately inert until something animates the pieces.
   */
  generateShatterImage(input: ShatterImageInput): string {
    const S = (v: unknown) => JSON.stringify(v);
    const opts = S({
      ...(input.pieces !== undefined ? { pieces: input.pieces } : {}),
      ...(input.rows !== undefined ? { rows: input.rows } : {}),
      ...(input.cols !== undefined ? { cols: input.cols } : {}),
      ...(input.keepSource !== undefined ? { keepSource: input.keepSource } : {}),
    });
    return `
// Shatter ${oneLine(input.itemId)} into tiles (inert until animated — that is the point)
(function() {
  if (typeof app.shatterImage !== 'function') { return { success: false, error: 'app.shatterImage unavailable — update FxTool to a shatter-capable build' }; }
  const r = app.shatterImage(${S(input.itemId)}, ${opts});
  if (!r || !r.ok) { return { success: false, error: (r && r.error) || 'shatter failed' }; }
  // groupId === the original item's id (adopted). tiles/rows/cols tell the
  // caller what grid they actually got — 100 pieces of a 3:2 photo is 12x8=96.
  return { success: true, groupId: r.groupId, tiles: r.tiles, rows: r.rows, cols: r.cols };
})();`.trim();
  }

  /**
   * Import a decomposed character (layer manifest + per-layer images) as a
   * role-bound Group. The facade is async and does its own heavy-module
   * loading (the cold-boot rigging-rules trap is handled inside it).
   */
  generateImportLayeredCharacter(input: ImportLayeredCharacterInput): string {
    const S = (v: unknown) => JSON.stringify(v);
    const opts = S({
      ...(input.position !== undefined ? { position: input.position } : {}),
      ...(input.scale !== undefined ? { scale: input.scale } : {}),
      ...(input.name !== undefined ? { name: input.name } : {}),
    });
    return `
// Import a layered character (decomposer output → role-bound parts; blink works out of the box)
(async function() {
  if (typeof app.importLayeredCharacter !== 'function') { return { success: false, error: 'app.importLayeredCharacter unavailable — update FxTool to a layered-character build' }; }
  // The engine looks layers up by NORMALISED tag (lowercase, no dir/extension,
  // '_'/'-' collapsed to a space): parseSeeThroughManifest asks
  // images.has(normalizePartTag(tag)), then images.get(layer.tag). Its own
  // folder reader keys the Map that way; a wire object keyed 'eye_left' is never
  // found and every multi-word layer is skipped as "no image found".
  // Mirrors FxTool js/ontology/CharacterPartTaxonomy.js normalizePartTag.
  const norm = (t) => String(t).trim().toLowerCase().replace(/^.*[\\\\/]/, '').replace(/\\.(png|webp|tga|psd)$/i, '').replace(/[_\\-\\s]+/g, ' ').trim();
  // The taxonomy resolves DECOMPOSER tags (eyel, iridesr, eyebrowl, hairf) — not
  // the role tokens it emits. A layer tagged with a role token (eye_left,
  // pupil_right, hair_front) resolves to no role, so alias role tokens to the
  // decomposer tag that produces them.
  const SIDED = { eye: 'eye', pupil: 'irides', brow: 'eyebrow', eyelash: 'eyelash', ear: 'ears', hand: 'handwear' };
  const FLAT = { 'hair front': 'hairf', 'hair back': 'hairb', torso: 'topwear', hips: 'bottomwear', legs: 'legwear', feet: 'footwear', prop: 'objects' };
  const canon = (t) => {
    const k = norm(t);
    let m = /^(.+) (left|right|l|r)$/.exec(k);
    if (m && SIDED[m[1]] !== undefined) return SIDED[m[1]] + m[2][0];
    m = /^(left|right) (.+)$/.exec(k);
    if (m && SIDED[m[2]] !== undefined) return SIDED[m[2]] + m[1][0];
    return FLAT[k] || k;
  };
  const rawInfo = ${S(input.info)};
  const rawImages = ${S(input.images)};
  const partsKey = rawInfo.parts ? 'parts' : (rawInfo.tag2pinfo ? 'tag2pinfo' : null);
  const info = { ...rawInfo };
  const notes = [];
  if (partsKey && rawInfo[partsKey] && typeof rawInfo[partsKey] === 'object' && !Array.isArray(rawInfo[partsKey])) {
    info[partsKey] = {};
    for (const [t, v] of Object.entries(rawInfo[partsKey])) {
      const c = canon(t);
      if (info[partsKey][c]) { notes.push('layer "' + t + '" collides with another layer as "' + c + '" — kept the first'); continue; }
      info[partsKey][c] = v;
    }
  }
  const images = new Map();
  const suppliedBy = {}; // canonical tag → the caller's own key, for naming
  for (const [t, v] of Object.entries(rawImages)) {
    const c = canon(t);
    if (images.has(c)) { notes.push('image "' + t + '" collides with "' + suppliedBy[c] + '" — kept the first'); continue; }
    images.set(c, v); suppliedBy[c] = t;
  }
  const bundle = { info, images };
  const r = await app.importLayeredCharacter(bundle, ${opts});
  if (!r || !r.groupId) { return { success: false, error: (r && r.error) || 'layered character import failed' }; }
  // roles maps part roles → item ids; zero roles wired means the character
  // renders but will NOT animate — surface the count so that cannot hide.
  const imported = new Set((r.parts || []).map((p) => p.tag));
  const skipped = Object.keys(suppliedBy).filter((c) => !imported.has(c)).map((c) => suppliedBy[c]);
  const unroled = (r.parts || []).filter((p) => !p.role).map((p) => suppliedBy[p.tag] || p.tag);
  const result = { groupId: r.groupId, parts: (r.parts || []).length, roles: r.roles || {}, rolesWired: Object.keys(r.roles || {}).length, skipped, unroled, warnings: [...notes, ...(r.warnings || [])] };
  // A supplied image that did not land is the caller's input dropped — not a
  // success. The group IS on the canvas, so hand back its id to fix or delete.
  if (skipped.length) { return { success: false, ...result, error: 'supplied layer(s) not imported: ' + skipped.join(', ') + ' — each needs a matching key under info.parts with a usable xyxy (see warnings)' }; }
  return { success: true, ...result };
})();`.trim();
  }

  /**
   * pinepaper_game — pathfinding + tilemaps via the PinePaper facades.
   * Both are pure data ops; the interesting glue is in the doc: paths feed
   * moves_along_path, collisionRects feed pinepaper_physics.
   */
  generateGame(input: GameInput): string {
    const S = (v: unknown) => JSON.stringify(v);
    switch (input.action) {
      case 'pathfind': {
        const opts = S({ ...(input.diagonal !== undefined ? { diagonal: input.diagonal } : {}) });
        return `
// A* pathfind — waypoints for moves_along_path
(async function() {
  if (typeof app.findPath !== 'function') { return { success: false, error: 'app.findPath unavailable — update FxTool to a games-capable build' }; }
  const r = await app.findPath(${S(input.grid)}, ${S(input.start)}, ${S(input.goal)}, ${opts});
  if (!r || !r.ok) { return { success: false, error: (r && r.error) || 'pathfind failed' }; }
  // path is world-space [{x,y}] — feed it DIRECTLY to pinepaper_add_relation
  // moves_along_path params.path, or to a keyframe track.
  return { success: true, path: r.path, waypoints: r.path.length };
})();`.trim();
      }
      case 'create_tilemap': {
        const spec = S({
          cols: input.cols, rows: input.rows,
          ...(input.tileSize !== undefined ? { tileSize: input.tileSize } : {}),
          ...(input.origin !== undefined ? { origin: input.origin } : {}),
          ...(input.tileset !== undefined ? { tileset: input.tileset } : {}),
          ...(input.fills !== undefined ? { fills: input.fills } : {}),
        });
        return `
// Tilemap: board data + pathfinding grid + merged collision rects
(async function() {
  if (typeof app.createTilemap !== 'function') { return { success: false, error: 'app.createTilemap unavailable — update FxTool to a games-capable build' }; }
  const r = await app.createTilemap(${spec});
  if (!r || !r.ok) { return { success: false, error: (r && r.error) || 'tilemap failed' }; }
  // map: persist it (item.data / project document) — it is DATA, not items;
  // grid: pass straight back into pathfind; collisionRects: pinepaper_physics
  // bodies (greedy-merged, so a 60x1 wall is ONE rect, not 60).
  return { success: true, map: r.map, grid: r.grid, collisionRects: r.collisionRects, rectCount: r.collisionRects.length };
})();`.trim();
      }
    }
  }

  /**
   * pinepaper_world3d — every action rides the PinePaper world facades. The
   * world is lazily created by createWorld3D; every other action guards on the
   * facade AND on a world existing, with the create hint in the error.
   */
  generateWorld3D(input: World3DInput): string {
    const S = (v: unknown) => JSON.stringify(v);
    const needWorld = `  if (!app._world3d) { return { success: false, error: "no 3D world — call pinepaper_world3d create first" }; }`;
    switch (input.action) {
      case 'create': {
        if (input.control === true && input.character === false) {
          return `({ success: false, error: ${jsLiteral('control: true walks the character, and character: false leaves it out. Nothing was made. Drop one of the two.')} });`;
        }
        const opts = S({ ...(input.character !== undefined ? { character: input.character } : {}), ...(input.control === true ? { control: true } : {}) });
        return `
// World3D: create — terrain, sky, shadows, walkable character, under the Paper canvas
(async function() {
  if (typeof app.createWorld3D !== 'function') { return { success: false, error: 'app.createWorld3D unavailable — update FxTool to a world3d-capable build' }; }
  await app.createWorld3D(${S(world3dSpecColors(world3dColors(input.spec ?? 'forest')))}, ${opts});
  // describe() is the world's own parameter schema — return the preset list +
  // top-level keys so the agent knows what configure can touch, without the
  // full multi-KB schema on every create.
  const d = typeof app.describeWorld3D === 'function' ? await app.describeWorld3D() : null;
  // params is WORLD_SCHEMA: an ARRAY of {path, kind, doc}. Object.keys on it
  // returned "0", "1", "2"… — the indexes, not a single usable key.
  const keys = !d ? [] : Array.isArray(d.params) ? d.params.map(function (e) { return e && e.path; }).filter(Boolean) : Object.keys(d.params || d);
  // What the world reports, not what was asked: an engine without the option takes the world and ignores control.
  const result = { success: true, action: 'create', spec: ${S(input.spec ?? 'forest')}, configurableKeys: keys };${input.control === true ? `
  result.control = !!(app._world3d && app._world3d.controlEnabled);
  if (!result.control) result.warning = 'control was asked for and this studio did not turn it on: the character cannot be walked with the keyboard. Update PinePaper Studio.';` : ''}
  return result;
})();`.trim();
      }
      case 'describe':
        return `
// World3D: the engine's own parameter schema — types, ranges, descriptions
(async function() {
  if (typeof app.describeWorld3D !== 'function') { return { success: false, error: 'app.describeWorld3D unavailable — update FxTool' }; }
  return { success: true, schema: await app.describeWorld3D() };
})();`.trim();
      case 'configure':
        return `
// World3D: live configure (deep-merged, schema-validated)
(function() {
  if (typeof app.configureWorld3D !== 'function') { return { success: false, error: 'app.configureWorld3D unavailable — update FxTool' }; }
${needWorld}
  const r = app.configureWorld3D(${S(world3dSpecColors(world3dColors(input.patch)))});
  // The validator names the right key on a wrong one — forward it verbatim.
  return r && r.ok ? { success: true, action: 'configure' } : { success: false, error: (r && (r.error || (Array.isArray(r.errors) && r.errors.length ? r.errors.join('; ') : '') || r.reason)) || 'configure failed' };
})();`.trim();
      case 'add_actor': {
        const actor = S({
          ...(input.actorId !== undefined ? { id: input.actorId } : {}),
          ...(input.x !== undefined ? { x: input.x } : {}),
          ...(input.z !== undefined ? { z: input.z } : {}),
          ...(input.height !== undefined ? { height: input.height } : {}),
          ...(input.sprite !== undefined ? { sprite: input.sprite } : {}),
          ...(input.live !== undefined ? { live: input.live } : {}),
        });
        return `
// World3D: put an actor on the stage${oneLine(input.live ? ' (live sprite — a rigged character PERFORMS, not a photograph of itself)' : '')}
(function() {
  if (typeof app.addWorldActor !== 'function') { return { success: false, error: 'app.addWorldActor unavailable — update FxTool' }; }
${needWorld}
  const __r = app.addWorldActor(${actor});
  // The engine may return the actor itself; the id is what later calls take (gate D5).
  const id = (__r && typeof __r === 'object') ? (__r.id || null) : __r;
  return id ? { success: true, actorId: id } : { success: false, error: 'actor not added — is the sprite id a canvas item?' };
})();`.trim();
      }
      case 'remove_actor':
        return `
// World3D: remove actor
(function() {
${needWorld}
  return { success: !!app.removeWorldActor(${S(input.actorId)}), actorId: ${S(input.actorId)} };
})();`.trim();
      case 'list_actors':
        return `
// World3D: the addressable stage
(function() {
${needWorld}
  return { success: true, actors: app.listWorldActors() };
})();`.trim();
      case 'set_actor_pose':
        return `
// World3D: pose an actor — the setter a timeline, sequencer or agent drives
(function() {
${needWorld}
  return { success: !!app.setWorldActorPose(${S(input.actorId)}, ${S(input.pose)}), actorId: ${S(input.actorId)} };
})();`.trim();
      case 'set_camera':
        return `
// World3D: direct the camera (follow | fixed | orbit)
(function() {
${needWorld}
  const r = app.setWorldCamera(${S(input.camera)});
  return r === false ? { success: false, error: 'camera config rejected' } : { success: true };
})();`.trim();
      case 'add_object':
        return `
// World3D: place an object (y defaults to sitting on the terrain)
(function() {
${needWorld}
  const __o = app.addWorldObject(${S(world3dColors(input.object))});
  // addWorldObject returns the OBJECT; its id is what set/remove calls take (gate D5).
  const id = (__o && typeof __o === 'object') ? (__o.id || null) : __o;
  return id ? { success: true, objectId: id } : { success: false, error: 'object not added' };
})();`.trim();
      case 'remove_object':
        return `
// World3D: remove object
(function() {
${needWorld}
  return { success: !!app.removeWorldObject(${S(input.objectId)}), objectId: ${S(input.objectId)} };
})();`.trim();
      case 'remove_world':
        return `
// World3D: tear the world down — Paper's canvas is untouched (it was always its own layer)
(function() {
  if (typeof app.removeWorld3D !== 'function') { return { success: false, error: 'app.removeWorld3D unavailable — update FxTool' }; }
  // removeWorld3D's return value is not a success flag; whether the world is
  // gone is (gate D5: it worked and reported failure).
  app.removeWorld3D();
  return { success: !app._world3d };
})();`.trim();

      // --- Mesh authoring ---------------------------------------------------
      // extrudeToMesh / latheToMesh REFUSE by name when there is no world
      // ({ok:false, reason}), so their reason is passed through rather than
      // pre-empted with a second wording for the same condition. The facade
      // check stays, because a studio without the method is a different fault.
      case 'extrude_path':
      case 'lathe_path': {
        const fn = input.action === 'extrude_path' ? 'extrudeToMesh' : 'latheToMesh';
        const mesh = { ...(input.mesh ?? {}) } as Record<string, unknown>;
        // rotY is RADIANS on this path — stored raw and handed to cos()/sin()
        // in the shader. rotYDegrees is the convenience spelling and is folded
        // in here so only one of them ever reaches the engine.
        if (typeof mesh.rotYDegrees === 'number') {
          if (mesh.rotY === undefined) mesh.rotY = (mesh.rotYDegrees as number) * Math.PI / 180;
          delete mesh.rotYDegrees;
        }
        // A COLOUR, NOT A BLACK MESH (round 9 HH, 5.64). The default mesh
        // shader reads `uniform vec3 diffuse` (0..1) plus metalness / roughness,
        // and extrude / lathe passed no uniforms — so every authored mesh
        // rendered black and there was no parameter to change it. color (hex,
        // [r,g,b] 0..255 or 0..1) becomes diffuse; with none given it is a
        // neutral light grey, which lights readably. Explicit uniforms win.
        {
          const uniforms = { ...((mesh.uniforms as Record<string, unknown>) ?? {}) };
          if (uniforms.diffuse === undefined) uniforms.diffuse = mesh.color !== undefined ? world3dColor(mesh.color) : [0.8, 0.8, 0.8];
          if (uniforms.metalness === undefined && typeof mesh.metalness === 'number') uniforms.metalness = mesh.metalness;
          if (uniforms.roughness === undefined) uniforms.roughness = typeof mesh.roughness === 'number' ? mesh.roughness : 0.6;
          delete mesh.color; delete mesh.metalness; delete mesh.roughness;
          mesh.uniforms = uniforms;
        }
        return `
// World3D: ${oneLine(input.action)} — a canvas path becomes real geometry
(async function() {
  // @engine-methods extrudeToMesh latheToMesh importOBJToWorld importGLTFToWorld
  if (typeof app.${fn} !== 'function') { return { success: false, error: 'app.${fn} unavailable — update FxTool to a world3d-capable build' }; }
  const r = await app.${fn}(${S(input.pathId)}, ${S(mesh)});
  if (!r || r.ok === false) { return { success: false, error: (r && (r.error || (Array.isArray(r.errors) && r.errors.length ? r.errors.join('; ') : '') || r.reason)) || 'the world refused the mesh' }; }
  return { success: true, meshId: r.id, op: ${S(input.action === 'extrude_path' ? 'extrude' : 'lathe')}, sourceId: ${S(input.pathId)} };
})();`.trim();
      }

      case 'list_meshes':
        return `
// World3D: every authored mesh on the stage
(function() {
  if (typeof app.listWorldMeshes !== 'function') { return { success: false, error: 'app.listWorldMeshes unavailable — update FxTool' }; }
  // Summarised (gate A, 1.6.19): one star returned over 10 KB, nearly all of it
  // collision and vertex arrays nobody asked for. Arrays longer than 16 numbers
  // become their length; everything else passes as is.
  const __slim = function (v, depth) {
    // Typed arrays too: collision positions are a Float32Array, which
    // Array.isArray misses, so a star still came back as 12 KB (gate run 2).
    if (ArrayBuffer.isView(v)) return v.length > 16 ? { length: v.length } : Array.prototype.slice.call(v);
    if (Array.isArray(v)) return v.length > 16 ? { length: v.length } : v.map(function (x) { return __slim(x, depth + 1); });
    if (v && typeof v === 'object' && depth < 4) { const o = {}; for (const k in v) { if (typeof v[k] !== 'function') o[k] = __slim(v[k], depth + 1); } return o; }
    return v;
  };
  const __m = app.listWorldMeshes() || [];
  return { success: true, count: __m.length, meshes: __m.map(function (m) { return __slim(m, 0); }) };
})();`.trim();

      case 'remove_mesh':
        return `
// World3D: drop a mesh
(function() {
  if (typeof app.removeWorldMesh !== 'function') { return { success: false, error: 'app.removeWorldMesh unavailable — update FxTool' }; }
  return { success: !!app.removeWorldMesh(${S(input.meshId)}) };
})();`.trim();

      // --- Lights -----------------------------------------------------------
      // addWorldLight THROWS when there is no world, so this one is guarded
      // ahead of the call rather than reading a refusal back.
      case 'add_light':
        return `
// World3D: add a point light — at most 8, and the ninth is refused by name
(function() {
  if (typeof app.addWorldLight !== 'function') { return { success: false, error: 'app.addWorldLight unavailable — update FxTool' }; }
${needWorld}
  const r = app.addWorldLight(${S(world3dHexColor(input.light))});
  if (!r || r.ok === false) { return { success: false, error: (r && (r.error || (Array.isArray(r.errors) && r.errors.length ? r.errors.join('; ') : '') || r.reason)) || 'the world refused the light' }; }
  return { success: true, lightId: r.id, light: r.light };
})();`.trim();

      case 'set_light':
        return `
// World3D: edit a light in place
(function() {
  if (typeof app.setWorldLight !== 'function') { return { success: false, error: 'app.setWorldLight unavailable — update FxTool' }; }
  return { success: !!app.setWorldLight(${S(input.lightId)}, ${S(world3dHexColor(input.light))}) };
})();`.trim();

      case 'remove_light':
        return `
// World3D: drop a light
(function() {
  if (typeof app.removeWorldLight !== 'function') { return { success: false, error: 'app.removeWorldLight unavailable — update FxTool' }; }
  return { success: !!app.removeWorldLight(${S(input.lightId)}) };
})();`.trim();

      case 'list_lights':
        return `
// World3D: every light, with position, colour, intensity and range
(function() {
  if (typeof app.listWorldLights !== 'function') { return { success: false, error: 'app.listWorldLights unavailable — update FxTool' }; }
  return { success: true, lights: app.listWorldLights() };
})();`.trim();

      // --- Materials --------------------------------------------------------
      case 'add_material':
        return `
// World3D: a named, SHARED surface — one edit restyles every object using it
(function() {
  if (typeof app.addWorldMaterial !== 'function') { return { success: false, error: 'app.addWorldMaterial unavailable — update FxTool' }; }
${needWorld}
  const r = app.addWorldMaterial(${S(world3dHexColor(input.material))});
  if (!r || r.ok === false) { return { success: false, error: (r && (r.error || (Array.isArray(r.errors) && r.errors.length ? r.errors.join('; ') : '') || r.reason)) || 'the world refused the material' }; }
  return { success: true, materialId: r.id, material: r.material };
})();`.trim();

      case 'set_material':
        return `
// World3D: patch a material — every object referencing it changes next frame
(function() {
  if (typeof app.setWorldMaterial !== 'function') { return { success: false, error: 'app.setWorldMaterial unavailable — update FxTool' }; }
  return { success: !!app.setWorldMaterial(${S(input.materialId)}, ${S(world3dHexColor(input.material))}) };
})();`.trim();

      case 'remove_material':
        return `
// World3D: drop a material
(function() {
  if (typeof app.removeWorldMaterial !== 'function') { return { success: false, error: 'app.removeWorldMaterial unavailable — update FxTool' }; }
  return { success: !!app.removeWorldMaterial(${S(input.materialId)}) };
})();`.trim();

      case 'list_materials':
        return `
// World3D: every material, with the knobs that actually render
(function() {
  if (typeof app.listWorldMaterials !== 'function') { return { success: false, error: 'app.listWorldMaterials unavailable — update FxTool' }; }
  return { success: true, materials: app.listWorldMaterials() };
})();`.trim();

      // --- Import -----------------------------------------------------------
      // Both importers THROW when there is no world, so both are guarded ahead.
      case 'import_obj':
      case 'import_gltf': {
        const fn = input.action === 'import_obj' ? 'importOBJToWorld' : 'importGLTFToWorld';
        return `
// World3D: ${oneLine(input.action)}
(async function() {
  // @engine-methods extrudeToMesh latheToMesh importOBJToWorld importGLTFToWorld
  if (typeof app.${fn} !== 'function') { return { success: false, error: 'app.${fn} unavailable — update FxTool to a world3d-capable build' }; }
${needWorld}
  const r = await app.${fn}(${S(input.source)}, ${S(input.importOptions ?? {})});
  if (!r || r.ok === false) { return { success: false, error: (r && (r.error || r.reason)) || 'the world refused the import' }; }
  return { success: true, meshIds: r.ids, ...r };
})();`.trim();
      }

      case 'list_mesh_clips':
        return `
// World3D: the animation clips an imported skinned mesh carries
(function() {
  if (typeof app.listWorldMeshClips !== 'function') { return { success: false, error: 'app.listWorldMeshClips unavailable — update FxTool' }; }
${needWorld}
  return { success: true, clips: app.listWorldMeshClips(${S(input.meshId)}) };
})();`.trim();

      case 'set_mesh_clip':
        return `
// World3D: choose which clip a skinned mesh plays
(function() {
  if (typeof app.setWorldMeshClip !== 'function') { return { success: false, error: 'app.setWorldMeshClip unavailable — update FxTool' }; }
${needWorld}
  return { success: !!app.setWorldMeshClip(${S(input.meshId)}, ${S(input.clip)}${input.crossfade !== undefined ? `, { crossfade: ${S(input.crossfade)} }` : ''}) };
})();`.trim();

      // --- Navigation, picking, camera --------------------------------------
      // These facades answer `null` — or 0, for groundHeightAt — when there is
      // NO WORLD, which is indistinguishable from a real answer: ground really
      // can be at height 0, and a ray really can hit nothing. Guarded ahead so
      // "there is no world" never arrives disguised as a measurement.
      case 'set_nav_target':
        return `
// World3D: point the pointer at the 2D canvas or the 3D world
(function() {
  if (typeof app.setWorldNavTarget !== 'function') { return { success: false, error: 'app.setWorldNavTarget unavailable — update FxTool' }; }
  const r = app.setWorldNavTarget(${S(input.navTarget)});
  if (!r || r.ok === false) { return { success: false, error: (r && (r.error || (Array.isArray(r.errors) && r.errors.length ? r.errors.join('; ') : '') || r.reason)) || 'the nav target was refused' }; }
  return { success: true, navTarget: ${S(input.navTarget)} };
})();`.trim();

      case 'get_nav_target':
        return `
// World3D: which layer the pointer currently drives
(function() {
  if (typeof app.getWorldNavTarget !== 'function') { return { success: false, error: 'app.getWorldNavTarget unavailable — update FxTool' }; }
  return { success: true, navTarget: app.getWorldNavTarget() };
})();`.trim();

      case 'ground_height':
        return `
// World3D: the terrain height under a world (x, z)
(function() {
  if (typeof app.groundHeightAt !== 'function') { return { success: false, error: 'app.groundHeightAt unavailable — update FxTool' }; }
${needWorld}
  const p = ${S(input.point)};
  return { success: true, height: app.groundHeightAt(p.x, p.z !== undefined ? p.z : p.y) };
})();`.trim();

      case 'raycast':
        return `
// World3D: cast a ray and report what it hits
(function() {
  if (typeof app.raycastWorld !== 'function') { return { success: false, error: 'app.raycastWorld unavailable — update FxTool' }; }
${needWorld}
  const hit = app.raycastWorld(${S(input.origin)}, ${S(input.direction)}, {});
  // A null here means MISSED, not "no world" — the guard above already
  // separated those two, which is the whole reason it is there.
  return { success: true, hit: hit || null, missed: !hit };
})();`.trim();

      case 'dolly_camera':
        return `
// World3D: dolly the camera — >1 away, <1 closer
(function() {
  if (typeof app.dollyWorldCamera !== 'function') { return { success: false, error: 'app.dollyWorldCamera unavailable — update FxTool' }; }
${needWorld}
  return { success: true, camera: app.dollyWorldCamera(${S(input.multiplier)}) };
})();`.trim();

      case 'pan_camera':
        return `
// World3D: pan the camera across the ground, in SCREEN pixels
(function() {
  if (typeof app.panWorldCamera !== 'function') { return { success: false, error: 'app.panWorldCamera unavailable — update FxTool' }; }
${needWorld}
  return { success: true, camera: app.panWorldCamera(${S(input.dx)}, ${S(input.dy)}) };
})();`.trim();

      case 'world_to_canvas':
        return `
// World3D: project a world point onto the Paper canvas
(function() {
  if (typeof app.worldToCanvas !== 'function') { return { success: false, error: 'app.worldToCanvas unavailable — update FxTool' }; }
${needWorld}
  // projectToCanvas destructures [x, y, z]; an {x, y, z} object threw "is not iterable" (gate D5).
  const __p = ${S(input.point)};
  const __pt = app.worldToCanvas(Array.isArray(__p) ? __p : [__p.x, __p.y, __p.z ?? 0]);
  return __pt ? { success: true, point: Array.isArray(__pt) ? { x: __pt[0], y: __pt[1] } : __pt } : { success: false, error: 'the point is not in front of the camera, or there is no world' };
})();`.trim();

      case 'canvas_to_ground':
        return `
// World3D: where a canvas (x, y) lands on the world's ground
(function() {
  if (typeof app.canvasToGround !== 'function') { return { success: false, error: 'app.canvasToGround unavailable — update FxTool' }; }
${needWorld}
  const p = ${S(input.point)};
  return { success: true, ground: app.canvasToGround(p.x, p.y) };
})();`.trim();

      // --- Physics in the world ---------------------------------------------
      // addPhysicsBody3D and fireProjectile3D THROW without a world; the rest
      // return false, [] or a hollow {contacts:[],removed:[]} — each of which
      // is a plausible real answer. Both shapes are guarded the same way here.
      case 'add_body':
        return `
// World3D: a body under gravity, colliding with the world
(function() {
  if (typeof app.addPhysicsBody3D !== 'function') { return { success: false, error: 'app.addPhysicsBody3D unavailable — update FxTool' }; }
${needWorld}
  const r = app.addPhysicsBody3D(${S(input.body)});
  if (!r || r.ok === false) { return { success: false, error: (r && (r.error || r.reason)) || 'the world refused the body' }; }
  return { success: true, bodyId: r.id, ...r };
})();`.trim();

      case 'fire_projectile':
        return `
// World3D: fire a projectile
(function() {
  if (typeof app.fireProjectile3D !== 'function') { return { success: false, error: 'app.fireProjectile3D unavailable — update FxTool' }; }
${needWorld}
  const r = app.fireProjectile3D(${S(input.body)});
  if (!r || r.ok === false) { return { success: false, error: (r && (r.error || r.reason)) || 'the projectile was refused' }; }
  return { success: true, ...r };
})();`.trim();

      case 'remove_body':
        return `
// World3D: drop a body
(function() {
  if (typeof app.removePhysicsBody3D !== 'function') { return { success: false, error: 'app.removePhysicsBody3D unavailable — update FxTool' }; }
${needWorld}
  return { success: !!app.removePhysicsBody3D(${S(input.bodyId)}) };
})();`.trim();

      case 'list_bodies':
        return `
// World3D: every physics body
(function() {
  if (typeof app.listPhysicsBodies3D !== 'function') { return { success: false, error: 'app.listPhysicsBodies3D unavailable — update FxTool' }; }
${needWorld}
  return { success: true, bodies: app.listPhysicsBodies3D() };
})();`.trim();

      case 'step_physics':
        return `
// World3D: advance the simulation, and report what touched what
(function() {
  if (typeof app.stepPhysics3D !== 'function') { return { success: false, error: 'app.stepPhysics3D unavailable — update FxTool' }; }
${needWorld}
  // Without a world this answers {contacts:[],removed:[]} — a perfectly
  // ordinary quiet step. The guard above is what keeps those apart.
  const r = app.stepPhysics3D(${S(input.dt)});
  return { success: true, contacts: r && r.contacts, removed: r && r.removed };
})();`.trim();

      case 'impulse':
        return `
// World3D: apply an impulse
(function() {
  if (typeof app.applyPhysicsImpulse3D !== 'function') { return { success: false, error: 'app.applyPhysicsImpulse3D unavailable — update FxTool' }; }
${needWorld}
  return { success: !!app.applyPhysicsImpulse3D(${S(input.bodyId)}, ${S(input.vector)}) };
})();`.trim();

      case 'set_velocity':
        return `
// World3D: set a body's velocity outright
(function() {
  if (typeof app.setPhysicsVelocity3D !== 'function') { return { success: false, error: 'app.setPhysicsVelocity3D unavailable — update FxTool' }; }
${needWorld}
  return { success: !!app.setPhysicsVelocity3D(${S(input.bodyId)}, ${S(input.vector)}) };
})();`.trim();

      case 'line_of_sight':
        return `
// World3D: can one point see another
(function() {
  if (typeof app.worldLineOfSight !== 'function') { return { success: false, error: 'app.worldLineOfSight unavailable — update FxTool' }; }
${needWorld}
  return { success: true, clear: app.worldLineOfSight(${S(input.from)}, ${S(input.to)}) };
})();`.trim();

      case 'set_mesh_instances':
        return `
// World3D: replace a mesh's instance data — six floats each
(function() {
  if (typeof app.setWorldMeshInstances !== 'function') { return { success: false, error: 'app.setWorldMeshInstances unavailable — update FxTool' }; }
${needWorld}
  // x, y, z, scale, rotY (RADIANS, as everywhere on this path), variant.
  // The engine answers { ok, error }: an object either way, so its ok is read.
  const r = app.setWorldMeshInstances(${S(input.meshId)}, ${S(input.instances)});
  if (!r || r.ok === false) { return { success: false, action: 'set_mesh_instances', meshId: ${S(input.meshId)}, error: (r && (r.error || r.reason)) || 'the world refused the instances' }; }
  return { success: true, action: 'set_mesh_instances', meshId: ${S(input.meshId)}, count: r.count };
})();`.trim();

      case 'cube_field': {
        const field: Record<string, unknown> = {
          id: input.meshId, cols: input.cols, rows: input.rows, spacing: input.spacing,
          size: input.size, height: input.height,
          color: input.color !== undefined ? world3dColor(input.color) : undefined,
          x: input.x, y: input.y, z: input.z,
          instances: input.instances, motion: input.motion, keyframes: input.keyframes, loop: input.loop,
        };
        const world = typeof input.spec === 'string' ? input.spec : 'field';
        // spec only NAMES the world to make when there is none. A spec object, or a spec beside a world that
        // already exists, is not read: said, not dropped in silence.
        const specObject = input.spec !== undefined && typeof input.spec !== 'string';
        return `
// World3D: a field of boxes drawn as one instanced mesh
(async function() {
  if (typeof app.addWorldBoxField !== 'function') { return { success: false, error: 'this studio has no box fields (app.addWorldBoxField): update PinePaper Studio' }; }
  let createdWorld = null;
  if (!app._world3d) {
    if (typeof app.createWorld3D !== 'function') { return { success: false, error: 'app.createWorld3D unavailable — update FxTool to a world3d-capable build' }; }
    createdWorld = ${S(world)};
    await app.createWorld3D(createdWorld);
  }
  const specNote = ${specObject}
    ? 'spec was not read: cube_field takes a world NAME there (the world to make when none exists). For a custom world, call create with the spec object first.'
    : (${input.spec !== undefined} && !createdWorld ? 'spec was not read: a world already exists, so none was made. remove_world first to start a different one.' : null);
  const r = await app.addWorldBoxField(${S(field)});
  if (!r || r.ok === false) {
    return { success: false, action: 'cube_field', error: (r && (r.reason || r.error)) || 'the world refused the field', ...(r && r.id ? { meshId: r.id } : {}), ...(createdWorld ? { createdWorld } : {}) };
  }
  // The mesh program writes its opacity uniform to alpha, and a studio that does not default it reads 0 there:
  // the boxes then draw as whatever lies under the 3D canvas (white), whatever colour was asked. Set to 1 where
  // the field has none. A studio that defaults it is unchanged by this.
  try {
    const __fm = typeof app.listWorldMeshes === 'function' ? app.listWorldMeshes().find(function(m) { return m.id === r.id; }) : null;
    if (typeof app.setWorldMesh === 'function' && !(__fm && __fm.uniforms && __fm.uniforms.opacity !== undefined)) {
      app.setWorldMesh(r.id, { uniforms: { opacity: 1 } });
    }
  } catch (_) { /* the field stands; only its colour is at stake */ }
  return { success: true, action: 'cube_field', meshId: r.id, count: r.count, ...(r.cols ? { cols: r.cols, rows: r.rows, spacing: r.spacing } : {}), driver: r.driver || null, ...(createdWorld ? { createdWorld } : {}), ...(specNote ? { warning: specNote } : {}) };
})();`.trim();
      }

      case 'animate_mesh_instances': {
        const driver = (input.motion === undefined && input.keyframes === undefined)
          ? null
          : { motion: input.motion, keyframes: input.keyframes, loop: input.loop };
        return `
// World3D: drive a mesh's instances on the scene clock (no motion and no keyframes stops it)
(function() {
  if (typeof app.setWorldMeshInstanceDriver !== 'function') { return { success: false, error: 'this studio cannot animate mesh instances (app.setWorldMeshInstanceDriver): update PinePaper Studio' }; }
${needWorld}
  const r = app.setWorldMeshInstanceDriver(${S(input.meshId)}, ${S(driver)});
  if (!r || r.ok === false) { return { success: false, action: 'animate_mesh_instances', meshId: ${S(input.meshId)}, error: (r && (r.error || r.reason)) || 'the world refused the driver' }; }
  return { success: true, action: 'animate_mesh_instances', meshId: ${S(input.meshId)}, mode: r.mode || null, count: r.count, cleared: !!r.cleared };
})();`.trim();
      }
    }
  }

  /**
   * pinepaper_design_system — answered in this server, not in the browser.
   *
   * Only `compose` with `draw` produces code at all: the tokens, the easings
   * and the style list are computed here and returned by the handler, because
   * a design decision does not need the canvas to be open. When a scene IS
   * drawn, it arrives as a finished list of create calls — the layout was
   * already decided by a pure function, so nothing is left for the page to
   * work out.
   */
  generateDesignCompose(scene: { width: number; height: number; backgroundHex?: string }, ops: Array<Record<string, unknown>>, style: string, sizeWarning?: string, report: Record<string, unknown> = {}, fitTo?: { width: number; height: number }): string {
    const S = (v: unknown) => JSON.stringify(v);
    return `
// Design: compose a ${oneLine(style)} scene — ${oneLine(ops.length)} items, laid out server-side
(function() {
  if (typeof app.create !== 'function') { return { success: false, error: 'app.create unavailable — update FxTool' }; }
  const size = ${S({ width: scene.width, height: scene.height })};
  // The layout was computed for this size, so the canvas is set to it — and
  // the result SAYS so: a 1080x1080 canvas became 1280x720 silently (gate C).
  const __before = app.getCanvasSize ? app.getCanvasSize() : null;
  ${fitTo ? `// FIT, NOT RESIZE (RISO-RESIZE): this style lays out only at its own size, and the canvas is the caller's, so the
  // canvas is kept and the composition is scaled to fit it, centred, below.
  const __fit = ${S(fitTo)};` : `if (typeof app.setCanvasSize === 'function') { try { app.setCanvasSize({ width: size.width, height: size.height }); } catch (_) { /* a fixed canvas is not a failure */ } }`}
  const __after = app.getCanvasSize ? app.getCanvasSize() : null;
  const canvasResized = __before && __after && (__before.width !== __after.width || __before.height !== __after.height)
    ? { from: { width: __before.width, height: __before.height }, to: { width: __after.width, height: __after.height } } : null;
  ${scene.backgroundHex ? `if (typeof app.setBackgroundColor === 'function') { try { app.setBackgroundColor(${S(scene.backgroundHex)}); } catch (_) { /* ditto */ } }` : '// this style paints no background of its own'}
  const ops = ${S(ops)};
  const ids = [];
  const failed = [];
  for (const op of ops) {
    const { type, note, name, ...props } = op;
    try {
      const item = app.create(type, props);
      if (item) { ids.push(item.data && item.data.id); } else { failed.push({ name: name, type: type, reason: 'create returned nothing' }); }
    } catch (e) { failed.push({ name: name, type: type, reason: (e && e.message) || String(e) }); }
  }
${fitTo ? `  const __k = Math.min(__fit.width / size.width, __fit.height / size.height);
  const __dx = (__fit.width - size.width * __k) / 2, __dy = (__fit.height - size.height * __k) / 2;
  let __fitted = 0;
  for (const id of ids) {
    const it = id && app.getItemById ? app.getItemById(id) : null;
    if (it && typeof it.scale === 'function' && typeof it.translate === 'function' && typeof paper !== 'undefined') {
      it.scale(__k, new paper.Point(0, 0)); it.translate(new paper.Point(__dx, __dy)); __fitted++;
    }
  }
  const __fitReport = { canvas: __fit.width + 'x' + __fit.height, layout: size.width + 'x' + size.height, scale: Math.round(__k * 1000) / 1000, itemsFitted: __fitted,
    note: 'this style lays out only at ' + size.width + 'x' + size.height + ', so it was drawn at that size and scaled to fit your ' + __fit.width + 'x' + __fit.height + ' canvas, centred; the canvas was kept. Pass width and height for the style at its own size (the canvas is then resized).' };
  if (typeof paper !== 'undefined' && paper.view) paper.view.draw();
` : ''}  if (app.historyManager) app.historyManager.saveState();
  // A partial composition is reported as one. Half a poster that claims
  // success is worse than a poster that says which four elements are missing.
  return { success: failed.length === 0, style: ${S(style)}, itemIds: ids, itemCount: ids.length, failed: failed,${fitTo ? ' fittedToCanvas: __fitReport,' : ''}
    ...(canvasResized ? { canvasResized: canvasResized, note: 'the canvas was resized to the composition' + (${S(sizeWarning ?? '')} ? '' : '; pass width and height to compose at your canvas size') } : {}),
    ...(${S(fitTo ? '' : (sizeWarning ?? ''))} ? { warning: ${S(sizeWarning ?? '')} } : {}), ...${S(report)} };
})();`.trim();
  }

  /**
   * pinepaper_stick — the vendored stick-figure kit.
   *
   * Both facades take one options bag, so the schema's named fields are
   * reassembled into it. Naming them individually is the point: the kit's
   * options were discoverable only by reading FxTool's source.
   */
  /**
   * pinepaper_instances — a swarm of up to a million marks as one item. Every field passes through to the
   * engine, which validates it and names a bad one; the reply carries describeInstances, so a subsampled or
   * capped swarm says so (drawn vs count) in the call that made it.
   */
  generateInstances(input: InstancesInput): string {
    const S = (v: unknown) => JSON.stringify(v);
    const { action, itemId, name, ...rest } = input;
    const spec: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(rest)) if (v !== undefined) spec[k] = v;
    const refuse = (m: string) => `if (typeof app.${m} !== 'function') { return { success: false, error: 'this studio has no instances (app.${m}): update PinePaper Studio' }; }`;
    const why = `(app.lastReceipt && Array.isArray(app.lastReceipt.warnings) && app.lastReceipt.warnings.map(function (w) { return w && (w.message || w.reason); }).filter(Boolean).join(' ')) || ''`;
    switch (action) {
      case 'rules':
        return `
// Instances: the rules, layouts and shapes this studio has
(function() {
  // @engine-methods instanceRules
  ${refuse('instanceRules')}
  return Object.assign({ success: true }, app.instanceRules());
})();`.trim();
      case 'describe':
        return `
// Instances: describe ${oneLine(itemId ?? '')}
(function() {
  // @engine-methods describeInstances
  ${refuse('describeInstances')}
  const d = app.describeInstances(${S(itemId)});
  if (!d || d.ok === false) { return { success: false, error: (d && (d.error || d.reason)) || 'no swarm has the id ' + ${S(itemId)} }; }
  return Object.assign({ success: true, itemId: ${S(itemId)} }, d);
})();`.trim();
      case 'modify':
        return `
// Instances: modify ${oneLine(itemId ?? '')}
(function() {
  // @engine-methods setInstances describeInstances
  ${refuse('setInstances')}
  const r = app.setInstances(${S(itemId)}, ${S(spec)});
  if (!r || r.ok === false) { return { success: false, error: (r && (r.error || r.reason)) || ${why} || 'the swarm was not changed' }; }
  const d = app.describeInstances(${S(itemId)}) || {};
  return { success: true, itemId: ${S(itemId)}, spec: r.spec, count: d.count, drawn: d.drawn, subsampled: d.subsampled, path: d.path, determinism: d.determinism };
})();`.trim();
      case 'create':
      default:
        return `
// Instances: create a swarm${spec.count ? ` of ${oneLine(String(spec.count))}` : ''}
(function() {
  // @engine-methods describeInstances
  ${refuse('describeInstances')}
  const item = app.create('instances', ${S(spec)});
  if (!item) { return { success: false, error: ${why} || 'the studio made no swarm from that spec' }; }
  const itemId = item.data && (item.data.registryId || item.data.id);${name ? `
  try { item.name = ${S(name)}; } catch (_) {}` : ''}
  const d = app.describeInstances(itemId) || {};
  return { success: true, itemId: itemId, count: d.count, drawn: d.drawn, subsampled: d.subsampled, path: d.path, rule: d.rule, determinism: d.determinism };
})();`.trim();
    }
  }

  generateStick(input: StickInput): string {
    const S = (v: unknown) => JSON.stringify(v);
    const { action, ...rest } = input;
    const opts: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(rest)) if (v !== undefined) opts[k] = v;

    // SPREAD-THROUGH IS NOT THE SAME AS AGREEING.
    //
    // Everything above this line reaches app.stickFigure verbatim, which made
    // the schema look consumed to every guard we have while four fields meant
    // something the engine does not. The engine compares propSide against
    // 'L' | 'R', so 'right' — which the schema declared and advertised —
    // matched neither arm of that test and every prop went to the LEFT hand.
    // Nothing failed; the figure just held it in the wrong hand, forever.
    if (action === 'figure') {
      const side = typeof opts.propSide === 'string' ? opts.propSide : undefined;
      if (side) opts.propSide = side.toUpperCase().startsWith('R') ? 'R' : 'L';

      // The engine iterates opts.walk, so `true` — the form the schema itself
      // advertised as "the default" — walked exactly nowhere.
      if (opts.walk === true) opts.walk = [{ seconds: 1.2, from: 0 }];
      else if (opts.walk === false) delete opts.walk;

      // `facing` is read for chairs and for nothing else. Passing it here
      // would be accepted and ignored, which is the thing being fixed, so it
      // is refused by name instead — the add_ports precedent.
      if (opts.facing !== undefined) {
        // Built through S() rather than interpolated: the message names two
        // quoted values, and hand-escaping them into a single-quoted emitted
        // string produced a syntax error the first time.
        const msg =
          `facing is a property of a chair, not of a figure — app.stickFigure `
          + `never reads it, so ${String(opts.facing)} would have been accepted and ignored. `
          + `A figure faces the way it travels, so give it travel, or a pose that turns it. `
          + `facing belongs on action "set" with kind "chair".`;
        return `
// Stick: figure — refused, rather than accepted and ignored
({ success: false, error: ${S(msg)} });`.trim();
      }
    }

    const fn = action === 'figure' ? 'stickFigure' : 'stickSet';
    return `
// Stick: ${oneLine(action)}
(async function() {
  // @engine-methods stickFigure stickSet
  if (typeof app.${fn} !== 'function') { return { success: false, error: 'app.${fn} unavailable — update FxTool (the stick kit is vendored from mcp-cloud)' }; }
  const r = await app.${fn}(${S(opts)});
  if (!r || r.ok === false) { return { success: false, error: (r && (r.reason || r.error)) || 'the stick kit produced nothing' }; }
  return { success: true, ...r${action === 'figure' ? ", anchor: app.stickFigureAnchorsFeet === true ? 'feet' : 'hip'" : ''} };
})();`.trim();
  }

  /**
   * pinepaper_story — prose becomes a scene.
   *
   * `distill` deliberately draws nothing. A caller should be able to read what
   * the distiller made of the text and edit it before a scene is assembled
   * from it, rather than discovering the reading by looking at the result.
   */
  generateStory(input: StoryInput): string {
    const S = (v: unknown) => JSON.stringify(v);
    // nav decides the story's FORM (D109): 'scenes' = a scene chain (video),
    // 'panels' = tabs (widget). storyFromText reads options.nav; a spec carries
    // its own nav, which a top-level nav fills in when the spec has none.
    const opts = S({ ...(input.options ?? {}), ...(input.nav ? { nav: input.nav } : {}) });
    const spec = input.spec && input.nav && (input.spec as Record<string, unknown>).nav === undefined ? { ...input.spec, nav: input.nav } : input.spec;
    const cuts = input.nav === 'scenes'
      ? `\n  // The video form's cut times (s), for checking the edit.\n  try { if (app.sceneManager && app.sceneManager.getChainCuts) __out.cuts = app.sceneManager.getChainCuts(); } catch (_) {}`
      : '';
    switch (input.action) {
      case 'distill':
        return `
// Story: reduce prose to beats, drawing NOTHING
(async function() {
  if (typeof app.distillArticle !== 'function') { return { success: false, error: 'app.distillArticle unavailable — update FxTool' }; }
  const beats = await app.distillArticle(${S(input.text)});
  if (!beats) { return { success: false, error: 'the distiller made nothing of that text' }; }
  return { success: true, beats: beats };
})();`.trim();

      case 'from_text':
        return `
// Story: distill and assemble in one call
(async function() {
  if (typeof app.storyFromText !== 'function') { return { success: false, error: 'app.storyFromText unavailable — update FxTool' }; }
  const r = await app.storyFromText(${S(input.text)}, ${opts});
  if (!r || r.ok === false) { return { success: false, error: (r && (r.reason || r.error)) || 'the story did not assemble' }; }
  // NAMED FIELDS, not a spread. assembleStory returns its parts as live Paper
  // Groups, and a Paper item's graph reaches the editor's EVENT HANDLERS.
  // Structured clone — which is what the bridge uses — refuses to carry a
  // function, so the whole result threw DataCloneError and the message did not
  // survive the wrapping: an empty error string for a story that assembled
  // fine in-page. Not a cycle; JSON.stringify succeeded on this the whole time.
  // The groups have to stay for in-page callers, so the wrapper takes what
  // travels: the spec, the ids, the count.
  const __out = { success: true, nav: (r.spec && r.spec.nav) || ${S(input.nav ?? 'panels')}, spec: r.spec, partIds: r.partIds, partCount: r.partCount, beats: r.beats };${cuts}
  return __out;
})();`.trim();

      case 'apply_spec':
        return `
// Story: assemble a spec you already have
(async function() {
  if (typeof app.applyStorySpec !== 'function') { return { success: false, error: 'app.applyStorySpec unavailable — update FxTool' }; }
  const r = await app.applyStorySpec(${S(spec)}, ${opts});
  if (!r || r.ok === false) { return { success: false, error: (r && (r.reason || r.error)) || 'the spec did not assemble' }; }
  const __out = { success: true, ...r };${cuts}
  return __out;
})();`.trim();

      case 'plan_book':
        return `
// Story: lay images out as pages
(function() {
  if (typeof app.planBook !== 'function') { return { success: false, error: 'app.planBook unavailable — update FxTool' }; }
  const plan = app.planBook(${S(input.images)}, ${opts});
  if (!plan) { return { success: false, error: 'no plan came back for those images' }; }
  return { success: true, plan: plan };
})();`.trim();
    }
  }

  /**
   * pinepaper_interchange — Lottie, dotLottie, GLB, BVH, PNG sequence.
   *
   * Three of these refuse through `console.warn` and a falsy return, which the
   * production build strips — exportGLB with no perspective objects and
   * exportBVH with no rigging system both do exactly that. Over MCP there is no
   * console to read, so the PRECONDITION is checked here and named, rather than
   * letting a caller receive nothing and guess why.
   */
  // @engine-methods exportLottie exportDotLottie exportEngine.exportToStore exportEngine.readExport exportEngine.releaseExport
  generateInterchange(input: InterchangeInput): string {
    const S = (v: unknown) => JSON.stringify(v);
    const guard = (fn: string) =>
      `  if (typeof app.${fn} !== 'function') { return { success: false, error: 'app.${fn} unavailable — update FxTool' }; }`;
    const opts = S(input.options ?? {});

    switch (input.action) {
      case 'export_lottie':
      case 'export_dotlottie': {
        const fn = input.action === 'export_lottie' ? 'exportLottie' : 'exportDotLottie';
        return `
// Interchange: ${oneLine(fn)}
(async function() {
${guard(fn)}
  ${TO_DATA_URL_JS}
  const out = await app.${fn}(${opts});
  if (!out) { return { success: false, error: '${fn} produced nothing — the scene may have no animatable content' }; }
  ${input.action === 'export_lottie'
    ? `return { success: true, format: 'lottie', data: out };`
    : `const __url = await __ppToDataUrl(out, 'application/zip');
  return __url ? { success: true, format: 'dotlottie', data: __url } : { success: false, error: 'exportDotLottie returned something that is not binary' };`}
})();`.trim();
      }

      case 'import_lottie':
        return `
// Interchange: a Lottie back onto the canvas
(async function() {
${guard('importLottie')}
  // importLottie logs and returns falsy when the importer is absent — a
  // stripped console makes that indistinguishable from an empty animation.
  ${REG_ID_JS}
  const r = await app.importLottie(${S(input.data)}, ${opts});
  // importLottie ALWAYS answers { success, items, duration, warnings, errors };
  // only !r was checked, so a failed import read as a success, and the ids
  // were looked for on fields it does not have (gate N2: itemId null).
  if (!r || r.success === false) {
    const why = r && Array.isArray(r.errors) && r.errors.length ? r.errors.join('; ') : 'the Lottie did not import — it may be malformed';
    return { success: false, error: why, ...(r && r.warnings && r.warnings.length ? { warnings: r.warnings } : {}) };
  }
  const __items = Array.isArray(r.items) ? r.items : [];
  const itemIds = __items.map(function (it) { return __ppRegId(it); }).filter(Boolean);
  if (!__items.length) return { success: false, error: 'the Lottie imported no items' };
  let __b = null;
  __items.forEach(function (it) { if (it && it.bounds) __b = __b ? __b.unite(it.bounds) : it.bounds; });
  return { success: true, itemId: itemIds[0] || null, itemIds: itemIds, items: __items.length, duration: r.duration,
    bounds: __b ? { x: __b.x, y: __b.y, width: __b.width, height: __b.height } : undefined,
    ...(r.warnings && r.warnings.length ? { warnings: r.warnings } : {}) };
})();`.trim();

      case 'export_glb':
        return `
// Interchange: GLB of the perspective 3D objects
(async function() {
${guard('exportGLB')}
  // exportGLB warns and bails when nothing perspective exists. The warning is
  // stripped in production, so the precondition is checked here instead.
  const has3d = app._initialized && app._initialized.has && app._initialized.has('threeD');
  if (!has3d) { return { success: false, error: 'no perspective objects to export — create one with createObject3D first' }; }
  ${TO_DATA_URL_JS}
  const out = await app.exportGLB(${opts});
  if (!out) { return { success: false, error: 'GLB export produced nothing' }; }
  const __url = await __ppToDataUrl(out, 'model/gltf-binary');
  return __url ? { success: true, format: 'glb', data: __url } : { success: true, format: 'glb', data: out };
})();`.trim();

      case 'export_bvh':
        return `
// Interchange: BVH of one skeleton's motion
(async function() {
${guard('exportBVH')}
  // Same shape as GLB: exportBVH warns and bails without a RiggingSystem.
  const rigged = app._initialized && app._initialized.has && app._initialized.has('riggingSystem');
  if (!rigged) { return { success: false, error: 'no rig to export — create a skeleton first (pinepaper_rigging)' }; }
  const out = await app.exportBVH(${S(input.skeletonId)}, ${opts});
  if (!out) { return { success: false, error: 'BVH export produced nothing for skeleton ' + ${S(input.skeletonId)} }; }
  return { success: true, format: 'bvh', skeletonId: ${S(input.skeletonId)}, data: out };
})();`.trim();

      case 'export_png_sequence':
        return `
// Interchange: one PNG per frame
(async function() {
${guard('exportPNGSequence')}
  // The studio does not size a sequence to the scene: without duration / fps
  // it writes its own default (measured 45 frames = 3 s at 15 fps for a 1 s
  // scene, 29 of them duplicates). Said in the result when that happened.
  const __pngSeqDefaults = ${JSON.stringify((() => {
    const o = (input.options ?? {}) as Record<string, unknown>;
    const missing = ['duration', 'fps'].filter((k) => o[k] === undefined);
    return missing.length ? { defaultsUsed: missing, note: `${missing.join(' and ')} not given, so the studio's own default length was used — it does not follow the scene (runs have measured 45 and 90 frames). Pass options.duration and options.fps to match the scene.` } : {};
  })())};
  const out = await app.exportPNGSequence(${opts});
  if (!out) { return { success: false, error: 'PNG sequence produced nothing' }; }
  // A BLOB SERIALISES TO {}. exporter.export() answers a Blob, and returning it
  // raw produced a success whose result was an empty object — which reads as
  // "it worked and gave me nothing" rather than "the bytes could not cross
  // the bridge". Structured clone drops a Blob's
  // contents; only a string survives.
  if (typeof Blob !== 'undefined' && out instanceof Blob) {
    const dataUrl = await new Promise(function(res, rej) {
      const fr = new FileReader();
      fr.onload = function() { res(fr.result); };
      fr.onerror = function() { rej(new Error('could not read the PNG sequence')); };
      fr.readAsDataURL(out);
    });
    return Object.assign({ success: true, format: 'png-sequence', data: dataUrl, mimeType: out.type || 'application/zip', size: out.size }, __pngSeqDefaults);
  }
  if (Array.isArray(out)) {
    // NOT A SAVED FILE, and said so in fields: file null, and why.
    return { success: true, format: 'png-sequence', frames: out.length, file: null,
      why: 'the frames stayed in the page: the studio returned them as a list of frames, not a file, so no file was written. Pass download: true to have the browser download them as a zip.',
      note: 'the frames stayed in the page — pass download: true to write them out.' };
  }
  // download: true — the studio handed the zip to the BROWSER's download, so no bytes reached this server and no file
  // was written by it. Said in fields, so it cannot be read as a saved file.
  return { success: true, format: 'png-sequence', result: out, file: null,
    why: 'the studio handed the zip to the browser as a download (download: true): it went to the browser\\'s download folder, no bytes reached the MCP server, and the server wrote no file.' };
})();`.trim();
    }
  }

  /**
   * pinepaper_sound — synthesis, and the drawing that is the same object.
   *
   * Every facade here rides `app.audioGraph`, which is lazily built, so each
   * action guards the METHOD rather than assuming the graph. The canvas half
   * (`create`, `timbre_from_path`) goes through PinePaper directly.
   */
  generateSound(input: SoundInput): string {
    const S = (v: unknown) => JSON.stringify(v);
    const guard = (fn: string) =>
      `  if (typeof app.${fn} !== 'function') { return { success: false, error: 'app.${fn} unavailable — update FxTool' }; }`;
    const simple = (fn: string, args: string, key: string, label: string) => key === 'played' ? `
// Sound: ${oneLine(label)}
(function() {
${guard(fn)}
  // A play that returns no voice played nothing, and reported success (gate
  // sweep D, 1.6.19). A headless studio may have no audio output at all.
  const __v = app.${fn}(${args});
  if (__v == null) { return { success: false, error: 'nothing played: the studio returned no voice (it may have no audio output). Placed sounds (create, sequence) and render_soundtrack work without one.' }; }
  return { success: true, played: __v };
})();`.trim() : `
// Sound: ${oneLine(label)}
(function() {
${guard(fn)}
  return { success: true, ${key}: app.${fn}(${args}) };
})();`.trim();

    switch (input.action) {
      case 'list_instruments': return simple('listInstruments', '', 'instruments', 'the instrument catalogue');
      case 'list_percussion': return simple('listPercussion', '', 'percussion', 'the percussion catalogue');
      case 'list_sfx': return simple('listSfx', '', 'sfx', 'the SFX catalogue');

      case 'play_tone': return simple('playTone', `${S(input.note)}, ${S(input.options ?? {})}`, 'played', `tone ${input.note}`);
      case 'play_chord': return simple('playChord', `${S(input.root)}, ${S(input.chord)}, ${S(input.options ?? {})}`, 'played', `${input.chord} chord on ${input.root}`);
      case 'chord_frequencies': return simple('chordFrequencies', `${S(input.root)}, ${S(input.chord)}, ${S(input.options ?? {})}`, 'frequencies', `the Hz of ${input.chord} on ${input.root}`);
      case 'play_percussion': return simple('playPercussion', `${S(input.name)}, ${S(input.options ?? {})}`, 'played', `percussion ${input.name}`);
      case 'play_sfx': return simple('playSfx', `${S(input.name)}, ${S(input.options ?? {})}`, 'played', `sfx ${input.name}`);
      // options are merged into the spec, as play_tone's are; play_spec and
      // play_from_text dropped them (gate sweep D).
      case 'play_spec': return simple('playSound', `Object.assign({}, ${S(input.spec)}, ${S(input.options ?? {})})`, 'played', 'a raw spec');
      case 'play_from_text': return input.options
        ? simple('playSound', `Object.assign({}, app.buildSoundFromText(${S(input.text)}) || {}, ${S(input.options)})`, 'played', 'a described sound')
        : simple('playSoundFromText', S(input.text), 'played', 'a described sound');

      case 'from_text':
        return `
// Sound: resolve ${jsLiteral(input.text)} to a spec WITHOUT playing it
(function() {
${guard('buildSoundFromText')}
  const spec = app.buildSoundFromText(${S(input.text)});
  // A description the resolver cannot read comes back empty rather than
  // throwing. Saying so beats handing back a spec that plays silence.
  if (!spec) { return { success: false, error: 'could not resolve ' + ${S(input.text)} + ' into a sound' }; }
  return { success: true, spec: spec };
})();`.trim();

      // DEFINING A SOUND. The engine's three tables are "a curated starting set,
      // not a claim that music contains six instruments" — its words. Anything
      // it does not model can be registered at runtime and is then first-class:
      // listInstruments() reads the LIVE table, so a defined instrument shows
      // up in list_instruments and plays by name like any built-in.
      //
      // The canonical name is RETURNED rather than assumed. Registration
      // normalises to [a-z][a-z0-9_-]{0,31}, so a model that registers
      // 'Rhodes' and then plays 'Rhodes' is playing something that does not
      // exist — the name it actually got is 'rhodes', and it needs to be told.
      case 'define_instrument':
      case 'define_percussion':
      case 'define_sfx': {
        const fn = input.action === 'define_instrument' ? 'registerInstrument'
          : input.action === 'define_percussion' ? 'registerPercussion' : 'registerSfx';
        const listFn = input.action === 'define_instrument' ? 'listInstruments'
          : input.action === 'define_percussion' ? 'listPercussion' : 'listSfx';
        const spec = {
          ...(input.partials ? { partials: input.partials } : {}),
          ...(input.envelope ? { envelope: input.envelope } : {}),
          ...(input.gain !== undefined ? { gain: input.gain } : {}),
          ...(input.aliases ? { aliases: input.aliases } : {}),
          ...(input.noise !== undefined ? { noise: input.noise } : {}),
          ...(input.noiseFreq !== undefined ? { noiseFreq: input.noiseFreq } : {}),
          ...(input.hz !== undefined ? { hz: input.hz } : {}),
          ...(input.pitch ? { pitch: input.pitch } : {}),
        };
        // @engine-methods registerInstrument registerPercussion registerSfx
        // The guard below is INTERPOLATED — `guard(fn)` takes a variable, not a
        // literal — so sync-engine-methods.mjs cannot read the names out of it
        // and the studio probe would report a studio as complete while never
        // checking the method a caller needs. It extracted only
        // renderSoundtrackWav until this line existed.
        return `
// Sound: define ${oneLine(input.name)} at runtime
(function() {
${guard(fn)}
  var name;
  // The engine THROWS on an unusable name or a silent spec, with a message
  // naming what was wrong. That is the useful answer, so it is caught and
  // returned rather than allowed to surface as a bridge error with no subject.
  try { name = app.${fn}(${S(input.name)}, ${S(spec)}); }
  catch (e) { return { success: false, error: (e && e.message) || String(e) }; }
  var listed = typeof app.${listFn} === 'function' ? app.${listFn}() : null;
  var found = Array.isArray(listed)
    ? listed.some(function (x) { return (x && x.name) === name; })
    : null;
  return {
    success: true,
    // The name the engine CHOSE, which is what plays. Registering 'Rhodes'
    // returns 'rhodes'.
    canonicalName: name,
    requestedName: ${S(input.name)},
    normalised: name !== ${S(input.name)},
    // Defined but unlistable would be a capability nobody can name. Proven per
    // call rather than assumed, because it is one table lookup.
    listed: found,
  };
})();`.trim();
      }

      case 'render_soundtrack': {
        const opts = {
          // A top-level duration was stripped by the schema and the render
          // used its default length, silently; both spellings are read now.
          ...(typeof input.duration === 'number' ? { duration: input.duration }
            : typeof input.options?.duration === 'number' ? { duration: input.options.duration } : {}),
          ...(input.sampleRate !== undefined ? { sampleRate: input.sampleRate } : {}),
          ...(input.bitDepth !== undefined ? { bitDepth: input.bitDepth } : {}),
        };
        return `
// Sound: mix every placed sound to a WAV, offline
(function() {
${guard('renderSoundtrackWav')}
  var r = app.renderSoundtrackWav(${S(opts)});
  // BARE NULL MEANS "NO SOUNDS PLACED". Returned for an empty scene and for a
  // scene whose sounds all failed to mix — indistinguishable from a malfunction
  // unless it is named, and "the export produced nothing" is the report that
  // sends someone debugging the exporter instead of placing a sound.
  if (!r || !r.wav) {
    return { success: false, error: 'no sounds are placed on this scene, so there is no soundtrack to render. Create one with action "create", or place an existing sound with "set_placement".' };
  }
  var bytes = r.wav;
  // Uint8Array cannot cross the bridge; base64 in chunks, because
  // String.fromCharCode.apply over a multi-megabyte array blows the stack.
  var bin = '';
  for (var i = 0; i < bytes.length; i += 8192) {
    bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 8192));
  }
  return {
    success: true,
    wavBase64: btoa(bin),
    byteLength: bytes.length,
    duration: r.duration,
    sampleRate: r.sampleRate,
    ${SOUNDTRACK_SOUNDS_JS},
    placed: r.placed,
    // DROPPED IS THE SECOND SILENT REFUSAL. A mix with placed > 0 and dropped
    // > 0 is a valid WAV that is quietly missing sounds — the same shape as an
    // item list capped below its own itemCount. Reported only when it happened,
    // so the marker stays meaningful.
    ...(r.dropped > 0 ? { dropped: r.dropped, incomplete:
      'mixed ' + r.placed + ' sound(s); ' + r.dropped + ' could not be rendered and are absent from this file' } : {}),
  };
})();`.trim();
      }

      case 'create': {
        // visual: false means no drawing options. The chip is editor-only, and no export draws it.
        const v = (input.visual || {}) as Record<string, unknown>;
        const { startTime, duration, ...visualOnly } = v;
        const placement = (startTime !== undefined || duration !== undefined)
          ? { ...(startTime !== undefined ? { startTime } : {}), ...(duration !== undefined ? { duration } : {}) }
          : null;
        return `
// Sound: draw it AS a waveform path — the item and the sound are one thing
(function() {
${guard('createSound')}
  const item = app.createSound(${S(input.spec ?? {})}, ${S(visualOnly)});
  if (!item) { return { success: false, error: 'the sound produced no waveform path' }; }
  const _sid = item.data && item.data.id;
  // ONE CALL PER CUE, NOT TWO. startTime/duration were stripped from visual,
  // so placing a cue meant create + set_placement every time — a pilot made
  // 160 calls where 80 would do. Applied here when given, using the same
  // setSoundPlacement the separate action calls.
  ${placement ? `if (_sid && app.setSoundPlacement) { app.setSoundPlacement(_sid, ${S(placement)}); }` : ''}
  return { success: true, itemId: _sid, itemType: 'sound'${placement ? `, placement: ${S(placement)}` : ''} };
})();`.trim();
      }

      case 'sequence': {
        // ONE CALL FOR A WHOLE BED.
        //
        // Every cue was create + set_placement, so a 112-cue music bed cost 112
        // round trips once visual.startTime landed and 224 before it. Nothing
        // about the work needs a trip each: the cues are independent, they
        // differ only in time and spec, and the page can loop.
        //
        // Each cue is reported individually. A bed where three cues failed and
        // 109 worked is not a failure, and it is not a success either — the
        // caller needs to know WHICH, so placed/failed come back by index.
        const cues = (input.cues ?? []) as Array<Record<string, unknown>>;
        return `
// Sound: a whole sequence of cues, created and placed in one pass
(function() {
${guard('createSound')}
  const cues = ${S(cues)};
  const placed = [];
  const failed = [];
  for (let i = 0; i < cues.length; i++) {
    const c = cues[i];
    try {
      // The engine reads spec.instrument and never preset, so a preset cue
      // played a plain sine (gate sweep D).
      const spec = c.spec || (c.preset ? { instrument: c.preset, note: c.note } : null);
      if (!spec) { failed.push({ index: i, t: c.t, error: 'neither spec nor preset' }); continue; }
      const item = app.createSound(spec, c.visual || {});
      if (!item) { failed.push({ index: i, t: c.t, error: 'the cue produced no waveform path' }); continue; }
      const id = item.data && item.data.id;
      if (id && app.setSoundPlacement) {
        app.setSoundPlacement(id, { startTime: c.t, ...(c.duration ? { duration: c.duration } : {}) });
      }
      placed.push({ index: i, itemId: id, t: c.t });
    } catch (e) {
      failed.push({ index: i, t: c.t, error: (e && e.message) || 'cue failed' });
    }
  }
  return {
    success: failed.length === 0,
    action: 'sequence',
    placed: placed.length,
    itemIds: placed.map(function(p) { return p.itemId; }),
    cues: placed,
    ...(failed.length ? { failed: failed, error: failed.length + ' of ' + cues.length + ' cues did not sound — see failed[] for which.' } : {}),
  };
})();`.trim();
      }

      case 'timbre_from_path':
        return `
// Sound: read a drawn path's shape as harmonic content
(function() {
${guard('timbreFromPath')}
  const item = app.getItemById ? app.getItemById(${S(input.itemId)}) : null;
  // timbreFromPath answers a flat {partials:[{h:1,amp:1}]} for anything that is
  // not a path with length — a real timbre and a refusal look identical, so the
  // item is checked HERE instead of reading that back as an answer.
  if (!item) { return { success: false, error: 'no such item: ' + ${S(input.itemId)} }; }
  if (typeof item.getPointAt !== 'function' || !(item.length > 0)) {
    return { success: false, error: 'timbre needs a path with length — ' + ${S(input.itemId)} + ' is not one' };
  }
  return { success: true, timbre: app.timbreFromPath(item, ${S(input.samples ?? 256)}) };
})();`.trim();

      case 'set_placement': return simple('setSoundPlacement', `${S(input.itemId)}, ${S(input.placement ?? {})}`, 'placed', 'placement');
      case 'remove': return simple('removeSound', S(input.itemId), 'removed', 'remove');
      case 'stop_all': return simple('stopSounds', '', 'stopped', 'stop everything');
    }
  }

  /**
   * pinepaper_motion — the generators' Animation knob for any group.
   *
   * animateItems returns `{error}` on failure, NOT `{ok:false, reason}` like
   * the path facades — reading the wrong key here turns "could not attach
   * \"ripple\" (frame-callback limit reached?)" into undefined.
   */
  generateMotion(input: MotionInput): string {
    const S = (v: unknown) => JSON.stringify(v);
    if (input.action === 'list') {
      return `
// The engine's own motion catalogue — motions, waveforms, origins, knobs
(async function() {
  if (typeof app.listGeneratorMotions !== 'function') { return { success: false, error: 'app.listGeneratorMotions unavailable — update FxTool' }; }
  const c = await app.listGeneratorMotions();
  return { success: true, ...c };
})();`.trim();
    }

    const target = input.itemIds && input.itemIds.length ? S(input.itemIds) : S(input.itemId);
    const opts: Record<string, unknown> = { animation: input.motion };
    for (const k of ['speed', 'intensity', 'waveform', 'origin', 'seed'] as const) {
      if (input[k] !== undefined) opts[k] = input[k];
    }
    return `
// Motion: ${oneLine(input.motion)} on ${input.itemIds?.length ? `${oneLine(input.itemIds.length)} items` : input.itemId}
(async function() {
  if (typeof app.animateItems !== 'function') { return { success: false, error: 'app.animateItems unavailable — update FxTool' }; }
  const r = await app.animateItems(${target}, ${S(opts)});
  // An unknown motion comes back with the known list attached, so a caller can
  // correct itself without a second round trip.
  if (!r || r.error) { return { success: false, error: (r && r.error) || 'the motion did not attach', motions: r && r.motions }; }
  return { success: true, motion: ${S(input.motion)} };
})();`.trim();
  }

  /**
   * pinepaper_path — the destructive path operations.
   *
   * Every facade here returns `{ok:false, reason}` and names its own refusal
   * ("a boolean needs at least two paths", "that path has no stroke to
   * outline"), so the reason is passed through rather than reworded. A second
   * wording for one condition is the thing to avoid, not the guard.
   */
  generatePathOp(input: PathOpInput): string {
    const S = (v: unknown) => JSON.stringify(v);
    const guard = (fn: string) =>
      `  if (typeof app.${fn} !== 'function') { return { success: false, error: 'app.${fn} unavailable — update FxTool' }; }`;
    // Paper items in the engine's answer become their registry ids: spread
    // as-is they serialised to raw Paper dumps (1.6.19 gate: boolean,
    // outline_stroke and pattern).
    const pass = (expr: string) => `
  ${REG_ID_JS}
  const __isItem = function (v) { return v && typeof v === 'object' && typeof v.className === 'string' && 'bounds' in v; };
  const __clean = function (v) { return __isItem(v) ? (__ppRegId(v) || ('paper:' + v.id)) : (Array.isArray(v) && v.some(__isItem) ? v.map(__clean) : v); };
  const r = ${expr};
  if (!r || r.ok === false) { return { success: false, error: (r && r.reason) || 'the engine refused the operation' }; }
  const out = { success: true };
  Object.keys(r).forEach(function (k) { out[k] = __clean(r[k]); });
  // itemId, as every other tool names it; the engine says id (gate run 3).
  if (out.itemId === undefined && typeof out.id === 'string') out.itemId = out.id;
  return out;`;

    switch (input.action) {
      case 'boolean':
        return `
// Path boolean: ${oneLine(input.op)} — CONSUMES its operands and leaves one result
(function() {
${guard('booleanOp')}${pass(`app.booleanOp(${S(input.itemIds)}, ${S(input.op)})`)}
})();`.trim();

      case 'simplify':
        return `
// Simplify: fewer segments, same shape
(function() {
${guard('simplifyPath')}${pass(`app.simplifyPath(${S(input.itemId)}${input.tolerance !== undefined ? `, ${S(input.tolerance)}` : ''})`)}
})();`.trim();

      case 'outline_stroke':
        return `
// Outline stroke: a stroked line becomes a filled shape of the same width
(function() {
${guard('outlineStroke')}${pass(`app.outlineStroke(${S(input.itemId)}, ${S(input.tolerance !== undefined ? { tolerance: input.tolerance } : {})})`)}
})();`.trim();

      case 'toggle_closed':
        return `
// Open or close the path
(function() {
${guard('togglePathClosed')}${pass(`app.togglePathClosed(${S(input.itemId)})`)}
})();`.trim();

      case 'pattern':
        return `
// Pattern: repeat the item — ${oneLine(input.kind)}
(function() {
${guard('patternFrom')}${pass(`app.patternFrom(${S(input.itemId)}, ${S(input.kind)}, ${S(input.pattern ?? {})})`)}
})();`.trim();

      case 'get_geometry':
        return `
// Read the path's segments back
(function() {
${guard('getPathGeometry')}
  const g = app.getPathGeometry(${S(input.itemId)}, {});
  // null means no such item — the one facade here that does NOT name its
  // refusal, so this is the one place a wording is supplied rather than passed.
  if (!g) { return { success: false, error: 'no such item: ' + ${S(input.itemId)} }; }
  return { success: true, geometry: g };
})();`.trim();

      case 'set_locked':
        return `
// Lock or unlock — a locked item is also unselectable and undraggable
(function() {
${guard('setItemLocked')}${pass(`app.setItemLocked(${S(input.itemId)}, ${S(input.locked)})`)}
})();`.trim();

      case 'unlock_all':
        return `
// Unlock everything on the canvas
(function() {
${guard('unlockAllItems')}${pass('app.unlockAllItems()')}
})();`.trim();
    }
  }

  /**
   * One-shot image crop via the PinePaper.cropImage facade (Track A parity).
   * The replacement raster keeps the item's registry id.
   */
  generateCropImage(input: CropImageInput): string {
    const opts = input.aspectRatio ? JSON.stringify({ aspectRatio: input.aspectRatio }) : '{}';
    return `
// Crop image ${oneLine(input.itemId)}
(async function() {
  if (typeof app.cropImage !== 'function') { return { success: false, error: 'app.cropImage unavailable — update FxTool to a build with one-shot image ops' }; }
  const result = await app.cropImage(${JSON.stringify(input.itemId)}, ${JSON.stringify(input.rect)}, ${opts});
  if (!result) { return { success: false, error: 'crop failed — item is not a raster or rect does not intersect it' }; }
  return { success: true, itemId: result.data.id, width: Math.round(result.width), height: Math.round(result.height) };
})();`.trim();
  }

  /**
   * One-shot chroma key (background removal) via PinePaper.applyChromaKey.
   * Threshold/smoothing auto-estimate when omitted.
   */
  generateChromaKey(input: ChromaKeyInput): string {
    const opts = JSON.stringify({
      ...(input.color !== undefined ? { color: input.color } : {}),
      ...(input.threshold !== undefined ? { threshold: input.threshold } : {}),
      ...(input.smoothing !== undefined ? { smoothing: input.smoothing } : {}),
    });
    return `
// Chroma-key image ${oneLine(input.itemId)}
(async function() {
  if (typeof app.applyChromaKey !== 'function') { return { success: false, error: 'app.applyChromaKey unavailable — update FxTool to a build with one-shot image ops' }; }
  const result = await app.applyChromaKey(${JSON.stringify(input.itemId)}, ${opts});
  if (!result) { return { success: false, error: 'chroma key failed — item is not a raster or the color is invalid' }; }
  return { success: true, itemId: result.data.id, params: result.data.chromaKeyParams };
})();`.trim();
  }

  /**
   * Rigging (skeletons/bones/IK/breakdown-pose keyframes) via app.riggingSystem.
   * One consolidated emitter; each action maps 1:1 to a riggingSystem method with
   * FxTool's exact param contract. Guarded on app.riggingSystem.
   */
  generateRigging(input: RiggingInput): string {
    const g = `  const R = app.riggingSystem;
  if (!R) { return { success: false, error: 'app.riggingSystem unavailable — update FxTool to a rigging-capable build' }; }`;
    const wrap = (comment: string, body: string) => `\n// ${comment}\n(function() {\n${g}\n${body}\n})();`.trim();
    const S = (v: unknown) => JSON.stringify(v);
    switch (input.action) {
      case 'create_skeleton': {
        const root = input.rootPosition ? S(input.rootPosition) : S({ x: 400, y: 300 });
        return wrap('Rigging: create skeleton',
          `  const skeletonId = R.createSkeleton(${S(input.name ?? null)}, ${root});
  if (app.historyManager) app.historyManager.saveState();
  if (!skeletonId) { return { success: false, action: 'create_skeleton', error: "the engine returned no skeleton id — createSkeleton does not normally fail, so treat this as a broken rigging subsystem rather than bad input" }; }
  return { success: true, action: 'create_skeleton', skeletonId: skeletonId };`);
      }
      case 'add_bone': {
        // DEGREES IN, RADIANS OUT. The schema says degrees and every other
        // angle on this surface is degrees, but RiggingSystem stores what it is
        // given and _solveFKRecursive feeds it straight to Math.cos/Math.sin.
        // So a documented 90 was read as 90 radians and the character exploded
        // on the first pose — silently, because a wrong pose is not an error.
        // Converted here so the tool keeps the vocabulary it advertises.
        // BOTH SPELLINGS, deliberately. The engine's _angleRad prefers
        // `angleDegrees` and converts it, so the new build reads the caller's
        // intent verbatim instead of trusting arithmetic done out here. `angle`
        // carries the same value already in radians, which is what an older
        // build reads — it has no angleDegrees and would see 0. Identical
        // result on both, and the units are stated rather than implied.
        const config = S({
          ...(input.name !== undefined ? { name: input.name } : {}),
          ...(input.parentBoneId !== undefined ? { parentBoneId: input.parentBoneId } : {}),
          ...(input.length !== undefined ? { length: input.length } : {}),
          ...(input.angle !== undefined ? { angleDegrees: input.angle, angle: (input.angle * Math.PI) / 180 } : {}),
          ...(input.flexibility !== undefined ? { flexibility: input.flexibility } : {}),
          ...(input.segments !== undefined ? { segments: input.segments } : {}),
        });
        return wrap('Rigging: add bone',
          `  const boneId = R.addBone(${S(input.skeletonId)}, ${config});
  if (app.historyManager) app.historyManager.saveState();
  if (!boneId) { return { success: false, action: 'add_bone', error: "no such skeleton. Call list_skeletons for the ids that exist" }; }
  return { success: true, action: 'add_bone', boneId: boneId };`);
      }
      case 'attach_item': {
        const opts = S(input.attachPoint !== undefined ? { attachPoint: input.attachPoint } : {});
        return wrap('Rigging: attach item to bone',
          `  const ok = R.attachItem(${S(input.skeletonId)}, ${S(input.boneId)}, ${S(input.itemId)}, ${opts});
  if (app.historyManager) app.historyManager.saveState();
  if (!ok) { return { success: false, action: 'attach_item', error: "no such skeleton, or no such bone on it. list_bones gives the bone ids for a skeleton" }; }
  return { success: true, action: 'attach_item', itemId: ${S(input.itemId)}, boneId: ${S(input.boneId)} };`);
      }
      case 'create_ik_chain': {
        const config = S({
          boneIds: input.boneIds,
          ...(input.name !== undefined ? { name: input.name } : {}),
          ...(input.solverType !== undefined ? { solverType: input.solverType } : {}),
          ...(input.iterations !== undefined ? { iterations: input.iterations } : {}),
          ...(input.tolerance !== undefined ? { tolerance: input.tolerance } : {}),
          ...(input.strength !== undefined ? { strength: input.strength } : {}),
          ...(input.poleVector !== undefined ? { poleVector: input.poleVector } : {}),
        });
        return wrap('Rigging: create IK chain',
          `  const chainId = R.createIKChain(${S(input.skeletonId)}, ${config});
  if (app.historyManager) app.historyManager.saveState();
  if (!chainId) { return { success: false, action: 'create_ik_chain', error: "no such skeleton, or fewer than 2 boneIds — a chain needs at least two bones to solve. Call list_bones for the ids on this rig" }; }
  return { success: true, action: 'create_ik_chain', chainId: chainId };`);
      }
      case 'add_pose_keyframe': {
        const opts = S({
          ...(input.favor !== undefined ? { favor: input.favor } : {}),
          ...(input.breakdown !== undefined ? { breakdown: input.breakdown } : {}),
          ...(input.curve !== undefined ? { curve: input.curve } : {}),
          ...(input.boneOffsets !== undefined ? { boneOffsets: input.boneOffsets } : {}),
          ...(input.movingHold !== undefined ? { movingHold: input.movingHold } : {}),
          ...(input.holdDrift !== undefined ? { holdDrift: input.holdDrift } : {}),
        });
        // Same unit conversion as add_bone: an inline pose is { boneId: angleDeg }
        // by the schema, and the solver reads radians. A SAVED pose is a string
        // id and is passed through untouched — those angles are already in the
        // engine's own units.
        const poseArg = (input.pose !== null && typeof input.pose === 'object')
          ? S(Object.fromEntries(Object.entries(input.pose as Record<string, number>)
              .map(([bone, deg]) => [bone, (deg * Math.PI) / 180])))
          : S(input.pose);
        return wrap('Rigging: add pose keyframe',
          `  const ok = R.addPoseKeyframe(${S(input.skeletonId)}, ${input.time}, ${poseArg}, ${S(input.easing ?? 'linear')}, ${opts});
  if (app.historyManager) app.historyManager.saveState();
  if (!ok) { return { success: false, action: 'add_pose_keyframe', error: "no such skeleton, or 'pose' named a saved pose that does not exist. Pass an inline { boneId: angleDeg } map instead, or list_poses for the saved ones" }; }
  return { success: true, action: 'add_pose_keyframe', time: ${input.time} };`);
      }
      case 'set_target_path': {
        const opts = S({
          ...(input.duration !== undefined ? { duration: input.duration } : {}),
          ...(input.loop !== undefined ? { loop: input.loop } : {}),
        });
        return wrap('Rigging: set IK target path',
          `  const ok = R.setTargetPath(${S(input.skeletonId)}, ${S(input.chainId)}, ${S(input.waypoints)}, ${opts});
  if (app.historyManager) app.historyManager.saveState();
  if (!ok) { return { success: false, action: 'set_target_path', error: "no such skeleton, no such IK chain on it, or waypoints was not an array. create_ik_chain returns the chainId to use here" }; }
  return { success: true, action: 'set_target_path', chainId: ${S(input.chainId)} };`);
      }
      case 'save_pose':
        return wrap('Rigging: save pose',
          `  const poseId = R.savePose(${S(input.skeletonId)}, ${S(input.name ?? null)});
  if (app.historyManager) app.historyManager.saveState();
  if (!poseId) { return { success: false, action: 'save_pose', error: "no such skeleton. A pose is a snapshot of ITS bone angles, so the skeleton has to exist first — call list_skeletons" }; }
  return { success: true, action: 'save_pose', poseId: poseId };`);
      case 'save_shape_key':
        return wrap('Rigging: save shape key',
          `  const shapeKeyId = R.saveShapeKey(${S(input.skeletonId)}, ${S(input.name ?? null)});
  if (app.historyManager) app.historyManager.saveState();
  if (!shapeKeyId) { return { success: false, action: 'save_shape_key', error: "no such skeleton, or nothing is attached to its bones — a shape key snapshots the attached items, so a bare skeleton has nothing to capture" }; }
  return { success: true, action: 'save_shape_key', shapeKeyId: shapeKeyId };`);

      // ── Pose motion. Every case below maps 1:1 to a method that exists on
      // riggingSystem (or, for stitch_poses, a PinePaper facade) — checked
      // against the engine source, not against the docs, because the docs have
      // named tools that were never registered before now.
      case 'list_skeletons':
        return wrap('Rigging: list skeletons',
          `  const skeletons = R.listSkeletons();
  return { success: true, action: 'list_skeletons', skeletons: skeletons, count: skeletons.length };`);
      case 'list_bones':
        // Without this an inline pose is unwritable: a pose is
        // { boneId: angleDeg } and nothing else returns a bone id.
        return wrap('Rigging: list bones',
          `  if (typeof R.listBones !== 'function') { return { success: false, error: 'listBones unavailable — update FxTool' }; }
  // A bone's angle is stored in RADIANS, and every door that WRITES an angle takes DEGREES. Read back as stored, a
  // listed angle put into a pose was 57 times too large; angleDeg is the same angle in the unit a pose takes.
  const bones = R.listBones(${S(input.skeletonId)}).map(function(b) { return typeof b.angle === 'number' ? Object.assign({}, b, { angleDeg: Math.round(b.angle * 180 / Math.PI * 1000) / 1000 }) : b; });
  return { success: true, action: 'list_bones', bones: bones, count: bones.length, units: 'angleDeg is degrees, the unit an inline pose takes; angle is the same value in radians, as the studio stores it' };`);
      case 'list_pose_libraries':
        return wrap('Rigging: list pose libraries',
          `  return (async function() {
    if (typeof R.ensurePoseLibraries !== 'function') { return { success: false, error: 'pose libraries unavailable — update FxTool' }; }
    const names = await R.ensurePoseLibraries();
    return { success: true, action: 'list_pose_libraries', libraries: names.libraries, transitions: names.transitions };
  })();`);
      case 'load_pose_library': {
        // The libraries used to load only from an editor button, so every
        // agent ran with none and got null from every preset name. Awaited
        // here so the guarantee is real rather than dependent on whether a
        // human happened to click something earlier in the session.
        const map = input.boneMap ? S(input.boneMap) : 'null';
        return wrap('Rigging: load a stock pose library',
          `  return (async function() {
    if (typeof R.ensurePoseLibraries !== 'function') { return { success: false, error: 'pose libraries unavailable — update FxTool' }; }
    const avail = await R.ensurePoseLibraries();
    let boneMap = ${map};
    if (!boneMap) {
      boneMap = {};
      for (const b of (R.listBones ? R.listBones(${S(input.skeletonId)}) : [])) { if (b.name) boneMap[b.name] = b.id; }
    }
    const res = R.loadPoseLibrary(${S(input.skeletonId)}, ${S(input.libraryName)}, boneMap);
    if (!res) { return { success: false, action: 'load_pose_library', error: 'no such library, or none of its bone names matched this rig. Available: ' + avail.libraries.join(', '), available: avail.libraries }; }
    if (app.historyManager) app.historyManager.saveState();
    return { success: true, action: 'load_pose_library', library: ${S(input.libraryName)}, poses: res };
  })();`);
      }
      case 'list_poses':
        return wrap('Rigging: list poses',
          `  const poses = R.listPoses(${S(input.skeletonId ?? null)});
  return { success: true, action: 'list_poses', poses: poses, count: poses.length };`);
      case 'load_pose':
        return wrap('Rigging: load pose',
          `  const ok = R.loadPose(${S(input.poseId)});
  if (app.historyManager) app.historyManager.saveState();
  if (!ok) { return { success: false, action: 'load_pose', error: "no such pose, or the skeleton it was saved against is gone. list_poses for what is still loadable" }; }
  return { success: true, action: 'load_pose', poseId: ${S(input.poseId)} };`);
      case 'interpolate_poses':
        return wrap('Rigging: interpolate poses',
          `  // interpolatePoses RETURNS the blended angles and changes nothing; they were discarded and the call said success.
  const angles = R.interpolatePoses(${S(input.poseIdA)}, ${S(input.poseIdB)}, ${input.t ?? 0.5});
  if (!angles) { return { success: false, action: 'interpolate_poses', error: "one of the two poses does not exist, or they belong to DIFFERENT skeletons — blending across rigs is not defined. Call list_poses to see which skeleton each belongs to" }; }
  const __pose = R.getPose(${S(input.poseIdA)});
  const skeletonId = __pose && __pose.skeletonId;
  if (!skeletonId || typeof R.applyBoneAngles !== 'function') { return { success: false, action: 'interpolate_poses', boneAngles: angles, error: 'the blend was computed but could not be applied: this studio does not say which skeleton pose ' + ${S(input.poseIdA)} + ' belongs to. Apply boneAngles yourself, or key them with add_pose_keyframe.' }; }
  R.applyBoneAngles(skeletonId, angles);
  if (app.historyManager) app.historyManager.saveState();
  return { success: true, action: 'interpolate_poses', t: ${input.t ?? 0.5}, skeletonId: skeletonId, applied: true, boneAngles: angles, boneAnglesDeg: Object.fromEntries(Object.entries(angles).map(function(e) { return [e[0], typeof e[1] === 'number' ? Math.round(e[1] * 180 / Math.PI * 1000) / 1000 : e[1]]; })), units: 'boneAnglesDeg is degrees, the unit an inline pose takes; boneAngles is radians, as the studio stores it' };`);
      case 'play_pose_sequence': {
        const opts = S({
          ...(input.loop !== undefined ? { loop: input.loop } : {}),
          ...(input.options ?? {}),
        });
        return wrap('Rigging: play pose sequence',
          `  const ok = R.playPoseSequence(${S(input.skeletonId)}, ${S(poseSequenceInRadians(input.sequence ?? []))}, ${opts});
  if (!ok) { return { success: false, action: 'play_pose_sequence', error: "no such skeleton, or the sequence was empty. Each key needs a 'pose' id or an inline 'angles' map — call list_poses for the saved ids" }; }
  return { success: true, action: 'play_pose_sequence', keys: ${(input.sequence ?? []).length} };`);
      }
      case 'stop_pose_sequence':
        return wrap('Rigging: stop pose sequence',
          `  const ok = R.stopPoseSequence(${S(input.skeletonId)});
  if (!ok) { return { success: false, action: 'stop_pose_sequence', error: "nothing was playing on that skeleton — this is a no-op rather than a failure" }; }
  return { success: true, action: 'stop_pose_sequence' };`);
      case 'stitch_poses': {
        // The one action on `app` rather than riggingSystem: stitching resolves
        // saved pose ids and then installs the merged sequence through the
        // ordinary player, so there is one code path and one thing to scrub.
        const opts = S({
          ...(input.blend !== undefined ? { blend: input.blend } : {}),
          ...(input.blendSteps !== undefined ? { blendSteps: input.blendSteps } : {}),
          ...(input.matchPhase !== undefined ? { matchPhase: input.matchPhase } : {}),
          ...(input.loop !== undefined ? { loop: input.loop } : {}),
          ...(input.plan !== undefined ? { plan: input.plan } : {}),
          ...(input.options ?? {}),
        });
        return wrap('Rigging: stitch pose clips',
          `  if (typeof app.stitchPoses !== 'function') { return { success: false, error: 'app.stitchPoses unavailable — update FxTool' }; }
  const res = app.stitchPoses(${S(input.skeletonId)}, ${S(input.clips ?? [])}, ${opts});
  return Object.assign({ success: !!res.ok, action: 'stitch_poses' }, res);`);
      }
      case 'apply_pose_transition':
        return wrap('Rigging: apply pose transition',
          `  return (async function() {
    if (typeof R.ensurePoseLibraries === 'function') { await R.ensurePoseLibraries(); }
    // A transition names POSES BY NAME, so it needs name → id. Requiring the
    // caller to build that by hand from list_poses is busywork with one
    // correct answer, and getting it wrong returns a bare null. Build it here
    // when it is omitted, exactly as load_pose_library builds its bone map.
    let poseIdMap = ${input.poseIdMap ? S(input.poseIdMap) : 'null'};
    if (!poseIdMap || !Object.keys(poseIdMap).length) {
      poseIdMap = {};
      for (const pose of (R.listPoses ? R.listPoses(${S(input.skeletonId)}) : [])) { if (pose.name) poseIdMap[pose.name] = pose.id; }
    }
    const res = R.applyPoseTransition(${S(input.skeletonId)}, ${S(input.transitionName)}, poseIdMap);
    if (!res) { return { success: false, action: 'apply_pose_transition', error: "no such transition, or none of its pose names are saved on this skeleton. Load the matching library first (load_pose_library), then retry — the transition plays poses BY NAME." }; }
    if (app.historyManager) app.historyManager.saveState();
    return { success: true, action: 'apply_pose_transition', transition: ${S(input.transitionName)} };
  })();`);
      case 'auto_walk':
      case 'auto_breath':
      case 'auto_idle':
      case 'auto_jump': {
        const method = { auto_walk: 'autoWalk', auto_breath: 'autoBreath', auto_idle: 'autoIdle', auto_jump: 'autoJump' }[input.action];
        // These return null when the rig has no bone the preset recognises BY
        // NAME, which is a real refusal and not an error — but `result: null`
        // tells an agent nothing, and a silent nothing is what sends it into a
        // retry loop. Say which names each one looks for.
        const needs: Record<string, string> = {
          // autoWalk cycles through SAVED poses named walk_00…walk_07 or
          // walk_contact_L/walk_passing_L/… — the ones the `humanoid` library
          // saves. It is not a procedural generator, it is a pose player, and
          // saying "needs a skeleton" when the skeleton is right there sends an
          // agent looking in the wrong place.
          auto_walk: "at least 2 saved walk poses (walk_00…, or walk_contact_L / walk_passing_L / walk_contact_R / walk_passing_R). A person or robot rig: run load_pose_library with libraryName 'humanoid' (a cat: 'quadruped') first, which saves exactly those. A rig with no walk cycle (a bird, a fish) moves another way: apply_pose_transition 'bird_flap' or 'fish_swim' (they loop), or move_root to carry it",
          auto_breath: 'a bone named spine, chest, upper_spine or body',
          auto_idle: 'a bone named head, hip, upper_hub or spine',
          auto_jump: "saved jump poses (idle, jump_anticipation, jump_apex, jump_land; load_pose_library 'humanoid' saves them). A bird has none: apply_pose_transition 'bird_flap' instead",
        };
        return wrap(`Rigging: ${input.action}`,
          `  // Through the app's door where it has one: that is where the studio writes the rig-aware receipt (auto-* kinds).
  const res = app.${method} ? app.${method}(${S(input.skeletonId)}, ${S(input.options ?? {})}) : R.${method}(${S(input.skeletonId)}, ${S(input.options ?? {})});
  // A refusal is null on older studios and { ok: false, reason, kind } on newer ones (rig-aware): both are refusals.
  const __refused = !res || res.ok === false;
  if (!__refused && app.historyManager) app.historyManager.saveState();
  // The studio's own reason first, where it gives one (rig-aware: it knows the rig); this list otherwise.
  const __why = (app.lastReceipt && Array.isArray(app.lastReceipt.warnings) ? app.lastReceipt.warnings : [])
    .filter(function (w) { return w && /^auto-/.test(String(w.kind || w.code || '')); }).map(function (w) { return w.message || w.reason; }).filter(Boolean).join(' ');
  if (__refused) { return { success: false, action: ${S(input.action)}, error: (res && res.reason) || __why || ${S(`refused — needs ${needs[input.action]}.`)}, ...(res && res.kind ? { code: res.kind } : {}) }; }
  return { success: true, action: ${S(input.action)}, result: res };`);
      }
      case 'move_root':
        return wrap('Rigging: root locomotion track',
          `  const ok = R.moveRoot(${S(input.skeletonId)}, ${S(input.keyframes ?? [])}, ${S(input.options ?? {})});
  if (!ok) { return { success: false, action: 'move_root', error: "no such skeleton, or keyframes was empty. Each key is { t, x, y } with t in SCENE SECONDS" }; }
  return { success: true, action: 'move_root', keys: ${(input.keyframes ?? []).length} };`);
      case 'stop_root_track':
        return wrap('Rigging: stop root track',
          `  const ok = R.stopRootTrack(${S(input.skeletonId)});
  if (!ok) { return { success: false, action: 'stop_root_track', error: "no root track was running on that skeleton — this is a no-op rather than a failure" }; }
  return { success: true, action: 'stop_root_track' };`);
      case 'add_secondary_motion':
        return wrap('Rigging: secondary motion',
          `  const res = R.addSecondaryMotion(${S(input.skeletonId)}, ${S(input.boneNames ?? [])}, ${S(input.options ?? {})});
  if (!res) { return { success: false, action: 'add_secondary_motion', error: "no such skeleton, or fewer than 2 of the given bone NAMES resolve on it. A spring chain needs at least two; list_bones for the names this rig uses" }; }
  return { success: true, action: 'add_secondary_motion', bones: ${(input.boneNames ?? []).length} };`);
      case 'skin_path':
        return wrap('Rigging: skin path to bones',
          `  const res = R.skinPath(${S(input.skeletonId)}, ${S(input.itemId)}, ${S(input.options ?? {})});
  if (app.historyManager) app.historyManager.saveState();
  if (!res) { return { success: false, action: 'skin_path', error: "no such skeleton or item, the item is not a path, or no bone is close enough to influence it. Skinning binds vertices to nearby bones, so the path has to overlap the rig — call list_bones to see where they are" }; }
  return { success: true, action: 'skin_path', itemId: ${S(input.itemId)} };`);
      case 'bake_animation':
        return wrap('Rigging: bake animation to keyframes',
          `  const res = R.bakeAnimation(${S(input.skeletonId)}, ${S(input.options ?? {})});
  if (res && app.historyManager) app.historyManager.saveState();
  if (!res) { return { success: false, action: 'bake_animation', error: "nothing to bake — no such skeleton, or no items are ATTACHED to its bones. Baking writes keyframes onto the attached items, so a bare skeleton has no output." }; }
  // bakeAnimation returns a MAP (itemId -> keyframes), which serialised to {},
  // and its report is a non-enumerable bakeReport (gate run 3). Read both.
  const rep = res.bakeReport || {};
  const detached = rep.detached || 0;
  return { success: (rep.written || 0) > 0 || ${input.options && (input.options as Record<string, unknown>).write === false ? 'true' : 'false'}, action: 'bake_animation',
    items: res.size, written: rep.written || 0, keyframes: rep.keyframes || 0, cleared: rep.cleared || 0, detached: detached,
    wrote: rep.wrote || [], ...(rep.skipped && rep.skipped.length ? { skipped: rep.skipped } : {}),
    ...(detached ? { note: detached + ' item(s) were DETACHED from the rig: their motion is now keyframes, and the bones no longer drive them. Pass options.detach:false to keep the rig driving.' } : {}) };`);
      case 'list_shape_keys':
        return wrap('Rigging: list shape keys',
          `  const keys = R.listShapeKeys(${S(input.skeletonId)});
  return { success: true, action: 'list_shape_keys', shapeKeys: keys, count: keys.length };`);
      case 'load_shape_key':
        return wrap('Rigging: load shape key',
          `  const ok = R.loadShapeKey(${S(input.skeletonId)}, ${S(input.shapeKeyId)}, ${input.weight ?? 1});
  if (!ok) { return { success: false, action: 'load_shape_key', error: "no such skeleton, or no such shape key on it. list_shape_keys for what is saved" }; }
  return { success: true, action: 'load_shape_key', weight: ${input.weight ?? 1} };`);

      // ── Mocap / rig import — these live on `app` (PinePaper facades), not
      // riggingSystem, and they are async, so they get their own async IIFE
      // instead of the sync `wrap` above. Each returns the facade's own result
      // object: it already carries {ok, error, warnings…} and inventing a
      // second envelope here would just hide the interesting fields.
      case 'import_bvh': {
        const opts = S({
          ...(input.view !== undefined ? { view: input.view } : {}),
          ...(input.fps !== undefined ? { fps: input.fps } : {}),
          ...(input.height !== undefined ? { height: input.height } : {}),
          ...(input.rootPosition !== undefined ? { position: input.rootPosition } : {}),
          ...(input.name !== undefined ? { name: input.name } : {}),
        });
        return `
// Rigging: import BVH mocap as a new rig (stick figure included)
(async function() {
  if (typeof app.importBVH !== 'function') { return { success: false, error: 'app.importBVH unavailable — update FxTool to a BVH-capable build' }; }
  const r = await app.importBVH(${S(input.bvhText ?? '')}, ${opts});
  if (!r || !r.ok) { return { success: false, error: (r && r.error) || 'BVH import failed' }; }
  // (facade snapshots history itself — a second saveState here would cost an extra undo step)
  return { success: true, action: 'import_bvh', skeletonId: r.skeletonId, poses: r.poses, duration: r.duration, warnings: r.warnings || [] };
})();`.trim();
      }
      case 'retarget_bvh': {
        const opts = S({
          ...(input.fps !== undefined ? { fps: input.fps } : {}),
          ...(input.name !== undefined ? { name: input.name } : {}),
        });
        return `
// Rigging: retarget a BVH clip onto an EXISTING rig (matched by bone name)
(async function() {
  if (typeof app.retargetBVH !== 'function') { return { success: false, error: 'app.retargetBVH unavailable — update FxTool to a BVH-capable build' }; }
  const r = await app.retargetBVH(${S(input.bvhText ?? '')}, ${S(input.skeletonId)}, ${opts});
  if (!r || !r.ok) { return { success: false, error: (r && r.error) || 'BVH retarget failed' }; }
  // (facade snapshots history itself — a second saveState here would cost an extra undo step)
  // matched/unmatched matter: a retarget that matched 2 of 15 bones "succeeded"
  // and looks broken — the caller needs the numbers to know which happened.
  return { success: true, action: 'retarget_bvh', skeletonId: r.skeletonId, matched: r.matched, unmatchedSource: r.unmatchedSource, unmatchedTarget: r.unmatchedTarget, poses: r.poses, duration: r.duration, warnings: r.warnings || [] };
})();`.trim();
      }
      case 'import_spine': {
        const opts = S({
          ...(input.rootPosition !== undefined ? { position: input.rootPosition } : {}),
          ...(input.name !== undefined ? { name: input.name } : {}),
        });
        return `
// Rigging: import a Spine JSON export (bones, poses, attachment placeholders)
(async function() {
  if (typeof app.importSpine !== 'function') { return { success: false, error: 'app.importSpine unavailable — update FxTool to a Spine-capable build' }; }
  const r = await app.importSpine(${S(input.spineJson ?? '')}, ${opts});
  if (!r || !r.ok) { return { success: false, error: (r && r.error) || 'Spine import failed' }; }
  // (facade snapshots history itself — a second saveState here would cost an extra undo step)
  return { success: true, action: 'import_spine', skeletonId: r.skeletonId, bones: r.bones, placeholders: r.placeholders, animations: (r.animations || []).map(function(a) { return a.name; }), warnings: r.warnings || [] };
})();`.trim();
      }
    }
  }

  /**
   * Drive app.constructionSequence (Layer 3): build a step-by-step reveal of a
   * figure, play it on the timeline, clear it, or list sequences. Item refs are
   * registryId strings — build resolves them via app.getItemById.
   */
  generateConstructionSequence(input: ConstructionSequenceInput): string {
    const guard = `const cs = app.constructionSequence;
  if (!cs) return { success: false, error: 'app.constructionSequence unavailable — update FxTool to a build with the construction-sequence library' };`;
    switch (input.action) {
      case 'build': {
        const stepsJson = JSON.stringify(input.steps ?? []);
        const opts = JSON.stringify({
          ...(input.stepDuration !== undefined ? { stepDuration: input.stepDuration } : {}),
          ...(input.fadeIn !== undefined ? { fadeIn: input.fadeIn } : {}),
        });
        return `
// Build construction sequence
(function() {
  ${guard}
  const rec = cs.build(${stepsJson}, ${opts});
  return {
    success: true,
    action: 'build',
    sequenceId: rec.id,
    stepCount: rec.steps.length,
    stepDuration: rec.stepDuration,
    fadeIn: rec.fadeIn,
    totalDuration: rec.totalDuration,
  };
})();`.trim();
      }
      case 'play': {
        const seqArg = input.sequenceId ? JSON.stringify(input.sequenceId) : 'null';
        const opts = JSON.stringify({
          loop: !!input.loop,
          ...(input.duration !== undefined ? { duration: input.duration } : {}),
        });
        return `
// Play construction sequence
(function() {
  ${guard}
  let seqId = ${seqArg};
  if (!seqId) { const all = cs.list(); seqId = all.length ? all[all.length - 1].id : null; }
  if (!seqId) return { success: false, error: 'No sequence to play — build one first' };
  const duration = cs.play(seqId, ${opts});
  return { success: true, action: 'play', sequenceId: seqId, duration: duration, loop: ${!!input.loop} };
})();`.trim();
      }
      case 'clear': {
        const seqArg = input.sequenceId ? JSON.stringify(input.sequenceId) : 'null';
        return `
// Clear construction sequence
(function() {
  ${guard}
  let seqId = ${seqArg};
  if (!seqId) { const all = cs.list(); seqId = all.length ? all[all.length - 1].id : null; }
  if (!seqId) return { success: false, error: 'No sequence to clear' };
  const ok = cs.clear(seqId);
  return { success: ok, action: 'clear', sequenceId: seqId };
})();`.trim();
      }
      case 'list':
      default:
        return `
// List construction sequences
(function() {
  ${guard}
  const sequences = cs.list().map(function(r) {
    return { id: r.id, stepCount: r.steps.length, stepDuration: r.stepDuration, totalDuration: r.totalDuration };
  });
  return { success: true, action: 'list', sequences: sequences };
})();`.trim();
    }
  }

  /**
   * Run an app.geometry.* construction helper (Layer 1) and, when createAs is
   * given, build a canvas item from the result. The op name is whitelisted by the
   * Zod enum, so it is safe to index app.geometry[op] directly. Mirrors FxTool's
   * documented composition: app.create('polygon', { points: app.geometry.regularPolygon(...) }).
   */
  generateGeometry(input: GeometryInput): string {
    const op = JSON.stringify(input.operation);
    const argsJson = JSON.stringify(input.args ?? []);
    const createAsJson = input.createAs ? JSON.stringify(input.createAs) : 'null';
    return `
// Geometry construction: ${oneLine(input.operation)}
(function() {
  const g = app.geometry;
  if (!g || typeof g[${op}] !== 'function') {
    return { success: false, error: 'app.geometry.' + ${op} + ' unavailable — update FxTool to a build with the geometry construction library' };
  }
  const result = g[${op}](...${argsJson});
  if (result == null) {
    return { success: false, operation: ${op}, result: null, error: 'Degenerate construction (parallel lines, collinear points, or a point inside the circle) — returned null' };
  }

  let itemId = null;
  const createAs = ${createAsJson};
  if (createAs) {
    const { itemType, radius, ...style } = createAs;
    let item = null;
    if (Array.isArray(result)) {
      // Vertex list (regularPolygon / star / polygonFromVertices / tangent points)
      item = app.create('polygon', { points: result, ...style });
    } else if (result.center && typeof result.radius === 'number') {
      // Circle / circumcircle
      item = app.create('circle', { x: result.center.x, y: result.center.y, radius: result.radius, ...style });
    } else if (typeof result.x === 'number' && typeof result.y === 'number') {
      // Point → small marker
      item = app.create(itemType || 'circle', { x: result.x, y: result.y, radius: (radius != null ? radius : 6), ...style });
    } else {
      return { success: true, operation: ${op}, result, itemId: null, note: 'Result is not directly creatable (line/scalar) — use the returned geometry as input to other tools' };
    }
    if (item) {
      if (item.bringToFront) item.bringToFront();
      itemId = item.data && item.data.registryId;
      if (app.historyManager) app.historyManager.saveState();
    }
  }

  return { success: true, operation: ${op}, result, itemId };
})();`.trim();
  }

  /**
   * Generate code for an equation-driven path (Expression IR — S10 B5).
   * Emits app.createEquationPath(opts); the whole validated input IS the opts
   * object. Guards on the app method so old FxTool builds degrade gracefully.
   */
  generateEquationPath(input: EquationPathInput): string {
    // An ODE is INTEGRATED, not plotted: the caller gets the trajectory back as
    // data rather than a drawn path, so it can be inspected, fed to a path, or
    // used to drive keyframes. Branching here rather than in a separate tool
    // keeps one place that knows the equation vocabulary.
    if (input.solveOde) {
      const ode = input.solveOde;
      return `
// Integrate an ODE and return the SOLUTION — nothing is drawn
(async function() {
  if (typeof app.solveODE !== 'function') { return { success: false, error: 'app.solveODE unavailable — update FxTool' }; }
  const sol = await app.solveODE(${JSON.stringify({ equations: ode.equations, initialState: ode.initialState, tEnd: ode.tEnd, dt: ode.dt })}, ${JSON.stringify(ode.method ?? 'rk4')});
  if (!sol) { return { success: false, error: 'the solver returned nothing — check the equations and the initial state length' }; }
  return { success: true, method: ${JSON.stringify(ode.method ?? 'rk4')}, solution: sol };
})();`.trim();
    }

    const optsJson = JSON.stringify(input);
    const kindJson = JSON.stringify(input.kind);
    return `
// Equation-driven path: ${oneLine(input.kind)}${oneLine(input.preset ? ' ' + input.preset : '')}
(function() {
  if (typeof app.createEquationPath !== 'function') {
    return { success: false, error: 'app.createEquationPath unavailable — update FxTool to a build with the Expression IR equation-path API (S10 B5)' };
  }
  const path = app.createEquationPath(${optsJson});
  if (!path) {
    return { success: false, error: 'Equation path produced no points — check expr/xExpr/yExpr, the sample range, or the preset name' };
  }
  const itemId = path.data && path.data.registryId;
  if (app.historyManager) app.historyManager.saveState();
  return { success: true, kind: ${kindJson}, itemId };
})();`.trim();
  }

  /**
   * Generate code for the pp:event channel (S11 event-driven scene chains).
   * create → app.createEvent(name, opts) → eventId; pulse → app.pulseEvent.
   * Guards on the app methods so old FxTool builds degrade gracefully.
   */
  generateEvent(input: EventInput): string {
    if (input.action === 'create') {
      const nameJson = JSON.stringify(input.name);
      const optsJson = JSON.stringify({ payloadType: input.payloadType, x: input.x, y: input.y, ...(input.at !== undefined ? { at: input.at } : {}) });
      return `
// Create event: ${oneLine(input.name)}
(function() {
  if (typeof app.createEvent !== 'function') {
    return { success: false, error: 'app.createEvent unavailable — update FxTool to a build with the event system (S11)' };
  }
  const eventId = app.createEvent(${nameJson}, ${optsJson});
  if (!eventId) { return { success: false, error: 'Event creation failed' }; }
  if (app.historyManager) app.historyManager.saveState();
  return { success: true, action: 'create', eventId${input.at !== undefined ? `, at: ${JSON.stringify(input.at)}` : ''} };
})();`.trim();
    }
    if (input.action !== 'pulse') return generateContraptionCode(input);
    // pulse — a runtime fire, not a scene edit (no history save)
    const eventIdJson = JSON.stringify(input.eventId);
    const payloadJson = JSON.stringify(input.payload ?? null);
    return `
// Pulse event: ${oneLine(input.eventId)}
(function() {
  if (typeof app.pulseEvent !== 'function') {
    return { success: false, error: 'app.pulseEvent unavailable — update FxTool to a build with the event system (S11)' };
  }
  // A PULSE NOTHING HEARS IS NOT A SUCCESS (tester, 1.6.36: a pulse of an id no event has returned success:true).
  // An event's channel is its id; a literal name is a channel only where a rule or relation listens on it.
  const __id = ${eventIdJson};
  const __all = app.itemRegistry && app.itemRegistry.getAll ? app.itemRegistry.getAll() : [];
  const __isEvent = __all.some(function(e) { return e && e.item && e.item.data && e.item.data.isEvent && (e.id || e.itemId) === __id; });
  const __heard = (app.listContraptions && (app.listContraptions() || []).some(function(c) { return c && c.sourceEvent === __id; }))
    || !!(app.relationRegistry && app.relationRegistry.getAssociations && (app.relationRegistry.getAssociations(__id) || []).length);
  if (!__isEvent && !__heard) {
    const __named = __all.filter(function(e) { return e && e.item && e.item.data && e.item.data.isEvent && e.item.data.eventName === __id; }).map(function(e) { return e.id || e.itemId; });
    return { success: false, action: 'pulse', eventId: __id, code: 'event_not_found',
      error: 'no event has the id ' + JSON.stringify(__id) + ' and no rule or relation listens on it, so the pulse would reach nothing; nothing was fired.'
        + (__named.length ? ' ' + JSON.stringify(__id) + ' is the name of event ' + __named.join(', ') + ': pulse its id.' : ' Create the event first (action: create), or pulse the id it returned.') };
  }
  app.pulseEvent(__id, ${payloadJson});
  return { success: true, action: 'pulse', eventId: __id };
})();`.trim();
  }
}

/**
 * Rules, variables and bound text (the studio's contraption engine). Each action asks for the method it calls, so a
 * studio without it refuses by name instead of a TypeError. The engine's custom action is not offered: it needs a
 * function, which JSON cannot carry.
 */
function generateContraptionCode(input: EventInput): string {
  const refuse = (method: string) => `if (typeof app.${method} !== 'function') {
    return { success: false, action: ${jsLiteral(input.action)}, error: 'this studio has no contraption engine (app.${method}): update PinePaper Studio' };
  }`;
  const scope = jsLiteral(input.scope ?? 'default');
  const key = jsLiteral(input.key ?? '');
  const body = (): string => {
    switch (input.action) {
      case 'add_contraption': {
        const targets = [...new Set((input.actions ?? []).flatMap((a) => ('targetId' in a ? [a.targetId] : [])))];
        const config = {
          ...(input.contraptionId ? { id: input.contraptionId } : {}),
          sourceEvent: input.sourceEvent,
          actions: input.actions,
          ...(input.condition ? { condition: input.condition } : {}),
          ...(input.thenTrigger ? { thenTrigger: input.thenTrigger } : {}),
          ...(input.elseTrigger ? { elseTrigger: input.elseTrigger } : {}),
          ...(input.enabled !== undefined ? { enabled: input.enabled } : {}),
        };
        return `${refuse('addContraption')}
  const contraptionId = app.addContraption(${jsLiteral(config)});
  const missing = ${jsLiteral(targets)}.filter((id) => !app.getItemById(id));
  // AN EVENT'S NAME IS NOT ITS CHANNEL (DBLEXP33). A timed event and a pulse by eventId both fire the id create
  // returned; a rule on the event's name ran only when that literal name was pulsed, so it stayed at fireCount 0
  // with no word said. Named here, with the id to use.
  const __src = ${jsLiteral(input.sourceEvent ?? '')};
  const __named = (app.itemRegistry && app.itemRegistry.getAll ? app.itemRegistry.getAll() : [])
    .filter((e) => e && e.item && e.item.data && e.item.data.isEvent && e.item.data.eventName === __src && (e.id || e.itemId) !== __src)
    .map((e) => e.id || e.itemId);
  // A studio that resolves a name held by one event to its id (FxTool #346) stores the id: read the rule back
  // rather than trust a flag, so the warning is true on every build.
  const __stored = typeof app.listContraptions === 'function'
    ? (app.listContraptions() || []).find((c) => c && c.id === contraptionId) : null;
  const __resolved = !!(__stored && __named.indexOf(__stored.sourceEvent) >= 0);
  const __warnings = [];
  if (missing.length) __warnings.push('no item has the id ' + missing.join(', ') + ' yet: the rule does nothing to it until one does');
  // A source no event has, by id or by name (tester, 1.6.36: accepted with no word). A literal channel is allowed:
  // the rule runs when that exact string is pulsed.
  const __srcIsEvent = (app.itemRegistry && app.itemRegistry.getAll ? app.itemRegistry.getAll() : []).some((e) => e && e.item && e.item.data && e.item.data.isEvent && (e.id || e.itemId) === __src);
  if (__src && !__srcIsEvent && !__named.length) __warnings.push('no event has the id or name ' + JSON.stringify(__src) + ' yet, so nothing fires this rule until an event with that id exists or that exact string is pulsed.');
  if (__named.length > 1 && !__resolved) __warnings.push(__named.length + ' events are named ' + JSON.stringify(__src) + ' (' + __named.join(', ') + '), so the rule cannot tell which one: it runs only when the literal name is pulsed. Pass one eventId as sourceEvent.');
  else if (__named.length && !__resolved) __warnings.push('sourceEvent ' + JSON.stringify(__src) + ' is the NAME of event ' + __named[0] + ': its timer and a pulse of its id fire ' + __named[0] + ', not the name, so this rule runs only when the literal name ' + JSON.stringify(__src) + ' is pulsed. Use sourceEvent ' + JSON.stringify(__named[0]) + ' to run it when that event fires.');
  return { success: true, action: 'add_contraption', contraptionId,
    ...(__resolved ? { sourceEventResolvedTo: __stored.sourceEvent } : __named.length === 1 ? { eventIdForName: __named[0] } : {}),
    ...(__warnings.length ? { warning: __warnings.join(' ') } : {}), };`;
      }
      case 'remove_contraption':
        return `${refuse('removeContraption')}
  const removed = app.removeContraption(${jsLiteral(input.contraptionId)});
  return removed ? { success: true, action: 'remove_contraption', contraptionId: ${jsLiteral(input.contraptionId)} }
    : { success: false, action: 'remove_contraption', error: 'no rule has the id ' + ${jsLiteral(input.contraptionId)} };`;
      case 'clear_contraptions':
        return `${refuse('clearContraptions')}
  app.clearContraptions();
  return { success: true, action: 'clear_contraptions' };`;
      case 'clear_variables':
        return `${refuse('clearVariables')}
  return { success: true, action: 'clear_variables', scope: ${scope}, removed: app.clearVariables(${scope}) };`;
      case 'list_contraptions':
        return `${refuse('listContraptions')}
  return { success: true, action: 'list_contraptions', contraptions: app.listContraptions() };`;
      case 'set_variable':
        return `${refuse('setVariable')}
  app.setVariable(${key}, ${jsLiteral(input.value)}, ${scope});
  return { success: true, action: 'set_variable', key: ${key}, value: app.getVariable(${key}, null, ${scope}) };`;
      case 'get_variable':
        return `${refuse('getVariable')}
  return { success: true, action: 'get_variable', key: ${key}, value: app.getVariable(${key}, ${jsLiteral(input.fallback ?? null)}, ${scope}) };`;
      case 'increment_variable':
        return `${refuse('incrementVariable')}
  return { success: true, action: 'increment_variable', key: ${key}, value: app.incrementVariable(${key}, ${input.by ?? 1}, ${scope}) };`;
      default: {
        const itemId = jsLiteral(input.itemId);
        return `${refuse('bindTextToState')}
  const item = app.getItemById(${itemId});
  if (!item) return { success: false, action: 'bind_text', error: 'Item not found: ' + ${itemId} };
  if (item.content === undefined) return { success: false, action: 'bind_text', error: ${itemId} + ' is not a text item, so it has no text to bind' };
  app.bindTextToState(${itemId}, ${jsLiteral(input.template)}, ${scope});
  return { success: true, action: 'bind_text', itemId: ${itemId}, text: item.content };`;
      }
    }
  };
  return `
// Contraption engine: ${input.action}
(function() {
  ${body()}
})();`.trim();
}

// Export singleton instance
export const codeGenerator = new PinePaperCodeGenerator();

/**
 * WORDS ARE VECTOR (cloud: every generated plate is text-free; the words come
 * back as textLayers). Lays them out as real PinePaper text over a placed
 * plate, by role, inside title-safe (5%), sized from the canvas height:
 * headline top-left (Anton by default, fitted to the safe width), subhead
 * under it, caption / cta stacked up from the bottom-left, label top-right.
 * Each text is checked against the plate's average colour under it (WCAG:
 * 4.5:1, 3:1 for large text) and gets the lightest dark scrim that passes
 * when it falls short. A body for pinepaper_execute_custom_code (async).
 */
export function emitTextLayersPlacement(layers: Array<{ content: string; role?: string; font?: string }>, plateRef: string): string {
  const ROLE_FONT: Record<string, string> = { headline: 'Anton' };
  const families = [...new Set(layers.map((l) => l.font || ROLE_FONT[l.role ?? ''] || 'Inter'))];
  const fontBlocks = families.map((f) => `{${emitEnsureFont(f)}
  if (__font) fonts.push(__font);
}`).join('\n');
  return `
const fonts = [];
${fontBlocks}
const plate = (function(r) {
  let it = app.getItemById(r);
  if (!it && window.PinePaperAgent && typeof window.PinePaperAgent.listMedia === 'function') {
    const m = window.PinePaperAgent.listMedia().find(function(x) { return x.id === r || x.registryId === r; });
    if (m) it = app.getItemById(m.registryId);
  }
  return it;
})(${JSON.stringify(plateRef)});
const cs = app.getCanvasSize();
const W = cs.width, H = cs.height, mx = Math.round(W * 0.05), my = Math.round(H * 0.05);
const LAYERS = ${JSON.stringify(layers)};
const SPEC = {
  headline: { size: 0.075, font: 'Anton', where: 'top' },
  subhead: { size: 0.036, font: 'Inter', where: 'top' },
  caption: { size: 0.028, font: 'Inter', where: 'bottom' },
  cta: { size: 0.032, font: 'Inter', where: 'bottom', bold: true },
  label: { size: 0.022, font: 'Inter', where: 'topright' },
};
const lin = function(v) { return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); };
const make = function(l, spec, x, y, anchor) {
  const size = Math.max(8, Math.round(H * spec.size));
  const it = app.create('text', { content: l.content, x: x, y: y, fontSize: size, fontFamily: l.font || spec.font, color: '#ffffff', anchor: anchor });
  if (!it) return null;
  if (spec.bold) it.fontWeight = 'bold';
  if (typeof app.fitText === 'function') {
    try { app.fitText(it, { maxWidth: W - 2 * mx, maxFontSize: size, minFontSize: Math.max(8, Math.round(size * 0.4)), hold: anchor.indexOf('bottom') === 0 ? 'bottom' : 'top' }); } catch (_) { /* keeps its size */ }
  }
  return it;
};
const contrast = function(it, spec) {
  if (!plate || typeof plate.getAverageColor !== 'function') return { checked: false, note: 'the plate is not an image the studio can sample (a video plate): contrast was not checked.' };
  // The BRIGHT end of what is under the text, not its mean: a caption across
  // bright reflections on a dark road averaged to 15:1 and was unreadable in
  // the bright part. An 8 x 3 grid of cells, each averaged, judged at the
  // 90th percentile of luminance.
  const b0 = it.bounds, lums = [];
  for (let gy = 0; gy < 3; gy++) {
    for (let gx = 0; gx < 8; gx++) {
      const cw = b0.width / 8, ch = b0.height / 3;
      const cc = plate.getAverageColor(new paper.Rectangle(b0.left + gx * cw, b0.top + gy * ch, cw, ch));
      if (cc) lums.push(0.2126 * lin(cc.red) + 0.7152 * lin(cc.green) + 0.0722 * lin(cc.blue));
    }
  }
  if (!lums.length) return { checked: false };
  lums.sort(function(x, y) { return x - y; });
  const L = lums[Math.floor(0.9 * (lums.length - 1))];
  const ratio = 1.05 / (L + 0.05);
  const large = it.fontSize >= 24 || (spec.bold && it.fontSize >= 18.66);
  const required = large ? 3 : 4.5;
  const out = { checked: true, ratio: Math.round(ratio * 100) / 100, required: required, approximate: 'against the bright end (90th percentile of 24 sampled cells) of the plate behind the text' };
  if (ratio >= required) return out;
  // The lightest black scrim that reaches the requirement: under it the
  // background luminance is L * (1 - a).
  const a = Math.min(0.85, Math.max(0.2, 1 - (1.05 / required - 0.05) / L));
  const pad = Math.round(it.fontSize * 0.35);
  const b = it.bounds;
  const s = app.create('rectangle', { x: b.left - pad, y: b.top - pad, width: b.width + 2 * pad, height: b.height + 2 * pad, color: '#000000', anchor: 'top-left' });
  if (s) { s.opacity = a; if (typeof s.insertBelow === 'function') s.insertBelow(it); }
  out.scrim = { itemId: s && s.data && s.data.registryId, opacity: Math.round(a * 100) / 100 };
  out.ratioAfter = Math.round(1.05 / (L * (1 - a) + 0.05) * 100) / 100;
  return out;
};
const role = function(l) { return SPEC[l.role] ? l.role : 'caption'; };
const placed = [];
let top = my;
LAYERS.filter(function(l) { return SPEC[role(l)].where === 'top'; }).forEach(function(l) {
  const spec = SPEC[role(l)];
  const it = make(l, spec, mx, top, 'top-left');
  if (!it) return;
  top = it.bounds.bottom + Math.round(H * 0.015);
  placed.push({ it: it, l: l, spec: spec });
});
let bottom = H - my;
LAYERS.filter(function(l) { return SPEC[role(l)].where === 'bottom'; }).slice().reverse().forEach(function(l) {
  const spec = SPEC[role(l)];
  const it = make(l, spec, mx, bottom, 'bottom-left');
  if (!it) return;
  bottom = it.bounds.top - Math.round(H * 0.012);
  placed.unshift({ it: it, l: l, spec: spec });
});
let rtop = my;
LAYERS.filter(function(l) { return SPEC[role(l)].where === 'topright'; }).forEach(function(l) {
  const spec = SPEC[role(l)];
  const it = make(l, spec, W - mx, rtop, 'top-right');
  if (!it) return;
  rtop = it.bounds.bottom + Math.round(H * 0.01);
  placed.push({ it: it, l: l, spec: spec });
});
if (app.historyManager) app.historyManager.saveState();
return {
  textItems: placed.map(function(p) {
    return { itemId: p.it.data && p.it.data.registryId, role: role(p.l), content: p.l.content, fontFamily: p.it.fontFamily, fontSize: Math.round(p.it.fontSize), contrast: contrast(p.it, p.spec) };
  }),
  fonts: fonts,
};`;
}

/**
 * AUTO-KEY FROM AN AGENT (plan C5a): "at t, make it orange" writes a key at t,
 * the way a user's drag does with auto-key on — not a static edit.
 *
 * The key is MERGED into the item's track (addAnimation mode 'merge'): other
 * keys stay. So the track stays whole:
 * - the new key also carries every OTHER animated property's value at t
 *   (getInterpolatedState), because a key missing a property the others
 *   animate can break that property's curve;
 * - a property the track did not animate yet is added to every existing key
 *   (its old value before t, the new one from t), and a first key at 0 holds
 *   the old value, so the change eases in from what it was instead of
 *   jumping.
 * No duration is passed: addAnimation starts timeline playback when given one.
 * The result names each property's previous value and what was written.
 */
export function generateAutoKeyCode(itemId: string, props: Record<string, unknown>, atTime: number, easing?: string): string {
  return `
// Auto-key ${oneLine(itemId)} at ${oneLine(atTime)}s
(function() {
  const item = app.getItemById(${JSON.stringify(itemId)});
  if (!item) return { success: false, error: ${JSON.stringify(`no item "${itemId}" on the canvas — check the id with pinepaper_get_items.`)} };
  if (typeof app.addAnimation !== 'function') return { success: false, error: 'this studio cannot write keyframes (no addAnimation).' };
  const AT = ${atTime};
  const NEW = ${JSON.stringify(props)};
  const track = (item.data && Array.isArray(item.data.keyframes)) ? item.data.keyframes : [];
  const animated = track.reduce(function(a, k) { Object.keys((k && k.properties) || {}).forEach(function(p) { if (a.indexOf(p) < 0) a.push(p); }); return a; }, []);
  // The static value of a property the track does not animate yet.
  const read = function(p) {
    const c = function(v) { return v && typeof v.toCSS === 'function' ? v.toCSS(true) : v; };
    if (p === 'x') return item.position && item.position.x;
    if (p === 'y') return item.position && item.position.y;
    if (p === 'scale') return item.scaling ? item.scaling.x : 1;
    if (p === 'scaleX') return item.scaling ? item.scaling.x : 1;
    if (p === 'scaleY') return item.scaling ? item.scaling.y : 1;
    if (p === 'color' || p === 'fillColor') return c(item.fillColor);
    if (p === 'strokeColor') return c(item.strokeColor);
    if (p === 'width') return item.bounds && item.bounds.width;
    if (p === 'height') return item.bounds && item.bounds.height;
    const v = item[p];
    return (v === undefined || typeof v === 'function') ? undefined : c(v);
  };
  const state = (track.length && typeof app.getInterpolatedState === 'function') ? (app.getInterpolatedState(item, AT) || {}) : {};
  const byTime = {};
  const put = function(t, p, v, e) { const k = byTime[t] || (byTime[t] = { time: t, properties: {} }); k.properties[p] = v; if (e) k.easing = e; };
  const changes = [];
  Object.keys(NEW).forEach(function(p) {
    const wasAnimated = animated.indexOf(p) >= 0;
    const before = wasAnimated ? state[p] : read(p);
    if (!wasAnimated && before !== undefined) {
      track.forEach(function(k) { put(k.time, p, k.time < AT ? before : NEW[p]); });
      if (!track.length && AT > 0) put(0, p, before);
    }
    changes.push({ property: p, before: before === undefined ? null : before, after: NEW[p], easedFrom: before === undefined ? 'unknown — keyed at t only' : (wasAnimated ? 'the track' : 'its value before t') });
  });
  // The key at t: the new values, plus every other animated property as it is at t.
  animated.forEach(function(p) { if (!(p in NEW) && state[p] !== undefined) put(AT, p, state[p]); });
  Object.keys(NEW).forEach(function(p) { put(AT, p, NEW[p], ${JSON.stringify(easing ?? null)}); });
  const keys = Object.keys(byTime).map(function(t) { return byTime[t]; }).sort(function(a, b) { return a.time - b.time; });
  const beforeTimes = track.map(function(k) { return k.time; });
  app.addAnimation(${JSON.stringify(itemId)}, keys, { mode: 'merge', timeUnits: 'seconds' });
  const after = (item.data && Array.isArray(item.data.keyframes)) ? item.data.keyframes : [];
  const kept = beforeTimes.every(function(t) { return after.some(function(k) { return k.time === t; }); });
  if (!kept) return { success: false, error: 'this studio replaced the track instead of merging into it (no merge mode): the earlier keys are gone. Put every key in one keyframe_animate call.', atTime: AT };
  if (app.historyManager) app.historyManager.saveState();
  return { success: true, itemId: ${JSON.stringify(itemId)}, atTime: AT, autoKeyed: true, changes: changes, keys: after.length,
    note: 'written as keyframes (a temporal edit), not a static change; pinepaper_query_mutations shows the series.' };
})();`.trim();
}

/**
 * A property's time series (plan C5a): the item's own keyframe track, read
 * back. Until the engine keeps a mutation log (C3) this is the keys, not the
 * history of who changed what — the result says so.
 */
export function generateQueryMutationsCode(itemId: string, property?: string, range?: [number, number], fps = 30): string {
  return `
// Keyframe series for ${oneLine(itemId)}${oneLine(property ? '.' + property : '')}
(function() {
  const item = app.getItemById(${JSON.stringify(itemId)});
  if (!item) return { success: false, error: ${JSON.stringify(`no item "${itemId}" on the canvas.`)} };
  const P = ${JSON.stringify(property ?? null)}, R = ${JSON.stringify(range ?? null)}, FPS = ${fps};
  const track = (item.data && Array.isArray(item.data.keyframes)) ? item.data.keyframes : [];
  const series = {};
  track.forEach(function(k) {
    if (R && (k.time < R[0] || k.time > R[1])) return;
    Object.keys((k && k.properties) || {}).forEach(function(p) {
      if (P && p !== P) return;
      (series[p] = series[p] || []).push({ t: k.time, frame: Math.round(k.time * FPS), value: k.properties[p], easing: k.easing || null });
    });
  });
  return { success: true, itemId: ${JSON.stringify(itemId)}, source: 'keyframes', series: series, keys: track.length,
    note: 'the item\\'s keyframe track, read back. Who changed what and the before value per edit need the studio\\'s mutation log, which this studio does not expose yet.' };
})();`.trim();
}
