"""Builds the four weapons into assets/guns/*.glb. Scans for the Shepherd and Sable, own designs for the Volk and Longinus.
blender -b --factory-startup --python tools/blender/guns.py -- shepherd|sable|volk|longinus
Work space: X forward, Z up, right hand side is -Y, origin near the web of the firing hand. Metres."""
import bpy, bmesh, sys, os, math, random
from mathutils import Vector, Matrix
ROOT = os.getcwd(); SRC = ROOT + '/assets/source/models/'; OUT = ROOT + '/assets/guns/'
which = sys.argv[sys.argv.index('--') + 1]; DRAFT = 'draft' in sys.argv   # draft bakes at quarter size
bpy.ops.wm.read_factory_settings(use_empty=True); sc = bpy.context.scene

def activate(*obs):
    bpy.ops.object.select_all(action='DESELECT')
    for o in obs: o.select_set(True)
    bpy.context.view_layer.objects.active = obs[0]
def export(groups, size=2048):
    """groups: name -> (objects, pivot). Each becomes one node that turns and slides around its pivot."""
    turn = Matrix.Rotation(math.pi / 2, 4, 'Z'); keep = []
    for name, (obs, pivot) in groups.items():
        obs = [o for o in obs if o]; activate(*obs)
        if len(obs) > 1: bpy.ops.object.join()
        o = bpy.context.view_layer.objects.active; o.name = name; o.data.name = name
        o.data.transform(turn @ Matrix.Translation(-Vector(pivot)) @ o.matrix_world); o.matrix_world = Matrix.Translation(turn @ Vector(pivot)); keep.append(o)
        c = [turn.inverted() @ (Vector(v) + o.location) for v in o.bound_box]; print('PART', name, 'tris', sum(len(p.vertices) - 2 for p in o.data.polygons), 'x %.3f..%.3f z %.3f..%.3f y %.3f..%.3f' % (min(v.x for v in c), max(v.x for v in c), min(v.z for v in c), max(v.z for v in c), min(v.y for v in c), max(v.y for v in c)))
    for i in bpy.data.images:
        if i.size[0] > size: i.scale(size, size)
    activate(*keep); bpy.ops.export_scene.gltf(filepath=f'{OUT}{which}.glb', use_selection=True, export_image_format='WEBP', export_image_quality=84, export_apply=True, export_tangents=False, export_animations=False, export_yup=True)

if which in ('shepherd', 'sable'):
    file = {'shepherd': 'bolt_action_rifle_7_62', 'sable': 'service_pistol'}[which]
    with bpy.data.libraries.load(f'{SRC}{file}/{file}.blend') as (a, b): b.objects = [n for n in a.objects if n.startswith(file)]
    ob = {}
    for o in b.objects:
        sc.collection.objects.link(o); activate(o)
        for m in list(o.modifiers): bpy.ops.object.modifier_apply(modifier=m.name)
        bpy.ops.object.transform_apply(location=True, rotation=True, scale=True); ob[o.name.replace(file, '').strip('_') or 'body'] = o
    def shift(o, d): o.data.transform(Matrix.Translation(Vector(d)))

# ---------- own modelling helpers ----------
parts = {}
def add(o, group, mat, bevel=.0012, seg=2):
    if bevel:
        m = o.modifiers.new('b', 'BEVEL'); m.width = bevel; m.segments = seg; m.limit_method = 'ANGLE'; m.angle_limit = math.radians(35); m.harden_normals = False
    o['mat'] = mat; parts.setdefault(group, []).append(o); return o
def mesh(name, verts, faces):
    me = bpy.data.meshes.new(name); me.from_pydata(verts, [], faces); o = bpy.data.objects.new(name, me); sc.collection.objects.link(o); bm = bmesh.new(); bm.from_mesh(me); bmesh.ops.recalc_face_normals(bm, faces=bm.faces); bm.to_mesh(me); bm.free(); return o
