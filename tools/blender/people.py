"""Dressed people from the CC0 MakeHuman body. Clothes are cut from the body's own surface, made larger, and dropped onto it with
Blender's cloth simulation, so the folds are real. Everything is baked to one picture set per person. Writes assets/people/<name>.glb
blender -b --factory-startup --python tools/blender/people.py -- yusuf|soldier [draft] [look]
Work space: metres, Z up, facing +Y (which becomes -Z in the game), the left hand side is -X."""
import bpy, bmesh, sys, os, math, json
import numpy as np
from mathutils import Vector, Matrix, noise as mnoise, kdtree
ROOT = os.getcwd(); MH = ROOT + '/assets/source/makehuman/'; TX = ROOT + '/assets/source/textures/'; A = sys.argv[sys.argv.index('--') + 1:]; who = A[0]; DRAFT, LOOK = 'draft' in A, 'look' in A
bpy.ops.wm.read_factory_settings(use_empty=True); sc = bpy.context.scene; rng = np.random.default_rng(5)

# ---- Body: average of the three regional male shapes, aged for Yusuf ----
V, UV, F, FT, group = [], [], [], [], ''
for line in open(MH + 'base.obj'):
    p = line.split()
    if not p: continue
    if p[0] == 'v': V.append([float(q) for q in p[1:4]])
    elif p[0] == 'vt': UV.append([float(q) for q in p[1:3]])
    elif p[0] == 'g': group = p[1]
    elif p[0] == 'f' and group == 'body': F.append([int(q.split('/')[0]) - 1 for q in p[1:]]); FT.append([int(q.split('/')[1]) - 1 for q in p[1:]])
V = np.array(V)
def target(n, k):
    for l in open(f'{MH}{n}.target'):
        q = l.split()
        if len(q) == 4 and q[0] != '#': V[int(q[0])] += k * np.array([float(x) for x in q[1:]])
age = {'yusuf': .72, 'soldier': .1}[who]
for r in ('african', 'asian', 'caucasian'): target(f'{r}-male-young', (1 - age) / 3); target(f'{r}-male-old', age / 3)
body_v = np.unique(np.array([v for f in F for v in f])); s = 1.76 / (V[body_v, 1].max() - V[body_v, 1].min()); V[:, 1] -= V[body_v, 1].min(); V = np.stack([-V[:, 0], V[:, 2], V[:, 1]], 1) * s
rig = json.load(open(MH + 'default.mhskel')); W = json.load(open(MH + 'default_weights.mhw'))['weights']; J = lambda n, e='head': V[rig['joints'][f'{n}____{e}']].mean(0)
S2 = ('L', 'R'); PARENT = {'hips': None, 'spine': 'hips', 'chest': 'spine', 'neck': 'chest', 'head': 'neck'}
for q in S2: PARENT |= {f'arm{q}': 'chest', f'fore{q}': f'arm{q}', f'hand{q}': f'fore{q}', f'thigh{q}': 'hips', f'shin{q}': f'thigh{q}', f'foot{q}': f'shin{q}'}
if who == 'yusuf': PARENT['shawl'] = 'chest'
BONES = list(PARENT); AT = {'hips': J('root'), 'spine': J('spine03'), 'chest': J('spine01'), 'neck': J('neck01'), 'head': J('head')}
for q in S2: AT |= {f'arm{q}': J(f'upperarm01.{q}'), f'fore{q}': J(f'lowerarm01.{q}'), f'hand{q}': J(f'wrist.{q}'), f'thigh{q}': J(f'upperleg01.{q}'), f'shin{q}': J(f'lowerleg01.{q}'), f'foot{q}': J(f'foot.{q}')}
if who == 'yusuf': AT['shawl'] = AT['neck'] + np.array([0, -.05, -.03])
def home(b):
    q = b[-1] if b.endswith(('.L', '.R')) else ''; n = b[:-2] if q else b
    if n.startswith(('root', 'pelvis', 'spine05', 'spine04')): return 'hips'
    if n.startswith(('spine03', 'spine02')): return 'spine'
    if n.startswith(('spine01', 'breast', 'clavicle', 'shoulder')): return 'chest'
    if n.startswith('neck'): return 'neck'
    for k, m in (('upperarm', 'arm'), ('lowerarm', 'fore'), ('wrist', 'hand'), ('metacarpal', 'hand'), ('finger', 'hand'), ('upperleg', 'thigh'), ('lowerleg', 'shin'), ('foot', 'foot'), ('toe', 'foot')):
        if n.startswith(k): return m + q
    return 'head'
w = np.zeros((len(V), len(BONES)))
for b, l in W.items():
    k = BONES.index(home(b))
    for vi, q in l: w[vi, k] += q
w /= np.maximum(w.sum(1, keepdims=True), 1e-6); share = lambda *n: w[:, [BONES.index(x) for x in n]].sum(1)
# Half-closed hands, so they can hold a rung, a rope or a rifle
def turn(axis, a):
    x, y, z = axis / np.linalg.norm(axis); K = np.array([[0, -z, y], [z, 0, -x], [-y, x, 0]]); return np.eye(3) + math.sin(a) * K + (1 - math.cos(a)) * K @ K
unit = lambda a: a / np.linalg.norm(a)
for q in S2:
    fg = {i: [J(f'finger{i}-{k}.{q}') for k in (1, 2, 3)] + [J(f'finger{i}-3.{q}', 'tail')] for i in range(1, 6)}; d = unit(np.mean([fg[i][1] - fg[i][0] for i in range(2, 6)], 0)); bd = np.mean([unit(fg[i][3] - fg[i][2]) - unit(fg[i][1] - fg[i][0]) for i in range(2, 6)], 0); palm = unit(bd - d * (bd @ d)); new = V.copy()
    for i in range(1, 6):
        M_, T_ = np.eye(3), np.zeros(3)
        for k, ang in enumerate((38, 58, 34) if i > 1 else (12, 14, 22)):
            pv = M_ @ fg[i][k] + T_; M_ = M_ @ turn(np.cross(fg[i][k + 1] - fg[i][k], palm), math.radians(ang)); T_ = pv - M_ @ fg[i][k]
            for vi, x in W.get(f'finger{i}-{k + 1}.{q}', []): new[vi] += x * (M_ @ V[vi] + T_ - V[vi])
    V = new
# The arms hang lower than in the source shape, so clothes are simulated closer to how they are worn
for q, sg in (('L', 1), ('R', -1)):
    a_ = sg * math.radians(20); M_ = np.array([[math.cos(a_), 0, math.sin(a_)], [0, 1, 0], [-math.sin(a_), 0, math.cos(a_)]]).T; c_ = AT[f'arm{q}'].copy(); g_ = (share(f'arm{q}', f'fore{q}', f'hand{q}'))[:, None]; V = V * (1 - g_) + ((V - c_) @ M_.T + c_) * g_
    for b in ('fore', 'hand'): AT[b + q] = M_ @ (AT[b + q] - c_) + c_
