/**
 * Loaded before every test file (bunfig.toml [test] preload). Exports default to
 * ~/Downloads/PinePaper (utils/export-dir.ts), so a test that saves one without
 * choosing a folder would write into the developer's real Downloads. Every run
 * gets its own temp folder instead; a test of the default deletes this itself.
 */
import { afterAll } from 'bun:test';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

if (!process.env.PINEPAPER_EXPORT_DIR) {
  const made = mkdtempSync(join(tmpdir(), 'pp-test-exports-'));
  process.env.PINEPAPER_EXPORT_DIR = made;
  // Removed when the run ends, with everything the run exported into it (one folder per run was left behind). A hook in
  // a preload file runs once, after every test file; bun test does not emit process 'exit' to a preload.
  afterAll(() => { try { rmSync(made, { recursive: true, force: true }); } catch { /* left for the OS */ } });
}

/*
 * The high-impact capabilities are OFF by default (utils/capabilities.ts). Most tests exercise what they do, so the
 * suite runs with both on; capabilities.test.ts turns them off to check the refusals. ffprobe / ffmpeg run through the
 * runner in packages/mcp-ffmpeg, which the .mcpb bundles; here it is the in-repo copy.
 */
import { setCapability } from '../../utils/capabilities.js';
import { setFfmpegRunner } from '../../tools/export-file-receipt.js';
import { run as ffmpegAddonRun } from '../../../packages/mcp-ffmpeg/index.js';

setCapability('code', true);
setCapability('localFiles', true);
setFfmpegRunner(ffmpegAddonRun);
