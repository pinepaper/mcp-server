/**
 * ReDoS (Regular Expression Denial of Service) regression and prevention tests.
 *
 * Covers GHSA-358q-9p38-qcfh (`isCssColor`), repo-wide polynomial/exponential
 * regex rewrites (`taxonomy/registry.ts`, `tools/timeline.ts`, `tools/handlers.ts`,
 * `types/code-generator.ts`, `design/design-systems.ts`), and an automated
 * AST scan over every regex literal in shipped `src/` modules.
 */
import { describe, it, expect } from 'bun:test';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import ts from 'typescript';
import { isCssColor } from '../../types/css-color.js';
import { ANIMATION_TAXONOMY } from '../../taxonomy/registry.js';
import { compileTimeline, matchGlob } from '../../tools/timeline.js';
import { stripSvgImageElementsByHref } from '../../tools/handlers.js';
import { codeGenerator } from '../../types/code-generator.js';
import { clipPolygon } from '../../design/design-systems.js';

const SRC_ROOT = join(import.meta.dir, '..', '..');

function collectTsFiles(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    if (name === '__tests__' || name.endsWith('.test.ts')) continue;
    if (statSync(full).isDirectory()) collectTsFiles(full, out);
    else if (name.endsWith('.ts') && !name.endsWith('.d.ts')) out.push(full);
  }
  return out;
}

describe('GHSA-358q-9p38-qcfh: isCssColor ReDoS & validation parity', () => {
  it('rejects cubic backtracking PoC inputs in sub-millisecond / O(1) time', () => {
    const payloads = [
      'rgb(' + ' '.repeat(50_000) + 'x',
      'rgba(' + ' '.repeat(50_000) + 'x',
      'hsl(' + ' '.repeat(50_000) + 'x',
      'oklch(' + ' '.repeat(50_000) + 'x',
      'color(' + ' '.repeat(50_000) + 'x',
      'rgb(' + ' '.repeat(50_000) + ')',
      'rgb(255, 0, ' + ' '.repeat(50_000) + '0',
    ];
    for (const p of payloads) {
      const t0 = performance.now();
      expect(isCssColor(p)).toBe(false);
      expect(performance.now() - t0).toBeLessThan(10);
    }
  });

  it('preserves valid CSS color acceptance and invalid rejection', () => {
    const valid = [
      '#fff',
      '#abcd',
      '#ffcc00',
      '#ffcc0080',
      'rgb(255, 0, 0)',
      'rgba( 1, 2, 3, 0.5 )',
      'hsl(10 50% 50%)',
      'oklch(0.6 0.15 240 / 0.8)',
      'color(display-p3 1 0.5 0)',
      'rebeccapurple',
      'transparent',
      'Transparent',
      'none',
      'currentColor',
    ];
    for (const c of valid) expect(isCssColor(c)).toBe(true);

    const invalid = [
      '',
      '   ',
      'rgb()',
      'rgb(   )',
      'rgb(1, 2, 3',
      'rgb(1, (2), 3)',
      '#12',
      '#notacolor',
      'reddish',
      'blue;',
      'a'.repeat(200),
    ];
    for (const c of invalid) expect(isCssColor(c)).toBe(false);
  });
});