print('BODY height', V[body_v, 2].max().round(3), {k: AT[k].round(3).tolist() for k in ('hips', 'chest', 'neck', 'head', 'armR', 'foreR', 'handR', 'thighR', 'shinR', 'footR')})

def act(*o): bpy.ops.object.select_all(action='DESELECT'); [x.select_set(True) for x in o]; bpy.context.view_layer.objects.active = o[0]
def apply(o):
    act(o)
    for m in list(o.modifiers): bpy.ops.object.modifier_apply(modifier=m.name)
def obj(name, v, f, mat):
    me = bpy.data.meshes.new(name); me.from_pydata([tuple(map(float, x)) for x in v], [], f); o = bpy.data.objects.new(name, me); sc.collection.objects.link(o); o['mat'] = mat; me.shade_smooth(); return o
def mod(o, t, **k): m = o.modifiers.new(t.lower(), t); [setattr(m, a, b) for a, b in k.items()]; return m
armed = share('armL', 'armR', 'foreL', 'foreR', 'handL', 'handR')
def part(name, keep, mat):
    """The piece of the body whose vertices satisfy keep(array of vertex numbers)."""
    fs = [f for f in F if keep[f].all()]; ids = sorted({v for f in fs for v in f}); r = {v: i for i, v in enumerate(ids)}; o = obj(name, V[ids], [[r[v] for v in f] for f in fs], mat); g = o.vertex_groups.new(name='sleeve')
    for i, v in enumerate(ids): g.add([i], float(armed[v]), 'REPLACE')   # remembered through cutting, folding and reducing: a wide cuff hangs against the hip, but belongs to the arm
    return o
def slice_(o, co, no, fill=False):
    """Cut away everything on the side the normal points to, leaving a clean edge."""
    bm = bmesh.new(); bm.from_mesh(o.data); bmesh.ops.bisect_plane(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:], plane_co=co, plane_no=no, clear_outer=True); bm.to_mesh(o.data); bm.free(); return o
def loosen(o, smooth, out, sub=0):
    mod(o, 'SMOOTH', factor=.5, iterations=smooth); mod(o, 'DISPLACE', strength=out, mid_level=0)
    if sub: mod(o, 'SUBSURF', levels=sub)
    apply(o); return o
def skirt(o, z0, drop, steps, flare, depth=1.0):
    """Lengthen the open edge near height z0 downwards."""
    bm = bmesh.new(); bm.from_mesh(o.data); e = [x for x in bm.edges if x.is_boundary and all(v.co.z < z0 + .10 and abs(v.co.x) < .24 for v in x.verts)]
    for i in range(steps):
        g = bmesh.ops.extrude_edge_only(bm, edges=e); vs = [x for x in g['geom'] if isinstance(x, bmesh.types.BMVert)]; e = [x for x in g['geom'] if isinstance(x, bmesh.types.BMEdge)]
        c = sum((v.co for v in vs), Vector()) / len(vs); k = 1 + flare / steps
        for v in vs: v.co = Vector((c.x + (v.co.x - c.x) * k, c.y + (v.co.y - c.y) * k * depth, v.co.z - drop / steps))
    bm.normal_update(); bm.to_mesh(o.data); bm.free(); return o
body = part('body', np.isin(np.arange(len(V)), body_v), 'skin'); mod(body, 'COLLISION'); body.collision.thickness_outer = .004; body.collision.cloth_friction = 12
def drape(o, pin, frames=34, grow=.06, stiff=6., bend=.25, thick=.004, mass=.35, hold=1.):
    """Let the cloth fall. `pin(co)` 0..1 says how firmly a point is held; `grow` adds spare cloth, which has to fold."""
    g = o.vertex_groups.new(name='pin')
    for v in o.data.vertices:
        k = pin(v.co)
        if k > 0: g.add([v.index], min(1, k), 'REPLACE')
    c = mod(o, 'CLOTH'); q = c.settings; q.quality = 5; q.mass = mass; q.tension_stiffness = q.compression_stiffness = stiff; q.shear_stiffness = stiff * .5; q.bending_stiffness = bend; q.air_damping = 2; q.vertex_group_mass = 'pin'; q.pin_stiffness = hold; q.shrink_min = -grow
    c.collision_settings.collision_quality = 3; c.collision_settings.distance_min = thick; c.collision_settings.use_self_collision = False; c.point_cache.frame_start = 1; c.point_cache.frame_end = frames
    for f in range(1, frames + 1): sc.frame_set(f)
    apply(o); sc.frame_set(1); return o
def solid(o): mod(o, 'COLLISION'); o.collision.thickness_outer = .004; o.collision.cloth_friction = 15   # the next layer lies on this one
def outward(o):
    bm = bmesh.new(); bm.from_mesh(o.data); bmesh.ops.recalc_face_normals(bm, faces=bm.faces); c = sum((v.co for v in bm.verts), Vector()) / len(bm.verts)
    if sum((f.calc_center_median() - c).dot(f.normal) * f.calc_area() for f in bm.faces) < 0: bmesh.ops.reverse_faces(bm, faces=bm.faces)
    bm.to_mesh(o.data); bm.free(); return o
def along(a, b, p): d = b - a; return (p - a) @ d / (d @ d)
st = lambda a, b, x: (lambda t: t * t * (3 - 2 * t))(min(1, max(0, (x - a) / (b - a))))
n3 = lambda p, f, o=0.: mnoise.noise(Vector(p) * f + Vector((o, o * 2, 0)))

waist, crotch, knee, ankle = AT['hips'][2] + .10, AT['thighR'][2] - .06, AT['shinR'][2], AT['footR'][2]
wrist = {q: AT[f'hand{q}'] for q in S2}; elbow = {q: AT[f'fore{q}'] for q in S2}; shoulder = {q: AT[f'arm{q}'] for q in S2}; made = []
limbs = share('thighL', 'thighR', 'shinL', 'shinR', 'footL', 'footR', 'hips')
def trousers(mat, loose, top=waist, low=ankle + .05, grow=.07):
    o = part('trousers', limbs + share('spine') > .5, mat); slice_(o, (0, 0, top), (0, 0, 1)); slice_(o, (0, 0, low), (0, 0, -1)); loosen(o, 14, loose, 1)
    drape(o, lambda c: st(top - .05, top - .02, c.z) + st(low + .035, low + .012, c.z), 30, grow); solid(o); made.append(o); return o
