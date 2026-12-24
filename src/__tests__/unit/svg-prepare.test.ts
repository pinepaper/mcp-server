/** An SVG is repaired where the importer would drop something; what stays out is named, on every import door. */
import { describe, expect, it } from 'bun:test';
import { handleToolCall, svgPictureLinks } from '../../tools/handlers.js';
import { prepareSvg } from '../../utils/svg-prepare.js';

const doc = (body: string, root = 'width="200" height="200"') => `<svg xmlns="http://www.w3.org/2000/svg" ${root}>${body}</svg>`;
const out = (body: string, root?: string) => prepareSvg(doc(body, root));

describe('prepareSvg', () => {
  it('returns an SVG that needs nothing byte for byte', () => {
    for (const s of [doc("<!-- a --><rect  width='10' height='10' fill='url(#g)'/><text>a &amp; b</text>"), doc('<g><path d="M0 0"></g>'), '<svg', '', 'hello', '<?xml version="1.0"?><!DOCTYPE svg [<!ENTITY a "b">]><svg/>']) {
      expect(prepareSvg(s)).toEqual({ svg: s, notDrawn: [] });
    }
  });
  const REPAIRED: Array<[string, string, string]> = [
    ['a copy', '<defs><rect id="a" width="5" height="5"/></defs><use href="#a" x="10" y="20" fill="red"/>', '<g fill="red" transform="translate(10 20)"><rect width="5" height="5"/></g>'],
    ['a symbol, fitted and centred', '<symbol id="s" viewBox="0 0 10 10"><circle r="5"/></symbol><use href="#s" width="100" height="40"/>', '<g transform="translate(30 0) scale(4 4)"><g><circle r="5"/></g></g>'],
    ['a link', '<a href="https://example.com/"><rect width="5" height="5"/></a>', '<g><rect width="5" height="5"/></g>'],
    ['a plain picture address', '<image href="data:image/svg+xml,x" width="5" height="5"/>', 'xlink:href="data:image/svg+xml,x"'],
    ['a nested drawing', '<svg x="10" y="10" width="20" height="20" viewBox="0 0 10 10"><rect/></svg>', '<g transform="translate(10 10) scale(2 2)"><rect/></g>'],
    ['currentColor', '<g color="red"><rect fill="currentColor"/></g>', '<rect fill="red"/>'],
    ['a CSS variable', '<style>:root{--a:teal}</style><rect style="fill:var(--a)"/>', '<rect style="fill:teal"/>'],
    ['lines of text', '<text x="5" y="10" font-size="20"><tspan x="5">one</tspan><tspan x="5" dy="1.5em" fill="red">two</tspan></text>', '<text x="5" y="40" font-size="20" fill="red">two</text>'],
    ['a mask of one white shape', '<mask id="m"><rect width="5" height="5" fill="white"/></mask><circle r="9" mask="url(#m)"/>', '<circle r="9" clip-path="url(#m-clip)"/>'],
    ['a clip that is a copy', '<defs><rect id="a" width="5" height="5"/><clipPath id="c"><use href="#a"/></clipPath></defs><circle r="9" clip-path="url(#c)"/>', '<clipPath id="c"><rect width="5" height="5"/></clipPath>'],
    ['a hidden part', '<rect width="5" height="5" visibility="hidden"/>', 'display="none"'],
  ];
  it.each(REPAIRED)('%s is rewritten, and not listed', (_n, body, want) => {
    const r = out(body);
    expect(r.svg).toContain(want);
    expect(r.notDrawn).toEqual([]);
  });
  const NAMED: Array<[string, RegExp]> = [
    ['<rect><animate attributeName="x" to="9" dur="1s"/></rect>', /^movement/],
    ['<style>@keyframes a{to{opacity:0}}</style><rect/>', /^movement/],
    ['<marker id="m"/><path d="M0 0h9" marker-end="url(#m)"/>', /^arrowheads/],
    ['<pattern id="p" width="9" height="9"><circle r="2" fill="red"/></pattern><rect fill="url(#p)"/>', /^a pattern fill: a faint/],
    ['<mask id="m"><rect fill="black"/><rect fill="white"/></mask><rect mask="url(#m)"/>', /^a mask/],
    ['<filter id="f"><feDropShadow/></filter><rect filter="url(#f)"/>', /^a filter effect/],
    ['<text>one <tspan fill="red">two</tspan></text>', /inside one line/],
    ['<path id="p" d="M5 6L9 9"/><text><textPath href="#p">hi</textPath></text>', /^text along a curve/],
    ['<foreignObject width="9" height="9"/>', /^web page content/],
    ['<use href="other.svg#a"/>', /another file/],
    ['<use href="#gone"/>', /not in the file/],
    ['<image href="photo.png"/>', /^a picture kept in a separate file/],
  ];
  it.each(NAMED)('%s is named', (body, want) => { const r = out(body); expect(r.notDrawn).toHaveLength(1); expect(r.notDrawn[0]).toMatch(want); });
  it('does not name what is only defined and never drawn', () => {
    expect(out('<defs><g id="x"><path marker-end="url(#m)"/></g><marker id="m"/></defs><rect/>').notDrawn).toEqual([]);
  });
  it('stays small and quick on a file made to grow', () => {
    const loop = out('<g id="a"><use href="#b"/></g><g id="b"><use href="#a"/></g>');
    expect(loop.notDrawn.join()).toContain('contains itself');
    let laughs = '<g id="l0"><rect/></g>';
    for (let i = 1; i < 30; i++) laughs += `<g id="l${i}">${`<use href="#l${i - 1}"/>`.repeat(10)}</g>`;
    const big = `<path id="p" d="${'M0 0'.repeat(250_000)}"/>`;
    for (const body of [`<defs>${laughs}</defs><use href="#l29"/>`, `<defs>${big}</defs>${'<use href="#p"/>'.repeat(5000)}`, `<defs>${Array.from({ length: 5000 }, (_, i) => `<g id="c${i}"><use href="#c${i + 1}"/></g>`).join('')}</defs><use href="#c0"/>`]) {
      const t = performance.now();
      const r = out(body);
      expect(r.notDrawn.join()).toContain('too many to expand');
      expect(r.svg.length).toBeLessThan(12 * 1024 * 1024);
      expect(performance.now() - t).toBeLessThan(5000);
    }
  });
});

