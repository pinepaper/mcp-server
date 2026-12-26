/**
 * The guides an agent or a person opens: `pinepaper://docs/...`, `pinepaper://examples/...` and `pinepaper-mcp docs`.
 *
 * They say what to choose and show calls that run. What a tool accepts is in the tool's own description
 * (pinepaper_tool_guide), so it is not copied here, where it would go stale. The calls are data (examples.ts): the tests
 * check them against the real inputs, and scripts/check-doc-references.mjs checks every tool and guide named.
 */
import { AI_AGENT_GUIDE } from '../tools/definitions.js';
import { MASK_KEYS_SENTENCE } from '../types/mask-keys.js';
import { drawInstructions } from '../draw/instructions.js';
import {
  CAMERA, DIAGRAM_BY_HAND, DRAWN_CAT, EFFECT, FILTERS, FLOWCHART, FONT_CHECK, FONT_MAKE, GENERATOR, MAP_WAVE, MASKED_WORDS,
  MASK_KEYS, RELATIONS, SOLAR_SYSTEM, US_MAP, type GuideCall,
} from './examples.js';

/** One call as a reader copies it: the tool, then its arguments, a batch with one operation to a line. */
function show(...calls: GuideCall[]): string {
  return calls.map(({ tool, args }) => {
    const { operations, ...rest } = args as { operations?: unknown[] };
    const body = operations
      ? `{\n  "operations": [\n${operations.map((o) => `    ${JSON.stringify(o)}`).join(',\n')}\n  ]${Object.entries(rest).map(([k, v]) => `,\n  ${JSON.stringify(k)}: ${JSON.stringify(v)}`).join('')}\n}`
      : JSON.stringify(args);
    return `${tool}\n\`\`\`json\n${body}\n\`\`\``;
  }).join('\n\n');
}
const load = (...groups: string[]) => `These tools load on demand: \`pinepaper_set_toolkit {"load": ${JSON.stringify(groups)}}\`.`;
const more = (...tools: string[]) => `Every option: \`pinepaper_tool_guide {"tool": "${tools[0]}"}\`${tools.length > 1 ? `, and the same for ${tools.slice(1).map((t) => `\`${t}\``).join(', ')}` : ''}.`;

const GETTING_STARTED = `# Getting started

Two ways to make something. Choose by what the person will do with it.

**A film, a picture or a page to print** → \`pinepaper_draw\`. You write plain canvas code, one call makes the file. How: \`pinepaper://docs/draw\`. To change one: \`{"from": "latest"}\` shows its drawing. A person can also change it by hand: \`pinepaper-mcp preview film.mp4\` opens it in an editor on their computer. A picture that is to be moved, animated or taken apart: \`{"from": "poster.png", "editable": true}\` turns it into named items.

**Something to keep changing** (an editable scene, or an animated SVG) → \`pinepaper_agent_batch_execute\`. One call makes separate, named items. The rest of this page is about that.

## Draw it yourself

A cat, a person, a bus, a house: draw it. Give each part its own \`path\` with \`pathData\`, name the part, and group the parts so the whole moves as one. Curves (\`C\`, \`Q\`) make it look drawn; circles and rectangles alone make it look like a placeholder.

An SVG is for artwork the person already has, such as their logo (\`pinepaper_import_svg\`), or for when they ask for a stock icon.

${show(DRAWN_CAT)}

- Coordinates in \`pathData\` are canvas pixels, y down. Leave \`position\` out and the part stays where you drew it.
- Later parts are drawn over earlier ones: the tail, then the body, then the face.
- \`pivot\` is the point a part turns about: a tail or an arm turns at its joint.
- \`"clearCanvas": true\` starts from an empty page. Without it a second call adds to the first.
- \`export\` writes the file in the same call: \`png\`, \`svg\`, \`pdf\`, or \`mp4\`, \`gif\` and \`webm\` with a \`duration\`.

## Then

1. Look at the result once, at the end. If something is wrong, fix all of it in one more call.
2. To hand over something editable, save the project: \`pinepaper_export_scene {"full": true, "name": "cat"}\`. The person opens the file in PinePaper Studio.

## More than shapes

${'`'}pinepaper_set_toolkit${'`'} adds tools when you need them: \`{"load": ["map"]}\`.

| For | Load | Guide |
|---|---|---|
| One thing moving because of another | \`relations\` | \`pinepaper://docs/relations\` |
| Maps and globes | \`map\` | \`pinepaper://docs/map-tools\` |
| Flowcharts, networks, UML | \`diagram\` | \`pinepaper://docs/diagrams\` |
| Charts from data | \`dataviz\` | \`pinepaper_tool_guide {"tool": "pinepaper_create_chart"}\` |
| Uncovering words or pictures | \`masks\` | \`pinepaper://docs/masks\` |
| A pattern behind the subject | \`generators\` | \`pinepaper://docs/generators\` |
| Glow, particles, colour treatment | \`effects\`, \`filters\` | \`pinepaper://docs/effects-and-filters\` |
| Choosing or making a font | \`font\` | \`pinepaper://docs/fonts\` |
| Characters, styled scenes, titles, sound | \`core\` | \`pinepaper://docs/agent-guide\` |

If a tool fails, say so. Do not fall back to a web page the person did not ask for.
`;

