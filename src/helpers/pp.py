"""Scene helpers: build a list of batch operations and save it. Standard library only; reads nothing."""
import json, math, random

ops = []
_size = [0, 0]

def _r(v):
    if isinstance(v, float): return round(v, 3)
    if isinstance(v, (list, tuple)): return [_r(x) for x in v]
    if isinstance(v, dict): return {k: _r(x) for k, x in v.items()}
    return v

def op(type, **k):
    ops.append(_r(dict(type=type, **k)))

def canvas(w, h, bg):
    _size[:] = [w, h]; op('set_canvas_size', width=w, height=h); op('set_background', backgroundColor=bg)

def create(kind, name, x, y, **p):
    if not all(isinstance(v, (int, float)) for v in (x, y)): raise TypeError(f'{kind} "{name}": x and y must be numbers, got {x!r}, {y!r}')
    op('create', itemType=kind, position=[x, y], properties=dict(p, name=name)); return name

def rect(name, x, y, w, h, color, **p):
    return create('rectangle', name, x, y, width=w, height=h, color=color, **p)

def circ(name, x, y, r, color, **p):
    return create('circle', name, x, y, radius=r, color=color, **p)

def text(name, x, y, s, size, color, **p):
    if isinstance(x, str) and not isinstance(s, str): x, y, s = y, s, x  # text(name, s, x, y, ...) is the other common order
    return create('text', name, x, y, content=s, fontSize=size, color=color, **p)

def _pts(pts): return [[round(a, 1), round(b, 1)] for a, b in pts]

def _round(F, closed):
    """Point lists of one shape over time, with points added where its edges bend a little: a curve stays a curve, a corner a corner."""
    n = len(F[0])
    if n < 4 or any(len(f) != n for f in F): return F
    corner = [not closed and i in (0, n - 1) for i in range(n)]; dev = [0] * n
    for f in F:
        t = []
        for i in range(n):
            (a, b), (c, d), (e, g) = f[i - 1], f[i], f[(i + 1) % n]
            u, v = (c - a, d - b), (e - c, g - d)
            t.append(abs(math.atan2(u[0] * v[1] - u[1] * v[0], u[0] * v[0] + u[1] * v[1])) if min(math.hypot(*u), math.hypot(*v)) > .5 else 0)
            if t[-1] > .7: corner[i] = True
        for i in range(n if closed else n - 1): dev[i] = max(dev[i], math.dist(f[i], f[(i + 1) % n]) * max(0 if corner[i] else t[i], 0 if corner[(i + 1) % n] else t[(i + 1) % n]) / 8)
    k = [min(8, math.ceil(math.sqrt(d / .3))) if d > .3 else 1 for d in dev]
    if max(k) == 1: return F
    out = []
    for f in F:
        o = []
        for i in range(n):
            b, c = f[i], f[(i + 1) % n]; o.append(b)
            if k[i] == 1: continue
            # A tangent never outruns its own edge, so a long edge beside a short one does not bulge.
            def tan(j, L):
                if corner[j]: return None
                x, y = f[(j + 1) % n][0] - f[j - 1][0], f[(j + 1) % n][1] - f[j - 1][1]; q = math.hypot(x, y) or 1; return (x / q * L, y / q * L)
            L = math.dist(b, c); m0, m1 = tan(i, L), tan((i + 1) % n, L); e = (c[0] - b[0], c[1] - b[1])
            m0, m1 = m0 or (tuple(1.5 * e[z] - .5 * m1[z] for z in (0, 1)) if m1 else e), m1 or (tuple(1.5 * e[z] - .5 * m0[z] for z in (0, 1)) if m0 else e)
            for j in range(1, k[i]):
                u = j / k[i]; w = u * u * (3 - 2 * u); o.append(tuple(b[z] + e[z] * w + m0[z] * u * (1 - u) ** 2 - m1[z] * u * u * (1 - u) for z in (0, 1)))
        out.append(o)
    return out

def path(name, pts, fill=None, stroke=None, sw=0, closed=True, smooth=None, **p):
    if smooth is None: pts = _round([list(pts)], closed)[0]
    smooth = bool(smooth)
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
    F = [list(fn(t)) for t in T]
    if p.get('smooth') is None: F = _round(F, p.get('closed', True)); p['smooth'] = False
    F = [_pts(f) for f in F]; path(name, F[0], fill, **p); kf(name, T, segments=F); return name

