"""Broadleaf trees grown here from a scanned bark and scanned leaves, and the forest floor's ferns, nettles and bushes.
Writes assets/trees/leafy.glb and plants.glb, and pictures for tools/pack_leafy.py, which must run next.
blender -b --factory-startup --python tools/blender/leafy.py -- [card] [mesh] [plants] [far]"""
import bpy, sys, os, math, random
import numpy as np
from mathutils import Vector as V, Matrix, Euler
ROOT = os.getcwd(); SRC = ROOT + '/assets/source/models/'; OUT = ROOT + '/assets/trees/'; TMP = ROOT + '/assets/source/work/'; os.makedirs(TMP, exist_ok=True)
want = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []; want = want or ['card', 'mesh', 'plants', 'far']
bpy.ops.wm.read_factory_settings(use_empty=True); sc = bpy.context.scene
def img(p, data=False): i = bpy.data.images.load(p); i.colorspace_settings.name = 'Non-Color' if data else 'sRGB'; return i
def borrow(file, names):
    with bpy.data.libraries.load(f'{SRC}{file}/{file}.blend') as (a, b): b.objects = [n for n in names if n in a.objects]
    return b.objects
def glow(name, color=None, alpha=None, ao=False, normal=False, cut=.35):
    """Paints with no light at all: the game brings the light."""
    m = bpy.data.materials.get(name) or bpy.data.materials.new(name); m.use_nodes = True; t = m.node_tree; t.nodes.clear(); N, link = t.nodes.new, t.links.new; out, em = N('ShaderNodeOutputMaterial'), N('ShaderNodeEmission')
    if normal:
        s, c, nv = N('ShaderNodeSeparateXYZ'), N('ShaderNodeCombineXYZ'), N('ShaderNodeVertexColor'); nv.layer_name = 'NRM'; link(nv.outputs[0], s.inputs[0])
        for k, sign in ((0, .5), (1, -.5)): q = N('ShaderNodeMath'); q.operation = 'MULTIPLY_ADD'; link(s.outputs[k], q.inputs[0]); q.inputs[1].default_value = sign; q.inputs[2].default_value = .5; link(q.outputs[0], c.inputs[k])
        link(c.outputs[0], em.inputs[0])
    else:
        d = N('ShaderNodeTexImage'); d.image = img(color)
        if ao: vc, mx = N('ShaderNodeVertexColor'), N('ShaderNodeVectorMath'); vc.layer_name = 'AO'; mx.operation = 'MULTIPLY'; link(d.outputs[0], mx.inputs[0]); link(vc.outputs[0], mx.inputs[1]); link(mx.outputs[0], em.inputs[0])
        else: link(d.outputs[0], em.inputs[0])
    if alpha:
        a, tp, mix, th = N('ShaderNodeTexImage'), N('ShaderNodeBsdfTransparent'), N('ShaderNodeMixShader'), N('ShaderNodeMath'); a.image = img(alpha, True); th.operation = 'GREATER_THAN'; th.inputs[1].default_value = cut
        link(a.outputs['Alpha' if alpha == color else 'Color'], th.inputs[0]); link(th.outputs[0], mix.inputs[0]); link(tp.outputs[0], mix.inputs[1]); link(em.outputs[0], mix.inputs[2]); link(mix.outputs[0], out.inputs[0])
    else: link(em.outputs[0], out.inputs[0])
    return m
def studio(w, h, samples):
    sc.render.engine = 'CYCLES'; sc.cycles.samples = samples; sc.cycles.transparent_max_bounces = 64; sc.cycles.max_bounces = 0; sc.cycles.use_denoising = False; sc.render.film_transparent = True; sc.view_settings.view_transform = 'Standard'
    sc.render.image_settings.file_format = 'PNG'; sc.render.image_settings.color_mode = 'RGBA'; sc.render.resolution_x, sc.render.resolution_y = w, h; sc.render.threads_mode = 'FIXED'; sc.render.threads = 6
    c = bpy.data.objects.get('cam') or bpy.data.objects.new('cam', bpy.data.cameras.new('cam')); c.data.type = 'ORTHO'; c.name in sc.collection.objects or sc.collection.objects.link(c); sc.camera = c; return c

