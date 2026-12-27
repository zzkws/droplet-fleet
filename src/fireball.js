// 破舱后逸出的等离子体、反应堆和两端弹药舱的殉爆。
// 颜色与透光率分开计算。一次实例化提交，按视深从远到近叠加辐射与遮蔽。
import * as T from 'three/webgpu'
import {
  attribute,
  cameraProjectionMatrix,
  positionGeometry,
  screenUV,
  texture,
  uv,
  vec2,
  vec3,
  vec4,
} from 'three/tsl'

const V = () => new T.Vector3()
const { smoothstep } = T.MathUtils
const TWO_PI = Math.PI * 2
const capacity = 768
const areaLimit = [3.2, 5.4, 7.5]

// 周期边界的六层分形噪声。相互独立的 RG、BA 既能做流场，也能作密度细节。
// 每个像素只花几次采样做两级坐标扭曲，避免在片元中反复计算散列函数。
function makeField() {
  const side = 256
  const grid = new Float32Array(side * side)
  const sum = new Float32Array(grid.length)
  const bytes = new Uint8Array(4 * grid.length)
  let seed = 863
  for (let c = 0; c < 4; c++) {
    sum.fill(0)
    for (let n = 4, weight = 0.49; n <= 128; n *= 2, weight *= 0.71) {
      for (let i = 0; i < n * n; i++) {
        seed = (Math.imul(1664525, seed) + 1013904223) | 0
        grid[i] = (weight * seed) / 4294967296
      }
      const mask = n - 1
      for (let y = 0; y < side; y++) {
        const v = (y * n) / side
        const k = v | 0
        const d = v - k
        const t = d * d * (3 - 2 * d)
        const row = k * n
        const next = ((k + 1) & mask) * n
        for (let x = 0; x < side; x++) {
          const u = (x * n) / side
          const i = u | 0
          const j = (i + 1) & mask
          const f = u - i
          const w = f * f * (3 - 2 * f)
          const low = grid[row + i] * (1 - w) + grid[row + j] * w
          const high = grid[next + i] * (1 - w) + grid[next + j] * w
          sum[y * side + x] += low + (high - low) * t
        }
      }
    }
    let mean = 0
    for (let i = 0; i < sum.length; i++) mean += sum[i]
    mean /= sum.length
    for (let i = 0; i < sum.length; i++)
      bytes[i * 4 + c] = Math.min(255, Math.max(0, 128 + 245 * (sum[i] - mean)))
  }
  const t = new T.DataTexture(bytes, side, side)
  t.wrapS = t.wrapT = T.RepeatWrapping
  t.minFilter = T.LinearMipmapLinearFilter
  t.magFilter = T.LinearFilter
  t.generateMipmaps = true
  t.needsUpdate = true
  return t
}

// 用一个浅球冠代替平面。火云在破口处有可见的前缘，装甲和碎片能切进火云。
// 晕边的透明区不用提交整个正方形，减少大块近景喷流的填充开销。
function cap() {
  const geo = new T.InstancedBufferGeometry()
  const points = [0, 0, 0.56],
    coords = [0.5, 0.5],
    indices = []
  const count = 12
  for (const r of [0.6, 1.035])
    for (let i = 0; i < count; i++) {
      const x = r * Math.cos((i * TWO_PI) / count),
        y = r * Math.sin((i * TWO_PI) / count)
      points.push(x, y, r < 1 ? 0.409 : 0)
      coords.push(x * 0.5 + 0.5, y * 0.5 + 0.5)
    }
  for (let i = 1; i <= count; i++) {
    const next = (i % count) + 1
    indices.push(0, i, next, i, count + i, count + next, i, count + next, next)
  }
  geo.setAttribute('position', new T.Float32BufferAttribute(points, 3))
  geo.setAttribute('uv', new T.Float32BufferAttribute(coords, 2))
  geo.setIndex(indices)
  geo.computeVertexNormals()
  return geo
}

