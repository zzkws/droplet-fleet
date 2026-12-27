import { Vector3 } from 'three/webgpu'
import { forms } from './guidance.js'
import { cooldown } from './drop-powers.js'
import { rushHUD } from './rush-hud.js'
import styles from './drive-style.txt'

const glyphs = [
  '<path d="M38 12C24 13 17 21 10 20a8.1 8.1 0 0 1 0-16c7-1 14 7 28 8Z"/><path d="M6 11q2-6 10-4" opacity=".6"/>',
  '<path d="m2 12 29-9-8 6 15 3-15 3 8 6Z"/><path d="M5 12h27"/>',
  '<path d="M30 12c-6 0-13 5-19 5a5 5 0 1 1 0-10c6 0 13 5 19 5Zm7-8c-5 0-8 3-12 3a3 3 0 0 1 0-6c4 0 7 3 12 3Zm0 16c-5 0-8 3-12 3a3 3 0 0 1 0-6c4 0 7 3 12 3Z"/>',
  '<circle cx="20" cy="12" r="6"/><ellipse transform="rotate(-24 20 12)" cx="20" cy="12" rx="17" ry="5"/><path d="M11 12a9 9 0 0 1 14-8m4 8a9 9 0 0 1-14 8"/>',
]
function icon(i) {
  return (
    '<svg aria-hidden="true" viewBox="0 -1 40 26" fill="none" stroke="currentColor" stroke-width="1.45" stroke-linejoin="round" stroke-linecap="round">' +
    glyphs[i] +
    '</svg>'
  )
}
export function driveHUD(hud, drive, powers, switchForm) {
  const style = document.createElement('style')
  style.textContent = styles
  document.head.appendChild(style)
  const meter = rushHUD(hud, powers.prism)
  const dock = document.createElement('section')
  dock.id = 'drive'
  dock.innerHTML =
    '<div id="formGlyph"></div><div><div id="formName"></div><div id="formStatus"></div><div id="formEnergy"><i></i></div></div>'
  hud.appendChild(dock)
  const name = dock.querySelector('#formName'),
    glyph = dock.querySelector('#formGlyph')
  const status = dock.querySelector('#formStatus'),
    bar = dock.querySelector('i')
  const mark = document.getElementById('mark')
  const picker = document.createElement('section')
  picker.id = 'forms'
  picker.setAttribute('aria-label', '水滴形态')
  picker.innerHTML =
    '<div class="variants">' +
    forms
      .map(
        (f, i) =>
          '<button data-type="' +
          i +
          '" aria-label="' +
          (6 + i) +
          ' ' +
          f.name +
          ' ' +
          f.tip +
          '">' +
          '<sup>' +
          (6 + i) +
          '</sup>' +
          icon(i) +
          '<span>' +
          f.name +
          '</span></button>',
      )
      .join('') +
    '</div><div class="powerText"></div>'
  const buttons = Array.from(picker.querySelectorAll('button'))
  buttons.forEach((b, i) => (b.onclick = (e) => {
    switchForm(i)
    if (e.detail) b.blur()
  }))
  const help = document.getElementById('help')
  const pointer = document.createElement('div')
  pointer.id = 'pointTarget'
  pointer.hidden = true
  pointer.innerHTML = '<span></span>'
  hud.appendChild(pointer)
  const label = pointer.firstChild
  const secondary = powers.wings.map(() => {
    const element = document.createElement('div')
    element.className = 'splitMark'
    element.hidden = true
    hud.appendChild(element)
    return element
  })
  const point = new Vector3()
  let changeTime = -10
  function refresh(t = -10) {
    changeTime = t
    const i = drive.form,
      f = forms[i]
    buttons.forEach((b, k) => b.setAttribute('aria-pressed', String(i === k)))
    picker.style.setProperty('--tint', f.color)
    dock.style.setProperty('--tint', f.color)
    hud.style.setProperty('--rush-tint', f.color)
    picker.querySelector('.powerText').innerHTML = '<b>' + f.action + '</b>' + f.tip
    glyph.innerHTML = icon(i)
    name.innerHTML = f.name + '<kbd>Tab</kbd><small>切换</small>'
    mark.style.setProperty('--tint', f.color)
    pointer.style.setProperty('--tint', f.color)
  }
  refresh()
  function mount(panel, main) {
    panel.appendChild(picker)
    picker.className = main ? 'selectForm' : 'pausedForm'
    refresh()
  }
  function update(t, conceal, c, candidate, hover) {
    pointer.hidden = !hover || conceal
    if (!pointer.hidden) {
      const { x, y, h } = hover
      pointer.style.left = x + 'px'
      pointer.style.top = y + 'px'
      label.style.left = x < innerWidth - 155 ? '36px' : 'auto'
      label.style.right = x < innerWidth - 155 ? 'auto' : '36px'
      label.style.top = y > 45 ? '-12px' : '23px'
      const id = h.name.split(/\s+/).pop()
      const text = '点击追击　' + (h.fighter ? '隼影 ' : '') + id
      if (label.textContent !== text) label.textContent = text
    }
    for (const el of secondary) el.hidden = true
    dock.hidden = !!conceal
    if (conceal) return
    const i = drive.form,
      r = drive.run,
      charge = powers.charge(i, t)
    if (t >= changeTime && t - changeTime < 2.3 && !drive.run) {
      const tip = !drive.enabled && i < 2
        ? (i === 1 ? '空格直冲 1510 米' : '空格直冲 960 米') + '，F 开启追击'
        : forms[i].tip
      help.innerHTML = '<span>' + forms[i].name + '　·　' + tip + '</span>'
    }
    const primary = hover?.h || candidate
    if (i === 2 && primary && !drive.run && charge === 1) {
      powers.preview(primary, t).forEach((h, j) => {
        if (!h) return
        point.copy(h.pos).project(c)
        if (point.z > 1 || point.z < 0 || Math.abs(point.x) > 0.94 || Math.abs(point.y) > 0.84) return
        const el = secondary[j]
        el.hidden = false
        el.style.left = 50 + point.x * 50 + '%'
        el.style.top = 50 - point.y * 50 + '%'
      })
    }
    const lock = drive.tracking?.alive
    mark.dataset.capture = lock ? 'pursuit' : candidate ? 'ready' : 'free'
    const state = !drive.enabled
      ? '手动'
      : lock
        ? r
          ? '追击中'
          : '贴近中'
        : r
          ? r.hit
            ? '穿出'
            : '直冲'
          : candidate
            ? '可追击'
            : '寻标'
    const skill =
      charge < 1
        ? '充能 ' + ((1 - charge) * cooldown[i]).toFixed(1) + ' s'
        : i === 1 && r?.form === 1 && r.guided
          ? '连穿 ' + r.lane + ' / 4'
          : i === 2 && powers.wings.some((w) => w.active)
            ? '子滴在外'
            : i === 0
              ? '单舰贯穿'
              : forms[i].action
    const text = r?.rush
      ? (i === 0 ? '镜面贯穿' : skill) + '　·　' + (drive.route ? '划线连穿' : drive.rushing ? '自动连穿' : '穿出')
      : skill + '　·　' + state
    if (status.textContent !== text) status.textContent = text
    bar.style.transform = 'scaleX(' + charge + ')'
  }
  function telemetry(t) {
    const r = drive.run
    return {
      form: drive.form,
      assist: drive.enabled,
      rushing: drive.rushing,
      queued: drive.route?.filter(h => h.alive).map(h=>h.name),
      level: powers.prism.level,
      meter: powers.prism.charge,
      streak: powers.prism.streak,
      burstAge: powers.prism.burstAge,
      burstHits: powers.prism.burstHits,
      focus: drive.tracking?.name,
      run: r?.id,
      lane: r?.lane,
      hit: r?.hit,
      remaining: r?.left,
      charge: powers.charge(drive.form, t),
      activeWings: powers.wings.filter((w) => w.active).length,
      radius: powers.pulse.active ? powers.pulse.radius : 0,
      ...drive.stats,
      ...powers.stats,
    }
  }
  return { mount, refresh, update, telemetry, meter }
}
