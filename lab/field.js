import * as T from './three.js'
import {heatColor,tempColor} from './palette.js'
const V=(...args)=>new T.Vector3(...args)
const dims=[425,225,425], xs=[[1,2],[0,2],[0,1]]
export function heatField(){
  const c=document.createElement('canvas'),ctx=c.getContext('2d')
  const map=new T.CanvasTexture(c);map.colorSpace=T.SRGBColorSpace
  const surface=new T.Mesh(new T.PlaneGeometry(),new T.MeshBasicMaterial({map,transparent:true,opacity:.43,depthWrite:false,depthTest:false,toneMapped:false,side:T.DoubleSide,forceSinglePass:true}))
  surface.renderOrder=5
  surface.visible=false
  let solution,axis,cut,params,old,hasChanged
  function at(x,y){
    const [a,b]=xs[axis],p=[cut,cut,cut];p[a]=x*dims[a];p[b]=y*dims[b];return p
  }
  function draw(s,ui){
    surface.visible=!!s&&ui.flow&&ui.layer!=='arrows'
    if(!surface.visible){old=null;solution=null;return}
    const key=[ui.layer,ui.axis,ui.slice].join('/')
    if(s===solution&&key===old)return
    old=key;solution=s;axis=ui.axis
    cut=ui.slice/100*dims[axis]
    const [a,b]=xs[axis],w=dims[a],h=dims[b]
    const P=at(.5,.5)
    surface.position.set(P[0],P[2],-P[1])
    surface.scale.set(w,h,1)
    surface.rotation.set(axis===2?-Math.PI/2:0,axis===0?Math.PI/2:0,0)
    const deep=ui.layer==='heat'
    surface.material.opacity=deep?.83:.37
    const data=document.createElement('canvas')
    data.width=w/12.5*3;data.height=h/12.5*3
    const dc=data.getContext('2d'),img=dc.createImageData(data.width,data.height)
    for(let y=0,i=0;y<data.height;y++)for(let x=0;x<data.width;x++,i+=4){
      const p=at((x+.5)/data.width,1-(y+.5)/data.height)
      const t=s.sample(p)
      if(!Number.isFinite(t))continue
      const col=heatColor(t,s)
      img.data.set([col>>16,col>>8&255,col&255,255],i)
    }
    dc.putImageData(img,0,0)
    c.width=w*2;c.height=h*2
    ctx.imageSmoothingQuality='high';ctx.drawImage(data,0,0,c.width,c.height)
    if(deep){
      ctx.strokeStyle='rgba(0,19,42,.74)';ctx.lineWidth=2.4;ctx.lineCap='round';ctx.lineJoin='round'
      for(let i=19;i<c.width;i+=39)for(let j=19;j<c.height;j+=39){
        const p=at(i/c.width,1-j/c.height)
        if(!Number.isFinite(s.sample(p)))continue
        const v=s.velocity(p),mag=Math.hypot(v[a],v[b])
        if(mag<.036)continue
        const r=Math.min(13,4+mag*6)
        ctx.save();ctx.translate(i,j);ctx.rotate(Math.atan2(-v[b],v[a]));ctx.beginPath()
        ctx.moveTo(-r,0);ctx.lineTo(r,0);ctx.moveTo(r-5,-3);ctx.lineTo(r,0);ctx.lineTo(r-5,3);ctx.stroke();ctx.restore()
      }
    }
    ctx.strokeStyle='rgba(206,246,255,.5)';ctx.lineWidth=3;ctx.strokeRect(0,0,c.width,c.height)
    map.needsUpdate=true
  }
  function probe(ray){
    if(!surface.visible||!solution)return null
    const hit=ray.intersectObject(surface)[0];if(!hit)return null
    const p=at(hit.uv.x,hit.uv.y),t=solution.sample(p)
    return Number.isFinite(t)?'空气  '+t.toFixed(1)+' °C   ·   '+p.map(Math.round).join(', ')+' mm':'实体或空白区'
  }
  return {surface,draw,probe}
}
// Anchored callouts use fixed lanes to keep text separate as the user orbits.
export function annotate(svg,s,cam,width,height,show,focus){
  const narrow=width<690||height<480
  if(!s||!show||width<370||height<300){svg.textContent='';return}
  const names={cpuInlet:'双塔进气',cpuOutlet:'双塔出气',gpuInlet:'显卡进气',gpuOutlet:'显卡排热',rear:'机箱后部',front:'前面板内侧',bottom:'底部空气',top:'顶部空气',ram:'内存周围',vrm:'供电周围',psu:'电源顶部排气',psuInlet:'电源前部进气',ssd:'硬盘周围'}
  const ids=focus?[focus]:narrow?['cpuInlet','cpuOutlet','bottom']:['top','cpuOutlet',s.gpuInlet==null?'bottom':'gpuInlet','cpuInlet','psu',s.gpuInlet==null?'ssd':'gpuOutlet']
  const zones=ids.map(id=>s.zones.find(z=>z.id===id)).filter(z=>Number.isFinite(z?.temp))
  const box=narrow?88:108,bh=narrow?39:52
  const points=zones.map(z=>{
    const [x,y,h]=z.pos,p=V(x,h,-y).project(cam)
    return {z,x:width*(.5+p.x*.5),y:height*(.5-p.y*.5),depth:p.z}
  }).filter(p=>p.depth<1&&p.depth>0&&p.x>0&&p.x<width&&p.y>0&&p.y<height)
  points.sort((a,b)=>a.x-b.x)
  const margin=narrow?9:Math.max(22,(width-Math.min(width,(height-130)*1.26))/2)
  const top=height<490?62:96,bottom=height-(height<490?67:120)-bh
  let paths='',labels=''
  for(let d=0;d<2;d++){
    const middle=Math.ceil(points.length/2)
    const lane=(d?points.slice(middle):points.slice(0,middle)).sort((a,b)=>a.y-b.y)
    let prev=top-bh-10
    for(let i=0;i<lane.length;i++){
      const {z,x,y}=lane[i],color=tempColor(z.temp,s)
      const lx=d?width-margin-box:margin
      const ly=Math.min(bottom-(lane.length-1-i)*(bh+10),Math.max(top,prev+bh+10,y-bh/2))
      prev=ly
      const start=d?lx:lx+box,mid=ly+bh/2
      paths+=`<path d="M${start} ${mid} L${start+(d?-15:15)} ${mid} L${x} ${y}" fill="none" stroke="#d7e8fc" opacity=".65"/><circle cx="${x}" cy="${y}" r="7" fill="#001028" opacity=".38"/><circle cx="${x}" cy="${y}" r="3.8" fill="${color}" stroke="white" stroke-width="1.6"/>`
      labels+=`<g transform="translate(${lx} ${ly})"><rect fill="#101d2e" fill-opacity=".94" stroke="#506074" width="${box}" height="${bh}" rx="7"/><circle fill="${color}" cx="12" cy="${narrow?11:15}" r="3.5"/><text x="21" y="${narrow?15:19}" fill="#caD6e4" font-size="${narrow?10:12}">${names[z.id]||z.label}</text><text x="10" y="${bh-8}" fill="white" font-weight="600" font-family="Segoe UI,Arial" font-size="${narrow?15:20}">${z.temp.toFixed(1)}<tspan font-size="12" font-weight="400" fill="#cddae8"> °C</tspan></text></g>`
    }
  }
  svg.innerHTML=paths+labels
}
