/**
 * PinePaper MCP Server
 *
 * Main server implementation that exposes PinePaper tools via the Model Context Protocol.
 *
 * This server can operate in two modes:
 * 1. Local (stdio): For Claude Desktop and local AI agents
 * 2. Cloud (SSE/HTTP): For cloud-hosted premium features (future)
 *
 * Supports i18n for 51 locales matching PinePaper Studio.
 */

import { Server } from './mcp/index.js';
import { confirmWithPerson, elicitFfmpegConsent, elicitSceneFolderConsent, type Confirmation, confirmationsSkipped, unavailableMessage, apiKeysUrl, ELICITATION_TIMEOUT_MS } from './mcp/confirm.js';
import { boundedStructured } from './tools/reply-fields.js';
import { StdioServerTransport } from './mcp/index.js';
import { exitWhenClientGone } from './utils/exit-when-client-gone.js';
import {
  CallToolRequestSchema,
  ListToolsRequestSchema,
  ListResourcesRequestSchema,
  ReadResourceRequestSchema,
  ListPromptsRequestSchema,
  GetPromptRequestSchema,
  ListSkillsRequestSchema,
  GetSkillRequestSchema,
  GetTaskRequestSchema,
  GetTaskPayloadRequestSchema,
  CancelTaskRequestSchema,
  ListTasksRequestSchema,
  TaskManager,
  type TaskContext,
  type CallToolResult,
  maybeElicitUrl,
  McpError,
  ErrorCode,
} from './mcp/index.js';
import {
  listSkillResources,
  readSkillResource,
  listSkillsMetadata,
  getSkillBundle,
} from './skills/catalog.js';

import { PINEPAPER_TOOLS, asLoaded, getToolsForVerbosity } from './tools/definitions.js';
import { DRAW_GUIDE, GUIDES, readGuide } from './guides/index.js';
import { besideDrawing, serverInstructions } from './tools/server-instructions.js';
import type { ToolVerbosity } from './tools/definitions.js';
import {
  getToolsForToolkit,
  detectToolkitFromEnvironment,
  detectVerbosityFromEnvironment,
  normalizeWireVerbosity,
  isToolkitExplicitlySet,
  isVerbosityExplicitlySet,
  getClientProfile,
  CLOUD_API_KEY_TOOLS,
  TOOL_TAGS,
} from './tools/toolkits.js';
import { nearestTools, resolveLoad } from './tools/load-words.js';
import type { ToolkitProfile } from './tools/toolkits.js';
import { handleToolCall, ExecutionMode, getExecutionMode, withTiming } from './tools/handlers.js';
import { getBrowserController, BROWSER_TIME } from './browser/puppeteer-controller.js';
import { noteMcpClient } from './browser/run-count.js';
import { setLogServer } from './utils/mcp-log.js';
import { startProgress } from './utils/progress.js';

/** The MCP spec's resource-not-found error code (not InvalidParams). */
const RESOURCE_NOT_FOUND = -32002;
import {
  initI18n,
  SupportedLocale,
  DEFAULT_LOCALE,
} from './i18n/index.js';
import { PROMPTS, getPromptMessages } from './prompts/index.js';

// =============================================================================
// SERVER INFO
// =============================================================================

import { SERVER_VERSION_WITH_BUILD } from './version.js';
import { env } from './utils/env.js';

/**
 * SUBSTITUTION, NOT FORMAT. This string said "NEVER generate HTML or React"
 * while the server ships pinepaper_export_widget_html and
 * pinepaper_export_widget, which produce exactly those. It is also the FIRST
 * text a client puts in front of a model — before any tool, every session — so
 * it was the widest-read instance of the defect mcp-cloud found and the one
 * fixed in agent_start_job. Guarded by no-capability-prohibitions.test.ts.
 */
export const SERVER_INFO = {
  name: 'pinepaper-mcp',
  // version + build (e.g. 1.6.14+7b7cdf8): builds between releases are told apart.
  version: SERVER_VERSION_WITH_BUILD,
  description: 'PinePaper Studio — canvas animation engine. Build animations, videos and graphics with PinePaper tools rather than hand-writing HTML or React; it exports to both itself (export_widget_html, export_widget).',
};

// =============================================================================
// RESOURCES (Documentation & Examples)
// =============================================================================

