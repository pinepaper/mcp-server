/**
 * What a call asks for is done, or the reply says by name what was not. A key the studio reads is handed on, a name stands for its item,
 * and a word nobody knows is refused with the ones there are.
 */
import { describe, it, expect } from 'bun:test';
import { codeGenerator, normalizeEmitterSpec } from '../../types/code-generator.js';
import { inPage } from '../helpers/in-page.js';
import { routeSafeFetchThroughGlobalFetch } from '../helpers/public-fetch.js';
import { ACCEPTED_CREATE_PARAMS } from '../../tools/shape-params.js';
import { ANIMATION_TYPES } from '../../tools/engine-lists.js';
import { handleToolCall } from '../../tools/handlers.js';
import { beatGrid, cutPoints } from '../../utils/beats.js';
import { AutoDirectCaptionsInputSchema, CaptionsInputSchema, ExplainerPropInputSchema, SpeakerStageInputSchema } from '../../types/schemas.js';

/* eslint-disable @typescript-eslint/no-explicit-any */
type Any = any;
const g = codeGenerator as unknown as Record<string, (...input: unknown[]) => string>;
const run = async (code: string, app: Any, more: Any = {}): Promise<Any> => await inPage(code, { app, window: {}, ...more });

/** Items as the studio's registry keeps them: found by id only. */
const registry = (...list: Array<{ id: string; name?: string } & Record<string, unknown>>) => {
  const all = list.map(({ id, name, ...rest }) => ({ itemId: id, id, item: { name, data: { id, registryId: id, ...(rest.data as object) }, ...rest } as Any }));
  return { getAll: () => all, get: (id: string) => all.find((e) => e.id === id) ?? null };
};

/** A call through the server on a studio that only counts what is run in it. */
const call = async (tool: string, args: Any, result: Any = { success: true }) => {
  const ran: string[] = [];
  const controller = { connected: true, executeCode: async (code: string) => { ran.push(code); return { success: true, result }; } };
  const r = await handleToolCall(`pinepaper_${tool}`, args, { executeInBrowser: true, browserController: controller as never, executionMode: 'puppeteer' });
  const text = (r.content ?? []).map((c) => ('text' in c ? c.text : '')).join('\n');
  return { ran, text, isError: !!r.isError, body: (() => { try { return JSON.parse(text); } catch { return null; } })() };
};

describe('the keys of an emitter', () => {
  const burst = { bursts: [{ t: 0, x: 1, y: 1 }], speed: 200 };
  it('what every item takes goes on to the studio: behind another item is behind it', () => {
    const own = { zIndex: -5, glass: { blur: 8 }, rgbSplit: 4, onionSkin: { count: 3 }, label: 'Pop', pivot: 'top-left', scaleX: 2, paintedMedium: 'watercolor', name: 'pop' };
    const r = normalizeEmitterSpec({ ...burst, ...own });
    expect(r.spec).toEqual({ ...burst, ...own });
    expect(r.warnings).toEqual([]);
  });
  it('a key nobody reads is named and goes on as it was written; another word for a key becomes the key, in a burst too', () => {
    const r = normalizeEmitterSpec({ bursts: [{ t: 0, velocity: 90 }], colour: '#fff', velocity: 300, speed: 200, radius: 80, sparkle: 1 });
    expect(r.spec).toEqual({ bursts: [{ t: 0, speed: 90 }], color: '#fff', velocity: 300, speed: 200, radius: 80, sparkle: 1 });
    expect(r.warnings[0]).toContain('velocity, radius, sparkle are no keys of an emitter');
  });
  it('says of no key that create() reads for every item that it did nothing', () => {
    // What only words, an outline or a file have. A new key of the studio is not in it, and is never called unread.
    const elsewhere = /^(content|font|text|letter|word|line|leading|maxWidth|wrapWidth|tabSize|typewriter|align|justif|dir|fit$|counter|radius|inner|corner|star|sides|points|width|height|angles|kind|secondary|tail|segments|pathData|closed|smooth$|from|to$|through|src)/;
    const wrong = ACCEPTED_CREATE_PARAMS.filter((k) => !elsewhere.test(k) && normalizeEmitterSpec({ ...burst, [k]: 1 }).warnings.some((w) => /no keys? of an emitter/.test(w)));
    expect(wrong).toEqual([]);
  });
  it('set names what belongs to the item, and a colour or a fade given to it is taken', () => {
    const set = (spec: Any) => normalizeEmitterSpec(spec, false);
    expect(set({ zIndex: 3, name: 'x', speed: 5 }).warnings.join(' ')).toMatch(/zIndex, name .*pinepaper_modify_item/);
    expect(set({ layer: 'background' }).warnings.join(' ')).toContain('when it is made');
    expect(set({ speed: 5 }).warnings).toEqual([]);
    // The stored palette and fades won over these, and the emitter stayed as it was.
    expect(set({ colour: '#16a34a' }).spec).toEqual({ palette: '#16a34a' });
    expect(set({ fade: 'none' }).spec).toEqual({ fadeIn: 0, fadeOut: 0 });
    expect(set({ fade: 'linear' }).spec).toEqual({ fadeOut: null });
    expect(set({ fade: { in: 0.2 }, fadeOut: 1 }).spec).toEqual({ fadeIn: 0.2, fadeOut: 1 });
  });
});