def coat(mat, loose, hem, collar, grow=.05, flare=.32, cuff=.03):
    o = part('coat', share('hips', 'spine', 'chest', 'neck', 'armL', 'armR', 'foreL', 'foreR', 'handL', 'handR', 'thighL', 'thighR') > .5, mat); z0 = crotch + .07; slice_(o, (0, 0, z0), (0, 0, -1)); slice_(o, (0, AT['neck'][1], AT['neck'][2] + collar), (0, .25, 1))
    for q in S2: d = wrist[q] - elbow[q]; slice_(o, tuple(wrist[q] - d * .03), tuple(d))
    loosen(o, 22, loose, 0); skirt(o, z0, z0 - hem, max(3, int((z0 - hem) / .035)), flare); mod(o, 'SUBSURF', levels=1); apply(o)
    def pin(c):
        p = np.array(c); k = st(AT['neck'][2] - .02, AT['neck'][2] + .02, c.z)
        for q in S2: k = max(k, st(.91, .95, along(elbow[q], wrist[q], p)) * (np.linalg.norm(p - wrist[q]) < .14), st(.075, .05, np.linalg.norm((p - shoulder[q])[:2])) * (c.z > shoulder[q][2] + .02) * .6)
        return k
    drape(o, pin, 36, grow, bend=.5); solid(o); made.append(o); return o
def boots(mat):
    o = part('boots', share('footL', 'footR', 'shinL', 'shinR') > .5, mat); slice_(o, (0, 0, ankle + .11), (0, 0, 1)); bm = bmesh.new(); bm.from_mesh(o.data); bmesh.ops.holes_fill(bm, edges=[e for e in bm.edges if e.is_boundary], sides=0); bmesh.ops.triangulate(bm, faces=bm.faces); bm.to_mesh(o.data); bm.free(); mod(o, 'DISPLACE', strength=.012, mid_level=0); apply(o); mod(o, 'REMESH', mode='VOXEL', voxel_size=.007); mod(o, 'SMOOTH', factor=.6, iterations=16); apply(o)
    for v in o.data.vertices:   # flat sole with a welt, creases over the ankle
        if v.co.z < .024: v.co.z = .0; v.co.x += .0; 
        elif v.co.z < .034: v.co += v.normal * .004
        v.co += v.normal * .0022 * math.sin(v.co.z * 210 + n3(v.co, 14) * 4) * st(.07, .10, v.co.z) * st(.19, .13, v.co.z)
    made.append(o); return o
def lump(pos, size, mat, rot=(0, 0, 0), bevel=.012, puff=.004, name='pouch'):
    """A sewn pouch: a rounded box with slack cloth."""
    bpy.ops.mesh.primitive_cube_add(size=1); o = bpy.context.view_layer.objects.active; o.name = name; o['mat'] = mat; o.data.transform(Matrix.LocRotScale(Vector(pos), Matrix.Rotation(rot[2], 3, 'Z') @ Matrix.Rotation(rot[0], 3, 'X') @ Matrix.Rotation(rot[1], 3, 'Y'), Vector(size)))
    mod(o, 'BEVEL', width=bevel, segments=2); mod(o, 'SUBSURF', levels=2, subdivision_type='SIMPLE'); apply(o)
    for v in o.data.vertices: v.co += v.normal * (n3(v.co, 32, 3) * puff + n3(v.co, 90) * puff * .4)
    o.data.shade_smooth(); made.append(o); return o
def strap(points, width, mat, thick=.004, on=None):
    """A band through the points, lying on `on`."""
    from mathutils.bvhtree import BVHTree
    P = [Vector(p) for p in points]; seg = []
    for i in range(len(P) - 1):
        for k in range(10): t = k / 10; a, b, c, d = P[max(0, i - 1)], P[i], P[i + 1], P[min(len(P) - 1, i + 2)]; seg.append(.5 * ((2 * b) + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - 3 * c + d - a) * t ** 3))
    seg.append(P[-1]); trees = [BVHTree.FromObject(x, bpy.context.evaluated_depsgraph_get()) for x in (on or made[:2])]; ctr = Vector((0, AT['chest'][1], 0)); v, f, nn = [], [], []
    for p in seg:
        # Cast from the middle of the body outwards: the first thing met is the torso, never an arm beside it
        best = None; out = Vector((p.x - ctr.x, p.y - ctr.y, 0)); flat = abs(p.z - shoulder['R'][2]) < .09 and abs(p.y - ctr.y) < .10
        d = Vector((0, 0, 1)) if flat else out.normalized(); o_ = p - d * .16 if flat else Vector((ctr.x, ctr.y, p.z))
        for t in trees:
            h = t.ray_cast(o_, d)
            if h[0] is not None and (best is None or h[3] > best[3]): best = h
        nm_ = d if best is None else (best[1] if best[1].dot(d) > 0 else -best[1]); nn.append(nm_.normalized()); p[:] = (best[0] if best else p) + nn[-1] * .004
    for i, p in enumerate(seg):
        t = (seg[min(i + 1, len(seg) - 1)] - seg[max(i - 1, 0)]).normalized(); sd = t.cross(nn[i]).normalized() * width / 2; nl = sd.cross(t).normalized(); nl = nl if nl.dot(nn[i]) > 0 else -nl; v += [p - sd, p + sd, p + sd + nl * thick, p - sd + nl * thick]
    for i in range(len(seg) - 1):
        for k in range(4): f.append((i * 4 + k, i * 4 + (k + 1) % 4, i * 4 + 4 + (k + 1) % 4, i * 4 + 4 + k))
    o = obj('strap', v, f, mat); bm = bmesh.new(); bm.from_mesh(o.data); bmesh.ops.recalc_face_normals(bm, faces=bm.faces); bm.to_mesh(o.data); bm.free(); made.append(o); return o
def lathe(rings, mat, at, tilt=0, seg=40, sx=1., wob=0., name='lathe'):
    v = [(math.cos(2 * math.pi * i / seg) * r * sx, math.sin(2 * math.pi * i / seg) * r, z) for r, z in rings for i in range(seg)]; f = [(k * seg + i, k * seg + (i + 1) % seg, (k + 1) * seg + (i + 1) % seg, (k + 1) * seg + i) for k in range(len(rings) - 1) for i in range(seg)]
    o = obj(name, v, f, mat); M = Matrix.Translation(Vector(at)) @ Matrix.Rotation(tilt, 4, 'X'); 
    for q in o.data.vertices: q.co = M @ (q.co * (1 + wob * n3(q.co, 26)))
    mod(o, 'SUBSURF', levels=1); apply(o); outward(o); made.append(o); return o

