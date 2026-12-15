/**
 * Lightweight, domain-agnostic, register-aware design-depth static audit for batch compositions.
 * Runs post-macro expansion in < 2 ms and emits up to 3 concise `craftHints`
 * only when clear structural quality defects are detected.
 */

import { parseColorRgb, srgbRelativeLuminance, wcagContrastRatio } from '../ontology/ontology-compiler.js';

interface TrackedCreate {
  id: string;
  name: string;
  itemType: string;
  cx: number;
  cy: number;
  w: number;
  h: number;
  tReveal: number;
  fillColor?: string;
  peakOpacity?: number;
  fontSize?: number;
  isFullBackdrop: boolean;
  hasExplicitPos?: boolean;
}

export interface SpatialCanvasInfo {
  width: number;
  height: number;
  aspect: string;
  safeRect: { x: number; y: number; width: number; height: number };
}

export interface SpatialSafeZoneViolation {
  id: string;
  side: 'left' | 'right' | 'top' | 'bottom' | 'reels_rail' | 'reels_caption';
  overflowPx: number;
}

export interface SpatialOverlapPair {
  a: string;
  b: string;
  overlapPx: { w: number; h: number };
  severity: 'text_overlap' | 'collision';
}

export interface SpatialJointGapRisk {
  id: string;
  nearest: string;
  gapPx: number;
}

