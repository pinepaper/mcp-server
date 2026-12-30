/**
 * Short craft guides for drawn films, surfaced through `pinepaper_draw { find }`.
 * Kept separate from `PARTS` so they never register as callable worker helpers.
 */

export interface DrawGuide {
  name: string;
  words: string;
  summary: string;
  lines: readonly string[];
}

export const DRAW_GUIDES: readonly DrawGuide[] = [
  {
    name: 'ideas',
    words: 'ideas idea hook opening staging direct directing director shot shots closeup close-up scene sketch storyboard',
    summary: 'What sets a memorable film apart from a clean one: decide these before drawing.',
    lines: [
      'The thing does it itself. When the ask says that something grows, opens, turns or arrives, the subject causes it: a wind-up, an effort, a result that is plain to see. A part that moves on its own reads as an effect.',
      'One picture carries the ask. Let the chart, the list or the name be part of the main object, not a panel beside it.',
      'When one thing becomes another, its own parts turn into the parts of the next, each one followed all the way. Swapping or cross-fading them reads as two pictures.',
      'Place: something near, the subject, something far behind it, and one or two things that belong there. A bare ground only when it was asked for, or for a logo.',
      'Balance: put the subject to one side and the words in the calm part, or let one large thing fill the frame. A small subject centred under a centred title is the weakest of these.',
      'Hook: in the first second something is already happening or a question is asked. A title over an empty frame is not an opening.',
      'Finish: what was promised is complete at the end. Every phase, step or slot is filled and named, all of it stays on show, and the last beat adds something small and alive.',
      'Change the view when there is a story or a character: a wide one for the place, a close one for the face or the hands, then the result. A chart, a title or a logo is better in one steady frame.',
    ],
  },
  {
    name: 'motion',
    words: 'motion movement pacing timing rhythm easing beat plan choreography lead follow settle hold',
    summary: 'Plan Lead -> Follow -> Settle before writing draw().',
    lines: [
      'Write a motion plan comment at the top of scene.js: Idea (what is seen in the first second, and what the subject does), Lead (primary subject/action), Follow (secondary elements overlapping by 0.1-0.25 s), Holds (where key titles/states stay still).',
      'Use asymmetric timing: entrances ease-out over 0.45-0.7 s; exits clear faster with ease-in over 0.25-0.4 s.',
      'Hold titles completely still for at least 1.2-1.8 s so they read comfortably while background/ambient details breathe softly.',
      'Keep the final third alive: add subtle camera push, living light/shadow, or a clean resolving beat instead of letting the action freeze early.',
    ],
  },
  {
    name: 'charts',
    words: 'chart charts graph data story donut ring bar line stat metric counter dashboard analytics',
    summary: 'Clear data story with large hero chart and synced counters.',
    lines: [
      'Size the primary chart (donut, ring, bar group, or line) to fill 60-75% of the safe area — avoid small charts floating in empty frames.',
      'Reveal bars/segments sequentially (0.08-0.15 s stagger) and drive numeric counters from the exact same progress value.',
      'Keep to 1-4 high-contrast callout labels clear of the chart geometry (minimum 28-36 px on 1080p); use callout() for clean elbow leaders.',
      'During the reading hold, add one subtle focal pulse on the highlighted stat or slice.',
    ],
  },
  {
    name: 'explainer',
    words: 'explainer tutorial lesson howto step steps diagram process sequence educational concept',
    summary: 'One visual idea per beat with clean handoffs.',
    lines: [
      'Give each step its own clean stage: exit or dim the previous step before bringing in the next so nothing competes.',
      'Connect cause to effect with along() paths and callout() labels rather than stacking paragraphs on screen.',
      'Hold each resolved state for 1.2-1.8 s with subtle breathing or indicator motion so viewers absorb it.',
    ],
  },
  {
    name: 'vertical',
    words: 'vertical portrait reel short story tiktok 9x16 9:16 mobile phone social post',
    summary: '9:16 safe-zone framing with bold mobile-ready type.',
    lines: [
      'Keep hero subjects and text inside the middle 65% of the height (leave top 12% and bottom 18% clear for platform UI overlays).',
      'Size the focal subject at 50-70% of frame width and keep body text at least 36-44 px on a 1080x1920 canvas.',
      'Structure the film as hook (0-1.5 s) -> payoff (mid) -> bold lockup hold (final 1.5-2 s).',
    ],
  },
  {
    name: '3d',
    words: '3d product bottle lantern glass gloss glaze metal chrome ceramic shiny shader lighting turntable',
    summary: 'Studio-lit 3D and glossy product framing.',
    lines: [
      'Frame the hero object at 65-75% of frame height with its full base inside the safe area and a grounded contact shadow.',
      'Shoes and tools: start from the true side outline, give it width along its length, and round the ends. Keep to few colours.',
      'Use a clean dark or light studio sweep with a soft pool of light underneath; avoid busy backgrounds.',
      'Light glossy/glass/metal shapes with surface() in 2D or shader(studioLight() + ...) in 3D for softbox + coloured edge light, clearcoat, contact AO/shadows, and filmic tone mapping; add gentle camera() push or turntable.',
      'Turn the primary label cleanly toward the camera for the final 1.5 s.',
    ],
  },
  {
    name: 'character',
    words: 'character mascot person animal walk acting rig figure cartoon pose expression',
    summary: 'Grounded, expressive characters with volume and follow-through.',
    lines: [
      'Ground every character with a soft contact shadow (walker() or acting().shadowScale) whose width tracks lift.',
      'Animals: neck, back and belly in one smooth outline, thick thighs, thin shins, hind legs bent at the hock.',
      'Shade torso and limbs with shade() (darker far limbs, crisp rim highlight) so the figure separates cleanly from the backdrop.',
      'Anticipate actions, overlap arm/ear/prop follow-through, keep hands clear of the face, and keep natural breathing and blinks during holds.',
    ],
  },
];

export function findGuides(ask: string): DrawGuide[] {
  const lower = ask.toLowerCase();
  const terms = lower.split(/[^a-z0-9:]+/).filter((t) => t.length >= 2).map((t) => t.replace(/(ing|s)$/, ''));
  if (!terms.length) return [];
  return DRAW_GUIDES
    .map((g) => {
      const name = g.name.toLowerCase();
      const words = g.words.split(' ');
      const score = terms.reduce((n, t) => {
        if (name === t || (t.length >= 3 && name.startsWith(t))) return n + 4;
        if (words.some((w) => w === t || w.replace(/(ing|s)$/, '') === t)) return n + 2;
        return n;
      }, 0);
      return { g, score };
    })
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score)
    .map((x) => x.g);
}

export function formatGuide(g: DrawGuide): string {
  return `[guide: ${g.name}] ${g.summary}\n${g.lines.map((l) => `- ${l}`).join('\n')}`;
}
