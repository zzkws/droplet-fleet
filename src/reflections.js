import * as T from 'three/webgpu'
import { Fn, If, reflectVector, texture, uniform, vec2 } from 'three/tsl'

// 图集每舰型两列，每国三行。按造舰时的局部矩阵还原各级舰的两舷、甲板、舰腹、艏艉。
// 在菜单启动时生成一次。战斗中既不用刷新纹理，也不用为水滴重绘场景。
const W = 160,
  H = 112,
  scale = 124
// 每个投影的横轴、纵轴、深度轴和观察方向，坐标序号 0、1、2 对应 X、Y、Z。
const views = [
  [0, 1, 2, 1],
  [0, 1, 2, -1],
  [0, 2, 1, 1],
  [0, 2, 1, -1],
  [2, 1, 0, -1],
  [2, 1, 0, 1],
]
function bake(canvas, ships) {
  const ctx = canvas.getContext('2d'),
    seen = new Set(),
    paint = new Map()
  for (const ship of ships) {
    const id = ship.n * 6 + ship.k
    if (seen.has(id)) continue
    seen.add(id)
    const home = (ship.home || ship.pos).toArray()
    const parts = []
    for (const p of ship.parts) {
      const { geo, lit, mesh } = p.b
      if (mesh.material.transparent || geo.type === 'PlaneGeometry') continue
      const m = p.m.elements
      const q = home.map((origin, i) => (m[12 + i] - origin) / ship.L)
      const size = home.map((_, i) => (Math.abs(m[i]) + Math.abs(m[i + 4]) + Math.abs(m[i + 8])) / ship.L)
      // 造舰脚本把 11 个四顶点窗口合并成一条灯带。
      const burn = geo.type === 'CircleGeometry',
        windows = lit && geo.attributes.position.count === 44
      const key = p.col + (lit ? 0x1000000 : 0)
      if (!paint.has(key)) {
        const r = p.col >> 16,
          g = (p.col >> 8) & 255,
          b = p.col & 255
        const rgb = lit ? [r, g, b] : [r * 0.43, g * 0.46, b * 0.52]
        paint.set(key, 'rgb(' + rgb.join(',') + ')')
      }
      parts.push({ q, size, m, style: paint.get(key), lit, burn, windows })
    }
    for (const [index, [a, b, c, facing]] of views.entries()) {
      const rows = []
      for (const p of parts) {
        const { q, size, m, lit, burn, windows } = p
        if (burn && -facing * m[c] <= 0.00001) continue
        if (windows && (c !== 2 || q[c] * facing < 0)) continue
        if (lit && q[c] * facing < -0.001) continue
        const w = size[a] * scale,
          h = size[b] * scale
        if (!lit && (w < 0.55 || h < 0.55)) continue
        const d = q[c] * facing + size[c] * 0.5 + (lit ? 0.009 : 0)
        rows.push({ x: q[a] * scale, y: q[b] * scale, w, h, d, p })
      }
      rows.sort((l, r) => l.d - r.d)
      ctx.setTransform(
        1,
        0,
        0,
        -1,
        (ship.k * 2 + (index % 2) + 0.5) * W,
        (ship.n * 3 + Math.floor(index / 2) + 0.5) * H,
      )
      for (const { x, y, w, h, p } of rows) {
        ctx.fillStyle = p.style
        if (p.lit) {
          if (p.burn) {
            const u = Math.max(w * 0.55, 1.17),
              v = Math.max(h * 0.55, 1.17)
            ctx.globalAlpha = 0.26
            ctx.beginPath()
            ctx.ellipse(x, y, u + 1.5, v + 1.5, 0, 0, Math.PI * 2)
            ctx.fill()
            ctx.globalAlpha = 1
            ctx.beginPath()
            ctx.ellipse(x, y, u, v, 0, 0, Math.PI * 2)
            ctx.fill()
          } else if (p.windows) {
            const n = Math.max(3, Math.min(11, Math.floor(w / 4.4)))
            ctx.globalAlpha = 0.27
            ctx.fillRect(x - w * 0.5, y - 1.95, w, 3.9)
            ctx.globalAlpha = 1
            for (let i = 0; i < n; i++) ctx.fillRect(x - w * 0.5 + (i * w) / n, y - 1.1, (w / n) * 0.65, 2.2)
          } else if (Math.max(w, h) > 1) {
            const width = Math.max(1.35, w),
              height = Math.max(1.75, h)
            ctx.fillRect(x - width * 0.5, y - height * 0.5, width, height)
          }
        } else {
          const x0 = x - w * 0.5,
            y0 = y - h * 0.5
          ctx.fillRect(x0, y0, w, h)
          if (w > 2 && h > 2) {
            ctx.fillStyle = 'rgba(4,9,22,.65)'
            ctx.fillRect(x0, y0, w, h * 0.2)
            ctx.fillStyle = 'rgba(203,232,255,.47)'
            ctx.fillRect(x0, y0 + h - 0.74, w, 0.74)
          }
        }
      }
    }
  }
}

