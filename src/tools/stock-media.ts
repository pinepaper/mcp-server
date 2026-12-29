/**
 * License-safe stock media search, download, provenance ledger, and CREDITS.md writer.
 *
 * Uses official JSON APIs only (never scrapes web page HTML):
 * - Zero-key: Openverse (images/audio/sfx), Wikimedia Commons (images/video/audio)
 * - Optional API keys (user accepts provider ToS directly): PEXELS_API_KEY, PIXABAY_API_KEY, FREESOUND_API_KEY
 *
 * All outbound requests go through safeFetch (SSRF-guarded, DNS-pinned).
 * All downloaded files stay strictly confined under <exportDir>/.media/<type>/.
 */
import { createHash } from 'node:crypto';
import { extname, join, relative, resolve, sep } from 'node:path';
import { mkdir, readFile, realpath, writeFile } from '../utils/fs.js';
import { env } from '../utils/env.js';
import { getExportDir } from '../utils/export-dir.js';
import { safeFetch } from '../utils/safe-fetch.js';
import type { CallToolResult } from '../mcp/index.js';
import type { StockMediaInput } from '../types/schemas.js';

export type StockMediaType = 'image' | 'video' | 'audio' | 'sfx';
export type StockMediaProvider = 'openverse' | 'wikimedia' | 'pexels' | 'pixabay' | 'freesound';

export interface LicenseCheck {
  allowed: boolean;
  normalizedLicense: string;
  attributionRequired: boolean;
  reason?: string;
}

export interface StockCandidate {
  candidateId: string;
  provider: StockMediaProvider;
  type: StockMediaType;
  title: string;
  author: string;
  license: string;
  attributionRequired: boolean;
  sourceUrl: string;
  downloadUrl: string;
  width?: number;
  height?: number;
  duration?: number;
  mimeType?: string;
}

export interface MediaLedgerEntry {
  id: string;
  provider: StockMediaProvider | 'direct';
  type: StockMediaType;
  title: string;
  author: string;
  license: string;
  attributionRequired: boolean;
  sourceUrl: string;
  relativePath: string;
  bytes: number;
  sha256: string;
  fetchedAt: string;
}

const MAX_DOWNLOAD_BYTES = 50 * 1024 * 1024;
const LEDGER_REL = '.media/ledger.json';
const CREDITS_REL = 'CREDITS.md';
const CACHE = new Map<string, StockCandidate>();

/** Exact, structured permissive licenses allowed for commercial use (default). */
const COMMERCIAL_PERMISSIVE = new Map<string, { normalized: string; attributionRequired: boolean }>([
  ['cc0', { normalized: 'CC0-1.0', attributionRequired: false }],
  ['cc0 1.0', { normalized: 'CC0-1.0', attributionRequired: false }],
  ['cc0-1.0', { normalized: 'CC0-1.0', attributionRequired: false }],
  ['creative commons 0', { normalized: 'CC0-1.0', attributionRequired: false }],
  ['pdm', { normalized: 'PDM-1.0', attributionRequired: false }],
  ['public domain', { normalized: 'Public Domain', attributionRequired: false }],
  ['public domain mark', { normalized: 'PDM-1.0', attributionRequired: false }],
  ['pd', { normalized: 'Public Domain', attributionRequired: false }],
  ['cc-by', { normalized: 'CC-BY', attributionRequired: true }],
  ['cc by', { normalized: 'CC-BY', attributionRequired: true }],
  ['by', { normalized: 'CC-BY', attributionRequired: true }],
  ['cc-by-2.0', { normalized: 'CC-BY-2.0', attributionRequired: true }],
  ['cc by 2.0', { normalized: 'CC-BY-2.0', attributionRequired: true }],
  ['cc-by-3.0', { normalized: 'CC-BY-3.0', attributionRequired: true }],
  ['cc by 3.0', { normalized: 'CC-BY-3.0', attributionRequired: true }],
  ['cc-by-4.0', { normalized: 'CC-BY-4.0', attributionRequired: true }],
  ['cc by 4.0', { normalized: 'CC-BY-4.0', attributionRequired: true }],
  ['pexels', { normalized: 'Pexels License', attributionRequired: false }],
  ['pexels license', { normalized: 'Pexels License', attributionRequired: false }],
  ['pixabay', { normalized: 'Pixabay Content License', attributionRequired: false }],
  ['pixabay content license', { normalized: 'Pixabay Content License', attributionRequired: false }],
  ['wikimedia cc0', { normalized: 'Wikimedia CC0', attributionRequired: false }],
  ['wikimedia cc-by', { normalized: 'Wikimedia CC-BY', attributionRequired: true }],
]);

