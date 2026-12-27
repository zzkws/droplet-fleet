// VX-31「隼影」舰载截击机。剖面按千分之一机长绘制，+X 向前，+Y 向上。
// 所有涂装均为有色几何，图鉴/导出不依赖 DOM、字体、外部贴图或着色器。
import * as T from 'three/webgpu'

const V = (...p) => new T.Vector3(...p)
const tau = 2 * Math.PI
const ivory = 0xeff4f5,
  mist = 0xc6d4df,
  foil = 0x95aabc,
  steel = 0x536981,
  navy = 0x193a60,
  ink = 0x111f34,
  dark = 0x0a1220,
  blue = 0x1676ba,
  cyan = 0x52dfff,
  amber = 0xffac47,
  coral = 0xdf503c

// 每片独立机壳保留折线法向。共面凹多边形在烘焙时三角化。
function surface() {
  const xyz = [],
    rgb = [],
    indices = [],
    color = new T.Color()
  function vertex(p, c) {
    xyz.push(p[0] / 1000, p[1] / 1000, p[2] / 1000)
    if (typeof c === 'number') color.setHex(c).toArray(rgb, rgb.length)
    else rgb.push(...c)
  }
  function face(c, ...points) {
    const n = xyz.length / 3
    for (const p of points) vertex(p, c)
    for (let i = 2; i < points.length; i++) indices.push(n, n + i - 1, n + i)
  }
  function patch(map, outline, c) {
    if (outline.length < 5) return face(c, ...outline.map(([x, y]) => map(x, y)))
    const n = xyz.length / 3
    for (const [x, y] of outline) vertex(map(x, y), c)
    for (const tri of T.ShapeUtils.triangulateShape(
      outline.map(([x, y]) => new T.Vector2(x, y)),
      [],
    ))
      indices.push(...tri.map((i) => i + n))
  }
  function solid(plane, a, b, poly, c, edge, back = edge) {
    patch((x, y) => plane(x, y, a), poly, c)
    patch((x, y) => plane(x, y, b), poly, back)
    poly.forEach((p, i) => {
      const q = poly[(i + 1) % poly.length]
      face(edge, plane(...p, a), plane(...q, a), plane(...q, b), plane(...p, b))
    })
  }
  function skin(rows, palette, cap) {
    for (let i = 1; i < rows.length; i++) {
      const a = rows[i - 1],
        b = rows[i]
      for (let j = 0; j < a.length; j++) {
        const k = (j + 1) % a.length
        face(palette(i - 1, j), a[j], a[k], b[k], b[j])
      }
    }
    if (cap) {
      face(cap, ...rows[0])
      face(cap, ...rows.at(-1).slice().reverse())
    }
  }
  function geometry() {
    const g = new T.BufferGeometry()
    g.setAttribute('position', new T.Float32BufferAttribute(xyz, 3))
    g.setAttribute('color', new T.Float32BufferAttribute(rgb, 3))
    g.setIndex(indices)
    g.computeVertexNormals()
    return g
  }
  return {
    face,
    patch,
    solid,
    skin,
    geometry,
    vertex,
    indices,
    get count() {
      return xyz.length / 3
    },
  }
}

// 机型字模采用切角笔画，随模型一同导出。
function stencil(mesh, map, text, x0, y0, size, color) {
  const glyphs = {
    V: [
      [0, 0, 1.5, 5],
      [1.5, 5, 3, 0],
    ],
    X: [
      [0, 0, 3, 5],
      [3, 0, 0, 5],
    ],
    '-': [[0, 2.65, 2.4, 2.65]],
    3: [
      [0, 0, 3, 0],
      [3, 0, 3, 5],
      [3, 5, 0, 5],
      [0.45, 2.5, 3, 2.5],
    ],
    1: [
      [0.7, 1.2, 2, 0],
      [2, 0, 2, 5],
      [0.8, 5, 3, 5],
    ],
  }
  for (let i = 0; i < text.length; i++) {
    const point = (u, v) => map(x0 + (u + i * 4.7) * size, y0 + v * size)
    for (const [x, y, X, Y] of glyphs[text[i]]) {
      const r = 0.425 / Math.hypot(X - x, Y - y),
        a = (Y - y) * r,
        b = (x - X) * r
      mesh.face(
        color,
        point(x + a + b, y + b - a),
        point(x - a + b, y - b - a),
        point(X - a - b, Y - b + a),
        point(X + a - b, Y + b + a),
      )
    }
  }
}

