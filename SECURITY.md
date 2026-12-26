# Security policy

## Reporting a vulnerability

Please report security issues privately, through GitHub's private vulnerability reporting:

**[Report a vulnerability](https://github.com/pinepaper/mcp-server/security/advisories/new)**

Please don't open a public issue, pull request or discussion for a security problem. A private report reaches the maintainers without exposing users before a fix is out.

A useful report includes:

- the version of `@pinepaper.studio/mcp-server` (`npx @pinepaper.studio/mcp-server --version`, or the version in your MCP client's config);
- the tool call or input that triggers it, and what happens as a result;
- the execution mode (`puppeteer` or `code`) and any `PINEPAPER_*` environment variables you set;
- what an attacker gains, and what they need to control to get it (for example, a URL in a tool call, a file on disk, or a web page the server visits).

You don't need a working exploit. If you aren't sure whether something counts, report it anyway.

## What happens next

The report becomes a draft security advisory that only you and the maintainers can see. We follow up in that thread: to confirm the issue, ask questions, and tell you which release fixes it. Once a fixed version is published to npm, we publish the advisory with the affected and fixed versions, and request a CVE for it. With your agreement, we credit you by name.

## Supported versions

Fixes ship in a new patch release of the latest version. Older versions do not get backported fixes, so upgrade to the latest release to pick one up:

```
npm install @pinepaper.studio/mcp-server@latest
```

## Scope

This package is an MCP server that runs on your machine and drives PinePaper Studio in a browser page.

**Executing JavaScript in the studio page is the design, not a vulnerability.** Every tool compiles to a snippet that runs against your canvas, and `pinepaper_execute_custom_code` runs a snippet the agent writes. The README's [security section](docs/REFERENCE.md#security-yes-it-executes-code) explains what runs where, and how `code` mode avoids executing anything.

Examples of what is in scope:

- the server process fetching what it should not, such as private or loopback addresses or cloud metadata endpoints (server-side request forgery);
- reading or writing files outside the folders the server is allowed to use (path traversal);
- tool input that escapes the generated snippet and runs in the server process instead of the page;
- exposing a credential such as `PINEPAPER_API_KEY`, or sending it somewhere it should not go;
- a crash or hang of the server caused by a single crafted tool call;
- the server loading `puppeteer` (or any module) from somewhere other than where its own dependencies resolve or `PINEPAPER_PUPPETEER_FROM`, or starting a child process other than the `ffmpeg` / `ffprobe` you installed, or starting those on a server run without `PINEPAPER_ALLOW_FFMPEG=1` (the Desktop extension's bundled runner is the one exception, described below);
- running caller-written JavaScript in the studio page or in the server process, or reading a local file outside the export folder, on a server started without `PINEPAPER_ALLOW_CODE=1` / `PINEPAPER_ALLOW_LOCAL_FILES=1`;
- a drawing given to `pinepaper_draw` reaching anything outside its sealed worker (described below): the studio page, its storage, the network, or a file it was not given;
- a tool call turning on any of the switches below. They are read from the environment the server was started with, and no tool argument reaches them.

The server's own defences, `PINEPAPER_ALLOW_CODE`, `PINEPAPER_ALLOW_LOCAL_FILES`, `PINEPAPER_ALLOW_PRIVATE_NETWORK`, `PINEPAPER_ALLOW_FFMPEG` and `PINEPAPER_ASSET_DIRS`, are documented in the README. Bypassing any of them is in scope.

**`pinepaper_draw` runs caller-written JavaScript with no switch, by design.** It is the tool a session starts on. The drawing never runs in the studio page or in the server: it runs in a Web Worker created by an iframe with `sandbox="allow-scripts"`, which has an opaque origin of its own, under the policy `default-src 'none'`. It has no page, no storage and no network. What goes in is its own text, fonts from a fixed list and the pictures it names, which the server reads under the same file and network rules as any import. What comes out is one picture per frame. After the film a list of the words it wrote also comes out: text of a limited length, checked field by field and quoted as data, never run. The boundary is the browser's: a drawing can step out of the function that wraps it and is still in the same sealed worker. `src/__tests__/unit/draw-sandbox-browser.test.ts` tries every way out in a real browser, with a control that shows the same attempts succeed when the policy is removed. The code is in `src/draw/sandbox.ts`. A drawing kept beside its film (`<film>.draw.js`) is run the same way when it is filmed again.

## Dependencies

The package installs nothing but itself: no runtime dependencies, no peer dependencies, no install scripts.

**zod ships inside the package.** The server checks tool input with [zod](https://github.com/colinhacks/zod) (MIT). Up to 1.7.1 it was installed as a dependency; from 1.7.2 the build copies zod's compiled files into `dist/vendor/zod`, with zod's licence beside them. From 1.7.9 three of them carry one edit each: the Function constructor is replaced by one that throws. The rest are unmodified. `dist/vendor/zod/VERSION.json` names the zod version and gives the sha256 of every file as zod published it, so you can compare them with that version's tarball on npm; its `edited` list names the three. Only the files `import { z } from 'zod'` reaches are copied; zod's own source tree and tests are not. The build script is `scripts/vendor-zod.mjs`, and a publish fails if any copied file differs from the zod this repository's lockfiles pin in any other way. What this costs you: a tool that lists installed packages will not show zod, so read the version from `VERSION.json`. A zod advisory that affects the server is fixed by a new release of this package.

Every outbound request goes through one file, `src/utils/safe-fetch.ts`, on Node's built-in `http` / `https`. A URL a tool call names is checked against private, loopback, link-local, reserved and cloud-metadata addresses, every redirect included, and the connection is pinned to the addresses that passed (a `lookup` that returns only those), which closes DNS rebinding. Requests to the server's own configured services (the hosted API, the icon libraries) go through the same file. Up to 1.6.28 the pinning used `undici`; Node's own `http` takes the same pinned `lookup`, so it was removed.

**Puppeteer is not a dependency**, not even an optional peer (it was one up to 1.6.25). It brings a browser download with an install script, shell access and a large network tree, and the browser tools are a minority of what the server does. Install it yourself to use them (`npm i puppeteer`, or `-p puppeteer` in the `npx` call; see the README). The server imports it by name only from where its own dependencies resolve, or from an absolute folder you set in `PINEPAPER_PUPPETEER_FROM`; never from its working directory, which can be an untrusted checkout. puppeteer 22 or newer is required and an older one is refused. From 1.7.3, when `puppeteer-core` can be imported and a Chromium-family browser is installed, the server starts that browser instead of the one `puppeteer` downloads: the path in `PINEPAPER_CHROME_PATH` if you set it, otherwise the first that exists of a fixed list of standard locations for Chrome, Chromium, Brave and Edge. It checks whether those paths exist and runs nothing to find them. `pinepaper-mcp browser` shows which browser that is.

**Where the studio page comes from.** By default the browser opens `https://pinepaper.studio`. From 1.7.3 there are two local sources, and the server reports the one it used on stderr:

- `PINEPAPER_STUDIO_DIR` names a folder holding a built Studio. The server serves that folder, read-only (`GET` and `HEAD`), on `127.0.0.1` at a port the system picks, for as long as the browser is connected. A request for a path outside the folder is refused, symlinks included. This is the only case in which the package listens on a socket.
- A running PinePaper Desktop writes `~/.pinepaper/desktop-studio.json` (or the path in `PINEPAPER_DESKTOP_DISCOVERY`) with its loopback address and a token. The server reads that file when no studio URL or folder is set, accepts it only if the address is `http://127.0.0.1` or `http://[::1]`, asks that address whether it is healthy, and then opens the studio from it. The token is sent only to that loopback address. If the file names a process id, the server checks that the process exists and may be signalled by you (signal 0, which delivers nothing); a process that exists but is not yours is not PinePaper Desktop. On Linux and macOS the file is ignored, with a line on stderr, if it belongs to another user or every user can write to it. Anything that can write to your home directory can write this file, which is the same trust as the rest of your configuration.

`PINEPAPER_OFFLINE=1` refuses the hosted studio when neither local source is found.

**One kind of child process, and only if you ask.** PinePaper does not include, download or install FFmpeg. If you install it yourself and start the server with `PINEPAPER_ALLOW_FFMPEG=1`, the server runs `ffmpeg` and `ffprobe` from your `PATH`: to re-encode a soundtrack to AAC, to join per-scene segments, and to read a saved video back. `src/utils/ffmpeg-runner.ts` is the only file in the package that loads `node:child_process`, and it is loaded only after that switch is read. It runs those two program names and nothing else, through `execFile` (no shell), with argument lists the server writes. Without the switch the package starts no process, and the features that need FFmpeg say so. A client that supports form elicitation is also asked, once per session, when an export step that needs FFmpeg is about to run and an `ffmpeg` is on `PATH` (found by looking in the `PATH` folders; nothing is run to find out). The box starts unticked. Only that answer from the person (never a tool argument) allows it without the switch; a client that cannot be asked, an answer of no or no answer keeps it off, and `PINEPAPER_ALLOW_FFMPEG=0` forbids it without asking. The Claude Desktop extension carries its own runner (`packages/mcp-ffmpeg`, never published to npm) and uses it without the switch; it also runs only those two programs.

**Nothing is written to your home folder before you agree.** Scenes saved by `projectId` go to `PINEPAPER_SCENE_DIR`. With it unset they would go to `~/.pinepaper/scenes`, so the first save by `projectId` in a session asks you first, by elicitation, naming the full folder, with the box unticked. Yes lasts until the server stops. No, a client that cannot ask, or no answer refuses the save and writes nothing; the reply says that setting `PINEPAPER_SCENE_DIR` allows saving without a prompt. With `PINEPAPER_SCENE_DIR` set nothing is asked. Reading or listing saved projects, and the restore on connect (`PINEPAPER_SCENE_PROJECT`), never ask. The folder is created owner-only (0700), files are owner-only (0600) and written through a temporary file, a symlink in the folder is never followed, a `projectId` that is not already a safe file name is refused, so is a save whose id differs only in case from a saved project on a disk that ignores case (where both names are one file), and a restore accepts only a project document within 200 MB.

**The server's own code turns no text into code in its process.** The source contains no `eval` or `new Function`. zod can build a faster parser by passing generated text to the Function constructor; the server turns that off (`jitless`, in `src/utils/zod.ts`), and a test counts constructor calls while every tool is called and expects none. From 1.7.9 the copied zod files can't do it either: the constructor is taken out of that code path and of zod's separate `compile` function, which the server never calls.

## What this package does and why

Supply-chain scanners list the capabilities a package's own code uses. This is each one, where it is in `src/`, and why it is there. `src/__tests__/unit/supply-chain-surface.test.ts` and `capability-footprint.test.ts` fail if any of it spreads to another file.

| Capability | Where | Why |
|---|---|---|
| **Network access** | `src/utils/safe-fetch.ts` (the guarded fetch); `src/assets/repositories/` (fixed icon hosts); `src/tools/handlers/generate.ts` and `src/tools/handlers/report.ts` (PinePaper Cloud, opt-in); `src/tools/handlers.ts` and `src/tools/handlers/brand-intake.ts` (a URL you name); `src/draw/fonts.ts` (fonts for `pinepaper_draw`); `src/cli/commands/doctor.ts` (reads the studio's build id); `src/browser/local-studio.ts` (the two local studio sources above, through loopback-only calls in `safe-fetch.ts`) | Importing an image, SVG or font by URL, and searching the free icon repositories. Every user-supplied URL goes through the guarded fetch: private, loopback and link-local addresses and cloud metadata endpoints are refused, and each connection is pinned to the address that passed the check (no DNS rebinding). A drawing that names a font from the fixed list in `src/draw/fonts.ts` makes the server fetch that font from `pinepaper.studio`, or, if it is not there, from Google Fonts (`fonts.googleapis.com`, `fonts.gstatic.com`); only the listed name is sent, and `PINEPAPER_OFFLINE=1` stops it. Generation calls the PinePaper Cloud only when you set `PINEPAPER_API_KEY`; the key is sent only to the cloud URL (`https://cloud.pinepaper.studio`, or `PINEPAPER_CLOUD_URL` if you set it). `pinepaper_report_bug` sends a report there under the same key, with keys, tokens and your home directory removed first, and tells you what it sent; `PINEPAPER_BUG_REPORTS=off` removes the tool. |
| **Run count** | `src/browser/run-count.ts` | The address of the Studio page the browser opens says the package version, MCP or command line, the app (from a fixed list, else `other`) and whether the first tool draws or edits. No extra request, no identifier, nothing about the person or the work. Only `pinepaper.studio` gets it. Off with `PINEPAPER_RUN_COUNT=off` or `DO_NOT_TRACK=1`. |
| **Shell access** | `src/utils/ffmpeg-runner.ts`, loaded only when the server was started with `PINEPAPER_ALLOW_FFMPEG=1` | Runs the `ffmpeg` and `ffprobe` you installed: AAC audio where the browser has no AAC encoder, the join of a `perScene` export, and the read-back that confirms a saved video is what the studio encoded. `execFile` with argument lists the server writes: no shell, and nothing from a tool call is interpreted as a command. Off by default; `PINEPAPER_FFPROBE=off` turns the read-back off on its own. |
| **Filesystem** | `src/utils/fs.ts` (the only file that imports the filesystem module; the calls it re-exports are everything the package can do to a disk) | Saving exports and proofs to the export folder (`PINEPAPER_EXPORT_DIR`, else `~/Downloads/PinePaper`, else a folder under the system temp folder), and reading assets you name. Also read: the Desktop discovery file, the files of a `PINEPAPER_STUDIO_DIR` folder as they are served, and whether the standard browser paths exist. Paths are confined by `src/utils/export-dir.ts` and `src/utils/asset-paths.ts`; a read outside the export folder and `PINEPAPER_ASSET_DIRS` needs `PINEPAPER_ALLOW_LOCAL_FILES=1`. |
| **Environment variables** | `src/utils/env.ts` (the complete list; the environment is read in one place, only for a listed name); `safe-fetch.ts` reads `PINEPAPER_ALLOW_PRIVATE_NETWORK` and the standard proxy variables (`HTTPS_PROXY`, `HTTP_PROXY`, `ALL_PROXY`, `NO_PROXY`) itself, in one place | Configuration only: `PINEPAPER_*` settings (browser, tool surface, export folder, asset folders, timeouts, the studio source, the opt-in cloud key, the code, local-file and FFmpeg switches) and the locale (`PINEPAPER_LOCALE`, `LC_ALL`, `LC_MESSAGES`, `LANG`), and `PATH` / `PATHEXT`, read only to see whether an `ffmpeg` is installed before asking to run it. `DO_NOT_TRACK` and `CI` are read to leave the run count off. No value is sent anywhere except `PINEPAPER_API_KEY`, to the PinePaper Cloud, as above. |
| **Browser code** | `src/types/code-generator.ts` writes it; `src/browser/puppeteer-controller.ts` sends it | Each tool compiles to JavaScript that runs in PinePaper Studio, in a Chrome that puppeteer drives on your machine (or that you paste, in `code` mode). It is sent to that page over the DevTools protocol. Nothing is evaluated in the Node process: the source has no `eval`, `new Function`, `vm` or `inspector`. |
| **Dynamic import** | `src/browser/puppeteer-controller.ts`; `src/i18n/i18n-manager.ts`; `src/tools/export-file-receipt.ts` | Optional modules load on first use. `puppeteer` and `puppeteer-core` are imported by literal name, resolved from this package's own location (never the working directory, which can be an untrusted checkout). For strict pnpm/Yarn layouts, `PINEPAPER_PUPPETEER_FROM` names a folder they are required from by the same literal names (`createRequire`, Node ≥ 22.13). The one computed import is the Desktop extension's ffmpeg add-on: its name is held in a variable, so the published package never names a package it does not ship. `ffmpeg-runner.ts` is imported by its literal path, after the switch is read. Locale files load from a fixed table, so a locale name never becomes a file path. |
| **Module resolution** | `src/browser/puppeteer-controller.ts` (`createRequire` from `node:module`) | Only for `PINEPAPER_PUPPETEER_FROM`: requires `puppeteer` or `puppeteer-core`, by those literal names, from the absolute folder you set. |

The package has no install scripts and no runtime dependencies.
