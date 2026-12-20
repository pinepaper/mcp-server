/**
 * Pure, zero-browser-cost geometry advisory checks for batch scenes.
 *
 * Flags opaque filled non-text shapes drawn strictly above a text item whose
 * static position or keyframed path intersects the text's inner core box.
 */

export interface GeometryLintWarning {
  code: 'FOREGROUND_OVER_TEXT' | 'PATH_OCCLUDED';
  severity: 'warning';
  itemId: string;
  textId?: string;
  pathId?: string;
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

interface ShapeSegment {
  t0: number;
  t1: number;
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

interface ShapeItem {
  id: string;
  itemType: string;
  zIndex: number;
  order: number;
  rx: number;
  ry: number;
  samples: ShapeSample[];
  segments: ShapeSegment[];
}

/**
 * Exact Liang-Barsky slab intersection test between a linear segment and an axis-aligned box.
 * Returns the earliest entry parameter u in [0, 1], or null if disjoint.
 */
function segmentIntersectsAABB(
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  minX: number,
  maxX: number,
  minY: number,
  maxY: number,
): number | null {
  const dx = x1 - x0;
  const dy = y1 - y0;
  let tMin = 0;
  let tMax = 1;
  const eps = 1e-6;

  if (Math.abs(dx) < eps) {
    if (x0 <= minX || x0 >= maxX) return null;
  } else {
    let tx1 = (minX - x0) / dx;
    let tx2 = (maxX - x0) / dx;
    if (tx1 > tx2) {
      const tmp = tx1;
      tx1 = tx2;
      tx2 = tmp;
    }
    if (tx1 > tMin) tMin = tx1;
    if (tx2 < tMax) tMax = tx2;
    if (tMin >= tMax - eps) return null;
  }

  if (Math.abs(dy) < eps) {
    if (y0 <= minY || y0 >= maxY) return null;
  } else {
    let ty1 = (minY - y0) / dy;
    let ty2 = (maxY - y0) / dy;
    if (ty1 > ty2) {
      const tmp = ty1;
      ty1 = ty2;
      ty2 = tmp;
    }
    if (ty1 > tMin) tMin = ty1;
    if (ty2 < tMax) tMax = ty2;
    if (tMin >= tMax - eps) return null;
  }

  if (tMin > 1 || tMax < 0 || tMin >= tMax - eps) return null;
  return Math.max(0, Math.min(1, tMin));
}

interface PathItem {
  id: string;
  zIndex: number;
  order: number;
  points: Array<{ x: number; y: number }>;
}

function hasVisibleStroke(props: Op, op: Op): boolean {
  const raw = props.strokeColor ?? op.strokeColor;
  if (raw === undefined || raw === null) return false;
  if (typeof raw === 'string') {
    const low = raw.trim().toLowerCase();
    if (!low || low === 'none' || low === 'transparent' || low === 'rgba(0,0,0,0)') return false;
    if (/^rgba\([^)]*,\s*0(?:\.0+)?\s*\)$/.test(low)) return false;
  }
  const sw = numOrUndef(props.strokeWidth ?? op.strokeWidth) ?? 2;
  return sw >= 2;
}

function parsePathSamples(props: Op, op: Op): Array<{ x: number; y: number }> {
  const rawSegs = props.segments ?? op.segments;
  const pts: Array<{ x: number; y: number }> = [];
  if (Array.isArray(rawSegs)) {
    for (const seg of rawSegs) {
      if (Array.isArray(seg) && seg.length >= 2) {
        const x = numOrUndef(seg[0]);
        const y = numOrUndef(seg[1]);
        if (x !== undefined && y !== undefined) pts.push({ x, y });
      } else if (isObj(seg)) {
        const p = isObj(seg.point) ? seg.point : seg;
        const x = numOrUndef(p.x);
        const y = numOrUndef(p.y);
        if (x !== undefined && y !== undefined) pts.push({ x, y });
      }
    }
  } else {
    const pd = props.pathData ?? op.pathData;
    if (typeof pd === 'string' && pd.trim()) {
      const tokens = pd.match(/[MLCSQTHVZmlcsqthvz]|-?\d*\.?\d+(?:e[-+]?\d+)?/g) ?? [];
      let cmd = '';
      let i = 0;
      let cx = 0;
      let cy = 0;
      const readNum = (): number | undefined => {
        const tok = tokens[i++];
        if (tok === undefined) return undefined;
        const n = Number(tok);
        return Number.isFinite(n) ? n : undefined;
      };
      while (i < tokens.length) {
        if (/^[A-Za-z]$/.test(tokens[i]!)) cmd = tokens[i++]!;
        if (cmd === 'M' || cmd === 'L' || cmd === 'T') {
          const x = readNum();
          const y = readNum();
          if (x === undefined || y === undefined) break;
          pts.push({ x, y });
          cx = x; cy = y;
          if (cmd === 'M') cmd = 'L';
        } else if (cmd === 'H') {
          const x = readNum();
          if (x === undefined) break;
          pts.push({ x, y: cy });
          cx = x;
        } else if (cmd === 'V') {
          const y = readNum();
          if (y === undefined) break;
          pts.push({ x: cx, y });
          cy = y;
        } else if (cmd === 'C') {
          const x1 = readNum(), y1 = readNum(), x2 = readNum(), y2 = readNum(), x = readNum(), y = readNum();
          if ([x1, y1, x2, y2, x, y].some((n) => n === undefined)) break;
          pts.push({ x: (cx + 3 * x1! + 3 * x2! + x!) / 8, y: (cy + 3 * y1! + 3 * y2! + y!) / 8 });
          pts.push({ x: x!, y: y! });
          cx = x!; cy = y!;
        } else if (cmd === 'S' || cmd === 'Q') {
          const x1 = readNum(), y1 = readNum(), x = readNum(), y = readNum();
          if ([x1, y1, x, y].some((n) => n === undefined)) break;
          pts.push({ x: (cx + 2 * x1! + x!) / 4, y: (cy + 2 * y1! + y!) / 4 });
          pts.push({ x: x!, y: y! });
          cx = x!; cy = y!;
        } else if (cmd === 'Z' || cmd === 'z') {
          break;
        } else {
          i++;
        }
      }
    }
  }
  if (pts.length < 3) return [];
  const dense: Array<{ x: number; y: number }> = [];
  for (let i = 0; i < pts.length; i++) {
    const cur = pts[i]!;
    if (i > 0) {
      const prev = pts[i - 1]!;
      for (let s = 1; s < 5; s++) {
        const t = s / 5;
        dense.push({ x: prev.x + (cur.x - prev.x) * t, y: prev.y + (cur.y - prev.y) * t });
      }
    }
    dense.push(cur);
  }
  return dense;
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
    const paths = new Map<string, PathItem>();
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

        if (itemType === 'path') {
          const closed = props.closed ?? op.closed;
          const opVal = numOrUndef(props.opacity ?? op.opacity);
          if (closed === true || (opVal !== undefined && opVal < 0.35) || !hasVisibleStroke(props, op)) continue;
          const pts = parsePathSamples(props, op);
          if (pts.length >= 3) {
            const zIndex = numOrUndef(props.zIndex ?? op.zIndex) ?? 0;
            paths.set(id, { id, zIndex, order: i, points: pts });
          }
          continue;
        }

        const xy = readXY(op, props);
        if (!xy) continue;
        const zIndex = numOrUndef(props.zIndex ?? op.zIndex) ?? 0;

        if (itemType === 'text') {
          const rawContent = String(props.content ?? props.text ?? op.content ?? op.text ?? '').trim();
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
          const item: ShapeItem = { id, itemType, zIndex, order: i, rx, ry, samples: [{ t: null, x: xy.x, y: xy.y }], segments: [] };
          shapes.set(id, item);
          shapeLastXY.set(id, { x: xy.x, y: xy.y });
          if (Array.isArray(op.keyframes)) {
            appendKeyframeSamples(item, op.keyframes, shapeLastXY.get(id)!);
          }
        }
      } else if (type === 'modify') {
        const rawTarget = typeof op.itemId === 'string' ? op.itemId : (typeof op.target === 'string' ? op.target : '');
        const resolved = aliases.get(rawTarget) ?? rawTarget;
        const props = isObj(op.properties) ? op.properties : {};
        const xy = readXY(op, props);
        if (!xy) continue;
        const shape = shapes.get(resolved);
        if (shape) {
          shape.samples[0] = { t: null, x: xy.x, y: xy.y };
          shapeLastXY.set(resolved, { x: xy.x, y: xy.y });
        }
        const txt = texts.find((t) => t.id === resolved);
        if (txt) {
          txt.cx = xy.x;
          txt.cy = xy.y;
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

    if ((texts.length === 0 && paths.size === 0) || shapes.size === 0) return [];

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
        const minX = text.cx - (text.halfW + padX);
        const maxX = text.cx + (text.halfW + padX);
        const minY = text.cy - (text.halfH + padY);
        const maxY = text.cy + (text.halfH + padY);
        let hitTime: number | null | undefined;
        const pointHit = shape.samples.find(
          (s) => s.x > minX && s.x < maxX && s.y > minY && s.y < maxY,
        );
        if (pointHit) {
          hitTime = pointHit.t;
        } else {
          for (const seg of shape.segments) {
            const u = segmentIntersectsAABB(seg.x0, seg.y0, seg.x1, seg.y1, minX, maxX, minY, maxY);
            if (u !== null) {
              hitTime = seg.t0 + u * (seg.t1 - seg.t0);
              break;
            }
          }
        }
        if (hitTime === undefined) continue;
        seen.add(key);
        const at = hitTime !== null ? ` at t=${Math.round(hitTime * 100) / 100}s` : '';
        warnings.push({
          code: 'FOREGROUND_OVER_TEXT',
          severity: 'warning',
          itemId: shape.id,
          textId: text.id,
          time: hitTime,
          message: `"${shape.id}" is drawn above text "${text.label}" and overlaps it${at}; lower its zIndex or route it clear of the text.`,
        });
        if (warnings.length >= MAX_WARNINGS) return warnings;
      }
      if (shape.itemType === 'rectangle' && shape.rx >= 50 && shape.ry >= 30) {
        const base = shape.samples[0]!;
        for (const path of paths.values()) {
          const strictlyAbove = shape.zIndex > path.zIndex || (shape.zIndex === path.zIndex && shape.order > path.order);
          if (!strictlyAbove) continue;
          const key = `path|${shape.id}|${path.id}`;
          if (seen.has(key)) continue;
          let hits = 0;
          for (const pt of path.points) {
            if (Math.abs(pt.x - base.x) < shape.rx - 4 && Math.abs(pt.y - base.y) < shape.ry - 4) {
              hits += 1;
            }
          }
          if (hits >= 2) {
            seen.add(key);
            warnings.push({
              code: 'PATH_OCCLUDED',
              severity: 'warning',
              itemId: shape.id,
              pathId: path.id,
              time: null,
              message: `"${shape.id}" covers path "${path.id}" (${hits} points hidden behind it); route the path clear of the card or adjust zIndex.`,
            });
            if (warnings.length >= MAX_WARNINGS) return warnings;
          }
        }
      }
    }
    return warnings;
  } catch {
    return [];
  }
}

