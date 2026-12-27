import * as T from 'three/webgpu'
import { forms } from './guidance.js'
const V = (...args) => new T.Vector3(...args)
const { clamp, smoothstep } = T.MathUtils
const light = {
  transparent: true, blending: T.AdditiveBlending, depthWrite: false, toneMapped: false,
}
const curve = [
  // 横向截面从亮芯到晕边，按线性颜色混合。只写入一个动态网格。
  [-7, 0, 0], [-3.5, .07, 0], [-1.65, .24, 0], [-.76, .69, .18],
  [0, 1, 1], [.76, .69, .18], [1.65, .24, 0], [3.5, .07, 0], [7, 0, 0],
]
function strips(group) {
  const geo = new T.BufferGeometry(), width = curve.length
  const n = 240 * width
  const pos = new T.BufferAttribute(new Float32Array(n * 3), 3).setUsage(T.DynamicDrawUsage)
  const color = new T.BufferAttribute(new Float32Array(n * 4), 4).setUsage(T.DynamicDrawUsage)
  const idx = new T.BufferAttribute(new Uint16Array(n * 6), 1).setUsage(T.DynamicDrawUsage)
  geo.setAttribute('position', pos)
  const normals = new T.BufferAttribute(new Float32Array(n * 3), 3)
  for (let i = 0; i < n; i++) normals.setZ(i, 1)
  geo.setAttribute('normal', normals)
  geo.setAttribute('color', color)
  geo.setIndex(idx)
  const material = new T.MeshBasicMaterial({ ...light, side: T.DoubleSide, vertexColors: true })
  material.forceSinglePass = true
  const grid = new T.Mesh(geo, material)
  grid.frustumCulled = false
  grid.renderOrder = 6
  group.add(grid)
  let total, index
  function clear() {
    total = index = 0
  }
  function row(start, p, side, size, tint, power, offset = 0) {
    for (const [x, a, white] of curve) {
      const d = x * size + offset
      const k = total++
      pos.setXYZ(k, p.x + side.x * d, p.y + side.y * d, p.z + side.z * d)
      color.setXYZW(k, tint.r + white, tint.g + white, tint.b + white, power * a)
      if (!start && x !== -7) {
        const j = k - width
        idx.setXYZ(index, j - 1, j, k - 1)
        idx.setXYZ(index + 3, k - 1, j, k)
        index += 6
      }
    }
  }
  function flush() {
    grid.visible = !!index
    if (!index) return
    geo.setDrawRange(0, index)
    pos.needsUpdate = color.needsUpdate = idx.needsUpdate = true
  }
  return { clear, row, flush }
}
function lensTexture() {
  const n = 128, data = new Uint8Array(n * n * 4)
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const d = Math.hypot((i + .5) / n - .5, (j + .5) / n - .5) * 2
    const luma = Math.min(1, Math.exp(-d * 9) * 1.25 + .19 * Math.exp(-d * 3.7)) * (1 - smoothstep(d, .61, 1))
    const tint = Math.round(255 * Math.pow(luma, .94))
    data.set([tint, tint, tint, tint], (j * n + i) * 4)
  }
  const tex = new T.DataTexture(data, n, n)
  tex.minFilter = tex.magFilter = T.LinearFilter
  tex.needsUpdate = true
  return tex
}
const tints = [0x1ebeff, 0xffa437, 0x18ffa6, 0xb372ff].map(x => new T.Color(x))
const pearl = new T.Color(0x81edff)
// 跟踪物理子步，拐角处和低帧率下也能保留经过的真实折线。
export function wakeField(scene, player, drive, prism) {
  const root = new T.Group()
  scene.add(root)
  const mesh = strips(root)
  const map = lensTexture()
  function star(tint, overlay = false) {
    const sprite = new T.Sprite(new T.SpriteMaterial({ ...light, map, color: tint, depthTest: !overlay }))
    root.add(sprite)
    sprite.renderOrder = overlay ? 10 : 7
    return sprite
  }
  const head = star(0xffffff, true), glint = star(0xffffff, true), glow = star(0xffffff, true)
  const spark = star(0xaeefff), rayTips = prism.rays.map(() => star(0xbef6ff))
  const history = Array.from({length: 128}, () => ({ p: V(), t: 0 }))
  const eye = V(), tangent = V(), axis = V(), last = V(), u = V()
  let front, count
  function reset() {
    front = count = 0
    root.visible = false
  }
  reset()
  function sample(t, distance) {
    if (!distance || !drive.run) return
    if (count && t - history[front].t > .08) count = 0
    front = (front + 1) % history.length
    const item = history[front]
    item.p.copy(player)
    item.t = t
    count = Math.min(count + 1, history.length)
  }
  const get = j => history[(front + history.length - j) % history.length]
  function draw(mode, t, c, mix, quality, film) {
    const burst = film ? film.prism : prism
    root.visible = film ? burst.burstAge < .61 :
      (mode === 'play' || mode === 'pause' || mode === 'end') &&
      (burst.burstAge < .61 || (count > 0 && t - history[front].t < .6))
    if (!root.visible) return
    const tint = tints[film ? film.form : drive.form]
    mesh.clear()
    const life = .32 + .16 * mix
    const dist = c.position.distanceTo(player)
    const active = !film && count && smoothstep(dist, 20, 135) * mix * (1 - smoothstep(t - get(0).t, 0, .16))
    head.visible = glow.visible = glint.visible = active > .001
    if (head.visible) {
      head.position.copy(player)
      glint.position.copy(player)
      glow.position.copy(player)
      glow.material.color.copy(tint)
      head.material.color.set(forms[drive.form].color)
      const flash = Math.exp(-prism.age * 17)
      glow.scale.setScalar(dist * (.144 + .044 * flash))
      glow.material.opacity = 1.4 * active
      head.scale.setScalar(dist * .048)
      head.material.opacity = active * 1.75
      glint.scale.set(dist * (.13 + .09 * flash), dist * .006, 1)
      glint.material.opacity = active * (.93 + .41 * flash)
    }
    last.set(0, 0, 0)
    for (let i = 0; !film && i < count; i++) {
      const {p, t:stamp} = get(i)
      const age = t - stamp
      if (age >= life) break
      const prev = get(Math.max(0, i - 1)).p
      const next = get(Math.min(count - 1, i + 1)).p
      tangent.subVectors(prev, next)
      eye.subVectors(c.position, p)
      axis.crossVectors(eye, tangent).normalize()
      if (axis.dot(last) < 0) axis.negate()
      last.copy(axis)
      const fade = 1 - age / life
      const width = clamp(eye.length() * .0046, .016, 3.35) * (.22 + .78 * fade)
      const strength = Math.pow(fade, 1.4) * (.7 + .7 * mix)
      mesh.row(!i, p, axis, width, tint, strength)
    }
    const peak = burst.burstAge
    spark.visible = peak < .38
    if (spark.visible) {
      const size = 290 * (1 - smoothstep(peak, .01, .38))
      spark.position.copy(burst.center)
      spark.scale.set(size * 1.9, size, 1)
      spark.material.opacity = .98
    }
    for (const [i, ray] of burst.rays.entries()) {
      const tip = rayTips[i]
      tip.visible = false
      if (!ray.active || ray.age <= 0 || peak > .6) continue
      const alpha = 1 - smoothstep(ray.fade, .005, .19)
      const width = clamp(c.position.distanceTo(ray.tip) * .003, .36, 2.85)
      eye.subVectors(c.position, ray.from)
      tangent.subVectors(ray.tip, ray.from)
      axis.crossVectors(eye, tangent).normalize()
      const f = smoothstep(ray.fade, .026, .19)
      u.lerpVectors(ray.from, ray.tip, f)
      mesh.row(true, u, axis, width * .64, pearl, alpha * .44)
      u.lerp(ray.tip, .65)
      mesh.row(false, u, axis, width, tint, alpha * .84)
      mesh.row(false, ray.tip, axis, width * 1.7, pearl, alpha)
      tip.visible = quality > 0
      tip.position.copy(ray.tip)
      tip.scale.setScalar(width * 40)
      tip.material.opacity = alpha
    }
    mesh.flush()
  }
  return { draw, sample, reset }
}
