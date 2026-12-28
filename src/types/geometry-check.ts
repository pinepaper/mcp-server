/**
 * SIZES THE STUDIO CANNOT DRAW AS ASKED.
 *
 * The studio takes a negative size without complaint and draws something
 * else: a circle of radius -40 is drawn at radius 40, a star with negative
 * radii comes out flipped, and a negative strokeWidth is coerced to 1 on create
 * (and stored as given on a modify). A zero size is worse, because it is falsy:
 * the shape is drawn at its DEFAULT size (a circle of radius 0 is 80 px wide, a
 * rectangle of width 0 is 120 px wide, text at fontSize 0 is 48 px). Every one
 * of those calls reported success.
 *
 * So these are refused by name before anything runs, on every door that takes
 * item properties: create_item, modify_item, batch_create, batch_modify and the
 * create / modify ops of agent_batch_execute.
 *
 * Keyframe values are NOT checked here: a key may legitimately take a width of
 * 0 (a collapse) or a negative scale (a flip).
 */

/** Sizes that are never negative. strokeWidth 0 and cornerRadius 0 are legal (no stroke, square corners). */
const NON_NEGATIVE_KEYS = [
  'radius', 'radius1', 'radius2', 'innerRadius', 'cornerRadius',
  'width', 'height', 'size', 'strokeWidth', 'fontSize',
] as const;

/** Unified fontSize ceiling across create, modify, and keyframe doors (above ~13k px browser canvas drops glyphs silently). */
export const MAX_FONT_SIZE = 10000;

/** Numeric item properties that must be finite numbers (never strings like "900", "1500px", booleans, or null). */
const STRICT_NUMERIC_KEYS = [
  'x', 'y', 'width', 'height', 'radius', 'radius1', 'radius2', 'innerRadius', 'cornerRadius',
  'size', 'scaleX', 'scaleY', 'rotation', 'opacity', 'strokeWidth',
  'shadowBlur', 'shadowOffsetX', 'shadowOffsetY', 'blur', 'fontSize',
  'letterSpacing', 'wordSpacing', 'lineHeight', 'skewX', 'skewY', 'zIndex',
] as const;

const VALID_TEXT_ALIGNS = new Set(['left', 'center', 'centre', 'right', 'justify', 'start', 'end']);

/**
 * On create, a zero here is replaced by the shape's default size, measured on
 * the studio. A rectangle's `radius` is its corner radius, so 0 is legal there.
 */
const ZERO_BECOMES_DEFAULT: Readonly<Record<string, readonly string[]>> = {
  circle: ['radius', 'width', 'height'],
  polygon: ['radius', 'width', 'height'],
  triangle: ['radius', 'width', 'height'],
  star: ['radius1', 'width', 'height'],
  rectangle: ['width', 'height'],
  ellipse: ['width', 'height'],
  image: ['width', 'height'],
  text: ['fontSize'],
};

const VALID_FONT_STYLES = new Set(['normal', 'italic', 'oblique']);

/**
 * The problems with a properties record's sizes, as sentences.
 * `itemType` is given on create (it decides which zeros are refused); a modify passes undefined (and opts.isModify to reject zero width/height).
 */
