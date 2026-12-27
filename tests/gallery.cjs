require('fs').mkdirSync('orbit', { recursive: true })
const { chromium } = require('playwright')
;(async () => {
  let b = await chromium.launch({ channel: 'chrome' })
  try {
    let p = await b.newPage({ viewport: { width: 1440, height: 900 } })
    p.on('console', (m) => console.log(m.text().slice(0, 210)))
    p.on('pageerror', console.error)
    await p.goto(
      'file://' + require('path').resolve(__dirname + '/../开始游戏.html') + (process.argv[2] || ''),
    )
    let shot = async (n, t = 345) => {
        await p.waitForTimeout(t)
        await p.screenshot({ path: 'orbit/' + n + '.jpg', quality: 94 })
        console.log(n, await p.locator('#status').innerText())
      },
      click = (id) => p.click('#' + id),
      key = (k) => p.keyboard.press(k)
    await p.waitForSelector('#go')
    for (let n of ['clay', 'off', 'silver']) {
      await key('v')
      await shot(n)
    }
    await click('yard')
    await key('h')
    for (let i = 1; i <= 5; i++) {
      await key(String(i))
      await shot('sil' + i)
    }
    await key('h')
    for (let i = 1; i <= 5; i++) {
      await key(String(i))
      await shot('navy' + i)
      await click('k1')
      await shot('carrier' + i)
      await click('k0')
    }
    await key('2')
    await click('k1')
    await p.mouse.move(825, 560)
    await p.mouse.down()
    await p.mouse.move(708, 665, { steps: 9 })
    await p.mouse.up()
    await shot('deck')
    await key('Escape')
    await click('map')
    await shot('map', 1200)
    await key('2')
    await click('engage')
    await shot('usa')
    await key('Space')
    await shot('direct', 900)
    console.log('attack', await p.locator('#stats').innerText())
    const timer = async () => {
      let m = (await p.locator('#readout').innerText()).match(/(-?\d+)′ ([-.\d]+)″/)
      return Number(m[1]) * 60 + Number(m[2])
    }
    const a = await timer()
    await key('t')
    await shot('tracking')
    await key('Escape')
    await p.waitForTimeout(240)
    const z = await timer()
    require('assert')(z >= a)
    console.log('Map timing', a, z)
    await key('Escape')
    await click('again')
    await shot('battle')
    await key('Space')
    await shot('break', 514)
    await key('Escape')
    await click('back')
    await click('intro')
    await shot('orbit', 1000)
    await shot('impact', 3580)
    await shot('cloud', 4970)
    await p.waitForSelector('#hud')
    await p.keyboard.down('Shift')
    await p.waitForTimeout(1800)
    await p.keyboard.up('Shift')
    await shot('chain')
    console.log(await p.locator('body').innerText())
  } finally {
    await b.close()
  }
})()
