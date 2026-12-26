/**
 * One guarded fetch for every URL a model hands the server (CWE-918).
 *
 * The server fetches remote images, SVGs and media itself, because the
 * studio page's CSP refuses a third-party fetch. That makes this process a
 * proxy for whatever URL arrives in a tool call, and this process can reach
 * things the model's user never meant to expose: the loopback services of the
 * machine it runs on, the LAN, and a cloud host's metadata endpoint, which
 * hands out credentials. So a URL is resolved here and refused when any
 * address it resolves to is private, loopback, link-local or reserved.
 *
 * Three things a plain address check misses, and how each is closed:
 *  - REDIRECTS. A public URL can 302 to http://127.0.0.1/. Redirects are
 *    followed here, one hop at a time (at most MAX_REDIRECTS), and every
 *    Location is checked by the same rules before it is connected to.
 *  - DNS REBINDING. A name can resolve to a public address for the check and
 *    to 127.0.0.1 for the connection. The connection is pinned: node:http /
 *    node:https are given a `lookup` that returns exactly the addresses that
 *    were checked, so the socket cannot go anywhere else. TLS still verifies
 *    the certificate against the URL's host name (servername). The published
 *    bin runs under node, where this holds; bun may ignore `lookup`, and there
 *    it degrades to check-then-connect.
 *  - MAPPED FORMS. ::ffff:127.0.0.1 and 64:ff9b::7f00:1 are loopback in
 *    IPv6 clothing. BlockList matches IPv4 rules against mapped addresses;
 *    the NAT64 and 6to4 prefixes are unpacked and checked as IPv4.
 *
 * The opt-in: PINEPAPER_ALLOW_PRIVATE_NETWORK=1 allows loopback, private and
 * LAN addresses, for a local dev server. Cloud metadata addresses stay
 * refused with it set: nothing a design tool does needs them.
 *
 * A CONFIGURED PROXY. Behind a fake-IP DNS proxy every public
 * name resolves into 198.18.0.0/15 and only the proxy knows the real host, so a
 * direct connection cannot work and the address tells nothing. When the
 * operator has set HTTPS_PROXY / HTTP_PROXY (NO_PROXY is honoured), such a name
 * is fetched through that proxy BY NAME: a CONNECT tunnel for https, with TLS
 * still verified against the URL's host. Only that case uses the proxy. An
 * address literal, a name that resolves to a loopback, LAN or metadata address,
 * and every redirect hop are checked and refused exactly as before; a name
 * with public addresses still connects directly, pinned.
 *
 * node:http, node:https and node:dns are loaded lazily. This module is also
 * bundled into a Cloudflare Worker, which has none of them in the same form;
 * there, the literal address is still checked and the platform's own fetch
 * does the rest (Workers cannot open connections to private addresses).
 *
 * NO DEPENDENCY (1.6.29). This was built on undici, the package's only
 * runtime dependency besides zod, for its pinnable connect.lookup. node:http
 * takes the same `lookup`, so undici went, and with it about 25 network,
 * environment and wasm findings a supply-chain scanner counted against the
 * package. Every outbound request the server makes goes through this file:
 * safeFetch for a URL a model named, trustedFetch for the server's own
 * configured services (the hosted API, the icon libraries).
 *
 * Keep this file to node builtins, with no relative imports: the pinning test
 * loads it in a plain node process (bun cannot exercise pinning).
 */
import { BlockList, isIP } from 'node:net';

export const MAX_REDIRECTS = 5;

export interface ResolvedAddress { address: string; family: 4 | 6 }
/** What checkUrl returns: the checked addresses, and the proxy to reach the host through when it is known only by name. */
export type CheckedAddresses = ResolvedAddress[] & { viaProxy?: URL };

/** Seams for tests: DNS, and the pinned transport. */
export const safeFetchDeps: {
  lookup: (host: string) => Promise<ResolvedAddress[]>;
  request: (url: URL, addresses: CheckedAddresses, init: RequestInit) => Promise<Response>;
  /** The transport for trustedFetch: the same node request, unpinned. */
  trusted: (url: URL, init: RequestInit) => Promise<Response>;
} = {
  lookup: defaultLookup,
  request: (url, addresses, init) => pinnedRequest(url, addresses, init),
  trusted: (url, init) => nodeRequest(url, [], init),
};