describe('a loop nobody has', () => {
  const at = { x: 1, y: 1 };
  it('is refused in a batch before anything runs, every one at once, with the loops there are', async () => {
    const { ran, body } = await call('agent_batch_execute', { clearCanvas: true, operations: [
      { type: 'create', itemType: 'circle', position: at, animationType: 'slide' },
      { type: 'animate', itemId: '$0', animationType: 'zoom' },
      { type: 'animate', itemId: '$0', animations: ['pulse', 'spin'] },
      { type: 'create_many', itemType: 'circle', properties: { animationType: 'twinkle' }, items: [[1, 1], [2, 2], { x: 3, y: 3, animationType: 'hover' }] },
      { type: 'ring', itemType: 'circle', count: 3, radius: 9, properties: { animationType: 'twirl' } },
      { type: 'modify', itemId: '$0', properties: { animationType: 'sway' } },
    ] });
    expect(ran).toEqual([]);
    expect(body.error.message).toContain('rejected 6 operations');
    expect(body.error.details.map((d: Any) => [d.path, d.vocabulary.received])).toEqual([
      ['operations[0].animationType', 'slide'], ['operations[1].animationType', 'zoom'], ['operations[2].animations[1]', 'spin'],
      ['operations[3].items[0].properties.animationType', 'twinkle'], ['operations[3].items[2].properties.animationType', 'hover'],
      ['operations[4].properties.animationType', 'twirl'], ['operations[5].properties.animationType', 'sway'],
    ]);
    expect(body.error.details[0].vocabulary.validValues).toEqual([...ANIMATION_TYPES]);
    expect(body.error.details[2].vocabulary.suggestion).toBe('rotate');
    expect(body.error.details[0].vocabulary.reference).toContain('keyframe_animate');
  });
  it('and what is one, or stands for none, goes through', async () => {
    const { ran, isError } = await call('agent_batch_execute', { operations: [
      ...['pulse', 'none', 'keyframe'].map((animationType) => ({ type: 'create', itemType: 'circle', position: at, animationType, keyframes: [{ time: 0, properties: { x: 1 } }] })),
      { type: 'create', itemType: 'text', position: at, properties: { content: 'Hello', animationType: 'handwriting' } },
      { type: 'animate', itemId: '$0', animations: ['pulse', 'rotate'] }, { type: 'animate', itemId: '$1', animationType: 'none' },
    ] });
    expect([isError, ran.length > 0]).toEqual([false, true]);
  });
  it('on a single new item is said beside the item, which is made', () => {
    const made = (itemType: string, animationType: string) => /warning: (".*?[^\\]") \}\)/.exec(g.generateCreateItem!.call(codeGenerator, { itemType, position: at, properties: { content: 'a' }, animationType }))?.[1] ?? '';
    expect(made('circle', 'slide')).toContain('is no loop, so nothing would move. Loops: bounce, ');
    expect(made('circle', 'handwriting')).toContain('is no loop');
    for (const [kind, loop] of [['circle', 'pulse'], ['circle', 'none'], ['circle', 'keyframe'], ['text', 'handwriting']] as const) expect(made(kind, loop)).not.toContain('is no loop');
  });
  it('and beside each item a batch_modify gives one to', async () => {
    const app = { modifyItem: () => true, getItemById: () => ({ data: {} }), historyManager: { saveState: () => undefined } };
    const r = await run(g.generateBatchModify!.call(codeGenerator, { modifications: [{ itemId: 'a', params: { animationType: 'slide' } }, { itemId: 'b', params: { animationType: 'pulse' } }] }), app);
    expect([r.count, r.ignoredProperties.map((x: Any) => x.itemId)]).toEqual([2, ['a']]);
    expect(r.ignoredProperties[0].warning).toContain('"slide" is no loop');
  });
  it('no text offers one', async () => {
    const { text } = await call('modify_item', { itemId: 'a', properties: { animationType: 'pulse' } });
    const named = /loop animations \(([^)]*)\)/.exec(text)![1]!.split(', ');
    expect(named.filter((l) => !(ANIMATION_TYPES as readonly string[]).includes(l))).toEqual([]);
  });
});

