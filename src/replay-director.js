// 舰队目击 / 水滴跟飞 / 战区全景 / 破口特写 / 隼影随行。只写相机，时间来自战斗记录。
// 轴向与船坞模型一致：+X 舰艏、+Y 舰桥，±Z 两舷。所有距离单位为米。
import { Vector3, Quaternion, MathUtils } from 'three/webgpu'

const V = (...v) => new Vector3(...v)
const { clamp, smoothstep, degToRad, radToDeg } = MathUtils
const Y = V(0, 1, 0), X = V(1, 0, 0)
// 使用与残骸相同的平移时间窗，运动到 4.25 秒后定格。
function drift(t) {
  if(t<=2)return Math.max(0,t)
  const x=Math.min(1,(t-2)/2.25)
  return 2 + 2.25*x*(1-x*x*(1-.5*x))
}
const onDeck = h => h.alive !== false && h.phase !== 'dead' && h.phase !== 'lost'
const side = (v,out) => Math.abs(v.y) > .99999 ? out.copy(X) : out.crossVectors(v,Y).normalize()
const inverse = new Quaternion()
const ray = V(), local = V(), temp = V()

// 在舰体局部空间裁剪视线段。使用战斗碰撞的分段盒，避免把整艘长舰当成球体。
function crosses(a, b, h, margin = 0, position = h.pos, rotation = h.quat) {
  ray.subVectors(b,a)
  const u = clamp(temp.subVectors(position,a).dot(ray) / (ray.lengthSq() || 1),0,1)
  if(temp.addScaledVector(ray,-u).lengthSq() > (h.L * .62 + margin) ** 2) return false
  if(!h.bounds?.length || !h.home) return temp.lengthSq() < (h.L * .32 + margin) ** 2
  inverse.copy(rotation).invert()
  local.subVectors(a,position).applyQuaternion(inverse).add(h.home)
  ray.applyQuaternion(inverse)
  for(const box of h.bounds) {
    let enter = 0, leave = 1
    for(const key of ['x','y','z']) {
      const lo = box.min[key] - margin - local[key]
      const hi = box.max[key] + margin - local[key]
      const d = ray[key]
      if(Math.abs(d)<1e-8) {
        if(lo>0||hi<0){leave=-1;break}
      } else {
        enter = Math.max(enter, (d>0?lo:hi)/d)
        leave = Math.min(leave, (d>0?hi:lo)/d)
        if(enter>leave)break
      }
    }
    if(enter<=leave)return true
  }
  return false
}

// 终局大半视野已被残骸占据。存档给出的切面、两段最终刚体姿态足够算出保守的遮挡盒。
// 同一个舰体可能有数百块装甲，这里只裁剪原有的十几个实体碰撞盒。
function coldCover(hits) {
  const hulls=[]
  for(const e of hits){
    const {rest,h}=e
    if(rest?.length!==18||!h.bounds?.length||!h.home||Math.abs(rest[0])<.01)continue
    for(const k of [4,11]){
      const bounds=[]
      for(const box of h.bounds){
        const {min,max}=box
        const y=.5*(min.y+max.y)-h.home.y,z=.5*(min.z+max.z)-h.home.z
        const plane=h.home.x+(rest[3]-y*rest[1]-z*rest[2])/rest[0]
        const a=box.clone()
        if(k===4)a.max.x=Math.min(max.x,plane)
        else a.min.x=Math.max(min.x,plane)
        if(a.max.x>a.min.x)bounds.push(a)
      }
      if(!bounds.length)continue
      hulls.push({at:e.time+4.25,L:h.L,bounds,home:h.home,pos:V().fromArray(rest,k),
        quat:new Quaternion().fromArray(rest,k+3).normalize()})
    }
  }
  return hulls
}

function sceneCover(frozen,time) {
  const active=[]
  for(const hull of frozen) {
    if(hull.at>time)break
    active.push(hull)
  }
  return active
}

export function groupHits(hits,allLost) {
  // 同一轮连穿、分流和冲击波留在一个景别内，避免每隔 100 ms 换一艘船。
  const groups = []
  for(const hit of hits) {
    let g = groups.at(-1)
    // 有余裕的最后一次进攻单独取景，不让末舰停在前一组景框的边缘。
    if(!g || (allLost&&hit===hits.at(-1)&&hit.time-g.end>.33) || hit.time - g.end > .82 || hit.time - g.start > 1.66 ||
      (hit.time - g.end > .45 && hit.center.distanceToSquared(g.first.center) > 870**2)){
      g={first:hit,start:hit.time,end:hit.time,events:[],losses:new Set()}
      groups.push(g)
    }
    g.events.push(hit)
    if(hit.tidal||hit.source==='pulse')g.wave=true
    g.losses.add(hit.h)
    g.end=hit.time
    if(!hit.source && g.first.source)g.first=hit
  }
  for(let i=0;i<groups.length;i++) {
    const g=groups[i], prev=groups[i-1], next=groups[i+1]
    const gap=prev ? g.start-prev.end : Infinity
    g.cue=g.start-Math.min(1.48,gap*(allLost&&!next ? .54 : .30))
    g.out=Math.min(g.end + 3.15, next ? next.start - Math.min(1.48,(next.start-g.end)*.3) : Infinity)
    if(next)for(const hit of next.events)if(hit.time<=g.out+.42)g.losses.add(hit.h)
  }
  if(groups.length&&allLost){groups.at(-1).final=true;groups.at(-1).out=Infinity}
  for(let i=1;i<groups.length;i++){
    if(groups[i].cue-groups[i-1].out<1.1)groups[i-1].out=groups[i].cue
  }
  return groups
}

function point(ev,t) {
  if(t<ev.time && ev.h.alive)return ev.h.pos
  return V().copy(ev.center).addScaledVector(ev.velocity,drift(t-ev.time))
}