head_top = V[body_v, 2].max(); face_y = V[body_v][V[body_v, 2] > AT['head'][2]][:, 1].max(); hc = Vector((0, AT['head'][1] + .025, head_top - .085))
ez = J('eye.L')[2]
def beard(length, mat='hair'):
    """Full beard from the ears down: cheeks, moustache and chin, combed downwards."""
    y0 = AT['head'][1]; fy = lambda c: (c[1] - y0) / (face_y - y0); top = lambda c: ez - .012 - .041 * st(-.05, .55, fy(c)) + .034 * st(.10, -.03, fy(c)); H = share('head', 'neck')
    o = part('beard', (H > .5) & np.array([v[2] < ez + .03 and v[2] > ez - .175 and v[1] > y0 - .02 and abs(v[0]) < .083 for v in V]), mat); mod(o, 'SMOOTH', factor=.5, iterations=3); mod(o, 'SUBSURF', levels=1); apply(o)
    ks = []
    for v in o.data.vertices:
        c = v.co; mouth = math.exp(-((c.x / .023) ** 2 + ((c.z - (ez - .0755)) / .0052) ** 2)) * (fy(c) > .6); nose = st(.024, .014, abs(c.x)) * st(ez - .056, ez - .050, c.z) * (fy(c) > .5)
        k = st(top(c) + .004, top(c) - .016, c.z) * (1 - mouth) * (1 - nose) * st(y0 - .012, y0 + .012, c.y) * st(ez - .172, ez - .150, c.z); low = st(ez - .085, ez - .125, c.z) * st(.1, .6, fy(c)); comb = n3((c.x * 3.2, c.y * 3.2, c.z * .8), 48) * .6 + n3((c.x * 3, c.y * 3, c.z), 110, 4) * .4
        v.co += v.normal * ((.0050 + .012 * low + (.0030 + .0030 * st(ez - .06, ez - .10, c.z)) * comb) * k * length - .006 * (1 - k)) + Vector((0, .004, -.026)) * low * k * length * (.85 + .5 * comb); ks.append(k)
    bm = bmesh.new(); bm.from_mesh(o.data); bm.verts.ensure_lookup_table(); bmesh.ops.delete(bm, geom=[v for i, v in enumerate(bm.verts) if ks[i] < .06], context='VERTS'); bm.to_mesh(o.data); bm.free()
    made.append(o); return o
def gloves(mat, full=False):
    """Knitted gloves that leave the last two finger joints bare."""
    d = np.zeros(len(V))
    for q in S2:
        for i in range(1, 6):
            for k in ((2, 3) if i > 1 else (3,)):
                for vi, x in W.get(f'finger{i}-{k}.{q}', []): d[vi] += x
    o = part('glove', (share('handL', 'handR', 'foreL', 'foreR') > .5) & ((d < .35) | full) & (np.minimum(np.linalg.norm(V - wrist['L'], axis=1), np.linalg.norm(V - wrist['R'], axis=1)) < (.24 if full else .125)), mat); mod(o, 'DISPLACE', strength=.0032, mid_level=0); mod(o, 'SOLIDIFY', thickness=.002, offset=-1); mod(o, 'SUBSURF', levels=1); apply(o); made.append(o); return o
def skin(cover):
    """What of the body still shows: face, neck and hands."""
    o = part('skin', (share('head', 'neck', 'handL', 'handR', 'foreL', 'foreR') > .5) | (V[:, 2] > AT['neck'][2]), 'skin'); slice_(o, (0, 0, .5), (0, 0, -1)); cover and cover(o); made.append(o); return o
def eyes():
    for q in S2:
        c = J(f'eye.{q}'); bpy.ops.mesh.primitive_uv_sphere_add(segments=20, ring_count=14, radius=.0118, location=tuple(c), rotation=(math.pi / 2, 0, 0)); o = bpy.context.view_layer.objects.active; bpy.ops.object.transform_apply(); o['mat'] = 'eye'; o['bone'] = 'head'; o.name = 'eye'; o['c'] = tuple(map(float, c)); o.data.shade_smooth(); made.append(o)
def surface(x, z, side=1, on=None):
    """Point and normal on the clothes, looking from the front (side 1) or back (-1)."""
    from mathutils.bvhtree import BVHTree
    best = None
    for o in (on or [m for m in made if m.name.startswith(('coat', 'vest'))]):
        h = BVHTree.FromObject(o, bpy.context.evaluated_depsgraph_get()).ray_cast(Vector((x, side * .8, z)), Vector((0, -side, 0)))
        if h[0] is not None and (best is None or h[0].y * side > best[0].y * side): best = h
    return best
def pouch(x, z, size, mat, side=1, flap=None):
    p, n = surface(x, z, side)[:2]; a = math.atan2(-n.x * side, n.y * side) if abs(n.y) > .2 else 0; o = lump((p.x + n.x * size[1] * .3, p.y + side * size[1] * .34, z), size, mat, (0, 0, a * .9)); o['bone'] = 'chest' if z > waist else 'hips'
    if flap: f = lump((p.x + n.x * size[1] * .36, p.y + side * size[1] * .42, z + size[2] * .30), (size[0] * 1.04, size[1] * .98, size[2] * .44), flap, (0, 0, a * .9), .008, .002, 'flap'); f['bone'] = o['bone']
    return o
def helix(q, z0, z1, turns, width, mat):
    """Cloth strips wound around the shin."""
    from mathutils.bvhtree import BVHTree
    tr = [BVHTree.FromObject(m, bpy.context.evaluated_depsgraph_get()) for m in made if m.name.startswith(('boots', 'trousers'))]; v, f, n = [], [], int(turns * 26)
    for i in range(n + 1):
        u = i / n; z = z0 + (z1 - z0) * u; a = u * turns * 6.283; c = Vector(AT[f'foot{q}']) .lerp(Vector(AT[f'shin{q}']), max(0, (z - ankle) / (knee - ankle))); d = Vector((math.cos(a), math.sin(a), 0)); r = .05
        for b in tr:
            h = b.ray_cast(Vector((c.x, c.y, z)) + d * .13, -d)
            if h[0] is not None and h[3] < .13: r = max(r, .13 - h[3])
        for dz, dr in ((-.5, .001), (-.45, .0035), (.45, .0055), (.5, .002)): v.append(Vector((c.x, c.y, z + dz * width + .003 * n3((a, z * 30, 0), 1.3))) + d * (r + dr + .0015 * n3((a * 2, z * 40, 1), 1)))
    for i in range(n): f += [(i * 4 + k, i * 4 + k + 1, i * 4 + 5 + k, i * 4 + 4 + k) for k in range(3)]
    made.append(outward(obj('wrap', v, f, mat)))
def shawl(mat):
    """A blanket laid over the shoulders, open at the front, dropped onto him."""
    c = Vector((0, AT['neck'][1] + .005, AT['neck'][2] + .035)); v, f, N, M = [], [], 112, 32
    for i in range(N + 1):
        a = math.radians(90 + 52 + (360 - 104) * i / N)  # starts and ends at the front
        for k in range(M + 1): r = .070 + .50 * k / M; back = .5 - .5 * math.sin(a); v.append((c.x + math.cos(a) * r * 1.08, c.y + math.sin(a) * r * (1 + .12 * back), c.z + .006 + .034 * st(.115, .072, r) + .014 * math.sin(a * 7) * (k / M)))
    for i in range(N): f += [(i * (M + 1) + k, i * (M + 1) + k + 1, (i + 1) * (M + 1) + k + 1, (i + 1) * (M + 1) + k) for k in range(M)]
    o = obj('shawl', v, f, mat); drape(o, lambda q: st(.088, .074, (Vector((q.x, q.y, 0)) - Vector((c.x, c.y, 0))).length) * .9, 64, .03, stiff=9, bend=.7, thick=.006, mass=.6); mod(o, 'SOLIDIFY', thickness=.0055, offset=1); mod(o, 'SMOOTH', factor=.4, iterations=2); apply(o); made.append(o); return o

