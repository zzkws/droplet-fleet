"""从浏览器导出的实战几何生成 30 个可编辑舰型。请在独立的 Blender 或 bpy 进程运行。"""
from pathlib import Path
import bpy
from mathutils import Matrix
import json, base64, tempfile
root=Path(__file__).resolve().parent
data=json.loads((root/'fleet.json').read_text())
bpy.ops.wm.read_factory_settings(use_empty=True)
scene=bpy.context.scene
scene.unit_settings.system='METRIC'
groups={};materials={};models={};images={}
def grouped(name,parent):
    group=bpy.data.collections.new(name)
    parent.children.link(group)
    return group
def material(i,c):
    d=data['meshes'][i]
    key=(i,c)
    if key in materials:return materials[key]
    mat=bpy.data.materials.new(('识别灯' if d['lit'] else '舰体')+f'-{c:06x}')
    mat.use_nodes=True
    def linear(v):
        v=v/255
        return v/12.92 if v<=.04045 else ((v+.055)/1.055)**2.4
    color=tuple(linear((c>>j)&255) for j in (16,8,0))+(1.,)
    mat.diffuse_color=color
    bs=mat.node_tree.nodes.get('Principled BSDF')
    bs.inputs['Base Color'].default_value=color
    bs.inputs['Metallic'].default_value=.23
    bs.inputs['Roughness'].default_value=.53
    if d['lit']:
        bs.inputs['Emission Color'].default_value=color
        bs.inputs['Emission Strength'].default_value=1.5
    elif d.get('map'):
        if i not in images:
            with tempfile.TemporaryDirectory() as folder:
                image_file=Path(folder)/f'装甲-{i}.png'
                image_file.write_bytes(base64.b64decode(d['map'].split(',')[1]))
                im=bpy.data.images.load(str(image_file));im.pack();im.filepath='//'+image_file.name
                images[i]=im
        tex=mat.node_tree.nodes.new('ShaderNodeTexImage');tex.image=images[i];tex.location=(-680,60)
        mix=mat.node_tree.nodes.new('ShaderNodeMixRGB');mix.blend_type='MULTIPLY';mix.inputs[0].default_value=1
        mix.inputs[1].default_value=color;mix.location=(-360,60)
        mat.node_tree.links.new(tex.outputs[0],mix.inputs[2]);mat.node_tree.links.new(mix.outputs[0],bs.inputs[0])
    materials[key]=mat
    return mat
def chunks(a,n):
    return [a[j:j+n] for j in range(0,len(a),n)]
def mesh(i,c):
    key=(i,c)
    if key in models:return models[key]
    g=data['meshes'][i]
    me=bpy.data.meshes.new(f'模块-{i}-{c:06x}')
    me.from_pydata(chunks(g['position'],3),[],chunks(g['index'],3));me.update()
    if g.get('uv'):
        coords=chunks(g['uv'],2);uv=me.uv_layers.new()
        for loop in me.loops:uv.data[loop.index].uv=coords[loop.vertex_index]
    me.materials.append(material(i,c));models[key]=me
    return me
rotate=Matrix.Rotation(1.5707963267948966,4,'X')
for j,h in enumerate(data['craft']):
    name=h['nation']
    if name not in groups:groups[name]=grouped(name,scene.collection)
    title=h['name']+'级 · '+h['type']
    group=grouped(title,groups[name])
    pivot=bpy.data.objects.new(title,None);group.objects.link(pivot)
    pivot.empty_display_size=2
    pivot.location=((j%6-2.5)*275,(2-j//6)*255,0)
    pivot['标称舰长（米）']=h['size']
    for k,o in enumerate(h['parts']):
        ob=bpy.data.objects.new(h['name']+f'-{k:03}',mesh(o['batch'],o['color']))
        group.objects.link(ob);ob.parent=pivot
        ob.matrix_basis=rotate @ Matrix(chunks(o['matrix'],4)).transposed()
# HD 部件按用途与发光属性分组，每个零件保持独立网格岛，可在编辑模式按 L 选取。
import numpy as np
from collections import defaultdict
primitives={int(k):(np.asarray(p,dtype='f').reshape(-1,3),np.asarray(ix,dtype='i').reshape(-1,3)) for k,(p,ix) in data['primitives'].items()}
detail_count=0
for h in data['craft']:
    parts=defaultdict(list)
    for tag,kind,color,lit,*values in h['detail']:
        parts[tag,lit].append((kind,color,values))
    pivot=bpy.data.objects[h['name']+'级 · '+h['type']]
    for (tag,lit),subparts in parts.items():
        group=pivot.users_collection[0]
        verts=[];faces=[];indices=[];palette={};nv=0
        for kind,col,values in subparts:
            P,I=primitives[kind]
            M=np.asarray(values,dtype='f').reshape(4,4)
            w=(P @ M[:3,:3]+M[3,:3])*h['size']
            verts.append(w[:,[0,2,1]]*[1,-1,1])
            faces.append(I+nv)
            nv+=len(P)
            indices.extend([palette.setdefault(col,len(palette))]*len(I))
        meshname=h['name']+'·'+tag+('灯' if lit else '结构')
        me=bpy.data.meshes.new(meshname)
        coords=np.concatenate(verts).astype('f').ravel()
        loops=np.concatenate(faces).astype('i').ravel()
        me.vertices.add(nv);me.vertices.foreach_set('co',coords)
        me.loops.add(len(loops));me.loops.foreach_set('vertex_index',loops)
        me.polygons.add(len(indices));me.polygons.foreach_set('loop_start',np.arange(0,len(loops),3,dtype='i'))
        for color in palette:
            # 金属管与冷却栅沿用基础色，保留实体材质。
            key=(100+lit,color)
            if key not in materials:
                mat=bpy.data.materials.new('细节-'+f'{color:06x}'+('灯' if lit else ''))
                mat.use_nodes=True
                value=tuple((((color>>i)&255)/255)**2.2 for i in (16,8,0))+(1.,)
                mat.diffuse_color=value;bs=mat.node_tree.nodes.get('Principled BSDF')
                bs.inputs['Base Color'].default_value=value
                bs.inputs['Metallic'].default_value=.47
                if lit:
                    bs.inputs['Emission Color'].default_value=value
                    bs.inputs['Emission Strength'].default_value=1.5
                materials[key]=mat
            me.materials.append(materials[key])
        me.polygons.foreach_set('material_index',np.asarray(indices,dtype='i'));me.update()
        ob=bpy.data.objects.new(meshname,me);group.objects.link(ob);ob.parent=pivot;ob['组件数']=len(subparts)
        detail_count+=1
print('Fine groups',detail_count, 'Triangles',sum(len(m.polygons) for m in bpy.data.meshes))

for scr in bpy.data.screens:
    for area in scr.areas:
        if area.type=='VIEW_3D':
            v=area.spaces.active;v.clip_end=10000;v.region_3d.view_distance=1830
            v.shading.color_type='MATERIAL';v.overlay.show_floor=False
bpy.context.view_layer.update()
assert len(groups)==5 and len(scene.objects)==30+detail_count+sum(len(s['parts']) for s in data['craft'])
bpy.ops.wm.save_as_mainfile(filepath=str(root/'五国舰库.blend'),compress=True)
print('Ships:',len(data['craft']),'Objects:',len(scene.objects))