describe('the reply', () => {
  const SVG = doc('<marker id="m"/><path d="M0 0h9" marker-end="url(#m)"/>');
  const run = async (tool: string, args: any) => {
    const r = await handleToolCall(tool, args, { executeInBrowser: true, executionMode: 'puppeteer', browserController: { connected: true, connect: async () => undefined, executeCode: async () => ({ success: true, result: { success: true, itemId: 'item_1' } }) } as never });
    return r.content.map((c: any) => c.text ?? '').join('\n');
  };
  it('names it from the tool and from a batch, and says nothing when all is drawn', async () => {
    const batch = (svgString: string) => ({ operations: [{ type: 'set_canvas_size', width: 200, height: 200 }, { type: 'import_svg', svgString, position: { x: 9, y: 9 } }] });
    for (const [tool, args] of [['pinepaper_import_svg', { svgString: SVG }], ['pinepaper_agent_batch_execute', batch(SVG)]] as const) {
      const text = await run(tool, args);
      expect(text, tool).toContain('"notDrawn"');
      expect(text, tool).toContain('arrowheads');
    }
    expect(await run('pinepaper_import_svg', { svgString: doc('<rect/>') })).not.toContain('notDrawn');
  });
  it('never fetches the address of a link', () => {
    expect(svgPictureLinks('<a href="https://a.example/x"><image width="1" xlink:href="https://b.example/y.png"/></a><imagery href="https://c.example/"/>')).toEqual(['https://b.example/y.png']);
  });
});
