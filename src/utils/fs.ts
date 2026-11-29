/**
 * The one place the server's own code opens the filesystem module.
 *
 * Supply-chain scanners count every file that imports it as one finding, and the CLI commands of 1.7.0 doubled the
 * count. Everything the server reads or writes still goes through the same calls; they are imported from here, so the
 * list below is the whole of what the package can do to a disk. A new call is added here, in view, and
 * capability-footprint.test.ts fails on a file that imports the module directly.
 *
 * What may be read or written is decided elsewhere: utils/export-dir.ts and utils/asset-paths.ts confine paths, and
 * PINEPAPER_ALLOW_LOCAL_FILES gates reads outside the export folder.
 */
import {
  promises,
  accessSync,
  constants,
  copyFileSync,
  createReadStream,
  existsSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
  statSync,
  watch,
  writeFileSync,
  type FSWatcher,
} from 'node:fs';

export {
  accessSync,
  constants,
  copyFileSync,
  createReadStream,
  existsSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
  statSync,
  watch,
  writeFileSync,
  type FSWatcher,
};

export const appendFile = promises.appendFile;
export const copyFile = promises.copyFile;
export const mkdir = promises.mkdir;
export const mkdtemp = promises.mkdtemp;
export const readFile = promises.readFile;
export const realpath = promises.realpath;
export const rename = promises.rename;
export const rm = promises.rm;
export const stat = promises.stat;
export const unlink = promises.unlink;
export const writeFile = promises.writeFile;
