/**
 * The calls the guides show. They are data, so the text a reader sees, the calls the tests check against the real
 * inputs and the calls run on a live studio are one thing.
 */
export interface GuideCall { tool: string; args: Record<string, unknown> }

const create = (name: string, itemType: string, properties: Record<string, unknown>, position?: [number, number]) =>
  ({ type: 'create', itemType, ...(position ? { position } : {}), properties: { name, ...properties } });

/** Something drawn, in named parts, grouped, with two parts moving. */
export const DRAWN_CAT: GuideCall = {
  tool: 'pinepaper_agent_batch_execute',
  args: {
    clearCanvas: true,
    operations: [
      { type: 'set_canvas_size', width: 1280, height: 720 },
      { type: 'set_background', backgroundColor: '#f6e7d0' },
      create('rug', 'ellipse', { width: 620, height: 90, color: '#d98c5f' }, [640, 640]),
      create('tail', 'path', { pathData: 'M752 612 C 860 620 905 560 872 500 C 850 462 880 430 912 446', strokeColor: '#4a4e69', strokeWidth: 34, strokeCap: 'round', pivot: 'bottom-left' }),
      create('body', 'path', { pathData: 'M566 350 C 520 430 480 520 490 596 C 496 642 560 652 640 652 C 720 652 784 642 790 596 C 800 520 760 430 714 350 Z', fillColor: '#4a4e69' }),
      create('chest', 'path', { pathData: 'M600 372 C 578 440 588 520 640 548 C 692 520 702 440 680 372 Z', fillColor: '#f2e9e4' }),
      create('paw-left', 'ellipse', { width: 92, height: 46, color: '#f2e9e4' }, [586, 636]),
      create('paw-right', 'ellipse', { width: 92, height: 46, color: '#f2e9e4' }, [694, 636]),
      create('head', 'path', { pathData: 'M530 288 C 524 230 530 168 542 122 C 574 134 598 152 614 172 C 631 167 649 167 666 172 C 682 152 706 134 738 122 C 750 168 756 230 750 288 C 744 354 692 386 640 386 C 588 386 536 354 530 288 Z', fillColor: '#4a4e69' }),
      create('ear-left', 'path', { pathData: 'M552 152 C 570 160 584 172 594 184 C 576 192 560 206 550 222 C 547 198 548 174 552 152 Z', fillColor: '#e5989b' }),
      create('ear-right', 'path', { pathData: 'M728 152 C 710 160 696 172 686 184 C 704 192 720 206 730 222 C 733 198 732 174 728 152 Z', fillColor: '#e5989b' }),
      create('eye-left', 'ellipse', { width: 40, height: 48, color: '#ffd166' }, [592, 272]),
      create('eye-right', 'ellipse', { width: 40, height: 48, color: '#ffd166' }, [688, 272]),
      create('pupil-left', 'ellipse', { width: 14, height: 38, color: '#22223b' }, [592, 272]),
      create('pupil-right', 'ellipse', { width: 14, height: 38, color: '#22223b' }, [688, 272]),
      create('nose', 'path', { pathData: 'M626 312 L 654 312 C 652 324 645 330 640 332 C 635 330 628 324 626 312 Z', fillColor: '#e5989b' }),
      create('mouth', 'path', { pathData: 'M612 340 C 620 354 636 352 640 334 C 644 352 660 354 668 340', strokeColor: '#f2e9e4', strokeWidth: 5, strokeCap: 'round' }),
      create('whiskers-left', 'path', { pathData: 'M566 318 L 486 304 M566 330 L 488 336', strokeColor: '#f2e9e4', strokeWidth: 4, strokeCap: 'round' }),
      create('whiskers-right', 'path', { pathData: 'M714 318 L 794 304 M714 330 L 792 336', strokeColor: '#f2e9e4', strokeWidth: 4, strokeCap: 'round' }),
      { type: 'relation', sourceId: 'tail', targetId: null, relationType: 'time_expression', relationOptions: { property: 'rotation', expression: 'sin(t*2)*8' } },
      { type: 'timeline', duration: 4, tweens: [{ to: 'eye-*', vars: { scaleY: 0.08 }, duration: 0.1, at: 2, repeat: 1, yoyo: true }, { to: 'pupil-*', vars: { scaleY: 0.08 }, duration: 0.1, at: 2, repeat: 1, yoyo: true }] },
      { type: 'group', itemIds: ['tail', 'body', 'chest', 'paw-left', 'paw-right', 'head', 'ear-left', 'ear-right', 'eye-left', 'eye-right', 'pupil-left', 'pupil-right', 'nose', 'mouth', 'whiskers-left', 'whiskers-right'], groupName: 'cat' },
    ],
    export: { format: 'png', time: 0, outputPath: 'cat.png' },
  },
};

