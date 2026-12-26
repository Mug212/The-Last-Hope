"""Right hand in a fingerless wool glove with four poses, and a wool sleeve, from the CC0 MakeHuman body. Writes assets/people/hands.glb
Game axes for the hand: fingers -Z, back of the hand +Y, thumb -X, origin in the palm. Built directly in those axes, then exported."""
import bpy, json, os, math
import numpy as np
ROOT = os.getcwd(); MH = ROOT + '/assets/source/makehuman/'; bpy.ops.wm.read_factory_settings(use_empty=True); sc = bpy.context.scene
V, UV, F, FT, group = [], [], [], [], ''
for line in open(MH + 'base.obj'):
    p = line.split()
    if not p: continue
    if p[0] == 'v': V.append([float(q) for q in p[1:4]])
    elif p[0] == 'vt': UV.append([float(q) for q in p[1:3]])
    elif p[0] == 'g': group = p[1]
    elif p[0] == 'f' and group == 'body': F.append([int(q.split('/')[0]) - 1 for q in p[1:]]); FT.append([int(q.split('/')[1]) - 1 for q in p[1:]])
V = np.array(V) * .1; UV = np.array(UV); rig = json.load(open(MH + 'default.mhskel')); W = json.load(open(MH + 'default_weights.mhw'))['weights']
J = lambda n, e: V[rig['joints'][f'{n}____{e}']].mean(0); unit = lambda a: a / np.linalg.norm(a)
fing = {i: [J(f'finger{i}-{k}.R', 'head') for k in (1, 2, 3)] + [J(f'finger{i}-3.R', 'tail')] for i in range(1, 6)}
wrist = J('wrist.R', 'head'); d = unit(np.mean([fing[i][1] - fing[i][0] for i in (2, 3, 4, 5)], 0)); bend = np.mean([unit(fing[i][3] - fing[i][2]) - unit(fing[i][1] - fing[i][0]) for i in (2, 3, 4, 5)], 0)
palm = unit(bend - d * (bend @ d)); knuckle = np.mean([fing[i][0] for i in (2, 3, 4, 5)], 0); C = knuckle - d * .038 + palm * .016
R = np.array([np.cross(-palm, -d), -palm, -d]); print('thumb x', (R @ (fing[1][3] - C)).round(3), 'wrist', (R @ (wrist - C)).round(3), 'middle tip', (R @ (fing[3][3] - C)).round(3))
P = (V - C) @ R.T; fing = {k: [(R @ (q - C)) for q in v] for k, v in fing.items()}; wrist = R @ (wrist - C)
# Weights: finger bones by themselves, everything else stays with the palm
n = len(P); w = np.zeros((n, 16))
for i in range(1, 6):
    for k in (1, 2, 3):
        for vi, q in W[f'finger{i}-{k}.R']: w[vi, (i - 1) * 3 + k] += q
arm = np.zeros(n)
for b in rig['bones']:
    if b.endswith('.R') and (b.startswith(('metacarpal', 'wrist', 'lowerarm02', 'lowerarm01', 'finger'))):
        for vi, q in W.get(b, []): arm[vi] += q
s = w.sum(1, keepdims=True); w[:, 0] = np.clip(1 - s[:, 0], 0, 1); w /= w.sum(1, keepdims=True)
# Past the wrist the glove narrows to a stub, so it stays inside the sleeve however the wrist is bent
back = np.clip((P[:, 2] - wrist[2] - .004) / .040, 0, 1); near_ = (arm > .3) & (back > 0); P[near_, :2] = wrist[:2] + (P[near_, :2] - wrist[:2]) * (1 - .62 * (back * back * (3 - 2 * back)))[near_, None]
use = [k for k, f in enumerate(F) if all(arm[v] > .5 and P[v][2] < wrist[2] + .052 for v in f)]; ids = sorted({v for k in use for v in F[k]}); remap = {v: i for i, v in enumerate(ids)}
def rot(axis, a):
    x, y, z = unit(axis); c, s_ = math.cos(a), math.sin(a); K = np.array([[0, -z, y], [z, 0, -x], [-y, x, 0]]); return np.eye(3) + s_ * K + (1 - c) * K @ K
def pose(curl, thumb):
    """curl: finger -> three angles; thumb: (towards palm, across, flex2, flex3) in degrees."""
    out = P[ids] * 0; ww = w[ids]; out += ww[:, :1] * P[ids]
    for i in range(1, 6):
        M, T = np.eye(3), np.zeros(3); q = fing[i]
        for k in range(3):
            seg = unit(q[k + 1] - q[k])
            if i > 1:
                L = rot(np.cross(seg, [0, -1, 0]), math.radians(curl[i][k]))
                if k == 0: L = L @ rot([0, 1, 0], -math.atan2(-seg[0], -seg[2]) * .75 + math.radians((i - 3) * -1.2) * 0)
            else:
                L = np.eye(3)
                if k == 0: L = rot([0, 0, -1], math.radians(-thumb[0])) @ rot([0, 1, 0], math.radians(-thumb[1]))
                else: L = rot(np.cross(seg, [.75, -.65, 0]), math.radians(thumb[k + 1]))
            pv = M @ q[k] + T; M = M @ L if False else (M @ L); T = pv - M @ q[k]
            out += ww[:, (i - 1) * 3 + k + 1:(i - 1) * 3 + k + 2] * (P[ids] @ M.T + T)
    return out
