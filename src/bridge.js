// 舰艏 +X，右舷 +Z。表中尺寸用千分之一舰长，出口统一换算到 L=1。
// 所有座标相对原舰，不依赖世界坐标。每个锚点都沿用 yard.txt 的桥顶或转轴。
const pair = [-1, 1]
const ink = 0x111f30,
  glass = 0x254358,
  gunmetal = 0x485c71,
  alloy = 0x9eafbd
const pale = 0xe5edf0,
  gold = 0xe3b464,
  amber = 0xffc47a,
  copper = 0xc87540
const one = ([x, y, z]) => [x / 1000, y / 1000, z / 1000]

export function bridge(h, kit) {
  const { n, k } = h
  const capital = k < 2
  const signal = [0xff5341, 0x40baff, 0xffaf32, 0xbd8aff, 0x4bffd6][n]
  const trim = [0x942f28, 0x2b547b, 0x854932, 0x56527a, 0x266160][n]
  const box = (x, y, z, a, b, c, col) =>
    kit.box(x / 1000, y / 1000, z / 1000, a / 1000, b / 1000, c / 1000, col)
  const lamp = (x, y, z, a, b, c, col) =>
    kit.lamp(x / 1000, y / 1000, z / 1000, a / 1000, b / 1000, c / 1000, col)
  const rod = (p, q, r, col) => kit.beam(one(p), one(q), r / 1000, col, 6)
  const pipe = (p, q, r, col, sides = 12) => kit.tube(one(p), one(q), r / 1000, col, sides)
  const post = (x, y, z, height, r, col, sides) => pipe([x, y, z], [x, y + height, z], r, col, sides)

  // 伸缩天线的底座、绝缘环和端灯分别着色，短杆不装端灯。
  function whip(x, y, z, height, light) {
    post(x, y - 1, z, 5, 2.6, ink, 8)
    post(x, y + 3.4, z, height * 0.38, 1.65, alloy, 8)
    post(x, y + height * 0.38 + 1, z, 2.6, 1.95, trim, 8)
    rod([x, y + height * 0.38 + 3, z], [x, y + height, z], 0.89, pale)
    if (light) lamp(x, y + height, z, 3.3, 3.5, 3.3, light)
  }

  // 压力舱顶部的天线罩按纬圈分段，底部留一圈与舱壁分开的暗缝。
  function dome(x, y, z, r) {
    post(x, y - 1, z, r * 0.4 + 1, r * 0.82, gunmetal)
    post(x, y + r * 0.36, z, r * 0.22, r * 1.06, ink)
    for (let i = 0; i < 5; i++) {
      const a = i / 5,
        b = (i + 1) / 5
      post(
        x,
        y + (0.57 + a) * r,
        z,
        (b - a + 0.009) * r,
        r * Math.sqrt(1 - ((a + b) * 0.5) ** 2),
        i === 0 ? alloy : pale,
        16,
      )
    }
  }

  // 舰桥两侧检修廊。栏杆和斜支柱由同一组锚点生成。
  function balcony(x, y, z, length, half, col) {
    const count = Math.ceil(length / 15)
    for (const s of pair) {
      const edge = z + s * half
      box(x, y, z + s * (half - 5), length, 2.2, 11, col)
      for (let i = 0; i <= count; i++) {
        const a = x + length * (i / count - 0.5)
        rod([a, y, edge], [a, y + 7, edge], 0.57, alloy)
        if (i % 2 === 0 || i === count) rod([a, y, edge], [a, y - 8, edge - s * 13], 1, gunmetal)
      }
      for (const dy of [3.6, 7])
        rod(
          [x - length / 2, y + dy, edge],
          [x + length / 2, y + dy, edge],
          0.61,
          dy === 7 ? pale : alloy,
        )
      for (const t of pair) {
        const a = x + (t * length) / 2
        rod([a, y + 7, edge], [a, y + 7, edge - s * 9], 0.6, pale)
        rod([a, y, edge - s * 9], [a, y + 7, edge - s * 9], 0.6, alloy)
      }
    }
  }

  // 均匀分区的平面天线。axis 沿面板法线，背面紧贴原有结构。
  function array(x, y, z, axis, side, width, height, cols, rows, rim) {
    function tile(u, v, depth, w, h, d, col) {
      if (axis === 'x') box(x + side * depth, y + v, z + u, d, h, w, col)
      else box(x + u, y + v, z + side * depth, w, h, d, col)
    }
    tile(0, 0, 0, width + 2.4, height + 2.4, 2.6, rim)
    tile(0, 0, 1.9, width, height, 1.7, ink)
    const w = width / cols,
      a = height / rows
    for (let i = 0; i < cols; i++)
      for (let j = 0; j < rows; j++) {
        const u = w * (i + 0.5 - cols / 2),
          v = a * (j + 0.5 - rows / 2)
        tile(u, v, 2.99, w - 0.82, a - 0.84, 1.08, (i + j) % 3 === 0 ? 0x425f71 : glass)
      }
  }

  // 旗舰的中央桥顶有三对既有短杆，留出两侧空间，补齐支索、横撑与互连器。
  if (k === 0 && n !== 0) {
    for (const s of pair) {
      const z = 39 * s
      for (let i = 0; i < 3; i++) {
        const x = -113 + i * 24,
          top = 262.5 - i * 18
        box(x, 204, z, 11, 6, 11, gunmetal)
        box(x, 207.8, z, 9, 2, 9, trim)
        box(x, top - 10, z, 7, 3, 8, ink)
        rod([x, top - 11, z], [x - 13, 202, s * 30], 0.74, alloy)
        if (i !== 2) {
          rod([x, top - 11, z], [x + 24, top - 29, z], 0.91, gunmetal)
          rod([x, top - 17, z], [x + 24, top - 35, z], 0.66, alloy)
        }
      }
    }
  }

  if (n === 0) {
    // 昆仑、天山系。前塔金檐、后塔银檐，各有独立的四面阵。
    function lantern(x, y, forward) {
      const rim = forward ? gold : pale
      const tall = forward || k === 1
      const H = tall ? 29 : k === 4 ? 15 : 21
      const width = forward ? 47 : 42,
        depth = forward ? 59 : 49
      box(x, y + 0.3, 0, width + 10, 3, depth + 5, ink)
      box(x, y + 3.2, 0, width + 5, 3.2, depth + 2, rim)
      box(x, y + 4 + H / 2, 0, width, H, depth, gunmetal)
      for (const s of pair) {
        array(
          x + (s * width) / 2,
          y + 4 + H / 2,
          0,
          'x',
          s,
          depth - 9,
          H - 5,
          tall ? 7 : 5,
          tall ? 4 : 2,
          alloy,
        )
        array(
          x,
          y + 4 + H / 2,
          (s * depth) / 2,
          'z',
          s,
          width - 9,
          H - 5,
          tall ? 6 : 4,
          tall ? 4 : 2,
          alloy,
        )
        for (const t of pair) {
          const p = [x + s * (width / 2 + 0.4), y + 3, t * (depth / 2 + 0.4)]
          rod(p, [p[0], y + 5 + H, p[2]], 1.82, trim)
          rod([p[0], y + H - 5, p[2]], [p[0] + s * 5, y + H + 6, p[2] + t * 6], 1.45, rim)
        }
      }
      const cornice = y + H + 4
      box(x, cornice, 0, width + 13, 3.6, depth + 15, trim)
      box(x, cornice + 2.4, 0, width + 15, 1.8, depth + 17, rim)
      box(x, cornice + 4.9, 0, width, 3.4, depth - 3, ink)
      box(x, cornice + 7, 0, width - 5, 2.2, depth - 7, alloy)
      for (const s of pair) {
        for (let j = -2; j <= 2; j++) {
          const a = x + j * 7
          box(a, cornice + 4.8, s * (depth / 2 + 1), 4.6, 3.4, 5.3, gunmetal)
          if (j === 0 || Math.abs(j) === 2)
            lamp(a, cornice + 4.8, s * (depth / 2 + 3.9), 3, 1.9, 1, amber)
        }
        if (tall) {
          whip(x - 16, cornice + 3, s * (depth / 2 + 2), 26)
          whip(x + 16, cornice + 3, s * (depth / 2 + 2), 18)
        }
      }
      post(x, cornice + 7, 0, 5, 14, trim, 8)
      post(x, cornice + 11.8, 0, 4, 11, gold, 8)
      post(x, cornice + 15.6, 0, 6, 7.8, gunmetal, 8)
      post(x, cornice + 21, 0, 2.7, 9, pale, 8)
      whip(x, cornice + 23, 0, tall ? 36 : 19, signal)
    }
    // 贴合旧塔的锥度。塔脚到塔尖的横截面按 1 → .62 收窄。
    function flanks(x, base, height, width, depth) {
      const zAt = (y) => depth * 0.5 * (1 - (0.38 * (y - base)) / height)
      const xAt = (y) => width * 0.5 * (1 - (0.62 * (y - base)) / height)
      const lo = base + height * 0.29,
        hi = base + height * 0.72
      for (const s of pair) {
        for (const t of pair) {
          const edge = (y) => [x + t * xAt(y) * 0.58, y, s * zAt(y)]
          rod(edge(lo), edge(hi), 1.65, gold)
          const corner = (y) => [x + t * xAt(y) * 0.88, y, s * zAt(y) * 0.75]
          rod(corner(lo), corner(hi), 1.85, gunmetal)
        }
        for (let i = 0; i < 8; i++) {
          const y = lo + ((hi - lo) * (i + 0.5)) / 8
          box(x, y, s * zAt(y), xAt(y) * 0.91, (hi - lo) / 11, 3.4, i === 6 ? trim : ink)
        }
      }
    }
    flanks(-187, 77.5, 143, 145, 114)
    lantern(-187, 223, false)
    if (k === 0) {
      flanks(-92, 197, 84, 136, 136)
      lantern(-92, 294.5, true)
    }
    return
  }

  if (n === 1) {
    // 远星系。原有 T 形短桅作为首层横梁，四根桁柱独立由桥顶向内收束。
    const x = capital ? -209 : k === 5 ? -193 : -107,
      z = capital ? 148 : k === 2 ? -58 : 52
    const y = capital ? 217 : 193
    const tiers = capital ? 5 : k === 4 ? 3 : 4
    const height = tiers * 13
    const node = (j, s, t) => [
      x + s * (19 - (j / tiers) * 12),
      y + 13 * j,
      z + t * (15 - (j / tiers) * 9),
    ]
    for (let i = 0; i < tiers; i++) {
      for (const s of pair)
        for (const t of pair) {
          const p = node(i, s, t),
            q = node(i + 1, s, t)
          rod(p, q, 1.65, pale)
          rod(p, i % 2 === 0 ? node(i + 1, -s, t) : node(i + 1, s, -t), 1, alloy)
          if (s === 1) rod(q, node(i + 1, -s, t), 0.98, gunmetal)
          if (t === 1) rod(q, node(i + 1, s, -t), 0.98, gunmetal)
          if (i === 0) box(p[0], p[1], p[2], 6, 4, 6, ink)
        }
    }
    const cap = y + height
    box(x, cap, z, 23, 3, 20, ink)
    box(x, cap + 2, z, 26, 2, 21, pale)
    post(x, cap + 2, z, 8, 7, trim)
    post(x, cap + 9, z, 4, 9, gunmetal)
    const span = capital ? 106 : k === 4 ? 57 : 76
    box(x, cap + 14, z, 8, 8, span, gunmetal)
    for (const s of pair) {
      array(
        x + s * 4,
        cap + 14,
        z,
        'x',
        s,
        span - 6,
        capital ? 15 : 11,
        capital ? 15 : 10,
        capital ? 3 : 2,
        alloy,
      )
      box(x, cap + 14, z + s * span * 0.5, 14, 17, 4, pale)
      rod([x, cap + 4, z], [x, cap + 12, z + s * span * 0.46], 1.15, pale)
      if (capital) whip(x, cap + 22, z + s * span * 0.5, s > 0 ? 23 : 14, s > 0 ? signal : amber)
      const end = z + s * 31
      box(x, y + 32, end, 15, 13, 7, trim)
      rod([x, y + 6, z + s * 8], [x, y + 30, end], 1.2, alloy)
      post(x, y + 38, end, 7, 3.4, pale)
      lamp(x, y + 46, end, 3.8, 3.5, 3.8, signal)
    }
    post(x, cap + 17, z, 12, 4.3, gunmetal)
    whip(x, cap + 28, z, capital ? 39 : 25, signal)
    // 前部空白平台布置两种不同口径的雷达罩，保留右舷和左舷的原有长窗。
    const deck = y - 25.5
    const cx = x + 24
    balcony(cx, deck - 1, z, 142, 50, pale)
    dome(x + 75, deck, z - 14, capital ? 15 : 11)
    dome(x + 48, deck, z + 15, capital ? 11 : 8)
    box(x + 74, deck + 2, z + 14, 20, 5, 18, trim)
    for (let j = 0; j < 5; j++) box(x + 66 + j * 4, deck + 5, z + 14, 1.9, 2.3, 14, alloy)
    for (const s of pair) {
      array(x - 9, deck - 57, z + s * 48, 'z', s, 29, 23, 5, 4, alloy)
      whip(x - 42, deck, z + s * 25, capital ? 46 : 32)
      if (capital) {
        whip(x - 31, deck, z + s * 25, 31)
        rod([x - 42, deck + 22, z + s * 25], [x - 31, deck + 19, z + s * 25], 0.7, pale)
      }
      // 舰桥背面长窗和栏杆从默认尾斜视角可见。
      for (let j = 1; j <= 5; j++)
        lamp(x - 52, deck - 19.5, z + s * (j * 6.7 - 2.5), 2.6, 5, 4.4, j === 1 ? amber : signal)
    }
    if (k === 0) {
      // 旗舰中央的指挥席与飞行控制塔分开。
      box(-90, 205, 0, 95, 6, 61, trim)
      box(-90, 216, 0, 75, 18, 54, gunmetal)
      box(-90, 227, 0, 89, 8, 60, ink)
      box(-90, 232, 0, 94, 3, 64, pale)
      for (const s of pair) {
        array(-90, 215, 27 * s, 'z', s, 61, 12, 10, 2, alloy)
        for (let j = -6; j <= 6; j++)
          lamp(-90 + j * 6, 227, 30 * s, 4, 3, 1.4, j % 3 === 0 ? amber : signal)
        dome(-90 + s * 25, 233, 0, 13)
      }
      whip(-90, 233, 0, 50, signal)
    }
    return
  }

  if (n === 2) {
    // 极昼系的塔冠与既有散热筒共用同一斜轴，内圈仅占开口，保留黑色外沿。
    const maxH = [318, 225, 249, 215, 199, 241][k]
    const sn = Math.sin(0.18),
      cs = Math.cos(0.18)
    for (let j = 0; j < 3; j++) {
      const len = maxH - 120 - 16 * Math.abs(1 - j)
      const pt = (u, r, a) => [
        -391 + 91 * j - (len + u) * sn + r * cs * Math.cos(a),
        120 + (len + u) * cs + r * sn * Math.cos(a),
        r * Math.sin(a),
      ]
      const axis = (u) => pt(u, 0, 0)
      pipe(axis(2), axis(4.8), 25.5, copper, 16)
      pipe(axis(4.1), axis(5.3), 21.5, ink, 16)
      pipe(axis(5), axis(8.5), 7.7, gunmetal)
      for (let i = 0; i < 12; i++) {
        const a = (Math.PI * i) / 6
        rod(pt(8, 6.7, a), pt(4, 23, a + 0.25), 1.65, i % 2 === 0 ? alloy : copper)
        rod(pt(-21, 34.4, a), pt(1, 34.4, a), 1.48, gunmetal)
        if (capital && i % 2 === 0) {
          rod(pt(-44, 31, a), pt(-22, 34.3, a), 2, copper)
          rod(pt(-58, 30, a), pt(-44, 31, a), 2, gunmetal)
        }
      }
    }
    // 暴风级让出前甲板，天线塔移至中后部。其余护航舰沿用艏楼。
    const x = k === 0 ? -90 : k === 2 ? -87 : 223
    const y = k === 0 ? 202.5 : k === 2 ? 140 : 161
    if (k === 2) {
      box(x, 93, 0, 81, 45, 64, gunmetal)
      box(x, 116, 0, 98, 9, 84, copper)
      box(x, 127, 0, 103, 15, 91, ink)
      box(x, 137, 0, 109, 7, 93, 0xe3d6b8)
      for (const s of pair) {
        for (let i = -6; i <= 6; i++) lamp(x + i * 7.4, 127, s * 45.5, 4.7, 5.5, 2, signal)
        array(x, 94, s * 32, 'z', s, 48, 22, 6, 3, alloy)
      }
    }
    // 以同一组局部坐标放样抛物网、方位轴和馈源，避免碟边悬空。
    const radius = [55, 48, 41, 36, 29, 37][k]
    const centerY = y + radius * 1.46 + 12
    const az = k === 0 ? -0.28 : 0.04,
      tilt = 0.46
    const ca = Math.cos(az),
      sa = Math.sin(az),
      ct = Math.cos(tilt),
      st = Math.sin(tilt)
    function dish(u, v, depth) {
      const dz = depth * ct - v * st
      return [x + u * ca + dz * sa, centerY + v * ct + depth * st, -u * sa + dz * ca]
    }
    const point = (r, a) =>
      dish(radius * r * Math.cos(a), radius * r * Math.sin(a), radius * (0.32 * r * r - 0.21))
    const slices = capital ? 24 : 16,
      bands = capital ? 5 : 4
    const delta = (Math.PI * 2) / slices
    const baseY = y + 15
    post(x, y - 5, 0, 11, 27, trim, 16)
    post(x, y + 5, 0, 5, 30, gunmetal, 16)
    post(x, y + 9, 0, 7, 24, copper, 16)
    post(x, y + 15, 0, 6, 18, ink, 16)
    for (const s of pair) {
      // 仰角轴止于碟背，支架从基座两侧托住转轴。
      const lug = dish(radius * 0.45 * s, 0, -radius * 0.32)
      pipe(dish(radius * 0.45 * s, 0, -radius * 0.11), lug, 6.4, trim)
      pipe(
        dish(radius * 0.42 * s, 0, -radius * 0.33),
        dish(radius * 0.57 * s, 0, -radius * 0.33),
        7.3,
        copper,
      )
      for (const t of pair) {
        const a = [x + s * 13, baseY + 3, t * 10]
        rod(a, lug, 3.1, alloy)
        rod([x + s * 15, baseY + 2, t * 7], dish(-s * radius * 0.34, 0, -radius * 0.32), 1.1, gunmetal)
      }
    }
    pipe(dish(-radius * 0.47, 0, -radius * 0.32), dish(radius * 0.47, 0, -radius * 0.32), 4.4, gunmetal)
    pipe(dish(0, 0, -radius * 0.34), dish(0, 0, -radius * 0.09), radius * 0.19, copper)
    pipe(dish(0, 0, -radius * 0.1), dish(0, 0, -radius * 0.065), radius * 0.13, ink)
    for (let i = 0; i < slices; i++) {
      const a = i * delta
      for (let j = 1; j <= bands; j++) {
        const r = j / bands,
          p = point(r, a)
        rod(p, point(r, a + delta), j === bands ? 2.05 : 0.87, j === bands ? copper : alloy)
        if (j > 1 || i % 2 === 0)
          rod(
            point((j - 1) / bands, a),
            p,
            i % 3 === 0 ? 1.25 : 0.83,
            i % 3 === 0 ? 0xead9b8 : gunmetal,
          )
      }
      if (i % (slices / 4) === 0) {
        rod(point(1, a), dish(0, 0, radius * 0.54), 1.05, pale)
        rod(point(1, a), dish(0, 0, -radius * 0.31), 1.58, copper)
      }
    }
    pipe(dish(0, 0, radius * 0.42), dish(0, 0, radius * 0.56), 4.6, gunmetal)
    pipe(dish(0, 0, radius * 0.55), dish(0, 0, radius * 0.62), 5.7, copper)
    lamp(...dish(0, 0, radius * 0.62), 4.8, 4.8, 4.8, signal)
    return
  }

  if (n === 3) {
    // 王冠系的十字桅变成左右两片独立大阵面。远征级后岛朝向舰尾。
    function island(x, top, z, f, span) {
      const reach = span * 0.42
      const cabin = x + 24 * f,
        deck = top + 12.5
      const end = reach - 5
      for (const s of pair) {
        const mid = z + s * reach * 0.54
        for (const t of pair)
          array(x + t * 13, top + 59, mid, 'x', t, reach * 0.81, 19, capital ? 7 : 5, 3, gold)
        // 支撑杆在中轴处避开原本的紫色识别灯。
        for (const t of pair) {
          rod([x + t * 17, top + 30, z + s * 13], [x + t * 8, top + 50, z + s * end], 1.66, gold)
          rod([x + t * 6, top + 70, z + s * end], [x + t * 5, top + 81, z + s * 7], 1.16, pale)
        }
        box(x, top + 60, z + s * reach, 24, 27, 5, trim)
        post(x, top + 71, z + s * reach, 6, 6, gold)
        whip(x, top + 76, z + s * reach, capital ? 27 : 19, amber)
        for (let j = 0; j < 4; j++) {
          const a = z + s * (9 + ((end - 9) * j) / 3)
          rod([x, top + 70, a], [x, top + 77 + 3 * j, a], 1.2, alloy)
        }
        // 观察甲板两侧借原有窗顶承重，金色水平分割线与舰艉呼应。
        const p = span * 0.265
        const radius = capital ? 12 : 9
        dome(x + f * 55, deck, z + s * p, radius)
        box(x + f * 76, deck + 1, z + s * p, 9, 4, 15, gunmetal)
        for (let j = 0; j < 3; j++)
          box(x + f * 76, deck + 3.6, z + s * p - 4 + j * 4, 7, 1.9, 1.8, gold)
        whip(x - f * 39, deck, z + s * p, s < 0 ? 26 : 36)
      }
      balcony(cabin, deck - 0.8, z, 130, span / 2 + 6, gold)
      // 两个斜撑环抱原有横梁和信标，雷达头由桁架托起。
      const bearing = top + 94
      for (const s of pair) {
        rod([x, top + 68, z + s * 24], [x, bearing, z + s * 5], 2.1, alloy)
        rod([x, top + 69, z + s * 12], [x, bearing, z + s * 5], 1.28, trim)
      }
      post(x, bearing - 2, z, 5, 10, gunmetal)
      if (f < 0 || k === 5) {
        dome(x, bearing + 2, z, 14)
      } else {
        post(x, bearing + 2, z, 5, 12, gold)
        box(x, bearing + 11, z, 8, 10, capital ? 54 : 42, trim)
        for (const s of pair) {
          array(x + 4 * s, bearing + 11, z, 'x', s, capital ? 50 : 38, 8, 8, 1, pale)
          box(x, bearing + 12, z + s * (capital ? 26 : 20), 10, 13, 4, gold)
        }
        post(x, bearing + 16, z, 5, 5, alloy)
        lamp(x, bearing + 22, z, 4, 5, 4, signal)
      }
    }
    if (k === 0) {
      island(-21, 287, 0, 1, 162)
      for (const s of pair) {
        const z = 127 * s
        // 外桅低于中桅。环形边栏和顶端测距仪让两座副塔从舰艉也容易辨认。
        balcony(-246, 280, z, 96, 50, gold)
        for (const t of pair) {
          const x = -246 + t * 31
          dome(x, 280.5, z, 11)
          for (const q of pair) {
            const a = [x, 280.5, z + q * 24]
            rod(a, [-246, 309, z + q * 6], 1.56, pale)
            rod(a, [x, 280.5, z], 1.2, gold)
          }
          box(-246, 299, z + t * 25, 15, 13, 29, trim)
          array(-246, 299, z + t * 25, 'x', t, 25, 10, 5, 2, gold)
          rod([-246, 281, z + t * 17], [-246, 295, z + t * 34], 1.5, alloy)
          whip(-246, 305, z + t * 34, 21, amber)
        }
      }
    } else if (k === 1) {
      island(123, 269, 151, 1, 106)
      island(-190, 239, 151, -1, 120)
    } else island(k === 5 ? -283 : -138, [0, 0, 233, 200, 169, 208][k], 0, 1, k === 2 ? 202 : 136)
    return
  }

  // 晨曦系。双环经纬仪用两圈相互倾斜的导轨，四联镜头固定在共同的旋转轴上。
  const pearl = 0xedf3ed,
    blue = 0x254d9f,
    red = 0xd64b4c
  const cx = [-90, 139, -98, 76, 21, -96][k],
    z = k === 1 ? 166 : 0
  const x = k === 0 ? cx : cx - 18
  const deck = k === 0 ? 202.5 : k === 1 ? 215.5 : 151.5
  const top = k === 0 ? deck : [0, 293, 240, 223, 205, 216][k]
  if (k !== 0) {
    const H = top - deck
    for (const s of pair) {
      array(x, deck + H * 0.48, z + 22 * s, 'z', s, 33, H * 0.56, 5, capital ? 7 : 4, alloy)
      for (const t of pair) {
        const p = x + t * 20
        rod([p, deck, z + s * 22], [p, top - 12, z + s * 22], 1.72, t < 0 ? blue : red)
      }
      // 航母舰岛的中轴与直通放飞轨仅隔百米分之一舰长级的余量。
      dome(cx + 52, deck, z + s * 16, 11)
      whip(cx - 60, deck, z + s * 20, capital ? 49 : 31, s < 0 ? signal : null)
    }
    box(cx + 26, deck + 2, z, 26, 5, 43, gunmetal)
    for (let i = 0; i < 4; i++) box(cx + 17 + i * 6, deck + 5, z, 3, 2.3, 32, pearl)
  } else {
    // 两座前置光学塔上的反向测角头，均在原有四束镜筒的后方。
    for (let j = 0; j < 2; j++) {
      const a = 299 - j * 164,
        b = 105 + j * 63
      for (const s of pair) {
        const v = s * 45
        box(a - 40, b + 35, v, 30, 8, 15, trim)
        for (let i = 0; i < 3; i++) box(a - 49 + i * 9, b + 40, v, 8, 3, 13, [blue, pearl, red][i])
        pipe([a - 49, b + 46, v], [a - 29, b + 46, v], 6, alloy)
        pipe([a - 53, b + 46, v], [a - 47, b + 46, v], 7.1, ink)
        lamp(a - 53, b + 46, v, 2.3, 6.8, 6.8, signal)
      }
    }
  }
  const r = [53, 35, 34, 29, 24, 31][k]
  const c = top + r + 19
  const yaw = -0.59
  const ca = Math.cos(yaw),
    sa = Math.sin(yaw)
  function cradle(a, u, v) {
    return [x + ca * a - sa * u, c + v, z + sa * a + ca * u]
  }
  // 外圈的侧向承架从原有顶灯两旁起步，透空的中心留下完整光路。
  for (const s of pair) {
    const lug = cradle(0, (r + 2) * s, 0)
    pipe(cradle(0, (r - 4) * s, 0), cradle(0, (r + 6) * s, 0), 5.5, trim)
    pipe(cradle(0, (r + 5) * s, 0), cradle(0, (r + 8) * s, 0), 4.6, s < 0 ? blue : red)
    const leg = cradle(0, 18 * s, top - c)
    post(leg[0], leg[1] - 1, leg[2], 7, 6.3, gunmetal)
    const knee = cradle(0, r * 0.89 * s, -r * 0.58)
    rod(leg, knee, 3.1, pearl)
    rod(knee, lug, 3.1, pearl)
    for (const t of pair) {
      const toe = cradle(10 * t, 14 * s, top - c)
      rod(toe, knee, 1.55, alloy)
      rod(toe, leg, 1.65, gunmetal)
    }
  }
  const segments = capital ? 32 : 24
  for (let ring = 0; ring < 2; ring++) {
    const radius = ring === 0 ? r : r * 0.78
    const angle = ring === 0 ? 0 : 1.11
    const point = (i, offset = 0) => {
      const a = (Math.PI * 2 * i) / segments
      const u = Math.cos(a) * radius
      return cradle(u * Math.sin(angle) + offset, u * Math.cos(angle), radius * Math.sin(a))
    }
    for (let i = 0; i < segments; i++) {
      const metal = ring === 0 ? pearl : trim
      rod(point(i), point(i + 1), ring === 0 ? 2.38 : 1.84, metal)
      if (!ring) {
        rod(point(i, -4.1), point(i + 1, -4.1), 1.18, alloy)
        if (i % 2 === 0) rod(point(i), point(i, -4.1), 1.41, gunmetal)
        if (i % (segments / 8) === 0) {
          const p = point(i)
          lamp(...p, 4.6, 4.6, 4.6, i === segments / 4 ? amber : signal)
        }
      }
    }
  }
  for (const s of pair) {
    pipe(cradle(0, 0, s * r), cradle(0, 0, s * r * 0.74), 3.4, alloy)
    rod(cradle(0, 0, s * r * 0.78), cradle(0, 0, 0), 1.65, pearl)
  }
  pipe(cradle(-10, 0, 0), cradle(3, 0, 0), r * 0.3, gunmetal, 16)
  pipe(cradle(-11, 0, 0), cradle(-9, 0, 0), r * 0.24, blue, 16)
  pipe(cradle(2, 0, 0), cradle(6, 0, 0), r * 0.31, pearl, 16)
  for (const s of pair)
    for (const t of pair) {
      const u = s * r * 0.12,
        v = t * r * 0.12
      pipe(cradle(5, u, v), cradle(11, u, v), r * 0.106, ink)
      pipe(cradle(10, u, v), cradle(12, u, v), r * 0.087, trim)
      lamp(...cradle(12, u, v), r * 0.118, r * 0.118, r * 0.118, signal)
    }
}
