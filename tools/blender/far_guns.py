"""Light copies of the guns, for soldiers seen across a yard. Writes assets/guns/far.glb. The game puts the full gun's own material on them.
blender -b --factory-startup --python tools/blender/far_guns.py"""
import bpy, os
ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..')); TRIS = {'volk': 2600, 'longinus': 2600, 'halberd': 2600, 'kestrel': 2200, 'mora': 1900}; done = []
for name, want in TRIS.items():
    bpy.ops.object.select_all(action='DESELECT'); before = set(bpy.data.objects); bpy.ops.import_scene.gltf(filepath=f'{ROOT}/assets/guns/{name}.glb')
    new = [o for o in bpy.data.objects if o not in before]; ms = [o for o in new if o.type == 'MESH' and o.name.split('.')[0] in ('body', 'bolt', 'mag', 'trigger', 'striker')]
    rest = [o.name for o in new if o not in ms]; bpy.ops.object.select_all(action='DESELECT') # joining removes the parts, so the names are taken first
    for o in ms: w = o.matrix_world.copy(); o.parent = None; o.matrix_world = w; o.select_set(True)
    bpy.context.view_layer.objects.active = ms[0]; bpy.ops.object.transform_apply(location=True, rotation=True, scale=True); bpy.ops.object.join(); g = bpy.context.view_layer.objects.active
    for n in rest: bpy.data.objects.remove(bpy.data.objects[n])
    bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.mesh.remove_doubles(threshold=.0004); bpy.ops.object.mode_set(mode='OBJECT')
    n = sum(len(p.vertices) - 2 for p in g.data.polygons); m = g.modifiers.new('d', 'DECIMATE'); m.ratio = min(1, want / n); bpy.ops.object.modifier_apply(modifier='d'); g.data.shade_smooth(); g.data.set_sharp_from_angle(angle=.7)
    g.data.materials.clear(); g.name = g.data.name = name; done.append(g); print('GUN', name, n, '->', sum(len(p.vertices) - 2 for p in g.data.polygons))
bpy.ops.object.select_all(action='DESELECT'); [o.select_set(True) for o in done]
bpy.ops.export_scene.gltf(filepath=f'{ROOT}/assets/guns/far.glb', use_selection=True, export_yup=True, export_animations=False, export_materials='NONE')
