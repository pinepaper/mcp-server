/**
 * `pinepaper-mcp info` — Print version, build SHA, environment, tools, and driver status.
 */

import { isOfflineMode, readDesktopDiscovery } from '../../browser/local-studio.js';
import { probeBrowserEnvironment } from '../../browser/puppeteer-controller.js';
import { hasFfmpegAddon } from '../../tools/export-file-receipt.js';
import { getToolsForToolkit, getToolsForVerbosity, PINEPAPER_TOOLS } from '../../tools/index.js';
import { detectToolkitFromEnvironment, TOOLKIT_PROFILES_LIST, type ToolkitProfile } from '../../tools/toolkits.js';
import { capabilityAllowed } from '../../utils/capabilities.js';
import { env } from '../../utils/env.js';
import { getExportDir } from '../../utils/export-dir.js';
import { privateNetworkAllowed } from '../../utils/safe-fetch.js';
import { SERVER_BUILD, SERVER_VERSION, SERVER_VERSION_WITH_BUILD } from '../../version.js';
import { emitJson, redactUrl } from '../output.js';
import { parseCommandArgs, type CliCommand } from '../types.js';

const HELP = `PinePaper Info

USAGE:
  pinepaper-mcp info [--json]

OPTIONS:
  --json    Emit machine-readable JSON output
  -h, --help  Show help`;

export const infoCommand: CliCommand = {
  name: 'info',
  category: 'Setup & Diagnostics',
  summary: 'Print version, build SHA, tool counts, drivers, and active config',
  usage: 'pinepaper-mcp info [--json]',
  helpText: HELP,
  async run(argv) {
    const parsed = parseCommandArgs(argv, infoCommand);
    if (parsed.kind !== 'ok') return parsed.code;

    const compact = getToolsForVerbosity('compact');
    const toolkitCounts: Record<string, number> = {};
    for (const profile of TOOLKIT_PROFILES_LIST) {
      toolkitCounts[profile] = getToolsForToolkit(compact, profile as ToolkitProfile).length;
    }

    const browser = await probeBrowserEnvironment();
    const ffmpegAddon = await hasFfmpegAddon();
    const cloudUrl = (env('PINEPAPER_CLOUD_URL') || 'https://cloud.pinepaper.studio').replace(/\/+$/, '');
    const cloudKeyConfigured = Boolean((env('PINEPAPER_API_KEY') || '').trim());
    const explicitStudioUrl = env('PINEPAPER_STUDIO_URL')?.trim();
    const studioDir = !explicitStudioUrl ? env('PINEPAPER_STUDIO_DIR')?.trim() : undefined;
    const desktop = !explicitStudioUrl && !studioDir ? readDesktopDiscovery() : null;
    const offlineMode = isOfflineMode();
    const studioSource = explicitStudioUrl
      ? 'explicit'
      : studioDir
        ? 'studio-dir'
        : desktop
          ? 'desktop-app'
          : offlineMode
            ? 'offline-unconfigured'
            : 'hosted';
    const resolvedDisplayUrl = explicitStudioUrl
      || (studioDir ? `dir://${studioDir}` : desktop?.url || (offlineMode ? null : 'https://pinepaper.studio'));
    const payload = {
      package: '@pinepaper.studio/mcp-server',
      version: SERVER_VERSION,
      build: SERVER_BUILD,
      versionWithBuild: SERVER_VERSION_WITH_BUILD,
      runtime: {
        node: process.version,
        platform: process.platform,
        arch: process.arch,
      },
      tools: {
        total: PINEPAPER_TOOLS.length,
        toolkits: toolkitCounts,
      },
      config: {
        executionMode: env('PINEPAPER_EXECUTION_MODE') || 'puppeteer',
        toolkit: detectToolkitFromEnvironment(),
        verbosity: env('PINEPAPER_VERBOSITY') || env('PINEPAPER_TOOL_VERBOSITY') || 'compact',
        offlineMode,
        // Never print credentials a URL may carry (https://user:token@host or ?token=...).
        studioSource,
        studioUrl: resolvedDisplayUrl ? redactUrl(resolvedDisplayUrl) : null,
        cloudUrl,
        cloudKeyConfigured,
        exportDir: getExportDir(),
      },
      cloud: {
        url: cloudUrl,
        keyConfigured: cloudKeyConfigured,
        hostedMcpUrl: `${cloudUrl}/mcp`,
        pricingUrl: `${cloudUrl}/pricing`,
        keysUrl: `${cloudUrl}/account#service-accounts`,
        authDocUrl: `${cloudUrl}/auth.md`,
      },
      security: {
        allowCode: capabilityAllowed('code'),
        allowLocalFiles: capabilityAllowed('localFiles'),
        allowPrivateNetwork: privateNetworkAllowed(),
      },
      browser,
      ffmpegAddon,
    };

    if (parsed.json) {
      emitJson('info', payload);
      return 0;
    }

    const driverText = browser.driver
      ? `${browser.driver}${browser.version ? ` v${browser.version}` : ''} (${browser.source})`
      : 'not installed (code mode or install puppeteer-core)';
    console.log([
      `PinePaper CLI & MCP Server v${SERVER_VERSION_WITH_BUILD}`,
      '',
      `Node.js:         ${payload.runtime.node} (${payload.runtime.platform}/${payload.runtime.arch})`,
      `Tools:           ${payload.tools.total} total (minimal: ${toolkitCounts.minimal}, core: ${toolkitCounts.core}, lane: ${toolkitCounts.lane}, agent: ${toolkitCounts.agent})`,
      `Execution mode:  ${payload.config.executionMode}`,
      `Toolkit / Detail:${' '}${payload.config.toolkit} / ${payload.config.verbosity}`,
      ...(offlineMode ? [`Offline mode:    on (PINEPAPER_OFFLINE=1 — hosted fallback disabled)`] : []),
      studioSource === 'offline-unconfigured'
        ? `Studio (offline): not running (start PinePaper Desktop or set PINEPAPER_STUDIO_DIR)`
        : `Studio (${payload.config.studioSource}): ${payload.config.studioUrl}`,
      `Cloud (optional):${cloudKeyConfigured ? ` ${cloudUrl} (PINEPAPER_API_KEY set)` : ` not configured — local tools are free; hosted MCP & AI media: ${cloudUrl}/pricing`}`,
      `Export folder:   ${payload.config.exportDir}`,
      `Browser driver:  ${driverText}`,
      `Local browsers:  ${browser.detectedBrowsers.length ? [...new Set(browser.detectedBrowsers.map((b) => b.name))].join(', ') : 'none detected in standard paths'}`,
      `FFmpeg:          ${ffmpegAddon ? 'allowed (runs the ffmpeg / ffprobe on your PATH)' : 'off (install FFmpeg yourself, then set PINEPAPER_ALLOW_FFMPEG=1)'}`,
      `Security flags:  allowCode=${payload.security.allowCode}, allowLocalFiles=${payload.security.allowLocalFiles}, allowPrivateNetwork=${payload.security.allowPrivateNetwork}`,
    ].join('\n'));
    return 0;
  },
};