def prof(pts, w, y=0, taper=1.0):
    """Side outline (x, z) pushed out to width w."""
    n = len(pts); cx, cz = sum(p[0] for p in pts) / n, sum(p[1] for p in pts) / n
    v = [(x, y - w / 2, z) for x, z in pts] + [(x, y + w / 2, z) for x, z in pts]
    return mesh('p', v, [tuple(range(n)), tuple(range(2 * n - 1, n - 1, -1))] + [(i, (i + 1) % n, n + (i + 1) % n, n + i) for i in range(n)])
def box(x0, x1, z0, z1, w, y=0): return prof([(x0, z0), (x1, z0), (x1, z1), (x0, z1)], w, y)
def cyl(x0, x1, r0, r1=None, z=0, y=0, seg=28, axis='X'):
    r1 = r0 if r1 is None else r1; v, f = [], []
    for x, r in ((x0, r0), (x1, r1)):
        for i in range(seg):
            a = 2 * math.pi * i / seg; c, s = math.cos(a) * r, math.sin(a) * r
            v.append({'X': (x, y + c, z + s), 'Y': (y + c, x, z + s), 'Z': (y + c, z + s, x)}[axis])
    f = [tuple(range(seg)), tuple(range(2 * seg - 1, seg - 1, -1))] + [(i, (i + 1) % seg, seg + (i + 1) % seg, seg + i) for i in range(seg)]; return mesh('c', v, f)
def lathe(rings, z=0, y=0, seg=32):
    v = [(x, y + math.cos(2 * math.pi * i / seg) * r, z + math.sin(2 * math.pi * i / seg) * r) for x, r in rings for i in range(seg)]; f = [tuple(range(seg)), tuple(range(len(v) - 1, len(v) - seg - 1, -1))]
    for k in range(len(rings) - 1): f += [(k * seg + i, k * seg + (i + 1) % seg, (k + 1) * seg + (i + 1) % seg, (k + 1) * seg + i) for i in range(seg)]
    return mesh('l', v, f)
def wire(points, r, seg=10):
    cu = bpy.data.curves.new('w', 'CURVE'); cu.dimensions = '3D'; cu.bevel_depth = r; cu.bevel_resolution = 3; cu.resolution_u = 6; s = cu.splines.new('BEZIER'); s.bezier_points.add(len(points) - 1)
    for b, p in zip(s.bezier_points, points): b.co = p; b.handle_left_type = b.handle_right_type = 'AUTO'
    o = bpy.data.objects.new('w', cu); sc.collection.objects.link(o); activate(o); bpy.ops.object.convert(target='MESH'); return bpy.context.view_layer.objects.active
def cut(o, *tools):
    for t in tools:
        m = o.modifiers.new('x', 'BOOLEAN'); m.object = t; m.operation = 'DIFFERENCE'; m.solver = 'EXACT'; activate(o); bpy.ops.object.modifier_apply(modifier='x'); bpy.data.objects.remove(t)
    return o
def rail(x0, x1, z, w=.021, group='body'):
    o = prof([(x0, z), (x1, z), (x1, z + .007), (x0, z + .007)], w); n = int((x1 - x0) / .01)
    add(cut(o, *[box(x0 + .0052 + i * .01, x0 + .0104 + i * .01, z + .0035, z + .02, w * 1.4) for i in range(n - 1)]), group, 'steel', .0005, 1)
def pin(x, z, r, w, group='body', mat='steel'): add(cyl(-w / 2, w / 2, r, z=z, y=x, seg=14, axis='Y'), group, mat, .0005, 1)

