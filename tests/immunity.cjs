// 在工程根目录运行 node tests/immunity.cjs。只在内存里装配本地源文件。
// 使用真实的战斗、制导、碰撞和通讯模块。画布、声音和撞机特效仅记录必要事件。
// 此处不启动浏览器，不测渲染、音质、键鼠事件或画面帧率。
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const { buildSync } = require('esbuild')
const project = process.argv.find((a) => a.startsWith('--project='))?.slice(10) || path.join(__dirname, '..')
const src = path.resolve(project, 'src')
const code = buildSync({
  stdin: {
    resolveDir: src,
    contents: `
      import * as T from 'three/webgpu'
      import { patrol } from './patrol.js'
      import { createCombat } from './combat.js'
      import { guidance } from './guidance.js'
      import { dropPowers } from './drop-powers.js'
      export { T, patrol, createCombat, guidance, dropPowers }
      export function buildFleet(document) {
        const V=(...p)=>new T.Vector3(...p), s=new T.Scene(), ships=[]
        const nations=['中国','美国','俄罗斯','英国','法国']
        const types=['旗舰','航母','巡洋舰','驱逐舰','护卫舰','补给舰']
        const colors=[0xff5341,0x40baff,0xffaf32,0xbd8aff,0x4bffd6]
        ${fs.readFileSync(path.join(src, 'yard.txt'), 'utf8')}
        return {s, ships, colors, batches, nations, restore}
      }
    `,
  },
  format: 'iife',
  globalName: 'battleTest',
  platform: 'node',
  nodePaths: [path.resolve(path.dirname(require.resolve('three')), '../..')],
  bundle: true,
  write: false,
}).outputFiles[0].text
const { T, patrol, createCombat, guidance, dropPowers, buildFleet } = new Function(
  code + '\nreturn battleTest',
)()
const { s, ships, colors, batches, nations, restore } = buildFleet({
  createElement: () => ({
    getContext: () => ({ fillRect() {}, createRadialGradient: () => ({ addColorStop() {} }) }),
  }),
})
const V = (...a) => new T.Vector3(...a)
const orbit = patrol(s, ships, batches, colors, () => {})
const sounds = new Map(),
  destroyed = new Set()
const audio = {
  play(name) {
    sounds.set(name, (sounds.get(name) || 0) + 1)
  },
}
// 只接收游戏写入的通讯文本。HUD 沿用正式的消息队列和逐帧调度。
const reports = []
const panel = {
  style: { setProperty() {} },
  setAttribute() {},
  set innerHTML(text) {
    reports.push({ text, time: t })
  },
}
const camera = new T.PerspectiveCamera(60, 1, 0.08, 62000)
camera.position.set(2.25, 1.42, 6.8)
camera.lookAt(0, 0, -100)
camera.updateMatrixWorld()
function setupCombat() {
  const original = globalThis.document
  try {
    globalThis.document = {
      getElementById: (id) => (id === 'hud' ? { append() {} } : null),
      createElement: () => panel,
    }
    return createCombat(s, ships, colors, orbit, audio, {
      jet(j) {
        assert.ok(!destroyed.has(j), '同一架舰载机重复计分')
        assert.ok(!j.alive && j.phase === 'dead')
        destroyed.add(j)
      },
    })
  } finally {
    if (original) globalThis.document = original
    else delete globalThis.document
  }
}
const combat = setupCombat()
const { fleets, jets, shots, stats } = combat
const decks = ships.filter((h) => h.deckFixed)
const identity = new T.Quaternion()
assert.deepEqual(
  fleets.map((f) => f.members.length),
  [60, 60, 60, 60, 60],
)
assert.equal(decks.length, 5)
assert.equal(jets.length, 20)
assert.equal(new Set(jets.map((j) => j.id)).size, 20)
for (const h of decks) assert.equal(jets.filter((j) => j.base === h).length, 4)
const p = V(),
  dir = V(),
  prior = V(),
  facing = V(),
  expected = V(),
  pad = V()
