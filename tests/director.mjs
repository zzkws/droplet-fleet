// Node 20+，工程根目录运行 node tests/director.mjs。无须浏览器、GPU 或联网。
// 使用真实战报、造船厂碰撞体、姿态读取器和透视相机。几何投影检查不等同于遮挡或材质检查。
import assert from 'node:assert/strict'
import {readFileSync,readdirSync} from 'node:fs'
import * as T from 'three/webgpu'
import {decode} from '../src/archive.js'
import {poseReader,nextOf} from '../src/pose.js'
import {patrol} from '../src/patrol.js'
import {createSorties} from '../src/sorties.js'
import {createReplayDirector} from '../src/replay-director.js'
import {playPlan} from '../src/edit-plan.js'
import {airEvents} from '../src/air-story.js'
import {highlights} from '../src/highlights.js'

const V=(...a)=>new T.Vector3(...a)
const colors=[0xff5341,0x40baff,0xffaf32,0xbd8aff,0x4bffd6]
const asset=new URL('../assets/',import.meta.url)
const yard=readFileSync(new URL('../src/yard.txt',import.meta.url),'utf8')
const stencils={createElement:()=>({getContext:()=>({fillRect(){},createRadialGradient:()=>({addColorStop(){}})})})}
const templates=[]
Function('T','V','s','document','ships','colors','nations','types',yard)(
  T,V,new T.Scene(),stencils,templates,colors,['中','美','俄','英','法'],['旗舰','航母','巡洋舰','驱逐舰','护卫舰','补给舰'])

function open(book){
  const ships=templates.map(({n,i,k,L,pos,name,bounds})=>({n,i,k,L,pos:pos.clone(),name,bounds,parts:[],alive:true}))
  const orbit=patrol(new T.Scene(),ships,[],colors,()=>{})
  const air=createSorties(ships)
  air.reset()
  const jets=air.jets
  for(const j of jets)Object.assign(j,{fighter:true,n:1,L:j.length,name:'隼影 VX-31　'+String(j.id+1).padStart(2,'0')})
  const reader=poseReader(ships,jets,orbit),state=reader.load(book)
  const plan=playPlan(book,state),director=createReplayDirector()
  const camera=new T.PerspectiveCamera(49,16/9,.12,1e5)
  const end=book.duration+(book.done?4.5:.42)
  let mode=-1
  function frame(t,dt=0,shot=plan(t)){
    if(mode!==shot.lens)director.select(mode=shot.lens)
    director.pin(shot.subject)
    const f=reader.sample(t,dt,dt===0)
    const view=director.view(camera,f)
    assert.ok(Number.isFinite(camera.position.length()+camera.fov+camera.quaternion.length()))
    return view
  }
  function visible(point,message){
    const p=point.clone().project(camera)
    assert.ok(Math.abs(p.x)<=1&&Math.abs(p.y)<=1&&p.z>0&&p.z<1,message+' '+p.toArray())
  }
  return {book,reader,state,plan,director,camera,end,frame,visible}
}

function airFocus(ctx,subject,shot){
  const {state,frame,visible}=ctx
  const {time:t,jetId,kind}=subject
  const jet=state.jets[jetId]
  const before=kind==='base'?subject.touchdown-.07:kind==='down'?t-.08:t
  const view=frame(Math.max(0,before),0,shot)
  assert.equal(view.jet?.id,jetId,'跟错战机 '+kind+' '+t)
  visible(jet.pos,'跟机出框 '+kind+' '+t)
  if(kind==='base'||kind==='down'){
    const hit=state.slot[kind==='down'?300+jetId:subject.carrier]
    assert.equal(hit.time,t)
    const loss=frame(t,0,shot)
    assert.equal(loss.h,hit.h,'受损目标有误')
    assert.equal(loss.jet,undefined,'已解体时仍将镜头标为跟随机体')
    visible(hit.center,'失联点出框')
    if(kind==='base'){
      assert.ok(subject.touchdown<=t&&t-subject.touchdown<=2)
      assert.equal(hit.h,jet.base)
      assert.equal(state.slot[300+jetId],undefined)
    }
  }
}

