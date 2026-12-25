/** A design document built on a page of another size: the reply says what became of its drawing, and nothing that is not so. */
import { describe, expect, it } from 'bun:test';
import { codeGenerator } from '../../types/code-generator.js';

type Any = Record<string, any>;
const page = { width: 800, height: 600 };

/** Builds a document of 500 x 900 on this page and gives back the reply. `fit` is what the studio says it did to the drawing. */
async function build(doc: Any, fit: Any, { empty = false, own = { width: 500, height: 900 } }: Any = {}): Promise<Any> {
  let size = { ...page };
  const app = {
    itemRegistry: { getAll: () => (empty ? [] : [{ itemId: 'mine', item: {} }]) }, getCanvasSize: () => size, setCanvasSize: (s: typeof size) => { size = s; },
    instantiateOntology: async () => ({ itemIds: [], diagnostics: [], fit }),
  };
  const code = codeGenerator.generateInstantiateOntology({ doc: { 'pp:dimensions': { 'schema:width': own.width, 'schema:height': own.height }, 'pp:nodes': [], ...doc } } as never);
  const at = code.search(/^\(/m), AsyncFunction = Object.getPrototypeOf(async function () { /* its constructor */ }).constructor;
  return await new AsyncFunction('app', `${code.slice(0, at)}return ${code.slice(at)}`)(app);
}

describe('a document of another size on a page that has items', () => {
  it('a drawing that runs over the page is made smaller, and that is said', async () => {
    const { warning } = await build({}, { fitted: true, scale: 0.713, clamped: false });
    expect(warning).toContain('made on a page of 500x900 and this page is 800x600');
    expect(warning).toContain('made 0.713 times as large and centred');
    expect(warning).not.toContain('keep');
    expect((await build({}, { fitted: true, scale: 0.2, clamped: true })).warning).toContain('part of it still runs over the edge');
  });

  it('one that fits keeps its places, and that is said', async () => {
    const { warning } = await build({}, { fitted: false, scale: 1 });
    expect(warning).toContain('its items keep their own places');
    expect(warning).not.toContain('times as large');
  });

  it('a studio that does not say what it did is not spoken for', async () => {
    const { warning } = await build({}, undefined);
    expect(warning).toContain('500x900');
    expect(warning).not.toMatch(/keep|times as large/);
  });

  it('nothing is said where nothing happened, and a drawing over the edge of its own page is said too', async () => {
    expect((await build({}, { fitted: false, scale: 1 }, { empty: true })).warning).toBeUndefined();
    expect((await build({}, { fitted: true, scale: 0.9 }, { empty: true })).warning).toMatch(/^the drawing ran over the page.*0\.9 times/);
  });
});

describe('names that nothing reads', () => {
  it('are told beside the size, and not in place of it', async () => {
    const { warning } = await build({ 'pp:nodes': [{ '@id': 'a', '@type': 'pp:Rectangle', x: 1, y: 1, colour: '#ff0000' }] }, { fitted: false, scale: 1 });
    expect(warning).toContain('500x900');
    expect(warning).toContain('nothing reads a.colour');
  });

  it('are not the notes a studio writes into its own document', async () => {
    const own = { '@id': 'pp:node/item_1', '@type': 'pp:Line', 'schema:name': 'ln', 'rdfs:subClassOf': 'pp:CanvasShape', 'pp:paint': { strokeColor: '#0000ff' } };
    expect((await build({ 'pp:nodes': [own] }, { fitted: false, scale: 1 }, { empty: true })).warning).toBeUndefined();
  });
});