// 在候选观察舰后上方取景。前景保留舰艏或舰桥，最前、最后一次贯穿都应在同一扇区。
function compose(group,ships,aspect,cover) {
  const {first,events,losses} = group
  const focus=first.center, length=first.h.L
  const points=events.map(e=>e.center)
  const many=events.length>1
  const radius=Math.max(...points.map(p=>p.distanceTo(focus)))
  const long=radius>610
  const middle=V()
  for(const p of points)middle.add(p)
  middle.divideScalar(points.length)
  const u=V(), f=V(), right=V(), up=V(), origin=V(), look=V(), line=V()
  const extent=V(1,0,0).applyQuaternion(first.rotation)
  const candidates=[]
  const nearby=ships.filter(h=>onDeck(h)&&!losses.has(h))
  const occluders=nearby.concat(cover.filter(h=>h.pos.distanceToSquared(focus)<(radius+940)**2))
  for(const h of nearby) {
    const d=long?Math.min(h.pos.distanceTo(focus),h.pos.distanceTo(points.at(-1))):h.pos.distanceTo(focus)
    if(d>Math.max(485, length*2.54, radius+565) || d<length*.48)continue
    const alignment=Math.abs(u.subVectors(focus,h.pos).normalize().dot(extent))
    const cost=Math.abs(d - (many?Math.max(243,radius*.25):length*1.24)) +
      (alignment>.88?150:0) + (h.k===5?50:0) + Math.max(0,h.pos.y-focus.y-180)*.18
    candidates.push({h,cost})
  }
  candidates.sort((a,b)=>a.cost-b.cost)
  let best=Infinity, winner
  for(const {h} of candidates.slice(0,long?40:18)) {
    const L=h.L
    f.subVectors(middle,h.pos).normalize()
    side(f,right)
    up.crossVectors(right,f)
    for(const sign of [1,-1]) {
      for(const depth of long?[.78,1.52,2.21]:[.65,1.03]) {
        const lower=1.03
        origin.copy(h.pos).addScaledVector(f,-depth*L)
          .addScaledVector(right,sign*L*(.15+depth*.38))
          .addScaledVector(up,L*(.115+depth*.41)*lower)
        line.subVectors(focus,origin).normalize()
        // 平分整个连击扇区，而非船体坐标的均值。远端不会把近舰推到画面外。
        look.copy(line)
        if(many) {
          let min=1, opposite=first.center
          for(const p of points) {
            const dot=u.subVectors(p,origin).normalize().dot(line)
            if(dot<min){min=dot;opposite=p}
          }
          if(min<(long?-.08:.01))continue
          look.add(u.subVectors(opposite,origin).normalize()).normalize()
        }
        if(Math.abs(look.y)>.82)continue
        const r=side(look,V()), top=V().crossVectors(r,look)
        let spread=0, cost=0
        for(let i=0;i<points.length;i++) {
          u.subVectors(points[i],origin)
          const z=u.dot(look)
          if(z<events[i].h.L*.57){cost=Infinity;break}
          const x=(Math.abs(u.dot(r))+events[i].h.L*.40)/(z*aspect)
          const y=(Math.abs(u.dot(top))+events[i].h.L*.21)/z
          spread=Math.max(spread,x,y)
        }
        if(cost===Infinity)continue
        const scale=length*Math.sqrt(Math.max(.11,1-line.dot(extent)**2))/origin.distanceTo(focus)
        const half=clamp(Math.max(spread*(long?.89:1.18),scale/((many?.71:1.03)*aspect)),.30,.64)
        const host=u.subVectors(h.pos,origin)
        const z=host.dot(look)
        if(z<.12*L)continue
        const x=Math.abs(host.dot(r))/(z*aspect*half), y=host.dot(top)/(z*half)
        const alignment=Math.abs(line.dot(extent))
        const hero=scale/(half*aspect*2)
        cost+=Math.abs(half-.425)*2+Math.max(0,spread/half-(long?1.15:.87))*(long?4:11)
        cost+=Math.abs(hero-(many?.22:.43))*3 + Math.max(0,alignment-.67)*2.6
        cost+=Math.abs(x-.72)*.47+Math.abs(y+1.29)*.74+Math.max(0,y+.86)*5.7
        cost+=Math.abs(look.y+.27)*.86 + (look.z>0?.17:0) + (h.k===5?.19:0)
        if(look.x<0)cost+=long?.45:.075
        if(long){
          cost+=Math.abs(h.pos.distanceTo(focus)/Math.max(length,135)-1.13)*.28
          cost+=Math.abs(line.y+.38)*1.23+Math.abs(line.z+.31)*1.4
          cost+=Math.abs(z/L-.95)*.27
        }
        if(cost>=best)continue
        for(const b of occluders) {
          if(crosses(origin,focus,b,b.L*.041+2))cost+=4
          if(cost>=best)break
          if(many && crosses(origin,points.at(-1),b,b.L*.046))cost+=2.4
          if(points.length>=3 && crosses(origin,points[points.length>>1],b,b.L*.04))cost+=1.04
          if(cost>=best)break
        }
        if(cost>=best)continue
        best=cost
        winner={
          host:h,offset:origin.clone().sub(h.pos),
          look:look.clone(), 
          fov:radToDeg(2*Math.atan(half))
        }
      }
    }
  }
  if(winner && best<(long?5.6:3.4))return winner
  // 最后的幸存者或外翼孤舰，没有可借用的邻舰时留在破口斜上方。

  const spread=Math.max(...points.map((p,i)=>p.distanceTo(middle)+events[i].h.L*.31))
  const distance=Math.max(length*1.19, spread*1.96,87)*Math.max(1,1.55/aspect)
  // 若首选角度已被冷却舰艏挡住，从附近舷角找一条能看到最前与最后一舰的视线。
  const offset=V(), probe=V(), camera=V()
  best=Infinity
  for(const slope of [.34,.66,-.29])for(const az of [-.44,.1,-.94,.59,1.1,2.7,-2.36]){
    probe.set(Math.sin(az),slope,Math.cos(az)).applyQuaternion(first.rotation).normalize()
    camera.copy(middle).addScaledVector(probe,distance)
    let cost=Math.abs(az+.44)*.31+Math.abs(slope-.34)*.59
    if(cost>best)continue
    for(const b of occluders) {
      if(crosses(camera,camera,b,b.L*.09+3))cost+=9
      if(crosses(camera,focus,b,b.L*.033+3))cost+=1.9
      if(many&&crosses(camera,points.at(-1),b,b.L*.035+2))cost+=2.6
      if(cost>=best)break
    }
    if(cost<best){best=cost;offset.copy(probe)}
  }
  return {center:middle,offset:offset.multiplyScalar(distance),fov:47}
}

