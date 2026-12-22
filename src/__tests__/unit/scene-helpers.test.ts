/** The Python helpers a minimal session is pointed at: they run, make operations a batch accepts, and the note names all of them. */
import { describe, it, expect } from 'bun:test';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { helpersText, sceneHelpersNote, serverInstructions } from '../../tools/server-instructions.js';
import { MAX_SERVED_TEXT } from '../../tools/lane.js';
import { AgentBatchExecuteInputSchema } from '../../types/schemas.js';

const HELPERS = join(import.meta.dir, '..', '..', 'helpers');
const python = spawnSync('python3', ['--version']).status === 0;

describe('scene helpers', () => {
  it('are named in the minimal instructions only, whole, and left out when the file is missing', () => {
    expect(serverInstructions('minimal')).toContain('from pp import *');
    expect(serverInstructions('minimal').length).toBeLessThanOrEqual(MAX_SERVED_TEXT);
    // A package runner's cache folder is far longer than a checkout, and what is past the limit is cut.
    const installed = `${'/a-long-folder-name'.repeat(3)}/node_modules/@pinepaper.studio/mcp-server/dist/helpers`;
    expect(serverInstructions('minimal').length - sceneHelpersNote().length + helpersText(installed).length).toBeLessThanOrEqual(MAX_SERVED_TEXT);
    expect(serverInstructions('lane')).not.toContain('from pp import');
    expect(sceneHelpersNote(join(HELPERS, 'nowhere'))).toBe('');
  });
  it('the note names every helper the file has', () => {
    const defs = [...readFileSync(join(HELPERS, 'pp.py'), 'utf8').matchAll(/^def ([a-z]\w*)/gm)].map((m) => m[1]!);
    expect(defs.length).toBeGreaterThan(15);
    for (const d of defs) expect(sceneHelpersNote()).toContain(`${d}(`);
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
    expect(operations.find((o) => o.type === 'add_filter')).toEqual({ type: 'add_filter', filterType: 'noise', params: { intensity: 24, refresh: 0 } });
    const xs = operations.find((o) => o.properties?.name === 'c-body')!.properties.segments.map((q: number[]) => q[0]);
    expect(Math.min(...xs)).toBeCloseTo(200, 0);
    expect(Math.max(...xs)).toBeCloseTo(400, 0);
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
