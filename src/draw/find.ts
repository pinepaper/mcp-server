/**
 * What pinepaper_draw {find} answers. An assistant types what it is about to draw ("watercolour", "a map with a route", "art
 * styles"), not the name of a helper, and before it knows what there is. So the words are looked up in all three places that
 * may have something: the drawing helpers, the tools a drawing cannot replace, and the named looks. Where there is nothing,
 * that is the first thing said, so a helper that only shares a word is never taken for an answer.
 */
import { listStyles } from '../design/design-systems.js';
import { DRAW_FONTS } from './fonts.js';
import { callText, findParts, type Part, PARTS } from './parts/index.js';

const plain = (w: string): string => w.replace(/(ing|es|s|e)$/, '');
const wordsOf = (ask: string): string[] => ask.toLowerCase().replace(/colour/g, 'color').replace(/\b(p?op)[\s-]+art\b/g, '$1art').replace(/\b(flow|org)[\s-]+chart/g, '$1chart').replace(/\b(mind|concept)[\s-]+map/g, 'mindmap').replace(/^\s*mermaid\s*$/, 'diagram').split(/[^a-z0-9]+/).filter((t) => t.length > 1);

/** Words in a helper's list that say nothing alone: a sea wave is not a hand wave, a travel poster has no route in it, and a
 * yoga studio is not studio light. Two of them for the same helper ("studio lighting", "text on a path") do say it. */
const LOOSE: ReadonlySet<string> = new Set([
  'path road follow flight trail bee car plane travel motion move map curve orbit arc circle ring arch badge stamp logo',
  'text letter lettering word find grid alphabet dotted practice name number greeting card wish hero button pill caption label leader pointer pointing part technical diagram',
  'person people man woman child figure character step wave hop alive cute animate creature animal expression face body form',
  'christmas winter weather rain leaves petals background scene painted',
  'light lighting studio shadow highlight rim depth perspective push pan turntable grain grade texture finish polish crisp film reflection wood',
].flatMap((l) => l.split(' ')).map(plain));
/** What people call a helper's work, beside the words it has. */
const ALSO: Readonly<Record<string, string>> = { callout: 'pointing part', walker: 'running' };
/** Words for what it is printed on or for whom: they never say which helper, however many there are. */
const FOR_WHOM: ReadonlySet<string> = new Set('printable worksheet game puzzle kid page school style art'.split(' ').map(plain));
/** A word that changes what the next one means. */
const NOT_THAT: ReadonlyArray<[RegExp, string]> = [[/\bstained[\s-]+glass\b/gi, 'stained'], [/\bglass(es)?\s+(window|mosaic)\b/gi, '$2'], [/\b(elephant|dog|cat|horse|lion|tiger|fox|dino(saur)?|bear|cow|bird|penguin|camel|giraffe|wolf|deer|sheep|animal)s?\s+(walk|run|legs|strid)\w*/gi, '$1'], [/\b(walk|runn)ing\s+(elephant|dog|cat|horse|lion|tiger|fox|dino(saur)?|bear|cow|bird|penguin|camel|giraffe|wolf|deer|sheep|animal)/gi, '$2']];

/** What a drawing cannot do by itself, or the person may want as data: everyday words, the words to load, and what comes. */
const TOOLS: ReadonlyArray<{ words: string; not?: RegExp; load: string; gives: string }> = [
  { words: 'map country countries continent globe geography', not: /\b(mind|concept|treasure|pirate|site|story|fantasy|heat|street|trail|subway|metro|floor|seating|old)\s*-?maps?\b|\bcountry\s+(music|song|house|kitchen|road)/i, load: 'map', gives: 'real outlines of countries and regions, to colour and to fly between' },
  { words: 'diagram flowchart orgchart mindmap', not: /\b(light|body|anatomy|plant|cell|exploded|cutaway|venn|sewing|knitting|dance)\w*\s+diagram/i, load: 'diagram', gives: 'boxes joined by arrows that stay joined when the person moves them' },
  { words: 'chart graph histogram dashboard', not: /\b(reward|chore|habit|weekly|daily|sticker|growth|height|star|eye|seating|alphabet)\w*\s*-?charts?\b/i, load: 'chart', gives: 'charts made from rows of numbers' },
  { words: 'sound music audio song jingle sfx soundtrack', not: /wave\s*form|visuali[sz]|equali[sz]|spectrum|sound\s*waves?|\b(poster|flyer|cover|notes?|sheet|logo|player|festival|gig|concert)\b/i, load: 'sound', gives: 'music and sound effects made here; render_soundtrack saves a file, which goes in audio' },
  { words: 'caption subtitle', load: 'captions', gives: 'captions in time with speech, and .srt files' },
  { words: 'lottie', load: 'lottie', gives: 'Lottie files' },
  { words: 'equation formula latex', load: 'equation', gives: 'typeset formulas' },
  { words: 'quiz interactive clickable widget', load: 'interactive', gives: 'something people can press, for a web page' },
];
const EDITABLE = 'Items the person can change later, or an animated SVG: pinepaper_agent_batch_execute, not a drawing.';
/** Words answered with a sentence and nothing to call. */
const NOTES: ReadonlyArray<{ words: string; says: string }> = [
  { words: 'transparent transparency alpha', says: 'A drawing is always filmed on a solid page. For a see-through background build it with pinepaper_agent_batch_execute, then pinepaper_agent_export {format:"apng"} for something that moves or "png" for a still. The GIFs made here cannot hold it.' },
  { words: 'editable edit svg', says: EDITABLE },
  { words: 'font fonts typeface typefaces', says: `Fonts a drawing has: ${Object.keys(DRAW_FONTS).join(', ')}.` },
];

