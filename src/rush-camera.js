import { MathUtils, Vector3, Quaternion } from 'three/webgpu'
const V = (...a) => new Vector3(...a)
const { clamp, lerp, smoothstep } = MathUtils
const worldUp = V(0, 1, 0)

// 连续折返时相机只跟随位置，方位缓慢追赶航迹。水滴可以在一个镜头内折返多次。
export function rushCamera(player, dir, drive, prism) {
  const center = V(), arm = V(), home = V(), turn = new Quaternion(), q = new Quaternion()
  let travel = 0, angle = 0, distance = 0, zoom = 1, bank = 0, pitch = .82
  function reset() {
    travel = bank = 0
  }
  function wheel(dy) {
    if (travel) zoom = clamp(zoom * Math.exp(dy * .00093), .72, 1.72)
  }
  function frame(dt, camera, focus, cinematic, arrival) {
    const following = drive.rushing || drive.run?.rush || (arrival && travel > 0)
    if (!travel) {
      if (!following) return
      center.copy(player)
      angle = Math.atan2(dir.x, -dir.z) - .56
      pitch = .82
      distance = 600 * zoom
    }
    travel = clamp(travel + dt * (following ? 2.6 : -3.25), 0, 1)
    if (!travel) return
    const mix = smoothstep(travel, 0, 1)
    const low = smoothstep(-center.y, -110, 290)
    const wave = Math.exp(-prism.burstAge * 5.7)
    const az = Math.atan2(dir.x, -dir.z)
    const steer = Math.sin(az - angle - .56)
    angle += dt * .37 * steer
    bank = lerp(bank, steer * .038, 1 - Math.exp(-dt * 2.9))
    const desired = (578 + 53 * prism.level + 163 * low + (cinematic ? 65 * wave : 0)) *
      zoom * Math.max(1, 1.48 / camera.aspect)
    distance = lerp(distance, desired, 1 - Math.exp(-dt * 3.6))
    center.lerp(player, 1 - Math.exp(-dt * 12.5))
    // 舰群分成上下两层。飞到下层时抬升镜位，同时约束追赶滞后，避免水滴飞出画框。
    // 改变相机俯角不直接跟随玩家高度。上下穿越时限制俯仰速度，保留稳定的地平线。
    const incline = .72 + .28 * low
    pitch += clamp((incline - pitch) * (1 - Math.exp(-dt * 2.3)), -.36 * dt, .36 * dt)
    const span = Math.cos(pitch)
    arm.set(-Math.sin(angle) * span, Math.sin(pitch), Math.cos(angle) * span)
    center.sub(player).clampLength(0, distance * .23).add(player)
    home.subVectors(camera.position, player)
    const length = home.length()
    home.normalize()
    turn.setFromUnitVectors(home, arm)
    home.applyQuaternion(q.identity().slerp(turn, mix))
    camera.position.lerpVectors(player, center, mix).addScaledVector(home, lerp(length, distance, mix))
    // 进出广角时缩短近景注视轴，防止锁定远舰把玩家拖离画面。
    focus.sub(player).clampLength(0, 26).add(player).lerp(center, mix)
    camera.up.lerp(worldUp, mix).normalize()
    if (cinematic) {
      camera.up.x += Math.cos(angle) * bank * mix
      camera.up.z += Math.sin(angle) * bank * mix
    }
    const impact = cinematic ? .56 * Math.exp(-prism.age * 19) + 1.22 * wave : 0
    camera.fov = lerp(camera.fov, 54 + impact, mix)
  }
  return {
    frame, reset, wheel,
    get active() { return travel > 0 },
    get wide() { return travel > .55 },
    get blend() { return smoothstep(travel, 0, 1) },
  }
}
