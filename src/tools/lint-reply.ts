/**
 * Layout warnings as a batch reply carries them.
 *
 * Twenty labels in one low-contrast colour were twenty full entries, sent again with the export: the reply cost more to
 * read than the calls it saved. The first entries of a kind say what is wrong; the rest name the item and its fix.
 */
type Lint = Record<string, unknown>;
const FULL_PER_CODE = 3;

const isLint = (w: unknown): w is Lint => !!w && typeof w === 'object' && !Array.isArray(w);
/** One warning about one item (and the item it collides with): its measured numbers differ from frame to frame. */
const lintKey = (w: Lint) => JSON.stringify([w.code, w.itemId, w.textId ?? null, w.pathId ?? null, w.itemId === undefined ? w.message : null]);

/** The warnings in `later` that `said` does not already make about the same item. */
export function newLintOnly(said: unknown, later: unknown): unknown[] {
  if (!Array.isArray(later)) return [];
  const keys = new Set((Array.isArray(said) ? said : []).filter(isLint).map(lintKey));
  return later.filter((w) => !isLint(w) || !keys.has(lintKey(w)));
}

/** At most three full entries of each code, then one entry with the other items: the colour suggested, or the text or path covered. */
export function compactLint(list: unknown[]): unknown[] {
  const byCode = new Map<string, Lint[]>();
  const out: unknown[] = [];
  for (const w of list) {
    if (!isLint(w) || typeof w.code !== 'string') { out.push(w); continue; }
    const same = byCode.get(w.code) ?? [];
    same.push(w);
    byCode.set(w.code, same);
    // A fourth and last one costs no more in full than in a summary.
    if (same.length <= FULL_PER_CODE) out.push(w);
  }
  for (const [code, all] of byCode) {
    const rest = all.slice(FULL_PER_CODE);
    if (!rest.length) continue;
    if (rest.length === 1) { out.push(rest[0]); continue; }
    out.push({
      code,
      ...(rest[0]!.severity !== undefined ? { severity: rest[0]!.severity } : {}),
      more: rest.length,
      items: rest.map((w) => {
        const extra = Object.fromEntries((['suggestedColor', 'textId', 'pathId'] as const).filter((k) => typeof w[k] === 'string').map((k) => [k, w[k]]));
        return Object.keys(extra).length ? { itemId: w.itemId, ...extra } : (w.itemId ?? w.message);
      }),
    });
  }
  return out;
}

/** Both lists of a batch reply, in place. True when something was shortened. */
export function compactReplyLint(reply: Lint): boolean {
  const result = isLint(reply.result) ? reply.result : reply;
  let changed = false;
  for (const holder of [reply, isLint(result.export) ? result.export : null]) {
    if (!holder || !Array.isArray(holder.lintWarnings)) continue;
    const short = compactLint(holder.lintWarnings);
    if (short.length < holder.lintWarnings.length) { holder.lintWarnings = short; changed = true; }
  }
  return changed;
}
