// 图鉴中按固定航线展示甲板作业。战斗内的真实出动与碰撞见 sorties.js。
import * as T from 'three/webgpu'
export function carrierWing(s, ships, geo) {
  const bases = ships.filter((h) => h.n === 1 && h.k < 2)
  const craft = new T.InstancedMesh(
    geo,
    new T.MeshStandardMaterial({
      color: 0xd9e9ff,
      vertexColors: true,
      roughness: 0.57,
      side: T.DoubleSide,
    }),
    1001,
  )
  const beacon = new T.InstancedMesh(
    new T.BoxGeometry(),
    new T.MeshBasicMaterial({ color: 0x89e9ff }),
    1001,
  )
  for (let m of [craft, beacon]) {
    s.add(m)
    m.frustumCulled = false
    m.visible = false
  }
  const p = (...a) => new T.Vector3(...a)
  const points = [
    [-0.38, 0.113, -0.133],
    [0.0, 0.111, -0.133],
    [0.43, 0.119, -0.133],
    [0.75, 0.2, -0.155],
    [0.95, 0.39, -0.4],
    [0.29, 0.54, -0.72],
    [-0.73, 0.39, -0.57],
    [-1.14, 0.23, -0.31],
    [-0.84, 0.157, -0.158],
    [-0.53, 0.12, -0.133],
  ]
  const circuit = new T.CatmullRomCurve3(
    points.map((a) => p(...a)),
    true,
  )
  const body = new T.Object3D(),
    nose = p(1, 0, 0)
  function update(t, show, exhibit) {
    let i = 0
    if (show)
      for (let h of bases) {
        if (exhibit ? h !== exhibit : !h.alive) continue
        for (let j = 0; j < 3; j++) {
          let u = (t / 14 + j / 3 + h.i * 0.023) % 1
          let dir = circuit.getTangentAt(u)
          body.position.copy(circuit.getPointAt(u)).multiplyScalar(h.L)
          if (!exhibit) body.position.add(h.pos)
          body.quaternion.setFromUnitVectors(nose, dir)
          body.rotateX(-0.63 * Math.sin(Math.PI * u) ** 3)
          body.scale.setScalar(0.085 * h.L)
          body.updateMatrix()
          craft.setMatrixAt(i, body.matrix)
          body.position.addScaledVector(dir, -0.041 * h.L)
          body.scale.set(0.007, 0.006, 0.023).multiplyScalar(h.L)
          body.updateMatrix()
          beacon.setMatrixAt(i++, body.matrix)
        }
      }
    for (let m of [craft, beacon]) {
      m.visible = i > 0
      m.count = i
      if (i) m.instanceMatrix.needsUpdate = true
    }
  }
  return update
}
