import { gameShell, readPreferences } from './release.js'
import { createCareer } from './career.js'
import { flightLesson } from './lesson.js'
import {panelSizes, cladding, roundedStrake, aperture} from './plating.js'
import { autoPilot } from './auto-pilot.js'
import { autoDeck } from './auto-deck.js'
import { autoCamera } from './auto-camera.js'
import { wideCamera } from './auto-wide.js'
import { dropPick } from './drop-pick.js'
import { swipeOrder } from './swipe.js'
import { rushCamera } from './rush-camera.js'
import { wakeField } from './wake-field.js'
import { guidance } from './guidance.js'
import { dropPowers } from './drop-powers.js'
import { dropForms } from './drop-forms.js'
import { driveHUD } from './drive-hud.js'
import {commandPanel,fieldGuide} from './console.js'
import { warmup } from './warmup.js'
import {radioScore} from './radio-score.js'
import {records} from './records.js'
import {cinema} from './cinema.js'
import {journal} from './journal.js'
import {fieldCamera} from './field-camera.js'
import {reticle} from './reticle.js'
import {createObservation} from './observation.js'
import { fighterView, fighterShotLength } from './airloss.js'
import { impactView, shotLength } from './impact-camera.js'
import { createCombat } from './combat.js'
import { makeInterceptor } from './airframes.js'
import {breachReplay} from './breach-replay.js'
import { shipDetail } from './refit.js'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { makeLookout } from './lookout.js'
import { world } from './visual.js'
import * as T from 'three/webgpu'
const $ = (id) => document.getElementById(id),
  V = (...a) => new T.Vector3(...a),
  panel = $('panel'),
  hud = $('hud'),
  stats = $('stats'),
  guide = $('guide'),
  mark = $('mark')