const planet = (name: string, radius: number, color: string, orbit: number, speed: number, phaseDegrees: number) => ({
  items: [
    create(`${name}-path`, 'circle', { radius: orbit, fillColor: null, strokeColor: '#33406b', strokeWidth: 2 }, [640, 360]),
    create(name, 'circle', { radius, color }, [640 + orbit, 360]),
  ],
  relation: { type: 'relation', sourceId: name, targetId: 'sun', relationType: 'orbits', relationOptions: { radius: orbit, speed, phaseDegrees } },
});
const PLANETS = [
  planet('mercury', 9, '#c9ada7', 100, 1.6, 20),
  planet('venus', 16, '#f4a261', 160, 1.1, 140),
  planet('earth', 18, '#4ea8de', 230, 0.8, 250),
  planet('mars', 13, '#e76f51', 300, 0.6, 330),
];

/** Planets round a sun, and a moon round one of them: motion as relations, nothing keyframed. */
export const SOLAR_SYSTEM: GuideCall = {
  tool: 'pinepaper_agent_batch_execute',
  args: {
    clearCanvas: true,
    operations: [
      { type: 'set_canvas_size', width: 1280, height: 720 },
      { type: 'set_background', backgroundColor: '#0b1026' },
      create('sun', 'circle', { radius: 52, color: '#ffd166', shadowColor: '#ff9f1c', shadowBlur: 50 }, [640, 360]),
      ...PLANETS.flatMap((p) => p.items),
      create('moon', 'circle', { radius: 5, color: '#e9ecef' }, [905, 360]),
      ...PLANETS.map((p) => p.relation),
      { type: 'relation', sourceId: 'moon', targetId: 'earth', relationType: 'orbits', relationOptions: { radius: 34, speed: 2.3 } },
    ],
    export: { format: 'mp4', duration: 8, fps: 30, outputPath: 'solar-system.mp4' },
  },
};

export const FLOWCHART: GuideCall[] = [
  { tool: 'pinepaper_import_mermaid', args: { clearExisting: true, mermaidText: 'flowchart LR\n  A([Order received]) --> B{In stock?}\n  B -->|Yes| C[Pack the box]\n  B -->|No| D[Order from supplier]\n  C --> E([Send it])\n  D --> E' } },
  { tool: 'pinepaper_agent_export', args: { format: 'png', outputPath: 'flowchart.png' } },
];

export const DIAGRAM_BY_HAND: GuideCall[] = [
  { tool: 'pinepaper_create_diagram_shape', args: { shapeType: 'process', label: 'Website', position: { x: 440, y: 360 }, style: { fillColor: '#1d4ed8' } } },
  { tool: 'pinepaper_create_diagram_shape', args: { shapeType: 'database', label: 'Orders', position: { x: 800, y: 360 }, style: { fillColor: '#5b21b6' } } },
  { tool: 'pinepaper_connect', args: { sourceItemId: 'item_1', targetItemId: 'item_2', label: 'reads', routing: 'orthogonal', boltEnabled: false } },
];

export const US_MAP: GuideCall[] = [
  { tool: 'pinepaper_set_canvas_size', args: { width: 1280, height: 720 } },
  { tool: 'pinepaper_map', args: { action: 'load', mapId: 'usa', projection: 'mercator', options: { fitBounds: [[-122, 25], [-69, 49]] } } },
  { tool: 'pinepaper_map_regions', args: { action: 'apply_colors', data: { California: 39.5, Texas: 29.1, Florida: 21.5, 'New York': 20.2, Pennsylvania: 13.0, Ohio: 11.8, Georgia: 10.7 }, options: { colorScale: 'blues' } } },
  { tool: 'pinepaper_map_regions', args: { action: 'add_marker', lat: 41.88, lon: -87.63, label: 'Chicago', color: '#e63946', size: 7 } },
  { tool: 'pinepaper_agent_export', args: { format: 'png', outputPath: 'map.png' } },
];

export const MAP_WAVE: GuideCall = {
  tool: 'pinepaper_map_animation',
  args: { action: 'animate_regions', duration: 6, loop: true, regions: { California: [{ time: 0, fillColor: '#e9ecef' }, { time: 3, fillColor: '#1d4ed8' }, { time: 6, fillColor: '#e9ecef' }] } },
};

