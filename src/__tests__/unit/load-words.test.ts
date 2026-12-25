/**
 * pinepaper_set_toolkit {load} understands everyday words. The default set's own text offered "a Lottie file" and "sound", and
 * both were refused as unknown groups, with fifteen other plain words.
 */
import { describe, it, expect } from 'bun:test';
import { DRAW_DESCRIPTIONS } from '../../draw/instructions.js';
import { PINEPAPER_TOOLS } from '../../tools/definitions.js';
import { LOAD_NOTES, LOAD_WORDS, nearestTools, resolveLoad } from '../../tools/load-words.js';
import { getToolsForToolkit, TOOL_TAGS } from '../../tools/toolkits.js';

const NAMES = new Set(PINEPAPER_TOOLS.map((t) => t.name));
const listed = (load: string[]) => getToolsForToolkit(PINEPAPER_TOOLS, 'draw', load).map((t) => t.name);

describe('words that open tools', () => {
  it('each stands for groups and tools that exist, and lists them', () => {
    for (const [word, opens] of Object.entries(LOAD_WORDS)) {
      const wrong = opens.filter((n) => !TOOL_TAGS[n] && !NAMES.has(n));
      expect({ word, wrong }).toEqual({ word, wrong: [] });
      const names = listed(resolveLoad([word], PINEPAPER_TOOLS).names);
      for (const n of opens) for (const tool of TOOL_TAGS[n] ?? [n]) if (!tool.startsWith('pinepaper_generate')) expect(names).toContain(tool);
    }
  });

  it('every word the default text offers opens something', () => {
    const text = DRAW_DESCRIPTIONS.pinepaper_set_toolkit;
    const offered = [...text.matchAll(/load:\["(\w+)"\]/g)].map((m) => m[1]!).concat(/or ([a-z, ]+);/.exec(text)![1]!.split(', '), /; (\w+) for/.exec(text)![1]!);
    expect(offered.length).toBeGreaterThan(7);
    expect(resolveLoad(offered, PINEPAPER_TOOLS)).toMatchObject({ unknown: [], notes: [] });
  });

  it('takes the words as people write them', () => {
    const one = (w: string) => resolveLoad([w], PINEPAPER_TOOLS);
    for (const [asked, tool] of [['Sound', 'pinepaper_sound'], ['charts', 'pinepaper_create_chart'], ['a chart', 'pinepaper_create_chart'], ['3D', 'pinepaper_world3d'], ['sound effects', 'pinepaper_sound'], ['logos', 'pinepaper_brand_kit'], ['ui-kit', 'pinepaper_ui_kit'], ['subtitles', 'pinepaper_captions'], ['map', 'pinepaper_map']] as const) {
      expect(one(asked).unknown).toEqual([]);
      expect(listed(one(asked).names)).toContain(tool);
    }
  });

  it('a group and a tool name mean what they always did', () => {
    for (const n of [...Object.keys(TOOL_TAGS), 'pinepaper_map', 'pinepaper_generate']) expect(resolveLoad([n], PINEPAPER_TOOLS)).toEqual({ names: [n], unknown: [], notes: [] });
  });

  it('says what a word cannot open, and does not send anyone away for what the drawing tool makes', () => {
    const voice = resolveLoad(['voice-over'], PINEPAPER_TOOLS);
    expect(voice.notes.join()).toContain('cannot make a voice');
    expect(voice.names).toContain('pinepaper_media');
    expect(resolveLoad(['maze'], PINEPAPER_TOOLS)).toEqual({ names: [], unknown: [], notes: [LOAD_NOTES.maze!] });
  });

  it('an unknown word is refused with the nearest tools, and no word reaches an object of the language itself', () => {
    expect(resolveLoad(['constructor', '__proto__', 'toString', 'zebra'], PINEPAPER_TOOLS).unknown).toEqual(['constructor', '__proto__', 'toString', 'zebra']);
    expect(nearestTools('collage letters', PINEPAPER_TOOLS)[0]).toContain('letter_collage');
    expect(nearestTools('zzzz', PINEPAPER_TOOLS)).toEqual([]);
  });
});