const PRIVATE = new BlockList();
for (const [net, bits] of [
  ['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8],
  ['169.254.0.0', 16], ['172.16.0.0', 12], ['192.0.0.0', 24], ['192.0.2.0', 24],
  ['192.168.0.0', 16], ['198.18.0.0', 15], ['198.51.100.0', 24], ['203.0.113.0', 24],
  ['224.0.0.0', 4], ['240.0.0.0', 4],
] as const) PRIVATE.addSubnet(net, bits, 'ipv4');
for (const [net, bits] of [
  // 64:ff9b:1::/48 is NAT64 LOCAL-USE (RFC 8215): it translates to addresses
  // inside the operator's own network, so it is private, not unpacked.
  ['::', 96], ['::ffff:0:0:0', 96], ['64:ff9b:1::', 48], ['100::', 64],
  ['2001::', 32], ['2001:2::', 48], ['2001:10::', 28], ['2001:20::', 28], ['2001:db8::', 32],
  ['3fff::', 20], ['5f00::', 16], ['fc00::', 7], ['fe80::', 10], ['fec0::', 10], ['ff00::', 8],
] as const) PRIVATE.addSubnet(net, bits, 'ipv6');

/**
 * 198.18.0.0/15 is the benchmarking range (RFC 2544), and what a fake-IP DNS proxy answers with: every public name
 * resolves into it and only the proxy knows where it goes. With HTTPS_PROXY / HTTP_PROXY set, such a name is
 * fetched through that proxy by name (proxyFor). Without one it is refused like any private address, but said as what
 * it is, because a direct connection to that address goes nowhere.
 */
const FAKE_IP = new BlockList();
FAKE_IP.addSubnet('198.18.0.0', 15, 'ipv4');

/** Refused even with the opt-in. */
const METADATA = new BlockList();
for (const a of ['169.254.169.254', '169.254.170.2', '169.254.170.23', '100.100.100.200', '192.0.0.192']) METADATA.addAddress(a, 'ipv4');
METADATA.addAddress('fd00:ec2::254', 'ipv6');

/**
 * Everything this file reads from the environment, read in ONE place and only by these names (utils/env.ts lists
 * the rest of the package). One read site, not one per name: a supply-chain scanner counts each site.
 */
const OWN_VARS = ['PINEPAPER_ALLOW_PRIVATE_NETWORK', 'HTTPS_PROXY', 'https_proxy', 'HTTP_PROXY', 'http_proxy', 'ALL_PROXY', 'all_proxy', 'NO_PROXY', 'no_proxy'] as const;
function proxyVar(name: (typeof OWN_VARS)[number]): string | undefined {
  const vars = typeof process !== 'undefined' ? process.env : undefined;
  const value = vars && OWN_VARS.includes(name) ? vars[name] : undefined;
  return value && value.trim() ? value.trim() : undefined;
}

export function privateNetworkAllowed(): boolean {
  return /^(1|true|yes)$/i.test(proxyVar('PINEPAPER_ALLOW_PRIVATE_NETWORK') ?? '');
}

/**
 * The operator's HTTP proxy for this URL, or null: none set, the host is in NO_PROXY, or the proxy is of a kind this
 * file cannot speak (only http:// proxies, which is what CONNECT needs; socks and https proxies are not used).
 */
export function proxyFor(url: URL): URL | null {
  const host = url.hostname.replace(/^\[|\]$/g, '').toLowerCase();
  const exempt = (proxyVar('NO_PROXY') ?? proxyVar('no_proxy') ?? '').split(',').map((x) => x.trim().toLowerCase()).filter(Boolean);
  for (const entry of exempt) {
    if (entry === '*') return null;
    const bare = entry.replace(/^\*?\./, '').replace(/:\d+$/, '');
    if (bare && (host === bare || host.endsWith(`.${bare}`))) return null;
  }
  const all = proxyVar('ALL_PROXY') ?? proxyVar('all_proxy');
  const raw = url.protocol === 'https:'
    ? proxyVar('HTTPS_PROXY') ?? proxyVar('https_proxy') ?? all
    : proxyVar('HTTP_PROXY') ?? proxyVar('http_proxy') ?? all;
  if (!raw) return null;
  try {
    const proxy = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(raw) ? raw : `http://${raw}`);
    return proxy.protocol === 'http:' && proxy.hostname ? proxy : null;
  } catch {
    return null;
  }
}

/**
 * IPv4 addresses carried inside IPv6 transition/translation mechanisms:
 * IPv4-compatible, IPv4-mapped, IPv4-translated (SIIT), NAT64 (well-known and
 * local-use across RFC 6052 prefix lengths), Teredo (client + server), 6to4,
 * and ISATAP.
 */
function embeddedIPv4s(address: string): string[] {
  const groups = expandIPv6(address);
  if (!groups) return [];
  const out: string[] = [];
  const v4 = (hi: number, lo: number) => `${(hi >> 8) & 255}.${hi & 255}.${(lo >> 8) & 255}.${lo & 255}`;
  // IPv4-compatible ::/96
  if (groups.slice(0, 6).every((g) => g === 0)) out.push(v4(groups[6], groups[7]));
  // IPv4-mapped ::ffff:0:0/96
  if (groups.slice(0, 5).every((g) => g === 0) && groups[5] === 0xffff) out.push(v4(groups[6], groups[7]));
  // IPv4-translated ::ffff:0:0:0/96 (RFC 2765)
  if (groups.slice(0, 4).every((g) => g === 0) && groups[4] === 0xffff && groups[5] === 0) out.push(v4(groups[6], groups[7]));
  // Well-known NAT64 64:ff9b::/96 (RFC 6052)
  if (groups[0] === 0x64 && groups[1] === 0xff9b && groups.slice(2, 6).every((g) => g === 0)) out.push(v4(groups[6], groups[7]));
  // Local-use NAT64 64:ff9b:1::/48 (RFC 8215 / RFC 6052 prefix lengths)
  if (groups[0] === 0x64 && groups[1] === 0xff9b && groups[2] === 0x0001) {
    out.push(v4(groups[6], groups[7]));
    out.push(v4(((groups[4] & 0xff) << 8) | (groups[5] >> 8), ((groups[5] & 0xff) << 8) | (groups[6] >> 8)));
    out.push(v4(((groups[3] & 0xff) << 8) | (groups[4] & 0xff), groups[5]));
    out.push(v4(groups[3], ((groups[4] & 0xff) << 8) | (groups[5] >> 8)));
  }
  // Teredo 2001:0000::/32 (RFC 4380): both obfuscated client IPv4 and server IPv4
  if (groups[0] === 0x2001 && groups[1] === 0x0000) {
    out.push(v4(groups[6] ^ 0xffff, groups[7] ^ 0xffff));
    out.push(v4(groups[2], groups[3]));
  }
  // 6to4 2002::/16 (RFC 3056)
  if (groups[0] === 0x2002) out.push(v4(groups[1], groups[2]));
  // ISATAP (RFC 5214)
  if ((groups[4] & 0xfcff) === 0 && groups[5] === 0x5efe) out.push(v4(groups[6], groups[7]));
  return out;
}