const RELATIONS_GUIDE = `# Relations

A relation says how one item behaves because of another, or because of time: "the moon orbits the earth". One line replaces dozens of keyframes, and it still holds when the target moves.

${load('relations')} In \`pinepaper_agent_batch_execute\` the same thing is an operation: \`{"type": "relation", "sourceId", "targetId", "relationType", "relationOptions"}\`.

${show(...RELATIONS)}

## The ones used most

| Relation | What it does | Worth knowing |
|---|---|---|
| \`orbits\` | circles a target | \`speed\` is turns per second; set the start with \`phaseDegrees\` |
| \`follows\` | trails behind a target | \`smoothing\`, \`offset\` |
| \`attached_to\` | stays a fixed distance from a target | \`offset\`, \`inherit_rotation\` |
| \`points_at\` | turns to face a target | |
| \`moves_along_path\` | travels a route | \`path\` as points, or \`targetId\` naming a path item; \`duration\` in seconds |
| \`time_expression\` | a property follows a formula of \`t\` | bobbing, swaying, pulsing: \`sin(t*2)*12\` |
| \`morphs_to\` | takes the shape of the target | \`duration\` |
| \`staggered_with\`, \`wave_through\` | one move across many items | one call for the group |

An item can have several: a planet orbits while its label stays attached.

### camera_follows
Camera pans to follow a target item, keeping it in frame as it moves. The tracked item is the source and the target is \`null\`; \`"camera"\` as the source is refused. For a camera move in a video use \`camera_animates\`, or \`pinepaper_camera_director\`:

${show(CAMERA)}

Export it as a video and check the frames. For a still picture, leave the camera out.

## Clicks and keys

In a widget (\`pinepaper_export_widget_html\`), relations also carry what happens on a click: an item to an event (\`on_click_fire\`, \`on_key_fire\`), and the event to a change (\`on_event_set_visibility\`, \`on_event_toggle\`, \`on_event_set_color\`). Events come from \`pinepaper_event\`.

## Nothing moves?

- \`pinepaper_query_relations {"itemId": "moon"}\` lists what the item has.
- Look at two times, not one: \`pinepaper_agent_export {"format": "sheet", "duration": 4}\` shows several frames in one picture.

${more('pinepaper_add_relation')}
`;

const MAPS = `# Maps

${load('map')} Load a map first, then colour it, mark it or move it.

${show(...US_MAP)}

- **Which map:** \`world\` (countries) or \`worldHighRes\` (in more detail), \`usa\` (states), \`usaCounties\`, \`canadaProvinces\`, \`indiaStates\`, or one part of the world: \`africa\`, \`europe\`, \`france\`, \`japan\` and others.
- **Names:** regions go by their full names: \`California\`, \`France\`, \`United States of America\`. A name that is not on the map comes back in the reply.
- **Fill the page:** \`options.fitBounds: [[west, south], [east, north]]\` in degrees, with \`mercator\`, \`naturalEarth\` or \`equalEarth\`. Without it the whole map is fitted; \`usa\` has Alaska and Hawaii as insets below left.
- **Colour by number:** \`apply_colors\`, with \`colorScale\` one of \`blues\`, \`greens\`, \`reds\`, \`oranges\`, \`purples\`, \`heat\`.
- **Point at places:** \`highlight\` a region, or \`add_marker\` with \`lat\` and \`lon\`.
- **Your own map:** \`pinepaper_map {"action": "import_custom", "geojson": …}\` with the contents of a GeoJSON file.
- **Colours from a spreadsheet:** \`pinepaper_map_data {"action": "import_csv", "csv": …}\`.

## Moving

Regions that change colour over time:

${show(MAP_WAVE)}

A spinning globe or a tour from country to country: \`pinepaper_globe\`, with \`enable\` and then \`spin\` or \`world_tour\`. To move the frame across a flat map, use a camera move in a video (\`pinepaper://docs/relations\`).

${more('pinepaper_map', 'pinepaper_map_regions', 'pinepaper_map_animation', 'pinepaper_globe')}
`;