const words = ['Fresh', 'bread', 'daily'];
/** Three words, uncovered one after the other. */
export const MASKED_WORDS: GuideCall = {
  tool: 'pinepaper_agent_batch_execute',
  args: {
    clearCanvas: true,
    operations: [
      { type: 'set_canvas_size', width: 1280, height: 720 },
      { type: 'set_background', backgroundColor: '#fff8ec' },
      ...words.map((w, i) => create(`word-${i}`, 'text', { content: w, fontSize: 110, fontWeight: 'bold', color: '#7f4f24' }, [640, 220 + i * 140])),
      ...words.map((_, i) => ({ type: 'apply_mask', itemId: `word-${i}`, maskPreset: 'wipeLeft', maskOptions: { startTime: 0.3 + i * 0.5, duration: 0.6 } })),
    ],
  },
};

export const MASK_KEYS: GuideCall = {
  tool: 'pinepaper_apply_custom_mask',
  args: { itemId: 'photo', maskType: 'circle', keyframes: [{ time: 0, properties: { radius: 1 } }, { time: 1.2, properties: { radius: 420 }, easing: 'easeOutCubic' }] },
};

export const GENERATOR: GuideCall = {
  tool: 'pinepaper_execute_generator',
  args: { generatorName: 'drawGradientMesh', params: { colors: ['#ff99c8', '#a9def9', '#d0f4de'], blobCount: 5 } },
};

export const EFFECT: GuideCall = {
  tool: 'pinepaper_apply_effect',
  args: { itemId: 'title', effectType: 'glow', params: { color: '#ffd166', size: 1.3, intensity: 0.45 } },
};
export const FILTERS: GuideCall[] = [
  { tool: 'pinepaper_add_filter', args: { filterType: 'saturation', params: { value: -30 } } },
  { tool: 'pinepaper_add_filter', args: { filterType: 'vignette', params: { intensity: 0.4, radius: 0.8 } } },
];

export const FONT_CHECK: GuideCall[] = [
  { tool: 'pinepaper_font', args: { action: 'load', name: 'Monoton' } },
  { tool: 'pinepaper_font', args: { action: 'check', name: 'Monoton', text: 'Grand Opening' } },
];
export const FONT_MAKE: GuideCall[] = [
  { tool: 'pinepaper_font', args: { action: 'set_name', name: 'My Hand' } },
  { tool: 'pinepaper_font', args: { action: 'cleanup_path', pathId: 'letter-A' } },
  { tool: 'pinepaper_font', args: { action: 'create_glyph', character: 'A', pathId: 'letter-A' } },
  { tool: 'pinepaper_font', args: { action: 'get_status' } },
  { tool: 'pinepaper_font', args: { action: 'export' } },
];

export const RELATIONS: GuideCall[] = [
  { tool: 'pinepaper_add_relation', args: { sourceId: 'moon', targetId: 'earth', relationType: 'orbits', params: { radius: 90, speed: 0.5, phaseDegrees: 45 } } },
  { tool: 'pinepaper_add_relation', args: { sourceId: 'label', targetId: 'moon', relationType: 'attached_to', params: { offset: [0, -30] } } },
  { tool: 'pinepaper_add_relation', args: { sourceId: 'car', targetId: null, relationType: 'moves_along_path', params: { path: [[100, 500], [500, 420], [1100, 520]], duration: 4, closed: false } } },
  { tool: 'pinepaper_add_relation', args: { sourceId: 'title', targetId: null, relationType: 'time_expression', params: { property: 'y', expression: '360 + sin(t*2)*12' } } },
  { tool: 'pinepaper_add_relation', args: { sourceId: 'circle', targetId: 'star', relationType: 'morphs_to', params: { duration: 1 } } },
];
export const CAMERA: GuideCall = {
  tool: 'pinepaper_add_relation',
  args: { sourceId: 'camera', targetId: 'camera', relationType: 'camera_animates', params: { duration: 5, loop: false, keyframes: [{ time: 0, zoom: 1, center: [640, 360] }, { time: 0.5, zoom: 2, center: [400, 300], easing: 'easeInOut' }, { time: 1, zoom: 1, center: [640, 360], easing: 'easeInOut' }] } },
};

/** Every call above, by the guide that shows it: what the tests validate. */
export const GUIDE_CALLS: Readonly<Record<string, readonly GuideCall[]>> = {
  'getting-started': [DRAWN_CAT],
  'solar-system': [SOLAR_SYSTEM],
  flowchart: FLOWCHART,
  map: US_MAP,
  diagrams: DIAGRAM_BY_HAND,
  'map-tools': [MAP_WAVE],
  masks: [MASKED_WORDS, MASK_KEYS],
  generators: [GENERATOR],
  effects: [EFFECT, ...FILTERS],
  fonts: [...FONT_CHECK, ...FONT_MAKE],
  relations: [...RELATIONS, CAMERA],
};