function model(fine) {
  const body = surface(),
    lamps = surface(),
    glass = fine ? surface() : body
  const group = new T.Group()
  group.name = 'VX-31 隼影'
  const rect = (x, y, w, h) => [
    [x, y],
    [x + w, y],
    [x + w, y + h],
    [x, y + h],
  ]
  const long = ([x, z, w, top, mid, low]) => [
    [x, top, z - 0.43 * w],
    [x, top, z + 0.43 * w],
    [x, mid + (top - mid) * 0.62, z + 0.84 * w],
    [x, mid, z + w],
    [x, low + (mid - low) * 0.3, z + 0.82 * w],
    [x, low, z + 0.52 * w],
    [x, low, z - 0.52 * w],
    [x, low + (mid - low) * 0.3, z - 0.82 * w],
    [x, mid, z - w],
    [x, mid + (top - mid) * 0.62, z - 0.84 * w],
  ]
  function hull(sections, palette, cap = steel) {
    const rows = sections.map(long)
    body.skin(rows, palette, cap)
    return rows
  }
  // 在两道机身隔框间作双线性插值，细节片沿舱段的真实锥度贴合蒙皮。
  function panels(rows, rib, side, facet) {
    const i = side > 0 ? facet : (11 - facet) % 10
    const j = side > 0 ? facet + 1 : (10 - facet) % 10
    const a = rows[rib],
      b = rows[rib + 1]
    const up = facet < 3 ? 1 : -1
    return (c, shape, h = 0.65, mesh = body) =>
      mesh.patch(
        (u, v) => {
          const vertex = (axis) =>
            (1 - u) * (a[i][axis] * (1 - v) + a[j][axis] * v) +
            u * (b[i][axis] * (1 - v) + b[j][axis] * v)
          return [vertex(0), vertex(1) + up * h, vertex(2) + side * h]
        },
        shape,
        c,
      )
  }
  // 中央承力脊、雷达罩与腹部龙骨。
  const nose = hull(
    [
      [500, 0, 2.4, 3, 0, -2],
      [414, 0, 23, 15, 1, -17],
      [356, 0, 37, 25, 0, -28],
      [273, 0, 51, 39, -1, -45],
      [152, 0, 68, 49, -3, -58],
      [53, 0, 85, 49, -3, -68],
      [-95, 0, 94, 46, -4, -64],
      [-230, 0, 79, 38, -5, -54],
      [-352, 0, 59, 20, -9, -41],
      [-429, 0, 23, -2, -13, -29],
    ],
    (i, j) => {
      if (i < 2) return [steel, foil, foil, steel, steel, navy, steel, steel, foil, foil][j]
      return [i < 3 ? ink : mist, ivory, mist, navy, steel, foil, steel, navy, mist, ivory][j]
    },
  )
  hull(
    [
      [243, 0, 17, -36, -46, -49],
      [148, 0, 32, -44, -58, -71],
      [-37, 0, 45, -46, -69, -85],
      [-193, 0, 39, -39, -59, -73],
      [-284, 0, 22, -38, -47, -52],
    ],
    (i, j) => [ink, steel, foil, steel, navy, mist, navy, steel, foil, steel][j],
  )
  hull(
    [
      [104, 0, 39, 59, 40, 23],
      [-9, 0, 45, 65, 40, 20],
      [-174, 0, 31, 50, 35, 17],
      [-312, 0, 18, 31, 21, 7],
      [-379, 0, 7, 17, 9, -1],
    ],
    (i, j) => [navy, steel, ivory, steel, steel, ink, steel, steel, ivory, steel][j],
  )
  // 镀膜座舱。横向弧面共用法向，前风挡和座舱盖之间保留实心压框。
  const canopy = [
    [321, 23, 6, 6],
    [292, 30, 20, 17],
    [237, 36, 34, 45],
    [215, 38, 38, 52],
    [173, 39, 42, 58],
    [135, 40, 42, 57],
    [95, 40, 39, 48],
    [58, 40, 36, 33],
    [22, 41, 28, 17],
  ]
  const slices = fine ? 20 : 8,
    glassBase = glass.count
  function canopyPoint([x, y, w, h], j, extra = 0) {
    const angle = (j / slices - 0.5) * Math.PI
    return [x, y + (h + extra) * Math.cos(angle), (w + extra) * Math.sin(angle)]
  }
  for (let i = 0; i < canopy.length; i++) {
    for (let j = 0; j <= slices; j++) {
      const u = Math.abs(j / slices - 0.5) * 2
      const tone = new T.Color(0x0a213b)
        .lerp(new T.Color(0x338fb9), Math.exp(-(((u - 0.57) / 0.17) ** 2)) * 0.71)
        .lerp(new T.Color(0xffc573), Math.exp(-(((u - 0.79) / 0.13) ** 2)) * 0.91)
        .lerp(new T.Color(0xd8faff), Math.exp(-(((u - 0.47) / 0.042) ** 2)) * 0.7)
        .multiplyScalar(0.68 + 0.32 * Math.sin((i / 8) * Math.PI))
      glass.vertex(canopyPoint(canopy[i], j), tone.toArray())
      if (i && j) {
        const k = glassBase + i * (slices + 1) + j
        glass.indices.push(k - slices - 2, k - 1, k, k - slices - 2, k, k - slices - 1)
      }
    }
  }
  for (const i of fine ? [1, 3, 7] : [3]) {
    const a = canopy[i]
    const b = [...a]
    b[0] -= i === 3 ? 4 : 7
    for (let j = 0; j < slices; j++)
      body.face(
        i === 3 ? ink : steel,
        canopyPoint(a, j, 2),
        canopyPoint(a, j + 1, 2),
        canopyPoint(b, j + 1, 2.8),
        canopyPoint(b, j, 2.8),
      )
  }
  for (const s of [-1, 1]) {
    const wing = (x, z, h = 0) => [x, 3 + (z - 84) * 0.036 + h, z * s]
    const w = (c, poly, h = 1, m = body) => m.patch((x, z) => wing(x, z, h), poly, c)
    const flat = (c, poly, y, m = body) => m.patch((x, z) => [x, y, s * z], poly, c)
    // 双折角主翼：深色前缘、分段陶瓷翼面、后缘襟翼和加固翼尖。
    body.solid(
      wing,
      0,
      -15,
      [
        [222, 43],
        [58, 183],
        [-116, 365],
        [-147, 393],
        [-248, 393],
        [-245, 348],
        [-295, 238],
        [-316, 154],
        [-415, 86],
        [62, 50],
      ],
      steel,
      navy,
      foil,
    )
    w(mist, [
      [202, 56],
      [51, 181],
      [-123, 365],
      [-150, 389],
      [-236, 389],
      [-229, 348],
      [-283, 231],
      [-302, 151],
      [-225, 100],
      [70, 58],
    ])
    w(
      navy,
      [
        [158, 99],
        [58, 183],
        [-116, 365],
        [-147, 393],
        [-180, 393],
        [-127, 344],
        [57, 158],
      ],
      1.45,
    )
    w(
      ivory,
      [
        [59, 174],
        [-126, 364],
        [-149, 383],
        [-170, 383],
        [-110, 325],
        [46, 169],
      ],
      2,
    )
    w(
      navy,
      [
        [-68, 280],
        [-128, 345],
        [-242, 345],
        [-267, 290],
        [-125, 290],
      ],
      1.83,
    )
    w(
      blue,
      [
        [-61, 279],
        [-71, 290],
        [-269, 290],
        [-275, 277],
      ],
      2.2,
    )
    w(
      blue,
      [
        [-139, 357],
        [-151, 369],
        [-241, 369],
        [-240, 357],
      ],
      2,
    )
    w(
      ivory,
      [
        [-249, 320],
        [-257, 303],
        [-224, 303],
        [-213, 320],
      ],
      3,
    )
    w(
      navy,
      [
        [-80, 274],
        [-62, 254],
        [-264, 254],
        [-273, 274],
      ],
      -15.7,
    )
    w(
      ivory,
      [
        [-150, 355],
        [-162, 369],
        [-240, 369],
        [-241, 355],
      ],
      -15.8,
    )
    w(
      blue,
      [
        [-68, 280],
        [-126, 340],
        [-241, 340],
        [-264, 280],
      ],
      -15.84,
    )
    // 独立外翼舱，前端是光学跟踪器，后端为航行灯。
    hull(
      [
        [10, s * 372, 4, 16, 12, 8],
        [-63, s * 372, 10, 20, 11, 1],
        [-148, s * 372, 13, 24, 10, -3],
        [-252, s * 372, 12, 22, 10, -2],
        [-285, s * 372, 7, 17, 10, 3],
      ],
      (i, j) => (i === 0 ? steel : i === 3 ? ink : j === 0 ? blue : mist),
    )
    flat(cyan, rect(-238, 369, 63, 6), 23.5, lamps)
    lamps.face(cyan, [-286, 15, s * 368], [-286, 15, s * 376], [-286, 6, s * 376], [-286, 6, s * 368])
    // 燕尾小翼、进气唇与双脉冲发动机舱。
    body.solid(
      wing,
      5,
      -8,
      [
        [285, 42],
        [241, 95],
        [150, 156],
        [107, 157],
        [122, 85],
        [184, 44],
      ],
      ivory,
      steel,
      foil,
    )
    w(
      navy,
      [
        [211, 108],
        [150, 155],
        [108, 155],
        [128, 128],
      ],
      6,
    )
    w(
      cyan,
      [
        [148, 151],
        [155, 145],
        [112, 145],
        [110, 151],
      ],
      6.8,
      lamps,
    )
    const cowl = hull(
      [
        [175, s * 89, 27, 24, 1, -26],
        [82, s * 100, 55, 44, -3, -51],
        [-35, s * 111, 69, 57, -6, -68],
        [-151, s * 116, 69, 59, -7, -74],
        [-273, s * 116, 63, 53, -10, -71],
        [-385, s * 116, 56, 45, -12, -68],
        [-417, s * 116, 53, 39, -12, -64],
      ],
      (i, j) =>
        i === 5
          ? steel
          : [i < 2 ? ivory : mist, ivory, foil, navy, steel, foil, steel, navy, foil, ivory][j],
      ink,
    )
    const intake = (x, y, z) => [x, y, s * z]
    body.face(
      ink,
      intake(174, 22, 77),
      intake(174, 20, 114),
      intake(121, 10, 157),
      intake(114, -38, 151),
      intake(168, -24, 80),
    )
    body.face(
      dark,
      intake(171, 14, 92),
      intake(162, 11, 118),
      intake(124, 7, 150),
      intake(119, -30, 147),
      intake(167, -20, 94),
    )
    body.face(
      ivory,
      intake(175, 24, 76),
      intake(174, 20, 115),
      intake(120, 11, 158),
      intake(49, 23, 164),
      intake(73, 42, 120),
    )
    body.face(
      navy,
      intake(120, 11, 158),
      intake(114, -38, 151),
      intake(49, -34, 163),
      intake(49, 23, 164),
    )
    lamps.face(
      cyan,
      intake(112, 3, 158.5),
      intake(61, 10, 164.5),
      intake(61, 5, 164.5),
      intake(112, -2, 158.5),
    )
    hull(
      [
        [74, s * 180, 8, -32, -43, -56],
        [44, s * 180, 13, -12, -32, -54],
        [-118, s * 180, 14, -6, -31, -53],
        [-217, s * 180, 9, -11, -24, -39],
      ],
      (i, j) => (i === 0 ? navy : j === 5 ? ink : foil),
    )
    body.solid(
      wing,
      -6,
      -26,
      [
        [44, 171],
        [-45, 171],
        [-136, 180],
        [-156, 185],
        [-22, 185],
      ],
      steel,
      steel,
    )
    // 腹鳍上的光学发射单元与实际弹道挂点对齐。
    body.face(
      ink,
      [74.5, -43, 174 * s],
      [74.5, -43, 186 * s],
      [74.5, -54, 185 * s],
      [74.5, -54, 175 * s],
    )
    lamps.face(cyan, [75, -48, 176 * s], [75, -48, 184 * s], [75, -53, 184 * s], [75, -53, 176 * s])
    w(
      cyan,
      [
        [-187, 329],
        [-149, 329],
        [-143, 322],
        [-186, 322],
      ],
      -16.2,
      lamps,
    )
    if (fine) {
      const p = panels(nose, 2, s, 2)
      p(steel, rect(0.025, 0, 0.036, 0.99))
      p(ink, [
        [0.2, 0.25],
        [0.63, 0.17],
        [0.74, 0.36],
        [0.55, 0.75],
        [0.16, 0.75],
      ])
      p(blue, rect(0.2, 0.41, 0.38, 0.12), 1.05)
      p(cyan, rect(0.22, 0.28, 0.18, 0.2), 1.15, lamps)
      const q = panels(nose, 3, s, 2)
      q(foil, rect(0.015, 0.03, 0.019, 0.88))
      q(steel, [
        [0.18, 0.36],
        [0.27, 0.25],
        [0.79, 0.24],
        [0.85, 0.33],
        [0.72, 0.48],
      ])
      q(ivory, rect(0.26, 0.27, 0.14, 0.11), 1)
      for (const k of [1, 2, 3, 4]) {
        const pad = panels(cowl, k, s, 1)
        pad(foil, rect(0.01, 0.04, 0.015, 0.93))
        pad(foil, rect(0.965, 0.02, 0.013, 0.96))
        for (const i of [0, 1, 2]) pad(steel, rect(0.04 + 0.27 * i, 0.82, 0.04, 0.055), 0.85)
        const cheek = panels(cowl, k, s, 2)
        cheek(steel, rect(0.01, 0, 0.018, 0.97))
        cheek(steel, rect(0.04, 0.71, 0.91, 0.03))
        const keel = panels(cowl, k, s, 4)
        keel(steel, rect(0.04, 0.78, 0.91, 0.05))
      }
      const shroud = panels(cowl, 2, s, 1)
      shroud(navy, [
        [0.09, 0.15],
        [0.84, 0.16],
        [0.93, 0.54],
        [0.31, 0.56],
      ])
      shroud(
        blue,
        [
          [0.16, 0.19],
          [0.56, 0.21],
          [0.61, 0.32],
          [0.22, 0.32],
        ],
        0.97,
      )
      shroud(ivory, rect(0.67, 0.26, 0.14, 0.12), 1)
      const panel = panels(cowl, 3, s, 2)
      panel(navy, [
        [0.06, 0.17],
        [0.84, 0.14],
        [0.94, 0.5],
        [0.18, 0.52],
      ])
      for (let i = 0; i < 7; i++) {
        const u = 0.16 + i * 0.09
        panel(
          foil,
          [
            [u, 0.23],
            [u + 0.04, 0.23],
            [u + 0.09, 0.42],
            [u + 0.04, 0.42],
          ],
          1.1,
        )
      }
      panel(amber, rect(0.79, 0.22, 0.045, 0.22), 1.1)
      const under = panels(cowl, 4, s, 4)
      under(ink, rect(0.24, 0.085, 0.59, 0.63))
      under(blue, rect(0.31, 0.14, 0.45, 0.15), 1.1)
      under(cyan, rect(0.37, 0.32, 0.26, 0.15), 1.2, lamps)
      w(
        steel,
        [
          [-15, 218],
          [-69, 242],
          [-248, 242],
          [-268, 234],
          [-199, 221],
        ],
        -15.85,
      )
      w(
        foil,
        [
          [-26, 219],
          [-72, 239],
          [-248, 239],
          [-256, 234],
          [-197, 224],
        ],
        -16.15,
      )
      for (let i = 0; i < 4; i++) w(ink, rect(-225 + i * 27, 228, 12, 6), -16.6)
      w(ivory, rect(-235, 304, 61, 5), -16.4)
    }
    // 外倾双垂尾，两侧厚度独立，白色机号与蓝色队徽保留在远景。
    const fin = (x, y, h = 0) => [x, y, (133 + 0.48 * y + h) * s]
    body.solid(
      fin,
      6,
      -6,
      [
        [-134, 28],
        [-341, 155],
        [-429, 155],
        [-422, 114],
        [-391, 26],
      ],
      navy,
      foil,
      navy,
    )
    const f = (c, p, h = 7, m = body) => m.patch((x, y) => fin(x, y, h), p, c)
    for (const mark of [-1, 1]) {
      f(
        ivory,
        [
          [-135, 28],
          [-341, 155],
          [-371, 155],
          [-226, 41],
          [-193, 28],
        ],
        7 * mark,
      )
      f(
        blue,
        [
          [-341, 155],
          [-428, 155],
          [-424, 131],
          [-308, 131],
        ],
        7.6 * mark,
      )
      f(
        cyan,
        [
          [-347, 151],
          [-421, 151],
          [-421, 147],
          [-340, 147],
        ],
        8 * mark,
        lamps,
      )
      f(
        foil,
        [
          [-392, 34],
          [-419, 114],
          [-400, 126],
          [-358, 34],
        ],
        7 * mark,
      )
    }
    stencil(body, (u, v) => fin((s === 1 ? -371 : -315) + u * s, 106 - v, 8), '31', 0, 0, 7.15, ivory)
    f(amber, [
      [-352, 57],
      [-342, 57],
      [-339, 48],
      [-349, 48],
    ])
    f(ivory, [
      [-335, 57],
      [-246, 57],
      [-235, 48],
      [-332, 48],
    ])
    if (fine) {
      // 前缘分色、翼内检修盖与襟翼转轴。
      w(
        foil,
        [
          [-197, 159],
          [-216, 217],
          [-182, 267],
          [-186, 267],
          [-220, 217],
          [-201, 159],
        ],
        2,
      )
      w(
        steel,
        [
          [-205, 248],
          [-183, 276],
          [-185, 276],
          [-207, 248],
        ],
        2.2,
      )
      w(
        foil,
        [
          [-77, 172],
          [-113, 207],
          [-201, 207],
          [-188, 172],
        ],
        2.1,
      )
      w(
        ivory,
        [
          [-83, 175],
          [-114, 204],
          [-197, 204],
          [-186, 175],
        ],
        2.6,
      )
      w(
        steel,
        [
          [-7, 218],
          [-69, 276],
          [-72, 276],
          [-9, 215],
        ],
        2.2,
      )
      w(
        foil,
        [
          [-199, 178],
          [-226, 175],
          [-283, 172],
          [-293, 160],
          [-201, 163],
        ],
        2.2,
      )
      for (let j = 0; j < 5; j++) {
        const x = -187 + j * 13
        w(
          steel,
          [
            [x, 199],
            [x + 6, 199],
            [x + 15, 180],
            [x + 9, 180],
          ],
          3,
        )
      }
      for (let j = 0; j < 4; j++) w(ivory, rect(-176 + j * 11, 327, 6, 8), 2.9)
      for (let j = 0; j < 3; j++) {
        const z = 202 + j * 23,
          x = -282 + j * 6
        w(
          navy,
          [
            [x, z],
            [x + 35, z],
            [x + 41, z + 4],
            [x + 1, z + 4],
          ],
          2.2,
        )
        w(amber, rect(x + 12, z, 8, 4), 2.8)
      }
      // 左翼军徽、右翼型号字样，均沿机首方向摆正。
      if (s === -1) {
        const roundel = (u, v, h) => wing(-115 - v * 0.57, 242 - u * 0.57, h)
        const rp = (c, p, h) => body.patch((u, v) => roundel(u, v, h), p, c)
        rp(navy, rect(-60, -10, 120, 20), 3.3)
        rp(ivory, rect(-57, -7, 114, 14), 3.7)
        rp(coral, rect(-57, -3, 114, 6), 4.1)
        rp(
          navy,
          Array.from({ length: 24 }, (_, i) => [
            30 * Math.sin((i * tau) / 24),
            30 * Math.cos((i * tau) / 24),
          ]),
          4.5,
        )
        rp(
          ivory,
          Array.from({ length: 10 }, (_, i) => {
            const r = i % 2 ? 10.2 : 25.5
            return [r * Math.sin((i * tau) / 10), -r * Math.cos((i * tau) / 10)]
          }),
          5,
        )
      } else {
        stencil(body, (u, v) => wing(-111 - v, 242 + u, 3), 'VX-31', -33, -8, 3, navy)
      }
      // 座舱边缘压条、黄黑抛盖指示和进气道栅片。
      for (let j = 1; j < canopy.length - 1; j++) {
        const a = canopy[j],
          b = canopy[j + 1]
        body.face(
          ink,
          [a[0], a[1] + 4, s * (a[2] + 1)],
          [b[0], b[1] + 4, s * (b[2] + 1)],
          [b[0], b[1] - 3, s * (b[2] + 4)],
          [a[0], a[1] - 3, s * (a[2] + 4)],
        )
      }
      body.face(amber, [213, 33, 48 * s], [186, 35, 52 * s], [201, 24, 54 * s])
      for (let j = 0; j < 4; j++) {
        const x = 124 + j * 9,
          z = (146 - j * 8) * s
        body.face(
          steel,
          [x, 6, z],
          [x + 1, 7, z - 2 * s],
          [x - 2, -26, z - 4 * s],
          [x - 4, -28, z - 3 * s],
        )
      }
      // 机腹起落架舱门、导轨与开闭标记。
      const gear = (c, poly, h) =>
        body.patch((x, z) => [x, -85 + ((x + 37) * 14) / 185 - h, s * z], poly, c)
      gear(
        navy,
        [
          [82, 1],
          [10, 1],
          [-22, 3],
          [-28, 18],
          [-25, 22],
          [63, 18],
        ],
        0.51,
      )
      gear(
        mist,
        [
          [73, 3],
          [6, 3],
          [-19, 5],
          [-23, 16],
          [-21, 20],
          [57, 16],
        ],
        0.81,
      )
      for (let j = 0; j < 3; j++) gear(steel, rect(29 - j * 15, 4, 4, 7), 1.13)
      const bay = (x, z) => [x, -74 + (x + 151) * 0.014, s * z]
      body.patch(
        bay,
        [
          [-45, 84],
          [-161, 84],
          [-198, 121],
          [-174, 146],
          [-64, 144],
        ],
        ink,
      )
      body.patch(
        (x, z) => [x, bay(x, z)[1] - 0.65, s * z],
        [
          [-51, 88],
          [-160, 88],
          [-193, 121],
          [-171, 141],
          [-67, 140],
        ],
        mist,
      )
      body.patch((x, z) => [x, bay(x, z)[1] - 1.2, s * z], rect(-168, 121, 98, 2.8), steel)
      body.patch((x, z) => [x, bay(x, z)[1] - 1.3, s * z], rect(-147, 134, 14, 5), amber)
    }
    // 引擎盖上的冷却鳃和背部快拆压板。
    const dorsal = (x, z, h = 0) => [x, 60 + (x + 151) * 0.049 + h, s * z]
    const d = (c, p, h = 0, m = body) => m.patch((x, z) => dorsal(x, z, h), p, c)
    d(
      steel,
      [
        [-157, 89],
        [-164, 142],
        [-269, 142],
        [-290, 91],
      ],
      0.7,
    )
    d(
      ink,
      [
        [-164, 93],
        [-171, 138],
        [-266, 138],
        [-283, 95],
      ],
      1.2,
    )
    for (let j = 0; j < 7; j++) {
      const x = -169 - j * 15
      d(
        foil,
        [
          [x, 96],
          [x - 4, 135],
          [x - 10, 135],
          [x - 6, 96],
        ],
        2,
      )
    }
    d(cyan, rect(-263, 95, 7, 38), 2.2, lamps)
    const top = (c, p, h = 0, m = body) =>
      m.patch((x, z) => [x, 59.7 - (x + 37) * 0.015 + h, s * z], p, c)
    top(navy, [
      [-145, 87],
      [-27, 87],
      [19, 107],
      [-65, 144],
      [-145, 144],
    ])
    top(
      blue,
      [
        [-145, 89],
        [-28, 89],
        [-15, 96],
        [-145, 106],
      ],
      0.55,
    )
    top(
      ivory,
      [
        [-136, 111],
        [-26, 101],
        [-54, 113],
        [-136, 119],
      ],
      1,
    )
    top(cyan, rect(-124, 131, 39, 4), 1.4, lamps)
    top(amber, rect(-135, 131, 7, 4), 1.4)
    // 收敛式多瓣喷管，外壁、热端陶瓷片、蓝色电离环和白热芯分层。
    const n = fine ? 24 : 10
    const bell = (x, r, j) => [
      x,
      -12 + r * Math.sin((tau * j) / n),
      116 * s + r * Math.cos((tau * j) / n),
    ]
    const profile = [
      [-395, 55],
      [-415, 55],
      [-428, 52],
      [-433, 55],
      [-444, 54],
      [-477, 44],
      [-500, 45],
      [-500, 38],
      [-483, 34],
      [-477, 30],
    ]
    if (!fine) profile.splice(1, 4)
    for (let j = 0; j < n; j++) {
      for (let k = 1; k < profile.length; k++) {
        const a = profile[k - 1],
          b = profile[k]
        const color = fine
          ? [
              steel,
              ink,
              foil,
              navy,
              j % 2 ? steel : 0x8192a0,
              j % 2 ? 0x36485c : 0x465466,
              foil,
              ink,
              0x9e6046,
            ][k - 1]
          : [steel, navy, foil, ink, dark][k - 1]
        body.face(color, bell(...a, j), bell(...a, j + 1), bell(...b, j + 1), bell(...b, j))
      }
      if (fine) {
        body.face(
          j % 3 === 0 ? amber : foil,
          bell(-419, 54, j + 0.2),
          bell(-419, 54, j + 0.7),
          bell(-470, 48, j + 0.69),
          bell(-470, 48, j + 0.21),
        )
        body.face(
          ink,
          bell(-443, 55, j),
          bell(-443, 55, j + 0.12),
          bell(-498, 46, j + 0.12),
          bell(-498, 46, j),
        )
        lamps.face(
          j % 3 === 0 ? ivory : cyan,
          bell(-430, 55, j),
          bell(-430, 55, j + 0.87),
          bell(-435, 55.4, j + 0.87),
          bell(-435, 55.4, j),
        )
      }
      for (const [r1, r2, x, c] of fine
        ? [
            [38, 33, -491, amber],
            [31, 26, -488, cyan],
            [24, 16, -485, 0x38adff],
          ]
        : [[36, 23, -491, cyan]])
        lamps.face(c, bell(x, r1, j), bell(x, r1, j + 1), bell(x, r2, j + 1), bell(x, r2, j))
      lamps.face(
        0xfff4dd,
        bell(-482, fine ? 16 : 23, j),
        bell(-482, fine ? 16 : 23, j + 1),
        bell(-482, 0, 0),
      )
    }
  }
  if (fine) {
    // 脊线检修口，前后分段。第一片紧邻风挡。
    for (let j = 0; j < 9; j++) {
      const x = -18 - j * 15,
        y = 65 + (x + 9) * 0.091,
        w = 17 - j * 0.63
      body.face(foil, [x, y + 1, -w], [x, y + 1, w], [x - 6, y + 0.9, w], [x - 6, y + 0.9, -w])
    }
  }
  function attach(name, mesh, mat) {
    const obj = new T.Mesh(mesh.geometry(), mat)
    obj.name = mat.name = name
    group.add(obj)
  }
  const material = { vertexColors: true, side: T.DoubleSide }
  attach(
    '复合陶瓷机身与涂装',
    body,
    new T.MeshStandardMaterial({ ...material, metalness: 0.28, roughness: 0.42 }),
  )
  attach('航行灯与喷管热端', lamps, new T.MeshBasicMaterial(material))
  if (fine)
    attach(
      '真空镀膜座舱',
      glass,
      new T.MeshStandardMaterial({
        ...material,
        metalness: 0.22,
        roughness: 0.16,
        emissive: 0x07182a,
      }),
    )
  return group
}

