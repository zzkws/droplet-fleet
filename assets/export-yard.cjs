// 在本地临时目录用 Chrome 运行舰厂，提取和游戏相同的几何、矩阵、颜色与装甲纹理。
const fs = require('fs'),
  path = require('path'),
  { chromium } = require('playwright')
const base = __dirname,
  src = path.resolve(base, '../src')
const main = fs.readFileSync(path.join(src, 'main.js'), 'utf8')
const inputs = main.slice(main.indexOf('let nations'), main.indexOf('/*SHIPYARD*/'))
const code = `
import * as T from 'three/webgpu'
import {detailData} from './refit.js'
const V=(...v)=>new T.Vector3(...v),s=new T.Scene()
let seed=5723; function rng(){seed=seed*16807%2147483647;return seed/2147483647}
${inputs}
${fs.readFileSync(path.join(src, 'yard.txt'), 'utf8')}
function read(b){
 const {position,uv}=b.geo.attributes
 let index=b.geo.index?.array||Array.from({length:position.count},(_,i)=>i)
 return {position:Array.from(position.array),uv:uv?Array.from(uv.array):null,index:Array.from(index),lit:b.lit,map:b.mesh.material.map?.image?.toDataURL('image/png')}
}
let result={meshes:batches.map(read),craft:[],primitives:{}}
for(let n=0;n<5;n++)for(let k=0;k<6;k++){
 const h=ships.find(h=>h.n===n&&h.k===k)
 let details=detailData(h)
 Object.assign(result.primitives,details.primitives)
 result.craft.push({detail:details.parts,nation:nations[n],type:types[k],name:names[n][k],size:h.L,parts:h.parts.filter(o=>o.b!==halo).map(o=>{
 const m=o.m.clone();m.setPosition(V().setFromMatrixPosition(m).sub(h.pos))
 return {batch:batches.indexOf(o.b),matrix:m.elements,color:o.col}
 })})
}
window.library=result
`
;(async () => {
  const js = require('esbuild').buildSync({
    stdin: { contents: code, resolveDir: src },
    bundle: true,
    write: false,
    nodePaths: [process.env.NODE_PATH || path.join(base, '../node_modules')],
  }).outputFiles[0].text
  const browser = await chromium.launch({ channel: 'chrome' })
  try {
    const p = await browser.newPage()
    p.on('pageerror', console.error)
    await p.addScriptTag({ content: js })
    const data = await p.evaluate(() => window.library)
    console.log(
      data.craft.length,
      data.craft.reduce((n, h) => n + h.parts.length, 0),
      data.craft.reduce((n, h) => n + h.detail.length, 0),
    )
    fs.writeFileSync(path.join(base, 'fleet.json'), JSON.stringify(data))
  } finally {
    await browser.close()
  }
})()
