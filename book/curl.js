import {
  DoubleSide, Float32BufferAttribute, Mesh, OrthographicCamera, PlaneGeometry,
  Scene, ShaderMaterial, SRGBColorSpace, Texture, WebGLRenderer
} from './three.js';

// Lengths are in half-spread widths. A leaf is one half of the 16:9 artwork.
const H = 9 / 8;
const N = 96, ROWS = 30;
const clamp = x => Math.min(1, Math.max(0, x));

const pageVertex = `
  varying vec2 paper;
  varying vec3 faceNormal;
  varying vec2 elevation;
  void main() {
    paper = uv;
    faceNormal = normalMatrix * normal;
    elevation = vec2(position.z, position.x);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
  }
`;
const pageFragment = `
  uniform sampler2D outgoing;
  uniform sampler2D incoming;
  uniform float side;
  uniform float lift;
  varying vec2 paper;
  varying vec3 faceNormal;
  varying vec2 elevation;
  void main() {
    // Mirroring the geometry for a backwards turn also reverses its winding.
    bool original = gl_FrontFacing == (side > 0.);
    vec2 sampleUV = vec2(.5 + (original ? side : -side) * .5 * paper.x, paper.y);
    vec4 printColor = original ? texture2D(outgoing, sampleUV) : texture2D(incoming, sampleUV);
    vec3 n = normalize(faceNormal) * (gl_FrontFacing ? 1. : -1.);
    vec3 light = normalize(vec3(-.58, .31, 1.));
    float diffuse = max(0., dot(n, light));
    float facing = clamp(n.z, 0., 1.);
    float fold = 1. - facing;
    float shade = .51 + .56 * diffuse;
    shade *= 1. - .14 * fold;
    if (original) {
      // Ambient occlusion where the already lifted tip shades its own face.
      shade *= 1. - .27 * smoothstep(.03, .36, elevation.x) * fold;
    }
    shade *= 1. - .24 * exp(-paper.x * 25.);
    float satin = pow(max(0.,dot(n, normalize(light + vec3(0.,0.,1.)))), 26.);
    float halo = pow(fold, 4.) * .083;
    vec3 ink = printColor.rgb * mix(vec3(1.), vec3(1.,.98,.935) * shade, lift);
    ink += lift * vec3(1.,.945,.84) * (.052 * satin + halo + .012 * elevation.x);
    // Thin fibres catch light along the three unbound edges.
    float edge = min(1. - paper.x, min(paper.y, 1. - paper.y));
    float line = 1. - smoothstep(0., max(.0013, fwidth(edge) * .94), edge);
    ink = mix(ink, vec3(.93,.86,.76), line * lift * .72);
    gl_FragColor = vec4(ink, 1.);
    #include <colorspace_fragment>
  }
`;

// Each horizontal strip supplies a projected shadow interval, including the
// height of both limiting points. Penumbra size follows distance to the desk.
const shadowVertex = `
  attribute vec4 bounds;
  varying vec4 span;
  varying vec2 ground;
  void main() {
    ground = position.xy;
    span = bounds;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
  }
`;
const shadowFragment = `
  varying vec4 span;
  varying vec2 ground;
  uniform float lift;
  void main() {
    vec2 radius = .019 + .265 * span.zw;
    float left = smoothstep(span.x - radius.x, span.x + radius.x, ground.x);
    float right = 1. - smoothstep(span.y - radius.y, span.y + radius.y, ground.x);
    float spine = exp(-22. * abs(ground.x));
    float margin = 1. - smoothstep(.513,.582,abs(ground.y));
    float opacity = clamp(.37 * left * right + .16 * spine,0.,.53);
    gl_FragColor = vec4(.044,.023,.009,opacity * margin * lift);
  }
`;

