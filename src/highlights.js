import {airEvents} from './air-story.js'
// 从实际交战事件取景。所有时间来自本局，未发生的拦截、离舰和失联不会列出。
export function highlights(book,record,hasWing){
  const {hits,deflections}=record
  const events=[]
  const add=(key,t,title,label,lens,lead=.5,subject)=>{
    if(!Number.isFinite(t))return
    events.push({key,t,title,label,lens,subject,start:Math.max(0,t-lead)})
  }
  const alarm=book.cues.find(a=>a[1]===0)
  const air=airEvents(book,record)
  const jetLabel=e=>record.jets[e.jetId].name
  const catapult=air.launch[0], touchdown=air.land[0], fighter=air.down[0],loss=air.base[0]
  const first=hits[0],last=hits.at(-1)
  const plot=hasWing?4:0
  add('alarm',alarm?.[0],'全舰警报','联合舰阵',2,1)
  if(!alarm)add('start',0,'记录起点','舰队目击',0)
  if(first)add('breach',first.time,'初次贯穿',first.h.name,3,.56,first)
  if(catapult)add('air',catapult.time,'隼影离舰',jetLabel(catapult),plot,.85,catapult)
  if(deflections.length)add('proof',deflections[0][11],'火力命中','水滴无损',1,.48)
  if(fighter)add('interceptor',fighter.time,'截击机失联',jetLabel(fighter),plot,1.14,fighter)
  if(touchdown)add('return',touchdown.time,'战机回收',jetLabel(touchdown),plot,3.98,touchdown)
  if(loss)add('home',loss.time,'母舰失联',jetLabel(loss)+'　第'+loss.sortie+'次着舰后 '+(loss.time-loss.touchdown).toFixed(2)+' 秒',plot,loss.time-loss.touchdown+1.22,loss)
  const edge=hits.findIndex((e,i)=>i>=9&&e.time-hits[i-9].time<2.6)
  if(edge>=0)add('chain',hits[edge-9].time,'密集贯穿','十舰相继失联',0,.45)
  const burst=hits.find(e=>e.prism)
  if(burst)add('prism',burst.time,'折光爆发',burst.h.name,0,.53)
  const secondary=hits.find(e=>e.source==='wing'||e.tidal)
  if(secondary)add('secondary',secondary.time,secondary.tidal?'潮汐震荡':'分流合击',secondary.h.name,0,.71)
  for(const e of hits)if(e.h.i===0&&e!==first&&e!==last)
    add('flag'+e.h.n,e.time,'旗舰失联',e.h.name,3,.46,e)
  if(last&&last!==first)add('last',last.time,book.done?'最后一舰':'最后一击',last.h.name,0,.94)
  if(book.done)add('dark',book.duration+.44,'最后呼叫','联合指挥',0,1.12)
  return events.sort((a,b)=>a.t-b.t)
}