export interface SpatialLayoutItem {
  id: string;
  type: string;
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface SpatialAuditResult {
  canvas: SpatialCanvasInfo;
  heroOccupancyPct: number;
  emptyCanvasFlag?: boolean;
  emptyPct?: number;
  staticRigItems?: string[];
  safeZoneViolations?: SpatialSafeZoneViolation[];
  overlapPairs?: SpatialOverlapPair[];
  jointGapRisks?: SpatialJointGapRisk[];
  layoutSummary?: SpatialLayoutItem[];
}

export interface SpatialBoxInput {
  id: string;
  name?: string;
  itemType: string;
  x: number;
  y: number;
  w: number;
  h: number;
  visible?: boolean;
  isBackdrop?: boolean;
}

export interface SpatialAuditOptions {
  groupLinks?: ReadonlyArray<ReadonlyArray<string>>;
  attachedPairs?: ReadonlyArray<readonly [string, string]>;
  movingIds?: ReadonlySet<string>;
}

const RIG_PART_RE = /(?:^|[^a-z0-9])(arm|sleeve|hand|forearm|elbow|shoulder|leg|thigh|shin|knee|foot|head|neck|beak|umbilical|cable|wheel|pedal|tail|wing|claw|brow|visor|mouth|eyelid|lid|lash)(?:$|[^a-z0-9]|\d)/i;
const STATIC_RIG_CHECK_RE = /(?:^|[^a-z0-9])(arm|sleeve|hand|forearm|elbow|shoulder|leg|thigh|shin|knee|foot|head|neck|beak|umbilical|cable|wheel|pedal|tail|wing|claw|brow|visor|mouth|eyelid|lid|torso|chassis|body|canopy|rocket|capsule)(?:$|[^a-z0-9]|\d)/i;
const RIG_EXCLUDE_RE = /(?:^|[-_])(fshad|shad|shadow|spot|floor|bg|star|halo|mhalo|moon|crater|mcr)(?:$|[-_\d])/i;
const BACKDROP_NAME_RE = /(?:^|[-_])(backdrop|bg|scrim|mhalo|star|spot|hfar|hnear)(?:$|[-_\d])/i;

function computeCanvasInfo(width: number, height: number): SpatialCanvasInfo {
  const cw = Math.max(100, Math.round(width));
  const ch = Math.max(100, Math.round(height));
  const ratio = cw / ch;
  let aspect = `${Math.round(ratio * 100) / 100}:1`;
  if (Math.abs(ratio - 16 / 9) < 0.03) aspect = '16:9';
  else if (Math.abs(ratio - 9 / 16) < 0.03) aspect = '9:16';
  else if (Math.abs(ratio - 1) < 0.03) aspect = '1:1';
  else if (Math.abs(ratio - 4 / 5) < 0.03) aspect = '4:5';
  else if (Math.abs(ratio - 4 / 3) < 0.03) aspect = '4:3';

  const isPortrait = ch > cw;
  const safeRect = isPortrait
    ? {
        x: 64,
        y: 120,
        width: Math.max(40, cw - 204),
        height: Math.max(40, ch - 400),
      }
    : {
        x: 48,
        y: 48,
        width: Math.max(40, cw - 96),
        height: Math.max(40, ch - 96),
      };
  return { width: cw, height: ch, aspect, safeRect };
}

function macroPrefix(name: string): string | null {
  const idx = name.indexOf('-');
  return idx > 0 ? name.slice(0, idx) : null;
}

export function computeSpatialAudit(
  canvasW: number,
  canvasH: number,
  boxes: ReadonlyArray<SpatialBoxInput>,
  options: SpatialAuditOptions = {},
): SpatialAuditResult {
  const canvas = computeCanvasInfo(canvasW, canvasH);
  const { safeRect } = canvas;
  const isPortrait = canvas.height > canvas.width;

  const fg = boxes.filter((b) => {
    if (!b || b.visible === false || b.isBackdrop) return false;
    if (b.itemType === 'shader' || b.itemType === 'field') return false;
    if (!Number.isFinite(b.x) || !Number.isFinite(b.y) || !Number.isFinite(b.w) || !Number.isFinite(b.h)) return false;
    if (b.w <= 0 || b.h <= 0) return false;
    if (b.w >= canvas.width * 0.9 && b.h >= canvas.height * 0.9) return false;
    return true;
  });

  // 1. Hero occupancy over a 24x24 grid inside safeRect
  const COLS = 24;
  const ROWS = 24;
  let coveredCells = 0;
  if (fg.length > 0 && safeRect.width > 0 && safeRect.height > 0) {
    const cwStep = safeRect.width / COLS;
    const chStep = safeRect.height / ROWS;
    for (let r = 0; r < ROWS; r++) {
      const py = safeRect.y + (r + 0.5) * chStep;
      for (let c = 0; c < COLS; c++) {
        const px = safeRect.x + (c + 0.5) * cwStep;
        for (let k = 0; k < fg.length; k++) {
          const b = fg[k]!;
          if (px >= b.x && px <= b.x + b.w && py >= b.y && py <= b.y + b.h) {
            coveredCells++;
            break;
          }
        }
      }
    }
  }
  const heroOccupancyPct = Math.round((coveredCells / (COLS * ROWS)) * 1000) / 10;

  // Build group + attachment adjacency sets for overlap/joint checks
  const groupBuckets: Array<Set<string>> = [];
  if (options.groupLinks) {
    for (const grp of options.groupLinks) {
      if (grp.length > 1) groupBuckets.push(new Set(grp));
    }
  }
  const sharesGroup = (a: SpatialBoxInput, b: SpatialBoxInput): boolean => {
    const keysA = [a.id, ...(a.name ? [a.name] : [])];
    const keysB = [b.id, ...(b.name ? [b.name] : [])];
    for (const s of groupBuckets) {
      if (keysA.some((k) => s.has(k)) && keysB.some((k) => s.has(k))) return true;
    }
    return false;
  };
  const attachedSet = new Set<string>();
  const attachedPairsSet = new Set<string>();
  if (options.attachedPairs) {
    for (const [src, tgt] of options.attachedPairs) {
      attachedSet.add(src);
      attachedSet.add(tgt);
      attachedPairsSet.add(`${src}\0${tgt}`);
      attachedPairsSet.add(`${tgt}\0${src}`);
    }
  }
  const hasAttachment = (a: SpatialBoxInput, b?: SpatialBoxInput): boolean => {
    const keysA = [a.id, ...(a.name ? [a.name] : [])];
    if (!b) return keysA.some((k) => attachedSet.has(k));
    const keysB = [b.id, ...(b.name ? [b.name] : [])];
    for (const ka of keysA) {
      for (const kb of keysB) {
        if (attachedPairsSet.has(`${ka}\0${kb}`)) return true;
      }
    }
    return false;
  };

  // 2. Safe-zone violations (max 8, omitted when empty)
  const srRight = safeRect.x + safeRect.width;
  const srBottom = safeRect.y + safeRect.height;
  const violations: SpatialSafeZoneViolation[] = [];
  for (const b of fg) {
    const label = (b.name || b.id).slice(0, 32);
    const leftOv = Math.round(safeRect.x - b.x);
    const rightOv = Math.round(b.x + b.w - srRight);
    const topOv = Math.round(safeRect.y - b.y);
    const botOv = Math.round(b.y + b.h - srBottom);
    const candidates: Array<{ side: SpatialSafeZoneViolation['side']; px: number }> = [
      { side: 'left', px: leftOv },
      { side: isPortrait ? 'reels_rail' : 'right', px: rightOv },
      { side: 'top', px: topOv },
      { side: isPortrait ? 'reels_caption' : 'bottom', px: botOv },
    ];
    candidates.sort((u, v) => v.px - u.px);
    if (candidates[0] && candidates[0].px >= 2) {
      violations.push({ id: label, side: candidates[0].side, overflowPx: candidates[0].px });
    }
  }
  violations.sort((a, b) => b.overflowPx - a.overflowPx);
  const safeZoneViolations = violations.slice(0, 8);

  // 3. Overlap pairs (max 6, omitted when empty)
  const overlaps: Array<SpatialOverlapPair & { _area: number }> = [];
  for (let i = 0; i < fg.length; i++) {
    const a = fg[i]!;
    if (a.itemType === 'line') continue;
    const aArea = Math.max(1, a.w * a.h);
    const aId = (a.name || a.id).slice(0, 32);
    for (let j = i + 1; j < fg.length; j++) {
      const b = fg[j]!;
      if (b.itemType === 'line') continue;
      const bId = (b.name || b.id).slice(0, 32);
      if (aId === bId && a.id === b.id) continue;
      const ow = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
      const oh = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
      if (ow <= 8 || oh <= 8) continue;
      const interArea = ow * oh;
      const smallerArea = Math.min(aArea, Math.max(1, b.w * b.h));
      const largerArea = Math.max(aArea, Math.max(1, b.w * b.h));
      const largerIsContainer = (aArea >= b.w * b.h ? a : b).itemType !== 'text';
      const eitherText = a.itemType === 'text' || b.itemType === 'text';
      const bothText = a.itemType === 'text' && b.itemType === 'text';

      if (!bothText && largerIsContainer && largerArea >= smallerArea * 1.35 && interArea >= smallerArea * 0.65) {
        continue;
      }
      if (!eitherText) {
        if (sharesGroup(a, b)) continue;
        const pA = macroPrefix(a.name || a.id);
        const pB = macroPrefix(b.name || b.id);
        if (pA && pA === pB) continue;
      }
      if (bothText || eitherText || interArea >= smallerArea * 0.2) {
        overlaps.push({
          a: aId,
          b: bId,
          overlapPx: { w: Math.round(ow), h: Math.round(oh) },
          severity: eitherText ? 'text_overlap' : 'collision',
          _area: interArea,
        });
      }
    }
  }
  overlaps.sort((u, v) => {
    if (u.severity !== v.severity) return u.severity === 'text_overlap' ? -1 : 1;
    return v._area - u._area;
  });
  const overlapPairs: SpatialOverlapPair[] = overlaps
    .slice(0, 6)
    .map(({ a, b, overlapPx, severity }) => ({ a, b, overlapPx, severity }));

  // 4. Joint gap risks (max 6, omitted when empty)
  const joints: SpatialJointGapRisk[] = [];
  const nonTextFg = fg.filter((b) => b.itemType !== 'text');
  for (const part of nonTextFg) {
    const label = part.name || part.id;
    if (!RIG_PART_RE.test(label)) continue;
    if (hasAttachment(part)) continue;
    let bestSibling: SpatialBoxInput | null = null;
    let bestGap = Infinity;
    for (const sib of nonTextFg) {
      if (sib.id === part.id) continue;
      if (sharesGroup(part, sib) || hasAttachment(part, sib)) {
        bestGap = 0;
        bestSibling = sib;
        break;
      }
      const dx = Math.max(0, sib.x - (part.x + part.w), part.x - (sib.x + sib.w));
      const dy = Math.max(0, sib.y - (part.y + part.h), part.y - (sib.y + sib.h));
      const g = Math.hypot(dx, dy);
      if (g < bestGap) {
        bestGap = g;
        bestSibling = sib;
      }
    }
    if (bestSibling && Number.isFinite(bestGap) && Math.round(bestGap) > 6) {
      joints.push({
        id: label.slice(0, 32),
        nearest: (bestSibling.name || bestSibling.id).slice(0, 32),
        gapPx: Math.round(bestGap),
      });
    }
  }
  joints.sort((u, v) => u.gapPx - v.gapPx);
  const jointGapRisks = joints.slice(0, 6);

  // 4b. Static rig items (character/rig parts with 0px motion when movingIds is supplied)
  const staticRigItems: string[] = [];
  if (options.movingIds) {
    const seenStatic = new Set<string>();
    for (const part of nonTextFg) {
      const label = part.name || part.id;
      if (RIG_EXCLUDE_RE.test(label) || !STATIC_RIG_CHECK_RE.test(label)) continue;
      if (options.movingIds.has(part.id) || (part.name && options.movingIds.has(part.name))) continue;
      const short = label.slice(0, 28);
      if (!seenStatic.has(short) && staticRigItems.length < 6) {
        seenStatic.add(short);
        staticRigItems.push(short);
      }
    }
  }

  // 5. Compact layoutSummary (max 14 prominent items, total spatial JSON <= 1,800 bytes)
  const sortedForSummary = [...fg].sort((u, v) => {
    const uText = u.itemType === 'text' ? 1 : 0;
    const vText = v.itemType === 'text' ? 1 : 0;
    if (uText !== vText) return vText - uText;
    return v.w * v.h - u.w * u.h;
  });
  const layoutSummary: SpatialLayoutItem[] = sortedForSummary.slice(0, 14).map((b) => ({
    id: (b.name || b.id).slice(0, 28),
    type: b.itemType,
    x: Math.round(b.x),
    y: Math.round(b.y),
    w: Math.round(b.w),
    h: Math.round(b.h),
  }));

  const emptyPct = Math.round((100 - heroOccupancyPct) * 10) / 10;
  const emptyCanvasFlag = isPortrait && heroOccupancyPct < 60;

  const out: SpatialAuditResult = {
    canvas,
    heroOccupancyPct,
    ...(emptyCanvasFlag ? { emptyCanvasFlag: true, emptyPct } : {}),
    ...(staticRigItems.length > 0 ? { staticRigItems } : {}),
    ...(safeZoneViolations.length > 0 ? { safeZoneViolations } : {}),
    ...(overlapPairs.length > 0 ? { overlapPairs } : {}),
    ...(jointGapRisks.length > 0 ? { jointGapRisks } : {}),
    ...(layoutSummary.length > 0 ? { layoutSummary } : {}),
  };

  while (out.layoutSummary && out.layoutSummary.length > 0 && Buffer.byteLength(JSON.stringify(out), 'utf8') > 1800) {
    out.layoutSummary.pop();
    if (out.layoutSummary.length === 0) delete out.layoutSummary;
  }
  while (out.staticRigItems && out.staticRigItems.length > 1 && Buffer.byteLength(JSON.stringify(out), 'utf8') > 1800) {
    out.staticRigItems.pop();
  }
  while (out.safeZoneViolations && out.safeZoneViolations.length > 1 && Buffer.byteLength(JSON.stringify(out), 'utf8') > 1800) {
    out.safeZoneViolations.pop();
  }
  while (out.overlapPairs && out.overlapPairs.length > 1 && Buffer.byteLength(JSON.stringify(out), 'utf8') > 1800) {
    out.overlapPairs.pop();
  }
  while (out.jointGapRisks && out.jointGapRisks.length > 1 && Buffer.byteLength(JSON.stringify(out), 'utf8') > 1800) {
    out.jointGapRisks.pop();
  }
  return out;
}

export interface BatchCriticSummary {
  occupancyPct: number;
  emptyCanvasFlag: boolean;
  staticRigItems?: string[];
  jointGapRisks?: SpatialJointGapRisk[];
  overlapPairs?: SpatialOverlapPair[];
  safeZoneViolations?: SpatialSafeZoneViolation[];
  assetsSummary?: Array<{ path: string; kind: string; width: number | null; height: number | null; aspect: string | null }>;
  fixHint?: string;
}

export function buildBatchCriticSummary(
  spatial: SpatialAuditResult | undefined,
  assetsSummary?: Array<{ path: string; kind: string; width: number | null; height: number | null; aspect: string | null }>,
): BatchCriticSummary {
  const s = spatial ?? computeSpatialAudit(1280, 720, []);
  const isPortrait = s.canvas.height > s.canvas.width;
  const emptyCanvasFlag = Boolean(s.emptyCanvasFlag || (isPortrait && s.heroOccupancyPct < 60) || s.heroOccupancyPct < 12);
  const hints: string[] = [];
  if (emptyCanvasFlag) {
    hints.push(
      isPortrait
        ? `9:16 fill is ${s.heroOccupancyPct}% (<60%); scale hero cards/media to fill 70-85% of safeRect.`
        : `Hero fill is ${s.heroOccupancyPct}%; scale foreground composition to balance the canvas.`,
    );
  }
  if (s.staticRigItems?.length) hints.push(`Animate static rig parts: ${s.staticRigItems.slice(0, 4).join(', ')}.`);
  if (s.jointGapRisks?.length) hints.push(`Connect gapped joints with group or attachTo: ${s.jointGapRisks.slice(0, 3).map((g) => `${g.id}->${g.nearest}`).join(', ')}.`);
  if (s.overlapPairs?.length) hints.push(`Resolve overlaps: ${s.overlapPairs.slice(0, 3).map((p) => `${p.a}/${p.b}`).join(', ')}.`);
  if (s.safeZoneViolations?.length) hints.push(`Move clipped items inside safeRect: ${s.safeZoneViolations.slice(0, 3).map((v) => v.id).join(', ')}.`);

  const out: BatchCriticSummary = {
    occupancyPct: s.heroOccupancyPct,
    emptyCanvasFlag,
    ...(s.staticRigItems?.length ? { staticRigItems: s.staticRigItems.slice(0, 6) } : {}),
    ...(s.jointGapRisks?.length ? { jointGapRisks: s.jointGapRisks.slice(0, 6) } : {}),
    ...(s.overlapPairs?.length ? { overlapPairs: s.overlapPairs.slice(0, 6) } : {}),
    ...(s.safeZoneViolations?.length ? { safeZoneViolations: s.safeZoneViolations.slice(0, 8) } : {}),
    ...(assetsSummary?.length ? { assetsSummary: assetsSummary.slice(0, 4) } : {}),
    ...(hints.length ? { fixHint: hints.slice(0, 2).join(' ') } : {}),
  };
  return out;
}

export interface CraftAuditSummary {
  hints: string[];
  isLightRegister: boolean;
  emptyShells: string[];
  emptyShellAtEarlyFrame: string[];
  contrastIssues: string[];
  hasPhase2Motion: boolean;
  maxAnimEnd: number;
  spatial?: SpatialAuditResult;
}

export function inspectBatchDesignDepth(
  ops: ReadonlyArray<Record<string, unknown>>,
  durationSec = 4,
): CraftAuditSummary {
  if (!Array.isArray(ops) || ops.length === 0) {
    return {
      hints: [],
      isLightRegister: false,
      emptyShells: [],
      emptyShellAtEarlyFrame: [],
      contrastIssues: [],
      hasPhase2Motion: false,
      maxAnimEnd: 0,
      spatial: computeSpatialAudit(1280, 720, []),
    };
  }

  let canvasW = 1280;
  let canvasH = 720;
  let bgColor: string | null = null;
  let explicitRegister: string | null = null;

  const CANVAS_PRESETS: Record<string, [number, number]> = {
    'instagram-post': [1080, 1080],
    'instagram-story': [1080, 1920],
    tiktok: [1080, 1920],
    'youtube-thumbnail': [1280, 720],
    'full-hd-1080p': [1920, 1080],
    'twitter-post': [1200, 675],
  };

  for (const op of ops) {
    if (!op || typeof op !== 'object') continue;
    if (op.type === 'set_canvas_size') {
      const preset = typeof op.preset === 'string' ? CANVAS_PRESETS[op.preset] : undefined;
      if (preset) {
        [canvasW, canvasH] = preset;
      } else {
        const w = Number(op.width);
        const h = Number(op.height);
        if (Number.isFinite(w) && w >= 100) canvasW = w;
        if (Number.isFinite(h) && h >= 100) canvasH = h;
      }
    } else if (op.type === 'set_background') {
      const props = (op.properties && typeof op.properties === 'object' ? op.properties : {}) as Record<string, unknown>;
      const bg = op.backgroundColor ?? op.color ?? props.backgroundColor ?? props.color;
      if (typeof bg === 'string' && bg.trim()) bgColor = bg.trim();
    } else if ((op.type === 'compose_graph' || op.type === 'component') && typeof op.register === 'string') {
      explicitRegister = op.register;
    }
  }

  const bgRgb = bgColor ? parseColorRgb(bgColor) : null;
  const bgLum = bgRgb ? srgbRelativeLuminance(bgRgb) : 0.08;
  const isLightRegister =
    explicitRegister === 'editorial_light' ||
    explicitRegister === 'minimal' ||
    (bgColor !== null && bgLum >= 0.45);

  let foregroundCreates = 0;
  let hasGradient = false;
  let hasShadow = false;
  let hasFilterOrBlendOrMask = false;
  let hasHairlineBorder = false;
  let hasContinuousMotion = false;
  let hasAnyReveal = false;
  let maxAnimEnd = 0;
  let maxFontSize = 0;
  let minFontSize = Infinity;
  let maxHeadlineHasBold = false;
  let allStartHidden = true;
  let earliestRevealSec = Infinity;
  const edgeRisks: string[] = [];
  const bodyFontSizes: number[] = [];

  const createdItems: TrackedCreate[] = [];
  const bySlot = new Map<string, TrackedCreate>();
  const byName = new Map<string, TrackedCreate>();
  const groupLinks: string[][] = [];
  const groupMembersByRef = new Map<string, string[]>();
  const attachedPairs: Array<[string, string]> = [];
  const movingRefs: unknown[] = [];
  const movingIds = new Set<string>();
  let slotCounter = 0;

  const isGrad = (v: unknown): boolean => {
    if (typeof v === 'string') return /\b(linear|radial)\(/i.test(v);
    return Boolean(v && typeof v === 'object' && 'stops' in (v as Record<string, unknown>));
  };

  const posOf = (op: Record<string, unknown>, merged?: Record<string, unknown>): { x: number; y: number } | null => {
    const p = op.position ?? merged?.position;
    if (Array.isArray(p) && p.length >= 2) {
      const x = Number(p[0]);
      const y = Number(p[1]);
      if (Number.isFinite(x) && Number.isFinite(y)) return { x, y };
    } else if (p && typeof p === 'object' && !Array.isArray(p)) {
      const x = Number((p as Record<string, unknown>).x);
      const y = Number((p as Record<string, unknown>).y);
      if (Number.isFinite(x) && Number.isFinite(y)) return { x, y };
    } else if (Number.isFinite(Number(op.x ?? merged?.x)) && Number.isFinite(Number(op.y ?? merged?.y))) {
      return { x: Number(op.x ?? merged?.x), y: Number(op.y ?? merged?.y) };
    }
    return null;
  };

  const resolveItem = (ref: unknown): TrackedCreate | undefined => {
    if (typeof ref !== 'string') return undefined;
    return bySlot.get(ref) ?? byName.get(ref);
  };

  for (const op of ops) {
    if (!op || typeof op !== 'object') continue;
    const t = String(op.type || '');
    const props = (op.properties && typeof op.properties === 'object' && !Array.isArray(op.properties)
      ? op.properties
      : {}) as Record<string, unknown>;

    if (t === 'set_background') {
      if (isGrad(op.backgroundColor) || isGrad(op.color) || isGrad(props.backgroundColor) || isGrad(props.color)) {
        hasGradient = true;
      }
      continue;
    }

    if (t === 'geo_map') {
      hasFilterOrBlendOrMask = true;
      hasContinuousMotion = true;
      hasAnyReveal = true;
      maxAnimEnd = Math.max(maxAnimEnd, Number(op.duration ?? 3.6));
      continue;
    }

    if (t === 'add_filter' || t === 'apply_effect' || t === 'apply_mask') {
      hasFilterOrBlendOrMask = true;
      if (t === 'apply_mask') {
        hasAnyReveal = true;
        earliestRevealSec = 0;
        const mDur = Number((op.maskOptions as Record<string, unknown> | undefined)?.duration ?? 0.8);
        if (Number.isFinite(mDur)) maxAnimEnd = Math.max(maxAnimEnd, mDur);
      }
      continue;
    }

    if (t === 'import_image' || t === 'import_svg' || t === 'import_video' || t === 'media') {
      const isUpload = t !== 'media' || op.action === undefined || op.action === 'upload_video';
      if (isUpload) {
        const slotId = `$${slotCounter++}`;
        const itemName = typeof op.name === 'string' && op.name ? op.name : slotId;
        const mp = posOf(op, props);
        const mw = Number(op.maxWidth ?? op.width ?? 640);
        const mh = Number(op.maxHeight ?? op.height ?? 360);
        const isMediaBackdrop =
          BACKDROP_NAME_RE.test(itemName) ||
          (Number.isFinite(mw) && mw >= canvasW * 0.9 && ((Number.isFinite(mh) && mh >= canvasH * 0.9) || (op.maxHeight === undefined && op.height === undefined)));
        const tracked: TrackedCreate = {
          id: slotId,
          name: itemName,
          itemType: t,
          cx: mp?.x ?? canvasW * 0.5,
          cy: mp?.y ?? canvasH * 0.5,
          w: Number.isFinite(mw) ? mw : 640,
          h: Number.isFinite(mh) ? mh : 360,
          tReveal: op.opacity === 0 ? Infinity : 0,
          isFullBackdrop: isMediaBackdrop,
        };
        createdItems.push(tracked);
        bySlot.set(slotId, tracked);
        if (itemName !== slotId) byName.set(itemName, tracked);
        if (!isMediaBackdrop) foregroundCreates++;
        if (op.opacity !== 0) allStartHidden = false;
      }
      if (op.mask || t === 'import_video' || t === 'media') {
        hasFilterOrBlendOrMask = true;
      }
      if (t === 'import_video' || t === 'media' || /\.gif\b/i.test(String(op.url ?? ''))) {
        hasContinuousMotion = true;
        hasAnyReveal = true;
        maxAnimEnd = Math.max(maxAnimEnd, durationSec);
      }
      continue;
    }

    if (t === 'group') {
      const grpSlot = `$${slotCounter++}`;
      if (Array.isArray(op.itemIds)) {
        const ids = op.itemIds.filter((v: unknown): v is string => typeof v === 'string' && v.length > 0);
        if (ids.length > 1) groupLinks.push(ids);
        if (ids.length > 0) {
          groupMembersByRef.set(grpSlot, ids);
          if (typeof op.groupName === 'string' && op.groupName) {
            groupMembersByRef.set(op.groupName, ids);
          }
        }
      }
      if (op.clipRect !== undefined || op.pivot !== undefined) {
        hasFilterOrBlendOrMask = true;
      }
      if (op.clipRect !== undefined) {
        hasAnyReveal = true;
      }
      continue;
    }

    if (t === 'animate') {
      hasContinuousMotion = true;
      hasAnyReveal = true;
      if (op.itemId !== undefined) movingRefs.push(op.itemId);
      continue;
    }

    if (t === 'relation' || t === 'pattern') {
      hasContinuousMotion = true;
      hasAnyReveal = true;
      if (t === 'relation') {
        if (op.relationType === 'attached_to') {
          const s = typeof op.sourceId === 'string' ? op.sourceId : '';
          const tgt = typeof op.targetId === 'string' ? op.targetId : '';
          if (s && tgt) attachedPairs.push([s, tgt]);
        } else if (op.sourceId !== undefined) {
          movingRefs.push(op.sourceId);
        }
      } else {
        const mems = op.members;
        if (Array.isArray(mems)) {
          for (const m of mems) movingRefs.push(m);
        } else if (mems && typeof mems === 'object') {
          const rec = mems as Record<string, unknown>;
          if (Array.isArray(rec.ids)) for (const id of rec.ids) movingRefs.push(id);
          if (typeof rec.names === 'string') movingRefs.push(rec.names);
          else if (Array.isArray(rec.names)) for (const n of rec.names) movingRefs.push(n);
        }
      }
      continue;
    }

    if (t === 'create' || t === 'create_many') {
      const merged = { ...op, ...props } as Record<string, unknown>;
      const w = Number(merged.width);
      const h = Number(merged.height);
      const rawName = typeof merged.name === 'string' ? merged.name : '';
      const isFullBackdrop =
        (op.itemType === 'rectangle' &&
          Number.isFinite(w) &&
          Number.isFinite(h) &&
          w >= canvasW * 0.9 &&
          h >= canvasH * 0.9) ||
        (rawName !== '' && BACKDROP_NAME_RE.test(rawName));

      if (isGrad(merged.fillColor) || isGrad(merged.color) || isGrad(merged.strokeColor)) {
        hasGradient = true;
      }
      if (
        merged.shadow !== undefined ||
        typeof merged.shadowColor === 'string' ||
        (typeof merged.shadowBlur === 'number' && merged.shadowBlur > 0)
      ) {
        hasShadow = true;
      }
      if (typeof merged.blendMode === 'string' && merged.blendMode !== 'normal') {
        hasFilterOrBlendOrMask = true;
      }
      const sw = Number(merged.strokeWidth);
      if (Number.isFinite(sw) && sw > 0 && merged.strokeColor !== null && merged.strokeColor !== 'none') {
        hasHairlineBorder = true;
      }
      if (op.itemType === 'shader') {
        hasFilterOrBlendOrMask = true;
        hasContinuousMotion = true;
      }

      if (!isFullBackdrop) {
        const count = t === 'create_many' && Array.isArray(op.items) ? Math.max(1, op.items.length) : 1;
        foregroundCreates += count;
      }

      if (op.itemType === 'text') {
        const fs = Number(merged.fontSize ?? 16);
        const fwRaw = merged.fontWeight;
        const fwStr = String(fwRaw ?? '').toLowerCase();
        const fwNum = Number(fwRaw);
        const isBold =
          fwStr.includes('bold') ||
          fwStr.includes('black') ||
          fwStr.includes('heavy') ||
          fwStr.includes('semibold') ||
          (Number.isFinite(fwNum) && fwNum >= 600);
        if (Number.isFinite(fs) && fs > 0 && fs < minFontSize) {
          minFontSize = fs;
        }
        const nm = String(merged.name ?? '').toLowerCase();
        if (Number.isFinite(fs) && fs > 0 && fs < 30 && !/(axis|tick|ylabel|xlabel|grat|coord|badge|pill|tally|ohdr|jlbl|plbl)/.test(nm)) {
          bodyFontSizes.push(fs);
        }
        if (Number.isFinite(fs) && fs > maxFontSize) {
          maxFontSize = fs;
          maxHeadlineHasBold = isBold;
        } else if (Number.isFinite(fs) && fs === maxFontSize && isBold) {
          maxHeadlineHasBold = true;
        }
      }

      const startsHidden = merged.opacity === 0 || merged.trimEnd === 0 || merged.scale === 0;
      if (startsHidden) {
        hasAnyReveal = true;
      } else if (!isFullBackdrop) {
        allStartHidden = false;
      }
      if (t === 'create_many' && Number(op.duration) > 0) {
        const d = Number(op.duration);
        maxAnimEnd = Math.max(maxAnimEnd, d);
        if (op.loop === true) hasContinuousMotion = true;
        hasAnyReveal = true;
      }

      const p = posOf(op, merged);
      if (t === 'create') {
        const slotId = `$${slotCounter++}`;
        const itemName = typeof merged.name === 'string' ? merged.name : slotId;
        const anchor = String(merged.anchor ?? 'center');
        const just = String(merged.justification ?? '').toLowerCase();
        let cx = p?.x ?? canvasW * 0.5;
        let cy = p?.y ?? canvasH * 0.5;
        let boxW: number;
        let boxH: number;
        if (op.itemType === 'text') {
          const contentStr = String(merged.content ?? '');
          const fsNum = Number(merged.fontSize ?? 18);
          const estW = Math.max(24, contentStr.length * fsNum * 0.62 + 8);
          boxW = merged.maxWidth !== undefined ? Math.min(Number(merged.maxWidth), estW) : estW;
          boxH = fsNum * 1.4;
        } else {
          const rx = Number(merged.radiusX);
          const ry = Number(merged.radiusY);
          const rad = Number(merged.radius);
          boxW = Number.isFinite(w) ? w : (Number.isFinite(rx) ? rx * 2 : (Number.isFinite(rad) ? rad * 2 : 40));
          boxH = Number.isFinite(h) ? h : (Number.isFinite(ry) ? ry * 2 : (Number.isFinite(rad) ? rad * 2 : 40));
          if (!Number.isFinite(w) && !Number.isFinite(h)) {
            const ptsArr = Array.isArray(merged.segments)
              ? merged.segments
              : (Array.isArray(merged.points) ? merged.points : null);
            const rawCoords: Array<[number, number]> = [];
            if (ptsArr) {
              for (const entry of ptsArr) {
                if (Array.isArray(entry) && entry.length >= 2) {
                  const ex = Number(entry[0]);
                  const ey = Number(entry[1]);
                  if (Number.isFinite(ex) && Number.isFinite(ey)) rawCoords.push([ex, ey]);
                } else if (entry && typeof entry === 'object' && Array.isArray((entry as Record<string, unknown>).point)) {
                  const pt = (entry as Record<string, unknown>).point as unknown[];
                  const ex = Number(pt[0]);
                  const ey = Number(pt[1]);
                  if (Number.isFinite(ex) && Number.isFinite(ey)) rawCoords.push([ex, ey]);
                }
              }
            } else if (Array.isArray(merged.from) && Array.isArray(merged.to)) {
              const x1 = Number(merged.from[0]);
              const y1 = Number(merged.from[1]);
              const x2 = Number(merged.to[0]);
              const y2 = Number(merged.to[1]);
              if ([x1, y1, x2, y2].every(Number.isFinite)) rawCoords.push([x1, y1], [x2, y2]);
            } else if ([merged.x1, merged.y1, merged.x2, merged.y2].every((v) => Number.isFinite(Number(v)))) {
              rawCoords.push([Number(merged.x1), Number(merged.y1)], [Number(merged.x2), Number(merged.y2)]);
            }
            if (rawCoords.length >= 2) {
              let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
              for (const [qx, qy] of rawCoords) {
                if (qx < minX) minX = qx;
                if (qx > maxX) maxX = qx;
                if (qy < minY) minY = qy;
                if (qy > maxY) maxY = qy;
              }
              boxW = Math.max(4, maxX - minX);
              boxH = Math.max(4, maxY - minY);
              if (!p) {
                cx = (minX + maxX) * 0.5;
                cy = (minY + maxY) * 0.5;
              }
            }
          }
        }
        if (p) {
          if (anchor === 'top-left') {
            cx = p.x + boxW * 0.5;
            cy = p.y + boxH * 0.5;
          } else if (anchor === 'top-right') {
            cx = p.x - boxW * 0.5;
            cy = p.y + boxH * 0.5;
          } else if (anchor === 'bottom-left') {
            cx = p.x + boxW * 0.5;
            cy = p.y - boxH * 0.5;
          } else if (anchor === 'bottom-right') {
            cx = p.x - boxW * 0.5;
            cy = p.y - boxH * 0.5;
          } else if (op.itemType === 'text') {
            if (just === 'right') cx = p.x - boxW * 0.5;
            else if (just === 'left') cx = p.x + boxW * 0.5;
          }
        }
        const fc = typeof merged.fillColor === 'string' ? merged.fillColor : (typeof merged.color === 'string' ? merged.color : undefined);
        const opNum = merged.opacity !== undefined && Number.isFinite(Number(merged.opacity)) ? Number(merged.opacity) : undefined;
        const tracked: TrackedCreate = {
          id: slotId,
          name: itemName,
          itemType: String(op.itemType || ''),
          cx,
          cy,
          w: boxW,
          h: boxH,
          tReveal: startsHidden ? Infinity : 0,
          ...(fc ? { fillColor: fc } : {}),
          ...(opNum !== undefined ? { peakOpacity: opNum } : {}),
          ...(op.itemType === 'text' ? { fontSize: Number(merged.fontSize ?? 16) } : {}),
          isFullBackdrop,
          hasExplicitPos: Boolean(p) || (Math.abs(cx) > 1 || Math.abs(cy) > 1),
        };
        createdItems.push(tracked);
        bySlot.set(slotId, tracked);
        if (itemName !== slotId) byName.set(itemName, tracked);
      } else if (t === 'create_many' && Array.isArray(op.items)) {
        slotCounter += op.items.length;
      }

      if (!isFullBackdrop && t === 'create' && op.itemType !== 'shader' && p) {
        if (op.itemType === 'text') {
          const fs = Number(merged.fontSize ?? 18);
          const halfH = Math.max(8, fs * 0.5);
          const anchor = String(merged.anchor ?? 'center');
          const topY = anchor.startsWith('top') ? p.y : anchor.startsWith('bottom') ? p.y - fs : p.y - halfH;
          const botY = anchor.startsWith('top') ? p.y + fs : anchor.startsWith('bottom') ? p.y : p.y + halfH;
          if ((topY < 8 || botY > canvasH - 8) && edgeRisks.length < 3) {
            edgeRisks.push(String(merged.name || merged.content || 'text').slice(0, 18));
          }
        } else if (Number.isFinite(h) && h > 0 && h < canvasH * 0.5) {
          const topY = p.y - h * 0.5;
          const botY = p.y + h * 0.5;
          if ((topY < 6 || botY > canvasH - 6) && edgeRisks.length < 3) {
            edgeRisks.push(String(merged.name || op.itemType || 'item').slice(0, 18));
          }
        }
      }
      continue;
    }

    if (t === 'keyframe_animate') {
      hasAnyReveal = true;
      if (op.loop === true) hasContinuousMotion = true;
      const target = resolveItem(op.itemId);
      const offset = Number(op.timeOffset ?? 0);
      const tOff = Number.isFinite(offset) ? offset : 0;
      let hasTransformMotion = false;
      const opVals: number[] = [];
      if (Array.isArray(op.keyframes)) {
        for (const kf of op.keyframes) {
          const rec = kf as Record<string, unknown> | undefined;
          const tm = Number(rec?.time);
          if (Number.isFinite(tm)) {
            const absT = tm + tOff;
            maxAnimEnd = Math.max(maxAnimEnd, absT);
            const kp = (rec?.properties && typeof rec.properties === 'object' ? rec.properties : {}) as Record<string, unknown>;
            for (const pk of Object.keys(kp)) {
              if (pk !== 'opacity' && pk !== 'fillOpacity') hasTransformMotion = true;
            }
            if (target && !target.hasExplicitPos) {
              if (kp.x !== undefined && Number.isFinite(Number(kp.x))) target.cx = Number(kp.x);
              if (kp.y !== undefined && Number.isFinite(Number(kp.y))) target.cy = Number(kp.y);
              if (kp.x !== undefined || kp.y !== undefined) target.hasExplicitPos = true;
            }
            const opVal = kp.opacity;
            if (opVal !== undefined && Number.isFinite(Number(opVal))) {
              opVals.push(Number(opVal));
            }
            if (target && opVal !== undefined && Number.isFinite(Number(opVal))) {
              target.peakOpacity = Math.max(target.peakOpacity ?? 0, Number(opVal));
            }
            const scVal = kp.scale;
            const trVal = kp.trimEnd;
            const isVis =
              (opVal !== undefined && Number(opVal) > 0.05) ||
              (opVal === undefined && ((scVal !== undefined && Number(scVal) > 0.05) || (trVal !== undefined && Number(trVal) > 0.05)));
            if (isVis) {
              earliestRevealSec = Math.min(earliestRevealSec, absT);
              if (target) target.tReveal = Math.min(target.tReveal, absT);
            }
          }
        }
      }
      const keysObj = op.keys as Record<string, unknown> | undefined;
      if (target && keysObj && Array.isArray(keysObj.opacity)) {
        for (const v of keysObj.opacity) {
          if (v !== undefined && Number.isFinite(Number(v))) {
            target.peakOpacity = Math.max(target.peakOpacity ?? 0, Number(v));
          }
        }
      }
      if (keysObj && Array.isArray(keysObj.time) && keysObj.time.length > 0) {
        for (const kk of Object.keys(keysObj)) {
          if (kk !== 'time' && kk !== 'easing' && kk !== 'opacity' && kk !== 'fillOpacity') {
            hasTransformMotion = true;
          }
        }
        const tm = Number(keysObj.time[keysObj.time.length - 1]);
        if (Number.isFinite(tm)) maxAnimEnd = Math.max(maxAnimEnd, tm + tOff);
        const firstT = Number(keysObj.time[0]);
        if (Number.isFinite(firstT)) {
          earliestRevealSec = Math.min(earliestRevealSec, firstT + tOff);
          if (target) target.tReveal = Math.min(target.tReveal, firstT + tOff);
        }
      }
      if (!hasTransformMotion && opVals.length >= 3) {
        hasTransformMotion = true;
      }
      if (hasTransformMotion && op.itemId !== undefined) movingRefs.push(op.itemId);
      continue;
    }

    if (t === 'timeline' && Array.isArray(op.tweens)) {
      hasAnyReveal = true;
      const defDur = Number((op.defaults as Record<string, unknown> | undefined)?.duration ?? 0.5);
      for (const tw of op.tweens) {
        if (!tw || typeof tw !== 'object') continue;
        const rec = tw as Record<string, unknown>;
        const repeat = Number(rec.repeat);
        if (repeat === -1 || (Number.isFinite(repeat) && repeat > 0) || rec.yoyo === true) {
          hasContinuousMotion = true;
        }
        const atNum = Number(rec.at ?? rec.delay ?? 0);
        const durNum = Number(rec.duration ?? defDur);
        const toList = Array.isArray(rec.to) ? rec.to : (rec.to ? [rec.to] : []);
        const vars = (rec.vars && typeof rec.vars === 'object' ? rec.vars : rec) as Record<string, unknown>;
        const twMoves = Object.keys(vars).some(
          (k) => !['to', 'at', 'delay', 'duration', 'ease', 'repeat', 'yoyo', 'repeatDelay', 'stagger', 'opacity', 'autoAlpha'].includes(k),
        );
        if (twMoves) {
          for (const tgtRef of toList) movingRefs.push(tgtRef);
        }
        if (Number.isFinite(atNum)) {
          earliestRevealSec = Math.min(earliestRevealSec, atNum);
          for (const tgtRef of toList) {
            const tgt = resolveItem(tgtRef);
            if (tgt) {
              tgt.tReveal = Math.min(tgt.tReveal, atNum);
              if (rec.opacity !== undefined && Number.isFinite(Number(rec.opacity))) {
                tgt.peakOpacity = Math.max(tgt.peakOpacity ?? 0, Number(rec.opacity));
              } else if (rec.autoAlpha !== undefined && Number.isFinite(Number(rec.autoAlpha))) {
                tgt.peakOpacity = Math.max(tgt.peakOpacity ?? 0, Number(rec.autoAlpha));
              }
            }
          }
        }
        if (Number.isFinite(atNum) && Number.isFinite(durNum)) {
          maxAnimEnd = Math.max(maxAnimEnd, atNum + durNum);
        }
      }
    }
  }

  // Empty-shell detection: a visible container rectangle appearing >0.35s before its contained child text/viz
  const emptyShells: string[] = [];
  const containers = createdItems.filter(
    (it) =>
      !it.isFullBackdrop &&
      it.itemType === 'rectangle' &&
      Boolean(it.fillColor) &&
      !/-(lane|backdrop|grid|track)-?\d*$/i.test(it.name) &&
      (it.peakOpacity === undefined || it.peakOpacity >= 0.25) &&
      it.w >= 60 &&
      it.h >= 22 &&
      Number.isFinite(it.tReveal) &&
      it.tReveal <= 1.5,
  );
  const children = createdItems.filter(
    (it) => !it.isFullBackdrop && (it.itemType === 'text' || (it.itemType !== 'rectangle' && it.w < 120)) && Number.isFinite(it.tReveal),
  );
  for (const box of containers) {
    const inside = children.filter(
      (ch) =>
        ch.id !== box.id &&
        ch.cx >= box.cx - box.w * 0.5 - 4 &&
        ch.cx <= box.cx + box.w * 0.5 + 4 &&
        ch.cy >= box.cy - box.h * 0.5 - 4 &&
        ch.cy <= box.cy + box.h * 0.5 + 4,
    );
    if (inside.length === 0) continue;
    const minChildReveal = Math.min(...inside.map((c) => c.tReveal));
    if (minChildReveal - box.tReveal > 0.35 && emptyShells.length < 3) {
      const delayedChild = inside.find((c) => c.tReveal === minChildReveal)!;
      emptyShells.push(`${box.name}@${box.tReveal.toFixed(2)}s->${delayedChild.name}@${minChildReveal.toFixed(2)}s`);
    }
  }

  // Contrast check when explicit text colors + background/surface colors are parsable
  const contrastIssues: string[] = [];
  if (bgColor) {
    const surfaces = createdItems.filter(
      (it) =>
        !it.isFullBackdrop &&
        it.itemType === 'rectangle' &&
        it.fillColor &&
        !String(it.fillColor).includes('radial(') &&
        (it.peakOpacity === undefined || it.peakOpacity >= 0.35) &&
        parseColorRgb(it.fillColor),
    );
    for (const txt of createdItems) {
      if (txt.itemType !== 'text' || !txt.fillColor || !parseColorRgb(txt.fillColor)) continue;
      const containing = surfaces.filter(
        (s) =>
          txt.cx >= s.cx - s.w * 0.5 &&
          txt.cx <= s.cx + s.w * 0.5 &&
          txt.cy >= s.cy - s.h * 0.5 &&
          txt.cy <= s.cy + s.h * 0.5,
      );
      containing.sort((a, b) => (a.w * a.h) - (b.w * b.h));
      const host = containing[0];
      const refBg = host?.fillColor ?? bgColor;
      const ratio = wcagContrastRatio(txt.fillColor, refBg);
      if (ratio < 4.5 && contrastIssues.length < 3) {
        contrastIssues.push(`${txt.name}(${ratio}:1)`);
      }
    }
  }

  const hasPhase2Motion = hasContinuousMotion || maxAnimEnd >= Math.min(3.5, durationSec * 0.8);

  const markMovingRef = (ref: unknown, visited = new Set<string>()): void => {
    if (typeof ref !== 'string' || !ref || visited.has(ref)) return;
    visited.add(ref);
    if (ref.includes('*')) {
      const pat = new RegExp('^' + ref.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*') + '$');
      for (const it of createdItems) {
        if (pat.test(it.name)) {
          movingIds.add(it.id);
          movingIds.add(it.name);
        }
      }
      return;
    }
    const item = resolveItem(ref);
    if (item) {
      movingIds.add(item.id);
      movingIds.add(item.name);
    }
    const members = groupMembersByRef.get(ref);
    if (members) {
      for (const m of members) markMovingRef(m, visited);
    }
  };
  for (const r of movingRefs) markMovingRef(r);
  const resolvedAttachedPairs: Array<[string, string]> = attachedPairs.map(([s, t]) => {
    const rs = resolveItem(s);
    const rt = resolveItem(t);
    return [rs?.id ?? s, rt?.id ?? t];
  });
  for (let pass = 0; pass < 3; pass++) {
    for (const [src, tgt] of attachedPairs) {
      const sItem = resolveItem(src);
      const tItem = resolveItem(tgt);
      const tMoving = movingIds.has(tgt) || (tItem ? movingIds.has(tItem.id) || movingIds.has(tItem.name) : false);
      if (tMoving) {
        movingIds.add(src);
        if (sItem) {
          movingIds.add(sItem.id);
          movingIds.add(sItem.name);
        }
      }
    }
  }

  const spatial = computeSpatialAudit(
    canvasW,
    canvasH,
    createdItems.map((it) => ({
      id: it.id,
      name: it.name,
      itemType: it.itemType,
      x: it.cx - it.w * 0.5,
      y: it.cy - it.h * 0.5,
      w: it.w,
      h: it.h,
      visible: it.peakOpacity === undefined || it.peakOpacity > 0.02,
      isBackdrop: it.isFullBackdrop,
    })),
    { groupLinks, attachedPairs: resolvedAttachedPairs, movingIds },
  );

  if (foregroundCreates < 4) {
    const earlyHints: string[] = [];
    if (emptyShells.length > 0) {
      earlyHints.push(
        `EMPTY_SHELL_EARLY: Container(s) (${emptyShells.join(', ')}) appear >0.35s before their child text/content; pair container and text keyframes at identical entrance t.`,
      );
    }
    if (contrastIssues.length > 0) {
      earlyHints.push(
        `LOW_CONTRAST: Text element(s) (${contrastIssues.join(', ')}) fall below WCAG AA 4.5:1 contrast against their surface/background.`,
      );
    }
    if (spatial.emptyCanvasFlag) {
      earlyHints.push(
        `VERTICAL_SPARSE_CANVAS: 9:16 fill is ${spatial.heroOccupancyPct}% (<60%); scale hero cards/media to fill 70-85% of safeRect.`,
      );
    }
    return { hints: earlyHints, isLightRegister, emptyShells, emptyShellAtEarlyFrame: emptyShells, contrastIssues, hasPhase2Motion, maxAnimEnd, spatial };
  }

  const hints: string[] = [];
  if (spatial.emptyCanvasFlag) {
    hints.push(
      `VERTICAL_SPARSE_CANVAS: 9:16 scene leaves ${spatial.emptyPct ?? Math.round(100 - spatial.heroOccupancyPct)}% empty (heroOccupancyPct=${spatial.heroOccupancyPct}%); scale hero cards/media to fill 70-85% of safeRect.`,
    );
  }
  if (spatial.staticRigItems && spatial.staticRigItems.length > 0) {
    hints.push(
      `STATIC_RIG: ${spatial.staticRigItems.join(', ')} has 0px motion; animate with keyframe_animate, relation(time_expression), or attachTo a moving parent.`,
    );
  }
  if (emptyShells.length > 0) {
    hints.push(
      `EMPTY_SHELL_EARLY: emptyShellAtEarlyFrame detected (${emptyShells.join(', ')}); pair container rect and child text entrances at identical t.`,
    );
  }
  if (contrastIssues.length > 0) {
    hints.push(
      `LOW_CONTRAST: ${contrastIssues.join(', ')} falls below WCAG AA 4.5:1; adjust ink or surface contrast.`,
    );
  }
  if (foregroundCreates >= 6 && !hasGradient && !hasShadow && !hasFilterOrBlendOrMask) {
    if (!isLightRegister || !hasHairlineBorder) {
      hints.push(
        isLightRegister
          ? 'FLAT_SURFACE: light/editorial canvas lacks surface separation; add hairline borders (1px), subtle elevation, or tonal surface fills.'
          : 'FLAT_SURFACE: 0 gradients, shadows, filters, or masks found; add linear/radial fills, shadow/shadowBlur, or add_filter(bloom/vignette) for depth.',
      );
    }
  }
  if (durationSec >= 3 && !hasContinuousMotion && maxAnimEnd > 0 && maxAnimEnd <= Math.max(durationSec * 0.65, 2.15)) {
    hints.push(
      `EARLY_FREEZE: animations end at ${maxAnimEnd.toFixed(1)}s of ${durationSec}s with no Phase-2 sustain (2.1s–3.8s); add relation(time_expression) or subtle hold motion through ${durationSec}s.`,
    );
  }
  if (foregroundCreates >= 6 && !hasAnyReveal) {
    hints.push(
      'NO_ENTRANCE_STAGGER: items start statically with 0 reveals; stagger opacity/scale/trimEnd entrances or apply_mask(revealUp/wipeLeft).',
    );
  }
  if (maxFontSize >= 36 && !maxHeadlineHasBold) {
    hints.push(
      `THIN_DISPLAY_TYPE: display headline (${Math.round(maxFontSize)}px) omits heavy weight; set fontFamily + fontWeight:"800" for bold hierarchy.`,
    );
  }
  if (isLightRegister && maxFontSize > 0 && maxFontSize < 38 && bodyFontSizes.length > 0) {
    hints.push(
      `TYPOGRAPHY_HIERARCHY: editorial hero headline (${Math.round(maxFontSize)}px) should be >= 42px with >= 18px body copy for clear scale contrast.`,
    );
  }
  if (foregroundCreates >= 6 && allStartHidden && Number.isFinite(earliestRevealSec) && earliestRevealSec >= 0.35) {
    hints.push(
      'FIRST_FRAME_EMPTY: all foreground items start hidden past 0.35s; reveal backdrop/eyebrow or lead element by 0.1–0.25s.',
    );
  }
  if (minFontSize < 11) {
    hints.push(
      'TEXT_BELOW_FLOOR: tiny text (<11px) blurs at 720p/mobile; use >=12px for labels and >=15px for copy.',
    );
  }
  if (edgeRisks.length > 0) {
    hints.push(
      `EDGE_MARGIN_RISK: "${edgeRisks.join(', ')}" sits within 8px of canvas edge; keep >=40px safe margins to avoid clipping.`,
    );
  }

  return {
    hints: hints.slice(0, 3),
    isLightRegister,
    emptyShells,
    emptyShellAtEarlyFrame: emptyShells,
    contrastIssues,
    hasPhase2Motion,
    maxAnimEnd,
    spatial,
  };
}

export function auditBatchDesignDepth(
  ops: ReadonlyArray<Record<string, unknown>>,
  durationSec = 4,
): string[] {
  return inspectBatchDesignDepth(ops, durationSec).hints;
}