T = 'tree_small_02'
if 'card' in want:   # one spray of leaves, a metre across, as a flat picture
    random.seed(8); tw = borrow(T, [f'{T}_leaves_{k}_LOD1' for k in 'abcd']); tex = f'{SRC}{T}/textures/{T}_leaves_'; m = glow('spray', tex + 'diff_1k.png', tex + 'alpha_1k.png'); made = []
    for i in range(58):
        o = tw[i % 4]; q = bpy.data.objects.new(f's{i}', o.data); o.data.materials.clear(); o.data.materials.append(m); a = i * 2.39996 + random.uniform(-.3, .3); r = -.12 + .42 * (i / 58) ** .7; q.location = (math.cos(a) * r, math.sin(a) * r, random.uniform(-.05, .05)); q.rotation_euler = (random.uniform(-.5, .5), random.uniform(-.5, .5), a - 1.57 + random.uniform(-.7, .7)); q.scale = [random.uniform(.7, 1.05)] * 3; sc.collection.objects.link(q); made.append(q)
    c = studio(512, 512, 16); c.location = (0, 0, 5); c.rotation_euler = (0, 0, 0); c.data.ortho_scale = 1.12; sc.render.filepath = TMP + 'spray.png'; bpy.ops.render.render(write_still=True); [bpy.data.objects.remove(q) for q in made]; print('CARD done')

