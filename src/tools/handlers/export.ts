/**
 * Export tool handlers — extracted from src/tools/handlers.ts.
 *
 * Three formats: SVG, training-data JSON/JSONL, full scene snapshot. The
 * camera-framing video export lives on pinepaper_agent_export and is not
 * part of this module (agent-export still in the main switch).
 */

import type { CallToolResult } from '../../mcp/index.js';
import { readFile, writeFile, mkdir, stat } from '../../utils/fs.js';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { confineAssetPath } from '../../utils/asset-paths.js';
import { executeOrGenerate, keptAgain, recordOpenScene, getLocalizedSuccessMessage, getExportDir, errorResult, CUSTOM_RELATION_NAMES, type HandlerOptions } from '../handlers.js';
import { exportFileLink } from '../../utils/export-dir.js';
import { confineExportWrite } from '../../utils/contact-sheet.js';
import { codeGenerator } from '../../types/code-generator.js';
import { ExportTrainingDataInputSchema, ExportSceneInputSchema, ExportSvgInputSchema, ImportSceneInputSchema, RegisterCustomRelationInputSchema, ErrorCodes } from '../../types/schemas.js';
import { getBrowserController } from '../../browser/puppeteer-controller.js';
import { getExecutionMode } from '../handlers.js';
import { ExportStepError, errorText, verifySavedFile, writeStep } from '../export-file-check.js';
import { capabilityAllowed, capabilityRefusal, CAPABILITY_SWITCH } from '../../utils/capabilities.js';
import { resolveSceneDir, scenePathForReply, saveSceneToStore, loadSceneFromStore, listSceneProjects, checkProjectDocument, sanitizeProjectId, sceneDirConfigured, MAX_PROJECT_BYTES } from '../../utils/scene-store.js';
import type { PinePaperBrowserController } from '../../browser/puppeteer-controller.js';
import { OPEN_SCENE_CODE } from '../../draw/open-scene.js';
import { keptNote } from '../kept.js';

/**
 * The file a project is saved in under the name it was given, or null for none. The ending is always .pinepaper.json, as for a
 * drawing made editable, so a project named "package" or "data.json" never lands on a file that is something else.
 */
