import * as T from 'three/webgpu'
import { normalView, positionViewDirection, positionLocal, vec3, uniform } from 'three/tsl'
import { forms } from './guidance.js'
import { waveRadius, waveSpeed } from './drop-powers.js'

const V = (...args) => new T.Vector3(...args)
const tau = Math.PI * 2
const { sin, cos, pow, PI } = Math
const { lerp, smoothstep } = T.MathUtils
const light = { transparent: true, blending: T.AdditiveBlending, depthWrite: false, toneMapped: false }

// 三种剖面沿用原始水滴的经线与顶点序，变形时连续改变实体网格和法线。
function profile(base, index) {
  const result = base.clone()
  const pos = result.attributes.position
  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i),
      y = pos.getY(i),
      z = pos.getZ(i)
    const t = (z + 1.75) / 3.5,
      a = Math.atan2(y, x)
    if (index === 1) {
      const radius = 0.395 * pow(Math.max(0, sin(PI * t)), 0.79) * (1 + 0.15 * cos(3 * a - 0.81 * t))
      pos.setXYZ(i, radius * cos(a), radius * sin(a), z * 1.37)
    } else if (index === 2) pos.setXYZ(i, x * 0.78, y * 0.78, z * 0.8)
    else {
      const r = 0.715 * sin(t * PI)
      pos.setXYZ(i, r * cos(a), r * sin(a), -0.82 * cos(t * PI))
    }
  }
  result.computeVertexNormals()
  result.computeBoundingSphere()
  return result
}

// 闭合截面沿参数曲线扫掠。侧翼与弧瓣都是有厚度、参与反射的曲面。
function sweep(shape, rows = 70, sections = 20) {
  const pos = [],
    idx = []
  for (let i = 0; i <= rows; i++)
    for (let j = 0; j < sections; j++) {
      pos.push(...shape(i / rows, (j * tau) / sections))
      if (i === 0) continue
      const a = (i - 1) * sections + j,
        b = (i - 1) * sections + ((j + 1) % sections)
      idx.push(a, b, b + sections, a, b + sections, a + sections)
    }
  const geo = new T.BufferGeometry()
  geo.setAttribute('position', new T.Float32BufferAttribute(pos, 3))
  geo.setIndex(idx)
  geo.computeVertexNormals()
  return geo
}
function spiral(t, phi, trim = false) {
  const a = 0.21 + t * 0.86
  const bulge = Math.pow(sin(t * PI), 0.72)
  const thickness = trim ? 0.012 : 0.091
  const radius = 0.158 + 0.87 * t + 0.15 * bulge + (trim ? -0.233 * bulge : 0.235 * bulge * cos(phi))
  const y = sin(phi) * bulge * thickness
  const x = radius + (trim ? 0.014 * bulge * cos(phi) : 0)
  return [x * cos(a) - y * sin(a), x * sin(a) + y * cos(a), -1.99 + 3.9 * t]
}
function crescent(t, phi, trim = false) {
  const a = t * 1.98,
    amp = pow(sin(PI * t), 0.51)
  const r = 1.145 + (trim ? -0.179 * amp : 0.178 * amp * cos(phi)) + (trim ? 0.013 * amp * cos(phi) : 0)
  const z = 0.28 * sin(a * 3 - 0.4) - (trim ? 0.012 : 0.112) * amp * sin(phi)
  return [r * cos(a), r * sin(a), z]
}
function haloTexture() {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 96
  const ctx = canvas.getContext('2d')
  const fill = ctx.createRadialGradient(48, 48, 0, 48, 48, 48)
  for (const [r, a] of [
    [0, 1],
    [0.055, 0.98],
    [0.12, 0.51],
    [0.28, 0.13],
    [0.52, 0.038],
    [1, 0],
  ])
    fill.addColorStop(r, 'rgba(255,255,255,' + a + ')')
  ctx.fillStyle = fill
  ctx.fillRect(0, 0, 96, 96)
  return new T.CanvasTexture(canvas)
}
function ribbon(count) {
  const geo = new T.BufferGeometry()
  const pos = new T.BufferAttribute(new Float32Array(count * 6), 3).setUsage(T.DynamicDrawUsage)
  const colors = [],
    indices = []
  for (let j = 0; j < count; j++) {
    const v = 1 - j / (count - 1),
      i = j * 2
    colors.push(v, v, v, v, v, v)
    if (j) indices.push(i - 2, i - 1, i, i, i - 1, i + 1)
  }
  geo.setAttribute('position', pos)
  const normals = new T.BufferAttribute(new Float32Array(count * 6), 3)
  for (let i = 0; i < count * 2; i++) normals.setXYZ(i, 0, 0, 1)
  geo.setAttribute('normal', normals)
  geo.setAttribute('color', new T.Float32BufferAttribute(colors, 3))
  geo.setIndex(indices)
  return geo
}

