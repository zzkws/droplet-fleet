import * as T from 'three/webgpu'
import { forms } from './guidance.js'
const V = (...a) => new T.Vector3(...a)

// 从舰阵斜上方观察。航迹取自每次碰撞子步结束时的水滴位置。
export function wideCamera(scene, c, p) {
  const focal = V(),
    arm = V(),
    desired = V(),
    tangent = V(),
    normal = V(),
    view = V()
  const recording = [],
    store = []
  const group = new T.Group()
  scene.add(group)
  const count = 190,
    lifetime = 1.36
  function strip(alpha, width) {
    const geo = new T.BufferGeometry(),
      indices = []
    const data = new T.BufferAttribute(new Float32Array(count * 6), 3)
    const shade = new T.BufferAttribute(new Float32Array(count * 6), 3)
    for (let i = 2; i < count * 2; i += 2) indices.push(i - 2, i - 1, i, i, i - 1, i + 1)
    geo.setAttribute('position', data.setUsage(T.DynamicDrawUsage))
    geo.setAttribute('color', shade.setUsage(T.DynamicDrawUsage))
    const normals = new T.BufferAttribute(new Float32Array(count * 6), 3)
    for (let j = 0; j < count * 2; j++) normals.setXYZ(j, 0, 0, 1)
    geo.setAttribute('normal', normals)
    geo.setIndex(indices)
    const ribbon = new T.Mesh(
      geo,
      new T.MeshBasicMaterial({
        transparent: true,
        opacity: alpha,
        vertexColors: true,
        side: T.DoubleSide,
        depthWrite: false,
        blending: T.AdditiveBlending,
        toneMapped: false,
      }),
    )
    ribbon.frustumCulled = false
    group.add(ribbon)
    return { ribbon, geo, data, shade, width }
  }
  const layers = [strip(0.75, 1.5), strip(0.13, 5)]
  const texture = document.createElement('canvas')
  texture.width = texture.height = 96
  const ctx = texture.getContext('2d')
  const glow = ctx.createRadialGradient(48, 48, 0, 48, 48, 48)
  for (const [at, alpha] of [
    [0, 1],
    [0.08, 1],
    [0.15, 0.72],
    [0.36, 0.25],
    [1, 0],
  ])
    glow.addColorStop(at, 'rgba(255,255,255,' + alpha + ')')
  ctx.fillStyle = glow
  ctx.fillRect(0, 0, 96, 96)
  const lamp = new T.Sprite(
    new T.SpriteMaterial({
      map: new T.CanvasTexture(texture),
      transparent: true,
      depthWrite: false,
      blending: T.AdditiveBlending,
      toneMapped: false,
    }),
  )
  group.add(lamp)
  let distance,
    age = 0,
    fresh = true
  function reset() {
    store.push(...recording.splice(0))
    group.visible = false
    fresh = true
    age = 0
  }
  function sample(time) {
    while (recording.length && (recording[0].t < time - lifetime || recording.length >= count))
      store.push(recording.shift())
    const last = recording.at(-1)
    if (last && time - last.t < 1 / 115 && last.point.distanceToSquared(p) < 6 * 6) return
    const item = store.pop() || { point: V() }
    item.point.copy(p)
    item.t = time
    recording.push(item)
  }
  function frame(dt, h) {
    age += dt
    // 保持水滴和下次入射方向在同一画幅内，长距离转场不拉到全场之外。
    const span = h?.alive ? h.pos.distanceTo(p) : 0
    desired.copy(p)
    if (span > 1) desired.lerp(h.pos, Math.min(0.35, 195 / span))
    const goal = Math.min(1480, 780 + 0.44 * span) * Math.max(1, 1.46 / c.aspect)
    if (fresh) {
      focal.copy(p)
      distance = goal
      fresh = false
    }
    focal.lerp(desired, 1 - Math.exp(-dt * 5.3))
    view.subVectors(focal, p).clampLength(0, 228)
    focal.addVectors(p, view)
    distance = T.MathUtils.lerp(distance, goal, 1 - Math.exp(-dt * 2.15))
    const az = -0.75 + 0.18 * Math.sin(age * 0.24)
    arm.set(Math.sin(az), 0.74, Math.cos(az)).normalize()
    c.position.copy(focal).addScaledVector(arm, distance)
    c.up.set(0, 1, 0)
    c.lookAt(focal)
    c.fov = 54
  }
  function draw(now, i, show) {
    group.visible = show
    if (!show) return
    const tint = forms[i].color
    lamp.position.copy(p)
    lamp.material.color.set(tint).multiplyScalar(2.45)
    lamp.scale.setScalar(Math.min(80, c.position.distanceTo(p) * 0.064))
    for (const { geo, ribbon, shade, data, width } of layers) {
      ribbon.visible = recording.length > 1
      if (!ribbon.visible) continue
      ribbon.material.color.set(tint)
      for (let j = 0; j < recording.length; j++) {
        const { point, t } = recording[j]
        const fade = Math.max(0, 1 - (now - t) / lifetime)
        const widthAtPoint = width * fade * Math.min(1.6, c.position.distanceTo(point) / 775)
        tangent.subVectors(recording[j + 1]?.point || p, recording[j - 1]?.point || point)
        normal
          .crossVectors(tangent, view.subVectors(c.position, point))
          .normalize()
          .multiplyScalar(widthAtPoint)
        for (let k = 0; k < 2; k++) {
          const index = 2 * j + k
          view.copy(point).addScaledVector(normal, 2 * k - 1)
          data.setXYZ(index, view.x, view.y, view.z)
          shade.setXYZ(index, fade, fade, fade)
        }
      }
      geo.setDrawRange(0, Math.max(0, (recording.length - 1) * 6))
      data.needsUpdate = shade.needsUpdate = true
    }
  }
  reset()
  return {
    reset,
    sample,
    frame,
    draw,
    hide() {
      group.visible = false
    },
  }
}
