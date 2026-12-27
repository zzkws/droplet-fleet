// 玩家与分体只改变航向和速度。击破仍由当前物理子步的运动线段决定。
import { Vector3, Quaternion, MathUtils } from 'three/webgpu'
const { clamp, smoothstep } = MathUtils
const V = () => new Vector3()
const rad = Math.PI / 180
export const holdDelay = 0.16
export const forms = [
  {
    name: '镜滴',
    action: '追击',
    tip: '点按精准贯穿，按住自动折返连穿',
    speed: 1450,
    color: '#94eaff',
  },
  {
    name: '星矛',
    action: '连穿',
    tip: '高速贯穿，沿同一航线追击至多四艘',
    speed: 2280,
    color: '#ffd38c',
  },
  {
    name: '分流',
    action: '夹击',
    tip: '分出两枚子滴，分别追击两侧舰船',
    speed: 1450,
    color: '#7efbd1',
  },
  {
    name: '潮汐',
    action: '震荡',
    tip: '撞舰时扩散冲击波，波及至多四艘邻舰',
    speed: 1280,
    color: '#d9b3ff',
  },
]

// 以当前相对位置和观测速度求首次相遇，较远的机动仅取有限前视量。
// 每个物理子步重新估计，转弯后不用等到下一次按键。
export function intercept(h, origin, speed, out) {
  out.subVectors(h.pos, origin)
  const vel = h.vel
  if (!vel) return out
  const b = out.dot(vel),
    range = out.lengthSq()
  const disc = b * b + (speed * speed - vel.lengthSq()) * range
  if (disc <= 0 || Math.sqrt(disc) <= b) return out
  const eta = range / (Math.sqrt(disc) - b)
  return out.addScaledVector(vel, h.fighter ? Math.min(0.64, eta) : (1 - Math.exp(-0.85 * eta)) / 0.85)
}

