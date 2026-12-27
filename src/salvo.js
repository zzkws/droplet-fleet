// 联合舰队防御火力。场景采用米和秒，发射之后不再追踪目标。
import * as T from 'three/webgpu'
import { attribute, cameraViewMatrix, cameraProjectionMatrix, uv, vec2, vec3, vec4 } from 'three/tsl'

export const projectileSpeed = Object.freeze({
  lance: 1800,
  arc: 1350,
  plasma: 760,
  screen: 1080,
  needle: 2180,
  fighter: 1550,
})
const names = Object.keys(projectileSpeed)
const styles = {
  // radius 含触发余量，width 为辉光范围。两者分开，远处的可视性不影响命中。
  lance: { radius: 0.27, width: 0.21, length: 93, flash: 11, core: 0xffce67 },
  arc: { radius: 0.2, width: 0.16, length: 43, flash: 8, core: 0x95edff },
  plasma: { radius: 0.47, width: 0.41, length: 34, flash: 16, core: 0xffefa1 },
  screen: { radius: 0.19, width: 0.13, length: 29, flash: 9, core: 0xf6caff },
  needle: { radius: 0.17, width: 0.12, length: 118, flash: 7, core: 0xdffff2 },
  fighter: { radius: 0.16, width: 0.09, length: 19, flash: 3, core: 0xb8eaff },
}
const V = (x, y, z) => new T.Vector3(x, y, z)
const up = V(0, 1, 0),
  xAxis = V(1, 0, 0),
  clamp = T.MathUtils.clamp
// 从圆头向尾尖排列的包络球，轴坐标以水滴中心为零、前进方向为正。
const hull = [
  [0.91, 0.81],
  [0.46, 0.77],
  [-0.02, 0.66],
  [-0.5, 0.5],
  [-0.96, 0.34],
  [-1.34, 0.18],
  [-1.62, 0.09],
]

// 所有弹道、余辉和碎片共用一个实例批次。让射线在相机空间中展开，
// 近处限制最大张角，远处留下窄小的光芯。圆斑与细长光斑也使用同一个着色器。
function streakBatch(scene) {
  const capacity = 3072
  const data = new Float32Array(capacity * 16)
  const stream = new T.InstancedInterleavedBuffer(data, 16)
  const geo = new T.InstancedBufferGeometry().copy(new T.PlaneGeometry())
  function field(name, index) {
    geo.setAttribute(name, new T.InterleavedBufferAttribute(stream, 4, index * 4))
    return attribute(name, 'vec4')
  }
  const a = field('salvoA', 0),
    b = field('salvoB', 1)
  const tint = field('salvoTint', 2),
    shape = field('salvoShape', 3)
  const mat = new T.MeshBasicNodeMaterial({
    transparent: true,
    depthWrite: false,
    depthTest: true,
    side: T.DoubleSide,
    blending: T.AdditiveBlending,
    toneMapped: false,
  })
  mat.forceSinglePass = true
  const tail = cameraViewMatrix.mul(vec4(a.xyz, 1))
  const head = cameraViewMatrix.mul(vec4(b.xyz, 1))
  const delta = tail.xy.mul(head.z).sub(head.xy.mul(tail.z))
  // 圆斑两端是同一个点。显式固定切向，避免投影的浮点误差使横向星芒转动。
  const tangent = shape.z
    .greaterThan(0)
    .select(vec2(1, 0), delta.dot(delta).greaterThan(1e-12).select(delta.normalize(), vec2(1, 0)))
  const side = vec2(tangent.y.negate(), tangent.x)
  const u = uv().x,
    xy = uv().mul(2).sub(1)
  const center = u.mix(tail, head),
    depth = center.z.negate().max(0.03)
  const radius = u.mix(a.w, b.w).add(depth.mul(shape.x)).min(depth.mul(shape.y))
  const offset = side.mul(xy.y).add(tangent.mul(xy.x).mul(shape.w)).mul(radius)
  mat.vertexNode = cameraProjectionMatrix.mul(vec4(center.xy.add(offset), center.z, 1))
  const r2 = xy.y.mul(xy.y).add(xy.x.mul(xy.x).mul(shape.z.max(0)))
  const core = r2.mul(-66).exp(),
    glow = r2.mul(-6.5).exp()
  const falloff = shape.z.abs().mix(u.smoothstep(0, 0.89).mul(u.smoothstep(0.92, 1).oneMinus()), 1)
  const light = core.mul(0.9).add(glow.mul(0.32)).mul(falloff).mul(tint.a)
  mat.fragmentNode = vec4(tint.rgb.mul(light), 1)
  const mesh = new T.Mesh(geo, mat)
  mesh.name = '联合舰队 · 弹道与溅射'
  mesh.visible = mesh.frustumCulled = false
  mesh.renderOrder = 6
  scene.add(mesh)
  let count = 0
  function put(start, end, color, gain, width, angle = 0.004, dot = 0, stretch = 0.08, max = 0.041) {
    if (count >= capacity || gain < 0.001) return
    const i = count++ * 16
    start.toArray(data, i)
    data[i + 3] = dot ? width : width * 0.48
    end.toArray(data, i + 4)
    data[i + 7] = width
    color.toArray(data, i + 8)
    data[i + 11] = gain
    data[i + 12] = angle
    data[i + 13] = max
    data[i + 14] = dot
    data[i + 15] = stretch
  }
  function spot(p, color, gain, width, angle, stretch = 1, max = 0.055) {
    put(p, p, color, gain, width, angle, 1, stretch, max)
  }
  function flush() {
    geo.instanceCount = count
    mesh.visible = count > 0
    if (count) {
      stream.clearUpdateRanges()
      stream.addUpdateRange(0, count * 16)
      stream.needsUpdate = true
    }
    count = 0
  }
  return { put, spot, flush, mesh }
}

