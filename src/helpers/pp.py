"""Scene helpers: build a list of batch operations and save it. Standard library only; reads nothing."""
import json, math, random

ops = []
_size = [0, 0]

def _r(v):
    if isinstance(v, float): return round(v, 3)
    if isinstance(v, (list, tuple)): return [_r(x) for x in v]
    if isinstance(v, dict): return {k: _r(x) for k, x in v.items()}
    return v

_home = {}
_parts = {}  # a title, label or tree by its own name: the things it is made of

class _Name(str):
    """The name of one drawn thing. Added to a list with +=, it goes in whole, not letter by letter."""
    def __iter__(self): yield str(self)

def op(type, **k):
    q = k.get('position'); n = k.get('name') or k.get('properties', {}).get('name')
    if n and q: _home[n] = tuple(q) if isinstance(q, (list, tuple)) else (q['x'], q['y'])
    ops.append(_r(dict(type=type, **k)))

def canvas(w, h, bg, duration=None):
    if duration: _dur[0] = duration
    _size[:] = [w, h]; op('set_canvas_size', width=w, height=h); op('set_background', backgroundColor=bg)

def create(kind, name, x, y, **p):
    if not all(isinstance(v, (int, float)) for v in (x, y)): raise TypeError(f'{kind} "{name}": x and y must be numbers, got {x!r}, {y!r}')
    op('create', itemType=kind, position=[x, y], properties=dict(p, name=name)); return _Name(name)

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
    X, Y = [q[0] for q in pts], [q[1] for q in pts]; _home[name] = ((min(X) + max(X)) / 2, (min(Y) + max(Y)) / 2)
    smooth = bool(smooth)
    op('create', itemType='path', properties=dict(dict(segments=_pts(pts), closed=closed, smooth=smooth,
       fillColor=fill or 'transparent', strokeColor=stroke or 'transparent', strokeWidth=sw, name=name), **p)); return _Name(name)

def kf(name, time, easing='linear', **props):
    if name in _parts and name not in _home:
        L = [n for n in _parts[name] if n in _home]; mid = [(min(_home[n][k] for n in L) + max(_home[n][k] for n in L)) / 2 for k in (0, 1)]
        for n in L: kf(n, time, easing, **{k: [v if v is None or k not in 'xy' else v - mid['xy'.index(k)] + _home[n]['xy'.index(k)] for v in V] for k, V in props.items()})
        return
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
    F = [_pts(f) for f in F]; path(name, F[0], fill, **p); kf(name, T, segments=F); return _Name(name)

def group(name, items, pivot=None, **p):
    items = list(dict.fromkeys(_names(items))); many = tuple(o['name'] for o in ops if o['type'] != 'create' and o.get('name')); made = {i for i in items if i in _home or (many and i.startswith(many))}; lost = [i for i in items if i not in made]
    if lost: print(f'group "{name}": nothing is named {", ".join(lost[:4])}, so it is not in the group'); items = [i for i in items if i in made]
    if not pivot:
        H = [_home[i] for i in items if i in _home]
        if H: pivot = tuple((min(q[k] for q in H) + max(q[k] for q in H)) / 2 for k in (0, 1))
    if pivot: _home[name] = tuple(pivot)
    op('group', itemIds=list(items), groupName=name, **({'pivot': pivot} if pivot else {}), **({'properties': p} if p else {})); return _Name(name)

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
    return _Name(name)

def grain(a=12):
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

