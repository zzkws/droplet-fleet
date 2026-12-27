import * as T from 'three/webgpu'
import { projectileSpeed } from './salvo.js'
const V = (...a)=>new T.Vector3(...a), Z=V(0,0,1), Q=()=>new T.Quaternion()
const kinds=['lance','arc','plasma','screen','needle']
const reach=[1770,1630,1940,2180,1810]
const delay=[.31,.21,.58,.36,.16]
const cycle=[1.67,1.39,2.96,1.58,1.79]
const pattern=[[0,.105,.21],[0,.13],[0,.17,.34,.51],[0],[0,.22,.44,.66]]
const spot = [0xff7556,0x67daff,0xffb74b,0xc099ff,0x62ffcf]
const {clamp} = T.MathUtils
// 先选外露的炮座。以舰身的实体包围盒为安装面，炮架随舰倾侧，再独立回转。
function hardpoint(h,side) {
  let score=-Infinity, x=0,y=0,z=0
  const origin=h.home
  for(let b of h.bounds){
    const width=b.max.x-b.min.x
    const mid=(b.min.x+b.max.x)*.5-origin.x
    const along=clamp((h.n===4?.26:.05)*h.L,mid-width*.41,mid+width*.41)
    const height=(b.max.y+b.min.y)*.5-origin.y
    const near=(side<0?b.min.z:b.max.z)-origin.z
    let pref= side*near-Math.abs(along-.1*h.L)*.16+width*.04+height*.16
    if(pref>score){
      x=along;y=height+(b.max.y-b.min.y)*.26;z=near
      score=pref
    }
  }
  return V(x,y,z)
}
const ray=V(),future=V(),yaw=V(), lead=V(), lateral=V(),vertical=V(), aim=V(), muzzle=V()
const local=Q(), rot=Q()
function sight(h,ctx,kind,from) {
  const speed=projectileSpeed[kind]
  const {velocity,p}=ctx
  // 预测交会，包括高速侧穿。失去射界时向最后解算点打出压制弹。
  ray.subVectors(p,from)
  const a=velocity.lengthSq()-speed**2,b=2*ray.dot(velocity),c=ray.lengthSq()
  const root=b*b-4*a*c
  let t=root>=0?2*c/(Math.sqrt(root)-b):0
  if(!(t>0)) t=Math.sqrt(c)/speed*.36
  future.copy(p).addScaledVector(velocity,Math.min(t,.75))
  return future
}
export function createBatteries(scene,tactics) {
  const clock=tactics.fleets.map(f=>({ f,at:0, index:0,wave:0,queue:[] }))
  const carrier= new T.Group()
  scene.add(carrier)
  const metal=new T.MeshStandardMaterial({metalness:.65,roughness:.4})
  const glow=new T.MeshBasicMaterial()
  const ball=new T.InstancedMesh(new T.SphereGeometry(1,10,7),metal,1001)
  const rail=new T.InstancedMesh(new T.BoxGeometry(),metal,1001)
  const coil=new T.InstancedMesh(new T.BoxGeometry(),glow,1001)
  const gun=new T.Object3D()
  const parts=[ball,rail,coil]
  for (const obj of parts){obj.frustumCulled=false;carrier.add(obj);obj.count=0}
  const guns=[]
  for(const {f} of clock) for(const h of f.members){
    if(h.k===5) continue
    const system={h,base:[hardpoint(h,-1),hardpoint(h,1)], pos:V(), dir:V(), normal:V(), aim:V(),scale:Math.min(1.9,h.L*.011+.35)}
    h.gun=system
    guns.push(system)
  }
  function reset(){
    for(const a of clock){
      a.at=0;a.index=0;a.wave=0;a.queue.length=0
    }
    for(const g of guns){
      g.dir.set(0,0,1)
      g.cool=0;g.side=1;g.fireAt=Infinity;g.fired=-5;g.active=false
    }
    carrier.visible=false
  }
  reset()
  function order(b,ctx){
    const {f}=b, {n}=f
    const now=ctx.time
    const volley=pattern[n]
    const used=[]
    for(let i=0;i<volley.length;i++){
      let best=Infinity,pick
      for(let h of f.members) {
        const g=h.gun
        if(!h.alive||!h.combat||!g?.active||g.cool>now||used.includes(g)) continue
        const d=h.pos.distanceTo(ctx.p)
        if(d<29||d>reach[n])continue
        // 中方按梯次，英方交替高度，俄罗斯重舰优先，法国按左右翼交替。
        const prefer=n===0?h.row*7:n===1?(h.k<2?380:0):n===2?h.k*43:n===3?(h.iy*((b.wave%2)*2-1))*90:h.ix*((i%2)*2-1)*120
        const rank=d+prefer+((h.i*17+b.wave*23+i*19)%61)*4.6
        if(rank<best){best=rank;pick=g}
      }
      if(!pick)break
      used.push(pick)
      pick.fireAt=now+delay[n]+volley[i]
      pick.cool=pick.fireAt+1.35
      // 各波有刻意的火力散布，命中计算完全取决于发射后的实际轨迹。
      const index=b.index++
      const theta=2.4*index+n*.75
      const spread=(index+n)%4===0?.24:2.2+((index*29+n*17)%89)*.19
      b.queue.push({g:pick,at:pick.fireAt,dx:Math.cos(theta)*spread,dy:Math.sin(theta)*spread})
    }
    if(used.length)b.wave++
    b.at=now+(used.length?cycle[n]*(f.broken?1.23:f.close?.87:1):.18)
  }
  function step(dt,ctx){
    const {time,p}=ctx
    for(const g of guns){
      const {h}=g
      g.active=h.alive&&h.combat&&h.pos.distanceToSquared(p)<(reach[h.n]+100)**2
      if(!g.active)continue
      ray.subVectors(p,h.pos).applyQuaternion(local.copy(h.quat).invert())
      const sign= Math.abs(ray.z)>5? Math.sign(ray.z):g.side
      g.normal.set(0,0,sign).applyQuaternion(h.quat)
      g.pos.copy(g.base[sign<0?0:1]).applyQuaternion(h.quat).add(h.pos)
      yaw.copy(sight(h,ctx,kinds[h.n],g.pos)).sub(g.pos).normalize()
      if(sign!==g.side)g.dir.copy(g.normal)
      g.side=sign
      rot.setFromUnitVectors(g.dir,yaw)
      local.identity().rotateTowards(rot,dt*(h.k<2?2.8:5.4))
      g.dir.applyQuaternion(local).normalize()
    }
    for(const b of clock){
      const {f}=b, n=f.n
      if(!f.active) {b.queue.length=0;continue}
      if(b.at<=time && time-f.contactAt>.43)order(b,ctx)
      for(let i=b.queue.length-1;i>=0;i--){
        const a=b.queue[i],g=a.g
        if(time<a.at)continue
        b.queue.splice(i,1)
        if(!g.active)continue
        const kind=kinds[n]
        muzzle.copy(g.pos).addScaledVector(g.dir,g.scale*(n===2?5.1:4.1))
        aim.copy(sight(g.h,ctx,kind,muzzle))
        lead.subVectors(aim,muzzle).normalize()
        if(lead.dot(g.dir)<.84 || lead.dot(g.normal)<-.06) continue
        lateral.set(0,1,0).cross(lead).normalize()
        vertical.crossVectors(lead,lateral).normalize()
        aim.addScaledVector(lateral,a.dx).addScaledVector(vertical,a.dy)
        g.dir.subVectors(aim,muzzle).normalize()
        ctx.fire({n,kind,from:muzzle,aim,owner:g.h})
        g.fired=time
        f.stats.shots++
      }
    }
  }
  const color=new T.Color(), q=Q(), v=V()
  function draw(time,eye,quality){
    carrier.visible=true
    for(const o of parts)o.count=0
    function place(obj,g,dx,dy,dz,w,h,l,col){
      gun.position.set(dx,dy,dz).multiplyScalar(g.scale).applyQuaternion(q).add(g.pos)
      gun.quaternion.copy(q)
      gun.scale.set(w,h,l).multiplyScalar(g.scale)
      gun.updateMatrix()
      obj.setMatrixAt(obj.count,gun.matrix)
      obj.setColorAt(obj.count++,col)
    }
    for(let g of guns){
      if(!g.active)continue
      const n=g.h.n, t=time-g.fired, charging=g.fireAt-time
      const live=charging>=0&&charging<delay[n]+.045
      if(!live && g.pos.distanceToSquared(eye)>[260,690,960][quality]**2)continue
      q.setFromUnitVectors(Z,g.dir)
      const recoil=t<.22?Math.pow(1-t/.22,2)*.78:0
      const l=n===2?5.1:4.1
      place(ball,g,0,0,.05,1.15,1.01,1.31,color.setHex(0x667581))
      for(const j of [-1,1])
        place(rail,g,j*.36,0,l*.54-recoil,n===2?.48:.34,.52,l*.86,color.setHex(0x27384c))
      place(coil,g,0,0,l*.63-recoil,.3,.28,(live?.76:.51)*l,color.setHex(spot[n]).multiplyScalar(live?1.3+.64*Math.sin(charging*75):.36))
      if(live)place(coil,g,0,0,l,.42,.42,.58,color.setHex(0xfef2e4))
    }
    for(let a of parts) if(a.count){
      a.instanceMatrix.needsUpdate=true
      a.instanceColor.needsUpdate=true
    }
  }
  function replay(shotList,cursor,now,p){
    for(const g of guns){
      const h=g.h
      g.active=h.alive&&h.combat&&h.pos.distanceToSquared(p)<(reach[h.n]+100)**2
      g.fired=-5;g.fireAt=Infinity
      if(!g.active)continue
      ray.subVectors(p,h.pos).applyQuaternion(local.copy(h.quat).invert())
      const sign=ray.z<0?-1:1
      g.pos.copy(g.base[sign<0?0:1]).applyQuaternion(h.quat).add(h.pos)
      g.dir.subVectors(p,g.pos).normalize()
    }
    let first=cursor
    while(first>0&&shotList[first-1][0]>=now-.24)first--
    for(let j=first;j<shotList.length&&shotList[j][0]<now+.82;j++){
      const b=shotList[j],owner=b[12]
      if(owner<0||owner>=300||!b[3])continue
      const g=tactics.actors[owner].gun
      if(!g?.active)continue
      const remain=b[0]-now
      if(remain>delay[b[1]]+.03)continue
      if(remain>0)g.fireAt=b[0]
      else g.fired=b[0]
      g.dir.fromArray(b,7)
      if(Math.abs(remain)<.085)g.pos.fromArray(b,4).addScaledVector(g.dir,-g.scale*(b[1]===2?5.1:4.1))
    }
  }

  return {step,reset,draw,replay,hide(){carrier.visible=false}}
}
