// 远星系与王冠系。局部 +X 指向舰艏，+Z 指向右舷。尺寸使用千分之一舰长。
import * as T from 'three/webgpu'

// [站位，甲板高，底高，半宽]。每一站均有独立舷肩和斜切腹板，转折处保留折线。
// 同一套截面供实时网格、图鉴和可编辑舰库使用。
const frames = {
  stem: 1100,
  fairing: 1101,
  shoulder: 1102,
  blister: 1103,
  skirt: 1104,
  hood: 1105,
  reflector: 1106,
}
const stations = {
  [frames.stem]: [
    [-0.5, 0.45, -0.44, 0.44],
    [-0.32, 0.5, -0.5, 0.5],
    [0.055, 0.5, -0.5, 0.5],
    [0.34, 0.326, -0.25, 0.405],
    [0.5, 0.18, -0.086, 0.31],
  ],
  [frames.fairing]: [
    [-0.5, 0.01, -0.46, 0.32],
    [-0.39, 0.37, -0.5, 0.46],
    [-0.2, 0.5, -0.5, 0.5],
    [0.17, 0.5, -0.5, 0.5],
    [0.37, 0.1, -0.5, 0.396],
    [0.5, -0.29, -0.45, 0.22],
  ],
  [frames.shoulder]: [
    [-0.5, 0.085, -0.27, 0.37],
    [-0.39, 0.46, -0.5, 0.49],
    [0.09, 0.5, -0.5, 0.5],
    [0.42, 0.24, -0.25, 0.33],
    [0.5, 0.08, -0.135, 0.22],
  ],
  [frames.blister]: [
    [-0.5, 0.13, -0.13, 0.13],
    [-0.433, 0.34, -0.34, 0.34],
    [-0.28, 0.48, -0.48, 0.48],
    [-0.135, 0.5, -0.5, 0.5],
    [0.23, 0.46, -0.46, 0.46],
    [0.406, 0.325, -0.325, 0.325],
    [0.5, 0.1, -0.1, 0.1],
  ],
  [frames.skirt]: [
    [-0.5, -0.23, -0.5, 0.27],
    [-0.32, 0.5, -0.5, 0.445],
    [0.13, 0.5, -0.5, 0.5],
    [0.29, 0.18, -0.5, 0.48],
    [0.5, -0.39, -0.5, 0.32],
  ],
  [frames.hood]: [
    [-0.5, 0.287, -0.29, 0.355],
    [-0.427, 0.5, -0.5, 0.5],
    [0.27, 0.5, -0.5, 0.5],
    [0.43, 0.22, -0.38, 0.46],
    [0.5, 0.12, -0.13, 0.34],
  ],
}
export function westPrimitive(id) {
  if (id === frames.reflector) {
    // 反射面和背衬用同一条剖面闭合。半径与轴向高度使用相同尺度。
    const lathe = [
      [0, -0.04],
      [0.19, -0.013],
      [0.36, 0.06],
      [0.5, 0.19],
      [0.495, 0.215],
      [0.36, 0.11],
      [0.19, 0.032],
      [0, 0],
    ]
    // 轴心各只提交一个顶点，避免极点重复三角形。首尾扇区也共用法线。
    const vertices = [0, lathe[0][1], 0, 0, lathe[lathe.length - 1][1], 0]
    const normals = [0, -1, 0, 0, 1, 0]
    // 两侧截面的单位切线等权，避免窄卷边处的法线倒向背面。
    const tangent = (i) => new T.Vector2(...lathe[i + 1]).sub(new T.Vector2(...lathe[i])).normalize()
    const slope = lathe.slice(1, -1).map((_, i) =>
      tangent(i)
        .add(tangent(i + 1))
        .normalize(),
    )
    const indices = [],
      stride = lathe.length - 2,
      sectors = 24
    for (let i = 0; i < sectors; i++) {
      const theta = (2 * Math.PI * i) / sectors
      const a = 2 + i * stride,
        b = 2 + ((i + 1) % sectors) * stride
      for (let j = 0; j < stride; j++) {
        const [r, y] = lathe[j + 1]
        vertices.push(r * Math.sin(theta), y, r * Math.cos(theta))
        normals.push(slope[j].y * Math.sin(theta), -slope[j].x, slope[j].y * Math.cos(theta))
        if (j) indices.push(a + j - 1, b + j - 1, a + j, b + j, a + j, b + j - 1)
      }
      indices.push(b, a, 0, a + stride - 1, b + stride - 1, 1)
    }
    const dish = new T.BufferGeometry()
    dish.setAttribute('position', new T.Float32BufferAttribute(vertices, 3))
    dish.setIndex(indices)
    dish.setAttribute('normal', new T.Float32BufferAttribute(normals, 3))
    return dish
  }
  const rings = stations[id].map(([x, top, bottom, r]) => {
    const d = (top - bottom) * 0.205
    return [
      [x, top, -0.65 * r],
      [x, top, 0.65 * r],
      [x, top - d, r],
      [x, bottom + d, r],
      [x, bottom, 0.65 * r],
      [x, bottom, -0.65 * r],
      [x, bottom + d, -r],
      [x, top - d, -r],
    ]
  })
  const g = new T.BufferGeometry(),
    vertices = [],
    indices = []
  function face(...points) {
    const off = vertices.length / 3
    for (const p of points) vertices.push(...p)
    for (let i = 1; i < points.length - 1; i++) indices.push(off, off + i, off + i + 1)
  }
  face(...rings[0].slice().reverse())
  face(...rings[rings.length - 1])
  for (let i = 1; i < rings.length; i++) {
    const a = rings[i - 1],
      b = rings[i]
    for (let j = 0; j < 8; j++) {
      const next = (j + 1) % 8
      face(a[j], a[next], b[next], b[j])
    }
  }
  g.setAttribute('position', new T.Float32BufferAttribute(vertices, 3))
  g.setIndex(indices)
  g.computeVertexNormals()
  return g
}

