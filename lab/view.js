import * as T from './three.js'
import {OrbitControls, GLTFLoader, RoomEnvironment} from './three.js'
import {createParticles} from './particles.js?v=baffle-v1'
import {heatField,annotate} from './field.js?v=baffle-v1'
import {contact} from './surface.js'
import parts from './parts.js?v=baffle-v1'
import installedHardware from './hardware.js?v=installed-5060ti'
import baffleModel from './baffle-model.js?v=baffle-v1'
import {baffle,widthOf} from './baffle.js?v=baffle-v1'
const V=(...a)=>new T.Vector3(...a), xyz=([x,y,z])=>V(x,z,-y), $=s=>document.querySelector(s)
const dirs={home:[.405,.176,1],left:[0,.00001,1],rear:[-1,0,0],front:[1,0,0],top:[0,1,.00004]}
const fieldColors={in:0x00bcd6,out:0xff6928,through:0x9a82ff}
export function kind(id,s){
  if(id==='psuInlet')return 'in'
  if(id==='psu')return 'out'
  if(id==='frontFan'||id==='centerFan')return 'through'
  return (id==='rear')!==!!s.flip[id]?'out':'in'
}
function softShadow(){
  const c=document.createElement('canvas'); c.width=768;c.height=512
  const ctx=c.getContext('2d')
  for(const [x,y,w,h,a,blur] of [[169,140,443,245,.24,45],[213,166,355,175,.22,23],[203,155,360,180,.14,7]]){
    ctx.fillStyle='rgba(23,32,40,'+a+')';ctx.filter='blur('+blur+'px)';ctx.fillRect(x,y,w,h)
  }
  const o=new T.Mesh(new T.PlaneGeometry(768,512),new T.MeshBasicMaterial({map:new T.CanvasTexture(c),transparent:true,depthWrite:false,toneMapped:false}))
  o.rotation.x=-Math.PI/2;o.position.set(212,-26,-112);o.renderOrder=-10
  return o
}
// The .bin is the complete GLB, gzip compressed once for static hosting.
async function loadAssembly(){
  const status=$('#loading span')
  const res=await fetch('./model.bin?v=installed-5060ti')
  if(!res.ok)throw Error('Model HTTP '+res.status)
  const size=Number(res.headers.get('content-length'))
  const reader=res.body.getReader()
  const chunks=[]
  let received=0
  for(;;){
    const {done,value}=await reader.read()
    if(done)break
    chunks.push(value)
    received+=value.length
    if(size)status.textContent='正在载入模型 · '+Math.min(100,Math.round(received*100/size))+'%'
  }
  status.textContent='正在装配 QUBE 540'
  const file=new Blob(chunks)
  const compressed=chunks[0]?.[0]===0x1f
  const raw=compressed
    ? await new Response(file.stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer()
    : await file.arrayBuffer()
  const loader=new GLTFLoader(),original=(await loader.parseAsync(raw,'')).scene
  // Replace only the updated Blender assemblies. Older cached chassis geometry
  // stays usable, while the complete native .blend also contains these meshes.
  const patchBytes=Uint8Array.from(atob(installedHardware),c=>c.charCodeAt(0))
  const patchRaw=await new Response(new Blob([patchBytes]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer()
  const patch=(await loader.parseAsync(patchRaw,'')).scene
  const remove=[]
  original.traverse(o=>{if(['gpu','rear'].includes(o.userData.part_id))remove.push(o)})
  for(const o of remove)o.removeFromParent()
  while(patch.children.length)original.add(patch.children[0])
  const baffleBytes=Uint8Array.from(atob(baffleModel),c=>c.charCodeAt(0))
  const baffleRaw=await new Response(new Blob([baffleBytes]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer()
  const separator=(await loader.parseAsync(baffleRaw,'')).scene
  while(separator.children.length)original.add(separator.children[0])
  return original
}
export async function createView(pick,free){
  const host=$('#screen'), scene=new T.Scene(),cam=new T.PerspectiveCamera(30,1,1,10000)
  const r=new T.WebGLRenderer({antialias:true,alpha:true,preserveDrawingBuffer:true,powerPreference:'high-performance'})
  r.setPixelRatio(Math.min(devicePixelRatio,1.7));r.toneMapping=T.ACESFilmicToneMapping;r.toneMappingExposure=1.13
  const shaded=contact(r)
  r.shadowMap.enabled=true;r.shadowMap.autoUpdate=false;r.shadowMap.type=T.PCFSoftShadowMap
  host.append(r.domElement)
  const ctl=new OrbitControls(cam,r.domElement)
  ctl.enableDamping=true;ctl.dampingFactor=.17;ctl.minDistance=22;ctl.maxDistance=4800;ctl.zoomToCursor=true
  ctl.rotateSpeed=.67;ctl.panSpeed=.79
  const sgen=new T.PMREMGenerator(r),env=new RoomEnvironment()
  scene.environment=sgen.fromScene(env,.04).texture;scene.environmentIntensity=.72;env.dispose();sgen.dispose()
  const shadow=softShadow();scene.add(shadow)
  scene.add(new T.HemisphereLight(0xeaf3ff,0xf2f4ff,.58))
  const key=new T.DirectionalLight(0xfff7eb,2.6)
  key.target.position.set(212,215,-102);key.position.set(-110,780,610)
  key.castShadow=true;key.shadow.mapSize.set(2048,2048)
  Object.assign(key.shadow.camera,{left:-390,right:390,top:390,bottom:-390,near:100,far:1800})
  key.shadow.bias=-.00017;key.shadow.normalBias=.32;key.shadow.radius=2
  scene.add(key,key.target)
  const rim=new T.DirectionalLight(0xe0edff,2.1);rim.position.set(2,2,-1);scene.add(rim)
  const fill=new T.DirectionalLight(0xe5edff,.38);fill.position.set(2,-1,3);scene.add(fill)
  const model=await loadAssembly()
  model.scale.setScalar(1000)
  scene.add(model)
  const groups={},rotors={},all=[],local={}
  model.traverse(o=>{
    const id=o.userData.part_id
    if(id){
      if(id.endsWith('.rotor'))rotors[id.split('.')[0]]=o
      else {groups[id]=o;local[id]=o.position.clone()}
    }
    if(o.isMesh){
      let parent=o
      while(parent&&!parent.userData.part_id)parent=parent.parent
      const k=parent.userData.part_id.split('.')[0];o.userData.key=k
      o.material=o.material.clone()
      o.material.side=T.DoubleSide
      if(o.material.name==='filter'){
        o.material.transparent=true;o.material.depthWrite=false;o.material.opacity=.58
        o.material.alphaTest=.01
      }
      if(k==='glass'&&o.material.transparent){o.material.opacity=.105;o.material.depthWrite=false;o.renderOrder=4}
      o.receiveShadow=true;o.castShadow=!o.material.transparent
      all.push(o)
    }
  })
  for(const k in parts)if(!groups[k])throw new Error('Missing '+k)
  let W,H,motion,dirty=true,pointer=false,view='home',current,sel,solo,showFlow,spin,measure,exploded=0,asleep=false
  const moving=[],lines=new T.Group();scene.add(lines)
  const field=heatField();scene.add(field.surface)
  let swarm,ui,previousOverlay=''
  let tween=null
  const sync=()=>{dirty=true}
  ctl.addEventListener('change',sync)
  ctl.addEventListener('start',()=>{tween=null;view=null;free()})
  function resize(){
    W=host.clientWidth;H=host.clientHeight
    if(!W||!H)return
    r.setPixelRatio(Math.min(Math.max(1.25,devicePixelRatio),1.7,Math.sqrt(4100000/(W*H))))
    r.setSize(W,H);cam.aspect=W/H;cam.updateProjectionMatrix()
    if(view&&current)fit(view,true)
    sync()
  }
  new ResizeObserver(resize).observe(host);resize()
  const bounds=(id=null)=>{
    model.updateMatrixWorld(true)
    const b=new T.Box3()
    for(const key in groups)if((id?key===id:groups[key].visible))b.expandByObject(groups[key])
    return b.isEmpty()?new T.Box3(V(0,-25.85,-225),V(425,466.25,0)):b
  }
  function fly(target,eye,immediate){
    if(immediate){
      tween=null;cam.position.copy(eye);ctl.target.copy(target);ctl.update();sync()
    }else{
      const a=new T.Spherical().setFromVector3(cam.position.clone().sub(ctl.target)),b=new T.Spherical().setFromVector3(eye.clone().sub(target))
      if(b.theta-a.theta>Math.PI)b.theta-=2*Math.PI
      if(b.theta-a.theta<-Math.PI)b.theta+=2*Math.PI
      tween={t:performance.now(),start:ctl.target.clone(),target,a,b}
    }
  }
  function fit(name='home',immediate=false,id=null){
    view=name
    const B=bounds(id||solo),C=B.getCenter(V()),half=B.getSize(V()).multiplyScalar(.5)
    const dir=name?V(...dirs[name]).normalize():cam.position.clone().sub(ctl.target).normalize()
    const right=V().crossVectors(cam.up,dir).normalize(),up=V().crossVectors(dir,right)
    const t=Math.tan(T.MathUtils.degToRad(cam.fov/2))
    const marginH=H<480?108:Math.min(H*.29,187),marginW=W<550?35:measure?168:showFlow&&ui.labels?202:90
    const my=t*Math.max(.46,1-marginH/H),mx=t*cam.aspect*Math.max(.45,1-marginW/W)
    let d=30
    for (const sx of [-1,1])for(const sy of [-1,1])for(const sz of [-1,1]){
      const p=V(half.x*sx,half.y*sy,half.z*sz)
      d=Math.max(d,Math.max(Math.abs(p.dot(right))/mx,Math.abs(p.dot(up))/my)+p.dot(dir))
    }
    d*=solo?1.13:showFlow?1.11:measure?1.08:exploded?1:1.0
    if(!solo&&!id&&!exploded&&name==='home')d*=H<800?.975:H<1300?.965:.984
    C.addScaledVector(up,-(exploded?33:H>500?21:6)*2*t*d/H)
    fly(C,C.clone().addScaledVector(dir,d),immediate)
  }
  function zoom(factor){
    const d=cam.position.clone().sub(ctl.target)
    fly(ctl.target.clone(),ctl.target.clone().add(d.setLength(T.MathUtils.clamp(d.length()*factor,23,4750))))
  }
  function rebuild(){
    swarm?.dispose();swarm=null
    for(const o of lines.children){o.geometry.dispose();o.material.dispose()}
    lines.clear();moving.length=0
    if(!showFlow||solo||exploded)return
    const {solution,layer}=ui
    if(!solution||layer==='heat')return
    const trails=layer==='fluid'
    if(trails){
      swarm=createParticles(solution,current,parts)
      scene.add(swarm.group)
    }
    const traces=solution.lines
    for(const [i,{id,points}] of traces.entries()){
      const path=new T.CatmullRomCurve3(points.map(xyz)),len=path.getLength()
      if(len<6)continue
      const color=trails?0x8fcfff:fieldColors[kind(id,current)]
      const tube=new T.Mesh(new T.TubeGeometry(path,Math.min(90,Math.ceil(len/5)),trails?.67:1.12,5,false),
        new T.MeshBasicMaterial({color,transparent:true,opacity:trails?.15:.8,depthTest:true,depthWrite:false,toneMapped:false}))
      tube.renderOrder=6;lines.add(tube)
      if(trails)continue
      const arrow=new T.Mesh(new T.ConeGeometry(4.2,13,9),new T.MeshBasicMaterial({color,toneMapped:false,depthWrite:false}))
      arrow.renderOrder=8;lines.add(arrow)
      moving.push({id,arrow,path,len,f:(.36+i*.273)%1})
    }
  }
  const axisY=V(0,1,0)
  function update(state,settings){
    ui=settings
    current=state;sel=settings.sel;solo=settings.solo;spin=settings.spin;showFlow=settings.flow;measure=settings.dims;exploded=settings.spread
    for(const [k,g] of Object.entries(groups)){
      g.visible=solo?k===solo:current.on[k]
      g.position.copy(local[k]).addScaledVector(xyz(parts[k][3]),.001*exploded)
      if(k==='baffle')g.scale.z=widthOf(current.baffleWidth)/baffle.defaultWidth
      g.rotation.set(0,0,0)
      if(current.flip[k]&&parts[k][4]){
        const pivot=xyz(parts[k][4]).multiplyScalar(.001)
        const axis=parts[k][4][3]?'z':'x';g.rotation[axis]=Math.PI
        g.position.add(local[k].clone().sub(pivot).applyQuaternion(g.quaternion)).sub(local[k].clone().sub(pivot))
      }
    }
    shadow.visible=!solo&&!exploded&&current.on.frame
    for(const o of all){
      const k=o.userData.key
      o.material.emissive.setHex(k===sel&&!solo?0xf56b20:0)
      o.material.emissiveIntensity=.24
    }
    const geometryKey=JSON.stringify([current.on,current.flip,current.baffleWidth,solo,exploded])
    if(update.last!==geometryKey){r.shadowMap.needsUpdate=true;update.last=geometryKey}
    const flowKey=JSON.stringify([current,solo,showFlow,!!exploded,ui.layer])
    if(update.flow!==flowKey){rebuild();update.flow=flowKey}
    field.draw(ui.solution,ui);previousOverlay=''
    model.updateMatrixWorld(true);sync()
  }
  const ray=new T.Raycaster(),hint=$('#hint')
  function hit(e){
    const b=host.getBoundingClientRect()
    ray.setFromCamera(new T.Vector2((e.clientX-b.left)/W*2-1,1-(e.clientY-b.top)/H*2),cam)
    const found=ray.intersectObjects(all.filter(o=>groups[o.userData.key].visible),false)
    return (found.find(o=>!o.object.material.transparent)||found[0])?.object.userData.key
  }
  let hover=0
  host.addEventListener('pointerdown',e=>{pointer=[e.clientX,e.clientY];hint.style.display='none'})
  host.addEventListener('pointerup',e=>{
    if(pointer&&e.button===0&&Math.hypot(e.clientX-pointer[0],e.clientY-pointer[1])<4)pick(hit(e)||null)
    pointer=null
  })
  host.addEventListener('pointerleave',()=>{hint.style.display='none';clearTimeout(hover);pointer=null})
  host.addEventListener('pointermove',e=>{
    clearTimeout(hover);hint.style.display='none'
    if(e.buttons||e.pointerType==='touch')return
    hover=setTimeout(()=>{
      if(pointer)return
      const b=host.getBoundingClientRect()
      ray.setFromCamera(new T.Vector2((e.clientX-b.left)/W*2-1,1-(e.clientY-b.top)/H*2),cam)
      const value=field.probe(ray)
      const id=value?null:hit(e);if(!id&&!value)return
      hint.textContent=value||parts[id][0];hint.style.display='block'
      hint.style.left=Math.max(2,Math.min(W-hint.offsetWidth-6,e.clientX-b.left+16))+'px'
      hint.style.top=Math.max(2,e.clientY-b.top-34)+'px'
    },showFlow?55:175)
  })
  host.addEventListener('dblclick',e=>{const id=hit(e);if(id)pick(id,true)})
  const axes=$('#axes svg'),dim=$('#dims')
  function overlay(){
    const stamp=cam.matrixWorld.elements.join('/')+'/'+W+'/'+H
    if(stamp===previousOverlay)return
    previousOverlay=stamp
    annotate($('#thermoPoints'),ui.solution,cam,W,H,showFlow&&ui.labels&&!measure,ui.focusZone)
    const q=cam.quaternion.clone().invert()
    axes.innerHTML=[['X',0,'#de694f'],['Y',1,'#43a372'],['Z',2,'#5484cc']].map(([k,i,color])=>{
      const p=xyz([+(i===0),+(i===1),+(i===2)]).applyQuaternion(q)
      const x=41+29*p.x,y=42-29*p.y
      return {z:p.z,html:`<path d="M41 42L${x} ${y}" fill="none" stroke="${color}" stroke-width="2"/><circle cx="${x}" cy="${y}" r="9" fill="${color}"/><text x="${x}" y="${y+3.4}" font-size="10.5" font-family="Arial" text-anchor="middle" font-weight="600" fill="white">${k}</text>`}
    }).sort((a,b)=>a.z-b.z).map(a=>a.html).join('')+'<circle cx="41" cy="42" r="3.5" fill="#5c6878"/>'
    if(!measure){dim.innerHTML='';return}
    const b=solo?bounds():new T.Box3(V(0,0,-225),V(425,425,0)),{x:l,y:d,z:f}=b.min,{x:h,y:u,z:g}=b.max
    const project=p=>{p.project(cam);return [(1+p.x)*W/2,(1-p.y)*H/2]}
    const mid=project(b.getCenter(V()))
    function mark(A,B,len){
      let [x,y]=project(A),[X,Y]=project(B)
      const w=Math.hypot(X-x,Y-y)
      if(w<44||!isFinite(w))return ''
      let vx=(y-Y)/w,vy=(X-x)/w
      if(vx*(x-mid[0])+vy*(y-mid[1])<0){vx=-vx;vy=-vy}
      const pt=(x,y,d)=>`${x+d*vx} ${y+d*vy}`,cx=(x+X)/2+vx*36,cy=(y+Y)/2+vy*36
      const a=(Math.atan2(Y-y,X-x)*180/Math.PI+270)%180-90
      return `<path d="M${pt(x,y,4)}L${pt(x,y,31)}M${pt(X,Y,4)}L${pt(X,Y,31)}M${pt(x,y,24)}L${pt(X,Y,24)}"/><text x="${cx}" y="${cy}" text-anchor="middle" dominant-baseline="middle" transform="rotate(${a} ${cx} ${cy})">${+len.toFixed(1)} mm</text>`
    }
    const z=cam.position.z>(f+g)/2?g:f,xx=cam.position.x>(l+h)/2?l:h
    dim.innerHTML=mark(V(l,d,z),V(h,d,z),h-l)+mark(V(xx,d,z),V(xx,u,z),u-d)+mark(V(l+h-xx,d,f),V(l+h-xx,d,g),g-f)
  }
  let last=0
  function paint(now){
    const dt=Math.min(.06,(now-last)/1000)
    last=now
    if(tween){
      const {t,start,target,a,b}=tween,u=Math.min(1,(now-t)/380),v=.5-.5*Math.cos(Math.PI*u)
      ctl.target.lerpVectors(start,target,v)
      const mix=k=>T.MathUtils.lerp(a[k],b[k],v)
      cam.position.setFromSphericalCoords(mix('radius'),mix('phi'),mix('theta')).add(ctl.target)
      if(u>=1)tween=null
      sync()
    }
    ctl.update()
    if(spin&&swarm){swarm.update(dt);sync()}
    if(spin)for(const [id,o] of Object.entries(rotors)){
      if(!groups[id].visible||!current.rpm[id])continue
      const [,,,,,d]=parts[id][4]
      o.rotation[parts[id][4][3]?'x':'y']+=dt*current.rpm[id]*.004*(d<0?-1:1);sync()
    }
    if(spin||dirty)for(const m of moving){
      if(spin)m.f=(m.f+dt*(current.rpm[m.id]??900)*.135/m.len)%1
      m.arrow.position.copy(m.path.getPointAt(m.f))
      m.arrow.quaternion.setFromUnitVectors(axisY,m.path.getTangentAt(m.f))
      sync()
    }
    if(dirty){
      cam.near=Math.max(.25,cam.position.distanceTo(ctl.target)*.047)
      cam.updateProjectionMatrix()
      if(shaded&&!showFlow)shaded(scene,cam);else r.render(scene,cam)
      overlay();dirty=false
    }
  }
  function loop(t){requestAnimationFrame(loop);if(!document.hidden&&current)paint(t)}
  loop(performance.now())
  return {fit,update,zoom,shot(){sync();paint(performance.now());return r.domElement.toDataURL()},focus(id){fit(null,false,id)},get name(){return view}}
}