/** Verify a media license before returning or downloading an asset. */
export function checkMediaLicense(rawLicense: string | undefined | null, commercial = true): LicenseCheck {
  const cleaned = String(rawLicense ?? '').trim();
  if (!cleaned) {
    return {
      allowed: false,
      normalizedLicense: '',
      attributionRequired: true,
      reason: 'License is missing or empty; refusing unverified media.',
    };
  }
  const key = cleaned.toLowerCase().replace(/\s+/g, ' ').replace(/_/g, '-');
  if (/(^|[\s\-_/])(nc|non[- ]?commercial)([\s\-_/]|$)/i.test(key)) {
    return {
      allowed: false,
      normalizedLicense: cleaned,
      attributionRequired: true,
      reason: `License "${cleaned}" restricts commercial use (NC).`,
    };
  }
  if (/(^|[\s\-_/])(nd|no[- ]?derivatives?)([\s\-_/]|$)/i.test(key)) {
    return {
      allowed: false,
      normalizedLicense: cleaned,
      attributionRequired: true,
      reason: `License "${cleaned}" forbids derivatives/editing (ND).`,
    };
  }
  if (/all rights reserved|copyrighted|proprietary|unknown/i.test(key)) {
    return {
      allowed: false,
      normalizedLicense: cleaned,
      attributionRequired: true,
      reason: `License "${cleaned}" is not a verified permissive license.`,
    };
  }
  const match = COMMERCIAL_PERMISSIVE.get(key);
  if (match) {
    return { allowed: true, normalizedLicense: match.normalized, attributionRequired: match.attributionRequired };
  }
  if (!commercial && /^cc[- ]by/i.test(key)) {
    return { allowed: true, normalizedLicense: cleaned, attributionRequired: true };
  }
  // Accept Openverse/standard CC BY 2.0 / 2.5 / 3.0 / 4.0 variants (including bare "by 4.0") without NC/ND ambiguity
  const ccByMatch = /^(?:cc[- ])?by[- ]([234]\.[05])$/i.exec(key);
  if (ccByMatch) {
    return { allowed: true, normalizedLicense: `CC-BY-${ccByMatch[1]}`, attributionRequired: true };
  }
  return {
    allowed: false,
    normalizedLicense: cleaned,
    attributionRequired: true,
    reason: commercial
      ? `License "${cleaned}" is not on the commercial permissive allowlist (CC0, PDM, Public Domain, CC-BY, Pexels License, Pixabay Content License).`
      : `License "${cleaned}" is unrecognized.`,
  };
}

export function slugify(s: string): string {
  let out = '';
  let prevDash = true;
  for (const ch of s.toLowerCase()) {
    const isAlnum = (ch >= 'a' && ch <= 'z') || (ch >= '0' && ch <= '9');
    if (isAlnum) {
      out += ch;
      prevDash = false;
    } else if (!prevDash) {
      out += '-';
      prevDash = true;
    }
    if (out.length >= 48) break;
  }
  while (out.endsWith('-')) out = out.slice(0, -1);
  return out || 'asset';
}

function stripExtension(name: string): string {
  const idx = name.lastIndexOf('.');
  return idx > 0 ? name.slice(0, idx) : name;
}

export function stripHtmlTags(s: string): string {
  let out = '';
  let depth = 0;
  for (const ch of s) {
    if (ch === '<') {
      depth += 1;
    } else if (ch === '>') {
      if (depth > 0) depth -= 1;
    } else if (depth === 0) {
      out += ch;
    }
  }
  return out.replace(/\s+/g, ' ').trim();
}