/** Everyday names of looks whose own name says it otherwise. */
const LOOK_WORDS: Readonly<Record<string, string>> = {
  swiss: 'swiss_typographic', helvetica: 'swiss_typographic', neumorphism: 'neumorphic_glass', neumorphic: 'neumorphic_glass', glassmorphism: 'neumorphic_glass',
  riso: 'risograph_print', risograph: 'risograph_print', cyberpunk: 'cyberpunk_neon', bauhaus: 'bauhaus_geometric', deco: 'art_deco_geometric', gatsby: 'art_deco_geometric',
  nouveau: 'art_nouveau', memphis: 'memphis_group', brutalist: 'brutalist_raw', brutalism: 'brutalist_raw', stijl: 'de_stijl_neoplasticism', mondrian: 'de_stijl_neoplasticism',
  popart: 'pop_art_expression', warhol: 'pop_art_expression', vaporwave: 'vaporwave_retro', y2k: 'y2k_frutiger_aero', frutiger: 'y2k_frutiger_aero', midcentury: 'mid_century_upa', century: 'mid_century_upa',
  pixel: 'pixel_art_8bit', '8bit': 'pixel_art_8bit', clay: 'claymorphism', claymorphism: 'claymorphism', psychedelic: 'op_art_psychedelic', opart: 'op_art_psychedelic',
};
const ASKS_FOR_LOOKS: ReadonlySet<string> = new Set(['style', 'look', 'aesthetic', 'art', 'theme', 'movement'].map(plain));

const has = (list: string, terms: readonly string[]): boolean => { const all = new Set(list.split(' ').map(plain)); return terms.some((t) => all.has(plain(t))); };
const sayLook = (id: string): string => id.replace(/_/g, ' ');

/** A look by its colours and the typefaces a drawing has: the values, not how to paint it. */
function lookText(id: string): string {
  const s = listStyles().find((x) => x.style === id)!, fonts = Object.keys(DRAW_FONTS).filter((f) => s.fonts.some((stack) => stack.includes(f)));
  return `Look "${sayLook(id)}": ${s.background ? `page ${s.background}; ` : ''}colours ${s.palette.join(', ')}${fonts.length ? `; fonts ${fonts.join(', ')}` : ''}. The shapes are yours to draw.`;
}

/** The helpers made for these words. One that shares only a loose word is not offered: every name is listed below it. */
function helpersFor(ask: string): Part[] {
  const clear = NOT_THAT.reduce((s, [from, to]) => s.replace(from, to), ask), terms = wordsOf(clear).filter((t) => t.length > 2).map(plain), found = findParts(clear);
  const sure = (p: Part): boolean => {
    const own = new Set([...`${p.words} ${ALSO[p.name] ?? ''}`.split(' '), ...p.name.split(/(?=[A-Z])/)].map((w) => plain(w.toLowerCase()))), hits = new Set(terms.filter((t) => own.has(t) && !FOR_WHOM.has(t)));
    return terms.includes(p.name.toLowerCase()) || [...hits].some((t) => !LOOSE.has(t)) || hits.size > 1;
  };
  return found.filter(sure);
}

export function findText(ask: string): string {
  const named = PARTS.find((p) => p.name.toLowerCase() === ask.trim().toLowerCase());
  if (named) return callText([named]);
  if (/^(all|list|everything|help|helpers?)$/i.test(ask.trim())) return `Helpers: ${PARTS.map((p) => `${p.name} (${p.makes})`).join('; ')}. {find:"name"} shows how to call one; {find:"styles"} lists looks.`;
  const terms = wordsOf(ask), made = helpersFor(ask), ids = listStyles().filter((s) => s.palette.length).map((s) => s.style as string);
  const looks = [...new Set(terms.map((t) => LOOK_WORDS[t]).filter((id): id is string => !!id && ids.includes(id)))].slice(0, 2);
  const only = terms.every((t) => ASKS_FOR_LOOKS.has(plain(t)) || ['all', 'list', 'of', 'the', 'different', 'available', 'design'].includes(t)) && terms.some((t) => ASKS_FOR_LOOKS.has(plain(t)));
  const extra = [
    ...looks.map(lookText),
    ...(only ? [`Looks with colours and fonts ready: ${ids.map(sayLook).join(', ')}. {find:"bauhaus"} gives one. Any other look (watercolor, woodcut, chalk, ink, paper cut-out) has nothing ready and needs nothing: paint it with the functions you have.`] : []),
    ...TOOLS.filter((t) => has(t.words, terms) && !t.not?.test(ask)).map((t) => `Another tool may suit: pinepaper_set_toolkit {load:["${t.load}"]} gives ${t.gives}.`),
    ...NOTES.filter((n) => has(n.words, terms)).map((n) => n.says),
  ];
  const asked = JSON.stringify(ask.slice(0, 80));
  if (made.length) return [callText(made.slice(0, 4)), ...extra].join('\n');
  const nothing = `No helper is made for ${asked}: draw it yourself with the functions you have.`;
  if (extra.length) return [only ? '' : nothing, ...extra].filter(Boolean).join('\n');
  return `${nothing}\nThere are: ${PARTS.map((p) => p.name).join(', ')}. {find:"name"} shows how to call one, {find:"helpers"} what each makes, {find:"styles"} the looks.`;
}
