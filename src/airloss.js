// VX-31 机身断裂。几何沿用图鉴高模的蒙皮、徽记、座舱和喷管，不参与命中或计分。
// 截击机局部 +X 向前，+Y 向上，+Z 向右。长度归一化为一。
import * as T from 'three/webgpu'
import { makeInterceptor } from './airframes.js'
const V = (...xyz) => new T.Vector3(...xyz)
const { smoothstep } = T.MathUtils
const names = ['前机身与座舱', '中央龙骨', '左发动机', '右发动机', '左主翼', '右主翼', '左垂尾', '右垂尾']
const nose = 0.013,
  keel = 0.056,
  fin = 0.066,
  wing = 0.196
const plane = (axis, cut, low, high) => ({ axis, cut, low, high })
const tree = plane(
  0,
  nose,
  plane(
    2,
    -keel,
    plane(1, fin, plane(2, -wing, 4, 2), 6),
    plane(2, keel, 1, plane(1, fin, plane(2, wing, 3, 5), 7)),
  ),
  0,
)

function buffer() {
  return { xyz: [], rgb: [], ix: [] }
}
function polygon(buf, points) {
  const i = buf.xyz.length / 3
  for (const [x, y, z, r, g, b] of points) {
    buf.xyz.push(x, y, z)
    buf.rgb.push(r, g, b)
  }
  for (let j = 2; j < points.length; j++) buf.ix.push(i, i + j - 1, i + j)
}
function geometry(buf, center) {
  const g = new T.BufferGeometry()
  g.setAttribute('position', new T.Float32BufferAttribute(buf.xyz, 3))
  g.setAttribute('color', new T.Float32BufferAttribute(buf.rgb, 3))
  g.setIndex(buf.ix)
  g.translate(-center.x, -center.y, -center.z)
  g.computeVertexNormals()
  g.computeBoundingSphere()
  return g
}

// 在截面上取外轮廓。各侧共用同一圈断边，避免爆开后露出空壳背面。
function contour(points, axis, cut) {
  const u = (axis + 1) % 3,
    v = (axis + 2) % 3,
    list = []
  for (let i = 0; i < points.length; i += 3)
    if (Math.abs(points[i + axis] - cut) < 1e-7) list.push([points[i + u], points[i + v]])
  list.sort((a, b) => a[0] - b[0] || a[1] - b[1])
  function side() {
    const stack = []
    for (const p of list) {
      while (stack.length > 1) {
        const a = stack.at(-2),
          b = stack.at(-1)
        if ((b[0] - a[0]) * (p[1] - a[1]) > (b[1] - a[1]) * (p[0] - a[0]) + 1e-10) break
        stack.pop()
      }
      stack.push(p)
    }
    stack.pop()
    return stack
  }
  const first = side()
  list.reverse()
  return first.concat(side())
}

