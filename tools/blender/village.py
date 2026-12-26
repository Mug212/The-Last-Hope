"""Houses and yard things of the highland village outside the outpost. Writes assets/props/village.glb
blender -b --factory-startup --python tools/blender/village.py
Original houses in the manner of high wooded valleys: rubble stone below, dark timber above, tin or shingle on top. Fronts look to +z. Walls go below the ground, so they can stand on a slope.
The building tools are in kit.py. Collision boxes in tools/levels/outpost.py follow the sizes given at each house."""
import os, sys; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from kit import *
STONE, BRICK, DARKW, BROWN, TEAL, TIN, RUSTY = (.80, .77, .70), (.90, .84, .78), .40, .56, (.20, .62, .64), (.60, .64, .66), (.56, .38, .28)
at_ = lambda axis, at, side: (lambda u, y, o: (u, y, at + side * o)) if axis == 'x' else (lambda u, y, o: (at + side * o, y, u))
way = lambda axis, side: (0, 0, side) if axis == 'x' else (side, 0, 0)

def face(P, axis, at, side, a, b, y0, top, holes, mat, col): flat_wall(P, axis, at, side, a, b, y0, top, holes, mat, col)
def shell(P, hx, hz, y0, y1, holes, mat, col, gable=None):
    """Four outer faces. holes: {'S','N','E','W'}. gable: top of the end walls as a function of z."""
    for ax, at, s, k, w in (('x', hz, 1, 'S', hx), ('x', -hz, -1, 'N', hx), ('z', hx, 1, 'E', hz), ('z', -hx, -1, 'W', hz)): face(P, ax, at, s, -w, w, y0, gable if gable and ax == 'z' else y1, holes.get(k, ()), mat, col)
def planks(P, axis, at, side, a, b, y0, top, holes=(), step=.2, base=.45, spread=.16):
    """Boards lying one over another, with a dark wall behind them."""
    pt, out = at_(axis, at, side), way(axis, side); T = top if callable(top) else (lambda u: top); hi = max(T(a), T(b), T((a + b) / 2)); n = max(1, round((hi - y0) / step)); h = (hi - y0) / n
    face(P, axis, at, side, a, b, y0, top, holes, 'dark', (.05, .042, .035))
    for i in range(n):
        y = y0 + h * (i + .5); us = [u for u in np.linspace(a, b, 41) if T(u) > y + h * .3]
        if not us: continue
        l, r = min(us), max(us); seg = [(l, r)]
        for u0, u1, s, t in holes:
            if s - h * .3 < y < t + h * .3: seg = [q for p, e in seg for q in ((p, min(e, u0)), (max(p, u1), e)) if q[1] - q[0] > .04]
        for p, e in seg:
            while e - p > .04:   # boards of mixed length, butted
                m = e if e - p < 3.4 else p + rnd.uniform(1.6, 3.); board(P, pt(p + .003, y, .013), pt(m - .003, y, .013), h + .012, .026, out, tint(base, spread), ends=False); p = m
def logs_wall(P, axis, at, side, a, b, y0, y1, holes, d=.235, base=.62, cross=.16):
    pt = at_(axis, at, side); n = round((y1 - y0) / (d * .93)); h = (y1 - y0) / n
    for i in range(n):
        y = y0 + h * (i + .5) + (h * .5 if axis == 'z' else 0); seg = [(a - cross, b + cross)]
        for u0, u1, s, t in holes:
            if s - h * .35 < y < t + h * .35: seg = [q for p, e in seg for q in ((p, min(e, u0)), (max(p, u1), e)) if q[1] - q[0] > .08]
        c = tint(base, .12, .05)
        for p, e in seg: rod(P, pt(p, y, -d * .3), pt(e, y, -d * .3), d * .52, 'wood', c, 9, d * .5)
