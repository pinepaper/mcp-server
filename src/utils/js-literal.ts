/**
 * A value as a JavaScript literal to splice into generated code.
 *
 * JSON.stringify alone is a correct JS literal, but `<`, `>`, U+2028 and U+2029
 * pass through it unescaped: "</script>" inside a string ends a script element
 * the code may be pasted into, and the two separators were line terminators in
 * JS before ES2019. Escaping them changes no value the literal evaluates to,
 * so the code is safe in any of those homes. Code scanning asks for exactly
 * this (js/bad-code-sanitization).
 */
const UNSAFE: Readonly<Record<string, string>> = {
  '<': '\\u003C',
  '>': '\\u003E',
  '\u2028': '\\u2028',
  '\u2029': '\\u2029',
};

export function escapeUnsafeChars(json: string): string {
  return json.replace(/[<>\u2028\u2029]/g, (c) => UNSAFE[c]);
}

/** JSON.stringify(value, null, indent) with the unsafe characters escaped; `undefined` for a value JSON has no text for. */
export function jsLiteral(value: unknown, indent?: number): string {
  const json = JSON.stringify(value, null, indent);
  return json === undefined ? 'undefined' : escapeUnsafeChars(json);
}

/**
 * A number as a JavaScript literal. Batch options and an item's `properties` are open records, so what a type calls a
 * number can arrive as text, and text spliced bare into generated code is code. A numeric string counts as its number;
 * anything else gives `fallback`.
 */
export function numberJs(value: unknown, fallback = 0): string {
  const n = typeof value === 'number' ? value : typeof value === 'string' && value.trim() !== '' ? Number(value) : NaN;
  return String(Number.isFinite(n) ? n : fallback);
}

/** A yes/no as a JavaScript literal: true, or the text "true"; anything else is false. */
export function booleanJs(value: unknown): 'true' | 'false' {
  return value === true || value === 'true' ? 'true' : 'false';
}