function extFrom(url: string, mimeType: string | undefined, type: StockMediaType): string {
  const mime = (mimeType ?? '').toLowerCase().split(';')[0]!.trim();
  const mimeMap: Record<string, string> = {
    'image/jpeg': '.jpg', 'image/png': '.png', 'image/webp': '.webp', 'image/gif': '.gif', 'image/svg+xml': '.svg',
    'video/mp4': '.mp4', 'video/webm': '.webm', 'video/quicktime': '.mov', 'video/ogg': '.ogv',
    'audio/mpeg': '.mp3', 'audio/mp3': '.mp3', 'audio/wav': '.wav', 'audio/x-wav': '.wav', 'audio/ogg': '.ogg', 'audio/mp4': '.m4a', 'audio/flac': '.flac',
  };
  if (mimeMap[mime]) return mimeMap[mime]!;
  try {
    const ext = extname(new URL(url).pathname).toLowerCase();
    if (/^\.(jpg|jpeg|png|webp|gif|svg|mp4|webm|mov|ogv|mp3|wav|ogg|m4a|flac)$/.test(ext)) {
      return ext === '.jpeg' ? '.jpg' : ext;
    }
  } catch { /* ignore */ }
  return type === 'video' ? '.mp4' : type === 'image' ? '.jpg' : '.mp3';
}

function mimeMatchesType(mimeType: string | undefined, type: StockMediaType): boolean {
  const mime = (mimeType ?? '').toLowerCase().split(';')[0]!.trim();
  if (!mime || mime === 'application/octet-stream') return true;
  if (type === 'image') return mime.startsWith('image/');
  if (type === 'video') return mime.startsWith('video/');
  return mime.startsWith('audio/') || mime === 'application/ogg';
}

function cacheCandidate(c: Omit<StockCandidate, 'candidateId'>): StockCandidate {
  const id = `${c.provider}_${createHash('sha1').update(`${c.provider}:${c.downloadUrl}`).digest('hex').slice(0, 10)}`;
  const full: StockCandidate = { ...c, candidateId: id };
  CACHE.set(id, full);
  if (CACHE.size > 500) {
    const oldest = CACHE.keys().next().value;
    if (oldest) CACHE.delete(oldest);
  }
  return full;
}

async function fetchJson(url: string, headers: Record<string, string> = {}): Promise<unknown> {
  const res = await safeFetch(url, { headers: { Accept: 'application/json', 'User-Agent': 'PinePaperMCP/1.7.18', ...headers } });
  if (!res.ok) throw new Error(`HTTP ${res.status} from ${new URL(url).hostname}`);
  return res.json();
}

async function searchOpenverse(query: string, type: StockMediaType, limit: number, commercial: boolean): Promise<StockCandidate[]> {
  if (type === 'video') return [];
  const ep = type === 'image' ? 'images' : 'audio';
  const params = new URLSearchParams({ q: query, page_size: String(Math.min(limit * 2, 20)) });
  if (commercial) params.set('license_type', 'commercial,modification');
  const data = (await fetchJson(`https://api.openverse.org/v1/${ep}/?${params.toString()}`)) as { results?: Array<Record<string, unknown>> };
  const out: StockCandidate[] = [];
  for (const r of data.results ?? []) {
    const rawLic = [r.license, r.license_version].filter(Boolean).join(' ').trim();
    const check = checkMediaLicense(rawLic, commercial);
    const dl = typeof r.url === 'string' ? r.url : '';
    if (!check.allowed || !dl) continue;
    out.push(cacheCandidate({
      provider: 'openverse',
      type,
      title: String(r.title || query).slice(0, 120),
      author: String(r.creator || 'Unknown'),
      license: check.normalizedLicense,
      attributionRequired: check.attributionRequired,
      sourceUrl: String(r.foreign_landing_url || dl),
      downloadUrl: dl,
      width: typeof r.width === 'number' ? r.width : undefined,
      height: typeof r.height === 'number' ? r.height : undefined,
      duration: typeof r.duration === 'number' ? Math.round(r.duration) / 1000 : undefined,
      mimeType: typeof r.filetype === 'string' ? `${type === 'image' ? 'image' : 'audio'}/${r.filetype}` : undefined,
    }));
    if (out.length >= limit) break;
  }
  return out;
}

