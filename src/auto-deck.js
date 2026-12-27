import { tactics } from './auto-pilot.js'
import { forms } from './guidance.js'
import style from './auto-style.txt'

const $ = (id) => document.getElementById(id)
export function autoDeck(hud, pilot, drive, powers, actions) {
  const css = document.createElement('style')
  css.textContent = style
  document.head.appendChild(css)
  const root = document.createElement('div')
  root.id = 'pilot'
  root.hidden = true
  hud.appendChild(root)
  const button = (id, label, help) =>
    '<button type="button" id="' + id + '" title="' + help + '">' + label + '</button>'
  root.innerHTML =
    '<div id="pilotCount"><div><small>已击破</small><output></output><span> / 300</span></div><div id="fleetMeter"></div></div>' +
    '<div id="pilotHead"><div><i></i>水滴托管中<span id="pilotPhase"></span></div><h3></h3><div id="pilotShip"></div></div>' +
    '<div id="pilotStrip"><nav aria-label="人机战术">' +
    tactics
      .map(([name, help], i) =>
        button('pilot' + i, '<kbd>' + (i + 6) + '</kbd>' + name, forms[i].name + ' · ' + help),
      )
      .join('') +
    '</nav>' +
    '<nav aria-label="观战控制">' +
    button('pilotCam', '', 'C　切换镜头') +
    button('pilotRate', '', '切换播放速度，L 开关慢镜') +
    button('pilotSound', '', 'M　切换声音') +
    button('pilotPause', 'Ⅱ　暂停', 'Esc　暂停或保存战役') +
    button('pilotManual', '<kbd>I</kbd>接管', '切回手动驾驶，保留本局进度') +
    '</nav></div>'
  const cameras = ['跟随', '全景', '特写']
  const count = root.querySelector('output'),
    name = root.querySelector('h3')
  const phase = $('pilotPhase'),
    ship = $('pilotShip')
  const meters = ['#ff796d', '#6ccaff', '#ffc259', '#cca1ff', '#78ffdb'].map((color, i) => {
    const segment = document.createElement('span')
    segment.innerHTML = '<i style="background:' + color + '"></i>'
    segment.title = ['中国', '美国', '俄罗斯', '英国', '法国'][i] + '舰队击破进度'
    $('fleetMeter').appendChild(segment)
    return segment.firstChild
  })
  const switches = tactics.map((_, i) => {
    const b = $('pilot' + i)
    b.onclick = () => actions.select(i)
    return b
  })
  $('pilotCam').onclick = actions.camera
  $('pilotRate').onclick = actions.rate
  $('pilotPause').onclick = actions.pause
  $('pilotSound').onclick = actions.sound
  const quick = document.createElement('button')
  quick.id = 'takeFlight'
  quick.title = '开启托管，水滴自动索敌并连续贯穿到清场'
  quick.innerHTML = '<kbd>I</kbd>托管水滴'
  quick.onclick = actions.toggle
  hud.appendChild(quick)
  $('pilotManual').onclick = actions.toggle
  const text = (node, t) => {
    if (node.textContent !== t) node.textContent = t
  }
  function refresh() {
    const i = drive.form
    const [title, tip] = tactics[i]
    const tint = forms[i].color
    root.style.setProperty('--tone', tint)
    switches.forEach((b, n) => b.setAttribute('aria-pressed', String(i === n)))
    text(name, forms[i].name + ' · ' + title)
    const btn = $('autoLaunch')
    if (btn) {
      btn.querySelector('span').textContent = pilot.active ? '切回手动驾驶' : '托管水滴'
      btn.title = 'I　' + (pilot.active ? '手动接管' : tip)
    }
    const formsNode = $('forms')
    if (formsNode) {
      formsNode.classList.toggle('isAuto', pilot.active)
      if (btn) formsNode.querySelector('.powerText').innerHTML = '<b>' + title + '</b>' + tip
    }
    if ($('pilotReport')) text($('pilotReport'), '水滴托管　/　' + forms[i].name + ' · ' + title)
  }
  function mount(panel, main, end) {
    const picker = $('forms')
    if (picker && !end) {
      picker.querySelector('#autoLaunch')?.remove()
      picker.querySelectorAll('[data-type]').forEach((b, i) => {
        b.querySelector('span').textContent = forms[i].name + ' · ' + tactics[i][0]
        b.title = tactics[i][1]
      })
      picker.insertAdjacentHTML(
        'beforeend',
        '<button id="autoLaunch"><svg viewBox="0 0 24 24" width="21" height="21" fill="none" stroke="currentColor" stroke-width="1.65" aria-hidden="true"><path d="m4 4 8 8-8 8M12 4l8 8-8 8"/></svg><span></span><kbd>I</kbd></button>',
      )
      $('autoLaunch').onclick = actions.toggle
    }
    if (!main && pilot.active) {
      panel.querySelector('.caption').id = 'pilotReport'
      if (!end) $('go').textContent = '继续托管'
    }
    refresh()
  }
  function show(active) {
    hud.classList.toggle('autopilot', active)
    root.hidden = !active
  }
  function draw(now, remaining, lens, rate, finished, muted) {
    const lost = 300 - remaining.reduce((x, y) => x + y, 0)
    text(count, String(lost).padStart(3, '0'))
    for (let i = 0; i < 5; i++) meters[i].style.transform = 'scaleX(' + (60 - remaining[i]) / 60 + ')'
    const h = pilot.focus
    text(phase, finished ? '完成' : pilot.phase)
    const i = drive.form
    const result = [
      '旗舰优先',
      drive.run ? '第 ' + drive.run.lane + ' 段连穿' : '搜索纵列',
      '子滴击破 ' + powers.stats.wings + ' 艘',
      '震荡击破 ' + powers.stats.echoes + ' 艘',
    ][i]
    text(ship, finished ? '全部舰队已击破' : h?.alive ? h.name : result)
    const cam = $('pilotCam')
    if (cam.dataset.view !== String(lens)) {
      cam.innerHTML = '<kbd>C</kbd>' + cameras[lens]
      cam.dataset.view = String(lens)
    }
    text($('pilotRate'), rate + '×')
    const sound = $('pilotSound')
    if (sound.dataset.muted !== String(muted)) {
      sound.dataset.muted = String(muted)
      sound.setAttribute('aria-label', muted ? '开启声音' : '静音')
      sound.innerHTML =
        '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 9h4l5-4v14l-5-4H3z"/><path d="' +
        (muted ? 'M16 9l6 6m0-6-6 6' : 'M16 8a6 6 0 010 8m3-11a10 10 0 010 14') +
        '"/></svg>'
    }
  }
  return { mount, refresh, show, draw }
}