def figure(name, keys, T=None, h=420, face=1, w=1, skin='#e8b48c', top='#c4553a', legs='#2f4858', hair='#4a2c20', shoe='#2b2233', held=None, worn=None, **p):
    """A person seen from the side, h tall, posed by where the hip, hands and feet are; knees and elbows are solved.
    keys: [(time, {hip, lean, tilt, hand, hand2, foot, foot2, heel}, 'in' to speed up into it)] or fn(t) -> that dict. What a key leaves out stays as it was;
    a hand never placed hangs, a foot never placed trails the body. 2 = the far side. Returns P(t): the solved joints, at_head(u,v), at_body(u,v)."""
    A, L, B, R = .19 * h, .235 * h, .3 * h, .075 * h; seen = {}; late = [0, None, 0]; T = T or frames(_dur[0], .05)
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
        d = pose(t); a = math.radians(d.get('lean', 0)) * face; hip = d['hip']; up_ = (math.sin(a), -math.cos(a))
        for _ in range(24):  # a hand or foot too far off draws the body nearer
            for k, z, far in (('hand', B * .9, 1.97 * A), ('hand2', B * .9, 1.97 * A), ('foot', 0, 1.97 * L), ('foot2', 0, 1.97 * L)):
                g = d.get(k)
                if g:
                    x, y = g[0] - hip[0] - up_[0] * z, g[1] - hip[1] - up_[1] * z; q = math.hypot(x, y); e = max(0, q - far) * .6 / (q or 1); hip = (hip[0] + x * e, hip[1] + y * e)
        d = dict(d, hip=hip); up = (math.sin(a), -math.cos(a)); fw = (face * math.cos(a), face * math.sin(a))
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
    if late[0] > .22 * h: print(f'figure "{name}": {late[1]} is {late[0]:.0f} px out of reach at {late[2]:.2f} s and stops short: its hands and feet are too far apart there (arm {2 * A:.0f}, leg {2 * L:.0f})')
    return P

# Letter widths, in hundredths of the size, for the characters 32 to 126: two hex digits each. The weight is the one measured.
_FONTS = {
    'Archivo Black': (400, '212132424364591c272738422121211c4343434343434343434321214242423d4a4e4e4e4e48435353274353435e535348534e4848534e644e4e48271c2742322143434343432743432121432164434343432c3d2c433d5e433d38271c2742'),
    'Bungee': (400, '172a414b41674d242b2b4849262a2623493c40404741453f47452626474947425749493f4b413e474c3d454b46554b4a444a4a41424b49534a47422b232b47493249493f4b413e474c3d454b46554b4a444a4a41424b49534a47422e232e49'),
    'Anton': (400, '17172b372e6a34151d1d2d24181f1729312131313131313131311819201f20315631302f3129283032172f2f284b32312f31302e282f2f47302d292029202f252030323132311c3233181a31194c32323232232f1f322e462e2e2722162231'),
    'Bebas Neue': (400, '10152229283b2a131c1c2a28131b13272828282828282828282813132828282446282826292422272a131b2922362b2827282825242826382927241c271c281e32282826292422272a131b2922362b2827282825242826382927241c321c28'),
    'Oswald': (700, '1a1a24353165391122212a2d1820182a372733333433362c34361c1d282c28305f373b383b2d2b3a3d1e23392c46383b393b3c332d3b354634312b212a2030251f2e332f322f2032331b1b331b4b33303332262a23322a3c2c2d27251a2630'),
    'Poppins': (800, '132a2d5c425a51182f2f373b1f3a1e2b4227393d45424034413d1e25344234366e4c434c4a37384c4a1f3a49315e4d4f404f423e3c474b6c4a463d345434494d1f44443d443e2544451f1f411f6b454044442d392a4541593f4233311c3143'),
    'Fredoka': (700, '181928462c4e461324242f31162816313926393937313434363416163a2d3a3054473d3f423c3d484118353c395143483c4e3c364044495f45403c203120314d2d38373237362a37381917331f4f393836362b2e2b393a4a363a3723142338'),
    'Luckiest Guy': (400, '141c303d2c483f172726362e162616323f27333536353933393819192e272e37423f3b333a30313f3f1e333d2d4f46403c453d35363e3d5b3b3d31253325311e1c3f3b333a3a313f3f1d333c2d5a41403c453d35363d3d5b3b3d32291d283a'),
    'Lilita One': (400, '131d2e533550431e2b2a383c1f351739402935353c343a3239391c1c303a2d3a57423b383e312f3e402b2e3e2c5b414639473b35323f425f443e38273b2745402334342a39312634321b1b351b4f37333833282d2536344b38362d243f242e'),
    'Playfair Display': (700, '171d253e39495a15202030391b301b2541263431352e382e38371d1e3c403c33584343474e3f3b4a502624473d5d484f404f453a43454361453e3c202520353b1e343b323c3223373d201e3b1f5b3d393c3b2f2e233d334f36342f21192143'),
    'Cormorant Garamond': (700, '171a1e352a39480f1f1f2d2816201523302128272e292f2b312f1517292f292249483c44473734494c22224237564a4d374d46344046425b413e3d1b231b2728152a342b332a1f2d331a1a311b4e35313332262222332c452c2b291d111c2c'),
    'DM Serif Display': (400, '16212b383557481625252b361e211e22322335353635353132351e1e3636363358413c3c41383642451e2b41364f414339433f343f413f5c3d3b38222222363528343a31393322353a1c1c3a1d573a373a392c2c2439354e39362f221b2236'),
    'Space Grotesk': (700, '191e33403d4c3b1d2827363e1d2b1e27412d3b3d403c3e373c3e1e1e3e3e3e3a653f424043373542421a3d3f365843443c443f3d3b433e5a403e3a2427243e3e1e3a403b403a2c403e1b1b381b553e3d404028342e3e374e3b3e342f1a2f3e'),
    'Inter': (800, '16243b424267442326263a45232f2328452c4042453f423b424223244545453a684d424a483d3b4b4b1d3b4a395e4d4d414e424244494d6a4c4b442628263130263b403c403c2940401c1c3b1c5d403e40402a3926403e563b3e3a31273145'),
    'Caveat': (700, '181518382d3c380c2121242d142114212d2d2d2d2d2b2f2d2d2c14142d2d2d25403334303b352f31392920332b493e332f3136322e3031483432342121212d2d232d2c2428211e242f14152512392e2426262423212521342222202121212d'),
    'Shrikhand': (400, '14242b3a4284521a2f3429421d391e2d472d47484f444841484a2323454645446b464c454d433f4c53283b4f4168494944494c454c4f4972514f493437343e570041443642382a40472522462569484245443a3b2b453c5d3c3e42322c3235'),
}