const onPad = (j) => j.pos.distanceTo(pad.copy(j.base.pos).add(j.pad)) < 1e-6
const drive = guidance(ships, p, dir)
const powers = dropPowers(ships, orbit, p, dir, audio)
const previous = [],
  returning = [],
  landed = []
let t, dt, fps, substeps, withBase, withdrawn
function reset(assist = false) {
  t = 0
  p.setScalar(0)
  dir.set(0, 0, -1)
  orbit.finish()
  restore()
  for (const h of ships) h.alive = true
  combat.reset()
  drive.reset()
  drive.select(0)
  if (drive.enabled !== assist) drive.toggle(0)
  powers.reset()
  reports.length = returning.length = landed.length = 0
  withBase = withdrawn = 0
  for (const j of jets) previous[j.id] = j.phase
  sounds.clear()
  destroyed.clear()
  cleanStart()
}
// 按 main.js 的 simulate 顺序执行。以输入的朝向、步长为基准，检查战斗模块没有篡改航迹。
function step(speed = 0) {
  t += dt
  prior.copy(p)
  facing.copy(dir)
  // 悬停场景保留默认辅助，其他场景关闭辅助。未发出锁定、连穿或分体指令。
  const sprint = speed === 1450
  const { v, d, fresh } = drive.step(dt, t, sprint ? 0 : speed, sprint, false, ships[0])
  assert.ok(!fresh && !drive.run && !drive.tracking && dir.equals(facing), '未下令却自动攻击或转向')
  assert.ok(p.equals(prior), '制导更新自行修改位置')
  assert.equal(v, speed)
  assert.equal(d, speed * dt)
  expected.copy(p).addScaledVector(dir, d)
  const before = shots.deflected
  combat.move(dt, t, 0, p, dir, d)
  assert.ok(p.equals(prior) && dir.equals(facing), '战术更新改变了水滴')
  const events = d ? orbit.sweep(p, dir, d) : []
  powers.step(dt, events)
  for (const ev of events.sort((a, b) => a.entry - b.entry)) {
    assert.ok(!ev.source && ev.h.alive && powers.accept(ev), '非玩家撞击或舰艇重复计分')
    ev.h.alive = false
    const hitAt = t - (1 - ev.entry) * dt
    powers.contact(ev, drive.run, hitAt)
    drive.hit(ev.h, hitAt, d)
  }
  p.addScaledVector(dir, d)
  combat.advance(dt)
  assert.ok(p.equals(expected) && dir.equals(facing), '火力结算改变了水滴')
  assert.equal(shots.overflow, 0)
  assert.equal(stats.kills, destroyed.size)
  // 独立按机体状态统计。撤离、直接撞毁、随舰损失必须互斥，失去母舰本身不另计损失。
  let alive = 0
  for (const j of jets) {
    if (j.alive) alive++
    else if (previous[j.id] !== 'dead' && !destroyed.has(j)) {
      assert.ok(!j.base.alive && j.phase === 'dead')
      if (previous[j.id] === 'lost') withdrawn++
      else withBase++
    }
    if (j.phase === 'return' && previous[j.id] !== 'return') returning.push(t)
    if (j.phase === 'standby' && previous[j.id] === 'land') {
      assert.ok(onPad(j), '尚未回到原机位就结束着舰')
      landed.push(t)
    }
    previous[j.id] = j.phase
  }
  assert.equal(stats.withBase, withBase)
  assert.equal(stats.withdrawn, withdrawn)
  assert.equal(stats.kills + withBase + withdrawn + alive, 20, '截击机重复计数或凭空消失')
  assert.equal(stats.returns, returning.length, '返航计数与实际进场次数不符')
  assert.equal(stats.landed, landed.length, '着舰计数与实际机位回收次数不符')
  if (shots.deflected !== before) {
    const live = combat.telemetry()
    assert.ok(V(...live.player).equals(p) && V(...live.direction).equals(facing))
    assert.ok(Math.abs(live.v - speed) < 1e-8, '被击中后速度改变')
    assert.equal(combat.feedback.time, t)
    assert.ok(Math.abs(combat.feedback.dir.lengthSq() - 1) < 1e-6)
    assert.equal(
      shots.deflected,
      fleets.reduce((a, f) => a + f.stats.hits, stats.airHits),
    )
    assert.equal(shots.deflected, sounds.get('deflect'))
  }
}
function run(seconds, speed = 0, inspect = () => {}, draw = false) {
  for (let frame = 0; frame < Math.round(seconds * fps); frame++) {
    for (let sub = 0; sub < substeps; sub++) {
      step(speed)
      inspect()
    }
    if (draw) combat.draw(1 / fps, t, camera, 1)
  }
}

