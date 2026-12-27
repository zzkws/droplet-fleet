// Node 20+，工程根目录运行 node tests/long-take.mjs [采样频率]。只读本地 .wdr。
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import * as T from 'three/webgpu'
import { decode } from '../src/archive.js'
import { patrol } from '../src/patrol.js'
import { createSorties } from '../src/sorties.js'
import { poseReader, nextOf } from '../src/pose.js'
import { longTake, trackingRate } from '../src/long-take.js'

const hz = Number(process.argv[2] || 60), dt = 1 / hz
assert.ok(hz >= 15 && hz <= 480)
const V = (...a) => new T.Vector3(...a), scene = new T.Scene(), ships = [], colors = [1, 2, 3, 4, 5]
const doc = { createElement: () => ({ getContext: () => ({ fillRect(){}, createRadialGradient: () => ({addColorStop(){}}) }) }) }
const yard = readFileSync(new URL('../src/yard.txt', import.meta.url), 'utf8')
Function('T','V','s','document','ships','colors','nations','types',yard)(T,V,scene,doc,ships,colors,'中美俄英法','舰航巡驱护补')
for (const h of ships) h.parts = [] // 保留实际舰位、巡逻和规避，省去逐帧 GPU 上传。
const orbit = patrol(scene, ships, [], colors, () => {})
const air = createSorties(ships)
air.reset()
const reader = poseReader(ships, air.jets, orbit)
const assets = new URL('../assets/', import.meta.url)
const files = readdirSync(assets, {recursive:true}).filter(x => x.endsWith('.wdr')).sort()
assert.ok(files.length >= 5)

function camera(zoom, tilt) {
  const rig = longTake(), c = new T.PerspectiveCamera(42, 16/9, .08, 62000)
  const ndc = V(), last = V(), rot = new T.Quaternion(), speed = V(), prior = V()
  rig.wheel(zoom)
  rig.turn(0, tilt)
  for (let i = 0; i < 150; i++) rig.advance(1 / 30)
  assert.equal(rig.advance(dt), false)
  let gap = Infinity, jet = Infinity, angle = 0, fov = 0, offset = 0, maxV = 0, maxA = 0, lastRate, lastFov
  return {
    sample(s, roof) {
      const { book: {path}, player, time: t } = s
      const rate = trackingRate(path, t, nextOf(path, t), rig)
      const shot = rig.view(c, player, t, s)
      assert.ok(shot.steady && rate > 0 && rate <= 1 && shot.radius < c.far)
      gap = Math.min(gap, c.position.y - roof)
      for (const j of s.jets) if (j.alive) jet = Math.min(jet, c.position.distanceTo(j.pos) - j.length)
      ndc.copy(player).project(c)
      offset = Math.max(offset, Math.hypot(ndc.x * c.aspect, ndc.y))
      // 水滴平面的可见高度，防止单纯拉远镜头缩小舰船。
      const height = 2 * shot.radius / c.projectionMatrix.elements[5]
      assert.ok(zoom ? height > 330 && height < 550 : height > 500 && height < 800)
      if (t) {
        const inv = 2 * hz / (1 / lastRate + 1 / rate)
        angle = Math.max(angle, c.quaternion.angleTo(rot) * inv * 180 / Math.PI)
        fov = Math.max(fov, Math.abs(c.fov - lastFov) * inv)
        speed.subVectors(c.position, last).multiplyScalar(inv)
        maxV = Math.max(maxV, speed.length())
        if (t > dt) maxA = Math.max(maxA, speed.distanceTo(prior) * inv)
        prior.copy(speed)
      }
      last.copy(c.position); rot.copy(c.quaternion); lastFov = c.fov; lastRate = rate
    },
    report() {
      assert.ok(gap > 50 && jet > 35 && angle < 4 && fov < 5 && offset < .17)
      assert.ok(maxV < 460 && maxA < 1600)
      return [gap, jet, angle, fov, offset*50, maxV, maxA].map(x => x.toFixed(2)).join(' / ')
    },
  }
}
function paused(t) {
  const rig = longTake(), c = new T.PerspectiveCamera(42, 16/9, .08, 62000)
  const view = time => {
    const s = reader.sample(time, 0, true)
    rig.view(c, s.player, time, s)
    return [...c.position.toArray(),...c.quaternion.toArray(),c.fov]
  }
  const initial = view(t)
  rig.turn(-200, -120); rig.wheel(-1000)
  assert.deepEqual(view(t), initial)
  for (let j = 0; j < 300; j++) {
    const prev = c.quaternion.clone()
    rig.advance(1 / 60); view(t)
    assert.ok(c.quaternion.angleTo(prev) < .012)
  }
  const adjusted = view(t)
  assert.ok(c.fov < initial.at(-1))
  view(0); assert.deepEqual(view(t), adjusted)
  rig.reset(); assert.deepEqual(view(t), initial)
}

console.log(hz+' Hz，默认、放大、放大并压低俯角。每行依次为舰体高度余量 m、战机净距 m、最高角速 °/s、视场变化 °/s、水滴偏心占屏高 %、相机速度 m/s、加速度 m/s²。')
for (const name of files) {
  const book = await decode(new Blob([readFileSync(new URL(name, assets))]))
  const state = reader.load(book)
  paused(book.duration * .55)
  const views = [camera(0,0), camera(-1000,0), camera(-1000,-120)]
  // 按舰长 0.75 倍作保守半径，检查活舰、入射中心与两半残骸终姿的上沿。不含独立小碎片。
  let wreck = -Infinity
  for (const {rest,h} of state.hits)
    if (rest.length === 18) wreck = Math.max(wreck, Math.max(rest[5], rest[12]) + h.L * .75)
  const count = Math.ceil((book.duration + 4.5) * hz)
  for (let i = 0; i <= count; i++) {
    const s = reader.sample(i / hz, dt, false)
    let roof = wreck
    for (const h of ships) roof = Math.max(roof, h.pos.y + h.L * .75)
    for (const v of views) v.sample(s, roof)
  }
  assert.equal(state.next, 300)
  console.log(name, (count+1)+' 帧 × 3', ...views.map(v => '\n  '+v.report()))
  reader.free()
}