all4 = lambda a, b, c, idx=None: {2: idx or (a, b, c), 3: (a, b, c), 4: (a + 3, b + 2, c), 5: (a + 6, b + 3, c)}
POSES = {'relaxed': pose(all4(14, 22, 12), (10, 8, 8, 8)), 'grip': pose(all4(62, 78, 38, (34, 48, 22)), (42, 26, 18, 20)), 'hold': pose(all4(40, 62, 40), (22, -2, 6, 10)), 'pinch': pose(all4(48, 52, 22, (44, 46, 18)), (48, 30, 10, 16))}
# Bare fingers from the first joint on (thumb: from the last joint), the rest is knitted glove
along = np.full(len(ids), -1.)
for i in range(1, 6):
    q = fing[i]; k0 = 1 if i == 1 else 0; seg = q[k0 + 1] - q[k0]; L_ = np.linalg.norm(seg); own = w[ids][:, (i - 1) * 3 + 1:(i - 1) * 3 + 4].sum(1) > .5
    t_ = ((P[ids] - q[k0]) @ seg) / L_ ** 2; along = np.where(own, t_, along)
bare = along > .62
tips = np.array([np.exp(-np.linalg.norm(P[ids] - fing[i][3], axis=1) ** 2 / .00016) for i in range(1, 6)]).max(0); joints_ = np.array([np.exp(-np.linalg.norm(P[ids] - fing[i][2 if i > 1 else 2], axis=1) ** 2 / .00007) for i in range(1, 6)]).max(0)
def build(co, name):
    me = bpy.data.meshes.new(name); me.from_pydata([(x, -z, y) for x, y, z in co], [], [[remap[v] for v in F[k]] for k in use]); uv = me.uv_layers.new(name='UVMap'); li = 0
    for k in use:
        for t in FT[k]: uv.data[li].uv = UV[t] * 7.5; li += 1
    o = bpy.data.objects.new(name, me); sc.collection.objects.link(o); bpy.ops.object.select_all(action='DESELECT'); o.select_set(True); bpy.context.view_layer.objects.active = o
    for n_ in ('glove', 'skin'): me.materials.append(bpy.data.materials.get(n_) or bpy.data.materials.new(n_))
    for p_ in me.polygons: p_.material_index = int(np.mean([bare[v] for v in p_.vertices]) > .5); p_.use_smooth = True
    g_ = o.vertex_groups.new(name='wool'); edge = {v for p_ in me.polygons if p_.material_index == 0 for v in p_.vertices}; g_.add([int(v) for v in edge], 1., 'REPLACE')
    for a_, val in (('tip', tips), ('joint', joints_)): at_ = me.attributes.new(a_, 'FLOAT', 'POINT'); at_.data.foreach_set('value', val.astype(np.float32))
    dsp = o.modifiers.new('thick', 'DISPLACE'); dsp.strength = .0028; dsp.mid_level = 0; dsp.vertex_group = 'wool'; m = o.modifiers.new('s', 'SUBSURF'); m.levels = 1
    for q in ('thick', 's'): bpy.ops.object.modifier_apply(modifier=q)
    return o
obs = {k: build(c, k) for k, c in POSES.items()}; hand = obs['relaxed']; hand.name = 'hand'; hand.shape_key_add(name='Basis')
for k in ('grip', 'hold', 'pinch'):
    key = hand.shape_key_add(name=k, from_mix=False)
    for a, b in zip(key.data, obs[k].data.vertices): a.co = b.co
    if k != 'grip': bpy.data.objects.remove(obs[k])
def shade(o, keep):
    """Darken creases, stored on the vertices."""
    c = o.data.color_attributes.new('AO', 'FLOAT_COLOR', 'POINT'); o.data.color_attributes.active_color = c; bpy.ops.object.select_all(action='DESELECT'); o.select_set(True); bpy.context.view_layer.objects.active = o
    for h in sc.objects: h.hide_render = h is not o
    if not o.data.materials: o.data.materials.append(bpy.data.materials.new(keep))
    sc.render.engine = 'CYCLES'; sc.cycles.samples = 24; bpy.ops.object.bake(type='AO', target='VERTEX_COLORS'); return np.array([q.color[0] for q in c.data])
if sc.world is None: sc.world = bpy.data.worlds.new('w')
sc.world.light_settings.distance = .05
ao = shade(obs['grip'], 'glove'); bpy.data.objects.remove(obs['grip'])
c = hand.data.color_attributes.new('AO', 'FLOAT_COLOR', 'POINT'); hand.data.color_attributes.active_color = c; N_ = len(hand.data.vertices); get = lambda n: np.array([q.value for q in hand.data.attributes[n].data])
isbare = np.zeros(N_, bool)
for p_ in hand.data.polygons:
    if p_.material_index == 1: isbare[list(p_.vertices)] = True