const DIAGRAMS = `# Diagrams

${load('diagram')}

## Write it as Mermaid

One call makes the shapes, the arrows and the layout, and all of it stays editable.

${show(...FLOWCHART)}

Flowcharts, state, sequence, class and ER diagrams. The reply's \`nodeItemIds\` are the ids to use afterwards; the letters in the Mermaid text name nothing on the canvas. \`LR\` (left to right) suits a wide page, \`TD\` (top down) a tall one.

## Place shapes yourself

When you want a particular arrangement, or an arrow between things that are not diagram shapes: \`pinepaper_connect\` joins any two items, and the arrow follows when one is moved.

${show(...DIAGRAM_BY_HAND)}

- Take the ids from each reply. \`item_1\` and \`item_2\` are what an empty canvas gives.
- Give a shape a \`fillColor\` its label stands out on, and look at the picture.
- \`flow: true\` makes the line of an arrow run toward its target.
- \`pinepaper_auto_layout {"layoutType": "hierarchical", "options": {"direction": "LR"}}\` tidies what is there.

${more('pinepaper_import_mermaid', 'pinepaper_create_diagram_shape', 'pinepaper_connect', 'pinepaper_auto_layout')}
`;

const MASKS = `# Masks

A mask uncovers an item over time: a word wiped in, a photo opened from a point.

${load('masks')} In a batch it is the \`apply_mask\` operation.

${show(MASKED_WORDS)}

Presets: \`wipeLeft\`, \`wipeRight\`, \`wipeUp\`, \`wipeDown\`, \`diagonalWipe\`, \`iris\`, \`irisOut\`, \`star\`, \`heart\`, \`curtainHorizontal\`, \`curtainVertical\`, \`cinematic\`, \`revealUp\`, \`revealDown\`. Give each word its own \`startTime\` to bring them in one after another.

## Your own shape and timing

${show(MASK_KEYS)}

What moves the mask depends on its shape: ${MASK_KEYS_SENTENCE}.

\`time\` is in seconds. An \`easing\` shapes the move that arrives at its key.

${more('pinepaper_apply_animated_mask', 'pinepaper_apply_custom_mask')}
`;

const GENERATORS = `# Backgrounds

A generator fills the page with a pattern. It goes behind a subject; it is not the subject. Draw the subject first and add a pattern only if the piece needs one: a plain colour is often better.

${load('generators')}

${show(GENERATOR)}

| Feeling | Generators |
|---|---|
| Soft | \`drawGradientMesh\`, \`drawBokeh\`, \`drawOrganicFlow\` |
| Technical | \`drawGrid\`, \`drawCircuit\`, \`drawTopography\` |
| Natural | \`drawSunsetScene\`, \`drawWaves\`, \`drawPeaks\` |
| Bold | \`drawSunburst\`, \`drawHalftone\`, \`drawTruchet\` |

Pages that must be exactly right, and that a generator gets right every time: \`drawMaze\`, \`drawWordSearch\`, \`drawTracingSheet\`. In a drawing, the functions \`maze\`, \`wordSearch\` and \`tracing\` do the same: \`pinepaper_draw\` with \`find: "maze"\` tells how.

The page is dark unless you give \`bgColor\`. Most of what a generator paints cannot be picked and changed afterwards. To change it, run it again with other \`params\`. For a pattern of your own, draw it with \`pinepaper_draw\`.

\`pinepaper_list_generators\` lists all of them. ${more('pinepaper_execute_generator')}
`;

