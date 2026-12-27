// 工程目录运行 node tests/formations.mjs。仅用 three 做几何与运动计算，无需浏览器或显卡。
// 不导入 main.js，不模拟玩家击杀。断舰、损失和弹射临界条件按场景直接布置。
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import * as T from 'three/webgpu'
import { patrol } from '../src/patrol.js'
import { panelSizes } from '../src/plating.js'
import { createTactics } from '../src/tactics.js'
import { createBatteries } from '../src/batteries.js'
import { createSorties } from '../src/sorties.js'
import { createSalvo } from '../src/salvo.js'
import { impacts, intersectShip } from '../src/impact.js'
const V = (...p) => new T.Vector3(...p)
const nations = ['中国','美国','俄罗斯','英国','法国']
const types = ['旗舰','航母','巡洋舰','驱逐舰','护卫舰','补给舰']
const colors = [0xff5341,0x40baff,0xffaf32,0xbd8aff,0x4bffd6]
const scene = new T.Scene(), ships = []
const doc = { createElement: () => ({
  getContext: () => ({ fillRect() {}, createRadialGradient: () => ({ addColorStop() {} }) }),
}) }
const yard = Function('T','V','s','document','ships','colors','nations','types',
  readFileSync(new URL('../src/yard.txt',import.meta.url),'utf8') + '\nreturn {batches,write,restore,zero,plated:[block,plate,pipe,prow]}'
)(T,V,scene,doc,ships,colors,nations,types)
for (const b of yard.plated) panelSizes(b.geo,b.list)
const orbit = patrol(scene,ships,yard.batches,colors,()=>{})
const tactics = createTactics(ships), {fleets} = tactics
const guns = createBatteries(scene,tactics), rounds = createSalvo(scene,colors)
const dt = 1/60
const p = V(), dir = V(0,0,-1), velocity = V()
const pick = (n,k) => ships.find(h=>h.n===n && h.k===k)
const ident = new T.Quaternion()
let time = 0
function reset() {
  for (const h of ships) h.alive = true
  orbit.finish()
  tactics.reset()
  guns.reset()
  rounds.reset()
  p.setScalar(0)
  time = 0
}
function tick() {
  orbit.begin()
  time += dt
  tactics.step(dt,time,p,velocity,dir)
  orbit.update(time,false,0,dt,true)
}
function patrolCheck() {
  reset()
  const {lanes} = orbit
  for (const [n,lane] of lanes.entries()) {
    assert.equal(lane.members.length,60)
    const curve = lane.line.geometry.attributes.position
    assert.ok(V().fromBufferAttribute(curve,0).distanceTo(V().fromBufferAttribute(curve,curve.count-1))<1e-3)
    for (const other of lanes.slice(n+1)) assert.ok(lane.normal.angleTo(other.normal)>.001)
  }
  // 连续帧、跨越四分之一圈和倒拖都不能用上次更新的偏移画标记。
  let worst = 0
  for (const phase of [0,4/60,60,120,180,240,49.5]) {
    orbit.update(phase,true,2)
    scene.updateMatrixWorld()
    for (const l of lanes) {
      const center = l.members.reduce((v,h)=>v.add(h.pos),V()).divideScalar(l.members.length)
      const delta = center.distanceTo(l.dot.getWorldPosition(V()))
      worst = Math.max(worst,delta)
      assert.ok(delta<1e-6,`巡逻预演 ${phase} 秒，${nations[l.members[0].n]}标记偏离阵心 ${delta} 米`)
      assert.ok(l.members.every(h=>h.pos.distanceTo(h.home.clone().add(l.offset))<1e-6))
    }
  }
  console.log('巡逻轨道闭合，五队法向互异，7 次换相后标记最大偏差',worst.toExponential(2),'m')
}

