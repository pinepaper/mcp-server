/**
 * What pinepaper_set_toolkit {load} understands. An assistant asks in everyday words ("sound", "a chart", "3D"), not in our
 * group names, and a refusal cost it a round trip and often the feature. So a word opens the tools it stands for, a note
 * says what a word cannot open, and a word nobody planned for comes back with the nearest tools.
 */
import { TOOL_TAGS } from './toolkits.js';

const SOUND = ['pinepaper_sound', 'pinepaper_media', 'pinepaper_stock_media'];
const BEATS = ['pinepaper_audio_beats', 'pinepaper_beat_cuts', 'pinepaper_sound'];
const BRAND = ['pinepaper_brand_kit'];
const CHARACTER = ['pinepaper_original_character', 'pinepaper_character', 'pinepaper_stick'];
const TEXT = ['pinepaper_text_style', 'pinepaper_text_effect'];
const PICTURE = ['import', 'image_processing', 'pinepaper_stock_media'];
const WORLD = ['pinepaper_world3d', 'pinepaper_relight'];
const SCREEN = ['pinepaper_ui_kit'];
const VIDEO = ['pinepaper_media', 'pinepaper_stock_media', 'pinepaper_video_to_animation'];
const STOCK = ['pinepaper_stock_media', 'pinepaper_media', 'pinepaper_audio_beats', 'pinepaper_beat_cuts'];
const LOOK = ['pinepaper_look', 'pinepaper_styled_scene', 'pinepaper_design_medium'];
const PLACE_AUDIO = ['pinepaper_media', 'captions'];

/** Everyday words, each with the groups or tools it opens. Written with _ for a space or a hyphen, without a plural s. */
export const LOAD_WORDS: Readonly<Record<string, readonly string[]>> = {
  sound: SOUND, music: SOUND, audio: SOUND, sfx: SOUND, sound_effect: SOUND, song: SOUND, beat: BEATS,
  stock: STOCK, b_roll: STOCK, broll: STOCK,
  voice: PLACE_AUDIO, voiceover: PLACE_AUDIO, voice_over: PLACE_AUDIO, narration: PLACE_AUDIO, speech: PLACE_AUDIO,
  subtitle: ['captions'], caption: ['captions'], lottie: ['pinepaper_interchange'], glb: ['pinepaper_interchange'],
  chart: ['dataviz'], graph: ['dataviz'], data: ['dataviz'], brand: BRAND, logo: [...BRAND, 'pinepaper_import_svg'],
  character: CHARACTER, person: CHARACTER, people: CHARACTER, animal: CHARACTER, mascot: CHARACTER, figure: CHARACTER,
  text: TEXT, title: TEXT, typography: TEXT, lettering: [...TEXT, 'letter_collage'], story: ['pinepaper_story', 'scene'],
  image: PICTURE, photo: PICTURE, picture: PICTURE, icon: ['assets'], emoji: ['assets'], svg: ['pinepaper_import_svg', 'pinepaper_export_svg'],
  '3d': WORLD, '3d_world': WORLD, landscape: WORLD, phone: SCREEN, app: SCREEN, ui: SCREEN, screen: SCREEN, mockup: SCREEN,
  video: VIDEO, footage: VIDEO, clip: VIDEO, flowchart: ['diagram'], mermaid: ['diagram'], globe: ['map'],
  widget: ['interaction', 'pinepaper_export_widget'], interactive: ['interaction', 'pinepaper_export_widget'], quiz: ['interaction', 'pinepaper_export_widget'],
  particle: ['pinepaper_emitter'], confetti: ['pinepaper_emitter'], background: ['generators', 'pinepaper_background'], pattern: ['generators', 'pinepaper_pattern'],
  style: LOOK, look: LOOK, equation: ['pinepaper_equation', 'pinepaper_equation_path'], math: ['pinepaper_equation', 'pinepaper_equation_path'],
  accessibility: ['pinepaper_accessibility_check', 'pinepaper_validate_design'],
};

const VOICE = 'This server cannot make a voice. pinepaper_media {action:"upload_audio"} places an audio file the person has, and pinepaper_captions sets its words on screen in time.';
const DRAWN = 'pinepaper_draw makes this, with nothing to load: a film (.mp4), a picture (.png) or a printable page (.pdf).';
/** Said beside a load, or instead of one where there is nothing to load. */
export const LOAD_NOTES: Readonly<Record<string, string>> = {
  voice: VOICE, voiceover: VOICE, voice_over: VOICE, narration: VOICE, speech: VOICE,
  ...Object.fromEntries(['film', 'movie', 'poster', 'page', 'print', 'printable', 'pdf', 'maze', 'puzzle', 'word_search', 'tracing', 'worksheet', 'coloring', 'colouring', 'coloring_page', 'coloring_sheet', 'colouring_page', 'drawing', 'illustration'].map((w) => [w, DRAWN])),
};

export interface LoadAnswer { names: string[]; unknown: string[]; notes: string[] }
interface Known { name: string; description?: string; annotations?: { title?: string } }

/** Each entry of `load` as groups and tools. A group and a tool's own name are taken as they are, before any word. */
export function resolveLoad(load: readonly string[], tools: readonly Known[]): LoadAnswer {
  const known = new Set(tools.map((t) => t.name)), names = new Set<string>(), unknown: string[] = [], notes = new Set<string>();
  for (const asked of load) {
    if (Object.hasOwn(TOOL_TAGS, asked) || known.has(asked)) { names.add(asked); continue; }
    const word = asked.trim().toLowerCase().replace(/^(an?|the)\s+/, '').replace(/[\s-]+/g, '_');
    const found = [word, word.replace(/s$/, '')].some((w) => {
      const note = Object.hasOwn(LOAD_NOTES, w) ? LOAD_NOTES[w] : undefined;
      const opens = Object.hasOwn(LOAD_WORDS, w) ? LOAD_WORDS[w]! : Object.hasOwn(TOOL_TAGS, w) ? [w] : known.has(`pinepaper_${w}`) ? [`pinepaper_${w}`] : [];
      if (note) notes.add(note);
      opens.forEach((n) => names.add(n));
      return !!note || opens.length > 0;
    });
    if (!found) unknown.push(asked);
  }
  return { names: [...names], unknown, notes: [...notes] };
}

/** The tools whose name, title or text has the word, best first. */
export function nearestTools(asked: string, tools: readonly Known[], most = 5): string[] {
  const words = asked.toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length > 2).map((w) => (w.length > 4 ? w.replace(/(ing|ed|es|s)$/, '') : w));
  return tools
    .map((t) => ({ t, score: words.reduce((n, w) => n + (t.name.includes(w) ? 4 : 0) + ((t.annotations?.title ?? '').toLowerCase().includes(w) ? 2 : 0) + ((t.description ?? '').toLowerCase().includes(w) ? 1 : 0), 0) }))
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, most)
    .map(({ t }) => `${t.name}${t.annotations?.title ? ` (${t.annotations.title})` : ''}`);
}
