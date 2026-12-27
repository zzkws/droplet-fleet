// 只在结算时读本局 journal。履历中没有航迹、音视频或外部文件。
const key = 'waterdrop.career.v1'
const empty = () => ({ clears: 0, ms: 0, combo: 0, jets: 0, ten: 0, flags: 0, kinds: 0 })
const fleetSize = 300
const valid = (x, limit = Number.MAX_SAFE_INTEGER) => Number.isSafeInteger(x) && x >= 0 && x <= limit
const milestones = [
  ['密集贯穿', '在 2.6 秒内击破 10 艘舰', a => a.ten / 10, a => a.ten + ' / 10',
    '开局按 7 切换到星矛，按住 Shift 直穿中央纵列。'],
  ['隼影失联', '直接击破一架截击机', a => a.jets, () => '0 / 1',
    '靠近美国舰队，按 J 瞄准截击机，再按空格冲撞。'],
  ['三路合击', '同局用子滴、震荡和折光各击破一艘舰', a => a.kinds / 3, a => a.kinds + ' / 3',
    '按 8 和 9 切换分流、潮汐。连续贯穿蓄满 8 格可以触发折光。'],
  ['旗舰先行', '最先击破的五艘舰都是旗舰', a => a.flags / 5, a => a.flags + ' / 5',
    '先找五国旗舰。每支舰队只有一艘旗舰，舷号都是 101。'],
  ['全阵连击', '保持连击直到击破全部 300 艘舰', a => a.combo / 300, a => a.combo + ' / 300',
    '两次击破间隔要小于 3 秒。按住空格连穿，用 1–5 改道。'],
]
const unlocked = a => milestones.filter(m => m[2](a) >= 1).length
function nextGoal(a) {
  if (!a.clears) return '从「进入舰阵」出发，完成首次手动通关。'
  const goal = milestones.find(m => m[2](a) < 1)
  return goal ? goal[0] + '　·　' + goal[4] : '五项里程碑已全部达成。再试试刷新最快通关时间。'
}
const pad = (x, n = 2) => String(x).padStart(n, '0')
const clock = ms => pad(Math.floor(ms / 60000)) + '∶' + pad(Math.floor(ms / 1000) % 60) + '.' + pad(ms % 1000, 3)
function read(raw) {
  if (!raw) return empty()
  const a = JSON.parse(raw)
  if (!a?.clears || !a.ms || !a.combo || !valid(a.clears) || !valid(a.ms) ||
    !valid(a.combo, fleetSize) || !valid(a.jets, 20) || !valid(a.ten, 10) ||
    !valid(a.flags, 5) || !valid(a.kinds, 3)) return empty()
  return { clears: a.clears, ms: a.ms, combo: a.combo, jets: a.jets, ten: a.ten, flags: a.flags, kinds: a.kinds }
}

function summarize(ships, book) {
  if (ships.length !== fleetSize || !Array.isArray(book.hits) || !valid(book.best, fleetSize) || !book.best) return
  const seen = new Set(), flagships = new Set(), times = []
  const tally = [0, 0, 0, 0, 0] // 主滴、子滴、震荡、截击机、折光
  let start = 0, ten = 0, prior = 0
  for (const hit of book.hits) {
    if (!Array.isArray(hit)) return
    const [t, id, type] = hit
    if (!Number.isFinite(t) || t < prior || !valid(id, 319) || seen.has(id) ||
        !valid(type, 4) || (type === 3) !== (id >= fleetSize)) return
    prior = t
    seen.add(id)
    tally[type]++
    if (type === 3) continue
    const ship = ships[id]
    if (times.length < 5 && ship.k === 0) flagships.add(ship.n)
    times.push(t)
    while (t - times[start] > 2.6) start++
    ten = Math.min(10, Math.max(ten, times.length - start))
  }
  // 结算前还会播放最后一次爆炸，此处不使用包含延时的 duration。
  const ms = Math.round(times.at(-1) * 1000)
  if (times.length !== fleetSize || !valid(ms) || !ms) return
  return { ms, combo: book.best, jets: tally[3], ten, flags: flagships.size,
    kinds: [1, 2, 4].filter(i => tally[i]).length }
}

