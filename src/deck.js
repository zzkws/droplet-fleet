// 舰艏 +X，右舷 +Z。施工尺寸以千分之一舰长标注，送入 kit 时统一换算成 L = 1。
// 走道低于飞行面，护网向舷外张开。斜甲板的局部坐标与 yard.txt 使用同一旋转中心。
export function deck(h, kit) {
  const { n, k } = h
  if (k !== 1 && !(n === 1 && k === 0)) return
  const steel = 0x8094a2,
    dark = 0x344757,
    black = 0x14212e,
    white = 0xdce6ea
  const trim = [0xdcb566, 0xf1ac48, 0xdb8046, 0xdfb977, 0xcadcd8][n]
  const paint = [0x9d3231, 0x325f84, 0x804c32, 0x4c476d, 0x30726c][n]
  const light = [0xff5c40, 0x68d7ff, 0xffb349, 0xcf9aff, 0x62ffe2][n]
  const sides = [-1, 1]
  const scale = ([x, y, z]) => [x / 1000, y / 1000, z / 1000]
  const box = (x, y, z, w, a, d, col) => kit.box(...scale([x, y, z]), w / 1000, a / 1000, d / 1000, col)
  const lamp = (x, y, z, w, a, d, col) =>
    kit.lamp(...scale([x, y, z]), w / 1000, a / 1000, d / 1000, col)
  const rod = (a, b, r, col, count = 5) => kit.beam(scale(a), scale(b), r / 1000, col, count)
  const tube = (a, b, r, col) => kit.tube(scale(a), scale(b), r / 1000, col, 10)
  function frame(x, z, angle) {
    const c = Math.cos(angle),
      s = Math.sin(angle)
    return (u, y, v) => [x + u * c + v * s, y, z - u * s + v * c]
  }
  const ship = frame(0, 0, 0)

  // 支架的内端插入甲板腰线，外端托住格栅、扶手和向外倾斜的菱形防坠网。
  // 每段独立收口，给升降机、舰艏舷号和斜甲板连接处让位。
  function gallery(a, b, y, z, bays, local = ship) {
    const side = Math.sign(z),
      step = (b - a) / bays
    const p = (x, v, rise) => local(x, y + rise, z + side * v)
    for (const [v, lift, r, color] of [
      [0, 0, 1.55, dark],
      [12, 0, 1.45, steel],
      [12, 6.3, 0.6, white],
      [17, 3.3, 0.35, steel],
      [22, 5.3, 0.69, trim],
      [3, -4.6, 1.2, paint],
    ])
      rod(p(a, v, lift), p(b, v, lift), r, color)
    if (local === ship) {
      box((a + b) / 2, y, z + side * 4, b - a, 2, 16, dark)
    } else {
      for (let v = 2; v < 12; v += 3) rod(p(a, v, 0), p(b, v, 0), 1.42, dark, 4)
    }
    for (let i = 0; i <= bays; i++) {
      const x = a + step * i
      rod(p(x, -6, -11), p(x, 12, -0.5), 1.45, steel, 6)
      rod(p(x, -6, 0), p(x, 12, 0), 1.25, steel)
      rod(p(x, 12, 0), p(x, 12, 6.4), 0.73, steel)
      rod(p(x, 12, 1.3), p(x, 22, 5.3), 0.76, steel)
      if (i % 3 === 0 || i === bays) {
        box(...p(x, 12, 1.7), 5.6, 4, 3.6, paint)
        lamp(...p(x, 13.8, 2), 3.8, 1.55, 1.8, i === bays ? 0xffde82 : light)
      }
      if (i === bays) break
      const mid = x + step / 2
      // 挑架间的斜桁与两块独立网片，保留可以看穿的间隙。
      rod(p(x, 12, -0.3), p(mid, -4, -10), 0.95, dark)
      rod(p(mid, -4, -10), p(x + step, 12, -0.3), 0.95, dark)
      for (let j = 0; j < 2; j++) {
        const u = x + (step * j) / 2,
          end = u + step / 2
        rod(p(u, 12, 1.3), p(end, 22, 5.3), 0.39, steel, 4)
        rod(p(u, 22, 5.3), p(end, 12, 1.3), 0.39, steel, 4)
      }
      for (let j = 0; j < 5; j++) {
        const u = x + (step * (j + 0.5)) / 5
        rod(p(u, 0, 0.84), p(u, 11, 0.84), 0.69, j === 0 ? trim : steel, 4)
      }
    }
  }

  // 舷外光学助降架，双色横排基准灯夹住竖排琥珀透镜，向舰尾进近方向可见。
  function optics(x, y, z, local = ship) {
    const side = Math.sign(z)
    const p = (u, h, v) => local(x + u, y + h, z + side * v)
    for (const t of sides) {
      rod(p(t * 11, -9, -4), p(0, 0, 32), 1.6, steel)
      rod(p(t * 11, 0, 9), p(0, 0, 32), 1.4, trim)
      rod(p(t * 9, 0, 15), p(0, 14, 26), 1.2, dark)
    }
    tube(p(0, -1, 26), p(0, 16, 26), 2.9, steel)
    tube(p(0, 2, 26), p(0, 6, 26), 3.7, trim)
    rod(p(0, 15, 10), p(0, 15, 42), 2.6, black, 6)
    box(...p(0, 15, 26), 6, 16, 6, dark)
    for (let j = -2; j <= 2; j++)
      lamp(...p(-3.2, 15 + j * 2.7, 26), 1.6, 1.8, 3.7, j ? 0xff973b : 0xffebae)
    for (const t of sides)
      for (let j = 0; j < 4; j++)
        lamp(...p(-2.3, 15, 26 + t * (5.5 + 3.1 * j)), 1.4, 2, 2.35, j === 3 ? light : 0x95f8cb)
  }

  // 升降台的导轨沿原来的金属立柱，斜撑和作动筒随各平台的实际高度变化。
  function lift(x, y, side, british) {
    const half = british ? 61 : 57,
      edge = british ? 219 : 203
    const out = british ? 300 : 266,
      top = british ? 139 : 94,
      bottom = british ? 24 : 13
    const a = british ? 11 : 8
    const p = (u, height, v) => [x + u, height, side * v]
    for (const t of sides) {
      const u = t * half
      box(...p(u, (top + bottom) / 2, edge + a), 5.8, top - bottom, 4, dark)
      tube(p(u, bottom, edge + a + 2), p(u, top, edge + a + 2), 1.55, white)
      box(...p(u, y - 9, edge + a + 2), 9, 13, 8, paint)
      for (let j = 0; j < 3; j++) box(...p(u, y - 13 + j * 4, edge + a + 6), 6, 1.6, 1.4, trim)
      lamp(...p(u, top, edge + a), 5, 2.2, 4.4, light)
      const v = t * (half - 5)
      const lower = Math.max(bottom, y - 40),
        outer = y - (british ? 18 : 12)
      rod(p(v, y - 6, edge), p(v, y - 6, out - 2), 1.65, trim)
      tube(p(v, lower, edge), p(v, outer, out - 4), 1.8, white)
      tube(
        p(v, lower, edge),
        p(v, lower + 0.6 * (outer - lower), edge + 0.6 * (out - 4 - edge)),
        3.15,
        dark,
      )
      tube(p(v - t * 5, lower, edge), p(v + t * 4, lower, edge), 3.9, trim)
      for (let j = 0; j < 6; j++) {
        const v1 = edge + 11 + (j * (out - edge - 18)) / 5
        box(...p(t * (half - 6), y + (british ? 1.7 : 4.1), v1), 4.2, 0.86, 4.7, j % 2 ? trim : steel)
      }
    }
    const rail = y - (british ? 14 : 8)
    rod(p(-half, rail, out), p(half, rail, out), 1.6, steel)
    for (let j = 0; j <= 9; j++) {
      const u = -half + (2 * half * j) / 9
      rod(p(u, rail, out), p(u, rail + 6, out + 9), 0.75, steel)
      if (j) rod(p(u - (2 * half) / 9, rail, out), p(u, rail + 6, out + 9), 0.48, steel)
    }
    rod(p(-half, rail + 6, out + 9), p(half, rail + 6, out + 9), 0.78, trim)
  }

  // 低矮的弹射定位夹、收拢状态的抛射滑块和间距递减的引导楔。
  function launch(x, y, z, spread, local = ship) {
    const p = (u, h, v) => local(x + u, y + h, z + v)
    for (const side of sides) {
      const rail = side * spread
      rod(p(-41, 0.25, rail), p(43, 0.25, rail), 1.1, steel)
      rod(p(-41, 0.25, rail + side * 3), p(43, 0.25, rail + side * 3), 0.84, dark)
      box(...p(2, 0.65, rail), 14, 1.8, 4.9, trim)
      for (let j = 0; j < 3; j++) box(...p(-2 + j * 4, 1.7, rail), 1.9, 0.8, 4.7, black)
      for (let j = 0; j < 5; j++) {
        const u = -38 + j * (22 - j)
        rod(p(u, 0.39, rail + side * 8), p(u + 6, 0.39, rail + side * 14), 1.04, white)
      }
    }
  }

  if (n === 0) {
    // 天山级的双侧挑廊夹着通长平甲板。下层桁架由外向内落在鱼鳞装甲肩部。
    for (const s of sides) {
      gallery(-454, 435, 120, 203.5 * s, 23)
      optics(-282, 120, 203.5 * s)
      launch(341, 140.5, 107 * s, 13)
      for (let i = 0; i < 8; i++) {
        const x = -363 + 94 * i
        box(x, 101, 182 * s, 54, 7, 39, paint)
        box(x - 18, 98, 182 * s, 7, 3, 40, trim)
        for (const t of sides) {
          const foot = x > 160 ? [x + 7 * t, 14, s * 112] : [x + 7 * t, 68, s * 139]
          rod([x + 17 * t, 100, s * 194], foot, 2.6, steel)
          rod([x + 17 * t, 100, s * 194], [x + 17 * t, 100, s * 154], 1.8, white)
        }
        for (let j = 0; j < 5; j++) box(x - 9 + j * 7, 102, 202 * s, 3.2, 5, 2.7, dark)
        lamp(x - 18, 100, 203 * s, 5, 3.5, 2.5, 0xffcb71)
      }
      // 驻机位角标露在折翼外侧，避免覆盖三架无人艇和双跑道。
      for (let j = 0; j < 3; j++)
        for (const t of sides) {
          const x = -31 + j * 153 + 58 * t
          box(x, 141, 38 * s, 2.1, 1.1, 13, trim)
          box(x - t * 6, 141, 43.5 * s, 13, 1.1, 2.1, trim)
        }
    }
  } else if (n === 1) {
    for (const s of sides) {
      if (k === 1) {
        // 群岛级四台升降机成对错层。前端收在 0.26 L，给 0.327 L 处的舷号留白。
        for (const [a, b, bays] of [
          [-437, -382, 2],
          [-248, -11, 7],
          [123, 260, 4],
        ])
          gallery(a, b, 82, s * 193, bays)
        for (const x of [-315, 56]) lift(x, x * s > 0 ? 89 : 41, s, false)
        if (s < 0) optics(-212, 82, -193)
      } else {
        // 远星级。沿两条外伸甲板的真实横截面布置护网，跨接梁仅设在原有两条翼根下方。
        const local = s > 0 ? frame(-22, 354, -0.106) : frame(53, -339, 0)
        gallery(-357, 352, 36, s * 58.5, 18, local)
        optics(-241, 36, s * 58.5, local)
        launch(267, 50.5, 0, 12, local)
        for (const u of [-136.8, 136.8]) {
          const [x, , z] = local(u, 0, 0)
          const p = (t, y, v) => [x + t, y, s * (249 + (Math.abs(z) - 287) * v)]
          for (const t of sides) {
            tube(p(t * 23, -26, 0), p(t * 23, 15, 1), 3.2, steel)
            tube(p(t * 23, -26, 0), p(t * 23, -9.6, 0.4), 5.1, dark)
            rod(p(t * 26, -14, 0), p(t * 26, -14, 1), 2.4, trim)
            rod(p(-t * 23, -26, 0), p(t * 23, -14, 1), 1.56, dark)
          }
        }
        // 机库口上缘的导向滑轨和吊点，错开原有的蓝色舱门灯。
        for (let j = 0; j < 6; j++) {
          const x = -366 + j * 97
          box(x, 25, 253 * s, 88, 5, 7, dark)
          box(x, 25, 257 * s, 83, 1.9, 1.6, steel)
          for (const t of sides) {
            box(x + t * 42, 2, 255 * s, 4, 46, 6, steel)
            for (let a = 0; a < 4; a++) box(x + t * 42, -16 + a * 7, 258 * s, 4, 3, 1.7, trim)
          }
        }
      }
      launch(264, 95.5, 134 * s, 14)
    }
  } else if (n === 2) {
    // 冰原级滑道低置。托架从机库竖肋伸出，越过 +0.17 L 后停止，保留外侧铭牌。
    for (const s of sides) {
      gallery(-414, 287, 24.5, s * 296.5, 19)
      optics(-312, 24.5, 296.5 * s)
      for (let j = 0; j < 7; j++) {
        const x = -336 + 77 * j
        for (const t of sides) {
          rod([x, -44, 234 * s], [x + t * 25, 5, 286 * s], 2.75, steel)
          rod([x, -44, 234 * s], [x + t * 9, -26.36, 252.72 * s], 4.1, paint)
        }
        tube([x - 7, -44, 235 * s], [x + 7, -44, 235 * s], 5.7, trim)
        box(x, 4, 282 * s, 55, 6, 11, dark)
      }
      // 三组系留绞盘。外筒端盖、缆圈和铜箍朝向舷外。
      for (const x of [-227, -37, 155]) {
        const p = (u, y, v) => [x + u, y, s * v]
        box(...p(0, 8, 299), 60, 10, 17, dark)
        for (const t of sides) {
          box(...p(23 * t, 0, 297), 6, 24, 14, steel)
          tube(p(t * 20, -4, 299), p(t * 25, -4, 299), 13, trim)
          tube(p(t * 24, -4, 299), p(t * 28, -4, 299), 6, black)
        }
        tube(p(-20, -4, 299), p(20, -4, 299), 9, black)
        for (let j = 0; j < 9; j++)
          tube(p(-18 + j * 4.2, -4, 299), p(-15 + j * 4.2, -4, 299), 10.7, j % 3 ? steel : trim)
      }
      for (let j = 0; j < 8; j++) {
        const x = -370 + 88 * j
        box(x, 36.2, s * 280, 32, 1, 4.8, paint)
        for (const t of sides) {
          rod([x + t * 15, 36.4, 261 * s], [x + t * 9, 36.4, 266 * s], 1.2, trim)
          lamp(x + 13 * t, 36.8, 280 * s, 3, 1.5, 2.8, light)
        }
      }
    }
  } else if (n === 3) {
    // 远征级右侧双岛之间是下降平台，左侧磁轨外沿跟随每一段的真实抛物线高度。
    gallery(-445, 383, 125, -217, 22)
    gallery(-302, -99, 125, 217, 6)
    gallery(49, 382, 125, 217, 9)
    optics(-316, 125, -217)
    lift(-375, 137, 1, true)
    lift(-25, 52, 1, true)
    for (const s of sides) {
      const p = (j, y) => [290 + 30 * j, y, -116 + s * 77]
      const rim = (j) => 130 + (60 * j * j) / 49
      for (let j = 0; j < 7; j++) {
        const a = p(j, rim(j)),
          b = p(j + 1, rim(j + 1))
        rod(a, b, 2.35, trim, 6)
        const bottom = j < 4 ? 119 : 91
        rod(p(j, bottom), p(j + 1, bottom), 1.7, dark)
        rod(a, p(j, bottom), 1.9, steel)
        rod(j % 2 ? a : b, p(j % 2 ? j + 1 : j, bottom), 1.55, dark)
        lamp(...p(j + 1, rim(j + 1)), 4.4, 4, 4, j === 6 ? 0xffd278 : light)
      }
      rod(p(7, rim(7)), p(7, 91), 2.2, steel)
    }
    for (const x of [-357, 293]) {
      for (let j = 0; j < 16; j++) {
        const a = (Math.PI * j) / 8
        const p = (r) => [x + r * Math.cos(a), 137.3, 64 + r * Math.sin(a)]
        rod(p(44), p(j % 2 ? 49 : 54), 1, j % 2 ? steel : trim)
        if (j % 2 === 0) lamp(...p(54), 3, 1.3, 3, light)
      }
    }
  } else {
    // 天穹级外侧滑道沿 0.218 弧度旋转，内侧保留直通航线、舰岛与四个驻机位。
    const local = frame(-59, -146, 0.218)
    gallery(-399, 401, 127, -73, 21, local)
    gallery(-440, 335, 123, 206.5, 20)
    optics(-226, 127, -73, local)
    launch(343, 141, 65, 13)
    for (let i = 0; i < 3; i++) {
      const u = (i + 1.5) * 102
      const [x] = local(u, 0, 0)
      for (const t of sides) {
        const a = [x + t * 22, 65, -216],
          b = local(u + t * 30, 105, -58)
        tube(a, b, 3.4, steel)
        tube(
          a,
          a.map((v, j) => v * 0.55 + b[j] * 0.45),
          5.2,
          paint,
        )
        rod(a, local(u - t * 30, 105, -58), 1.65, dark)
      }
      for (let j = 0; j < 3; j++)
        rod(
          local(u - 21 + j * 14, 108, -73),
          local(u - 8 + j * 14, 108, -73),
          2.7,
          [0x305a9f, white, 0xd94d47][j],
          6,
        )
    }
    for (const x of [-368, -256, -144, -32]) {
      for (const t of sides) {
        box(x + 45 * t, 139.4, 163, 2.6, 1.2, 60, steel)
        for (const f of sides) {
          box(x + 39 * t, 139.4, 163 + 29 * f, 14, 1.2, 2.2, white)
          lamp(x + 45 * t, 140.2, 163 + 29 * f, 3.6, 1.6, 3.6, light)
        }
      }
    }
  }
}