def text_width(s, size, font='Archivo Black', track=0):
    w = _FONTS.get(font, _FONTS['Poppins'])[1]
    return sum((int(w[2 * (ord(c) - 32):2 * (ord(c) - 32) + 2], 16) if 32 <= ord(c) < 127 else 60) * size / 100 + track for c in s) - (track if s else 0)

# ---- motion that adds up: each call gives a thing one more move, and save() writes all of them as one track
_mv = {}

def _names(n):
    if isinstance(n, str) and n in _parts and n not in _home: return _parts[n]
    return [n] if isinstance(n, str) else [k for m in n for k in _names(m)]

def _move(names, f, each=0, t=0):
    """f(time since this one's start) -> dict of dx, dy, s, sx, sy, r, o; the starts are `each` apart."""
    for i, n in enumerate(_names(names)): _mv.setdefault(n, []).append((t + i * each, f))

def _early(t):
    """What comes in just as a shot starts sets off while the shot slides in, so its ground is never seen empty."""
    return t - .25 if _acts and -.05 <= t - _acts[-1][0] < .35 else t

def _back(u, k=1.9):
    u = min(1, max(0, u)) - 1; return 1 + (k + 1) * u ** 3 + k * u * u

def _out(u): return 1 - (1 - min(1, max(0, u))) ** 3

def enter(names, t=0, how='pop', d=.5, each=.05, by=None):
    """how: pop rise drop slam left right fade spin grow. A list comes in one after another."""
    H = _size[1] or 720; W = _size[0] or 1280; k = {'rise': .12 * H, 'drop': -.35 * H, 'left': -.6 * W, 'right': .6 * W}.get(how, 0) if by is None else by
    def f(q):
        u = q / d; o = 0 if q < 0 else min(1, u * 3)
        if how == 'fade': return dict(o=0 if q < 0 else min(1, u))
        if how == 'slam': return dict(o=o, s=1 + 1.1 * (1 - _out(u * 1.4)) if q >= 0 else 1)
        if how in ('pop', 'spin'): return dict(o=o, s=max(.01, _back(u)), r=0 if how == 'pop' else -120 * (1 - _out(u)))
        if how == 'grow': return dict(o=o, sy=max(.01, _back(u, 1.2)))
        return dict(o=o, **{'dy' if how in ('rise', 'drop') else 'dx': k * (1 - (_back(u, 1.4) if how != 'rise' else _out(u)))})
    _move(names, f, each, _early(t))

def leave(names, t, how='fade', d=.3, each=0):
    """how: fade up down left right shrink."""
    W, H = _size[0] or 1280, _size[1] or 720; dx, dy = dict(left=(-1.1 * W, 0), right=(1.1 * W, 0), up=(0, -1.1 * H), down=(0, 1.1 * H)).get(how, (0, 0))
    def f(q):
        u = min(1, max(0, q / d)); v = u * u
        return dict(dx=dx * v, dy=dy * v, o=1 - (u if how == 'fade' else float(u >= 1)), s=max(.01, 1 - v) if how == 'shrink' else 1)
    _move(names, f, each, t)

