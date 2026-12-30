/**
 * PinePaper MCP Server - Type Definitions
 * 
 * This file contains all TypeScript types and Zod schemas for the MCP tools.
 * These schemas are used for:
 * 1. Input validation
 * 2. JSON Schema generation (for MCP tool definitions)
 * 3. TypeScript type inference
 */

import { EXPORT_PRESET_NAMES } from '../tools/chat-fit.js';
import { z } from '../utils/zod.js';

/**
 * Read by the stale-build guard before the tool runs (tools/stale-build-guard.ts), so nothing here uses it: it is
 * declared so the schema the handler parses with accepts what the published schema advertises.
 */
const allowStaleBuildField = z.boolean().optional().describe('Export even if the studio page is on an old build (default: refused, nothing exported).');
import { isCssColor, colorProblems, COLOR_ERROR_HINT } from './css-color.js';
import { geometryProblems, MAX_FONT_SIZE } from './geometry-check.js';
import { gradientStringProblem, isGradientString } from './gradient-shorthand.js';
import { FLIP_ENTRANCES, ENGINE_EASING_NAMES, DESIGN_MEDIA, DESIGN_MEDIA_APPLY, FILTER_TYPES, LINEAGE_KINDS, STYLED_SCENE_STYLES, PATTERN_KINDS, ANIMATION_TYPES, ANIMATION_WAVEFORMS, ANIMATION_ORIGINS, ENGINE_EFFECT_TYPES, ENGINE_GENERATOR_NAMES, ENGINE_STITCHES, ENGINE_MAPS, ENGINE_MAP_PROJECTIONS, ENGINE_SHAPES } from '../tools/engine-lists.js';

// =============================================================================
// COMMON SCHEMAS
// =============================================================================

/**
 * Position on canvas. Accepts either the object form {x, y} or the array
 * form [x, y] (matches FxTool's PinePaper.create() normalization). Both forms normalize to {x, y} after parse, so downstream code
 * that reads position.x / position.y is unaffected.
 */
export const PositionSchema = z.union([
  z.object({
    x: z.number().describe('X coordinate on canvas'),
    y: z.number().describe('Y coordinate on canvas'),
  }),
  z.tuple([z.number(), z.number()]).transform(([x, y]) => ({ x, y })),
]);

export const PointArraySchema = z.tuple([z.number(), z.number()]);

// =============================================================================
// GRADIENT SCHEMAS
// =============================================================================

export const GradientStopSchema = z.object({
  color: z.string().describe('Color at this stop (hex, rgb, or named color)'),
  offset: z.number().min(0).max(1).describe('Position along gradient (0-1)'),
});

export type GradientStop = z.infer<typeof GradientStopSchema>;

/** The refusal for a colour string: a radial shorthand whose geometry cannot be drawn says which part, by name. */
function notAColourMessage(v: string): string {
  const geometry = gradientStringProblem(v);
  return geometry ? `${JSON.stringify(v)} was not drawn: ${geometry}` : `${JSON.stringify(v)} is not a colour, and the studio would draw it black. ${COLOR_ERROR_HINT}`;
}

export const GradientSchema = z.object({
  type: z.enum(['linear', 'radial']).describe('Gradient type'),
  stops: z.array(GradientStopSchema).min(2).describe('Array of color stops (minimum 2)'),
  angle: z.number().optional().describe('Optional CSS angle in degrees for linear gradients (0=up, 90=right, 180=down)'),
  origin: PointArraySchema.optional().describe('Gradient start point [x, y] (relative to item or absolute)'),
  destination: PointArraySchema.optional().describe('Gradient end point [x, y] (relative to item or absolute)'),
});

export type Gradient = z.infer<typeof GradientSchema>;

// Color can be a simple string, CSS gradient shorthand string, OR a gradient object
export const ColorSchema = z.union([
  // A string that is not a colour would be drawn black with no word; it is refused by name.
  z.string().superRefine((v, ctx) => { if (!isCssColor(v) && !isGradientString(v)) ctx.addIssue({ code: z.ZodIssueCode.custom, message: notAColourMessage(v) }); }).describe('Solid color or gradient shorthand string ("linear(180deg,#a,#b)")'),
  GradientSchema,
]).describe('Color value - solid color string, gradient shorthand, or gradient object');

/**
 * The place of a thing no place was given for: the middle of its page, which only the page knows. These two numbers stand
 * for it and code-generator.ts turns them into page code; where they are read as numbers they are 400, 300. The tail is a
 * millionth and half a millionth, exact in binary, so that nothing a caller writes is taken for one.
 */
export const MIDDLE = { x: 400 + 2 ** -20, y: 300 + 2 ** -21 };

// Simple color schema for cases where only solid colors are allowed
export const SolidColorSchema = z.string().superRefine((v, ctx) => { if (!isCssColor(v)) ctx.addIssue({ code: z.ZodIssueCode.custom, message: `${JSON.stringify(v)} is not a colour, and the studio would draw it black. ${COLOR_ERROR_HINT}` }); }).describe('Color value (hex, rgb, or named color)');

// Background color can be a solid color or CSS gradient shorthand ("linear(180deg, #a, #b)")
export const BackgroundOrGradientSchema = z.string().superRefine((v, ctx) => { if (!isCssColor(v) && !isGradientString(v)) ctx.addIssue({ code: z.ZodIssueCode.custom, message: notAColourMessage(v) }); }).describe('Background color (hex, rgb, named color, or gradient shorthand like "linear(180deg,#a,#b)")');

// =============================================================================
// SHADOW SCHEMAS
// =============================================================================

export const ShadowPropertiesSchema = z.object({
  shadowColor: z.string().optional().describe('Shadow color (hex, rgb, or named color)'),
  shadowBlur: z.number().optional().describe('Shadow blur radius in pixels'),
  shadowOffset: PointArraySchema.optional().describe('Shadow offset [x, y] in pixels'),
});

export type ShadowProperties = z.infer<typeof ShadowPropertiesSchema>;

// =============================================================================
// BLEND MODE SCHEMA
// =============================================================================

export const BlendModeSchema = z.enum([
  'normal',
  'multiply',
  'screen',
  'overlay',
  'darken',
  'lighten',
  'color-dodge',
  'color-burn',
  'hard-light',
  'soft-light',
  'difference',
  'exclusion',
]).describe('Blend mode for compositing with background');

export type BlendMode = z.infer<typeof BlendModeSchema>;

/**
 * Every easing name the engine's table accepts: GENERATED from FxTool's
 * EASING_NAMES (scripts/sync-engine-lists.mjs, checked in prepublishOnly).
 * Keyframes, masks, relations and the camera all resolve a name through that
 * one table, so every easing enum here is this list.
 */
export const KEYFRAME_EASINGS = ENGINE_EASING_NAMES;

/**
 * Lines for easings an engine branch adds before the list is resynced
 * (hold / step). Spread in, so they satisfy the record the moment
 * the sync brings the names, and are unused until then.
 */
const UPCOMING_EASING_DESCRIPTIONS = {
  hold: 'Holds the previous value, then jumps at the next key (a cut, no in-between)',
  step: 'Same as hold: jumps at the next key',
};

/** One line per easing, for tool descriptions and pinepaper_get_available_easings. */
export const EASING_DESCRIPTIONS: Record<(typeof KEYFRAME_EASINGS)[number], string> = {
  ...UPCOMING_EASING_DESCRIPTIONS,
  linear: 'Constant speed',
  easeIn: 'Slow start, fast end',
  easeOut: 'Fast start, slow end',
  easeInOut: 'Slow start and end',
  easeInCubic: 'Slow start, stronger than easeIn',
  easeOutCubic: 'Slow end, stronger than easeOut',
  easeInOutCubic: 'Slow start and end, stronger than easeInOut',
  bounce: 'Bounces to rest at the end (same as easeOutBounce)',
  easeOutBounce: 'Bounces to rest at the end',
  easeInBounce: 'Bounces at the start, then moves',
  easeInOutBounce: 'Bounces at the start and again to rest at the end',
  elastic: 'Overshoots and oscillates at the end (same as easeOutElastic)',
  easeOutElastic: 'Overshoots and oscillates at the end',
  easeInElastic: 'Oscillates at the start, then moves',
  easeInOutElastic: 'Oscillates at the start and again at the end',
  easeOutBack: 'Overshoots the target slightly, then settles',
  easeInBack: 'Pulls back first, then moves',
  easeInOutBack: 'Pulls back first and overshoots at the end',
  spring: 'Damped spring, ζ≈1: settles with no overshoot',
  springSnappy: 'Damped spring, ζ≈0.69: quick, one ~5% overshoot',
  springPlayful: 'Damped spring, ζ≈0.45: ~21% overshoot, visible wobbles',
  easeInQuad: 'Quadratic slow start (same as easeIn)',
  easeOutQuad: 'Quadratic slow end (same as easeOut)',
  easeInOutQuad: 'Quadratic slow start and end (same as easeInOut)',
  easeInSine: 'Gentle slow start (sine)',
  easeOutSine: 'Gentle slow end (sine)',
  easeInOutSine: 'Gentle slow start and end (sine)',
  easeInQuart: 'Slow start, stronger than cubic (t⁴)',
  easeOutQuart: 'Slow end, stronger than cubic',
  easeInOutQuart: 'Slow start and end, stronger than cubic',
  easeInQuint: 'Very slow start (t⁵)',
  easeOutQuint: 'Very slow end',
  easeInOutQuint: 'Very slow start and end',
  easeInExpo: 'Near-still start, then fast (the standard expo curve)',
  easeOutExpo: 'Fast, then a long near-still end (the standard expo curve)',
  easeInOutExpo: 'Near-still at both ends, fast in the middle',
  easeInCirc: 'Slow start, sharp finish (circular)',
  easeOutCirc: 'Sharp start, slow finish (circular)',
  easeInOutCirc: 'Circular slow start and end',
};

export const EASING_ERROR = `is not an easing. Use one of: ${KEYFRAME_EASINGS.join(', ')}.`;
export const EasingSchema = z.enum(KEYFRAME_EASINGS, {
  error: (iss) => `${iss.input === undefined ? 'easing' : JSON.stringify(iss.input)} ${EASING_ERROR}`,
}).describe('Easing function for animation');

/**
 * A keyframe's easing: a name from the table, or a custom cubic Bézier
 * [x1, y1, x2, y2]. The interpolator runs the array natively, the validator
 * accepts it, and every export path handles it (SMIL clamps y into keySplines;
 * CSS and Lottie take the raw curve). Keyframe tracks only — keyframe_animate,
 * camera_animate and inline keyframes — not masks or relations (fxtool-d7).
 */
export const BezierEasingSchema = z.tuple([z.number(), z.number(), z.number(), z.number()])
  .refine(([x1, , x2]) => x1 >= 0 && x1 <= 1 && x2 >= 0 && x2 <= 1, {
    message: 'cubic-bezier x1 and x2 must be within 0..1 (y1 and y2 may exceed it for overshoot)',
  })
  .describe('Custom cubic-bezier [x1, y1, x2, y2]');
export const KEYFRAME_EASING_ERROR = `is not an easing. Use one of: ${KEYFRAME_EASINGS.join(', ')}; a GSAP alias such as power2.out, back.out or none; or a cubic-bezier [x1, y1, x2, y2] with x1 and x2 within 0..1.`;
export const KeyframeEasingSchema = z.union([EasingSchema, BezierEasingSchema], {
  error: (iss) => `${iss.input === undefined ? 'easing' : JSON.stringify(iss.input)} ${KEYFRAME_EASING_ERROR}`,
});

/** JSON-Schema form of KeyframeEasingSchema, for tool definitions. */
export const KEYFRAME_EASING_JSON_SCHEMA = {
  oneOf: [
    { type: 'string', enum: [...KEYFRAME_EASINGS] },
    {
      type: 'array', items: { type: 'number' }, minItems: 4, maxItems: 4,
      description: 'or a custom cubic-bezier [x1, y1, x2, y2] — x in 0..1, y may exceed 0..1 for overshoot',
    },
  ],
};

// =============================================================================
// ITEM TYPES
// =============================================================================

export const ItemTypeSchema = z.enum([
  'text',
  'circle',
  'star',
  'rectangle',
  'triangle',
  'polygon',
  'ellipse',
  'path',
  'line',
  'arc',
  // Named shape variants (regular polygons + paths) — createable directly by name
  'pentagon',
  'hexagon',
  'diamond',
  'arrow',
  'heart',
  // THE REST OF THE ENGINE'S SHAPE REGISTRY — same argument as the two below,
  // applied to shapes that were already being drawn.
  //
  // js/shapes/index.js registers 34 shapes across five modules. Flowchart, UML
  // and network route through pinepaper_create_diagram_shape, so 23 were
  // reachable. These eleven were reachable from NOTHING: three basic shapes,
  // and the whole `comment` module — every speech bubble, thought bubble and
  // callout the engine can draw.
  //
  // The engine was never the limit. PinePaper.create() delegates any registry
  // type — "basic shapes, comment/bubble shapes, etc." in its own comment —
  // and already forwards `tailDirection` and `tailSize`, which exist only for
  // bubbles. It has been able to draw a speech bubble the whole time; no tool
  // could name one, so an agent asked for a comic panel or an annotated
  // diagram had to hand-build the outline or decline.
  'disk',
  'circle-outline',
  'arrow-right',
  'speech-bubble',
  'speech-bubble-square',
  'speech-bubble-pointed',
  'thought-bubble',
  'double-bubble',
  'quote-bubble',
  'comment-box',
  'callout-box',
  // RENDER-TIME SURFACES. These two are not Paper items and never enter the
  // scene tree: they are drawn per pixel by the cloud rasterizer, straight from
  // the scene document. They are here because a capability nobody can name is a
  // capability nobody has — the cloud has drawn shaders and fields for months
  // and no tool has ever offered them, so the only way to reach one was to
  // hand-write a scene file.
  //
  // Created as a tagged plate (see generateCreateItemCode) that the studio and
  // the cloud renderer both draw the surface over.
  'shader',
  'field',
  'equation',
]);

export type ItemType = z.infer<typeof ItemTypeSchema>;

// Text item properties
export const TextPropertiesSchema = z.object({
  content: z.string().describe('Text content to display'),
  fontSize: z.number().optional().default(48).describe('Font size in pixels'),
  fontFamily: z.string().optional().default('Arial, sans-serif').describe('Font family'),
  color: ColorSchema.optional().default('#ffffff').describe('Text color'),
  fontWeight: z.string().optional().describe('Font weight (normal, bold, etc.)'),
  contentType: z.enum(['clock', 'timer', 'countdown', 'stopwatch']).optional().describe('Dynamic content type — makes text auto-update. clock: current time, timer: elapsed time, countdown: counts down from countdownTarget, stopwatch: pauseable timer'),
  contentFormat: z.string().optional().describe('Time format for dynamic content (HH:MM:SS, MM:SS, SS, SS.ms). Default: HH:MM:SS'),
  countdownTarget: z.number().optional().describe('Countdown duration in seconds (countdown contentType only). Default: 60'),
  countdownEndText: z.string().optional().describe('Text shown when countdown reaches zero. Default: 00:00'),
});

// Base visual properties shared by all shapes (shadow, blend mode, opacity)
export const BaseVisualPropertiesSchema = z.object({
  shadowColor: z.string().optional().describe('Shadow color (hex, rgb, or named color)'),
  shadowBlur: z.number().optional().describe('Shadow blur radius in pixels'),
  shadowOffset: PointArraySchema.optional().describe('Shadow offset [x, y] in pixels'),
  blendMode: BlendModeSchema.optional().describe('Blend mode for compositing'),
  opacity: z.number().min(0).max(1).optional().describe('Opacity (0-1)'),
});

// Circle properties
export const CirclePropertiesSchema = z.object({
  radius: z.number().describe('Circle radius in pixels'),
  color: ColorSchema.optional().describe('Fill color (solid or gradient)'),
  strokeColor: ColorSchema.optional().describe('Stroke color'),
  strokeWidth: z.number().optional().describe('Stroke width in pixels'),
}).merge(BaseVisualPropertiesSchema);

// Star properties
export const StarPropertiesSchema = z.object({
  radius1: z.number().describe('Outer radius of star'),
  radius2: z.number().describe('Inner radius of star'),
  points: z.number().optional().default(5).describe('Number of star points'),
  starPoints: z.number().int().min(3).optional().describe('Number of star points (alias of points)'),
  innerRadius: z.number().positive().optional().describe('Inner radius of star (alias of radius2; or ratio if <= 1 with no radius1)'),
  color: ColorSchema.optional().describe('Fill color (solid or gradient)'),
}).merge(BaseVisualPropertiesSchema);

// Rectangle properties
export const RectanglePropertiesSchema = z.object({
  width: z.number().describe('Rectangle width'),
  height: z.number().describe('Rectangle height'),
  color: ColorSchema.optional().describe('Fill color (solid or gradient)'),
  cornerRadius: z.number().optional().describe('Corner radius for rounded rectangles'),
}).merge(BaseVisualPropertiesSchema);

// Polygon properties
export const PolygonPropertiesSchema = z.object({
  sides: z.number().min(3).describe('Number of polygon sides'),
  radius: z.number().describe('Polygon radius'),
  color: ColorSchema.optional().describe('Fill color (solid or gradient)'),
}).merge(BaseVisualPropertiesSchema);

// Ellipse properties
export const EllipsePropertiesSchema = z.object({
  width: z.number().optional().describe('Ellipse width'),
  height: z.number().optional().describe('Ellipse height'),
  color: ColorSchema.optional().describe('Fill color (solid or gradient)'),
  strokeColor: ColorSchema.optional().describe('Stroke color'),
  strokeWidth: z.number().optional().describe('Stroke width in pixels'),
}).merge(BaseVisualPropertiesSchema);

// Path properties
export const PathPropertiesSchema = z.object({
  segments: z.array(PointArraySchema).optional().describe('Array of [x, y] points'),
  pathData: z.string().optional().describe('SVG path data string'),
  strokeColor: ColorSchema.optional().describe('Stroke color'),
  strokeWidth: z.number().optional().describe('Stroke width'),
  fillColor: ColorSchema.optional().describe('Fill color (solid or gradient)'),
  closed: z.boolean().optional().describe('Whether to close the path'),
  smooth: z.boolean().optional().describe('Whether to smooth the path'),
}).merge(BaseVisualPropertiesSchema);

// Line properties
export const LinePropertiesSchema = z.object({
  from: PointArraySchema.describe('Start point [x, y]'),
  to: PointArraySchema.describe('End point [x, y]'),
  strokeColor: ColorSchema.optional().describe('Line color'),
  strokeWidth: z.number().optional().describe('Line width'),
}).merge(BaseVisualPropertiesSchema);

// Arc properties
export const ArcPropertiesSchema = z.object({
  from: PointArraySchema.describe('Start point [x, y]'),
  through: PointArraySchema.describe('Point arc passes through [x, y]'),
  to: PointArraySchema.describe('End point [x, y]'),
  strokeColor: ColorSchema.optional().describe('Arc color'),
  strokeWidth: z.number().optional().describe('Arc width'),
}).merge(BaseVisualPropertiesSchema);

// =============================================================================
// ANIMATION TYPES
// =============================================================================

// The loop animations the engine's driver can actually run.
//
// Pinned to the engine by animation-type-parity.test.ts. It offered 'slide',
// which has NEVER existed — the real ones are slideLeftRight and slideUpDown.
// The engine stored the unknown value and the driver's switch fell through, so
// the item sat still while its data claimed a slide, and nothing anywhere said
// so. It also hid twelve types that do work.
/** GENERATED list (AnimationDriver.js ANIMATION_TYPES, scripts/sync-engine-lists.mjs): the types the driver draws. */
export const SimpleAnimationTypeSchema = z.enum(ANIMATION_TYPES).describe('Simple loop animation type');

export type SimpleAnimationType = z.infer<typeof SimpleAnimationTypeSchema>;


/** A properties record whose colour-keyed strings (color, fillColor, strokeColor, ...) must be colours. */
const colorCheckedProps = () => z.record(z.string(), z.unknown()).superRefine((p, ctx) => {
  for (const m of colorProblems(p)) ctx.addIssue({ code: z.ZodIssueCode.custom, message: m });
});
const NUMERIC_KEYFRAME_PROPS = new Set([
  'x', 'y', 'width', 'height', 'radius', 'radius1', 'radius2', 'innerRadius', 'cornerRadius',
  'size', 'scale', 'scaleX', 'scaleY', 'rotation', 'opacity', 'strokeWidth',
  'shadowBlur', 'shadowOffsetX', 'shadowOffsetY', 'blur', 'fontSize',
  'letterSpacing', 'wordSpacing', 'lineHeight', 'trimStart', 'trimEnd',
  'dashOffset', 'zIndex', 'skewX', 'skewY', 'counterValue',
]);
const NON_NEGATIVE_KEYFRAME_PROPS = new Set(['strokeWidth', 'shadowBlur', 'blur', 'fontSize']);

/** Keyframe properties: colours, strict numeric/sign checks, content type check, and strokePosition. */
const keyframeCheckedProps = () => colorCheckedProps().superRefine((p, ctx) => {
  const rec = p as Record<string, unknown>;
  const sp = rec.strokePosition;
  if (typeof sp === 'string' && !['outside', 'center', 'centre'].includes(sp.trim().toLowerCase())) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, message: `strokePosition ${JSON.stringify(sp)} is not 'outside' or 'center'.` });
  }
  if (rec.content !== undefined && typeof rec.content !== 'string') {
    const shown = JSON.stringify(rec.content)?.slice(0, 60) ?? String(rec.content);
    ctx.addIssue({ code: z.ZodIssueCode.custom, message: `keyframe property "content" must be a string, got ${shown}.` });
  }
  for (const k of NUMERIC_KEYFRAME_PROPS) {
    if (!(k in rec) || rec[k] === undefined) continue;
    const v = rec[k];
    if (k === 'scale' && Array.isArray(v) && v.length === 2 && v.every((el) => typeof el === 'number' && Number.isFinite(el))) {
      continue;
    }
    if (typeof v !== 'number' || !Number.isFinite(v)) {
      const shown = JSON.stringify(v)?.slice(0, 60) ?? String(v);
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: `keyframe property "${k}" must be a finite number, got ${shown}.` });
      continue;
    }
    if (k === 'fontSize' && v <= 0) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: `keyframe property "fontSize" must be positive, got ${v}.` });
    } else if (k === 'fontSize' && v > MAX_FONT_SIZE) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: `keyframe property "fontSize" exceeds maximum renderable ceiling of ${MAX_FONT_SIZE} px (got ${v}). Use scale/scaleX/scaleY for larger display typography.` });
    } else if (NON_NEGATIVE_KEYFRAME_PROPS.has(k) && v < 0) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: `keyframe property "${k}" cannot be negative, got ${v}.` });
    }
  }
  for (const ak of ['textAlign', 'align', 'justification'] as const) {
    if (rec[ak] === undefined || rec[ak] === null) continue;
    const raw = typeof rec[ak] === 'string' ? rec[ak].trim().toLowerCase() : null;
    if (raw === null || !['left', 'center', 'centre', 'right', 'justify', 'start', 'end'].includes(raw)) {
      const shown = JSON.stringify(rec[ak])?.slice(0, 60) ?? String(rec[ak]);
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: `keyframe property "${ak}" ${shown} is not valid; use one of: left, center, right, justify, start, end.` });
    }
  }
});

// Keyframe schema
export const KeyframeSchema = z.object({
  time: z.number().describe('Time in seconds for this keyframe'),
  properties: keyframeCheckedProps().describe('Property values at this keyframe'),
  // NO DEFAULT HERE: a filled-in 'linear' on a key the caller left without an easing would overwrite the existing
  // key's easing on append. The studio defaults a new key to linear itself, and on a merge keeps the existing easing.
  easing: KeyframeEasingSchema.optional(),
  interpolation: z.literal('hold').optional().describe("'hold': this key holds ITS OWN value until the next key, then jumps. Refused on a studio without hold keys."),
  hold: z.boolean().optional().describe("Same as interpolation: 'hold'."),
  leadIn: z.number().min(0).optional().describe("Seconds the move INTO this key takes. The item keeps its own look until then and moves from it, so one key is a whole move: {time: 2, leadIn: 2, properties: {opacity: 1}} brightens a faint item from 0 to 2 s. For a property's first key; without it that key's value shows from the start."),
  enterDuration: z.number().min(0).optional().describe('Same as leadIn.'),
});

export type Keyframe = z.infer<typeof KeyframeSchema>;

// =============================================================================
// RELATION TYPES
// =============================================================================

// The relation vocabulary the engine can actually run.
//
// Held in step with the engine by relation-parity.test.ts, against a fixture of
// the registry's own map. This list is a hard gate: a name missing from it is
// REJECTED at validation, so for 95 live relations the engine could do it and
// no agent could name it — and for a model those are the same condition. The
// whole interactive vocabulary sat on the wrong side of that line.
//
// Relations a dedicated tool emits (deform_*, effect_*, geo_*, bone_*, …) are
// deliberately absent: the agent authors those THROUGH that tool, and a second
// name here would be a worse way to do the same thing. The test file holds that
// exclusion list, with the reason.
/** Engine parity ENFORCED BY src/__tests__/unit/relation-parity.test.ts (fixture: engine-relations.txt). */
export const RelationTypeSchema = z.enum([
  // --- Motion, spatial and transform ---
  'orbits',
  'follows',
  'attached_to',
  'maintains_distance',
  'points_at',
  'mirrors',
  'parallax',
  'bounds_to',
  'anchored_in_world',
  'spring_follow',
  'repels',
  'attracts',
  'wiggle',
  // --- Animation and sequencing ---
  'animates',
  'grows_from',
  'staggered_with',
  'indicates',
  'circumscribes',
  'wave_through',
  'morphs_to',
  'group_morphs_to',
  'moves_along_path',
  'ribbon_trail',
  'construction_reveal',
  'triggers_animation',
  'then',
  'after',
  'on_complete',
  'at_beat',
  'phase_wave',
  'ring_forming',
  'flock',
  'soundtrack_cue',
  'syncs_with',
  'tours',
  'synced_to_audio',
  'localizes_sound',
  'expresses',
  // --- Camera ---
  'camera_follows',
  'camera_tracks',
  'camera_animates',
  // --- Geometry ---
  'is_midpoint_of',
  'lies_on_line',
  'is_centroid_of',
  'is_circumcenter_of',
  'concentric_with',
  // --- Procedural / expression ---
  'driven_by',
  'time_expression',
  'path_wave',
  // --- Input triggers — a user action FIRES an event channel ---
  'on_click_fire',
  'on_pointer_enter_fire',
  'on_pointer_exit_fire',
  'on_key_fire',
  // --- Event reactions — an event fires and something happens ---
  'on_event_fire_after',
  'on_event_fire_if',
  'on_event_add_relation',
  'on_event_remove_relation',
  'on_event_set_color',
  'on_event_set_property',
  'on_event_set_property_from_template',
  'on_event_set_visibility',
  'on_event_set_active',
  'on_event_step_active',
  'on_event_set_data',
  'on_event_increment',
  'on_event_toggle',
  'on_event_store_set',
  'on_event_store_increment',
  'on_event_play_sound',
  'looks_at',
  'reacts_to',
  'drag_to_turn',
  // --- Proximity — the pointer entering or leaving an item ---
  'on_enter_set_color',
  'on_enter_set_property',
  'on_enter_set_property_from_template',
  'on_enter_set_visibility',
  'on_enter_set_data',
  'on_enter_increment',
  'on_enter_toggle',
  'on_exit_set_color',
  'on_exit_set_property',
  'on_exit_set_property_from_template',
  'on_exit_set_visibility',
  'on_exit_set_data',
  'on_exit_increment',
  'on_exit_toggle',
  // --- Exclusive state — at most one member active ---
  'exclusive_group',
  'menubar_group',
  'restores_from',
  // --- Structural and diagram ---
  'on_top_of',
  'below',
  'beside',
  'inside',
  'centered_on',
  'aligned_with',
  'part_of',
  'connects_to',
  'attached_to_tail',
  'head_points_to',
]).describe('Type of relationship between items');

export type RelationType = z.infer<typeof RelationTypeSchema>;

// Relation parameter schemas
export const OrbitsParamsSchema = z.object({
  radius: z.number().optional().default(100).describe('Orbit radius'),
  speed: z.number().optional().default(1).describe('Rotation speed'),
  direction: z.enum(['clockwise', 'counterclockwise']).optional().default('counterclockwise'),
  // The one angle in the relation vocabulary that is NOT degrees. Kept because
  // changing it outright would silently re-time every scene that sets it — a 57x
  // error of exactly the kind the "angles are DEGREES" convention exists to stop.
  phase: z.number().optional().default(0).describe('Starting angle in RADIANS — the documented exception to the degrees convention, kept for existing scenes. Prefer phaseDegrees.'),
  phaseDegrees: z.number().optional().describe('Starting angle in DEGREES, matching the convention every other angle uses. Takes precedence over phase when set.'),
});

export const FollowsParamsSchema = z.object({
  offset: PointArraySchema.optional().default([0, 0]).describe('Position offset from target'),
  smoothing: z.number().min(0).max(1).optional().default(0.1).describe('Movement smoothing'),
  delay: z.number().optional().default(0).describe('Follow delay in seconds'),
});

export const AttachedToParamsSchema = z.object({
  offset: PointArraySchema.optional().default([0, 0]).describe('Fixed offset from target'),
  inherit_rotation: z.boolean().optional().default(false).describe('Also rotate with target'),
});

export const MaintainsDistanceParamsSchema = z.object({
  distance: z.number().describe('Target distance in pixels'),
  strength: z.number().min(0).max(1).optional().default(1).describe('How strongly to maintain distance'),
});

export const PointsAtParamsSchema = z.object({
  offset_angle: z.number().optional().default(0).describe('Angle offset in degrees'),
  smoothing: z.number().min(0).max(1).optional().default(0).describe('Rotation smoothing'),
});

export const MirrorsParamsSchema = z.object({
  axis: z.enum(['vertical', 'horizontal', 'both']).optional().default('vertical'),
  center: PointArraySchema.optional().describe('Mirror center point'),
});

export const ParallaxParamsSchema = z.object({
  depth: z.number().min(0).max(1).optional().default(0.5).describe('Depth factor'),
  origin: PointArraySchema.optional().default([0, 0]).describe('Parallax origin point'),
});

export const BoundsToParamsSchema = z.object({
  padding: z.number().optional().default(0).describe('Inner padding'),
  bounce: z.boolean().optional().default(false).describe('Bounce off edges'),
});

export const AnimatesParamsSchema = z.object({
  keyframes: z.array(KeyframeSchema).describe('Animation keyframes'),
  duration: z.number().describe('Total animation duration in seconds'),
  loop: z.boolean().optional().default(false).describe('Whether to loop the animation'),
});

// Parameter schemas for the presentation relations: an item grows in, staggers, is indicated or circled, a wave
// passes through, the camera follows or animates, and one shape or group morphs into another.
export const GrowsFromParamsSchema = z.object({
  origin: z.enum(['center', 'top', 'bottom', 'left', 'right', 'topLeft', 'topRight', 'bottomLeft', 'bottomRight']).optional().default('center').describe('Growth origin point'),
  duration: z.number().optional().default(1).describe('Growth duration in seconds'),
  delay: z.number().optional().default(0).describe('Delay before starting'),
  easing: z.string().optional().default('easeOutCubic').describe('Easing function'),
});

export const StaggeredWithParamsSchema = z.object({
  index: z.number().describe('0-based position in the stagger sequence'),
  stagger: z.number().optional().default(0.1).describe('Seconds between neighbours. Ignored when amount is set.'),
  // Shape params (pp:Stagger). The plain index x stagger path is taken first and
  // unchanged; these only engage when a shape is actually asked for AND count is
  // known — there is no "end" to measure from without it, so an origin like
  // 'center' would have nothing to mean.
  count: z.number().optional().describe('How many items are in the stagger. Required by any origin other than "start".'),
  from: z.enum(['start', 'end', 'center', 'edges', 'random']).optional().default('start').describe('Where the stagger begins — what turns a delay into a direction. Requires count.'),
  amount: z.number().optional().describe('Total seconds for the WHOLE sequence, split among the items. Overrides stagger.'),
  grid: z.string().optional().describe('Rows and columns as "rows,cols" (or "auto") for a 2D stagger. Requires count.'),
  axis: z.enum(['x', 'y']).optional().describe('Restrict a grid stagger to one axis.'),
  distributeEase: z.enum(['linear', 'easeIn', 'easeOut', 'easeInOut', 'easeInCubic', 'easeOutCubic']).optional().default('linear')
    .describe("Curve that distributes the START TIMES — not the items' own animation curve."),
  effect: z.enum(['fadeIn', 'fadeOut', 'growIn', 'slideIn', 'popIn', 'typewriter']).optional().default('fadeIn').describe('Stagger effect type'),
});

export const IndicatesParamsSchema = z.object({
  scale: z.number().optional().default(1.3).describe('Max scale during indication'),
  color: ColorSchema.optional().describe('Highlight color'),
  duration: z.number().optional().default(0.5).describe('Indication duration in seconds'),
  delay: z.number().optional().default(0).describe('Delay before starting'),
  repeat: z.number().optional().default(1).describe('Number of indication cycles'),
});

export const CircumscribesParamsSchema = z.object({
  shape: z.enum(['rectangle', 'circle', 'ellipse']).optional().default('rectangle').describe('Circumscribe shape'),
  color: ColorSchema.optional().default('#ef4444').describe('Stroke color'),
  strokeWidth: z.number().optional().default(2).describe('Stroke width'),
  padding: z.number().optional().default(10).describe('Padding around target'),
  duration: z.number().optional().default(1).describe('Draw duration in seconds'),
  fadeOut: z.boolean().optional().default(true).describe('Fade out after drawing'),
});

export const WaveThroughParamsSchema = z.object({
  amplitude: z.number().optional().default(20).describe('Wave amplitude in pixels'),
  frequency: z.number().optional().default(2).describe('Number of wave cycles'),
  direction: z.enum(['horizontal', 'vertical']).optional().default('horizontal').describe('Wave direction'),
  duration: z.number().optional().default(1).describe('Wave duration in seconds'),
  delay: z.number().optional().default(0).describe('Delay before starting'),
});

export const CameraFollowsParamsSchema = z.object({
  smoothing: z.number().min(0).max(1).optional().default(0.1).describe('Camera movement smoothing'),
  offset: PointArraySchema.optional().default([0, 0]).describe('Camera offset from target'),
  zoom: z.number().optional().default(1).describe('Zoom level'),
  deadzone: z.number().optional().default(50).describe('Deadzone radius in pixels'),
  bounds: z.object({
    minX: z.number().optional(),
    maxX: z.number().optional(),
    minY: z.number().optional(),
    maxY: z.number().optional(),
  }).optional().describe('Camera bounds'),
});

export const CameraAnimatesParamsSchema = z.object({
  keyframes: z.array(z.object({
    time: z.number().describe('Time in seconds'),
    zoom: z.number().optional().describe('Zoom level (1=normal)'),
    center: PointArraySchema.optional().describe('View center [x, y]'),
    pitch: z.number().optional().describe('3D tilt in degrees (0=flat, positive=forward tilt)'),
    yaw: z.number().optional().describe('3D rotation in degrees'),
    easing: z.string().optional().describe('Easing function'),
  })).optional().describe('Camera keyframes'),
  duration: z.number().optional().default(2).describe('Total animation duration in seconds'),
  loop: z.boolean().optional().default(false).describe('Loop animation'),
  delay: z.number().optional().default(0).describe('Delay before starting'),
  fov: z.number().optional().default(60).describe('Field of view in degrees for 3D perspective'),
});

export const MorphsToParamsSchema = z.object({
  duration: z.number().optional().default(1.5).describe('Morph duration in seconds'),
  delay: z.number().optional().default(0).describe('Delay before starting'),
  easing: z.string().optional().default('easeInOutCubic').describe('Easing function'),
  morphColor: z.boolean().optional().default(true).describe('Also morph color'),
  morphSize: z.boolean().optional().default(true).describe('Also morph size'),
});

// Pair-by-index group morph. Source paper.Group's children migrate into target
// Group's children's positions; Path.Line endpoints deform; excess children fade.
// Generic — any two groups (graph vertices+edges, letter collages, dashboard
// clusters, etc.) work with the same call shape.
export const GroupMorphsToParamsSchema = z.object({
  duration:    z.number().optional().default(1.5).describe('Morph duration each direction (seconds)'),
  hold:        z.number().optional().default(1.0).describe('Hold time on each end before reversing (seconds)'),
  loop:        z.boolean().optional().default(true).describe('Cycle source ↔ target indefinitely'),
  easing:      z.enum(['linear', 'easeIn', 'easeOut', 'easeInOut']).optional().default('easeInOut').describe('Easing for the position interpolation'),
  deformLines: z.boolean().optional().default(true).describe('Path.Line children deform via segment endpoints instead of rigid translation'),
});

// =============================================================================
// EQUATION-DRIVEN PATHS (Expression IR)
// Deterministic: math strings are parsed via expr-to-ir (no eval), sampled on
// the Expression IR. Shared by pinepaper_equation_path (geometry) and the
// moves_along_path `equation` motion source.
// =============================================================================

// Curated curve library (curvePreset). Each is a parametric preset.
export const CurvePresetSchema = z.enum(['spiral', 'rose', 'lissajous', 'astroid', 'heart', 'spirograph'])
  .describe('Curated curve preset');

// One Fourier term for kind:"fourier".
export const HarmonicSchema = z.object({
  freq:  z.number().describe('Harmonic frequency'),
  amp:   z.number().describe('Amplitude'),
  phase: z.number().optional().describe('Phase offset (radians)'),
});

// Chained parametric warp — displaces each sampled point by (dx, dy),
// expressions of x, y (point coords) and t (0..1 along the path).
export const EquationWarpSchema = z.object({
  dx: z.string().optional().describe('x displacement expression of x, y, t (0..1)'),
  dy: z.string().optional().describe('y displacement expression of x, y, t (0..1)'),
});

// The math-source fields common to both equation surfaces (no placement).
const equationSpecShape = {
  kind:      z.enum(['function', 'parametric', 'fourier', 'preset']).optional().default('function').describe("'function' y=f(variable) · 'parametric' x=fx(param),y=fy(param) · 'fourier' harmonics · 'preset' curated curve"),
  expr:      z.string().optional().describe("y = f(variable) — kind 'function', e.g. 'sin(x)*80'"),
  xExpr:     z.string().optional().describe("x = fx(param) — kind 'parametric'"),
  yExpr:     z.string().optional().describe("y = fy(param) — kind 'parametric'"),
  harmonics: z.array(HarmonicSchema).optional().describe("Fourier terms — kind 'fourier'"),
  preset:    CurvePresetSchema.optional().describe("Curated curve — kind 'preset'"),
  variable:  z.string().optional().default('x').describe("Sample variable for kind 'function'"),
  param:     z.string().optional().default('t').describe("Sample variable for kind 'parametric'/'preset'"),
  min:       z.number().optional().describe('Sample range start'),
  max:       z.number().optional().describe('Sample range end'),
  samples:   z.number().optional().default(200).describe('Number of samples along the range'),
  scale:     z.number().optional().default(1).describe('Multiply equation coords before placing'),
  flipY:     z.boolean().optional().default(true).describe('Math y-up → screen y-down'),
  warp:      z.union([EquationWarpSchema, z.array(EquationWarpSchema)]).optional().describe('Chained parametric warp(s) applied to the sampled points'),
} as const;

// Self-relation: item is driven along a custom-drawn path stored in params.
// In the editor the Relations picker offers a drag-to-draw capture mode; via
// MCP / agent code, pass the points array explicitly.
// Equation motion source for moves_along_path: the item TRAVERSES a
// math curve instead of a drawn point list. Origin is cx/cy (default 0) —
// distinct from pinepaper_equation_path's x/y (canvas-center default).
// .passthrough(): preset tuning params (e.g. rose's k/r, spiral's turns) ride on
// the top-level object — FxTool does curvePreset(eq.preset, eq) — so they must
// survive validation instead of being stripped.
export const MovesAlongPathEquationSchema = z.object({
  ...equationSpecShape,
  cx: z.number().optional().describe('Canvas origin x for the sampled curve (default 0)'),
  cy: z.number().optional().describe('Canvas origin y for the sampled curve (default 0)'),
}).passthrough();

export const PATH_FOLLOW_EASINGS = ['linear', 'easeIn', 'easeOut', 'easeInOut', 'sine', 'bounce', 'pingpong'] as const;

/**
 * A moves_along_path easing the relation does not have: the studio stores it and the path-follow falls back to
 * linear without a word. Refused by name on add_relation and on a batch relation op.
 */
export function pathFollowEasingProblem(relationType: unknown, params: unknown): string | null {
  if (relationType !== 'moves_along_path' || !params || typeof params !== 'object') return null;
  const e = (params as Record<string, unknown>).easing;
  if (e === undefined || (typeof e === 'string' && (PATH_FOLLOW_EASINGS as readonly string[]).includes(e))) return null;
  return `moves_along_path easing ${JSON.stringify(e)} is not one it has. Use one of: ${PATH_FOLLOW_EASINGS.join(', ')} (a path-follow has its own set, not the keyframe easings).`;
}

export const MovesAlongPathParamsSchema = z.object({
  // path OR equation — one is required. equation overrides path when both are set.
  path:   z.array(z.union([
            z.object({ x: z.number(), y: z.number() }),
            z.tuple([z.number(), z.number()]),
          ])).optional().describe('Path points: array of {x,y} objects or [x,y] tuples (omit when using `equation`)'),
  equation: MovesAlongPathEquationSchema.optional().describe('Equation motion source: traverse a math curve instead of a drawn path — deterministic, sampled on the Expression IR'),
  speed:  z.number().optional().default(1).describe('Speed multiplier (1 ≈ 150 px/s)'),
  closed: z.boolean().optional().default(true).describe('Loop back to start at end of path'),
  phase:  z.number().optional().default(0).describe('Starting position along path (0–1)'),
  easing: z.enum(PATH_FOLLOW_EASINGS).optional().default('linear').describe('Motion curve mapping normalized time → progress along path'),
});

// pinepaper_equation_path input — creates a path ITEM from a math equation.
// Placement is x/y (canvas center default) + style, on top of the shared spec.
// .passthrough(): preset tuning params (rose's k/r, spiral's turns, …) ride on
// the top-level object — FxTool does curvePreset(opts.preset, opts.presetParams
// || opts) — so they must survive validation.
export const EquationPathInputSchema = z.object({
  ...equationSpecShape,
  solveOde: z.object({
    equations: z.union([z.string(), z.array(z.string())]).describe("The derivative(s), as expressions — e.g. 'y' for dy/dt = y, or ['v', '-9.8'] for a falling body."),
    initialState: z.array(z.number()).describe('The state at t = 0, one number per equation.'),
    tEnd: z.number().optional().describe('How far to integrate (default 10).'),
    dt: z.number().optional().describe('Step size (default 0.01). Smaller is more accurate and slower.'),
    method: z.enum(['rk4', 'euler']).optional().describe("Integrator (default 'rk4' — fourth-order Runge-Kutta). 'euler' is faster and visibly wrong on anything stiff."),
  }).optional().describe('Numerically integrate an ODE instead of plotting a closed-form expression, and return the SOLUTION rather than drawing it. The trajectory comes back as data, so a caller can inspect it, feed it to a path, or drive keyframes with it.'),
  x:     z.number().optional().describe('Canvas origin x (default: canvas center)'),
  y:     z.number().optional().describe('Canvas origin y (default: canvas center)'),
  style: z.record(z.string(), z.unknown()).optional().describe('Path style forwarded to create (strokeColor, strokeWidth, fillColor, …)'),
}).passthrough();
export type EquationPathInput = z.infer<typeof EquationPathInputSchema>;

// Procedural / deterministic property binding (Expression IR).
// driven_by: source's `sourceProperty` = target's `targetProperty` * multiplier
// + offset (optionally clamped). For fillColor/strokeColor the driven value
// (clamped 0..1) interpolates colorFrom→colorTo — a relation that drives COLOR.
// signal:true evaluates via the pure IR signal interpreter (frame-deterministic,
// x/y target props track a moving target); else the per-frame compute runs.
export const DrivenByParamsSchema = z.object({
  sourceProperty: z.enum(['x', 'y', 'rotation', 'opacity', 'scale', 'strokeWidth', 'fillColor', 'strokeColor']).optional().default('opacity').describe('Property on the SOURCE item to drive'),
  targetProperty: z.enum(['x', 'y', 'rotation', 'opacity', 'scale']).optional().default('x').describe('Property on the TARGET item to read'),
  multiplier: z.number().optional().default(1).describe('Scale factor applied to the target value'),
  offset: z.number().optional().default(0).describe('Offset added after the multiplier'),
  clamp: z.object({ min: z.number().optional(), max: z.number().optional() }).optional().describe('Optional {min, max} clamp on the result'),
  colorFrom: z.string().optional().default('#000000').describe('Color at driven value 0 (fillColor/strokeColor sourceProperty)'),
  colorTo: z.string().optional().default('#ffffff').describe('Color at driven value 1 (fillColor/strokeColor sourceProperty)'),
  signal: z.boolean().optional().default(false).describe('Deterministic IR-signal mode — replay-stable; x/y target props track a moving target'),
});

// time_expression: self-relation (targetId=null). The source's `property` is
// driven by a math expression of t (scene time) and v (baseValue). signal:true
// parses the expression into the Expression IR and evaluates a pure f(t)
// (replay-stable).
//
// THERE IS NO PER-FRAME FALLBACK FOR random(). Every path goes through the
// same expression parser as the other renderers, so one scene string draws one
// picture: `^` is exponentiation (never bitwise XOR), and `random` is rejected
// by name so a scene can always be baked or exported deterministically.
export const TimeExpressionParamsSchema = z.object({
  property: z.string().optional().default('y').describe('Property to drive: x, y, rotation, opacity, scale, scaleX, scaleY, strokeWidth, trimEnd'),
  expression: z.string().optional().default('sin(t * 2) * 50 + 300').describe('Math expression of t (time) and v (baseValue), e.g. "sin(t*2)*50 + v". `^` is exponentiation, not XOR. Available: sin cos tan asin acos atan sinh cosh tanh abs floor ceil round trunc sign sqrt cbrt exp log log2 log10 · pow min max atan2 hypot clamp mod · fract pingpong inverseLerp remap noise sec csc cot · easeInQuad easeOutQuad easeInOutQuad easeInCubic easeOutCubic easeInOutCubic · constants PI, E, TAU. `random()` is REJECTED by name on both the signal and per-frame paths — a scene that cannot render the same way twice can never be baked or exported deterministically.'),
  baseValue: z.number().optional().default(0).describe('Base value accessible as v in the expression'),
  signal: z.boolean().optional().default(false).describe('Deterministic IR mode — parse expression to IR, evaluate as pure f(t). Both modes now use the same parser and the same grammar; signal additionally makes the result bakeable as a pure function of time.'),
});

// =============================================================================
// EVENT-DRIVEN SCENE CHAINS. Source of each is a pp:event.
// =============================================================================

// on_event_fire_after (event→event): chain a delayed pulse. timeline 'canvas'
// schedules on the animation clock (pauses/seeks/loops with the timeline) — use
// it for scene chains; 'wall' is real-world setTimeout ms.
export const OnEventFireAfterParamsSchema = z.object({
  delay:    z.number().min(0).optional().default(1000).describe('Delay before pulsing the target event (milliseconds)'),
  timeline: z.enum(['wall', 'canvas']).optional().default('wall').describe("'canvas' = animation-clock time (scrub/loop-stable) · 'wall' = real setTimeout ms"),
});

// on_event_add_relation (event→item): when the event fires, add a relation FROM
// the target item TO params.target of type params.type. The scene mutates itself.
export const OnEventAddRelationParamsSchema = z.object({
  type:   z.string().describe('Relation type to add (e.g. orbits, moves_along_path, driven_by)'),
  target: z.string().nullish().describe('Target item id for the added relation (null for self-relations)'),
  params: z.record(z.string(), z.unknown()).optional().default({}).describe('Params for the added relation'),
});

// on_event_remove_relation (event→item): tear down a relation added earlier.
export const OnEventRemoveRelationParamsSchema = z.object({
  type:   z.string().describe('Relation type to remove'),
  target: z.string().nullish().describe('Target item id (null for self-relations)'),
});

// on_event_set_color (event→item).
export const OnEventSetColorParamsSchema = z.object({
  color: z.string().describe('Color to apply when the event fires'),
  which: z.enum(['fill', 'stroke']).optional().default('fill').describe('Which color channel to set'),
});

// on_event_set_property (event→item): set an arbitrary property.
export const OnEventSetPropertyParamsSchema = z.object({
  property: z.string().describe('Item property to set (e.g. opacity, rotation, strokeWidth)'),
  value:    z.unknown().describe('Value to assign'),
});

// on_event_set_visibility (event→item).
export const OnEventSetVisibilityParamsSchema = z.object({
  visible: z.boolean().optional().default(true).describe('Show (true) or hide (false) the item'),
});

// pinepaper_event tool — manage the pp:event channel.
//   create → app.createEvent(name, {payloadType,x,y}) → returns eventId
//   pulse  → app.pulseEvent(eventId, payload) → kicks off a chain
const ContraptionScope = z.string().optional().describe("Variable namespace (default 'default')");
const ContraptionRuleActionSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('setVariable'), key: z.string().min(1), value: z.unknown().optional().describe('Left out: the event payload'), scope: ContraptionScope }),
  z.object({ type: z.literal('incrementVariable'), key: z.string().min(1), by: z.number().optional().describe('Default 1'), scope: ContraptionScope }),
  z.object({ type: z.literal('toggleVariable'), key: z.string().min(1), scope: ContraptionScope }),
  // Strict: the studio stores any other key in item.data, where it changes nothing on screen and says nothing.
  z.object({
    type: z.literal('modifyItem'),
    targetId: z.string().min(1),
    properties: z.object({
      visible: z.boolean().optional(),
      opacity: z.number().optional(),
      fillColor: z.string().optional(),
      strokeColor: z.string().optional(),
      content: z.string().optional(),
      position: z.union([z.tuple([z.number(), z.number()]), z.object({ x: z.number(), y: z.number() })]).optional(),
    }).strict(),
  }),
  z.object({ type: z.literal('toggleItemVisible'), targetId: z.string().min(1) }),
  z.object({ type: z.literal('animateItem'), targetId: z.string().min(1), animation: z.string().optional().describe("An animationType. Default 'pulse'"), speed: z.number().optional().describe('Default 1') }),
  z.object({ type: z.literal('playSound'), preset: z.string().optional().describe("Default 'pop'"), note: z.string().optional(), gain: z.number().optional(), duration: z.number().optional() }),
  z.object({ type: z.literal('playTimeline'), duration: z.number().optional().describe('Seconds, default 5'), loop: z.boolean().optional() }),
]);
const ContraptionTriggerSchema = z.object({
  eventId: z.string().min(1),
  delay: z.number().min(0).optional().describe('Seconds to wait before it fires'),
  payload: z.unknown().optional(),
});

export const EventInputSchema = z.object({
  action:      z.enum(['create', 'pulse', 'add_contraption', 'remove_contraption', 'list_contraptions', 'set_variable', 'get_variable', 'increment_variable', 'bind_text', 'clear_contraptions', 'clear_variables']).describe("'create' a pp:event · 'pulse' it to fire listeners/chains · 'add_contraption' / 'remove_contraption' / 'list_contraptions' a rule that runs when an event fires · 'set_variable' / 'get_variable' / 'increment_variable' a state variable · 'bind_text' a text item to variables"),
  name:        z.string().optional().describe("Event name — required for action 'create'"),
  payloadType: z.string().optional().describe("Payload type label (default 'Pulse') — action 'create'"),
  x:           z.number().optional().describe('Canvas x for the event marker — action create'),
  y:           z.number().optional().describe('Canvas y for the event marker — action create'),
  at:          z.union([z.number().min(0), z.array(z.number().min(0)).min(1)]).optional().describe('create: fire the event ITSELF at these scene times (seconds) — a timed trigger, so on_event_play_sound and every other reaction runs on the timeline and in video exports.'),
  eventId:     z.string().optional().describe("Event id to fire — required for action 'pulse'"),
  payload:     z.unknown().optional().describe("Optional value forwarded to listeners — action 'pulse'"),
  contraptionId: z.string().optional().describe("The rule's id: optional for add_contraption, required for remove_contraption"),
  sourceEvent: z.string().optional().describe("add_contraption: what runs the rule: the eventId create returned (its timer and pulse fire the id, not the event's name), any other channel you pulse yourself, or 'state:<key>' when that variable changes"),
  condition: z.object({
    key: z.string().optional(),
    op: z.enum(['==', '===', '!=', '>', '>=', '<', '<=', 'eq', 'neq', 'gt', 'gte', 'lt', 'lte', 'truthy', 'falsy', 'in']).optional().describe("Default '=='"),
    value: z.unknown().optional(),
    scope: ContraptionScope,
    source: z.enum(['state', 'payload']).optional().describe("Read key from a variable (default) or from the event's payload"),
  }).optional().describe('add_contraption: the rule runs its actions only when this holds'),
  actions: z.array(ContraptionRuleActionSchema).min(1).optional().describe('add_contraption: what the rule does'),
  thenTrigger: ContraptionTriggerSchema.optional().describe('add_contraption: the event to fire after the actions'),
  elseTrigger: ContraptionTriggerSchema.optional().describe('add_contraption: the event to fire when the condition does not hold'),
  enabled: z.boolean().optional().describe('add_contraption: false registers it switched off'),
  key: z.string().optional().describe('The variable, for set_variable, get_variable and increment_variable'),
  value: z.unknown().optional().describe('set_variable: its new value'),
  by: z.number().optional().describe('increment_variable: default 1'),
  fallback: z.unknown().optional().describe('get_variable: returned when the variable is not set'),
  scope: ContraptionScope,
  itemId: z.string().optional().describe('bind_text: the text item'),
  template: z.string().optional().describe('bind_text: the text, with {variable} where a value goes: "Score: {score}"'),
}).refine((v) => v.action !== 'create' || !!v.name, { message: "action 'create' requires name", path: ['name'] })
  .refine((v) => v.action !== 'pulse' || !!v.eventId, { message: "action 'pulse' requires eventId", path: ['eventId'] })
  .refine((v) => v.action !== 'add_contraption' || !!v.sourceEvent, { message: "action 'add_contraption' requires sourceEvent", path: ['sourceEvent'] })
  .refine((v) => v.action !== 'add_contraption' || !!v.actions, { message: "action 'add_contraption' requires actions", path: ['actions'] })
  .refine((v) => v.action !== 'remove_contraption' || !!v.contraptionId, { message: "action 'remove_contraption' requires contraptionId", path: ['contraptionId'] })
  .refine((v) => !['set_variable', 'get_variable', 'increment_variable'].includes(v.action) || !!v.key, { message: 'this action requires key', path: ['key'] })
  .refine((v) => v.action !== 'set_variable' || v.value !== undefined, { message: "action 'set_variable' requires value", path: ['value'] })
  .refine((v) => v.action !== 'bind_text' || !!v.itemId, { message: "action 'bind_text' requires itemId", path: ['itemId'] })
  .refine((v) => v.action !== 'bind_text' || !!v.template, { message: "action 'bind_text' requires template", path: ['template'] });
export type EventInput = z.infer<typeof EventInputSchema>;

// =============================================================================
// STRUCTURAL LAYOUT RELATIONS
// =============================================================================
// Placement expressed as a graph edge rather than baked-in coordinates. Every
// compute reads the TARGET'S bounds and the SOURCE'S own bounds, and re-runs each
// frame — move or resize the target and the dependent follows. All six need a
// target. `signal: true` routes through the pure Expression-IR port, which FxTool
// keeps bit-identical to the live compute.

// on_top_of: source bottom edge rests on the target's top edge.
//   y = T.y - target.height/2 - gap - source.height/2
export const OnTopOfParamsSchema = z.object({
  gap:      z.number().optional().default(0).describe('Pixels between the two edges'),
  align:    z.enum(['left', 'center', 'right']).optional().default('center').describe('Horizontal alignment relative to the target'),
  overhang: z.number().optional().default(0).describe('Extra signed x-offset in px'),
  signal:   z.boolean().optional().default(false).describe('Deterministic mode — route through the pure Expression-IR port'),
});

// below: the mirror of on_top_of — source top edge rests on the target's bottom edge.
export const BelowParamsSchema = z.object({
  gap:      z.number().optional().default(0).describe('Pixels between the two edges'),
  align:    z.enum(['left', 'center', 'right']).optional().default('center').describe('Horizontal alignment relative to the target'),
  overhang: z.number().optional().default(0).describe('Extra signed x-offset in px'),
  signal:   z.boolean().optional().default(false).describe('Deterministic mode — route through the pure Expression-IR port'),
});

// beside: source flanks the target horizontally, aligned vertically.
export const BesideParamsSchema = z.object({
  side:   z.enum(['left', 'right']).optional().default('right').describe('Which side of the target'),
  gap:    z.number().optional().default(0).describe('Pixels between the two edges'),
  align:  z.enum(['top', 'center', 'bottom']).optional().default('center').describe('Vertical alignment relative to the target'),
  signal: z.boolean().optional().default(false).describe('Deterministic mode — route through the pure Expression-IR port'),
});

// inside: source placed fully within the target's bounds at a 9-way anchor.
export const InsideParamsSchema = z.object({
  anchor:  z.enum(['center', 'top-left', 'top', 'top-right', 'left', 'right', 'bottom-left', 'bottom', 'bottom-right'])
            .optional().default('center').describe('Where inside the target to anchor the source'),
  padding: z.number().optional().default(0).describe('Inset from the target edge in px'),
  signal:  z.boolean().optional().default(false).describe('Deterministic mode — route through the pure Expression-IR port'),
});

// centered_on: source center = target center + offset (concentric when offset is 0).
export const CenteredOnParamsSchema = z.object({
  offsetX: z.number().optional().default(0).describe('Signed x-offset from the target center'),
  offsetY: z.number().optional().default(0).describe('Signed y-offset from the target center'),
  signal:  z.boolean().optional().default(false).describe('Deterministic mode — route through the pure Expression-IR port'),
});

// aligned_with: ONE axis of the source center matches the target's; the other axis
// is left untouched (FxTool writes only the returned component). `axis` is required —
// FxTool's compute returns undefined (relation does nothing) without it.
export const AlignedWithParamsSchema = z.object({
  axis:   z.enum(['x', 'y']).describe('Which axis to align (required — the relation is inert without it)'),
  offset: z.number().optional().default(0).describe('Signed offset along that axis'),
  signal: z.boolean().optional().default(false).describe('Deterministic mode — route through the pure Expression-IR port'),
});

// =============================================================================
// CUSTOM RELATION REGISTRATION
// =============================================================================

export const CustomRelationParamDefSchema = z.object({
  type: z.enum(['number', 'string', 'boolean', 'array', 'object']).describe('Parameter type'),
  default: z.any().optional().describe('Default value'),
  description: z.string().optional().describe('Parameter description'),
  options: z.array(z.string()).optional().describe('Valid options for string type'),
  min: z.number().optional().describe('Minimum value for number type'),
  max: z.number().optional().describe('Maximum value for number type'),
});

export const CustomRelationParamEntrySchema = z.union([
  CustomRelationParamDefSchema,
  z.union([z.number(), z.string(), z.boolean(), z.array(z.unknown())]).transform((v) => ({
    type: (typeof v === 'number'
      ? 'number'
      : typeof v === 'boolean'
        ? 'boolean'
        : Array.isArray(v)
          ? 'array'
          : 'string') as 'number' | 'string' | 'boolean' | 'array',
    default: v,
  })),
]);

export const RegisterCustomRelationInputSchema = z.object({
  name: z.string().describe('Unique relation type name'),
  description: z.string().optional().describe('Human-readable description'),
  params: z.record(z.string(), CustomRelationParamEntrySchema).optional().describe('Parameter schema ({ name: { type, default } } or { name: defaultValue })'),
  computeFunction: z.string().describe('Compute function body (pure JS, receives ctx with fromPosition, toPosition, params, delta, time)'),
  applyFunction: z.string().describe('Apply function body (can use Paper.js, receives item, target, computed, params)'),
  templates: z.array(z.string()).optional().describe('Natural language templates for training data'),
  continuous: z.boolean().optional().default(true).describe('Update every frame'),
  priority: z.number().optional().default(0).describe('Execution order (lower = first)'),
}).describe('Register a custom relation type');

export type RegisterCustomRelationInput = z.infer<typeof RegisterCustomRelationInputSchema>;

// =============================================================================
// EXECUTE CUSTOM CODE
// =============================================================================

export const ExecuteCustomCodeInputSchema = z.object({
  code: z.string().describe('JavaScript code to execute in PinePaper context'),
  description: z.string().optional().describe('Description of what the code does'),
}).describe('Execute custom JavaScript code');

export type ExecuteCustomCodeInput = z.infer<typeof ExecuteCustomCodeInputSchema>;

// =============================================================================
// GENERATOR TYPES
// =============================================================================

/** Engine parity ENFORCED BY src/__tests__/unit/preflight-gate-parity.test.ts against the GENERATED list (scripts/sync-engine-lists.mjs ENGINE_GENERATOR_NAMES): every generator the studio registers. */
export const GeneratorNameSchema = z.enum(ENGINE_GENERATOR_NAMES as unknown as [string, ...string[]]).describe('Background generator name');

export type GeneratorName = z.infer<typeof GeneratorNameSchema>;

// ---------------------------------------------------------------------------
// Generator parameter schemas — Phase 1 (enhanced existing)
// ---------------------------------------------------------------------------

export const SunburstParamsSchema = z.object({
  rayCount: z.number().optional().default(16).describe('Number of rays'),
  colors: z.array(ColorSchema).optional().default(['#FF6B6B', '#4ECDC4']).describe('Ray colors'),
  bgColor: ColorSchema.optional().default('#1a1a2e').describe('Background color (use "none" or "transparent" for no background)'),
  animated: z.boolean().optional().default(true).describe('Enable rotation animation'),
  opacity: z.number().min(0).max(1).optional().describe('Overall opacity'),
  rayGap: z.number().optional().describe('Gap between rays in degrees'),
  gradientRays: z.boolean().optional().describe('Radial gradient per ray'),
});

export const GridParamsSchema = z.object({
  gridType: z.enum(['lines', 'dots', 'squares']).optional().default('lines'),
  spacing: z.number().optional().default(40).describe('Grid cell size'),
  lineColor: ColorSchema.optional().default('#374151').describe('Line/dot color'),
  bgColor: ColorSchema.optional().default('#1f2937').describe('Background color (use "none" or "transparent" for no background)'),
  lineWidth: z.number().optional().default(1).describe('Line thickness'),
  opacity: z.number().min(0).max(1).optional().describe('Overall opacity'),
  gap: z.number().optional().describe('Pixel gap between cells'),
  randomRotation: z.boolean().optional().describe('Random rotation per cell'),
  colorMode: z.enum(['checkerboard', 'gradient', 'random', 'rows', 'columns']).optional().describe('Cell coloring mode'),
  strokeColor: ColorSchema.optional().describe('Cell stroke color'),
  strokeWidth: z.number().optional().describe('Cell stroke width'),
});

export const WavesParamsSchema = z.object({
  waveCount: z.number().optional().default(5).describe('Number of wave layers'),
  colors: z.array(ColorSchema).optional().describe('Wave colors'),
  amplitude: z.number().optional().default(50).describe('Wave height'),
  frequency: z.number().optional().default(2).describe('Wave frequency'),
  bgColor: ColorSchema.optional().default('#0f172a').describe('Background color (use "none" or "transparent" for no background)'),
  animated: z.boolean().optional().default(true).describe('Animate waves'),
  opacity: z.number().min(0).max(1).optional().describe('Overall opacity'),
  fill: z.boolean().optional().describe('Fill between adjacent waves'),
  fillOpacity: z.number().min(0).max(1).optional().describe('Fill opacity between waves'),
  amplitudeVariation: z.number().optional().describe('Amplitude variation between waves'),
  blendMode: z.string().optional().describe('CSS blend mode (e.g. screen, multiply)'),
});

export const CircuitParamsSchema = z.object({
  lineColor: ColorSchema.optional().default('#60a5fa').describe('Circuit line color'),
  nodeColor: ColorSchema.optional().default('#3b82f6').describe('Node/junction color'),
  bgColor: ColorSchema.optional().default('#0f172a').describe('Background color (use "none" or "transparent" for no background)'),
  density: z.number().min(0).max(1).optional().default(0.5).describe('Circuit complexity'),
  animated: z.boolean().optional().default(true).describe('Enable bolt animation'),
  boltColor: ColorSchema.optional().default('#fbbf24').describe('Animated bolt color'),
  traceOpacity: z.number().min(0).max(1).optional().describe('Trace line opacity'),
  nodeOpacity: z.number().min(0).max(1).optional().describe('Node opacity'),
  diagonalPaths: z.boolean().optional().describe('Allow 45-degree trace paths'),
  chipDensity: z.enum(['auto', 'none', 'low', 'medium', 'high']).optional().describe('IC chip density'),
});

export const StackedCirclesParamsSchema = z.object({
  count: z.number().optional().default(8).describe('Number of circles'),
  colors: z.array(ColorSchema).optional().describe('Circle colors'),
  distribution: z.enum(['random', 'poisson', 'golden']).optional().default('random').describe('Circle distribution algorithm'),
  opacityMin: z.number().min(0).max(1).optional().describe('Minimum per-circle opacity'),
  opacityMax: z.number().min(0).max(1).optional().describe('Maximum per-circle opacity'),
  blendMode: z.string().optional().describe('CSS blend mode (e.g. screen, multiply)'),
  strokeWidth: z.number().optional().describe('Circle stroke width'),
  strokeColor: ColorSchema.optional().describe('Circle stroke color'),
  sizeGradient: z.boolean().optional().describe('Gradually decrease circle size'),
  animationType: z.enum(['pulse', 'float', 'none']).optional().describe('Circle animation type'),
});

export const SunsetSceneParamsSchema = z.object({
  sunColor: ColorSchema.optional().describe('Sun color'),
  skyColors: z.array(ColorSchema).optional().describe('Sky gradient colors'),
  cloudCount: z.number().optional().describe('Number of clouds'),
  skyOpacity: z.number().min(0).max(1).optional().describe('Sky layer opacity'),
  starCount: z.number().optional().describe('Number of stars'),
  starColor: ColorSchema.optional().describe('Star color'),
  reflectionEnabled: z.boolean().optional().describe('Enable water reflection'),
  reflectionOpacity: z.number().min(0).max(1).optional().describe('Reflection opacity'),
});

export const PatternParamsSchema = z.object({
  patternType: z.string().optional().describe('Pattern type (e.g. hexagon)'),
  size: z.number().optional().describe('Pattern element size'),
  color: ColorSchema.optional().describe('Pattern color'),
  bgColor: ColorSchema.optional().describe('Background color (use "none" or "transparent" for no background)'),
  opacity: z.number().min(0).max(1).optional().describe('Overall opacity'),
  blendMode: z.string().optional().describe('CSS blend mode'),
  layers: z.number().min(1).max(5).optional().describe('Concentric orbit ring count (1-5)'),
  layerScaleDecay: z.number().optional().describe('Scale decay factor between layers'),
});

// ---------------------------------------------------------------------------
// Generator parameter schemas — Phase 2 (new generators)
// ---------------------------------------------------------------------------

export const BokehParamsSchema = z.object({
  count: z.number().optional().describe('Number of bokeh circles'),
  colors: z.array(ColorSchema).optional().describe('Circle colors'),
  bgColor: ColorSchema.optional().describe('Background color (use "none" or "transparent" for no background)'),
  minRadius: z.number().optional().describe('Minimum circle radius'),
  maxRadius: z.number().optional().describe('Maximum circle radius'),
  shadowBlur: z.number().optional().describe('Soft-focus blur amount'),
  distribution: z.enum(['random', 'poisson']).optional().describe('Circle distribution'),
  driftAnimation: z.boolean().optional().describe('Enable slow drift animation'),
  opacity: z.number().min(0).max(1).optional().describe('Overall opacity'),
});

export const GradientMeshParamsSchema = z.object({
  colors: z.array(ColorSchema).optional().describe('Gradient blob colors'),
  bgColor: ColorSchema.optional().describe('Background color (use "none" or "transparent" for no background)'),
  blobCount: z.number().optional().describe('Number of gradient blobs'),
  blendMode: z.string().optional().describe('CSS blend mode (default: screen)'),
  drift: z.boolean().optional().describe('Enable slow drift animation'),
  opacity: z.number().min(0).max(1).optional().describe('Overall opacity'),
});

export const GeometricAbstractParamsSchema = z.object({
  colors: z.array(ColorSchema).optional().describe('Shape colors'),
  bgColor: ColorSchema.optional().describe('Background color (use "none" or "transparent" for no background)'),
  shapeCount: z.number().optional().describe('Number of shapes'),
  blendMode: z.string().optional().describe('CSS blend mode'),
  rotation: z.boolean().optional().describe('Enable rotation animation'),
  opacity: z.number().min(0).max(1).optional().describe('Overall opacity'),
});

export const WindFieldParamsSchema = z.object({
  particleCount: z.number().optional().describe('Number of wind particles'),
  colors: z.array(ColorSchema).optional().describe('Particle colors'),
  bgColor: ColorSchema.optional().describe('Background color (use "none" or "transparent" for no background)'),
  direction: z.number().optional().describe('Wind direction in degrees'),
  turbulence: z.number().optional().describe('Noise turbulence amount'),
  trailLength: z.number().optional().describe('Particle trail length'),
  speed: z.number().optional().describe('Particle speed'),
  opacity: z.number().min(0).max(1).optional().describe('Overall opacity'),
});

export const FluidFlowParamsSchema = z.object({
  streamCount: z.number().optional().describe('Number of fluid streams'),
  colors: z.array(ColorSchema).optional().describe('Stream colors'),
  bgColor: ColorSchema.optional().describe('Background color (use "none" or "transparent" for no background)'),
  depthLayers: z.number().optional().describe('Number of depth layers'),
  speed: z.number().optional().describe('Flow animation speed'),
  opacity: z.number().min(0).max(1).optional().describe('Overall opacity'),
});

export const OrganicFlowParamsSchema = z.object({
  layerCount: z.number().optional().describe('Number of aurora/silk layers'),
  colors: z.array(ColorSchema).optional().describe('Layer colors'),
  bgColor: ColorSchema.optional().describe('Background color (use "none" or "transparent" for no background)'),
  blendMode: z.string().optional().describe('CSS blend mode (default: screen)'),
  fillToBottom: z.boolean().optional().describe('Fill layers to bottom edge'),
  animated: z.boolean().optional().describe('Enable flow animation'),
  opacity: z.number().min(0).max(1).optional().describe('Overall opacity'),
});

export const NoiseTextureParamsSchema = z.object({
  noiseType: z.enum(['perlin', 'grain', 'stipple']).optional().describe('Noise algorithm'),
  colors: z.array(ColorSchema).optional().describe('Noise colors'),
  bgColor: ColorSchema.optional().describe('Background color (use "none" or "transparent" for no background)'),
  scale: z.number().optional().describe('Noise scale'),
  density: z.number().optional().describe('Noise density'),
  animated: z.boolean().optional().describe('Enable animated opacity shift'),
  opacity: z.number().min(0).max(1).optional().describe('Overall opacity'),
});

// =============================================================================
// EFFECT TYPES
// =============================================================================

/** Engine parity ENFORCED BY src/__tests__/unit/preflight-gate-parity.test.ts against the GENERATED list (scripts/sync-engine-lists.mjs ENGINE_EFFECT_TYPES): particle effects + shader auras. */
export const EffectTypeSchema = z.enum(ENGINE_EFFECT_TYPES as unknown as [string, ...string[]]).describe('Visual effect type (particle effects + shader auras)');

export const SparkleParamsSchema = z.object({
  color: ColorSchema.optional().default('#fbbf24').describe('Sparkle color'),
  speed: z.number().optional().default(1).describe('Animation speed'),
  size: z.number().optional().default(3).describe('Sparkle size'),
});

export const BlastParamsSchema = z.object({
  color: ColorSchema.optional().default('#ef4444').describe('Blast color'),
  radius: z.number().optional().default(100).describe('Blast radius'),
  count: z.number().optional().default(20).describe('Particle count'),
});

// =============================================================================
// FILTER TYPES
// =============================================================================

// 'saturate' is what the published JSON schema offered for releases, while
// the engine registers 'saturation' and this enum rejected 'saturate' — a
// caller who followed the docs got a validation error. Accepted and mapped.
// GENERATED list (FilterSystem.js registerFilter, scripts/sync-engine-lists.mjs).
// The hand copy here hid six of twenty: dither, halftoneCMYK, halftoneDots,
// edgeDetect, hsl and colorTint. 'saturate' stays accepted as 'saturation'.
export const FilterTypeSchema = z.preprocess((v) => (v === 'saturate' ? 'saturation' : v), z.enum(FILTER_TYPES)).describe('Type of visual filter to apply');

export type FilterType = z.infer<typeof FilterTypeSchema>;

// =============================================================================
// TOOL INPUT SCHEMAS
// =============================================================================

// Import SVG
export const ImportSVGInputSchema = z.object({
  svgString: z.string().optional().describe('SVG markup string to import'),
  url: z.string().optional().describe('URL to fetch SVG from'),
  position: PositionSchema.optional().default(MIDDLE),
  scale: z.number().optional().default(1.0).describe('Scale factor'),
  source: z.enum(['generic', 'figma']).optional()
    .describe("'figma' normalises Figma's Copy-as-SVG output first: strips the inherited root fill=\"none\" that makes everything invisible, adds a missing viewBox, and namespaces global ids like clip0 so a second import does not adopt the first one's clipPath"),
});

// Import Mermaid (flowchart, stateDiagram, sequenceDiagram, erDiagram, classDiagram)
export const ImportMermaidInputSchema = z.object({
  mermaidText: z.string().min(1).describe('Mermaid diagram source. First line determines type: "flowchart"/"graph", "stateDiagram(-v2)", "sequenceDiagram", "erDiagram", "classDiagram".'),
  autoLayout: z.boolean().optional().default(true).describe('Run auto-layout after import (default: true). Disable to keep nodes at parsed coordinates only.'),
  clearExisting: z.boolean().optional().default(false).describe('Remove existing canvas items before importing (default: false — additive).'),
});
export type ImportMermaidInput = z.infer<typeof ImportMermaidInputSchema>;

// Capture current canvas as pp: ontology — wraps FxTool's
// app.exportCanvasOntology() (PinePaper.js, post-promotion) so an LLM can
// reason about composition from a compact triples block + structured items
// list rather than a raw paper.js dump.
export const GetCanvasOntologyInputSchema = z.object({
  maxItems: z.number().int().positive().max(500).optional().default(50).describe('Cap on item summaries (default 50). Larger scenes are truncated, not paginated.'),
  maxChildren: z.number().int().positive().max(50).optional().default(10).describe('Cap on per-group child summaries (default 10).'),
  includeViewport: z.boolean().optional().default(false).describe('Include current view zoom/center + camera-animation flag (default false).'),
});
export type GetCanvasOntologyInput = z.infer<typeof GetCanvasOntologyInputSchema>;

// Add Filter
export const AddFilterInputSchema = z.object({
  filterType: FilterTypeSchema,
  params: z.record(z.string(), z.unknown()).optional().default({}),
  layer: z.string().optional().describe('Optional target layer name or id'),
  itemId: z.string().optional().describe('Optional single target item ID'),
  itemIds: z.array(z.string()).optional().describe('Optional list of target item IDs'),
  namePattern: z.string().optional().describe('Optional glob pattern matching item names (e.g. "p-*")'),
});

// Create Item
// Item data flags, declared so z.object() does not strip them (a stripped
// {data: {selectable: false}} would be accepted and do nothing). The engine
// reads all three off item.data.
/** How a gradient fill is dithered when a video is drawn; shared by the zod schema and the tool definitions. */
export const GRADIENT_DITHER_DOC = "A gradient fill's dither in video exports, against banding: true or 'bayer' (ordered), 'blue-noise' (finer, less patterned), 'tpdf' (random, film-like), { mode, amplitude } to set its strength, false for none. Unset, a current studio keeps its automatic Bayer dither. An older studio ignores it.";

export const ItemDataFlagsSchema = z.object({
  selectable: z.boolean().optional(),
  isDraggable: z.boolean().optional(),
  isDecorative: z.boolean().optional(),
  gradientDither: z.union([
    z.boolean(),
    z.enum(['bayer', 'blue-noise', 'tpdf']),
    z.object({ mode: z.enum(['bayer', 'blue-noise', 'tpdf']).optional(), amplitude: z.number().min(0).optional() }).strict(),
  ]).optional().describe(GRADIENT_DITHER_DOC),
});

/**
 * Per-item engine setters applied after create / modify.
 * Sent through their own engine calls, never as create params: an engine
 * without them would ignore an unknown param in silence, and the call says so
 * instead.
 */
export const ScreenSpaceSchema = z.boolean()
  .describe('HUD layer: true keeps the item fixed in the FRAME under camera moves (its x/y, keyframes and relations are then frame coordinates). Exports honour it; the live preview still tilts it; SVG and Lottie ignore it.');
export const StepTimingSchema = z.union([
  z.number().int().min(1),
  z.object({ every: z.number().int().min(1), baseFps: z.number().positive().optional() }).strict(),
  z.object({ fps: z.number().positive() }).strict(),
  z.null(),
]).describe("Animate this item 'on twos' (or threes…): N or {every: N, baseFps?} steps every N frames of a 30 fps base unless baseFps is given; {fps} steps at that rate; null turns it off. A stepped group steps its children. Not stepped: follows, spring_follow, auras, rigging and GPU generators.");

/** A text item's counter: a number that counts on the scene clock. */
export const CounterSchema = z.union([
  z.object({
    from: z.number().optional().default(0), to: z.number().optional().default(0),
    start: z.number().min(0).optional().describe('Seconds into the timeline (default 0).'),
    duration: z.number().positive().optional().describe('Seconds to count (default 1).'),
    easing: z.union([z.string(), z.tuple([z.number(), z.number(), z.number(), z.number()])]).optional().describe("Any engine easing (including 'hold' / 'step') or a cubic Bézier [x1, y1, x2, y2]; default linear."),
    decimals: z.number().int().min(0).max(10).optional().describe('Default: the precision from / to were written with.'),
    prefix: z.string().optional(), suffix: z.string().optional(),
    locale: z.string().optional().describe("Number format locale (default 'en-US')."),
    grouping: z.boolean().optional().describe('Thousands separators (default true).'),
    padStart: z.number().int().min(1).max(21).optional().describe('Zero-pad to this many digits.'),
    steps: z.number().int().positive().optional().describe('Count in N jumps instead of smoothly.'),
    tabular: z.boolean().optional().describe('Fixed-width digits so the width stays steady (default true).'),
    era: z.boolean().optional().describe("Years with an era: a negative prints as its magnitude + eraNegative ('30,000 BCE'), a positive + eraPositive ('2026 CE'). No year 0: the count crosses 1 BCE → 1 CE. Years group from five digits only ('1274 BCE'); grouping: false turns that off; prefix / suffix still wrap it."),
    eraNegative: z.string().optional().describe("Era label for negative years (default 'BCE')."),
    eraPositive: z.string().optional().describe("Era label for positive years (default 'CE'; '' for a bare year; 'AD' works)."),
  }).strict(),
  z.null(),
]).describe("A text that COUNTS on the scene clock: {from, to, start?, duration?, easing?, decimals?, prefix?, suffix?, locale?, grouping?, padStart?, steps?, tabular?}; null removes it. Exact on every exported frame. To shape the count by hand, keyframe the numeric property counterValue instead.");

export const CreateItemInputSchema = z.object({
  itemType: ItemTypeSchema,
  position: PositionSchema.optional().default(MIDDLE),
  properties: colorCheckedProps().optional().default({}),
  animationType: z.string().optional().describe('Inline animation to apply on creation. Loop presets (bounce, breathe, fade, glow, jelly, path, pulse, rotate, scrollDown, scrollLeft, scrollRight, scrollUp, shake, slideLeftRight, slideUpDown, swing, typewriter, wobble) or "keyframe" with keyframes array. Equivalent to a follow-up pinepaper_animate / pinepaper_keyframe_animate call.'),
  animationSpeed: z.number().optional().describe('Speed multiplier for loop animations (default: 1.0). Ignored when animationType is "keyframe".'),
  animationIntensity: z.number().optional().describe('Loop animation amplitude (0.1 = ±10%, default 0.15). Drives pulse/wobble/bounce/breathe amplitude; honored by SVG/SMIL/widget export.'),
  animationDelay: z.number().optional().describe('Loop animation start delay in seconds.'),
  keyframes: z.array(KeyframeSchema).optional().describe('Required when animationType is "keyframe". Inline keyframe array attached at creation.'),
  data: ItemDataFlagsSchema.optional(),
  // Also accepted at the top level: it names which point `position` is, so it
  // is read beside position as often as inside properties, and at the top
  // level zod would otherwise strip it without a word.
  anchor: z.string().optional().describe("Which point position names: 'center' (default), 'top-left', 'top', 'top-right', 'left', 'right', 'bottom-left', 'bottom', 'bottom-right', or 'origin' (a pathData path: its own (0,0)). Same as properties.anchor."),
  screenSpace: ScreenSpaceSchema.optional(),
  stepTiming: StepTimingSchema.optional(),
  counter: CounterSchema.optional(),
}).superRefine((v, ctx) => {
  // A negative size, or a zero the studio replaces with its default, is refused by name (geometry-check.ts).
  for (const m of geometryProblems(v.properties, v.itemType)) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['properties'], message: m });
});

// Light direction for 3D effects
export const LightDirectionSchema = z.enum([
  'top-left',
  'top-right',
  'top',
  'left',
  'right',
  'bottom-left',
  'bottom-right',
  'bottom',
]).describe('Direction of the light source for 3D effects');

export type LightDirection = z.infer<typeof LightDirectionSchema>;

// Create Glossy Sphere - high-level tool for creating 3D-looking spheres
export const CreateGlossySphereInputSchema = z.object({
  position: PositionSchema.optional().default(MIDDLE).describe('Center position of the sphere (default: the middle of the page)'),
  radius: z.number().describe('Sphere radius in pixels'),
  baseColor: SolidColorSchema.describe('Main sphere color (hex, rgb, or named color)'),
  lightDirection: LightDirectionSchema.optional().default('top-left').describe('Direction of the light source'),
  glossiness: z.number().min(0).max(1).optional().default(0.7).describe('Glossiness/shininess level (0-1)'),
  castShadow: z.boolean().optional().default(true).describe('Whether to cast a shadow underneath'),
  shadowIntensity: z.number().min(0).max(1).optional().default(0.3).describe('Shadow darkness (0-1)'),
});

export type CreateGlossySphereInput = z.infer<typeof CreateGlossySphereInputSchema>;

// Create Diagonal Stripes - high-level tool for creating diagonal stripe patterns
export const CreateDiagonalStripesInputSchema = z.object({
  position: PositionSchema.optional().default(MIDDLE).describe('Center position of the stripe area (default: the middle of the page)'),
  width: z.number().describe('Total width of the stripe area'),
  height: z.number().describe('Total height of the stripe area'),
  stripeWidth: z.number().optional().default(50).describe('Width of each stripe'),
  colors: z.array(z.string()).min(2).describe('Array of colors to alternate between'),
  angle: z.number().optional().default(-45).describe('Rotation angle in degrees (negative = top-right to bottom-left)'),
  gap: z.number().optional().default(0).describe('Gap between stripes in pixels'),
});

export type CreateDiagonalStripesInput = z.infer<typeof CreateDiagonalStripesInputSchema>;

// Modify Item
export const ModifyItemInputSchema = z.object({
  itemId: z.string().describe('Registry ID of the item'),
  properties: colorCheckedProps().describe('Properties to update'),
  data: ItemDataFlagsSchema.optional(),
  atTime: z.number().min(0).optional().describe('AUTO-KEY: write these properties as keyframes at this time (seconds) instead of a static edit — eased from the previous value, other keys kept.'),
  easing: KeyframeEasingSchema.optional().describe('atTime: easing of the segment arriving at the new key (default linear): an engine easing name, a GSAP alias (power2.out) or a cubic-bezier [x1, y1, x2, y2].'),
  screenSpace: ScreenSpaceSchema.optional(),
  stepTiming: StepTimingSchema.optional(),
  counter: CounterSchema.optional(),
}).superRefine((v, ctx) => {
  for (const m of geometryProblems(v.properties, undefined, { isModify: true, strictContent: true })) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['properties'], message: m });
});

// Delete Item
export const DeleteItemInputSchema = z.object({
  itemId: z.string().describe('Registry ID of the item to delete'),
});

// Add Relation
export const AddRelationInputSchema = z.object({
  sourceId: z.string().describe('Registry ID of the source item'),
  targetId: z.string().nullish().describe('Registry ID of the target item; null/omitted for self-relations (animates, moves_along_path, construction_reveal, time_expression)'),
  relationType: RelationTypeSchema.optional().describe('The relation to create. Required unless presetId is given.'),
  params: z.record(z.string(), z.unknown()).optional().default({}),
  presetId: z.string().optional()
    .describe("Apply a community relation PRESET instead of naming a type and params yourself — a tuned motion someone already got right, with its symbols exposed as knobs. List them with pinepaper_query_capabilities { action: 'catalogue', catalogue: 'relation_presets' }. The preset decides the relationType, so relationType is not needed and is ignored if sent."),
  presetValues: z.record(z.string(), z.number()).optional()
    .describe('presetId: symbol → number. Any symbol you omit takes the midpoint of its declared range, so a preset applies sensibly with no values at all.'),
})
  .refine((v) => !!v.relationType || !!v.presetId, { message: 'relationType is required unless presetId is given', path: ['relationType'] })
  // A PRESET IS A SELF-RELATION and has no target slot. applyRelationPreset
  // takes (item, presetId, values) — pass a targetId alongside one and the
  // emitted call has nowhere to put it, so a caller adopting a preset for a
  // two-item relation would silently get a self-relation with no diagnostic.
  // Refused here rather than dropped there.
  .refine((v) => !v.presetId || v.targetId == null, {
    message: 'presetId cannot be combined with targetId — a relation preset applies to one item. Name the relationType directly for a two-item relation.',
    path: ['targetId'],
  })
  .refine((v) => !v.presetId || !v.relationType, {
    message: 'presetId cannot be combined with relationType — the preset decides its own type. Send one or the other.',
    path: ['relationType'],
  })
  .superRefine((v, ctx) => {
    const problem = pathFollowEasingProblem(v.relationType, v.params);
    if (problem) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['params', 'easing'], message: problem });
  });

// Remove Relation
export const RemoveRelationInputSchema = z.object({
  sourceId: z.string().describe('Source item ID'),
  targetId: z.string().nullish().describe('Target item ID; left out for a motion without a partner (time_expression, wiggles)'),
  relationType: RelationTypeSchema.optional().describe('Specific relation type to remove'),
});

// Query Relations
export const QueryRelationsInputSchema = z.object({
  itemId: z.string().describe('Item to query relations for'),
  relationType: RelationTypeSchema.optional().describe('Filter by relation type'),
  direction: z.enum(['outgoing', 'incoming']).optional().default('outgoing'),
});

// Animate Item
export const AnimateItemInputSchema = z.object({
  itemId: z.string().describe('Registry ID of the item'),
  animationType: SimpleAnimationTypeSchema.optional(),
  animations: z.array(SimpleAnimationTypeSchema).min(1).optional().describe('Apply multiple concurrent loop animations simultaneously (e.g. ["bounce", "pulse", "scrollLeft"]). Composes alongside existing keyframes.'),
  speed: z.number().optional().default(1).describe('Animation speed multiplier'),
  intensity: z.number().optional().describe('Animation amplitude (animationIntensity): 0.1 = ±10%, 0.2 = ±20% (default 0.15). Drives pulse/wobble/bounce/breathe amplitude and is now honored by SVG/SMIL/widget export.'),
  delay: z.number().optional().describe('Animation start delay in seconds (animationDelay).'),
  waveform: z.enum(ANIMATION_WAVEFORMS).optional().describe('ripple / undulate: the shape of one cycle (animationWaveform; default sine).'),
  origin: z.enum(ANIMATION_ORIGINS).optional().describe('ripple / undulate on a group: where the wave starts (animationOrigin; default center).'),
}).refine(
  (v) => v.animationType !== undefined || (Array.isArray(v.animations) && v.animations.length > 0),
  { message: 'Provide either animationType or a non-empty animations array.' }
);

// Keyframe Animate
export const KeyframeAnimateInputSchema = z.object({
  itemId: z.string().describe('Registry ID of the item'),
  keyframes: z.array(KeyframeSchema),
  duration: z.number().optional().describe('Total animation duration'),
  loop: z.boolean().optional().default(false),
  timeOffset: z.number().optional().describe('Shift the whole clip in canvas time (seconds). The animation only runs while canvas time is in [timeOffset, timeOffset + (clipOutPoint - clipInPoint)].'),
  timeUnits: z.enum(['seconds', 'ms']).optional().describe("Explicit units for keyframe times/duration. 'seconds' disables the legacy >100→ms auto-detect — REQUIRED for long-form timelines with second values over 100."),
  clipInPoint: z.number().optional().describe('Skip the first N seconds of keyframe data — clip head trim.'),
  clipOutPoint: z.number().optional().describe('Stop at N seconds into the keyframe data — clip tail trim. Default: lastKeyframeTime.'),
  // Turned into keyframes by the handler (batch-macros.ts), so it is declared here and never reaches the generator.
  keys: z.unknown().optional().describe('The keyframes by column, instead of keyframes: {"time":[0,1],"x":[100,400],"easing":"easeOut"}. time may be {step, count} for evenly spaced keys.'),
  // Applied to the keys by the handler (batch-macros.ts withKeyframeDefaults), so it never reaches the generator.
  easing: KeyframeEasingSchema.optional().describe('The easing of every key that names none of its own. A key\'s own easing wins.'),
  append: z.boolean().optional().describe('Add these keys to the item\'s existing track instead of replacing it (a key at the same time merges, the new values win). Without it, a second keyframe_animate on an item replaces its track. result.track says which happened.'),
  // The studio's own keyframe_track_replaced warning says "Pass { mode:
  // 'merge' }" — the engine's spelling of append. Without this key zod would
  // strip it and the track would be replaced anyway, so the advice the engine
  // gives could not be followed through this tool.
  mode: z.enum(['replace', 'merge']).optional().describe("The studio's spelling of append: 'merge' is append: true, 'replace' (the default) replaces the track. The keyframe_track_replaced warning names it."),
  // Passed to addAnimation, which rewrites the
  // keys into its own arrival form. An older studio ignores it and the result says so.
  easingAt: z.enum(['arrival', 'departure']).optional().describe("Which segment a key's easing shapes. 'arrival' (the default): the move ARRIVING at the key, so the first key's easing has no effect. 'departure': the move LEAVING the key. Current studio; an older one reads arrival and the result says so."),
}).refine((v) => !((v.mode === 'replace' && v.append === true) || (v.mode === 'merge' && v.append === false)), {
  message: "append and mode contradict each other — pass one of them (mode: 'merge' is the same as append: true, mode: 'replace' as append: false).",
  path: ['mode'],
});

// Character — a symbol and some beats, expanded against the design graph.
//
// Mirrors `pinepaper_character`'s inputSchema field for field. Only `concept`
// is required: everything else has a defensible default, and the point of the
// tool is that a caller who knows nothing but the name of a figure gets one.
export const CharacterBeatSchema = z.object({
  at: z.number().describe('When, in seconds'),
  channel: z.string().describe('A channel the concept declares — blink, say, headTurn, bob, tailFlick…'),
  until: z.number().optional().describe('For a channel that occupies a span rather than an instant'),
  value: z.number().optional().describe('How far, for a channel that takes a magnitude'),
});
export const CharacterInputSchema = z.object({
  concept: z.string().describe('Concept id from the design graph, e.g. "pp:Character" or "pp:Pigeon".'),
  at: z.object({ x: z.number().optional(), y: z.number().optional() }).optional().describe('Where the figure stands.'),
  height: z.number().optional().describe('Drawn height in pixels.'),
  id: z.string().optional().describe('Prefix for the created items (default: the concept name).'),
  style: z.string().optional().describe('Style id for the depiction (default: the concept\'s own).'),
  variant: z.string().optional().describe('Depiction variant (default: "default").'),
  durationSeconds: z.number().optional().describe('Length of the piece, so every track spans it.'),
  beats: z.array(CharacterBeatSchema).optional().describe('What happens, in order.'),
  timings: z.array(z.object({ at: z.number(), until: z.number().optional() })).optional()
    .describe('Word or syllable timings from a voice track; each entry drives one mouth opening.'),
  // DECLARED BECAUSE THEY ARE HANDLED. resolveCharacter reads all four: a call
  // written the way the rest of the vocabulary reads must not land dead-centre
  // at the default size, and zod strips undeclared keys silently.
  position: z.object({ x: z.number().optional(), y: z.number().optional() }).optional()
    .describe('Where the figure stands. A synonym for `at`, because the rest of this surface says position; `at` wins if both are sent.'),
  scale: z.number().optional()
    .describe('Size as a multiplier of the 300px default, for callers who think in scale rather than pixels. `height` wins if both are sent.'),
  palette: z.record(z.string(), z.string()).optional()
    .describe("Override the depiction's own colours: part id → colour. Only the parts you name change."),
  ink: z.string().optional()
    .describe("Ink colour for the stroked copies that make the figure read as drawn rather than filled. The style supplies its own; this overrides it."),
});

// Character tool aliases (compat with on-device / local model specs)
export const CreateCharacterInputSchema = z.object({
  characterId: z.string().optional().describe('Unique character identifier'),
  name: z.string().optional().describe('Character display name'),
  x: z.number().optional().describe('X coordinate on canvas (default: 400)'),
  y: z.number().optional().describe('Y coordinate on canvas: for a rigged character, where its feet stand'),
  scale: z.number().optional().describe('Scale multiplier (default: 1)'),
  preset: z.string().optional().describe('Character preset/concept name (e.g. pp:Pigeon, pp:Character, person, robot). A concept the design graph draws is placed as that concept; otherwise a rigged character whose base fits (person, robot, cat, bird, blob), or a refusal naming them'),
  concept: z.string().optional().describe('Alias for preset'),
  base: z.string().optional().describe('Base rig name for original character (person, robot, cat, bird, blob)'),
  variant: z.record(z.string(), z.unknown()).optional().describe('Variant parameters'),
  bundle: z.record(z.string(), z.unknown()).optional().describe('Layered character bundle manifest'),
}).passthrough();
export type CreateCharacterInput = z.infer<typeof CreateCharacterInputSchema>;

export const CharacterActionInputSchema = z.object({
  characterId: z.string().optional().describe('Character identifier'),
  itemId: z.string().optional().describe('Item identifier (alias for characterId)'),
  action: z.string().default('walk').describe('wave, nod, idle, dance, jump, walk or run. One at a time: a new one ends the one before'),
  speed: z.number().optional().describe('walk and run: pixels a second across the page. Without speed and direction they are on the spot'),
  direction: z.number().optional().describe('walk and run: 1 to the right, -1 to the left'),
  duration: z.number().optional().describe('Seconds it goes on for, from the start of the scene; without it, over and over'),
}).passthrough();
export type CharacterActionInput = z.infer<typeof CharacterActionInputSchema>;

export const CharacterPoseInputSchema = z.object({
  characterId: z.string().optional().describe('Character identifier'),
  itemId: z.string().optional().describe('Item identifier (alias for characterId)'),
  expression: z.string().default('smile').describe('Facial expression: blink, frown, smile, surprise, talk, wink'),
  duration: z.number().nullable().optional().describe('Duration in seconds'),
  interval: z.number().nullable().optional().describe('Repeat interval in seconds'),
}).passthrough();
export type CharacterPoseInput = z.infer<typeof CharacterPoseInputSchema>;

// Motion Capture (BVH)
//
// FxTool exposes two distinct operations and the difference is the whole point:
//   importBVH   builds a NEW skeleton shaped like the capture file
//   retargetBVH drives an EXISTING rig — proportions stay yours, only MOTION comes from the clip
// Angles transfer as bind-pose deltas (target.rest + (source(t) - source(rest))), so a T-posed CMU
// rest is not slammed onto a rig with a relaxed stance. Bone matching carries the BVH child-joint
// shift ("LeftLeg" is the thigh); anything unmatched is REPORTED, never silently half-driven.
export const ImportMotionCaptureInputSchema = z.object({
  bvh: z.string().describe('BVH clip text (CMU / Mixamo export). Required.'),
  mode: z.enum(['import', 'retarget']).optional().default('import')
    .describe("'import' builds a new skeleton from the file; 'retarget' drives an existing rig named by skeletonId — use retarget when the character already exists, so its proportions are preserved and only the motion is taken from the capture."),
  skeletonId: z.string().optional()
    .describe("Rig to drive. REQUIRED when mode='retarget'; ignored for 'import'."),
  fps: z.number().optional().describe('Pose sampling rate. CMU records at 120fps and nobody wants 120 poses a second; 0 keeps every frame. Default 15.'),
  height: z.number().optional().describe('Skeleton height on the canvas in px (import mode). Default 320.'),
  position: z.object({ x: z.number(), y: z.number() }).optional()
    .describe('Where the ROOT joint stands (import mode). Defaults to canvas centre, 70% down.'),
  name: z.string().optional().describe('Name for the created skeleton (import mode).'),
  boneMap: z.record(z.string(), z.string()).optional()
    .describe('BVH edge name → this rig\'s bone name. Overrides the alias table when a clip uses non-standard joint names; check unmatchedSource/unmatchedTarget in the result to see what needs mapping.'),
});

// Execute Generator
//
// Region: when set, the generator draws into a clipped
// sub-group translated to (x,y) sized (width × height). Region runs imply
// preserve (won't wipe the canvas). An instance is generator + box, or an
// explicit region.id: the same box or id replaces, another
// box adds an instance. Invalid/zero-size
// regions fall back to full-canvas FxTool-side.
//
// Shape: the clip may be a rounded rect, ellipse, circle,
// polygon, star, or an existing path's own geometry ({itemId}, whose bounds
// are the box when none is given).
export const GENERATOR_REGION_SHAPES = ['rect', 'roundedRect', 'ellipse', 'circle', 'polygon', 'star'] as const;
export const GeneratorRegionSchema = z.object({
  x: z.number().optional().describe('Region top-left X in canvas coords'),
  y: z.number().optional().describe('Region top-left Y in canvas coords'),
  width: z.number().positive().optional().describe('Region width in pixels'),
  height: z.number().positive().optional().describe('Region height in pixels'),
  shape: z.union([z.enum(GENERATOR_REGION_SHAPES), z.object({ itemId: z.string().min(1) })]).optional()
    .describe("Clip shape: 'rect' (default), 'roundedRect' (+radius), 'ellipse', 'circle', 'polygon' (+sides), 'star' (+points, innerRatio), or {itemId} — clip to that path's geometry (the box defaults to its bounds)."),
  radius: z.number().min(0).optional().describe("roundedRect corner radius (default 20% of the shorter side)."),
  sides: z.number().int().min(3).max(64).optional().describe('polygon sides (default 6).'),
  points: z.number().int().min(3).max(64).optional().describe('star points (default 5).'),
  innerRatio: z.number().min(0.05).max(0.95).optional().describe('star inner radius as a fraction of the outer (default 0.5).'),
  id: z.string().trim().min(1).max(64).optional().describe('Names this region instance. Without it an instance is the generator plus its box: the same box replaces, a different box adds another. With it, re-running under the same id replaces that instance wherever its box now is.'),
}).superRefine((r, ctx) => {
  const box = [r.x, r.y, r.width, r.height].filter((v) => v !== undefined).length;
  const fromItem = typeof r.shape === 'object';
  if (box !== 4 && !(fromItem && box === 0)) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, message: fromItem
      ? 'give all of x, y, width, height, or none of them (the region is then the item\'s bounds).'
      : 'a region needs x, y, width and height — unless shape is {itemId}, which takes the item\'s bounds.' });
  }
  const own: Record<string, string> = { radius: 'roundedRect', sides: 'polygon', points: 'star', innerRatio: 'star' };
  for (const [k, shape] of Object.entries(own)) {
    if ((r as Record<string, unknown>)[k] !== undefined && r.shape !== shape) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: [k], message: `${k} applies to shape '${shape}' only.` });
    }
  }
}).describe('Optional sub-region the generator draws into, clipped to a shape.');

export type GeneratorRegion = z.infer<typeof GeneratorRegionSchema>;

export const ExecuteGeneratorInputSchema = z.object({
  generatorName: GeneratorNameSchema,
  params: z.record(z.string(), z.unknown()).optional().default({}),
  region: GeneratorRegionSchema.optional(),
});

// Apply Effect
export const ApplyEffectInputSchema = z.object({
  itemId: z.string().describe('Registry ID of the item'),
  effectType: EffectTypeSchema,
  params: z.record(z.string(), z.unknown()).optional().default({}),
});

// Get Items
export const GetItemsInputSchema = z.object({
  filter: z.object({
    type: z.enum([...ItemTypeSchema.options, 'image', 'group']).optional().describe('Filter by item type'),
    source: z.enum(['user', 'generator', 'import']).optional(),
    hasAnimation: z.boolean().optional(),
    hasRelation: z.boolean().optional(),
  }).optional(),
  graph: z.boolean().optional().describe('true: the scene as a graph in this one call. Each item adds keyframes (its track: time, easing, properties), animation (a loop animation and its settings) and edges (its relations, each with type, to and params) in place of the relation-type names; the reply adds patterns (the declared patterns) and graph (counts).'),
});

// Design proof: a proof is checked by the handler (checkDesignProof), which names every problem; the schema only
// fixes the envelope.
export const DesignProofInputSchema = z.object({
  action: z.enum(['schema', 'validate', 'record', 'list']),
  proof: z.record(z.string(), z.unknown()).optional().describe('validate, record: the pp:DesignProof node (JSON-LD). schema gives its fields.'),
  filter: z.object({
    verdict: z.string().optional(),
    route: z.string().optional(),
    exercises: z.string().optional().describe('a tool name or a "tool:<name>" reference'),
    subject: z.string().optional().describe('text the subject contains'),
    current: z.boolean().optional().describe('true: leave out proofs another proof supersedes'),
  }).optional().describe('list: which proofs'),
});

// Play Timeline
export const PlayTimelineInputSchema = z.object({
  action: z.enum([
    'play', 'pause', 'stop', 'seek',
    // pp:TimeScale — the rate the scene clock runs at.
    'set_time_scale', 'get_time_scale',
    // pp:InputDrivenPlayback — progress driven by an input instead of a clock.
    'get_progress', 'set_progress', 'bind_scroll', 'unbind_scroll', 'list_scrub_anchors',
  ]),
  duration: z.number().optional().describe('Duration for play action'),
  loop: z.boolean().optional(),
  time: z.number().optional().describe('Time to seek to'),
  deterministic: z
    .boolean()
    .optional()
    .describe('For seek: not needed any more, every seek shows the full scene at the exact time.'),
  // Deliberately unclamped: 0 freezes the clock without stopping playback, and a
  // negative rate runs the scene backwards. Both are things the engine supports
  // and a min(0) would quietly forbid.
  rate: z.number().optional()
    .describe('set_time_scale: 1 is real time, 0.5 half speed, 0 freezes without stopping, negative runs backwards. Export is unaffected — a scene watched at 0.5x still exports its real duration.'),
  progress: z.number().min(0).max(1).optional()
    .describe('set_progress: how far through the timeline, 0..1 — the unit a scrubber or a progress bar actually has.'),
  scroll: z.object({
    elementId: z.string().optional().describe('DOM id of the element to track (defaults to the canvas)'),
    start: z.string().optional().describe("Anchor where the range begins, e.g. 'top bottom' (the moment the element appears). See list_scrub_anchors."),
    end: z.string().optional().describe("Anchor where the range ends, e.g. 'bottom top' (the moment it is gone)."),
    scrub: z.number().min(0).optional()
      .describe('Seconds of smoothing — the played position chases the scroll instead of snapping to it (default 0.3). 0 snaps.'),
    range: z.array(z.number()).length(2).optional()
      .describe('[from, to] in seconds — drive only a sub-range of the timeline instead of the whole thing.'),
  }).optional().describe('bind_scroll options'),
});

// Canvas Control
export const SetBackgroundColorInputSchema = z.object({
  color: SolidColorSchema.describe('Background color to set (solid colors only)'),
});

export const SetCanvasSizeInputSchema = z.object({
  // 16384: the engine's own safe dimension for Chrome / Firefox
  // (ExportEngine.CANVAS_LIMITS; its hard limit is 32767 per side and 2^28
  // pixels), and what DOOH / projection canvases need (8220 and 12000 px wide
  // render fine; 8192 is only Safari's safe size). Above 8192 the result warns
  // that Safari / iOS may not manage it.
  // The refusal NAMES the route: a bare "too small" would leave a caller with
  // a 728x90 banner no way forward.
  width: z.number().min(100, "a canvas side under 100 px is not supported. For small assets (a 728x90 or 320x50 banner, a 28 px emote) design at 2-4x — e.g. 1456x180 — and export with agent_export region {x:0, y:0, width, height, outputWidth:728, outputHeight:90}. For VIDEO at a small size, design at 2x and export with agent_export scale: 0.5.").max(16384).optional().describe('Canvas width (100-16384; above 8192 Safari / iOS may fail)'),
  height: z.number().min(100, "a canvas side under 100 px is not supported. For small assets (a 728x90 or 320x50 banner, a 28 px emote) design at 2-4x — e.g. 1456x180 — and export with agent_export region {x:0, y:0, width, height, outputWidth:728, outputHeight:90}. For VIDEO at a small size, design at 2x and export with agent_export scale: 0.5.").max(16384).optional().describe('Canvas height (100-16384; above 8192 Safari / iOS may fail)'),
  preset: z.string().optional().describe('A named size instead of width/height (or "custom" when passing explicit width and height); an unknown name is refused with the known ones listed.'),
}).refine((v) => {
  const isCustom = typeof v.preset === 'string' && v.preset.trim().toLowerCase() === 'custom';
  if (isCustom) return v.width !== undefined && v.height !== undefined;
  return !!v.preset || (v.width !== undefined && v.height !== undefined);
}, {
  // {preset} alone is enough; only "custom" needs width and height.
  message: 'pass width and height (required for preset "custom"), or a named preset', path: ['width'],
});

// Export
export const ExportSVGInputSchema = z.object({
  animated: z.boolean().optional().default(true).describe('Include animations'),
});

export const ExportTrainingDataInputSchema = z.object({
  allowStaleBuild: allowStaleBuildField,
  format: z.enum(['json', 'jsonl']).optional().default('json'),
  includeMetadata: z.boolean().optional().default(true),
});

// =============================================================================
// BATCH OPERATION SCHEMAS
// =============================================================================

// Single item specification for batch create
export const BatchCreateItemSchema = z.object({
  type: ItemTypeSchema.describe('Type of item to create'),
  params: z.record(z.string(), z.unknown()).describe('Item-specific parameters (position, properties, etc.)'),
}).superRefine((v, ctx) => {
  const nested = v.params.properties && typeof v.params.properties === 'object' ? v.params.properties as Record<string, unknown> : {};
  for (const m of geometryProblems({ ...v.params, ...nested }, v.type)) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['params'], message: m });
});

export type BatchCreateItem = z.infer<typeof BatchCreateItemSchema>;

// Batch Create Input
export const BatchCreateInputSchema = z.object({
  items: z.array(BatchCreateItemSchema).min(1).describe('Array of items to create'),
});

export type BatchCreateInput = z.infer<typeof BatchCreateInputSchema>;

// Single modification specification for batch modify
export const BatchModifyItemSchema = z.object({
  itemId: z.string().describe('Registry ID of the item to modify'),
  params: z.record(z.string(), z.unknown()).describe('Properties to update on this item'),
}).superRefine((v, ctx) => {
  for (const m of geometryProblems(v.params, undefined, { isModify: true, strictContent: true })) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['params'], message: m });
});

export type BatchModifyItem = z.infer<typeof BatchModifyItemSchema>;

// Batch Modify Input
export const BatchModifyInputSchema = z.object({
  modifications: z.array(BatchModifyItemSchema).min(1).describe('Array of modifications to apply'),
});

export type BatchModifyInput = z.infer<typeof BatchModifyInputSchema>;

// Create Grid Input - convenience method for creating grids
export const CreateGridInputSchema = z.object({
  cols: z.number().optional().default(10).describe('Number of columns'),
  rows: z.number().optional().default(10).describe('Number of rows'),
  strokeColor: z.string().optional().default('#888888').describe('Line color'),
  strokeWidth: z.number().optional().default(1).describe('Line thickness'),
  animated: z.boolean().optional().default(false).describe('Enable wave animation'),
  waveSpeed: z.number().optional().default(2).describe('Animation speed'),
  waveAmplitude: z.number().optional().default(2).describe('Wave intensity in pixels'),
});

export type CreateGridInput = z.infer<typeof CreateGridInputSchema>;

// =============================================================================
// TOOL OUTPUT TYPES
// =============================================================================

export interface ToolResult<T = unknown> {
  success: boolean;
  data?: T;
  error?: {
    code: string;
    message: string;
    details?: unknown;
  };
}

export interface CreateItemResult {
  itemId: string;
  type: ItemType;
  position: { x: number; y: number };
}

export interface QueryItemsResult {
  items: Array<{
    id: string;
    type: ItemType;
    position?: { x: number; y: number };
    hasAnimation: boolean;
    relations: RelationType[];
  }>;
  count: number;
}

export interface ExportTrainingDataResult {
  trainingData: Array<{
    instruction: string;
    code: string;
    relation: string;
    params: Record<string, unknown>;
  }>;
  count: number;
}

// =============================================================================
// PERFORMANCE METRICS SCHEMAS
// =============================================================================

export const GetPerformanceMetricsInputSchema = z.object({
  toolName: z.string().optional().describe('Filter by tool name'),
  phase: z.enum(['validation', 'code_generation', 'browser_execution', 'screenshot', 'total', 'response_size']).optional().describe('Filter by execution phase'),
  since: z.number().optional().describe('Unix timestamp - metrics since this time'),
  limit: z.number().min(1).max(10000).optional().describe('Maximum number of results'),
  format: z.enum(['summary', 'detailed', 'csv']).optional().describe('Export format'),
});

export type GetPerformanceMetricsInput = z.infer<typeof GetPerformanceMetricsInputSchema>;

// =============================================================================
// DIAGNOSTIC REPORT SCHEMA
// =============================================================================

export const DiagnosticReportInputSchema = z.object({
  includeMetrics: z.boolean().optional().describe('Include performance metrics (default: true)'),
  includeCanvas: z.boolean().optional().describe('Include canvas state snapshot (default: true)'),
  metricsLimit: z.number().min(1).max(1000).optional().describe('Max metrics entries to include (default: 100)'),
});

export type DiagnosticReportInput = z.infer<typeof DiagnosticReportInputSchema>;

// =============================================================================
// AUTHENTICATED CLOUD BUG REPORT SCHEMA
// =============================================================================

export const ReportBugInputSchema = z.object({
  summary: z.string().min(5).max(500).describe('Short, specific summary of the bug or regression.'),
  category: z.enum(['animation', 'effects', 'export', 'text', 'rigging', 'audio', 'ui', 'api', 'other']).optional().describe('Problem area (default: other).'),
  severity: z.enum(['low', 'medium', 'high', 'blocker']).optional().describe('Impact level (default: medium).'),
  expected: z.string().max(4000).optional().describe('What you expected to happen.'),
  actual: z.string().max(4000).optional().describe('What actually happened (errors, measurements, frame diffs).'),
  reproCode: z.string().max(12000).optional().describe('Minimal reproducible steps or script (optional).'),
  toolName: z.string().max(120).optional().describe('MCP tool name where the issue occurred, if applicable.'),
  includeDiagnostics: z.boolean().optional().describe('Attach bounded live canvas/browser diagnostics (<= 8 KB) if a session is connected (default: false).'),
});

export type ReportBugInput = z.infer<typeof ReportBugInputSchema>;

// =============================================================================
// TOOL GUIDE SCHEMA
// =============================================================================

export const ToolGuideInputSchema = z.object({
  tool: z.string().optional().describe('Tool name to get detailed description for'),
  category: z.string().optional().describe('Category/tag name to list all tools with descriptions'),
});

export type ToolGuideInput = z.infer<typeof ToolGuideInputSchema>;

// =============================================================================
// SET TOOLKIT SCHEMA
// =============================================================================

export const SetToolkitInputSchema = z.object({
  toolkit: z.enum(['core', 'full', 'agent', 'diagram', 'map', 'font', 'minimal', 'lane', 'edit', 'starter', 'draw']).optional().describe('Toolkit profile to switch to'),
  verbosity: z.enum(['verbose', 'compact', 'minimal']).optional().describe('Verbosity level to switch to'),
  load: z.array(z.string()).optional().describe('Everyday words (sound, chart, 3d), tool groups or tool names to add to the list for this session'),
});

export type SetToolkitInput = z.infer<typeof SetToolkitInputSchema>;

// =============================================================================
// ASSET SCHEMAS
// =============================================================================

export const SearchAssetsInputSchema = z.object({
  query: z.string().describe('Search term (e.g., "rocket", "heart", "user icon")'),
  repository: z.enum(['all', 'iconify', 'fontawesome']).optional().describe('Which repository to search (default: all)'),
  limit: z.number().min(1).max(50).optional().describe('Max results to return (default: 10)'),
  includeSvgContent: z.boolean().optional().describe('Include actual SVG content for each result (default: false). When true, fetches and returns the SVG string for each asset, enabling AI to display or describe the icons.'),
});

export type SearchAssetsInput = z.infer<typeof SearchAssetsInputSchema>;

export const ImportAssetInputSchema = z.object({
  assetId: z.string().optional().describe('Asset ID from search results (e.g., "iconify_mdi_rocket")'),
  url: z.string().optional().describe('Direct URL to SVG (alternative to assetId)'),
  position: z.object({
    x: z.number(),
    y: z.number(),
  }).optional().describe('Position on canvas'),
  scale: z.number().optional().describe('Scale factor (default: 1.0)'),
  color: z.string().optional().describe('Override color for monochrome icons'),
});

export type ImportAssetInput = z.infer<typeof ImportAssetInputSchema>;

// =============================================================================
// P5.JS COMPATIBILITY
// =============================================================================

export const P5DrawInputSchema = z.object({
  code: z.string().describe('p5.js-style drawing code to execute'),
});

export type P5DrawInput = z.infer<typeof P5DrawInputSchema>;

// =============================================================================
// COMPOSITE SCENE SCHEMA
// =============================================================================

/**
 * Composite scene creation - create multiple items, relations, and animations
 * in a single operation. This is the most efficient way to create complex scenes.
 */
export const SceneItemSchema = z.object({
  /** Temporary ID for referencing in relations (e.g., "sun", "earth") */
  name: z.string().describe('Reference name for this item (used in relations)'),
  /** Item type to create */
  // The canonical list, not a subset. This declared ten types while the tool
  // hand-built four and turned the other six into a 30px circle; now that it
  // routes through app.create, every type the engine has works here.
  itemType: ItemTypeSchema,
  /** Position on canvas */
  position: PositionSchema.optional(),
  /** Item-specific properties */
  properties: colorCheckedProps().optional().describe('Type-specific properties (color, radius, content, etc.)'),
});

export const SceneRelationSchema = z.object({
  /** Reference name of the source item */
  source: z.string().describe('Name of the item that will be animated'),
  /** Reference name of the target item */
  target: z.string().describe('Name of the item to relate to'),
  /** Type of relation */
  // THE DOCS LISTED ~90 AND THIS ACCEPTED 8. A caller following the relation
  // catalogue — grows_from, say — was rejected by validation before the call
  // was made, with nothing to suggest the tool simply carried a smaller list
  // than the documentation it shares. The catalogue is the contract.
  type: RelationTypeSchema,
  /** Relation-specific parameters */
  params: z.record(z.string(), z.unknown()).optional().describe('Relation parameters (radius, speed, distance, etc.)'),
});

export const SceneAnimationSchema = z.object({
  /** Reference name of the item to animate */
  target: z.string().describe('Name of the item to animate'),
  /** Type of animation */
  type: z.enum(['bounce', 'breathe', 'fade', 'glow', 'jelly', 'path', 'pulse', 'rotate', 'scrollDown', 'scrollLeft', 'scrollRight', 'scrollUp', 'shake', 'slideLeftRight', 'slideUpDown', 'swing', 'typewriter', 'wobble']),

  /** Animation speed (default: 1.0) */
  speed: z.number().optional(),
  startTime: z.number().min(0).optional().describe('Seconds before this animation begins. These are ambient LOOPS, so this staggers when each one starts rather than scheduling a one-shot — which is what makes a scene read as choreographed instead of everything moving at once from frame zero.'),
  /** Animation parameters */
  params: z.record(z.string(), z.unknown()).optional().describe('Animation-specific parameters'),
});

export const CreateSceneInputSchema = z.object({
  /** Optional scene name */
  name: z.string().optional().describe('Optional scene name'),
  /** Optional canvas width (100-16384) */
  width: z.number().min(100).max(16384).optional().describe('Optional canvas width in pixels (100-16384)'),
  /** Optional canvas height (100-16384) */
  height: z.number().min(100).max(16384).optional().describe('Optional canvas height in pixels (100-16384)'),
  /** Optional canvas preset name */
  canvasPreset: z.string().optional().describe('Optional canvas size preset'),
  /** Items to create in the scene */
  items: z.array(SceneItemSchema).optional().default([]).describe('Array of items to create'),
  /** Relations between items */
  relations: z.array(SceneRelationSchema).optional().describe('Array of relations to establish'),
  /** Animations to apply */
  animations: z.array(SceneAnimationSchema).optional().describe('Array of animations to apply'),
  /** Background color (hex, rgb, or named) */
  backgroundColor: SolidColorSchema.optional().describe('Background color for the scene'),
  /** Background generator to use */
  backgroundGenerator: z.string().optional().describe('Name of generator to use for background'),
  /** Whether to clear canvas first (default: true) */
  clearFirst: z.boolean().optional().describe('Clear canvas before creating scene (default: true)'),
});

export type SceneItem = z.infer<typeof SceneItemSchema>;
export type SceneRelation = z.infer<typeof SceneRelationSchema>;
export type SceneAnimation = z.infer<typeof SceneAnimationSchema>;
export type CreateSceneInput = z.infer<typeof CreateSceneInputSchema>;

// =============================================================================
// DIAGRAM SCHEMAS
// =============================================================================

/**
 * Diagram shape types - available shapes for flowcharts, UML, network diagrams
 */
export const DiagramShapeTypeSchema = z.enum(ENGINE_SHAPES.map((x) => x.id) as [string, ...string[]]).describe('Type of diagram shape');

export type DiagramShapeType = z.infer<typeof DiagramShapeTypeSchema>;

/**
 * Connector routing styles
 */
export const ConnectorRoutingSchema = z.enum([
  'direct',
  'orthogonal',
  'curved',
]).describe('Connector path routing style');

export type ConnectorRouting = z.infer<typeof ConnectorRoutingSchema>;

/**
 * Connector line styles
 */
export const ConnectorLineStyleSchema = z.enum([
  'solid',
  'dashed',
  'dotted',
]).describe('Connector line style');

export type ConnectorLineStyle = z.infer<typeof ConnectorLineStyleSchema>;

/**
 * Arrow head styles
 */
export const ArrowHeadStyleSchema = z.enum([
  'classic',
  'stealth',
  'sharp',
  'open',
  'diamond',
  'circle',
  'none',
]).describe('Arrowhead style');

export type ArrowHeadStyle = z.infer<typeof ArrowHeadStyleSchema>;

/**
 * Port positions on items
 */
export const PortPositionSchema = z.enum([
  'top',
  'bottom',
  'left',
  'right',
  'top-left',
  'top-right',
  'bottom-left',
  'bottom-right',
  'center',
  'start',
  'end',
]).describe('Port position on item');

export type PortPosition = z.infer<typeof PortPositionSchema>;

/** A port to connect to: a position, or one of the ports add_ports sets along a path (path_0, path_1, ...). */
export const PortNameSchema = z.union([PortPositionSchema, z.string().regex(/^path_\d+$/, 'top, bottom, left, right, a corner such as top-left, center, start, end, or path_0, path_1, ...')]);

/**
 * Port types for connection direction control
 */
export const PortTypeSchema = z.enum([
  'input',
  'output',
  'both',
]).describe('Port connection type');

export type PortType = z.infer<typeof PortTypeSchema>;

/**
 * Layout types for auto-layout
 */
export const LayoutTypeSchema = z.enum([
  'hierarchical',
  'force-directed',
  'tree',
  'radial',
  'grid',
]).describe('Layout algorithm type');

export type LayoutType = z.infer<typeof LayoutTypeSchema>;

/**
 * Layout direction for hierarchical/tree layouts
 */
export const LayoutDirectionSchema = z.enum([
  'TB',
  'BT',
  'LR',
  'RL',
]).describe('Layout direction: TB=Top-Bottom, BT=Bottom-Top, LR=Left-Right, RL=Right-Left');

export type LayoutDirection = z.infer<typeof LayoutDirectionSchema>;

/**
 * Diagram mode actions
 */
export const DiagramModeActionSchema = z.enum([
  'activate',
  'deactivate',
  'toggle',
  'setMode',
]).describe('Diagram mode action');

export type DiagramModeAction = z.infer<typeof DiagramModeActionSchema>;

/**
 * Diagram tool modes
 */
export const DiagramToolModeSchema = z.enum([
  'select',
  'connect',
  'shape',
  'pan',
]).describe('Diagram tool mode');

export type DiagramToolMode = z.infer<typeof DiagramToolModeSchema>;

// =============================================================================
// DIAGRAM TOOL INPUT SCHEMAS
// =============================================================================

/**
 * Create Diagram Shape input
 */
export const CreateDiagramShapeInputSchema = z.object({
  shapeType: DiagramShapeTypeSchema,
  name: z.string().optional().describe('Name of the shape: every later call takes it in place of the id'),
  position: PositionSchema.optional().default(MIDDLE),
  width: z.number().optional().describe('Shape width in pixels'),
  height: z.number().optional().describe('Shape height in pixels'),
  label: z.string().optional().describe('Text label inside the shape'),
  style: z.object({
    fillColor: z.string().optional().describe('Fill color'),
    strokeColor: z.string().optional().describe('Stroke color'),
    strokeWidth: z.number().optional().describe('Stroke width'),
  }).optional(),
});

export type CreateDiagramShapeInput = z.infer<typeof CreateDiagramShapeInputSchema>;

/**
 * Connect items input
 */
// strokeColor / strokeWidth are what a model guesses (Paper's names); without
// the mapping they would be stripped and the connector drawn in the default colour.
export const ConnectInputSchema = z.preprocess((v) => {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return v;
  const o = { ...(v as Record<string, unknown>) };
  if (o.lineColor === undefined && o.strokeColor !== undefined) { o.lineColor = o.strokeColor; delete o.strokeColor; }
  if (o.lineWidth === undefined && o.strokeWidth !== undefined) { o.lineWidth = o.strokeWidth; delete o.strokeWidth; }
  return o;
}, z.object({
  id: z.string().optional().describe('Requested connector id. The studio may not honour it (the result says idHonoured): always use the connectorId the result returns for update/remove.'),
  sourceItemId: z.string().describe('Registry ID of source item'),
  targetItemId: z.string().describe('Registry ID of target item'),
  routing: ConnectorRoutingSchema.optional().default('orthogonal'),
  lineColor: z.string().optional().describe('Connector line color'),
  lineWidth: z.number().optional().describe('Line width in pixels'),
  lineStyle: ConnectorLineStyleSchema.optional().default('solid'),
  headStyle: ArrowHeadStyleSchema.optional().default('classic'),
  tailStyle: ArrowHeadStyleSchema.optional().default('none'),
  label: z.string().optional().describe('Label text on connector'),
  curvature: z.number().min(0.1).max(1.0).optional().default(0.5).describe('Curve intensity for curved routing'),
  flow: z.boolean().optional().describe('The line runs as moving dashes toward the target'),
  boltEnabled: z.boolean().optional().describe('Older name of flow'),
  boltColor: z.string().optional().describe('Draws nothing; named in the reply'),
}));

export type ConnectInput = z.infer<typeof ConnectInputSchema>;

/**
 * Connect specific ports input
 */
export const ConnectPortsInputSchema = z.object({
  id: z.string().optional().describe('Requested connector id. The studio may not honour it (the result says idHonoured): always use the connectorId the result returns for update/remove.'),
  sourceItemId: z.string().describe('Registry ID of source item'),
  sourcePort: PortNameSchema.describe('Port position on source'),
  targetItemId: z.string().describe('Registry ID of target item'),
  targetPort: PortNameSchema.describe('Port position on target'),
  config: z.object({
    routing: ConnectorRoutingSchema.optional(),
    lineColor: z.string().optional(),
    lineWidth: z.number().optional(),
    lineStyle: ConnectorLineStyleSchema.optional(),
    headStyle: ArrowHeadStyleSchema.optional(),
    tailStyle: ArrowHeadStyleSchema.optional(),
    label: z.string().optional(),
    curvature: z.number().min(0.1).max(1.0).optional(),
    flow: z.boolean().optional(),
    boltEnabled: z.boolean().optional(),
    boltColor: z.string().optional(),
  }).optional(),
});

export type ConnectPortsInput = z.infer<typeof ConnectPortsInputSchema>;

/**
 * Port configuration for custom ports
 */
export const PortConfigSchema = z.object({
  position: PortPositionSchema,
  type: PortTypeSchema.optional().default('both'),
});

export type PortConfig = z.infer<typeof PortConfigSchema>;

/**
 * Add ports input
 */
export const AddPortsInputSchema = z.object({
  itemId: z.string().describe('Registry ID of the item'),
  portType: z.enum(['standard', 'line', 'path', 'custom']).optional().default('standard'),
  ports: z.array(PortConfigSchema).optional().describe('Custom port definitions'),
  count: z.number().optional().describe('Number of ports for path type'),
});

export type AddPortsInput = z.infer<typeof AddPortsInputSchema>;

/**
 * Auto layout input
 */
export const AutoLayoutInputSchema = z.object({
  layoutType: LayoutTypeSchema,
  itemIds: z.array(z.string()).optional().describe('Items to include (default: all items with ports)'),
  options: z.object({
    direction: LayoutDirectionSchema.optional().default('TB'),
    levelSpacing: z.number().optional(),
    nodeSpacing: z.number().optional(),
    iterations: z.number().optional().default(100),
    attraction: z.number().optional().default(0.01),
    repulsion: z.number().optional().default(1000),
    columns: z.number().optional(),
    cellWidth: z.number().optional().default(150),
    cellHeight: z.number().optional().default(100),
    centerX: z.number().optional(),
    centerY: z.number().optional(),
    startRadius: z.number().optional(),
    radiusStep: z.number().optional(),
    animate: z.boolean().optional().default(true),
    animationDuration: z.number().optional().default(300),
  }).optional(),
});

export type AutoLayoutInput = z.infer<typeof AutoLayoutInputSchema>;

/**
 * Get diagram shapes input
 */
export const GetDiagramShapesInputSchema = z.object({
  category: z.enum(['flowchart', 'uml', 'network', 'basic', 'comment']).optional().describe('Filter by category'),
});

export type GetDiagramShapesInput = z.infer<typeof GetDiagramShapesInputSchema>;

/**
 * Update connector input
 */
// Paper.js's own names are what a model guesses for a connector's style, and
// an unknown key would be STRIPPED, so {strokeColor} would change nothing and
// report success. The Paper names are mapped; anything else is refused
// with the keys that work.
const CONNECTOR_STYLE_ALIASES: Record<string, string> = { strokeColor: 'lineColor', color: 'lineColor', strokeWidth: 'lineWidth', width: 'lineWidth' };
const CONNECTOR_STYLE_KEYS = ['lineColor', 'lineWidth', 'headStyle', 'tailStyle', 'routing', 'lineStyle', 'flow'];
export const UpdateConnectorInputSchema = z.object({
  connectorId: z.string().describe('Connector ID to update'),
  style: z.preprocess((v) => {
    if (!v || typeof v !== 'object' || Array.isArray(v)) return v;
    const out: Record<string, unknown> = {};
    for (const [k, val] of Object.entries(v as Record<string, unknown>)) {
      if (k === 'dashArray') { out.lineStyle = Array.isArray(val) && val.length ? 'dashed' : 'solid'; continue; }
      out[CONNECTOR_STYLE_ALIASES[k] ?? k] = val;
    }
    return out;
  }, z.object({
    lineColor: z.string().optional(),
    lineWidth: z.number().optional(),
    headStyle: ArrowHeadStyleSchema.optional(),
    tailStyle: ArrowHeadStyleSchema.optional(),
    routing: ConnectorRoutingSchema.optional(),
    lineStyle: ConnectorLineStyleSchema.optional(),
    flow: z.boolean().optional(),
  }, { error: (iss) => (iss.code === 'unrecognized_keys' ? `a connector's style takes ${CONNECTOR_STYLE_KEYS.join(', ')} (strokeColor, strokeWidth and dashArray are accepted for lineColor, lineWidth and lineStyle)` : undefined) }).strict()).optional(),
  label: z.string().optional().describe('Update connector label'),
  flow: z.boolean().optional().describe('true: the line runs as moving dashes toward the target; false: it stands still'),
  labelPosition: z.number().min(0).max(1).optional().describe('Label position along path (0-1)'),
});

export type UpdateConnectorInput = z.infer<typeof UpdateConnectorInputSchema>;

/**
 * Remove connector input
 */
export const RemoveConnectorInputSchema = z.object({
  connectorId: z.string().describe('Connector ID to remove'),
});

export type RemoveConnectorInput = z.infer<typeof RemoveConnectorInputSchema>;

/**
 * Diagram mode input
 */
export const DiagramModeInputSchema = z.object({
  action: DiagramModeActionSchema,
  mode: DiagramToolModeSchema.optional().describe('Tool mode for setMode action'),
  shapeType: DiagramShapeTypeSchema.optional().describe('Shape type for shape mode'),
});

export type DiagramModeInput = z.infer<typeof DiagramModeInputSchema>;

// =============================================================================
// ERROR CODES
// =============================================================================

export const ErrorCodes = {
  ITEM_NOT_FOUND: 'ITEM_NOT_FOUND',
  INVALID_RELATION: 'INVALID_RELATION',
  INVALID_PARAMS: 'INVALID_PARAMS',
  INVALID_INPUT: 'INVALID_INPUT',
  INVALID_PROPERTIES: 'INVALID_PROPERTIES',
  GENERATOR_NOT_FOUND: 'GENERATOR_NOT_FOUND',
  EXPORT_FAILED: 'EXPORT_FAILED',
  EXECUTION_ERROR: 'EXECUTION_ERROR',
  VALIDATION_ERROR: 'VALIDATION_ERROR',
  AGENT_JOB_ERROR: 'AGENT_JOB_ERROR',
  BATCH_EXECUTION_ERROR: 'BATCH_EXECUTION_ERROR',
  UNKNOWN_TOOL: 'UNKNOWN_TOOL',
  BROWSER_NOT_CONNECTED: 'BROWSER_NOT_CONNECTED',
  REFRESH_FAILED: 'REFRESH_FAILED',
  SCREENSHOT_FAILED: 'SCREENSHOT_FAILED',
} as const;

export type ErrorCode = (typeof ErrorCodes)[keyof typeof ErrorCodes];

// =============================================================================
// MASK TOOL SCHEMAS
// =============================================================================

export const MaskPresetSchema = z.enum([
  'wipeLeft', 'wipeRight', 'wipeUp', 'wipeDown',
  'iris', 'irisOut',
  'star', 'heart',
  'curtainHorizontal', 'curtainVertical', 'cinematic',
  'diagonalWipe',
  'revealUp', 'revealDown',
]).describe('Mask animation preset');

export type MaskPreset = z.infer<typeof MaskPresetSchema>;

export const MaskTypeSchema = z.enum([
  'rectangle', 'circle', 'ellipse', 'star', 'triangle', 'hexagon', 'heart', 'rounded',
]).describe('Mask shape type');

export type MaskType = z.infer<typeof MaskTypeSchema>;

export const MaskEasingSchema = z.enum(KEYFRAME_EASINGS, {
  error: (iss) => `${iss.input === undefined ? 'easing' : JSON.stringify(iss.input)} ${EASING_ERROR}`,
}).describe('Mask animation easing function');

export type MaskEasing = z.infer<typeof MaskEasingSchema>;

export const MaskKeyframePropertiesSchema = z.object({
  x: z.number().optional(),
  y: z.number().optional(),
  width: z.number().optional(),
  height: z.number().optional(),
  radius: z.number().optional(),
  radiusX: z.number().optional(),
  radiusY: z.number().optional(),
  scale: z.number().optional(),
  rotation: z.number().optional(),
  opacity: z.number().optional(),
}).describe('Mask keyframe properties');

export const MaskKeyframeSchema = z.object({
  time: z.number().min(0).describe("SECONDS, not a 0-1 fraction. The engine compares this against the animation's startTime, so the units are the same as startTime and duration. 0-1 can LOOK mandatory because `duration` defaults to 1, so anything past 1s does nothing until you raise it. Set duration to cover your last keyframe."),
  properties: MaskKeyframePropertiesSchema.describe('Mask properties at this keyframe'),
  easing: MaskEasingSchema.optional().describe('Easing function for this keyframe'),
}).describe('Mask animation keyframe');

export type MaskKeyframe = z.infer<typeof MaskKeyframeSchema>;

export const MaskOptionsSchema = z.object({
  startTime: z.number().optional().default(0).describe('Start time in seconds'),
  duration: z.number().optional().default(0.8).describe('Duration in seconds'),
  easing: MaskEasingSchema.optional().default('easeOut').describe('Overall easing'),
  reversed: z.boolean().optional().default(false).describe('Reverse animation (hide instead of reveal)'),
  loop: z.boolean().optional().default(false).describe('Loop the animation'),
}).describe('Mask animation options');

export const MaskShapeOptionsSchema = z.object({
  points: z.number().optional().describe('Number of points (star mask)'),
  innerRadius: z.number().optional().describe('Inner radius ratio (star mask)'),
}).describe('Mask shape-specific options');

export const ApplyAnimatedMaskInputSchema = z.object({
  itemId: z.string().describe('Registry ID of the item to mask'),
  preset: MaskPresetSchema.optional().describe('Animation preset (Mode 1 & 3)'),
  maskType: MaskTypeSchema.optional().describe('Mask shape type (Mode 2)'),
  keyframes: z.array(MaskKeyframeSchema).optional().describe('Custom keyframes (Mode 2 & 3)'),
  options: MaskOptionsSchema.optional().describe('Animation options (Mode 1)'),
  maskOptions: MaskShapeOptionsSchema.optional().describe('Mask shape options'),
}).describe('Apply animated mask input');

export type ApplyAnimatedMaskInput = z.infer<typeof ApplyAnimatedMaskInputSchema>;

export const ApplyCustomMaskInputSchema = z.object({
  itemId: z.string().describe('Registry ID of the item to mask'),
  maskType: MaskTypeSchema.describe('Mask shape type'),
  keyframes: z.array(MaskKeyframeSchema).describe('Keyframes defining the animation'),
  maskOptions: MaskShapeOptionsSchema.optional().describe('Mask shape options'),
}).describe('Apply custom mask input');

export type ApplyCustomMaskInput = z.infer<typeof ApplyCustomMaskInputSchema>;

export const RemoveMaskInputSchema = z.object({
  itemId: z.string().describe('Registry ID of the masked item'),
}).describe('Remove mask input');

export type RemoveMaskInput = z.infer<typeof RemoveMaskInputSchema>;

// =============================================================================
// AGENT FLOW MODE SCHEMAS
// =============================================================================

/**
 * Platform presets for export
 */
export const AgentPlatformSchema = z.enum([
  'instagram',
  'instagram-story',
  'tiktok',
  'youtube',
  'youtube-4k',
  '4k',
  'uhd',
  '3840x2160',
  '4k-portrait',
  'youtube-thumbnail',
  'twitter',
  'linkedin',
  'whatsapp',
  'facebook',
  'web',
  'print-a4',
  'print-letter',
  // Landscape print: the engine has a4-landscape and
  // letter-landscape at 300 dpi; these platforms give a landscape print job
  // a preset carrying the print DPI.
  'print-a4-landscape',
  'print-letter-landscape',
]).describe('Target platform for export');

export type AgentPlatform = z.infer<typeof AgentPlatformSchema>;

/**
 * Export format types
 */
const AGENT_EXPORT_FORMAT_VALUES = [
  'svg', 'png', 'gif', 'mp4', 'webm', 'pdf',
  'jpg', 'webp',
  'apng',
  'html5-ad', 'playable',
  'srt', 'vtt', 'scc',
  'sheet',
  'wav',
] as const;
export const AgentExportFormatSchema = z.enum(AGENT_EXPORT_FORMAT_VALUES, {
  error: (iss) => `${iss.input === undefined ? 'format' : JSON.stringify(iss.input)} is not a valid export format. Use one of: ${AGENT_EXPORT_FORMAT_VALUES.join(', ')}.`,
}).describe('Export file format');

export type AgentExportFormat = z.infer<typeof AgentExportFormatSchema>;

const AGENT_EXPORT_FORMAT_OR_AUTO_VALUES = [...AGENT_EXPORT_FORMAT_VALUES, 'auto'] as const;
const AgentExportFormatOrAutoSchema = z.enum(AGENT_EXPORT_FORMAT_OR_AUTO_VALUES, {
  error: (iss) => `${iss.input === undefined ? 'format' : JSON.stringify(iss.input)} is not a valid export format. Use one of: ${AGENT_EXPORT_FORMAT_OR_AUTO_VALUES.join(', ')}.`,
}).describe('Export format');

/**
 * Screenshot policy for agent jobs
 */
// 'never' is what the published JSON schema offered for releases while this
// enum rejected it, so a caller who followed the docs got a validation error.
// Accepted and read as 'none'.
export const AgentScreenshotPolicySchema = z.preprocess(
  (v) => (v === 'never' ? 'none' : v),
  z.enum(['none', 'on_error', 'on_complete', 'on_request']),
).describe('When to take screenshots during agent job');

export type AgentScreenshotPolicy = z.infer<typeof AgentScreenshotPolicySchema>;

/**
 * Start job input schema
 */
export const AgentStartJobInputSchema = z.object({
  name: z.string().optional().describe('Optional job name for tracking'),
  headless: z.boolean().optional().default(true).describe('Run browser in headless mode'),
  screenshotPolicy: AgentScreenshotPolicySchema.optional().default('on_complete'),
  canvasPreset: AgentPlatformSchema.optional().describe('Canvas size preset to apply'),
  canvasSize: z.object({
    width: z.number().positive(),
    height: z.number().positive(),
  }).optional().describe('Custom canvas dimensions'),
  backgroundColor: SolidColorSchema.optional().describe('Background color to set'),
  clearCanvas: z.boolean().optional().default(true).describe('Clear canvas when starting job'),
  includeOntology: z.boolean().optional().default(true).describe('Include canvas ontology snapshot in the result. Tiny payload when clearCanvas is true (empty canvas) — captures existing state when clearCanvas is false. Set false to skip; reset to true if rerunning against an older studio that lacks exportCanvasOntology.'),
}).describe('Options for starting an agent job');

export type AgentStartJobInput = z.infer<typeof AgentStartJobInputSchema>;

/**
 * End job input schema
 */
export const AgentEndJobInputSchema = z.object({
  takeScreenshot: z.boolean().optional().default(true).describe('Take final screenshot'),
  // The JSON schema has always published this name, and z.object() stripped it,
  // so includeScreenshot:false still took a screenshot. It wins when given —
  // see generateAgentEndJob.
  includeScreenshot: z.boolean().optional(),
  analyzeContent: z.boolean().optional().default(true).describe('Analyze content for export recommendations'),
}).describe('Options for ending an agent job');

export type AgentEndJobInput = z.infer<typeof AgentEndJobInputSchema>;

/**
 * Reset input schema
 */
export const AgentResetInputSchema = z.object({
  preserveCanvasSize: z.boolean().optional().default(true).describe('Keep current canvas dimensions'),
  preserveBackground: z.boolean().optional().default(false).describe('Keep current background color'),
  canvasPreset: AgentPlatformSchema.optional().describe('New canvas preset to apply'),
  backgroundColor: SolidColorSchema.optional().describe('New background color'),
}).describe('Options for resetting canvas between jobs');

export type AgentResetInput = z.infer<typeof AgentResetInputSchema>;

/**
 * Batch operation type
 */
export const AgentBatchOperationTypeSchema = z.enum([
  'set_canvas_size', 'set_background', 'execute_generator',
  'create', 'modify', 'delete', 'group',
  'animate', 'keyframe_animate', 'relation',
  'apply_mask', 'apply_effect', 'add_filter',
  'play_timeline',
  'ring', 'grid', 'orbit', 'link', 'stagger', 'patch', 'create_many', 'scene',
  'timeline', 'pattern',
  'import_image', 'import_svg', 'import_video', 'media',
  'rigging',
]).describe('Type of batch operation');

/**
 * Single batch operation — all fields optional, used per operation type
 */
export const AgentBatchOperationSchema = z.object({
  type: AgentBatchOperationTypeSchema,
  // Create operation fields
  itemType: z.string().optional().describe('Item type for create operations'),
  // PositionSchema, as create_item takes: {x, y} or [x, y].
  position: PositionSchema.optional().describe('Position for create operations: {x, y} or [x, y]'),
  properties: z.record(z.string(), z.unknown()).optional().describe('Properties for create/modify operations'),
  screenSpace: ScreenSpaceSchema.optional().describe('create: keep the item fixed in the frame under camera moves (HUD).'),
  stepTiming: StepTimingSchema.optional().describe("create: step this item's animation (N, {every, baseFps?} or {fps})."),
  counter: CounterSchema.optional().describe('create (text): count on the scene clock.'),
  // Modify/Animate/Delete/Keyframe/Mask/Effect target
  itemId: z.string().optional().describe('Target item ID or $N reference'),
  // Group operation fields
  itemIds: z.array(z.string()).optional().describe('Item IDs or $N references to combine for a "group" operation (the parts of a composite object).'),
  groupName: z.string().optional().describe('Optional name for the group created by a "group" operation (e.g. "car").'),
  pivot: PositionSchema.optional().describe('group: the canvas point it turns and scales about; keyed x / y then place that point. Default: the centre.'),
  // Animate operation fields
  animationType: z.string().optional().describe('Animation type for animate operations'),
  // A loop that does not exist is refused by the batch's own check, with every other one the batch names.
  animations: z.array(z.string()).min(1).optional().describe('Multiple concurrent loop animations for animate operations'),
  animationOptions: z.record(z.string(), z.unknown()).optional().describe('Animation options'),
  // Relation operation fields
  sourceId: z.string().optional().describe('Source item ID for relations; a name pattern ("dot-*") binds every item named like it, in name order, each with index and count in its params'),
  update: z.boolean().optional().describe('relation: true changes the params of the relation already bound (same sourceId, targetId, relationType) instead of binding another'),
  // null is the standalone tool's spelling of "no target" (a self-relation), so it is taken here as omitted.
  targetId: z.string().nullish().transform((v) => v ?? undefined).describe('Target item ID for relations; omit it (or null) for a self-relation'),
  relationType: z.string().optional().describe('Relation type'),
  relationOptions: z.record(z.string(), z.unknown()).optional().describe('Relation options'),
  // Set background fields
  backgroundColor: BackgroundOrGradientSchema.optional().describe('Background color or gradient shorthand for set_background'),
  color: z.string().optional().describe('Alias for backgroundColor in set_background, or color property'),
  // Execute generator fields
  generatorName: z.string().optional().describe('Generator name for execute_generator'),
  generatorParams: z.record(z.string(), z.unknown()).optional().describe('Generator parameters'),
  generatorRegion: GeneratorRegionSchema.optional().describe('Optional sub-region {x, y, width, height} for execute_generator'),
  // Set canvas size fields
  width: z.number().min(100).max(16384).optional().describe('Canvas width for set_canvas_size (100-16384)'),
  height: z.number().min(100).max(16384).optional().describe('Canvas height for set_canvas_size (100-16384)'),
  preset: z.string().optional().describe('Canvas preset for set_canvas_size (e.g. instagram, youtube)'),
  // Keyframe animate fields
  keyframes: z.array(z.union([
    z.object({
      time: z.number(),
      properties: z.record(z.string(), z.unknown()),
      easing: z.string().optional(),
      hold: z.boolean().optional(),
      interpolation: z.string().optional(),
      leadIn: z.number().optional(),
      enterDuration: z.number().optional(),
    }).passthrough(),
    z.object({
      t: z.number(),
      x: z.number(),
      y: z.number(),
      yaw: z.number().optional(),
      rotation: z.number().optional(),
      grounded: z.boolean().optional(),
      ease: z.string().optional(),
    }),
  ])).optional().describe('Keyframes for keyframe_animate [{time, properties, easing, hold?}] or rigging move_root [{t, x, y, yaw?, rotation?, grounded?, ease?}]'),
  duration: z.number().optional().describe('Duration in seconds for keyframe_animate, play_timeline, or create_many'),
  easing: z.string().optional().describe('create_many: default easing for inline motion (default "linear"). keyframe_animate: the easing of every key that names none.'),
  loop: z.boolean().optional().describe('Loop for keyframe_animate, play_timeline, or create_many'),
  append: z.boolean().optional().describe("For keyframe_animate: add these keys to the item's existing track instead of replacing it (a key at the same time merges, the new values win). Without it the op replaces the track; the op's result says which happened."),
  // Apply mask fields
  maskPreset: z.string().optional().describe('Mask preset for apply_mask (wipeLeft, wipeRight, wipeUp, wipeDown, iris, irisOut, star, heart, curtainHorizontal, curtainVertical, cinematic, diagonalWipe, revealUp, revealDown)'),
  maskType: z.string().optional().describe('Mask shape for apply_mask (rectangle, circle, ellipse, star, triangle, hexagon, heart, rounded)'),
  maskOptions: z.record(z.string(), z.unknown()).optional().describe('Mask options'),
  // Apply effect fields
  effectType: z.string().optional().describe('Effect type for apply_effect (sparkle, blast)'),
  effectParams: z.record(z.string(), z.unknown()).optional().describe('Effect parameters'),
  // Add filter fields (scene-wide or targeted to layer/itemId/itemIds/namePattern)
  filterType: z.string().optional().describe('Filter type for add_filter (blur, grayscale, dither, noise, etc.)'),
  layer: z.string().optional().describe('Target layer name/id for add_filter'),
  namePattern: z.string().optional().describe('Glob pattern matching target item names for add_filter (e.g. "p-*")'),
  // Timeline (GSAP-shaped, compiled onto keyframe tracks: src/tools/timeline.ts)
  tweens: z.array(z.record(z.string(), z.unknown())).optional().describe('timeline: [{to, vars, from, duration, at, stagger, ease, repeat, yoyo}] — GSAP tweens, compiled onto keyframe tracks'),
  defaults: z.record(z.string(), z.unknown()).optional().describe('timeline: {ease, duration} for every tween that does not give its own'),
  labels: z.record(z.string(), z.number()).optional().describe('timeline: {name: seconds}, for at: "name" or "name+=0.5"'),
  // Play timeline fields
  action: z.string().optional().describe('Action for play_timeline (play, stop, seek) or rigging (create_skeleton, add_bone, attach_item, skin_path, create_ik_chain, set_ik_target, add_pose_keyframe, apply_bone_angles, play_pose_sequence, move_root, add_secondary_motion, etc.)'),
  time: z.number().optional().describe('Seek time for play_timeline or keyframe time (s) for rigging add_pose_keyframe'),
  // Rigging operation fields
  skeletonId: z.string().optional().describe('rigging: skeleton id, name, or $sk0 batch ref'),
  rootPosition: PositionSchema.optional().describe('rigging create_skeleton: root position {x,y} or [x,y]'),
  parentBoneId: z.string().optional().describe('rigging add_bone: parent bone id or name'),
  boneId: z.string().optional().describe('rigging attach_item/detach_item: bone id or name'),
  boneIds: z.array(z.string()).optional().describe('rigging create_ik_chain/skin_path: ordered bone ids or names'),
  boneNames: z.array(z.string()).optional().describe('rigging add_secondary_motion: ordered bone names'),
  length: z.number().min(0).optional().describe('rigging add_bone: bone length px; link: px between the two centres (default: their distance as created in this batch)'),
  angle: z.number().optional().describe('rigging add_bone: relative rest angle in degrees'),
  flexibility: z.number().min(0).max(1).optional().describe('rigging add_bone: 0 rigid .. 1 flexible'),
  segments: z.union([z.number().int().min(0), z.array(z.unknown())]).optional().describe('rigging add_bone curve segments, or media speed ramp segments'),
  attachPoint: z.number().min(0).max(1).optional().describe('rigging attach_item: 0=joint .. 1=tip (default 0.5)'),
  offset: z.tuple([z.number(), z.number()]).optional().describe('rigging attach_item: local [dx, dy] offset from bone point'),
  inheritRotation: z.boolean().optional().describe('rigging attach_item: inherit bone delta rotation (default true)'),
  chainId: z.string().optional().describe('rigging set_ik_target/set_target_path: IK chain id'),
  solverType: z.enum(['fabrik', 'two_bone', 'ccd']).optional().describe('rigging create_ik_chain: IK solver'),
  iterations: z.number().int().positive().optional().describe('rigging create_ik_chain: solver iterations'),
  tolerance: z.number().positive().optional().describe('rigging create_ik_chain: solver tolerance px'),
  strength: z.number().optional().describe('rigging create_ik_chain strength 0..1, or media matte strength'),
  poleVector: PositionSchema.optional().describe('rigging create_ik_chain: pole vector hint'),
  pose: z.union([z.string(), z.record(z.string(), z.number())]).optional().describe('rigging add_pose_keyframe: saved pose id or {bone: angleDeg} map'),
  boneAngles: z.record(z.string(), z.number()).optional().describe('rigging apply_bone_angles: {bone: angleDeg} map'),
  favor: z.number().min(-1).max(1).optional().describe('rigging add_pose_keyframe: breakdown spacing bias -1..1'),
  breakdown: z.boolean().optional().describe('rigging add_pose_keyframe: mark breakdown pose'),
  curve: z.array(z.number()).optional().describe('rigging add_pose_keyframe: cubic-bezier [x1,y1,x2,y2]'),
  boneOffsets: z.record(z.string(), z.number()).optional().describe('rigging add_pose_keyframe: per-bone lag 0..0.95'),
  movingHold: z.boolean().optional().describe('rigging add_pose_keyframe: drift held pose'),
  holdDrift: z.number().optional().describe('rigging add_pose_keyframe: drift fraction'),
  waypoints: z.array(z.record(z.string(), z.unknown())).optional().describe('rigging set_target_path: waypoints'),
  targetItemId: z.string().optional().describe('rigging set_ik_target: target item id, name, or $N ref'),
  sequence: z.array(z.record(z.string(), z.unknown())).optional().describe('rigging play_pose_sequence: pose keys'),
  poseId: z.string().optional().describe('rigging load_pose: saved pose id'),
  poseIdA: z.string().optional().describe('rigging interpolate_poses: first pose id'),
  poseIdB: z.string().optional().describe('rigging interpolate_poses: second pose id'),
  t: z.number().optional().describe('rigging interpolate_poses: blend 0..1'),
  shapeKeyId: z.string().optional().describe('rigging load_shape_key: shape key id'),
  weight: z.number().optional().describe('rigging load_shape_key: blend weight 0..1'),
  style: z.record(z.string(), z.unknown()).optional().describe('rigging render_limbs: style options'),
  groundY: z.number().optional().describe('rigging set_ground_plane: floor y'),
  footBones: z.array(z.string()).optional().describe('rigging set_ground_plane: foot bone names'),
  footRadius: z.number().optional().describe('rigging set_ground_plane: foot radius px'),
  shinBoneId: z.string().optional().describe('rigging plants_on: shin/foot bone id or name'),
  endBoneId: z.string().optional().describe('rigging reaches_for: end effector bone id or name'),
  boneScales: z.record(z.string(), z.number()).optional().describe('rigging: per-bone length scales'),
  side: z.number().optional().describe('rigging add_bone: -1 left | 0 center | +1 right'),
  socketOffset: z.number().optional().describe('rigging add_bone: lateral joint offset px'),
  options: z.record(z.string(), z.unknown()).optional().describe('rigging: pass-through options'),
  // The same keyframes by column (batch-macros.ts): checked there, so a malformed one is refused by name.
  keys: z.unknown().optional().describe('keyframe_animate, ring, grid, stagger: the keyframes by column instead of keyframes: {"time":[0,1],"x":[100,400],"easing":"easeOut"}. A null means that key does not set that property. time may be {step, count, from?} for evenly spaced keys.'),
  items: z.array(z.unknown()).optional().describe('create_many: [x, y], [x, y, vx, vy] (with duration), or {x, y, vx?, vy?, keys?, …what differs from properties}'),
  // Macros (batch-macros.ts): expanded into create / keyframe_animate / relation / modify ops.
  count: z.number().int().min(1).max(200).optional().describe('ring: how many items (default 12)'),
  center: PositionSchema.optional().describe('ring: the centre (default 400, 300)'),
  radius: z.number().optional().describe('ring: the circle the items sit on; orbit: the orbit radius'),
  startAngle: z.number().optional().describe('ring: degrees of the first item, clockwise from 3 o\'clock (default -90, the top)'),
  orient: z.boolean().optional().describe('ring: turn each item to face out from the centre'),
  period: z.number().optional().describe('ring: seconds for the stagger to travel once round (stagger = period / count)'),
  stagger: z.number().optional().describe('ring, grid, stagger: seconds between one item\'s keyframes and the next'),
  rows: z.number().int().min(1).optional().describe('grid: rows'),
  cols: z.number().int().min(1).optional().describe('grid: columns'),
  origin: PositionSchema.optional().describe('grid: the first item (default 100, 100)'),
  spacing: z.union([z.number(), z.tuple([z.number(), z.number()])]).optional().describe('grid: gap between centres, or [dx, dy] (default 50)'),
  name: z.string().optional().describe('ring, grid: name prefix (items are name_0, name_1 … or name_row_col); create_many: name prefix (name-0, name-1 …, unless an item names itself); orbit: the made item\'s name; patch: the item to change'),
  from: z.string().optional().describe('link: the item the bar starts at (id, name or $N)'),
  to: z.string().optional().describe('link: the item the bar ends at'),
  thickness: z.union([z.number(), z.tuple([z.number(), z.number()])]).optional().describe('link: px, or [at from, at to] for a tapered bar (default 8)'),
  speed: z.number().optional().describe('orbit: the orbits relation\'s speed (its own units; omit for the studio default)'),
  phaseDegrees: z.number().optional().describe('orbit: starting angle in degrees'),
  // Declarative pattern op (phase_wave | stagger | ring | orbit)
  id: z.string().optional().describe('pattern: pattern identifier'),
  kind: z.enum(PATTERN_KINDS).optional().describe('pattern: phase_wave | stagger | ring | orbit'),
  members: z.lazy(() => PatternMembersSchema).optional().describe('pattern: member ids, names/glob, or tag'),
  params: z.record(z.string(), z.unknown()).optional().describe('pattern: kind-specific parameters'),
  window: z.object({
    from: z.number().optional(),
    to: z.number().optional(),
    startTime: z.number().optional(),
    endTime: z.number().optional(),
  }).nullable().optional().describe('pattern: active time window in seconds'),
  // Media batch fields (import_image, import_svg, import_video, media)
  url: z.string().optional().describe('import_image/import_svg/import_video: http(s) URL, data: URL, or local file path'),
  svgString: z.string().optional().describe('import_svg: inline SVG markup'),
  maxWidth: z.number().positive().optional().describe('import_image/import_svg: fit inside maxWidth px'),
  maxHeight: z.number().positive().optional().describe('import_image/import_svg: fit inside maxHeight px'),
  scale: z.number().positive().optional().describe('import_image/import_svg/import_video: scale factor'),
  rotation: z.number().finite().optional().describe('import_image/import_video: rotation in degrees'),
  opacity: z.number().min(0).max(1).optional().describe('import_image/import_svg/import_video: opacity (0-1)'),
  blendMode: z.string().optional().describe('import_image/import_video: blend mode'),
  mask: z.enum(['circle', 'rounded', 'hexagon', 'star']).optional().describe('import_image: optional crop mask'),
  smoothing: z.enum(['off', 'low', 'medium', 'high']).optional().describe('import_image: resampling smoothing'),
  maxEdge: z.union([z.number().positive(), z.literal('native')]).optional().describe('import_image: max edge size'),
  nativeSize: z.boolean().optional().describe('import_image: keep native pixel size'),
  imageStart: z.number().finite().optional().describe('import_image: animated GIF start offset (seconds)'),
  fit: z.enum(['contain', 'cover', 'none']).optional().describe('import_video: fit mode'),
  source: z.string().optional().describe('import_svg: source hint (e.g. figma)'),
  clipInPoint: z.number().finite().optional().describe('import_video: source trim in point (seconds)'),
  clipOutPoint: z.number().finite().optional().describe('import_video: source trim out point (seconds)'),
  inPoint: z.number().finite().optional().describe('media: clip in point (seconds)'),
  outPoint: z.number().finite().optional().describe('media: clip out point (seconds)'),
  at: z.number().finite().optional().describe('media: split time (seconds)'),
  rate: z.number().positive().optional().describe('media: playback rate'),
  muted: z.boolean().optional().describe('media: mute audio track'),
  volume: z.number().min(0).optional().describe('media: audio volume'),
  remapTrack: z.array(z.unknown()).optional().describe('media: time remap track'),
  matteItemId: z.string().optional().describe('media: matte item ID'),
  channel: z.string().optional().describe('media: matte channel'),
  invert: z.boolean().optional().describe('media: invert matte'),
  hideMatte: z.boolean().optional().describe('media: hide matte source'),
  live: z.boolean().optional().describe('media: live mode'),
  fromItemId: z.string().optional().describe('media: transition source item'),
  toItemId: z.string().optional().describe('media: transition target item'),
  transition: z.unknown().optional().describe('media: transition spec'),
  transitionType: z.string().optional().describe('media: transition type'),
  ids: z.array(z.string()).optional().describe('media: sequence item ids'),
  imageSeconds: z.number().positive().optional().describe('media: duration for still images in sequence'),
}).passthrough().describe('Single batch operation');

export type AgentBatchOperation = z.infer<typeof AgentBatchOperationSchema>;

// Group / ungroup — combine the parts of a composite object into ONE draggable entity
// (a car's body + wheels + windows), or break a group back into loose items.
export const GroupInputSchema = z.object({
  action: z.enum(['group', 'ungroup', 'break_apart']).describe('group: combine itemIds into one entity. ungroup: dissolve a group back into loose items. break_apart: split an imported SVG / group / compound-path into individually movable parts (re-grouped as one).'),
  itemIds: z.array(z.string()).optional().describe('For group: registry IDs of the items to combine.'),
  itemId: z.string().optional().describe('For break_apart: registry ID of the imported SVG / group / compound-path to decompose into parts.'),
  groupName: z.string().optional().describe('For group: optional name (e.g. "car", "robot").'),
  name: z.string().optional().describe('The same as groupName.'),
  groupId: z.string().optional().describe('For ungroup: registry ID of the group to dissolve.'),
});
export type GroupInput = z.infer<typeof GroupInputSchema>;

// Camera director — compile a high-level SHOT LIST into one camera_animates walkthrough
// (FxTool's DirectorCompiler). 'auto' derives a shot per item; 'shots' takes an explicit list.
export const CameraDirectorInputSchema = z.object({
  action: z.enum(['auto', 'shots']).describe("auto: generate a default walkthrough (one shot per item). shots: apply an explicit shot list."),
  shots: z
    .array(
      z.object({
        subjects: z.union([z.literal('everything'), z.array(z.string())]).describe("'everything', or the ids or names of the items the shot frames"),
        framing: z.union([z.enum(['tight', 'medium', 'wide']), z.number()]).optional().describe('Framing tightness, or a number: up to 1 is the share of the frame the subject fills, above 1 a zoom. Default medium. A shot never shows more than the page.'),
        hold: z.number().optional().describe('Seconds to dwell on the shot (default 1.2).'),
        moveIn: z.string().optional().describe("Move style, e.g. 'push-in' | 'pan'."),
        ease: z.enum(['smooth', 'linear', 'settle', 'snap']).optional().describe('Easing between shots (default smooth).'),
        transition: z.number().optional().describe('Seconds to travel into this shot (default 1.0).'),
      }),
    )
    .optional()
    .describe('For action "shots": ordered shot list. Each shot frames its subjects at the given tightness.'),
  order: z.enum(['reading', 'reverse', 'creation']).optional().describe('For action "auto": item visiting order (default reading).'),
  hold: z.number().optional().describe('For action "auto": per-shot dwell seconds.'),
  establishing: z.boolean().optional().describe('For action "auto": open with a wide establishing shot of everything.'),
  loop: z.boolean().optional().describe('Loop the camera walkthrough.'),
});
export type CameraDirectorInput = z.infer<typeof CameraDirectorInputSchema>;

// On-device object detection (FxTool ImageWorkflow / DETR·YOLO). Find objects in an
// imported image; optionally promote each detection to a typed, image-anchored design
// node (pp:Detected*, Wikidata-aliased) so relations can bind a shape to it.
export const DetectObjectsInputSchema = z.object({
  itemId: z.string().optional().describe('Registry ID of the image to scan (default: the most recent image on the canvas).'),
  threshold: z.number().min(0).max(1).optional().describe('Confidence threshold 0-1 (default ~0.35 for DETR, ~0.1 for open-vocabulary).'),
  asNodes: z.boolean().optional().describe('true → promote each detection to a typed, image-anchored design NODE (a relation target: pp:Detected* aliased to a Wikidata entity) instead of drawing a labeled box. Enables relational compositing (bind a shape on/around/at the object; it tracks the image).'),
  queries: z.union([z.array(z.string()), z.string()]).optional().describe('OPEN-VOCABULARY detection (OWL-ViT, zero-shot): a list (or comma-separated string) of things to find by description — e.g. ["red umbrella","traffic light"]. Finds whatever you describe instead of the fixed 80 COCO classes. Omit to use the default DETR detector. The OWL-ViT model is a large one-time on-device download.'),
});
export type DetectObjectsInput = z.infer<typeof DetectObjectsInputSchema>;

// Extract the best-matching detected region from an image as a NEW item.
export const ExtractObjectInputSchema = z.object({
  label: z.string().optional().describe('What to extract (e.g. "cat", "person"). Picks the best-matching detection; default = highest-confidence.'),
  itemId: z.string().optional().describe('Registry ID of the source image (default: most recent image).'),
  x: z.number().optional().describe('Optional hint X (canvas coords) to disambiguate which detection to extract.'),
  y: z.number().optional().describe('Optional hint Y (canvas coords).'),
  threshold: z.number().min(0).max(1).optional().describe('Confidence threshold 0-1.'),
});
export type ExtractObjectInput = z.infer<typeof ExtractObjectInputSchema>;

// Z-order / arrange — move an item up or down the stacking order.
export const ArrangeInputSchema = z.object({
  itemId: z.string().describe('Registry ID of the item to reorder.'),
  action: z.enum(['front', 'back', 'forward', 'backward']).describe('front: bring to top of the stack. back: send to bottom. forward: move up one. backward: move down one.'),
});
export type ArrangeInput = z.infer<typeof ArrangeInputSchema>;

/**
 * Batch execute input schema
 */
export const AgentBatchExecuteInputSchema = z.object({
  operations: z.array(AgentBatchOperationSchema.superRefine((op, ctx) => {
    // On set_background, color is the background colour (solid or gradient shorthand alias for backgroundColor) and must be valid.
    if (op.type === 'set_background' && typeof op.color === 'string' && !isCssColor(op.color) && !isGradientString(op.color)) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['color'], message: notAColourMessage(op.color) });
    }
    // A create/modify op's colour strings must be valid CSS colours or gradients before running so invalid winners never erase existing paint.
    if (op.type === 'create' || op.type === 'modify') {
      const BATCH_COLOR_KEYS = ['fillColor', 'color', 'fill', 'strokeColor', 'stroke', 'shadowColor'] as const;
      const o = op as Record<string, unknown>;
      for (const k of BATCH_COLOR_KEYS) {
        const pv = op.properties?.[k];
        if (typeof pv === 'string' && !isCssColor(pv) && !isGradientString(pv)) {
          const problem = gradientStringProblem(pv);
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: ['properties', k],
            message: problem ? `${k} ${JSON.stringify(pv)} was not drawn: ${problem}` : `${k} ${JSON.stringify(pv)} is not a colour, and the studio would draw it black or clear it. ${COLOR_ERROR_HINT}`,
          });
        }
        const tv = o[k];
        if (typeof tv === 'string' && !isCssColor(tv) && !isGradientString(tv)) {
          const problem = gradientStringProblem(tv);
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: [k],
            message: problem ? `${k} ${JSON.stringify(tv)} was not drawn: ${problem}` : `${k} ${JSON.stringify(tv)} is not a colour, and the studio would draw it black or clear it. ${COLOR_ERROR_HINT}`,
          });
        }
      }
    }
    // A create op's inline keyframes reach the same emitter create_item's do, so their easings are held to the same
    // schema (a name the table has, or a cubic-bezier).
    if (op.type === 'create' && Array.isArray(op.keyframes)) {
      op.keyframes.forEach((k, i) => {
        if (!('easing' in k) || k.easing === undefined) return;
        const r = KeyframeEasingSchema.safeParse(k.easing);
        if (!r.success) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['keyframes', i, 'easing'], message: r.error.issues[0]?.message ?? `easing ${KEYFRAME_EASING_ERROR}` });
      });
    }
    if (op.type === 'relation') {
      const problem = pathFollowEasingProblem(op.relationType, op.relationOptions ?? (op as Record<string, unknown>).params);
      if (problem) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['relationOptions', 'easing'], message: problem });
    }
    // Sizes: the same refusal as create_item / modify_item. A create op folds its top-level keys into its
    // properties (width / height there are set_canvas_size's, so only the other size keys are folded here).
    if (op.type === 'create' || op.type === 'modify') {
      const o = op as Record<string, unknown>;
      const top: Record<string, unknown> = {};
      if (op.type === 'create') {
        for (const k of ['radius', 'radius1', 'radius2', 'innerRadius', 'cornerRadius', 'size', 'strokeWidth', 'fontSize']) if (o[k] !== undefined) top[k] = o[k];
      }
      const merged = { ...top, ...(op.properties ?? {}) };
      for (const m of geometryProblems(merged, op.type === 'create' ? op.itemType : undefined, op.type === 'modify' ? { isModify: true, strictContent: true } : undefined)) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['properties'], message: m });
    }
  })).min(1).optional().describe('Array of operations to execute'),
  operationsFile: z.string().min(1).optional().describe('Relative workspace/export path to JSON array or { operations: [...] } file'),
  clearCanvas: z.boolean().optional().describe('Clear the canvas before executing batch operations (resets item ids to item_1).'),
  export: z.lazy(() => AgentExportInputSchema).optional().describe('Optional immediate export after the batch succeeds with 0 failures.'),
  atomic: z.boolean().optional().default(true).describe('Rollback all operations on any failure'),
  verbose: z.boolean().optional().describe('Return one result entry per operation. By default an entry that only echoes the id, type and position you sent is left out (itemIds lists every created and grouped id, createdIds adds what a generator drew; resultsOmitted counts them); failures and anything with a note are kept.'),
  skipValidation: z.boolean().optional().default(false).describe('Skip the ontology preflight that catches typos in itemType/relationType/effectType/generatorName before browser execution. Use only when intentionally passing experimental vocabulary values.'),
}).superRefine((val, ctx) => {
  if (val.operations === undefined && val.operationsFile === undefined) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['operations'],
      message: 'Pass either operations or operationsFile.',
    });
  }
}).describe('Batch execution input');

export type AgentBatchExecuteInput = z.infer<typeof AgentBatchExecuteInputSchema>;

/**
 * Max duration for GIF exports, in seconds.
 *
 * MP4/WebM are codec-bounded — the encoder is handed a target bitrate picked from
 * a resolution tier, so output size lands at roughly bitrate × duration and the
 * 60s ceiling is predictable. GIF has NO bitrate target (VideoExporter._exportGIF
 * hands gif.js a quality level, not a rate), so size scales with
 * frames × dimensions and a 60s export at a large canvas is pathological.
 *
 * The editor UI has always offered GIF duration presets only up to 15s while
 * video goes to 60 (ExportEngine: `isGif ? [3,5,10,15] : [3,5,10,15,30,60]`).
 * That divergence left the agent surface able to request durations a human
 * could not. This brings the two in line.
 */
export const GIF_MAX_DURATION_S = 15;

/**
 * Longest mp4/webm export the tool will accept, in seconds.
 *
 * A ten-minute export is reachable because the bytes do not cross the
 * browser→server bridge as one base64 string: above an inline
 * ceiling the studio keeps the file in its export store and the handler pages
 * it out in chunks. On a studio with no export store the emitted code refuses
 * by name with the numbers instead, so raising this cap cannot turn into an
 * out-of-memory — it turns into a message naming the ceiling and what to do.
 */
export const VIDEO_MAX_DURATION_S = 600;

/**
 * pinepaper_styled_scene (FxTool K2): one declarative composition drawn in a
 * built-in style, as ONE canvas item that redraws itself every exported frame.
 * The styles are GENERATED (STYLED_SCENE_STYLES); the engine also resolves its
 * own aliases ('watercolour', 'papercut'), so style is a string here and an
 * unknown one is refused by the engine with the known list.
 */
export const StyledSceneInputSchema = z.object({
  style: z.string().optional().describe(`The look: ${STYLED_SCENE_STYLES.join(' | ')} (default watercolor). The engine also takes its aliases (watercolour, papercut, 1bit…).`),
  duration: z.number().positive().max(VIDEO_MAX_DURATION_S).optional().describe('Seconds the scene runs (default the composition\'s, 8).'),
  id: z.string().optional().describe('Scene id (default "styled-scene"). Calling again with the same id REPLACES that scene, e.g. to change style.'),
  spec: z.record(z.string(), z.unknown()).optional().describe("The composition, every key optional (omitted keys take the 'valley' preset), places as shares of the page (0 to 1): preset, size [W, H] (default: the page), duration, transition {name, start, length} (from start on the valley turns grey and a power station rises; without it nothing changes), camera {zoom: [from, to], pan}, palette, sun, clouds, ridges, foreground, river, settlements, structure, pylons, vegetation, effects {steam, ripples, scars}, hud {label}."),
});
export type StyledSceneInput = z.infer<typeof StyledSceneInputSchema>;

/**
 * Smart export input schema
 */
/**
 * The export store, as an operation rather than a hidden step.
 *
 * Paging lived entirely inside `pinepaper_agent_export`: it rendered, paged the
 * bytes out and released them, and if the paging half failed the caller was
 * handed an error saying the bytes were "still held in the studio ... it can be
 * paged again" with no call that could do it. A true statement and a dead end.
 *
 * `readExport` is stateless and idempotent — it opens the file handle fresh and
 * slices it, so a failed page mutates nothing and the same call with the same
 * or a smaller range simply works. There was never resume state to keep; there
 * was only a missing door.
 */
export const ExportStoreInputSchema = z.object({
  action: z.enum(['list', 'save', 'release', 'status', 'result', 'cancel']).describe(
    "'list' — what the studio is still holding (plus any running/recent background exports). "
    + "'save' — page a held export out to a file here, the same way agent_export does, and release it once the file is whole. "
    + "'release' — drop a held export WITHOUT saving it. The store is the only copy, so this is not undoable. "
    + "'status' — poll a background export started with agent_export { background: true } for percent/phase/completion. "
    + "'result' — retrieve the full finished result of a completed background export. "
    + "'cancel' — cancel a running background export."
  ),
  exportId: z.string().optional().describe("Required for 'save', 'release', 'status', 'result', and 'cancel'."),
  platform: z.string().optional().describe("save: a label for the saved filename only. Defaults to 'recovered'."),
}).describe('Export store operations')
  .superRefine((val, ctx) => {
    if ((val.action === 'save' || val.action === 'release' || val.action === 'status' || val.action === 'result' || val.action === 'cancel') && !val.exportId) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['exportId'],
        message: `action '${val.action}' needs an exportId — call action 'list' for held studio ids or background exports.`,
      });
    }
  });

export type ExportStoreInput = z.infer<typeof ExportStoreInputSchema>;

export const AgentExportInputSchema = z.object({
  allowStaleBuild: allowStaleBuildField,
  platform: z.enum([...AgentPlatformSchema.options, 'auto']).optional().default('auto').describe('Target platform'),
  format: AgentExportFormatOrAutoSchema.optional().default('auto').describe('Export format'),
  quality: z.enum(['draft', 'standard', 'high']).optional().default('standard').describe('Compression level, and the default frame rate unless fps is set: draft 15, standard 30, high 60. To control the size of an mp4 / webm, use scale or bitrate.'),
  includeRecommendations: z.boolean().optional().default(true).describe('Include alternative format recommendations'),
  framing: z.enum(['canvas', 'camera']).optional().default('canvas').describe('Output framing: "canvas" (full canvas, default) or "camera" (camera_animates first-keyframe viewport — fails if no walkthrough exists). Camera animation still drives motion within the fixed output frame.'),
  duration: z.number().positive().max(VIDEO_MAX_DURATION_S).optional().default(5).describe(`Video duration in seconds for animated formats (mp4/webm/gif). Default 5. Max ${VIDEO_MAX_DURATION_S} for mp4/webm, max ${GIF_MAX_DURATION_S} for gif (GIF is not codec-bounded, so file size scales with frames × dimensions, and it cannot stream to the export store). Static formats (png/svg/pdf) ignore this. Past roughly a minute the export is held in the studio's export store and paged back to a file rather than returned inline; a studio without that store refuses by name and says so.`),
  startTime: z.number().min(0).optional().describe('mp4 / webm: start the video at this time (seconds) on the timeline, the chain\'s when there is one; duration is then the length of the range. Each frame matches the full export\'s frame at that time; the frames before it are always stepped, and painted too unless the studio can skip that (see prerollDraw). Snapped to a frame (result.video.range says where).'),
  prerollDraw: z.enum(['auto', 'always']).optional().describe("mp4 / webm with startTime: 'auto' (default) lets a studio that can skip painting compatible pre-roll frames before startTime do so, keeping stateful timeline timing exact; 'always' forces full painting for every pre-roll frame. A studio without the option paints every pre-roll frame either way; the frames are the same."),
  perScene: z.boolean().optional().describe('mp4 / webm of a scene chain: export it as one cached segment per scene, joined without re-encoding, so after an edit only the scenes that changed are rendered again. Needs your own ffmpeg on PATH and PINEPAPER_ALLOW_FFMPEG=1 (or the Claude Desktop extension); a chain this cannot cache (crossfades, cut sounds) is exported whole and the result says why.'),
  parallel: z.number().int().min(1).max(8).optional().describe('mp4 / webm: split a long or heavy timeline into up to N contiguous whole-frame worker segments across isolated browser pages and join them: an mp4 without sound is joined by the server; sound and webm are joined with your own ffmpeg (-c copy video, clean seam audio), which needs ffmpeg on PATH and PINEPAPER_ALLOW_FFMPEG=1 (or the Claude Desktop extension). Automatically clamped by host CPU cores and frame count; pairs with boundedEffects: "decompose" for heavy multi-card scenes. Falls back to single-page export with a note when a join is unavailable.'),
  estimateOnly: z.boolean().optional().default(false).describe('Preflight only: return the estimated file size AND what this scene would lose to this format, rendering nothing. Use before a long or high-quality export to check the size first. Modeled for mp4/webm/gif; png/pdf/svg return confidence "none" because no dimension-based model exists for them; wav is reported as "exact", because uncompressed PCM size is arithmetic rather than a guess.'),
  background: z.boolean().optional().default(false).describe('Start the export in the background and return { exportId, status: "running" } immediately instead of blocking the tool call. Poll pinepaper_export_store { action: "status", exportId } for progress %, retrieve the final reply with action "result", or stop it with action "cancel". One export at a time: while a background export runs, another export (background or not) is refused with its exportId.'),
  // NTSC rates: CTV / OTT spots require 29.97, and the engine exports true
  // 30000/1001, so a non-integer rate is accepted.
  // A rational string ('30000/1001') or the NTSC decimals snap to the exact
  // rational — 29.97 is 30000/1001, not the float 29.97, whose drift over a
  // spot is a dropped frame.
  fps: z.preprocess((v) => {
    if (typeof v === 'string') {
      const m = /^(\d+)\/(\d+)$/.exec(v.trim());
      if (m && Number(m[2]) > 0) return Number(m[1]) / Number(m[2]);
      const n = Number(v); return Number.isFinite(n) ? v === '' ? v : n : v;
    }
    return v;
  }, z.number().min(1).max(120).transform((n) => {
    const ntsc: Record<string, number> = { '23.976': 24000 / 1001, '29.97': 30000 / 1001, '59.94': 60000 / 1001, '119.88': 120000 / 1001 };
    return ntsc[(Math.round(n * 1000) / 1000).toString()] ?? ntsc[(Math.round(n * 100) / 100).toString()] ?? n;
  })).optional().describe('Video only: frames per second — an integer, an NTSC rate (23.976, 29.97, 59.94; snapped to the exact 24000/1001 …), or a rational string like "30000/1001". Overrides whatever `quality` implies. The tiers set it — draft 15, standard 30, high 60 — so asking for higher quality DOUBLES the frame count and the render time unless you say otherwise. The bitrate is a ceiling. A picture that needs it gets fewer bits per frame at a higher fps, at about the same size; one under it costs what its frames need, so its file grows with fps.'),
  resolution: z.enum(['720p', '1080p', '1440p', '4k', 'uhd', '3840x2160']).optional().describe('Optional output resolution tier (e.g. "4k" for 3840x2160).'),
  scale: z.number().min(0.1).max(2).optional().describe('Video only: render at this multiplier of the preset/canvas dimensions (0.1-2, output clamped to <= 3840x2160). scale 0.5 with quality "draft" is a fast preview; scale 2 on 1080p renders 4K (3840x2160). Rounded to even dimensions.'),
  sampleRate: z.number().int().min(5, 'wav sampleRate must be at least 5 Hz (typical: 44100 or 48000).').optional().describe('wav only: samples per second (default 48000, minimum 5 Hz). Ignored by every other format.'),
  bitDepth: z.number().int().refine((v) => v === 8 || v === 10 || v === 16 || v === 32, { message: 'bitDepth must be 16 or 32 for wav, or 8 or 10 for mp4.' }).optional().describe("mp4: 8 (default) or 10 (true 10-bit RGBA16F -> yuv420p10le GPU pipeline with encoder 'x265-10bit'); wav: 16 (default) or 32-bit float."),
  pdf: z.object({
    paperFormat: z.string().optional().describe("Paper size: 'a4', 'a3', 'letter', … or 'custom' (the canvas's own size, the default)."),
    orientation: z.enum(['portrait', 'landscape']).optional().describe('Default: from the canvas aspect.'),
    bleed: z.number().min(0).max(20).optional().describe('Bleed in mm; > 0 includes the bleed area.'),
    trimMarks: z.boolean().optional().describe('Add crop / trim marks.'),
    searchableText: z.boolean().optional().describe('An invisible text layer over the artwork, so the PDF is selectable, searchable and screen-readable (default true where the studio supports it; lines no font in the PDF can carry are left out and counted). false omits it.'),
    vectorText: z.boolean().optional().describe('Render real PDF vector text glyphs alongside visual outlines where fonts are available.'),
    embedFonts: z.boolean().optional().describe('Embed TrueType font bytes/subsets directly in the PDF when registered or bundled.'),
    perScene: z.boolean().optional().describe('Export saved scenes in timeline order as a multi-page PDF document (alias for pages: "scenes").'),
    hyperlinks: z.boolean().optional().describe('Write clickable PDF link annotations for text URLs or explicit `links` entries.'),
    tagged: z.boolean().optional().describe('Include PDF structure metadata/tags and bookmarks/outline entries.'),
    pdfA: z.boolean().optional().describe('Include PDF/A-1b XMP / OutputIntent archival markers.'),
    metadata: z.object({
      title: z.string().optional(),
      author: z.string().optional(),
      subject: z.string().optional(),
      keywords: z.string().optional(),
      lang: z.string().optional(),
    }).optional().describe('PDF document metadata dictionary (Title, Author, Subject, Keywords, Lang).'),
    links: z.array(z.object({
      url: z.string().refine((u) => { try { return ['http:', 'https:', 'mailto:', 'tel:'].includes(new URL(u).protocol); } catch { return false; } }, { message: 'link url must be an http, https, mailto or tel address (javascript:, file: and other schemes are refused).' }),
      x: z.number(),
      y: z.number(),
      width: z.number().positive(),
      height: z.number().positive(),
      page: z.number().int().min(1).optional(),
    })).optional().describe('Explicit clickable link rectangles in canvas coordinates.'),
    dpi: z.number().int().min(72).max(600).optional().describe('Rasterisation DPI (default: the quality tier\'s).'),
    pages: z.union([
      z.literal('scenes'),
      z.array(z.union([
        z.string().min(1),
        z.object({
          sceneId: z.string().min(1).optional(),
          width: z.number().positive().optional(),
          height: z.number().positive().optional(),
        }),
      ])).min(1),
    ]).optional().describe("Multi-page: 'scenes' = one page per saved scene in timeline order, or a list of scene ids — or {sceneId, width, height} to give a page its canvas size (recorded scene dimensions apply when omitted)."),
  }).optional().describe('pdf only: print & document options.'),
  svg: z.object({
    mode: z.enum(['smil', 'css', 'static']).optional().describe("SVG animation mode: 'smil' (default), 'css', or 'static'."),
    textToPath: z.boolean().optional().describe('Convert text items to vector <path> outlines for portable embedding without system fonts.'),
    includeParityReport: z.boolean().optional().describe('Return a detailed parity audit report showing preserved vs downgraded/dropped effects.'),
    auditOnly: z.boolean().optional().describe('Inspect SVG export parity without serializing the SVG markup.'),
  }).optional().describe('svg only: portability & parity options.'),
  ad: z.object({
    clickUrl: z.string().url().optional().describe('html5-ad: the clickTag value for testing (networks replace it at serve time). playable: the store / landing URL the CTA opens — required.'),
    ctaItemId: z.string().min(1).optional().describe('The item whose bounds are the click target. html5-ad: optional (default: the whole ad). playable: required — a playable is interactive, so only the CTA clicks through. The hotspot is where the item is at export time; it does not follow an animated CTA.'),
    maxBytes: z.number().int().positive().optional().describe('Size budget for the upload (the zip for html5-ad, the HTML for playable). html5-ad defaults to 150000: Google Ads display HTML5 is 150 KB; some uploads allow 600 KB — set it to your network\'s figure. Over budget is a fidelity warning, not a refusal.'),
  }).optional().describe('html5-ad / playable options.'),
  transparent: z.boolean().optional().describe('png / webp still: true keeps the alpha channel; without it a page with no background is filled with the studio page colour (white), and fidelity says so. apng: keep the alpha channel (the default on a page without a colour; a coloured page keeps its colour unless true). webm: true writes a VP9 alpha channel where the studio supports it (result.video.alpha confirms it).'),
  alphaQuantizer: z.number().int().min(0).max(63).optional().describe('webm with transparent: quality of the alpha stream, 0 = lossless … 63 (the studio\'s default otherwise).'),
  loop: z.union([z.boolean(), z.number().int().min(0).max(1000)]).optional().describe('gif / apng: true = loop forever, false / 0 / 1 = play once, n = play n times.'),
  maxBytes: z.number().int().positive().optional().describe('gif only: a size budget in bytes (email wants <= 1 MB). Over it, the GIF is re-encoded smaller: up to three smaller frame sizes, then two lower frame rates. The result reports each attempt and budget.met; met: false with a warning means the smallest try is still over.'),
  preset: z.enum(EXPORT_PRESET_NAMES).optional().describe('Where the film goes: chat = a GIF of at most 480 px, 4 s and 1 MB; whatsapp / social = an MP4 with AAC sound. What you set yourself wins.'),
  codec: z.enum(['h264', 'hevc', 'h265', 'hevc10', 'h265-10bit', 'hevc-10bit', 'av1']).optional().describe("mp4 only: the video codec. 'h264' (the default) | 'hevc' (or 'h265') | 'hevc10' (10-bit; also 'h265-10bit', 'hevc-10bit') | 'av1'. HEVC and AV1 give a smaller file at the same quality; H.264 plays everywhere. The studio checks the browser can encode it at this size first, and falls back hevc10 → hevc → h264 when it cannot: the result then carries codecFallback { asked, used, reason } and the warning codec_substituted. deterministic covers H.264 only: an HEVC or AV1 file is not pinned to repeat byte for byte. An older studio ignores codec and writes H.264."),
  encoder: z.enum(['browser', 'x264', 'x265', 'x265-10bit', 'hevc-vt-10bit', 'hevc-nvenc-10bit', 'hevc-vaapi-10bit']).optional().describe("mp4 only: 'browser' (default WebCodecs encode) | 'x264' (libx264 CRF + aq-mode=3 BT.709 via the user's FFmpeg, PINEPAPER_ALLOW_FFMPEG=1) | 'x265' (libx265 hvc1 CRF + aq-mode=3 BT.709 via the user's FFmpeg) | 'x265-10bit' (libx265 Main10 yuv420p10le for minimal gradient banding; pair with bitDepth: 10 for true end-to-end 10-bit float compositing) | 'hevc-vt-10bit' | 'hevc-nvenc-10bit' | 'hevc-vaapi-10bit' (hardware Main10 HEVC with automatic libx265 fallback). With FFmpeg encoders, the studio renders a fast near-lossless intermediate encoded by FFmpeg for highest perceptual fidelity."),
  colorSpace: z.enum(['bt709', 'bt709-limited']).optional().describe("mp4 only: 'bt709' or 'bt709-limited' (the same: BT.709, limited range, tagged) for players and edit suites that expect it. broadcast and transparent exports are BT.709 already, so it changes nothing there. result.video.colorSpace says what was written; the result warns colorspace_not_applied when the studio used its encoder default. frameHashes / frameDigest of a colorSpace or broadcast export may be taken over the encoder's BT.709 input rather than RGB, so compare them only with exports made with the same colour settings."),
  deband: z.union([z.boolean(), z.object({
    strength: z.number().min(0).max(4).optional().describe('How strongly gradients are smoothed (default 1.5; 0 = off).'),
    threshold: z.number().min(1).max(16).optional().describe('Largest step between neighbouring levels still treated as banding (default 4); bigger steps are kept as edges.'),
    range: z.number().int().min(4).max(128).optional().describe('How far, in pixels, it looks for the next band (default 32 at 1920 wide, scaled with the output width).'),
  }).strict()]).optional().describe("mp4 / webm: smooth the banding a soft gradient shows after encoding (sky, glow, vignette), edges kept. true uses strength 1.5, threshold 4 and a range that grows with the output width; or give { strength 0..4, threshold 1..16, range 4..128 }. strength 0 turns it off. result.video.deband says what the encode used; the result warns deband_not_applied when the studio did not apply it."),
  broadcast: z.boolean().optional().describe('mp4 only: broadcast-safe — BT.709, limited range (samples 16-235), tagged bt709, constant bitrate with an 8 Mbps floor at 720p and up (4 below). result.video reports what the encoder did. The floor is asked of the encoder, not guaranteed: the browser encoder does not pad, so simple content comes out far below it and the result says so (bitrate_below_floor). The 720 line is the OUTPUT height, so scale moves it. For a delivery bitrate, re-encode outside the studio.'),
  frames: z.number().int().min(1).max(36_000).optional().describe('Animated formats: export exactly this many frames; it takes the place of duration (duration x fps frames is rounded UP for mp4 / webm / gif). For frame-exact segments to assemble.'),
  // FxTool #55 (motion-course G2): N sub-frames per frame, averaged across
  // the shutter, so fast motion smears the way a camera's does.
  motionBlur: z.object({
    subframes: z.number().int().min(1).max(32).optional().describe('Renders per frame (default 8; 1 = no blur). Export time scales with it.'),
    shutter: z.number().min(0).max(1).optional().describe('Fraction of the frame interval the shutter is open (default 0.5, a 180° shutter).'),
  }).optional().describe('mp4 / webm: real motion blur. Each frame is rendered subframes times across the shutter and averaged, so fast movement smears instead of strobing. Costs subframes× the render time: run estimateOnly first, which reports renders and renderCost.'),
  deterministic: z.boolean().optional().describe('mp4 / webm, on by default (false opts out): the same scene, seed and settings feed the encoder identical frames (the receipt\'s frameHashes / frameDigest show it) and the container is identical apart from the encoded samples. WebM is byte-identical. An MP4 can be byte-identical only when result.video reports encoderRepeats: true (same machine and browser build): the encoder was tried and gave the same bytes for the same pictures. The scene is not tried: compare frameDigest of two exports for that; a software H.264 MP4 at 640x480 and above is not, and says so with a determinism_not_pinned warning. To check two MP4s drew the same frames, compare frameDigest, not sha256. frameDigest hashes the pictures handed to the encoder, before encoding: equal digests mean the same pictures went in, and say nothing about the bytes of the file or about what a decoder gets back out. The claim about the encoder is encoderRepeats. Where a shape morph (morphs_to, group_morphs_to) ends, a current studio starts a new keyframe on the next frame, so the old outline cannot linger in the file until the next regular keyframe; result.video.frames.morphKeyframes lists those frames (empty when there is no morph).'),
  broadcastHeadroom: z.number().int().min(0).max(40).optional().describe('mp4 with broadcast only (default 12 with broadcast): luma codes kept clear at both ends of 16-235, so encoder ringing stays legal. 12 measured clean on hard edges; 4 cuts out-of-range samples ~100x, 12 ~1000x; never to zero, so a legaliser pass is still required (result fidelity names it).'),
  bitrate: z.number().int().min(100_000).max(200_000_000).optional().describe('mp4 / webm: target bits per second, replacing the quality-derived one. The browser encoder treats it as a CEILING: simple content comes out lower, and result.video.achievedBitrate says what it was.'),
  enforceBitrate: z.boolean().optional().describe("mp4 only, with bitrate: make bitrate a HARD cap. The browser's encoder treats bitrate as a target and exceeds it on dense scenes (a 100,000-mark swarm came out at 43 Mbps whatever was asked). With this on, the request also forwards browser-side ceiling probing where supported, and where the server may run the user's own FFmpeg (PINEPAPER_ALLOW_FFMPEG=1, or the Claude Desktop extension, with ffmpeg on PATH) an over-cap MP4 is re-encoded with ffmpeg (libx264, maxrate = bitrate, the file's colour range and tags kept, +faststart; audio copied). Without it or on unsupported paths bitrateCap explains why no post-reencode ran. A re-encoded file moves the browser encode's hashes under video.browserEncode."),
  boundedEffects: z.union([z.boolean(), z.literal('decompose')]).optional().describe("mp4 / webm: opt-in faster rendering for heavy shadows/blend modes (within ~4-6/255 channel tolerance). true tightens indirect effect buffers to item + shadow reach; 'decompose' also splits blend+shadow into two faster passes. Needs a studio that has it: on one that does not, the export is the ordinary render and fidelity.warnings carries bounded_effects_not_applied."),
  layerCache: z.union([z.literal(false), z.literal('exact'), z.literal('layers')]).optional().describe("mp4 / webm: how the studio reuses work between frames. Leave it out for the default, 'exact': a frame is reused only when it is provably identical to one already drawn, so the file's frames (and frameDigest) are the same as with the cache off. 'layers' reuses drawn layers and composes them again: faster on some scenes, but pixels may differ by a few levels where layers overlap, so frameDigest differs from the other two. false turns the cache off. Sent to every page of a parallel or per-scene export, so all segments use one mode. Studio builds that predate the option ignore it and use their own default; the reply's layerCache.requested says what was asked, not what the studio did."),
  minBitrate: z.number().int().min(100_000).max(200_000_000).optional().describe('mp4 / webm: a floor under the target. If the achieved bitrate misses it, fidelity warns and names the re-encode a delivery spec needs.'),
  bitrateMode: z.enum(['constant', 'variable']).optional().describe("mp4 / webm: 'constant' (the default with broadcast) or 'variable'. A browser H.264 encoder may not hold 'constant' (Chromium's software encoder does not: the file comes out as with 'variable'); the result then says bitrate_not_honoured."),
  quantizer: z.number().int().min(0).max(63).optional().describe('mp4 / webm: a fixed quality instead of a bitrate (H.264 0-51, VP9 0-63; lower is better and bigger). A deterministic export already uses one (23 for H.264). Lower it when faint, fine detail (thin low-contrast lines, soft gradients) holds or freezes between frames in the file: the encoder skips blocks it judges unchanged at the default. The receipt\'s video.quantizer says what was used. Where the encoder has no quantizer mode for the codec it is not used, and the result says quantizer_not_applied.'),
  audioCodec: z.enum(['any', 'aac']).optional().describe("mp4 only: 'aac' demands an AAC soundtrack. Where the browser has no AAC encoder (Chromium on Linux; macOS and Windows use the system encoder) the server re-encodes the Opus soundtrack to AAC with the user's own FFmpeg when it may run it (PINEPAPER_ALLOW_FFMPEG=1, or the Claude Desktop extension); otherwise the export is refused before its first frame with code audio_codec_unavailable instead of muxing Opus, which WhatsApp and many players reject. 'any' (the default) muxes Opus there and warns (audio_codec_opus, whatsappSafe: false). A silent MP4 is AAC everywhere. A current studio reads it; an older one ignores it."),
  outputPath: z.string().min(1).optional().describe('Relative filename or subpath inside the export folder (e.g. "output.mp4"). Moves the exported file there cleanly instead of keeping an auto-timestamped filename.'),
  contactSheet: z.union([z.boolean(), z.string().min(1)]).optional().describe('Video exports (mp4/webm/gif): a 4x2 sheet of 8 frames as one PNG, to check the video with one read (true -> "<stem>_sheet.png", or a filename like "sheet.png"). Drawn from the file when FFmpeg is allowed, otherwise from the scene; contactSheetFrom in the reply says which.'),
  strict: z.boolean().optional().describe('Refuse to export (code layout_violations, no file) when words are cut by the page or stick out of their box. Without it the file is made and result.layout says so.'),
  contactSheetOnly: z.boolean().optional().describe('Fast ~2s preview: capture a 2x2 4-frame browser contact sheet PNG directly instead of encoding a full video.'),
  time: z.number().min(0).optional().describe('Stills only (png / jpg / webp / svg / pdf): render the scene at this time in seconds. Without it a still is the first frame, or, where only the background is there at first, the moment when everything has come; a page held by a seek is shown as it is held.'),
  region: z.object({
    x: z.number(), y: z.number(),
    width: z.number().positive(), height: z.number().positive(),
    outputWidth: z.number().int().positive().max(16384).optional(),
    outputHeight: z.number().int().positive().max(16384).optional(),
    excludeForeign: z.boolean().optional().describe('Default true: an item that reaches into the region but is centred outside it (a neighbouring card\'s overflow) is left out of this image; result.excludedItems names them. false renders everything that touches the region.'),
  }).optional().describe('png / jpg / webp only: export just this canvas region (canvas coordinates, top-left x/y) — carousel slices, crops. Output is the region\'s size unless outputWidth/outputHeight say otherwise; a different aspect is cropped about the region\'s centre, never stretched and never filled from outside the region.'),
}).describe('Smart export options')
  .superRefine((val, ctx) => {
    if (val.frames === undefined && val.duration < 0.5) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['duration'],
        message: 'Too small: expected number to be >=0.5',
      });
    }
    if (val.time !== undefined && ['mp4', 'webm', 'gif', 'apng', 'wav', 'srt', 'vtt', 'scc'].includes(String(val.format))) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['time'], message: "time picks the moment a STILL is taken; a video or audio export runs from 0 for its duration. Drop time, or export png / jpg / webp / svg / pdf." });
    }
    if (val.broadcast && val.format !== 'mp4') {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['broadcast'], message: 'broadcast is an mp4 setting (BT.709 H.264). Export format: "mp4".' });
    }
    for (const k of ['codec', 'colorSpace'] as const) {
      if (val[k] !== undefined && val.format !== 'mp4') {
        ctx.addIssue({ code: z.ZodIssueCode.custom, path: [k], message: `${k} is an mp4 setting. Export format: "mp4".` });
      }
    }
    if (val.encoder !== undefined && val.encoder !== 'browser' && val.format !== 'mp4' && val.format !== 'auto') {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['encoder'], message: 'encoder ("x264" or "x265") applies only to MP4 exports.' });
    }
    if (val.deband !== undefined && val.format !== 'mp4' && val.format !== 'webm') {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['deband'], message: 'deband is a video setting. Export format: "mp4" or "webm".' });
    }
    if (val.broadcastHeadroom !== undefined && !val.broadcast) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['broadcastHeadroom'], message: 'broadcastHeadroom applies only with broadcast: true (mp4).' });
    }
    if (val.frames !== undefined && !['mp4', 'webm', 'gif', 'apng'].includes(String(val.format))) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['frames'], message: 'frames applies to animated formats: mp4, webm, gif, apng.' });
    }
    if (val.quantizer !== undefined && (val.bitrate !== undefined || val.bitrateMode !== undefined || val.minBitrate !== undefined || val.broadcast)) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['quantizer'], message: 'quantizer sets a fixed quality, so it cannot go with bitrate, minBitrate, bitrateMode or broadcast, which set a bitrate. Give one or the other.' });
    }
    for (const k of ['bitrate', 'minBitrate', 'bitrateMode', 'quantizer', 'deterministic', 'motionBlur'] as const) {
      if (val[k] !== undefined && val.format !== 'mp4' && val.format !== 'webm') {
        ctx.addIssue({ code: z.ZodIssueCode.custom, path: [k], message: `${k} is a video setting: mp4 or webm. A gif's size is set by maxBytes and scale.` });
      }
    }
    for (const k of ['boundedEffects', 'prerollDraw', 'layerCache'] as const) {
      if (val[k] !== undefined && val.format !== 'mp4' && val.format !== 'webm' && val.format !== 'auto') {
        ctx.addIssue({ code: z.ZodIssueCode.custom, path: [k], message: `${k} is a video setting: mp4, webm, or auto.` });
      }
    }
    if (val.parallel !== undefined && val.parallel > 1 && val.format !== 'mp4' && val.format !== 'webm' && val.format !== 'auto') {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['parallel'], message: 'parallel is a video setting: mp4, webm, or auto.' });
    }
    // 'any' is the default said aloud, so it is accepted on every format (a helper that always sets audioCodec
    // must not have every webm and gif export refused). Only a demand, 'aac', needs an mp4, and the
    // refusal names the format that was asked for. With 'auto' the platform picks, as for the other video settings.
    if (val.audioCodec === 'aac' && val.format !== 'mp4' && val.format !== 'auto') {
      const why = val.format === 'webm' ? "A webm's soundtrack is Opus, which WebM players expect."
        : val.format === 'gif' || val.format === 'apng' ? `A ${val.format} has no soundtrack.`
        : `This export's format is ${String(val.format)}.`;
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['audioCodec'], message: `audioCodec is an mp4 setting. ${why}` });
    }
    if (val.bitrate !== undefined && val.minBitrate !== undefined && val.minBitrate > val.bitrate) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['minBitrate'], message: 'minBitrate is above bitrate; the floor would override the target. Drop one, or lower minBitrate.' });
    }
    if (val.ad !== undefined && val.format !== 'html5-ad' && val.format !== 'playable') {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['ad'], message: 'ad options apply to format "html5-ad" or "playable".' });
    }
    if (val.format === 'playable' && (!val.ad?.ctaItemId || !val.ad?.clickUrl)) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['ad'], message: 'a playable needs ad.ctaItemId (the install button — only it clicks through, so the rest stays playable) and ad.clickUrl (the store URL it opens).' });
    }
    if (val.transparent !== undefined && !['apng', 'webm', 'png', 'webp'].includes(String(val.format))) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['transparent'], message: 'transparent applies to png, webp, apng and webm: jpg, mp4 (H.264) and gif cannot carry an alpha channel. For a still with alpha export "png" or "webp" with transparent: true; for animation, "webm" or "apng".' });
    }
    if (val.alphaQuantizer !== undefined && !(val.format === 'webm' && val.transparent === true)) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['alphaQuantizer'], message: 'alphaQuantizer applies to a transparent webm (format "webm", transparent: true).' });
    }
    if (val.loop !== undefined && val.format !== 'gif' && val.format !== 'apng') {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['loop'], message: "loop is a gif / apng setting. A video cannot carry a loop flag — for a seamless loop, key t = 0 and t = duration to the same state and export exactly that duration." });
    }
    if (val.maxBytes !== undefined && val.format !== 'gif') {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['maxBytes'], message: "maxBytes is a gif budget. For mp4 / webm use scale and quality; for stills use jpg / webp with a lower quality." });
    }
    if (val.pdf !== undefined && val.format !== 'pdf') {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['pdf'], message: "pdf options apply only to format: 'pdf'." });
    }
    if (Array.isArray(val.pdf?.pages)) {
      val.pdf!.pages.forEach((entry, idx) => {
        if (entry && typeof entry === 'object') {
          if (typeof entry.sceneId !== 'string' || !entry.sceneId.trim()) {
            ctx.addIssue({
              code: z.ZodIssueCode.custom,
              path: ['pdf', 'pages', idx, 'sceneId'],
              message: `pdf.pages[${idx}]: sceneId is required when specifying a page object`,
            });
          }
          if (entry.width === undefined && entry.height === undefined) {
            ctx.addIssue({
              code: z.ZodIssueCode.custom,
              path: ['pdf', 'pages', idx, 'width'],
              message: `pdf.pages[${idx}]: width and height are required when specifying an object page entry (or pass the bare sceneId string)`,
            });
          } else if (entry.width === undefined) {
            ctx.addIssue({
              code: z.ZodIssueCode.custom,
              path: ['pdf', 'pages', idx, 'width'],
              message: `pdf.pages[${idx}]: width is required when height is specified`,
            });
          } else if (entry.height === undefined) {
            ctx.addIssue({
              code: z.ZodIssueCode.custom,
              path: ['pdf', 'pages', idx, 'height'],
              message: `pdf.pages[${idx}]: height is required when width is specified`,
            });
          }
        }
      });
    }
    if (val.region !== undefined && !['png', 'jpg', 'webp'].includes(String(val.format))) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['region'], message: "region applies only to a still — format 'png', 'jpg' or 'webp'. It renders one image of that part of the canvas." });
    }
    // wav carries no picture, so the visual knobs are not merely ignored — a
    // caller who set them believes something about the output that is not
    // true. Said once, rather than silently dropped.
    if (val.format === 'wav' && val.framing === 'camera') {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['framing'],
        message: 'framing does not apply to a wav export — it renders no frames. Drop framing, or export mp4/webm if you want the picture with the sound.',
      });
    }
    // Same shape as the wav refusal below: a knob that cannot apply is said
    // once rather than accepted and dropped. png/svg/pdf carry no encode
    // target, so scaling them here would promise a resize that never happens.
    if (val.fps !== undefined && !val.contactSheetOnly && !['mp4', 'webm', 'gif', 'apng', 'sheet', 'auto'].includes(String(val.format))) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['fps'],
        message: `fps applies to animated formats (mp4/webm/gif/apng), not "${val.format}" — a still has no frame rate.`,
      });
    }
    if (val.scale !== undefined && !['mp4', 'webm', 'gif', 'apng', 'auto'].includes(String(val.format))) {
      const fmt = String(val.format);
      const guidance = fmt === 'svg'
        ? 'SVG is resolution-independent vector markup; use pinepaper_set_canvas_size to change its viewBox (platform does not resize SVG).'
        : fmt === 'pdf'
          ? 'For PDF, set pdf.dpi or use pinepaper_set_canvas_size instead (platform does not resize PDF).'
          : fmt === 'wav'
            ? 'WAV is audio-only and has no pixel dimensions.'
            : fmt === 'html5-ad' || fmt === 'playable'
              ? 'Ad bundles export at the canvas size; use pinepaper_set_canvas_size instead.'
              : fmt === 'srt' || fmt === 'vtt' || fmt === 'scc'
                ? 'Caption exports are text-only and have no pixel dimensions.'
                : 'For a static raster export, set the platform or use pinepaper_set_canvas_size instead.';
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['scale'],
        message: `scale applies to video formats (mp4/webm/gif/apng), not "${val.format}" — it sets the render resolution the encoder derives its bitrate from. ${guidance}`,
      });
    }
    if (val.format !== 'wav' && val.sampleRate !== undefined) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['sampleRate'],
        message: `sampleRate applies only to format "wav" (got "${val.format}").`,
      });
    }
    if (val.format === 'wav') {
      const sr = val.sampleRate ?? 48000;
      const bd = val.bitDepth ?? 16;
      const dur = val.duration ?? 5;
      const exactBytes = 44 + Math.round(sr * (bd / 8) * dur);
      if (exactBytes > 0xffffffff) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['sampleRate'],
          message: `wav export size (${exactBytes.toLocaleString()} bytes at ${sr} Hz, ${bd}-bit, ${dur}s) exceeds the 4 GiB RIFF/WAV limit (4,294,967,295 bytes). Lower sampleRate, bitDepth, or duration.`,
        });
      }
    }
    if (val.bitDepth !== undefined) {
      if (val.format === 'wav') {
        if (val.bitDepth !== 16 && val.bitDepth !== 32) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: ['bitDepth'],
            message: `wav bitDepth must be 16 or 32 (got ${val.bitDepth}).`,
          });
        }
      } else if (val.format === 'mp4' || val.format === 'auto') {
        if (val.bitDepth !== 8 && val.bitDepth !== 10) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: ['bitDepth'],
            message: `mp4 bitDepth must be 8 or 10 (got ${val.bitDepth}).`,
          });
        } else if (val.bitDepth === 10) {
          const tenBitCodec = typeof val.codec === 'string' && ['hevc10', 'h265-10bit', 'hevc-10bit'].includes(val.codec.toLowerCase());
          const tenBitEncoder = val.encoder === 'x265-10bit' || val.encoder === 'hevc-vt-10bit' || val.encoder === 'hevc-nvenc-10bit' || val.encoder === 'hevc-vaapi-10bit';
          if (!tenBitEncoder && !(val.encoder === 'x265' && tenBitCodec) && !(val.encoder === undefined && tenBitCodec)) {
            ctx.addIssue({
              code: z.ZodIssueCode.custom,
              path: ['bitDepth'],
              message: `bitDepth 10 for mp4 requires encoder: "x265-10bit", "hevc-vt-10bit", "hevc-nvenc-10bit", or "hevc-vaapi-10bit" (or a 10-bit HEVC codec).`,
            });
          }
        }
      } else {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['bitDepth'],
          message: `bitDepth applies only to format "mp4" (8|10) or "wav" (16|32) (got "${val.format}").`,
        });
      }
    }
    if (val.format === 'gif' && val.duration > GIF_MAX_DURATION_S) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['duration'],
        message: `GIF exports are capped at ${GIF_MAX_DURATION_S}s (got ${val.duration}s). GIF has no bitrate target, so file size scales with frames × dimensions rather than staying near a predictable ceiling. Use format "mp4" or "webm" for longer clips.`,
      });
    }
  });

export type AgentExportInput = z.infer<typeof AgentExportInputSchema>;

/**
 * Analyze content input schema
 */
export const AgentAnalyzeInputSchema = z.object({}).describe('Analyze current canvas content');

export type AgentAnalyzeInput = z.infer<typeof AgentAnalyzeInputSchema>;

// =============================================================================
// INTERACTIVE / TRIGGER SCHEMAS
// =============================================================================

/**
 * Trigger event types
 */
export const TriggerEventSchema = z.enum([
  'click',
  'hover_enter',
  'hover_exit',
  'drag_start',
  'drag_move',
  'drag_end',
  'timeline',
  'scene_enter',
  'scene_exit',
  'animation_end',
  'quiz_answer',
  'score_change',
]).describe('Event type that triggers an action');

export type TriggerEvent = z.infer<typeof TriggerEventSchema>;

/**
 * Action types
 */
export const ActionTypeSchema = z.enum([
  'show',
  'hide',
  'toggle_visibility',
  'play_animation',
  'stop_animation',
  'navigate',
  'update_property',
  'set_variable',
  'play_sound',
  'emit_event',
  'add_class',
  'remove_class',
  'submit_answer',
  'increment_score',
  'reset_quiz',
  'call_function',
]).describe('Type of action to perform');

export type ActionType = z.infer<typeof ActionTypeSchema>;

/**
 * Trigger condition
 */
export const TriggerConditionSchema = z.object({
  property: z.string().describe('Property to check'),
  operator: z.enum(['eq', 'neq', 'gt', 'gte', 'lt', 'lte', 'contains']),
  value: z.unknown().describe('Value to compare against'),
}).describe('Condition for trigger');

export type TriggerCondition = z.infer<typeof TriggerConditionSchema>;

/**
 * Action definition
 */
export const TriggerActionSchema = z.object({
  type: ActionTypeSchema,
  targetItemId: z.string().optional().describe('Item to act upon'),
  property: z.string().optional().describe('Property to update'),
  value: z.unknown().optional().describe('New value'),
  animationType: z.string().optional().describe('Animation type to play'),
  duration: z.number().optional().describe('Action duration in ms'),
  easing: EasingSchema.optional(),
  sceneId: z.string().optional().describe('Scene to navigate to'),
  variableName: z.string().optional().describe('Variable name'),
  soundUrl: z.string().optional().describe('Audio URL'),
  answerId: z.string().optional().describe('Answer ID for quiz'),
  points: z.number().optional().describe('Points to add'),
  delay: z.number().optional().default(0).describe('Delay before action in ms'),
}).describe('Action to execute');

export type TriggerAction = z.infer<typeof TriggerActionSchema>;

// =============================================================================
// QUIZ / LMS SCHEMAS
// =============================================================================

/**
 * Quiz question types
 */
export const QuizQuestionTypeSchema = z.enum([
  'multiple-choice',
  'multiple-select',
  'drag-drop',
  'matching',
  'sequencing',
  'hotspot',
  'fill-blank',
  'true-false',
]).describe('Type of quiz question');

export type QuizQuestionType = z.infer<typeof QuizQuestionTypeSchema>;

/**
 * Quiz answer option
 */
export const QuizAnswerOptionSchema = z.object({
  id: z.string().describe('Unique answer ID'),
  itemId: z.string().optional().describe('Associated canvas item ID'),
  label: z.string().describe('Answer text'),
  isCorrect: z.boolean().describe('Is this the correct answer'),
  feedback: z.string().optional().describe('Feedback when selected'),
  points: z.number().optional().default(1).describe('Points for this answer'),
}).describe('Quiz answer option');

export type QuizAnswerOption = z.infer<typeof QuizAnswerOptionSchema>;

/**
 * Drop zone for drag-drop
 */
export const DropZoneSchema = z.object({
  id: z.string().describe('Zone ID'),
  itemId: z.string().describe('Canvas item that is the drop zone'),
  acceptsItems: z.array(z.string()).describe('Item IDs that can be dropped here'),
  label: z.string().optional(),
}).describe('Drag-drop zone');

export type DropZone = z.infer<typeof DropZoneSchema>;

/**
 * Quiz question definition
 */
export const QuizQuestionSchema = z.object({
  id: z.string().describe('Question ID'),
  type: QuizQuestionTypeSchema,
  prompt: z.string().describe('Question text'),
  promptItemId: z.string().optional().describe('Canvas item showing prompt'),
  options: z.array(QuizAnswerOptionSchema).optional(),
  maxSelections: z.number().optional().describe('Max selections for multi-select'),
  draggableItems: z.array(z.string()).optional().describe('Draggable item IDs'),
  dropZones: z.array(DropZoneSchema).optional(),
  correctSequence: z.array(z.string()).optional().describe('Correct order for sequencing'),
  points: z.number().optional().default(1).describe('Points for question'),
  partialCredit: z.boolean().optional().default(false),
  attempts: z.number().optional().describe('Max attempts'),
  correctFeedback: z.string().optional(),
  incorrectFeedback: z.string().optional(),
  onCorrectActions: z.array(TriggerActionSchema).optional(),
  onIncorrectActions: z.array(TriggerActionSchema).optional(),
}).describe('Quiz question');

export type QuizQuestion = z.infer<typeof QuizQuestionSchema>;

// =============================================================================
// LETTER COLLAGE SCHEMAS
// =============================================================================

export const LetterCollageStyleSchema = z.enum([
  'tile',
  'magazine',
  'paperCut',
  'fold',
  'gradient',
  'image',
  'particle',
]).describe('Style type for letter collage');

export type LetterCollageStyle = z.infer<typeof LetterCollageStyleSchema>;

export const TilePaletteSchema = z.enum([
  // Game
  'wordle', 'scrabble',
  // Vibrant
  'candy', 'neon', 'rainbow',
  // Soft
  'pastel', 'cotton',
  // Natural
  'earth', 'ocean', 'forest', 'sunset',
  // Professional
  'corporate', 'minimal', 'slate',
  // Seasonal
  'christmas', 'halloween', 'spring',
  // Magazine
  'magazine', 'newspaper', 'vintage',
  // Paper Craft
  'paperCraft', 'origami', 'craftPaper',
]).describe('Color palette for tile style');

export type TilePalette = z.infer<typeof TilePaletteSchema>;

export const GradientPaletteSchema = z.enum([
  'rainbow', 'sunset', 'ocean', 'fire', 'gold', 'rose', 'ice', 'cyberpunk', 'neonGlow', 'purplePink',
]).describe('Gradient palette for gradient style');

export type GradientPalette = z.infer<typeof GradientPaletteSchema>;

export const GradientDirectionSchema = z.enum([
  'vertical', 'horizontal', 'diagonal', 'radial',
]).describe('Direction for gradient style');

export type GradientDirection = z.infer<typeof GradientDirectionSchema>;

export const LetterCollageAnimationSchema = z.enum([
  'pulse', 'bounce', 'fade', 'wobble', 'rotate',
]).describe('Animation type for letter collage');

export type LetterCollageAnimation = z.infer<typeof LetterCollageAnimationSchema>;

export const CreateLetterCollageInputSchema = z.object({
  text: z.string().min(1).describe('The text to stylize'),
  style: LetterCollageStyleSchema.optional().default('tile').describe('Style type for the letter collage'),
  palette: TilePaletteSchema.optional().describe('Color palette name for tile/magazine styles'),
  position: PositionSchema.optional().describe('Position on canvas (defaults to center)'),
  fontSize: z.number().optional().default(48).describe('Base font size in pixels'),
  fontFamily: z.string().optional().default('Inter, sans-serif').describe('Font family to use'),
  spacing: z.number().optional().default(1.1).describe('Letter spacing multiplier'),
  gradientPalette: GradientPaletteSchema.optional().describe('Gradient palette name (for style="gradient")'),
  gradientDirection: GradientDirectionSchema.optional().default('vertical').describe('Gradient direction (for style="gradient")'),
  imageItemId: z.string().optional().describe('style="image": the picture on the page the letters are cut out of (id or name)'),
  cornerRadius: z.number().optional().default(4).describe('Corner radius for tile backgrounds'),
  shadowEnabled: z.boolean().optional().default(true).describe('Enable drop shadows'),
  particleSpacing: z.number().optional().describe('Dot spacing for style="particle" (smaller = denser cloud; default ~fontSize*0.11)'),
  particleDotSize: z.number().optional().describe('Base dot radius for style="particle" (default ~particleSpacing*0.44)'),
}).describe('Create letter collage input');

export type CreateLetterCollageInput = z.infer<typeof CreateLetterCollageInputSchema>;

export const AnimateLetterCollageInputSchema = z.object({
  collageId: z.string().describe('Collage ID from create_letter_collage'),
  animationType: LetterCollageAnimationSchema.describe('Animation type to apply'),
  staggerDelay: z.number().optional().default(0.1).describe('Delay between each letter animation start (seconds)'),
  animationSpeed: z.number().optional().default(1).describe('Animation speed multiplier'),
}).describe('Animate letter collage input');

export type AnimateLetterCollageInput = z.infer<typeof AnimateLetterCollageInputSchema>;

// =============================================================================
// MAP SCHEMAS
// =============================================================================

export const MapIdSchema = z.enum(ENGINE_MAPS).describe('Available map types');

export type MapId = z.infer<typeof MapIdSchema>;

export const MapProjectionSchema = z.enum(ENGINE_MAP_PROJECTIONS).describe('Map projection types');

export type MapProjection = z.infer<typeof MapProjectionSchema>;

export const MapQualitySchema = z.enum(['fast', 'balanced', 'professional']).describe('Map rendering quality');

export type MapQuality = z.infer<typeof MapQualitySchema>;

export const ColorScaleSchema = z.enum([
  'blues', 'greens', 'reds', 'oranges', 'purples', 'heat',
]).describe('Color scale for choropleth maps');

export type ColorScale = z.infer<typeof ColorScaleSchema>;

export const LegendPositionSchema = z.enum([
  'top-left', 'top-right', 'bottom-left', 'bottom-right',
]).describe('Legend position on map');

export type LegendPosition = z.infer<typeof LegendPositionSchema>;

export const MarkerShapeSchema = z.enum(['circle', 'pin', 'star']).describe('Marker shape types');

export type MarkerShape = z.infer<typeof MarkerShapeSchema>;

export const LabelTypeSchema = z.enum(['name', 'code', 'value']).describe('Label content type');

export type LabelType = z.infer<typeof LabelTypeSchema>;

export const LoadMapInputSchema = z.object({
  mapId: MapIdSchema.describe('Map to load'),
  projection: MapProjectionSchema.optional().describe('Map projection type'),
  quality: MapQualitySchema.optional().describe('Rendering quality'),
  fillColor: z.string().optional().describe('Default fill color for regions'),
  strokeColor: z.string().optional().describe('Border color'),
  strokeWidth: z.number().optional().describe('Border width'),
  scale: z.number().optional().describe('Scale multiplier'),
  center: z.tuple([z.number(), z.number()]).optional().describe('Center coordinates [lon, lat]'),
  rotate: z.tuple([z.number(), z.number(), z.number()]).optional().describe('Rotation angles [x, y, z]'),
  enableHover: z.boolean().optional().describe('Enable hover effects'),
  enableClick: z.boolean().optional().describe('Enable click events'),
  hoverFill: z.string().optional().describe('Hover fill color'),
  hoverStroke: z.string().optional().describe('Hover stroke color'),
  options: z.record(z.string(), z.unknown()).optional().describe("Passed to the engine's loadMap as-is, for the options this schema does not name individually: style ('standard' | 'dark' | 'light' | 'satellite' | 'outdoors' — a whole preset), styles (per-key overrides), showOcean, oceanColor, fitBounds, smoothPaths, simplifyTolerance, preserve."),
}).describe('Load map input');

export type LoadMapInput = z.infer<typeof LoadMapInputSchema>;

export const HighlightRegionsInputSchema = z.object({
  regionIds: z.array(z.string()).describe('Array of region IDs to highlight'),
  options: z.object({
    color: z.string().optional().describe('Highlight fill colour. The natural name, and an alias for fillColor.'),
    fillColor: z.string().optional().describe('Highlight fill color'),
    fill: z.string().optional().describe("The engine's own name for the fill; accepted so a caller who read the engine is not wrong here."),
    strokeColor: z.string().optional().describe('Highlight stroke color'),
    stroke: z.string().optional().describe("The engine's own name for the stroke."),
    strokeWidth: z.number().optional().describe('Highlight stroke width'),
    opacity: z.number().min(0).max(1).optional().describe('0..1: a TINT over the land. The colour is pre-blended over the region\'s land fill and drawn opaque, so the export shows exactly the fill reported. Hex colours only.'),
    animate: z.boolean().optional().describe('Animate the highlight'),
  }).optional().describe('Highlight options'),
}).describe('Highlight regions input');

export type HighlightRegionsInput = z.infer<typeof HighlightRegionsInputSchema>;

export const UnhighlightRegionsInputSchema = z.object({
  regionIds: z.union([
    z.array(z.string()),
    z.literal('all'),
  ]).optional().describe('Region IDs to unhighlight; "all", or left out, clears every one'),
}).describe('Unhighlight regions input');

export type UnhighlightRegionsInput = z.infer<typeof UnhighlightRegionsInputSchema>;

export const ApplyDataColorsInputSchema = z.object({
  data: z.record(z.string(), z.number()).describe('Object mapping region IDs to values'),
  options: z.object({
    colorScale: ColorScaleSchema.optional().describe('Color scale to use'),
    minValue: z.number().optional().describe('Minimum value for scale'),
    maxValue: z.number().optional().describe('Maximum value for scale'),
    showLegend: z.boolean().optional().describe('Display color legend'),
    legendPosition: LegendPositionSchema.optional().describe('Legend position'),
    legendTitle: z.string().optional().describe('Title for the legend'),
  }).optional().describe('Choropleth options'),
}).describe('Apply data colors input');

export type ApplyDataColorsInput = z.infer<typeof ApplyDataColorsInputSchema>;

export const AddMarkerInputSchema = z.object({
  lat: z.number().describe('Latitude'),
  lon: z.number().describe('Longitude'),
  label: z.string().optional().describe('Marker label text'),
  color: z.string().optional().describe('Marker color'),
  size: z.number().optional().describe('Marker size in pixels'),
  pulse: z.boolean().optional().describe('Enable pulse animation'),
  shape: MarkerShapeSchema.optional().describe('Marker shape'),
}).describe('Add marker input');

export type AddMarkerInput = z.infer<typeof AddMarkerInputSchema>;

export const AddMapLabelsInputSchema = z.object({
  regions: z.array(z.string()).optional().describe('Specific regions to label (null for all)'),
  options: z.object({
    fontSize: z.number().optional().describe('Label font size'),
    fontColor: z.string().optional().describe('Label text color'),
    labelType: LabelTypeSchema.optional().describe('Type of label content'),
    formatter: z.string().optional().describe('What each label says: a text with {name}, {code} or {value} in it'),
    backgroundColor: z.string().optional().describe('Label background color'),
  }).optional().describe('Label options'),
}).describe('Add map labels input');

export type AddMapLabelsInput = z.infer<typeof AddMapLabelsInputSchema>;

export const PanMapInputSchema = z.object({
  lat: z.number().describe('Target latitude'),
  lon: z.number().describe('Target longitude'),
  animate: z.boolean().optional().describe('Animate the pan'),
  duration: z.number().optional().describe('Animation duration in seconds'),
}).describe('Pan map input');

export type PanMapInput = z.infer<typeof PanMapInputSchema>;

export const ZoomMapInputSchema = z.object({
  level: z.number().describe('Zoom level (1 = full view)'),
  animate: z.boolean().optional().describe('Animate the zoom'),
  duration: z.number().optional().describe('Animation duration in seconds'),
}).describe('Zoom map input');

export type ZoomMapInput = z.infer<typeof ZoomMapInputSchema>;

export const ExportMapInputSchema = z.object({}).describe('Export map input (no parameters)');

export type ExportMapInput = z.infer<typeof ExportMapInputSchema>;

export const ImportCustomMapInputSchema = z.object({
  url: z.string().optional().describe('URL to GeoJSON/TopoJSON file'),
  geoJson: z.object({}).passthrough().optional().describe('GeoJSON object to import'),
  options: z.object({
    projection: MapProjectionSchema.optional().describe('Projection to use'),
    fillColor: z.string().optional().describe('Default fill color'),
    strokeColor: z.string().optional().describe('Default stroke color'),
    strokeWidth: z.number().optional().describe('Default stroke width'),
  }).passthrough().optional().describe('Import options: these, and any other the load action takes'),
}).describe('Import custom map input');

export type ImportCustomMapInput = z.infer<typeof ImportCustomMapInputSchema>;

export const GetRegionAtPointInputSchema = z.object({
  x: z.number().describe('Canvas X coordinate'),
  y: z.number().describe('Canvas Y coordinate'),
}).describe('Get region at point input');

export type GetRegionAtPointInput = z.infer<typeof GetRegionAtPointInputSchema>;

// Map Animation Schemas
// The engine reads fillColor OR color, plus easing (MapSystem.animateRegions);
// either is accepted.
// A keyframe may nest its values under `properties`, the shape every other
// keyframe tool takes; it is flattened rather than refused.
export const MapRegionKeyframeSchema = z.preprocess((k) => {
  if (!k || typeof k !== 'object' || Array.isArray(k)) return k;
  const { properties, ...rest } = k as Record<string, unknown>;
  return properties && typeof properties === 'object' && !Array.isArray(properties) ? { ...(properties as Record<string, unknown>), ...rest } : k;
}, z.object({
  time: z.number().describe('Time in seconds'),
  fillColor: z.string().optional().describe('Fill color at this keyframe (or color)'),
  color: z.string().optional().describe('Same as fillColor'),
  strokeColor: z.string().optional().describe('Stroke color (optional)'),
  opacity: z.number().optional().describe('Opacity 0-1 (optional)'),
  easing: z.string().optional().describe('Easing into this keyframe'),
}).refine((k) => !!(k.fillColor || k.color), { message: 'each keyframe needs fillColor (or color)', path: ['fillColor'] }))
  .describe('Map region keyframe');

export type MapRegionKeyframe = z.infer<typeof MapRegionKeyframeSchema>;

export const WaveDirectionSchema = z.enum(['horizontal', 'vertical', 'radial']).describe('Wave animation direction');

export type WaveDirection = z.infer<typeof WaveDirectionSchema>;

export const AnimateMapRegionsInputSchema = z.object({
  duration: z.number().optional().default(5).describe('Total animation duration in seconds'),
  loop: z.boolean().optional().default(true).describe('Loop the animation'),
  regions: z.record(z.string(), z.array(MapRegionKeyframeSchema)).describe('Map of region IDs to keyframe arrays'),
}).describe('Animate map regions input');

export type AnimateMapRegionsInput = z.infer<typeof AnimateMapRegionsInputSchema>;

export const AnimateMapWaveInputSchema = z.object({
  duration: z.number().optional().default(10).describe('Total wave duration in seconds'),
  loop: z.boolean().optional().default(true).describe('Loop the animation'),
  colors: z.array(z.string()).optional().describe('Colors the wave cycles through (at least 2)'),
  waveDirection: WaveDirectionSchema.optional().default('horizontal').describe('Direction of wave effect'),
  waveSpeed: z.number().positive().optional().describe('Speed of the wave (default 1)'),
}).describe('Animate map wave input: the wave runs across ALL regions of the map');

export type AnimateMapWaveInput = z.infer<typeof AnimateMapWaveInputSchema>;

export const StopMapAnimationsInputSchema = z.object({
  regions: z.array(z.string()).optional().describe('Specific region IDs to stop (omit for all)'),
  resetColors: z.boolean().optional().default(true).describe('Reset regions to default colors'),
}).describe('Stop map animations input');

export type StopMapAnimationsInput = z.infer<typeof StopMapAnimationsInputSchema>;

export const GetAnimatedMapRegionsInputSchema = z.object({}).describe('Get animated map regions input (no parameters)');

export type GetAnimatedMapRegionsInput = z.infer<typeof GetAnimatedMapRegionsInputSchema>;

// Map CSV Schemas
export const ExportMapRegionCSVInputSchema = z.object({
  includeHighlighted: z.boolean().optional().default(true).describe('Include highlight status column'),
  includeSelected: z.boolean().optional().default(true).describe('Include selection status column'),
  includeColors: z.boolean().optional().default(true).describe('Include fill/stroke color columns'),
  onlyColoured: z.boolean().optional().describe('Only the regions that have a colour of their own'),
  download: z.boolean().optional().default(false).describe('Auto-download the CSV file'),
  filename: z.string().optional().default('map-regions.csv').describe('Filename for download'),
}).describe('Export map region CSV input');

export type ExportMapRegionCSVInput = z.infer<typeof ExportMapRegionCSVInputSchema>;

export const ImportMapRegionCSVInputSchema = z.object({
  csvText: z.string().describe('CSV text content to import'),
  applyColors: z.boolean().optional().default(true).describe('Apply fill/stroke colors from CSV'),
  applyHighlight: z.boolean().optional().default(true).describe('Update highlight status from CSV'),
  applySelection: z.boolean().optional().default(true).describe('Update selection status from CSV'),
}).describe('Import map region CSV input');

export type ImportMapRegionCSVInput = z.infer<typeof ImportMapRegionCSVInputSchema>;

// Map Selection Schemas
export const SelectMapRegionsInputSchema = z.object({
  regionIds: z.array(z.string()).describe('Array of region IDs to select'),
}).describe('Select map regions input');

export type SelectMapRegionsInput = z.infer<typeof SelectMapRegionsInputSchema>;

export const DeselectMapRegionsInputSchema = z.object({
  regionIds: z.array(z.string()).optional().describe('Array of region IDs to deselect (omit for all)'),
}).describe('Deselect map regions input');

export type DeselectMapRegionsInput = z.infer<typeof DeselectMapRegionsInputSchema>;

export const GetHighlightedMapRegionsInputSchema = z.object({}).describe('Get highlighted map regions input (no parameters)');

export type GetHighlightedMapRegionsInput = z.infer<typeof GetHighlightedMapRegionsInputSchema>;

// =============================================================================
// GLOBE + WORLD TOUR SCHEMAS
// =============================================================================

export const GlobeEnableInputSchema = z.object({
  rotation: z.tuple([z.number(), z.number(), z.number()]).optional().describe('Initial rotation angles [lambda, phi, gamma]'),
  momentum: z.boolean().optional().describe('Enable momentum/inertia on drag-spin'),
  showOcean: z.boolean().optional().describe('Render the ocean sphere backdrop'),
}).describe('Enable globe (orthographic) mode input');

export type GlobeEnableInput = z.infer<typeof GlobeEnableInputSchema>;

export const GlobeRotateToInputSchema = z.object({
  lon: z.number().describe('Target longitude to rotate to face the viewer'),
  lat: z.number().describe('Target latitude to rotate to face the viewer'),
  duration: z.number().optional().describe('Animation duration in seconds (versor slerp)'),
}).describe('Rotate globe to coordinate input');

export type GlobeRotateToInput = z.infer<typeof GlobeRotateToInputSchema>;

export const GlobeSpinInputSchema = z.object({
  speed: z.number().optional().describe('Rotation speed (degrees per second)'),
  axis: z.enum(['longitude', 'latitude']).optional().describe('Axis to spin around'),
  duration: z.number().optional().describe('Spin duration in seconds (omit for continuous)'),
}).describe('Continuous globe spin input');

export type GlobeSpinInput = z.infer<typeof GlobeSpinInputSchema>;

export const WorldTourInputSchema = z.object({
  regions: z.array(z.string()).optional().describe('Region IDs to visit in order'),
  coords: z.array(z.tuple([z.number(), z.number()])).optional().describe('Coordinate stops [lon, lat][] to visit in order'),
  names: z.array(z.string()).optional().describe('A name for each stop of coords; without one, the country it lies in'),
  dwell: z.number().optional().describe('Seconds to dwell at each stop'),
  travel: z.number().optional().describe('Seconds to travel between stops'),
  tilt: z.number().optional().describe('Camera tilt applied at each stop'),
  loop: z.boolean().optional().describe('Loop the tour continuously'),
  easing: z.string().optional().describe('Easing curve for the swing between stops'),
  highlightColors: z.array(z.string()).optional().describe('Highlight colors cycled per stop'),
  showLabels: z.boolean().optional().describe('Show a label at each stop'),
  labelColor: z.string().optional().describe('Label text color'),
}).describe('World tour input (requires regions or coords)');

export type WorldTourInput = z.infer<typeof WorldTourInputSchema>;

export const StopWorldTourInputSchema = z.object({
  id: z.string().optional().describe('Tour id to stop (omit to stop all tours)'),
}).describe('Stop world tour input');

export type StopWorldTourInput = z.infer<typeof StopWorldTourInputSchema>;

export const PinToGlobeInputSchema = z.object({
  itemId: z.string().describe('ID of the canvas item to pin to the globe surface'),
  lon: z.number().describe('Longitude to pin the item at'),
  lat: z.number().describe('Latitude to pin the item at'),
  hideOnFarSide: z.boolean().optional().describe('Hide the item when its coordinate rotates to the far side'),
}).describe('Pin item to globe input');

export type PinToGlobeInput = z.infer<typeof PinToGlobeInputSchema>;

export const TourItemInputSchema = z.object({
  itemId: z.string().describe('ID of the canvas item to move along the tour'),
  regions: z.array(z.string()).optional().describe('Region IDs to tour the item across'),
  coords: z.array(z.tuple([z.number(), z.number()])).optional().describe('Coordinate stops [lon, lat][] to move the item along'),
  dwell: z.number().optional().describe('Seconds to dwell at each stop'),
  travel: z.number().optional().describe('Seconds to travel between stops'),
  loop: z.boolean().optional().describe('Loop the item tour continuously'),
  orient: z.boolean().optional().describe('Orient the item along its direction of travel'),
}).describe('Tour item along coords/regions input (requires regions or coords)');

export type TourItemInput = z.infer<typeof TourItemInputSchema>;

// =============================================================================
// TEMPLATE SCHEMAS
// =============================================================================

export const TemplateCategorySchema = z.enum([
  'social-media', 'meme', 'business', 'education', 'creative',
  'tech', 'global', 'indigenous', 'seasonal', 'masking',
  'scenes', 'diagrams', 'maps',
]).describe('Template category');

export type TemplateCategory = z.infer<typeof TemplateCategorySchema>;

export const ApplyTemplateInputSchema = z.object({
  templateId: z.string().optional().describe('Template ID to load (omit to list templates)'),
  category: TemplateCategorySchema.optional().describe('Filter templates by category'),
  listOnly: z.boolean().optional().default(false).describe('If true, only list available templates without loading'),
}).describe('Apply template input');

export type ApplyTemplateInput = z.infer<typeof ApplyTemplateInputSchema>;

// =============================================================================
// IMAGE IMPORT SCHEMAS
// =============================================================================

export const ImageMaskSchema = z.enum(['circle', 'rounded', 'hexagon', 'star']).describe('Mask shape to apply to imported image');

export type ImageMask = z.infer<typeof ImageMaskSchema>;

export const ImportImageInputSchema = z.object({
  url: z.string().describe('The image: an http(s) URL, a data: URL, or a PATH TO A LOCAL FILE (absolute, or relative to the server working directory; file:// accepted). A local file is read by the server and handed to the page as data, because a browser page cannot open file:// itself. Remote images are fetched and their failure REASON is reported — status code, refused connection, wrong content type — rather than a bare load failure.'),
  position: PositionSchema.optional().describe('Position on canvas (defaults to center)'),
  maxWidth: z.number().optional().describe('Maximum width constraint in pixels'),
  maxHeight: z.number().optional().describe('Maximum height constraint in pixels'),
  maxEdge: z.union([z.number().int().positive(), z.literal('native')]).optional().describe("The longest edge the studio STORES the image at, in px; 'native' keeps the source's full size (a large image with no transparency may still be stored as JPEG; the result says so). Default: the studio's cap (the canvas's long edge on desktop, and never below a floor of 2560 px, so a small canvas does not lower it)."),
  nativeSize: z.boolean().optional().describe('Place the image at its source footprint even if it was stored smaller.'),
  name: z.string().min(1).optional().describe('A name for the image, so a batch patch (or any tool that takes an item) can address it by name instead of its id.'),
  mask: ImageMaskSchema.optional().describe('Optional mask shape to apply to the image'),
  smoothing: z.enum(['off', 'low', 'medium', 'high']).optional().describe("Resampling when the image is scaled. 'off' = nearest-neighbour, hard pixel edges (pixel art). Default 'low'. In Chromium 'low', 'medium' and 'high' draw the same (its filter is already near the exact average, measured within 0.6 RMSE of each other), so the visible choice is 'off' or not."),
  // IMPORTSHADOW: these were not keys here, so zod stripped them and the photo
  // arrived without the shadow it was asked for. Applied the way modify_item
  // applies them, to the item that is drawn (the mask group when masked).
  ...ShadowPropertiesSchema.shape,
  opacity: z.number().min(0).max(1).optional().describe('Opacity, 0 to 1. The same as pinepaper_modify_item after the import.'),
  blendMode: z.string().optional().describe("How it composites over what is below: 'multiply', 'screen' and the other pinepaper_modify_item blend modes."),
  scale: z.number().positive().optional().describe('Multiplies the size the image was placed at: scale 2 beside maxWidth 200 draws 400 wide.'),
  rotation: z.number().finite().optional().describe('Degrees, clockwise, about the image centre: the image is placed already turned. The same as pinepaper_modify_item after the import.'),
  loop: z.union([z.boolean(), z.number().int().min(1), z.literal('forever')]).optional().describe("An animated GIF, WebP or APNG: true or 'forever' loops, false plays once and holds, n plays n times. Left out, the file's own loop count."),
  imageStart: z.number().min(0).optional().describe("An animated GIF, WebP or APNG: the scene time, in seconds, at which its first frame shows: a delay before it starts playing, not a seek into the file. Left out, 0. The reply's playback says what the studio stored."),
}).describe('Import image input');

export type ImportImageInput = z.infer<typeof ImportImageInputSchema>;

// =============================================================================
// ONTOLOGY SCHEMAS
// =============================================================================

export const AnalyzeDesignInputSchema = z.object({
  definition: z.object({}).passthrough().optional().describe('Leave out to read the open scene. Or a template or scene definition object (same shape as batch_execute operations or template definitions with id, name, category, data: {items, relations})'),
}).describe('Analyze design input');

export type AnalyzeDesignInput = z.infer<typeof AnalyzeDesignInputSchema>;

export const ValidateDesignInputSchema = z.object({
  definition: z.object({}).passthrough().optional().describe('Leave out to read the open scene. Or a template or scene definition object to validate and score'),
}).describe('Validate design input');

export type ValidateDesignInput = z.infer<typeof ValidateDesignInputSchema>;

// Semantic scene/op validator (OntologyValidator in FxTool) — distinct from
// ValidateDesign (which scores a template definition server-side). Runs in the
// browser against the live scene and returns structured diagnostics.
export const ValidateInputSchema = z.object({
  mode: z.enum(['scene', 'op']).default('scene')
    .describe("'scene' audits the whole live canvas; 'op' validates a proposed mutation before applying it"),
  op: z.object({
    kind: z.enum(['addRelation', 'create', 'modify']).describe('The kind of mutation being validated'),
    from: z.string().optional().describe('Source item id (addRelation)'),
    to: z.string().optional().describe('Target item id (addRelation)'),
    relation: z.string().optional().describe('Relation type (addRelation)'),
    params: z.record(z.string(), z.unknown()).optional().describe('Relation params (addRelation)'),
    type: z.string().optional().describe('Item type (create)'),
    id: z.string().optional().describe('Item id (modify)'),
    changes: z.record(z.string(), z.unknown()).optional().describe('Property changes (modify)'),
  }).optional().describe("Required when mode='op': the proposed mutation to validate"),
}).describe('Semantic validation input');

export type ValidateInput = z.infer<typeof ValidateInputSchema>;

export const QueryOntologyInputSchema = z.object({
  query: z.enum([
    'list_types', 'list_edges', 'list_generators', 'list_effects',
    'list_patterns', 'list_math_functions',
    'type_hierarchy', 'type_children', 'type_properties', 'animatable_properties',
    'is_subtype', 'edge_info', 'node_type', 'edge_type', 'designs', 'drawing_functions',
  ]),
  /** designs, drawing_functions: words to find; none lists the newest, or all. */
  search: z.string().max(200).optional(),
  ppType: z.string().optional(),
  itemType: z.string().optional(),
  relationName: z.string().optional(),
  typeA: z.string().optional(),
  typeB: z.string().optional(),
  category: z.string().optional(),
  includeAbstract: z.boolean().optional().default(false),
});

export type QueryOntologyInput = z.infer<typeof QueryOntologyInputSchema>;

// Capabilities query schema: discover and match capabilities across text styles, text effects, generators, deforms, relations, etc.
export const QueryCapabilitiesInputSchema = z.object({
  action: z.enum(['list', 'choose', 'coverage', 'find', 'catalogue', 'studio']).default('list')
    .describe("'list' (all capabilities or filtered by kind) · 'choose' (context/mood-weighted recommendation) · 'coverage' (breakdown of indexable capabilities) · 'find' (lookup by key) · 'catalogue' (the registries the aggregate does NOT gather — see `catalogue`) · 'studio' (which engine METHODS this studio has, so you learn what will refuse BEFORE calling it)"),
  catalogue: z.enum([
    'rig_presets', 'shader_effects', 'stroke_decorations', 'precomps', 'images',
    'segment_edit_kinds', 'shatter_orders', 'world_meshes', 'relation_presets',
  ]).optional().describe("action 'catalogue': which registry to read. These sit OUTSIDE app.getCapabilities' aggregate — that one already covers styles, effects, deforms, animations, collages, palettes, masks, maskShapes and cutouts, and 'list' reaches all of those. Use this for the ones it does not gather: rig presets, shader effects, stroke decorations, the precomp list, the image library, segment-edit kinds, shatter orders and world meshes."),
  kind: z.union([
    z.string(),
    z.array(z.string()),
  ]).optional().describe("Filter by capability kind: 'style'|'effect'|'deform'|'animation'|'generator'|'collage'|'palette'|'mask'|'cutout'|'relation'|'world3dGeometry'|'world3dPreset'|'world3dPostFX'|'world3dControls'|'world3dScale'|'world3dMultiPass'|'world3dThreeParity'"),
  mood: z.union([
    z.string(),
    z.array(z.string()),
  ]).optional().describe("For choose: target feeling ('reveal'|'triumphant'|'failure'|'calm'|'technical'|'energetic')"),
  subject: z.string().optional().describe('For choose: contextual subject keywords / prompt text to score against capability definitions'),
  avoid: z.union([
    z.string(),
    z.array(z.string()),
  ]).optional().describe('For choose: mood terms or feelings to penalize'),
  seed: z.string().optional().describe('For choose: deterministic seed string for reproducible selection'),
  key: z.string().optional().describe('For find: exact capability key to look up.'),
  query: z.string().optional().describe("An alias for `key`, because that is what callers reach for on an action named 'find'. A rejected field name is a dead end rather than a hint, so both work."),
  exclude: z.array(z.string()).optional().describe('For choose: list of capability keys to exclude from recommendation'),
  warm: z.boolean().optional()
    .describe('Load the lazy registries before answering (default true). The generator registry and the rigging/blending/deform relation rules only exist once touched, so a cold answer omits them — pass false only to re-read what is already resident, cheaply.'),
});

export type QueryCapabilitiesInput = z.infer<typeof QueryCapabilitiesInputSchema>;

// =============================================================================
// SCENE MANAGEMENT SCHEMAS
// =============================================================================

export const ManageScenesInputSchema = z.object({
  action: z.enum(['save', 'load', 'list', 'delete', 'rename', 'duplicate', 'reorder', 'info', 'export', 'import']),
  name: z.string().optional(),
  sceneId: z.string().optional(),
  transition: z.enum(['none', 'fade', 'zoom-in', 'zoom-out']).optional(),
  sceneIds: z.array(z.string()).optional(),
  scenesJson: z.string().optional(),
  merge: z.boolean().optional(),
});

export type ManageScenesInput = z.infer<typeof ManageScenesInputSchema>;

export const ScenePlaybackInputSchema = z.object({
  action: z.enum(['create_chain', 'play', 'pause', 'resume', 'stop', 'toggle_loop', 'jump']),
  sceneIds: z.array(z.string()).optional(),
  loop: z.boolean().optional(),
  autoPlay: z.boolean().optional(),
  defaultDuration: z.number().optional(),
  defaultTransition: z.enum(['none', 'fade', 'zoom-in', 'zoom-out']).optional(),
  transitionDuration: z.number().optional(),
  cutSound: z.union([z.string().min(1), z.object({ sound: z.string().min(1), gain: z.number().min(0).optional(), offset: z.number().optional() }).strict()]).optional()
    .describe("create_chain: a sound at every cut — a catalogue name, or {sound, gain?, offset? (seconds, + later / − earlier)}. The scene_cut event also fires at each cut ({from, to, time, index})."),
  enabled: z.boolean().optional(),
  index: z.number().optional(),
});

export type ScenePlaybackInput = z.infer<typeof ScenePlaybackInputSchema>;

// =============================================================================
// RELATIVE TIMING, STAGGERS, FLIP  (GSAP's vocabulary, PinePaper's engine)
// =============================================================================

// pp:TimelinePosition — saying WHEN relative to something else.
//
// The position spec is a number or one of the string forms; it stays loose on
// purpose, because the grammar is open ("intro+=0.5" names a caller's label) and
// an enum here could only ever be a stale subset of it. list_forms is the
// discoverable list.
export const SequenceInputSchema = z.object({
  action: z.enum(['place', 'resolve', 'list_forms']).default('place')
    .describe("'place' threads a run of clips, each resolved against the ones before it · 'resolve' answers a single position · 'list_forms' returns the accepted grammar with what each form means"),
  clips: z.array(z.object({
    id: z.string().optional().describe('Your own name for the clip — echoed back on the placement'),
    duration: z.number().min(0).describe('How long the clip runs, in seconds'),
    position: z.union([z.number(), z.string()]).optional()
      .describe('Where it starts. Omit to append at the end of the timeline so far.'),
    label: z.string().optional().describe('Name this moment so later clips can position against it. A label marks where the clip STARTS.'),
  })).optional().describe('place: the run of clips, in order'),
  position: z.union([z.number(), z.string()]).optional().describe('resolve: the single position spec to resolve'),
  context: z.object({
    timelineEnd: z.number().optional().describe('Where the timeline currently ends — what a bare "+=1" counts from'),
    prevStart: z.number().optional().describe('Start of the most recently added clip — what "<" means'),
    prevEnd: z.number().optional().describe('End of the most recently added clip — what ">" means'),
    insertDuration: z.number().optional().describe('Duration of the clip being placed — the basis for a "+=25%" / "-=25%" percentage'),
  }).optional().describe('resolve: what the spec is measured against'),
  labels: z.record(z.string(), z.number()).optional().describe('Named moments in seconds, addressable as "name" or "name+=0.5"'),
  startAt: z.number().optional().describe('place: where the run begins (default 0)'),
});

export type SequenceInput = z.infer<typeof SequenceInputSchema>;

// pp:Stagger — the shape of a delay across many items.
const StaggerOptsSchema = z.object({
  // `each` and `amount` are ALTERNATIVES, not a pair: each fixes the gap between
  // neighbours so more items make a longer sequence; amount fixes the total so
  // more items crowd together.
  each: z.number().min(0).optional().describe('Seconds between neighbours (default 0.1). More items ⇒ a longer sequence.'),
  amount: z.number().min(0).optional().describe('Total seconds for the WHOLE run, split among the items. Overrides each — more items ⇒ they crowd together.'),
  from: z.union([
    z.enum(['start', 'end', 'center', 'edges', 'random']),
    z.number(),
    z.array(z.number()).length(2),
  ]).optional().describe("Where the stagger begins: a named origin, an item index, or [fx, fy] fractions for a grid ([0.5, 0.5] is the centre)."),
  grid: z.array(z.number()).length(2).optional().describe('[rows, columns] for a 2D stagger. Items are read row-major.'),
  axis: z.enum(['x', 'y']).optional().describe('Restrict a grid stagger to one axis.'),
  ease: z.enum(['linear', 'easeIn', 'easeOut', 'easeInOut', 'easeInCubic', 'easeOutCubic']).optional()
    .describe("Curve that distributes the START TIMES — not the items' own animation curve."),
  seed: z.number().optional().describe("from: 'random' — same seed, same shuffle (default 1)."),
});

export const StaggerInputSchema = z.object({
  action: z.enum(['apply', 'preview', 'list_origins']).default('apply')
    .describe("'apply' writes the delays onto real items · 'preview' returns the delays for a count without touching the canvas · 'list_origins' names the origins"),
  itemIds: z.array(z.string()).optional().describe('apply: registry ids IN THE ORDER the stagger should follow (row-major for a grid)'),
  count: z.number().int().min(0).optional().describe('preview: how many items to compute delays for'),
  opts: StaggerOptsSchema.optional().describe('Shape of the stagger'),
});

export type StaggerInput = z.infer<typeof StaggerInputSchema>;

// pp:Pattern — many items moved by ONE stored declaration, not per-item keyframes (FxTool js/core/Patterns.js).
export const PatternMembersSchema = z.union([
  z.array(z.string()).describe('ids or names, in order'),
  z.object({
    ids: z.array(z.string()).optional().describe('registry ids, in order'),
    names: z.union([z.string(), z.array(z.string())]).optional().describe("names; '*' matches any run of characters ('strip-*')"),
    tag: z.string().optional().describe('every item carrying this tag'),
  }),
]);
export const PatternInputSchema = z.object({
  action: z.enum(['create', 'modify', 'remove', 'list', 'get']).describe("'create' a pattern · 'modify' its params, members or window · 'remove' it (members go back) · 'list' every pattern · 'get' one and the items it holds"),
  id: z.string().optional().describe('the pattern\'s name; required except for list'),
  kind: z.enum(PATTERN_KINDS).optional().describe('create: phase_wave (members wave, each a phase later), stagger (each member\'s animationDelay, derived), ring / orbit (members spaced round a turning circle)'),
  members: PatternMembersSchema.optional().describe('create/modify: which items, by ids, names (globs) or a tag'),
  params: z.record(z.string(), z.unknown()).optional().describe("phase_wave: { property: 'y'|'x'|'rotation'|'opacity', amplitude, period (s per cycle), wavelength (members per cycle), phase } · stagger: { step (s), start (s), order: index|reverse|center|edges } · ring / orbit: { center: [x, y] or {x, y}, target (an item the centre follows), radius (px), period (s per turn), phase (radians), direction: 1|-1|'ccw' }"),
  window: z.object({
    from: z.number().optional(),
    to: z.number().optional(),
    startTime: z.number().optional(),
    endTime: z.number().optional(),
  }).nullable().optional().describe('phase_wave, ring, orbit: when it plays, scene seconds; time counts from `from` (or `startTime`)'),
});
export type PatternInput = z.infer<typeof PatternInputSchema>;

// pp:Flip — a transition DERIVED from a change rather than described.
export const FlipInputSchema = z.object({
  action: z.enum(['record', 'apply']).default('record')
    .describe("'record' captures where things are NOW · 'apply' animates from that record to wherever they have since been moved"),
  itemIds: z.array(z.string()).optional()
    .describe('record: which items to capture (defaults to everything on the item layer, which is the usual case for a re-layout)'),
  duration: z.number().min(0).optional().describe('apply: seconds the transition runs (engine default)'),
  easing: z.enum(ENGINE_EASING_NAMES).optional().describe('apply: named easing for the generated keyframes (default easeInOut)'),
  enter: z.enum(FLIP_ENTRANCES).optional().describe('apply: how an item that appeared during the change comes in: fade (default), scale (grows from nothing), or none (it is there at once)'),
  stagger: StaggerOptsSchema.optional().describe("apply: stagger the transition across the items, in the items' own order"),
});

export type FlipInput = z.infer<typeof FlipInputSchema>;

// Scene graph: interactive multi-node story/quiz state graphs (cards, answers, mutex, event wiring)
//
// The node and opts fields below mirror what the engine's compiler actually
// reads (js/core/SceneGraph.js). zod strips unknown keys, so a field missing
// here is not "passed through" — it is silently dropped on the way to an engine
// that would have honoured it. `next`, `duration`, `outcome` and `subject` were
// each unreachable for that reason.
const SceneGraphNodeSchema = z.object({
  id: z.string().describe('Unique node id (e.g., "q1", "win", "lose")'),
  prompt: z.string().optional().describe('Prompt or headline text for question cards'),
  text: z.string().optional().describe('Text for message/end cards'),
  kind: z.enum(['node', 'card', 'end']).optional()
    .describe("'node'/'card' (question or content) or 'end' (terminal/outcome). Anything that is not 'end' is a card."),
  answers: z.array(z.object({
    text: z.string().describe('Answer button text'),
    correct: z.boolean().optional().describe('Whether this is the correct answer (increments score when scoreItemId given)'),
    to: z.string().min(1).describe('Destination node id when clicked'),
  })).optional().describe('Interactive answer choices (for question cards)'),
  next: z.string().min(1).optional()
    .describe('Unconditional destination — a linear story beat that auto-advances instead of waiting for a click. Use INSTEAD of answers, not alongside a lone fake button.'),
  duration: z.number().positive().optional()
    .describe('Seconds this card holds before `next` fires (default 3). Ignored without `next`.'),
  outcome: z.enum(['win', 'lose']).optional()
    .describe('Force the outcome of a terminal node. Without it the engine infers win/lose from the wording, which only works in English.'),
});

export const SceneGraphInputSchema = z.object({
  action: z.enum(['create', 'validate']).default('create')
    .describe("'create' builds the graph on the canvas · 'validate' runs the same check WITHOUT drawing anything, returning errors, warnings, unreachable nodes and cycles"),
  graph: z.object({
    start: z.string().optional().describe('Node id of the initial active card (defaults to the first node)'),
    nodes: z.array(SceneGraphNodeSchema).min(1).describe('Array of scene graph nodes'),
  })
    // Structural integrity, checked HERE because in code mode there is no engine
    // to catch it: the snippet is handed to the caller and fails silently later.
    // Duplicate ids in particular are invisible engine-side — `indexNodes` keys a
    // Map by id, so the second node quietly replaces the first.
    .superRefine((graph, ctx) => {
      const seen = new Set<string>();
      graph.nodes.forEach((node, i) => {
        if (seen.has(node.id)) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: ['nodes', i, 'id'],
            message: `duplicate node id "${node.id}" — the later node silently replaces the earlier one`,
          });
        }
        seen.add(node.id);
      });

      const has = (id: string) => seen.has(id);
      if (graph.start !== undefined && !has(graph.start)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['start'],
          message: `start node "${graph.start}" does not exist`,
        });
      }

      graph.nodes.forEach((node, i) => {
        (node.answers || []).forEach((answer, a) => {
          if (!has(answer.to)) {
            ctx.addIssue({
              code: z.ZodIssueCode.custom,
              path: ['nodes', i, 'answers', a, 'to'],
              message: `node "${node.id}" points at "${answer.to}", which does not exist — clicking it would do nothing`,
            });
          }
        });
        if (node.next !== undefined && !has(node.next)) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: ['nodes', i, 'next'],
            message: `node "${node.id}" advances to "${node.next}", which does not exist`,
          });
        }
        // Mirrors the engine's own refusal: a non-terminal card with no edge is
        // a dead end the player can never leave.
        if (node.kind !== 'end' && !node.answers?.length && node.next === undefined) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: ['nodes', i],
            message: `node "${node.id}" is not terminal but has no way out — give it answers, a next, or kind: 'end'`,
          });
        }
      });
    })
    .describe('The declarative scene graph definition'),
  opts: z.object({
    width: z.number().optional().describe('Layout width (defaults to view width or canvas width)'),
    height: z.number().optional().describe('Layout height (defaults to view height or canvas height)'),
    centerX: z.number().optional().describe('Center X position for card stack'),
    centerY: z.number().optional().describe('Center Y position for card stack'),
    groupName: z.string().optional().describe('Prefix / seed namespace for generated IDs and effect selection'),
    scoreItemId: z.string().optional().describe('Optional scoreboard text item id to increment on correct answers'),
    subject: z.string().optional()
      .describe("Extra context folded into each card's text-effect selection — the theme of the piece, e.g. 'space exploration'."),
    plain: z.boolean().optional().describe('Opt out of rich effects/entrances for a bare structural graph'),
    style: z.object({
      panelColor: z.string().optional().describe('Background panel fill color (default #1E1B4B)'),
      textColor: z.string().optional().describe('Headline/prompt text color (default #F8FAFC)'),
      answerColor: z.string().optional().describe('Answer text color (default #93C5FD)'),
      headlineSize: z.number().optional().describe('Font size for headline/prompt (default 34)'),
      bodySize: z.number().optional().describe('Font size for body/answers (default 24)'),
    }).optional().describe('Visual styling options for generated cards and text'),
  }).optional().describe('Layout, style, and scoring options'),
});

export type SceneGraphInput = z.infer<typeof SceneGraphInputSchema>;

// =============================================================================
// SELECTION, TRANSFORM & HISTORY TOOLS
// =============================================================================

export const SelectionInputSchema = z.object({
  action: z.enum(['select', 'select_all', 'deselect_all', 'get', 'delete_selected']),
  itemIds: z.array(z.string()).optional(),
  mode: z.enum(['replace', 'add', 'remove']).optional(),
});
export type SelectionInput = z.infer<typeof SelectionInputSchema>;

export const TransformInputSchema = z.object({
  // 'fit' scales + centres an item to the EXPORT FRAME. It lives here rather
  // than on pinepaper_media because it is a transform and applies to any item —
  // but video is the case that forced it: an uploaded clip landed at native
  // size, so a 640x360 source filled one ninth of a 1920x1080 canvas and there
  // was no agent-reachable way to size it.
  action: z.enum(['nudge', 'flip', 'reorder', 'fit']),
  itemId: z.string().optional(),
  dx: z.number().optional(),
  dy: z.number().optional(),
  direction: z.enum(['horizontal', 'vertical']).optional(),
  order: z.enum(['bringToFront', 'sendToBack', 'moveUp', 'moveDown']).optional(),
  /** 'contain' (default) fits inside the frame; 'cover' fills it, cropping overflow. */
  mode: z.enum(['contain', 'cover']).optional(),
});
export type TransformInput = z.infer<typeof TransformInputSchema>;

// ─── agent surface for the Tier-2 engine features ──────────────────────────
//
// Eleven modules landed in js/core/ with PinePaper facades and NO way for an
// agent to reach any of them. These are grouped by subject with an `action`
// discriminator rather than split into ~30 verb-per-tool entries: the tool
// count is already the thing the consolidation backlog complains about, and
// `pinepaper_media` / `pinepaper_transform` set the precedent.

export const BrandKitInputSchema = z.object({
  /** 'plan' reports what WOULD change without touching the scene. 'from_url' reads a site into a proposed kit. 'load'/'save' read/write pinepaper.kit.md or pinepaper.kit.json. */
  action: z.enum(['plan', 'apply', 'from_url', 'set', 'get', 'clear', 'load', 'save']),
  url: z.string().url().optional().describe("from_url: the product's site (http/https). Read in an isolated browser context: the studio is not navigated."),
  screenshots: z.number().int().min(1).max(6).optional().describe('from_url: screenshots taken down the page (default 3).'),
  path: z.string().optional().describe('load/save: file path (relative to project/export folder). Default discovery: pinepaper.kit.md, pinepaper.kit.json, DESIGN.md, design.md.'),
  format: z.enum(['md', 'json']).optional().describe('save: md (pinepaper.kit.md, default) or json (pinepaper.kit.json).'),
  notes: z.string().max(8000).optional().describe('save: Markdown motion, pacing, and brand rules written under the YAML frontmatter.'),
  apply: z.boolean().optional().describe('load: true applies to existing canvas items; default sets the active brand for new items and drawings.'),
  kit: z.object({
    name: z.string(),
    colors: z.object({
      primary: z.string(),
      secondary: z.string().optional(),
      accent: z.string().optional(),
      background: z.string().optional(),
      text: z.string().optional(),
    }),
    fonts: z.object({
      heading: z.string().optional(),
      body: z.string().optional(),
    }).optional(),
    logo: z.string().optional(),
    motion: z.string().optional(),
    radius: z.number().finite().min(0).optional(),
  }).optional(),
  selectionOnly: z.boolean().optional(),
})
  .refine((v) => !['plan', 'apply', 'set', 'save'].includes(v.action) || !!v.kit, { message: 'plan, apply, set and save require kit (from_url proposes one; load reads from disk)', path: ['kit'] })
  .refine((v) => v.action !== 'from_url' || (!!v.url && /^https?:\/\//i.test(v.url)), { message: 'from_url requires an http(s) url', path: ['url'] });
export type BrandKitInput = z.infer<typeof BrandKitInputSchema>;

/** The studio's ComponentSystem PROP_TYPES and OVERRIDABLE. */
export const COMPONENT_PROP_TYPES = ['string', 'number', 'boolean', 'color', 'enum'] as const;
export const COMPONENT_OVERRIDABLE = ['content', 'fillColor', 'strokeColor', 'visible', 'opacity', 'fontSize'] as const;

export const ComponentInputSchema = z.object({
  action: z.enum(['define', 'list', 'instantiate', 'set_override', 'set_props', 'sync', 'update_from_instance', 'detach']),
  itemIds: z.array(z.string()).optional(),
  componentId: z.string().optional(),
  instanceId: z.string().optional(),
  name: z.string().optional(),
  position: z.object({ x: z.number(), y: z.number() }).optional(),
  /** Per-part override: which part of the component, which property, what value. */
  componentKey: z.string().optional(),
  prop: z.string().optional(),
  value: z.unknown().optional(),
  overrides: z.record(z.string(), z.unknown()).optional(),
  /**
   * define: the prop schema, { name: { type?, default?, values?, min?, max?, bind } } — bind is { componentKey, property } or a
   * list of them, and is what makes a prop change anything. instantiate / set_props: values, { name: value }.
   */
  props: z.record(z.string(), z.unknown()).optional(),
  /** define: { variantName: { props?: { name: value }, overrides?: { componentKey: { property: value } } } }. */
  variants: z.record(z.string(), z.record(z.string(), z.unknown())).optional(),
  /** Active variant name (instantiate / set_props). */
  variant: z.string().optional(),
  /** Slot mappings (define: slot -> componentKey; instantiate: slot -> text or property patch). */
  slots: z.record(z.string(), z.unknown()).optional(),
}).superRefine((v, ctx) => {
  // The studio accepts a prop with no bind, and a variant whose keys are not props/overrides, and then applies them to
  // nothing while the call succeeds. Shapes are checked here so that cannot happen in silence.
  if (v.action !== 'define') return;
  const bad = (path: (string | number)[], message: string) => ctx.addIssue({ code: 'custom', path, message });
  for (const [name, spec] of Object.entries(v.props ?? {})) {
    if (!spec || typeof spec !== 'object' || Array.isArray(spec)) { bad(['props', name], `prop "${name}" must be an object: { type?, default?, values?, min?, max?, bind: { componentKey, property } }`); continue; }
    const o = spec as Record<string, unknown>;
    const stray = ['target', 'prop', 'enum', 'key', 'property', 'componentKey'].filter((k) => k in o);
    if (stray.length) bad(['props', name], `prop "${name}": ${stray.join(', ')} ${stray.length > 1 ? 'are' : 'is'} not read. Say where it goes with bind: { componentKey, property }${'enum' in o ? ", and an enum's choices with values: [...]" : ''}.`);
    const type = o.type ?? 'string';
    if (!(COMPONENT_PROP_TYPES as readonly unknown[]).includes(type)) bad(['props', name, 'type'], `prop "${name}": type is one of ${COMPONENT_PROP_TYPES.join(', ')}`);
    if (type === 'enum' && !(Array.isArray(o.values) && o.values.length)) bad(['props', name, 'values'], `enum prop "${name}" needs values: [...]`);
    const binds = Array.isArray(o.bind) ? o.bind : o.bind === undefined ? [] : [o.bind];
    if (!binds.length) bad(['props', name, 'bind'], `prop "${name}" has no bind, so it would change nothing. bind: { componentKey: 'ck_1', property: 'content' } (keys come from list or instantiate parts).`);
    binds.forEach((b, i) => {
      const t = b as Record<string, unknown> | null;
      if (!t || typeof t.componentKey !== 'string' || typeof t.property !== 'string') bad(['props', name, 'bind', i], `prop "${name}": each bind is { componentKey: string, property: string }`);
      else if (!(COMPONENT_OVERRIDABLE as readonly string[]).includes(t.property)) bad(['props', name, 'bind', i], `prop "${name}": property "${t.property}" cannot be bound; one of ${COMPONENT_OVERRIDABLE.join(', ')}`);
    });
  }
  for (const [name, preset] of Object.entries(v.variants ?? {})) {
    const extra = Object.keys(preset).filter((k) => k !== 'props' && k !== 'overrides');
    if (extra.length) bad(['variants', name], `variant "${name}": ${extra.join(', ')} ${extra.length > 1 ? 'are' : 'is'} not read. A variant is { props?: { ${extra[0]}: … }, overrides?: { componentKey: { property: value } } }.`);
  }
});
export type ComponentInput = z.infer<typeof ComponentInputSchema>;

export const ArtboardInputSchema = z.object({
  action: z.enum(['list_presets', 'set', 'set_constraints']),
  preset: z.string().optional(),
  width: z.number().optional(),
  height: z.number().optional(),
  itemId: z.string().optional(),
  horizontal: z.string().optional(),
  vertical: z.string().optional(),
});
export type ArtboardInput = z.infer<typeof ArtboardInputSchema>;

export const CommentInputSchema = z.object({
  action: z.enum(['add', 'list', 'resolve', 'delete']),
  id: z.string().optional(),
  text: z.string().optional(),
  author: z.string().optional(),
  /** Anchor: an item, a point, a moment — at least one is required by the engine. */
  itemId: z.string().optional(),
  x: z.number().optional(),
  y: z.number().optional(),
  time: z.number().optional(),
  resolved: z.boolean().optional(),
  includeResolved: z.boolean().optional(),
});
export type CommentInput = z.infer<typeof CommentInputSchema>;

export const ProvenanceInputSchema = z.object({
  action: z.enum(['get', 'lineage', 'dependents', 'record']),
  itemId: z.string(),
  // GENERATED (LINEAGE_KINDS), so the kinds and the default are the engine's own.
  kind: z.enum(LINEAGE_KINDS).optional().describe('record: how the item came from sourceRef (default derivedFrom).'),
  sourceRef: z.string().optional(),
  meta: z.record(z.string(), z.unknown()).optional(),
});
export type ProvenanceInput = z.infer<typeof ProvenanceInputSchema>;

/**
 * The stitches the thread medium publishes — ONE list, because it had four copies.
 *
 * Mirrors FxTool's `STITCH_OPS` in js/core/ThreadPainting.js — ENFORCED BY
 * src/__tests__/unit/preflight-gate-parity.test.ts against the fixture
 * src/__tests__/fixtures/engine-stitches.txt, both directions, with a
 * guard-the-guard that plants a seventh stitch and asserts the comparison
 * fails. A parity claim that cites the test enforcing it is checkable in one
 * command. The table is
 * vocabulary `applyThreadPainting` dispatches on; it refuses an unknown name
 * rather than falling through to a default fill.
 *
 * Separate copies of this list (Zod enums and their JSON mirrors) drift apart,
 * leaving one tool unable to ask for stitches another can, so it is declared
 * once here and spread everywhere it is needed.
 */
// The stitches the studio dispatches: generated from ThreadPainting.js STITCH_OPS (scripts/sync-engine-lists.mjs).
export const THREAD_STITCHES = ENGINE_STITCHES;

export const SceneDiffInputSchema = z.object({
  /** 'history' compares two undo states; 'version' compares live vs a saved version. */
  action: z.enum(['history', 'version']),
  indexA: z.number().optional(),
  indexB: z.number().optional(),
  versionId: z.string().optional(),
});
export type SceneDiffInput = z.infer<typeof SceneDiffInputSchema>;

export const ComposeInputSchema = z.object({
  action: z.enum(['list_patterns', 'list_treatments', 'list_reveals', 'list_styles', 'apply', 'set_treatment']),
  /** Pattern key from list_patterns. Each declares the slot count it accepts. */
  pattern: z.string().optional(),
  /** Items IN SLOT ORDER — the order is the composition, not a detail. */
  itemIds: z.array(z.string()).optional(),
  treatment: z.string().optional(),
  /** Composition root, returned by apply. Required for set_treatment. */
  rootId: z.string().optional(),
  /** Skip compiling the camera track; arrange only. */
  applyCamera: z.boolean().optional(),
  loop: z.boolean().optional(),
  /** Override individual craft ratios (gutter, margin, …). Fractions of the short canvas edge. */
  craft: z.record(z.string(), z.number()).optional(),
  /** Temporal reveal key from list_reveals — items arriving over time is what makes it a clip. */
  reveal: z.string().nullable().optional(),
  /** Reveal tuning: { duration, beat, fade, beats: number[] } — explicit beats sync cuts to audio. */
  revealOptions: z.record(z.string(), z.unknown()).optional(),
  /** Visual style bundle from list_styles (treatments + spacing + motion defaults). */
  style: z.string().optional(),
  /** Content for the pattern's own TEXT slots (headline, caption…), in slot order. */
  text: z.array(z.string()).optional(),
  /** SVG markup for the pattern's VECTOR slots (badge, logo mark), in slot order. */
  assets: z.array(z.string()).optional(),
  /** Audio source to beat-sync the reveal to; onsets are detected and recorded on the graph. */
  audio: z.string().optional(),
  /** With audio: snap to an even tempo grid instead of raw onsets. */
  grid: z.boolean().optional(),
  /**
   * WHICH DESIGN LANGUAGE. Resolves the craft — gutter, margin, hue budget,
   * type scale, alignment discipline — so those move together instead of being
   * chosen one at a time. A default, not a handcuff: an explicit `craft` still
   * wins. naive | playful | poster | editorial | technical.
   */
  register: z.string().optional().describe('Design register — naive, playful, poster, editorial, technical. Sets the craft; an explicit `craft` still overrides it.'),
  level: z.number().int().min(1).max(4).optional().describe('Craft level 1-4 WITHIN the register (sketch, competent, refined, art-directed). Climbing never widens a budget — restraint is the direction of craft.'),
  /**
   * WHAT MAKES THE MARKS. Only media a whole composition can be rendered in
   * are accepted: `vector` (what composing already produces) and `thread`
   * (needlepainting, stitched after the arrangement). The rest are refused
   * with the medium's own reason rather than composed as flat shapes in its
   * colours.
   */
  medium: z.enum(['vector', 'thread']).optional().describe("Render the composition in a medium. 'thread' stitches every closed path; photographs and text CANNOT be stitched and come back in `medium.skipped` with the reason, so read that count — a composition can render completely and be entirely unstitched."),
  stitch: z.enum(THREAD_STITCHES).optional().describe('Which stitch, when medium is thread. Default longAndShort. The same six pinepaper_design_medium offers — call its list_stitches for each one.'),
  stitchBudget: z.number().int().min(200).max(20000).optional().describe('Total marks across the composition (default 6000). The stitch is scaled to fit rather than the fill being truncated — a half-stitched shape looks broken, coarser thread does not.'),
});
export type ComposeInput = z.infer<typeof ComposeInputSchema>;

export const AudioBeatsInputSchema = z.object({
  action: z.enum(['analyze', 'animate_to_beat']),
  /** Asset id, data URL or URL. Required for analyze; optional if beats are supplied. */
  source: z.string().optional(),
  itemId: z.string().optional(),
  beats: z.array(z.number()).optional(),
  /** Even pulse from the detected tempo instead of the raw onsets. */
  grid: z.boolean().optional(),
  property: z.string().optional(),
  base: z.number().optional(),
  accent: z.number().optional(),
  decay: z.number().optional(),
  sensitivity: z.number().optional(),
  minGap: z.number().optional(),
});
export type AudioBeatsInput = z.infer<typeof AudioBeatsInputSchema>;

// ACCESSIBILITY CHECK: text contrast (WCAG 1.4.3) and flashing (2.3.1).
export const AccessibilityCheckInputSchema = z.object({
  checks: z.array(z.enum(['contrast', 'flash'])).min(1).optional().describe("Which checks (default both)."),
  duration: z.number().positive().max(120).optional().describe('Seconds to look at (default: the scene\'s own length, up to 60; 5 when nothing in it ends).'),
  fps: z.number().int().min(10).max(60).optional().describe('flash: samples per second (default 20; a flash rate is only seen below half of it).'),
});
export type AccessibilityCheckInput = z.infer<typeof AccessibilityCheckInputSchema>;

// QUERY MUTATIONS (plan C5a): a property's keyframe series.
export const QueryMutationsInputSchema = z.object({
  itemId: z.string().min(1),
  property: z.string().min(1).optional().describe('One property; all animated properties when omitted.'),
  range: z.tuple([z.number().min(0), z.number().min(0)]).optional().describe('[from, to] seconds.'),
  fps: z.number().positive().max(240).optional().describe('For the frame numbers (default 30).'),
});

// RENDER BATCH (data-driven creative): one scene, many rows, one export per
// row. The handler runs each row through modify_item / template_params and
// then agent_export, so every per-tool check applies to every row.
export const RenderBatchRowSchema = z.object({
  id: z.string().min(1).max(64).optional().describe('A name for this row, echoed in its result.'),
  changes: z.record(z.string(), z.record(z.string(), z.unknown())).optional().describe('itemId → properties, applied with modify_item (content, fillColor, fit, …).'),
  template: z.object({ templateId: z.string().min(1), params: z.record(z.string(), z.unknown()) }).optional().describe('Apply a template\'s params (template_params apply).'),
}).refine((r) => r.changes !== undefined || r.template !== undefined, { message: 'a row needs changes and / or template.' });

export const RenderBatchInputSchema = z.object({
  allowStaleBuild: allowStaleBuildField,
  rows: z.array(RenderBatchRowSchema).min(1).max(100).describe('One entry per creative (max 100).'),
  export: z.record(z.string(), z.unknown()).describe('agent_export options used for every row (format, platform, quality, duration, ad, …). With outputPath each row gets a file of its own: the row id, or its number, goes before the extension.'),
  estimateOnly: z.boolean().optional().describe('Validate the rows and return the plan without rendering.'),
});
export type RenderBatchInput = z.infer<typeof RenderBatchInputSchema>;

export const TemplateParamsInputSchema = z.object({
  action: z.enum(['get', 'apply']),
  templateId: z.string(),
  params: z.record(z.string(), z.unknown()).optional(),
});
export type TemplateParamsInput = z.infer<typeof TemplateParamsInputSchema>;

export const HistoryInputSchema = z.object({
  action: z.enum(['undo', 'redo', 'get_state']),
});
export type HistoryInput = z.infer<typeof HistoryInputSchema>;

// =============================================================================
// IMAGE PROCESSING TOOLS
// =============================================================================

export const ImageFilterInputSchema = z.object({
  action: z.enum(['apply', 'chain', 'analyze_palette', 'recolor_palette']),
  itemId: z.string(),
  filterName: z.string().optional(),
  params: z.record(z.string(), z.unknown()).optional(),
  filters: z.array(z.object({
    name: z.string(),
    params: z.record(z.string(), z.unknown()).optional(),
  })).optional(),
  // analyze_palette / recolor_palette (GPU path)
  maxSwatches: z.number().int().positive().max(32).optional().describe('analyze_palette: swatch count cap (default 8).'),
  mapping: z.union([
    z.array(z.object({ from: z.string(), to: z.string() })),
    z.record(z.string(), z.string()),
  ]).optional().describe("recolor_palette: {from,to}[] or {'#old':'#new'} — colours swap, shading survives."),
  amount: z.number().min(0).max(1).optional().describe('recolor_palette: blend 0–1.'),
  preserveShading: z.number().min(0).max(1).optional().describe('recolor_palette: how much of the original luminance detail survives (default 1).'),
}).superRefine((v, ctx) => {
  // paletteMap's swatches are {from, to} pairs. A list of colours would match nothing, the studio would pass the
  // image through, and the reply would say success.
  const check = (name: string | undefined, params: Record<string, unknown> | undefined, path: (string | number)[]) => {
    if (name !== 'paletteMap' || !params || params.swatches === undefined) return;
    const sw = params.swatches;
    const ok = Array.isArray(sw) && sw.length > 0 && sw.every((p) => !!p && typeof p === 'object' && typeof (p as { from?: unknown }).from === 'string' && typeof (p as { to?: unknown }).to === 'string');
    if (!ok) ctx.addIssue({ code: 'custom', path: [...path, 'swatches'], message: 'paletteMap swatches are {from, to} pairs, e.g. [{ from: "#1e40af", to: "#16a34a" }]: a plain list of colours matches nothing and leaves the image unchanged. For a {"#old": "#new"} map use action recolor_palette with mapping.' });
  };
  if (v.action === 'apply') check(v.filterName, v.params, ['params']);
  if (v.action === 'chain') (v.filters || []).forEach((f, i) => check(f.name, f.params, ['filters', i, 'params']));
});
export type ImageFilterInput = z.infer<typeof ImageFilterInputSchema>;

export const LassoInputSchema = z.object({
  action: z.enum(['cut', 'activate', 'apply']),
  itemId: z.string().optional(),
  points: z.array(z.union([
    z.tuple([z.number(), z.number()]),
    z.object({ x: z.number(), y: z.number() }),
  ])).optional(),
  keepOriginal: z.boolean().optional(),
});
export type LassoInput = z.infer<typeof LassoInputSchema>;

export const CutoutStyleInputSchema = z.object({
  action: z.enum(['apply', 'list']),
  itemId: z.string().optional(),
  preset: z.string().optional(),
  options: z.record(z.string(), z.unknown()).optional(),
});
export type CutoutStyleInput = z.infer<typeof CutoutStyleInputSchema>;

// =============================================================================
// COMPOSITION & VIEW TOOLS
// =============================================================================

export const PrecompInputSchema = z.object({
  action: z.enum(['create', 'add', 'remove']),
  itemIds: z.array(z.string()).optional(),
  name: z.string().optional(),
  loop: z.boolean().optional(),
  duration: z.number().optional(),
  precompId: z.union([z.string(), z.number()]).transform(String).optional().describe('The id create returned. Accepts a number too: the engine mints numeric ids, so an id straight out of create is accepted on the way back in.'),
  itemId: z.string().optional(),
});
export type PrecompInput = z.infer<typeof PrecompInputSchema>;

export const ListGeneratorsInputSchema = z.object({
  generatorName: z.string().optional(),
  category: z.string().optional(),
});

export const BackgroundInputSchema = z.object({
  action: z.enum(['set', 'clear', 'get']),
  mode: z.enum(['color', 'pattern', 'generator']).optional(),
  // Background route: a string that is not a colour is refused rather than drawn black.
  color: SolidColorSchema.optional(),
  pattern: z.string().optional(),
  generator: z.string().optional(),
  generatorParams: z.record(z.string(), z.unknown()).optional(),
});
export type BackgroundInput = z.infer<typeof BackgroundInputSchema>;

// =============================================================================
// CANVAS QUERY TOOLS
// =============================================================================

export const QueryInputSchema = z.object({
  action: z.enum(['get_by_id', 'hit_test', 'is_empty']),
  itemId: z.string().optional(),
  x: z.number().optional(),
  y: z.number().optional(),
  all: z.boolean().optional(),
  tolerance: z.number().optional(),
});
export type QueryInput = z.infer<typeof QueryInputSchema>;

// =============================================================================
// DEFORMATION TOOLS
// =============================================================================

export const DeformInputSchema = z.object({
  action: z.enum(['apply', 'trigger', 'remove']),
  itemId: z.string().optional(),
  preset: z.enum([
    'fold', 'squeeze', 'squash', 'pinch', 'bulge', 'twist',
    'ripple', 'wave', 'breathe', 'melt', 'shear', 'inflate', 'wobble', 'fluid_bleed',
  ]).optional(),
  frequency: z.number().optional(),
  amplitude: z.number().min(0).max(1).optional(),
  phase: z.enum(['sin', 'blink', 'linear', 'pingpong', 'once', 'elastic', 'heartbeat', 'stepped']).optional(),
  loop: z.boolean().optional(),
  axis: z.enum(['horizontal', 'vertical']).optional(),
  turns: z.number().optional(),
  waves: z.number().optional(),
  maxDisplacement: z.number().optional(),
  speed: z.number().optional(),
  steps: z.number().optional(),
});
export type DeformInput = z.infer<typeof DeformInputSchema>;

// Procedural Hand-Drawn Canvas Animation (Sketchy, Wobble, Stop-Motion, Reveal)
export const HandDrawnInputSchema = z.object({
  itemId: z.string().optional().describe('Target item ID (defaults to active selection)'),
  style: z.enum(['sketchy', 'reveal', 'ink_reveal', 'wobble', 'stop_motion']).optional().describe("Hand-drawn style (default 'sketchy'). wobble and stop_motion are refused with the pinepaper_design_medium call that does it"),
  mode: z.enum(['sketchy', 'reveal', 'ink_reveal', 'wobble', 'stop_motion']).optional().describe('Alias for style'),
  roughness: z.number().optional().default(2).describe('Noise magnitude in pixels (default: 2)'),
  bowing: z.number().optional().default(1).describe('Line bowing curve handle factor (default: 1)'),
  fps: z.number().optional().describe('wobble/stop_motion: the boil rate handed to pinepaper_design_medium (default: 12)'),
  posterizeFps: z.number().optional().describe('Alias for fps'),
  seed: z.number().optional().default(1).describe('PRNG seed for deterministic vertex displacement (default: 1)'),
  duration: z.number().positive().optional().describe('reveal: seconds to draw the stroke on (default: 2)'),
});
export type HandDrawnInput = z.infer<typeof HandDrawnInputSchema>;

// Pen figures: app.createFigure builds the ink and a pen and
// joins them with draws_figure; the catalogue is the engine's (app.listFigures).
export const PenFigureInputSchema = z.object({
  action: z.enum(['create', 'list']).optional().describe("'create' (default) draws a figure; 'list' returns the catalogue: id, title and kind."),
  figure: z.union([z.string(), z.record(z.string(), z.unknown())]).optional().describe("create: a catalogue id from action 'list' (e.g. 'lorenz', 'lissajous', 'hilbert', 'harmonograph'), or an inline figure spec object."),
  box: z.object({ x: z.number(), y: z.number(), width: z.number().positive(), height: z.number().positive() }).strict().optional().describe('Where to draw, in canvas px (default: the whole canvas). The figure is fitted by one uniform scale.'),
  margin: z.number().min(0).max(0.45).optional().describe('Fraction of the box left clear (default 0.06).'),
  duration: z.number().positive().optional().describe('Seconds the pen takes for the whole figure, pen-up travel included (default 6).'),
  delay: z.number().min(0).optional().describe('Seconds before the pen starts (default 0).'),
  loop: z.boolean().optional().describe('Draw the figure again after it finishes (default false: it stays drawn).'),
  pen: z.boolean().optional().describe('false: the ink only, fully drawn, no pen and no animation (default true).'),
  strokeColor: z.string().optional().describe("Ink colour (default '#1e293b')."),
  penColor: z.string().optional().describe("Pen tip colour (default '#e11d48')."),
  strokeWidth: z.number().positive().optional().describe('Ink width in px (default 2).'),
}).strict();
export type PenFigureInput = z.infer<typeof PenFigureInputSchema>;

// =============================================================================
// SPRITE SHEET TOOLS
// =============================================================================

export const SpriteSheetInputSchema = z.object({
  allowStaleBuild: allowStaleBuildField,
  action: z.enum(['generate', 'play', 'export']),
  skeletonId: z.string().optional(),
  spriteSheetId: z.string().optional(),
  name: z.string().optional(),
  poses: z.array(z.object({ name: z.string(), poseId: z.string() })).optional(),
  transition: z.object({
    poseIdA: z.string(),
    poseIdB: z.string(),
    frameCount: z.number(),
    name: z.string().optional(),
  }).optional(),
  bakedAnimation: z.object({
    duration: z.number(),
    fps: z.number().optional(),
    name: z.string().optional(),
  }).optional(),
  animations: z.record(z.string(), z.object({
    frames: z.array(z.string()),
    fps: z.number().optional(),
    loop: z.boolean().optional(),
  })).optional(),
  padding: z.number().optional(),
  x: z.number().optional(),
  y: z.number().optional(),
  animation: z.string().optional(),
  fps: z.number().optional(),
  scale: z.number().optional(),
  format: z.enum(['png', 'webp']).optional(),
});
export type SpriteSheetInput = z.infer<typeof SpriteSheetInputSchema>;

// =============================================================================
// INTERACTION TOOLS
// =============================================================================

export const InteractionInputSchema = z.object({
  action: z.enum(['add_behavior', 'remove_behavior', 'trigger_action', 'get_state']),
  itemId: z.string().optional(),
  behaviorType: z.enum([
    'repel', 'attract', 'follow', 'orbit',
    'slingshot', 'physics_body', 'draggable_constrained',
  ]).optional(),
  behaviorId: z.string().optional(),
  actionType: z.enum([
    'navigate', 'show', 'hide', 'animate', 'stopAnimation',
    'setState', 'incrementScore', 'playTimeline', 'pauseTimeline',
    'seekTimeline', 'showFeedback', 'complete',
  ]).optional(),
  params: z.record(z.string(), z.unknown()).optional(),
});
export type InteractionInput = z.infer<typeof InteractionInputSchema>;

// =============================================================================
// WIDGET EXPORT TOOLS
// =============================================================================

export const ExportWidgetInputSchema = z.object({
  allowStaleBuild: allowStaleBuildField,
  download: z.boolean().optional(),
  filename: z.string().optional(),
  includeInteractions: z.boolean().optional(),
  minify: z.boolean().optional(),
});
export type ExportWidgetInput = z.infer<typeof ExportWidgetInputSchema>;

export const ExportWidgetHtmlInputSchema = z.object({
  allowStaleBuild: allowStaleBuildField,
  title: z.string().optional(),
  download: z.boolean().optional(),
  // Accessibility / localisation: the engine writes
  // <html lang="en"> with no dir and no text alternative for the canvas.
  lang: z.string().regex(/^[A-Za-z]{2,3}(-[A-Za-z0-9]{2,8})*$/).optional().describe('BCP 47 language tag for the page, e.g. "ar", "hi", "zh-Hans".'),
  dir: z.enum(['ltr', 'rtl', 'auto']).optional().describe('Text direction for the page.'),
  alt: z.string().max(500).optional().describe('Text alternative for the animation: the canvas gets role="img" and this as its aria-label, and the page a meta description.'),
});
export type ExportWidgetHtmlInput = z.infer<typeof ExportWidgetHtmlInputSchema>;

// =============================================================================
// DATA VISUALIZATION (CHARTS)
// =============================================================================

export const CreateChartInputSchema = z.object({
  action: z.enum(['create', 'update', 'reconfigure', 'remove']),
  chartType: z.enum(['bar', 'line', 'scatter', 'area']).optional(),
  chartId: z.string().optional(),
  data: z.array(z.record(z.string(), z.unknown())).optional(),
  options: z.record(z.string(), z.unknown()).optional(),
});
export type CreateChartInput = z.infer<typeof CreateChartInputSchema>;

// =============================================================================
// MAGIC SYSTEM (AUTO-ANIMATE + REMIX)
// =============================================================================

export const MagicInputSchema = z.object({
  action: z.enum(['animate', 'remix']),
  mood: z.enum(['calm', 'professional', 'energetic', 'dramatic', 'whimsical']).optional(),
  selectionOnly: z.boolean().optional(),
});
export type MagicInput = z.infer<typeof MagicInputSchema>;

// =============================================================================
// PHYSICS (RIGID BODY SIMULATION)
// =============================================================================

export const PhysicsInputSchema = z.object({
  action: z.enum(['init', 'add_body', 'remove_body', 'apply_force', 'apply_impulse', 'set_velocity', 'get_state', 'create_ground', 'create_joint']),
  itemId: z.string().optional(),
  gravity: z.object({ x: z.number(), y: z.number() }).optional(),
  bodyType: z.enum(['static', 'dynamic', 'kinematic']).optional(),
  mass: z.number().optional(),
  friction: z.number().optional(),
  restitution: z.number().optional(),
  fixedRotation: z.boolean().optional(),
  shape: z.enum(['auto', 'circle', 'rect']).optional(),
  force: z.object({ x: z.number(), y: z.number() }).optional(),
  impulse: z.object({ x: z.number(), y: z.number() }).optional(),
  velocity: z.object({ x: z.number(), y: z.number() }).optional(),
  y: z.number().optional(),
  width: z.number().optional(),
  targetItemId: z.string().optional(),
  jointType: z.enum(['revolute', 'distance', 'weld', 'prismatic']).optional(),
  jointParams: z.record(z.string(), z.unknown()).optional(),
});
export type PhysicsInput = z.infer<typeof PhysicsInputSchema>;

// =============================================================================
// MEASUREMENT SYSTEM (RULERS, GRID, DIMENSIONS)
// =============================================================================

export const MeasurementInputSchema = z.object({
  action: z.enum(['set_rulers', 'set_grid', 'get_dimensions', 'set_snap']),
  enabled: z.boolean().optional(),
  itemId: z.string().optional(),
});
export type MeasurementInput = z.infer<typeof MeasurementInputSchema>;

// Geometry construction helpers (Layer 1) — pure functions exposed by FxTool's
// app.geometry (GeometryConstruction). The server computes a construction and
// optionally creates an item from the result, mirroring:
//   app.create('polygon', { points: app.geometry.regularPolygon(cx, cy, r, 5) });
export const GEOMETRY_OPERATIONS = [
  // points
  'point', 'distance', 'midpoint', 'lerpPoint', 'centroid',
  'translatePoint', 'rotatePoint', 'scalePoint',
  // polygons
  'regularPolygon', 'star', 'polygonFromVertices',
  // lines
  'lineThrough', 'lineDirection', 'lineIntersection', 'projectPointToLine',
  'perpendicular', 'parallel', 'perpendicularBisector', 'reflectPoint',
  // angles
  'angle', 'angleBisector',
  // circles
  'circle', 'pointOnCircle', 'circumcenter', 'circleThrough', 'incenter',
  'tangentPointsFromExternal',
] as const;

export const GeometryInputSchema = z.object({
  operation: z.enum(GEOMETRY_OPERATIONS).describe('Which app.geometry.* construction helper to run'),
  args: z.array(z.any()).default([]).describe(
    'Positional arguments for the operation, in order. Points are {x,y} objects (or [x,y] arrays where a vertex list is accepted); lines are {p1,p2}; circles are {center,radius}. Angles are in radians. e.g. regularPolygon → [cx, cy, radius, sides, rotation?]'
  ),
  createAs: z
    .object({
      itemType: z.string().optional().describe('Override item type for point results (default "circle").'),
      color: z.string().optional(),
      fillColor: z.string().optional(),
      strokeColor: z.string().optional(),
      strokeWidth: z.number().optional(),
      radius: z.number().optional().describe('Marker radius for point results (default 6).'),
    })
    .passthrough()
    .optional()
    .describe(
      'When provided, also create a canvas item from the result: a vertex-list result → polygon (one or two points → a marker on each), a circle result → circle, a point result → a small marker. Extra keys pass through to app.create. Omit for compute-only.'
    ),
});
export type GeometryInput = z.infer<typeof GeometryInputSchema>;

// Construction sequences (Layer 3) — step-by-step reveal of a geometric figure,
// wrapping FxTool's app.constructionSequence. Each step hides its items and attaches
// a timeline-driven construction_reveal relation, so playback reveals the figure one
// step at a time (replayable, scrubbable, editable as relation graph data).
export const ConstructionSequenceInputSchema = z.object({
  action: z.enum(['build', 'play', 'clear', 'list']).describe('build a sequence, play it on the timeline, clear (restore items), or list sequences'),
  steps: z
    .array(
      z.union([
        z.array(z.string()),
        z.object({ items: z.array(z.string()), label: z.string().optional() }),
      ])
    )
    .optional()
    .describe('For build: ordered steps; each step is an array of item ids (or {items, label}) revealed together. Step i reveals at i * stepDuration seconds.'),
  stepDuration: z.number().positive().optional().describe('For build: seconds between steps (default 1).'),
  fadeIn: z.number().min(0).optional().describe('For build: per-step fade-in duration in seconds (default 0.3).'),
  sequenceId: z.string().optional().describe('For play/clear: the cseq_ id returned by build. Defaults to the most recently built sequence.'),
  loop: z.boolean().optional().describe('For play: loop the timeline (default false).'),
  duration: z.number().positive().optional().describe('For play: override total play duration in seconds (default = sequence total).'),
});
export type ConstructionSequenceInput = z.infer<typeof ConstructionSequenceInputSchema>;

// Live-scene semantic validation (OntologyValidator / S2) — structured diagnostics
// over the actual canvas (dangling refs, unknown types/props, keyframe issues, cycles).
export const ValidateSceneInputSchema = z.object({
  ops: z
    .array(z.record(z.string(), z.any()))
    .optional()
    .describe('Optional: validate a batch of PROPOSED ops ({ kind: "addRelation"|"create"|"modify"|"delete", ... }) against the live scene before applying them, instead of auditing the current scene. Ids created earlier in the batch count as existing for later ops.'),
});
export type ValidateSceneInput = z.infer<typeof ValidateSceneInputSchema>;

// Deterministic headless frame capture — evaluate the scene at each time via
// sceneAt(t) with Math.random seeded once around the whole sequence, then snapshot.
/**
 * A contact sheet: many frames tiled into ONE small image, saved to a file,
 * so an agent can look at its own film (G3 critique loop). Built on the same
 * deterministic capture; the times come from `times`, or from one of the
 * modes below.
 */
/**
 * pinepaper_export_scene / pinepaper_import_scene: a restorable save.
 * The default export is a summary for inspection; `full` writes the engine's
 * project document (captureProjectDocument) to a file.
 */
/**
 * pinepaper_place_on_surface: a UI onto a screen in a photo,
 * corner-pinned, matted and lit, baked into the photo's pixels.
 */
const PointPair = z.tuple([z.number(), z.number()]);
export const PlaceOnSurfaceInputSchema = z.object({
  photoId: z.string().describe('The photo: an image item (or a group holding one).'),
  sourceId: z.string().describe('The UI to place: any canvas item or group, or an image item.'),
  quad: z.tuple([PointPair, PointPair, PointPair, PointPair]).optional().describe('The screen\'s four corners TL, TR, BR, BL. Omit to detect it (the largest bright, neutral region).'),
  quadSpace: z.enum(['image', 'canvas']).optional().describe("quad's coordinates: 'image' (default) photo pixels, or 'canvas'."),
  occlusion: z.enum(['luma', 'none']).optional().describe("'luma' (default) keeps a thumb or hand in front of the screen; 'none' covers it."),
  key: z.number().optional().describe('Brightness above which the photo counts as screen (default: found from the photo).'),
  erode: z.number().min(0).optional().describe('Pull the matte in from the bezel, px (default 2).'),
  matteBlur: z.number().min(0).optional().describe('Soften the matte edge (default 0.8).'),
  soften: z.number().min(0).optional().describe('Soften the UI to the photo\'s focus (default 0.5).'),
  glare: z.number().min(0).max(1).optional().describe('Glass glare kept over the UI (default 0.04).'),
  spill: z.number().min(0).max(1).optional().describe('Screen light spilling onto the surroundings, and as a haze over the UI (default 0.1).'),
  spillRadius: z.number().min(0).optional().describe('Spill reach, px (default 40).'),
  tint: z.tuple([z.number(), z.number(), z.number()]).optional().describe('Multiply the UI by [r, g, b], 0..1, to match the photo\'s white balance.'),
  slot: z.string().optional().describe("Name for this screen (default 'screen'). Placing again in the same slot REPLACES it; several screens in one photo use different slots."),
  hideSource: z.boolean().optional().describe('Hide the UI item after placing it (default true).'),
});

export const ExportSceneInputSchema = z.object({
  allowStaleBuild: allowStaleBuildField,
  full: z.boolean().optional().describe('Save a RESTORABLE project document to a file (keyframes, relations, rigging, scene chains), not the summary. Restore it with pinepaper_import_scene.'),
  name: z.string().optional().describe('full: a name recorded in the document.'),
  projectId: z.string().optional().describe('Save into the persistent project store (PINEPAPER_SCENE_DIR, default ~/.pinepaper/scenes) under this key so later sessions can restore by projectId. Implies full: true. 1-96 characters of A-Z a-z 0-9 . _ - (not starting or ending with . or -); any other id is refused, not rewritten. With PINEPAPER_SCENE_DIR unset, the first save asks the person to allow the default folder; without a Yes nothing is written.'),
  description: z.string().optional().describe('Optional note saved alongside projectId in the persistent scene store.'),
  listProjects: z.boolean().optional().describe('List saved projectIds in PINEPAPER_SCENE_DIR without touching the browser canvas.'),
});

export const ImportSceneInputSchema = z.object({
  path: z.string().min(1).optional().describe('The project document a full pinepaper_export_scene saved (absolute path, or relative to the server working directory).'),
  projectId: z.string().min(1).optional().describe('Restore a persistent project previously saved via pinepaper_export_scene { projectId } in PINEPAPER_SCENE_DIR (the same allowed form; reading never asks).'),
  strict: z.boolean().optional().describe('Refuse a document with validation problems (default true). false loads anyway and returns the problems as warnings.'),
  registerCustomRelations: z.boolean().optional().describe('Register the custom relation definitions saved in the file before loading it, so its relations of those types run. Their compute and apply code runs in the studio: pass true only for a file you trust (one this server saved). Default false: the result names them.'),
}).refine((v) => Boolean(v.path || v.projectId), {
  message: 'Provide either path or projectId to restore a saved scene.',
});

export const CaptureSheetSchema = z.object({
  every: z.number().positive().optional().describe('One frame every N seconds from 0 to duration (needs duration).'),
  duration: z.number().positive().optional().describe('Scene length in seconds, for every and loopSeam.'),
  strip: z.object({
    at: z.number().min(0).describe('Centre time in seconds.'),
    count: z.number().int().min(2).max(24).default(8),
    step: z.number().positive().default(1 / 30).describe('Seconds between frames (default one frame at 30 fps).'),
  }).optional().describe('Consecutive frames around a moment: to check a transition or a stutter.'),
  loopSeam: z.boolean().optional().describe('The last frame next to the first (needs duration): does the loop join without a jump?'),
  tileWidth: z.number().int().min(120).max(1080).default(360).describe('Width of each tile in px. 360 is phone width: read every word at this size.'),
  columns: z.number().int().min(1).max(12).optional().describe('Tiles per row (default: as square as the count allows, at most 6).'),
  format: z.enum(['jpeg', 'png']).default('jpeg'),
  labels: z.boolean().default(true).describe('Stamp each tile with its time.'),
});
export type CaptureSheet = z.infer<typeof CaptureSheetSchema>;

export const CaptureFramesInputSchema = z.object({
  allowStaleBuild: allowStaleBuildField,
  times: z.array(z.number()).min(1).optional().describe('Capture times in seconds, rendered in order. Required unless sheet gives every, strip or loopSeam.'),
  seed: z.number().optional().describe('Seed Math.random once around the whole sequence so random generators/particles are reproducible (default 0).'),
  includeDataUrls: z.boolean().optional().describe('Include each frame as a PNG data URL (large — token-heavy). Default false → returns a cheap per-frame hash + byte size only.'),
  sheet: CaptureSheetSchema.optional().describe('Return ONE tiled image (saved to a file) instead of per-frame hashes, plus a critique rubric.'),
})
  .refine((v) => !!v.times || !!(v.sheet && (v.sheet.every || v.sheet.strip || v.sheet.loopSeam)),
    { message: 'give times, or sheet with every, strip or loopSeam', path: ['times'] })
  .refine((v) => !v.sheet || !(v.sheet.every || v.sheet.loopSeam) || !!v.sheet.duration || !!v.times,
    { message: 'sheet.every and sheet.loopSeam need sheet.duration (the scene length in seconds)', path: ['sheet', 'duration'] });
export type CaptureFramesInput = z.infer<typeof CaptureFramesInputSchema>;

// Ontology→scene compiler. Compiles a pp:-namespaced JSON-LD design graph
// (typed nodes + structural edges like pp:onTopOf) into a real scene. Compilation
// runs server-side (deterministic, testable); only the resulting create/addRelation
// ops are emitted. Only ROOT nodes get coordinates — the rest are placed at runtime
// by their structural relations.
export const InstantiateOntologyInputSchema = z.object({
  doc: z.record(z.string(), z.unknown()).describe('The design graph: pp:nodes / pp:edges (DesignGraph.toJsonLd shape), or { nodes, edges }, or nodes carrying inline pp: relation properties.'),
  canvas: z.object({
    width: z.number().positive(),
    height: z.number().positive(),
  }).optional().describe('Canvas size to lay out for (default: the live canvas).'),
  defaultGeometry: z.record(z.string(), z.object({
    width: z.number(),
    height: z.number(),
  })).optional().describe('Per-type default { width, height } overrides (e.g. { text: { width: 300, height: 60 } }).'),
  placement: z.enum(['authored', 'derived']).optional().describe("Placement mode: 'authored' (default) preserves explicit node coordinates; 'derived' drops non-root coordinates so structural edges position them."),
});
export type InstantiateOntologyInput = z.infer<typeof InstantiateOntologyInputSchema>;

// Relational-density lint of the LIVE scene. Reports how much of the scene
// participates in the relation graph and suggests structural relations for unrelated
// items already sitting in a structural configuration. Advisory (nothing applied).
export const LintSceneInputSchema = z.object({
  eps: z.number().positive().optional().describe('Bounds-match tolerance in px for structural-configuration detection (default 4).'),
  cap: z.number().int().positive().optional().describe('Max number of suggestions to return, ranked by confidence (default 20).'),
  only: z.enum(['edit']).optional().describe("'edit': return only the edit section (the ops that change this scene), for an agent changing a scene that exists."),
  withSource: z.boolean().optional().describe('Include each custom relation\'s computeFunction / applyFunction source (default false: names and params only).'),
});
export type LintSceneInput = z.infer<typeof LintSceneInputSchema>;

// Media (video/audio) via window.PinePaperAgent. Agent-facing surface is URL-based
// (the agent can't hand over a File). Uploaded media are first-class canvas items.
export const MediaInputSchema = z.object({
  action: z.enum(['upload_video', 'upload_audio', 'list', 'remove', 'set_playback_rate', 'set_clip', 'split', 'add_transition', 'sequence', 'set_time_remap', 'speed_ramp', 'match_cut', 'apply_track_matte', 'stop_live_matte', 'remove_track_matte', 'analyze_reference', 'remake_from_reference'])
    .describe("'upload_video' / 'upload_audio' (from a URL) · 'list' media · 'remove' by id · 'set_playback_rate' · 'set_clip' (re-trim; with timeOffset also moves the clip) · 'split' (cut a clip in two at canvas time `at`; the first half keeps its id) · 'add_transition' (crossfade or dip between fromItemId, which ends at the cut, and toItemId, which starts there) · 'sequence' (put the videos and images on the canvas back to back from 0 s) · 'set_time_remap' (canvas-time→source-time curve: ramps, freezes, reverse) · 'speed_ramp' ({duration, speed} segments — the human way to say a remap) · 'match_cut' (cut between two shots aligning the SUBJECT via on-device detection) · 'apply_track_matte' (an item's alpha driven by another item's luma/alpha — type-filled-with-footage; live:true keeps it tracking as the matte animates) · 'stop_live_matte' · 'remove_track_matte' (take a matte off, back to the uncut image)"),
  // Not .url(): a bare absolute path is not a URL, and the server reads local
  // files, so `/path/to/broll1.mp4` must reach the reader. resolveMediaSource validates
  // what it is given and names the problem.
  url: z.string().min(1).optional().describe('Required for upload_video / upload_audio: an http(s) URL, a data: URL, or a local file path (absolute, relative to the server, or file://).'),
  id: z.string().optional().describe('Media id — required for remove / set_playback_rate / set_clip / split / analyze_reference.'),
  // G4 reference intake: measure a reference video's FORMAT and
  // build on it. Nothing of its footage, words or sound is copied.
  texts: z.array(z.string()).optional().describe('remake_from_reference: your words, one per shot of the reference (a short list is reused across shots).'),
  duration: z.number().positive().optional().describe('remake_from_reference: total length in seconds (default the reference\'s own).'),
  clear: z.boolean().optional().describe('remake_from_reference: empty the canvas first (media survives).'),
  thumbnails: z.boolean().optional().describe('analyze_reference: include a small image per shot (default false: they are inline images and token-heavy).'),
  rate: z.number().min(0.25).max(4).optional().describe('Playback rate 0.25–4 — required for set_playback_rate.'),
  inPoint: z.number().min(0).optional().describe('Clip in-point in media-time seconds — required for set_clip.'),
  outPoint: z.number().min(0).optional().describe('Clip out-point in media-time seconds — required for set_clip.'),
  // upload_video placement
  position: PositionSchema.optional().describe('Canvas position — upload_video.'),
  scale: z.number().positive().optional().describe("upload_video: a multiplier on the FIT the studio applies (fit: 'contain' by default), not on the video's own pixels — 0.7 of a contain-fit 1920 clip on a 1080 canvas is not 0.7 x 1920. Pass fit: 'none' for scale to be of the source pixels."),
  fit: z.enum(['contain', 'cover', 'none']).optional().describe("upload_video: how the clip is sized before scale — 'contain' (default; whole clip inside the canvas), 'cover' (fills it, cropped), 'none' (source pixels). The result gives the scale and bounds that landed."),
  timeOffset: z.number().optional().describe('Start offset on the timeline in seconds — upload_video / upload_audio; set_clip: move the clip to start here (canvas seconds).'),
  clipInPoint: z.number().optional().describe('Trim in-point in seconds — upload_video.'),
  clipOutPoint: z.number().optional().describe('Trim out-point in seconds — upload_video.'),
  // upload_audio
  volume: z.number().min(0).max(1).optional().describe('Volume 0–1 (default 1) — upload_audio.'),
  loop: z.boolean().optional().describe('Loop playback (default true) — upload_audio.'),
  muted: z.boolean().optional().describe('Start muted (default false) — upload_audio.'),
  // set_time_remap / speed_ramp — canvas seconds → SOURCE seconds
  remapTrack: z.array(z.object({
    time: z.number().describe('Canvas time, seconds'),
    value: z.number().describe('Source time, seconds'),
    easing: z.string().optional(),
  })).nullable().optional().describe('set_time_remap: the remap curve (≥2 points). Pass null to clear the remap and restore 1:1 playback.'),
  segments: z.array(z.object({
    duration: z.number().positive().describe('Segment length in canvas seconds'),
    speed: z.number().describe('Playback speed for the segment (0 = freeze frame, negative = reverse)'),
  })).optional().describe('speed_ramp: consecutive {duration, speed} segments, compiled into a remap curve.'),
  // match_cut
  fromItemId: z.string().optional().describe('match_cut: the outgoing shot (item id).'),
  toItemId: z.string().optional().describe('match_cut: the incoming shot (item id).'),
  subject: z.enum(['detect', 'bounds']).optional().describe("match_cut: how to find the subject — 'detect' (on-device DETR) or 'bounds' (item bounds). Default detect."),
  label: z.string().optional().describe('match_cut: narrow detection to a class ("person") when the biggest object is not the subject.'),
  at: z.number().optional().describe('match_cut: cut time in seconds (default 0). split: the canvas time to cut at (required).'),
  settle: z.number().optional().describe('match_cut: seconds to relax to natural framing (default 0.8).'),
  fade: z.number().optional().describe('match_cut: crossfade seconds; 0 for a hard cut (default 0.12).'),
  consent: z.boolean().optional().describe('match_cut: proceed with the detection model download. Without it, a first run returns {needsConsent} instead of downloading silently.'),
  // apply_track_matte / stop_live_matte
  matteItemId: z.string().optional().describe('apply_track_matte: the item whose pixels drive the alpha (text, gradient, any raster/vector).'),
  channel: z.enum(['luma', 'alpha', 'red']).optional().describe('apply_track_matte: which channel of the matte drives alpha (default luma).'),
  invert: z.boolean().optional().describe('apply_track_matte: invert the matte.'),
  strength: z.number().min(0).max(1).optional().describe('apply_track_matte: matte strength 0–1.'),
  hideMatte: z.boolean().optional().describe('apply_track_matte: hide the matte item after applying (default true behavior follows the facade).'),
  live: z.boolean().optional().describe('apply_track_matte: keep re-cutting as the matte moves/animates — the kinetic-mask-reveal mode. Without it the matte bakes once, destructively.'),
  // add_transition
  transition: z.object({
    type: z.enum(['crossfade', 'dip']).optional().describe("'crossfade' (default) or 'dip' (through a colour)."),
    seconds: z.number().positive().max(10).optional().describe('Transition length in seconds.'),
    color: z.string().optional().describe("dip: the colour dipped through (default black)."),
  }).optional().describe('add_transition: {type, seconds, color}.'),
  atPlayhead: z.boolean().optional().describe('upload_video / upload_audio: start the clip at the current playback time (instead of timeOffset).'),
  // sequence
  ids: z.array(z.string().min(1)).min(1).optional().describe('sequence: the videos and images to place, in this order (item ids, media ids or names). Default: every video and image, in their current timeline order.'),
  imageSeconds: z.number().positive().optional().describe('sequence: how long each image holds, in seconds.'),
})
  .refine((v) => !(v.action === 'upload_video' || v.action === 'upload_audio') || !!v.url, { message: 'upload requires url', path: ['url'] })
  .refine((v) => v.action !== 'analyze_reference' || !!v.id, { message: 'analyze_reference requires id: the uploaded reference clip (upload_video it first)', path: ['id'] })
  .refine((v) => v.action !== 'remake_from_reference' || (!!v.texts && v.texts.length > 0), { message: 'remake_from_reference requires texts: your own words, one per shot', path: ['texts'] })
  .refine((v) => !(v.action === 'remove' || v.action === 'set_playback_rate' || v.action === 'set_clip' || v.action === 'split') || !!v.id, { message: 'this action requires id', path: ['id'] })
  .refine((v) => v.action !== 'split' || (v.at !== undefined && v.at >= 0), { message: 'split requires at (canvas seconds) — where to cut', path: ['at'] })
  .refine((v) => v.action !== 'add_transition' || (!!v.fromItemId && !!v.toItemId), { message: 'add_transition requires fromItemId (the clip ending at the cut) and toItemId (the clip starting at it)', path: ['fromItemId'] })
  .refine((v) => !(v.atPlayhead && v.timeOffset !== undefined), { message: 'give atPlayhead or timeOffset, not both', path: ['atPlayhead'] })
  .refine((v) => v.action !== 'set_playback_rate' || v.rate !== undefined, { message: 'set_playback_rate requires rate', path: ['rate'] })
  .refine((v) => v.action !== 'set_time_remap' || v.id !== undefined, { message: 'set_time_remap requires id (the video item / media id)', path: ['id'] })
  .refine((v) => v.action !== 'set_time_remap' || v.remapTrack !== undefined, { message: 'set_time_remap requires remapTrack (or null to clear)', path: ['remapTrack'] })
  .refine((v) => v.action !== 'speed_ramp' || (!!v.id && !!v.segments && v.segments.length > 0), { message: 'speed_ramp requires id and segments', path: ['segments'] })
  .refine((v) => v.action !== 'match_cut' || (!!v.fromItemId && !!v.toItemId), { message: 'match_cut requires fromItemId and toItemId', path: ['fromItemId'] })
  .refine((v) => v.action !== 'apply_track_matte' || (!!v.id && !!v.matteItemId), { message: 'apply_track_matte requires id (the matted item) and matteItemId', path: ['matteItemId'] })
  .refine((v) => v.action !== 'stop_live_matte' || !!v.id, { message: 'stop_live_matte requires id', path: ['id'] })
  .refine((v) => v.action !== 'remove_track_matte' || !!v.id, { message: 'remove_track_matte requires id', path: ['id'] })
  .refine((v) => v.action !== 'set_clip' || (v.inPoint !== undefined && v.outPoint !== undefined && v.outPoint > v.inPoint), { message: 'set_clip requires inPoint and outPoint with outPoint > inPoint', path: ['outPoint'] });
export type MediaInput = z.infer<typeof MediaInputSchema>;

/**
 * pinepaper_text_style — display text styles + variable-font axes.
 *
 * A display style renders a text item as a STACKED-LAYER title group (offset
 * copies, outlines, fills) that a fill+stroke+shadow cannot make; the group
 * ADOPTS the text's registry id so relations/keyframes keep pointing at it.
 * Font axes are the standard variable-font trio only (weight/width/slant) —
 * Canvas 2D has no font-variation-settings, so custom foundry axes are a
 * platform impossibility, not an omission.
 */
export const TextStyleInputSchema = z.object({
  action: z.enum(['apply_style', 'set_font_axes', 'list_styles', 'list', 'cursive', 'wrap', 'unwrap', 'to_collage'])
    .describe("'apply_style' (stacked-layer display style) · 'set_font_axes' (variable-font weight/width/slant) · 'list_styles' (styles + palettes + axes, for pickers) · 'cursive' (draw text as STROKED handwriting — a path, not a glyph, so it can be drawn on over time) · 'wrap' / 'unwrap' (break a text item to a width, reversibly) · 'to_collage' (turn an EXISTING text item into a letter collage, keeping its place)"),
  text: z.string().optional().describe('cursive: the words to write. to_collage: the text to build the collage from, if it differs from the item.'),
  maxWidth: z.number().optional().describe('wrap: the width to break at, in canvas units. unwrap restores the original single line, so this is not destructive.'),
  cursiveOptions: z.object({
    x: z.number().optional(), y: z.number().optional(),
    scale: z.number().optional().describe('Size multiplier (default 1).'),
    strokeColor: z.string().optional().describe("Ink colour (default: dark on a light page, white on a dark one)."),
    strokeWidth: z.number().optional().describe('Pen width (default 2).'),
    nib: z.union([
      z.boolean(),
      z.enum(['monoline', 'broad']),
      z.object({
        angle: z.number().optional().describe('Nib angle in degrees.'),
        width: z.number().positive().optional().describe('Widest stroke, in px.'),
        contrast: z.number().min(0).max(1).optional().describe('0..1; the hairline is width × (1 − contrast).'),
        taper: z.number().min(0).max(0.5).optional().describe('0..0.5; thin entry and exit.'),
      }).strict(),
    ]).optional().describe("The pen. 'monoline' (or false): one even line. 'broad' (or true): a broad nib, thick across it and hairline along it; an object tunes the broad nib. Omitted: the studio's default pen."),
    // Draw-on: the engine keyframes trimEnd 0→1 itself; without these keys a
    // handwritten title would arrive fully drawn.
    animate: z.boolean().optional().describe('true writes the words on, stroke by stroke, over `duration` seconds — no keyframe_animate needed (default false: drawn at once).'),
    duration: z.number().positive().optional().describe('animate: seconds to write the whole line (default 2).'),
    easing: z.enum(ENGINE_EASING_NAMES).optional().describe("animate: the write-on easing (default 'easeOut')."),
    timeOffset: z.number().min(0).optional().describe('animate: seconds into the timeline before writing starts (default 0).'),
    singleStroke: z.boolean().optional().describe('Primary strokes only — drop the secondary strokes (default false).'),
    showGhost: z.boolean().optional().describe('Show a faint outline of the whole line under the write-on (default false).'),
    tension: z.number().optional().describe("Curve tension of the pen path (the studio's default when omitted)."),
  }).strict().optional().describe('cursive: where and how it is written. The result is a STROKED PATH, so pinepaper_animate\'s draw-on and pinepaper_path\'s outline_stroke both apply to it — which is the reason to prefer it over a script font.'),
  collageOptions: z.record(z.string(), z.unknown()).optional().describe('to_collage: style, palette and the rest, same vocabulary as pinepaper_create_letter_collage.'),
  itemId: z.string().optional().describe('Text item id — apply_style / set_font_axes.'),
  styleKey: z.string().optional().describe("apply_style: style name from list_styles (e.g. 'stacked', 'arcade' — the pixel/arcade styles suggest their own face)."),
  palette: z.union([z.string(), z.array(z.string())]).optional().describe('apply_style: a palette by name, or four colours: main, second, dark, light; or one or two, for the plate and the letters on it.'),
  variant: z.number().optional().describe('apply_style: variation index within the style.'),
  content: z.string().optional().describe('apply_style: replace the text content while styling.'),
  fontFamily: z.string().optional().describe("apply_style: font override. 'suggested' opts into the face the style was designed around (arcade wants a pixel face) — never automatic."),
  fontSize: z.number().positive().optional().describe('apply_style: font size (defaults to the item\'s).'),
  // PASSTHROUGH, because the ENGINE is what knows which axes a font has.
  //
  // A closed object here stripped every unrecognised key before the call, so
  // { GRAD: 100, nonsense: 5 } reached the engine as {} — it had nothing to
  // refuse, returned `rejected: []`, and the tool reported a clean success
  // over two axes that were never applied. The engine populates `rejected`
  // with every spelling it did not take, which is the useful half, and it also
  // accepts OpenType tags (wght/wdth/slnt) that this list does not name.
  axes: z.object({
    weight: z.number().optional().describe('wght 1–1000'),
    width: z.union([z.number(), z.string()]).optional().describe('wdth % or a keyword'),
    slant: z.number().optional().describe('slnt degrees'),
  }).passthrough().optional().describe('set_font_axes: weight/width/slant, or OpenType tags (wght/wdth/slnt). Unknown axes are passed to the engine and come back in `rejected` rather than being dropped here. All three named axes are animatable (addKeyframe with fontWeight interpolates).'),
})
  .refine((v) => v.action !== 'apply_style' || (!!v.itemId && !!v.styleKey), { message: 'apply_style requires itemId and styleKey', path: ['styleKey'] })
  .refine((v) => v.action !== 'set_font_axes' || (!!v.itemId && !!v.axes && Object.keys(v.axes).length > 0), { message: 'set_font_axes requires itemId and at least one axis', path: ['axes'] })
  // cursive WRITES new words; with no text the engine would fail with an
  // opaque "Cannot read properties of undefined".
  .refine((v) => v.action !== 'cursive' || (typeof v.text === 'string' && v.text.trim() !== ''), {
    message: "cursive writes new text from `text`; it does not restyle an existing item. Pass text (the words to write); for a style on an existing text item use apply_style with its itemId.",
    path: ['text'] });
export type TextStyleInput = z.infer<typeof TextStyleInputSchema>;

/**
 * pinepaper_text_effect — the 37 character-level text effects
 * (terminaltexteffects' vocabulary, reimplemented in FxTool from source).
 *
 * The contract that separates this from `pinepaper_text_style`, and the one
 * thing a caller must know: this tool EXPLODES the text item into one item per
 * character and REMOVES the original. `text_style` ADOPTS the text's registry
 * id; this DESTROYS it. Relations, keyframes and agent handles pointing at the
 * source id die with it — `keepSource: true` leaves the original in place if
 * they matter.
 *
 * `effect` is a free string, not an enum: the engine owns the vocabulary, its
 * own error names every valid key, and `action: 'list'` is authoritative. An
 * enum here would pin the server to today's 37 and go stale on the 38th.
 *
 * The planner is pure and emits KEYFRAMES, so the result is ordinary animated
 * items — it scrubs, survives undo/session restore, and exports through the
 * existing MP4/SMIL/Lottie paths rather than needing a per-exporter animator.
 */
/**
 * The MEDIUM axis — what makes the marks, as distinct from which design
 * language (register) and how well executed (level).
 *
 * Every medium declares a fidelity, and the tool refuses an `absent` one with
 * the reason rather than producing flat shapes in its colours. Ask
 * `list_media` before promising a medium in prose.
 */
export const DesignMediumInputSchema = z.object({
  action: z.enum(['list_media', 'resolve', 'list_stitches', 'apply_thread', 'apply_hatch', 'list_flow_fields', 'list_hatch_options', 'apply', 'sdf_stroke'])
    .describe("'apply' (render an item in ANY medium the engine can make: medium + options — watercolor, oil, cutPaper, thread, hatch) · 'list_media' (every medium with fidelity + limitation) · 'resolve' (can this medium be made here, and how honestly) · 'list_stitches' · 'apply_thread' (render an item in thread) · 'apply_hatch' (rule an item with hatching — value through line density) · 'list_flow_fields' · 'list_hatch_options'"),
  medium: z.string().optional().describe(`resolve / apply: medium key — ${DESIGN_MEDIA.join(', ')}. apply works for ${Object.keys(DESIGN_MEDIA_APPLY).join(', ')}; a medium the studio cannot apply is refused by the engine with the reason. ink and charcoal, where the studio applies them, restyle the item IN PLACE (same id).`),
  options: z.record(z.string(), z.unknown()).optional().describe('apply: the medium\'s own options. watercolor: color, brush, water 0..1, opacity, edge 0..1 (the dark rim), angle, bleed, seed, keepSource. oil: color, brush, length, density, toneRange, relief, angle, seed, keepSource. cutPaper: color, facet, jitter, shadow, shadowColor, shadowOpacity, shadowOffset [dx, dy], seed, keepSource. thread / hatch: as apply_thread / apply_hatch.'),
  itemId: z.string().optional().describe('apply / apply_thread / apply_hatch: a closed path, compound path (holes kept), or a group of them (applied per path). The result takes over the source\'s place, id, name and movement, and the source is hidden; applying again paints it anew from the source. One undo step.'),
  stitch: z.enum(THREAD_STITCHES).optional()
    .describe("Which stitch, when the medium is thread. Default longAndShort. These six are THE_STITCH_OPS the engine publishes — call 'list_stitches' for each one's description and its own parameters. An unknown name is refused by the engine rather than quietly stitched as a default fill."),
  field: z.object({
    kind: z.enum(['radial', 'spine', 'constant']),
    cx: z.number().optional(), cy: z.number().optional(),
    angle: z.number().optional(),
    // [x, y] is converted to {x, y} here: the engine's own spine reader only
    // takes {x, y} and crashed on an array pair when called directly.
    spine: z.array(PositionSchema).optional().describe('Points along the midrib, each {x, y} or [x, y]'),
    across: z.boolean().optional(),
  }).optional().describe("apply_thread: the direction field — the thing that makes it needlepainting rather than hatching. Default radial from the shape centre. 'spine' runs stitches along a midrib or feather shaft; 'constant' is flat hatch."),
  stitchLen: z.number().positive().optional().describe('apply_thread: nominal stitch length px (default 18).'),
  rowGap: z.number().positive().optional().describe('apply_thread: row spacing px. Defaults from the thread width so the rows abut; setting it wider is what makes a fill read as hatching.'),
  variance: z.number().min(0).max(1).optional().describe('apply_thread: length jitter 0..1 (default 0.35) — the variance IS the long-and-short shading.'),
  width: z.number().positive().optional().describe('apply_thread: thread width px (default 2). sdf_stroke: stroke width px (default 8).'),
  sheen: z.boolean().optional().describe('apply_thread: draw the highlight along each stitch (default true) — thread is not matte.'),
  color: z.string().optional().describe("apply_thread: thread colour, defaulting to the item's own fill. sdf_stroke: stroke colour."),
  seed: z.number().int().optional().describe('apply_thread: PRNG seed (default 1). Same seed stitches the same way.'),
  count: z.number().int().positive().optional().describe('apply_thread: stitch count for seed/satin.'),
  // THE OPTIONS THE ENGINE READS AND NOTHING NAMED. ThreadPainting.paint reads
  // every one of these; apply_thread passed ten of its eighteen, so eight
  // controls existed and were unreachable — the same gap that made the stick
  // kit's options source-only.
  slant: z.number().optional().describe('apply_thread: stitch slant in DEGREES — satin (default 0) and stem (default 22). A satin fill laid at a slant is what separates embroidery from ruling.'),
  overlap: z.number().min(0).optional().describe('apply_thread: how far consecutive stem stitches overlap (default 0.4) — what makes a stem outline read as rope rather than a dashed line.'),
  stagger: z.number().min(0).max(1).optional().describe('apply_thread: offsets alternate longAndShort rows (default 0.5) — stops stitch ends lining up into seams down the fill.'),
  gapLen: z.number().positive().optional().describe('apply_thread: gap between runningSeam stitches, px (default 4). With stitchLen, this is the dash rhythm of a machine seam.'),
  gridSize: z.number().positive().optional().describe('apply_thread: crossStitch grid pitch, px (default 12) — the size of each X, and so the resolution of the whole fill.'),
  roughness: z.number().min(0).optional()
    .describe('apply_thread: hand wobble. Jitters every point of every stitch after the engine lays them, so the fill reads as sewn rather than plotted. 0 is machine-exact. Reproducible for a given seed. This one is applied by the tool, not the engine.'),

  // --- Hatching (pp: the p5.brush marks, as vector) ---
  //
  // `field` above is the THREAD direction field (radial/spine/constant) and is
  // a different thing from `flowField` here (hand/curved/waves/…). Separate
  // names because one steers stitches around a form and the other bends a
  // ruling line the way a hand would drift; sharing a key would silently apply
  // one where the other was meant.
  distance: z.number().positive().optional()
    .describe('apply_hatch: spacing between lines in px (default 6). THIS IS THE VALUE CONTROL — the same shape at 6px and 3px reads as light and dark with no change of colour.'),
  angle: z.number().optional().describe('apply_hatch: ruling angle in DEGREES (default 45).'),
  gradient: z.number().min(0).max(1).optional()
    .describe('apply_hatch: 0..1 spacing growth per line (default 0, even). Non-zero makes the density fall off across the shape — a shaded ramp rather than a flat tone.'),
  rand: z.number().min(0).max(1).optional()
    .describe('apply_hatch: jitter as a fraction of distance (default 0) — takes the mechanical evenness off.'),
  continuous: z.boolean().optional()
    .describe('apply_hatch: join the lines into ONE serpentine path (default false) — a pen that never leaves the paper, and a single item instead of many.'),
  flowField: z.enum(['hand', 'curved', 'zigzag', 'waves', 'seabed', 'spiral', 'columns']).optional()
    .describe('apply_hatch: bend each line along a flow field. The straight scanline is the ruling; the field is what makes it read as drawn rather than printed. See list_flow_fields.'),
  t: z.number().optional().describe('apply_hatch: flow-field time offset — advances the field without changing the seed.'),

  // --- SDF brush stroke ---
  points: z.array(z.union([
    z.object({ x: z.number(), y: z.number(), pressure: z.number().min(0).max(1).optional() }),
    z.tuple([z.number(), z.number()]),
    z.tuple([z.number(), z.number(), z.number()]),
  ])).min(1).optional().describe('sdf_stroke: the stroke path in canvas px, each {x, y, pressure?} or [x, y, pressure?]. Pressure 0..1 scales the width at that point.'),
  softness: z.number().min(0).max(1).optional().describe('sdf_stroke: edge softness 0..1 (default 0.2).'),
  opacity: z.number().min(0).max(1).optional().describe('sdf_stroke: 0..1 (default 1).'),
  resolution: z.number().positive().optional().describe('sdf_stroke: bitmap pixels per canvas px (default 2).'),
  name: z.string().optional().describe('sdf_stroke: item name.'),
})
  .refine((v) => v.action !== 'apply_thread' || !!v.itemId, { message: 'apply_thread requires itemId', path: ['itemId'] })
  .refine((v) => v.action !== 'resolve' || !!v.medium, { message: 'resolve requires medium', path: ['medium'] })
  .refine((v) => v.action !== 'sdf_stroke' || (Array.isArray(v.points) && v.points.length > 0), { message: 'sdf_stroke requires points', path: ['points'] })
  .refine((v) => v.action !== 'apply_hatch' || !!v.itemId, { message: 'apply_hatch requires itemId', path: ['itemId'] })
  .refine((v) => v.action !== 'apply' || (!!v.itemId && !!v.medium), { message: 'apply requires itemId and medium', path: ['medium'] })
  .refine((v) => v.action !== 'apply' || !v.medium || (DESIGN_MEDIA as readonly string[]).includes(v.medium),
    { message: `unknown medium; the engine knows ${DESIGN_MEDIA.join(', ')}`, path: ['medium'] });
export type DesignMediumInput = z.infer<typeof DesignMediumInputSchema>;

/**
 * pinepaper_relight — a lighting pass over the 3D world layer.
 * GPU-accelerated (WebGL2/WebGPU DepthRelightingPass) with CPU fallback;
 * normals from the world's luminance/depth. Applied in the preview and in
 * PNG / PDF / MP4 / WebM; not GIF / APNG; not saved with the project. Lights
 * are validated by the engine, which names every error.
 */
const RelightColorSchema = z.union([z.string(), z.tuple([z.number(), z.number(), z.number()])]);
export const RelightInputSchema = z.object({
  action: z.enum(['set', 'get', 'clear', 'list_lights'])
    .describe("'set' (install or replace the rig) · 'get' (the current rig) · 'clear' (remove it) · 'list_lights' (the light types)"),
  lights: z.array(z.discriminatedUnion('type', [
    z.object({
      type: z.literal('point'),
      x: z.number(), y: z.number(),
      z: z.number().optional().describe('Height above the picture, px (default 120).'),
      radius: z.number().positive().optional().describe('Falloff radius, px (default 400).'),
      color: RelightColorSchema.optional(),
      intensity: z.number().min(0).optional().describe('Default 1.'),
      specular: z.number().min(0).optional().describe('Shininess exponent (default 32).'),
    }),
    z.object({
      type: z.literal('directional'),
      dir: z.tuple([z.number(), z.number(), z.number()]).describe('[dx, dy, dz]; [0, 0, -1] faces the viewer.'),
      color: RelightColorSchema.optional(),
      intensity: z.number().min(0).optional(),
    }),
  ])).max(8).optional().describe('set: up to 8 lights. Coordinates are export-frame px. Colours are #rrggbb or [r, g, b].'),
  ambient: z.number().min(0).optional().describe('set: ambient light (default 0.2).'),
  strength: z.number().positive().optional().describe('set: normal-map strength (default 2).'),
  enabled: z.boolean().optional().describe('set: false keeps the rig but turns it off.'),
  preview: z.union([z.boolean(), z.object({ maxSide: z.number().min(64).max(4096) })]).optional()
    .describe('set: show it in the live preview (capped-resolution overlay); {maxSide} sets the cap.'),
}).refine((v) => v.action !== 'set' || (Array.isArray(v.lights) && v.lights.length > 0) || v.enabled === false,
  { message: 'set requires at least one light (or enabled: false)', path: ['lights'] });
export type RelightInput = z.infer<typeof RelightInputSchema>;

/** pinepaper_emitter — the data-driven particle item. The engine validates the spec and refuses by name. */
const EMITTER_RANGE_KEYS = new Set([
  'size', 'sizeEnd', 'speed', 'angle', 'lifetime', 'opacity', 'life',
  'gravity', 'drag', 'friction', 'jitter',
]);
const EMITTER_NUMERIC_KEYS = new Set([
  'rate', 'count', 'maxParticles', 'gravity', 'drag', 'friction', 'jitter',
  'fadeIn', 'fadeOut', 'opacity', 'size', 'sizeStart', 'sizeEnd',
  'speed', 'angle', 'spread', 'lifetime', 'life', 'duration', 'seed',
]);
const EMITTER_NON_NEG_KEYS = new Set([
  'drag', 'friction', 'jitter', 'fadeIn', 'fadeOut', 'rate', 'maxParticles',
  'size', 'sizeStart', 'sizeEnd', 'speed', 'lifetime', 'life', 'duration',
]);

function checkEmitterFields(obj: Record<string, unknown>, ctx: z.RefinementCtx, prefix: string): void {
  if (obj.fade && typeof obj.fade === 'object' && !Array.isArray(obj.fade)) {
    const f = obj.fade as Record<string, unknown>;
    for (const fk of ['in', 'out'] as const) {
      const fv = f[fk];
      if (fv === undefined) continue;
      if (typeof fv !== 'number' || !Number.isFinite(fv)) {
        const shown = JSON.stringify(fv)?.slice(0, 60) ?? String(fv);
        ctx.addIssue({ code: z.ZodIssueCode.custom, message: `emitter field "${prefix}fade.${fk}" must be a finite number, got ${shown}.`, path: ['spec', 'fade', fk] });
      } else if (fv < 0) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, message: `emitter "${prefix}fade.${fk}" cannot be negative, got ${fv}.`, path: ['spec', 'fade', fk] });
      }
    }
  }
  for (const [k, v] of Object.entries(obj)) {
    if (v === undefined || !EMITTER_NUMERIC_KEYS.has(k)) continue;
    const p = `${prefix}${k}`;
    if (Array.isArray(v)) {
      if (!EMITTER_RANGE_KEYS.has(k)) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, message: `emitter field "${p}" must be a finite number, not an array.`, path: ['spec', k] });
        continue;
      }
      if (v.length === 0) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, message: `emitter range "${p}" cannot be empty ([]). Pass a number or [min, max].`, path: ['spec', k] });
        continue;
      }
      if (!v.every((el) => typeof el === 'number' && Number.isFinite(el))) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, message: `emitter range "${p}" must contain finite numbers, got ${JSON.stringify(v).slice(0, 60)}.`, path: ['spec', k] });
        continue;
      }
      if (v.length === 1) {
        const x = v[0] as number;
        if (k === 'opacity' && (x < 0 || x > 1)) {
          ctx.addIssue({ code: z.ZodIssueCode.custom, message: `emitter "${p}" must be within 0..1, got [${x}].`, path: ['spec', k] });
        } else if (EMITTER_NON_NEG_KEYS.has(k) && x < 0) {
          ctx.addIssue({ code: z.ZodIssueCode.custom, message: `emitter "${p}" cannot be negative, got [${x}].`, path: ['spec', k] });
        }
        continue;
      }
      // 2-element [min, max] or 3+ numeric array (latter passes through so normalizeEmitterSpec warns on extra values).
      const lo = v[0] as number;
      const hi = v[1] as number;
      if (lo > hi) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, message: `emitter range "${p}" is inverted ([${lo}, ${hi}]); min must be <= max.`, path: ['spec', k] });
        continue;
      }
      if (k === 'opacity' && (lo < 0 || hi > 1)) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, message: `emitter "${p}" must be within 0..1, got [${lo}, ${hi}].`, path: ['spec', k] });
      } else if (EMITTER_NON_NEG_KEYS.has(k) && lo < 0) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, message: `emitter "${p}" cannot be negative, got [${lo}, ${hi}].`, path: ['spec', k] });
      }
      continue;
    }
    if (typeof v !== 'number' || !Number.isFinite(v)) {
      const shown = JSON.stringify(v)?.slice(0, 60) ?? String(v);
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: `emitter field "${p}" must be a finite number, got ${shown}.`, path: ['spec', k] });
      continue;
    }
    if (k === 'count') {
      if (v < 0 || !Number.isInteger(v)) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, message: `emitter "${p}" must be a non-negative integer, got ${v}.`, path: ['spec', k] });
      }
    } else if (k === 'opacity' && (v < 0 || v > 1)) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: `emitter "${p}" must be within 0..1, got ${v}.`, path: ['spec', k] });
    } else if (EMITTER_NON_NEG_KEYS.has(k) && v < 0) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: `emitter "${p}" cannot be negative, got ${v}.`, path: ['spec', k] });
    }
  }
}

export const EmitterInputSchema = z.object({
  action: z.enum(['create', 'set']),
  itemId: z.string().optional().describe('set: the emitter to change.'),
  spec: z.record(z.string(), z.unknown()).describe('create: the whole spec. set: the keys to change (merged).'),
})
  .refine((v) => v.action !== 'set' || !!v.itemId, { message: 'set requires itemId', path: ['itemId'] })
  .superRefine((v, ctx) => {
    checkEmitterFields(v.spec, ctx, '');
    if (Array.isArray(v.spec.bursts)) {
      v.spec.bursts.forEach((b, i) => {
        if (b && typeof b === 'object' && !Array.isArray(b)) {
          checkEmitterFields(b as Record<string, unknown>, ctx, `bursts[${i}].`);
        }
      });
    }
  });
export type EmitterInput = z.infer<typeof EmitterInputSchema>;

/** pinepaper_look: restyle an item, a subtree or the whole scene as a named look. */
export const LookInputSchema = z.object({
  action: z.enum(['list', 'describe', 'apply', 'remove', 'get', 'grid']),
  look: z.union([z.string().min(1), z.record(z.string(), z.unknown())]).optional().describe('describe / apply: a look id from list, or a look spec.'),
  target: z.string().optional().describe("apply / remove / get: an itemId, or 'scene' (default)."),
  scope: z.enum(['item', 'subtree', 'scene']).optional().describe('apply: how far the look reaches (default: the item for an id, the scene for scene).'),
  looks: z.array(z.string()).optional().describe('grid: which looks (default every one).'),
  cols: z.number().int().positive().optional(), cellWidth: z.number().positive().optional(), t: z.number().min(0).optional(),
})
  .refine((v) => !['describe', 'apply'].includes(v.action) || v.look !== undefined, { message: 'describe and apply require look', path: ['look'] });
export type LookInput = z.infer<typeof LookInputSchema>;

/** pinepaper_original_character: an ORIGINAL character from a base rig and a declarative variant. */
export const OriginalCharacterInputSchema = z.object({
  action: z.enum(['bases', 'describe', 'random', 'create']),
  base: z.string().optional().describe('person | robot | cat | bird | blob (bases lists them).'),
  variant: z.record(z.string(), z.unknown()).optional().describe('create: {palette, features, look, seed, name} — legal values from describe.'),
  seed: z.number().int().optional().describe('random: same (base, seed) → the same variant.'),
  fixed: z.record(z.string(), z.unknown()).optional().describe('random: traits every member shares (a look, proportions), merged over the random choice.'),
  at: z.object({ x: z.number(), y: z.number() }).optional().describe('create: x, and y = the FEET.'),
  height: z.number().positive().optional().describe('create: drawn height px (default 320).'),
  scale: z.number().positive().optional().describe('create: multiplier of the default height.'),
  rig: z.boolean().optional().describe('create: build the skeleton (default true).'),
})
  .refine((v) => !['random', 'create'].includes(v.action) || !!v.base, { message: 'random and create require base', path: ['base'] })
  .refine((v) => v.action !== 'random' || v.seed !== undefined, { message: 'random requires seed', path: ['seed'] });
export type OriginalCharacterInput = z.infer<typeof OriginalCharacterInputSchema>;

/** pinepaper_morph_sequence: one element through N states as a morphs_to chain. */
export const MorphSequenceInputSchema = z.object({
  itemId: z.string().describe('The element that morphs (it keeps its id through every state).'),
  states: z.array(z.object({
    at: z.number().min(0).describe('Seconds: when the morph INTO this state starts.'),
    duration: z.number().positive().optional().describe('Seconds the morph takes (default 0.8).'),
    to: z.string().optional().describe('An existing item whose shape this state takes (it is hidden; it is only the shape reference).'),
    shape: z.object({
      itemType: z.string(),
      position: z.object({ x: z.number(), y: z.number() }),
      properties: z.record(z.string(), z.unknown()).optional(),
    }).optional().describe('Or describe the state: it is created hidden as the reference.'),
    hideTarget: z.boolean().optional().describe('false keeps this state\'s reference item visible (default true: hidden).'),
    easing: z.enum(ENGINE_EASING_NAMES).optional().describe('Easing of the morph into this state (default: the call\'s easing).'),
  }).refine((s) => !!s.to !== !!s.shape, { message: 'each state takes exactly one of to or shape' })).min(1).max(40),
  hideTarget: z.boolean().optional().describe('Default for every state: false keeps the reference items visible (default true: hidden).'),
  easing: z.enum(ENGINE_EASING_NAMES).optional().describe('Morph easing (default easeInOut): any easing the studio names, back and elastic ones included.'),
  camera: z.union([z.boolean(), z.object({ fill: z.number().min(0.05).max(1).optional(), easing: z.enum(ENGINE_EASING_NAMES).optional() })]).optional()
    .describe('true: the camera rides every morph on the same timing, framing each state (fill = share of the frame the state fills, default 0.45). Each camera move takes its morph\'s easing unless camera.easing names one for all of them.'),
  sound: z.union([z.boolean(), z.string().min(1)]).optional().describe("true: a whoosh at each morph start; or a catalogue sound name."),
}).superRefine((v, ctx) => {
  let end = -Infinity;
  [...v.states].sort((a, b) => a.at - b.at).forEach((s, i) => {
    if (s.at < end - 1e-6) ctx.addIssue({ code: z.ZodIssueCode.custom, message: `state at ${s.at} s starts before the previous morph ends at ${end} s`, path: ['states', i, 'at'] });
    end = s.at + (s.duration ?? 0.8);
  });
});
export type MorphSequenceInput = z.infer<typeof MorphSequenceInputSchema>;

/** pinepaper_render_hook — per-frame drawing saved as SOURCE. */
export const RenderHookInputSchema = z.object({
  action: z.enum(['register', 'unregister', 'list']),
  id: z.string().min(1).optional(),
  source: z.string().min(1).optional().describe('register: JS that evaluates to (ctx, t, info) => {}.'),
  layer: z.enum(['above', 'below']).optional(),
  deterministic: z.boolean().optional(),
  seed: z.number().int().optional(),
}).refine((v) => v.action === 'list' || !!v.id, { message: 'register / unregister require id', path: ['id'] })
  .refine((v) => v.action !== 'register' || !!v.source, { message: 'register requires source', path: ['source'] });
export type RenderHookInput = z.infer<typeof RenderHookInputSchema>;

/** pinepaper_draw: a film from one drawing (src/draw). */
export const DRAW_SOURCE_LIMIT = 200_000;
export const DrawInputSchema = z.object({
  file: z.string().min(1).optional(),
  code: z.string().min(1).max(DRAW_SOURCE_LIMIT).optional(),
  /** Words for a function a drawing can call (src/draw/parts): answers with how to call it, and films nothing. */
  find: z.string().min(1).max(200).optional(),
  /** A film made before: its drawing is kept beside it, with its size and length. */
  from: z.string().min(1).optional(),
  /** Old words or colours to new ones, in the drawing's strings; or a piece of its code, as it stands, to new code. */
  change: z.record(z.string().min(1).max(20_000), z.string().max(50_000)).refine((c) => Object.keys(c).length <= 50, { message: 'change takes up to 50 entries.' }).optional(),
  width: z.number().int().min(16).max(3840).optional(),
  height: z.number().int().min(16).max(3840).optional(),
  duration: z.number().min(0.5).max(120).optional(),
  fps: z.number().int().min(1).max(60).optional(),
  output: z.string().min(1).optional(),
  /** With from: the picture as an editable scene, each part an item with a name, each word real text. */
  editable: z.boolean().optional(),
  /** A film to check a change with: half the size, at most 15 frames a second. */
  draft: z.boolean().optional(),
  /** Optional audio file path under the export folder (or {file, volume, start, loop}) to mux into video outputs. */
  audio: z.union([
    z.string().min(1),
    z.object({
      file: z.string().min(1),
      volume: z.number().min(0).max(1).optional(),
      start: z.number().min(0).optional(),
      loop: z.boolean().optional(),
    }),
  ]).optional(),
  /** Optional shutter motion blur for fast moves in video outputs. */
  motionBlur: z.union([
    z.boolean(),
    z.number().min(0).max(1),
    z.object({
      shutter: z.number().min(0).max(1).optional(),
      subframes: z.number().int().min(1).max(16).optional(),
    }),
  ]).optional(),
}).refine((v) => [v.file, v.code, v.from].filter(Boolean).length < 2, { message: 'Pass one of file, code or from.', path: ['code'] })
  .refine((v) => !v.change || !!v.from, { message: 'change needs from: the film to change.', path: ['change'] })
  .refine((v) => !v.editable || (!!v.from && !v.change), { message: 'editable takes from: the picture, and no change. Change it first, or change the items after.', path: ['editable'] })
  .refine((v) => !v.draft || !v.editable, { message: 'draft is for a film, and editable for a picture: pass one of them.', path: ['draft'] });
export type DrawInput = z.infer<typeof DrawInputSchema>;

/** pinepaper_choreograph — beat verbs compiled to one squash-and-stretch track. */
const ChoreoPointSchema = z.union([z.tuple([z.number(), z.number()]), z.object({ x: z.number(), y: z.number() })]);
const ChoreoEdgeSchema = z.enum(['left', 'right', 'top', 'bottom']);
export const CHOREO_VERBS = ['pop', 'drop', 'hop', 'bounce', 'roll', 'fly', 'peek', 'shake', 'squash', 'enter', 'exit'] as const;
export const ChoreographBeatSchema = z.object({
  at: z.number().min(0).describe('Seconds. Beats run one after another; one that starts before the previous ends is refused.'),
  verb: z.enum(CHOREO_VERBS),
  to: ChoreoPointSchema.optional().describe('Where the actor ends up (its centre, canvas px): hop / bounce / roll / fly / drop / enter. roll and fly require it.'),
  duration: z.number().positive().optional().describe('Seconds for this beat (each verb has a sensible default).'),
  height: z.number().positive().optional().describe('hop / bounce: jump height px (default 1.2× / 1.5× the actor).'),
  times: z.number().int().min(1).max(12).optional().describe('bounce: number of bounces (default 3).'),
  decay: z.number().min(0.1).max(0.95).optional().describe('bounce: each bounce is this fraction of the last (default 0.6).'),
  arc: z.number().optional().describe('fly: how far above the higher end the curve\'s control point sits, px; the path itself rises about half of that (default 2× the actor, so about one actor height). For a rise of R, pass 2R.'),
  edge: ChoreoEdgeSchema.optional().describe('peek: the frame edge it peeks from (default left). exit: the edge it leaves by (default right).'),
  from: ChoreoEdgeSchema.optional().describe('enter: the frame edge it comes in from (default left).'),
  amount: z.number().min(0).max(1).optional().describe('peek: how much of it shows, 0..1 (default 0.5). squash: depth (default 0.25).'),
  hold: z.number().min(0).optional().describe('peek: seconds it stays out (default 1).'),
  intensity: z.number().positive().optional().describe('shake: px each way (default 8% of its width).'),
}).strict().superRefine((b, ctx) => {
  if ((b.verb === 'roll' || b.verb === 'fly') && !b.to) ctx.addIssue({ code: z.ZodIssueCode.custom, message: `${b.verb} needs to: [x, y]`, path: ['to'] });
  if (b.verb === 'exit' && b.to !== undefined) ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'exit leaves by an edge: pass edge (left | right | top | bottom), not to', path: ['to'] });
});
const ChoreoSoundName = z.union([z.string().min(1), z.literal(false)]);
export const ChoreographInputSchema = z.object({
  itemId: z.string().describe('The actor: any item — a shape, a group, an imported SVG character, a photo cut-out.'),
  beats: z.array(ChoreographBeatSchema).min(1).max(60),
  sound: z.union([z.boolean(), z.object({
    pop: ChoreoSoundName.optional(), whoosh: ChoreoSoundName.optional(),
    contact: ChoreoSoundName.optional(), shake: ChoreoSoundName.optional(),
    gain: z.number().min(0).max(1).optional(),
  }).strict()]).optional().describe("true: a sound on every pop, launch, landing and shake, its loudness following the motion (a bounce's contacts get quieter as it decays). An object picks the sound per moment by catalogue name (an SFX such as beep, pop, whoosh or zap, a drum such as kick, snare, clap, tabla-na or djembe-tone, or one you defined; list_percussion and list_sfx name them all), false to leave one silent, and gain 0..1. Placed on the timeline, baked into video and render_soundtrack."),
  onOverlap: z.enum(['merge', 'refuse']).optional().describe('How to handle beats whose span overlaps an existing keyframe track on this actor: "merge" (default, merges with a warning) or "refuse" (rejects without modifying the track).'),
});
export type ChoreographInput = z.infer<typeof ChoreographInputSchema>;

/**
 * pinepaper_shader_graph — validated JSON pixel graphs, GPU-accelerated
 * (WebGL2/WebGPU) where supported with CPU fallback. Linear chains only; the
 * engine names every error (unknown type, duplicate, dangling edge, cycle,
 * branching).
 */
const ShaderGraphJsonSchema = z.object({
  id: z.string().optional(),
  nodes: z.array(z.object({ id: z.string(), type: z.string(), params: z.record(z.string(), z.unknown()).optional() })).min(1),
  edges: z.array(z.object({ from: z.string(), to: z.string() })).optional(),
});
export const ShaderGraphInputSchema = z.object({
  action: z.enum(['node_types', 'validate', 'create', 'get', 'list', 'remove', 'apply'])
    .describe("'node_types' (the node vocabulary + params) · 'validate' (check a graph, store nothing) · 'create' (validate + store) · 'get' / 'remove' (by graphId) · 'list' · 'apply' (run a graph over an item or the scene)"),
  graph: ShaderGraphJsonSchema.optional().describe('validate / create / apply: {id?, nodes: [{id, type, params?}], edges: [{from, to}]} — a linear chain.'),
  graphId: z.string().optional().describe('get / remove / apply: a stored graph id.'),
  target: z.string().optional().describe("apply: an itemId, or 'scene'."),
  keepSource: z.boolean().optional().describe('apply to an item: keep the source visible (default: hidden).'),
  asItem: z.boolean().optional().describe("apply to 'scene': add the result as an image item instead of returning it."),
})
  .refine((v) => !['validate', 'create'].includes(v.action) || !!v.graph, { message: 'validate / create require graph', path: ['graph'] })
  .refine((v) => !['get', 'remove'].includes(v.action) || !!v.graphId, { message: 'get / remove require graphId', path: ['graphId'] })
  .refine((v) => v.action !== 'apply' || (!!v.target && (!!v.graph || !!v.graphId)), { message: "apply requires target (an itemId or 'scene') and graph or graphId", path: ['target'] });
export type ShaderGraphInput = z.infer<typeof ShaderGraphInputSchema>;

export const TextEffectInputSchema = z.object({
  action: z.enum(['apply', 'list'])
    .describe("'apply' (explode a text item into animated characters) · 'list' (the 37 effects with key/label/definition, for a picker)"),
  itemId: z.string().optional().describe('apply: the text item to animate. Must be a text item with non-whitespace content.'),
  effect: z.string().optional().describe("apply: effect key from 'list' (e.g. scattered, decrypt, matrix, burn, fireworks, rain, blackhole)."),
  duration: z.number().positive().optional().describe('apply: seconds for the whole effect (default 2.5). Every effect ends AT REST, so this is the settle time.'),
  seed: z.number().int().optional().describe('apply: PRNG seed (default 1). Same seed + same text = identical animation, so exports are reproducible.'),
  gradient: z.boolean().optional().describe("apply: false keeps each character's authored fill. Default TRUE — the upstream effects all end by painting the block with a gradient, which is what their reference frames show."),
  gradientStops: z.array(z.string()).optional().describe('apply: hex colors overriding the effect\'s own gradient.'),
  gradientDirection: z.enum(['vertical', 'horizontal', 'radial', 'diagonal']).optional().describe('apply: gradient axis across the text block.'),
  gradientSteps: z.number().int().positive().optional().describe('apply: quantization steps in the gradient ramp.'),
  keepSource: z.boolean().optional().describe('apply: leave the original text item in place instead of removing it — the escape hatch when relations/keyframes reference its id.'),
  startAt: z.number().min(0).optional().describe('apply: seconds to delay the whole effect. Every effect plays from t=0 otherwise, so in a multi-shot video they all fire on the opening frame and only the first title reads. The characters are held invisible until this time rather than sitting in their end state.'),
  hideAfter: z.number().positive().optional().describe('apply: seconds after which the characters disappear. They survive to the end of the clip otherwise, so a caption from shot one is still on screen in shot four.'),
  options: z.record(z.string(), z.unknown()).optional().describe('apply: per-effect knobs, passed through verbatim (each of the 37 has its own). Spread FIRST, so named fields above win on collision.'),
})
  .refine((v) => v.action !== 'apply' || (!!v.itemId && !!v.effect), { message: 'apply requires itemId and effect', path: ['effect'] });
export type TextEffectInput = z.infer<typeof TextEffectInputSchema>;

/**
 * pinepaper_shatter_image — split a raster into a grid of per-tile rasters.
 * Deliberately INERT on its own: the pieces sit exactly where the picture was
 * until something animates them (blast relations, per-tile keyframes, physics).
 */
export const ShatterImageInputSchema = z.object({
  itemId: z.string().describe('The raster to shatter (or a group containing one).'),
  pieces: z.number().int().positive().max(2500).optional().describe('Approximate piece count (default 100); the grid solves for square-ish tiles at the source aspect, so 100 of a 3:2 photo lands as 12×8.'),
  rows: z.number().int().positive().max(50).optional().describe('Exact grid rows — overrides pieces.'),
  cols: z.number().int().positive().max(50).optional().describe('Exact grid cols — overrides pieces.'),
  keepSource: z.boolean().optional().describe('No longer needed: the photo is always kept, hidden, for the next cut.'),
});
export type ShatterImageInput = z.infer<typeof ShatterImageInputSchema>;

/**
 * pinepaper_import_layered_character — land a decomposed character illustration
 * (See-through / PSD-style layer dump) as one Group of role-bound parts.
 *
 * The decomposition model does NOT run here (GPU, minutes/image) — the caller
 * runs it wherever it fits and imports the output. Roles are the exact tokens
 * the `expresses` presets read, so blink/smile work with zero further wiring.
 */
export const ImportLayeredCharacterInputSchema = z.object({
  info: z.record(z.string(), z.unknown()).describe('The decomposer manifest (See-through meta.json contents): layer tags, xyxy rects, depth_median, frame_size [h, w].'),
  images: z.record(z.string(), z.string()).describe('Layer tag → image source. PNG data URLs are the reliable path; https URLs work when CORS allows. ~20 layers of base64 is a large call — URLs when you can.'),
  position: PositionSchema.optional().describe('Where to place the character (default canvas center).'),
  scale: z.number().positive().optional().describe('Uniform scale applied after the shared frame→canvas fit.'),
  name: z.string().optional().describe('Group name.'),
})
  .refine((v) => Object.keys(v.images).length > 0, { message: 'images must contain at least one layer', path: ['images'] });
export type ImportLayeredCharacterInput = z.infer<typeof ImportLayeredCharacterInputSchema>;

/**
 * pinepaper_game — the game-logic primitives (A* pathfinding, tilemaps) as
 * PURE COMPUTATION over the canvas: paths feed moves_along_path, collision
 * rects feed the physics world, the map JSON persists in the project document.
 *
 * Multiplayer (EventSync) is deliberately absent: it is a client-runtime
 * protocol between live peers, not a canvas operation — an MCP call has no
 * peer to synchronize with.
 */
export const GameInputSchema = z.object({
  action: z.enum(['pathfind', 'create_tilemap'])
    .describe("'pathfind' (A* over a grid/obstacles → [{x,y}] waypoints for moves_along_path) · 'create_tilemap' (board data + pathfinding grid + merged collision rects)"),
  // pathfind
  grid: z.object({
    cols: z.number().int().positive(),
    rows: z.number().int().positive(),
    cellSize: z.number().positive().optional().describe('World units per cell (default 1).'),
    origin: PositionSchema.optional().describe('World position of cell (0,0).'),
    blocked: z.array(z.number()).optional().describe('A MASK, not a list of indices: one entry per cell, cols*rows long, row-major, non-zero meaning blocked. The engine reads blocked[y * cols + x].'),
    obstacles: z.array(z.object({ x: z.number(), y: z.number(), width: z.number(), height: z.number() }))
      .optional().describe('World-space rects to block — pass item bounds and the walls block the board.'),
  }).optional().describe('pathfind: the board.')
    // A MASK AND AN INDEX LIST LOOK IDENTICAL TO A TYPE CHECKER.
    //
    // `blocked` is read as blocked[y * cols + x], so passing the INDICES of the
    // blocked cells — the other obvious reading — blocks cells 0..n-1 by their
    // values instead, and the answer comes back as a plausible "no path" with
    // nothing wrong on the face of it. The length tells the two apart for free.
    .refine((g) => !g?.blocked || g.blocked.length === g.cols * g.rows, {
      message: 'grid.blocked must have exactly cols*rows entries — one per cell, non-zero meaning blocked. A list of blocked cell INDICES is a different thing and produces a wrong board rather than an error.',
      path: ['blocked'],
    }),
  start: PositionSchema.optional().describe('pathfind: start, WORLD coordinates.'),
  goal: PositionSchema.optional().describe('pathfind: goal, WORLD coordinates.'),
  diagonal: z.boolean().optional().describe('pathfind: 8-way movement (default true). Never cuts corners.'),
  // create_tilemap
  cols: z.number().int().positive().max(500).optional().describe('create_tilemap: board width in tiles.'),
  rows: z.number().int().positive().max(500).optional().describe('create_tilemap: board height in tiles.'),
  tileSize: z.number().positive().optional().describe('create_tilemap: world units per tile (default 32).'),
  origin: PositionSchema.optional().describe('create_tilemap: world position of tile (0,0).'),
  tileset: z.array(z.object({
    id: z.number().int().positive().describe('1-based; 0 is empty'),
    name: z.string().optional(),
    solid: z.boolean().optional().describe('Blocks movement — feeds the grid and collision rects.'),
    fill: z.string().optional().describe('Solid color for simple rendering.'),
  })).optional().describe('create_tilemap: tile definitions.'),
  fills: z.array(z.object({
    x0: z.number().int(), y0: z.number().int(), x1: z.number().int(), y1: z.number().int(),
    tileId: z.number().int(),
  })).optional().describe('create_tilemap: tile-space rects painted in order — walls, floors, platforms.'),
})
  .refine((v) => v.action !== 'pathfind' || (!!v.grid && !!v.start && !!v.goal), { message: 'pathfind requires grid, start, goal', path: ['grid'] })
  .refine((v) => v.action !== 'create_tilemap' || (v.cols !== undefined && v.rows !== undefined), { message: 'create_tilemap requires cols and rows', path: ['cols'] });
export type GameInput = z.infer<typeof GameInputSchema>;

/**
 * pinepaper_world3d — the additive 3D renderer layer under the Paper canvas:
 * terrain, sky, shadows, an addressable actor stage, and a directed camera.
 * Paper.js keeps every vector item and export path; the world composites
 * underneath. `describe` returns the full parameter schema from the engine
 * itself — the tool does not restate it, so it cannot drift.
 */
export const World3DInputSchema = z.object({
  action: z.enum([
    'create', 'describe', 'configure', 'add_actor', 'remove_actor', 'list_actors', 'set_actor_pose',
    'set_camera', 'add_object', 'remove_object', 'remove_world',
    'extrude_path', 'lathe_path', 'list_meshes', 'remove_mesh',
    'add_light', 'set_light', 'remove_light', 'list_lights',
    'add_material', 'set_material', 'remove_material', 'list_materials',
    'import_obj', 'import_gltf', 'list_mesh_clips', 'set_mesh_clip',
    'set_nav_target', 'get_nav_target', 'ground_height', 'raycast',
    'dolly_camera', 'pan_camera', 'world_to_canvas', 'canvas_to_ground',
    'add_body', 'remove_body', 'list_bodies', 'step_physics', 'impulse', 'set_velocity', 'fire_projectile',
    'line_of_sight', 'set_mesh_instances', 'cube_field', 'animate_mesh_instances',
    'add_constraint', 'remove_constraint', 'list_constraints', 'constraint_types',
    'set_env_map', 'set_post_fx', 'add_cloth', 'add_soft_body', 'add_thermal_mesh', 'add_gas', 'add_collider',
    'blueprint_overlay', 'procedural_material',
    // Three.js parity: hierarchy, morphs, procedural 3D / CSG / graphs, controls
    'reparent_node', 'get_node_matrix', 'get_node_position', 'set_mesh_morph_weights',
    'add_geometry_graph', 'add_material_graph', 'add_text3d', 'add_csg', 'add_convex_hull',
    'enable_orbit_controls', 'disable_orbit_controls', 'attach_transform_controls', 'detach_transform_controls', 'set_transform_mode',
    // Scale & XR: LOD, chunked terrain, instanced meshes, WebXR
    'add_lod', 'add_lod_level', 'remove_lod', 'list_lods', 'update_lods',
    'enable_chunked_terrain', 'disable_chunked_terrain', 'chunked_terrain_status',
    'add_instanced_mesh', 'list_instanced_meshes', 'xr_status', 'enable_xr',
    // Multi-pass render graph, textures, ShaderMaterial, ThreeCompat meshes & attributes
    'create_render_target', 'remove_render_target', 'list_render_targets',
    'add_render_pass', 'remove_render_pass', 'list_render_passes',
    'add_scene_pass', 'add_simulation_pass', 'add_bloom_pass', 'set_render_pipeline_mode',
    'register_texture', 'remove_texture', 'list_textures',
    'register_shader_material', 'remove_shader_material', 'list_shader_materials',
    'add_three_mesh', 'update_mesh_attribute',
    // 2D <-> 3D portal compositor & engine capability discovery
    'set_portal_mask', 'update_portal_mask', 'remove_portal_mask', 'get_portal_mask',
    'list_world_capabilities',
  ])
    .describe("'create' (a preset world) · 'describe' (every parameter with type/range — CALL THIS before configure) · 'configure' (live deep-merge patch, schema-validated) · actor ops · 'set_camera' (follow|fixed|orbit) · object ops · 'remove_world' · MESH AUTHORING: 'extrude_path' / 'lathe_path' turn a canvas path into real geometry, 'list_meshes', 'remove_mesh' · 'add_light' / 'set_light' / 'remove_light' / 'list_lights' (at most 8 point lights) · 'add_material' / 'set_material' / 'remove_material' / 'list_materials'"),
  spec: z.union([z.string(), z.record(z.string(), z.unknown())]).optional().describe("create: a preset id ('forest', 'snowMountain', …) or a full world spec object."),
  character: z.union([z.boolean(), z.record(z.string(), z.unknown())]).optional().describe('create: include the walkable character (true/config).'),
  control: z.boolean().optional().describe('create: true lets a viewer walk the character with the keyboard (arrows/WASD, Space jumps, Shift runs) when the scene plays in the studio. Needs the character.'),
  patch: z.record(z.string(), z.unknown()).optional().describe('configure: partial world spec, deep-merged and validated — a wrong key errors naming the right one. Colours (env.zenith, env.horizon, env.fogColor, env.sunColor, env.ambient, env.lowColor … env.propColorB) take hex ("#03050c") or [r, g, b] in 0..1.'),
  actorId: z.string().optional().describe('Actor id — add_actor (optional, generated if omitted) / remove_actor / set_actor_pose / set_camera target.'),
  x: z.number().optional().describe('World-space x — add_actor / add_object.'),
  z: z.number().optional().describe('World-space z — add_actor / add_object.'),
  height: z.number().optional().describe('add_actor / add_object: size in world units.'),
  sprite: z.string().optional().describe('add_actor: a canvas item id to use as the sprite.'),
  live: z.boolean().optional().describe('add_actor: re-rasterize the item as it animates — a rigged character PERFORMS in the world instead of standing there as a photograph of itself.'),
  pose: z.record(z.string(), z.unknown()).optional().describe('set_actor_pose: { x?, z?, angle?, … } — the setter a timeline or agent drives.'),
  camera: z.record(z.string(), z.unknown()).optional().describe("set_camera: { mode: 'follow'|'fixed'|'orbit', target?, radius?, speed?, eye?, lookAt? }."),
  object: z.record(z.string(), z.unknown()).optional().describe("add_object: { x, z, height?, color?, y? } (defaults to sitting on the terrain). metalness and roughness are ACCEPTED AND IGNORED here: a plain object is drawn by the prop shader, which has no such uniform, so they are stored and listed and never reach a pixel. They render on the MESH path only — 'extrude_path' / 'lathe_path' and imported geometry. Use a material there instead of setting them here and seeing nothing."),
  objectId: z.string().optional().describe('remove_object: the object id.'),

  // --- Mesh authoring: a canvas path becomes real geometry -----------------
  pathId: z.string().optional().describe("extrude_path / lathe_path: the canvas path to turn into geometry. Extrude sweeps it along depth; lathe revolves its profile around the Y axis. The path is unchanged — the mesh is new."),
  mesh: z.object({
    id: z.string().optional().describe('Mesh id (generated if omitted).'),
    depth: z.number().optional().describe('extrude_path: how far to sweep, in WORLD units (default 1). Not pixels: the outline is canvas px × unitsPerPixel.'),
    unitsPerPixel: z.number().optional().describe('Canvas pixels → world units (default 0.01, so a 200 px outline is 2 world units). The whole scale relationship between the drawing and the world.'),
    // Declared here, or z.object() strips them before the emitter's spread
    // can pass them on.
    upright: z.boolean().optional().describe('extrude_path: stand the drawing up (canvas up = world up, extruded along Z) — a sign, a letter, a cut-out. Default false: flat, a floor plan in XZ extruded along Y.'),
    placement: z.enum(['centered', 'canvas']).optional().describe("extrude_path: 'centered' (default) centres the mesh on x/z with its BASE at y, so it stands on the ground at the point you give. 'canvas' keeps the outline's canvas position (× unitsPerPixel), the older behaviour."),
    caps: z.boolean().optional().describe('extrude_path: close the two ends. A capped extrude is a solid; an uncapped one is a ribbon.'),
    segments: z.number().optional().describe('extrude_path: segments along the sweep · lathe_path: segments around the revolution.'),
    arc: z.number().optional().describe('lathe_path: how far round to revolve, in degrees. 360 is a full solid of revolution; less leaves it open.'),
    flatness: z.number().optional().describe('Curve flattening tolerance when the path is sampled into rings — smaller is finer and heavier.'),
    // Read by the generator, so declared here: z.object() would otherwise strip
    // them before it runs and every mesh would come out the default grey.
    color: z.union([z.string(), z.array(z.number())]).optional().describe('Mesh colour: hex or [r,g,b] (0..255 or 0..1). Default light grey.'),
    metalness: z.number().min(0).max(1).optional(),
    roughness: z.number().min(0).max(1).optional(),
    material: z.union([z.string(), z.record(z.string(), z.unknown())]).optional().describe("The id of a shared material (add_material), or a surface of the mesh's own ({ color, metalness, roughness, emissive … }). The mesh's own color, metalness and roughness win."),
    materialId: z.string().optional().describe('The same as material, for an id.'),
    uniforms: z.record(z.string(), z.unknown()).optional().describe('Raw shader uniforms (diffuse, metalness, roughness …) — win over color / metalness / roughness.'),
    x: z.number().optional().describe('Placement in world space.'),
    y: z.number().optional().describe('Placement in world space (omit to let it sit where the terrain puts it).'),
    z: z.number().optional().describe('Placement in world space.'),
    rotY: z.number().optional().describe('Rotation about the Y axis, in RADIANS — the value is stored raw and fed straight to cos()/sin() in the shader, with no conversion anywhere on the path. This is an exception to the degrees convention every other angle in this surface follows; pass rotYDegrees instead if you would rather write degrees. (`arc` on lathe_path IS degrees — the engine converts that one.)'),
    rotYDegrees: z.number().optional().describe('Rotation about the Y axis in degrees, converted to radians for you. Convenience only — the engine and the mesh provenance record both speak rotY in radians, so a round-tripped capture uses rotY.'),
    scale: z.number().optional().describe('Uniform scale applied after the geometry is built.'),
    doubleSided: z.boolean().optional().describe('Draw back faces too. An uncapped extrude usually wants this.'),
  }).optional().describe("extrude_path / lathe_path options. These field names ARE the ones the engine records as the mesh's provenance, so a mesh captured in a design graph can be rebuilt by spreading its meshProvenance.opts straight back in here."),
  meshId: z.string().optional().describe('The mesh id: remove_mesh, set_mesh_instances, animate_mesh_instances, mesh clips. On cube_field it names the new field (generated if omitted).'),

  // --- Lights ---------------------------------------------------------------
  light: z.object({
    id: z.string().optional().describe('Light id (generated if omitted).'),
    x: z.number().optional().describe('World-space x (default 0).'),
    y: z.number().optional().describe('World-space y (default 3 — above the ground, not on it).'),
    z: z.number().optional().describe('World-space z (default 0).'),
    color: z.union([z.string(), z.array(z.number()).length(3)]).optional().describe('Hex ("#ffdca0") or linear RGB [r, g, b], each component ≥ 0 and may exceed 1 for a brighter light (default [1, 0.86, 0.62], a warm lamp).'),
    intensity: z.number().optional().describe('Brightness (default 6).'),
    range: z.number().optional().describe('How far the light reaches, in world units (default 20).'),
  }).optional().describe('add_light / set_light: the light spec. At most 8 point lights exist at once — the shader array is fixed-size, so a ninth is refused by name rather than ignored.'),
  lightId: z.string().optional().describe('set_light / remove_light: the light id.'),

  // --- Materials ------------------------------------------------------------
  material: z.object({
    id: z.string().optional().describe('Material id (generated if omitted).'),
    color: z.union([z.string(), z.array(z.number()).length(3)]).optional().describe('Base colour: hex ("#e9e4d8") or linear RGB [r, g, b] in 0..1 (default [0.8, 0.8, 0.82]).'),
    emissive: z.union([z.string(), z.array(z.number()).length(3)]).optional().describe('Light the surface emits regardless of the scene: hex or [r, g, b] in 0..1 (default [0, 0, 0]).'),
    metalness: z.number().min(0).max(1).optional().describe('0 dielectric → 1 metal.'),
    roughness: z.number().min(0).max(1).optional().describe('0 mirror → 1 fully diffuse. Floored at 0.045: a true zero is a numerically unstable mirror.'),
    emissiveIntensity: z.number().min(0).optional().describe('Scales `emissive` before the frame is built, so it reaches every path that draws emissive.'),
    opacity: z.number().min(0).max(1).optional().describe('Material opacity (0..1).'),
    doubleSided: z.boolean().optional().describe('Render both front and back faces.'),
    envMapIntensity: z.number().min(0).optional().describe('IBL environment lighting multiplier.'),
    normalMap: z.string().optional().describe('Registered texture id or data URL for tangent-space normal map.'),
    normalScale: z.number().optional().describe('Normal map bump strength (default 1.0).'),
    metallicRoughnessMap: z.string().optional().describe('Registered texture id or data URL for glTF metallicRoughness map (B=metalness, G=roughness).'),
    aoMap: z.string().optional().describe('Registered texture id or data URL for ambient occlusion map (R channel).'),
    aoMapIntensity: z.number().min(0).optional().describe('Ambient occlusion map strength (default 1.0).'),
    emissiveMap: z.string().optional().describe('Registered texture id or data URL for emissive colour map.'),
    emissiveMapStrength: z.number().min(0).optional().describe('Multiplier for emissiveMap contribution (default 1.0).'),
    alphaMap: z.string().optional().describe('Registered texture id or data URL for alpha opacity mask (R channel).'),
    clearcoat: z.number().min(0).max(1).optional().describe('A lacquer layer over the base — car paint, varnished wood.'),
    clearcoatRoughness: z.number().min(0).max(1).optional().describe("The coat's own roughness. NOT floored like the base, so a mirror-smooth lacquer stays expressible."),
    transmission: z.number().min(0).max(1).optional().describe('Screen-space transmission/refraction weight (0 opaque → 1 glass).'),
    ior: z.number().min(1).max(2.5).optional().describe('Index of refraction (default 1.5 glass).'),
    thickness: z.number().min(0).optional().describe('Transmissive volume thickness for Beer-Lambert attenuation.'),
    attenuationColor: z.union([z.string(), z.array(z.number()).length(3)]).optional().describe('Beer-Lambert volume absorption tint: hex or [r, g, b] in 0..1.'),
    attenuationDistance: z.number().positive().optional().describe('Mean free path distance before attenuationColor dominates.'),
    dispersion: z.number().min(0).optional().describe('Chromatic refractive dispersion strength (default 0.0).'),
    iridescence: z.number().min(0).max(1).optional().describe('Thin-film iridescence weight (0..1).'),
    iridescenceIOR: z.number().min(1).max(2.5).optional().describe('Thin-film layer index of refraction (default 1.3).'),
    iridescenceThickness: z.number().min(0).optional().describe('Thin-film thickness in nanometres (default 380).'),
    specularIntensity: z.number().min(0).max(1).optional().describe('Dielectric specular weight (default 1.0).'),
    specularColor: z.union([z.string(), z.array(z.number()).length(3)]).optional().describe('Dielectric F0 specular tint: hex or [r, g, b] in 0..1.'),
    sheenColor: z.union([z.string(), z.array(z.number()).length(3)]).optional().describe('Retroreflective sheen colour — cloth, velvet: hex or [r, g, b] in 0..1.'),
    sheenRoughness: z.number().min(0).max(1).optional().describe('How broad the sheen lobe is.'),
    anisotropy: z.number().min(0).max(1).optional().describe('Anisotropic highlight strength (0..1).'),
    anisotropyRotation: z.number().optional().describe('Anisotropic tangent rotation in RADIANS.'),
  }).optional().describe("add_material / set_material: a NAMED, SHARED MeshPhysicalMaterial surface referenced by many objects, so one edit restyles all of them. Supports clearcoat, sheen, transmission, dispersion, iridescence, anisotropy, and PBR texture maps on the mesh path."),
  materialId: z.string().optional().describe('set_material / remove_material: the material id.'),
  constraint: z.object({
    node: z.string().min(1).describe('The world node the rule moves: an actor, object, mesh, light, group or camera id.'),
    type: z.enum(['tracks_to_world', 'copies_transform_world', 'child_of_world', 'follows_path_world', 'limits_transform_world']).describe('The constraint rule.'),
    target: z.string().min(1).nullable().optional().describe('The world node it follows: required by tracks_to_world, copies_transform_world and child_of_world; follows_path_world and limits_transform_world take none.'),
    params: z.record(z.string(), z.unknown()).optional().describe("The rule's own params; one it does not declare is refused by name."),
  }).strict().optional().describe('add_constraint: { node, type, target?, params? }.'),
  constraintId: z.string().optional().describe('remove_constraint: the id add_constraint returned.'),
  envMap: z.union([
    z.literal(false),
    z.enum(['studio_softbox', 'pro_studio_cyc', 'warm_loft', 'outdoor_sky', 'neon_stage', 'none']),
    z.object({
      preset: z.enum(['studio_softbox', 'pro_studio_cyc', 'warm_loft', 'outdoor_sky', 'neon_stage', 'none']).optional(),
      intensity: z.number().min(0).optional(),
      rotation: z.number().optional().describe('RADIANS about the vertical axis.'),
      backdrop: z.boolean().optional().describe('true also shows the environment as the sky.'),
    }).strict(),
  ]).optional().describe("set_env_map: image-based lighting from a procedural environment — a preset name, { preset, intensity, rotation, backdrop }, or false / 'none' to remove it."),
  postFx: z.union([z.literal(false), z.object({
    enabled: z.boolean().optional(),
    ao: z.number().min(0).optional(), bloom: z.number().min(0).optional(), exposure: z.number().min(0).optional(),
    vignette: z.number().min(0).optional(), dof: z.number().min(0).optional(), focusDist: z.number().min(0).optional(),
    focusRange: z.number().min(0).optional(), ssr: z.number().min(0).optional(),
    toneMapping: z.enum(['aces', 'agx', 'reinhard', 'none']).optional(),
    inkOutline: z.union([z.boolean(), z.record(z.string(), z.unknown())]).optional(),
  }).strict()]).optional().describe('set_post_fx: the 3D post-processing stack, merged into what is set; false turns it off.'),
  simulation: z.record(z.string(), z.unknown()).optional().describe("add_cloth / add_soft_body / add_thermal_mesh / add_gas: the simulation's spec (see the action list)."),
  collider: z.object({ min: z.array(z.number()).length(3), max: z.array(z.number()).length(3) }).passthrough().optional().describe('add_collider: a solid box, { min: [x, y, z], max: [x, y, z] } in world units.'),
  overlay: z.object({
    name: z.string().optional(),
    theme: z.enum(['drafting_paper', 'blueprint_cyan']).optional(),
    drawFrame: z.boolean().optional(), drawGrid: z.boolean().optional(), showLabels: z.boolean().optional(),
    callouts: z.array(z.object({
      id: z.string().optional(), number: z.union([z.number(), z.string()]).optional(), label: z.string().optional(), sublabel: z.string().optional(),
      point: z.array(z.number()).min(2).max(3).describe('The 3D point the balloon points at, [x, y, z] in world units.'),
      radius: z.number().positive().optional(),
    }).passthrough()).optional(),
    titleBlock: z.record(z.string(), z.unknown()).optional(),
  }).passthrough().optional().describe('blueprint_overlay: a drafting overlay drawn on the canvas over the world.'),
  materialPreset: z.enum(['brushed_metal', 'anodized_grain', 'carbon_fiber', 'leatherette', 'walnut_wood', 'optical_engraving', 'silk_weave', 'water_surface', 'pond_water', 'lake_water', 'liquid_metal']).optional().describe('procedural_material: which surface to bake.'),
  materialOptions: z.record(z.string(), z.unknown()).optional().describe('procedural_material: options for the bake, such as size and colour.'),

  // --- Import ---------------------------------------------------------------
  source: z.string().optional().describe('import_obj: the OBJ file TEXT. import_gltf: the .gltf JSON TEXT with its buffers embedded. A URL, data: URI or file path is NOT fetched (the string is parsed as JSON), so a .glb cannot be imported here.'),
  importOptions: z.record(z.string(), z.unknown()).optional().describe('import_obj / import_gltf: placement and scale options, passed through to the engine.'),
  clip: z.string().optional().describe('set_mesh_clip: which imported animation clip a skinned mesh plays.'),
  crossfade: z.number().optional().describe('set_mesh_clip: seconds to blend out of the clip that was playing. The blend happens in LOCAL pose space — a palette cannot be blended after the fact.'),

  // --- Navigation, picking and the camera ----------------------------------
  navTarget: z.enum(['2d', '3d']).optional().describe("set_nav_target: which layer the pointer drives — '2d' the Paper canvas, '3d' the world."),
  point: z.object({ x: z.number(), y: z.number().optional(), z: z.number().optional() }).optional()
    .describe('The point to convert. ground_height: {x, z} in WORLD coordinates (the terrain height there; y is read as z if z is absent). canvas_to_ground: {x, y} in CANVAS pixels. world_to_canvas: {x, y, z?} in world coordinates.'),
  origin: z.array(z.number()).length(3).optional().describe('raycast: ray origin in world space, [x, y, z].'),
  direction: z.array(z.number()).length(3).optional().describe('raycast: ray direction in world space, [x, y, z]. Need not be normalised.'),
  multiplier: z.number().optional().describe('dolly_camera: greater than 1 moves away, less than 1 moves closer.'),
  dx: z.number().optional().describe('pan_camera: horizontal pan in SCREEN pixels.'),
  dy: z.number().optional().describe('pan_camera: vertical pan in SCREEN pixels.'),

  // --- Physics in the world -------------------------------------------------
  body: z.record(z.string(), z.unknown()).optional()
    .describe('add_body / fire_projectile: the body spec. Deliberately NARROW — a sphere or a capsule under gravity, colliding with the world (terrain, objects, actors, imported meshes). There is no stacking solver and no joints; for those use pinepaper_physics, which is the 2D world.'),
  bodyId: z.string().optional().describe('remove_body / impulse / set_velocity: the body id.'),
  vector: z.array(z.number()).length(3).optional().describe('impulse: the impulse to apply, [x, y, z]. set_velocity: the velocity to set, [x, y, z].'),
  dt: z.number().optional().describe('step_physics: seconds to advance. Returns the contacts made and the bodies removed in that step.'),
  from: z.array(z.number()).length(3).optional().describe('line_of_sight: the eye point, [x, y, z].'),
  to: z.array(z.number()).length(3).optional().describe('line_of_sight: the target point, [x, y, z].'),
  instances: z.array(z.array(z.number())).optional()
    .describe('set_mesh_instances / cube_field: one entry per copy, six numbers each — x, y, z, scale, rotY (RADIANS), and a free variant a shader may read for per-instance colour or phase. On cube_field it replaces the cols × rows grid.'),

  // --- Instanced box fields --------------------------------------------------
  cols: z.number().int().min(1).optional().describe('cube_field: boxes across. cols × rows is at most 10000.'),
  rows: z.number().int().min(1).optional().describe('cube_field: boxes deep.'),
  spacing: z.number().positive().optional().describe('cube_field: distance between box centres in world units (default size × 1.2).'),
  size: z.number().positive().optional().describe('cube_field: the width and depth of each box in world units (default 1). height sets how tall (default the same as size).'),
  color: z.union([z.string(), z.array(z.number())]).optional().describe('cube_field: one colour for the whole field, hex or [r, g, b].'),
  y: z.number().optional().describe('cube_field: world-space y of the field (omit to let it sit where the terrain puts it).'),
  motion: z.record(z.string(), z.string()).optional()
    .describe('cube_field / animate_mesh_instances: an expression per channel (x, y, z, scale, rotY, variant), evaluated for every copy on the scene clock. Variables: t (seconds), i, n, col, row, cols, rows, u, v, d (distance from the field centre) and the base x, y, z, scale, rotY, variant. A ripple: { y: "0.6*sin(d*1.5 - t*3)" }. Give motion OR keyframes, not both.'),
  keyframes: z.array(z.object({
    t: z.number().min(0).describe('Seconds on the scene clock.'),
    instances: z.array(z.array(z.number())).describe('Every copy at that time, six numbers each. Each key must describe the same number of copies as the mesh has.'),
  })).optional().describe('cube_field / animate_mesh_instances: whole-field poses the copies move between.'),
  loop: z.boolean().optional().describe('cube_field / animate_mesh_instances: repeat the keyframes.'),

  // --- Three.js parity, PBR, Multi-Pass Render Graph & Portal Compositor ----
  id: z.string().optional().describe('Resource id for LOD, InstancedMesh, RenderTarget, RenderPass, ScenePass, SimulationPass, BloomPass, Texture, ShaderMaterial, or ThreeMesh actions.'),
  nodeId: z.string().optional().describe('World node id for reparent_node, get_node_matrix, get_node_position, attach_transform_controls, or add_lod_level.'),
  parentId: z.string().nullable().optional().describe('reparent_node: new parent node id, or null to attach to scene root.'),
  keepWorldTransform: z.boolean().optional().describe('reparent_node: preserve world-space transform when changing parent (Three.js attach parity).'),
  weights: z.array(z.number()).optional().describe('set_mesh_morph_weights: morphTargetInfluences array (up to 64 blendshapes).'),
  graph: z.record(z.string(), z.unknown()).optional().describe('add_geometry_graph / add_material_graph: node graph spec.'),
  text3d: z.record(z.string(), z.unknown()).optional().describe('add_text3d: extruded 3D text spec ({ text, size?, depth?, bevelEnabled?, ... }).'),
  csg: z.record(z.string(), z.unknown()).optional().describe('add_csg: CSG boolean spec ({ op: "union"|"subtract"|"intersect", a, b, ... }).'),
  convexHull: z.record(z.string(), z.unknown()).optional().describe('add_convex_hull: watertight 3D convex hull spec ({ points, ... }).'),
  controls: z.record(z.string(), z.unknown()).optional().describe('enable_orbit_controls / attach_transform_controls options.'),
  transformMode: z.enum(['translate', 'rotate', 'scale']).optional().describe('set_transform_mode: gizmo mode.'),
  lod: z.record(z.string(), z.unknown()).optional().describe('add_lod: LOD controller options.'),
  distance: z.number().optional().describe('add_lod_level: camera distance threshold in world units.'),
  hysteresis: z.number().optional().describe('add_lod_level: hysteresis margin in world units.'),
  cameraPos: z.array(z.number()).length(3).optional().describe('update_lods: optional camera position override [x, y, z].'),
  terrain: z.record(z.string(), z.unknown()).optional().describe('enable_chunked_terrain: streaming chunk terrain spec.'),
  instancedMesh: z.record(z.string(), z.unknown()).optional().describe('add_instanced_mesh: Three.js InstancedMesh spec ({ count, geometryType?, ... }).'),
  enabled: z.boolean().optional().describe('enable_xr: enable or disable WebXR support.'),
  renderTarget: z.record(z.string(), z.unknown()).optional().describe('create_render_target: WebGLRenderTarget options ({ width?, height?, float?, ... }).'),
  renderPass: z.record(z.string(), z.unknown()).optional().describe('add_render_pass / add_scene_pass / add_simulation_pass / add_bloom_pass spec.'),
  pipelineMode: z.enum(['default', 'graph']).optional().describe('set_render_pipeline_mode: switch between default and multi-pass graph renderer.'),
  texture: z.record(z.string(), z.unknown()).optional().describe('register_texture: DataTexture ({ data, width, height, ... }) or CanvasTexture spec.'),
  shaderMaterial: z.record(z.string(), z.unknown()).optional().describe('register_shader_material: GLSL ShaderMaterial spec ({ vertexShader?, fragmentShader?, uniforms?, ... }).'),
  threeMesh: z.record(z.string(), z.unknown()).optional().describe('add_three_mesh: { geometry, material?, ...opts } using ThreeCompat BufferGeometry / TubeGeometry / SphereGeometry.'),
  attrName: z.string().optional().describe('update_mesh_attribute: vertex attribute name (e.g. "position", "normal", "uv").'),
  attrData: z.array(z.number()).optional().describe('update_mesh_attribute: flat float array written as Float32Array.'),
  portalMask: z.record(z.string(), z.unknown()).optional().describe('set_portal_mask / update_portal_mask: 2D <-> 3D portal compositor spec.'),
})
  .refine((v) => v.action !== 'animate_mesh_instances' || !!v.meshId, { message: 'animate_mesh_instances requires meshId: the instanced mesh to drive (cube_field returns it)', path: ['meshId'] })
  .refine((v) => !(v.motion && v.keyframes), { message: 'give motion OR keyframes, not both: they would write the same copies', path: ['keyframes'] })
  .refine((v) => v.action !== 'configure' || !!v.patch, { message: 'configure requires patch', path: ['patch'] })
  // ground_height reads a WORLD (x, z); y is accepted in z's place for older callers.
  .refine((v) => v.action !== 'ground_height' || (!!v.point && (v.point.z !== undefined || v.point.y !== undefined)), { message: 'ground_height requires point {x, z} (world coordinates)', path: ['point'] })
  .refine((v) => v.action !== 'canvas_to_ground' || (!!v.point && v.point.y !== undefined), { message: 'canvas_to_ground requires point {x, y} (canvas coordinates)', path: ['point'] })
  .refine((v) => v.action !== 'world_to_canvas' || (!!v.point && v.point.y !== undefined), { message: 'world_to_canvas requires point {x, y, z?} (world coordinates)', path: ['point'] })
  .refine((v) => !['remove_actor', 'set_actor_pose'].includes(v.action) || !!v.actorId, { message: 'this action requires actorId', path: ['actorId'] })
  .refine((v) => v.action !== 'set_actor_pose' || !!v.pose, { message: 'set_actor_pose requires pose', path: ['pose'] })
  .refine((v) => v.action !== 'set_camera' || !!v.camera, { message: 'set_camera requires camera', path: ['camera'] })
  .refine((v) => v.action !== 'add_object' || !!v.object, { message: 'add_object requires object', path: ['object'] })
  .refine((v) => v.action !== 'remove_object' || !!v.objectId, { message: 'remove_object requires objectId', path: ['objectId'] })
  .refine((v) => !['extrude_path', 'lathe_path'].includes(v.action) || !!v.pathId, { message: 'this action requires pathId — the canvas path to turn into geometry', path: ['pathId'] })
  .refine((v) => v.action !== 'remove_mesh' || !!v.meshId, { message: 'remove_mesh requires meshId', path: ['meshId'] })
  .refine((v) => v.action !== 'add_light' || !!v.light, { message: 'add_light requires light', path: ['light'] })
  .refine((v) => v.action !== 'set_light' || (!!v.lightId && !!v.light), { message: 'set_light requires lightId and light', path: ['lightId'] })
  .refine((v) => v.action !== 'remove_light' || !!v.lightId, { message: 'remove_light requires lightId', path: ['lightId'] })
  .refine((v) => v.action !== 'add_material' || !!v.material, { message: 'add_material requires material', path: ['material'] })
  .refine((v) => v.action !== 'set_material' || (!!v.materialId && !!v.material), { message: 'set_material requires materialId and material', path: ['materialId'] })
  .refine((v) => v.action !== 'remove_material' || !!v.materialId, { message: 'remove_material requires materialId', path: ['materialId'] })
  .refine((v) => v.action !== 'add_constraint' || !!v.constraint, { message: 'add_constraint requires constraint { node, type, target?, params? }', path: ['constraint'] })
  .refine((v) => v.action !== 'add_constraint' || !v.constraint || ['follows_path_world', 'limits_transform_world'].includes(v.constraint.type) || !!v.constraint.target, { message: 'tracks_to_world, copies_transform_world and child_of_world need constraint.target: the world node to follow', path: ['constraint', 'target'] })
  .refine((v) => v.action !== 'add_constraint' || !v.constraint || !['follows_path_world', 'limits_transform_world'].includes(v.constraint.type) || !v.constraint.target, { message: 'follows_path_world and limits_transform_world act on the node alone: leave constraint.target out', path: ['constraint', 'target'] })
  .refine((v) => v.action !== 'remove_constraint' || !!v.constraintId, { message: 'remove_constraint requires constraintId', path: ['constraintId'] })
  .refine((v) => v.action !== 'set_env_map' || v.envMap !== undefined, { message: "set_env_map requires envMap: a preset name, { preset, intensity, rotation, backdrop }, or false", path: ['envMap'] })
  .refine((v) => v.action !== 'set_post_fx' || v.postFx !== undefined, { message: 'set_post_fx requires postFx: { ao, bloom, exposure, vignette, dof, focusDist, focusRange, ssr, inkOutline } or false', path: ['postFx'] })
  .refine((v) => v.action !== 'add_collider' || !!v.collider, { message: 'add_collider requires collider { min: [x, y, z], max: [x, y, z] }', path: ['collider'] })
  .refine((v) => v.action !== 'procedural_material' || !!v.materialPreset, { message: 'procedural_material requires materialPreset', path: ['materialPreset'] })
  .refine((v) => !['import_obj', 'import_gltf'].includes(v.action) || !!v.source, { message: 'this action requires source', path: ['source'] })
  .refine((v) => !['list_mesh_clips', 'set_mesh_clip'].includes(v.action) || !!v.meshId, { message: 'this action requires meshId', path: ['meshId'] })
  .refine((v) => v.action !== 'set_mesh_clip' || !!v.clip, { message: 'set_mesh_clip requires clip', path: ['clip'] })
  .refine((v) => v.action !== 'set_nav_target' || !!v.navTarget, { message: 'set_nav_target requires navTarget', path: ['navTarget'] })
  .refine((v) => !['ground_height', 'canvas_to_ground', 'world_to_canvas'].includes(v.action) || !!v.point, { message: 'this action requires point', path: ['point'] })
  .refine((v) => v.action !== 'raycast' || (!!v.origin && !!v.direction), { message: 'raycast requires origin and direction', path: ['origin'] })
  .refine((v) => v.action !== 'dolly_camera' || v.multiplier !== undefined, { message: 'dolly_camera requires multiplier', path: ['multiplier'] })
  .refine((v) => v.action !== 'pan_camera' || (v.dx !== undefined && v.dy !== undefined), { message: 'pan_camera requires dx and dy', path: ['dx'] })
  .refine((v) => !['add_body', 'fire_projectile'].includes(v.action) || !!v.body, { message: 'this action requires body', path: ['body'] })
  .refine((v) => !['remove_body', 'impulse', 'set_velocity'].includes(v.action) || !!v.bodyId, { message: 'this action requires bodyId', path: ['bodyId'] })
  .refine((v) => !['impulse', 'set_velocity'].includes(v.action) || !!v.vector, { message: 'this action requires vector', path: ['vector'] })
  .refine((v) => v.action !== 'step_physics' || v.dt !== undefined, { message: 'step_physics requires dt', path: ['dt'] })
  .refine((v) => v.action !== 'line_of_sight' || (!!v.from && !!v.to), { message: 'line_of_sight requires from and to', path: ['from'] })
  .refine((v) => v.action !== 'set_mesh_instances' || (!!v.meshId && !!v.instances), { message: 'set_mesh_instances requires meshId and instances', path: ['meshId'] })
  .refine((v) => !['reparent_node', 'get_node_matrix', 'get_node_position'].includes(v.action) || !!v.nodeId, { message: 'this action requires nodeId', path: ['nodeId'] })
  .refine((v) => v.action !== 'set_mesh_morph_weights' || (!!v.meshId && !!v.weights), { message: 'set_mesh_morph_weights requires meshId and weights', path: ['meshId'] })
  .refine((v) => !['add_geometry_graph', 'add_material_graph'].includes(v.action) || !!v.graph, { message: 'this action requires graph', path: ['graph'] })
  .refine((v) => v.action !== 'add_text3d' || !!v.text3d, { message: 'add_text3d requires text3d', path: ['text3d'] })
  .refine((v) => v.action !== 'add_csg' || !!v.csg, { message: 'add_csg requires csg', path: ['csg'] })
  .refine((v) => v.action !== 'add_convex_hull' || !!v.convexHull, { message: 'add_convex_hull requires convexHull', path: ['convexHull'] })
  .refine((v) => v.action !== 'attach_transform_controls' || !!(v.nodeId || v.meshId), { message: 'attach_transform_controls requires nodeId or meshId', path: ['nodeId'] })
  .refine((v) => v.action !== 'set_transform_mode' || !!v.transformMode, { message: 'set_transform_mode requires transformMode', path: ['transformMode'] })
  .refine((v) => !['add_lod', 'add_lod_level', 'remove_lod', 'add_instanced_mesh', 'create_render_target', 'remove_render_target', 'add_render_pass', 'remove_render_pass', 'add_scene_pass', 'add_simulation_pass', 'add_bloom_pass', 'register_texture', 'remove_texture', 'register_shader_material', 'remove_shader_material', 'add_three_mesh'].includes(v.action) || !!v.id, { message: 'this action requires id', path: ['id'] })
  .refine((v) => v.action !== 'add_lod_level' || !!(v.nodeId || v.meshId), { message: 'add_lod_level requires nodeId or meshId', path: ['nodeId'] })
  .refine((v) => v.action !== 'set_render_pipeline_mode' || !!v.pipelineMode, { message: 'set_render_pipeline_mode requires pipelineMode', path: ['pipelineMode'] })
  .refine((v) => v.action !== 'add_three_mesh' || !!v.threeMesh, { message: 'add_three_mesh requires threeMesh', path: ['threeMesh'] })
  .refine((v) => v.action !== 'update_mesh_attribute' || (!!(v.meshId || v.id) && !!v.attrName && !!v.attrData), { message: 'update_mesh_attribute requires meshId (or id), attrName, and attrData', path: ['attrName'] })
  .refine((v) => !['set_portal_mask', 'update_portal_mask'].includes(v.action) || !!v.portalMask, { message: 'this action requires portalMask', path: ['portalMask'] });
export type World3DInput = z.infer<typeof World3DInputSchema>;

/**
 * pinepaper_pro_studio — technical drawing pieces: a kinematics chart, a PDE panel and synthesized handwriting.
 */
export const ProStudioInputSchema = z.object({
  action: z.enum(['kinematics_chart', 'pde_panel', 'handwriting'])
    .describe("'kinematics_chart' · 'pde_panel' · 'handwriting'"),
  mode: z.string().optional().describe("pde_panel: 'eckart' draws the Eckart-Young low-rank approximation still; leave it out for the panel that evolves on scene time."),
  chart: z.object({
    type: z.enum(['crank_slider', 'planetary_gear', 'cam_follower']).optional(),
    name: z.string().optional(),
  }).passthrough().optional().describe("kinematics_chart: the mechanism — { type ('crank_slider' default | 'planetary_gear' | 'cam_follower'), and its dimensions: crankRadius, rodLength, cylinders, cylinderSpacing, omega (rad/s), sampleCount; planetary: planetCount, orbitRadius; cam: baseRadius, lift }."),
  rect: z.object({ x: z.number().optional(), y: z.number().optional(), width: z.number().positive().optional(), height: z.number().positive().optional() }).strict().optional()
    .describe('kinematics_chart: where on the canvas (default x 18, y 540, 520 x 156).'),
  theme: z.enum(['drafting_paper', 'blueprint_cyan']).optional().describe('kinematics_chart: colours.'),
  title: z.string().optional().describe('kinematics_chart: the heading.'),
  bindings: z.record(z.string(), z.unknown()).optional().describe('kinematics_chart: drive 3D world nodes from the mechanism on scene time — { crankId?, flywheelId?, flywheelOffset?, pistons?: [ids], rods?: [ids], crankPins?: [ids], origin?: [x, y, z] }. Needs a world.'),
  width: z.number().int().min(320).max(4096).optional().describe('pde_panel: pixels (default 1280).'),
  height: z.number().int().min(240).max(4096).optional().describe('pde_panel: pixels (default 720).'),
  x: z.number().optional().describe("pde_panel with mode 'eckart': the panel's centre x (default half its width)."),
  y: z.number().optional().describe("pde_panel with mode 'eckart': the panel's centre y (default half its height)."),
  text: z.string().min(1).max(2000).optional().describe('handwriting: what to write.'),
  handwriting: z.object({
    x: z.number().optional().describe('Left edge (default: centred on the page).'), y: z.number().optional().describe("The first line's baseline (default: centred on the page)."),
    fontSize: z.number().positive().optional(), maxWidth: z.number().positive().optional().describe('Where lines break, in px (default: the page).'),
    slant: z.number().optional().describe('RADIANS of forward lean (default 0.1).'),
    letterSpacing: z.number().optional(), lineSpacing: z.number().optional(),
    cursive: z.boolean().optional(), seed: z.number().int().optional(),
    tremor: z.number().min(0).optional(), speed: z.number().positive().optional(), startTime: z.number().min(0).optional(),
    color: z.string().optional(),
  }).passthrough().optional().describe('handwriting: placement and hand.'),
}).strict()
  .refine((v) => v.action !== 'handwriting' || !!v.text, { message: 'handwriting requires text', path: ['text'] })
  .refine((v) => v.action !== 'kinematics_chart' || !!v.chart, { message: 'kinematics_chart requires chart { type, … }', path: ['chart'] })
  .refine((v) => v.action !== 'pde_panel' || v.mode === undefined || v.mode === 'eckart', { message: "pde_panel mode is 'eckart' or left out", path: ['mode'] })
  .refine((v) => (v.x === undefined && v.y === undefined) || (v.action === 'pde_panel' && v.mode === 'eckart'), { message: "x and y place an 'eckart' pde_panel; other pieces take their own placement", path: ['x'] });
export type ProStudioInput = z.infer<typeof ProStudioInputSchema>;

// =============================================================================
// ONE-SHOT IMAGE OPS (crop / chroma key)
// =============================================================================

/**
 * pinepaper_design_system — the design vocabulary, as data an agent can read.
 *
 * TWO DIFFERENT THINGS, deliberately not merged, because the upstream is
 * explicit that they are not the same:
 *
 *  - A DESIGN SYSTEM is a real, licensed, versioned product — Material 3,
 *    IBM Carbon, Polaris, Fluent 2, USWDS, GOV.UK. Its tokens are facts with a
 *    licence attached, expressed in the W3C DTCG format ($value, $type,
 *    $description). Where a motion token had to be filled in because the
 *    published system does not specify one, it is marked
 *    `pinepaper:authored` — so a caller can tell a vendor's curve from ours.
 *  - An AESTHETIC STYLE is a look: Bauhaus, Art Deco, Swiss, vaporwave,
 *    risograph. It carries no licence and no vendor. Eighteen of them can
 *    COMPOSE a scene rather than only describe one.
 *
 * These run in this server, not in the browser. The generators are pure
 * functions over numbers, so the scene is computed here and arrives as items;
 * nothing about a design vocabulary needs the canvas to be open to decide it.
 */
export const DesignSystemInputSchema = z.object({
  action: z.enum(['list_systems', 'get_system', 'list_easings', 'list_motion', 'list_styles', 'compose'])
    .describe("'list_systems' every licensed design system with its vendor, licence and version · 'get_system' one system's full DTCG tokens · 'list_easings' every motion CURVE across all of them as named easings, with provenance · 'list_motion' those curves AND the duration scale beside them, which is the other half of a motion token · 'list_styles' the aesthetic styles with their palette, fonts and type sizes · 'compose' build a scene in a style."),
  systemId: z.string().optional().describe("get_system: which system, e.g. 'material_3', 'ibm_carbon', 'uswds'. Call list_systems for the ids."),
  tokenType: z.enum(['dimension', 'duration', 'cubicBezier', 'color', 'fontFamily', 'fontWeight', 'number', 'shadow', 'grid']).optional()
    .describe('get_system: return only tokens of this DTCG type.'),
  style: z.string().optional().describe("compose: the aesthetic style, e.g. 'bauhaus_geometric', 'art_deco_geometric', 'vaporwave_retro'. Call list_styles for the ones that can compose."),
  title: z.string().optional().describe('compose: the headline. Most styles are poster-shaped and build around it.'),
  subtitle: z.string().optional().describe('compose: the supporting line.'),
  body: z.string().optional().describe('compose: optional body copy, where the style has somewhere to put it.'),
  width: z.number().optional().describe("compose: canvas width. Without width and height, compose lays out at the current canvas size, keeping your canvas (with draw: false, at the style's own default size)."),
  height: z.number().optional().describe('compose: canvas height.'),
  variant: z.string().optional().describe("compose: a style-specific variant where one exists, e.g. art deco's emerald colourway."),
  draw: z.boolean().optional().default(true)
    .describe('compose: draw the scene on the canvas (default). false returns the computed scene as DATA and draws nothing — the same distinction story\'s `distill` makes, and for the same reason: a caller should be able to read a composition before committing to it.'),
  authoredOnly: z.boolean().optional().describe('list_easings / list_motion: return only the curves and durations PinePaper authored to fill a gap, or only the ones a vendor actually publishes, rather than both mixed together.'),
})
  .refine((v) => v.action !== 'get_system' || !!v.systemId, { message: 'get_system requires systemId — call list_systems for the ids', path: ['systemId'] })
  .refine((v) => v.action !== 'compose' || !!v.style, { message: 'compose requires style — call list_styles for the ones that can compose', path: ['style'] })
  .refine((v) => v.action !== 'compose' || !!v.title, { message: 'compose requires title', path: ['title'] });
export type DesignSystemInput = z.infer<typeof DesignSystemInputSchema>;

/**
 * pinepaper_stick — the vendored stick-figure kit.
 *
 * A different construction from pinepaper_character, which places a figure
 * from the design graph by concept. This is the stick kit: a rigged figure
 * posed, walking, travelling, holding a prop, with a garment and hair — plus
 * `set`, which builds the furniture it stands on and among.
 *
 * The geometry is vendored from mcp-cloud, so this is a three-repo artifact:
 * a change to the kit lands there first and is re-vendored into FxTool.
 */
export const StickInputSchema = z.object({
  action: z.enum(['figure', 'set']).describe("'figure' a posed, walking or travelling stick figure · 'set' the floor, wall and objects it stands on and among."),
  id: z.string().optional().describe('Prefix for the created items.'),
  kind: z.string().optional().describe("figure: which figure. set: which piece — room (floor + wall; options groundY, wall, floor), tabletop (object + surfaceY), chair (facing), table, counter, door, shelf (items), window. An unknown kind or tabletop object is refused with the engine's current list."),
  at: z.object({ x: z.number().optional(), y: z.number().optional() }).optional().describe('Where it goes.'),
  scale: z.number().optional().describe('Size multiplier.'),
  facing: z.enum(['left', 'right']).optional().describe("set: which way a CHAIR faces. The figure has no facing — it is ignored on action 'figure', which refuses it by name rather than dropping it."),
  pose: z.string().optional().describe("figure: ONE named pose, held. For a figure that acts rather than holds an attitude, use poses or sequence."),
  poses: z.array(z.object({ at: z.number(), pose: z.string() })).optional().describe('figure: the body over time — [{at: seconds, pose: name}]. The counterpart of expressions. An unrecognised pose is named back at you with the valid list, in warnings.'),
  gait: z.string().optional().describe("figure: HOW it walks, and it is never just walking — trudge leans away from where it is going, sneak crouches, tiptoe raises the cadence. Pass travel in the SAME call to cross the frame; they share one track."),
  gaitSeconds: z.number().optional().describe('figure: how long the gait runs. Defaults to durationSeconds.'),
  gaitFrom: z.number().optional().describe('figure: when the gait starts, in seconds.'),
  sequence: z.string().optional().describe('figure: a named pose track — shorthand that resolves to beats and joins any poses you also pass.'),
  sequenceFrom: z.number().optional().describe('figure: when the sequence starts, in seconds (default 0).'),
  sequenceSeconds: z.number().optional().describe('figure: how long the sequence spans (default 4).'),
  poseAt: z.number().optional().describe('figure: the time, in seconds, at which that pose is struck.'),
  expression: z.string().optional().describe("figure: a single facial expression from the kit's EXPRESSIONS."),
  expressions: z.array(z.object({ at: z.number(), expression: z.string() })).optional().describe('figure: expressions over time, each at a moment (seconds). Pass durationSeconds with these or the last face lasts a second.'),
  walk: z.union([z.boolean(), z.array(z.object({ seconds: z.number().optional(), from: z.number().optional() }))]).optional().describe('figure: walk cycles — true for one default cycle, or [{seconds, from}] for several. Each entry is one cycle starting at `from` seconds.'),
  travel: z.array(z.object({ t: z.number(), x: z.number(), y: z.number() })).min(2).optional().describe('figure: waypoints [{t, x, y}] carrying the figure across the scene rather than walking in place. FEWER THAN TWO IS IGNORED — one point is not a journey. Pass walk in the same call or it slides without moving its legs.'),
  prop: z.string().optional().describe('figure: something held in hand.'),
  propSide: z.enum(['L', 'R', 'left', 'right']).optional().describe("figure: which hand holds it. The engine compares against 'L' | 'R'; the long spellings are normalised to those, because 'right' reaching it unconverted tested equal to neither and put every prop in the left hand."),
  garment: z.string().optional().describe('figure: clothing.'),
  trouser: z.string().optional().describe('figure: legwear.'),
  hair: z.string().optional().describe('figure: hair colour. Giving one draws the hair.'),
  ink: z.string().optional().describe('figure: line colour (near black; light when what is behind the figure is dark).'),
  skin: z.string().optional().describe('figure: face colour (white; dark when the lines are light).'),
  withHair: z.boolean().optional().describe('figure: draw hair at all.'),
  groundY: z.number().optional().describe('The y the figure stands on.'),
  surfaceY: z.number().optional().describe('The y of the surface an object sits on.'),
  durationSeconds: z.number().optional().describe('figure: length of the performance, so every track spans it.'),
  object: z.string().optional().describe("set: the name of the thing to put on a surface — used with kind 'tabletop', alongside surfaceY."),
  items: z.number().optional().describe('set: how many things stand on a shelf (default 3). Shelves only — it is a COUNT, not a list of pieces.'),
  floor: z.string().optional().describe("set: the floor COLOUR, for kind 'room'. A room draws a floor regardless; this says what colour."),
  wall: z.string().optional().describe("set: the wall COLOUR, for kind 'room'. A room draws a wall regardless; this says what colour."),
});
export type StickInput = z.infer<typeof StickInputSchema>;

/**
 * pinepaper_instances — thousands to a million similar marks as ONE item (FxTool instances, Phase 1).
 *
 * The motion rules, layouts and shapes are the engine's (app.instanceRules()); this schema keeps
 * `init` and `motion` open so a new rule needs no server release, and the engine refuses an
 * unknown one by name with its list.
 */
export const InstancesInputSchema = z.object({
  action: z.enum(['create', 'modify', 'describe', 'rules']).describe("'create' a swarm · 'modify' its spec (motion and init merge field by field) · 'describe' what it holds and how it draws · 'rules' the motion rules, layouts and shapes this studio has"),
  itemId: z.string().optional().describe('modify / describe: the swarm item.'),
  x: z.number().optional(), y: z.number().optional(),
  count: z.number().int().positive().max(1_000_000).optional().describe('How many marks (up to 1,000,000).'),
  seed: z.number().int().optional().describe('Seed for layout, colour and size: the same seed is the same swarm.'),
  palette: z.array(z.string()).max(16).optional().describe('Up to 16 colours.'),
  size: z.union([z.number(), z.tuple([z.number(), z.number()])]).optional().describe('Mark size in px (0.25-64), or [min, max].'),
  shape: z.string().optional().describe("Mark shape, e.g. 'dot' or 'square' (rules lists them)."),
  colorMode: z.enum(['random', 'gradient']).optional(),
  opacity: z.number().min(0).max(1).optional(),
  init: z.record(z.string(), z.unknown()).optional().describe('Where the marks start: { layout, width, height, radius, thickness, length, angle }. Layouts come from rules.'),
  motion: z.record(z.string(), z.unknown()).optional().describe('How they move: { rule, ...params }. Rules and their params come from rules.'),
  name: z.string().optional(),
}).refine((v) => v.action === 'create' || v.action === 'rules' || !!v.itemId, { message: 'modify and describe need itemId', path: ['itemId'] });
export type InstancesInput = z.infer<typeof InstancesInputSchema>;

/**
 * pinepaper_story — a piece of prose becomes a scene.
 *
 * `distill` reduces an article to its beats WITHOUT drawing anything, which is
 * the half worth having on its own: a caller can read what the distiller made
 * of the text, edit it, and only then assemble. `from_text` does both in one
 * call, `apply_spec` assembles a spec you already have, and `plan_book` lays
 * images out as pages.
 */
export const StoryInputSchema = z.object({
  action: z.enum(['distill', 'from_text', 'apply_spec', 'plan_book'])
    .describe("'distill' text → story beats, drawing NOTHING · 'from_text' distill and assemble in one call · 'apply_spec' assemble a spec you already have · 'plan_book' lay images out as pages."),
  text: z.string().optional().describe('distill / from_text: the prose.'),
  spec: z.record(z.string(), z.unknown()).optional().describe('apply_spec: the story spec — usually one from `distill`, edited.'),
  images: z.array(z.union([z.string(), z.record(z.string(), z.unknown())])).optional().describe('plan_book: the images to lay out, as ids or specs.'),
  options: z.record(z.string(), z.unknown()).optional().describe('Assembly or layout options, passed through.'),
  nav: z.enum(['panels', 'scenes']).optional().describe("from_text / apply_spec: 'scenes' is the VIDEO form — one scene per part on a scene chain, cut in time (export it as MP4); 'panels' (default) the WIDGET form — tabs a viewer clicks through (export_widget_html)."),
})
  .refine((v) => !['distill', 'from_text'].includes(v.action) || !!v.text, { message: 'this action requires text', path: ['text'] })
  .refine((v) => v.action !== 'apply_spec' || !!v.spec, { message: 'apply_spec requires spec', path: ['spec'] })
  .refine((v) => v.action !== 'plan_book' || (Array.isArray(v.images) && v.images.length > 0), { message: 'plan_book requires images', path: ['images'] });
export type StoryInput = z.infer<typeof StoryInputSchema>;

/**
 * pinepaper_interchange — the formats other tools read and write.
 *
 * pinepaper_agent_export covers the PLATFORM formats: png, svg, mp4, webm,
 * gif, pdf, sized for Instagram or YouTube. These are the interchange ones —
 * a Lottie an app plays, a GLB a 3D tool opens, a BVH a rig imports, a PNG
 * sequence an editor ingests — and they had no tool at all.
 *
 * Import is here too, because a format you can only write is half a bridge.
 */
export const InterchangeInputSchema = z.object({
  allowStaleBuild: allowStaleBuildField,
  action: z.enum(['export_lottie', 'export_dotlottie', 'import_lottie', 'export_glb', 'export_bvh', 'export_png_sequence'])
    .describe("'export_lottie' (JSON) · 'export_dotlottie' (the zipped .lottie) · 'import_lottie' (a Lottie or .lottie back onto the canvas) · 'export_glb' (the perspective 3D objects — needs some to exist) · 'export_bvh' (a skeleton's motion — needs a rig) · 'export_png_sequence' (one file per frame)."),
  options: z.record(z.string(), z.unknown()).optional().describe('Format options, passed through to the exporter: frame range, dimensions, fps, naming.'),
  data: z.union([z.string(), z.record(z.string(), z.unknown())]).optional()
    .describe('import_lottie: the Lottie JSON — an object or a JSON string. A URL or a file path is NOT fetched: read the file and pass its contents.'),
  skeletonId: z.string().optional().describe('export_bvh: which skeleton to write. A BVH is one skeleton\'s motion, so this is not optional in practice.'),
})
  .refine((v) => v.action !== 'import_lottie' || v.data !== undefined, { message: 'import_lottie requires data', path: ['data'] })
  .refine((v) => v.action !== 'export_bvh' || !!v.skeletonId, { message: 'export_bvh requires skeletonId — a BVH is one skeleton\'s motion', path: ['skeletonId'] });
export type InterchangeInput = z.infer<typeof InterchangeInputSchema>;

/**
 * pinepaper_sound — synthesis, and the drawing that is the same object.
 *
 * The engine carries a whole audio graph: tones, chords, named percussion and
 * SFX, plain-language sound descriptions, and — the part worth the tool — a
 * two-way bridge between a sound and a Paper path. `create` draws a sound as a
 * waveform path you can then edit; `timbre_from_path` reads any drawn path
 * back as a timbre. A curve someone drew becomes the harmonic content of a
 * note.
 *
 * None of it was reachable. `pinepaper_audio_beats` analyses audio that
 * already exists; this makes audio.
 */
export const SoundInputSchema = z.object({
  action: z.enum([
    'list_instruments', 'list_percussion', 'list_sfx',
    'play_tone', 'play_chord', 'chord_frequencies', 'play_percussion', 'play_sfx',
    'play_spec', 'from_text', 'play_from_text',
    'create', 'sequence', 'timbre_from_path', 'set_placement', 'remove', 'stop_all',
    'define_instrument', 'define_percussion', 'define_sfx', 'render_soundtrack',
  ]).describe("Catalogues: 'list_instruments' · 'list_percussion' · 'list_sfx'. Play: 'play_tone' · 'play_chord' · 'play_percussion' · 'play_sfx' · 'play_spec' · 'play_from_text'. Read without playing: 'chord_frequencies' · 'from_text' (a plain-language description resolved to a spec) · 'timbre_from_path'. Canvas: 'create' (a sound drawn AS a waveform path) · 'sequence' (MANY cues in ONE call — a 112-cue music bed was 112 calls) · 'set_placement' · 'remove' · 'stop_all'. Define: 'define_instrument' · 'define_percussion' · 'define_sfx' — the built-in instruments are a starting set, not a claim that music stops there; anything missing can be defined here and is then first-class, listed by the list_* actions and playable by name. Render: 'render_soundtrack' — mix every placed sound to a WAV file offline, with no Web Audio and no playback."),
  note: z.string().optional().describe("play_tone: scientific pitch, e.g. 'A4' or 'C#3'."),
  root: z.string().optional().describe("play_chord / chord_frequencies: the root note, e.g. 'C4'."),
  chord: z.string().optional().default('major').describe("play_chord / chord_frequencies: the chord kind, e.g. 'major', 'minor', 'maj7', 'dim'. Call the engine rather than guessing at exotic names."),
  name: z.string().optional().describe("play_percussion / play_sfx: the named drum or effect — list them first (SFX include beep, pop, wind, whoosh, zap). define_*: the name to register under. It is NORMALISED to [a-z][a-z0-9_-]{0,31}, so 'Rhodes' registers as 'rhodes' — the response returns the canonical name the engine chose, and that is the name to play."),
  partials: z.array(z.object({
    h: z.number().positive().describe('Harmonic number — 1 is the fundamental, 2 the octave above.'),
    amp: z.number().min(0).describe('Relative amplitude of this partial.'),
  })).optional().describe("define_*: the harmonic table that IS the timbre. Required for define_instrument — a melodic instrument with no partials renders pure silence, and the engine refuses rather than handing back a note nobody can hear. Percussion and SFX may use noise instead."),
  envelope: z.object({
    attack: z.number().min(0).optional(),
    decay: z.number().min(0).optional(),
    sustain: z.number().min(0).max(1).optional(),
    release: z.number().min(0).optional(),
  }).optional().describe('define_*: ADSR shape, in seconds except sustain which is a level (0-1).'),
  gain: z.number().min(0).max(1).optional().describe('define_*: output level. Defaults differ by kind — 0.8 instrument, 0.85 percussion, 0.65 sfx.'),
  aliases: z.array(z.string()).optional().describe("define_*: extra names reaching the same sound, so 'rhodes' can also answer to 'electric piano'. An alias NEVER shadows a real catalogue entry — the table is consulted first — so aliasing an existing name is silently ignored rather than overriding it."),
  noise: z.number().min(0).max(1).optional().describe('define_percussion / define_sfx: noise content. A hat, a clap, wind and whoosh are pure noise, so these two kinds accept a partial table OR noise > 0; with neither the engine refuses, because the result is silent.'),
  noiseFreq: z.number().positive().optional().describe('define_percussion / define_sfx: centre frequency of the noise band, in Hz.'),
  hz: z.number().positive().optional().describe('define_percussion / define_sfx: base frequency in Hz.'),
  pitch: z.object({
    from: z.number().positive().describe('Starting frequency in Hz.'),
    tau: z.number().positive().max(5).describe('Glide time constant in seconds (max 5).'),
  }).optional().describe("define_percussion / define_sfx: the pitch glide, which is what makes a kick a kick — the engine's own note is that the glide IS the drum. Omit it and a defined kick comes out a beep."),
  duration: z.number().positive().optional().describe('render_soundtrack: seconds to render (same as options.duration; this wins if both are given).'),
  sampleRate: z.number().int().positive().optional().describe('render_soundtrack: samples per second (default 48000).'),
  bitDepth: z.union([z.literal(16), z.literal(32)]).optional().describe('render_soundtrack: 16 (default) or 32-bit float.'),
  text: z.string().optional().describe("from_text / play_from_text: a plain-language description, e.g. 'a soft warm bell on A4'. 'from_text' resolves it to a spec WITHOUT playing, so a caller can inspect or edit before committing."),
  spec: z.record(z.string(), z.unknown()).optional().describe('play_spec / create: the sound spec — partials, envelope, duration. Usually one you got from from_text or a catalogue entry rather than wrote by hand.'),
  options: z.record(z.string(), z.unknown()).optional().describe('Playback options for the play_* actions: duration, gain, pan, and the rest the audio graph accepts.'),
  itemId: z.string().optional().describe('timbre_from_path: the path whose SHAPE becomes the harmonic content. set_placement / remove: the sound item.'),
  samples: z.number().int().positive().optional().describe('timbre_from_path: how many points to sample along the path (default 256). More is a finer timbre and a slower read.'),
  placement: z.record(z.string(), z.unknown()).optional().describe('set_placement: where and when the sound sits on the timeline.'),
  cues: z.array(z.object({
    t: z.number().min(0).describe('When this cue sounds, in seconds.'),
    spec: z.record(z.string(), z.unknown()).optional().describe('The synthesis spec, as create takes it.'),
    preset: z.string().optional().describe("A named instrument, percussion or sfx instead of a spec — whatever the list_* actions report."),
    note: z.string().optional().describe("Pitch for a preset instrument, e.g. 'A4'."),
    duration: z.number().positive().optional().describe('Seconds this cue lasts.'),
    visual: z.union([z.record(z.string(), z.unknown()), z.literal(false)]).optional().describe('Per-cue waveform drawing options, as create takes them. false = no drawing options: the chip is editor-only and never drawn in an export.'),
  })).optional().describe('sequence: every cue in one call. Each is created and placed at its own t, so a music bed is ONE call rather than one per cue.'),
  visual: z.union([z.literal(false), z.object({
    width: z.number().optional().describe('Waveform path width in canvas units (default 220).'),
    height: z.number().optional().describe('Waveform path height in canvas units (default 64).'),
    position: z.object({ x: z.number(), y: z.number() }).optional(),
    color: z.string().optional(),
    inPicture: z.boolean().optional().describe('true = the wave is part of the picture and the film too. Without it, only the editor shows it.'),
    startTime: z.number().optional().describe('When the cue sounds, in seconds. Applied at create, so a cue is ONE call, with no second set_placement.'),
    duration: z.number().optional().describe('How long the cue lasts, in seconds. Applied at create alongside startTime.'),
  })]).optional().describe('create: how the waveform path is drawn, and when it sounds. The editor shows the wave as a mark; a picture or film shows it only with inPicture: true. false = no drawing options.'),
})
  .refine((v) => v.action !== 'play_tone' || !!v.note, { message: 'play_tone requires note', path: ['note'] })
  .refine((v) => !['play_chord', 'chord_frequencies'].includes(v.action) || !!v.root, { message: 'this action requires root', path: ['root'] })
  .refine((v) => !['play_percussion', 'play_sfx'].includes(v.action) || !!v.name, { message: 'this action requires name — list the catalogue first', path: ['name'] })
  .refine((v) => !['from_text', 'play_from_text'].includes(v.action) || !!v.text, { message: 'this action requires text', path: ['text'] })
  .refine((v) => v.action !== 'play_spec' || !!v.spec, { message: 'play_spec requires spec', path: ['spec'] })
  .refine((v) => !['timbre_from_path', 'set_placement', 'remove'].includes(v.action) || !!v.itemId, { message: 'this action requires itemId', path: ['itemId'] })
  .refine((v) => v.action !== 'set_placement' || !!v.placement, { message: 'set_placement requires placement', path: ['placement'] })
  .refine((v) => !['define_instrument', 'define_percussion', 'define_sfx'].includes(v.action) || !!v.name,
    { message: 'defining a sound requires name', path: ['name'] })
  // The engine's own rule, stated here so the refusal arrives before the round
  // trip: a melodic instrument needs partials, while percussion and SFX may be
  // pure noise. Mirrored rather than tightened — tightening it would refuse a
  // hat, which is exactly the sound that has no partials.
  .refine((v) => v.action !== 'define_instrument' || (v.partials?.length ?? 0) > 0,
    { message: 'define_instrument requires at least one partial — an instrument with none renders silence', path: ['partials'] })
  .refine((v) => !['define_percussion', 'define_sfx'].includes(v.action)
    || (v.partials?.length ?? 0) > 0 || (v.noise ?? 0) > 0,
    { message: 'this action needs a partial table or noise > 0 — with neither the sound is silent', path: ['noise'] })
  // Bound by the scene, like every other timed export.
  .refine((v) => v.action !== 'render_soundtrack' || (v.duration ?? (v.options?.duration as number | undefined) ?? 1) <= VIDEO_MAX_DURATION_S,
    { message: `render_soundtrack duration is capped at ${VIDEO_MAX_DURATION_S}s, the same ceiling as video`, path: ['options'] });
export type SoundInput = z.infer<typeof SoundInputSchema>;

/**
 * pinepaper_motion — the generators' Animation knob, pointed at anything.
 *
 * The same engine every generator's own animation runs on, reachable for any
 * group or list of items. Two kinds: a GROUP motion (driftX/Y, swayX/Y, rotate,
 * pulse, wave, bounce) moves the target as one; a FIELD motion (ripple,
 * breathe, undulate) sweeps a crest through the children from an origin, with
 * a chosen waveform. The field kind is the one nothing else here can do.
 *
 * `list` first. The catalogue is the engine's own and names every motion,
 * waveform and origin it will accept — the alternative is guessing at an enum
 * that moves.
 */
export const MotionInputSchema = z.object({
  action: z.enum(['list', 'apply']).describe("'list' every motion, waveform and origin the engine offers · 'apply' one to a target."),
  itemId: z.string().optional().describe('apply: a group or single item to move.'),
  itemIds: z.array(z.string()).optional().describe('apply: several items, wrapped in a new group that becomes the motion host. The members keep their own identity and ids.'),
  motion: z.string().optional().describe("apply: the motion name — a GROUP motion (driftX, driftY, swayX, swayY, rotate, pulse, wave, bounce) moves the target as one; a FIELD motion (ripple, breathe, undulate) sweeps a crest through its children. Call 'list' for the engine's own set rather than guessing."),
  speed: z.number().optional().describe('apply: cycles per second, roughly. Higher is faster.'),
  intensity: z.number().optional().describe('apply: amplitude. 0.15 is the usual default elsewhere in this surface.'),
  waveform: z.enum(['sine', 'triangle', 'square', 'sawtooth', 'spike']).optional()
    .describe("apply: the shape of one cycle. 'spike' is a narrow bump — it was called 'pulse' until the engine noticed one word was naming both a waveform and an animation; the old spelling is still accepted on the way in, but 'spike' is the name."),
  origin: z.enum(['center', 'topLeft', 'topRight', 'bottomLeft', 'bottomRight', 'left', 'right', 'top', 'bottom', 'random', 'roam']).optional()
    .describe("apply, FIELD motions only: where the crest starts and sweeps from. 'random' gives every element its own phase (a twinkle rather than a wave); 'roam' hops between the corners and the centre."),
  seed: z.number().optional().describe('apply: makes a random origin reproducible — the same seed lays out the same phases every run.'),
})
  .refine((v) => v.action !== 'apply' || !!v.itemId || (Array.isArray(v.itemIds) && v.itemIds.length > 0), { message: 'apply requires itemId or itemIds', path: ['itemId'] })
  .refine((v) => v.action !== 'apply' || !!v.motion, { message: "apply requires motion — call action 'list' for the names the engine accepts", path: ['motion'] });
export type MotionInput = z.infer<typeof MotionInputSchema>;

/**
 * pinepaper_path — the destructive path operations Paper.js has always had and
 * nothing here could reach: booleans, simplify, outline-stroke, open/close,
 * repeat patterns, plus read-back geometry and a lock.
 *
 * Every one of these REPLACES or ADDS items rather than restyling them, which
 * is why they live together and away from `pinepaper_modify_item`: a boolean
 * consumes its operands, and an outlined stroke is a new filled shape where a
 * stroked line used to be. The engine refuses each by name — "a boolean needs
 * at least two paths", "that path has no stroke to outline" — and those
 * refusals are passed through rather than reworded.
 */
export const PathOpInputSchema = z.object({
  action: z.enum(['boolean', 'simplify', 'outline_stroke', 'toggle_closed', 'pattern', 'get_geometry', 'set_locked', 'unlock_all'])
    .describe("'boolean' (unite|subtract|intersect|exclude|divide, consumes its operands) · 'simplify' (fewer segments, same shape) · 'outline_stroke' (a stroked line becomes a filled shape) · 'toggle_closed' · 'pattern' (repeat an item: concentric|radial|grid|extrude) · 'get_geometry' (read segments back) · 'set_locked' / 'unlock_all'"),
  itemId: z.string().optional().describe('The item to operate on — every action except boolean and unlock_all.'),
  itemIds: z.array(z.string()).optional().describe('boolean: at least two paths. The FIRST is the base; the rest are applied to it in order.'),
  op: z.enum(['unite', 'subtract', 'intersect', 'exclude', 'divide']).optional().default('unite')
    .describe("boolean: 'unite' merges · 'subtract' removes the later shapes from the first · 'intersect' keeps the overlap · 'exclude' keeps everything but the overlap · 'divide' cuts the first along the others into pieces, kept as one item."),
  tolerance: z.number().positive().optional()
    .describe('simplify: how far the new curve may stray, in canvas units (default 2.5 — higher is fewer points and a looser shape). outline_stroke: flattening tolerance (defaults to an eighth of the stroke radius).'),
  kind: z.enum(['concentric', 'radial', 'grid', 'extrude']).optional().default('radial')
    .describe("pattern: 'concentric' rings outward · 'radial' around a circle · 'grid' rows and columns · 'extrude' a depth-wise stack."),
  pattern: z.object({
    count: z.number().optional().describe('concentric / radial / grid / extrude: how many copies (2 to 200).'),
    radius: z.number().optional().describe('radial: distance of the copies from the original.'),
    angle: z.number().optional().describe('DEGREES. radial: how much of the circle the copies spread over (default 360). extrude: which way the stack runs (default 45, down to the right).'),
    phase: z.number().optional().describe('radial: where the first copy stands, in DEGREES (0 is right, 90 is below).'),
    rows: z.number().optional().describe('grid: row count.'),
    cols: z.number().optional().describe('grid: column count.'),
    gapX: z.number().optional().describe('grid: horizontal distance from middle to middle.'),
    gapY: z.number().optional().describe('grid: vertical distance from middle to middle.'),
    step: z.number().optional().describe('concentric: the size of each ring against the one before (default 1.25; below 1 goes inward), or, above 3, the gap between rings in px. extrude: px per copy, in place of depth.'),
    depth: z.number().optional().describe('extrude: how deep the whole stack is, in px (default 72).'),
    rotateItems: z.boolean().optional().describe('radial: turn each copy with the circle (default true); false keeps them upright.'),
    fade: z.boolean().optional().describe('concentric: rings fade as they grow (default true).'),
    shade: z.boolean().optional().describe('extrude: darken copies with depth, so the stack reads as receding (default true).'),
    shadeStrength: z.number().optional().describe('extrude: how strong that darkening is (0 to 1, default 0.55).'),
  }).optional().describe('pattern options. Copies are capped — past a few hundred this stops being a drawing aid and becomes a generator, which is a different tool.'),
  locked: z.boolean().optional().default(true).describe('set_locked: true locks (also clearing selectable and draggable, so it cannot be grabbed), false unlocks.'),
})
  .refine((v) => v.action !== 'boolean' || (Array.isArray(v.itemIds) && v.itemIds.length >= 2), { message: 'boolean requires itemIds with at least two paths', path: ['itemIds'] })
  .refine((v) => ['boolean', 'unlock_all'].includes(v.action) || !!v.itemId, { message: 'this action requires itemId', path: ['itemId'] });
export type PathOpInput = z.infer<typeof PathOpInputSchema>;

export const CropImageInputSchema = z.object({
  itemId: z.string().describe('Registry id of the raster item (or a group containing one).'),
  rect: z.object({
    x: z.number().describe('Left edge, canvas coordinates'),
    y: z.number().describe('Top edge, canvas coordinates'),
    width: z.number().positive().describe('Crop width in canvas units'),
    height: z.number().positive().describe('Crop height in canvas units'),
  }).describe('Crop rectangle in project (canvas) coordinates — clamped into the image bounds.'),
  aspectRatio: z.enum(['free', '1:1', '16:9', '9:16', '4:3', '3:4', '3:2', '2:3']).optional()
    .describe('Optional aspect-ratio constraint applied to the rect.'),
});
export type CropImageInput = z.infer<typeof CropImageInputSchema>;

export const ChromaKeyInputSchema = z.object({
  itemId: z.string().describe('Registry id of the raster item (or a group containing one).'),
  color: z.string().optional()
    .describe("Key color: '#rrggbb' or preset name (green, chromaGreen, blue, chromaBlue, magenta). Default: pure green."),
  threshold: z.number().min(0).max(255).optional()
    .describe('Color-distance threshold for full transparency. Omit to auto-estimate from the image.'),
  smoothing: z.number().min(0).max(100).optional()
    .describe('Edge-smoothing range past the threshold. Omit to auto-estimate.'),
});
export type ChromaKeyInput = z.infer<typeof ChromaKeyInputSchema>;

// Rigging (skeletons, bones, IK, breakdown-pose keyframes) via app.riggingSystem.
// One consolidated tool: build a skeleton, then pose/animate it. The breakdown-pose
// options (favor/breakdown/curve/boneOffsets/movingHold/holdDrift) ride add_pose_keyframe.
export const RiggingInputSchema = z.object({
  action: z.enum([
    'create_skeleton', 'add_bone', 'attach_item', 'create_ik_chain',
    'add_pose_keyframe', 'set_target_path', 'save_pose', 'save_shape_key',
    'import_bvh', 'retarget_bvh', 'import_spine',
    // ── Pose motion. The engine has had these for releases; nothing could
    // reach them, which is not the same as their not existing.
    'list_skeletons', 'list_bones', 'list_poses', 'load_pose', 'interpolate_poses',
    'list_pose_libraries', 'load_pose_library',
    'play_pose_sequence', 'stop_pose_sequence', 'stitch_poses',
    'apply_pose_transition',
    'auto_walk', 'auto_breath', 'auto_idle', 'auto_jump',
    'move_root', 'stop_root_track',
    'add_secondary_motion', 'skin_path', 'bake_animation',
    'list_shape_keys', 'load_shape_key',
    'set_ik_target', 'apply_bone_angles', 'apply_rig_preset',
    'render_limbs', 'set_ground_plane', 'plants_on', 'reaches_for',
  ]).describe('Rigging operation'),
  // ── Pose motion ────────────────────────────────────────────────────────
  poseId: z.string().optional().describe('Saved pose id — load_pose.'),
  poseIdA: z.string().optional().describe('First pose — interpolate_poses.'),
  poseIdB: z.string().optional().describe('Second pose — interpolate_poses.'),
  t: z.number().min(0).max(1).optional().describe('Blend 0=A … 1=B — interpolate_poses.'),
  /**
   * A pose sequence: keys over normalized time, each naming a SAVED pose or an
   * inline { boneId: angleDeg } map. The saved-pose form is the point — an
   * animation that is literally a graph over the poses in the Poses panel.
   */
  sequence: z.array(z.object({
    t: z.number().describe('Time of the key on the scene clock, in seconds.'),
    pose: z.string().optional().describe('Saved pose id.'),
    angles: z.record(z.string(), z.number()).optional().describe('Inline { boneId: angleDeg }, in degrees.'),
    ease: z.string().optional(),
  })).optional().describe('Pose keys — play_pose_sequence.'),
  /**
   * Clips to STITCH into one continuous performance. Each clip is a sequence
   * plus how it joins: `repeat` plays it N times, `loop` marks it cyclic (only
   * a cyclic clip can be phase-matched), `blend` is the seam overlap.
   */
  clips: z.array(z.object({
    keys: z.array(z.object({
      t: z.number().optional(),
      pose: z.string().optional(),
      angles: z.record(z.string(), z.number()).optional(),
      ease: z.string().optional(),
    })).optional(),
    poses: z.array(z.object({
      pose: z.string().optional(),
      angles: z.record(z.string(), z.number()).optional(),
    })).optional().describe('Bare list — spread evenly across the clip.'),
    duration: z.number().positive().optional(),
    repeat: z.number().int().min(1).max(200).optional(),
    loop: z.boolean().optional().describe('Cyclic: can be entered at any phase.'),
    blend: z.number().min(0).optional().describe('Override the seam overlap into this clip.'),
    matchPhase: z.boolean().optional(),
  })).optional().describe('Clips in order — stitch_poses.'),
  blend: z.number().min(0).optional().describe('Seam overlap in seconds (default 0.25) — stitch_poses.'),
  blendSteps: z.number().int().min(2).max(64).optional().describe('Keys emitted across a seam (default 6) — stitch_poses.'),
  matchPhase: z.boolean().optional().describe('Enter a cyclic clip at the phase closest to where the last one ended (default true) — stitch_poses.'),
  plan: z.boolean().optional().describe('Return the seams WITHOUT installing the result — stitch_poses. Read `residual` per seam: it is the mismatch the blend is hiding, in degrees.'),
  libraryName: z.string().optional().describe("Stock pose set — load_pose_library. The LIBRARIES are rig shapes: humanoid, quadruped, bird, fish. Loading one saves its poses (idle, walk_00…walk_07, walk_contact_L, run_*, …) against your bones. The walk/run/flap SEQUENCES are transitions, not libraries — play those with apply_pose_transition once the library is loaded. list_pose_libraries returns both lists."),
  boneMap: z.record(z.string(), z.string()).optional().describe('Bone NAME → bone id — load_pose_library. Omit and it is built from list_bones, which is what you want unless the rig uses non-standard names.'),
  transitionName: z.string().optional().describe('Named pose transition — apply_pose_transition.'),
  poseIdMap: z.record(z.string(), z.string()).optional().describe('Transition pose name → saved pose id — apply_pose_transition.'),
  boneNames: z.array(z.string()).optional().describe('Ordered bone names for a spring chain — add_secondary_motion.'),
  keyframes: z.array(z.object({
    t: z.number().describe('SCENE SECONDS, not a 0..1 fraction.'),
    x: z.number(), y: z.number(), ease: z.string().optional(),
  })).optional().describe('World root positions over SCENE TIME — move_root. This is what makes a figure travel instead of walking on the spot. `t` is in seconds on the same clock as the pose sequence, so match the last keyframe to the performance duration or the figure arrives early and stands there. Pass options.loop with options.period to cycle it.'),
  shapeKeyId: z.string().optional().describe('Saved shape key id — load_shape_key.'),
  weight: z.number().optional().describe('Shape key weight 0..1 (default 1) — load_shape_key.'),
  options: z.record(z.string(), z.unknown()).optional().describe('Pass-through options for auto_* / bake_animation / move_root / skin_path / play_pose_sequence.'),
  // ── Mocap / rig import (import_bvh, retarget_bvh, import_spine) ──
  // The file CONTENTS travel in the call (MCP has no filesystem): .bvh text for
  // BVH, the exported .json for Spine. import_bvh builds a NEW stick-figure rig
  // driven by the clip; retarget_bvh drives an EXISTING rig by bone name and
  // needs skeletonId. Root translation comes back as rootTrack rather than being
  // baked into poses — a walk whose root motion was dropped is a march on the spot.
  bvhText: z.string().optional().describe('For import_bvh/retarget_bvh: the .bvh file contents (CMU and Mixamo clips both work).'),
  spineJson: z.string().optional().describe('For import_spine: the Spine editor JSON export, as a string.'),
  view: z.enum(['side', 'front']).optional().describe('For import_bvh: projection plane for the 3D→2D flatten. CMU walk cycles read best from the side (default).'),
  fps: z.number().optional().describe('For import_bvh/retarget_bvh: pose sampling rate (default 15 — CMU records at 120 and nobody wants 120 poses/sec in the pose list). 0 keeps every frame.'),
  height: z.number().optional().describe('For import_bvh: skeleton height on the canvas in px (default 320).'),
  // identifiers
  skeletonId: z.string().optional().describe('Skeleton id — required for every action except create_skeleton.'),
  boneId: z.string().optional().describe('Bone id — attach_item.'),
  itemId: z.string().optional().describe('Canvas item id — attach_item.'),
  chainId: z.string().optional().describe('IK chain id — set_target_path.'),
  name: z.string().optional().describe('Name — create_skeleton / add_bone / create_ik_chain / save_pose / save_shape_key.'),
  // create_skeleton
  rootPosition: PositionSchema.optional().describe('Skeleton root position (default {x:400,y:300}) — create_skeleton.'),
  // add_bone
  parentBoneId: z.string().optional().describe('Parent bone id (omit for root) — add_bone.'),
  length: z.number().positive().optional().describe('Bone length px (default 80) — add_bone.'),
  angle: z.number().optional().describe('Bone rest angle in DEGREES — add_bone. RELATIVE TO THE PARENT bone, not to the world: a child at 0 points the same way its parent does, and the solver adds the chain up (worldAngle = parentWorldAngle + angle). A bone also has no position of its own — it starts at its parent BONE TIP, so length and angle together are what place it.'),
  flexibility: z.number().min(0).max(1).optional().describe('0 rigid … 1 fully flexible — add_bone.'),
  segments: z.number().int().min(0).optional().describe('Curve segments (0 = auto) — add_bone.'),
  // attach_item
  attachPoint: z.number().min(0).max(1).optional().describe('Position along bone 0=joint…1=tip (default 0.5) — attach_item.'),
  offset: z.tuple([z.number(), z.number()]).optional().describe('Local [dx, dy] offset from bone attachment point — attach_item.'),
  inheritRotation: z.boolean().optional().describe('Inherit bone delta rotation (default true) — attach_item.'),
  targetItemId: z.string().optional().describe('Target canvas item id or name — set_ik_target.'),
  preset: z.string().optional().describe('Rig preset name (e.g. humanoid, quadruped, bird) — apply_rig_preset.'),
  boneAngles: z.record(z.string(), z.number()).optional().describe('Inline { boneIdOrName: angleDeg } map — apply_bone_angles.'),
  style: z.record(z.string(), z.unknown()).optional().describe('Style options — render_limbs.'),
  groundY: z.number().optional().describe('Floor y — set_ground_plane.'),
  footBones: z.array(z.string()).optional().describe('Foot bone names — set_ground_plane.'),
  footRadius: z.number().optional().describe('Foot radius px — set_ground_plane.'),
  mode: z.string().optional().describe('clamp | pin — set_ground_plane.'),
  shinBoneId: z.string().optional().describe('Shin bone id/name — plants_on.'),
  endBoneId: z.string().optional().describe('End bone id/name — reaches_for.'),
  boneScales: z.record(z.string(), z.number()).optional().describe('Per-bone length scales.'),
  side: z.number().optional().describe('Lateral side (-1 L, 0 center, +1 R) — add_bone.'),
  socketOffset: z.number().optional().describe('Lateral socket offset px — add_bone.'),
  // create_ik_chain
  boneIds: z.array(z.string()).min(2).optional().describe('Ordered bone ids (≥2) — create_ik_chain.'),
  solverType: z.enum(['fabrik', 'two_bone', 'ccd']).optional().describe('IK solver (default fabrik) — create_ik_chain.'),
  iterations: z.number().int().positive().optional().describe('Solver iterations (default 10) — create_ik_chain.'),
  tolerance: z.number().positive().optional().describe('Solver tolerance px (default 0.5) — create_ik_chain.'),
  strength: z.number().optional().describe('Chain strength 0..1 (default 1) — create_ik_chain.'),
  poleVector: PositionSchema.optional().describe('Pole vector hint — create_ik_chain.'),
  // add_pose_keyframe
  time: z.number().optional().describe('Keyframe time in seconds — add_pose_keyframe.'),
  pose: z.union([z.string(), z.record(z.string(), z.number())]).optional().describe('A saved pose id, or a { boneId: angleDeg } map — add_pose_keyframe.'),
  easing: z.string().optional().describe('Named easing (default linear) — add_pose_keyframe.'),
  favor: z.number().min(-1).max(1).optional().describe('Breakdown spacing bias −1..1 (− favors prev key, + favors next) — add_pose_keyframe.'),
  breakdown: z.boolean().optional().describe('Mark as a breakdown pose (vs a storytelling key) — add_pose_keyframe.'),
  curve: z.array(z.number()).optional().describe('Per-segment cubic-bezier ease [x1,y1,x2,y2] (overrides named easing) — add_pose_keyframe.'),
  boneOffsets: z.record(z.string(), z.number()).optional().describe('Per-bone lag { boneId: 0..0.95 } for overlap/follow-through — add_pose_keyframe.'),
  movingHold: z.boolean().optional().describe('Hold drifts toward the next key instead of dead-stopping — add_pose_keyframe.'),
  holdDrift: z.number().optional().describe('Fraction toward the next key the moving hold drifts (default 0.06) — add_pose_keyframe.'),
  // set_target_path
  waypoints: z.array(z.object({
    x: z.number(), y: z.number(),
    out: PositionSchema.optional(),
    in: PositionSchema.optional(),
  })).optional().describe('IK effector path waypoints with optional bezier tangents — set_target_path.'),
  duration: z.number().positive().optional().describe('Seconds to traverse the path (default 1) — set_target_path.'),
  loop: z.boolean().optional().describe('Cycle the path — set_target_path.'),
})
  // Listing ALL skeletons or pose libraries needs no skeleton.
  .refine((v) => ['create_skeleton', 'apply_rig_preset', 'import_bvh', 'import_spine', 'list_skeletons', 'list_pose_libraries'].includes(v.action) || !!v.skeletonId, { message: 'this action requires skeletonId', path: ['skeletonId'] })
  .refine((v) => v.action !== 'add_bone' || v.skeletonId != null, { message: 'add_bone requires skeletonId', path: ['skeletonId'] })
  .refine((v) => v.action !== 'attach_item' || (!!v.boneId && !!v.itemId), { message: 'attach_item requires boneId and itemId', path: ['boneId'] })
  .refine((v) => v.action !== 'create_ik_chain' || (!!v.boneIds && v.boneIds.length >= 2), { message: 'create_ik_chain requires boneIds (≥2)', path: ['boneIds'] })
  .refine((v) => v.action !== 'add_pose_keyframe' || (v.time !== undefined && v.pose !== undefined), { message: 'add_pose_keyframe requires time and pose', path: ['pose'] })
  .refine((v) => v.action !== 'set_target_path' || (!!v.chainId && !!v.waypoints), { message: 'set_target_path requires chainId and waypoints', path: ['waypoints'] })
  .refine((v) => !['import_bvh', 'retarget_bvh'].includes(v.action) || !!v.bvhText, { message: 'import_bvh/retarget_bvh require bvhText (the .bvh file contents)', path: ['bvhText'] })
  .refine((v) => v.action !== 'retarget_bvh' || v.skeletonId != null, { message: 'retarget_bvh requires skeletonId (the existing rig to drive)', path: ['skeletonId'] })
  .refine((v) => v.action !== 'import_spine' || !!v.spineJson, { message: 'import_spine requires spineJson', path: ['spineJson'] });
export type RiggingInput = z.infer<typeof RiggingInputSchema>;



// =============================================================================
// CRAFT TOOLS SHARED WITH THE CLOUD: weave, knots, sashiko,
// subdivision, UI kit. The JSON schemas are mcp-cloud's, vendored by
// scripts/sync-design-systems.mjs; schema-parity.test.ts holds these to them.
// The generators write colours into the script inside quotes and numbers bare,
// so every value is checked here, before it becomes code.
// =============================================================================

const CRAFT_COLOUR = /^(#[0-9a-f]{3,8}|rgba?\([\d\s.,%]+\)|hsla?\([\d\s.,%deg]+\)|[a-z]{3,20})$/i;
const CraftColour = z.string().trim().regex(CRAFT_COLOUR, 'a colour: #rrggbb, rgb(…), hsl(…) or a CSS name');
const CraftNumber = z.number().finite();
const CraftBounds = z.object({
  x: CraftNumber.optional(),
  y: CraftNumber.optional(),
  width: z.number().finite().positive().optional(),
  height: z.number().finite().positive().optional(),
}).describe('Rectangle to fill. Default: the canvas.');

export const DrawWeaveInputSchema = z.object({
  weave: z.enum(['plain', 'twill', 'basket', 'herringbone']).optional(),
  warpColor: CraftColour.optional(),
  weftColor: CraftColour.optional(),
  threadThickness: z.number().finite().positive().max(64).optional(),
  density: z.number().finite().min(4).max(400).optional(),
  floatRatio: z.number().finite().min(1).max(16).optional(),
  twillVariant: z.enum(['standard', 'herringbone']).optional(),
  chevronWidth: z.number().finite().positive().max(4000).optional(),
  bundleSize: z.number().int().min(1).max(16).optional(),
  bundleGap: z.number().finite().min(0).max(200).optional(),
  slubJitter: z.number().finite().min(0).max(4).optional(),
  opacity: z.number().finite().min(0).max(1).optional(),
  bounds: CraftBounds.optional(),
});
export type DrawWeaveInput = z.infer<typeof DrawWeaveInputSchema>;

const KnotPoint = z.object({
  x: CraftNumber,
  y: CraftNumber,
  radius: z.number().finite().positive().max(500).optional(),
  color: CraftColour.optional(),
  highlightColor: CraftColour.optional(),
  shadowColor: CraftColour.optional(),
  length: z.number().finite().positive().max(2000).optional(),
  angle: CraftNumber.optional(),
});

export const DrawKnotsInputSchema = z.object({
  knotType: z.enum(['french_knot', 'bullion_roll', 'knot_anchor']).optional(),
  points: z.array(KnotPoint).max(2000).optional(),
  threadColor: CraftColour.optional(),
  highlightColor: CraftColour.optional(),
  shadowColor: CraftColour.optional(),
  defaultRadius: z.number().finite().positive().max(500).optional(),
});
export type DrawKnotsInput = z.infer<typeof DrawKnotsInputSchema>;

export const DrawSashikoInputSchema = z.object({
  pattern: z.enum(['seigaiha', 'asanoha', 'hishi', 'kaki_no_hana']).optional(),
  stitchLength: z.number().finite().positive().max(200).optional(),
  gapLength: z.number().finite().min(0).max(200).optional(),
  vertexGap: z.number().finite().min(0).max(200).optional(),
  scale: z.number().finite().min(8).max(1000).optional(),
  concentricArcs: z.number().int().min(1).max(12).optional(),
  threadColor: CraftColour.optional(),
  groundColor: CraftColour.optional(),
  threadWidth: z.number().finite().positive().max(64).optional(),
  bounds: CraftBounds.optional(),
});
export type DrawSashikoInput = z.infer<typeof DrawSashikoInputSchema>;

export const DrawSubdivisionInputSchema = z.object({
  preset: z.enum(['mondrian', 'swiss', 'bauhaus', 'minimal', 'custom']).optional(),
  maxDepth: z.number().int().min(1).max(8).optional(),
  minDepth: z.number().int().min(0).max(8).optional(),
  splitBias: z.array(z.number().finite().min(0.05).max(0.95)).length(2).optional(),
  colorProbability: z.number().finite().min(0).max(1).optional(),
  nestedProbability: z.number().finite().min(0).max(1).optional(),
  dividerWidth: z.number().finite().min(0).max(200).optional(),
  dividerColor: CraftColour.optional(),
  groundColor: CraftColour.optional(),
  accentColors: z.array(CraftColour).max(16).optional(),
  cellInset: z.number().finite().min(0).max(200).optional(),
  bounds: CraftBounds.optional(),
  seed: z.number().int().optional(),
  idPrefix: z.string().regex(/^[A-Za-z][\w-]{0,40}$/, 'letters, digits, _ and -').optional(),
});
export type DrawSubdivisionInput = z.infer<typeof DrawSubdivisionInputSchema>;

/**
 * The UI kit's own lowering (vendor/design/ui-kit-tool-schema.ts) whitelists,
 * types and JSON-encodes every argument, so only the action is checked here.
 */
export const UiKitInputSchema = z.object({
  action: z.enum(['phone_lock_screen', 'notification', 'prompt_box', 'toggle', 'ad_card', 'calendar_card']),
}).passthrough();
export type UiKitInput = z.infer<typeof UiKitInputSchema>;

// pinepaper_video_to_animation lives with its generator (src/tools/video-to-animation.ts).
export { VideoToAnimationInputSchema } from '../tools/video-to-animation.js';

export const ExportSvgInputSchema = z.object({
  allowStaleBuild: allowStaleBuildField,
  animated: z.boolean().optional().describe('Include animations (default: true).'),
  mode: z.enum(['smil', 'css', 'static']).optional().describe("SVG output mode: 'smil' (default), 'css', or 'static'."),
  textToPath: z.boolean().optional().describe('Convert text items to vector paths for font-independent portability.'),
  includeParityReport: z.boolean().optional().describe('Return structured parity audit report of preserved vs downgraded/dropped effects.'),
  auditOnly: z.boolean().optional().describe('Audit SVG visual fidelity only without building the SVG string.'),
});
export type ExportSvgInput = z.infer<typeof ExportSvgInputSchema>;

const TrackerKeyframeSchema = z.object({
  time: z.number().min(0),
  value: z.number(),
  easing: z.string().optional(),
});

export const EquationInputSchema = z.object({
  action: z.enum(['create', 'morph', 'create_tracker', 'animate_tracker', 'get_tracker', 'always_redraw']),
  latex: z.string().optional().describe('create: LaTeX math string (supports \\frac, \\int, \\sum, \\lim, matrices, scripts, Greek, accents, \\sqrt).'),
  position: PositionSchema.optional().describe('create: position on canvas {x, y} or [x, y].'),
  x: z.number().optional(),
  y: z.number().optional(),
  fontSize: z.number().positive().optional().describe('create: base font size in px (default 44).'),
  color: ColorSchema.optional().describe('create: text/equation color.'),
  displayMode: z.boolean().optional().describe('create: display style (larger operators/limits above/below, default true).'),
  id: z.string().optional().describe('create: optional item id; always_redraw: target item id to update each frame.'),
  sourceId: z.string().optional().describe('morph: source equation item id.'),
  targetId: z.string().optional().describe('morph: target equation item id.'),
  startTime: z.number().min(0).optional().describe('morph: timeline start time in seconds.'),
  duration: z.number().positive().optional().describe('morph: morph transition duration in seconds (default 1.0).'),
  easing: z.string().optional().describe('morph: easing curve name.'),
  keyMap: z.record(z.string(), z.string()).optional().describe('morph: explicit term key mapping { sourceKey: targetKey }.'),
  name: z.string().optional().describe('tracker actions: tracker name (e.g. "x0").'),
  initialValue: z.number().optional().describe('create_tracker: initial numeric value (default 0).'),
  keyframes: z.array(TrackerKeyframeSchema).optional().describe('create_tracker / animate_tracker: value keyframes over timeline seconds.'),
  expression: z.string().optional().describe('create_tracker: time expression driving the tracker value.'),
  time: z.number().min(0).optional().describe('get_tracker: query time in seconds.'),
  preset: z.enum([
    'tangent_line', 'secant_line', 'point_on_curve', 'riemann_sum', 'area_under_curve', 'derivative_callout',
    'tangentLine', 'secantLine', 'pointOnCurve', 'riemannRects', 'areaUnderCurve', 'valueReadout',
  ]).optional().describe('always_redraw: built-in math visual preset (snake_case or camelCase alias).'),
  fn: z.string().optional().describe('always_redraw: JS/math expression y(x) for curve presets, e.g. "x*x" or "Math.sin(x)".'),
  trackers: z.array(z.string()).optional().describe('always_redraw: ValueTracker names depended on.'),
  xRange: z.array(z.number()).length(2).optional(),
  yRange: z.array(z.number()).length(2).optional(),
  rect: z.object({ x: z.number(), y: z.number(), width: z.number(), height: z.number() }).optional(),
  domain: z.array(z.number()).length(2).optional(),
  n: z.number().int().min(1).optional(),
  sample: z.enum(['left', 'right', 'midpoint']).optional(),
  samples: z.number().int().min(2).optional(),
  style: z.record(z.string(), z.unknown()).optional(),
  decimals: z.number().int().min(0).max(10).optional(),
  template: z.string().optional(),
  span: z.number().optional(),
}).superRefine((val, ctx) => {
  if (val.action === 'create' && !val.latex) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['latex'], message: "action 'create' requires latex." });
  }
  if (val.action === 'morph' && (!val.sourceId || !val.targetId)) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['sourceId'], message: "action 'morph' requires sourceId and targetId." });
  }
  if ((val.action === 'create_tracker' || val.action === 'animate_tracker' || val.action === 'get_tracker') && !val.name) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['name'], message: `action '${val.action}' requires name.` });
  }
  if (val.action === 'animate_tracker' && (!val.keyframes || val.keyframes.length === 0)) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['keyframes'], message: "action 'animate_tracker' requires keyframes." });
  }
  if (val.action === 'always_redraw' && (!val.id || !val.preset)) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['id'], message: "action 'always_redraw' requires id and preset." });
  }
});
export type EquationInput = z.infer<typeof EquationInputSchema>;

// =============================================================================
// KINETIC CAPTIONS, SPEAKER STAGE & EXPLAINER PROPS (FxTool PRs #816-#820)
// =============================================================================

/** The studio's own names. It draws its default for any other one and says nothing, so a wrong name is refused here. */
export const CAPTION_PALETTE_NAMES = ['pastel-pop', 'bold-editorial', 'midnight-glass', 'high-contrast-mono', 'studio-clean'] as const;
export const STAGE_LOOK_NAMES = ['editorial-arch', 'tech-blueprint', 'riso-zine', 'cinema-noir'] as const;
export const STAGE_MODE_NAMES = ['full-bleed', 'workspace-left', 'pip-top-center', 'pip-top-right', 'pip-top-left', 'pip-bottom-right', 'split-vertical'] as const;
export const STAGE_MASK_NAMES = ['arch', 'squircle', 'hexagon', 'organic-blob', 'pill', 'diamond', 'star', 'circle'] as const;
export const STAGE_FRAME_NAMES = ['offset-shadow', 'frosted-bezel', 'double-ring', 'dashed-stamp', 'polaroid-mat', 'minimal-hairline'] as const;
export const STAGE_BACKDROP_NAMES = ['cream-graph-paper', 'warm-dot-grid', 'blueprint', 'chalkboard', 'riso-grain', 'video-bokeh'] as const;
/** Names an older manual gave for places the studio has under another one. */
const STAGE_MODE_ALIASES: Readonly<Record<string, string>> = { 'corner-pip-tr': 'pip-top-right', 'corner-pip-tl': 'pip-top-left', 'split-left': 'workspace-left' };

export const CaptionsInputSchema = z.object({
  action: z.enum(['from_script', 'import_srt', 'import_vtt', 'transcribe', 'update_style', 'update_placement', 'update_segment', 'create', 'list', 'remove', 'export_srt'])
    .describe('Caption track operation.'),
  script: z.string().optional().describe('from_script: spoken text script to align offline into a caption track.'),
  srt: z.string().optional().describe('import_srt: SRT subtitle file contents.'),
  vtt: z.string().optional().describe('import_vtt: WebVTT subtitle file contents.'),
  itemId: z.string().optional().describe('Target caption track item ID (for update/remove/export_srt).'),
  sourceMediaId: z.string().optional().describe('transcribe: canvas video/audio item or registry ID.'),
  duration: z.number().positive().optional().describe('Optional clip duration in seconds.'),
  stylePreset: z.string().optional().describe('Caption style preset (editorial-sticker, highlighter-swipe, adaptive-glass, editorial-paper, mixed-emphasis, slot-roll).'),
  backgroundMode: z.string().optional().describe('Caption background mode (none, highlighter-swipe, adaptive-glass, paper-strip, offset-badge).'),
  palette: z.union([z.enum(CAPTION_PALETTE_NAMES), z.object({
    text: z.string().optional(), stroke: z.string().optional(), highlightBg: z.string().optional(), highlightText: z.string().optional(), shadow: z.string().optional(), accentCycle: z.array(z.string()).optional(),
  }).strict()], { error: `palette is one of ${CAPTION_PALETTE_NAMES.join(', ')}, or your own colours: { text, stroke, highlightBg, highlightText, shadow }` }).superRefine((v, ctx) => {
    for (const [key, given] of Object.entries(typeof v === 'string' ? {} : v)) for (const c of [given].flat()) if (!isCssColor(c)) ctx.addIssue({ code: z.ZodIssueCode.custom, path: [key], message: notAColourMessage(c) });
  }).optional().describe('Caption colours: a palette by name, or your own.'),
  placement: z.record(z.string(), z.unknown()).optional().describe('Placement configuration ({ mode, safeInsets, anchorItemId }).'),
  segments: z.array(z.record(z.string(), z.unknown())).optional().describe('Caption track segments array.'),
  name: z.string().optional().describe('Optional alias/name for the created caption track.'),
});
export type CaptionsInput = z.infer<typeof CaptionsInputSchema>;

export const SpeakerStageInputSchema = z.object({
  action: z.enum(['create', 'update', 'add_cue', 'remove_cue', 'list', 'remove', 'enable_depth_behind'])
    .describe('Speaker stage operation.'),
  itemId: z.string().optional().describe('Target speaker stage item ID.'),
  cueId: z.string().optional().describe('remove_cue: cue ID to remove.'),
  look: z.enum(STAGE_LOOK_NAMES).optional().describe('Creative look preset.'),
  mode: z.preprocess((v) => (typeof v === 'string' && Object.hasOwn(STAGE_MODE_ALIASES, v) ? STAGE_MODE_ALIASES[v] : v), z.enum(STAGE_MODE_NAMES).optional()).describe('Where the speaker is.'),
  maskShape: z.enum(STAGE_MASK_NAMES).optional().describe('Mask shape.'),
  frameStyle: z.enum(STAGE_FRAME_NAMES).optional().describe('Frame treatment.'),
  backdrop: z.enum(STAGE_BACKDROP_NAMES).optional().describe('Procedural backdrop.'),
  ringColor: SolidColorSchema.optional().describe('Frame/ring hex color.'),
  pipScale: z.number().min(0.14).max(0.42).optional().describe('Size of the small picture, as a part of the shorter side of the page.'),
  start: z.number().min(0).optional().describe('add_cue: cue start timestamp in seconds.'),
  speakerItemId: z.string().optional().describe('Optional speaker video item ID to clip inside the stage.'),
  name: z.string().optional().describe('Optional alias/name for the created stage.'),
});
export type SpeakerStageInput = z.infer<typeof SpeakerStageInputSchema>;

export const ExplainerPropInputSchema = z.object({
  action: z.enum(['create', 'update', 'list', 'remove', 'clear'])
    .describe('Explainer prop operation.'),
  itemId: z.string().optional().describe('Target explainer prop item ID.'),
  type: z.enum(['note-card', 'equation-steps', 'slot-cards', 'pill-stack', 'sequence-jumps', 'table-reveal']).optional()
    .describe('Explainer prop visual type.'),
  title: z.string().optional().describe('Short heading displayed on the prop.'),
  items: z.array(z.string()).optional().describe('Bullet/step/pill strings for list-based prop types.'),
  headers: z.array(z.string()).optional().describe('table-reveal: column header labels.'),
  rows: z.array(z.array(z.string())).optional().describe('table-reveal: data rows.'),
  start: z.number().min(0).optional().describe('Start time in seconds.'),
  end: z.number().min(0).optional().describe('End time in seconds.'),
  accentColor: SolidColorSchema.optional().describe('Accent hex color.'),
  zone: z.string().optional().describe('Canvas placement zone (e.g. center-lower).'),
  name: z.string().optional().describe('Optional alias/name for the created prop.'),
});
export type ExplainerPropInput = z.infer<typeof ExplainerPropInputSchema>;

export const AutoDirectCaptionsInputSchema = z.object({
  look: z.enum(STAGE_LOOK_NAMES).optional().describe('Creative look preset.'),
  maxProps: z.number().int().min(1).max(8).optional().describe('Maximum number of explainer props to generate (1-8).'),
  accentColor: SolidColorSchema.optional().describe('Optional accent hex color override.'),
  replaceExisting: z.boolean().optional().describe('Replace existing explainer props before placing new ones (default true).'),
});
export type AutoDirectCaptionsInput = z.infer<typeof AutoDirectCaptionsInputSchema>;

/** pinepaper_stock_media: license-verified stock media search & download via official JSON APIs only. */
export const StockMediaInputSchema = z.object({
  action: z.enum(['search', 'download', 'credits']).describe('Stock media action.'),
  type: z.enum(['image', 'video', 'audio', 'sfx']).optional().describe('Asset type (default image).'),
  query: z.string().min(1).max(200).optional().describe('search: keywords to query official stock APIs.'),
  provider: z.enum(['auto', 'openverse', 'wikimedia', 'pexels', 'pixabay', 'freesound']).optional().describe('API provider (default auto).'),
  orientation: z.enum(['landscape', 'portrait', 'square']).optional().describe('Optional framing filter for Pexels/Pixabay images or videos.'),
  commercial: z.boolean().optional().describe('Require commercial-permissive licenses without NC/ND restrictions (default true).'),
  limit: z.number().int().min(1).max(15).optional().describe('search: max results (default 6).'),
  candidateId: z.string().min(1).optional().describe('download: ID returned by search.'),
  url: z.string().url().optional().describe('download: direct asset URL (must pass license check).'),
  license: z.string().min(1).optional().describe('download: structured license name when passing url directly.'),
  author: z.string().optional().describe('download: creator attribution name when passing url directly.'),
  title: z.string().optional().describe('download: asset title when passing url directly.'),
  sourceUrl: z.string().url().optional().describe('download: original provider page URL for CREDITS.md.'),
  filename: z.string().min(1).max(100).optional().describe('download: optional base filename (stored under .media/<type>/).'),
});
export type StockMediaInput = z.infer<typeof StockMediaInputSchema>;
