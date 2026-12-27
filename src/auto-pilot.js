// 人机只接管水滴的航向和冲刺输入。主滴、子滴和震荡仍由实战扫掠判定。
import { Quaternion, Vector3, MathUtils } from 'three/webgpu'
import { createPlanner } from './auto-plan.js'
import { forms, intercept } from './guidance.js'
import { cooldown } from './drop-powers.js'

export const tactics = [
  ['斩首', '先追旗舰，再逐级击破航母和护航舰'],
  ['贯阵', '寻找纵列，高速贯穿同一航线上的战舰'],
  ['蜂群', '寻找两翼目标，放出两枚子滴分头夹击'],
  ['震荡', '突入密集编队，让冲击波扫过邻舰'],
]

export function autoPilot(ships, p, dir, drive, powers) {
  const plan = createPlanner(ships, p, dir)
  const aim = new Vector3(),
    steering = new Quaternion(),
    turn = new Quaternion()
  let active = false,
    restoreAssist = false,
    pending,
    earliest,
    seenRun,
    timeout,
    plannedAt
  let committed = 0,
    opening,
    phase = '',
    selected
  function stop(now) {
    if (!active) return
    active = false
    drive.cancel(now)
    if (restoreAssist) drive.toggle(now)
    pending = null
  }
  function begin(now, style) {
    if (active) stop(now)
    drive.select(style)
    plan.reset()
    selected = style
    committed = 0
    restoreAssist = !drive.enabled
    if (restoreAssist) drive.toggle(now)
    drive.cancel(now)
    pending = seenRun = null
    active = true
    opening = true
    earliest = now + (now > 0 ? 0.08 : 0.32)
    phase = '索敌'
  }
  function step(dt, now, launch) {
    const i = drive.form
    if (selected !== i) {
      plan.reset()
      pending = null
      selected = i
    }
    if (drive.run) {
      const run = drive.run
      if (run !== seenRun) {
        seenRun = run
        timeout = now + Math.max(1.15, (2 * run.left) / run.v + 0.6)
      }
      if (now <= timeout) {
        phase = run.hit ? '穿出' : run.lane > 1 ? '连穿' : '冲刺'
        return run.focus
      }
      // 长时间未能接近目标时放弃本轮，再以当前舰位重新选线。
      drive.cancel(now)
    }
    if (seenRun) {
      earliest = now + [0.045, 0.025, 0.055, 0.065][i]
      seenRun = null
    }
    const charge = powers.charge(i, now)
    const ready = charge >= 1 && (i !== 2 || !powers.wings.some((w) => w.active))
    if (!pending?.alive || now - plannedAt > 1.55) {
      pending = plan.pick(i, now, ready)
      plannedAt = now
    }
    if (!pending) {
      phase = '索敌'
      return
    }
    const h = pending
    intercept(h, p, forms[i].speed, aim)
    const distance = aim.length()
    if (distance < 0.0001) aim.copy(dir)
    else aim.divideScalar(distance)
    const angle = Math.acos(MathUtils.clamp(dir.dot(aim), -1, 1))
    const rate = [8.9, 10.2, 9.3, 8.6][i]
    if (angle > 0.00001) {
      steering.setFromUnitVectors(dir, aim)
      const progress = Math.min(1, (dt * rate) / angle, 1 - Math.exp(-dt * 32))
      turn.identity().slerp(steering, progress)
      dir.applyQuaternion(turn).normalize()
    }
    phase = opening ? '锁定' : '转向'
    if (now < earliest || angle > 0.17) return h
    // 等待即将恢复的能力。潮汐以预计抵达舰体时的充能为准。
    const wait =
      (1 - charge) * cooldown[i] - (i === 3 ? Math.max(0, distance - 0.5 * h.L) / forms[i].speed : 0)
    if ((wait > 0 && wait < 0.24) || (i === 3 && powers.pulse.active && powers.pulse.t < 0.43)) {
      phase = '蓄势'
      return h
    }
    dir.copy(aim)
    plan.commit(h, i, now)
    committed++
    opening = false
    pending = null
    phase = '冲刺'
    const order = drive.dispatch(h, now)
    order.continuing = committed > 1
    launch(order)
    return h
  }
  return {
    begin,
    stop,
    step,
    get active() {
      return active
    },
    get focus() {
      return drive.run?.focus || pending
    },
    get phase() {
      return phase
    },
    get sorties() {
      return committed
    },
  }
}