if who == 'yusuf':
    trousers('trouser', .040, low=ankle + .075, grow=.12); shirt = coat('shirt', .024, knee + .05, .030, .08, .30); boots('oldleather')
    for q in S2: helix(q, ankle + .035, ankle + .185, 4.4, .042, 'strip')
    for k, x in enumerate((-.105, 0, .105)): pouch(x, waist + .135, (.088, .046, .135), 'canvas', 1, 'canvas')
    strap([(-.19, .02, waist + .10), (-.13, .16, waist + .10), (0, .2, waist + .10), (.13, .16, waist + .10), (.19, .02, waist + .10)], .05, 'canvas', on=[shirt]); strap([(.19, 0, waist + .10), (.1, -.2, waist + .10), (-.1, -.2, waist + .10), (-.19, 0, waist + .10)], .035, 'canvas', on=[shirt])
    for s_ in (-1, 1): strap([(s_ * .10, .2, waist + .19), (s_ * .115, .16, waist + .32), (s_ * .11, .02, shoulder['R'][2] + .03), (s_ * .10, -.04, shoulder['R'][2] + .03)], .034, 'canvas', on=[shirt])
    [solid(m) for m in made if m.name.startswith(('pouch', 'flap'))]; shawl('shawl')
    bag = lump((.225, -.03, waist - .13), (.085, .27, .21), 'oldleather', (0, 0, .12), .02, .006, 'satchel'); bag['bone'] = 'hips'; fl = lump((.236, -.03, waist - .085), (.082, .275, .13), 'oldleather', (0, 0, .12), .018, .003, 'satchelflap'); fl['bone'] = 'hips'
    skin(None); eyes(); beard(1.); gloves('knitwool')
    hair = part('hair', (share('head') > .5) & (np.abs(V[:, 0]) < .0745) & (V[:, 2] > ez - .055 + np.clip((V[:, 1] - AT['head'][1] + .03) * 1.6, 0, .1)) & (V[:, 1] < AT['head'][1] + .075), 'hair'); loosen(hair, 6, .007, 1); hair['bone'] = 'head'; made.append(hair)
    cap = lathe([(.001, .066), (.05, .066), (.082, .060), (.093, .046), (.094, .030), (.099, .030), (.110, .022), (.113, .008), (.108, -.006), (.098, -.010), (.092, -.002), (.090, .012)], 'felt', (hc.x, hc.y - .006, hc.z + .030), -.15, 56, .84, .06, 'cap'); cap['bone'] = 'head'
    loops = [Vector(wrist['L']) + Vector((0, 0, .0))]
else:
    trousers('camo', .032, grow=.10); jacket = coat('camo', .036, crotch - .045, .085, .07, .10); boots('blackleather')
    vest = part('vest', share('chest', 'spine', 'hips') > .62, 'webbing'); slice_(vest, (0, 0, shoulder['R'][2] - .005), (0, 0, 1)); slice_(vest, (0, 0, waist + .015), (0, 0, -1)); loosen(vest, 26, .060, 1); mod(vest, 'SOLIDIFY', thickness=.012, offset=-1); apply(vest); made.append(vest)
    for x in (-.115, -.04, .035, .11): pouch(x, waist + .10, (.070, .044, .145), 'webbing', 1, 'webbing')
    pouch(-.09, waist + .27, (.10, .03, .07), 'webbing', 1); pouch(0, waist + .20, (.27, .11, .34), 'webbing', -1, 'webbing'); r_ = pouch(.105, waist + .275, (.052, .034, .12), 'plastic', 1)
    for s_ in (-1, 1): strap([(s_ * .095, .2, waist + .30), (s_ * .10, .12, shoulder['R'][2] + .0), (s_ * .10, .0, shoulder['R'][2] + .05), (s_ * .10, -.2, waist + .33)], .055, 'webbing', .010, on=[jacket, vest])
    strap([(-.2, 0, waist - .02), (-.13, .17, waist - .02), (0, .2, waist - .02), (.13, .17, waist - .02), (.2, 0, waist - .02), (.12, -.17, waist - .02), (0, -.2, waist - .02), (-.12, -.17, waist - .02), (-.2, 0, waist - .02)], .05, 'webbing', on=[jacket])
    skin(None); eyes(); gloves('knit', True)
    mask = part('mask', (share('head', 'neck') > .5) & ~((np.abs(V[:, 2] - ez) < .017) & (np.abs(V[:, 0]) < .058) & (V[:, 1] > AT['head'][1] + .04)), 'knit'); mod(mask, 'SMOOTH', factor=.5, iterations=7); mod(mask, 'DISPLACE', strength=.0065, mid_level=0); mod(mask, 'SUBSURF', levels=1); apply(mask); made.append(mask)
    H = Vector((hc.x, hc.y - .004, hc.z + .024)); sh = lathe([(.001, .118), (.04, .114), (.078, .096), (.104, .062), (.115, .020), (.119, -.020), (.123, -.026), (.120, -.030), (.112, -.022), (.108, .01)], 'cover', H, -.05, 44, .90, .05, 'helmet'); band = lathe([(.1185, .004), (.1205, .005), (.1205, .026), (.1165, .027)], 'webbing', H, -.05, 44, .90, .03, 'band')
    for o in (sh, band): o['bone'] = 'head'
    for s_ in (-1, 1): e = lump((s_ * .102, AT['head'][1] + .012, hc.z - .035), (.022, .062, .075), 'cover', (0, 0, 0), .012, .001, 'ear'); e['bone'] = 'head'

# ---- Finishes ----
LOOKS = {  # scan or None, metres per tile, dark tone, light tone, roughness, bump
    'trouser': ('denim_fabric', .30, (.080, .066, .048), (.180, .150, .112), .95, .5), 'shirt': ('denim_fabric', .26, (.170, .142, .098), (.36, .31, .225), .95, .5), 'shawl': ('poly_wool_herringbone', .34, (.050, .030, .018), (.165, .102, .062), 1., 1.), 'felt': ('poly_wool_herringbone', .16, (.085, .062, .042), (.215, .162, .115), 1., .6),
    'canvas': ('hessian_230', .20, (.085, .082, .050), (.215, .205, .135), .95, .8), 'strip': ('hessian_230', .16, (.10, .088, .066), (.25, .225, .18), .98, .9), 'oldleather': ('brown_leather', .30, (.020, .012, .008), (.090, .052, .030), .72, .9), 'blackleather': ('brown_leather', .28, (.008, .008, .009), (.030, .029, .028), .55, .8),
    'camo': ('denim_fabric', .24, (.050, .058, .060), (.190, .205, .205), .92, .35), 'webbing': ('hessian_230', .11, (.028, .031, .027), (.075, .080, .068), .9, .9), 'cover': ('denim_fabric', .2, (.050, .058, .060), (.190, .205, .205), .95, .5), 'knit': ('poly_wool_herringbone', .10, (.012, .013, .014), (.040, .042, .045), 1., 1.),
    'knitwool': ('poly_wool_herringbone', .09, (.045, .043, .036), (.125, .118, .098), 1., 1.),
    'plastic': (None, 1, (.010, .011, .011), (.020, .021, .021), .5, .2), 'skin': (None, 1, (.185, .092, .052), (.31, .168, .102), .58, .25), 'hair': (None, 1, (.010, .007, .005), (.058, .038, .026), .75, 1.4), 'eye': (None, 1, (.6, .56, .52), (.7, .66, .62), .12, 0)}
