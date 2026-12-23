/** The Python helpers a minimal session is pointed at: they run, make operations a batch accepts, and the note names all of them. */
import { describe, it, expect, setDefaultTimeout } from 'bun:test';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { designText, serverInstructions } from '../../tools/server-instructions.js';
import { MAX_SERVED_TEXT } from '../../tools/lane.js';
import { AgentBatchExecuteInputSchema } from '../../types/schemas.js';
import { batchOpIgnoredPaths } from '../../tools/handlers.js';
import { normalizeBatchOperationNames } from '../../tools/batch-op-names.js';
import { PinePaperCodeGenerator } from '../../types/code-generator.js';

// Each case starts Python; on a busy machine that alone can take seconds.
setDefaultTimeout(30_000);

const HELPERS = join(import.meta.dir, '..', '..', 'helpers');
const python = spawnSync('python3', ['--version']).status === 0;

describe('scene helpers', () => {
  const text = designText(HELPERS);
  it('are what a minimal session works with; without them the same work is asked for in plain operations', () => {
    expect(serverInstructions('minimal')).toContain('from pp import *');
    expect(serverInstructions('lane')).not.toContain('from pp import');
    expect(designText(null)).not.toContain('from pp import');
    expect(designText(null)).toContain('operations:[..]');
  });
  it('the text fits what a client passes on, with the package installed somewhere long', () => {
    const boundary = serverInstructions('minimal').length - text.length;
    expect(boundary + designText('/' + 'd'.repeat(109)).length).toBeLessThanOrEqual(MAX_SERVED_TEXT);
  });
  it('every helper the text names is in the file', () => {
    const defs = new Set([...readFileSync(join(HELPERS, 'pp.py'), 'utf8').matchAll(/^def ([a-z]\w*)/gm)].map((m) => m[1]!));
    const body = text.slice(text.indexOf('canvas(w,h,bg'));
    const named = [...body.matchAll(/\b([a-z]+)\(/g)].map((m) => m[1]!).filter((n) => !['linear', 'radial', 'rgba', 'fn', 'dict'].includes(n));
    expect(named.length).toBeGreaterThan(30);
    expect(named.filter((n) => !defs.has(n))).toEqual([]);
  });
  const script = (lines: string[]): { out: string; ops: Array<Record<string, any>> } => {
    const dir = mkdtempSync(join(tmpdir(), 'pp-moves-'));
    const run = spawnSync('python3', ['-B', '-c', [`import sys;sys.path.insert(0,${JSON.stringify(HELPERS)});from pp import *`, ...lines, 'save()'].join('\n')], { cwd: dir, encoding: 'utf8' });
    expect(run.stderr).toBe('');
    const ops = JSON.parse(readFileSync(join(dir, 'scene.batch.json'), 'utf8')) as Array<Record<string, any>>;
    expect(AgentBatchExecuteInputSchema.safeParse({ operations: ops }).success).toBe(true);
    return { out: run.stdout, ops };
  };
  const track = (ops: Array<Record<string, any>>, id: string): Record<string, number[]> => {
    const all = ops.filter((o) => o.type === 'keyframe_animate' && o.itemId === id);
    expect(all).toHaveLength(1);
    return all[0]!.keys;
  };
  it.if(python)('moves add up to one track, and start from where the thing stands, groups included', () => {
    const { ops } = script(['canvas(1280,720,"#fff",4)', 'circ("a",200,300,20,"#f00");enter("a",1,"rise",by=80);drift("a",100);leave("a",3,"fade",.5)', 'cloud("c",900,120,200);drift("c",-90)', 'face("f",400,500,60);sway("f",0,dx=10)']);
    const a = track(ops, 'a'), n = a.time!.length - 1;
    expect(a.opacity![0]).toBe(0);
    expect(a.opacity![n]).toBe(0);
    expect(a.x![0]).toBeCloseTo(200, 0);
    expect(a.x![n]).toBeCloseTo(300, 0);
    expect(a.y![n]).toBeCloseTo(300, 0);
    const c = track(ops, 'c'), pivot = ops.find((o) => o.groupName === 'c')!.pivot;
    expect(Math.abs(c.x![0]! - 900)).toBeLessThan(20);
    expect(pivot[0]).toBeCloseTo(c.x![0]!, 0);
    expect(Math.abs(track(ops, 'f').x![0]! - 400)).toBeLessThan(20);
  });
  it.if(python)('a new shot covers the frame by its time, and what belongs to it is unseen until then, its own keys or not', () => {
    const { ops } = script(['canvas(1280,720,"#fff",4)', 'circ("old",100,100,20,"#000")', 'act(2,"#f00","up")', 'circ("still",300,300,20,"#fff")', 'circ("own",500,300,20,"#fff");kf("own",[0,1,3],opacity=[1,1,.5])', 'circ("in",700,300,20,"#fff");enter("in",2.2,"rise")', 'cloud("c",900,200,100)']);
    expect(ops.some((o) => o.type === 'keyframe_animate' && o.itemId === 'old')).toBe(false);
    const cover = track(ops, 'act-1'), last = cover.time!.findIndex((t) => t >= 2 - 1e-3);
    expect(cover.y![last]).toBeCloseTo(360, 0);
    expect(cover.y![0]).toBeGreaterThan(1000);
    const seen = (id: string, t: number): number => {
      const o = ops.find((q) => q.type === 'keyframe_animate' && q.itemId === id)!;
      const K: Array<[number, number]> = o.keys ? o.keys.time.map((a: number, i: number) => [a, o.keys.opacity[i]]) : o.keyframes.filter((f: any) => 'opacity' in f.properties).map((f: any) => [f.time, f.properties.opacity]);
      const i = K.findLastIndex(([a]) => a <= t + 1e-6), [a, v] = K[i]!, n = K[i + 1];
      return n ? v + (n[1] - v) * (t - a) / (n[0] - a) : v;
    };
    for (const id of ['still', 'own', 'in', 'c']) { expect(seen(id, 1)).toBe(0); expect(seen(id, 1.55)).toBeLessThan(0.01); }
    const y = track(ops, 'still');
    expect(y.y![y.time!.length - 1]).toBeCloseTo(300, 0);
    for (const id of ['still', 'c']) expect(seen(id, 2.1)).toBeCloseTo(1, 1);
    expect(seen('own', 2)).toBeCloseTo(0.75, 1);
    expect(seen('in', 3.5)).toBeCloseTo(1, 1);
  });
  it.if(python)('parts gathered with += go into a group whole, and one that does not exist is named', () => {
    const { out, ops } = script(['canvas(1280,720,"#fff",2)', 'n=[]', 'n+=circ("petal",300,300,40,"#f00")', 'n+=face("smile",300,300,40)', 'n+=label("tag","HI",300,400,30,"#0f0")', 'group("flower",n)', 'group("g2",["petal2",circ("b",1,1,5,"#000")])']);
    expect(ops.find((o) => o.groupName === 'flower')!.itemIds).toEqual(['petal', 'smile', 'tag-plate', 'tag-text']);
    expect(out).toContain('nothing is named petal2');
    expect(ops.find((o) => o.groupName === 'g2')!.itemIds).toEqual(['b']);
    const bulk = script(['canvas(1280,720,"#fff",2)', 'op("create_many",itemType="circle",name="dot",properties=dict(radius=4),items=[[1,1],[9,9]])', 'group("dots",["dot-0","dot-1"])']);
    expect(bulk.ops.find((o) => o.groupName === 'dots')!.itemIds).toEqual(['dot-0', 'dot-1']);
  });
  it.if(python)('a shot that opens as a circle or a fade brings its things in with it, never an empty ground', () => {
    for (const how of ['iris', 'fade']) {
      const { ops } = script(['canvas(1280,720,"#fff",4)', `act(2,"#f00","${how}")`, 'circ("a",640,360,90,"#fff")']);
      const k = track(ops, 'a');
      expect(k.opacity![0]).toBe(0);
      expect(k.opacity![k.time!.findIndex((t) => t >= 1.84)]).toBeGreaterThan(0.9);
      expect(k.opacity![k.time!.findLastIndex((t) => t <= 1.6)]).toBeLessThan(0.05);
    }
  });
  it.if(python)('a title that starts a shot is already coming in as the shot slides in', () => {
    const { ops } = script(['canvas(1280,720,"#fff",4)', 'act(2,"#f00","up")', 'title("t","GO",640,300,200,"#fff",2.1,"slam")']);
    const k = track(ops, 't-0');
    expect(k.opacity![k.time!.findLastIndex((t) => t <= 2.1)]).toBeGreaterThan(0.5);
  });
  it.if(python)('keys set on a label by its name move its plate and words together', () => {
    const { ops } = script(['canvas(1280,720,"#fff",2)', 'label("k","NOW OPEN",600,300,40,"#f00")', 'kf("k",[0,1],y=[400,300],opacity=[0,1])']);
    for (const n of ['k-plate', 'k-text']) expect(track(ops, n).y).toEqual([400, 300]);
    expect(ops.some((o) => o.itemId === 'k')).toBe(false);
  });
  it.if(python)('a body follows a hold it cannot quite reach', () => {
    const { out } = script(['canvas(1280,720,"#fff",2)', 'figure("c",[(0,dict(hip=(600,450),hand=(640,150),foot=(650,560)))],h=330)']);
    expect(out).not.toContain('out of reach');
  });
  it.if(python)('a label moves by its own name, plate and words together', () => {
    const { out, ops } = script(['canvas(1280,720,"#fff",2)', 'label("k","NOW OPEN",600,300,40,"#f00",t=.2)', 'sway("k",3)']);
    expect(out).not.toContain('nothing is named');
    for (const n of ['k-plate', 'k-text']) expect(track(ops, n).rotation!.length).toBeGreaterThan(2);
  });
  it.if(python)('a move for something that is not there is named, not guessed', () => {
    const { out, ops } = script(['canvas(1280,720,"#fff",2)', 'drift("ghost",50)']);
    expect(out).toContain('ghost');
    expect(ops.some((o) => o.itemId === 'ghost')).toBe(false);
  });
  it.if(python)('a title is set letter by letter, inside the frame, however long it is', () => {
    const { ops } = script(['canvas(720,1280,"#fff",3)', 'title("t","A VERY LONG TITLE INDEED",360,300,200,"#111",.2,font="Bungee",edge="#f00")']);
    const letters = ops.filter((o) => o.itemType === 'text');
    expect(letters).toHaveLength(2 * 'AVERYLONGTITLEINDEED'.length);
    for (const l of letters) { expect(l.position[0]).toBeGreaterThan(20); expect(l.position[0]).toBeLessThan(700); }
  });
  it.if(python)('people keep their hands and feet in reach in every pose', () => {
    const { out } = script(['canvas(1280,720,"#fff",4)', 'T=frames(4,.25)', 'for i,a in enumerate(["idle","wave","point","cheer","hold","phone","sit","bow"]): figure("p"+str(i),acting(100+i*140,650,300,[(0,"idle"),(1,a)]),T,h=300)', 'figure("w",walker(300,650,300),T,h=300)', 'figure("r",runner(300,650,300,hop=[(2,60)]),T,h=300)']);
    expect(out).not.toContain('out of reach');
  });
  it.if(python)('draw parts the schema takes, each one group at the place asked for, and every mood of a face', () => {
    const dir = mkdtempSync(join(tmpdir(), 'pp-parts-'));
    const run = spawnSync('python3', ['-B', '-c', [
      `import sys;sys.path.insert(0,${JSON.stringify(HELPERS)});from pp import *`,
      'cloud("c",300,200,200);drop("d",100,100,50);shadow("s",300,400,120);rays("s2",320,180,400,"#ffeeaa",12);grain()',
      'for m in ["happy","joy","shy","sad","wow","sleepy"]: face("f-"+m,300,300,100,m,blink=[1])',
      'save()',
      // The outline's two ends round either way, so most widths once failed.
      'for w in range(20,900): cloud("w",150,120,w); cloud("w",1150,95.5,w)',
    ].join('\n')], { cwd: dir, encoding: 'utf8' });
    expect(run.stderr).toBe('');
    const operations = JSON.parse(readFileSync(join(dir, 'scene.batch.json'), 'utf8')) as Array<Record<string, any>>;
    expect(AgentBatchExecuteInputSchema.safeParse({ operations }).success).toBe(true);
    const names = new Set(operations.map((o) => o.properties?.name).filter(Boolean));
    const groups = operations.filter((o) => o.type === 'group');
    expect(groups.map((g) => g.groupName)).toEqual(['c', 'd', 'f-happy', 'f-joy', 'f-shy', 'f-sad', 'f-wow', 'f-sleepy']);
    for (const g of groups) for (const id of g.itemIds) expect(names.has(id)).toBe(true);
    expect(operations.find((o) => o.properties?.name === 's2')!.properties.pathData.match(/M/g)).toHaveLength(12);
    // No target: the whole picture. refresh 0: the same grain on every frame.
    expect(operations.find((o) => o.type === 'add_filter')).toEqual({ type: 'add_filter', filterType: 'noise', params: { intensity: 12, refresh: 0 } });
    const xs = operations.find((o) => o.properties?.name === 'c-body')!.properties.segments.map((q: number[]) => q[0]);
    expect(Math.min(...xs)).toBeCloseTo(200, 0);
    expect(Math.max(...xs)).toBeCloseTo(400, 0);
  });
  it.if(python)('a part takes ordinary options: opacity on the whole part, a stroke on its shape', () => {
    const dir = mkdtempSync(join(tmpdir(), 'pp-opts-'));
    const run = spawnSync('python3', ['-B', '-c', [
      `import sys;sys.path.insert(0,${JSON.stringify(HELPERS)});from pp import *`,
      'drop("d",100,100,50,"#35b7e8",strokeColor="#000000",strokeWidth=4,opacity=0);cloud("c",300,100,90,opacity=0.5);shadow("s",9,9,50,opacity=0.2);rays("r",9,9,50,"#ffffff",8,opacity=0.3);face("f",300,300,90,opacity=0);save()',
    ].join('\n')], { cwd: dir, encoding: 'utf8' });
    expect(run.stderr).toBe('');
    const operations = JSON.parse(readFileSync(join(dir, 'scene.batch.json'), 'utf8')) as Array<Record<string, any>>;
    expect(AgentBatchExecuteInputSchema.safeParse({ operations }).success).toBe(true);
    expect(operations.filter((o) => o.type === 'group').map((o) => o.properties.opacity)).toEqual([0, 0.5, 0]);
    const body = operations.find((o) => o.properties?.name === 'd-body')!.properties;
    expect([body.strokeWidth, body.opacity]).toEqual([4, undefined]);
    expect(['s', 'r'].map((n) => operations.find((o) => o.properties?.name === n)!.properties.opacity)).toEqual([0.2, 0.3]);
  });
  it.if(python)('a figure bends its joints to reach, says when it cannot, and keeps an overhead arm off the face', () => {
    const dir = mkdtempSync(join(tmpdir(), 'pp-figure-'));
    const run = spawnSync('python3', ['-B', '-c', [
      `import sys;sys.path.insert(0,${JSON.stringify(HELPERS)});from pp import *`,
      'T=frames(2,0.1);seen=[]',
      'P=figure("a",[(0,dict(hip=(300,400),hand=(380,360),foot=(290,560))),(1,dict(hand=(290,190))),(2,dict(hand=(345,240)))],T,h=400,held=lambda P:seen.append(P(0)["hand"]),worn=lambda P:circ("hat",*P(0)["at_head"](30,0),9,"#ffffff"))',
      'for t in T:',
      '    q=P(t);assert abs(math.dist(q["shoulder"],q["elbow"])-76)<.1 and abs(math.dist(q["elbow"],q["hand"])-76)<.1 and abs(math.dist(q["hipjoint"],q["knee"])-94)<.1',
      'assert math.dist(P(0)["hand"],(380,360))<.1 and math.dist(P(1)["foot"],(290,560))<.1 and seen',
      'print([P(t)["behind"] for t in (0,1,2)]);n=len(ops)',
      'figure("b",[(0,dict(hip=(300,400),foot=(300,580),hand=(1100,400)))],[0,1],h=400,face=-1);figure("c",lambda t:dict(hip=(300+t,400),lean=180*t),[0,1]);save()',
    ].join('\n')], { cwd: dir, encoding: 'utf8' });
    expect(run.stderr).toBe('');
    const said = run.stdout.split('\n');
    expect(said[0]).toBe('[False, True, False]');
    expect(said[1]).toMatch(/^figure "b": hand is \d+ px out of reach at 0\.00 s/);
    expect(said[2]).toMatch(/ops -> scene/);
    expect(AgentBatchExecuteInputSchema.safeParse({ operations: JSON.parse(readFileSync(join(dir, 'scene.batch.json'), 'utf8')) }).success).toBe(true);
  });
  it.if(python)('round a gentle bend, keep a corner, take text in either order, and name text that ends past the frame', () => {
    const dir = mkdtempSync(join(tmpdir(), 'pp-round-'));
    const run = spawnSync('python3', ['-B', '-c', [
      `import sys;sys.path.insert(0,${JSON.stringify(HELPERS)});from pp import *`,
      'canvas(1280,720,"#000000");n=lambda:len(ops[-1]["properties"]["segments"])',
      'path("box",[(0,0),(200,0),(200,90),(0,90)],"#ffffff");assert n()==4;path("roof",[(0,90),(90,0),(180,90)],"#ffffff");assert n()==3',
      'C=ell(300,300,200,200,16);path("disc",C,"#ffffff");S=ops[-1]["properties"]["segments"];assert len(S)>32 and all(abs(math.dist(q,(300,300))-200)<1 for q in S)',
      'path("raw",C,"#ffffff",smooth=False);assert n()==16;path("eng",C,"#ffffff",smooth=True);assert n()==16 and ops[-1]["properties"]["smooth"] is True',
      'wave=[(x*80,300+60*math.sin(x+1)) for x in range(17)];path("line",wave,None,"#ffffff",2,False);S=ops[-1]["properties"]["segments"];assert S[0]==[0,round(wave[0][1],1)] and S[-1]==[1280,round(wave[-1][1],1)]',
      // Every key of a morph has the same number of points, whichever frame bends.
      'morph("m",lambda t:[(x*80,300+60*t*math.sin(x)) for x in range(17)]+[(1280,720),(0,720)],[0,1],"#ffffff");assert len({len(f) for f in ops[-1]["keys"]["segments"]})==1 and len(ops[-1]["keys"]["segments"][0])>19',
      'text("a","hello",640,360,40,"#ffffff");assert ops[-1]["position"]==[640,360] and ops[-1]["properties"]["content"]=="hello"',
      'text("low",640,715,"LOW",90,"#ffffff");text("in",640,-100,"IN",90,"#ffffff");kf("in",[0,1],y=[-100,200]);text("out",640,200,"OUT",90,"#ffffff");kf("out",[0,1],"easeIn",y=[200,-100]);text("gone",640,715,"X",90,"#ffffff");fade("gone",1,to=0);save()',
      'try: text("bad","x","y",3,4,"#fff")',
      'except TypeError as e: print(e)',
    ].join('\n')], { cwd: dir, encoding: 'utf8' });
    expect(run.stderr).toBe('');
    expect(run.stdout.trim().split('\n')).toEqual([
      'text "low" ends cut off at the bottom of the frame: move it or make it smaller',
      expect.stringMatching(/ops -> scene/), expect.stringMatching(/^text "bad": x and y must be numbers/),
    ] as unknown as string[]);
  });
  it('a group takes the canvas point it turns about, and both corner names are not refused', () => {
    const op = { type: 'group', itemIds: ['a'], groupName: 'g', pivot: [40, 60] };
    const parsed = AgentBatchExecuteInputSchema.parse({ operations: [op] });
    expect(batchOpIgnoredPaths({ operations: [op] })).toEqual([]);
    expect(new PinePaperCodeGenerator().generateAgentBatchExecute(parsed as never)).toContain('const __pv = [40,60];');
    const fix = (p: Record<string, unknown>) => { const r = normalizeBatchOperationNames({ operations: [{ type: 'create', itemType: 'rectangle', properties: p }] }); return [(r.args.operations as Array<{ properties: unknown }>)[0]!.properties, r.renamed.length]; };
    expect(fix({ cornerRadius: 8, borderRadius: 8 })).toEqual([{ cornerRadius: 8 }, 1]);
    expect(fix({ cornerRadius: 8, borderRadius: 12 })).toEqual([{ cornerRadius: 8 }, 1]);
  });
  it.if(python)('write operations the batch schema takes', () => {
    const dir = mkdtempSync(join(tmpdir(), 'pp-helpers-'));
    const run = spawnSync('python3', ['-B', '-c', [
      `import sys;sys.path.insert(0,${JSON.stringify(HELPERS)});from pp import *`,
      'canvas(640,360,"#000000");rect("r",10,20,30,40,"#ff0000",opacity=0.5);circ("c",50,50,9,"#00ff00");text("t",9,9,"hi",20,"#ffffff");fade("t",0.5);fade("c",0)',
      'path("p",spline([(0,0),(10,0),(10,10)],4,False),None,"#ffffff",2,False);morph("m",lambda t:limb((0,0),(100,t),20,10),frames(1,0.5),"#0000ff");path("e",ell(5,5,3,2,8,30),"#ffffff")',
      'kf("r",[0,1,2],"easeOut",x=[0,None,9],opacity=[0,1,1]);group("g",["r","c"],[1,2]);op("add_filter",itemId="r",filterType="blur");assert lerp((0,0),(2,4),0.5)==(1,2) and ease(0,1,2)==1;save()',
    ].join('\n')], { cwd: dir, encoding: 'utf8' });
    expect(run.stderr).toBe('');
    const operations = JSON.parse(readFileSync(join(dir, 'scene.batch.json'), 'utf8')) as Array<Record<string, any>>;
    expect(AgentBatchExecuteInputSchema.safeParse({ operations }).success).toBe(true);
    const at = (name: string) => operations.find((o) => o.properties?.name === name)!;
    expect(at('r')).toEqual({ type: 'create', itemType: 'rectangle', position: [10, 20], properties: { width: 30, height: 40, color: '#ff0000', opacity: 0.5, name: 'r' } });
    // A limb is as long as its joints plus a half-width at each end.
    const xs = at('m').properties.segments.map((q: number[]) => q[0]);
    expect([Math.min(...xs), Math.max(...xs)]).toEqual([-10, 105]);
    const r = operations.find((o) => o.itemId === 'r' && o.keyframes)!.keyframes;
    expect(r[0].easing).toBeUndefined();
    expect(r[1]).toEqual({ time: 1, properties: { opacity: 1 }, easing: 'easeOut' });
  });
});
