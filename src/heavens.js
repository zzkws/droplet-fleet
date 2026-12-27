import * as T from 'three/webgpu'
import {
  cameraWorldMatrix,
  positionWorldDirection,
  vec3,
  uniform,
  texture,
  equirectUV,
} from 'three/tsl'
const V = (...a) => new T.Vector3(...a)
const solar = V(-0.81, 0.092, -0.568).normalize()
const lunar = V(0.391, 0.269, -1).normalize()
const core = V(0.114, 0.229, -1).normalize()
const across = core
  .clone()
  .cross(V(-0.48, 1, 0))
  .normalize()
const skyRotation = new T.Matrix4().makeBasis(core, across.clone().cross(core), across).transpose()
const north = V(-0.19, 1, -0.07).normalize()
const fullSun = new T.Color(0xfff2dc)
const lowSun = new T.Color(0xff9864)

// 日、月和星图锁在惯性参考系里。相机平移不产生星空视差，公转才会改变天球朝向。
export function makeHeavens(scene, sky, moon, sun, earth) {
  const skyBasis = uniform(new T.Matrix3())
  const sunVisibility = uniform(1)
  const exposure = uniform(1)
  const skyUV = (dir) => equirectUV(skyBasis.mul(dir))
  const stars = (dir) => texture(sky, skyUV(dir)).rgb.mul(vec3(1.38, 1.65, 2.04))
  function solarDisk(dir) {
    const r = dir.sub(sun).length()
    const disc = r.smoothstep(0.0041, 0.0054).oneMinus()
    // 模拟镜头光圈的细小星芒。地球掩日时按照太阳圆盘的可见比例收光。
    const delta = dir.sub(sun)
    const x = delta.dot(cameraWorldMatrix[0].xyz)
    const y = delta.dot(cameraWorldMatrix[1].xyz)
    const spike = (offset) => offset.abs().mul(-800).exp()
    const rays = spike(y)
      .add(spike(y.mul(0.5).add(x.mul(0.866))))
      .add(spike(y.mul(0.5).sub(x.mul(0.866))))
    const glare = r
      .mul(103)
      .add(1)
      .pow(-2.45)
      .mul(4.7)
      .add(rays.mul(r.mul(-27).exp()).mul(0.27))
    const veil = r.mul(-9).exp().mul(0.06)
    return vec3(1, 0.978, 0.9)
      .mul(disc.mul(1.75))
      .add(vec3(1, 0.687, 0.33).mul(glare.add(veil)).mul(sunVisibility))
  }
  const skyNode = stars(positionWorldDirection)
    .mul(exposure)
    .add(vec3(0.00045, 0.00093, 0.0025))
    .add(solarDisk(positionWorldDirection))
  scene.add(moon)
  scene.background = sky
  scene.backgroundNode = skyNode
  const m = new T.Matrix4(),
    frame = new T.Quaternion()
  const look = V(),
    axis = V(),
    moonDir = V(),
    up = V()
  const fill = new T.HemisphereLight(0xb3d1ff, 0xc2d5ea, 0.8)
  scene.add(fill)
  function orient(seconds, rot) {
    if (rot) frame.copy(rot)
    else frame.identity()
    m.makeRotationFromQuaternion(frame).transpose().premultiply(skyRotation)
    skyBasis.value.setFromMatrix4(m)
    sun.value.copy(solar).applyQuaternion(frame)
    moonDir
      .copy(lunar)
      .applyAxisAngle(north, seconds * 0.000054)
      .applyQuaternion(frame)
    up.copy(north).applyQuaternion(frame)
  }
  function light(camera, key, mode) {
    const visible = scene.background === sky
    scene.backgroundNode = visible ? skyNode : null
    moon.visible = visible && scene.backgroundIntensity > 0.98
    const eye = camera.position
    if (moon.visible) {
      moon.position.copy(eye).addScaledVector(moonDir, 53500)
      moon.scale.setScalar(mode === 'lookout' ? 243 : 1240)
      moon.up.copy(up)
      moon.lookAt(eye)
      moon.userData.sun.copy(sun.value)
    }
    axis.subVectors(earth.position, eye)
    const sinR = Math.min(1, earth.scale.x / Math.max(1, axis.length()))
    axis.normalize()
    const gap = Math.acos(T.MathUtils.clamp(sun.value.dot(axis), -1, 1)) - Math.asin(sinR)
    const eclipse = earth.visible ? T.MathUtils.smoothstep(gap, -0.00465, 0.00465) : 1
    sunVisibility.value = eclipse
    const dusk = T.MathUtils.smoothstep(gap, 0.002, 0.039)
    key.position.copy(sun.value).multiplyScalar(510)
    key.intensity = 3.85 * eclipse
    key.color.copy(lowSun).lerp(fullSun, dusk)
    fill.position.copy(axis)
    fill.intensity = mode === 'yard' ? 1.34 : 1.04 + 0.28 * eclipse
    const zoom = T.MathUtils.smoothstep(camera.fov, 2, 39)
    const intoSun = Math.max(0, camera.getWorldDirection(look).dot(sun.value))
    exposure.value = (1.85 + (1 - eclipse) * 1.12) * zoom * (1 - 0.9 * eclipse * intoSun ** 14)
  }
  return { orient, light, stars, sunVisibility, skyward: { solar, moonDir } }
}
