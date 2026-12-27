// 用正在绘制的战场取景。冻结时不跑物理子步，逐帧时仍走普通碰撞、解体和计分流程。
import {Vector3, MathUtils} from 'three/webgpu'
import style from './field-camera.txt'
const V=(...a)=>new Vector3(...a)
const {clamp}=MathUtils
export function fieldCamera(c, player, dir, combat, effects, getTarget) {
  const css=document.createElement('style')
  css.textContent=style
  document.head.appendChild(css)
  const bar=document.createElement('aside')
  bar.id='photo'
  bar.hidden=true
  bar.innerHTML='<header><b>战地摄影</b><span></span><time></time></header>'+
    '<footer><nav>1　水滴　　2　破口　　3　截击机　　4　目标舰　　0　原机位</nav>'+
    '<div>拖动环视　滚轮变焦　方向键平移　空格慢放　句号逐帧　B 隐藏　P 返回</div></footer>'
  document.body.appendChild(bar)
  const label=bar.querySelector('span'), read=bar.querySelector('time')
  const status=document.getElementById('status')
  const live={pos:V(),rotation:c.quaternion.clone(),up:V(),fov:60}
  const centre=V(),pan=V(),offset=V(),up=V(0,1,0),u=V(),right=V()
  let active=false, playing=false, clean=false, steps=0, slot=0
  let distance,az,el,subject,source,free=false,dirty=false,viewFov,holdUntil=-1
  function snapshot(){
    live.pos.copy(c.position)
    live.rotation.copy(c.quaternion)
    live.up.copy(c.up)
    live.fov=c.fov
  }
  function restore(){
    c.position.copy(live.pos)
    c.up.copy(live.up)
    c.quaternion.copy(live.rotation)
    c.fov=live.fov
    c.updateProjectionMatrix()
    c.updateMatrixWorld()
  }
  function capture(){
    playing=clean=false
    active=true
    steps=0
    holdUntil=-1
    bar.hidden=false
    snapshot()
    select(0)
  }
  function release(){
    if(!active)return
    active=playing=false
    bar.hidden=true
    status.hidden=false
    restore()
  }
  function locate(){
    if(slot===1)centre.copy(player)
    if(slot===2){
      const {ev,t}=source
      centre.copy(ev.from).lerp(ev.to,.5).lerp(ev.center,.62)
        .addScaledVector(ev.velocity,1.7*(1-Math.exp(-.57*t)))
    }
    if((slot===3||slot===4)&&source.alive)centre.copy(source.pos)
  }
  function spherical(){
    distance=Math.max(1.4,offset.length())
    az=Math.atan2(offset.x,offset.z)
    el=Math.asin(clamp(offset.y/distance,-1,1))
    free=dirty=true
  }
  function select(i){
    let item
    if(i===2)item=effects.last
    if(i===3)item=(combat.tracking&&combat.focus?.alive?combat.focus:combat.nearest(player,Infinity,false))||combat.nearest(player,Infinity,true)
    if(i===4)item=getTarget()
    if(i>=2&&!item){
      label.textContent=['','','当前没有正在解体的目标','已无在场截击机','当前未锁定舰船'][i]
      holdUntil=performance.now()+1300
      return
    }
    slot=i;source=item
    holdUntil=-1
    pan.setScalar(0)
    if(i===0){
      subject='原机位'
      restore()
      free=false
      dirty=true
    }else{
      locate()
      viewFov=46
      if(i===1){
        subject='水滴　/　镜面'
        right.crossVectors(dir,up)
        if(right.lengthSq()<1e-5)right.set(1,0,0)
        right.normalize()
        const height=u.crossVectors(right,dir)
        offset.copy(right).multiplyScalar(-4.35).addScaledVector(dir,1.55).addScaledVector(height,1.15)
        offset.multiplyScalar(Math.max(1,1.58/c.aspect))
      }
      if(i===2){
        const ev=item.ev
        subject='破口　/　'+(ev.jet?'隼影 VX-31':ev.h.name)
        const side=V(0,0,1).applyQuaternion(ev.rotation).dot(ev.v)<0?1:-1
        offset.set(.41,.36,side*.93).applyQuaternion(ev.rotation).multiplyScalar(ev.h.L*1.24*Math.max(1,1.5/c.aspect))
      }
      if(i===3){
        subject='截击机　/　'+source.name
        offset.set(-.91,.48,1.15).applyQuaternion(item.quat).multiplyScalar(item.length)
      }
      if(i===4){
        subject='目标舰　/　'+source.name
        offset.set(.84,.53,1.12).applyQuaternion(item.quat).multiplyScalar(item.L)
      }
      spherical()
    }
    label.textContent=subject
  }
  function unlock(){
    if(free)return
    const focus=combat.tracking&&combat.focus ? combat.focus.pos : player
    const distance=clamp(c.position.distanceTo(focus),4,950)
    centre.copy(c.position).addScaledVector(c.getWorldDirection(u),distance)
    offset.subVectors(c.position,centre)
    viewFov=c.fov
    spherical()
  }
  function key(k){
    if(/^Digit[0-4]$/.test(k)) select(Number(k[5]))
    if(k==='KeyB'){
      clean=!clean
      bar.hidden=clean
      status.hidden=clean
    }
    if(k==='Space')playing=!playing
    if(k==='Period'||k==='NumpadDecimal'){
      playing=false
      steps=Math.min(12,steps+1)
    }
    if(k.startsWith('Arrow')){
      unlock()
      const amount=distance*.027
      const x=+(k==='ArrowRight')-+(k==='ArrowLeft')
      const y=+(k==='ArrowUp')-+(k==='ArrowDown')
      pan.addScaledVector(u.set(x,y,0).applyQuaternion(c.quaternion),amount)
      dirty=true
    }
  }
  function turn(dx,dy){
    unlock()
    az-=dx*.005
    el=clamp(el+dy*.005,-1.54,1.54)
    dirty=true
  }
  function wheel(dy){
    unlock()
    distance=clamp(distance*Math.exp(dy*.00096),1.15,3700)
    dirty=true
  }
  function interval(dt){
    const d=playing?dt/8:steps/120
    steps=0
    return d
  }
  function view(t,advanced){
    if(advanced)snapshot()
    if(free&&(dirty||advanced)){
      locate()
      offset.set(Math.sin(az)*Math.cos(el),Math.sin(el),Math.cos(az)*Math.cos(el))
      u.copy(centre).add(pan)
      c.position.copy(u).addScaledVector(offset,distance)
      c.up.copy(up)
      c.lookAt(u)
      c.fov=viewFov
      c.updateProjectionMatrix()
      c.updateMatrixWorld()
    }
    if(holdUntil>0&&performance.now()>holdUntil){label.textContent=subject;holdUntil=-1}
    const text=(playing?'慢放 × ⅛':'定格')+'　'+t.toFixed(3)+' 秒'
    if(read.textContent!==text)read.textContent=text
    const changed=dirty||advanced
    dirty=false
    return changed
  }
  return {capture,release,key,wheel,turn,interval,view,get active(){return active}}
}
