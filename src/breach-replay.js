// 舰艇图鉴的可拖动解体演示。写入的是图鉴实例，不改巡逻坐标、存活表和战斗随机序列。
import * as T from 'three/webgpu'
import { intersectShip } from './impact.js'

const $ = (id) => document.getElementById(id)
const V = (...a) => new T.Vector3(...a)
const end = 3.8
export function breachReplay(ship, parts, effects, restore) {
  const h = { ...ship, parts }
  // 略带横向分量的一发从舷侧打进龙骨。包围盒与战斗共用初始局部坐标。
  const path = V(-0.155, 0.038, -1).normalize()
  const ray = h.home.clone().addScaledVector(path, -h.L)
  const hit = intersectShip(h.staticHull, ray, path, 2 * h.L)
  let state,
    paused = false,
    seek = null
  const range = $('blastClock'),
    caption = $('blastStage'),
    toggle = $('blastPlay')
  function rewind(quiet) {
    effects.clear()
    const event = {
      h,
      rotation: new T.Quaternion(),
      center: V(),
      velocity: V(),
      v: path.clone(),
      from: hit.from.clone().sub(h.home),
      to: hit.to.clone().sub(h.home),
      speed: 1450,
      replaySeed: 0.38 + 1.82 * h.n + 0.193 * h.k,
      quiet,
    }
    state = effects.start(event)
  }
  function display() {
    const t = state.t
    const [first, second, third] = state.ev.bursts
    const phase =
      t < state.ev.travel
        ? '入射'
        : t < first.delay
          ? '穿出'
          : t < second.delay
            ? '龙骨断裂'
            : t < third.delay
              ? '舱段殉爆'
              : t < 1.18
                ? '二次殉爆'
                : t < 2.25
                  ? '碎片扩散'
                  : '断面冷却'
    range.value = String(Math.round(t * 1000))
    caption.textContent = phase + '　' + t.toFixed(3) + ' s'
    toggle.textContent = t >= end ? '重播' : paused ? '继续' : '暂停'
    $('blastAgain').hidden = t >= end
  }
  function play() {
    if (state.t >= end) {
      rewind(false)
      paused = false
      seek = null
    } else paused = !paused
    display()
  }
  toggle.onclick = play
  range.oninput = () => {
    paused = true
    seek = Number(range.value) / 1000
  }
  $('blastReset').onclick = restore
  $('blastAgain').onclick = () => {
    paused = false
    seek = null
    rewind(false)
    display()
  }
  effects.root.visible = true
  rewind(false)
  display()
  function step(dt) {
    if (seek !== null) {
      // 回拖时用同一粒子种子从零时刻重建，正向寻址直接按绝对时间积分。
      if (seek < state.t) rewind(true)
      effects.step(Math.max(0, seek - state.t), true)
      seek = null
    } else if (!paused) {
      const speed = state.t < 0.83 ? 0.23 : state.t < 1.6 ? 0.45 : 0.82
      effects.step(Math.min(end - state.t, Math.min(dt, 0.068) * speed))
      if (state.t >= end) paused = true
    }
    display()
    return state.t
  }
  function draw(camera, quality) {
    camera.updateMatrixWorld()
    effects.draw(camera, Math.max(1, quality))
  }
  return {
    draw,
    step,
    play,
    close() {
      effects.clear()
    },
  }
}
