// 运行 node tests/auto-fullcheck.cjs [输出目录]。用 HZ=120 切换到每秒 120 步，STYLE=2 单测蜂群。
// 在临时目录构建，保持实际游戏的选舰、机动、碰撞、计分、结算与存档。无需玩家按键。
// 固定模拟步长，跳过逐帧上传、画面和声音。仅让残骸按时回收，避免累积占用显存。
const fs = require('node:fs')
const path = require('node:path')
const assert = require('node:assert/strict')
const { pathToFileURL } = require('node:url')
const { chromium } = require('playwright')
const { buildSync } = require('esbuild')
const root = path.resolve(process.env.WATERDROP || path.join(__dirname, '..'))
const src = path.join(root, 'src')
const out = path.resolve(process.argv[2] || '自动战斗复测')
const names = ['斩首', '贯阵', '蜂群', '震荡']
const hz = Number(process.env.HZ || 60)
const styles = process.env.STYLE == null ? [0, 1, 2, 3] : [Number(process.env.STYLE)]
assert(hz >= 60 && hz <= 240 && styles.every((i) => names[i]))
const read = (name) => fs.readFileSync(path.join(src, name), 'utf8')

function stage(folder) {
  let code = read('main.js').replace('/*SHIPYARD*/', () => read('yard.txt'))
  const begin = code.indexOf('  function tick(dt)')
  const end = code.indexOf('  r.setAnimationLoop(')
  assert(begin > 0 && end > begin, '找不到 tick 或动画入口')
  let tick = code.slice(begin, end)
  const hide = (line, replacement = '') => {
    const call = new RegExp(line.replace(/[.()]/g, '\\$&').replaceAll(',', ',\\s*'))
    assert(call.test(tick), '检查显示调用 ' + line)
    tick = tick.replace(call, () => replacement)
  }
  hide('orbit.upload()')
  hide('reflections.update(p,ships,quality,time)')
  hide('combat.draw(dt,time,c,quality)')
  hide('effects.draw(c,quality)', 'if ((checkFrame % 6) === 0) effects.draw(c,quality,true)')
  hide('ui(v)', 'if (arrival && time >= arrival) ui(v)')
  const hook = `
    let checkFrame=0
    window.autoCheck = (style, hz) => {
      audio.mute(true)
      seed=initialSeed
      reset(false, style)
      if (drive.form!==style || ships.length!==300 || !ships.every(h=>h.alive))
        throw Error('开局形态或舰数不正确')
      let maxLane=0
      for (checkFrame=0; mode==='play' && time<900; checkFrame++) {
        tick(1/hz)
        maxLane=Math.max(maxLane, drive.run?.lane||0)
        if(time - Math.max(0,last)>25 || !Number.isFinite(p.lengthSq()+dir.lengthSq()+time))
          throw Error('长时间无战果或坐标错误 '+JSON.stringify({style,time,last,count,target:target?.name,p,dir,drive:instruments.telemetry(time)}))
      }
      if(mode!=='end'||!finished||ships.some(h=>h.alive)||!recorder.current?.done)
        throw Error('未正常结算 '+JSON.stringify({style,time,last,mode,count}))
      const b=recorder.current
      const hits=b.hits.filter(x=>x[1]<300)
      const flagships=hits.map((h,i)=>ships[h[1]].k===0 ? i+1 : 0).filter(Boolean)
      return {...combat.telemetry(),drive:instruments.telemetry(time),damage:effects.stats,clear:finished,remaining:count,best,backend,mode,
        style,maxLane,flagships,first:hits.slice(0,10).map(h=>h[1]),last: hits.at(-1)[0]}
    }
    return undefined
  `
  code = code.slice(0, begin) + tick + hook + code.slice(end)
  const contents = buildSync({
    stdin: { contents: code, resolveDir: src },
    bundle: true,
    write: false,
    minify: true,
    nodePaths: [
      path.join(root, 'node_modules'),
      path.resolve(path.dirname(require.resolve('three/webgpu')), '../..'),
    ],
    loader: { '.jpg': 'dataurl', '.png': 'dataurl', '.mp3': 'binary', '.wdr': 'binary' },
  }).outputFiles[0].contents
  fs.writeFileSync(path.join(folder, 'game.js'), contents)
  fs.writeFileSync(path.join(folder, 'index.html'), read('index.html'))
  return pathToFileURL(path.join(folder, 'index.html')).href
}

