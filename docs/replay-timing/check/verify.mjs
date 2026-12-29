// Node.js 22+。只读。无参数复算随附摘录，传入当前项目的源码根目录则额外核对原始战役。
// 例如，在本文件夹执行 node verify.mjs /path/to/Waterdrop
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'

export async function extract(root) {
  const game = pathToFileURL(resolve(root) + '/')
  const { decode } = await import(new URL('src/archive.js', game))
  const { events, phases } = await import(new URL('src/journal.js', game))
  const input = await readFile(join(root, 'assets', '首战.wdr'))
  const book = await decode(new Blob([input]))
  const contacts = book.rounds.filter(r => r[11] >= 0).sort((a, b) => a[11] - b[11])
  const select = id => book.rounds.filter(r => r[12] === id).map(r => ({
    shot: r[0], contact: r[11] < 0 ? null : r[11],
    rank: r[11] < 0 ? null : contacts.indexOf(r) + 1
  }))
  // 舰队里每组 60 艘，第二组的 143 号为 60 + (143 - 101) = 102。
  const collisions = book.hits.filter(r => [102, 316, 317].includes(r[1]))
    .map(([time, id]) => ({ id, time }))
  const ship = collisions.find(x => x.id === 102).time
  const timeline = book.cues.filter(([, code, fleet, jet]) =>
    fleet === 1 && jet === 17 && [1, 3, 4, 5].includes(code))
    .map(([time, code]) => ({ event: events[code], time }))
  const dock = timeline.findLast(e => e.event === 'landed').time
  // 每架飞机的姿态占九个字段，最后一项是动作编号。18 号机的内部编号为 17。
  const poses18 = [book.jets.findLast(r => r[0] < dock), book.jets.find(r => r[0] >= dock)]
    .map(([time, data]) => ({ time, phase: phases[data[17 * 9 + 8]] }))
  return {
    totalContacts: contacts.length, rounds17: select(316), rounds18: select(317),
    timeline18: timeline, poses18, collisions,
    pathWindow: [book.path.findLast(r => r[0] < ship)[0], book.path.find(r => r[0] >= ship)[0]]
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const data = JSON.parse(await readFile(new URL('events.json', import.meta.url), 'utf8'))
  if (process.argv[2]) {
    assert.deepEqual(await extract(process.argv[2]), data)
    console.log('✓ 摘录与内置示例《首战》逐项相同')
  } else console.log('复算随附事件摘录。未指定游戏源码目录。')

  const { rounds17, rounds18, timeline18, poses18, collisions, pathWindow } = data
  const when = id => collisions.find(c => c.id === id)?.time
  const ms = seconds => (seconds * 1000).toFixed(3)
  assert.equal(data.totalContacts, 102)
  assert.deepEqual(rounds17.map(r => r.rank), [2, 4, 31, 36])
  assert(rounds17.every(r => r.shot < r.contact && r.contact < when(316)))
  assert.equal(rounds18.length, 18)
  assert.equal(rounds18.filter(r => r.contact !== null).length, 4)
  assert.equal(when(317), undefined)
  assert.deepEqual(timeline18.map(e => e.event), [
    'launch', 'landed', 'launch', 'landed', 'launch', 'landed', 'lost'
  ])
  const [, a, nextA, b, nextB, c, lost] = timeline18.map(e => e.time)
  const deck = [nextA - a, nextB - b, when(102) - c]
  assert.deepEqual(deck.map(ms), ['4216.400', '4208.250', '293.322'])
  assert.equal(ms(lost - c), '300.000')
  assert.equal(ms(lost - when(102)), '6.678')
  assert.deepEqual(poses18.map(e => e.phase), ['land', 'standby'])
  assert(poses18[0].time < c && c < 61.306 && 61.306 < poses18[1].time)
  assert.equal(ms(poses18[1].time - c), '33.400')
  assert(pathWindow[0] < when(102) && when(102) < pathWindow[1] && pathWindow[1] === lost)
  console.log('17 号机 4 发全中。全场命中次序为 ' + rounds17.map(r => r.rank).join('、'))
  console.log('18 号机 18 发命中 4 发。两次从回收到再次弹射分别用时 ' + deck.slice(0, 2).map(ms).join('、') + ' 毫秒')
  console.log('第三次回收到母舰被击中 ' + ms(deck[2]) + ' 毫秒，到记录失去母舰 ' + ms(lost - c) + ' 毫秒')
  console.log('两种终点相差 ' + ms(lost - when(102)) + ' 毫秒')
  console.log('回收后的首个待命姿态样本比回收事件晚 ' + ms(poses18[1].time - c) + ' 毫秒')
}
