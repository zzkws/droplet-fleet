// 贯穿特写里保留舰桥、蒙皮与喷口等近景件。仅为镜头附近的破舰
// 配两套紧凑网格，绝不撤销舰厂缓存中的原始顶点，也不改变碰撞体。
import * as T from 'three/webgpu'

function separate(event, hull, parent, mat) {
  const { h, rotation, center, from, v } = event
  const { normal, slice, halves } = hull
  const original = h.fittings.geometry
  const { index, attributes } = original
  const side = [[], []],
    sizes = [
      [0, 0],
      [0, 0],
    ]
  const inverse = rotation.clone().invert()
  const path = v.clone().applyQuaternion(inverse).normalize()
  const hole = from.clone().sub(center).applyQuaternion(inverse).divideScalar(h.L)
  const radius = T.MathUtils.clamp(h.L * 0.053, 6.35, 10.5) / h.L
  const local = new T.Vector3()
  for (const a of original.userData.attachments) {
    const [offset, n, start, length, x, y, z, extent] = a
    local.set(x, y, z)
    const d = local.dot(normal) - slice / h.L
    local.sub(hole)
    const distance = local.addScaledVector(path, -local.dot(path)).length()
    // 紧贴断面或被水滴直接扫走的小件留给破片系统，孔洞中央保持畅通。
    if (distance < radius + 0.44 * extent || Math.abs(d) < Math.min(0.021, 0.29 * extent)) continue
    const k = +(d > 0)
    side[k].push(a)
    sizes[k][0] += n
    sizes[k][1] += length
  }
  const result = []
  for (let k = 0; k < 2; k++) {
    const [count, nIndex] = sizes[k]
    if (!count) continue
    const g = new T.BufferGeometry()
    const idx = new Uint32Array(nIndex)
    for (const name of ['position', 'normal', 'color'])
      g.setAttribute(name, new T.BufferAttribute(new Float32Array(count * 3), 3))
    let base = 0,
      t = 0
    for (const a of side[k]) {
      const [offset, n, start, length] = a
      for (const name of ['position', 'normal', 'color']) {
        const from = attributes[name].array
        g.attributes[name].array.set(from.subarray(offset * 3, (offset + n) * 3), base * 3)
      }
      for (let j = start; j < start + length; j++) idx[t++] = index.array[j] + base - offset
      base += n
    }
    g.setIndex(new T.BufferAttribute(idx, 1))
    g.computeBoundingSphere()
    const mesh = new T.Mesh(g, mat)
    mesh.name = '破舰 · 随舰段分离的精细结构'
    mesh.matrixAutoUpdate = false
    parent.add(mesh)
    result.push({ mesh, half: halves[k] })
  }
  return result
}

export function wreckFittings(root) {
  const linked = new Map()
  const scale = new T.Vector3(),
    frustum = new T.Frustum(),
    sphere = new T.Sphere()
  const matrix = new T.Matrix4()
  function unlink(f) {
    for (const { mesh } of linked.get(f)) {
      root.remove(mesh)
      mesh.geometry.dispose()
    }
    linked.delete(f)
  }
  function draw(active, camera, quality) {
    const near = []
    if (quality) {
      frustum.setFromProjectionMatrix(
        matrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse),
        camera.coordinateSystem,
      )
      for (const f of active) {
        if (!f.hull?.halves || !f.ev.h.fittings) continue
        const L = f.scale
        if (!frustum.intersectsSphere(sphere.set(f.center, L))) continue
        f.extent = camera.position.distanceToSquared(f.center) / (L * L)
        if (f.extent < (quality === 2 ? 14 : 8)) near.push(f)
      }
      near.sort((a, b) => a.extent - b.extent)
      near.length = Math.min(near.length, quality === 2 ? 3 : 2)
    }
    for (const f of linked.keys()) if (!near.includes(f)) unlink(f)
    for (const f of near) {
      if (!linked.has(f)) linked.set(f, separate(f.ev, f.hull, root, f.ev.h.fittings.material))
      for (const { mesh, half } of linked.get(f)) {
        mesh.matrix.copy(half.transform).scale(scale.setScalar(f.scale))
        mesh.matrixWorldNeedsUpdate = true
      }
    }
  }
  function clear() {
    for (const f of linked.keys()) unlink(f)
  }
  return { draw, clear }
}
