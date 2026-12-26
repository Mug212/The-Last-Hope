"""Scanned firs to game trees. Writes assets/trees/: firs.glb (geometry), shared textures, and far-distance picture atlases.
blender -b --factory-startup --python tools/blender/trees.py -- [mesh] [far]"""
import bpy, bmesh, sys, os, math, random
import numpy as np
ROOT = os.getcwd(); SRC = ROOT + '/assets/source/models/'; OUT = ROOT + '/assets/trees/'; TMP = ROOT + '/assets/source/work/'
os.makedirs(TMP, exist_ok=True)
want = sys.argv[sys.argv.index('--') + 1:] or ['mesh', 'far']
# name, file, object, faces for wood, share of twigs kept, growth of the kept ones
TREES = [('young_a', 'fir_sapling_medium', 'a', 2300, 1.0, 1.0), ('young_b', 'fir_sapling_medium', 'b', 1300, 1.0, 1.0), ('young_c', 'fir_sapling_medium', 'c', 1300, 1.0, 1.0),
         ('tall_a', 'fir_tree_01', 'a', 1100, .25, 1.85), ('tall_b', 'fir_tree_01', 'b', 900, .38, 1.55), ('tall_c', 'fir_tree_01', 'c', 900, 1.0, 1.25)]

def activate(o):
    bpy.ops.object.select_all(action='DESELECT'); o.select_set(True); bpy.context.view_layer.objects.active = o

