// 从工程目录执行 node tests/guidance.mjs，使用游戏舰厂、巡逻、规避、截击机与碰撞。
import { readFileSync } from 'node:fs'
import assert from 'node:assert/strict'
import * as T from 'three/webgpu'
import { patrol } from '../src/patrol.js'
import { createTactics } from '../src/tactics.js'
import { createSorties } from '../src/sorties.js'
import { autoPilot } from '../src/auto-pilot.js'
import { capacity } from '../src/prism.js'
import { guidance } from '../src/guidance.js'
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
const batches = Function(
  'T',
  'V',
  's',
  'document',
  'ships',
  'colors',
  'nations',
  'types',
  yard + '\nreturn batches',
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
const orbit = patrol(s, ships, batches, colors, () => {}),
  task = createTactics(ships),
  air = createSorties(ships)
for (const j of air.jets) Object.assign(j, { fighter: true, n: 1, L: j.length, name: 'VX' + j.id })
const p = V(),
  dir = V(),
  vel = V(),
  start = V(),
  u = V()
const drive = guidance(ships, p, dir),
  powers = dropPowers(ships, orbit, p, dir, { play() {} })
const pilot = autoPilot(ships, p, dir, drive, powers)
let t, epoch, hits, stepLength, target, peak, airOn
function reset(hz = 60, form = 0, phase = 0) {
  drive.reset()
  if (!drive.enabled) drive.toggle(0)
  drive.select(form)
  for (const h of ships) h.alive = true
  orbit.finish()
  task.reset()
  epoch = phase
  orbit.update(phase, false, 0, 0, true)
  powers.reset()
  t = peak = 0
  hits = []
  airOn = false
  target = ships[0]
  p.setScalar(0)
  dir.set(0, 0, -1)
  stepLength = 1 / hz / Math.ceil(60 / hz)
}
function aim(h) {
  target = h
  dir.subVectors(h.pos, p).normalize()
  drive.assign(h, t)
}
function fire() {
  const r = drive.launch(target, t)
  powers.launch(r, t)
  return r.focus
}
function step(held = false, cruise = 0, sprint = false) {
  const dt = stepLength
  t += dt
  u.copy(dir)
  if (pilot.active) target = pilot.step(dt, t, (run) => powers.launch(run, t))
  const { v, d, fresh } = drive.step(dt, t, cruise, sprint, held, target, powers.prism.level)
  assert.ok(v >= 0 && v <= 3850 && Number.isFinite(d))
  assert.ok(powers.prism.charge >= 0 && powers.prism.charge <= capacity)
  if (fresh) powers.launch(fresh, t)
  peak = Math.max(peak, u.angleTo(dir) / dt)
  assert.ok(Math.abs(dir.length() - 1) < 1e-6)
  vel.copy(dir).multiplyScalar(d / dt)
  orbit.begin()
  task.step(dt, t, p, vel, dir)
  orbit.update(t + epoch, false, 0, dt, true)
  const events = d ? orbit.sweep(p, dir, d) : []
  powers.step(dt, events)
  for (const ev of events.sort((a, b) => a.entry - b.entry)) {
    const h = ev.h
    if (!h.alive || !powers.accept(ev)) continue
    assert.ok(!hits.includes(h))
    assert.ok(ev.entry >= 0 && ev.entry <= 1)
    h.alive = false
    hits.push(h)
    if (!ev.source) {
      powers.contact(ev, drive.run, t - (1 - ev.entry) * dt)
      drive.hit(h, t, d)
    }
  }
  start.copy(p)
  p.addScaledVector(dir, d)
  if (airOn) {
    air.step(dt, {
      prev: start,
      p,
      velocity: vel,
      dir,
      time: t,
      alert: true,
      notify(k, j) {
        if (k === 'jetHit') {
          hits.push(j)
          if (j === drive.tracking) drive.hit(j, t)
        }
      },
    })
  }
  assert.ok(Number.isFinite(p.length()))
}
function until(dt, held = false, cruise = 0, sprint = false) {
  const end = t + dt
  while (t < end - 1e-7) step(held, cruise, sprint)
}
for (const hz of [15, 30, 60, 90, 120, 144]) {
  const result = []
  for (let form = 0; form < 4; form++) {
    reset(hz, form)
    until(0.58)
    assert.equal(fire(), ships[0])
    until(1.5)
    result.push(hits.length)
    assert.equal(drive.run, null)
    if (form === 2) assert.ok(powers.wings.every((w) => !w.active))
  }
  console.log(hz + ' Hz', result)
  assert.deepEqual(result, [1, 4, 3, 5])
  reset(hz)
  drive.toggle(0)
  fire()
  until(0.85)
  assert.ok(p.distanceTo(V(0, 0, -960)) < 1e-6)
  assert.equal(drive.stats.turns, 0)
  reset(hz)
  until(1.79, false, 0, true)
  assert.equal(hits.length, 10)
  console.log('Shift', hits.length)
  reset(hz)
  fire()
  until(1.7, true)
  console.log('Hold', hits.length)
  assert.ok(hits.length >= 7)
  until(1)
  const stopped = p.clone()
  until(1)
  assert.ok(stopped.equals(p))
  reset(hz)
  dir.set(0.19, 0.07, -1).normalize()
  fire()
  until(0.11, true)
  const pos = p.clone(),
    facing = dir.clone()
  drive.cancel(t)
  until(0.7, true)
  assert.ok(p.equals(pos) && dir.equals(facing))
  reset(hz)
  dir.set(0, 1, 0)
  assert.equal(fire(), undefined)
  until(1)
  assert.equal(hits.length, 0)
  assert.ok(dir.equals(V(0, 1, 0)))
}
let shipHits = 0,
  shipTrials = 0
for (const delay of [0.7, 0.9, 1.1, 1.15, 1.2, 1.25, 1.3, 1.6, 2.5]) {
  reset(60, 1)
  until(delay)
  fire()
  until(1.4)
  // 进出同一纵列时实际穿过的其他舰也计分，自动选定的目标最多四个。
  assert.equal(drive.stats.strikes, 4, '纵列追击 · ' + delay)
  assert.equal(drive.stats.links, 3)
  assert.equal(drive.stats.grazes, 0)
}
console.log('星矛 · 9 种不同出击时刻均追上四个纵列目标')
const errors = []
for (const hz of [60, 120])
  for (let n = 0; n < 5; n++)
    for (let k = 0; k < 6; k++) {
      const h = ships.find((h) => h.n === n && h.k === k)
      reset(hz, k % 4, n * 51.5 + k * 7.08)
      p.copy(h.pos).add(V(230, 138, 605))
      until(1.7)
      aim(h)
      dir.applyAxisAngle(V(0, 1, 0), 0.215)
      assert.equal(fire(), h)
      until(1.22)
      shipTrials++
      if (!h.alive) shipHits++
      else errors.push([hz, h.name, drive.stats.grazes])
    }
console.log({ shipHits, shipTrials, errors })
let jetHits = 0,
  jetTrials = 0
for (const hz of [60, 120])
  for (let k = 0; k < 24; k++) {
    reset(hz, k % 4)
    air.reset()
    airOn = true
    const base = ships.find((h) => h.n === 1 && h.i === 0)
    p.copy(base.pos).add(V(104, 92, 288))
    aim(base)
    until(0.08 + k * 0.139)
    let j = air.jets
      .filter((j) => j.alive && j.phase !== 'standby' && j.phase !== 'lost')
      .sort((a, b) => a.pos.distanceTo(p) - b.pos.distanceTo(p))[0]
    if (!j) continue
    aim(j)
    until(0.066)
    if (!j.alive) continue
    jetTrials++
    const q = fire()
    until(1.45)
    if (hits.includes(j)) jetHits++
    else errors.push([hz, k, j.id, j.phase, q === j, drive.stats.grazes])
  }
console.log({ jetHits, jetTrials, errors })
assert.equal(shipHits, shipTrials)
assert.equal(jetHits, jetTrials)

// 关闭辅助时的航向保持、被动贴近、主动脱离、侧向点选和技能充能。
for (const hz of [60, 120]) {
  reset(hz)
  dir.set(0.125, 0.1, -1).normalize()
  until(1.1, false, 580)
  assert.ok(hits.includes(ships[0]))
  const assisted = p.clone()
  reset(hz)
  drive.toggle(0)
  dir.set(0.125, 0.1, -1).normalize()
  until(1.1, false, 580)
  assert.ok(!hits.includes(ships[0]))
  assert.ok(p.distanceTo(assisted) > 43)
  reset(hz)
  aim(ships[0])
  dir.set(0.16, 0.04, -1).normalize()
  fire()
  until(0.089)
  drive.toggle(t)
  const tangent = dir.clone()
  until(0.54)
  assert.ok(tangent.angleTo(dir) < 1e-6)
  reset(hz)
  drive.cancel(0)
  dir.set(0.06, 0.03, -1).normalize()
  const hand = dir.clone()
  until(0.17, false, 530)
  assert.ok(dir.equals(hand))
  reset(hz)
  const side = ships.find((x) => x.n === 2 && x.i === 0)
  drive.strike(side, t)
  until(1.6)
  assert.ok(hits.includes(side))
  assert.ok(peak < 6)
  reset(hz, 2)
  fire()
  until(0.7)
  aim(ships[6])
  fire()
  until(0.6)
  assert.equal(drive.stats.locks, 2)
  assert.equal(powers.stats.splits, 1)
  assert.ok(powers.charge(2, t) < 1)
  until(0.7)
  assert.equal(powers.charge(2, t), 1)
  reset(hz, 3)
  fire()
  until(0.43)
  assert.equal(powers.stats.waves, 1)
  assert.equal(hits.length, 1)
  until(0.62)
  assert.equal(powers.stats.echoes, 4)
  assert.equal(hits.length, 5)
  reset(hz)
  assert.equal(powers.pulse.active, false)
  assert.equal(drive.stats.strikes, 0)
  // 近舰进入自动贴近范围后，不能抢走手选的远舰或截击机。
  p.set(0, 0, -225)
  const far = ships[12]
  aim(far)
  until(0.14, false, 520)
  assert.equal(drive.preview(far, t), far)
  assert.equal(fire(), far)
  reset(hz)
  p.set(0, 0, -225)
  const jet = { fighter: true, alive: true, pos: V(0, 0, -540), L: 18 }
  aim(jet)
  until(0.14, false, 520)
  assert.equal(drive.preview(jet, t), jet)
  assert.equal(fire(), jet)
  reset(hz, 1)
  dir.set(0.61, 0.12, -1).normalize()
  drive.strike(ships[0], 0)
  until(1.25)
  assert.equal(drive.stats.strikes, 4)
  console.log(hz + ' Hz · 手选优先、侧向点舰后沿纵列连穿通过')
  console.log(hz + ' Hz · 巡航修正、脱离、点选、充能和重开通过')
}

// 额外长局用 node tests/guidance.mjs --rush 执行。含背向出击、改道、
// 接管再托管与多种帧率，所有命中由同一套物理、舰体和规避更新产生。
if (process.argv.includes('--rush')) {
  for (const hz of [30, 60, 90, 120, 144]) {
    for (let form = 0; form < 4; form++) {
      const report = []
      for (const automatic of [false, true]) {
        reset(hz, form)
        until(hz === 60 ? 0 : 0.47 + form * 0.23)
        if (hz === 90) dir.set(0, 0, 1)
        if (hz === 120) dir.set(0.72, 0.5, -0.09).normalize()
        if (automatic) pilot.begin(t, form)
        else fire()
        const begin = t
        let last = t, gap = 0, interrupted = false
        while (hits.length < 300 && t - begin < 165) {
          if (automatic && hz === 144 && !interrupted && hits.length >= 55) {
            pilot.stop(t)
            const before = p.clone()
            until(0.25)
            assert.ok(p.equals(before))
            pilot.begin(t, (form + 1) % 4)
            interrupted = true
          }
          if (automatic && interrupted && hits.length >= 160 && drive.form !== form) drive.select(form)
          const prior = hits.length
          step(!automatic)
          if (hits.length > prior) {
            gap = Math.max(t - last, gap)
            last = t
          }
          assert(t - last < 7, '追击停滞 ' + JSON.stringify({ hz, form, automatic, t, kills: hits.length }))
        }
        assert.equal(hits.length, 300)
        assert.ok(ships.every(h => !h.alive))
        assert.equal(new Set(hits).size, 300)
        assert.equal(powers.stats.peak, 2)
        assert.ok(powers.stats.bursts && powers.stats.refracted > 0)
        assert.ok(powers.stats.refracted <= powers.stats.bursts * 6)
        if (automatic) pilot.stop(t)
        else assert.ok(drive.stats.reversals > 0)
        report.push((automatic ? '托管' : '长按') + ' ' + (last-begin).toFixed(2) + ' 秒，最长间隔 ' +
          gap.toFixed(2) + ' 秒，折光 ' + powers.stats.bursts + ' 次')
        until(3.3)
        assert.equal(powers.prism.level + powers.prism.charge, 0)
        assert(!drive.run)
      }
      console.log(hz + ' Hz　形态 ' + (form+6) + '　均击破 300 艘　' + report.join('　/　'))
    }
  }
}
