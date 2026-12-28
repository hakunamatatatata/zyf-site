import * as T from './three.js';

export const pauseAt = 115 / 30, duration = 246 / 30;
const clamp = v => Math.min(1, Math.max(0, v));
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
    const res=await fetch('./scene-'+i+'.txt?v=hand2');
    if(!res.ok)throw Error('场景资源未加载');
    const data=await res.text();
    progress(++done/4);
    return Uint8Array.from(atob(data),c=>c.charCodeAt(0));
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
    } else if (m.name.startsWith('Hand')) {
      // Cool the bounced light in the shadows and keep the fingertip highlights.
      m.color.set(0x87959e);
      m.roughness=.58;
      m.normalScale.setScalar(.16);
    } else if(m.name.startsWith('Library')) {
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
  let ratio;
  function resize(){
    const w=canvas.clientWidth||innerWidth, h=canvas.clientHeight||innerHeight;
    ratio=w/h; cam.aspect=ratio;
    const dpr=Math.min(devicePixelRatio,2,Math.sqrt(2450000/(w*h)));
    renderer.setPixelRatio(dpr);
    renderer.setSize(w,h,false);
  }
  resize();
  function render(t) {
    mixer.setTime(Math.min(t,duration-.0001));
    const movement=clamp((t-4.45)/2.15);
    const binding=clamp((t-1.60)/1.68);
    const bloom=clamp((t-6.94)/1.1);
    const portrait=clamp((1.17-ratio)*1.95);
    cam.fov=2*Math.atan(Math.max(.3266,(.271+.045*movement)/ratio))*180/Math.PI;
    cam.updateProjectionMatrix();
    // Reframe on narrow displays without changing the keyframed lens path.
    const shift=(.96*binding+.28)*portrait*(1-movement);
    cam.setViewOffset(canvas.width,canvas.height,shift*canvas.width/(2*Math.tan(cam.fov*Math.PI/360)*ratio*10),
                      -.03*portrait*canvas.height,canvas.width,canvas.height);
    motes.position.y=.14*t;
    motes.rotation.z=.024*t;
    motes.material.opacity=.42*(1-movement);
    const flicker=.97+.03*Math.sin(t*3.7);
    bounced.intensity=(2.7+movement*1.9+bloom*13)*flicker;
    emission.intensity=(.94+binding*1.75+movement*.28+bloom*8)*flicker;
    for(const [s,alpha] of veil){
      s.material.opacity=alpha*(.65+.35*binding+bloom*.72);
      s.material.depthTest=movement<.86;
    }
    printed.forEach(mat=>mat.color.setScalar(.79+.21*binding+.46*bloom));
    key.position.set(1.5-3.55*movement,4.32+1.23*movement,4.2+1.38*movement);
    key.target.position.set(.42-.41*movement,-2.3*movement,.48+3.69*movement);
    key.intensity=14+movement*78;
    fill.intensity=.066+.16*movement;
    rim.intensity=.129+.12*movement;
    desk.visible=true;
    renderer.render(scene,cam);
  }
  return {resize,render};
}
