/** Replies an assistant can read, and sounds that are what they are called. */
import { describe, it, expect } from 'bun:test';
import { codeGenerator } from '../../types/code-generator.js';
import { SCENE_ADVICE_JS, SCENE_MOTION_JS } from '../../types/scene-advice.js';
import { CaptionsInputSchema, SpeakerStageInputSchema } from '../../types/schemas.js';
import { beatGrid, cutPoints, tempoCandidates } from '../../utils/beats.js';
import { handleToolCall } from '../../tools/handlers.js';
import { designOfScene } from '../../ontology/designs.js';
import { TOOL_TAGS } from '../../tools/toolkits.js';
import { PINEPAPER_TOOLS } from '../../tools/definitions.js';
import { withPicturesOut } from '../../tools/reply-pictures.js';
import { PinePaperBrowserController } from '../../browser/puppeteer-controller.js';

const PIXEL = `data:image/png;base64,${Buffer.from('a picture').toString('base64')}`;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Any = any;
/** Page code run against a stand-in for the studio. */
const run = (code: string, app: Any): Any => new Function('app', 'window', `return ${code.split('\n').filter((l) => !l.startsWith('//')).join('\n').trim()}`)(app, {});

describe('a picture goes back as a picture', () => {
  const saved: string[] = [];
  const save = async (url: string, ext: string) => { saved.push(`${ext} ${url.length}`); return { filePath: `/out/x.${ext}`, fileSize: 9 }; };
  const reply = (o: unknown) => ({ content: [{ type: 'text' as const, text: JSON.stringify(o) }] });

  it('is an image part and a file, and its letters leave the text', async () => {
    const out = await withPicturesOut(reply({ success: true, result: { success: true, data: PIXEL, cols: 2 } }), save);
    expect(JSON.parse((out.content![0] as Any).text).result).toEqual({ success: true, cols: 2, filePath: '/out/x.png', bytes: 9 });
    expect(out.content![1]).toEqual({ type: 'image', data: PIXEL.split(',')[1], mimeType: 'image/png' });
    expect(saved).toHaveLength(1);
  });
  it('one too large to show is named by its file', async () => {
    const out = await withPicturesOut(reply({ result: { screenshot: `data:image/png;base64,${'A'.repeat(2_100_000)}` } }), save);
    expect(out.content).toHaveLength(1);
    expect(JSON.parse((out.content![0] as Any).text).result).toMatchObject({ filePath: '/out/x.png', pictureNote: expect.stringContaining('too large') });
  });
  it('is still shown when the file could not be written', async () => {
    const out = await withPicturesOut(reply({ result: { data: PIXEL } }), async () => { throw new Error('disk full'); });
    expect(out.content).toHaveLength(2);
    expect((out.content![0] as Any).text).toContain('disk full');
  });
  it('a picture inside a scene, and any other reply, is left alone', async () => {
    for (const o of [{ result: { scene: { items: [{ source: PIXEL }] } } }, { result: { data: 'data:application/zip;base64,AAAA' } }, { result: { ok: 1 } }]) {
      const r = reply(o);
      expect(await withPicturesOut(r, save)).toBe(r);
    }
  });
});

describe('a drawn item crosses to the reply by name', () => {
  it('and its insides stay in the page', async () => {
    const g = globalThis as Any, had = g.window;
    g.window = {};
    try {
      const c = new PinePaperBrowserController({} as Any) as Any;
      await c.evaluateInStudioPage({ evaluate: async (fn: Any, ...a: unknown[]) => fn(...a) }, '1', { bypassGovernor: true }).catch(() => undefined);
      class PointText { className = 'PointText'; content = 'x = 1'; name = 'r'; data = { registryId: 'item_9' }; bounds = { x: 1, y: 2, width: 3, height: 4 }; _project = { big: 'x'.repeat(9999) }; onFrame = () => 1; isInserted() { return true; } }
      expect(g.window.__ppBridgeSafe({ id: 'r', parts: [new PointText()] })).toEqual({
        id: 'r', parts: [{ className: 'PointText', itemId: 'item_9', name: 'r', content: 'x = 1', bounds: { x: 1, y: 2, width: 3, height: 4 } }],
      });
    } finally { g.window = had; }
  });
});