function cleanStart() {
  const live = combat.telemetry()
  assert.deepEqual(live.player, [0, 0, 0])
  assert.deepEqual(live.direction, [0, 0, -1])
  assert.equal(live.v, 0)
  assert.equal(live.time, 0)
  assert.ok(!combat.tracking && !combat.focus && panel.hidden)
  assert.ok(combat.feedback.time < 0 && combat.feedback.dir.lengthSq() === 0)
  assert.ok(Object.values(shots).every((n) => n === 0))
  assert.ok(stats.killAt < 0)
  for (const k of [
    'kills',
    'airShots',
    'airHits',
    'launches',
    'returns',
    'landed',
    'orphans',
    'withBase',
    'withdrawn',
  ])
    assert.equal(stats[k], 0, k)
  for (const f of fleets) {
    assert.ok(!f.active && !f.broken && f.count === 60 && !f.evasive && f.state === '巡逻')
    for (const k of ['alarms', 'shots', 'rounds', 'hits', 'dodges', 'maxMove']) assert.equal(f.stats[k], 0, k)
  }
  for (const h of ships) {
    assert.ok(h.alive && !h.combat && !h.evading && h.pos.equals(h.home) && h.prevPos.equals(h.home))
    assert.ok(h.quat.equals(identity) && !h.off.lengthSq() && !h.rate.lengthSq() && !h.vel.lengthSq())
    if (h.gun) assert.ok(!h.gun.active && h.gun.fireAt === Infinity && h.gun.cool === 0)
  }
  for (const j of jets) {
    assert.ok(j.alive && j.phase === 'standby' && onPad(j) && j.pos.equals(j.prev))
    assert.ok(!j.sortie && !j.shots && !j.flight && !j.vel.lengthSq() && j.hitFraction === null)
  }
}