def load(name, file, which, wood, keep, grow):
    path = f'{SRC}{file}/{file}.blend'; oname = f'{file}_{which}_LOD2'
    with bpy.data.libraries.load(path) as (a, b): b.objects = [oname]
    o = b.objects[0]; bpy.context.scene.collection.objects.link(o); o.location = (0, 0, 0); o.name = name; me = o.data
    # Real UV layer, with each wood material's tiling baked in
    scale = []
    for m in me.materials:
        s = 1.0
        if 'twig' not in m.name:
            for n in m.node_tree.nodes:
                if n.type == 'MAPPING': s = n.inputs['Scale'].default_value[0]
        scale.append(s)
    n = len(me.loops); uv = np.empty(n * 3, np.float32); me.attributes['UVMap'].data.foreach_get('vector', uv); uv = uv.reshape(-1, 3)[:, :2]
    mi = np.empty(len(me.polygons), np.int32); me.polygons.foreach_get('material_index', mi)
    tot = np.empty(len(me.polygons), np.int32); me.polygons.foreach_get('loop_total', tot)
    uv = uv * np.array(scale, np.float32)[np.repeat(mi, tot)][:, None]
    me.attributes.remove(me.attributes['UVMap']); me.uv_layers.new(name='UVMap').data.foreach_set('uv', uv.ravel())
    leaf = [i for i, m in enumerate(me.materials) if 'twig' in m.name]; trunk = [i for i, m in enumerate(me.materials) if 'trunk' in m.name]; print(name, 'tiling', scale)
    me.materials.clear(); kind = 'young' if 'sapling' in file else 'tall'
    for k in ('wood', 'leaf', 'stem'): me.materials.append(bpy.data.materials.get(f'{kind}_{k}') or bpy.data.materials.new(f'{kind}_{k}'))
    me.polygons.foreach_set('material_index', np.where(np.isin(mi, leaf), 1, np.where(np.isin(mi, trunk), 2, 0)).astype(np.int32))
    activate(o); bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.mesh.separate(type='MATERIAL'); bpy.ops.object.mode_set(mode='OBJECT')
    parts = {p.data.materials[p.data.polygons[0].material_index].name.split('_')[1]: p for p in bpy.context.selected_objects}
    L, W, S = parts['leaf'], parts['wood'], parts.get('stem')
    for ob, nm in ((L, 'leaf'), (W, 'wood'), (S, 'wood')):
        if ob: ob.data.materials.clear(); ob.data.materials.append(bpy.data.materials[f'{kind}_{nm}'])
    for ob, goal in ((W, wood), (S, 900)):
        if not ob: continue
        activate(ob); bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.mesh.remove_doubles(threshold=.0005); bpy.ops.object.mode_set(mode='OBJECT')
        d = ob.modifiers.new('d', 'DECIMATE'); d.ratio = min(1, goal / sum(len(p.vertices) - 2 for p in ob.data.polygons)); bpy.ops.object.modifier_apply(modifier='d')
    bm = bmesh.new(); bm.from_mesh(W.data)   # simplifying can leave a few wide shards across the crown
    bmesh.ops.delete(bm, geom=[f for f in bm.faces if min(e.calc_length() for e in f.edges) > .16], context='FACES'); bm.to_mesh(W.data); bm.free()
    # Fewer, larger twigs
    if keep < 1 or grow > 1:
        random.seed(5); bm = bmesh.new(); bm.from_mesh(L.data); seen = set(); dead = []
        for f in bm.faces:
            if f.index in seen: continue
            stack, isl = [f], []; seen.add(f.index)
            while stack:
                g = stack.pop(); isl.append(g)
                for e in g.edges:
                    for h in e.link_faces:
                        if h.index not in seen: seen.add(h.index); stack.append(h)
            vs = {v for g in isl for v in g.verts}
            if random.random() > keep: dead += vs; continue
            root = min(vs, key=lambda v: math.hypot(v.co.x, v.co.y)).co.copy()
            for v in vs: v.co = root + (v.co - root) * grow
        bmesh.ops.delete(bm, geom=dead, context='VERTS'); bm.to_mesh(L.data); bm.free()
    activate(L); W.select_set(True); S and S.select_set(True); bpy.ops.object.join(); o = L; o.name = name; me = o.data; me.name = name
    t = o.modifiers.new('t', 'TRIANGULATE'); bpy.ops.object.modifier_apply(modifier='t')
    # Depth: dark near the trunk and low in the crown. Soft normals that follow the crown, not each card
    co = np.empty(len(me.vertices) * 3, np.float32); me.vertices.foreach_get('co', co); co = co.reshape(-1, 3); H = co[:, 2].max(); r = np.hypot(co[:, 0], co[:, 1])
    b = np.clip((co[:, 2] / H * 24).astype(int), 0, 23); crown = np.array([np.percentile(r[b == i], 96) if (b == i).any() else .1 for i in range(24)]); crown = np.convolve(np.pad(crown, 2, 'edge'), np.ones(5) / 5, 'valid')
    ao = np.clip(.3 + .75 * np.clip(r / np.maximum(crown[b], .15), 0, 1) ** 1.2, 0, 1) * (.72 + .28 * np.clip(co[:, 2] / H * 1.3, 0, 1))
    vm = np.empty(len(me.loops), np.int32); me.loops.foreach_get('vertex_index', vm); ln = np.empty(len(me.loops) * 3, np.float32); me.corner_normals.foreach_get('vector', ln); ln = ln.reshape(-1, 3)
    mi = np.empty(len(me.polygons), np.int32); me.polygons.foreach_get('material_index', mi); isleaf = np.repeat(np.array([m.name.endswith('leaf') for m in me.materials])[mi], 3)
    soft = co[vm] - np.array([0, 0, 0]); soft[:, 2] = crown[b][vm] * .55; soft /= np.linalg.norm(soft, axis=1, keepdims=True) + 1e-6
    ln = np.where(isleaf[:, None], soft * .8 + ln * np.sign(ln[:, 2:3] + 1e-6) * .35, ln); ln /= np.linalg.norm(ln, axis=1, keepdims=True) + 1e-6
    me.normals_split_custom_set(ln.tolist())
    for a in list(me.color_attributes): me.color_attributes.remove(a)
    c = me.color_attributes.new('AO', 'FLOAT_COLOR', 'POINT'); c.data.foreach_set('color', np.repeat(ao, 4).astype(np.float32)); me.color_attributes.active_color = c; me.color_attributes.render_color_index = 0
    vn = np.zeros((len(me.vertices), 3)); np.add.at(vn, vm, ln); vn /= np.linalg.norm(vn, axis=1, keepdims=True) + 1e-9
    q = me.color_attributes.new('NRM', 'FLOAT_COLOR', 'POINT'); q.data.foreach_set('color', np.hstack([vn, np.ones((len(vn), 1))]).astype(np.float32).ravel()); me.color_attributes.active_color = c
    print('TREE', name, 'height %.1f' % H, 'triangles', len(me.polygons), 'leaf', int(isleaf.sum() / 3), 'verts', len(me.vertices)); return o

bpy.ops.wm.read_factory_settings(use_empty=True)
trees = [load(*t) for t in TREES]
def img(p, data=False):
    i = bpy.data.images.load(p); i.colorspace_settings.name = 'Non-Color' if data else 'sRGB'; return i
if 'mesh' in want:
    bpy.ops.object.select_all(action='SELECT')
    bpy.ops.export_scene.gltf(filepath=OUT + 'firs.glb', use_selection=True, export_materials='PLACEHOLDER', export_vertex_color='ACTIVE', export_all_vertex_colors=False, export_yup=True, export_animations=False)

