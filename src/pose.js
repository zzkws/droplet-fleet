import * as T from 'three/webgpu'
import { prismPlayback } from './prism-playback.js'
import { phases } from './journal.js'
import { waveSpeed,waveRadius } from './drop-powers.js'
const V=(...a)=>new T.Vector3(...a), Q=()=>new T.Quaternion()
const {clamp}=T.MathUtils
export function nextOf(list,t,field=0){
  let l=0,r=list.length
  while(l<r){
    const middle=(l+r)>>>1
    if(list[middle][field]<=t)l=middle+1
    else r=middle
  }
  return l
}
function bracket(list,t){
  const n=nextOf(list,t)
  const a=list[Math.max(0,n-1)], b=list[Math.min(list.length-1,n)]
  const dt=b[0]-a[0]
  return [a,b,dt>0?clamp((t-a[0])/dt,0,1):0,dt,n]
}
function unit(q,data,offset){
  const x=data[offset]/32767,y=data[offset+1]/32767,z=data[offset+2]/32767
  q.set(x,y,z,Math.sqrt(Math.max(0,1-x*x-y*y-z*z))).normalize()
  return q
}
export function motion(line,t,out){
  const [a,b,f]=bracket(line,t)
  return out.set(a[1]+(b[1]-a[1])*f,a[2]+(b[2]-a[2])*f,a[3]+(b[3]-a[3])*f)
}
export function poseReader(ships,jets,orbit){
  const player=V(),dir=V(),r=Q(),x=V(),y=V()
  const out={time:0,player,dir,form:0,speed:0,run:false,next:0,jump:true,
    wings:[-1,1].map(side=>({side,active:false,velocity:V(),pos:V(),trail:Array.from({length:16},()=>V())})),
    pulse:{active:false,center:V(),normal:V(),radius:0,t:0},ships,jets}
  const prism=prismPlayback()
  out.prism=prism
  let book,hits,explosions,deflections,slot
  function load(b){
    book=b
    slot=new Array(320)
    explosions=book.hits.map(a=>{
      const id=a[1],jet=id>=300
      const h=jet?{L:jets[id-300].length,k:6,n:1,name:jets[id-300].name}:ships[id]
      const e={time:a[0],id,h,jet,source:['','wing','pulse','jet','prism'][a[2]],speed:a[3],replaySeed:a[4],
        center:V().fromArray(a,5),rotation:Q().fromArray(a,8).normalize(),
        from:V().fromArray(a,12),to:V().fromArray(a,15),v:V().fromArray(a,18).normalize(),
        velocity:V().fromArray(a,21),tidal:!!(a[24]&1),prism:!!(a[24]&2),rest:a.slice(25)}
      if(!jet){
        e.frame=new T.Matrix4().makeRotationFromQuaternion(e.rotation)
        e.frame.setPosition(h.home.clone().applyQuaternion(e.rotation).negate().add(e.center))
        e.offset=e.center.clone().sub(h.home)
        // 舰艇分帧只记录规避位移。碰撞中心已含公转，插值前先去掉命中时的轨道偏移。
        if(orbit.shift)e.localOffset=e.offset.clone().sub(orbit.shift(h.n,b.epoch+e.time,x))
      }
      slot[id]=e
      return e
    }).sort((a,b)=>a.time-b.time)
    hits=explosions.filter(e=>!e.jet)
    prism.load(hits)
    deflections=b.rounds.filter(x=>x[11]>=0).sort((a,b)=>a[11]-b[11])
    Object.assign(out,{duration:b.duration,explosions,hits,deflections,slot,book:b})
    return out
  }
  function readPlayer(t){
    const [a,b,f,dt,n]=bracket(book.path,t)
    player.fromArray(a,1).lerp(x.fromArray(b,1),f)
    dir.fromArray(a,4)
    x.fromArray(b,4)
    // 折返不沿半圆插值。水滴在两个子步间保持原来的直角与反转。
    if(dir.dot(x)>.93)dir.lerp(x,f)
    else if(f>.0005&&b[7]>0)dir.copy(x)
    dir.normalize()
    out.form=a[8];out.speed=a[7];out.run=a[9];out.target=a[10]
    for(let i=0;i<2;i++){
      const w=out.wings[i],k=11+4*i
      w.active=!!a[k]
      if(!w.active)continue
      w.returning=a[k]===2
      w.pos.fromArray(a,k+1)
      if(b[k])w.pos.lerp(x.fromArray(b,k+1),f)
      for(let j=0;j<w.trail.length;j++){
        const q=book.path[Math.max(0,n-1-j)]
        if(q[k])w.trail[j].fromArray(q,k+1)
        else w.trail[j].copy(w.trail[Math.max(0,j-1)])
      }
      w.velocity.subVectors(w.pos,w.trail[1])
      if(w.velocity.lengthSq()<.0001)w.velocity.copy(dir)
      else w.velocity.normalize()
    }
    const pulse=out.pulse
    pulse.active=false
    for(let i=out.next-1;i>=0&&hits[i].time>t-.7;i--){
      const ev=hits[i]
      if(!ev.tidal)continue
      pulse.active=true;pulse.center.copy(ev.from);pulse.normal.copy(ev.v)
      pulse.t=t-ev.time
      pulse.radius=Math.min(waveRadius,pulse.t*waveSpeed)
      break
    }
  }
  function readHulls(t){
    const [left,right,f,dt]=bracket(book.fleet,t)
    const a=left[1],b=right[1]
    for(let i=0;i<ships.length;i++){
      const h=ships[i],k=7*i
      const hit=slot[i]
      h.alive=!hit||t<hit.time
      if(!h.alive){
        h.pos.copy(hit.center);h.quat.copy(hit.rotation);h.vel.copy(hit.velocity)
        h.off.copy(hit.localOffset||hit.offset);h.rate.setScalar(0)
        h.combat=h.evading=false
        continue
      }
      const qa=a[k+6],qb=b[k+6]
      const flag=f<.5||!qb?qa:qb
      h.combat=!!(flag&2)
      h.evading=!!(flag&4)
      x.fromArray(a,k).multiplyScalar(1/64)
      unit(h.quat,a,k+3)
      if(hit?.localOffset && hit.time<=right[0]){
        // 右端已经是空帧时，最后一次有效采样应直接连到实际入射点。
        const span=hit.time-left[0], u=clamp((t-left[0])/span,0,1)
        h.rate.subVectors(hit.localOffset,x).multiplyScalar(1/span)
        h.off.lerpVectors(x,hit.localOffset,u)
        h.quat.slerp(hit.rotation,u)
      }else if(qb){
        y.fromArray(b,k).multiplyScalar(1/64)
        h.rate.subVectors(y,x).multiplyScalar(dt>0?1/dt:0)
        h.off.lerpVectors(x,y,f)
        h.quat.slerp(unit(r,b,k+3),f)
      }else{
        h.off.copy(x);h.rate.setScalar(0)
        if(hit)h.quat.slerp(hit.rotation,f)
      }
      h.vel.copy(h.rate)
    }
    orbit.project(t+book.epoch,ships)
  }
  function readAir(t){
    const [left,right,f,dt]=bracket(book.jets,t)
    const a=left[1],b=right[1]
    for(const j of jets){
      const k=j.id*9
      j.phase=phases[a[k+8]]
      const ev=slot[300+j.id]
      j.alive=j.phase!=='dead'&&(!ev||t<ev.time)
      if(!j.alive){
        // 直接跳到命中后也使用相同的终点，不沿用上次取景时的姿态。
        j.phase='dead';j.thrust=0
        if(ev&&t>=ev.time){
          j.pos.copy(ev.center);j.quat.copy(ev.rotation);j.vel.copy(ev.velocity)
        }else{
          j.pos.fromArray(a,k);j.quat.fromArray(a,k+3).normalize();j.vel.setScalar(0)
        }
        j.nose.set(1,0,0).applyQuaternion(j.quat)
        continue
      }
      j.pos.fromArray(a,k)
      x.fromArray(b,k)
      j.vel.subVectors(x,j.pos).multiplyScalar(dt>0?1/dt:0)
      j.quat.fromArray(a,k+3).normalize()
      if(ev && ev.time<=right[0]){
        const span=ev.time-left[0], u=clamp((t-left[0])/span,0,1)
        j.vel.subVectors(ev.center,j.pos).multiplyScalar(1/span)
        j.pos.lerp(ev.center,u)
        j.quat.slerp(ev.rotation,u)
      }else if(b[k+8]!==9){
        j.pos.lerp(x,f)
        j.quat.slerp(r.fromArray(b,k+3).normalize(),f)
      }
      j.nose.set(1,0,0).applyQuaternion(j.quat)
      j.thrust=a[k+7]+(b[k+7]-a[k+7])*f
    }
  }
  function sample(t,dt,jump){
    out.time=t;out.dt=dt;out.jump=jump
    out.next=nextOf(hits,t,'time')
    out.nfx=nextOf(explosions,t,'time')
    out.nshots=nextOf(book.rounds,t)
    out.intercepts=nextOf(deflections,t,11)
    out.nair=out.nfx-out.next
    prism.seek(t)
    readPlayer(t)
    readHulls(t)
    readAir(t)
    return out
  }
  function free(){prism.load([]);slot=hits=explosions=deflections=book=null;for(const key of ['slot','hits','explosions','deflections','book'])out[key]=null}
  return {load,sample,free}
}
