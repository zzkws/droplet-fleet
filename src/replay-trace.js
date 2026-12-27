// 回放的短曝光只来自玩家已经飞过的折线。位置、光强和渐隐都跟随模拟时刻，
// 倒拖、暂停、逐帧播放时不读挂钟，也不会复用上一个机位的残影。
import * as T from 'three/webgpu'
import { attribute, cameraProjectionMatrix, positionGeometry, uv, vec3, vec4 } from 'three/tsl'

const { smoothstep } = T.MathUtils
const steps = 96

function lastBefore(path, t) {
  let lo = 0,
    hi = path.length
  while (lo < hi) {
    const mid = (lo + hi) >>> 1
    if (path[mid][0] < t) lo = mid + 1
    else hi = mid
  }
  return lo - 1
}

// 同一张动态网格同时画细银线和镜面衍射星芒。顶点在相机空间展开，保留实际 Z，
// 失去视线时由舰体和破片挡住，星芒本身不写入深度。
function exposure(root) {
  const geo = new T.BufferGeometry()
  const data = new Float32Array((steps + 1) * 4 * 7)
  const stream = new T.InterleavedBuffer(data, 7).setUsage(T.DynamicDrawUsage)
  geo.setAttribute('position', new T.InterleavedBufferAttribute(stream, 3, 0))
  geo.setAttribute('uv', new T.InterleavedBufferAttribute(stream, 2, 3))
  geo.setAttribute('exposure', new T.InterleavedBufferAttribute(stream, 2, 5))
  const index = []
  for (let i = 0; i <= steps * 4; i += 4) index.push(i, i + 1, i + 2, i + 2, i + 1, i + 3)
  geo.setIndex(index)
  const mat = new T.MeshBasicNodeMaterial({
    side: T.DoubleSide,
    transparent: true,
    blending: T.AdditiveBlending,
    depthWrite: false,
    depthTest: true,
    toneMapped: false,
  })
  mat.forceSinglePass = true
  mat.vertexNode = cameraProjectionMatrix.mul(vec4(positionGeometry, 1))
  const k = attribute('exposure', 'vec2')
  const x = uv().x,
    y = uv().y
  const r2 = uv().dot(uv())
  const core = r2.mul(k.y.mul(0.87).sub(1.34)).exp()
  const haze = r2.mul(k.y.mul(0.112).sub(0.155)).exp()
  // 与太阳镜头相同的六角星芒，但只占水滴周围很小的视角。
  const spike = (d) => d.abs().mul(-2.5).exp()
  const rays = spike(y).add(
    spike(x.mul(0.866).add(y.mul(0.5)))
      .add(spike(x.mul(0.866).sub(y.mul(0.5))))
      .mul(0.46),
  )
  const fringe = rays.mul(r2.sqrt().mul(-0.164).exp()).mul(k.y).mul(0.48)
  const tint = vec3(0.76, 0.935, 1)
    .mul(core)
    .add(vec3(0.21, 0.54, 0.97).mul(haze.mul(0.115).add(fringe)))
  mat.fragmentNode = vec4(tint.mul(k.x), 1)
  const mesh = new T.Mesh(geo, mat)
  mesh.name = '回放 · 镜面星芒与短迹'
  mesh.frustumCulled = mesh.visible = false
  mesh.renderOrder = 5
  root.add(mesh)
  let cursor = 0
  function point(p, x, y, u, v, gain, glint) {
    data[cursor++] = p.x + x
    data[cursor++] = p.y + y
    data[cursor++] = p.z
    data[cursor++] = u
    data[cursor++] = v
    data[cursor++] = gain
    data[cursor++] = glint
  }
  function publish() {
    geo.setDrawRange(0, (cursor / 28) * 6)
    mesh.visible = cursor > 0
    if (cursor) {
      stream.clearUpdateRanges()
      stream.addUpdateRange(0, cursor)
      stream.needsUpdate = true
    }
    cursor = 0
  }
  return { point, publish }
}

// 远景下本体可能只有一两个像素。小范围的蓝白镜面星芒给出水滴在胶片上的位置，
// 即便穿过船舱也保留光心。航迹仍使用场景深度，随舰体遮挡，不画贯穿舰身的直线。
function focusGlint(root) {
  const size = 192
  const rgba = new Uint8Array(size * size * 4)
  for (let j = 0; j < size; j++) {
    for (let i = 0; i < size; i++) {
      const x = (i + .5 - size * .5) * .5, y = (j + .5 - size * .5) * .5
      const r = Math.hypot(x,y)
      const core = Math.exp(-r*r*.11)
      const glow = Math.exp(-r*.22)
      const streak = Math.exp(-Math.abs(y)*1.35 - Math.abs(x)*.064)
      const spike = Math.exp(-Math.abs(x)*1.4 - Math.abs(y)*.24)
      const light = core + .85 * glow + .69 * streak + .42 * spike
      const k = (j * size + i) * 4
      rgba[k] = Math.min(255, light * 109 + 170 * core)
      rgba[k+1] = Math.min(255, light * 197)
      rgba[k+2] = Math.min(255, light * 284)
      rgba[k+3] = 255 * (1 - smoothstep(r, 33, 47))
    }
  }
  const map = new T.DataTexture(rgba,size,size)
  map.needsUpdate = true
  map.generateMipmaps = true
  map.minFilter = T.LinearMipmapLinearFilter
  map.magFilter = T.LinearFilter
  const sprite = new T.Sprite(new T.SpriteMaterial({
    map, transparent:true, depthTest:false, depthWrite:false, blending:T.AdditiveBlending, toneMapped:false,
  }))
  sprite.name = '长镜头 · 水滴反光'
  sprite.visible = false
  sprite.renderOrder = 12
  root.add(sprite)
  return sprite
}

