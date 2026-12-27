// 以千分之一舰长为单位。各段按局部 +X 放样，相邻曲面共用经线，
// 折角在横截面转角处保留独立法线。所有零件都可由舰库导出器重新组装。
import * as T from 'three/webgpu'

const sides = [-1, 1],
  tau = Math.PI * 2
const carbon = 0x131c27,
  steel = 0x4a5b69,
  ti = 0x91a4b1,
  bright = 0xd5dfe1
const red = 0x912422,
  gold = 0xda9843,
  rust = 0x945038,
  copper = 0xd68040
const ivory = 0xcab897,
  teal = 0x256866,
  pearl = 0xe9f2ed
const vec = (a, b, c) => new T.Vector3(a, b, c)
const v = (p) => vec(...p).multiplyScalar(0.001)
const rot = (yaw, pitch, roll) => new T.Quaternion().setFromEuler(new T.Euler(roll, yaw, pitch, 'YZX'))

// [纵向站位，半高，半宽，竖向偏移]。艏盾、鱼鳞瓦、撞角、镰翼和整流罩。
// 同一母型沿左右两舷成对装配，保持小尺寸舰种的顶点预算。
const forms = [
  [
    [-0.5, 0.32, 0.36, 0.03],
    [-0.35, 0.47, 0.49, 0.04],
    [0.03, 0.5, 0.5, 0],
    [0.31, 0.34, 0.38, -0.08],
    [0.49, 0.15, 0.158, -0.18],
    [0.5, 0.122, 0.147, -0.18],
  ],
  [
    [-0.5, 0.35, 0.31, -0.03],
    [-0.46, 0.5, 0.45, 0],
    [-0.34, 0.5, 0.5, 0],
    [0.05, 0.4, 0.47, 0.015],
    [0.4, 0.23, 0.29, 0.04],
    [0.5, 0.165, 0.16, 0.05],
  ],
  [
    [-0.5, 0.26, 0.32, 0],
    [-0.29, 0.46, 0.484, 0.02],
    [0.035, 0.5, 0.5, 0.02],
    [0.4, 0.37, 0.238, 0.135],
    [0.5, 0.24, 0.17, 0.17],
  ],
  [
    [-0.5, 0.31, 0.32, -0.03],
    [-0.29, 0.486, 0.468, 0],
    [-0.078, 0.5, 0.5, 0],
    [0.14, 0.436, 0.415, -0.02],
    [0.33, 0.28, 0.243, -0.047],
    [0.46, 0.114, 0.088, -0.055],
    [0.5, 0.052, 0.047, -0.055],
  ],
  [
    [-0.5, 0.22, 0.28, -0.1],
    [-0.42, 0.41, 0.413, -0.045],
    [-0.31, 0.5, 0.485, 0],
    [-0.07, 0.5, 0.5, 0],
    [0.19, 0.425, 0.428, -0.03],
    [0.4, 0.227, 0.238, -0.112],
    [0.5, 0.094, 0.095, -0.159],
  ],
  [
    [-0.5, 0.32, 0.38, 0],
    [-0.443, 0.5, 0.48, 0],
    [0.419, 0.44, 0.46, 0],
    [0.5, 0.26, 0.34, 0],
  ],
]
function fairing(stations, small) {
  // 检修栅片与夹扣的外形较小，采用四道截面、八个折角。
  const perimeter = small
    ? [
        [1, 0.52],
        [0.48, 1],
        [-0.48, 1],
        [-1, 0.52],
        [-1, -0.52],
        [-0.48, -1],
        [0.48, -1],
        [1, -0.52],
      ]
    : [
        [1, 0.51],
        [0.78, 0.8],
        [0.44, 1],
        [-0.47, 1],
        [-0.85, 0.73],
        [-1, 0.46],
        [-1, -0.46],
        [-0.85, -0.73],
        [-0.47, -1],
        [0.44, -1],
        [0.78, -0.8],
        [1, -0.51],
      ]
  const points = [],
    ix = []
  function push(station, i) {
    const [x, h, w, y] = station,
      [a, b] = perimeter[i]
    points.push(x, y + h * a, w * b)
  }
  for (let i = 0; i < perimeter.length; i++) {
    const next = (i + 1) % perimeter.length
    for (let j = 0; j < stations.length; j++) {
      const k = points.length / 3
      push(stations[j], i)
      push(stations[j], next)
      if (j) ix.push(k - 2, k - 1, k, k, k - 1, k + 1)
    }
  }
  for (let cap = 0; cap < 2; cap++) {
    const station = cap ? stations.at(-1) : stations[0]
    const start = points.length / 3
    points.push(station[0], station[3], 0)
    for (let i = 0; i < perimeter.length; i++) {
      push(station, i)
      const a = start + 1 + i,
        b = start + 1 + ((i + 1) % perimeter.length)
      ix.push(start, cap ? a : b, cap ? b : a)
    }
  }
  const g = new T.BufferGeometry()
  g.setAttribute('position', new T.Float32BufferAttribute(points, 3))
  g.setIndex(ix)
  g.computeVertexNormals()
  return g
}
export function eastPrimitive(id) {
  if (id === 1010 || id === 1011) {
    // 中空喷管。圆环背面也封闭，外壁和内壁按相反绕序生成。
    const profile =
      id === 1010
        ? [
            [0.984, 0.43],
            [0.911, 0.15],
            [0.954, -0.065],
            [0.979, -0.188],
            [0.913, -0.24],
            [0.682, -0.234],
            [0.589, 0.015],
            [0.685, 0.42],
            [0.984, 0.43],
          ]
        : [
            [0.59, 0.136],
            [0.585, -0.11],
            [0.511, -0.134],
            [0.476, -0.035],
            [0.35, -0.035],
            [0.298, -0.18],
            [0.207, -0.143],
            [0.19, 0.136],
            [0.59, 0.136],
          ]
    return new T.LatheGeometry(
      profile.reverse().map(([r, x]) => new T.Vector2(r, x)),
      32,
    ).rotateZ(-Math.PI / 2)
  }
  return fairing(forms[id - 1000], id === 1005)
}