def group(name, items, pivot=None, **p):
    op('group', itemIds=list(items), groupName=name, **({'pivot': pivot} if pivot else {}), **({'properties': p} if p else {})); return name

def _split(p):
    """A part's options: what is seen through or blended goes on the whole part, the rest (stroke, shadow) on its main shape."""
    g = {k: p[k] for k in ('opacity', 'blendMode') if k in p}; return g, {k: v for k, v in p.items() if k not in g}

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

def cloud(name, x, y, w, color='#ffffff', pivot=None, **p):
    g, p = _split(p)
    b = y + .22 * w; C = [(x + a * w, b - h * w, r * w) for a, h, r in ((-.37, .13, .13), (-.2, .2, .17), (.02, .25, .23), (.23, .18, .16), (.38, .12, .12))]
    top = lambda q: min(cy - math.sqrt(max(0, r * r - (q - cx) ** 2)) for cx, cy, r in C if abs(q - cx) <= r + .001)  # .001: the two ends round either way
    arc = lambda c, s, e: [(c[0] + c[2] * math.cos(s + (e - s) * i / 10), c[1] + c[2] * math.sin(s + (e - s) * i / 10)) for i in range(11)]
    l, r = C[0][0] - C[0][2], C[-1][0] + C[-1][2]
    path(name + '-body', [(l + (r - l) * i / 90, top(min(r, l + (r - l) * i / 90))) for i in range(91)] + arc(C[-1], 0, math.pi / 2) + arc(C[0], math.pi / 2, math.pi),
         f'linear(180deg,{color},{_mix(color, "#6b7fa8", .3)})', **p)
    return group(name, [name + '-body'], pivot, **g)

def drop(name, x, y, h, color='#4aa8e0', pivot=None, **p):
    P = []; g, p = _split(p)
    for i in range(40):
        t = 2 * math.pi * i / 40; P.append((x + .62 * h * math.sin(t) * math.sin(t / 2) ** 1.6 * .78, y - h / 2 * math.cos(t)))
    path(name + '-body', P, f'linear(180deg,{_mix(color, "#ffffff", .45)},{color} 60%,{_mix(color, "#0a2a55", .25)})', **p)
    path(name + '-shine', ell(x - .13 * h, y + .2 * h, .05 * h, .12 * h, 20, 18), '#ffffff', opacity=.75)
    return group(name, [name + '-body', name + '-shine'], pivot, **g)

def shadow(name, x, y, w, h=None, color='20,24,40', a=.35, **p):
    return create('ellipse', name, x, y, width=w, height=h or w * .2, color=f'radial(ellipse closest-side at 50% 50%, rgba({color},{a}), rgba({color},{a * .55}) 45%, rgba({color},0))', **p)

def rays(name, x, y, r, color, n=16, turn=0, **p):
    """A sunburst: n wedges from one centre, as a single shape. turn: degrees it turns over 10 seconds."""
    a = math.pi / n; pt = lambda t: f'{x + r * math.cos(t):.1f} {y + r * math.sin(t):.1f}'
    create('path', name, x, y, pathData=''.join(f'M{x} {y}L{pt(2 * a * i)}L{pt(2 * a * i + a)}Z' for i in range(n)), fillColor=color, **p)
    if turn: kf(name, [0, 10], rotation=[0, turn])
    return name

def grain(a=24):
    """Paper or ink tooth over the whole picture, the same on every frame."""
    op('add_filter', filterType='noise', params=dict(intensity=a, refresh=0))

def face(name, x, y, s, mood='happy', color='#2b2233', blush='#ff8a8a', blink=None, **p):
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
    return group(name, N, **p)

def _ik(a, b, l0, l1, side):
    x, y = b[0] - a[0], b[1] - a[1]; d = math.hypot(x, y) or 1; q = max(abs(l0 - l1) + .5, min(l0 + l1 - .5, d)); x, y = x / d, y / d
    m = (l0 * l0 - l1 * l1 + q * q) / (2 * q); h = side * math.sqrt(max(0, l0 * l0 - m * m))
    return (a[0] + x * m - y * h, a[1] + y * m + x * h), (a[0] + x * q, a[1] + y * q)

