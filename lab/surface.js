import * as T from './three.js'
// Screen-space contact shading using the existing depth buffer. World distances in mm.
export function contact(renderer){
  if(!renderer.extensions.has('EXT_color_buffer_float'))return null
  const rt=new T.WebGLRenderTarget(2,2,{type:T.HalfFloatType,samples:4,depthTexture:new T.DepthTexture(2,2,T.UnsignedIntType)})
  const ortho=new T.OrthographicCamera(-1,1,1,-1,0,1)
  const full=new T.Scene(),size=new T.Vector2()
  const mat=new T.ShaderMaterial({
    uniforms:{pic:{value:rt.texture},dep:{value:rt.depthTexture},px:{value:new T.Vector2()},rangeZ:{value:new T.Vector2()},scale:{value:0}},
    vertexShader:`varying vec2 v;
    void main(){v=uv;gl_Position=vec4(position.xy,0.,1.);}`,
    fragmentShader:`uniform sampler2D pic;
    uniform highp sampler2D dep;
    uniform vec2 px;
    uniform vec2 rangeZ;
    uniform float scale;
    varying vec2 v;
    float dist(vec2 uv){
      float d=texture2D(dep,uv).r;
      return rangeZ.x*rangeZ.y/(rangeZ.y-d*(rangeZ.y-rangeZ.x));
    }
    void main(){
      vec4 rgba=texture2D(pic,v);
      float z=dist(v);
      float occ=0.;
      if(z<rangeZ.y*.98){
        float dx=dist(v+vec2(px.x,0.))-z,dx2=z-dist(v-vec2(px.x,0.));
        float dy=dist(v+vec2(0.,px.y))-z,dy2=z-dist(v-vec2(0.,px.y));
        float mm=scale*z;
        vec3 normal=normalize(vec3(abs(dx)<abs(dx2)?dx:dx2,abs(dy)<abs(dy2)?dy:dy2,mm));
        vec2 dir=vec2(.92388,.38268);
        for(int i=0;i<20;i++){
          float fi=(float(i)+.5)/20.;
          float rad=1.+fi*fi*min(39./mm,48.);
          vec2 dv=round(dir*rad);
          float zz=dist(v+dv*px);
          vec3 off=vec3(dv*mm,z-zz);
          float dr=length(off);
          occ+=max(0.,dot(normal,off)/max(.001,dr)-.075)*(1.-smoothstep(3.,42.,dr));
          dir=mat2(-.73737,.67549,-.67549,-.73737)*dir;
        }
      }
      float cover=clamp(1.-.155*occ,.22,1.);
      gl_FragColor=vec4(rgba.rgb*cover,rgba.a);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
      gl_FragColor.rgb *= min(1.,rgba.a*5.);
    }`,depthTest:false,depthWrite:false
  })
  full.add(new T.Mesh(new T.PlaneGeometry(2,2),mat))
  return (scene,camera)=>{
    renderer.getDrawingBufferSize(size)
    rt.setSize(size.x,size.y)
    mat.uniforms.px.value.set(1/size.x,1/size.y)
    mat.uniforms.scale.value=2/(camera.projectionMatrix.elements[5]*size.y)
    mat.uniforms.rangeZ.value.set(camera.near,camera.far)
    renderer.setRenderTarget(rt);renderer.render(scene,camera)
    renderer.setRenderTarget(null);renderer.render(full,ortho)
  }
}
