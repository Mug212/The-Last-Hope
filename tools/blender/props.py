"""Rocks, dead wood and grass from scans, and the range targets. Writes assets/props/nature.glb and targets.glb"""
import bpy, os, math, bmesh, random
from mathutils import Matrix, Vector
ROOT = os.getcwd(); SRC = ROOT + '/assets/source/models/'; OUT = ROOT + '/assets/props/'
def new(): bpy.ops.wm.read_factory_settings(use_empty=True)
def act(*o):
    bpy.ops.object.select_all(action='DESELECT'); [x.select_set(True) for x in o]; bpy.context.view_layer.objects.active = o[0]
def export(name, objs, **k): act(*objs); bpy.ops.export_scene.gltf(filepath=OUT + name, use_selection=True, export_yup=True, export_animations=False, **k)
new(); keep = []
def scan(file, obj, tris, name, sink=0.):
    with bpy.data.libraries.load(f'{SRC}{file}/{file}.blend') as (a, b): b.objects = [obj]
    o = b.objects[0]; bpy.context.scene.collection.objects.link(o); act(o)
    for m in list(o.modifiers): bpy.ops.object.modifier_apply(modifier=m.name)
    n = sum(len(p.vertices) - 2 for p in o.data.polygons)
    if n > tris: d = o.modifiers.new('d', 'DECIMATE'); d.ratio = tris / n; bpy.ops.object.modifier_apply(modifier='d')
    o.location = (0, 0, 0); bpy.ops.object.transform_apply(location=False, rotation=True, scale=True); c = [Vector(v) for v in o.bound_box]; o.data.transform(Matrix.Translation((-(c[0].x + c[6].x) / 2, -(c[0].y + c[6].y) / 2, -min(v.z for v in c) - sink))); o.name = name; o.data.name = name; o.data.shade_smooth(); keep.append(o); print('PROP', name, sum(len(p.vertices) - 2 for p in o.data.polygons))
for i in range(1, 7): scan('rock_moss_set_01', f'rock_moss_set_01_rock0{i}', 900, f'rock_{i}', .12)
scan('boulder_01', 'boulder_01_LOD3', 2600, 'boulder', .1); scan('tree_stump_01', next(n for n in ['tree_stump_01']), 2200, 'stump', .05); scan('dead_tree_trunk', 'dead_tree_trunk', 2000, 'log', .08)
for k in 'abc': scan('dry_branches_medium_01', f'dry_branches_medium_01_{k}', 420, f'branch_{k}', .015)
for k in ('tall_a', 'tall_b', 'tall_c', 'mid_a', 'mid_c'): scan('grass_medium_01', f'grass_medium_01_{k}_LOD2', 400, f'grass_{k}')
dry = f'{SRC}grass_medium_01/textures/grass_medium_01_dry_diff_1k.png'
for m in bpy.data.materials:
    if m.name.startswith('grass_medium_01') and m.node_tree:
        for n in m.node_tree.nodes:
            if n.type == 'TEX_IMAGE' and n.image and n.image.name.endswith('_diff.png') and os.path.exists(dry): n.image = bpy.data.images.load(dry, check_existing=True)
for i in bpy.data.images:
    if i.size[0] > 512 and not i.name.startswith(('rock', 'boulder')): i.scale(512, 512)
export('nature.glb', keep, export_image_format='WEBP', export_image_quality=80)

# ---- Targets: named tileable materials, mapped in metres ----
new(); keep = []; mats = {n: bpy.data.materials.new(n) for n in ('wood', 'steel', 'hessian', 'cloth', 'strap', 'face', 'ring', 'glass', 'can', 'tin', 'helmet', 'card')}
def fin(o, mat, bevel=0., smooth=True):
    if bevel: act(o); m = o.modifiers.new('b', 'BEVEL'); m.width = bevel; m.segments = 2; m.limit_method = 'ANGLE'; bpy.ops.object.modifier_apply(modifier='b')
    o.data.materials.clear(); o.data.materials.append(mats[mat])
    if smooth: act(o); o.data.shade_smooth(); bpy.ops.object.shade_smooth_by_angle(angle=.7)
    return o
def obj(v, f): me = bpy.data.meshes.new('m'); me.from_pydata(v, [], f); o = bpy.data.objects.new('m', me); bpy.context.scene.collection.objects.link(o); bm = bmesh.new(); bm.from_mesh(me); bmesh.ops.recalc_face_normals(bm, faces=bm.faces); bm.to_mesh(me); bm.free(); return o
def box(w, h, d, mat, x=0, y=0, z=0, bevel=.003, rot=None):   # game axes: y up; bottom-centred like the simulation's boxes are centre-based
    v = [(sx * w / 2, sy * h / 2, sz * d / 2) for sx in (-1, 1) for sy in (-1, 1) for sz in (-1, 1)]; R = rot or Matrix(); v = [R @ Vector(p) + Vector((x, y, z)) for p in v]
    return fin(obj([(p[0], -p[2], p[1]) for p in v], [(0, 1, 3, 2), (4, 6, 7, 5), (0, 4, 5, 1), (2, 3, 7, 6), (0, 2, 6, 4), (1, 5, 7, 3)]), mat, bevel)
def lathe(rings, mat, x=0, y=0, z=0, sx=1., sz=1., seg=20, wob=0.):
    r_ = random.Random(4); v = [((x + math.cos(6.28319 * i / seg) * r * sx * (1 + wob * (r_.random() - .5))), -(z + math.sin(6.28319 * i / seg) * r * sz), y + h) for r, h in rings for i in range(seg)]
    f = [tuple(range(seg)), tuple(range(len(v) - 1, len(v) - seg - 1, -1))] + [(k * seg + i, k * seg + (i + 1) % seg, (k + 1) * seg + (i + 1) % seg, (k + 1) * seg + i) for k in range(len(rings) - 1) for i in range(seg)]; return fin(obj(v, f), mat)