describe('long answers of the studio are cut to what helps', () => {
  it('always_redraw says the id, the preset and what it shows', async () => {
    const code = codeGenerator.generateEquation({ action: 'always_redraw', id: 'r', preset: 'derivative_callout', fn: 'x^2', trackers: ['x0'] } as Any);
    const r = await run(code, { alwaysRedraw: async () => ({ content: 'x = 1', bounds: { x: 1, y: 2, width: 3, height: 4 }, _project: {} }) });
    expect(r).toEqual({ success: true, action: 'always_redraw', id: 'r', itemId: 'r', preset: 'derivative_callout', content: 'x = 1', bounds: { x: 1, y: 2, width: 3, height: 4 } });
    expect(await run(code, { alwaysRedraw: async () => ({ ok: false, reason: 'no such tracker' }) })).toMatchObject({ success: false, error: 'no such tracker' });
  });
  it('apply_spec names the parts, and says what could not be joined', async () => {
    const app = { applyStorySpec: async () => ({ spec: { nav: 'panels' }, parts: [{ _project: 1 }], partIds: ['a'], partCount: 1, nav: { failedRelations: ['visible_when'] } }) };
    const r = await run(codeGenerator.generateStory({ action: 'apply_spec', spec: { parts: [] } } as Any), app);
    expect(Object.keys(r).sort()).toEqual(['nav', 'partCount', 'partIds', 'spec', 'success', 'warning']);
    expect(r.nav).toBe('panels');
    expect(r.warning).toContain('visible_when');
  });
});

describe('a graph node that is joined to nothing is said', () => {
  const nodes = [{ id: 'in', type: 'SourceInput' }, { id: 'inv', type: 'Invert' }, { id: 'out', type: 'OutputCompositor' }];
  const app = { shaderGraph: { create: () => ({ ok: true, id: 'g' }), validate: () => ({ ok: true, order: ['in', 'inv', 'out'] }) } };
  const check = (edges: unknown[], action = 'validate') => run(codeGenerator.generateShaderGraph({ action, graph: { nodes, edges } } as Any), app);
  it('the output left hanging, and a node beside the line', async () => {
    expect((await check([{ from: 'in', to: 'inv' }])).warning).toContain('in, inv, out');
    const side = await check([{ from: 'in', to: 'out' }], 'create');
    expect(side.warning).toContain('OutputCompositor: inv.');
  });
  it('nothing is said of a joined one', async () => {
    expect((await check([{ from: 'in', to: 'inv' }, { fromNode: 'inv', toNode: 'out' }])).warning).toBeUndefined();
  });
});