async function run() {
  const { decode } = await import(pathToFileURL(path.join(src, 'archive.js')))
  fs.mkdirSync(out, { recursive: true })
  const tmp = fs.mkdtempSync(path.join(out, '.waterdrop-check-'))
  let browser
  try {
    const url = stage(tmp)
    browser = await chromium.launch({ channel: 'chrome' })
    const page = await browser.newPage({
      viewport: { width: 1280, height: 720 },
      acceptDownloads: true,
    })
    const errors = []
    page.on('pageerror', (e) => {
      errors.push(e.message)
      console.error(e.message.slice(0, 500))
    })
    await page.context().setOffline(true)
    await page.goto(url)
    await page.waitForFunction(() => !!window.autoCheck, null, { timeout: 30000 })
    for (const i of styles) {
      const folder = path.join(out, String(i + 1).padStart(2, '0') + '-' + names[i])
      fs.mkdirSync(folder, { recursive: true })
      const state = await page.evaluate(([i, hz]) => window.autoCheck(i, hz), [i, hz])
      assert.deepEqual(state.remaining, [0, 0, 0, 0, 0])
      assert.equal(state.damage.hits, 300)
      assert.equal(state.mode, 'end')
      assert.equal(state.drive.form, i)
      assert.equal(state.flagships.length, 5)
      if (i === 0) assert.deepEqual(state.flagships, [1, 2, 3, 4, 5])
      if (i === 1) {
        assert(state.maxLane >= 2 && state.drive.links > 0)
        assert.deepEqual(state.first, [0, 6, 12, 18, 24, 30, 36, 42, 48, 54])
      }
      if (i === 2) assert(state.drive.splits > 0 && state.drive.wings > 0)
      if (i === 3) assert(state.drive.waves > 0 && state.drive.echoes > 0)
      await page.waitForSelector('#saveLog')
      const waiting = page.waitForEvent('download')
      await page.click('#saveLog')
      const file = path.join(folder, 'record.wdr')
      await (await waiting).saveAs(file)
      const record = await decode(new Blob([fs.readFileSync(file)]))
      const hits = record.hits.filter((h) => h[1] < 300)
      assert(record.done)
      assert.equal(record.duration, state.time)
      assert.equal(record.best, state.best)
      assert.equal(record.rounds.length, state.shots.shots)
      assert.equal(record.rounds.filter((r) => r[11] >= 0).length, state.shots.deflected)
      assert.equal(hits.length, 300)
      assert.equal(new Set(hits.map((h) => h[1])).size, 300)
      assert.equal(hits.filter((h) => h[2] === 1).length, state.drive.wings)
      assert.equal(hits.filter((h) => h[2] === 2).length, state.drive.echoes)
      assert.equal(record.hits.length - 300, state.stats.kills)
      assert(record.path.every((row) => row[8] === i))
      fs.writeFileSync(path.join(folder, 'state.json'), JSON.stringify(state, null, 2))
      console.log(
        names[i],
        JSON.stringify({
          hz,
          舰数: hits.length,
          末次命中: +state.last.toFixed(3),
          最高连击: state.best,
          旗舰击破次序: state.flagships,
          首批舰号: state.first,
          连穿段数: state.maxLane,
          接续: state.drive.links,
          分流: state.drive.splits,
          子滴击破: state.drive.wings,
          波次: state.drive.waves,
          波及: state.drive.echoes,
          弹开: state.shots.deflected,
          保存字节: fs.statSync(file).size,
        }),
      )
      assert.deepEqual(errors, [])
    }
  } finally {
    if (browser) await browser.close()
    fs.rmSync(tmp, { force: true, recursive: true })
  }
}
run().catch((e) => {
  console.error(String(e.stack || e).slice(0, 2000))
  process.exitCode = 1
})
