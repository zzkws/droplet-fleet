const { chromium } = require('playwright')
;(async () => {
  let b = await chromium.launch({ channel: 'chrome' })
  try {
    for (let arg of ['', '?gl2']) {
      let p = await b.newPage({ viewport: { width: 1366, height: 768 } }),
        errors = []
      p.on('pageerror', (e) => errors.push(e.message))
      p.on('console', (m) => {
        if (m.type() === 'error' || m.type() === 'warning') errors.push(m.text())
      })
      await p.goto('file://' + require('path').resolve(__dirname, '../开始游戏.html') + arg)
      let wait = (t) => p.waitForTimeout(t),
        key = (k) => p.keyboard.press(k)
      await p.click('#go')
      await wait(550)
      await p.keyboard.down('Shift')
      await wait(1860)
      await p.keyboard.up('Shift')
      await wait(225)
      console.log(await p.locator('#status').innerText(), await p.locator('#stats').innerText())
      await key('r')
      await wait(200)
      await key('q')
      await key('Space')
      await wait(720)
      console.log(await p.locator('#stats').innerText())
      await key('Escape')
      await p.click('#again')
      await wait(200)
      console.log(await p.locator('#stats b').innerText(), errors)
      await p.close()
    }
  } finally {
    await b.close()
  }
})()
