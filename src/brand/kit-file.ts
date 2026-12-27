/**
 * On-disk brand & design kit files (`pinepaper.kit.md`, `pinepaper.kit.json`,
 * `DESIGN.md`, `design.md`) shared between PinePaper Studio and the MCP server.
 *
 * Zero external dependencies. Supports YAML-frontmatter Markdown (`pinepaper.kit.md`),
 * structured JSON (`pinepaper.kit.json`), and automatic web `DESIGN.md` fallback.
 */
import { isAbsolute, join, relative, resolve } from 'node:path';
import { capabilityAllowed } from '../utils/capabilities.js';
import { getExportDir } from '../utils/export-dir.js';
import { existsSync, mkdir, readFileSync, realpathSync, writeFile } from '../utils/fs.js';

export const KIT_FILENAMES = [
  'pinepaper.kit.md',
  'pinepaper.kit.json',
  'DESIGN.md',
  'design.md',
] as const;

export type KitFormat = 'kit-md' | 'kit-json' | 'design-md';

export interface KitColors {
  primary: string;
  secondary?: string;
  accent?: string;
  background?: string;
  text?: string;
}

export interface KitFonts {
  heading?: string;
  body?: string;
}

export interface KitFileData {
  name: string;
  colors: KitColors;
  fonts?: KitFonts;
  logo?: string;
  motion?: string;
  radius?: number;
}

export interface DiscoveredKit {
  path: string;
  format: KitFormat;
  kit: KitFileData;
  notes: string;
  warnings: string[];
}

export interface ParseResult {
  ok: boolean;
  format: KitFormat;
  kit?: KitFileData;
  notes: string;
  warnings: string[];
  errors: string[];
}

