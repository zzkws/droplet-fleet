import * as T from 'three/webgpu'
import {
  cameraPosition,
  modelWorldMatrix,
  normalWorld,
  positionWorld,
  texture,
  uniform,
  uv,
  vec2,
  vec3,
} from 'three/tsl'
import colorURL from '../assets/moon2k.jpg'
import heightURL from '../assets/moon-height2k.jpg'

export async function makeMoon() {
  const loader = new T.TextureLoader()
  const [color, relief] = await Promise.all(
    [colorURL, heightURL].map((url) => loader.loadAsync(url)),
  )
  color.colorSpace = T.SRGBColorSpace
  color.wrapS = relief.wrapS = T.RepeatWrapping

  const sun = uniform(new T.Vector3(0, 0, 1))
  const light = sun.normalize()
  const eye = cameraPosition.sub(positionWorld).normalize()
  // 经向与纬向基底跟随月球朝向。极区限幅，避免经线收束时放大噪声。
  const n = normalWorld
  const east = modelWorldMatrix[1].xyz.normalize().cross(n)
  const cosLat = east.length().max(0.23)
  const right = east.div(cosLat)
  const up = n.cross(right)
  const h = (x, y) =>
    texture(relief, uv().add(vec2(x / relief.image.width, y / relief.image.height))).r
  const dx = h(1, 0).sub(h(-1, 0)).div(cosLat)
  const dy = h(0, 1).sub(h(0, -1))
  const normal = n.sub(right.mul(dx).add(up.mul(dy)).mul(1.95)).normalize()

  // 月壤近似 Lommel–Seeliger 散射，叠加少量漫反射。避免明暗线之外的孤立亮点。
  const mu0 = normal.dot(light).max(0)
  const mu = normal.dot(eye).max(0)
  const direct = mu0
    .mul(1.45)
    .div(mu0.add(mu).add(0.065))
    .add(mu0.mul(0.28))
    .mul(n.dot(light).smoothstep(-0.042, 0.015))
  // 从近地空间观看，新月时地照最明显，满月时最弱。
  const earthshine = light.dot(eye).oneMinus().mul(0.5).mul(n.dot(eye).max(0).mul(0.5).add(0.5))
  const material = new T.MeshBasicNodeMaterial()
  material.colorNode = texture(color).rgb.mul(
    vec3(1.35, 1.4, 1.44)
      .mul(direct)
      .add(vec3(0.018, 0.033, 0.062).mul(earthshine)),
  )
  // 0° 经度对准局部 +Z，使近月面朝向地球时可直接用 lookAt。
  const mesh = new T.Mesh(new T.SphereGeometry(1, 144, 96, -Math.PI / 2), material)
  mesh.userData.sun = sun.value
  mesh.name = '月球'
  return mesh
}