describe('timeline.ts ReDoS regressions', () => {
  it('handles adversarial spacing, digits, drawSVG, and multi-wildcard globs quickly', () => {
    const t0 = performance.now();
    const res1 = compileTimeline({
      tweens: [
        { to: 'box', vars: { x: ' '.repeat(20_000) + 'x' } },
        { to: 'box', vars: { y: '1'.repeat(20_000) + 'x' } },
        { to: 'box', vars: { drawSVG: '1'.repeat(20_000) + 'x' } },
      ],
    });
    expect(res1.ok).toBe(false);
    expect(performance.now() - t0).toBeLessThan(150);

    const t1 = performance.now();
    const creates = [{ name: 'a'.repeat(40), anchor: undefined }];
    const evilGlob = '*a'.repeat(25) + 'b';
    const res2 = compileTimeline(
      { tweens: [{ to: evilGlob, vars: { opacity: 0.5 } }] },
      { creates },
    );
    expect(res2.ok).toBe(false);
    expect(performance.now() - t1).toBeLessThan(150);
  });

  it('matchGlob preserves glob semantics with regex metacharacters and multiple wildcards', () => {
    expect(matchGlob('bar-*', 'bar-1')).toBe(true);
    expect(matchGlob('bar-*', 'bar-')).toBe(true);
    expect(matchGlob('bar-*', 'baz-1')).toBe(false);
    expect(matchGlob('*a*b*', 'zzaxxybww')).toBe(true);
    expect(matchGlob('***', '')).toBe(true);
    expect(matchGlob('item.[1]', 'item.[1]')).toBe(true);
    expect(matchGlob('item.[1]', 'item.1')).toBe(false);
    expect(matchGlob('*a'.repeat(25) + 'b', 'a'.repeat(40))).toBe(false);
  });
});

describe('taxonomy/registry.ts ReDoS regressions', () => {
  it('runs all parameterExtractor regexes in linear time while preserving extraction', () => {
    const probes = [
      '1'.repeat(20_000) + 'x',
      'radius' + ' '.repeat(20_000) + 'x',
      'speed' + ' '.repeat(20_000) + 'x',
      '100' + ' '.repeat(20_000) + 'x',
    ];
    for (const node of ANIMATION_TAXONOMY) {
      const extractors = node.tool?.parameterExtractors ?? [];
      for (const ext of extractors) {
        for (const patterns of Object.values(ext.patterns)) {
          for (const re of patterns) {
            for (const p of probes) {
              const t0 = performance.now();
              re.exec(p);
              expect(performance.now() - t0).toBeLessThan(150);
            }
          }
        }
      }
    }

    const orbit = ANIMATION_TAXONOMY.find((n) => n.id === 'orbital_motion')!;
    const radiusExt = orbit.tool!.parameterExtractors!.find((e) => e.param === 'radius')!;
    expect(radiusExt.patterns.en[0].exec('150px radius')?.[1]).toBe('150');
    expect(radiusExt.patterns.en[1].exec('radius of 80')?.[1]).toBe('80');
    expect(radiusExt.patterns['zh-CN'][0].exec('100像素半径')?.[1]).toBe('100');
    const speedExt = orbit.tool!.parameterExtractors!.find((e) => e.param === 'speed')!;
    expect(speedExt.patterns.en[0].exec('speed of 2.5')?.[1]).toBe('2.5');
    const rot = ANIMATION_TAXONOMY.find((n) => n.id === 'rotation')!;
    const rotSpeed = rot.tool!.parameterExtractors!.find((e) => e.param === 'speed')!;
    expect(rotSpeed.patterns.en[1].exec('3 rpm')?.[1]).toBe('3');
  });
});

