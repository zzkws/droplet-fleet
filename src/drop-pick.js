import { holdDelay } from './guidance.js'
import { Ray, Vector3, Quaternion, Box3 } from 'three/webgpu'

// 鼠标点击优先取视线穿过的第一个实体。小目标允许少量像素误差，
// 视线沿舰身局部坐标求交，倾斜与侧移时也能点到舰艏或伸出的机翼。
export function dropPick(camera, ships, jets, p, dir) {
  const world = new Ray(),
    local = new Ray(),
    inverse = new Quaternion()
  const point = new Vector3(),
    delta = new Vector3(),
    margin = new Box3()
  let tap, cursor
  function down(e, allowed = false, wide = false) {
    cursor = null
    tap = e.button === 0 ? {
      id: e.pointerId, x: e.clientX, y: e.clientY, allowed,
      h: allowed ? pick(e.clientX, e.clientY, wide) : null,
      holding: false, when: performance.now(),
    } : null
  }
  // 轻点采用按下瞬间的目标，规避中的小舰不会在松手前滑出准星。
  // 长按只发起一次追击。松键、失焦或失去指针捕获时不得额外补发一击。
  function hold() {
    if (!tap?.allowed || tap.holding || performance.now() - tap.when < holdDelay * 1000) return
    tap.holding = true
    return tap
  }
  function move(e) {
    if (e.pointerType === 'touch') return
    cursor = { x: e.clientX, y: e.clientY, expires: performance.now() + 1750, checked: 0 }
  }
  function hover() {
    const now = performance.now()
    if (!cursor || cursor.expires < now) return
    // 同一帧收到多次移动事件时，只对最后一个坐标做一次求交。
    if (now >= cursor.checked) {
      cursor.h = pick(cursor.x, cursor.y)
      cursor.checked = now + 42
    }
    return cursor.h?.alive ? cursor : undefined
  }
  function drag(e) {
    if (!tap) return true
    if (Math.hypot(tap.x - e.clientX, tap.y - e.clientY) < (tap.holding ? 8 : 4)) return false
    tap = null
    return true
  }
  function pick(x, y, wide = false, stroke = false) {
    world.origin.copy(camera.position)
    world.direction
      .set((2 * x) / innerWidth - 1, 1 - (2 * y) / innerHeight, 0.5)
      .unproject(camera)
      .sub(world.origin)
      .normalize()
    let best = Infinity,
      aimed,
      closest = Infinity,
      fallback
    const tolerance = (2 * Math.tan((camera.fov * Math.PI) / 360) * (stroke ? 18 : 12)) / innerHeight
    function test(h) {
      if (!h.alive || h.phase === 'lost') return
      const d2 = delta.subVectors(h.pos, world.origin).lengthSq()
      const dot = delta.dot(world.direction)
      if (dot <= 0 || d2 > 5600 ** 2) return
      const miss = Math.sqrt(Math.max(0, d2 - dot * dot))
      const maxErr = h.fighter ? Math.min(16, dot * tolerance + 2) : Math.min(33, dot * tolerance + 1.8)
      if (miss > maxErr + h.L * 0.7) return
      if (!wide && delta.subVectors(h.pos, p).normalize().dot(dir) < 0.32) return
      if (miss <= maxErr) {
        const score = miss / maxErr + dot * 0.000045
        if (score < closest) {
          closest = score
          fallback = h
        }
      }
      if (h.fighter) {
        if (miss < h.L * 0.36 && dot < best) {
          best = dot
          aimed = h
        }
        return
      }
      inverse.copy(h.quat).invert()
      local.origin.subVectors(world.origin, h.pos).applyQuaternion(inverse).add(h.home)
      local.direction.copy(world.direction).applyQuaternion(inverse)
      for (const b of h.bounds) {
        if (!local.intersectBox(b, point)) {
          if (!aimed && local.intersectBox(margin.copy(b).expandByScalar(maxErr * 0.84), point)) {
            const score = miss / (maxErr + h.L * 0.5) + dot * 0.000045
            if (score < closest) {
              closest = score
              fallback = h
            }
          }
          continue
        }
        const d = point.distanceTo(local.origin)
        if (d < best) {
          best = d
          aimed = h
        }
      }
    }
    for (const h of ships) test(h)
    if (!stroke) for (const j of jets) test(j)
    return aimed || fallback
  }
  function up(e) {
    const a = tap
    tap = null
    if (!a?.allowed || a.holding || a.id !== e.pointerId || Math.hypot(a.x - e.clientX, a.y - e.clientY) >= 4) return
    return a.h?.alive ? a.h : undefined
  }
  return {
    down,
    hold,
    swipe(x, y) {
      return pick(x, y, true, true)
    },
    get holding() { return !!tap?.holding },
    drag,
    up,
    move,
    hover,
    get tapping() {
      return !!tap
    },
    clear() {
      tap = cursor = null
    },
  }
}
