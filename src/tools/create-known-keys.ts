/**
 * Every `properties` key create_item can act on: what the engine's create()
 * and normalizeParams() read (generated — see shape-params.ts), plus the keys
 * generateCreateItemCode consumes itself before the engine sees them.
 *
 * One set, read by the create emitter (which reports the rest as ignored) and
 * by the batch typo preflight (which must not call a key it acts on a typo:
 * `ttl` on a line was "did you mean to?", issue #29 O8).
 */
import { ACCEPTED_CREATE_PARAMS, NORMALIZE_PARAM_READS } from './shape-params.js';

/**
 * Keys create applies itself, and reports as ignored when the value is not usable, so they stay out of CREATE_KNOWN_KEYS.
 * The typo preflight reads both: shadowOffsetY is close to shadowOffset and is not a misspelling of it.
 */
export const CREATE_APPLIED_KEYS: ReadonlySet<string> = new Set(['shadowOffsetX', 'shadowOffsetY']);

export const CREATE_KNOWN_KEYS: ReadonlySet<string> = new Set([
  ...ACCEPTED_CREATE_PARAMS,
  ...NORMALIZE_PARAM_READS,
  // withRadiusAxes, gradients / shadow / blend / opacity emitted here, and
  // setDynamicContent for text.
  'radiusX', 'radiusY', 'contentType', 'contentFormat', 'countdownTarget', 'countdownEndText',
  // Lifetimes, on ANY item: this generator applies them through app.setLifetime
  // (emitLifetime), whatever create() itself reads.
  'bornAt', 'ttl',
  // A solid fill's own alpha (FxTool 12 STROKEFILL); confirmed per call by
  // emitFillOpacityCheck, since an older studio ignores it.
  'fillOpacity',
  // Text wrap keys: applied through app.wrapText after create, on text only (textOnly reports them elsewhere).
  'maxWidth', 'wrapWidth', 'wordWrap', 'lineBreak', 'textWrap', 'tabSize',
]);
