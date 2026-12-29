"""Build a mobile, prelit, indexed mesh from evaluated Blender geometry.

Sample the studio softboxes, local bulbs and contact shadows once in model space.
An orthographic viewer can then orbit on a phone without dynamic shadow maps.
"""
from pathlib import Path
from math import cos, sin, sqrt, radians
import bpy
import sys
import time
import json
from mathutils import Vector

sc = bpy.context.scene
name = sc.name
if name not in ("cafe", "salon", "workshop"):
    raise ValueError("Open one of the three original miniature scenes.")
out = Path(__file__).parent / "renders"
out.mkdir(exist_ok=True)
if "--mesh-only" not in sys.argv:
    sc.render.filepath = str(out / (name + ".png"))
    bpy.ops.render.render(write_still=True)
mats = {}
for material in bpy.data.materials:
    if material.node_tree is None:
        continue
    shader = next((node for node in material.node_tree.nodes if node.type == "BSDF_PRINCIPLED"), None)
    if shader:
        inputs = shader.inputs
        emission = inputs["Emission Strength"].default_value if max(inputs["Emission Color"].default_value[:3]) else 0
        mats[material.name] = (tuple(inputs["Base Color"].default_value[:3]), emission, inputs["Metallic"].default_value)
accents = {
    tuple(o.matrix_world.translation): (tuple(o.data.color), o.data.energy)
    for o in sc.objects if o.type == "LIGHT" and o.data.type == "POINT"
}

from mathutils.bvhtree import BVHTree
start=time.time()
buildings=[o for o in sc.objects if o.type in ('MESH','CURVE','FONT') and not o.hide_render]
for ob in buildings:
    for mod in ob.modifiers:
        if mod.type=='BEVEL':mod.segments=2 if mod.width>=.038 else 1
    if ob.type=='CURVE':ob.data.bevel_resolution=0
dep=bpy.context.evaluated_depsgraph_get()
triangles=[]
coords=[]
patches=[]
for ob in buildings:
    ev=ob.evaluated_get(dep)
    tmp=ev.to_mesh()
    tmp.transform(ob.matrix_world)
    tmp.calc_loop_triangles()
    matname=ob.data.materials[0].name
    material=mats[matname]
    offset=len(coords)
    coords.extend(v.co.copy() for v in tmp.vertices)
    triangles.extend(tuple(i+offset for i in tri.vertices) for tri in tmp.loop_triangles)
    ns=[n.vector.copy() for n in tmp.corner_normals]
    large=set()
    for poly in tmp.polygons:
        if len(poly.vertices)==4 and poly.area>.059:
            p=[coords[v+offset] for v in poly.vertices]
            u=p[1]-p[0];v=p[3]-p[0]
            if (p[0]+u+v-p[2]).length<.0002 and min(u.length,v.length)>.114:
                large.add(poly.index)
                patches.append((p,[poly.normal.copy()]*4,material))
    for tri in tmp.loop_triangles:
        if tri.polygon_index not in large:
            patches.append(([coords[i+offset] for i in tri.vertices],[ns[i] for i in tri.loops],material))
    ev.to_mesh_clear()
bvh=BVHTree.FromPolygons(coords,triangles,all_triangles=True)
print('Occlusion mesh:',len(coords),len(triangles),flush=True)
def unit(v):return Vector(v).normalized()
def rayset(n):
    for i in range(n):
        z=2*(i+.5)/n-1
        radius=sqrt(1-z*z)
        yield Vector((radius*cos(i*2.39996),radius*sin(i*2.39996),z))
directions=list(rayset(48))
eye=unit((.441,-.83,.342))
key=unit((-.5,-.6,.81))
fill=unit((.9,-.35,.52))
rim=unit((.4,.74,.72))
glints=[(d,(d+eye).normalized(),power) for d,power in [(key,.11),(fill,.088),(rim,.23)]]
rays=[(key+d*.43).normalized() for d in rayset(10)]
bulbs=[(Vector(p),color,power) for p,(color,power) in accents.items()]
# The first two bytes in the vertex layout hold warm light and emissions.
# At night the client fades between studio and evening light, no shadow map.
warm_lamps=[(p,1.22) for p,c,power in bulbs]
warm_lamps.extend((Vector((x,-.528,2.173)),.66) for x in (-1.6,0,1.6))
warm_lamps.extend((Vector((x,-.17,3.126)),.113) for x in (-1.23,-.619,0,.619,1.23))
if name=='cafe':
    warm_lamps.extend((Vector((x,-.288,.829)),.127) for x in (-1.8,-1.2,-.6,0,.6,1.2,1.8))
    warm_lamps.append((Vector((2.855,.354,2.71)),.39))
