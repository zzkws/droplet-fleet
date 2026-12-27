"""用新的 Python 3.11 进程执行 python tests/check-models.py assets。仅读取模型，不会保存场景。"""
from pathlib import Path
from collections import Counter, defaultdict
import sys, json, base64, struct
import bpy, numpy as np
A = Path(sys.argv[1] if len(sys.argv) > 1 else 'assets').resolve()
def open_scene(name):
    bpy.ops.wm.open_mainfile(filepath=str(A/name), load_ui=False, use_scripts=False)
    s=bpy.context.scene
    assert s.unit_settings.system=='METRIC' and s.unit_settings.scale_length==1
    assert not bpy.data.libraries and all(i.packed_file or i.source!='FILE' or not i.filepath for i in bpy.data.images)
    bpy.context.view_layer.update()
    return s
def coords(me):
    p=np.empty(3*len(me.vertices),dtype='f')
    me.vertices.foreach_get('co',p)
    assert np.isfinite(p).all()
    return p.reshape(-1,3)
def xform(v,M):
    return v@M[:3,:3].T+M[:3,3]
def gltf(name):
    buf=(A/name).read_bytes()
    magic,version,size,ln,kind=struct.unpack_from('<4sIII4s',buf)
    assert magic==b'glTF' and version==2 and size==len(buf) and kind==b'JSON'
    data=json.loads(buf[20:20+ln])
    assert all('uri' not in b for b in data['buffers']+data.get('images',[]))
    def read(i):
        ac=data['accessors'][i]
        view=data['bufferViews'][ac['bufferView']]
        offset=28+ln+view.get('byteOffset',0)+ac.get('byteOffset',0)
        n={'VEC3':3,'SCALAR':1}[ac['type']]
        return np.frombuffer(buf,{5126:'<f4',5123:'<u2'}[ac['componentType']],count=n*ac['count'],offset=offset).reshape(-1,n)
    return data,read
def xyz(v):
    return v[:,[0,2,1]]*[1,-1,1]
def length(v):
    return np.ptp(v,axis=0)
def close(a,b,tol=1e-5):
    err=np.max(np.abs(a-b))
    assert err<tol,(err,tol)
    return err
def drop():
    scene=open_scene('水滴.blend')
    assert len(scene.objects)==1
    m=scene.objects[0].data
    p=coords(m)
    close(length(p),[3.5,1.6,1.6])
    assert abs(p[np.argmax(np.linalg.norm(p[:,1:],axis=1)),0]+.91)<1e-5
    assert all(f.use_smooth for f in m.polygons)
    assert all(f.center.dot(f.normal)>0 for f in m.polygons)
    node=m.materials[0].node_tree.nodes.get('Principled BSDF')
    assert node.inputs['Metallic'].default_value==1 and abs(node.inputs['Roughness'].default_value-.038)<1e-6
    data=json.loads((A/'drop.json').read_text())
    close(p,np.asarray(data['position']).reshape(-1,3),1e-7)
    m.calc_loop_triangles()
    assert [i for f in m.loop_triangles for i in f.vertices]==data['index']
    d,read=gltf('drop.glb')
    mr=d['materials'][0]['pbrMetallicRoughness']
    assert mr.get('metallicFactor',1)==1 and abs(mr['roughnessFactor']-.038)<1e-6
    prim=d['meshes'][0]['primitives'][0]
    out=xyz(read(prim['attributes']['POSITION']))
    close(np.sort(p,axis=0),np.sort(out,axis=0))
    assert len(read(prim['indices']))==len(data['index'])
    print(f'镜滴  3.50 × 1.60 × 1.60 m，最宽截面 X = −0.91 m，圆头朝 −X。{len(p):,} 顶点、{len(m.loop_triangles):,} 三角面，金属度 1、粗糙度 0.038。')
def fighter():
    s=open_scene('VX-31.blend')
    d,read=gltf('VX-31.glb')
    assert len([o for o in s.objects if o.type=='MESH'])==len(d['meshes'])==3
    scale=d['nodes'][0]['matrix'][0]
    assert scale==17.4
    data=[]; triangles=0
    for n in d['nodes'][1:]:
        o=s.objects[n['name']]
        assert o.parent.name=='VX-31 隼影' and o.data.color_attributes and o.data.materials
        prim=d['meshes'][n['mesh']]['primitives'][0]
        P=xyz(read(prim['attributes']['POSITION']))*scale
        W=xform(coords(o.data),np.asarray(o.matrix_world))
        close(np.sort(P,axis=0),np.sort(W,axis=0))
        assert len(o.data.polygons)*3==len(read(prim['indices']))
        assert len(read(prim['attributes']['COLOR_0']))==len(o.data.vertices)
        data.append(W); triangles+=len(o.data.polygons)
    size=length(np.vstack(data))
    close(size,[17.4,13.6764,4.176])
    assert triangles==3874
    print(f'VX-31  {size[0]:.2f} × {size[1]:.2f} × {size[2]:.2f} m，机身、灯与热端、座舱三组，均带顶点色，{triangles:,} 三角面。')
