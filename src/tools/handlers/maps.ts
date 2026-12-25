/**
 * Map tool handlers — four action-dispatched tools (was 23 thin wrappers,
 * per the v1.5.4 critical-review consolidation).
 *
 *   pinepaper_map           — load + viewport control
 *   pinepaper_map_regions   — highlight / select / color / label / marker
 *   pinepaper_map_animation — animate regions / wave / stop
 *   pinepaper_map_data      — CSV + GeoJSON import/export, source info
 *
 * Splitting along these seams (instead of collapsing all 23 into one
 * tool) keeps each action-enum small enough that the LLM can pick
 * confidently, while still trimming 19 entries from the tool listing.
 * Each handler parses its Zod schema, dispatches to codeGenerator.
 */

import type { CallToolResult } from '../../mcp/index.js';
import { errorResult, executeOrGenerate, type HandlerOptions } from '../handlers.js';
import { codeGenerator, STOP_GLOBE_JS } from '../../types/code-generator.js';
import {
  LoadMapInputSchema,
  HighlightRegionsInputSchema,
  UnhighlightRegionsInputSchema,
  ApplyDataColorsInputSchema,
  AddMarkerInputSchema,
  AddMapLabelsInputSchema,
  PanMapInputSchema,
  ZoomMapInputSchema,
  ImportCustomMapInputSchema,
  GetRegionAtPointInputSchema,
  AnimateMapRegionsInputSchema,
  AnimateMapWaveInputSchema,
  StopMapAnimationsInputSchema,
  ExportMapRegionCSVInputSchema,
  ImportMapRegionCSVInputSchema,
  SelectMapRegionsInputSchema,
  DeselectMapRegionsInputSchema,
  GlobeEnableInputSchema,
  GlobeRotateToInputSchema,
  GlobeSpinInputSchema,
  WorldTourInputSchema,
  StopWorldTourInputSchema,
  PinToGlobeInputSchema,
  TourItemInputSchema,
  ErrorCodes,
} from '../../types/schemas.js';

export type MapHandler = (
  args: Record<string, unknown>,
  options: HandlerOptions,
) => Promise<CallToolResult>;

// ---------------------------------------------------------------------------
// pinepaper_map — load + viewport control
// ---------------------------------------------------------------------------

async function dispatchMap(args: Record<string, unknown>, options: HandlerOptions): Promise<CallToolResult> {
  const action = args.action as string;
  switch (action) {
    case 'load': {
      const input = LoadMapInputSchema.parse(args);
      const code = codeGenerator.generateLoadMap(input);
      return executeOrGenerate(code, `Loads ${input.mapId} map with ${input.projection || 'default'} projection`, options, 'pinepaper_map');
    }
    case 'pan': {
      const input = PanMapInputSchema.parse(args);
      const code = codeGenerator.generatePanMap(input);
      return executeOrGenerate(code, `Pans map to [${input.lat}, ${input.lon}]`, options, 'pinepaper_map');
    }
    case 'zoom': {
      const input = ZoomMapInputSchema.parse(args);
      const code = codeGenerator.generateZoomMap(input);
      return executeOrGenerate(code, `Sets map zoom level to ${input.level}`, options, 'pinepaper_map');
    }
    case 'export_config': {
      const code = codeGenerator.generateExportMap();
      return executeOrGenerate(code, 'Exports map configuration', options, 'pinepaper_map');
    }
    case 'import_custom': {
      // The docs said `geojson`; the schema wanted `geoJson`, so the documented
      // call failed "Either url or geoJson" (gate D3, 1.6.19). Both work.
      // The projection and the colours stand beside the source as well as in options.
      const top = Object.fromEntries(['projection', 'fillColor', 'strokeColor', 'strokeWidth', 'center', 'scale'].filter((k) => args[k] !== undefined).map((k) => [k, args[k]]));
      const input = ImportCustomMapInputSchema.parse({ ...args, geoJson: args.geoJson ?? args.geojson, options: { ...top, ...((args.options as Record<string, unknown>) ?? {}) } });
      const code = codeGenerator.generateImportCustomMap(input);
      return executeOrGenerate(code, input.url ? 'Imports custom map from URL' : 'Imports custom GeoJSON map', options, 'pinepaper_map');
    }
    default:
      return errorResult(
        ErrorCodes.INVALID_INPUT,
        `Unknown pinepaper_map action "${action}". Valid: load, pan, zoom, export_config, import_custom.`,
      );
  }
}