const EFFECTS = `# Effects and filters

${load('effects', 'filters')}

## On one item: an effect

${show(EFFECT)}

The \`size\` of a glow is how many times its own width it swells to: 1.15 to 1.6 suits it, and 30 covers the page. Of most others it is the size of a particle in pixels. The same effect again replaces the first. Others: \`sparkle\`, \`confetti\`, \`fire\`, \`smoke\`, \`rain\`, \`snow\`, \`trail\`, \`shockwave\`.

Particles that must be the same on every frame and every export (confetti at two seconds, a trail behind a car): \`pinepaper_emitter\`.

## On the whole picture: a filter

${show(...FILTERS)}

Filters add up, in the order you give them. To treat one item and leave the text sharp, pass \`itemId\`, \`itemIds\`, \`layer\` or a \`namePattern\` such as \`"glow-*"\`.

Two restrained filters usually beat five strong ones.

${more('pinepaper_apply_effect', 'pinepaper_add_filter', 'pinepaper_emitter')}
`;

const FONTS = `# Fonts

${load('font')}

## Use one

Set \`fontFamily\` on a text item and it loads by itself. To know beforehand that a family is there and has every letter you need:

${show(...FONT_CHECK)}

\`pinepaper_font {"action": "list_available"}\` lists the families. \`register_font\` adds a font file the person has. \`measure_text\` gives the size of a line before you place it.

## Make one

Draw each letter as a \`path\` item, then turn it into a glyph:

${show(...FONT_MAKE)}

- Draw all the letters at one size, on one baseline.
- \`create_space\` adds the space; \`get_status\` lists what is missing.
- \`export\` writes an \`.otf\` file. \`load_into_document\` uses the font on this canvas.
- \`export_data\` saves the work to go on with later, and \`import_data\` brings it back.

${more('pinepaper_font')}
`;

const PATHS = `# Paths

Everything you draw is a \`path\` item. There are two ways to give its shape.

**Curves:** \`pathData\`, the same notation as an SVG path.

\`\`\`json
{"type": "create", "itemType": "path", "properties": {"name": "leaf", "pathData": "M 400 500 C 330 420 340 300 400 220 C 460 300 470 420 400 500 Z", "fillColor": "#2a9d8f"}}
\`\`\`

**Points:** \`segments\`, with \`smooth\` for one curve through all of them.

\`\`\`json
{"type": "create", "itemType": "path", "properties": {"name": "hill", "segments": [[0, 520], [320, 430], [700, 500], [1280, 400]], "smooth": true, "strokeColor": "#264653", "strokeWidth": 8}}
\`\`\`

- **Where it goes:** without \`position\`, where its coordinates say. With one, the middle of the shape goes there.
- **Fill and line:** a closed path (\`Z\`, or \`"closed": true\`) takes \`fillColor\`, an open one \`strokeColor\`. Name the one you want.
- **Holes:** put a second closed shape in the same \`pathData\`: a ring is one path.
- **Limbs and cables:** a thick line with \`"strokeCap": "round"\` is often better than an outline.
- **Mirror a face:** draw one ear, then reflect its x coordinates about the middle for the other.
- **Turning parts:** \`pivot\` takes \`"top"\`, \`"bottom-left"\` and so on: the side the joint is on.
- **A line that draws itself:** key \`trimEnd\` from 0 to 1.
- **One object:** finish with \`{"type": "group", "itemIds": ["body", "head"], "groupName": "cat"}\`.

A whole animal, drawn this way: \`pinepaper://docs/getting-started\`.
`;

const file = (call: GuideCall, name: string) => `${show(call)}

From a terminal: save the JSON as \`${name}.batch.json\` and run \`pinepaper-mcp render ${name}.batch.json\`.
`;