describe('the colours of captions', () => {
  const paper = { Color: class { constructor(public css: string) {} toCSS() { return this.css; } } };
  /** Captions as the studio draws them: a group whose words and ground are made anew for a time, and nothing outside the first line. */
  const studio = (ground: 'paper-strip' | 'video-scrim' | 'workspace-subtitle' | 'none' | 'offset-badge', from = 0) => {
    const spec: Any = { palette: { text: '#fef08a', highlightBg: '#f43f5e', highlightText: '#ffffff', accentCycle: ['#fef08a'] }, segments: [{ start: from, end: from + 2 }] };
    const group: Any = { name: 'Captions', children: [], data: { id: 'cap', kind: 'captionTrack', captionTrackSpec: spec } };
    const draw = (t: number) => {
      const taken = ground === 'none' || ground === 'offset-badge';
      group.children = t < from || t > from + 2 ? [] : [
        ...(ground === 'none' ? [] : [{ data: { isCaptionBg: true, bgType: ground }, children: [{ data: {}, fillColor: { toCSS: () => (taken ? spec.palette.highlightBg : '#fef9c3') } }] }]),
        { data: { isCaptionWord: true }, fillColor: { toCSS: () => (taken ? spec.palette.text : '#0f172a') } }];
    };
    const patches: Any[] = [];
    const set = (o: Any) => { patches.push(o); Object.assign(spec, o); draw(0); return spec; };
    const app: Any = {
      playbackTime: 0, itemRegistry: { getAll: () => [{ item: group }] }, _onFrameCallbacks: new Map([['pp-caption-cap', { originalFn: (e: Any) => draw(e.sceneTime) }]]),
      captions: { fromScript: async (_: string, o: Any) => { set({ palette: o.palette, stylePreset: o.stylePreset }); return { group, id: 'cap', spec }; }, update: async (_: Any, o: Any) => set(o) },
    };
    return { app, group, patches, spec };
  };
  const cap = (input: Any) => g.generateCaptions!.call(codeGenerator, CaptionsInputSchema.parse(input));
  const make = async (app: Any, more: Any = {}) => run(cap({ action: 'from_script', script: 'Hello', palette: 'midnight-glass', ...more }), app, { paper });

  it('asked for where the studio keeps its own are said, with what draws them', async () => {
    expect((await make(studio('paper-strip').app, { palette: { text: '#22c55e' } })).warning).toMatch(/editorial-paper .*offset-badge/);
    expect((await make(studio('video-scrim').app, { palette: { text: '#22c55e' } })).warning).toMatch(/over a video .*offset-badge/);
    expect((await make(studio('workspace-subtitle').app, { palette: { text: '#22c55e' } })).warning).toMatch(/beside a speaker .*full-bleed/);
    const later = studio('paper-strip', 3);
    expect((await run(cap({ action: 'update_style', itemId: 'cap', palette: { text: '#22c55e' } }), later.app, { paper })).warning).toContain('editorial-paper');
    // Drawn for a look at the first line, and put back to the second the page is at.
    expect(later.group.children).toEqual([]);
  });
  it('that are drawn are not spoken of, nor any when none was asked for', async () => {
    expect((await make(studio('none').app, { palette: { text: '#22c55e' } })).warning).toBeUndefined();
    expect((await make(studio('offset-badge').app, { palette: { text: '#22c55e' } })).warning).toBeUndefined();
    expect((await make(studio('paper-strip').app, { palette: undefined })).warning).toBeUndefined();
  });
  it('of one\'s own go to the words the studio picks out as well, and keep what the track has beside them', async () => {
    const { app, patches, spec } = studio('none');
    await make(app, { palette: { text: '#15803d' } });
    expect(spec.palette).toEqual({ text: '#15803d', accentCycle: ['#15803d'] });
    await run(cap({ action: 'update_style', itemId: 'cap', palette: { highlightBg: '#111827' } }), app, { paper });
    expect(patches.find((p) => p.palette && p.palette.highlightBg === '#111827').palette).toEqual({ text: '#15803d', accentCycle: ['#15803d'], highlightBg: '#111827' });
  });
  it('are colours, on captions, on a speaker\'s frame and on a prop', () => {
    const why = (schema: Any, input: Any) => { const r = schema.safeParse(input); return r.success ? '' : JSON.stringify(r.error.issues); };
    expect(why(CaptionsInputSchema, { action: 'from_script', palette: { text: 'nocolour' } })).toContain('nocolour');
    expect(why(CaptionsInputSchema, { action: 'from_script', palette: { accentCycle: ['#fff', 'blurple'] } })).toContain('blurple');
    expect(why(CaptionsInputSchema, { action: 'from_script', palette: { text: 'tomato', shadow: 'rgba(0,0,0,.4)', accentCycle: ['#fff'] } })).toBe('');
    expect(why(CaptionsInputSchema, { action: 'from_script', palette: 'nonsense' })).toContain('palette is one of');
    expect(why(SpeakerStageInputSchema, { action: 'create', ringColor: 'nocolour' })).toContain('nocolour');
    expect(why(ExplainerPropInputSchema, { action: 'create', accentColor: 'nocolour' })).toContain('nocolour');
    expect(why(AutoDirectCaptionsInputSchema, { accentColor: 'nocolour' })).toContain('nocolour');
  });
});

