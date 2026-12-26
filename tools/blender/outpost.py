"""Huts, tower, truck and yard things for the outpost, built plank by plank. Writes assets/props/outpost.glb
blender -b --factory-startup --python tools/blender/outpost.py
Every size follows the collision boxes in missions/outpost/level.json, so what is seen is what stops a bullet.
Game axes everywhere: x right, y up, z towards the viewer. Texture space is metres. Colour carries tint and baked corner shade."""
import bpy, bmesh, os, math, random, json, struct
import numpy as np
from mathutils import Vector, Matrix, noise as mn
from mathutils.bvhtree import BVHTree
OUT = os.getcwd() + '/assets/props/outpost.glb'; rnd = random.Random(11); V3 = Vector; made = {}
st = lambda a, b, x: (lambda t: t * t * (3 - 2 * t))(min(1, max(0, (x - a) / (b - a))))
# The eight boards in the wood scan, as shares of its 1.7 m width
BOARDS = [(.0625, .1665), (.1735, .2765), (.2855, .3895), (.3975, .5005), (.5085, .6125), (.6205, .7245), (.7335, .8375), (.8455, .9480)]

class Piece:
    def __init__(s, name): s.name, s.v, s.f, s.uv, s.c, s.m = name, [], [], [], [], []; made[name] = s
    def add(s, verts, faces, uvs, col, mat):
        """uvs: one list per face. col: one colour, or one per face."""
        b = len(s.v); s.v += [V3(p) for p in verts]
        for i, f in enumerate(faces): s.f.append([b + k for k in f]); s.uv.append(uvs[i]); s.c.append(col[i] if isinstance(col, list) else col); s.m.append(mat)
def tint(base=.8, spread=.13, warm=.03): k = base * (1 + rnd.uniform(-spread, spread)); w = rnd.uniform(-warm, warm); return (min(1, k * (1 + w)), min(1, k), min(1, k * (1 - w)))
def shade(c, k): return tuple(min(1, x * k) for x in c)

def board(P, a, b, width, thick, out, col=None, cuts=(), mat='wood', ends=True):
    """A plank from a to b; `out` is the way its face looks."""
    a, b, out = V3(a), V3(b), V3(out).normalized(); d = b - a; L = d.length
    if L < .01: return
    d /= L; out = (out - d * out.dot(d)).normalized(); w = d.cross(out).normalized(); col = col or tint(); ts = [0, *[c for c in cuts if .04 < c < L - .04], L]; n = len(ts); u0, u1 = rnd.choice(BOARDS); m = (u1 - u0) * 1.7; u0 = u0 * 1.7 + max(0, m - width) * rnd.random(); u1 = u0 + min(m, width); v0 = rnd.random() * 1.7
    vs = [a + d * t + w * sx * width / 2 + out * sy * thick / 2 for t in ts for sx, sy in ((-1, -1), (1, -1), (1, 1), (-1, 1))]; fs, uv = [], []
    for i in range(n - 1):
        k = i * 4; p, q = v0 + ts[i], v0 + ts[i + 1]
        for (x, y), (ua, ub) in (((3, 2), (u0, u1)), ((1, 0), (u0, u1)), ((2, 1), (u1 - .012, u1)), ((0, 3), (u0, u0 + .012))): fs.append((k + x, k + y, k + 4 + y, k + 4 + x)); uv.append([(ua, p), (ub, p), (ub, q), (ua, q)])
    if ends: e = (n - 1) * 4; fs += [(0, 1, 2, 3), (e + 3, e + 2, e + 1, e)]; uv += [[(u0, 0), (u0 + .05, 0), (u0 + .05, .02), (u0, .02)]] * 2
    P.add(vs, fs, uv, col, mat)
def quad(P, a, b, c, d, mat, col, uv=None):
    a, b, c, d = map(V3, (a, b, c, d)); n = (b - a).cross(d - a); ax = max(range(3), key=lambda k: abs(n[k])); f = (lambda p: (p.z, p.y)) if ax == 0 else (lambda p: (p.x, p.z)) if ax == 1 else (lambda p: (p.x, p.y)); P.add([a, b, c, d], [(0, 1, 2, 3)], [uv or [f(p) for p in (a, b, c, d)]], col, mat)
def box(P, x, y, z, w, h, d, mat, col, r=.008, rot=None):
    """A box standing on y, with worn edges."""
    r = min(r, w * .45, h * .45, d * .45); H = (w / 2, h / 2, d / 2); vs, idx = [], {}
    for sx in (-1, 1):
        for sy in (-1, 1):
            for sz in (-1, 1):
                for k in range(3): p = [sx * (H[0] - r), sy * (H[1] - r), sz * (H[2] - r)]; p[k] += (sx, sy, sz)[k] * r; idx[(sx, sy, sz, k)] = len(vs); vs.append(p)
    fs = []
    for k in range(3):
        i, j = [q for q in range(3) if q != k]
        for s in (-1, 1):
            c = []
            for a, b in ((-1, -1), (1, -1), (1, 1), (-1, 1)): q = [0, 0, 0]; q[k], q[i], q[j] = s, a, b; c.append(idx[(*q, k)])
            fs.append(c)
    for k in range(3):   # edges
        i, j = [q for q in range(3) if q != k]
        for a in (-1, 1):
            for b in (-1, 1):
                def at(s, kk): q = [0, 0, 0]; q[k], q[i], q[j] = s, a, b; return idx[(*q, kk)]
                fs.append([at(-1, i), at(1, i), at(1, j), at(-1, j)])
    for sx in (-1, 1):
        for sy in (-1, 1):
            for sz in (-1, 1): fs.append([idx[(sx, sy, sz, k)] for k in range(3)])
    R = rot or Matrix.Identity(3); o = V3((x, y + h / 2, z)); vs = [V3(v) for v in vs]; out = []
    for f in fs:   # every face looks outwards
        c = sum((vs[i] for i in f), V3()) / len(f); n = (vs[f[1]] - vs[f[0]]).cross(vs[f[2]] - vs[f[0]]); out.append(f if n.dot(c) > 0 else f[::-1])
    uv = []; ou, ov = rnd.random(), rnd.random()
    for f in out:
        n = (vs[f[1]] - vs[f[0]]).cross(vs[f[2]] - vs[f[0]]); ax = max(range(3), key=lambda k: abs(n[k])); uv.append([((v.z, v.y) if ax == 0 else (v.x, v.z) if ax == 1 else (v.x, v.y)) for v in (vs[i] for i in f)]); uv[-1] = [(a + ou, b + ov) for a, b in uv[-1]]
    P.add([R @ v + o for v in vs], out, uv, col, mat)
def lathe(P, rings, at, mat, col, axis=(0, 1, 0), seg=16, caps=True, wob=0., phase=0.):
    """rings: (radius, height). A colour per ring gap is allowed."""
    ax = V3(axis).normalized(); q = V3((0, 1, 0)).rotation_difference(ax); o = V3(at); vs = []
    for r, h in rings: vs += [o + q @ V3((math.cos(2 * math.pi * i / seg + phase) * r * (1 + wob * (rnd.random() - .5)), h, math.sin(2 * math.pi * i / seg + phase) * r * (1 + wob * (rnd.random() - .5)))) for i in range(seg)]
    fs, uv, cs = [], [], []; ou = rnd.random()
    for k in range(len(rings) - 1):
        (r0, h0), (r1, h1) = rings[k], rings[k + 1]; l0 = sum(math.hypot(rings[j + 1][0] - rings[j][0], rings[j + 1][1] - rings[j][1]) for j in range(k)); l1 = l0 + math.hypot(r1 - r0, h1 - h0); rr = max(r0, r1)
        for i in range(seg):
            j = (i + 1) % seg; a, b = 2 * math.pi * i / seg * rr + ou, 2 * math.pi * (i + 1) / seg * rr + ou; fs.append((k * seg + j, k * seg + i, (k + 1) * seg + i, (k + 1) * seg + j)); uv.append([(b, l0), (a, l0), (a, l1), (b, l1)]); cs.append(col[k] if isinstance(col, list) else col)
    if caps:
        for k, rev in ((0, False), (len(rings) - 1, True)):
            r = rings[k][0]
            if r > .002: f = [k * seg + i for i in range(seg)]; fs.append(f[::-1] if rev else f); u = [(math.cos(2 * math.pi * i / seg) * r + ou, math.sin(2 * math.pi * i / seg) * r) for i in range(seg)]; uv.append(u[::-1] if rev else u); cs.append(col[min(k, len(col) - 1)] if isinstance(col, list) else col)
    P.add(vs, fs, uv, cs, mat)
def rod(P, a, b, r, mat, col, seg=8, r2=None): a, b = V3(a), V3(b); lathe(P, [(r, 0), (r2 or r, (b - a).length)], a, mat, col, b - a, seg)
def tube(P, pts, r, mat, col, seg=6):
    for a, b in zip(pts, pts[1:]): rod(P, a, b, r, mat, col, seg)
def sheet(P, x0, x1, z0, z1, y, mat, col, thick=.02, period=.2, amp=.016, along='z'):
    """Corrugated roofing; y(x, z) is its middle."""
    a0, a1, b0, b1 = (x0, x1, z0, z1) if along == 'z' else (z0, z1, x0, x1); n = max(4, int((a1 - a0) / period * 4)); bs = np.linspace(b0, b1, 5)
    for side in (1, -1):
        vs, fs, uv, cs = [], [], [], []
        for i in range(n + 1):
            a = a0 + (a1 - a0) * i / n
            for b in bs: x, z = (a, b) if along == 'z' else (b, a); vs.append((x, y(x, z) + amp * math.sin(i * math.pi / 2) + side * thick / 2, z))
        m = len(bs); panel = {}
        for i in range(n):
            t = panel.setdefault(int(i / n * (a1 - a0) / .95), shade(col, rnd.uniform(.8, 1.12)))
            for j in range(m - 1): f = [i * m + j, (i + 1) * m + j, (i + 1) * m + j + 1, i * m + j + 1]; f = f if (side < 0) == (along == 'z') else f[::-1]; fs.append(f); uv.append([(vs[k][0], vs[k][2]) for k in f]); cs.append(t if side > 0 else shade(t, .75))
        P.add(vs, fs, uv, cs, mat)
def clad(P, axis, at, side, a, b, y0, top, holes=(), step=.19, base=.8, spread=.13, thick=.022):
    """Upright boards on one face of a wall. axis 'x': the wall runs along x at z=at. `side` is the way it looks."""
    n = max(1, round((b - a) / step)); w = (b - a) / n; out = (0, 0, side) if axis == 'x' else (side, 0, 0); pt = (lambda u, y, o: (u, y, at + side * o)) if axis == 'x' else (lambda u, y, o: (at + side * o, y, u))
    for i in range(n):
        u = a + w * (i + .5); y1 = top(u) if callable(top) else top; hs = [(s, t) for u0, u1, s, t in holes if u0 - w * .3 < u < u1 + w * .3]; seg = [(y0, y1)]
        for s, t in hs: seg = [q for p, r in seg for q in ((p, min(r, s)), (max(p, t), r)) if q[1] - q[0] > .03]
        c = tint(base, spread); o = thick / 2 + rnd.uniform(-.003, .003)
        for p, r in seg: j = rnd.uniform(-.004, .004); board(P, pt(u + j, p, o), pt(u - j, r, o), w - rnd.uniform(.003, .007), thick, out, c, (.25, r - p - .3))
        back = shade((.10, .085, .07), 1)
        for p, r in seg:
            q = [pt(u - w / 2, p, .003), pt(u + w / 2, p, .003), pt(u + w / 2, r, .003), pt(u - w / 2, r, .003)]; q = q if (side > 0) == (axis == 'x') else q[::-1]; quad(P, *q, 'dark', back)