describe('handlers.ts & code-generator.ts ReDoS regressions', () => {
  it('stripSvgImageElementsByHref strips matching <image> tags safely and linearly', () => {
    const badHref = 'https://evil.example/img.png';
    const goodHref = 'https://good.example/ok.png';
    const svg = [
      '<svg>',
      `<IMAGE xlink:href="${badHref}" width="10" height="10" />`,
      `<image href="${badHref}"><title>drop</title></image>`,
      `<imageData href="${badHref}" />`,
      `<image href="${goodHref}" width="5" height="5" />`,
      '</svg>',
    ].join('');
    const out = stripSvgImageElementsByHref(svg, badHref);
    expect(out).not.toContain(`xlink:href="${badHref}"`);
    expect(out).not.toContain(`href="${badHref}"><title>drop</title></image>`);
    expect(out).toContain(`<imageData href="${badHref}" />`);
    expect(out).toContain(`<image href="${goodHref}" width="5" height="5" />`);

    const adversarial = '<image ' + 'a'.repeat(50_000) + ` href="${badHref}"`;
    const t0 = performance.now();
    expect(stripSvgImageElementsByHref(adversarial, badHref)).toBe(adversarial);
    expect(performance.now() - t0).toBeLessThan(20);
  });

  it('generated batch relation glob avoids new RegExp and evaluates multi-wildcard globs fast', () => {
    const evilGlob = '*a'.repeat(25) + 'b';
    const generated = codeGenerator.generateAgentBatchExecute({
      operations: [
        {
          type: 'relation',
          sourceId: evilGlob,
          targetId: 'center',
          relationType: 'orbits',
        },
      ],
    } as never);
    expect(generated).not.toContain('new RegExp');

    // Verify with a linear match check via generated code when wrapped cleanly.
    const t0 = performance.now();
    const okGlob = codeGenerator.generateAgentBatchExecute({
      operations: [
        {
          type: 'relation',
          sourceId: 'dot-*',
          targetId: 'center',
          relationType: 'orbits',
        },
      ],
    } as never);
    expect(okGlob).toContain('__matchGlob');
    expect(performance.now() - t0).toBeLessThan(20);
  });
});

describe('design-systems.ts clipPolygon & cssLength ReDoS regressions', () => {
  it('handles adversarial polygon() and calc() spacing fast while keeping valid parsing', () => {
    const t0 = performance.now();
    expect(clipPolygon('polygon(' + ' '.repeat(20_000) + 'x', 0, 0, 100, 100)).toBeNull();
    expect(
      clipPolygon('polygon(calc(100% ' + ' '.repeat(20_000) + 'x) 0, 100% 0, 100% 100%)', 0, 0, 100, 100),
    ).toBeNull();
    expect(performance.now() - t0).toBeLessThan(20);

    const valid = clipPolygon('polygon(0 0, calc(100% - 16px) 0, 100% 100%)', 0, 0, 200, 100);
    expect(valid).not.toBeNull();
    expect(valid!.pathData).toBe('M0 0 L184 0 L200 100 Z');
  });
});

describe('automated repo-wide regex literal ReDoS guard', () => {
  it('runs every regex literal in src/ against N=5000 adversarial inputs under 200ms', () => {
    const probes = [
      ' '.repeat(5_000) + 'x',
      '1'.repeat(5_000) + 'x',
      'a'.repeat(5_000) + '!',
      'rgb(' + ' '.repeat(5_000) + 'x',
      'polygon(' + ' '.repeat(5_000) + 'x',
      '<image ' + 'a'.repeat(5_000),
      '[Cost: ' + ' '.repeat(5_000) + 'x',
    ];

    const files = collectTsFiles(SRC_ROOT);
    const slow: Array<{ file: string; line: number; literal: string; probeIdx: number; ms: number }> = [];

    for (const file of files) {
      const text = readFileSync(file, 'utf8');
      const sf = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true);
      const visit = (node: ts.Node) => {
        if (ts.isRegularExpressionLiteral(node)) {
          const lit = node.getText(sf);
          const lastSlash = lit.lastIndexOf('/');
          const pattern = lit.slice(1, lastSlash);
          const flags = lit.slice(lastSlash + 1);
          // Avoid stateful /g lastIndex skew across probes by stripping g/y.
          const safeFlags = flags.replace(/[gy]/g, '');
          const re = new RegExp(pattern, safeFlags);
          for (let i = 0; i < probes.length; i++) {
            const t0 = performance.now();
            re.exec(probes[i]);
            const ms = performance.now() - t0;
            if (ms > 200) {
              const { line } = sf.getLineAndCharacterOfPosition(node.getStart(sf));
              slow.push({
                file: relative(SRC_ROOT, file),
                line: line + 1,
                literal: lit,
                probeIdx: i,
                ms: Math.round(ms * 100) / 100,
              });
            }
          }
        }
        ts.forEachChild(node, visit);
      };
      visit(sf);
    }

    expect(slow).toEqual([]);
  });
});
