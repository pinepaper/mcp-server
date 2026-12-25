/**
 * P3 One-Way Code Export Adapters (`--target react` | `--target html`)
 * and Machine-Readable Capability Reports (`pinepaper.capability-report`).
 */

import { dirname, isAbsolute, join, resolve } from 'node:path';
import { mkdirSync, writeFileSync } from '../utils/fs.js';
import {
  extractAssetLock,
  serializeCanonicalProject,
  type AssetLockFont,
} from './canonical-ir.js';
import { isCssColor } from '../types/css-color.js';
import { confineManifestPath } from './safe-path.js';
import { jsLiteral } from '../utils/js-literal.js';

export type ExportTarget = 'react' | 'html';
export type CapabilityStatus = 'native' | 'approximated' | 'unsupported';

export interface CapabilityEntry {
  feature: string;
  category: 'geometry' | 'animation' | 'relation' | 'rigging' | 'shader' | 'diagram' | 'map' | 'audio' | 'hook';
  status: CapabilityStatus;
  count: number;
  message: string;
}

export interface CapabilityReport {
  kind: 'pinepaper.capability-report';
  version: '1.0.0';
  target: ExportTarget;
  schemaVersion: string;
  engineVersion: string;
  summary: {
    native: number;
    approximated: number;
    unsupported: number;
    total: number;
    fidelityScore: number;
  };
  features: CapabilityEntry[];
  warnings: string[];
}

export interface NormalizedKeyframe {
  time: number;
  easing: string;
  properties: Record<string, unknown>;
}

export interface NormalizedSimpleAnimation {
  type: string;
  speed: number;
  intensity?: number;
}

export interface NormalizedExportItem {
  id: string;
  kind: 'circle' | 'rectangle' | 'ellipse' | 'path' | 'text' | 'image' | 'group';
  x: number;
  y: number;
  width: number;
  height: number;
  radius: number;
  rotation: number;
  scaleX: number;
  scaleY: number;
  opacity: number;
  fillColor: string | null;
  strokeColor: string | null;
  strokeWidth: number;
  content: string | null;
  fontFamily: string | null;
  fontSize: number;
  fontWeight: string | number;
  source: string | null;
  pathData: string | null;
  simpleAnimation: NormalizedSimpleAnimation | null;
  keyframes: NormalizedKeyframe[];
}

export interface NormalizedAudioTrack {
  id: string;
  source: string | null;
  startSec: number;
  durationSec: number | null;
  volume: number;
  loop: boolean;
}

export interface NormalizedExportScene {
  name: string;
  schemaVersion: string;
  engineVersion: string;
  width: number;
  height: number;
  fps: number;
  duration: number;
  backgroundColor: string;
  items: NormalizedExportItem[];
  audioTracks: NormalizedAudioTrack[];
  fonts: AssetLockFont[];
  diagnostics: {
    easings: string[];
    scrollAnimations: number;
    hasComponents: boolean;
    relationCount: number;
    rigCount: number;
    characterBindingCount: number;
    filterCount: number;
    connectorCount: number;
    mapRegionCount: number;
    unserializedHookCount: number;
    fxGraphNodes: number;
    backgroundReplaced: boolean;
  };
}

export interface ExportBundle {
  target: ExportTarget;
  files: Record<string, string>;
  capabilityReport: CapabilityReport;
  scene: NormalizedExportScene;
}

function isObj(v: unknown): v is Record<string, unknown> {
  return Boolean(v) && typeof v === 'object' && !Array.isArray(v);
}

function roundCoord(n: number): number {
  return Math.round(n * 1000) / 1000;
}

function num(v: unknown, fallback: number): number {
  return typeof v === 'number' && Number.isFinite(v) ? v : fallback;
}

/** Normalize Paper.js color arrays ([r,g,b] / [r,g,b,a]) or CSS strings into valid CSS color strings. */
export function normalizePaperColor(val: unknown): string | null {
  if (typeof val === 'string' && val.trim()) return val.trim();
  if (Array.isArray(val)) {
    const nums = val.filter((x): x is number => typeof x === 'number' && Number.isFinite(x));
    if (nums.length >= 3) {
      const r = Math.max(0, Math.min(255, Math.round(nums[0] * 255)));
      const g = Math.max(0, Math.min(255, Math.round(nums[1] * 255)));
      const b = Math.max(0, Math.min(255, Math.round(nums[2] * 255)));
      if (nums.length >= 4 && nums[3] < 1) {
        return `rgba(${r}, ${g}, ${b}, ${roundCoord(Math.max(0, nums[3]))})`;
      }
      return `rgb(${r}, ${g}, ${b})`;
    }
    if (nums.length === 1) {
      const gray = Math.max(0, Math.min(255, Math.round(nums[0] * 255)));
      return `rgb(${gray}, ${gray}, ${gray})`;
    }
  }
  return null;
}

const DEFAULT_BACKGROUND = '#0f172a';

/**
 * A colour that is safe to write inside a <style> element. The scene file may be someone else's, and nothing escapes
 * text there: beyond being a colour, it may hold only the characters a colour needs, so no `<`, `;`, `}` or `\\`.
 */
