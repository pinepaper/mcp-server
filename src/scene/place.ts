/** Where a scene is: a sky or a room with depth, light and weather, in the palette's quieter colours. */
import { alpha, blend, blob, box, ellipse, lch, mix, random, setL, tone, type P } from './geometry.js';
import type { Palette } from './looks.js';

/** depth: 0 does not move with the camera, 1 moves as the subjects do. drift: px a second, wrapping. */
export interface Layer {
  name: string;
  pts: P[];
  colour: string;
  depth: number;
  raw?: string;
  blur?: number;
  opacity?: number;
  line?: number;
  drift?: P;
  wrap?: P;
  sway?: [number, number];
  twinkle?: number;
  plain?: boolean;
}
export interface Place {
  layers: Layer[];
  front: Layer[];
  base: number;
  scenic: boolean;
  colourAt(y: number): string;
  known: boolean;
  light: P;
  table?: number;
}
const KINDS: Array<[RegExp, string]> = [
  [/under ?water|seabed|reef|deep sea|aquarium/, 'reef'],
  [/sea|ocean|harbou?r|coast|beach|lake|river|shore|port/, 'sea'],
  [/space|orbit|galaxy|moon|planet|cosmos/, 'space'],
  [/city|town|skyline|rooftop|street|market|station/, 'city'],
  [/forest|wood(s|land)?\b|jungle/, 'forest'],
  [/mountain|alps|peak|volcano|glacier|cliff/, 'peaks'],
  [/desert|dune|canyon|mesa/, 'desert'],
  [/cave|mine|underground|tunnel|soil/, 'cave'],
  [/hill|field|meadow|farm|garden|park|countryside|village|orchard|apiary/, 'hills'],
  [/stage|theatre|circus|concert|arena/, 'stage'],
  [
    /kitchen|bakery|workshop|lab|office|room|house|shop|studio flat|library|hospital|classroom|barn|cellar|indoors|interior|hall|gym|ward|desk|bench/,
    'room',
  ],
  [/sky|clouds|air/, 'sky'],
  [/grid|blueprint|graph|map|board/, 'grid'],
  [/studio|spotlight|product|showroom|podium/, 'studio'],
  [/plain|none|blank|flat|abstract|paper/, 'plain'],
];