function fittings(kit) {
  const panel = (id, p, scale, c, yaw = 0, pitch = 0, roll = 0) =>
    kit.add(1000 + id, v(p), rot(yaw, pitch, roll), v(scale), c)
  const tube = (a, b, r, c, n = 8) =>
    kit.tube(
      a.map((u) => u * 0.001),
      b.map((u) => u * 0.001),
      0.001 * r,
      c,
      n,
    )
  const box = (x, y, z, w, h, d, c) =>
    kit.box(x * 0.001, y * 0.001, z * 0.001, w * 0.001, h * 0.001, d * 0.001, c)
  const light = (x, y, z, w, h, d, c) =>
    kit.lamp(x * 0.001, y * 0.001, z * 0.001, w * 0.001, h * 0.001, d * 0.001, c)
  const ring = (p, r, c, angle = 0) =>
    kit.add(
      r < 24 ? -14 : -20,
      v(p),
      rot(Math.PI / 2, 0, 0).premultiply(rot(0, angle, 0)),
      v([2 * r, 2 * r, 1.4 * r]),
      c,
    )
  function nozzle(x, y, z, r, tint, signal) {
    panel(10, [x, y, z], [r, r, r], steel)
    panel(11, [x, y, z], [r, r, r], carbon)
    ring([x - r * 0.157, y, z], 0.885 * r, tint)
    ring([x - r * 0.16, y, z], 0.308 * r, ti)
    const point = (a, u, k) => [x + r * u, y + Math.cos(a) * r * k, z + Math.sin(a) * r * k]
    for (let i = 0; i < 12; i++) {
      const a = (tau * i) / 12
      tube(point(a, 0.32, 0.96), point(a, -0.12, 0.972), 0.042 * r, i % 3 ? ti : tint, 5)
      tube(point(a, -0.121, 0.557), point(a + 0.088, -0.097, 0.339), 0.037 * r, i % 2 ? steel : tint, 5)
      if (i % 2 === 0) tube(point(a, -0.081, 0.531), point(a, -0.138, 0.772), 0.043 * r, steel, 5)
    }
    // 小口径红色副喷管补充轴心白炽区。
    if (signal)
      kit.add(
        16,
        v([x - r * 0.049, y, z]),
        rot(0, Math.PI / 2, 0),
        v([0.29 * r, 0.15 * r, 0.29 * r]),
        signal,
        true,
      )
  }
  return { panel, box, light, tube, ring, nozzle }
}