function expandIPv6(address: string): number[] | null {
  let a = address.toLowerCase().split('%')[0];
  // A trailing dotted quad (::ffff:1.2.3.4) becomes two groups.
  const dotted = a.match(/^([^.]*:)(\d+\.\d+\.\d+\.\d+)$/);
  if (dotted) {
    const o = dotted[2].split('.').map(Number);
    if (o.length !== 4 || o.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) return null;
    a = `${dotted[1]}${((o[0] << 8) | o[1]).toString(16)}:${((o[2] << 8) | o[3]).toString(16)}`;
  }
  const parts = a.includes('::') ? a.split('::') : [a];
  if (parts.length > 2) return null;
  const h = parts[0] ? parts[0].split(':') : [];
  const t = parts.length === 2 && parts[1] ? parts[1].split(':') : [];
  if (parts.length === 2 && h.length + t.length > 8) return null;
  const fill = parts.length === 1 ? [] : new Array(8 - h.length - t.length).fill('0');
  const all = [...h, ...fill, ...t];
  if (all.length !== 8) return null;
  const parsed: number[] = [];
  for (const g of all) {
    if (!/^[0-9a-f]{1,4}$/.test(g)) return null;
    const n = parseInt(g, 16);
    if (Number.isNaN(n) || n < 0 || n > 0xffff) return null;
    parsed.push(n);
  }
  return parsed;
}

/** 'metadata' | 'private' | null (public). */
export function classifyAddress(address: string): 'metadata' | 'private' | null {
  const family = isIP(address);
  if (family === 0) return 'private'; // not an address at all: never connect to it
  const type = family === 4 ? 'ipv4' : 'ipv6';
  if (METADATA.check(address, type)) return 'metadata';
  let embeddedPrivate = false;
  if (family === 6) {
    for (const v4 of embeddedIPv4s(address)) {
      const inner = classifyAddress(v4);
      if (inner === 'metadata') return 'metadata';
      if (inner === 'private') embeddedPrivate = true;
    }
  }
  if (PRIVATE.check(address, type) || embeddedPrivate) return 'private';
  return null;
}

export class UnsafeUrlError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'UnsafeUrlError';
  }
}

async function defaultLookup(host: string): Promise<ResolvedAddress[]> {
  let dns: typeof import('node:dns/promises');
  try {
    dns = await import('node:dns/promises');
  } catch {
    return []; // no resolver (a Worker): the literal check already ran
  }
  const all = await dns.lookup(host, { all: true, verbatim: true });
  return all.map((r) => ({ address: r.address, family: r.family === 6 ? 6 : 4 }));
}

/**
 * Resolve a URL's host and refuse it unless every address is public.
 * Returns the checked addresses, which the connection is then pinned to.
 */
export async function checkUrl(input: string | URL): Promise<CheckedAddresses> {
  let url: URL;
  try {
    url = typeof input === 'string' ? new URL(input) : input;
  } catch {
    throw new UnsafeUrlError(`refused "${String(input)}" — not a valid URL.`);
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    throw new UnsafeUrlError(`refused ${url.href} — only http and https URLs are fetched.`);
  }
  const host = url.hostname.replace(/^\[|\]$/g, '');
  const literal = isIP(host);
  let addresses: CheckedAddresses;
  if (literal) {
    addresses = [{ address: host, family: literal === 6 ? 6 : 4 }];
  } else {
    addresses = await safeFetchDeps.lookup(host);
    if (!addresses.length && /(^|\.)localhost$/i.test(host)) addresses = [{ address: '127.0.0.1', family: 4 }];
  }
  const allowPrivate = privateNetworkAllowed();
  let viaProxy: URL | null = null;
  for (const { address } of addresses) {
    const kind = classifyAddress(address);
    const fakeIp = kind === 'private' && !literal && isIP(address) === 4 && FAKE_IP.check(address, 'ipv4');
    // Known only by name, and the operator has named a proxy: it is fetched through that, by name.
    if (fakeIp && (viaProxy ??= proxyFor(url))) continue;
    if (kind === 'metadata') {
      throw new UnsafeUrlError(`refused ${url.href} — it resolves to ${address}, a cloud metadata address. This is refused even with PINEPAPER_ALLOW_PRIVATE_NETWORK=1.`);
    }
    if (fakeIp && !allowPrivate) {
      throw new UnsafeUrlError(`refused ${url.href} — ${host} resolves to ${address}, an address a fake-IP DNS proxy hands out (198.18.0.0/15), so the real host is known only to that proxy. Set ${url.protocol === 'https:' ? 'HTTPS_PROXY' : 'HTTP_PROXY'} to that proxy's http:// address in this server's environment and the file is fetched through it; or download the file and import it by local path; or set PINEPAPER_ALLOW_PRIVATE_NETWORK=1 if this network routes those addresses itself.`);
    }
    if (kind === 'private' && !allowPrivate) {
      throw new UnsafeUrlError(`refused ${url.href} — it resolves to ${address}, a private address. Set PINEPAPER_ALLOW_PRIVATE_NETWORK=1 to allow local hosts.`);
    }
  }
  if (viaProxy) addresses.viaProxy = viaProxy;
  return addresses;
}

const REDIRECT = new Set([301, 302, 303, 307, 308]);
const NULL_BODY = new Set([101, 103, 204, 205, 304]);

/**
 * fetch(), with every hop's address checked and the connection pinned to it.
 * Redirects are followed here; `init.redirect` is ignored. The body is read
 * in full before returning, so the per-request connection can be closed.
 */