# name, height, crown radius, where the crown starts, shape, limbs, how steep they rise, leaf cards, their size, trunk radius
KINDS = [('walnut', 11., 4.3, .24, 'round', 11, .55, 300, 1.55, .27), ('poplar', 18., 1.75, .12, 'spire', 30, 1.35, 300, 1.25, .21), ('apricot', 5.4, 2.7, .26, 'round', 8, .6, 170, 1.0, .13)]
def grow(name, H, R, start, shape, limbs, rise, cards, size, tr, seed):
    rn = random.Random(seed); vs, fs, uv, mi, nor, ao = [], [], [], [], [], []
    crown = (lambda t: math.sin(math.pi * min(1, .12 + .88 * t) ** .85) ** .6) if shape == 'round' else (lambda t: (math.sin(math.pi * min(1, .06 + .94 * t) ** .7)) ** .55 * (1.05 - .35 * t))
    mid = V((0, 0, H * (start + (1 - start) * .48)))
    def tube(pts, radii, seg, shade_=1.):
        base = len(vs); L = 0.
        for i, (p, r) in enumerate(zip(pts, radii)):
            d = (pts[min(i + 1, len(pts) - 1)] - pts[max(i - 1, 0)]).normalized(); a = d.orthogonal().normalized(); b = d.cross(a); L += (p - pts[i - 1]).length if i else 0
            for k in range(seg): f = 6.2832 * k / seg; n = a * math.cos(f) + b * math.sin(f); vs.append(p + n * r); nor.append(n); ao.append(shade_)
        for i in range(len(pts) - 1):
            l0 = sum((pts[j + 1] - pts[j]).length for j in range(i)); l1 = l0 + (pts[i + 1] - pts[i]).length
            for k in range(seg): j = (k + 1) % seg; q = [base + i * seg + k, base + i * seg + j, base + (i + 1) * seg + j, base + (i + 1) * seg + k]; w = [(k / seg * 1.0, l0 * .5), ((k + 1) / seg * 1.0, l0 * .5), ((k + 1) / seg * 1.0, l1 * .5), (k / seg * 1.0, l1 * .5)]; fs.extend([(q[0], q[1], q[2]), (q[0], q[2], q[3])]); uv.extend([w[0], w[1], w[2], w[0], w[2], w[3]]); mi.extend([0, 0])
    n = 9; lean = V((rn.uniform(-.05, .05), rn.uniform(-.05, .05), 0)) * H; trunk = [V((0, 0, -.3))] + [lean * t * t + V((.05 * H * .3 * math.sin(t * 5 + seed), .05 * H * .3 * math.cos(t * 4), H * (.9 if shape == 'spire' else .74) * t)) for t in [i / n for i in range(n + 1)]]
    trunk[1] = V((0, 0, .02)); tube(trunk, [tr * 1.5, tr * 1.22] + [tr * (1 - .82 * i / n) for i in range(1, n + 1)], 9, .75); tips = []
    for i in range(limbs):
        t = start + (.74 - start) * (i + rn.random() * .6) / limbs if shape != 'spire' else start + (.86 - start) * (i + rn.random() * .5) / limbs; at = min(len(trunk) - 2, 1 + int(t / (.9 if shape == 'spire' else .74) * n)); p = trunk[at].lerp(trunk[at + 1], rn.random()); a = i * 2.39996 + rn.uniform(-.4, .4); e = rise * rn.uniform(.75, 1.2); reach_ = R * crown((p.z / H - start) / (1 - start) + .12) * rn.uniform(.8, 1.05); d = V((math.cos(a) * math.cos(e), math.sin(a) * math.cos(e), math.sin(e))); L = reach_ / max(.35, math.cos(e))
        pts = [p + d * L * s + V((0, 0, .16 * L * s * s)) + V((rn.uniform(-1, 1), rn.uniform(-1, 1), rn.uniform(-1, 1))) * .05 * L * s for s in (0, .3, .62, 1.)]; r0 = tr * (.46 if shape == 'round' else .26) * (1 - .5 * t); tube(pts, [r0, r0 * .75, r0 * .48, r0 * .16], 5, .6); tips += [(pts[2], 1.), (pts[3], 1.)]
        for _ in range(3 if shape == 'round' else 1):
            s = rn.uniform(.35, .85); q = pts[1].lerp(pts[3], (s - .3) / .7); w = (d + V((rn.uniform(-1, 1), rn.uniform(-1, 1), rn.uniform(-.25, .8))) * .8).normalized(); l = L * rn.uniform(.25, .45); e_ = q + w * l; tube([q, q.lerp(e_, .5) + V((0, 0, .04 * l)), e_], [r0 * .4, r0 * .28, r0 * .1], 4, .6); tips.append((e_, 1.)); tips.append((q.lerp(e_, .5), .8))
    zlo, zhi = H * start * .92, H
    for i in range(cards):
        if i < len(tips): c = tips[i][0] + V((rn.gauss(0, 1), rn.gauss(0, 1), rn.gauss(0, 1))) * size * .1   # no bare ends
        elif i % 5 < 3: c = rn.choice(tips)[0] + V((rn.gauss(0, 1), rn.gauss(0, 1), rn.gauss(0, .8))) * size * .34
        else: t = rn.random() ** .85; a = rn.random() * 6.283; k = R * crown(t) * (.72 + .3 * rn.random()); c = V((math.cos(a) * k, math.sin(a) * k, zlo + (zhi - zlo) * t * .97)) + lean * t
        t = min(1, max(0, (c.z - zlo) / (zhi - zlo))); edge = R * crown(t) + .15; rad = math.hypot(c.x - lean.x * t, c.y - lean.y * t)
        if rad > edge: c.x *= edge / rad; c.y *= edge / rad
        out = (c - mid); out.z *= .8; out = (out.normalized() + V((0, 0, .25))).normalized(); face = (out + V((rn.gauss(0, 1), rn.gauss(0, 1), rn.gauss(0, 1))) * .55).normalized(); x = face.orthogonal().normalized(); x = Matrix.Rotation(rn.random() * 6.283, 3, face) @ x; y = face.cross(x); s = size * rn.uniform(.75, 1.15) / 2; b = len(vs); depth = min(1, rad / edge) ** 1.3 * .62 + .38 * t; g = .34 + .7 * depth
        for a, d in ((-1, -1), (1, -1), (1, 1), (-1, 1)): vs.append(c + x * a * s + y * d * s - face * s * .22); nor.append(((vs[-1] - mid).normalized() * .8 + out * .5 + V((0, 0, .2))).normalized()); ao.append(g * rn.uniform(.92, 1.05))
        vs.append(c + face * s * .14); nor.append(out); ao.append(min(1.05, g * 1.05))
        for a, d, u, w in ((0, 1, (0, 0), (1, 0)), (1, 2, (1, 0), (1, 1)), (2, 3, (1, 1), (0, 1)), (3, 0, (0, 1), (0, 0))): fs.append((b + a, b + d, b + 4)); uv.extend([u, w, (.5, .5)]); mi.append(1)
    me = bpy.data.meshes.new(name); me.from_pydata(vs, [], fs); [me.materials.append(bpy.data.materials.get(k) or bpy.data.materials.new(k)) for k in ('leafy_wood', 'leafy_leaf')]; me.polygons.foreach_set('material_index', mi); me.uv_layers.new(name='UVMap').data.foreach_set('uv', np.array(uv, np.float32).ravel())
    N = np.array(nor, np.float32); vm = np.empty(len(me.loops), np.int32); me.loops.foreach_get('vertex_index', vm); me.shade_smooth(); me.normals_split_custom_set(N[vm].tolist())
    A = np.clip(np.array(ao, np.float32), 0, 1); c = me.color_attributes.new('AO', 'FLOAT_COLOR', 'POINT'); c.data.foreach_set('color', np.stack([A, A, A, np.ones_like(A)], 1).ravel()); q = me.color_attributes.new('NRM', 'FLOAT_COLOR', 'POINT'); q.data.foreach_set('color', np.hstack([N, np.ones((len(N), 1), np.float32)]).ravel()); me.color_attributes.active_color = c; me.color_attributes.render_color_index = 0
    o = bpy.data.objects.new(name, me); sc.collection.objects.link(o); print('TREE', name, 'height %.2f' % max(v.z for v in vs), 'tris', len(fs), 'leaf', mi.count(1)); return o
