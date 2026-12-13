/**
 * Lightweight, domain-agnostic design-depth static audit for batch compositions.
 * Runs post-macro expansion in < 2 ms and emits up to 3 concise `craftHints`
 * only when clear structural quality defects are detected.
 */

export function auditBatchDesignDepth(
  ops: ReadonlyArray<Record<string, unknown>>,
  durationSec = 4,
): string[] {
  if (!Array.isArray(ops) || ops.length === 0) return [];

  let canvasW = 1280;
  let canvasH = 720;
  for (const op of ops) {
    if (op?.type === 'set_canvas_size') {
      const w = Number(op.width);
      const h = Number(op.height);
      if (Number.isFinite(w) && w >= 100) canvasW = w;
      if (Number.isFinite(h) && h >= 100) canvasH = h;
    }
  }

  let foregroundCreates = 0;
  let hasGradient = false;
  let hasShadow = false;
  let hasFilterOrBlendOrMask = false;
  let hasContinuousMotion = false;
  let hasAnyReveal = false;
  let maxAnimEnd = 0;
  let maxFontSize = 0;
  let minFontSize = Infinity;
  let maxHeadlineHasBold = false;
  let allStartHidden = true;
  let earliestRevealSec = Infinity;
  const edgeRisks: string[] = [];

  const isGrad = (v: unknown): boolean => {
    if (typeof v === 'string') return /\b(linear|radial)\(/i.test(v);
    return Boolean(v && typeof v === 'object' && 'stops' in (v as Record<string, unknown>));
  };

  const posOf = (op: Record<string, unknown>): { x: number; y: number } | null => {
    const p = op.position;
    if (Array.isArray(p) && p.length >= 2) {
      const x = Number(p[0]);
      const y = Number(p[1]);
      if (Number.isFinite(x) && Number.isFinite(y)) return { x, y };
    } else if (p && typeof p === 'object' && !Array.isArray(p)) {
      const x = Number((p as Record<string, unknown>).x);
      const y = Number((p as Record<string, unknown>).y);
      if (Number.isFinite(x) && Number.isFinite(y)) return { x, y };
    } else if (Number.isFinite(Number(op.x)) && Number.isFinite(Number(op.y))) {
      return { x: Number(op.x), y: Number(op.y) };
    }
    return null;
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

    if (t === 'group') {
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
        if (Number.isFinite(fs) && fs > maxFontSize) {
          maxFontSize = fs;
          maxHeadlineHasBold = isBold;
        } else if (Number.isFinite(fs) && fs === maxFontSize && isBold) {
          maxHeadlineHasBold = true;
        }
      }

      if (merged.opacity === 0 || merged.trimEnd === 0 || merged.scale === 0) {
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

      if (!isFullBackdrop && t === 'create' && op.itemType !== 'shader') {
        const p = posOf(op);
        if (p) {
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
      }
      continue;
    }

    if (t === 'keyframe_animate') {
      hasAnyReveal = true;
      if (op.loop === true) hasContinuousMotion = true;
      if (Array.isArray(op.keyframes)) {
        for (const kf of op.keyframes) {
          const rec = kf as Record<string, unknown> | undefined;
          const tm = Number(rec?.time);
          if (Number.isFinite(tm)) {
            maxAnimEnd = Math.max(maxAnimEnd, tm);
            const kp = (rec?.properties && typeof rec.properties === 'object' ? rec.properties : {}) as Record<string, unknown>;
            if (Number(kp.opacity ?? 0) > 0 || Number(kp.scale ?? 0) > 0 || Number(kp.trimEnd ?? 0) > 0) {
              earliestRevealSec = Math.min(earliestRevealSec, tm);
            }
          }
        }
      }
      const keysObj = op.keys as Record<string, unknown> | undefined;
      if (keysObj && Array.isArray(keysObj.time) && keysObj.time.length > 0) {
        const tm = Number(keysObj.time[keysObj.time.length - 1]);
        if (Number.isFinite(tm)) maxAnimEnd = Math.max(maxAnimEnd, tm);
        const firstT = Number(keysObj.time[0]);
        if (Number.isFinite(firstT)) earliestRevealSec = Math.min(earliestRevealSec, firstT);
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
        }
        if (Number.isFinite(atNum) && Number.isFinite(durNum)) {
          maxAnimEnd = Math.max(maxAnimEnd, atNum + durNum);
        }
      }
    }
  }

  if (foregroundCreates < 4) return [];

  const hints: string[] = [];
  if (foregroundCreates >= 6 && !hasGradient && !hasShadow && !hasFilterOrBlendOrMask) {
    hints.push(
      'FLAT_SURFACE: 0 gradients, shadows, filters, or masks found; add linear/radial fills, shadow/shadowBlur, or add_filter(bloom/vignette) for depth.',
    );
  }
  if (durationSec >= 3 && !hasContinuousMotion && maxAnimEnd > 0 && maxAnimEnd <= durationSec * 0.65) {
    hints.push(
      `EARLY_FREEZE: animations end at ${maxAnimEnd.toFixed(1)}s of ${durationSec}s with no ambient hold; add relation(time_expression) or subtle hold motion through ${durationSec}s.`,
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

  return hints.slice(0, 3);
}