async function searchWikimedia(query: string, type: StockMediaType, limit: number, commercial: boolean): Promise<StockCandidate[]> {
  const params = new URLSearchParams({
    action: 'query',
    generator: 'search',
    gsrnamespace: '6',
    gsrsearch: query,
    gsrlimit: String(Math.min(limit * 3, 25)),
    prop: 'imageinfo',
    iiprop: 'url|extmetadata|size|mime',
    format: 'json',
  });
  const data = (await fetchJson(`https://commons.wikimedia.org/w/api.php?${params.toString()}`)) as {
    query?: { pages?: Record<string, { title?: string; imageinfo?: Array<Record<string, unknown>> }> };
  };
  const out: StockCandidate[] = [];
  for (const page of Object.values(data.query?.pages ?? {})) {
    const info = page.imageinfo?.[0];
    if (!info) continue;
    const mime = typeof info.mime === 'string' ? info.mime : '';
    const dl = typeof info.url === 'string' ? info.url : '';
    if (!dl || !mimeMatchesType(mime, type)) continue;
    if (type === 'image' && /tiff|pdf|djvu/i.test(mime)) continue;
    const ext = (info.extmetadata ?? {}) as Record<string, { value?: string }>;
    const rawLic = ext.LicenseShortName?.value ?? '';
    const check = checkMediaLicense(rawLic, commercial);
    if (!check.allowed) continue;
    const rawAuthor = stripHtmlTags(String(ext.Artist?.value ?? 'Wikimedia contributor')) || 'Wikimedia contributor';
    out.push(cacheCandidate({
      provider: 'wikimedia',
      type,
      title: String(page.title ?? query).replace(/^File:/i, '').slice(0, 120),
      author: rawAuthor.slice(0, 100),
      license: check.normalizedLicense,
      attributionRequired: check.attributionRequired,
      sourceUrl: String(info.descriptionurl ?? dl),
      downloadUrl: dl,
      width: typeof info.width === 'number' ? info.width : undefined,
      height: typeof info.height === 'number' ? info.height : undefined,
      mimeType: mime || undefined,
    }));
    if (out.length >= limit) break;
  }
  return out;
}

async function searchPexels(query: string, type: StockMediaType, limit: number, orientation?: string): Promise<StockCandidate[]> {
  const key = env('PEXELS_API_KEY');
  if (!key || (type !== 'image' && type !== 'video')) return [];
  const params = new URLSearchParams({ query, per_page: String(Math.min(limit, 15)) });
  if (orientation) params.set('orientation', orientation);
  const url = type === 'video' ? `https://api.pexels.com/videos/search?${params.toString()}` : `https://api.pexels.com/v1/search?${params.toString()}`;
  const data = (await fetchJson(url, { Authorization: key })) as Record<string, unknown>;
  const out: StockCandidate[] = [];
  if (type === 'image') {
    for (const p of (data.photos as Array<Record<string, unknown>> | undefined) ?? []) {
      const src = (p.src ?? {}) as Record<string, string>;
      const dl = src.large2x || src.large || src.original;
      if (!dl) continue;
      out.push(cacheCandidate({
        provider: 'pexels',
        type: 'image',
        title: String(p.alt || query).slice(0, 120),
        author: String(p.photographer || 'Pexels contributor'),
        license: 'Pexels License',
        attributionRequired: false,
        sourceUrl: String(p.url || dl),
        downloadUrl: dl,
        width: typeof p.width === 'number' ? p.width : undefined,
        height: typeof p.height === 'number' ? p.height : undefined,
        mimeType: 'image/jpeg',
      }));
      if (out.length >= limit) break;
    }
  } else {
    for (const v of (data.videos as Array<Record<string, unknown>> | undefined) ?? []) {
      const files = ((v.video_files as Array<Record<string, unknown>> | undefined) ?? []).filter((f) => String(f.file_type).includes('mp4') && typeof f.link === 'string');
      files.sort((a, b) => Math.abs(Number(a.width || 0) - 1280) - Math.abs(Number(b.width || 0) - 1280));
      const pick = files[0];
      if (!pick) continue;
      const user = (v.user ?? {}) as Record<string, unknown>;
      out.push(cacheCandidate({
        provider: 'pexels',
        type: 'video',
        title: `${query} clip ${String(v.id ?? '')}`.trim(),
        author: String(user.name || 'Pexels contributor'),
        license: 'Pexels License',
        attributionRequired: false,
        sourceUrl: String(v.url || pick.link),
        downloadUrl: String(pick.link),
        width: typeof pick.width === 'number' ? pick.width : undefined,
        height: typeof pick.height === 'number' ? pick.height : undefined,
        duration: typeof v.duration === 'number' ? v.duration : undefined,
        mimeType: 'video/mp4',
      }));
      if (out.length >= limit) break;
    }
  }
  return out;
}