describe('advice for an export', () => {
  const scene = (width: number, height: number, items: Any[] = [], more: Any = {}) => run(`(async () => ${SCENE_ADVICE_JS}(await ${SCENE_MOTION_JS}(null)))()`, {
    getCanvasSize: () => ({ width, height }), itemRegistry: { getAll: () => items.map((item) => ({ item })) }, ...more,
  });
  const text = { className: 'PointText', data: {} };
  it('a poster with a tied label is a still', async () => {
    const r = await scene(1080, 1080, [text], {
      relationRegistry: { getStats: () => ({ activeItems: 1, associationsByType: { attached_to: 1 } }) },
      exportEngine: { analyzeComplexity: () => ({ relationAnimations: 0, relationTypes: [] }) },
    });
    expect(r.analysis).toMatchObject({ hasAnimations: false, hasRelations: true, hasText: true });
    expect(r.recommendations.map((x: Any) => x.format)).toEqual(['png', 'svg']);
    expect(r.moments).toEqual([0]);
  });
  it('a phone film is an MP4 first, looked at up to its last change', async () => {
    const r = await scene(1080, 1920, [{ data: { timeOffset: 1, keyframes: [{ time: 0 }, { time: 3 }] } }]);
    expect(r.recommendations[0]).toMatchObject({ platform: 'instagram-story', format: 'mp4' });
    expect(r.recommendations[0].duration).toBe(4);
    expect(r.moments).toEqual([0.4, 1.6, 2.8, 4]);
    // The end of a chain of scenes is its start again.
    const chain = await scene(1920, 1080, [], { _initialized: new Set(['sceneManager']), sceneManager: { sceneChain: [{ duration: 5000 }, { duration: 5000 }] } });
    expect(chain.recommendations[0].duration).toBe(10);
    expect(chain.moments[3]).toBe(9.4);
  });
  it('a letter or A4 page is a PDF, and a page of no platform\'s shape keeps its own', async () => {
    expect((await scene(816, 1056, [text])).recommendations[0]).toMatchObject({ platform: 'print-letter', format: 'pdf' });
    expect((await scene(1123, 794, [text])).recommendations[0]).toMatchObject({ platform: 'print-a4-landscape', format: 'pdf' });
    expect(await scene(1080, 1350, [text])).toMatchObject({ suggestedPlatforms: ['auto'], recommendations: [{ platform: 'auto', format: 'png' }, {}] });
    expect((await scene(1920, 1080, [text])).suggestedPlatforms).not.toContain('instagram');
  });
  it('what a generator draws, a camera and an orbit are motion', async () => {
    expect((await scene(100, 100, [], { _onFrameCallbacks: new Map([['waves', 1]]) })).analysis.hasAnimations).toBe(true);
    const stage = async (cues: Any[]) => (await scene(100, 100, [{ data: { speakerStageSpec: { cues } } }], { _onFrameCallbacks: new Map([['speakerStage:s', 1]]) })).analysis.hasAnimations;
    expect([await stage([{ start: 0 }]), await stage([{ start: 0 }, { start: 3 }])]).toEqual([false, true]);
    expect((await scene(100, 100, [], { relationRegistry: { _cameraAnimation: { params: { keyframes: [{ time: 5 }] } } } })).moments[3]).toBe(5);
    expect((await scene(100, 100, [], { exportEngine: { analyzeComplexity: () => ({ relationAnimations: 1, relationTypes: ['orbits'] }) } })).analysis.animationTypes).toEqual(['orbits']);
  });
});

describe('start_job makes the page that was asked for', () => {
  it('in size and colour', async () => {
    const calls: unknown[] = [];
    let size = { width: 1920, height: 1080 };
    const app = { clearCanvas: () => {}, setCanvasSize: (s: Any) => { size = s; }, getCanvasSize: () => size, setBackgroundColor: (c: string) => calls.push(c) };
    const r = await run(codeGenerator.generateAgentStartJob({ canvasSize: { width: 1080, height: 1350 }, backgroundColor: '#FDE68A' } as Any), app);
    expect(r).toMatchObject({ canvasSize: { width: 1080, height: 1350 }, backgroundColor: '#FDE68A' });
    expect(calls).toEqual(['#FDE68A']);
  });
});