shade_ = np.clip(.35 + .75 * ao, 0, 1); red = np.clip(get('tip') * .8 + get('joint') * .7, 0, 1); rgb = np.repeat(shade_[:, None], 3, 1) * np.where(isbare[:, None], np.stack([1 + 0 * red, 1 - .26 * red, 1 - .30 * red], 1), 1.)   # cold, reddened fingers
c.data.foreach_set('color', np.concatenate([rgb, np.ones((N_, 1))], 1).ravel().astype(np.float32)); hand.data.shade_smooth()
# Sleeve: unit length along game +Y from wrist to elbow. Creases gather towards the elbow; turned cuff with ribbing
A, H = 56, 64; v, f, uvs = [], [], []; rng = np.random.default_rng(3); fold = [(rng.uniform(.12, 1), rng.uniform(0, 6.28), rng.uniform(.02, .05), rng.uniform(.4, 1)) for _ in range(34)]
def radius(u, a):
    r = .0385 + .017 * u ** .8; r *= 1 + .10 * math.cos(a) ** 2
    for u0, a0, wd, k in fold:
        g = (u - u0 - .035 * math.sin(a - a0)) / wd; near = .5 + .5 * math.cos(a - a0); r += (.0052 * k * near * math.exp(-g * g) - .0040 * k * near * math.exp(-(g - 1.25) ** 2)) * min(1, u * 5)
    if u < .10: r = .0405 + .0006 * math.cos(a * 34) + .0022 * math.sin(min(1, u / .018) * 1.57)
    elif u < .118: r = .0372
    return r
us = [0, 0, .004, .01] + [.02 + .08 * i / 5 for i in range(6)] + [.102, .11, .118] + [.125 + .875 * i / (H - 14) for i in range(H - 13)]
for j, u in enumerate(us):
    for i in range(A + 1): a = 2 * math.pi * i / A; r = radius(u, a) * (.8 if j == 0 else 1); v.append((math.cos(a) * r, -math.sin(a) * r, u)); uvs.append((i / A * .30, u * .45))
for j in range(len(us) - 1):
    for i in range(A): q = j * (A + 1) + i; f.append((q, q + A + 1, q + A + 2, q + 1))
me = bpy.data.meshes.new('sleeve'); me.from_pydata(v, [], f); uv = me.uv_layers.new(name='UVMap')
for p in me.polygons:
    for li in p.loop_indices: uv.data[li].uv = uvs[me.loops[li].vertex_index]
sl = bpy.data.objects.new('sleeve', me); sc.collection.objects.link(sl); me.shade_smooth(); 
c = me.color_attributes.new('AO', 'FLOAT_COLOR', 'POINT'); me.color_attributes.active_color = c; r_ = np.array([math.hypot(q[0], q[1]) for q in v]).reshape(-1, A + 1); from_mean = r_ - np.array([[.0385 + .017 * u ** .8 for _ in range(A + 1)] for u in us]); val = np.clip(.8 + from_mean * 34, .5, 1.1).ravel(); c.data.foreach_set('color', np.repeat(val, 4).astype(np.float32)); me.materials.append(bpy.data.materials.new('wool'))
for o in sc.objects: o.hide_render = False
bpy.ops.object.select_all(action='SELECT'); bpy.ops.export_scene.gltf(filepath=ROOT + '/assets/people/hands.glb', use_selection=True, export_materials='EXPORT', export_vertex_color='ACTIVE', export_all_vertex_colors=False, export_morph=True, export_morph_normal=True, export_yup=True, export_animations=False)
print('HAND tris', sum(len(p.vertices) - 2 for p in hand.data.polygons), 'SLEEVE tris', len(f) * 2)
# Contact sheet
sc.view_settings.view_transform = 'Standard'; sc.render.resolution_x, sc.render.resolution_y = 420, 420; sc.cycles.samples = 16; sun = bpy.data.objects.new('s', bpy.data.lights.new('s', 'SUN')); sun.data.energy = 3; sun.rotation_euler = (.7, .4, 0); sc.collection.objects.link(sun); sc.world.use_nodes = True; sc.world.node_tree.nodes['Background'].inputs[0].default_value = (.5, .55, .6, 1)
cam = bpy.data.objects.new('c', bpy.data.cameras.new('c')); cam.data.type = 'ORTHO'; cam.data.ortho_scale = .26; sc.collection.objects.link(cam); sc.camera = cam; from mathutils import Vector; sl.hide_render = True
for n_, k in enumerate(('Basis', 'grip', 'hold', 'pinch')):
    for q in hand.data.shape_keys.key_blocks[1:]: q.value = 1 if q.name == k else 0
    for m_, d_ in enumerate(((-1, .1, .15), (.3, -.5, 1), (0, 0, -1))): dv = Vector(d_).normalized(); cam.location = dv + Vector((0, .03, 0)); cam.rotation_euler = dv.to_track_quat('Z', 'Y').to_euler(); sc.render.filepath = f'{ROOT}/assets/source/work/hand_{m_}_{n_}.png'; bpy.ops.render.render(write_still=True)