def finish(name):
    scan, metres, lo, hi, rough, bump = LOOKS[name]; m = bpy.data.materials.new('hi_' + name); m.use_nodes = True; t = m.node_tree; N, L = t.nodes.new, t.links.new; t.nodes.clear()
    def mth(op, a, b=0., clamp=False):
        q = N('ShaderNodeMath'); q.operation = op; q.use_clamp = clamp
        for k, v in enumerate((a, b)): (L(v, q.inputs[k]) if not isinstance(v, (int, float)) else setattr(q.inputs[k], 'default_value', v))
        return q.outputs[0]
    def mix(f, a, b):
        q = N('ShaderNodeMix'); q.data_type = 'RGBA'; L(f, q.inputs['Factor'])
        for s_, v in ((q.inputs[6], a), (q.inputs[7], b)): (L(v, s_) if not isinstance(v, tuple) else setattr(s_, 'default_value', (*v, 1)))
        return q.outputs[2]
    co = N('ShaderNodeTexCoord').outputs['Object']
    def noise(scale, detail=4, stretch=None):
        n = N('ShaderNodeTexNoise'); n.inputs['Scale'].default_value = scale; n.inputs['Detail'].default_value = detail; q = co
        if stretch: mp = N('ShaderNodeMapping'); mp.inputs['Scale'].default_value = stretch; L(co, mp.inputs[0]); q = mp.outputs[0]
        L(q, n.inputs['Vector']); return n.outputs[0]
    ao = N('ShaderNodeAttribute'); ao.attribute_name = 'AO'; floor = {'eye': .5, 'skin': .22}.get(name, .40)   # cloth that is covered at rest shows when he lifts an arm or a knee
    ao = mth('ADD', mth('MULTIPLY', ao.outputs['Fac'], 1.06 - floor), floor, True); geo = N('ShaderNodeNewGeometry'); z = N('ShaderNodeSeparateXYZ'); L(geo.outputs['Position'], z.inputs[0]); big, mid, fine = noise(6), noise(28), noise(210, 3)
    if scan:
        im = bpy.data.images.load(f'{TX}{scan}/diff.jpg', check_existing=True); ti = N('ShaderNodeTexImage'); ti.image = im; ti.projection = 'BOX'; ti.projection_blend = .25; mp = N('ShaderNodeMapping'); mp.inputs['Scale'].default_value = (1 / metres,) * 3; L(co, mp.inputs[0]); L(mp.outputs[0], ti.inputs[0]); bw = N('ShaderNodeRGBToBW'); L(ti.outputs[0], bw.inputs[0]); px = np.empty(len(im.pixels), np.float32); im.pixels.foreach_get(px); g = px.reshape(-1, 4)[::97, :3] @ np.array([.21, .72, .07]); a_, b_ = np.percentile(g, (4, 96)); weave = mth('DIVIDE', mth('SUBTRACT', bw.outputs[0], float(a_)), float(b_ - a_), True)
    else: weave = fine
    if name == 'hair': weave = noise(150, 3, (1, 1, .12))
    tone = mth('ADD', mth('MULTIPLY', weave, .62), mth('MULTIPLY', mth('SUBTRACT', big, .32), .85), True); col = mix(tone, lo, hi)
    if name in ('camo', 'cover'):   # fictional winter pattern: soft-edged shards of three greys
        v1 = noise(9, 2, (1, 1, .55)); v2 = noise(13, 2, (.6, 1, 1.3)); sharp = lambda v, a: mth('MULTIPLY', mth('SUBTRACT', v, a), 22., True); pat = mix(sharp(v1, .53), (.215, .226, .226), (.082, .092, .095)); pat = mix(sharp(v2, .60), pat, (.036, .042, .043)); shade_ = mth('MULTIPLY_ADD' if False else 'ADD', mth('MULTIPLY', weave, .35), .72); vm = N('ShaderNodeVectorMath'); vm.operation = 'SCALE'; L(pat, vm.inputs[0]); L(shade_, vm.inputs['Scale']); col = vm.outputs[0]
    if name == 'skin':
        at = N('ShaderNodeAttribute'); at.attribute_name = 'red'; col = mix(mth('MULTIPLY', at.outputs['Fac'], .75, True), col, (.36, .10, .065)); at = N('ShaderNodeAttribute'); at.attribute_name = 'dark'; col = mix(mth('MULTIPLY', at.outputs['Fac'], mth('ADD', mth('MULTIPLY', noise(420, 2, (1, 1, .3)), .9), .35), True), col, (.012, .008, .006))
    if name == 'eye':
        at = N('ShaderNodeAttribute'); at.attribute_name = 'iris'; col = mix(mth('MULTIPLY', mth('SUBTRACT', at.outputs['Fac'], .30), 9., True), col, (.055, .026, .012)); col = mix(mth('MULTIPLY', mth('SUBTRACT', at.outputs['Fac'], .84), 12., True), col, (.002, .002, .002))
    dirt = mth('MULTIPLY', mth('SUBTRACT', mth('ADD', mth('MULTIPLY', z.outputs[2], -1.35), mth('MULTIPLY', mid, 1.1)), .02), 1.5, True)   # mud and dust climb from the ground
    if name not in ('eye', 'hair'): col = mix(mth('MULTIPLY', dirt, .42), col, (.105, .083, .060))
    if name in ('oldleather', 'canvas', 'webbing', 'blackleather'): col = mix(mth('MULTIPLY', mth('SUBTRACT', mid, .60), 2.6, True), col, tuple(min(1, c * 1.7) for c in hi))
    sh = N('ShaderNodeVectorMath'); sh.operation = 'SCALE'; L(col, sh.inputs[0]); L(ao, sh.inputs['Scale']); orm = N('ShaderNodeCombineColor'); L(ao, orm.inputs[0]); L(mth('ADD', mth('MULTIPLY', big, .14), rough - .07, True), orm.inputs[1]); orm.inputs[2].default_value = 0
    bp = N('ShaderNodeBump'); bp.inputs['Strength'].default_value = min(1, bump); bp.inputs['Distance'].default_value = .0012 if scan else .0007; L(weave, bp.inputs['Height'])
    if name in ('shirt', 'trouser', 'shawl', 'camo', 'cover', 'knit', 'mask'):   # hanging folds and creases finer than the simulated cloth
        fd = N('ShaderNodeTexNoise'); fd.inputs['Scale'].default_value = 13; fd.inputs['Detail'].default_value = 3; fd.inputs['Distortion'].default_value = 1.1; mp = N('ShaderNodeMapping'); mp.inputs['Scale'].default_value = (1, 1, .30); L(co, mp.inputs[0]); L(mp.outputs[0], fd.inputs['Vector']); rid = mth('ABSOLUTE', mth('SUBTRACT', fd.outputs[0], .5)); b2 = N('ShaderNodeBump'); b2.inputs['Strength'].default_value = .75 if name != 'shawl' else .5; b2.inputs['Distance'].default_value = .030; L(rid, b2.inputs['Height']); L(b2.outputs[0], bp.inputs['Normal'])
    e, d, o = N('ShaderNodeEmission'), N('ShaderNodeBsdfDiffuse'), N('ShaderNodeOutputMaterial'); L(bp.outputs[0], d.inputs['Normal']); return m, sh.outputs[0], orm.outputs[0], e, d, o
