import { blastLights } from './flash-light.js'
import { wreckFittings } from './fittings.js'
import * as T from 'three/webgpu'
const V = (...a) => new T.Vector3(...a)
export function intersectShip(h, p, v, dist) {
  // 用射线参数裁剪移动线段，按整艘舰的包围盒集合取最早入口和最远出口。
  let entry = Infinity,
    exit = -1
  if (h.pos.distanceToSquared(p) > (dist + h.L) ** 2) return
  for (let b of h.bounds) {
    let a = 0,
      z = Infinity
    for (let k of ['x', 'y', 'z']) {
      let d = v[k],
        lo = b.min[k] - p[k],
        hi = b.max[k] - p[k]
      if (Math.abs(d) < 1e-9) {
        if (lo > 0 || hi < 0) {
          z = -1
          break
        }
        continue
      }
      if (d < 0) [lo, hi] = [hi, lo]
      a = Math.max(a, lo / d)
      z = Math.min(z, hi / d)
      if (a > z) break
    }
    if (z >= a) {
      entry = Math.min(entry, a)
      exit = Math.max(exit, z)
    }
  }
  if (entry <= dist)
    return {
      h,
      entry,
      exit,
      from: p.clone().addScaledVector(v, entry),
      to: p.clone().addScaledVector(v, exit),
      v: v.clone(),
    }
}

import { splitFighter } from './airloss.js'
import { fracturePool } from './fracture.js'
import { createFireballs } from './fireball.js'
import { createSpall } from './spall.js'
const { smoothstep, clamp } = T.MathUtils,
  Z = V(0, 0, 1)
