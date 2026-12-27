// 独立的轨道相机，共用战斗的行星、月球和太阳，不推进舰队或战斗计时。
import * as T from 'three/webgpu'
const V = (...a) => new T.Vector3(...a)
const { clamp, degToRad, radToDeg } = T.MathUtils
const $ = (id) => document.getElementById(id)
const presets = ['环地飞行', '轨道日出', '月面观测']
export function makeLookout(camera, earth, spin, skyward) {
  const panel = $('panel')
  const radial = V(),
    tangent = V(),
    aim = V(),
    right = V()
  const start = V(-0.325, 0.62, 0.72).normalize()
  const forward = V(0.22, 0.16, -1).projectOnPlane(start).normalize()
  const normal = start.clone().cross(forward)
  const dawn = V(-0.2, 0.5, 0.9).projectOnPlane(skyward.solar).normalize()
  let view = 0,
    time = 0,
    paused = false,
    zoom = 1,
    yaw = 0,
    pitch = 0
  function choose(i) {
    view = i
    time = yaw = pitch = 0
    zoom = 1
    paused = false
    for (let j = 0; j < 3; j++) $('view' + j).setAttribute('aria-pressed', String(i === j))
    $('freeze').textContent = '暂停'
  }
  function pause() {
    paused = !paused
    $('freeze').textContent = paused ? '继续' : '暂停'
  }
  function open(close) {
    const originalNear = camera.near
    camera.near = 5
    panel.className = 'lookout'
    panel.innerHTML =
      '<nav>' +
      presets.map((name, i) => '<button id="view' + i + '">' + name + '</button>').join('') +
      '</nav><button id="exitSky">返回菜单　Esc</button><footer><output id="lens"></output>' +
      '<span>拖动环视　滚轮变焦　空格暂停　H 隐藏界面</span>' +
      '<button id="freeze">暂停</button></footer>'
    for (let i = 0; i < 3; i++) $('view' + i).onclick = () => choose(i)
    $('freeze').onclick = pause
    $('exitSky').onclick = () => {
      camera.near = originalNear
      $('status').hidden = false
      panel.hidden = false
      close()
    }
    earth.position.set(4000, -7600, -8900)
    earth.scale.setScalar(6900)
    choose(0)
  }
  function key(e) {
    const k = e.code
    if (k === 'Escape') $('exitSky').click()
    if (k === 'KeyH') $('status').hidden = panel.hidden = !panel.hidden
    if (k === 'Space') {
      e.preventDefault()
      pause()
    }
    if (/^Digit[1-3]$/.test(k)) choose(Number(k.slice(-1)) - 1)
  }
  function turn(dx, dy) {
    const scale = degToRad(camera.fov) / Math.max(innerHeight, 1)
    yaw -= dx * scale
    pitch = clamp(pitch + dy * scale, -1.45, 1.45)
  }
  function wheel(d) {
    zoom = clamp(zoom * Math.exp(d * 0.0009), view === 2 ? 0.57 : 0.33, 1.65)
  }
  function step(dt) {
    if (!paused) time += dt
    spin(time * (view === 0 ? 1 : 0.32))
    const d = earth.scale.x * (view === 1 ? 1.38 : 1.48)
    const horizon = Math.acos(earth.scale.x / d)
    const sun = skyward.solar
    if (view === 0) {
      radial.copy(start).applyAxisAngle(normal, time * 0.021)
      tangent.crossVectors(normal, radial)
    } else if (view === 1) {
      // 太阳中心在第三秒越过地平线，由实际球面遮挡产生日出。
      const angle = -horizon + (time - 3) * 0.0075
      radial.copy(dawn).multiplyScalar(Math.cos(angle)).addScaledVector(sun, Math.sin(angle))
      tangent.copy(sun).multiplyScalar(Math.cos(angle)).addScaledVector(dawn, -Math.sin(angle))
    } else {
      radial.set(0, 1, 0)
      tangent.copy(skyward.moonDir)
    }
    camera.position.copy(earth.position).addScaledVector(radial, d)
    camera.up.copy(radial)
    const elevation = view === 0 ? -horizon - 0.126 : view === 1 ? -horizon - 0.063 : 0
    aim.copy(tangent).applyAxisAngle(radial, yaw + (view === 1 ? 0.116 : 0))
    right.crossVectors(aim, radial).normalize()
    let angle = clamp(elevation + pitch, -1.55, 1.55)
    if (view === 2)
      angle = clamp(angle, -1.55 + Math.asin(-tangent.y), 1.55 + Math.asin(-tangent.y))
    aim.applyAxisAngle(right, angle)
    camera.lookAt(aim.add(camera.position))
    camera.fov = [54, 38, 1.04][view] * zoom
    camera.updateProjectionMatrix()
    const alt = radToDeg(Math.asin(clamp(radial.dot(sun), -1, 1)) + horizon)
    $('lens').textContent =
      '视场 ' +
      camera.fov.toFixed(view === 2 ? 2 : 1) +
      '°' +
      (view === 2 ? '' : '　/　太阳相对地平线 ' + (alt > 0 ? '+' : '') + alt.toFixed(1) + '°')
  }
  return { open, key, turn, wheel, step }
}