// 在最后一舰旁向上撤，结束在整支联合舰阵曾经占据的空间。
// 轨迹只依赖本局存下的舰骸，短距先避开最近的断舰再扩大视野。
function lastFlight(eye,centre,group,frozen,aspect) {
  const focus=V(0,15,-1590)
  const radius=2200*Math.max(1,1.55/aspect)
  const stop=focus.clone().addScaledVector(V(-.38,.49,.806).normalize(),radius)
  const away=eye.clone().sub(centre).normalize()
  const side=V().crossVectors(away,Y).normalize()
  const pivot=V(), a=V(), b=V()
  const driftEye=V()
  let route
  const clearance=sceneCover(frozen,group.end+3.3)
  let best=Infinity
  for(const [x,y,z] of [[0,0,1],[.4,.28,.9],[-.4,.28,.9],[.12,.9,.44],[-.44,.93,.62],
    [.8,.1,.7],[-.8,.1,.7],[1.12,.6,.49],[-1.12,.6,.49],[.86,-.4,.82],[-.86,-.4,.82],[0,-1,.64],[0,1,.05]]) {
    pivot.copy(eye).addScaledVector(away,485*z).addScaledVector(side,615*x).addScaledVector(Y,665*y)
    let cost=Math.abs(x)*.8+Math.abs(y)*.36
    a.copy(eye)
    for(let i=1;i<=16&&cost<best;i++){
      const u=i/16
      b.copy(eye).multiplyScalar((1-u)**2).addScaledVector(pivot,2*u*(1-u)).addScaledVector(stop,u*u)
      for(const h of clearance)if(crosses(a,b,h,5.2+h.L*.023)){cost+=12;break}
      const focusNow=driftEye.lerpVectors(centre,focus,u)
      if(b.distanceTo(focusNow)<eye.distanceTo(centre)*.63)cost+=3
      if(Math.abs(focusNow.sub(b).normalize().y)>.948)cost+=1
      a.copy(b)
    }
    if(cost<best){best=cost;route=pivot.clone()}
    if(cost===0)break
  }
  return {focus,stop,pivot:route,aspect}
}

function witness(scene,group,aspect,frozen) {
  const {time:t,ships,player}=scene
  if(!group.rig||group.aspect!==aspect){
    group.aspect=aspect
    group.rig=compose(group,ships,aspect,sceneCover(frozen,t))
  }
  const shot=group.rig
  const {host,offset}=shot
  const {events,first}=group
  const age=t-first.time,run=group.end-group.start>.66
  const eye=V().copy(host?host.pos:shot.center).add(offset)
  const dir=V(), centre=V(), relative=V()
  let active=first,weight=0,total=0
  for(const ev of events) {
    const aim=point(ev,t)
    const w=Math.exp(-((clamp(t-.22,group.start-.34,group.end+.46)-ev.time)**2)/(run?.13:.24))
    relative.subVectors(aim,eye).normalize()
    dir.addScaledVector(relative,w)
    centre.addScaledVector(aim,w)
    total+=w
    if(w>weight){active=ev;weight=w}
  }
  centre.divideScalar(total)
  if(shot.look) {
    dir.normalize().lerp(shot.look,run?.32+.13*smoothstep(age,.03,.7):.63).normalize()
    if(events.length===1)dir.subVectors(centre,eye).normalize()
    const before=1-smoothstep(age,-.33,.04)
    if(before && !first.source) {
      relative.subVectors(player,eye).normalize()
      const pace=clamp(.18 / Math.max(.2,dir.distanceTo(relative)),0,.48)
      dir.lerp(relative,before*pace).normalize()
    }
    const focusDistance=eye.distanceTo(centre)
    centre.copy(eye).addScaledVector(dir,focusDistance)
  } else centre.lerp(shot.center,.52)
  // 震荡波外沿可能在数个不同高度同时穿过，不能在命中前就把两翼裁掉。
  const zoom=run&&!group.wave?1-.24*smoothstep(age,.56,1.9):1
  // 最后一艘失联后，不再切回水滴。沿舷侧上升，留下整片无灯的残骸。
  if(group.final&&events.length>1){
    const last=events.at(-1)
    if(t>=group.end)active=last
    centre.lerp(point(last,t),.8*smoothstep(t-group.end,-.12,.38))
  }
  const retreat=group.final?smoothstep(t-group.end,.66,Math.min(5.55,(scene.duration??group.end+1.1)+4.45-group.end)):0
  if(retreat){
    if(!group.flight||group.flight.aspect!==aspect)group.flight=lastFlight(eye,centre,group,frozen,aspect)
    const {focus,stop,pivot}=group.flight
    const u=retreat
    eye.multiplyScalar((1-u)**2).addScaledVector(pivot,2*u*(1-u)).addScaledVector(stop,u*u)
    centre.lerp(focus,u)
  }
  return {eye,centre,retreat,fov:MathUtils.lerp(shot.fov*zoom,62,retreat),h:retreat>.4?null:active.h,title:retreat>.4?'全阵失联':host?'护航舰目击':'舷侧目击'}
}

