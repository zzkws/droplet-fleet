// 导出和游戏图鉴同源的旗舰舰载机，三角面、顶点色和舱盖法向保持一致。
// 在工程根目录安装构建依赖与 playwright，运行 node assets/export-vx31.cjs。
const path = require('path')
const fs = require('fs')
const {chromium} = require('playwright')
const src = process.env.VX31_SRC || path.resolve(__dirname, '../src')
const content = `
import {makeInterceptor} from './airframes.js'
import {GLTFExporter} from 'three/addons/exporters/GLTFExporter.js'
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js'
window.readVX = async () => {
  const jet = makeInterceptor()
  jet.scale.setScalar(17.4)
  jet.userData = { '国家': '美国', '所属': '远星级旗舰', '同系型号长度': '群岛级航母 15.4 米' }
  jet.updateMatrixWorld(true)
  const glb = await new GLTFExporter().parseAsync(jet, {binary:true})
  const copy = await new GLTFLoader().parseAsync(glb,'')
  const meshes=[]
  copy.scene.traverse(m=>{
    if(m.isMesh){
      meshes.push(m)
      if(!m.geometry.attributes.color || !m.material.vertexColors) throw Error('顶点色丢失')
    }
  })
  if(meshes.length!==jet.children.length) throw Error('网格数量异常')
  const bytes = new Uint8Array(glb)
  let binary=''
  for(let i=0; i<bytes.length; i+=16384) binary+=String.fromCharCode(...bytes.subarray(i,i+16384))
  return btoa(binary)
}
`
;(async()=>{
  const code = require('esbuild').buildSync({
    stdin:{contents:content,resolveDir:src},bundle:true,write:false,minify:true,
    nodePaths:[process.env.NODE_PATH||path.resolve(__dirname,'../node_modules')]
  }).outputFiles[0].text
  const browser=await chromium.launch({channel:'chrome',headless:true})
  try{
    const page=await browser.newPage()
    await page.addScriptTag({content:code})
    const data=await page.evaluate(()=>window.readVX())
    const file=path.join(__dirname,'VX-31.glb')
    fs.writeFileSync(file,Buffer.from(data,'base64'))
    console.log('已导出并回读',file)
  } finally {
    await browser.close()
  }
})()
