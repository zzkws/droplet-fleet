// 机号从 0 起。只使用该局的离舰、着舰、逐机战损和母舰受击记录。
// 着舰后再度出动的飞机，不算随母舰一同损失。撤出战区也不是空中击落。
export function airEvents(book,record){
  const {jets,ships,explosions,slot}=record
  const launch=[],land=[],down=[],base=[]
  if(!jets?.length||!book.jets?.length)return {launch,land,down,base}
  const docked=new Map(),counts=new Map()
  for(const [time,code,n,jetId] of book.cues){
    if(n!==1||!jets[jetId])continue
    if(code===1){
      docked.delete(jetId)
      launch.push({kind:'launch',time,jetId})
    }else if(code===3){
      const sortie=(counts.get(jetId)||0)+1
      counts.set(jetId,sortie)
      const event={kind:'land',time,jetId,sortie}
      docked.set(jetId,event)
      land.push(event)
    }else if(code===5)docked.delete(jetId)
  }
  for(const hit of explosions)if(hit.jet&&jets[hit.id-300])
    down.push({kind:'down',time:hit.time,jetId:hit.id-300})
  for(const [jetId,landing] of docked){
    const carrier=ships.indexOf(jets[jetId].base)
    const hit=slot[carrier],gap=hit?.time-landing.time
    if(!hit||gap<0||gap>2||slot[300+jetId])continue
    base.push({kind:'base',time:hit.time,jetId,carrier,touchdown:landing.time,sortie:landing.sortie})
  }
  base.sort((a,b)=>a.time-b.time||b.touchdown-a.touchdown)
  return {launch,land,down,base}
}