async function searchPixabay(query: string, type: StockMediaType, limit: number, orientation?: string): Promise<StockCandidate[]> {
  const key = env('PIXABAY_API_KEY');
  if (!key || (type !== 'image' && type !== 'video')) return [];
  const params = new URLSearchParams({ key, q: query, per_page: String(Math.max(3, Math.min(limit, 20))), safesearch: 'true' });
  if (type === 'image' && orientation && orientation !== 'square') params.set('orientation', orientation === 'landscape' ? 'horizontal' : 'vertical');
  const url = type === 'video' ? `https://pixabay.com/api/videos/?${params.toString()}` : `https://pixabay.com/api/?${params.toString()}`;
  const data = (await fetchJson(url)) as { hits?: Array<Record<string, unknown>> };
  const out: StockCandidate[] = [];
  for (const h of data.hits ?? []) {
    if (type === 'image') {
      const dl = String(h.largeImageURL || h.webformatURL || '');
      if (!dl) continue;
      out.push(cacheCandidate({
        provider: 'pixabay',
        type: 'image',
        title: String(h.tags || query).slice(0, 120),
        author: String(h.user || 'Pixabay contributor'),
        license: 'Pixabay Content License',
        attributionRequired: false,
        sourceUrl: String(h.pageURL || dl),
        downloadUrl: dl,
        width: typeof h.imageWidth === 'number' ? h.imageWidth : undefined,
        height: typeof h.imageHeight === 'number' ? h.imageHeight : undefined,
        mimeType: 'image/jpeg',
      }));
    } else {
      const vids = (h.videos ?? {}) as Record<string, { url?: string; width?: number; height?: number }>;
      const pick = vids.medium?.url ? vids.medium : vids.large?.url ? vids.large : vids.small;
      if (!pick?.url) continue;
      out.push(cacheCandidate({
        provider: 'pixabay',
        type: 'video',
        title: String(h.tags || query).slice(0, 120),
        author: String(h.user || 'Pixabay contributor'),
        license: 'Pixabay Content License',
        attributionRequired: false,
        sourceUrl: String(h.pageURL || pick.url),
        downloadUrl: pick.url,
        width: pick.width,
        height: pick.height,
        duration: typeof h.duration === 'number' ? h.duration : undefined,
        mimeType: 'video/mp4',
      }));
    }
    if (out.length >= limit) break;
  }
  return out;
}

async function searchFreesound(query: string, type: StockMediaType, limit: number, commercial: boolean): Promise<StockCandidate[]> {
  const key = env('FREESOUND_API_KEY');
  if (!key || (type !== 'audio' && type !== 'sfx')) return [];
  const params = new URLSearchParams({
    query,
    token: key,
    page_size: String(Math.min(limit, 15)),
    fields: 'id,name,username,license,duration,url,previews',
  });
  if (commercial) params.set('filter', 'license:"Creative Commons 0"');
  const data = (await fetchJson(`https://freesound.org/apiv2/search/text/?${params.toString()}`)) as { results?: Array<Record<string, unknown>> };
  const out: StockCandidate[] = [];
  for (const r of data.results ?? []) {
    const check = checkMediaLicense(String(r.license ?? ''), commercial);
    const previews = (r.previews ?? {}) as Record<string, string>;
    const dl = previews['preview-hq-mp3'] || previews['preview-lq-mp3'] || previews['preview-hq-ogg'];
    if (!check.allowed || !dl) continue;
    out.push(cacheCandidate({
      provider: 'freesound',
      type,
      title: String(r.name || query).slice(0, 120),
      author: String(r.username || 'Freesound contributor'),
      license: check.normalizedLicense,
      attributionRequired: check.attributionRequired,
      sourceUrl: String(r.url || dl),
      downloadUrl: dl,
      duration: typeof r.duration === 'number' ? r.duration : undefined,
      mimeType: dl.endsWith('.ogg') ? 'audio/ogg' : 'audio/mpeg',
    }));
    if (out.length >= limit) break;
  }
  return out;
}

async function readLedger(exportDir: string): Promise<MediaLedgerEntry[]> {
  try {
    const raw = JSON.parse(await readFile(join(exportDir, LEDGER_REL), 'utf8'));
    return Array.isArray(raw) ? raw : [];
  } catch {
    return [];
  }
}

