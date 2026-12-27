// 规划器只挑选下一次冲刺的目标。航向修正、技能、碰撞和计分由驾驶系统处理。
import { forms } from './guidance.js'
import { waveRadius } from './drop-powers.js'

export function createPlanner(ships, p, dir) {
  const pool = ships.map((ship) => ({ ship, relative: p.clone(), forecast: p.clone() }))
  const live = [],
    axis = dir.clone(),
    offset = p.clone(),
    right = dir.clone()
  let last

  function reset() {
    last = undefined
  }

  function commit(ship, style, now) {
    last = { ship, style, now }
  }

  // 按到达距离排序。从入口沿纵轴试探，忽略单次星矛无法衔接的间隙。
  // 三次接力之后的纵列仍有价值，下一次出击可继续顺着原方向推进。
  function column(h) {
    let tail = 0,
      hull = h.ship.L,
      links = 0,
      value = 0
    for (const g of live) {
      if (g.d < h.d + 40) continue
      const along = offset.subVectors(g.forecast, h.forecast).dot(axis)
      const gap = along - tail - (hull * 0.52 + 12)
      if (gap < 5 || gap > 510) continue
      const miss = offset.addScaledVector(axis, -along).length()
      const width = Math.min(108, 12 + gap * 0.22)
      if (miss > width) continue
      value += (links++ < 3 ? 208 : 52) * (1 - (0.48 * miss) / width)
      hull = g.ship.L
      tail = along
    }
    return value
  }

  // 对齐发射后的左右舷。子滴能各自找到不同方向的近舰时，优先从中间切入。
  function spread(h) {
    right.set(-axis.z, 0, axis.x)
    if (right.lengthSq() < 0.0001) right.set(1, 0, 0)
    else right.normalize()
    let left = 0,
      starboard = 0,
      available = 0
    for (const g of live) {
      if (g === h || g.relative.dot(axis) < -0.08 * g.d) continue
      const d2 = offset.subVectors(g.relative, h.relative).lengthSq()
      if (d2 < 25 || d2 > 450 ** 2) continue
      available++
      const lateral = offset.dot(right)
      const v = Math.min(Math.abs(lateral), 225) * 0.82 + 75 * (1 - Math.sqrt(d2) / 450)
      if (lateral < -42) left = Math.max(left, v)
      if (lateral > 42) starboard = Math.max(starboard, v)
    }
    return Math.min(2, available) * 180 + left + starboard + Math.min(left, starboard)
  }

  // 冲击波从舰体表面的破口扩散，估算入射点和邻舰朝向波源的船体余量。
  function cluster(h, ready) {
    const depth =
      h.ship.L * Math.min(0.45, 0.09 / Math.max(0.001, Math.abs(axis.z), Math.abs(axis.y)))
    let count = 0,
      margin = 0
    for (const g of live) {
      if (g === h) continue
      const d = offset.subVectors(g.forecast, h.forecast).addScaledVector(axis, depth).length()
      const edge = d - g.ship.L * (0.08 + (0.25 * Math.abs(offset.x)) / Math.max(d, 1))
      if (edge > waveRadius) continue
      count++
      margin += Math.min(1, (waveRadius - edge) / 75)
    }
    // 回充时在编队上下方寻找孤舰，把密集舰群留给下一道波。
    return ready
      ? Math.min(4, count) * 190 + Math.min(7, margin) * 45
      : 185 * Math.abs(axis.y) - Math.min(count, 8) * 30
  }

  function pick(style, now, ready = true) {
    live.length = 0
    let priority = Infinity
    for (const h of pool) {
      const s = h.ship
      if (!s.alive) continue
      h.d = h.relative.subVectors(s.pos, p).length()
      h.forecast.copy(h.relative)
      if (s.vel) h.forecast.addScaledVector(s.vel, Math.min(0.7, h.d / forms[style].speed))
      priority = Math.min(priority, s.k)
      live.push(h)
    }
    if (style === 1) live.sort((a, b) => a.d - b.d)
    let winner,
      cost = Infinity
    for (const h of live) {
      const s = h.ship
      // 舰种顺序为旗舰、航母、巡洋舰、驱逐舰、护卫舰、补给舰。
      if (style === 0 && s.k !== priority) continue
      axis.copy(style === 2 ? h.relative : h.forecast).normalize()
      const turn = 1 - axis.dot(dir)
      let score = h.d + turn * (style === 1 ? 285 : style === 2 ? 92 : 145)
      if (last?.ship === s && last.style === style && now - last.now < 1.4) score += 580
      if (style === 1) score -= column(h)
      // 横越编队，分流充能完成时优先选择可从两翼包夹的三舰组。
      if (style === 2) score -= 270 * Math.abs(axis.x) + (ready ? spread(h) : 0)
      if (style === 3) score -= cluster(h, ready)
      if (score < cost) {
        cost = score
        winner = s
      }
    }
    return winner
  }

  return { reset, pick, commit }
}
