// 在工程根目录运行 node assets/export-forms.cjs。以实战 t=0 生成四种水滴的静态实体。
const path = require('node:path')
const fs = require('node:fs')
const { chromium } = require('playwright')
const src = path.resolve(__dirname, '../src')
const code = `
import * as T from 'three/webgpu'
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { dropForms } from './drop-forms.js'
import { dropPowers } from './drop-powers.js'
import { forms } from './guidance.js'
import original from '../assets/drop.json'
const mirror = new T.MeshStandardMaterial({color:0xffffff,metalness:1,roughness:.038})
mirror.color.setRGB(.9, .93, 1)
mirror.name='水银'
function make(index) {
  const name=forms[index].name
  const geo=new T.BufferGeometry()
  geo.setAttribute('position',new T.Float32BufferAttribute(original.position,3))
  geo.setIndex(original.index)
  geo.computeVertexNormals()
  geo.rotateY(-Math.PI/2)
  const live = new T.Scene(), camera = new T.PerspectiveCamera()
  const drop = new T.Mesh(geo,mirror)
  live.add(drop)
  const drive = {form:index,run:false}
  const powers = dropPowers([],null,new T.Vector3(),new T.Vector3(0,0,-1),null)
  const view = dropForms(live,drop,drive,powers)
  view.reset()
  view.draw('play',0,0,false,camera,2)
  live.updateMatrixWorld(true)
  const group = new T.Group()
  group.name = name
  const trim = new T.MeshStandardMaterial({color:forms[index].color,emissive:forms[index].color,emissiveIntensity:1})
  trim.name=name+' · 边缘识别光'
  let solid=0,edge=0
  // 忽略透明光晕、拖尾与屏幕朝向的发光精灵。保留实体包边。
  live.traverseVisible(o=>{
    if(!o.isMesh || o.material.transparent) return
    const silver = o.material===mirror
    const mesh = new T.Mesh(o.geometry,silver?mirror:trim)
    mesh.name=name+' · '+(o===drop?'核心':silver?(['','螺旋翼','子滴','弧刃'][index]+(++solid)):'识别光'+(++edge))
    o.matrixWorld.decompose(mesh.position,mesh.quaternion,mesh.scale)
    group.add(mesh)
  })
  if(group.children.length!==[1,7,3,7][index]) throw Error('实体数量异常 '+name)
  group.rotation.y=Math.PI/2
  group.position.set(index%2?3.0:-3.0,index<2?1.95:-1.95,0)
  return group
}
window.serializeForms=async()=>{
  const scene=new T.Scene()
  for(let i=0;i<forms.length;i++) scene.add(make(i))
  const blob=await new GLTFExporter().parseAsync(scene,{binary:true,trs:true})
  const copy=await new GLTFLoader().parseAsync(blob,'')
  let count=0
  copy.scene.traverse(o=>{if(o.isMesh)count++})
  if(count!==18)throw Error('回读时实体数量异常')
  const bytes=new Uint8Array(blob)
  let raw=''
  for(let i=0;i<bytes.length;i+=16384)raw+=String.fromCharCode(...bytes.subarray(i,i+16384))
  return btoa(raw)
}
`
;(async()=>{
  const script=require('esbuild').buildSync({
    stdin:{contents:code,resolveDir:src},bundle:true,write:false,minify:true,
    nodePaths:[process.env.NODE_PATH||path.join(__dirname,'../node_modules')]
  }).outputFiles[0].text
  const browser=await chromium.launch({channel:'chrome',headless:true})
  try{
    const page=await browser.newPage({offline:true})
    await page.addScriptTag({content:script})
    const data=await page.evaluate(()=>window.serializeForms())
    fs.writeFileSync(path.join(__dirname,'drop-forms.glb'),Buffer.from(data,'base64'))
    console.log('水滴四形态已导出并回读，共 18 个实体。')
  }finally{
    await browser.close()
  }
})()
