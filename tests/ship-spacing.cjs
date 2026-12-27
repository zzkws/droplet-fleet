// 在工程根目录运行 node tests/ship-spacing.cjs。
// 默认物理频率 60 Hz，每 0.1 秒检测一次。--120hz 将物理频率提升到 120 Hz。
// --all-steps 逐物理步检测。--visual 改用造舰厂非发光模型零件的外接盒。
// 只在内存中装配本地工程，不启动渲染器，不改存档，不接入游戏循环。
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const { buildSync } = require('esbuild')
const args = process.argv.slice(2)
const root = args.find(x => x.startsWith('--project='))?.slice(10) || path.resolve(__dirname, '..')
const src = path.resolve(root, 'src')
const visual = args.includes('--visual')
const hz = args.includes('--120hz') ? 120 : 60
const dt = 1 / hz, stride = args.includes('--all-steps') ? 1 : hz / 10

// 使用游戏的造舰、巡逻、战术与扫掠代码。离线测试仅省略 Canvas 的像素绘制。
const code = buildSync({
  stdin: {
    resolveDir: src,
    contents: `
      import * as T from 'three/webgpu'
      import { OBB } from 'three/addons/math/OBB.js'
      import { patrol } from './patrol.js'
      import { createTactics } from './tactics.js'
      export { T, OBB, patrol, createTactics }
      export function buildFleet(document) {
        const V=(...p)=>new T.Vector3(...p), s=new T.Scene(), ships=[]
        const nations=['中国','美国','俄罗斯','英国','法国']
        const types=['旗舰','航母','巡洋舰','驱逐舰','护卫舰','补给舰']
        const colors=[0xff5341,0x40baff,0xffaf32,0xbd8aff,0x4bffd6]
        ${fs.readFileSync(path.join(src,'yard.txt'),'utf8')}
        return {s, ships, colors, batches}
      }
    `,
  },
  format: 'iife', globalName: 'fleetTest', platform: 'node',
  nodePaths: [path.resolve(path.dirname(require.resolve('three')), '../..')],
  bundle: true, write: false,
}).outputFiles[0].text
const {T,OBB,patrol,createTactics,buildFleet} = new Function(code + '\nreturn fleetTest')()
const {s,ships,colors,batches} = buildFleet({
  createElement: () => ({
    getContext: () => ({ fillRect(){}, createRadialGradient:()=>({addColorStop(){}}) }),
  }),
})
assert.equal(ships.length,300)
const orbit = patrol(s, ships, batches, colors, ()=>{})
const tactics = createTactics(ships)
const V = (...p) => new T.Vector3(...p)
const matrix = new T.Matrix4()
const carriers = ships.filter(h=>h.deckFixed)
assert.equal(carriers.length,5)

