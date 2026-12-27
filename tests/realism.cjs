// 在工程目录运行 node tests/realism.cjs [--gl2] [--all] [--shots=目录]
const { chromium } = require('playwright')
const path = require('node:path'),
  fs = require('node:fs'),
  assert = require('node:assert/strict')
const { pathToFileURL } = require('node:url')
const args = process.argv.slice(2)
const folder = args.find((x) => x.startsWith('--shots='))?.slice(8)
if (folder) fs.mkdirSync(folder, { recursive: true })
;(async () => {
  const b = await chromium.launch({ channel: 'chrome' })
  try {
    const page = await b.newPage({ viewport: { width: 1600, height: 940 }, deviceScaleFactor: 1 })
    const issues = []
    page.on('pageerror', (e) => {
      issues.push(e.message)
      console.log(e.stack?.slice(0, 480))
    })
    page.on('console', (m) => {
      if (['warning', 'error'].includes(m.type())) {
        issues.push(m.text().slice(0, 380))
        if (issues.length <= 5) console.log(issues.at(-1))
      }
    })
    const base = pathToFileURL(path.resolve(__dirname, '../开始游戏.html'))
    await page.goto(base.href + '?check&probe' + (args.includes('--gl2') ? '&gl2' : ''))
    await page.waitForSelector('#yard', { timeout: 25000 })
    const click = (id) => page.locator('#' + id).click({ timeout: 5000 })
    const key = (k) => page.keyboard.press(k)
    const wait = () =>
      page.evaluate(
        () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => r()))),
      )
    const shot = async (name) => {
      if (!folder) return
      await wait()
      await page.screenshot({ path: path.join(folder, name + '.jpg'), quality: 96 })
    }
    const checks = await page.evaluate(() => JSON.parse(document.body.dataset.check))
    assert(checks.length === 32 && checks.every((t) => t.passed))
    console.log('几何检查', checks.length, '项通过')
    await click('yard')
    const seek = async (t) => {
      const label = (t / 1000).toFixed(3) + ' s'
      await page.locator('#blastClock').evaluate((e, t) => {
        e.value = t
        e.dispatchEvent(new Event('input'))
      }, t)
      await page.waitForFunction(
        (label) => document.getElementById('blastStage').textContent.includes(label),
        label,
        { timeout: 4000 },
      )
    }
    for (let n = 1; n <= 5; n++) {
      await key(String(n))
      await click('k0')
      await click('stern')
      await shot('navy' + n)
      await click('bow')
      await shot('bow' + n)
      await key('h')
      await shot('sil' + n)
      await key('h')
      if (folder) {
        await click('mast')
        await shot('sensor' + n)
        if (n === 3) {
          await click('engine')
          await shot('engines')
          await click('keel')
          await shot('under')
        }
      }
      const count = args.includes('--all') ? 6 : 1
      for (let k = 0; k < count; k++) {
        await click('k' + k)
        if (k === 1 && folder) {
          await click('stern')
          await shot('carrier' + n)
          if (n === 2) {
            await click('deck')
            await shot('deck')
          }
        }
        await click('blastDemo')
        await seek(395)
        if (!k) {
          await shot('blast' + n)
          for (const t of [46, 186, 710, 1370, 2450, 3800, 395]) {
            await seek(t)
            if (n === 1) await shot('impact' + t)
          }
          await click('blastAgain')
          await page.waitForTimeout(220)
          await click('blastPlay')
          const still = await page.locator('#blastStage').textContent()
          await page.waitForTimeout(110)
          assert.equal(still, await page.locator('#blastStage').textContent())
          await click('blastPlay')
        } else {
          await seek(1820)
          await seek(104)
        }
        await click('blastReset')
        await page.waitForSelector('#blastDemo')
      }
      console.log(n, '舰队 试验舰型', count)
    }
    await click('blastDemo')
    await key('2')
    await click('k6')
    assert.equal(await page.locator('#blastDemo').count(), 0)
    await click('back')
    await click('go')
    const live = () => page.evaluate(() => JSON.parse(document.body.dataset.live))
    await page.waitForFunction(() => document.body.dataset.live)
    const first = await live()
    assert.equal(first.damage.hits, 0)
    assert.equal(
      first.remaining.reduce((a, b) => a + b),
      300,
    )
    await key('l')
    await key('Space')
    await page.waitForFunction(
      () => {
        const d = JSON.parse(document.body.dataset.live)
        return d.damage.hits && d.age > 0.29
      },
      null,
      { timeout: 10000 },
    )
    await shot('live')
    const d = await live()
    assert(d.damage.split > 0 && d.damage.explosions > 0)
    // 恢复正常速度，回头看冷却后的断面，覆盖热态与压缩后的静态顶点格式切换。
    await key('l')
    await key('r')
    await page.waitForFunction(
      () => JSON.parse(document.body.dataset.live).age > 4.55,
      null,
      { timeout: 20000 },
    )
    await wait()
    const cooled = await live()
    assert.equal(cooled.damage.hits, 1)
    assert.equal(cooled.damage.explosions, 3)
    console.log('冷却复查', cooled.age.toFixed(2), '秒，主爆和殉爆合计', cooled.damage.explosions)
    await key('Escape')
    await click('again')
    await wait()
    const clean = await live()
    assert.equal(
      clean.remaining.reduce((a, b) => a + b),
      300,
    )
    assert.equal(clean.damage.hits, 0)
    console.log(
      d.backend,
      '战斗',
      JSON.stringify(d.damage),
      '重开',
      clean.remaining.join('/'),
      '警告或异常',
      issues.length,
    )
    assert.deepEqual(issues, [])
  } finally {
    await b.close()
  }
})().catch((e) => {
  console.error(e.toString().slice(0, 450), e.stack?.slice(-300))
  process.exitCode = 1
})
