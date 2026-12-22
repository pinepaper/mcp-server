"""Scene helpers: build a list of batch operations and save it. Standard library only; reads nothing."""
import json, math, random

ops = []

def _r(v):
    if isinstance(v, float): return round(v, 3)
    if isinstance(v, (list, tuple)): return [_r(x) for x in v]
    if isinstance(v, dict): return {k: _r(x) for k, x in v.items()}
    return v

def op(type, **k):
    ops.append(_r(dict(type=type, **k)))

def canvas(w, h, bg):
    op('set_canvas_size', width=w, height=h); op('set_background', backgroundColor=bg)

def create(kind, name, x, y, **p):
    op('create', itemType=kind, position=[x, y], properties=dict(p, name=name)); return name

def rect(name, x, y, w, h, color, **p):
    return create('rectangle', name, x, y, width=w, height=h, color=color, **p)

def circ(name, x, y, r, color, **p):
    return create('circle', name, x, y, radius=r, color=color, **p)

def text(name, x, y, s, size, color, **p):
    return create('text', name, x, y, content=s, fontSize=size, color=color, **p)

def _pts(pts): return [[round(a, 1), round(b, 1)] for a, b in pts]

def path(name, pts, fill=None, stroke=None, sw=0, closed=True, smooth=False, **p):
    op('create', itemType='path', properties=dict(dict(segments=_pts(pts), closed=closed, smooth=smooth,
       fillColor=fill or 'transparent', strokeColor=stroke or 'transparent', strokeWidth=sw, name=name), **p)); return name

def kf(name, time, easing='linear', **props):
    # An easing shapes the move arriving at its key, so the first key has none.
    if easing == 'linear': op('keyframe_animate', itemId=name, keys=dict(props, time=list(time), easing=easing)); return
    op('keyframe_animate', itemId=name, keyframes=[dict(time=t, properties={k: v[i] for k, v in props.items() if v[i] is not None},
       **({'easing': easing} if i else {})) for i, t in enumerate(time)])

def fade(name, t, d=0.4, to=1):
    kf(name, [0, t, t + d] if t > 0 else [0, d], 'easeOut', opacity=[0, 0, to] if t > 0 else [0, to])

def frames(duration, step=0.1):
    n = round(duration / step); return [round(i * duration / n, 3) for i in range(n + 1)]

def morph(name, fn, T, fill=None, **p):
    F = [_pts(fn(t)) for t in T]; path(name, F[0], fill, **p); kf(name, T, segments=F); return name

def group(name, items, pivot=None):
    op('group', itemIds=list(items), groupName=name, **({'pivot': pivot} if pivot else {})); return name

def ease(a, b, t):
    u = min(1, max(0, (t - a) / ((b - a) or 1))); return u * u * (3 - 2 * u)

def lerp(a, b, u):
    return a + (b - a) * u if not isinstance(a, (list, tuple)) else tuple(x + (y - x) * u for x, y in zip(a, b))

def ell(cx, cy, rx, ry, n=32, rot=0):
    c, s = math.cos(math.radians(rot)), math.sin(math.radians(rot)); A = [2 * math.pi * i / n for i in range(n)]
    return [(cx + rx * math.cos(a) * c - ry * math.sin(a) * s, cy + rx * math.cos(a) * s + ry * math.sin(a) * c) for a in A]

def spline(pts, n=8, closed=True):
    m = len(pts); out = []
    for i in range(m if closed else m - 1):
        a, b, c, d = (pts[(i + k) % m] if closed else pts[max(0, min(m - 1, i + k))] for k in (-1, 0, 1, 2))
        for j in range(n):
            u = j / n
            out.append(tuple(.5 * (2 * q + (r - p) * u + (2 * p - 5 * q + 4 * r - s) * u * u + (3 * q - p - 3 * r + s) * u ** 3) for p, q, r, s in zip(a, b, c, d)))
    return out if closed else out + [tuple(pts[-1])]

def limb(a, b, w0, w1, n=8):
    t = math.atan2(b[1] - a[1], b[0] - a[0]); cap = lambda p, w, s: [(p[0] + w / 2 * math.cos(s + math.pi * i / n), p[1] + w / 2 * math.sin(s + math.pi * i / n)) for i in range(n + 1)]
    return cap(b, w1, t - math.pi / 2) + cap(a, w0, t + math.pi / 2)

def _mix(c, d, u):
    h = lambda s: [int(s.lstrip('#')[i:i + 2], 16) for i in (0, 2, 4)]
    return '#' + ''.join('%02x' % round(p + (q - p) * u) for p, q in zip(h(c), h(d)))

