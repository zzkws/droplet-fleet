import { hardwareFinish } from './plating.js'
import { eastPrimitive, eastRefit } from './hulls-east.js'
import { westPrimitive, westRefit } from './hulls-west.js'
import * as T from 'three/webgpu'
import { deck } from './deck.js'
import { bridge } from './bridge.js'
import { radiator } from './radiator.js'
const V = (...a) => new T.Vector3(...a)
const primitives = new Map()
function primitive(id) {
  if (!primitives.has(id)) {
    let g =
      id >= 1000 && id < 1100
        ? eastPrimitive(id)
        : id >= 1100 && id < 1200
          ? westPrimitive(id)
          : id === 0
            ? new T.BoxGeometry()
            : id < 0
              ? new T.TorusGeometry(0.5, 0.065, 6, -id)
              : new T.CylinderGeometry(0.5, 0.5, 1, id)
    primitives.set(id, g)
  }
  return primitives.get(id)
}
export function specifications(h, exterior = false) {
  let result = [],
    label = '喷管',
    up = V(0, 1, 0),
    one = new T.Quaternion(),
    m = new T.Matrix4()
  function add(kind, p, q, v, c, lit = false) {
    if (exterior && (lit || kind < 1000 || Math.max(v.x, v.y, v.z) < 0.052)) return
    if (![...p, ...v, ...q, c].every(Number.isFinite)) throw Error('无效零件 ' + label)
    result.push([
      label,
      kind,
      c,
      lit ? 1 : 0,
      ...m.compose(p, q, v).elements.map((x) => Math.round(x * 1e7) / 1e7),
    ])
  }
  function box(x, y, z, a, b, d, c) {
    add(0, V(x, y, z), one, V(a, b, d), c)
  }
  function lamp(x, y, z, a, b, d, c) {
    add(0, V(x, y, z), one, V(a, b, d), c, true)
  }
  function beam(a, b, r, c, sides = 6) {
    let d = V(...b).sub(V(...a)),
      len = d.length()
    if (len > 1e-8)
      add(
        sides,
        V(...a).lerp(V(...b), 0.5),
        new T.Quaternion().setFromUnitVectors(up, d.normalize()),
        V(2 * r, len, 2 * r),
        c,
      )
  }
  function tube(a, b, r, c, sides = 12) {
    beam(a, b, r, c, sides)
  }
  let kit = { beam, tube, box, lamp, add }
  if (!exterior) {
    // 主喷管外壳、收口箍、径向作动片、内环及点火灯。深色内缘与热端分开。
    let copper = [0xb88951, 0x667c8c, 0xbb7240, 0xb19865, 0x879da9][h.n]
    let accent = [0xff4835, 0x5edaff, 0xffb545, 0xbb86fc, 0x66f2e0][h.n]
    let nozzleCount = h.n === 2 ? 5 : 3
    const q = new T.Quaternion().setFromAxisAngle(V(0, 1, 0), Math.PI / 2)
    for (let j = 0; j < nozzleCount; j++) {
      let z = (j - (nozzleCount - 1) / 2) * (h.n === 2 ? 0.071 : 0.091)
      for (let y of [-0.033, 0.033]) {
        for (let [x, r, c] of [
          [-0.483, 0.0296, 0x798691],
          [-0.496, 0.0288, 0x121a22],
          [-0.502, 0.028, copper],
          [-0.504, 0.025, 0x4e5763],
          [-0.505, 0.019, 0x1d2333],
        ]) {
          add(-24, V(x, y, z), q, V(r * 2, r * 2, r * 1.23), c)
        }
        for (let [x, r, col] of [
          [-0.506, 0.0158, 0x2a3442],
          [-0.507, 0.012, 0x596879],
          [-0.509, 0.0075, 0x26303f],
        ]) {
          add(-24, V(x, y, z), q, V(r * 2, r * 2, r * 1.28), col)
        }
        for (let k = 0; k < 18; k++) {
          let a = (k * Math.PI) / 9,
            s = Math.sin(a),
            t = Math.cos(a)
          let pt = (x, r) => [x, y + s * r, z + t * r]
          beam(pt(-0.471, 0.033), pt(-0.502, 0.0285), 0.0016, k % 3 === 0 ? copper : 0x495363, 5)
          beam(pt(-0.505, 0.0245), pt(-0.505, 0.0196), 0.00083, 0x222d3a, 4)
          beam(pt(-0.506, 0.012), pt(-0.506, 0.0198), 0.00062, 0x484e58, 4)
          if (k % 3 === 0) lamp(...pt(-0.503, 0.031), 0.0025, 0.0021, 0.0021, accent)
        }
      }
    }
    label = '检修结构'
    // 不同舰型共用检修舱和背部冷却单元。
    for (let j = 0; j < 6; j++) {
      let x = -0.39 + j * 0.039
      for (let i = 0; i < 5; i++) {
        let z = (i - 2) * 0.021
        box(x, 0.127, z, 0.012, 0.003, 0.018, 0x344150)
        box(x, 0.129, z, 0.009, 0.0016, 0.014, 0x151e26)
        if (i === 0 || i === 4) lamp(x, 0.13, z, 0.004, 0.0009, 0.008, accent)
      }
    }
    label = '甲板'
    deck(h, kit)
    label = '舰桥'
    bridge(h, kit)
    label = '散热'
    radiator(h, kit)
  }
  label = '舷侧与艏艉'
  if (h.n === 1 || h.n === 3) westRefit(h, kit)
  else eastRefit(h, kit)
  return result
}
export function detailData(h) {
  const parts = specifications(h)
  let out = {}
  for (let a of parts) {
    let key = a[1]
    if (out[key]) continue
    let g = primitive(key)
    out[key] = [Array.from(g.attributes.position.array), Array.from(g.index.array)]
  }
  return { parts, primitives: out }
}
function assemble(h, exterior, armor) {
  const list = specifications(h, exterior),
    group = new T.Group(),
    m = new T.Matrix4(),
    n = new T.Matrix3(),
    v = V(),
    c = new T.Color()
  for (let light of [0, 1]) {
    let total = 0,
      indices = 0
    for (let a of list)
      if (a[3] === light) {
        let g = primitive(a[1])
        total += g.attributes.position.count
        indices += g.index.count
      }
    if (!total) continue
    let pos = new Float32Array(total * 3),
      normal = new Float32Array(total * 3),
      color = new Float32Array(total * 3),
      idx = new Uint32Array(indices)
    const attachments = []
    let base = 0,
      t = 0
    for (let a of list)
      if (a[3] === light) {
        let g = primitive(a[1]),
          p = g.attributes.position
        c.setHex(a[2])
        m.fromArray(a, 4)
        n.getNormalMatrix(m)
        if (!light) {
          const e = m.elements
          const span = v.setFromMatrixScale(m).length() * 0.5
          attachments.push([base, p.count, t, g.index.count, e[12], e[13], e[14], span])
        }
        for (let j = 0; j < p.count; j++) {
          let i = (j + base) * 3
          v.fromBufferAttribute(p, j).applyMatrix4(m).toArray(pos, i)
          v.fromBufferAttribute(g.attributes.normal, j).applyNormalMatrix(n).toArray(normal, i)
          c.toArray(color, i)
        }
        for (let k = 0; k < g.index.count; k++) idx[t++] = base + g.index.array[k]
        base += p.count
      }
    let geo = new T.BufferGeometry()
    for (let [k, a] of [
      ['position', pos],
      ['normal', normal],
      ['color', color],
    ])
      geo.setAttribute(k, new T.BufferAttribute(a, 3))
    geo.setIndex(new T.BufferAttribute(idx, 1))
    if (!light) geo.userData.attachments = attachments
    let mat = light ? new T.MeshBasicMaterial({ vertexColors: true }) : hardwareFinish(armor, h.L)
    let mesh = new T.Mesh(geo, mat)
    mesh.castShadow = mesh.receiveShadow = !light
    group.add(mesh)
  }
  group.scale.setScalar(h.L)
  return group
}
export function shipDetail(scene, ships, camera, armor) {
  const frustum = new T.Frustum(),
    vp = new T.Matrix4(),
    sphere = new T.Sphere()
  const cache = new Map(),
    pool = []
  const shadow = new T.MeshBasicMaterial({ color: 0x020308, side: T.DoubleSide })
  // 近景保留全部机械件，中景只保留决定外轮廓的大型曲面；远景沿用舰阵实例。
  const near = []
  return function update(enabled, player, exhibit, quality, silhouette = false, actors=ships) {
    near.length = 0
    if (exhibit) near.push(exhibit)
    else if (enabled && quality) {
      frustum.setFromProjectionMatrix(
        vp.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse),
        camera.coordinateSystem,
      )
      for (const h of actors)
        if (h.alive) {
          h.range2 = h.pos.distanceToSquared(player) / (h.L * h.L)
          if (
            h.range2 < (quality === 2 ? 68 : 39) &&
            frustum.intersectsSphere(sphere.set(h.pos, 0.72 * h.L))
          )
            near.push(h)
        }
      near.sort((a, b) => a.range2 - b.range2)
      near.length = Math.min(near.length, quality === 2 ? 22 : 13)
    }
    for (const g of pool) if (g) g.visible = false
    let built = 0,
      outer = 0
    near.forEach((h, i) => {
      const exterior =
        !exhibit && (i >= (quality === 2 ? 6 : 3) || h.range2 > (quality === 2 ? 15.21 : 5.53))
      const key = h.n * 6 + h.k + (exterior ? 30 : 0)
      if (!cache.has(key)) {
        if (exterior ? outer++ >= 2 : built++ >= 1) return
        cache.set(key, assemble(h, exterior, armor))
      }
      const source = cache.get(key)
      let g = pool[i]
      if (!g || g.userData.key !== key) {
        if (g) scene.remove(g)
        g = pool[i] = source.clone()
        g.userData.key = key
        scene.add(g)
      }
      for (let j = 0; j < g.children.length; j++) {
        const mesh = g.children[j]
        mesh.visible = !silhouette || j === 0
        mesh.material = silhouette ? shadow : source.children[j].material
        mesh.castShadow = mesh.receiveShadow = !!exhibit && !silhouette && quality > 0 && j === 0
      }
      if (!exterior) h.fittings = source.children[0]
      g.visible = true
      if (exhibit) {
        g.position.setScalar(0)
        g.quaternion.identity()
      } else {
        g.position.copy(h.pos)
        g.quaternion.copy(h.quat)
      }
    })
  }
}