describe('the one who speaks', () => {
  /** A page with a photo, a shape, a photo in a mask, a clip in one, and a group with a photo among other things. */
  const page = () => {
    const asked: Any[] = [], photo = { className: 'Raster', data: {} }, clip = { className: 'Raster', data: { videoLayerId: 'v1' } };
    const items: Any = {
      photo, box: { className: 'Path', data: {} },
      round: { className: 'Group', clipped: true, children: [{ clipMask: true }, photo], data: { masked: true, maskType: 'circle' } },
      roundclip: { className: 'Group', clipped: true, children: [{ clipMask: true }, clip], data: { masked: true } },
      card: { className: 'Group', children: [photo, {}], getItems: () => [photo], data: {} },
    };
    const does = (what: string) => async (...a: Any[]) => { asked.push([what, ...a]); return { id: 'st', state: { mode: a.at(-1).mode }, spec: { speakerItemId: 'photo', cues: [1, 2] } }; };
    const app: Any = { asked, itemRegistry: registry(...Object.keys(items).map((id) => ({ id }))), getItemById: (id: string) => items[id] ?? null,
      removeMask: (it: Any) => { asked.push(['unmask', Object.keys(items).find((k) => items[k] === it)]); return photo; },
      speakerStage: { create: does('create'), update: does('update'), addCue: does('addCue') } };
    return app;
  };
  const stage = (app: Any, input: Any) => run(g.generateSpeakerStage!.call(codeGenerator, input), app);

  for (const [action, more] of [['create', {}], ['update', { itemId: 'st' }], ['add_cue', { itemId: 'st', start: 1 }]] as const) it(`is refused by name on ${action} when it cannot be shown, and the stage is left as it is`, async () => {
    const app = page();
    for (const [speakerItemId, why] of [['nobody', 'is not on the canvas'], ['box', 'a picture or a video'], ['card', 'a picture or a video'], ['roundclip', 'without the mask']]) {
      expect(await stage(app, { action, ...more, speakerItemId })).toMatchObject({ success: false, error: expect.stringContaining(why!) });
    }
    expect(app.asked).toEqual([]);
  });
  it('in a round photo comes without the mask, and the frame is round unless another shape is asked for', async () => {
    const app = page(), r = await stage(app, { action: 'create', speakerItemId: 'round' });
    expect(app.asked).toEqual([['unmask', 'round'], ['create', expect.objectContaining({ speakerItemId: 'round', maskShape: 'circle' })]]);
    expect(r.note).toContain('mask');
    await stage(app, { action: 'create', speakerItemId: 'round', maskShape: 'arch' });
    expect(app.asked.at(-1)![1].maskShape).toBe('arch');
    await stage(app, { action: 'create', speakerItemId: 'round', look: 'cinema-noir' });
    expect(app.asked.at(-1)![1].maskShape).toBeUndefined();
  });
  it('stays the same in a cue, which says so', async () => {
    const app = page(), r = await stage(app, { action: 'add_cue', itemId: 'st', start: 1, mode: 'pip-top-left', look: 'cinema-noir', speakerItemId: 'photo' });
    expect(r).toMatchObject({ success: true, cueCount: 2 });
    expect(r.warning).toMatch(/look.*mode, maskShape/);
    expect(r.warning).not.toContain('speakerItemId');
    app.getItemById = () => ({ className: 'Raster', data: {} });
    expect((await stage(app, { action: 'add_cue', itemId: 'st', start: 1, speakerItemId: 'box' })).warning).toContain('speakerItemId');
  });
  it('and what is said beside it are made on the layer of the page, whatever was done before', async () => {
    const layer = (on: string[]) => ({ textItemGroup: { layer: { activate: () => on.push('page') } }, historyManager: { saveState() {} }, itemRegistry: { getAll: () => [] } });
    const made = (on: string[]) => async () => { on.push('made'); return { id: 'x', ok: true }; };
    for (const [name, input, door] of [
      ['generateSpeakerStage', { action: 'create' }, (on: string[]) => ({ speakerStage: { create: made(on) } })],
      ['generateCaptions', { action: 'from_script', script: 'a' }, (on: string[]) => ({ captions: { fromScript: made(on) } })],
      ['generateExplainerProp', { action: 'create', type: 'note-card' }, (on: string[]) => ({ explainerProps: { create: made(on) } })],
      ['generateAutoDirectCaptions', {}, (on: string[]) => ({ explainerDirector: { autoDirectScene: made(on) } })],
    ] as const) {
      const on: string[] = [];
      await run(g[name]!.call(codeGenerator, input), { ...layer(on), ...door(on) });
      expect([name, on]).toEqual([name, ['page', 'made']]);
    }
  });
});

