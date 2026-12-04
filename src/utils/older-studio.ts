/**
 * WHAT TO SAY WHEN THE STUDIO PAGE IS OLDER THAN THE TOOL (review of #97, finding 5).
 *
 * This server bundles no editor: it drives a studio page (the hosted one by default, or a local copy), and a tool can
 * be newer than that page. A tool that needs an editor method the page lacks refuses with
 * "app.X unavailable — update FxTool", which names nothing a person can act on. The refusal now keeps that sentence
 * and adds the build the page says it is (`app.buildId`, the value the stale-build guard and
 * `pinepaper_query_capabilities { action: 'studio' }` read), and what to do: load the live build, by the same call the
 * stale-build messages name (pinepaper_clear_canvas, which uses the studio's own reload onto a new build), or a plain
 * pinepaper_refresh_page when that does not change the build. No network call is made; the build is read from the page.
 *
 * The refusal also carries `refusal`, the short first sentence, so a batch can say it per op and the rest of `error`
 * (the advice) once.
 *
 * Used by every action of pinepaper_equation, create_item's equation, and the font actions that call a newer editor
 * method.
 */

/** The code a refusal carries, so a caller can tell "the studio is too old" from any other failure. */
export const STUDIO_TOO_OLD_CODE = 'STUDIO_TOO_OLD';

/** The longest build name the refusal repeats: the page sets it, and it reaches the model. */
const BUILD_ID_MAX = 80;

/** What a person can do, given the page's build (null when the page does not say). */
export function olderStudioAdvice(missing: string, buildId: string | null): string {
  const which = buildId ? `This studio page is on build ${buildId}, which is` : 'This studio page does not say which build it is; it is';
  return `${which} older than this tool and has no ${missing}. `
    + 'To load the live build, call pinepaper_clear_canvas (or start a new job with pinepaper_agent_start_job), which '
    + 'reloads a page that is behind the live build onto it, as the other build messages say; if the build does not '
    + 'change, pinepaper_refresh_page reloads the page outright. Both empty the canvas. Then try again. '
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
  // The build is page-controlled text that reaches the model: printable characters only, at most 80 of them.
  return `(function () {
    var __b = null;
    try {
      var __a = typeof app !== 'undefined' ? app : null;
      if (__a && __a.buildId) {
        __b = String(__a.buildId).replace(/[\u0000-\u001f\u007f-\u009f]+/g, ' ').trim();
        if (__b.length > ${BUILD_ID_MAX}) __b = __b.slice(0, ${BUILD_ID_MAX - 1}) + '\u2026';
        if (!__b) __b = null;
      }
    } catch (e) { __b = null; }
    return Object.assign(${JSON.stringify(extra)}, { success: false, error: __b ? ${JSON.stringify(known)}.join(__b) : ${JSON.stringify(unknown)}, code: ${JSON.stringify(STUDIO_TOO_OLD_CODE)}, missing: ${JSON.stringify(missing)}, studioBuild: __b, refusal: ${JSON.stringify(head.trim())} });
  })()`;
}
