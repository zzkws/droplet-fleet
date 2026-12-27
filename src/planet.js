// 在地球单位半径下计算视线、云层和日照。直视与镜面反射共用同一套经纬方向。
import * as T from 'three/webgpu'
import {
  texture,
  equirectUV,
  uniform,
  vec2,
  vec3,
  cameraPosition,
  positionWorld,
  normalWorld,
  normalWorldGeometry,
  uv,
} from 'three/tsl'

export function makePlanet({ map, clouds, night }, sun, inverse) {
  const drift = uniform(0)
  const east = vec3(1, 1, -1)
  const coord = (n) => equirectUV(inverse.mul(n).mul(east))
  const cloudUV = (n) => coord(n).add(vec2(drift, 0))
  // 沿光线或视线投射到薄云壳，斜视时不会把阴影拉到无穷远。
  function atCloud(n, ray, mu) {
    const t = mu.mul(mu).add(0.0043).sqrt().sub(mu)
    return n.add(ray.mul(t)).normalize()
  }
  function surface(n, view, mirror = false) {
    const mu = n.dot(view).clamp(0, 1)
    const lambert = n.dot(sun)
    const lit = lambert.smoothstep(-0.065, 0.112)
    const day = lambert.max(0).mul(0.94).add(0.072).mul(lit)
    const ll = mirror ? coord(n) : uv()
    const land = texture(map, ll).rgb
    const sea = land.b.sub(land.r).smoothstep(0.022, 0.082)
    // 海底地形在轨道上不应像陆面一样清晰可见。
    const ocean = land.mul(vec3(0.12, 0.22, 0.24)).add(vec3(0.002, 0.018, 0.058))
    const soil = sea.mix(land.mul(vec3(1.44, 1.3, 1.19)), ocean)
    const cloudN = mirror ? n : atCloud(n, view, mu)
    const raw = texture(clouds, cloudUV(cloudN)).r
    const cloud = raw.pow(1.12).mul(1.17).clamp()
    const shadow = mirror ? cloud : texture(clouds, cloudUV(atCloud(n, sun, lambert.max(0)))).r
    const seaGlint = sun.add(view).normalize().dot(n).max(0)
    const glint = seaGlint
      .pow(190)
      .mul(0.74)
      .add(seaGlint.pow(32).mul(0.075))
      .mul(sea)
      .mul(lit)
      .mul(vec3(1, 0.88, 0.71))
    const direct = soil.mul(day).add(glint).mul(shadow.mul(0.68).oneMinus())
    const sunset = lambert.smoothstep(-0.035, 0.32)
    const white = sunset.mix(vec3(1, 0.46, 0.19), vec3(1, 0.983, 0.95))
    const light = day.pow(0.72).mul(white)
    const haze = lambert.smoothstep(-0.17, 0.36)
    const skylight = vec3(0.004, 0.054, 0.198).mul(haze)
    const cloudLight = light
      .mul(1.08)
      .add(skylight)
      .add(vec3(0.0014, 0.003, 0.006))
    const windows = texture(night, ll).r
    const city = windows
      .mul(windows)
      .mul(1.78)
      .add(windows.mul(0.084))
      .mul(vec3(1, 0.48, 0.135).add(vec3(0.15, 0.33, 0.62).mul(windows.pow(3))))
      .mul(lambert.smoothstep(-0.24, 0.02).oneMinus())
    const nightSide = land
      .mul(0.006)
      .add(vec3(0.00075, 0.00145, 0.0045))
      .add(city)
    const terrain = direct.add(skylight.mul(0.24)).add(nightSide)
    const surfaceColor = cloud.mix(terrain, cloudLight)
    // 斜穿大气时蓝光散射增加，压低地表和远方城市的对比度。
    const air = mu.mul(mu).add(0.012).inverseSqrt().sub(0.98)
    const extinction = air.mul(-0.17).exp()
    const skyColor = vec3(0.029, 0.232, 0.739)
      .mul(haze)
      .add(vec3(0.001, 0.005, 0.017))
      .add(vec3(0.56, 0.51, 0.34).mul(haze).mul(mu.mul(-14).exp()))
    const dusk = lambert.abs().mul(-20).exp().mul(mu.mul(-10).exp())
    return extinction.mix(skyColor, surfaceColor).add(vec3(0.41, 0.099, 0.014).mul(dusk))
  }
  const ground = new T.MeshBasicNodeMaterial()
  ground.colorNode = surface(normalWorld, cameraPosition.sub(positionWorld).normalize())
  const earth = new T.Mesh(new T.SphereGeometry(1, 224, 128), ground)
  earth.name = '地球'
  // 仅绘背面。球体深度自然挡住内侧，外缘按射线切点的高度衰减，而非套一圈等亮光环。
  const shell = new T.MeshBasicNodeMaterial({
    side: T.BackSide,
    transparent: true,
    blending: T.AdditiveBlending,
    depthWrite: false,
  })
  const radius = 1.038
  const view = cameraPosition.sub(positionWorld).normalize()
  const radial = normalWorldGeometry
  const tangent = radial.sub(view.mul(radial.dot(view)))
  const height = tangent.length().mul(radius).sub(1).max(0)
  const angle = tangent.normalize().dot(sun)
  const day = angle.smoothstep(-0.17, 0.33)
  const sunset = angle.abs().mul(-12).exp()
  const solarAngle = view.add(sun).length()
  const halo = solarAngle.mul(-12).exp()
  const blue = vec3(0.029, 0.22, 0.88)
    .mul(day.add(sunset.mul(0.38)))
    .add(vec3(0.001, 0.006, 0.019))
  const tight = vec3(0.47, 0.51, 0.48)
    .mul(day)
    .add(vec3(1.28, 0.32, 0.043).mul(sunset))
  // 薄层下方为长光程暖色光，上方保留高空蓝色，逆光时日缘散射更亮。
  const sunrise = vec3(2.9, 0.86, 0.1).mul(halo).mul(height.mul(-220).exp()).mul(sunset)
  shell.colorNode = tight
    .mul(height.mul(-615).exp())
    .add(sunrise)
    .add(blue.mul(height.mul(-155).exp()))
    .add(vec3(0.028, 0.13, 0.52).mul(day).mul(height.mul(-92).exp()))
    .mul(height.smoothstep(0.025, 0.037).oneMinus())
  const atmosphere = new T.Mesh(new T.SphereGeometry(radius, 192, 112), shell)
  atmosphere.renderOrder = -10
  earth.add(atmosphere)
  return { earth, drift, surface }
}