export function createCareer(ships, recorder) {
  let active = false, pilotUsed = false, tutorial = false, result, dialog
  let data = empty(), memory = false
  const closed = new WeakSet()
  function refresh() {
    if (memory) return
    try {
      const raw = globalThis.localStorage.getItem(key)
      try { data = read(raw) } catch { data = empty() }
    } catch { memory = true }
  }
  function reset(isTutorial = false) {
    // reset 在 recorder.begin 前调用。旧局即使还显示在战役档案中，也不再是可结算的战斗。
    if (recorder.current) closed.add(recorder.current)
    active = true
    tutorial = isTutorial
    pilotUsed = false
    result = undefined
  }
  function engage() { if (active) pilotUsed = true }
  function finish() {
    const book = recorder.current
    if (!active || !book?.done || closed.has(book)) return
    active = false
    closed.add(book)
    if (tutorial || pilotUsed) return result = { status: tutorial ? 'tutorial' : 'pilot' }
    const run = summarize(ships, book)
    if (!run) return result = { status: 'incomplete' }
    refresh()
    const before = data
    data = { clears: before.clears + 1, ms: Math.min(before.ms || run.ms, run.ms) }
    for (const k of ['combo', 'jets', 'ten', 'flags', 'kinds']) data[k] = Math.max(before[k], run[k])
    if (!memory) {
      try { globalThis.localStorage.setItem(key, JSON.stringify(data)) }
      catch { memory = true }
    }
    return result = { status: 'manual', run, improved: !before.ms || run.ms < before.ms,
      earned: unlocked(data) - unlocked(before), memory }
  }
  function clear() {
    // 用户只清空这一项。战役档案、回放文件和游戏设置各自独立。
    let failed = false
    try { globalThis.localStorage.removeItem(key) }
    catch { failed = true }
    if (failed && !memory) return { data, message: '浏览器未允许删除，原履历已保留。' }
    data = empty()
    result = undefined
    return { data, message: failed ? '本页履历已清空。浏览器未允许修改本机存储。' : '履历已清空，战役档案和设置均已保留。' }
  }
  function mount(button, end = false) {
    button.setAttribute('aria-haspopup', 'dialog')
    button.setAttribute('aria-controls', 'careerPanel')
    const label = () => {
      button.dataset.result = end ? result?.status || '' : ''
      button.title = end && result ? notice(result) : '查看手动通关纪录与里程碑'
    }
    label()
    button.onclick = () => {
      refresh()
      if (!dialog) dialog = careerPanel(clear)
      dialog.open(data, end ? result : null, memory, label)
    }
  }
  return { reset, engage, finish, mount }
}

function notice(result) {
  if (result.status === 'pilot') return '本局曾开启托管，成绩未计入个人履历。'
  if (result.status === 'tutorial') return '航母迎击为练习模式，成绩未计入个人履历。'
  if (result.status !== 'manual') return '本局击破记录不完整，成绩未计入个人履历。'
  const { run, earned, improved } = result
  return ['本局 ' + clock(run.ms), '连击 × ' + run.combo, '截击机 ' + run.jets + ' 架',
    improved && '个人最快', earned && '新达成 ' + earned + ' 项'].filter(Boolean).join('　·　')
}

