// 破片沿舰体的惯性系飞行。用命中后的绝对时间求位置，物理子步只推进时钟。
import * as T from 'three/webgpu'
import {
  attribute,
  cameraProjectionMatrix,
  normalWorld,
  positionGeometry,
  positionWorld,
  cameraPosition,
  uv,
  vec2,
  vec3,
  vec4,
} from 'three/tsl'

const V = () => new T.Vector3()
const { smoothstep } = T.MathUtils
const TAU = Math.PI * 2
const CAP = 16,
  RAYS = 800,
  BITS = 256
// 两类实例都先存初始位置、速度、释放时刻和寿命。
// 光丝的后四项是半径、曝光时间、温度和亮度。金属片接着存旋转轴、角速度、初始姿态、尺寸与色调。
const RAY_STRIDE = 12,
  BIT_STRIDE = 20
const MAX_RAYS = 2820,
  MAX_BITS = 1472

// 两端在视空间展开。近处压窄，远处保留可读的发光丝，避免一帧跳过数个像素。
function streamers(scene) {
  const data = new Float32Array(MAX_RAYS * 12)
  const stream = new T.InstancedInterleavedBuffer(data, 12)
  const geo = new T.InstancedBufferGeometry().copy(new T.PlaneGeometry())
  function field(name, offset) {
    geo.setAttribute(name, new T.InterleavedBufferAttribute(stream, 4, offset))
    return attribute(name, 'vec4')
  }
  const a = field('spallTail', 0)
  const b = field('spallHead', 4)
  const k = field('spallHeat', 8)
  const mat = new T.MeshBasicNodeMaterial({
    transparent: true,
    depthWrite: false,
    depthTest: true,
    toneMapped: false,
    blending: T.AdditiveBlending,
  })
  const u = uv().x,
    v = uv().y.mul(2).sub(1)
  const delta = a.xy.mul(b.z).sub(b.xy.mul(a.z))
  const along = delta.dot(delta).greaterThan(1e-12).select(delta.normalize(), vec2(1, 0))
  const across = vec2(along.y.negate(), along.x)
  const center = u.mix(a.xyz, b.xyz)
  const z = center.z.negate().max(0.01)
  const r = b.w.add(z.mul(k.z)).min(z.mul(0.032))
  const offset = across
    .mul(v)
    .add(along.mul(u.mul(2).sub(1)).mul(0.64))
    .mul(r)
  mat.vertexNode = cameraProjectionMatrix.mul(vec4(center.xy.add(offset), center.z, 1))
  // 喷出的液态金属前缘最热，拉丝部分逐渐暗红，贯穿线则为偏冷的银白。
  const front = u.smoothstep(0.48, 0.85)
  const fire = vec3(1.32, 0.052, 0.003)
    .add(vec3(0.18, 0.53, 0.064).mul(k.x.smoothstep(0.18, 0.78)))
    .add(vec3(0.09, 0.47, 0.9).mul(k.x.smoothstep(0.54, 1.13)).mul(front.mul(0.63).add(0.37)))
  const white = k.w.mix(fire, vec3(0.71, 0.96, 1.12))
  const haze = k.w.mix(vec3(1, 0.19, 0.009), vec3(0.12, 0.55, 1))
  // 三角形的插值不负责拉尖，在片元内收束，朝向镜头的光丝也保持圆钝前缘。
  const envelope = u.smoothstep(0, 0.56).mul(u.smoothstep(0.81, 1).oneMinus())
  const d = v.mul(v).mul(u.oneMinus().mul(2.8).add(0.78))
  const pulse = u.mul(a.w.mul(19).add(15)).add(a.w.mul(76)).sin().mul(0.29).add(0.93)
  const breakup = front.max(k.w).mix(pulse, 1)
  const core = d.mul(-52).exp().mul(front.mul(1.13).add(0.73)).mul(breakup)
  const fringe = d.mul(-6.1).exp().mul(0.17)
  mat.fragmentNode = vec4(white.mul(core).add(haze.mul(fringe)).mul(k.y).mul(envelope), 1)
  const mesh = new T.Mesh(geo, mat)
  mesh.name = '贯穿 · 熔流与拉丝火星'
  mesh.renderOrder = 3
  mesh.visible = mesh.frustumCulled = false
  scene.add(mesh)
  function flush(n) {
    mesh.visible = n > 0
    geo.instanceCount = n
    if (!n) return
    stream.clearUpdateRanges()
    stream.addUpdateRange(0, n * 12)
    stream.needsUpdate = true
  }
  return { data, flush }
}