fin = {n: finish(n) for n in {o['mat'] for o in made}}
for o in made:
    o.data.materials.clear(); o.data.materials.append(fin[o['mat']][0]); act(o); P_ = np.array([v.co for v in o.data.vertices])
    if o['mat'] == 'skin':   # cold nose, cheeks and lips; brows and stubble
        z0 = ez; f_ = P_[:, 1] > AT['head'][1] + .05; g = lambda x, z, sx, sz: np.exp(-(((np.abs(P_[:, 0]) - x) / sx) ** 2 + ((P_[:, 2] - z0 - z) / sz) ** 2)) * f_
        red = g(0, -.042, .014, .014) * .8 + g(.042, -.045, .02, .016) * .5 + g(0, -.074, .022, .006) * .9; dark = np.clip(g(.034, .021, .022, .0055) * 1.9, 0, 1) + np.clip(g(.026, .004, .016, .0035), 0, 1) * .4
        for n_, a_ in (('red', red), ('dark', np.clip(dark, 0, 1))): o.data.attributes.new(n_, 'FLOAT', 'POINT').data.foreach_set('value', a_.astype(np.float32))
    if o['mat'] == 'eye': c = np.array(o['c']); d_ = (P_ - c) / .0118; o.data.attributes.new('iris', 'FLOAT', 'POINT').data.foreach_set('value', np.clip((d_[:, 1] - .80) / .2, 0, 1).astype(np.float32))
bpy.data.objects.remove(body); sc.render.engine = 'CYCLES'; sc.world = bpy.data.worlds.new('w'); sc.world.light_settings.distance = .16
for o in made:
    for m in list(o.modifiers): o.modifiers.remove(m)
    c = o.data.color_attributes.new('AO', 'FLOAT_COLOR', 'POINT'); o.data.color_attributes.active_color = c
    t = o.data.materials[0].node_tree; out_ = [n for n in t.nodes if n.type == 'OUTPUT_MATERIAL'][0]; t.links.new(fin[o['mat']][4].outputs[0], out_.inputs[0])
sc.cycles.samples = 12 if DRAFT else 32; act(*made); bpy.ops.object.bake(type='AO', target='VERTEX_COLORS')
print('LAYERS', [(o.name, len(o.data.vertices)) for o in made])
if LOOK:   # quick pictures of the detailed version, before anything is reduced
    for m, b, r, e, d, o in fin.values(): t = m.node_tree; t.links.new(b, d.inputs[0]); t.links.new(d.outputs[0], o.inputs[0])
    bpy.ops.wm.save_as_mainfile(filepath=f'{ROOT}/assets/source/work/{who}.blend')
    sun = bpy.data.objects.new('s', bpy.data.lights.new('s', 'SUN')); sun.data.energy = 3.2; sun.data.angle = .02; sun.rotation_euler = (.9, 0, 2.6); sc.collection.objects.link(sun); sc.world.use_nodes = True; bg = sc.world.node_tree.nodes['Background'].inputs[0]; bg.default_value = (.42, .48, .58, 1)
    cam = bpy.data.objects.new('c', bpy.data.cameras.new('c')); cam.data.type = 'ORTHO'; sc.collection.objects.link(cam); sc.camera = cam; sc.view_settings.view_transform = 'AgX'; sc.cycles.samples = 12; sc.render.resolution_x, sc.render.resolution_y = 420, 760
    for k, (d, z, s_) in enumerate((((0, 1, .06), .9, 1.95), ((-.75, .7, .1), .9, 1.95), ((.1, -1, .1), .9, 1.95), ((-.4, 1, .05), 1.58, .56))):
        d = Vector(d).normalized(); cam.data.ortho_scale = s_; cam.location = Vector((0, 0, z)) + d * 4; cam.rotation_euler = d.to_track_quat('Z', 'Y').to_euler(); sc.render.filepath = f'{ROOT}/assets/source/work/{who}_{k}.png'; bpy.ops.render.render(write_still=True)
    sys.exit()

# ---- Reduce, unwrap together, bake, skin ----
BUDGET = {'yusuf': 15000, 'soldier': 8500}[who]; PART = {'coat': 1.5, 'trousers': .9, 'shawl': 1.5, 'skin': 1.6, 'boots': .7, 'vest': .8, 'mask': 1., 'beard': .9, 'cap': .7, 'helmet': .7}; size = 1024 if DRAFT or who == 'soldier' else 2048; lows = []
if who == 'soldier':   # the mask hides nearly all of the face
    k = [o for o in made if o.name.startswith('skin')][0]; bm = bmesh.new(); bm.from_mesh(k.data); bmesh.ops.delete(bm, geom=[v for v in bm.verts if v.co.z > shoulder['R'][2] - .02 and abs(v.co.x) < .2 and not (abs(v.co.z - ez) < .034 and v.co.y > AT['head'][1] + .02)], context='VERTS'); bm.to_mesh(k.data); bm.free()
want = {o: PART.get(o.name.split('.')[0], .22) * len(o.data.vertices) ** .25 for o in made}; tot = sum(want.values())
for o in made:
    l = o.copy(); l.data = o.data.copy(); sc.collection.objects.link(l); n = sum(len(p.vertices) - 2 for p in l.data.polygons); mod(l, 'TRIANGULATE'); mod(l, 'DECIMATE', ratio=min(1, BUDGET * want[o] / tot / n)); apply(l); l.data.materials.clear(); l['hi'] = o.name; lows.append(l)
    for a_ in list(l.data.color_attributes): l.data.color_attributes.remove(a_)
    while l.data.uv_layers: l.data.uv_layers.remove(l.data.uv_layers[0])
    l.data.uv_layers.new(name='UVMap'); l.data.shade_smooth()
