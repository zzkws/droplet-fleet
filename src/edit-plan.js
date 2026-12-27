// 时间始终沿原始记录向前。预排独立的机位与倍率，不跳过战斗时间或重演事件。
import {airEvents} from './air-story.js'
import {groupHits} from './replay-director.js'

export function playPlan(book,record){
  const {hits,deflections}=record
  const first=hits[0]?.time??Infinity
  const last=book.done?hits.at(-1)?.time??Infinity:Infinity
  const stop=book.duration+(book.done?4.5:.42)
  const air=airEvents(book,record),down=air.down[0]
  const launch=air.launch.find(a=>a.jetId===down?.jetId)||air.launch[0]
  const deflect=deflections[0]?.[11]??Infinity
  const groups=groupHits(hits,book.done)
  const edges=groups.flatMap(g=>[g.cue,g.out]).filter(t=>t>0&&t<stop)
  const clips=[]
  const add=(start,end,lens,rate,subject)=>{
    if(!(end>start))return
    clips.push({start,end,lens,rate,subject})
    clips.sort((a,b)=>a.start-b.start)
    return true
  }
  // 已排的高优先级镜头不被撕开。新镜头必须包括事件本身，能留足前后景才使用。
  // 若露出的舰队目击机位过短，尽量延展到相邻机位或同一组贯穿的真实切点。
  function place(t,head,tail,lens,rate,subject,before=.09,after=.32){
    if(!Number.isFinite(t)||t>=stop)return false
    const left=clips.findLast(a=>a.start<=t),right=clips.find(a=>a.start>t)
    const lo=left?.end??0,hi=right?.start??stop
    if(t-lo<Math.min(t,before)||hi-t<Math.min(stop-t,after))return false
    const reach=lens===3?.88:head+.68
    const hold=lens===3?1.61:subject?.kind==='down'?1.12:subject?.kind==='base'?1.57:
      subject?.kind==='land'?.64:tail+.68
    let a=Math.max(lo,t-head),b=Math.min(hi,t+tail)
    const cutIn=edges.findLast(q=>q<=a&&q>=lo)??lo
    const cutOut=edges.find(q=>q>=b&&q<=hi)??hi
    if(a-cutIn<.68&&t-cutIn<=reach)a=cutIn
    if(cutOut-b<.68&&cutOut-t<=hold)b=cutOut
    if(a-lo<.76&&t-lo<=reach)a=lo
    if(hi-b<.76&&hi-t<=hold)b=hi
    if(a>t||b<=t||(a>lo&&a-lo<.68)||(hi>b&&hi-b<.68))return false
    if(b-a<rate*1.08&&(a>0||b<stop))return false
    return add(a,b,lens,rate,subject)
  }
  if(Number.isFinite(last))add(Math.max(0,last-.95),stop,0,0)
  const opening=Math.min(.94,first*.635,deflect*.64,Math.max(.22,(launch?.time??Infinity)*.48))
  if(opening>.14&&book.duration>.82&&opening+.62<(clips[0]?.start??stop))
    add(0,opening,2,Math.max(.125,opening/2.03))
  if(down)place(down.time,1.37,1.10,4,0,down,.14,.18)
  // 留在水滴旁，亲眼看到拦截弹接触、弹开。只对应本局确实命中的一发。
  const flags=hits.filter(h=>h.h.i===0&&h.time!==last)
  const nextFlag=flags.find(h=>h.time>deflect+.61)
  place(deflect,.18,Math.min(2.23,(nextFlag?.time??Infinity)-deflect-.26),1,.5,null,.06,.29)
  // 首次出动早于首次贯穿时，先留一个完整的弹射镜头。后面再找一次真实交会。
  const airStart=clips.find(a=>a.start===0&&a.lens===2)?.end??0
  const earlyEnd=Math.min(first-.16,launch?.time+1.58)
  const early=launch&&launch.time>airStart+.04&&launch.time<airStart+.71&&launch.time+.15<earlyEnd&&
    earlyEnd-airStart>=.37&&earlyEnd<=(clips.find(a=>a.start>=airStart)?.start??stop)
  if(early)add(airStart,earlyEnd,4,Math.min(.44,(earlyEnd-airStart)/1.9),launch)
  if(first<Infinity&&first<last){
    const beforeLaunch=launch&&launch.time<first-.32
    const a=beforeLaunch?.19:Math.min(first,.51)
    const b=Math.min(.61,(flags.find(h=>h.time>first)?.time??Infinity)-first-.23)
    place(first,a,b,0,0,null,.07,.16)
  }
  if(launch&&!early)place(launch.time,.29,1.58,4,.34,launch,.04,.16)
  for(let i=0;i<flags.length;i++){
    const h=flags[i]
    const end=Math.min(.78,(flags[i+1]?.time??Infinity)-h.time-.21)
    if(end>.3)place(h.time,.24,end,3,.34,h,.065,.27)
  }
  const lost=air.base[0]
  if(lost)place(lost.time,lost.time-lost.touchdown+.92,1.18,4,.5,lost,lost.time-lost.touchdown+.15,.44)
  for(const a of air.land)if(place(a.time,3.97,.18,4,1,a,1.05,.09))break
  for(const e of air.down.slice(1))place(e.time,.71,.86,4,0,e,.25,.27)
  // 没有击落时，从真实航迹中挑一次近距交会，避免将撤出误报为战损。
  if(!down&&launch){
    const approach=deflections.filter(a=>a[12]>=300&&a[11]>deflect+2.8&&a[11]<deflect+9)
    const shots=book.rounds.filter(a=>a[2]===5&&a[0]>6&&a[0]<12)
    for(const row of [...approach,...shots]){
      const t=row[11]>=0?row[11]:row[0],jetId=row[12]-300
      const pilot=record.jets[jetId]
      if(!pilot||!air.launch.some(e=>e.jetId===jetId&&e.time<t))continue
      if(record.slot[record.ships.indexOf(pilot.base)]?.time<t+1.67)continue
      if(place(t,1.12,.77,4,.65,{kind:'attack',time:t,jetId},.54,.53))break
    }
  }
  // 战区全景跟随已有的目击组起止，不能被技能命中切成几帧短闪。
  let past=-1
  for(let i=28;i<hits.length-8;i+=43){
    const t=hits[i].time
    if(t<Math.max(14,past+9))continue
    const g=groups.find(g=>g.cue<=t&&g.out>t)
    if(g&&place(t,t-g.cue,g.out-t,2,1,null,.16,.24))past=t
  }
  for(let i=41;i<hits.length-4;i+=47){
    const h=hits[i]
    if(h.time>10)place(h.time,.19,.77,3,.38,h,.10,.45)
  }
  // 分流和震荡一局可触发上百次。保留第一次有清晰视线的例子，之后间隔至少 15 秒。
  const shown=new Map()
  for(const e of hits){
    const type=e.tidal?'pulse':e.source==='wing'?'wing':null
    if(!type||e.time<(shown.get(type)??-Infinity)+15)continue
    if(place(e.time,.33,1.12,0,.57,null,.13,.52))shown.set(type,e.time)
  }
  const selection=[]
  let at=0
  for(const clip of clips){
    if(at<clip.start)selection.push({start:at,lens:0,rate:1})
    selection.push(clip)
    at=clip.end
  }
  if(at<stop||!selection.length)selection.push({start:at,lens:0,rate:1})
  return function atTime(t){
    let lo=0,hi=selection.length
    while(lo<hi){const m=(lo+hi)>>>1;if(selection[m].start<=t)lo=m+1;else hi=m}
    return selection[Math.max(0,lo-1)]
  }
}
