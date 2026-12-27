// 展示和输入偏好只保存在本机。浏览器拒绝存储时，游戏保留当前页的设置。
import skin from './release.txt'
const $ = id => document.getElementById(id)
const key = 'waterdrop.preferences.v1'
const base = {quality:1, muted:false, voice:true, vacuum:false, shots:true, flash:true, volume:80, sense:100, invert:false}
export function readPreferences(){
  const value={...base}
  try{
    const stored=JSON.parse(localStorage.getItem(key)||'{}')
    for(const k in value){
      if(typeof value[k]==='boolean' && typeof stored[k]==='boolean') value[k]=stored[k]
    }
    if([0,1,2].includes(stored.quality))value.quality=stored.quality
    if(Number.isInteger(stored.volume)&&stored.volume>=0&&stored.volume<=100)value.volume=stored.volume
    if(Number.isInteger(stored.sense)&&stored.sense>=35&&stored.sense<=180)value.sense=stored.sense
  }catch{}
  return value
}

const icons={
  cabinet:'<path d="M3 6h18v14H3zM6 3h12M10 10l5 3-5 3z"/>',
  record:'<path d="M4 5h16v15H4zM8 3v4m8-4v4M8 12h8M8 16h5"/>',
  train:'<path d="M2 8l10-5 10 5-10 5-10-5Zm4 2v6l6 4 6-4v-6m4-2v8"/>',
  gears:'<path d="M4 6h6m4 0h6M4 12h10m4 0h2M4 18h2m4 0h10"/><circle cx="12" cy="6" r="2"/><circle cx="16" cy="12" r="2"/><circle cx="8" cy="18" r="2"/>',
  full:'<path d="M9 4H4v5m11-5h5v5M4 15v5h5m6 0h5v-5"/>',
  restore:'<path d="M4 9h5V4m6 0v5h5M9 20v-5H4m16 0h-5v5"/>',
}
const svg=i=>'<svg aria-hidden="true" viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-linecap="round" stroke-width="1.55" stroke-linejoin="round">'+icons[i]+'</svg>'
function el(tag,props,text){
  const node=document.createElement(tag)
  for(const [k,v] of Object.entries(props||{}))node.setAttribute(k,v)
  if(text)node.textContent=text
  return node
}
const button=(id,title,s,click)=>{
  const b=el('button',{id,type:'button'})
  if(s)b.innerHTML=svg(s)
  b.append(title)
  if(click)b.onclick=click
  return b
}