export async function safeFetch(input: string | URL, init: RequestInit = {}): Promise<Response> {
  let url = typeof input === 'string' ? new URL(input) : input;
  for (let hop = 0; ; hop++) {
    const addresses = await checkUrl(url);
    const res = await safeFetchDeps.request(url, addresses, { ...init, redirect: 'manual' });
    if (!REDIRECT.has(res.status)) return res;
    const location = res.headers.get('location');
    if (!location) return res;
    if (hop >= MAX_REDIRECTS) {
      throw new UnsafeUrlError(`refused ${input} — more than ${MAX_REDIRECTS} redirects.`);
    }
    url = new URL(location, url);
  }
}

/** The request body as bytes: what the server sends is a string or bytes, never a stream. */
function bodyBytes(body: unknown): Buffer | null {
  if (body === undefined || body === null) return null;
  if (typeof body === 'string') return Buffer.from(body);
  if (body instanceof URLSearchParams) return Buffer.from(body.toString());
  if (body instanceof ArrayBuffer) return Buffer.from(body);
  if (ArrayBuffer.isView(body)) return Buffer.from(body.buffer, body.byteOffset, body.byteLength);
  throw new TypeError('safe-fetch sends a string, URLSearchParams or bytes as a request body, not a stream');
}

/** Response headers from node's IncomingMessage, repeated ones (set-cookie) kept. */
function toHeaders(raw: Record<string, string | string[] | undefined>): Headers {
  const h = new Headers();
  for (const [k, v] of Object.entries(raw)) {
    if (Array.isArray(v)) for (const x of v) h.append(k, x);
    else if (v !== undefined) h.append(k, v);
  }
  return h;
}

/** No byte arrives for this long: the request is abandoned. */
const IDLE_TIMEOUT_MS = 120_000;

/**
 * One request over node:http / node:https, its connection pinned to `addresses` when there are any. The whole body is
 * read before returning. Where node:http is missing (a Worker), the platform fetch, which cannot reach private
 * addresses.
 */
async function nodeRequest(url: URL, addresses: ResolvedAddress[], init: RequestInit, proxy?: URL): Promise<Response> {
  // A Cloudflare Worker (mcp-cloud bundles this file) may offer a node:https shim over its own fetch; the platform
  // fetch is used there directly, as before undici went: a Worker cannot open connections to private addresses.
  const worker = typeof navigator !== 'undefined' && (navigator as { userAgent?: string }).userAgent === 'Cloudflare-Workers';
  const secure = url.protocol === 'https:';
  const mod = worker ? null : await (secure ? import('node:https') : import('node:http')).catch(() => null);
  if (!mod || typeof mod.request !== 'function') return fetch(url, init);
  const headers: Record<string, string> = {};
  new Headers(init.headers).forEach((v, k) => { headers[k] = v; });
  const body = bodyBytes(init.body);
  if (body && headers['content-length'] === undefined) headers['content-length'] = String(body.length);
  const host = url.hostname.replace(/^\[|\]$/g, '');
  const pinned = addresses.length
    ? (_h: string, opts: { all?: boolean }, cb: (...a: unknown[]) => void) => {
      if (opts && opts.all) cb(null, addresses);
      else cb(null, addresses[0].address, addresses[0].family);
    }
    : undefined;
  // Through a proxy the host is reached by name: https over a CONNECT tunnel (TLS end to end, verified against the
  // host), http by asking the proxy for the absolute URL.
  const tunnel = proxy && secure ? await proxyTunnel(proxy, host, Number(url.port) || 443, init.signal ?? undefined) : null;
  // The tunnel is handed over by a one-request agent: with `agent: false` node ignores a createConnection option and
  // resolves the host itself.
  const tunnelAgent = tunnel ? Object.assign(new mod.Agent({ keepAlive: false }), { createConnection: () => tunnel }) : null;
  const viaProxy: Record<string, unknown> = !proxy ? {}
    : tunnelAgent ? { agent: tunnelAgent }
      : { host: proxy.hostname.replace(/^\[|\]$/g, ''), port: Number(proxy.port) || 80, path: url.href, setHost: false };
  if (proxy && !secure) {
    headers.host = url.host;
    const auth = proxyAuthorization(proxy);
    if (auth) headers['proxy-authorization'] = auth;
  }
  return new Promise<Response>((resolve, reject) => {
    const options = {
      method: (init.method || 'GET').toUpperCase(),
      headers,
      ...(pinned && !proxy ? { lookup: pinned as never } : {}),
      ...(secure && !isIP(host) ? { servername: host } : {}),
      agent: false as false | import('node:http').Agent,
      ...viaProxy,
    };
    const onResponse = (res: import('node:http').IncomingMessage) => {
      const chunks: Buffer[] = [];
      res.on('data', (c: Buffer) => chunks.push(c));
      res.on('error', reject);
      res.on('end', () => {
        const status = res.statusCode || 0;
        resolve(new Response(NULL_BODY.has(status) ? null : Buffer.concat(chunks), { status, statusText: res.statusMessage || '', headers: toHeaders(res.headers) }));
      });
    };
    // A plain-http request through a proxy is addressed to the proxy; every other request to the URL itself.
    const req = proxy && !secure ? mod.request(options, onResponse) : mod.request(url, options, onResponse);
    req.setTimeout(IDLE_TIMEOUT_MS, () => req.destroy(new Error(`no response from ${url.host} in ${IDLE_TIMEOUT_MS / 1000} s`)));
    req.on('error', reject);
    const signal = init.signal;
    if (signal) {
      if (signal.aborted) { req.destroy(new Error('aborted')); return; }
      signal.addEventListener('abort', () => req.destroy(new Error('aborted')), { once: true });
    }
    if (body) req.write(body);
    req.end();
  });
}

