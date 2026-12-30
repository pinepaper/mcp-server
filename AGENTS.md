# AGENTS.md

Contributor guide for coding agents working in `@pinepaper.studio/mcp-server`.

## Quick Commands

```bash
bun install                  # Install dependencies and configure .githooks
bun test                     # Run full unit & integration test suite
bun run typecheck            # TypeScript strict check (tsc --noEmit)
bun run lint:errors          # ESLint check across src/
bun run build                # Compile dist/, split long strings, vendor zod
bun run verify:second-edit --studio <url>  # Edit, reopen and re-export checks against a real studio
bun run verify:saved-files --studio <url>   # Save, open in a new browser and compare the picture; files of released versions too
bun run check:stable         # What changed since the recorded version, and whether the version number is far enough from it
bun run prepublishOnly       # Full release gate (all tests, manifests, skills, schemas, leaks, build)
```

## Architecture Overview

- `src/tools/definitions.ts` — Canonical MCP tool catalog & Zod input schemas.
- `src/tools/compact-descriptions.ts` & `src/tools/toolkits.ts` — Token-efficient toolkit presets (`draw`, the default; `starter`, `lane`, `minimal`, `core`, `agent`, `full`) and compact wire descriptions. (`verbose` wire mode is deprecated and maps to `compact`; detailed docs load via `pinepaper_tool_guide`.)
- `src/tools/handlers.ts` — MCP tool execution handlers (live browser & code generation modes).
- `src/skills/catalog.ts` — Single source of truth for built-in MIT Agent Skills (`skill://<name>/SKILL.md`), synced to `skills/` and `skills-manifest.json` via `bun run sync:skills`.
- `src/browser/` — Headless Chrome/Puppeteer controller, pinned fetch/proxy isolation, persistent warm daemon, and FFmpeg delivery encoders (`x264`, `x265-10bit`).
- `src/cli/` — CLI subcommands (`render`, `browser daemon`, `batch`, `convert`) and MCP stdio/HTTP entrypoints.
- `scripts/` — Sync & drift guards (`check:manifest`, `check:skills`, `check:leaks`, `check:engine-*`).

## Repository Rules for Automated Changes

1. **Single Source of Truth & Sync Scripts**:
   - Whenever you edit `src/skills/catalog.ts`, run `bun run sync:skills` and commit updated `skills/<name>/SKILL.md` and `skills-manifest.json`.
   - Whenever you add/rename tools in `src/tools/definitions.ts`, run `bun run fix:manifest` and keep toolkit presets in sync.
   - Version strings in `package.json`, `manifest.json`, `server.json`, `plugin.json`, `gemini-extension.json`, `.claude-plugin/plugin.json`, `.cursor-plugin/plugin.json`, and `.codex-plugin/plugin.json` must match `SERVER_VERSION`.
2. **Public Repository Hygiene**:
   - Follow `CONTRIBUTING.md` ("Public repository hygiene"): keep commit messages, docs, comments, and test descriptions strictly neutral with no local file paths, internal tracking IDs, or private links.
   - Verify before committing with `bun run check:leaks` and `bun run check:skills`.
3. **Never Modify `docs-internal/` in Public Commits**:
   - `docs-internal/` is gitignored and reserved for private notes.
