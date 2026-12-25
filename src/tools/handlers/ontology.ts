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
    const { DesignGraph, KnowledgeGraphValidator, validateDefinitionSemantics } = await import('../../ontology/index.js');
    const dg = new DesignGraph();
    const validator = new KnowledgeGraphValidator();
    const definition = read.definition;
    const validation = validator.validateTemplate(definition);
    let quality = null;
    if (validation.valid) {
      const graph = dg.extractFromDefinition(definition);
      quality = validator.scoreQuality(definition, graph);
    }
    // Structured semantic diagnostics (FxTool's S3.4 OntologyValidator, ported) — dangling
    // relation targets, unknown item/relation types (+nearest-id), duplicate edges,
    // relation cycles, keyframe order/easing. Runs Node-side, no browser round-trip.
    const semantics = validateDefinitionSemantics(definition);
    return {
      content: [{
        type: 'text' as const,
        text: JSON.stringify({ validation, quality, diagnostics: semantics }, null, 2),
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
    const { PP_VOCABULARY, RELATION_TYPE_MAP } = await import('../../ontology/vocabulary.js');
    const { DesignGraph } = await import('../../ontology/design-graph.js');
    const dg = new DesignGraph();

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
        const filtered = entries.filter(([_key, def]) => {
          if (input.category && (def as any).category !== input.category) return false;
          if (!input.includeAbstract && (def as any).abstract) return false;
          return true;
        });
        result = Object.fromEntries(filtered);
        break;
      }
      case 'list_edges': {
        const entries = Object.entries(PP_VOCABULARY.edges);
        const filtered = input.category
          ? entries.filter(([, def]) => (def as any).category === input.category)
          : entries;
        result = Object.fromEntries(filtered);
        break;
      }
      case 'list_generators': {
        const entries = Object.entries(PP_VOCABULARY.generators);
        const filtered = input.category
          ? entries.filter(([, def]) => (def as any).category === input.category)
          : entries;
        const known = Object.fromEntries(filtered);
        // The vocabulary describes some; the studio knows which ones it can run. Both, when a studio is there to ask.
        const live = inStudio(options) ? replyResult(await executeOrGenerate(codeGenerator.generateListGenerators(), 'Generators the studio can run', options, 'pinepaper_query_ontology')) : {};
        const running = Array.isArray(live.generators) ? (live.generators as Array<{ name: string; category?: string; description?: string }>) : null;
        if (!running) { result = { ...known, partial: true, note: 'No studio answered, so this is the vocabulary\'s list. pinepaper_list_generators asks the studio.' }; break; }
        const wanted = input.category ? running.filter((g) => g.category === input.category || (PP_VOCABULARY.generators[g.name] as { category?: string } | undefined)?.category === input.category) : running;
        result = { ...Object.fromEntries(wanted.map((g) => [g.name, { category: g.category, description: g.description, ...(PP_VOCABULARY.generators[g.name] ?? {}) }])), ...(live.partial ? { partial: true, note: live.note } : {}) };
        break;
      }
      case 'list_effects': {
        result = [...ENGINE_EFFECT_TYPES];
        break;
      }
      case 'list_patterns': {
        result = PP_VOCABULARY.patterns;
        break;
      }
      case 'list_math_functions': {
        result = PP_VOCABULARY.mathFunctions;
        break;
      }
      case 'type_hierarchy': {
        if (!input.ppType) return errorResult(ErrorCodes.INVALID_INPUT, 'ppType is required for type_hierarchy');
        result = dg.getTypeHierarchy(input.ppType);
        break;
      }
      case 'type_children': {
        if (!input.ppType) return errorResult(ErrorCodes.INVALID_INPUT, 'ppType is required for type_children');
        result = dg.getTypeChildren(input.ppType);
        break;
      }
      case 'type_properties': {
        if (!input.ppType) return errorResult(ErrorCodes.INVALID_INPUT, 'ppType is required for type_properties');
        result = dg.getPropertiesFor(input.ppType);
        break;
      }
      case 'animatable_properties': {
        if (!input.ppType) return errorResult(ErrorCodes.INVALID_INPUT, 'ppType is required for animatable_properties');
        result = dg.getAnimatableProperties(input.ppType);
        break;
      }
      case 'is_subtype': {
        if (!input.typeA || !input.typeB) return errorResult(ErrorCodes.INVALID_INPUT, 'typeA and typeB are required for is_subtype');
        result = { isSubtype: dg.isSubtypeOf(input.typeA, input.typeB) };
        break;
      }
      case 'edge_info': {
        const edgeName = input.relationName || input.ppType;
        if (!edgeName) return errorResult(ErrorCodes.INVALID_INPUT, 'relationName or ppType is required for edge_info');
        const ppEdge = PP_VOCABULARY.edges[edgeName] || PP_VOCABULARY.edges[RELATION_TYPE_MAP[edgeName] || ''];
        result = ppEdge || { error: `Unknown edge: ${edgeName}` };
        break;
      }
      case 'node_type': {
        if (!input.itemType) return errorResult(ErrorCodes.INVALID_INPUT, 'itemType is required for node_type');
        result = { ppType: dg.getNodeType(input.itemType) };
        break;
      }
      case 'edge_type': {
        if (!input.relationName) return errorResult(ErrorCodes.INVALID_INPUT, 'relationName is required for edge_type');
        result = { ppEdge: dg.getEdgeType(input.relationName) };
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
