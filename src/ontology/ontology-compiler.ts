/**
 * OntologyCompiler — the reverse of DesignGraph.
 *
 * Ported from FxTool/js/ontology/OntologyCompiler.js to typed TypeScript. Compiles
 * a pp:-namespaced JSON-LD document (typed nodes + structural edges like pp:onTopOf)
 * into a scene document `{ items, relations }` plus an op list the MCP can emit as
 * app.create / app.addRelation calls — so "author an ontology, get a design" holds
 * without a FxTool round-trip. Only ROOT nodes get absolute coordinates; every other
 * node's position is DERIVED at runtime from its structural relations.
 *
 *   const { scene, ops, diagnostics } = new OntologyCompiler().compile(doc);
 *
 * Kept bit-faithful to FxTool's compiler (same root placement, same diagnostics)
 * so extract(compile(O)) round-trips O's typed structural edges.
 */

import { ITEM_TYPE_MAP, RELATION_TYPE_MAP } from './vocabulary.js';

const STRUCTURAL_RELATIONS = new Set(['on_top_of', 'below', 'beside', 'inside', 'centered_on', 'aligned_with']);

// Type → default geometry. Overridable via new OntologyCompiler({ defaultGeometry }).
const DEFAULT_GEOMETRY: Record<string, { width: number; height: number }> = {
  rectangle: { width: 100, height: 100 },
  circle: { width: 100, height: 100 },
  ellipse: { width: 100, height: 100 },
  triangle: { width: 100, height: 100 },
  star: { width: 100, height: 100 },
  polygon: { width: 100, height: 100 },
  line: { width: 100, height: 2 },
  text: { width: 200, height: 40 },
  image: { width: 200, height: 200 },
  group: { width: 100, height: 100 },
};
const FALLBACK_GEOMETRY = { width: 100, height: 100 };

// Inverse maps (pp:IRI → runtime). ITEM_TYPE_MAP is not injective; the FIRST runtime
// key for each IRI wins as the canonical inverse (matches FxTool).
const INV_ITEM_TYPE: Record<string, string> = {};
for (const [rt, pp] of Object.entries(ITEM_TYPE_MAP)) if (!(pp in INV_ITEM_TYPE)) INV_ITEM_TYPE[pp] = rt;
const INV_RELATION_TYPE: Record<string, string> = {};
for (const [rt, pp] of Object.entries(RELATION_TYPE_MAP)) INV_RELATION_TYPE[pp] = rt;