if 'far' in want:
    sc = bpy.context.scene; sc.render.engine = 'CYCLES'; sc.cycles.samples = 12; sc.cycles.transparent_max_bounces = 48; sc.cycles.max_bounces = 0; sc.cycles.use_denoising = False
    sc.render.film_transparent = True; sc.view_settings.view_transform = 'Standard'; sc.render.image_settings.file_format = 'PNG'; sc.render.image_settings.color_mode = 'RGBA'; sc.render.resolution_x, sc.render.resolution_y = 256, 512; sc.render.threads_mode = 'FIXED'; sc.render.threads = 6
    cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam')); cam.data.type = 'ORTHO'; sc.collection.objects.link(cam); sc.camera = cam
    def shade(mode):
        for kind, file in (('young', 'fir_sapling_medium'), ('tall', 'fir_tree_01')):
            for part in ('wood', 'leaf'):
                m = bpy.data.materials[f'{kind}_{part}']; m.use_nodes = True; t = m.node_tree; t.nodes.clear(); N = t.nodes.new; link = t.links.new
                tn = 'twig' if kind == 'tall' else 'twigs'; wn = 'bark' if kind == 'tall' else 'branches'; tex = f"{SRC}{file}/textures/{file}_{tn if part == 'leaf' else wn}_"
                out, em = N('ShaderNodeOutputMaterial'), N('ShaderNodeEmission')
                if mode == 'color':
                    d = N('ShaderNodeTexImage'); d.image = img(tex + 'diff_1k.png'); vc = N('ShaderNodeVertexColor'); vc.layer_name = 'AO'; mx = N('ShaderNodeVectorMath'); mx.operation = 'MULTIPLY'
                    link(d.outputs[0], mx.inputs[0]); link(vc.outputs[0], mx.inputs[1]); link(mx.outputs[0], em.inputs[0])
                else:   # red, green: normal across the ground plane; blue: how much snow can lie here
                    g = N('ShaderNodeNewGeometry'); s = N('ShaderNodeSeparateXYZ'); nv = N('ShaderNodeVertexColor'); nv.layer_name = 'NRM'; link(nv.outputs[0], s.inputs[0]); tr = N('ShaderNodeSeparateXYZ'); link(g.outputs['True Normal'], tr.inputs[0])
                    def m1(op, a, b, c=None):
                        q = N('ShaderNodeMath'); q.operation = op
                        for k, v in enumerate((a, b, c)):
                            if v is None: continue
                            if isinstance(v, (int, float)): q.inputs[k].default_value = v
                            else: link(v, q.inputs[k])
                        return q.outputs[0]
                    noise = N('ShaderNodeTexNoise'); noise.inputs['Scale'].default_value = 1.6; cmb = N('ShaderNodeCombineXYZ')
                    snow = m1('MULTIPLY', m1('SUBTRACT', m1('ADD', m1('ABSOLUTE', tr.outputs[2], 0), m1('MULTIPLY', noise.outputs[0], .7)), .75), 2.2)
                    link(m1('MULTIPLY_ADD', s.outputs[0], .5, .5), cmb.inputs[0]); link(m1('MULTIPLY_ADD', m1('MULTIPLY', s.outputs[1], -1), .5, .5), cmb.inputs[1]); link(m1('MINIMUM', m1('MAXIMUM', snow, 0), 1), cmb.inputs[2]); link(cmb.outputs[0], em.inputs[0])
                if part == 'leaf':
                    a = N('ShaderNodeTexImage'); a.image = img(tex + 'alpha_1k.png', True); tp, mixs = N('ShaderNodeBsdfTransparent'), N('ShaderNodeMixShader'); th = N('ShaderNodeMath'); th.operation = 'GREATER_THAN'; th.inputs[1].default_value = .35
                    link(a.outputs[0], th.inputs[0]); link(th.outputs[0], mixs.inputs[0]); link(tp.outputs[0], mixs.inputs[1]); link(em.outputs[0], mixs.inputs[2]); link(mixs.outputs[0], out.inputs[0])
                else: link(em.outputs[0], out.inputs[0])
    for mode in ('color', 'normal'):
        shade(mode); sc.view_settings.view_transform = 'Standard' if mode == 'color' else 'Raw'
        for o in trees: o.hide_render = True
        for (name, *_), o in zip(TREES, trees):
            o.hide_render = False; co = np.array([v.co for v in o.data.vertices]); H = co[:, 2].max(); half = np.hypot(co[:, 0], co[:, 1]).max(); size = max(H * 1.02, half * 4.08); cam.data.ortho_scale = size
            if mode == 'color': print('FAR', name, 'tile height', round(size, 3))
            for k in range(8):
                az = k * math.pi / 4; e = math.radians(4); cam.rotation_euler = (math.pi / 2 - e, 0, az); cam.location = (math.sin(az) * 60 * math.cos(e), -math.cos(az) * 60 * math.cos(e), size / 2 - H * .005 + 60 * math.sin(e))
                sc.render.filepath = f'{TMP}{name}_{mode}_{k}.png'; bpy.ops.render.render(write_still=True)
            o.hide_render = True
