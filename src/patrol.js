import * as T from 'three/webgpu'
import { intersectShip } from './impact.js'
const V = (...a) => new T.Vector3(...a),
  Q = () => new T.Quaternion()
export function patrol(scene, ships, batches, colors, spin) {
  // 战斗画面在随编队公转的坐标系中计算；总览的相机抵消公转，回到地心参考系。
  const center = V(4000, -7600, -8900),
    axis = V(0, 7500, -7600).normalize(),
    rate = (Math.PI * 2) / 240
  const plane = new T.Group(),
    inverse = Q(),
    frame = Q()
  scene.add(plane)
  plane.visible = false
  const lanes = colors.map((color, n) => {
    let members = ships.filter((h) => h.n === n)
    let anchor = members.reduce((a, h) => a.add(h.pos), V()).divideScalar(members.length)
    let radial = anchor.clone().sub(center)
    let normal = axis
      .clone()
      .applyAxisAngle(radial.clone().normalize(), [0, -0.009, 0.009, -0.016, 0.016][n])
    let path = new T.Group()
    plane.add(path)
    let line = new T.Line(
      new T.BufferGeometry().setFromPoints(
        Array.from({ length: 257 }, (_, j) =>
          radial.clone().applyAxisAngle(normal, (j * Math.PI) / 128),
        ),
      ),
      new T.LineBasicMaterial({ color, transparent: true, opacity: 0.66 }),
    )
    path.add(line)
    let dot = new T.Mesh(new T.SphereGeometry(128, 16, 10), new T.MeshBasicMaterial({ color }))
    path.add(dot)
    let offset = V(),
      delta = V()
    for (let h of members) {
      h.home = h.pos.clone()
      h.staticHull = { pos: h.home, bounds: h.bounds, L: h.L }
      h.prevPos=h.home.clone()
      h.quat=Q()
      h.prevQuat=Q()
      h.vel=V()
      h.off=V()
      h.rate=V()
      // 局部矩阵只计算一次。保留原始实例用于图鉴、解体和重开。
      h.instances=h.parts.map(o=>{
        const m=o.m.clone(), e=m.elements
        e[12]-=h.home.x
        e[13]-=h.home.y
        e[14]-=h.home.z
        return [e,o.b.mesh.instanceMatrix.array,16*o.id]
      })
    }
    return { members, radial, normal, path, line, dot, anchor, offset, delta }
  })
  function shift(n, t, out) {
    let l = lanes[n]
    let phase =
      t * rate +
      (0.004 + n * 0.0019) * Math.sin(t * 0.082 + n * 0.28) -
      (0.004 + n * 0.0019) * Math.sin(n * 0.28)
    return out
      .copy(l.radial)
      .applyAxisAngle(l.normal, phase)
      .applyAxisAngle(axis, -t * rate)
      .sub(l.radial)
  }
  const transform=new T.Matrix4()
  function upload(actors=ships){
    // 刚体变换只在向 GPU 提交的那一帧更新。物理子步不用改写数万件装甲。
    for(const h of actors) if(h.alive) {
      let a=transform.makeRotationFromQuaternion(h.quat).elements
      const {x,y,z}=h.pos
      for(let item of h.instances) {
        let e=item[0], b=item[1], k=item[2]
        for(let i=0;i<12;i+=4) {
          const u=e[i],v=e[i+1],w=e[i+2]
          b[k+i]=a[0]*u+a[4]*v+a[8]*w
          b[k+i+1]=a[1]*u+a[5]*v+a[9]*w
          b[k+i+2]=a[2]*u+a[6]*v+a[10]*w
        }
        b[k+12]=a[0]*e[12]+a[4]*e[13]+a[8]*e[14]+x
        b[k+13]=a[1]*e[12]+a[5]*e[13]+a[9]*e[14]+y
        b[k+14]=a[2]*e[12]+a[6]*e[13]+a[10]*e[14]+z
      }
    }
    for(let b of batches){
      b.mesh.instanceMatrix.clearUpdateRanges()
      b.mesh.instanceMatrix.needsUpdate=true
    }
  }
  function begin(){
    for (const h of ships) if(h.alive) h.prevQuat.copy(h.quat)
  }
  function update(t,map=false,selected=0,dt=0,defer=false){
    inverse.setFromAxisAngle(axis, -t * rate)
    frame.copy(inverse).invert()
    for (let [n,l] of lanes.entries()){
      l.delta.copy(l.offset)
      shift(n,t,l.offset)
      l.delta.subVectors(l.offset,l.delta)
      for(const h of l.members) if(h.alive){
        h.prevPos.copy(h.pos)
        h.pos.copy(h.home).add(l.offset).add(h.off)
        if(dt>0) h.vel.subVectors(h.pos,h.prevPos).multiplyScalar(1/dt)
        else h.prevQuat.copy(h.quat)
      }
    }
    // 总览标记与舰位使用同一时刻的巡逻偏移。
    if(!defer) show(t,map,selected)
    if(!defer && !map) upload()
  }
  function show(t,map=false,selected=0){
    spin(t,inverse)
    scene.backgroundRotation.setFromQuaternion(inverse)
    plane.visible=map
    if(!map) return
    plane.position.copy(center)
    plane.quaternion.copy(inverse)
    for (let [n,l] of lanes.entries()) {
      l.dot.position.copy(l.radial).add(l.offset).applyQuaternion(frame)
      l.dot.scale.setScalar(n===selected?1.86:1)
      l.path.visible=l.members.some((h)=>h.alive)
      l.line.material.opacity=n===selected?1:.45
    }
  }
  function finish() {
    plane.visible = false
    spin(0)
    scene.backgroundRotation.set(0, 0, 0)
    for (let l of lanes) {
      l.offset.setScalar(0)
      l.delta.setScalar(0)
      for (let h of l.members) {
        h.pos.copy(h.home)
        h.prevPos.copy(h.home)
        h.prevQuat.identity()
        h.quat.identity()
        h.vel.setScalar(0)
        h.off.setScalar(0)
        h.rate.setScalar(0)
      }
    }
  }
  function predict(h, t, p) {
    let q = h.pos.clone()
    for(let i=0;i<3;i++){
      const dt=q.distanceTo(p)/1450
      // 只在冲刺起点解算一次。速度按有限的预测时间衰减，不能预知将来的规避指令。
      shift(h.n,t+dt,q).add(h.home).add(h.off).addScaledVector(h.rate,(1-Math.exp(-dt*1.08))/1.08)
    }
    return q
  }
  const start=V(), end=V(), relative=V(), inv=Q()
  function sweep(p,v,d) {
    let hits=[]
    for(const h of ships) if(h.alive) {
      if(h.prevPos.distanceToSquared(p)>(h.L+d+6)**2) continue
      // 起点与终点分别变换到前后两个舰体局部坐标系。渲染帧再慢也按物理子步扫过。
      start.subVectors(p,h.prevPos).applyQuaternion(inv.copy(h.prevQuat).invert()).add(h.home)
      end.copy(p).addScaledVector(v,d).sub(h.pos).applyQuaternion(inv.copy(h.quat).invert()).add(h.home)
      let len=relative.subVectors(end,start).length()
      if(len<1e-9) continue
      relative.divideScalar(len)
      let ev=intersectShip(h.staticHull,start,relative,len)
      if(!ev) continue
      ev.h=h
      ev.entry/=len
      ev.exit/=len
      ev.center=h.prevPos.clone().lerp(h.pos,ev.entry)
      ev.rotation=h.prevQuat.clone().slerp(h.quat,ev.entry)
      ev.offset=ev.center.clone().sub(h.home)
      ev.frame=new T.Matrix4().makeRotationFromQuaternion(ev.rotation)
      ev.frame.setPosition(h.home.clone().applyQuaternion(ev.rotation).negate().add(ev.center))
      ev.from.applyMatrix4(ev.frame)
      ev.to.applyMatrix4(ev.frame)
      ev.v.applyQuaternion(ev.rotation)
      ev.velocity=h.vel.clone()
      hits.push(ev)
    }
    return hits
  }
  function view(c, az, el, zoom) {
    let u = V(1, 0, 0),
      w = axis.clone().cross(u)
    c.position
      .copy(u)
      .multiplyScalar(Math.sin(az) * Math.cos(el))
      .addScaledVector(w, Math.cos(az) * Math.cos(el))
      .addScaledVector(axis, Math.sin(el))
      .applyQuaternion(inverse)
      .multiplyScalar(zoom)
      .add(center)
    c.up.copy(axis)
    c.lookAt(center)
    c.translateX(-zoom * 0.185)
    c.fov = 52
    c.updateProjectionMatrix()
    c.updateMatrixWorld()
  }
  const preview=lanes.map(()=>V())
  function project(t,actors){
    inverse.setFromAxisAngle(axis,-t*rate)
    show(t)
    for(let i=0;i<lanes.length;i++)shift(i,t,preview[i])
    for(const h of actors)if(h.alive)h.pos.copy(h.home).add(preview[h.n]).add(h.off)
    upload(actors)
  }
  return {begin, update, upload, show, finish, predict, sweep, view, lanes, center, project, shift }
}
