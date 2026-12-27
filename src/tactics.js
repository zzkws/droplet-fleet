// 联合巡逻的随动坐标系内，各舰独立出动。所有距离、加速度及武器均为游戏参数。
import * as T from 'three/webgpu'
const V = (...p) => new T.Vector3(...p)
const { clamp, damp } = T.MathUtils
const doctrine = [
  ['层盾合围','纵深截击','分段掩护'],
  ['航母外屏','放飞截击','残部互保'],
  ['错列转舷','重炮齐射','散列反击'],
  ['双层交叉','扇面封锁','梯队接替'],
  ['双翼展开','侧翼包抄','游击散开'],
]
const flank=[0,-1,1,-1,1,0], deck=[0,1,-1,-1,1,2]
const speed=[15,20,30,43,56,23], response=[0.45,0.38,0.24,0.16,0.1,0.38]
const euler = new T.Euler(0,0,0,'YXZ'), u=V(), w=V()
function signal(n,id) {return ((n*977 + id*197 + 39) % 239) / 239}
function doctrineGoal(h, f, time) {
  const {n, row, ix:x, iy:y, k, i, goal:g, home, aft, swift}=h
  const spread = f.broken ? 1.14 : 1
  const towards = f.front, alt = f.altitude, lean = f.flank
  const outer = x !== 0, support = k===5
  const echelon = row%2===0?1:-1
  const s = f.pressure
  // 周期相位来自舰队指挥时钟，同一队的护航舰以编队为单位换位。
  const phase=(time-f.contactAt)*.38 + row*.63
  let bank=0, tilt=0, yaw=0
  if(n===0) {
    // 后排中轴升降形成纵深，外圈向中间合拢，轮换前方的承压面。
    if(outer){
      g.set(-x*(33+s*19)+lean*14, y*(20+9*Math.sin(phase))+alt*16, towards*(53+12*Math.cos(phase)+y*12))
      yaw=x*(.23+s*.12)*towards
      bank=x*y*.16
    } else {
      g.set(echelon*(7+row*1.2),y?25:18*echelon, y?31*towards:-16*towards)
      yaw=.075*echelon
    }
  } else if(n===1) {
    // 飞行甲板保持水平且退到外圈之后。护航舰张开一条上下交错的起降走廊。
    if (k<=1) g.set(lean*-13, -9+row*1.15, -towards*(38+s*25))
    else if(outer) {
      g.set(x*(32+21*Math.sin(phase))+lean*36,y*(24+17*Math.cos(phase))+alt*30,towards*(55+19*echelon+y*10))
      yaw= -.45*towards
      tilt=y*.09
      bank=x*y*.24
    } else g.set(-18*echelon,21,24*towards)
  } else if(n===2){
    // 同列错开露出整条炮舷。前后波轮流转舷，重舰不会像轻舰一样大幅翻滚。
    const turn = Math.sin(phase*.71)+.35*lean
    g.set(echelon*(outer?36:26)+lean*12, (outer?y:1)*(10+echelon*19), towards*(outer?x*35+16:-16))
    yaw = (outer?.39:.18) * echelon + .17*turn
    bank = .19*echelon*towards
    tilt= .08*echelon
  } else if(n===3) {
    // 上下两层护航分舰队轮替压前，纵向拉开反向交叉射界。
    const beat=Math.sin(phase*.89)
    g.set(outer?-x*(36-20*beat):lean*14, outer?y*(-30+14*x*beat)+alt*19:y?31:-9, towards*(outer?y*46+13+24*beat:-22*echelon))
    yaw=outer?x*y*.41:.13
    bank=outer?y*.2:0
    tilt=-y*.095
  } else {
    // 快舰沿原有弧线两翼前出，跟随水滴横向位置改变钩形开口。
    const hook = .5+.5*Math.sin(phase*.83+x*.8)
    g.set(outer ? x*(52-68*hook)+lean*(28+24*s):lean*23,outer?y*(26+22*hook):y?33:14*echelon,towards*(outer?49+23*s+21*hook:-11))
    yaw=outer?x*(.35+.32*hook)*towards:.13*echelon
    bank=outer? -x*(.27+.18*hook):.04
    tilt=outer?-.13*y:0
  }
  if(support) {
    g.set(x*9-lean*22,y?y*12:-10,-towards*49)
    yaw=.1*lean; bank=tilt=0
  }
  if(f.broken) {
    g.x+=x*23+aft*12
    g.y+=Math.sign(y)*19+echelon*7
    g.z-=towards*15
    bank+=aft*.09
  }
  g.multiplyScalar(spread)
  if(h.deckFixed) yaw=bank=tilt=0
  h.angles.set(bank,yaw,tilt)
}
// 舰队调度、制导与射击解耦。阵形与规避都进入同一刚体变换及扫掠碰撞。
export function createTactics(ships) {
  const fleets = Array.from({length:5},(_,n)=>({
    n, members:ships.filter(h=>h.n===n), origin:V(), stats:{},
  }))
  for(const f of fleets) {
    for(const h of f.members){
      const row=Math.floor(h.i/6), j=h.i%6
      Object.assign(h,{
        row, ix:flank[j],iy:deck[j],aft:(h.i+h.n)%2?1:-1, swift: h.k===3||h.k===4,
        deckFixed:h.n===1&&h.k<2,
        response:response[h.k]+.035*row+.15*signal(h.n,h.i),
        off:V(), rate:V(), goal:V(), angles:V(), bank:V(), dodge:V(),
        dodgeStart:-10, dodgeEnd:-10, nextEvasion:0,
      })
    }
  }
  function reset(){
    for(const f of fleets){
      Object.assign(f,{active:false,contactAt:1e6,nearest:Infinity,front:1,altitude:0,flank:0,
        pressure:0,state:'巡逻',broken:false,close:0,evasive:0,count:f.members.length,lastSight:-100, frontSign:1, relay:Infinity})
      Object.assign(f.stats,{alarms:0, dodges:0, maxMove:0, shots:0, closest:Infinity})
      for(const h of f.members){
        for(let a of [h.off,h.rate,h.goal,h.angles,h.bank,h.dodge]) a.setScalar(0)
        h.quat.identity()
        h.dodgeStart=h.dodgeEnd=-10
        h.nextEvasion=0
        h.combat=h.evading=false
      }
    }
  }
  reset()
  function step(dt, time, p, velocity, dir) {
    for(const f of fleets) {
      let closest=Infinity, nearest, count=0, threatened=0
      for (const h of f.members) if(h.alive){
        const d=h.pos.distanceToSquared(p)
        if(d<closest) { closest=d;nearest=h }
        if(d<420*420) threatened++
        count++
      }
      f.nearest=Math.sqrt(closest)
      f.closest=nearest
      f.close=threatened
      f.count=count
      if(!count) {f.active=false;f.state='失联';f.evasive=0;continue}
      const {n}=f
      const head=f.members[0]
      f.broken = !head.alive || count<=24
      f.stats.closest=Math.min(f.stats.closest,f.nearest)
      const direct = f.nearest < [1100,1220,1330,1620,1470][n] && time>=[.16,.44,.67,1.04,1.3][n]
      if(direct || (time>=f.relay && f.nearest<2530)) f.lastSight=time
      if(!f.active && time-f.lastSight < 1) {
        f.active=true; f.contactAt=time; f.stats.alarms++
        for(const a of fleets) if(a!==f&&!a.active) a.relay=Math.min(a.relay,time+.47+a.n*.28)
      }
      if(f.active && time-f.lastSight>4.8){ f.active=false;f.relay=Infinity }
      if(f.active) {
        // 以仍在战斗的近舰为参照物，避免旗舰损失后阵形失效。
        const source=head.alive ? head : nearest
        f.origin.copy(source.pos).sub(source.off)
        const dz=p.z-f.origin.z
        if(Math.abs(dz)>85) f.frontSign=Math.sign(dz)
        f.front=damp(f.front,f.frontSign,1.9,dt)
        f.altitude=damp(f.altitude,clamp((p.y-f.origin.y)/280,-1,1),1.6,dt)
        f.flank=damp(f.flank,clamp((p.x-f.origin.x)/390,-1,1),1.9,dt)
        f.pressure=damp(f.pressure,clamp(1-f.nearest/630,0,1),2.4,dt)
      }
      f.evasive=0
      for(const h of f.members) if(h.alive){
        const age=time-f.contactAt
        // 初始直穿的极短窗口。深处中轴舰要等指挥信号沿队列传到。
        const delay=(n===0 && h.i%6===0 ? Math.max(h.response, .5+h.row*.161) : h.response)
        if(!f.active && !h.combat && h.off.lengthSq()+h.rate.lengthSq()<.000001 && h.bank.lengthSq()<1e-7) continue
        h.combat=f.active && age>=delay
        if(h.combat) {
          doctrineGoal(h,f,time)
          if(time>=h.nextEvasion) {
            u.subVectors(p,h.pos)
            const dist2=u.lengthSq()
            if(dist2<545**2){
              const vel2=velocity.lengthSq()
              const approach = vel2>3600? clamp(-u.dot(velocity)/vel2,0,.57) : 0
              let projected = w.copy(u).addScaledVector(velocity,approach)
              const threat = projected.lengthSq()<(h.L*.26+34)**2 && approach>0 || dist2<(104+h.L*.44)**2 ||
                (dist2<295**2 && -u.dot(dir)>.985*Math.sqrt(dist2))
              if(threat) {
                // 规避是一次承诺动作，有起动延迟与恢复期，不能逐帧读玩家的转向。
                const side = Math.abs(projected.x)>5?-Math.sign(projected.x):h.ix||h.aft
                const top = Math.abs(projected.y)>4?-Math.sign(projected.y):Math.sign(h.iy)||h.aft
                const away = Math.abs(projected.z)>10 ? -Math.sign(projected.z):-f.frontSign
                const amount = [.52,.62,.82,1,1.18,.72][h.k]
                if(n===0) h.dodge.set(9*side,31*top,15*away)
                if(n===1) h.dodge.set(27*side, h.deckFixed?5*top:23*top,28*away)
                if(n===2) h.dodge.set(38*side,12*top,13*away)
                if(n===3) h.dodge.set(14*side,29*top,22*away)
                if(n===4) h.dodge.set(34*side,21*top,24*away)
                h.dodge.multiplyScalar(amount)
                h.dodgeStart=time+.035+response[h.k]*.25
                h.dodgeEnd=h.dodgeStart+1.18+signal(n,h.i)*.48
                h.nextEvasion=h.dodgeEnd+1.34+signal(n,h.i)*1.1
                f.stats.dodges++
              }
            }
          }
        } else { h.goal.setScalar(0); h.angles.setScalar(0) }
        h.evading=h.combat&&time>h.dodgeStart&&time<h.dodgeEnd
        if(h.evading){
          f.evasive++
          const blend=Math.min(1,(time-h.dodgeStart)*6,(h.dodgeEnd-time)*2.9)
          h.goal.addScaledVector(h.dodge, blend)
          if(!h.deckFixed){
            h.angles.x+=Math.sign(h.dodge.y)*blend*(h.swift?.42:.18)
            h.angles.z+=Math.sign(h.dodge.y)*blend*.13
            h.angles.y+=Math.sign(h.dodge.x)*blend*.19
          }
        }
        const max=speed[h.k]*(h.evading?1.82:1)*(n===4?1.13:1)
        u.subVectors(h.goal,h.off).multiplyScalar(h.evading?3.4:1.6).clampLength(0,max)
        h.rate.lerp(u, 1-Math.exp(-dt*(h.evading?7.1:3.6)))
        h.off.addScaledVector(h.rate,dt)
        h.bank.lerp(h.angles,1-Math.exp(-dt*(h.swift?2.5:1.2)))
        if(!h.deckFixed) h.quat.setFromEuler(euler.set(h.bank.x,h.bank.y,h.bank.z))
        f.stats.maxMove=Math.max(f.stats.maxMove,h.off.lengthSq())
      }
      f.state= !f.active?'巡逻':time-f.contactAt<.55?'发现水滴':doctrine[n][f.broken?2:threatened||n===1?1:0]
    }
  }
  return {step,reset,fleets}
}
