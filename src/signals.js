// 接收各舰队实际发生的事件。五个国家的首次命中各自占一个位置，收到回执后才销号。
const stations = ['昆仑','远星','极昼','王冠','晨曦']
const hit = [
  '脉冲矛命中。目标外壳完好。',
  '电弧炮命中。目标状态不变。',
  '重离子炮命中，未能穿透。',
  '拦截弹命中。目标航向不变。',
  '束针炮命中，未造成损伤。',
]
const lost=['前阵接管指挥，分段掩护。','掩护余下甲板，保持回收通道。','各重舰散开，自主反击。','后备梯队接管射界。','脱离主轴，各翼自行机动。']
const action=['中轴抬升，外圈合拢。','护航编队前出，清空起降走廊。','重舰转舷，炮列就绪。','上下梯队展开交叉火力。','双翼前出，尝试侧向拦截。']
export function createSignals(colors,audio){
  const hud=globalThis.document?.getElementById?.('hud')
  if(!hud)return {update(){},reset(){}}
  const el=document.createElement('aside')
  hud.append(el)
  el.id='signals'
  el.setAttribute('aria-live','polite')
  let active,hold,start,alarm
  const delivered=new Set(), waiting=new Map()
  function reset(){
    el.hidden=true
    delivered.clear()
    waiting.clear()
    active=null
    hold=start=0
    alarm=-4
  }
  reset()
  function update(time,fleets,stats,tracking){
    let any=false
    function post(id,n,label,message,rank,lag=0,lifetime=4){
      if(delivered.has(id)||waiting.has(id))return
      waiting.set(id,{id,n,label,message,rank,time:time+lag,expires:time+lag+lifetime})
    }
    for(let f of fleets){
      const {n,members}=f
      const num=f.stats.alarms
      if(!f.count){
        post('lost'+n,n,'全队失联',stations[n]+'编队信号消失。',9,0,8)
        continue
      }
      any||=f.active
      if(f.active && time-f.contactAt<.27) {
        if(time-alarm>3.6){
          audio.play('alarm',.8)
          alarm=time
        }
        post('contact'+n+'-'+num,n,'接触警报',action[n],1,0,1.7)
      }
      if(f.stats.hits)post('hit'+n,n,'命中无效',hit[n],4,0,20)
      if(!members[0].alive) post('flag'+n,n,'旗舰失联',lost[n],7,.16,8)
      if(f.evasive>0&&f.close>0&&f.nearest<170)
        post('escape'+n,n,'紧急规避','目标进入近距。机动舰脱离冲撞线。',3,0,1.2)
    }
    if(stats.launches)post('flight',1,'拦截升空','首批隼影已弹射，开始拦截。',5,0,4.6)
    if(stats.airHits)post('air',1,'截击报告','机炮命中，目标仍然完好。',tracking?6:4,0,13)
    if(stats.returns)post('return',1,'返航指令','首批隼影结束拦截，开始返航。',5,0,6)
    if(stats.landed)post('landed',1,'回收确认','首架隼影已回到甲板，开始补给。',3,0,4)
    if(stats.kills)post('ram',1,'截击机损失','机体遭到直接撞击。',6,0,3.2)
    let next
    for(const q of waiting.values()){
      if(time>q.expires || (!fleets[q.n].count && q.rank<9) || (!fleets[q.n].active && q.rank<7)){
        waiting.delete(q.id)
        delivered.add(q.id)
      }else if(time>=q.time && (!next||next.rank<q.rank))next=q
    }
    if(active && ((!any&&active.rank<7)||(!fleets[active.n].count && active.rank<9))){
      active=null
      hold=0
    }
    if(next&&(time>=hold||next.rank>=7&&time>start+.61)){
      const {id,n,label,message,rank}=next
      delivered.add(id)
      waiting.delete(id)
      active=next
      start=time
      hold=start+(rank>=7?2.02:rank===1?1.56:1.88)
      el.style.setProperty('--signal','#'+colors[n].toString(16).padStart(6,'0'))
      el.innerHTML='<span>'+stations[n]+'编队　 /　 '+label+'</span><div>'+message+'</div>'
    }
    el.hidden=!active||time>hold
    if(!el.hidden)el.style.opacity=Math.max(0,Math.min(1,(time-start)*9,(hold-time)*5)).toString()
  }
  return {update,reset}
}