function checkMenu(ctx){
  const {book,state,frame,visible}=ctx
  const events=airEvents(book,state)
  const items=highlights(book,state,true)
  for(const item of items){
    assert.ok(item.start>=0&&item.start<=item.t&&item.t<=ctx.end)
    if(item.lens===4){
      assert.ok(item.subject&&item.subject.time===item.t)
      airFocus(ctx,item.subject,item)
    }
    if(item.lens===3){
      const hit=item.subject??state.hits.find(e=>e.time===item.t)
      assert.equal(frame(item.t,0,{lens:3,subject:hit}).h,hit.h)
      visible(hit.center,'破口特写出框')
    }
  }
  for(const [kind,list] of Object.entries(events))
    assert.equal(items.some(it=>it.subject?.kind===kind),list.length>0,'关键时刻缺失或虚构 '+kind)
  return events
}

// 以电影模式的倍率重放。0 表示沿用播放界面的事件慢放。
function rate(state,t,cut){
  if(cut.rate)return +cut.rate.toFixed(3)
  const events=state.explosions,i=nextOf(events,t,'time')
  const prior=t-(events[i-1]?.time??-15),left=(events[i]?.time??Infinity)-t
  if((left<.13&&events[i]?.jet)||(prior<.21&&events[i-1]?.jet))return .19
  if(t>8&&t<(state.hits.at(-1)?.time??Infinity)-1.35)return left<.055||prior<.105?.66:1
  return left<.12||prior<.23?.28:prior<.79?.55:1
}

function watch(ctx,hz,full){
  const {book,state,frame,plan,end,visible,camera}=ctx
  let t=0,dt=0,elapsed=0,slow=0,count=0,active,last=0,shortest=Infinity,shots=0
  const pinned=new Set()
  while(t<end){
    const cut=plan(t),speed=rate(state,t,cut)
    assert.ok(cut.start<=t&&Number.isFinite(speed)&&speed>0&&speed<=1)
    assert.ok(cut.lens>=0&&cut.lens<=4)
    if(!active||active.lens!==cut.lens||active.subject!=cut.subject){
      if(active)shortest=Math.min(shortest,elapsed-last)
      active=cut;last=elapsed;shots++
      if(cut.lens===3||cut.lens===4){
        assert.ok(cut.subject&&plan(cut.subject.time)===cut,'镜头没有拍到目标事件本身')
        pinned.add(cut)
      }
    }
    if(full){
      const pose=frame(t,dt)
      if(cut.lens===3)assert.equal(pose.h,cut.subject.h,'同机位临时跳舰')
      if(cut.lens===4&&pose.jet){
        assert.equal(pose.jet.id,cut.subject.jetId)
        visible(pose.jet.pos,'战机中心出框')
      }
      while(count<state.next){
        const e=state.hits[count++]
        if(cut.lens===0)visible(e.center,'目击机位漏拍 '+e.id)
        if(e.h.i===0||count===300){
          assert.equal(pose.h,e.h,'旗舰或最后一击焦点不符 '+e.id)
          visible(e.center,'旗舰或最后一击出框')
        }
      }
    }
    if(speed<.5)slow++
    dt=Math.min(1/hz,.083)*speed
    t+=dt;elapsed+=1/hz
  }
  if(full)assert.equal(count,state.hits.length)
  if(book.done){
    assert.ok(shortest>.72,'过短的镜头 '+shortest)
    assert.ok(slow/hz/elapsed<.45,'电影几乎全程慢放')
    assert.ok(elapsed/book.duration<1.55)
    assert.equal(plan(state.deflections[0][11]).lens,1,'没有看到第一发无效命中')
    assert.ok([...pinned].some(c=>c.subject.kind==='launch'))
    assert.ok([...pinned].some(c=>['down','attack'].includes(c.subject.kind)))
    const lastHit=state.hits.at(-1)
    assert.equal(plan(lastHit.time).lens,0)
    const after=frame(end)
    assert.ok(!after.h&&camera.position.distanceTo(V(0,15,-1590))>=2199,'末舰解体后未完成拉远')
  }
  for(const shot of pinned)if(shot.lens===4)airFocus(ctx,shot.subject,shot)
  return {seconds:+elapsed.toFixed(2),slow:+(100*slow/hz/elapsed).toFixed(1),shots,shortest:+shortest.toFixed(2)}
}

