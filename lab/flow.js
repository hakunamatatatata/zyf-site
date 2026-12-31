// Reduced-order airflow / steady heat estimates. Positions in Blender mm,
// velocities in m/s. All flow, mixing and cooler coefficients are assumptions.
// Neither calibrated CFD nor motherboard telemetry.
import {insideBaffle,crossesBaffle,widthOf} from './baffle.js?v=baffle-v1'
const step = 12.5, X = 34, Y = 18, Z = 34, row = X+2, slab = row*(Y+2)
const N = slab*(Z+2), stride = [1,row,slab], size = [425,225,425]
const grid = () => new Float32Array(N)
const field = () => [grid(),grid(),grid()]
const clamp = (v,lo,hi) => Math.max(lo, Math.min(v,hi))
const shift = (p,d,t) => [p[0]+t*d[0],p[1]+t*d[1],p[2]+t*d[2]]

const value=(x,def,lo,hi)=>clamp(Number.isFinite(x)?x:def,lo,hi)
const metres=step/1000, area=metres*metres
const cpAir=1.18*1006 // volume heat capacity J/(m³ K) at room conditions
const coordinate=q=>[(q%row-.5)*step,(((q/row)|0)%(Y+2)-.5)*step,(((q/slab)|0)-.5)*step]
const inside=([x,y,z])=>x>=0&&x<=425&&y>=0&&y<=225&&z>=0&&z<=425
const cell=([x,y,z])=>1+Math.min(X-1,x/step|0)+row*(1+Math.min(Y-1,y/step|0))+slab*(1+Math.min(Z-1,z/step|0))

