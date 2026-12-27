// 从任意空目录运行 node /path/to/Waterdrop/tests/rush.cjs [--gl2] [--form=7] [--mouse]
// 正常离线加载交付文件，一次长按清场。只读实战调试输出，不改时间、舰位或生命状态。
const { chromium } = require('playwright')
const { pathToFileURL } = require('node:url')
const path = require('node:path')
const assert = require('node:assert/strict')
const args = process.argv.slice(2)
const gl2 = args.includes('--gl2'), mouse = args.includes('--mouse')
const form = Number(args.find(k => k.startsWith('--form='))?.split('=')[1] || 6)
const url = pathToFileURL(path.resolve(__dirname,'../开始游戏.html')).href
const sum = x => x.reduce((a,b) => a+b,0)
const summary = values => {
  values.sort((a,b)=>a-b)
  return [.5,.95,.99,1].map(f => +(values[Math.ceil(values.length*f)-1]??0).toFixed(1))
}
;(async () => {
  const browser = await chromium.launch({ channel:'chrome' })
  const problems = []
  try {
    const p = await browser.newPage({ viewport: {width:1366,height:768} })
    p.on('pageerror', e => problems.push(e.message.slice(0,250)))
    p.on('console', m => { if (['warning','error'].includes(m.type())) problems.push(m.text().slice(0,250)) })
    await p.context().setOffline(true)
    await p.goto(url + '?check&probe' + (gl2 ? '&gl2' : ''))
    await p.waitForSelector('#go',{timeout: 60000})
    const key = k => p.keyboard.press(k), click = id => p.click('#'+id)
    const live = () => p.evaluate(() => JSON.parse(document.body.dataset.live))
    const checks = await p.evaluate(() => JSON.parse(document.body.dataset.check))
    assert(checks.length >= 32 && checks.every(x => x.passed))
    await key(''+form)
    if (args.includes('--no-cinema')) {
      await click('shot')
      await p.locator('#shot').blur()
    }
    if (mouse) await click('go')
    if (mouse) await p.mouse.move(30,640)
    await p.evaluate(() => {
      const frames = window.samples = []
      function record(now) {
        const x = JSON.parse(document.body.dataset.live||'null')
        if(x) frames.push([now,x.time,x.remaining.reduce((a,b)=>a+b),x.wide,x.camera,x.fov,x.drive.level,x.drive.meter,x.drive.bursts])
        if (!document.querySelector('#again')) requestAnimationFrame(record)
      }
      requestAnimationFrame(record)
    })
    const start = Date.now()
    if (mouse) await p.mouse.down()
    else await p.keyboard.down('Space')
    await p.waitForFunction(()=>JSON.parse(document.body.dataset.live||'{}')?.drive?.rushing, null, {timeout:8000})
    let first = await live()
    console.log(first.backend, form, mouse?'左键':'空格', '碰撞检查', checks.length)
    if (gl2) assert.equal(first.backend,'WebGL2')
    assert.equal(first.drive.form, form-6)
    for (const mark of [10,50,100,150,200,250,300]) {
      await p.waitForFunction(n=>{
        const s=JSON.parse(document.body.dataset.live)
        return s.remaining.reduce((a,b)=>a+b) <= 300-n
      }, mark, {timeout:30000})
      const s=await live()
      console.log('击破',300-sum(s.remaining),'耗时',s.time.toFixed(2),'连击',s.combo,'折光',s.drive.bursts,'命中',s.drive.refracted)
      assert.equal(s.damage.hits,300-sum(s.remaining))
      if(mark===300) console.log('实际按住秒数',((Date.now()-start)/1000).toFixed(2))
      if(mark===100 && args.includes('--shots')) await p.screenshot({path:'hundred-'+form+'.jpg',quality:95})
    }
    await p.waitForSelector('#again',{ timeout:10000 })
    if(mouse) await p.mouse.up()
    else await p.keyboard.up('Space')
    const finish = await live()
    const samples = await p.evaluate(()=>window.samples)
    const deltas=[],rates=[],fovs=[],gaps=[]
    let lastTime=0, lost=0
    samples.forEach(([now,t,remaining,wide,q,fov,level,meter],i)=>{
      assert(meter>=0 && meter<=8)
      assert(Number.isFinite(t)&&Number.isFinite(fov)&&q.every(Number.isFinite))
      if(!i)return
      const [before,then,last,pull,old,prevFov]=samples[i-1]
      if(remaining < last) {gaps.push(t-lastTime);lastTime=t}
      assert(remaining<=last)
      if(remaining && remaining<300 && !wide)lost++
      if(wide<.999 || pull<.999 || now<=before || !remaining)return
      deltas.push(now-before)
      const dot = q.reduce((s,d,i)=>s+d*old[i],0)
      rates.push(360000/Math.PI*Math.acos(Math.min(1,Math.abs(dot)))/(now-before))
      fovs.push(Math.abs(prevFov-fov))
    })
    console.log('帧数',samples.length,'P50/P95/P99/最大')
    console.log('帧间隔 ms',summary(deltas),'转速 °/s',summary(rates),'视角变化 °',summary(fovs),'命中间隔 s',summary(gaps),'未拉远帧数',lost)
    console.log('清场',finish.remaining,finish.best,finish.damage.hits,'折返',finish.drive.reversals, '爆发',finish.drive.bursts)
    assert.deepEqual(finish.remaining,[0,0,0,0,0])
    assert.equal(finish.best,300)
    assert.equal(finish.combo,300)
    assert.equal(finish.damage.hits,300)
    assert.equal(finish.drive.peak,2)
    assert(finish.drive.reversals>0 && finish.drive.refracted>0)
    assert(finish.drive.refracted <= 6*finish.drive.bursts)
    assert(finish.clear)
    assert.match(await p.locator('#panel').innerText(),/全阵击破/)
    if(args.includes('--shots'))await p.screenshot({path:'victory-'+form+'.jpg',quality:95})
    await click('go')
    await p.waitForSelector('#hud')
    await key('Escape')
    await click('again')
    await p.waitForFunction(()=>JSON.parse(document.body.dataset.live).time<.65)
    const reset = await live()
    assert.equal(sum(reset.remaining),300)
    assert.equal(reset.combo+reset.best+reset.drive.bursts+reset.drive.streak+reset.drive.refracted+reset.wide,0)
    assert(!reset.drive.run && !reset.drive.rushing)
    console.log('自由探索、重开通过。浏览器警告或错误', problems.length)
    assert.deepEqual(problems,[])
  } catch(e) {
    console.error(problems.slice(0,4))
    const page=browser.contexts()[0]?.pages()[0]
    if(page)console.error(await page.locator('body').innerText({timeout:1200}).catch(()=>'-'))
    throw e
  } finally { await browser.close() }
})().catch(e=>{console.error(e);process.exitCode=1})