def cloud(name, x, y, w, color='#ffffff', pivot=None):
    b = y + .22 * w; C = [(x + a * w, b - h * w, r * w) for a, h, r in ((-.37, .13, .13), (-.2, .2, .17), (.02, .25, .23), (.23, .18, .16), (.38, .12, .12))]
    top = lambda q: min(cy - math.sqrt(max(0, r * r - (q - cx) ** 2)) for cx, cy, r in C if abs(q - cx) <= r + .001)  # .001: the two ends round either way
    arc = lambda c, s, e: [(c[0] + c[2] * math.cos(s + (e - s) * i / 10), c[1] + c[2] * math.sin(s + (e - s) * i / 10)) for i in range(11)]
    l, r = C[0][0] - C[0][2], C[-1][0] + C[-1][2]
    path(name + '-body', [(l + (r - l) * i / 90, top(min(r, l + (r - l) * i / 90))) for i in range(91)] + arc(C[-1], 0, math.pi / 2) + arc(C[0], math.pi / 2, math.pi),
         f'linear(180deg,{color},{_mix(color, "#6b7fa8", .3)})')
    return group(name, [name + '-body'], pivot)

def drop(name, x, y, h, color='#4aa8e0', pivot=None):
    P = []
    for i in range(40):
        t = 2 * math.pi * i / 40; P.append((x + .62 * h * math.sin(t) * math.sin(t / 2) ** 1.6 * .78, y - h / 2 * math.cos(t)))
    path(name + '-body', P, f'linear(180deg,{_mix(color, "#ffffff", .45)},{color} 60%,{_mix(color, "#0a2a55", .25)})')
    path(name + '-shine', ell(x - .13 * h, y + .2 * h, .05 * h, .12 * h, 20, 18), '#ffffff', opacity=.75)
    return group(name, [name + '-body', name + '-shine'], pivot)

def shadow(name, x, y, w, h=None, color='20,24,40', a=.35):
    return create('ellipse', name, x, y, width=w, height=h or w * .2, color=f'radial(ellipse closest-side at 50% 50%, rgba({color},{a}), rgba({color},{a * .55}) 45%, rgba({color},0))')

def rays(name, x, y, r, color, n=16, turn=0):
    """A sunburst: n wedges from one centre, as a single shape. turn: degrees it turns over 10 seconds."""
    a = math.pi / n; pt = lambda t: f'{x + r * math.cos(t):.1f} {y + r * math.sin(t):.1f}'
    create('path', name, x, y, pathData=''.join(f'M{x} {y}L{pt(2 * a * i)}L{pt(2 * a * i + a)}Z' for i in range(n)), fillColor=color)
    if turn: kf(name, [0, 10], rotation=[0, turn])
    return name

def grain(a=24):
    """Paper or ink tooth over the whole picture, the same on every frame."""
    op('add_filter', filterType='noise', params=dict(intensity=a, refresh=0))

def face(name, x, y, s, mood='happy', color='#2b2233', blush='#ff8a8a', blink=None):
    """Eyes, mouth and cheeks, s wide. blink: times at which the eyes close. Swap moods by fading one face out and another in."""
    N = []; e = .3 * s; add = lambda k: (N.append(k), k)[1]
    arc = lambda n, cx, cy, w, h, sw: add(path(n, [(cx - w / 2 + w * i / 16, cy + h * (1 - (i / 8 - 1) ** 2)) for i in range(17)], None, color, sw, False, strokeCap='round'))
    for k, q in (('l', -1), ('r', 1)):
        ex = x + q * e
        if mood in ('happy', 'sad', 'wow', 'shy'):
            r = s * (.12 if mood == 'wow' else .1); look = -.03 * s if mood == 'shy' else 0
            add(create('ellipse', f'{name}-eye-{k}', ex, y, width=1.7 * r, height=2.1 * r, color=color))
            add(circ(f'{name}-glint-{k}', ex + .3 * r + look, y - .4 * r, .33 * r, '#ffffff'))
            for t in blink or []: kf(f'{name}-eye-{k}', [t, t + .07, t + .13, t + .2], scaleY=[1, .08, .08, 1]); kf(f'{name}-glint-{k}', [t, t + .05, t + .15, t + .2], opacity=[1, 0, 0, 1])
        else: arc(f'{name}-eye-{k}', ex, y, .2 * s, -.09 * s if mood == 'joy' else .07 * s, .045 * s)
        if mood == 'sad': add(path(f'{name}-brow-{k}', [(ex - q * .09 * s, y - .24 * s), (ex + q * .1 * s, y - .16 * s)], None, color, .035 * s, False, strokeCap='round'))
        if mood in ('happy', 'joy', 'shy'): add(create('ellipse', f'{name}-cheek-{k}', x + q * .43 * s, y + .19 * s, width=.2 * s, height=.12 * s, color=blush, opacity=.6 if mood != 'shy' else .85))
    my = y + .22 * s
    if mood == 'wow': add(create('ellipse', f'{name}-mouth', x, my + .05 * s, width=.13 * s, height=.18 * s, color=color))
    elif mood == 'joy': add(path(f'{name}-mouth', [(x - .15 * s, my)] + [(x + .15 * s * math.cos(a), my + .19 * s * math.sin(a)) for a in [math.pi * i / 16 for i in range(17)]], color))
    else: arc(f'{name}-mouth', x, my + (.07 * s if mood == 'sad' else 0), (.14 if mood in ('shy', 'sleepy') else .24) * s, (-.07 if mood == 'sad' else .08) * s, .045 * s)
    return group(name, N)

def save(file='scene.batch.json'):
    with open(file, 'w') as f: json.dump(ops, f, separators=(',', ':'))
    print(len(ops), 'ops ->', file)