// ---------------------------------------------------------------------------
// pinepaper_map_regions — region styling + selection
// ---------------------------------------------------------------------------

async function dispatchMapRegions(args: Record<string, unknown>, options: HandlerOptions): Promise<CallToolResult> {
  const action = args.action as string;
  switch (action) {
    case 'highlight': {
      // The tool docs put color / opacity / strokeColor / strokeWidth at the
      // TOP level; the schema reads them from options, so they were stripped
      // and every highlight came out the default blue. Folded in
      // here; a value in options still wins.
      const top: Record<string, unknown> = {};
      for (const k of ['color', 'fillColor', 'fill', 'strokeColor', 'stroke', 'strokeWidth', 'opacity']) {
        if (args[k] !== undefined) top[k] = args[k];
      }
      const input = HighlightRegionsInputSchema.parse(Object.keys(top).length
        ? { ...args, options: { ...top, ...((args.options as Record<string, unknown>) ?? {}) } }
        : args);
      const code = codeGenerator.generateHighlightRegions(input);
      return executeOrGenerate(code, `Highlights ${input.regionIds.length} region(s) on the map`, options, 'pinepaper_map_regions');
    }
    case 'unhighlight': {
      const input = UnhighlightRegionsInputSchema.parse(args);
      const code = codeGenerator.generateUnhighlightRegions(input);
      return executeOrGenerate(code, 'Removes region highlights', options, 'pinepaper_map_regions');
    }
    case 'apply_colors': {
      const input = ApplyDataColorsInputSchema.parse(args);
      const code = codeGenerator.generateApplyDataColors(input);
      const regionCount = Object.keys(input.data).length;
      return executeOrGenerate(code, `Applies choropleth coloring to ${regionCount} region(s)`, options, 'pinepaper_map_regions');
    }
    case 'add_marker': {
      const input = AddMarkerInputSchema.parse(args);
      const code = codeGenerator.generateAddMarker(input);
      return executeOrGenerate(code, `Adds marker at [${input.lat}, ${input.lon}]${input.label ? `: ${input.label}` : ''}`, options, 'pinepaper_map_regions');
    }
    case 'add_labels': {
      // The look of the labels comes as style or options, or beside the regions, and the size and colour go by several names.
      const look: Record<string, unknown> = { ...args, ...((args.options as Record<string, unknown>) ?? {}), ...((args.style as Record<string, unknown>) ?? {}) };
      const input = AddMapLabelsInputSchema.parse({ regions: args.regions ?? args.regionIds, options: { ...look, fontSize: look.fontSize ?? look.size, fontColor: look.fontColor ?? look.color ?? look.fillColor } });
      const code = codeGenerator.generateAddMapLabels(input);
      return executeOrGenerate(code, 'Adds labels to map regions', options, 'pinepaper_map_regions');
    }
    case 'get_at_point': {
      const input = GetRegionAtPointInputSchema.parse(args);
      const code = codeGenerator.generateGetRegionAtPoint(input);
      return executeOrGenerate(code, `Gets region at point [${input.x}, ${input.y}]`, options, 'pinepaper_map_regions');
    }
    case 'select': {
      const input = SelectMapRegionsInputSchema.parse(args);
      const code = codeGenerator.generateSelectMapRegions(input);
      return executeOrGenerate(code, `Selects ${input.regionIds.length} map region(s)`, options, 'pinepaper_map_regions');
    }
    case 'deselect': {
      const input = DeselectMapRegionsInputSchema.parse(args);
      const code = codeGenerator.generateDeselectMapRegions(input);
      return executeOrGenerate(code, 'Deselects map regions', options, 'pinepaper_map_regions');
    }
    case 'get_highlighted': {
      const code = codeGenerator.generateGetHighlightedMapRegions();
      return executeOrGenerate(code, 'Gets list of highlighted map regions', options, 'pinepaper_map_regions');
    }
    default:
      return errorResult(
        ErrorCodes.INVALID_INPUT,
        `Unknown pinepaper_map_regions action "${action}". Valid: highlight, unhighlight, apply_colors, add_marker, add_labels, get_at_point, select, deselect, get_highlighted.`,
      );
  }
}

// ---------------------------------------------------------------------------
// pinepaper_map_animation — region animations
// ---------------------------------------------------------------------------

