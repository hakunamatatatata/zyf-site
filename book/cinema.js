import * as T from './three.js';

export const pauseAt = 115 / 30, duration = 258 / 30;
const clamp = v => Math.min(1, Math.max(0, v));
function smooth(a,b,t) {
  const k=clamp((t-a)/(b-a));
  return k*k*(3-2*k);
}
function glowMap() {
  const c=document.createElement('canvas');
  c.width=c.height=256;
  const ctx=c.getContext('2d'), g=ctx.createRadialGradient(128,128,0,128,128,128);
  for (const [k,alpha] of [[0,1],[.35,.74],[.5,.42],[.7,.144],[1,0]]) {
    g.addColorStop(k,'rgba(255,255,255,'+alpha+')');
  }
  ctx.fillStyle=g;
  ctx.fillRect(0,0,256,256);
  return new T.CanvasTexture(c);
}
export async function modelData(progress) {
  let done=0;
  const files=await Promise.all([0,1,2].map(async i=>{
    const res=await fetch('./scene-'+i+'.txt?v=hand7');
    if(!res.ok)throw Error('场景资源未加载');
    const data=await res.text();
    progress(++done/4);
    if(Uint8Array.fromBase64)return Uint8Array.fromBase64(data);
    const raw=atob(data), part=new Uint8Array(raw.length);
    for(let j=0;j<raw.length;j++)part[j]=raw.charCodeAt(j);
    return part;
  }));
  const stream=new Blob(files).stream().pipeThrough(new DecompressionStream('gzip'));
  const bytes=await new Response(stream).arrayBuffer();
  return new T.GLTFLoader().parseAsync(bytes,'./');
}

