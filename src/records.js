import { autoArchive } from './auto-archive.js'
import sample from '../assets/首战.wdr'
import {encode,decode,recordName,download,localArchive} from './archive.js'
import styles from './records.txt'
const $=id=>document.getElementById(id)
const clock=t=>Math.floor(t/60)+'′ '+String(Math.floor(t%60)).padStart(2,'0')+'″'
function stamp(when) {
  const d=new Date(when)
  return [d.getFullYear(),d.getMonth()+1,d.getDate()].join('.')+'　'+[d.getHours(),d.getMinutes()].map(n=>String(n).padStart(2,'0')).join('∶')
}
export function records(recorder,screen){
  const style=document.createElement('style')
  style.textContent=styles;document.head.appendChild(style)
  const dialog=document.createElement('dialog')
  dialog.id='logbook'
  dialog.innerHTML='<header><small>联合防线　/　航迹存档</small><button id="shelfBack">返回　Esc</button></header><h2>战役档案</h2>'+
    '<p>从舰队一侧重看战斗。按 T 选时刻，0 自动导播，1–6 切换机位。</p>'+
    '<div class="media"><button id="demoRecord" class="primary">完整战役示例</button><button id="loadFile">打开记录文件</button><input id="readFile" type="file" accept=".wdr" hidden>'+
    '<button id="latest">最近一局</button></div><output id="storageStatus" aria-live="polite"></output><section id="shelf"></section>'
  autoArchive(dialog, open)
  const feature=dialog.querySelector('#demoRecord')
  feature.innerHTML='<svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M5 3 21 12 5 21Z"/></svg>完整战役示例<span>300 艘失联　/　102 发命中　/　水滴无损</span>'
  feature.title='从第一声警报到最后一舰，按 T 跳至关键时刻'
  dialog.querySelector('p').after(feature)
  document.body.appendChild(dialog)
  const status=$('storageStatus'),shelf=$('shelf')
  dialog.addEventListener('keydown',e=>e.stopPropagation())
  $('shelfBack').onclick=()=>dialog.close()
  $('demoRecord').onclick=()=>open(new Blob([sample]))
  $('loadFile').onclick=()=>$('readFile').click()
  $('readFile').onchange=async e=>{
    const file=e.target.files?.[0];e.target.value=''
    if(file)await open(file)
  }
  async function open(file){
    status.textContent='正在读取航迹…'
    try{const b=await decode(file);if(dialog.open){dialog.close();screen(b)}}
    catch(e){status.textContent=e.message}
  }
  function newButton(title,handler){
    const b=document.createElement('button');b.textContent=title;b.onclick=handler
    return b
  }
  async function render(){
    status.textContent=''
    shelf.replaceChildren()
    const cur=recorder.current
    $('latest').hidden=!cur?.duration
    $('latest').onclick=()=>{dialog.close();screen(cur)}
    try{
      const list=await localArchive.list()
      if(!dialog.open)return
      status.textContent=list.length?'本机已保存　/　'+list.length+' 场':'暂时没有本地记录。战斗中按 Esc 或在结算时保存。'
      for(const a of list){
        const row=document.createElement('article')
        const caption=document.createElement('div'),meta=document.createElement('small')
        caption.textContent=(a.done?'全阵击破':'战斗片段')+'　'+a.kills+' 艘　/　'+clock(a.duration)
        meta.textContent=stamp(a.created)+'　连击 × '+a.best+'　'+(a.file.size/1048576).toFixed(2)+' MB'
        caption.appendChild(meta)
        const drop=newButton('移除',async()=>{
          if(drop.textContent!=='确认移除'){
            drop.textContent='确认移除'
            setTimeout(()=>{drop.textContent='移除'},3300)
          }else {
            try{await localArchive.remove(a.id);await render()}
            catch{status.textContent='无法移除，请检查浏览器的本地存储。'}
          }
        })
        row.append(caption,newButton('回放',()=>open(a.file)),newButton('导出',()=>download(a.file,a.name)),drop)
        shelf.appendChild(row)
      }
    }catch{status.textContent='浏览器没有开放本地存储。仍可打开已下载的 .wdr 文件。'}
  }
  async function save(btn,b){
    if(!b?.duration||btn.disabled)return
    // 写盘时玩家仍可继续飞行。固定本次导出的统计信息。
    b={...b,hits:b.hits.slice()}
    btn.disabled=true;btn.textContent='正在保存…'
    try{
      const file=await encode(b)
      download(file,recordName(b))
      try{await localArchive.save(b,file);btn.textContent='已保存　✓'}
      catch{btn.textContent='已导出文件'}
    }catch{btn.textContent='保存失败，重试'}
    finally{btn.disabled=false}
  }
  function mount(panel,main,end){
    if(main){
      const box=document.createElement('div')
      box.className='logAccess'
      box.innerHTML='<button id="archive"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><rect x="2" y="4" width="20" height="16" rx="2"/><path d="M10 9l5 3-5 3zM6 4v16m12-16v16"/></svg>战役档案</button>'
      panel.appendChild(box)
      $('archive').onclick=()=>{dialog.showModal();render()}
    }else{
      const record=recorder.current
      const links=document.createElement('section')
      links.className='logActions'+(end?' logFinal':'')
      links.innerHTML='<button id="reviewNow">▷　'+(end?'回放本局':'回看战斗')+'</button><button id="saveLog">保存记录</button>'
      const primary=panel.querySelector('.launch')
      if(end)primary.before(links)
      else primary.after(links)
      if(!record?.duration){for(const x of links.children)x.disabled=true}
      $('reviewNow').onclick=()=>screen(record)
      $('saveLog').onclick=()=>save($('saveLog'),record)
    }
  }
  return {mount,save}
}
