"""运行 python assets/forms.py 从同目录 drop-forms.glb 生成四种形态的编辑工程。
本脚本会重置当前场景，请用独立的 Python 3.11 + bpy 4.3.0 进程。
"""
from pathlib import Path
import bpy, bmesh
from mathutils import Vector
import numpy as np

folder=Path(__file__).resolve().parent
bpy.ops.wm.read_factory_settings(use_empty=True)
scene=bpy.context.scene
scene.unit_settings.system='METRIC'
scene.name='水滴 · 四形态'
bpy.ops.import_scene.gltf(filepath=str(folder/'drop-forms.glb'))

names=['镜滴','星矛','分流','潮汐']
def collection(name):
    target=bpy.data.collections.new(name)
    scene.collection.children.link(target)
    return target

# 胶囊状曲面的两端在游戏里由重合的三角形封口。合并端点，让编辑副本拓扑闭合。
for me in bpy.data.meshes:
    bm=bmesh.new()
    bm.from_mesh(me)
    if len(bm.verts)<2000:
        bmesh.ops.remove_doubles(bm,verts=bm.verts,dist=0.000001)
    assert all(e.is_manifold for e in bm.edges)
    assert all(f.calc_area()>1e-12 for f in bm.faces)
    assert bm.calc_volume(signed=True)>0
    bm.to_mesh(me)
    bm.free()
    me.polygons.foreach_set('use_smooth',np.ones(len(me.polygons),dtype=np.bool_))
    me.update()
for i,name in enumerate(names):
    target=collection(f'{i+1:02} {name}')
    root=scene.objects[name]
    assert len(root.children)==[1,7,3,7][i]
    root['朝向']='圆头朝场景 −X，机背朝 +Z。坐标原点为各组的父级。'
    root['状态']='实战 t = 0 秒，技能未发动。光晕、轨迹和冲击波在游戏中实时计算。'
    root.empty_display_size=.09
    for o in [root,*root.children]:
        for source in list(o.users_collection):
            source.objects.unlink(o)
        target.objects.link(o)
        if o.type=='MESH':
            o.data.name=o.name.rstrip('123')
            o.color=o.data.materials[0].diffuse_color

# 四枚核心共用顶点顺序。镜滴本体可通过形态键预览同源的几何插值。
core=scene.objects['镜滴 · 核心']
core['形态键操作']='在数据属性中，选择星矛、分流或潮汐，把值从 0 调至 1。先把其他形态键复位。外部构件单独保留在各自集合。'
core.shape_key_add(name='镜滴')
for name in names[1:]:
    src=scene.objects[name+' · 核心'].data
    assert len(src.vertices)==len(core.data.vertices)==8850
    key=core.shape_key_add(name=name,from_mix=False)
    a=np.empty(3*len(src.vertices),dtype='f')
    src.vertices.foreach_get('co',a)
    key.data.foreach_set('co',a)
    key.value=0
    assert all(tuple(p.vertices)==tuple(q.vertices) for p,q in zip(core.data.polygons,src.polygons))
sil=bpy.data.materials['水银']
sil.metallic=1
sil.roughness=.038
surface=sil.node_tree.nodes.get('Principled BSDF')
assert surface.inputs['Metallic'].default_value==1 and abs(surface.inputs['Roughness'].default_value-.038)<1e-6

# 使用内部节点搭建柔光棚，场景没有文件纹理依赖。摄影棚不参与游戏。
rig=collection('05 反射灯与相机')
def place(name,data,pos):
    o=bpy.data.objects.new(name,data)
    rig.objects.link(o)
    o.location=pos
    o.rotation_euler=(-o.location).to_track_quat('-Z','Y').to_euler()
    o.hide_set(True)
    return o
