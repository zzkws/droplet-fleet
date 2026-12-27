// 主喷管、姿控阵列和外部航灯。轨道公转不消耗姿控燃料，只有阵内机动参与计算。
import * as T from 'three/webgpu'
import { attribute, cameraViewMatrix, cameraProjectionMatrix, uv, vec2, vec3, vec4 } from 'three/tsl'
const V = (...a) => new T.Vector3(...a),
  { clamp, smoothstep } = T.MathUtils

// 用一个实例批次呈现三种光源。沿视平面展开喷流的横截面，迎着喷管观察时
// 尾焰在投影中自然缩成圆形，中心亮点仍旧锚在喷口。所有光源均接受舰体遮挡。
function plumeBatch(scene) {
  const capacity = 4096,
    data = new Float32Array(capacity * 12)
  const stream = new T.InstancedInterleavedBuffer(data, 12).setUsage(T.DynamicDrawUsage)
  const geo = new T.InstancedBufferGeometry().copy(new T.PlaneGeometry())
  function channel(key, offset) {
    geo.setAttribute(key, new T.InterleavedBufferAttribute(stream, 4, offset))
    return attribute(key, 'vec4')
  }
  const p = channel('jetBase', 0),
    d = channel('jetAxis', 4),
    col = channel('jetColor', 8)
  const mat = new T.MeshBasicNodeMaterial({
    transparent: true,
    blending: T.AdditiveBlending,
    depthWrite: false,
    toneMapped: false,
    side: T.DoubleSide,
  })
  mat.forceSinglePass = true
  const a = cameraViewMatrix.mul(vec4(p.xyz, 1)),
    b = cameraViewMatrix.mul(vec4(p.xyz.add(d.xyz), 1))
  const delta = a.xy.mul(b.z).sub(b.xy.mul(a.z))
  const tangent = delta.dot(delta).greaterThan(0.000001).select(delta.normalize(), vec2(1, 0))
  const normal = vec2(tangent.y.negate(), tangent.x)
  const center = uv().x.mix(a, b),
    xy = uv().mul(2).sub(1)
  const offset = tangent.mul(xy.x).add(normal.mul(xy.y)).mul(p.w)
  mat.vertexNode = cameraProjectionMatrix.mul(vec4(center.xy.add(offset), center.z, 1))
  const span = delta.length().div(a.z.add(b.z).mul(-0.5).max(0.05).mul(p.w)).toVarying()
  const x = uv().x.mul(span.add(2)).sub(1),
    y = xy.y
  const r2 = x.mul(x).add(y.mul(y))
  const pin = d.w
  // 喷口有高色温的短内焰、周期压缩的亮节和渐散的有色外焰。
  const tail = x.div(span.max(0.04)).clamp(0, 1)
  const gate = x
    .smoothstep(-0.1, 0.05)
    .mul(tail.smoothstep(0.03, 1).oneMinus())
    .mul(span.smoothstep(0.05, 0.42))
  const cell = tail.mul(24).cos().mul(0.5).add(0.5)
  const radial = y.mul(y).div(tail.mul(1.48).add(1))
  const sheath = radial.mul(-10).exp().mul(0.24).add(radial.mul(-30).exp().mul(0.63))
  const hot = radial.mul(cell.mul(-110).sub(94)).exp()
  const core = hot.mul(cell.mul(1.14).add(0.26)).mul(tail.smoothstep(0.06, 0.66).oneMinus())
  const halo = r2.mul(-6).exp().mul(0.155).add(r2.mul(-42).exp().mul(0.87))
  const star = x.mul(x).mul(-6).add(y.mul(y).mul(-460)).exp().mul(0.38).mul(pin)
  const colored = sheath.mul(gate).mul(cell.mul(0.24).add(0.8)).add(halo).add(star)
  const white = core.mul(gate).add(r2.mul(-142).exp().mul(pin.mul(-0.35).add(0.7)))
  mat.fragmentNode = vec4(col.rgb.mul(colored).add(vec3(white)).mul(col.w), 1)
  const mesh = new T.Mesh(geo, mat)
  mesh.name = '姿控与推进 · 舰阵信号灯'
  mesh.visible = mesh.frustumCulled = false
  mesh.renderOrder = 4
  scene.add(mesh)
  let count = 0
  function emit(pos, axis, len, radius, color, energy) {
    if (count === capacity || energy < 0.013) return
    const i = count++ * 12
    pos.toArray(data, i)
    data[i + 3] = radius
    data[i + 4] = axis.x * len
    data[i + 5] = axis.y * len
    data[i + 6] = axis.z * len
    data[i + 7] = len === 0 ? 1 : 0
    color.toArray(data, i + 8)
    data[i + 11] = energy
  }
  function flush() {
    geo.instanceCount = count
    mesh.visible = !!count
    if (count) {
      stream.clearUpdateRanges()
      stream.addUpdateRange(0, count * 12)
      stream.needsUpdate = true
    }
    count = 0
  }
  return { emit, flush, mesh }
}