def materials():
    """Worn finishes. Edges lose their coating, corners hold dirt."""
    look = {'steel': ((.030, .032, .036), (.34, .35, .37), .5, 1, 1, .10), 'bright': ((.32, .33, .34), (.6, .6, .6), .3, 1, 1, .05), 'poly': ((.021, .022, .021), (.085, .085, .08), .66, 0, 0, .55),
            'olive': ((.075, .080, .047), (.17, .17, .12), .62, 0, 0, .45), 'resin': ((.115, .038, .016), (.23, .09, .04), .4, 0, 0, .18), 'rubber': ((.012, .012, .012), (.03, .03, .03), .85, 0, 0, .5), 'glass': ((.012, .02, .035), (.012, .02, .035), .06, .4, .4, 0), 'paint': ((.75, .72, .62), (.75, .72, .62), .5, 0, 0, 0)}
    out = {}
    for name, (base, worn, rough, metal, wmetal, grain) in look.items():
        m = bpy.data.materials.new(name); m.use_nodes = True; t = m.node_tree; N, L = t.nodes.new, t.links.new; t.nodes.clear()
        def math_(op, a, b=0., c=0., clamp=False):
            q = N('ShaderNodeMath'); q.operation = op; q.use_clamp = clamp
            for k, v in enumerate((a, b, c)):
                if isinstance(v, (int, float)): q.inputs[k].default_value = v
                else: L(v, q.inputs[k])
            return q.outputs[0]
        def mix(f, a, b):
            q = N('ShaderNodeMix'); q.data_type = 'RGBA'; L(f, q.inputs['Factor'])
            for s, v in ((q.inputs[6], a), (q.inputs[7], b)):
                if isinstance(v, tuple): s.default_value = (*v, 1)
                else: L(v, s)
            return q.outputs[2]
        co = N('ShaderNodeTexCoord').outputs['Object']
        def noise(scale, detail=4, rough_=.6, stretch=None):
            n = N('ShaderNodeTexNoise'); n.inputs['Scale'].default_value = scale; n.inputs['Detail'].default_value = detail; n.inputs['Roughness'].default_value = rough_; src = co
            if stretch: mp = N('ShaderNodeMapping'); mp.inputs['Scale'].default_value = stretch; L(co, mp.inputs[0]); src = mp.outputs[0]
            L(src, n.inputs['Vector']); return n.outputs[0]
        bv = N('ShaderNodeBevel'); bv.samples = 6; bv.inputs['Radius'].default_value = .0016; geo = N('ShaderNodeNewGeometry'); dot = N('ShaderNodeVectorMath'); dot.operation = 'DOT_PRODUCT'; L(bv.outputs[0], dot.inputs[0]); L(geo.outputs['True Normal'], dot.inputs[1])
        big, fine = noise(38), noise(420, 2); edge = math_('MULTIPLY', math_('SUBTRACT', 1., dot.outputs['Value']), 4., clamp=True); patchy = math_('MULTIPLY', math_('SUBTRACT', noise(64, 3), .5), 5., clamp=True); wear = math_('MULTIPLY', math_('MULTIPLY', edge, patchy), .62, clamp=True)
        scr = math_('MULTIPLY', math_('SUBTRACT', noise(150, 2, .5, (.06, 1, 1.)), .69), 7., clamp=True); wear = math_('MAXIMUM', wear, math_('MULTIPLY', scr, .5 if metal else .22)); 
        if name in ('glass', 'paint'): wear = math_('MULTIPLY', wear, 0.)
        ao = N('ShaderNodeAmbientOcclusion'); ao.samples = 6; ao.inputs['Distance'].default_value = .02; dirt = math_('POWER', ao.outputs['AO'], 1.5)
        tone = mix(big, tuple(c * .72 for c in base), tuple(min(1, c * 1.35) for c in base)); col = mix(wear, tone, worn); shade = N('ShaderNodeVectorMath'); shade.operation = 'SCALE'; L(col, shade.inputs[0]); L(math_('MULTIPLY_ADD', dirt, .6, .4), shade.inputs['Scale'])
        r = math_('ADD', math_('MULTIPLY_ADD', big, .22, rough - .11), math_('MULTIPLY', wear, -.16 if metal else .05), clamp=True); orm = N('ShaderNodeCombineColor'); L(dirt, orm.inputs[0]); L(r, orm.inputs[1]); L(math_('MULTIPLY_ADD', wear, wmetal - metal, metal), orm.inputs[2])
        bp = N('ShaderNodeBump'); bp.inputs['Strength'].default_value = grain; bp.inputs['Distance'].default_value = .0004; L(math_('ADD', fine, math_('MULTIPLY', scr, -.5)), bp.inputs['Height']); L(bv.outputs[0], bp.inputs['Normal'])
        e, d, o = N('ShaderNodeEmission'), N('ShaderNodeBsdfDiffuse'), N('ShaderNodeOutputMaterial'); L(bp.outputs[0], d.inputs['Normal']); ti = N('ShaderNodeTexImage'); ti.name = 'BAKE'; t.nodes.active = ti; out[name] = (m, shade.outputs[0], orm.outputs[0], e, d, o)
    return out

