// 从空目录运行 node ../tests/space.cjs。截图留在当前目录，均通过界面操作取得。
const { chromium } = require('playwright')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const { pathToFileURL } = require('node:url')
const resolve = (name) => path.resolve(__dirname, '..', name)
const entry = pathToFileURL(resolve('开始游戏.html')).href
async function fly(browser, fallback) {
  const p = await browser.newPage({ viewport: { width: 1440, height: 900 }, offline: true })
  const errors = []
  p.setDefaultTimeout(45000)
  p.on('pageerror', (e) => errors.push(e.message))
  p.on('console', (m) => {
    if (m.type() === 'error' || m.type() === 'warning') errors.push(m.text().slice(0, 400))
  })
  p.on('request', (req) => {
    if (/^https?:/.test(req.url())) errors.push(req.url())
  })
  const click = (id) => p.click('#' + id),
    key = (k) => p.keyboard.press(k),
    wait = (t) => p.waitForTimeout(t)
  const txt = (id) => p.locator('#' + id).innerText()
  const shot = async (id) =>
    p.screenshot({ path: (fallback ? 'gl2-' : '') + id + '.jpg', quality: 96 })
  try {
    await p.goto(entry + '?check&probe' + (fallback ? '&gl2' : ''))
    await p.waitForSelector('#panorama')
    const checks = await p.evaluate(() => JSON.parse(document.body.dataset.check))
    assert.ok(checks.length >= 32 && checks.every((x) => x.passed))
    if (fallback) {
      await click('quality')
      await click('quality')
      assert.match(await txt('quality'), /低/)
    }
    await wait(850)
    await shot('深空主菜单')
    await click('panorama')
    await p.waitForFunction(() => document.querySelector('#lens')?.textContent.includes('54.0°'))
    await key('Space')
    assert.equal(await txt('freeze'), '继续')
    const fixed = await txt('lens')
    await wait(170)
    assert.equal(await txt('lens'), fixed)
    await key('h')
    assert.ok(await p.locator('#status').isHidden())
    await shot('环地飞行')
    await key('2')
    await p.waitForFunction(
      () =>
        document.querySelector('#lens')?.textContent.includes('38.0°') &&
        document.querySelector('#lens').textContent.includes('+'),
    )
    await wait(720)
    await shot('轨道日出')
    await key('3')
    await wait(240)
    await shot('月面观测')
    await key('h')
    assert.match(await txt('lens'), /1\.04°/)
    await p.mouse.move(500, 450)
    await p.mouse.down()
    await p.mouse.move(548, 418)
    await p.mouse.up()
    await p.mouse.wheel(0, -320)
    await p.waitForFunction(() => document.querySelector('#lens').textContent.includes('0.78°'))
    await click('view0')
    await key('h')
    await key('Escape')
    assert.ok(await p.locator('#status').isVisible())
    await click('go')
    await p.waitForFunction(() => document.body.dataset.live)
    await wait(1100)
    await shot('轨道交战')
    await key('Escape')
    await click('vacuum')
    assert.match(await txt('vacuum'), /开/)
    await shot('真空听感')
    await click('again')
    await p.keyboard.down('Shift')
    await p.waitForFunction(() => JSON.parse(document.body.dataset.live).player[2] < -2390)
    await p.keyboard.up('Shift')
    const live = await p.evaluate(() => JSON.parse(document.body.dataset.live))
    const left = live.remaining.reduce((a, b) => a + b, 0)
    assert.ok(left < 300)
    await key('t')
    await p.waitForSelector('#manifest')
    await key('Escape')
    await wait(300)
    await key('Escape')
    assert.match(await txt('vacuum'), /开/)
    await click('back')
    await click('intro')
    await wait(650)
    await key('Escape')
    await p.waitForFunction(() => !document.getElementById('hud').hidden)
    await wait(350)
    await key('Escape')
    await click('back')
    await click('yard')
    await key('h')
    await wait(300)
    await key('h')
    await key('Escape')
    await p.waitForSelector('#panorama')
    console.log({
      backend: live.backend,
      quality: await txt('quality'),
      checks: checks.length,
      remaining: left,
      errors,
    })
    assert.equal(errors.length, 0)
  } finally {
    await p.close()
  }
}

async function audioCheck(browser) {
  const p = await browser.newPage({ offline: true })
  try {
    await p.addScriptTag({
      content: require('esbuild').buildSync({
        entryPoints:[resolve('src/audio.js')], bundle:true, write:false,
        globalName:'RadioBus',loader:{'.mp3':'binary'}
      }).outputFiles[0].text,
    })
    const counts = await p.evaluate(async () => {
      const sound = RadioBus.makeAudio()
      await sound.unlock()
      const start = AudioBufferSourceNode.prototype.start
      let n = 0
      AudioBufferSourceNode.prototype.start = function (...args) {
        n++
        return start.apply(this, args)
      }
      sound.setVacuum(true)
      for (const a of ['launch', 'lance', 'flyby', 'boom', 'secondary', 'boost']) sound.play(a)
      const far = n
      sound.play('pierce')
      const hit = n - far
      sound.cinema(true)
      sound.play('boom')
      const film = n - far - hit
      sound.cinema(false)
      sound.setVacuum(false)
      sound.play('launch')
      const normal = n - far - hit - film
      sound.mute(true)
      sound.play('deflect')
      return { far, hit, film, normal, muted: n - far - hit - film - normal }
    })
    console.log('Audio buffer starts', counts)
    assert.equal(counts.far, 0)
    assert.equal(counts.muted, 0)
    assert.ok(counts.hit > 0 && counts.film > 0 && counts.normal > 0)
  } finally {
    await p.close()
  }
}
;(async () => {
  const browser = await chromium.launch({ channel: 'chrome' })
  try {
    await audioCheck(browser)
    await fly(browser, false)
    await fly(browser, true)
  } finally {
    await browser.close()
  }
})().catch((e) => {
  console.error(e)
  process.exitCode = 1
})