def gable_roof(P, hx, hz, eave, ridge, col, mat='tin', over=(.55, .7), thick=.02):
    """Ridge along x. Returns the height of the underside over z."""
    ox, oz = over; k = (ridge - eave) / hz; y = lambda x, z: ridge - abs(z) * k + .10
    if mat == 'shingle':
        rows = 9
        for s in (-1, 1):
            for r in range(rows):
                z0, z1 = (hz + oz) * r / rows - .02, (hz + oz) * (r + 1) / rows + .07; n = round((2 * hx + 2 * ox) / .26)
                for i in range(n):
                    x = -hx - ox + (2 * hx + 2 * ox) * (i + .5) / n; j = rnd.uniform(-.05, .05); lift = .05 + .012 * (i % 2)
                    board(P, (x, y(0, z0) + .01, s * z0), (x, y(0, z1 + j) + lift, s * (z1 + j)), .27, .022, (0, 1, s * k), tint(.42, .22, .05), ends=False)
        quad(P, (-hx - ox, y(0, hz + oz) - .02, hz + oz), (hx + ox, y(0, hz + oz) - .02, hz + oz), (hx + ox, y(0, 0) - .02, 0), (-hx - ox, y(0, 0) - .02, 0), 'dark', (.09, .075, .06)); quad(P, (hx + ox, y(0, hz + oz) - .02, -hz - oz), (-hx - ox, y(0, hz + oz) - .02, -hz - oz), (-hx - ox, y(0, 0) - .02, 0), (hx + ox, y(0, 0) - .02, 0), 'dark', (.09, .075, .06))
        for s in (-1, 1): quad(P, *[(x, y(0, q) - .03, z * s) for x, z, q in ((s * (-hx - ox), hz + oz, hz + oz), (s * (-hx - ox), 0, 0), (s * (hx + ox), 0, 0), (s * (hx + ox), hz + oz, hz + oz))], 'dark', (.10, .085, .07))
    else: sheet(P, -hx - ox, hx + ox, -hz - oz, hz + oz, y, mat, col, thick)
    board(P, (-hx - ox, ridge + .15, 0), (hx + ox, ridge + .15, 0), .30, .03, (0, 1, 0), col if mat != 'shingle' else tint(.4), mat='tin' if mat != 'shingle' else 'wood')
    for i in range(round(2 * hx / .9) + 1):   # rafters seen under the eaves
        x = -hx + 2 * hx * i / round(2 * hx / .9)
        for s in (-1, 1): board(P, (x, y(0, hz - .3) - .10, s * (hz - .3)), (x, y(0, hz + oz) - .10, s * (hz + oz - .03)), .08, .12, (1, 0, 0), tint(.42))
    for x in (-hx - ox + .02, hx + ox - .02):   # carved boards along the gable
        for s in (-1, 1): board(P, (x, y(0, 0) - .09, 0), (x, y(0, hz + oz) - .09, s * (hz + oz)), .22, .03, (1 if x > 0 else -1, 0, 0), tint(.5), (1, 2, 3))
    return y
def window(P, axis, at, side, h, col, bars=(2, 3), depth=.16, sill=True, shut=None, mat='paint'):
    u0, u1, s, t = h; pt, out = at_(axis, at, side), way(axis, side); W = .085
    q = [pt(u0, s, -depth), pt(u1, s, -depth), pt(u1, t, -depth), pt(u0, t, -depth)]; quad(P, *(q if (side > 0) == (axis == 'x') else q[::-1]), 'window', (.10, .115, .12))
    for a, b, f in (((u0, s), (u0, t), 1), ((u1, s), (u1, t), -1)): board(P, pt(a[0], a[1], -depth / 2 + .01), pt(b[0], b[1], -depth / 2 + .01), depth + .02, .03, tuple(f * q for q in ((1, 0, 0) if axis == 'x' else (0, 0, 1))), col, mat=mat, ends=False)
    board(P, pt(u0, t, -depth / 2 + .01), pt(u1, t, -depth / 2 + .01), depth + .02, .03, (0, -1, 0), col, mat=mat, ends=False); board(P, pt(u0, s, -depth / 2 + .01), pt(u1, s, -depth / 2 + .01), depth + .02, .03, (0, 1, 0), col, mat=mat, ends=False)
    for u in (u0 - W / 2 + .01, u1 + W / 2 - .01): board(P, pt(u, s - .06, .032), pt(u, t + .06, .032), W, .03, out, shade(col, rnd.uniform(.9, 1.05)), mat=mat)
    board(P, pt(u0 - W, t + W / 2, .036), pt(u1 + W, t + W / 2, .036), W + .02, .034, out, col, mat=mat); sill and board(P, pt(u0 - W - .03, s - .02, .05), pt(u1 + W + .03, s - .02, .05), .13, .045, (0, 1, 0), col, mat=mat)
    for i in range(1, bars[0]): u = u0 + (u1 - u0) * i / bars[0]; board(P, pt(u, s, -depth + .025), pt(u, t, -depth + .025), .04, .03, out, col, mat=mat, ends=False)
    for i in range(1, bars[1]): y = s + (t - s) * i / bars[1]; board(P, pt(u0, y, -depth + .02), pt(u1, y, -depth + .02), .032, .025, out, col, mat=mat, ends=False)
    if shut:
        w = (u1 - u0) / 2
        for u, d in ((u0 - W * .6, -1), (u1 + W * .6, 1)): leaf(P, axis, at + side * .02, side, u, d, (w, t - s), col=shut, y0=s)