function bake() {
  const shells = names.map(buffer),
    edges = names.map(buffer)
  // 三角形按真实截面裁切，交点同时插值线性颜色。仅在首次击落时做一次。
  function split(node, face) {
    if (typeof node === 'number') return polygon(shells[node], face)
    const { axis, cut, low, high } = node
    let a = false,
      b = false
    for (const p of face) {
      if (p[axis] < cut) a = true
      else b = true
    }
    if (!a || !b) return split(a ? low : high, face)
    const left = [],
      right = []
    let p = face.at(-1)
    for (const q of face) {
      if (p[axis] < cut !== q[axis] < cut) {
        const t = (cut - p[axis]) / (q[axis] - p[axis])
        const hit = p.map((x, k) => x + (q[k] - x) * t)
        left.push(hit)
        right.push(hit)
      }
      if (q[axis] < cut) left.push(q)
      else right.push(q)
      p = q
    }
    split(low, left)
    split(high, right)
  }
  for (const mesh of makeInterceptor().children) {
    const g = mesh.geometry,
      pos = g.attributes.position.array,
      rgb = g.attributes.color.array,
      ix = g.index.array
    const vert = (i) => [pos[i], pos[i + 1], pos[i + 2], rgb[i], rgb[i + 1], rgb[i + 2]]
    for (let i = 0; i < ix.length; i += 3)
      split(tree, [vert(ix[i] * 3), vert(ix[i + 1] * 3), vert(ix[i + 2] * 3)])
    g.dispose()
    mesh.material.dispose()
  }
  // 断口从黑色烧蚀层到白热边缘。沿轮廓加密，露出厚度不一的熔融金属。
  function cap(source, mate, axis, cut, sign) {
    const path = contour(shells[source].xyz, axis, cut)
    if (path.length < 3) return
    const [x, y] = path.reduce(([u, v], [a, b]) => [u + a / path.length, v + b / path.length], [0, 0])
    const samples = []
    for (let i = 0; i < path.length; i++) {
      const [a, b] = path[i],
        [c, d] = path[(i + 1) % path.length]
      const n = Math.ceil(Math.hypot(c - a, d - b) / 0.013)
      for (let j = 0; j < n; j++) samples.push([a + ((c - a) * j) / n, b + ((d - b) * j) / n])
    }
    for (const id of [source, mate]) {
      const dir = id === source ? sign : -sign
      function point(a, b, depth, c) {
        const p = [0, 0, 0, ...c]
        p[axis] = cut + depth * dir
        p[(axis + 1) % 3] = a
        p[(axis + 2) % 3] = b
        return p
      }
      const black = point(x, y, -0.005, [0.004, 0.006, 0.007])
      const loops = samples.map(([a, b], i) => {
        const r = 0.5 + 0.5 * Math.sin(i * 1.774 + source * 11.32 + 6 * Math.sin(79 * a + 41 * b))
        const rim = 0.21 + r * r * 3.6
        return [
          point(a, b, -0.001, [0.35, 0.045, 0.008]),
          point(x + 0.98 * (a - x), y + 0.98 * (b - y), 0.0007 + 0.008 * r * r, [
            rim,
            0.03 + 0.68 * r * r,
            0.009 + 0.16 * r * r,
          ]),
          point(x + (0.72 + 0.22 * r) * (a - x), y + (0.72 + 0.22 * r) * (b - y), 0.003 * r, [
            0.12 + 0.3 * r,
            0.012,
            0.003,
          ]),
          point(x + 0.64 * (a - x), y + 0.64 * (b - y), -0.002, [0.008 + 0.022 * r, 0.006, 0.005]),
        ]
      })
      for (let j = 0; j < loops.length; j++) {
        const a = loops[j],
          b = loops[(j + 1) % loops.length]
        for (let k = 1; k < a.length; k++) polygon(edges[id], [a[k - 1], b[k - 1], b[k], a[k]])
        polygon(edges[id], [a.at(-1), b.at(-1), black])
      }
    }
  }
  for (const i of [1, 2, 3, 4, 5]) cap(i, 0, 0, nose, 1)
  for (const i of [0, 1]) {
    const side = i ? 1 : -1
    cap(2 + i, 1, 2, side * keel, -side)
    cap(4 + i, 2 + i, 2, side * wing, -side)
    cap(6 + i, 2 + i, 1, fin, -1)
  }
  return shells.map((buf, i) => {
    const box = new T.Box3().setFromArray(buf.xyz)
    const pivot = box.getCenter(V())
    return { pivot, shell: geometry(buf, pivot), edge: geometry(edges[i], pivot) }
  })
}

let molds
const spare = []
function build() {
  molds ??= bake()
  const body = new T.MeshStandardMaterial({
    vertexColors: true,
    side: T.DoubleSide,
    roughness: 0.46,
    metalness: 0.26,
  })
  const rim = new T.MeshBasicMaterial({ vertexColors: true, side: T.DoubleSide, toneMapped: false })
  const group = new T.Group()
  group.name = '隼影 VX-31 · 撕裂'
  const parts = molds.map(({ pivot, shell, edge }, i) => {
    const obj = new T.Mesh(shell, body)
    obj.name = names[i]
    const cut = new T.Mesh(edge, rim)
    cut.name = '熔蚀断口'
    obj.add(cut)
    group.add(obj)
    return { obj, pivot, motion: V(), axis: V() }
  })
  return { body, rim, group, parts }
}