function prefix(b,duration){
  const copy={...b,duration,done:false,best:0}
  for(const k of ['path','fleet','jets','rounds','hits','cues'])copy[k]=b[k].filter(a=>a[0]<=duration)
  copy.rounds=copy.rounds.map(a=>a[11]<=duration?a:[...a.slice(0,11),-1,a[12]])
  return copy
}
function edges(b){
  for(const seconds of [.02,.38,.48,.94,1.3,2.7,6.3,12.1]){
    const ctx=open(prefix(b,seconds))
    checkMenu(ctx)
    watch(ctx,30,true)
    assert.ok(!ctx.frame(ctx.end).title.includes('全阵失联'))
  }
  const peaceful=prefix(b,6)
  peaceful.hits=[];peaceful.cues=[];peaceful.rounds=[]
  peaceful.jets=peaceful.jets.slice(0,1)
  const quiet=open(peaceful)
  for(let t=0;t<6;t+=.02)assert.ok([0,2].includes(quiet.plan(t).lens))
  checkMenu(quiet);watch(quiet,30,true)
  const proof=b.rounds.find(a=>a[12]<300&&a[11]>=0&&a[11]<6)
  const guard=open({...peaceful,rounds:[proof]})
  assert.equal(guard.plan(proof[11]).lens,1)
  assert.equal(guard.frame(proof[11]).h,undefined)
  assert.equal(guard.state.intercepts,1)
  assert.equal(guard.state.next,0)
  watch(guard,30,true)
  const late={...peaceful,duration:305,cues:[[300,1,1,3]]}
  const wait=open(late)
  assert.equal(wait.plan(240).lens,0,'迟到的出动导致数分钟慢放空镜')
  assert.equal(wait.plan(300).subject.jetId,3)
  const jetOnly=prefix(b,8)
  jetOnly.hits=jetOnly.hits.filter(row=>row[1]>=300)
  const ctx=open(jetOnly)
  checkMenu(ctx)
  watch(ctx,30,true)
  assert.equal(ctx.state.hits.length,0)
  const first=jetOnly.hits[0]
  const other=first.slice()
  other[1]=317;other[0]+=.23
  const two=open({...jetOnly,hits:[first,other]})
  for(const i of [1,0,1]){
    const e=two.state.explosions[i],subject={time:e.time,jetId:e.id-300,kind:'down'}
    airFocus(two,subject,{lens:4,subject})
  }
}

const files=['首战.wdr',...readdirSync(new URL('人机/',asset)).filter(n=>n.endsWith('.wdr')).sort().map(n=>'人机/'+n)]
assert.equal(files.length,5)
for(const file of files){
  const book=await decode(new Blob([readFileSync(new URL(file,asset))]))
  const ctx=open(book)
  const result=watch(ctx,60,true)
  for(const hz of [15,30,120])assert.ok(Math.abs(watch(ctx,hz,false).seconds-result.seconds)<1.3)
  const air=checkMenu(ctx)
  if(file==='首战.wdr'){
    assert.equal(air.base[0].jetId,17)
    assert.equal(air.base[0].sortie,3)
    assert.equal((air.base[0].time-air.base[0].touchdown).toFixed(2),'0.29')
    edges(book)
  }
  console.log('✓',file,'电影',result.seconds,'秒，低于半速',result.slow+'%，计划镜头',result.shots,'段，最短',result.shortest,'秒')
}
console.log('✓ 五段战报、短存局、无击破、仅防御、延迟起飞、仅战机受损、双机倒拖、末舰拉远')