describe('names on a page with components', () => {
  /** A card with its label, and a copy of the two whose parts are called the same. */
  const page = () => {
    const copy: Any = { name: 'pro', data: { id: 'item_3', registryId: 'item_3', componentId: 'cmp_1' }, children: [] };
    const reg = registry({ id: 'item_1', name: 'card', parent: {} }, { id: 'item_2', name: 'label', parent: {} }, { id: 'item_4', name: 'card', parent: copy, data: { componentKey: 'ck_1' } }, { id: 'item_5', name: 'label', parent: copy, data: { componentKey: 'ck_2' } });
    copy.children = [reg.get('item_4')!.item, reg.get('item_5')!.item];
    const rows = [...reg.getAll(), { itemId: 'item_3', id: 'item_3', item: copy }], asked: Any[] = [];
    const does = (what: string, answer: Any = { ok: true }) => (...a: Any[]) => { asked.push([what, ...a]); return answer; };
    const app: Any = {
      asked, itemRegistry: { getAll: () => rows, get: (id: string) => rows.find((e) => e.id === id) ?? null, getItem: (id: string) => rows.find((e) => e.id === id)?.item ?? null }, getItemById: (id: string) => (rows.find((e) => e.id === id) ?? rows.find((e) => e.item.name === id))?.item ?? null,
      getItemsByName: (n: string) => rows.filter((e) => e.item.name === n).map((e) => e.item), modifyItem: does('modify', true), historyManager: { saveState() {} },
      staggerItems: does('stagger', { ok: true, applied: 2 }), recordFlipState: (ids: string[]) => { asked.push(['flip', ids]); return { snapshots: ids.map((id) => ({ id })) }; },
      addRelation: does('relate', true), _isKnownRelationEndpoint: (id: string) => /^item_/.test(id),
      listComponents: () => [{ id: 'cmp_1', name: 'Price' }, { id: 'cmp_2', name: 'Badge' }, { id: 'cmp_3', name: 'Badge' }],
      instantiateComponent: (...a: Any[]) => { asked.push(['copy', ...a]); return a[0] === 'cmp_1' ? { ok: true, id: 'item_9', item: { data: {}, children: [] } } : { ok: false, error: `no component "${a[0]}"` }; },
      syncComponent: does('sync', { ok: true, instances: 1 }), setComponentOverride: does('override'), setComponentProps: does('props'), updateComponentFromInstance: does('promote'), detachComponentInstance: does('detach'),
    };
    return app;
  };
  const component = async (app: Any, input: Any) => run(g.generateComponent!.call(codeGenerator, input), app);

  it('a name stands for the item it was given to, not for the part of a copy that has it too', async () => {
    const app = page();
    expect((await run(g.generateStagger!.call(codeGenerator, { action: 'apply', itemIds: ['card', 'label'], step: 0.2 }), app)).success).toBe(true);
    await run(g.generateFlip!.call(codeGenerator, { action: 'record', itemIds: ['card'] }), app);
    expect(app.asked).toEqual([['stagger', ['item_1', 'item_2'], expect.anything()], ['flip', ['item_1']]]);
    expect((await run(codeGenerator.generateAddRelation({ sourceId: 'label', targetId: 'card', relationType: 'follows' } as never), app)).success).toBe(true);
    expect(app.asked.at(-1)!.slice(0, 3)).toEqual(['relate', 'item_2', 'item_1']);
    const r = await run(g.generateAgentBatchExecute!.call(codeGenerator, { operations: [{ type: 'modify', itemId: 'card', properties: { opacity: 0.5 } }] }), app);
    expect([r.success, app.asked.at(-1)![1]]).toEqual([true, 'item_1']);
    // Two that were both given it are still two.
    app.itemRegistry.getAll().push({ itemId: 'item_7', id: 'item_7', item: { name: 'card', parent: {}, data: { id: 'item_7' } } });
    expect((await run(g.generateFlip!.call(codeGenerator, { action: 'record', itemIds: ['card'] }), app)).error).toContain('is the name of 3 items');
  });
  it('a component is placed and rebuilt by the name it was defined with, and one nobody defined is refused with the ones there are', async () => {
    const app = page();
    expect((await component(app, { action: 'instantiate', componentId: 'Price' })).success).toBe(true);
    expect((await component(app, { action: 'sync', componentId: 'Price' })).success).toBe(true);
    expect(app.asked.map((a: Any) => a.slice(0, 2))).toEqual([['copy', 'cmp_1'], ['sync', 'cmp_1']]);
    expect((await component(app, { action: 'instantiate', componentId: 'Prize' })).error).toMatch(/no component is called "Prize".*Price \(cmp_1\)/);
    expect((await component(app, { action: 'sync', componentId: 'Badge' })).error).toMatch(/"Badge" is the name of 2 components.*cmp_2, cmp_3/);
  });
  it('a copy is reached by its name, given when it is placed, and its parts by theirs', async () => {
    const app = page();
    const placed: Any = { data: {}, children: [] };
    app.instantiateComponent = () => ({ ok: true, id: 'item_9', item: placed });
    await component(app, { action: 'instantiate', componentId: 'cmp_1', name: 'gold' });
    expect([placed.name, placed.data.name]).toEqual(['gold', 'gold']);
    // A name the caller gave a copy is given, also when something else has it: then it is the name of two.
    app.itemRegistry.getAll().push({ itemId: 'item_9', id: 'item_9', item: placed });
    placed.data = { ...placed.data, id: 'item_9', componentId: 'cmp_1' };
    Object.assign(placed, { name: 'card' });
    placed.data.name = 'card';
    expect((await run(g.generateFlip!.call(codeGenerator, { action: 'record', itemIds: ['card'] }), app)).error).toContain('is the name of 3 items');
    app.itemRegistry.getAll().pop();
    for (const input of [{ action: 'set_override', componentKey: 'label', prop: 'content', value: 'Pro' }, { action: 'set_props', props: { a: 1 } }, { action: 'update_from_instance' }, { action: 'detach' }]) expect((await component(app, { ...input, instanceId: 'pro' })).success).toBe(true);
    expect(app.asked.map((a: Any) => a.slice(0, 2))).toEqual([['override', 'item_3'], ['props', 'item_3'], ['promote', 'item_3'], ['detach', 'item_3']]);
    expect(app.asked[0].slice(2)).toEqual(['ck_2', 'content', 'Pro']);
    // The studio builds every copy anew: under the name of the one that was made the master, and with its parts renamed.
    const fresh: Any = { name: 'team', data: { id: 'item_3', componentId: 'cmp_1' }, children: ['card', 'label'].map((n, i) => ({ name: `${n} 1`, data: { componentKey: `ck_${i + 1}` } })) };
    app.syncComponent = () => { app.itemRegistry.get('item_3').item = fresh; return { ok: true, instances: 1 }; };
    await component(app, { action: 'sync', componentId: 'Price' });
    expect([fresh.name, fresh.data.name, ...fresh.children.map((c: Any) => c.name)]).toEqual(['pro', 'pro', 'card', 'label']);
    expect((await component(app, { action: 'set_override', instanceId: 'pro', componentKey: 'ck_9', prop: 'content', value: 'x' })).error).toMatch(/no part "ck_9".*ck_1 \(card\), ck_2 \(label\)/);
    expect((await component(app, { action: 'detach', instanceId: 'prox' })).error).toContain('no item is called "prox"');
  });
});