def drift(names, dx=0, dy=0, t=0, d=None, s=1, r=0, how='linear'):
    """A steady move by dx, dy (a scrolling layer, a push-in), to the end unless d is given. how: linear, smooth, out."""
    def f(q):
        u = min(1, max(0, q / (d or max(.01, _dur[0] - t)))); u = u if how == 'linear' else _out(u) if how == 'out' else u * u * (3 - 2 * u)
        return dict(dx=dx * u, dy=dy * u, s=1 + (s - 1) * u, r=r * u)
    _move(names, f, 0, t)

def sway(names, deg=0, dx=0, dy=0, s=0, every=1.6, apart=.35, t=0):
    """A swing that never stops: degrees, pixels or size, each thing of a list a little behind the one before."""
    for i, n in enumerate(_names(names)):
        _move(n, lambda q, i=i: (lambda v, w: dict(r=deg * v, dx=dx * v, dy=dy * w, s=1 + s * v))(math.sin(2 * math.pi * q / every - i * apart * 2), math.sin(2 * math.pi * q / every - i * apart * 2)) if q >= 0 else {}, 0, t)

_dur = [5]
_acts = []

def act(t, bg, how='up', d=.4):
    """A new shot: by time t the whole picture is covered by bg, and what is made after this line is on it and comes in with it.
    how: up, down, wipe, iris, fade, cut."""
    W, H = _size; k = f'act-{len(_acts) + 1}'; big = math.hypot(W, H)
    if how == 'iris': circ(k, W / 2, H / 2, big / 2 + 4, bg); _move(k, lambda q: dict(s=max(.001, _out(q / d)), o=float(q >= 0)), 0, t - d)
    else:
        rect(k, W / 2, H / 2, W + 8, H + 8, bg); a, b = dict(wipe=(-1, 0), up=(0, 1), down=(0, -1)).get(how, (0, 0))
        if how == 'fade': _move(k, lambda q: dict(o=min(1, max(0, q / d))), 0, t - d)
        elif how == 'cut': _move(k, lambda q: dict(o=float(q >= -1e-6)), 0, t)
        else: _move(k, lambda q: dict(dx=a * (W + 10) * (1 - ease(0, d, q)), dy=b * (H + 10) * (1 - ease(0, d, q))), 0, t - d)
    a, b = dict(wipe=(-1, 0), up=(0, 1), down=(0, -1)).get(how, (0, 0)); _acts.append((t, len(ops), a * (W + 10), b * (H + 10), d if a or b else 0, .8 * d if how == 'iris' else d if how == 'fade' else 0))

def _hide_later_acts():
    """What belongs to a later act is not there before it, whatever its own keys say."""
    inside = {i for o in ops if o['type'] == 'group' for i in o['itemIds']}
    for i, o in enumerate(list(ops)):
        n = o.get('groupName') if o['type'] == 'group' else o.get('name') or o.get('properties', {}).get('name'); T = [q for q in _acts if i >= q[1]]
        if o['type'] not in ('create', 'group', 'import_image') or not T or not n or n in inside or n.startswith('act-'): continue
        t, _, ax, ay, slide, early = T[-1]; own = [m for m in ops if m['type'] == 'keyframe_animate' and m.get('itemId') == n and ('opacity' in m.get('keys', {}) or any('opacity' in f['properties'] for f in m.get('keyframes', [])))]
        placed = any(k in q for m in ops if m['type'] == 'keyframe_animate' and m.get('itemId') == n for q in [m.get('keys', {})] + [f['properties'] for f in m.get('keyframes', [])] for k in 'xy')
        if slide and not placed and n in _home: _move(n, lambda q, ax=ax, ay=ay, z=slide: dict(dx=ax * (1 - ease(-z, 0, q)), dy=ay * (1 - ease(-z, 0, q))), 0, t); t -= slide; early = 0
        else: t -= early
        if not own or n in _mv: _move(n, lambda q, z=.45 * early: dict(o=float(q >= -1e-6) if not z else min(1, max(0, q / z))), 0, t)
        for m in own:
            F = m.pop('keyframes', None)
            if F is None: K = m['keys']; F = [dict(time=a, properties={k: K[k][j] for k in K if k not in ('time', 'easing') and K[k][j] is not None}) for j, a in enumerate(K['time'])]; m.pop('keys')
            V = [(f['time'], f['properties']['opacity']) for f in F if 'opacity' in f['properties']]
            at = next((v for (a, v), (b, w) in [(V[-1], V[-1])] if t >= a), None)
            for (a, v), (b, w) in zip(V, V[1:]):
                if at is None and a <= t <= b: at = lerp(v, w, (t - a) / ((b - a) or 1))
            if at is None: at = V[0][1]
            for f in F:
                if f['time'] < t - 1e-6 and 'opacity' in f['properties']: f['properties']['opacity'] = 0
            G = {round(f['time'], 4): f for f in F if f['properties']}
            for a, v in ((0, 0), (round(t - .002, 4), 0), (round(t, 4), at)): G.setdefault(a, dict(time=a, properties={}))['properties']['opacity'] = v
            m['keyframes'] = [G[a] for a in sorted(G)]

