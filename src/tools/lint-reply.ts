/**
 * Layout warnings as a batch reply carries them.
 *
 * Twenty labels in one low-contrast colour were twenty full entries, sent again with the export: the reply cost more to
 * read than the calls it saved. The first entries of a kind say what is wrong; the rest name the item and its fix.
 */
type Lint = Record<string, unknown>;
const FULL_PER_CODE = 1;

const isLint = (w: unknown): w is Lint => !!w && typeof w === 'object' && !Array.isArray(w);
/** One warning about one item (and the item it collides with): its measured numbers differ from frame to frame. */
const lintKey = (w: Lint) => JSON.stringify([w.code, w.itemId, w.textId ?? null, w.pathId ?? null, w.itemId === undefined ? w.message : null]);

/** The warnings in `later` that `said` does not already make about the same item. */
export function newLintOnly(said: unknown, later: unknown): unknown[] {
  if (!Array.isArray(later)) return [];
  const keys = new Set((Array.isArray(said) ? said : []).filter(isLint).map(lintKey));
  return later.flatMap((w) => {
    if (!isLint(w)) return [w];
    if (!Array.isArray(w.items) || typeof w.more !== 'number') return keys.has(lintKey(w)) ? [] : [w];
    // An entry that already stands for several items (compactLint): the ones not said yet.
    const items = w.items.filter((i) => !keys.has(lintKey({ code: w.code, ...(isLint(i) ? i : { itemId: i }) })));
    return items.length ? [{ ...w, more: items.length, items }] : [];
  });
}

/**
 * An export's layout warnings, in place: one in full of each kind, and not again in `fidelity`. A scene with sixty labels
 * made this list longer than the rest of the reply, and long enough for the reply's data to be dropped for its size.
 */
export function compactExportLint(exportResult: unknown): void {
  if (!isLint(exportResult)) return;
  const lint = Array.isArray(exportResult.lintWarnings) ? exportResult.lintWarnings : [];
  const fidelity = isLint(exportResult.fidelity) ? exportResult.fidelity : null;
  if (fidelity && Array.isArray(fidelity.warnings)) {
    const said = new Set(messagesOf(lint));
    fidelity.warnings = fidelity.warnings.filter((w) => !isLint(w) || typeof w.message !== 'string' || !said.has(w.message));
  }
  if (lint.length) exportResult.lintWarnings = compactLint(lint);
}

/** One full entry of each code, then one entry with the other items: the colour suggested, the sides cut, or the text or path covered. */
export function compactLint(list: unknown[]): unknown[] {
  const byCode = new Map<string, Lint[]>();
  const out: unknown[] = [];
  for (const w of list) {
    if (!isLint(w) || typeof w.code !== 'string') { out.push(w); continue; }
    const same = byCode.get(w.code) ?? [];
    same.push(w);
    byCode.set(w.code, same);
    // A second and last one costs no more in full than in a summary.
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
        const extra = Object.fromEntries((['suggestedColor', 'textId', 'pathId', 'sides'] as const).filter((k) => w[k] !== undefined).map((k) => [k, w[k]]));
        return Object.keys(extra).length ? { itemId: w.itemId, ...extra } : (w.itemId ?? w.message);
      }),
    });
  }
  return out;
}

const messagesOf = (list: unknown): string[] => (Array.isArray(list) ? list : []).map((w) => (isLint(w) ? w.message : w)).filter((m): m is string => typeof m === 'string');
const plain = (m: string) => m.replace(/\bitem_\d+\b/g, 'item_*').replace(/ \(\+\d+ similar\)$/, '');

const ADVICE = new Set(['property_gaps', 'keyframe_first_easing_unused', 'keyframe_last_easing_unused']);
/** Each kind of keyframe advice once, with how many more items it applies to. */
function foldAdvice(list: unknown[]): unknown[] {
  const out: unknown[] = [];
  const at = new Map<string, number>();
  for (const w of list) {
    const code = isLint(w) && typeof w.code === 'string' && ADVICE.has(w.code) ? w.code : null;
    if (code === null || !isLint(w)) { out.push(w); continue; }
    const first = at.get(code);
    if (first === undefined) { at.set(code, out.length); out.push(w); continue; }
    const head = out[first] as Lint;
    const also = (isLint(head.alsoOn) ? head.alsoOn : { count: 0, sampleItemIds: [] }) as { count: number; sampleItemIds: unknown[] };
    const ids = Array.isArray(w.sampleItemIds) ? w.sampleItemIds : w.itemId !== undefined ? [w.itemId] : [];
    out[first] = { ...head, alsoOn: { count: also.count + Number(w.count ?? w.repeatCount ?? 1), sampleItemIds: [...also.sampleItemIds, ...ids].slice(0, 8) } };
  }
  return out;
}

