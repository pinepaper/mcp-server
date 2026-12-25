/**
 * Ontology tool handlers — extracted from src/tools/handlers.ts.
 *
 * Three tools form the public ontology surface:
 *   pinepaper_analyze_design   — extract a graph from a template definition
 *                                + emit JSON-LD
 *   pinepaper_validate_design  — schema validation + 5-dim quality scoring
 *   pinepaper_query_ontology   — read-only queries over the vocabulary, and what was made here
 *                                (list_types/edges/generators/effects/patterns/
 *                                math_functions, type hierarchy, subtype check,
 *                                edge/node lookup, etc.)
 *
 * All ontology code is loaded via dynamic imports — same behavior as the
 * pre-extraction switch — so the cost only hits when a query lands.
 */

import type { CallToolResult } from '../../mcp/index.js';
import { errorResult, executeOrGenerate, getExecutionMode, replyResult, type HandlerOptions } from '../handlers.js';
import { CAPTURE_GRAPH_CODE, definitionOfGraph } from '../../ontology/live-graph.js';
import type { TemplateDefinition } from '../../ontology/types.js';
import { ENGINE_EFFECT_TYPES } from '../engine-lists.js';
import { codeGenerator } from '../../types/code-generator.js';
import {
  AnalyzeDesignInputSchema,
  ValidateDesignInputSchema,
  ValidateInputSchema,
  QueryOntologyInputSchema,
  GetCanvasOntologyInputSchema,
  ErrorCodes,
} from '../../types/schemas.js';

export type OntologyHandler = (
  args: Record<string, unknown>,
  options: HandlerOptions,
) => Promise<CallToolResult>;

const inStudio = (options: HandlerOptions) => !!options.executeInBrowser && (options.executionMode ?? getExecutionMode()) !== 'code';

/** What to read: the definition given, else the scene that is open. */
async function toRead(given: Record<string, unknown> | undefined, options: HandlerOptions, toolName: string): Promise<{ definition: TemplateDefinition; doc?: Record<string, unknown> } | { refused: CallToolResult }> {
  if (given) return { definition: given as TemplateDefinition };
  if (!inStudio(options)) return { refused: errorResult(ErrorCodes.INVALID_INPUT, `${toolName} reads the open scene when no definition is given, and this server runs without a studio (PINEPAPER_EXECUTION_MODE=code). Send a definition.`) };
  const reply = await executeOrGenerate(CAPTURE_GRAPH_CODE, 'The open scene as a design graph', options, toolName);
  const got = replyResult(reply);
  if (reply.isError) return { refused: reply };
  if (got.success !== true) return { refused: errorResult(ErrorCodes.EXECUTION_ERROR, String(got.error)) };
  const doc = got.doc as Record<string, unknown>;
  if (!(doc['pp:nodes'] as unknown[] | undefined)?.length) return { refused: errorResult(ErrorCodes.INVALID_INPUT, 'The canvas has no items to read. A film made with pinepaper_draw is a drawing, not items: pinepaper_query_ontology {query:"designs"} lists those.') };
  return { definition: definitionOfGraph(doc), doc };
}