function batch(scene) {
  const data = new Float32Array(capacity * 16)
  const stream = new T.InstancedInterleavedBuffer(data, 16)
  const geo = cap()
  function channel(name, offset) {
    geo.setAttribute(name, new T.InterleavedBufferAttribute(stream, 4, offset))
    return attribute(name, 'vec4')
  }
  const point = channel('plasmaPoint', 0)
  const axis = channel('plasmaAxis', 4)
  const field = channel('plasmaField', 8)
  const state = channel('plasmaState', 12)
  const mat = new T.MeshBasicNodeMaterial({
    transparent: true,
    depthTest: true,
    depthWrite: false,
    toneMapped: false,
    blending: T.CustomBlending,
    blendSrc: T.OneFactor,
    blendDst: T.OneMinusSrcAlphaFactor,
  })
  const q = uv().mul(2).sub(1)
  const perpendicular = vec2(axis.y.negate(), axis.x)
  const offset = axis.xy.mul(q.x).mul(axis.z).add(perpendicular.mul(q.y)).mul(point.w)
  const depth = point.z.add(positionGeometry.z.mul(point.w))
  mat.vertexNode = cameraProjectionMatrix.mul(
    vec4(point.xy.mul(depth.div(point.z)).add(offset), depth, 1),
  )

  const atlas = makeField()
  const t = field.z
  const st = field.xy
  const p = vec2(q.x, q.y.mul(q.x.mul(axis.w).add(1)))
  const a = texture(
    atlas,
    p
      .mul(0.31)
      .add(st)
      .add(vec2(t.mul(-0.08), t.mul(0.16))),
  )
  const curl = a.rg.sub(0.5)
  const warp = p.add(curl.mul(t.mul(0.28).add(0.41)))
  const b = texture(
    atlas,
    warp
      .mul(0.46)
      .add(st.yx)
      .sub(vec2(t.mul(0.23), t.mul(0.03))),
  )
  const filaments = warp.add(b.ba.sub(0.5).mul(0.32))
  const c = texture(
    atlas,
    filaments
      .mul(1.31)
      .add(st)
      .add(vec2(t.mul(-0.37), t.mul(0.11))),
  )
  const micro = texture(
    atlas,
    p
      .mul(3.43)
      .add(warp.mul(1.14))
      .add(c.ga.mul(0.34))
      .sub(vec2(t.mul(0.63), t.mul(0.23))),
  )
  const r2 = warp.dot(warp).mul(0.7).add(p.dot(p).mul(0.3))
  const dust = a.a.mul(0.39).add(b.g.mul(0.34)).add(c.b.mul(0.18)).add(micro.a.mul(0.09)).sub(0.5)
  const edge = q.dot(q).smoothstep(0.52, 0.99).oneMinus()
  const column = dust.mul(1.65).sub(r2).add(0.49).sub(t.mul(0.22))
  const fog = column.smoothstep(-0.22, 0.19)
  const knots = b.r.mul(0.44).add(a.b.mul(0.26)).add(c.r.mul(0.18)).add(micro.r.mul(0.12)).sub(0.5)
  const heat = field.w.add(knots.mul(3.07)).add(dust.mul(1.45)).sub(r2.mul(1.3))
  const smoke = vec3(0.029, 0.037, 0.05)
    .mul(b.b.mul(0.94).add(c.a.mul(0.36)))
    .mul(state.z)
  // 炽热喷流背照温度较低的蒸气。局部涡丝在外缘提前变暗，
  // 高密度中心保留白热的气体，长尾冷却为透光的铁灰色。
  const sheath = column.smoothstep(-0.19, 0.11).mul(column.smoothstep(0.13, 0.37).oneMinus())
  const scatter = sheath.mul(knots.mul(1.84).add(0.47).max(0)).mul(t.mul(-3.19).exp())
  const ember = heat.smoothstep(-0.04, 0.27)
  const gold = heat.smoothstep(0.17, 0.74)
  const white = heat.smoothstep(0.49, 1.05)
  const radiance = vec3(1.09, 0.066, 0.006)
    .mul(ember)
    .add(vec3(0.39, 0.59, 0.065).mul(gold))
    .add(vec3(0.23, 0.75, 1.23).mul(white))
    .add(vec3(0.86, 0.22, 0.054).mul(scatter))
  // 镜头贴近爆点时缩短视线方向上的有效光程，仍保留视野两侧掠过的喷流。
  const local = screenUV.sub(0.5).mul(vec2(1.54, 1))
  const clear = local.dot(local).smoothstep(0, 0.31).mul(0.56).add(0.011)
  const optical = fog.mul(edge).mul(state.x).mul(state.w.mix(1, clear))
  const light = optical.mul(state.y)
  const bloom = r2.mul(-5.2).sub(t.mul(t).mul(8)).exp().mul(optical).mul(0.25)
  mat.fragmentNode = vec4(
    smoke
      .mul(optical)
      .add(radiance.mul(light))
      .add(vec3(1, 0.27, 0.042).mul(bloom)),
    optical.mul(ember.mul(0.23).add(0.77)),
  )
  const mesh = new T.Mesh(geo, mat)
  mesh.name = '贯穿 · 反应堆火云'
  mesh.frustumCulled = mesh.visible = false
  mesh.renderOrder = 2
  scene.add(mesh)
  function flush(n) {
    mesh.visible = n > 0
    geo.instanceCount = n
    if (n) {
      stream.clearUpdateRanges()
      stream.addUpdateRange(0, n * 16)
      stream.needsUpdate = true
    }
  }
  return { data, flush }
}

