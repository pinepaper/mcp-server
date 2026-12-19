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
  appendFileSync,
  constants,
  copyFileSync,
  createReadStream,
  existsSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  readlinkSync,
  realpathSync,
  rmSync,
  statSync,
  watch,
  writeFileSync,
  type FSWatcher,
} from 'node:fs';

export {
  accessSync,
  appendFileSync,
  constants,
  copyFileSync,
  createReadStream,
  existsSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  readlinkSync,
  realpathSync,
  rmSync,
  statSync,
  watch,
  writeFileSync,
  type FSWatcher,
};

// A runtime that stubs the module without its promise half must still be able to load this file: the functions are
// then undefined and fail where they are called, as they did when each file imported them itself.
const p: typeof promises = promises ?? ({} as typeof promises);

export const appendFile = p.appendFile;
export const copyFile = p.copyFile;
export const lstat = p.lstat;
export const mkdir = p.mkdir;
export const mkdtemp = p.mkdtemp;
export const open = p.open;
export const readFile = p.readFile;
export const readdir = p.readdir;
export const realpath = p.realpath;
export const rename = p.rename;
export const rm = p.rm;
export const stat = p.stat;
export const unlink = p.unlink;
export const writeFile = p.writeFile;
