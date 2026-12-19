/**
 * Declarative one-call scene builder compiler (`pinepaper_build_scene`).
 *
 * Normalizes both flat (WebMCP / declarative-style) and nested PinePaper item
 * and relation specs into canonical `pinepaper_agent_batch_execute` operations.
 * Zero duplicated rendering logic: execution delegates to the existing batch,
 * custom-code, clear, and export handlers.
 */

import type { BuildSceneInput } from '../types/schemas.js';

const ITEM_META_KEYS = new Set([
  'itemType',
  'type',
  'position',
  'x',
  'y',
  'properties',
  'keyframes',
  'animationType',
  'animationOptions',
  'entrance',
  'name',
]);

function extractPosition(raw: Record<string, unknown>): { x: number; y: number } | undefined {
  if (Array.isArray(raw.position) && raw.position.length >= 2) {
    const x = Number(raw.position[0]);
    const y = Number(raw.position[1]);
    if (Number.isFinite(x) && Number.isFinite(y)) return { x, y };
  }
  if (raw.position && typeof raw.position === 'object' && !Array.isArray(raw.position)) {
    const pos = raw.position as Record<string, unknown>;
    const x = Number(pos.x);
    const y = Number(pos.y);
    if (Number.isFinite(x) && Number.isFinite(y)) return { x, y };
  }
  const hasX = typeof raw.x === 'number' && Number.isFinite(raw.x);
  const hasY = typeof raw.y === 'number' && Number.isFinite(raw.y);
  if (hasX || hasY) {
    return {
      x: hasX ? (raw.x as number) : 400,
      y: hasY ? (raw.y as number) : 300,
    };
  }
  return undefined;
}

function synthesizeEntranceKeyframes(
  entrance: unknown,
  position: { x: number; y: number } | undefined,
): Array<Record<string, unknown>> | undefined {
  let preset = '';
  let duration = 0.6;
  let delay = 0;

  if (typeof entrance === 'string') {
    preset = entrance.trim();
  } else if (entrance && typeof entrance === 'object' && !Array.isArray(entrance)) {
    const cfg = entrance as Record<string, unknown>;
    preset = typeof cfg.preset === 'string' ? cfg.preset.trim() : '';
    if (typeof cfg.duration === 'number' && Number.isFinite(cfg.duration) && cfg.duration > 0) {
      duration = cfg.duration;
    }
    if (typeof cfg.delay === 'number' && Number.isFinite(cfg.delay) && cfg.delay >= 0) {
      delay = cfg.delay;
    }
  }

  if (!preset) return undefined;
  const end = Number((delay + duration).toFixed(4));
  const baseY = position?.y ?? 300;
  const baseX = position?.x ?? 400;

  switch (preset.toLowerCase()) {
    case 'fadein':
      return [
        { time: delay, properties: { opacity: 0 }, easing: 'linear' },
        { time: end, properties: { opacity: 1 }, easing: 'easeOut' },
      ];
    case 'fadeinup':
      return [
        { time: delay, properties: { opacity: 0, y: baseY + 24 }, easing: 'linear' },
        { time: end, properties: { opacity: 1, y: baseY }, easing: 'easeOut' },
      ];
    case 'fadeindown':
      return [
        { time: delay, properties: { opacity: 0, y: baseY - 24 }, easing: 'linear' },
        { time: end, properties: { opacity: 1, y: baseY }, easing: 'easeOut' },
      ];
    case 'fadeinleft':
      return [
        { time: delay, properties: { opacity: 0, x: baseX - 28 }, easing: 'linear' },
        { time: end, properties: { opacity: 1, x: baseX }, easing: 'easeOut' },
      ];
    case 'fadeinright':
      return [
        { time: delay, properties: { opacity: 0, x: baseX + 28 }, easing: 'linear' },
        { time: end, properties: { opacity: 1, x: baseX }, easing: 'easeOut' },
      ];
    case 'popin':
    case 'scalein':
      return [
        { time: delay, properties: { opacity: 0, scale: 0.6 }, easing: 'linear' },
        { time: end, properties: { opacity: 1, scale: 1 }, easing: 'easeOutBack' },
      ];
    default:
      return undefined;
  }
}

