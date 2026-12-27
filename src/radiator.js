// 舰腹热控系统。+X 指向舰艏，-Y 指向舰底。设计尺寸以千分之一舰长为单位，
// 交给 kit 时换算为 L=1。支座、管夹和换热板都随所属舰体局部变换。
// 构造参考 NASA ISS 主桁架和热控手册第 15 页的边缘集管、软接头和隔离阀。
// https://www.nasa.gov/international-space-station/integrated-truss-structure/
// https://www.nasa.gov/pdf/473486main_iss_atcs_overview.pdf#page=15
export function radiator(h, kit) {
  const { n, k } = h
  const unit = (v) => v * 0.001
  function box(x, y, z, w, d, t, color) {
    kit.box(unit(x), unit(y), unit(z), unit(w), unit(d), unit(t), color)
  }
  function beam(a, b, r, color) {
    kit.beam(a.map(unit), b.map(unit), unit(r), color, 5)
  }
  function pipe(a, b, r, color, sides = 8) {
    kit.tube(a.map(unit), b.map(unit), unit(r), color, sides)
  }
  function light(x, y, z, w, t) {
    kit.lamp(unit(x), unit(y), unit(z), unit(w), 0.0012, unit(t), signal)
  }
  const graphite = 0x17212e,
    web = 0x455366,
    alloy = 0x91a7b6,
    porcelain = 0xe1e6e6
  const shell = [0x9f3429, 0x395c86, 0x784630, 0x514d73, 0x1e696b][n]
  const clasp = [0xe3ac4f, 0xffbb50, 0xdf7f40, 0xe0bb75, 0x71c1b7][n]
  const signal = [0xff6648, 0x5abfff, 0xffb43a, 0xc79bff, 0x54f4d3][n]
  const enamel = [0xcedae1, 0xebf4f7, 0xd2c4a7, 0xc4c4dc, 0xeaf5ec][n]
  const sides = [-1, 1]
  const keel = n === 0
  const start = [-357, -353, -325, -302, -287, -335][k]
  const finish = Math.min([29, 108, 90, 42, -4, 59][k], keel ? -99 : n === 3 ? 24 : 120)
  const count = [8, 8, 6, 5, 4, 6][k]
  const inner = keel ? 24 : n === 2 ? 18 : 12
  const width = Math.min(
    [23, 51, 45, 37, 32, 43][k] + (keel ? 0 : 11),
    (k === 0 ? 48 : n === 2 ? 55 : k === 5 ? 70 : 78) - inner,
  )
  const level = keel ? -114 : -93

  // 左右两组独立回路。进液端与回液端都收进带截止阀的泵箱，防止管道悬空。
  // 在主桁架上方接入舰底，边缘留出软接头，横向短管把相邻冷板接回集管。
  function array(side, a, b, y, root, reach, panels, roof, outer = false) {
    const step = (b - a) / panels
    const px = a - 19,
      pz = side * (root + 8),
      z = side * root
    function edge(i) {
      const t = i / panels
      const shape = [
        1 - 0.26 * t,
        1,
        1 - 0.08 * (i % 2),
        0.96,
        0.62 + 0.38 * Math.sin(Math.PI * (0.12 + t * 0.85)),
      ]
      return side * (root + reach * shape[n])
    }
    box(px, (roof + y) / 2, pz, 35, roof - y + 2, 17, web)
    box(px, y - 1.7, pz, 30, 3.9, 15, shell)
    pipe([px, y, pz], [px, y - 5, pz], 6.6, graphite, 12)
    pipe([px, y - 5, pz], [px, y - 6.4, pz], 5.1, clasp, 12)
    box(px, y - 6.6, pz, 6, 0.9, 1.6, graphite)
    light(px - 11, y - 4, pz, 2.3, 7)
    for (const i of [0, 1]) {
      const port = z + side * (i ? 13 : 3)
      const end = i ? edge(0) : z
      const elbow = (u) => [a - 9 + u * 9, y, port + u * (end - port)]
      pipe(elbow(0), elbow(1), 1.85, i ? alloy : clasp)
      pipe(elbow(0.48), elbow(0.68), 2.45, graphite)
    }
    for (let i = 0; i <= panels; i++) {
      const x = a + step * i,
        tip = edge(i)
      const mount = z + side * 5
      // 每根横梁由内侧座和斜撑承载。交替方向的腹杆将剪力导回舰体。
      box(x, roof - 1.5, mount, 7, 5.8, 8, web)
      beam([x, roof - 2, mount], [x, y, tip], 1.48, alloy)
      beam([x, roof - 2, mount], [x, y, z], 1.35, web)
      pipe([x, y, z], [x, y, tip], 1.55, graphite)
      pipe([x, y, z - side], [x, y, z + 4 * side], 2.35, clasp)
      pipe([x, y, tip - 3 * side], [x, y, tip + side], 2.15, alloy)
      if (i === panels) break
      const mid = x + step / 2,
        next = edge(i + 1)
      const span = Math.min(Math.abs(tip - z), Math.abs(next - z))
      const center = z + (side * span) / 2
      beam([x, y, z], [mid, roof - 1, mount], 1.1, alloy)
      beam([mid, roof - 1, mount], [x + step, y, z], 1.1, alloy)
      pipe([x, y, z], [x + step, y, z], 1.75, n === 2 ? clasp : web)
      pipe([x, y, tip], [x + step, y, next], 1.55, shell)
      // 外缘桁架斜向内收，三角形上弦同时保护回流管。管箍的位置沿折线取样，
      // 让弧形和收尖的阵列也能在近距离保持连续。
      const chord = (t) => [x + step * t, roof - 3.5, tip + (next - tip) * t - side * 3]
      pipe(chord(0), chord(1), 1.55, n === 2 ? clasp : alloy)
      pipe(chord(0.42), chord(0.58), 2.15, graphite)
      beam([x, y, tip], chord(0.5), 1.15, shell)
      beam(chord(0.5), [x + step, y, next], 1.15, shell)
      if (i % 2 === 0) {
        beam(chord(0), [x, y, tip], 1.6, web)
        pipe(chord(0.03), chord(0.12), 2.1, clasp)
      }
      if (i === panels - 1) beam(chord(1), [x + step, y, next], 1.6, web)
      // 隔热背框和搪白辐射面之间留出深色台阶。面板短边间有真实缝隙。
      box(mid, y + 0.5, center, step - 3.2, 2.8, span - 2.4, graphite)
      box(mid, y - 1, center, step - 6, 1.8, span - 5.5, i % 3 ? enamel : porcelain)
      const ribs = outer ? 3 : [3, 5, 2, 3, 4][n]
      for (let r = 1; r <= ribs; r++) {
        const u = mid + (r / (ribs + 1) - 0.5) * (step - 6)
        box(u, y - 2, center, 0.95, 0.7, span - 6.5, alloy)
      }
      const band = n === 4 && i < 3 ? [0x2c5296, porcelain, 0xd54441][i] : shell
      box(x + 4.6, y - 2.1, center, 2.8, 0.9, span - 5, band)
      if (!outer && (i % 3 === 0 || i === panels - 1)) {
        const v = (tip + next) / 2
        box(mid, y, v, 10, 4.3, 4.8, graphite)
        light(mid, y - 2.4, v, 6, 1.6)
      }
    }
  }

  for (const side of sides) array(side, start, finish, level, inner, width, count, keel ? -99 : -77)

  // 中轴空间。昆仑系保留原尖底，沿收束的两侧加包边。极昼系使用铜箍蓄液筒；
  // 其余舰型在双列管道间保留可从舰腹检修的三角桁架。
  if (keel) {
    for (const side of sides) {
      const rail = (t) => [-364 + 342 * t, -136.5 + 12.9 * t, side * (13.5 - 5 * t)]
      beam(rail(0), rail(1), 1.9, alloy)
      for (let i = 0; i < 7; i++) {
        const [x, y, z] = rail((i + 0.5) / 7)
        const foot = [x - 6, y + 9, z + side * 4]
        beam([x, y, z], foot, 2.8, i % 3 === 0 ? clasp : shell)
        box(x, y - 0.3, z, 8, 3.9, 4.2, shell)
      }
    }
  } else if (n === 2) {
    const sections = k === 4 ? 2 : 3
    const stride = (finish - start) / sections
    pipe([start - 17, -84, 0], [finish + 3, -84, 0], 5.7, web)
    for (let i = 0; i < sections; i++) {
      const x = start + i * stride
      pipe([x + 6, -85, 0], [x + stride - 6, -85, 0], 11.8, enamel, 12)
      for (const side of sides) {
        const u = x + stride / 2 + (stride / 2 - 15) * side
        pipe([u - 4, -85, 0], [u + 4, -85, 0], 13.3, graphite, 12)
        pipe([u - 2, -85, 0], [u + 2, -85, 0], 14, clasp, 12)
        pipe([u, -91, 8 * side], [u, level, inner * side], 2, alloy)
      }
    }
  } else {
    for (const side of sides) {
      const z = side * 7
      box((start + finish) / 2, -80, z, finish - start + 6, 3, 4, graphite)
      pipe([start, -87, z], [finish, -87, z], 1.7, alloy)
      for (let i = 0; i <= count; i++) {
        const x = start + (i * (finish - start)) / count
        beam([x, -80, z], [x, -87, z], 1.65, shell)
        beam([x, -87, z], [x, -92, 0], 1.45, clasp)
        if (i < count) {
          const next = x + (finish - start) / count
          beam([x, -87, z], [(x + next) / 2, -92, 0], 1.12, alloy)
          beam([(x + next) / 2, -92, 0], [next, -87, z], 1.12, alloy)
        }
      }
    }
    pipe([start, -92, 0], [finish, -92, 0], 1.8, web)
  }

  if (k === 0) {
    // 旗舰原有九道腹肋的下缘依正弦包络起伏。各自配一排辐射片，
    // 冷却管沿两肋底面间架空，管桁不堵住中间的观察缝。
    for (const side of sides) {
      const bottom = (i) => -96 - 31 * Math.sin(i * 0.42)
      for (let i = 0; i < 9; i++) {
        const x = -360 + 75 * i,
          y = bottom(i)
        box(x, y - 0.5, 111 * side, 33, 2.3, 114, graphite)
        for (let j = 0; j < 3; j++) {
          const z = side * (81 + 30 * j)
          box(x, y - 2.2, z, 28, 1.7, 26, j === 1 ? enamel : alloy)
          box(x, y - 3.3, z, 3.8, 1.1, 27, shell)
        }
        for (const t of [61, 161]) {
          const z = side * t
          box(x, y - 2, z, 23, 5, 7, t === 61 ? web : clasp)
          if (i === 8) continue
          const next = bottom(i + 1)
          pipe([x, y - 2, z], [x + 75, next - 2, z], 1.8, t === 61 ? alloy : web)
          beam([x + 16, y + 15, z], [x + 59, next - 1, z], 1.4, alloy)
        }
      }
    }
  } else if (k === 1) {
    // 航母双机库下另有两列较宽的冷板。冰原级避开下排推进筒与外箍。
    for (const side of sides)
      array(side, -329, 226, -83, n === 2 ? 176 : 105, n === 2 ? 19 : 86, 8, -70, true)
  } else if (k === 5) {
    // 补给舱以中央双线接驳，每个货舱的换热器独立固定。拆卸时仅需解开对应两组快接头。
    for (const side of sides) {
      for (let j = 0; j < 5; j++) {
        const x = -305 + 149 * j,
          z = 142 * side
        box(x, -119, z, 110, 3.5, 66, web)
        box(x, -121, z, 72, 2.6, 45, graphite)
        for (let i = -3; i <= 3; i++) box(x + i * 9, -123, z, 5, 2.7, 38, i ? alloy : clasp)
        for (const t of sides) {
          const v = z + 27 * t
          pipe([x - 49, -122, v], [x + 49, -122, v], 2.6, enamel)
          for (const u of sides) box(x + u * 42, -122, v, 8, 7, 8, shell)
        }
        pipe([x - 48, -122, z - 27], [x - 48, -122, z + 27], 2.6, alloy)
        box(x + 48, -122, z, 11, 6.5, 59, shell)
        light(x + 48, -125.4, z, 3, 16)
      }
    }
  }

  if (n === 3) {
    // 王冠系前部的梳齿各自参与碰撞。在齿面上敷设回形管和包边，不跨越原有齿隙。
    const depth = [154, 90, 128, 103, 83, 115][k]
    for (let j = 0; j < (k === 4 ? 3 : 6); j++) {
      const x = 71 + j * 46,
        end = -49 - depth + 11 * j
      box(x, end - 0.4, 0, 21, 2.3, 43, clasp)
      box(x, end - 1.8, 0, 14, 1.7, 35, graphite)
      if (end > -101) continue
      for (const side of sides) {
        const z = 34.5 * side
        box(x, (end - 88) / 2, z, 13, -end - 96, 2, enamel)
        for (const t of sides) pipe([x + t * 6, -88, z], [x + t * 6, end + 6, z], 1.85, alloy)
        pipe([x - 6, end + 6, z], [x + 6, end + 6, z], 1.85, clasp)
      }
    }
  }
}