def bake_and_export(pivots, size=2048):
    size = 768 if DRAFT else size
    mats = materials(); objs = [o for g in parts.values() for o in g]
    for o in objs:
        activate(o)
        for m in list(o.modifiers): bpy.ops.object.modifier_apply(modifier=m.name)
        o.data.materials.clear(); o.data.materials.append(mats[o['mat']][0]); o.data.shade_smooth()
        bpy.ops.object.shade_smooth_by_angle(angle=math.radians(32))
        for l in list(o.data.uv_layers): o.data.uv_layers.remove(l)
        o.data.uv_layers.new(name='UVMap')
    activate(*objs); bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.uv.smart_project(angle_limit=math.radians(60), island_margin=.0, area_weight=0); bpy.ops.uv.select_all(action='SELECT'); bpy.ops.uv.average_islands_scale(); bpy.ops.uv.pack_islands(margin=.0025, rotate=True); bpy.ops.object.mode_set(mode='OBJECT')
    sc.render.engine = 'CYCLES'; sc.cycles.samples = 3 if DRAFT else 5; sc.render.bake.margin = 6; sc.render.bake.use_clear = False; imgs = {}
    for name in ('base', 'orm', 'normal'):
        im = bpy.data.images.new(f'{which}_{name}', size, size, float_buffer=False); im.colorspace_settings.name = 'sRGB' if name == 'base' else 'Non-Color'; im.generated_color = (.5, .5, 1, 1) if name == 'normal' else (0, .6, 0, 1) if name == 'orm' else (.03, .03, .03, 1); imgs[name] = im
        for m, b, r, e, d, o in mats.values():
            t = m.node_tree; t.nodes['BAKE'].image = im; t.nodes.active = t.nodes['BAKE']
            if name == 'normal': t.links.new(d.outputs[0], o.inputs[0])
            else: t.links.new(b if name == 'base' else r, e.inputs[0]); t.links.new(e.outputs[0], o.inputs[0])
        activate(*objs); bpy.ops.object.bake(type='NORMAL' if name == 'normal' else 'EMIT'); im.pack()
    f = bpy.data.materials.new(which); f.use_nodes = True; t = f.node_tree; p = t.nodes['Principled BSDF']; N, L = t.nodes.new, t.links.new
    b, r, n = (N('ShaderNodeTexImage') for _ in range(3)); b.image, r.image, n.image = imgs['base'], imgs['orm'], imgs['normal']; s = N('ShaderNodeSeparateColor'); nm = N('ShaderNodeNormalMap'); L(b.outputs[0], p.inputs['Base Color']); L(r.outputs[0], s.inputs[0]); L(s.outputs[1], p.inputs['Roughness']); L(s.outputs[2], p.inputs['Metallic']); L(n.outputs[0], nm.inputs['Color']); L(nm.outputs[0], p.inputs['Normal'])
    for o in objs: o.data.materials.clear(); o.data.materials.append(f)
    export({g: (obs, pivots.get(g, (0, 0, 0))) for g, obs in parts.items()}, size)

if which == 'shepherd':
    d = (.325, 0, -.017)
    for o in ob.values(): shift(o, d)
    r = ob['bullet_54mm']; c = sum((v.co for v in r.data.vertices), Vector()) / len(r.data.vertices); shift(r, -c); bpy.data.objects.remove(ob['scope'])
    export({'body': ([ob['body'], ob['wrap']], (0, 0, 0)), 'bolt': ([ob['bolt_a']], (0, 0, .035)), 'striker': ([ob['bolt_b']], (0, 0, .035)), 'trigger': ([ob['trigger']], (.036, 0, -.012)), 'round': ([r], (0, 0, 0))})
