import {createSignals} from './signals.js'
import {createThrusters} from './thrusters.js'
import * as T from 'three/webgpu'
import {createAirframes} from './airframes.js'
import {createTactics} from './tactics.js'
import {createBatteries} from './batteries.js'
import {createSorties} from './sorties.js'
import {createSalvo,projectileSpeed} from './salvo.js'
const V = (...a) => new T.Vector3(...a)
const labels={standby:'待弹射',launch:'电磁弹射',climb:'离舰爬升',intercept:'追击',attack:'开火',break:'脱离',return:'返航',land:'着舰',lost:'失去母舰',dead:'损失'}
export function createCombat(scene,ships,colors,orbit,audio,effects) {
  const signals=createSignals(colors,audio)
  const task=createTactics(ships), fleets=task.fleets
  const jetsFX=createThrusters(scene,ships,colors)
  const guns=createBatteries(scene,task), rays=createSalvo(scene,colors)
  const air=createSorties(ships), jets=air.jets, models=createAirframes(scene)
  const stats={}, feedback={dir:V(),time:-10,n:0}
  const ctx={p:V(),prev:V(),dir:V(),velocity:V(),time:0,alert:false,bulletSpeed:projectileSpeed.fighter,fire,notify}
  for(const j of jets) Object.assign(j,{fighter:true,n:1,L:j.length,name:'隼影 VX-31　'+String(j.id+1).padStart(2,'0')})
  let record,focus,tracking=false,sceneTime=0,escortTime=-10
  const chase=V(),cameraUp=V(), nose=V(),pilot=V()
  function sound(name,pos,weight=1){
    if(!pos || sceneTime<0)return
    const range=pos.distanceTo(ctx.p)
    const pan=((pos.x-ctx.p.x)*-ctx.dir.z+(pos.z-ctx.p.z)*ctx.dir.x)/Math.max(1,range)
    audio.play(name,weight*Math.min(1,410/Math.max(range,1)),pan)
  }
  function notify(kind,q) {
    if(['launch','return','landed','lost','withdrawn'].includes(kind))
      record?.cue(ctx.time,kind,1,q.id)
    if(kind==='near')record?.cue(ctx.time,'near',q.n)
    if(kind==='break'&&q.pos.distanceTo(ctx.p)<250)record?.cue(ctx.time,'flyby',1,q.id)
    if(kind==='deflect') {
      feedback.time=ctx.time;feedback.n=q.n;feedback.dir.copy(q.normal)
      if(q.kind==='fighter')stats.airHits++
      else fleets[q.n].stats.hits++
      sound('deflect',q.pos)
    }else if(kind==='near')sound('near',q.pos,.58)
    else if(kind==='launch'){stats.launches++;sound('launch',q.pos)}
    else if(kind==='return'){stats.returns++}
    else if(kind==='landed'){stats.landed++}
    else if(kind==='break'&&q.pos.distanceTo(ctx.p)<250)sound('flyby',q.pos)
    else if(kind==='jetHit'){
      stats.kills++;stats.killAt=ctx.time
      effects.jet?.(q,ctx.dir)
      if(record&&effects.last?.jet)record.hit(effects.last.ev,ctx.time-(1-q.hitFraction)*ctx.dt,q.id)
      sound('airhit',q.pos)
    } else if(kind==='lost'){
      stats.orphans++
      if(q.phase==='dead')stats.withBase++
    }else if(kind==='withdrawn')stats.withdrawn++
  }
  function fire(e) {
    let count=rays.fire(e,ctx.time)
    if(e.kind==='fighter')stats.airShots+=count
    else fleets[e.n].stats.rounds+=count
    sound(e.kind,e.from,e.kind==='fighter'?.77:.9)
  }
  function reset(){
    task.reset()
    signals.reset()
    for(let f of fleets)Object.assign(f.stats,{hits:0,rounds:0})
    jetsFX.reset();guns.reset();air.reset();models.reset();rays.reset()
    Object.assign(stats,{kills:0,killAt:-5,launches:0,returns:0,landed:0,airShots:0,airHits:0,orphans:0,withBase:0,withdrawn:0})
    feedback.time=-10;ctx.time=0;focus=null;tracking=false;escortTime=-10
    feedback.dir.setScalar(0);feedback.n=0
    ctx.p.setScalar(0);ctx.prev.setScalar(0);ctx.velocity.setScalar(0)
    ctx.dir.set(0,0,-1);ctx.alert=false
    sceneTime=0
  }
  reset()
  function move(dt,time,epoch,p,dir,d,map=false) {
    sceneTime=map?-1:time
    ctx.time=time;ctx.dt=dt
    ctx.prev.copy(p)
    ctx.p.copy(p).addScaledVector(dir,d)
    ctx.dir.copy(dir)
    ctx.velocity.copy(dir).multiplyScalar(dt?d/dt:0)
    orbit.begin()
    task.step(dt,time,p,ctx.velocity,dir)
    orbit.update(time+epoch,map,0,dt,true)
    ctx.alert=fleets[1].active&&fleets[1].nearest<2240
  }
  function advance(dt){
    rays.step(dt,ctx)
    air.step(dt,ctx)
    guns.step(dt,ctx)
  }
  function draw(dt,time,c,quality){
    if(sceneTime>=0)signals.update(time,fleets,stats,tracking)
    jetsFX.draw(time,dt,c,quality,fleets)
    rays.draw(quality)
    guns.draw(time,c.position,quality)
    models.update(jets,dt,quality,tracking?focus:nearest(c.position,80,true))
  }
  function hide(){jetsFX.hide();rays.hide();guns.hide();models.hide()}
  function nearest(p,limit=Infinity,all=false,skip=null){
    let closest=null,d2=limit*limit
    for(const j of jets){
      if(!j.alive || j===skip||(!all&&j.phase==='standby')) continue
      let d=p.distanceToSquared(j.pos)
      if(d<d2){closest=j;d2=d}
    }
    return closest
  }
  function predict(j,p){
    let dest=j.pos.clone()
    for(let i=0;i<4;i++){
      const dt=Math.min(.88,dest.distanceTo(p)/1450)
      dest.copy(j.pos).addScaledVector(j.vel,dt)
    }
    return dest
  }
  function follow(on){
    tracking=!!(on&&air.track())
    focus=null
    if(tracking)escortTime=ctx.time
    return tracking
  }
  function chaseCam(c,dt,p){
    if(!tracking)return false
    const j=air.track()
    if(!j){follow(false);return false}
    const swap=focus!==j
    focus=j
    const transition=swap?1:1-Math.exp(-dt*9)
    if(swap)nose.copy(j.nose)
    else nose.lerp(j.nose,transition).normalize()
    const planeUp=V(0,1,0).applyQuaternion(j.quat)
    const right=V().crossVectors(nose,planeUp).normalize()
    const extend=j.phase==='launch'||j.phase==='standby'||j.phase==='land'
    const axis=V().copy(nose)
    if(!extend && j.pos.distanceTo(p)>68 && (j.phase==='attack'||j.phase==='intercept')){
      axis.lerp(pilot.subVectors(p,j.pos).normalize(),.32).normalize()
    }
    const offset=axis.clone().multiplyScalar(extend?-31:-37)
      .addScaledVector(right,extend?19:12).addScaledVector(planeUp,extend?12.6:9)
    if(swap){chase.copy(offset);cameraUp.copy(planeUp)}
    else {chase.lerp(offset,transition);cameraUp.lerp(planeUp,1-Math.exp(-dt*4.7)).normalize()}
    c.position.copy(j.pos).add(chase)
    c.up.copy(cameraUp)
    c.lookAt(pilot.copy(j.pos).addScaledVector(axis,16).addScaledVector(right,2.6).addScaledVector(planeUp,1.8))
    c.fov=53
    return true
  }
  function telemetry(){
    return {
      time:ctx.time,player:ctx.p.toArray(),direction:ctx.dir.toArray(),v:ctx.velocity.length(),
      fleets:fleets.map(f=>({n:f.n,state:f.state,active:f.active,evading:f.evasive,alive:f.count,...f.stats,
        maxMove:Math.sqrt(f.stats.maxMove)})),
      jets:jets.map(j=>({id:j.id,base:j.base.i,phase:j.phase,alive:j.alive,range:j.pos.distanceTo(ctx.p),x:j.pos.x,y:j.pos.y,z:j.pos.z})),
      shots:{...rays.stats},stats:{...stats},track:tracking?focus?.id:null
    }
  }
  return {move,advance,hide,draw,reset,stats,fleets,jets,feedback,follow,chaseCam,nearest,predict,telemetry,labels,
    capture(log){record=log;rays.capture(log)},
    get tracking(){return tracking},get focus(){return focus},get shots(){return rays.stats}}
}