function maneuvers() {
  reset()
  for(let step=0;step<360;step++) tick()
  const [cn,us,ru,uk,fr] = fleets.map(f=>f.members)
  // 观察实际位移和姿态。只改战术文案、整队平移或交换国别会被发现。
  const guards = a=>a.slice(1,5)
  assert.ok(guards(cn).every(h=>h.ix*h.off.x < -25 && h.off.z>20),'中方两翼未向中轴合拢')
  assert.ok(cn[0].off.y>10 && cn[6].off.y<-10)
  const decks = us.filter(h=>h.k<2)
  assert.equal(decks.length,5)
  assert.ok(decks.every(h=>h.off.z<-25 && h.quat.equals(ident)) && guards(us).every(h=>h.off.z>40),
    '美方载机舰未水平后撤或护航舰未前出')
  assert.ok(ru[1].off.x>15 && ru[7].off.x<-20 && ru[1].bank.y>.2 && ru[7].bank.y<-.2,
    '俄方相邻梯队未交错转舷')
  assert.ok(guards(uk).every(h=>h.iy*h.off.y<0 && h.iy*h.off.z>0),'英方上下交叉未发生')
  assert.ok(guards(fr).every(h=>h.off.z>45 && h.ix*h.bank.x<-.25 && h.off.x<-15),
    '法方双翼未同时前出、异向侧倾并向目标横移')
  console.log('第 6 秒，中国前排外舰横向收拢、美国旗舰后撤、俄罗斯相邻梯队横向错开、英国上下层前后错开、法国两翼最小前移（米）',
    [-cn[1].ix*cn[1].off.x,-us[0].off.z,ru[1].off.x-ru[7].off.x,uk[1].off.z-uk[3].off.z,
      Math.min(...guards(fr).map(h=>h.off.z))].map(v=>v.toFixed(1)).join(' / '))
  // 让各队分别面对同一来袭方向。记录实际规避指令，反向后检查既定的避让方向。
  const dodges=[]
  for (const f of fleets) {
    const h = f.members[1]
    p.copy(h.pos).add(V(15,12,61))
    tick()
    const v = h.dodge.clone()
    assert.ok(v.length()>0 && !h.evading && h.dodgeStart>time)
    p.copy(h.pos).sub(V(15,12,61))
    for(let i=0;i<16;i++) tick()
    assert.ok(h.evading && h.dodge.equals(v) && h.nextEvasion>h.dodgeEnd)
    dodges.push(v.normalize())
  }
  for(const [n,d] of dodges.entries()) for(const q of dodges.slice(n+1))
    assert.ok(d.angleTo(q)>.05,'不同国家的规避方向过于接近')
  console.log('五种规避方向均有区别，确认存在启动延迟、既定避让方向与恢复期。')
}

function brokenFleets() {
  reset()
  for(let i=0;i<300;i++) tick()
  const modes = ['分段掩护','残部互保','散列反击','梯队接替','游击散开']
  for (const h of ships) h.alive = h.i<25
  tick()
  assert.ok(fleets.every(f=>f.count===25 && f.active && !f.broken))
  for (const h of ships) if (h.i===24) h.alive = false
  tick()
  assert.ok(fleets.every(f=>f.count===24 && f.broken && f.members[0].alive))
  assert.deepEqual(fleets.map(f=>f.state),modes)

  reset()
  for(let i=0;i<300;i++) tick()
  for(const f of fleets) f.members[0].alive=false
  const weapon=['lance','arc','plasma','screen','needle']
  const fired=fleets.map(()=>[]), counts=fleets.map(()=>0), hits=counts.slice()
  const ctx={p,prev:p.clone(),dir,velocity,
    fire(e) {
      assert.ok(e.owner.alive && e.owner.combat && e.owner.n===e.n && e.owner.i!==0 && e.owner.k!==5)
      assert.equal(e.kind,weapon[e.n])
      const n = rounds.fire(e,time)
      assert.equal(n,e.n===3?5:1)
      counts[e.n]+=n
      fired[e.n].push([time,e.owner.i])
    },
    notify(k,e) {
      if (k!=='deflect') return
      assert.ok(e.pos.distanceTo(p)<1.8 && Math.abs(e.normal.length()-1)<1e-6)
      assert.equal(e.owner.n,e.n)
      hits[e.n]++
    },
  }
  function step() {
    tick()
    ctx.time=time
    rounds.step(dt,ctx)
    guns.step(dt,ctx)
    assert.ok(!p.lengthSq() && !ctx.prev.lengthSq() && !velocity.lengthSq() && dir.equals(V(0,0,-1)))
  }
  for(let i=0;i<900;i++) step()
  assert.deepEqual(fleets.map(f=>f.state),modes)
  // 仅此场景关闭前五秒射击，之后让余部开火。英国一次发令对应 5 发。
  const wave=fired.map(a=>a.filter(([t])=>t-a[0][0]<.85))
  assert.deepEqual(wave.map(a=>a.length),[3,2,4,1,4])
  for (const a of wave) assert.equal(new Set(a.map(q=>q[1])).size,a.length)
  assert.ok(hits.every((n,i)=>n>0 && n<counts[i]))
  assert.equal(rounds.stats.deflected,hits.reduce((a,b)=>a+b))
  assert.ok(rounds.stats.active>0 && !rounds.stats.overflow)
  const total=rounds.stats.shots
  for(const h of ships) h.alive=false
  for(let i=0;i<400;i++) step()
  assert.ok(fleets.every(f=>!f.active && f.state==='失联'))
  assert.equal(rounds.stats.shots,total)
  assert.equal(rounds.stats.active,0)
  console.log('旗舰尚存时 25→24 艘进入残阵。另测五旗舰同时失联，余部射击 15 秒，弹开/总弹数',
    hits.map((n,i)=>n+'/'+counts[i]).join('  '),'，水滴未偏移。')
}