const OCCLUSION_CODES = new Set(['FOREGROUND_OVER_TEXT', 'TEXT_OCCLUDED', 'PATH_OCCLUDED']);

/**
 * Build a concise, factual notice summarizing occlusion warnings without forcing retry loops
 * when an overlap is intentional (e.g., cursor/highlight overlays).
 */
export function buildOcclusionNotice(warnings: ReadonlyArray<unknown>): string | undefined {
  const occ: Array<Record<string, unknown>> = [];
  for (const raw of warnings) {
    if (!isObj(raw)) continue;
    const code = typeof raw.code === 'string' ? raw.code : '';
    if (OCCLUSION_CODES.has(code)) occ.push(raw);
  }
  if (occ.length === 0) return undefined;
  const samples: string[] = [];
  for (const w of occ.slice(0, 4)) {
    const code = String(w.code);
    const id = typeof w.itemId === 'string' ? w.itemId : (Array.isArray(w.items) && typeof w.items[0] === 'string' ? w.items[0] : 'item');
    const target = typeof w.textId === 'string'
      ? `→${w.textId}`
      : (typeof w.pathId === 'string' ? `→${w.pathId}` : (typeof w.occludedBy === 'string' ? `←${w.occludedBy}` : ''));
    const t = typeof w.time === 'number' && Number.isFinite(w.time) ? `@${Math.round(w.time * 100) / 100}s` : '';
    samples.push(`${code} ${id}${target}${t}`);
  }
  return `${occ.length} occlusion overlap(s) detected (${samples.join('; ')}); if unintended, lower the overlapping shape/connector zIndex behind opaque containers or route clear of text.`;
}