def door(P, axis, at, side, h, col, trim, mat='wood', depth=.14):
    u0, u1, s, t = h; pt, out = at_(axis, at, side), way(axis, side); n = 5
    for i in range(n): u = u0 + (u1 - u0) * (i + .5) / n; board(P, pt(u, s, -depth), pt(u, t, -depth), (u1 - u0) / n - .004, .03, out, shade(col, rnd.uniform(.88, 1.1)), (.3, 1.6), mat=mat)
    for y in (.25, .78): board(P, pt(u0, s + (t - s) * y, -depth + .028), pt(u1, s + (t - s) * y, -depth + .028), .12, .025, out, shade(col, .9), mat=mat)
    for u in (u0 - .05, u1 + .05): board(P, pt(u, s, .02), pt(u, t + .1, .02), .13, .06, out, trim)
    board(P, pt(u0 - .12, t + .07, .03), pt(u1 + .12, t + .07, .03), .16, .08, out, trim); rod(P, pt(u1 - .1, s + 1.0, -depth + .03), pt(u1 - .1, s + 1.0, -depth + .10), .016, 'steel', (.12, .12, .12), 6)
    q = [pt(u0, s, -depth - .02), pt(u1, s, -depth - .02), pt(u1, t, -depth - .02), pt(u0, t, -depth - .02)]; quad(P, *(q if (side > 0) == (axis == 'x') else q[::-1]), 'dark', (.04, .035, .03))
    for a, f in ((u0, 1), (u1, -1)): board(P, pt(a, s, -depth / 2), pt(a, t, -depth / 2), depth, .03, tuple(f * q for q in ((1, 0, 0) if axis == 'x' else (0, 0, 1))), trim, ends=False)
def railing(P, a, b, y, h=.95, gap=.16, base=.5):
    a, b = V3(a), V3(b); L = (b - a).length; d = (b - a) / L; n = max(1, round(L / 1.7)); up = V3((0, 1, 0)); out = d.cross(up)
    for i in range(n + 1): p = a + d * L * i / n; board(P, p + up * (y - .1), p + up * (y + h + .06), .10, .10, out, tint(base), (.4,))
    for q, w in ((h, .11), (.12, .08)): board(P, a + up * (y + q), b + up * (y + q), w, .05, out, tint(base), (1, 2, 3))
    m = round(L / gap)
    for i in range(1, m): p = a + d * L * i / m; board(P, p + up * (y + .12), p + up * (y + h - .02), .075, .02, out, tint(base, .16), ends=False)
def steps(P, x, z, y, w, n, mat='stone', col=STONE):
    for i in range(n): box(P, x, y * (n - i - 1) / n - .5, z + .3 * i + .15, w, .5 + y / n, .31, mat, shade(col, rnd.uniform(.85, 1.05)), .02)
def base_stone(P, hx, hz, h, out=.10, holes=()):
    shell(P, hx + out, hz + out, -1.6, h, {'S': holes}, 'stone', STONE)
    for s in (-1, 1): quad(P, *[(x, h, z) for x, z in ((-hx - out, s * hz + out * s), (hx + out, s * hz + out * s), (hx + out, s * hz - .05 * s), (-hx - out, s * hz - .05 * s))][::s], 'stone', shade(STONE, .95)); quad(P, *[(x, h, z) for x, z in ((s * hx + out * s, -hz), (s * hx + out * s, hz), (s * hx - .05 * s, hz), (s * hx - .05 * s, -hz))][::-s], 'stone', shade(STONE, .95))
def chimney(P, x, z, y0, y1): box(P, x, y0, z, .62, y1 - y0, .52, 'stone', shade(STONE, .85), .03); box(P, x, y1, z, .74, .09, .64, 'stone', shade(STONE, .7), .02); box(P, x, y1 + .09, z, .3, .16, .26, 'dark', (.05, .045, .04), .02)