function kunlun(k, { panel, box, light, tube, ring, nozzle }) {
  const flank = k === 4 ? 108 : 120,
    stern = [165, 108, 142, 116, 94, 125][k]
  // 双层刃形舰艏，装甲只遮住舱门的上下缘，垂直缝里留有接驳导轨和识别灯。
  const length = [167, 130, 144, 156, 129, 112][k]
  for (const s of sides) {
    const y = s > 0 ? 57 : -61
    panel(0, [492 - length * 0.175, y, 0], [length, 65, 172], s > 0 ? bright : red, 0, 0, s > 0 ? 0 : Math.PI)
    panel(1, [482, y + s * 27, 0], [104, 22, 62], s > 0 ? red : steel, 0, -s * 0.127)
    // 锁紧楔和两组供能格栅填平空白端面，合页沿两侧高于舱口。
    panel(1, [501, 2, s * 43], [54, 121, 29], steel)
    panel(5, [507, 3, s * 43], [34, 54, 24], carbon)
    for (let i = 0; i < 4; i++) box(524, -14 + i * 11, s * 43, 5, 5, 17, i === 0 ? gold : ti)
    box(494, 0, s * 89, 9, 63, 12, steel)
    for (let i = 0; i < 5; i++) box(499, -23 + i * 11, s * 89, 6, 5, 10, ti)
    for (let j = 0; j < 3; j++)
      panel(5, [459 + 10 * j, y + s * (33 - 1.3 * j), 0], [6, 11, 32], j === 0 ? gold : carbon, 0, -0.13 * s)
    box(496, 0, s * 24, 17, 87, 6, steel)
    box(505.2, 1, s * 24, 3, 64, 3.8, gold)
    for (let j = 0; j < 3; j++) box(505, -25 + j * 25, s * 24, 5, 4, 9, carbon)
    // 外肩护甲，下缘折回舷板。大舰加宽，给七星灯留下净空。
    const wide = k === 0,
      z = wide ? 209 : flank + 19
    const x = wide ? 220 : 231,
      w = wide ? 91 : 59
    panel(1, [x, 2, s * z], [222, 86, w], red, s * 0.299)
    panel(0, [x - 15, 38, s * (z + 4)], [171, 33, w * 0.87], bright, s * 0.299, -0.093)
    panel(5, [x - 39, 3, s * (z + w * 0.52 + 12)], [99, 35, 18], carbon, s * 0.33, -0.072)
    const edge = (u) => [x + u, 14 - 0.082 * u, s * (z + w * 0.515 + 8 - 0.343 * u)]
    tube(edge(-77), edge(-1), 2.5, gold)
    for (let j = 0; j < 6; j++) {
      const [a, b, c] = edge(-70 + 12 * j)
      panel(5, [a, b - 15, c], [7, 21, 12], j === 0 ? gold : ti, s * 0.3, -0.223)
    }
    // 高艉后掠护罩与垂直热栅。天山级让出整条跑道。
    if (k !== 1) {
      panel(1, [-321, stern + 8, s * flank], [235, 39, 94], red)
      panel(1, [-323, stern + 23, s * flank], [211, 17, 49], bright)
      box(-323, stern + 29, s * flank, 117, 8, 25, carbon)
      for (let j = 0; j < 8; j++) box(-370 + j * 13.4, stern + 33, s * flank, 8.2, 3.4, 24, j === 0 ? gold : ti)
      const level = stern - 29
      panel(5, [-412, level, s * flank], [34, 62, 78], steel)
      box(-429, level, s * flank, 5, 36, 46, carbon)
      for (let j = 0; j < 5; j++) box(-432, level - 14 + j * 7, s * flank, 4, 3.4, 43, j === 2 ? gold : ti)
      for (let j = 0; j < 3; j++) {
        const a = -360 + j * 48
        tube([a, stern - 34, s * (flank + 42)], [a + 9, stern - 1, s * (flank + 39)], 3.2, carbon)
        tube([a + 9, stern - 1, s * (flank + 39)], [a + 10, stern + 13, s * (flank + 35)], 2.2, gold)
      }
    }
    if (k === 0) {
      nozzle(-380, 0, s * 191, 41, gold, 0xffefc4)
      // 鱼鳞每片由肩梁固定，两根斜拉杆和带铆接耳的滑座贴在暗面。
      for (let j = 0; j < 4; j++) {
        const a = -288 + j * 110,
          b = 90 - j * 11
        panel(1, [a - 8, b + 36, s * 202], [144, 35, 79], j === 3 ? gold : bright, s * 0.092, -0.085)
        box(a - 18, b + 53, s * 203, 57, 10, 41, steel)
        for (let r = 0; r < 5; r++)
          box(a - 38 + r * 10, b + 60 - r * 0.85, s * 203, 6, 4.4, 39, r === 0 ? gold : ti)
        const anchor = [a - 61, b - 16, s * 243]
        tube(anchor, [a - 76, b - 39, s * 225], 3.8, ti)
        tube(anchor, [a - 10, b - 21, s * 225], 3.6, steel)
        for (const t of sides) tube([a - 61, b + t * 11, s * 245], [a - 61, b + t * 11, s * 250], 4.7, carbon)
      }
      for (let a = -239; a <= 78; a += 105) {
        tube([a, -42, s * 238], [a + 4, 25, s * 238], 2.3, steel)
        box(a, 0, s * 238, 8, 17, 6, gold)
      }
      for (let u of [-1, 1]) box(-107, u * 25 - 10, s * 237, 427, 2.2, 4, steel)
      for (let i = 0; i < 2; i++) {
        const a = 377 + 56 * i
        panel(5, [a, 104, s * 73], [48, 26, 32], i ? steel : ti)
        for (let j = 0; j < 3; j++) box(a - 10 + j * 10, 116, s * 73, 4, 4, 24, carbon)
      }
    } else if (k === 2) {
      for (let j = 0; j < 3; j++) {
        const a = -136 + j * 119
        for (const t of sides) box(a, 46 + 19 * t, s * 183, 76, 6, 7, ti)
        panel(1, [a, 89, s * 151], [112, 17, 53], bright)
        box(a, 46, s * 184, 5, 43, 6, gold)
      }
    } else if (k === 4) {
      nozzle(-461, -17, s * 217, 30, gold)
    }
    if (k !== 1 && k !== 2 && k !== 0) {
      for (let i = 0; i < 4; i++) {
        const a = -187 + i * 95
        panel(1, [a, 67, s * flank], [148, 55, 86], i === 2 ? red : bright)
        panel(1, [a, 86, s * flank], [132, 21, 51], i === 2 ? gold : steel)
        const t = flank + 39
        tube([a - 48, 56, s * t], [a - 47, 77, s * t], 3.8, gold)
        box(a - 27, 65, s * t, 27, 12, 5, carbon)
        light(a - 29, 65, s * (t + 3), 16, 4, 2, 0xffda8b)
      }
    }
  }
}