describe('a template with values', () => {
  const page = () => {
    const loaded: Any[] = [], templates = [{ id: 'stat-band', params: [{ key: 'tiles', type: 'number', min: 1, max: 8, integer: true, default: 4 }] }, { id: 'neon-summer' }, { id: 'pool-party' }];
    const sceneManager = { sceneChain: [1, 2, 3], chainIndex: 1 }, title = { content: 'Old page', bounds: { left: 0, width: 1 }, position: { x: 1 } };
    return { loaded, sceneManager, _initialized: new Set(['sceneManager']), itemRegistry: { getAll: () => [{ itemId: 'item_1', item: title }] },
      templateManager: { getAllTemplates: () => templates, _ensureTemplateData: async () => undefined },
      getTemplateParams: async (id: string) => ({ ok: true, params: templates.find((t) => t.id === id)?.params ?? [] }),
      applyTemplateWithParams: async (id: string, v: Any) => { loaded.push([id, v, sceneManager.sceneChain.length]); return undefined; } } as Any;
  };
  const params = (app: Any, input: Any) => run(g.generateTemplateParams!.call(codeGenerator, input), app);
  it('that nobody has is refused with the ones there are, and nothing of the old page is called its words', async () => {
    const app = page();
    for (const action of ['apply', 'get']) {
      const r = await params(app, { action, templateId: 'stat-bnad', params: { tiles: 2 } });
      expect(r).toMatchObject({ success: false, error: expect.stringMatching(/no template "stat-bnad"\. Nearest: stat-band.*take values: stat-band/) });
      expect(r.texts).toBeUndefined();
    }
    expect(app.loaded).toEqual([]);
    expect((await run(g.generateApplyTemplate!.call(codeGenerator, { templateId: 'nope' }), app)).error).toMatch(/no template "nope"\. Nearest: .*listOnly/);
  });
  it('is loaded without the scenes that were there, and says which number was rounded', async () => {
    const app = page(), r = await params(app, { action: 'apply', templateId: 'stat-band', params: { tiles: 2.5 } });
    expect(app.loaded).toEqual([['stat-band', { tiles: 2.5 }, 0]]);
    expect(r.warning).toContain('tiles 2.5 is not a whole number: 3 was used');
    expect((await params(app, { action: 'apply', templateId: 'stat-band', params: { tiles: '3' } })).warning).toBeUndefined();
  });
});