const COLOR_RE = /^(?:#(?:[0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})|(?:rgb|hsl)a?\([^)]+\))$/i;
const COLOR_FIND_RE = /#(?:[0-9a-f]{6}|[0-9a-f]{3})\b|(?:rgb|hsl)a?\([^)]+\)/gi;
const MAX_NOTES_CHARS = 4000;
const COLOR_ROLES = ['primary', 'secondary', 'accent', 'background', 'text'] as const;

function stripInlineComment(value: string): string {
  let quote: string | null = null;
  for (let i = 0; i < value.length; i++) {
    const ch = value[i]!;
    if (quote) {
      if (ch === '\\') { i++; continue; }
      if (ch === quote) quote = null;
      continue;
    }
    if (ch === '"' || ch === "'") { quote = ch; continue; }
    if (ch === '#' && (i === 0 || /\s/.test(value[i - 1]!))) return value.slice(0, i).trim();
  }
  return value.trim();
}

function unquote(raw: string): string {
  const s = stripInlineComment(raw);
  if ((s.startsWith('"') && s.endsWith('"')) || (s.startsWith("'") && s.endsWith("'"))) {
    return s.slice(1, -1).trim();
  }
  return s;
}

function normalizeColor(raw: string): string | null {
  const s = raw.trim();
  return COLOR_RE.test(s) ? s : null;
}

function hexLuminance(hex: string): number | null {
  const m = /^#([0-9a-f]{3}|[0-9a-f]{6})/i.exec(hex.trim());
  if (!m) return null;
  const h = m[1]!.length === 3 ? m[1]!.split('').map((c) => c + c).join('') : m[1]!;
  const n = parseInt(h, 16);
  const ch = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => {
    const x = v / 255;
    return x <= 0.03928 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * ch[0]! + 0.7152 * ch[1]! + 0.0722 * ch[2]!;
}

function readableOn(bg: string): string {
  const l = hexLuminance(bg);
  if (l === null) return '#111111';
  return (1.05 / (l + 0.05)) >= ((l + 0.05) / 0.05) ? '#ffffff' : '#111111';
}

function finishKit(
  input: {
    name?: string;
    colors?: Partial<Record<(typeof COLOR_ROLES)[number], string>>;
    fonts?: Partial<Record<'heading' | 'body', string>>;
    logo?: string;
    motion?: string;
    radius?: number;
  },
  format: KitFormat,
  notes: string,
): ParseResult {
  const errors: string[] = [];
  const warnings: string[] = [];

  const name = String(input.name ?? '').trim();
  if (!name) errors.push('name is required');

  const colors: Partial<KitColors> = {};
  for (const role of COLOR_ROLES) {
    const raw = input.colors?.[role];
    if (raw === undefined || raw === null || String(raw).trim() === '') continue;
    const ok = normalizeColor(String(raw));
    if (!ok) {
      errors.push(`colors.${role} "${raw}" is not a valid hex, rgb(), or hsl() color`);
      continue;
    }
    colors[role] = ok;
  }
  if (!colors.primary) errors.push('colors.primary is required');

  if (errors.length > 0 || !colors.primary) {
    return { ok: false, format, notes: notes.trim().slice(0, MAX_NOTES_CHARS), warnings, errors };
  }

  if (!colors.secondary) { colors.secondary = colors.primary; warnings.push('secondary defaulted to primary'); }
  if (!colors.accent) { colors.accent = colors.secondary; warnings.push('accent defaulted to secondary'); }
  if (!colors.background) { colors.background = '#ffffff'; warnings.push('background defaulted to #ffffff'); }
  if (!colors.text) {
    colors.text = readableOn(colors.background);
    warnings.push(`text defaulted to ${colors.text} for contrast against background`);
  }

  const heading = input.fonts?.heading?.trim();
  const body = input.fonts?.body?.trim();
  const fonts: KitFonts | undefined = heading || body
    ? { ...(heading ? { heading } : {}), ...(body ? { body } : {}) }
    : undefined;

  const kit: KitFileData = {
    name,
    colors: colors as KitColors,
    ...(fonts ? { fonts } : {}),
    ...(input.logo?.trim() ? { logo: input.logo.trim() } : {}),
    ...(input.motion?.trim() ? { motion: input.motion.trim() } : {}),
    ...(typeof input.radius === 'number' && Number.isFinite(input.radius) && input.radius >= 0 ? { radius: input.radius } : {}),
  };

  return { ok: true, format, kit, notes: notes.trim().slice(0, MAX_NOTES_CHARS), warnings, errors: [] };
}

/** Parse YAML-frontmatter Markdown (`pinepaper.kit.md`). */
export function parseKitMarkdown(text: string): ParseResult {
  const m = /^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n([\s\S]*))?$/.exec(text.trimStart());
  if (!m) {
    return {
      ok: false,
      format: 'kit-md',
      notes: text.trim().slice(0, MAX_NOTES_CHARS),
      warnings: [],
      errors: ['pinepaper.kit.md must start with YAML frontmatter delimited by --- lines'],
    };
  }
  const fm = m[1]!;
  const body = (m[2] ?? '').trim();

  const colors: Partial<Record<(typeof COLOR_ROLES)[number], string>> = {};
  const fonts: Partial<Record<'heading' | 'body', string>> = {};
  let name = '';
  let logo: string | undefined;
  let motion: string | undefined;
  let radius: number | undefined;
  let section: 'colors' | 'fonts' | null = null;

  for (const rawLine of fm.split(/\r?\n/)) {
    if (!rawLine.trim() || rawLine.trim().startsWith('#')) continue;
    const indent = rawLine.length - rawLine.trimStart().length;
    const kv = /^([A-Za-z_][A-Za-z0-9_-]*)\s*:\s*(.*)$/.exec(rawLine.trim());
    if (!kv) continue;
    const key = kv[1]!.toLowerCase();
    const val = kv[2]!;

    if (indent === 0) {
      if (key === 'colors' && !val.trim()) { section = 'colors'; continue; }
      if (key === 'fonts' && !val.trim()) { section = 'fonts'; continue; }
      section = null;
      const clean = unquote(val);
      if (key === 'name') name = clean;
      else if (key === 'logo') logo = clean || undefined;
      else if (key === 'motion') motion = clean || undefined;
      else if (key === 'radius') {
        const n = Number(clean);
        if (Number.isFinite(n) && n >= 0) radius = n;
      }
    } else if (section === 'colors') {
      if ((COLOR_ROLES as readonly string[]).includes(key)) {
        colors[key as (typeof COLOR_ROLES)[number]] = unquote(val);
      }
    } else if (section === 'fonts') {
      if (key === 'heading' || key === 'body') {
        fonts[key] = unquote(val);
      }
    }
  }

  return finishKit({ name, colors, fonts, logo, motion, radius }, 'kit-md', body);
}

/** Parse structured JSON (`pinepaper.kit.json`). */
export function parseKitJson(text: string): ParseResult {
  let obj: unknown;
  try {
    obj = JSON.parse(text);
  } catch (e) {
    return {
      ok: false,
      format: 'kit-json',
      notes: '',
      warnings: [],
      errors: [`Invalid JSON in brand kit: ${e instanceof Error ? e.message : String(e)}`],
    };
  }
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) {
    return { ok: false, format: 'kit-json', notes: '', warnings: [], errors: ['Brand kit JSON must be an object'] };
  }
  const r = obj as Record<string, unknown>;
  const c = (r.colors && typeof r.colors === 'object' && !Array.isArray(r.colors) ? r.colors : {}) as Record<string, unknown>;
  const f = (r.fonts && typeof r.fonts === 'object' && !Array.isArray(r.fonts) ? r.fonts : {}) as Record<string, unknown>;
  const radius = typeof r.radius === 'number' && Number.isFinite(r.radius) && r.radius >= 0 ? r.radius : undefined;
  return finishKit(
    {
      name: typeof r.name === 'string' ? r.name : '',
      colors: {
        primary: typeof c.primary === 'string' ? c.primary : undefined,
        secondary: typeof c.secondary === 'string' ? c.secondary : undefined,
        accent: typeof c.accent === 'string' ? c.accent : undefined,
        background: typeof c.background === 'string' ? c.background : undefined,
        text: typeof c.text === 'string' ? c.text : undefined,
      },
      fonts: {
        heading: typeof f.heading === 'string' ? f.heading : undefined,
        body: typeof f.body === 'string' ? f.body : undefined,
      },
      logo: typeof r.logo === 'string' ? r.logo : undefined,
      motion: typeof r.motion === 'string' ? r.motion : undefined,
      radius,
    },
    'kit-json',
    typeof r.notes === 'string' ? r.notes : '',
  );
}