function polar(k, { panel, box, light, tube, ring, nozzle }) {
  // 斜筒沿同一轴线放样。压环、外锁和深色陶瓷端盖沿该轴错开，保留筒间净空。
  const count = [4, 3, 4, 3, 2, 2][k],
    abscissa = k === 0 ? 271 : 222
  const cs = Math.cos(0.64),
    sn = Math.sin(0.64)
  panel(2, [462, -49, 0], [177, 79, 145], rust)
  panel(2, [470, 35, 0], [138, 51, 140], ivory, 0, -0.22)
  panel(1, [462, 55, 0], [123, 30, 65], steel, 0, -0.11)
  for (let j = 0; j < 7; j++)
    panel(5, [425 + j * 10, 75 - j * 1.61, 0], [6, 13, 42], j === 0 ? copper : ti, 0, -0.16)
  panel(5, [510, -1, 0], [57, 52, 106], steel)
  box(539, 0, 0, 7, 27, 74, carbon)
  for (let j = -4; j <= 4; j++) box(543, 0, 8.4 * j, 7, 24, 3.7, j % 4 === 0 ? copper : ti)
  for (const s of sides) {
    const z = s * (k === 0 ? 194 : 154)
    // 锥口两侧增加有防护罩的对接导引灯和启闭锁柱。
    tube([510, 0, 41 * s], [540, 0, 41 * s], 10.2, copper, 12)
    tube([536, 0, 41 * s], [543, 0, 41 * s], 8.3, carbon, 12)
    light(543, 0, 41 * s, 3, 8, 8, 0xffefab)
    tube([493, 38, 50 * s], [501, -34, 50 * s], 8, rust)
    tube([495, 20, 50 * s], [499, -16, 50 * s], 10, ti)
    ring([508, 0, 41 * s], 13, copper)
    for (let j = 0; j < count; j++) {
      const x = abscissa - 112 * j
      const p = (u, r = 0, a = 0) => [
        x + cs * u - sn * r * Math.cos(a),
        127 + sn * u + cs * r * Math.cos(a),
        z + r * Math.sin(a),
      ]
      tube(p(74), p(78.5), 23, steel, 16)
      tube(p(78.4), p(80), 18.4, carbon, 16)
      ring(p(79.2), 18, copper, 0.64)
      tube(p(79), p(81), 7.5, ti, 10)
      tube(p(80), p(82), 4, 0x392a1d, 8)
      for (let l = 0; l < 6; l++) {
        const a = (tau * l) / 6
        tube(p(-23, 34, a), p(54, 34, a), 2.42, l % 3 === 1 ? copper : steel, 5)
      }
      const pivot = [x - 7, 92, z + s * 20]
      tube(pivot, p(23, 31, (s * Math.PI) / 2), 5, carbon)
      tube(pivot, [x - 7, 92, z + s * 34], 6.8, copper)
    }
    // 主驱动舱上下的泵、导热管和环向卡箍。
    const big = k === 0,
      y = big ? 152 : 55,
      offset = big ? 194 : 120
    const radius = big ? 69.5 : k === 5 ? 56.5 : 50.5
    const pipe = (x, a, w = 1) => [x, y + w * radius * Math.cos(a), s * (offset + w * radius * Math.sin(a))]
    const runs = big ? 3 : 2
    for (let j = 0; j < runs; j++) {
      const a = big ? -411 + 74 * j : -402 + (475 * j) / 3
      const b = a + (big ? 74 : 475 / 3)
      for (let r = 0; r < 3; r++) {
        const u = 0.16 + r * 0.34
        tube(pipe(a + 5, u), pipe(a + 16, u, 1.12), 2.8, ti)
        tube(pipe(a + 16, u, 1.12), pipe(b - 17, u, 1.12), 2.8, r === 0 ? copper : ti)
        tube(pipe(b - 17, u, 1.12), pipe(b - 6, u), 2.8, steel)
      }
      panel(5, pipe((a + b) / 2, 0.52, 1.035), [(b - a) * 0.36, 24, radius * 0.86], steel, 0, 0, s * 0.52)
      tube(pipe((a + b) / 2, 0.52, 1.13), pipe((a + b) / 2, 0.52, 1.236), 9.2, copper)
      tube(pipe((a + b) / 2, 0.52, 1.226), pipe((a + b) / 2, 0.52, 1.257), 6.3, carbon)
    }
    if (big) {
      nozzle(-493, y, s * offset, 68, copper)
      panel(5, [-280, 45, s * 199], [203, 34, 39], steel)
      for (let j = 0; j < 4; j++) {
        const x = -360 + j * 53
        tube([x, 106, s * 236], [x + 14, 43, s * 207], 6.2, ti)
        tube([x, 106, s * 236], [x + 4, 88, s * 228], 8, copper)
      }
      for (let i = 0; i < 3; i++) panel(5, [-376 + i * 74, 152, s * 273], [9, 37, 7], copper)
      // 两面检修板接到侧推舱前盖。
      for (let j = 0; j < 2; j++) {
        const y = 152 + j * 43 - 22
        panel(5, [-126, y, s * 194], [26, 34, 76], steel)
        box(-112, y, s * 194, 7, 27, 53, carbon)
        for (let q = 0; q < 5; q++) box(-108, y, s * (174 + 10 * q), 6, 22, 6, q === 0 ? copper : ti)
      }
    }
    if (k !== 1 && k !== 5) {
      // 下层储能舱由回路冷却。回路从后盖折向联结座。
      const h = big ? -62 : -52
      for (let i = 0; i < 3; i++) {
        const a = -402 + (607 * i) / 3
        const b = a + 607 / 3
        const p = (x, w) => [x, h - 24, s * (120 + w)]
        tube(p(a + 4, 41), p(a + 17, 54), 4, steel)
        tube(p(a + 17, 54), p(b - 17, 54), 4.1, copper)
        tube(p(b - 17, 54), p(b - 4, 41), 4, steel)
        panel(5, p(a + 99, 49), [54, 28, 21], steel, 0, 0, -s * 0.43)
        box(a + 99, h - 24, s * 179, 21, 7, 5, ivory)
      }
    }
    // 下置主推进筒前端的轴承盖。
    const nose = [240, -55, s * 120]
    for (let [x, d, r, c] of [
      [29, 6, 28, steel],
      [34, 4, 21, copper],
      [37, 5, 17, carbon],
      [41, 4, 8, ti],
    ]) {
      tube([nose[0] + x, nose[1], nose[2]], [nose[0] + x + d, nose[1], nose[2]], r, c, 12)
    }
    for (let i = 0; i < 3; i++)
      panel(2, [377 + 35 * i, 53, s * 49], [42, 24, 33], i === 0 ? copper : steel, 0, -0.09)
  }
}