// 近距离才能分辨的埋入式姿控喷嘴。低多边形金属座、绝热环与内凹喉口
// 共用顶点色和一个实例批次，阀门关闭时依然能看到实体。
function nozzleBatch(scene) {
  const vertices = [],
    colors = [],
    indices = [],
    col = new T.Color()
  const shape = [
    [1, -0.64],
    [1, 0.02, 0x354352],
    [0.84, 0.21, 0x8f9dab],
    [0.73, 0.21, 0x303644],
    [0.61, 0.38, 0x6d788b],
    [0.49, 0.38, 0xb3c3ce],
    [0.42, 0.06, 0x17212f],
    [0, 0.06, 0x050a0f],
  ]
  for (let i = 1; i < shape.length; i++) {
    const base = vertices.length / 3
    col.setHex(shape[i][2])
    for (let j = 0; j < 8; j++) {
      const theta = ((j + 0.5) * Math.PI) / 4
      for (const [r, z] of [shape[i - 1], shape[i]]) {
        vertices.push(r * Math.cos(theta), r * Math.sin(theta), z)
        colors.push(col.r, col.g, col.b)
      }
      const a = base + j * 2,
        b = base + ((j + 1) % 8) * 2
      indices.push(a, b, a + 1)
      if (shape[i][0]) indices.push(a + 1, b, b + 1)
    }
  }
  const geo = new T.BufferGeometry()
  geo.setAttribute('position', new T.Float32BufferAttribute(vertices, 3))
  geo.setAttribute('color', new T.Float32BufferAttribute(colors, 3))
  geo.setIndex(indices)
  geo.computeVertexNormals()
  const metal = new T.MeshStandardMaterial({ vertexColors: true, metalness: 0.28, roughness: 0.52 })
  const obj = new T.InstancedMesh(geo, metal, 1001)
  obj.instanceMatrix.setUsage(T.DynamicDrawUsage)
  obj.visible = obj.frustumCulled = false
  obj.name = '姿控喷嘴 · 隔热环'
  scene.add(obj)
  return obj
}