// 特写留在同一破口直到次生爆炸。拖动进度条选中某一次命中后从该舰重新工作。
function chooseBreach(ev,state,aspect,frozen){
  // 选择朝向出射面的一侧。先验证近端和拉开后的两段视线，开拍后不来回换舷。
  const L=ev.h.L, x=V(1,0,0).applyQuaternion(ev.rotation)
  const y=V(0,1,0).applyQuaternion(ev.rotation), z=V(0,0,1).applyQuaternion(ev.rotation)
  const sign=ev.v.dot(z)<0?-1:1
  const focus=ev.center, end=V()
  const scale=Math.max(1,1.55/aspect)
  const obstacles=state.ships.concat(sceneCover(frozen,state.time)).filter(h=>h!==ev.h && onDeck(h) && h.pos.distanceTo(focus)<L*1.45*scale+h.L)
  let best=Infinity,chosen
  for(const flank of [sign,-sign])for(const height of [.26,.55,-.32])
    for(const along of [.37,-.39,.095,.73,-.67]) {
      const axis=z.clone().multiplyScalar(flank).addScaledVector(y,height).addScaledVector(x,along)
        .addScaledVector(ev.v,.46*(1-Math.abs(ev.v.dot(z)))).normalize()
      const back=axis.clone().addScaledVector(x,-Math.sign(along)*.31).addScaledVector(y,.10).normalize()
      let cost=Math.abs(height-.26)*.52+Math.abs(along-.37)*.18+(flank===sign?0:.69)
      if(cost>=best)continue
      for(const h of obstacles) {
        if(crosses(focus,end.copy(focus).addScaledVector(axis,.83*L*scale),h,h.L*.047+L*.07))cost+=3
        if(crosses(focus,end.copy(focus).addScaledVector(back,1.32*L*scale),h,h.L*.047+L*.07))cost+=2
        if(cost>=best)break
      }
      if(cost<best){best=cost;chosen={axis,back}}
      if(cost===0)return chosen
    }
  return chosen
}

function closeShot(ev,state,aspect,angle) {
  const {time}=state
  const age=time-ev.time, L=ev.h.L
  const exit=ev.to.clone().lerp(ev.from,.28)
  const wide=smoothstep(age,.095,.57)
  const pan=smoothstep(age,-.6,2.1)
  const centre=point(ev,time).clone().addScaledVector(exit.sub(ev.center),.62*(1-wide))
  const arm=(.71+.45*wide+.15*pan)*L*Math.max(1,1.55/aspect)
  const axis=angle.axis.clone().lerp(angle.back,pan).normalize()
  const eye=centre.clone().addScaledVector(axis,arm)
  return {eye,centre,fov:48+3*wide,h:ev.h,title:age<0?'迎击舰舷':age<.13?'穿出舰体':age<.64?'龙骨断裂':age<1.36?'舱段殉爆':'残骸冷却',min:L*.53}
}

function fleetView(s,aspect) {
  const a=-.48+.13*Math.sin(s.time*.087)
  const centre=V(-8,20,-1570)
  const eye=V(Math.sin(a),.43,Math.cos(a)).normalize()
    .multiplyScalar(2980*Math.max(1,1.66/aspect)).add(centre)
  return {eye,centre,fov:47,title:'联合舰阵'}
}

// 尚未交战时，从警戒舰身后看向水滴。偏向能看到己方外形和截击炮火的舰位。
function guard(s,aspect){
  if(s.speed>780)return
  let best=Infinity,rig
  const f=V(), r=V(), up=V(), eye=V()
  const firing=new Set()
  for(let i=s.intercepts||0,shots=s.deflections||[];i<shots.length&&shots[i][11]<s.time+2;i++){
    const id=shots[i][12]
    if(id>=0&&id<s.ships.length)firing.add(s.ships[id])
  }
  for(const h of s.ships){
    if(!h.alive)continue
    const d=f.subVectors(s.player,h.pos).length()
    if(d<.42*h.L||d>1450)continue
    f.divideScalar(d)
    const cost=Math.abs(d-415)*.0014+Math.abs(f.y-.14)*.7+
      Math.abs(Math.abs(f.x)-.48)*.23+(h.combat?0:.13)+(h.k>=5?.21:0)-(firing.has(h)?.29:0)
    if(cost>=best)continue
    side(f,r)
    up.crossVectors(r,f)
    const scale=h.L*Math.max(1,1.4/aspect)
    eye.copy(h.pos).addScaledVector(f,-.9*scale).addScaledVector(r,-.45*scale).addScaledVector(up,.52*scale)
    let safe=true
    for(const b of s.ships)if(b.alive && crosses(eye,s.player,b,b.L*.043)){safe=false;break}
    if(safe){best=cost;rig={h,arm:eye.clone().sub(h.pos)}}
  }
  return rig
}

// 追尾机位通过真实的烧蚀孔。环视或放大时，沿孔轴约束横向偏移，避免进入熔壁。
function passThrough(eye,centre,ev,t) {
  const age=t-ev.time
  if(ev.source||age<-.016||age>.32)return
  const tube=V().copy(ev.from).addScaledVector(ev.velocity,drift(age))
  const off=V().subVectors(eye,tube)
  const along=off.dot(ev.v)
  const length=ev.from.distanceTo(ev.to)
  if(along < -21 || along>length+16)return
  off.addScaledVector(ev.v,-along)
  const radius=clamp(ev.h.L*.053,6.35,10.5)*.68
  const v=off.length()
  if(v>radius && v<ev.h.L*.38) {
    const amount=smoothstep(along,-21,-3)*(1-smoothstep(along,length+2,length+16))
    // 镜头沿着指向主体的视线收短。横移到轴心会使一次折返在单帧内旋转近 180 度。
    const delta=eye.clone().sub(centre)
    const distance=delta.length()
    delta.addScaledVector(ev.v,-delta.dot(ev.v))
    const origin=off.sub(delta)
    const a=delta.lengthSq(), b=origin.dot(delta), c=origin.lengthSq()-radius**2
    const root=b*b-a*c
    if(a>1e-8 && root>=0) {
      const fraction=clamp((-b+Math.sqrt(root))/a,Math.min(1,3.92/distance),1)
      eye.lerp(centre,amount*(1-fraction))
    }
  }
}