export function renderCreditsMarkdown(entries: MediaLedgerEntry[]): string {
  const lines = [
    '# Media Credits',
    '',
    'Assets downloaded via `pinepaper_stock_media` from official JSON APIs.',
    '',
    '> **Important:** License metadata is recorded as reported by each provider. Verify commercial rights, model/property releases, and trademarks before publishing.',
    '',
  ];
  if (!entries.length) {
    lines.push('_No stock media assets recorded yet._');
  } else {
    lines.push('| File | Type | Title | Author | License | Attribution | Source |');
    lines.push('| --- | --- | --- | --- | --- | --- | --- |');
    for (const e of entries) {
      const esc = (s: string) => s.replace(/\\/g, '\\\\').replace(/\|/g, '\\|').replace(/\r?\n/g, ' ');
      lines.push(`| \`${esc(e.relativePath)}\` | ${e.type} | ${esc(e.title)} | ${esc(e.author)} | ${esc(e.license)} | ${e.attributionRequired ? 'Required' : 'Optional'} | ${esc(e.sourceUrl)} |`);
    }
  }
  lines.push('');
  return lines.join('\n');
}

async function writeLedgerAndCredits(exportDir: string, entries: MediaLedgerEntry[]): Promise<{ ledgerPath: string; creditsPath: string }> {
  const ledgerPath = join(exportDir, LEDGER_REL);
  const creditsPath = join(exportDir, CREDITS_REL);
  await mkdir(join(exportDir, '.media'), { recursive: true });
  await writeFile(ledgerPath, JSON.stringify(entries, null, 2) + '\n', 'utf8');
  await writeFile(creditsPath, renderCreditsMarkdown(entries), 'utf8');
  return { ledgerPath, creditsPath };
}

function ok(payload: Record<string, unknown>): CallToolResult {
  return { content: [{ type: 'text', text: JSON.stringify(payload) }], structuredContent: payload };
}

function fail(message: string): CallToolResult {
  return { isError: true, content: [{ type: 'text', text: JSON.stringify({ success: false, error: message }) }] };
}

