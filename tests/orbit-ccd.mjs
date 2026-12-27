// 在工程目录运行 node tests/orbit-ccd.mjs 。离线执行游戏 ?check 的 32 组检查，
// 另用不等长动画帧和 220 ms 的卡顿帧重放直冲、急转、折返与移动交会。
import { readFileSync } from 'node:fs'
import assert from 'node:assert/strict'
import * as T from 'three/webgpu'
import { check, movingCheck } from '../src/check.js'
import { patrol } from '../src/patrol.js'
import { createTactics } from '../src/tactics.js'
const V = (...a) => new T.Vector3(...a)
const ships = [],
  s = new T.Scene()
const colors = [0xff5341, 0x40baff, 0xffaf32, 0xbd8aff, 0x4bffd6]
const doc = {
  createElement: () => ({
    getContext: () => ({ fillRect() {}, createRadialGradient: () => ({ addColorStop() {} }) }),
  }),
}
const batches = Function(
  'T',
  'V',
  's',
  'document',
  'ships',
  'colors',
  'nations',
  'types',
  readFileSync(new URL('../src/yard.txt', import.meta.url), 'utf8') + '\nreturn batches',
)(
  T,
  V,
  s,
  doc,
  ships,
  colors,
  ['中国', '美国', '俄罗斯', '英国', '法国'],
  ['旗舰', '航母', '巡洋舰', '驱逐舰', '护卫舰', '补给舰'],
)
const orbit = patrol(s, ships, batches, colors, () => {})
const fixed = check(ships, V)
const moving = movingCheck(ships, orbit, V)
assert.equal(fixed.length, 16)
assert.equal(moving.length, 16)
assert.ok([...fixed, ...moving].every((x) => x.passed))
assert.equal(
  moving.reduce((n, x) => n + x.movingHits, 0),
  80,
)
console.log('静态及动态检查共 32 组通过，五国各 16 次提前量交会全部命中。')
const task = createTactics(ships)
const p = V(),
  dir = V(),
  vel = V()
const frames = [1 / 120, 1 / 59, 1 / 144, 1 / 24, 1 / 25, 1 / 60, 0.22, 1 / 57, 1 / 30, 1 / 15]
let t, phase, hits, turn, serial
function reset(start) {
  for (const h of ships) h.alive = true
  orbit.finish()
  task.reset()
  phase = start
  orbit.update(phase, false, 0, 0, true)
  p.setScalar(0)
  dir.set(0, 0, -1)
  hits = []
  serial = turn = t = 0
}
function travel(distance, speed = 1450) {
  let left = distance / speed
  while (left > 1e-10) {
    const frame = Math.min(left, frames[serial++ % frames.length])
    left -= frame
    const sub = Math.max(1, Math.ceil(frame * 60))
    const dt = frame / sub,
      d = dt * speed
    for (let j = 0; j < sub; j++) {
      t += dt
      orbit.begin()
      task.step(dt, t, p, vel.copy(dir).multiplyScalar(speed), dir)
      orbit.update(t + phase, false, 0, dt, true)
      const entries = orbit.sweep(p, dir, d).sort((a, b) => a.entry - b.entry)
      for (const e of entries) {
        assert.ok(e.entry >= 0 && e.entry <= 1 && e.exit >= e.entry)
        const hit = t - (1 - e.entry) * dt
        assert.ok(!hits.length || hits.at(-1).time <= hit + 1e-9)
        assert.ok(!hits.some((x) => x.h === e.h), '舰艇重复计分')
        assert.ok(
          e.from.distanceTo(p.clone().addScaledVector(dir, d * e.entry)) < 0.05,
          '入射点超出运动线段容差',
        )
        e.h.alive = false
        hits.push({ time: hit, h: e.h })
      }
      p.addScaledVector(dir, d)
    }
  }
}
reset(0)
travel(2470)
assert.deepEqual(
  hits.map((e) => e.h.i),
  [0, 6, 12, 18, 24, 30, 36, 42, 48, 54],
)
dir.negate()
travel(2470)
assert.equal(hits.length, 10)
assert.ok(p.length() < 1e-6)
reset(0)
travel(625)
const axis = orbit.predict(ships[1], t, p).sub(p)
turn = (dir.angleTo(axis) * 180) / Math.PI
assert.ok(turn > 90)
dir.copy(axis).normalize()
travel(axis.length() + 10)
assert.equal(hits.length, 2)
assert.equal(hits[1].h, ships[1])
console.log('不等长帧含 220 ms 卡顿，10 舰顺序与原路防重通过，转向 ' + turn.toFixed(2) + '° 命中 102。')
let passed = 0
for (const at of [0, 60, 120, 180])
  for (let n = 0; n < 5; n++) {
    reset(at)
    const lead = ships.find((h) => h.n === n && h.i === 0)
    const aim = orbit.predict(lead, phase, p).sub(p)
    dir.copy(aim).normalize()
    travel(aim.length() + 10)
    assert.ok(!lead.alive, lead.name + ' 未交会')
    passed++
  }
console.log('启用战术规避，四种轨道相位、五国旗舰交会 ' + passed + '/20。')
