/**
 * Camera tool handlers.
 *
 * Two tools (down from seven, per the v1.5.4 critical-review consolidation):
 *
 *   pinepaper_camera_animate  — heavy: keyframes, easings, 3D pitch/yaw,
 *                                curved paths, polymorphic focus. Justifies
 *                                its own tool slot.
 *
 *   pinepaper_camera          — light: zoom / pan / move_to / reset / stop /
 *                                state. One action-dispatched tool, replacing
 *                                six thin wrappers that did barely more than
 *                                interpolate args into a single browser call.
 */

import type { CallToolResult } from '../../mcp/index.js';
import { errorResult, executeOrGenerate, type HandlerOptions } from '../handlers.js';
import { ErrorCodes } from '../../types/schemas.js';
import { cameraFocusJs, missingEasingsJs } from '../../types/code-generator.js';
import { jsLiteral } from '../../utils/js-literal.js';

export type CameraHandler = (
  args: Record<string, unknown>,
  options: HandlerOptions,
) => Promise<CallToolResult>;

const PAN_METHOD_MAP = {
  left: 'panLeft',
  right: 'panRight',
  up: 'panUp',
  down: 'panDown',
} as const;

/** The arguments these actions write into page code as numbers. A string here would be written as code, so each is checked first. */
const CAMERA_NUMBERS = ['duration', 'level', 'amount', 'x', 'y', 'zoom'] as const;

async function dispatchCameraAction(args: Record<string, unknown>, options: HandlerOptions): Promise<CallToolResult> {
  const action = args.action as string;
  for (const key of CAMERA_NUMBERS) {
    const v = args[key];
    if (v !== undefined && v !== null && (typeof v !== 'number' || !Number.isFinite(v))) {
      return errorResult(ErrorCodes.INVALID_INPUT, `camera ${key} must be a finite number; got ${JSON.stringify(v) ?? String(v)}.`);
    }
  }
  const duration = (args.duration as number) ?? 0.5;

  switch (action) {
    case 'zoom': {
      const direction = args.direction as 'in' | 'out';
      if (direction !== 'in' && direction !== 'out') {
        return errorResult(ErrorCodes.INVALID_INPUT, 'camera zoom requires direction: "in" | "out"');
      }
      const level = (args.level as number) ?? (direction === 'in' ? 2 : 0.5);
      const method = direction === 'in' ? 'zoomIn' : 'zoomOut';
      const code = `(function() { return app.camera && app.camera.${method} ? app.camera.${method}(${level}, ${duration}) : null; })();`;
      return executeOrGenerate(code, `Camera zoom ${direction} to ${level}x`, options, 'pinepaper_camera');
    }

    case 'pan': {
      const direction = args.direction as 'left' | 'right' | 'up' | 'down' | undefined;
      const amount = (args.amount as number) ?? 100;
      const x = args.x as number | undefined;
      const y = args.y as number | undefined;

      if (x !== undefined && y !== undefined) {
        const code = `(function() { return app.camera && app.camera.panTo ? app.camera.panTo(${x}, ${y}, ${duration}) : null; })();`;
        return executeOrGenerate(code, `Camera pan to (${x}, ${y})`, options, 'pinepaper_camera');
      }
      if (direction && direction in PAN_METHOD_MAP) {
        const method = PAN_METHOD_MAP[direction];
        const code = `(function() { return app.camera && app.camera.${method} ? app.camera.${method}(${amount}, ${duration}) : null; })();`;
        return executeOrGenerate(code, `Camera pan ${direction} by ${amount}px`, options, 'pinepaper_camera');
      }
      return errorResult(ErrorCodes.INVALID_INPUT, 'camera pan requires either direction (left|right|up|down) or {x, y} coordinates');
    }

    case 'move_to': {
      const x = args.x as number;
      const y = args.y as number;
      const zoom = args.zoom as number;
      if (typeof x !== 'number' || typeof y !== 'number' || typeof zoom !== 'number') {
        return errorResult(ErrorCodes.INVALID_INPUT, 'camera move_to requires {x, y, zoom}');
      }
      const code = `(function() { return app.camera && app.camera.moveTo ? app.camera.moveTo(${x}, ${y}, ${zoom}, ${duration}) : null; })();`;
      return executeOrGenerate(code, `Camera move to (${x}, ${y}) at ${zoom}x zoom`, options, 'pinepaper_camera');
    }

    case 'reset': {
      const code = `(function() { return app.camera && app.camera.reset ? app.camera.reset(${duration}) : null; })();`;
      return executeOrGenerate(code, 'Reset camera to default state', options, 'pinepaper_camera');
    }

    case 'stop': {
      const code = `(function() { return app.camera && app.camera.stop ? app.camera.stop() : null; })();`;
      return executeOrGenerate(code, 'Stop camera animation', options, 'pinepaper_camera');
    }

    case 'state': {
      const code = `(function() { return app.camera && app.camera.getState ? app.camera.getState() : { zoom: 1, center: [400, 300], isAnimating: false }; })();`;
      return executeOrGenerate(code, 'Get current camera state', options, 'pinepaper_camera');
    }

    case 'fit_view': {
      // FxTool exposes app.fitView() as the canonical zoom-to-fit (added in
      // commit f97fc60 so mobile gestures and this tool both work).
      const code = `(function() { return app.fitView ? app.fitView() : null; })();`;
      return executeOrGenerate(code, 'Fit content to view', options, 'pinepaper_camera');
    }

    default:
      return errorResult(
        ErrorCodes.INVALID_INPUT,
        `Unknown camera action "${action}". Valid: zoom, pan, move_to, reset, stop, state, fit_view. For keyframe walkthroughs use pinepaper_camera_animate.`,
      );
  }
}