const fixed = (a) => a.map((n) => n.toFixed(3)).join(' / ')
function hover() {
  reset(true)
  const alarm = [],
    fired = [],
    hit = [],
    weapon = ['lance', 'arc', 'plasma', 'screen', 'needle']
  const cycle = ['launch', 'climb', 'intercept', 'attack', 'break', 'return', 'land', 'standby', 'launch']
  const paths = jets.map(() => ({ next: 0 }))
  let shape,
    relaunched = 0
  run(
    36,
    0,
    () => {
      assert.ok(p.lengthSq() === 0 && dir.z === -1 && !dir.x && !dir.y)
      for (const f of fleets) {
        const { n, active, stats: a } = f
        if (active) alarm[n] ??= t
        else assert.ok(!alarm[n] && !a.shots && !a.hits && !a.maxMove, nations[n] + ' 警报前异常动作')
        if (a.rounds) fired[n] ??= t
        if (a.hits) hit[n] ??= t
      }
      if (t >= 8 && !shape) {
        // 同队内舰间距离发生变化才算变阵，排除共同公转或刚体平移。
        shape = fleets.map(({ members }) => {
          const head = members[0]
          return members.filter(
            (h) => Math.abs(h.pos.distanceTo(head.pos) - h.home.distanceTo(head.home)) > 5,
          ).length
        })
        assert.ok(shape.every((n) => n >= 20))
        assert.equal(new Set(fleets.map((f) => f.state)).size, 5)
      }
      for (const h of decks) assert.ok(h.quat.equals(identity))
      for (const j of jets) {
        const path = paths[j.id]
        assert.ok(j.alive && Number.isFinite(j.pos.lengthSq()) && Math.abs(j.quat.lengthSq() - 1) < 1e-6)
        if (j.phase === 'standby') assert.ok(onPad(j), '未落回原机位 ' + j.id)
        if (j.phase !== cycle[path.next]) continue
        if (j.phase === 'launch') {
          assert.ok(fleets[1].active && onPad(j))
          if (path.next === 0) assert.equal(j.sortie, 1)
          else {
            assert.equal(j.sortie, 2)
            assert.ok(t - path.landed >= 4.2 - 1e-7, '未完成再装填')
            relaunched++
          }
        }
        if (j.phase === 'break') assert.ok(j.shots > 0 && j.pos.distanceTo(j.base.pos) > 100)
        if (j.phase === 'standby') path.landed = t
        path.next++
      }
    },
    true,
  )
  assert.ok(drive.enabled && drive.stats.turns === 0 && drive.stats.locks === 0, '悬停时出现自动操纵')
  assert.equal(relaunched, 20, '未完成 20 架逐机回收和二次弹射')
  assert.equal(stats.launches, sounds.get('launch'))
  assert.equal(stats.launches, 40)
  assert.equal(stats.airShots, sounds.get('fighter'))
  assert.ok(stats.airHits > 0 && stats.airHits <= stats.airShots)
  assert.equal(
    shots.shots,
    fleets.reduce((sum, f) => sum + f.stats.rounds, stats.airShots),
  )
  assert.ok(shots.near > 0 && shots.deflected < shots.shots && !stats.kills && !stats.orphans)
  assert.ok(
    ships.every((h) => h.alive),
    '悬停时出现击破',
  )
  for (const { n, stats: a } of fleets) {
    assert.equal(a.alarms, 1)
    assert.ok(alarm[n] > (alarm[n - 1] ?? 0) && alarm[n] < 2, nations[n] + ' 警报顺序')
    assert.ok(alarm[n] < fired[n] && fired[n] < hit[n] && hit[n] < 8, nations[n] + ' 开火或命中顺序')
    assert.equal(a.shots, sounds.get(weapon[n]), nations[n] + ' 武器类型')
    assert.equal(a.rounds, a.shots * (n === 3 ? 5 : 1))
    assert.ok(a.hits > 0 && a.hits <= a.rounds && !a.dodges)
  }
  assert.equal(sounds.get('alarm'), 1, '开局警报未响起或重复响起')
  const radioAt = (label, station = '') => {
    const items = reports.filter((r) => r.text.includes(label) && r.text.includes(station))
    assert.equal(items.length, 1, station + ' ' + label + ' 播报缺失或重复')
    return items[0].time
  }
  const recall = radioAt('返航指令'),
    recovery = radioAt('回收确认')
  assert.ok(returning[0] <= recall && recall < landed[0] && recovery >= landed[0])
  assert.ok(recovery < landed[0] + 4, '着舰确认过期')
  const stations = ['昆仑', '远星', '极昼', '王冠', '晨曦']
  for (const [n, name] of stations.entries()) assert.ok(radioAt('命中无效', name) >= hit[n])
  console.log('  首次警报 (秒)', fixed(alarm))
  console.log('  舰炮首次开火 (秒)', fixed(fired), '| 首次命中 (秒)', fixed(hit))
  console.log('  第 8 秒相对旗舰间距变化 >5 m 的舰数', shape.join(' / '))
  console.log(
    '  悬停 36 秒，舰炮命中/弹数',
    fleets.map(({ stats: a }) => a.hits + '/' + a.rounds).join('  '),
    '| 机炮',
    stats.airHits + '/' + stats.airShots,
    '| 偏转',
    shots.deflected,
    '| 再出击',
    relaunched,
  )
  console.log(
    '  首次返航 / 播报 / 回原机位 / 回收确认 (秒)',
    fixed([returning[0], recall, landed[0], recovery]),
  )
  return { alarm, fired, hit, shape, rounds: shots.shots, deflected: shots.deflected }
}

