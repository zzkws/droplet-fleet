import rush from '../assets/星矛托管.wdr'
import strike from '../assets/人机/01-斩首.wdr'
import line from '../assets/人机/02-贯阵.wdr'
import swarm from '../assets/人机/03-蜂群.wdr'
import wave from '../assets/人机/04-震荡.wdr'
import { forms } from './guidance.js'
import { tactics } from './auto-pilot.js'

// 以下为随游戏收录的四场固定步长实战，时间取各局最后一次舰体击破。
const runs = [
  [strike, '03′43″', '前五次击破均为旗舰'],
  [line, '01′50″', '沿中轴直穿十舰'],
  [swarm, '01′59″', '子滴击破 111 艘'],
  [wave, '02′28″', '冲击波击破 105 艘'],
]
export function autoArchive(dialog, open) {
  const reel = document.createElement('section')
  reel.id = 'pilotRecords'
  reel.innerHTML = '<h3>经典战术回放 <span>每局击破 300 艘</span></h3>'
  const grid = document.createElement('div')
  runs.forEach(([data, time, desc], i) => {
    const b = document.createElement('button')
    b.type = 'button'
    b.style.setProperty('--tone', forms[i].color)
    b.innerHTML =
      '<span>▷　' +
      forms[i].name +
      ' · ' +
      tactics[i][0] +
      '</span><time>' +
      time +
      '</time><em>' +
      desc +
      '</em>'
    b.onclick = () => open(new Blob([data]))
    grid.appendChild(b)
  })
  reel.appendChild(grid)
  const recent = document.createElement('button')
  recent.type = 'button'
  recent.id = 'rushRecord'
  recent.innerHTML =
    '<strong>▷　星矛托管　·　300 连击</strong><span>折光 22 次　/　37.1 秒清场</span>'
  recent.onclick = () => open(new Blob([rush]))
  dialog.querySelector('.media').before(recent, reel)
}