// 独立有厚度的撕裂金属片。外板隆起、亮色断面和背板采用不同法线。
function chips(scene) {
  const edge = [
    [-0.58, -0.21],
    [-0.28, -0.51],
    [0.31, -0.39],
    [0.53, 0.05],
    [0.19, 0.21],
    [0.24, 0.48],
    [-0.4, 0.34],
  ]
  const vertices = []
  const rim = edge.map(([x, y], i) => [x, y, ((i % 3) - 1) * 0.14 + 0.34])
  const base = edge.map(([x, y], i) => [x * 0.79 + 0.049, y * 0.9, ((i % 3) - 1) * 0.18 - 0.42])
  for (let i = 0; i < rim.length; i++) {
    const j = (i + 1) % rim.length
    vertices.push(
      0,
      0,
      0.63,
      ...rim[i],
      ...rim[j],
      0,
      0,
      -0.42,
      ...base[j],
      ...base[i],
      ...rim[i],
      ...base[i],
      ...base[j],
      ...base[j],
      ...rim[j],
      ...rim[i],
    )
  }
  const geo = new T.BufferGeometry()
  geo.setAttribute('position', new T.Float32BufferAttribute(vertices, 3))
  geo.computeVertexNormals()
  const heat = new T.InstancedBufferAttribute(new Float32Array(MAX_BITS * 2), 2)
  geo.setAttribute('chipState', heat)
  const state = attribute('chipState', 'vec2')
  const mat = new T.MeshBasicNodeMaterial()
  const eye = cameraPosition.sub(positionWorld).normalize()
  const n = normalWorld
  const sun = vec3(0.485, 0.808, 0.303)
  const key = n.dot(sun).max(0)
  const glint = n.dot(eye.add(sun).normalize()).max(0).pow(45)
  const metal = vec3(0.043, 0.069, 0.119)
    .mul(n.y.mul(0.55).add(0.85))
    .add(vec3(0.47, 0.49, 0.54).mul(key))
    .mul(state.y)
    .add(vec3(1, 0.85, 0.67).mul(glint).mul(2.3))
  const fracture = positionGeometry.x.mul(1.3).add(positionGeometry.y.mul(0.58)).smoothstep(0.09, 0.53)
  const t = fracture.mul(1.4).add(0.17).mul(state.x)
  const hot = vec3(1.2, 0.048, 0.003)
    .mul(t)
    .add(vec3(0, 0.4, 0.079).mul(t.mul(t)))
  mat.colorNode = metal.add(hot)
  const mesh = new T.InstancedMesh(geo, mat, MAX_BITS)
  mesh.name = '贯穿 · 翻滚金属破片'
  mesh.visible = mesh.frustumCulled = false
  mesh.instanceMatrix.setUsage(T.DynamicDrawUsage)
  scene.add(mesh)
  function flush(n) {
    mesh.visible = n > 0
    mesh.count = n
    if (!n) return
    for (const attr of [heat, mesh.instanceMatrix]) {
      attr.clearUpdateRanges()
      attr.addUpdateRange(0, n * attr.itemSize)
      attr.needsUpdate = true
    }
  }
  return { mesh, state: heat.array, flush }
}