function clearance(s,pose,frozen) {
  const {centre,eye}=pose
  if(pose.pursuit) {
    for(let i=s.next;i>=0 && i>=s.next-5;i--) {
      const ev=s.hits[i]
      if(ev)passThrough(eye,centre,ev,s.time)
    }
  }
  const away=V(), pos=V()
  function protect(h,jet=false) {
    if(!onDeck(h))return
    const size=h.L||h.length
    if(!h.pos||eye.distanceToSquared(h.pos)>(size*.75+3)**2)return
    const gap=pose.jet ? .44 : (jet ? .16 : .063)*size+.65
    if(!crosses(eye,eye,h,gap))return
    const distance=away.subVectors(eye,centre).length()
    away.normalize()
    // 若主体就在舰内，留在舷外。意外扫到别舰，则向主体方向收短镜臂。
    const outside=crosses(centre,centre,h,gap)
    for(let i=1;i<=25;i++){
      const a=i*(size*.048+.29)
      for(const sign of outside?[1,-1]:[-1,1]){
        if(distance+sign*a<(pose.min||3))continue
        pos.copy(eye).addScaledVector(away,sign*a)
        if(!crosses(pos,pos,h,gap)){eye.copy(pos);return}
      }
    }
  }
  for(const h of s.ships)protect(h)
  for(const j of s.jets||[])protect(j,true)
  if(!pose.jet && !pose.pursuit && !pose.retreat)for(const h of frozen){if(h.at>s.time)break;protect(h)}
}

// 同一份战报只编排一次随行机号。拖动、逐帧和常速播放经过同一时刻时始终看到同一架。
// 记录的 300 以上编号是战机。起飞、回收、开炮和被贯穿分别取自本局的事件、弹道和碰撞。
function sortiePlan(s){
  const {book,slot,ships}=s
  if(!book?.jets?.length||!s.jets?.length)return {sequence:[],info:[]}
  const info=s.jets.map(jet=>({jet,hit:slot[300+jet.id],base:slot[ships.indexOf(jet.base)],
    first:Infinity,dock:-Infinity,shots:[],landings:[],launches:[]}))
  for(const [t,code,n,id] of book.cues) {
    const a=info[id]
    if(!a||n!==1)continue
    if(code===1){a.first=Math.min(a.first,t);a.launches.push(t)}
    if(code===3){a.dock=t;a.landings.push(t)}
  }
  for(const row of book.rounds)if(row[2]===5)info[row[12]-300]?.shots.push(row)
  const list=[]
  for(const a of info){
    // 母舰毁于停机坪下，和战机在空中被水滴贯穿，是两种不同的镜头。
    const {hit,base,launches}=a
    if(hit)a.first=Math.min(a.first,hit.time)
    if(!Number.isFinite(a.first))continue
    a.begin=a.first<4.8?0:a.first-1.6
    a.end=hit?hit.time+1.13:base?base.time+1.58:a.dock>launches.at(-1)?a.dock+.65:book.duration+.421
    list.push(a)
  }
  const sequence=[]
  let now=0,prior
  while(now<=book.duration+.42&&list.length){
    let winner,top=-Infinity,soon=Infinity
    for(const a of list){
      if(a.end<=now)continue
      if(a.begin>now){soon=Math.min(soon,a.begin);continue}
      if(a.hit&&a.hit.time<now||!a.hit&&a.base?.time<now)continue
      const {jet}=a,flight=a.end-now
      const score=(a.hit?1000-Math.min(500,a.hit.time-now):0)
        +(prior?.wing===jet.wing?80:prior?.base===jet.base?22:0)+(a.shots.length?38:0)
        +(a.landings.length?8:0)+Math.min(flight,6)*2-Math.max(0,a.first-now)*3
        +(a.landings[0]>now&&a.landings[0]<now+28?28-(a.landings[0]-now):0)
        -(jet.base.k===0?3:0)-jet.slot*.4
      if(score>top){top=score;winner=a}
    }
    if(!winner){if(soon===Infinity)break;now=soon;continue}
    // 若另一架稍后出动并有独立的击落记录，为它留出完整的出舰过程。
    let end=winner.end
    for(const a of list)if(a.hit&&a.begin>now&&a.begin<end&&
      (!winner.hit||a.hit.time<winner.hit.time))end=a.begin
    sequence.push({start:now,end,a:winner})
    prior=winner.jet
    now=end
  }
  return {sequence,info}
}

const phaseTitle={standby:'甲板待命',launch:'电磁弹射',climb:'离舰爬升',intercept:'截击航线',
  attack:'近距拦截',break:'脱离交会',return:'返航进场',land:'着舰回收',lost:'失去母舰'}
const wrap=x=>Math.atan2(Math.sin(x),Math.cos(x))
const {lerp}=MathUtils