function appendKeyframeSamples(shape: ShapeItem, kfs: unknown[], fallback: { x: number; y: number }): void {
  let prevX = fallback.x;
  let prevY = fallback.y;
  let prevT: number | null = null;
  let prevOpacity: number | undefined;
  for (const raw of kfs) {
    if (!isObj(raw)) continue;
    const t = numOrUndef(raw.time ?? raw.t) ?? null;
    const props = isObj(raw.properties) ? raw.properties : raw;
    const opVal = numOrUndef(props.opacity);
    const x = numOrUndef(props.x) ?? prevX;
    const y = numOrUndef(props.y) ?? prevY;
    const hidden = opVal !== undefined && opVal === 0;
    const prevHidden = prevOpacity !== undefined && prevOpacity === 0;
    if (prevT !== null && t !== null && (x !== prevX || y !== prevY) && !hidden && !prevHidden) {
      shape.segments.push({ t0: prevT, t1: t, x0: prevX, y0: prevY, x1: x, y1: y });
    }
    if (!hidden) {
      shape.samples.push({ t, x, y });
    }
    prevX = x;
    prevY = y;
    prevT = t;
    if (opVal !== undefined) prevOpacity = opVal;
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
  let prevOpacity: number | undefined;
  for (let i = 0; i < n; i++) {
    const t = numOrUndef(times[i]) ?? null;
    const x = numOrUndef(xs[i]) ?? prevX;
    const y = numOrUndef(ys[i]) ?? prevY;
    const opVal = numOrUndef(ops[i]);
    const hidden = opVal !== undefined && opVal === 0;
    const prevHidden = prevOpacity !== undefined && prevOpacity === 0;
    if (prevT !== null && t !== null && (x !== prevX || y !== prevY) && !hidden && !prevHidden) {
      shape.segments.push({ t0: prevT, t1: t, x0: prevX, y0: prevY, x1: x, y1: y });
    }
    if (!hidden) {
      shape.samples.push({ t, x, y });
    }
    prevX = x;
    prevY = y;
    prevT = t;
    if (opVal !== undefined) prevOpacity = opVal;
  }
}
