import { MathUtils, Quaternion, Vector3 } from 'three/webgpu'
const { clamp, smoothstep, lerp } = MathUtils
const { sin, cos, atan2, exp } = Math
const vec = () => new Vector3()
const wrap = (angle) => atan2(sin(angle), cos(angle))

// 水滴是镜头锚点。瞄准轴和机位单独运动，急转、穿过天顶时仍保持地平线水平。
export function autoCamera(c, p, dir, ships) {
  const lead = vec(),
    view = vec(),
    right = vec(),
    up = vec(),
    arm = vec(),
    point = vec()
  const start = vec(),
    local = vec(),
    inv = new Quaternion()
  let az, el, pan, tilt, depth, fov, flank, forward, last, elapsed
  function reset() {
    az = last = undefined
    pan = tilt = elapsed = 0
    forward = 1
  }
  reset()

  // 视线转到侧面时收短镜臂，让机位和水滴一起穿过贯穿孔。
  // 接近其他舰艇时，将水滴到镜头的线段变换进该舰局部坐标，沿视线避开实体。
  function clearance(length) {
    let safe = length
    const lateral = arm.lengthSq() - arm.dot(dir) ** 2
    for (const ship of ships) {
      const near = ship.L * 0.66 + 12
      const d2 = ship.pos.distanceToSquared(p)
      if (d2 > near * near) continue
      if (lateral > 1e-6) {
        const radius = clamp(ship.L * 0.053, 6.35, 10.5) * 0.87
        const limit = radius / Math.sqrt(lateral)
        const close = 1 - smoothstep(Math.sqrt(d2), near * 0.46, near)
        if (limit < safe) safe = lerp(safe, limit, close)
      }
      if (!ship.alive || !ship.bounds || !ship.home || !ship.quat) continue
      inv.copy(ship.quat).invert()
      start.subVectors(p, ship.pos).applyQuaternion(inv).add(ship.home)
      local.copy(arm).applyQuaternion(inv)
      for (const box of ship.bounds) {
        let a = 0,
          b = safe
        for (const k of ['x', 'y', 'z']) {
          const delta = local[k]
          const low = box.min[k] - start[k],
            high = box.max[k] - start[k]
          if (Math.abs(delta) < 1e-8) {
            if (low > 0 || high < 0) {
              b = -1
              break
            }
          } else {
            a = Math.max(a, (delta > 0 ? low : high) / delta)
            b = Math.min(b, (delta > 0 ? high : low) / delta)
            if (b < a) break
          }
        }
        if (a <= b) safe = Math.min(safe, Math.max(4, a - 0.35))
      }
    }
    return safe
  }

  function update(dt, target, style, speed) {
    const fresh = az === undefined
    elapsed += dt
    lead.copy(dir)
    if (target?.alive) {
      point.subVectors(target.pos, p)
      if (point.lengthSq() > 1) lead.copy(point).normalize()
    }
    // 折返超过 118° 就留在原侧，改拍迎面飞出的水滴和背后正在炸开的舰体。
    // 同次追击锁定一侧，避免在分界处反复翻面。
    const solid = Math.hypot(lead.x, lead.z)
    const yaw = atan2(lead.x, -lead.z)
    if (!fresh && target?.alive && target !== last && solid > 0.18)
      forward = cos(yaw - az) < -0.47 ? -1 : 1
    if (target?.alive) last = target
    const desiredAz = yaw + (forward < 0 ? Math.PI : 0)
    const desiredEl = clamp(atan2(forward * lead.y, solid), -1.08, 1.09)
    const boost = smoothstep(speed, 0, 1800)
    const radius = [6.55, 8.55, 8.08, 7.54][style] * Math.max(1, 1.27 / c.aspect)
    const width = [0.393, 0.35, 0.335, 0.38][style] * Math.min(1, c.aspect / 1.48)
    const lens = [51, 54, 56, 54][style] + 4 * boost
    if (fresh) {
      az = desiredAz
      el = desiredEl
      depth = radius
      fov = lens
      flank = width
    } else {
      const steps = Math.max(1, Math.ceil(dt * 100))
      const h = dt / steps
      // 限速并平滑角速度。先刹住当前摇镜，再向下一个目标平顺转动。
      for (let i = 0; i < steps; i++) {
        const dx = wrap(desiredAz - az) * smoothstep(solid, 0.08, 0.39)
        const dy = desiredEl - el
        pan += (clamp(dx * 8, -2.52, 2.52) - pan) * (1 - exp(-h * 27))
        tilt += (clamp(dy * 8, -1.96, 1.96) - tilt) * (1 - exp(-h * 27))
        az += pan * h
        el += tilt * h
      }
      const k = 1 - exp(-dt * 5)
      depth = lerp(depth, radius, k)
      fov = lerp(fov, lens, k)
      flank = lerp(flank, width, k)
    }
    const a = az - flank * 0.31,
      e = el - 0.053
    view.set(sin(a) * cos(e), sin(e), -cos(a) * cos(e))
    right.set(cos(a), 0, sin(a))
    up.crossVectors(right, view)
    // 追过俯冲、反向和竖直航线时，按水滴两端的投影留边，避免星矛被切出画面。
    const edge = Math.tan((fov * Math.PI) / 360)
    const span = [1.75, 2.4, 1.4, 1.32][style]
    const x = flank + 0.018 * sin(elapsed * 0.72),
      y = 0.176 + 0.022 * cos(elapsed * 0.91)
    arm.copy(view).negate().addScaledVector(right, x).addScaledVector(up, y)
    const reach = clearance(depth)
    const horizontal = edge * c.aspect * 0.88,
      vertical = edge * 0.79
    const depthDot = view.dot(dir)
    const limitX = horizontal - (span / reach) * Math.abs(right.dot(dir) + depthDot * horizontal)
    const limitY = vertical - (span / reach) * Math.abs(up.dot(dir) + depthDot * vertical)
    arm.addScaledVector(right, clamp(limitX, 0, x) - x).addScaledVector(up, clamp(limitY, 0, y) - y)
    c.position.copy(p).addScaledVector(arm, reach)
    c.up.copy(up)
    c.lookAt(point.copy(c.position).add(view))
    c.fov = fov
  }
  return { reset, update }
}