const stripNodePrefix = (iri: unknown): unknown => (typeof iri === 'string' ? iri.replace(/^pp:node\//, '') : iri);
const num = (v: unknown): number | undefined => (typeof v === 'number' && Number.isFinite(v) ? v : undefined);

export type CompileSeverity = 'info' | 'warning' | 'error';
export interface CompileDiagnostic {
  severity: CompileSeverity;
  code: string;
  message: string;
  node?: string;
}
export interface CompiledItem {
  id: string;
  type: string;
  width: number;
  height: number;
  x?: number;
  y?: number;
}
export interface CompiledRelation {
  from: string;
  to: string | null;
  type: string;
  params: Record<string, unknown>;
}
export type CompiledOp =
  | ({ op: 'create' } & CompiledItem)
  | { op: 'addRelation'; from: string; to: string | null; relation: string; params: Record<string, unknown> };
export interface CompileResult {
  scene: { items: CompiledItem[]; relations: CompiledRelation[] };
  ops: CompiledOp[];
  diagnostics: CompileDiagnostic[];
}

interface ParsedNode {
  id: string;
  ppType: unknown;
  runtimeType: string;
  detected: boolean;
  geom: { width?: number; height?: number; x?: number; y?: number };
}

export interface OntologyCompilerOptions {
  canvas?: { width: number; height: number };
  defaultGeometry?: Record<string, { width: number; height: number }>;
}

export class OntologyCompiler {
  private canvas: { width: number; height: number };
  private defaultGeometry: Record<string, { width: number; height: number }>;

  constructor(opts: OntologyCompilerOptions = {}) {
    this.canvas = opts.canvas || { width: 1080, height: 1080 };
    this.defaultGeometry = { ...DEFAULT_GEOMETRY, ...(opts.defaultGeometry || {}) };
  }

  compile(doc: any): CompileResult {
    const diagnostics: CompileDiagnostic[] = [];
    const diag = (severity: CompileSeverity, code: string, message: string, extra?: { node?: string }) =>
      diagnostics.push({ severity, code, message, ...(extra || {}) });
    doc = doc || {};

    const nodes = this._readNodes(doc, diag);
    const edges = this._readEdges(doc, nodes, diag);
    const positions = this._placeRoots(nodes, edges, diag);

    const items: CompiledItem[] = [];
    for (const [id, n] of nodes) {
      const g = this.defaultGeometry[n.runtimeType] || FALLBACK_GEOMETRY;
      const item: CompiledItem = {
        id,
        type: n.runtimeType,
        width: n.geom.width != null ? n.geom.width : g.width,
        height: n.geom.height != null ? n.geom.height : g.height,
      };
      const pos = (n.geom.x != null && n.geom.y != null) ? { x: n.geom.x, y: n.geom.y } : positions.get(id);
      if (pos) { item.x = pos.x; item.y = pos.y; }
      items.push(item);
    }
    const relations: CompiledRelation[] = edges.map((e) => ({ from: e.from, to: e.to, type: e.type, params: e.params }));

    const ops: CompiledOp[] = [];
    for (const it of items) ops.push({ op: 'create', ...it });
    for (const r of relations) ops.push({ op: 'addRelation', from: r.from, to: r.to, relation: r.type, params: r.params });

    return { scene: { items, relations }, ops, diagnostics };
  }

  private _readNodes(doc: any, diag: (s: CompileSeverity, c: string, m: string, e?: { node?: string }) => void): Map<string, ParsedNode> {
    const raw = doc['pp:nodes'] || doc.nodes || (Array.isArray(doc['@graph']) ? doc['@graph'] : []);
    const nodes = new Map<string, ParsedNode>();
    for (const n of (raw || [])) {
      const id = stripNodePrefix(n['@id'] != null ? n['@id'] : n.id) as string | undefined;
      if (id == null) { diag('warning', 'NODE_NO_ID', 'node without @id/id skipped'); continue; }
      const ppType = n['@type'] || n.type;
      let runtimeType = INV_ITEM_TYPE[ppType];
      let detected = false;
      if (!runtimeType) {
        if (typeof ppType === 'string' && ppType.startsWith('pp:Detected')) {
          runtimeType = 'rectangle'; detected = true;
          diag('info', 'DETECTED_PLACEHOLDER', `detected class "${ppType}" → rectangle placeholder`, { node: id });
        } else {
          runtimeType = 'rectangle';
          diag('warning', 'UNKNOWN_TYPE', `unknown @type "${ppType}" for node "${id}" → rectangle`, { node: id });
        }
      }
      const geom: ParsedNode['geom'] = {};
      const w = num(n['pp:width'] != null ? n['pp:width'] : n.width);
      const h = num(n['pp:height'] != null ? n['pp:height'] : n.height);
      const x = num(n['pp:x'] != null ? n['pp:x'] : n.x);
      const y = num(n['pp:y'] != null ? n['pp:y'] : n.y);
      if (w != null) geom.width = w;
      if (h != null) geom.height = h;
      if (x != null) geom.x = x;
      if (y != null) geom.y = y;
      nodes.set(id, { id, ppType, runtimeType, detected, geom });
    }
    return nodes;
  }

  private _readEdges(doc: any, nodes: Map<string, ParsedNode>, diag: (s: CompileSeverity, c: string, m: string) => void): CompiledRelation[] {
    const edges: CompiledRelation[] = [];
    const seen = new Set<string>();
    const add = (from: string, to: string | null, type: string, params?: Record<string, unknown>) => {
      const k = `${from} ${to} ${type}`;
      if (seen.has(k)) return;
      seen.add(k);
      edges.push({ from, to, type, params: params || {} });
    };

    for (const e of (doc['pp:edges'] || doc.edges || [])) {
      const ppType = e['@type'] || e.type;
      let rel = INV_RELATION_TYPE[ppType];
      if (!rel && RELATION_TYPE_MAP[ppType]) rel = ppType; // tolerate a runtime name given directly
      if (!rel) { diag('warning', 'UNKNOWN_EDGE', `unknown edge type "${ppType}" skipped`); continue; }
      const from = stripNodePrefix(e['pp:source'] || e.source || e.from) as string;
      const to = stripNodePrefix(e['pp:target'] != null ? e['pp:target'] : (e.target != null ? e.target : e.to)) as string | null;
      if (!nodes.has(from)) { diag('warning', 'EDGE_BAD_SOURCE', `edge "${ppType}" source "${from}" is not a node; skipped`); continue; }
      if (to != null && !nodes.has(to)) { diag('warning', 'EDGE_BAD_TARGET', `edge "${ppType}" target "${to}" is not a node; skipped`); continue; }
      add(from, to, rel, e['pp:params'] || e.params || {});
    }

    // Inline: a node property whose key is a pp: relation IRI.
    for (const n of (doc['pp:nodes'] || doc.nodes || [])) {
      const from = stripNodePrefix(n['@id'] != null ? n['@id'] : n.id) as string;
      if (!nodes.has(from)) continue;
      for (const key of Object.keys(n)) {
        const rel = INV_RELATION_TYPE[key];
        if (!rel) continue;
        const vals = Array.isArray(n[key]) ? n[key] : [n[key]];
        for (const v of vals) {
          const to = stripNodePrefix(typeof v === 'string' ? v : (v && (v['@id'] || v.id || v.target))) as string | null;
          let params: Record<string, unknown> = {};
          if (v && typeof v === 'object') {
            params = v.params || v['pp:params'] ||
              Object.fromEntries(Object.entries(v).filter(([k]) => !k.startsWith('@') && k !== 'id' && k !== 'target'));
          }
          if (to != null && nodes.has(to)) add(from, to, rel, params);
          else diag('warning', 'EDGE_BAD_REF', `inline "${key}" ${from}→${to} skipped (target not a node)`);
        }
      }
    }
    return edges;
  }

  /**
   * Root placement: connected components over structural edges; a ROOT is a node
   * never the SOURCE of a structural relation. Components tile the canvas row-major;
   * each component's roots get its cell center. Non-roots get NO position (derived).
   */
  private _placeRoots(nodes: Map<string, ParsedNode>, edges: CompiledRelation[], diag: (s: CompileSeverity, c: string, m: string) => void): Map<string, { x: number; y: number }> {
    const placedSources = new Set(edges.filter((e) => STRUCTURAL_RELATIONS.has(e.type)).map((e) => e.from));
    const adj = new Map<string, Set<string>>();
    for (const id of nodes.keys()) adj.set(id, new Set());
    for (const e of edges) {
      if (!STRUCTURAL_RELATIONS.has(e.type) || e.to == null) continue;
      adj.get(e.from)!.add(e.to);
      adj.get(e.to)!.add(e.from);
    }
    const components: string[][] = [];
    const seen = new Set<string>();
    for (const id of nodes.keys()) {
      if (seen.has(id)) continue;
      const members: string[] = [];
      const stack = [id];
      while (stack.length) {
        const nId = stack.pop()!;
        if (seen.has(nId)) continue;
        seen.add(nId);
        members.push(nId);
        for (const m of adj.get(nId)!) if (!seen.has(m)) stack.push(m);
      }
      components.push(members);
    }

    const cols = Math.max(1, Math.ceil(Math.sqrt(components.length)));
    const rows = Math.max(1, Math.ceil(components.length / cols));
    const cellW = this.canvas.width / cols;
    const cellH = this.canvas.height / rows;
    const positions = new Map<string, { x: number; y: number }>();
    components.forEach((members, k) => {
      const col = k % cols;
      const row = Math.floor(k / cols);
      const cx = cellW * (col + 0.5);
      const cy = cellH * (row + 0.5);
      let roots = members.filter((m) => !placedSources.has(m));
      if (roots.length === 0) {
        roots = [members[0]]; // cyclic component — no natural root
        diag('warning', 'NO_ROOT', `component [${members.join(', ')}] has no root (cycle); "${members[0]}" pinned`);
      }
      roots.forEach((r, i) => {
        positions.set(r, { x: Math.round(cx + (i - (roots.length - 1) / 2) * 40), y: Math.round(cy) });
      });
    });
    return positions;
  }
}

// =============================================================================
// Component-Driven Design-Graph Register, WCAG Contrast & Layout Solver
// =============================================================================

export type DesignRegisterName = 'editorial_light' | 'editorial_dark' | 'technical' | 'minimal' | 'ambient';
export type DesignSlotName = 'header' | 'left' | 'right' | 'main' | 'footer';
export type DesignLayoutRelationType = 'below' | 'beside' | 'inside' | 'centered_on';

export interface DesignPaletteTokens {
  bg: string;
  surface: string;
  surfaceAlt: string;
  text: string;
  muted: string;
  accent: string;
  accent2: string;
  border: string;
}

export interface DesignTypographyTokens {
  fontFamily: string;
  displayFontFamily: string;
  heroSize: number;
  titleSize: number;
  bodySize: number;
  labelSize: number;
}

export interface DesignMotionCadence {
  enterEnd: number;
  heroStart: number;
  heroEnd: number;
  sustainStart: number;
  sustainEnd: number;
  duration: number;
}

export interface ResolvedDesignRegister {
  register: DesignRegisterName;
  isDarkCanvas: boolean;
  palette: DesignPaletteTokens;
  typography: DesignTypographyTokens;
  motionCadence: DesignMotionCadence;
  margin: number;
  gap: number;
  contrast: {
    textOnBg: number;
    textOnSurface: number;
    mutedOnSurface: number;
  };
}

export function parseColorRgb(raw: string): [number, number, number] | null {
  const s = String(raw || '').trim();
  const h6 = /#([0-9a-f]{6})\b/i.exec(s);
  if (h6) {
    const h = h6[1]!;
    return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
  }
  const h3 = /#([0-9a-f]{3})\b/i.exec(s);
  if (h3) {
    const h = h3[1]!;
    return [parseInt(h[0]! + h[0]!, 16), parseInt(h[1]! + h[1]!, 16), parseInt(h[2]! + h[2]!, 16)];
  }
  const rgbM = /\brgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)/i.exec(s);
  if (rgbM) {
    return [
      Math.max(0, Math.min(255, Math.round(Number(rgbM[1])))),
      Math.max(0, Math.min(255, Math.round(Number(rgbM[2])))),
      Math.max(0, Math.min(255, Math.round(Number(rgbM[3])))),
    ];
  }
  return null;
}

export function srgbRelativeLuminance(rgb: [number, number, number]): number {
  const chan = (c: number) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * chan(rgb[0]) + 0.7152 * chan(rgb[1]) + 0.0722 * chan(rgb[2]);
}

export function wcagContrastRatio(fg: string, bg: string): number {
  const f = parseColorRgb(fg);
  const b = parseColorRgb(bg);
  if (!f || !b) return 7; // non-hex/gradient tokens are assumed pre-calibrated unless explicitly parsable
  const l1 = srgbRelativeLuminance(f);
  const l2 = srgbRelativeLuminance(b);
  const hi = Math.max(l1, l2);
  const lo = Math.min(l1, l2);
  return Number(((hi + 0.05) / (lo + 0.05)).toFixed(2));
}

export function ensureWcagAAContrast(fg: string, bg: string, minRatio = 4.5): string {
  const ratio = wcagContrastRatio(fg, bg);
  if (ratio >= minRatio) return fg;
  const b = parseColorRgb(bg);
  const bgLum = b ? srgbRelativeLuminance(b) : 0.1;
  const darkInk = '#18181b';
  const lightInk = '#f8fafc';
  if (bgLum >= 0.45) {
    return wcagContrastRatio(fg, bg) >= minRatio ? fg : darkInk;
  }
  return wcagContrastRatio(fg, bg) >= minRatio ? fg : lightInk;
}

const REGISTER_DEFAULTS: Record<DesignRegisterName, { isDark: boolean; palette: DesignPaletteTokens; typography: DesignTypographyTokens; margin: number; gap: number }> = {
  editorial_light: {
    isDark: false,
    palette: {
      bg: '#faf7f2',
      surface: '#f3efe6',
      surfaceAlt: '#ffffff',
      text: '#18181b',
      muted: '#52525b',
      accent: '#115e59',
      accent2: '#92400e',
      border: '#d6d3d1',
    },
    typography: {
      fontFamily: 'Inter, sans-serif',
      displayFontFamily: 'Inter, sans-serif',
      heroSize: 44,
      titleSize: 32,
      bodySize: 20,
      labelSize: 13,
    },
    margin: 48,
    gap: 24,
  },
  editorial_dark: {
    isDark: true,
    palette: {
      bg: '#0b1120',
      surface: '#111827',
      surfaceAlt: '#1e293b',
      text: '#f8fafc',
      muted: '#94a3b8',
      accent: '#38bdf8',
      accent2: '#34d399',
      border: 'rgba(148,163,184,0.24)',
    },
    typography: {
      fontFamily: 'Inter, sans-serif',
      displayFontFamily: 'Inter, sans-serif',
      heroSize: 44,
      titleSize: 32,
      bodySize: 20,
      labelSize: 13,
    },
    margin: 48,
    gap: 24,
  },
  technical: {
    isDark: true,
    palette: {
      bg: '#090e1a',
      surface: '#0f172a',
      surfaceAlt: '#1e293b',
      text: '#f8fafc',
      muted: '#94a3b8',
      accent: '#22d3ee',
      accent2: '#f97316',
      border: '#334155',
    },
    typography: {
      fontFamily: 'Inter, sans-serif',
      displayFontFamily: 'Inter, sans-serif',
      heroSize: 42,
      titleSize: 28,
      bodySize: 18,
      labelSize: 13,
    },
    margin: 44,
    gap: 20,
  },
  minimal: {
    isDark: false,
    palette: {
      bg: '#f8f8f6',
      surface: '#ffffff',
      surfaceAlt: '#f1f1ed',
      text: '#111827',
      muted: '#52525b',
      accent: '#1d4ed8',
      accent2: '#0f766e',
      border: '#e5e7eb',
    },
    typography: {
      fontFamily: 'Inter, sans-serif',
      displayFontFamily: 'Inter, sans-serif',
      heroSize: 44,
      titleSize: 30,
      bodySize: 20,
      labelSize: 13,
    },
    margin: 48,
    gap: 24,
  },
  ambient: {
    isDark: true,
    palette: {
      bg: '#070b14',
      surface: '#0f172a',
      surfaceAlt: '#131c31',
      text: '#f8fafc',
      muted: '#cbd5e1',
      accent: '#38bdf8',
      accent2: '#a78bfa',
      border: 'rgba(148,163,184,0.18)',
    },
    typography: {
      fontFamily: 'Inter, sans-serif',
      displayFontFamily: 'Inter, sans-serif',
      heroSize: 44,
      titleSize: 30,
      bodySize: 18,
      labelSize: 13,
    },
    margin: 48,
    gap: 24,
  },
};

export function resolveDesignRegister(opts: {
  register?: string;
  palette?: Partial<DesignPaletteTokens>;
  typography?: Partial<DesignTypographyTokens>;
  motionCadence?: string | Partial<DesignMotionCadence>;
  margin?: number;
  gap?: number;
  duration?: number;
  canvasBg?: string;
} = {}): ResolvedDesignRegister {
  const validRegisters = new Set<DesignRegisterName>(['editorial_light', 'editorial_dark', 'technical', 'minimal', 'ambient']);
  let regName: DesignRegisterName = validRegisters.has(opts.register as DesignRegisterName)
    ? (opts.register as DesignRegisterName)
    : 'editorial_light';

  if (!opts.register && opts.canvasBg) {
    const rgb = parseColorRgb(opts.canvasBg);
    if (rgb && srgbRelativeLuminance(rgb) < 0.45) {
      regName = 'editorial_dark';
    }
  }

  const base = REGISTER_DEFAULTS[regName];
  const rawPal = { ...base.palette, ...(opts.palette || {}) };
  if (!opts.palette?.bg && opts.canvasBg) rawPal.bg = opts.canvasBg;
  const bgRgb = parseColorRgb(rawPal.bg);
  const isDarkCanvas = bgRgb ? srgbRelativeLuminance(bgRgb) < 0.45 : base.isDark;
  if (!opts.palette?.surface && isDarkCanvas !== base.isDark) {
    rawPal.surface = isDarkCanvas ? '#111827' : '#f3efe6';
    rawPal.surfaceAlt = isDarkCanvas ? '#1e293b' : '#ffffff';
    rawPal.border = isDarkCanvas ? 'rgba(148,163,184,0.24)' : '#d6d3d1';
  }
  const safeText = ensureWcagAAContrast(rawPal.text, rawPal.bg, 4.5);
  const safeTextOnSurface = ensureWcagAAContrast(safeText, rawPal.surface, 4.5);
  const safeMuted = ensureWcagAAContrast(rawPal.muted, rawPal.surface, 4.5);

  const palette: DesignPaletteTokens = {
    ...rawPal,
    text: safeTextOnSurface,
    muted: safeMuted,
  };

  const typography: DesignTypographyTokens = {
    ...base.typography,
    ...(opts.typography || {}),
    heroSize: Math.max(36, Number(opts.typography?.heroSize ?? base.typography.heroSize)),
    titleSize: Math.max(24, Number(opts.typography?.titleSize ?? base.typography.titleSize)),
    bodySize: Math.max(16, Number(opts.typography?.bodySize ?? base.typography.bodySize)),
    labelSize: Math.max(12, Number(opts.typography?.labelSize ?? base.typography.labelSize)),
  };

  const duration = Math.max(2.0, Number(opts.duration ?? (typeof opts.motionCadence === 'object' ? opts.motionCadence?.duration : undefined) ?? 4.0));
  const mcObj = typeof opts.motionCadence === 'object' && opts.motionCadence ? opts.motionCadence : {};
  const motionCadence: DesignMotionCadence = {
    enterEnd: Math.min(1.2, Math.max(0.4, Number(mcObj.enterEnd ?? 1.1))),
    heroStart: Math.max(0.4, Number(mcObj.heroStart ?? 0.6)),
    heroEnd: Math.min(duration - 0.5, Math.max(1.2, Number(mcObj.heroEnd ?? 2.2))),
    sustainStart: Math.max(1.4, Number(mcObj.sustainStart ?? 2.0)),
    sustainEnd: Math.max(3.6, Number(mcObj.sustainEnd ?? duration)),
    duration,
  };

  const margin = Math.max(40, Number(opts.margin ?? base.margin));
  const gap = Math.max(12, Number(opts.gap ?? base.gap));

  return {
    register: regName,
    isDarkCanvas,
    palette,
    typography,
    motionCadence,
    margin,
    gap,
    contrast: {
      textOnBg: wcagContrastRatio(palette.text, palette.bg),
      textOnSurface: wcagContrastRatio(palette.text, palette.surface),
      mutedOnSurface: wcagContrastRatio(palette.muted, palette.surface),
    },
  };
}

export interface DesignComponentLayoutInput {
  id: string;
  componentType: string;
  slot?: DesignSlotName;
  width?: number;
  height?: number;
  x?: number;
  y?: number;
  relation?: {
    type: DesignLayoutRelationType;
    target: string;
    gap?: number;
    padding?: number;
  };
}

export interface ResolvedComponentBox {
  id: string;
  x: number;
  y: number;
  width: number;
  height: number;
}

export function resolveDesignGraphLayout(params: {
  canvas?: { width: number; height: number };
  margin?: number;
  gap?: number;
  components: DesignComponentLayoutInput[];
  relations?: Array<{ type: DesignLayoutRelationType; source: string; target: string; gap?: number; padding?: number }>;
}): Map<string, ResolvedComponentBox> {
  const canvasW = Math.max(320, params.canvas?.width ?? 1280);
  const canvasH = Math.max(240, params.canvas?.height ?? 720);
  const margin = Math.max(40, params.margin ?? 48);
  const gap = Math.max(12, params.gap ?? 24);
  const isPortrait = canvasH > canvasW;
  const safeX = isPortrait ? Math.max(margin, 64) : margin;
  const safeRight = isPortrait ? Math.max(margin, 140) : margin;
  const safeY = isPortrait ? Math.max(margin, 120) : margin;
  const safeBottom = isPortrait ? Math.max(margin, 280) : margin;
  const safeW = Math.max(200, canvasW - safeX - safeRight);
  const safeH = Math.max(160, canvasH - safeY - safeBottom);

  const boxes = new Map<string, ResolvedComponentBox>();
  const relationBySource = new Map<string, { type: DesignLayoutRelationType; target: string; gap?: number; padding?: number }>();
  for (const r of params.relations || []) {
    if (r && r.source && r.target) relationBySource.set(r.source, { type: r.type, target: r.target, gap: r.gap, padding: r.padding });
  }
  for (const c of params.components) {
    if (c.relation && c.relation.target) relationBySource.set(c.id, c.relation);
  }

  const isAmbientFull = (c: DesignComponentLayoutInput) =>
    (c.componentType === 'silk_field' || c.componentType === 'silk_waves') && !c.slot && c.x === undefined && c.y === undefined && !relationBySource.has(c.id);

  for (const c of params.components) {
    if (isAmbientFull(c)) {
      boxes.set(c.id, { id: c.id, x: 0, y: 0, width: c.width ?? canvasW, height: c.height ?? canvasH });
    }
  }

  const slotComps = params.components.filter((c) => !isAmbientFull(c) && !relationBySource.has(c.id));
  const headers = slotComps.filter((c) => c.slot === 'header' || (!c.slot && c.componentType === 'header'));
  const footers = slotComps.filter((c) => c.slot === 'footer');
  const lefts = slotComps.filter((c) => c.slot === 'left');
  const rights = slotComps.filter((c) => c.slot === 'right');
  const mains = slotComps.filter((c) => !headers.includes(c) && !footers.includes(c) && !lefts.includes(c) && !rights.includes(c));

  let headerBottom = safeY;
  if (headers.length > 0) {
    const hdrH = isPortrait
      ? Math.min(260, Math.max(120, Math.round(safeH * 0.14)))
      : Math.min(126, Math.max(96, Math.round(safeH * 0.19)));
    const eachH = Math.round((hdrH - gap * (headers.length - 1)) / headers.length);
    headers.forEach((c, idx) => {
      const w = Math.min(safeW, c.width ?? safeW);
      const h = c.height ?? eachH;
      boxes.set(c.id, {
        id: c.id,
        x: Math.round(c.x ?? safeX),
        y: Math.round(c.y ?? (safeY + idx * (eachH + gap))),
        width: Math.round(w),
        height: Math.round(h),
      });
    });
    headerBottom = safeY + hdrH + gap;
  }

  let footerTop = safeY + safeH;
  if (footers.length > 0) {
    const ftrH = Math.min(64, Math.max(44, Math.round(safeH * 0.1)));
    footerTop = safeY + safeH - ftrH;
    const eachW = Math.round((safeW - gap * (footers.length - 1)) / footers.length);
    footers.forEach((c, idx) => {
      boxes.set(c.id, {
        id: c.id,
        x: Math.round(c.x ?? (safeX + idx * (eachW + gap))),
        y: Math.round(c.y ?? footerTop),
        width: Math.round(c.width ?? eachW),
        height: Math.round(c.height ?? ftrH),
      });
    });
    footerTop -= gap;
  }

  const midTop = headerBottom;
  const midH = Math.max(160, footerTop - midTop);

  const placeColumn = (colComps: DesignComponentLayoutInput[], colX: number, colW: number) => {
    if (colComps.length === 0) return;
    const eachH = Math.round((midH - gap * (colComps.length - 1)) / colComps.length);
    colComps.forEach((c, idx) => {
      boxes.set(c.id, {
        id: c.id,
        x: Math.round(c.x ?? colX),
        y: Math.round(c.y ?? (midTop + idx * (eachH + gap))),
        width: Math.round(c.width ?? colW),
        height: Math.round(c.height ?? eachH),
      });
    });
  };

  if (canvasW <= 1080 && isPortrait && (lefts.length > 0 || rights.length > 0 || mains.length > 0)) {
    const stacked = [...lefts, ...mains, ...rights];
    const kpiGroup = stacked.filter((c) => c.componentType === 'kpi_tile' || c.componentType === 'kpi_card');
    const rest = stacked.filter((c) => !kpiGroup.includes(c));
    let curY = midTop;
    let remH = midH;
    if (kpiGroup.length > 0) {
      const kpiH = rest.length > 0 ? Math.min(340, Math.max(160, Math.round(midH * 0.30))) : midH;
      const kpiW = Math.round((safeW - gap * (kpiGroup.length - 1)) / kpiGroup.length);
      kpiGroup.forEach((c, idx) => {
        boxes.set(c.id, {
          id: c.id,
          x: Math.round(c.x ?? (safeX + idx * (kpiW + gap))),
          y: Math.round(c.y ?? curY),
          width: Math.round(c.width ?? kpiW),
          height: Math.round(c.height ?? kpiH),
        });
      });
      curY += kpiH + gap;
      remH = Math.max(160, footerTop - curY);
    }
    if (rest.length > 0) {
      const eachH = Math.round((remH - gap * (rest.length - 1)) / rest.length);
      rest.forEach((c, idx) => {
        boxes.set(c.id, {
          id: c.id,
          x: Math.round(c.x ?? safeX),
          y: Math.round(c.y ?? (curY + idx * (eachH + gap))),
          width: Math.round(c.width ?? safeW),
          height: Math.round(c.height ?? eachH),
        });
      });
    }
  } else if (lefts.length > 0 && rights.length > 0 && mains.length === 0) {
    const colW = Math.round((safeW - gap) / 2);
    placeColumn(lefts, safeX, colW);
    placeColumn(rights, safeX + colW + gap, colW);
  } else if (lefts.length > 0 || rights.length > 0) {
    const sideFrac = mains.length > 0 ? 0.34 : 0.48;
    const sideW = Math.round((safeW - gap) * sideFrac);
    let mainX = safeX;
    let mainW = safeW;
    if (lefts.length > 0) {
      placeColumn(lefts, safeX, sideW);
      mainX = safeX + sideW + gap;
      mainW -= sideW + gap;
    }
    if (rights.length > 0) {
      placeColumn(rights, safeX + safeW - sideW, sideW);
      mainW -= sideW + gap;
    }
    if (mains.length > 0) {
      placeColumn(mains, mainX, Math.max(240, mainW));
    }
  } else if (mains.length > 0) {
    const kpiGroup = mains.filter((c) => c.componentType === 'kpi_tile' || c.componentType === 'kpi_card');
    const rest = mains.filter((c) => !kpiGroup.includes(c));
    let curY = midTop;
    let remH = midH;
    if (kpiGroup.length > 0) {
      const kpiH = rest.length > 0
        ? (isPortrait ? Math.min(340, Math.max(160, Math.round(midH * 0.30))) : Math.min(180, Math.max(132, Math.round(midH * 0.34))))
        : midH;
      const kpiW = Math.round((safeW - gap * (kpiGroup.length - 1)) / kpiGroup.length);
      kpiGroup.forEach((c, idx) => {
        boxes.set(c.id, {
          id: c.id,
          x: Math.round(c.x ?? (safeX + idx * (kpiW + gap))),
          y: Math.round(c.y ?? curY),
          width: Math.round(c.width ?? kpiW),
          height: Math.round(c.height ?? kpiH),
        });
      });
      curY += kpiH + gap;
      remH = Math.max(140, footerTop - curY);
    }
    if (rest.length > 0) {
      const eachH = Math.round((remH - gap * (rest.length - 1)) / rest.length);
      rest.forEach((c, idx) => {
        boxes.set(c.id, {
          id: c.id,
          x: Math.round(c.x ?? safeX),
          y: Math.round(c.y ?? (curY + idx * (eachH + gap))),
          width: Math.round(c.width ?? safeW),
          height: Math.round(c.height ?? eachH),
        });
      });
    }
  }

  // Resolve structural relations in dependency order
  const inputById = new Map(params.components.map((c) => [c.id, c]));
  const relComps = params.components.filter((c) => relationBySource.has(c.id));
  const pending = [...relComps];
  let guard = pending.length * 2 + 2;
  while (pending.length > 0 && guard-- > 0) {
    const c = pending.shift()!;
    const rel = relationBySource.get(c.id)!;
    const tgt = boxes.get(rel.target);
    if (!tgt && pending.some((p) => p.id === rel.target)) {
      pending.push(c);
      continue;
    }
    const base = tgt ?? { id: rel.target, x: safeX, y: midTop, width: safeW, height: midH };
    const baseInput = inputById.get(rel.target);
    const rGap = Math.max(8, Number(rel.gap ?? gap));
    const rPad = Math.max(8, Number(rel.padding ?? gap));
    let x = base.x;
    let y = base.y;
    let width = c.width ?? base.width;
    let height = c.height ?? Math.min(base.height, 260);
    if (rel.type === 'below') {
      const desiredH = Math.max(60, Math.round(c.height ?? Math.min(base.height * 0.4, 200)));
      if (tgt && baseInput?.height === undefined && base.y + base.height + rGap + desiredH > safeY + safeH) {
        const shrunkH = Math.max(120, safeY + safeH - base.y - rGap - desiredH);
        base.height = shrunkH;
        boxes.set(tgt.id, { ...tgt, height: shrunkH });
      }
      x = c.x ?? base.x;
      y = c.y ?? (base.y + base.height + rGap);
      width = c.width ?? base.width;
      height = c.height ?? Math.max(100, Math.min(midH, safeY + safeH - y));
    } else if (rel.type === 'beside') {
      const desiredW = Math.max(140, Math.round(c.width ?? Math.min(base.width * 0.45, 360)));
      if (tgt && baseInput?.width === undefined && base.x + base.width + rGap + desiredW > safeX + safeW) {
        const shrunkW = Math.max(180, safeX + safeW - base.x - rGap - desiredW);
        base.width = shrunkW;
        boxes.set(tgt.id, { ...tgt, width: shrunkW });
      }
      x = c.x ?? (base.x + base.width + rGap);
      y = c.y ?? base.y;
      width = c.width ?? Math.max(140, safeX + safeW - x);
      height = c.height ?? base.height;
    } else if (rel.type === 'inside') {
      x = c.x ?? (base.x + rPad);
      y = c.y ?? (base.y + rPad);
      width = c.width ?? Math.max(100, base.width - rPad * 2);
      height = c.height ?? Math.max(80, base.height - rPad * 2);
    } else if (rel.type === 'centered_on') {
      width = c.width ?? Math.round(base.width * 0.65);
      height = c.height ?? Math.round(base.height * 0.65);
      x = c.x ?? Math.round(base.x + (base.width - width) * 0.5);
      y = c.y ?? Math.round(base.y + (base.height - height) * 0.5);
    }
    // Clamp non-ambient boxes within safe canvas bounds
    x = Math.max(safeX, Math.min(safeX + safeW - 80, Math.round(x)));
    y = Math.max(safeY, Math.min(safeY + safeH - 60, Math.round(y)));
    width = Math.max(80, Math.min(safeX + safeW - x, Math.round(width)));
    height = Math.max(60, Math.min(safeY + safeH - y, Math.round(height)));
    boxes.set(c.id, { id: c.id, x, y, width, height });
  }

  return boxes;
}

