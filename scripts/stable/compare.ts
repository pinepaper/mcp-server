#!/usr/bin/env bun
/**
 * Two versions, compared: what each promises (contract.ts) and what fixed drawings paint (drawings.ts). No browser, no network.
 *
 *   bun scripts/stable/compare.ts <stable> <candidate> [--markdown report.md]   each is a checkout, or a recording of one
 *   bun scripts/stable/compare.ts --record <file.json> <checkout>               writes a recording of a published version
 *
 * Exit 0: nothing breaks, kept drawings paint the same, and the guidance is the stable version's. Exit 1: not so. Exit 2: it could not tell.
 *
 * Other guidance passes only with a comparison of films that it won: --guidance-result <file.json>, or PINEPAPER_GUIDANCE_RESULT. The file
 * holds { stable, guidance, wins, ties, losses }, where guidance is the code this prints. It is kept outside the repository.
 */
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { changesBetween, contractOf, guidanceCode, later, provenBetter, toolNames, type Change, type Compared, type Contract, type Step } from './contract.ts';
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
  ['guidance', 'Guidance: locked, and these words are not the stable version\'s'], ['added', 'Added: new, and nothing old depends on it'],
];

try {
  const args = process.argv.slice(2), option = (name: string): string | undefined => { const i = args.indexOf(name); return i < 0 ? undefined : args.splice(i, 2)[1]; };
  const report = option('--markdown'), record = option('--record'), won = option('--guidance-result') ?? process.env.PINEPAPER_GUIDANCE_RESULT;
  if (args.length !== (record ? 1 : 2)) throw new Error('give a stable and a candidate version, or --record <file.json> <checkout>');
  const versions = await Promise.all(args.map((a) => read(resolve(a))));
  if (record) {
    for (const [k, v] of Object.entries(versions[0]!.drawings)) if (v.paints.startsWith('did not run')) delete versions[0]!.drawings[k];
    writeFileSync(record, written(versions[0]!)); console.log(`recorded ${versions[0]!.contract.version} in ${record}`); process.exit(0);
  }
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
  const step = later(from, to), code = guidanceCode(b.contract), has = (k: Step): boolean => changes.some((c) => c.step === k), why: string[] = [];
  if (step === 'no') why.push(`${to} is not later than ${from}`);
  if (step === 'same' && changes.length) why.push(`${from} is published, so nothing in it may change`);
  if (step !== 'major') for (const [k, what] of [['breaking', 'something that works in the stable version may stop'], ['picture', 'a kept drawing comes out differently']] as const) if (has(k)) why.push(what);
  let proven = '';
  if (has('guidance')) {
    const no = won ? provenBetter(JSON.parse(readFileSync(won, 'utf8')) as Compared, from, code) : 'no comparison of films was given';
    if (no) why.push(`the guidance changed, and ${no}`); else proven = ' The guidance changed, and films made with it were better.';
  }
  const pass = !why.length, lines = [
    `# Stable check: ${from} against ${to}`, '',
    pass ? `**PASS.** ${changes.length ? 'What works in the stable version still works.' : 'Nothing changed.'}${proven}` : `**FAIL.** ${why.map((w) => w[0]!.toUpperCase() + w.slice(1)).join('. ')}.`, '',
    `- Tools: ${toolNames(a.contract).length} before, ${toolNames(b.contract).length} now`,
    `- ${KINDS.map(([s]) => `${s}: ${changes.filter((c) => c.step === s).length}`).join(', ')}`,
    `- Guidance: ${has('guidance') ? 'changed' : 'the same'} (${code})`,
    `- Fixed drawings painted the same: ${same} of ${Object.keys(a.drawings).length - left}${left ? ` (${left} could not be compared)` : ''}`,
    ...KINDS.flatMap(([s, title]) => { const l = changes.filter((c) => c.step === s); return l.length ? ['', `## ${title}`, '', ...l.map((c) => `- \`${c.where}\`: ${c.what}`)] : []; }), '',
  ];
  console.log(lines.join('\n'));
  if (report) writeFileSync(report, lines.join('\n'));
  process.exit(pass ? 0 : 1);
} catch (e) { console.error(`could not compare: ${(e as Error).message}`); process.exit(2); }
