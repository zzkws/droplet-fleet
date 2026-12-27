// VX-31「隼影」使用现有舰船的公转参考系。+X 为机首，+Y 为机背，+Z 为右舷。
// 每舰两组双机，回收、重新装填都复用原来的机体。战区重置之外不会增员。
import * as T from 'three/webgpu'
const V = (...a) => new T.Vector3(...a)
const X = V(1, 0, 0), Y = V(0, 1, 0), Z = V(0, 0, 1)
const { clamp, smoothstep, lerp } = T.MathUtils
const pads = [0.271, 0.165, 0.059, -0.047]
const delays = [0, 0.62, 2.48, 3.18]

// 机身和翼面各用一个椭球，加上水滴横向半径。输入为水滴相对于运动机身的线段。
function entry(a, d, x, rx, ry, rz) {
  const ax = (a.x - x) / rx, ay = a.y / ry, az = a.z / rz
  const dx = d.x / rx, dy = d.y / ry, dz = d.z / rz
  const c = ax * ax + ay * ay + az * az - 1
  if (c <= 0) return 0
  const b = ax * dx + ay * dy + az * dz
  if (b >= 0) return Infinity
  const det = b * b - (dx * dx + dy * dy + dz * dz) * c
  return det < 0 ? Infinity : c / (-b + Math.sqrt(det))
}

