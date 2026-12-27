import { nextOf as nextOfTime } from './pose.js'
import { MathUtils, Vector3 } from 'three/webgpu'
const { clamp } = MathUtils
const { sin, cos, exp, hypot, max } = Math
const reference = 305
const radians = Math.PI / 180

// 用真实轨迹累积弧长，静止时也按正常放映速度往前走。只缓存只读的这盘录像。
const tracks = new WeakMap()
function track(path) {
  const old = tracks.get(path)
  if (old?.span.length === path.length && old.last === path.at(-1)) return old
  const span = new Float64Array(path.length), speed = new Float64Array(path.length)
  for (let i = 1; i < path.length; i++) {
    const p = path[i - 1], q = path[i], dt = q[0] - p[0]
    const d = hypot(q[1] - p[1], q[2] - p[2], q[3] - p[3])
    // 航段首尾都包住这一段的实际速度。两遍预读，向前、向后平滑松开慢放。
    const boost = dt > 0 ? Math.sqrt(max(0, Math.min(4000, d / dt) / reference - 1)) : 0
    speed[i - 1] = max(boost, speed[i - 1])
    speed[i] = max(boost, speed[i - 1] - max(0, dt) * 10)
  }
  for (let i = path.length - 2; i >= 0; i--) {
    const dt = path[i + 1][0] - path[i][0]
    speed[i] = max(speed[i], speed[i + 1] - max(0, dt) * 10)
  }
  // 积分得到放映距离。速度跳变时摄影机沿平滑时轴滑行，不跟着水滴急停急起。
  for (let i = 0; i < path.length; i++) {
    speed[i] = reference * (1 + speed[i] ** 2)
    if (i) {
      const dt = path[i][0] - path[i - 1][0]
      span[i] = span[i - 1] + max(.5 * (speed[i] + speed[i - 1]) * dt, .001)
    }
  }
  // 预读升降，提前给低空航段留出机位，限制推拉速度，减小远处地球的缩放。
  const low = new Float64Array(path.length)
  low[0] = path[0][2]
  for (let i = 1; i < path.length; i++)
    low[i] = Math.min(path[i][2], low[i - 1] + .21 * (span[i] - span[i - 1]))
  for (let i = path.length - 2; i >= 0; i--)
    low[i] = Math.min(low[i], low[i + 1] + .21 * (span[i + 1] - span[i]))
  const result = { span, speed, low, last: path.at(-1) }
  tracks.set(path, result)
  return result
}
function nextOfDistance(list, t) {
  let i = 0, j = list.length
  while (i < j) {
    const m = (i + j) >>> 1
    if (list[m] <= t) i = m + 1
    else j = m
  }
  return i
}

// 在采样点之间线性插值放映速度，相机与播放器共用同一条曲线。
function speedAt(speed, path, t, i) {
  if (!i) return speed[0]
  if (i === path.length) {
    const gap = t - path[i - 1][0]
    const a = Math.sqrt(max(0, speed[i - 1] / reference - 1))
    return reference * (1 + max(0, a - gap * 10) ** 2)
  }
  const a = path[i - 1][0], b = path[i][0]
  return b > a ? speed[i - 1] + (speed[i] - speed[i - 1]) * ((t - a) / (b - a)) : speed[i]
}

// 镜头瞄向航迹两侧的三角加权平均，水滴自身不插值、不延迟。急停与锐角折返时
// 它可以先掠过画面中心，相机随后接住。按弧长积分，逐帧、回拖或跳转的构图一致。
function follow(out, path, t, i) {
  const { span, speed, low } = track(path)
  const n = path.length, j = max(0, i - 1)
  const dt = t - path[j][0]
  let s
  if (i < n) s = span[j] + .5 * (speed[j] + speedAt(speed, path, t, i)) * dt
  else {
    const a = Math.sqrt(max(0, speed[j] / reference - 1))
    s = span[j] + reference * (dt + (a ** 3 - max(0, a - dt * 10) ** 3) / 30)
  }
  const width = 142
  let u = s - width, k = nextOfDistance(span, u), x = 0, y = 0, z = 0, floor = 0
  while (u < s + width) {
    const v = Math.min(k < n ? span[k] : Infinity, u < s ? s : s + width)
    const left = max(0, k - 1), right = Math.min(n - 1, k)
    const p = path[left], q = path[right]
    const w = max(0, 1 - Math.abs(u - s) / width), f = max(0, 1 - Math.abs(v - s) / width)
    const area = .5 * (v - u) * (w + f) / width
    // 线段和权重都是一次函数。用梯形重心精确积分，不按帧数分配权重。
    const mid = u + (v - u) * (w + 2 * f) / (3 * (w + f || 1))
    const r = !k || k === n ? 0 : (mid - span[k - 1]) / (span[k] - span[k - 1])
    x += area * (p[1] + (q[1] - p[1]) * r)
    y += area * (p[2] + (q[2] - p[2]) * r)
    z += area * (p[3] + (q[3] - p[3]) * r)
    floor += area * (low[left] + (low[right] - low[left]) * r)
    u = v
    if (span[k] === u) k++
  }
  out.set(x, y, z)
  return floor
}