export function curl(canvas) {
  const renderer = new WebGLRenderer({
    canvas, alpha:true, antialias:true, premultipliedAlpha:true,
    powerPreference:'low-power'
  });
  renderer.setClearColor(0x000000, 0);
  renderer.outputColorSpace = SRGBColorSpace;
  const scene = new Scene();
  const camera = new OrthographicCamera(-1.30, 1.30, H * .70, -H * .70, .01, 8);
  camera.position.z = 4;
  const leaf = new PlaneGeometry(1, H, N, ROWS);
  const shade = new PlaneGeometry(2.08, H * 1.04, 1, ROWS);
  const bounds = new Float32BufferAttribute(new Float32Array(8 * (ROWS + 1)), 4);
  shade.setAttribute('bounds', bounds);
  const uniforms = {
    outgoing: {value:null}, incoming: {value:null}, side: {value:1}, lift: {value:0}
  };
  const paper = new Mesh(leaf, new ShaderMaterial({
    uniforms, vertexShader:pageVertex, fragmentShader:pageFragment,
    side:DoubleSide, toneMapped:false
  }));
  const projection = new Mesh(shade, new ShaderMaterial({
    uniforms:{lift:uniforms.lift}, vertexShader:shadowVertex, fragmentShader:shadowFragment,
    transparent:true, depthWrite:false, toneMapped:false
  }));
  projection.position.z = -.01;
  paper.frustumCulled = projection.frustumCulled = false;
  scene.add(paper, projection);

  // Two resident images are sufficient, including immediate reverse turns.
  const textures = new Map();
  const anisotropy = Math.min(4, renderer.capabilities.getMaxAnisotropy());
  function texture(image) {
    if (!textures.has(image)) {
      const tex = new Texture(image);
      tex.colorSpace = SRGBColorSpace;
      tex.anisotropy = anisotropy;
      tex.needsUpdate = true;
      textures.set(image,tex);
    }
    return textures.get(image);
  }
  function size() {
    const w = canvas.clientWidth, h = canvas.clientHeight;
    if (!w || !h) return false;
    const dpr = Math.min(window.devicePixelRatio || 1, 2, 3200 / w, 2400 / h);
    const W = Math.max(1, Math.round(w*dpr)), B = Math.max(1, Math.round(h*dpr));
    if (canvas.width !== W || canvas.height !== B) renderer.setSize(W,B,false);
    return true;
  }

  function draw(from, to, direction, t, corner = 0) {
    if (!size()) return;
    const dir = direction < 0 ? -1 : 1;
    t = clamp(t);
    for (const [image, tex] of textures) {
      if (image !== from && image !== to) {
        tex.dispose();
        textures.delete(image);
      }
    }
    uniforms.outgoing.value = texture(from);
    uniforms.incoming.value = texture(to);
    uniforms.side.value = dir;
    const wave = Math.sin(t*Math.PI);
    uniforms.lift.value = Math.min(1, wave*3.5);
    const skew = Math.max(-1,Math.min(1,corner)) * .103 * wave;
    const pos = leaf.attributes.position;
    let p = 0;
    for (let row = 0; row <= ROWS; row++) {
      const y = H * (.5 - row / ROWS);
      const progress = clamp(t - y*skew);
      const distance = Math.abs(2*progress-1);
      const fold = (1 - Math.pow(distance, 5.5)) * (.78 + .12*distance);
      const radius = .20 + .40*Math.sin(Math.PI*progress);
      const begin = 1 - progress - radius*.5;
      const base = Math.PI * progress * (1-fold);
      let x = 0, z = 0;
      let l = 0, r = 0, lz = 0, rz = 0;
      pos.setXYZ(p++,0,y,0);
      for (let i = 1; i <= N; i++) {
        // Integrate unit-length tangents rather than stretching a quad. The
        // change of curvature travels from the free corner towards the spine.
        const k = clamp(((i-.5)/N - begin) / radius);
        const angle = base + Math.PI * fold * k*k * (3-2*k);
        x += Math.cos(angle) / N;
        z += Math.sin(angle) / N;
        const magnify = 1 + .14*z;
        const yy = y + skew * (i/N - x);
        pos.setXYZ(p++, dir*x*magnify, yy*magnify, z);
        const projected = x*dir + .30*z;
        if (projected < l) { l = projected; lz = z; }
        if (projected > r) { r = projected; rz = z; }
      }
      bounds.setXYZW(row*2, l,r,lz,rz);
      bounds.setXYZW(row*2+1, l,r,lz,rz);
    }
    bounds.needsUpdate = pos.needsUpdate = true;
    leaf.computeVertexNormals();
    renderer.render(scene,camera);
  }

  function clear() {
    renderer.clear();
  }
  return {draw, clear};
}