def house_log():
    """8.4 wide, 7 deep, eaves 5.0, ridge 7.9. Stone base, two storeys of logs, turquoise tin, a balcony along the front."""
    P = Piece('house_log'); hx, hz = 4.2, 3.5; B, F, E = .9, 3.1, 5.35; D = (-.55, .55, B, B + 2.05); w1 = [(-3.3, -1.9, 1.75, 2.85), (1.9, 3.3, 1.75, 2.85)]; w2 = [(-3.2, -2., 4.0, 5.0), (2., 3.2, 4.0, 5.0)]; D2 = (-.45, .45, F + .12, F + 2.05); side = [(-2.2, -1.1, 1.75, 2.85), (1.1, 2.2, 1.75, 2.85), (-.6, .6, 4.0, 5.0)]
    base_stone(P, hx, hz, B)
    logs_wall(P, 'x', hz, 1, -hx, hx, B, E, [D, D2, *w1, *w2]); logs_wall(P, 'x', -hz, -1, -hx, hx, B, E, [(-2.8, -1.7, 1.75, 2.85), (1.7, 2.8, 1.75, 2.85)])
    for s in (-1, 1): logs_wall(P, 'z', s * hx, s, -hz, hz, B, E - .12, side)
    for s in (-1, 1):
        shell_ = lambda z: E + .02 + (7.9 - E) * (1 - abs(z) / hz) - .02; planks(P, 'z', s * (hx - .02), s, -hz, hz, E - .05, shell_, [(-.5, .5, 5.95, 6.75)], .2, .58); window(P, 'z', s * (hx - .02), s, (-.5, .5, 5.95, 6.75), TEAL, (2, 2))
        for h in side: window(P, 'z', s * hx, s, h, TEAL, (2, 2))
    for ax, at, s in (('x', hz - .12, 1), ('x', -hz + .12, -1), ('z', hx - .12, 1), ('z', -hx + .12, -1)): face(P, ax, at, s, -(hx if ax == 'x' else hz) + .1, (hx if ax == 'x' else hz) - .1, B, E, {('x', 1): [D, D2, *w1, *w2], ('x', -1): [(-2.8, -1.7, 1.75, 2.85), (1.7, 2.8, 1.75, 2.85)]}.get((ax, s), side), 'dark', (.10, .07, .05))
    for h in (*w1, *w2): window(P, 'x', hz, 1, h, TEAL, (2, 2), shut=shade(TEAL, .85) if h in w1 else None)
    for h in ((-2.8, -1.7, 1.75, 2.85), (1.7, 2.8, 1.75, 2.85)): window(P, 'x', -hz, -1, h, TEAL, (2, 2))
    door(P, 'x', hz, 1, D, tint(.6), tint(.5)); door(P, 'x', hz, 1, D2, tint(.62), tint(.5))
    gable_roof(P, hx, hz, E, 7.9, TEAL, 'tin', (.7, 1.5)); chimney(P, 2.3, -1., 6.2, 8.9)
    # Balcony and the porch under it
    for i in range(15): x = -hx + 2 * hx * (i + .5) / 15; board(P, (x, F, hz), (x, F, hz + 1.35), 2 * hx / 15 - .01, .05, (0, 1, 0), tint(.55), (.4,))
    for x in (-hx + .1, -1.4, 1.4, hx - .1): board(P, (x, -.6, hz + 1.25), (x, F, hz + 1.25), .17, .17, (0, 0, 1), tint(.5), (1, 2)); board(P, (x, F, hz + 1.25), (x, 4.42, hz + 1.25), .13, .13, (0, 0, 1), tint(.5), (1,)); board(P, (x, F - .55, hz + 1.25), (x + (.5 if x < 0 else -.5), F - .08, hz + 1.25), .10, .09, (0, 0, 1), tint(.5))
    board(P, (-hx, F - .11, hz + 1.25), (hx, F - .11, hz + 1.25), .18, .12, (0, 0, 1), tint(.48), (2, 4, 6)); railing(P, (-hx, 0, hz + 1.27), (hx, 0, hz + 1.27), F); [railing(P, (s * (hx - .02), 0, hz + .05), (s * (hx - .02), 0, hz + 1.25), F) for s in (-1, 1)]
    box(P, 0, -.5, hz + .75, 2 * hx, B + .5, 1.3, 'stone', shade(STONE, .9), .03); steps(P, 0, hz + 1.4, B, 1.7, 4)
    for i in range(16): a = i % 8; rod(P, (2.0 + (a % 8) * .22, B + .11 + .2 * (i // 8), hz + .12), (2.0 + (a % 8) * .22, B + .11 + .2 * (i // 8), hz + .62), .1, 'wood', tint(.6, .2), 7)
def house_stone():
    """7.6 wide, 6 deep, eaves 4.6, ridge 7.0. Rubble stone below, dark planks above, wooden shingles."""
    P = Piece('house_stone'); hx, hz, M, E, R = 3.8, 3., 2.45, 4.7, 7.; D = (-2.6, -1.6, .15, 2.05); w = [(.2, 1.1, .95, 1.8), (2.1, 3., .95, 1.8)]; u = [(-2.9, -1.9, 3.2, 4.2), (-.5, .5, 3.2, 4.2), (1.9, 2.9, 3.2, 4.2)]; sd = [(-1.6, -.7, 3.25, 4.15), (.7, 1.6, 3.25, 4.15)]
    shell(P, hx, hz, -1.6, M, {'S': [D, *w], 'E': [(-.5, .4, .95, 1.8)]}, 'stone', STONE); door(P, 'x', hz, 1, D, tint(.42), tint(.4), depth=.3); [window(P, 'x', hz, 1, h, tint(.45), (2, 2), .28, mat='wood') for h in w]; window(P, 'z', hx, 1, (-.5, .4, .95, 1.8), tint(.45), (2, 2), .28, mat='wood')
    o = .22; g = lambda z: E + (R - E) * (1 - abs(z) / (hz + o)); planks(P, 'x', hz + o, 1, -hx - .05, hx + .05, M, E, u, .2, DARKW); planks(P, 'x', -hz - o, -1, -hx - .05, hx + .05, M, E, [], .2, DARKW)
    for s in (-1, 1): planks(P, 'z', s * (hx + .05), s, -hz - o, hz + o, M, g, sd, .2, DARKW); [window(P, 'z', s * (hx + .05), s, h, tint(.5), (2, 3), mat='wood') for h in sd]
    for h in u: window(P, 'x', hz + o, 1, h, tint(.52), (2, 3), mat='wood', shut=tint(.44) if h[0] > 0 or h[0] < -1 else None)
    for i in range(11): x = -hx + 2 * hx * i / 10; box(P, x, M - .17, hz + .04, .15, .17, .56, 'wood', tint(.42), .012); box(P, x, M - .17, -hz - .04, .15, .17, .56, 'wood', tint(.42), .012)   # floor beams through the wall
    for x in (-hx - .05, hx + .05):
        for z in (-hz - o, hz + o): board(P, (x, M, z), (x, E, z), .2, .2, (0, 0, 1 if z > 0 else -1), tint(.38), (1,))
    gable_roof(P, hx, hz + o, E, R, tint(.4), 'shingle', (.6, .75)); chimney(P, -1.9, .9, 5.4, 7.9); steps(P, -2.1, hz + .02, .15, 1.6, 1)
def house_brick():
    """8 wide, 6.6 deep, eaves 7.6, ridge 10.4. Three storeys of brick in a timber frame, with carved bay windows."""
    P = Piece('house_brick'); hx, hz, E, R = 4., 3.3, 7.6, 10.4; fl = (0, 2.75, 5.2, E); D = (-.6, .6, .35, 2.4); wall = {'S': [D], 'E': [], 'W': [], 'N': []}
    lo = [(-3.2, -2.1, 1.05, 2.3), (2.1, 3.2, 1.05, 2.3)]; wall['S'] += lo; mid = []
    for y in fl[1:3]:
        for k, us in (('E', (-1.9, .9)), ('W', (-1.9, .9)), ('N', (-2.9, -.5, 1.9))): wall[k] += [(a, a + 1., y + .75, y + 2.) for a in us]
    g = lambda z: E + (R - E) * (1 - abs(z) / hz)
    for ax, at, s, k, w in (('x', hz, 1, 'S', hx), ('x', -hz, -1, 'N', hx), ('z', hx, 1, 'E', hz), ('z', -hx, -1, 'W', hz)):
        face(P, ax, at, s, -w, w, .35, E, wall[k], 'brick', BRICK); pt = at_(ax, at, s); out = way(ax, s)
        for y in (fl[1], fl[2], E - .2): board(P, pt(-w - .06, y, .05), pt(w + .06, y, .05), .24, .12, out, tint(.46), (2, 4, 6)); [box(P, *pt(-w + 2 * w * i / (12 if ax == 'x' else 10), y - .27, .10), .10, .13, .10, 'wood', tint(.5), .01) for i in range(13 if ax == 'x' else 11)]
        for i in range(5): u = -w + 2 * w * i / 4; board(P, pt(u, 2.85, .025), pt(u, E, .025), .15, .06, out, tint(.44), (1, 3)) if not (k == 'S' and i in (1, 3)) else None
        for h in wall[k]:
            if h is not D: window(P, ax, at, s, h, tint(.58), (2, 4), .2, mat='wood')
    shell(P, hx + .09, hz + .09, -1.6, .35, {}, 'stone', STONE); [quad(P, *[(x, .35, z * s) for x, z in ((-hx - .09, hz + .09), (hx + .09, hz + .09), (hx + .09, hz - .02), (-hx - .09, hz - .02))][::s], 'stone', STONE) for s in (-1, 1)]
    for s in (-1, 1): planks(P, 'z', s * (hx + .02), s, -hz, hz, E, g, [(-.55, .55, 8.1, 9.2)], .2, .46); window(P, 'z', s * (hx + .02), s, (-.55, .55, 8.1, 9.2), tint(.55), (3, 4), mat='wood')
    def bay(x, y, w=1.9, d=.72, h=1.95):
        """A box of lattice windows hung on the wall, on carved brackets, under a little roof."""
        z = hz + d; c = tint(.52, .05)
        for a, b, q in (((x - w / 2, z), (x + w / 2, z), 'x'), ((x + w / 2, hz), (x + w / 2, z), 'z'), ((x - w / 2, hz), (x - w / 2, z), '-z')):
            out = {'x': (0, 0, 1), 'z': (1, 0, 0), '-z': (-1, 0, 0)}[q]; A, B = V3((a[0], 0, a[1])), V3((b[0], 0, b[1])); L = (B - A).length; dr = (B - A) / L; up = V3((0, 1, 0)); n = 4 if q == 'x' else 1
            F = [A + up * y, B + up * y, B + up * (y + h), A + up * (y + h)]; quad(P, *(F if q != '-z' else F[::-1])[:: 1 if q == 'x' else -1], 'window', (.09, .10, .105))
            board(P, A + up * (y + .28), B + up * (y + .28), .62, .05, out, shade(c, .9), (.6, 1.2)); board(P, A + up * (y + h - .1), B + up * (y + h - .1), .22, .07, out, c)
            for i in range(n + 1): p = A + dr * L * i / n; board(P, p + up * y, p + up * (y + h), .09, .08, out, tint(.5), (1,))
            for i in range(n * 2): p = A + dr * L * (i + .5) / (n * 2); board(P, p + up * (y + .55), p + up * (y + h - .2), .03, .025, out, c, ends=False)
            for j in range(1, 5): board(P, A + up * (y + .55 + .24 * j), B + up * (y + .55 + .24 * j), .028, .03, out, c, ends=False)
            for i in range(n * 3): p = A + dr * L * (i + .5) / (n * 3); board(P, p + up * (y + .06), p + up * (y + .5), .05, .02, tuple(V3(out)), tint(.6), ends=False)
        board(P, (x - w / 2 - .08, y - .04, hz + d / 2), (x + w / 2 + .08, y - .04, hz + d / 2), d + .14, .09, (0, 1, 0), tint(.42)); sheet(P, x - w / 2 - .2, x + w / 2 + .2, hz - .02, z + .28, lambda a, b: y + h + .34 - (b - hz) * .36, 'tin', RUSTY)
        for a in (-1, 1): board(P, (x + a * (w / 2 - .12), y - .72, hz + .03), (x + a * (w / 2 - .12), y - .08, z - .1), .13, .12, (a, 0, 0), tint(.42))
    for x in (-2.35, 2.35): bay(x, 3.35); bay(x, 5.75, h=1.7)
    bay(0, 3.35, 1.5, .5); window(P, 'x', hz, 1, (-.6, .6, 6., 7.2), tint(.55), (3, 4), .02, mat='wood')
    door(P, 'x', hz, 1, D, tint(.5), tint(.42), depth=.2); gable_roof(P, hx, hz, E, R, RUSTY, 'tin', (.7, .9)); chimney(P, -2.2, -.8, 8.4, 11.2); steps(P, 0, hz + .1, .35, 1.9, 2)
    # Porch
    for s in (-1, 1): board(P, (s * 1.3, -.4, hz + 1.5), (s * 1.3, 2.6, hz + 1.5), .16, .16, (0, 0, 1), tint(.46), (1, 2)); board(P, (s * 1.3, 2.5, hz), (s * 1.3, 2.5, hz + 1.6), .14, .1, (s, 0, 0), tint(.46))
    sheet(P, -1.6, 1.6, hz, hz + 1.8, lambda a, b: 2.78 - (b - hz) * .12, 'tin', RUSTY)
def hut():
    """5.2 wide, 3.8 deep, eaves 2.0, ridge 2.9. A summer hut of the shepherds: upright slabs, planks and a tarpaulin held down with stones."""
    P = Piece('hut'); hx, hz, E, R = 2.6, 1.9, 1.95, 2.85; D = (-.5, .5, 0, 1.75); g = lambda z: E + (R - E) * (1 - abs(z) / hz)
    clad(P, 'x', hz, 1, -hx, hx, -.4, E, [D, (1.2, 1.8, 1., 1.5)], .24, .56, .2); clad(P, 'x', -hz, -1, -hx, hx, -.4, E, [], .24, .56, .2)
    for s in (-1, 1): clad(P, 'z', s * hx, s, -hz, hz, -.4, g, [], .24, .56, .2)
    quad(P, (-.5, 0, hz - .5), (.5, 0, hz - .5), (.5, 1.75, hz - .5), (-.5, 1.75, hz - .5), 'dark', (.03, .026, .022)); [quad(P, *q, 'dark', (.05, .04, .032)) for q in (((-.5, 0, hz), (-.5, 0, hz - .5), (-.5, 1.75, hz - .5), (-.5, 1.75, hz)), ((.5, 0, hz - .5), (.5, 0, hz), (.5, 1.75, hz), (.5, 1.75, hz - .5)))]
    q = [(1.2, 1., hz - .06), (1.8, 1., hz - .06), (1.8, 1.5, hz - .06), (1.2, 1.5, hz - .06)]; quad(P, *q, 'window', (.07, .08, .085))
    y = gable_roof(P, hx, hz, E, R, tint(.4), 'shingle', (.35, .5))
    for a, b, c, z0 in ((-2.5, .2, (.16, .30, .42), 1), (-.4, 2.6, (.44, .42, .30), -1)):   # tarpaulins, a little slack
        n, m = 10, 6; vs = [((a + (b - a) * i / n), y(0, (hz + .3) * j / m) + .075 + .02 * mn.noise(V3((i * .9, j * 1.1, a))), z0 * (hz + .3) * j / m) for i in range(n + 1) for j in range(m + 1)]; k = m + 1; fs = [[i * k + j, i * k + j + 1, (i + 1) * k + j + 1, (i + 1) * k + j] for i in range(n) for j in range(m)]; fs = fs if z0 > 0 else [f[::-1] for f in fs]; P.add(vs, fs, [[(vs[t][0], vs[t][2]) for t in f] for f in fs], c, 'hessian')
    for i in range(13): s = rnd.choice((-1, 1)); z = s * rnd.uniform(.3, hz + .2); r = rnd.uniform(.09, .16); lathe(P, [(r * .5, 0), (r, r * .4), (r * .8, r * .9), (r * .2, r * 1.1)], (rnd.uniform(-hx, hx), y(0, z) + .07, z), 'concrete', shade((.6, .58, .55), rnd.uniform(.7, 1.1)), seg=7, wob=.3)
def barn():
    """7 wide, 4.6 deep, eaves 2.5, ridge 4.6. Log posts, slatted sides, hay under a rusty roof."""
    P = Piece('barn'); hx, hz, E, R = 3.5, 2.3, 2.5, 4.6; g = lambda z: E + (R - E) * (1 - abs(z) / hz)
    shell(P, hx, hz, -1.2, .7, {}, 'stone', STONE); [quad(P, *[(x, .7, z * s) for x, z in ((-hx, hz), (hx, hz), (hx, hz - .3), (-hx, hz - .3))][::s], 'stone', STONE) for s in (-1, 1)]
    for x in (-hx + .1, -1.2, 1.2, hx - .1):
        for z in (-hz + .1, hz - .1): rod(P, (x, .6, z), (x, E, z), .1, 'wood', tint(.5), 8)
    for s in (-1, 1): planks(P, 'z', s * (hx - .02), s, -hz, hz, .7, g, [], .23, .5, .2)
    planks(P, 'x', -hz + .02, -1, -hx, hx, .7, E, [], .23, .5, .2); face(P, 'x', -hz + .06, 1, -hx, hx, .7, E, [], 'wood', tint(.35)); [face(P, 'z', s * (hx - .06), -s, -hz, hz, .7, g, [], 'wood', tint(.35)) for s in (-1, 1)]
    vs, n, m = [], 14, 8
    for i in range(n + 1):
        for j in range(m + 1): x = -hx + .1 + (2 * hx - .2) * i / n; z = -hz + .1 + (2 * hz - .3) * j / m; vs.append((x, .7 + (1.5 + .5 * mn.noise(V3((x * .6, 3, z * .6)))) * (1 - (j / m) ** 2.4) + .1 * mn.noise(V3((x * 3, 1, z * 3))), z))
    k = m + 1; fs = [[i * k + j, i * k + j + 1, (i + 1) * k + j + 1, (i + 1) * k + j] for i in range(n) for j in range(m)]; P.add(vs, fs, [[(vs[t][0] * .6, vs[t][2] * .6 + vs[t][1] * .6) for t in f] for f in fs], (.80, .70, .38), 'hessian')
    gable_roof(P, hx, hz, E, R, RUSTY, 'tin', (.45, .6))
def yard_things():
    P = Piece('rail')   # one span of three metres
    for x in (-1.5,): rod(P, (x, -.5, 0), (x, 1.15, .02), .06, 'wood', tint(.6), 7, .05)
    for y in (.32, .66, 1.0): rod(P, (-1.62, y + rnd.uniform(-.03, .03), .06), (1.62, y + rnd.uniform(-.03, .03), .05), .042, 'wood', tint(.64), 6, .034)
    P = Piece('drystone'); T = lambda u: .82 + .06 * mn.noise(V3((u * 2.1, 0, 0)))   # three metres of loose stone wall
    for s in (-1, 1): face(P, 'x', s * .24, s, -1.52, 1.52, -.5, T, [], 'stone', shade(STONE, .9)); face(P, 'z', s * 1.52, s, -.24, .24, -.5, lambda u: T(s * 1.52), [], 'stone', shade(STONE, .9))
    n = 9; [box(P, -1.5 + 3. * (i + .5) / n, T(-1.5 + 3. * (i + .5) / n) - .07, rnd.uniform(-.03, .03), 3. / n * rnd.uniform(.85, 1.02), .13 + rnd.uniform(0, .05), .5, 'concrete', shade((.66, .64, .60), rnd.uniform(.75, 1.1)), .035, Matrix.Rotation(rnd.uniform(-.08, .08), 3, 'Y')) for i in range(n)]
    P = Piece('woodpile')   # 2.4 x 1.2 x 0.5, split logs with their pale ends out
    for r in range(8):
        for i in range(16): x = -1.12 + .15 * i + .07 * (r % 2); a = .072 * rnd.uniform(.85, 1.1); lathe(P, [(a, -.25), (a, .25)], (x, .075 + .142 * r, rnd.uniform(-.02, .02)), 'wood', tint(.72, .2), (0, 0, 1), 5, phase=rnd.random() * 6)
    for x in (-1.26, 1.26): board(P, (x, -.3, 0), (x, 1.35, 0), .09, .09, (0, 0, 1), tint(.5))
    P = Piece('hay')   # a stack on a pole, 2.6 across and 2.7 high
    lathe(P, [(1.05, -.2), (1.28, .3), (1.32, .9), (1.12, 1.5), (.7, 2.1), (.28, 2.55), (.07, 2.7)], (0, 0, 0), 'straw', [(.62, .52, .27), (.72, .61, .32), (.78, .67, .36), (.80, .70, .38), (.82, .72, .40), (.80, .70, .4)], seg=18, wob=.09); rod(P, (0, 2.5, 0), (.03, 3.15, 0), .035, 'wood', tint(.55), 6)
    for i in range(420):   # loose stalks, combed down by the rain
        y = rnd.uniform(.02, 2.5); a = rnd.random() * 6.283; r = np.interp(y, [0, .3, .9, 1.5, 2.1, 2.55, 2.7], [1.1, 1.28, 1.32, 1.12, .7, .28, .07]) * 1.02; l = rnd.uniform(.18, .42); o = rnd.uniform(.03, .13); c, s = math.cos(a), math.sin(a); w = .011
        top = (c * r, y + l * .5, s * r); r2 = np.interp(y - l * .5, [-.2, .3, .9, 1.5, 2.1, 2.55, 2.7], [1.05, 1.28, 1.32, 1.12, .7, .28, .07]) + o; q = a + rnd.uniform(-.12, .12); low = (math.cos(q) * r2, y - l * .5, math.sin(q) * r2); t = (-s * w, 0, c * w); k = rnd.uniform(.75, 1.15)
        vs = [tuple(np.subtract(top, t)), tuple(np.add(top, t)), tuple(np.add(low, t)), tuple(np.subtract(low, t))]; P.add(vs, [[0, 1, 2, 3]], [[(0, 0), (.02, 0), (.02, l), (0, l)]], (.80 * k, .68 * k, .38 * k), 'straw')
    P = Piece('washing')   # two poles 5 m apart, cloth on a line
    for s in (-1, 1): rod(P, (s * 2.5, -.4, 0), (s * 2.55, 2.0, 0), .035, 'wood', tint(.6), 6)
    ln = lambda x: 1.88 - .16 * (1 - (x / 2.5) ** 2); tube(P, [(x, ln(x), 0) for x in np.linspace(-2.5, 2.5, 9)], .005, 'dark', (.3, .28, .25), 4)
    for x, w, h, c in ((-1.75, .8, .95, (.72, .30, .16)), (-.75, .62, .7, (.80, .74, .60)), (.15, .85, 1.1, (.22, .36, .42)), (1.05, .5, .6, (.62, .20, .20)), (1.75, .55, .85, (.75, .66, .42))):
        n, m = 6, 5; vs = [(x - w / 2 + w * i / n, ln(x) - h * j / m, .05 * math.sin(i * 1.7 + x * 3) * (j / m) + .03 * j / m) for i in range(n + 1) for j in range(m + 1)]; k = m + 1
        for side in (1, -1): fs = [[i * k + j, i * k + j + 1, (i + 1) * k + j + 1, (i + 1) * k + j][::side] for i in range(n) for j in range(m)]; P.add([(a, b, z + side * .002) for a, b, z in vs], fs, [[(vs[t][0], vs[t][1]) for t in f] for f in fs], c, 'wool')
    P = Piece('cart')   # two wheels, shafts on the ground: 1.5 x 1.1 x 2.4
    for i in range(6): x = -.5 + .2 * i; board(P, (x, .72, -1.), (x, .72, 1.), .19, .035, (0, 1, 0), tint(.58), (.5, 1.5))
    for s in (-1, 1): board(P, (s * .6, .92, -1.), (s * .6, .92, 1.), .34, .03, (s, 0, 0), tint(.56), (.5, 1.5)); board(P, (s * .42, .66, -.9), (s * .42, .12, 2.5), .09, .08, (0, 1, .2), tint(.5), (1, 2)); lathe(P, [(.60, -.035), (.60, .035)], (s * .74, .60, -.1), 'wood', tint(.4), (1, 0, 0), 22, False); lathe(P, [(.52, .035), (.52, -.035)], (s * .74, .60, -.1), 'wood', tint(.45), (1, 0, 0), 22, False); [lathe(P, r, (s * .74, .60, -.1), 'wood', tint(.42), (1, 0, 0), 22, False) for r in ([(.60, .035), (.52, .035)], [(.52, -.035), (.60, -.035)])]; [rod(P, (s * .74, .60, -.1), (s * .74, .60 + .55 * math.cos(k * math.pi / 5), -.1 + .55 * math.sin(k * math.pi / 5)), .022, 'wood', tint(.5), 5) for k in range(10)]; lathe(P, [(.09, -.09), (.09, .09)], (s * .74, .60, -.1), 'dark', (.12, .11, .10), (1, 0, 0), 10)
    P = Piece('well')   # stone ring, 1.5 across, with a little roof
    lathe(P, [(.78, -.5), (.75, .72), (.52, .74), (.52, -.3)], (0, 0, 0), 'stone', STONE, seg=20, caps=False); lathe(P, [(.52, .15), (.01, .15)], (0, 0, 0), 'window', (.03, .04, .045), seg=20, caps=False)
    for s in (-1, 1): board(P, (s * .85, -.3, 0), (s * .85, 2.0, 0), .12, .12, (0, 0, 1), tint(.48), (1,))
    rod(P, (-.85, 1.35, 0), (.85, 1.35, 0), .06, 'wood', tint(.55), 8); tube(P, [(.1, 1.35, 0), (.1, .95, 0)], .012, 'hessian', (.6, .5, .35), 5); lathe(P, [(.13, 0), (.16, .26), (.145, .26), (.12, .03)], (.1, .70, 0), 'wood', tint(.5), seg=12); sheet(P, -1.15, 1.15, -.75, .75, lambda x, z: 2.35 - abs(z) * .6, 'tin', RUSTY)
only = [a[5:] for a in sys.argv if a.startswith('only=')]
for f in (house_log, house_stone, house_brick, hut, barn, yard_things):
    if not only or f.__name__ in only: f()
save(sys.argv[-1] if sys.argv[-1].endswith('.glb') else os.getcwd() + '/assets/props/village.glb', ('house_log', 'house_stone', 'house_brick', 'hut', 'barn'))
