/**
 * The local editor's own small server: one page, on this computer, for one drawing.
 *
 * WHO MAY ASK. It listens on 127.0.0.1 only. Its address has a secret of 32 characters in it, told to nobody but the window that is opened.
 * A request must name this server as its host (so a web page that points its own name here gets nothing) and a change must come from
 * this very page. WHAT IT CAN DO. Change this drawing's file and make its film again. It takes no path and lists no folder.
 *
 * The drawing runs where it always does: in a worker, in a frame with an origin of its own and no way to ask for anything (sandbox.ts).
 */
import { randomBytes, timingSafeEqual } from 'node:crypto';
import { createLoopbackHttpServer } from '../../utils/safe-fetch.js';
import { gather } from '../draw.js';
import { FRAME_PAGE } from '../sandbox.js';
import { editorPage } from './page.js';
import type { EditorChange, EditorSession } from './session.js';

export interface EditorDoor {
  session: EditorSession;
  resolvePicture: (path: string) => Promise<{ src: string } | { error: string }>;
  /** Films the drawing as it is in its file. Answers why not, or null. */
  film: () => Promise<string | null>;
  /** Makes the picture a scene of items beside it. Answers the file and what is in it, or why not. */
  editable?: () => Promise<{ file: string; items: number; note: string } | { error: string }>;
  /** Opens that scene in PinePaper Studio, in a window. Answers why not, or null. */
  openScene?: () => Promise<string | null>;
}

const same = (a: string, b: string): boolean => a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));
const FRAME_POLICY = "sandbox allow-scripts; default-src 'none'; script-src 'unsafe-inline' blob:; worker-src blob:; frame-ancestors 'self'";
const ALWAYS = { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer', 'Cross-Origin-Opener-Policy': 'same-origin' };

export async function startEditor(door: EditorDoor): Promise<{ url: string; close: () => Promise<void> }> {
  const secret = randomBytes(24).toString('base64url'), nonce = randomBytes(16).toString('base64');
  let own = '', filming = false, last: Promise<unknown> = Promise.resolve();
  // One after the other: two changes at once would each start from the same text, and one would be lost.
  const inTurn = <T>(work: () => Promise<T>): Promise<T> => { const next = last.then(work, work); last = next.catch(() => undefined); return next; };
  const answer = async (path: string, method: string, body: string): Promise<{ status: number; type: string; policy?: string; body: string }> => {
    const json = (value: unknown, status = 200) => ({ status, type: 'application/json', body: JSON.stringify(value) });
    if (method === 'GET') {
      if (path === '') return { status: 200, type: 'text/html; charset=utf-8', body: editorPage(nonce), policy: `default-src 'none'; script-src 'nonce-${nonce}'; style-src 'nonce-${nonce}'; connect-src 'self'; frame-src 'self'; img-src 'self' data: blob:; base-uri 'none'; form-action 'none'; frame-ancestors 'none'` };
      if (path === 'frame') return { status: 200, type: 'text/html; charset=utf-8', body: FRAME_PAGE, policy: FRAME_POLICY };
      if (path === 'version') return json({ version: filming ? -1 : await inTurn(() => door.session.look()), filming });
      if (path === 'state') return json(await door.session.state());
      if (path === 'stage' || path === 'stage-whole') {
        const { source, made } = door.session, got = await gather(source, door.resolvePicture, made.brand ?? null, path === 'stage' ? made.parts : undefined, path === 'stage');
        return 'error' in got ? json({ error: got.error }) : { status: 200, type: 'application/json', body: got.stage };
      }
    }
    if (method === 'POST' && path === 'change') {
      let change: EditorChange;
      try { change = JSON.parse(body) as EditorChange; } catch { return json({ error: 'not understood' }, 400); }
      // The film is made from the file, and the file is written again after it: a change in between would be lost.
      const error = filming ? 'The film is being made. Change it when that is done.' : await door.session.change(change);
      return json({ ...(error ? { error } : {}), state: await door.session.state() });
    }
    if (method === 'POST' && path === 'film') {
      if (filming) return json({ error: 'It is being filmed already.' });
      filming = true;
      try {
        const error = await door.film();
        if (!error) await door.session.filmedNow();
        return json({ ...(error ? { error } : {}), state: await door.session.state() });
      } finally { filming = false; }
    }
    if (method === 'POST' && (path === 'editable' || path === 'open-scene')) {
      if (filming || !door.editable || !door.openScene) return json({ error: filming ? 'Something is being made already.' : 'Not here.' });
      filming = true;
      try { if (path === 'editable') return json(await door.editable()); const error = await door.openScene(); return json(error ? { error } : {}); } finally { filming = false; }
    }
    return { status: 404, type: 'text/plain', body: 'not here' };
  };
  const server = await createLoopbackHttpServer((req, send) => {
    const [, given = '', path = ''] = /^\/([\w-]{32})\/([\w-]*)$/.exec(req.url) ?? [];
    const refuse = (status: number) => send(status, { ...ALWAYS, 'Content-Type': 'text/plain' }, 'no');
    if (`http://${req.host}` !== own || !same(given, secret)) return refuse(403);
    if (req.method !== 'GET' && (req.method !== 'POST' || req.origin !== own)) return refuse(403);
    const work = () => answer(path, req.method, req.body);
    (/^(film|version|editable|open-scene)$/.test(path) ? work() : inTurn(work)).then(
      (r) => send(r.status, { ...ALWAYS, 'Content-Type': r.type, ...(r.policy ? { 'Content-Security-Policy': r.policy } : {}) }, r.body),
      (e: unknown) => send(500, { ...ALWAYS, 'Content-Type': 'application/json' }, JSON.stringify({ error: e instanceof Error ? e.message : String(e) })),
    );
  });
  own = server.url;
  return { url: `${own}/${secret}/`, close: server.close };
}
