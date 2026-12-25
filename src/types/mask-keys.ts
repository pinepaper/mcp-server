import type { MaskType } from './schemas.js';

const box = { properties: ['x', 'y', 'width', 'height', 'scale', 'rotation'], description: 'x / y are its top-left corner; give x, y, width and height together; scale and rotation are about its centre' };
const centred = { properties: ['x', 'y', 'scale', 'rotation'], description: 'x / y are its centre; scale 1 is the size of the item' };

/**
 * What a key changes on each shape of mask, written from what each shape draws when it is keyed. The table an assistant can ask for, the
 * manuals and the warning about a mask that stands still are all made from this one list: they had come to say different things.
 */
export const MASK_KEYS: Readonly<Record<MaskType, { properties: string[]; description: string }>> = {
  rectangle: box, rounded: box,
  circle: { properties: ['x', 'y', 'radius', 'scale'], description: 'x / y are its centre; radius in pixels, or scale, not both' },
  ellipse: centred, star: centred, triangle: centred, hexagon: centred, heart: centred,
};

const having = (key: string): string => Object.entries(MASK_KEYS).filter(([, row]) => row.properties.includes(key)).map(([shape]) => `a '${shape}'`).join(' and ');

/** The same in a sentence. */
export const MASK_KEYS_SENTENCE = `${having('width')} mask take x, y, width and height TOGETHER on every key (canvas coordinates; x / y are the top-left corner), ${having('radius')} takes radius, and every shape takes scale (1 = the item's size)`;

/**
 * What to say where a mask is asked for by a shape that does not open by itself and has no keys, or null. Said before the item is touched:
 * it was put into a mask that did nothing, and only then refused.
 */
export function shapeWithoutKeys(maskType: string | undefined, preset: string | undefined, presets: readonly string[]): string | null {
  if (!maskType || preset || presets.includes(maskType)) return null;
  return `a mask of maskType '${maskType}' needs keyframes, so nothing was masked. This opens it: keyframes: [{ time: 0, properties: { scale: 0.01 } }, { time: 1, properties: { scale: 1 } }]. A preset needs none: ${presets.join(', ')}.`;
}
