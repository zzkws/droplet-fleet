import { perforation } from './perforation.js'
// 水滴切过长装甲、龙骨或舷侧结构时，逐三角形裁剪跨过破断面的网格。
// 未切中的部分保留原来的实例。相隔数秒后把已经冷却的切片并成一批静态残骸。
import * as T from 'three/webgpu'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
const V = (...a) => new T.Vector3(...a),
  M = () => new T.Matrix4(),
  Q = () => new T.Quaternion()
const { clamp, smoothstep } = T.MathUtils
const char = new T.Color(0x303744),
  scaleSteel = new T.Color(0x657282),
  broken = new T.Color(0xb8b4a5)
const liquid = new T.Color(0xffc47a),
  ember = new T.Color(0xff6a13),
  oxide = new T.Color(0xc8380b)
// 破面上的焦黑微粒和熔滴：周期噪声仅生成一次，内壁与封口共用。
function slagMap() {
  const size = 256
  let seed = 90413
  const random = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) | 0) >>> 0) / 4294967296
  const field = Array.from({ length: 8 }, (_, i) =>
    Float32Array.from({ length: 4 << (2 * i) }, () => random()),
  )
  function sample(px, py, k) {
    const g = field[k],
      n = 2 << k
    const u = px * n,
      v = py * n
    const i = Math.floor(u),
      j = Math.floor(v)
    const a = u - i,
      b = v - j
    const value = (x, y) => g[((i + x) & (n - 1)) + n * ((j + y) & (n - 1))]
    return (
      ((1 - a) * value(0, 0) + a * value(1, 0)) * (1 - b) + ((1 - a) * value(0, 1) + a * value(1, 1)) * b
    )
  }
  const data = new Uint8Array(size * size * 4)
  for (let i = 0; i < size * size; i++) {
    const x = (i % size) / size,
      y = (i >> 8) / size
    let n = 0,
      m = 0
    for (let k = 0; k < 8; k++) {
      const w = 1 - 0.06 * k
      n += w * sample(x, y, k)
      m += w
    }
    const t = clamp((n / m - 0.28) * 2.8, 0, 1)
    const l = 0.12 + 0.88 * t
    data[4 * i] = 255 * l
    data[4 * i + 1] = 248 * l * l
    data[4 * i + 2] = 255 * l * l
    data[4 * i + 3] = 255
  }
  const tex = new T.DataTexture(data, size, size)
  tex.wrapS = tex.wrapT = T.RepeatWrapping
  tex.magFilter = T.LinearFilter
  tex.minFilter = T.LinearMipmapLinearFilter
  tex.generateMipmaps = true
  tex.needsUpdate = true
  return tex
}
// UV 可能横跨多个重复周期，平移缩放到 [0,1] 再保存为归一化定点数。
const packed = (x) => 0.5 + x / 16
function stream(bore, burn = false) {
  const p = [],
    uv = [],
    c = []
  let removable = 0
  function triangle(a, b, d, col, base = 0.52) {
    if (
      a.distanceToSquared(b) < 1e-10 ||
      b.distanceToSquared(d) < 1e-10 ||
      d.distanceToSquared(a) < 1e-10
    )
      return
    for (let pt of [a, b, d]) {
      p.push(pt.x, pt.y, pt.z)
      if (burn) uv.push(pt.x * 0.095 + pt.z * 0.067, pt.y * 0.104 + pt.x * 0.029 - pt.z * 0.043)
      else uv.push(packed(pt.u ?? 0.014), packed(pt.v ?? 0.14))
      const power = base * (pt.tint ?? 1)
      c.push(col.r * power, col.g * power, col.b * power)
    }
  }
  function geometry() {
    if (!p.length) return
    const g = new T.BufferGeometry()
    g.setAttribute('position', new T.Float32BufferAttribute(p, 3))
    g.setAttribute('color', new T.Float32BufferAttribute(c, 3))
    g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2))
    g.userData.removable = removable
    g.computeVertexNormals()
    g.computeBoundingSphere()
    return g
  }
  return {
    mark: () => {
      removable = p.length / 3
    },
    raw: triangle,
    triangle: (a, b, c, col, power) => bore.clip(a, b, c, col, power, triangle),
    geometry,
  }
}
function fractureGeometry(g, local, normal, cut, L, color, halves, random, close, id) {
  const vertices = [],
    sections = []
  const pos = g.attributes.position,
    uv = g.attributes.uv,
    index = g.index
  // 同 plating.js 里 panelSize 的投影轴和每米比例。解体后不再实例化，
  // 板缝坐标在原顶点处算好，沿撕裂线插值，避免舰壳突然改变纹理密度。
  const panels = g.attributes.panelSize,
    face = g.attributes.normal
  const size = panels ? new T.Vector4().fromBufferAttribute(panels, id) : null
  function surface(p, i) {
    p.u = uv ? uv.getX(i) : 0
    p.v = uv ? uv.getY(i) : 0
    if (!size) return
    const { x, y, z, w } = size
    const nx = Math.abs(face.getX(i)),
      ny = Math.abs(face.getY(i)),
      nz = Math.abs(face.getZ(i))
    let a, b
    if (g.type === 'CylinderGeometry') {
      a = Math.PI * z
      b = x
    } else if (g.type === 'BoxGeometry') {
      a = nx > 0.65 ? z : x
      b = ny > 0.65 ? z : y
    } else {
      a = nx > 0.8 ? z : x
      b = nx > 0.8 ? y : ny * z + nz * y
    }
    p.u = ((p.u - 0.5) * Math.max(a, 3)) / 62 + 1.1 * w
    p.v = ((p.v - 0.5) * Math.max(b, 3)) / 31 + 2.73 * w
  }
  let lo = Infinity,
    hi = -Infinity
  for (let i = 0; i < pos.count; i++) {
    const p = V().fromBufferAttribute(pos, i).applyMatrix4(local)
    surface(p, i)
    const d = (p.d = normal.dot(p) - cut)
    lo = Math.min(lo, d)
    hi = Math.max(hi, d)
    p.tint = 0.22 + 0.78 * smoothstep(Math.abs(d), 0, L * 0.07)
    vertices.push(p)
  }
  if ((lo > -0.0001 || hi < 0.0001) && !close) return false
  const col = new T.Color(color)
  function intersect(a, b) {
    const k = a.d / (a.d - b.d)
    const p = a.clone().lerp(b, k)
    p.u = a.u + (b.u - a.u) * k
    p.v = a.v + (b.v - a.v) * k
    if (!sections.some((x) => x.distanceToSquared(p) < 1e-6)) sections.push(p)
    return p
  }
  function rim(p, side) {
    const edge = p.clone()
    const u = (p.y / L) * 113,
      v = (p.z / L) * 107
    const noise =
      Math.sin(u + v) * 0.0046 + Math.sin(u * 2.29 - v * 0.81) * 0.0037 + Math.sin(v * 2.13) * 0.0026
    edge.addScaledVector(normal, (noise + side * 0.0038) * L)
    edge.u = p.u
    edge.v = p.v
    edge.tint = 0.17
    return edge
  }
  const count = index ? index.count : vertices.length
  for (let t = 0; t < count; t += 3) {
    const tri = []
    for (let i = t; i < t + 3; i++) tri.push(vertices[index ? index.getX(i) : i])
    for (const half of halves) {
      const { side, armor } = half
      const poly = []
      let a = tri[2]
      for (let b of tri) {
        if (a.d * side < 0 !== b.d * side < 0) poly.push(rim(intersect(a, b), side))
        if (b.d * side >= 0) poly.push(b)
        a = b
      }
      for (let i = 1; i < poly.length - 1; i++) armor.triangle(poly[0], poly[i], poly[i + 1], col, 1)
    }
  }
  if (sections.length < 3) return true
  // 以切面的两个切向量排序，斜贯时也能正确闭合轮廓。
  const mid = sections.reduce((a, b) => a.add(b), V()).divideScalar(sections.length)
  const across = V()
    .crossVectors(normal, V(0, 1, 0))
    .normalize()
  const up = V().crossVectors(across, normal)
  const offset = V()
  for (const p of sections) {
    offset.subVectors(p, mid)
    p.angle = Math.atan2(offset.dot(up), offset.dot(across))
  }
  sections.sort((a, b) => a.angle - b.angle)
  let area = 0
  for (let i = 0; i < sections.length; i++) {
    const a = sections[i],
      b = sections[(i + 1) % sections.length]
    area += a.dot(across) * b.dot(up) - a.dot(up) * b.dot(across)
  }
  const width = Math.sqrt(Math.abs(area) * 0.5) / L
  // 大截面用凹入的隔舱和肋骨封底，小配件只露出断口。通过同一个 bore
  // 裁掉弹道内的结构，避免横梁或高温碎屑把贯穿孔重新封死。
  for (const { side, armor, core } of halves) {
    const out = -side * L
    const reach = Math.min(0.017, width * 0.15)
    const edges = sections.map((p) => rim(p, side))
    const back = mid.clone().addScaledVector(normal, -out * (0.007 + reach))
    const inner = edges.map((p) =>
      p
        .clone()
        .lerp(mid, 0.074)
        .addScaledVector(normal, -out * (0.002 + 0.22 * reach)),
    )
    const depth = edges.map((p) =>
      p
        .clone()
        .lerp(back, 0.19)
        .addScaledVector(normal, -out * reach * 0.72),
    )
    const paneled = width > 0.033
    for (let i = 0; i < edges.length; i++) {
      const j = (i + 1) % edges.length
      const a = edges[i],
        b = edges[j],
        u = inner[i],
        v = inner[j]
      if (!paneled) {
        armor.triangle(back, a, b, scaleSteel, 0.75)
      } else {
        armor.triangle(back, depth[i], depth[j], char, 0.61)
        armor.triangle(u, v, depth[i], scaleSteel, 0.44)
        armor.triangle(depth[i], depth[j], v, scaleSteel, 0.26)
        armor.triangle(a, b, u, broken, 0.72)
        armor.triangle(u, b, v, broken, 0.56)
      }
      const length = a.distanceTo(b) / L
      if (length < 0.0024) continue
      const steps = Math.min(8, Math.ceil(length / 0.023))
      for (let k = 0; k < steps; k++) {
        const heat = random()
        if (heat < (paneled ? 0.13 : 0.52)) continue
        const p = a
          .clone()
          .lerp(b, k / steps)
          .addScaledVector(normal, out * 0.0008)
        const q = a
          .clone()
          .lerp(b, (k + 1) / steps)
          .addScaledVector(normal, out * 0.0008)
        const r = p
          .clone()
          .lerp(mid, 0.023 + 0.072 * random())
          .addScaledVector(normal, out * reach * random() * 0.17)
        const s = q
          .clone()
          .lerp(mid, 0.014 + 0.056 * random())
          .addScaledVector(normal, out * reach * random() * 0.12)
        p.tint = 0.05 + 0.26 * random()
        q.tint = 0.08 + 0.34 * random()
        r.tint = 0.83 + random() * 0.78
        s.tint = 0.64 + random() * 0.82
        const hot = heat > 0.69 ? liquid : heat > 0.45 ? ember : oxide
        core.triangle(p, q, r, hot, heat * 0.94)
        core.triangle(r, q, s, hot, heat * 0.77)
        if (paneled && random() < 0.18) {
          // 从剪开的舷侧剥起偏折的薄片。钢背保留，热量沿翻边向外衰减。
          const end = r
            .clone()
            .lerp(s, 0.29)
            .addScaledVector(normal, out * (0.003 + 0.016 * random()))
          const lip = end.clone().addScaledVector(offset.subVectors(s, r), 0.18 + 0.44 * random())
          end.addScaledVector(up, out * 0.005 * (random() - 0.5))
          lip.addScaledVector(normal, out * 0.007 * (random() - 0.5))
          armor.triangle(r, s, end, scaleSteel, 0.87)
          armor.triangle(end, lip, s, broken, 0.42)
          const root = r.clone().lerp(s, 0.08)
          root.tint = 0.3
          end.tint = 0.9
          const tip = end
            .clone()
            .lerp(lip, 0.31)
            .addScaledVector(normal, out * 0.00042)
          core.triangle(r, root, end, liquid, 0.39)
          core.triangle(end, root, tip, hot, 0.69)
        }
      }
    }
    if (width < 0.042) continue
    // 将实际断面与等间隔舱层求交。横梁为有侧壁的折弯槽钢，立柱留出错层。
    for (const axis of [up, across]) {
      const horizontal = axis === up
      const pitch = horizontal ? 0.026 : 0.038
      let low = Infinity,
        high = -Infinity
      for (const p of sections) {
        const d = p.dot(axis) / L
        low = Math.min(low, d)
        high = Math.max(high, d)
      }
      const from = Math.ceil((low + 0.004) / pitch)
      const last = Math.floor((high - 0.004) / pitch)
      for (let row = from; row <= last; row++) {
        const span = []
        for (let k = 0; k < sections.length; k++) {
          const a = sections[k],
            b = sections[(k + 1) % sections.length]
          const da = a.dot(axis) - row * pitch * L,
            db = b.dot(axis) - row * pitch * L
          if (da < 0 === db < 0) continue
          span.push(a.clone().lerp(b, da / (da - db)))
        }
        if (span.length !== 2 || span[0].distanceToSquared(span[1]) < (0.009 * L) ** 2) continue
        const [a, b] = span
        const recess = horizontal ? 0.002 : 0.0041
        a.addScaledVector(normal, -out * (recess + 0.003 * random()))
        b.addScaledVector(normal, -out * (recess + 0.003 * random()))
        const p = a.clone().addScaledVector(axis, 0.0021 * L)
        const q = b.clone().addScaledVector(axis, 0.0021 * L)
        const web = a.clone().addScaledVector(normal, -out * 0.012)
        const end = b.clone().addScaledVector(normal, -out * 0.012)
        armor.triangle(a, b, p, broken, 0.81)
        armor.triangle(b, p, q, broken, 0.81)
        armor.triangle(a, b, web, scaleSteel, 0.74)
        armor.triangle(web, end, b, scaleSteel, 0.74)
        if (random() < 0.49) {
          const source = a
            .clone()
            .lerp(b, 0.51 * random())
            .addScaledVector(normal, out * 0.00025)
          const tip = source.clone().lerp(b, 0.15 + 0.49 * random())
          const hot = source.clone().addScaledVector(axis, L * 0.0014)
          tip.tint = 0.09
          core.triangle(source, hot, tip, ember, 1.06)
        }
      }
    }
  }
  return true
}
export function fracturePool(root, write, zero) {
  let steel, cooled
  const archive = [],
    frozen = []
  function metal(texture) {
    const map = texture?.clone()
    if (map) {
      map.repeat.set(16, 16)
      map.offset.set(-8, -8)
      map.needsUpdate = true
    }
    return new T.MeshStandardMaterial({
      map,
      metalness: 0.31,
      roughness: 0.67,
      vertexColors: true,
      side: T.DoubleSide,
    })
  }
  const cut = new T.MeshBasicMaterial({ vertexColors: true, map: slagMap(), side: T.DoubleSide })
  const rot = Q(),
    shift = V(),
    work = M(),
    matrix = M(),
    tmp = V()
  const cache = new Map()
  function getBounds(geo) {
    if (cache.has(geo)) return cache.get(geo)
    if (!geo.boundingBox) geo.computeBoundingBox()
    const value = [geo.boundingBox.getCenter(V()), geo.boundingBox.getSize(V()).multiplyScalar(0.5)]
    cache.set(geo, value)
    return value
  }
  function bake(mesh, burn) {
    const old = mesh.geometry
    // 熔边退色后退回其下的扭曲钢板，保留孔道内壁。静态批次保留 32 位世界
    // 坐标，法线和颜色各用 4 字节并按 WebGPU 的顶点对齐要求打包。
    const start = old.userData.removable || 0
    const { position, normal, color, uv } = old.attributes
    const count = position.count - start
    if (!count) {
      root.remove(mesh)
      old.dispose()
      return
    }
    const geo = new T.BufferGeometry()
    const points = new Float32Array(count * 3),
      normals = new Int8Array(count * 4)
    const tones = new Uint8Array(count * 4),
      coords = new Uint16Array(count * 2)
    for (let i = 0; i < count; i++) {
      const src = start + i
      shift
        .fromBufferAttribute(position, src)
        .applyMatrix4(mesh.matrix)
        .toArray(points, 3 * i)
      tmp.fromBufferAttribute(normal, src).transformDirection(mesh.matrix)
      normals[i * 4] = Math.round(tmp.x * 127)
      normals[i * 4 + 1] = Math.round(tmp.y * 127)
      normals[i * 4 + 2] = Math.round(tmp.z * 127)
      const r = color.getX(src),
        g = color.getY(src),
        b = color.getZ(src)
      tones[i * 4] = Math.round(Math.min(1, burn ? 0.019 + r * 0.038 : r) * 255)
      tones[i * 4 + 1] = Math.round(Math.min(1, burn ? 0.016 + g * 0.028 : g) * 255)
      tones[i * 4 + 2] = Math.round(Math.min(1, burn ? 0.018 + b * 0.017 : b) * 255)
      tones[i * 4 + 3] = 255
      coords[i * 2] = Math.round((burn ? packed(0.014) : clamp(uv.getX(src), 0, 1)) * 65535)
      coords[i * 2 + 1] = Math.round((burn ? packed(0.14) : clamp(uv.getY(src), 0, 1)) * 65535)
    }
    geo.setAttribute('position', new T.BufferAttribute(points, 3))
    geo.setAttribute('normal', new T.BufferAttribute(normals, 4, true))
    geo.setAttribute('color', new T.BufferAttribute(tones, 4, true))
    geo.setAttribute('uv', new T.BufferAttribute(coords, 2, true))
    mesh.geometry = geo
    old.dispose()
    mesh.matrix.identity()
    mesh.matrixWorldNeedsUpdate = true
    // 冷却后的几何使用 16 位 UV 和紧凑颜色。分离热态与冷态的着色程序，
    // 避免 WebGPU 沿用原浮点顶点布局，也让冷却后的断面保留硬边。
    if(!cooled){
      cooled=steel.clone()
      cooled.flatShading=true
      cooled.roughness=.81
      cooled.customProgramCacheKey=()=> 'cooled-hull-v1'
    }
    mesh.material = cooled
    frozen.push(mesh)
    if (frozen.length >= 32) {
      const merged = mergeGeometries(frozen.map((m) => m.geometry))
      for (let m of frozen) {
        root.remove(m)
        m.geometry.dispose()
      }
      frozen.length = 0
      const block = new T.Mesh(merged, cooled)
      root.add(block)
      archive.push(block)
    }
  }
  function breakHull(ev, random) {
    const { h, rotation, center, velocity, v, from, to } = ev
    const L = h.L
    if (!steel) steel = metal(h.parts.find((o) => !o.b.lit).b.mesh.material.map)
    const inv = rotation.clone().invert()
    const hit = from.clone().lerp(to, 0.5).sub(center).applyQuaternion(inv)
    const path = v.clone().applyQuaternion(inv)
    const normal = V(1, 0, 0).addScaledVector(path, -path.x * 0.74)
    normal.y += (random() - 0.5) * 0.31
    normal.z += (random() - 0.5) * 0.17
    normal.normalize()
    const slice = clamp(hit.dot(normal), -L * 0.39, L * 0.39)
    const paint = cut.clone()
    const bore = perforation(h, ev, path, hit, random)
    const halves = [-1, 1].map((side) => ({
      side,
      armor: stream(bore),
      core: stream(bore, true),
      parts: [],
      meshes: [],
      transform: M(),
      spin: Q(),
      pivot: V(),
      axis: V(0.32 * (random() - 0.5), -0.24 + random() * 0.67, 0.65 + random() * 0.42).normalize(),
      rate: 0.75 + random() * 0.4,
    }))
    const chunks = []
    let split = 0
    for (const o of h.parts) {
      let m = o.m.clone()
      const pos = V().setFromMatrixPosition(m).sub(h.home)
      m.setPosition(pos)
      const [mid, half] = getBounds(o.b.geo)
      const cen = V().copy(mid).applyMatrix4(m)
      const dist = normal.dot(cen) - slice
      const e = m.elements
      const projected = (i) => Math.abs(e[i] * normal.x + e[i + 1] * normal.y + e[i + 2] * normal.z)
      const span = projected(0) * half.x + projected(4) * half.y + projected(8) * half.z
      const close = bore.near(cen, m, half)
      if (o.b.lit && close) {
        write(o, zero)
        continue
      }
      if (
        !o.b.lit &&
        (Math.abs(dist) < span - 0.001 || close) &&
        fractureGeometry(o.b.geo, m, normal, slice, L, o.col, halves, random, close, o.panelId ?? o.id)
      ) {
        write(o, zero)
        split++
        continue
      }
      const hlf = halves[+(dist >= 0)]
      const j = random()
      if (!o.b.lit && span < L * 0.107 && j < 0.105 + 0.42 * Math.exp(-Math.abs(dist) / (L * 0.088))) {
        const vector = cen
          .clone()
          .sub(hit)
          .normalize()
          .addScaledVector(path, 0.22 + random() * 0.47)
        const axis = V(random() - 0.5, random() - 0.5, random() - 0.5).normalize()
        const delay = 0.037 + Math.min(0.57, (Math.abs(dist) / L) * 0.9) + random() * 0.17
        chunks.push({
          o,
          m,
          hlf,
          pos,
          vector,
          delay,
          axis,
          spin: 0.5 + random() * 2.8,
          velocity: L * (0.068 + random() * 0.18),
        })
      } else hlf.parts.push({ o, m, delay: 0.031 + 0.19 * j + (Math.abs(dist) * 0.37) / L })
    }
    for (const half of halves) half.core.mark()
    bore.wall(halves, normal, slice)
    for (const half of halves) {
      for (const [piece, material] of [
        [half.armor, steel],
        [half.core, paint],
      ]) {
        const g = piece.geometry()
        if (!g) continue
        const mesh = new T.Mesh(g, material)
        mesh.matrixAutoUpdate = false
        root.add(mesh)
        half.meshes.push(mesh)
      }
      half.armor = null
      half.core = null
    }
    const breakAt = Math.max(0.045, ev.travel * 0.72)
    const blastAt = ev.bursts?.[0]?.delay ?? 0.128
    // 前两秒保留无阻力平移，随后平滑切到 4.25 秒时的静态残骸。
    // 这里是速度窗函数的积分，分块运动与帧率无关。
    function elapsed(t) {
      if (t <= 2) return t
      const x = Math.min(1, (t - 2) / 2.25)
      return 2 + 2.25 * x * (1 - x * x * (1 - 0.5 * x))
    }
    for (const half of halves) {
      // 短端具有较低的转动惯量。偏心撞击把部分冲量转成旋转。
      half.rate *= clamp(1 + (half.side * slice) / L, 0.66, 1.4)
      half.axis.addScaledVector(tmp.crossVectors(path, normal), 0.64).normalize()
    }
    function pose(half, t, out) {
      const { axis, rate, spin, side, pivot } = half
      const d = elapsed(t),
        age = Math.max(0, d - breakAt)
      const shock = 1 - Math.exp(-age * 4.6)
      const blast = 1 - Math.exp(-Math.max(0, d - blastAt) * 3.4)
      const gap = L * (0.039 * shock + 0.04 * blast + 0.05 * age)
      const turn = 0.084 * shock + 0.1 * blast + 0.11 * age
      spin.setFromAxisAngle(axis, side * turn * rate)
      const turnWorld = rot.copy(rotation).multiply(spin)
      pivot
        .copy(hit)
        .addScaledVector(normal, side * gap * rate)
        .addScaledVector(path, L * (0.035 * age + (0.017 + side * 0.006) * shock))
      pivot.y += side * L * (0.023 * age + 0.009 * blast)
      pivot.applyQuaternion(rotation).add(center).addScaledVector(velocity, d)
      pivot.sub(tmp.copy(hit).applyQuaternion(turnWorld))
      return out.makeRotationFromQuaternion(turnWorld).setPosition(pivot)
    }
    // 后续火云、火花和点光源使用实际舱段的姿态。它们绘制时会另加母舰
    // 的匀速漂移，故这里在爆发瞬间消去这部分位移，避免计入两次。
    for (const burst of ev.bursts?.slice(1) ?? []) {
      const side = Math.sign(tmp.copy(burst.source).sub(center).applyQuaternion(inv).x) || 1
      const seat = V(side * 0.348, side < 0 ? 0.039 : 0.029, side < 0 ? 0.038 : -0.043).multiplyScalar(L)
      const half = halves[+(normal.dot(seat) >= slice)]
      burst.source
        .copy(seat)
        .applyMatrix4(pose(half, burst.delay, work))
        .addScaledVector(velocity, -burst.delay)
      // 次爆舱附近的小件随该次泄压崩飞。先延迟到燃烧前沿抵达，冲量以舱为原点。
      for (const chunk of chunks) {
        if (chunk.hlf !== half) continue
        const offset = tmp.subVectors(chunk.pos, seat)
        const distance = offset.length() / L
        if (distance > 0.19) continue
        chunk.delay = burst.delay + 0.31 * distance + 0.048 * random()
        chunk.vector.lerp(offset.normalize(), 0.8 * (1 - smoothstep(distance, 0.06, 0.19)))
        chunk.velocity *= 0.94 + 0.23 * burst.scale
      }
    }
    // 取脱落瞬间的刚体位置与切向速度，不能使用首次绘制碎块那一帧的姿态。
    for (const chunk of chunks) {
      const { hlf, delay, pos, vector, m } = chunk
      const epsilon = 0.0001
      const previous = pos.clone().applyMatrix4(pose(hlf, delay - epsilon, work))
      const reverse = hlf.spin.clone().invert()
      chunk.anchor = pos.clone().applyMatrix4(pose(hlf, delay, work))
      chunk.start = work.clone().setPosition(0, 0, 0).multiply(m)
      // 短时间内两个姿态的相对四元数，其向量部近似 ω·Δt/2。
      const dq = reverse.premultiply(hlf.spin)
      tmp.set(dq.x, dq.y, dq.z).applyQuaternion(rotation)
      chunk.axis.multiplyScalar(chunk.spin).addScaledVector(tmp, 2 / epsilon)
      chunk.spin = chunk.axis.length()
      chunk.axis.normalize()
      chunk.speed = chunk.anchor
        .clone()
        .sub(previous)
        .multiplyScalar(1 / epsilon)
        .addScaledVector(vector.applyQuaternion(rotation), chunk.velocity)
    }
    function update(t) {
      const power = 1 - smoothstep(t, 0.28, 4.13)
      const hot = power * (0.66 + 0.34 * Math.exp(-Math.max(0, t - blastAt) * 1.18))
      paint.color.setRGB(2.87 * hot + 0.019, 1.89 * hot ** 2 + 0.016, 1.18 * hot ** 3 + 0.018)
      for (const half of halves) {
        const transform = pose(half, t, half.transform)
        for (const part of half.parts) {
          if (part.o.b.lit && t >= part.delay) {
            if (!part.off) {
              write(part.o, zero)
              part.off = true
            }
          } else write(part.o, matrix.multiplyMatrices(transform, part.m))
        }
        for (let mesh of half.meshes) {
          mesh.matrix.copy(transform)
          mesh.matrixWorldNeedsUpdate = true
        }
      }
      const d = elapsed(t)
      for (const chunk of chunks) {
        const { o, m, hlf, axis, spin, anchor, speed, start } = chunk
        const extent = d - chunk.delay
        if (extent <= 0) {
          write(o, matrix.multiplyMatrices(hlf.transform, m))
          continue
        }
        shift.copy(anchor).addScaledVector(speed, extent)
        work
          .makeRotationAxis(axis, spin * extent)
          .multiply(start)
          .setPosition(shift)
        write(o, work)
      }
    }
    function finish(save) {
      for (let half of halves)
        for (let m of half.meshes) {
          if (save) bake(m, m.material === paint)
          else {
            root.remove(m)
            m.geometry.dispose()
          }
        }
      paint.dispose()
    }
    // 保存四秒后两块龙骨的最终姿态，跳至战役末尾不必再切割三百遍网格。
    const rest=[...normal.toArray(),slice]
    for(const half of halves){
      const end=pose(half,4.25,new T.Matrix4())
      rest.push(...V().setFromMatrixPosition(end).toArray(),...Q().setFromRotationMatrix(end).toArray())
    }
    return { update, finish, split, chunks: chunks.length, halves, normal, slice, rest }
  }
  function clear() {
    for (const m of archive.concat(frozen)) {
      root.remove(m)
      m.geometry.dispose()
    }
    archive.length = frozen.length = 0
  }
  return { breakHull, clear }
}