def figure(name, keys, T, h=420, face=1, w=1, skin='#e8b48c', top='#c4553a', legs='#2f4858', hair='#4a2c20', shoe='#2b2233', held=None, worn=None, **p):
    """A person seen from the side, h tall, posed by where the hip, hands and feet are; knees and elbows are solved.
    keys: [(time, {hip, lean, tilt, hand, hand2, foot, foot2, heel}, 'in' to speed up into it)] or fn(t) -> that dict. What a key leaves out stays as it was;
    a hand never placed hangs, a foot never placed trails the body. 2 = the far side. Returns P(t): the solved joints, at_head(u,v), at_body(u,v)."""
    A, L, B, R = .19 * h, .235 * h, .3 * h, .075 * h; seen = {}; late = [0, None, 0]
    if not callable(keys):
        full = []; last = {}
        for t, d, *e in keys: last = dict(last, **d); full.append((t, last, e))
        def pose(t):
            if t <= full[0][0]: return full[0][1]
            for (a, d0, _), (b, d1, e) in zip(full, full[1:]):
                if t <= b:
                    u = ((t - a) / ((b - a) or 1)) ** 2.2 if e and e[0] == 'in' else ease(a, b, t)
                    return {k: lerp(d0[k], v, u) if k in d0 else v for k, v in d1.items()}
            return full[-1][1]
    else: pose = keys
    def P(t):
        if t in seen: return seen[t]
        d = pose(t); a = math.radians(d.get('lean', 0)) * face; hip = d['hip']; up = (math.sin(a), -math.cos(a)); fw = (face * math.cos(a), face * math.sin(a))
        at = lambda o, u, v, up=up, fw=fw: (o[0] + up[0] * u + fw[0] * v, o[1] + up[1] * u + fw[1] * v)
        g = a + math.radians(d.get('tilt', 0)) * face; hu, hf = (math.sin(g), -math.cos(g)), (face * math.cos(g), face * math.sin(g))
        neck = at(hip, B, 0); head = (neck[0] + hu[0] * 1.35 * R, neck[1] + hu[1] * 1.35 * R); q = dict(d, hip=hip, neck=neck, head=head, r=R)
        for k, o in (('', .025 * h), ('2', -.025 * h)):
            q['set' + k] = bool(d.get('foot' + k)); s = at(hip, B * .9, o * .6); j = at(hip, 0, o); to = d.get('hand' + k) or at(s, -1.9 * A, .15 * A); ft = d.get('foot' + k) or at(j, -1.97 * L, .05 * L)
            q['shoulder' + k] = s; q['elbow' + k], q['hand' + k] = _ik(s, to, A, A, face); q['hipjoint' + k] = j; q['knee' + k], q['foot' + k] = _ik(j, ft, L, L, -face)
            for n, m in (('hand', to), ('foot', ft)):
                miss = math.dist(q[n + k], m)
                if miss > late[0]: late[:] = [miss, n + k, t]
        q['at_head'] = lambda u, v: at(head, u, v, hu, hf); q['at_body'] = lambda u, v: at(hip, u, v)
        # An arm across the face goes behind the head, unless its hand is at the face (a wipe, a phone, a bite).
        e = q['at_head'](0, .35 * R); near = lambda m, n: math.dist(e, lerp(m, n, min(1, max(0, ((e[0] - m[0]) * (n[0] - m[0]) + (e[1] - m[1]) * (n[1] - m[1])) / (math.dist(m, n) ** 2 or 1)))))
        z = (q['hand'][0] - head[0], q['hand'][1] - head[1]); at_face = abs(z[0] * hu[0] + z[1] * hu[1]) < 1.15 * R and .8 * R < z[0] * hf[0] + z[1] * hf[1] < 2 * R
        q['behind'] = min(near(q['shoulder'], q['elbow']), near(q['elbow'], q['hand'])) < .95 * R + .03 * h * w and not at_face
        seen[t] = q; return q
    M = lambda n, f, c: morph(f'{name}-{n}', lambda t: f(P(t)), T, c, smooth=False, **p)
    dark = lambda c, u=.28: _mix(c, '#1a1426', u)
    def arm(n, k, c, show):
        g = lambda f: lambda q: f(q) if show(q) else [q['shoulder' + k]] * len(f(q))
        M(n + '-upper', g(lambda q: limb(q['shoulder' + k], q['elbow' + k], .078 * h * w, .062 * h * w)), c)
        M(n + '-lower', g(lambda q: limb(q['elbow' + k], q['hand' + k], .06 * h * w, .044 * h * w)), c)
    def leg(k, c, s):
        M('thigh' + k, lambda q: limb(q['hipjoint' + k], q['knee' + k], .105 * h * w, .078 * h * w), c); M('shin' + k, lambda q: limb(q['knee' + k], q['foot' + k], .076 * h * w, .055 * h * w), c)
        def shoe_(q):
            (x, y), (kx, ky) = q['foot' + k], q['knee' + k]; a = math.atan2(y - ky, x - kx) - math.pi / 2; a = math.radians(q.get('heel', 0)) * face if q['set' + k] else a; c_, s_ = math.cos(a), math.sin(a)
            return [(x + u * face * c_ - v * s_, y + u * face * s_ + v * c_) for u, v in ((z[0] * h, z[1] * h) for z in SHOE)]
        M('shoe' + k, shoe_, s)
    SHOE = spline([(-.035, -.03), (.03, -.03), (.055, .0), (.1, .012), (.105, .035), (-.035, .035)], 6)
    hand = lambda n, k, c: M(n, lambda q: ell(*q['hand' + k], .034 * h * w, .034 * h * w, 16), c)
    arm('arm2', '2', dark(top), lambda q: True); hand('hand2', '2', dark(skin, .15)); leg('2', dark(legs), dark(shoe, .2)); leg('', legs, shoe)
    M('body', lambda q: spline([q['at_body'](u * B, v * h * w) for u, v in ((-.12, -.05), (-.1, .055), (.35, .066), (.8, .07), (1.02, .03), (1.03, -.03), (.85, -.075), (.4, -.062))], 7), top)
    M('neck', lambda q: limb(q['neck'], q['head'], .05 * h, .05 * h), dark(skin, .12)); arm('arm-behind', '', top, lambda q: q['behind'])
    H = lambda n, pts, c, m=5: M(n, lambda q: spline([q['at_head'](v * R, u * R) for u, v in pts], m), c)
    M('head', lambda q: ell(*q['head'], R, 1.06 * R, 32), skin); H('nose', [(.85, .1), (1.2, -.12), (1.12, -.28), (.85, -.25)], _mix(skin, '#c0603a', .25))
    H('hair', [(.75, .62), (.3, 1.12), (-.5, 1.08), (-1.08, .45), (-1.02, -.35), (-.6, -.5), (-.45, .2), (.1, .5)], hair)
    M('eye', lambda q: ell(*q['at_head'](.12 * R, .5 * R), .1 * R, .15 * R, 12), '#241a1e'); H('mouth', [(.35, -.45), (.62, -.5), (.85, -.4), (.62, -.6)], dark(skin, .55), 4)
    if worn: worn(P)
    if held: held(P)
    arm('arm', '', top, lambda q: not q['behind']); hand('hand', '', skin)
    if late[0] > .06 * h: print(f'figure "{name}": {late[1]} is {late[0]:.0f} px out of reach at {late[2]:.2f} s (arm {2 * A:.0f}, leg {2 * L:.0f}); move the hip nearer')
    return P