def _write_moves():
    W = {o['properties']['name']: o for o in ops if o['type'] == 'create' and 'name' in o.get('properties', {})}
    G = {o['groupName'] for o in ops if o['type'] == 'group'}; I = {o.get('name') for o in ops if o['type'] == 'import_image'}; n = math.ceil(_dur[0] * 30)
    for name, L in _mv.items():
        if name not in W and name not in G and name not in I: print(f'nothing is named "{name}": its moves were left out'); continue
        if name not in _home: print(f'"{name}": where it stands is not known, so its moves were left out; create it with x, y'); continue
        base = W.get(name, {}).get('properties', {}); x, y = _home[name]; R0, O0 = base.get('rotation', 0), base.get('opacity', 1); k0 = _scale0.get(name, 1); F = []
        for i in range(n + 1):
            v = dict(x=x, y=y, scaleX=k0, scaleY=k0, rotation=R0, opacity=O0)
            for t0, f in L:
                m = f(i / 30 - t0); v['x'] += m.get('dx', 0); v['y'] += m.get('dy', 0); v['rotation'] += m.get('r', 0); v['opacity'] *= m.get('o', 1)
                v['scaleX'] *= m.get('s', 1) * m.get('sx', 1); v['scaleY'] *= m.get('s', 1) * m.get('sy', 1)
            F.append(v)
        P = [p for p in F[0] if max(f[p] for f in F) - min(f[p] for f in F) > 1e-4]
        tol = dict(x=.35, y=.35, rotation=.12, opacity=.012, scaleX=.003, scaleY=.003); keep = {0, n}; stack = [(0, n)]
        while stack:
            a, b = stack.pop(); worst = (1, None)
            for i in range(a + 1, b):
                u = (i - a) / (b - a)
                for p in P:
                    e = abs(F[i][p] - F[a][p] - (F[b][p] - F[a][p]) * u) / tol[p]
                    if e > worst[0]: worst = (e, i)
            if worst[1]: keep.add(worst[1]); stack += [(a, worst[1]), (worst[1], b)]
        K = sorted(keep)
        if not P: continue
        if all(abs(F[i]['scaleX'] - F[i]['scaleY']) < 1e-6 for i in K) and 'scaleX' in P: P = [p for p in P if p not in ('scaleX', 'scaleY')] + ['scale']; [F[i].update(scale=F[i]['scaleX']) for i in K]
        kf(name, [i / 30 for i in K], **{p: [round(F[i][p], 4) for i in K] for p in P})
    _mv.clear()

_scale0 = {}

