// 每个爆点在实际破口或已移动的弹舱附近照亮金属。点光源预算固定，
// 连穿时根据投影面积与余温选择光源，避免给三百艘船各装一组灯。
import * as T from 'three/webgpu'
const V = () => new T.Vector3()
export function blastLights(scene) {
  const lamps = [0, 1].map(() => {
    const lamp = new T.PointLight(0xffbc79, 0, 1, 1.75)
    scene.add(lamp)
    return lamp
  })
  const emitters = Array.from({ length: 2 }, () => ({ p: V(), score: 0 }))
  const up = V(),
    drift = V(),
    p = V()
  const hot = new T.Color(0xffedcf),
    cold = new T.Color(0xff5621)
  function draw(active, camera, quality) {
    for (const a of emitters) a.score = 0
    const limit = quality === 0 ? 1 : 2
    function add(point, L, power, heat) {
      const intensity = power * Math.pow(L, 1.75)
      const score = intensity / (camera.position.distanceToSquared(point) + L * L * 0.12)
      if (score <= 0 || score < emitters[limit - 1].score) return
      const best = score > emitters[0].score
      if (limit === 2 && best) emitters.reverse()
      const a = emitters[best ? 0 : limit - 1]
      a.p.copy(point)
      a.L = L
      a.power = intensity
      a.heat = heat
      a.score = score
    }
    for (const f of active) {
      const { t, ev, scale: L } = f
      if (t > 1.67) continue
      drift.copy(ev.velocity).multiplyScalar(t)
      up.set(0, 1, 0).applyQuaternion(ev.rotation)
      for (let i = 0; i < 2; i++) {
        const age = t - (i ? ev.travel : 0)
        if (age < 0 || age > 0.32) continue
        const shift = L * (0.032 + 0.47 * age)
        p.copy(i ? ev.to : ev.from)
          .add(drift)
          .addScaledVector(ev.v, i ? shift : -shift)
        add(p, L, (i ? 0.284 : 0.21) * Math.exp(-age * 18), Math.exp(-age * 8))
      }
      for (let i = 0; i < ev.bursts.length; i++) {
        const { source, delay, scale } = ev.bursts[i]
        const age = t - delay
        if (age < 0 || age > 1.23) continue
        const start = 1 - Math.exp(-age * 45)
        const brightness = (0.19 + 0.56 * start) * scale * Math.exp(-age * (i ? 5.5 : 3.86))
        const heat = 0.82 * Math.exp(-age * 7.2)
        p.copy(source)
          .add(drift)
          .addScaledVector(up, L * scale * (0.062 + 0.133 * start))
        add(p, L, brightness, heat)
        if (!i && !f.jet) {
          p.copy(source)
            .add(drift)
            .addScaledVector(ev.v, -L * (0.125 + 0.19 * start))
          add(p, L, 0.62 * brightness, heat * 0.78)
        }
      }
    }
    for (let i = 0; i < lamps.length; i++) {
      const slot = emitters[i],
        lamp = lamps[i]
      lamp.intensity = slot.score ? slot.power : 0
      if (!slot.score) continue
      lamp.position.copy(slot.p)
      lamp.color.copy(cold).lerp(hot, slot.heat)
      lamp.distance = slot.L * 0.86
    }
  }
  function clear() {
    for (const lamp of lamps) lamp.intensity = 0
  }
  return { draw, clear }
}
