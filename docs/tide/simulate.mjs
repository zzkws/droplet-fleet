// 可选。只对自己信任的 Waterdrop 源码运行。需要仓库已安装的 three。
// 舰队初始化沿用本项目 tests/guidance.mjs 的方法，不启动浏览器、音频或渲染器。
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

export async function simulate(runs, root) {
  const dir = root ? resolve(root) : fileURLToPath(new URL('../../', import.meta.url))
  const require = createRequire(join(dir, 'package.json'))
  const T = await import(pathToFileURL(require.resolve('three/webgpu')))
  const source = name => import(pathToFileURL(join(dir, 'src', name)))
  const { patrol } = await source('patrol.js')
  const { createTactics } = await source('tactics.js')
  const { guidance } = await source('guidance.js')
  const { reticle } = await source('reticle.js')
  const { dropPowers, waveRadius, waveSpeed } = await source('drop-powers.js')
  const { dropForms } = await source('drop-forms.js')
  const close = (x, y) => assert(Math.abs(x - y) < 1e-8, x + ' != ' + y)
  assert.equal(waveRadius, 255)
  assert.equal(waveSpeed, 530)
  const vec = (...args) => new T.Vector3(...args)
  const ships = [], scene = new T.Scene()
  const colors = [0xff5341, 0x40baff, 0xffaf32, 0xbd8aff, 0x4bffd6]
  const doc = { createElement: () => ({
    getContext: () => ({ fillRect() {}, createRadialGradient: () => ({ addColorStop() {} }) })
  }) }
  const yard = readFileSync(join(dir, 'src', 'yard.txt'), 'utf8')
  const build = Function('T', 'V', 's', 'document', 'ships', 'colors', 'nations', 'types', yard + '\nreturn batches')
  const batches = build(T, vec, scene, doc, ships, colors, '中美俄英法', '舰航巡驱护补')
  const orbit = patrol(scene, ships, batches, colors, () => {})
  const tactics = createTactics(ships)
  const pos = vec(), dirVec = vec(), velocity = vec()
  const drive = guidance(ships, pos, dirVec)
  const powers = dropPowers(ships, orbit, pos, dirVec, { play() {} })
  const rig = new T.Scene(), camera = new T.PerspectiveCamera(60, 16 / 9, .08, 62000)
  // 只读球面可见性，省略水滴外观、纹理和 GPU 上传。
  const placeholder = new T.Mesh(new T.BoxGeometry(), new T.MeshBasicMaterial())
  const previous = globalThis.document
  let forms
  try {
    globalThis.document = doc
    forms = dropForms(rig, placeholder, drive, powers)
  } finally {
    if (previous === undefined) delete globalThis.document
    else globalThis.document = previous
  }
  const shell = rig.children.at(-1).children.find(o => o.isGroup &&
    o.children[0]?.geometry?.type === 'SphereGeometry' && o.children[1]?.geometry?.type === 'SphereGeometry')
  assert(shell)

  let t, target, picker, impacts
  function reset() {
    drive.reset()
    if (!drive.enabled) drive.toggle(0)
    drive.select(3)
    for (const h of ships) h.alive = true
    orbit.finish()
    tactics.reset()
    orbit.update(0, false, 0, 0, true)
    powers.reset()
    forms.reset()
    pos.setScalar(0)
    dirVec.set(0, 0, -1)
    t = 0
    target = ships[0]
    impacts = []
    picker = reticle(ships, {}, pos, dirVec)
  }
  function launch() {
    powers.launch(drive.launch(target, t), t)
  }
  function step(dt, sample) {
    t += dt
    const { d, fresh } = drive.step(dt, t, 0, false, false, target, powers.prism.level)
    if (fresh) powers.launch(fresh, t)
    velocity.copy(dirVec).multiplyScalar(d / dt)
    orbit.begin()
    tactics.step(dt, t, pos, velocity, dirVec)
    orbit.update(t, false, 0, dt, true)
    const events = d ? orbit.sweep(pos, dirVec, d) : []
    powers.step(dt, events)
    for (const ev of events.sort((a, b) => a.entry - b.entry)) {
      const h = ev.h
      if (!h.alive || !powers.accept(ev)) continue
      h.alive = false
      const time = t - (1 - ev.entry) * dt
      assert.equal(h.n, 0)
      impacts.push({ sample, hull: h.i + 101, source: ev.source || 'primary', time })
      if (!ev.source) {
        powers.contact(ev, drive.run, time)
        drive.hit(h, t, d)
      }
    }
    pos.addScaledVector(dirVec, d)
  }

  // 复演实机三局。只重建首轮出击中影响受击的运动、编队、选舰及碰撞。
  for (const [name, { rows, hits }] of Object.entries(runs)) {
    reset()
    for (const row of rows) {
      if (row.key === 'e') {
        target = picker.cycle(false, target, t)
        drive.assign(target, t)
        dirVec.copy(target.pos).normalize()
        assert.equal(target.i + 101, row.target)
      }
      if (row.key === 'Space' && !row.photo) launch()
      const dt = row.time_s - t
      if (dt > 1e-9) {
        const count = dt > .02 ? 2 : 1
        for (let i = 0; i < count; i++) step(dt / count, row.sample)
      }
      close(t, row.time_s)
      close(powers.pulse.active ? powers.pulse.radius : 0, row.radius_m)
      assert.equal(powers.stats.waves, row.waves)
      assert.equal(powers.stats.echoes, row.pulse_hits)
      assert.equal(impacts.length, row.hits)
    }
    for (const [i, expected] of hits.entries()) {
      const actual = impacts[i]
      for (const k of ['sample', 'source', 'hull']) assert.equal(actual[k], expected[k])
      close(actual.time, expected.time_s)
    }
    console.log(name, '按实机时钟复算', impacts.map(e => e.hull + '@' + e.time.toFixed(6)).join('  '))
  }

  // 独立对照从 0 秒立即出手，不照搬实机的操作时间。只切换画质。
  const outcomes = []
  for (const quality of [0, 1, 2]) {
    reset()
    launch()
    while (t < 2 && (!powers.pulse.active || powers.pulse.radius < 55)) step(.22 / 60)
    assert(powers.pulse.active)
    step(1 / 120)
    forms.draw('play', t, t, false, camera, quality)
    assert(shell.visible && shell.children[0].visible)
    assert.equal(shell.children[1].visible, quality > 0)
    const layers = shell.children.slice(0, 2).filter(mesh => mesh.visible).length
    while (t < 2 && powers.pulse.radius < waveRadius) step(1 / 120)
    assert.equal(powers.pulse.radius, waveRadius)
    assert.equal(powers.stats.waves, 1)
    assert.equal(powers.stats.echoes, 4)
    assert.deepEqual(impacts.map(e => e.hull), [101, 106, 104, 105, 102])
    outcomes.push(impacts)
    console.log(['低', '中', '高'][quality], '独立模拟球面层数', layers,
      '命中', impacts.map(e => e.hull + '@' + e.time.toFixed(6)).join('  '))
  }
  assert.deepEqual(outcomes[0], outcomes[1])
  assert.deepEqual(outcomes[0], outcomes[2])
}
