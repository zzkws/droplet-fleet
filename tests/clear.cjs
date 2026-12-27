const { chromium } = require('playwright')
;(async () => {
  const browser = await chromium.launch({ channel: 'chrome', headless: true })
  try {
    const p = await browser.newPage({ viewport: { width: 1280, height: 760 } })
    p.on('pageerror', (error) => {
      console.error(error)
      process.exitCode = 1
    })
    p.on('console', (m) => console.log(m.text().slice(0, 200)))
    await p.goto('file://' + require('path').resolve(__dirname, '../开始游戏.html') + '?check')
    let key = (k) => p.keyboard.press(k),
      wait = (t) => p.waitForTimeout(t),
      shot = (n) => p.screenshot({ path: n + '.jpg' })
    await p.click('#go')
    console.log('checks', await p.locator('body').getAttribute('data-check'))
    require('assert')(
      JSON.parse(await p.locator('body').getAttribute('data-check')).every((x) => x.passed),
    )
    let clicks = 0
    while (clicks++ < 345) {
      if (await p.locator('#panel').isVisible()) break
      let remaining = await p.locator('#stats b').innerText()
      if (remaining.endsWith('　0')) {
        await wait(1500)
        break
      }
      await key('q')
      await wait(34)
      await key('Space')
      await p
        .waitForFunction((old) => document.querySelector('#stats b').innerText !== old, remaining, {
          timeout: 3600,
        })
        .catch(() => console.log('miss', clicks, remaining))
      await wait(79)
      if (clicks % 30 === 0) {
        console.log(clicks, remaining, await p.locator('#status').innerText())
        await shot('run' + clicks)
      }
    }
    await wait(600)
    console.log('finish', clicks, await p.locator('body').innerText())
    await shot('end')
    require('assert')((await p.locator('#panel').innerText()).includes('全阵击破'))
    await p.click('#go', { timeout: 2000 })
    await wait(200)
    await shot('explore')
    await key('Escape')
    await p.click('#again')
    await wait(500)
    console.log('restart', await p.locator('body').innerText())
    await shot('restart')
    require('assert')((await p.locator('#stats').innerText()).includes('300'))
  } finally {
    await browser.close()
  }
})()