function pinnedRequest(url: URL, addresses: CheckedAddresses, init: RequestInit): Promise<Response> {
  return nodeRequest(url, addresses, init, addresses.viaProxy);
}

function proxyAuthorization(proxy: URL): string | null {
  if (!proxy.username) return null;
  return `Basic ${Buffer.from(`${decodeURIComponent(proxy.username)}:${decodeURIComponent(proxy.password)}`).toString('base64')}`;
}

/** A TLS socket to host:port through the proxy's CONNECT tunnel, the certificate verified against `host`. */
async function proxyTunnel(proxy: URL, host: string, port: number, signal?: AbortSignal): Promise<import('node:tls').TLSSocket> {
  const http = await import('node:http');
  const tls = await import('node:tls');
  const target = `${host.includes(':') ? `[${host}]` : host}:${port}`;
  const auth = proxyAuthorization(proxy);
  return new Promise((resolve, reject) => {
    const req = http.request({
      host: proxy.hostname.replace(/^\[|\]$/g, ''),
      port: Number(proxy.port) || 80,
      method: 'CONNECT',
      path: target,
      headers: { host: target, ...(auth ? { 'proxy-authorization': auth } : {}) },
      agent: false,
    });
    req.setTimeout(IDLE_TIMEOUT_MS, () => req.destroy(new Error(`no answer from the proxy ${proxy.host} in ${IDLE_TIMEOUT_MS / 1000} s`)));
    req.on('error', (e) => reject(new Error(`could not reach the proxy ${proxy.host}: ${e.message}`)));
    req.on('connect', (res, socket) => {
      if (res.statusCode !== 200) {
        socket.destroy();
        reject(new Error(`the proxy ${proxy.host} refused a tunnel to ${target} (${res.statusCode} ${res.statusMessage || ''})`.trim()));
        return;
      }
      const secured = tls.connect({ socket, ...(isIP(host) ? {} : { servername: host }) });
      secured.once('error', reject);
      resolve(secured);
    });
    if (signal) {
      if (signal.aborted) { req.destroy(new Error('aborted')); return; }
      signal.addEventListener('abort', () => req.destroy(new Error('aborted')), { once: true });
    }
    req.end();
  });
}

/** A request carrying one of these is a credentialed request: the key may only go where it was configured to go. */
const CREDENTIAL_HEADERS = ['authorization', 'cookie', 'proxy-authorization'];
/** A credentialed request follows at most this many redirects, all on its own origin. */
export const MAX_CREDENTIALED_REDIRECTS = 3;

/** Raised when a credentialed request is refused; the message never contains the credential. */
export class CredentialRefusedError extends Error {
  constructor(message: string) { super(message); this.name = 'CredentialRefusedError'; }
}

function carriesCredentials(init: RequestInit): boolean {
  if (!init.headers) return false;
  let found = false;
  new Headers(init.headers).forEach((_v, k) => { if (CREDENTIAL_HEADERS.includes(k.toLowerCase())) found = true; });
  return found;
}

function withoutCredentials(init: RequestInit): RequestInit {
  const headers = new Headers(init.headers);
  for (const h of CREDENTIAL_HEADERS) headers.delete(h);
  return { ...init, headers };
}

const LOOPBACK_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);

/** https, or http to this machine (a local worker). Nothing else may be sent a key, and no key rides in the URL. */
function assertMayReceiveCredentials(url: URL): void {
  if (url.username || url.password) {
    throw new CredentialRefusedError(`refused ${url.origin}: the URL carries a user name or password. The API key was not sent.`);
  }
  if (url.protocol === 'https:') return;
  if (url.protocol === 'http:' && LOOPBACK_HOSTS.has(url.hostname)) return;
  throw new CredentialRefusedError(
    `refused ${url.origin}: PINEPAPER_CLOUD_URL must be https (http is accepted only for localhost, 127.0.0.1 or [::1], for local development). The API key was not sent.`,
  );
}

/**
 * A request to a service the server itself is configured with: the hosted API (PINEPAPER_CLOUD_URL, which may be a
 * local dev server) and the icon libraries' fixed hosts. Not a URL a model named, so no private-address check.
 * Kept here so the package's network access is this one file.
 *
 * A request with no credentials follows redirects like fetch. One that carries Authorization/Cookie (the account
 * key) is held to the origin it was sent to: https or loopback only, no credentials in the URL, at most
 * MAX_CREDENTIALED_REDIRECTS hops, and the header is sent ONLY to the original origin. A redirect to another origin
 * is followed without credentials when the request is a GET or HEAD and stopped (an error, nothing sent there)
 * otherwise; https -> http is never followed.
 */
export async function trustedFetch(input: string | URL, init: RequestInit = {}): Promise<Response> {
  let url = typeof input === 'string' ? new URL(input) : input;
  let current = init;
  let credentialed = carriesCredentials(init);
  if (credentialed) assertMayReceiveCredentials(url);
  const origin = url.origin;
  const method = (init.method || 'GET').toUpperCase();
  for (let hop = 0; ; hop++) {
    const res = await safeFetchDeps.trusted(url, current);
    if (!REDIRECT.has(res.status) || init.redirect === 'manual') return res;
    const location = res.headers.get('location');
    if (!location) return res;
    if (hop >= (credentialed ? MAX_CREDENTIALED_REDIRECTS : MAX_REDIRECTS)) {
      if (credentialed) throw new CredentialRefusedError(`stopped ${origin}: more than ${MAX_CREDENTIALED_REDIRECTS} redirects.`);
      return res;
    }
    const next = new URL(location, url);
    if (credentialed && next.origin !== origin) {
      if (url.protocol === 'https:' && next.protocol !== 'https:') {
        throw new CredentialRefusedError(`stopped ${origin}: it redirected from https to ${next.protocol.replace(':', '')}. The API key was not sent there.`);
      }
      if (method !== 'GET' && method !== 'HEAD') {
        throw new CredentialRefusedError(`stopped ${origin}: it redirected a ${method} to another origin (${next.origin}). The API key was not sent there.`);
      }
      current = withoutCredentials(current);
      credentialed = false;
    }
    url = next;
  }
}