export function makeInterceptor() {
  return model(true)
}

// 由内向外依次为白热核、蓝色激波和径向光晕。光晕和喷流使用同一批次。
// 喷流长度单独沿机轴缩放，推力变化不会让两支喷管彼此靠拢。
function plumeGeometry() {
  const g = surface()
  function band(rows) {
    const n = rows[0].length
    const base = g.count
    rows.forEach((row, i) => {
      for (let j = 0; j < n; j++) {
        g.vertex(...row[j])
        if (i && j) {
          const k = base + i * n + j
          g.indices.push(k - n - 1, k - 1, k, k - n - 1, k, k - n)
        }
      }
    })
  }
  const cold = [0, 0, 0]
  for (const axis of [0, 1]) {
    const direction = (x, r) => (axis === 1 ? [-x, r, 0] : [-x, 0, r])
    for (const profile of [
      [
        [-7, 31, [1, 0.54, 0.17]],
        [12, 37, [1, 0.9, 0.77]],
        [77, 25, [0.4, 0.79, 1]],
        [143, 9, [0.08, 0.33, 0.95]],
        [203, 20, [0.11, 0.43, 0.77]],
        [276, 5, [0.035, 0.22, 0.44]],
        [331, 13, [0.014, 0.14, 0.31]],
        [434, 1, cold],
      ],
      [
        [0, 82, [0.013, 0.14, 0.72]],
        [91, 97, [0.01, 0.13, 0.48]],
        [226, 75, [0.007, 0.075, 0.26]],
        [426, 60, [0.003, 0.034, 0.12]],
        [586, 23, cold],
      ],
    ])
      band(
        profile.map(([x, r, c]) => [
          [direction(x, -r), cold],
          [direction(x, -r * 0.42), c.map((v) => v * 0.42)],
          [direction(x, 0), c],
          [direction(x, r * 0.42), c.map((v) => v * 0.42)],
          [direction(x, r), cold],
        ]),
      )
  }
  band(
    [
      [0.2, [1, 0.94, 0.79]],
      [28, [0.72, 0.65, 0.39]],
      [40, [0.033, 0.29, 0.94]],
      [59, [0.02, 0.124, 0.41]],
      [95, [0.004, 0.028, 0.088]],
      [152, cold],
    ].map(([r, c]) =>
      Array.from({ length: 17 }, (_, i) => [
        [-12, r * Math.sin((i * tau) / 16), r * Math.cos((i * tau) / 16)],
        c,
      ]),
    ),
  )
  return g.geometry()
}

