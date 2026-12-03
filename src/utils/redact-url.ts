/**
 * Remove credentials (`user:password@` and `token=<value>` query params) from any URL in a string.
 * Applies to every URL inside the text (a thrown message may quote one), not only to a bare URL.
 *
 * A linear scan, not a backtracking regex (CodeQL js/polynomial-redos).
 */
const SCHEME_CHAR = /[a-z0-9+.-]/i;
const USERINFO_END = new Set(['/', '?', '#', '@']);
const TOKEN_VALUE_END = new Set(['&', '#', ' ', '\t', '\r', '\n', '"', "'", ')', '>']);

function redactTokenParams(text: string): string {
  let out = '';
  let from = 0;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if ((ch === '?' || ch === '&') && text.startsWith('token=', i + 1)) {
      const valStart = i + 7; // after "?token=" or "&token="
      let valEnd = valStart;
      while (valEnd < text.length && !TOKEN_VALUE_END.has(text[valEnd])) valEnd++;
      out += text.slice(from, valStart) + 'REDACTED';
      from = valEnd;
      i = valEnd - 1;
    }
  }
  return out + text.slice(from);
}

export function redactUrl(text: string): string {
  let out = '';
  let from = 0;
  for (let sep = text.indexOf('://'); sep !== -1; sep = text.indexOf('://', sep + 3)) {
    let s = sep;
    while (s > 0 && SCHEME_CHAR.test(text[s - 1])) s--;
    while (s < sep && !/[a-z]/i.test(text[s])) s++; // a scheme starts with a letter
    if (s === sep) continue;
    const start = sep + 3;
    let e = start;
    while (e < text.length && !USERINFO_END.has(text[e]) && !/\s/.test(text[e])) e++;
    if (text[e] !== '@') continue;
    out += text.slice(from, start);
    from = e + 1;
  }
  return redactTokenParams(out + text.slice(from));
}
