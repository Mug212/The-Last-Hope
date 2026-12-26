"""Builds the weapons into assets/guns/*.glb. Scans for the Shepherd and Sable, own designs for everything else.
blender -b --factory-startup --python tools/blender/guns.py -- shepherd|sable|volk|longinus|brandt|kestrel|halberd|mora|blade|thrown|grenades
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
            'olive': ((.075, .080, .047), (.17, .17, .12), .62, 0, 0, .45), 'resin': ((.115, .038, .016), (.23, .09, .04), .4, 0, 0, .18), 'rubber': ((.012, .012, .012), (.03, .03, .03), .85, 0, 0, .5), 'glass': ((.012, .02, .035), (.012, .02, .035), .06, .4, .4, 0), 'paint': ((.75, .72, .62), (.75, .72, .62), .5, 0, 0, 0),
            'walnut': ((.105, .045, .018), (.24, .125, .06), .46, 0, 0, .35), 'tan': ((.20, .155, .095), (.30, .25, .17), .68, 0, 0, .5), 'blade': ((.36, .37, .38), (.72, .72, .72), .27, 1, 1, .06), 'cord': ((.10, .085, .055), (.17, .15, .10), .9, 0, 0, 1.4), 'shell': ((.30, .022, .016), (.38, .05, .04), .5, 0, 0, .1), 'brass': ((.55, .36, .12), (.72, .52, .22), .3, 1, 1, .05), 'band': ((.60, .42, .05), (.60, .42, .05), .55, 0, 0, 0), 'pale': ((.33, .34, .32), (.42, .42, .40), .5, 0, 0, .15)}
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
        if name in ('glass', 'paint', 'band'): wear = math_('MULTIPLY', wear, 0.)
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


# ---------- shapes the newer guns share ----------
def ring(x0, x1, r, wall, z, group='body', mat='steel'): add(cut(lathe([(x0, r), (x0, r + wall), (x1, r + wall), (x1, r)], z=z, seg=32), cyl(x0 - .02, x1 + .02, r, z=z, seg=32)), group, mat, 0)
def guard(pts, r=.0022): add(wire([(x, 0, z) for x, z in pts], r), 'body', 'steel', 0)
def trig(x, z, pull=.028): add(prof([(x - .003, z), (x + .003, z), (x, z - pull * .52), (x + .006, z - pull), (x + .002, z - pull - .001), (x - .005, z - pull * .55)], .0065), 'trigger', 'bright', .001)
def grip(x, z, mat='poly', w=.029): add(prof([(x + dx, z + dz) for dx, dz in ((.012, 0), (.004, -.026), (0, -.048), (-.008, -.072), (-.018, -.094), (-.026, -.104), (-.058, -.096), (-.056, -.084), (-.046, -.056), (-.038, -.026), (-.036, -.008), (-.044, .008), (-.03, .012))], w), 'body', mat, .0065, 4)

if which == 'brandt':   # a heavy old service pistol: long flat slide, walnut panels, spur hammer
    B = .046
    fr = prof([(-.040, .028), (.172, .028), (.172, .015), (.158, .009), (.066, .008), (.058, .002), (.024, .000), (.012, -.030), (-.008, -.090), (-.012, -.098), (-.056, -.086), (-.053, -.076), (-.040, -.030), (-.036, -.006), (-.054, .012), (-.050, .020)], .0225); add(fr, 'body', 'steel', .0022, 3)
    for s_ in (-1, 1): add(prof([(.010, -.012), (-.012, -.078), (-.046, -.069), (-.031, -.024), (-.028, -.004), (.006, -.004)], .0055, s_ * .0128), 'body', 'walnut', .0024, 3); pin(-.012, -.020, .0032, .0325 if s_ > 0 else .0326, mat='bright'); pin(-.028, -.064, .0032, .0325 if s_ > 0 else .0326, mat='bright')
    guard([(.070, .009), (.070, -.012), (.058, -.025), (.038, -.026), (.018, -.016)], .0026)
    add(lathe([(.03, .0085), (.183, .0085), (.183, .0062), (.178, .0058)], z=B), 'body', 'bright', 0); add(cyl(.13, .178, .0052, z=.0325), 'body', 'steel', .0006)
    sl = prof([(-.040, .029), (.176, .029), (.180, .034), (.180, .056), (.172, .0625), (-.034, .0625), (-.041, .056)], .0262)
    tools = [box(.046, .094, .046, .07, .02, -.0085)] + [box(-.034 + i * .0052, -.0318 + i * .0052, .031, .059, .0014, y) for i in range(8) for y in (-.0131, .0131)] + [cyl(.12, .2, .0088, z=B)]
    add(cut(sl, *tools), 'bolt', 'steel', .0016); add(box(.047, .093, .040, .0535, .019, 0), 'bolt', 'bright', .001)
    add(cut(box(-.032, -.020, .0618, .0705, .021), box(-.04, -.01, .0655, .08, .0042)), 'bolt', 'steel', .0006); add(prof([(.158, .062), (.172, .062), (.170, .0698), (.164, .0698)], .0036), 'bolt', 'steel', .0004)
    add(box(-.0201, -.0197, .0665, .0686, .0018, -.0055), 'bolt', 'paint', 0); add(box(-.0201, -.0197, .0665, .0686, .0018, .0055), 'bolt', 'paint', 0)
    add(prof([(-.044, .024), (-.036, .024), (-.038, .046), (-.046, .056), (-.056, .058), (-.050, .048)], .0085), 'hammer', 'steel', .001)
    add(box(.040, .062, .018, .026, .0272), 'body', 'bright', .001); add(box(-.034, -.020, .016, .0225, .0275), 'body', 'bright', .001); trig(.046, .010, .025)
    m = prof([(.010, .006), (-.012, -.094), (-.044, -.086), (-.026, .010)], .0155); add(m, 'mag', 'bright', .0015); add(prof([(-.006, -.093), (-.008, -.101), (-.058, -.089), (-.054, -.082)], .0235), 'mag', 'steel', .002)
    bake_and_export({'bolt': (0, 0, B), 'hammer': (-.040, 0, .026), 'trigger': (.046, 0, .010), 'mag': (-.008, 0, -.02)}, 1024)

if which == 'kestrel':   # small and square, stock on two rods, straight magazine ahead of the trigger
    B, S = .047, .0985
    up = prof([(-.075, .026), (.205, .026), (.212, .032), (.212, .060), (.200, .070), (-.066, .070), (-.075, .062)], .037); add(cut(up, box(.040, .092, .046, .0625, .03, -.02), *[box(.115 + i * .021, .127 + i * .021, .052, .060, .1) for i in range(4)]), 'body', 'steel', .0025, 3)
    add(prof([(-.075, .028), (.108, .028), (.108, .000), (.094, -.012), (.070, -.012), (.066, .002), (.010, .000), (-.046, .004), (-.075, .014)], .034), 'body', 'poly', .003, 3)
    add(prof([(.112, .030), (.208, .030), (.208, .008), (.196, -.002), (.128, -.002), (.112, .006)], .040), 'body', 'poly', .006, 4)
    fg = prof([(.182, .002), (.160, .002), (.156, -.030), (.160, -.052), (.180, -.052), (.184, -.030)], .027); add(fg, 'body', 'poly', .007, 4)
    add(lathe([(.200, .0100), (.232, .0100), (.234, .0125), (.262, .0125), (.264, .0112), (.264, .0052), (.250, .0046)], z=B), 'body', 'steel', .0004)
    grip(0, -.002); guard([(.066, -.004), (.064, -.026), (.048, -.037), (.024, -.036), (.008, -.026)]); trig(.036, 0)
    for y in (-.0125, .0125): add(cyl(-.235, -.05, .0042, z=.050, y=y, seg=14), 'body', 'steel', 0)
    add(prof([(-.226, .066), (-.246, .064), (-.250, -.040), (-.244, -.056), (-.230, -.054), (-.232, .000), (-.226, .034)], .031), 'body', 'poly', .004, 3); add(prof([(-.246, .062), (-.253, .058), (-.257, -.038), (-.250, -.055), (-.244, -.054)], .033), 'body', 'rubber', .003, 2)
    rail(-.055, .195, .0695)
    add(box(-.046, -.022, .076, .086, .022), 'body', 'steel'); ring(-.036, -.031, .0075, .0025, S); add(box(-.036, -.031, .084, S - .008, .007), 'body', 'steel', .0006)
    for s_ in (-1, 1): add(prof([(-.044, .085), (-.024, .085), (-.028, .101), (-.040, .103)], .0025, s_ * .0112), 'body', 'steel', .0006)
    add(box(.168, .188, .076, .084, .018), 'body', 'steel'); add(cyl(.082, S + .0004, .0013, .0011, y=.178, seg=10, axis='Z'), 'body', 'steel', 0); ring(.172, .184, .0112, .0018, S)
    add(box(.036, .092, .049, .061, .012, -.0112), 'bolt', 'bright', .0012); add(cyl(.0165, .036, .0045, .0055, z=.058, y=.098, seg=16, axis='Y'), 'bolt', 'steel', .0008)
    for x, z in ((-.055, .018), (.012, .012), (.060, .008), (.098, .012)): pin(x, z, .0032, .0362)
    add(prof([(.012, .012), (.020, .018), (.036, .014), (.036, .010), (.020, .008)], .005, .0185), 'body', 'bright', .001)
    n = 8; fr_ = [(.103 + .010 * (i / n) ** 2, -.002 - .155 * i / n) for i in range(n + 1)]; bk = [(x - .030, z + .003 * i / n) for i, (x, z) in enumerate(fr_)]
    add(prof(fr_ + bk[::-1], .0205), 'mag', 'steel', .0025, 2); add(prof([(.117, -.154), (.118, -.163), (.080, -.160), (.079, -.151)], .0245), 'mag', 'poly', .002)
    bake_and_export({'trigger': (.036, 0, 0), 'mag': (.09, 0, -.01)}, 1024)

if which == 'halberd':   # long free-floating fore-end, sand-coloured furniture, and a small tube sight with a lit dot
    B, S = .046, .1085
    low = prof([(-.078, .042), (.168, .042), (.168, .010), (.150, -.004), (.146, -.024), (.078, -.024), (.070, -.006), (-.010, -.006), (-.050, .004), (-.078, .014)], .0345); add(cut(low, box(.084, .136, -.05, .012, .025)), 'body', 'steel', .0018)
    up = prof([(-.078, .042), (.180, .042), (.180, .064), (.172, .070), (-.070, .070), (-.078, .060)], .034); add(cut(up, box(.034, .102, .046, .0635, .03, -.019)), 'body', 'steel', .0018); add(box(.030, .106, .0455, .064, .022, .004), 'body', 'steel', 0)
    hg = lathe([(.176, .0255), (.182, .0265), (.420, .0255), (.426, .0235)], z=.044, seg=6); sl = [prof([(.200 + i * .036, .036), (.222 + i * .036, .036), (.228 + i * .036, .052), (.206 + i * .036, .052)], .1) for i in range(6)] + [box(.204 + i * .036, .226 + i * .036, .0, .03, .011) for i in range(6)]
    add(cut(hg, lathe([(.16, .0185), (.44, .0185)], z=.044), *sl), 'body', 'tan', .0012); rail(-.068, .172, .0695); rail(.186, .416, .0675)
    add(lathe([(.17, .0098), (.40, .0090), (.40, .0080), (.505, .0078)], z=B), 'body', 'steel', 0); br = lathe([(.498, .0082), (.500, .0112), (.548, .0112), (.552, .0098), (.552, .0055), (.535, .005)], z=B)
    add(cut(br, *[cyl(.508 + i * .011, .5145 + i * .011, .03, z=B + .014, seg=4) for i in range(0)], *[box(.507 + i * .013, .514 + i * .013, B - .004, B + .004, .05) for i in range(3)], *[box(.507 + i * .013, .514 + i * .013, B + .004, B + .03, .005) for i in range(3)]), 'body', 'steel', .0004, 1)
    grip(.002, -.004, 'tan'); guard([(.072, -.010), (.068, -.032), (.050, -.041), (.026, -.040), (.008, -.030)]); trig(.036, -.003)
    add(cyl(-.235, -.072, .0145, z=.036), 'body', 'steel', .001); [add(ringed, 'body', 'steel', 0) for ringed in [cyl(-.092, -.082, .0175, z=.036, seg=12)]]
    st = prof([(-.130, .056), (-.150, .061), (-.292, .061), (-.300, .054), (-.306, -.040), (-.298, -.058), (-.276, -.056), (-.250, -.022), (-.206, .006), (-.146, .014), (-.130, .020)], .034); add(cut(st, prof([(-.268, .010), (-.216, .013), (-.250, -.010), (-.276, -.030), (-.280, -.016)], .1)), 'body', 'tan', .0045, 3)
    add(prof([(-.300, .060), (-.313, .055), (-.318, -.040), (-.311, -.060), (-.299, -.058)], .036), 'body', 'rubber', .003, 3)
    # Tube sight on a low mount: open at both ends, so he really looks through it
    t = lathe([(.014, .0165), (.018, .0185), (.034, .0185), (.038, .0170), (.074, .0170), (.078, .0190), (.100, .0190), (.104, .0172)], z=S, seg=40); add(cut(t, cyl(0, .12, .0148, z=S, seg=40)), 'body', 'steel', .0006)
    add(prof([(.030, .0765), (.090, .0765), (.084, S - .0145), (.036, S - .0145)], .020), 'body', 'steel', .0015); add(box(.026, .094, .0705, .0800, .030), 'body', 'steel', .0015); add(cyl(S + .014, S + .026, .0085, y=.056, seg=20, axis='Z'), 'body', 'steel', .0008); add(cyl(-.031, -.014, .0080, z=S, y=.056, seg=20, axis='Y'), 'body', 'steel', .0008); pin(.044, .0755, .0042, .038); pin(.076, .0755, .0042, .038)
    for x, z in ((-.060, .028), (.014, .006), (.064, .006), (.158, .030)): pin(x, z, .0032, .0365)
    add(prof([(-.012, .018), (-.004, .024), (.020, .019), (.020, .015), (-.004, .013)], .005, .0188), 'body', 'bright', .001)
    add(box(.030, .100, .0490, .0615, .012, -.0095), 'bolt', 'bright', .0012); add(prof([(-.090, .060), (-.074, .060), (-.074, .068), (-.094, .068)], .046), 'body', 'steel', .0016)
    n = 8; fr_ = [(.133 + .030 * (i / n) ** 1.7, -.004 - .168 * i / n) for i in range(n + 1)]; bk = [(x - .046, z - .004 * i / n) for i, (x, z) in enumerate(fr_)]
    add(prof(fr_ + bk[::-1], .0235), 'mag', 'tan', .003, 3); add(prof([(.166, -.171), (.168, -.182), (.114, -.186), (.115, -.175)], .0275), 'mag', 'poly', .0025)
    for y in (-.012, .012):
        for k in (.33, .66): add(wire([(p[0] * (1 - k) + b_[0] * k, y, p[1] * (1 - k) + b_[1] * k) for p, b_ in list(zip(fr_, bk))[2:8:2]], .0014), 'mag', 'tan', 0)
    bake_and_export({'trigger': (.036, 0, -.003), 'mag': (.11, 0, -.01)}, 1024)

if which == 'mora':   # a farmer's idea of an army shotgun: walnut, blued steel, brass bead
    B = .050
    rc = prof([(-.062, .064), (.150, .066), (.156, .060), (.156, .006), (.140, -.004), (.020, -.006), (-.030, .000), (-.060, .012), (-.070, .040)], .038); add(cut(rc, box(.038, .108, .038, .0605, .03, -.021), box(.030, .100, -.02, .008, .020)), 'body', 'steel', .003, 3); add(box(.034, .112, .036, .062, .024, .004), 'body', 'steel', 0)
    add(lathe([(.15, .0135), (.18, .0125), (.545, .0112), (.548, .0112), (.548, .0095), (.52, .0092)], z=B), 'body', 'steel', 0); add(lathe([(.15, .0128), (.500, .0128), (.503, .0142), (.520, .0142), (.526, .0100), (.526, .002)], z=.0215), 'body', 'steel', .0004)
    add(prof([(.480, .018), (.496, .018), (.496, .052), (.480, .052)], .020), 'body', 'steel', .003)
    add(prof([(.10, .0655), (.538, .0605), (.538, .0635), (.10, .0690)], .007), 'body', 'steel', .0004); add(cut(box(.020, .034, .0650, .0735, .017), box(0, .05, .0695, .09, .0045)), 'body', 'steel', .0006); add(lathe([(.526, .0002), (.5268, .0016), (.529, .0022), (.5312, .0016), (.532, .0002)], z=.0712, seg=14), 'body', 'brass', 0); add(prof([(.525, .063), (.533, .063), (.531, .0700), (.527, .0700)], .0022), 'body', 'steel', 0)
    stock = prof([(-.056, .058), (-.090, .046), (-.130, .040), (-.330, .030), (-.336, .020), (-.346, -.092), (-.336, -.100), (-.320, -.098), (-.180, -.046), (-.110, -.030), (-.075, -.022), (-.030, -.004), (-.050, .010)], .036); add(stock, 'body', 'walnut', .012, 5); add(prof([(-.330, .031), (-.350, .028), (-.360, -.094), (-.336, -.101)], .038), 'body', 'rubber', .005, 3)
    guard([(.066, -.004), (.064, -.026), (.046, -.038), (.018, -.036), (-.004, -.022), (-.020, -.004)], .0028); trig(.034, -.004)
    for x, z in ((.012, .012), (.074, .010), (-.040, .034)): pin(x, z, .0036, .0395)
    fe = lathe([(.215, .0160), (.222, .0215), (.300, .0235), (.372, .0220), (.380, .0170)], z=.0235, seg=24); add(cut(fe, cyl(.2, .4, .0133, z=.0215), cyl(.2, .4, .0140, z=B), *[cut_ for i in range(9) for cut_ in [lathe([(.240 + i * .013, .0225), (.240 + i * .013, .03), (.244 + i * .013, .03), (.244 + i * .013, .0225)], z=.0235, seg=24)] if False]), 'bolt', 'walnut', .0012)
    for i in range(9): add(lathe([(.240 + i * .013, .0190), (.2415 + i * .013, .0243), (.2445 + i * .013, .0243), (.246 + i * .013, .0190)], z=.0215, seg=24), 'bolt', 'walnut', 0)
    for y in (-.0165, .0165): add(box(.12, .222, .020, .026, .003, y), 'bolt', 'steel', .0004)
    add(box(.040, .106, .040, .059, .012, -.0125), 'striker', 'bright', .0014)
    r = lathe([(-.030, .0002), (-.030, .0098), (-.016, .0098)], seg=20); add(r, 'round', 'brass', 0); add(lathe([(-.018, .0092), (.030, .0092), (.034, .0075), (.034, .0002)], seg=20), 'round', 'shell', 0)
    for o in parts['round']: o.data.transform(Matrix.Translation((0, -.4, 0)))   # apart, so the gun throws no dirt on it
    bake_and_export({'trigger': (.034, 0, -.004), 'round': (0, -.4, 0)}, 1024)

if which in ('blade', 'thrown'):   # held like a hammer: the handle stands where a pistol's grip does, the steel goes on upward
    import mathutils
    lean = Matrix.Rotation(math.radians(-17), 4, 'Y')
    if which == 'blade':
        # The herdsman's knife: broad working blade with a clipped point, horn and brass
        out_ = [(-.013, .012), (.017, .012), (.0188, .035), (.0199, .060), (.0202, .085), (.0194, .110), (.0172, .132), (.0133, .152), (.0070, .169), (-.0030, .183), (-.0082, .165), (-.0108, .147), (-.0122, .128), (-.0128, .09)]; v, f, n = [], [], len(out_); cx = -.0095
        for w in (-1, 1):
            for x, z in out_: v.append((x, w * (.0021 if x < 0 else .00015) * (1 - .8 * max(0, z - .12) / .062), z))
        f = [tuple(range(n)), tuple(range(2 * n - 1, n - 1, -1))] + [(i, (i + 1) % n, n + (i + 1) % n, n + i) for i in range(n)]; b_ = mesh('b', v, f); add(b_, 'body', 'blade', 0)
        for s_ in (-1, 1): add(wire([(-.006, s_ * .0014, .024), (-.0055, s_ * .0014, .075), (-.005, s_ * .0010, .125)], .0011, 6), 'body', 'blade', 0)
        add(prof([(-.021, .004), (.027, .004), (.029, .008), (.024, .012), (-.018, .012), (-.022, .009)], .013), 'body', 'brass', .002, 3)
        h = lathe([(-.004, .0135), (.012, .0125), (.034, .0142), (.062, .0146), (.090, .0128), (.104, .0150), (.112, .0140)], seg=24); h.data.transform(Matrix.Rotation(math.pi / 2, 4, 'Y') @ Matrix.Diagonal((1, .80, 1.12, 1))); add(h, 'body', 'walnut', .001)
        c = lathe([(.111, .0145), (.114, .0155), (.120, .0140), (.123, .006)], seg=24); c.data.transform(Matrix.Rotation(math.pi / 2, 4, 'Y') @ Matrix.Diagonal((1, .80, 1.12, 1))); add(c, 'body', 'brass', .0006)
        for z in (-.030, -.078): add(cyl(-.0128, .0128, .0026, z=z, y=.001, seg=12, axis='Y'), 'body', 'brass', .0004)
    else:
        out_ = [(-.009, -.004), (.009, -.004), (.0135, .040), (.0125, .082), (0, .128), (-.0125, .082), (-.0135, .040)]; n = len(out_)
        v = [(x, w * .0022, z) for w in (-1, 1) for x, z in out_] ; b_ = mesh('b', v, [tuple(range(n)), tuple(range(2 * n - 1, n - 1, -1))] + [(i, (i + 1) % n, n + (i + 1) % n, n + i) for i in range(n)]); add(b_, 'body', 'blade', .0018, 1)
        tang = prof([(-.0085, .0), (.0085, .0), (.0075, -.086), (.010, -.094), (.006, -.104), (-.006, -.104), (-.010, -.094), (-.0075, -.086)], .0044); add(cut(tang, cyl(-.02, .02, .0036, z=-.095, y=0, seg=16, axis='Y')), 'body', 'steel', .0008)
        for i in range(17): add(wire([(-.0095, 0, -.008 - i * .0046), (0, -.0046, -.0098 - i * .0046), (.0095, 0, -.0104 - i * .0046), (0, .0046, -.0086 - i * .0046), (-.0095, 0, -.008 - i * .0046)], .0021, 4), 'body', 'cord', 0)
    for o in parts['body']: o.data.transform(Matrix.Translation((-.018, 0, 0)) @ lean)
    bake_and_export({}, 512)

if which == 'grenades':   # captured stock, each told apart by its shape as well as its band
    def lever(z, r): add(prof([(-.004, z + .018), (.010, z + .020), (.020, z + .010), (r + .010, z - .020), (r + .009, z - .050), (r + .006, z - .050), (r + .005, z - .020), (.014, z + .006), (-.004, z + .010)], .010), group, 'steel', .0008); add(wire([(-.012, -.004, z + .012), (-.024, -.004, z + .010), (-.030, -.004, z + .001), (-.022, -.004, z - .006), (-.012, -.004, z + .003)], .0011, 6), group, 'bright', 0)
    def stand(rings, mat, seg=28): o = lathe(rings, seg=seg); o.data.transform(Matrix.Rotation(-math.pi / 2, 4, 'Y')); return add(o, group, mat, .0008)
    group = 'frag'; stand([(-.032, .004), (-.030, .018), (-.018, .028), (0, .0305), (.018, .027), (.030, .016), (.034, .012)], 'olive'); stand([(-.003, .0302), (-.003, .0312), (.003, .0312), (.003, .0302)], 'band'); stand([(.030, .0095), (.052, .0095), (.054, .008)], 'steel', 16); lever(.036, .027)
    group = 'smoke'; stand([(-.060, .028), (-.058, .030), (.056, .030), (.058, .028)], 'pale'); stand([(.030, .0302), (.030, .0308), (.040, .0308), (.040, .0302)], 'band'); stand([(.056, .0095), (.074, .0095), (.076, .008)], 'steel', 16); lever(.058, .027)
    group = 'flash'; b_ = stand([(-.052, .020), (-.050, .024), (-.040, .024), (-.040, .021), (.040, .021), (.040, .024), (.050, .024), (.052, .020)], 'steel', 6); stand([(-.004, .0212), (-.004, .0218), (.006, .0218), (.006, .0212)], 'paint', 6); stand([(.050, .0095), (.068, .0095), (.070, .008)], 'steel', 16); lever(.052, .021)
    apart = {'frag': (0, -.3, 0), 'smoke': (0, 0, 0), 'flash': (0, .3, 0)}
    for k, at in apart.items(): [o.data.transform(Matrix.Translation(at)) for o in parts[k]]
    bake_and_export(apart, 512)