export const RESOURCES = [
  // === GUIDES AND EXAMPLES (src/guides) ===
  ...GUIDES.map(({ uri, name, description }) => ({ uri, name, description, mimeType: 'text/markdown' })),
  { ...DRAW_GUIDE, mimeType: 'text/markdown' },
  // === README (multi-language, read from the package at runtime) ===
  {
    uri: 'pinepaper://docs/readme',
    name: '📖 README (English)',
    description: 'The server README: install, first prompts, what a computer needs, local or Cloud. Every tool and setting: docs/REFERENCE.md in the repository. Language variants: pinepaper://docs/readme/{zh-CN|ja|ko|es|pt-BR|fr|de|hi}.',
    mimeType: 'text/markdown',
  },
  ...['zh-CN', 'ja', 'ko', 'es', 'pt-BR', 'fr', 'de', 'hi'].map((lang) => ({
    uri: `pinepaper://docs/readme/${lang}`,
    name: `📖 README (${lang})`,
    description: `Condensed README in ${lang} — overview, quick start, what's new. Full reference lives in the English README.`,
    mimeType: 'text/markdown',
  })),
];

/** The guides whose text is fixed. The drawing guide, the READMEs and the skills are written or read when asked for. */
export const RESOURCE_CONTENTS: Record<string, string> = Object.fromEntries(GUIDES.map((g) => [g.uri, g.text]));

export { readGuide };

// =============================================================================
// SERVER OPTIONS
// =============================================================================

export interface ServerOptions {
  locale?: SupportedLocale;
  /** Enable browser execution mode - executes code in real browser via Puppeteer */
  browserMode?: boolean;
  /** Execution mode: 'puppeteer' (default) or 'code' (generate only for manual paste) */
  executionMode?: ExecutionMode;
  /** Tool description verbosity: 'verbose', 'compact', or 'minimal' */
  verbosity?: ToolVerbosity;
  /** Toolkit profile: controls which tools are exposed via tools/list */
  toolkit?: ToolkitProfile;
  /** How often a running tool reports progress to a client that asked for it (ms, default 3000). */
  progressIntervalMs?: number;
  /** How long the person has to answer a confirmation prompt (ms, default 120000). */
  elicitationTimeoutMs?: number;
}

// =============================================================================
// SERVER CREATION
// =============================================================================

