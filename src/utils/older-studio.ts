/**
 * WHAT TO SAY WHEN THE STUDIO PAGE IS OLDER THAN THE TOOL (review of #97, finding 5).
 *
 * This server bundles no editor: it drives a studio page (the hosted one by default, or a local copy), and a tool can
 * be newer than that page. A tool that needs an editor method the page lacks refuses with
 * "app.X unavailable — update FxTool", which names nothing a person can act on. The refusal now keeps that sentence
 * and adds the build the page says it is (`app.buildId`, the value the stale-build guard and
 * `pinepaper_query_capabilities { action: 'studio' }` read), and what to do: reload the page to get the live build.
 * No network call is made; the build is read from the page.
 *
 * Used by every action of pinepaper_equation, create_item's equation, and the font actions that call a newer editor
 * method.
 */

/** The code a refusal carries, so a caller can tell "the studio is too old" from any other failure. */
export const STUDIO_TOO_OLD_CODE = 'STUDIO_TOO_OLD';

/** What a person can do, given the page's build (null when the page does not say). */
export function olderStudioAdvice(missing: string, buildId: string | null): string {
  const which = buildId ? `This studio page is on build ${buildId}, which is` : 'This studio page does not say which build it is; it is';
  return `${which} older than this tool and has no ${missing}. `
    + 'Reloading the studio page loads the live build: call pinepaper_refresh_page (it empties the canvas), then try again. '
    + 'If it is still missing after the reload, the live studio has not been updated yet, or the studio is a local copy '
    + '(PINEPAPER_STUDIO_DIR or the desktop app) that needs updating.';
}

/**
 * A JS EXPRESSION, run in the studio page, that evaluates to the refusal: `{ success: false, error, code, missing,
 * studioBuild }`. `sentence` is the existing first sentence ("app.createEquation unavailable — update FxTool"), kept
 * word for word; `missing` names what is absent. Emit it as `return ${olderStudioRefusalJs(...)};` inside an emitter's
 * function, or as an assignment.
 */
export function olderStudioRefusalJs(sentence: string, missing: string, extra: Record<string, unknown> = {}): string {
  // Both wordings are made here, so the page only puts the build in: the text lives in one place.
  const mark = '\u0001';
  const head = sentence + (/[.!?]$/.test(sentence) ? ' ' : '. ');
  const known = (head + olderStudioAdvice(missing, mark)).split(mark);
  const unknown = head + olderStudioAdvice(missing, null);
  return `(function () {
    var __b = null;
    try { var __a = typeof app !== 'undefined' ? app : null; if (__a && __a.buildId) __b = String(__a.buildId); } catch (e) { __b = null; }
    return Object.assign(${JSON.stringify(extra)}, { success: false, error: __b ? ${JSON.stringify(known)}.join(__b) : ${JSON.stringify(unknown)}, code: ${JSON.stringify(STUDIO_TOO_OLD_CODE)}, missing: ${JSON.stringify(missing)}, studioBuild: __b });
  })()`;
}