def _off_frame():
    """Texts that come to rest partly past the frame. Widths are guessed low, so what is named here is really cut."""
    W, H = _size; inside = {i for o in ops if o['type'] == 'group' for i in o['itemIds']}
    for o in ops:
        if o.get('itemType') != 'text' or o['properties']['name'] in inside or not W: continue
        q = o['properties']; end = dict(x=o['position'][0], y=o['position'][1], opacity=q.get('opacity', 1), scale=1)
        if any(k in q for k in ('anchor', 'justification', 'textAlign', 'maxWidth', 'rotation')): continue
        for m in ops:
            if m['type'] != 'keyframe_animate' or m.get('itemId') != q['name']: continue
            for k, v in m['keys'].items() if 'keys' in m else [i for f in m['keyframes'] for i in f['properties'].items()]: end[k] = v[-1] if isinstance(v, list) else v
        z = q['fontSize'] * end['scale']; L = str(q['content']).split('\n'); hw = .21 * z * max(map(len, L)); hh = .34 * z + .5 * z * (len(L) - 1); x, y = end['x'], end['y']
        if not (0 < x < W and 0 < y < H) or not end['opacity']: continue
        cut = [n for n, c in (('left', x - hw), ('right', W - x - hw), ('top', y - hh), ('bottom', H - y - hh)) if c < 0]
        if cut: print(f'text "{q["name"]}" ends cut off at the {" and ".join(cut)} of the frame: move it or make it smaller')

def save(file='scene.batch.json'):
    _off_frame()
    with open(file, 'w') as f: json.dump(ops, f, separators=(',', ':'))
    print(len(ops), 'ops ->', file)