/**
 * Direct HTTP GET/health probe restricted strictly to loopback (127.0.0.1 / [::1]).
 * Kept in safe-fetch.ts so every node:http call in the package stays in one module.
 */
export async function loopbackHealthFetch(
  rawUrl: string,
  headers: Record<string, string>,
  timeoutMs = 1000,
): Promise<{ status: number; body: string } | null> {
  let target: URL;
  try {
    target = new URL(rawUrl);
  } catch {
    return null;
  }
  if (target.protocol !== 'http:') return null;
  if (target.hostname !== '127.0.0.1' && target.hostname !== '[::1]') return null;
  const port = Number(target.port);
  if (!Number.isInteger(port) || port <= 0 || port > 65535) return null;

  const { request: httpRequest } = await import('node:http');
  return new Promise<{ status: number; body: string } | null>((resolvePromise) => {
    const req = httpRequest(
      {
        hostname: target.hostname.replace(/^\[|\]$/g, ''),
        port,
        path: `${target.pathname}${target.search}`,
        method: 'GET',
        headers,
        timeout: timeoutMs,
      },
      (res) => {
        const status = res.statusCode ?? 0;
        const chunks: Buffer[] = [];
        res.on('data', (c: Buffer) => chunks.push(c));
        res.on('end', () => resolvePromise({ status, body: Buffer.concat(chunks).toString('utf8') }));
      },
    );
    req.on('timeout', () => {
      req.destroy();
      resolvePromise(null);
    });
    req.on('error', () => resolvePromise(null));
    req.end();
  });
}

/** The most a page on this computer may send to the server beside it. */
const LOOPBACK_BODY_LIMIT = 4_000_000;
/**
 * Bind an HTTP server strictly on IPv4 loopback (127.0.0.1:0).
 * Kept in safe-fetch.ts so node:http stays confined to this single file.
 * A handler sees who asked (host, origin) and, of a POST, what was sent; whether that is allowed is the handler's to say.
 */
export async function createLoopbackHttpServer(
  handler: (
    req: { method: string; url: string; host: string; origin: string | null; body: string },
    send: (status: number, headers: Record<string, string | number>, body?: Buffer | string, headOnly?: boolean) => void,
  ) => void,
): Promise<{ url: string; close: () => Promise<void> }> {
  const { createServer } = await import('node:http');
  const server = createServer((req, res) => {
    const send = (status: number, headers: Record<string, string | number>, body?: Buffer | string, headOnly = false) => {
      res.writeHead(status, headers);
      if (headOnly || body === undefined) res.end();
      else res.end(body);
    };
    const method = (req.method || 'GET').toUpperCase(), asked = { method, url: req.url || '/', host: req.headers.host ?? '', origin: req.headers.origin ?? null };
    if (method !== 'POST') { handler({ ...asked, body: '' }, send); return; }
    const parts: Buffer[] = [];
    let size = 0;
    req.on('data', (chunk: Buffer) => {
      size += chunk.length;
      if (size <= LOOPBACK_BODY_LIMIT) { parts.push(chunk); return; }
      if (!res.headersSent) send(413, { 'Content-Type': 'text/plain' }, 'too much');
      req.destroy();
    });
    req.on('end', () => { if (size <= LOOPBACK_BODY_LIMIT) handler({ ...asked, body: Buffer.concat(parts).toString('utf8') }, send); });
  });

  await new Promise<void>((resolveListen, rejectListen) => {
    server.once('error', rejectListen);
    server.listen(0, '127.0.0.1', () => {
      server.removeListener('error', rejectListen);
      resolveListen();
    });
  });

  const addr = server.address();
  if (!addr || typeof addr === 'string') {
    await new Promise<void>((r) => server.close(() => r()));
    throw new Error('Loopback server failed to bind an IPv4 loopback port');
  }

  return {
    url: `http://127.0.0.1:${addr.port}`,
    // A page left open keeps its connection, and close() alone would wait for it.
    close: () => new Promise<void>((resolveClose) => { server.close(() => resolveClose()); server.closeAllConnections?.(); }),
  };
}

export interface PinnedBrowserProxy {
  url: string;
  lastRefusal(): UnsafeUrlError | null;
  clearRefusal(): void;
  close(): Promise<void>;
}

/** Parse a `CONNECT` authority (`host:port` or `[ipv6]:port`) without backtracking regexes. */
function parseConnectAuthority(raw: string): { host: string; port: number } | null {
  if (!raw || raw.length > 512) return null;
  let host: string;
  let portStr: string;
  if (raw.startsWith('[')) {
    const close = raw.indexOf(']');
    if (close <= 1 || raw.charAt(close + 1) !== ':') return null;
    host = raw.slice(1, close);
    portStr = raw.slice(close + 2);
  } else {
    const colon = raw.lastIndexOf(':');
    if (colon <= 0) return null;
    host = raw.slice(0, colon);
    portStr = raw.slice(colon + 1);
    if (host.includes('[') || host.includes(']')) return null;
  }
  if (!host || /[\s/@\\]/.test(host) || !/^\d{1,5}$/.test(portStr)) return null;
  const port = Number(portStr);
  if (!Number.isInteger(port) || port < 1 || port > 65535) return null;
  return { host, port };
}

