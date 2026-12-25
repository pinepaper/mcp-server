/**
 * What kind of failure a message tells of, without its words. A message names the person's own things ("no item Birthday poster"),
 * and a diagnostic report is made to be sent to someone: it holds the kind and never the text.
 */
export function errorKind(message: string): string {
  const code = /\b(PP_[A-Z_]{3,}|STUDIO_TOO_OLD)\b/.exec(message);
  if (code) return code[1]!;
  const m = message.toLowerCase();
  if (/no item|not found|not on the canvas|no saved scene|no such/.test(m)) return 'not_found';
  if (/unavailable|not available|older than this tool/.test(m)) return 'studio_lacks_it';
  if (/tim(?:ed|e) ?out|took over/.test(m)) return 'timeout';
  if (/net::|network|fetch|econn/.test(m)) return 'network';
  if (/invalid|must be|must end|needs|required|unknown|not a |refused/.test(m)) return 'refused';
  return 'failed';
}
