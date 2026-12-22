"""Scene helpers: build a list of batch operations and save it. Standard library only; reads nothing."""
import json, math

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

def save(file='scene.batch.json'):
    with open(file, 'w') as f: json.dump(ops, f, separators=(',', ':'))
    print(len(ops), 'ops ->', file)