export function createSalvo(scene, colors = [0xff5341, 0x40baff, 0xffaf32, 0xbd8aff, 0x4bffd6]) {
  const stats = { shots: 0, deflected: 0, near: 0, active: 0, overflow: 0 }
  const { put, spot, flush, mesh } = streakBatch(scene)
  const palette = colors.map((c) => new T.Color(c))
  const ink = Object.fromEntries(names.map((k) => [k, new T.Color(styles[k].core)]))
  const white = new T.Color(0xe7faff)
  const pool = Array.from({ length: 384 }, () => ({
    pos: V(),
    dir: V(),
    nearPos: V(),
  }))
  const rounds = []
  const flares = Array.from({ length: 96 }, () => ({
    pos: V(),
    incoming: V(),
    normal: V(),
    rebound: V(),
    center: V(),
    age: 0,
    life: 0,
  }))
  let cursor = 0
  function flare(b, type, life) {
    const f = flares[cursor++ % flares.length]
    f.type = type
    f.n = b.n
    f.kind = b.kind
    f.pos.copy(b.pos)
    f.age = 0
    f.life = life
    f.phase = cursor * 2.39996
    return f
  }

  const axis = V(),
    right = V(),
    top = V()
  function basis(dir) {
    right.crossVectors(dir, Math.abs(dir.y) > 0.95 ? xAxis : up).normalize()
    top.crossVectors(right, dir)
  }
  function fire({ n, kind = names[n], from, aim, owner },time=0) {
    const speed = projectileSpeed[kind]
    const distance = axis.subVectors(aim, from).length()
    if (!Number.isFinite(speed) || !palette[n] || !Number.isFinite(distance) || distance < 1e-6) return 0
    axis.divideScalar(distance)
    const spread = kind === 'screen'
    const count = spread ? 5 : 1
    if (pool.length < count) {
      stats.overflow += count
      return 0
    }
    if (spread) basis(axis)
    const slope = Math.sin(stats.shots * 1.731) * 0.6
    for (let i = 0; i < count; i++) {
      const b = pool.pop()
      b.n = n
      b.kind = kind
      b.owner = owner
      b.pos.copy(from)
      b.dir.copy(axis)
      b.speed = speed
      b.age = 0
      b.life = Math.min(16, (distance + 1250) / speed)
      b.closest = 144
      b.reported = false
      if (!i) flare(b, 'muzzle', kind === 'plasma' ? 0.19 : 0.115)
      else {
        const offset = (i % 2 ? 1 : -1) * Math.ceil(i / 2) * clamp(9 / distance, 0.006, 0.045)
        b.dir
          .addScaledVector(right, offset)
          .addScaledVector(top, offset * slope + Math.abs(offset) * 0.22)
          .normalize()
      }
      b.line=record?.shot(time,b,i===0)
      rounds.push(b)
    }
    stats.shots += count
    stats.active = rounds.length
    return count
  }
  const player = V(),
    heading = V(0, 0, -1),
    travel = V(),
    rel = V(),
    delta = V(),
    probe = V(),
    normal = V(),
    contact = V()
  function step(dt, ctx) {
    if (!(dt > 0)) return
    const { p, prev, dir, notify } = ctx
    player.copy(p)
    heading.copy(dir)
    travel.subVectors(p, prev)
    for (const f of flares) if (f.age < f.life) f.age += dt
    for (let i = rounds.length - 1; i >= 0; i--) {
      const b = rounds[i]
      const span = Math.min(dt, b.life - b.age)
      const length = b.speed * span
      // 在随水滴平移的系里求弹丸的相对线段，以同一参数插值双方位置。
      rel.subVectors(b.pos, prev)
      delta
        .copy(b.dir)
        .multiplyScalar(length)
        .addScaledVector(travel, -span / dt)
      const a = delta.lengthSq()
      const closest = a > 1e-14 ? clamp(-rel.dot(delta) / a, 0, 1) : 0
      const d2 = probe.copy(rel).addScaledVector(delta, closest).lengthSq()
      let t = Infinity
      if (d2 < 6.25) {
        for (const [offset, r] of hull) {
          probe.copy(rel).addScaledVector(dir, -offset)
          const radius = r + styles[b.kind].radius
          const c = probe.lengthSq() - radius * radius
          const k = probe.dot(delta)
          const q = k * k - a * c
          if (c > 0 && (a < 1e-14 || k >= 0 || q < 0)) continue
          const entry = c <= 0 ? 0 : c / (Math.sqrt(q) - k)
          if (entry > 1 || entry >= t) continue
          t = entry
          normal.copy(probe).addScaledVector(delta, t).normalize()
          if (normal.lengthSq() < 0.99) normal.copy(b.dir).negate()
          contact.copy(normal).multiplyScalar(r).addScaledVector(dir, offset)
        }
      }
      if (t <= 1) {
        const f = flare(b, 'hit', 0.28)
        f.center.copy(prev).addScaledVector(travel, (t * span) / dt)
        f.pos.copy(f.center).add(contact)
        f.incoming.copy(b.dir)
        f.trace = Math.min(styles[b.kind].length, (b.age + t * span) * b.speed)
        f.section = clamp((0.91 - contact.dot(dir)) / 2.66, 0, 0.95)
        f.normal.copy(normal)
        f.rebound.copy(delta).normalize().reflect(normal)
        // 正面入射仍稍向侧方崩散，使回弹和来弹可分别读出。
        basis(normal)
        f.rebound
          .addScaledVector(right, 0.31 * Math.cos(f.phase))
          .addScaledVector(top, 0.31 * Math.sin(f.phase))
          .normalize()
        record?.deflect(b.line,ctx.time-dt+t*span,f)
        stats.deflected++
        notify?.('deflect', {
          n: b.n,
          kind: b.kind,
          owner: b.owner,
          pos: f.pos.clone(),
          dir: b.dir.clone(),
          normal: normal.clone(),
        })
      } else {
        if (!b.reported) {
          if (closest > 0 && d2 < b.closest) {
            b.closest = d2
            b.nearPos.copy(b.pos).addScaledVector(b.dir, closest * length)
          }
          // 等到已飞离，避免接近时先报擦过、随即又报命中。
          if (b.closest < 144 && closest < 1 && probe.addVectors(rel, delta).lengthSq() > 6.25) {
            b.reported = true
            stats.near++
            notify?.('near', {
              n: b.n,
              kind: b.kind,
              owner: b.owner,
              pos: b.nearPos.clone(),
              dir: b.dir.clone(),
            })
          }
        }
        b.pos.addScaledVector(b.dir, length)
        b.age += span
        if (b.age < b.life) continue
      }
      const last = rounds.pop()
      if (i < rounds.length) rounds[i] = last
      b.owner = null
      pool.push(b)
    }
    stats.active = rounds.length
  }

  const start = V(),
    end = V(),
    center = V(),
    vec = V()
  // 取 Blender 原剖面的后半段三阶贝塞尔曲线，沿镜面掠过几道短促的反光。
  // 正面命中落在水滴背面时，追尾视角也能看到光沿两侧卷过。
  function glint(f, quality) {
    const age = f.age / 0.135
    if (age >= 1) return
    const t = f.section + (1 - f.section) * age,
      s = 1 - t
    const z = 0.91 * s ** 3 + 0.57 * s * s * t - 2.73 * s * t * t - 1.75 * t ** 3
    const radius = 0.8 * s ** 3 + 2.4 * s * s * t + 0.735 * s * t * t + 0.016
    center.copy(player).addScaledVector(heading, z)
    basis(heading)
    const steps = quality > 0 ? 7 : 4
    for (let band = 0; band < 3; band++) {
      const phase = f.phase + band * 2.0944 + age * 0.37
      for (let i = 0; i <= steps; i++) {
        const theta = phase + ((1.35 - band * 0.21) * i) / steps
        end
          .copy(center)
          .addScaledVector(right, Math.cos(theta) * radius)
          .addScaledVector(top, Math.sin(theta) * radius)
        if (i) {
          const fade = (1 - age) ** 1.45 * Math.sin((Math.PI * (i - 0.5)) / steps)
          put(start, end, palette[f.n], fade * 0.95, 0.089, 0.002, -1)
          if (quality > 0) put(start, end, ink[f.kind], fade * 0.73, 0.037, 0.001, -1)
          if (quality === 2) put(start, end, palette[f.n], fade * 0.12, 0.24, 0.003, -1)
        }
        start.copy(end)
      }
    }
  }
  function tracer(b, quality) {
    const { pos, dir, kind, n, age, speed, life } = b
    const { width: w, length } = styles[kind]
    const color = palette[n],
      core = ink[kind]
    const gain = Math.min(1, (life - age) * 6)
    const l = Math.min(length, speed * age)
    const small = kind === 'fighter' || kind === 'screen'
    const angle = small ? 0.0026 : 0.0045
    if (l > 0.01) {
      start.copy(pos).addScaledVector(dir, -l)
      put(start, pos, color, gain * 1.05, w, angle)
      if (quality > 0 && !small) put(start, pos, color, gain * 0.13, w * 3, angle * 2.2)
      if (kind === 'lance' || kind === 'needle') {
        start.copy(pos).addScaledVector(dir, -l * (kind === 'lance' ? 0.54 : 0.83))
        put(start, pos, core, gain * 1.35, w * 0.45, angle * 0.46)
      }
      if (kind === 'arc' || kind === 'lance') {
        start.copy(pos).addScaledVector(dir, -l * 0.82)
        end.copy(pos).addScaledVector(dir, -l * 0.64)
        put(start, end, core, gain * 0.9, w * 0.6, angle * 0.63)
      }
      if (kind === 'plasma' && quality > 0) {
        for (let i = 1; i <= 3; i++) {
          end.copy(pos).addScaledVector(dir, -l * i * 0.24)
          spot(end, color, (gain * 0.64) / i, (w * 2) / i, 0.005)
        }
      }
    }
    spot(pos, color, gain * 0.8, w * (kind === 'plasma' ? 3.2 : 2.1), angle * 2.2)
    spot(pos, core, gain * 1.9, w, angle)
    if (quality > 0 && kind === 'plasma') spot(pos, color, gain * 0.46, w * 0.49, 0.0023, 10, 0.01)
  }
  function flash(f, quality) {
    const { n, kind, pos, age: t, life } = f
    const color = palette[n],
      core = ink[kind]
    const fade = (1 - t / life) ** 2
    if (f.type === 'muzzle') {
      const w = styles[kind].flash * (0.6 + 0.4 * fade)
      spot(pos, color, fade * 1.3, w, 0.012)
      spot(pos, core, fade * 2.1, w * 0.39, 0.003)
      if (quality > 0) spot(pos, color, fade * 0.68, w * 0.17, 0.0018, 10, 0.007)
      return
    }
    const { normal, rebound } = f
    const gleam = Math.max(0, 1 - t / 0.102) ** 2
    // 保留约两帧的入射余迹。即使一帧内跨过数十米，也能看出弹从哪里来。
    if (t < 0.046 && f.trace > 0.01) {
      const strength = (1 - t / 0.046) ** 2
      start.copy(pos).addScaledVector(f.incoming, -f.trace)
      put(start, pos, color, strength * 0.72, styles[kind].width * 0.73, 0.003)
    }
    // 接触高光随表面短暂移动。碎片与主弹在原撞击点分离，保留惯性。
    center.copy(pos).sub(f.center).add(player).addScaledVector(normal, 0.05)
    spot(center, color, gleam * 1.2, 0.72, 0.004, 1, 0.09)
    spot(center, white, gleam * 1.8, 0.18, 0.001)
    spot(center, core, gleam * 0.74, 0.075, 0.001, 9, 0.013)
    basis(normal)
    for (let i = 0; i < (quality === 0 ? 5 : 10); i++) {
      const phase = f.phase + 2.39996 * i
      const horizontal = Math.cos(phase),
        vertical = Math.sin(phase)
      vec
        .copy(normal)
        .multiplyScalar(0.18 + 0.32 * (i % 3))
        .addScaledVector(right, horizontal)
        .addScaledVector(top, vertical)
      const d = t * (8 + ((i * 19) % 23))
      start.copy(pos).addScaledVector(vec, Math.max(0, d - 0.23 - 0.25 * (i % 3)))
      end.copy(pos).addScaledVector(vec, d + 0.07)
      put(start, end, i % 2 ? color : core, fade * 1.04, 0.045, 0.0015)
      if (quality > 0 && gleam && i < 5) {
        start.copy(center).addScaledVector(vec, t * 3)
        end.copy(center).addScaledVector(vec, t * 10 + 0.24)
        put(start, end, core, gleam * 1.28, 0.056, 0.002)
      }
    }
    const d = t * projectileSpeed[kind] * 0.29
    start.copy(pos).addScaledVector(rebound, Math.max(0, d - 13))
    end.copy(pos).addScaledVector(rebound, d + 0.1)
    put(start, end, color, fade * 1.4, 0.14, 0.0036)
    spot(end, core, fade * 1.55, 0.21, 0.006)
    glint(f, quality)
  }
  function draw(quality = 1) {
    for (const f of flares) if (f.age < f.life) flash(f, quality)
    for (const b of rounds) tracer(b, quality)
    flush()
  }
  function hide() {
    mesh.visible = false
  }
  function reset() {
    hide()
    while (rounds.length) {
      const b = rounds.pop()
      b.owner = null
      pool.push(b)
    }
    for (const f of flares) f.life = 0
    cursor = 0
    for (const key of Object.keys(stats)) stats[key] = 0
  }
  // 回放使用发射时的方向和碰撞点。任意拖动时间轴，都不会重新随机一次散布。
  let record
  const ghost = {pos:V(),dir:V(),center:V(),normal:V(),rebound:V(),incoming:V()}
  function replay(rounds, n, time, p, dir, quality){
    player.copy(p)
    heading.copy(dir)
    for(let k=n-1;k>=0;k--){
      const a=rounds[k],t=time-a[0]
      if(t>16.32)break
      if(t<0)continue
      const b=ghost
      b.kind=names[a[2]]
      b.n=a[1]
      b.pos.fromArray(a,4)
      b.dir.fromArray(a,7)
      b.age=t
      b.speed=projectileSpeed[b.kind]
      if(a[3]&&t<.19){
        b.type='muzzle'
        b.life=b.kind==='plasma'?.19:.115
        if(t<b.life)flash(b,quality)
      }
      if(a[11]>=0&&time>=a[11]){
        const elapsed=time-a[11]
        if(elapsed<.28){
          b.type='hit';b.life=.28;b.age=elapsed
          b.pos.fromArray(a,13);b.center.fromArray(a,16)
          b.normal.fromArray(a,19);b.rebound.fromArray(a,22)
          b.phase=a[25];b.trace=a[26];b.section=a[27];b.incoming.copy(b.dir)
          flash(b,quality)
        }
      }else if(t<a[10]){
        b.life=a[10]
        b.pos.addScaledVector(b.dir,b.speed*t)
        tracer(b,quality)
      }
    }
    flush()
  }

  return { fire, step, draw, hide, reset, stats, replay, capture(log){record=log} }
}
