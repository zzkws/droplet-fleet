import * as T from 'three/webgpu'
const V=(...a)=>new T.Vector3(...a)
const {clamp}=T.MathUtils
const label=['中轴层盾','甲板作战','重舰转舷','上下梯队','两翼前出']
const caption=[
  '护航舰向中轴合拢，纵队依次升降。遇到冲刺，近舰向上或向下避让。',
  '旗舰和四艘航母后撤。护航舰前出，双机依次从右舷弹射并返回左舷。',
  '重舰错位转舷，暴露整条炮列。近距离接触时，舰体沿长轴平移。',
  '上下两层护航舰轮替压前，交叉射出扇形弹幕。纵深舰接替前列。',
  '高速护卫舰从两侧弧线前出。水滴转向后，两翼调整开口和侧倾。',
]
const fire=['脉冲矛','电弧炮','重离子炮','扇形拦截弹','束针炮']
export function createObservation(scene,nations,colors,combat,orbit) {
  let active=false,index=0,az=.32,alt=.29,zoom=1,overlay=true
  const panel=document.getElementById('tactical')
  const marker=document.getElementById('witness')
  const hud=document.getElementById('hud')
  const root=new T.Group()
  scene.add(root);root.visible=false
  const positions=new Float32Array(520*3), shades=new Float32Array(520*3)
  const geo=new T.BufferGeometry()
  geo.setAttribute('position',new T.BufferAttribute(positions,3))
  geo.setAttribute('color',new T.BufferAttribute(shades,3))
  const lines=new T.LineSegments(geo,new T.LineBasicMaterial({vertexColors:true,transparent:true,opacity:.58,depthWrite:false,blending:T.AdditiveBlending}))
  root.add(lines)
  lines.frustumCulled=false
  const focus=V(),axis=V(),q=V(),color=new T.Color(),lamp=new T.Color(0xff9847)
  const a=V(),b=V(),u=V(),r=V()
  let next=0
  function select(n) {
    index=n
    color.setHex(colors[n])
    panel.style.setProperty('--flag','#'+colors[n].toString(16).padStart(6,'0'))
    const data=combat.fleets[n]
    const flagship=data.members[0]
    panel.innerHTML='<small>战术观察　 /　 0'+(n+1)+'</small><h3>'+nations[n]+' · '+label[n]+'</h3>'+
      '<div class="scopeBody">'+caption[n]+'</div><dl id="report"></dl>'
    next=-1
  }
  function open(n) {
    active=true
    hud.classList.add('observing')
    panel.hidden=false
    select(n)
    az=.38;alt=.27;zoom=1
    overlay=true
  }
  function close(){
    root.visible=active=false
    panel.hidden=marker.hidden=true
    hud.classList.remove('observing')
  }
  function turn(dx,dy){
    az-=dx*.006
    alt=clamp(alt+dy*.005,-1.34,1.34)
  }
  function wheel(d){
    zoom=clamp(zoom*Math.exp(d*.00072),.21,2.5)
  }
  function view(c,p,t) {
    const f=combat.fleets[index]
    const lane=orbit.lanes[index]
    const head=f.members[0]
    focus.copy(head.home).add(lane.offset)
    focus.z-=355*Math.min(1.65,zoom)
    focus.y+=36
    axis.set(Math.sin(az)*Math.cos(alt),Math.sin(alt),Math.cos(az)*Math.cos(alt))
    c.position.copy(focus).addScaledVector(axis,1110*zoom)
    c.up.set(0,1,0)
    c.lookAt(focus)
    c.translateX(-zoom*126)
    c.fov=47
    c.updateProjectionMatrix()
    c.updateMatrixWorld()
    q.copy(p).project(c)
    const edge=q.z<0||q.z>1||Math.abs(q.x)>.9||Math.abs(q.y)>.8
    marker.hidden=edge||!overlay
    if(!marker.hidden){
      marker.style.left=(50+50*q.x)+'%'
      marker.style.top=(50-50*q.y)+'%'
    }
    root.visible=!hud.hidden&&overlay
    if(root.visible){
      let cursor=0
      function point(g,col,intensity){
        g.toArray(positions,cursor)
        shades[cursor++]=col.r*intensity;shades[cursor++]=col.g*intensity;shades[cursor++]=col.b*intensity
      }
      for(const h of f.members)if(h.alive&&h.combat){
        // 每艘舰的细线从原巡逻槽位通向实际位置。橙色表示正在紧急规避。
        const tint=h.evading?lamp:color
        a.copy(h.home).add(lane.offset)
        if(a.distanceToSquared(h.pos)<25)continue
        point(a,tint,.45);point(h.pos,tint,1.7)
        b.copy(a).sub(h.pos).normalize()
        r.crossVectors(b,axis).normalize()
        u.copy(a).addScaledVector(r,5)
        point(u,tint,.5);point(u.addScaledVector(r,-10),tint,1)
        if(h.evading){
          u.copy(h.pos).addScaledVector(h.rate,.55)
          point(h.pos,lamp,.6);point(u,lamp,2.8)
        }
      }
      lines.visible=cursor>0
      geo.setDrawRange(0,cursor/3)
      geo.attributes.position.needsUpdate=true
      geo.attributes.color.needsUpdate=true
    }
    if(t>=next){
      next=t+.12
      const report=document.getElementById('report')
      const act=[['编队',f.count+' 艘　'+f.state],['紧急规避',f.evasive+' 艘　累计 '+f.stats.dodges+' 次'],[fire[index],f.stats.rounds+' 发　命中 '+f.stats.hits]]
      if(index===1)act.push(['舰载机',combat.stats.launches+' 架次　命中 '+combat.stats.airHits])
      act.push(['水滴','无损'])
      report.innerHTML=act.map(([x,y])=>'<div><dt>'+x+'</dt><dd>'+y+'</dd></div>').join('')
    }
  }
  return {open,close,turn,wheel,view,select,toggle(){overlay=!overlay},get index(){return index},get active(){return active},get overlay(){return overlay}}
}