export function createSpall(scene) {
  const line = streamers(scene),
    chip = chips(scene)
  const pool = Array.from({ length: CAP }, () => ({
    t: 0,
    life: 0,
    center: V(),
    from: V(),
    to: V(),
    axis: V(),
    velocity: V(),
    rays: new Float32Array(RAY_STRIDE * RAYS),
    detail: new Uint8Array(RAYS),
    bits: new Float32Array(BIT_STRIDE * BITS),
  }))
  let cursor = 0
  const a = V(),
    b = V(),
    axis = V(),
    radial = V(),
    up = V(),
    right = V()
  const origin = V(),
    dir = V(),
    spin = V(),
    zero = V()
  const q = new T.Quaternion(),
    turn = new T.Quaternion()
  const plate = new T.Matrix4(),
    scale = V()
  function emit(event) {
    const { center, from, to, v, velocity = zero, h, jet, bursts } = event
    const e = pool[cursor++ % CAP]
    let seed = Math.floor((event.seed ?? cursor) * 65537) | 0
    function rand() {
      seed = (Math.imul(1664525, seed) + 1013904223) | 0
      return (seed >>> 0) / 4294967296
    }
    const L = h.L
    const speed = jet ? 44 : 50 + L * 0.69
    const width = jet ? 0.29 : 0.54 + L * 0.00375
    const clock = jet ? 0.55 : 1
    e.t = e.life = e.nRays = e.nBits = e.hotUntil = e.bitSpeed = 0
    e.velocity.copy(velocity)
    e.center.copy(center)
    e.from.copy(from).sub(center)
    e.to.copy(to).sub(center)
    e.axis.copy(v).normalize()
    e.travel = Math.max(0.001, event.travel ?? 0.026)
    e.L = L
    e.clock = clock
    const dot = velocity.dot(e.axis)
    const speedAtHit = event.speed ?? from.distanceTo(to) / e.travel
    e.axisSpeed = Math.max(
      0,
      Math.sqrt(Math.max(0, dot * dot + speedAtHit * speedAtHit - velocity.lengthSq())) - dot,
    )
    e.phase = rand() * TAU
    e.radius = L * 0.56
    e.fastest = 0

    // 轴心射流、呈束的外围拉丝和同方向的装甲屑使用不同速度分布。
    function cone(point, start, exit, size, count, spread, shards, secondary) {
      const sign = exit ? 1 : -1
      const offset = rand() * TAU
      right.set(0, 1, 0)
      if (Math.abs(e.axis.y) > 0.96) right.set(1, 0, 0)
      right.cross(e.axis).normalize()
      up.crossVectors(e.axis, right)
      for (let i = 0; i < count; i++) {
        const theta = offset + i * 2.399963 + rand() * 0.44
        const lance = !secondary && exit && i < 4
        const cos = secondary
          ? rand() * 2 - 1
          : sign * (lance ? 0.965 + rand() * 0.034 : exit ? 0.36 + rand() * 0.58 : 0.19 + rand() * 0.61)
        radial.copy(right).multiplyScalar(Math.cos(theta)).addScaledVector(up, Math.sin(theta))
        axis
          .copy(e.axis)
          .multiplyScalar(cos)
          .addScaledVector(radial, Math.sqrt(1 - cos * cos))
        const reach =
          speed *
          size *
          (lance
            ? 3.14 + rand() * 1.04
            : secondary
              ? 1.15 + rand() * 1.27
              : exit
                ? 1.68 + rand() * 1.56
                : 0.79 + rand() * 0.88)
        const delay = start + (i ? rand() * clock * (secondary ? 0.053 : exit ? 0.028 : 0.015) : 0)
        const loss = secondary ? 0.79 : exit ? 1 : 0.82
        const group = width * size * (0.61 + rand() * 0.74)
        origin
          .copy(point)
          .sub(center)
          .addScaledVector(radial, group * (0.5 + rand() * 1.25))
        for (let j = 0; j < spread && e.nRays < RAYS; j++) {
          const lead = j < 2
          const drift = lead ? 0.056 : rand() * 0.54 + 0.07
          dir
            .set(rand() - 0.5, rand() - 0.5, rand() - 0.5)
            .multiplyScalar(drift)
            .add(axis)
            .normalize()
          const vel = reach * (lead ? 1 - j * 0.23 : 0.31 + rand() * 0.94)
          const duration = clock * (lead ? 0.24 + rand() * 0.36 : 0.19 + rand() * 0.76)
          // 逐束留住最亮的前锋。按全局编号抽样会在低画质下恰好丢掉整排出射光丝。
          const detail = (j * 5 + i * 7) % 13
          e.detail[e.nRays] = lead ? j : detail < 4 ? 0 : detail < 7 ? 1 : 2
          const index = e.nRays++ * RAY_STRIDE,
            data = e.rays
          origin.toArray(data, index)
          dir.multiplyScalar(vel).toArray(data, index + 3)
          data[index + 6] = delay + (lead ? 0 : rand() * rand() * 0.078 * clock)
          data[index + 7] = duration
          data[index + 8] = group * (lead ? 1.13 - j * 0.44 : 0.14 + rand() * 0.53)
          data[index + 9] = clock * (lead ? 0.047 + rand() * 0.065 : 0.003 + rand() ** 1.8 * 0.037)
          data[index + 10] = lead ? 1.17 : 0.41 + rand() * 0.81
          data[index + 11] = (lead ? 1.75 : 0.41 + rand() * 1.15) * loss
          e.fastest = Math.max(vel, e.fastest)
          e.hotUntil = Math.max(e.hotUntil, data[index + 6] + data[index + 7])
        }
        for (let j = 0; j < shards && e.nBits < BITS; j++) {
          dir
            .set(rand() - 0.5, rand() - 0.5, rand() - 0.5)
            .multiplyScalar(1.14)
            .add(axis)
            .normalize()
          const mass = rand() ** 2
          const length = group * (0.43 + mass * 2.7)
          const speed = (reach * (0.19 + rand() * 0.43)) / (1 + 0.89 * mass)
          e.bitSpeed = Math.max(e.bitSpeed, speed)
          const index = e.nBits++ * BIT_STRIDE,
            data = e.bits
          origin.toArray(data, index)
          dir.multiplyScalar(speed).toArray(data, index + 3)
          data[index + 6] = delay + rand() * 0.052 * clock
          data[index + 7] = (1.76 + rand() * 2.1 + mass * 1.54) * clock
          spin
            .set(rand() - 0.5, rand() - 0.5, rand() - 0.5)
            .normalize()
            .toArray(data, index + 8)
          data[index + 11] = (2.9 + rand() * 14) / (1 + 0.86 * mass)
          q.setFromAxisAngle(dir.normalize(), rand() * TAU).toArray(data, index + 12)
          data[index + 16] = length
          data[index + 17] = length * (0.18 + rand() * 0.57)
          data[index + 18] = length * (0.066 + rand() * 0.16)
          data[index + 19] = rand()
          e.life = Math.max(e.life, data[index + 6] + data[index + 7])
        }
      }
    }
    cone(from, 0, false, 1, jet ? 4 : 7, jet ? 6 : 11, jet ? 1 : 2, false)
    cone(to, e.travel, true, 1, jet ? 8 : 19, jet ? 8 : 15, jet ? 2 : 4, false)
    if (bursts?.length) {
      for (let i = 0; i < bursts.length; i++) {
        const { source, delay, scale = 1 } = bursts[i]
        cone(source, delay, true, scale, jet ? 7 : i ? 9 : 19, jet ? 6 : i ? 9 : 13, jet ? 2 : i ? 3 : 5, true)
      }
    } else {
      a.copy(from).lerp(to, 0.5)
      cone(
        a,
        Math.max(e.travel + 0.055 * clock, 0.128 * clock),
        true,
        1,
        jet ? 7 : 19,
        jet ? 6 : 13,
        jet ? 2 : 5,
        true,
      )
    }
    e.life = Math.max(e.life, e.hotUntil)
  }
  function step(dt) {
    if (!(dt > 0)) return
    for (const e of pool) if (e.t < e.life) e.t += dt
  }
  let rx = 0,
    ry = 0,
    nRays = 0,
    nBits = 0
  function ray(tail, head, width, temp, glow, cold = 0) {
    if (nRays >= MAX_RAYS || glow < 0.008) return
    const z = -head.z
    if (
      z < 0.48 ||
      tail.z > -0.28 ||
      (Math.abs(head.x) > z * rx + width && Math.abs(tail.x) > -tail.z * rx + width && head.x * tail.x > 0) ||
      (Math.abs(head.y) > z * ry + width && Math.abs(tail.y) > -tail.z * ry + width && head.y * tail.y > 0)
    )
      return
    const d = line.data,
      offset = nRays++ * 12
    tail.toArray(d, offset)
    d[offset + 3] = width
    head.toArray(d, offset + 4)
    d[offset + 7] = width
    d[offset + 8] = temp
    d[offset + 9] = glow * smoothstep(z, width * 1.65, width * 8 + 0.54)
    d[offset + 10] = cold ? 0.0056 : 0.0037
    d[offset + 11] = cold
  }
  // 近场追尾镜头可以看到少量随水滴冲出的细屑。按相对曝光位移拉丝，
  // 重算近场与远场的夹角，离开航迹或急转时不会粘在镜头上。
  function wake(e, view, quality) {
    const age = e.t - e.travel,
      u = age / (0.114 * e.clock)
    if (u < 0 || u > 1 || e.axisSpeed < 350) return
    const m = view.elements,
      v = e.axis
    const align = -(m[2] * v.x + m[6] * v.y + m[10] * v.z)
    if (align < 0.935) return
    const pos = axis
      .copy(e.from)
      .add(origin)
      .addScaledVector(v, e.axisSpeed * e.t)
    a.copy(pos).applyMatrix4(view)
    const gain =
      (1 - smoothstep(a.lengthSq(), 113, 625)) * smoothstep(align, 0.935, 0.992) * (1 - smoothstep(u, 0.42, 1))
    if (gain < 0.01) return
    right.set(0, 1, 0)
    if (Math.abs(v.y) > 0.96) right.set(1, 0, 0)
    right.cross(v).normalize()
    up.crossVectors(v, right)
    for (let j = 0; j < 26 + quality * 11; j++) {
      const theta = e.phase + j * 2.399963
      const side = 48 + ((j * 83) % 141)
      const axial = ((j * 43) % 111) - 73
      radial.copy(right).multiplyScalar(Math.cos(theta)).addScaledVector(up, Math.sin(theta))
      dir.copy(radial).multiplyScalar(side).addScaledVector(v, axial)
      b.copy(pos)
        .addScaledVector(radial, 1.46 + 0.128 * (j % 9))
        .addScaledVector(dir, age)
      a.copy(b)
        .addScaledVector(dir, -Math.min(age + 0.002, 0.006 + 0.0017 * (j % 6)))
        .applyMatrix4(view)
      b.applyMatrix4(view)
      const edge = smoothstep((b.x * b.x + b.y * b.y) / (b.z * b.z + 0.01), 0.032, 0.18)
      ray(a, b, 0.032 + 0.015 * (j % 5), 0.78 + 0.078 * (j % 6), gain * edge * (0.42 + 0.19 * (j % 4)))
    }
  }
  function draw(camera, quality = 1) {
    camera.updateWorldMatrix(true, false)
    const view = camera.matrixWorldInverse
    rx = 1 / camera.projectionMatrix.elements[0]
    ry = 1 / camera.projectionMatrix.elements[5]
    nRays = nBits = 0
    for (let k = 1; k <= Math.min(cursor, CAP); k++) {
      const e = pool[(cursor - k) % CAP],
        t = e.t
      if (t >= e.life) continue
      origin.copy(e.center).addScaledVector(e.velocity, t)
      wake(e, view, quality)
      a.copy(origin).applyMatrix4(view)
      const hot = t < e.hotUntil
      const extent = e.radius + (hot ? e.fastest : e.bitSpeed) * t
      const z = -a.z
      if (
        z + extent < 0 ||
        z > e.L * 14 + extent ||
        Math.abs(a.x) > (z + extent) * rx + extent ||
        Math.abs(a.y) > (z + extent) * ry + extent
      )
        continue
      const after = Math.max(0, t - e.travel) / e.clock
      if (after < 0.23) {
        const fade = 1 - smoothstep(after, 0.012, 0.23)
        const r = e.L * 0.009 + 0.36
        a.copy(e.from)
          .add(origin)
          .addScaledVector(e.axis, -e.L * 0.076)
          .applyMatrix4(view)
        b.copy(e.from)
          .lerp(e.to, Math.min(1, t / e.travel))
          .add(origin)
          .addScaledVector(e.axis, Math.min(e.axisSpeed * after * .63, e.L * .11 * (1 - Math.exp(-after * 21))))
          .applyMatrix4(view)
        ray(a, b, r, 1, 2.43 * fade, 1)
        ray(a, b, r * 3.3, 1, 0.246 * fade, 1)
      }
      const dr = e.rays
      for (let j = 0; hot && j < e.nRays && nRays < MAX_RAYS; j++) {
        if (quality < e.detail[j]) continue
        const i = j * RAY_STRIDE
        const age = t - dr[i + 6]
        if (age < 0 || age >= dr[i + 7]) continue
        const u = age / dr[i + 7]
        const streak = dr[i + 9] * (1 - 0.76 * smoothstep(u, 0.15, 0.85))
        const fade = 1 - smoothstep(u, 0.19, 1)
        dir.fromArray(dr, i + 3)
        b.fromArray(dr, i).add(origin).addScaledVector(dir, age)
        a.copy(b).addScaledVector(dir, -Math.min(age, streak)).applyMatrix4(view)
        b.applyMatrix4(view)
        ray(a, b, dr[i + 8] * (1 - 0.56 * u), dr[i + 10] * (1 - u), dr[i + 11] * fade)
      }
      const db = e.bits
      for (let j = 0; j < e.nBits && nBits < MAX_BITS; j++) {
        if (quality < 2 && j % 5 > 1 + quality) continue
        const i = j * BIT_STRIDE,
          age = t - db[i + 6]
        if (age < 0 || age >= db[i + 7]) continue
        dir.fromArray(db, i + 3)
        b.fromArray(db, i).add(origin).addScaledVector(dir, age)
        a.copy(b).applyMatrix4(view)
        const z = -a.z,
          len = db[i + 16]
        if (z < 1 || z > len * 1400 || Math.abs(a.x) > z * rx + len || Math.abs(a.y) > z * ry + len) continue
        const size = Math.min(1, (z * 0.077) / len) * (1 - smoothstep(age / db[i + 7], 0.8, 1))
        spin.fromArray(db, i + 8)
        turn.setFromAxisAngle(spin, age * db[i + 11])
        q.fromArray(db, i + 12).premultiply(turn)
        scale.fromArray(db, i + 16).multiplyScalar(size)
        chip.mesh.setMatrixAt(nBits, plate.compose(b, q, scale))
        const tint = db[i + 19]
        chip.state[nBits * 2] = (0.27 + 1.53 * tint) * Math.exp((-age * (2.07 + 4 * (1 - tint))) / e.clock)
        chip.state[nBits * 2 + 1] = 0.24 + 0.98 * (1 - tint)
        nBits++
      }
    }
    line.flush(nRays)
    chip.flush(nBits)
  }
  function hide() {
    line.flush(0)
    chip.flush(0)
  }
  function reset() {
    cursor = 0
    hide()
  }
  return { emit, step, draw, hide, reset }
}