world=bpy.data.worlds.new('深空反射棚')
scene.world=world
world.use_nodes=True
tree=world.node_tree
bg=tree.nodes.get('Background')
bg.inputs[1].default_value=1.1
coords=tree.nodes.new('ShaderNodeTexCoord')
coords.location=(-920,40)
dot=tree.nodes.new('ShaderNodeVectorMath')
dot.operation='DOT_PRODUCT'
dot.inputs[1].default_value=(.08,-.12,.45)
dot.location=(-720,40)
shift=tree.nodes.new('ShaderNodeMath')
shift.operation='ADD'
shift.inputs[1].default_value=.5
shift.location=(-500,40)
r=tree.nodes.new('ShaderNodeValToRGB')
r.location=(-270,50)
r.color_ramp.interpolation='EASE'
stops=[(0,(.027,.049,.09,1)),(.14,(.77,.86,1,1)),(.155,(2.3,2.6,3,1)),
       (.22,(.059,.08,.132,1)),(.39,(.004,.008,.016,1)),(.52,(.009,.014,.03,1)),
       (.58,(.6,.724,1.1,1)),(.69,(1.4,1.6,2.1,1)),(.71,(.012,.019,.03,1)),
       (.89,(.44,.55,.7,1)),(1,(.05,.08,.1,1))]
r.color_ramp.elements.remove(r.color_ramp.elements[1])
for i,(p,c) in enumerate(stops):
    stop=r.color_ramp.elements.new(p) if i else r.color_ramp.elements[0]
    stop.position=p
    stop.color=c
tree.links.new(coords.outputs['Generated'],dot.inputs[0])
tree.links.new(dot.outputs['Value'],shift.inputs[0])
tree.links.new(shift.outputs[0],r.inputs[0])
path=tree.nodes.new('ShaderNodeLightPath')
path.location=(-280,-320)
mix=tree.nodes.new('ShaderNodeMixRGB')
mix.location=(10,10)
mix.inputs[2].default_value=(.006,.012,.026,1)
bg.location=(240,20)
tree.nodes.get('World Output').location=(450,20)
tree.links.new(path.outputs['Is Camera Ray'],mix.inputs[0])
tree.links.new(r.outputs[0],mix.inputs[1])
tree.links.new(mix.outputs[0],bg.inputs[0])
for name,pos,power,tint,a,b in [
    ('上方柔光带',(2,-2,7),1150,(.74,.87,1),12,.82),
    ('左侧银光',(-7,-4,1),810,(.88,.93,1),7,1.5),
    ('背面暖光',(5,3,1),590,(1,.76,.52),6,.46)]:
    lamp=bpy.data.lights.new(name,'AREA')
    lamp.energy=power
    lamp.color=tint
    lamp.shape='RECTANGLE'
    lamp.size=a
    lamp.size_y=b
    place(name,lamp,pos)
cam=bpy.data.cameras.new('形态对照')
cam.type='ORTHO'
cam.ortho_scale=13.4
scene.camera=place('形态对照',cam,(-6,-20,6))
scene.render.engine='CYCLES'
scene.cycles.samples=20
scene.render.resolution_x=1600
scene.render.resolution_y=1000
scene.render.resolution_percentage=100
for screen in bpy.data.screens:
    for area in screen.areas:
        if area.type!='VIEW_3D':
            continue
        space=area.spaces.active
        space.region_3d.view_distance=11
        space.region_3d.view_rotation=scene.camera.rotation_euler.to_quaternion()
        space.region_3d.view_perspective='ORTHO'
        space.overlay.show_overlays=False
        space.shading.type='SOLID'
        space.shading.light='MATCAP'
        space.shading.studio_light='metal_shiny.exr'
        space.shading.color_type='MATERIAL'
bpy.ops.object.select_all(action='DESELECT')
bpy.context.view_layer.objects.active=core
core.select_set(True)
bpy.context.view_layer.update()
out=folder/'水滴四形态.blend'
bpy.ops.wm.save_as_mainfile(filepath=str(out),compress=True)
bpy.ops.wm.open_mainfile(filepath=str(out),load_ui=False,use_scripts=False)
scene=bpy.context.scene
assert len(scene.objects['镜滴 · 核心'].data.shape_keys.key_blocks)==4
assert len([o for o in scene.objects if o.type=='MESH'])==18
for name,expected in zip(names,[3.5,4.795,2.8,1.64]):
    root=scene.objects[name]
    pts=[(o.matrix_world@p.co).x for o in root.children for p in o.data.vertices]
    core=scene.objects[name+' · 核心']
    x=[(core.matrix_world@v.co).x for v in core.data.vertices]
    assert abs(max(x)-min(x)-expected)<1e-5
    print(f'{name}  实体 {len(root.children)} 件，核心长 {max(x)-min(x):.3f} m，总长 {max(pts)-min(pts):.3f} m')
print('已回读 4 组、18 个闭合实体，镜滴带 3 个附加形态键。')