describe('a sound is the one that was asked for, or it is refused by name', () => {
  /** The studio's own answers: an unknown instrument changes nothing, an unknown note has no frequency. */
  const studio = () => {
    const placed: Any[] = [];
    const drums: Any = { kick: { hz: 50, noise: 0 }, hat: { noise: 1 } };
    const known = ['piano', 'bell', 'koto'], alias: Any = { sax: 'clarinet', 'electric-piano': 'epiano' };
    const app: Any = {
      placed,
      listInstruments: () => known.map((name) => ({ name })), listPercussion: () => Object.keys(drums).map((name) => ({ name })), listSfx: () => [{ name: 'zap' }],
      audioGraph: {
        buildSignal: (s: Any) => ({
          ir: { voice: known.includes(s.instrument) ? s.instrument : alias[s.instrument] ?? 'plain' },
          freqs: s.frequencies ?? (s.hz !== undefined ? [s.hz] : /^[A-G][#b]?\d?$/.test(s.note ?? s.root ?? 'A4') ? [440] : []),
        }),
        percussionSpec: (n: string) => drums[n] ?? null, sfxSpec: (n: string) => (n === 'zap' ? { hz: 900 } : null),
        resolveChordKind: (c: string) => (['major', 'maj7'].includes(c) ? c : null), listChords: () => [{ name: 'major' }, { name: 'maj7' }],
      },
      createSound: (spec: Any, visual: Any) => { const item = { data: { id: `s${placed.length}`, isSoundChip: true, soundSpec: spec } as Any }; placed.push({ spec, visual, item }); return item; },
      setSoundPlacement: (id: string) => placed.some((p) => p.item.data.id === id),
      getItemById: (id: string) => placed.find((p) => p.item.data.id === id)?.item ?? null,
      playPercussion: () => ({}), playTone: () => ({}),
    };
    return app;
  };
  const sound = (input: Any, app = studio()) => run(codeGenerator.generateSound(input), app);
  const create = (spec: Any, visual?: Any, app?: Any) => sound({ action: 'create', spec, visual }, app);

  it('an instrument, note, chord or waveform that is not there', () => {
    expect(create({ instrument: 'theremin', note: 'A4' }).error).toContain('"theremin"');
    expect(create({ instrument: 'pian', note: 'A4' }).error).toContain('near it: piano');
    expect(create({ instrument: 'piano', note: 'H9' }).error).toContain('"H9" is not a note');
    expect(create({ root: 'C4', chord: 'mystic' }).error).toContain('major, maj7');
    expect(create({ waveform: 'whistle', note: 'C4' }).error).toContain('no waveform "whistle"');
    expect(create({ hz: 30000 }).error).toContain('nobody can hear it');
  });
  it('a pitch under a name the studio does not read is refused; any other unread key is named', () => {
    expect(create({ instrument: 'piano', freq: 523 }).error).toContain('not read: freq');
    expect(create({ instrument: 'piano', note: 'C4', velocity: 3 })).toMatchObject({ success: true, warning: 'not read: velocity.' });
    expect(create({ instrument: 'kick', note: 'C4' }).warning).toContain('keeps its own pitch');
  });
  it('every name the studio answers to passes without a word', () => {
    for (const spec of [
      { instrument: 'piano', note: 'C4' }, { instrument: 'sax', note: 'Bb3' }, { instrument: 'electric-piano', note: 'C4' }, { instrument: 'koto', note: 'A4' },
      { instrument: 'kick' }, { instrument: 'hat' }, { instrument: 'zap' }, { hz: 440 }, { chord: 'maj7', root: 'C4' }, { frequencies: [220, 330], waveform: 'triangle' },
      { instrument: 'my own', partials: [{ h: 1, amp: 1 }], note: 'A4', envelope: { attack: 0.1 } }, {},
    ]) expect(create(spec)).toMatchObject({ success: true });
    expect(create({ instrument: 'sax', note: 'Bb3' }).warning).toBeUndefined();
  });
  it('a bed keeps its good cues, names the others, and holds a note as long as its cue', () => {
    const app = studio();
    const r = sound({ action: 'sequence', cues: [{ t: 0, preset: 'theremin', note: 'A4' }, { t: 1, preset: 'piano', note: 'C4', duration: 2 }] }, app);
    expect(r).toMatchObject({ success: false, placed: 1, failed: [{ index: 0 }] });
    expect(r.error).toContain('cue 0: there is no instrument "theremin"');
    expect(app.placed[0].spec.duration).toBe(2);
    // A short cue cuts the sound: squeezed into it, one that swells would be silent.
    sound({ action: 'sequence', cues: [{ t: 0, preset: 'piano', note: 'C4', duration: 0.25 }] }, app);
    expect(app.placed[1].spec.duration).toBeUndefined();
  });
  it('a drum that is not there is not blamed on the computer', () => {
    expect(sound({ action: 'play_percussion', name: 'gong9' }).error).toContain('no drum "gong9"');
    expect(sound({ action: 'play_tone', note: 'H9' }).success).toBe(false);
  });
  it('its wave is in the picture when that is asked for, and else the reply says where it shows', () => {
    const app = studio();
    expect(create({ note: 'A4' }, { width: 500, inPicture: true }, app).waveNote).toBeUndefined();
    expect(app.placed[0].item.data.isSoundChip).toBeUndefined();
    expect(create({ note: 'A4' }, { width: 500 }, app).waveNote).toContain('inPicture');
    expect(app.placed[1].item.data.isSoundChip).toBe(true);
    expect(create({ note: 'A4' }, { startTime: 1 }, app).waveNote).toBeUndefined();
  });
  it('moving a sound that is not there is a failure, and a longer place makes a longer sound', () => {
    const app = studio();
    create({ note: 'A4' }, undefined, app);
    expect(sound({ action: 'set_placement', itemId: 'nobody', placement: { startTime: 1 } }, app)).toMatchObject({ success: false });
    expect(sound({ action: 'set_placement', itemId: 's0', placement: { duration: 3 } }, app)).toMatchObject({ success: true, placed: true });
    expect(app.placed[0].spec.duration).toBe(3);
  });
});

describe('captions and the speaker stage take only names the studio has', () => {
  it('a palette by its name or as colours, and no other', () => {
    for (const palette of ['midnight-glass', { text: '#fff' }]) expect(CaptionsInputSchema.safeParse({ action: 'create', palette }).success).toBe(true);
    const no = CaptionsInputSchema.safeParse({ action: 'create', palette: 'noir' });
    expect(no.error!.issues[0].message).toContain('studio-clean');
    expect(CaptionsInputSchema.safeParse({ action: 'create', palette: { textColour: 'red' } }).success).toBe(false);
  });
  it('a place of the speaker, with the older names it can be found under', () => {
    const mode = (m: string) => SpeakerStageInputSchema.safeParse({ action: 'update', mode: m }).data?.mode;
    expect([mode('split-left'), mode('corner-pip-tr'), mode('corner-pip-tl'), mode('split-vertical')]).toEqual(['workspace-left', 'pip-top-right', 'pip-top-left', 'split-vertical']);
    expect(mode('hero-card')).toBeUndefined();
    for (const bad of [{ backdrop: 'marble' }, { maskShape: 'cloud' }, { frameStyle: 'gold' }, { look: 'noir' }, { pipScale: 0.5 }]) expect(SpeakerStageInputSchema.safeParse({ action: 'create', ...bad }).success).toBe(false);
  });
  it('a shape cannot be the speaker', async () => {
    const app = { speakerStage: { create: () => ({ id: 's', state: {} }) }, getItemById: (id: string) => ({ className: id === 'pic' ? 'Raster' : 'Path', data: {} }), itemRegistry: { getAll: () => [] } };
    const make = (speakerItemId: string) => run(codeGenerator.generateSpeakerStage({ action: 'create', speakerItemId } as Any), app);
    expect((await make('box')).error).toContain('a picture or a video');
    expect((await make('pic')).success).toBe(true);
  });
});

describe('cuts fall on the beat a person taps', () => {
  /** A loop: a drum on every beat, a hat between them, and a detector's small errors. */
  const loop = (bpm: number, secs: number, hats: boolean, early = 0) => {
    const p = 60 / bpm, out: number[] = [];
    for (let i = 0; i * p < secs; i++) { const j = ((i * 7) % 5 - 2) * 0.002; out.push(Math.max(0, i * p + j - early)); if (hats) out.push((i + 0.5) * p + j - early); }
    return out;
  };
  it('music that starts on the beat has a beat at its start', () => {
    const g = beatGrid(loop(120, 8, false, 0.01), 120, 8);
    expect(g.beats[0]).toBe(0);
    expect(cutPoints(g.beats, 'bar').map((t) => Math.round(t))).toEqual([0, 2, 4, 6, 8]);
  });
  it('a start in the middle of a beat is kept', () => {
    expect(beatGrid([0.25, 0.75, 1.25, 1.75], 120, 2).beats[0]).toBeCloseTo(0.25, 2);
  });
  it('off-beat hats do not double the tempo, nor move the beat onto the hats', () => {
    for (const bpm of [93, 120]) {
      const onsets = loop(bpm, 16, true);
      for (const heard of [onsets, onsets.slice(1)]) {
        const [best, next] = tempoCandidates(heard, bpm * 1.01, 16);
        expect(Math.abs(best!.bpm - bpm)).toBeLessThan(0.6);
        expect(best!.phase).toBeLessThan(0.02);
        expect(Math.abs(next!.bpm - bpm * 2)).toBeLessThan(1.2);
      }
    }
  });
  it('a fast piece stays fast, and a hint is followed', () => {
    expect(Math.abs(tempoCandidates(loop(174, 12, false), 172, 12)[0]!.bpm - 174)).toBeLessThan(0.6);
    expect(Math.abs(tempoCandidates(loop(93, 16, true), 93.8, 16, [150, 200])[0]!.bpm - 186)).toBeLessThan(1);
  });
});

describe('what is recommended can be called', () => {
  const caps = [
    { key: 'deform_ripple', kind: 'relation', label: 'deform_ripple', definition: 'Concentric ripple wave' }, { key: 'locomotion', kind: 'relation', label: 'locomotion', definition: 'gentle slow drift wave' },
    { key: 'orbits', kind: 'relation', label: 'orbits', definition: 'moves around' }, { key: 'effect_rain', kind: 'relation', label: 'effect_rain', definition: 'rain' },
    { key: 'drawGlowOrbs', kind: 'generator', label: 'Glow Orbs', definition: 'orbs' },
  ];
  const ask = (input: Any) => run(codeGenerator.generateQueryCapabilities(input), { getCapabilities: async () => ({ capabilities: caps, coverage: {} }) });
  it('by a tool and its arguments, and an entry no tool takes is left out', async () => {
    const r = await ask({ action: 'choose', mood: 'calm' });
    expect(r.topCandidates).toHaveLength(1);
    expect(r.recommendation.use).toMatchObject({ tool: 'pinepaper_deform', args: { action: 'apply', preset: 'ripple' }, needs: 'itemId' });
    expect((await ask({ action: 'find', key: 'effect_rain' })).use).toMatchObject({ tool: 'pinepaper_apply_effect', args: { effectType: 'rain' } });
    expect(await ask({ action: 'find', key: 'locomotion' })).toMatchObject({ success: true, use: null, note: expect.stringContaining('no tool') });
  });
  it('an unknown mood is said, and no answer is made up', async () => {
    expect((await ask({ action: 'choose', mood: 'melancholy' })).error).toContain('melancholy. Moods: reveal');
    expect(await ask({ action: 'choose', mood: 'melancholy', subject: 'orbs' })).toMatchObject({ warning: expect.stringContaining('melancholy'), recommendation: { key: 'drawGlowOrbs' } });
    expect(await ask({ action: 'choose', subject: 'xyzzy' })).toMatchObject({ recommendation: null, note: expect.stringContaining('nothing here fits') });
  });
  it('the plain list is the kinds, and one kind is its entries', async () => {
    const all = await ask({});
    expect(all.kinds).toEqual([{ kind: 'relation', count: 3, tools: ['pinepaper_deform', 'pinepaper_add_relation', 'pinepaper_apply_effect'], some: ['deform_ripple', 'orbits', 'effect_rain'] }, { kind: 'generator', count: 1, tools: ['pinepaper_execute_generator'], some: ['drawGlowOrbs'] }]);
    expect(await ask({ action: 'list', kind: 'relation' })).toMatchObject({ count: 3, notOffered: 1, capabilities: [{ key: 'deform_ripple' }, { key: 'orbits' }, { key: 'effect_rain' }] });
  });
});

describe('the design knowledge answers what it is asked', () => {
  const ask = async (args: Any) => { const r = await handleToolCall('pinepaper_query_ontology', args, {}); return { error: r.isError, text: (r.content![0] as Any).text as string }; };
  it('an unknown kind or relation is said, with the nearest', async () => {
    expect((await ask({ query: 'node_type', itemType: 'circel' })).text).toContain('nearest is \\"circle\\"');
    expect((await ask({ query: 'node_type', itemType: 'button' })).error).toBe(true);
    expect((await ask({ query: 'node_type', itemType: 'group' })).text).toContain('pp:Group');
    expect((await ask({ query: 'edge_type', relationName: 'orbit' })).text).toContain('orbits');
  });
  it('a category of types is a kind they belong to, and a wrong one is said', async () => {
    const shapes = JSON.parse((await ask({ query: 'list_types', category: 'shape' })).text);
    expect(Object.keys(shapes)).toContain('pp:Circle');
    expect(Object.keys(shapes)).not.toContain('pp:Text');
    expect(JSON.parse((await ask({ query: 'list_types', category: 'shapes' })).text)).toEqual(shapes);
    for (const query of ['list_types', 'list_edges', 'list_generators']) expect((await ask({ query, category: 'nope' })).text).toContain('Categories:');
  });
  it('a word drawn letter by letter is kept as the word', () => {
    const letter = (id: string, content: string) => ({ '@type': 'pp:Text', '@id': id, 'pp:text': { content, fontSize: 60 } });
    const d = designOfScene('/x/a.mp4', 'pinepaper_agent_export', {
      'pp:nodes': [letter('item_1', 'H'), letter('item_2', 'i'), letter('item_9', 'A')],
      'pp:edges': [{ '@type': 'pp:hasTextEffect', 'pp:source': 'item_1', 'pp:params': { content: 'Hi' } }, { '@type': 'pp:glyphOf', 'pp:source': 'item_2', 'pp:target': 'item_1' }],
    });
    expect(d.texts.map((t) => t.text)).toEqual(['Hi', 'A']);
  });
});

describe('the record of how calls went', () => {
  it('counts a refused call, gives sizes in bytes, and has every form the manual names', async () => {
    const { getPerformanceTracker } = await import('../../metrics/performance-tracker.js');
    getPerformanceTracker().clear();
    await handleToolCall('pinepaper_create_item', { itemType: 'blorp' }, {});
    const get = async (format: string) => ((await handleToolCall('pinepaper_get_performance_metrics', { format }, {})).content![0] as Any).text as string;
    const summary = await get('summary');
    expect(summary).toMatch(/create_item \| Phase: total\s+Count: 1[\s\S]*?Success Rate: 0\.0%/);
    expect(summary).toMatch(/Phase: response_size\s+Count: 1\s+Avg: [1-9]\d* bytes/);
    const all = JSON.parse(await get('detailed')).metrics;
    expect(all.find((m: Any) => m.toolName === 'pinepaper_create_item' && m.phase === 'total')).toMatchObject({ success: false });
    expect((await get('csv')).split('\n')[0]).toContain('responseBytes');
  });
});

describe('the store of exports while one is running', () => {
  it('list answers, and what must wait says what it waits for', async () => {
    const { getBackgroundExportRegistry, resetBackgroundExportRegistry } = await import('../../tools/background-exports.js');
    const asked: Any[] = [];
    const page = { connected: true, connect: async () => undefined, executeCode: async (_c: string, _s: boolean, o?: Any) => { asked.push(o); return o?.bypassGovernor ? { success: true, result: { ok: true, exports: [] } } : { success: false, error: 'A generated-code run is already in progress' }; } };
    const busy = { exportId: 'bg1', status: 'running', percent: 40, startedAt: Date.now(), updatedAt: Date.now() };
    const reg = getBackgroundExportRegistry() as Any, real = { busy: reg.busy, list: reg.list };
    reg.busy = () => busy; reg.list = () => [busy];
    try {
      const ask = async (args: Any) => ((await handleToolCall('pinepaper_export_store', args, { browserController: page as never, executeInBrowser: true })).content![0] as Any).text as string;
      expect(JSON.parse(await ask({ action: 'list' }))).toMatchObject({ backgroundExports: [{ exportId: 'bg1' }], note: expect.stringContaining('running') });
      expect(await ask({ action: 'release', exportId: 'x' })).toContain('busy with export \\"bg1\\" (40%)');
    } finally { Object.assign(reg, real); resetBackgroundExportRegistry(); }
  });
});

describe('the guide finds a tool by the name people use', () => {
  const ask = async (args: Any) => ((await handleToolCall('pinepaper_tool_guide', args, {})).content![0] as Any).text as string;
  it('a short name is the tool, a misspelt one has a nearest', async () => {
    expect(await ask({ tool: 'create_item' })).toStartWith('# pinepaper_create_item');
    expect(await ask({ tool: 'creat_item' })).toContain('Nearest: pinepaper_create_item');
  });
  it('every category it names has an answer', async () => {
    const said = /CATEGORIES: ([^\n]+)/.exec(await ask({ tool: 'tool_guide' }))![1]!.split(', ');
    expect(said).toEqual(Object.keys(TOOL_TAGS));
    for (const category of said) expect(await ask({ category })).toStartWith('# Category');
  });
});

describe('the stripes lie as the manual says', () => {
  it('0 upright, 90 level, -45 from top left to bottom right', () => {
    // The stripes are drawn upright and then turned by the angle, clockwise as the canvas counts.
    const code = codeGenerator.generateCreateDiagonalStripes({ width: 100, height: 100, colors: ['#000', '#fff'], angle: 30 } as Any);
    expect(code).toMatch(/stripesGroup\.rotate\((30|angle)/);
    expect(PINEPAPER_TOOLS.find((t) => t.name === 'pinepaper_create_diagonal_stripes')!.description).toContain('0 = upright stripes, 90 = level ones, -45 (default) = from top left to bottom right');
  });
});