export async function createServer(options: ServerOptions = {}): Promise<Server> {
  // Initialize i18n with specified locale
  const locale = options.locale || detectLocaleFromEnvironment();
  const i18n = await initI18n(locale);

  // Mutable effective settings — may be upgraded by client auto-detection.
  // Wire verbosity 'verbose' is deprecated on tools/list and normalized to 'compact'.
  const initialVerbosity = normalizeWireVerbosity(options.verbosity || detectVerbosityFromEnvironment());
  if (initialVerbosity.deprecated) {
    console.error('[PinePaper] verbosity="verbose" is deprecated for tools/list and mapped to "compact" (use pinepaper_tool_guide or skill://<name>/SKILL.md for detailed docs).');
  }
  let effectiveVerbosity: ToolVerbosity = initialVerbosity.verbosity;
  let effectiveToolkit: ToolkitProfile = options.toolkit
    || detectToolkitFromEnvironment(options.browserMode === false || (options.executionMode ?? getExecutionMode()) === 'code');

  /** Compute the current filtered tools list (sub-ms, called per tools/list request). */
  // Groups or tools loaded on top of the profile this session (pinepaper_set_toolkit {load}).
  const loaded = new Set<string>();
  // A session that moved here with pinepaper_set_toolkit keeps it on the list: starter and edit do not have it, so there was no way back.
  let switched = false;
  const getEffectiveTools = () => {
    const all = getToolsForVerbosity(effectiveVerbosity);
    const own = new Set(loaded.size ? getToolsForToolkit(all, effectiveToolkit).map((t) => t.name) : []);
    const listed = getToolsForToolkit(all, effectiveToolkit, [...loaded]).map((t) => (loaded.size && effectiveVerbosity === 'compact' && !own.has(t.name) ? asLoaded(t) : t));
    if (!switched || listed.some((t) => t.name === 'pinepaper_set_toolkit')) return listed;
    return [...listed, ...all.filter((t) => t.name === 'pinepaper_set_toolkit')];
  };

  const server = new Server(SERVER_INFO, {
    capabilities: {
      tools: { listChanged: true },
      resources: {},
      prompts: {},
      logging: {},
      tasks: {
        list: {},
        cancel: {},
        requests: {
          tools: {
            call: {},
          },
        },
      },
      // Skills over MCP is an EXPERIMENTAL extension (skills/list, skills/get, skill:// resources) that this server
      // defines itself under `experimental`: the pinned @modelcontextprotocol/sdk (^1.32.1) has no skills capability
      // or schema to cite, and the version string is this server's own. Clients that do not know it ignore it.
      experimental: {
        'io.modelcontextprotocol/skills': {
          version: '2026-07-28',
        },
      },
    },
    // The lane brings its own instructions: the default text names tools the lane does not list.
    // The security boundary leads every instruction set, so an agent knows which tools are behind a switch before
    // its first call (utils/capabilities.ts).
    instructions: serverInstructions(effectiveToolkit),
  });

  // Client auto-detection: upgrade toolkit/verbosity based on MCP client identity
  server.oninitialized = () => {
    const clientVersion = server.getClientVersion();
    // Every client's name, so a profile for it can be made from a real connection rather than a guess.
    console.error(`[client] ${clientVersion?.name ?? '(unnamed)'} ${clientVersion?.version ?? ''} → toolkit=${effectiveToolkit}`);
    noteMcpClient(clientVersion?.name);
    if (!clientVersion?.name) return;

    const profile = getClientProfile(clientVersion.name);
    if (!profile) return;

    let changed = false;
    // Only upgrade if env vars / CLI flags weren't explicitly set
    if (!options.toolkit && !isToolkitExplicitlySet() && profile.toolkit !== effectiveToolkit) {
      console.error(`[auto-select] Client "${clientVersion.name}" → toolkit=${profile.toolkit}`);
      effectiveToolkit = profile.toolkit;
      changed = true;
    }
    if (!options.verbosity && !isVerbosityExplicitlySet() && profile.verbosity !== effectiveVerbosity) {
      console.error(`[auto-select] Client "${clientVersion.name}" → verbosity=${profile.verbosity}`);
      effectiveVerbosity = profile.verbosity;
      changed = true;
    }

    if (changed) {
      // Notify client that tool list has changed
      server.sendToolListChanged().catch(() => {});
    }
  };

  // ---------------------------------------------------------------------------
  // TOOL HANDLERS
  // ---------------------------------------------------------------------------

  // List available tools — dynamic, recomputed each request (sub-ms)
  // Server events (a relaunched browser session) reach the client as MCP
  // log messages; see utils/mcp-log.ts.
  setLogServer(server);

  server.setRequestHandler(ListToolsRequestSchema, async () => {
    return {
      tools: getEffectiveTools(),
    };
  });

  const taskManager = new TaskManager({
    onStatus: (task) => {
      server.notification({ method: 'notifications/tasks/status', params: task }).catch(() => {});
    },
  });
  server.onclose = () => {
    taskManager.dispose();
  };

  // Handle tool calls with i18n support for errors and success messages
  // Browser mode enables live execution in PinePaper Studio
  // Execution mode: 'puppeteer' (default) or 'code' (generate only)
  const executeInBrowser = options.browserMode ?? true; // Default to browser mode
  const executionMode = options.executionMode ?? getExecutionMode();

  // A `confirm` argument was never part of these tools; it is dropped and never decides anything. Whether the person
  // is asked is the client's capability and PINEPAPER_SKIP_CONFIRMATIONS (src/mcp/confirm.ts), not a tool argument.
  const stripConfirm = (toolName: string, raw: Record<string, unknown> | undefined): Record<string, unknown> | undefined => {
    if (!raw || typeof raw !== 'object' || !('confirm' in raw)) return raw;
    if (toolName !== 'pinepaper_clear_canvas' && toolName !== 'pinepaper_generate') return raw;
    const { confirm: _ignored, ...rest } = raw;
    return rest;
  };

  server.setRequestHandler(CallToolRequestSchema, async (request, extra) => {
    if (extra?.signal?.aborted) {
      throw new McpError(ErrorCode.RequestTimeout, 'Request cancelled');
    }

    const { name, arguments: rawArgs, task: taskParam } = request.params;
    const progressToken = request.params._meta?.progressToken;

    const executeTool = async (signal?: AbortSignal, taskCtx?: TaskContext): Promise<CallToolResult> => {
      if (signal?.aborted) {
        throw new McpError(ErrorCode.RequestTimeout, 'Request cancelled');
      }

      const rawObj = rawArgs && typeof rawArgs === 'object' ? (rawArgs as Record<string, unknown>) : undefined;
      const args = stripConfirm(name, rawObj);
      const askTimeout = options.elicitationTimeoutMs ?? ELICITATION_TIMEOUT_MS;
      const couldNotAsk = (done: string, c: { detail: string }): CallToolResult => ({
        content: [{ type: 'text' as const, text: unavailableMessage(done, c.detail) }],
        isError: true,
      });

      // Elicitation hooks (src/mcp/confirm.ts has the rule): a client that supports elicitation is asked, and a
      // `confirm` argument from the model does not skip it. Unsupported: as before. Unanswerable: no action.
      if (name === 'pinepaper_clear_canvas') {
        if (taskCtx) taskCtx.setStatus('input_required', 'Waiting for confirmation to clear canvas');
        const c = await confirmWithPerson(server, {
          message: 'Clear all items from the PinePaper canvas? This removes all current items permanently.',
          requestedSchema: {
            type: 'object',
            properties: {
              confirm: { type: 'boolean', title: 'Confirm clear canvas', default: false },
            },
            required: ['confirm'],
          },
        }, { timeoutMs: askTimeout });
        if (taskCtx) taskCtx.setStatus('working', 'Confirmation step finished');
        if (!c.proceed) {
          if (c.reason === 'unavailable') return couldNotAsk('the canvas was not cleared', c);
          return {
            content: [{ type: 'text' as const, text: 'Cancelled: canvas was not cleared (user declined confirmation).' }],
            isError: true,
          };
        }
      }

      if (name === 'pinepaper_generate') {
        const hasApiKey = Boolean((env('PINEPAPER_API_KEY') || '').trim());
        const keysUrl = apiKeysUrl();
        // Not destructive and not paid: where the link cannot be offered or the prompt cannot be answered, the tool
        // goes on and gives its own missing-key answer, as it did before elicitation.
        if (!hasApiKey && keysUrl && !confirmationsSkipped()) {
          if (taskCtx) taskCtx.setStatus('input_required', 'Waiting for PinePaper API key setup');
          let urlElicit: Awaited<ReturnType<typeof maybeElicitUrl>> = { action: 'unsupported' };
          try {
            urlElicit = await maybeElicitUrl(server, {
              message: 'PinePaper cloud generation requires a PINEPAPER_API_KEY. Open the PinePaper account page to mint a service-account key.',
              url: keysUrl,
            }, { timeoutMs: askTimeout });
          } catch { /* unanswerable: fall through to the tool's own answer */ }
          if (urlElicit.action !== 'unsupported') {
            if (taskCtx) taskCtx.setStatus('working', 'API key prompt completed');
            if (urlElicit.action !== 'accept') {
              return {
                content: [{ type: 'text' as const, text: 'Cancelled: PinePaper cloud generation requires PINEPAPER_API_KEY.' }],
                isError: true,
              };
            }
          }
        }
        // Without a key nothing can be spent: the tool's own missing-key answer follows, so there is nothing to confirm.
        let c: Confirmation = { proceed: true };
        if (hasApiKey) {
          if (taskCtx) taskCtx.setStatus('input_required', 'Waiting for paid generation confirmation');
          c = await confirmWithPerson(server, {
            message: 'pinepaper_generate uses paid PinePaper cloud credits. Confirm generation?',
            requestedSchema: {
              type: 'object',
              properties: {
                confirm: { type: 'boolean', title: 'Confirm paid cloud generation', default: true },
              },
              required: ['confirm'],
            },
          }, { timeoutMs: askTimeout });
        }
        if (taskCtx) taskCtx.setStatus('working', 'Confirmation step finished');
        if (!c.proceed) {
          if (c.reason === 'unavailable') return couldNotAsk('nothing was generated', c);
          return {
            content: [{ type: 'text' as const, text: 'Cancelled: paid generation declined by user.' }],
            isError: true,
          };
        }
      }

      // Runtime toolkit/verbosity switching — handled here because it needs
      // direct access to mutable effectiveToolkit/effectiveVerbosity state
      if (name === 'pinepaper_set_toolkit') {
        const { SetToolkitInputSchema } = await import('./types/schemas.js');
        const input = SetToolkitInputSchema.parse(args);
        const before = new Set(getEffectiveTools().map((t) => t.name));
        const drawingOnly = effectiveToolkit === 'draw' && loaded.size === 0;
        switched = true;

        let changed = false;
        if (input.toolkit && input.toolkit !== effectiveToolkit) {
          effectiveToolkit = input.toolkit;
          changed = true;
        }
        // LOAD: groups, tools or everyday words on top of the profile, kept for the session. Refused whole when a word is unknown,
        // so a typo is said rather than half-applied.
        const asked = resolveLoad(input.load ?? [], PINEPAPER_TOOLS);
        if (asked.unknown.length) {
          const near = [...new Set(asked.unknown.flatMap((w) => nearestTools(w, PINEPAPER_TOOLS)))].slice(0, 6);
          return {
            content: [{ type: 'text' as const, text: `Not loaded: ${asked.unknown.join(', ')} ${asked.unknown.length > 1 ? 'are' : 'is'} not a word, group or tool here.${near.length ? ` Nearest: ${near.join(', ')}.` : ''} Everyday words work: sound, captions, chart, diagram, map, character, brand, text, story, image, icon, video, 3d, lottie, widget. Groups: ${Object.keys(TOOL_TAGS).join(', ')}. A tool's own name works too.` }],
            isError: true,
          };
        }
        for (const n of asked.names) if (!loaded.has(n)) { loaded.add(n); changed = true; }
        let verbosityDeprecatedNote = '';
        if (input.verbosity) {
          const normalized = normalizeWireVerbosity(input.verbosity);
          if (normalized.deprecated) {
            verbosityDeprecatedNote = '\nNote: verbosity "verbose" is deprecated for tools/list and mapped to "compact" (use pinepaper_tool_guide or skill://<name>/SKILL.md for detailed docs).';
          }
          if (normalized.verbosity !== effectiveVerbosity) {
            effectiveVerbosity = normalized.verbosity;
            changed = true;
          }
        }

        const tools = getEffectiveTools();
        const added = tools.map((t) => t.name).filter((n) => !before.has(n));
        // A load that listed nothing new (a tool core already lists) is not a change, and the client need not re-list.
        if (changed && !added.length && !input.toolkit && !input.verbosity) changed = false;
        if (changed) {
          server.sendToolListChanged().catch(() => {});
        }
        const already = asked.names.filter((n) => before.has(n));
        // A tool that needs a Cloud key is never listed without one, so loading it by name has to say why nothing came.
        const keyed = asked.names.filter((n) => CLOUD_API_KEY_TOOLS.has(n) && !tools.some((t) => t.name === n));
        return {
          content: [{
            type: 'text' as const,
            text: `Toolkit: ${effectiveToolkit}, Verbosity: ${effectiveVerbosity}, Tools: ${tools.length}${changed ? ' (updated)' : ' (no change)'}`
              + verbosityDeprecatedNote
              + (loaded.size ? `\nLoaded: ${[...loaded].join(', ')}` : '')
              + (added.length ? `\nNow listed: ${added.join(', ')}` : '')
              + (already.length ? `\nAlready listed: ${already.join(', ')}` : '')
              + (keyed.length ? `\nNot listed without a PinePaper Cloud key (PINEPAPER_API_KEY, paid): ${keyed.join(', ')}` : '')
              + asked.notes.map((n) => `\n${n}`).join('')
              // The client read the drawing set's instructions at the start. Another set brings its own; tools loaded beside the
              // drawing ones only say how the two go together, so there are never two ways of working to choose between.
              + (drawingOnly && effectiveToolkit !== 'draw' ? `\n\n${serverInstructions(effectiveToolkit, [...loaded])}` : '')
              + (effectiveToolkit === 'draw' && added.length ? `\n\n${besideDrawing(added)}` : '')
              // Drawing has a way of working and helpers of its own, which the other sets' instructions do not tell.
              + (!drawingOnly && effectiveToolkit !== 'draw' && added.includes('pinepaper_draw') ? `\n\nHOW TO DRAW WITH pinepaper_draw:\n${readGuide(DRAW_GUIDE.uri)}` : ''),
          }],
        };
      }

      // PROGRESS, WHILE THE TOOL RUNS (MCP progress notifications). An export
      // can run for minutes. A client that sent a progressToken gets a
      // notification every few seconds, which also resets its request timeout
      // (resetTimeoutOnProgress). `progress` is elapsed seconds, so it always
      // increases, as the spec requires; the message carries the studio's own
      // export percentage when a video export is running.
      const controller = executeInBrowser ? getBrowserController() : null;
      const stopProgress = progressToken !== undefined
        ? startProgress({
          progressToken,
          send: (n) => extra.sendNotification(n),
          intervalMs: options.progressIntervalMs ?? 3000,
          label: name,
          status: controller ? () => controller.exportStatus() : undefined,
        })
        : null;

      // CANCELLATION STOPS THE WORK, not just the wait: a cancelled call that
      // is exporting stops the studio's encoder, rather than leaving it to
      // render minutes of video nobody will receive.
      const onAbort = () => { if (controller) void controller.cancelExport(); };
      signal?.addEventListener('abort', onAbort, { once: true });

      const callStarted = Date.now();
      const browserBefore = { ...BROWSER_TIME };
      let result: CallToolResult;
      try {
        result = await handleToolCall(name, args as Record<string, unknown>, {
          i18n,
          executeInBrowser,
          executionMode,
          toolkit: effectiveToolkit,
          elicitFfmpegConsent: async (reason: string) => {
            if (taskCtx) taskCtx.setStatus('input_required', 'Waiting for FFmpeg permission');
            try {
              return await elicitFfmpegConsent(server, reason, { timeoutMs: askTimeout });
            } finally {
              if (taskCtx) taskCtx.setStatus('working', 'FFmpeg consent step finished');
            }
          },
          elicitSceneFolderConsent: async (folder: string) => {
            if (taskCtx) taskCtx.setStatus('input_required', 'Waiting for permission to save scenes');
            try {
              return await elicitSceneFolderConsent(server, folder, { timeoutMs: askTimeout });
            } finally {
              if (taskCtx) taskCtx.setStatus('working', 'Scene folder permission step finished');
            }
          },
        }) as CallToolResult;
      } finally {
        if (stopProgress) stopProgress();
        signal?.removeEventListener('abort', onAbort);
      }
      if (signal?.aborted) {
        throw new McpError(ErrorCode.RequestTimeout, 'Request cancelled');
      }
      // The whole call's time, for every tool (the browser/screenshot breakdown
      // rides in from executeOrGenerate when the call ran in the studio).
      if (result) {
        const browserMs = (BROWSER_TIME.executeMs - browserBefore.executeMs) + (BROWSER_TIME.screenshotMs - browserBefore.screenshotMs);
        const screenshotMs = BROWSER_TIME.screenshotMs - browserBefore.screenshotMs;
        result = withTiming(result, {
          toolMs: Date.now() - callStarted,
          ...(browserMs > 0 ? { browserMs } : {}),
          ...(screenshotMs > 0 ? { screenshotMs } : {}),
        }) as CallToolResult;
      }

      // STRUCTURED CONTENT, BOUNDED, AND THE TEXT COMPACT (#43). A result whose
      // text is a JSON object also carries it as structuredContent, so a client
      // can read fields without parsing text. The text block stays (the spec asks
      // for it, for clients that only read text), so the payload goes out twice:
      // the text copy is compact JSON, not indented (an edit agent's lint reply
      // was 14-20 KB, much of it whitespace, read 2-3 times), and the structured
      // copy is capped at 16 KB. Results with a prose preamble (an export's "saved
      // to file" line) are not pure JSON and keep their text as written.
      const first = result?.content?.[0];
      if (result && first?.type === 'text') {
        const text = first.text.trim();
        if (text.startsWith('{') && text.endsWith('}')) {
          try {
            const parsed = JSON.parse(text);
            if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
              const compact = JSON.stringify(parsed);
              result.content = [{ ...first, text: compact }, ...result.content.slice(1)];
              if (!result.structuredContent) result.structuredContent = boundedStructured(parsed);
            }
          } catch { /* not JSON after all: text only */ }
        }
      }

      return result;
    };

    if (taskParam !== undefined) {
      // Only a tool that declares execution.taskSupport may run as a task; any other is refused before it runs.
      const declared = PINEPAPER_TOOLS.find((t) => t.name === name)?.execution?.taskSupport;
      if (declared !== 'optional' && declared !== 'required') {
        throw new McpError(ErrorCode.MethodNotFound, `${name} does not support task-augmented calls. Call it without \`task\`.`);
      }
      // Cancelling stops an export (the studio's encoder is stopped); no other tool can be stopped once it has begun.
      const task = taskManager.createTask((ctx) => executeTool(ctx.signal, ctx), { ttl: taskParam.ttl, cancellable: name === 'pinepaper_agent_export' });
      return { task };
    }

    return executeTool(extra?.signal);
  });

  // ---------------------------------------------------------------------------
  // RESOURCE HANDLERS
  // ---------------------------------------------------------------------------

  // List available resources
  server.setRequestHandler(ListResourcesRequestSchema, async () => {
    return {
      resources: [...RESOURCES, ...listSkillResources()],
    };
  });

  // Read resource content
  server.setRequestHandler(ReadResourceRequestSchema, async (request) => {
    const { uri } = request.params;
    if (uri.startsWith('skill://')) {
      const skillResource = readSkillResource(uri);
      if (!skillResource) throw new McpError(RESOURCE_NOT_FOUND, `Resource not found: ${uri}`, { uri });
      return { contents: [skillResource] };
    }
    // An export's resource_link (utils/export-dir.ts): the saved file, from the export folder only.
    if (uri.startsWith('file:')) {
      const { readExportFile } = await import('./utils/export-dir.js');
      const r = await readExportFile(uri);
      if (!r.ok) throw new McpError(RESOURCE_NOT_FOUND, `Resource not readable: ${uri} — ${r.reason}`, { uri, ...(r.path ? { path: r.path } : {}), ...(r.size !== undefined ? { size: r.size } : {}) });
      return { contents: [r.contents] };
    }
    let content = readGuide(uri);

    // README resources are read from the shipped package files at request
    // time (they're large and already on disk — no need to inline them).
    if (!content && uri.startsWith('pinepaper://docs/readme')) {
      const lang = uri.replace('pinepaper://docs/readme', '').replace(/^\//, '');
      // A locale code only. The suffix went straight into the file name, so
      // pinepaper://docs/readme/../../x read any .md file on disk (CWE-22).
      if (lang && !/^[a-z]{2}(-[A-Z]{2})?$/.test(lang)) {
        throw new McpError(RESOURCE_NOT_FOUND, `README not found for: ${uri}`, { uri });
      }
      const file = lang ? `docs/i18n/README.${lang}.md` : 'README.md';
      try {
        const { readFileSync } = await import('./utils/fs.js');
        const { fileURLToPath } = await import('node:url');
        const { dirname, join } = await import('node:path');
        const here = dirname(fileURLToPath(import.meta.url));
        // dist/index.js → package root is one level up (same layout
        // version.ts relies on).
        content = readFileSync(join(here, '..', file), 'utf8');
      } catch {
        throw new McpError(RESOURCE_NOT_FOUND, `README not found for: ${uri}`, { uri });
      }
    }

    if (!content) {
      throw new McpError(RESOURCE_NOT_FOUND, `Resource not found: ${uri}`, { uri });
    }

    return {
      contents: [
        {
          uri,
          mimeType: 'text/markdown',
          text: content,
        },
      ],
    };
  });

  // ---------------------------------------------------------------------------
  // SKILLS OVER MCP (io.modelcontextprotocol/skills)
  // ---------------------------------------------------------------------------

  server.setRequestHandler(ListSkillsRequestSchema, async (request) => {
    const all = listSkillsMetadata();
    const cursor = request.params?.cursor;
    let start = 0;
    if (cursor !== undefined) {
      const parsed = Number(cursor);
      if (!Number.isInteger(parsed) || parsed < 0 || parsed > all.length) {
        throw new McpError(ErrorCode.InvalidParams, `Invalid cursor: ${cursor}`);
      }
      start = parsed;
    }
    const limit = 50;
    const skills = all.slice(start, start + limit);
    const nextIdx = start + skills.length;
    return {
      skills,
      ...(nextIdx < all.length ? { nextCursor: String(nextIdx) } : {}),
    };
  });

  server.setRequestHandler(GetSkillRequestSchema, async (request) => {
    const bundle = getSkillBundle(request.params.name);
    if (!bundle) {
      throw new McpError(RESOURCE_NOT_FOUND, `Skill not found: ${request.params.name}`, { name: request.params.name });
    }
    return {
      ...bundle.descriptor,
      skill: bundle.descriptor,
      content: bundle.content,
      files: bundle.files,
    };
  });

  // ---------------------------------------------------------------------------
  // MCP TASKS (tasks/get, tasks/result, tasks/cancel, tasks/list)
  // ---------------------------------------------------------------------------

  server.setRequestHandler(GetTaskRequestSchema, async (request) => {
    return taskManager.get(request.params.taskId);
  });

  server.setRequestHandler(GetTaskPayloadRequestSchema, async (request, extra) => {
    return await taskManager.getResult(request.params.taskId, extra?.signal);
  });

  server.setRequestHandler(CancelTaskRequestSchema, async (request) => {
    return taskManager.cancel(request.params.taskId);
  });

  server.setRequestHandler(ListTasksRequestSchema, async (request) => {
    return taskManager.list(request.params?.cursor);
  });

  // ---------------------------------------------------------------------------
  // PROMPT HANDLERS
  // ---------------------------------------------------------------------------

  server.setRequestHandler(ListPromptsRequestSchema, async () => {
    return { prompts: PROMPTS };
  });

  server.setRequestHandler(GetPromptRequestSchema, async (request) => {
    const { name, arguments: args } = request.params;
    return getPromptMessages(name, args);
  });

  return server;
}

