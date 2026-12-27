// 选择可见舰舷。相机从不在残骸与玩家之间直线插值，退出特写时直接切回追尾。
import * as T from 'three/webgpu'
const V=(...a)=>new T.Vector3(...a)
const {smoothstep,clamp}=T.MathUtils
const Y=V(0,1,0),Z=V(0,0,1)
const u=V(),r=V(),v=V(),axis=V(),arm=V(),eye=V(),test=V()
export const shotLength=.83
function choose(ev,ships){
  const size=ev.h.L
  const home=ev.center
  const x=V(1,0,0).applyQuaternion(ev.rotation)
  const y=V(0,1,0).applyQuaternion(ev.rotation)
  const z=V(0,0,1).applyQuaternion(ev.rotation)
  const side=z.dot(ev.v)<0?1:-1
  const front=x.dot(ev.v)<.3?1:-1
  const above=y.dot(ev.v)>.64?-1:1
  const cover=ships.filter(h=>h!==ev.h&&home.distanceToSquared(h.pos)<(h.L*.8+size*1.55)**2)
  let best=Infinity,delta=V()
  // 让第一候选优先看到入射面。密集编队里对候选视线与邻舰主龙骨做最近距测试。
  for(const sign of [side,-side])
    for(const height of [.42,.63,-.29,.23])
      for(const az of [.43,-.37,.69,-.67,.12]){
        axis.copy(x).multiplyScalar(az*front).addScaledVector(y,height*above)
          .addScaledVector(z,Math.sqrt(1-az*az)*sign).normalize()
        let cost=Math.abs(.43-az)*.11+(sign===side?1:2)+Math.abs(height-.42)*.64
        for(const h of cover){
          r.subVectors(h.pos,home)
          arm.set(1,0,0).applyQuaternion(h.quat)
          const s=h.L*.18
          for(const t of [-.33,0,.33]){
            test.copy(r).addScaledVector(arm,t*h.L)
            const dot=test.dot(axis)
            if(dot<-s||dot>size*1.27+s)continue
            const len=test.addScaledVector(axis,-clamp(dot,0,size*1.27)).length()
            const gap=s+size*.065
            cost+=Math.max(0,gap-len)*2+Math.max(0,1-len/(gap*1.68))
          }
          if(cost>best)break
        }
        if(cost<best){best=cost;delta.copy(axis)}
        if(cost<1.002)return {delta,x,y,z}
      }
  return {delta,x,y,z}
}
export function impactView(c,ev,ships,t,focus) {
  ev.view??=choose(ev,ships)
  const {x,y,z,delta}=ev.view
  const size=ev.h.L
  const progress=smoothstep(t,0,shotLength)
  const motion=1.7*(1-Math.exp(-.57*t))
  const blast=ev.bursts[0].delay
  const ramp=smoothstep(t,blast,blast+.27)
  const kick=t<blast?0:Math.sin((t-blast)*53)*Math.exp(-(t-blast)*12)
  const pull=(.88+.245*ramp+.09*progress+.029*kick)*Math.max(1,1.42/c.aspect)
  // 对着真实破口推进，爆发后退到能同时容纳舰艏、舰艉与抛射物的位置。
  const mid=u.copy(ev.from).lerp(ev.to,.5)
  focus.copy(ev.center).lerp(mid,.44-.32*ramp)
    .addScaledVector(ev.velocity,motion).addScaledVector(ev.v,size*.047*motion)
  const view=v.copy(delta).applyAxisAngle(y,progress*.19).normalize()
  c.position.copy(focus).addScaledVector(view,size*pull)
  c.up.copy(y)
  if(c.up.y<0)c.up.negate()
  if(Math.abs(c.up.dot(view))>.91)c.up.copy(Y)
  focus.addScaledVector(y,size*(.02+.009*kick)).addScaledVector(x,size*.008*kick)
  c.fov=54+2.2*ramp+kick
}
