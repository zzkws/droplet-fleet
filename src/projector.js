// 播放器只读本局记录。共用舰阵实例矩阵、模型和灯光，持有单独的演员状态和破坏特效池。
import * as T from 'three/webgpu'
import {createThrusters} from './thrusters.js'
import {createAirframes} from './airframes.js'
import {createBatteries} from './batteries.js'
import {createSalvo} from './salvo.js'
import {impacts} from './impact.js'
import {poseReader,nextOf} from './pose.js'
import {weapons} from './journal.js'
import {createReplayDirector} from './replay-director.js'
const V=(...a)=>new T.Vector3(...a), M=()=>new T.Matrix4(), Q=()=>new T.Quaternion()
const y=V(0,1,0)
export function projector({s,c,ships:original,combat,batches,colors,orbit,drop,effects,audio,write,zero,lights,earth,reflections}){
  const root=new T.Group()
  root.visible=false
  s.add(root)
  const clone=h=>({...h,pos:V(),prevPos:V(),vel:V(),quat:Q(),prevQuat:Q(),off:V(),rate:V(),nose:V(1,0,0)})
  const ships=original.map(clone)
  const jets=combat.jets.map(j=>({...clone(j),base:ships[original.indexOf(j.base)]}))
  const fleets=colors.map((_,n)=>({n,contactAt:Infinity,active:false,members:ships.filter(h=>h.n===n)}))
  const guns=createBatteries(root,{actors:ships,fleets})
  const exhaust=createThrusters(root,ships,colors)
  const models=createAirframes(root)
  const rays=createSalvo(root,colors)
  const fx=impacts(root,audio,write,zero,()=>.55,effects.lights)
  const director=createReplayDirector()
  const poses=poseReader(ships,jets,orbit)
  let prior,frame,marker,archive,book,last,backup
  const tmp=V(),v=V(),q=Q(),matrix=M(),a=M(),b=M(),stencil=M()
  function cold(e){
    const {rest,h}=e
    if(e.jet||rest.length!==18)return
    // 远处已冷却的舰骸按记录里的两段最终刚体姿态摆放。
    const n=tmp.fromArray(rest),plane=rest[3]
    a.makeRotationFromQuaternion(q.fromArray(rest,7).normalize()).setPosition(v.fromArray(rest,4))
    b.makeRotationFromQuaternion(q.fromArray(rest,14).normalize()).setPosition(v.fromArray(rest,11))
    for(const part of h.parts){
      if(part.b.lit){write(part,zero);continue}
      v.setFromMatrixPosition(part.m).sub(h.home)
      const dist=n.dot(v)-plane
      stencil.copy(part.m)
      const m=stencil.elements,span=Math.abs(m[0]*n.x+m[1]*n.y+m[2]*n.z)*.5
      if(span>Math.abs(dist)&&span>h.L*.027){
        const ratio=T.MathUtils.clamp((span+Math.abs(dist))/(2*span),.16,.98)
        const dx=Math.sign(dist||1)*(1-ratio)*span
        v.addScaledVector(n,dx)
        m[0]*=ratio;m[1]*=ratio;m[2]*=ratio
      }
      stencil.setPosition(v)
      write(part,matrix.multiplyMatrices(dist<0?a:b,stencil))
    }
  }
  function open(data){
    book=data
    backup=batches.map(b=>b.mesh.instanceMatrix.array.slice())
    root.visible=true
    effects.root.visible=false
    combat.hide()
    const state=poses.load(book)
    for(let i=0;i<ships.length;i++)ships[i].fittings=original[i].fittings
    for(const f of fleets)f.alarm=book.cues.filter(a=>a[1]===0&&a[2]===f.n)
    director.reset()
    director.select(0)
    prior=-1
    marker=0
    archive=0
    last=null
    return state
  }
  function close(){
    if(!book)return
    fx.clear()
    models.reset()
    exhaust.reset()
    rays.reset()
    guns.reset()
    root.visible=false
    for(let i=0;i<batches.length;i++){
      const im=batches[i].mesh.instanceMatrix
      im.array.set(backup[i]);im.clearUpdateRanges();im.needsUpdate=true
    }
    poses.free()
    backup=frame=book=last=null
    reflections.reset()
  }
  function debris(data,jump){
    const t=data.time,list=data.explosions
    let time=prior
    if(jump){
      fx.clear()
      models.reset()
      exhaust.reset()
      rays.reset()
      marker=0
      while(marker<data.nfx&&list[marker].time<=t-4.25) cold(list[marker++])
      archive=marker
      time=Math.max(0,t-4.25)
    }
    while(marker<data.nfx){
      const e=list[marker++]
      fx.step(Math.max(0,e.time-time),jump)
      fx.start({...e,quiet:jump})
      if(!jump&&e.jet)audio.play('airhit')
      if(!jump&&e.prism)audio.play('prism')
      time=e.time
    }
    if(t>time)fx.step(t-time,jump)
    fx.draw(c,frame.quality,false,false)
    while(archive<data.nfx&&list[archive].time<=t-4.25)cold(list[archive++])
  }
  function control(data){
    const {time,player,dir}=data
    for(const f of fleets){
      const a=nextOf(f.alarm,time)-1
      f.contactAt=a>=0?f.alarm[a][0]:Infinity
      f.active=a>=0&&f.members.some(h=>h.alive&&h.combat)
    }
    const n=data.nshots
    const rounds=book.rounds
    guns.replay(rounds,n,time,player)
    exhaust.draw(time,data.dt,c,data.quality,fleets)
    guns.draw(time,c.position,data.quality)
    rays.replay(rounds,n,time,player,dir,data.quality)
    let closest=null,best=145*145
    for(const j of jets)if(j.alive){
      const r=c.position.distanceToSquared(j.pos)
      if(r<best){best=r;closest=j}
    }
    models.update(jets,data.dt,data.quality,data.shot.jet?.alive?data.shot.jet:closest)
    if(data.jump||!data.dt)return
    // 声音取自本局已经发生的开火与拦截。跳转到某时刻，不补播前面的历史音效。
    for(let i=n-1;i>=0&&rounds[i][0]>prior;i--){
      const f=rounds[i]
      if(!f[3])continue
      const d=tmp.fromArray(f,4).distanceTo(c.position)
      audio.play(weapons[f[2]],Math.min(.83,390/(d+90)))
    }
    const events=book.cues
    for(let i=nextOf(events,time)-1;i>=0&&events[i][0]>prior;i--){
      const name=['alarm','launch','','','','','boost','near','flyby'][events[i][1]]
      if(name)audio.play(name,.61)
    }
    if(data.intercepts!==nextOf(data.deflections,prior,11))audio.play('deflect',.83)
    audio.update(data.speed*.48)
  }
  function update(t,jump,quality,marked,rig){
    jump=jump||prior<0||t<prior||t-prior>.35
    const dt=jump?0:t-prior
    const data=frame=poses.sample(t,dt,jump)
    data.quality=quality
    data.shot=rig ? rig.view(c,data.player,t,data) : director.view(c,data)||{}
    const {player,dir}=data
    drop.position.copy(player)
    drop.rotation.set(Math.asin(T.MathUtils.clamp(dir.y,-1,1)),-Math.atan2(dir.x,-dir.z),0,'YXZ')
    earth.position.copy(orbit.center).addScaledVector(c.position,1-6900/6371000)
    reflections.update(player,ships,quality,t)
    for(let n=0;n<4;n++){
      const h=ships[data.target] || data.hits[data.next]?.h
      lights[n](h?tmp.subVectors(h.pos,player):y,h?colors[h.n]:0,n===0&&h?Math.min(2,220/Math.max(1,player.distanceTo(h.pos))):0)
    }
    debris(data,jump)
    const f=fx.last
    lights[4](f?tmp.subVectors(f.center,player):dir,0xff8026,f?9*Math.exp(-f.t*4):0)
    const contact=data.deflections[data.intercepts-1]
    lights[5](contact?tmp.fromArray(contact,19):dir,contact?colors[contact[1]]:0,contact?4*Math.exp(-(t-contact[11])*14):0)
    control(data)
    prior=t
    return frame
  }
  return {open,update,close,director,ships,get frame(){return frame}}
}