export function projectFileName(name: string | undefined): string | null {
  // eslint-disable-next-line no-control-regex
  const stem = (name ?? '').trim().replace(/(\.pinepaper)?\.json$/i, '').replace(/[\u0000-\u001f\\/:*?"<>|]+/g, '-').replace(/^[.\s-]+|[.\s-]+$/g, '').slice(0, 100);
  return stem ? `${stem}.pinepaper.json` : null;
}

/**
 * The words a refused save by projectId says, by why the person was not able to allow the default folder. Nothing
 * was written in every case, and setting PINEPAPER_SCENE_DIR saves without a prompt.
 */
function sceneFolderRefusal(folder: string, why: { declined?: boolean; unsupported?: boolean; unavailable?: boolean }): string {
  const reason = why.declined
    ? `you chose not to allow saving scenes in ${folder}`
    : why.unavailable
      ? `you were asked whether scenes may be saved in ${folder}, and no answer came back (the question timed out or the client failed)`
      : `saving by projectId writes to ${folder}, the default scene folder, and this client cannot ask you whether that is allowed`;
  return `Scene not saved: ${reason}. Nothing was written. `
    + 'To save scenes by projectId without being asked, the person who runs this server sets PINEPAPER_SCENE_DIR to a folder in its environment. '
    + 'Or save to the export folder with pinepaper_export_scene { full: true } and no projectId.';
}

/**
 * The restore on pinepaper_browser_connect (PINEPAPER_SCENE_PROJECT or projectId): the same checks as
 * pinepaper_import_scene, through the same function, before the canvas is touched. Answers the words the connect
 * result carries: restored, or skipped and why. Never asks the person anything (it only reads).
 */
export async function restoreStoredProject(
  ctl: Pick<PinePaperBrowserController, 'executeCode'>,
  projectId: string,
): Promise<{ restored: boolean; note: string }> {
  const loaded = await loadSceneFromStore(projectId);
  if (!loaded.ok) {
    return { restored: false, note: loaded.notFound ? `no saved scene yet for projectId "${projectId}"` : `did not restore project "${projectId}": ${loaded.error} The canvas was not changed` };
  }
  const shown = scenePathForReply(loaded.filePath);
  const checked = checkProjectDocument(loaded.json, shown);
  if (!checked.ok) {
    const why = checked.reason === 'too_large'
      ? `${shown} is over the ${MAX_PROJECT_BYTES / 1048576} MB limit`
      : checked.reason === 'not_json'
        ? `${shown} is not a PinePaper scene file (not JSON)`
        : `${shown} is not a PinePaper scene file (no "kind": "pinepaper.project" marker with a formatVersion)`;
    return { restored: false, note: `did not restore project "${projectId}": ${why}. The canvas was not changed` };
  }
  const res = await ctl.executeCode(codeGenerator.generateLoadProject(true), false, { stage: { projectDoc: loaded.json } });
  const page = (res.result ?? null) as { success?: boolean; error?: string } | null;
  if (res.success && page && page.success !== false) {
    const again = await keptAgain(loaded.json, optionsFor(ctl));
    return { restored: true, note: `restored project "${projectId}"${again.warnings.length ? `, except: ${again.warnings.join('; ')}` : ''}` };
  }
  // The studio's own words, cut as render_batch cuts a row's error: the page's text is not the server's to pass on whole.
  const said = String((page && page.error) || res.error || 'the studio did not load it');
  const cut = said.length > 600 ? `${said.slice(0, 600)}... (cut: ${said.length} characters)` : said;
  return { restored: false, note: `failed to restore project "${projectId}": ${cut}` };
}

/** The options a tool runs with on a page that is reached through its controller alone. */
const optionsFor = (ctl: Pick<PinePaperBrowserController, 'executeCode'>): HandlerOptions => ({ browserController: ctl as PinePaperBrowserController, executeInBrowser: true, executionMode: 'puppeteer' });

/** What is on the page, held while its browser closes or goes elsewhere. `json` is null when the studio could not write it down. */
export interface HeldScene { items: number; json: string | null; lost: string[] }

/**
 * A page that closes takes everything on it along. Connecting again another way opened an empty studio and said "Connected", and a
 * disconnect said "Browser closed", each without a word about the work. Null when nothing is on the page.
 */
export async function holdOpenScene(ctl: Pick<PinePaperBrowserController, 'executeCode'>): Promise<HeldScene | null> {
  const looked = await ctl.executeCode(OPEN_SCENE_CODE, false, { bypassGovernor: true }).catch(() => null);
  const scene = (looked?.success ? looked.result : null) as { open?: boolean; items?: number } | null;
  if (!scene?.open) return null;
  const run = await ctl.executeCode(codeGenerator.generateCaptureProject(), false, { governorTimeoutMs: 120_000 }).catch(() => null);
  const doc = (run?.success ? run.result : null) as { success?: boolean; json?: string; unserialized?: unknown[]; lost?: unknown[] } | null;
  const ok = doc?.success === true && typeof doc.json === 'string' && doc.json.length > 0;
  return { items: Number(scene.items) || 0, json: ok ? doc!.json! : null, lost: [...(doc?.unserialized?.length ? ['drawing code that no file can hold'] : []), ...(doc?.lost ?? []).map(String)] };
}

/** The held scene as a file in the export folder, and the words that say so. */
export async function keepHeldScene(held: HeldScene): Promise<string> {
  const what = held.items ? `${held.items} item${held.items === 1 ? '' : 's'}` : 'a scene';
  if (held.json === null) return ` The page had ${what} on it, which could not be saved and ${held.items === 1 ? 'is' : 'are'} gone.`;
  const path = join(getExportDir(), `scene-before-closing-${Date.now()}.json`);
  const wrote = await mkdir(getExportDir(), { recursive: true }).then(() => writeFile(path, held.json!, 'utf-8')).then(() => true, () => false);
  return wrote
    ? ` The page had ${what} on it, kept in ${path}: pinepaper_import_scene { path: ${JSON.stringify(path)} } opens it again.${held.lost.length ? ` Not in it: ${held.lost.join('; ')}.` : ''}`
    : ` The page had ${what} on it, which could not be saved and ${held.items === 1 ? 'is' : 'are'} gone.`;
}

/** The held scene on the page that is open now. */
export async function putHeldSceneBack(ctl: Pick<PinePaperBrowserController, 'executeCode'>, held: HeldScene): Promise<boolean> {
  if (held.json === null) return false;
  const r = await ctl.executeCode(codeGenerator.generateLoadProject(false), false, { stage: { projectDoc: held.json } }).catch(() => null);
  const ok = !!r?.success && (r.result as { success?: boolean } | undefined)?.success !== false;
  if (ok) await keptAgain(held.json, optionsFor(ctl)).catch(() => undefined);
  return ok;
}

export type ExportHandler = (
  args: Record<string, unknown>,
  options: HandlerOptions,
) => Promise<CallToolResult>;

export const exportHandlers: Record<string, ExportHandler> = {
  pinepaper_export_svg: async (args, options) => {
    const input = ExportSvgInputSchema.parse(args ?? {});
    const code = codeGenerator.generateExportSVG(input);
    const description = input.auditOnly
      ? 'Audited SVG export parity'
      : getLocalizedSuccessMessage(options.i18n, 'exported', { format: 'SVG' });
    return executeOrGenerate(code, description, options, 'pinepaper_export_svg');
  },

  pinepaper_export_training_data: async (args, options) => {
    const input = ExportTrainingDataInputSchema.parse(args);
    const code = codeGenerator.generateExportTrainingData(input.format, input.includeMetadata);
    const description = getLocalizedSuccessMessage(options.i18n, 'exported', {
      format: input.format?.toUpperCase() || 'JSON',
    });
    return executeOrGenerate(code, description, options, 'pinepaper_export_training_data');
  },

  pinepaper_export_scene: async (args, options) => {
    const input = ExportSceneInputSchema.parse(args ?? {});
    if (input.listProjects === true) {
      const projects = await listSceneProjects();
      return {
        content: [{
          type: 'text' as const,
          text: JSON.stringify({ sceneDir: scenePathForReply(resolveSceneDir()), count: projects.length, projects: projects.map((p) => ({ ...p, filePath: scenePathForReply(p.filePath) })) }, null, 2),
        }],
      };
    }
    // An empty projectId names no project, as before: the call answers as if it were not given. Any other id must
    // already be in the allowed form (a blank of spaces is refused, as it was).
    if (input.projectId !== undefined && input.projectId !== '') {
      const id = sanitizeProjectId(input.projectId);
      if (!id.ok) return errorResult(ErrorCodes.INVALID_PARAMS, id.error, { projectId: input.projectId }, { toolName: 'pinepaper_export_scene' });
    }
    const saveFull = input.full === true || Boolean(input.projectId);
    if (!saveFull) {
      const code = codeGenerator.generateExportScene();
      return executeOrGenerate(code, 'Scene summary (for inspection; not restorable)', options, 'pinepaper_export_scene');
    }
    // A RESTORABLE SAVE. The summary returned success while dropping
    // every keyframe track (238 animated items of 337 in a 15 s film), and
    // its description promised "later restoration". The engine's project
    // document is the format; it can be megabytes, so it goes to a file.
    const code = codeGenerator.generateCaptureProject(input.name ?? input.projectId);
    const mode = options.executionMode ?? getExecutionMode();
    if (mode === 'code' || !options.executeInBrowser) {
      return executeOrGenerate(code, 'Capture a project document', options, 'pinepaper_export_scene');
    }
    // NOTHING IS WRITTEN TO THE HOME FOLDER BEFORE THE PERSON AGREES. With no PINEPAPER_SCENE_DIR, a save by
    // projectId goes to the default folder (~/.pinepaper/scenes), so the first one asks, naming the folder, before
    // the scene is captured. A Yes lasts the process; anything else refuses and writes nothing.
    if (input.projectId && !sceneDirConfigured()) {
      const folder = resolveSceneDir();
      const consent = options.elicitSceneFolderConsent
        ? await options.elicitSceneFolderConsent(folder)
        : { allowed: false, unsupported: true };
      if (!consent.allowed) {
        // The question put to the person names the full folder; the reply to the model gives it from `~`.
        const shownFolder = scenePathForReply(folder);
        return errorResult(ErrorCodes.EXECUTION_ERROR, sceneFolderRefusal(shownFolder, consent),
          { code: 'scene_folder_not_allowed', projectId: input.projectId, sceneDir: shownFolder, written: false },
          { toolName: 'pinepaper_export_scene' });
      }
    }
    const controller = options.browserController || getBrowserController();
    if (!controller.connected) {
      try { await controller.connect(); } catch { return executeOrGenerate(code, 'Capture a project document', options, 'pinepaper_export_scene'); }
    }
    const run = await controller.executeCode(code, false, { governorTimeoutMs: 120_000 });
    const v = (run.result ?? {}) as { success?: boolean; error?: string; json?: string; counts?: Record<string, unknown>; unserialized?: Array<{ kind?: string; id?: string }>; saved?: string[]; lost?: string[] };
    if (!run.success || v.success === false || typeof v.json !== 'string' || v.json.length === 0) {
      const why = run.error || v.error || (typeof v.json === 'string' ? 'the studio returned an empty project document' : 'the project document could not be captured');
      return errorResult(ErrorCodes.EXECUTION_ERROR, `export failed at the export step: ${why}`, { code, step: 'export', path: null, reason: why }, { toolName: 'pinepaper_export_scene' });
    }
    // CUSTOM RELATIONS TRAVEL WITH THE SCENE (#37). The engine's document keeps each bound relation by type name
    // and not the rule a register_custom_relation call compiled, so a reload had relations nothing could run. The
    // definitions as given (recorded on the page at registration) ride in the file under a key of this server's.
    let customNames: string[] = [];
    try {
      const cr = await controller.executeCode(`(function () { return (typeof window !== 'undefined' && window.__ppCustomRelations) ? Object.values(window.__ppCustomRelations) : []; })();`, false, { bypassGovernor: true });
      const list = cr.success && Array.isArray(cr.result) ? (cr.result as Array<{ name?: unknown }>).filter((d) => d && typeof d.name === 'string') : [];
      if (list.length) {
        const docOut = JSON.parse(v.json) as Record<string, unknown>;
        docOut.mcpCustomRelations = list;
        v.json = JSON.stringify(docOut);
        customNames = list.map((d) => String(d.name));
      }
    } catch { /* the scene saves without them; nothing to report beyond the absence */ }
    const lost = Array.isArray(v.unserialized) ? v.unserialized : [];
    const beside = keptNote(v.saved ?? [], v.lost ?? []);
    const customWarning = { ...beside, ...(lost.length ? {
      unserialized: lost,
      warning: `${beside.warning ? `${beside.warning} ` : ''}${lost.length} piece(s) of per-frame drawing will NOT be in the file: ${lost.map((u) => `${u.kind ?? 'callback'} ${u.id ?? ''}`.trim()).join(', ')}. They are JavaScript functions, which a document cannot carry. Re-create them as pinepaper_render_hook (saved as source) or pinepaper_emitter (saved as data) to keep them.`,
    } : {}) };

    if (input.projectId) {
      const stored = await saveSceneToStore(input.projectId, v.json, {
        description: input.description,
        counts: v.counts,
      });
      if (!stored.ok) {
        return errorResult(ErrorCodes.INVALID_PARAMS, stored.error, { projectId: input.projectId }, { toolName: 'pinepaper_export_scene' });
      }
      const { entry } = stored;
      await recordOpenScene(entry.filePath, 'pinepaper_export_scene', options);
      const result = {
        success: true,
        projectId: entry.projectId,
        filePath: scenePathForReply(entry.filePath),
        sceneDir: scenePathForReply(resolveSceneDir()),
        bytes: entry.bytes,
        savedAt: entry.savedAt,
        counts: v.counts,
        restore: customNames.length
          ? `pinepaper_import_scene { projectId: "${entry.projectId}", registerCustomRelations: true }`
          : `pinepaper_import_scene { projectId: "${entry.projectId}" }`,
        ...(customNames.length ? { customRelations: customNames } : {}),
        ...customWarning,
      };
      return { content: [{ type: 'text' as const, text: `Project saved (${entry.projectId}): ${scenePathForReply(entry.filePath)}\n\n${JSON.stringify(result, null, 2)}` }] };
    }

    const dir = getExportDir();
    const named = projectFileName(input.name), filePath = join(dir, named ?? `pinepaper_project_${Date.now()}.json`);
    if (named) {
      const inside = await confineExportWrite(filePath);
      if (!inside.ok) return errorResult(ErrorCodes.INVALID_PARAMS, inside.error, { name: input.name }, { toolName: 'pinepaper_export_scene' });
    }
    const replaced = named !== null && await stat(filePath).then(() => true, () => false);
    // No "Project saved" without a file that exists and holds the document.
    try {
      await writeStep(filePath, async () => { await mkdir(dir, { recursive: true }); await writeFile(filePath, v.json as string, 'utf-8'); });
      await verifySavedFile(filePath, Buffer.byteLength(v.json));
    } catch (e) {
      const err = e instanceof ExportStepError ? e : new ExportStepError('write', filePath, errorText(e, 'the file could not be written'));
      return errorResult(ErrorCodes.EXECUTION_ERROR, err.message, err.toData(), { toolName: 'pinepaper_export_scene' });
    }
    await recordOpenScene(filePath, 'pinepaper_export_scene', options);
    const result = {
      success: true, filePath, ...(replaced ? { replaced: true } : {}), bytes: Buffer.byteLength(v.json), counts: v.counts,
      restore: customNames.length ? `pinepaper_import_scene { path: "${filePath}", registerCustomRelations: true }` : `pinepaper_import_scene { path: "${filePath}" }`,
      ...(customNames.length ? { customRelations: customNames } : {}),
      ...customWarning,
    };
    return { content: [{ type: 'text' as const, text: `Project saved: ${filePath}\n\n${JSON.stringify(result, null, 2)}` }, exportFileLink(filePath, Buffer.byteLength(v.json))] };
  },

  pinepaper_import_scene: async (args, options) => {
    const input = ImportSceneInputSchema.parse(args);
    let path: string;
    let text: string;
    if (input.projectId) {
      const loaded = await loadSceneFromStore(input.projectId);
      if (!loaded.ok) {
        return errorResult(
          loaded.notFound ? ErrorCodes.INVALID_PARAMS : ErrorCodes.EXECUTION_ERROR,
          loaded.error,
          { projectId: input.projectId, sceneDir: scenePathForReply(resolveSceneDir()) },
          { toolName: 'pinepaper_import_scene' },
        );
      }
      // Only said from here on (the file was read above): a reply gives the store's path from `~`.
      path = scenePathForReply(loaded.filePath);
      text = loaded.json;
    } else {
      // Confined like image and media imports (CWE-22): this read had no bound,
      // and although it never returns the file, its size and not-found errors
      // said whether any path existed and how big it was. The export folder is
      // allowed, so the restore hint export_scene returns keeps working.
      let asked: string;
      try {
        asked = /^file:\/\//i.test(input.path!) ? fileURLToPath(input.path!) : input.path!;
      } catch {
        return errorResult(ErrorCodes.INVALID_PARAMS, `"${input.path}" is not a valid file:// URL.`, {}, { toolName: 'pinepaper_import_scene' });
      }
      const confined = await confineAssetPath(asked);
      if ('error' in confined) return errorResult(ErrorCodes.INVALID_PARAMS, confined.error, {}, { toolName: 'pinepaper_import_scene' });
      path = confined.path;
      try {
        const st = await stat(path);
        if (st.size > MAX_PROJECT_BYTES) {
          return errorResult(ErrorCodes.EXECUTION_ERROR, `${path} is ${(st.size / 1048576).toFixed(0)} MB, over the ${MAX_PROJECT_BYTES / 1048576} MB import limit.`, {}, { toolName: 'pinepaper_import_scene' });
        }
        text = await readFile(path, 'utf-8');
      } catch (e) {
        return errorResult(ErrorCodes.EXECUTION_ERROR, `could not read ${path}: ${e instanceof Error ? e.message : String(e)}`, {}, { toolName: 'pinepaper_import_scene' });
      }
    }
    // REFUSE A FOREIGN FILE BEFORE THE CANVAS IS TOUCHED (gate A2d, 1.6.19).
    // loadProjectDocument also accepts legacy shapes (a bare snapshot, raw
    // Paper JSON), so {"foo":1,"items":[]} passed its validation, loaded as an
    // empty scene and wiped the canvas with success:true. Only the document a
    // full export writes (kind "pinepaper.project") is restored here. The
    // restore on connect makes the same check through the same function.
    const checked = checkProjectDocument(text, path);
    if (!checked.ok) {
      return errorResult(checked.reason === 'too_large' ? ErrorCodes.EXECUTION_ERROR : ErrorCodes.VALIDATION_ERROR, checked.error, {}, { toolName: 'pinepaper_import_scene' });
    }
    const doc = checked.doc;
    // Staged beside the code, never inlined: a megabyte document inside the
    // generated code is what makes the governor's transform bail.
    const code = codeGenerator.generateLoadProject(input.strict !== false);
    // Custom relation definitions saved with the scene are code (compute and apply bodies) that runs in the studio,
    // and a scene file can come from anywhere, so they are registered only when asked, and before the load, so the
    // scene's relations of those types bind.
    const defs = Array.isArray((doc as { mcpCustomRelations?: unknown }).mcpCustomRelations)
      ? ((doc as { mcpCustomRelations: unknown[] }).mcpCustomRelations).map((d) => RegisterCustomRelationInputSchema.safeParse(d)).filter((r) => r.success).map((r) => r.data!)
      : [];
    let note = '';
    if (defs.length) {
      const names = defs.map((d) => d.name).join(', ');
      const mode = options.executionMode ?? getExecutionMode();
      if (input.registerCustomRelations === true && !capabilityAllowed('code')) {
        note = ` — this file carries custom relation definitions (${names}) that were NOT registered: ${capabilityRefusal('code', 'registerCustomRelations')} The scene itself loaded; relations of those types do nothing until they are registered.`;
      } else if (input.registerCustomRelations === true && mode !== 'code' && options.executeInBrowser) {
        const controller = options.browserController || getBrowserController();
        if (!controller.connected) { try { await controller.connect(); } catch { /* executeOrGenerate reports it */ } }
        const failed: string[] = [];
        for (const d of defs) {
          const r = await controller.executeCode(codeGenerator.generateRegisterCustomRelation(d), false).catch(() => null);
          const ok = !!(r && r.success && (r.result as { success?: boolean } | undefined)?.success !== false);
          if (ok) CUSTOM_RELATION_NAMES.add(d.name); else failed.push(d.name);
        }
        note = failed.length ? ` — custom relations registered except ${failed.join(', ')}` : ` — custom relations registered first: ${names}`;
      } else {
        note = ` — this file carries custom relation definitions (${names}) that were NOT registered: their compute and apply code runs in the studio, so they load only with registerCustomRelations: true (on a server started with ${CAPABILITY_SWITCH.code}=1). Relations of those types in the scene do nothing until they are registered.`;
      }
    }
    const opened = await executeOrGenerate(code, `Load project document ${path}${note}`, options, 'pinepaper_import_scene', { projectDoc: text });
    if (opened.isError || (options.executionMode ?? getExecutionMode()) === 'code' || !options.executeInBrowser) return opened;
    const again = await keptAgain(text, options);
    if (!again.madeAgain && !again.warnings.length) return opened;
    const first = opened.content?.[0];
    if (first?.type !== 'text') return opened;
    try {
      const o = JSON.parse(first.text) as { result?: { warnings?: unknown[] } & Record<string, unknown> };
      o.result = { ...o.result, ...(again.madeAgain ? { madeAgain: again.madeAgain } : {}), ...(again.counts ? { counts: again.counts } : {}), warnings: [...(o.result?.warnings ?? []), ...again.warnings] };
      return { ...opened, content: [{ type: 'text' as const, text: JSON.stringify(o, null, 2) }, ...opened.content!.slice(1)] };
    } catch { return opened; }
  },
};
