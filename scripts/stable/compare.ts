#!/usr/bin/env bun
/**
 * Two versions, compared: what each promises (contract.ts) and what fixed drawings paint (drawings.ts). No browser, no network.
 *
 *   bun scripts/stable/compare.ts <stable> <candidate> [--markdown report.md]   each is a checkout, or a recording of one
 *   bun scripts/stable/compare.ts --record <file.json> <checkout>               writes a recording of a published version
 *
 * Exit 0: the candidate's version number is far enough from the stable one for what changed. Exit 1: it is not. Exit 2: it could not tell.
 */
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { changesBetween, contractOf, farEnough, stepNeeded, stepTaken, toolNames, type Change, type Contract, type Step } from './contract.ts';
import { drawingsIn, paintsOf } from './drawings.ts';

/** A drawing by its file name: what it is (a digest of its text) and what it paints. */
type Painted = Record<string, { is: string; paints: string }>;
interface Version { contract: Contract; drawings: Painted }

/** The checkout's own examples, and one drawing for every helper. */
async function read(from: string): Promise<Version> {
  if (from.endsWith('.json')) return JSON.parse(readFileSync(from, 'utf8')) as Version;
  const { workerScript } = await import(join(from, 'src/draw/sandbox.ts')) as { workerScript(s: string): string };
  const drawings: Painted = {};
  for (const [name, source] of [...drawingsIn(join(from, 'docs/examples')), ...drawingsIn(join(import.meta.dirname, 'drawings'))]) {
    drawings[name] = { is: createHash('sha256').update(source).digest('hex').slice(0, 12), paints: await paintsOf(source, workerScript).catch((e: Error) => `did not run: ${e.message}`) };
  }
  return { contract: await contractOf(from), drawings };
}

/** One line for each entry, so that a new recording can be read as a diff. */
const written = (v: Version): string => {
  const { tools, guidance, ...rest } = v.contract, lines = (o: object): string => Object.entries(o).map(([k, x]) => `${JSON.stringify(k)}: ${JSON.stringify(x)}`).join(',\n');
  return `{"contract": {\n${lines(rest)},\n"guidance": {\n${lines(guidance)}\n},\n"tools": {\n${lines(tools)}\n}},\n"drawings": {\n${lines(v.drawings)}\n}}\n`;
};

const KINDS: ReadonlyArray<[Step, string]> = [
  ['breaking', 'Breaking: may stop something that works today'], ['picture', 'Picture: a kept drawing comes out differently'],
  ['guidance', 'Guidance: the assistant is told something else, so films may differ'], ['added', 'Added: new, and nothing old depends on it'],
];

try {
  const args = process.argv.slice(2), option = (name: string): string | undefined => { const i = args.indexOf(name); return i < 0 ? undefined : args.splice(i, 2)[1]; };
  const report = option('--markdown'), record = option('--record');
  if (args.length !== (record ? 1 : 2)) throw new Error('give a stable and a candidate version, or --record <file.json> <checkout>');
  const versions = await Promise.all(args.map((a) => read(resolve(a))));
  if (record) { writeFileSync(record, written(versions[0]!)); console.log(`recorded ${versions[0]!.contract.version} in ${record}`); process.exit(0); }
  const [a, b] = versions as [Version, Version], from = a.contract.version, to = b.contract.version;
  const changes: Change[] = changesBetween(a.contract, b.contract);
  let same = 0, left = 0;
  for (const [f, was] of Object.entries(a.drawings)) {
    const now = b.drawings[f];
    // An example somebody rewrote, or one that never ran, says nothing about the helpers.
    if (!now || now.is !== was.is || was.paints.startsWith('did not run')) left++;
    else if (now.paints === was.paints) same++;
    else changes.push(now.paints.startsWith('did not run') ? { step: 'breaking', where: `kept drawing ${f}`, what: now.paints } : { step: 'picture', where: `kept drawing ${f}`, what: 'is painted differently' });
  }
  const needed = stepNeeded(changes), taken = stepTaken(from, to), pass = from === to ? changes.length === 0 : farEnough(needed, taken);
  const lines = [
    `# Contract check: ${from} against ${to}`, '',
    `**${pass ? 'PASS' : 'FAIL'}.** ${changes.length ? `These changes ask for a ${needed} version step` : 'Nothing changed'}, and ${to} is ${from === to ? 'the same version as' : taken === 'none' ? 'not later than' : `a ${taken} step from`} ${from}.`, '',
    `- Tools: ${toolNames(a.contract).length} before, ${toolNames(b.contract).length} now`,
    `- ${KINDS.map(([s]) => `${s}: ${changes.filter((c) => c.step === s).length}`).join(', ')}`,
    `- Fixed drawings painted the same: ${same} of ${Object.keys(a.drawings).length - left}${left ? ` (${left} could not be compared)` : ''}`,
    ...KINDS.flatMap(([s, title]) => { const l = changes.filter((c) => c.step === s); return l.length ? ['', `## ${title}`, '', ...l.map((c) => `- \`${c.where}\`: ${c.what}`)] : []; }), '',
  ];
  console.log(lines.join('\n'));
  if (report) writeFileSync(report, lines.join('\n'));
  process.exit(pass ? 0 : 1);
} catch (e) { console.error(`could not compare: ${(e as Error).message}`); process.exit(2); }
