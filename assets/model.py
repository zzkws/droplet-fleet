"""水滴造型教学样本 · 从旋转剖面得到光滑的 3.5 米长镜面体。
用法：在空目录运行 blender --background --factory-startup --python model.py
或安装匹配 Python 版本的官方 bpy 模块后运行 python model.py。
脚本清空当前场景，只应在新 Blender 进程中执行。输出位置为脚本目录。
"""
import bpy
from math import pi, cos, sin
from pathlib import Path
root = Path(__file__).resolve().parent
bpy.ops.wm.read_factory_settings(use_empty=True)
scene=bpy.context.scene
scene.unit_settings.system='METRIC'

# X 为长轴。前端切线竖直，前后两段在最大截面处保持水平切线。
def bezier(curve,t):
    s=1-t
    b=[s**3,3*s*s*t,3*s*t*t,t**3]
    return [sum(i*j[d] for i,j in zip(b,curve)) for d in (0,1)]

front=[(-1.75,0),(-1.75,.48),(-1.39,.80),(-.91,.80)]
back=[(-.91,.80),(-.19,.80),(.91,.245),(1.75,0)]
profile=[bezier(front,i/32) for i in range(32)]+[bezier(back,i/48) for i in range(49)]
verts=[]
faces=[]
sides=112
previous=None
for x,r in profile:
    n=sides if r>1e-6 else 1
    ring=list(range(len(verts),len(verts)+n))
    for j in range(n):
        a=2*pi*j/n
        verts.append((x,r*cos(a),r*sin(a)))
    if previous:
        for j in range(sides):
            k=(j+1)%sides
            ids=[previous[j%len(previous)],previous[k%len(previous)],ring[k%n],ring[j%n]]
            faces.append(list(dict.fromkeys(ids)))
    previous=ring

mesh=bpy.data.meshes.new('Continuous profile')
mesh.from_pydata(verts,[],faces)
mesh.update()
for polygon in mesh.polygons:
    polygon.use_smooth=True
probe=bpy.data.objects.new("Droplet 3.5 m",mesh)
scene.collection.objects.link(probe)
bpy.context.view_layer.objects.active=probe
probe.select_set(True)
mat=bpy.data.materials.new('Silver · mirror')
mat.use_nodes=True
shader=mat.node_tree.nodes.get('Principled BSDF')
shader.inputs['Base Color'].default_value=(.9,.93,1.,1.)
shader.inputs['Metallic'].default_value=1.
shader.inputs['Roughness'].default_value=.038
mesh.materials.append(mat)
# 材质本身没有星空。网页要另外指定环境光与反射。
bpy.ops.wm.save_as_mainfile(filepath=str(root/'水滴.blend'),compress=True)
bpy.ops.export_scene.gltf(filepath=str(root/'drop.glb'),export_format='GLB',use_selection=True)
print('Droplet',list(probe.dimensions),len(verts),len(faces))

# 供离线游戏直接嵌入，在 JS 中把局部 -X 转到 -Z。
import json
mesh.calc_loop_triangles()
json.dump(dict(position=[round(x,7) for v in mesh.vertices for x in v.co],index=[x for f in mesh.loop_triangles for x in f.vertices]),open(root/'drop.json','w'),separators=(',',':'))