const signs = [-1, 1]
const ivory = 0xd5e1eb,
  zinc = 0x91a3b0,
  steel = 0x536573,
  iron = 0x2c3c4b,
  black = 0x111e29
const amber = 0xf7b559
const V = (x, y, z) => new T.Vector3(x, y, z)
const X = V(1, 0, 0),
  Y = V(0, 1, 0),
  up = new T.Quaternion()
const unit = ([x, y, z]) => [0.001 * x, 0.001 * y, 0.001 * z]

export function westRefit(h, kit) {
  const { n, k } = h
  if (n !== 1 && n !== 3) return
  const us = n === 1
  const enamel = us ? 0x26537b : 0x4e476c,
    coat = us ? 0x879fb4 : 0x9299ad
  const trim = us ? 0xe9a44b : 0xdab474,
    signal = us ? 0x8fe1ff : 0xd3adff
  const { stem, fairing, shoulder, blister, skirt, hood, reflector } = frames
  const part = (kind, x, y, z, w, a, d, col, q = up) =>
    kit.add(kind, V(x, y, z).multiplyScalar(0.001), q, V(w, a, d).multiplyScalar(0.001), col)
  const box = (x, y, z, w, a, d, col) =>
    kit.box(0.001 * x, 0.001 * y, 0.001 * z, 0.001 * w, 0.001 * a, 0.001 * d, col)
  const lamp = (x, y, z, w, a, d, col) =>
    kit.lamp(0.001 * x, 0.001 * y, 0.001 * z, 0.001 * w, 0.001 * a, 0.001 * d, col)
  const rod = (p, q, r, col, faces = 6) => kit.beam(unit(p), unit(q), r * 0.001, col, faces)
  const collar = (x, y, z, r, a, col) => rod([x, y, z], [x, y + a, z], r, col, 16)
  function girder(a, b, height, width, color, kind = 0) {
    const axis = V(...b).sub(V(...a)),
      mid = V(...a).lerp(V(...b), 0.5)
    const length = axis.length()
    part(
      kind,
      ...mid,
      length,
      height,
      width,
      color,
      new T.Quaternion().setFromUnitVectors(X, axis.normalize()),
    )
  }

  // 艏柱穿入原有首端面，双层隔热板避开侧舷识别号和两根前伸炮轨。
  part(stem, 495, 0, 0, 49, 114, 151, coat)
  part(fairing, 437, 53, 0, 135, 18, 117, steel)
  part(shoulder, 432, -51, 0, 147, 29, 106, enamel)
  part(hood, 430, 62, 0, 65, 6, 52, iron)
  for (let j = 0; j < 6; j++) box(408 + j * 8, 65, 0, 3.3, 2.4, 36, j ? zinc : trim)
  for (const s of signs) {
    const z = 14 * s
    // 光孔埋入隔热环。深色内口与发光狭缝分开，避免整片白光。
    for (const [u, w, r, col] of [
      [518, 3, 12, iron],
      [520.8, 2, 10, trim],
      [522.6, 1.8, 8, black],
    ])
      rod([u, 5, z], [u + w, 5, z], r, col, 14)
    lamp(524.5, 5, z, 1.5, 3.4, 10, signal)
    part(shoulder, 431, 54, s * 42, 104, 14, 29, enamel)
    box(422, 61, s * 42, 31, 2.5, 5, zinc)
    for (let j = 0; j < 3; j++) box(484 + j * 5, 0, 75.45 * s, 2, 45, 2.4, j ? iron : trim)
  }

  // 斜收的罩壳环绕中轴转台。支座、炮衣、液压筒和炮口箍套住既有阶梯炮管。
  if (k === 2) {
    for (let j = 0; j < 3; j++) {
      const x = 330 - 152 * j,
        y = 95 + 21 * j
      collar(x - 6, 67, 0, 49, y - 82, iron)
      collar(x - 6, y - 21, 0, 57, 6, trim)
      part(hood, x - 3, y + 5, 0, 137, 61, 118, coat)
      part(fairing, x - 5, y + 35, 0, 103, 14, 99, enamel)
      box(x - 10, y + 41, 0, 36, 4, 39, black)
      for (let i = 0; i < 4; i++) box(x - 22 + i * 8, y + 43, 0, 4, 2, 36, steel)
      for (const s of signs) {
        const z = 21 * s
        // 原有的后两座方梁作为联通下层的管线槽。新炮管绕耳轴上仰，避开前座。
        const theta = j ? 0.255 : 0.045
        const a = Math.cos(theta),
          b = Math.sin(theta)
        const q = new T.Quaternion().setFromAxisAngle(V(0, 0, 1), theta)
        const point = (d, v = 0) => [x + 39 + a * d - b * v, y + (j ? 25 : 8) + d * b + v * a, z]
        if (j) {
          part(hood, x + 84, y + 8, z, 81, 18, 23, iron)
          box(x + 80, y + 18, z, 16, 4, 21, trim)
          girder(point(-11, -4), point(30, -4), 24, 36, steel, hood)
        }
        for (const [dx, len, r, col] of [
          [-2, 28, 15, iron],
          [22, 6, 16.2, zinc],
          [27, 68, 10.8, steel],
          [56, 7, 11.6, iron],
          [77, 4, 11.9, trim],
          [92, 15, 12.6, iron],
          [106, 4, 9.6, black],
        ])
          rod(point(dx), point(dx + len), r, col, 12)
        rod(point(2, 12), point(62, 12), 2.6, zinc, 8)
        part(0, ...point(110), 1.5, 3, 10, signal, q)
        lamp(...point(110.8), 1.7, 2.2, 8, signal)
        box(x - 16, y + 8, 59 * s, 54, 21, 3, iron)
        for (let i = 0; i < 5; i++) box(x - 36 + 10 * i, y + 8, 61 * s, 5, 15, 2, steel)
      }
    }
  } else if (k === 3) {
    // 长弓与新月采用低矮的双轨护套，上方成对的接线盒通过护套联成一体。
    for (const s of signs) {
      const z = 86 * s
      part(shoulder, 370, 51, z, 291, 41, 48, coat)
      part(hood, 392, 68, z, 161, 15, 33, enamel)
      box(375, 76, z, 77, 4, 17, black)
      for (let i = 0; i < 7; i++) box(342 + i * 11, 78, z, 5, 3, 12, i < 2 ? trim : steel)
      for (const t of signs) {
        box(465, 46, z + t * 11, 189, 21, 6, iron)
        box(479, 55, z + t * 12, 154, 5, 6, zinc)
        lamp(480, 58, z + t * 11, 112, 2.1, 2, signal)
      }
      for (let i = 0; i < 4; i++) {
        part(hood, 458 + i * 30, 46, z, 13, 33, 35, i === 3 ? trim : steel)
        box(455 + i * 30, 63, z, 6, 2, 17, iron)
      }
      for (let i = 0; i < 3; i++) {
        const x = 84 + 76 * i
        part(fairing, x, 79, s * 31, 75, 26, 43, coat)
        box(x - 1, 91, s * 31, 29, 4, 24, iron)
        for (let t = 0; t < 4; t++) box(x - 11 + 7 * t, 93, s * 31, 3, 2.4, 22, t === 0 ? trim : steel)
      }
      rod([66, 79, s * 11], [256, 79, s * 11], 4, enamel)
    }
  } else if (k === 4) {
    // 海量小舰也能靠左右偏置的定向天线和信号处理舱辨认。馈源与支臂一同倾斜。
    const x = 114,
      z = us ? -12 : 14,
      R = us ? 74 : 86
    part(skirt, x, 88, z, 176, 44, 115, coat)
    for (const s of signs) {
      part(blister, x - 2, 83, z + s * 50, 111, 27, 29, steel)
      box(x - 21, 84, z + s * 64, 33, 13, 4, iron)
      lamp(x - 17, 85, z + s * 66, 18, 3, 2, signal)
      rod([x - 41, 83, z + s * 45], [x - 15, 116, z + s * 30], 2.9, trim)
    }
    collar(x, 107, z, 40, 7, black)
    collar(x, 113, z, 38, 4, trim)
    collar(x, 116, z, 29, 9, steel)
    rod([x, 134, z - 31], [x, 134, z + 31], 16, enamel, 12)
    const q = new T.Quaternion().setFromUnitVectors(Y, V(0.71, 0.72, us ? 0.33 : -0.33).normalize())
    const centre = V(x + 12, 150, z)
    const p = (a, b, d) => V(a, b, d).applyQuaternion(q).add(centre).toArray()
    part(reflector, ...centre, R, R, R, ivory, q)
    for (let i = 0; i < 8; i++) {
      const t = (i * Math.PI) / 4
      const rib = (r, height) => p(r * R * Math.sin(t), height * R, r * R * Math.cos(t))
      rod(rib(0, -0.044), rib(0.25, -0.01), 1.65, steel)
      rod(rib(0.25, -0.01), rib(0.44, 0.12), 1.65, steel)
      if (i % 2 === 0) rod(rib(0.424, 0.154), p(0, 0.432 * R, 0), 1.15, steel)
    }
    rod(p(0, 0.37 * R, 0), p(0, 0.47 * R, 0), 5, trim, 10)
    lamp(...p(0, 0.47 * R, 0), 4.2, 4.2, 4.2, signal)
    for (let j = 0; j < 2; j++) {
      const u = 244 + 78 * j
      part(hood, u, 80, 0, 73, 24, 104, enamel)
      for (const s of signs) {
        box(u - 5, 92, s * 21, 42, 4, 34, iron)
        for (let i = 0; i < 4; i++) box(u - 20 + 10 * i, 94, s * 21, 6, 3, 30, i === 3 ? trim : zinc)
      }
    }
  } else if (k === 5) {
    // 补给桁架沿每一根既有吊臂布置，包含卷筒、钢索、小车和磁力吊具。
    const booms = us ? [-304, -8, 288] : [-127, 168]
    const y = us ? 151 : 146.5,
      z0 = us ? 169 : 137,
      edge = us ? 242 : 255
    for (const s of signs) {
      for (const x of booms) {
        const p = (a, b, z) => [x + a, y + b, s * z]
        part(skirt, x, y + 11, z0 * s, 34, 30, 38, iron)
        rod(p(-19, 17, z0), p(19, 17, z0), 9, steel, 12)
        for (const t of signs) {
          rod(p(t * 12, 17, z0), p(t * 12, -3, edge - 8), 1.9, ivory)
          rod(p(t * 12, 17, z0), p(t * 12, -4, us ? 15 : 70), 1.9, ivory)
          rod(p(t * 10, -57, z0), p(t * 10, -11, edge - 24), 3.1, steel)
          rod(p(t * 12, -12, edge - 23), p(t * 12, -42, edge - 23), 1.25, iron)
          rod(p(t * 16, 17, z0), p(t * 20, 17, z0), 10, trim, 10)
          rod(p(t * 14, 17, z0), p(t * 15, 17, z0), 10.6, black, 10)
        }
        box(...p(0, -13, edge - 23), 34, 13, 19, steel)
        box(...p(0, -43, edge - 23), 30, 6, 17, iron)
        box(...p(0, -47, edge - 23), 22, 4, 12, trim)
        for (let i = 0; i < 4; i++) box(...p(0, 0, z0 + 12 + i * 14), us ? 22 : 36, 4, 6, black)
      }
      for (let j = 0; j < 5; j++) {
        const x = -305 + 149 * j
        for (const t of signs) {
          box(x + t * 49, -37, s * 199, 10, 99, 7, steel)
          box(x + t * 49, -64, s * 203, 11, 11, 4, trim)
        }
        box(x, -69, s * 200, 73, 31, 5, iron)
        for (let i = 0; i < 5; i++) box(x - 27 + 13 * i, -69, s * 203, 7, 26, 3, steel)
        if (us) {
          box(x, -8, s * 200, 75, 14, 5, black)
          lamp(x + 12, -8, s * 203, 37, 4.5, 3, signal)
        }
      }
    }
  }
  if (k === 1) {
    // 下层机库挑檐和结构肋将原来的通长灯带分成灯井；立柱与腹部冷板同轴。
    for (const s of signs) {
      for (let i = 0; i < 9; i++) {
        const x = -370 + i * 77
        part(hood, x, -22, s * 228, 65, 15, 18, steel)
        box(x, -46, s * 229, 60, 8, 12, iron)
        for (const t of signs) girder([x + t * 8, -42, s * 231], [x + t * 12, -26, s * 232], 3.6, 5, iron)
        box(x + 34, -28, s * 238, 8, 10, 3, trim)
      }
    }
  }

  if (us) {
    // 飞控岛的两侧斜甲围绕原有阵面，前倾窗下分列可拆卸导气板。
    const x = k < 2 ? -190 : k === 5 ? -174 : -88
    const z = k < 2 ? 148 : k === 2 ? -58 : 52,
      y = k < 2 ? 96 : 72
    part(skirt, x + 2, y + 25, z, 184, 61, 85, steel)
    part(hood, x + 6, y + 65, z, 163, 9, 101, coat)
    for (const s of signs) {
      part(fairing, x + 24, y + 18, z + s * 43, 109, 45, 21, enamel)
      box(x + 24, y + 28, z + s * 52, 39, 17, 4, black)
      for (let i = 0; i < 6; i++) {
        const u = x + 9 + i * 6
        girder([u - 1, y + 21, z + s * 54], [u + 2, y + 35, z + s * 54], 2.65, 3.2, zinc)
      }
      girder([x - 65, y - 1, z + s * 44], [x - 53, y + 62, z + s * 44], 9, 11, coat, hood)
      box(x - 54, y + 54, z + s * 49, 11, 6, 3, trim)
      for (let i = 0; i < 4; i++) box(x - 37 + i * 30, y + 76, z + s * 46, 2, 17, 3, iron)
      rod([x - 64, y + 65, z + s * 39], [x - 69, y + 15, z + s * 23], 1.6, trim)
    }
    if (k < 2) {
      const start = k === 0 ? 75 : -123,
        count = k === 0 ? 3 : 5
      const pitch = (343 - start) / count
      for (let i = 0; i < count; i++) {
        const u = start + pitch * (i + 0.5)
        part(hood, u, 78, 0, pitch - 3, 21, 119, i % 2 ? coat : steel)
        box(u - 5, 88, 0, pitch * 0.6, 4, 73, iron)
        for (const s of signs) {
          box(u - 5, 90, s * 21, pitch * 0.4, 3, 26, black)
          for (let j = 0; j < 4; j++)
            box(u - 17 + 8 * j, 92, s * 21, 3.8, 2.6, 24, i === 0 && j === 0 ? trim : zinc)
          lamp(u - 8, 88, s * 39, 14, 2.7, 2.8, signal)
        }
      }
      // 沿跑道内缘嵌入折叠偏流板、固定销和等待线。飞行面最高点低于收放轮组。
      for (const s of signs) {
        for (let i = 0; i < 8; i++) {
          const u = -76 + i * 64
          box(u, 95, s * 81, 48, 2.4, 5, steel)
          lamp(u + 14, 96.5, s * 81, 8, 1.5, 3, i > 5 ? amber : signal)
        }
        const p = (u, d) => [u, 96, s * (134 + d)]
        for (const t of signs) {
          box(...p(-72, 28 * t), 10, 2.4, 19, zinc)
          for (let j = 0; j < 5; j++)
            girder(
              [-99 + j * 7, 96.1, s * (134 + 32 * t)],
              [-92 + j * 7, 96.1, s * (134 + 38 * t)],
              1.4,
              3.1,
              trim,
            )
        }
      }
      if (k === 0) {
        // 舰队指挥舱前方的梯形鼻台与两块分列的搜索阵面。
        part(skirt, 65, 107, 0, 149, 70, 128, steel)
        part(fairing, 48, 145, 0, 147, 26, 109, coat)
        part(hood, -41, 158, 0, 84, 22, 109, iron)
        for (const s of signs) {
          const z = s * 64
          girder([18, 132, z * 1.27], [87, 132, z], 10, 15, enamel, hood)
          girder([-60, 138, z * 0.86], [74, 124, z], 7, 9, trim)
          box(31, 155, 23 * s, 48, 8, 33, iron)
          for (let j = 0; j < 5; j++) box(14 + j * 8, 159, 23 * s, 4, 4, 29, zinc)
          girder([-150, 120, z * 1.17], [-106, 198, z * 0.81], 7, 10, coat)
          box(-92, 155, z * 0.95, 92, 14, 9, steel)
          for (let j = 0; j < 7; j++) box(-130 + j * 12, 155, z * 1.02, 6, 10, 3, j === 2 ? trim : iron)
        }
        box(107, 121, 0, 16, 25, 89, iron)
        for (let j = -4; j <= 4; j++) box(115, 121, j * 9, 2.6, 19, 6.3, j % 3 === 0 ? trim : zinc)
        // 外翼下的拱形龙骨从两处承力梁向首尾收束，沟槽内保留散热肋。
        for (const s of signs) {
          const c = s < 0 ? 1 : Math.cos(-0.106),
            a = s < 0 ? 0 : Math.sin(-0.106)
          const p = (u, y, d = 0) => [
            (s < 0 ? 53 : -22) + u * c + d * a,
            y,
            (s < 0 ? -339 : 354) - u * a + d * c,
          ]
          for (const t of signs) {
            girder(p(-350, 9, t * 28), p(365, 9, t * 28), 26, 19, iron, shoulder)
            girder(p(-220, 2, t * 26), p(195, 2, t * 26), 16, 20, coat, hood)
          }
          for (let i = 0; i < 8; i++) {
            const u = -318 + i * 91.2
            girder(p(u - 34, 18, s * 58), p(u + 34, 18, s * 58), 8, 4, zinc, hood)
            girder(p(u - 30, 17, s * 58), p(u - 19, 17, s * 58), 11, 5, trim)
            girder(p(u, 5, -37), p(u, 5, 37), 8, 11, steel)
          }
        }
      }
    } else if (k < 5) {
      // 护航舰有长度不同的外挑短坞，梯形下缘嵌入既有尾段。
      const length = [0, 0, 372, 266, 203][k]
      for (const s of signs) {
        part(shoulder, -431 + length * 0.5, 31, s * 146, length, 46, 58, steel)
        box(-431 + length * 0.5, 62, s * 175, length - 8, 21, 6, iron)
        const count = 10 - k
        for (let i = 0; i < count; i++) {
          const u = -431 + ((i + 0.5) * length) / count
          girder([u - 5, 41, 171 * s], [u + 4, 76, 180 * s], 6, 6, coat)
          lamp(u - 10, 63, s * 178, 10, 3, 1.8, i ? signal : amber)
        }
        part(fairing, 312, 92, s * 107, 157, 26, 40, enamel)
        box(301, 104, s * 107, 67, 3, 17, iron)
        for (let j = 0; j < 6; j++) box(276 + j * 10, 106, s * 107, 5, 2.6, 15, j === 5 ? trim : zinc)
      }
    }
  } else {
    // 桥翼两端的斜扶壁直接连接观测舱；纵向框架收束至桥楼下缘。
    function bridge(x, top, z, f, span, base) {
      const H = top - base - 31,
        a = x + 24 * f
      part(skirt, x, base + H * 0.46, z, 168, H, 90, steel)
      for (const s of signs) {
        const p = (u, v, d) => [x + u * f, base + v, z + d * s]
        girder(p(17, 9, 35), p(66, H, span * 0.42), 15, 13, coat, hood)
        girder(p(-45, 5, 36), p(-22, H, span * 0.375), 9, 12, zinc)
        rod(p(29, 8, 39), p(73, H - 1, span * 0.44), 1.75, trim)
        rod(p(-34, 14, 43), p(50, H - 6, span * 0.39), 1.6, iron)
        const height = Math.min(42, H * 0.6)
        const at = base + H * 0.455
        box(x - 3, at, z + s * 45, 61, height, 7, iron)
        for (let j = 0; j < 6; j++)
          box(x - 27 + j * 9.5, at, z + s * 49, 4.6, height - 5, 3, j === 1 ? trim : steel)
        for (let t = 0; t < 5; t++)
          box(a - 55 + t * 27, top - 13, z + s * (span / 2 + 1), 2.5, 26, 3, steel)
      }
      part(hood, x + 33 * f, top - 38, z, 123, 13, span * 0.82, enamel)
      if (k !== 0) {
        const station = x - 45 * f
        box(station, top - 12, z, 4, 18, 0.62 * span, steel)
        box(station - 2 * f, top - 12, z, 3, 14, 0.54 * span, iron)
        for (let j = -2; j <= 2; j++)
          lamp(station - 4 * f, top - 12, z + j * 0.098 * span, 2, 5, 0.064 * span, j ? signal : amber)
      }
    }
    if (k === 0) {
      bridge(-21, 287, 0, 1, 162, 145)
      // 三座指挥岛之间用带观察窗的拱廊衔接，廊下空间可见，天线座错开中轴。
      for (const s of signs) {
        const z = s * 127
        girder([-236, 233, z], [-47, 224, 0], 21, 28, steel, hood)
        girder([-244, 247, z], [-46, 238, 0], 7, 34, trim, hood)
        girder([-244, 213, z], [-67, 218, 0], 4.6, 32, iron)
        for (let j = 0; j < 8; j++) {
          const t = 0.14 + 0.082 * j
          const x = -244 + t * 198,
            v = z * (1 - t)
          const point = (u, b, d) => [x + u * 0.841 - d * s * 0.54, b, v + u * s * 0.54 + d * 0.841]
          girder(point(-8, 229 - 6 * t, -15), point(8, 229 - 6 * t, -15), 11, 4, iron)
          girder(point(-7, 229 - 6 * t, -17), point(7, 229 - 6 * t, -17), 4, 2.2, j === 1 ? trim : zinc)
          girder(point(2, 216 + 4 * t, -16), point(2, 246 - 8 * t, -16), 3, 5, coat)
        }
        for (const t of signs) {
          girder([-246 + t * 86, 92, z], [-246 + t * 44, 255, z], 15, 71, steel, hood)
          rod([-246 + t * 68, 106, z + s * 36], [-246 + t * 44, 252, z + s * 36], 3, trim)
          // 挑出的翼桥正面有一条齐平的维修带，分别与每层的窗下托梁相接。
          for (let j = 0; j < 4; j++) {
            const y = 134 + j * 32
            const xc = -246 + t * (94 - ((y - 92) * 42) / 163)
            box(xc, y, z, 6, 22, 46, iron)
            box(xc + 3 * t, y, z, 3, 17, 40, enamel)
            for (let b = -1; b < 2; b++) box(xc + t * 5, y + 5 * b, z, 2.7, 2, 32, b ? zinc : trim)
            box(-246 + t * (61 - j * 6), y, z + s * 41, 6, 17, 9, zinc)
          }
        }
        // 金色檐条之间加竖向分舱桁和窄窗框，避开外部炮座。
        for (let j = 0; j < 11; j++) {
          const x = -374 + 53.27 * j
          for (const dx of [12, 24]) box(x + dx, 14, 204 * s, 3.3, 95, 3.3, iron)
          girder([x - 2, -33, 204 * s], [x + 1, 65, 204 * s], 7, 9, steel)
          box(x, 57, 209 * s, 7, 11, 3, trim)
        }
        for (let j = 2; j < 5; j++) {
          const x = -317 + j * 121
          part(fairing, x, 92, s * 139, 114, 28, 83, j % 2 ? enamel : steel)
          box(x - 6, 105, s * 139, 44, 4, 47, iron)
          for (let t = 0; t < 5; t++) box(x - 22 + t * 8, 107, s * 139, 4, 2.5, 42, t ? zinc : trim)
        }
      }
      part(fairing, -398, 176, 0, 156, 30, 214, enamel)
      collar(-405, 188, 0, 47, 7, iron)
      collar(-405, 194, 0, 42, 4, trim)
      collar(-405, 197, 0, 38, 5, steel)
      part(blister, -405, 203, 0, 62, 28, 62, coat)
      for (const s of signs) {
        part(shoulder, -412, 180, s * 89, 119, 21, 47, steel)
        for (let t = -3; t <= 3; t++) box(-419 + 8 * t, 190, s * 89, 4, 3, 28, t ? zinc : trim)
      }
    } else if (k === 1) {
      bridge(123, 269, 151, 1, 106, 137)
      bridge(-190, 239, 151, -1, 120, 137)
      for (let j = 0; j < 10; j++) {
        const x = -408 + j * 71
        for (const s of signs) {
          const z = -116 + s * 56
          box(x, 137, z, 47, 2, 6, steel)
          lamp(x - 15, 138, z, 7, 1.5, 4, j === 9 ? amber : signal)
        }
      }
      // 舰艏的滑跃轨道前缘，下部罩壳托住外伸段；最外支点仍在舰体内。
      part(shoulder, 404, 70, -116, 218, 51, 134, enamel)
      for (const s of signs) {
        const z = -116 + 54 * s
        girder([369, 42, -53], [487, 87, z], 12, 21, coat)
        girder([379, 44, -53], [454, 87, z], 7, 11, trim)
      }
    } else {
      bridge(k === 5 ? -283 : -138, [0, 0, 233, 200, 169, 208][k], 0, 1, k === 2 ? 202 : 136, 67)
      if (k !== 5)
        for (const s of signs) {
          // 三型护航舰的竖向鳍片逐艘缩短，以箍圈和陶瓷顶罩区分进排口。
          for (let j = 0; j < 6 - k; j++) {
            const x = -303 + 49 * j,
              top = 187 - 23 * j,
              z = s * 121
            part(hood, x, top - 15, z, 35, 14, 51, trim)
            part(fairing, x, top, z, 47, 23, 49, coat)
            box(x - 1, top + 10, z, 18, 4, 31, black)
            for (let t = 0; t < 5; t++) box(x - 1, top + 12, z + (t - 2) * 5, 16, 2.4, 2.5, steel)
            for (let t = 0; t < 3; t++) box(x, top - 31 - t * 9, z + s * 22, 19, 3, 3, t ? steel : trim)
          }
          const len = [0, 0, 515, 392, 258][k]
          for (let j = 0; j < 11; j++) {
            const x = -367 + 0.03 * len + (0.94 * len * (j + 0.31)) / 11
            box(x, 23, s * 162, 3.8, 37, 4, iron)
            girder([x - 6, 1, s * 159], [x + 4, 14, s * 161], 3.2, 5, zinc)
          }
        }
    }
  }
}