export const cameraHandlers: Record<string, CameraHandler> = {
  pinepaper_camera_animate: async (args, options) => {
    const keyframes = args.keyframes as Array<{
      time: number;
      zoom?: number;
      center?: [number, number];
      pitch?: number;
      yaw?: number;
      easing?: string;
    }>;
    // The handler takes its args unparsed, so a missing keyframes array
    // reached JSON.parse(JSON.stringify(undefined)) and came back as a raw
    // SyntaxError (external review, 1.6.15). Checked here and named.
    if (!Array.isArray(keyframes) || keyframes.length === 0) {
      return errorResult(
        ErrorCodes.INVALID_INPUT,
        'keyframes is required: a non-empty array of { time (seconds), zoom?, center?: [x, y], pitch?, yaw?, easing? }. '
        + 'For a single move without keyframes use pinepaper_camera (zoom / pan / move_to), or pinepaper_camera_director for a shot list.',
      );
    }
    const badKey = keyframes.findIndex((k) => !k || typeof k !== 'object' || typeof k.time !== 'number' || !Number.isFinite(k.time) || k.time < 0);
    if (badKey >= 0) {
      return errorResult(
        ErrorCodes.INVALID_INPUT,
        `keyframes[${badKey}] needs a numeric time (seconds, >= 0); got ${JSON.stringify(keyframes[badKey])}.`,
      );
    }
    // Optional (retest): omitted, the camera runs to its last keyframe. The
    // last key's time is passed rather than nothing, so every studio does the
    // same — a newer engine infers it, an older one clamped at 2 s.
    const lastKey = Array.isArray(keyframes) && keyframes.length ? Math.max(...keyframes.map((k) => Number(k.time) || 0)) : 0;
    const duration = typeof args.duration === 'number' && args.duration > 0 ? args.duration as number : (lastKey > 0 ? lastKey : 2);
    // These three are written into page code as they are, so each is checked to be what it claims (a string in a
    // number's place became part of the program).
    for (const k of ['delay', 'fov'] as const) {
      if (args[k] !== undefined && !(typeof args[k] === 'number' && Number.isFinite(args[k]))) {
        return errorResult(ErrorCodes.INVALID_INPUT, `${k} must be a finite number; got ${JSON.stringify(args[k])}.`);
      }
    }
    if (args.loop !== undefined && typeof args.loop !== 'boolean') {
      return errorResult(ErrorCodes.INVALID_INPUT, `loop must be true or false; got ${JSON.stringify(args.loop)}.`);
    }
    const loop = (args.loop as boolean) ?? false;
    const delay = (args.delay as number) ?? 0;
    const fov = (args.fov as number) ?? 60;

    const normEase = (e: unknown): unknown => {
      if (typeof e !== 'string') return e;
      const k = e.trim().toLowerCase().replace(/[()]/g, '').replace(/\s+/g, '');
      const map: Record<string, string> = {
        none: 'linear', 'power1.out': 'easeOut', 'power2.out': 'easeOut', 'power3.out': 'easeOutCubic',
        'power1.in': 'easeIn', 'power2.in': 'easeIn', 'power3.in': 'easeInCubic',
        'power1.inout': 'easeInOut', 'power2.inout': 'easeInOut', 'power3.inout': 'easeInOutCubic',
        'back.out': 'easeOutBack', 'bounce.out': 'easeOutBounce', 'elastic.out': 'elastic',
      };
      return map[k] ?? e;
    };
    const normKeyframes = keyframes.map((k) => {
      const ko = k as Record<string, unknown>;
      return ko.easing !== undefined ? { ...k, easing: normEase(ko.easing) as typeof k.easing } : k;
    });
    const keyframesStr = jsLiteral(normKeyframes);
    const relParams: Record<string, unknown> = { keyframes: JSON.parse(keyframesStr), duration, loop, delay, fov };
    const relParamsStr = jsLiteral(relParams);
    // pitch / yaw: FxTool f116b6ad renders them (a per-frame projection, into
    // MP4 / WebM / GIF and capture_frames) and exposes
    // relationRegistry.cameraTilt; production b3591f71 accepts them and draws
    // nothing (3.6). The note is decided IN THE STUDIO, from that feature
    // check, so it appears only where tilt would really be invisible.
    const tilted = (keyframes || []).some((k) => (typeof k.pitch === 'number' && k.pitch !== 0) || (typeof k.yaw === 'number' && k.yaw !== 0));
    // CAMERA EASING IS READ FROM THE KEY A MOVE LEAVES (easing on the key at 0 s shapes the zoom to the key at 2 s;
    // the same easing on the key at 2 s draws the linear ramp). Nothing leaves the last key,
    // so an easing there is said. A looping camera is left alone, as on a keyframe track read the same way.
    const byTime = [...keyframes].sort((a, b) => a.time - b.time);
    const lastEasing = byTime.length > 1 ? (byTime[byTime.length - 1] as { easing?: unknown }).easing : undefined;
    const lastEaseWarning = !loop && lastEasing !== undefined && lastEasing !== null && lastEasing !== 'linear'
      ? `easing ${JSON.stringify(lastEasing)} is on the last camera keyframe, where it has no effect: a camera keyframe's easing shapes the move LEAVING it, and nothing leaves the last one. Put it on the keyframe the move starts from.`
      : null;
    const code = `(function() {
${missingEasingsJs(normKeyframes)}
  const tiltRenders = !!(app.relationRegistry && typeof app.relationRegistry.cameraTilt === 'function');
  const focus = ${cameraFocusJs(keyframesStr)};
  if (focus.missing.length) return { success: false, error: 'the camera has nothing to look at: ' + focus.missing.join('; ') + '. pinepaper_get_items lists ids and names.' };
  const r = app.camera && app.camera.animate ? app.camera.animate(focus.keys, ${duration}, ${loop}, ${delay}, { fov: ${fov} }) : app.addRelation('camera', 'camera', 'camera_animates', Object.assign(${relParamsStr}, { keyframes: focus.keys }));
  return Object.assign({ success: r !== false, keyframes: ${keyframes.length}, tiltRenders: tiltRenders },
    ${lastEaseWarning ? `{ warnings: [${jsLiteral(lastEaseWarning)}] }` : '{}'},
    ${tilted} && !tiltRenders ? { note: 'pitch / yaw have NO visible effect on this studio. zoom and focus work. For a tilted object use a world3d scene, or a studio build that renders camera tilt.' } : {});
})();`;
    return executeOrGenerate(code, `Animates camera with ${keyframes.length} keyframes over ${duration}s`, options, 'pinepaper_camera_animate');
  },

  pinepaper_camera: dispatchCameraAction,
};
