"""Shared by every building script: planks, boxes, turned parts, roofing, snow, baked corner shade and a compact file.
Game axes everywhere: x right, y up, z towards the viewer. Texture space is metres. Colour carries tint and baked corner shade."""
import bpy, bmesh, os, math, random, json, struct
import numpy as np
from mathutils import Vector, Matrix, noise as mn
from mathutils.bvhtree import BVHTree
rnd = random.Random(11); V3 = Vector; made = {}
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
            q = [pt(u0, min(p, T(u0))), pt(u1, min(p, T(u1))), pt(u1, min(r, T(u1)) if r is not None else T(u1)), pt(u0, min(r, T(u0)) if r is not None else T(u0))]; q = q if (side > 0) == (axis == 'x') else q[::-1]; quad(P, *q, mat, col)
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

# ---- Corner shade, normals, and a compact file ----
RAYS = []
for i in range(20): a = i * 2.399963; r = math.sqrt((i + .5) / 20); RAYS.append((r * math.cos(a), r * math.sin(a), math.sqrt(1 - r * r)))
def finish(P, big=()):
    T = tree(P); reach = 1.1 if P.name in big else .55; tiny = P.name == 'wire'; g = [V3(r) for r in RAYS]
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
def save(OUT, big=()):
    """Writes every piece made so far. Pieces named in `big` get their shade from farther around."""
    buf, views, acc, meshes, nodes, mats = bytearray(), [], [], [], [], []
    def view(b, target): buf.extend(b'\0' * (-len(buf) % 4)); views.append({'buffer': 0, 'byteOffset': len(buf), 'byteLength': len(b), 'target': target}); buf.extend(b); return len(views) - 1
    total = 0
    for P in made.values():
        prims = []; tris = 0
        for mat, rows in finish(P, big).items():
            A = np.array(rows, np.float32); key = np.round(A * np.array([4000] * 3 + [90] * 3 + [2000] * 2 + [200] * 4, np.float32)).astype(np.int64); _, first, inv = np.unique(key, axis=0, return_index=True, return_inverse=True); U = A[first]; inv = inv.reshape(-1); n = len(U); tris += len(inv) // 3
            if mat not in mats: mats.append(mat)
            pos = U[:, :3].astype('<f4'); N = np.zeros((n, 4), np.int8); N[:, :3] = np.round(U[:, 3:6] * 127); uv = U[:, 6:8].astype('<f4'); C = np.round(np.clip(U[:, 8:12], 0, 1) * 255).astype(np.uint8); ix = inv.astype('<u2' if n < 65535 else '<u4'); a = {}
            for sem, d, ct, ty, norm in (('POSITION', pos, 5126, 'VEC3', False), ('NORMAL', N, 5120, 'VEC3', True), ('TEXCOORD_0', uv, 5126, 'VEC2', False), ('COLOR_0', C, 5121, 'VEC4', True)):
                v = view(d.tobytes(), 34962); (views[v].update(byteStride=4) if sem == 'NORMAL' else None); q = {'bufferView': v, 'componentType': ct, 'count': n, 'type': ty}; norm and q.update(normalized=True); sem == 'POSITION' and q.update(min=pos.min(0).tolist(), max=pos.max(0).tolist()); acc.append(q); a[sem] = len(acc) - 1
            acc.append({'bufferView': view(ix.tobytes(), 34963), 'componentType': 5123 if ix.dtype == np.dtype('<u2') else 5125, 'count': len(ix), 'type': 'SCALAR'}); prims.append({'attributes': a, 'indices': len(acc) - 1, 'material': mats.index(mat)})
        meshes.append({'name': P.name, 'primitives': prims}); nodes.append({'name': P.name, 'mesh': len(meshes) - 1}); total += tris; print('PIECE', P.name.ljust(10), str(tris).rjust(6), 'tris', [mats[p['material']] for p in prims])
    J = {'asset': {'version': '2.0', 'generator': 'tools/blender'}, 'extensionsUsed': ['KHR_mesh_quantization'], 'extensionsRequired': ['KHR_mesh_quantization'], 'scene': 0, 'scenes': [{'nodes': list(range(len(nodes)))}], 'nodes': nodes, 'meshes': meshes, 'materials': [{'name': m} for m in mats], 'accessors': acc, 'bufferViews': views, 'buffers': [{'byteLength': len(buf)}]}
    j = json.dumps(J, separators=(',', ':')).encode(); j += b' ' * (-len(j) % 4); buf += b'\0' * (-len(buf) % 4)
    open(OUT, 'wb').write(struct.pack('<III', 0x46546C67, 2, 28 + len(j) + len(buf)) + struct.pack('<II', len(j), 0x4E4F534A) + j + struct.pack('<II', len(buf), 0x004E4942) + bytes(buf)); print(os.path.basename(OUT), total, 'tris', round(os.path.getsize(OUT) / 1e6, 2), 'MB', mats)