function withdraw() {
  const cleared = [],
    departed = t
  function observe() {
    for (const f of fleets)
      if (!f.active && !cleared[f.n]) {
        assert.ok(t - f.lastSight >= 4.8 && t - f.lastSight <= 4.8 + dt + 1e-7)
        assert.equal(f.state, '巡逻')
        cleared[f.n] = t - departed
      }
  }
  drive.toggle(t)
  dir.set(0, 1, 0)
  run(4, 1450, observe)
  run(4, 0, observe)
  assert.equal(cleared.filter(Boolean).length, 5)
  const count = shots.shots
  run(20)
  assert.ok(fleets.every((f) => !f.active && f.stats.alarms === 1 && !f.evasive))
  assert.ok(ships.every((h) => h.alive && !h.combat && h.off.length() < 0.01))
  assert.ok(jets.every((j) => j.phase === 'standby' && onPad(j)))
  assert.equal(stats.returns, stats.launches)
  assert.equal(stats.landed, stats.launches)
  assert.equal(shots.shots, count)
  assert.equal(shots.active, 0)
  assert.equal(stats.launches, 40)
  console.log('  离开后解除警报 (秒)', fixed(cleared), '| 全部返舰，弹道清空')
}

function approach(f) {
  reset()
  run(4)
  const lead = f.members[0],
    dest = lead.pos.clone().add(V(0, 0, 115))
  dir.copy(dest).normalize()
  let mark,
    displacement = 0
  function inspect() {
    if (!lead.evading) return
    assert.ok(f.active && f.evasive > 0 && f.stats.dodges > 0)
    mark ??= lead.off.clone()
    const along = lead.off.clone().sub(mark).dot(lead.dodge.clone().normalize())
    displacement = Math.max(displacement, along)
  }
  run(dest.length() / 1450, 1450, inspect)
  run(2, 0, inspect)
  assert.ok(
    f.stats.closest < 180 && displacement > 5 && ships.every((h) => h.alive),
    nations[f.n] + ' 近距规避',
  )
  return displacement
}

function moving() {
  reset()
  dir.set(0.8, 0.6, 0)
  run(4, 150)
  const outbound = shots.deflected
  dir.negate()
  run(4, 150)
  assert.ok(outbound > 0 && shots.deflected > outbound && p.length() < 1e-6)
  const turns = shots.deflected
  dir.set(0, 0, -1)
  run(0.8, 1450)
  assert.ok(shots.deflected > turns && ships.some((h) => !h.alive))
  console.log('  匀速、折返、直角冲刺各阶段偏转', outbound, turns - outbound, shots.deflected - turns)
}