async function dispatchMapAnimation(args: Record<string, unknown>, options: HandlerOptions): Promise<CallToolResult> {
  const action = args.action as string;
  switch (action) {
    case 'animate_regions': {
      const input = AnimateMapRegionsInputSchema.parse(args);
      const code = codeGenerator.generateAnimateMapRegions(input);
      const regionCount = Object.keys(input.regions).length;
      return executeOrGenerate(code, `Animates ${regionCount} map region(s) over ${input.duration || 5}s`, options, 'pinepaper_map_animation');
    }
    case 'animate_wave': {
      // The engine's wave always covers EVERY region; a regions list was
      // dropped and the call succeeded anyway (gate run 2, 1.6.19).
      if (args.regions !== undefined) {
        return errorResult(ErrorCodes.INVALID_INPUT,
          'animate_wave runs across every region and cannot take a regions list. To animate only some regions, use animate_regions with keyframes per region id.');
      }
      const input = AnimateMapWaveInputSchema.parse(args);
      const code = codeGenerator.generateAnimateMapWave(input);
      return executeOrGenerate(code, `Creates ${input.waveDirection || 'horizontal'} wave animation`, options, 'pinepaper_map_animation');
    }
    case 'stop': {
      // The other map tools call the list regionIds.
      const input = StopMapAnimationsInputSchema.parse({ ...args, regions: args.regions ?? args.regionIds });
      const code = codeGenerator.generateStopMapAnimations(input);
      return executeOrGenerate(code, 'Stops map region animations', options, 'pinepaper_map_animation');
    }
    case 'get_animated': {
      const code = codeGenerator.generateGetAnimatedMapRegions();
      return executeOrGenerate(code, 'Gets list of animated map regions', options, 'pinepaper_map_animation');
    }
    default:
      return errorResult(
        ErrorCodes.INVALID_INPUT,
        `Unknown pinepaper_map_animation action "${action}". Valid: animate_regions, animate_wave, stop, get_animated.`,
      );
  }
}

// ---------------------------------------------------------------------------
// pinepaper_map_data — CSV / GeoJSON import-export + source info
// ---------------------------------------------------------------------------

async function dispatchMapData(args: Record<string, unknown>, options: HandlerOptions): Promise<CallToolResult> {
  const action = args.action as string;
  switch (action) {
    case 'export_csv': {
      const input = ExportMapRegionCSVInputSchema.parse(args);
      const code = codeGenerator.generateExportMapRegionCSV(input);
      return executeOrGenerate(code, 'Exports map region data as CSV', options, 'pinepaper_map_data');
    }
    case 'import_csv': {
      // The tool text documented `csv`; the schema demanded `csvText`, so the
      // documented call failed "csvText Required" (gate D4, 1.6.19). Both work.
      const input = ImportMapRegionCSVInputSchema.parse(
        args.csvText === undefined && typeof args.csv === 'string' ? { ...args, csvText: args.csv } : args,
      );
      const code = codeGenerator.generateImportMapRegionCSV(input);
      return executeOrGenerate(code, 'Imports CSV data to update map regions', options, 'pinepaper_map_data');
    }
    case 'export_geojson': {
      const code = codeGenerator.generateExportMapGeoJson({
        includeStyles: args.includeStyles as boolean | undefined,
        includeMetadata: args.includeMetadata as boolean | undefined,
        selectedOnly: args.selectedOnly as boolean | undefined,
        download: args.download as boolean | undefined,
        filename: args.filename as string | undefined,
      });
      return executeOrGenerate(code, 'Exports map as GeoJSON', options, 'pinepaper_map_data');
    }
    case 'export_original_geojson': {
      const code = codeGenerator.generateExportOriginalMapGeoJson({
        download: args.download as boolean | undefined,
        filename: args.filename as string | undefined,
      });
      return executeOrGenerate(code, 'Exports original map GeoJSON', options, 'pinepaper_map_data');
    }
    case 'source_info': {
      const code = codeGenerator.generateGetMapSourceInfo();
      return executeOrGenerate(code, 'Gets map source information', options, 'pinepaper_map_data');
    }
    default:
      return errorResult(
        ErrorCodes.INVALID_INPUT,
        `Unknown pinepaper_map_data action "${action}". Valid: export_csv, import_csv, export_geojson, export_original_geojson, source_info.`,
      );
  }
}