if which == 'sable':
    d = (0, 0, -.022)
    for k in ('pistol_a', 'slide_a', 'hammer_a', 'trigger_a'): shift(ob[k], d)
    shift(ob['magazine_loaded'], (.1, 0, -.022))
    for k in ('pistol_b', 'slide_b', 'hammer_b', 'trigger_b', 'magazine_empty', 'bullet'): bpy.data.objects.remove(ob[k])
    can = lathe([(.171, .0085), (.171, .0128), (.1725, .0140), (.322, .0140), (.324, .0130), (.324, .0058), (.312, .0050)], z=.039); m = bpy.data.materials.new('can'); m.use_nodes = True; p = m.node_tree.nodes['Principled BSDF']; p.inputs['Base Color'].default_value = (.028, .03, .033, 1); p.inputs['Roughness'].default_value = .46; p.inputs['Metallic'].default_value = .85
    grooves = [cyl(x, x + .0012, .0144, z=.039) for x in (.190, .194, .198, .302, .306)]
    for g in [can] + grooves: g.data.materials.append(m); g.data.shade_smooth(); activate(g); bpy.ops.object.shade_smooth_by_angle(angle=.6)
    export({'body': ([ob['pistol_a'], can, *grooves], (0, 0, 0)), 'bolt': ([ob['slide_a']], (0, 0, .039)), 'hammer': ([ob['hammer_a']], (-.026, 0, .03)), 'trigger': ([ob['trigger_a']], (.05, 0, .024)), 'mag': ([ob['magazine_loaded']], (-.003, 0, -.02))})