export function project(canvas, gltf, timber) {
  const renderer=new T.WebGLRenderer({canvas, antialias:true, alpha:false, powerPreference:'high-performance'});
  renderer.shadowMap.enabled=true;
  renderer.shadowMap.type=T.PCFSoftShadowMap;
  const scene=gltf.scene;
  scene.background=new T.Color(0x090808);
  const cam=scene.getObjectByName('Dolly');
  const volume=scene.getObjectByName('LightVolume');
  const desk=scene.getObjectByName('Desktop');
  const shelves=scene.getObjectByName('Library');
  const hand=scene.getObjectByName('HandGrip');
  const footprint=document.querySelector('#spread-size');
  const printed=[];
  const wood=new T.CanvasTexture(timber);
  wood.colorSpace=T.SRGBColorSpace;
  wood.anisotropy=Math.min(4,renderer.capabilities.getMaxAnisotropy());
  wood.wrapS=wood.wrapT=T.RepeatWrapping;
  scene.traverse(o=>{
    if(!o.isMesh)return;
    const m=o.material;
    o.castShadow=true;
    o.receiveShadow=true;
    if (m.name==='WritingDesk') {
      const pos=o.geometry.attributes.position;
      const uv=o.geometry.attributes.uv;
      for(let i=0;i<pos.count;i++)uv.setXY(i,.5+pos.getX(i)/11,.5-pos.getZ(i)/7);
      m.map=wood; m.color.set(0xaa917d);m.roughness=.82;
      o.castShadow=false;
    } else if(m.name.startsWith('Walnut')) {
      m.map=wood; m.color.set(0x98847b);m.roughness=.72;
    } else if(m.name.startsWith('Printed')) {
      m.map.anisotropy=4;
      o.material=new T.MeshBasicMaterial({map:m.map, polygonOffset:true,polygonOffsetFactor:-2});
      o.castShadow=false;
      printed.push(o.material);
    } else if (m.name==='SoftLeaf'||m.name==='IvoryLeather') {
      m.emissive.set(0xfff4dc);m.emissiveIntensity=.69;
      m.color.set(0xa99d8d);
      if(o.name==='PageEdges')o.castShadow=false;
    } else if (m.name.startsWith('Hand')) {
      // Opacity travels with the forearm through the baked poses.
      // Draw after the book halo, keeping the fingers depth-tested.
      o.renderOrder=1;
      m.transparent=true;
      m.depthWrite=true;
      m.alphaTest=.002;
      m.color.set(0xe4e1df);
      m.roughness=.53;
      m.side=0;
      // Match the fade in the spotlight's depth pass. Stable coverage in
      // shadow-map space lets the existing PCF filter soften the penumbra.
      o.customDepthMaterial=new T.ShaderMaterial({
        vertexColors:true,
        vertexShader:`
          #include <common>
          #include <morphtarget_pars_vertex>
          varying float coverage;
          void main() {
            coverage=color.a;
            #include <begin_vertex>
            #include <morphtarget_vertex>
            #include <project_vertex>
          }`,
        fragmentShader:`
          #include <packing>
          varying float coverage;
          void main() {
            float noise=fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
            if(coverage<=noise) discard;
            gl_FragColor=packDepthToRGBA(gl_FragCoord.z);
          }`
      });
      m.onBeforeCompile=shader=>{
        // Local joint coordinates bend with the fingers. Filter the fine
        // creases out when the hand occupies only a few pixels on screen.
        const folds='varying vec2 jointUV;\n';
        shader.vertexShader=folds+shader.vertexShader.replace('#include <begin_vertex>',`
          #include <begin_vertex>
          jointUV=vec2(uv.x,1.-uv.y);
        `);
        shader.fragmentShader=folds+shader.fragmentShader.replace('#include <roughnessmap_fragment>',`
          #include <roughnessmap_fragment>
          float nail=smoothstep(.77,.865,vColor.r);
          roughnessFactor -= .26*nail;
        `).replace('#include <opaque_fragment>',`
          vec3 eye=normalize(vViewPosition);
          float edge=1.0-max(0.0,dot(normal,eye));
          float wrap=smoothstep(-.6,1.,dot(normal,vec3(.36,.83,.42)));
          float bounce=.045+.165*wrap+.204*edge*edge;
          outgoingLight+=diffuseColor.rgb*vec3(1.,.89,.84)*bounce;
          float shine=max(0.,dot(normal,normalize(eye+vec3(.53,.79,.31))));
          outgoingLight+=vec3(1.,.91,.85)*(.038*pow(shine,12.)+.26*nail*pow(shine,50.));
          // A slightly cooler, translucent nail plate over the warm pad.
          outgoingLight=mix(outgoingLight,outgoingLight*vec3(.88,.93,1.07)+vec3(.029,.019,.018),nail);
          float t=jointUV.y;
          float u=jointUV.x+.052*t*t-.022*t;
          float d=fract(u+.5)-.5;
          float fine=1.-smoothstep(.045,.17,fwidth(u));
          float band=1.-smoothstep(.012,.104,abs(d));
          float crease=1.-smoothstep(.002,.026,min(abs(d-.024),abs(d+.042+.02*t)));
          outgoingLight*=1.-vec3(.65,.94,1.)*(.10*band+.164*fine*crease)*(1.-smoothstep(.35,.93,abs(t)));
          // A soft shoulder preserves the skin and nail colour right next
          // to the luminous paper, even as the page light turns toward us.
          float peak=max(outgoingLight.r,max(outgoingLight.g,outgoingLight.b));
          float excess=max(peak-.32,0.);
          outgoingLight*=(peak-excess+excess/(1.+1.77*excess))/max(.001,peak);
          #include <opaque_fragment>
        `);
      };
    } else if(m.name.startsWith('Library')) {
      // Static lettering and gilt lines can receive the book's shadow
      // without redrawing thousands of tiny details into the depth map.
      if(['LibraryBindings','LibraryGilt','LibraryPaper'].includes(m.name))o.castShadow=false;
      m.roughness=Math.max(.52,m.roughness);
      if (m.name==='LibraryPlaque') m.color.set(0xb6b2ab);
    }
  });
  const mixer=new T.AnimationMixer(scene);
  const clip=mixer.clipAction(gltf.animations[0]);
  clip.setLoop(T.LoopOnce,1);clip.clampWhenFinished=true;clip.play();
  const fill=new T.AmbientLight(0xc5d1e6,.115);
  const rim=new T.DirectionalLight(0xeedaff,.13);
  rim.position.set(3,2,5);
  const key=new T.SpotLight(0xffedde,15,19,.86,.85,2);
  key.position.set(1.5,4.32,4.2); key.target.position.set(.42,0,.48);
  key.castShadow=true; key.shadow.mapSize.set(1024,1024);
  key.shadow.bias=-.00038;key.shadow.normalBias=.012;
  key.shadow.camera.near=.5;key.shadow.camera.far=18;
  scene.add(fill,rim,key,key.target);
  const emission=new T.PointLight(0xfff2df,2.3,6,1.8);
  const bounced=new T.PointLight(0xffedcc,2,6,1.7);
  emission.position.set(.38,-.61,.48);
  bounced.position.set(1.15,-1.67,-.57);
  volume.add(emission,bounced);
  const haze=glowMap();
  const veil=[];
  // Luminous paper throws soft light out along its edges.
  for(const [x,y,z,w,h,opacity] of [[1.1,-1.67,-.21,5.4,6.75,.54],[1.08,-1.69,.21,4.85,5.93,.14],
     [.67,-.16,0,3.4,2.24,.27],[1.18,-3.13,0,3.2,2.12,.31],[.01,-1.6,0,1.52,4.56,.31]]) {
    const m=new T.SpriteMaterial({map:haze,transparent:true,opacity,color:0xfff8ee,
      blending:T.AdditiveBlending,depthWrite:false});
    const sprite=new T.Sprite(m);
    sprite.position.set(x,y,z);
    sprite.scale.set(w,h,1); volume.add(sprite);veil.push([sprite,opacity]);
  }
  const dustGeo=new T.BufferGeometry(), positions=[];
  for(let i=0;i<160;i++)positions.push((Math.random()-.5)*12,Math.random()*7-3,Math.random()*4+.2);
  dustGeo.setAttribute('position',new T.Float32BufferAttribute(positions,3));
  const motes=new T.Points(dustGeo,new T.PointsMaterial({size:.018,opacity:.42,map:haze,color:0xffdda4,
    transparent:true,depthWrite:false,blending:T.AdditiveBlending}));
  scene.add(motes);
  let ratio,spreadHeight,rise,fullDpr,lastFrame=0,previousTime=-1,late=0,frames=0;
  let quality=1;
  function resize(){
    const w=canvas.clientWidth||innerWidth, h=canvas.clientHeight||innerHeight;
    ratio=w/h; cam.aspect=ratio;
    // Measure the same CSS rule as the reader, even while it is hidden.
    const box=footprint?.getBoundingClientRect();
    spreadHeight=(box?.width||Math.min(w*.87,h*1.46))*9/(16*h);
    rise=(box?.height||5)/h;
    fullDpr=Math.min(devicePixelRatio,2,Math.sqrt(2450000/(w*h)));
    renderer.setPixelRatio(fullDpr);
    renderer.setSize(w,h,false);
    lastFrame=0;
    late=frames=0;
  }
  resize();
  function render(t) {
    // On sustained frame drops only, lower the moving image resolution
    // once. Always restore the full-size cover for the pause and reader.
    const now=performance.now();
    if(quality===1 && lastFrame && t>previousTime && now-lastFrame<160 && !document.hidden){
      if(now-lastFrame>32)late++;
      if(++frames===12){
        if(late>=3)quality=.8;
        late=frames=0;
      }
    }
    previousTime=t;
    lastFrame=now;
    const dpr=fullDpr*(t===pauseAt?1:quality);
    if(renderer.getPixelRatio()!==dpr)renderer.setPixelRatio(dpr);
    mixer.setTime(Math.min(t,duration-.0001));
    const movement=smooth(4.45,6.73,t);
    const binding=smooth(2.20,3.60,t);
    const bloom=smooth(7.53,8.53,t);
    const settle=smooth(7.39,8.22,t);
    const portrait=clamp((1.17-ratio)*1.95);
    // A level dolly moves above the spine. As the inside cover turns
    // towards the desk, the illuminated spread takes on the reader's 16:9.
    const lens=Math.max(.3266,(.271+.045*movement)/ratio);
    const target=1.65/(spreadHeight*(cam.position.y+2.062));
    // Allow headroom for the outer edge as it arcs towards the lens.
    const sweep=smooth(6.86,7.47,t)*(1-smooth(7.51,8.14,t));
    const tangent=lens+(target-lens)*settle+.046*sweep*(1-portrait);
    cam.fov=2*Math.atan(tangent)*180/Math.PI;
    volume.scale.x=1+((3.30*16/9)/4.438-1)*smooth(7.29,8.20,t);
    hand.visible=t<7.55;
    // Extend the table behind the book as the camera rises. Tall displays
    // need more grain above the spine than the original set provides.
    const travel=smooth(5.67,7.1,t);
    const apron=Math.max(0,1.65/spreadHeight-3.04,5.2*portrait)*travel;
    desk.scale.z=1+apron/4.95;
    desk.scale.x=1+Math.max(0,1.65*ratio/spreadHeight-7.5)/9*travel;
    shelves.position.z=-apron*1.45;
    shelves.visible=t<7.1;
    // Reframe on narrow displays without changing the keyframed lens path.
    // Keep the leading wrist as well as the title in frame on phones.
    // Follow the initial pull left, then settle as the cover squares up.
    const pull=smooth(2.21,2.91,t)*(1-smooth(3.04,3.72,t));
    const shift=(.28-.41*pull+.057*binding)*portrait*(1-movement);
    cam.setViewOffset(canvas.width,canvas.height,shift*canvas.width/(2*tangent*ratio*10),
                      (rise*settle-.03*portrait*(1-settle))*canvas.height,canvas.width,canvas.height);
    motes.position.y=.14*t;
    motes.rotation.z=.024*t;
    motes.material.opacity=.42*(1-movement);
    motes.visible=movement<1;
    const flicker=.97+.03*Math.sin(t*3.7);
    bounced.intensity=(2.7+movement*1.32+bloom*7)*flicker;
    emission.intensity=(.94+binding*1.45+movement*.28+bloom*6)*flicker;
    for(const [s,alpha] of veil){
      // Cross the depth plane while the halo is faint to avoid hard seams.
      s.material.depthTest=t<5.95;
      const halo=1-smooth(5.35,5.95,t)+.65*smooth(5.95,6.61,t);
      s.material.opacity=alpha*(.65+.35*binding+bloom*.6)*halo;
    }
    printed.forEach(mat=>mat.color.setScalar(.79+.21*binding+.46*bloom));
    key.position.set(1.5-3.55*movement,4.32+1.23*movement,4.2+1.38*movement);
    key.target.position.set(.42-.41*movement,-2.3*movement,.48+3.69*movement);
    key.intensity=15+movement*47;
    fill.intensity=.066+.16*movement;
    rim.intensity=.17+.08*movement;
    desk.visible=true;
    renderer.render(scene,cam);
  }
  return {resize,render};
}
