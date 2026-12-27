"""在独立的 Blender 4.3 或 bpy 进程中运行，将同目录游戏模型转换成可编辑工程。"""
from pathlib import Path
import bpy
from mathutils import Vector
import math

folder = Path(__file__).resolve().parent
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.unit_settings.system = 'METRIC'
scene.name = 'VX-31 隼影'
bpy.ops.import_scene.gltf(filepath=str(folder / 'VX-31.glb'))
meshes = [obj for obj in scene.objects if obj.type == 'MESH']
assert len(meshes) == 3
for obj in meshes:
    assert len(obj.data.color_attributes) > 0
    obj.data.name = obj.name
    obj.data.color_attributes.active_color_index = 0
    obj.data.update()
pivot = next(obj for obj in scene.objects if obj.type == 'EMPTY')
pivot.name = 'VX-31 隼影'
pivot.empty_display_size = 0.075
pivot['机长（米）'] = 17.4
pivot['操作'] = '在父级 XYZ 统一缩放为 15.4 可切到群岛级航母版本。按 Tab 进入编辑模式，按 L 选择相连面片。'

# 模型与照明分组，材质预览和渲染可直接读取图鉴用的色彩属性。
models = bpy.data.collections.new('01 机体')
scene.collection.children.link(models)
for obj in [pivot, *meshes]:
    for old in list(obj.users_collection):
        old.objects.unlink(obj)
    models.objects.link(obj)
rig = bpy.data.collections.new('02 摄影棚')
scene.collection.children.link(rig)
def point_to(obj, p):
    obj.rotation_euler = (Vector(p) - obj.location).to_track_quat('-Z','Y').to_euler()
def area(name, pos, color, energy, size):
    data=bpy.data.lights.new(name,'AREA')
    data.shape='DISK'
    data.energy=energy
    data.color=color
    data.size=size
    obj=bpy.data.objects.new(name,data)
    rig.objects.link(obj)
    obj.location=pos
    point_to(obj,(0,0,0))
    obj.hide_set(True)
area('暖色主光',(7,-15,19), (1,.9,.8),4900,10)
area('高位蓝色辅光',(-4,9,12),(.54,.75,1),3200,8)
area('尾部轮廓光',(-14,-3,5),(.9,.94,1),2200,6)
data = bpy.data.cameras.new('三分之四机身')
cam = bpy.data.objects.new('图鉴相机',data)
rig.objects.link(cam)
cam.location=(19,-28,17)
data.lens=61
point_to(cam,(0,0,.35))
cam.hide_set(True)
scene.camera=cam
world=bpy.data.worlds.new('深空蓝')
world.use_nodes=True
world.node_tree.nodes.get('Background').inputs[0].default_value=(.013,.023,.048,1)
scene.world=world
scene.render.engine='CYCLES'
scene.cycles.samples=16
scene.render.resolution_x=1600
scene.render.resolution_y=1000
scene.render.resolution_percentage=100
for screen in bpy.data.screens:
    for area in screen.areas:
        if area.type=='VIEW_3D':
            space=area.spaces.active
            space.region_3d.view_distance=25
            space.region_3d.view_rotation=cam.rotation_euler.to_quaternion()
            space.overlay.show_floor=False
            space.overlay.show_axis_x=False
            space.overlay.show_axis_y=False
            space.shading.type='SOLID'
            space.shading.color_type='VERTEX'
            space.shading.show_cavity=True
bpy.ops.object.select_all(action='DESELECT')
bpy.context.view_layer.objects.active=pivot
bpy.context.view_layer.update()
points=[obj.matrix_world @ vertex.co for obj in meshes for vertex in obj.data.vertices]
length=max(p.x for p in points)-min(p.x for p in points)
assert abs(length-17.4)<1e-4, length
print('校验机长、网格数、三角面',length,len(meshes),sum(len(obj.data.polygons) for obj in meshes))
bpy.ops.wm.save_as_mainfile(filepath=str(folder / 'VX-31.blend'), compress=True)
