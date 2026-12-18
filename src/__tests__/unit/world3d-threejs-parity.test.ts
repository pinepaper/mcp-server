/**
 * Parity tests for FxTool World3D Three.js parity, MeshPhysicalMaterial PBR lobes/maps,
 * ShaderMaterial, multi-pass render graph, 2D <-> 3D portal compositor, and World3D GLB export.
 */
import { describe, it, expect } from 'bun:test';
import { World3DInputSchema, InterchangeInputSchema } from '../../types/schemas.js';
import { codeGenerator } from '../../types/code-generator.js';

const evalWorld = (input: unknown, app: Record<string, any>) => {
  const parsed = World3DInputSchema.parse(input);
  const code = codeGenerator.generateWorld3D(parsed);
  return new Function('app', `return (${code.replace(/^(\s*\/\/.*\n)+/, '').trim().replace(/;\s*$/, '')});`)(app) as Record<string, any>;
};

describe('pinepaper_world3d Three.js parity schema & codegen', () => {
  it('preserves full MeshPhysicalMaterial PBR lobes/maps and postFx.toneMapping', () => {
    const mat = World3DInputSchema.parse({
      action: 'add_material',
      material: {
        id: 'glass_1',
        color: '#88ccff',
        transmission: 0.9,
        ior: 1.5,
        thickness: 0.4,
        attenuationColor: '#114488',
        attenuationDistance: 2.0,
        dispersion: 0.25,
        iridescence: 0.6,
        iridescenceIOR: 1.35,
        iridescenceThickness: 420,
        specularIntensity: 0.9,
        specularColor: '#ffffff',
        anisotropy: 0.3,
        anisotropyRotation: 0.5,
        normalMap: 'tex_norm',
        normalScale: 1.2,
        metallicRoughnessMap: 'tex_mr',
        aoMap: 'tex_ao',
        aoMapIntensity: 0.8,
        emissiveMap: 'tex_em',
        emissiveMapStrength: 1.5,
        alphaMap: 'tex_alpha',
        envMapIntensity: 1.1,
        opacity: 0.95,
        doubleSided: true,
      },
    });
    expect(mat.material?.transmission).toBe(0.9);
    expect(mat.material?.iridescence).toBe(0.6);
    expect(mat.material?.normalMap).toBe('tex_norm');
    expect(mat.material?.alphaMap).toBe('tex_alpha');

    const post = World3DInputSchema.parse({
      action: 'set_post_fx',
      postFx: { toneMapping: 'agx', bloom: 0.35 },
    });
    expect((post.postFx as { toneMapping?: string }).toneMapping).toBe('agx');
  });

  it('dispatches hierarchy, CSG/Text3D, controls, LOD/terrain/XR, render graph, shaders & portal mask', () => {
    const calls: string[] = [];
    const app: Record<string, any> = {
      _world3d: {},
      reparentWorldNode: (c: string, p: string | null) => { calls.push(`reparent:${c}->${p}`); return { ok: true }; },
      getWorldNodeMatrix: () => new Float32Array(16),
      getWorldNodePosition: () => [1, 2, 3],
      setWorldMeshMorphWeights: (id: string, w: number[]) => { calls.push(`morph:${id}:${w.length}`); return { ok: true }; },
      addWorldText3D: () => { calls.push('text3d'); return { ok: true, id: 't1' }; },
      addWorldCSG: () => { calls.push('csg'); return { ok: true, id: 'csg1' }; },
      addWorldConvexHull: () => { calls.push('hull'); return { ok: true, id: 'h1' }; },
      enableWorldOrbitControls: () => { calls.push('orbit:on'); return { ok: true }; },
      attachWorldTransformControls: (id: string) => { calls.push(`tc:${id}`); return { ok: true }; },
      setWorldTransformMode: (m: string) => { calls.push(`tm:${m}`); return { ok: true }; },
      addWorldLOD: (id: string) => { calls.push(`lod:${id}`); return { ok: true }; },
      addWorldLODLevel: (id: string, obj: string) => { calls.push(`lodL:${id}:${obj}`); return { ok: true }; },
      enableWorldChunkedTerrain: () => { calls.push('terrain:on'); return { ok: true }; },
      addWorldInstancedMesh: (id: string) => { calls.push(`inst:${id}`); return { ok: true }; },
      getWorldXRStatus: () => ({ supported: false, enabled: false }),
      enableWorldXR: (f: boolean) => { calls.push(`xr:${f}`); return f; },
      createWorldRenderTarget: (id: string) => { calls.push(`rt:${id}`); return { ok: true, id, renderTarget: { toJSON: () => ({ id, width: 256, height: 256 }) } }; },
      addWorldBloomPass: (id: string) => { calls.push(`bloom:${id}`); return { ok: true, id, pass: { id } }; },
      setWorldRenderPipelineMode: (m: string) => { calls.push(`pipe:${m}`); return { ok: true, mode: m }; },
      registerWorldTexture: (id: string, spec: { data: unknown }) => { calls.push(`tex:${id}:${spec.data instanceof Uint8Array}`); return { ok: true, id, texture: { id } }; },
      registerWorldShaderMaterial: (id: string) => { calls.push(`mat:${id}`); return { ok: true, id, material: { id } }; },
      addWorldThreeMesh: (id: string) => { calls.push(`mesh:${id}`); return { ok: true, id }; },
      updateWorldMeshAttribute: (id: string, attr: string, data: unknown) => { calls.push(`attr:${id}:${attr}:${data instanceof Float32Array}`); return true; },
      setWorldPortalMask: () => { calls.push('portal:set'); return { ok: true, portal: { enabled: true } }; },
      listWorldGeometryTypes: () => [{ key: 'MeshTube' }],
      listWorldPresets: () => [],
      listWorldPostFX: () => [],
      listWorldControls: () => [],
      listWorldScale: () => [],
      listWorldThreeParity: () => [],
      listWorldMultiPass: () => [],
    };

    expect(evalWorld({ action: 'reparent_node', nodeId: 'a', parentId: 'b', keepWorldTransform: true }, app).success).toBe(true);
    expect(evalWorld({ action: 'get_node_matrix', nodeId: 'a' }, app).matrix).toHaveLength(16);
    expect(evalWorld({ action: 'set_mesh_morph_weights', meshId: 'm1', weights: [0.5, 0.2] }, app).success).toBe(true);
    expect(evalWorld({ action: 'add_text3d', text3d: { text: 'Hi' } }, app).success).toBe(true);
    expect(evalWorld({ action: 'add_csg', csg: { op: 'subtract', a: {}, b: {} } }, app).success).toBe(true);
    expect(evalWorld({ action: 'add_convex_hull', convexHull: { points: [] } }, app).success).toBe(true);
    expect(evalWorld({ action: 'enable_orbit_controls', controls: {} }, app).success).toBe(true);
    expect(evalWorld({ action: 'attach_transform_controls', nodeId: 'm1' }, app).success).toBe(true);
    expect(evalWorld({ action: 'set_transform_mode', transformMode: 'rotate' }, app).success).toBe(true);
    expect(evalWorld({ action: 'add_lod', id: 'lod1' }, app).success).toBe(true);
    expect(evalWorld({ action: 'add_lod_level', id: 'lod1', nodeId: 'm1', distance: 10 }, app).success).toBe(true);
    expect(evalWorld({ action: 'enable_chunked_terrain', terrain: { chunkSize: 32 } }, app).success).toBe(true);
    expect(evalWorld({ action: 'add_instanced_mesh', id: 'im1', instancedMesh: { count: 10 } }, app).success).toBe(true);
    expect(evalWorld({ action: 'enable_xr', enabled: true }, app).enabled).toBe(true);
    expect(evalWorld({ action: 'create_render_target', id: 'rt1', renderTarget: { width: 256, height: 256 } }, app).renderTarget).toEqual({ id: 'rt1', width: 256, height: 256 });
    expect(evalWorld({ action: 'add_bloom_pass', id: 'b1', renderPass: { strength: 0.4 } }, app).success).toBe(true);
    expect(evalWorld({ action: 'set_render_pipeline_mode', pipelineMode: 'graph' }, app).mode).toBe('graph');
    expect(evalWorld({ action: 'register_texture', id: 't1', texture: { data: [255, 0, 0, 255], width: 1, height: 1 } }, app).success).toBe(true);
    expect(evalWorld({ action: 'register_shader_material', id: 'sm1', shaderMaterial: { fragmentShader: 'void main(){}' } }, app).success).toBe(true);
    expect(evalWorld({ action: 'add_three_mesh', id: 'tm1', threeMesh: { geometry: {}, material: 'sm1' } }, app).success).toBe(true);
    expect(evalWorld({ action: 'update_mesh_attribute', meshId: 'tm1', attrName: 'position', attrData: [0, 0, 0] }, app).success).toBe(true);
    expect(evalWorld({ action: 'set_portal_mask', portalMask: { enabled: true } }, app).success).toBe(true);
    expect(evalWorld({ action: 'list_world_capabilities' }, app).geometryTypes).toEqual([{ key: 'MeshTube' }]);

    expect(calls).toContain('tex:t1:true');
    expect(calls).toContain('attr:tm1:position:true');
    expect(calls).toContain('bloom:b1');
    expect(calls).toContain('portal:set');
  });

  it('allows pinepaper_interchange export_glb when app._world3d exists', async () => {
    const code = codeGenerator.generateInterchange(InterchangeInputSchema.parse({ action: 'export_glb' }));
    let ensured = false;
    const app = {
      _world3d: {},
      ensureHeavyModules: async () => { ensured = true; },
      exportGLB: async () => new Uint8Array([0x67, 0x6c, 0x54, 0x46]).buffer,
    };
    class MockFR { result = 'data:model/gltf-binary;base64,Z2xURg=='; onload: (() => void) | null = null; readAsDataURL() { this.onload?.(); } }
    const res = await new Function('app', 'FileReader', `return (${code.replace(/^(\s*\/\/.*\n)+/, '').trim().replace(/;\s*$/, '')});`)(app, MockFR);
    expect(ensured).toBe(true);
    expect(res.success).toBe(true);
    expect(res.format).toBe('glb');
  });
});