// yard 的包围盒位于开局坐标系。先减去 home，随后每一步都按当前姿态旋转中心和轴线。
function part(box,h,rotation) {
  const half = box.getSize(V()).multiplyScalar(.5)
  return {
    local: box.getCenter(V()).sub(h.home),
    obb: new OBB(V(),half,rotation),
    radius: half.length(),
  }
}
const fleet = ships.map(h=>{
  const boxes = visual ? h.parts.filter(o=>!o.b.lit).map(o=>{
    if(!o.b.geo.boundingBox)o.b.geo.computeBoundingBox()
    return o.b.geo.boundingBox.clone().applyMatrix4(o.m)
  }) : h.bounds
  assert.ok(boxes.length,h.name)
  const rotation = new T.Matrix3()
  const hull = boxes.reduce((acc,box)=>acc.union(box),new T.Box3())
  return {h,rotation,hull:part(hull,h,rotation),parts:boxes.map(b=>part(b,h,rotation))}
})
function pose(a){
  const {h,rotation,hull}=a
  rotation.setFromMatrix4(matrix.makeRotationFromQuaternion(h.quat))
  const p=hull.obb.center.copy(hull.local).applyMatrix3(rotation).add(h.pos)
  const e=rotation.elements,d=hull.obb.halfSize
  const rz=Math.abs(e[2])*d.x+Math.abs(e[5])*d.y+Math.abs(e[8])*d.z
  a.lo=p.z-rz
  a.hi=p.z+rz
  a.ready=false
}
function positionParts(a){
  if(a.ready) return
  for(const b of a.parts)b.obb.center.copy(b.local).applyMatrix3(a.rotation).add(a.h.pos)
  a.ready=true
}
function intersects(a,b){
  return a.obb.center.distanceToSquared(b.obb.center)<=(a.radius+b.radius)**2 &&
    a.obb.intersectsOBB(b.obb)
}
// 以 Z 轴排序剔除无关舰对。整舰外盒相交仅触发分件检测，不记作穿插。
function inspect(result,t){
  const active=fleet.filter(a=>a.h.alive)
  for(const a of active)pose(a)
  active.sort((a,b)=>a.lo-b.lo)
  for(let i=0;i<active.length;i++) {
    const a=active[i]
    for(let j=i+1;j<active.length;j++){
      const b=active[j]
      if(b.lo>a.hi)break
      if(!intersects(a.hull,b.hull))continue
      result.candidates++
      positionParts(a)
      positionParts(b)
      if(a.parts.some(x=>b.parts.some(y=>intersects(x,y)))){
        result.contacts++
        result.first ||= [t.toFixed(3)+' 秒',a.h.name,b.h.name].join('  ')
      }
    }
  }
  result.samples++
}
function replay(name){
  for(const h of ships)h.alive=true
  orbit.finish()
  tactics.reset()
  const p=name==='巡逻'?V(0,9000,0):V()
  const dir=V(0,0,-1),goal=V(),velocity=V()
  const lead=ships.find(h=>h.n===4 && h.i===0)
  const hits=new Set(),opening=[]
  let burst=0, ready=0
  const result={name,samples:0,candidates:0,contacts:0}
  inspect(result,0)
  for(let step=1;step<=240*hz;step++){
    const t=step*dt
    let d=0
    if(name==='贴近侧翼'||name==='击毁旗舰'){
      if(name==='击毁旗舰'&&lead.alive){
        if(!burst){
          dir.copy(orbit.predict(lead,t-dt,p)).sub(p).normalize()
          burst=lead.pos.distanceTo(p)+lead.L*.52+12
        }
        d=Math.min(burst,1450*dt)
        burst-=d
      }else{
        goal.set(lead.home.x+273*Math.sin(.94*t),lead.home.y+130*Math.sin(.81*t+1.4),
          lead.home.z+991*(Math.cos(.52*t)-1))
        dir.subVectors(goal,p)
        d=Math.min(635*dt,dir.length())
        dir.normalize()
      }
    }
    if(name==='原路返回'||name==='折返清场'){
      if(t<=1.76)d=1450*dt
      else if(name==='原路返回'){
        if(t<=3.52){dir.set(0,0,1);d=1450*dt}
      }else if(t>=ready && hits.size<ships.length){
        // 模拟玩家逐次按 Q、空格。每次冲刺仅在起点计算一次提前量。
        if(!burst){
          let nearest=Infinity,target
          for(const h of ships)if(h.alive){
            const r=h.pos.distanceToSquared(p)
            if(r<nearest){target=h;nearest=r}
          }
          dir.copy(orbit.predict(target,t-dt,p)).sub(p).normalize()
          burst=target.pos.distanceTo(p)+target.L*.52+12
        }
        d=Math.min(burst,1450*dt)
        burst-=d
        if(!burst)ready=t+.34
      }
    }
    orbit.begin()
    tactics.step(dt,t,p,velocity.copy(dir).multiplyScalar(d/dt),dir)
    orbit.update(t,false,0,dt,true)
    if(d>0) for(const ev of orbit.sweep(p,dir,d).sort((a,b)=>a.entry-b.entry)){
      const h=ev.h
      assert.ok(!hits.has(h),'重复计分 '+h.name)
      hits.add(h)
      h.alive=false
      if(t<=1.76)opening.push([h.n,h.i])
    }
    p.addScaledVector(dir,d)
    for(const h of carriers)assert.ok(h.quat.w===1,'甲板发生倾斜 '+h.name)
    if(step%stride===0)inspect(result,t)
  }
  if(name==='原路返回'||name==='折返清场'){
    assert.deepEqual(opening,Array.from({length:10},(_,i)=>[0,i*6]),'开局十舰序列变化')
    assert.equal(hits.size,name==='原路返回'?10:300)
  }
  const dodges=tactics.fleets.reduce((sum,f)=>sum+f.stats.dodges,0)
  if(name==='巡逻')assert.ok(tactics.fleets.every(f=>f.stats.alarms===0))
  if(name==='警戒')assert.ok(tactics.fleets.every(f=>f.stats.alarms>0))
  if(name==='贴近侧翼'||name==='击毁旗舰')assert.ok(dodges>0)
  if(name==='击毁旗舰')assert.ok(hits.has(lead))
  console.log(name,'| 采样',result.samples,'| 整舰候选',result.candidates,
    '| 分件接触',result.contacts,'| 规避',dodges,'| 击破',hits.size)
  if(result.first)console.error('最早发生接触',result.first)
  return result.contacts
}
console.log('检测 300 艘舰，每轮 240 秒，物理频率',hz,'Hz，采样频率',hz/stride,
  'Hz，测量对象为'+(visual?'非发光实体零件':'舰体碰撞盒'))
let total=0
for(const name of ['巡逻','警戒','贴近侧翼','击毁旗舰','原路返回','折返清场'])total+=replay(name)
assert.equal(total,0,'检出舰间分件重叠，见上方最早接触记录')
console.log('通过。六条回放均未检出舰间分件接触，开局十舰、折返防重、甲板姿态和全灭检查通过。')
