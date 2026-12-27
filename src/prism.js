import { Vector3 } from 'three/webgpu'
import { intercept } from './guidance.js'

// 长按时，主滴的实际穿入提供动能。光束不回充，单个破口最多产生一轮折光。
export const capacity = 8
export const beamSpeed = 2700
const speed = beamSpeed, radius = 620
export function createPrism(ships, orbit, audio, stats) {
  const center = new Vector3(), dir = new Vector3()
  const rays = Array.from({ length: 6 }, () => ({
    from: new Vector3(), tip: new Vector3(), active: false, target: null,
  }))
  let streak, age, charge, burstAge, level, burstHits
  function reset() {
    age = burstAge = Infinity
    charge = streak = level = burstHits = 0
    for (const ray of rays) {
      ray.active = false
      ray.target = null
    }
    Object.assign(stats, { bursts: 0, refracted: 0, peak: 0 })
  }
  reset()

  function discharge(ev) {
    const goals = []
    center.lerpVectors(ev.from, ev.to, 0.5)
    for (const h of ships) {
      if (!h.alive) continue
      const distance = dir.subVectors(h.pos, center).length()
      if (distance > radius || distance < 1) continue
      // 将正前方留给主滴，先从两翼炸开。
      const ahead = dir.dot(ev.v) / distance
      goals.push({ h, score: distance + (ahead > .84 ? 390 : 0) })
    }
    if (!goals.length) return
    goals.sort((a, b) => a.score - b.score)
    burstAge = charge = burstHits = 0
    stats.bursts++
    ev.prism = true
    for (let i = 0; i < rays.length; i++) {
      const ray = rays[i]
      ray.active = !!goals[i]
      ray.target = goals[i]?.h
      ray.from.copy(center)
      ray.tip.copy(center)
      ray.age = -i * .018
      ray.fade = 0
    }
    audio.play('prism')
  }
  function contact(ev, run) {
    streak++
    age = 0
    charge = Math.min(capacity, charge + 1)
    const rank = streak >= 6 ? 2 : streak >= 3 ? 1 : 0
    if (rank > level) {
      level = rank
      stats.peak = Math.max(stats.peak, rank)
      audio.play('climb', rank === 2 ? .88 : .66)
    }
    if (charge < capacity || burstAge <= .55) return
    // 星矛托管先穿完眼前的纵列，再从队列尽头向侧面释放蓄满的折光。
    // 沿航向作一次近距搜索，不会提前拦截下一艘要贯穿的战舰。
    if (run?.pilot && run.form === 1 && ships.some(h => {
      if (!h.alive) return false
      const d = dir.subVectors(h.pos, ev.to).length()
      return d < 500 && dir.dot(ev.v) > d * .962
    })) return
    discharge(ev)
  }
  function step(dt, events) {
    age += dt
    burstAge += dt
    if (age >= 3) charge = streak = level = 0
    if (burstAge > .75) return
    for (const ray of rays) {
      if (!ray.active) continue
      ray.age += dt
      if (ray.age <= 0) continue
      if (!ray.target?.alive || ray.age > .34) {
        ray.target = null
        ray.fade += dt
        if (ray.fade >= .19) ray.active = false
        continue
      }
      // 一次物理子步内依发射时刻截取真实飞行长度。若途中有遮挡，先击中近舰。
      const duration = Math.min(ray.age, dt)
      intercept(ray.target, ray.tip, speed, dir)
      const length = Math.min(duration * speed, dir.length() + 2)
      dir.normalize()
      const hit = orbit.sweep(ray.tip, dir, length).sort((a, b) => a.entry - b.entry)[0]
      if (hit) {
        hit.source = 'prism'
        hit.speed = speed
        hit.entry = 1 - (1 - hit.entry) * duration / dt
        ray.tip.copy(hit.to)
        ray.target = null
        events.push(hit)
      } else ray.tip.addScaledVector(dir, length)
    }
  }
  function accept() {
    stats.refracted++
    burstHits++
  }
  return {
    rays, center, reset, step, accept, contact,
    get streak() { return streak },
    get age() { return age },
    get level() { return level },
    get charge() { return charge },
    get burstAge() { return burstAge },
    get burstHits() { return burstHits },
  }
}