// 用一艘真实的群岛级隔离起降窗口。固定甲板以便测量弹射、进近的相对位置。
function deckCheck() {
  reset()
  const base = pick(1,1), air = createSorties([base]), j = air.jets[0]
  const approaches=[], recovered=[], withdrawals=[]
  const ctx={p,prev:p.clone(),dir,velocity,alert:true,
    fire(e) {assert.ok(base.alive && e.owner.base===base); rounds.fire(e,time)},
    notify(k,q) {
      if(k==='withdrawn') withdrawals.push(q.id)
      if(k==='launch') assert.ok(q.pos.z>base.pos.z)
      if(k==='landed') {
        assert.ok(q.pos.distanceTo(base.pos.clone().add(q.pad))<1e-7)
        recovered.push(q.id)
      }
    },
  }
  function step() {
    ctx.time=time+=dt
    rounds.step(dt,ctx)
    air.step(dt,ctx)
    for (const q of air.jets) if(q.phase==='land' && !q.age) {
      assert.ok(q.pos.z<base.pos.z && q.pos.x<base.pos.x)
      approaches.push(time)
    }
  }
  for(let i=0;i<1500 && recovered.length<4;i++) step()
  assert.deepEqual(recovered,[0,1,2,3])
  assert.equal(approaches.length,4)
  for (let i=1;i<4;i++) assert.ok(approaches[i]-approaches[i-1]>=2.35-dt-1e-6)
  assert.ok(!p.lengthSq() && rounds.stats.deflected>0)
  console.log('群岛级四机右舷离舰、左舷进近、回到原机位。进近时刻（秒）',approaches.map(v=>v.toFixed(2)).join(' / '))

  // 只差一个物理步的母舰损失。检查临近离舰、返航和接地时的去向。
  for(const [phase,threshold,withdraw] of [
    ['launch',.8*j.launchTime-dt,false],['launch',.8*j.launchTime,true],
    ['return',.1,true],['land',.78-dt,true],['land',.78,false],
  ]) {
    reset()
    air.reset()
    withdrawals.length=0
    while(time<25 && !(j.phase===phase && j.age+dt>=threshold)) step()
    assert.equal(j.phase,phase)
    base.alive=false
    step()
    assert.equal(j.phase,withdraw?'lost':'dead')
    const fired=rounds.stats.shots
    for (let i=0;i<440;i++) step()
    assert.equal(rounds.stats.shots,fired)
    assert.equal(withdrawals.filter(id=>id===j.id).length,+withdraw)
    assert.ok(air.jets.every(q=>!q.alive) && !air.track())
  }
  console.log('失去母舰的 5 种时机均通过。弹射与着舰各跨一步，随舰损失、脱离撤离两条路径互斥。')
}