elif name=='salon':
    warm_lamps.extend((Vector((x,1.265,1.865)),.86) for x in (-1.795,-.262,.262,1.795))
    warm_lamps.append((Vector((2.695,.144,2.253)),.45))
else:
    warm_lamps.extend((Vector((x,.453,2.39)),.596) for x in (-1.38,1.38))
def sample(p,n,mat):
    albedo,glow,metal=mat
    if glow:
        return [min(1,x*(1+.325*glow)) for x in albedo]+[1,1]
    origin=p+n*.004
    occ=0.
    for d in directions:
        nd=n.dot(d)
        if nd<=0:continue
        dist=bvh.ray_cast(origin,d,.696)[3]
        if dist is not None:occ+=nd*(1-dist/.696)
    ambient=max(.09,1-.94*occ/12)
    sun=0.
    if n.dot(key)>-.4:
        for d in rays:
            cosine=n.dot(d)
            if cosine>0 and bvh.ray_cast(origin,d,5.75)[3] is None: sun+=cosine*.109
    side=max(0,n.dot(fill))*.535
    back=max(0,n.dot(rim))*.71
    base=(.384+.183*n.z)*ambient+.095
    sun*=.55+.45*ambient
    side*=ambient
    back*=ambient
    light=[base+sun+.72*side+back, base+.873*sun+.86*side+.72*back,base+.72*sun+side+.416*back]
    spec=sum(max(0,n.dot(h))**(22 if metal else 16)*w for d,h,w in glints)*(.33+metal*1.36)*ambient**2
    for pos,c,power in bulbs:
        v=pos-p
        d2=v.length_squared
        if d2>1.91:continue
        strength=max(0,n.dot(v.normalized()))*.017*power/(d2+.083)*ambient
        if strength>0:
            for i in range(3):light[i]+=c[i]*strength
    warm=0
    for pos,power in warm_lamps:
        v=pos-p
        d2=v.length_squared
        if d2>5:continue
        facing=max(0,n.dot(v.normalized()))
        warm+=power*((.92*facing+.08)/(d2+.138)-.017)
    warm=min(1,max(0,warm)*(.58+.42*ambient)/4)
    if p.z>3.41:warm*=.09
    if n.z>.65 and p.z>3.46:
        spec+=.17*(max(0,(p.x*.31+.61))**2)*ambient
    def film(x):
        return min(1,x/(1+.53*x)*1.13)
    day=[film(x*(1+metal*.28)*l+spec+.006*ambient) for x,l in zip(albedo,light)]
    return day+[warm,0]
ids={}
verts=[]
indices=[]
def index(p,n,material):
    key=(tuple(round(c*4000) for c in p),tuple(round(c*100) for c in n),material)
    if key not in ids:
        color=sample(p,n,material)
        ids[key]=len(verts)
        verts.append((p.x,p.z,-p.y,*color))
    return ids[key]
# Only the front arc of this cutaway is reachable. Cull hidden panels before
# tessellating them, retaining any face visible from the orbit envelope.

views=[unit((sin(radians(a)),-cos(radians(a)),h)) for a in range(-72,73,18) for h in (.18,.41,.69)]
def exposed(pts):
    normal=(pts[1]-pts[0]).cross(pts[2]-pts[0]).normalized()
    if normal.z<-.988:return False
    valid=[d for d in views if normal.dot(d)>.001]
    if not valid:return False
    center=sum(pts,Vector())/len(pts)
    for p in [center]+[v.lerp(center,.025) for v in pts]:
        origin=p+normal*.002
        if any(bvh.ray_cast(origin,d,8)[3] is None for d in valid):return True
    # Cover inset windows or cutouts with a visible centre that is off-axis.
    return (pts[1]-pts[0]).cross(pts[-1]-pts[0]).length>.15 and normal.z>=-.05 and center.z>0
for pts,norm,matdef in patches:
    if not exposed(pts) and not (name=='salon' and pts[0].x>2.42):continue
    if len(pts)==3:
        ids3=tuple(index(p,n,matdef) for p,n in zip(pts,norm))
        if len(set(ids3))==3:indices.extend(ids3)
    else:
        o=pts[0]
        u=pts[1]-o
        v=pts[3]-o
        nx=max(1,round(u.length/.149))
        ny=max(1,round(v.length/.149))
        grid=[[index(o+u*(i/nx)+v*(j/ny),norm[0],matdef) for i in range(nx+1)] for j in range(ny+1)]
        for j in range(ny):
            for i in range(nx):
                a,b,c,d=grid[j][i],grid[j][i+1],grid[j+1][i+1],grid[j+1][i]
                indices.extend((a,b,c,a,c,d))
print('Baked',len(verts),'vertices',len(indices)//3,'triangles in',round(time.time()-start,1),'s',flush=True)
(out/(name+'.json')).write_text(json.dumps([verts,indices],separators=(',',':')))