describe('cuts on music that begins after a silence', () => {
  /** A drum on every beat and a hat between them, from `lead` on, as a detector hears them: never the hit in its first moment. */
  const loop = (bpm: number, lead: number, secs = 16) => {
    const p = 60 / bpm, out: number[] = [];
    for (let i = 0; lead + i * p < secs; i++) { const j = ((i * 7) % 5 - 2) * 0.002; out.push(lead + i * p + j, lead + (i + 0.5) * p + j); }
    return out.filter((t) => t > 0.02 && t < secs);
  };
  it('fall on the drum, not on the hats before it', () => {
    for (const [bpm, lead] of [[100, 0.35], [100, 0.12], [100, 0.5], [93, 0.4], [120, 0.18], [120, 0.33]] as const) {
      const g = beatGrid(loop(bpm, lead), bpm, 16);
      expect([bpm, lead, Math.abs(g.phase - lead) < 0.012]).toEqual([bpm, lead, true]);
      expect(cutPoints(g.beats, 'bar')[0]).toBeCloseTo(lead, 1);
    }
  });
  it('and a loop that starts with its drum, or with a silence of whole beats, keeps its beat', () => {
    for (const bpm of [80, 93, 100, 120]) {
      expect(Math.abs(beatGrid(loop(bpm, 0), bpm, 16).phase)).toBeLessThan(0.012);
      expect(Math.abs(beatGrid(loop(bpm, 60 / bpm), bpm, 16).phase)).toBeLessThan(0.012);
    }
  });
  it('a hat that swings, on the last third of the beat, does not pull the beat to where nothing is played', () => {
    for (const lead of [0, 0.35, 1]) {
      const p = 60 / 110, onsets = Array.from({ length: 48 }, (_, i) => lead + (Math.floor(i / 2) + (i % 2 ? 2 / 3 : 0)) * p + ((i * 7) % 5 - 2) * 0.002).filter((t) => t > 0.02);
      const { phase } = beatGrid(onsets, 110, 14), d = Math.abs(phase - (lead % p));
      expect([lead, Math.min(d, p - d) < 0.012]).toEqual([lead, true]);
    }
  });
  it('where the hats are as many as the drums the reply says where the beat could be too', async () => {
    const heard = (onsets: number[]) => call('beat_cuts', { source: 'song', every: 'bar' }, { success: true, ok: true, onsets, bpm: 100, confidence: 0.7, duration: 16 });
    const { body } = await heard(loop(100, 0.35));
    expect(body.cuts[0]).toBeCloseTo(0.35, 1);
    const [, from, next] = /miss the drum by half a beat, pass beats: \[([\d.]+), ([\d.]+), …\], one every 0\.6 s; if the beat is twice as fast, bpm: 200\.$/.exec(body.grid.note)!;
    expect([Number(from), Number(next)]).toEqual([expect.closeTo(0.05, 2), expect.closeTo(0.65, 2)]);
    expect((await heard(loop(100, 0.35).filter((_, i) => i % 2 === 0))).body.grid.note ?? '').not.toContain('half a beat');
  });
});

describe('how a new item comes in when a layout changes', () => {
  const refused = async (args: Any) => { const { body } = await call('flip', { action: 'apply', ...args }, { success: true }); return JSON.stringify(body); };
  it('is one of the three the studio has, and a word that is none is refused with them', async () => {
    for (const enter of ['nonsense', 'fadeInUp', 'pop']) expect(await refused({ enter })).toMatch(/enter.*fade.*none.*scale/);
    expect(await refused({ easing: 'wobbly' })).toMatch(/easing.*easeOutBack/);
    for (const enter of ['fade', 'scale', 'none'] as const) expect(g.generateFlip!.call(codeGenerator, { action: 'apply', enter, easing: 'easeOutBack' })).toContain(`"enter":"${enter}"`);
  });
  it('and what the studio has besides is not recommended to a tool that does not take it', async () => {
    const caps = [{ key: 'fadeInUp', kind: 'entrance', label: 'fadeInUp' }, { key: 'pulse', kind: 'animation', label: 'pulse' }];
    const ask = (input: Any) => run(g.generateQueryCapabilities!.call(codeGenerator, input), { getCapabilities: async () => ({ capabilities: caps, coverage: {} }) });
    expect(await ask({ action: 'find', key: 'fadeInUp' })).toMatchObject({ use: null, note: expect.stringContaining('no tool') });
    const list = await ask({ action: 'list', kind: 'entrance' });
    expect(list).toMatchObject({ count: 0, notOffered: 1, use: [] });
    expect(list.note).toBeUndefined();
    expect((await ask({ action: 'list', kind: 'nope' })).note).toContain('no such kind');
  });
});

describe('a printable sheet with words of one\'s own', () => {
  /** What the studio is given for a sheet, through the tool, a batch and a background. */
  const given = async (generatorName: string, params: Any) => {
    const seen: Any[] = [], app = { itemRegistry: registry(), executeGenerator: async (_n: string, p: Any) => { seen.push(p); }, historyManager: { saveState() {} } };
    await run(g.generateExecuteGenerator!.call(codeGenerator, { generatorName, params }), app);
    await run(g.generateAgentBatchExecute!.call(codeGenerator, { operations: [{ type: 'execute_generator', generatorName, generatorParams: params }] }), app);
    await run(g.generateBackground!.call(codeGenerator, { action: 'set', generator: generatorName, generatorParams: params }), app);
    expect(seen).toHaveLength(3);
    expect([seen[1], seen[2]]).toEqual([seen[0], seen[0]]);
    return seen[0];
  };
  it('is not named after a list of the studio', async () => {
    for (const p of [{ customWords: 'rocket, comet' }, { customWords: ['rocket'], theme: 'custom' }]) expect((await given('drawWordSearch', p)).title).toBe('Word Search');
    expect((await given('drawWordSearch', { customWords: 'rocket', title: 'Up in space' })).title).toBe('Up in space');
    for (const p of [{ customWords: 'rocket', theme: 'space' }, { theme: 'fruits' }, { theme: 'custom', customWords: ' ' }, {}]) expect(await given('drawWordSearch', p)).not.toHaveProperty('title');
  });
  it('has those words to trace, unless another kind of sheet was asked for', async () => {
    expect((await given('drawTracingSheet', { customText: 'Anna, Ben' })).mode).toBe('custom');
    expect((await given('drawTracingSheet', { customText: 'Anna', mode: 'numbers' })).mode).toBe('numbers');
    expect(await given('drawTracingSheet', {})).not.toHaveProperty('mode');
  });
});