function extractFontFromLine(line: string): string | undefined {
  const quoted = /["'`]([A-Za-z][A-Za-z0-9 +_-]{1,40})["'`]/.exec(line);
  if (quoted) return quoted[1]!.trim();
  const afterColon = /:\s*([A-Z][A-Za-z0-9 ]{1,32}?)(?:\s*(?:,|\(|;|—|-|\||$))/.exec(line);
  return afterColon ? afterColon[1]!.trim() : undefined;
}

/** Extract a usable brand kit + prose rules from a web `DESIGN.md` / `design.md`. */
export function parseDesignMd(text: string): ParseResult {
  const headingMatch = /^#\s+(.+)$/m.exec(text);
  const name = (headingMatch ? headingMatch[1]!.replace(/[*_`]/g, '').trim() : '') || 'Project Brand';

  const colors: Partial<Record<(typeof COLOR_ROLES)[number], string>> = {};
  const foundColors: string[] = [];
  const fonts: Partial<Record<'heading' | 'body', string>> = {};

  for (const line of text.split(/\r?\n/)) {
    const low = line.toLowerCase();
    const matches = line.match(COLOR_FIND_RE) ?? [];
    for (const c of matches) {
      if (!foundColors.includes(c)) foundColors.push(c);
    }
    if (matches.length > 0) {
      const first = matches[0]!;
      if (!colors.primary && /\b(primary|brand)\b/.test(low)) colors.primary = first;
      else if (!colors.secondary && /\bsecondary\b/.test(low)) colors.secondary = first;
      else if (!colors.accent && /\b(accent|highlight|cta)\b/.test(low)) colors.accent = first;
      else if (!colors.background && /\b(background|bg|surface|canvas)\b/.test(low)) colors.background = first;
      else if (!colors.text && /\b(text|foreground|ink|body text)\b/.test(low)) colors.text = first;
    }

    if (!fonts.heading && /\b(heading|headline|display|title)\b/.test(low) && /\b(font|typeface|family)\b|:/.test(low)) {
      const f = extractFontFromLine(line);
      if (f && !/^(font|typeface|family|none|bold|regular|serif|sans-serif)$/i.test(f)) fonts.heading = f;
    }
    if (!fonts.body && /\b(body|paragraph|copy|ui)\b/.test(low) && /\b(font|typeface|family)\b|:/.test(low)) {
      const f = extractFontFromLine(line);
      if (f && !/^(font|typeface|family|none|bold|regular|serif|sans-serif)$/i.test(f)) fonts.body = f;
    }
  }

  if (!colors.primary && foundColors.length > 0) colors.primary = foundColors[0];
  if (!colors.secondary && foundColors.length > 1) colors.secondary = foundColors[1];
  if (!colors.accent && foundColors.length > 2) colors.accent = foundColors[2];

  const res = finishKit({ name, colors, fonts }, 'design-md', text);
  if (!res.ok) return res;
  res.warnings.unshift('Converted from DESIGN.md — review roles and save as pinepaper.kit.md to lock exact tokens.');
  return res;
}

/** Route content by filename and header to the matching parser. */
export function parseKitContent(text: string, filename: string): ParseResult {
  const low = filename.toLowerCase();
  if (low.endsWith('.json')) return parseKitJson(text);
  if (low.endsWith('.kit.md') || /^---\r?\n/.test(text.trimStart())) return parseKitMarkdown(text);
  return parseDesignMd(text);
}

/** Serialize a brand kit + optional motion/brand prose into `pinepaper.kit.md`. */
export function serializeKitMarkdown(kit: KitFileData, notes = ''): string {
  const q = (v: string) => JSON.stringify(v);
  const lines: string[] = ['---', `name: ${q(kit.name)}`, 'colors:'];
  for (const role of COLOR_ROLES) {
    const v = kit.colors[role];
    if (v) lines.push(`  ${role}: ${q(v)}`);
  }
  if (kit.fonts?.heading || kit.fonts?.body) {
    lines.push('fonts:');
    if (kit.fonts.heading) lines.push(`  heading: ${q(kit.fonts.heading)}`);
    if (kit.fonts.body) lines.push(`  body: ${q(kit.fonts.body)}`);
  }
  if (kit.logo) lines.push(`logo: ${q(kit.logo)}`);
  if (kit.motion) lines.push(`motion: ${q(kit.motion)}`);
  if (typeof kit.radius === 'number' && Number.isFinite(kit.radius) && kit.radius >= 0) {
    lines.push(`radius: ${kit.radius}`);
  }
  lines.push('---');
  const body = notes.trim();
  if (body) lines.push('', body);
  return `${lines.join('\n')}\n`;
}

/** Serialize a brand kit + optional notes into `pinepaper.kit.json`. */
export function serializeKitJson(kit: KitFileData, notes = ''): string {
  const out: Record<string, unknown> = {
    name: kit.name,
    colors: kit.colors,
    ...(kit.fonts?.heading || kit.fonts?.body ? { fonts: kit.fonts } : {}),
    ...(kit.logo ? { logo: kit.logo } : {}),
    ...(kit.motion ? { motion: kit.motion } : {}),
    ...(typeof kit.radius === 'number' && Number.isFinite(kit.radius) && kit.radius >= 0 ? { radius: kit.radius } : {}),
    ...(notes.trim() ? { notes: notes.trim() } : {}),
  };
  return `${JSON.stringify(out, null, 2)}\n`;
}

function realOrResolve(p: string): string {
  try { return realpathSync(p); } catch { return resolve(p); }
}

function isInside(root: string, candidate: string): boolean {
  const rel = relative(realOrResolve(root), realOrResolve(candidate));
  return rel === '' || (!rel.startsWith('..') && !isAbsolute(rel));
}

function searchDirs(dirs?: readonly string[]): string[] {
  const raw = dirs ?? [process.cwd(), getExportDir()];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const d of raw) {
    const r = realOrResolve(d);
    if (!seen.has(r)) { seen.add(r); out.push(r); }
  }
  return out;
}

/** Confine relative paths to allowed directories; reject traversal outside them. */
export function resolveKitPath(filePath: string, forWrite: boolean): string {
  const trimmed = filePath.trim();
  if (!trimmed) throw new Error('Brand kit path cannot be empty');
  const exportDir = realOrResolve(getExportDir());
  const cwd = realOrResolve(process.cwd());

  if (forWrite) {
    const candidate = isAbsolute(trimmed) ? resolve(trimmed) : resolve(exportDir, trimmed);
    if (!isInside(exportDir, candidate)) {
      throw new Error(`Brand kit writes must stay inside the export folder (${exportDir}).`);
    }
    return candidate;
  }

  if (isAbsolute(trimmed)) {
    const candidate = resolve(trimmed);
    if (isInside(cwd, candidate) || isInside(exportDir, candidate) || capabilityAllowed('localFiles')) {
      return candidate;
    }
    throw new Error('Reading a brand kit outside the project or export folder requires PINEPAPER_ALLOW_LOCAL_FILES=1.');
  }

  for (const base of searchDirs()) {
    const candidate = resolve(base, trimmed);
    if (!isInside(base, candidate)) {
      throw new Error(`Brand kit path "${trimmed}" escapes its folder.`);
    }
    if (existsSync(candidate)) return candidate;
  }
  const fallback = resolve(exportDir, trimmed);
  if (!isInside(exportDir, fallback)) {
    throw new Error(`Brand kit path "${trimmed}" escapes its folder.`);
  }
  return fallback;
}

/** Auto-discover the highest-precedence valid brand kit file on disk. */
export function findProjectKit(dirs?: readonly string[]): DiscoveredKit | null {
  const roots = searchDirs(dirs);
  for (const filename of KIT_FILENAMES) {
    for (const root of roots) {
      const full = join(root, filename);
      if (!existsSync(full)) continue;
      try {
        const text = readFileSync(full, 'utf-8');
        const parsed = parseKitContent(text, filename);
        if (parsed.ok && parsed.kit) {
          return {
            path: full,
            format: parsed.format,
            kit: parsed.kit,
            notes: parsed.notes,
            warnings: parsed.warnings,
          };
        }
      } catch {
        /* ignore unreadable candidate and continue search */
      }
    }
  }
  return null;
}

/** Read and parse a specific brand kit file. */
export function readKitFile(filePath: string): DiscoveredKit {
  const full = resolveKitPath(filePath, false);
  if (!existsSync(full)) throw new Error(`Brand kit file not found: ${full}`);
  const text = readFileSync(full, 'utf-8');
  const parsed = parseKitContent(text, full);
  if (!parsed.ok || !parsed.kit) {
    throw new Error(`Invalid brand kit in ${full}: ${parsed.errors.join('; ')}`);
  }
  return {
    path: full,
    format: parsed.format,
    kit: parsed.kit,
    notes: parsed.notes,
    warnings: parsed.warnings,
  };
}

/** Write a brand kit file (`pinepaper.kit.md` or `pinepaper.kit.json`) into the export folder. */
export async function writeKitFile(
  kit: KitFileData,
  opts: { format?: 'md' | 'json'; path?: string; notes?: string } = {},
): Promise<{ path: string; format: 'md' | 'json' }> {
  const format: 'md' | 'json' = opts.format ?? (opts.path?.toLowerCase().endsWith('.json') ? 'json' : 'md');
  const defaultName = format === 'json' ? 'pinepaper.kit.json' : 'pinepaper.kit.md';
  const full = resolveKitPath(opts.path ?? defaultName, true);
  const content = format === 'json' ? serializeKitJson(kit, opts.notes) : serializeKitMarkdown(kit, opts.notes);
  await mkdir(resolve(full, '..'), { recursive: true });
  await writeFile(full, content, 'utf-8');
  return { path: full, format };
}