// =============================================================================
// LOCALE DETECTION
// =============================================================================

/**
 * Detect locale from environment variables
 * Checks PINEPAPER_LOCALE, LANG, LC_ALL, LC_MESSAGES
 */
function detectLocaleFromEnvironment(): SupportedLocale {
  // Check explicit PinePaper locale setting
  const pinepaperLocale = env('PINEPAPER_LOCALE');
  if (pinepaperLocale && isValidLocale(pinepaperLocale)) {
    return pinepaperLocale as SupportedLocale;
  }

  // Check standard locale environment variables
  const envLocale =
    env('LC_ALL') || env('LC_MESSAGES') || env('LANG') || '';

  // Parse locale string (e.g., "en_US.UTF-8" -> "en")
  const localePart = envLocale.split('.')[0]; // Remove encoding
  const langPart = localePart.split('_')[0]; // Get language code

  if (isValidLocale(langPart)) {
    return langPart as SupportedLocale;
  }

  // Check for regional variants (e.g., "zh_CN" -> "zh-CN")
  const regionalLocale = localePart.replace('_', '-');
  if (isValidLocale(regionalLocale)) {
    return regionalLocale as SupportedLocale;
  }

  return DEFAULT_LOCALE;
}

/**
 * Check if a string is a valid supported locale
 */
