/**
 * A real studio for tests that must see real frames: a static server over a studio build and a real headless
 * browser through the real PinePaperBrowserController. Opt-in, because the package does not carry a studio:
 *
 *   PINEPAPER_TEST_STUDIO_DIR=<a pineapple checkout with a built dist/>  bun test <file>
 *
 * Chromium is found through PUPPETEER_EXECUTABLE_PATH, else /opt/pw-browsers. No network beyond 127.0.0.1.
 */
import { createServer, type Server } from 'node:http';
import { existsSync, readdirSync } from 'node:fs';
import { readFile, stat } from 'node:fs/promises';
import { extname, join, normalize, resolve } from 'node:path';

export function realStudioDir(): string | null {
  const d = process.env.PINEPAPER_TEST_STUDIO_DIR?.trim();
  return d && existsSync(join(d, 'dist', 'editor.html')) ? resolve(d) : null;
}

export function chromePath(): string | null {
  const set = process.env.PUPPETEER_EXECUTABLE_PATH?.trim();
  if (set && existsSync(set)) return set;
  const root = '/opt/pw-browsers';
  if (!existsSync(root)) return null;
  for (const d of readdirSync(root).filter((n) => /^chromium-\d+$/.test(n))) {
    const p = join(root, d, 'chrome-linux64', 'chrome');
    if (existsSync(p)) return p;
  }
  return null;
}

const TYPES: Record<string, string> = {
  '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.json': 'application/json',
  '.wasm': 'application/wasm', '.css': 'text/css', '.html': 'text/html; charset=utf-8', '.svg': 'image/svg+xml',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.woff2': 'font/woff2', '.woff': 'font/woff', '.ttf': 'font/ttf',
};

/** dist/ first, then the checkout root for raw /js/ modules: the order the studio's own e2e server uses. */
export function serveStudio(root: string): Promise<{ server: Server; url: string }> {
  const server = createServer(async (req, res) => {
    let p = decodeURIComponent(new URL(req.url ?? '/', 'http://x').pathname);
    if (p === '/editor') p = '/editor.html';
    const rel = normalize(p).replace(/^(\.\.[/\\])+/, '');
    for (const base of [join(root, 'dist'), ...(p.startsWith('/js/') ? [root] : [])]) {
      const f = join(base, rel);
      if (!f.startsWith(base)) continue;
      try {
        if (!(await stat(f)).isFile()) continue;
        const body = await readFile(f);
        res.writeHead(200, {
          'content-type': TYPES[extname(f)] ?? 'application/octet-stream', 'cache-control': 'no-store',
          'cross-origin-opener-policy': 'same-origin', 'cross-origin-embedder-policy': 'credentialless',
        });
        return res.end(body);
      } catch { /* next */ }
    }
    res.writeHead(404); res.end('not found');
  });
  return new Promise((ok) => server.listen(0, '127.0.0.1', () => {
    const addr = server.address();
    ok({ server, url: `http://127.0.0.1:${typeof addr === 'object' && addr ? addr.port : 0}/editor` });
  }));
}

/**
 * Scenes as page code (run on the primary page through the controller). Small canvas so a window is cheap.
 * Each is a scene whose frame at t is NOT the same after `exportProject()` -> `loadProject()` on another page, or is.
 */
export const SCENES = {
  /** keyframed circle: a function of t, the project document carries it */
  keyframed: `(() => { app.setCanvasSize(320, 180); app.setBackgroundColor('#0f172a');
    const a = app.create('circle', { x: 40, y: 90, radius: 20, fillColor: '#f43f5e' });
    app.addAnimation(a, [{ time: 0, properties: { x: 40, y: 40 } }, { time: 2, properties: { x: 280, y: 140 } }, { time: 4, properties: { x: 40, y: 140 } }, { time: 6, properties: { x: 280, y: 40 } }], { timeUnits: 'seconds' });
    return 'ok'; })()`,
  /** 8 keyframed cards with shadows, a multiply blend and non-round numbers (6 s): the scene the engine's plans measure */
  cards: `(() => { app.setCanvasSize(320, 180); app.setBackgroundColor('#e2e8f0');
    for (let i = 0; i < 8; i++) { const c = app.create('rectangle', { x: 30.3 + i * 31.7, y: 90.1, width: 41.37, height: 57.91, cornerRadius: 6.7, fillColor: i % 2 ? '#0e7490' : '#fb7185', opacity: 0.91, shadowColor: 'rgba(0,0,0,0.4)', shadowBlur: 9.7, shadowOffset: [0, 4.3], blendMode: i % 2 ? 'multiply' : 'normal' });
      app.addAnimation(c, [{ time: 0, properties: { y: 41.7 + i * 1.3 } }, { time: 1.43, properties: { y: 131.9, opacity: 0.55 } }, { time: 3.1, properties: { y: 62.3 } }, { time: 4.7, properties: { y: 120.37, opacity: 0.8 } }, { time: 6, properties: { y: 41.7 + i * 1.3 } }], { timeUnits: 'seconds' }); }
    return 'ok'; })()`,
  /** a custom relation rule: code, which a project document cannot carry */
  customRule: `(() => { app.setCanvasSize(320, 180); app.setBackgroundColor('#e2e8f0');
    app.registerRelationRule('drift', { description: 'drift', params: {}, continuous: true, priority: 0, templates: [],
      compute: new Function('ctx', 'const { params, time } = ctx; return { x: 160 + 120 * Math.cos(time * 3 + params.index), y: 90 + 60 * Math.sin(time * 2 + params.index) };'),
      apply: (item, target, c) => { if (c) item.position = new paper.Point(c.x, c.y); } });
    for (let i = 0; i < 4; i++) { const it = app.create('rectangle', { x: 160, y: 90, width: 40, height: 24, fillColor: ['#38bdf8', '#f472b6', '#a3e635', '#fbbf24'][i] }); app.addRelation(it.data.id || it.id, null, 'drift', { index: i }); }
    return 'ok'; })()`,
  /** physics bodies: the world is not in the project document */
  physics: `(() => { app.setCanvasSize(320, 180); app.setBackgroundColor('#0f172a');
    const pw = app.physicsWorld; pw.init({ gravity: { x: 0, y: 980 } }); pw.createGround(170, 400);
    for (let i = 0; i < 6; i++) { const b = app.create('circle', { x: 40 + i * 48, y: 20 + (i % 3) * 20, radius: 12, fillColor: '#38bdf8' }); pw.addBody(b.data.id || b.id, { type: 'dynamic', restitution: 0.7 }); }
    return 'ok'; })()`,
  /** a seeded burst emitter: loadProject throws on it */
  emitter: `(() => { app.setCanvasSize(320, 180); app.setBackgroundColor('#0b1426');
    app.create('emitter', { mode: 'burst', seed: 3, bursts: [0, 1, 2, 3, 4, 5].map((t) => ({ t, x: 60 + t * 40, y: 90, count: 40 })), lifetime: 1.5, fadeIn: 0, fadeOut: 0.5, speed: [30, 120], size: 3, _bulkCreate: true });
    return 'ok'; })()`,
} as const;