function isSelfProxyLoop(addresses: ResolvedAddress[], port: number, proxyPort: number): boolean {
  if (port !== proxyPort) return false;
  return addresses.some((a) => {
    const n = a.address.toLowerCase();
    return n === '127.0.0.1' || n === '::1' || n === '::ffff:127.0.0.1' || n === '::ffff:7f00:1' || n === '0.0.0.0' || n === '::';
  });
}

async function connectPinned(
  addresses: ResolvedAddress[],
  port: number,
  timeoutMs = IDLE_TIMEOUT_MS,
): Promise<import('node:net').Socket> {
  if (!addresses.length) throw new Error('no resolved addresses to connect to');
  const { connect } = await import('node:net');
  let lastErr: Error | null = null;
  for (const addr of addresses) {
    try {
      const sock = await new Promise<import('node:net').Socket>((resolveConn, rejectConn) => {
        const s = connect({ host: addr.address, port, family: addr.family });
        const onTimeout = () => {
          s.destroy(new Error(`no response from ${addr.address}:${port} in ${timeoutMs / 1000} s`));
        };
        const onError = (err: Error) => {
          s.removeListener('connect', onConnect);
          s.removeListener('timeout', onTimeout);
          s.destroy();
          rejectConn(err);
        };
        const onConnect = () => {
          s.removeListener('error', onError);
          s.setTimeout(timeoutMs, () => s.destroy());
          resolveConn(s);
        };
        s.setTimeout(timeoutMs, onTimeout);
        s.once('error', onError);
        s.once('connect', onConnect);
      });
      return sock;
    } catch (e) {
      lastErr = e instanceof Error ? e : new Error(String(e));
    }
  }
  throw lastErr ?? new Error(`could not connect to port ${port}`);
}

async function connectViaUpstreamProxy(proxy: URL, host: string, port: number): Promise<import('node:net').Socket> {
  const { request: httpRequest } = await import('node:http');
  const target = `${host.includes(':') ? `[${host}]` : host}:${port}`;
  const auth = proxyAuthorization(proxy);
  return new Promise((resolveTunnel, rejectTunnel) => {
    const req = httpRequest({
      host: proxy.hostname.replace(/^\[|\]$/g, ''),
      port: Number(proxy.port) || 80,
      method: 'CONNECT',
      path: target,
      headers: { host: target, ...(auth ? { 'proxy-authorization': auth } : {}) },
      agent: false,
    });
    req.setTimeout(IDLE_TIMEOUT_MS, () => req.destroy(new Error(`no answer from proxy ${proxy.host}`)));
    req.on('error', (e) => rejectTunnel(new Error(`could not reach proxy ${proxy.host}: ${e.message}`)));
    req.on('connect', (res, socket, head) => {
      if (res.statusCode !== 200) {
        socket.destroy();
        rejectTunnel(new Error(`proxy ${proxy.host} refused tunnel to ${target} (${res.statusCode ?? 0})`));
        return;
      }
      if (head && head.length > 0) socket.unshift(head);
      socket.setTimeout(IDLE_TIMEOUT_MS, () => socket.destroy());
      resolveTunnel(socket);
    });
    req.end();
  });
}

/**
 * Local validating HTTP/CONNECT proxy on IPv4 loopback for isolated browser pages.
 * Every HTTP request and HTTPS/WS `CONNECT` tunnel resolves and validates the target
 * once via `checkUrl()`, then connects directly to the validated literal IP address
 * so DNS rebinding between guard check and browser socket connect cannot reach
 * private, loopback, or metadata endpoints.
 */
