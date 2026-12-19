import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'fs';
import { join } from 'path';
import { SHADER_ITEM_NAMES, PinePaperCodeGenerator } from '../../types/code-generator.js';
import { normalizeBatchOperationNames } from '../../tools/batch-op-names.js';
import { OntologyCompiler } from '../../ontology/ontology-compiler.js';
import { World3DInputSchema } from '../../types/schemas.js';
import { LANE_TOOLS } from '../../tools/lane.js';

describe('PBR water/liquid shaders & Schema.org DesignGraph concepts (MCP caller)', () => {
  test('SHADER_ITEM_NAMES includes pond, lake, ocean, liquid alongside existing shaders', () => {
    for (const s of ['water', 'pond', 'lake', 'ocean', 'liquid', 'liquid_metal', 'heatmap', 'gem_smoke', 'raymarched_room']) {
      expect(SHADER_ITEM_NAMES).toContain(s);
    }
  });

  test('normalizeBatchOperationNames expands water/liquid/Schema.org shorthands and promotes flat PBR props', () => {
    const res = normalizeBatchOperationNames({
      operations: [
        { type: 'add', itemType: 'pond', position: [320, 240], width: 400, height: 300, ior: 1.333, caustics: 1.1, ripples: 0.9, edgeFeather: 0.15 },
        { type: 'add', itemType: 'schema:LakeBodyOfWater', position: [640, 360], width: 1280, height: 420, shallowColor: '#1f7a8c', deepColor: '#041c32' },
        { type: 'create', itemType: 'liquid', position: [960, 240], width: 280, height: 280, metalness: 0.85, roughness: 0.06 },
      ],
    });
    const ops = res.args.operations as Array<Record<string, any>>;
    expect(ops[0].itemType).toBe('shader');
    expect(ops[0].properties.shader).toBe('pond');
    expect(ops[0].properties.behind).toBe(false);
    expect(ops[0].properties.ior).toBeCloseTo(1.333, 3);
    expect(ops[0].properties.caustics).toBe(1.1);
    expect(ops[0].properties.ripples).toBe(0.9);
    expect(ops[0].properties.edgeFeather).toBe(0.15);

    expect(ops[1].itemType).toBe('shader');
    expect(ops[1].properties.shader).toBe('lake');
    expect(ops[1].properties.behind).toBe(true);
    expect(ops[1].properties.shallowColor).toBe('#1f7a8c');
    expect(ops[1].properties.deepColor).toBe('#041c32');

    expect(ops[2].itemType).toBe('shader');
    expect(ops[2].properties.shader).toBe('liquid');
    expect(ops[2].properties.behind).toBe(true);
    expect(ops[2].properties.metalness).toBe(0.85);
    expect(ops[2].properties.roughness).toBe(0.06);
  });

  test('PinePaperCodeGenerator.generateCreateItem emits _adoptRenderSurface call and preserves all PBR water params', () => {
    const gen = new PinePaperCodeGenerator();
    const js = gen.generateCreateItem({
      itemType: 'shader',
      position: { x: 640, y: 360 },
      properties: { shader: 'pond', width: 500, height: 340, ior: 1.333, caustics: 1.0, ripples: 0.9, clarity: 0.8, behind: true },
    });
    expect(js).toContain("item.data.renderAs = \"shader\"");
    expect(js).toContain("app._adoptRenderSurface(item)");
    expect(js).toContain("\"caustics\":1");
    expect(js).toContain("\"ior\":1.333");
  });

  test('OntologyCompiler resolves Schema.org BodyOfWater/LakeBodyOfWater/Pond/LiquidSurface with 0 UNKNOWN_TYPE warnings', () => {
    const compiler = new OntologyCompiler({ canvas: { width: 1280, height: 720 } });
    const out = compiler.compile({
      'pp:nodes': [
        { '@id': 'lake1', '@type': 'schema:LakeBodyOfWater', 'pp:width': 1280, 'pp:height': 380 },
        { '@id': 'pond1', '@type': 'schema:Pond', 'pp:width': 480, 'pp:height': 320 },
        { '@id': 'water1', '@type': 'schema:BodyOfWater', 'pp:width': 640, 'pp:height': 360 },
        { '@id': 'liq1', '@type': 'pp:LiquidSurface', 'pp:width': 240, 'pp:height': 240 },
      ],
      'pp:edges': [],
    });
    expect(out.diagnostics.filter((d) => d.code === 'UNKNOWN_TYPE')).toEqual([]);
    const byId = Object.fromEntries(out.scene.items.map((it) => [it.id, it]));
    expect(byId.lake1.type).toBe('shader');
    expect(byId.lake1.shader).toBe('lake');
    expect(byId.pond1.type).toBe('shader');
    expect(byId.pond1.shader).toBe('pond');
    expect(byId.water1.type).toBe('shader');
    expect(byId.water1.shader).toBe('water');
    expect(byId.liq1.type).toBe('shader');
    expect(byId.liq1.shader).toBe('liquid');
  });

  test('World3DInputSchema accepts water_surface, pond_water, lake_water, liquid_metal presets', () => {
    for (const preset of ['water_surface', 'pond_water', 'lake_water', 'liquid_metal']) {
      const parsed = World3DInputSchema.safeParse({ action: 'procedural_material', materialPreset: preset });
      expect(parsed.success).toBe(true);
    }
  });

  test('compactness budgets remain enforced for SKILL.md and LANE_TOOLS', () => {
    const skillBytes = readFileSync(join(process.cwd(), 'skills/pinepaper-cli-warm-render/SKILL.md')).byteLength;
    expect(skillBytes).toBeLessThanOrEqual(2600);
    const laneBytes = Buffer.byteLength(JSON.stringify(LANE_TOOLS), 'utf8');
    expect(laneBytes).toBeLessThanOrEqual(13500);
  });
});
