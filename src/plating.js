// 装甲的蚀刻深度、漆面、裸露基材分别储存。贴图在本地只生成一次。
// 灰度漫反射也用于导出到 Blender 和解体后切开的板材。
import * as T from 'three/webgpu'
import {
  attribute,
  normalGeometry,
  normalMap,
  normalView,
  positionViewDirection,
  positionGeometry,
  uniform,
  reflectVector,
  texture,
  uv,
  varying,
  vec2,
  vec3,
} from 'three/tsl'

// 每个实例仅传三个实际边长和一项纹理偏移。取所在侧面的尺寸，避免把同一
// 扇检修门在百米长的甲板和三米宽的支柱上拉成完全不同的比例。
export function panelSizes(geo, items, capacity = items.length) {
  let a = geo.getAttribute('panelSize')
  if (!a) {
    a = new T.InstancedBufferAttribute(new Float32Array(capacity * 4), 4)
    geo.setAttribute('panelSize', a)
  }
  const v = new T.Vector3()
  for (let i = 0; i < items.length; i++) {
    const { m, id } = items[i]
    v.setFromMatrixScale(m)
    a.setXYZW(i, v.x, v.y, v.z, ((id * 127) % 509) / 509)
  }
  a.needsUpdate = true
}

export function cladding(map, kind, close) {
  const maps = map.plating
  const m = new T.MeshStandardNodeMaterial({ map, side: T.DoubleSide })
  const size = attribute('panelSize', 'vec4')
  const face = normalGeometry.abs()
  let dims
  if (kind === 'pipe') dims = vec2(size.z.mul(Math.PI), size.x)
  else if (kind === 'block') {
    dims = vec2(
      face.x.greaterThan(0.65).select(size.z, size.x),
      face.y.greaterThan(0.65).select(size.z, size.y),
    )
  } else {
    const wall = vec2(size.x, face.y.mul(size.z).add(face.z.mul(size.y)))
    dims = face.x.greaterThan(0.8).select(size.zy, wall)
  }
  const st = varying(
    uv()
      .sub(0.5)
      .mul(dims.max(3))
      .div(vec2(62, 31))
      .add(size.ww.mul(vec2(1.1, 2.73))),
  )
  const metal = texture(maps.orm, st)
  const panels = texture(map, st).rgb
  m.colorNode = panels
  if (close) {
    m.normalNode = normalMap(texture(maps.normal, st), vec2(0.62))
    m.metalnessNode = metal.b
    m.roughnessNode = metal.g
  } else {
    m.roughness = 0.52
    m.metalness = 0.24
  }
  // 反光在掠射角和磨掉涂层的边沿更明显。地球占据的立体角取低频近似。
  const fresnel = normalView.dot(positionViewDirection).abs().oneMinus().pow(3.2)
  const orbit = reflectVector.dot(vec3(0.325, -0.62, -0.72)).smoothstep(0.54, 0.98)
  const bounce = vec3(0.13, 0.26, 0.44).mul(orbit.mul(0.82).add(0.11))
  m.emissiveNode = bounce.mul(fresnel.add(0.055)).add(vec3(0.13, 0.175, 0.21).mul(fresnel).mul(0.41))
  if (close) m.emissiveNode = m.emissiveNode.add(metal.r.mul(vec3(0.12, 0.145, 0.164)))
  return m
}