export function createSorties(ships) {
  const fields = ships.filter(h => h.n === 1 && h.k < 2).map(base => ({
    base, last: V(), pos: V(), next: 0, squad: [],
  }))
  const jets = []
  let clock, alertAge, quiet, focus
  for (const [i, field] of fields.entries()) {
    const { base } = field
    for (const [slot, x] of pads.entries()) {
      const length = base.k === 0 ? 17.4 : 15.4
      const j = {
        id: jets.length, base, slot, length, wing: i * 2 + (slot >> 1),
        side: slot % 2 ? -1 : 1, delay: i * 0.18 + delays[slot],
        pad: V(x * base.L, 0.099 * base.L + 0.085 * length, 0.134 * base.L),
        launchTime: 0.51 + slot * 0.107, pos: V(), prev: V(), vel: V(), quat: new T.Quaternion(),
        nose: V(), away: V(), home: V(), bend: V(), contact: V(), trim: V(),
      }
      field.squad.push(j)
      jets.push(j)
    }
  }

  function phase(j, next) {
    j.phase = next
    j.age = 0
  }
  function reset() {
    clock = alertAge = quiet = 0
    focus = null
    for (const f of fields) {
      f.last.copy(f.base.pos)
      f.pos.copy(f.last)
      f.next = 0
    }
    for (const j of jets) {
      phase(j, 'standby')
      j.alive = j.base.alive !== false
      j.pos.copy(j.base.pos).add(j.pad)
      j.prev.copy(j.pos)
      j.contact.copy(j.pos)
      j.vel.setScalar(0)
      j.quat.identity()
      j.nose.copy(X)
      j.thrust = j.sortie = j.shots = j.passes = j.flight = j.loadedAt = j.cooldown = 0
      j.hitFraction = null
    }
  }

  // 所有临时向量都只在一次步进内使用。输出给粒子/弹道池的向量另行复制。
  const old = V(), player = V(), start = V(), right = V(), up = V()
  const a = V(), d = V(), aim = V(), wish = V(), lift = V(), axis = V()
  const prior = new T.Quaternion(), rot = new T.Quaternion(), bank = new T.Quaternion()
  function sweep(j, ctx, sub, parts) {
    a.subVectors(old, start)
    d.subVectors(player, j.pos).sub(a)
    const L = j.length
    if (a.lengthSq() > (0.6 * L + d.length()) ** 2) return false
    rot.copy(prior).slerp(j.quat, 0.5).invert()
    a.applyQuaternion(rot)
    d.applyQuaternion(rot)
    const t = Math.min(
      entry(a, d, 0, 0.5 * L + 0.75, 0.105 * L + 0.75, 0.148 * L + 0.75),
      entry(a, d, -0.16 * L, 0.25 * L + 0.75, 0.055 * L + 0.75, 0.388 * L + 0.75),
    )
    if (t > 1) return false
    j.pos.lerpVectors(start, j.pos, t)
    j.contact.lerpVectors(old, player, t)
    j.hitFraction = (sub + t) / parts
    j.alive = false
    j.thrust = 0
    phase(j, 'dead')
    ctx.notify?.('jetHit', j)
    return true
  }

  // 绕小弧转动整个机架，随后平滑压坡度；机首竖直时沿用当前滚转姿态。
  function orient(j, target, dt, rate) {
    if (target.lengthSq() < 1e-9) return
    target.normalize()
    const lean = clamp(-axis.crossVectors(j.nose, target).y * 2.4, -1.07, 1.07)
    rot.setFromUnitVectors(j.nose, target)
    if (rate) bank.identity().rotateTowards(rot, rate * dt)
    else bank.copy(rot)
    j.quat.premultiply(bank).normalize()
    j.nose.copy(X).applyQuaternion(j.quat)
    const tilt = lift.copy(Z).applyQuaternion(j.quat).y
    const top = lift.copy(Y).applyQuaternion(j.quat).y
    const delta = Math.atan2(tilt, top) + lean
    const turn = Math.atan2(Math.sin(delta), Math.cos(delta)) * Math.min(1, 1.8 * Math.hypot(top, tilt))
    j.quat.multiply(rot.setFromAxisAngle(X, turn * (1 - Math.exp(-dt * 6.8))))
  }
  // 看前方一小段相对航迹：提前绕开友舰，在双机航迹相交前拉开间距。
  // 舰长、甲板高和舷宽的量级相差很大，分别估计三个轴的净空。
  const path = V(), offset = V(), rel = V(), adjust = V()
  function separate(j, speed) {
    wish.normalize()
    path.copy(j.nose).lerp(wish, 0.35).normalize()
    adjust.setScalar(0)
    const horizon = 64 + speed * 0.29
    for (const h of ships) {
      if (!h.alive) continue
      const L = h.L
      offset.subVectors(j.pos, h.pos)
      if (offset.lengthSq() > (horizon + L * 0.64 + 15) ** 2) continue
      const x = 1 / (L * 0.6 + 16) ** 2
      const y = 1 / (L * (h.k < 2 ? 0.235 : 0.16) + 17) ** 2
      const z = 1 / (L * (h.k < 2 ? 0.35 : 0.23) + 16) ** 2
      rel.set(path.x * x, path.y * y, path.z * z)
      const at = -rel.dot(offset) / rel.dot(path)
      if (at < 0 || at > horizon) continue
      offset.addScaledVector(path, at)
      const dist = offset.x ** 2 * x + offset.y ** 2 * y + offset.z ** 2 * z
      if (dist >= 1.4) continue
      const side = offset.y < 0 ? -1 : 1
      adjust.y += side * (1.4 - dist) * (1 - 0.65 * at / horizon)
    }
    for (const k of jets) {
      if (j === k || !k.alive || k.phase === 'standby') continue
      offset.subVectors(j.pos, k.pos)
      if (offset.lengthSq() > 420 ** 2) continue
      rel.subVectors(j.vel, k.vel)
      const at = -rel.dot(offset) / Math.max(1, rel.lengthSq())
      if (at < 0 || at > 0.31) continue
      offset.addScaledVector(rel, at)
      const dist = offset.length()
      if (dist < 30) {
        if (dist < 0.01) offset.set(0, j.id > k.id ? 1 : -1, 0)
        adjust.addScaledVector(offset.normalize(), (30 - dist) / Math.max(27, at * speed))
      }
    }
    wish.add(adjust)
  }
  function fly(j, dt, speed, rate) {
    if (j.phase !== 'climb') separate(j, speed)
    orient(j, wish, dt, rate)
    const actual = lerp(j.vel.length(), speed, 1 - Math.exp(-dt * 4.8))
    j.vel.copy(j.nose).multiplyScalar(actual)
    j.pos.addScaledVector(j.vel, dt)
    j.thrust = clamp(actual / 620, 0.35, 1)
  }
  // 预测弹丸与玩家当前匀速航迹的交会点。冲刺快于弹速时不强行锁定。
  function lead(j, ctx, origin = j.pos, target = player) {
    const speed = ctx.bulletSpeed || 1550
    d.subVectors(target, origin)
    const v = ctx.velocity, b = d.dot(v), r = d.lengthSq()
    const det = b * b + (speed * speed - v.lengthSq()) * r
    const t = det > 0 ? r / Math.max(1, Math.sqrt(det) - b) : Math.sqrt(r) / speed
    aim.copy(target).addScaledVector(v, Math.min(1.2, t))
    return Math.sqrt(r)
  }
  function shoot(j, ctx) {
    const side = j.shots % 2 ? -1 : 1
    const from = V(0.075, -0.051, side * 0.18).multiplyScalar(j.length).applyQuaternion(j.quat).add(j.pos)
    // 弹道池在下一次外层步进开始计时，低帧率下也要用本帧末的玩家坐标。
    lead(j, ctx, from, ctx.p)
    j.shots++
    j.cooldown = 0.23
    ctx.fire?.({ n: 1, kind: 'fighter', from, aim: aim.clone(), owner: j })
  }
  function dodge(j, ctx) {
    phase(j, 'break')
    j.passes++
    const swing = j.side * (j.passes % 2 ? 1 : -1)
    j.away.copy(j.nose).multiplyScalar(0.34).addScaledVector(right, swing)
      .addScaledVector(up, j.slot < 2 ? 0.66 : -0.58).normalize()
    ctx.notify?.('break', j)
  }
  function approach(j, t, out) {
    const L = j.base.L, s = 1 - t
    return out.copy(j.home).multiplyScalar(s ** 4).addScaledVector(j.bend, 4 * s ** 3 * t)
      .addScaledVector(a.set(-2.1 * L, j.arc, -0.34 * L), 6 * s * s * t * t)
      .addScaledVector(a.set(-2.15, 0.469, -0.134), L * 4 * s * t ** 3)
      .addScaledVector(a.set(-1.07, 0.303, -0.134), L * t ** 4)
  }
  // 返程可能穿过数层友舰。只在开始返航时采样几条不同高度的进场弧线，
  // 给舰岛和飞行甲板留出余量，无合适航线时取相交次数最少的一条。
  function reserve(j) {
    let best = Infinity, chosen
    const count = clamp(Math.ceil(j.home.length() / 22), 36, 115)
    for (const arc of [705, -690, 1060, -1050, 1380]) {
      j.arc = arc
      let score = 0
      for (let i = 1; i < count && score < best; i++) {
        approach(j, i / count, path).add(j.base.pos)
        for (const h of ships) {
          if (!h.alive) continue
          const L = h.L
          if (Math.abs(path.x - h.pos.x) < 0.55 * L + 12 &&
              Math.abs(path.y - h.pos.y) < (h.k < 2 ? 0.24 : 0.18) * L + 11 &&
              Math.abs(path.z - h.pos.z) < (h.k < 2 ? 0.36 : 0.23) * L + 12) score++
        }
      }
      if (score < best) {
        best = score
        chosen = arc
      }
      if (!best) break
    }
    j.arc = chosen
    j.trim.setScalar(0)
  }
  // 护航舰在机群返航途中仍会变阵。用前半秒的相对速度修正局部航迹，
  // 接近最终进场点后逐渐交回引导轨道，避免切换时位置跳变。
  function correctApproach(f, j, dt, t) {
    const horizon = Math.min(0.52, j.duration - j.age)
    if (horizon <= 0) return
    approach(j, t + horizon / j.duration, path).add(f.pos).sub(j.pos)
    adjust.setScalar(0)
    const reach = path.length() + 220
    for (const h of ships) {
      if (!h.alive || h.pos.distanceToSquared(j.pos) > reach * reach) continue
      const L = h.L
      offset.subVectors(j.pos, h.pos)
      rel.copy(path)
      if (h.vel && j.base.vel) rel.addScaledVector(j.base.vel, horizon).addScaledVector(h.vel, -horizon)
      offset.addScaledVector(rel, clamp(-offset.dot(rel) / Math.max(1, rel.lengthSq()), 0, 1))
      const q = (offset.x / (0.65 * L + 18)) ** 2
        + (offset.y / (0.27 * L + 21)) ** 2
        + (offset.z / ((h.k < 2 ? 0.44 : 0.32) * L + 19)) ** 2
      if (q >= 1) continue
      if (q < 0.008) offset.set(0, j.side * 3, 0)
      adjust.addScaledVector(offset, 1 / Math.max(0.08, Math.sqrt(q)) - 1)
    }
    // 同舰预约无法消除不同母舰回收航线的交叉，双机各让出一半净空。
    for (const k of jets) {
      if (j === k || k.phase !== 'return' || k.pos.distanceToSquared(j.pos) > 520 ** 2) continue
      const u = k.age / k.duration
      approach(k, u, d).add(k.base.pos)
      offset.subVectors(j.pos, d)
      rel.copy(path).add(d).sub(approach(k, Math.min(1, u + horizon / k.duration), d).add(k.base.pos))
      offset.addScaledVector(rel, clamp(-offset.dot(rel) / Math.max(1, rel.lengthSq()), 0, 1))
      const dist = offset.length()
      if (dist >= 32) continue
      if (dist < 0.1) offset.set(0, j.id > k.id ? 1 : -1, 0)
      adjust.addScaledVector(offset.normalize(), 0.63 * (32 - dist))
    }
    j.trim.lerp(adjust.clampLength(0, 68), 1 - Math.exp(-dt * 7))
    j.pos.addScaledVector(j.trim, smoothstep(horizon, 0, 0.52))
  }
  function recall(f, j, ctx) {
    phase(j, 'return')
    j.home.subVectors(j.pos, f.pos)
    const time = 2.5 + j.home.length() / 380
    j.duration = Math.max(time, f.next - clock)
    f.next = clock + j.duration + 2.35
    j.bend.copy(j.home).addScaledVector(j.nose, Math.min(290, time * 66))
    reserve(j)
    ctx.notify?.('return', j)
  }

  // 进场点和航迹控制点都在母舰局部坐标中。进场预约按舰分别排队，
  // 沿左舷落地后由磁力牵引越过中轴，平移到右舷原机位。
  function recover(f, j, dt, ctx) {
    const L = j.base.L
    if (j.phase === 'return') {
      const t = Math.min(1, j.age / j.duration)
      approach(j, t, j.pos).add(f.pos)
      correctApproach(f, j, dt, t)
      j.vel.subVectors(j.pos, start).divideScalar(dt)
      orient(j, wish.copy(j.vel), dt, 6)
      j.thrust = clamp(j.vel.length() / 550, 0.23, 0.93)
      if (t === 1) phase(j, 'land')
      return
    }
    const t = clamp(j.age / 1.17, 0, 1)
    const s = 1 - smoothstep(t, 0, 1) - (4 * 1.08 * 1.17 / (j.duration * 1.29)) * t * (1 - t) ** 2
    const taxi = smoothstep(j.age, 1.17, 2.91)
    const height = (0.303 * L - j.pad.y) * s
    const across = smoothstep(taxi, 0.08, 0.61), back = smoothstep(taxi, 0.48, 0.92)
    j.pos.set(
      lerp((0.22 - 1.29 * s) * L, j.pad.x, back),
      j.pad.y + height + L * 0.096 * Math.sin(taxi * Math.PI),
      lerp(-j.pad.z, j.pad.z, across),
    ).add(f.pos)
    j.vel.subVectors(j.pos, start).divideScalar(dt)
    j.quat.slerp(rot.identity(), 1 - Math.exp(-dt * 6))
    j.nose.copy(X).applyQuaternion(j.quat)
    j.thrust = 0.28 * s
    if (taxi === 1) {
      phase(j, 'standby')
      ctx.notify?.('landed', j)
      j.loadedAt = clock + 4.2
      j.quat.identity()
      j.nose.copy(X)
    }
  }

  function advance(f, j, dt, ctx) {
    const L = j.base.L
    j.age += dt
    j.cooldown -= dt
    if (!j.base.alive && j.phase !== 'lost') {
      if (j.phase === 'standby' || (j.phase === 'launch' && j.age < 0.8 * j.launchTime)
          || (j.phase === 'land' && j.age > 0.78)) {
        j.alive = false
        j.thrust = 0
        phase(j, 'dead')
      } else {
        phase(j, 'lost')
        j.away.set(0.38 * j.side, 0.36 + j.slot * 0.09, -1).normalize()
      }
      ctx.notify?.('lost', j)
      return
    }
    if (j.phase === 'lost') {
      wish.copy(j.away)
      fly(j, dt, 685, 2.8)
      if (j.age > 7) {
        ctx.notify?.('withdrawn',j)
        j.alive = false
        j.thrust = 0
        phase(j, 'dead')
      }
      return
    }
    if (j.phase === 'standby') {
      j.pos.copy(f.pos).add(j.pad)
      j.vel.subVectors(j.pos, start).divideScalar(dt)
      if (!ctx.alert || alertAge < j.delay || clock < j.loadedAt) return
      if (f.squad.some(h => h.alive && h.slot < j.slot &&
        (h.phase === 'standby' || h.phase === 'launch' && h.age < 0.44))) return
      phase(j, 'launch')
      j.sortie++
      j.passes = j.flight = j.shots = 0
      j.thrust = 0.37
      ctx.notify?.('launch', j)
      return
    }
    j.flight += dt
    if (j.phase === 'launch') {
      const t = Math.min(1, j.age / j.launchTime)
      const pitch = Math.max(0, (t - 0.63) / 0.37)
      j.pos.copy(f.pos).add(j.pad)
      j.pos.x += (0.42 * L - j.pad.x) * t * t
      j.pos.y += 0.021 * L * pitch * pitch
      j.vel.subVectors(j.pos, start).divideScalar(dt)
      j.thrust = 0.37 + 0.63 * smoothstep(t, 0, 0.42)
      j.quat.setFromAxisAngle(Z, pitch * 0.25)
      j.nose.copy(X).applyQuaternion(j.quat)
      if (t === 1) phase(j, 'climb')
      return
    }
    if (j.phase === 'return' || j.phase === 'land') {
      recover(f, j, dt, ctx)
      return
    }
    if (quiet > 1.1 || j.flight >= 19 + j.slot || j.passes >= 3 && j.phase !== 'break') {
      recall(f, j, ctx)
      return
    }
    if (j.phase === 'climb') {
      wish.set(1, 0.43 + j.slot * 0.08, 0.24 * j.side)
      fly(j, dt, 367, 2.9)
      if (j.age > 0.32) {
        phase(j, 'intercept')
        ctx.notify?.('intercept', j)
      }
      return
    }
    if (j.phase === 'break') {
      wish.copy(j.away)
      fly(j, dt, 348 + 24 * j.slot, 4.1)
      if (j.age > 0.97 + 0.11 * j.slot && j.passes >= 3) recall(f, j, ctx)
      else if (j.age > 0.97 + 0.11 * j.slot) {
        phase(j, 'intercept')
        ctx.notify?.('intercept', j)
      }
      return
    }

    const range = lead(j, ctx)
    const cone = d.subVectors(aim, j.pos).normalize().dot(j.nose)
    if (j.phase === 'intercept' && range < 1390 && cone > 0.88 && ctx.alert) {
      phase(j, 'attack')
      j.burst = 0
    }
    // 以玩家当前视线为基准分出两翼，越接近交会点，双机间距越小。
    const width = 26 + 95 * smoothstep(range, 80, 870)
    const rung = (j.wing % 5) - 2
    wish.subVectors(aim, j.pos).addScaledVector(right, width * j.side)
      .addScaledVector(up, (0.41 * rung + (j.slot < 2 ? 0.28 : -0.28)) * width)
      .addScaledVector(ctx.dir, 48)
    if (range < 112 || (j.phase === 'attack' && (j.age > 2.5 || cone < 0.05))) {
      dodge(j, ctx)
      wish.copy(j.away)
    }
    const speed = 235 + 535 * smoothstep(range, 90, 760)
    fly(j, dt, speed, 3.7)
  }

  function step(dt, ctx) {
    if (!(dt > 0)) return
    const parts = Math.max(1, Math.ceil(dt * 60)), h = dt / parts
    right.crossVectors(ctx.dir, Y)
    if (right.lengthSq() < 1e-8) right.copy(X)
    right.normalize()
    up.crossVectors(right, ctx.dir).normalize()
    for (const j of jets) j.prev.copy(j.pos)
    old.copy(ctx.prev)
    for (let sub = 0; sub < parts; sub++) {
      clock += h
      quiet = ctx.alert ? 0 : quiet + h
      alertAge = ctx.alert ? alertAge + h : 0
      const t = (sub + 1) / parts
      player.lerpVectors(ctx.prev, ctx.p, t)
      for (const f of fields) {
        f.pos.lerpVectors(f.last, f.base.pos, t)
        for (const j of f.squad) {
          if (!j.alive) continue
          start.copy(j.pos)
          prior.copy(j.quat)
          advance(f, j, h, ctx)
          if (!j.alive || sweep(j, ctx, sub, parts)) continue
          if (j.phase === 'attack' && j.burst < 2 && j.cooldown <= 0 && ctx.alert) {
            const range = lead(j, ctx)
            if (range < 1450 && d.subVectors(aim, j.pos).normalize().dot(j.nose) > 0.9) {
              j.burst++
              shoot(j, ctx)
            }
          }
        }
      }
      old.copy(player)
    }
    for (const f of fields) f.last.copy(f.base.pos)
  }

  function track() {
    if (focus?.alive && focus.phase !== 'standby' && focus.phase !== 'lost') return focus
    focus = jets.find(j => j.alive && j.phase !== 'standby' && j.phase !== 'lost') ||
      jets.find(j => j.alive && j.phase === 'standby') || jets.find(j => j.alive) || null
    return focus
  }
  reset()
  return { jets, step, reset, track }
}
