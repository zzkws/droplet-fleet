import {combatReport} from './combat-report.js'
// 入口与操作卡片。驾驶输入由 main.js 处理，面板只拼装本地文字。
const commands=[
  ['航行',[
    ['拖动鼠标','瞄准方向，松开保持'],
    ['A / D　↑ / ↓','转向、抬头与俯冲'],
    ['W / S　X','巡航加减速，X 悬停'],
    ['Shift','按住持续高速，松开恢复巡航'],
    ['Z　R　G','直角转向、折返、朝战区中心'],
  ]],
  ['贯穿',[
    ['空格','点按冲刺。按住一路连穿，自动折返'],
    ['鼠标左键','点舰撞击，长按连穿，拖动接管'],
    ['Q / E','急转朝最近舰或换到下个目标'],
    ['1 – 5','依次选中、美、俄、英、法舰队'],
    ['J','锁定附近截击机，再按空格冲撞'],
    ['F','切换辅助。关闭后按准星直冲，停用点舰'],
  ]],
  ['水滴形态',[
    ['Tab　6 – 9','轮换或直选四种形态。空格发动能力'],
    ['6　镜滴','瞄准一艘，跟随它的规避动作修正航线'],
    ['7　星矛','加速穿过纵列，开启辅助时接续至多四艘'],
    ['8　分流','两枚子滴各追一舰，绿标提示副目标'],
    ['9　潮汐','冲撞后向外扩散，最多波及四艘邻舰'],
  ]],
  ['智能追击',[
    ['右键划线','划过最多 8 艘，松手按顺序连穿。Esc 取消'],
    ['连穿','松手穿完当前目标。滚轮调距，1–5 改道'],
    ['超载','主滴贯穿 3 / 6 艘提速，X 立即悬停'],
    ['折光','每贯穿 8 艘，向周围放出至多 6 束光'],
    ['充能','连穿能缩短分流和潮汐的等待时间'],
  ]],
  ['观察',[
    ['V','跟随隼影，再按一次回到水滴'],
    ['O','战术观察，拖动环视，滚轮缩放'],
    ['1 – 5　H','观察中换队，H 切换航迹'],
    ['Enter','从观察返回并朝该队转向'],
    ['T','环地巡逻图，战斗计时继续'],
  ]],
  ['镜头与声音',[
    ['C','贯穿特写开关，按 Shift 连穿时跳过'],
    ['L / P','慢镜降至 22% / 定格摄影、逐帧查看'],
    ['B / M / N','隐藏界面、总静音、开关通讯语音'],
    ['Esc','暂停、重开、回放本局、保存记录'],
    ['/','驾驶中按斜杠查看，阅读时暂停'],
  ]],
]
export function fieldGuide(){
  const d=document.createElement('dialog')
  d.id='fieldGuide'
  d.innerHTML='<small>联合防线　/　操作说明</small><button id="dismiss">返回　Esc</button><h2>驾驶水滴</h2><p>按 I 托管水滴，松开键鼠也能自动出击，直到击破 300 艘主舰。6–9 换战术，C 换镜头，空格暂停，再按 I 接管。水滴免疫火力，截击机单独计数。可在「战役档案」回看战斗。</p><section>'+
    commands.map(([title,rows])=>'<article><h3>'+title+'</h3>'+rows.map(([key,desc])=>'<div><kbd>'+key+'</kbd><span>'+desc+'</span></div>').join('')+'</article>').join('')+'</section>'
  document.body.appendChild(d)
  d.querySelector('#dismiss').onclick=()=>d.close()
  d.onkeydown=(e)=>{e.stopPropagation();if(e.code==='Slash')d.close()}
  return d
}
export function commandPanel(btn,main,end,quality,muted,cinematic,last,best,combat,count,vacuum) {
  const on=(x)=>x?'开':'关'
  const options=btn('quality','画质 · '+['低','中','高'][quality])+
    btn('sound',muted?'已静音':'音效开')+btn('shot','特写'+on(cinematic))+btn('manual','操作说明')
  const head=main?'近地轨道　 /　 五国联合防线':end?'行动记录　 /　 战区清空':'飞行暂停　 /　 水滴'
  const header='<small class="caption">'+head+'</small><h1>'+(main?'水滴':end?'全阵击破':'暂停')+'</h1>'
  const lineup='<section class="launch">'+btn('go',main?'进入舰阵':end?'自由探索':'继续航行',true)+
    (main?btn('scramble','航母迎击'):btn('again','重新开始'))+'</section>'
  const tools='<div class="settings">'+options+'</div>'
  const numbers=main?
    '<div class="subtitle"><h2>五国舰阵</h2><span>300 艘</span></div>':
    '<div class="brief">'+(end?'贯穿 300 艘　耗时 '+last+'　最高连击 × '+best:'剩余 '+count.reduce((x,y)=>x+y,0)+' 艘　最高连击 × '+best)+
    '<br>击落截击机 '+combat.stats.kills+' 架　弹开来弹 '+combat.shots.deflected+' 发</div>'
  const sub=main?'<section class="modes">'+btn('yard','舰艇图鉴')+btn('watch','战术观察')+btn('map','轨道巡逻')+
    '</section><section class="chapters">'+btn('intro','序章 · 撞击')+btn('nova','第二章 · 新生')+btn('panorama','轨道观景')+'</section>':
    '<div class="return">'+btn('back','返回主菜单')+btn('vacuum','真空听感 · '+on(vacuum))+'</div>'
  const hint=main?'<p><span class="quickStart"><kbd>空格</kbd> 冲刺　　<kbd>Shift</kbd> 高速连穿</span><br>左键点舰　·　右键划线　·　X 悬停</p>':'<p>Esc 继续航行　　/ 查看操作说明</p>'
  return '<div class="command">'+header+numbers+lineup+sub+tools+(end?'':hint)+'</div>'+
    (main?'<div class="surface">'+btn('surface','镜面')+'<span>V　材质对比</span></div>':combatReport(combat,count,end))
}