def title(name, s, x, y, size, color='#ffffff', t=0, how='drop', font='Archivo Black', each=.045, edge=None, depth=.06, track=0, tilt=0, arc=0, fit=.9, plain=False):
    """Words set letter by letter with their true widths, each letter coming in on its own. \\n starts a line, color may be one per line.
    edge: a colour behind the letters, thrown down by depth. fit: the widest it may be, as a share of the frame. Returns the letters' names, to move or leave() them."""
    L = str(s).split('\n'); C = color if isinstance(color, (list, tuple)) else [color] * len(L); W = _size[0] or 1280; wide = max(text_width(l, size, font, track) for l in L)
    if wide > fit * W: track *= fit * W / wide; size *= fit * W / wide
    lh = size * (.98 if font in ('Archivo Black', 'Bungee', 'Luckiest Guy', 'Lilita One', 'Anton', 'Bebas Neue') else 1.08); N = []; B = []; a = math.radians(tilt); k = 0; w_ = 'bold' if _FONTS.get(font, ('700',))[0] != '400' else 'normal'
    for j, l in enumerate(L):
        full = text_width(l, size, font, track); q = -full / 2
        for i, c in enumerate(l):
            cw = text_width(c, size, font); u = q + cw / 2; q += cw + track
            if c == ' ': continue
            v = (j - (len(L) - 1) / 2) * lh; b = 0
            if arc: b = arc * u / (full / 2 or 1); v += abs(arc) / 90 * full * .4 * (u / (full / 2 or 1)) ** 2 * (1 if arc > 0 else -1)
            px, py = x + u * math.cos(a) - v * math.sin(a), y + u * math.sin(a) + v * math.cos(a); p = dict(fontFamily=font, fontWeight=w_, rotation=tilt + b)
            for off, col, out, tag in ([(depth * size, edge, B, 'e')] if edge else []) + [(0, C[j % len(C)], N, '')]:
                n = f'{name}-{tag}{k}'; out.append((n, px + off * .55, py + off, c, col, p, k))
            k += 1
    for n, px, py, c, col, p, i in B + N: text(n, px, py, c, size, col, **p)
    for S in (B, N):
        if not plain: 
            enter([n for n, *_ in S], t, how, .55, each)
    _parts[name] = [n for n, *_ in B + N]; return _parts[name]

def label(name, s, x, y, size, fill, color='#ffffff', t=None, how='pop', font='Poppins', tilt=0, corner=.5, pad=.7, **p):
    """Words on a plate that fits them; it comes in as one. corner: 0 square, .5 round. Returns its two names."""
    w = text_width(s, size, font) + 2 * pad * size; h = size * 1.75
    rect(name + '-plate', x, y, w, h, fill, cornerRadius=corner * h, rotation=tilt, **p); text(name + '-text', x, y, s, size, color, fontFamily=font, fontWeight='bold' if _FONTS.get(font, ('700',))[0] != '400' else 'normal', rotation=tilt)
    if t is not None: enter([name + '-plate', name + '-text'], t, how, .5, 0)
    _parts[name] = [name + '-plate', name + '-text']; return _parts[name]

def ground(name, y, amp, color, seed=1, x0=None, x1=None, sharp=False, step=None, **p):
    """Hills (or sharp=True peaks) from y down to the foot of the frame, wide enough to drift. Returns fn(x) -> its height there."""
    W, H = _size; x0 = -.1 * W if x0 is None else x0; x1 = 1.1 * W if x1 is None else x1; R = random.Random(seed); st = step or (.16 if sharp else .3) * W; n = math.ceil((x1 - x0) / st) + 1
    P = [(x0 + i * st + (R.uniform(-.25, .25) * st if 0 < i < n else 0), y - amp * (R.uniform(.55, 1) if i % 2 else R.uniform(0, .3))) for i in range(n + 1)]; Q = P if sharp else spline(P, 10, False)
    path(name, [(P[0][0], H * 1.15)] + Q + [(P[-1][0], H * 1.15)], color, smooth=False, **p)
    def at(x):
        for (a, b), (c, d) in zip(Q, Q[1:]):
            if a <= x <= c: return b + (d - b) * (x - a) / ((c - a) or 1)
        return y
    return at

def tree(name, x, y, h, color='#2d6a4f', kind='pine', trunk='#5b3a29', **p):
    """Stands on y. kind: pine, round. One name moves it."""
    if kind == 'pine':
        P = [(0, 1), (.2, .66), (.11, .66), (.29, .38), (.17, .38), (.36, .1)]; pts = [(x + a * h, y - b * h) for a, b in P] + [(x - a * h, y - b * h) for a, b in P[:0:-1]]
    else: pts = [(x + .33 * h * (1 + .07 * math.sin(5 * a)) * math.cos(a), y - .64 * h + .34 * h * (1 + .07 * math.sin(5 * a)) * math.sin(a)) for a in [math.pi * i / 24 for i in range(48)]]
    rect(name + '-trunk', x, y - .1 * h, .07 * h, .3 * h, trunk); path(name + '-top', pts, color, **p)
    _parts[name] = [name + '-trunk', name + '-top']; return _parts[name]