export function geometryProblems(
  props: Record<string, unknown> | undefined | null,
  itemType?: string,
  opts?: { isModify?: boolean; strictContent?: boolean },
): string[] {
  if (!props || typeof props !== 'object' || Array.isArray(props)) return [];
  const out: string[] = [];
  for (const k of NON_NEGATIVE_KEYS) {
    const v = props[k];
    if (typeof v === 'number' && v < 0) {
      out.push(`${k} ${v} is negative, and a size cannot be: the studio would draw something other than what was asked (its absolute value, a flipped shape, or a default). Pass a positive ${k}; nothing was run.`);
    }
  }
  if (typeof props.fontSize === 'number' && props.fontSize > MAX_FONT_SIZE) {
    out.push(`fontSize ${props.fontSize} exceeds the maximum renderable ceiling of ${MAX_FONT_SIZE} px. Use scale/scaleX/scaleY for larger display typography; nothing was run.`);
  }
  // Strict numeric type check on modify (strings like "900", "1500px", "0.2", booleans, null).
  if (opts?.isModify) {
    for (const k of STRICT_NUMERIC_KEYS) {
      if (!(k in props) || props[k] === undefined) continue;
      const v = props[k];
      if (typeof v !== 'number' || !Number.isFinite(v)) {
        const shown = JSON.stringify(v)?.slice(0, 60) ?? String(v);
        out.push(`${k} must be a finite number, not ${shown}; nothing was run.`);
      }
    }
  } else {
    // Text where opacity takes a number would be read as nothing; refused, as the sizes above are.
    const o = props.opacity;
    if (o !== undefined && o !== null && !(typeof o === 'number' ? Number.isFinite(o) : typeof o === 'string' && o.trim() !== '' && Number.isFinite(Number(o)))) {
      out.push(`opacity must be a number from 0 to 1, not ${JSON.stringify(o).slice(0, 60)}; nothing was run.`);
    }
  }
  // Validate textAlign / align / justification enum so invalid values like "middle" do not silently centre.
  for (const ak of ['textAlign', 'align', 'justification'] as const) {
    if (props[ak] === undefined || props[ak] === null) continue;
    const raw = typeof props[ak] === 'string' ? props[ak].trim().toLowerCase() : null;
    if (raw === null || !VALID_TEXT_ALIGNS.has(raw)) {
      const shown = JSON.stringify(props[ak])?.slice(0, 60) ?? String(props[ak]);
      out.push(`${ak} ${shown} is not valid; use one of: left, center, right, justify, start, end; nothing was run.`);
    }
  }
  // Non-string text content renders "[object Object]" or JS-coerced values silently in the studio.
  if (props.content !== undefined) {
    const isBadObjOrBool = props.content === null || typeof props.content === 'object' || typeof props.content === 'boolean';
    const isBadNum = typeof props.content === 'number' && (itemType === 'text' || opts?.strictContent === true);
    if (isBadObjOrBool || isBadNum) {
      const shown = JSON.stringify(props.content)?.slice(0, 60) ?? String(props.content);
      out.push(`content must be a string, not ${shown}; nothing was run.`);
    }
  }
  // Validate fontStyle enum (e.g. "oblique 20deg" silently falls back to upright in the studio).
  if (props.fontStyle !== undefined && props.fontStyle !== null) {
    const fsVal = typeof props.fontStyle === 'string' ? props.fontStyle.trim().toLowerCase() : null;
    if (fsVal === null || !VALID_FONT_STYLES.has(fsVal)) {
      const shown = JSON.stringify(props.fontStyle)?.slice(0, 60) ?? String(props.fontStyle);
      out.push(`fontStyle ${shown} is not supported; use "normal", "italic", or "oblique" (for custom slant angles, use skewX); nothing was run.`);
    }
  }
  // Object-form or 2-element array scale must have finite numeric axes; reject malformed strings/arrays/objects.
  if (props.scale !== undefined) {
    if (Array.isArray(props.scale)) {
      const ok = props.scale.length === 2 && props.scale.every((el) => typeof el === 'number' && Number.isFinite(el));
      if (!ok) {
        const shown = JSON.stringify(props.scale)?.slice(0, 60) ?? String(props.scale);
        out.push(`scale array ${shown} must be [scaleX, scaleY] with two finite numbers; nothing was run.`);
      }
    } else if (props.scale !== null && typeof props.scale === 'object') {
      const sc = props.scale as Record<string, unknown>;
      const hasX = typeof sc.x === 'number' && Number.isFinite(sc.x);
      const hasY = typeof sc.y === 'number' && Number.isFinite(sc.y);
      if (!hasX && !hasY) {
        const shown = JSON.stringify(props.scale)?.slice(0, 60) ?? String(props.scale);
        out.push(`scale ${shown} must be a finite number, [scaleX, scaleY], or { x, y } with at least one finite numeric axis; nothing was run.`);
      }
    } else if (opts?.isModify && (typeof props.scale !== 'number' || !Number.isFinite(props.scale))) {
      const shown = JSON.stringify(props.scale)?.slice(0, 60) ?? String(props.scale);
      out.push(`scale must be a finite number, [scaleX, scaleY], or { x, y }, not ${shown}; nothing was run.`);
    }
  }
  const zeroKeys = itemType ? ZERO_BECOMES_DEFAULT[itemType] : undefined;
  if (zeroKeys) {
    for (const k of zeroKeys) {
      if (props[k] === 0) {
        out.push(`${k} 0 on a ${itemType} is drawn at the default size, not as nothing. Pass a positive ${k} (or opacity: 0 / visible: false to hide it); nothing was run.`);
      }
    }
  }
  // On a change, zero font size (and zero width/height when opts.isModify is set) produces a silent no-op or default size.
  if (!itemType) {
    if (props.fontSize === 0) out.push('fontSize 0 cannot be drawn. Pass a positive fontSize (or opacity: 0 to hide the text); nothing was run.');
    if (opts?.isModify) {
      if (props.width === 0) out.push('width 0 cannot be drawn. Pass a positive width (or opacity: 0 / visible: false to hide it); nothing was run.');
      if (props.height === 0) out.push('height 0 cannot be drawn. Pass a positive height (or opacity: 0 / visible: false to hide it); nothing was run.');
    }
  }
  return out;
}