function normalizeItem(raw: Record<string, unknown>): Record<string, unknown> {
  const itemType = String(raw.itemType ?? raw.type ?? 'rectangle');
  const position = extractPosition(raw);

  const nestedProps =
    raw.properties && typeof raw.properties === 'object' && !Array.isArray(raw.properties)
      ? { ...(raw.properties as Record<string, unknown>) }
      : {};

  const properties: Record<string, unknown> = { ...nestedProps };

  for (const [key, value] of Object.entries(raw)) {
    if (ITEM_META_KEYS.has(key) || value === undefined) continue;
    if (key === 'text') {
      if (properties.content === undefined) properties.content = value;
      continue;
    }
    if (key === 'fill') {
      if (properties.fillColor === undefined && properties.color === undefined) {
        properties.fillColor = value;
      }
      continue;
    }
    if (key === 'stroke') {
      if (properties.strokeColor === undefined) properties.strokeColor = value;
      continue;
    }
    if (key === 'id') {
      if (properties.id === undefined) properties.id = value;
      continue;
    }
    if (properties[key] === undefined) {
      properties[key] = value;
    }
  }

  const op: Record<string, unknown> = {
    type: 'create',
    itemType,
    ...(position ? { position } : {}),
    ...(typeof raw.name === 'string' && raw.name.trim() ? { name: raw.name.trim() } : {}),
    properties,
  };

  if (typeof raw.animationType === 'string' && raw.animationType.trim()) {
    op.animationType = raw.animationType.trim();
  }
  if (raw.animationOptions && typeof raw.animationOptions === 'object' && !Array.isArray(raw.animationOptions)) {
    op.animationOptions = raw.animationOptions;
  }

  if (Array.isArray(raw.keyframes) && raw.keyframes.length > 0) {
    op.keyframes = raw.keyframes;
  } else if (raw.entrance !== undefined) {
    const synthesized = synthesizeEntranceKeyframes(raw.entrance, position);
    if (synthesized) {
      op.keyframes = synthesized;
    }
  }

  return op;
}

function normalizeRelation(raw: Record<string, unknown>): Record<string, unknown> | null {
  const sourceId = raw.sourceId ?? raw.from;
  const targetId = raw.targetId ?? raw.to;
  const relationType = raw.relationType ?? raw.relation;
  const relationOptions = raw.relationOptions ?? raw.params;

  if (typeof sourceId !== 'string' || !sourceId.trim()) return null;
  if (typeof relationType !== 'string' || !relationType.trim()) return null;

  const op: Record<string, unknown> = {
    type: 'relation',
    sourceId: sourceId.trim(),
    relationType: relationType.trim(),
  };

  if (typeof targetId === 'string' && targetId.trim()) {
    op.targetId = targetId.trim();
  }
  if (relationOptions && typeof relationOptions === 'object' && !Array.isArray(relationOptions)) {
    op.relationOptions = relationOptions;
  }

  return op;
}

export function compileBuildSceneToBatch(input: BuildSceneInput): {
  operations: Array<Record<string, unknown>>;
} {
  const operations: Array<Record<string, unknown>> = [];

  if (input.width !== undefined && input.height !== undefined) {
    operations.push({
      type: 'set_canvas_size',
      width: input.width,
      height: input.height,
    });
  }

  if (typeof input.background === 'string' && input.background.trim()) {
    operations.push({
      type: 'set_background',
      backgroundColor: input.background.trim(),
    });
  }

  if (Array.isArray(input.items)) {
    for (const rawItem of input.items) {
      if (!rawItem || typeof rawItem !== 'object' || Array.isArray(rawItem)) continue;
      operations.push(normalizeItem(rawItem));
    }
  }

  if (Array.isArray(input.relations)) {
    for (const rawRel of input.relations) {
      if (!rawRel || typeof rawRel !== 'object' || Array.isArray(rawRel)) continue;
      const normalized = normalizeRelation(rawRel);
      if (normalized) operations.push(normalized);
    }
  }

  if (typeof input.duration === 'number' && Number.isFinite(input.duration) && input.duration > 0) {
    operations.push({
      type: 'play_timeline',
      action: 'play',
      duration: input.duration,
      loop: input.loop !== false,
    });
  }

  return { operations };
}