def runner(x, y, h, step=.62, lean=14, hop=None):
    """keys for figure(): a run on ground y at height h. x, y: numbers or fn(t). hop: [(time, height)] leaps, .7 s long."""
    X = x if callable(x) else lambda t: x; Y = y if callable(y) else lambda t: y
    def f(t):
        q = 2 * math.pi * t / step; up = max([0] + [k * (1 - ((t - a) / .35) ** 2) for a, k in hop or [] if abs(t - a) < .35]); air = min(1, up / (.12 * h)); cx, g = X(t), Y(t) - up; hip = (cx, g - .43 * h - abs(math.cos(q)) * .025 * h)
        ft = lambda r, k: lerp((cx + math.sin(r) * .27 * h, g - .03 * h - max(0, math.cos(r)) * .2 * h), (cx + k * .3 * h, g - (.12 if k > 0 else .2) * h), air)
        hd = lambda r: (cx + .13 * h + math.sin(r) * .17 * h, hip[1] - (.17 + .06 * math.sin(r)) * h)
        return dict(hip=hip, lean=lean, foot=ft(q, 1), foot2=ft(q + math.pi, -1), hand=hd(q + math.pi), hand2=hd(q))
    return f

def walker(x, y, h, step=1.05):
    """keys for figure(): a walk on ground y. x: a number (the ground scrolls) or fn(t)."""
    X = x if callable(x) else lambda t: x
    def f(t):
        q = 2 * math.pi * t / step; cx = X(t); hip = (cx, y - .475 * h - abs(math.cos(q)) * .012 * h)
        ft = lambda r: (cx + math.sin(r) * .15 * h, y - .03 * h - max(0, math.cos(r)) * .07 * h); hd = lambda r: (cx + .03 * h + math.sin(r) * .13 * h, hip[1] + .02 * h - abs(math.sin(r)) * .04 * h)
        return dict(hip=hip, lean=3, foot=ft(q), foot2=ft(q + math.pi), hand=hd(q + math.pi), hand2=hd(q))
    return f

def acting(x, y, h, acts, face=1):
    """keys for figure(): someone standing on ground y who does things. acts: [(t, 'idle' | 'wave' | 'point' | 'cheer' | 'hold' | 'phone' | 'sit' | 'bow'), ...], each kept until the next.
    face: the same as the figure's. Hands in 'hold' are at P(t)['hand'], in front of the chest."""
    A = {'idle': ((.05, .02), (-.02, .02), 0, 0), 'wave': ((.17, .5), (-.02, .02), -3, 0), 'point': ((.34, .3), (-.02, .02), 3, 0), 'cheer': ((.13, .58), (.03, .58), -4, 0), 'hold': ((.22, .18), (.2, .15), 0, 0),
         'phone': ((.14, .4), (.02, .05), 0, 0), 'sit': ((.2, .03), (.16, .03), 4, .2), 'bow': ((.2, -.02), (.16, -.02), 38, 0)}
    S = sorted(acts, key=lambda a: a[0])
    def f(t):
        j = max([0] + [i for i, a in enumerate(S) if a[0] <= t]); u = ease(S[j][0], S[j][0] + .4, t) if j else 1; a, b = A[S[max(0, j - 1)][1]], A[S[j][1]]; k = S[j][1]
        m, n, lean, low = (lerp(a[i], b[i], u) for i in range(4)); b_ = math.sin(t * 2.6) * .006 * h; w = math.sin(t * 9) * .05 * u if k == 'wave' else 0; hop = abs(math.sin(t * 7)) * .05 * h * u if k == 'cheer' else 0
        hip = (x - face * low * .5 * h, y - (.485 - low) * h + b_ - hop); at = lambda q, d=0: (hip[0] + face * (q[0] + d) * h, hip[1] - q[1] * h + b_)
        return dict(hip=hip, lean=lean, hand=at(m, w), hand2=at(n), foot=(x + face * (.05 + low * .9) * h, y - .03 * h - hop), foot2=(x + face * (-.04 + low * .9) * h, y - .03 * h - hop))
    return f