// 仅在第一次遇到每一舰型时求外表面。沿目标喷流的反方向投射射线，找到
// 真实外板，避免甲板高度、不同宽度的舷肩和斜置翼面使姿控喷口悬空。
function layout(h, accent) {
  const { home, L } = h,
    engines = [],
    strips = [],
    hull = []
  const mast = V()
  for (const o of h.parts) {
    const geo = o.b.geo
    if (!o.b.lit) {
      if (!geo.boundingBox) geo.computeBoundingBox()
      hull.push({ geo, m: o.m, inv: o.m.clone().invert() })
      const e = o.m.elements,
        high = e[13] - home.y + e[5] * geo.boundingBox.max.y
      if (high > mast.y) mast.set(e[12] - home.x, high, e[14] - home.z)
      continue
    }
    const pos = V().setFromMatrixPosition(o.m).sub(home)
    const size = V().setFromMatrixScale(o.m)
    // 同心白芯、平面晕光与装饰性舷窗都不另开喷管。
    if (geo.type === 'CircleGeometry' && o.col === accent && pos.x < -0.33 * L && o.m.elements[0] > 0) {
      pos.x -= L * (pos.x < -0.49 * L ? 0.018 : 0.005)
      engines.push({ pos, w: size.y })
    } else if (geo.type === 'BoxGeometry') {
      strips.push({ pos, size })
    }
  }
  const ray = new T.Ray(),
    a = V(),
    b = V(),
    c = V(),
    hit = V()
  function mount(anchor, out, lip = 0) {
    const world = anchor.clone().add(home)
    const from = world.clone().addScaledVector(out, L),
      inward = out.clone().negate()
    let best = -Infinity
    for (const { geo, m, inv } of hull) {
      ray.set(from, inward).applyMatrix4(inv)
      if (!ray.intersectsBox(geo.boundingBox)) continue
      const p = geo.attributes.position,
        idx = geo.index?.array
      for (let i = 0; i < (idx ? idx.length : p.count); i += 3) {
        a.fromBufferAttribute(p, idx ? idx[i] : i)
        b.fromBufferAttribute(p, idx ? idx[i + 1] : i + 1)
        c.fromBufferAttribute(p, idx ? idx[i + 2] : i + 2)
        if (ray.intersectTriangle(a, b, c, false, hit))
          best = Math.max(best, hit.applyMatrix4(m).sub(world).dot(out))
      }
    }
    return anchor.clone().addScaledVector(out, Math.max(best, lip) + L * 0.002)
  }
  const jets = []
  for (const end of [-1, 1])
    for (const side of [-1, 1]) {
      const x = end < 0 ? -0.319 : 0.296
      const port = V(0, 0, side)
      jets.push({ out: port, pos: mount(V(x, -0.016, 0).multiplyScalar(L), port), end, side, roll: 0 })
      for (const roll of [-1, 1]) {
        const out = V(0, side, 0)
        jets.push({ out, pos: mount(V(x, 0, roll * 0.055).multiplyScalar(L), out), end, side, roll })
      }
    }
  for (const j of jets) j.normal = new T.Quaternion().setFromUnitVectors(V(0, 0, 1), j.out)
  const markers = []
  const top = strips.reduce((best, s) => (!best || s.pos.y > best.pos.y ? s : best), null)
  // 没有顶灯的护航舰使用自己的桅顶，避免把较高的舰艏灯重复标成舰桥灯。
  const useMast = !top || top.pos.y < mast.y - 0.055 * L
  markers.push({
    pos: useMast ? mount(mast, V(0, 1, 0)) : mount(top.pos, V(0, 1, 0), top.size.y * 0.5),
    stage: 1,
  })
  for (const side of [-1, 1]) {
    const bow = strips.find(
      (s) =>
        Math.abs(s.pos.x / L - 0.41) < 0.001 && Math.abs(s.pos.y / L - 0.021) < 0.001 && side * s.pos.z > 0,
    )
    if (bow) markers.push({ pos: mount(bow.pos, V(0, 0, side), bow.size.z * 0.5), stage: 0 })
    const aft = engines.reduce(
      (best, e) =>
        !best || side * e.pos.z + 0.32 * e.pos.y > side * best.pos.z + 0.32 * best.pos.y ? e : best,
      null,
    )
    if (aft) markers.push({ pos: mount(V(aft.pos.x + 0.078 * L, 0, aft.pos.z), V(0, 1, 0)), stage: 2 })
  }
  return { engines, jets, markers }
}

const flash = (phase, duration) =>
  smoothstep(phase, 0, 0.032) * (1 - smoothstep(phase, duration * 0.28, duration))
const intervals = [1.46, 1.18, 1.68, 1.34, 1.08],
  lengths = [1, 1.09, 0.92, 1.02, 1.2]
const red = new T.Color(0xff2914),
  nav = new T.Color(0xb7ebff)