// 临界阻尼。拖动刚开始也有一小段加速，快速反向时保留有限的惯性。
function control(limit) {
  let x = 0, goal = 0, velocity = 0
  return {
    get value() { return x },
    move(delta, lo, hi) { goal = clamp(goal + delta, lo, hi) },
    reset() { x = goal = velocity = 0 },
    advance(dt) {
      if (goal === x && velocity === 0) return false
      const d = x - goal, v = velocity + 13 * d, decay = exp(-13 * dt)
      const dx = (d + v * dt) * decay - d
      x += clamp(dx, -limit * dt, limit * dt)
      velocity = clamp((velocity - 13 * v * dt) * decay, -limit, limit)
      if (Math.abs(goal - x) < .00001 && Math.abs(velocity) < .0001) {
        x = goal
        velocity = 0
      }
      return true
    }
  }
}

// 轨道以世界上方为基准，完全独立于水滴迎角和锁定目标。
export function longTake() {
  const arm = new Vector3(), anchor = new Vector3()
  const focus = control(.68), yaw = control(.53), pitch = control(.39)
  const heights = new WeakMap()
  function reset() {
    focus.reset()
    yaw.reset()
    pitch.reset()
  }
  function turn(dx, dy) {
    yaw.move(-dx * .003, yaw.value - .58, yaw.value + .58)
    pitch.move(dy * .003, -.22, .29)
  }
  function wheel(dy) {
    focus.move(dy * .00083, -.39, .62)
  }
  // 只有玩家调焦、环视才使用挂钟。暂停后仍可缓动，换机位时可复原。
  function advance(dt) {
    const step = clamp(dt, 0, .05)
    const a = yaw.advance(step), b = pitch.advance(step), z = focus.advance(step)
    return a || b || z
  }
  function view(c, player, t, data) {
    const path = data?.book?.path
    anchor.copy(player)
    const floor = path?.length ? follow(anchor, path, t, nextOfTime(path, t)) : player.y
    // 超长战局压缩过的稀疏采样仍让主水滴留在画心附近。
    if (anchor.distanceToSquared(player) > 2500) anchor.sub(player).setLength(50).add(player)
    let peak = heights.get(data?.hits)
    if (peak === undefined) {
      peak = 0
      for (const h of data?.ships || []) peak = max(peak, h.home.y + h.L * .5)
      // 预留撞散后两半船身的最终高度。整局共享上沿，爆炸时镜头不会突然抬头。
      for (const hit of data?.hits || []) {
        const { center, h, rest } = hit
        peak = max(peak, center.y + h.L * .5)
        if (rest?.length === 18) peak = max(peak, max(rest[5], rest[12]) + .72 * h.L)
      }
      if (data?.hits) heights.set(data.hits, peak)
    }
    let top = peak
    for (const h of data?.ships || []) if (h.alive) top = max(top, h.pos.y + h.L * .5)
    const a = .465 + .48 * sin(.076 * t) + .14 * sin(.139 * t) + yaw.value
    const b = .898 - .13 * cos(.117 * t) - .038 * sin(.198 * t) + pitch.value
    arm.set(sin(a) * cos(b), sin(b), cos(a) * cos(b))
    // 实际镜位留在舰体和残骸上方，拉焦保留水滴所在平面的构图。放大时不冲向甲板。
    const zoom = focus.value
    const framing = 837 - 78 * cos(.148 * t) + 46 * sin(.228 * t)
    const base = framing * exp(.47 * zoom)
    const safe = (top + 150 - Math.min(floor, anchor.y)) / arm.y
    // 远离战区自由飞行时避免水滴越过相机远裁面。
    const distance = Math.min(12000, (base + safe + hypot(base - safe, 160)) * .5)
    c.position.copy(anchor).addScaledVector(arm, distance)
    c.up.set(0, 1, 0)
    c.fov = 2 * Math.atan(Math.tan(21 * radians) * framing * exp(zoom) / distance) / radians
    c.lookAt(anchor)
    c.updateProjectionMatrix()
    c.updateMatrixWorld()
    return { title: '连续远景', radius: c.position.distanceTo(player), steady: true }
  }
  return { view, reset, turn, wheel, advance, get pace() { return exp(Math.min(0, focus.value)) } }
}
// 仅影响自动速度。放大时按焦距同步减速，手动倍速仍由播放器直接决定。
export function trackingRate(path, t, next, rig) {
  if (!path.length) return 1
  const v = speedAt(track(path).speed, path, t, next ?? nextOfTime(path, t))
  return clamp(reference * (rig?.pace || 1) / v, .05, 1)
}
