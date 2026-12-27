import {playPlan} from './edit-plan.js'
import {longTake,trackingRate} from './long-take.js'
import {createClip} from './clip.js'
import {highlights} from './highlights.js'
import {radioScore} from './radio-score.js'
import styles from './review.txt'
import {nextOf} from './pose.js'
import {projector} from './projector.js'
import {createReplayTrace} from './replay-trace.js'
const $=id=>document.getElementById(id)
const clock=t=>String(Math.floor(t/60)).padStart(2,'0')+'∶'+String(Math.floor(t%60)).padStart(2,'0')+'.'+Math.floor((t%1)*10)
const buttons=['舰队目击','水滴跟飞','战区全景','破口特写','隼影随行','连续远景']
const movie=buttons.length-1
const names=['中','美','俄','英','法']
const colors=['#ff8776','#7ed7ff','#ffbe59','#cfb1ff','#79ffdf']
const rates=[0,.125,.25,.5,1,2,4]
function markup(){
  return '<header><small>战役回放　/　五国联合防线</small><div id="lensTitle"></div><div id="subject"></div></header>'+
    '<aside><strong id="toll">300</strong> / 300 艘　尚存<div id="defense"></div><div class="ratings" id="survivors"></div></aside>'+
    '<div id="speech" hidden></div><div id="sceneNote" hidden></div><section id="moments" hidden></section><output id="filmLamp" hidden role="status"></output><footer><nav id="lensBar"><button id="cutAuto" title="按战况切换机位，手选或拖动后接管"><i>0</i>自动导播</button>'+
    buttons.map((s,i)=>'<button id="lens'+i+'"><i>'+(i+1)+'</i>'+s+'</button>').join('')+
    '<output>拖动环视　·　滚轮变焦</output><button id="cutList" aria-expanded="false">T 关键时刻</button><button id="reviewSave">保存记录</button><button id="filmCapture">R 录制视频</button><button id="trail" title="H　航迹开关">航迹开</button><button id="conceal">B 净屏</button></nav>'+
    '<div class="scrub" title="在时间轴上定位　·　方向键逐舰　·　逗号和句号逐帧"><canvas id="rail" width="2048" height="24"></canvas><input id="timeline" type="range" step=".001" min="0" value="0" aria-label="战役时间"></div>'+
    '<nav><div class="row"><button id="playback">暂停</button><button id="filmBack">← 上一击</button><button id="filmNext">下一击 →</button>'+
    '<output id="filmTime"></output><button id="filmRate" title="↑ ↓ 选择播放速度 · 逗号/句号前后逐帧">电影速度</button></div>'+
    '<div class="row"><button id="filmRadio">N 通讯开</button><button id="filmSound">M 声音开</button><button id="filmStop">结束回放　Esc</button></div></nav></footer>'
}
export function cinema(context,back,save){
  const {s,c,audio}=context
  const rig=longTake()
  let previousLens=0
  const sheet=document.createElement('style')
  sheet.textContent=styles;document.head.appendChild(sheet)
  const hud=document.createElement('section')
  hud.id='review'
  hud.hidden=true
  hud.innerHTML=markup()
  document.body.appendChild(hud)
  const clockBar=$('timeline'),rail=$('rail').getContext('2d'),play=$('playback')
  const radioTrack=radioScore(audio,$('speech'),context.ships)
  let automatic=false,plan
  let stage,trace,book,record,live=false,playing=false,dirty=true,seek=false,t=0,end=0,rate=0,lens=0,marked=true
  let frame,chosen=-1,runAt=0,skipping=false,lastCount,muted=false,voiced=true
  const recorder=createClip(context.canvas,audio,$('filmCapture'),$('filmLamp'))
  function recordVideo(){
    if(recorder.active){recorder.stop();return}
    if(!picker.hidden){resumeAfter=false;toggleList()}
    if(t>=end-.00001)go(0)
    if(recorder.start(t,automatic?'战役电影':buttons[lens]))setPlay(true)
  }
  $('filmCapture').onclick=recordVideo
  const picker=$('moments')
  let resumeAfter=false
  function catalog(){
    picker.replaceChildren()
    const head=document.createElement('header')
    head.innerHTML='<b>关键时刻</b><button id="cutBack">收起　T</button>'
    picker.appendChild(head)
    $('cutBack').onclick=toggleList
    for(const item of highlights(book,record,buttons.includes('隼影随行'))){
      const target=document.createElement('button')
      target.dataset.key=item.key
      target.innerHTML='<time>'+clock(item.t)+'</time><b>'+item.title+'</b><span>'+item.label+'</span>'
      target.onclick=()=>{
        picker.hidden=true
        $('cutList').setAttribute('aria-expanded','false')
        chosen=-1
        rate=0
        select(item.lens)
        go(item.start)
        if(item.subject)stage.director.pin(item.subject)
        else if(lens===3)stage.director.pin(record.hits.find(e=>e.time===item.t))
        setPlay(true)
      }
      picker.appendChild(target)
    }
    picker.scrollTop=0
  }
  function toggleList(){
    if(picker.hidden){
      resumeAfter=playing
      setPlay(false)
      picker.hidden=false
      picker.scrollTop=0
    }else {
      picker.hidden=true
      if(resumeAfter)setPlay(true)
    }
    $('cutList').setAttribute('aria-expanded',String(!picker.hidden))
  }
  $('cutList').onclick=toggleList
  function select(i,auto=false){
    const wasAuto=automatic
    automatic=auto
    $('cutAuto').setAttribute('aria-pressed',String(automatic))
    if(i===movie){
      if(lens!==movie)previousLens=wasAuto?-1:lens
      rig.reset()
    }else stage.director.select(i)
    lens=i
    for(let n=0;n<buttons.length;n++)$('lens'+n).setAttribute('aria-pressed',String(i===n&&!automatic))
    dirty=true
  }
  function autoCut(){select(plan(t).lens,true)}
  function takeControl(){
    if(!automatic)return
    automatic=false
    $('cutAuto').setAttribute('aria-pressed','false')
    $('lens'+lens).setAttribute('aria-pressed','true')
  }
  $('cutAuto').onclick=autoCut
  function setPlay(on){
    if(on&&t>=end-.00001) go(0)
    playing=on
    recorder.sync(on)
    audio.pause(!on)
    if(!on)radioTrack.hush()
    play.textContent=on?'Ⅱ　暂停':t>=end-.0005?'↺　重播':'▷　播放'
    runAt=performance.now()+50
    dirty=true
  }
  function go(value){
    stage.director.pin(null)
    t=Math.min(end,Math.max(0,value))
    seek=dirty=true
    radioTrack.seek(t)
    audio.pause(true)
    if(playing)audio.pause(false)
  }
  function stepHit(delta){
    const list=record.hits
    if(!list.length)return
    if(chosen<0){
      const n=nextOf(list,t+.00001,'time')
      chosen=delta>0?n:n-1
      if(delta<0&&chosen>=0&&Math.abs(list[chosen].time-t)<.18)chosen--
    }else chosen+=delta
    chosen=Math.max(0,Math.min(list.length-1,chosen))
    setPlay(false)
    const event=list[chosen],gap=list[chosen+1]?.time-event.time
    go(event.time+(gap<.1?Math.max(.00001,gap*.44):.047))
    if(lens===3&&!automatic)stage.director.pin(event)
  }
  function speed(){
    if(rate!==0)return rates[rate]
    if(lens===movie)return trackingRate(book.path,t,nextOf(book.path,t),rig)
    if(automatic&&plan(t).rate)return +plan(t).rate.toFixed(3)
    const i=nextOf(record.explosions,t,'time')
    const prior=t-(record.explosions[i-1]?.time??-15),left=(record.explosions[i]?.time??Infinity)-t
    if((left<.13&&record.explosions[i]?.jet)||(prior<.21&&record.explosions[i-1]?.jet))return .19
    if(automatic&&t>8&&t<(record.hits.at(-1)?.time??Infinity)-1.35){
      if(left<.055||prior<.105)return .66
      return 1
    }
    if(left<.12||prior<.23)return .28
    if(prior<.79)return .55
    return 1
  }
  function changeRate(n){
    rate=(n+rates.length)%rates.length
    dirty=true
  }
  function toggleTrail(){
    marked=!marked
    $('trail').textContent='航迹'+(marked?'开':'关')
    dirty=true
  }
  function sound(){
    muted=context.mute()
    $('filmSound').textContent='M '+(muted?'已静音':'声音开')
  }
  function radio(){
    voiced=!voiced
    audio.enableVoice?.(voiced)
    context.setVoice?.(voiced)
    $('filmRadio').textContent='N 通讯'+(voiced?'开':'关')
  }
  function conceal(){hud.hidden=!hud.hidden;$('status').hidden=hud.hidden;dirty=true}
  function close(){
    if(!live)return
    recorder.stop()
    live=false
    picker.replaceChildren();picker.hidden=true
    hud.hidden=true
    $('status').hidden=false
    stage.close();trace.hide();radioTrack.clear()
    frame=record=book=plan=null
    audio.reset()
    back()
  }
  $('filmStop').onclick=close
  play.onclick=()=>setPlay(!playing)
  $('filmNext').onclick=()=>stepHit(1)
  $('filmBack').onclick=()=>stepHit(-1)
  $('filmRate').onclick=()=>changeRate(rate+1)
  $('filmSound').onclick=sound
  $('filmRadio').onclick=radio
  $('trail').onclick=toggleTrail
  $('conceal').onclick=conceal
  $('reviewSave').onclick=()=>save($('reviewSave'),book)
  for(let i=0;i<buttons.length;i++)$('lens'+i).onclick=()=>select(i)
  clockBar.oninput=()=>{if(!picker.hidden){resumeAfter=false;toggleList()}chosen=-1;setPlay(false);go(Number(clockBar.value))}
  clockBar.onpointerdown=()=>{skipping=true;setPlay(false)}
  clockBar.addEventListener('change',()=>skipping=false)
  clockBar.addEventListener('pointerup',()=>skipping=false)
  function open(data,wasMuted,steady=false){
    if(!stage){stage=projector(context);trace=createReplayTrace(s)}
    record=stage.open(data)
    plan=playPlan(data,record)
    radioTrack.clear();radioTrack.read(data,true)
    book=data;live=true
    t=0;end=data.duration+(data.done?4.5:.42)
    clockBar.max=String(end)
    picker.hidden=true
    $('cutList').setAttribute('aria-expanded','false')
    catalog()
    runAt=0;lastCount=-1;marked=true;rate=0
    dirty=seek=true;skipping=false;chosen=-1
    $('reviewSave').textContent='保存记录'
    $('trail').textContent='航迹开'
    muted=wasMuted;voiced=audio.voiced!==false
    $('filmSound').textContent='M '+(muted?'已静音':'声音开')
    $('filmRadio').textContent='N 通讯'+(voiced?'开':'关')
    $('filmNext').disabled=$('filmBack').disabled=!record.hits.length
    hud.hidden=false
    previousLens=lens=0
    if(steady)select(movie)
    else autoCut()
    audio.reset();setPlay(true)
  }
  function key(code){
    if(code==='KeyT'){if(hud.hidden)conceal();return toggleList()}
    if(!picker.hidden){
      if(code==='Escape')return toggleList()
      if(code==='Space'){resumeAfter=true;return toggleList()}
      if(['ArrowUp','ArrowDown'].includes(code)){picker.scrollBy(0,code==='ArrowDown'?48:-48);return}
      if(code!=='KeyM'&&code!=='KeyN'){resumeAfter=false;toggleList()}
    }
    if(code==='Escape')return close()
    if(code==='Space'||code==='KeyK')setPlay(!playing)
    if(code==='ArrowLeft')stepHit(-1)
    if(code==='ArrowRight')stepHit(1)
    if(code==='ArrowUp'||code==='Equal')changeRate(rate+1)
    if(code==='ArrowDown'||code==='Minus')changeRate(rate-1)
    if(code==='KeyR')recordVideo()
    if(code==='KeyB')conceal()
    if(code==='Digit0')autoCut()
    if(code==='KeyH')toggleTrail()
    if(code==='KeyM')sound()
    if(code==='KeyN')radio()
    if(code==='Home'||code==='End'){chosen=-1;setPlay(false);go(code==='Home'?0:end)}
    if(['Period','Comma'].includes(code)){setPlay(false);chosen=-1;go(t+(code==='Period'?1:-1)/120)}
    if(code==='KeyY'){
      if(lens===movie&&previousLens<0)autoCut()
      else select(lens===movie?previousLens:movie)
    }
    if(/^Digit[1-9]$/.test(code)&&+code.slice(-1)<=buttons.length)select(+code.slice(-1)-1)
  }
  function overlay(){
    const n=frame.next
    $('lensTitle').textContent=frame.shot.title||buttons[lens]
    $('subject').textContent=frame.shot.steady?'水滴　/　镜距 '+Math.round(frame.shot.radius)+' m　视角 '+Math.round(c.fov)+'°':frame.shot.jet?.name||frame.shot.h?.name||(n===300&&book.done?(t>book.duration+3.83?'联合指挥　/　无应答':'联合指挥　/　等待应答'):'航速　'+Math.round(frame.speed)+' m/s')
    $('toll').textContent=300-n
    $('defense').innerHTML='击中 '+frame.intercepts+' 发　·　<b>水滴无损</b>'
    const prev=frame.hits[n-1]
    if(n!==lastCount){
      const alive=[60,60,60,60,60]
      for(let i=0;i<n;i++)alive[frame.hits[i].h.n]--
      $('survivors').innerHTML=alive.map((v,i)=>'<i style="--sig:'+colors[i]+';--life:'+v/60*100+'%">'+names[i]+' '+String(v).padStart(2,'0')+'</i>').join('')
      lastCount=n
    }
    const note=$('sceneNote')
    const event=frame.explosions[frame.nfx-1]
    note.hidden=!event||t-event.time>1.72
    if(!note.hidden){
      note.style.setProperty('--signal',colors[event.h.n])
      note.innerHTML='<i>'+(event.jet?'截击':String(n).padStart(3,'0'))+'</i>'+event.h.name+'　失联'
    }
    const timeline=$('rail')
    const w=timeline.width
    rail.clearRect(0,0,w,24)
    rail.fillStyle='#a8c7e34d';rail.fillRect(0,11,w,3)
    rail.fillStyle='#beeeff';rail.fillRect(0,11,w*t/end,3)
    for(const e of frame.hits){
      rail.globalAlpha=e.time<=t?.98:.62
      rail.fillStyle=colors[e.h.n]
      const main=e.h.i===0
      rail.fillRect(Math.floor(e.time*w/end),main?0:6,main?5:2,main?24:13)
    }
    rail.globalAlpha=1
    rail.fillStyle='#c3edff'
    for(const e of frame.explosions)if(e.jet){
      const x=Math.floor(e.time*w/end)
      rail.fillRect(x-3,0,8,3);rail.fillRect(x,0,2,24)
    }
    clockBar.value=String(t)
    $('filmTime').innerHTML=clock(t)+' <span> / '+clock(end)+'</span>'
    $('filmRate').textContent=rate===0?'电影 × '+Number(speed().toFixed(2)):'× '+rates[rate]+' 倍速'
    if(location.search.includes('probe')||location.search.includes('check')){
      document.body.dataset.review=JSON.stringify({time:t,end,playing,automatic,lens,marked,n,plane:frame.shot.jet?.id,air:frame.shot.jet?.phase,jets:frame.nair,
        radio:radioTrack.current,contact:frame.intercepts,p:frame.player.toArray(),dir:frame.dir.toArray(),view:c.position.toArray(),
        steady:!!frame.shot.steady,camera:c.quaternion.toArray(),fov:c.fov,
        burst:frame.prism.burstAge<.6,prismRays:frame.prism.rays.filter(r=>r.active).length,last:prev?.h.name,front:frame.shot.h?.name,rate:speed(),quality:frame.quality,counts:frame.hits.length})
    }
  }
  function draw(dt,quality){
    const was=t
    if(playing&&performance.now()>=runAt&&!seek){
      t=Math.min(end,t+Math.min(dt,.083)*speed())
      if(t>=end){recorder.stop();setPlay(false)}
      chosen=-1
    }
    if(lens===movie&&rig.advance(dt))dirty=true
    if(dirty||t!==was){
      if(automatic&&plan(t).lens!==lens)autoCut()
      if(automatic&&(lens===3||lens===4))stage.director.pin(plan(t).subject)
      frame=stage.update(t,seek,quality,marked,lens===movie?rig:null)
      trace.draw(c,frame,marked)
      if(playing&&!seek)radioTrack.update(t)
      overlay()
      dirty=seek=false
    }
  }
  return {open,draw,close,key,turn(dx,dy){takeControl();(lens===movie?rig:stage.director).turn(dx,dy);dirty=true},
    wheel(v){takeControl();(lens===movie?rig:stage.director).wheel(v);dirty=true},blur(){if(live)setPlay(false)},
    resize(){dirty=true},get actors(){return stage?.ships},get frame(){return frame},get active(){return live}}
}
