/**
 * IS THIS A COLOUR? A string that is not one ("#notacolor") would otherwise be accepted on create and keyframe routes
 * and drawn black. Bogus easing names are refused at validation, and so are colours.
 *
 * A colour is: a hex (#rgb, #rgba, #rrggbb, #rrggbbaa); a CSS colour function (rgb, rgba, hsl, hsla, hwb, lab, lch,
 * oklab, oklch, color) with balanced parentheses; a CSS named colour; or transparent / none / currentcolor. Gradient
 * objects are not strings and are not judged here.
 */

const NAMED = new Set(('aliceblue antiquewhite aqua aquamarine azure beige bisque black blanchedalmond blue blueviolet brown '
  + 'burlywood cadetblue chartreuse chocolate coral cornflowerblue cornsilk crimson cyan darkblue darkcyan darkgoldenrod '
  + 'darkgray darkgreen darkgrey darkkhaki darkmagenta darkolivegreen darkorange darkorchid darkred darksalmon '
  + 'darkseagreen darkslateblue darkslategray darkslategrey darkturquoise darkviolet deeppink deepskyblue dimgray '
  + 'dimgrey dodgerblue firebrick floralwhite forestgreen fuchsia gainsboro ghostwhite gold goldenrod gray green '
  + 'greenyellow grey honeydew hotpink indianred indigo ivory khaki lavender lavenderblush lawngreen lemonchiffon '
  + 'lightblue lightcoral lightcyan lightgoldenrodyellow lightgray lightgreen lightgrey lightpink lightsalmon '
  + 'lightseagreen lightskyblue lightslategray lightslategrey lightsteelblue lightyellow lime limegreen linen magenta '
  + 'maroon mediumaquamarine mediumblue mediumorchid mediumpurple mediumseagreen mediumslateblue mediumspringgreen '
  + 'mediumturquoise mediumvioletred midnightblue mintcream mistyrose moccasin navajowhite navy oldlace olive olivedrab '
  + 'orange orangered orchid palegoldenrod palegreen paleturquoise palevioletred papayawhip peachpuff peru pink plum '
  + 'powderblue purple rebeccapurple red rosybrown royalblue saddlebrown salmon sandybrown seagreen seashell sienna '
  + 'silver skyblue slateblue slategray slategrey snow springgreen steelblue tan teal thistle tomato turquoise violet '
  + 'wheat white whitesmoke yellow yellowgreen transparent none currentcolor').split(' '));

const MAX_CSS_COLOR_LENGTH = 128;
const HEX = /^#(?:[0-9a-f]{3}|[0-9a-f]{4}|[0-9a-f]{6}|[0-9a-f]{8})$/i;
const FN = /^(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch|color)\(([^()]+)\)$/i;

export function isCssColor(value: string): boolean {
  if (typeof value !== 'string') return false;
  const v = value.trim();
  if (!v || v.length > MAX_CSS_COLOR_LENGTH) return false;
  if (HEX.test(v) || NAMED.has(v.toLowerCase())) return true;
  const m = FN.exec(v);
  return m !== null && m[1].trim().length > 0;
}

export const COLOR_ERROR_HINT = 'Use a hex colour (#rrggbb), rgb() / hsl(), or a CSS colour name.';

import { gradientStringProblem, isGradientString } from './gradient-shorthand.js';

/** Property keys whose string value must be a colour (or gradient shorthand for fill/stroke), on create, modify and keyframes. */
export const COLOR_PROPERTY_KEYS: ReadonlySet<string> = new Set([
  'color', 'fillColor', 'strokeColor', 'shadowColor', 'backgroundColor', 'textColor', 'outlineColor', 'glowColor',
]);

const GRADIENT_COLOR_KEYS: ReadonlySet<string> = new Set(['color', 'fillColor', 'strokeColor']);

/** "<key> "<value>" is not a colour" for each colour-keyed string in a properties record that is not one. */
export function colorProblems(props: Record<string, unknown> | undefined | null): string[] {
  if (!props || typeof props !== 'object') return [];
  const out: string[] = [];
  for (const [k, v] of Object.entries(props)) {
    if (COLOR_PROPERTY_KEYS.has(k) && typeof v === 'string') {
      if (isCssColor(v)) continue;
      if (GRADIENT_COLOR_KEYS.has(k) && isGradientString(v)) continue;
      const geometry = GRADIENT_COLOR_KEYS.has(k) ? gradientStringProblem(v) : null;
      out.push(geometry ? `${k} ${JSON.stringify(v)} was not drawn: ${geometry}` : `${k} ${JSON.stringify(v)} is not a colour, and the studio would draw it black. ${COLOR_ERROR_HINT}`);
    }
  }
  return out;
}