// 飞行记录中的航迹有时会掠过已经冷却的断舰，直接用舰桥镜头的净空会把相机推向远舷。
// 在受影响的一小段内预选同一侧绕过残骸，连同前后的摇镜一起验证，避免逐帧跳边。
function skirtWrecks(rail,frozen,L,wide){
  if(!frozen.length)return
  const pos=V(),eye=V(),end=V(),regions=[]
  function place(r,az=0,el=0,extra=0){
    const yaw=r.yaw+az,pitch=clamp(r.pitch+el,-1.37,1.37)
    const x=Math.sin(yaw),z=Math.cos(yaw),y=Math.sin(pitch),c=Math.cos(pitch)
    const d=L*(r.distance+extra)
    pos.fromArray(r.row,r.k)
    const along=-d*(wide*c+r.y*y)
    eye.set(along*x+z*r.x*d,d*(r.y*c-wide*y),-along*z+x*r.x*d).add(pos)
  }
  for(let i=0;i<rail.length;i++){
    const r=rail[i]
    if(r.time<frozen[0].at)continue
    place(r)
    let danger=false
    for(const h of frozen){
      if(h.at>r.time)break
      if(h.pos.distanceToSquared(pos)>(.63*h.L+L*5*wide+8)**2)continue
      if(!r.near)r.near=[]
      r.near.push(h)
      if(crosses(eye,pos,h,5))danger=true
    }
    if(!danger)continue
    const region=regions.at(-1)
    if(region&&r.time-region.b<.83)region.b=r.time
    else regions.push({a:r.time,b:r.time})
  }
  let i=0
  for(const {a,b} of regions){
    const keys=[],ramp=.62
    while(i<rail.length&&rail[i].time<a-ramp)i++
    for(let j=i;j<rail.length&&rail[j].time<=b+ramp;j++){
      const r=rail[j]
      const weight=smoothstep(r.time,a-ramp,a-.09)*(1-smoothstep(r.time,b+.09,b+ramp))
      keys.push({r,weight})
    }
    let best=Infinity,yaw=0,pitch=0,extend=0
    for(const extra of [0,1.12,2.5,3.3])for(const az of [0,.34,-.34,.72,-.72,1.14,-1.14,1.62,-1.62])
      for(const el of [0,-.32,.32,-.66,.66,-1,1]){
        let cost=4*az*az+8*el*el+.43*extra*extra
        if(cost>=best)continue
        for(const {r,weight} of keys){
          if(!r.near)continue
          place(r,az*weight,el*weight,extra*weight)
          end.copy(eye).lerp(pos,.68)
          for(const h of r.near){
            if(crosses(eye,eye,h,9))cost+=120
            else if(crosses(eye,end,h,4))cost+=8
          }
          if(cost>=best)break
        }
        if(cost<best){best=cost;yaw=az;pitch=el;extend=extra}
      }
    for(const {r,weight} of keys){
      r.distance+=extend*weight
      r.yaw+=yaw*weight
      r.pitch=clamp(r.pitch+pitch*weight,-1.37,1.37)
    }
  }
}


// 沿实录的飞机姿态取相机航向。交会时用机体到水滴的视线，退场和着舰时用回收航线。
// 略读前后采样以消化一次脱离中的大转角，无论暂停、倍速或倒拖均不依赖上一帧的相机。
function followRail(a,s,frozen,wide){
  const path=s.book.path,frames=s.book.jets,k=9*a.jet.id
  const rail=[],aim=V(),pos=V(),v=V(),q=new Quaternion()
  let at=0,step=0,launch=-10,land=-10,yaw
  for(const [time,row] of frames){
    if(time<a.begin-1.4)continue
    if(time>a.end||a.hit&&time>=a.hit.time)break
    const phase=row[k+8]
    if(phase===9)break
    while(at+1<path.length&&path[at+1][0]<=time)at++
    while(step<a.launches.length&&a.launches[step]<=time)launch=a.launches[step++]
    if(phase===7&&rail.at(-1)?.phase!==7)land=time
    const left=path[at],right=path[at+1]||left
    pos.fromArray(row,k)
    const d=time-launch
    const taxi=smoothstep(time-land,1.25,2.52)
    const launchTime=a.jet.launchTime||.6
    const rise=phase===0?0:smoothstep(d,launchTime-.16,launchTime+.4)
    // 只在弹射前沿舰舷稍向前推进。甲板上和双机间保留足够的视差。
    const deck=phase===0||phase===1||phase===2
    const idle=phase===0&&d>.12?1-smoothstep(time,(a.launches[step]??Infinity)-1.42,(a.launches[step]??Infinity)+.13):0
    let az=-.248,el=-.128,distance=1.66,x=.231,y=.006
    if(phase===6||phase===7){
      if(phase===6){
        aim.copy(X).applyQuaternion(q.fromArray(row,k+3).normalize())
        az=.31;el=-.17;distance=1.78
      }else{
        aim.copy(X)
        az=lerp(.37,-.78,taxi);el=-.31-.23*Math.sin(taxi*Math.PI)
        distance=1.85+.4*Math.sin(taxi*Math.PI);x=lerp(-.14,.05,taxi);y=.048
      }
    }else{
      aim.fromArray(left,1).lerp(v.fromArray(right,1),(time-left[0])/(right[0]-left[0]||1))
        .sub(pos).normalize()
      if(deck){
        aim.lerp(X,1-rise).normalize()
        az=lerp(-.82-idle*.36,az,rise)
        el=lerp(-.365-idle*.11,el,rise)
        distance=lerp(1.75+idle*.62,distance,rise)
        x=lerp(.05,x,rise);y=lerp(.008,y,rise)
      }
    }
    const raw=Math.atan2(aim.x,-aim.z)+az
    yaw=yaw==null?raw:yaw+wrap(raw-yaw)
    const pitch=clamp(Math.asin(clamp(aim.y,-1,1))+el,-1.32,1.29)
    rail.push({time,yaw,pitch,distance,x,y,phase,row,k})
  }
  skirtWrecks(rail,frozen,a.jet.length,wide)
  if(!rail.length)rail.push({time:0,yaw:.79,pitch:-.36,distance:1.75,x:.05,y:.048})
  // 限制穿过天顶、天底和反向掠过时的摇镜速度。
  for(let i=1;i<rail.length;i++){
    const prev=rail[i-1],r=rail[i],max=4.2*Math.abs(r.time-prev.time)
    const u=Math.min(1,max/(Math.hypot(r.yaw-prev.yaw,r.pitch-prev.pitch)||1))
    r.yaw=lerp(prev.yaw,r.yaw,u)
    r.pitch=lerp(prev.pitch,r.pitch,u)
  }
  return rail
}

