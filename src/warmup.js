// 首次进入游戏前为不同材质生成着色程序。只在不可见的画布预热，不更新玩家、计时、积分或存档。
import * as T from 'three/webgpu'
export async function warmup(r,s,c,orbit,combat,effects,ships,restore){
  const p=new T.Vector3(), v=new T.Vector3(0,0,-1)
  const prev=r.domElement.style.visibility
  r.domElement.style.visibility='hidden'
  const h=ships[0]
  const camera=c.position.clone()
  const quat=c.quaternion.clone()
  try{
    c.position.set(95,98,-201)
    c.lookAt(h.home)
    c.updateProjectionMatrix()
    c.updateMatrixWorld()
    const ev=orbit.sweep(p,v,650).find(e=>e.h===h)
    if(ev){
      ev.speed=1450
      h.alive=false
      effects.start(ev)
      effects.jet({length:17.4, pos:ev.center, contact:ev.center, vel:p, quat:ev.rotation},v)
      effects.step(.222,true)
    }
    for(let j=1;j<=18;j++){
      combat.move(.08,j*.08,0,p,v,0,true)
      combat.advance(.08)
    }
    orbit.upload()
    combat.draw(.08,1.44,c,1)
    effects.draw(c,1)
    s.updateMatrixWorld(true)
    // 首次常规提交同时初始化天球的等距柱状投影采样。
    r.render(s,c)
    // 让压缩残骸用的管线也在主菜单前就绪，避免第一次断面冷却时阻塞飞行。
    if(ev){
      effects.step(4.2,true)
      effects.draw(c,1)
      r.render(s,c)
    }
  } finally {
    h.alive=true
    orbit.finish()
    combat.reset()
    effects.clear()
    restore()
    c.position.copy(camera)
    c.quaternion.copy(quat)
    c.updateMatrixWorld()
    r.domElement.style.visibility=prev
  }
}