def group(name, *obs):
    act(*obs); len(obs) > 1 and bpy.ops.object.join(); o = bpy.context.view_layer.objects.active; o.name = o.data.name = name; me = o.data
    uv = me.uv_layers.new(name='UVMap') if not me.uv_layers else me.uv_layers[0]
    for p in me.polygons:
        n = p.normal; ax = max(range(3), key=lambda k: abs(n[k]))
        for li in p.loop_indices: c = me.vertices[me.loops[li].vertex_index].co; uv.data[li].uv = (c.y, c.z) if ax == 0 else (c.x, c.z) if ax == 1 else (c.x, c.y)
    keep.append(o); print('TARGET', name, sum(len(p.vertices) - 2 for p in me.polygons))
def turned(o, m): o.data.transform(m); return o
def tilt(a, ax='Z'): return Matrix.Rotation(math.radians(a), 4, ax)
group('paper', box(.52, .8, .012, 'card', 0, 1.25, 0, 0), box(.22, .26, .012, 'card', 0, 1.78, 0, 0), box(.045, 1.62, .022, 'wood', -.2, .81, -.02), box(.045, 1.62, .022, 'wood', .2, .81, -.02), box(.5, .05, .02, 'wood', 0, .9, -.036), box(.5, .05, .02, 'wood', 0, 1.55, -.036), box(.07, .05, .62, 'wood', -.2, .025, 0), box(.07, .05, .62, 'wood', .2, .025, 0), box(.045, .5, .022, 'wood', -.2, .24, .12, .003, tilt(-28, 'X')), box(.045, .5, .022, 'wood', .2, .24, .12, .003, tilt(-28, 'X')))
group('gong', lathe([(0.001, -.012), (.5, -.012), (.5, .012), (.001, .012)], 'face', seg=48)); keep[-1].data.transform(Matrix.Rotation(math.pi / 2, 4, 'X'))
group('popper', box(.3, .84, .012, 'face', 0, .62, 0, .002), turned(lathe([(.001, -.006), (.09, -.006), (.09, .006), (.001, .006)], 'face', seg=32), Matrix.Translation((0, 0, 1.09)) @ tilt(90, 'X')), box(.1, .22, .02, 'steel', 0, .11, 0))
group('popper_base', box(.4, .05, .06, 'steel', 0, .025, .1), box(.4, .05, .06, 'steel', 0, .025, -.3), box(.05, .05, .5, 'steel', -.17, .025, -.1), box(.05, .05, .5, 'steel', .17, .025, -.1), turned(lathe([(.001, -.19), (.018, -.19), (.018, .19), (.001, .19)], 'steel', seg=14), Matrix.Translation((0, 0, .05)) @ tilt(90, 'Y')))
# A stuffed training figure on a post: sacking head, padded coat, straps
leg = [(.001, 0), (.055, .01), (.062, .1), (.068, .3), (.078, .46), (.086, .7), (.088, .86), (.03, .9)]
group('dummy', lathe([(.001, 1.5), (.05, 1.505), (.085, 1.56), (.102, 1.64), (.094, 1.72), (.06, 1.765), (.001, 1.775)], 'hessian', sz=1.08, wob=.05), lathe([(.054, 1.44), (.050, 1.5), (.054, 1.55)], 'strap'), lathe([(.13, .86), (.185, .88), (.19, .98), (.182, 1.08), (.2, 1.22), (.212, 1.34), (.19, 1.44), (.12, 1.485), (.05, 1.5)], 'cloth', sz=.66, wob=.045, seg=26), lathe([(.187, .93), (.196, .935), (.196, .975), (.187, .98)], 'strap', sz=.68, seg=26),
      *[lathe([(.001, .82), (.042, .83), (.05, .95), (.055, 1.12), (.064, 1.3), (.068, 1.4), (.05, 1.45), (.001, 1.46)], 'cloth', s * .265, wob=.06) for s in (-1, 1)], *[lathe(leg, 'cloth', s * .1, wob=.05) for s in (-1, 1)], box(.07, 1.0, .07, 'wood', 0, .5, -.11), *[box(.035, .56, .012, 'strap', s * .09, 1.2, .137, .002, tilt(s * 4)) for s in (-1, 1)])
group('helmet', lathe([(.137, 1.655), (.14, 1.66), (.128, 1.69), (.122, 1.75), (.098, 1.80), (.055, 1.828), (.001, 1.835)], 'helmet', sz=1.14, seg=30), lathe([(.117, 1.665), (.108, 1.62), (.104, 1.62), (.112, 1.665)], 'strap', sz=1.1, seg=30))
group('bottle', lathe([(.001, -.128), (.030, -.13), (.0355, -.124), (.036, -.05), (.036, .03), (.033, .052), (.020, .078), (.0145, .095), (.0135, .125), (.0155, .127), (.0155, .134), (.0125, .135)], 'glass', seg=26))
group('can', lathe([(.034, -.065), (.0395, -.062), (.04, -.057), (.0385, -.054), (.0385, .052), (.04, .056), (.0395, .061), (.0365, .064), (.0355, .060), (.001, .060)], 'tin', seg=28), lathe([(.0389, -.045), (.0389, .044)], 'can', seg=28))
export('targets.glb', keep, export_materials='EXPORT')
