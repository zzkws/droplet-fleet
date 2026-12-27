// 只运行纯几何检查，不改变舰艇或玩家状态。入口追加 ?check 即可在控制台查看。
import { intersectShip } from './impact.js'
export function check(ships, V) {
  const trials = []
  function travel(hz, speed, origin, axis, length, dead = new Set()) {
    let d = speed / hz,
      p = origin.clone(),
      hits = []
    for (let i = 0; i < length; i += d) {
      let events = []
      for (let h of ships)
        if (!dead.has(h)) {
          let e = intersectShip(h, p, axis, Math.min(length - i, d))
          if (e) events.push(e)
        }
      for (let { h } of events.sort((a, b) => a.entry - b.entry)) {
        dead.add(h)
        hits.push(h)
      }
      p.addScaledVector(axis, Math.min(length - i, d))
    }
    return { hits, p, dead }
  }
  for (let fps of [15, 30, 60, 120])
    for (let speed of [120, 650, 1450, 6000]) {
      let v = V(0, 0, -1),
        a = travel(fps, speed, V(), v, 2470)
      let reverse = travel(fps, speed, a.p, V(0, 0, 1), 2470, a.dead)
      let miss = travel(fps, speed, V(0, -20.8, 0), v, 600)
      let first = travel(fps, speed, V(), v, 625)
      let sharp = ships[1].pos.clone().sub(first.p)
      let turn = travel(fps, speed, first.p, sharp.clone().normalize(), sharp.length() + 5, first.dead)
      let list = a.hits.map((h) => h.i).join(',')
      let passed =
        list === '0,6,12,18,24,30,36,42,48,54' &&
        !reverse.hits.length &&
        !miss.hits.length &&
        first.hits.length === 1 &&
        turn.hits.includes(ships[1])
      trials.push({
        fps,
        speed,
        list,
        repeat: reverse.hits.length,
        miss: miss.hits.length,
        turn: turn.hits.length,
        passed,
      })
    }
  console.table(trials)
  return trials
}

// 编队绕行时，按当前相位给出一次提前量。发射后方向固定，测量不同步长的首次交会。
export function movingCheck(ships, orbit, V) {
  const tests = []
  for (let fps of [15, 30, 60, 120])
    for (let phase of [0, 60, 120, 180]) {
      let hit = 0
      for (let n = 0; n < 5; n++) {
        let h = ships.find((x) => x.n === n && x.i === 0),
          p = V()
        orbit.update(phase, true, n)
        let aim = orbit.predict(h, phase, p),
          length = aim.length() + 5,
          axis = aim.normalize()
        for (let i = 0; (i * 1450) / fps < length; i++) {
          let step = Math.min(1450 / fps, length - (i * 1450) / fps)
          orbit.update(phase + Math.min((i + 1) / fps, length / 1450), true, n)
          if (orbit.sweep(p, axis, step).some((e) => e.h === h)) {
            hit++
            break
          }
          p.addScaledVector(axis, step)
        }
      }
      tests.push({ fps, phase, movingHits: hit, passed: hit === 5 })
    }
  orbit.finish()
  return tests
}
