// 试飞只旁听有效选舰和主滴贯穿。与普通驾驶共用战场、时钟、镜头和输入。
const style = `
#hud.learning:not(.autopilot,.drawing,.observing) #help,
#hud.learning.rushing:not(.autopilot,.observing) #guide,
#hud:is(.autopilot,.drawing,.observing) #flightLesson{display:none}
#flightLesson{
  --tone:var(--rush-tint,#94eaff);
  position:absolute;left:50%;bottom:10.7%;transform:translateX(-50%);
  width:max-content;max-width:65%;padding:.52em .9em;gap:1.15em;
  font:500 clamp(13px,1.07vw,18px)/1.6 system-ui;letter-spacing:.05em;
  border-block:1px solid #a4dfff35;background:linear-gradient(90deg,#021527df,#020b19e8 42%,#021223df);
  font-variant-numeric:tabular-nums;text-align:center;align-items:center
}
#flightLesson:not([hidden]){display:flex}
#flightLesson small{font-size:.87em;letter-spacing:.1em;color:var(--tone);white-space:nowrap}
#flightLesson small::after{content:"";display:block;height:2px;margin-top:2px;
  background:linear-gradient(to right,var(--tone) var(--done),#9ddfff42 var(--done))}
#flightLesson kbd{font:inherit;color:var(--tone);background:#173041a1;border:1px solid #a2e5ff72;
  border-radius:3px;letter-spacing:.08em;padding:.06em .44em;white-space:nowrap}
#flightLesson button{pointer-events:auto;margin:0;padding:.3em .45em;
  font-size:.82em;letter-spacing:.08em;white-space:nowrap;
  background:transparent;border-color:transparent;color:#b8cde2}
#flightLesson button:is(:hover,:focus-visible){color:#061826;background:var(--tone)}
#flightLesson button kbd{margin-right:.57em;color:inherit;background:none;border-color:currentColor}
/* 连穿的多路字幕在原帮助行显示，试飞提示让到更低的快捷键行。 */
#hud.rushing #flightLesson{bottom:2.5%;padding-block:.35em}
@media(max-width:1000px),(max-height:650px){
  #flightLesson{font-size:12px;left:53%;padding:.42em .65em;gap:.75em;max-width:59%}
  #hud.rushing #flightLesson{left:50%;bottom:1.6%;padding-block:.22em}
}
@media(max-width:725px){
  #hud.learning:not(.autopilot,.drawing,.observing) #guide{display:none}
  #flightLesson{left:50%;max-width:95%;bottom:calc(2% + 32px);font-size:11px;letter-spacing:0;gap:.4em;padding-block:.2em}
  #hud.rushing #flightLesson{left:auto;right:2%;transform:none;max-width:calc(98% - 196px);bottom:max(10%,36px)}
  #flightLesson button kbd{display:none}
}
`
const key = text => '<kbd>' + text + '</kbd>'
const dash = key('空格'), near = key('Q'), halt = key('X')

export function flightLesson(hud, drive, pilot, nations) {
  const bar = document.createElement('aside')
  bar.id = 'flightLesson'
  bar.hidden = true
  bar.setAttribute('aria-label', '新手试飞')
  bar.innerHTML = '<small></small><div role="status"></div><button type="button" title="退出教学，继续本局"><kbd>K</kbd>跳过</button>'
  const [index, text, skip] = bar.children
  skip.onclick = stop
  let step = 0, selected, firstRun, previousNation, previousHit, completedAt, previousText
  function begin() {
    if (!bar.isConnected) {
      const css = document.createElement('style')
      css.textContent = style
      document.head.appendChild(css)
      hud.appendChild(bar)
    }
    step = 1
    selected = firstRun = previousNation = completedAt = undefined
    previousHit = -Infinity
    addEventListener('keydown', skipKey, true)
  }
  function skipKey(e) {
    if (e.code !== 'KeyK' || e.repeat || e.altKey || e.ctrlKey || e.metaKey || e.isComposing) return
    if (!hud.hidden && !pilot.active && !hud.matches('.observing,.drawing')) stop()
  }
  function show(visible) {
    if (bar.hidden === !visible) return
    bar.hidden = !visible
    hud.classList.toggle('learning', visible)
  }
  function stop() {
    if (!step) return
    step = 0
    show(false)
    removeEventListener('keydown', skipKey, true)
  }
  function aim(h) {
    if (!step || pilot.active || !h?.alive) return
    selected = h.fighter ? null : h
    if (step === 3 && selected) step = 4
  }
  function hit(h, time) {
    if (!step || step > 4 || pilot.active || h.fighter) return
    const run = drive.run
    if (step === 1) {
      firstRun = run?.id
      step = 2
    } else if (step === 2) {
      // 星矛接力或一直按住时，第二次自动命中不算主动换舰。
      if (h !== selected && !drive.route && (run?.continuing || firstRun === run?.id)) return
      previousNation = h.n
      step = 3
    } else {
      // 不用数字键也可以点舰、划线或自己转向另一支舰队。
      if (step === 3) {
        if (h.n === previousNation || (run?.continuing && !drive.route)) return
        step = 4
      }
      if (time - previousHit < 3) step = 5
      previousHit = time
    }
    selected = null
  }
  function hint(time, candidate) {
    const rush = drive.rushing
    if (step === 5) return (rush ? '松开结束连穿' : key('R') + ' 立刻折返') + '　' + halt + ' 悬停'
    if (step === 4) {
      if (time - previousHit < 3) return rush ? '已穿过 1 艘　保持连穿' : dash + ' 冲刺　3 秒内再穿一艘'
      if (!drive.enabled) return near + ' 瞄准，' + dash + ' 直冲　3 秒内连穿两艘'
      const who = selected ? nations[selected.n] + '舰队　' : ''
      if (rush) return who + '连穿两艘　' + halt + ' 随时急停'
      return who + '按住 ' + dash + ' 连穿两艘'
    }
    if (step === 3) return key('1') + ' 到 ' + key('5') + '　任选一支舰队' + (rush ? '改道' : '')
    if (!drive.enabled) return near + ' 对准最近舰　' + dash + ' 沿准星直冲'
    if (selected) return '已对准' + nations[selected.n] + '舰队　' + (drive.run ? '冲刺中' : '轻按 ' + dash + ' 贯穿')
    if (step === 2 && rush) return '按 ' + near + ' 改追最近舰　也可以直接点舰'
    if (step === 2 || !candidate?.alive || candidate.fighter)
      return near + ' 对准最近舰　再按 ' + dash + ' 冲刺'
    return '轻按 ' + dash + ' 贯穿前方舰船'
  }
  function draw(time, conceal, candidate, finished) {
    if (!step) return
    if (finished) return stop()
    if (conceal || hud.hidden || pilot.active) return show(false)
    if (!selected?.alive || (drive.enabled && candidate !== selected)) selected = null
    if (step === 5) {
      completedAt ??= time
      if (time - completedAt > 3) return stop()
    }
    show(true)
    if (bar.dataset.step !== String(step)) {
      bar.dataset.step = step
      index.textContent = step === 5 ? '试飞完成' : '试飞 ' + step + ' / 4'
      index.style.setProperty('--done', Math.min(step, 4) * 25 + '%')
      skip.hidden = step === 5
    }
    const prompt = hint(time, candidate)
    if (previousText !== prompt) {
      previousText = prompt
      text.innerHTML = prompt
    }
  }
  return { begin, stop, aim, hit, draw }
}
