// .wdr 文件只含数值、分段姿态和事件。无远程请求、脚本、链接和外部资源。
// 整数与双精度字段以小端保存。上限也用于读入外部文件时的解压校验。
import {limits} from './journal.js'
const MAX=224*1024*1024
const sections=['path','fleet','jets','hits','rounds','cues']
const magic='WDR01'
const check=b=>{if(!b)throw new Error('文件不是有效的五国舰阵回放，或版本不兼容。')}
const uint=(x,hi)=>Number.isInteger(x)&&x>=0&&x<=hi
function bytes(book){
  let len=48
  for(const key of sections){
    check(book[key].length<=limits[key])
    len+=4
    for(const x of book[key])len+=key==='fleet'||key==='jets'?8+x[1].byteLength:1+x.length*8
  }
  check(len<=MAX)
  const buffer=new ArrayBuffer(len), b=new Uint8Array(buffer), view=new DataView(buffer)
  let pos=0
  const number=n=>{view.setFloat64(pos,n,true);pos+=8}
  const word=n=>{view.setUint32(pos,n,true);pos+=4}
  for(const v of [book.version,book.created,book.epoch,book.duration,+book.done,book.best])number(v)
  for(const key of sections){
    word(book[key].length)
    for(const x of book[key]){
      if(key==='fleet'||key==='jets'){
        number(x[0])
        const chunk=x[1]
        b.set(new Uint8Array(chunk.buffer,chunk.byteOffset,chunk.byteLength),pos)
        pos+=chunk.byteLength
      }else{
        b[pos++]=x.length
        for(let n of x)number(n)
      }
    }
  }
  check(pos===len)
  return b
}
async function collect(stream) {
  const chunks=[],reader=stream.getReader()
  let len=0
  for(;;){
    const {done,value}=await reader.read()
    if(done)break
    len+=value.length
    if(len>MAX){await reader.cancel();throw new Error('回放超过可用容量。')}
    chunks.push(value)
  }
  return new Blob(chunks)
}
export async function encode(book) {
  const b=new Blob([bytes(book)])
  let zip=false, data=b
  if(typeof CompressionStream!=='undefined'){
    try {
      data=await collect(b.stream().pipeThrough(new CompressionStream('gzip')))
      zip=true
    }catch{}
  }
  return new Blob([magic+(zip?'G':'R'),data],{type:'application/octet-stream'})
}
function decodeValues(buffer){
  const bytes=new Uint8Array(buffer), view=new DataView(buffer)
  let pos=0
  const number=()=>{
    const n=view.getFloat64(pos,true)
    pos+=8
    check(Number.isFinite(n))
    return n
  }
  const word=()=>{const n=view.getUint32(pos,true);pos+=4;return n}
  const book={version:number(),created:number(),epoch:number(),duration:number(),done:number(),best:number()}
  const {duration}=book
  check(book.version===1&&uint(book.created,8640000000000000)&&book.epoch>=0&&book.epoch<1e9&&
    duration>0&&duration<864000&&uint(book.done,1)&&uint(book.best,300))
  book.done=!!book.done
  const lost=new Set()
  for(const key of sections){
    const count=word(), list=book[key]=[]
    check(count<=limits[key])
    if(key==='path'||key==='fleet'||key==='jets')check(count>=1)
    let last=-1
    for(let i=0;i<count;i++){
      let t,row
      if(key==='fleet'||key==='jets'){
        t=number()
        const len=key==='fleet'?4200:720
        check(pos+len<=bytes.length)
        const copy=buffer.slice(pos,pos+len)
        const frame=key==='fleet'?new Int16Array(copy):new Float32Array(copy)
        if(key==='jets'){
          for(let k=0;k<180;k++){
            const a=frame[k]
            check(Number.isFinite(a)&&Math.abs(a)<1e6)
            if(k%9===8)check(uint(a,9))
          }
        }
        list.push([t,frame])
        pos+=len
      }else{
        const n=bytes[pos++]
        check(n<=64&&n>=4)
        row=new Array(n)
        for(let k=0;k<n;k++){
          row[k]=number()
          check(Math.abs(row[k])<=2.5e9)
        }
        t=row[0]
        if(key==='path')check((n===11||n===19)&&uint(row[8],3)&&uint(row[9],1)&&uint(row[10]+1,320)&&Math.abs(row[7])<=4000)
        if(key==='hits'){
          check((n===25||n===43)&&uint(row[1],319)&&uint(row[2],4)&&(row[1]>=300)===(row[2]===3)&&!lost.has(row[1]))
          check(row[3]>=0&&row[3]<=5000&&row[4]>=0&&row[4]<13&&uint(row[24],3))
          lost.add(row[1])
        }
        if(key==='rounds'){
          check((n===13||n===28)&&uint(row[1],4)&&uint(row[2],5)&&uint(row[3],1)&&row[10]>0&&row[10]<=16)
          check(uint(row[12]+1,320)&&(n===13?row[11]===-1:row[11]>=t-.02&&row[11]<=duration+.02))
        }
        if(key==='cues')check(n===4&&uint(row[1],8)&&uint(row[2],4)&&uint(row[3],1000))
        list.push(row)
      }
      check(t>=0&&t<=duration+.021)
      if(key!=='hits')check(t>=last-.000001)
      last=t
    }
  }
  check(pos===bytes.length)
  const kills=book.hits.filter(h=>h[1]<300).length
  check(book.best<=kills&&(!book.done||kills===300))
  return book
}
export async function decode(file){
  try{
    check(file.size>12&&file.size<=MAX+6)
    const head=await file.slice(0,6).text()
    check(head===magic+'G'||head===magic+'R')
    let blob=file.slice(6)
    if(head.endsWith('G')){
      if(typeof DecompressionStream==='undefined')throw new Error('请用近期版本的 Chrome 打开压缩回放。')
      blob=await collect(blob.stream().pipeThrough(new DecompressionStream('gzip')))
    }
    return decodeValues(await blob.arrayBuffer())
  }catch(e){
    if(e.message?.includes('Chrome'))throw e
    throw new Error('回放文件损坏或格式不兼容。请选择本游戏导出的 .wdr 文件。')
  }
}
export function recordName(b){
  const date=new Date(b.created)
  const day=[date.getFullYear(),date.getMonth()+1,date.getDate()].map(x=>String(x).padStart(2,'0')).join('-')
  const clock=[date.getHours(),date.getMinutes(),date.getSeconds()].map(x=>String(x).padStart(2,'0')).join('')
  return '水滴-'+day+'-'+clock+'-'+b.hits.filter(x=>x[1]<300).length+'艘.wdr'
}
export function download(blob,filename){
  const a=document.createElement('a'),url=URL.createObjectURL(blob)
  a.href=url;a.download=filename
  document.body.appendChild(a);a.click();a.remove()
  setTimeout(()=>URL.revokeObjectURL(url),30000)
}
let opening
function openLibrary(){
  if(!opening)opening=new Promise((resolve,reject)=>{
    const req=indexedDB.open('WaterdropFlightArchive',1)
    req.onupgradeneeded=()=>req.result.createObjectStore('games',{keyPath:'id'})
    req.onsuccess=()=>resolve(req.result)
    req.onerror=()=>reject(req.error)
    req.onblocked=()=>reject(new Error('本地档案暂不可用'))
  })
  return opening
}
async function library(method,key){
  const db=await openLibrary()
  return new Promise((resolve,reject)=>{
    const tx=db.transaction('games',['put','delete'].includes(method)?'readwrite':'readonly')
    const store=tx.objectStore('games')
    const request=store[method](key)
    tx.oncomplete=()=>resolve(request.result)
    tx.onabort=()=>reject(tx.error)
    tx.onerror=()=>reject(tx.error)
  })
}
export const localArchive={
  async list(){return (await library('getAll')).sort((a,b)=>b.created-a.created||b.duration-a.duration)},
  async save(b,file){
    const fleets=b.hits.filter(x=>x[1]<300).length
    const id=b.created+'-'+Math.round(b.duration*1000)
    const data={id,created:b.created,duration:b.duration,kills:fleets,best:b.best,done:b.done,file,name:recordName(b)}
    return library('put',data)
  },
  async remove(id){return library('delete',id)}
}