export function createReflections() {
  const canvas = document.createElement('canvas')
  // 两边均不超过 2048，兼顾纹理尺寸受限的 WebGL2 设备。
  canvas.width = W * 12
  canvas.height = H * 15
  const atlas = new T.CanvasTexture(canvas)
  atlas.colorSpace = T.SRGBColorSpace
  atlas.flipY = false
  let seen
  function prepare(ships) {
    if (seen) return
    bake(canvas, ships)
    atlas.needsUpdate = true
    seen = new Float64Array(ships.length).fill(-1)
  }
  const slots = Array.from({ length: 6 }, () => ({
    pose: uniform(new T.Matrix3()),
    origin: uniform(new T.Vector3(0, 0, 1)),
    weights: uniform(new T.Vector3()),
    tile: uniform(new T.Vector4(0.5, 0.5, 0, 1)),
    faces: uniform(new T.Vector3()),
  }))
  function apply(rgb) {
    return Fn(() => {
      const result = rgb.toVar()
      for (const { pose, origin, weights, tile, faces } of slots) {
        // 空位在整个绘制调用中一致，跳过菜单、低画质与远离编队时的无效采样。
        If(tile.z.greaterThan(0.0001), () => {
          // 世界反射线在舰艇局部空间内求交，按观察角连续融合三个朝向的投影。
          const ray = pose.mul(reflectVector)
          function sample(side, row, coord, axis, vector, component) {
            const z = axis.abs().div(component.abs().max(0.025))
            const pt = coord.add(vector.mul(z))
            const uv = pt.mul(vec2(scale / W, -scale / H)).clamp(-0.46, 0.46)
            const at = uv.add(tile.xy).add(vec2(side, row)).div(vec2(12, 15))
            const texel = texture(atlas, at).level(tile.w)
            return texel.mul(component.mul(axis).negate().smoothstep(0, 0.025))
          }
          const flank = sample(faces.z, 0, origin.xy, origin.z, ray.xy, ray.z)
          const deck = sample(faces.y, 1, origin.xz, origin.y, ray.xz, ray.y)
          const end = sample(faces.x, 2, origin.zy, origin.x, ray.zy, ray.x)
          const hull = flank.mul(weights.z).add(deck.mul(weights.y)).add(end.mul(weights.x))
          const amount = hull.a.mul(tile.z)
          const ink = hull.rgb.mul(hull.rgb.mul(2.42).add(1.06))
          result.assign(amount.mix(result, ink))
        })
      }
      return result
    })()
  }
  const matrix = new T.Matrix4(),
    inv = new T.Quaternion()
  const candidates = Array.from({ length: slots.length + 1 }, () => ({}))
  function reset() {
    seen?.fill(-1)
    for (const slot of slots) slot.tile.value.z = 0
  }
  function update(player, ships, quality, time) {
    prepare(ships)
    const max = quality === 0 ? 3 : slots.length
    let count = 0
    // 按视角大小取前若干艘。多留一艘作为淡出边界，避免舰位交换时突然出现整块剪影。
    for (let j = 0; j < ships.length; j++) {
      const h = ships[j]
      if (h.alive) seen[j] = time
      const age = time - seen[j]
      if (age < 0 || age > 0.085) continue
      const d2 = h.pos.distanceToSquared(player) / (h.L * h.L)
      if (d2 > 13 || (count > max && d2 >= candidates[max].d2)) continue
      let i = Math.min(count, max)
      const e = candidates[i]
      while (i > 0 && candidates[i - 1].d2 > d2) {
        candidates[i] = candidates[i - 1]
        i--
      }
      e.d2 = d2
      e.h = h
      e.age = age
      candidates[i] = e
      if (count <= max) count++
    }
    const threshold = count > max ? Math.sqrt(candidates[max].d2) : 3.6
    count = Math.min(count, max)
    for (let i = 0; i < slots.length; i++) {
      const slot = slots[i],
        tile = slot.tile.value
      if (i >= count) {
        tile.z = 0
        continue
      }
      const { h, d2, age } = candidates[count - 1 - i],
        d = Math.sqrt(d2)
      inv.copy(h.quat).invert()
      slot.pose.value.setFromMatrix4(matrix.makeRotationFromQuaternion(inv))
      const local = slot.origin.value.subVectors(player, h.pos).applyQuaternion(inv)
      // 小屏水滴上适度放大舰影，贴近时平滑收回，保留银白弧光。
      local.multiplyScalar(Math.sqrt(0.39 + 0.016 / Math.max(0.001, d2)) / h.L)
      const w = slot.weights.value.copy(local)
      w.multiply(local).multiply(w)
      w.divideScalar(Math.max(1e-8, w.x + w.y + w.z))
      slot.faces.value.set(local.x > 0 ? 1 : 0, local.y > 0 ? 0 : 1, local.z > 0 ? 0 : 1)
      const fade = T.MathUtils.smoothstep
      const alpha =
        0.88 *
        (1 - fade(d, 1.45, 3.6)) *
        fade(threshold - d, 0, 0.35) *
        fade(d, 0.045, 0.18) *
        (1 - fade(age, 0, 0.085))
      tile.set(
        h.k * 2 + 0.5,
        h.n * 3 + 0.5,
        alpha,
        T.MathUtils.clamp(1.05 + Math.log2(Math.max(d, 0.05)), 0.12, 2.18),
      )
    }
  }
  return { apply, prepare, update, reset }
}