export function isStyleSafeColor(value: string): boolean {
  return isCssColor(value) && /^[#A-Za-z0-9 .,%/()+-]+$/.test(value);
}

/** One line of Markdown, with nothing a renderer would read as HTML or as a new block. */
function oneLine(s: string): string {
  return s.replace(/[<>]/g, '').replace(/\s+/g, ' ').trim();
}

/** Convert Paper.js segments array into an SVG path `d` attribute string. */
export function segmentsToSvgPath(segments: unknown, closed = false): string | null {
  if (!Array.isArray(segments) || segments.length === 0) return null;
  type SegPoint = { x: number; y: number; inX: number; inY: number; outX: number; outY: number };
  const pts: SegPoint[] = [];

  for (const seg of segments) {
    if (Array.isArray(seg) && typeof seg[0] === 'number' && typeof seg[1] === 'number') {
      pts.push({ x: seg[0], y: seg[1], inX: 0, inY: 0, outX: 0, outY: 0 });
    } else if (Array.isArray(seg) && Array.isArray(seg[0])) {
      const pt = seg[0] as number[];
      const hi = Array.isArray(seg[1]) ? (seg[1] as number[]) : [0, 0];
      const ho = Array.isArray(seg[2]) ? (seg[2] as number[]) : [0, 0];
      pts.push({
        x: num(pt[0], 0),
        y: num(pt[1], 0),
        inX: num(hi[0], 0),
        inY: num(hi[1], 0),
        outX: num(ho[0], 0),
        outY: num(ho[1], 0),
      });
    } else if (isObj(seg) && isObj(seg.point)) {
      const pt = seg.point as Record<string, unknown>;
      const hi = isObj(seg.handleIn) ? (seg.handleIn as Record<string, unknown>) : {};
      const ho = isObj(seg.handleOut) ? (seg.handleOut as Record<string, unknown>) : {};
      pts.push({
        x: num(pt.x, 0),
        y: num(pt.y, 0),
        inX: num(hi.x, 0),
        inY: num(hi.y, 0),
        outX: num(ho.x, 0),
        outY: num(ho.y, 0),
      });
    }
  }

  if (!pts.length) return null;
  const parts: string[] = [`M ${roundCoord(pts[0].x)} ${roundCoord(pts[0].y)}`];
  for (let i = 1; i < pts.length; i++) {
    const prev = pts[i - 1];
    const curr = pts[i];
    const hasCurve = prev.outX !== 0 || prev.outY !== 0 || curr.inX !== 0 || curr.inY !== 0;
    if (hasCurve) {
      parts.push(
        `C ${roundCoord(prev.x + prev.outX)} ${roundCoord(prev.y + prev.outY)}, `
        + `${roundCoord(curr.x + curr.inX)} ${roundCoord(curr.y + curr.inY)}, `
        + `${roundCoord(curr.x)} ${roundCoord(curr.y)}`,
      );
    } else {
      parts.push(`L ${roundCoord(curr.x)} ${roundCoord(curr.y)}`);
    }
  }
  if (closed && pts.length > 1) {
    const last = pts[pts.length - 1];
    const first = pts[0];
    if (last.outX !== 0 || last.outY !== 0 || first.inX !== 0 || first.inY !== 0) {
      parts.push(
        `C ${roundCoord(last.x + last.outX)} ${roundCoord(last.y + last.outY)}, `
        + `${roundCoord(first.x + first.inX)} ${roundCoord(first.y + first.inY)}, `
        + `${roundCoord(first.x)} ${roundCoord(first.y)} Z`,
      );
    } else {
      parts.push('Z');
    }
  }
  return parts.join(' ');
}

function mergeKeyframes(
  itemKfRaw: unknown,
  trackKfRaw: unknown,
  easingsFound: Set<string>,
): NormalizedKeyframe[] {
  const map = new Map<number, NormalizedKeyframe>();
  const ingest = (list: unknown): void => {
    if (!Array.isArray(list)) return;
    for (const kf of list) {
      if (!isObj(kf)) continue;
      const t = num(kf.time ?? kf.t, NaN);
      if (!Number.isFinite(t) || t < 0) continue;
      const easing = typeof kf.easing === 'string' && kf.easing.trim() ? kf.easing.trim() : 'linear';
      easingsFound.add(easing);
      const props = isObj(kf.properties) ? { ...kf.properties } : {};
      for (const k of ['x', 'y', 'opacity', 'rotation', 'scale', 'scaleX', 'scaleY', 'fillColor', 'fontSize']) {
        if (k in kf && !(k in props)) props[k] = kf[k];
      }
      if ('fillColor' in props) {
        const c = normalizePaperColor(props.fillColor);
        if (c) props.fillColor = c;
      }
      const prev = map.get(t);
      map.set(t, {
        time: t,
        easing,
        properties: prev ? { ...prev.properties, ...props } : props,
      });
    }
  };
  ingest(itemKfRaw);
  ingest(trackKfRaw);
  return [...map.values()].sort((a, b) => a.time - b.time);
}

/** Parse a `pinepaper.project` document into a normalized intermediate representation for exporters. */
export function extractNormalizedScene(doc: unknown): NormalizedExportScene {
  const canonicalJson = serializeCanonicalProject(doc);
  const canon = JSON.parse(canonicalJson) as Record<string, unknown>;
  const snap = isObj(canon.snapshot) ? canon.snapshot : {};
  const animCfg = isObj(snap.animationConfig) ? snap.animationConfig : {};
  const sceneData = isObj(snap.sceneData) ? snap.sceneData : {};
  const canvasObj = isObj(canon.canvas) ? canon.canvas : (isObj(animCfg.canvasSize) ? animCfg.canvasSize : {});

  const width = num(canvasObj.width, 1920);
  const height = num(canvasObj.height, 1080);
  const fps = Math.max(1, num(animCfg.fps ?? sceneData.fps, 30));
  const duration = Math.max(0.1, num(animCfg.keyframeDuration ?? animCfg.duration ?? sceneData.duration, 5));
  const wantedBackground =
    normalizePaperColor(sceneData.backgroundColor ?? animCfg.backgroundColor ?? canvasObj.backgroundColor);
  const backgroundReplaced = wantedBackground !== null && !isStyleSafeColor(wantedBackground);
  const backgroundColor = wantedBackground === null || backgroundReplaced ? DEFAULT_BACKGROUND : wantedBackground;

  const lock = extractAssetLock(canon);
  const items: NormalizedExportItem[] = [];
  const easingsFound = new Set<string>();
  let scrollAnimations = 0;
  let fxGraphNodes = 0;
  let seq = 0;

  const keyframeTracks = isObj(animCfg.keyframeTracks) ? animCfg.keyframeTracks : {};

  let paperRoot: unknown = snap.paper;
  if (typeof paperRoot === 'string') {
    try {
      paperRoot = JSON.parse(paperRoot);
    } catch {
      paperRoot = null;
    }
  }

  const walkPaper = (node: unknown, parentOffset = { x: 0, y: 0 }): void => {
    if (!node || typeof node !== 'object') return;
    if (Array.isArray(node)) {
      if (node.length === 2 && typeof node[0] === 'string' && isObj(node[1])) {
        visitItem(node[0], node[1], parentOffset);
        return;
      }
      for (const el of node) walkPaper(el, parentOffset);
      return;
    }
    const rec = node as Record<string, unknown>;
    if (typeof rec.className === 'string' || typeof rec.type === 'string') {
      visitItem(String(rec.className || rec.type), rec, parentOffset);
      return;
    }
    if (Array.isArray(rec.layers)) {
      for (const l of rec.layers) walkPaper(l, parentOffset);
    }
    if (Array.isArray(rec.children)) {
      for (const c of rec.children) walkPaper(c, parentOffset);
    }
  };

  const visitItem = (rawClass: string, props: Record<string, unknown>, parentOffset: { x: number; y: number }): void => {
    const cls = rawClass.toLowerCase();
    const data = isObj(props.data) ? props.data : {};

    if (data.fxGraph || data.pipelineNode || cls.includes('webcam') || cls.includes('camera')) {
      fxGraphNodes += 1;
    }

    const matrix = Array.isArray(props.matrix) ? props.matrix : null;
    const tx = matrix && matrix.length >= 6 ? num(matrix[4], 0) : 0;
    const ty = matrix && matrix.length >= 6 ? num(matrix[5], 0) : 0;
    const a = matrix && matrix.length >= 6 ? num(matrix[0], 1) : 1;
    const b = matrix && matrix.length >= 6 ? num(matrix[1], 0) : 0;
    const c = matrix && matrix.length >= 6 ? num(matrix[2], 0) : 0;
    const d = matrix && matrix.length >= 6 ? num(matrix[3], 1) : 1;

    const ptArr = Array.isArray(props.point) ? props.point : (Array.isArray(props.position) ? props.position : null);
    const localX = ptArr ? num(ptArr[0], tx) : tx;
    const localY = ptArr ? num(ptArr[1], ty) : ty;

    if (cls === 'layer' || cls === 'project') {
      if (Array.isArray(props.children)) {
        for (const ch of props.children) walkPaper(ch, parentOffset);
      }
      return;
    }

    if (cls === 'group' && Array.isArray(props.children) && props.children.length > 0 && !data.type) {
      const nextOffset = { x: parentOffset.x + localX, y: parentOffset.y + localY };
      for (const ch of props.children) walkPaper(ch, nextOffset);
      return;
    }

    const id =
      (typeof data.registryId === 'string' && data.registryId)
      || (typeof props.name === 'string' && props.name)
      || (typeof props.id === 'string' && props.id)
      || `item_${++seq}`;

    const dataType = typeof data.type === 'string' ? data.type.toLowerCase() : '';
    const shapeType = typeof props.type === 'string' ? props.type.toLowerCase() : '';
    let kind: NormalizedExportItem['kind'] = 'path';
    if (cls === 'pointtext' || cls === 'text' || dataType === 'text') kind = 'text';
    else if (cls === 'raster' || dataType === 'image') kind = 'image';
    else if (dataType === 'circle' || shapeType === 'circle') kind = 'circle';
    else if (dataType === 'ellipse' || shapeType === 'ellipse') kind = 'ellipse';
    else if (dataType === 'rectangle' || shapeType === 'rectangle') kind = 'rectangle';
    else if (cls === 'group') kind = 'group';

    const sizeArr = Array.isArray(props.size) ? props.size : null;
    const itemWidth = sizeArr ? num(sizeArr[0], num(props.width, 100)) : num(props.width, data.radius ? num(data.radius, 50) * 2 : 100);
    const itemHeight = sizeArr ? num(sizeArr[1], num(props.height, 100)) : num(props.height, data.radius ? num(data.radius, 50) * 2 : 100);
    const radius = num(props.radius ?? data.radius, Math.min(itemWidth, itemHeight) / 2);

    const scaleX = Math.hypot(a, b) || 1;
    const scaleY = Math.hypot(c, d) || 1;
    const rotation = num(props.rotation, (Math.atan2(b, a) * 180) / Math.PI);

    const trackEntry = keyframeTracks[id];
    const trackKeyframes = Array.isArray(trackEntry)
      ? trackEntry
      : isObj(trackEntry) && Array.isArray(trackEntry.keyframes)
        ? trackEntry.keyframes
        : null;
    const keyframes = mergeKeyframes(data.keyframes, trackKeyframes, easingsFound);

    const animType = typeof data.animationType === 'string' && data.animationType ? data.animationType : null;
    let simpleAnimation: NormalizedSimpleAnimation | null = null;
    if (animType && animType !== 'none') {
      if (animType.startsWith('scroll')) scrollAnimations += 1;
      simpleAnimation = {
        type: animType,
        speed: num(data.animationSpeed, 1),
        ...(typeof data.animationIntensity === 'number' ? { intensity: data.animationIntensity } : {}),
      };
    }

    const pathData = kind === 'path' ? segmentsToSvgPath(props.segments, Boolean(props.closed)) : null;

    items.push({
      id,
      kind,
      x: roundCoord(parentOffset.x + localX),
      y: roundCoord(parentOffset.y + localY),
      width: roundCoord(itemWidth),
      height: roundCoord(itemHeight),
      radius: roundCoord(radius),
      rotation: roundCoord(rotation),
      scaleX: roundCoord(num(data.scaleX, scaleX)),
      scaleY: roundCoord(num(data.scaleY, scaleY)),
      opacity: roundCoord(num(props.opacity, 1)),
      fillColor: normalizePaperColor(props.fillColor),
      strokeColor: normalizePaperColor(props.strokeColor),
      strokeWidth: roundCoord(num(props.strokeWidth, 1)),
      content: typeof props.content === 'string' ? props.content : (typeof data.content === 'string' ? data.content : null),
      fontFamily: typeof props.fontFamily === 'string' ? props.fontFamily : null,
      fontSize: roundCoord(num(props.fontSize, 32)),
      fontWeight: typeof props.fontWeight === 'string' || typeof props.fontWeight === 'number' ? props.fontWeight : 'normal',
      source: typeof props.source === 'string' ? props.source : (typeof data.source === 'string' ? data.source : null),
      pathData,
      simpleAnimation,
      keyframes,
    });
  };

  walkPaper(paperRoot);

  const audioTracks: NormalizedAudioTrack[] = [];
  const ingestAudio = (list: unknown, prefix: string): void => {
    if (!Array.isArray(list)) return;
    list.forEach((raw, idx) => {
      if (!isObj(raw)) return;
      audioTracks.push({
        id: (typeof raw.id === 'string' && raw.id) || `${prefix}_${idx}`,
        source:
          (typeof raw.source === 'string' && raw.source)
          || (typeof raw.src === 'string' && raw.src)
          || (typeof raw.url === 'string' && raw.url)
          || null,
        startSec: num(raw.startSec ?? raw.startTime ?? raw.start, 0),
        durationSec: typeof raw.durationSec === 'number' ? raw.durationSec : null,
        volume: num(raw.volume, 1),
        loop: Boolean(raw.loop),
      });
    });
  };
  ingestAudio(animCfg.audioTracks, 'anim_audio');
  ingestAudio(sceneData.audioTracks, 'scene_audio');
  ingestAudio(sceneData.sounds, 'scene_sound');

  const countRecords = (v: unknown): number => {
    if (Array.isArray(v)) return v.length;
    if (isObj(v)) return Object.keys(v).length;
    return 0;
  };

  const hasComponents =
    (isObj(sceneData.components) && Object.keys(sceneData.components).length > 0)
    || (isObj(animCfg.components) && Object.keys(animCfg.components).length > 0);

  return {
    name: typeof canon.name === 'string' ? canon.name : 'PinePaper Scene',
    schemaVersion: typeof canon.schemaVersion === 'string' ? canon.schemaVersion : '1.0.0',
    engineVersion: typeof canon.engineVersion === 'string' ? canon.engineVersion : '0.6.0-beta',
    width,
    height,
    fps,
    duration,
    backgroundColor,
    items,
    audioTracks,
    fonts: lock.fonts,
    diagnostics: {
      easings: [...easingsFound].sort(),
      scrollAnimations,
      hasComponents,
      relationCount: countRecords(snap.relationData),
      rigCount: countRecords(snap.riggingData),
      characterBindingCount: countRecords(snap.characterBindings),
      filterCount: countRecords(snap.filterData),
      connectorCount: countRecords(snap.connectorData),
      mapRegionCount: countRecords(snap.mapRegionColors),
      unserializedHookCount: Array.isArray(canon.unserialized) ? canon.unserialized.length : 0,
      fxGraphNodes,
      backgroundReplaced,
    },
  };
}

/**
 * Produce a machine-readable capability report classifying every detected scene
 * feature as `native`, `approximated`, or `unsupported` for the chosen target.
 */
export function buildCapabilityReport(
  doc: unknown,
  target: ExportTarget,
  existingScene?: NormalizedExportScene,
): CapabilityReport {
  const scene = existingScene ?? extractNormalizedScene(doc);
  const d = scene.diagnostics;
  const features: CapabilityEntry[] = [];
  const warnings: string[] = [];
  if (d.backgroundReplaced) {
    warnings.push(`The scene's background is not a plain CSS colour, so the export uses ${DEFAULT_BACKGROUND}.`);
  }

  const vectorItems = scene.items.filter((i) => i.kind !== 'text' && i.kind !== 'image' && i.kind !== 'group');
  if (vectorItems.length > 0) {
    features.push({
      feature: 'vector-primitives',
      category: 'geometry',
      status: 'native',
      count: vectorItems.length,
      message: `${vectorItems.length} SVG/vector shape(s) map natively to ${target} SVG elements.`,
    });
  }

  const textItems = scene.items.filter((i) => i.kind === 'text');
  if (textItems.length > 0) {
    features.push({
      feature: 'point-text',
      category: 'geometry',
      status: 'native',
      count: textItems.length,
      message: `${textItems.length} text element(s) map natively with pinned font metadata.`,
    });
  }

  const imageItems = scene.items.filter((i) => i.kind === 'image');
  if (imageItems.length > 0) {
    features.push({
      feature: 'raster-images',
      category: 'geometry',
      status: 'native',
      count: imageItems.length,
      message: `${imageItems.length} raster image layer(s) exported directly.`,
    });
  }

  const kfItems = scene.items.filter((i) => i.keyframes.length > 0);
  if (kfItems.length > 0) {
    features.push({
      feature: 'keyframe-tracks',
      category: 'animation',
      status: 'native',
      count: kfItems.length,
      message: `${kfItems.length} item keyframe track(s) compiled to deterministic frame evaluation.`,
    });
  }

  const basicSimple = scene.items.filter((i) => i.simpleAnimation && !i.simpleAnimation.type.startsWith('scroll'));
  if (basicSimple.length > 0) {
    features.push({
      feature: 'simple-animations',
      category: 'animation',
      status: 'native',
      count: basicSimple.length,
      message: `${basicSimple.length} procedural animation preset(s) compiled.`,
    });
  }

  if (scene.audioTracks.length > 0) {
    features.push({
      feature: 'audio-tracks',
      category: 'audio',
      status: 'native',
      count: scene.audioTracks.length,
      message: `${scene.audioTracks.length} audio track(s) wired into timeline metadata.`,
    });
  }

  if (d.hasComponents) {
    features.push({
      feature: 'static-components',
      category: 'geometry',
      status: 'native',
      count: 1,
      message: 'Resolved component instance geometry is preserved in exported items.',
    });
  }

  const customEasings = d.easings.filter((e) => !['linear', 'easein', 'easeout', 'easeinout'].includes(e.toLowerCase()));
  if (customEasings.length > 0) {
    const msg = `Advanced easings (${customEasings.join(', ')}) are approximated using smoothstep/cubic interpolation.`;
    features.push({ feature: 'custom-easings', category: 'animation', status: 'approximated', count: customEasings.length, message: msg });
    warnings.push(msg);
  }

  if (d.scrollAnimations > 0) {
    const msg = `${d.scrollAnimations} scrolling animation(s) approximated using periodic canvas-width translation.`;
    features.push({ feature: 'scroll-animations', category: 'animation', status: 'approximated', count: d.scrollAnimations, message: msg });
    warnings.push(msg);
  }

  if (d.connectorCount > 0) {
    const msg = `${d.connectorCount} diagram connector metadata entries are emitted statically without dynamic port auto-rerouting.`;
    features.push({ feature: 'diagram-connectors', category: 'diagram', status: 'approximated', count: d.connectorCount, message: msg });
    warnings.push(msg);
  }

  if (d.mapRegionCount > 0) {
    const msg = `${d.mapRegionCount} choropleth region style override(s) exported only via baked vector fills.`;
    features.push({ feature: 'map-region-colors', category: 'map', status: 'approximated', count: d.mapRegionCount, message: msg });
    warnings.push(msg);
  }

  if (d.relationCount > 0) {
    const msg = `${d.relationCount} live PinePaper relation constraint(s) (orbit/follow/avoid/physics) are not executed in ${target}; bake keyframes before exporting.`;
    features.push({ feature: 'live-relations', category: 'relation', status: 'unsupported', count: d.relationCount, message: msg });
    warnings.push(msg);
  }

  if (d.rigCount > 0 || d.characterBindingCount > 0) {
    const count = d.rigCount + d.characterBindingCount;
    const msg = `${count} skeletal rig / character binding channel(s) are unsupported in one-way ${target} export; bake vertex keyframes first.`;
    features.push({ feature: 'skeletal-rigging', category: 'rigging', status: 'unsupported', count, message: msg });
    warnings.push(msg);
  }

  if (d.filterCount > 0) {
    const msg = `${d.filterCount} WebGL/shader filter pass(es) in filterData are unsupported in ${target}.`;
    features.push({ feature: 'webgl-filters', category: 'shader', status: 'unsupported', count: d.filterCount, message: msg });
    warnings.push(msg);
  }

  if (d.unserializedHookCount > 0) {
    const msg = `${d.unserializedHookCount} runtime renderHook/frameCallback(s) cannot be serialized into one-way ${target} output.`;
    features.push({ feature: 'unserialized-hooks', category: 'hook', status: 'unsupported', count: d.unserializedHookCount, message: msg });
    warnings.push(msg);
  }

  if (d.fxGraphNodes > 0) {
    const msg = `${d.fxGraphNodes} FX Graph / camera pipeline node(s) require live browser runtime and are omitted.`;
    features.push({ feature: 'fx-graph-nodes', category: 'shader', status: 'unsupported', count: d.fxGraphNodes, message: msg });
    warnings.push(msg);
  }

  features.sort((a, b) => a.feature.localeCompare(b.feature));

  const native = features.filter((f) => f.status === 'native').length;
  const approximated = features.filter((f) => f.status === 'approximated').length;
  const unsupported = features.filter((f) => f.status === 'unsupported').length;
  const total = features.length;
  const fidelityScore = total === 0 ? 100 : Math.round(((native + approximated * 0.6) / total) * 100);

  return {
    kind: 'pinepaper.capability-report',
    version: '1.0.0',
    target,
    schemaVersion: scene.schemaVersion,
    engineVersion: scene.engineVersion,
    summary: { native, approximated, unsupported, total, fidelityScore },
    features,
    warnings,
  };
}

function slugId(raw: string): string {
  const clean = raw.replace(/[^A-Za-z0-9_-]/g, '');
  return clean || 'PinePaperScene';
}

function buildRuntimeEvaluatorLines(): string[] {
  return [
    'function easeValue(easing, u) {',
    "  if (easing === 'easeIn') return u * u;",
    "  if (easing === 'easeOut') return 1 - (1 - u) * (1 - u);",
    "  if (easing === 'easeInOut' || easing === 'spring' || easing === 'overshoot') {",
    '    return u < 0.5 ? 2 * u * u : 1 - Math.pow(-2 * u + 2, 2) / 2;',
    '  }',
    '  return u;',
    '}',
    '',
    'function evalItemAt(item, timeSec, stageW, stageH) {',
    '  let x = item.x;',
    '  let y = item.y;',
    '  let rotation = item.rotation;',
    '  let scaleX = item.scaleX;',
    '  let scaleY = item.scaleY;',
    '  let opacity = item.opacity;',
    '  let fillColor = item.fillColor;',
    '  const kfs = item.keyframes || [];',
    '  if (kfs.length > 0) {',
    '    let prev = kfs[0];',
    '    let next = kfs[kfs.length - 1];',
    '    for (let i = 0; i < kfs.length; i++) {',
    '      if (kfs[i].time <= timeSec) prev = kfs[i];',
    '      if (kfs[i].time >= timeSec) { next = kfs[i]; break; }',
    '    }',
    '    const span = next.time - prev.time;',
    '    const u = span > 0 ? Math.max(0, Math.min(1, (timeSec - prev.time) / span)) : 1;',
    '    const p = easeValue(next.easing || "linear", u);',
    '    const numKeys = ["x", "y", "rotation", "scaleX", "scaleY", "opacity"];',
    '    for (const k of numKeys) {',
    '      const a = typeof prev.properties?.[k] === "number" ? prev.properties[k] : (typeof item[k] === "number" ? item[k] : 0);',
    '      const b = typeof next.properties?.[k] === "number" ? next.properties[k] : a;',
    '      const v = a + (b - a) * p;',
    '      if (k === "x") x = v;',
    '      else if (k === "y") y = v;',
    '      else if (k === "rotation") rotation = v;',
    '      else if (k === "scaleX") scaleX = v;',
    '      else if (k === "scaleY") scaleY = v;',
    '      else if (k === "opacity") opacity = v;',
    '    }',
    '    const cs = next.properties?.scale ?? prev.properties?.scale;',
    '    if (typeof cs === "number") {',
    '      const sa = typeof prev.properties?.scale === "number" ? prev.properties.scale : item.scaleX;',
    '      const sb = typeof next.properties?.scale === "number" ? next.properties.scale : sa;',
    '      const sv = sa + (sb - sa) * p;',
    '      scaleX = sv; scaleY = sv;',
    '    }',
    '    if (typeof next.properties?.fillColor === "string") fillColor = next.properties.fillColor;',
    '  }',
    '  const anim = item.simpleAnimation;',
    '  if (anim) {',
    '    const spd = Number(anim.speed || 1);',
    '    const amp = Number(anim.intensity ?? 0.15);',
    '    if (anim.type === "rotate") rotation += 180 * spd * timeSec;',
    '    else if (anim.type === "pulse") { const f = 1 + Math.sin(timeSec * spd * Math.PI * 2) * amp; scaleX *= f; scaleY *= f; }',
    '    else if (anim.type === "wobble") rotation += Math.sin(timeSec * spd * Math.PI * 2) * 15 * (amp / 0.15);',
    '    else if (anim.type === "bounce") y -= Math.abs(Math.sin(timeSec * spd * Math.PI * 2)) * 24;',
    '    else if (anim.type === "fade") opacity *= 0.5 + 0.5 * Math.cos(timeSec * spd * Math.PI * 2);',
    '    else if (anim.type === "scrollLeft") x = ((x - timeSec * 120 * spd) % stageW + stageW) % stageW;',
    '    else if (anim.type === "scrollRight") x = ((x + timeSec * 120 * spd) % stageW + stageW) % stageW;',
    '    else if (anim.type === "scrollUp") y = ((y - timeSec * 120 * spd) % stageH + stageH) % stageH;',
    '    else if (anim.type === "scrollDown") y = ((y + timeSec * 120 * spd) % stageH + stageH) % stageH;',
    '  }',
    '  return { x, y, rotation, scaleX, scaleY, opacity: Math.max(0, Math.min(1, opacity)), fillColor };',
    '}',
  ];
}

/** Compile a canonical project into a one-way deterministic React TSX composition bundle. */
export function exportToReact(
  doc: unknown,
  opts: { compositionId?: string } = {},
): ExportBundle {
  const scene = extractNormalizedScene(doc);
  const capabilityReport = buildCapabilityReport(doc, 'react', scene);
  const compId = slugId(opts.compositionId || scene.name || 'PinePaperScene');
  const durationInFrames = Math.max(1, Math.round(scene.duration * scene.fps));
  const hasAudio = scene.audioTracks.some((t) => Boolean(t.source));

  const pkgJson = {
    name: `pinepaper-react-${compId.toLowerCase()}`,
    version: '1.0.0',
    private: true,
    dependencies: {
      react: '^18.3.1',
      'react-dom': '^18.3.1',
    },
    devDependencies: {
      '@types/react': '^18.3.0',
      typescript: '^5.5.0',
    },
  };

  const tsConfig = {
    compilerOptions: {
      target: 'ES2022',
      module: 'ESNext',
      moduleResolution: 'bundler',
      jsx: 'react-jsx',
      strict: true,
      esModuleInterop: true,
      skipLibCheck: true,
    },
    include: ['src'],
  };

  const indexTs = [
    "export { COMPOSITION_META, PinePaperComposition } from './Composition';",
    "export { PinePaperScene, SCENE_META, SCENE_ITEMS } from './Scene';",
    '',
  ].join('\n');

  const compositionTsx = [
    "import React from 'react';",
    "import { PinePaperScene } from './Scene';",
    '',
    'export const COMPOSITION_META = {',
    `  id: ${jsLiteral(compId)},`,
    `  durationInFrames: ${durationInFrames},`,
    `  fps: ${scene.fps},`,
    `  durationSec: ${scene.duration},`,
    `  width: ${Math.round(scene.width)},`,
    `  height: ${Math.round(scene.height)},`,
    '} as const;',
    '',
    'export interface PinePaperCompositionProps {',
    '  frame?: number;',
    '  timeSec?: number;',
    '  fps?: number;',
    '}',
    '',
    'export const PinePaperComposition: React.FC<PinePaperCompositionProps> = ({',
    '  frame = 0,',
    '  timeSec,',
    '  fps = COMPOSITION_META.fps,',
    '}) => {',
    '  const resolvedTime = typeof timeSec === "number" ? timeSec : frame / Math.max(1, fps);',
    '  return <PinePaperScene timeSec={resolvedTime} />;',
    '};',
    '',
  ].join('\n');

  const sceneHeaderJson = jsLiteral({
    name: scene.name,
    width: scene.width,
    height: scene.height,
    fps: scene.fps,
    duration: scene.duration,
    backgroundColor: scene.backgroundColor,
    audioTracks: scene.audioTracks,
  }, 2);

  const audioJsx = hasAudio
    ? [
        '      {SCENE_META.audioTracks.filter((a) => Boolean(a.source)).map((track) => (',
        '        <audio',
        '          key={track.id}',
        '          src={track.source!}',
        '          data-start-sec={track.startSec}',
        '          loop={track.loop}',
        '        />',
        '      ))}',
      ]
    : [];

  const sceneTsx = [
    "import React from 'react';",
    '',
    `export const SCENE_META = ${sceneHeaderJson} as const;`,
    '',
    'export const SCENE_ITEMS = [',
    ...scene.items.map((it) => `  ${jsLiteral(it)},`),
    '];',
    '',
    ...buildRuntimeEvaluatorLines(),
    '',
    'export interface PinePaperSceneProps {',
    '  timeSec?: number;',
    '  frame?: number;',
    '}',
    '',
    'export const PinePaperScene: React.FC<PinePaperSceneProps> = ({ timeSec, frame = 0 }) => {',
    '  const t = typeof timeSec === "number" ? timeSec : frame / Math.max(1, SCENE_META.fps);',
    '  return (',
    '    <div',
    '      style={{',
    '        width: SCENE_META.width,',
    '        height: SCENE_META.height,',
    '        backgroundColor: SCENE_META.backgroundColor,',
    '        overflow: "hidden",',
    '      }}',
    '    >',
    '      <svg',
    '        width={SCENE_META.width}',
    '        height={SCENE_META.height}',
    '        viewBox={`0 0 ${SCENE_META.width} ${SCENE_META.height}`}',
    '      >',
    '        {SCENE_ITEMS.map((item) => {',
    '          const st = evalItemAt(item, t, SCENE_META.width, SCENE_META.height);',
    '          const tf = `translate(${st.x} ${st.y}) rotate(${st.rotation}) scale(${st.scaleX} ${st.scaleY})`;',
    "          if (item.kind === 'text') {",
    '            return (',
    '              <text key={item.id} transform={tf} opacity={st.opacity}',
    '                fill={st.fillColor || "#ffffff"} fontFamily={item.fontFamily || "sans-serif"}',
    '                fontSize={item.fontSize} textAnchor="middle" dominantBaseline="central">',
    '                {item.content || ""}',
    '              </text>',
    '            );',
    '          }',
    "          if (item.kind === 'circle') {",
    '            return (',
    '              <circle key={item.id} cx={0} cy={0} r={item.radius} transform={tf}',
    '                opacity={st.opacity} fill={st.fillColor || "none"}',
    '                stroke={item.strokeColor || "none"} strokeWidth={item.strokeWidth} />',
    '            );',
    '          }',
    "          if (item.kind === 'rectangle') {",
    '            return (',
    '              <rect key={item.id} x={-item.width / 2} y={-item.height / 2}',
    '                width={item.width} height={item.height} transform={tf}',
    '                opacity={st.opacity} fill={st.fillColor || "none"}',
    '                stroke={item.strokeColor || "none"} strokeWidth={item.strokeWidth} />',
    '            );',
    '          }',
    "          if (item.kind === 'image' && item.source) {",
    '            return (',
    '              <image key={item.id} href={item.source} x={-item.width / 2} y={-item.height / 2}',
    '                width={item.width} height={item.height} transform={tf} opacity={st.opacity} />',
    '            );',
    '          }',
    '          return (',
    '            <path key={item.id} d={item.pathData || "M 0 0"} transform={tf}',
    '              opacity={st.opacity} fill={st.fillColor || "none"}',
    '              stroke={item.strokeColor || "none"} strokeWidth={item.strokeWidth} />',
    '          );',
    '        })}',
    '      </svg>',
    ...audioJsx,
    '    </div>',
    '  );',
    '};',
    '',
  ].join('\n');

  const readme = [
    `# ${oneLine(scene.name)} (React TSX Export)`,
    '',
    'Generated via `pinepaper-mcp export --target react` (one-way deterministic Scene IR export).',
    '',
    `- Composition ID: \`${compId}\``,
    `- Resolution: ${Math.round(scene.width)}x${Math.round(scene.height)} @ ${scene.fps} fps (${scene.duration}s / ${durationInFrames} frames)`,
    `- Fidelity Score: ${capabilityReport.summary.fidelityScore}/100`,
    '',
    'See `capability-report.json` for native, approximated, and unsupported feature details.',
    '',
  ].join('\n');

  const files: Record<string, string> = {
    'README.md': readme,
    'capability-report.json': `${JSON.stringify(capabilityReport, null, 2)}\n`,
    'package.json': `${JSON.stringify(pkgJson, null, 2)}\n`,
    'src/Composition.tsx': compositionTsx,
    'src/Scene.tsx': sceneTsx,
    'src/index.ts': indexTs,
    'tsconfig.json': `${JSON.stringify(tsConfig, null, 2)}\n`,
  };

  return { target: 'react', files, capabilityReport, scene };
}

function escapeHtmlAttr(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

/** Compile a canonical project into a one-way deterministic HTML5/SVG + JS timeline bundle. */
export function exportToHtml(
  doc: unknown,
  opts: { title?: string } = {},
): ExportBundle {
  const scene = extractNormalizedScene(doc);
  const capabilityReport = buildCapabilityReport(doc, 'html', scene);
  const title = opts.title || scene.name || 'PinePaper Composition';

  const config = {
    kind: 'pinepaper.html-composition',
    version: '1.0.0',
    title,
    width: Math.round(scene.width),
    height: Math.round(scene.height),
    fps: scene.fps,
    duration: scene.duration,
    entry: 'index.html',
    fonts: scene.fonts.map((f) => f.family),
    audioTracks: scene.audioTracks,
  };

  const svgElements: string[] = [];
  for (const item of scene.items) {
    const tf = `translate(${item.x} ${item.y}) rotate(${item.rotation}) scale(${item.scaleX} ${item.scaleY})`;
    const common =
      `data-item-id="${escapeHtmlAttr(item.id)}" transform="${tf}" opacity="${item.opacity}"`;
    if (item.kind === 'text') {
      svgElements.push(
        `      <text ${common} fill="${escapeHtmlAttr(item.fillColor || '#ffffff')}" `
        + `font-family="${escapeHtmlAttr(item.fontFamily || 'sans-serif')}" font-size="${item.fontSize}" `
        + `text-anchor="middle" dominant-baseline="central">${escapeHtmlAttr(item.content || '')}</text>`,
      );
    } else if (item.kind === 'circle') {
      svgElements.push(
        `      <circle ${common} cx="0" cy="0" r="${item.radius}" `
        + `fill="${escapeHtmlAttr(item.fillColor || 'none')}" `
        + `stroke="${escapeHtmlAttr(item.strokeColor || 'none')}" stroke-width="${item.strokeWidth}" />`,
      );
    } else if (item.kind === 'rectangle') {
      svgElements.push(
        `      <rect ${common} x="${-item.width / 2}" y="${-item.height / 2}" `
        + `width="${item.width}" height="${item.height}" `
        + `fill="${escapeHtmlAttr(item.fillColor || 'none')}" `
        + `stroke="${escapeHtmlAttr(item.strokeColor || 'none')}" stroke-width="${item.strokeWidth}" />`,
      );
    } else if (item.kind === 'image' && item.source) {
      svgElements.push(
        `      <image ${common} href="${escapeHtmlAttr(item.source)}" x="${-item.width / 2}" `
        + `y="${-item.height / 2}" width="${item.width}" height="${item.height}" />`,
      );
    } else {
      svgElements.push(
        `      <path ${common} d="${escapeHtmlAttr(item.pathData || 'M 0 0')}" `
        + `fill="${escapeHtmlAttr(item.fillColor || 'none')}" `
        + `stroke="${escapeHtmlAttr(item.strokeColor || 'none')}" stroke-width="${item.strokeWidth}" />`,
      );
    }
  }

  const indexHtml = [
    '<!DOCTYPE html>',
    '<html lang="en">',
    '<head>',
    '  <meta charset="UTF-8" />',
    `  <title>${escapeHtmlAttr(title)}</title>`,
    '  <style>',
    '    html, body { margin: 0; padding: 0; overflow: hidden; }',
    `    #stage { width: ${Math.round(scene.width)}px; height: ${Math.round(scene.height)}px; background: ${scene.backgroundColor}; }`,
    '  </style>',
    '</head>',
    '<body>',
    `  <div id="stage" data-start="0" data-duration="${scene.duration}" data-fps="${scene.fps}">`,
    `    <svg id="pinepaper-stage" width="${Math.round(scene.width)}" height="${Math.round(scene.height)}" viewBox="0 0 ${Math.round(scene.width)} ${Math.round(scene.height)}">`,
    ...svgElements,
    '    </svg>',
    '  </div>',
    '  <script src="./timeline.js"></script>',
    '</body>',
    '</html>',
    '',
  ].join('\n');

  const timelineJs = [
    'const SCENE_META = {',
    `  width: ${Math.round(scene.width)},`,
    `  height: ${Math.round(scene.height)},`,
    `  fps: ${scene.fps},`,
    `  duration: ${scene.duration},`,
    '};',
    '',
    'const SCENE_ITEMS = [',
    ...scene.items.map((it) => `  ${jsLiteral(it)},`),
    '];',
    '',
    ...buildRuntimeEvaluatorLines(),
    '',
    'function renderAtTime(timeSec) {',
    '  const t = Math.max(0, Number(timeSec) || 0);',
    '  const out = {};',
    '  const hasDoc = typeof document !== "undefined" && document !== null;',
    '  const elements = new Map();',
    '  if (hasDoc) for (const el of document.querySelectorAll("[data-item-id]")) {',
    '    const id = el.getAttribute("data-item-id");',
    '    if (!elements.has(id)) elements.set(id, el);',
    '  }',
    '  for (const item of SCENE_ITEMS) {',
    '    const st = evalItemAt(item, t, SCENE_META.width, SCENE_META.height);',
    '    out[item.id] = st;',
    '    if (hasDoc) {',
    '      const el = elements.get(item.id);',
    '      if (el) {',
    '        el.setAttribute("transform", `translate(${st.x} ${st.y}) rotate(${st.rotation}) scale(${st.scaleX} ${st.scaleY})`);',
    '        el.setAttribute("opacity", String(st.opacity));',
    '        if (st.fillColor) el.setAttribute("fill", st.fillColor);',
    '      }',
    '    }',
    '  }',
    '  return out;',
    '}',
    '',
    'renderAtTime(0);',
    'if (typeof window !== "undefined") window.__pinepaperSeek = renderAtTime;',
    'globalThis.__pinepaperTimeline = { renderAtTime, scene: SCENE_META, items: SCENE_ITEMS };',
    '',
  ].join('\n');

  const readme = [
    `# ${oneLine(title)} (HTML5/SVG Timeline Export)`,
    '',
    'Generated via `pinepaper-mcp export --target html` (one-way deterministic Scene IR export).',
    '',
    `- Dimensions: ${Math.round(scene.width)}x${Math.round(scene.height)} @ ${scene.fps} fps (${scene.duration}s)`,
    `- Fidelity Score: ${capabilityReport.summary.fidelityScore}/100`,
    '',
    'Open `index.html` or drive playback deterministically with `window.__pinepaperSeek(timeSec)`.',
    '',
  ].join('\n');

  const files: Record<string, string> = {
    'README.md': readme,
    'capability-report.json': `${JSON.stringify(capabilityReport, null, 2)}\n`,
    'composition.config.json': `${JSON.stringify(config, null, 2)}\n`,
    'index.html': indexHtml,
    'timeline.js': timelineJs,
  };

  return { target: 'html', files, capabilityReport, scene };
}

/** Dispatch one-way export for `react` or `html`. */
export function exportCanonicalProject(
  doc: unknown,
  target: ExportTarget,
  opts: { compositionId?: string; title?: string } = {},
): ExportBundle {
  if (target === 'react') return exportToReact(doc, { compositionId: opts.compositionId });
  if (target === 'html') return exportToHtml(doc, { title: opts.title });
  throw new Error(`Unsupported export target "${String(target)}". Expected "react" or "html".`);
}

/** Write all exported files safely inside `outDir`. */
export function writeExportBundle(outDir: string, bundle: ExportBundle): string[] {
  const root = resolve(outDir);
  mkdirSync(root, { recursive: true });
  const written: string[] = [];
  for (const rel of Object.keys(bundle.files).sort()) {
    if (!rel || rel.includes('\0') || rel.includes('\\') || isAbsolute(rel)) {
      throw new Error(`Unsafe export path "${rel}".`);
    }
    const parts = rel.split('/');
    if (parts.some((p) => p === '' || p === '.' || p === '..')) {
      throw new Error(`Path traversal rejected for export file "${rel}".`);
    }
    const confined = confineManifestPath(root, rel, 'export bundle file');
    if (!confined.ok) throw new Error(confined.error);
    const full = join(root, rel);
    mkdirSync(dirname(full), { recursive: true });
    writeFileSync(full, bundle.files[rel], 'utf-8');
    written.push(full);
  }
  return written;
}
