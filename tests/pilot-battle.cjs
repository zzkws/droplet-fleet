// 在离线 Chrome 启动交付的游戏，开启托管后不再提供操作输入，核对全部击破和保存的战役记录。
// node tests/pilot-battle.cjs [--form=6] [--gl2] [--direct] [--keyboard] [--shots]
const { chromium } = require('playwright')
const { pathToFileURL } = require('node:url')
const path = require('node:path')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const args = process.argv.slice(2)
const form = +(args.find(k=>k.startsWith('--form='))?.slice(7)||6)
const gl2 = args.includes('--gl2'), direct = args.includes('--direct'), keyboard = args.includes('--keyboard')
const root=path.resolve(__dirname,'..')
const game=pathToFileURL(path.join(root,'开始游戏.html')).href
const sum = a=>a.reduce((x,y)=>x+y,0)
const tag = 'pilot-'+form+(gl2?'-gl2':'')
;(async () => {
  assert([6,7,8,9].includes(form))
  const browser = await chromium.launch({channel:'chrome'})
  const errors=[]
  try{
    const p = await browser.newPage({viewport:{width:1440,height:810}})
    await p.context().setOffline(true)
    p.on('pageerror',e=>{errors.push(e.message.slice(0,260));console.error('error',errors.at(-1))})
    p.on('console',m=>{if(['warning','error'].includes(m.type())){errors.push(m.text().slice(0,260));if(errors.length<4)console.error(m.type(),errors.at(-1))}})
    const photo=name=>args.includes('--shots')?p.screenshot({path:tag+'-'+name+'.jpg',quality:95}):null
    const live=()=>p.evaluate(()=>JSON.parse(document.body.dataset.live))
    await p.goto(game+'?probe&check'+(direct?'&auto='+form:'')+(gl2?'&gl2':''))
    if(!direct){
      await p.waitForSelector('#autoLaunch',{timeout:45000})
      if (form!==6) await p.keyboard.press(String(form))
      await photo('menu')
      if(keyboard)await p.keyboard.press('i')
      else await p.click('#autoLaunch')
    }
    await p.waitForSelector('#pilot',{timeout:45000})
    const start=Date.now()
    const checks=await p.evaluate(()=>JSON.parse(document.body.dataset.check))
    assert(checks.length>=32&&checks.every(x=>x.passed))
    console.log('启动',direct?'直达':keyboard?'I 键':'主菜单点击托管','形态',form,'碰撞检查',checks.length)
    for (const n of [1,10,50,100,150,200,250,299,300]) {
      await p.waitForFunction(n=>{
        const s=JSON.parse(document.body.dataset.live||'null')
        return s && s.remaining.reduce((a,b)=>a+b) <= 300-n
      },n,{timeout:42000})
      const s=await live()
      assert(s.pilot)
      if(gl2)assert.equal(s.backend,'WebGL2')
      assert.equal(s.drive.form,form-6)
      assert.equal(s.damage.hits,300-sum(s.remaining))
      console.log(s.backend,'击破',s.damage.hits,s.time.toFixed(2)+'s','连击',s.combo,'出击',s.pilot.sorties,'折光',s.drive.bursts,'折光命中',s.drive.refracted)
      if([1,10,100,300].includes(n))await photo(n)
    }
    console.log('无人操作实耗',((Date.now()-start)/1000).toFixed(2)+'s')
    await p.waitForSelector('#again',{timeout:8000})
    const finish=await live()
    assert.deepEqual(finish.remaining,[0,0,0,0,0])
    assert(finish.clear)
    assert.equal(finish.damage.hits,300)
    assert(finish.drive.peak===2 && finish.drive.bursts>0 && finish.drive.refracted>0)
    assert(finish.drive.refracted<=6*finish.drive.bursts)
    assert(finish.best<=300)
    assert.match(await p.locator('#panel').innerText(), /全阵击破/)
    await photo('victory')
    const [download]=await Promise.all([p.waitForEvent('download'),p.click('#saveLog')])
    const file=await download.path()
    const {decode}=await import(pathToFileURL(path.join(root,'src/archive.js')))
    const book=await decode(new Blob([fs.readFileSync(file)]))
    assert(book.done)
    assert.equal(book.best,finish.best)
    const hits=book.hits.filter(row=>row[1]<300)
    assert.equal(hits.length,300)
    assert.equal(new Set(hits.map(row=>row[1])).size,300)
    assert.equal(hits.filter(row=>row[24]&2).length,finish.drive.bursts)
    assert.equal(hits.filter(row=>row[2]===4).length,finish.drive.refracted)
    assert.equal(hits.filter(row=>row[2]===1).length,finish.drive.wings)
    assert.equal(hits.filter(row=>row[2]===2).length,finish.drive.echoes)
    if(args.includes('--save'))await download.saveAs(tag+'.wdr')
    console.log('击破 300 艘，最高连击',finish.best,'子滴',finish.drive.wings,'震荡',finish.drive.echoes,'战役保存与校验通过')
    console.log('浏览器异常',errors.length)
    assert.deepEqual(errors,[])
  }catch(e){
    const p=browser.contexts()[0]?.pages()[0]
    if(p)await p.screenshot({path:tag+'-error.jpg'}).catch(()=>{})
    throw e
  }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