function sampleRail(rail,t){
  let l=0,r=rail.length
  while(l<r){const i=(l+r)>>>1;if(rail[i].time<t-.23)l=i+1;else r=i}
  let yaw=0,pitch=0,distance=0,x=0,y=0,total=0
  for(let i=l;i<rail.length&&rail[i].time<t+.23;i++){
    const q=rail[i],u=(q.time-t)/.23,w=(1-u*u)**3
    yaw+=q.yaw*w;pitch+=q.pitch*w;distance+=q.distance*w;x+=q.x*w;y+=q.y*w
    total+=w
  }
  if(total<1e-6)return {...rail[Math.min(l,rail.length-1)]}
  return {yaw:yaw/total,pitch:pitch/total,distance:distance/total,x:x/total,y:y/total}
}

function escort(s,wing,aspect,frozen,pin){
  const t=s.time,focus=wing.info[pin?.jetId]
  // 手选或导播指定机号时，不能按整局通用的随行顺序换成另一架战机。
  const a=focus&&t>=focus.begin&&t<focus.end ? focus :
    wing.sequence.find(g=>t>=g.start&&t<g.end)?.a
  if(!a)return
  const {jet,hit,base}=a,L=jet.length
  const age=hit?t-hit.time:-Infinity,loss=base?t-base.time:-Infinity
  const wide=Math.max(1,1.52/aspect)
  let pullout
  if(!hit&&loss>=-.52){
    const u=smoothstep(loss,-.52,.09),arc=smoothstep(loss,0,1.68)
    const centre=point(base,t).clone()
    const eye=V(-.42+.27*arc,.53+.17*arc,.89).normalize().applyQuaternion(base.rotation)
      .multiplyScalar(base.h.L*(1.03+.62*arc)*wide).add(centre)
    const title=loss<0?'母舰近景':loss<.53?'母舰断裂':'母舰失联'
    const ship={eye,centre,fov:49,h:base.h,title}
    if(!jet.alive||loss>=.09)return ship
    // 远离母舰时不瞬移跨过整个战区，提前切到母舰侧上方目击位置。
    if(jet.pos.distanceToSquared(base.center)>(base.h.L*.7)**2)return ship
    pullout={ship,u}
  }
  if(!jet.alive&&age<0)return
  if(!a.rail||Math.abs(a.wide-wide)>.09){a.rail=followRail(a,s,frozen,wide);a.wide=wide}
  const rail=a.rail
  const key=sampleRail(rail,Math.min(t,(hit?.time??Infinity)-.14))
  const anchor=jet.pos.clone()
  let title=phaseTitle[jet.phase]||'隼影随行'
  let lo=0,hi=a.shots.length
  while(lo<hi){const i=(lo+hi)>>>1;if(a.shots[i][0]<=t)lo=i+1;else hi=i}
  for(let i=lo-1;i>=0;i--){
    const shot=a.shots[i]
    if(t-shot[0]>16.3)break
    if(t-shot[0]<.216){title='开火拦截';break}
    if(shot[11]>=0&&t>=shot[11]&&t-shot[11]<.27){title='拦截命中';break}
  }
  if(age>-.33){
    const near=smoothstep(age,-.33,-.008),pull=smoothstep(age,0,1)
    key.x*=1-near;key.y=lerp(key.y,-.045,near)
    key.distance=lerp(key.distance,1.28,near)+1.77*pull
    if(age>=0){
      anchor.copy(hit.center).addScaledVector(hit.velocity,age).addScaledVector(hit.v,.28*age*L)
      title=age<.135?'水滴贯穿':age<.72?'机体解体':'残片漂移'
      key.yaw+=.36*pull
    }
  }
  const {yaw,pitch,distance,x,y}=key,arm=distance*L*wide
  const forward=V(Math.sin(yaw)*Math.cos(pitch),Math.sin(pitch),-Math.cos(yaw)*Math.cos(pitch))
  const right=V(Math.cos(yaw),0,Math.sin(yaw)),up=V().crossVectors(right,forward)
  const centre=anchor.addScaledVector(right,x*arm/wide).addScaledVector(up,y*arm/wide)
  const eye=centre.clone().addScaledVector(forward,-arm)
  const result={eye,centre,h:age>=0?hit.h:jet,jet:age>=0?undefined:jet,title,fov:49,min:L*.8}
  if(pullout){
    const {ship,u}=pullout
    eye.lerp(ship.eye,u);centre.lerp(ship.centre,u)
    if(u>.54){result.title=ship.title;result.h=ship.h;result.jet=undefined}
  }
  return result
}

