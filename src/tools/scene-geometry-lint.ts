/**
 * Pure, zero-browser-cost geometry advisory checks for batch scenes.
 *
 * Flags opaque filled non-text shapes drawn strictly above a text item whose
 * static position or keyframed path intersects the text's inner core box.
 */

export interface GeometryLintWarning {
  code: 'FOREGROUND_OVER_TEXT';
  severity: 'warning';
  itemId: string;
  textId: string;
  time: number | null;
  message: string;
}

type Op = Record<string, unknown>;

const SOLID_SHAPES = new Set([
  'circle', 'rectangle', 'ellipse', 'star', 'triangle',
  'polygon', 'diamond', 'hexagon', 'heart',
]);

const MAX_WARNINGS = 5;

const isObj = (v: unknown): v is Record<string, unknown> =>
  !!v && typeof v === 'object' && !Array.isArray(v);

const numOrUndef = (v: unknown): number | undefined =>
  typeof v === 'number' && Number.isFinite(v) ? v : undefined;

function readXY(op: Op, props: Op): { x: number; y: number } | null {
  const pos = op.position ?? props.position;
  if (Array.isArray(pos) && pos.length >= 2) {
    const x = numOrUndef(pos[0]);
    const y = numOrUndef(pos[1]);
    if (x !== undefined && y !== undefined) return { x, y };
  } else if (isObj(pos)) {
    const x = numOrUndef(pos.x);
    const y = numOrUndef(pos.y);
    if (x !== undefined && y !== undefined) return { x, y };
  }
  const px = numOrUndef(props.x ?? op.x);
  const py = numOrUndef(props.y ?? op.y);
  if (px !== undefined && py !== undefined) return { x: px, y: py };
  return null;
}

function hasVisibleFill(props: Op, op: Op): boolean {
  const raw = props.fillColor ?? props.color ?? props.fill ?? op.fillColor ?? op.color ?? op.fill;
  if (raw === undefined || raw === null) return false;
  if (typeof raw === 'string') {
    const low = raw.trim().toLowerCase();
    if (!low || low === 'none' || low === 'transparent' || low === 'rgba(0,0,0,0)') return false;
    if (/^rgba\([^)]*,\s*0(?:\.0+)?\s*\)$/.test(low)) return false;
  }
  const fillOp = numOrUndef(props.fillOpacity ?? op.fillOpacity);
  if (fillOp !== undefined && fillOp < 0.35) return false;
  return true;
}

interface TextItem {
  id: string;
  label: string;
  cx: number;
  cy: number;
  halfW: number;
  halfH: number;
  zIndex: number;
  order: number;
}

interface ShapeSample {
  t: number | null;
  x: number;
  y: number;
}

interface ShapeItem {
  id: string;
  zIndex: number;
  order: number;
  rx: number;
  ry: number;
  samples: ShapeSample[];
}

function registerAliases(map: Map<string, string>, id: string, aliases: Array<unknown>): void {
  map.set(id, id);
  for (const a of aliases) {
    if (typeof a === 'string' && a.length > 0) map.set(a, id);
  }
}