def image_size(file):
    b = open(file, 'rb').read(400000)
    if b[:4] == b'\x89PNG': return int.from_bytes(b[16:20], 'big'), int.from_bytes(b[20:24], 'big')
    i = 2
    while b[:2] == b'\xff\xd8' and i + 9 < len(b):
        if 0xc0 <= b[i + 1] <= 0xcf and b[i + 1] not in (0xc4, 0xc8, 0xcc): return int.from_bytes(b[i + 7:i + 9], 'big'), int.from_bytes(b[i + 5:i + 7], 'big')
        i += 2 + int.from_bytes(b[i + 2:i + 4], 'big')
    raise ValueError(f'{file}: only png and jpeg sizes can be read; pass size=(w, h)')

def photo(name, file, shots, size=None, box=None):
    """A supplied picture filling the frame, or box=(x,y,w,h), filmed: shots=[(t, zoom, u, v), ...], u,v the point of the picture (0-1) in the middle.
    The camera glides from one to the next; add 'cut' to a shot to jump to it. zoom 1 just fills. It never shows past the picture's edge."""
    W, H = _size; w, h = size or image_size(file); bx, by, bw, bh = box or (W / 2, H / 2, W, H); k = max(bw / w, bh / h) * 1.002; S = sorted(shots, key=lambda s: s[0])
    big = min(1, 2560 / max(w, h)); op('import_image', name=name, url=file, position=[bx, by], maxWidth=w * big, maxHeight=h * big); T = []; V = []
    def at(z, u, v):
        z = max(1, z); q = k * z; return dict(scale=q / big, x=bx - max(-(w * q - bw) / 2, min((w * q - bw) / 2, (u - .5) * w * q)), y=by - max(-(h * q - bh) / 2, min((h * q - bh) / 2, (v - .5) * h * q)))
    for i in range(math.ceil(_dur[0] * 15) + 1):
        t = i / 15; j = max([0] + [m for m, s in enumerate(S) if s[0] <= t + 1e-6]); a = S[j]; b = S[min(j + 1, len(S) - 1)]
        u = 0 if 'cut' in b or a is b else ease(a[0], b[0], t)
        if 'cut' in a and T and T[-1] < a[0] - 1e-6: T.append(round(a[0] - .001, 4)); V.append(V[-1]); T.append(a[0]); V.append(at(*a[1:4])); 
        if not T or t > T[-1] + 1e-6: T.append(t); V.append(at(*(lerp(a[m], b[m], u) for m in (1, 2, 3))))
    kf(name, T, **{p: [round(q[p], 4) for q in V] for p in ('x', 'y', 'scale')}); return _Name(name)

def light(name, x, y, r, color='255,214,150', a=.5, **p):
    """A soft pool of light laid over what is below it. Move it with drift or sway."""
    return create('circle', name, x, y, radius=r, color=f'radial(circle, rgba({color},{a}), rgba({color},{a * .4}) 45%, rgba({color},0))', blendMode='screen', **p)

def shade(name='shade', a=.75, color='8,8,16', edge='all'):
    """Darkness from the frame's edges (or edge='bottom' | 'top'), so words over a picture can be read."""
    W, H = _size
    if edge == 'all': return create('rectangle', name, W / 2, H / 2, width=W, height=H, color=f'radial(ellipse farthest-corner at 50% 50%, rgba({color},0) 45%, rgba({color},{a}))')
    return create('rectangle', name, W / 2, H * (.75 if edge == 'bottom' else .25), width=W, height=H / 2, color=f'linear({180 if edge == "bottom" else 0}deg,rgba({color},0),rgba({color},{a}))')

def burst(name, x, y, t, colors, n=26, r=300, size=16, d=1.1, seed=3):
    """Confetti, petals or sparks thrown from one point at t."""
    R = random.Random(seed); N = []
    for i in range(n):
        a = R.uniform(0, 2 * math.pi); q = r * R.uniform(.45, 1); z = size * R.uniform(.6, 1.3); k = rect(f'{name}-{i}', x, y, z, z * R.choice([.5, 1]), colors[i % len(colors)], cornerRadius=z * R.choice([0, .5])); N.append(k); sp = R.uniform(-500, 500)
        _move(k, lambda u, a=a, q=q, sp=sp: dict(o=0 if u < 0 or u > d else min(1, (d - u) * 4), dx=q * math.cos(a) * _out(u / d), dy=q * math.sin(a) * _out(u / d) + 380 * u * u, r=sp * max(0, u)), 0, t)
    return N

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
    _hide_later_acts(); _write_moves()
    _off_frame()
    with open(file, 'w') as f: json.dump(ops, f, separators=(',', ':'))
    print(len(ops), 'ops ->', file)