function additive() {
  return new T.MeshBasicMaterial({
    vertexColors: true,
    side: T.DoubleSide,
    transparent: true,
    blending: T.AdditiveBlending,
    depthWrite: false,
    toneMapped: false,
    forceSinglePass: true,
  })
}

function batch(parent, mesh, n) {
  const b = new T.InstancedMesh(mesh.geometry, mesh.material, n)
  b.name = mesh.name
  b.frustumCulled = false
  b.instanceMatrix.setUsage(T.DynamicDrawUsage)
  b.count = 0
  parent.add(b)
  return b
}
function finishBatch(mesh, n) {
  mesh.visible = n > 0
  mesh.count = n
  if (n) mesh.instanceMatrix.needsUpdate = true
}

// 航迹逐帧保存世界坐标，飞行器急转时，已逸出的粒子会留在原航线上。
// 两支喷流各用交叉的渐隐带，特写中再按过载加入翼尖凝迹，全部合为一次绘制。
function contrails(parent, capacity) {
  const steps = 32,
    strips = 6,
    size = capacity * steps * strips * 3
  const geom = new T.BufferGeometry()
  const attr = () => new T.BufferAttribute(new Float32Array(size * 3), 3).setUsage(T.DynamicDrawUsage)
  const points = attr(),
    colors = attr(),
    ix = new Uint32Array(capacity * strips * (steps - 1) * 12)
  geom.setAttribute('position', points)
  geom.setAttribute('color', colors)
  // WebGPURenderer 的标准顶点路径会读取法向，即便此材质不参与照明。
  const normals = new Float32Array(size * 3)
  for (let i = 2; i < normals.length; i += 3) normals[i] = 1
  geom.setAttribute('normal', new T.BufferAttribute(normals, 3))
  geom.setIndex(new T.BufferAttribute(ix, 1).setUsage(T.DynamicDrawUsage))
  const mesh = new T.Mesh(geom, additive())
  mesh.name = '弯折的双束尾迹'
  mesh.frustumCulled = false
  mesh.renderOrder = 2
  parent.add(mesh)
  let count = 0,
    index = 0
  const paths = new Map(),
    scratch = V(),
    pos = V(),
    tangent = V()
  const sample = () => ({ p: V(), side: V(), up: V(), back: V(), time: 0, heat: 0, curve: 0 })
  function trail(jet, dt, seconds, power, quality, hero) {
    const id = jet.id,
      L = jet.length
    let state = paths.get(id)
    if (!state) {
      state = { samples: Array.from({ length: steps }, sample), start: 0, n: 1, t: seconds }
      paths.set(id, state)
    }
    const ring = state.samples
    const at = (k) => ring[(state.start + k) % steps]
    const h = at(0)
    if (
      !power ||
      dt > 0.2 ||
      h.p.distanceToSquared(jet.pos) > (L * 6) ** 2 ||
      seconds - h.time > 0.26 ||
      jet.sortie !== state.sortie
    ) {
      state.n = 1
      h.heat = 0
      state.sortie = jet.sortie
      state.t = seconds
    }
    if (!power) return
    const speed = jet.vel.length()
    const lifetime = (hero ? 0.62 : quality === 0 ? 0.31 : 0.47) * (0.62 + 0.38 * power)
    const hz = hero ? 47 : quality === 0 ? 20 : 32
    if (dt > 0 && (seconds - state.t >= 1 / hz || (state.n === 1 && h.heat > 0))) {
      state.start = (state.start + steps - 1) % steps
      state.n = Math.min(steps, state.n + 1)
      state.t = seconds
    }
    const a = at(0)
    a.p.copy(jet.pos)
    a.up.set(0, 1, 0).applyQuaternion(jet.quat)
    a.side.set(0, 0, 1).applyQuaternion(jet.quat)
    a.back.set(-1, 0, 0).applyQuaternion(jet.quat)
    a.time = seconds
    a.heat = power * Math.min(1, speed / (L * 3))
    if (state.n < 2) {
      a.curve = 0
      return
    }
    const b = at(1)
    a.curve = T.MathUtils.clamp(
      (a.back.distanceTo(b.back) / Math.max(0.001, seconds - b.time) - 0.13) * 0.82,
      0,
      1,
    )
    while (state.n > 2 && seconds - at(state.n - 2).time > lifetime) state.n--
    const stripsPerJet = hero && quality > 0 ? 3 : quality > 0 ? 2 : 1
    for (const s of [-1, 1]) {
      for (let axis = 0; axis < stripsPerJet; axis++) {
        const wing = axis === 2
        for (let i = 0; i < state.n; i++) {
          const h = at(i),
            t = Math.min(1, (seconds - h.time) / lifetime)
          const light = (1 - t) ** 2 * h.heat * (wing ? h.curve * 0.37 : axis === 0 ? 0.23 : 0.3)
          const radius = L * (wing ? 0.019 : 0.043) * (1 - 0.58 * t)
          const back = L * (wing ? 0.285 : 0.53 + 0.12 * power)
          pos
            .copy(h.p)
            .addScaledVector(h.back, back)
            .addScaledVector(h.up, L * (wing ? 0.01 : -0.012))
            .addScaledVector(h.side, L * s * (wing ? 0.372 : 0.116))
          if (!wing) {
            // 喷口附近仍受喷流约束，向后约一机长逐渐接入惯性轨迹。
            const distance = (seconds - h.time) * speed
            if (distance < L * 1.7) {
              tangent
                .copy(a.p)
                .addScaledVector(a.back, back + distance)
                .addScaledVector(a.up, -0.012 * L)
                .addScaledVector(a.side, L * s * 0.116)
              pos.lerp(tangent, Math.exp(-2.8 * (distance / L) ** 2))
            }
          }
          const axisV = axis === 0 ? h.side : h.up
          scratch.copy(pos).addScaledVector(axisV, -radius)
          points.setXYZ(count, scratch.x, scratch.y, scratch.z)
          points.setXYZ(count + 1, pos.x, pos.y, pos.z)
          scratch.copy(pos).addScaledVector(axisV, radius)
          points.setXYZ(count + 2, scratch.x, scratch.y, scratch.z)
          colors.setXYZ(count, 0, 0, 0)
          colors.setXYZ(count + 1, (wing ? 0.53 : 0.044) * light, (wing ? 0.82 : 0.48) * light, light)
          colors.setXYZ(count + 2, 0, 0, 0)
          if (i)
            for (let j = count; j < count + 2; j++) {
              ix[index++] = j - 3
              ix[index++] = j
              ix[index++] = j + 1
              ix[index++] = j - 3
              ix[index++] = j + 1
              ix[index++] = j - 2
            }
          count += 3
        }
      }
    }
  }
  function flush() {
    mesh.visible = index > 0
    if (index) {
      geom.setDrawRange(0, index)
      for (const a of [points, colors, geom.index]) {
        a.clearUpdateRanges()
        a.addUpdateRange(0, a === geom.index ? index : count * 3)
        a.needsUpdate = true
      }
    }
    count = index = 0
  }
  function reset() {
    paths.clear()
    count = index = 0
    mesh.visible = false
  }
  return { trail, flush, reset }
}