function careerPanel(clear) {
  const style = document.createElement('style')
  style.textContent = css
  document.head.appendChild(style)
  const d = document.createElement('dialog')
  d.id = 'careerPanel'
  d.setAttribute('aria-labelledby', 'careerTitle')
  d.innerHTML = `
    <header><div><small>五国舰阵　/　个人纪录</small><h2 id="careerTitle">实战履历</h2></div>
      <button type="button" id="careerClose" autofocus>返回　Esc</button></header>
    <dl id="careerStats"></dl>
    <output id="careerMessage" aria-live="polite"></output>
    <section id="careerGoals"><h3>里程碑 <span></span></h3><ol></ol></section>
    <p>整局手动击破 300 艘舰即可记录，可用追击辅助、长按连穿和划线。<br>按战斗时间计至最后一舰。曾托管的战局、航母迎击和回放均不计入。</p>
    <footer id="careerFooter"><span></span><button type="button" id="careerClear">清空履历</button></footer>
    <footer id="careerConfirm" hidden><span>只清空个人履历，保留战役档案和设置。此操作无法撤销。</span>
      <button type="button" id="careerErase">确认清空</button><button type="button" id="careerCancel">取消</button></footer>`
  document.body.appendChild(d)
  const $ = selector => d.querySelector(selector)
  const clearButton = $('#careerClear')
  const confirm = $('#careerConfirm')
  const footer = $('#careerFooter')
  const close = $('#careerClose')
  function confirmClear(enabled) {
    confirm.hidden = !enabled
    footer.hidden = enabled
    $(enabled ? '#careerCancel' : '#careerClear').focus()
  }
  clearButton.onclick = () => confirmClear(true)
  $('#careerCancel').onclick = () => confirmClear(false)
  close.onclick = () => d.close()
  d.addEventListener('cancel', e => {
    if (!confirm.hidden) {
      e.preventDefault()
      confirmClear(false)
    }
  })
  for (const type of ['keydown', 'keyup', 'keypress']) d.addEventListener(type, e => e.stopPropagation())
  function draw(a, result, memory, message) {
    footer.hidden = false
    confirm.hidden = true
    const stats = [
      ['最快通关', a.ms ? clock(a.ms) : '—'],
      ['最高连击', a.combo ? '× ' + a.combo : '—'],
      ['单局最多击落截击机', a.clears ? a.jets + ' 架' : '—'],
      ['手动通关', a.clears + ' 次'],
    ]
    $('#careerStats').innerHTML = stats.map(([label, value]) =>
      '<div><dt>' + label + '</dt><dd>' + value + '</dd></div>').join('')
    $('#careerMessage').textContent = message || (result ? notice(result) : nextGoal(a))
    $('#careerGoals h3 span').textContent = unlocked(a) + ' / ' + milestones.length
    $('#careerGoals ol').innerHTML = milestones.map(([name, how, progress, count]) => {
      const done = progress(a) >= 1
      return '<li' + (done ? ' class="achieved"' : '') + '><b>' + name + '</b><span>' + how +
        '</span><em>' + (done ? '已达成' : count(a)) + '</em></li>'
    }).join('')
    $('#careerFooter span').textContent = memory ? '本机存储不可用，本次成绩仅暂存至关闭页面。' : '仅保存在此浏览器中'
    clearButton.disabled = !a.clears
    $('#careerErase').onclick = () => {
      const { data, message } = clear()
      draw(data, null, memory, message)
      close.focus()
    }
  }
  return {
    open(a, result, memory, label) {
      d.onclose = label
      draw(a, result, memory)
      d.showModal()
      d.scrollTop = 0
    },
  }
}

