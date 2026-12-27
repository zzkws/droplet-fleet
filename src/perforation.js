// 用水滴局部飞行轴上的十棱柱切除弹道内的三角形。两面都有封口的舰体也能真正看穿。
import * as T from 'three/webgpu'
const V=(...a)=>new T.Vector3(...a), N=13
function lerp(a,b,t) {
  const p=a.clone().lerp(b,t)
  p.u=(a.u||0)*(1-t)+(b.u||0)*t
  p.v=(a.v||0)*(1-t)+(b.v||0)*t
  p.tint=(a.tint??1)*(1-t)+(b.tint??1)*t
  return p
}
export function perforation(h,ev,path,hit,random){
  const radius=T.MathUtils.clamp(h.L*.053,6.35,10.5)
  const U=V().crossVectors(path,Math.abs(path.y)<.92?V(0,1,0):V(1,0,0)).normalize()
  const W=V().crossVectors(path,U).normalize()
  const axes=Array.from({length:N},(_,i)=>U.clone().applyAxisAngle(path,i*Math.PI*2/N))
  const limit=axes.map(n=>n.dot(hit)+radius)
  function near(center,m,half){
    const q=m.elements
    for(const axis of [U,W]){
      const support=(i)=>Math.abs(axis.x*q[i]+axis.y*q[i+1]+axis.z*q[i+2])
      const extent=half.x*support(0)+half.y*support(4)+half.z*support(8)
      if(Math.abs(axis.dot(center)-axis.dot(hit))>extent+radius*1.12)return false
    }
    return true
  }
  // 三角形与每个半空间求交。外侧凸片直接提交，内侧送入下一个半空间。
  function clip(a,b,c,col,power,add){
    for(let i=0;i<N;i++){
      const v=axes[i],d=limit[i]
      if(v.dot(a)>=d&&v.dot(b)>=d&&v.dot(c)>=d){
        add(a,b,c,col,power)
        return
      }
    }
    let poly=[a,b,c]
    for(let i=0;i<N&&poly.length>=3;i++){
      const n=axes[i],l=limit[i]
      const out=[],within=[]
      let x=poly[poly.length-1],dx=n.dot(x)-l
      for(const y of poly) {
        const dy=n.dot(y)-l
        if((dx>0)!==(dy>0)){
          const t=lerp(x,y,dx/(dx-dy))
          out.push(t);within.push(t)
        }
        if(dy>0)out.push(y)
        else within.push(y)
        x=y;dx=dy
      }
      for(let j=1;j<out.length-1;j++) add(out[0],out[j],out[j+1],col,power)
      poly=within
    }
  }
  function wall(halves,normal,slice){
    // 在穿过实体舱段处生成烧蚀的内壁。空载甲板与两舷之间不凭空补墙。
    const length=ev.from.distanceTo(ev.to)
    const layers=T.MathUtils.clamp(Math.round(length/3.1),2,65)
    const radial=Array.from({length:N},(_,i)=>U.clone().applyAxisAngle(path,(i+.5)*Math.PI*2/N))
    const color=new T.Color(),mid=V(),world=V(),test=V()
    const rayStart=hit.clone().addScaledVector(path,-length*.5)
    const rings=[]
    const sections=[]
    for(let j=0;j<=layers;j++){
      const points=[]
      const rr=[]
      const tip=1-Math.min(1,Math.min(j,layers-j)*.4)
      for(let i=0;i<N;i++){
        const k=j/layers
        const d=length*k + (random()-.5)*Math.min(1.9,.76*length/layers)
        const v=radial[i]
        const warp=Math.sin(j*.84+2*i)*.042+Math.sin(j*.37+i*1.13)*.073
        const scale=radius*(.935+warp+.18*random()+tip*.125)
        const point=rayStart.clone().addScaledVector(path,d).addScaledVector(v,scale)
        point.tint=.14+random()**3*1.7+.44*tip
        points.push(point)
        rr.push(random())
      }
      rings.push(points)
      sections.push(rr)
    }
    const ash=new T.Color(0x482729)
    const fire=new T.Color(0xffb439)
    for(let j=0;j<layers;j++){
      const dist=length*j/layers, step=length/layers
      mid.copy(rayStart).addScaledVector(path,dist+step*.5)
      for(let i=0;i<N;i++){
        const k=(i+1)%N, a=radial[i], b=radial[k]
        test.copy(mid).addScaledVector(a,radius*.34).addScaledVector(b,radius*.34)
        world.copy(test).add(h.home)
        if(!h.bounds.some(box=>box.containsPoint(world)))continue
        const half=halves[+(normal.dot(test)>slice)]
        const {armor,core}=half
        const p0=rings[j][i],p1=rings[j][k],p2=rings[j+1][i],p3=rings[j+1][k]
        const heat=sections[j][i]
        color.setHex(heat>.8?0xff7215:heat>.57?0xdf3c07:heat>.3?0x6a2411:0x30252b)
        core.raw(p0,p1,p2,color,.78)
        core.raw(p1,p2,p3,color,.66)
        const strip=lerp(p0,p2,.06+random()*.38)
        const rip=lerp(p1,p3,.02+random()*.28)
        const tip=lerp(p2,p3,random()).addScaledVector(a,-.13*radius*random())
        if(heat<.55){
          armor.raw(strip,rip,tip,ash,.62)
          const edge=lerp(strip,tip,.034).addScaledVector(a,-.14)
          core.raw(strip,rip,edge,fire,1.12)
        }
        const count=heat>.62?6:2
        for(let l=0;l<count;l++){
          const t=random()
          const bite=lerp(p0,p1,t)
          const tail=lerp(p0,p1,Math.min(1,t+.013+.134*random()**2))
          const stem=bite.clone().addScaledVector(path,step*(.15+random()**2*2.16))
          stem.addScaledVector(a,-.13*radius*random()).addScaledVector(b,(random()-.44)*.39)
          color.setHex(random()>.35?0xff3b05:0xffce81)
          core.raw(bite,tail,stem,color,.45+random())
        }
      }
    }
  }
  return {near,clip,wall}
}
