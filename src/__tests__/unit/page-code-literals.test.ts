/**
 * Every value the server writes into page code goes through jsLiteral. JSON.stringify leaves `<`, `>` and the two Unicode line ends as they
 * are, which is right for a message and not for code that can be pasted into a page; code scanning flags each place (js/bad-code-sanitization).
 */
import { describe, it, expect } from 'bun:test';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import ts from 'typescript';
import { jsLiteral } from '../../utils/js-literal.js';

const SRC = join(import.meta.dir, '..', '..');
const files = (dir: string): string[] => readdirSync(dir).flatMap((f) => {
  const p = join(dir, f);
  if (statSync(p).isDirectory()) return /^(__tests__|vendor)$/.test(f) ? [] : files(p);
  return p.endsWith('.ts') && !p.endsWith('.test.ts') ? [p] : [];
});

/** What a template literal has to hold to be page code and not a sentence. */
const CODE = /\bapp\.|\bfunction\b|=>|\breturn\b|\bconst\b|\bwindow\.|\bpaper\.|\bthrow\b|^\s*\(\{|\blet\b/;

/** The lines on which JSON.stringify writes into a template literal that is page code: itself, by the literal around it, or through a name. */
export function unsafeLines(source: string): number[] {
  const file = ts.createSourceFile('x.ts', source, ts.ScriptTarget.Latest, true), found: number[] = [];
  const text = (t: ts.TemplateExpression) => t.head.text + t.templateSpans.map((s) => `·${s.literal.text}`).join('');
  const writer = (n: ts.Node) => ts.isCallExpression(n) && /^(jsLiteral|S)$/.test(n.expression.getText(file)); // S is what several functions call it
  const inCode = (n: ts.Node): boolean => {
    for (let p = n.parent, child = n; p; child = p, p = p.parent) {
      if (ts.isTemplateSpan(p) && child === p.expression && CODE.test(text(p.parent as ts.TemplateExpression))) return true;
      // Asked about, not written: `x ? … : …` and `x && …`.
      if ((ts.isConditionalExpression(p) && child === p.condition) || (ts.isBinaryExpression(p) && child === p.left && p.operatorToken.kind === ts.SyntaxKind.AmpersandAmpersandToken)) return false;
      if (ts.isFunctionLike(p) || ts.isBlock(p) || writer(p)) return false;
    }
    return false;
  };
  /** The const a value is put in, and the function or file that can read it. */
  const named = (n: ts.Node): { name: string; scope: ts.Node } | null => {
    for (let p = n.parent; p; p = p.parent) {
      if (writer(p) || ts.isBlock(p) || (ts.isCallExpression(p) && !ts.isArrowFunction(p.parent))) return null;
      if (ts.isVariableDeclaration(p)) {
        let scope: ts.Node = p;
        while (scope.parent && !ts.isBlock(scope) && !ts.isSourceFile(scope) && !ts.isCaseClause(scope)) scope = scope.parent;
        return ts.isIdentifier(p.name) ? { name: p.name.text, scope } : null;
      }
    }
    return null;
  };
  const reaches = (scope: ts.Node, name: string): boolean => {
    let hit = false;
    const look = (n: ts.Node): void => { if (!hit) { if (ts.isIdentifier(n) && n.text === name && inCode(n)) hit = true; else ts.forEachChild(n, look); } };
    look(scope);
    return hit;
  };
  const visit = (n: ts.Node): void => {
    if (ts.isCallExpression(n) && n.expression.getText(file) === 'JSON.stringify') {
      const by = inCode(n) ? null : named(n);
      if (inCode(n) || (by && (by.name === 'S' || reaches(by.scope, by.name)))) found.push(file.getLineAndCharacterOfPosition(n.getStart(file)).line + 1);
    }
    ts.forEachChild(n, visit);
  };
  visit(file);
  return found;
}

describe('values in page code', () => {
  it('knows code from a sentence', () => {
    expect(unsafeLines('const c = `app.f(${JSON.stringify(a)});`;')).toEqual([1]);
    expect(unsafeLines('const c = `app.f(${x ? `g(${JSON.stringify(a)})` : ""});`;')).toEqual([1]);
    expect(unsafeLines('const m = `no item is named ${JSON.stringify(a)}`;')).toEqual([]);
    expect(unsafeLines('const c = `app.f(${jsLiteral(`no item ${JSON.stringify(a)}`)});`;')).toEqual([]);
    expect(unsafeLines('const c = `app.f(${jsLiteral(a)});`;')).toEqual([]);
    // Through a name, as a value reached the look-up of an item before this was held.
    expect(unsafeLines('function f() { const ID = JSON.stringify(a || ""); return `const e = ${entry(ID)};`; }')).toEqual([1]);
    expect(unsafeLines('function f() { const S = (v) => JSON.stringify(v); return `const e = ${S(x)};`; }')).toEqual([1]);
    expect(unsafeLines('function f() { const said = JSON.stringify(a); return `no item is named ${said}`; }')).toEqual([]);
  });
  it('are written by jsLiteral, everywhere', () => {
    const bad = files(SRC).flatMap((f) => unsafeLines(readFileSync(f, 'utf8')).map((l) => `${relative(SRC, f)}:${l}`));
    expect(bad).toEqual([]);
  });
  it('mean the same to the page as JSON does', () => {
    for (const v of ['</script>', 'a\u2028b\u2029c', { '<k>': ['>', null, 1.5] }, undefined, 'x\\"y\n']) expect(new Function(`return ${jsLiteral(v)}`)()).toEqual(v);
    expect(jsLiteral('</script>')).not.toContain('<');
  });
});
