import {createReflections} from './reflections.js'
import * as T from 'three/webgpu'
import {
  texture,
  equirectUV,
  reflectVector,
  uniform,
  vec3,
  normalView,
  positionViewDirection,
} from 'three/tsl'
import model from '../assets/drop.json'
import skySrc from '../assets/starmap.jpg'
import earthSrc from '../assets/nasa.jpg'
import cloudsSrc from '../assets/clouds.jpg'
import nightSrc from '../assets/night.jpg'
import silverSrc from '../assets/silver.jpg'
import { makePlanet } from './planet.js'
import { makeMoon } from './moon.js'
import { makeHeavens } from './heavens.js'

// 两幅数据图只使用一个通道。分条读入 R8，避免常驻整张 RGBA 的副本。
async function scalarMap(url) {
  const image = new Image()
  image.src = url
  await image.decode()
  const w = image.naturalWidth,
    h = image.naturalHeight
  const buf = new Uint8Array(w * h)
  const tmp = document.createElement('canvas')
  tmp.width = w
  tmp.height = 128
  const ctx = tmp.getContext('2d', { willReadFrequently: true })
  for (let row = 0; row < h; row += tmp.height) {
    const rows = Math.min(h - row, tmp.height)
    ctx.drawImage(image, 0, row, w, rows, 0, 0, w, rows)
    const rgba = ctx.getImageData(0, 0, w, rows).data
    for (let y = 0; y < rows; y++) {
      const offset = (h - 1 - row - y) * w
      for (let x = 0; x < w; x++) buf[offset + x] = rgba[(y * w + x) * 4]
    }
  }
  const tex = new T.DataTexture(buf, w, h, T.RedFormat)
  tex.generateMipmaps = true
  tex.minFilter = T.LinearMipmapLinearFilter
  tex.magFilter = T.LinearFilter
  tex.needsUpdate = true
  return tex
}
export async function world(scene) {
  const loader = new T.TextureLoader()
  const [sky, map, clouds, night, silver, moon] = await Promise.all([
    loader.loadAsync(skySrc),
    loader.loadAsync(earthSrc),
    scalarMap(cloudsSrc),
    scalarMap(nightSrc),
    loader.loadAsync(silverSrc),
    makeMoon(),
  ])
  for (let t of [sky, map, clouds, night, silver]) t.wrapS = T.RepeatWrapping
  for (let t of [sky, map, silver]) t.colorSpace = T.SRGBColorSpace
  const sun = uniform(new T.Vector3())
  const inverse = uniform(new T.Matrix3())
  const { earth, drift, surface } = makePlanet({ map, clouds, night }, sun, inverse)
  scene.add(earth)
  const { orient, light, stars, sunVisibility, skyward } = makeHeavens(scene, sky, moon, sun, earth)
  const m = new T.Matrix4()
  const initial = new T.Quaternion().setFromEuler(new T.Euler(-0.57, 2.62, 0.038))
  const axisY = new T.Vector3(0, 1, 0)
  function spin(seconds, rot) {
    earth.quaternion.copy(initial)
    earth.rotateOnAxis(axisY, seconds * 0.00131)
    if (rot) earth.quaternion.premultiply(rot)
    inverse.value.setFromMatrix4(m.makeRotationFromQuaternion(earth.quaternion)).transpose()
    drift.value = seconds * 0.000025
    orient(seconds, rot)
  }
  spin(0)
  const geo = new T.BufferGeometry()
  geo.setAttribute('position', new T.Float32BufferAttribute(model.position, 3))
  geo.setIndex(model.index)
  geo.computeVertexNormals()
  geo.rotateY(-Math.PI / 2)
  const mat = new T.MeshBasicNodeMaterial()
  const edge = normalView.dot(positionViewDirection).abs().oneMinus()
  const ray = reflectVector
  // 镜面保留造型亮带，叠加实际天球、太阳与地球夜侧。固定亮带采样层级，避免经线处跳级。
  const glint = ray.dot(sun).clamp(0, 1)
  let reflected = texture(silver, equirectUV(ray))
    .level(1.25)
    .rgb.mul(1.19)
    .add(stars(ray).mul(0.68))
    .add(vec3(0.18, 0.32, 0.54).mul(edge.pow(3)))
    .add(
      vec3(1, 0.92, 0.8)
        .mul(glint.pow(2800).mul(18).add(glint.pow(80).mul(0.84)))
        .mul(sunVisibility),
    )
  const axis = uniform(new T.Vector3(0, 0, -1)),
    limit = uniform(0.83)
  const q = ray.dot(axis)
  const normal = ray
    .mul(q.sub(q.mul(q).sub(limit.mul(limit)).max(0).sqrt()))
    .sub(axis)
    .normalize()
  const planet = surface(normal, ray.negate(), true).add(
    vec3(0.15, 0.42, 1).mul(q.sub(limit).abs().mul(-175).exp()),
  )
  reflected = q.smoothstep(limit.sub(0.004), limit.add(0.004)).mul(0.82).mix(reflected, planet)
  const reflections=createReflections()
  reflected=reflections.apply(reflected)
  const lights = []
  for (let i = 0; i < 6; i++) {
    const vector = uniform(new T.Vector3(0, 1, 0)),
      power = uniform(new T.Color(0))
    const d = ray.dot(vector).max(0)
    reflected = reflected.add(power.mul(d.pow(440).mul(2).add(d.pow(38).mul(0.19))))
    lights.push((v, col, intensity) => {
      vector.value.copy(v).normalize()
      power.value.setHex(col).multiplyScalar(intensity)
    })
  }
  mat.colorNode = reflected
  const drop = new T.Mesh(geo, mat)
  scene.add(drop)
  drop.onBeforeRender = () => {
    axis.value.copy(earth.position).sub(drop.position)
    limit.value = earth.visible
      ? Math.sqrt(Math.max(0.001, 1 - (earth.scale.x / Math.max(1, axis.value.length())) ** 2))
      : 2
    axis.value.normalize()
  }
  return { skyward, light, drop, sky, earth, lights, spin, reflections }
}
