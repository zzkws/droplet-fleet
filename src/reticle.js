import {Vector3} from 'three/webgpu'

// 连续点按换舰时沿第一次选取的视线向外搜索。飞行锁定照常更新目标坐标。
export function reticle(ships, combat, p, dir) {
  const seen=new Set(), vector=new Vector3(), sight=new Vector3()
  let type, expires=-1
  function reset(){
    type=undefined
    seen.clear()
  }
  function cycle(fighter, current, now) {
    if(type!==fighter || expires<now) {
      reset()
      type=fighter
      sight.copy(dir)
    }
    expires=now+1.85
    const all=fighter?combat.jets:ships
    const airborne=fighter&&all.some(j=>j.alive&&j.phase!=='standby')
    if(current)seen.add(current)
    function best() {
      let choice, score=Infinity
      for(const h of all) {
        if(!h.alive||seen.has(h)||airborne&&h.phase==='standby')continue
        vector.subVectors(h.pos,p)
        const d=vector.length()
        const rank=fighter?d:d*.19+3000*(1-vector.normalize().dot(sight))
        if(rank<score){score=rank;choice=h}
      }
      return choice
    }
    const pick=best()
    if(pick){seen.add(pick);return pick}
    seen.clear()
    if(current)seen.add(current)
    const restart=best()
    if(restart){seen.add(restart);return restart}
    if(current?.alive&&!!current.fighter===fighter)return current
  }
  return {reset,cycle}
}