export function splitFighter(root, ev, random) {
  const unit = spare.pop() || build()
  const { body, rim, group, parts } = unit
  const { center, velocity, rotation, h, v, from } = ev
  const inverse = rotation.clone().invert()
  const line = v.clone().applyQuaternion(inverse)
  const hit = from.clone().sub(center).applyQuaternion(inverse).divideScalar(h.L)
  group.quaternion.copy(rotation)
  group.scale.setScalar(h.L)
  root.add(group)
  for (let i = 0; i < parts.length; i++) {
    const part = parts[i],
      s = i % 2 ? 1 : -1
    const side = part.pivot.clone().sub(hit)
    side.addScaledVector(line, -line.dot(side))
    // 沿入射方向的动量与横向掀开的速度分开；薄翼翻滚更快，双发受惯性牵引。
    const offset = side.length()
    const normal = side.normalize()
    const push =
      i === 0
        ? V(0.99, 0.32, 0.12)
        : i === 1
          ? V(-0.4, -0.81, 0.06)
          : i < 4
            ? V(-0.87, -0.28 + s * 0.23, s * 0.53)
            : i < 6
              ? V(0.05, s * 0.47, s * 1.38)
              : V(-0.48, 1.06, s * 0.57)
    part.motion
      .copy(push)
      .multiplyScalar(0.84 + random() * 0.24)
      .addScaledVector(normal, 0.29)
      .addScaledVector(line, 0.24 + random() * 0.26)
    part.axis
      .crossVectors(part.motion, line)
      .add(V(random() - 0.5, random() - 0.5, random() - 0.5).multiplyScalar(1.26))
      .normalize()
    if (part.axis.lengthSq() < 1e-8) part.axis.set(0, 1, 0)
    part.spin = (i < 2 ? 2.64 : i < 4 ? 3.85 : 5.7) * (0.8 + random() * 0.57)
    part.delay = 0.008 + Math.min(0.045, offset * 0.084)
  }
  let active = true
  function update(t) {
    if (!active) return
    group.position.copy(center).addScaledVector(velocity, t)
    const light = Math.exp(-t * 5.8)
    body.color.setScalar(0.29 + 0.71 * Math.exp(-t * 1.75))
    body.emissive.setRGB(0.043 * light, 0.014 * light, 0.003 * light)
    rim.color.setRGB(
      0.014 + 2.44 * Math.exp(-t * 2.82),
      0.006 + 2.7 * Math.exp(-t * 4.2),
      0.006 + 2.5 * Math.exp(-t * 7.7),
    )
    for (const { obj, pivot, motion, axis, spin, delay } of parts) {
      const age = Math.max(0, t - delay)
      const shock = 1 - Math.exp(-age * 14)
      obj.position.copy(pivot).addScaledVector(motion, 0.85 * age + 0.12 * shock)
      obj.quaternion.setFromAxisAngle(axis, spin * (age + 0.047 * shock))
      obj.scale.setScalar(1 - smoothstep(t, 1.23, 1.745))
    }
  }
  function finish() {
    if (!active) return
    active = false
    group.removeFromParent()
    spare.push(unit)
  }
  update(0)
  return { update, finish }
}

// 近景和火球、机体共用同一惯性坐标系。保持机翼与座舱在视野中，退镜时不干预航向。
export const fighterShotLength = 0.54
export function fighterView(c, ev, t, focus) {
  const { center, velocity, rotation, h, v } = ev
  const side = V(0, 0, 1).applyQuaternion(rotation).dot(v) < 0 ? 1 : -1
  const arc = smoothstep(t, 0, fighterShotLength)
  const eye = V(-0.37 + 0.19 * arc, 0.82, side * 0.7)
    .normalize()
    .applyQuaternion(rotation)
  const pull = (1.08 + 1.91 * t + 0.31 * (1 - Math.exp(-t * 11))) * Math.max(1, 1.44 / c.aspect)
  focus
    .copy(center)
    .addScaledVector(velocity, t)
    .addScaledVector(v, 0.31 * t * h.L)
    .addScaledVector(V(-0.076 - 0.15 * t, -0.035, side * 0.081).applyQuaternion(rotation), h.L)
  c.position.copy(focus).addScaledVector(eye, h.L * pull)
  c.up.set(0, 1, 0).applyQuaternion(rotation)
  if (c.up.y < 0) c.up.negate()
  c.fov = 51 + 2 * smoothstep(t, 0.06, 0.33)
}
