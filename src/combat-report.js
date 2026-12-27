// 发射以实际创建的弹体计，拦截弹五枚为一组。近失弹和已取消的齐射不会计入命中。
import styles from './combat-report.txt'
export function combatReport(combat, count, end) {
  if (!document.getElementById('reportStyle')) {
    const style=document.createElement('style')
    style.id='reportStyle'
    style.textContent=styles
    document.head.appendChild(style)
  }
  const rows = [
    ['中国','脉冲矛','#ff796d'],
    ['美国','电弧炮','#6ccaff'],
    ['俄罗斯','重离子炮','#ffc259'],
    ['英国','拦截弹','#cca1ff'],
    ['法国','束针炮','#78ffdb'],
    ['隼影','机炮','#6ccaff']
  ]
  const a=combat.stats
  return '<aside id="afterAction" class="'+(end?'final':'')+'">'+
    '<header><span>交战记录</span><b>水滴无损</b></header>'+
    '<table><thead><tr><th>编队</th><th>武器</th><th>发射</th><th>命中</th><th>损失</th></tr></thead><tbody>'+
    rows.map(([name,weapon,color],n)=>{
      const f=combat.fleets[n]
      const fired=f ? f.stats.rounds : a.airShots
      const hits=f ? f.stats.hits : a.airHits
      const losses=f ? f.members.length-count[n] : a.kills+a.withBase
      return '<tr><th style="--ink:'+color+'">'+name+'</th><td>'+weapon+'</td><td>'+
        fired+'</td><td>'+hits+'</td><td>'+losses+'</td></tr>'
    }).join('')+
    '</tbody></table><footer>弹射 '+a.launches+' 架次　·　回收 '+a.landed+' 架次　·　撤离 '+a.withdrawn+' 架</footer>'+
    '</aside>'
}
