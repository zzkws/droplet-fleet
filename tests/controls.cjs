const { chromium } = require('playwright')
;(async () => {
  const b = await chromium.launch({ channel: 'chrome', headless: true })
  try {
    let p = await b.newPage({ viewport: { width: 1440, height: 900 } })
    p.on('pageerror', (error) => {
      console.error(error)
      process.exitCode = 1
    })
    p.on('console', (m) => console.log(m.text().slice(0, 220)))
    await p.goto(
      'file://' + require('path').resolve(__dirname, '../开始游戏.html') + (process.argv[2] || ''),
    )
    let key = (k) => p.keyboard.press(k),
      wait = (t) => p.waitForTimeout(t),
      shot = async (n, t = 240) => {
        await wait(t)
        await p.screenshot({ path: n + '.jpg', quality: 94 })
        console.log(n, await p.locator('#status').innerText())
      },
      click = (id) => p.click('#' + id)
    await p.waitForSelector('#go')
    console.log('check', await p.locator('body').getAttribute('data-check'))
    await shot('home')
    for (let n of ['clay', 'off', 'silver']) {
      await key('v')
      await shot(n)
    }
    await click('yard')
    await wait(300)
    await key('h')
    for (let i = 1; i <= 5; i++) {
      await key(String(i))
      await shot('sil' + i)
    }
    await key('h')
    for (let i = 1; i <= 5; i++) {
      await key(String(i))
      await shot('navy' + i)
    }
    await key('Escape')
    await click('go')
    await shot('fight', 850)
    await key('Space')
    await shot('firsthit', 495)
    await wait(440)
    await key('Escape')
    await click('again')
    await key('f')
    await key('c')
    await p.mouse.move(640, 460)
    await p.mouse.down()
    await p.mouse.move(640, 220, { steps: 10 })
    await p.mouse.up()
    await key('Space')
    await wait(870)
    console.log('manual', await p.locator('#stats').innerText())
    await key('Escape')
    await click('again')
    await p.evaluate(() => {
      let last = performance.now()
      window.timing = []
      function loop(now) {
        window.timing.push(now - last)
        last = now
        if (window.timing.length < 240) requestAnimationFrame(loop)
      }
      requestAnimationFrame(loop)
    })
    await p.keyboard.down('Shift')
    await wait(1800)
    await p.keyboard.up('Shift')
    console.log(
      'chain',
      await p.locator('#stats').innerText(),
      await p.evaluate(() => {
        let a = window.timing.slice(2).sort((a, b) => a - b)
        return [a.length, a[Math.floor(a.length / 2)], a[Math.floor(a.length * 0.95)], a.at(-1)]
      }),
    )
    await key('r')
    await shot('return')
    await key('Escape')
    await click('back')
    await click('quality')
    await click('quality')
    await click('nova')
    await wait(1200)
    await key('Escape')
    await wait(400)
    await key('m')
    await shot('skip')
  } finally {
    await b.close()
  }
})()