export function lintForegroundOverText(
  operations: ReadonlyArray<Record<string, unknown>>,
): GeometryLintWarning[] {
  try {
    const texts: TextItem[] = [];
    const shapes = new Map<string, ShapeItem>();
    const aliases = new Map<string, string>();
    const shapeLastXY = new Map<string, { x: number; y: number }>();
    let createSeq = 0;

    for (let i = 0; i < operations.length; i++) {
      const op = operations[i];
      if (!isObj(op)) continue;
      const type = String(op.type ?? '');

      if (type === 'create') {
        const slot = `$${createSeq++}`;
        const itemType = String(op.itemType ?? '').toLowerCase();
        const props = isObj(op.properties) ? op.properties : {};
        const id = typeof props.name === 'string' && props.name
          ? props.name
          : (typeof op.name === 'string' && op.name
            ? op.name
            : (typeof props.id === 'string' && props.id
              ? props.id
              : (typeof op.id === 'string' && op.id ? op.id : slot)));
        registerAliases(aliases, id, [slot, `item_${createSeq}`, op.name, props.name, op.id, props.id]);

        const visible = props.visible ?? op.visible;
        if (visible === false) continue;

        const xy = readXY(op, props);
        if (!xy) continue;
        const zIndex = numOrUndef(props.zIndex ?? op.zIndex) ?? 0;

        if (itemType === 'text') {
          const rawContent = String(props.content ?? op.content ?? '').trim();
          if (!rawContent) continue;
          const fontSize = Math.max(8, numOrUndef(props.fontSize ?? op.fontSize) ?? 24);
          const w = Math.max(24, rawContent.length * fontSize * 0.52) * 0.85;
          const h = Math.max(14, fontSize * 0.9) * 0.85;
          const anchor = String(props.anchor ?? op.anchor ?? '').toLowerCase();
          const just = String(props.justification ?? props.textAlign ?? op.justification ?? op.textAlign ?? '').toLowerCase();
          let cx = xy.x;
          let cy = xy.y;
          if (anchor.includes('left') || (!anchor && just === 'left')) cx += w / 2;
          else if (anchor.includes('right') || (!anchor && just === 'right')) cx -= w / 2;
          if (anchor.includes('top')) cy += h / 2;
          else if (anchor.includes('bottom')) cy -= h / 2;
          texts.push({
            id,
            label: rawContent.length > 32 ? `${rawContent.slice(0, 29)}...` : rawContent,
            cx,
            cy,
            halfW: w / 2,
            halfH: h / 2,
            zIndex,
            order: i,
          });
        } else if (SOLID_SHAPES.has(itemType)) {
          const opVal = numOrUndef(props.opacity ?? op.opacity);
          if (opVal !== undefined && opVal < 0.35) continue;
          if (!hasVisibleFill(props, op)) continue;
          const radius = numOrUndef(props.radius ?? op.radius);
          const width = numOrUndef(props.width ?? op.width);
          const height = numOrUndef(props.height ?? op.height);
          const rx = radius !== undefined ? Math.abs(radius) : (width !== undefined ? Math.abs(width) / 2 : 12);
          const ry = radius !== undefined ? Math.abs(radius) : (height !== undefined ? Math.abs(height) / 2 : rx);
          // Skip full-frame backdrop/scrim overlays.
          if (rx * 2 >= 900 && ry * 2 >= 500) continue;
          const item: ShapeItem = { id, zIndex, order: i, rx, ry, samples: [{ t: null, x: xy.x, y: xy.y }] };
          shapes.set(id, item);
          shapeLastXY.set(id, { x: xy.x, y: xy.y });
          if (Array.isArray(op.keyframes)) {
            appendKeyframeSamples(item, op.keyframes, shapeLastXY.get(id)!);
          }
        }
      } else if (type === 'keyframe_animate') {
        const rawTarget = typeof op.itemId === 'string' ? op.itemId : (typeof op.target === 'string' ? op.target : '');
        const resolved = aliases.get(rawTarget) ?? rawTarget;
        const shape = shapes.get(resolved);
        if (!shape) continue;
        const fallback = shapeLastXY.get(resolved) ?? { x: shape.samples[0]!.x, y: shape.samples[0]!.y };
        if (Array.isArray(op.keyframes)) {
          appendKeyframeSamples(shape, op.keyframes, fallback);
        } else if (isObj(op.keys)) {
          appendColumnarSamples(shape, op.keys, fallback);
        }
      }
    }

    if (texts.length === 0 || shapes.size === 0) return [];

    const warnings: GeometryLintWarning[] = [];
    const seen = new Set<string>();
    for (const shape of shapes.values()) {
      for (const text of texts) {
        const strictlyAbove = shape.zIndex > text.zIndex || (shape.zIndex === text.zIndex && shape.order > text.order);
        if (!strictlyAbove) continue;
        const key = `${shape.id}|${text.id}`;
        if (seen.has(key)) continue;
        const padX = Math.min(shape.rx, 24);
        const padY = Math.min(shape.ry, 18);
        const hit = shape.samples.find(
          (s) => Math.abs(s.x - text.cx) < text.halfW + padX && Math.abs(s.y - text.cy) < text.halfH + padY,
        );
        if (!hit) continue;
        seen.add(key);
        const at = hit.t !== null ? ` at t=${Math.round(hit.t * 100) / 100}s` : '';
        warnings.push({
          code: 'FOREGROUND_OVER_TEXT',
          severity: 'warning',
          itemId: shape.id,
          textId: text.id,
          time: hit.t,
          message: `"${shape.id}" is drawn above text "${text.label}" and overlaps it${at}; lower its zIndex or route it clear of the text.`,
        });
        if (warnings.length >= MAX_WARNINGS) return warnings;
      }
    }
    return warnings;
  } catch {
    return [];
  }
}

function appendKeyframeSamples(shape: ShapeItem, kfs: unknown[], fallback: { x: number; y: number }): void {
  let prevX = fallback.x;
  let prevY = fallback.y;
  let prevT: number | null = null;
  for (const raw of kfs) {
    if (!isObj(raw)) continue;
    const t = numOrUndef(raw.time ?? raw.t) ?? null;
    const props = isObj(raw.properties) ? raw.properties : raw;
    const opVal = numOrUndef(props.opacity);
    const x = numOrUndef(props.x) ?? prevX;
    const y = numOrUndef(props.y) ?? prevY;
    if (opVal !== undefined && opVal === 0) {
      prevX = x;
      prevY = y;
      prevT = t;
      continue;
    }
    if (prevT !== null && t !== null && (x !== prevX || y !== prevY)) {
      shape.samples.push({ t: (prevT + t) / 2, x: (prevX + x) / 2, y: (prevY + y) / 2 });
    }
    shape.samples.push({ t, x, y });
    prevX = x;
    prevY = y;
    prevT = t;
  }
}

function appendColumnarSamples(shape: ShapeItem, keys: Op, fallback: { x: number; y: number }): void {
  const times = Array.isArray(keys.time) ? keys.time : [];
  const xs = Array.isArray(keys.x) ? keys.x : [];
  const ys = Array.isArray(keys.y) ? keys.y : [];
  const ops = Array.isArray(keys.opacity) ? keys.opacity : [];
  const n = Math.max(times.length, xs.length, ys.length);
  if (n === 0) return;
  let prevX = fallback.x;
  let prevY = fallback.y;
  let prevT: number | null = null;
  for (let i = 0; i < n; i++) {
    const t = numOrUndef(times[i]) ?? null;
    const x = numOrUndef(xs[i]) ?? prevX;
    const y = numOrUndef(ys[i]) ?? prevY;
    const opVal = numOrUndef(ops[i]);
    if (opVal !== undefined && opVal === 0) {
      prevX = x;
      prevY = y;
      prevT = t;
      continue;
    }
    if (prevT !== null && t !== null && (x !== prevX || y !== prevY)) {
      shape.samples.push({ t: (prevT + t) / 2, x: (prevX + x) / 2, y: (prevY + y) / 2 });
    }
    shape.samples.push({ t, x, y });
    prevX = x;
    prevY = y;
    prevT = t;
  }
}
