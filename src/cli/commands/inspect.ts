/**
 * `pinepaper-mcp inspect <file...> [--json]` — Lightweight asset metadata inspection
 * (dimensions, aspect ratio, alpha, animation/frame count, duration, dominant palette)
 * without launching Chrome or burning vision tokens.
 */

import { inspectAssetMetadataList, type AssetMetadata } from '../../utils/asset-metadata.js';
import { emitJson, failWith } from '../output.js';
import { parseCommandArgs, type CliCommand } from '../types.js';

const HELP = `PinePaper Asset Inspector

Inspect local image, SVG, GIF, or video metadata without launching Chrome.

USAGE:
  pinepaper-mcp inspect <file...> [--json]

OPTIONS:
  --json      Emit machine-readable JSON output
  -h, --help  Show help`;

function formatAssetLine(a: AssetMetadata): string {
  const dims = a.width && a.height ? `${a.width}x${a.height}` : 'unknown';
  const aspect = a.aspect ? ` (${a.aspect})` : '';
  const alpha = a.hasAlpha === true ? 'alpha:yes' : a.hasAlpha === false ? 'alpha:no' : 'alpha:?';
  const anim = a.animated
    ? `animated:yes${a.frameCount ? ` frames:${a.frameCount}` : ''}${a.durationSec != null ? ` dur:${a.durationSec}s` : ''}`
    : 'animated:no';
  const pal = a.palette.length ? ` palette:${a.palette.join(',')}` : '';
  return `${a.path}  [${a.kind}]  ${dims}${aspect}  ${a.bytes}B  ${alpha}  ${anim}${pal}`;
}

export const inspectCommand: CliCommand = {
  name: 'inspect',
  category: 'Docs & Discovery',
  summary: 'Inspect image/SVG/GIF/video metadata (size, aspect, alpha, palette, duration) without Chrome',
  usage: 'pinepaper-mcp inspect <file...> [--json]',
  helpText: HELP,
  async run(argv) {
    const parsed = parseCommandArgs(argv, inspectCommand);
    if (parsed.kind !== 'ok') return parsed.code;

    const files = parsed.parsed.positionals;
    if (files.length === 0) {
      return failWith(parsed.json, 'inspect', 'Usage: pinepaper-mcp inspect <file...> [--json]', 2);
    }

    const results = await inspectAssetMetadataList(files, { allowUnconfinedCli: true });
    const assets = results.filter((r): r is AssetMetadata => !('error' in r));
    const errors = results.filter((r): r is { path: string; error: string } => 'error' in r);

    if (parsed.json) {
      emitJson('inspect', {
        ok: errors.length === 0,
        assets,
        ...(errors.length ? { errors } : {}),
      });
      return errors.length === 0 ? 0 : 1;
    }

    for (const a of assets) console.log(formatAssetLine(a));
    for (const e of errors) console.error(`pinepaper-mcp inspect: ${e.error}`);
    return errors.length === 0 ? 0 : 1;
  },
};
