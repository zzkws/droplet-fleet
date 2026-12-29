// Node.js 22+。默认只检查两张公开表，不读取游戏，不联网，不写文件。
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

function csv(name, header) {
  const lines = readFileSync(new URL(name, import.meta.url), 'utf8').trimEnd().split(/\r?\n/)
  assert.equal(lines.shift(), header)
  const columns = header.split(',')
  return lines.map(line => {
    // 随附表的字段限定为数字、按键和英文枚举，不包含引号或转义逗号。
    const values = line.split(',')
    assert.equal(values.length, columns.length)
    return Object.fromEntries(columns.map((key, index) => {
      const s = values[index]
      if (['key', 'source', 'run'].includes(key)) return [key, s]
      if (!s && key === 'last_hull') return [key, null]
      assert(s && Number.isFinite(Number(s)), key + ' = ' + s)
      return [key, Number(s)]
    }))
  })
}
const close = (x, y) => assert(Math.abs(x - y) < 1e-9, x + ' != ' + y)
const samples = csv('samples.csv', 'run,sample,key,steps,target,photo,time_s,radius_m,waves,hits,pulse_hits,remaining,last_hull')
const contacts = csv('contacts.csv', 'run,sample,hull,source,time_s')
assert.equal(samples.length, 368)
assert.equal(contacts.length, 16)
const runs = {}
for (const name of ['low', 'medium', 'swap']) {
  const rows = samples.filter(r => r.run === name)
  const hits = contacts.filter(r => r.run === name)
  runs[name] = { rows, hits }
  const swap = name === 'swap'
  assert.equal(rows.length, swap ? 126 : 121)
  const keys = swap
    ? { 0: 'GO', 1: '9', 2: 'l', 4: 'e', 14: 'Space' }
    : { 0: 'GO', 1: '9', 2: 'l', 6: 'Space', 68: 'p' }
  assert.equal(rows[0].target, 101)
  assert.equal(rows[swap ? 14 : 6].target, swap ? 107 : 101)
  assert.deepEqual(hits.filter(e => e.source === 'primary').map(e => e.hull), swap ? [101, 107] : [101])
  assert.deepEqual(hits.filter(e => e.source === 'pulse').map(e => e.hull), [106, 104, 105, 102])
  assert.equal(hits.length, swap ? 6 : 5)
  for (const [j, e] of hits.entries()) {
    assert(e.time_s > (hits[j - 1]?.time_s ?? 0))
    assert(e.time_s > rows[e.sample - 1].time_s && e.time_s <= rows[e.sample].time_s)
  }
  for (const [i, row] of rows.entries()) {
    const step = swap ? 0 : Math.max(0, i - 70)
    assert.equal(row.sample, i)
    assert.equal(row.key, step ? '.' : keys[i] ?? '')
    assert.equal(row.photo, Number(!swap && i >= 68))
    assert.equal(row.steps, step)
    const seen = hits.filter(e => e.sample <= i)
    assert.equal(row.hits, seen.length)
    assert.equal(row.waves, Number(seen.length > 0))
    assert.equal(row.pulse_hits, seen.filter(e => e.source === 'pulse').length)
    assert.equal(row.remaining, 300 - seen.length)
    assert.equal(row.last_hull, seen.at(-1)?.hull ?? null)
    if (row.photo) {
      close(row.time_s, rows[68].time_s + step / 120)
      close(row.radius_m, Math.min(255, 58.30 + step * 530 / 120))
    }
  }
  console.log(name, '单步', rows.at(-1).steps, '剩余', rows.at(-1).remaining,
    '直接贯穿', hits.length - rows.at(-1).pulse_hits, '波及', rows.at(-1).pulse_hits)
}
for (const [i, a] of runs.low.rows.entries()) {
  const b = runs.medium.rows[i]
  for (const k of Object.keys(a)) {
    if (k === 'run') continue
    if (k === 'time_s' || k === 'radius_m') close(a[k], b[k])
    else assert.equal(a[k], b[k])
  }
}
const paired = runs.low.rows.filter(r => r.key === 'p' || r.key === '.')
assert.equal(paired.length, 51)
assert.deepEqual(paired.filter((r, i) => i && r.hits > paired[i - 1].hits).map(r => r.steps), [32, 38, 39])
assert.equal(paired.find(r => r.radius_m === 255).steps, 45)
console.log('步数   战役秒  半径（米）  累计波及  剩余')
for (const i of [0, 1, 32, 38, 39, 45, 50]) {
  const r = paired[i]
  console.log(String(i).padStart(3), r.time_s.toFixed(6), r.radius_m.toFixed(2).padStart(7), '   ', r.pulse_hits, '    ', r.remaining)
}
const lastTwo = runs.low.hits.filter(e => e.sample === paired[39].sample)
assert.equal(lastTwo.length, 2)
console.log('第 39 步两次接触的间隔', ((lastTwo[1].time_s - lastTwo[0].time_s) * 1000).toFixed(3), '毫秒')
if (process.argv[2] === '--engine') {
  const { simulate } = await import('./simulate.mjs')
  await simulate(runs, process.argv[3])
} else {
  console.log('已核对公开表的算术与对应关系。未执行游戏逻辑或核验截图。')
}