def flat_wall(P, axis, at, side, a, b, y0, top, holes, mat, col):
    """A plastered or concrete face with openings."""
    us = sorted({a, b, *[u for h in holes for u in h[:2] if a < u < b], *np.linspace(a, b, max(2, int((b - a) / 1.2))).tolist()}); pt = (lambda u, y: (u, y, at)) if axis == 'x' else (lambda u, y: (at, y, u)); T = top if callable(top) else (lambda u: top)
    for u0, u1 in zip(us, us[1:]):
        if u1 - u0 < .005: continue
        c = (u0 + u1) / 2; ys = sorted({y0, y0 + .3, *[q for h in holes if h[0] < c < h[1] for q in h[2:]]}); spans = list(zip(ys, ys[1:])) + [(ys[-1], None)]
        for p, r in spans:
            m = (p + (r if r is not None else T(c))) / 2
            if any(h[0] < c < h[1] and h[2] < m < h[3] for h in holes): continue
            q = [pt(u0, p), pt(u1, p), pt(u1, r if r is not None else T(u1)), pt(u0, r if r is not None else T(u0))]; q = q if (side > 0) == (axis == 'x') else q[::-1]; quad(P, *q, mat, col)
def opening(P, axis, z0, z1, h, col, sill=True, mat='wood'):
    """Boards lining a hole through a wall, with a cross in a window."""
    u0, u1, s, t = h; zm, dz = (z0 + z1) / 2, abs(z1 - z0) + .07; pt = (lambda u, y, z: (u, y, z)) if axis == 'x' else (lambda u, y, z: (z, y, u)); ux = (1, 0, 0) if axis == 'x' else (0, 0, 1); neg = tuple(-q for q in ux); k = .035
    board(P, pt(u0 - k / 2 + .01, s - .03, zm), pt(u0 - k / 2 + .01, t + .03, zm), dz, k, ux, shade(col, .95)); board(P, pt(u1 + k / 2 - .01, s - .03, zm), pt(u1 + k / 2 - .01, t + .03, zm), dz, k, neg, shade(col, 1.05)); board(P, pt(u0 - .05, t + k / 2 - .01, zm), pt(u1 + .05, t + k / 2 - .01, zm), dz + .03, k, (0, -1, 0), col)
    for z in (min(z0, z1) - .045, max(z0, z1) + .045):   # trim on both faces
        o = 1 if z > zm else -1; f = (0, 0, o) if axis == 'x' else (o, 0, 0)
        for u in (u0 - .045, u1 + .045): board(P, pt(u, s - (.1 if sill else 0), z), pt(u, t + .09, z), .09, .022, f, tint(.74))
        board(P, pt(u0 - .1, t + .05, z + o * .002), pt(u1 + .1, t + .05, z + o * .002), .10, .024, f, tint(.74))
    if sill: board(P, pt(u0 - .09, s - k / 2 + .01, zm), pt(u1 + .09, s - k / 2 + .01, zm), dz + .12, k, (0, 1, 0), col)
def leaf(P, axis, at, side, hinge, way, h, mat='wood', col=None, y0=.03):
    """A door or shutter standing open, flat against the wall."""
    w, t = h; pt = (lambda u, y, o: (u, y, at + side * o)) if axis == 'x' else (lambda u, y, o: (at + side * o, y, u)); out = (0, 0, side) if axis == 'x' else (side, 0, 0); n = max(3, round(w / .17)); c = col or tint(.7, .05)
    if mat == 'metal':
        a, b = sorted((hinge, hinge + way * w)); m = (a + b) / 2; p = pt(m, 0, .055); (box(P, p[0], y0, p[2], w, t, .04, 'metal', c, .006) if axis == 'x' else box(P, p[0], y0, p[2], .04, t, w, 'metal', c, .006))
        for y in (.35, t * .5, t - .3): q = pt(m, y0 + y, .08); (box(P, q[0], q[1], q[2], w - .1, .05, .012, 'metal', shade(c, .85), .004) if axis == 'x' else box(P, q[0], q[1], q[2], .012, .05, w - .1, 'metal', shade(c, .85), .004))
    else:
        for i in range(n): u = hinge + way * w * (i + .5) / n; board(P, pt(u, y0, .05), pt(u, y0 + t, .05), w / n - .004, .024, out, shade(c, rnd.uniform(.88, 1.1)), (.25, t - .25))
        for y in (.16, .84): board(P, pt(hinge + way * .03, y0 + t * y, .074), pt(hinge + way * (w - .03), y0 + t * y, .074), .10, .022, out, shade(c, .9))
        if t > 1.4: board(P, pt(hinge + way * .08, y0 + t * .2, .0745), pt(hinge + way * (w - .08), y0 + t * .8, .0745), .09, .021, out, shade(c, .92))
    for y in (.16, .84): p = pt(hinge + way * .12, y0 + t * y, .09); q = pt(hinge - way * .02, y0 + t * y, .09); rod(P, q, p, .012, 'steel', (.09, .09, .095), 5)
    if t > 1.4: p = pt(hinge + way * (w - .09), y0 + t * .47, .075); q = pt(hinge + way * (w - .09), y0 + t * .47, .13); rod(P, p, q, .012, 'steel', (.14, .14, .14), 6)

def snow(P, x0, x1, z0, z1, cell=.08, thick=.12, steep=.62, low=-9., seed=0., keep=1., lip=.03):
    """Lays snow on everything in this piece that sees the sky: thickest inside, rounded off at the edges."""
    T = tree(P); nx, nz = int((x1 - x0) / cell) + 1, int((z1 - z0) / cell) + 1; H = np.full((nx, nz), np.nan)
    for i in range(nx):
        for j in range(nz):
            h = T.ray_cast(V3((x0 + i * cell, 30, z0 + j * cell)), V3((0, -1, 0)))
            if h[0] is not None and abs(h[1].y) > steep and h[0].y > low and mn.noise(V3((x0 + i * cell, seed, z0 + j * cell)) * 1.3) * .5 + .5 < keep + .001: H[i, j] = h[0].y
    ok = ~np.isnan(H); D = np.where(ok, 99., 0.)
    for _ in range(int(.5 / cell)):   # steps to the nearest edge
        E = D.copy()
        for dx, dz, c in ((1, 0, 1), (-1, 0, 1), (0, 1, 1), (0, -1, 1), (1, 1, 1.41), (-1, -1, 1.41), (1, -1, 1.41), (-1, 1, 1.41)):
            S = np.full_like(D, 0.); A = np.full_like(H, np.nan); a = slice(max(0, dx), nx + min(0, dx)); b = slice(max(0, -dx), nx + min(0, -dx)); c_ = slice(max(0, dz), nz + min(0, dz)); d = slice(max(0, -dz), nz + min(0, -dz)); S[b, d] = D[a, c_]; A[b, d] = H[a, c_]; step = np.where(np.abs(A - H) < .55 * cell + .02, S, 0.) + c; E = np.minimum(E, step)
        D = np.where(ok, E, 0.)
    vs, fs, uv, vid, side = [], [], [], {}, []
    def top(i, j):
        if (i, j) not in vid:
            x, z = x0 + i * cell, z0 + j * cell; d = (D[i, j] - 1) * cell; t = thick * (1 - math.exp(-(d + .012) / (thick * .62))) * (.82 + .5 * mn.noise(V3((x * 1.7, seed, z * 1.7)))) + .006 + .007 * mn.noise(V3((x * 9, seed, z * 9))); ex = ez = 0.
            if D[i, j] <= 1.01:   # the outer ring leans over the edge a little
                for di, dj in ((1, 0), (-1, 0), (0, 1), (0, -1)):
                    a, b = i + di, j + dj
                    if not (0 <= a < nx and 0 <= b < nz) or not ok[a, b]: ex += di * lip; ez += dj * lip
            vid[(i, j)] = len(vs); vs.append(V3((x + ex, H[i, j] + max(.004, t), z + ez)))
        return vid[(i, j)]
    edge = {}
    for i in range(nx - 1):
        for j in range(nz - 1):
            q = ((i, j), (i, j + 1), (i + 1, j + 1), (i + 1, j)); h = [H[p] for p in q]
            if not all(ok[p] for p in q) or max(h) - min(h) > .9 * cell + .02: continue
            f = [top(*p) for p in q]; fs.append(f)
            for a, b in zip(q, q[1:] + q[:1]): edge[(a, b)] = edge.get((a, b), 0) + 1
    n = len(vs)
    for (a, b), _ in list(edge.items()):
        if (b, a) in edge: continue
        s = []
        for p in (a, b):
            if ('s', p) not in vid: v = vs[vid[p]]; vid[('s', p)] = len(vs); vs.append(V3((x0 + p[0] * cell + (v.x - x0 - p[0] * cell) * .5, H[p] - .012, z0 + p[1] * cell + (v.z - z0 - p[1] * cell) * .5)))
            s.append(vid[('s', p)])
        fs.append([vid[b], vid[a], s[0], s[1]])
    P.add(vs, fs, [[(vs[k].x + vs[k].y, vs[k].z) for k in f] for f in fs], (.93, .95, 1.), 'snow')
def tree(P): return BVHTree.FromPolygons([tuple(v) for v in P.v], P.f)
def roof(P, x0, x1, z0, z1, y, col, thick=.20, seed=0., cell=.2, along='z', mat='metal'): sheet(P, x0, x1, z0, z1, y, mat, col, along=along); snow_on(P, x0 + .02, x1 - .02, z0 + .02, z1 - .02, y, thick, seed, cell)
def snow_on(P, x0, x1, z0, z1, y, thick, seed, cell):
    """Snow on a plain slope, without looking for it: fewer faces and a clean lip."""
    nx, nz = max(6, round((x1 - x0) / cell)), max(6, round((z1 - z0) / cell)); vs, fs = [], []
    def warp(t, n): return .5 - .5 * math.cos(math.pi * t / n) * (1 - .55 * math.sin(math.pi * t / n) ** 2)   # finer towards the edges
    for i in range(nx + 1):
        for j in range(nz + 1):
            x, z = x0 + (x1 - x0) * warp(i, nx), z0 + (z1 - z0) * warp(j, nz); d = min(x - x0, x1 - x, z - z0, z1 - z); t = thick * (1 - math.exp(-(d + .004) / (thick * .55))) * (.86 + .42 * mn.noise(V3((x * .9, seed, z * .9)))) + .02 * mn.noise(V3((x * 4, seed, z * 4))) * st(0, .2, d); w = .05 * mn.noise(V3((x * 1.4, seed + 5, z * 1.4))) * st(.25, 0, d); vs.append(V3((x + (w if x - x0 < .25 or x1 - x < .25 else 0), y(x, z) + .02 + max(.01, t), z + (w if z - z0 < .25 or z1 - z < .25 else 0))))
    k = nz + 1
    for i in range(nx):
        for j in range(nz): fs.append([i * k + j, i * k + j + 1, (i + 1) * k + j + 1, (i + 1) * k + j])
    ring = [(i, 0) for i in range(nx)] + [(nx, j) for j in range(nz)] + [(i, nz) for i in range(nx, 0, -1)] + [(0, j) for j in range(nz, 0, -1)]; base = len(vs)
    for i, j in ring: v = vs[i * k + j]; vs.append(V3((v.x, y(v.x, v.z) + .005, v.z)))
    for q in range(len(ring)): a, b = ring[q], ring[(q + 1) % len(ring)]; fs.append([a[0] * k + a[1], b[0] * k + b[1], base + (q + 1) % len(ring), base + q])
    P.add(vs, fs, [[(vs[q].x + vs[q].y, vs[q].z) for q in f] for f in fs], (.93, .95, 1.), 'snow')

