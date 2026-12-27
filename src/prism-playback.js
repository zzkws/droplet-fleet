import { Vector3 } from 'three/webgpu'
import { beamSpeed } from './prism.js'

// 档案只需要已有的破口坐标和命中时刻。回看或拖动时间轴时，
// 从发射点和实际命中点重建折光，不会再次调用碰撞和计分。
export function prismPlayback() {
  const center = new Vector3(), bursts = []
  const rays = Array.from({length: 6}, () => ({
    from: center, tip: new Vector3(), active: false, age: 0, fade: 0,
  }))
  let burstAge
  function load(hits) {
    bursts.length = 0
    let current
    for (const hit of hits) {
      if (hit.prism) {
        current = { time: hit.time, center: hit.from.clone().lerp(hit.to, .5), impacts: [] }
        bursts.push(current)
      } else if (hit.source === 'prism' && current && hit.time - current.time < .55 && current.impacts.length < rays.length) {
        const start = Math.max(current.time, hit.time - current.center.distanceTo(hit.from) / beamSpeed)
        current.impacts.push({ start, hit })
      }
    }
    seek(-1)
  }
  function seek(t) {
    let i = bursts.length - 1
    while (i >= 0 && t < bursts[i].time) i--
    const current = bursts[i]
    burstAge = current ? t - current.time : Infinity
    if (burstAge < .61) center.copy(current.center)
    for (let n = 0; n < rays.length; n++) {
      const ray = rays[n], item = current?.impacts[n]
      ray.active = !!item && t >= item.start && t - item.hit.time < .19
      if (!ray.active) continue
      const {start, hit} = item
      ray.age = t - start
      ray.fade = Math.max(0, t - hit.time)
      if (t >= hit.time) ray.tip.copy(hit.to)
      else ray.tip.lerpVectors(center, hit.from, ray.age / (hit.time - start))
    }
  }
  return { rays, center, load, seek, get burstAge() { return burstAge } }
}
