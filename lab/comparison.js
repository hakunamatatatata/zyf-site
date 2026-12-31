import {tempColor,gradient} from './palette.js'
import parts from './parts.js?v=installed-5060ti'
// Matched through-tower slices, x towards the case front and z upwards.
function render(canvas,s,st){
  const width=425
  const ctx=canvas.getContext('2d')
  const map=document.createElement('canvas')
  map.width=map.height=136
  const m=map.getContext('2d')
  for(let i=0;i<136;i++)for(let j=0;j<136;j++){
    const t=s.sample([(i+.5)*425/136,100,425-(j+.5)*425/136])
    m.fillStyle=Number.isFinite(t)?tempColor(t,s):'#223145'
    m.fillRect(i,j,1,1)
  }
  canvas.width=canvas.height=850
  ctx.scale(2,2)
  ctx.imageSmoothingQuality='high'
  ctx.drawImage(map,0,0,width,width)
  function arrow(x,y,angle,r,col){
    ctx.save();ctx.translate(x,y);ctx.rotate(angle)
    ctx.strokeStyle=col;ctx.lineWidth=r>10?2.6:1.1
    ctx.lineCap='round';ctx.lineJoin='round'
    ctx.beginPath();ctx.moveTo(-r,0);ctx.lineTo(r,0)
    ctx.lineTo(.4*r,-.4*r);ctx.moveTo(r,0);ctx.lineTo(.4*r,.4*r)
    ctx.stroke();ctx.restore()
  }
  for(let i=10;i<425;i+=18)for(let j=10;j<425;j+=18){
    const p=[i,100,425-j],v=s.velocity(p)
    const mag=Math.hypot(v[0],v[2])
    if(mag>.025)arrow(i,j,Math.atan2(-v[2],v[0]),Math.min(7,3+mag*3),'rgba(0,16,44,.67)')
  }
  for(const [id,p] of Object.entries(parts)){
    if(!st.on[id]||!p[4]||id.endsWith('Fan'))continue
    const [x,,z,u,,v]=p[4],sign=st.flip[id]?-1:1
    ctx.save();ctx.translate(x,425-z);ctx.rotate(Math.atan2(-v*sign,u*sign))
    ctx.fillStyle='#101e32c9';ctx.fillRect(-11,-57,22,114)
    if(st.rpm[id])for(const q of [-36,0,36])arrow(0,q,0,12,'#ffffff')
    ctx.restore()
  }
  function badge(x,y,t){
    ctx.save();ctx.font='600 14px "Segoe UI","Microsoft YaHei UI"'
    ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillStyle='#0d192efa'
    const w=ctx.measureText(t).width+17
    ctx.beginPath();ctx.roundRect(x-w/2,y-13,w,26,5);ctx.fill()
    ctx.fillStyle='white';ctx.fillText(t,x,y);ctx.restore()
  }
  if(st.on.tower){
    ctx.strokeStyle='#ffffffb0';ctx.lineWidth=1
    for(const x of [48,129]){
      ctx.strokeRect(x,88,51,140)
      for(let i=93;i<225;i+=6){ctx.fillStyle='#ffffff57';ctx.fillRect(x,i,51,.8)}
    }
    if(s.cpuInlet!=null)badge(120,156,'双塔进气 '+s.cpuInlet.toFixed(1)+' °C')
  }
  if(st.on.psu)badge(363,129,'电源')
  if(s.gpuInlet!=null)badge(116,261,'显卡进气 '+s.gpuInlet.toFixed(1)+' °C')
}
export function drawComparison(container,configs,solutions){
  const a=solutions[0].ambient
  container.innerHTML=`<div class="duo">${['A　前进后出','B　后方进风'].map((title,i)=>`<figure><figcaption>${title}<small>${solutions[i].grade.value==null?'暂不评分':solutions[i].grade.value+' 分'}</small></figcaption><canvas aria-label="${title} 空气温度切片"></canvas></figure>`).join('')}</div>
    <div class="duoScale">${a} °C<span style="background:${gradient}"></span>≥ ${a+20} °C</div>`
  container.querySelectorAll('canvas').forEach((c,i)=>render(c,solutions[i],configs[i]))
}
