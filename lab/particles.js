import * as T from './three.js'
import {heatColor} from './palette.js'

// All integration and sampling uses Blender's millimetre coordinates. Build the
// trajectories once per solution, then move the tracers with just a GPU clock.
const norm = a => Math.hypot(a[0],a[1],a[2])
const gap = (a,b) => Math.hypot(a[0]-b[0],a[1]-b[1],a[2]-b[2])
const add = (p,d,s) => [p[0]+d[0]*s,p[1]+d[1]*s,p[2]+d[2]*s]
const inside = ([x,y,z]) => x>=0 && x<=425 && y>=0 && y<=225 && z>=0 && z<=425
const frac = v => v-Math.floor(v)
const bin = ([x,y,z]) => (x/27|0)+32*(y/27|0)+512*(z/27|0)
function halton(i,base){
  let f=1, x=0
  while(i){f/=base;x+=f*(i%base);i=Math.floor(i/base)}
  return x
}

// Midpoint integration follows local motion away from the fan axes too,
// including cross-flow at vents and air curling around the heat sinks.
function walk(seed,sign,solution){
  const points=[]
  let p=seed
  for(let i=0; i<38; i++){
    const a=solution.velocity(p), speed=norm(a)
    if(!(speed>.012))break
    const middle=add(p,a,sign*2.7/speed)
    if(!inside(middle)||solution.sample(middle)==null)break
    const b=solution.velocity(middle), s=norm(b)
    if(!(s>.012))break
    const q=add(p,b,sign*5.4/s)
    if(!inside(q)||solution.sample(q)==null||solution.intersects(p,q))break
    if(i>6 && gap(q,points[i-6])<11)break
    if(i>10 && gap(q,seed)<5.5)break
    points.push(q)
    p=q
  }
  return points
}

function trajectories(solution,state){
  const used=new Set(), routes=[]
  function put(points,id){
    for(const p of points)if(inside(p))used.add(bin(p))
    routes.push({points,id})
  }
  for(const line of solution.lines)if(line.points.length>=3)put(line.points,line.id)
  // A reproducible low-discrepancy subsample of the free volume. Skip cells
  // already occupied by a trajectory, so dense fan cores remain legible.
  const max=routes.length+46
  for(let i=1;i<=175 && routes.length<max;i++){
    const seed=[9+408*halton(i,2),9+176*halton(i,3),9+408*halton(i,5)]
    if(i<10 && state.on.gpu){
      seed[0]=32+185*halton(i,2)
      seed[1]=47+104*halton(i,3)
      seed[2]=i%2?196:128
    }
    if(used.has(bin(seed))||solution.sample(seed)==null||norm(solution.velocity(seed))<.035)continue
    const path=[...walk(seed,-1,solution).reverse(),seed,...walk(seed,1,solution)]
    if(path.length>=13)put(path,null)
  }
  return routes
}

const vertexShader= `
  attribute vec3 across;
  attribute vec4 wave;
  attribute vec3 tint;
  attribute float strength;
  uniform float clockTime;
  varying vec3 vTint;
  varying vec2 vUV;
  varying float vGain;
  void main(){
    vec4 mv = modelViewMatrix * vec4(position,1.);
    vec3 along = mat3(modelViewMatrix) * across;
    vec3 n = cross(mv.xyz,along);
    vec3 offset = n/max(length(n),.00001);
    // A narrow camera-facing strip with an approximately 3 px core at home.
    float width = clamp(-mv.z*.00245,1.3,5.3);
    mv.xyz += offset * wave.w * width;
    gl_Position = projectionMatrix*mv;
    vUV = vec2(wave.y*clockTime + wave.z - wave.x, wave.w);
    vTint = tint;
    vGain = strength;
  }
`
const fragmentShader= `
  varying vec3 vTint;
  varying vec2 vUV;
  varying float vGain;
  void main(){
    float t = fract(vUV.x);
    if(t>.39)discard;
    float tail = 1.-smoothstep(.045,.39,t);
    float head = smoothstep(.0,.036,t);
    float width = (.21+.79*tail)*(.38+.62*head);
    float side = abs(vUV.y)/width;
    float edge = 1.-smoothstep(.34,.98,side);
    float tip = (1.-smoothstep(.05,.129,t)) * (1.-smoothstep(.27,.69,side));
    float alpha = vGain*head*tail*(edge*.99+tip*.30);
    if(alpha < .012)discard;
    // Lift dark blues slightly so cold jets stay visible over a cold cut plane.
    vec3 rgb = vTint * (1.+.48*tip) + vec3(.43*tip)
             + vec3(.025,.10,.14) * (1.-vTint.r) * (.42+tail*.58);
    gl_FragColor = vec4(rgb,min(alpha,1.));
    #include <colorspace_fragment>
  }
`