export const GUIDES: ReadonlyArray<{ uri: string; name: string; description: string; text: string }> = [
  { uri: 'pinepaper://docs/agent-guide', name: '🤖 AI Agent Guide', description: 'Which tool for which request, and the rules for editable scenes. The same text pinepaper_tool_guide returns with no arguments.', text: AI_AGENT_GUIDE },
  { uri: 'pinepaper://docs/getting-started', name: '🚀 Getting Started', description: 'START HERE: film or editable scene, and how to draw something in parts that stay editable', text: GETTING_STARTED },
  { uri: 'pinepaper://docs/custom-paths', name: '✏️ Paths Guide', description: 'Drawing with curves and points: fills, holes, joints, lines that draw themselves', text: PATHS },
  { uri: 'pinepaper://docs/relations', name: '🔄 Relations Guide', description: 'Motion as behaviour: orbit, follow, ride a path, follow a formula, react to a click', text: RELATIONS_GUIDE },
  { uri: 'pinepaper://docs/map-tools', name: '🗺️ Maps Guide', description: 'US and world maps: colour by number, markers, colours over time, globes', text: MAPS },
  { uri: 'pinepaper://docs/diagrams', name: '📊 Diagrams Guide', description: 'Flowcharts and other diagrams from Mermaid, or placed and connected by hand', text: DIAGRAMS },
  { uri: 'pinepaper://docs/masks', name: '🎭 Masks Guide', description: 'Uncover words and pictures: wipes, iris, curtains, or your own shape', text: MASKS },
  { uri: 'pinepaper://docs/generators', name: '🎨 Backgrounds Guide', description: 'Patterns behind a subject, and when to leave them out', text: GENERATORS },
  { uri: 'pinepaper://docs/effects-and-filters', name: '✨ Effects Guide', description: 'Glow and particles on an item, colour treatment on the picture', text: EFFECTS },
  { uri: 'pinepaper://docs/fonts', name: '🔤 Fonts Guide', description: 'Check a font has your letters, or draw a font of your own', text: FONTS },
  { uri: 'pinepaper://examples/solar-system', name: '🪐 Example: Solar System', description: 'Planets and a moon in orbit, as one batch', text: `# Solar system\n\nEvery orbit is a relation, so nothing is keyframed. The rings are drawn as circles with no fill.\n\n${file(SOLAR_SYSTEM, 'solar-system')}` },
  { uri: 'pinepaper://examples/flowchart', name: '📋 Example: Flowchart', description: 'A flowchart from a few lines of Mermaid', text: `# Flowchart\n\n${load('diagram')}\n\n${show(...FLOWCHART)}\n\nMore: \`pinepaper://docs/diagrams\`.\n` },
  { uri: 'pinepaper://examples/map', name: '🇺🇸 Example: Map', description: 'US states coloured by population, with a marker', text: `# Map\n\nPopulation in millions, as colour.\n\n${load('map')}\n\n${show(...US_MAP)}\n\nMore: \`pinepaper://docs/map-tools\`.\n` },
];

/** The drawing guide is written when it is asked for: it names this computer's export folder and what is switched on. */
export const DRAW_GUIDE = {
  uri: 'pinepaper://docs/draw',
  name: '🎬 Drawing Guide',
  description: 'How to write scene.js for pinepaper_draw: films, pictures and pages to print, with every helper',
} as const;

/** Addresses that used to be guides, and what to read now. A client may have saved one. */
export const MOVED_GUIDES: Readonly<Record<string, string>> = {
  'pinepaper://docs/customization': 'pinepaper://docs/getting-started',
  'pinepaper://docs/templates': 'pinepaper://docs/getting-started',
  'pinepaper://docs/mathematical-patterns': 'pinepaper://docs/relations',
  'pinepaper://docs/interactive-animations': 'pinepaper://docs/relations',
  'pinepaper://docs/paperjs-in-pinepaper': 'pinepaper://docs/custom-paths',
  'pinepaper://examples/logo-animation': 'pinepaper://docs/getting-started',
  'pinepaper://examples/data-visualization': 'pinepaper://docs/getting-started',
  'pinepaper://examples/particle-systems': 'pinepaper://docs/effects-and-filters',
  'pinepaper://examples/world-population-map': 'pinepaper://examples/map',
  'pinepaper://examples/us-election-map': 'pinepaper://examples/map',
  'pinepaper://examples/us-states-animated': 'pinepaper://docs/map-tools',
  'pinepaper://examples/travel-route-map': 'pinepaper://docs/map-tools',
  'pinepaper://examples/reveal-animation': 'pinepaper://docs/masks',
};

/** A guide's text, or undefined for an address that never was one. */
export function readGuide(uri: string): string | undefined {
  if (uri === DRAW_GUIDE.uri) return drawInstructions();
  const now = Object.hasOwn(MOVED_GUIDES, uri) ? MOVED_GUIDES[uri] : undefined;
  if (now) return `This guide is gone. Read \`${now}\` instead.\n`;
  return GUIDES.find((g) => g.uri === uri)?.text;
}