// 八角截面的外板在艏艉缩一圈，形成真实的端面倒角，切面法线独立计算。
export function roundedStrake(taper) {
  const contour = [
    [0.5, 0.32],
    [0.3, 0.5],
    [-0.3, 0.5],
    [-0.5, 0.32],
    [-0.5, -0.32],
    [-0.3, -0.5],
    [0.3, -0.5],
    [0.5, -0.32],
  ]
  const g = new T.BufferGeometry(),
    p = [],
    uvs = []
  const stations = [
    [-0.5, 0.958],
    [-0.493, 1],
    [0.493, 1],
    [0.5, 0.958],
  ]
  const ring = stations.map(([x, r]) =>
    contour.map(([y, z]) => {
      const k = taper ? x + 0.5 : 0
      return [x, y * r * (1 - 0.62 * k), z * r * (1 - 0.38 * k)]
    }),
  )
  function point(q, u, v) {
    p.push(...q)
    uvs.push(u, v)
  }
  for (let i = 0; i < 8; i++) {
    const j = (i + 1) % 8
    for (let r = 0; r < 3; r++) {
      const a = ring[r],
        b = ring[r + 1]
      const uv = (layer, index) => point(layer[index], layer[index][0] + 0.5, index === i ? 0 : 1)
      uv(a, i)
      uv(a, j)
      uv(b, i)
      uv(a, j)
      uv(b, j)
      uv(b, i)
    }
    for (const r of [0, 3]) {
      point([stations[r][0], 0, 0], 0.5, 0.5)
      for (const index of r ? [i, j] : [j, i]) {
        const v = ring[r][index]
        point(v, v[2] + 0.5, v[1] + 0.5)
      }
    }
  }
  g.setAttribute('position', new T.Float32BufferAttribute(p, 3))
  g.setAttribute('uv', new T.Float32BufferAttribute(uvs, 2))
  g.computeVertexNormals()
  return g
}

// 喉口的炽亮内芯、挡焰圈和径向导流片。大型侧喷管也共用这张纹理。
export function aperture() {
  const n = 256,
    data = new Uint8Array(n * n * 4)
  for (let i = 0; i < n * n; i++) {
    let x = (((i % n) + 0.5) / n) * 2 - 1,
      y = ((((i / n) | 0) + 0.5) / n) * 2 - 1
    const r = Math.hypot(x, y),
      theta = Math.atan2(y, x)
    const band = (s, w) => Math.exp(-(((r - s) / w) ** 2))
    const blades = 0.3 + 0.7 * (0.5 + 0.5 * Math.cos(32 * theta + r * 3)) ** 0.32
    const value =
      0.025 +
      0.92 * band(0.14, 0.38) +
      0.56 * band(0.55, 0.031) +
      (0.19 * band(0.74, 0.18) + 0.72 * band(0.835, 0.035) + 0.24 * band(0.957, 0.012)) * blades
    data[4 * i] = data[4 * i + 1] = data[4 * i + 2] = Math.min(255, 255 * value)
    data[4 * i + 3] = 255
  }
  const tex = new T.DataTexture(data, n, n)
  tex.generateMipmaps = tex.needsUpdate = true
  tex.minFilter = T.LinearMipmapLinearFilter
  tex.magFilter = T.LinearFilter
  return tex
}

// 放样件与圆形机匣没有公共的 UV 接缝，改用舰体坐标的三向投影。
// 纹理随舰段旋转，法线权重可消除沿弧翼转角的拉伸。
const finishes = new WeakMap()
export function hardwareFinish(armor, length) {
  if (!armor) return new T.MeshStandardMaterial({ vertexColors: true, metalness: 0.4, roughness: 0.47 })
  if (!finishes.has(armor)) finishes.set(armor, new Map())
  const materials = finishes.get(armor)
  if (materials.has(length)) return materials.get(length)
  const metal = new T.MeshStandardNodeMaterial({ vertexColors: true, metalness: 0.34, roughness: 0.46 })
  const n = normalGeometry.abs().pow(5)
  const w = n.div(n.x.add(n.y).add(n.z).max(0.001))
  const p = varying(positionGeometry.mul(uniform(length)))
  const tile = vec2(48, 24)
  const panels = texture(armor, p.xy.div(tile))
    .rgb.mul(w.z)
    .add(texture(armor, p.xz.div(tile)).rgb.mul(w.y))
    .add(texture(armor, p.zy.div(tile)).rgb.mul(w.x))
  metal.colorNode = panels.mul(0.82).add(0.195)
  metal.emissiveNode = vec3(0.046, 0.075, 0.114).mul(
    normalView.dot(positionViewDirection).abs().oneMinus().pow(3),
  )
  materials.set(length, metal)
  return metal
}