export function createParticles(solution,state,parts){
  const group=new T.Group()
  group.name='Air tracers'
  const positions=[],tangents=[],waves=[],colors=[],gains=[],indices=[]
  const col=new T.Color()
  for(const [i,{points,id}] of trajectories(solution,state).entries()){
    const n=points.length, basic=id!=null
    const reference=basic?(state.rpm[id]??parts[id]?.[4]?.[6]??900)/1000:0
    let previousTemp=solution.ambient, lastSpeed=0, length=0, duration=0
    const path=points.map((p,j)=>{
      const air=inside(p)?solution.sample(p):null
      // Preserve exhaust temperature just outside the outlet. The unmodelled
      // upstream extension carries room air into an intake.
      if(Number.isFinite(air))previousTemp=air
      const speed=air==null?lastSpeed||reference:norm(solution.velocity(p))
      lastSpeed=speed
      // Slow the display and compress the speed range to keep small eddies
      // visible next to high-speed jets. Time is illustrative, not real time.
      const rate=16+137*Math.sqrt(Math.min(3.6,Math.max(speed,.075*reference)))
      if(j){
        const ds=gap(p,points[j-1])
        length+=ds
        duration+=ds/rate
      }
      return {dist:length,time:duration,temp:previousTemp}
    })
    if(!(duration>0) || length<18)continue
    const pulses=Math.max(1,length/((basic?89:113)*(1+.13*Math.sin(i*2.57))))
    const hz=pulses/duration, phase=frac(i*.618033989+.32)
    for(let j=0;j<n;j++){
      const p=points[j], before=points[Math.max(0,j-1)],after=points[Math.min(n-1,j+1)]
      const {dist,time,temp}=path[j]
      const gain=(basic?1:.74)*Math.min(1,dist/16,(length-dist)/19)
      col.setHex(heatColor(temp,solution))
      const k=gains.length
      for(const side of [-1,1]){
        positions.push(p[0],p[2],-p[1])
        tangents.push(after[0]-before[0],after[2]-before[2],before[1]-after[1])
        colors.push(col.r,col.g,col.b)
        waves.push(time*hz,hz,phase,side)
        gains.push(gain)
      }
      if(j)indices.push(k-2,k-1,k,k,k-1,k+1)
    }
  }
  const geometry=new T.BufferGeometry()
  geometry.setIndex(indices)
  for(const [name,data,size] of [['position',positions,3],['across',tangents,3],['wave',waves,4],['tint',colors,3],['strength',gains,1]])
    geometry.setAttribute(name,new T.Float32BufferAttribute(data,size))
  const clockTime={value:0}
  const material=new T.ShaderMaterial({
    uniforms:{clockTime},vertexShader,fragmentShader,side:T.DoubleSide,transparent:true,
    depthWrite:false,depthTest:true,toneMapped:false,forceSinglePass:true
  })
  if(indices.length){
    const swarm=new T.Mesh(geometry,material)
    swarm.renderOrder=12
    group.add(swarm)
  }
  return {
    group,
    update(dt){if(dt>0)clockTime.value+=dt},
    dispose(){group.removeFromParent();group.clear();material.dispose();geometry.dispose()}
  }
}
