// Node 20+，安装工程依赖后运行 node tests/replay.mjs。无需浏览器、显卡或联网。
// 可附加实录文件。使用 --legacy 标出旧录制器的文件，只报告其历史采样误差。
// 例：node tests/replay.mjs 新战役.wdr --legacy 旧战役.wdr
import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { basename, dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import * as T from 'three/webgpu'
import { journal, events, limits } from '../src/journal.js'
import { decode, encode, recordName } from '../src/archive.js'
import { poseReader, motion, nextOf } from '../src/pose.js'
import { patrol } from '../src/patrol.js'
import { createSorties } from '../src/sorties.js'

const V = (...xyz) => new T.Vector3(...xyz)
const Q = () => new T.Quaternion()
const at = (line, t) => motion(line, t, V())
const near = (a,b,eps=1e-6) => assert.ok(a.distanceTo(b)<eps, `位置相差 ${a.distanceTo(b)} 米`)
const checked = (label) => console.log('✓',label)

// 载入游戏自己的舰阵坐标、轨道和截击机。省去贴图绘制和网格上传。
const colors=[0xff5341,0x40baff,0xffaf32,0xbd8aff,0x4bffd6]
function battlefield(){
  const source=readFileSync(new URL('../src/yard.txt',import.meta.url),'utf8')
  const scene=new T.Scene(), hulls=[]
  const doc={createElement:()=>({getContext:()=>({fillRect(){},createRadialGradient:()=>({addColorStop(){}})})})}
  Function('T','V','s','document','ships','colors','nations','types', source)(
    T,V,scene,doc,hulls,colors,['中','美','俄','英','法'],['旗舰','航母','巡洋舰','驱逐舰','护卫舰','补给舰'])
  return hulls.map(({n,k,L,pos,name})=>({n,k,L,pos,name,parts:[],alive:true}))
}
const originals=battlefield()
function setup(){
  const ships=originals.map(h=>({...h,pos:h.pos.clone()}))
  const orbit=patrol(new T.Scene(),ships,[],colors,()=>{})
  const air=createSorties(ships)
  air.reset()
  const jets=air.jets
  for(const j of jets)Object.assign(j,{fighter:true,name:'VX-31 '+j.id})
  assert.equal(ships.length,300)
  assert.equal(jets.length,20)
  const drive={form:0,run:false},wings=[{active:false,pos:V()},{active:false,pos:V()}]
  const p=V(),dir=V(1,0,0)
  const log=journal(ships,{fleets:[],jets},drive,{wings},p,dir)
  const reader=poseReader(ships,jets,orbit)
  return {ships,jets,orbit,p,dir,log,drive,wings,reader}
}
function impact(h,center,jet=false){
  return {h,jet,center,rotation:Q().setFromAxisAngle(V(0,1,0),.48),
    from:center.clone().addScalar(-1),to:center.clone().addScalar(1),v:V(1,0,0),
    velocity:V(6,3,-4),speed:1450,seed:.62}
}
async function roundtrip(b){
  const f=await encode(b)
  assert.equal(await f.slice(0,6).text(),'WDR01G')
  const copy=await decode(f)
  assert.deepEqual(copy,b)
  return copy
}
async function shortFlight(){
  const {log,p,dir,drive,ships,jets,wings}=setup()
  log.begin(14,ships[12])
  for(let frame=1;frame<25;frame++)log.frame(frame/240,0,ships[12])
  log.cue(.1,'boost')
  drive.run=true
  p.x=1450/240
  log.frame(25/240,1450,jets[3])
  const cursor=log.current.path
  assert.equal(cursor.at(-2)[0],.1)
  assert.equal(cursor.at(-1)[10],303)
  near(at(cursor,.099),V())
  near(at(cursor,.1),V())
  near(at(cursor,24.5/240),p.clone().multiplyScalar(.5))
  const save=log.snapshot(25/240,0,jets[3])
  const lengths=[save.path.length,save.fleet.length,save.jets.length]
  log.snapshot(25/240,0,jets[3])
  assert.deepEqual([save.path.length,save.fleet.length,save.jets.length],lengths)
  const before=structuredClone(save)
  const exportInProgress=encode(save)
  // 点保存后立即继续，后续姿态和弹道不可回写进已导出片段。
  drive.form=2
  wings[0].active=true
  wings[0].pos.set(1,2,3)
  dir.negate()
  p.x=0
  log.frame(26/240,1450,ships[12])
  wings[0].returning=true
  log.frame(27/240,0,ships[12])
  wings[0].active=false
  log.frame(28/240,0,null)
  const latest=log.snapshot(28/240,0,null)
  assert.deepEqual(await decode(await exportInProgress),before)
  const b=await roundtrip(latest)
  assert.match(recordName(b),/^水滴-\d{4}-\d\d-\d\d-\d{6}-0艘\.wdr$/)
  const {reader}=setup()
  reader.load(b)
  assert.equal(reader.sample(26/240,0,true).dir.x,-1)
  assert.equal(reader.sample(28/240,0,true).wings[0].active,false)
  assert.equal(reader.sample(27/240,0,true).wings[0].returning,true)
  near(reader.sample(26/240,0,true).wings[0].pos,V(1,2,3))
  assert.equal(reader.sample(.1,0,true).target,12)
  log.stop()
  log.frame(1,1450,null)
  assert.equal(log.current.duration,28/240)
  log.begin(0,null)
  assert.equal(log.current.path.length,1)
  assert.equal(log.current.cues.length,0)
  checked('悬停转冲刺、急折返、分体、切换目标、暂停导出后续飞、重开')
  return b
}
async function formats(b){
  const zip=await encode(b)
  const compression=globalThis.CompressionStream, decompression=globalThis.DecompressionStream
  try{
    globalThis.CompressionStream=undefined
    globalThis.DecompressionStream=undefined
    const raw=await encode(b)
    assert.equal(await raw.slice(0,6).text(),'WDR01R')
    assert.deepEqual(await decode(raw),b)
    await assert.rejects(decode(zip),/Chrome/)
    for(const data of [new Blob(),new Blob(['这是普通文本文件']),raw.slice(0,raw.size-1)]){
      await assert.rejects(decode(data),/请选择本游戏导出的 \.wdr 文件/)
    }
  }finally{
    globalThis.CompressionStream=compression
    globalThis.DecompressionStream=decompression
  }
  await assert.rejects(decode(zip.slice(0,zip.size-10)),/回放文件损坏或格式不兼容/)
  await assert.rejects(decode(await encode({...b,done:true})),/回放文件损坏或格式不兼容/)
  checked('压缩和原始格式、空文件、错误文件、下载不完整、错误结算均有中文提示')
}
function seek(b){
  const {reader,ships,jets}=setup()
  const frame=reader.load(b),jump=t=>reader.sample(t,0,true)
  const end=jump(b.duration)
  assert.equal(end.next,b.hits.filter(h=>h[1]<300).length)
  assert.equal(end.nair,b.hits.length-end.next)
  assert.equal(end.nshots,b.rounds.length)
  assert.equal(end.intercepts,b.rounds.filter(a=>a[11]>=0).length)
  near(end.player,V().fromArray(b.path.at(-1),1))
  // 从结尾逐个倒退过碰撞，再直接跳到碰撞时刻。比较的是舰体/机身中心，
  // 入射点在装甲上，和中心可以相隔几十米。
  for(const e of frame.explosions.slice().reverse()){
    const actor=e.jet?jets[e.id-300]:ships[e.id]
    if(e.time>1e-8){
      jump(e.time-1e-8)
      assert.ok(actor.alive,`${e.id} 在命中前就消失`)
      near(actor.pos,e.center,.001)
      assert.ok(actor.quat.angleTo(e.rotation)<.001)
    }
    const state=jump(e.time)
    assert.equal(actor.alive,false)
    near(actor.pos,e.center)
    assert.ok(actor.quat.angleTo(e.rotation)<1e-6)
    if(e.jet)assert.equal(actor.phase,'dead')
    assert.equal(state.nfx,b.hits.filter(x=>x[0]<=e.time).length)
    assert.equal(state.next,b.hits.filter(x=>x[0]<=e.time&&x[1]<300).length)
  }
  for(const t of [b.duration,.83*b.duration,.05*b.duration,b.duration/2,0]){
    const f=jump(t)
    assert.equal(f.nshots,b.rounds.filter(a=>a[0]<=t).length)
    assert.equal(f.intercepts,b.rounds.filter(a=>a[11]>=0&&a[11]<=t).length)
    near(f.player,at(b.path,t))
    assert.equal(f.ships.filter(x=>!x.alive).length,f.next)
    assert.ok(f.ships.every(h=>Number.isFinite(h.pos.length()+h.vel.length())))
    assert.ok(f.jets.every(j=>Number.isFinite(j.pos.length()+j.vel.length())))
  }
  reader.free()
  assert.equal(frame.book,null)
}

async function frameRates(){
  for(const hz of [15,30,60,90,120,144,240]){
    const {log,drive,p,dir,ships,reader}=setup()
    const dt=1/hz/Math.ceil(60/hz), target=ships[0]
    log.begin(0,target)
    for(let i=1;i<=7;i++)log.frame(i*dt,0,target)
    drive.run=true
    log.cue(7*dt,'boost')
    for(let i=8;i<=21;i++){
      if(i===13)dir.set(0,1,0)
      if(i===16)dir.negate()
      p.addScaledVector(dir,2280*dt)
      log.frame(i*dt,2280,target)
    }
    const b=await roundtrip(log.snapshot(21*dt,0,target))
    reader.load(b)
    near(reader.sample(7*dt,0,true).player,V())
    near(reader.sample(12*dt,0,true).player,V(5,0,0).multiplyScalar(2280*dt))
    near(reader.sample(13*dt,0,true).dir,V(0,1,0))
    near(reader.sample(16*dt,0,true).dir,V(0,-1,0))
    near(reader.sample(21*dt,0,true).player,p)
  }
  checked('按 15、30、60、90、120、144、240 帧的物理步长重放，2280 米/秒直角转向和折返')
}

async function complete(){
  const {log,ships,jets}=setup()
  log.begin(0,ships[0])
  const bullet={n:1,owner:jets[0],kind:'fighter',pos:V(2,0,0),dir:V(-1,0,0),life:1}
  // 模拟已写满的声音和弹道分区，检查达到上限后是否继续记录其余事件。
  log.current.cues.length=limits.cues
  log.current.rounds.length=limits.rounds
  log.cue(0,'boost')
  assert.equal(log.current.cues.length,limits.cues)
  assert.equal(log.shot(0,bullet,true),null)
  log.current.cues.length=log.current.rounds.length=0
  const ray=log.shot(.01,bullet,true)
  log.deflect(ray,.02,{pos:V(.8,0,0),center:V(),normal:V(1,0,0),rebound:V(1,0,0),phase:1,trace:.9,section:.4})
  assert.equal(ray[12],300)
  for(let i=0;i<ships.length;i++){
    const h=ships[i],t=(i+1)/60
    const e=impact(h,h.pos.clone())
    if(i===1)e.source='wing'
    if(i===2)e.source='pulse'
    log.hit(e,t,undefined,{rest:[1,0,0,0, ...h.pos.toArray(),0,0,0,1, ...h.pos.toArray(),0,0,0,1]})
    h.alive=false
    if(i<jets.length){
      const j=jets[i]
      log.hit(impact(j,j.pos.clone(),true),t,j.id)
      j.alive=false
    }
    log.frame(t,0,null)
  }
  const b=log.snapshot(5,300,null,true)
  assert.equal(b.hits.length,limits.hits)
  assert.deepEqual(b.hits.slice(0,6).map(a=>a[1]),[0,300,1,301,2,302])
  assert.deepEqual(b.hits.slice(0,6).map(a=>a[2]),[0,3,1,3,2,3])
  assert.ok(b.done)
  log.frame(11,0,null)
  log.cue(11,'near')
  assert.equal(b.cues.length,0)
  assert.equal(b.duration,5)
  seek(await roundtrip(b))
  checked('模拟 300 舰、20 机全灭，同刻命中顺序、残骸、弹开、分区上限及结算后冻结')
}

async function longFlight(){
  const {ships,jets,orbit,drive,dir,log,p}=setup()
  const epoch=31.2,hz=120,duration=3600
  const hull=ships[18],jet=jets[4]
  jet.phase='intercept'
  log.begin(epoch,hull)
  const t0=21/hz
  const hitStep=12561
  for(let i=1;i<=duration*hz;i++){
    const t=i/hz
    if(i===22){log.cue(t0,'boost');drive.run=true}
    const speed=i<22?0:1450
    if(i>80)dir.set(Math.cos(t),0,Math.sin(t))
    if(i===hitStep){
      // 同一步中先报告舰体后报告战机，实际发生次序相反。
      const a=(i-.2)/hz,b=(i-.6)/hz
      const center=orbit.shift(hull.n,epoch+a,V()).add(hull.home).add(V(1.2,0,0))
      const ev=impact(hull,center)
      ev.tidal=true
      log.hit(ev,a)
      log.hit(impact(jet,jet.pos.clone().add(V(1,2,3)),true),b,jet.id)
      hull.alive=jet.alive=false
    }
    p.addScaledVector(dir,speed/hz)
    log.frame(t,speed,hull.alive?hull:null)
  }
  const b=log.snapshot(duration,1,null)
  assert.deepEqual(b.hits.map(a=>a[1]),[304,18])
  for(const k of ['path','fleet','jets']){
    const list=b[k]
    assert.ok(list.length<=limits[k])
    assert.equal(list[0][0],0)
    assert.equal(list.at(-1)[0],duration)
    assert.ok(list.every((row,i)=>i===0||row[0]>list[i-1][0]))
    assert.ok(list[1][0]<2,k+' 首段间隔 '+list[1][0]+' 秒')
    for(const [time] of b.hits){
      const i=nextOf(list,time)
      const span=list[i][0]-list[i-1][0]
      assert.ok(span<={path:.00834,fleet:.15001,jets:.04168}[k],k+' 的命中前后采样被删')
    }
  }
  near(at(b.path,t0),V())
  near(at(b.path,t0+1/hz),V(1450/hz,0,0))
  near(at(b.path,duration),p)
  seek(await roundtrip(b))
  checked(`一小时 120 Hz，${duration*hz} 步，压缩后航迹 ${b.path.length}、舰阵 ${b.fleet.length}、机群 ${b.jets.length} 帧，首尾与同一步内命中顺序正确`)
}

function compareHUD(b,s){
  assert.equal(b.duration,s.time)
  assert.equal(b.done,s.clear)
  assert.equal(b.best,s.best)
  assert.equal(b.hits.filter(a=>a[1]<300).length,s.damage.hits)
  assert.equal(b.hits.filter(a=>a[1]>=300).length,s.stats.kills)
  assert.equal(b.rounds.length,s.shots.shots)
  assert.equal(b.rounds.filter(a=>a[11]>=0).length,s.shots.deflected)
  assert.equal(b.cues.filter(a=>events[a[1]]==='launch').length,s.stats.launches)
  near(at(b.path,b.duration),V().fromArray(s.player))
  const end=b.jets.at(-1)[1]
  for(const j of s.jets){
    assert.equal(end[j.id*9+8]!==9,j.alive)
    near(V().fromArray(end,j.id*9),V(j.x,j.y,j.z),.002)
  }
}
async function game(file,legacy){
  const b=await decode(new Blob([readFileSync(file)]))
  await roundtrip(b)
  seek(b)
  const hud=join(dirname(file),'state.json')
  const hasHUD=existsSync(hud)&&basename(file)==='record.wdr'
  if(hasHUD)compareHUD(b,JSON.parse(readFileSync(hud,'utf8')))
  let drift=0,slips=0,jet=0,main=0,recoil=0
  for(const [t,k] of b.cues)if(events[k]==='boost'){
    const previous=b.path[nextOf(b.path,t)-1]
    if(previous?.[7]!==0)continue
    const d=at(b.path,t).distanceTo(V().fromArray(previous,1))
    if(d>.01)slips++
    drift=Math.max(drift,d)
  }
  for(const h of b.hits){
    // 子滴、震荡波有独立的命中点，不和主滴的位置做比较。
    const d=at(b.path,h[0]).distanceTo(V().fromArray(h,12))
    if(h[2]===3)jet=Math.max(jet,d)
    if(h[2]===0)main=Math.max(main,d)
  }
  for(const a of b.rounds)if(a[11]>=0){
    recoil=Math.max(recoil,at(b.path,a[11]).distanceTo(V().fromArray(a,16)))
  }
  checked(`${basename(dirname(file))}/${basename(file)}，${b.duration.toFixed(2)} 秒，${b.hits.filter(a=>a[1]<300).length} 艘，最高 ${b.best}，读写往返、倒放和命中前后姿态${hasHUD?'、HUD 核对':''}`)
  console.log(legacy?'  旧版原始误差，仅报告。':'  新录制误差。',`冲刺提前移动 ${slips} 次，最大 ${drift.toFixed(3)} 米。主滴入射 ${main.toFixed(3)} 米，战机 ${jet.toFixed(3)} 米，弹开 ${recoil.toFixed(3)} 米。`)
  if(!legacy){
    assert.equal(slips,0)
    assert.ok(jet<.01&&recoil<.01)
  }
}

await formats(await shortFlight())
await frameRates()
await complete()
await longFlight()
let legacy=false
const args=process.argv.slice(2)
const sample=fileURLToPath(new URL('../assets/首战.wdr',import.meta.url))
if(!args.length&&existsSync(sample))args.push(sample)
for(const arg of args){
  if(arg==='--legacy'){legacy=true;continue}
  await game(resolve(arg),legacy)
}