act(*lows); bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.uv.smart_project(angle_limit=math.radians(66), island_margin=0, area_weight=.3); bpy.ops.uv.select_all(action='SELECT'); bpy.ops.uv.average_islands_scale(); bpy.ops.uv.pack_islands(margin=.003, rotate=True); bpy.ops.object.mode_set(mode='OBJECT')
final = bpy.data.materials.new(who); final.use_nodes = True; t = final.node_tree; pb = t.nodes['Principled BSDF']; tn = t.nodes.new('ShaderNodeTexImage')
for l in lows: l.data.materials.append(final)
rb = sc.render.bake; rb.use_selected_to_active = True; rb.cage_extrusion = .012; rb.max_ray_distance = .03; rb.margin = 6; rb.use_clear = False; sc.cycles.samples = 4; imgs = {}
for kind in ('base', 'orm', 'normal'):
    im = bpy.data.images.new(f'{who}_{kind}', size, size); im.colorspace_settings.name = 'sRGB' if kind == 'base' else 'Non-Color'; im.generated_color = (.5, .5, 1, 1) if kind == 'normal' else (1, .9, 0, 1) if kind == 'orm' else (.20, .17, .13, 1); imgs[kind] = im; tn.image = im; t.nodes.active = tn
    for m, b, r, e, d, o in fin.values(): q = m.node_tree; (q.links.new(d.outputs[0], o.inputs[0]) if kind == 'normal' else (q.links.new(b if kind == 'base' else r, e.inputs[0]), q.links.new(e.outputs[0], o.inputs[0])))
    for l in lows:
        h = bpy.data.objects[l['hi']]
        for x in lows + made: x.hide_render = x not in (l, h)
        bpy.ops.object.select_all(action='DESELECT'); h.select_set(True); l.select_set(True); bpy.context.view_layer.objects.active = l; bpy.ops.object.bake(type='NORMAL' if kind == 'normal' else 'EMIT')
    im.pack()
N, L = t.nodes.new, t.links.new; tn.image = imgs['base']; r, n = N('ShaderNodeTexImage'), N('ShaderNodeTexImage'); r.image, n.image = imgs['orm'], imgs['normal']; se, nm = N('ShaderNodeSeparateColor'), N('ShaderNodeNormalMap'); L(tn.outputs[0], pb.inputs['Base Color']); L(r.outputs[0], se.inputs[0]); L(se.outputs[1], pb.inputs['Roughness']); L(se.outputs[2], pb.inputs['Metallic']); L(n.outputs[0], nm.inputs['Color']); L(nm.outputs[0], pb.inputs['Normal'])
def tree(ids): k = kdtree.KDTree(len(ids)); [k.insert(Vector(V[i]), int(i)) for i in ids]; k.balance(); return k
kd, arms_, rest_ = tree(body_v), tree(body_v[armed[body_v] > .5]), tree(body_v[armed[body_v] <= .5])
def nearest(k, co, n): q = sum(w[i] / (d + .004) for _, i, d in k.find_n(co, n)); return q / q.sum()
ix = {b: i for i, b in enumerate(BONES)}
for l in lows:
    l.hide_render = False; hi = bpy.data.objects[l['hi']]; g = [l.vertex_groups.new(name=b) for b in BONES]; kind = hi.name.split('.')[0]; sl = l.vertex_groups.get('sleeve'); arm_of = [next((x.weight for x in v.groups if sl and x.group == sl.index), 0.) for v in l.data.vertices]
    for g_ in list(l.vertex_groups):
        if g_.name not in BONES: l.vertex_groups.remove(g_)
    g = {b: l.vertex_groups[b] for b in BONES}; lone = hi.get('bone')
    for v in l.data.vertices:
        if lone: g[lone].add([v.index], 1, 'REPLACE'); continue
        z = v.co.z; q = nearest(rest_ if kind in ('coat', 'trousers') else kd, v.co, 8 if kind in ('coat', 'shawl', 'trousers') else 3)
        if kind == 'trousers' and z > knee + .04: v.co -= v.normal * (.022 * st(knee + .04, knee + .12, z))   # room under the skirt for a raised knee
        if kind == 'coat' and z < crotch + .10:   # the skirt follows both legs a little, less at the front seam
            k = st(crotch + .10, crotch - .10, z) * .96; sd = st(-.05, .05, v.co.x); q = np.zeros(len(BONES)); q[ix['hips']] = 1 - k; q[ix['thighR']] = k * sd; q[ix['thighL']] = k * (1 - sd)
        if kind == 'coat' and arm_of[v.index] > .01: a_ = arm_of[v.index]; q = q * (1 - a_) + nearest(arms_, v.co, 8) * a_
        if kind == 'shawl': a_ = q[[ix['armL'], ix['armR'], ix['foreL'], ix['foreR'], ix['handL'], ix['handR']]].sum(); sd = 'R' if v.co.x > 0 else 'L'; q = np.zeros(len(BONES)); q[ix[f'arm{sd}']] = min(.55, a_ * .6); sw = st(shoulder['R'][2] + .02, shoulder['R'][2] - .30, z) * (1 - q[ix[f'arm{sd}']]); q[ix['shawl']] = sw; q[ix['chest']] = 1 - sw - q[ix[f'arm{sd}']]
        for i in np.argsort(-q)[:4]:
            if q[i] > .02: g[BONES[i]].add([v.index], float(q[i]), 'REPLACE')
# The helmet stays a piece of its own: a round can take it off
hats = [l for l in lows if l['hi'].split('.')[0] in ('helmet', 'band')]; names = [(who, [l for l in lows if l not in hats])] + ([('helmet', hats)] if hats else []); bodies = []
for name, ps in names: act(*ps); (bpy.ops.object.join() if len(ps) > 1 else None); man = bpy.context.view_layer.objects.active; bodies.append(man); man['final'] = name
[bpy.data.objects.remove(o) for o in made]
for man in bodies: man.name = man.data.name = man['final']
# Every bone points straight up, so in the game all of them rest at zero turn and rotate in world directions
arm = bpy.data.objects.new('rig', bpy.data.armatures.new('rig')); sc.collection.objects.link(arm); act(arm); bpy.ops.object.mode_set(mode='EDIT')
for b in BONES: e = arm.data.edit_bones.new(b); e.head = Vector(AT[b]); e.tail = e.head + Vector((0, 0, .06)); e.parent = arm.data.edit_bones[PARENT[b]] if PARENT[b] else None
bpy.ops.object.mode_set(mode='OBJECT')
for man in bodies: man.parent = arm; mod(man, 'ARMATURE', object=arm)
act(*bodies, arm)
bpy.ops.export_scene.gltf(filepath=f'{ROOT}/assets/people/{who}.glb', use_selection=True, export_yup=True, export_animations=False, export_image_format='WEBP', export_image_quality=86, export_skins=True, export_vertex_color='NONE'); print('PERSON', who, [(m.name, sum(len(p.vertices) - 2 for p in m.data.polygons)) for m in bodies], 'tris')