const css = `
#careerPanel{--edge:#88bad141;--blue:#9ae5ff;width:min(740px,94vw);max-height:94vh;overflow:auto;color:#e2f3fc;padding:clamp(19px,3.4vh,36px) clamp(22px,3vw,42px);background:linear-gradient(142deg,#0d243afc,#050f20fc 60%,#061425);border:1px solid #93c2db61;box-shadow:0 18px 100px #000a;font:14px system-ui;letter-spacing:.065em;font-variant-numeric:tabular-nums}
#careerPanel::backdrop{background:#010612bb;backdrop-filter:blur(6px)}
#careerPanel :is(header,footer,h3){display:flex;justify-content:space-between;gap:13px;align-items:center}
#careerPanel header{align-items:flex-start}
#careerPanel small{font-size:12px;color:#a0d8f6;letter-spacing:.19em}
#careerPanel h2{font:500 clamp(29px,4.6vh,42px)/1.17 "Songti SC","Noto Serif CJK SC",serif;letter-spacing:.18em;margin:8px 0 clamp(13px,2.4vh,24px);color:#f1faff}
#careerPanel button{font:13px system-ui;margin:0;padding:8px 14px;letter-spacing:.12em;border-color:#98d0ef56;white-space:nowrap}
#careerPanel button:enabled:hover{transition:none;background:#b6edff;color:#051c2c}
#careerPanel button:disabled{opacity:.45;cursor:default;background:transparent;color:#b8cedd}
#careerPanel button:focus-visible{outline:2px solid #b7edff;outline-offset:3px}
#careerPanel dl{display:grid;grid-template-columns:1.38fr 1fr 1.23fr .91fr;margin:0;padding:clamp(10px,1.8vh,19px) 0;border-block:1px solid var(--edge)}
#careerPanel dt{font-size:13px;color:#b4cddd}
#careerPanel dd{color:#eefaff;font-size:clamp(20px,3.1vh,29px);font-weight:400;letter-spacing:.045em;margin:5px 0 0;line-height:1.25}
#careerPanel dl div:first-child dd{color:var(--blue)}
#careerPanel output{display:block;margin:11px 0 18px;font-size:13px;line-height:1.55;color:#c1eaff}
#careerPanel h3{color:#f1f8ff;font-size:16px;font-weight:500;letter-spacing:.17em;margin:0 0 8px}
#careerPanel h3 span{color:var(--blue);font-size:13px;letter-spacing:.08em}
#careerPanel ol{padding:0;margin:0;list-style:none}
#careerPanel li{display:grid;grid-template-columns:141px auto 72px;align-items:center;gap:8px;border-top:1px solid #87b1cb28;padding:clamp(7px,1.18vh,13px) 0;line-height:1.45}
#careerPanel li b{color:#d8e9f6;font-weight:500;letter-spacing:.1em}
#careerPanel li b:before{content:"";display:inline-block;width:7px;height:7px;border:1px solid #83acc77d;transform:rotate(45deg);margin:0 14px 1px 3px}
#careerPanel li span{font-size:13px;letter-spacing:.05em;color:#b0c4d6}
#careerPanel li em{text-align:right;font:13px system-ui;color:#9cb4c8}
#careerPanel .achieved b,#careerPanel .achieved em{color:#a5f3ff}
#careerPanel .achieved b:before{background:#a0efff;border-color:#b7f7ff;box-shadow:0 0 10px #66e5ff6b}
#careerPanel p{font-size:13px;line-height:1.7;color:#a9c1d6;max-width:none;margin:clamp(11px,1.85vh,23px) 0;letter-spacing:.055em}
#careerPanel footer{border-top:1px solid var(--edge);padding-top:clamp(10px,1.85vh,23px);font-size:12px;color:#94b5ce}
#careerPanel footer span{flex:1}
#careerPanel #careerClear{background:transparent;color:#aec2d6;border-color:transparent;padding-right:0}
#careerPanel #careerClear:enabled:hover{color:#ffd1af}
#careerPanel #careerConfirm span{color:#ffdaa5}
#careerPanel #careerErase{background:#4d2630;color:#ffceb7;border-color:#eabd8f69}
#careerPanel #careerErase:hover{background:#fcd5af;color:#341610}
@media(max-width:660px){#careerPanel dl{grid-template-columns:1.2fr 1fr;gap:12px}#careerPanel li{grid-template-columns:1fr auto}#careerPanel li span{grid-row:2;grid-column:1/-1}#careerPanel footer{flex-wrap:wrap}#careerPanel footer span{flex-basis:100%}}
`
