/**
 * A scene file can come from someone else. Whatever it says, the exported page must run only its own script.
 */
import { describe, expect, it } from 'bun:test';
import { exportToHtml, exportToReact } from '../../cli/export-adapters.js';
import { PROJECT_DOCUMENT_KIND } from '../../cli/canonical-ir.js';

const BREAKOUT = 'red; } </style><script>globalThis.ran = true</script><style>x{';

function project(over: { background?: string; fill?: string; id?: string; name?: string; content?: string; opacity?: unknown }) {
  return {
    kind: PROJECT_DOCUMENT_KIND, formatVersion: '1.0.0', engineVersion: '0.6.0-beta', id: 'p', name: over.name ?? 'Demo',
    createdAt: '2026-12-08T10:00:00Z', updatedAt: '2026-12-08T10:00:00Z',
    snapshot: {
      paper: JSON.stringify([['Layer', { name: 'content', children: [
        ['Shape', { type: 'circle', radius: 60, fillColor: over.fill ?? '#ff0000', matrix: [1, 0, 0, 1, 200, 300], opacity: over.opacity ?? 1, data: { registryId: over.id ?? 'orb', type: 'circle' } }],
        ['PointText', { content: over.content ?? 'hi', fillColor: '#fff', matrix: [1, 0, 0, 1, 50, 50], data: { registryId: 'words', type: 'text' } }],
      ] }]]),
      animationConfig: { fps: 30, keyframeDuration: 4, backgroundColor: over.background ?? '#111827', canvasSize: { width: 640, height: 360 } },
      sceneData: { fps: 30, duration: 4 },
    },
  };
}

describe('exporting a hostile scene file', () => {
  it.each([
    ['background', { background: BREAKOUT }],
    ['background, inside a colour function', { background: 'rgb(1</style><script>globalThis.ran = true</script><style>x{)' }],
    ['fill', { fill: BREAKOUT }],
    ['item id', { id: `a"><script>globalThis.ran = true</script>` }],
    ['scene name', { name: '</title><script>globalThis.ran = true</script>' }],
    ['text', { content: '</text></svg><script>globalThis.ran = true</script>' }],
    ['opacity', { opacity: '"><script>globalThis.ran = true</script>' }],
  ])('a script in the %s does not reach the page', (_where, over) => {
    const html = exportToHtml(project(over)).files['index.html']!;
    expect(html.match(/<script/g)).toEqual(['<script']);
    expect(html).toContain('<script src="./timeline.js"></script>');
    expect(html.match(/<style/g)).toHaveLength(1);
  });

  it('a background that is not a colour cannot add rules or fetch an address', () => {
    for (const background of ['red; } body { display: none', 'url(https://example.com/x.png)', 'red url(//example.com/x)', 'red/**/;', 'rgb(1,2,3);}', 'rgb(1;} body{display:none)', 'rgb(1\\3b 2)']) {
      const css = /<style>([\s\S]*?)<\/style>/.exec(exportToHtml(project({ background })).files['index.html']!)![1]!;
      expect(css, background).toContain('background: #0f172a; }');
      expect(css).not.toContain('example.com');
    }
  });

  it('says when it replaced a background', () => {
    const bad = exportToHtml(project({ background: 'red; }' })).capabilityReport.warnings.join('\n');
    expect(bad).toContain('background');
    expect(exportToHtml(project({})).capabilityReport.warnings.join('\n')).not.toContain('background');
  });

  it('real colours still arrive as written', () => {
    for (const background of ['#0f172a', '#fff', 'rebeccapurple', 'rgb(1, 2, 3)', 'rgba(1,2,3,0.5)', 'hsl(200, 50%, 40%)', 'oklch(0.7 0.15 200 / 50%)', 'color(display-p3 1 0.5 0)']) {
      expect(exportToHtml(project({ background })).files['index.html']!).toContain(`background: ${background}; }`);
      expect(exportToReact(project({ background })).files['src/Scene.tsx']!).toContain(JSON.stringify(background));
    }
  });

  it('an item id with quotes or brackets still moves its own item', () => {
    const id = 'my "best" ] item';
    const js = exportToHtml(project({ id })).files['timeline.js']!;
    const make = (name: string) => ({ attrs: {} as Record<string, string>, getAttribute: () => name, setAttribute(k: string, v: string) { this.attrs[k] = v; } });
    const orb = make(id);
    const words = make('words');
    const doc = { querySelectorAll: () => [orb, words] };
    new Function('document', js)(doc);
    expect(orb.attrs.transform).toContain('translate(200 300)');
    expect(words.attrs.transform).toContain('translate(50 50)');
  });

  it('the scene name stays on its own line of the README', () => {
    for (const make of [exportToHtml, exportToReact]) {
      const readme = make(project({ name: 'Demo\n\n<img src=x onerror=alert(1)>\n# Run this' })).files['README.md']!;
      expect(readme).not.toContain('<img');
      expect(readme.match(/^# /gm)).toHaveLength(1);
    }
  });
});
