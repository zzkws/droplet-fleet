// 整段按绝对时间采样。第二章可直接跳入，不需要模拟第一章的粒子历史。
export function introScene(T, s, c, drop, earth, sky, V) {
  let t = 0,
    intensity = 1,
    active = false,
    state = 357
  const random = () => (state = (state * 16807) % 2147483647) / 2147483647
  const limit = (x) => Math.min(1, Math.max(0, x))
  function ease(a, b, n = t) {
    const x = limit((n - a) / (b - a))
    return x * x * (3 - 2 * x)
  }
  const fx = new T.Group(),
    tau = Math.PI * 2
  const add = { transparent: true, depthWrite: false, blending: T.AdditiveBlending }
  // 雾纹在加载时合成一次，后续只改变各层的角度与尺度。
  function texture(cloud = false) {
    const cv = document.createElement('canvas'),
      N = (cv.width = cv.height = 256),
      g = cv.getContext('2d')
    const grad = g.createRadialGradient(128, 128, 0, 128, 128, 128)
    for (const [f, a] of [
      [0, 1],
      [0.05, 0.96],
      [0.18, 0.55],
      [0.45, 0.18],
      [0.75, 0.047],
      [1, 0],
    ])
      grad.addColorStop(f, 'rgba(255,255,255,' + a + ')')
    g.fillStyle = grad
    g.fillRect(0, 0, N, N)
    if (cloud) {
      const acc = new Float32Array(N * N)
      for (let grid = 5; grid < 200; grid *= 2) {
        const noise = new Float32Array((grid + 1) ** 2).map(() => random() - 0.5)
        for (let i = 0; i < acc.length; i++) {
          const x = ((i % N) * grid) / N,
            y = (Math.floor(i / N) * grid) / N,
            px = Math.floor(x),
            py = Math.floor(y)
          const k = py * (grid + 1) + px,
            u = ease(0, 1, x - px),
            v = ease(0, 1, y - py)
          acc[i] +=
            ((1 - v) * ((1 - u) * noise[k] + u * noise[k + 1]) +
              v * ((1 - u) * noise[k + grid + 1] + u * noise[k + grid + 2])) *
            (5 / grid) ** 0.53
        }
      }
      const img = g.getImageData(0, 0, N, N)
      for (let i = 0; i < acc.length; i++) {
        const d = Math.hypot((i % N) - 128, Math.floor(i / N) - 128) / 128
        img.data[i * 4 + 3] = 255 * Math.pow(limit(0.47 + acc[i]), 2) * Math.pow(limit(1 - d), 1.35)
      }
      g.putImageData(img, 0, 0)
    }
    return new T.CanvasTexture(cv)
  }
  const glow = texture(),
    fog = texture(true)
  function flare(color, map = glow) {
    const sprite = new T.Sprite(new T.SpriteMaterial({ ...add, color, map, depthTest: false }))
    fx.add(sprite)
    return sprite
  }
  const core = flare(0xfff7e7),
    halo = flare(0xff9f44),
    streak = flare(0xfff7d5),
    pin = flare(0xffffff)
  // 接近行星时，相机从伴飞改为大远景，用短暂的蓝白轨迹保持可辨识度。
  const glint = flare(0x93dfff)
  const wake = new T.Group()
  for (const [r, col, opacity] of [
    [0.11, 0xffffff, 0.9],
    [0.32, 0x68ccff, 0.52],
    [0.64, 0x338cff, 0.2],
  ]) {
    const g = new T.ConeGeometry(r, 1, 12).rotateX(Math.PI / 2).translate(0, 0, 0.5)
    wake.add(new T.Mesh(g, new T.MeshBasicMaterial({ ...add, color: col, opacity })))
  }
  fx.add(wake)
  const clouds = Array.from({ length: 34 }, (_, i) => {
    const obj = flare([0x4297ff, 0xc969e6, 0x5765ff, 0xf87a4c, 0x55ceff][i % 5], fog)
    return { obj, a: i * 2.4, r: 18 + random() * 66, z: -24 - random() * 45, w: 55 + random() * 133 }
  })
  const waves = Array.from({ length: 4 }, (_, i) => {
    const obj = new T.Mesh(
      new T.TorusGeometry(1, [0.011, 0.002, 0.005, 0.001][i], 6, 200),
      new T.MeshBasicMaterial({ ...add, color: 0xffffdc }),
    )
    fx.add(obj)
    return obj
  })
  // 共用静态实例缓冲，粒子速度编码在位置中。微粒与碎岩各一批。
  const tmp = new T.Object3D(),
    axis = V(0, 0, 1)
  function scatter(n, rocks) {
    const obj = new T.InstancedMesh(
      rocks ? new T.DodecahedronGeometry(1) : new T.OctahedronGeometry(1),
      new T.MeshBasicMaterial(rocks ? { transparent: true } : { ...add }),
      n,
    )
    for (let i = 0; i < n; i++) {
      const a = random() * tau,
        z = rocks ? random() * 0.8 : random() * 2 - 1,
        r = Math.sqrt(1 - z * z)
      const dir = V(Math.cos(a) * r, Math.sin(a) * r, z),
        d = 14 + random() ** 0.72 * 94
      tmp.position.copy(dir).multiplyScalar(d)
      const size = rocks ? 0.11 + random() ** 5 * 0.8 : 0.022 + random() ** 6 * 0.13
      tmp.scale.set(
        size,
        size * 0.7,
        rocks ? size * (0.7 + random() * 2) : i % 4 === 0 ? size * (2 + random() * 41) : size,
      )
      tmp.quaternion.setFromUnitVectors(axis, dir)
      tmp.updateMatrix()
      obj.setMatrixAt(i, tmp.matrix)
      const color = rocks
        ? [0xae4928, 0xffa144, 0x342a27, 0xffebaa]
        : [0xfff4c1, 0x96e7ff, 0xffffff, 0x7799ff]
      obj.setColorAt(i, new T.Color(color[i % 4]))
    }
    obj.frustumCulled = false
    fx.add(obj)
    return obj
  }
  // r180 超过 1000 个实例才会走顶点属性路径，避免 16 KB 的 WebGL2 uniform 上限。
  const chunks = scatter(1080, true),
    stars = scatter(4900, false)
  const endEarth = V(4000, -7600, -8900),
    endView = V(2.25, 1.42, 6.8),
    endAim = V(0, 0, -492)
  function pose() {
    drop.position.set(0, 0, 0)
    drop.rotation.set(0, 0, 0)
    drop.visible = true
    earth.position.copy(endEarth)
    earth.scale.setScalar(6900)
    earth.visible = true
    c.position.copy(endView)
    c.up.set(0, 1, 0)
    c.lookAt(endAim)
  }
  function show(o, x, y, a) {
    o.visible = a > 0.002
    if (o.visible) {
      o.scale.set(x, y, 1)
      o.material.opacity = a
    }
  }
  function tick(dt) {
    if (!active) return false
    t = Math.min(14, t + dt)
    const age = t - 4.2,
      second = t - 8.4,
      collapse = ease(5.9, 7.4),
      back = ease(11.6, 14)
    const first = age >= 0 && t < 7.4,
      bang = second >= 0
    const pulse = bang ? second : age
    const scale = bang ? 1 : 1 - collapse
    const f = ease(2.35, 4.2),
      z = 303 * (1 - limit(t / 4.2) ** 1.62) + 1.75
    const orbit = ease(4.2, 7.4)
    c.up.set(0, 1, 0)
    c.position.set(3.05, 1.08 + 0.42 * Math.sin(t), 4.95)
    c.position.lerp(V(56 * (1 - orbit), 15 * (1 - orbit), 75.25 + orbit * 20), f)
    c.position.z += z
    c.position.lerp(endView, back)
    const look = V(0, 0, Math.max(0, z - 14) * (1 - f)).lerp(endAim, back)
    c.lookAt(look)
    drop.visible = age < 0 || t >= 11.6
    drop.position.set(0, 0, age < 0 ? z : 0)
    drop.rotation.set(0, 0, 0)
    const trail = ease(2.78, 3.8) * (1 - ease(4.18, 4.3))
    glint.position.copy(drop.position)
    show(glint, 11, 11, trail)
    wake.visible = trail > 0
    wake.position.set(0, 0, z + 0.5)
    wake.scale.set(trail, trail, trail * 28)
    earth.visible = t < 7.39 || t > 10.9
    if (t < 7.4) {
      earth.position.set(0, 0, -71 * scale)
      earth.scale.setScalar(Math.max(0.001, 71 * scale))
    } else {
      earth.position.copy(endEarth)
      earth.scale.setScalar(Math.max(0.001, 6900 * ease(10.9, 13.75)))
    }
    s.backgroundIntensity = intensity * (1 - ease(5.9, 7.4) + ease(8.65, 11.8))
    const phase = first || bang
    const dim = 1 - ease(10, 12.4)
    const spread = Math.max(0.0001, scale * Math.sqrt(Math.max(0, pulse)) * (bang ? 1.25 : 0.64))
    chunks.visible = first
    chunks.scale.setScalar(spread)
    chunks.rotation.z = age * 0.06
    chunks.material.opacity = 1 - collapse
    stars.visible = phase && dim > 0
    stars.scale.setScalar(spread)
    stars.rotation.z = pulse * 0.036
    stars.material.opacity = dim
    stars.material.color.set(bang ? 0xffffff : 0xffaa56)
    for (let i = 0; i < waves.length; i++) {
      const w = waves[i],
        life = pulse - i * 0.107
      w.visible = phase && life > 0 && life < 2.9
      if (w.visible) {
        w.rotation.set(bang ? -0.14 : 0, bang ? 0.12 : 0, 0.1)
        w.position.z = 1.7 * scale
        w.scale.setScalar(Math.sqrt(life) * scale * (bang ? 90 : 51))
        w.material.color.set(bang ? (i % 2 ? 0x9ddaff : 0xecdaff) : i % 2 ? 0xff9b34 : 0xffe4bc)
        w.material.opacity = (1 - ease(0.38, 2.9, life)) * (i % 2 ? 0.65 : 1)
      }
    }
    for (const { obj, a, r, z: dz, w } of clouds) {
      obj.visible = bang && second < 4.8
      if (!obj.visible) continue
      const rad = r * spread,
        angle = a + 0.09 * second
      obj.position.set(
        rad * Math.cos(angle),
        rad * Math.sin(angle) * 0.61 + rad * Math.cos(angle) * 0.18,
        dz,
      )
      obj.material.rotation = angle + second * 0.05
      show(obj, w * spread, w * spread * 0.57, (1 - ease(10.55, 13.2)) * ease(8.4, 8.84) * 0.87)
    }
    const flash = phase ? Math.exp(-pulse * 5) : 0
    const spark = ease(5.9, 7.4) * (1 - ease(8.4, 8.7))
    const flareSize = scale * (bang ? 110 : 76)
    halo.material.color.set(bang ? 0x77bcff : 0xff7925)
    show(halo, flareSize * 3, flareSize * 3, phase ? dim * 0.9 : 0)
    show(core, 660 * flash + flareSize, 660 * flash + flareSize, phase ? dim : 0)
    show(streak, scale * 357 + spark * 45, scale * 4.5 + spark * 0.46, phase ? dim : spark * 0.78)
    show(pin, 8 + spark * 2, 8 + spark * 2, spark)
    if (t >= 14) {
      pose()
      return true
    }
    return false
  }
  function stop() {
    if (!active) return
    active = false
    s.remove(fx)
    s.backgroundIntensity = intensity
    pose()
  }
  function start(chapter) {
    stop()
    intensity = s.backgroundIntensity
    active = true
    t = chapter === 2 ? 7.4 : 0
    s.add(fx)
    tick(0)
  }
  return { start, tick, stop }
}
