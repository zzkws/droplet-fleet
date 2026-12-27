// 实战增量读战报，回放一次读完。所有战损均按事件时刻生效，音源按原速播放。
import command from '../assets/radio/cues.json'
import fleet from '../assets/radio/fleet.json'
import {radioView} from './radio-view.js'
const voices={...command,...fleet}
const codes=['cn','us','ru','uk','fr']
const labels=['中方','美方','俄方','英方','法方']
const toll={10:'ten',50:'fifty',100:'hundred',151:'half',200:'two',250:'fiftyLeft',290:'tenLeft',299:'oneLeft'}
const cries=['breach','air','seal','power','cut','mayday','fire','abandon','debris','last']
const direction=(a,b)=>a[18]*b[18]+a[19]*b[19]+a[20]*b[20]

export function radioScore(audio,node,ships=[]) {
  const render=radioView(node), list=[], pending=[], live=[], seen=new Set(), last=new Map()
  const losses=[], flags=[], totals=[], airborne=new Set()
  let p,q,r,pointer,prior,straight,carrierCount,gate
  function hush(){
    live.length=pending.length=0
    gate=0
    last.clear()
    render(live)
    audio.stopVoice()
  }
  function clear(){
    hush()
    list.length=flags.length=totals.length=0
    seen.clear()
    airborne.clear()
    p=q=r=pointer=straight=0
    prior=null
    carrierCount=ships.filter(h=>h.k===1||h.k===0&&h.n===1).length
    for(let n=0;n<5;n++)losses[n]=[]
  }
  clear()
  function add(name,time,priority=3,options={}){
    if(!voices[name])return
    if(options.once){
      if(seen.has(name))return
      seen.add(name)
    }
    const speaker=name in command||name.startsWith('hq_')?'hq':name.slice(0,3)
    const country=speaker.slice(0,2),n=codes.indexOf(country)
    const label=n<0?'联合指挥':labels[n]+' · '+(options.role||(speaker.endsWith('0')?'损管':'指挥'))
    list.push({name,time,priority,n,speaker,country,label,text:voices[name].text,...options})
  }
  function hit(a) {
    const [t,id,type]=a
    if(id>=300){
      add('us0_jet',t+.07,6,{role:'隼影',once:true})
      return
    }
    const n=Math.floor(id/60), code=codes[n], k=ships[id]?.k??(id%60===0?0:3)
    const lost=losses[n].push(t), all=totals.push(t)
    const crew=(key,delay,prio,opts)=>add(code+'0_'+key,t+delay,prio,opts)
    const call=(key,delay,prio,opts)=>add(code+'1_'+key,t+delay,prio,opts)
    const fast=t-losses[n][lost-3]<1.2
    const crossed=prior&&direction(a,prior)<-.55&&t-prior[0]<5
    if(type===0){
      straight=prior&&direction(a,prior)>.96&&t-prior[0]<=.7?straight+1:1
      prior=a
      if(straight===10)add('line',t+.08,5,{once:true})
      if(crossed)call('return',.12,5)
    }
    // 旗舰的最后一声、护航舰点名、联合战损确认、临时接管分开调度。
    if(k===0){
      const count=flags.push(t)
      crew(['breach','power','cut','mayday','air'][n],.02,8,{role:'旗舰'})
      call('flag',.58,9,{role:'护航'})
      add('hq_loss_'+code,t+1.95,9)
      if(count===1)add('loss',t+1.18,4)
      if(count>1)add('hq_'+['','','second','third','fourth','fifth'][count],t+3.68,8,{flags:count})
      call('gone',3.35,6,{role:'护航'})
      call('leader',5.2,7,{role:'接替'})
      if(count===5)add('hq_relay',t+5.65,8)
    }else{
      if(k===1){
        crew('fire',.025,6,{role:'航母'})
        call('carrier',.48,7)
        call('carrierLost',2.3,5,{role:'护航'})
      }else{
        if(k===2)call('cruiser',.44,5)
        if(k===5)call('support',.32,6)
        if(lost===1||!fast||lost%3===0){
          const key=cries[(lost-1+n*3)%cries.length]
          crew(n===1&&key==='fire'?'seal':key,.04,lost===1?6:3)
        }
      }
    }
    if((k===1||k===0&&n===1)&&--carrierCount===0)add('hq_carriers',t+1.15,7)
    if(type===1){
      crew('again',.08,5)
      call('split',.46,6)
    }
    if(type===2||a[24])crew('pulse',.05,6)
    if(fast&&lost%3===0)call('burst',.1,5)
    if(lost%9===3)call('watch',.33,4)
    if(lost%12===6)call('recover',.82,4)
    if(lost%16===8)call('quiet',1.25,4)
    if(a[3]>1200)call('speed',.2,3,{once:true})
    if(lost===31)call('half',.1,7)
    if(lost===50)call('ships',.06,7,{exact:50})
    if(lost===54)call('thin',.08,6)
    if(lost===57)call('final',.04,7)
    if(lost===59)call('alone',.035,8,{exact:59})
    if(lost===60)add('hq_out_'+code,t+.24,8)
    if(toll[all])add('hq_'+toll[all],t+.12,all>=250?8:7,{total:all})
  }
  function read(b,final=false){
    if(!b)return
    const size=list.length
    while(p<b.cues.length){
      const [t,kind,n,id]=b.cues[p++]
      if(kind===0){
        add('contact',t+.025,6,{once:true})
        add(codes[n]+'1_alarm',t+.1,3,{once:true})
      }else if(kind===1){
        airborne.add(id)
        add('us1_fly',t+.05,4,{once:true})
        add('launch',t+.58,3,{once:true})
      }else if(kind===2)add('us1_home',t+.06,4,{once:true})
      else if(kind===3||kind===5)airborne.delete(id)
      else if(kind===4&&airborne.delete(id)){
        add('us0_lost',t+.18,7,{role:'隼影',once:true})
        add('hq_jets',t+1.6,6,{once:true})
      }
    }
    while(q<b.hits.length)hit(b.hits[q++])
    // 弹丸命中时刻回填到发射记录。只扫描仍在飞行的区间，保证回放与实战判据相同。
    const first=[Infinity,Infinity,Infinity,Infinity,Infinity]
    for(let i=r;i<b.rounds.length;i++){
      const [t,n,weapon,,,,,,,,,impact]=b.rounds[i]
      if(weapon!==5)add(codes[n]+'1_ready',t,2,{once:true})
      if(impact>=0)first[n]=Math.min(first[n],impact)
    }
    while(r<b.rounds.length&&b.rounds[r][0]+b.rounds[r][10]<b.duration)r++
    if(Math.min(...first)<Infinity)add('immune',Math.min(...first)+.075,6,{once:true})
    first.forEach((t,n)=>{if(t<Infinity)add(codes[n]+'1_immune',t+.22,5,{once:true})})
    if(final&&b.done)add('silence',b.duration+.44,10,{once:true})
    if(size!==list.length)list.push(...list.splice(pointer).sort((a,b)=>a.time-b.time))
  }
  function seek(t){
    hush()
    pointer=0
    while(pointer<list.length&&list[pointer].time<t)pointer++
  }
  function expired(c,t,now){
    if(c.name==='silence')return false
    if(t-c.time>(c.priority>=7?3.4:c.priority>=5?1.65:.95))return true
    if(c.n>=0&&losses[c.n][59]<=t)return true
    if(c.flags&&flags[c.flags]<=t)return true
    if(c.exact&&losses[c.n][c.exact]<=t)return true
    if(c.total&&totals[c.total+(c.total<250?8:0)]<=t)return true
    return now-(last.get(c.name)??-Infinity)<(c.priority>=6?5800:9500)
  }
  function update(t){
    const now=performance.now()
    for(let i=live.length-1;i>=0;i--){
      const c=live[i]
      if(c.n>=0&&losses[c.n][59]<=t)audio.stopVoice(c.name)
      else if(now<c.until)continue
      live.splice(i,1)
    }
    while(pointer<list.length&&list[pointer].time<=t+.00001){
      const item=list[pointer++]
      if(item.name==='silence')hush()
      pending.push(item)
    }
    if(now>=gate&&pending.length){
      pending.sort((a,b)=>b.priority-a.priority||a.time-b.time)
      for(let i=0;i<pending.length;){
        const c=pending[i]
        if(expired(c,t,now)){pending.splice(i,1);continue}
        let old=live.find(a=>a.speaker===c.speaker)
        if(!old&&live.length===3)old=live.reduce((a,b)=>a.priority<=b.priority?a:b)
        if(old){
          if(c.priority<=old.priority||now-old.start<540){i++;continue}
          audio.stopVoice(old.name)
          live.splice(live.indexOf(old),1)
        }
        const v=voices[c.name]
        pending.splice(i,1)
        live.push({...c,start:now,until:now+Math.max(1230,v.durationMs+110)})
        last.set(c.name,now)
        audio.voice(c.name,c.priority)
        gate=now+(c.priority>=7?320:440)
        break
      }
    }
    render(live)
  }
  return {clear,read,seek,update,hush,get current(){return live.at(-1)?.name||''}}
}