/**
 * What a batch reply says more than once, in place. True when something was shortened.
 * - A filter that landed is a receipt with a random id: more than two become a count per type.
 * - Keyframe advice of one code differs only in the properties or easing it names: the first is given in full.
 * - An export's video warning is there as a sentence and as an object: the object is kept.
 * - The engine's warnings come as sentences, as objects and as receipts: the objects are kept.
 */
export function compactRepeats(reply: Lint): boolean {
  const result = isLint(reply.result) ? reply.result : reply;
  const before = JSON.stringify(reply).length;
  if (Array.isArray(result.results)) {
    const landed = (r: unknown): string | null => {
      const v = isLint(r) && r.success === true && isLint(r.result) ? r.result : null;
      return v && v.success === true && typeof v.filterType === 'string' && Object.keys(v).every((k) => ['success', 'filterId', 'filterType', 'target'].includes(k)) ? v.filterType : null;
    };
    const filters = result.results.map(landed).filter((t): t is string => t !== null);
    if (filters.length > 2) {
      result.results = result.results.filter((r) => landed(r) === null);
      result.resultsOmitted = (typeof result.resultsOmitted === 'number' ? result.resultsOmitted : 0) + filters.length;
      result.filtersApplied = filters.reduce<Record<string, number>>((n, t) => ({ ...n, [t]: (n[t] ?? 0) + 1 }), {});
    }
  }
  const governor = isLint(reply.governor) ? reply.governor : null;
  if (governor && Array.isArray(governor.engineWarnings)) {
    const said = new Set(messagesOf(governor.engineWarnings).map(plain));
    if (Array.isArray(governor.warnings)) {
      governor.warnings = governor.warnings.filter((w) => typeof w !== 'string' || !said.has(plain(w)));
      if (!(governor.warnings as unknown[]).length) delete governor.warnings;
    }
    const receipts = isLint(reply.receipts) ? reply.receipts : null;
    if (receipts && Array.isArray(receipts.notes)) {
      receipts.notes = receipts.notes.filter((n) => {
        const only = isLint(n) && Object.keys(n).every((k) => ['door', 'target', 'warnings', 'repeatCount', 'sampleTargets'].includes(k));
        const lines = only ? messagesOf(n.warnings) : [];
        return !lines.length || !lines.every((m) => said.has(plain(m)));
      });
      if (!(receipts.notes as unknown[]).length) delete reply.receipts;
    }
  }
  if (Array.isArray(result.warnings)) result.warnings = foldAdvice(result.warnings);
  if (governor && Array.isArray(governor.engineWarnings)) {
    // Keyframe advice this reply already gives is not given a second time in the engine's words.
    const given = new Set((Array.isArray(result.warnings) ? result.warnings : []).filter(isLint).map((w) => w.code).filter((c) => ADVICE.has(String(c))));
    governor.engineWarnings = foldAdvice(governor.engineWarnings.filter((w) => !isLint(w) || !given.has(w.code)));
    if (!(governor.engineWarnings as unknown[]).length) delete governor.engineWarnings;
  }
  const video = isLint(result.export) && isLint(result.export.video) ? result.export.video : null;
  if (video && typeof video.warning === 'string' && messagesOf(video.warnings).includes(video.warning)) delete video.warning;
  return JSON.stringify(reply).length < before;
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

/** One entry per reason, with every place it applies to: thirty tweens with one wrong key are one thing to fix. */
export function groupProblems(errors: ReadonlyArray<{ path: string; message: string }>): Array<{ path: string; reason: string; alsoAt?: string[] }> {
  const byReason = new Map<string, string[]>();
  for (const e of errors) byReason.set(e.message, [...(byReason.get(e.message) ?? []), e.path]);
  return [...byReason].map(([reason, [path, ...alsoAt]]) => ({ path: path!, reason, ...(alsoAt.length ? { alsoAt } : {}) }));
}