// ---------------------------------------------------------------------------
// pinepaper_globe — globe mode + world tour
// ---------------------------------------------------------------------------

async function dispatchGlobe(args: Record<string, unknown>, options: HandlerOptions): Promise<CallToolResult> {
  const action = args.action as string;
  switch (action) {
    case 'enable': {
      const input = GlobeEnableInputSchema.parse(args);
      const code = codeGenerator.generateGlobeEnable(input);
      return executeOrGenerate(code, 'Enables globe (orthographic) mode', options, 'pinepaper_globe');
    }
    case 'disable': {
      // A WAY OUT OF GLOBE MODE. Without it a scene that used the globe once
      // would keep its drag handler and spin running. MapSystem.disableGlobeMode stops the dragging alone; it does not
      // re-project, so the regions stay as last drawn — said, with the route
      // back to a flat map.
      const code = `(function() {
  if (!app.mapSystem || typeof app.mapSystem.disableGlobeMode !== 'function') {
    return { success: false, action: 'disable', error: 'disableGlobeMode unavailable on this build (update the canvas)' };
  }
  ${STOP_GLOBE_JS}
  app.mapSystem.disableGlobeMode();
  return { success: true, action: 'disable',
    note: 'globe mode is off (spin, tour, drag and rotation stopped). The regions keep the globe projection they were last drawn in; to get a flat map back, load the map again with pinepaper_map {action: "load"}.' };
})();`;
      return executeOrGenerate(code, 'Leaves globe mode', options, 'pinepaper_globe');
    }
    case 'rotate_to': {
      const input = GlobeRotateToInputSchema.parse(args);
      const code = codeGenerator.generateGlobeRotateTo(input);
      return executeOrGenerate(code, `Rotates globe to [${input.lon}, ${input.lat}]`, options, 'pinepaper_globe');
    }
    case 'spin': {
      const input = GlobeSpinInputSchema.parse(args);
      const code = codeGenerator.generateGlobeSpin(input);
      return executeOrGenerate(code, `Spins the globe around ${input.axis || 'longitude'}`, options, 'pinepaper_globe');
    }
    case 'world_tour': {
      const input = WorldTourInputSchema.parse(args);
      if ((!input.regions || input.regions.length === 0) && (!input.coords || input.coords.length === 0)) {
        return errorResult(
          ErrorCodes.INVALID_INPUT,
          'pinepaper_globe action "world_tour" requires at least one of "regions" or "coords".',
        );
      }
      const code = codeGenerator.generateWorldTour(input);
      const stops = input.regions?.length ?? input.coords?.length ?? 0;
      return executeOrGenerate(code, `Runs a world tour across ${stops} stop(s)`, options, 'pinepaper_globe');
    }
    case 'stop_tour': {
      const input = StopWorldTourInputSchema.parse(args);
      const code = codeGenerator.generateStopWorldTour(input);
      return executeOrGenerate(code, input.id ? `Stops world tour ${input.id}` : 'Stops all world tours', options, 'pinepaper_globe');
    }
    case 'pin_item': {
      const input = PinToGlobeInputSchema.parse(args);
      const code = codeGenerator.generatePinToGlobe(input);
      return executeOrGenerate(code, `Pins item ${input.itemId} to [${input.lon}, ${input.lat}]`, options, 'pinepaper_globe');
    }
    case 'tour_item': {
      const input = TourItemInputSchema.parse(args);
      if ((!input.regions || input.regions.length === 0) && (!input.coords || input.coords.length === 0)) {
        return errorResult(
          ErrorCodes.INVALID_INPUT,
          'pinepaper_globe action "tour_item" requires at least one of "regions" or "coords".',
        );
      }
      const code = codeGenerator.generateTourItem(input);
      return executeOrGenerate(code, `Tours item ${input.itemId} along the globe`, options, 'pinepaper_globe');
    }
    default:
      return errorResult(
        ErrorCodes.INVALID_INPUT,
        `Unknown pinepaper_globe action "${action}". Valid: enable, rotate_to, spin, world_tour, stop_tour, pin_item, tour_item.`,
      );
  }
}

export const mapHandlers: Record<string, MapHandler> = {
  pinepaper_map: dispatchMap,
  pinepaper_map_regions: dispatchMapRegions,
  pinepaper_map_animation: dispatchMapAnimation,
  pinepaper_map_data: dispatchMapData,
  pinepaper_globe: dispatchGlobe,
};