export function createFireballs(scene) {
  const { data, flush } = batch(scene)
  const pool = Array.from({ length: capacity }, () => ({
    source: V(),
    delta: V(),
    drift: V(),
    view: V(),
    axis: V(),
    age: 0,
    life: 0,
  }))
  const visible = []
  const zero = V(),
    fore = V(),
    upper = V(),
    port = V(),
    path = V()
  const cut = V(),
    seat = V(),
    out = V(),
    dir = V(),
    origin = V(),
    eye = V()
  let cursor = 0,
    time = 0,
    lastEnd = 0
  function emit(event) {
    const { center, from, to, v, rotation, velocity = zero, h, jet, travel } = event
    let state = Math.floor((event.seed ?? cursor + 1) * 65537) | 0
    function random() {
      state = (Math.imul(state, 1664525) + 1013904223) | 0
      return (state >>> 0) / 4294967296
    }
    const length = h.L * (jet ? 1.34 : 1)
    const clock = jet ? 0.58 : 1
    fore.set(1, 0, 0).applyQuaternion(rotation)
    upper.set(0, 1, 0).applyQuaternion(rotation)
    port.set(0, 0, 1).applyQuaternion(rotation)
    path.copy(v).normalize()
    cut.copy(from).lerp(to, 0.5)
    function add(src, axis, delay, duration, scale, range, stretch, temperature, gain, lod) {
      const s = pool[cursor++ % capacity]
      s.source.copy(src)
      s.axis.copy(axis)
      s.delta.copy(axis).multiplyScalar(range * length)
      s.drift.copy(velocity)
      s.delay = delay
      s.start = time + delay
      s.life = duration * clock
      lastEnd = Math.max(lastEnd, s.start + s.life)
      s.radius = scale * length
      s.size = length
      s.stretch = stretch
      s.heat = temperature
      s.gain = gain
      s.lod = lod
      s.angle = random() * TWO_PI
      s.spin = (random() - 0.5) * 1.23
      s.x = random()
      s.y = random()
    }
    function spray(axis, w) {
      return dir
        .set(random() - 0.5, random() - 0.5, random() - 0.5)
        .multiplyScalar(w)
        .add(axis)
        .normalize()
    }
    // 舱内气体沿入、出射两个方向泄出，较亮的尾迹指示水滴的去向。
    for (let end = 0; end < 2; end++) {
      const src = end ? to : from
      const start = end ? (travel ?? 0.028 * clock) : 0
      out.copy(path).multiplyScalar(end ? 1 : -1)
      add(src, out, start, 0.41, 0.079, end ? 0.19 : 0.112, 1.9, 1.31, 0.95, 0)
      for (let i = 0; i < 4; i++) {
        add(
          src,
          spray(out, 1.5),
          start + 0.012 * random() * clock,
          0.29 + 0.33 * random(),
          0.021 + 0.028 * random(),
          (end ? 0.25 : 0.16) * (0.6 + random()),
          1.7 + 1.7 * random(),
          1.04,
          0.79,
          i % 3,
        )
      }
    }
    function burst(src, delay, size, channels, duration, secondary = false) {
      // 中心闪燃后沿自由空间抛射。每束的密实前锋和较慢的尾团各有自己的冷却时间。
      add(src, upper, delay, duration, 0.294 * size, 0.03 * size, 1.08, 1.08, 0.99, 0)
      const phase = random() * TWO_PI
      const side = secondary && origin.subVectors(src, center).dot(fore) < 0 ? -1 : 1
      for (let i = 0; i < channels; i++) {
        const angle = phase + 2.4 * i + random() * 0.53
        out
          .copy(upper)
          .multiplyScalar(Math.cos(angle))
          .addScaledVector(port, Math.sin(angle))
          .addScaledVector(fore, (random() - 0.5) * 1.56)
          .normalize()
        const r = random()
        // 舰艏弹舱和舰艉推进舱向舰体两端泄压。两股主喷流穿出甲板，
        // 其余方向由局部姿态与随机相位决定，不受世界重力方向影响。
        const plume = secondary && (i === 0 || i === 3)
        if (plume)
          out
            .copy(upper)
            .multiplyScalar(i ? 0.34 : 1)
            .addScaledVector(fore, side * (i ? 1 : 0.3))
            .addScaledVector(port, Math.sin(angle) * 0.45)
            .normalize()
        const reach = (plume ? 0.48 + 0.23 * r : 0.17 + 0.245 * r) * size
        const start = delay + 0.076 * random() * clock
        const life = duration * (0.59 + 0.54 * random())
        const radius = (0.103 + 0.068 * random()) * size
        add(src, out, start, life, radius, reach, 1.1 + 0.44 * r, 0.82 + 0.22 * random(), 0.88, i % 3)
        add(
          src,
          spray(out, 0.49),
          start + 0.036 * clock,
          life * 0.88,
          radius * 0.73,
          reach * 0.59,
          1.27,
          0.9,
          0.79,
          (i + 1) % 3,
        )
        if (i % 2 === 0)
          add(
            src,
            spray(out, 0.71),
            start,
            life * 0.54,
            radius * 0.39,
            reach * 1.49,
            2.1 + 2.6 * random(),
            0.83,
            0.62,
            (i + 2) % 3,
          )
      }
    }
    function vent(main, scale) {
      if (jet) return
      // 反应堆的压力沿水滴打穿的通道释放。在厚甲旗舰上，舱内主爆尚未突破
      // 外壳时，两个破口已经向舰外抛射高温气体。浅擦过的破口则减弱反喷。
      const depth = from.distanceTo(to) / length
      const w = (0.54 + 0.46 * smoothstep(depth, 0.05, 0.43)) * Math.sqrt(scale)
      for (let i = 0; i < 2; i++) {
        const src = i ? to : from
        const start = main + 0.005 + 0.051 * depth
        out.copy(path).multiplyScalar(i ? 1 : -1)
        add(src, out, start, 1.04, 0.161 * w, 0.19 * w, 1.26, 1.03, 0.91, 0)
        add(src, spray(out, 1.31), start + 0.017, 0.72, 0.083 * w, 0.35 * w, 1.89, 0.93, 0.8, 0)
        add(src, spray(out, 1.27), start + 0.052, 0.89, 0.11 * w, 0.29 * w, 1.56, 1.05, 0.77, 1)
        add(src, spray(out, 1.5), start + 0.026, 0.58, 0.054 * w, 0.45 * w, 2.27, 0.91, 0.7, 2)
      }
    }
    // 火花、裂体和火云共用一张殉爆时间表。坐标是碰撞时刻的世界坐标，
    // 从该时刻到当前帧的漂移在 draw 内一次性求出，避免重复计入舰速。
    if (event.bursts?.length) {
      for (let i = 0; i < event.bursts.length; i++) {
        const { source, delay, scale } = event.bursts[i]
        burst(
          source,
          delay,
          scale,
          jet || i ? 6 : 10,
          jet ? 1.32 : i ? 1.02 + 0.22 * random() : 1.48,
          i > 0,
        )
      }
      vent(event.bursts[0].delay, event.bursts[0].scale)
      return
    }
    burst(cut, jet ? 0.03 : 0.128, jet ? 1.31 : 1, jet ? 6 : 10, jet ? 1.34 : 1.68)
    if (jet) return
    // 沿舰体局部 X 轴分别向发动机和舰艏蔓延，保留母舰惯性。
    const side = random() > 0.5 ? 1 : -1
    for (let i = 0; i < 2; i++) {
      const sign = i ? -side : side
      seat
        .copy(center)
        .addScaledVector(fore, length * sign * (0.35 + random() * 0.08))
        .addScaledVector(upper, length * (random() - 0.5) * 0.075)
      burst(
        seat,
        (i ? 0.658 : 0.405) + 0.114 * random(),
        sign < 0 ? 0.68 : 0.53,
        6,
        1.16 + 0.26 * random(),
        true,
      )
    }
    vent(0.128, 1)
  }
  function step(dt) {
    if (dt > 0) time += dt
  }
  function draw(camera, quality = 1) {
    if (time >= lastEnd) return hide()
    camera.updateWorldMatrix(true, false)
    const view = camera.matrixWorldInverse
    const m = view.elements
    const proj = camera.projectionMatrix.elements
    eye.setFromMatrixPosition(camera.matrixWorld)
    let area = 0
    visible.length = 0
    for (const s of pool) {
      if (!s.life) continue
      s.age = time - s.start
      if (s.age < 0 || s.age >= s.life || s.lod > quality) continue
      const t = s.age / s.life
      const expansion = Math.sqrt(t)
      const travel = 0.32 * expansion + 0.68 * t
      origin.copy(s.source).addScaledVector(s.drift, s.age + s.delay)
      const pos = s.view.copy(origin).addScaledVector(s.delta, travel).applyMatrix4(view)
      const z = -pos.z
      const radius = s.radius * (0.082 + 0.77 * expansion + 0.38 * (1 - Math.exp(-t * 24)))
      if (z <= camera.near || z >= camera.far || radius < z * 0.001 || radius > z * 0.66) continue
      const extent = radius * s.stretch
      if (Math.abs(pos.x) > z / proj[0] + extent || Math.abs(pos.y) > z / proj[5] + extent) continue
      s.r = radius
      s.proximity = 1 - smoothstep(origin.distanceTo(eye) / s.size, 0.23, 0.5)
      s.gainNow = s.gain * (1 - smoothstep(radius / z, 0.235, 0.66)) * (1 - smoothstep(t, 0.32, 1))
      if (s.gainNow < 0.004) continue
      s.area = Math.min(1, (extent * radius * proj[0] * proj[5]) / (z * z))
      area += s.area * smoothstep(s.gainNow, 0, 0.22)
      visible.push(s)
    }
    // 用投影面积控制堆叠的近景火云。按固定种子逐渐减掉细枝和次层烟雾，
    // 保留远处小面积的爆点，不在帧之间重新抽样。
    const keep = areaLimit[quality] / Math.max(0.001, area)
    visible.sort((a, b) => a.view.z - b.view.z)
    let n = 0
    for (const s of visible) {
      const rank = (s.x + s.lod) / (quality + 1)
      const fade = Math.min(1, s.area * 72) * smoothstep(rank, keep, keep + 0.095)
      const gain = s.gainNow * (1 - fade)
      if (gain < 0.004) continue
      const t = s.age / s.life
      const { x, y, z } = s.axis
      const dx = m[0] * x + m[4] * y + m[8] * z
      const dy = m[1] * x + m[5] * y + m[9] * z
      const screen = Math.hypot(dx, dy)
      const wing = (s.stretch - 1) * screen
      const spin = s.angle + s.spin * t
      const angle = s.stretch < 1.26 ? spin : Math.atan2(dy, dx) + s.spin * t * 0.26
      const heat = s.heat - 1.68 * t - 0.26 * Math.sqrt(t)
      const i = n++ * 16
      s.view.toArray(data, i)
      data[i + 3] = s.r
      data[i + 4] = Math.cos(angle)
      data[i + 5] = Math.sin(angle)
      data[i + 6] = 1 + wing
      data[i + 7] = Math.min(0.48, wing * 0.26)
      data[i + 8] = s.x
      data[i + 9] = s.y
      data[i + 10] = Math.sqrt(t)
      data[i + 11] = heat
      data[i + 12] = gain
      data[i + 13] = 1 - smoothstep(t, 0.18, 0.8)
      data[i + 14] = 1.1 - 0.68 * t
      data[i + 15] = s.proximity
    }
    flush(n)
  }
  function hide() {
    flush(0)
  }
  function reset() {
    for (const s of pool) s.age = s.life = 0
    visible.length = cursor = time = lastEnd = 0
    hide()
  }
  return { emit, step, draw, hide, reset }
}
