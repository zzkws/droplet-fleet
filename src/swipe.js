import { Vector3 } from 'three/webgpu'
import { capacity } from './prism.js'

// 右键划过的是一个定格的三维战场。按像素插值补齐快速划线，逐次用与点选
// 相同的射线拾取最近舰体。航线只存目标，真正出击时舰船照常规避。
export function swipeOrder(hud, camera, picking, audio) {
  const overlay = document.createElement('div')
  overlay.id = 'swipe'
  overlay.hidden = true
  overlay.innerHTML =
    '<svg><polyline class="stroke"/><polyline class="course"/></svg>' +
    '<div class="swipeInfo"><small>航线锁定</small><b></b><span>划过舰体，松开右键连穿　·　Esc 取消</span></div>'
  hud.appendChild(overlay)
  const line = overlay.querySelector('.stroke')
  const course = overlay.querySelector('.course')
  const count = overlay.querySelector('b')
  const slots = Array.from({length: capacity}, (_,i) => {
    const mark = document.createElement('i')
    mark.textContent = i + 1
    overlay.appendChild(mark)
    return mark
  })
  const point = new Vector3(), targets = [], path = [], marks = []
  let pointer, prevX, prevY
  function select(x, y) {
    if (targets.length >= capacity) return
    const h = picking.swipe(x, y)
    if (!h || targets.includes(h)) return
    point.copy(h.pos).project(camera)
    const u = (point.x + 1) * innerWidth / 2
    const v = (1 - point.y) * innerHeight / 2
    // 大舰横跨画面边缘时将标记留在划过处。被完全遮住的舰艇不穿透选取。
    if (u > 20 && u < innerWidth - 20 && v > 22 && v < innerHeight - 22) {
      x = u
      y = v
    }
    if (marks.some(m => Math.hypot(m.x-x,m.y-y)<Math.min(66, Math.max(34, innerHeight*.066)))) return
    const slot = slots[targets.length]
    targets.push(h)
    marks.push({ x, y })
    slot.style.left = x+'px'
    slot.style.top = y+'px'
    slot.hidden = false
    count.textContent = targets.length + ' / ' + capacity
    course.setAttribute('points', marks.map(m => m.x + ',' + m.y).join(' '))
    audio.play(targets.length === capacity ? 'climb' : 'lock', .78, (x/innerWidth-.5)*1.3)
  }
  function move(e) {
    if (pointer !== e.pointerId) return
    const x=e.clientX,y=e.clientY
    const steps = Math.ceil(Math.hypot(x-prevX, y-prevY)/7)
    for (let i=1; i<=steps && targets.length<capacity; i++)
      select(prevX+(x-prevX)*i/steps, prevY+(y-prevY)*i/steps)
    if (steps) {
      path.push(x+','+y)
      if (path.length > 160) path.shift()
      line.setAttribute('points',path.join(' '))
    }
    prevX=x
    prevY=y
  }
  function begin(e) {
    pointer=e.pointerId
    targets.length=marks.length=path.length=0
    for (const slot of slots) slot.hidden=true
    course.setAttribute('points','')
    line.setAttribute('points','')
    hud.classList.add('drawing')
    overlay.hidden=false
    count.textContent='0 / '+capacity
    audio.update(0)
    prevX=e.clientX
    prevY=e.clientY
    path.push(prevX+','+prevY)
    select(prevX,prevY)
  }
  function cancel() {
    pointer = undefined
    overlay.hidden=true
    hud.classList.remove('drawing')
  }
  function end(e) {
    if (pointer !== e.pointerId) return []
    move(e)
    cancel()
    return targets.slice()
  }
  return {begin, move, cancel, end, get active(){return pointer!==undefined}}
}