function glowTexture() {
  const d = document.createElement('canvas')
  d.width = d.height = 128
  const ctx = d.getContext('2d')
  const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64)
  for (let [x, a] of [
    [0, 1],
    [0.03, 0.98],
    [0.095, 0.65],
    [0.18, 0.26],
    [0.42, 0.09],
    [0.8, 0.013],
    [1, 0],
  ])
    g.addColorStop(x, 'rgba(255,255,255,' + a + ')')
  ctx.fillStyle = g
  ctx.fillRect(0, 0, 128, 128)
  return new T.CanvasTexture(d)
}
// 真空里只有喷出的气体和熔滴携带发光前缘，阴影处断开成不连续的弧段。
function pressureGeometry() {
  const pos = [],
    colors = [],
    idx = []
  const rings = [
    [0.57, 0],
    [0.84, 0.05],
    [0.93, 0.17],
    [0.989, 0.41],
    [1, 0.09],
    [1.03, 0],
  ]
  const n = 256
  for (let i = 0; i <= n; i++) {
    const a = (Math.PI * 2 * i) / n
    const k = 0.48 + 0.39 * Math.cos(7 * a) + 0.28 * Math.sin(13 * a) + 0.18 * Math.sin(49 * a)
    const light = Math.pow(clamp(k, 0, 1), 2)
    const spread = 1 + 0.063 * Math.cos(5 * a) + 0.042 * Math.sin(11 * a) + 0.016 * Math.sin(72 * a)
    for (let j = 0; j < rings.length; j++) {
      const [r, v] = rings[j]
      const reach = r * spread * (1 + 0.013 * Math.sin(31 * a + j * 1.7))
      pos.push(Math.cos(a) * reach, Math.sin(a) * reach, 0.041 * Math.sin(5 * a) + 0.077 * r * r)
      colors.push(1.5 * v * light, 0.73 * v * light, 0.25 * v * light)
      if (i && j) {
        const k = pos.length / 3 - 1
        idx.push(k - 7, k - 6, k, k - 7, k, k - 1)
      }
    }
  }
  const g = new T.BufferGeometry()
  g.setAttribute('position', new T.Float32BufferAttribute(pos, 3))
  g.setAttribute('color', new T.Float32BufferAttribute(colors, 3))
  g.setIndex(idx)
  g.computeVertexNormals()
  return g
}
export function impacts(scene, audio, write, zero, rng, sharedLights) {
  const root = new T.Group()
  const pool = fracturePool(root, write, zero)
  const fittings = wreckFittings(root)
  const plasma = createFireballs(root),
    spall = createSpall(root)
  const active = [],
    flashPool = [],
    tex = glowTexture(),
    ringGeo = pressureGeometry()
  const add = { transparent: true, blending: T.AdditiveBlending, depthWrite: false, toneMapped: false }
  const lights = sharedLights || blastLights(scene)
  const stats = { hits: 0, split: 0, loose: 0, explosions: 0, lastSplit: 0 }
  scene.add(root)
  const drift = V()
  function lens() {
    if (flashPool.length) {
      const r = flashPool.pop()
      r.group.visible = true
      return r
    }
    const group = new T.Group()
    const ring = new T.Mesh(
      ringGeo,
      new T.MeshBasicMaterial({ ...add, vertexColors: true, side: T.DoubleSide }),
    )
    function dot(color) {
      const o = new T.Sprite(new T.SpriteMaterial({ ...add, map: tex, color }))
      o.renderOrder = 4
      group.add(o)
      return o
    }
    group.add(ring)
    root.add(group)
    return {
      group,
      ring,
      a: dot(0xffc471),
      b: dot(0xffe8c8),
      core: dot(0xff7a1a),
      line: dot(0xffd499),
      sun: dot(0xffb54a),
    }
  }
  function release(a) {
    if (!a.glow) return
    a.glow.group.visible = false
    flashPool.push(a.glow)
    a.glow = null
  }
  function makeEvent(ev) {
    ev.seed = ev.replaySeed ?? 0.03 + 12 * rng()
    let state = (ev.seed * 87654321) | 0
    const random = () => ((state = (Math.imul(state, 1664525) + 1013904223) | 0) >>> 0) / 4294967296
    const { jet, from, to, h, center, rotation } = ev
    const mid = from.clone().lerp(to, 0.5)
    ev.travel = jet ? 0.012 : clamp(from.distanceTo(to) / Math.max(360, ev.speed), 0.021, 0.14)
    const main = jet ? 0.047 : Math.max(0.128, ev.travel + 0.055)
    ev.bursts = [{ source: mid, delay: main, scale: jet ? 1 : 1.16 }]
    if (!jet) {
      let side = random() > 0.37 ? -1 : 1
      for (let i = 0; i < 2; i++, side *= -1) {
        const delay = (i ? 0.635 : 0.408) + random() * 0.106
        // 先选舰艏或舰艉，breakHull 再用起爆时的姿态回填舱位。
        const source = V(side * 0.35 * h.L, 0, 0)
          .applyQuaternion(rotation)
          .add(center)
        ev.bursts.push({ source, delay, scale: side < 0 ? 0.85 : 0.7 })
      }
    }
    const hull = jet ? splitFighter(root, ev, random) : pool.breakHull(ev, random)
    const f = { ev, center: mid, t: 0, age: 0, hull, glow: lens(), main, scale: h.L, jet }
    if (!jet) {
      stats.hits++
      stats.split += hull.split
      stats.loose += hull.chunks
      stats.lastSplit = hull.split
      if (!ev.quiet) audio.play('pierce', h.k < 2 ? 1 : 0.88)
    }
    const { ring } = f.glow
    ring.quaternion.setFromUnitVectors(Z, ev.v)
    ring.rotateZ(ev.seed)
    plasma.emit(ev)
    spall.emit(ev)
    active.push(f)
    return f
  }
  function jet(j, dir) {
    const h = { L: j.length, k: 6, n: 1 }
    const from = j.contact.clone()
    const velocity = j.vel.clone().multiplyScalar(0.43)
    makeEvent({
      jet: true,
      center: j.pos.clone(),
      from,
      to: from.clone().addScaledVector(dir, 0.49 * h.L),
      v: dir.clone(),
      rotation: j.quat.clone(),
      velocity,
      h,
      speed: 1450,
    })
  }
  function step(dt, quiet = false) {
    plasma.step(dt)
    spall.step(dt)
    for (const f of active) {
      const { t, ev, jet } = f
      const now = t + dt
      if (!quiet && !jet) {
        if (t < ev.travel && now >= ev.travel) audio.play('exit')
        if (t < 0.282 && now >= 0.282) audio.play('fracture')
      }
      for (let i = 0; i < ev.bursts.length; i++) {
        let q = ev.bursts[i]
        if (t < q.delay && now >= q.delay) {
          stats.explosions++
          if (!quiet && !jet) audio.play(i ? 'secondary' : 'boom', i ? q.scale : 0.97)
        }
      }
      f.t = now
    }
  }
  function flash(f, camera) {
    const { t, center, scale: L, glow, ev } = f
    const { ring, a, b, core, line, sun } = glow
    const age = t - ev.travel,
      p = t - f.main
    const motion = drift.copy(ev.velocity).multiplyScalar(t)
    a.position
      .copy(ev.from)
      .add(motion)
      .addScaledVector(ev.v, -L * 0.025)
    b.position
      .copy(ev.to)
      .add(motion)
      .addScaledVector(ev.v, L * 0.028)
    a.scale.setScalar(L * (0.53 + 0.15 * smoothstep(t, 0, 0.061)))
    b.scale.setScalar(L * (0.7 + 0.18 * smoothstep(age, 0, 0.12)))
    a.material.opacity = 1.58 * Math.exp(-t * 14)
    b.material.opacity = age < 0 ? 0 : 1.76 * Math.exp(-age * 9)
    ring.visible = !f.jet && age >= 0 && age < 0.41
    if (ring.visible) {
      ring.position
        .copy(ev.to)
        .add(motion)
        .addScaledVector(ev.v, L * (0.018 + age * 0.17))
      ring.scale.setScalar(L * (0.025 + 0.81 * Math.sqrt(age)))
      ring.material.opacity =
        1.32 *
        Math.exp(-age * 11.5) *
        smoothstep(camera.position.distanceTo(ring.position), L * 0.08, L * 0.32)
    }
    const distance = camera.position.distanceTo(center)
    const soften = smoothstep(distance, L * 0.08, L * 0.44)
    a.material.opacity *= smoothstep(camera.position.distanceTo(a.position), 0.14 * L, 0.56 * L)
    b.material.opacity *= smoothstep(camera.position.distanceTo(b.position), 0.14 * L, 0.56 * L)
    core.position.copy(center).add(motion)
    line.position.copy(core.position)
    core.scale.setScalar(L * (0.6 + 0.96 * smoothstep(p, 0, 0.22)))
    core.material.opacity = p < 0 ? 0 : (0.06 + 0.75 * soften) * Math.exp(-p * 4.75)
    line.scale.set(L * (1.9 + 1.2 * smoothstep(p, 0, 0.38)), L * 0.034, 1)
    line.material.opacity = p < 0 ? 0 : 1.27 * soften * Math.exp(-p * 9.6)
    let v = 0
    for (let i = ev.bursts.length - 1; i >= 0; i--) {
      const { source, delay, scale } = ev.bursts[i]
      if (t < delay) continue
      sun.position.copy(source).add(motion)
      sun.scale.setScalar(L * 0.93 * scale)
      v = scale * 1.03 * Math.exp(-(t - delay) * 8.7)
      break
    }
    sun.material.opacity = v * (0.06 + 0.94 * soften)
  }
  function draw(camera, quality, hidden = false, archive = true) {
    for (let i = active.length - 1; i >= 0; i--) {
      const f = active[i]
      const { t, hull, jet } = f
      if (hull) hull.update(t)
      if (t > 1.64) release(f)
      if (f.glow && !hidden) flash(f, camera)
      if (t >= (jet ? 1.75 : 4.25)) {
        hull?.finish(archive)
        release(f)
        active.splice(i, 1)
      }
    }
    if (hidden) lights.clear()
    else lights.draw(active, camera, quality)
    fittings.draw(active, camera, hidden ? 0 : quality)
    if (hidden) {
      plasma.hide()
      spall.hide()
    } else {
      plasma.draw(camera, quality)
      spall.draw(camera, quality)
    }
    return active.at(-1)
  }
  function clear() {
    for (const f of active) {
      release(f)
      f.hull?.finish(false)
    }
    active.length = 0
    lights.clear()
    fittings.clear()
    plasma.reset()
    spall.reset()
    pool.clear()
    for (let key of Object.keys(stats)) stats[key] = 0
  }
  return {
    start: makeEvent,
    jet,
    step,
    draw,
    clear,
    root,
    lights,
    stats,
    get last() {
      return active.at(-1)
    },
  }
}
