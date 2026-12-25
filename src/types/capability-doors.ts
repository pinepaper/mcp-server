/**
 * Which tool takes what the studio's catalogue lists. The catalogue names the studio's own methods, which no assistant
 * can call, and holds entries that no tool of this server takes: a recommendation made from it was refused by the very
 * tool it pointed at. `$` in the arguments stands for the entry's key.
 */
import { ApplyEffectInputSchema, DeformInputSchema, MaskPresetSchema, MaskTypeSchema, RelationTypeSchema } from './schemas.js';

export interface Door { tool: string; args?: Record<string, unknown>; /** Only these keys; every key when absent. */ only?: readonly string[]; /** What the call wants besides, or what comes before it. */ needs?: string }

const deforms = DeformInputSchema.shape.preset.unwrap().options as readonly string[];

export const CAPABILITY_DOORS: Readonly<Record<string, readonly Door[]>> = {
  style: [{ tool: 'pinepaper_text_style', args: { action: 'apply_style', styleKey: '$' }, needs: 'itemId of a text' }],
  effect: [{ tool: 'pinepaper_text_effect', args: { action: 'apply', effect: '$' }, needs: 'itemId of a plain text' }],
  deform: [{ tool: 'pinepaper_deform', args: { action: 'apply', preset: '$' }, only: deforms, needs: 'itemId' }],
  entrance: [{ tool: 'pinepaper_flip', args: { action: 'apply', enter: '$' }, needs: 'pinepaper_flip { action: "record" } first, then add the items that shall enter, then this' }],
  animation: [{ tool: 'pinepaper_animate', args: { animationType: '$' }, needs: 'itemId' }],
  generator: [{ tool: 'pinepaper_execute_generator', args: { generatorName: '$' } }],
  collage: [{ tool: 'pinepaper_create_letter_collage', args: { style: '$' }, needs: 'text' }],
  palette: [{ tool: 'pinepaper_create_letter_collage', args: { palette: '$' }, needs: 'text' }],
  mask: [{ tool: 'pinepaper_apply_animated_mask', args: { preset: '$' }, only: MaskPresetSchema.options, needs: 'itemId' }],
  maskShape: [{ tool: 'pinepaper_apply_custom_mask', args: { maskType: '$' }, only: MaskTypeSchema.options, needs: 'itemId and keyframes' }],
  cutout: [{ tool: 'pinepaper_cutout_style', args: { action: 'apply', preset: '$' }, needs: 'itemId of a picture' }],
  // The studio also lists its effects and deforms as relations, by effect_<name> and deform_<name>.
  relation: [
    { tool: 'pinepaper_add_relation', args: { relationType: '$' }, only: RelationTypeSchema.options, needs: 'sourceId, and mostly targetId' },
    { tool: 'pinepaper_apply_effect', args: { effectType: '$' }, only: ApplyEffectInputSchema.shape.effectType.options.map((e) => `effect_${e}`), needs: 'itemId' },
    { tool: 'pinepaper_deform', args: { action: 'apply', preset: '$' }, only: deforms.map((d) => `deform_${d}`), needs: 'itemId' },
  ],
  light: [{ tool: 'pinepaper_relight', args: { action: 'set', lights: [{ type: '$' }] }, needs: 'x and y for a point light, dir for a directional one' }],
  stroke: [{ tool: 'pinepaper_design_medium', args: { action: 'sdf_stroke' }, needs: 'points' }],
  shaderNode: [{ tool: 'pinepaper_shader_graph', needs: 'an action and a graph with a node of this type' }],
  ...Object.fromEntries(['Geometry', 'Preset', 'PostFX', 'Controls', 'Scale', 'MultiPass', 'ThreeParity'].map((k) => [`world3d${k}`, [{ tool: 'pinepaper_world3d', needs: 'an action; describe names what a world takes' }]])),
};
