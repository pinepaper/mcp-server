/**
 * Base Translation Template
 *
 * This file contains the structure for all translations.
 * Each locale file should follow this structure.
 *
 * Tool descriptions are kept in English for AI/LLM processing,
 * but UI-facing strings (names, errors, success messages) are translated.
 */

import { TranslationKeys } from '../types.js';
import { en } from './en.js';

/**
 * Merge tool overrides onto the English baseline so every locale has complete,
 * non-empty tool names, descriptions, and parameter descriptions.
 */
function mergeTools(overrides?: TranslationKeys['tools']): TranslationKeys['tools'] {
  const merged: TranslationKeys['tools'] = {};
  for (const [toolName, enTool] of Object.entries(en.tools)) {
    const ov = overrides?.[toolName];
    const params = enTool.params || ov?.params
      ? { ...(enTool.params ?? {}), ...(ov?.params ?? {}) }
      : undefined;
    merged[toolName] = {
      name: ov?.name?.trim() ? ov.name : enTool.name,
      description: ov?.description?.trim() ? ov.description : enTool.description,
      ...(params ? { params } : {}),
    };
  }
  return merged;
}

/**
 * Creates a base translation with common tool descriptions.
 * Tool descriptions remain in English for optimal AI understanding,
 * while user-facing messages are translated.
 */
export function createBaseTranslation(overrides: Partial<TranslationKeys>): TranslationKeys {
  const base: TranslationKeys = {
    tools: mergeTools(overrides.tools),

    errors: {
      itemNotFound: overrides.errors?.itemNotFound || 'Item not found: {{itemId}}',
      invalidRelation: overrides.errors?.invalidRelation || 'Invalid relation: {{relationType}}',
      invalidParams: overrides.errors?.invalidParams || 'Invalid parameters: {{details}}',
      generatorNotFound: overrides.errors?.generatorNotFound || 'Generator not found: {{generatorName}}',
      exportFailed: overrides.errors?.exportFailed || 'Export failed: {{reason}}',
      executionError: overrides.errors?.executionError || 'Execution error: {{message}}',
      validationError: overrides.errors?.validationError || 'Validation error: {{message}}',
      unknownTool: overrides.errors?.unknownTool || 'Unknown tool: {{toolName}}',
      apiKeyRequired: overrides.errors?.apiKeyRequired || 'API key required',
      apiKeyInvalid: overrides.errors?.apiKeyInvalid || 'Invalid API key',
      apiKeyExpired: overrides.errors?.apiKeyExpired || 'API key expired',
      rateLimitExceeded: overrides.errors?.rateLimitExceeded || 'Rate limit exceeded. Try again in {{seconds}} seconds.',
    },

    success: {
      itemCreated: overrides.success?.itemCreated || 'Created {{itemType}} at position ({{x}}, {{y}})',
      itemModified: overrides.success?.itemModified || 'Modified item {{itemId}}',
      itemDeleted: overrides.success?.itemDeleted || 'Deleted item {{itemId}}',
      relationAdded: overrides.success?.relationAdded || 'Added {{relationType}} relation: {{sourceId}} → {{targetId}}',
      relationRemoved: overrides.success?.relationRemoved || 'Removed relation between {{sourceId}} and {{targetId}}',
      animationApplied: overrides.success?.animationApplied || 'Applied {{animationType}} animation to {{itemId}}',
      generatorExecuted: overrides.success?.generatorExecuted || 'Executed {{generatorName}} generator',
      effectApplied: overrides.success?.effectApplied || 'Applied {{effectType}} effect to {{itemId}}',
      backgroundSet: overrides.success?.backgroundSet || 'Set background color to {{color}}',
      canvasSizeSet: overrides.success?.canvasSizeSet || 'Set canvas size to {{width}}×{{height}}',
      exported: overrides.success?.exported || 'Exported {{format}} successfully',
    },

    itemTypes: {
      text: overrides.itemTypes?.text || 'Text',
      circle: overrides.itemTypes?.circle || 'Circle',
      star: overrides.itemTypes?.star || 'Star',
      rectangle: overrides.itemTypes?.rectangle || 'Rectangle',
      triangle: overrides.itemTypes?.triangle || 'Triangle',
      polygon: overrides.itemTypes?.polygon || 'Polygon',
      ellipse: overrides.itemTypes?.ellipse || 'Ellipse',
      path: overrides.itemTypes?.path || 'Path',
      line: overrides.itemTypes?.line || 'Line',
      arc: overrides.itemTypes?.arc || 'Arc',
    },

    relationTypes: {
      orbits: overrides.relationTypes?.orbits || 'Orbits',
      follows: overrides.relationTypes?.follows || 'Follows',
      attached_to: overrides.relationTypes?.attached_to || 'Attached to',
      maintains_distance: overrides.relationTypes?.maintains_distance || 'Maintains distance',
      points_at: overrides.relationTypes?.points_at || 'Points at',
      mirrors: overrides.relationTypes?.mirrors || 'Mirrors',
      parallax: overrides.relationTypes?.parallax || 'Parallax',
      bounds_to: overrides.relationTypes?.bounds_to || 'Bounds to',
    },

    animationTypes: {
      pulse: overrides.animationTypes?.pulse || 'Pulse',
      rotate: overrides.animationTypes?.rotate || 'Rotate',
      bounce: overrides.animationTypes?.bounce || 'Bounce',
      fade: overrides.animationTypes?.fade || 'Fade',
      wobble: overrides.animationTypes?.wobble || 'Wobble',
      slide: overrides.animationTypes?.slide || 'Slide',
      typewriter: overrides.animationTypes?.typewriter || 'Typewriter',
    },

    generators: {
      drawSunburst: overrides.generators?.drawSunburst || 'Sunburst',
      drawSunsetScene: overrides.generators?.drawSunsetScene || 'Sunset Scene',
      drawGrid: overrides.generators?.drawGrid || 'Grid',
      drawStackedCircles: overrides.generators?.drawStackedCircles || 'Stacked Circles',
      drawCircuit: overrides.generators?.drawCircuit || 'Circuit Board',
      drawWaves: overrides.generators?.drawWaves || 'Waves',
      drawPattern: overrides.generators?.drawPattern || 'Pattern',
    },

    common: {
      at: overrides.common?.at || 'at',
      with: overrides.common?.with || 'with',
      to: overrides.common?.to || 'to',
      from: overrides.common?.from || 'from',
      position: overrides.common?.position || 'position',
      radius: overrides.common?.radius || 'radius',
      color: overrides.common?.color || 'color',
      speed: overrides.common?.speed || 'speed',
      duration: overrides.common?.duration || 'duration',
    },
  };

  return base;
}