if which == 'volk':
    B = .046  # bore height
    low = prof([(-.082, .044), (.178, .044), (.178, .004), (.158, -.004), (.146, -.022), (.082, -.022), (.074, -.006), (-.01, -.008), (-.05, .004), (-.082, .016)], .036); add(cut(low, box(.09, .139, -.05, .012, .026)), 'body', 'steel')
    up = prof([(-.082, .044), (.186, .044), (.186, .066), (.176, .072), (-.066, .072), (-.082, .060)], .037); add(cut(up, box(.03, .108, .046, .0645, .03, -.02)), 'body', 'steel')
    add(box(.028, .11, .0455, .065, .024, .004), 'body', 'steel', 0); rail(-.06, .176, .0715)
    # Handguard: eight sides, slots along it
    hg = lathe([(.182, .027), (.19, .029), (.395, .027), (.405, .024)], z=.036, seg=8); hg.data.transform(Matrix.Translation((0, 0, .036)) @ Matrix.Rotation(math.pi / 8, 4, 'X') @ Matrix.Translation((0, 0, -.036)))
    slots = [box(.212 + i * .045, .241 + i * .045, .0305, .0415, .09) for i in range(4)] + [box(.212 + i * .045, .241 + i * .045, .055, .09, .009) for i in range(4)]
    add(cut(hg, lathe([(.17, .019), (.42, .019)], z=.036), *slots), 'body', 'poly', .0012); add(cyl(.18, .41, .0165, z=B - .004), 'body', 'steel', 0)
    add(lathe([(.17, .0095), (.47, .0088), (.47, .0082), (.60, .0078)], z=B - .004), 'body', 'steel', 0)
    gas = prof([(.418, .03), (.462, .03), (.462, .058), (.450, .078), (.430, .078), (.418, .066)], .021); add(gas, 'body', 'steel', .0014)
    br = lathe([(.585, .0098), (.588, .0118), (.655, .0118), (.66, .0105), (.66, .0062), (.64, .0055)], z=B - .004); add(cut(br, *[box(.600 + i * .013, .606 + i * .013, B + .002, B + .03, .03) for i in range(4)], *[box(.600 + i * .013, .606 + i * .013, B - .009, B + .001, .05) for i in range(4)]), 'body', 'steel', .0005, 1)
    # Grip with a finger curve, guard, stock on a tube
    add(prof([(.012, -.004), (.004, -.03), (.0, -.052), (-.008, -.076), (-.018, -.098), (-.026, -.108), (-.058, -.1), (-.056, -.088), (-.046, -.06), (-.038, -.03), (-.036, -.012), (-.044, .004), (-.03, .008)], .029), 'body', 'poly', .0065, 4)
    add(wire([(.072, 0, -.01), (.068, 0, -.032), (.050, 0, -.041), (.026, 0, -.040), (.008, 0, -.03)], .0022), 'body', 'steel', 0)
    add(cyl(-.25, -.078, .0135, z=.034), 'body', 'steel', .001); add(box(-.21, -.09, .016, .024, .012), 'body', 'steel', .001)
    st = prof([(-.128, .056), (-.16, .064), (-.312, .064), (-.322, .058), (-.326, -.05), (-.318, -.066), (-.296, -.066), (-.262, -.032), (-.19, .004), (-.14, .012), (-.128, .02)], .032); add(cut(st, prof([(-.285, .008), (-.225, .012), (-.262, -.016), (-.294, -.036), (-.298, -.02)], .1)), 'body', 'poly', .004, 3)
    add(prof([(-.326, .062), (-.338, .058), (-.342, -.05), (-.334, -.068), (-.322, -.068)], .036), 'body', 'rubber', .003, 3)
    for x, z, r in ((-.058, .03, .0036), (.02, .006, .003), (.066, .008, .003), (.16, .03, .0036)): pin(x, z, r, .0385)
    add(prof([(-.012, .020), (-.004, .026), (.022, .021), (.022, .017), (-.004, .015)], .005, .0195), 'body', 'bright', .001); pin(-.004, .0205, .006, .042); add(box(.076, .086, -.02, -.004, .04), 'body', 'steel', .001)
    add(wire([(-.075, .0, .012), (-.085, .012, .004), (-.095, .012, .004), (-.10, 0, .012)], .0017), 'body', 'steel', 0)
    # Sights: aperture between ears, hooded post. Line of sight at .1055
    S = .1055
    add(box(-.044, -.018, .078, .088, .024), 'body', 'steel'); ring = lathe([(-.034, .0105), (-.034, .0125), (-.029, .0125), (-.029, .0105)], z=S, seg=36); add(cut(ring, cyl(-.05, 0, .0095, z=S, seg=36)), 'body', 'steel', 0); add(box(-.035, -.028, .086, S - .010, .010), 'body', 'steel', .0008)
    for s in (-1, 1): add(prof([(-.042, .086), (-.02, .086), (-.024, .106), (-.036, .108)], .0025, s * .0135), 'body', 'steel', .0006)
    add(prof([(.428, .076), (.452, .076), (.447, .092), (.433, .092)], .012), 'body', 'steel'); add(cyl(.09, S + .0005, .00125, .0011, z=0, y=.44, seg=10, axis='Z'), 'body', 'steel', 0)
    hood = lathe([(.431, .0135), (.431, .0155), (.449, .0155), (.449, .0135)], z=S, seg=36); add(cut(hood, cyl(.4, .5, .0135, z=S, seg=36)), 'body', 'steel', 0)
    add(box(.024, .106, .0495, .0625, .012, -.0105), 'bolt', 'bright', .0012); add(cyl(-.040, -.012, .0045, .0055, z=.056, y=.092, seg=16, axis='Y'), 'bolt', 'steel', .0008); add(cyl(-.043, -.030, .0075, z=.056, y=.092, seg=20, axis='Y'), 'bolt', 'steel', .0015)
    # Curved magazine with ribs
    n = 10; pts = [(.1385 + .22 * (1 - math.cos(a)) + 0, -.002 - .30 * math.sin(a) * .62) for a in [i / n * .82 for i in range(n + 1)]]; back = [(x - .047 - .004 * i / n, z - .010 * i / n) for i, (x, z) in enumerate(pts)]
    add(prof(pts + back[::-1], .0245), 'mag', 'resin', .003, 3)
    for y in (-.0125, .0125):
        for k in (.3, .62): add(wire([(p[0] * (1 - k) + b_[0] * k, y, p[1] * (1 - k) + b_[1] * k) for p, b_ in list(zip(pts, back))[2:10:2]], .0016), 'mag', 'resin', 0)
    e, f_ = pts[-1], back[-1]; add(prof([(e[0] + .003, e[1] + .002), (e[0] + .006, e[1] - .008), (f_[0] - .001, f_[1] - .009), (f_[0] - .004, f_[1] + .001)], .028), 'mag', 'steel')
    add(prof([(.034, -.004), (.040, -.004), (.037, -.018), (.044, -.030), (.040, -.031), (.032, -.019)], .0065), 'trigger', 'bright', .001)
    bake_and_export({'trigger': (.037, 0, -.004), 'mag': (.115, 0, -.01)})