export function trace(state, parts) {return solve(state,parts).lines}
export function solve(state, parts) {
  const on = id => !!state.on[id]
  const separated=on('baffle'),blocked=[new Uint8Array(N),new Uint8Array(N),new Uint8Array(N)]
  const baffleWidth=widthOf(state.baffleWidth)
  const intersects=(a,b)=>separated&&crossesBaffle(a,b,baffleWidth)
  let baffleFaces=0
  const settings=state.thermal||{}
  const ambient=value(settings.ambient,22,-10,55), warnings=[]
  const fins=on('tower'), atx=on('board'), power=on('psu'), card=on('gpu')
  const cpuW=on('cpu')&&fins ? value(settings.cpu,125,0,400) : 0
  const gpuW=card&&on('gpuCable') ? value(settings.gpu,180,0,600) : 0
  const boardW=atx ? value(settings.board,25,0,120) : 0
  const psuW=power ? (cpuW+gpuW+boardW)*(1/.92-1) : 0
  const totalWatts=cpuW+gpuW+boardW+psuW
  if(power&&on('top3')&&!state.flip?.top3&&(state.rpm?.top3??850)>0)
    warnings.push('顶部前扇向下送风，与电源顶部向上排气相向。可对比「下进上出」，观察电源热气是否回流。')
  if(card&&!on('gpuCable'))warnings.push('显卡供电线已拆下，显卡热负载已暂停。')
  if (on('cpu')&&!fins) warnings.push('双塔已拆下，CPU 热负荷与温度估算已停用。')
  const motors = []
  for (const [id,data] of Object.entries(parts)) {
    if (!on(id) || !data[4] || data[2] !== 'Fan') continue
    const [x,y,z,a,b,c,nominal] = data[4]
    const rpm = value(state.rpm?.[id],nominal,0,4000)
    const dir = state.flip?.[id] ? -1 : 1
    const radius = id === 'centerFan' ? 68 : 58
    const axis = a ? 0 : 2
    motors.push({id,center:[x,y,z],axis,dir:[a*dir,b*dir,c*dir],radius,
      drive: rpm/1000 * radius/58 * 2.55, internal: id==='centerFan' || id==='frontFan'})
  }

  // Each face belongs to the cell on its negative side. The one-cell halo
  // carries room pressure. A sealed boundary has zero normal conductance.
  const open = field(), v = field(), drag = field()
  const rhs = grid(), p = grid(), scale = grid()
  const solid = new Uint8Array(N)
  const air = new Int32Array(X*Y*Z)
  let count=0
  const vent = id => (on(id) ? .49 : 1)*(on(id+'Filter') ? .46 : 1)
  const bottom = vent('base'), top = vent('top'), front = vent('front')
  const wall = on('glass') ? 0 : 1, back = on('side') ? 0 : 1
  const frame=on('frame'), bracket=on('bracket')
  for (let k=1; k<=Z; k++) for (let j=1; j<=Y; j++) for (let i=1; i<=X; i++) {
    const q=i+row*j+slab*k, x=(i-.5)*step, y=(j-.5)*step, z=(k-.5)*step
    // Envelopes include the backplane cutouts, I/O cover and DIMM sticks.
    if ((power && x>318 && x<409 && y>34 && y<188 && z>211 && z<366) ||
        (card && x>8 && x<216 && y>61 && y<181 && z>144 && z<184) ||
        (atx && x<255 && y>178 && y<195 && z>51 && z<358) ||
        (atx && x<55 && y>142 && y<184 && z>205 && z<340) ||
        (frame && x<310 && y>190 && y<200 && z>35 && z<378 && !(x>247 && z>196 && z<338)) ||
        (fins && x>87 && x<145 && y>160 && y<182 && z>241 && z<292) ||
        (y>142 && y<182 && z>202 && z<343 && ((on('ramA') && Math.abs(x-182)<6.25) ||
          (on('ramB') && Math.abs(x-202)<6.25))) ||
        (bracket && x>314 && x<414 && y>26 && y<192 && z>364 && z<378) ||
        (on('io') && x>359 && x<386 && z>398 && y>39 && y<186)) {
      solid[q]=1
      continue
    }
    air[count++]=q
    let dx=1,dy=1,dz=1
    if (fins && ((x>47 && x<99)||(x>129 && x<181)) && y>18 && y<134 && z>196 && z<338) {
      dx=.65; dy=.035; dz=.33
    }
    if (bracket && Math.abs(x-315)<6.3 && y>36 && y<188 && z>250 && z<370) dx*=.31
    if (frame && y>190 && y<200) dy*=.22
    for (const m of motors) {
      const a=x-m.center[0], b=y-m.center[1], c=z-m.center[2]
      const d = m.axis===0 ? a : c
      if (Math.abs(d)>13.5) continue
      const r2 = (m.axis===0 ? c*c : a*a) + b*b
      const R=m.radius
      if (r2>R*R*1.93) continue
      const loss = r2>R*R || r2<18*18 ? .055 : (m.drive ? .93 : .35)
      dx*=m.axis===0 ? loss : .24
      dy*=.24
      dz*=m.axis===2 ? loss : .24
    }
    drag[0][q]=dx; drag[1][q]=dy; drag[2][q]=dz
    // Face conductance where the air volume meets the outside world.
    if (i===1) {
      const slot = Math.round((178-z)/20.32)+1
      open[0][q-1]=!frame ? 1 :
        z>203 && z<360 && y<140 ? .63 :
        slot>=1 && slot<=7 && y>53 && y<183 ? (on('slot'+slot) ? .29 : 1) : .035
    }
    if (i===X) open[0][q]=front
    if (j===1) open[1][q-row]=wall
    if (j===Y) open[1][q]=back
    if (k===1) open[2][q-slab]=bottom
    if (k===Z) open[2][q]=top
  }

  for (let n=0; n<count; n++) {
    const q=air[n]
    for (let a=0;a<3;a++) {
      const u=drag[a][q], w=drag[a][q+stride[a]]
      if (w) open[a][q]=2*u*w/(u+w)
      if(separated&&w){
        const start=coordinate(q),end=[...start];end[a]+=step
        if(crossesBaffle(start,end,baffleWidth)){
          blocked[a][q]=1;open[a][q]=0;baffleFaces++
        }
      }
    }
  }
  // Put most of the applied momentum in an annulus on the fan disk.
  // Downstream momentum spreads gradually, upstream suction is shorter.
  for (const {drive,axis,center,dir,radius,internal} of motors) {
    if (!drive) continue
    const speed = dir[axis]*drive
    const f=v[axis], g=open[axis], offset=stride[axis]
    for (let n=0; n<count; n++) {
      const q=air[n]
      const x=(q%row-.5)*step-center[0], y=(((q/row)|0)%(Y+2)-.5)*step-center[1]
      const z=(((q/slab)|0)-.5)*step-center[2]
      const a = axis===0 ? x : z, b = axis===0 ? z : x
      const d = (a+step*.5)*dir[axis]
      if (d < -98 || d > (internal ? 168 : 285)) continue
      const r2 = b*b+y*y, width = radius*.9+.13*Math.abs(d)
      if (r2>3.0*width*width) continue
      const profile = Math.exp(-1.05*(r2/(width*width))**2) *
        (1-.87*Math.exp(-r2/390-d*d/1450))
      const decay = d<0 ? 38 : internal ? 76 : 118
      const amp = speed*profile*Math.exp(-Math.abs(d)/decay)
      f[q] += (g[q]>.13 ? Math.sqrt(g[q]) : g[q])*amp
      if ((axis===0 ? q%row : (q/slab)|0)===1)
        f[q-offset] += Math.sqrt(g[q-offset])*amp
    }
  }

  // An installed GPU transfers air through a nonlocal duct. Extract from
  // the two fan annuli below the solid card, return the same mass, its inlet
  // enthalpy and GPU heat along the shroud edges. No imaginary CPU intake duct.
  const gpuSink=[],gpuJet=[],psuSink=[],psuJet=[]
  const gpuFlow=gpuW ? .016*Math.sqrt(gpuW/180) : 0 // assumed auto fan curve, m³/s
  const psuFlow=psuW ? .0038*Math.sqrt(psuW/15) : 0
  const supply=grid()
  const [u,w,h]=v, [gx,gy,gz]=open
  const cpuRise=.46*Math.cbrt(cpuW/125),gpuRise=.32*Math.cbrt(gpuW/160),mbRise=.13*Math.cbrt(boardW/25)
  for(let n=0;n<count;n++) {
    const q=air[n], x=(q%row-.5)*step,y=(((q/row)|0)%(Y+2)-.5)*step,z=(((q/slab)|0)-.5)*step
    if(card){
      const r2=Math.min((x-60)**2,(x-161)**2)+(y-121)**2
      if(z>130&&z<144&&r2>13**2&&r2<44**2)gpuSink.push(q)
      if((z>148&&z<188&&x>20&&x<210&&y>47&&y<61) ||
          (z>186&&z<199&&x>20&&x<216&&y>145&&y<177) ||
          (z>148&&z<188&&x>216&&x<231&&y>62&&y<172))gpuJet.push(q)
    }
    if(power) {
      if(x>408&&y>42&&y<182&&z>222&&z<354)psuSink.push(q)
      if(x>317&&x<407&&y>35&&y<183&&z>374&&z<398)psuJet.push(q)
    }
    // Weak buoyant source plumes. Heat release gives a cube-root velocity
    // scale, not a fully coupled buoyancy / density solution.
    let up=0
    if(x>43&&x<190&&y>14&&y<150&&z>200)up+=cpuRise*Math.min(1,(425-z)/78)
    if(x<243&&z>155&&z<325&&y<175)up+=gpuRise*Math.min(1,(325-z)/120)
    if(x<250&&z>70&&z<360&&y>117&&y<180)up+=mbRise
    h[q]+=up*Math.sqrt(gz[q])
  }
  for(const q of gpuSink)supply[q]=-gpuFlow/(area*gpuSink.length)
  for(const q of gpuJet)supply[q]=gpuFlow/(area*gpuJet.length)
  for(const q of psuSink)supply[q]=-psuFlow/(area*psuSink.length)
  for(const q of psuJet)supply[q]=psuFlow/(area*psuJet.length)
  for(let a=0;a<3;a++)for(let q=0;q<N;q++)if(blocked[a][q])v[a][q]=0
  for (let n=0;n<count;n++) {
    const q=air[n]
    const sum=gx[q]+gx[q-1]+gy[q]+gy[q-row]+gz[q]+gz[q-slab]
    scale[q]=sum ? 1/sum : 0
    rhs[q]=u[q-1]-u[q]+w[q-row]-w[q]+h[q-slab]-h[q]+supply[q]
  }
  // Weighted Poisson pressure projection, forward over-relaxed sweeps.
  const forced=motors.some(m=>m.drive>0)||totalWatts>0
  for (let it=0;forced&&it<160;it++) {
    for (let n=0; n<count; n++) {
      const q=air[n]
      const avg=(rhs[q]+gx[q]*p[q+1]+gx[q-1]*p[q-1]+
        gy[q]*p[q+row]+gy[q-row]*p[q-row]+gz[q]*p[q+slab]+gz[q-slab]*p[q-slab])*scale[q]
      p[q]+=1.82*(avg-p[q])
    }
  }
  for (let a=0;a<3;a++) {
    const f=v[a],g=open[a],s=stride[a]
    for (let q=0;q<N-s;q++) if (g[q]) f[q]+=g[q]*(p[q]-p[q+s])
  }

  function sample(f,x,y,z) {
    const i=x|0, j=y|0, k=z|0, q=i+j*row+k*slab
    x-=i; y-=j; z-=k
    return (1-z)*((1-y)*((1-x)*f[q]+x*f[q+1])+y*((1-x)*f[q+row]+x*f[q+row+1]))+
      z*((1-y)*((1-x)*f[q+slab]+x*f[q+slab+1])+y*((1-x)*f[q+slab+row]+x*f[q+slab+row+1]))
  }
  function velocity(pos) {
    if(!inside(pos)||solid[cell(pos)]||(separated&&insideBaffle(pos,baffleWidth))) return [0,0,0]
    let [x,y,z]=pos
    x=x/step+.5; y=y/step+.5; z=z/step+.5
    return [sample(u,x-.5,y,z),sample(w,x,y-.5,z),sample(h,x,y,z-.5)]
  }
  function march(seed,m,sign,limit) {
    const out=[]
    let pos=seed, vec=m.dir
    const ds=5.3
    for (let t=0; t<limit; t+=ds) {
      const axis=m.axis
      const outside=!m.internal && (m.center[axis]-size[axis]/2)*m.dir[axis]*sign>0
      const core=outside ? 1 : clamp((34-t)/21,0,1)
      const f=velocity(pos), speed=Math.hypot(...f)
      if (!core && speed<.012) break
      // Preserve the requested direction inside the duct, even when a much
      // faster neighboring fan would dominate the interpolated grid velocity.
      const a=core*core*(3-2*core)
      for (let i=0;i<3;i++) f[i]=f[i]*(1-a)+m.dir[i]*a*Math.max(speed,m.drive)
      const mag=Math.hypot(...f)
      if (mag<.001) break
      vec=[.29*vec[0]+.71*f[0]/mag,.29*vec[1]+.71*f[1]/mag,.29*vec[2]+.71*f[2]/mag]
      const next=shift(pos,vec,sign*ds)
      if (next.some((c,i)=>c<0 || c>size[i])) {
        const a=next.findIndex((c,i)=>c<0 || c>size[i])
        if ((a===1 && ((next[1]<0 && !wall)||(next[1]>225 && !back))) || Math.abs(vec[a])<.065) break
        const d=next[a]<0 ? -1 : 1
        out.push(next)
        // Carry the line a short distance into the ambient room, not through
        // the entire external domain. Ease it toward the vent normal.
        for (let j=1;j<=5;j++) {
          const tip=shift(next,vec,sign*j*(5-.57*j))
          tip[a]+=d*1.1*j*j
          out.push(tip)
        }
        break
      }
      const q=1+(next[0]/step|0)+row*(1+(next[1]/step|0))+slab*(1+(next[2]/step|0))
      if (solid[q]||intersects(pos,next)) break
      if (out.length>=10 && Math.hypot(...next.map((c,i)=>c-out[out.length-10][i]))<19) break
      pos=next; out.push(pos)
    }
    return out
  }

  const lines=[]
  for (const m of motors) {
    if (!m.drive) continue
    const exhaust = !m.internal && m.dir[m.axis]*(m.center[m.axis]-size[m.axis]/2)>0
    for (let i=0;i<6;i++) {
      const theta=(i+.21)*Math.PI/3 + (m.id==='frontFan' ? .45 : 0)
      const r=m.radius*((i&1) ? .74 : .63)
      const seed=[...m.center]
      seed[m.axis===0 ? 2 : 0]+=r*Math.cos(theta)
      seed[1]+=r*Math.sin(theta)
      const upstream=march(seed,m,-1,m.internal?92:exhaust?182:60)
      const downstream=march(seed,m,1,m.internal?115:exhaust?60:305)
      const points=[...upstream.reverse(),seed,...downstream]
      if (points.length>4) lines.push({id:m.id,points})
    }
  }
  // PSU has a front intake and a separate upper outlet. Neither polyline
  // crosses its solid body. The pressure and heat solve use the matched duct above.
  if(power&&psuFlow)for(const y of [69,111,153]){
    lines.push({id:'psuInlet',points:[[454,y,289],[437,y,289],[420,y,289],[410,y,289]]})
    lines.push({id:'psu',points:[[355,y,379],[355,y,392],[355,y,409],[355,y,429],[355,y,454]]})
  }
  return heat({air,count,solid,v,open,supply,ambient,gpuJet,gpuSink,gpuFlow,psuFlow,psuSink,psuJet,
    cpuW,gpuW,boardW,psuW,fins,card,atx,on,totalWatts,warnings,velocity,lines,motors,blocked,baffleFaces,baffleWidth,intersects,separated})
}
// Implicit upwind transport of ΔT = T - T_room in the same free cells as
// airflow. Internal conductances cancel in the total enthalpy balance. A
// zero-rise halo models incoming room air. Solid faces are insulated.
// The mixing floor approximates unresolved recirculation. Buoyancy uses
// source power as a proxy. Fan curves, throttling and radiation omitted.
function heat(input) {
  const {air,count,solid,v,open,supply,ambient,gpuJet,gpuSink,gpuFlow,psuFlow,psuSink,psuJet,
    cpuW,gpuW,boardW,psuW,fins,card,atx,on,totalWatts,warnings,velocity,lines,motors,blocked,baffleFaces,baffleWidth,intersects,separated}=input
  const [u,w,h]=v
  const speed=grid(),source=grid(),conduct=grid()
  const cpuCells=[],mbCells=[],vrmCells=[],ramCells=[],ssdCells=[],psuCells=psuJet
  let lengthwise=0,pass=0
  for(let n=0;n<count;n++) {
    const q=air[n], x=(q%row-.5)*step,y=(((q/row)|0)%(Y+2)-.5)*step,z=(((q/slab)|0)-.5)*step
    const vx=(u[q]+u[q-1])*.5, vy=(w[q]+w[q-row])*.5, vz=(h[q]+h[q-slab])*.5
    speed[q]=Math.sqrt(vx*vx+vy*vy+vz*vz)
    conduct[q]=(.60+1.05*Math.sqrt(speed[q]))*metres
    if(fins && ((x>47&&x<99)||(x>129&&x<181))&&y>18&&y<134&&z>196&&z<338) {
      cpuCells.push(q)
      lengthwise+=vx
      pass+=Math.abs(vx)
    }
    if(atx&&x>18&&x<250&&y>143&&y<178&&z>55&&z<355)mbCells.push(q)
    if(atx&&x>45&&x<169&&y>115&&y<175&&z>330&&z<356)vrmCells.push(q)
    if(atx&&y>126&&y<172&&z>208&&z<340&&
       ((on('ramA')&&Math.abs(x-182)<15)||(on('ramB')&&Math.abs(x-202)<15)))ramCells.push(q)
    if(atx&&on('ssd')&&x>55&&x<145&&y>147&&y<175&&z>186&&z<218)ssdCells.push(q)
  }
  // Weight the transfer across each isothermal heat spreader by local air
  // speed, instead of injecting all power into a point at the CPU die.
  function distribute(list,watts) {
    if(!watts||!list.length)return
    let sum=0
    for(const q of list)sum+=.25+Math.sqrt(speed[q])
    for(const q of list)source[q]+=watts*(.25+Math.sqrt(speed[q]))/sum
  }
  distribute(cpuCells,cpuW)
  for(const q of psuJet)source[q]+=psuW/psuJet.length
  let remainder=boardW
  for(const [cells,fraction] of [[vrmCells,.40],[ssdCells,.12],[ramCells,.22]]) {
    if(cells.length){distribute(cells,boardW*fraction);remainder-=boardW*fraction}
  }
  distribute(mbCells,remainder)
  for(const q of gpuJet)source[q]+=gpuW/gpuJet.length

  // Fin arrays are parallel flow channels. Through-flow is the average
  // absolute x flux across the 4 + 4 grid layers. Account for counterflow.
  const coherence=pass?Math.abs(lengthwise)/pass:0
  const cpuLps=pass/8*area*1000*(.45+.55*coherence)
  const direction=lengthwise>0?1:-1
  const upstream=[],downstream=[]
  for(let n=0;n<count;n++){
    const q=air[n], x=(q%row-.5)*step,y=(((q/row)|0)%(Y+2)-.5)*step,z=(((q/slab)|0)-.5)*step
    if(y<22||y>142||z<206||z>332)continue
    if(Math.abs(x-37.5)<6.3)(direction>0?upstream:downstream).push(q)
    if(Math.abs(x-212.5)<6.3)(direction>0?downstream:upstream).push(q)
  }

  const a=Array.from({length:6},grid), inv=grid(),loss=grid(),jet=grid(),psu=grid()
  let intake=0,through=0,leak=0
  for(let n=0;n<count;n++){
    const q=air[n]
    let diag=0
    for(let s=0;s<6;s++){
      const axis=s>>1, ds=stride[axis], pos=s&1
      const face=pos?q:q-ds, adj=pos?q+ds:q-ds
      if(blocked[axis][face])continue
      const g=open[axis][face], vin=v[axis][face]*(pos?-1:1)
      if(conduct[adj]) {
        const mix=.5*(conduct[adj]+conduct[q])*(.60+.40*Math.sqrt(g))
        a[s][q]=mix+Math.max(0,vin)*area*cpAir
        diag+=a[s][q]
      } else if(!solid[adj]) {
        // Vent and casing heat transfer (W/K), including small passive
        // exchange through perforations even when all motors are stopped.
        const wall=(3+24*g)*area
        leak+=wall;diag+=wall+Math.max(0,vin)*area*cpAir
        loss[q]+=wall+Math.max(0,-vin)*area*cpAir
        intake+=Math.max(0,vin)*area
        through+=Math.max(0,-vin)*area
      }
    }
    if(supply[q]>0){diag+=supply[q]*area*cpAir}
    inv[q]=diag>0?1/diag:0
  }
  const [xm,xp,ym,yp,zm,zp]=a
  for(const q of psuJet)psu[q]=supply[q]*area*cpAir
  for(const q of gpuJet)jet[q]=supply[q]*area*cpAir
  const T=grid(), seed=totalWatts/(leak+cpAir*intake)
  for(let n=0;n<count;n++)T[air[n]]=seed
  function average(list,axis=false) {
    let sum=0,weight=0
    for(const q of list) {
      const mass=axis ? .025+Math.max(0,direction*(u[q]+u[q-1])*.5) : 1
      sum+=mass*T[q];weight+=mass
    }
    return weight?sum/weight:0
  }
  let sweeps=0, residual=0
  const forcedVent=intake>.004
  const relax=forcedVent?1.05:1.18
  const tolerance=.0015*Math.min(1,totalWatts/50)
  let maxSweeps=forcedVent?128:300
  for(let it=0;totalWatts&&it<maxSweeps;it++) {
    const s=(it&1)?-1:1
    const inlet=average(gpuSink),external=average(psuSink)
    let delta=0
    for(let n=s===1?0:count-1;n>=0&&n<count;n+=s){
      const q=air[n]
      const t=(source[q]+jet[q]*inlet+psu[q]*external+xm[q]*T[q-1]+xp[q]*T[q+1]+ym[q]*T[q-row]+yp[q]*T[q+row]+zm[q]*T[q-slab]+zp[q]*T[q+slab])*inv[q]
      const change=(t-T[q])*relax
      if (Math.abs(change)>delta)delta=Math.abs(change)
      T[q]=Math.max(0,T[q]+change)
    }
    sweeps=it+1;residual=delta
    if(delta<tolerance)break
    // Let slow pockets settle further only when the total energy balance
    // is still poor. This keeps interactive edits responsive at normal loads.
    if(it===127 && maxSweeps===128){
      let released=0
      for(let n=0;n<count;n++)released+=loss[air[n]]*T[air[n]]
      if(Math.abs(released-totalWatts)>.012*totalWatts)maxSweeps=256
    }
  }

  // Return a solid-aware trilinear interpolant in °C. Never blend through a
  // solid or silently substitute the nearby room temperature for a boundary.
  function sample(pos) {
    if(!inside(pos)||solid[cell(pos)]||(separated&&insideBaffle(pos,baffleWidth)))return null
    const x=pos[0]/step+.5, y=pos[1]/step+.5, z=pos[2]/step+.5
    const i=x|0,j=y|0,k=z|0, q=i+row*j+slab*k
    let sum=0,norm=0
    for(let dk=0;dk<2;dk++)for(let dj=0;dj<2;dj++)for(let di=0;di<2;di++){
      const index=q+di+dj*row+dk*slab
      if(!conduct[index]||intersects(pos,coordinate(index)))continue
      const wt=(1-Math.abs(x-i-di))*(1-Math.abs(y-j-dj))*(1-Math.abs(z-k-dk))
      sum+=T[index]*wt;norm+=wt
    }
    return ambient+(norm?sum/norm:T[cell(pos)])
  }
  let mean=0,lostWatts=0,hottest=air[0]
  const sorted=new Float32Array(count)
  for(let n=0;n<count;n++){
    const q=air[n]
    mean+=T[q];lostWatts+=T[q]*loss[q];sorted[n]=T[q]
    if(T[q]>T[hottest])hottest=q
  }
  sorted.sort()
  const airMean=ambient+mean/count,airP95=ambient+sorted[Math.floor(count*.95)],airMax=ambient+T[hottest]
  const hotspot=coordinate(hottest)
  const cpuInlet=fins&&on('cpu')?ambient+average(upstream,true):null
  const cpuOutlet=cpuInlet==null?null:ambient+average(downstream,true)
  const gpuInlet=card?ambient+average(gpuSink):null
  const gpuOutlet=card?ambient+average(gpuJet):null
  const psuInlet=on('psu')?ambient+average(psuSink):null
  const psuOutlet=on('psu')?ambient+average(psuJet):null
  // Lumped junction-to-intake resistances in K/W. Heuristic design points,
  // not vendor values. No hard-coded correction for a particular fan preset.
  const cpuR=.143+.145*Math.pow(12/Math.max(1,cpuLps),.56)
  const gpuR=.108+.134*Math.pow(.016/Math.max(.002,gpuFlow),.5)
  const cpuTemp=cpuInlet==null?null:cpuInlet+cpuW*cpuR
  const gpuTemp=gpuInlet==null?null:gpuInlet+gpuW*gpuR
  const zones=[]
  function zone(id,label,pos,temp=sample(pos)){
    if(temp!=null)zones.push({id,label,pos,temp})
  }
  zone('bottom','底部',[210,104,60])
  zone('front','前部',[365,102,116])
  zone('top','顶部',[202,100,365])
  zone('rear','后部',[31,87,271])
  if(cpuInlet!=null) {
    zone('cpuInlet','双塔进风',[direction>0?38:213,88,267],cpuInlet)
    zone('cpuOutlet','双塔出风',[direction>0?213:38,88,267],cpuOutlet)
  }
  if(ramCells.length)zone('ram','内存区',[191,133,258],ambient+average(ramCells))
  if(vrmCells.length)zone('vrm','供电区',[110,139,343],ambient+average(vrmCells))
  if(ssdCells.length)zone('ssd','M.2 区',[100,157,204],ambient+average(ssdCells))
  if(psuCells.length){
    zone('psuInlet','电源前部进气',[418,111,289],psuInlet)
    zone('psu','电源顶部出气',[355,111,382],psuOutlet)
  }
  if(card){
    zone('gpuInlet','显卡进风',[116,103,136],gpuInlet)
    zone('gpuOutlet','显卡出风',[116,47,163],gpuOutlet)
  }
  const heatError=totalWatts?Math.abs(lostWatts-totalWatts)/totalWatts:0
  const flowError=Math.abs(intake-through)/Math.max(.001,intake,through)
  if(!motors.some(m=>m.drive>0)&&totalWatts)warnings.push('所有可调风扇停转，低风量估算误差较大。')
  const extrapolated=cpuTemp>110||gpuTemp>110||airMax>95
  if(extrapolated)warnings.push('估算超出常规范围，模型未考虑硬件降频或停机。')
  if(heatError>.055||flowError>.05)warnings.push('当前配置收支误差偏大，请仅作趋势参考。')
  return {lines,ambient,airMean,airP95,airMax,hotspot,cpuTemp,gpuTemp,cpuInlet,cpuOutlet,gpuInlet,gpuOutlet,psuInlet,psuOutlet,zones,sample,velocity,intersects,
    totalWatts,throughLps:through*1000,intakeLps:intake*1000,cpuLps,warnings,
    diagnostics:{flowError,heatError,lostWatts,residual,sweeps,coherence,cpuR,gpuR,cpuW,gpuW,psuW,boardW,gpuFlow,psuFlow,baffleFaces,baffleWidth,gasCells:count,extrapolated}}
}