DOOR = lambda c: (c - .55, c + .55, 0, 2.15); WIN = lambda c, w=1.1: (c - w / 2, c + w / 2, 1.05, 1.95); T = .2; TAN = math.tan(math.radians(4)); GREEN, IRON, DARK = (.62, .66, .60), (.10, .10, .105), (.035, .035, .038)

def barracks():
    P = Piece('barracks'); hx, hz, h = 5.5, 3.75, 2.75; y = lambda x, z: h + .12 - z * TAN; N, S, E = [DOOR(-3.5)], [DOOR(3.5), WIN(-2.0)], [WIN(.05)]
    for z, s, hs in ((-hz, -1, N), (hz, 1, S)): clad(P, 'x', z, s, -hx, hx, .10, y(0, z), hs, base=.78); clad(P, 'x', z - s * T, -s, -hx + T, hx - T, .05, h - .02, hs, base=.86, spread=.07)
    for x, s, hs in ((-hx, -1, []), (hx, 1, E)): clad(P, 'z', x, s, -hz, hz, .10, lambda z: y(0, z), hs, base=.78); clad(P, 'z', x - s * T, -s, -hz + T, hz - T, .05, h - .02, hs, base=.86, spread=.07)
    for sx in (-1, 1):
        for sz in (-1, 1): board(P, (sx * (hx + .03), .05, sz * (hz - .06)), (sx * (hx + .03), y(0, sz * hz) - .02, sz * (hz - .06)), .15, .05, (sx, 0, 0), tint(.66)); board(P, (sx * (hx - .04), .05, sz * (hz + .03)), (sx * (hx - .04), y(0, sz * hz) - .02, sz * (hz + .03)), .19, .05, (0, 0, sz), tint(.66))
    for h_, z, s in ((N[0], -hz, 1), (S[0], hz, -1)): opening(P, 'x', z, z + s * T, h_, tint(.7), False)
    opening(P, 'x', hz, hz - T, S[1], tint(.7)); opening(P, 'z', hx, hx - T, E[0], tint(.7))
    for u, w in ((S[1][0], -1), (S[1][1], 1)): leaf(P, 'x', hz + .02, 1, u + w * .08, w, (.54, .92), y0=1.04)
    for u, w in ((E[0][0], -1), (E[0][1], 1)): leaf(P, 'z', hx + .02, 1, u + w * .08, w, (.54, .92), y0=1.04)
    for x0, z0, w, d in ((0, -hz + .02, 2 * hx + .1, .24), (0, hz - .02, 2 * hx + .1, .24), (-hx + .02, 0, .24, 2 * hz), (hx - .02, 0, .24, 2 * hz)): box(P, x0, -.2, z0, w, .29, d, 'concrete', (.62, .61, .58), .02)
    for i in range(39): z = -hz + T - .02 + .185 * (i + .5); (z < hz - .15) and board(P, (-hx + .1, .04, z), (hx - .1, .04, z), .182, .02, (0, 1, 0), tint(.80, .1), (.3, 2, 4, 6, 8, 10.4), ends=False)
    for h_ in (N[0], S[0]): z = -hz + .1 if h_ is N[0] else hz - .1; board(P, (h_[0], .045, z), (h_[1], .045, z), .26, .03, (0, 1, 0), tint(.6))
    for i in range(38): z = -hz + T + .19 * (i + .5); (z < hz - .2) and board(P, (-hx + .1, h - .03, z), (hx - .1, h - .03, z), .186, .02, (0, -1, 0), tint(.72, .1), (.3, 2, 4, 6, 8, 10.4), ends=False)
    for i in range(13): x = -hx - .3 + (2 * hx + .6) * i / 12; board(P, (x, y(0, -hz - .45) - .10, -hz - .45), (x, y(0, hz + .45) - .10, hz + .45), .06, .13, (1, 0, 0), tint(.62), (.5, 8))
    roof(P, -hx - .45, hx + .45, -hz - .5, hz + .5, lambda x, z: y(x, z) + .005, GREEN, .24, 3.)
    for s in (-1, 1): board(P, (-hx - .45, y(0, s * (hz + .5)) - .06, s * (hz + .49)), (hx + .45, y(0, s * (hz + .5)) - .06, s * (hz + .49)), .14, .025, (0, 0, s), tint(.6), (3, 6, 9)); board(P, (s * (hx + .44), y(0, -hz - .5) - .06, -hz - .5), (s * (hx + .44), y(0, hz + .5) - .06, hz + .5), .14, .025, (s, 0, 0), tint(.6), (2, 4, 6))
    # Iron stove in the corner, its pipe through the roof
    sx, sz = 4.75, -2.95; box(P, sx, .16, sz, .46, .58, .40, 'dark', DARK, .03); box(P, sx - .235, .28, sz, .02, .26, .24, 'dark', (.06, .055, .05), .006); [rod(P, (sx + a * .18, .05, sz + b * .14), (sx + a * .16, .18, sz + b * .12), .018, 'dark', DARK, 6) for a in (-1, 1) for b in (-1, 1)]; box(P, sx, .74, sz, .50, .03, .44, 'dark', DARK, .01)
    rod(P, (sx + .08, .76, sz), (sx + .08, 3.95, sz), .062, 'rust', (.42, .38, .36), 12); lathe(P, [(.12, 3.98), (.115, 4.0), (.01, 4.08)], (sx + .08, 0, sz), 'rust', (.38, .35, .33), seg=12); box(P, sx, .045, sz, .8, .012, .72, 'metal', (.4, .42, .4), .003); lathe(P, [(.09, .77), (.095, .9), (.05, .93), (.03, .95)], (sx - .1, 0, sz + .06), 'dark', (.09, .10, .11), seg=12)
    for i in range(7): a = V3((sx - .02 + rnd.uniform(-.05, .05), .10 + .085 * (i % 3), sz + .52 + .09 * (i // 3))); rod(P, a - V3((.2, 0, 0)), a + V3((.2, 0, 0)), .042, 'wood', tint(.6), 7)
    # Pegs with a coat and a towel
    board(P, (-5.28, 1.7, .4), (-5.28, 1.7, 2.2), .1, .02, (1, 0, 0), tint(.7)); [rod(P, (-5.27, 1.69, z), (-5.19, 1.73, z), .01, 'dark', DARK, 5) for z in (.6, .95, 1.3, 1.65, 2.0)]
    for z, w, l, c, m in ((.95, .46, .95, (.42, .46, .44), 'cloth'), (1.65, .3, .6, (.62, .58, .5), 'wool')):
        vs, fs = [], []; n = 9
        for i in range(n + 1):
            for j in range(8): u = i / n - .5; v = j / 7; vs.append(V3((-5.24 + .05 * math.cos(u * 14 + v) * (.3 + v) * .8 + .03, 1.72 - v * l - abs(u) * .12 * (1 - v), z + u * w * (.35 + .65 * st(0, .35, v)))))
        for i in range(n):
            for j in range(7): fs.append([i * 8 + j, (i + 1) * 8 + j, (i + 1) * 8 + j + 1, i * 8 + j + 1])
        P.add(vs, fs, [[(vs[k].z, vs[k].y) for k in f] for f in fs], c, m); P.add(vs, [f[::-1] for f in fs], [[(vs[k].z, vs[k].y) for k in f[::-1]] for f in fs], shade(c, .6), m)

def door():
    """A plank door by itself. Hinge at the origin, reaching to +x, its planks on the +z side. The hut has none of its own, so a level can hang them open or shut."""
    P = Piece('leaf'); leaf(P, 'x', -.055, 1, 0, 1, (1.05, 2.08), y0=0.)

def watchroom():
    P = Piece('watchroom'); hx, hz, h = 3.5, 3., 2.75; y = lambda x, z: h + .12 - z * TAN; S, W, E = [WIN(.5, 1.6)], [DOOR(1.6)], [WIN(0)]; wall, inner = (.92, .90, .84), (.80, .82, .78)
    for z, s, hs in ((-hz, -1, []), (hz, 1, S)): flat_wall(P, 'x', z, s, -hx, hx, -.1, y(0, z), hs, 'concrete', wall); flat_wall(P, 'x', z - s * T, -s, -hx + T, hx - T, .04, h - .02, hs, 'concrete', inner)
    for x, s, hs in ((-hx, -1, W), (hx, 1, E)): flat_wall(P, 'z', x, s, -hz, hz, -.1, lambda z: y(0, z), hs, 'concrete', wall); flat_wall(P, 'z', x - s * T, -s, -hz + T, hz - T, .04, h - .02, hs, 'concrete', inner)
    opening(P, 'x', hz, hz - T, S[0], tint(.62)); opening(P, 'z', hx, hx - T, E[0], tint(.62)); opening(P, 'z', -hx, -hx + T, W[0], tint(.62), False); leaf(P, 'z', -hx, -1, W[0][0], -1, (1.06, 2.08), 'metal', (.85, .9, .85))
    for u, w in ((E[0][0], -1), (E[0][1], 1)): leaf(P, 'z', hx, 1, u + w * .08, w, (.54, .92), y0=1.04)
    for u, w in ((S[0][0], -1), (S[0][1], 1)): leaf(P, 'x', hz, 1, u + w * .08, w, (.79, .92), y0=1.04)
    quad(P, (-hx + .1, .05, hz - .1), (hx - .1, .05, hz - .1), (hx - .1, .05, -hz + .1), (-hx + .1, .05, -hz + .1), 'concrete', (.62, .60, .56)); quad(P, (-hx + .1, h - .02, -hz + .1), (hx - .1, h - .02, -hz + .1), (hx - .1, h - .02, hz - .1), (-hx + .1, h - .02, hz - .1), 'concrete', (.78, .78, .74))
    for z, d in ((-hz, 1), (hz, 1)): box(P, 0, -.15, z, 2 * hx + .12, .34, .12, 'concrete', (.42, .42, .40), .02)
    for x in (-hx, hx):
        for a, b in (((-hz, W[0][0]), (W[0][1], hz)) if x < 0 else ((-hz, hz), (0, 0))): (b - a > .1) and box(P, x, -.15, (a + b) / 2, .12, .34, b - a, 'concrete', (.42, .42, .40), .02)
    for i in range(9): x = -hx - .3 + (2 * hx + .6) * i / 8; board(P, (x, y(0, -hz - .45) - .10, -hz - .45), (x, y(0, hz + .45) - .10, hz + .45), .06, .13, (1, 0, 0), tint(.62), (.5, 6))
    roof(P, -hx - .45, hx + .45, -hz - .5, hz + .5, lambda x, z: y(x, z) + .005, GREEN, .22, 8.)
    for s in (-1, 1): board(P, (-hx - .45, y(0, s * (hz + .5)) - .06, s * (hz + .49)), (hx + .45, y(0, s * (hz + .5)) - .06, s * (hz + .49)), .14, .025, (0, 0, s), tint(.6), (3, 6)); board(P, (s * (hx + .44), y(0, -hz - .5) - .06, -hz - .5), (s * (hx + .44), y(0, hz + .5) - .06, hz + .5), .14, .025, (s, 0, 0), tint(.6), (2, 4))
    # The radio mast: three legs of tube, whip on top, three wires down to the roof
    mx, mz = 2.4, -1.9; base = y(mx, mz); legs = [(mx + .13 * math.cos(a), mz + .13 * math.sin(a)) for a in (.5, 2.6, 4.7)]
    for a in legs: rod(P, (a[0], base, a[1]), (a[0], base + 4.2, a[1]), .013, 'steel', (.32, .33, .33), 6)
    for k in range(14): a, b = legs[k % 3], legs[(k + 1) % 3]; rod(P, (a[0], base + .3 * k, a[1]), (b[0], base + .3 * k + .3, b[1]), .007, 'steel', (.28, .29, .29), 5)
    rod(P, (mx, base + 4.1, mz), (mx, base + 6.6, mz), .011, 'steel', (.2, .2, .2), 6, .004); [rod(P, (mx, base + 3.9, mz), (mx + dx, y(mx + dx, mz + dz), mz + dz), .004, 'steel', (.15, .15, .15), 4) for dx, dz in ((-1.9, .3), (.9, -1.2), (.8, 1.6))]
    tube(P, [(mx, base + 1.0, mz), (mx - .1, base + .1, mz + .3), (mx - .1, base + .06, 1.2), (mx - .3, base - .3, hz + .55), (mx - .3, 2.2, hz + .03)], .009, 'dark', DARK, 5)

def shed():
    P = Piece('shed'); y = lambda x, z: 3.12 - x * TAN   # origin (-24, 0, 8)
    for x in (-3.6, 3.6):
        for z in (-5, 0, 5): box(P, x, -.1, z, .2, y(x, z) - .02, .2, 'wood', tint(.72, .1), .012); s = 1 if x < 0 else -1; board(P, (x + s * .06, 2.05, z), (x + s * .75, y(x + s * .75, z) - .16, z), .1, .07, (0, 0, 1), tint(.68))
        board(P, (x, y(x, 0) - .19, -5.5), (x, y(x, 0) - .19, 5.5), .12, .2, (0, 1, 0), tint(.66), (2, 5.5, 9))
    for i in range(12): z = -5.45 + 10.9 * i / 11; board(P, (-4.1, y(-4.1, z) - .055, z), (4.1, y(4.1, z) - .055, z), .06, .12, (0, 0, 1), tint(.64), (1, 4, 7))
    roof(P, -4.2, 4.2, -5.6, 5.6, y, GREEN, .22, 14., .22, 'x')
    clad(P, 'z', -3.65, 1, -5.2, 5.2, .02, 2.2, base=.74, step=.19); clad(P, 'z', -3.75, -1, -5.2, 5.2, .02, 2.2, base=.74, step=.19); [board(P, (-3.6, yy, -5.1), (-3.6, yy, 5.1), .1, .05, (1, 0, 0), tint(.62), (3, 6)) for yy in (.4, 1.9)]
    # Work bench with a vice, tools on nails, jerrycans
    bx, bz = 2.4, -3.8; [board(P, (bx - .75, .82, bz + a), (bx + .75, .82, bz + a), .17, .05, (0, 1, 0), tint(.7)) for a in (-.26, -.09, .08, .25)]; [box(P, bx + a * .66, 0, bz + b * .27, .08, .8, .08, 'wood', tint(.62), .006) for a in (-1, 1) for b in (-1, 1)]; board(P, (bx - .7, .25, bz), (bx + .7, .25, bz), .5, .03, (0, 1, 0), tint(.6))
    box(P, bx + .5, .85, bz + .1, .1, .12, .2, 'steel', (.12, .16, .2), .012); box(P, bx + .5, .92, bz + .24, .12, .07, .04, 'steel', (.2, .2, .2), .006); rod(P, (bx + .42, .9, bz + .3), (bx + .58, .9, bz + .3), .006, 'steel', (.3, .3, .3), 5); rod(P, (bx - .4, .865, bz - .1), (bx - .1, .865, bz + .05), .009, 'steel', (.25, .25, .25), 6); box(P, bx - .5, .85, bz + .05, .34, .16, .2, 'metal', (.5, .3, .26), .01)
    for i, x in enumerate((-.35, -.1, .2)): jerrycan(P, bx + x, .28, bz + .02, i * .3)
    for i in range(3): jerrycan(P, -3.2, 0, 3.2 + i * .24, 1.57)
    for z in (-2.6, -1.9): lathe(P, [(.285, 0), (.29, .02), (.29, .86), (.27, .885), (.27, .87)], (-3.15, 0, z), 'metal' if z < -2 else 'rust', (.5, .52, .5), seg=20)
def jerrycan(P, x, y, z, a):
    R = Matrix.Rotation(a, 3, 'Y'); c = shade((.42, .46, .40), rnd.uniform(.8, 1.1)); box(P, x, y, z, .165, .43, .34, 'metal', c, .03, R); [box(P, *(V3((x, y + .1, z)) + R @ V3((s * .083, 0, 0))), .006, .24, .2, 'metal', shade(c, .75), .003, R) for s in (-1, 1)]
    for k in (-.045, 0, .045): rod(P, V3((x, y + .465, z)) + R @ V3((k, 0, -.1)), V3((x, y + .465, z)) + R @ V3((k, 0, .06)), .009, 'metal', c, 5)
    rod(P, V3((x, y + .42, z)) + R @ V3((0, 0, .12)), V3((x, y + .475, z)) + R @ V3((0, 0, .14)), .028, 'metal', shade(c, .8), 8)

def wheel(P, x, z, r=.41, w=.26):
    s = 1 if x > 0 else -1; o = (x - s * w / 2, r, z); n = 44; ax = (s, 0, 0); vs, fs, cs, uv = [], [], [], []   # the axis runs outwards; every other step of the rim is a lug
    prof = [(.215, .012), (.30, 0), (r - .05, .012), (r - .012, .035), (r, .07), (r, w - .07), (r - .012, w - .035), (r - .05, w - .012), (.30, w), (.225, w - .014), (.215, w - .05)]
    for i in range(n):
        a = 2 * math.pi * i / n
        for k, (q, h) in enumerate(prof): q2 = q - (.016 if 3 <= k <= 6 and (i + (k > 4)) % 2 else 0); vs.append(V3((o[0] + s * h, r + math.sin(a) * q2, z + math.cos(a) * q2)))
    m = len(prof)
    for i in range(n):
        j = (i + 1) % n
        for k in range(m - 1): f = [i * m + k, i * m + k + 1, j * m + k + 1, j * m + k]; fs.append(f if s > 0 else f[::-1]); cs.append((.052, .050, .048) if k in (0, 1, 7, 8, 9) else (.075, .07, .064)); uv.append([(0, 0)] * 4)
    P.add(vs, fs, uv, cs, 'dark')
    c = (.44, .47, .42); lathe(P, [(.217, w - .055), (.20, w - .06), (.175, w - .11), (.10, w - .10), (.085, w - .06), (.06, w - .04), (.001, w - .035)], o, 'metal', c, ax, 24, False); [rod(P, V3(o) + V3((s * (w - .115), .135 * math.sin(a), .135 * math.cos(a))), V3(o) + V3((s * (w - .085), .135 * math.sin(a), .135 * math.cos(a))), .013, 'steel', (.2, .2, .2), 6) for a in [k * math.pi / 3 for k in range(6)]]; lathe(P, [(.215, .02), (.12, .06), (.001, .06)], o, 'dark', DARK, ax, 16, False)
def truck():
    """A plain hauler of no make: bonnet, flat windscreen, plank bed and a canvas tilt. Drives towards -z. Origin at its middle on the ground."""
    P = Piece('truck'); c = (1., 1., .95); c2 = shade(c, .86); dk = (.05, .05, .052)
    for x in (-.4, .4): box(P, x, .52, .1, .09, .17, 6.7, 'dark', dk, .01)
    for z in (-2.7, .2, 2.3): rod(P, (-.8, .41, z), (.8, .41, z), .055, 'dark', dk, 8); lathe(P, [(.001, -.17), (.12, -.13), (.17, 0), (.12, .13), (.001, .17)], (0, .41, z), 'dark', dk, (1, 0, 0), 12); [wheel(P, s * .92, z) for s in (-1, 1)]
    # Bonnet: sides, top with a centre ridge, grille bars, lamps, bumper
    z0, z1 = -3.48, -2.55; pts = lambda z, k: [(-.62 - k * .06, .72, z), (-.60 - k * .06, 1.14 + k * .06, z), (-.42 - k * .06, 1.24 + k * .07, z), (0, 1.27 + k * .08, z), (.42 + k * .06, 1.24 + k * .07, z), (.60 + k * .06, 1.14 + k * .06, z), (.62 + k * .06, .72, z)]; a, b = pts(z0, 0), pts(z1, 1)
    for i in range(6): quad(P, a[i], b[i], b[i + 1], a[i + 1], 'paint', c)
    P.add(a, [tuple(range(6, -1, -1))], [[(p[0], p[1]) for p in a[::-1]]], (.07, .07, .072), 'dark')
    for i in range(9): x = -.44 + .11 * i; box(P, x, .76, z0 - .02, .035, .42, .03, 'paint', c2, .006)
    for y in (.74, 1.17): box(P, 0, y, z0 - .02, 1.06, .04, .045, 'paint', c2, .008)
    for s in (-1, 1):
        for i in range(5): box(P, s * (.655), .84 + .05 * i, -3.0, .02, .018, .52, 'paint', shade(c, .6), .004)
        lathe(P, [(.05, -.12), (.10, -.03), (.108, .015), (.10, .022)], (s * .80, 1.02, z0 + .12), 'paint', c2, (0, 0, -1), 16); lathe(P, [(.097, .012), (.06, .03), (.001, .036)], (s * .80, 1.02, z0 + .12), 'glass', (.8, .82, .8), (0, 0, -1), 16, False); rod(P, (s * .8, .86, z0 + .16), (s * .8, .94, z0 + .14), .02, 'dark', dk, 6)
        # Front mudguard: an arch over the wheel that runs into the step
        arc = [(s, .56, -3.42)] + [(s, .41 + .53 * math.sin(t), -2.7 - .56 * math.cos(t)) for t in np.linspace(.35, 2.75, 9)] + [(s, .56, -1.95), (s, .50, -1.15)]
        for (u0, u1) in ((.62, 1.045),):
            for p, q in zip(arc, arc[1:]): f = [(s * u0, p[1], p[2]), (s * u1, p[1], p[2]), (s * u1, q[1], q[2]), (s * u0, q[1], q[2])]; f = f if s < 0 else f[::-1]; quad(P, *f, 'paint', c2); quad(P, *[(v[0], v[1] - .018, v[2]) for v in f[::-1]], 'dark', dk); e = [(s * u1, p[1], p[2]), (s * u1, p[1] - .045, p[2]), (s * u1, q[1] - .045, q[2]), (s * u1, q[1], q[2])]; quad(P, *(e if s > 0 else e[::-1]), 'paint', c2)
    box(P, 0, .5, z0 - .16, 2.02, .17, .09, 'paint', c2, .015); [box(P, s * .4, .54, z0 - .08, .07, .09, .14, 'dark', dk, .006) for s in (-1, 1)]; [rod(P, (s * .4, .60, z0 - .24), (s * .4, .60, z0 - .16), .022, 'steel', (.3, .3, .3), 8) for s in (-1, 1)]
    # Cab: lower body, doors, posts, windscreen, roof
    x, zf, zb, y0, ys, yt = 1.0, -2.55, -1.18, .56, 1.34, 2.12; X = lambda y: x - (y - ys) * .07 if y > ys else x
    for s in (-1, 1):
        f = [(s * x, y0, zf), (s * x, ys, zf), (s * x, ys, zb), (s * x, y0, zb)]; quad(P, *(f if s < 0 else f[::-1]), 'paint', c)
        for a, b, w in ((zf + .05, zf + .22, .07), (zb - .06, zb - .06, .10)): board(P, (s * X(ys), ys, a), (s * X(yt), yt, b), w, .05, (s, 0, 0), c, mat='paint')
        board(P, (s * X(yt - .04), yt - .04, zf + .2), (s * X(yt - .04), yt - .04, zb), .09, .05, (s, 0, 0), c, mat='paint'); g = [(s * X(ys), ys, zf + .08), (s * X(yt), yt - .05, zf + .24), (s * X(yt), yt - .05, zb - .1), (s * X(ys), ys, zb - .1)]; quad(P, *(g if s < 0 else g[::-1]), 'glass', (.75, .8, .8))
        for zz in (zf + .30, zb - .12): box(P, s * (x + .004), y0 + .06, zz, .008, ys - y0 - .1, .012, 'dark', dk, .002)
        box(P, s * (x + .025), 1.2, zb - .28, .03, .022, .13, 'dark', dk, .006); tube(P, [(s * .97, 1.4, zf + .1), (s * 1.2, 1.55, zf - .05), (s * 1.2, 1.85, zf - .05)], .009, 'dark', dk, 5); box(P, s * 1.2, 1.62, zf - .075, .15, .24, .02, 'dark', dk, .008); box(P, s * .95, .42, -1.62, .24, .035, .5, 'paint', c2, .008)
    quad(P, (x, y0, zf), (x, ys, zf), (-x, ys, zf), (-x, y0, zf), 'paint', c); quad(P, (-x, y0, zb), (-x, yt, zb), (x, yt, zb), (x, y0, zb), 'paint', c2); quad(P, (-x, ys - .02, zf), (-x, ys - .02, zb), (x, ys - .02, zb), (x, ys - .02, zf), 'dark', dk)
    wt = zf + .17; quad(P, (X(ys), ys, zf), (X(yt), yt - .04, wt), (-X(yt), yt - .04, wt), (-X(ys), ys, zf), 'glass', (.75, .8, .8)); board(P, (0, ys, zf - .005), (0, yt, wt - .005), .05, .04, (0, .2, -1), c, mat='paint'); board(P, (-x, ys + .01, zf - .01), (x, ys + .01, zf - .01), .07, .04, (0, .2, -1), c, mat='paint'); board(P, (-.95, yt - .04, wt - .01), (.95, yt - .04, wt - .01), .08, .05, (0, .2, -1), c, mat='paint'); [rod(P, (s * .45, ys + .05, zf - .03), (s * .2, ys + .32, zf + .02), .006, 'dark', dk, 5) for s in (-1, 1)]
    n = 8; R = [(-.95 + 1.9 * i / n, yt + .055 * math.sin(math.pi * i / n)) for i in range(n + 1)]
    for p, q in zip(R, R[1:]): quad(P, (p[0], p[1], zb), (q[0], q[1], zb), (q[0], q[1] - .012, wt - .06), (p[0], p[1] - .012, wt - .06), 'paint', c)
    P.add([(p[0], p[1] - .012, wt - .06) for p in R], [tuple(range(n, -1, -1))], [[(p[0], p[1]) for p in R[::-1]]], c, 'paint'); box(P, 0, 1.0, -1.45, 1.7, .16, .5, 'dark', (.07, .06, .05), .04); box(P, 0, 1.16, -1.27, 1.7, .5, .12, 'dark', (.07, .06, .05), .04); lathe(P, [(.2, 0), (.215, .012), (.2, .024)], (-.45, 1.38, -2.05), 'dark', dk, (0, .8, .6), 18)
    # Bed: cross beams, planks, drop sides, tail board
    for i in range(7): box(P, 0, .69, -.85 + .65 * i, 2.1, .07, .09, 'paint', c2, .006)
    for i in range(11): board(P, (-1.0 + .2 * i, .775, -.98), (-1.0 + .2 * i, .775, 3.16), .192, .03, (0, 1, 0), tint(.6), (1, 3))
    for s in (-1, 1):
        for k in range(3): board(P, (s * 1.075, .87 + .185 * k, -.98), (s * 1.075, .87 + .185 * k, 3.18), .175, .032, (s, 0, 0), shade((.62, .66, .58), rnd.uniform(.85, 1.1)), (1, 3))
        for z in (-.7, .55, 1.8, 3.0): box(P, s * 1.10, .74, z, .025, .62, .07, 'paint', c2, .005)
        rod(P, (s * .72, .62, -.75), (s * .72, .62, .0), .0, 'dark', dk, 3); lathe(P, [(.001, 0), (.17, .012), (.18, .03), (.18, .62), (.17, .638), (.001, .65)], (s * .80, .66, -.93), 'paint', c2, (0, 0, 1), 18) if s > 0 else box(P, -.82, .5, -.55, .34, .34, .62, 'paint', c2, .02)
    for z, s in ((-.98, -1), (3.18, 1)): [board(P, (-1.06, .87 + .185 * k, z), (1.06, .87 + .185 * k, z), .175, .032, (0, 0, s), shade((.62, .66, .58), rnd.uniform(.85, 1.1))) for k in range(3)]
    for s in (-1, 1): box(P, s * .85, .60, 3.26, .16, .09, .05, 'dark', dk, .008); box(P, s * .85, .62, 3.285, .07, .05, .012, 'paint', (.75, .16, .1), .004); box(P, s * .92, .12, 2.86, .30, .38, .012, 'dark', dk, .004)
    # Tilt: canvas over five hoops, sagging between them, laced down along the sides, open flap at the back
    prof = [(-1.095, 1.12), (-1.10, 1.45), (-1.085, 1.85), (-1.045, 2.12), (-.90, 2.32), (-.62, 2.43), (-.25, 2.475), (.25, 2.475), (.62, 2.43), (.90, 2.32), (1.045, 2.12), (1.085, 1.85), (1.10, 1.45), (1.095, 1.12)]; fine = []
    for p, q in zip(prof, prof[1:]): fine += [p, ((p[0] + q[0]) / 2, (p[1] + q[1]) / 2)]
    fine.append(prof[-1]); m = 40; zs = [-1.0 + 4.2 * i / m for i in range(m + 1)]; vs, fs, uv, cs = [], [], [], []; cc = (.80, .80, .64)
    for i, z in enumerate(zs):
        hoop = abs(math.sin(math.pi * (z + 1.0) / 1.05)); sag = .045 * hoop ** 1.4
        for k, (px, py) in enumerate(fine): e = st(1.3, 1.1, py); f = .012 * mn.noise(V3((px * 3, py * 3, z * 2.2))) + .016 * math.sin(z * 15 + px) * e + .010 * mn.noise(V3((px * 9, py * 9, z * 7))); up = st(1.9, 2.4, py); vs.append(V3((px * (1 - sag * .55 * (1 - up)) + f * (1 if px > 0 else -1) * (1 - up), py - sag * up + f * up - e * .03 * abs(math.sin(z * 7.5)), z)))
    w = len(fine)
    for i in range(m):
        for k in range(w - 1): f = [i * w + k, i * w + k + 1, (i + 1) * w + k + 1, (i + 1) * w + k]; fs.append(f[::-1]); fs.append(f); q = [(vs[j].z, k_ * .13) for j, k_ in zip(f, (k, k + 1, k + 1, k))]; uv += [q[::-1], q]; t = shade(cc, 1 + .18 * mn.noise(V3((i * .3, k * .5, 2)))); cs += [t, shade(t, .45)]
    P.add(vs, fs, uv, cs, 'hessian'); front = [vs[k] for k in range(w)]; P.add(front, [tuple(range(w))], [[(p.x, p.y) for p in front]], shade(cc, .8), 'hessian')
    for z in (-.95, .05, 1.1, 2.15, 3.15): tube(P, [(p[0] * .985, p[1] - .025, z) for p in prof], .014, 'dark', dk, 5)
    for s in (-1, 1):   # flap tied back
        vs, fs = [], []
        for i in range(7):
            for j in range(9): u, v = i / 6, j / 8; vs.append(V3((s * (1.06 - u * (.26 + .30 * st(.25, 0, v))), 2.36 - v * 1.2 - .1 * u * (1 - v), 3.21 + .035 * math.sin(u * 9 + v * 2) * (.4 + v))))
        for i in range(6):
            for j in range(8): f = [i * 9 + j, i * 9 + j + 1, (i + 1) * 9 + j + 1, (i + 1) * 9 + j]; fs += [f, f[::-1]]
        P.add(vs, fs, [[(vs[k].x, vs[k].y) for k in f] for f in fs], shade(cc, .85), 'hessian')
    [quad(P, (-.95, .8 + a, 3.17 - .001), (.95, .8 + a, 3.17 - .001), (.95, .81 + a, 3.17), (-.95, .81 + a, 3.17), 'dark', dk) for a in (.6,)]
    for i in range(3): box(P, -.55 + .55 * i, .79, 2.55 - .2 * (i % 2), .5, .42, .62, 'wood', tint(.66), .01)

def tower():
    P = Piece('tower'); TH = 4.6; y = lambda x, z: TH + 2.36 - z * math.tan(math.radians(5))
    for a in (-1.35, 1.35):
        for b in (-1.35, 1.35): box(P, a, -.2, b, .20, y(a, b) + .12, .20, 'wood', tint(.76, .08), .014); box(P, a, -.12, b, .5, .2, .5, 'concrete', (.55, .54, .52), .03)
    for s in (-1, 1):
        for lo, hi in ((.35, 2.3), (2.45, 4.3)):
            board(P, (s * 1.47, lo, -1.4), (s * 1.47, hi, 1.4), .13, .035, (s, 0, 0), tint(.7), (1.5,)); board(P, (s * 1.435, lo, 1.4), (s * 1.435, hi, -1.4), .13, .035, (s, 0, 0), tint(.7), (1.5,)); board(P, (-1.4, lo, s * 1.47), (1.4, hi, s * 1.47), .13, .035, (0, 0, s), tint(.7), (1.5,)); board(P, (1.4, lo, s * 1.435), (-1.4, hi, s * 1.435), .13, .035, (0, 0, s), tint(.7), (1.5,))
        board(P, (s * 1.35, TH - .24, -1.62), (s * 1.35, TH - .24, 1.62), .10, .18, (0, 1, 0), tint(.66), (1.6,))
    for i in range(6): z = -1.4 + 2.8 * i / 5; board(P, (-1.55, TH - .10, z), (1.55, TH - .10, z), .06, .12, (0, 0, 1), tint(.64), (1.5,))
    for i in range(16): board(P, (-1.55 + .194 * (i + .5), TH - .02, -1.55), (-1.55 + .194 * (i + .5), TH - .02, 1.55), .19, .036, (0, 1, 0), tint(.76), (.3, 1.5, 2.8))
    H = TH + .95
    def rail(axis, at, side, a, b): clad(P, axis, at + side * .02, side, a, b, TH - .22, H - .02, base=.8); clad(P, axis, at - side * .02, -side, a, b, TH, H - .02, base=.8); p = (lambda u: (u, H, at)) if axis == 'x' else (lambda u: (at, H, u)); board(P, p(a), p(b), .16, .035, (0, 1, 0), tint(.7), (1.5,))
    rail('z', -1.45, -1, -1.5, 1.5); rail('x', -1.45, -1, -1.4, 1.4); rail('x', 1.45, 1, -1.4, 1.4); rail('z', 1.45, 1, -1.45, -.45)
    for x in (-1.35, 1.35): board(P, (x, y(x, 1.8) - .13, 1.8), (x, y(x, -1.8) - .13, -1.8), .08, .14, (0, 1, 0), tint(.66), (1.8,))
    for i in range(5): z = -1.7 + 3.4 * i / 4; board(P, (-1.8, y(0, z) - .045, z), (1.8, y(0, z) - .045, z), .06, .06, (0, 1, 0), tint(.64))
    roof(P, -1.85, 1.85, -1.85, 1.85, y, GREEN, .20, 21., .14)
    # A stool, a flask and a blanket over the rail
    lathe(P, [(.16, TH + .42), (.165, TH + .46)], (-.95, 0, .95), 'wood', tint(.7), seg=14); [rod(P, (-.95 + .13 * math.cos(a), TH, .95 + .13 * math.sin(a)), (-.95 + .09 * math.cos(a), TH + .43, .95 + .09 * math.sin(a)), .018, 'wood', tint(.6), 6) for a in (.4, 2.5, 4.6)]; lathe(P, [(.045, TH), (.05, TH + .02), (.05, TH + .22), (.03, TH + .25), (.034, TH + .30)], (-1.2, 0, .55), 'metal', (.5, .55, .5), seg=12)
    vs, fs = [], []
    for i in range(13):
        for j in range(17): u = i / 12 - .5; v = j / 16; d = (v - .42) * .95; fold = .012 * math.sin(u * 22 + v * 3); vs.append(V3((-.1 + u * .9 + .02 * math.sin(v * 6), H + .025 - max(0, abs(d) - .09), 1.45 + max(-.105, min(.105, d)) + (fold if abs(d) > .09 else 0) * (1 if d > 0 else -1) + (.02 if d > 0 else -.02) * st(.06, .11, abs(d)))))
    for i in range(12):
        for j in range(16): f = [i * 17 + j, i * 17 + j + 1, (i + 1) * 17 + j + 1, (i + 1) * 17 + j]; fs += [f, f[::-1]]
    P.add(vs, fs, [[(vs[k].x, vs[k].y + vs[k].z) for k in f] for f in fs], (.55, .53, .46), 'wool')

def bag(P, x, y, z, a, l=.54, h=.235, d=.33):
    """A filled sack, flattened by the ones on top, its mouth folded under at one end."""
    n, m = 10, 7; vs, fs, uv = [], [], []; s = rnd.random() * 50; R = Matrix.Rotation(a, 3, 'Y'); t = tint(1., .10, .05); w1, w2 = rnd.uniform(-.02, .02), rnd.uniform(-.015, .015)
    for i in range(n + 1):
        u = -1 + 2 * i / n; e = max(.0, 1 - abs(u) ** 3.6) ** .42
        for k in range(m):
            q = 2 * math.pi * k / m; cy, cz = math.sin(q), math.cos(q); py = math.copysign(abs(cy) ** .62, cy) * h / 2 * (e * .92 + .08); pz = math.copysign(abs(cz) ** .72, cz) * d / 2 * (e * .8 + .2); p = V3((u * l / 2, py, pz)); b = mn.noise(p * 7 + V3((s, 0, 0))) * .022 + mn.noise(p * 17 + V3((0, s, 0))) * .008; p += V3((0, cy, cz)) * b; p.y += w1 * u * u; p.z += w2 * u; vs.append(R @ p + V3((x, y + h / 2, z)))
    for i in range(n):
        for k in range(m): j = (k + 1) % m; f = [i * m + k, i * m + j, (i + 1) * m + j, (i + 1) * m + k]; fs.append(f[::-1]); uv.append([((i + (q > 1)) * l / n + s, (k + (q in (1, 2))) * .1) for q in range(4)][::-1])
    fs += [[k for k in range(m)], [n * m + k for k in range(m)][::-1]]; uv += [[(0, 0)] * m] * 2; P.add(vs, fs, uv, t, 'hessian')
def bags():
    P = Piece('bags')   # 2.6 long, 0.66 high, 0.62 deep
    for r, (n, off) in enumerate(((5, 0), (5, .1), (4, 0), (4, 0))):
        if r == 3: continue
        for row in (-1, 1):
            for i in range(n): x = -1.3 + 2.6 * (i + .5) / 5 + (.26 if r == 1 else 0) * (1 if i < n - 1 or r != 1 else .1) + (.26 if r == 2 else 0); (abs(x) < 1.18) and bag(P, x, .212 * r, row * (.158 - .008 * r), rnd.uniform(-.07, .07) + (0 if rnd.random() < .5 else math.pi))
    snow(P, -1.4, 1.4, -.4, .4, .05, .075, .45, .4, 2., .72, .008)
def tblock():
    P = Piece('tblock'); prof = [(-.25, 0), (-.25, .16), (-.215, .30), (-.205, .90), (-.175, .95), (.175, .95), (.205, .90), (.215, .30), (.25, .16), (.25, 0)]; xs = [-1.3, -1.27, -.7, -.2, .3, .8, 1.27, 1.3]; c = (.80, .79, .75); vs, fs, uv, cs = [], [], [], []
    for i, x in enumerate(xs):
        k = .96 if i in (0, len(xs) - 1) else 1
        for z, y in prof: b = .010 * mn.noise(V3((x * 4, y * 4, z * 4 + 3))); vs.append(V3((x, y * (k if y > .5 else 1) + (b if y > .5 else 0), z * k + b)))
    m = len(prof)
    for i in range(len(xs) - 1):
        for k in range(m - 1): f = [i * m + k, (i + 1) * m + k, (i + 1) * m + k + 1, i * m + k + 1]; fs.append(f[::-1]); uv.append([(vs[q].x, vs[q].y + abs(vs[q].z)) for q in f[::-1]]); cs.append(shade(c, .78 if prof[k][1] < .1 or prof[k + 1][1] < .1 else 1))
    fs += [tuple(range(m)), tuple(range(len(vs) - 1, len(vs) - m - 1, -1))]; uv += [[(vs[q].z, vs[q].y) for q in f] for f in fs[-2:]]; cs += [shade(c, .95)] * 2
    for i, f in enumerate(fs):   # every face looks away from the middle
        a, b, d = (vs[f[0]], vs[f[len(f) // 3]], vs[f[2 * len(f) // 3]]); mid = sum((vs[q] for q in f), V3()) / len(f)
        if (b - a).cross(d - a).dot(mid - V3((mid.x * .9 if len(f) == 4 else 0, .45, 0))) < 0: fs[i] = tuple(f)[::-1]; uv[i] = uv[i][::-1]
    P.add(vs, fs, uv, cs, 'concrete')
    for s in (-1, 1): tube(P, [(s * .7 - .06, .93, 0), (s * .7 - .055, 1.02, 0), (s * .7 + .055, 1.02, 0), (s * .7 + .06, .93, 0)], .010, 'rust', (.5, .4, .32), 6); box(P, s * .62, -.002, 0, .34, .10, .505, 'dark', (.08, .08, .08), .01)
    snow(P, -1.32, 1.32, -.24, .24, .06, .085, .6, .7, 6., .85, .01)
def crate():
    P = Piece('crate'); c = tint(.86, .02); n = 6; k = .035
    for i in range(n):
        u = -.5 + (i + .5) / n; w = 1 / n - .006
        for s in (-1, 1): board(P, (-.47, .06 + .94 * (i + .5) / n, s * (.5 - k)), (.47, .06 + .94 * (i + .5) / n, s * (.5 - k)), w * .94, .02, (0, 0, s), shade(c, rnd.uniform(.85, 1.1)), (.2, .74)); board(P, (s * (.5 - k), .06 + .94 * (i + .5) / n, -.47), (s * (.5 - k), .06 + .94 * (i + .5) / n, .47), w * .94, .02, (s, 0, 0), shade(c, rnd.uniform(.85, 1.1)), (.2, .74))
        board(P, (u, .985, -.5), (u, .985, .5), w, .026, (0, 1, 0), shade(c, rnd.uniform(.85, 1.1)), (.2, .8))
    for s in (-1, 1):
        for q in (-1, 1): board(P, (q * .445, .03, s * .49), (q * .445, .97, s * .49), .1, .022, (0, 0, s), shade(c, .92)); board(P, (s * .49, .03, q * .435), (s * .49, .97, q * .435), .1, .022, (s, 0, 0), shade(c, .92)); board(P, (-.4, .5 + q * .42, s * .491), (.4, .5 + q * .42, s * .491), .1, .022, (0, 0, s), shade(c, .95)); board(P, (s * .491, .5 + q * .42, -.4), (s * .491, .5 + q * .42, .4), .1, .022, (s, 0, 0), shade(c, .95))
        tube(P, [(s * .505, .72, -.14), (s * .53, .64, -.09), (s * .535, .62, 0), (s * .53, .64, .09), (s * .505, .72, .14)], .013, 'hessian', (.8, .72, .55), 6); [box(P, q * .3, 0, s * .4, .12, .05, .14, 'wood', shade(c, .7), .004) for q in (-1, 1)]
    snow(P, -.5, .5, -.5, .5, .07, .07, .6, .9, 9., .74, .008)
def logs(name, rows, L, axis):
    P = Piece(name); r = .18; y = 0
    for w in rows:
        n = max(1, round(w / (2 * r)))
        for i in range(n):
            q = (i - (n - 1) / 2) * (w / n); rr = r * rnd.uniform(.9, 1.02); j = rnd.uniform(-.09, .09); a, b = -L / 2 + j, L / 2 + j; seg = 11; rings = [(rr * .96, 0), (rr, .02), (rr * rnd.uniform(.95, 1.02), L * .33), (rr * rnd.uniform(.95, 1.02), L * .66), (rr * .95, L - .02), (rr * .91, L)]; bark = shade((.50, .42, .36), rnd.uniform(.8, 1.15)); at, ax = ((a, y + r, q), (1, 0, 0)) if axis == 'x' else ((q, y + r, a), (0, 0, 1)); lathe(P, rings, at, 'wood', bark, ax, seg, False, .05, rnd.random())
            for e, s in ((0, -1), (L, 1)): o = V3(at) + V3(ax) * e; vs = [o] + [o + (V3((0, math.sin(t), math.cos(t))) if axis == 'x' else V3((math.cos(t), math.sin(t), 0))) * rr * .95 for t in np.linspace(0, 2 * math.pi, seg + 1)]; f = [(0, k, k + 1) if (s > 0) == (axis != 'x') else (0, k + 1, k) for k in range(1, seg + 1)]; P.add(vs, f, [[(.03 * k, .2), (.03 * k + .03, 0), (.03 * k, 0)] for k in range(seg)], shade((1., .86, .66), rnd.uniform(.8, 1)), 'wood')
        y += .36
    X, Z = (L / 2 + .1, rows[0] / 2) if axis == 'x' else (rows[0] / 2, L / 2 + .1); snow(P, -X, X, -Z, Z, .08, .12, .3, .25, 12., .9, .01)
def barrel():
    P = Piece('barrel'); top = [(.46, .42, .38)] * 4 + [(.40, .32, .26), (.30, .22, .18), (.16, .12, .10), (.10, .08, .07), (.05, .045, .04), (.04, .036, .033), (.03, .028, .026)]
    lathe(P, [(.29, 0), (.296, .015), (.292, .26), (.304, .275), (.292, .29), (.292, .55), (.304, .565), (.292, .58), (.292, .84), (.30, .86), (.284, .86), (.278, .55)], (0, 0, 0), 'rust', top, seg=28, caps=False)
    for i in range(10): a = 2 * math.pi * i / 10; o = V3((math.cos(a), 0, math.sin(a))); t = V3((-o.z, 0, o.x)); h = .12 + .05 * (i % 2); p = o * .2955 + V3((0, h, 0)); P.add([p - t * .022, p + V3((0, .022, 0)), p + t * .022, p - V3((0, .022, 0))], [(0, 1, 2, 3)], [[(0, 0)] * 4], (1., .32, .06), 'ember')
    for i in range(7): a = rnd.random() * 6.28; q = V3((math.cos(a) * .15, .66 + .04 * i, math.sin(a) * .15)); d = V3((math.cos(a + 1.7), .35, math.sin(a + 1.7))) * .2; rod(P, q - d, q + d, .032, 'wood', (.09, .075, .065), 6)
def bench():
    P = Piece('bench'); [board(P, (-.75, .405, z), (.75, .405, z), .19, .045, (0, 1, 0), tint(.72), (.3, 1.2)) for z in (-.1, .1)]
    for s in (-1, 1): [board(P, (s * .55, 0, z), (s * .55, .38, z), .17, .05, (1, 0, 0), tint(.62)) for z in (-.09, .09)]; board(P, (s * .5, .30, -.15), (s * .5, .30, .15), .1, .03, (1, 0, 0), tint(.62))
    board(P, (-.55, .18, 0), (.55, .18, 0), .1, .035, (0, 0, 1), tint(.62))
def generator():
    P = Piece('generator'); c = (.60, .62, .52)
    for z in (-.4, .4): tube(P, [(-.82, .04, z), (-.82, .70, z), (.82, .70, z), (.82, .04, z), (-.82, .04, z)], .022, 'dark', (.07, .07, .07), 8)
    for x in (-.82, .82): [rod(P, (x, y, -.4), (x, y, .4), .022, 'dark', (.07, .07, .07), 8) for y in (.04, .70)]
    box(P, -.38, .10, 0, .72, .46, .56, 'metal', c, .02); [box(P, -.38, .16 + .05 * i, .285, .56, .018, .012, 'dark', DARK, .003) for i in range(7)]; box(P, .36, .10, 0, .52, .34, .46, 'dark', (.09, .09, .09), .03); [box(P, .36, .44 + .022 * i, 0, .40, .012, .36, 'steel', (.24, .24, .23), .003) for i in range(6)]
    box(P, -.2, .60, 0, .95, .17, .46, 'metal', shade(c, 1.05), .05); lathe(P, [(.045, 0), (.05, .03), (.02, .04)], (-.45, .77, 0), 'dark', DARK, seg=12); lathe(P, [(.27, 0), (.28, .02), (.28, .08), (.10, .10)], (.64, .30, 0), 'dark', (.11, .11, .11), (1, 0, 0), 20); tube(P, [(.36, .5, -.2), (.36, .62, -.30), (.36, .95, -.30)], .028, 'rust', (.5, .42, .36), 8); lathe(P, [(.05, 0), (.055, .01), (.055, .26), (.05, .27)], (.36, .72, -.30), 'rust', (.45, .38, .33), seg=12)
    box(P, -.62, .30, .30, .20, .20, .03, 'dark', (.05, .05, .05), .006); [lathe(P, [(.028, 0), (.03, .01), (.02, .012)], (-.66 + .08 * i, .42, .315), 'steel', (.4, .4, .38), (0, 0, 1), 12) for i in range(2)]; tube(P, [(-.7, .35, .32), (-.95, .06, .5), (-1.4, .02, .7), (-2.1, .012, .6)], .012, 'dark', DARK, 6)
    snow(P, -.85, .85, -.42, .42, .06, .05, .8, .5, 17., .5, .006)
def post():
    P = Piece('post'); lathe(P, [(.095, -.2), (.09, .6), (.075, 4.18), (.066, 4.22)], (0, 0, 0), 'wood', (.66, .60, .54), seg=10); rod(P, (0, 4.06, -.05), (0, 4.10, .74), .022, 'steel', (.13, .14, .14), 8); rod(P, (0, 3.62, .07), (0, 4.07, .5), .014, 'steel', (.13, .14, .14), 6); box(P, 0, 4.30, 0, .7, .07, .07, 'wood', tint(.6), .006); board(P, (-.02, 3.9, .085), (-.02, 4.3, .06), .05, .02, (0, 0, 1), tint(.6))
    for s in (-1, 1): lathe(P, [(.012, .0), (.028, .02), (.03, .05), (.018, .06), (.028, .075), (.02, .10), (.001, .105)], (s * .29, 4.37, 0), 'steel', (.55, .56, .55), seg=10)
    rod(P, (.085, 0, .02), (.08, 4.0, .02), .012, 'dark', DARK, 6); box(P, .10, 1.35, .02, .07, .22, .14, 'metal', (.5, .52, .5), .008); lathe(P, [(.02, .0), (.19, -.10), (.20, -.105), (.02, -.02)], (0, 4.09, .70), 'metal', (.55, .58, .55), seg=16, caps=False); snow(P, -.35, .35, -.06, .8, .035, .035, .3, 4.0, 1., .8, .003)
def fence():
    P = Piece('fpost'); box(P, 0, -.2, 0, .05, 2.6, .05, 'metal', (.62, .64, .60), .006); box(P, 0, -.05, 0, .22, .10, .22, 'concrete', (.6, .6, .58), .02); rod(P, (0, 2.38, 0), (0, 2.66, .22), .014, 'metal', (.55, .57, .54), 5); [rod(P, (0, y, -.03), (0, y, .03), .012, 'steel', (.3, .3, .3), 5) for y in (.25, 1.2, 2.2)]
    P = Piece('wire')   # one span of three metres between posts, three strands of barbed wire and two plain ones that carry the mesh
    for h, z, sag in ((2.44, .05, .02), (2.54, .13, .025), (2.65, .215, .03), (2.28, 0, .01), (.06, 0, .0)):
        pts = [(-1.5 + .5 * i, h - sag * (1 - ((i - 3) / 3) ** 2), z) for i in range(7)]; tube(P, pts, .0035, 'steel', (.34, .33, .31), 3)
        if h > 2.4: [tube(P, [(x - .012, h - sag * (1 - (x / 1.5) ** 2) - .022, z - .012), (x + .012, h - sag * (1 - (x / 1.5) ** 2) + .022, z + .012)], .0025, 'steel', (.40, .39, .37), 3) for x in np.arange(-1.38, 1.45, .3)]
def bunk(name, dressed):
    P = Piece(name)   # head end at -z
    for a in (-.45, .45):
        for b in (-.96, .96): box(P, a, .0, b, .07, 1.62, .07, 'wood', tint(.74), .006)
        for y in (.40, 1.33): board(P, (a * .98, y, -.96), (a * .98, y, .96), .13, .035, (1 if a > 0 else -1, 0, 0), tint(.76), (.4, 1.5))
    for b in (-.96, .96): [board(P, (-.45, y, b), (.45, y, b), .13, .035, (0, 0, 1 if b > 0 else -1), tint(.76)) for y in (.40, 1.33)]; board(P, (-.45, 1.56, b), (.45, 1.56, b), .08, .03, (0, 0, 1 if b > 0 else -1), tint(.7))
    for y in (.43, 1.36): [board(P, (-.44, y, -.85 + .283 * i), (.44, y, -.85 + .283 * i), .12, .02, (0, -1, 0), tint(.66)) for i in range(7)]
    def soft(x, y, z, w, h, d, mat, col, puff=.02, sag=0.):
        n, m = 9, 15; top = lambda i, j: (y + h - puff * 1.4 * (abs(2 * i / n - 1) ** 4 + abs(2 * j / m - 1) ** 6) + puff * mn.noise(V3((i * .7 + x, y * 5, j * .6))) - sag * math.sin(math.pi * i / n) * math.sin(math.pi * j / m)); vs, fs = [], []
        for i in range(n + 1):
            for j in range(m + 1): vs.append(V3((x - w / 2 + w * i / n, top(i, j), z - d / 2 + d * j / m)))
        for i in range(n):
            for j in range(m): k = m + 1; fs.append([i * k + j, i * k + j + 1, (i + 1) * k + j + 1, (i + 1) * k + j])
        ring = [(i, 0) for i in range(n)] + [(n, j) for j in range(m)] + [(i, m) for i in range(n, 0, -1)] + [(0, j) for j in range(m, 0, -1)]; b = len(vs); R = len(ring)
        for lev, o in ((.55, .012), (.0, -.004)): vs += [V3((v.x + math.copysign(o, v.x - x) * (i in (0, n)), y + h * lev * .8, v.z + math.copysign(o, v.z - z) * (j in (0, m)))) for i, j in ring for v in (vs[i * (m + 1) + j],)]
        for q in range(R): a_, b_ = ring[q], ring[(q + 1) % R]; q2 = (q + 1) % R; fs += [[a_[0] * (m + 1) + a_[1], b_[0] * (m + 1) + b_[1], b + q2, b + q], [b + q, b + q2, b + R + q2, b + R + q]]
        P.add(vs, fs, [[(vs[k].x + vs[k].y, vs[k].z + vs[k].y) for k in f] for f in fs], col, mat)
    for y, full in ((.45, dressed), (1.38, True)):
        soft(0, y, 0, .86, .16, 1.88, 'hessian', (.86, .80, .68), .012, .012); soft(0, y + .15, -.72, .58, .10, .34, 'cloth', (.80, .80, .76), .03)
        if full: c = (.50, .52, .46) if y < 1 else (.52, .44, .36); (soft(0, y + .13, .28, .90, .06, 1.34, 'wool', c, .014) if y < 1 else soft(0, y + .15, .66, .66, .13, .40, 'wool', c, .02))
def furniture():
    P = Piece('table'); [board(P, (-.8, .70, -.4 + .16 * (i + .5)), (.8, .70, -.4 + .16 * (i + .5)), .157, .035, (0, 1, 0), tint(.80), (.3, 1.3)) for i in range(5)]; [box(P, a * .7, 0, b * .31, .07, .68, .07, 'wood', tint(.7), .006) for a in (-1, 1) for b in (-1, 1)]; [board(P, (-.7, .62, b * .31), (.7, .62, b * .31), .11, .03, (0, 0, b), tint(.7)) for b in (-1, 1)]
    for x, z, c in ((-.45, .12, (.55, .58, .56)), (.1, -.18, (.4, .46, .5)), (.42, .16, (.6, .55, .48))): lathe(P, [(.036, .72), (.041, .725), (.041, .81), (.038, .812), (.036, .73), (.001, .728)], (x, 0, z), 'steel', c, seg=14, caps=False); tube(P, [(x + .04, .795, z), (x + .068, .785, z), (x + .068, .75, z), (x + .04, .738, z)], .005, 'steel', c, 5)
    lathe(P, [(.07, .72), (.075, .735), (.07, .77), (.03, .78), (.045, .80), (.05, .86), (.045, .92), (.03, .935), (.035, .95), (.001, .965)], (-.05, 0, .2), 'metal', (.55, .5, .4), seg=14); tube(P, [(-.1, .93, .2), (-.12, 1.02, .2), (-.05, 1.07, .2), (.02, 1.02, .2), (0, .93, .2)], .004, 'dark', DARK, 5); lathe(P, [(.001, .722), (.09, .722), (.115, .735), (.118, .74), (.09, .728), (.001, .727)], (.5, 0, -.2), 'steel', (.45, .46, .46), seg=18, caps=False); box(P, -.55, .72, -.2, .20, .02, .28, 'cloth', (.8, .78, .7), .004, Matrix.Rotation(.3, 3, 'Y')); box(P, -.55, .74, -.2, .15, .03, .21, 'leather', (.6, .5, .45), .004, Matrix.Rotation(.1, 3, 'Y'))
    P = Piece('lockers')   # three tall doors looking to +x
    box(P, -.01, .06, 0, .66, 1.84, 1.40, 'metal', (.58, .62, .60), .008); box(P, 0, 0, 0, .6, .07, 1.34, 'dark', DARK, .004)
    for i in range(3): z = -.465 + .465 * i; box(P, .328, .10, z, .02, 1.75, .45, 'metal', shade((.62, .66, .64), rnd.uniform(.85, 1.08)), .005); [box(P, .34, 1.55 + .035 * k, z, .008, .012, .22, 'dark', DARK, .002) for k in range(4)]; [box(P, .34, .25 + .035 * k, z, .008, .012, .22, 'dark', DARK, .002) for k in range(3)]; box(P, .345, .98, z + .16, .02, .11, .025, 'steel', (.3, .3, .3), .004)
    box(P, -.05, 1.9, -.3, .4, .22, .45, 'wood', tint(.7), .008); jerrycan(P, .05, 1.9, .42, .2)
    P = Piece('desk'); [board(P, (-1.1, .72, -.4 + .16 * (i + .5)), (1.1, .72, -.4 + .16 * (i + .5)), .157, .035, (0, 1, 0), tint(.76), (.3, 1.9)) for i in range(5)]; box(P, -.8, 0, .0, .5, .70, .68, 'wood', tint(.66), .008); [box(P, -.8, .05 + .215 * i, .345, .44, .19, .02, 'wood', tint(.74), .004) for i in range(3)]; [rod(P, (-.85, .15 + .215 * i, .365), (-.75, .15 + .215 * i, .365), .008, 'steel', (.3, .3, .3), 6) for i in range(3)]; [box(P, 1.02, 0, z, .07, .70, .07, 'wood', tint(.66), .006) for z in (-.32, .32)]
    # The set: two grey boxes with dials, a handset on its cradle, a pad and a lamp
    box(P, .42, .74, -.14, .52, .30, .34, 'metal', (.55, .58, .52), .012); box(P, .42, 1.045, -.14, .46, .13, .30, 'metal', (.48, .50, .46), .01); [lathe(P, [(.030, 0), (.030, .018), (.022, .024), (.001, .025)], (.24 + .12 * i, .83, .03), 'dark', DARK, (0, 0, 1), 14) for i in range(4)]; [lathe(P, [(.045, 0), (.047, .006), (.040, .008)], (.30 + .22 * i, .95, .031), 'steel', (.62, .62, .56), (0, 0, 1), 18) for i in range(2)]; box(P, .42, 1.07, .012, .30, .06, .006, 'steel', (.7, .62, .4), .002); box(P, .0, .74, .1, .07, .035, .2, 'dark', DARK, .015); [box(P, .0, .765, z, .06, .04, .05, 'dark', DARK, .015) for z in (.02, .18)]; tube(P, [(.0, .75, .2), (.08, .745, .28), (.18, .745, .2), (.24, .77, .04)], .005, 'dark', DARK, 5)
    box(P, -.35, .738, .08, .21, .012, .30, 'cloth', (.95, .93, .85), .003, Matrix.Rotation(-.15, 3, 'Y')); box(P, -.7, .738, -.1, .32, .05, .24, 'cloth', (.7, .66, .56), .006, Matrix.Rotation(.2, 3, 'Y')); lathe(P, [(.07, .74), (.072, .755), (.012, .765), (.010, 1.0)], (-.12, 0, -.22), 'dark', DARK, seg=14); lathe(P, [(.02, .06), (.085, 0), (.09, .004), (.025, .066)], (-.09, .97, -.18), 'metal', (.5, .6, .5), (-.3, 1, -.4), 16, False)
    for z in (.62,): lathe(P, [(.17, .43), (.175, .46), (.001, .47)], (.3, 0, z), 'wood', tint(.7), seg=16); [rod(P, (.3 + .14 * math.cos(a), 0, z + .14 * math.sin(a)), (.3 + .1 * math.cos(a), .44, z + .1 * math.sin(a)), .017, 'wood', tint(.6), 6) for a in (.4, 2., 3.5, 5.1)]
    P = Piece('cabinet'); box(P, 0, .04, 0, .90, 1.76, .56, 'metal', (.55, .56, .50), .01); [box(P, s * .22, .10, .287, .42, 1.64, .016, 'metal', shade((.60, .61, .55), rnd.uniform(.9, 1.05)), .005) for s in (-1, 1)]; [rod(P, (s * .05, .9, .315), (s * .05, 1.05, .315), .009, 'steel', (.35, .35, .35), 6) for s in (-1, 1)]; [box(P, -.25 + .25 * i, 1.8, 0, .2, .07 + .03 * i, .3, 'cloth', (.6 - .1 * i, .55, .45), .006, Matrix.Rotation(.1 * i, 3, 'Y')) for i in range(3)]
def gate():
    P = Piece('pillar'); box(P, 0, -.2, 0, .40, 2.8, .40, 'concrete', (.80, .79, .74), .035); box(P, 0, 2.58, 0, .50, .09, .50, 'concrete', (.74, .73, .69), .02); box(P, 0, -.15, 0, .56, .25, .56, 'concrete', (.6, .6, .57), .03); [box(P, 0, y, .21, .1, .08, .04, 'rust', (.45, .36, .3), .006) for y in (.5, 1.9)]; snow(P, -.27, .27, -.27, .27, .05, .10, .7, 2.0, 3., 1., .008)
    P = Piece('arm')   # pivot at the origin, 0.99 up; the pole reaches to +x
    for i in range(10): a, b = -.1 + .42 * i, -.1 + .42 * (i + 1); rod(P, (a, .99, 0), (b, .99, 0), .052 - .0018 * i, 'metal' if i % 2 else 'steel', (.95, .20, .12) if i % 2 else (.62, .60, .55), 10, .052 - .0018 * (i + 1))
    box(P, 0, -.1, .06, .20, 1.24, .12, 'metal', (.52, .55, .50), .012); box(P, -.45, .82, 0, .36, .34, .28, 'concrete', (.66, .66, .62), .03); rod(P, (-.6, .99, 0), (0, .99, 0), .045, 'steel', (.2, .2, .2), 10); rod(P, (0, .99, -.09), (0, .99, .15), .03, 'steel', (.24, .24, .24), 10); rod(P, (4.02, 0, 0), (4.02, .93, 0), .022, 'steel', (.3, .3, .3), 8); tube(P, [(3.96, .99, 0), (3.96, .92, .06), (4.08, .92, .06), (4.08, .99, 0)], .010, 'steel', (.3, .3, .3), 6); snow(P, -.65, 4.1, -.16, .16, .05, .035, .35, .8, 7., .7, .002)

barracks(); door(); watchroom(); shed(); truck(); tower(); bags(); tblock(); crate(); logs('logs', (2.0, 1.6, 1.1), 4.6, 'x'); logs('logs_low', (1.8, 1.3), 4.4, 'z'); barrel(); bench(); generator(); post(); fence(); bunk('bunk', True); bunk('bunk_bare', False); furniture(); gate()

# ---- Corner shade, normals, and a compact file ----
RAYS = []
for i in range(20): a = i * 2.399963; r = math.sqrt((i + .5) / 20); RAYS.append((r * math.cos(a), r * math.sin(a), math.sqrt(1 - r * r)))
def finish(P):
    T = tree(P); reach = 1.1 if P.name in ('barracks', 'watchroom', 'shed', 'tower') else .55; tiny = P.name == 'wire'; g = [V3(r) for r in RAYS]
    me = bpy.data.meshes.new(P.name); me.from_pydata([tuple(v) for v in P.v], [], P.f); ob = bpy.data.objects.new(P.name, me); bpy.context.scene.collection.objects.link(ob); bpy.context.view_layer.objects.active = ob; ob.select_set(True)
    me.shade_smooth(); bpy.ops.object.shade_smooth_by_angle(angle=.68); ob.select_set(False); nor = [V3(n.vector) for n in me.corner_normals]; groups = {}; at = 0
    for i, f in enumerate(P.f):
        pts = [P.v[k] for k in f]; fn = me.polygons[i].normal; c = sum(pts, V3()) / len(pts); two = P.m[i] in ('cloth', 'wool'); col = P.c[i]; cols = []
        q = V3((0, 0, 1)).rotation_difference(fn)
        for k, p in enumerate(pts):
            if tiny or P.m[i] == 'ember': cols.append((*col, 1)); continue
            o = p + (c - p) * min(.12, .012 / max(.001, (c - p).length)) + fn * .008; s = 0.
            for r in g:
                d = q @ r; h = T.ray_cast(o, d, reach)
                if h[0] is not None: s += 1 - h[3] / reach * .8
                elif o.y + d.y * reach < -.01 and d.y < 0: s += .55   # the ground below
            a = 1 - s / len(g); a = .20 + .80 * a ** 1.15; a = min(1, a * 1.04); cols.append((col[0] * a, col[1] * a, col[2] * a, 1))
        n = len(f); G = groups.setdefault(P.m[i], [])
        for k in range(1, n - 1):
            for j in (0, k, k + 1): v = pts[j]; w = nor[at + j]; G.append((v.x, v.y, v.z, w.x, w.y, w.z, P.uv[i][j][0], P.uv[i][j][1], *cols[j]))
        at += n
    return groups
buf, views, acc, meshes, nodes, mats = bytearray(), [], [], [], [], []
def view(b, target): global buf; buf += b'\0' * (-len(buf) % 4); views.append({'buffer': 0, 'byteOffset': len(buf), 'byteLength': len(b), 'target': target}); buf += b; return len(views) - 1
total = 0
for P in made.values():
    prims = []; tris = 0
    for mat, rows in finish(P).items():
        A = np.array(rows, np.float32); key = np.round(A * np.array([4000] * 3 + [90] * 3 + [2000] * 2 + [200] * 4, np.float32)).astype(np.int64); _, first, inv = np.unique(key, axis=0, return_index=True, return_inverse=True); U = A[first]; inv = inv.reshape(-1); n = len(U); tris += len(inv) // 3
        if mat not in mats: mats.append(mat)
        pos = U[:, :3].astype('<f4'); N = np.zeros((n, 4), np.int8); N[:, :3] = np.round(U[:, 3:6] * 127); uv = U[:, 6:8].astype('<f4'); C = np.round(np.clip(U[:, 8:12], 0, 1) * 255).astype(np.uint8); ix = inv.astype('<u2' if n < 65535 else '<u4'); a = {}
        for sem, d, ct, ty, norm in (('POSITION', pos, 5126, 'VEC3', False), ('NORMAL', N, 5120, 'VEC3', True), ('TEXCOORD_0', uv, 5126, 'VEC2', False), ('COLOR_0', C, 5121, 'VEC4', True)):
            v = view(d.tobytes(), 34962); (views[v].update(byteStride=4) if sem == 'NORMAL' else None); q = {'bufferView': v, 'componentType': ct, 'count': n, 'type': ty}; norm and q.update(normalized=True); sem == 'POSITION' and q.update(min=pos.min(0).tolist(), max=pos.max(0).tolist()); acc.append(q); a[sem] = len(acc) - 1
        acc.append({'bufferView': view(ix.tobytes(), 34963), 'componentType': 5123 if ix.dtype == np.dtype('<u2') else 5125, 'count': len(ix), 'type': 'SCALAR'}); prims.append({'attributes': a, 'indices': len(acc) - 1, 'material': mats.index(mat)})
    meshes.append({'name': P.name, 'primitives': prims}); nodes.append({'name': P.name, 'mesh': len(meshes) - 1}); total += tris; print('PIECE', P.name.ljust(10), str(tris).rjust(6), 'tris', [mats[p['material']] for p in prims])
J = {'asset': {'version': '2.0', 'generator': 'tools/blender/outpost.py'}, 'extensionsUsed': ['KHR_mesh_quantization'], 'extensionsRequired': ['KHR_mesh_quantization'], 'scene': 0, 'scenes': [{'nodes': list(range(len(nodes)))}], 'nodes': nodes, 'meshes': meshes, 'materials': [{'name': m} for m in mats], 'accessors': acc, 'bufferViews': views, 'buffers': [{'byteLength': len(buf)}]}
j = json.dumps(J, separators=(',', ':')).encode(); j += b' ' * (-len(j) % 4); buf += b'\0' * (-len(buf) % 4)
open(OUT, 'wb').write(struct.pack('<III', 0x46546C67, 2, 28 + len(j) + len(buf)) + struct.pack('<II', len(j), 0x4E4F534A) + j + struct.pack('<II', len(buf), 0x004E4942) + bytes(buf)); print('OUTPOST', total, 'tris', round(os.path.getsize(OUT) / 1e6, 2), 'MB', mats)