export function createReplayTrace(root) {
  const glint = focusGlint(root)
  const { point, publish } = exposure(root)
  const head = new T.Vector3(),
    shine = new T.Vector3()
  const pathView = Array.from({ length: steps + 1 }, () => ({
    p: new T.Vector3(),
    x: 0,
    y: 0,
    nx: 0,
    ny: 0,
    age: 0,
    t: 0,
  }))
  function trail(camera, state, focal, scale, gain) {
    const {
      time,
      book: { path },
    } = state
    const far = smoothstep(scale, 0.46, 3.6)
    const memory = 0.183 + 0.172 * far
    const reach = 165 + 55 * far
    const first = pathView[0]
    first.p.copy(head)
    first.x = head.x / scale
    first.y = head.y / scale
    let count = 0,
      travel = 0,
      prior = time
    for (let i = lastBefore(path, time - 1e-7); i >= 0 && count < steps; i--) {
      const q = path[i],
        prev = pathView[count],
        v = pathView[count + 1]
      v.p.fromArray(q, 1).applyMatrix4(camera.matrixWorldInverse)
      const d = v.p.distanceTo(prev.p)
      if (d < 1e-6 || d > (prior - q[0]) * 4010 + 0.15 || -v.p.z < camera.near) break
      const unit = -v.p.z / focal
      v.x = v.p.x / unit
      v.y = v.p.y / unit
      const dx = v.x - prev.x,
        dy = v.y - prev.y,
        span = Math.hypot(dx, dy)
      if (span < 0.00001) {
        if (time - q[0] >= memory || q[7] === 0) break
        continue
      }
      prior = q[0]
      travel += span
      v.nx = -dy / span
      v.ny = dx / span
      // 低帧率录像也要在真实曝光时限或画面弧长上截断，不能多画一个采样间隔。
      const timeRatio = (time - prior) / memory
      const lengthRatio = travel / reach
      v.age = Math.max(timeRatio, lengthRatio)
      if (v.age > 1) {
        const timePart = (time - memory - q[0]) / (time - q[0] - prev.t)
        const screenPart = (travel - reach) / span
        const depthRatio = prev.p.z / v.p.z
        const part = Math.max(
          0,
          timePart,
          screenPart > 0 ? screenPart / (depthRatio * (1 - screenPart) + screenPart) : 0,
        )
        v.p.lerp(prev.p, Math.min(1, part))
      }
      v.t = time - prior
      count++
      if (v.age >= 1 || q[7] === 0) break
    }
    if (!count) return
    pathView[count].age = 1
    // 拐点使用两侧法线的角平分线；锐角或完全反向时分开两段，不拉出长刺。
    function edge(a, b, c) {
      let nx = b.nx,
        ny = b.ny
      if (c) {
        const den = 1 + nx * c.nx + ny * c.ny
        if (den > 0.5) {
          nx = (nx + c.nx) / den
          ny = (ny + c.ny) / den
        }
      }
      const f = Math.max(0, 1 - a.age)
      const radius = (-a.p.z / focal) * (state.shot?.steady ? 5 + 5 * f : 3.85 + 1.15 * f)
      const power = gain * f ** 1.52 * (state.shot?.steady ? 1.9 : 1)
      point(a.p, -nx * radius, -ny * radius, 0, -5, power, 0)
      point(a.p, nx * radius, ny * radius, 0, 5, power, 0)
    }
    for (let i = 1; i <= count; i++) {
      const b = pathView[i]
      edge(pathView[i - 1], b, i > 1 ? pathView[i - 1] : null)
      edge(b, b, i < count ? pathView[i + 1] : null)
    }
  }
  function draw(camera, state, enabled = true) {
    const movie = state.shot?.steady
    glint.visible = !!movie
    if (movie) {
      glint.position.copy(state.player)
      glint.scale.setScalar(state.shot.radius * 96 / (405 * camera.projectionMatrix.elements[5]))
    }
    if (!enabled) return publish()
    const { player, dir, speed, hits, time, next } = state
    // 用 810 行作为角尺寸基准，独立于画质档、设备像素密度和窗口大小。
    const focal = 405 * camera.projectionMatrix.elements[5]
    head.copy(player).applyMatrix4(camera.matrixWorldInverse)
    // 按本体在画面中所占的尺寸退让，跟拍与近距离摄影完全保留原镜面。
    const scale = -head.z / focal
    if (scale < 0.07) return publish()
    const motion = smoothstep(speed, 0, 385)
    const wide = smoothstep(scale, 0.07, 0.35)
    if (motion > 0 && state.book?.path?.length)
      trail(camera, state, focal, scale, wide * motion * (0.52 + 0.25 * smoothstep(speed, 480, 1740)))
    if (movie) return publish()
    // 闪光中心落在圆头附近。穿出破口的一瞬用距离加强反射，分流及潮汐不触发。
    let exit = 0
    for (let i = Math.min(next || 0, hits?.length || 0) - 1; i >= 0 && time - hits[i].time < 0.2; i--) {
      const hit = hits[i]
      if (!hit.source && hit.to) {
        exit = 1 - smoothstep(player.distanceTo(hit.to), 1, 42)
        break
      }
    }
    shine.copy(player).addScaledVector(dir, 0.8).applyMatrix4(camera.matrixWorldInverse)
    shine.z += 0.74
    const strength = smoothstep(scale, 0.09, 0.55) * (1.1 + 0.55 * motion + 0.8 * exit)
    if (strength > 0.001) {
      const width = (-shine.z / focal) * 23
      for (const y of [-1, 1])
        for (const x of [-1, 1]) point(shine, x * width, y * width, x * 23, y * 23, strength, 1)
    }
    publish()
  }
  return { draw, hide() { glint.visible = false; publish() } }
}
