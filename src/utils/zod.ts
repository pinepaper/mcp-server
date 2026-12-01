/**
 * The one place the server imports zod, and where its parser is told not to write code.
 *
 * zod can build a faster object parser by assembling source text and passing it to the Function constructor. Tool
 * arguments are small and parsed once per call, so the server does not need it: `jitless` keeps zod on its ordinary
 * interpreted parser, which accepts and refuses exactly the same input. With it set, nothing in this package turns a
 * string into code in the server's own process, and zod does not probe whether it could (a strict
 * Content-Security-Policy reports that probe even though zod catches the refusal).
 *
 * The setting has to be made before any schema is built, which is why every file takes `z` from here: an import is
 * evaluated before the importing file's own schemas. capability-footprint.test.ts fails on a file that imports zod
 * directly.
 *
 * In the published package the import below points at the copy of zod's compiled files under dist/vendor/zod
 * (scripts/vendor-zod.mjs), so the setting applies to this package's own copy and to nobody else's zod.
 */
import { z, ZodError } from 'zod';

z.config({ jitless: true });

export { z, ZodError };
