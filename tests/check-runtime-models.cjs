// 在工程目录运行 node tests/check-runtime-models.cjs。仅读取所选工程与单文件入口。
const {chromium}=require('playwright'), fs=require('node:fs'), path=require('node:path')
const {pathToFileURL}=require('node:url')
const assert=require('node:assert/strict')
const root=path.resolve(process.argv[2]||'.')
const js=fs.readFileSync(path.join(root,'src/main.js'),'utf8')
const input=js.slice(js.indexOf('let nations'),js.indexOf('/*SHIPYARD*/'))
const code=`
import * as T from 'three/webgpu'
import { createSorties } from './sorties.js'
import { makeInterceptor } from './airframes.js'
import { detailData } from './refit.js'
import drop from '../assets/drop.json'
const V=(...v)=>new T.Vector3(...v),s=new T.Scene()
let seed=5723;function rng(){seed=seed*16807%2147483647;return seed/2147483647}
${input}
${fs.readFileSync(path.join(root,'src/yard.txt'),'utf8')}
const air=createSorties(ships),jet=makeInterceptor(),planes={}
for(const j of air.jets){const b=j.base.name; (planes[b]??=[]).push(j.length)}
const hulls=nations.map((n,i)=>types.map((_,j)=>ships.filter(h=>h.n===i&&h.k===j).length))
const high=nations.map((n,i)=>types.map((_,j)=>detailData(ships.find(h=>h.n===i&&h.k===j)).parts.length))
const sizes=jet.children.map(o=>o.geometry.index.count/3)
const m=new T.BufferGeometry().setAttribute('position',new T.Float32BufferAttribute(drop.position,3)).setIndex(drop.index)
m.computeVertexNormals();m.rotateY(-Math.PI/2)
let widest=-1,z
for(let i=0;i<m.attributes.position.count;i++){
 const p=V().fromBufferAttribute(m.attributes.position,i), r=Math.hypot(p.x,p.y)
 if(r>widest){widest=r;z=p.z}
}
window.check={planes,hulls,high,sizes,z}
`
async function main(){
  const assets=[]
  for(const file of fs.readdirSync(path.join(root,'src'))){
    const src=fs.readFileSync(path.join(root,'src',file),'utf8')
    for(const m of src.matchAll(/['"]\.\.\/(assets\/[^'"]+)['"]/g)){
      const file=path.join(root,m[1]);assert(fs.statSync(file).size>0);assets.push(m[1])
    }
  }
  const browser=await chromium.launch({channel:'chrome',headless:true})
  try{
    const p=await browser.newPage({offline:true,viewport:{width:1280,height:800}}),issues=[]
    p.on('pageerror',e=>issues.push(e.message))
    p.on('request',r=>{if(/^https?:/.test(r.url()))issues.push(r.url())})
    const script=require('esbuild').buildSync({stdin:{contents:code,resolveDir:path.join(root,'src')},bundle:true,write:false,nodePaths:[process.env.NODE_PATH||path.join(root,'node_modules')]}).outputFiles[0].text
    await p.addScriptTag({content:script})
    assert.deepEqual(issues,[])
    const q=await p.evaluate(()=>window.check)
    const jets=Object.values(q.planes).flat()
    assert.equal(jets.filter(x=>x===17.4).length,4)
    assert.equal(jets.filter(x=>x===15.4).length,16)
    assert(q.hulls.every(a=>a.length===6&&a.every(n=>n>0)&&a.reduce((n,x)=>n+x,0)===60))
    assert.equal(q.sizes.reduce((n,x)=>n+x,0),3874)
    assert(Math.abs(q.z+.91)<1e-5)
    const archive=JSON.parse(fs.readFileSync(path.join(root,'assets/fleet.json'),'utf8'))
    assert.deepEqual(q.high.flat(),archive.craft.map(h=>h.detail.length))
    console.log('本地静态资源引用通过',assets.length,'项。镜滴最大截面的游戏局部 Z =',q.z.toFixed(2),'m。')
    console.log('5 国各 60 艘、每国 6 型舰，近景部件数逐型吻合。美国旗舰 4 架 × 17.4 米，4 艘航母共 16 架 × 15.4 米。')
    await p.goto(pathToFileURL(path.join(root,'开始游戏.html')).href+'?probe&gl2')
    await p.locator('#yard').click({timeout:60000})
    await p.locator('#n1').click()
    await p.locator('#k6').click()
    assert.match(await p.locator('#panel').innerText(),/VX-31/)
    await p.locator('#launchNow').click()
    await p.waitForFunction(()=>document.body.dataset.live)
    const live=await p.evaluate(()=>JSON.parse(document.body.dataset.live))
    assert.equal(live.jets.length,20)
    assert.equal(live.remaining.reduce((n,x)=>n+x,0),300)
    assert.deepEqual(issues,[])
    console.log('离线 Chrome',live.backend,'从美国舰载机图鉴进入航母迎击。实战截击机',live.jets.length,'架，舰艇',live.remaining.join(' + '),'艘，无外部请求或页面异常。')
  } finally {await browser.close()}
}
main().catch(e=>{console.error(e);process.exitCode=1})