export async function handleStockMedia(input: StockMediaInput): Promise<CallToolResult> {
  const exportDir = getExportDir();
  const commercial = input.commercial !== false;

  if (input.action === 'credits') {
    const entries = await readLedger(exportDir);
    return ok({
      success: true,
      count: entries.length,
      ledgerPath: join(exportDir, LEDGER_REL),
      creditsPath: join(exportDir, CREDITS_REL),
      creditsMarkdown: renderCreditsMarkdown(entries),
      entries,
    });
  }

  if (input.action === 'search') {
    const query = input.query?.trim();
    if (!query) return fail('search requires a non-empty query.');
    const type: StockMediaType = input.type ?? 'image';
    const limit = input.limit ?? 6;
    const providerChoice = input.provider ?? 'auto';
    const errors: string[] = [];
    let results: StockCandidate[] = [];

    const order: StockMediaProvider[] =
      providerChoice !== 'auto'
        ? [providerChoice]
        : type === 'video'
          ? [...(env('PEXELS_API_KEY') ? ['pexels' as const] : []), ...(env('PIXABAY_API_KEY') ? ['pixabay' as const] : []), 'wikimedia']
          : type === 'image'
            ? [...(env('PEXELS_API_KEY') ? ['pexels' as const] : []), ...(env('PIXABAY_API_KEY') ? ['pixabay' as const] : []), 'openverse', 'wikimedia']
            : [...(env('FREESOUND_API_KEY') ? ['freesound' as const] : []), 'openverse', 'wikimedia'];

    for (const p of order) {
      if (results.length >= limit) break;
      const need = limit - results.length;
      try {
        const chunk =
          p === 'openverse' ? await searchOpenverse(query, type, need, commercial)
            : p === 'wikimedia' ? await searchWikimedia(query, type, need, commercial)
              : p === 'pexels' ? await searchPexels(query, type, need, input.orientation)
                : p === 'pixabay' ? await searchPixabay(query, type, need, input.orientation)
                  : await searchFreesound(query, type, need, commercial);
        results.push(...chunk);
      } catch (e) {
        errors.push(`${p}: ${e instanceof Error ? e.message : String(e)}`);
      }
    }

    const setupHint =
      type === 'video' && !env('PEXELS_API_KEY') && !env('PIXABAY_API_KEY')
        ? 'No PEXELS_API_KEY or PIXABAY_API_KEY is set. Free official API keys unlock HD MP4 stock B-roll; currently searching Wikimedia Commons only.'
        : undefined;

    return ok({
      success: true,
      type,
      query,
      commercial,
      providersTried: order,
      count: results.length,
      results: results.slice(0, limit),
      ...(setupHint ? { setupHint } : {}),
      ...(errors.length ? { providerErrors: errors } : {}),
    });
  }

  // action === 'download'
  const cached = input.candidateId ? CACHE.get(input.candidateId) : undefined;
  if (input.candidateId && !cached) {
    return fail(`Unknown or expired candidateId "${input.candidateId}". Run action:"search" first, or pass url + license explicitly.`);
  }
  const downloadUrl = cached?.downloadUrl ?? input.url;
  if (!downloadUrl) return fail('download requires candidateId (from search) or url + license.');
  const rawLicense = cached?.license ?? input.license;
  const check = checkMediaLicense(rawLicense, commercial);
  if (!check.allowed) return fail(check.reason ?? 'License rejected.');

  const type: StockMediaType = cached?.type ?? input.type ?? 'image';
  const provider = cached?.provider ?? 'direct';
  const title = cached?.title ?? input.title ?? 'Untitled asset';
  const author = cached?.author ?? input.author ?? 'Unknown';
  const sourceUrl = cached?.sourceUrl ?? input.sourceUrl ?? downloadUrl;

  let res: Response;
  try {
    res = await safeFetch(downloadUrl, { headers: { 'User-Agent': 'PinePaperMCP/1.7.18' } });
  } catch (e) {
    return fail(`Download refused or failed: ${e instanceof Error ? e.message : String(e)}`);
  }
  if (!res.ok) return fail(`Download failed with HTTP ${res.status}.`);
  const contentType = res.headers.get('content-type') ?? cached?.mimeType ?? '';
  if (!mimeMatchesType(contentType, type)) {
    return fail(`Downloaded content-type "${contentType}" does not match requested type "${type}".`);
  }
  const contentLen = Number(res.headers.get('content-length') ?? 0);
  if (contentLen > MAX_DOWNLOAD_BYTES) {
    return fail(`Asset exceeds ${MAX_DOWNLOAD_BYTES / (1024 * 1024)} MB download limit.`);
  }
  const bytes = Buffer.from(await res.arrayBuffer());
  if (bytes.length > MAX_DOWNLOAD_BYTES) {
    return fail(`Asset exceeds ${MAX_DOWNLOAD_BYTES / (1024 * 1024)} MB download limit.`);
  }
  if (bytes.length === 0) return fail('Downloaded file is empty.');

  const ext = extFrom(downloadUrl, contentType, type);
  const baseName = slugify(input.filename ? stripExtension(input.filename) : title);
  const sha = createHash('sha256').update(bytes).digest('hex');
  const fileName = `${baseName}-${sha.slice(0, 8)}${ext}`;
  const targetDir = join(exportDir, '.media', type);
  await mkdir(targetDir, { recursive: true });
  const realRoot = await realpath(exportDir);
  const realTargetDir = await realpath(targetDir);
  if (realTargetDir !== realRoot && !realTargetDir.startsWith(realRoot + sep)) {
    return fail('Resolved media destination escapes export directory.');
  }
  const fullPath = resolve(realTargetDir, fileName);
  if (!fullPath.startsWith(realTargetDir + sep)) {
    return fail('Resolved media filename escapes destination directory.');
  }
  await writeFile(fullPath, bytes);
  const relPath = relative(realRoot, fullPath).replace(/\\/g, '/');

  const entries = (await readLedger(exportDir)).filter((e) => e.relativePath !== relPath);
  const entry: MediaLedgerEntry = {
    id: sha.slice(0, 12),
    provider,
    type,
    title,
    author,
    license: check.normalizedLicense,
    attributionRequired: check.attributionRequired,
    sourceUrl,
    relativePath: relPath,
    bytes: bytes.length,
    sha256: sha,
    fetchedAt: new Date().toISOString(),
  };
  entries.push(entry);
  const { ledgerPath, creditsPath } = await writeLedgerAndCredits(exportDir, entries);

  return ok({
    success: true,
    filePath: fullPath,
    relativePath: relPath,
    provider,
    type,
    title,
    author,
    license: check.normalizedLicense,
    attributionRequired: check.attributionRequired,
    sourceUrl,
    bytes: bytes.length,
    ledgerPath,
    creditsPath,
    note: check.attributionRequired
      ? `Saved to ${relPath}. Attribution required — recorded in CREDITS.md.`
      : `Saved to ${relPath}. Recorded in CREDITS.md. Verify model/property releases and trademarks before publishing.`,
  });
}