export function placeOf(text: string, pal: Palette, W: number, H: number, seed: string): Place {
  const s = text.toLowerCase(),
    k = KINDS.find(([r]) => r.test(s))?.[1] ?? 'plain',
    extra = /sunburst|\brays\b|\bdots\b|halftone|frame|panel|border/.test(s),
    R = random(seed + k),
    rr = (a: number, b: number): number => a + (b - a) * R(),
    back: Layer[] = [];
  let table: number | undefined;
  const front: Layer[] = [],
    S = Math.min(W, H),
    u = S / 720,
    m = 0.14 * W,
    x0 = -m,
    x1 = W + m,
    tall = H > W;
  const base = H * (tall ? 0.8 : k === 'studio' ? 0.78 : 0.85),
    night = /night|midnight|moonlit|dark/.test(s),
    dusk = /dusk|sunset|dawn|sunrise|evening|golden/.test(s),
    storm = /storm|rain|thunder|grey|gloom/.test(s),
    warm = lch(pal.accent)[1] > 0.05 ? pal.accent : pal.main,
    deep = pal.dark || night;
  let sky = pal.sky,
    low = pal.low,
    far = pal.far,
    gnd = pal.ground;
  const out = !['room', 'studio', 'plain', 'grid', 'stage', 'cave', 'reef', 'space'].includes(k);
  if (!pal.dark && (night || ['space', 'cave'].includes(k))) {
    const n = pal.night,
      q = Math.min(1, 0.075 / (lch(n)[1] || 0.01));
    sky = setL(n, 0.19, q);
    low = setL(blend(n, low, 0.2), 0.36, q);
    far = setL(blend(n, far, 0.25), 0.3, q);
    gnd = setL(blend(n, gnd, 0.4), 0.25, q);
  } else if (!pal.dark && storm) {
    sky = setL(sky, 0.58, 0.9);
    low = setL(low, 0.76);
    far = setL(far, 0.6);
    gnd = setL(gnd, 0.5);
  } else if (!pal.dark && dusk) {
    sky = blend(setL(pal.second, 0.74), sky, 0.45);
    low = blend(setL(warm, 0.88), low, 0.3);
  }
  if (pal.dark && k === 'space') {
    sky = setL(pal.night, 0.13, 0.5);
    low = setL(pal.night, 0.22, 0.6);
  }
  if (k === 'reef' && !pal.dark) {
    const w =
      [pal.main, pal.second, pal.accent].find((c) => {
        const h = (lch(c)[2] + 360) % 360;
        return h > 170 && h < 290 && lch(c)[1] > 0.04;
      }) ?? '#3a94a8';
    sky = setL(w, 0.8, 0.7);
    low = setL(w, 0.5, 0.85);
    far = setL(w, 0.6, 0.6);
    gnd = setL(blend(w, '#c9a66b', 0.35), 0.4, 0.8);
  }
  const add = (l: Layer, f = false): void => {
      (f ? front : back).push(l);
    },
    layer = (name: string, pts: P[], colour: string, depth: number, o: Partial<Layer> = {}): void =>
      add({ name, pts, colour, depth, ...o });
  const ridge = (
    name: string,
    y: number,
    amp: number,
    colour: string,
    depth: number,
    rough = 0,
    o: Partial<Layer> = {},
  ): void => {
    const f = [1, Math.round(rr(2, 4)), Math.round(rr(6, 9))],
      p = [rr(0, 6), rr(0, 6), rr(0, 6)],
      n = 70,
      top: P[] = Array.from({ length: n + 1 }, (_, i) => {
        const v = i / n;
        return [
          mix(x0, x1, v),
          y -
            amp *
              (0.6 * Math.sin(f[0]! * v * 6.3 + p[0]!) +
                0.3 * Math.sin(f[1]! * v * 6.3 + p[1]!) +
                rough * Math.sin(f[2]! * v * 6.3 + p[2]!)),
        ];
      });
    layer(name, [...top, [x1, H * 1.15], [x0, H * 1.15]], colour, depth, o);
  };
  const L: P = [W * (R() < 0.5 ? rr(0.16, 0.27) : rr(0.73, 0.84)), H * rr(0.17, 0.24)];
  const glow = (c: string, x: number, y: number, r: number, a: number, depth = 0.05): void =>
    layer('glow', ellipse(x, y, r, r, 40), c, depth, {
      raw: `radial(ellipse closest-side at 50% 50%,${alpha(c, a)},${alpha(c, a * 0.45)} 45%,${alpha(c, 0)})`,
      plain: true,
    });
  const cloud = (i: number, x: number, y: number, w: number, c: string): void => {
    const o: P[] = [
      [-0.5, 0.1],
      [-0.44, -0.06],
      [-0.28, -0.1],
      [-0.16, -0.25],
      [0.06, -0.28],
      [0.2, -0.14],
      [0.36, -0.15],
      [0.47, -0.02],
      [0.5, 0.1],
      [0.3, 0.13],
      [-0.3, 0.13],
    ];
    layer(`cloud-${i}`, blob(o.map(([a, b]) => [x + a * w, y + b * w] as P)), c, 0.12, { drift: [rr(5, 12) * u, 0] });
  };
  layer('sky', box(x0, -m, x1 - x0, H + 2 * m), sky, 0, { raw: `linear(180deg,${sky},${low})`, plain: true });
  if (out) {
    const orb = night ? '#f6efd6' : setL(warm, 0.87);
    glow(orb, L[0], L[1], S * 0.42, night ? 0.35 : 0.6);
    if (!storm) layer('orb', ellipse(L[0], L[1], S * 0.062, S * 0.062), orb, 0.05, { raw: orb, plain: true });
    if (night)
      for (let i = 0; i < 34; i++)
        layer(`star-${i}`, ellipse(rr(0, W), rr(0, H * 0.5), rr(1, 2.6) * u, undefined, 8), '#fff6dc', 0.03, {
          raw: '#fff6dc',
          twinkle: rr(0.4, 1.4),
          plain: true,
        });
    const cc = deep ? tone(low, 0.09) : storm ? tone(sky, -0.09) : tone(low, 0.03, 0.5);
    for (let i = 0; i < (storm ? 6 : 3); i++)
      cloud(i, rr(0.04, 0.96) * W, H * rr(0.09, storm ? 0.28 : 0.3), S * rr(0.24, 0.46), cc);
  }
  const tree = (
    i: number,
    x: number,
    y: number,
    h: number,
    c: string,
    depth: number,
    pine: boolean,
    f = false,
  ): void => {
    const w = h * (pine ? 0.44 : 0.62),
      t: P[] = pine
        ? [
            [0, -1],
            [0.27, -0.66],
            [0.13, -0.66],
            [0.38, -0.35],
            [0.2, -0.35],
            [0.5, -0.05],
            [0.06, -0.05],
            [0.06, 0],
            [-0.06, 0],
            [-0.06, -0.05],
            [-0.5, -0.05],
            [-0.2, -0.35],
            [-0.38, -0.35],
            [-0.13, -0.66],
            [-0.27, -0.66],
          ]
        : [];
    const pts = pine
      ? t.map(([a, b]) => [x + a * w, y + b * h] as P)
      : ([
          ...blob(
            [
              [0, -1],
              [0.38, -0.88],
              [0.5, -0.6],
              [0.36, -0.34],
              [0.07, -0.3],
            ].map(([a, b]) => [x + a! * w, y + b! * h] as P),
          ).slice(0, 28),
          [x + 0.05 * w, y - 0.28 * h],
          [x + 0.06 * w, y],
          [x - 0.06 * w, y],
          [x - 0.05 * w, y - 0.28 * h],
          ...blob(
            [
              [-0.07, -0.3],
              [-0.36, -0.34],
              [-0.5, -0.6],
              [-0.38, -0.88],
              [0, -1],
            ].map(([a, b]) => [x + a! * w, y + b! * h] as P),
          ).slice(0, 28),
        ] as P[]);
    add({ name: `tree-${depth}-${i}`, pts, colour: c, depth, sway: [rr(0.4, 1), rr(0, 6)] }, f);
  };
  const green =
      lch(pal.main)[2] > 100 && lch(pal.main)[2] < 200
        ? pal.main
        : lch(pal.second)[2] > 100 && lch(pal.second)[2] < 200
          ? pal.second
          : setL(lch(pal.second)[1] > 0.05 ? pal.second : pal.accent, deep ? 0.36 : 0.58, 0.8),
    haze = (c: string, d: number): string => blend(c, low, d);
  if (k === 'hills' || k === 'forest') {
    ridge('ridge-far', H * 0.57, H * 0.05, haze(far, 0.45), 0.2);
    ridge('ridge-mid', H * 0.67, H * 0.045, haze(gnd, 0.4), 0.35);
    const n = k === 'forest' ? 12 : 4;
    for (let i = 0; i < n; i++)
      tree(
        i,
        mix(x0, x1, (i + rr(0.1, 0.9)) / n),
        H * rr(0.7, 0.75),
        S * rr(0.2, 0.36),
        haze(green, 0.5),
        0.45,
        k === 'forest',
      );
    ridge('ground', base - H * 0.045, H * 0.012, gnd, 0.9);
    for (let i = 0; i < (k === 'forest' ? 6 : 2); i++) {
      const v = i % 2 ? rr(0.85, 1.05) : rr(-0.05, 0.15);
      tree(
        i + 20,
        v * W,
        base + H * 0.01,
        S * rr(0.42, 0.62),
        deep ? tone(gnd, 0.08) : setL(green, mix(0.42, lch(green)[0], 0.4)),
        0.8,
        k === 'forest',
      );
    }
    for (let i = 0; i < 22; i++) {
      const x = rr(0, W),
        y = rr(base + H * 0.03, H * 0.98),
        h = rr(10, 22) * u;
      layer(
        `tuft-${i}`,
        [
          [x - 9 * u, y],
          [x - 6 * u, y - h * 0.7],
          [x - 2 * u, y - 3 * u],
          [x, y - h],
          [x + 3 * u, y - 3 * u],
          [x + 7 * u, y - h * 0.75],
          [x + 9 * u, y],
        ],
        tone(gnd, -0.09),
        1,
        { plain: true },
      );
    }
  } else if (k === 'peaks') {
    for (const [j, y, a, d] of [
      [0, 0.62, 0.3, 0.15],
      [1, 0.74, 0.22, 0.35],
    ] as const) {
      const c = haze(far, 0.45 - j * 0.35),
        n = 4 + j;
      for (let i = 0; i < n; i++) {
        const x = mix(x0, x1, (i + rr(0.2, 0.8)) / n),
          h = H * a * rr(0.7, 1.15),
          w = h * rr(0.75, 1);
        layer(
          `peak-${j}-${i}`,
          [
            [x - w, H * y],
            [x - w * 0.4, H * y - h * 0.55],
            [x, H * y - h],
            [x + w * 0.3, H * y - h * 0.6],
            [x + w, H * y],
          ],
          c,
          d,
        );
        layer(
          `snow-${j}-${i}`,
          [
            [x, H * y - h],
            [x + w * 0.16, H * y - h * 0.79],
            [x + w * 0.04, H * y - h * 0.84],
            [x - w * 0.07, H * y - h * 0.72],
            [x - w * 0.21, H * y - h * 0.76],
          ],
          tone(low, 0.04, 0.4),
          d,
          { plain: true },
        );
      }
    }
    ridge('ground', base - H * 0.04, H * 0.02, gnd, 0.9);
  } else if (k === 'desert') {
    for (let i = 0; i < 4; i++) {
      const x = rr(0, W),
        w = S * rr(0.16, 0.34),
        h = S * rr(0.1, 0.26),
        y = H * 0.67;
      layer(
        `mesa-${i}`,
        [
          [x - w, y],
          [x - w * 0.72, y - h * 0.5],
          [x - w * 0.6, y - h],
          [x + w * 0.55, y - h],
          [x + w * 0.7, y - h * 0.45],
          [x + w, y],
        ],
        haze(far, 0.3),
        0.25,
      );
    }
    ridge('dune-far', H * 0.69, H * 0.03, haze(gnd, 0.45), 0.4);
    ridge('dune-mid', H * 0.76, H * 0.04, haze(gnd, 0.2), 0.6);
    ridge('ground', base - H * 0.03, H * 0.018, gnd, 0.9);
  } else if (k === 'city') {
    for (const [j, d] of [
      [0, 0.2],
      [1, 0.45],
    ] as const) {
      let x = x0;
      while (x < x1) {
        const w = S * rr(0.08, 0.17),
          h = H * rr(0.2, 0.44) * (j ? 0.75 : 1),
          y = base - H * 0.02,
          c = haze(j ? tone(far, -0.1) : far, j ? 0.12 : 0.45);
        layer(
          `tower-${j}-${Math.round(x)}`,
          R() < 0.3
            ? [
                [x, y],
                [x, y - h],
                [x + w / 2, y - h - w * 0.35],
                [x + w, y - h],
                [x + w, y],
              ]
            : box(x, y - h, w, h),
          c,
          d,
        );
        if (j)
          for (let a = 0; a < 3; a++)
            for (let b = 0; b < 5; b++)
              if (R() < 0.42 && h > S * 0.12 + b * 34 * u)
                layer(
                  `win-${Math.round(x)}-${a}${b}`,
                  box(x + w * (0.18 + a * 0.25), y - h + (16 + b * 34) * u, w * 0.13, 15 * u),
                  deep || dusk ? setL(warm, 0.86) : tone(c, 0.09),
                  d,
                  { plain: true },
                );
        x += w + S * rr(0.004, 0.03);
      }
    }
    layer('ground', box(x0, base - H * 0.03, x1 - x0, H * 0.4), gnd, 0.9);
    layer('kerb', box(x0, base - H * 0.03, x1 - x0, 7 * u), tone(gnd, 0.09), 0.9, { plain: true });
  } else if (k === 'sea') {
    ridge('coast', H * 0.6, H * 0.03, haze(far, 0.4), 0.2);
    const sea = deep
      ? tone(gnd, 0.05)
      : blend(
          gnd,
          [pal.main, pal.second, pal.accent].find((c) => lch(c)[2] < -80 || lch(c)[2] > 170) ?? '#3b8ea5',
          0.55,
        );
    for (let i = 0; i < 4; i++) {
      const y = H * (0.63 + i * 0.09),
        w = 110 * u * (1 + i * 0.35),
        top: P[] = Array.from({ length: 90 }, (_, j) => {
          const x = x0 - w * 2 + (j * (x1 - x0 + w * 4)) / 89;
          return [x, y - (4 + i * 3) * u * Math.sin((x / w) * Math.PI * 2)];
        });
      layer(
        `wave-${i}`,
        [...top, [x1 + w * 2, H * 1.2], [x0 - w * 2, H * 1.2]],
        tone(haze(sea, 0.42 - i * 0.13), -i * 0.02),
        0.3 + i * 0.2,
        { drift: [(i % 2 ? -1 : 1) * w * 0.4, 0], wrap: [w, 0] },
      );
    }
  } else if (k === 'reef') {
    for (let i = 0; i < 5; i++) {
      const x = W * (0.05 + i * 0.22);
      layer(
        `ray-${i}`,
        [
          [x, -m],
          [x + W * 0.07, -m],
          [x + W * 0.2, H],
          [x + W * 0.02, H],
        ],
        '#ffffff',
        0.05,
        { raw: `linear(180deg,rgba(255,255,255,0.26),rgba(255,255,255,0))`, twinkle: 0.3 + i * 0.07, plain: true },
      );
    }
    ridge('ridge-far', H * 0.72, H * 0.05, haze(far, 0.5), 0.25, 0.12);
    ridge('ground', base - H * 0.03, H * 0.02, gnd, 0.9, 0.08);
    for (let i = 0; i < 12; i++) {
      const x = (i % 2 ? rr(0.72, 1) : rr(0, 0.28)) * W,
        h = S * rr(0.12, 0.34),
        w = 10 * u;
      layer(
        `weed-${i}`,
        blob([
          [x - w, base + 20 * u],
          [x - w * 1.5, base - h * 0.5],
          [x, base - h],
          [x + w * 1.4, base - h * 0.45],
          [x + w, base + 20 * u],
        ]),
        i % 3 ? tone(green, -0.05) : pal.accent,
        0.85,
        { sway: [3, rr(0, 6)] },
      );
    }
    for (let i = 0; i < 16; i++)
      layer(`bubble-${i}`, ellipse(rr(0, W), rr(0, H), rr(3, 9) * u, undefined, 16), '#ffffff', 0.8, {
        raw: 'rgba(255,255,255,0.4)',
        drift: [0, -rr(40, 90) * u],
        wrap: [0, H + 40],
        plain: true,
      });
  } else if (k === 'space') {
    glow(setL(pal.main, 0.5), W * 0.3, H * 0.35, S * 0.75, 0.42);
    glow(setL(pal.accent, 0.5), W * 0.8, H * 0.7, S * 0.6, 0.32);
    for (let i = 0; i < 90; i++)
      layer(`star-${i}`, ellipse(rr(0, W), rr(0, H), rr(0.8, 2.8) * u, undefined, 8), '#ffffff', rr(0.02, 0.2), {
        raw: i % 5 ? '#f4f1ff' : setL(warm, 0.85),
        twinkle: rr(0.3, 1.5),
        plain: true,
      });
    layer('planet', ellipse(L[0], L[1], S * 0.1), setL(pal.second, 0.55), 0.15);
  } else if (k === 'cave') {
    glow(setL(warm, 0.6), W * 0.5, H * 0.5, S * 0.7, 0.35);
    for (const [n, up] of [
      ['roof', true],
      ['floor', false],
    ] as const) {
      const p: P[] = Array.from({ length: 17 }, (_, i) => [
        mix(x0, x1, i / 16),
        up
          ? H * (0.05 + (i % 2 ? 0.02 : rr(0.06, 0.2)) + 0.22 * Math.abs(i / 8 - 1) ** 3)
          : base - H * (0.02 + (i % 2 ? 0 : rr(0, 0.05)) + 0.2 * Math.abs(i / 8 - 1) ** 3),
      ]);
      layer(n === 'floor' ? 'ground' : n, [...p, [x1, up ? -m : H * 1.2], [x0, up ? -m : H * 1.2]], gnd, 0.85);
    }
  } else if (k === 'room' || k === 'stage') {
    const wall = deep ? low : tone(sky, 0.01),
      line = base - H * 0.06;
    layer('wall', box(x0, -m, x1 - x0, H + m), wall, 0.3, {
      raw: `linear(180deg,${tone(wall, deep ? -0.03 : -0.05)},${tone(wall, 0.02)})`,
      plain: true,
    });
    if (k === 'room') {
      const wx = W * (tall ? 0.3 : 0.17),
        wy = H * 0.36,
        ww = S * 0.17,
        wh = S * 0.22,
        day = deep ? setL(warm, 0.6) : setL(low, 0.98, 0.7);
      layer(
        'frame',
        box(wx - ww - 9 * u, wy - wh - 9 * u, 2 * ww + 18 * u, 2 * wh + 18 * u, 4 * u),
        tone(wall, deep ? 0.12 : -0.14),
        0.4,
      );
      layer('pane', box(wx - ww, wy - wh, 2 * ww, 2 * wh), day, 0.4, {
        raw: `linear(180deg,${tone(day, -0.06)},${day})`,
        plain: true,
      });
      layer('bar-v', box(wx - 3 * u, wy - wh, 6 * u, 2 * wh), tone(wall, deep ? 0.12 : -0.14), 0.4, { plain: true });
      layer('bar-h', box(wx - ww, wy - 3 * u, 2 * ww, 6 * u), tone(wall, deep ? 0.12 : -0.14), 0.4, { plain: true });
      const sy = H * 0.3,
        sx = W * 0.72,
        sw = S * 0.3;
      layer('shelf', box(sx - sw, sy, 2 * sw, 9 * u), tone(wall, -0.18), 0.4);
      for (let i = 0; i < 8; i++) {
        const x = sx - sw + (i + 0.35) * ((2 * sw) / 8),
          h = S * rr(0.05, 0.12),
          w = S * rr(0.025, 0.05),
          c = haze([pal.main, pal.second, pal.accent, far][i % 4]!, 0.42);
        layer(
          `jar-${i}`,
          i % 3
            ? box(x, sy - h, w, h, 5 * u)
            : blob([
                [x, sy],
                [x - w * 0.2, sy - h * 0.5],
                [x + w * 0.3, sy - h],
                [x + w * 0.8, sy - h],
                [x + w * 1.2, sy - h * 0.5],
                [x + w, sy],
              ]),
          c,
          0.4,
        );
      }
      layer('ground', box(x0, line, x1 - x0, H * 0.4), gnd, 0.8);
      layer('skirting', box(x0, line - 11 * u, x1 - x0, 11 * u), tone(wall, deep ? 0.07 : -0.1), 0.8, { plain: true });
      layer(
        'beam',
        [
          [wx - ww, wy - wh],
          [wx + ww, wy - wh],
          [wx + ww * 5, H],
          [wx + ww * 1.2, H],
        ],
        day,
        0.5,
        {
          raw: `linear(150deg,${alpha(setL(warm, 0.93), deep ? 0.14 : 0.2)},${alpha(setL(warm, 0.93), 0)})`,
          plain: true,
        },
      );
      if (/table|bench|desk|counter|kitchen|bakery|workshop|lab/.test(s)) {
        table = base - S * 0.225;
        const l = tall ? 0.05 : 0.2,
          r = tall ? 0.95 : 0.93;
        const tc = deep ? tone(gnd, 0.12) : blend(tone(gnd, -0.16), '#8a5a38', 0.35);
        layer('table-leg-l', box(W * (l + 0.03), base - S * 0.2, 16 * u, S * 0.2), tone(tc, -0.07), 1);
        layer('table-leg-r', box(W * (r - 0.05), base - S * 0.2, 16 * u, S * 0.2), tone(tc, -0.07), 1);
        layer('table', box(W * l, base - S * 0.225, W * (r - l), 20 * u, 5 * u), tc, 1);
      }
    } else {
      glow(setL(warm, 0.8), W / 2, H * 0.5, S * 0.55, 0.5, 0.3);
      layer('ground', box(x0, line, x1 - x0, H * 0.4), gnd, 0.8);
      for (const f of [0, 1])
        for (let i = 0; i < 5; i++) {
          const w = W * 0.052,
            x = f ? W + m - i * w : -m + i * w - w * 0.0,
            c = tone(deep ? setL(pal.main, 0.33) : pal.main, i % 2 ? -0.07 : 0.0),
            z = f ? -1 : 1;
          layer(
            `curtain-${f}-${i}`,
            blob([
              [x, -m],
              [x + z * w * 1.5, -m],
              [x + z * w * 1.35, H * 0.4],
              [x + z * w * 1.5, base + 10 * u],
              [x, base + 10 * u],
            ]),
            c,
            0.9,
          );
        }
      layer(
        'valance',
        [
          [x0, -m],
          [x1, -m],
          ...Array.from(
            { length: 73 },
            (_, i) => [mix(x1, x0, i / 72), H * 0.05 + H * 0.05 * Math.abs(Math.sin((i / 72) * Math.PI * 9))] as P,
          ),
        ],
        tone(deep ? setL(pal.main, 0.33) : pal.main, 0.03),
        0.95,
      );
    }
  } else if (k === 'studio') {
    glow(deep ? tone(low, 0.13) : '#ffffff', W * 0.5, H * 0.44, S * 0.72, 0.75);
    layer('ground', ellipse(W / 2, base + S * 0.12, W * 0.75, S * 0.2), gnd, 0.7, {
      raw: `radial(ellipse closest-side at 50% 40%,${alpha(tone(deep ? low : gnd, 0.08), 0.9)},${alpha(low, 0)})`,
      plain: true,
    });
  } else if (k === 'grid') {
    const g = S / 14;
    for (let i = -2; i * g < W + g * 2; i++)
      layer(
        `gv-${i}`,
        [
          [i * g, -g],
          [i * g, H + g],
        ],
        pal.dark ? tone(low, 0.12) : tone(low, -0.06),
        0.3,
        { line: (i % 4 ? 0.8 : 1.7) * u, plain: true, opacity: 0.7 },
      );
    for (let i = -2; i * g < H + g * 2; i++)
      layer(
        `gh-${i}`,
        [
          [-g, i * g],
          [W + g, i * g],
        ],
        pal.dark ? tone(low, 0.12) : tone(low, -0.06),
        0.3,
        { line: (i % 4 ? 0.8 : 1.7) * u, plain: true, opacity: 0.7 },
      );
  } else if (k === 'plain') {
    glow(deep ? tone(low, 0.1) : tone(low, 0.05), W * 0.36, H * 0.3, S * 0.85, 0.85, 0.1);
    glow(setL(pal.second, deep ? 0.36 : 0.86), W * 0.86, H * 0.88, S * 0.6, 0.45, 0.2);
  }
  if (/sunburst|\brays\b/.test(s)) {
    const n = 18,
      r = Math.hypot(W, H),
      cy = out || k === 'room' ? H * 0.55 : H / 2,
      c = deep ? tone(sky, 0.07) : blend(sky, pal.second, 0.3),
      cut = back.findIndex((l) => !/^(sky|glow|orb|star|cloud)/.test(l.name)),
      rays: Layer[] = Array.from({ length: n }, (_, i) => {
        const a = (2 * Math.PI * i) / n,
          b = a + Math.PI / n;
        return {
          name: `ray-${i}`,
          pts: [
            [W / 2, cy],
            [W / 2 + r * Math.cos(a), cy + r * Math.sin(a)],
            [W / 2 + r * Math.cos(b), cy + r * Math.sin(b)],
          ] as P[],
          colour: c,
          raw: c,
          depth: 0.05,
          plain: true,
        };
      });
    back.splice(back.length && cut >= 0 ? Math.min(cut, back.length) : back.length, 0, ...rays);
  }
  if (/\bdots\b|halftone/.test(s)) {
    const g = 24 * u,
      c = deep ? tone(sky, 0.12) : blend(sky, pal.main, 0.4);
    for (let j = 0; j < 9; j++)
      for (let i = 0; i * g < W + g; i++)
        if (i * g + j * g * 1.5 < W * 0.62 || j < 3)
          layer(
            `dot-${j}-${i}`,
            ellipse(i * g + (j % 2 ? g / 2 : 0), j * g * 0.86 + 8 * u, g * 0.34 * (1 - j / 9), undefined, 10),
            c,
            0.05,
            { raw: c, plain: true },
          );
  }
  if (/frame|panel|border/.test(s)) {
    const q = 22 * u,
      o = 40,
      a = box(-o, -o, W + 2 * o, H + 2 * o),
      b = box(q, q, W - 2 * q, H - 2 * q);
    layer('frame', [...a, a[0]!, b[0]!, b[3]!, b[2]!, b[1]!, b[0]!, a[0]!], pal.light, -1, {
      raw: pal.light,
      plain: true,
    });
    front.push(back.pop()!);
    layer('frame-line', [...b, b[0]!], pal.ink, -1, { line: 5 * u, plain: true });
    front.push(back.pop()!);
  }
  const fall = (
    n: string,
    count: number,
    c: string,
    make: (x: number, y: number) => P[],
    d: () => P,
    o: Partial<Layer> = {},
  ): void => {
    for (let i = 0; i < count; i++)
      add(
        {
          name: `${n}-${i}`,
          pts: make(rr(0, W), rr(0, H)),
          colour: c,
          raw: c,
          depth: 1,
          drift: d(),
          wrap: [0, H * 1.1],
          plain: true,
          ...o,
        },
        true,
      );
  };
  if (/rain|storm|drizzle/.test(s))
    fall(
      'rain',
      46,
      alpha(tone(low, 0.12, 0.6), 0.7),
      (x, y) => [
        [x, y],
        [x + 2.4 * u, y],
        [x - 7 * u, y + 34 * u],
        [x - 9 * u, y + 34 * u],
      ],
      () => [-180 * u, rr(800, 1100) * u],
    );
  if (/snow|blizzard|winter/.test(s))
    fall(
      'snow',
      54,
      'rgba(255,255,255,0.9)',
      (x, y) => ellipse(x, y, rr(2, 6) * u, undefined, 10),
      () => [rr(-20, 20) * u, rr(45, 110) * u],
    );
  if (/leaves|autumn|petals/.test(s))
    fall(
      'leaf',
      16,
      pal.accent,
      (x, y) =>
        blob([
          [x - 9 * u, y],
          [x, y - 5 * u],
          [x + 10 * u, y],
          [x, y + 5 * u],
        ]),
      () => [rr(-60, -20) * u, rr(50, 100) * u],
    );
  if (/dust|spores|pollen|fireflies|embers|motes|sparks/.test(s))
    fall(
      'mote',
      26,
      alpha(setL(warm, 0.86), 0.75),
      (x, y) => ellipse(x, y, rr(1.5, 4) * u, undefined, 8),
      () => [rr(-12, 12) * u, -rr(12, 40) * u],
      { twinkle: rr(0.4, 1) },
    );
  if (/confetti/.test(s))
    for (const c of [pal.main, pal.second, pal.accent])
      fall(
        `confetti-${c}`,
        14,
        c,
        (x, y) => box(x, y, 9 * u, 15 * u, 2 * u),
        () => [rr(-30, 30) * u, rr(120, 240) * u],
      );
  for (const l of back) if (/^(ground|kerb|skirting|table|tuft|weed)/.test(l.name)) l.depth = 1;
  return {
    layers: back,
    front,
    base,
    ...(table !== undefined ? { table } : {}),
    scenic: out || ['room', 'stage', 'reef', 'cave'].includes(k),
    known: extra || KINDS.some(([r]) => r.test(s)) || !s.trim(),
    light: L,
    colourAt: (y) =>
      ['plain', 'grid', 'studio', 'space'].includes(k) || y < base - H * 0.05 ? blend(sky, low, y / H) : gnd,
  };
}
