/**
 * Calls that answered success and drew the wrong thing, found by looking at one picture from every family of tools:
 * a film made after a story was the story again; a speaker given by name was a grey figure; a chain of scenes that were
 * never saved played nothing; the labels of diagram boxes were white on pale tints.
 */
import { describe, it, expect } from 'bun:test';
import { codeGenerator } from '../../types/code-generator.js';
import { inPage } from '../helpers/in-page.js';

type Page = Record<string, unknown>;
const run = (code: string, app: Page): Promise<Record<string, unknown>> => Promise.resolve(inPage(code, { app, window: {}, paper: { PointText: class { bounds = { width: 0 }; }, Color: class { red = 0; green = 0; blue = 0; alpha = 0; constructor(c: string) { const n = parseInt(c.slice(1), 16); this.red = (n >> 16) / 255; this.green = ((n >> 8) & 255) / 255; this.blue = (n & 255) / 255; this.alpha = 1; } } } }) as Record<string, unknown>);
const registry = (...items: Array<{ id: string; name: string }>) => ({ getAll: () => items.map((i) => ({ id: i.id, item: { name: i.name } })), nextId: 1 });

describe('a clear', () => {
  const page = () => {
    const sceneManager = { sceneChain: [{ sceneId: 'scene_1' }, { sceneId: 'scene_2' }], scenes: new Map([['scene_1', {}], ['scene_2', {}]]), chainIndex: 1, isPlayingChain: true, stopped: 0, stopChain() { this.stopped++; } };
    return { app: { _initialized: new Set(['sceneManager']), sceneManager, itemRegistry: registry(), clearCanvas() {}, historyManager: { saveState() {} } }, sceneManager };
  };
  it('ends the chain of scenes, so the next film is of what is on the canvas, and keeps the saved scenes', async () => {
    const { app, sceneManager } = page();
    expect(await run(codeGenerator.generateClearCanvas(), app)).toMatchObject({ success: true, sceneChainDropped: 2 });
    expect(sceneManager.sceneChain).toEqual([]);
    expect(sceneManager.stopped).toBe(1);
    expect([...sceneManager.scenes.keys()]).toEqual(['scene_1', 'scene_2']);
  });
  it('does not start a scene manager to find that out', async () => {
    const app = { _initialized: new Set<string>(), get sceneManager() { throw new Error('built for nothing'); }, itemRegistry: registry(), clearCanvas() {} };
    expect(await run(codeGenerator.generateClearCanvas(), app)).not.toHaveProperty('sceneChainDropped');
  });
  it('is the same clear in a batch, a new job, a reset, a template and a whole scene', () => {
    for (const code of [codeGenerator.generateAgentBatchExecute({ clearCanvas: true, operations: [{ type: 'set_background', backgroundColor: '#ffffff' }] } as never), codeGenerator.generateAgentStartJob({ clearCanvas: true } as never), codeGenerator.generateAgentReset({} as never), codeGenerator.generateApplyTemplate({ templateId: 'solar-system-education' } as never), codeGenerator.generateCreateScene({ items: [{ itemType: 'circle', name: 'a' }] } as never)]) expect(code).toContain('__sm.sceneChain = []');
  });
});

describe('a chain of scenes', () => {
  const made: string[][] = [];
  const app = { sceneManager: { scenes: new Map([['scene_1', {}]]), sceneChain: [] as unknown[], createChain(ids: string[]) { made.push(ids); } } };
  const chain = (sceneIds: string[]) => run(codeGenerator.generateScenePlayback({ action: 'create_chain', sceneIds } as never), app);
  it('of scenes nobody saved is refused with the ones there are', async () => {
    const r = await chain(['scene_1', 'scene_9']);
    expect(r.success).toBe(false);
    expect(String(r.error)).toMatch(/no saved scene scene_9\. Saved: scene_1\./);
    expect(made).toEqual([]);
    expect((await chain(['scene_1'])).success).toBe(true);
  });
});

describe('a speaker stage', () => {
  const asked: Page[] = [];
  const app = { itemRegistry: registry({ id: 'item_4', name: 'teacher' }), getItemById: (id: string) => (id === 'item_4' ? {} : null), speakerStage: { create: async (a: Page) => { asked.push(a); return { id: 'stage_1' }; } } };
  const stage = (speakerItemId: string) => run(codeGenerator.generateSpeakerStage({ action: 'create', speakerItemId } as never), app);
  it('takes its speaker by name, and says when it is not there instead of drawing a stand-in', async () => {
    expect((await stage('teacher')).success).toBe(true);
    expect(asked[0]).toMatchObject({ speakerItemId: 'item_4' });
    expect(await stage('nobody')).toMatchObject({ success: false, error: expect.stringContaining('"nobody" is not on the canvas') });
    expect(asked.length).toBe(1);
  });
  it('leaves a clip to the studio, which also knows it by its media id', async () => {
    const page = { ...app, videoLayer: { videos: new Map([['vraster_1', {}]]) } };
    expect((await run(codeGenerator.generateSpeakerStage({ action: 'create', speakerItemId: 'vraster_1' } as never), page)).success).toBe(true);
    expect(asked.at(-1)).toMatchObject({ speakerItemId: 'vraster_1' });
  });
});

describe('the label of a diagram box', () => {
  const label = async (fill: [number, number, number, number], page: string) => {
    const text: Page = { fillColor: '#ffffff' }, body = { fillColor: { red: fill[0], green: fill[1], blue: fill[2], alpha: fill[3] } };
    await run(codeGenerator.generateCreateDiagramShape({ shapeType: 'process', label: 'Order', position: { x: 0, y: 0 } } as never), { exportPageColor: () => page, historyManager: { saveState() {} }, diagramSystem: { createShape: () => ({ id: 1, data: { registryId: 'item_1', labelText: text }, children: [body, text] }) } });
    return text.fillColor;
  };
  it('reads on a pale tint over a white page, on a dark box, and on a tint over a dark page', async () => {
    const tint: [number, number, number, number] = [0.23, 0.51, 0.96, 0.15];
    expect(await label(tint, '#ffffff')).toBe('#0f172a');
    expect(await label([0.1, 0.16, 0.29, 1], '#ffffff')).toBe('#ffffff');
    expect(await label(tint, '#0b1020')).toBe('#ffffff');
  });
});
