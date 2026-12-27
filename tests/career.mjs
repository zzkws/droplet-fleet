// 可在发布工程中放入 tests/career.mjs，直接执行 node tests/career.mjs。
import { existsSync, readFileSync } from 'node:fs'
import assert from 'node:assert/strict'
const target = existsSync(new URL('../src/career.js', import.meta.url)) ? '../' : '../../outputs/Waterdrop/'
const { createCareer } = await import(target === '../' ? '../src/career.js' : './career.js')
const { decode } = await import(target + 'src/archive.js')
const key = 'waterdrop.career.v1'
const contents = new Map([['volume', '100']])
const storage = {
  setItem: (k, v) => contents.set(k, v),
  getItem: k => contents.get(k) ?? null,
  removeItem: k => contents.delete(k),
}
Object.defineProperty(globalThis, 'localStorage', { value: storage, configurable: true })
const ships = Array.from({ length: 300 }, (_, i) => ({ n: Math.floor(i / 60), k: i % 60 ? 2 : 0 }))
const recorder = {}
const player = createCareer(ships, recorder)
function book(step = .132197, first = false) {
  const ids = ships.map((_, i) => i)
  if (first) ids.sort((a, b) => ships[a].k - ships[b].k)
  const hits = ids.map((id, i) => [(i + 1) * step, id, [0, 1, 2, 4][i % 4]])
  return { hits, done: true, best: 300, duration: step * 300 + 1.15 }
}
function enter(b, tutorial, pilot) {
  player.reset(tutorial)
  if (pilot) player.engage()
  recorder.current = b
}
const data = () => JSON.parse(contents.get(key))
recorder.current = book()
assert.equal(player.finish(), undefined)
enter(book(), true)
assert.equal(player.finish().status, 'tutorial')
enter(book(), false, true)
assert.equal(player.finish().status, 'pilot')
enter(book())
player.engage()
player.engage()
assert.equal(player.finish().status, 'pilot')
assert.equal(player.finish(), undefined)
enter({ ...book(), done: false })
assert.equal(player.finish(), undefined)
for (const broken of [b => b.hits.pop(), b => { b.hits[0][1] = 1 }, b => { b.hits[0][0] = NaN },
  b => { b.best = 301 }, b => { b.hits[0][2] = 3 }]) {
  const b = book()
  broken(b)
  enter(b)
  assert.equal(player.finish().status, 'incomplete')
}
assert.equal(contents.size, 1)
console.log('无开局、教学、托管、重新接管、未完成和不完整的记录均不计入')
const perfect = book(.132197, true)
perfect.hits.splice(1, 0, [.15, 301, 3])
perfect.hits.push([perfect.duration - .1, 303, 3])
enter(perfect)
const result = player.finish()
assert.equal(result.earned, 5)
assert.equal(result.improved, true)
assert.deepEqual(data(), { clears: 1, ms: 39659, combo: 300, jets: 2, ten: 10, flags: 5, kinds: 3 })
assert.equal(player.finish(), undefined)
player.reset()
assert.equal(player.finish(), undefined)
assert.equal(data().clears, 1)
enter({ ...book(2), best: 20 })
assert.equal(player.finish().improved, false)
assert.equal(data().clears, 2)
assert.equal(data().ms, 39659)
assert.equal(data().jets, 2)
enter(book(.12))
assert.equal(player.finish().earned, 0)
assert.equal(data().ms, 36000)
assert.equal(data().clears, 3)
console.log('末舰时间四舍五入到毫秒，截击机另计，五项里程碑、重复结算防护与个人最佳通过')
for (const f of ['星矛托管.wdr', '人机/01-斩首.wdr', '首战.wdr']) {
  const b = await decode(new Blob([readFileSync(new URL(target + 'assets/' + f, import.meta.url))]))
  // 实际回放只传给播放器，无开局令牌。此处重复结算测试不得修改数据。
  const previous = data()
  recorder.current = b
  assert.equal(player.finish(), undefined)
  assert.deepEqual(data(), previous)
  // 独立模拟记录器复用已有数据做数值回归，绝不写玩家的真实浏览器。
  const stub = {}
  const run = createCareer(ships, stub)
  run.reset()
  stub.current = b
  const projection = run.finish().run
  assert.equal(projection.ms, Math.round(b.hits.filter(h => h[1] < 300).at(-1)[0] * 1000))
  assert.equal(projection.jets, b.hits.filter(h => h[2] === 3).length)
  assert.equal(projection.combo, b.best)
  if (f.includes('斩首')) assert.equal(projection.flags, 5)
  console.log('离线数值核对', f, projection.ms, 'ms，最高连击', projection.combo, '，击落', projection.jets, '架')
}
contents.set(key, '{}')
enter(book())
assert.equal(player.finish().memory, false)
assert.equal(data().clears, 1)
contents.set(key, 'bad')
enter(book())
assert.equal(player.finish().memory, false)
assert.equal(data().clears, 1)
storage.setItem = () => { throw new Error('quota') }
enter(book(.1))
assert.equal(player.finish().memory, true)
enter(book(.11))
assert.equal(player.finish().improved, false)
Object.defineProperty(globalThis, 'localStorage', { get() { throw new Error('blocked') } })
const isolated = {}
const blocked = createCareer(ships, isolated)
blocked.reset()
isolated.current = book(.1)
assert.equal(blocked.finish().memory, true)
blocked.reset()
isolated.current = book(.11)
assert.equal(blocked.finish().improved, false)
assert.equal(contents.get('volume'), '100')
console.log('损坏的数据、写满、禁用存储均可恢复，未改其他设置')
