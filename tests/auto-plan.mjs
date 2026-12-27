// 从工程目录执行 node tests/auto-plan.mjs。计时结果随设备负载而变化。
import { createPlanner } from '../src/auto-plan.js'
import { readFileSync } from 'node:fs'
import assert from 'node:assert/strict'
import * as T from 'three/webgpu'
import { dropPowers } from '../src/drop-powers.js'
const V = (...a) => new T.Vector3(...a),
  s = new T.Scene()
const yard = readFileSync(new URL('../src/yard.txt', import.meta.url), 'utf8')
const document = {
  createElement: () => ({
    getContext: () => ({ fillRect() {}, createRadialGradient: () => ({ addColorStop() {} }) }),
  }),
}
const ships = [],
  colors = [0xff5341, 0x40baff, 0xffaf32, 0xbd8aff, 0x4bffd6]
Function(
  'T',
  'V',
  's',
  'document',
  'ships',
  'colors',
  'nations',
  'types',
  yard,
)(
  T,
  V,
  s,
  document,
  ships,
  colors,
  ['中', '美', '俄', '英', '法'],
  ['旗舰', '航母', '巡洋舰', '驱逐舰', '护卫舰', '补给舰'],
)

// 直接使用实战舰厂验证开局决策。pick 不应改变舰位、朝向、生命状态或内部的上次发射记录。
const p = V(),
  dir = V(0, 0, -1)
const plan = createPlanner(ships, p, dir)
const start = ships.map((h) => h.pos.clone())
const id = (h) => h.n * 100 + h.i
assert.equal(ships.length, 300)
const picks = []
for (let i = 0; i < 4; i++) {
  const h = plan.pick(i, 0)
  const before = performance.now()
  for (let j = 0; j < 30; j++) assert.equal(plan.pick(i, 0), h)
  console.log(
    ['斩首', '贯阵', '蜂群', '震荡'][i],
    h.name,
    ((performance.now() - before) / 30).toFixed(3),
    'ms/次选舰',
  )
  picks.push(h)
}
assert(ships.every((h, i) => h.alive && h.pos.equals(start[i])))
assert(p.equals(V()) && dir.equals(V(0, 0, -1)))
assert.equal(picks[0].k, 0)
assert.equal(picks[1], ships[0])
assert(Math.abs(picks[2].pos.x) > 100)
const heading = picks[2].pos.clone().normalize()
const wings = dropPowers(ships, null, p, heading, null).preview(picks[2], 0)
assert(wings.every(Boolean) && wings[0] !== wings[1])
assert.notEqual(wings[0].n, wings[1].n)
assert(ships.filter((h) => h !== picks[3] && h.pos.distanceTo(picks[3].pos) < 255).length >= 4)

// 单独推进斩首的舰种队列，首轮需要依次锁定五艘旗舰，最后清理补给舰。
let rank = 0
const order = []
for (let i = 0; i < ships.length; i++) {
  const h = plan.pick(0, i)
  assert(h.alive && h.k >= rank)
  rank = h.k
  order.push(id(h))
  plan.commit(h, 0, i)
  h.alive = false
}
assert.equal(rank, 5)
assert.deepEqual(
  order.slice(0, 5).sort((a, b) => a - b),
  [0, 100, 200, 300, 400],
)
for (let i = 0; i < 4; i++) assert.equal(plan.pick(i, 301), undefined)
for (const h of ships) h.alive = true
plan.reset()
for (let i = 0; i < 4; i++) assert.equal(plan.pick(i, 0), picks[i])

// 近舰在航道旁，远舰在一条纵列上。纵列改道后重新选择近舰。
const ship = (x, y, z) => ({ pos: V(x, y, z), alive: true, L: 90, k: 3 })
const near = ship(120, 0, -225)
const row = [500, 700, 900, 1100].map((d) => ship(0, 0, -d))
const lane = createPlanner([near, ...row], p, dir)
assert.equal(lane.pick(1, 0), row[0])
for (const h of row.slice(1)) h.pos.x = 950
assert.equal(lane.pick(1, 1), near)
lane.commit(near, 1, 1)
assert.equal(lane.pick(1, 1.2), row[0])
assert.equal(lane.pick(1, 3), near)
lane.reset()
assert.equal(lane.pick(1, 1.2), near)

// 两翼位于子滴的追击范围内，超出波半径。另有四艘护卫位于波半径内。
const center = ship(0, 0, -715)
const wide = [ship(-320, 0, -715), ship(320, 0, -715)]
const escorts = [ship(-205, 0, -715), ship(205, 0, -715), ship(0, -205, -715), ship(0, 205, -715)]
const fork = createPlanner([near, center, ...wide], p, dir)
const dense = createPlanner([near, center, ...escorts], p, dir)
assert.equal(fork.pick(2, 0, true), center)
assert.equal(fork.pick(2, 0, false), near)
assert.equal(dense.pick(3, 0, true), center)
assert.equal(dense.pick(3, 0, false), near)
assert.equal(fork.pick(3, 0, true), near)
console.log('通过开局、重复选舰、优先级、改道、充能、清场与重置检查。')