def pick(objs): bpy.ops.object.select_all(action='DESELECT'); [o.select_set(True) for o in objs]; bpy.context.view_layer.objects.active = objs[0]
if 'mesh' in want or 'far' in want: trees = [grow(*k, 5 + i) for i, k in enumerate(KINDS)]
if 'mesh' in want: pick(trees); bpy.ops.export_scene.gltf(filepath=OUT + 'leafy.glb', use_selection=True, export_materials='PLACEHOLDER', export_vertex_color='ACTIVE', export_all_vertex_colors=False, export_yup=True, export_animations=False)

if 'plants' in want:   # name, file, object, how many times larger, and its quarter of the shared picture
    P = [('fern_a', 'fern_02', 'fern_02_a', 1.25, 0), ('fern_b', 'fern_02', 'fern_02_b', 1.05, 0), ('fern_c', 'fern_02', 'fern_02_d', 1.3, 0), ('nettle_a', 'nettle_plant', 'nettle_plant_tall_a_LOD3', 3.2, 1), ('nettle_b', 'nettle_plant', 'nettle_plant_tall_b_LOD3', 3.0, 1),
         ('bush_a', 'shrub_01', 'shrub_01_a_LOD3', 4.2, 2), ('bush_b', 'shrub_01', 'shrub_01_b_LOD3', 4.0, 2), ('bush_c', 'shrub_01', 'shrub_01_c_LOD3', 3.6, 2), ('herb_a', 'shrub_04', 'shrub_04_a_LOD2', 2.4, 3), ('herb_b', 'shrub_04', 'shrub_04_c_LOD2', 2.2, 3)]
    keep = []; mat = bpy.data.materials.new('plants')
    for name, file, obj, big, cell in P:
        src = borrow(file, [obj])[0]; me = src.data.copy(); o = bpy.data.objects.new(name, me); me.name = name; sc.collection.objects.link(o); n = len(me.loops); uv = np.empty(n * 2, np.float32)
        if me.uv_layers: me.uv_layers[0].data.foreach_get('uv', uv)
        else: q = np.empty(n * 3, np.float32); me.attributes['UVMap'].data.foreach_get('vector', q); uv = q.reshape(-1, 3)[:, :2].ravel()
        uv = uv.reshape(-1, 2); print('PLANT', name, 'uv', uv.min(0).round(2), uv.max(0).round(2), 'faces', len(me.polygons)); uv = np.clip(uv, .002, .998) * .5 + np.array([cell % 2, cell // 2]) * .5
        while me.uv_layers: me.uv_layers.remove(me.uv_layers[0])
        'UVMap' in me.attributes and me.attributes.remove(me.attributes['UVMap']); me.uv_layers.new(name='UVMap').data.foreach_set('uv', uv.astype(np.float32).ravel()); co = np.empty(len(me.vertices) * 3, np.float32); me.vertices.foreach_get('co', co); co = co.reshape(-1, 3) * big; co[:, 2] -= co[:, 2].min() + .02; me.vertices.foreach_set('co', co.ravel()); me.materials.clear(); me.materials.append(mat); me.polygons.foreach_set('material_index', np.zeros(len(me.polygons), np.int32))
        r = np.hypot(co[:, 0], co[:, 1]); A = np.clip(.4 + .6 * np.clip(r / max(.01, r.max()) * .6 + co[:, 2] / co[:, 2].max() * .7, 0, 1), 0, 1); vm = np.empty(n, np.int32); me.loops.foreach_get('vertex_index', vm); up = co / (np.linalg.norm(co, axis=1, keepdims=True) + 1e-6) * .6 + np.array([0, 0, .8]); up /= np.linalg.norm(up, axis=1, keepdims=True); me.shade_smooth(); me.normals_split_custom_set(up[vm].tolist())
        for a in list(me.color_attributes): me.color_attributes.remove(a)
        c = me.color_attributes.new('AO', 'FLOAT_COLOR', 'POINT'); c.data.foreach_set('color', np.stack([A, A, A, np.ones_like(A)], 1).astype(np.float32).ravel()); me.color_attributes.active_color = c; me.color_attributes.render_color_index = 0; keep.append(o)
    pick(keep); bpy.ops.export_scene.gltf(filepath=OUT + 'plants.glb', use_selection=True, export_materials='PLACEHOLDER', export_vertex_color='ACTIVE', export_all_vertex_colors=False, export_yup=True, export_animations=False); [bpy.data.objects.remove(o) for o in keep]

if 'far' in want:
    cam = studio(256, 512, 12)
    for mode in ('color', 'normal'):
        sc.view_settings.view_transform = 'Standard' if mode == 'color' else 'Raw'; bark = f'{SRC}{T}/textures/{T}_diff_1k.jpg'
        glow('leafy_wood', bark, ao=True, normal=mode == 'normal'); glow('leafy_leaf', TMP + 'spray.png', TMP + 'spray.png', ao=True, normal=mode == 'normal', cut=.4)
        for o in trees: o.hide_render = True
        for o in trees:
            o.hide_render = False; co = np.array([v.co for v in o.data.vertices]); H = co[:, 2].max(); half = np.hypot(co[:, 0], co[:, 1]).max(); size = max(H * 1.02, half * 4.08); cam.data.ortho_scale = size; mode == 'color' and print('FAR', o.name, 'tile height', round(size, 3))
            for k in range(8): az, e = k * math.pi / 4, math.radians(4); cam.rotation_euler = (math.pi / 2 - e, 0, az); cam.location = (math.sin(az) * 60 * math.cos(e), -math.cos(az) * 60 * math.cos(e), size / 2 - H * .005 + 60 * math.sin(e)); sc.render.filepath = f'{TMP}{o.name}_{mode}_{k}.png'; bpy.ops.render.render(write_still=True)
            o.hide_render = True