export function createThrusters(scene, ships, colors) {
  const { emit, flush, mesh } = plumeBatch(scene)
  const nozzles = nozzleBatch(scene),
    rotation = new T.Quaternion(),
    scale = V(),
    matrix = new T.Matrix4()
  const kits = new Map()
  const tint = colors.map((c) => new T.Color(c)),
    gas = tint.map((c) => c.clone().lerp(nav, 0.54))
  const states = ships.map((h) => {
    const id = h.n * 6 + h.k
    if (!kits.has(id)) kits.set(id, layout(h, colors[h.n]))
    return {
      h,
      ...kits.get(id),
      phase: (h.i * 0.618 + h.n * 0.431) % 1,
      rate: V(),
      previous: h.quat.clone(),
      spin: V(),
      torque: V(),
      accel: V(),
    }
  })
  const pos = V(),
    axis = V(),
    turn = V(),
    impulse = V(),
    nearest = V(),
    inv = new T.Quaternion()
  const frustum = new T.Frustum(),
    vp = new T.Matrix4(),
    sphere = new T.Sphere()
  let prior = -1
  function hide() {
    mesh.visible = nozzles.visible = false
    prior = -1
  }
  function reset() {
    hide()
    for (const s of states) {
      s.spin.setScalar(0)
      s.torque.setScalar(0)
      s.accel.setScalar(0)
      s.previous.copy(s.h.quat)
      s.rate.copy(s.h.rate)
    }
  }
  function draw(time, dt, camera, quality, fleets) {
    nozzles.count = 0
    frustum.setFromProjectionMatrix(
      vp.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse),
      camera.coordinateSystem,
    )
    const resume = prior < 0 || time < prior || time - prior > 0.3
    prior = time
    const mix = 1 - Math.exp(-dt * 14),
      decay = 1 - Math.exp(-dt * 4)
    for (const s of states) {
      const { h, phase } = s
      if (!h.alive) continue
      const { quat, L, n, rate } = h
      // 坐标系内的速度增量给出净推力；舰艏、舰艉成对反向喷射产生转矩。
      if (resume) {
        s.rate.copy(rate)
        s.previous.copy(quat)
        s.spin.setScalar(0)
        s.accel.setScalar(0)
        s.torque.setScalar(0)
      } else if (dt > 0) {
        impulse.subVectors(rate, s.rate).divideScalar(dt)
        s.accel.lerp(impulse, mix)
        // 以前一帧的舰体为基，直接提取刚体转动的轴和方向。
        // 步长很短，此时四元数的向量部分约等于半个转角向量。
        const q = rotation.copy(s.previous).invert().multiply(quat)
        turn.set(q.x, q.y, q.z).multiplyScalar((q.w < 0 ? -2 : 2) / dt)
        s.torque.lerp(impulse.subVectors(turn, s.spin), mix)
        s.spin.lerp(turn, decay)
        s.rate.copy(rate)
        s.previous.copy(quat)
      }
      const distance = camera.position.distanceTo(h.pos)
      const range = distance / L
      const cutoff = quality === 0 ? 12 : quality === 1 ? 21 : 28
      if (range > cutoff || !frustum.intersectsSphere(sphere.set(h.pos, L * 0.93))) continue
      const fade = 1 - smoothstep(range, cutoff * 0.67, cutoff)
      inv.copy(quat).invert()
      impulse.copy(s.accel).applyQuaternion(inv)
      const along = turn.copy(rate).applyQuaternion(inv).x
      const power = clamp(
        0.16 +
          0.026 * Math.sin(time * 2.6 + phase * 35) +
          (h.combat ? 0.1 : 0) +
          (h.evading ? 0.22 : 0) +
          along * 0.008 +
          impulse.x * 0.006 +
          Math.min(0.23, s.accel.length() * 0.0026 + s.torque.length() * 0.24),
        0.07,
        1.14,
      )
      axis.set(-1, 0, 0).applyQuaternion(quat)
      // 水滴贴近或穿过喷流时，按相机到整段尾焰的最短距离衰减，防止横穿视锥的亮片。
      let j = 0
      const dense = s.engines.length >= 10
      const drive = (dense ? 0.82 : 1) * fade
      for (const motor of s.engines) {
        pos.copy(motor.pos).applyQuaternion(quat).add(h.pos)
        const r = motor.w,
          flow = power * (1 + 0.05 * Math.sin(time * 19 + phase * 13 + j++ * 1.74))
        const len = Math.min(L * 0.31, r * (0.9 + flow * 4.23) * lengths[n])
        let near = 1
        if (range < 1.5) {
          nearest.subVectors(camera.position, pos)
          nearest.addScaledVector(axis, -clamp(nearest.dot(axis), 0, len))
          near = smoothstep(nearest.length(), r * 0.96, r * 2.55)
        }
        emit(pos, axis, len, r * (0.88 + flow * 0.06), tint[n], (0.29 + 0.54 * flow) * drive * near)
      }
      if (range > (quality ? 12 : 6)) continue
      const visible = fade * (1 - smoothstep(range, quality ? 8 : 4, quality ? 12 : 6))
      const limit = quality === 2 ? 5.4 : 3.8
      const hardware = quality ? 1 - smoothstep(range, limit * 0.7, limit) : 0
      const radius = L * 0.0105 * hardware
      scale.setScalar(radius)
      for (const m of s.jets) {
        const { end, side, roll } = m
        if (hardware > 0.02 && nozzles.count < nozzles.instanceMatrix.count) {
          pos.copy(m.pos).applyQuaternion(quat).add(h.pos)
          rotation.multiplyQuaternions(quat, m.normal)
          nozzles.setMatrixAt(nozzles.count++, matrix.compose(pos, rotation, scale))
        }
        // 正偏航把舰艏转向 -Z，正滚转将右舷压向 -Y，喷气方向与之相反。
        const load =
          side *
          (roll
            ? -0.009 * impulse.y - end * s.torque.z * 1.34 + roll * s.torque.x * 0.95
            : -0.015 * impulse.z + end * s.torque.y * 1.6)
        if (load < 0.04) continue
        const t = (time * (h.evading ? 4 : 2.8) + phase + end * 0.054 + roll * 0.037) % 1
        const strength = flash(t, 0.59 + Math.min(load, 0.32)) * Math.sqrt(Math.min(load * 1.46, 1))
        if (strength < 0.06) continue
        pos.copy(m.pos).applyQuaternion(quat).add(h.pos)
        axis.copy(m.out).applyQuaternion(quat)
        pos.addScaledVector(axis, radius * 0.41)
        const glow = L * (0.012 + strength * 0.008)
        const near = range < 1 ? smoothstep(camera.position.distanceTo(pos), glow * 1.2, glow * 4.2) : 1
        emit(pos, axis, L * (0.015 + strength * 0.063), glow, gas[n], strength * visible * near * 1.25)
      }
      const f = fleets[n]
      const alarm = f.active ? time - f.contactAt - h.response * 0.63 - h.row * 0.037 : -1
      const shot = h.gun?.fireAt - time
      for (const m of s.markers) {
        const telegraph = alarm - 0.107 * m.stage
        const phaseAt = (time + phase * 2.1 - m.stage * 0.11) % 2.1
        let energy = flash(phaseAt, 0.23) * 0.8,
          color = m.stage === 1 ? nav : tint[n]
        if (telegraph >= 0) {
          const t = telegraph % intervals[n]
          const first = flash(t, n === 2 ? 0.36 : 0.235),
            second = flash(t - (n === 2 ? 0.33 : 0.21), 0.17)
          energy = (first + (n ? second * 0.87 : 0)) * (telegraph < 0.72 ? 1.8 : 0.84)
          if (h.evading) energy += flash((telegraph * 2.6) % 1, 0.42)
          if (m.stage === 1 && shot >= 0 && shot < 0.22) energy += 1 - shot / 0.22
          color = red
        }
        if (energy < 0.01) continue
        pos.copy(m.pos).applyQuaternion(quat).add(h.pos)
        const pinSize = Math.min(L * 0.046 + distance * 0.005, L * 0.085)
        emit(
          pos,
          axis,
          0,
          pinSize,
          color,
          energy * visible * smoothstep(camera.position.distanceTo(pos), pinSize, pinSize * 3),
        )
      }
    }
    flush()
    nozzles.visible = !!nozzles.count
    if (nozzles.count) {
      nozzles.instanceMatrix.clearUpdateRanges()
      nozzles.instanceMatrix.addUpdateRange(0, nozzles.count * 16)
      nozzles.instanceMatrix.needsUpdate = true
    }
  }
  return { draw, hide, reset }
}