export function createAirframes(scene) {
  const root = new T.Group()
  root.name = '美国舰载机联队 · VX-31'
  root.visible = false
  scene.add(root)
  // 当前关卡为一艘旗舰与四艘航母、每舰四架。为增援保留实例槽位。
  const capacity = 48
  const hero = makeInterceptor()
  root.add(hero)
  const normal = model(false).children.map((mesh) => batch(root, mesh, capacity))
  const plume = batch(
    root,
    { geometry: plumeGeometry(), material: additive(), name: '双脉冲发动机' },
    capacity * 2,
  )
  plume.renderOrder = 3
  const paths = contrails(root, capacity)
  let seconds = 0
  const matrix = new T.Matrix4(),
    size = V(),
    pos = V(),
    brightness = new T.Color()
  function update(jets, dt, quality, focus) {
    let air = 0,
      nozzles = 0
    hero.visible = false
    seconds += dt
    for (const jet of jets) {
      if (!jet.alive || jet.phase === 'dead') continue
      const close = jet === focus
      const L = jet.length
      const thrust = jet.phase === 'standby' ? 0 : T.MathUtils.clamp(jet.thrust, 0, 1)
      // 冷机时仅保留低亮度航行灯，弹射后随推进器重新升温。
      const power = jet.phase === 'standby' ? 0.24 : 0.74 + 0.3 * thrust
      if (close) {
        hero.children[1].material.color.setScalar(power)
        hero.position.copy(jet.pos)
        hero.quaternion.copy(jet.quat)
        hero.scale.setScalar(L)
        hero.visible = true
      } else {
        matrix.compose(jet.pos, jet.quat, size.setScalar(L))
        for (const m of normal) m.setMatrixAt(air, matrix)
        normal[1].setColorAt(air, brightness.setScalar(power))
        air++
      }
      paths.trail(jet, dt, seconds, thrust, quality, close)
      if (thrust < 0.025) continue
      for (const s of [-1, 1]) {
        const pulse =
          1 +
          0.032 * Math.sin(seconds * 67 + jet.id * 6.18 + s * 0.85) +
          0.014 * Math.sin(seconds * 43 + jet.id)
        pos
          .set(-0.499, -0.012, s * 0.116)
          .multiplyScalar(L)
          .applyQuaternion(jet.quat)
          .add(jet.pos)
        size.set((0.075 + thrust) * pulse, 0.68 + 0.37 * thrust, 0.68 + 0.37 * thrust).multiplyScalar(L)
        matrix.compose(pos, jet.quat, size)
        plume.setMatrixAt(nozzles, matrix)
        plume.setColorAt(nozzles++, brightness.setScalar((0.21 + 0.75 * thrust) * pulse))
      }
    }
    for (const m of normal) finishBatch(m, air)
    if (air) normal[1].instanceColor.needsUpdate = true
    finishBatch(plume, nozzles)
    if (nozzles) plume.instanceColor.needsUpdate = true
    paths.flush()
    root.visible = air > 0 || hero.visible
  }
  function hide() {
    root.visible = false
  }
  function reset() {
    hide()
    seconds = 0
    paths.reset()
  }
  return { update, hide, reset }
}