function dawn(k, { panel, box, light, tube, ring, nozzle }) {
  const sweep = [98, 122, 94, 81, 64, 105][k]
  const reach = [203, 172, 196, 224, 192, 168][k]
  const tint = [0x30569f, pearl, 0xd54541]
  for (const s of sides) {
    // 分叉舰艏的两半均收尖，中央保留贯通间隙。成列光学测距器夹在内缘。
    panel(3, [478, 7, s * 101], [reach, 80, 62], pearl, 0, -0.084)
    panel(3, [478, -27, s * 101], [reach * 0.86, 58, 65], steel, 0, 0.09)
    panel(3, [462, 42, s * 101], [reach * 0.92, 31, 47], teal, 0, -0.133)
    panel(3, [461, 52, s * 101], [reach * 0.72, 18, 25], ti, 0, -0.134)
    tube([480, 16, s * 73], [526, 4, s * 87], 3.1, teal)
    tube([480, 16, s * 73], [507, 9, s * 81], 1.69, ti)
    for (let i = 0; i < 3; i++) {
      const x = 402 + i * 10
      panel(5, [x, 62 - i * 1.35, s * 100], [8, 11, 45], tint[i], 0, -0.134)
    }
    panel(5, [493, -3, s * 131], [55, 25, 8], teal, 0, -0.025)
    for (let j = 0; j < 5; j++) box(475 + j * 8, -3, s * 135, 4, 16, 4, j === 4 ? ti : carbon)
    for (let i = 0; i < 2; i++) {
      const z = s * (84 + 32 * i)
      tube([502, -10, z], [534, -11, z], 8, carbon, 10)
      tube([531, -11, z], [536, -11, z], 6.4, ti, 10)
      light(536, -11, z, 2, 6, 6, 0x8affef)
    }
    // 鳍状侧翼由起伏的弦梁串接。旗舰上层跟随更大的横向弧度，下层藏于翼间。
    const fin = k === 0
    const stem = fin ? 143 : 129,
      width = fin ? 167 : sweep,
      step = fin ? 95 : 110
    const angle = fin ? 0.316 : 0.29
    const path = (t, h, w) => [
      (fin ? 174 : 150) - t * step,
      (fin ? 36 + 13 * t : 15) + h,
      s * (stem + Math.sin(angle * t) * width + w),
    ]
    for (let i = 0; i < 6; i++) {
      const yaw = s * Math.atan((width * angle * Math.cos(angle * i)) / step)
      const pitch = fin ? -0.13 : -0.045
      const end = i === 0 || i === 5
      panel(4, path(i, 32, 3), [157, 45, 73], fin ? teal : pearl, yaw, pitch)
      panel(4, path(i, 48, 4), [123, 22, 42], i === 2 ? teal : pearl, yaw, pitch)
      panel(5, path(i, 54, 3), [62, 11, 24], steel, yaw, pitch)
      for (let j = -1; j <= 1; j++) {
        const a = i + 0.106 * j
        panel(5, path(a, 59.9, 3), [6, 5.5, 19], end ? tint[j + 1] : ti, yaw, pitch)
      }
      if (i < 5) {
        tube(path(i, -12, 33), path(i + 1, -12, 33), 3.2, teal)
        tube(path(i, 22, 32), path(i + 1, 22, 32), 2.6, ti)
      }
      tube(path(i + 0.35, -12, 32), path(i + 0.42, 20, 32), 3.8, steel)
      tube(path(i + 0.42, 20, 32), path(i + 0.37, 38, 23), 3.1, pearl)
    }
    // 末端偏转推进器。下层三色箍带沿用原舰体，管脚压在箍带前缘。
    nozzle(-489, -16, s * (129 + sweep), 34, ti)
    if (fin) {
      nozzle(-432, 72, s * 310, 42, ti)
      for (let j = 0; j < 2; j++) {
        const x = 299 - 164 * j,
          y = 105 + 63 * j
        for (let u of [19, 49]) {
          const z = u * s
          for (const a of [87, 126, 149]) ring([x + a, y + 6, z], a === 149 ? 11.7 : 13, a === 149 ? ti : steel)
          tube([x + 82, y + 5, z + s * 11], [x + 146, y + 5, z + s * 11], 1.85, pearl)
        }
      }
    } else {
      const z = 129 + sweep
      panel(4, [-357, -17, s * (z + 24)], [137, 51, 41], teal)
      for (let j = 0; j < 4; j++) box(-395 + 13 * j, -17, s * (z + 42), 5, 18, 6, j === 0 ? pearl : ti)
    }
  }
  // 双叉内的暗色中心机匣，阶梯式内套环只露出小口径的蓝绿色光芯。
  const lens = (x, d, r, c) => tube([x, 0, 0], [x + d, 0, 0], r, c, 16)
  lens(378, 29, 43, teal)
  lens(405, 9, 37, ti)
  lens(412, 6, 32, carbon)
  ring([418, 0, 0], 25, teal)
  lens(417, 3, 16, steel)
  light(421, 0, 0, 3, 12, 12, 0x91ffee)
}

