// npm run build 后运行 node tests/radio-live.cjs [gl2]。可用 GAME 指定其他打包文件。
const { chromium } = require('playwright')
const assert = require('node:assert/strict')
const { pathToFileURL } = require('node:url')
const path = require('node:path')
const html = process.env.GAME || path.resolve(__dirname, '../开始游戏.html')
const fleets = ['cn', 'fr', 'ru', 'uk', 'us']

async function run() {
  const browser = await chromium.launch({ channel: 'chrome' })
  try {
    const page = await browser.newPage({ viewport: { width: 1440, height: 810 } })
    const errors = []
    page.on('pageerror', (e) => errors.push(e.message))
    page.on('console', (m) => {
      if (m.type() === 'error') errors.push(m.text().slice(0, 200))
    })
    await page.context().setOffline(true)
    // 游戏只给通讯 MP3 调用 decodeAudioData。跟踪实际启动的音源，排除程序生成的炮火和电流声。
    await page.addInitScript(() => {
      const buffers = new WeakSet(), active = new Set()
      const audio = window.radioAudio = {
        starts: 0, peak: 0, errors: 0,
        get playing() { return active.size },
      }
      const decode = AudioContext.prototype.decodeAudioData
      AudioContext.prototype.decodeAudioData = async function (...args) {
        try {
          const buffer = await decode.apply(this, args)
          buffers.add(buffer)
          return buffer
        } catch (error) {
          audio.errors++
          throw error
        }
      }
      const start = AudioBufferSourceNode.prototype.start
      AudioBufferSourceNode.prototype.start = function (...args) {
        start.apply(this, args)
        if (!buffers.has(this.buffer)) return
        active.add(this)
        this.addEventListener('ended', () => active.delete(this), { once: true })
        audio.starts++
        audio.peak = Math.max(audio.peak, active.size)
      }
    })
    await page.goto(pathToFileURL(html).href + '?probe' + (process.argv.includes('gl2') ? '&gl2' : ''))
    const key = (k) => page.keyboard.press(k)
    const click = (id) => page.click('#' + id)
    const starts = () => page.evaluate(() => radioAudio.starts)
    const quiet = () => page.waitForFunction(() => !radioAudio.playing, null, { timeout: 1200 })
    const pause = async () => {
      await key('Escape')
      await page.waitForSelector('#again')
      await quiet()
      assert(await page.evaluate(() => document.querySelector('#liveVoice').hidden))
    }
    await page.waitForSelector('#go')
    await page.evaluate(() => {
      window.radioStats = {}
      for (const id of ['liveVoice', 'speech']) {
        const node = document.getElementById(id)
        const stats = radioStats[id] = { max: 0, countries: [], malformed: false }
        new MutationObserver(() => {
          if (node.hidden) return
          const rows = node.querySelectorAll('.radioLine')
          stats.max = Math.max(stats.max, rows.length)
          for (const row of rows) {
            const { country, cue } = row.dataset
            if (!country || !cue || !row.textContent.trim()) stats.malformed = true
            if (country !== 'hq' && !stats.countries.includes(country)) stats.countries.push(country)
          }
        }).observe(node, { childList: true, subtree: true, attributes: true })
      }
    })

    await click('autoLaunch')
    await page.waitForFunction(() => JSON.parse(document.body.dataset.live || '{}').damage?.hits >= 2
      && radioStats.liveVoice.countries.length >= 2 && radioAudio.playing >= 2)
    await key('n')
    await quiet()
    await pause()
    assert.match(await page.textContent('#comm'), /关/)
    const before = await starts()
    // 连续新开两局，分别检查关闭人声和总静音。字幕必须重新从开局事件开始。
    for (const setting of ['通讯关', '总静音']) {
      if (setting === '总静音') {
        await click('comm')
        await click('sound')
      }
      await click('again')
      await page.waitForFunction(() => JSON.parse(document.body.dataset.live).damage.hits === 0)
      await page.waitForSelector('#liveVoice .radioLine[data-country][data-cue]')
      await page.waitForFunction(() => JSON.parse(document.body.dataset.live).damage.hits >= 1)
      await pause()
      assert.equal(await starts(), before, setting + '期间不应启动语音')
    }
    await click('sound')
    await click('back')
    await click('archive')
    await page.locator('#pilotRecords button').first().click()
    // 第一场人机战役依次击破五艘旗舰。按回放时间检查，保留电影变速。
    await page.waitForFunction(() => JSON.parse(document.body.dataset.review || '{}').time >= 8,
      null, { timeout: 60000 })
    const stats = await page.evaluate(() => radioStats)
    for (const track of Object.values(stats)) {
      assert(!track.malformed)
      assert(track.max >= 2 && track.max <= 3, JSON.stringify(track))
    }
    assert.deepEqual(stats.speech.countries.sort(), fleets)
    assert((await starts()) >= before + 5)
    await key('Home')
    await quiet()
    assert(await page.isHidden('#speech'))
    await key('Space')
    await page.waitForFunction(() => radioAudio.playing >= 2)
    await key('Space')
    await quiet()
    assert(await page.isHidden('#speech'))
    await page.evaluate(() => {
      const slider = document.getElementById('timeline')
      slider.value = Number(slider.max) - 4.5
      slider.dispatchEvent(new Event('input'))
    })
    await key('Space')
    await page.waitForSelector('#speech .radioLine[data-cue="silence"]')
    await page.waitForFunction(() => radioAudio.playing === 1)
    assert.equal(await page.locator('#speech .radioLine').count(), 1)
    await key('Escape')
    await page.waitForSelector('#archive')
    await quiet()
    const audio = await page.evaluate(() => ({ ...radioAudio }))
    assert.equal(audio.errors, 0)
    assert.deepEqual(errors, [])
    console.log('离线实战、重开、关闭人声、总静音、五国回放、回拖、暂停与末句通过',
      JSON.stringify({ stats, audio }))
  } finally {
    await browser.close()
  }
}
run().catch((error) => {
  console.error(error)
  process.exitCode = 1
})