def forms():
    import bmesh
    scene=open_scene('水滴四形态.blend')
    data,_=gltf('drop-forms.glb')
    assert len([n for n in data['nodes'] if 'mesh' in n])==18
    assert len([o for o in scene.objects if o.type=='MESH'])==18
    for me in bpy.data.meshes:
        bm=bmesh.new()
        bm.from_mesh(me)
        assert all(e.is_manifold for e in bm.edges)
        assert all(f.calc_area()>1e-12 for f in bm.faces)
        assert bm.calc_volume(signed=True)>0
        bm.free()
    keys=scene.objects['镜滴 · 核心'].data.shape_keys.key_blocks
    assert len(keys)==4
    for name,size,count in zip(['镜滴','星矛','分流','潮汐'],[3.5,4.795,2.8,1.64],[1,7,3,7]):
        root=scene.objects[name]
        assert len(root.children)==count
        core=scene.objects[name+' · 核心']
        a=coords(core.data)
        b=np.empty_like(a)
        keys[name].data.foreach_get('co',b.ravel())
        close(a,b)
        p=xform(a,np.asarray(core.matrix_world))
        assert abs(length(p)[0]-size)<1e-5
    print('水滴四形态  18 个闭合实体。镜滴、星矛、分流、潮汐的核心长分别为 3.5、4.795、2.8、1.64 米，三个附加形态键与独立核心顶点逐一吻合。')
def fleet():
    scene=open_scene('五国舰库.blend')
    data=json.loads((A/'fleet.json').read_text())
    base=data['meshes']
    craft=data['craft']
    models={int(k):np.asarray(v[0],dtype='f').reshape(-1,3) for k,v in data['primitives'].items()}
    assert len(scene.collection.children)==5 and len(craft)==30
    assert all(len(g.children)==6 for g in scene.collection.children)
    assert len({(h['nation'],h['type']) for h in craft})==30
    counts=Counter(); total=groups=0; maximum=0; records=[]
    for i in [0,1,2,6]:
        image=bpy.data.images[f'装甲-{i}.png']
        assert image.packed_file.data==base64.b64decode(base[i]['map'].split(',')[1])
    R=np.asarray([[1,0,0,0],[0,0,-1,0],[0,1,0,0],[0,0,0,1]])
    for h in craft:
        title=h['name']+'级 · '+h['type']
        col=scene.collection.children[h['nation']].children[title]
        pivot=col.objects[title]
        assert pivot.type=='EMPTY' and pivot['标称舰长（米）']==h['size']
        assert all(obj.parent==pivot for obj in col.objects if obj!=pivot)
        pts=[]
        for j,part in enumerate(h['parts']):
            o=col.objects[h['name']+f'-{j:03}']
            mesh=base[part['batch']]
            original=np.asarray(mesh['position']).reshape(-1,3)
            M=np.asarray(part['matrix']).reshape(4,4).T
            world=xform(coords(o.data),np.asarray(o.matrix_local))
            maximum=max(maximum,close(world,xform(original,R@M),2e-4))
            assert len(o.data.polygons)*3==len(mesh['index']) and o.data.materials
            pts.append(world)
        total+=len(h['parts'])
        parts=defaultdict(list)
        for tag,kind,colr,lit,*m in h['detail']:
            mat=np.asarray(m,dtype='f').reshape(4,4).T
            parts[tag,lit].append(xyz(xform(models[kind],mat)*h['size']))
            counts[tag]+=1
        for (tag,lit),pieces in parts.items():
            o=col.objects[h['name']+'·'+tag+('灯' if lit else '结构')]
            assert o['组件数']==len(pieces) and o.data.materials
            W=xform(coords(o.data),np.asarray(o.matrix_local))
            maximum=max(maximum,close(W,np.vstack(pieces),2e-4))
            pts.append(W)
        groups+=len(parts)
        assert len(col.objects)==len(h['parts'])+len(parts)+1
        dims=length(np.vstack(pts))
        assert dims.argmax()==0
        records.append((dims[0],title,h['size'],dims))
    assert len(scene.objects)==len(craft)+groups+total==6239 and sum(counts.values())==51751
    print(f'五国舰库  5 国各 6 型，{total:,} 基础件 + {sum(counts.values()):,} 细节件，细节归为 {groups} 组，加 30 个父级共 {len(scene.objects):,} 个对象。4 张装甲图已打包。')
    print('细节分项  '+'、'.join(f'{k} {v:,}' for k,v in counts.items()))
    mx=max(records,key=lambda r:r[0])
    print(f'全长最大  {mx[1]}，标称 {mx[2]} m，计入外伸部件的轴向包围盒为 {mx[3][0]:.3f} × {mx[3][1]:.3f} × {mx[3][2]:.3f} m。')
    print(f'逐件校验  Blender 舰体局部坐标与舰厂导出数据的最大分量误差 {maximum*1000:.4f} mm。')
    if '--all' in sys.argv:
        for _,name,size,dims in records:
            print(name,'标称',size,'m，长宽高',*(f'{v:.3f}' for v in dims),'m')
if __name__=='__main__':
    print('Blender',bpy.app.version_string,'NumPy',np.__version__)
    drop(); fighter(); fleet()
    if (A/'水滴四形态.blend').exists() or (A/'drop-forms.glb').exists(): forms()
    print('可编辑工程回读通过。')
