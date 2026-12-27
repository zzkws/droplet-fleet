import { Vector3, MathUtils } from 'three/webgpu'
import { createPrism } from './prism.js'
import { intercept } from './guidance.js'
const V = (...a) => new Vector3(...a)
const { clamp } = MathUtils
export const cooldown = [0, 0, 1.85, 2.45]
export const waveRadius = 255,
  waveSpeed = 530
const splitSpeed = 2050

// 子滴在发射时选不同的目标，抵达后卸载碰撞并收回。冲击波以实际破口为中心，
// 随时间推进到各舰迎波面的实体部分，不对同一艘舰多次判定。
export function dropPowers(ships, orbit, p, dir, audio) {
  const ready = [0, 0, 0, 0]
  const stats = {}
  const prism = createPrism(ships, orbit, audio, stats)
  const wings = [-1, 1].map((side) => ({
    side,
    active: false,
    returning: false,
    pos: V(),
    launchDir: V(),
    velocity: V(),
    trail: Array.from({ length: 16 }, () => V()),
  }))
  const delta = V(),
    vec = V(),
    right = V(),
    up = V()
  const pulse = { active: false, center: V(), normal: V(), t: 0, radius: 0, left: 0 }
  function reset() {
    prism.reset()
    ready.fill(0)
    pulse.active = false
    for (const w of wings) {
      w.active = false
      w.target = null
    }
    Object.assign(stats, { splits: 0, wings: 0, waves: 0, echoes: 0 })
  }
  reset()
  function charge(form, now) {
    return !cooldown[form] ? 1 : clamp(1 - (ready[form] - now) / cooldown[form], 0, 1)
  }
  function basis() {
    right.set(-dir.z, 0, dir.x)
    if (right.lengthSq() < 0.0001) right.set(1, 0, 0)
    right.normalize()
    up.crossVectors(right, dir).normalize()
  }
  function wingGoal(w, center, primary, exclude) {
    let best = Infinity,
      chosen
    for (const h of ships) {
      if (!h.alive || h === primary || h === exclude) continue
      const distance = delta.subVectors(h.pos, center).length()
      if (distance > 450 || distance < 5) continue
      const lateral = delta.dot(right) * w.side
      const z = vec.subVectors(h.pos, p).normalize().dot(dir)
      if (z < -0.08) continue
      // 优先分向左右舷，避免主滴和两枚子滴穿过同一艘。
      const score = distance + 0.04 * p.distanceTo(h.pos) - 0.28 * lateral + (lateral < 42 ? 132 : 0)
      if (score < best) {
        best = score
        chosen = h
      }
    }
    return chosen
  }
  function preview(primary, now) {
    if (!primary || ready[2] > now || wings.some((w) => w.active)) return []
    basis()
    const a = wingGoal(wings[0], primary.pos, primary)
    const b = wingGoal(wings[1], primary.pos, primary, a)
    return [a, b]
  }
  function split(primary, now) {
    if (ready[2] > now || wings.some((w) => w.active)) return
    const destinations = preview(primary, now)
    if (!destinations.some(Boolean)) return
    for (const [i, w] of wings.entries()) {
      const h = destinations[i]
      if (!h) continue
      w.active = true
      w.returning = false
      w.target = h
      w.age = 0
      w.pos
        .copy(p)
        .addScaledVector(right, 1.08 * w.side)
        .addScaledVector(up, w.side * 0.24)
        .addScaledVector(dir, -0.36)
      w.launchDir
        .copy(dir)
        .addScaledVector(up, 0.055)
        .addScaledVector(right, 0.072 * w.side)
        .normalize()
      w.velocity.copy(dir)
      for (const x of w.trail) x.copy(w.pos)
      w.limit = Math.min(3.3, 0.5 + w.pos.distanceTo(h.pos) / 1120)
      w.outTime = Math.min(0.23, (w.pos.distanceTo(h.pos) / splitSpeed) * 0.64)
      w.flySpeed = splitSpeed
    }
    stats.splits++
    ready[2] = now + cooldown[2]
    audio.play('flyby', 0.44)
  }
  function launch(run, now) {
    if (run.form === 2 && run.focus) {
      split(run.focus, now)
      run.spent = true
    }
  }
  function contact(ev, run, now) {
    if (run?.rush) {
      prism.contact(ev, run)
      // 持续贯穿会回收一部分形态充能，子滴未收回和波面尚未消退时不会重发。
      for (const i of [2, 3]) ready[i] -= .13 * prism.level
    }
    if (!run || run.spent) return
    if (run.form === 2) split(ev.h, now)
    if (run.form === 3 && now >= ready[3] && !pulse.active) {
      ev.tidal = true
      pulse.active = true
      pulse.t = pulse.radius = 0
      pulse.left = 4
      pulse.center.copy(ev.from)
      pulse.normal.copy(ev.v)
      ready[3] = now + cooldown[3]
      stats.waves++
      audio.play('collapse', 0.36)
    }
    run.spent = true
  }
  function updateWing(w, dt, events) {
    w.age += dt
    const h = w.target
    if (!h?.alive || w.age > w.limit) w.returning = true
    for (let i = w.trail.length - 1; i > 0; i--) w.trail[i].copy(w.trail[i - 1])
    w.trail[0].copy(w.pos)
    if (w.returning) {
      const gap = delta.subVectors(p, w.pos).length()
      const step = Math.max(2900, gap * 5) * dt
      if (gap < step + 2 || w.age > w.limit + 1.2) {
        w.active = false
        w.target = null
        return
      }
      w.velocity.copy(delta).normalize()
      w.pos.addScaledVector(w.velocity, step)
      return
    }
    intercept(h, w.pos, w.flySpeed, delta)
    const remaining = delta.length()
    w.velocity.copy(delta).normalize()
    if (w.age < w.outTime) {
      // 开始时向外分离，最后一段纯追踪。两条路径各自做连续扫掠。
      w.velocity.lerp(w.launchDir, 1 - Math.pow(w.age / w.outTime, 1.7)).normalize()
    }
    const step = Math.min(w.flySpeed * dt, remaining + 3)
    const event = orbit.sweep(w.pos, w.velocity, step).sort((a, b) => a.entry - b.entry)[0]
    if (event) {
      event.source = 'wing'
      event.speed = w.flySpeed
      events.push(event)
      w.pos.copy(event.from)
      w.returning = true
    } else w.pos.addScaledVector(w.velocity, step)
  }
  function updatePulse(dt, events) {
    const last = pulse.radius
    pulse.t += dt
    pulse.radius = Math.min(waveRadius, pulse.t * waveSpeed)
    const width = pulse.radius - last
    if (width > 0 && pulse.left > 0) {
      for (const h of ships) {
        if (!h.alive) continue
        const d = delta.subVectors(h.pos, pulse.center).length()
        if (d > pulse.radius + h.L * 0.65 || d + h.L * 0.65 < last || d < 0.0001) continue
        // 使用与主滴相同的局部舰体包围盒，不修改包围盒大小。
        const hit = orbit
          .sweep(pulse.center, delta.divideScalar(d), pulse.radius)
          .find((e) => e.h === h)
        if (!hit) continue
        hit.entry = clamp((pulse.radius * hit.entry - last) / width, 0, 1)
        hit.source = 'pulse'
        hit.speed = waveSpeed
        events.push(hit)
      }
    }
    if (pulse.t > waveRadius / waveSpeed + 0.23) pulse.active = false
  }
  function step(dt, events) {
    for (const w of wings) if (w.active) updateWing(w, dt, events)
    if (pulse.active) updatePulse(dt, events)
    prism.step(dt, events)
  }
  function accept(ev) {
    if (ev.source === 'pulse') {
      if (pulse.left <= 0) return false
      pulse.left--
      stats.echoes++
    } else if (ev.source === 'wing') stats.wings++
    else if (ev.source === 'prism') prism.accept()
    return true
  }
  return { wings, pulse, prism, charge, step, accept, launch, contact, preview, stats, reset }
}
