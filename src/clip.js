// 仅捕获渲染器自己的画布和游戏混音。整个录制过程不申请麦克风或桌面权限。
import {download} from './archive.js'
const stamp=s=>String(Math.floor(s/60)).padStart(2,'0')+'分'+String(Math.floor(s%60)).padStart(2,'0')+'秒'
export function createClip(canvas,audio,trigger,lamp){
  const supported=!!(globalThis.MediaRecorder&&canvas?.captureStream&&globalThis.MediaStream)
  let running,hint,interval
  const tell=(text,ms=2900)=>{
    clearTimeout(hint)
    lamp.hidden=false
    lamp.textContent=text
    if(ms)hint=setTimeout(()=>lamp.hidden=true,ms)
  }
  const update=()=>{
    if(!running)return
    const {rec,at,elapsed}=running
    const secs=(elapsed+(rec.state==='recording'?performance.now()-at:0))/1000
    tell((rec.state==='paused'?'已暂停':'●　录制中')+'　'+stamp(Math.max(0,secs))+'　R 停止',0)
  }
  function finish(job){
    if(job.finished)return
    job.finished=true
    job.output?.disconnect()
    for(const track of job.stream.getTracks())track.stop()
    if(running===job){
      clearInterval(interval)
      running=null
      trigger.textContent='R 录制视频'
      trigger.removeAttribute('data-rolling')
      trigger.disabled=false
    }
    if(job.fail||!job.size){tell('未能生成视频。请切换浏览器或降低画质。');return}
    const ext=job.rec.mimeType.includes('mp4')?'mp4':'webm'
    const movie=new Blob(job.parts,{type:'video/'+ext})
    download(movie,job.name+'.'+ext)
    tell('已导出 '+ext.toUpperCase()+'　'+(movie.size/1048576).toFixed(1)+' MB')
    job.parts.length=0
  }
  function stop(){
    if(!running||running.rec.state==='inactive')return
    trigger.disabled=true;trigger.textContent='正在导出…'
    running.rec.stop()
  }
  function start(t,lens){
    if(!supported||running)return false
    const job={size:0,parts:[],at:performance.now(),elapsed:0,
      stream:new MediaStream(),name:'水滴-'+lens+'-'+stamp(t)}
    try{
      const video=canvas.captureStream(60)
      for(const track of video.getVideoTracks())job.stream.addTrack(track)
      job.output=audio.recordMix()
      if(job.output)for(const track of job.output.tracks)job.stream.addTrack(track)
      const pixels=canvas.width*canvas.height
      const formats=['video/webm;codecs=vp9,opus','video/webm;codecs=vp8,opus','video/webm']
      if(canvas.width%2===0&&canvas.height%2===0&&pixels<=2250000){
        formats.unshift('video/mp4;codecs=avc1.64002A,mp4a.40.2','video/mp4')
      }else formats.push('video/mp4')
      for(const mimeType of formats){
        if(!MediaRecorder.isTypeSupported(mimeType))continue
        try {
          job.rec=new MediaRecorder(job.stream,{mimeType,videoBitsPerSecond:Math.min(25000000,Math.max(5800000,Math.round(pixels*10.5))),audioBitsPerSecond:192000})
          break
        }catch{}
      }
      if(!job.rec)throw new Error()
      const rec=job.rec
      rec.ondataavailable=e=>{
        if(e.data.size){job.parts.push(e.data);job.size+=e.data.size}
        // 避免长局持续累积整场视频。当前片段保留并下载，仍可以继续录下一段。
        if(job.size>=320*1048576&&running===job)stop()
      }
      rec.onstop=()=>finish(job)
      rec.onerror=()=>{job.fail=true;finish(job)}
      rec.start(800)
      running=job
      interval=setInterval(update,440)
      trigger.dataset.rolling='yes';trigger.textContent='R 停止录制'
      update()
      return true
    }catch{
      job.fail=true;finish(job);return false
    }
  }
  function sync(on){
    if(!running)return
    const rec=running.rec
    if(on&&rec.state==='paused'){
      running.at=performance.now();rec.resume()
    }else if(!on&&rec.state==='recording'){
      running.elapsed+=performance.now()-running.at;rec.pause()
    }
    update()
  }
  if(!supported)trigger.hidden=true
  trigger.title='保存当前机位的纯画面与游戏声音。随播放暂停，再按 R 导出。'
  return {start,stop,sync,get active(){return !!running}}
}