export function dropForms(scene, drop, drive, powers) {
  const base = drop.geometry
  const cores = [base, ...[1, 2, 3].map((i) => profile(base, i))]
  const morph = base.clone(),
    start = base.clone()
  const body = new T.Group(),
    fx = new T.Group(),
    mirrors = []
  const groups = forms.map(() => new T.Group())
  body.add(...groups)
  body.visible = fx.visible = false
  scene.add(body, fx)
  const tex = haloTexture()
  const glow = (parent, color, size) => {
    const sprite = new T.Sprite(new T.SpriteMaterial({ ...light, map: tex, color }))
    sprite.scale.setScalar(size)
    parent.add(sprite)
    return sprite
  }
  function metal(parent, geo) {
    const o = new T.Mesh(geo, drop.material)
    parent.add(o)
    mirrors.push(o)
    return o
  }
  for (const index of [1, 3]) {
    const shape = index === 1 ? spiral : crescent
    const blade = sweep(shape)
    const fillet = sweep((t, a) => shape(t, a, true), 72, 10)
    const mat = new T.MeshBasicMaterial({ color: forms[index].color, side: T.DoubleSide })
    const rim = new T.MeshBasicMaterial({
      ...light,
      color: forms[index].color,
      opacity: 0.31,
      side: T.DoubleSide,
    })
    for (let i = 0; i < 3; i++) {
      const sector = new T.Group()
      groups[index].add(sector)
      sector.rotation.z = (i * tau) / 3
      metal(sector, blade)
      const edge = new T.Mesh(fillet, mat)
      sector.add(edge)
      const corona = new T.Mesh(fillet, rim)
      sector.add(corona)
      corona.scale.set(1.021, 1.021, 1.004)
      const pin = glow(sector, forms[index].color, 0.53)
      pin.position.fromArray(shape(index === 1 ? 0.99 : 0.025, 0, true))
    }
  }
  const satellites = powers.wings.map((w) => {
    const pod = new T.Group()
    groups[2].add(pod)
    const silver = metal(pod, base)
    silver.scale.set(0.42, 0.42, 0.5)
    const pin = glow(pod, forms[2].color, 0.54)
    pin.position.z = 0.85
    const tip = glow(fx, forms[2].color, 2.6)
    const meter = metal(fx, base)
    meter.scale.copy(silver.scale)
    const tail = new T.Mesh(
      ribbon(w.trail.length),
      new T.MeshBasicMaterial({
        ...light,
        side: T.DoubleSide,
        color: forms[2].color,
        vertexColors: true,
        opacity: 0.72,
      }),
    )
    tail.frustumCulled = false
    fx.add(tail)
    return { pod, w, tip, meter, tail }
  })
  // 冲击波的外沿按视角掠射强度发亮。嵌套球面贴着传播半径前进，
  // 相机穿入后不会出现近裁剪面切开光圈的亮条。
  const shell = new T.Group()
  fx.add(shell)
  const strength = uniform(0)
  const shellGeo = new T.SphereGeometry(1, 112, 72)
  const edge = normalView.dot(positionViewDirection).abs().oneMinus().clamp(0, 1)
  const normal = positionLocal.normalize()
  const haze = normal.x
    .mul(47)
    .add(normal.y.mul(13))
    .sin()
    .mul(0.14)
    .add(0.8)
    .add(normal.z.mul(95).sub(normal.y.mul(51)).cos().mul(0.08))
  const rim = vec3(0.39, 0.12, 0.95)
    .mul(edge.pow(3.8).mul(0.79))
    .add(vec3(0.76, 0.67, 1).mul(edge.pow(21).mul(2.4)))
    .mul(haze)
    .mul(strength)
  const waveMat = new T.MeshBasicNodeMaterial({ ...light })
  waveMat.colorNode = rim
  const skin = new T.Mesh(shellGeo, waveMat)
  shell.add(skin)
  const echoMat = new T.MeshBasicNodeMaterial({ ...light })
  echoMat.colorNode = rim.mul(0.27)
  const echo = new T.Mesh(shellGeo, echoMat)
  shell.add(echo)
  const front = glow(shell, 0xb592ff, 2.1)
  // 符合传播方向的短弧在球面上逐渐散开，背面由实际空间深度遮挡。
  const arc = new T.BufferGeometry()
  const points = [],
    luma = [],
    triangles = []
  for (let i = 0; i < 132; i++) {
    const a = i * 2.39996323,
      z = (i + 0.5) / 66 - 1,
      radius = Math.sqrt(1 - z * z)
    const r = V(cos(a) * radius, sin(a) * radius, z)
    const width = 0.00065 + 0.00057 * (1 + sin(a * 41))
    const left = V(-sin(a), cos(a), 0).multiplyScalar(width)
    for (let k = 0; k < 3; k++) {
      const q = r.clone().multiplyScalar(1 - (2 - k) * (0.025 + 0.017 * sin(i * 9)))
      const power = k === 2 ? 1.8 : k ? 0.37 : 0
      const base = points.length / 3
      for (const side of [-1, 1]) {
        points.push(...q.clone().addScaledVector(left, side).toArray())
        luma.push(0.62 * power, 0.35 * power, power)
      }
      if (k) triangles.push(base - 2, base - 1, base, base, base - 1, base + 1)
    }
  }
  arc.setAttribute('position', new T.Float32BufferAttribute(points, 3))
  arc.setAttribute('color', new T.Float32BufferAttribute(luma, 3))
  arc.setIndex(triangles)
  arc.computeVertexNormals()
  const sparks = new T.Mesh(
    arc,
    new T.MeshBasicMaterial({ ...light, vertexColors: true, side: T.DoubleSide }),
  )
  shell.add(sparks)
  const up = V(),
    side = V(),
    tangent = V(),
    tailAxis = V(),
    nose = V(0, 0, -1)
  const tailLight = glow(body, 0xb4fbff, 1.1)
  const collar = new T.Mesh(
    new T.RingGeometry(0.975, 1, 86),
    new T.MeshBasicMaterial({ ...light, side: T.DoubleSide }),
  )
  body.add(collar)
  let since = -1,
    index = 0,
    previous = 0,
    lastMode,
    back = 6.8
  function reset() {
    // 重开会把物理时钟归零。上一局的变形时间不能继续参与新一局的插值。
    since = -1
    previous = index = drive.form
    lastMode = undefined
    drop.geometry = cores[index]
    back = [6.8, 8.6, 8.05, 7.9][index]
  }
  function distance(dt, aspect) {
    const desired = [6.8, 8.6, 8.05, 7.9][drive.form] + Math.max(0, 1.54 - aspect) * 2.55
    back = lerp(back, desired, 1 - Math.exp(-dt * 12))
    return back
  }
  function blend(out, from, to, k) {
    const a = out.array,
      b = from.array,
      c = to.array
    for (let i = 0; i < a.length; i++) a[i] = lerp(b[i], c[i], k)
    out.needsUpdate = true
  }
  function shape(i, t, immediate) {
    if (i !== index || immediate) {
      since = immediate ? t - 1 : t
      previous = index
      index = i
      for (const key of ['position', 'normal'])
        start.attributes[key].array.set(drop.geometry.attributes[key].array)
    }
    const f = smoothstep(t - since, 0, 0.31)
    if (f < 1) {
      for (const key of ['position', 'normal'])
        blend(morph.attributes[key], start.attributes[key], cores[i].attributes[key], f)
      drop.geometry = morph
    } else drop.geometry = cores[i]
    for (let k = 1; k < 4; k++) {
      const obj = groups[k]
      const size = k === index ? f : k === previous ? 1 - f : 0
      obj.visible = size > 0.002
      if (obj.visible) obj.scale.setScalar(size)
    }
    collar.visible = f < 1
    if (collar.visible) {
      collar.material.color.set(forms[i].color)
      collar.material.opacity = Math.sin(f * PI) * 0.8
      collar.position.z = 3.8 * f - 1.9
      collar.scale.setScalar(0.92 + 0.52 * Math.sin(PI * f))
    }
    return f
  }
  function draw(mode, clock, time, frozen, c, quality, record) {
    const menu = mode === 'menu',
      flight = ['play', 'pause', 'end'].includes(mode)
    body.visible = (menu || flight) && drop.visible
    fx.visible = flight
    if (!body.visible) {
      drop.geometry = base
      drop.scale.setScalar(1)
      lastMode = mode
      return
    }
    const i = record?.form ?? drive.form
    const phase = menu ? (frozen ? 0 : clock) : time
    const mix = shape(
      i,
      menu ? clock : time,
      record?.jump || (mode !== lastMode && (mode !== 'play' || lastMode !== 'pause')) ||
        (mode === 'pause' && i !== index),
    )
    lastMode = mode
    for (const m of mirrors) m.material = drop.material
    const boost = record ? !!record.run : !!drive.run && mode === 'play'
    body.position.copy(drop.position)
    body.quaternion.copy(drop.quaternion)
    let factor = 1
    if (menu) {
      const size = [1, 0.735, 0.79, 0.873],
        angle = [0, 0, -0.38, -0.54]
      factor = lerp(size[previous], size[i], mix)
      body.rotateY(lerp(angle[previous], angle[i], mix))
      drop.quaternion.copy(body.quaternion)
      const lift = lerp(previous ? 0.18 : 0, i ? 0.18 : 0, mix)
      body.position.y += lift
      drop.position.y += lift
    }
    body.scale.setScalar(factor)
    drop.scale.setScalar(factor)
    groups[1].rotation.z = 0.19 + phase * 0.37
    groups[3].rotation.z = phase * 1.21
    groups[3].rotation.x = 0.21 + 0.26 * sin(phase * 0.96)
    groups[3].rotation.y = 0.29 * cos(phase * 0.86)
    tailLight.visible = boost
    if (boost) {
      tailLight.position.z = [1.73, 2.38, 1.35, 0.84][i]
      tailLight.material.color.set(forms[i].color)
      tailLight.material.opacity = 0.65 + 0.15 * sin(phase * 42)
    }
    for (let n=0;n<satellites.length;n++) {
      const {pod,tip,meter,tail}=satellites[n]
      const w=record?record.wings[n]:satellites[n].w
      const active = flight && w.active
      pod.visible = !active
      const angle = menu ? 1.08 + 0.32 * sin(phase) : 0.29 + 0.24 * sin(phase * 2.28)
      pod.position.set(
        1.16 * cos(angle) * w.side,
        1.16 * sin(angle) * w.side,
        0.47 + 0.12 * sin(phase * 2 + w.side),
      )
      pod.rotation.y = w.side * 0.117
      meter.visible = tip.visible = tail.visible = active
      if (!active) continue
      meter.position.copy(w.pos)
      meter.quaternion.setFromUnitVectors(nose, w.velocity)
      tip.position.copy(w.pos)
      tip.scale.setScalar(T.MathUtils.clamp(c.position.distanceTo(w.pos) * 0.067, 2.5, 52))
      const pos = tail.geometry.attributes.position
      c.getWorldDirection(tailAxis)
      for (let j = 0; j < w.trail.length; j++) {
        const u = j ? w.trail[j - 1] : w.pos
        tangent.subVectors(u, w.trail[j])
        up.subVectors(c.position, u)
        const width = Math.min(2.3, up.length() * 0.0029) * smoothstep(-up.dot(tailAxis), 1, 63)
        side
          .crossVectors(up, tangent)
          .normalize()
          .multiplyScalar(width * (1 - j / w.trail.length))
        pos.setXYZ(j * 2, u.x - side.x, u.y - side.y, u.z - side.z)
        pos.setXYZ(j * 2 + 1, u.x + side.x, u.y + side.y, u.z + side.z)
      }
      pos.needsUpdate = true
      tail.material.opacity = w.returning ? 0.26 : 0.88
    }
    const wave = record?.pulse??powers.pulse
    shell.visible = wave.active
    if (wave.active) {
      shell.position.copy(wave.center)
      shell.quaternion.setFromUnitVectors(nose, wave.normal)
      shell.scale.setScalar(Math.max(0.05, wave.radius))
      const peak = waveRadius / waveSpeed
      const fade = 1 - smoothstep(wave.t, peak - 0.14, peak + 0.21)
      strength.value = fade
      echo.visible = quality > 0
      echo.scale.setScalar(0.93 - 0.41 * wave.t)
      sparks.material.opacity = 0.86 * fade
      front.material.opacity = 0.48 * fade
    }
  }
  function frameWave(camera, focus, age) {
    const dist = camera.position.distanceTo(focus)
    const wide = Math.max(1, 1.38 / camera.aspect) * waveRadius * 2.65
    const spread = smoothstep(age, 0, 0.54)
    const pull = lerp(dist, Math.max(dist, wide), spread)
    // 由舰体特写转到波心，舰艏或舰尾中弹时也能看到冲击波的完整外缘。
    camera.position.sub(focus).setLength(pull)
    focus.lerp(powers.pulse.center, spread * 0.87)
    camera.position.add(focus)
  }
  return { draw, distance, frameWave, reset }
}