function isValidLocale(locale: string): boolean {
  const SUPPORTED = [
    'en',
    'es',
    'fr',
    'de',
    'it',
    'pt',
    'pt-BR',
    'nl',
    'pl',
    'ru',
    'uk',
    'zh-CN',
    'zh-TW',
    'ja',
    'ko',
    'th',
    'vi',
    'id',
    'ms',
    'tl',
    'hi',
    'bn',
    'ta',
    'te',
    'mr',
    'gu',
    'kn',
    'ml',
    'pa',
    'ar',
    'he',
    'fa',
    'tr',
    'sv',
    'da',
    'no',
    'fi',
    'cs',
    'el',
    'hu',
    'ro',
  ];
  return SUPPORTED.includes(locale);
}

// =============================================================================
// MAIN ENTRY POINT
// =============================================================================

async function main(): Promise<void> {
  const locale = detectLocaleFromEnvironment();
  const verbosity = normalizeWireVerbosity(detectVerbosityFromEnvironment()).verbosity;
  const toolkit = detectToolkitFromEnvironment();
  const server = await createServer({ locale, verbosity, toolkit });
  const transport = new StdioServerTransport();

  console.error('PinePaper MCP Server starting...');
  console.error(`Version: ${SERVER_INFO.version}`);
  console.error(`Locale: ${locale}`);
  console.error(`Verbosity: ${verbosity}`);
  console.error(`Toolkit: ${toolkit}`);
  const toolCount = getToolsForToolkit(getToolsForVerbosity(verbosity), toolkit).length;
  console.error(`Tools: ${toolCount}/${PINEPAPER_TOOLS.length}`);
  console.error(`Resources: ${RESOURCES.length}`);

  exitWhenClientGone(server);
  await server.connect(transport);

  console.error('PinePaper MCP Server running on stdio');
}

// Run if executed directly (not when imported by cli.ts or other modules)
// Check: Node uses process.argv[1], Bun supports import.meta.main
const isDirectExecution = typeof (import.meta as any).main === 'boolean'
  ? (import.meta as any).main
  : process.argv[1]?.replace(/\\/g, '/').endsWith('index.js');

if (isDirectExecution) {
  main().catch((error) => {
    console.error('Fatal error:', error);
    process.exit(1);
  });
}