function boot(percent, text) {
  if ($('bootStep')) {
    $('bootStep').textContent = text
    $('bootLine').style.width = percent+'%'
  }
}
async function start() {
  const prefs=readPreferences()
  const r = new T.WebGPURenderer({ antialias: true, forceWebGL: location.search.includes('gl2') })
  await r.init()
  r.shadowMap.enabled = true
  r.shadowMap.type = T.PCFShadowMap
  document.body.prepend(r.domElement)
  const s = new T.Scene(),
    c = new T.PerspectiveCamera(60, 1, 0.08, 62000),
    backend = r.backend.isWebGPUBackend ? 'WebGPU' : 'WebGL2'
  let quality = prefs.quality
  boot(30, backend+'　/　正在载入星图与地球')
  function resize() {
    c.aspect = innerWidth / innerHeight
    c.updateProjectionMatrix()
    r.setPixelRatio([0.72, 1, Math.min(devicePixelRatio, 1.65)][quality])
    r.setSize(innerWidth, innerHeight)
  }
  onresize = resize
  resize()
  let seed = 5723
  function rng() {
    seed = (seed * 16807) % 2147483647
    return seed / 2147483647
  }
  const loadingWorld = world(s)
  const audio = makeAudio()
  audio.prime()
  const environment = await loadingWorld
  boot(58, '正在列装五国舰阵')
  const { drop, sky, earth, lights, spin, reflections } = environment
  const { light, skyward } = environment
  const lookout = makeLookout(c, earth, spin, skyward)
  earth.position.set(4000, -7600, -8900)
  earth.scale.setScalar(6900)
  spin(0)
  let sun = new T.DirectionalLight(0xffecd0, 3)
  sun.position.set(250, 400, 150)
  // r180 会在关闭 castShadow 时销毁光源的深度图。让图鉴重复使用同一张图，
  // 普通飞行关闭更新且不接收图鉴的阴影，避免缓存的着色节点访问已释放的图。
  sun.castShadow=true
  sun.shadow.autoUpdate=false
  sun.shadow.mapSize.set(2048, 2048)
  Object.assign(sun.shadow.camera, {
    left: -150,
    right: 150,
    bottom: -150,
    top: 150,
    near: 20,
    far: 860,
  })
  sun.shadow.camera.updateProjectionMatrix()
  sun.shadow.bias = -0.00008
  sun.shadow.normalBias = 0.074
  sun.shadow.radius = 2
  s.add(sun)
  let nations = ['中国', '美国', '俄罗斯', '英国', '法国'],
    colors = [0xff5341, 0x40baff, 0xffaf32, 0xbd8aff, 0x4bffd6],
    types = ['旗舰', '航母', '巡洋舰', '驱逐舰', '护卫舰', '补给舰'],
    ships = []
  /*SHIPYARD*/

  const details = shipDetail(s, ships, c, armor)
  const bevel = new RoundedBoxGeometry(1, 1, 1, 1, 0.029)
  const roundGlow = new T.CircleGeometry(0.5, 48).rotateY(-Math.PI / 2)
  const roundPipe = new T.CylinderGeometry(0.5, 0.5, 1, 36).rotateZ(Math.PI / 2)
  const aftFill = new T.DirectionalLight(0xa6cfff, 1.18)
  aftFill.position.set(-4, 1, -4)
  // 图鉴补光在战斗中关闭。预热也须保持同一组灯光，才能复用着色程序。
  aftFill.visible = false
  s.add(aftFill)
  const hullFinishes = new Map(), yardShapes = new Map()
  for (const [b,kind,geometry] of [
    [block,'block',bevel],[plate,'plate',roundedStrake(false)],
    [pipe,'pipe',roundPipe],[prow,'prow',roundedStrake(true)],
  ]) {
    const {map}=b.mesh.material
    panelSizes(b.geo,b.list)
    b.mesh.material=cladding(map,kind,false)
    hullFinishes.set(b,cladding(map,kind,true))
    yardShapes.set(b,geometry)
  }
  burn.mesh.material.map = aperture()
  const eye = V()
  const wing = carrierWing(s, ships, usSkimmer.meshBatch.geo)
  const orbit = patrol(s, ships, batches, colors, spin)
  reflections.prepare(ships)
  if (location.search.includes('check'))
    document.body.dataset.check = JSON.stringify([...check(ships, V), ...movingCheck(ships, orbit, V)])
  const intro = introScene(T, s, c, drop, earth, sky, V),
    effects = impacts(s, audio, write, zero, rng)
  const combat=createCombat(s,ships,colors,orbit,audio,effects)
  const overview=createObservation(s,nations,colors,combat,orbit)
  const debug=location.search.includes('check')||location.search.includes('probe')
  let tutorial=false,slow=false,targetGrace=-1, closeup=false
  let p = V(),
    dir = V(),
    yaw = 0,
    pitch = 0,
    speed = 0,
    time = 0,
    mode = '',
    keys = {},
    target,
    combo = 0,
    best = 0,
    last = -9,
    count,
    impactAt = -10,
    capturedTarget,
    hitType = '',
    drag = false,
    muted = prefs.muted,
    cinetime = 0,
    cinematic = prefs.shots,
    finished = false,
    arrival = 0,
    impact,
    hitName = '',
    clock = 0
  const clamp = T.MathUtils.clamp,
    format = (t) => Math.floor(t / 60) + '′ ' + (t % 60).toFixed(1) + '″'
  const drive = guidance(ships, p, dir)
  const photo=fieldCamera(c,p,dir,combat,effects,()=>target?.alive&&!target.fighter?target:choose())
  const search = reticle(ships,combat,p,dir)
  const picking = dropPick(c,ships,combat.jets,p,dir)
  const powers = dropPowers(ships, orbit, p, dir, audio)
  const swipe = swipeOrder(hud, c, picking, audio)
  addEventListener('resize', () => { if (swipe.active) swipe.cancel() })
  const rushView = rushCamera(p, dir, drive, powers.prism)
  const wake = wakeField(s, p, drive, powers.prism)
  const recorder=journal(ships,combat,drive,powers,p,dir)
  combat.capture(recorder)
  const formsView = dropForms(s, drop, drive, powers)
  const instruments = driveHUD(hud, drive, powers, switchForm)
  const pilot = autoPilot(ships,p,dir,drive,powers)
  const lesson = flightLesson(hud, drive, pilot, nations)
  const career = createCareer(ships, recorder)
  const chase = autoCamera(c,p,dir,ships), wide = wideCamera(s,c,p)
  let lens=2, rate=1, lastCut=-10, heroAt=-10, hero
  const deck = autoDeck(hud,pilot,drive,powers,{
    select:switchForm, camera:cycleCamera, toggle:togglePilot, sound:toggle,
    pause:()=>menu('pause'),
    rate:()=>{rate=slow?1:rate===1?2:rate===2?.5:1;slow=false}
  })
  function cycleCamera(){
    lens=(lens+1)%3
    chase.reset()
    hero=null
    lastCut=-10
  }
  function stopPilot(){
    if(!pilot.active)return
    pilot.stop(time)
    deck.show(false)
    instruments.meter(false)
    rushView.reset()
    wide.reset()
    hero=null
    rate=1
    closeup=false
    impact=null
    picking.clear()
    speed=0
    target=choose()
    deck.refresh()
  }
  function engagePilot(style){
    career.engage()
    swipe.cancel()
    interrupt()
    hideInterface=false
    hud.hidden=false
    speed=0
    keys={}
    drag=false
    picking.clear()
    overview.close()
    wide.reset()
    chase.reset()
    lastCut=-10
    hero=null
    pilot.begin(time,style)
    deck.show(true)
    deck.refresh()
  }
  function togglePilot(){
    if(mode==='menu')return reset(false,drive.form)
    if(!['pause','play'].includes(mode)||finished)return
    if(hideInterface){hideInterface=false;hud.hidden=false}
    if(pilot.active)stopPilot()
    else engagePilot(drive.form)
    if(mode==='pause')play()
  }
  function switchForm(i) {
    if (i === drive.form) return
    drive.select(i)
    instruments.refresh(time)
    deck.refresh()
    audio.play('turn', .52)
  }
  function launchRun(run) {
    search.reset()
    if (run.focus) target = run.focus
    powers.launch(run,time)
    impact = null
    if (!run.rush || !run.continuing) {
      recorder.cue(time,'boost')
      audio.play('boost', run.continuing ? .56 : 1)
    }
    else if (run.reversing) audio.play('turn', .55)
  }
  function forward() {
    dir.set(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch))
  }
  function choose(near = false, skip = false, nation = -1) {
    let score = Infinity,
      a
    for (let h of ships)
      if (h.alive && (!skip || target !== h) && (nation < 0 || h.n === nation)) {
        let v = h.pos.clone().sub(p),
          d = v.length(),
          z = v.normalize().dot(dir),
          q = near ? d : d * 0.19 + 3000 * (1 - z)
        if (q < score) {
          a = h
          score = q
        }
      }
    return a
  }
  function lock(h) {
    if (!h) return
    target = h
    lesson.aim(h)
    targetGrace=time+(h.fighter?1.1:1.3)
    drive.assign(h,time)
    const v = h.pos.clone().sub(p).normalize()
    yaw = Math.atan2(v.x, -v.z)
    pitch = Math.asin(v.y)
    forward()
  }
  function redirect(h, cycle = false) {
    if (!h) return
    const resume = drive.enabled && (keys.Space || picking.holding)
    interrupt(cycle, resume)
    lock(h)
    audio.play('lock')
    if (resume) launchRun(drive.strike(h, time, true))
  }
  function fleet(show) {
    for (let b of batches) b.mesh.visible = show && (quality > 0 || ![stencil, ports, halo].includes(b))
  }
  let freshFrame=true, hideInterface=false
  function play() {
    freshFrame=true
    audio.pause?.(false)
    fleet(true)
    mode = 'play'
    panel.hidden = true
    hud.hidden = hideInterface
    keys = {}
    drop.visible = true
    effects.root.visible = true
  }
  function reset(carrier=false,style=-1) {
    lesson.stop()
    stopPilot()
    if(style>=0)drive.select(style)
    audio.reset?.()
    overview.close()
    hideInterface=false
    search.reset()
    tutorial=carrier===true
    career.reset(tutorial)
    slow=false
    targetGrace=-1
    $('aim').hidden=false
    orbit.finish()
    epoch = 0
    materialMode(0)
    frozen = false
    p.set(0, 0, 0)
    yaw = pitch = speed = time = combo = best = arrival = 0
    drive.reset()
    rushView.reset()
    swipe.cancel()
    wake.reset()
    picking.clear()
    powers.reset()
    formsView.reset()
    instruments.refresh()
    impactAt = -10
    hitType = hitName = ''
    closeup = false

    last = -9
    count = nations.map(() => per)
    effects.clear()
    restore()
    for (let h of ships) h.alive = true
    combat.reset()
    finished = false
    impact = null
    forward()
    target = ships[0]
    if(tutorial){
      const h=ships.find(h=>h.n===1&&h.i===0)
      p.copy(h.pos).add(V(104,92,288))
      lock(h)
      combat.follow(true)
    }
    if(style>=0){
      if(!cinematic&&lens===2)lens=0
      engagePilot(style)
    }
    recorder.begin(epoch,target)
    dispatch.clear()
    play()
  }
  function startIntro(ch) {
    freshFrame=true
    audio.reset?.()
    materialMode(0)
    frozen = false
    mode = 'intro'
    cinetime = ch === 2 ? 7.4 : 0
    panel.hidden = true
    $('cinema').hidden = false
    restore()
    fleet(false)
    audio.cinema(true)
    intro.start(ch)
  }
  function endIntro() {
    for (let b of batches) {
      b.mesh.material.transparent = b === halo
      b.mesh.material.opacity = 1
    }
    audio.cinema(false)
    intro.stop()
    $('cinema').hidden = true
    reset()
  }
  $('skip').onclick = endIntro
  function btn(id, label, active = false) {
    return '<button id="' + id + '" class="' + (active ? 'primary' : '') + '">' + label + '</button>'
  }
  const caption=document.createElement('div')
  caption.id='liveVoice';caption.hidden=true
  hud.appendChild(caption)
  const dispatch=radioScore(audio,caption,ships)
  const library=records(recorder,showPlayback)
  let savedCamera
  const theater=cinema({canvas:r.domElement,s,c,ships,combat,batches,colors,orbit,drop,effects,audio,write,zero,lights,earth,reflections,
    setVoice(on){shell.remember('voice',on)},
    mute(){toggle();return muted}},returnFromFilm,library.save)
  function showPlayback(b){
    if(!b||!b.duration||theater.active)return
    savedCamera={mode,pos:c.position.clone(),up:c.up.clone(),rotation:c.quaternion.clone(),fov:c.fov,
      origin:drop.position.clone(),attitude:drop.quaternion.clone(),planet:earth.position.clone(),
      surface:comparison,frozen}
    mode='film'
    wide.hide()
    overview.close()
    keys={};drag=false;picking.clear()
    hud.hidden=panel.hidden=true
    materialMode(0)
    drop.visible=true
    fleet(true)
    theater.open(b,muted)
    freshFrame=true
  }
  function returnFromFilm(){
    const was=savedCamera
    savedCamera=null
    keys={};drag=false;picking.clear()
    c.position.copy(was.pos);c.up.copy(was.up);c.quaternion.copy(was.rotation)
    c.fov=was.fov;c.updateProjectionMatrix();c.updateMatrixWorld()
    drop.position.copy(was.origin);drop.quaternion.copy(was.attitude)
    earth.position.copy(was.planet)
    materialMode(was.surface);frozen=was.frozen
    formsView.reset()
    if(was.mode!=='menu'){
      orbit.project(time+epoch,[])
      effects.root.visible=true
      effects.draw(c,quality)
      combat.draw(0,time,c,quality)
      reflections.update(p,ships,quality,time)
      lights[4](dir,0,0);lights[5](dir,0,0)
    }
    menu(was.mode)
    freshFrame=true
  }
  addEventListener('resize',()=>theater.resize())
  const manual=fieldGuide()
  const shell=gameShell({
    prefs, audio, backend, panel,
    train(){reset(); lesson.begin()},
    refresh(){if (['menu','pause','end'].includes(mode)) menu(mode)},
    set(k,v){
      if(k==='quality'){
        quality=v
        resize()
        if(mode!=='menu')fleet(true)
      }
      if(k==='muted'){muted=v;audio.mute(v)}
      if(k==='voice')audio.enableVoice(v)
      if(k==='vacuum')audio.setVacuum(v)
      if(k==='shots')cinematic=v
      if(k==='volume')audio.setVolume(v)
    }
  })
  audio.setVolume(prefs.volume)
  audio.enableVoice(prefs.voice)
  audio.mute(prefs.muted)
  audio.setVacuum(prefs.vacuum)
  function comms(){
    audio.enableVoice(!audio.voiced)
    shell.remember('voice',audio.voiced)
  }
  function explain(){
    const interrupted=mode==='play'
    if(interrupted)menu('pause')
    manual.onclose=()=>{if(interrupted&&mode==='pause')play()}
    manual.showModal()
  }
  function menu(m) {
    swipe.cancel()
    if(photo.active){ photo.release(); audio.pause(false) }
    mode = m
    drag = false
    picking.clear()
    keys = {}
    audio.update(0)
    hud.hidden = true
    panel.hidden = false
    panel.className = ''
    $('wash').style.opacity = 0
    if(m==='pause'){audio.pause(true);dispatch.hush()}
    if(m==='pause'||m==='end')recorder.snapshot(time,best,target,m==='end')
    if(m==='end')career.finish()
    if (m === 'menu') {
      stopPilot()
      recorder.stop()
      reflections.reset()
      audio.reset?.()
      overview.close()
      orbit.finish()
      combat.reset()
      effects.clear()
      fleet(false)
      drop.visible = true
      c.fov = 54
      c.updateProjectionMatrix()
      for (let l of lights) l(V(0, 1, 0), 0, 0)
    }
    let main = m === 'menu',
      end = m === 'end'
    panel.className=main?'home':'record'
    panel.innerHTML=commandPanel(btn,main,end,quality,muted,cinematic,format(Math.max(0,last)),best,combat,count,audio.vacuum)
    const comm=document.createElement('button')
    comm.id='comm';comm.title='N　切换五国通讯，保留字幕'
    comm.textContent=audio.voiced?'语音开':'语音关'
    comm.onclick=()=>{comms();comm.textContent=audio.voiced?'语音开':'语音关'}
    $('sound').after(comm)
    $('manual').onclick=explain
    if (main) {
      $('watch').onclick=()=>{reset();overview.open(0)}
      $('panorama').onclick = () => {
        mode = 'lookout'
        drop.visible = false
        lookout.open(() => menu('menu'))
      }
      $('surface').onclick = () => {
        frozen = true
        materialMode((comparison + 1) % 3)
      }
      materialMode(comparison)
    }
    library.mount(panel,main,end)
    if (!end) instruments.mount(panel, main)
    deck.mount(panel,main,end)
    shell.mount(main,end)
    if (main||end) career.mount($('career'),end)
    if (!main && powers.stats.bursts) {
      const recap = document.createElement('div')
      recap.className = 'prismReport'
      recap.textContent = '折光爆发 ' + powers.stats.bursts + ' 次　击破 ' + powers.stats.refracted + ' 艘'
      panel.querySelector('.brief').appendChild(recap)
    }
    if (end && pilot.active) $('again').textContent='再次托管'
    if(!main && !end && finished) $('autoLaunch').hidden=true
    if(!main && pilot.active) {
      $('shot').textContent=['跟随镜头','全景镜头','特写镜头'][lens]
      $('shot').title='切换 AI 观战镜头'
    }
    $('go').onclick = main ? ()=>reset() : end ? ()=>{stopPilot();play()} : play
    if (main) {
      $('scramble').onclick=()=>reset(true)
      $('map').onclick = () => chart(true)
      $('yard').onclick = () => {
        eye.set(0, 0, 0)
        az = -0.74
        el = 0.4
        zoom = 1.06
        catalog(0, 0)
      }
      $('intro').onclick = () => startIntro(1)
      $('nova').onclick = () => startIntro(2)
    } else {
      $('again').onclick = ()=>reset(tutorial,pilot.active?drive.form:-1)
      $('back').onclick = () => menu('menu')
    }
    $('quality').onclick = () => {
      quality = (quality + 1) % 3
      shell.remember('quality',quality)
      resize()
      if (!main) fleet(true)
      menu(m)
    }
    if (!main) {
      $('vacuum').title = '只保留接触和操控反馈，关闭远处炮火声、爆炸声和飞行底噪'
      $('vacuum').onclick = () => {
        audio.setVacuum(!audio.vacuum)
        shell.remember('vacuum',audio.vacuum)
        menu(m)
      }
    }
    $('sound').onclick = () => {
      toggle()
      menu(m)
    }
    $('shot').onclick = () => {
      if(pilot.active)cycleCamera()
      else {cinematic = !cinematic;shell.remember('shots',cinematic)}
      menu(m)
    }
  }
  const silverMat = drop.material,
    materials = [
      silverMat,
      new T.MeshStandardMaterial({ color: 0xd7d7d6, roughness: 0.78 }),
      new T.MeshStandardMaterial({ color: 0xe6eaff, metalness: 1, roughness: 0.038 }),
    ]
  let comparison = 0,
    frozen = false,
    silhouette = false
  const shadow = new T.MeshBasicMaterial({ color: 0x020308, side: T.DoubleSide })
  function silhouetteMode() {
    for (let m of gallery) {
      m.visible = !silhouette || m.userData.material !== halo.mesh.material
      m.material = silhouette ? shadow : m.userData.material
    }
    panel.style.visibility = silhouette ? 'hidden' : 'visible'
    earth.visible = !silhouette
    s.background = silhouette ? new T.Color(0xb6c8d2) : sky
  }
  function materialMode(i) {
    comparison = i
    drop.material = materials[i]
    if ($('surface')) $('surface').textContent = ['镜面', '白模', '关反射'][i]
  }
  let gallery = [],
    az = -0.74,
    el = 0.4,
    zoom = 1.06,
    gn = 0,
    gk = 0
  let sampleJet, replay, beforeDemo
  function closeCatalog() {
    if(replay) {
      replay.close()
      replay=null
      eye.copy(beforeDemo.eye)
      az=beforeDemo.az
      el=beforeDemo.el
      zoom=beforeDemo.zoom
      beforeDemo=null
    }
    silhouette = false
    silhouetteMode()
    for (let mesh of gallery) {
      s.remove(mesh)
      if(mesh.isInstancedMesh)mesh.dispose()
    }
    gallery = []
    sun.shadow.autoUpdate = false
    halo.mesh.material.opacity = 1
  }
  function catalog(n, k) {
    closeCatalog()
    if(k===6 && n!==1)k=0
    mode = 'yard'
    halo.mesh.material.opacity = 0.285
    sun.shadow.autoUpdate = quality > 0
    sun.shadow.needsUpdate=quality>0
    drop.visible = false
    gn = n
    gk = k
    panel.className = 'yard'
    const fighter=k===6, modelParts=[]
    let h=fighter?{L:17.4}:ships.find((h)=>h.n===n&&h.k===k)
    if(fighter){
      if(!sampleJet){
        sampleJet=makeInterceptor().children.slice()
        for(const obj of sampleJet){
          obj.scale.setScalar(h.L)
          obj.userData.material=obj.material
          obj.castShadow=obj.receiveShadow=quality>0
        }
      }
      for(const m of sampleJet){m.castShadow=m.receiveShadow=quality>0;s.add(m);gallery.push(m)}
    }else for (let b of batches) {
      let items = h.parts.filter((o) => o.b === b)
      if (!items.length) continue
      let mesh = new T.InstancedMesh(
        yardShapes.get(b) || (b === burn ? roundGlow : b.geo),
        hullFinishes.get(b) || b.mesh.material,
        1001,
      )
      mesh.castShadow = mesh.receiveShadow = quality>0&&!b.lit
      if (yardShapes.has(b)) panelSizes(mesh.geometry,items,1001)
      mesh.count = items.length
      const exhibitionBatch={mesh,geo:b.geo,lit:b.lit}
      items.forEach((o, i) => {
        modelParts.push({...o,b:exhibitionBatch,panelId:o.id,id:i})
        let m = o.m.clone()
        m.setPosition(V().setFromMatrixPosition(m).sub(h.pos))
        mesh.setMatrixAt(i, m)
        mesh.setColorAt(i, new T.Color(o.col).multiplyScalar(b.lit ? 1.5 : 1))
      })
      mesh.userData.material = mesh.material
      s.add(mesh)
      gallery.push(mesh)
    }
    panel.innerHTML =
      '<small>联合造舰计划　 /　 0' +
      (n + 1) +
      '</small><h1>' +
      (fighter?'隼影':names[n][k]+'级')+
      '</h1><p><b>' +
      nations[n] +
      '　' +
      (fighter?'VX-31 截击机':types[k]) +
      '　标称 ' +
      h.L +
      ' m</b><br>' +
      (fighter?'远星级舰载型 · 双脉冲发动机<br>五艘母舰各有两组双机。截击机从右舷弹射，交叉掠射三轮，再从左舷回收。群岛级搭载 15.4 米的短机身版本。':doctrines[n][1]+'<br>'+doctrines[n][2])+
      (n === 1 && k < 2 ? '<br><small>航空作业　/　弹射和回收演示</small>' : '') +
      '</p>' +
      '<div id=yardAngles>'+btn('back', '返回主菜单') +
      btn('deck', '俯视') +
      btn('stern', fighter?'全机':'全舰') +
      (fighter?'':btn('bow', '舰艏')) +
      '<br>' +
      btn('engine', '喷管') +
      btn('mast', fighter?'座舱':'舰桥') +
      btn('keel', fighter?'机腹':'舰腹') +
      (fighter?'':btn('blastDemo','贯穿演示',true)) +
      (n===1&&(fighter||k<2)?'<br>'+btn('launchNow','进入航母迎击',true):'')+
      '</div><section hidden id=blastPanel><output id=blastStage></output>' +
      '<input type=range id=blastClock aria-label="解体时间（毫秒）" min=0 max=3800 step=1 value=0>'+
      btn('blastPlay','暂停',true)+btn('blastAgain','从头播放')+btn('blastReset','还原舰体')+
      '</section><footer><p>拖动环视　滚轮缩放　H 剪影　1–5 换国</p>' +
      nations.map((a, i) => btn('n' + i, a, n === i)).join('') +
      '<br>' +
      types.map((a,i)=>btn('k'+i,a,k===i)).join('')+
      (n===1?btn('k6','舰载机',fighter):'')+
      '</footer>'
    if(n===1) {
      $('k6').onclick=()=>{
        eye.set(0,0,0); az=.97; el=.39;zoom=1.13
        catalog(1,6)
      }
      if($('launchNow'))$('launchNow').onclick=()=>{
        closeCatalog()
        panel.className=''
        reset(true)
      }
    }
    if(!fighter) $('blastDemo').onclick = () => {
      if(replay)return
      if(!h.fittings)details(false,p,h,quality)
      beforeDemo={az,el,zoom,eye:eye.clone()}
      eye.set(0,.035,0)
      az=.44;el=.32;zoom=1.31*Math.max(1,1.68/c.aspect)
      $('yardAngles').hidden=true
      $('blastPanel').hidden=false
      for(const m of gallery)m.frustumCulled=false
      replay=breachReplay(h,modelParts,effects,()=>catalog(n,k))
    }
    if(!fighter) $('bow').onclick = () => {
      eye.set(.032, .045, 0)
      az=.91
      el=.32
      zoom=1.16*Math.max(1,1.62/c.aspect)
    }
    $('engine').onclick = () => {
      eye.set(-0.464, fighter?-.014:0, 0)
      az = -1.17
      el = 0.15
      zoom = fighter?.398:.286
    }
    $('keel').onclick = () => {
      eye.set(-0.05, fighter?-.044:-.104, 0)
      az = 0.32
      el = -0.92
      zoom = 0.56
    }
    $('mast').onclick = () => {
      eye.set(fighter?.201:n === 4 && k === 1 ? 0.16 : -0.11, fighter?.092:k < 2 ? 0.205 : 0.125, 0)
      az = 0.61
      el = 0.43
      zoom = 0.55
    }
    $('deck').onclick = () => {
      eye.set(0, 0, 0)
      az = -0.08
      el = 1.21
      zoom = 1.1 * Math.max(1, 1.6 / c.aspect)
    }
    $('stern').onclick = () => {
      eye.set(0, 0, 0)
      az = -0.74
      el = 0.4
      zoom = 1.06
    }
    $('back').onclick = () => {
      closeCatalog()
      menu('menu')
    }
    nations.forEach((a, i) => ($('n' + i).onclick = () => catalog(i, k)))
    types.forEach((a, i) => ($('k' + i).onclick = () => catalog(n, i)))
  }
  let strategic = false,
    routeTime = 0,
    selected = 0,
    mapAz = 2.76,
    mapEl = 0.52,
    mapZoom = 28300
  function chart(fromMenu) {
    if (mode !== 'map') {
      combat.follow(false)
      overview.close()
      strategic = fromMenu
      routeTime = fromMenu ? 0 : time + epoch
      selected = fromMenu ? 1 : (target?.n ?? 0)
      if (fromMenu) {
        for (let h of ships) h.alive = true
        count = nations.map(() => per)
      }
      fleet(false)
      dispatch.hush()
      mode = 'map'
      audio.pause?.(true)
      drop.visible = false
      effects.root.visible = false
      panel.className = 'yard'
      panel.hidden = false
      hud.hidden = true
      keys = {}
      audio.update(0)
      $('wash').style.opacity = 0
      for (let l of lights) l(V(0, 1, 0), 0, 0)
    }
    panel.innerHTML =
      '<small>地心视角　 /　 ' +
      (strategic ? '巡逻预演　× 4' : '战区实况　× 1') +
      '</small><h1>环地巡逻</h1><p id="phase"></p>' +
      nations
        .map(
          (name, i) =>
            '<div>' +
            btn(
              'sel' + i,
              i + 1 + '　' + name + '　' + names[i][0] + '　' + count[i] + ' 艘',
              i === selected,
            ) +
            '</div>',
        )
        .join('') +
      '<p id="manifest"></p>' +
      btn('engage', strategic ? '进入拦截' : '朝向该队', true) +
      btn('exitMap', strategic ? '返回菜单' : '返回驾驶') +
      '<p>拖动旋转　滚轮缩放　数字键选队</p>'
    const force = ships.filter((h) => h.n === selected && h.alive)
    $('manifest').innerHTML =
      '<b style="color:#' +
      colors[selected].toString(16).padStart(6, '0') +
      '">' +
      doctrines[selected][1] +
      '</b><br>' +
      types
        .map((x, i) => '<span>' + x + ' ' + force.filter((h) => h.k === i).length + '</span>')
        .join('')
    nations.forEach(
      (x, i) =>
        ($('sel' + i).onclick = () => {
          selected = i
          chart(strategic)
        }),
    )
    $('engage').disabled = !force.length
    $('engage').onclick = () => leaveMap(true)
    $('exitMap').onclick = () => leaveMap(false)
  }
  function leaveMap(engage) {
    panel.className = ''
    drag = false
    if (strategic && !engage) {
      menu('menu')
      return
    }
    if (strategic) {
      reset()
      time = 0
      epoch = routeTime
    } else {dispatch.read(recorder.current);dispatch.seek(time);play()}
    orbit.update(time + epoch)
    if(strategic){combat.reset();recorder.begin(epoch,target)}
    if (engage) {
      interrupt()
      lock(choose(true, false, selected))
      audio.play('lock')
    }
  }
  let epoch = 0
  function toggle(save=true) {
    muted = !muted
    if(save)shell.remember('muted',muted)
    audio.mute(muted)
  }
  addEventListener('pointerdown', () => audio.unlock(), { once: true })
  // 切换观察视角时释放旧输入，防止仍按住的加速键在镜头外驾驶水滴。
  function holdPosition() {
    interrupt()
    speed=0
    keys={}
    drag=false
    picking.clear()
  }
  function interrupt(changingTarget=false, keepView=false) {
    if (!keepView) rushView.reset()
    if(!changingTarget)search.reset()
    closeup=false
    if(combat.tracking)combat.follow(false)
    drive.cancel(time)
    targetGrace=-1
    impact = null
  }
  onkeydown = (e) => {
    if(e.altKey||e.ctrlKey||e.metaKey||e.isComposing)return
    audio.unlock()
    let k = e.code
    if (swipe.active) {
      if (e.repeat) return
      if (k === 'Escape') { swipe.cancel(); return }
      if (['KeyI','KeyX','KeyF','KeyB','KeyP','KeyT','KeyO','Slash'].includes(k)) swipe.cancel()
      else { e.preventDefault(); return }
    }
    if(theater.active){
      if(e.code==='Enter'&&e.target?.tagName==='BUTTON')return
      if(e.altKey||e.ctrlKey||e.metaKey||k==='Tab')return
      e.preventDefault()
      if(!e.repeat||['Period','Comma','ArrowLeft','ArrowRight'].includes(k))theater.key(k)
      return
    }
    if(mode==='play' && !overview.active && (photo.active||k==='KeyP')){
      if(e.altKey||e.ctrlKey||e.metaKey)return
      e.preventDefault()
      if(e.repeat&&!['Period','NumpadDecimal','ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(k))return
      if(k==='KeyP'||k==='Escape'){
        keys={};drag=false;picking.clear()
        if(photo.active){
          photo.release()
          dispatch.read(recorder.current);dispatch.seek(time)
          audio.pause(false)
          hud.hidden=hideInterface
          freshFrame=true
        }else{
          dispatch.hush()
          photo.capture()
          audio.pause(true)
          hud.hidden=true
        }
      }else photo.key(k)
      return
    }
    if(k==='KeyI'&&!e.altKey&&!e.ctrlKey&&!e.metaKey&&['menu','play','pause'].includes(mode)){
      if(!e.repeat)togglePilot()
      return
    }
    if (mode==='play'&&pilot.active) {
      if(k==='KeyC'){
        if(!e.repeat)cycleCamera()
        return
      }
      if(k==='Space'){
        e.preventDefault()
        if(!e.repeat)menu('pause')
        return
      }
      if(['KeyW','KeyS','KeyA','KeyD','KeyQ','KeyE','KeyR','KeyG','KeyX','KeyZ','KeyF','KeyV','KeyJ','KeyO','KeyT','ShiftLeft','ShiftRight'].includes(k)||
        k.startsWith('Arrow')||/^Digit[1-5]$/.test(k))stopPilot()
    }
    if (mode==='pause'&&pilot.active&&k==='Space'){
      e.preventDefault()
      if(!e.repeat)play()
      return
    }
    if (mode === 'lookout' && k === 'Space') e.preventDefault()
    const cycle = k === 'Tab' && mode === 'play' && !overview.active
    const pick = /^Digit[6-9]$/.test(k) && ['play','pause','menu'].includes(mode)
    if ((cycle || pick) && (e.altKey || e.ctrlKey || e.metaKey)) return
    if (cycle || pick || (mode==='play' && k==='Space')) e.preventDefault()
    if (e.repeat) return
    // 主菜单可直接按住空格出发。键盘焦点在其他按钮上时，保留浏览器的激活行为。
    if (mode === 'menu' && k === 'Space' && (e.target === document.body || e.target === $('go'))) {
      e.preventDefault()
      if (!drive.enabled) drive.toggle(time)
      reset()
    }
    if (cycle || pick) {
      switchForm(cycle ? drive.form + (e.shiftKey ? -1 : 1) : +k.slice(-1) - 6)
      return
    }
    if (mode === 'lookout') return lookout.key(e)
    keys[k] = true
    if (mode === 'map') {
      if (k === 'Escape' || k === 'KeyT') leaveMap(false)
      else if (/^Digit[1-5]$/.test(k)) {
        selected = +k.slice(-1) - 1
        chart(strategic)
      }
      return
    }
    if(mode==='play'&&k==='KeyO'&&!arrival){
      if(overview.active)overview.close()
      else{
        holdPosition()
        overview.open(target?.n??0)
      }
      return
    }
    if(mode==='play'&&overview.active){
      if(/^Digit[1-5]$/.test(k)){overview.select(+k.slice(-1)-1);return}
      if(k==='KeyH'){overview.toggle();return}
      if(k==='Escape'){overview.close();return}
      if(k==='Enter'){
        const n=overview.index
        overview.close();interrupt()
        lock(choose(true,false,n)||choose())
        audio.play('lock')
        return
      }
      if(!['KeyB','KeyM','KeyL','KeyC','KeyF'].includes(k))overview.close()
    }
    if (k === 'KeyT' && mode === 'play' && !arrival) {
      interrupt()
      speed = 0
      chart(false)
      return
    }
    if (k === 'KeyV' && mode === 'menu') {
      frozen = true
      materialMode((comparison + 1) % 3)
      return
    }
    if (mode==='yard' && replay) {
      if(k==='Space'){e.preventDefault();replay.play();return}
      if(k==='Escape'){catalog(gn,gk);return}
      if(k==='KeyH')catalog(gn,gk)
    }
    if (k === 'KeyH' && mode === 'yard') {
      silhouette = !silhouette
      silhouetteMode()
      return
    }
    if (mode === 'yard' && /^Digit[1-5]$/.test(k)) {
      let hide = silhouette
      catalog(+k.slice(-1) - 1, gk)
      silhouette = hide
      silhouetteMode()
      return
    }
    if(k==='Slash'&&['menu','play','pause','end'].includes(mode)){e.preventDefault();explain();return}
    if(k==='KeyN'){
      if (['menu','pause','end'].includes(mode)) $('comm').click()
      else {comms();if(!hideInterface)shell.tell(audio.voiced?'舰桥语音已开启':'舰桥语音已关闭　·　保留字幕')}
      return
    }
    if (k === 'KeyM') {
      toggle()
      if (['menu', 'pause', 'end'].includes(mode)) menu(mode)
      return
    }
    if (k === 'Escape') {
      if (mode === 'play') menu('pause')
      else if (mode === 'pause') play()
      else if (mode === 'intro') endIntro()
      else if (mode === 'yard') {
        closeCatalog()
        menu('menu')
      }
      return
    }
    if (mode !== 'play') return
    if(k==='KeyL') slow=!slow
    if(k==='KeyV'){
      if(combat.tracking)combat.follow(false)
      else if(combat.jets.some(j=>j.alive)){holdPosition();combat.follow(true)}
      return
    }
    if(k==='KeyJ') {
      const j=search.cycle(true,target,time)
      if(j)redirect(j, true)
      return
    }
    if(combat.tracking&&['KeyW','KeyS','ShiftLeft','ShiftRight','Space'].includes(k))combat.follow(false)
    if (k === 'KeyF') {
      drive.toggle(time)
      if (!drive.enabled) {
        drag=false
        picking.clear()
      }
    }
    if (k === 'KeyB') hud.hidden = hideInterface = !hud.hidden
    if (k === 'KeyC') {
      cinematic = !cinematic
      shell.remember('shots',cinematic)
      impact = null
    }
    if (k === 'KeyQ' || k === 'KeyE' || /^Digit[1-5]$/.test(k)) {
      let n = k.startsWith('Digit') ? +k.slice(-1) - 1 : -1
      redirect((k==='KeyE' ? search.cycle(false,target,time) : choose(true,false,n)) || choose(), k==='KeyE')
    }
    if (k === 'KeyZ') {
      interrupt()
      yaw += Math.PI / 2
      pitch = 0
      forward()
      target = choose()
      audio.play('turn')
    }
    if (k === 'KeyR') {
      interrupt()
      yaw += Math.PI
      pitch = -pitch
      forward()
      target = choose()
      audio.play('turn')
    }
    if (k === 'KeyX') {
      keys.ShiftLeft = keys.ShiftRight = keys.KeyW = keys.Space = false
      drag=false
      picking.clear()
      interrupt()
      speed = 0
    }
    if (k === 'KeyG') {
      yaw = Math.atan2(-p.x, p.z + 1400)
      pitch = Math.atan2(-p.y, Math.hypot(p.x, p.z + 1400))
      forward()
      interrupt()
      target = choose()
    }
    if (k === 'Space' && !picking.holding) launchRun(drive.launch(target,time))
  }
  onkeyup = (e) => { keys[e.code] = false }
  onblur = () => {
    theater.blur()
    drag = false
    picking.clear()
    keys = {}
    if (mode === 'play') menu('pause')
  }
  r.domElement.oncontextmenu = e => {
    if (mode === 'play' && drive.enabled && !photo.active && !overview.active) e.preventDefault()
  }
  r.domElement.onpointerdown = (e) => {
    if (!e.isPrimary || swipe.active) return
    if (e.button===2 && mode==='play' && drive.enabled && !photo.active && !overview.active &&
        !combat.tracking && !closeup && !arrival && !finished) {
      e.preventDefault()
      drag = false
      picking.clear()
      stopPilot()
      if (!drive.enabled) return
      swipe.begin(e)
      r.domElement.setPointerCapture(e.pointerId)
      return
    }
    if(e.button!==0)return
    if(mode==='play' && !photo.active && !arrival)stopPilot()
    drag = true
    // 按下记录所指舰船，拖动立即接管，短点和长按分别只出发一次。
    if(mode==='play') picking.down(e, drive.enabled && !photo.active && !overview.active && !combat.tracking && !closeup, rushView.active)
    else picking.clear()
    r.domElement.setPointerCapture(e.pointerId)
  }
  r.domElement.onlostpointercapture = onpointercancel = () => {
    drag = false
    picking.clear()
    if (swipe.active) swipe.cancel()
  }
  r.domElement.onpointerleave = () => { if (!drag) picking.clear() }
  onpointerup = (e) => {
    if (!e.isPrimary) return
    if (swipe.active) {
      const order = swipe.end(e)
      if (order.length) {
        interrupt(false, rushView.active)
        launchRun(drive.trace(order, time))
      }
      freshFrame = true
      return
    }
    if(e.button!==0)return
    const click = drag && !photo.active && mode==='play' && !overview.active && !combat.tracking && !closeup && drive.enabled
    drag = false
    if(!click){ picking.clear(); return }
    const h = picking.up(e)
    if(h){
      stopPilot()
      const resume = !!keys.Space
      interrupt(false, resume)
      launchRun(drive.strike(h, time, resume))
    }
  }
  onpointermove = (e) => {
    if (swipe.active) return swipe.move(e)
    if (!drag) {
      if(!photo.active && mode==='play' && drive.enabled && !overview.active && !combat.tracking && !closeup && !drive.run) picking.move(e)
      return
    }
    if (!picking.drag(e)) return
    if(theater.active)return theater.turn(e.movementX,e.movementY)
    if(photo.active)return photo.turn(e.movementX,e.movementY)
    if (mode === 'lookout') return lookout.turn(e.movementX, e.movementY)
    if(mode==='play'&&overview.active){overview.turn(e.movementX,e.movementY);return}
    if (mode === 'play') {
      stopPilot()
      yaw += e.movementX * 0.004 * prefs.sense / 100
      pitch = clamp(pitch - e.movementY * 0.004 * prefs.sense / 100 * (prefs.invert?-1:1), -Math.PI / 2, Math.PI / 2)
      forward()
      interrupt()
    }
    if (mode === 'map') {
      mapAz -= e.movementX * 0.007
      mapEl = clamp(mapEl + e.movementY * 0.005, -1.49, 1.49)
    }
    if (mode === 'yard') {
      az -= e.movementX * 0.007
      el = clamp(el + e.movementY * 0.005, -1.48, 1.48)
    }
  }
  onwheel = (e) => {
    if (swipe.active) return
    if(theater.active){if(e.target===r.domElement)theater.wheel(e.deltaY);return}
    if(photo.active)return photo.wheel(e.deltaY)
    if (mode === 'lookout') return lookout.wheel(e.deltaY)
    if (mode === 'play' && rushView.active) return rushView.wheel(e.deltaY)
    if(mode==='play'&&overview.active)overview.wheel(e.deltaY)
    if (mode === 'map') mapZoom = clamp(mapZoom + e.deltaY * 14, 14200, 41000)
    if (mode === 'yard') zoom = clamp(zoom + e.deltaY * 0.00065, 0.17, 2.4)
  }
  function ui(v) {
    if(pilot.active){
      instruments.meter(true, time-last<3 ? combo : 0, time-last, finished)
      deck.draw(time,count,lens,slow?.22:rate,finished,muted)
      $('readout').innerHTML='<strong>'+Math.round(v)+'</strong> m/s<br><b>连击 × '+(time-last<3?combo:0)+'</b>　'+format(time)
      $('hit').textContent=time-last<.95?hitType+'　'+hitName:''
      instruments.update(time,true,c)
      return
    }
    let total = count.reduce((x, y) => x + y, 0)
    stats.innerHTML =
      '<b>防线　' +
      total +
      '</b><br>' +
      nations
        .map(
          (a, i) =>
            '<span style="color:#' +
            colors[i].toString(16).padStart(6, '0') +
            '">▌</span> ' +
            (i + 1) +
            '　' +
            a +
            '　' +
            String(count[i]).padStart(2, '0')+
            '<em class="'+(combat.fleets[i].active?'awake':'')+'">'+
            (!count[i]?'失联':combat.fleets[i].state)+
            (combat.fleets[i].evasive?' · 规避 '+combat.fleets[i].evasive:'')+'</em>',
        )
        .join('<br>')
    $('readout').innerHTML =
      '<strong>' +
      Math.round(combat.tracking&&combat.focus?combat.focus.vel.length():v) +
      '</strong> m/s<br><b>' +
      (combat.tracking?'截击机':'连击 × '+(time - last < 3 ? combo : 0)) +
      '</b>　' +
      format(time)
    const {stats:as,jets,shots,feedback,tracking,focus:jet}=combat
    const fliers=jets.filter(j=>j.alive&&j.phase!=='standby'&&j.phase!=='lost').length
    const ctime=time-feedback.time
    $('combat').innerHTML=(fliers||as.kills?'<div>在空 '+String(fliers).padStart(2,'0')+'　击落 '+as.kills+'</div>':'')+
      (shots.shots?'<div class="'+(ctime<.42?'deflect':'')+'">'+(ctime<.42?'命中无效':'镜面完好')+'　弹开 '+shots.deflected+'</div>':'')+
      (slow?'<b>慢镜　× 0.22</b>':'')
    $('hit').textContent = time-as.killAt<.95?'击落　隼影 VX-31': time - last < 1.1 ? hitType + '　' + hitName : ''
    $('help').innerHTML =closeup?'':tracking&&jet
      ? '<span><b>跟机　/　隼影 '+String(jet.id+1).padStart(2,'0')+'</b>　'+combat.labels[jet.phase]+'　·　母舰 '+jet.base.name.split(' · ')[1]+'　·　V 返回水滴</span>'
      :total && !drive.enabled ? '<span>手动飞行　·　空格直冲　·　Shift 连穿　·　F 开启追击</span>'
      :total===300 ? '<span class="quickFlight">按住 <kbd>空格</kbd> 或鼠标左键　<b>自动连穿</b></span>'
      :total && !drive.run && v===0 && time-last>.65 ? '<span>按住空格继续连穿　·　点击舰体单独追击</span>'
      :!total?'<span>自由探索　·　W 加速　X 悬停　Esc 菜单</span>':''
    guide.innerText = tracking ? 'V 返回驾驶　　L 慢镜　　J 瞄准截击机　　B 隐藏界面　　Esc 暂停' :
      'I 托管　 '+(drive.enabled?'右键划线　 ':'')+'Q 最近舰　 E 换舰　 X 急停　 F 辅助'+(drive.enabled?'开':'关')+'　 C 特写'+(cinematic?'开':'关')+'　 / 帮助　 Esc 暂停'
    const rushing = rushView.active && !tracking && !overview.active && !closeup
    instruments.meter(rushing, time-last<3 ? combo : 0, time-last, finished)
    if (rushing) guide.innerText = drive.route
      ? '划线连穿　　滚轮调距　　X 急停　　Esc 暂停'
      : 'I 托管　　1–5 改道　　滚轮调距　　松开结束连穿　　X 急停　　Esc 暂停'
    if(overview.active){
      guide.innerText='1–5 选队　 拖动环视　 滚轮缩放　 H 航迹　 Enter 朝向该队　 O 返回驾驶'
      $('help').innerHTML=overview.overlay?'<span>彩线连接巡逻位和当前舰位　·　橙线标出紧急规避</span>':''
    }
    const conceal=tracking||closeup||overview.active
    $('takeFlight').hidden=!!conceal||finished
    const hovered = !conceal && drive.enabled && !drive.run && !hud.hidden && picking.hover()
    instruments.update(time, conceal, c, capturedTarget, hovered)
    lesson.draw(time, conceal, capturedTarget,finished)
    $('aim').hidden=!!conceal || rushing
    mark.hidden=!target||!!conceal
    if (target&&!conceal) {
      let x = target.pos.clone().project(c),
        behind = target.pos.clone().sub(c.position).dot(c.getWorldDirection(V())) < 0
      if (behind) {
        x.x = -Math.sign(x.x || 1) * 2
        x.y = -x.y
      }
      let edge = behind || Math.abs(x.x) > 0.78 || Math.abs(x.y) > 0.77
      mark.hidden = rushing && edge
      mark.style.left = clamp(50 + x.x * 50, 13, 87) + '%'
      mark.style.top = clamp(50 - x.y * 50, edge ? 31 : 13, 77) + '%'
      mark.innerHTML = rushing ? (edge ? '' : '◇') :
        (edge ? '<div style="transform:rotate(' + Math.atan2(-x.y, x.x) + 'rad)">➤</div>' : '◇') +
        '<span>' +
        target.name +
        '　' +
        Math.round(p.distanceTo(target.pos)) +
        ' m</span>'
    }
  }
  function simulate(dt,held,map=false){
    time+=dt
    const dx=held('KeyD')-held('KeyA')+held('ArrowRight')-held('ArrowLeft')
    const dy=held('ArrowUp')-held('ArrowDown')
    if(dx||dy || drag && !photo.active && !picking.tapping && !overview.active && !combat.tracking) interrupt()
    yaw+=dx*dt*2
    pitch=clamp(pitch+dy*dt*1.8,-Math.PI/2,Math.PI/2)
    forward()
    speed=clamp(speed+(held('KeyW')-held('KeyS'))*dt*420,0,650)
    const sprint=held('ShiftLeft')||held('ShiftRight')
    if(pilot.active&&!map&&!finished){
      const h=pilot.step(dt,time,launchRun)
      if(h) target=h
      yaw=Math.atan2(dir.x,-dir.z)
      pitch=Math.asin(clamp(dir.y,-1,1))
    }
    const {v,d,fresh}=map ? {v:0,d:0} : drive.step(dt,time,speed,sprint,held('Space'),target,powers.prism.level)
    if(fresh) launchRun(fresh)
    if(drive.tracking) {
      yaw=Math.atan2(dir.x,-dir.z)
      pitch=Math.asin(clamp(dir.y,-1,1))
    }
    combat.move(dt,time,epoch,p,dir,d,map)
    const events=d?orbit.sweep(p,dir,d):[]
    powers.step(dt,events)
    let walked=0
    for(const ev of events.sort((a,b)=>a.entry-b.entry)){
      const h=ev.h
      if(!h.alive || !powers.accept(ev))continue
      h.alive=false
      count[h.n]--
      const hitAt=time-(1-ev.entry)*dt
      combo=hitAt-last<3?combo+1:1
      last=hitAt
      best=Math.max(best,combo)
      hitName=h.name
      hitType=ev.source==='wing'?'子滴贯穿':ev.source==='pulse'?'震荡击破':ev.source==='prism'?'折光击破':'贯穿'
      if(!ev.source) {
        powers.contact(ev,drive.run,hitAt)
        lesson.hit(h,hitAt)
        drive.hit(h,hitAt,d)
        ev.speed=v
      }
      const microTime=ev.entry*dt
      effects.step(microTime-walked,map)
      walked=microTime
      const fx=effects.start(ev)
      recorder.hit(ev,hitAt,undefined,fx.hull)
      if(!ev.source){
        const running=held('Space') || drive.run?.rush || (drive.enabled && drive.run?.form===1 && drive.run.lane<4) || drive.tracking
        if(pilot.active && lens===2 && (hitAt-lastCut>4.5 || ev.tidal&&hitAt-lastCut>3.2)){
          hero=ev
          heroAt=lastCut=hitAt
        }
        impact=!pilot.active&&cinematic&&!sprint&&!running?ev:null
        impactAt=hitAt
      }
      if(!count.some(Boolean)&&!finished){
        finished=true
        arrival=time+1.15
      }
    }
    p.addScaledVector(dir,d)
    wake.sample(time, d)
    if(pilot.active)wide.sample(time)
    const jet=drive.tracking?.fighter && drive.tracking
    combat.advance(dt)
    if(jet && !jet.alive && jet.hitFraction!=null) {
      drive.hit(jet,time)
      const blast=effects.last
      if(!map && cinematic && !sprint && !held('Space') && blast?.jet && blast.ev.center.equals(jet.pos)){
        impact=blast.ev
        impactAt=time-(1-jet.hitFraction)*dt
      }
    }
    effects.step(dt-walked,map)
    recorder.frame(time,v,target)
    return v
  }
  function tick(dt) {
    if (!pilot.active && !photo.active && !overview.active && !combat.tracking && drive.enabled) {
      const hold = picking.hold()
      if (hold && !keys.Space) {
        if (hold.h?.alive) launchRun(drive.strike(hold.h,time,true))
        else launchRun(drive.launch(target,time,true))
      }
    }
    if (slow && !photo.active) dt*=.22
    else if (pilot.active && !photo.active) dt*=rate
    else if (cinematic && !photo.active && drive.rushing && powers.prism.burstAge < .22) {
      dt *= .52 + .48 * T.MathUtils.smoothstep(powers.prism.burstAge, .065, .22)
    }
    const held=overview.active||pilot.active?()=>0:(k)=>+(!!keys[k] || (k==='Space' && picking.holding))
    const steps=Math.max(1,Math.ceil(dt*60))
    let v=0
    for(let i=0;i<steps;i++)v=simulate(dt/steps,held)
    orbit.show(time+epoch)
    orbit.upload()
    capturedTarget=drive.preview(target,time)
    if(pilot.active)target=pilot.focus
    else if(capturedTarget?.alive) target=capturedTarget
    else if(!target?.alive||(!drive.run&&time>targetGrace&&target.pos.clone().sub(p).normalize().dot(dir)<.9995))target=choose()
    let right = V(Math.cos(yaw), 0, Math.sin(yaw)),
      up = right.clone().cross(dir)
    let blast = effects.last,
      age = time - last
    audio.update(v)
    drop.position.copy(p)
    reflections.update(p,ships,quality,time)
    drop.rotation.set(pitch,-yaw,0,'YXZ')
    const back = formsView.distance(dt,c.aspect)
    c.position.copy(p).addScaledVector(dir, -back).addScaledVector(right, Math.min(2.25, c.aspect * 2.85)).addScaledVector(up, 1.42)
    c.up.copy(up)
    let focus = p.clone().addScaledVector(dir, target ? Math.max(62, target.pos.distanceTo(p)) : 240)
    if(held('ShiftLeft')||held('ShiftRight')||held('KeyW')||held('KeyS'))impact=null
    closeup=!!(cinematic&&impact&&time-impactAt<(impact.jet?fighterShotLength:shotLength))
    if(closeup) {
      if(impact.jet)fighterView(c,impact,time-impactAt,focus)
      else impactView(c,impact,ships,time-impactAt,focus)
      if(impact.tidal)formsView.frameWave(c,focus,time-impactAt)
    }else c.fov=T.MathUtils.lerp(c.fov,59+Math.min(1650,v)*.01,1-Math.exp(-dt*10))
    if (!pilot.active && !closeup && !combat.tracking && !overview.active) rushView.frame(dt, c, focus, cinematic, arrival)
    c.lookAt(focus)
    if(pilot.active){
      chase.update(dt,pilot.focus,drive.form,v)
      if(lens!==0)wide.frame(dt,pilot.focus)
      if(lens===2&&hero&&time-heroAt<shotLength){
        closeup=true
        impactView(c,hero,ships,time-heroAt,focus)
        if(hero.tidal)formsView.frameWave(c,focus,time-heroAt)
        c.lookAt(focus)
      }
    }
    combat.chaseCam(c,dt,p)
    c.updateProjectionMatrix()
    c.updateMatrixWorld()
    if(overview.active)overview.view(c,p,time)
    if(photo.active)photo.view(time,true)
    if(pilot.active)wide.draw(time,drive.form,lens!==0&&!photo.active)
    // 战区用米，地球用缩小的远景模型。按同一比例换算相机位移，避免几秒就飞过半颗地球。
    earth.position.copy(orbit.center).addScaledVector(c.position, 1 - 6900 / 6371000)
    for (let n = 0; n < 4; n++) {
      let h = n === 0 ? target : choose(true, false, ((target?.n || 0) + n) % 5)
      lights[n](
        h ? h.pos.clone().sub(p) : up,
        h ? colors[h.n] : 0,
        h ? Math.min(2, 220 / p.distanceTo(h.pos)) : 0,
      )
    }
    lights[4](
      blast ? blast.center.clone().sub(p) : dir,
      0xff8026,
      blast ? 9 * Math.exp(-blast.t * 4) : 0,
    )
    const deflect=combat.feedback
    lights[5](deflect.dir,colors[deflect.n],time-deflect.time<.45?4*Math.exp(-(time-deflect.time)*14):0)
    $('wash').style.opacity=age<.14?(rushView.active?.052:.23)*Math.exp(-age*28):closeup?.07*Math.exp(-Math.abs(time-impactAt-.16)*25):0
    effects.draw(c,quality)
    combat.draw(dt,time,c,quality)
    if(debug)document.body.dataset.live=JSON.stringify({pilot:pilot.active?{lens,rate,phase:pilot.phase,sorties:pilot.sorties}:null,...combat.telemetry(),wide:rushView.blend,camera:c.quaternion.toArray(),fov:c.fov,drive:instruments.telemetry(time),damage:effects.stats,age:time-last,hit:hitName,combo,best,clear:finished,target:target?.name,remaining:count,backend,slow,mode,overview:overview.active?overview.index:-1})

    if(!photo.active&&!finished){dispatch.read(recorder.current);dispatch.update(time)}
    else if(finished&&dispatch.current)dispatch.hush()
    ui(v)
    if (arrival && time >= arrival) {
      arrival = 0
      speed = 0
      drive.cancel(time)
      audio.play('win')
      menu('end')
    }
  }
  $('panel').textContent='正在预热舰阵、截击机与贯穿特效…'
  const initialSeed=seed
  light(c, sun, 'menu')
  boot(82, '正在准备舰体、火力与镜面反射')
  await warmup(r,s,c,orbit,combat,effects,ships,restore)
  boot(97, '近地轨道　/　准备完成')
  seed=initialSeed
  r.domElement.style.visibility='hidden'
  // 常规飞行每帧最多细化一艘近舰，连续预建开局视野的三个近景名额。
  for (let pass = 0; pass < 3; pass++) details(true, p, null, quality)
  r.render(s, c)
  details(false, p, null, quality)
  menu('menu')
  const direct = new URLSearchParams(location.search).get('auto') || document.documentElement.dataset.autopilot
  if (direct === '1' || /^[6-9]$/.test(direct)) {
    // 从离线快捷入口直接开局时浏览器还没有收到用户手势。
    // 默认静音，避免把解锁音频的动作当成手动接管。
    if (!muted) toggle(false)
    lens=1
    reset(false, direct === '1' ? drive.form : Number(direct) - 6)
  }
  let prev = performance.now(),
    frames = 0,
    fps = 0,
    stamp = prev
  r.setAnimationLoop((now) => {
    let dt = clamp((now - prev) / 1000, 0, 0.22)
    prev = now
    if(freshFrame){dt=1/120;freshFrame=false}
    clock += dt
    if (mode==='film') theater.draw(dt,quality)
    else if (mode === 'lookout') lookout.step(dt)
    else if (mode === 'menu' || mode === 'yard') {
      earth.position.set(4000, -7600, -8900)
      earth.scale.setScalar(6900)
      c.up.set(0, 1, 0)
      if (mode === 'menu') {
        drop.position.set(0, 0, 0)
        drop.rotation.set(
          -0.36 + 0.08 * Math.sin(frozen ? 0 : clock * 0.6),
          1.05 + 0.1 * Math.cos(frozen ? 0 : clock * 0.27),
          0.06, 'XYZ',
        )
        let offset = Math.min(1.47, c.aspect * 0.9)
        c.position.set(-offset, 0.35, Math.max(4.8, 6.9 / c.aspect))
        c.lookAt(-offset, 0, 0)
      } else {
        let L=gk===6?17.4:ships.find((h)=>h.n===gn&&h.k===gk).L
        // 舰段张开时留出构图余量。拖动与滚轮始终保留对镜头的控制。
        const elapsed=replay ? replay.step(dt) : 0
        const angle=az+.61*T.MathUtils.smoothstep(elapsed,.5,2.7)
        const pull=zoom*(1+.17*T.MathUtils.smoothstep(elapsed,.17,1.25)+.13*T.MathUtils.smoothstep(elapsed,1.25,3.8))
        c.position
          .set(Math.sin(angle) * Math.cos(el), Math.sin(el), Math.cos(angle) * Math.cos(el))
          .multiplyScalar(pull * L)
          .addScaledVector(eye, L)
        c.lookAt(eye.clone().multiplyScalar(L))
        if (!silhouette) c.translateX(-0.195 * pull * L)
        c.translateY(-0.028 * pull * L)
      }
    } else if (mode === 'map') {
      routeTime += dt * (strategic ? 4 : 1)
      if (!strategic) {
        const steps=Math.max(1,Math.ceil(dt*60))
        for(let i=0;i<steps;i++)simulate(dt/steps,()=>0,true)
        routeTime=time+epoch
        effects.draw(c,quality,true)

      }
      earth.position.copy(orbit.center)
      if(strategic)orbit.update(routeTime, true, selected)
      else orbit.show(routeTime,true,selected)
      orbit.view(c, mapAz, mapEl, mapZoom)
      $('phase').textContent =
        '巡逻周期 04′00″　·　圈内进度 ' + Math.floor((routeTime % 240) / 2.4) + '%'
    } else if (mode === 'intro') {
      let old = cinetime
      cinetime += dt
      for (let [t, name] of [
        [4.2, 'boom'],
        [6.21, 'collapse'],
        [8.4, 'bang'],
      ])
        if (old < t && cinetime >= t) audio.play(name)
      $('chapter').textContent = cinetime < 7.4 ? '01　/　撞击' : '02　/　新生'
      if (cinetime > 12)
        for (let b of batches) {
          b.mesh.visible = true
          b.mesh.material.transparent = true
          b.mesh.material.opacity = clamp((cinetime - 12) / 1.8, 0, 1)
        }
      if (intro.tick(dt)) endIntro()
    } else if (mode === 'play') {
      if (!photo.active) {
        if (!swipe.active) tick(dt)
      } else {
        const step=photo.interval(dt)
        if(step>0)tick(step)
        else if(photo.view(time,false)){
          earth.position.copy(orbit.center).addScaledVector(c.position,1-6900/6371000)
          effects.draw(c,quality)
          combat.draw(0,time,c,quality)
        }
      }
    }
    if (mode === 'yard') earth.position.addScaledVector(c.position, 1 - 6900 / 6371000)
    if(replay) replay.draw(c,quality)
    const exhibit = mode === 'yard' && !replay ? ships.find((h) => h.n === gn && h.k === gk) : null
    aftFill.visible = mode==='yard'&&!silhouette
    aftFill.position.set(az>0 ? 4 : -4, el < 0 ? -5 : 1.6, az>0 ? 2.4 : -4)
    aftFill.intensity = replay ? .83 : el < 0 ? 2.5 : az>0 ? 1.53 : 1.18
    if(mode==='film')details(true,c.position,null,quality,false,theater.actors)
    else details(mode === 'play' || mode === 'pause', combat.tracking||overview.active||photo.active||rushView.wide||(pilot.active && lens!==0)?c.position:p, exhibit, quality, silhouette)
    wing(clock, !!exhibit && !silhouette, silhouette ? null : exhibit)
    if(!['play','pause','end'].includes(mode)) combat.hide()
    light(c, sun, mode)
    wake.draw(mode, time, c, pilot.active && lens!==0 && !closeup && !photo.active ? 1 : rushView.blend, quality, mode==='film' ? theater.frame : null)
    if(mode==='film')formsView.draw('play',clock,theater.frame.time,false,c,quality,theater.frame)
    else formsView.draw(mode,clock,time,frozen,c,quality)
    r.render(s, c)
    if(r.domElement.style.visibility==='hidden')r.domElement.style.visibility=''
    frames++
    if (now - stamp > 600) {
      fps = Math.round((frames * 1000) / (now - stamp))
      stamp = now
      frames = 0
    }
    $('status').innerText = backend + (fps ? '　' + fps + ' FPS' : '')
  })
}
start().catch((e) => {
  panel.innerHTML='<section id="boot"><h1>水滴</h1><p>暂时无法进入战区。请用支持硬件加速的桌面浏览器打开，或切换兼容模式。</p><a href="?gl2">以 WebGL 2 重试</a><details><summary>查看启动信息</summary><output></output></details></section>'
  panel.querySelector('output').textContent=String(e?.message||e)
  console.error(e)
})
import { makeAudio } from './audio.js'
import { introScene } from './intro.js'
import { patrol } from './patrol.js'
import { impacts } from './impact.js'
import { check, movingCheck } from './check.js'

import { carrierWing } from './wing.js'