export function gameShell({prefs, audio, backend, panel, set, refresh, train}){
  const sheet=el('style')
  sheet.textContent=skin
  document.head.append(sheet)
  const modal=el('dialog',{id:'optionsWindow','aria-labelledby':'optionsTitle'})
  const saved=el('output',{'aria-live':'polite'})
  let storage=true,mainView
  const params={}
  const toast=el('div',{id:'toast',role:'status','aria-live':'polite',hidden:''})
  document.body.append(modal,toast)
  let timeout
  function tell(text){
    toast.textContent=text
    toast.hidden=false
    clearTimeout(timeout)
    timeout=setTimeout(()=>toast.hidden=true,1850)
  }
  function commit(){
    try{
      localStorage.setItem(key,JSON.stringify(prefs));storage=true
    }catch{storage=false}
    saved.textContent=storage?'设置已保存到本机':'当前窗口有效，浏览器未开放本机存储'
  }
  function remember(k,v){
    if(prefs[k]===v)return
    prefs[k]=v
    commit()
  }
  function present(){
    for(const [k,item] of Object.entries(params)){
      if(item.kind==='toggle'){
        const on=k==='muted'?!prefs[k]:prefs[k]
        item.b.setAttribute('aria-checked',String(on))
        item.b.querySelector('b').textContent=on?'开':'关'
      }else if(item.kind==='select'){
        item.all.forEach((b,n)=>b.setAttribute('aria-pressed',String(n===prefs[k])))
      }else{
        item.input.value=prefs[k]
        item.value.textContent=prefs[k]+'%'
      }
    }
    document.body.classList.toggle('lowFlash',!prefs.flash)
  }
  function change(k,v){
    if(prefs[k]===v)return
    prefs[k]=v
    set(k,v)
    present()
    commit()
  }
  modal.innerHTML=
    '<header><div><small>水滴　 /　 五国舰阵</small><h2 id="optionsTitle">游戏设置</h2></div><button id="optionsBack">返回　Esc</button></header>'+
    '<div id="config"></div><section id="creditsPage" hidden></section><footer></footer>'
  const cfg=modal.querySelector('#config')
  function group(name){
    const box=el('section')
    box.append(el('h3',{},name))
    cfg.append(box)
    return box
  }
  function row(box,name,k){
    const r=el('div',{class:'pair'})
    r.append(el('label',{id:'cap_'+k,for:'pref_'+k},name));box.append(r);return r
  }
  function binary(box,name,k){
    const r=row(box,name,k)
    const b=button('pref_'+k,'',null,()=>change(k,!prefs[k]))
    b.setAttribute('role','switch')
    b.setAttribute('aria-labelledby','cap_'+k)
    b.innerHTML='<b></b><i></i>'
    params[k]={kind:'toggle',b};r.append(b)
  }
  function slider(box,name,k,lo,hi){
    const r=row(box,name,k)
    const input=el('input',{type:'range',min:lo,max:hi,id:'pref_'+k,step:k==='volume'?1:5})
    const value=el('output',{for:'pref_'+k})
    input.oninput=()=>change(k,+input.value)
    params[k]={kind:'range',input,value}
    r.append(input,value)
  }
  const a=group('画面与镜头')
  const tray=el('div',{class:'qualityStrip',role:'group','aria-label':'画质'})
  const all=['低','中','高'].map((t,i)=>button('settingQ'+i,t,null,()=>change('quality',i)))
  tray.append(...all);params.quality={kind:'select',all}
  row(a,'画质','quality').append(tray)
  binary(a,'贯穿特写','shots')
  binary(a,'撞击时白闪','flash')
  a.append(el('p',{},'关闭白闪可减弱战斗叠加的亮光。舰体爆炸与序章仍有闪光。'))
  const b=group('战场声音')
  slider(b,'音量','volume',0,100)
  binary(b,'声音　M','muted')
  binary(b,'舰桥语音　N','voice')
  binary(b,'真空听感','vacuum')
  b.append(el('p',{},'关闭语音仍保留字幕。真空听感会减弱远处炮火和持续的飞行声。'))
  const aim=group('驾驶')
  slider(aim,'鼠标灵敏度','sense',35,180)
  binary(aim,'反转俯仰','invert')
  aim.append(el('p',{},'按住左键拖动改变航向。驾驶中可用 F 切换追击辅助。'))
  const about=group('运行环境')
  about.append(el('strong',{},backend+'　/　本地版 1.0'))
  about.append(el('p',{},'所有模型、贴图与声音已内嵌。设置保存在当前浏览器，游戏记录可另存为文件。'))
  about.append(button('infoButton','制作与致谢　↗',null,()=>page(true)))
  const info=modal.querySelector('#creditsPage')
  info.innerHTML='<h3>水滴 · 五国舰阵</h3>'+
    '<p>一件长 3.5 米的探测器，三百艘舰。世界各国投入全部工业力量，建成了同一片轨道上的五支舰队。</p>'+
    '<h3>创作</h3><p>由玩家提出世界观、战役和视角设计，Codex 协作完成程序、美术、声音和测试。探测器曲面沿用玩家提供的《水滴制作笔记》。五国舰体、空战、武器和航行均为游戏虚构。</p>'+
    '<p>序章结构参考 Kin 的公开创意，由 momozi1996 收录为 P1‑027。通讯为合成语音，爆炸、贯穿和引擎音由 Web Audio 合成。</p>'+
    '<h3>技术与影像</h3><p>Three.js r180 · MIT　/　Blender 4.3　/　WebGPU · WebGL2</p>'+
    '<p>地球与月球影像来自 NASA Earth Observatory、GSFC 与 SVS。地形参考 Natural Earth。图像经过调色、重采样与模拟光照处理。这些作品不代表 NASA 认可本游戏。</p>'+
    '<p>Stars + Milky Way © <a target="_blank" rel="noopener" href="https://www.solarsystemscope.com/textures/">Solar System Scope</a>，<a target="_blank" rel="noopener" href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a>。游戏中调整了方向与亮度。</p>'+
    '<p>详细图像署名见工程《来源与许可》。镜面反射、舰队距离和战斗时序为艺术化模拟。</p>'
  const footer=modal.querySelector('footer')
  const defaults=button('prefRestore','恢复默认设置',null,()=>{
    for(const [k,v] of Object.entries(base))change(k,v)
    commit()
  })
  const back=button('prefsBack','返回设置',null,()=>page(false))
  const done=button('optionsDone','完成',null,()=>modal.close())
  footer.append(defaults,back,saved,done)
  function page(show){
    cfg.hidden=defaults.hidden=saved.hidden=show
    info.hidden=back.hidden=!show
    $('optionsTitle').textContent=show?'制作与致谢':'游戏设置'
    modal.scrollTop=0
    if(modal.open)modal.querySelector('#optionsBack').focus({preventScroll:true})
  }
  function open(){
    if(modal.open)return
    page(false)
    saved.textContent=''
    present()
    modal.showModal()
  }
  $('optionsBack').onclick=()=>modal.close()
  modal.onkeydown=e=>{e.stopPropagation();if(e.code==='Escape'&&!info.hidden){e.preventDefault();page(false)}}
  modal.addEventListener('click',e=>{if(e.target!==modal)return
    const r=modal.getBoundingClientRect()
    if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)modal.close()
  })
  modal.onclose=()=>{refresh();$('gameSettings')?.focus({preventScroll:true})}
  function syncScreen(){
    const btn=$('screenView')
    if(!btn)return
    const show=!!document.fullscreenElement
    btn.innerHTML=svg(show?'restore':'full')
    btn.title=show?'退出全屏':'全屏'
    btn.setAttribute('aria-label',btn.title)
  }
  async function fullscreen(){
    try{
      if(document.fullscreenElement)await document.exitFullscreen()
      else await document.documentElement.requestFullscreen()
    }catch{tell('浏览器未允许全屏，可以改用窗口最大化')}
  }
  document.addEventListener('fullscreenchange',syncScreen)
  const mount=(home,end)=>{
    mainView=home
    panel.classList.toggle('complete',!!end)
    const strip=el('nav',{class:'topNav','aria-label':'游戏功能'})
    if(home){
      const logs=panel.querySelector('.logAccess')
      const ar=$('archive')
      ar.title='战斗回放与本机记录'
      ar.innerHTML=svg('cabinet')+'战役档案'
      strip.append(ar);logs.remove()
      const drill=button('training','新手试飞','train',train)
      drill.title='进入实战，跟随提示学习操作'
      strip.append(drill)
    }else{
      strip.append(el('span',{class:'brand'},'水滴　·　五国舰阵'))
    }
    if(home||end)strip.append(button('career','实战履历','record'))
    const spring=el('i',{class:'safeSpace'})
    strip.append(spring)
    if(home){
      strip.append(panel.querySelector('.surface'))
    }
    strip.append(button('gameSettings','设置','gears',open))
    if(document.fullscreenEnabled)strip.append(button('screenView','',null,fullscreen))
    panel.append(strip)
    syncScreen()
    for(const [id,label] of Object.entries({go:home?'自行驾驶水滴，突破五国联合舰阵':'',scramble:'从美国航母起飞的截击机视角开始，按 V 接管水滴',watch:'观察变阵与开火，按 O 回到驾驶',yard:'查看 30 型舰船与 VX-31 截击机',map:'在环地巡逻图上选择拦截位置',surface:'V　同机位比较白模、环境反射和镜面',manual:'按 / 查阅操作说明',archive:'查看战役示例、加载或导出实战记录',quality:'低、中、高画质循环',reviewNow:'用第三视角回看真实战况，按 T 跳转到关键时刻',saveLog:'下载 .wdr 文件，并尝试写入当前浏览器的战役档案'})){
      if(label&&$(id))$(id).title=label
    }
    if(home){
      $('go').insertAdjacentHTML('beforeend','<svg aria-hidden="true" viewBox="0 0 14 14" width="13" height="13" fill="none" stroke="currentColor" stroke-width="1.55"><path d="M1 7h11M7 2l5 5-5 5"/></svg>')
    }
    panel.append(el('small',{class:'edition'},'近地轨道　 /　 '+(home?'版本 1.0':end?'战役结束':'航行暂停')))
    if(home&&location.hash==='#archive'&&!document.body.dataset.opened){
      document.body.dataset.opened='1'
      queueMicrotask(()=>$('archive')?.click())
    }
  }
  present()
  return {mount, open, remember, tell}
}
