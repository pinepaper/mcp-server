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
}

export interface CraftAuditSummary {
  hints: string[];
  isLightRegister: boolean;
  emptyShells: string[];
  emptyShellAtEarlyFrame: string[];
  contrastIssues: string[];
  hasPhase2Motion: boolean;
  maxAnimEnd: number;
}

export function inspectBatchDesignDepth(
  ops: ReadonlyArray<Record<string, unknown>>,
  durationSec = 4,
): CraftAuditSummary {
  if (!Array.isArray(ops) || ops.length === 0) {
    return { hints: [], isLightRegister: false, emptyShells: [], emptyShellAtEarlyFrame: [], contrastIssues: [], hasPhase2Motion: false, maxAnimEnd: 0 };
  }

  let canvasW = 1280;
  let canvasH = 720;
  let bgColor: string | null = null;
  let explicitRegister: string | null = null;

  for (const op of ops) {
    if (!op || typeof op !== 'object') continue;
    if (op.type === 'set_canvas_size') {
      const w = Number(op.width);
      const h = Number(op.height);
      if (Number.isFinite(w) && w >= 100) canvasW = w;
      if (Number.isFinite(h) && h >= 100) canvasH = h;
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
        const tracked: TrackedCreate = {
          id: slotId,
          name: itemName,
          itemType: t,
          cx: mp?.x ?? canvasW * 0.5,
          cy: mp?.y ?? canvasH * 0.5,
          w: Number.isFinite(mw) ? mw : 640,
          h: Number.isFinite(mh) ? mh : 360,
          tReveal: op.opacity === 0 ? Infinity : 0,
          isFullBackdrop: false,
        };
        createdItems.push(tracked);
        bySlot.set(slotId, tracked);
        if (itemName !== slotId) byName.set(itemName, tracked);
        foregroundCreates++;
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
      slotCounter++;
      if (op.clipRect !== undefined || op.pivot !== undefined) {
        hasFilterOrBlendOrMask = true;
      }
      if (op.clipRect !== undefined) {
        hasAnyReveal = true;
      }
      continue;
    }

    if (t === 'relation' || t === 'pattern') {
      hasContinuousMotion = true;
      hasAnyReveal = true;
      continue;
    }

    if (t === 'create' || t === 'create_many') {
      const merged = { ...op, ...props } as Record<string, unknown>;
      const w = Number(merged.width);
      const h = Number(merged.height);
      const isFullBackdrop =
        op.itemType === 'rectangle' &&
        Number.isFinite(w) &&
        Number.isFinite(h) &&
        w >= canvasW * 0.9 &&
        h >= canvasH * 0.9;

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
        let cx = p?.x ?? canvasW * 0.5;
        let cy = p?.y ?? canvasH * 0.5;
        const boxW = op.itemType === 'text' ? Number(merged.maxWidth ?? 220) : (Number.isFinite(w) ? w : (Number.isFinite(Number(merged.radius)) ? Number(merged.radius) * 2 : 40));
        const boxH = op.itemType === 'text' ? Number(merged.fontSize ?? 18) * 1.4 : (Number.isFinite(h) ? h : (Number.isFinite(Number(merged.radius)) ? Number(merged.radius) * 2 : 40));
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
      if (Array.isArray(op.keyframes)) {
        for (const kf of op.keyframes) {
          const rec = kf as Record<string, unknown> | undefined;
          const tm = Number(rec?.time);
          if (Number.isFinite(tm)) {
            const absT = tm + tOff;
            maxAnimEnd = Math.max(maxAnimEnd, absT);
            const kp = (rec?.properties && typeof rec.properties === 'object' ? rec.properties : {}) as Record<string, unknown>;
            const opVal = kp.opacity;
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
        const tm = Number(keysObj.time[keysObj.time.length - 1]);
        if (Number.isFinite(tm)) maxAnimEnd = Math.max(maxAnimEnd, tm + tOff);
        const firstT = Number(keysObj.time[0]);
        if (Number.isFinite(firstT)) {
          earliestRevealSec = Math.min(earliestRevealSec, firstT + tOff);
          if (target) target.tReveal = Math.min(target.tReveal, firstT + tOff);
        }
      }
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
        if (Number.isFinite(atNum)) {
          earliestRevealSec = Math.min(earliestRevealSec, atNum);
          const toList = Array.isArray(rec.to) ? rec.to : (rec.to ? [rec.to] : []);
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
    return { hints: earlyHints, isLightRegister, emptyShells, emptyShellAtEarlyFrame: emptyShells, contrastIssues, hasPhase2Motion, maxAnimEnd };
  }

  const hints: string[] = [];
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
  };
}

export function auditBatchDesignDepth(
  ops: ReadonlyArray<Record<string, unknown>>,
  durationSec = 4,
): string[] {
  return inspectBatchDesignDepth(ops, durationSec).hints;
}

