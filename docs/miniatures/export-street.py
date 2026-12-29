"""Blender 4.5: bake the surroundings of street.blend for the Three.js camera.
All four glTF meshes use the same local coordinates as their editable sources.
The road is a separate reflective surface created by the web renderer.
"""
import json
from math import exp
from pathlib import Path
import bpy
from mathutils import Vector

scene = bpy.context.scene
assert scene.name == 'Uliczka po deszczu'
scene.frame_set(1)
out = Path(__file__).parent / "renders"
out.mkdir(exist_ok=True)
vertices, indices, bulbs = [], [], []
lookup = {}
sources = []
shops = {}
for group in scene.collection.children:
    tag = group.name[:2]
    if tag in ('01', '02', '03'):
        anchor = next(o for o in group.objects if o.name.endswith('całość'))
        shops[{'01': 'gastronomia', '02': 'wizyty', '03': 'fachowcy'}[tag]] = [
            round(v, 6) for v in (anchor.location.x, -anchor.location.y, anchor.rotation_euler.z)
        ]
    if tag not in ('04', '05', '07'):
        continue
    for ob in group.objects:
        if ob.type not in ('MESH', 'CURVE') or ob.hide_render:
            continue
        label = ob.active_material.name
        if label.startswith("Asfalt") or abs(ob.location.x) > 30:
            continue
        for mod in ob.modifiers:
            if mod.type == 'BEVEL':
                if tag == '07' or label.startswith('Kostka'):
                    mod.show_viewport = False
                else:
                    mod.segments = 1
        if ob.type == 'CURVE':
            ob.data.bevel_resolution = 0
        if label.startswith(('Oprawy', 'Klosze')):
            x, y, z = ob.location
            size = .32 if tag == '07' else 1.65 if label.startswith('Klosze') else .71
            bulbs.append([round(q, 4) for q in (x, z, -y, size)])
        sources.append((tag, ob))

key = Vector((-.41, .83, .68)).normalized()

def shade(tag, label, base, p, n):
    if label.startswith(('Oprawy', 'Klosze')):
        return (1, .80, .50)
    if label.startswith('Dalekie'):
        return [v * .68 for v in base]
    if tag == '07':
        return [v * k * (.43 + .26 * abs(n.z)) for v,k in zip(base,(.43,.57,.97))]
    light = .12 + .74 * max(0, key.dot(n))
    if label.startswith(('Oznakowanie', 'Pasy')):
        return [v * k for v,k in zip(base, (.34,.39,.56))]
    if tag == '04':
        # Recessed plinths with a narrow strip of light along the seam.
        shadow = min(1, max(.18,(p.z-1.98)*2.8))
        light *= shadow
    rgb = [v * k * light for v,k in zip(base,(.42,.51,.88))]
    for x,z,_ in shops.values():
        d = (p.x-x)**2/5 + (p.z-z-2.23)**2/.42
        if d < 5 and p.y < .1 and n.y > .01:
            for i,channel in enumerate((.038,.054,.005)):
                rgb[i] += channel * exp(-d)
    if tag == '05':
        light = max(0, n.y) * .32 + .32 * max(n.z,0)
        rgb = [v + light * c for v,c in zip(rgb,base)]
    return [min(1, c) for c in rgb]

deps = bpy.context.evaluated_depsgraph_get()
for tag, ob in sources:
    ev = ob.evaluated_get(deps)
    mesh = ev.to_mesh()
    mesh.transform(ob.matrix_world)
    mesh.calc_loop_triangles()
    m = ob.active_material
    def web(xyz):
        return Vector((xyz.x, xyz.z, -xyz.y))
    for tri in mesh.loop_triangles:
        for i in tri.loops:
            p = web(mesh.vertices[mesh.loops[i].vertex_index].co)
            n = web(mesh.corner_normals[i].vector)
            col = shade(tag, m.name, m.diffuse_color[:3], p, n)
            key_index = tuple(round(v * 512) for v in p) + tuple(round(v * 255) for v in col)
            if key_index not in lookup:
                lookup[key_index] = len(vertices)
                vertices.append([*p, *col, 0, 0])
            indices.append(lookup[key_index])
    ev.to_mesh_clear()
(out / 'street.json').write_text(json.dumps([vertices, indices, dict(shops=shops, bulbs=bulbs)], separators=(',',':')))
print(len(vertices), 'vertices,', len(indices)//3, 'triangles,', len(bulbs), 'lamp glows')