export const ontologyHandlers: Record<string, OntologyHandler> = {
  pinepaper_get_canvas_ontology: async (args, options) => {
    const input = GetCanvasOntologyInputSchema.parse(args);
    const code = codeGenerator.generateGetCanvasOntology({
      maxItems: input.maxItems,
      maxChildren: input.maxChildren,
      includeViewport: input.includeViewport,
    });
    return executeOrGenerate(code, 'Captures canvas as pp: ontology', options, 'pinepaper_get_canvas_ontology');
  },

  pinepaper_analyze_design: async (args, options) => {
    const input = AnalyzeDesignInputSchema.parse(args);
    const read = await toRead(input.definition, options, 'pinepaper_analyze_design');
    if ('refused' in read) return read.refused;
    const { DesignGraph } = await import('../../ontology/index.js');
    const dg = new DesignGraph();
    const graph = dg.extractFromDefinition(read.definition);
    // The studio's own document of the open scene is the fuller one: groups, masks and the 3D stage are in it.
    const jsonLd = read.doc ?? dg.toJsonLd(graph);
    return {
      content: [{
        type: 'text' as const,
        text: JSON.stringify({
          templateId: graph.templateId,
          templateName: graph.templateName,
          category: graph.category,
          dimensions: graph.dimensions,
          duration: graph.duration,
          nodeCount: graph.nodes.length,
          edgeCount: graph.edges.length,
          nodeTypes: Object.fromEntries(
            Object.entries(graph.fingerprint?.nodeTypeCounts || {}).sort((a, b) => b[1] - a[1]),
          ),
          edgeTypes: Object.fromEntries(
            Object.entries(graph.fingerprint?.edgeTypeCounts || {}).sort((a, b) => b[1] - a[1]),
          ),
          patterns: graph.patterns,
          mathFunctions: graph.mathFunctions,
          generator: graph.generator,
          semantics: graph.semantics,
          fingerprint: graph.fingerprint,
          jsonLd,
        }),
      }],
    };
  },

  pinepaper_validate_design: async (args, options) => {
    const input = ValidateDesignInputSchema.parse(args);
    const read = await toRead(input.definition, options, 'pinepaper_validate_design');
    if ('refused' in read) return read.refused;
    const { DesignGraph, KnowledgeGraphValidator, QUALITY_WEIGHTS, validateDefinitionSemantics } = await import('../../ontology/index.js');
    const dg = new DesignGraph();
    const validator = new KnowledgeGraphValidator();
    const definition = read.definition;
    const validation = validator.validateTemplate(definition);
    let quality = null;
    // The score is made for template documents: it counts a description, tags, moods and movement. A clean page got 0.07, "basic".
    if (validation.valid && !read.doc) {
      const graph = dg.extractFromDefinition(definition);
      quality = validator.scoreQuality(definition, graph);
      const data = definition.data ?? {}, items = data.items ?? [];
      const still = !(definition.duration! > 0) && !(data.relations ?? []).length && !data.backgroundGenerator && !items.some((i) => (i.animationType && i.animationType !== 'none') || (i.keyframes ?? []).length);
      if (still) {
        const { animationDesign: _motion, ...dimensions } = quality.dimensions; void _motion;
        const score = Math.round((quality.score / (1 - QUALITY_WEIGHTS.animationDesign)) * 1000) / 1000;
        quality = { score, tier: score >= 0.8 ? 'excellent' : score >= 0.6 ? 'good' : score >= 0.4 ? 'fair' : 'basic', dimensions, note: 'nothing in it moves, so movement is not counted.' };
      }
    }
    const noScore = read.doc ? { qualityNote: 'no score for an open scene: the score is for template documents, and counts their description, tags and moods. How this page looks: pinepaper_lint_scene and pinepaper_accessibility_check, and a picture.' } : {};
    // Structured semantic diagnostics (FxTool's S3.4 OntologyValidator, ported) — dangling
    // relation targets, unknown item/relation types (+nearest-id), duplicate edges,
    // relation cycles, keyframe order/easing. Runs Node-side, no browser round-trip.
    const semantics = validateDefinitionSemantics(definition);
    return {
      content: [{
        type: 'text' as const,
        text: JSON.stringify({ validation, quality, ...noScore, diagnostics: semantics }, null, 2),
      }],
    };
  },

  // Semantic validation of the LIVE scene or a proposed op (FxTool OntologyValidator).
  // Distinct from validate_design (server-side template scoring): this runs in the
  // browser and returns structured diagnostics {code, severity, message, target, fix}.
  pinepaper_validate: async (args, options) => {
    const input = ValidateInputSchema.parse(args);
    const code = codeGenerator.generateValidate(input);
    return executeOrGenerate(
      code,
      'Semantic validation — structured diagnostics (references, relation types, params, cycles)',
      options,
      'pinepaper_validate',
    );
  },

  pinepaper_query_ontology: async (args, options) => {
    const input = QueryOntologyInputSchema.parse(args);
    const { PP_VOCABULARY, RELATION_TYPE_MAP, ITEM_TYPE_MAP } = await import('../../ontology/vocabulary.js');
    const { suggestTypo } = await import('../../ontology/hints.js');
    const { DesignGraph } = await import('../../ontology/design-graph.js');
    const dg = new DesignGraph();

    const noCategory = (defs: Record<string, unknown>) => errorResult(ErrorCodes.INVALID_INPUT, `Nothing in category "${input.category}". Categories: ${[...new Set(Object.values(defs).map((d) => (d as { category?: string }).category).filter((c) => c && c !== 'abstract'))].join(', ')}.`);
    const ofCategory = (defs: Record<string, unknown>) => Object.fromEntries(Object.entries(defs).filter(([, d]) => !input.category || (d as { category?: string }).category === input.category));
    const uncategorised = (what: string) => (input.category ? { note: `${what} have no categories, so "${input.category}" was not used: these are all of them.` } : {});
    // A type and a relation have two names each: the one an item is made with, and the one here ("circle" is pp:Circle).
    const named = (name: string, keys: Record<string, unknown>, map: Readonly<Record<string, string>>) => Object.keys(keys).find((k) => k.toLowerCase() === name.toLowerCase()) ?? map[name] ?? map[name.toLowerCase()];
    const nearest = (name: string, map: Readonly<Record<string, string>>) => { const near = suggestTypo(name.replace(/^pp:/i, ''), Object.keys(map)); return near ? ` The nearest is "${near}" (${map[near]}).` : ''; };
    const typeOf = (name: string) => named(name, PP_VOCABULARY.types, ITEM_TYPE_MAP);
    const noType = (name: string) => errorResult(ErrorCodes.INVALID_INPUT, `There is no item type "${name}".${nearest(name, ITEM_TYPE_MAP)} Types: ${Object.keys(ITEM_TYPE_MAP).join(', ')}.`);
    let result: unknown;
    switch (input.query) {
      case 'designs': {
        const { findDesigns } = await import('../../ontology/designs.js');
        result = await findDesigns(input.search);
        break;
      }
      case 'drawing_functions': {
        const { findParts, PARTS } = await import('../../draw/parts/index.js');
        result = (input.search ? findParts(input.search) : PARTS).map((p) => ({ '@type': 'pp:DrawingFunction', '@id': `pp:draw/${p.name}`, name: p.name, makes: p.makes, call: p.call, example: p.example }));
        break;
      }
      case 'list_types': {
        const entries = Object.entries(PP_VOCABULARY.types);
        // A type has no category of its own: the abstract kinds above it are what a category names (shape: pp:CanvasShape).
        const under = (key: string) => dg.getTypeHierarchy(key).slice(1).map((t) => t.replace(/^pp:(Canvas)?/, '').toLowerCase());
        const wanted = input.category?.replace(/^pp:/, '').replace(/^canvas/i, '').replace(/s$/i, '').toLowerCase();
        const filtered = entries.filter(([key, def]) => (input.includeAbstract || !(def as { abstract?: boolean }).abstract) && (!wanted || under(key).includes(wanted)));
        if (wanted && !filtered.length) {
          const all = entries.filter(([, def]) => (def as { abstract?: boolean }).abstract).map(([key]) => key.replace(/^pp:(Canvas)?/, '').toLowerCase());
          return errorResult(ErrorCodes.INVALID_INPUT, `No types in category "${input.category}". Categories: ${all.join(', ')}.`);
        }
        result = Object.fromEntries(filtered);
        break;
      }
      case 'list_edges':
      case 'list_math_functions': {
        const defs = input.query === 'list_edges' ? PP_VOCABULARY.edges : PP_VOCABULARY.mathFunctions, some = ofCategory(defs);
        if (!Object.keys(some).length) return noCategory(defs);
        result = some;
        break;
      }
      case 'list_generators': {
        const known = ofCategory(PP_VOCABULARY.generators);
        // The vocabulary describes some; the studio knows which ones it can run. Both, when a studio is there to ask.
        const live = inStudio(options) ? replyResult(await executeOrGenerate(codeGenerator.generateListGenerators(), 'Generators the studio can run', options, 'pinepaper_query_ontology')) : {};
        const running = Array.isArray(live.generators) ? (live.generators as Array<{ name: string; category?: string; description?: string }>) : null;
        if (!running && !Object.keys(known).length) return noCategory(PP_VOCABULARY.generators);
        if (!running) { result = { ...known, partial: true, note: 'No studio answered, so this is the vocabulary\'s list. pinepaper_list_generators asks the studio.' }; break; }
        const wanted = input.category ? running.filter((g) => g.category === input.category || (PP_VOCABULARY.generators[g.name] as { category?: string } | undefined)?.category === input.category) : running;
        if (!wanted.length) return noCategory(Object.fromEntries(running.map((g) => [g.name, g])));
        result = { ...Object.fromEntries(wanted.map((g) => [g.name, { category: g.category, description: g.description, ...(PP_VOCABULARY.generators[g.name] ?? {}) }])), ...(live.partial ? { partial: true, note: live.note } : {}) };
        break;
      }
      case 'list_effects': {
        result = input.category ? { effects: [...ENGINE_EFFECT_TYPES], ...uncategorised('effects') } : [...ENGINE_EFFECT_TYPES];
        break;
      }
      case 'list_patterns': {
        result = { ...PP_VOCABULARY.patterns, ...uncategorised('patterns') };
        break;
      }
      case 'type_hierarchy':
      case 'type_children':
      case 'type_properties':
      case 'animatable_properties': {
        if (!input.ppType) return errorResult(ErrorCodes.INVALID_INPUT, `ppType is required for ${input.query}`);
        const type = typeOf(input.ppType);
        if (!type) return noType(input.ppType);
        result = input.query === 'type_hierarchy' ? dg.getTypeHierarchy(type) : input.query === 'type_children' ? dg.getTypeChildren(type) : input.query === 'type_properties' ? dg.getPropertiesFor(type) : dg.getAnimatableProperties(type);
        break;
      }
      case 'is_subtype': {
        if (!input.typeA || !input.typeB) return errorResult(ErrorCodes.INVALID_INPUT, 'typeA and typeB are required for is_subtype');
        const a = typeOf(input.typeA), b = typeOf(input.typeB);
        if (!a || !b) return noType(a ? input.typeB : input.typeA);
        result = { isSubtype: dg.isSubtypeOf(a, b) };
        break;
      }
      case 'node_type': {
        if (!input.itemType) return errorResult(ErrorCodes.INVALID_INPUT, 'itemType is required for node_type');
        const ppType = typeOf(input.itemType);
        if (!ppType) return noType(input.itemType);
        result = { ppType };
        break;
      }
      case 'edge_type':
      case 'edge_info': {
        const name = input.relationName || (input.query === 'edge_info' ? input.ppType : undefined);
        if (!name) return errorResult(ErrorCodes.INVALID_INPUT, input.query === 'edge_info' ? 'relationName or ppType is required for edge_info' : 'relationName is required for edge_type');
        const ppEdge = named(name, PP_VOCABULARY.edges, RELATION_TYPE_MAP);
        if (!ppEdge) return errorResult(ErrorCodes.INVALID_INPUT, `There is no relation "${name}".${nearest(name, RELATION_TYPE_MAP)} list_edges lists them.`);
        result = input.query === 'edge_type' ? { ppEdge } : PP_VOCABULARY.edges[ppEdge];
        break;
      }
      default:
        return errorResult(ErrorCodes.INVALID_INPUT, `Unknown query: ${input.query}`);
    }

    return {
      content: [{
        type: 'text' as const,
        text: JSON.stringify(result, null, 2),
      }],
    };
  },
};