// 单独测试撞机。让运动线段先偏离机首，再穿过机身中心，最后原路退回。
function ram() {
  reset()
  run(3)
  const j = jets[0]
  assert.equal(j.phase, 'break')
  for (const miss of [true, false]) {
    const mid = j.pos.clone().addScaledVector(j.vel, dt * 0.5)
    dir.set(0, 1, 0).applyQuaternion(j.quat)
    if (miss) mid.addScaledVector(j.nose, 17)
    p.copy(mid).addScaledVector(dir, -1450 * dt * 0.5)
    step(1450)
    assert.equal(stats.kills, miss ? 0 : 1)
    assert.equal(j.alive, miss)
  }
  assert.ok(j.hitFraction > 0 && j.hitFraction < 1 && destroyed.has(j))
  assert.ok(j.contact.distanceTo(prior.clone().lerp(p, j.hitFraction)) < 1e-6)
  dir.negate()
  step(1450)
  assert.equal(stats.kills, 1)
  assert.equal(sounds.get('airhit'), 1)
  assert.notEqual(combat.nearest(p, Infinity, true), j)
  assert.ok(combat.follow(true) && combat.chaseCam(new T.PerspectiveCamera(), dt, p))
  assert.ok(combat.focus.alive && combat.focus !== j && p.equals(expected))
  console.log('  截击机偏离、穿过、折返，累计击落 0 / 1 / 1，步内命中位置', j.hitFraction.toFixed(4))
}

// 依次从冲刺起点计算一次提前量，母舰只能通过正式舰体碰撞判定失去。
function deckLoss() {
  reset()
  run(2)
  assert.ok(jets.some((j) => j.phase === 'standby') && jets.some((j) => j.phase === 'attack'))
  const stopped = new Map()
  for (const h of decks) {
    dir
      .copy(orbit.predict(h, t, p))
      .sub(p)
      .normalize()
    const range = h.pos.distanceTo(p) + h.L * 0.52 + 12
    run(range / 1450, 1450)
    assert.ok(!h.alive, '冲刺未命中 ' + h.name)
    for (const j of jets)
      if (j.base === h) {
        assert.ok(j.phase === 'lost' || j.phase === 'dead')
        stopped.set(j, [j.shots, j.sortie])
      }
    assert.equal(stats.orphans, stopped.size)
    run(0.4)
  }
  const { launches, airShots } = stats,
    rounds = fleets[1].stats.rounds
  run(10)
  for (const [j, saved] of stopped) {
    assert.ok(!j.alive && j.phase === 'dead')
    assert.deepEqual([j.shots, j.sortie], saved, '失去母舰后又出击或开火')
  }
  assert.ok(fleets[1].broken && fleets[1].stats.rounds > rounds, '护航舰未继续交战')
  assert.equal(stats.orphans, 20)
  assert.ok(stats.withBase > 0 && stats.withdrawn > 0)
  assert.equal(stats.withBase + stats.withdrawn, 20)
  assert.equal(stats.launches, launches)
  assert.equal(stats.airShots, airShots)
  assert.equal(stats.kills, 0)
  assert.equal(combat.nearest(p, Infinity, true), null)
  assert.equal(combat.follow(true), false)
  assert.ok(shots.active > 0, '重置前应有在途弹丸')
  console.log(
    '  贯穿 5 艘载机舰，随舰损失',
    stats.withBase,
    '架，撤离',
    stats.withdrawn,
    '架，后续 10 秒新增弹射和机炮弹均为 0',
  )
}

console.log('300 艘，20 架，顺序为' + nations.join(' / ') + '。离线战斗逻辑，频率为模拟值。')
let reference
for (fps of [15, 30, 60, 120]) {
  substeps = Math.max(1, Math.ceil((1 / fps) * 60))
  dt = 1 / fps / substeps
  console.log('模拟', fps, '帧/秒，每帧', substeps, '个物理子步')
  const opening = hover()
  if (fps === 15) reference = opening
  else if (fps <= 60) assert.deepEqual(opening, reference, '同一物理频率下悬停结果不一致')
  withdraw()
  console.log('  分别逼近，五艘旗舰沿规避方向位移 (m)', fixed(fleets.map(approach)))
  moving()
  ram()
  deckLoss()
  reset()
  run(0.12, 0, undefined, true)
  assert.ok(panel.hidden && !reports.length)
  assert.ok(fleets.every((f) => !f.active) && !shots.shots && !shots.active && !stats.launches)
}
console.log('通过。各频率下开火、变阵、规避、命中无效、离场、回收再出击、撞机防重、失舰与重开断言均成立。')