if which == 'longinus':
    B = .045; S = .1055
    add(prof([(-.045, .034), (.30, .034), (.305, .026), (.30, .004), (.262, -.012), (.15, -.014), (.142, -.026), (.062, -.026), (.055, -.012), (-.045, -.008)], .044), 'body', 'olive', .003, 3)
    fe = prof([(.29, .032), (.47, .030), (.476, .022), (.47, .002), (.30, .0)], .04); add(cut(fe, *[box(.318 + i * .036, .340 + i * .036, .009, .021, .1) for i in range(4)]), 'body', 'olive', .003, 3)
    rc = lathe([(-.04, .0165), (-.036, .0185), (.196, .0185), (.2, .0172)], z=B, seg=40); add(cut(rc, box(.045, .148, B + .001, B + .03, .03, -.016)), 'body', 'steel', .0008); add(cyl(.044, .149, .0128, z=B), 'body', 'steel', 0); rail(-.036, .195, .061, .022)
    bl = lathe([(.196, .0165), (.25, .0160), (.29, .0135), (.70, .0118), (.70, .0125), (.716, .0125)], z=B, seg=36); fl = []
    for i in range(6): a = i * math.pi / 3; fl.append(cyl(.33, .665, .0042, z=B + math.sin(a) * .0146, y=math.cos(a) * .0146, seg=12))
    add(cut(bl, *fl), 'body', 'steel', 0)
    mb = prof([(.714, B - .017), (.722, B - .021), (.788, B - .019), (.796, B - .014), (.796, B + .014), (.788, B + .019), (.722, B + .021), (.714, B + .017)], .046); add(cut(mb, *[prof([(.727 + i * .021, B - .013), (.739 + i * .021, B - .013), (.735 + i * .021, B + .013), (.723 + i * .021, B + .013)], .1) for i in range(3)], cyl(.7, .82, .0056, z=B, seg=20)), 'body', 'steel', .0012)
    add(prof([(.004, -.004), (-.004, -.032), (-.006, -.056), (-.014, -.082), (-.022, -.104), (-.060, -.1), (-.056, -.082), (-.046, -.052), (-.040, -.026), (-.046, -.004)], .031), 'body', 'poly', .007, 4)
    add(wire([(.06, 0, -.02), (.056, 0, -.038), (.040, 0, -.046), (.018, 0, -.044), (.0, 0, -.03)], .0025), 'body', 'steel', 0)
    st = prof([(-.04, .030), (-.09, .034), (-.18, .046), (-.33, .046), (-.334, -.074), (-.325, -.084), (-.285, -.080), (-.21, -.036), (-.10, -.018), (-.04, -.010)], .040); add(cut(st, prof([(-.215, .022), (-.30, .022), (-.30, -.040), (-.275, -.045), (-.225, -.010)], .1)), 'body', 'olive', .005, 3)
    add(prof([(-.185, .050), (-.32, .050), (-.32, .068), (-.31, .076), (-.20, .076), (-.185, .066)], .036), 'body', 'poly', .007, 4); [add(cyl(.02, .056, .004, z=0, y=x, seg=12, axis='Z'), 'body', 'steel', 0) for x in (-.22, -.29)]
    add(prof([(-.334, .046), (-.352, .040), (-.358, -.02), (-.352, -.080), (-.334, -.084)], .042), 'body', 'rubber', .005, 3)
    # Scope: tube, bells, turrets with grip cuts, rings
    tube = [(-.115, .0195), (-.112, .0215), (-.078, .0215), (-.074, .0195), (-.060, .0190), (-.040, .0155), (.155, .0155), (.200, .0275), (.206, .0285), (.262, .0285), (.266, .0275)]; sco = lathe(tube, z=S, seg=48); add(cut(sco, cyl(.250, .30, .0258, z=S, seg=48), cyl(-.13, -.104, .0180, z=S, seg=48)), 'body', 'steel', .0008)
    add(cyl(.2495, .2505, .0257, z=S, seg=48), 'body', 'glass', 0); add(cyl(-.1045, -.1035, .0179, z=S, seg=48), 'body', 'glass', 0)
    def knob(a, b, r, x, off, axis):
        k = cyl(a, b, r, z=off if axis == 'Y' else 0, y=x, seg=24, axis=axis); return k
    add(box(.034, .076, S - .018, S + .018, .036), 'body', 'steel', .004, 3); add(knob(S + .014, S + .030, .0105, .055, 0, 'Z'), 'body', 'steel', .001); add(knob(S + .030, S + .043, .0125, .055, 0, 'Z'), 'body', 'steel', .0012); add(knob(-.043, -.014, .0115, .055, S, 'Y'), 'body', 'steel', .0012); add(knob(.014, .036, .0115, .055, S, 'Y'), 'body', 'steel', .0012)
    for i in range(20):
        a = i * math.pi / 10; add(box(.055 + math.cos(a) * .0125 - .0008, .055 + math.cos(a) * .0125 + .0008, S + .032, S + .041, .0016, math.sin(a) * .0125), 'body', 'steel', 0)
    add(wire([(-.052, 0, S + .017), (-.052, .013, S + .012), (-.052, .0175, S)], .003), 'body', 'steel', 0)
    for x in (-.012, .118): add(cut(lathe([(x - .011, .0155), (x - .011, .0205), (x + .011, .0205), (x + .011, .0155)], z=S, seg=40), cyl(x - .02, x + .02, .0155, z=S, seg=40)), 'body', 'steel', .0008); add(prof([(x - .011, .067), (x + .011, .067), (x + .009, S - .017), (x - .009, S - .017)], .024), 'body', 'steel', .001); [pin(x + d_, S - .001, .0022, .046) for d_ in (-.006, .006)]
    # Folded bipod under the fore-end
    add(box(.42, .452, -.014, .004, .034), 'body', 'steel', .002)
    for s in (-1, 1): add(cyl(.27, .44, .0052, z=-.013, y=s * .0155, seg=16), 'body', 'steel', .0008); add(cyl(.205, .28, .0042, z=-.013, y=s * .0155, seg=16), 'body', 'bright', .0006); add(cyl(.192, .207, .0072, .0062, z=-.013, y=s * .0155, seg=16), 'body', 'rubber', .001)
    for x, z in ((.03, .02), (.2, .02), (.27, .018), (-.02, .012)): pin(x, z, .0038, .0455)
    add(cyl(-.062, .148, .0118, z=B), 'bolt', 'bright', .0008); add(lathe([(-.088, .0085), (-.084, .0125), (-.062, .0132), (-.055, .0118)], z=B), 'bolt', 'steel', 0); add(wire([(-.030, -.008, B), (-.032, -.034, B - .005), (-.036, -.052, B - .010)], .0046), 'bolt', 'steel', 0)
    kn = lathe([(0, .0055), (.004, .0085), (.014, .0118), (.026, .0122), (.033, .0095), (.036, .004)], seg=24); kn.data.transform(Matrix.Translation((-.036, -.047, B - .009)) @ Matrix.Rotation(math.radians(-100), 4, 'Z')); add(kn, 'bolt', 'poly', 0)
    add(prof([(.066, -.01), (.138, -.01), (.136, -.082), (.064, -.076)], .031), 'mag', 'steel', .003, 3); add(prof([(.060, -.074), (.140, -.080), (.141, -.090), (.061, -.084)], .035), 'mag', 'poly', .002); [add(box(x, x + .006, -.070, -.03, .034), 'mag', 'steel', .0012) for x in (.082, .108)]
    add(prof([(.022, -.012), (.028, -.012), (.026, -.024), (.032, -.037), (.028, -.038), (.021, -.025)], .007), 'trigger', 'bright', .001)
    bake_and_export({'bolt': (0, 0, B), 'trigger': (.025, 0, -.012), 'mag': (.1, 0, -.02)})