describe('a question about the vocabulary', () => {
  const ask = async (args: Any) => { const r = await handleToolCall('pinepaper_query_ontology', args, { executionMode: 'code' }); const text = (r.content![0] as Any).text; return r.isError ? { refused: text } : JSON.parse(text); };
  it('says that a list has no categories, and filters one that has', async () => {
    const all = await ask({ query: 'list_effects' });
    expect(Array.isArray(all)).toBe(true);
    expect(await ask({ query: 'list_effects', category: 'nope' })).toEqual({ effects: all, note: expect.stringMatching(/effects have no categories, so "nope" was not used/) });
    expect(await ask({ query: 'list_patterns', category: 'nope' })).toMatchObject({ orbitalComposition: expect.anything(), note: expect.stringMatching(/patterns have no categories/) });
    expect(await ask({ query: 'list_patterns' })).not.toHaveProperty('note');
    const easing = await ask({ query: 'list_math_functions', category: 'easing' });
    expect([Object.keys(easing).includes('easeIn'), Object.keys(easing).includes('lerp')]).toEqual([true, false]);
    expect((await ask({ query: 'list_math_functions', category: 'nope' })).refused).toMatch(/Nothing in category .*nope.*easing/);
  });
  it('takes a type and a relation by either of their names', async () => {
    for (const itemType of ['pp:Circle', 'pp:circle', 'circle', 'Circle']) expect(await ask({ query: 'node_type', itemType })).toEqual({ ppType: 'pp:Circle' });
    expect(await ask({ query: 'node_type', itemType: 'pp:CanvasShape' })).toEqual({ ppType: 'pp:CanvasShape' });
    for (const query of ['type_hierarchy', 'type_properties', 'animatable_properties']) {
      const by = await ask({ query, ppType: 'pp:Circle' });
      expect(by.length).toBeGreaterThan(0);
      expect(await ask({ query, ppType: 'circle' })).toEqual(by);
    }
    expect(await ask({ query: 'is_subtype', typeA: 'circle', typeB: 'pp:CanvasShape' })).toEqual({ isSubtype: true });
    for (const relationName of ['orbits', 'pp:orbits']) {
      expect(await ask({ query: 'edge_type', relationName })).toEqual({ ppEdge: 'pp:orbits' });
      expect(await ask({ query: 'edge_info', relationName })).toHaveProperty('category');
    }
  });
  it('about one nobody has is refused with the nearest, not answered with nothing', async () => {
    for (const args of [{ query: 'node_type', itemType: 'pp:Circel' }, { query: 'type_hierarchy', ppType: 'pp:Circel' }, { query: 'type_children', ppType: 'circel' }, { query: 'type_properties', ppType: 'circel' }, { query: 'animatable_properties', ppType: 'circel' }, { query: 'is_subtype', typeA: 'pp:Circle', typeB: 'circel' }]) expect((await ask(args)).refused).toMatch(/There is no item type .*nearest is .*circle.*pp:Circle/);
    for (const query of ['edge_type', 'edge_info']) expect((await ask({ query, relationName: 'orbit' })).refused).toMatch(/There is no relation .*orbit.*nearest is .*orbits/);
  });
});

describe('without a place', () => {
  routeSafeFetchThroughGlobalFetch();
  it('an asset and what is in a scene stand in the middle of the page, and with one where it says', async () => {
    const was = globalThis.fetch;
    globalThis.fetch = (async () => new Response('<svg xmlns="http://www.w3.org/2000/svg" width="9" height="9"><rect width="9" height="9"/></svg>', { headers: { 'content-type': 'image/svg+xml' } })) as unknown as typeof fetch;
    try {
      const placed = async (more: Any) => /position = new paper\.Point\((.*)\);/.exec((await call('import_asset', { url: 'https://example.com/logo.svg', ...more })).ran.find((c) => c.includes('new paper.Point('))!)![1];
      expect(await placed({})).toMatch(/app\.canvasSize\.width \/ 2.*app\.canvasSize\.height \/ 2/);
      expect(await placed({ position: { x: 5, y: 6 } })).toBe('5, 6');
    } finally { globalThis.fetch = was; }
    const scene = (position?: Any) => g.generateCreateScene!.call(codeGenerator, { items: [{ name: 'dot', itemType: 'circle', ...(position ? { position } : {}), properties: { radius: 5 } }] });
    expect(scene()).toMatch(/x: \(app\.canvasSize.*app\.canvasSize\.width \/ 2/);
    expect(scene({ x: 5, y: 6 })).not.toContain('app.canvasSize.width / 2');
  });
});
