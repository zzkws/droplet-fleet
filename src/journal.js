// 回放只记自己的战斗。所有时间都是模拟秒，切出窗口、暂停和渲染帧率不会改变节奏。
// 碰撞与实际弹道保留原事件。舰艇和截击机另按固定上限采姿态，用于任意时间的空间取景。
export const phases=['standby','launch','climb','intercept','attack','break','return','land','lost','dead']
export const weapons=['lance','arc','plasma','screen','needle','fighter']
export const events=['alarm','launch','return','landed','lost','withdrawn','boost','near','flyby']
// 读写使用同一组 WDR01 上限。极长战局到达上限后仍记水滴、战果和破口。
export const limits=Object.freeze({path:130000,fleet:6100,jets:20100,hits:320,rounds:600000,cues:500000})

// 以真实模拟时间分段，保留首尾和每次命中前后的原始样点。
// 若只按奇偶删帧，连续变向会迅速挤掉较早的战斗，强制保存的末帧也会丢失。
function transition(a,b){
  return (a[7]===0)!==(b[7]===0)||a[8]!==b[8]||a[9]!==b[9]||a.length!==b.length
}
function compact(list,hits,player=false){
  const end=list.at(-1), spacing=2*end[0]/list.length
  const kept=[list[0]]
  let event=0, next=spacing
  // 长局第一次降采样后，也保留悬停、冲刺和形态切换两侧的样点。
  // 频繁点按时均匀选取切换点，保证压缩后仍能为新样点腾出空间。
  let edges=0,edge=0
  if(player)for(let i=1;i<list.length;i++)if(transition(list[i-1],list[i]))edges++
  const stride=Math.max(1,Math.ceil(edges*10/list.length))
  let saveNext=player&&transition(list[0],list[1])&&edge++%stride===0
  for(let i=1;i<list.length-1;i++){
    while(event<hits.length&&hits[event][0]<list[i-1][0])event++
    const save=saveNext
    saveNext=player&&transition(list[i],list[i+1])&&edge++%stride===0
    if(!save&&!saveNext&&list[i][0]+1e-8<next && !(hits[event]?.[0]<=list[i+1][0]))continue
    kept.push(list[i])
    next=list[i][0]+spacing
  }
  kept.push(end)
  return kept
}
export function journal(ships,combat,drive,powers,player,dir) {
  const ids=new Map(ships.map((h,i)=>[h,i]))
  let book, recording=false, priorFleet, priorWing, lastSample, priorForm, priorDash, priorAlarm
  let gap,wingGap,playerGap,lastX,lastY,lastZ,hitPending
  function begin(epoch,target) {
    book={version:1,created:Date.now(),epoch,done:false,best:0,duration:0,
      path:[],fleet:[],jets:[],hits:[],rounds:[],cues:[]}
    priorAlarm=[0,0,0,0,0]
    playerGap=1/120;gap=1/7;wingGap=1/24
    priorFleet=priorWing=lastSample=-100
    priorForm=priorDash=-1
    hitPending=false
    recording=true
    frame(0,0,target,true)
  }
  function shipFrame(t) {
    const q=new Int16Array(ships.length*7)
    let k=0
    for(const h of ships) {
      if(!h.alive){k+=7;continue}
      const {off,quat}=h
      q[k++]=Math.round(off.x*64)
      q[k++]=Math.round(off.y*64)
      q[k++]=Math.round(off.z*64)
      const scale=quat.w>=0?32767:-32767
      q[k++]=Math.round(quat.x*scale)
      q[k++]=Math.round(quat.y*scale)
      q[k++]=Math.round(quat.z*scale)
      q[k++]=1+(h.combat?2:0)+(h.evading?4:0)
    }
    book.fleet.push([t,q])
    priorFleet=t
  }
  function jetFrame(t) {
    const q=new Float32Array(combat.jets.length*9)
    let k=0
    for(const j of combat.jets){
      j.pos.toArray(q,k)
      j.quat.toArray(q,k+3)
      q[k+7]=j.thrust
      q[k+8]=j.alive?phases.indexOf(j.phase):9
      k+=9
    }
    book.jets.push([t,q])
    priorWing=t
  }
  function cue(t,kind,n=0,i=0) {
    if(!recording||book.cues.length>=limits.cues)return
    const code=events.indexOf(kind)
    if(code>=0)book.cues.push([t,code,n,i])
  }
  function frame(t,speed,target,force=false){
    if(!recording)return
    const priorTime=book.duration
    book.duration=t
    for(const f of combat.fleets) {
      if(f.stats.alarms!==priorAlarm[f.n]){
        priorAlarm[f.n]=f.stats.alarms
        cue(t,'alarm',f.n)
      }
    }
    const after=t-lastSample, boost=drive.run?1:0
    // 重置、转向和姿态切换不等下个采样时刻。
    const wings=powers.wings
    const extended=!!(wings[0].active||wings[1].active)
    const previous=book.path.at(-1)
    const id=target?.fighter?300+target.id:(ids.get(target)??-1)
    const changed=previous&&(hitPending||dir.x!==previous[4]||dir.y!==previous[5]||dir.z!==previous[6]||previous[7]!==speed||
      drive.form!==priorForm||boost!==priorDash||id!==previous[10]||extended!==(previous.length===19))
    if(after>1e-8 && (force || changed || extended ||
        after>=(speed>.1 ? playerGap-.00001:.15))){
      // 静止和匀速期间会跳采。补回起步或拐弯前的最后一步，避免水滴提前滑出。
      if(changed&&priorTime>lastSample+1e-8&&t>priorTime+1e-8){
        book.path.push([priorTime,lastX,lastY,lastZ,...previous.slice(4)])
      }
      const step=[t,player.x,player.y,player.z,dir.x,dir.y,dir.z,speed,drive.form,boost,id]
      if(extended){
        for(const w of wings){
          step.push(w.active?w.returning?2:1:0,w.pos.x,w.pos.y,w.pos.z)
        }
      }
      book.path.push(step)
      lastSample=t;priorForm=drive.form;priorDash=boost
    }
    hitPending=false
    lastX=player.x;lastY=player.y;lastZ=player.z
    if(t>priorFleet && (force||t-priorFleet>=gap-.0001))shipFrame(t)
    if(t>priorWing && (force||t-priorWing>=wingGap-.0001))jetFrame(t)
    // 只降低常规姿态密度，保留命中时刻、舰号和破口。
    if(book.fleet.length>=6000) {
      book.fleet=compact(book.fleet,book.hits)
      gap=Math.max(gap,t/3000)
    }
    if(book.jets.length>=20000){
      book.jets=compact(book.jets,book.hits)
      wingGap=Math.max(wingGap,t/10000)
    }
    if(book.path.length>=120000){
      book.path=compact(book.path,book.hits,true)
      playerGap=Math.max(playerGap,t/60000)
    }
  }
  function hit(ev,time,jetId,hull){
    if(!recording)return
    hitPending=true
    const index=ev.jet?300+jetId:ids.get(ev.h)
    const type=ev.jet?3:ev.source==='wing'?1:ev.source==='pulse'?2:ev.source==='prism'?4:0
    book.hits.push([time,index,type,ev.speed,ev.seed,
      ...ev.center.toArray(),...ev.rotation.toArray(),...ev.from.toArray(),...ev.to.toArray(),
      ...ev.v.toArray(),...ev.velocity.toArray(),(ev.tidal?1:0)|(ev.prism?2:0),...(hull?.rest||[])])
    // 同一步先检测舰体再检测截击机，实际接触时刻可能相反。同一时刻维持原序。
    const hits=book.hits, row=hits.at(-1)
    let i=hits.length-1
    while(i>0&&hits[i-1][0]>time){hits[i]=hits[i-1];i--}
    hits[i]=row
  }
  function shot(t,b,first) {
    if(!recording||book.rounds.length>=limits.rounds)return null
    const row=[t,b.n,weapons.indexOf(b.kind),first?1:0,...b.pos.toArray(),...b.dir.toArray(),b.life,-1,
      b.kind==='fighter'?300+(b.owner?.id??0):(ids.get(b.owner)??-1)]
    book.rounds.push(row)
    return row
  }
  function deflect(row,t,f){
    if(!recording||!row)return
    row[11]=t
    row.push(...f.pos.toArray(),...f.center.toArray(),...f.normal.toArray(),...f.rebound.toArray(),f.phase,f.trace,f.section)
  }
  function snapshot(t,best,target,done=false) {
    if(!book)return
    if(recording){
      frame(t,book.path.at(-1)?.[7]||0,target,true)
      book.best=best
      book.done=done
      if(done)recording=false
    }
    return book
  }
  return {begin,cue,frame,hit,shot,deflect,snapshot,stop(){recording=false},get current(){return book}}
}