export function guidance(ships, p, dir) {
  let index = 0,
    enabled = true,
    run,
    soft,
    pin,
    pinUntil,
    freeUntil,
    chain,
    presses
  const u = V(),
    wanted = V(),
    turn = new Quaternion(),
    delta = new Quaternion()
  const stats = {}
  function reset() {
    run = soft = pin = chain = null
    pinUntil = freeUntil = -1
    presses = 0
    Object.assign(stats, { locks: 0, strikes: 0, links: 0, turns: 0, grazes: 0, reversals: 0, swipes: 0 })
  }
  reset()
  function cancel(now, grace = 0.2) {
    run = soft = chain = pin = null
    freeUntil = now + grace
  }
  function select(i) {
    index = (i + forms.length) % forms.length
  }
  function assign(h, time) {
    pin = h
    soft = null
    pinUntil = time + (h?.fighter ? 1.35 : 1.25)
    freeUntil = -1
  }
  function designated(time) {
    if (!pin?.alive || time > pinUntil) return
    const facing = u.subVectors(pin.pos, p).normalize().dot(dir)
    if (facing > (pin.fighter ? 0.52 : 0.8)) return pin
  }
  function toggle(time) {
    enabled = !enabled
    soft = chain = null
    if (!enabled && run) run.guided = run.rush = false
    if (!enabled && run?.focus) {
      run.left = Math.min(run.left, run.focus.pos.distanceTo(p) + run.focus.L * 0.52 + 12)
      run.focus = null
    }
    freeUntil = time
  }

  // 近距离允许较宽的瞄准误差。比较的是沿当前航线的偏差和距离，
  // 因此不会因为远处恰有一艘居中就跳过眼前的舰船。
  function acquire(kind, current, time, axis) {
    const lane = kind === 'lane',
      auto = kind === 'soft',
      link = kind === 'link'
    const range = lane ? 510 : link ? Infinity : auto ? 470 : 3300
    let best = Infinity,
      picked
    // 手选目标有短暂优先权。巡航经过一艘更近的舰时，仍保留玩家选的目标。
    const explicit = auto && designated(time)
    for (const h of ships) {
      if (!h.alive || (explicit && h !== explicit)) continue
      u.subVectors(h.pos, p)
      const sq = u.lengthSq()
      if (sq < 1 || sq > range * range) continue
      const along = u.dot(dir)
      if (!link && along <= 0) continue
      const d = Math.sqrt(sq),
        z = along / d
      if (link) {
        // 穿出纵列后允许整圈找舰。把转弯耗时折算为距离，优先顺势穿透，
        // 但不为正前方的远舰飞越整座战区。背后只剩一艘时仍会折返。
        const cost = d + 380 * (1 - z) + 90 * Math.max(0, -z)
        if (cost < best) {
          picked = h
          best = cost
        }
        continue
      }
      const near = 1 - smoothstep(d, 110, 900)
      // 星矛只为近处仍在纵列上的舰修正航向。过早拐向一艘横移的近舰，
      // 穿出之后反而会把后面整列甩到视线外。
      let cone = lane
        ? 10.5 + 9.5 * smoothstep(d, 65, 250)
        : auto
          ? 6 + near * 7
          : 13 + 11 * near
      if (h === current && !lane) cone += auto ? 4 : 1.5
      if (z < Math.cos(cone * rad)) continue
      const axisDot = lane ? u.dot(axis) / d : 1
      if (axisDot < 0.94) continue
      const penalty = 1 - z + 0.8 * (1 - axisDot)
      const score =
        d + penalty * (2400 + d * 2) - (h === current ? (auto ? 46 : 24) : 0)
      if (score < best) {
        best = score
        picked = h
      }
    }
    return picked
  }
  function preview(current, time) {
    if (run?.focus?.alive) return run.focus
    if (!enabled) return null
    if (run?.hit && chain?.active) return chain.route ? chain.route.find(h=>h.alive) : acquire('link', null, time)
    return designated(time) || (soft?.alive ? soft : acquire('dash', current, time))
  }
  function start(target, now, previous, lane = false, charged = false) {
    if (!previous) chain = enabled ? { since: now, active: charged } : null
    const form = previous && lane ? previous.form : index
    const v = forms[form].speed
    const distance = target ? p.distanceTo(target.pos) : 0
    const forward = lane ? previous.axis : dir.clone()
    // 点选侧面的纵列时，以玩家点中的舰为基准，避免继续沿原镜头方向索敌。
    if (form === 1 && target && !lane) forward.subVectors(target.pos, p).normalize()
    const reversing = target && u.subVectors(target.pos, p).dot(dir) <= 0
    if (reversing) stats.reversals++
    run = {
      id: ++presses,
      reversing,
      rush: !!chain?.active || !!previous?.pilot,
      pilot: !!previous?.pilot,
      form,
      v,
      focus: target,
      left: target
        ? distance * (target.fighter ? 2.25 : 1.2) + target.L + 110
        : form === 1
          ? 1510
          : 960,
      axis: forward,
      lane: lane ? previous.lane + 1 : 1,
      hit: false,
      guided: !!target,
      continuing: !!previous,
      spent: false,
    }
    if (target) stats.locks++
    if (previous) stats.links++
    soft = pin = null
    return run
  }
  function launch(target, now, charged = false) {
    const h = preview(target, now) || (charged && enabled ? acquire('link', null, now) : undefined)
    return start(h, now, null, false, charged)
  }
  function steer(h, speed, dt, passive, rush = false) {
    intercept(h, p, speed, wanted)
    const distance = wanted.length()
    if (distance < 0.001) return 1
    wanted.divideScalar(distance)
    const angle = Math.acos(clamp(dir.dot(wanted), -1, 1))
    if (angle < 0.00001) return 1
    // 比例转向随剩余飞行时间收紧。大夹角时先收油再拐弯，
    // 避免对着侧面目标绕圈。被动吸附的最大转速较低。
    const urgency = speed / Math.max(7, distance)
    const response = (passive ? 4 : rush ? 18 : 8.5) + urgency * (passive ? 2.45 : 3.9)
    const rate = h.fighter
      ? 7.2 + Math.min(10, urgency * 0.48)
      : passive
        ? 1.25 + Math.min(2.3, urgency * 0.31)
        : rush
          ? 10.6 + Math.min(3.5, urgency * 0.3)
          : 4.4 + Math.min(1.5, urgency * 0.22)
    const step = Math.min(angle * (1 - Math.exp(-dt * response)), rate * dt)
    delta.setFromUnitVectors(dir, wanted)
    turn.identity().slerp(delta, step / angle)
    dir.applyQuaternion(turn).normalize()
    stats.turns++
    if (passive) return 1
    const remain = angle - step
    const scale = 0.095 + 0.905 * Math.pow(Math.max(0, Math.cos(remain)), 5)
    const corner = h.fighter ? 1 : (0.55 * rate) / Math.max(0.01, urgency * Math.sin(remain))
    return Math.min(scale, corner, remain > 0.12 ? (distance * 0.34) / Math.max(0.01, speed * dt) : 1)
  }
  // 只有新的按压可以建立接力。拖动或刹停销毁 chain，物理按键仍按着也不会反抢控制。
  function connect(now, held) {
    if (chain && !chain.active && now - chain.since >= holdDelay) chain.active = true
    if (run && chain?.active && !run.rush) {
      run.rush = true
      // 对着空处点按仍是直冲。长按则中途切入附近舰阵，不必飞完空行程。
      if (!run.guided) {
        const h = acquire('link', null, now)
        if (h) return start(h, now, run)
      }
    }
    if (run?.left > 1e-6) return
    if (chain?.route) {
      // 划线指令优先于纵列与自动选舰。子滴或折光已经击破的目标直接跳过。
      while (chain.route.length) {
        const next = chain.route.shift()
        if (next.alive) return start(next, now, run)
      }
      if (!held) {
        chain = run = null
        return
      }
      chain.route = null
    }
    if (run?.hit && enabled && run.guided && (!run.rush || run.pilot || chain?.active)) {
      if (index === 1 && run.form === 1 && run.lane < 4) {
        const next = acquire('lane', null, now, run.axis)
        if (next) return start(next, now, run, true)
      }
    }
    if (chain && run) chain.previous = run
    run = null
    if (chain?.active && chain.previous) {
      // 被子滴或冲击波抢先击破、擦过目标，也继续找下一艘。
      const next = acquire('link', null, now)
      if (next) return start(next, now, chain.previous)
      chain = null
    }
  }
  function step(dt, now, cruise, sprint, held, current, level = 0) {
    if (!held && !chain?.route) chain = null
    const fresh = connect(now, held)
    let v = sprint ? forms[index].speed : cruise
    if (run) {
      const h = run.focus
      if (h) {
        const ahead = u.subVectors(h.pos, p).dot(dir)
        if (ahead > 0) run.reversing = false
        if (!h.alive || (!run.reversing && ahead <= 0)) {
          if (h.alive) stats.grazes++
          run.focus = null
          run.left = Math.min(run.left, run.rush ? 30 : 85)
        }
      }
      const boost = run.rush && !run.focus?.fighter ? 1 + 0.22 * level : 1
      // 跨队划线的长距离段先提速，接近时收回到形态速度以完成转弯。
      const transfer = chain?.route && run.focus ? Math.min(3850, p.distanceTo(h.pos) * 3.8) : 0
      const top = Math.max(run.v * boost, transfer)
      v = top * (run.focus ? steer(run.focus, top, dt, false, run.rush) : 1)
      const d = Math.min(run.left, v * dt)
      run.left -= d
      return { v, d, fresh }
    }
    if (enabled && now >= freeUntil && v > 48) {
      const h = acquire('soft', soft || current, now)
      if (h && p.distanceTo(h.pos) < Math.min(470, 105 + v * 0.55)) {
        soft = h
        steer(h, v, dt, true)
      } else soft = null
    } else soft = null
    return { v, d: v * dt }
  }
  function hit(h, now, traveled = 0) {
    if (h === soft) soft = null
    if (!run || run.hit || (run.focus && h !== run.focus)) return
    run.hit = true
    if (run.focus) {
      stats.strikes++
      run.left = Math.max(0, u.subVectors(h.pos, p).dot(dir) + h.L * 0.52 + 12 - traveled)
      run.focus = null
    }
    freeUntil = now + 0.055
  }
  return {
    reset,
    cancel,
    assign,
    select,
    preview,
    step,
    hit,
    launch,
    toggle,
    stats,
    trace(list, now) {
      const targets = list.filter(h => h?.alive && !h.fighter)
      if (!enabled || !targets.length) return
      stats.swipes++
      const first = start(targets.shift(), now, null, false, true)
      chain.route = targets
      return first
    },
    get route() {
      return chain?.route
    },
    get rushing() {
      return !!chain?.active
    },
    // 托管由规划器逐次下达出击指令。可以叠加超载与折光，
    // 但不抢走规划器下一次选舰的权利。星矛仍能沿同一纵列贯穿四舰。
    dispatch(h, now) {
      const order = start(h, now, null, false, true)
      order.pilot = true
      chain = null
      return order
    },
    strike(h, now, charged = false) {
      return start(enabled && h?.alive ? h : null, now, null, false, charged)
    },
    get form() {
      return index
    },
    get enabled() {
      return enabled
    },
    get run() {
      return run
    },
    get tracking() {
      return run?.focus || soft
    },
  }
}