// 以既有机库、炮架和货舱的实际安装间距确定细节位置。
function specialist(n, k, { panel, box, light, tube, ring }) {
  const skin = n === 0 ? bright : n === 2 ? ivory : pearl
  const trim = n === 0 ? gold : n === 2 ? copper : teal
  if (n !== 0 && k > 0 && !(k === 1 && n === 4)) {
    // 三根通信杆有不同的根部高度。外侧斜撑止于横梁底部，给前后舰桥留出空间。
    for (let i = 0; i < 3; i++) {
      const x = -210 + i * 32,
        top = 182 - i * 17
      tube([x, 68, 0], [x, 125, 0], 9, steel)
      tube([x, 117, 0], [x, 131, 0], 10, trim)
      tube([x, 129, 0], [x, 140, 0], 6, carbon)
      if (i < 2) tube([x, top, 0], [x + 32, top - 17, 0], 2.3, ti)
      for (const side of sides) tube([x, 128, 0], [x + 6, 77, side * 29], 2.15, ti)
    }
  }
  for (const s of sides) {
    if (k === 1) {
      // 低于飞行甲板，仅在机库门框和窗带下方布置铰链、滑轨与防撞面板。
      for (let i = 0; i < (n === 2 ? 7 : 9); i++) {
        const x = -370 + 77 * i
        box(x, -52, 228 * s, 62, 17, 7, carbon)
        for (let j = 0; j < 3; j++) box(x, -57 + j * 5, 232 * s, 57, 2.4, 4, j === 2 ? trim : ti)
        panel(5, [x, -16, s * 228], [65, 12, 14], skin)
        panel(5, [x + 32, -41, s * 236], [11, 48, 11], steel)
        box(x + 32, -45, s * 241, 9, 12, 5, trim)
      }
    } else if (k === 2) {
      for (let j = 0; j < 3; j++) {
        const x = 330 - 152 * j,
          y = 95 + 21 * j,
          z = s * 21
        if (n === 0 && j === 1) continue
        for (let t of [59, 93, 128]) {
          const h = y + 8
          tube([x + t - 5, h, z], [x + t + 5, h, z], 13, steel, 8)
          ring([x + t, h, z], 13.1, t === 59 ? trim : ti)
        }
        tube([x + 128, y + 8, z], [x + 138, y + 8, z], 10, carbon, 8)
        tube([x + 138, y + 8, z], [x + 141, y + 8, z], 7.3, trim, 8)
        panel(4, [x, y + 27, z], [121, 27, 51], skin)
        box(x - 13, y + 39, z, 35, 6, 25, carbon)
      }
    } else if (k === 3) {
      for (let i = 0; i < 4; i++) {
        const x = 466 + i * 27,
          z = 86 * s
        tube([x - 11, 46, z], [x + 9, 46, z], 13, steel)
        ring([x + 8, 46, z], 12.5, i === 3 ? trim : ti)
      }
      tube([556, 46, 86 * s], [565, 46, 86 * s], 10, carbon)
      light(565, 46, 86 * s, 2, 6, 6, n === 0 ? 0xffaf73 : n === 2 ? 0xffc972 : 0x72ffef)
    } else if (k === 4) {
      // 短翼沿原有 0.47 弧度的后掠角折返。
      const a = 0.47 * s
      panel(4, [-311, -17, 167 * s], [267, 47, 84], skin, a)
      panel(4, [-323, -2, 173 * s], [204, 28, 58], trim, a)
      tube([-382, -17, 160 * s], [-401, -17, 215 * s], 6, steel)
    } else if (k === 5) {
      for (let j = 0; j < 5; j++) {
        const x = -305 + j * 149
        // 冻土级的二次舷号位于第 4 与第 5 个货舱之间。
        const y = n === 4 ? -45 : -87
        for (const t of sides) {
          const dx = t * 53
          box(x + dx, y, 201 * s, 8, 44, 11, steel)
          box(x + dx, y + 13, 207 * s, 9, 10, 6, trim)
          tube([x + dx, y - 17, 206 * s], [x + dx * 0.44, y + 12, 205 * s], 2.9, ti)
        }
        box(x, y, 200 * s, 96, 29, 8, carbon)
        box(x, y, 204 * s, 36, 15, 6, skin)
        box(x, y, 208 * s, 25, 8, 5, steel)
        light(x, y, 211 * s, 11, 4, 3, 0xffc16a)
      }
    }
  }
}

export function eastRefit({ n, k }, kit) {
  if (n !== 0 && n !== 2 && n !== 4) return
  const parts = fittings(kit)
  if (n === 0) kunlun(k, parts)
  else if (n === 2) polar(k, parts)
  else dawn(k, parts)
  specialist(n, k, parts)
}