export function createReplayDirector(){
  const angles=new WeakMap()
  let patrol,frozen=[],wing
  let mode=0, turnX=0, turnY=0, zoom=1, groups=[], recording, selected, lastHeading, prevTime
  let pinned
  // 指定舰的破口镜头可越过相邻命中的分组边界，避免跳到前一艘护航舰。
  // pin(舰艇命中) 锁定破口。pin({jetId,time,kind}) 按原始机号锁定一次出动。
  function pin(event){pinned=event}
  function select(index) {
    pinned=null
    mode=clamp(Math.trunc(index),0,4)
    turnX=turnY=0
    zoom=1
    selected=lastHeading=prevTime=patrol=null
  }
  function turn(dx,dy) {
    turnX-=dx*.005
    turnY=clamp(turnY+dy*.005,-2.95,2.95)
  }
  function wheel(dy){zoom=clamp(zoom*Math.exp(dy*.00093),.16,4.1)}
  function reset(){wing=null;recording=null;groups=[];frozen=[];select(0)}

  function chase(s,aspect) {
    const {player,dir}=s
    // 让镜头有自己的水平航向。经过天顶或瞬时折返时，右轴不会突然翻面。
    const az=Math.atan2(dir.x,-dir.z)
    const alt=clamp(Math.asin(clamp(dir.y,-1,1)),-1.34,1.34)
    if(!lastHeading||(s.jump&&Math.abs(s.time-prevTime)>.018))lastHeading={az,alt}
    else if(s.dt>0) {
      const d=az-lastHeading.az
      const k=1-Math.exp(-s.dt*9), max=s.dt*5.9
      if(Math.abs(dir.y)<.99999)lastHeading.az+=clamp(k*Math.atan2(Math.sin(d),Math.cos(d)),-max,max)
      lastHeading.alt+=clamp(k*(alt-lastHeading.alt),-max,max)
    }
    const a=lastHeading.az,b=lastHeading.alt
    const axis=V(Math.sin(a)*Math.cos(b),Math.sin(b),-Math.cos(a)*Math.cos(b))
    const right=V(Math.cos(a),0,Math.sin(a)), top=V().crossVectors(right,axis)
    const centre=player.clone().addScaledVector(axis,1.19).addScaledVector(top,.22)
    const eye=player.clone().addScaledVector(axis,-5.25).addScaledVector(right,-4.16).addScaledVector(top,1.68)
    const offset=eye.sub(centre).multiplyScalar(Math.max(1,1.54/aspect))
    eye.add(centre)
    return {eye,centre,fov:49,pursuit:true,title:'水滴跟飞',min:4.32}
  }

  function view(c,s){
    const {time,hits,next,jump}=s
    const changed=recording!==hits
    if(changed) {
      wing=null
      frozen=coldCover(hits)
      patrol=null
      recording=hits;groups=groupHits(hits,hits.length>=s.ships.length)
      selected=lastHeading=null
    }
    const aspect=c.aspect
    let pose
    const group=groups.find(g=>time>=g.cue&&time<g.out)
    if(mode===4) {
      wing??=sortiePlan(s)
      pose=escort(s,wing,aspect,frozen,pinned)
    }
    if(mode===3&&pinned?.h&&time>=pinned.time-.89&&time<=pinned.time+1.63) {
      selected=pinned
      if(!angles.has(pinned))angles.set(pinned,chooseBreach(pinned,s,aspect,frozen))
      pose=closeShot(pinned,s,aspect,angles.get(pinned))
    }
    const observe=mode===0||mode===4
    if(pose)patrol=null
    else if(observe&&group)pose=witness(s,group,aspect,frozen)
    else if(mode===2)pose=fleetView(s,aspect)
    else if(mode===3 && group){
      const previous=hits[next-1], coming=hits[next]
      const scrub=jump && Math.abs(time-prevTime)>.018
      if(!selected || scrub || !group.events.includes(selected) || (time-selected.time>.91 && time>prevTime)) {
        selected=coming&&coming.time-time<.044?coming:previous&&time-previous.time<.83?previous:coming&&coming.time-time<.68?coming:group.events.at(-1)
        if(!group.events.includes(selected) || time<group.start)selected=group.first
      }
      if(!angles.has(selected))angles.set(selected,chooseBreach(selected,s,aspect,frozen))
      pose=closeShot(selected,s,aspect,angles.get(selected))
    } else {
      if(observe){
        if(!patrol||(jump&&Math.abs(time-prevTime)>.018)||!patrol.h.alive||patrol.h.pos.distanceToSquared(s.player)>1680**2) {
          patrol=guard(s,aspect)
        }
        if(patrol){
          const eye=patrol.h.pos.clone().add(patrol.arm)
          const aim=s.player.clone()
          const forward=aim.clone().sub(eye).normalize()
          if(!jump && patrol.forward && time>prevTime){
            const turn=new Quaternion().setFromUnitVectors(patrol.forward,forward)
            patrol.forward.applyQuaternion(new Quaternion().rotateTowards(turn,2*s.dt)).normalize()
          }else if(!patrol.forward||jump)patrol.forward=forward
          const centre=eye.clone().addScaledVector(patrol.forward,Math.max(5,aim.distanceTo(eye)))
          pose={eye,centre,fov:45,title:'舰队警戒',h:patrol.h}
        }
      }
      if(!pose){
        pose=chase(s,aspect)
        if(mode!==1)pose.title='航程跟拍'
      }
    }
    if(group)patrol=null
    prevTime=time
    const {eye,centre}=pose
    // 用户主动环视或特写时把焦点移回座舱附近，放大后仍能沿机体中心转动。
    if(pose.jet&&pose.h===pose.jet){
      const focus=Math.max(smoothstep(1-zoom,0,.54),smoothstep(Math.hypot(turnX,turnY),0,.88))
      if(focus)centre.lerp(pose.jet.pos,focus)
    }
    const arm=eye.clone().sub(centre), distance=arm.length()
    let fov=pose.fov
    if(turnX||turnY||zoom!==1) {
      const az=Math.atan2(arm.x,arm.z)+turnX
      const el=clamp(Math.asin(clamp(arm.y/distance,-1,1))+turnY,-1.545,1.545)
      arm.set(Math.sin(az)*Math.cos(el),Math.sin(el),Math.cos(az)*Math.cos(el))
      const wanted=distance*zoom
      const actual=Math.max(pose.min||4,wanted)
      eye.copy(centre).addScaledVector(arm,actual)
      if(actual>wanted)fov=Math.max(18,radToDeg(2*Math.atan(Math.tan(degToRad(fov*.5))*wanted/actual)))
    }
    clearance(s,pose,frozen)
    c.up.copy(Y)
    c.position.copy(eye)
    c.lookAt(centre)
    c.fov=fov
    c.updateProjectionMatrix()
    c.updateMatrixWorld()
    return {h:pose.h,title:pose.title,jet:pose.jet}
  }
  return {select,turn,wheel,reset,view,pin}
}