// 对原舰、留存的实例、新断面和炽热孔壁逐三角形求交。测试线从舰外射穿整舰。
function blocked(ray,geo,matrix) {
  if (!matrix.determinant()) return false
  const r=ray.clone().applyMatrix4(matrix.clone().invert())
  if(!geo.boundingBox) geo.computeBoundingBox()
  if(!r.intersectsBox(geo.boundingBox)) return false
  const {position}=geo.attributes, {index}=geo
  const count=index?.count??position.count
  const point=(v,i)=>v.fromBufferAttribute(position,index?index.getX(i):i)
  const a=V(), b=V(), c=V(), hit=V()
  for(let i=0;i<count;i+=3)
    if (r.intersectTriangle(point(a,i),point(b,i+1),point(c,i+2),false,hit)) return true
  return false
}
function covered(h,ray) {
  const m=new T.Matrix4()
  return h.parts.some(o=>{
    o.b.mesh.getMatrixAt(o.id,m)
    return !o.b.lit && blocked(ray,o.b.geo,m)
  })
}
function destruction() {
  reset()
  const sounds=[]
  const audio={play(k){sounds.push(k)}}
  const previous=globalThis.document
  let fx
  try {
    globalThis.document=doc
    fx=impacts(scene,audio,yard.write,yard.zero,()=>.5)
  } finally {
    if(previous===undefined) delete globalThis.document
    else globalThis.document=previous
  }
  const camera=new T.PerspectiveCamera()
  const path=V(-.155,.038,-1).normalize()
  const cross=V().crossVectors(path,V(0,1,0)).normalize(),up=V().crossVectors(path,cross)
  const cold=()=>fx.root.children.filter(m=>m.material?.customProgramCacheKey?.()==='cooled-hull-v1')
  const sample=h=>{
    const origin=h.home.clone().addScaledVector(path,-h.L)
    const rays=[V(),cross,up,cross.clone().negate(),up.clone().negate()].map(v=>
      new T.Ray(origin.clone().addScaledVector(v,.75),path))
    // 采用与图鉴贯穿演示相同的航向和种子，额外加入舰体线速度。
    const hit=intersectShip(h.staticHull,origin,path,2*h.L)
    assert.ok(hit && hit.from.distanceTo(hit.to)>1 && rays.every(r=>covered(h,r)),h.name)
    const ev={...hit,h,rotation:ident,center:h.home.clone(),velocity:V(12,-4,9),
      speed:1450,replaySeed:.38+1.82*h.n+.193*h.k}
    sounds.length=0
    const f=fx.start(ev), {hull,glow}=f
    h.alive=false
    const advance=t=>{
      assert.ok(t>=f.t)
      fx.step(t-f.t)
      fx.draw(camera,1)
    }
    advance(0)
    assert.ok(glow.a.material.opacity>0 && !glow.b.material.opacity && !glow.ring.visible)
    assert.ok(hull.split>0 && hull.chunks>0 && hull.halves.length===2)
    for (const r of rays) assert.ok(!covered(h,r),h.name+' 有原始实例遮住孔道')
    for (const half of hull.halves) {
      assert.equal(half.meshes.length,2)
      for(const mesh of half.meshes) {
        const {geometry:g}=mesh
        assert.ok(g.attributes.position.count>0 && Number.isFinite(g.boundingSphere.radius))
        assert.ok(g.attributes.uv.array.every(Number.isFinite),h.name+' 切面 UV 无效')
        for (const r of rays) assert.ok(!blocked(r,g,mesh.matrix),h.name+' 破面或内壁封死孔道')
      }
    }
    const [aft,bow]=hull.halves
    assert.ok(aft.transform.equals(bow.transform))
    const hot=aft.meshes.find(m=>m.material.isMeshBasicMaterial).material
    const initial=hot.color.r
    advance(ev.travel+.001)
    assert.ok(glow.b.material.opacity>0 && glow.ring.visible)
    assert.deepEqual(sounds,['pierce','exit'])
    const [main,first,second]=ev.bursts
    assert.ok(ev.travel<main.delay && main.delay<first.delay && first.delay<second.delay)
    advance(main.delay+.001)
    assert.deepEqual(sounds,['pierce','exit','boom'])
    assert.ok(aft.pivot.distanceTo(bow.pivot)>h.L*.01)
    for(const blast of [first,second]) {
      advance(blast.delay)
      // 殉爆点应落在起爆那一刻的实际舱段上，避免重复叠加母舰漂移。
      const actual=blast.source.clone().addScaledVector(ev.velocity,blast.delay)
      const seats=[V(-.348,.039,.038),V(.348,.029,-.043)].map(v=>v.multiplyScalar(h.L))
      assert.ok(hull.halves.some(half=>seats.some(v=>v.clone().applyMatrix4(half.transform).distanceTo(actual)<1e-6)))
    }
    assert.deepEqual(sounds,['pierce','exit','boom','fracture','secondary','secondary'])
    advance(1.1)
    assert.ok(aft.pivot.distanceTo(bow.pivot)>.12*h.L && aft.spin.angleTo(bow.spin)>.15)
    advance(4.15)
    assert.ok(hot.color.r<initial*.03)
    advance(4.26)
    assert.ok(!fx.last)
    assert.equal(sounds.length,6)
  }
  for (const f of fleets) for(let k=0;k<6;k++) sample(pick(f.n,k))
  assert.equal(fx.stats.hits,30)
  assert.equal(fx.stats.explosions,90)
  const debris=cold()
  assert.ok(debris.length>0 && debris.length<32,'冷却残骸应合并成少量几何批次')
  console.log('30 型舰各 5 条射线从阻挡变为贯通，均留下两段龙骨。裁剪件',fx.stats.split,
    '，脱落件',fx.stats.loose,'，主爆和殉爆',fx.stats.explosions,'，冷却批次',debris.length)
  fx.clear()
  yard.restore()
  assert.ok(!cold().length && debris.every(m=>!m.parent) && Object.values(fx.stats).every(v=>v===0))
  reset()
  for (const f of fleets) for(let k=0;k<6;k++) {
    const h=pick(f.n,k)
    assert.ok(covered(h,new T.Ray(h.home.clone().addScaledVector(path,-h.L),path)),h.name+' 重开未恢复舰体')
  }
}
patrolCheck()
maneuvers()
brokenFleets()
deckCheck()
destruction()
