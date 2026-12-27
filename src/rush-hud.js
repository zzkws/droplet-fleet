import { capacity } from './prism.js'
import styles from './rush-style.txt'

// 连穿期间只突出连击总数、折光蓄能和刚刚触发的爆发。脉冲跟随游戏时间，暂停也会定格。
export function rushHUD(hud, prism) {
  const sheet = document.createElement('style')
  sheet.textContent = styles
  document.head.appendChild(sheet)
  const display = document.createElement('section')
  display.id = 'rushMeter'
  display.hidden = true
  display.innerHTML =
    '<div class="surgeCombo"><small>连击</small><i>×</i><b></b><span></span></div>' +
    '<div class="surgeBar"><small>折光</small><div>' + '<i></i>'.repeat(capacity) + '</div></div>'
  hud.appendChild(display)
  const number = display.querySelector('b')
  const tag = display.querySelector('span')
  const bars = [...display.querySelectorAll('.surgeBar i')]
  let previous = -1
  return function update(active, combo, age, cleared) {
    hud.classList.toggle('rushing', active)
    display.hidden = !active || !combo
    if (display.hidden) return
    const firing = prism.burstAge < .74
    const phase = cleared ? 'clear' : firing ? 'firing' : 'flight'
    const label = cleared ? '全阵击破' : firing
      ? '折光' + (prism.burstHits ? ' +' + prism.burstHits : '爆发')
      : ['连续贯穿', '加速 +22%', '超载 +44%'][prism.level]
    if (number.textContent !== String(combo)) number.textContent = combo
    if (tag.textContent !== label) tag.textContent = label
    if (display.dataset.phase !== phase) display.dataset.phase = phase
    const value = prism.burstAge < .15 ? capacity : prism.charge
    if (previous !== value) {
      previous = value
      bars.forEach((el,i) => el.classList.toggle('filled', i < value))
    }
    number.style.transform = 'scale(' + (1 + .14 * Math.exp(-age * 19)) + ')'
  }
}