export async function createPinnedBrowserProxy(): Promise<PinnedBrowserProxy> {
  const { createServer, Agent, request: httpRequest } = await import('node:http');
  const activeSockets = new Set<import('node:net').Socket>();
  let refusal: UnsafeUrlError | null = null;
  let proxyPort = 0;

  const track = (socket: import('node:net').Socket) => {
    activeSockets.add(socket);
    socket.once('close', () => { activeSockets.delete(socket); });
  };

  const server = createServer((clientReq, clientRes) => {
    void (async () => {
      let target: URL;
      let addresses: CheckedAddresses;
      try {
        target = new URL(clientReq.url || '');
        if (target.protocol !== 'http:') {
          throw new UnsafeUrlError(`refused ${target.href} — only http requests are proxied.`);
        }
        addresses = await checkUrl(target);
        const port = Number(target.port) || 80;
        if (isSelfProxyLoop(addresses, port, proxyPort)) {
          throw new UnsafeUrlError(`refused ${target.href} — loopback proxy recursion is not allowed.`);
        }
      } catch (e) {
        if (e instanceof UnsafeUrlError) refusal = e;
        const msg = e instanceof Error ? e.message : String(e);
        if (!clientRes.headersSent && !clientRes.destroyed) {
          clientRes.writeHead(403, { 'content-type': 'text/plain', 'x-pinepaper-blocked': '1', connection: 'close' });
          clientRes.end(msg);
        } else {
          clientRes.destroy();
        }
        return;
      }

      const headers: Record<string, string | string[]> = {};
      for (const [k, v] of Object.entries(clientReq.headers)) {
        if (v === undefined) continue;
        const lower = k.toLowerCase();
        if (lower === 'proxy-connection' || lower === 'proxy-authorization' || lower === 'keep-alive' || lower === 'connection') continue;
        headers[lower] = v;
      }
      headers.host = target.host;
      headers.connection = 'close';

      let upstreamSocket: import('node:net').Socket | null = null;
      try {
        const port = Number(target.port) || 80;
        let options: import('node:http').RequestOptions;
        if (addresses.viaProxy) {
          const auth = proxyAuthorization(addresses.viaProxy);
          if (auth) headers['proxy-authorization'] = auth;
          options = {
            host: addresses.viaProxy.hostname.replace(/^\[|\]$/g, ''),
            port: Number(addresses.viaProxy.port) || 80,
            path: target.href,
            method: clientReq.method || 'GET',
            headers,
            agent: false,
          };
        } else {
          upstreamSocket = await connectPinned(addresses, port);
          track(upstreamSocket);
          const pinnedAgent = Object.assign(new Agent({ keepAlive: false }), { createConnection: () => upstreamSocket! });
          options = {
            hostname: target.hostname.replace(/^\[|\]$/g, ''),
            port,
            path: `${target.pathname}${target.search}`,
            method: clientReq.method || 'GET',
            headers,
            agent: pinnedAgent,
          };
        }

        const upstreamReq = httpRequest(options, (upstreamRes) => {
          if (clientRes.destroyed) {
            upstreamRes.destroy();
            return;
          }
          const respHeaders = { ...upstreamRes.headers, connection: 'close' };
          clientRes.writeHead(upstreamRes.statusCode || 502, upstreamRes.statusMessage, respHeaders);
          upstreamRes.pipe(clientRes);
        });
        upstreamReq.setTimeout(IDLE_TIMEOUT_MS, () => upstreamReq.destroy(new Error('upstream timeout')));
        upstreamReq.on('error', (err) => {
          if (upstreamSocket && !upstreamSocket.destroyed) upstreamSocket.destroy();
          if (!clientRes.headersSent && !clientRes.destroyed) {
            clientRes.writeHead(502, { 'content-type': 'text/plain', connection: 'close' });
            clientRes.end(err.message);
          } else if (!clientRes.destroyed) {
            clientRes.destroy();
          }
        });
        clientReq.on('aborted', () => {
          upstreamReq.destroy();
          if (upstreamSocket && !upstreamSocket.destroyed) upstreamSocket.destroy();
        });
        clientReq.pipe(upstreamReq);
      } catch (e) {
        if (upstreamSocket && !upstreamSocket.destroyed) upstreamSocket.destroy();
        if (!clientRes.headersSent && !clientRes.destroyed) {
          clientRes.writeHead(502, { 'content-type': 'text/plain', connection: 'close' });
          clientRes.end(e instanceof Error ? e.message : String(e));
        } else if (!clientRes.destroyed) {
          clientRes.destroy();
        }
      }
    })();
  });

  server.on('connection', (socket) => { track(socket); });

  server.on('connect', (req, clientSocket, head) => {
    const netClient = clientSocket as import('node:net').Socket;
    track(netClient);
    let clientGone = false;
    const onClientGone = () => { clientGone = true; };
    netClient.once('close', onClientGone);
    netClient.once('error', () => { clientGone = true; netClient.destroy(); });

    void (async () => {
      const auth = parseConnectAuthority(req.url || '');
      if (!auth) {
        if (!clientGone && netClient.writable) netClient.end('HTTP/1.1 400 Bad Request\r\nConnection: close\r\n\r\n');
        else netClient.destroy();
        return;
      }

      let addresses: CheckedAddresses;
      try {
        const hostForUrl = auth.host.includes(':') ? `[${auth.host}]` : auth.host;
        addresses = await checkUrl(new URL(`https://${hostForUrl}:${auth.port}/`));
        if (isSelfProxyLoop(addresses, auth.port, proxyPort)) {
          throw new UnsafeUrlError(`refused ${auth.host}:${auth.port} — loopback proxy recursion is not allowed.`);
        }
      } catch (e) {
        if (e instanceof UnsafeUrlError) refusal = e;
        if (!clientGone && netClient.writable) netClient.end('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n');
        else netClient.destroy();
        return;
      }

      let upstream: import('node:net').Socket;
      try {
        upstream = addresses.viaProxy
          ? await connectViaUpstreamProxy(addresses.viaProxy, auth.host, auth.port)
          : await connectPinned(addresses, auth.port);
      } catch {
        if (!clientGone && netClient.writable) netClient.end('HTTP/1.1 502 Bad Gateway\r\nConnection: close\r\n\r\n');
        else netClient.destroy();
        return;
      }

      track(upstream);
      netClient.removeListener('close', onClientGone);
      if (clientGone || netClient.destroyed) {
        upstream.destroy();
        return;
      }

      const closeBoth = () => {
        if (!netClient.destroyed) netClient.destroy();
        if (!upstream.destroyed) upstream.destroy();
      };
      netClient.on('error', closeBoth);
      upstream.on('error', closeBoth);
      netClient.on('close', () => { if (!upstream.destroyed) upstream.destroy(); });
      upstream.on('close', () => { if (!netClient.destroyed) netClient.destroy(); });

      netClient.write('HTTP/1.1 200 Connection Established\r\n\r\n');
      if (head && head.length > 0) upstream.write(head);
      netClient.pipe(upstream);
      upstream.pipe(netClient);
    })();
  });

  await new Promise<void>((resolveListen, rejectListen) => {
    server.once('error', rejectListen);
    server.listen(0, '127.0.0.1', () => {
      server.removeListener('error', rejectListen);
      resolveListen();
    });
  });

  const addr = server.address();
  if (!addr || typeof addr === 'string') {
    await new Promise<void>((r) => server.close(() => r()));
    throw new Error('Pinned browser proxy failed to bind an IPv4 loopback port');
  }
  proxyPort = addr.port;

  return {
    url: `http://127.0.0.1:${addr.port}`,
    lastRefusal: () => refusal,
    clearRefusal: () => { refusal = null; },
    close: () => {
      for (const s of activeSockets) {
        if (!s.destroyed) s.destroy();
      }
      activeSockets.clear();
      return new Promise<void>((resolveClose) => server.close(() => resolveClose()));
    },
  };
}
