/**
 * Four book-matched walnut planks. The camera and lighting provide the overall
 * lighting gradient; this surface contains only short-range relief and sheen.
 */
export function walnut(width = 1536, height = 1024) {
  const canvas = typeof document==='undefined'
    ? new OffscreenCanvas(width,height) : document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  const img = ctx.createImageData(width, height);
  const pixels = img.data;
  let seed = 0x172190ea;
  function random() {
    seed ^= seed << 13;
    seed ^= seed >>> 17;
    seed ^= seed << 5;
    return (seed >>> 0) / 4294967296;
  }

  const grid = new Float32Array(65536);
  for (let k = 0; k < grid.length; k++) grid[k] = 2 * random() - 1;
  // Compact lattice, repeating only well outside each visible feature.
  function noise(x, y) {
    const i = Math.floor(x), j = Math.floor(y);
    const u = x - i, v = y - j;
    const s = u * u * (3 - 2 * u);
    const t = v * v * (3 - 2 * v);
    const n = i + j * 263;
    const a = grid[n & 65535], b = grid[(n + 263) & 65535];
    const c = a + s * (grid[(n + 1) & 65535] - a);
    return c + t * (b + s * (grid[(n + 264) & 65535] - b) - c);
  }

  // A lookup along the radius of the trunk. Every growth cycle has a different
  // width, earlywood-to-latewood ratio, vessel density and change in colour.
  const rings = new Float32Array(65536);
  const vessels = new Float32Array(rings.length);
  let last = 0;
  for (let k = 0; k < rings.length;) {
    const length = Math.floor((5 + 8 * random() + 6 * noise(74.5, k / 3500)) * 48);
    const next = last * .4 + (random() - .5) * 7;
    const strength = .43 + .83 * random();
    const end = Math.max(32, length);
    for (let j = 0; j < end && k < rings.length; j++, k++) {
      const t = j / end;
      const lip = Math.exp(-t * 7);
      const dark = Math.exp(-Math.pow((t - .86) * 13, 2));
      const band = Math.exp(-Math.pow((t - .70) * 5, 2));
      rings[k] = last + (next - last) * t + strength * (4.4 * lip - 6 * dark - 4 * band + 1.45);
      vessels[k] = .54 + .45 * dark + .39 * band;
    }
    last = next;
  }

  // Centre of tree, depth below the cut, sweep, figure, pitch, tone, tint.
  const planks = [
    [0, 239,    340, 128,  .022, 1.05, .92,  0,  .2],
    [239, 519,   72, 167, -.013, 1.3, 1.08,  4,  .8],
    [519, 766, -176,  92, -.017,  .9, 1.19, -3, -.7],
    [766,1024,  326, 138,  .012, 1.2,  .88,  1, -.6]
  ];
  const scars = [
    [295, 95,  7,  1.0], [1318, 189,  5, -.7],
    [913, 87,  6, -1.1], [227, 203, 4,  .6],
    [1383, 63, 6, 1.3], [476, 162, 5, -.72],
    [178, 152,  7, -.82], [1128, 82,  4, 1.1]
  ];
  const sx = 1536 / width, sy = 1024 / height;
  let cursor = 0;
  for (let board = 0; board < planks.length; board++) {
    const [top, bottom, center, depth, slope, figure, pitch, tint, warmth] = planks[board];
    const yStart = Math.round(top / sy), yEnd = Math.round(bottom / sy);
    const a = scars[2 * board], b = scars[2 * board + 1];
    const left = a[0] < b[0] ? a : b, right = left === a ? b : a;
    const divide = (a[0] + b[0]) * .5;
    const origin = 634 + board * 2415;
    // Axial sweep and movement of the pith along the cut.
    const bow = new Float32Array(width), trunk = new Float32Array(width);
    for (let i = 0; i < width; i++) {
      const x = i * sx + origin;
      bow[i] = (i*sx - 768) * slope + 12 * noise(x*.00172,83.4) + 3.1 * noise(x*.0083,31.1);
      trunk[i] = depth + figure * (34 * noise(x*.00102,92.7) + 6 * noise(x*.0032,185.1));
    }
    for (let j = yStart; j < yEnd; j++) {
      const y = (j+.5)*sy - top;
      const edge = Math.min(j-yStart, yEnd-1-j) * sy;
      const joint = edge < .82 ? -11 : edge < 1.75 ? 3.8 : 0;
      for (let i = 0; i < width; i++) {
        const X = (i+.5)*sx, x = X + origin;
        // Growth lines diverge around small healed pin knots.
        const scar = X < divide ? left : right;
        const dx = (X-scar[0])/(scar[2]*6);
        const dy = (y-scar[1])/scar[2] + dx*.23;
        const knot = Math.max(0, 1 / (1 + dx*dx + dy*dy) - .019);
        const rip = dy * knot * (15 + scar[3]*3);
        const radial = y - center + bow[i] + rip;
        const field = noise(x*.0028,radial*.008);
        const undulation = noise(x*.008,radial*.031);
        const w = radial + figure*(11*field + 1.96*undulation) + .52*noise(x*.019,radial*.123);
        const d = trunk[i] + 2.3*field;
        const r = Math.sqrt(w*w + d*d) * pitch;
        const idx = ((r + .19*noise(x*.025,w*.33)) * 48 + board*12843) & 65535;
        // Pores follow the fibres, not the annual rings. Their lighter lower
        // rims provide a hint of the oil finish when the wood is seen at 1:1.
        const f = w + .095 * noise(x*.053,w*.72);
        const streak = noise(x*.007, f*.292);
        const silk = noise(x*.020, f*.836);
        const pore = noise(x*.13, f*1.31);
        const glint = noise(x*.13, f*1.31-.93);
        const tooth = (random()+random()-1) * 6.1;
        const lines = rings[idx] * (1.15+.43*undulation) + streak*4.6 + silk*6.8;
        const fiber = (pore*5.5 - glint*3.6 - 36*Math.max(0,-pore-.44)) * vessels[idx];
        const patch = noise(x*.0035, f*.020)*5.2 + noise(x*.0013,f*.005)*6.4;
        const knotTone = knot * (6*scar[3] - 19*knot + streak*5);
        const tone = tint + joint + patch + lines + fiber + tooth + knotTone;
        pixels[cursor++] = 74 + tone * 1.09 + warmth;
        pixels[cursor++] = 47 + tone * .85 + .88 * field;
        pixels[cursor++] = 32 + tone * .59 - warmth + 1.18 * field;
        pixels[cursor++] = 255;
      }
    }
  }
  ctx.putImageData(img,0,0);
  ctx.save();
  ctx.scale(width/1536,height/1024);
  for (let k=0; k<125; k++) {
    const x=random()*1536, y=random()*1024;
    const length=6+Math.pow(random(),5)*71;
    const angle=(random()-.5)*(k%6 ? .23:1.9);
    const dx=length*Math.cos(angle), dy=length*Math.sin(angle);
    ctx.lineWidth=.26+random()*.53;
    ctx.strokeStyle=k%3 ? 'rgba(228,186,131,.13)' : 'rgba(20,8,1,.26)';
    ctx.beginPath();
    ctx.moveTo(x,y);
    ctx.quadraticCurveTo(x+dx*.46,y+dy*.56+.52,x+dx,y+dy);
    ctx.stroke();
  }
  ctx.restore();
  return canvas;
}

// Keep the loader and the skip button responsive while generating the grain.
if (typeof document==='undefined') {
  self.onmessage=()=>{
    const bitmap=walnut().transferToImageBitmap();
    self.postMessage(bitmap,[bitmap]);
    self.close();
  };
}

export function prepareWalnut() {
  return new Promise((resolve,reject)=>{
    if(!window.OffscreenCanvas || !window.Worker)return reject();
    const worker=new Worker(import.meta.url,{type:'module'});
    const stop=()=>{clearTimeout(limit);worker.terminate()};
    const limit=setTimeout(()=>{stop();reject()},5000);
    worker.onerror=()=>{stop();reject()};
    worker.onmessage=({data})=>{
      stop();
      const canvas=document.createElement('canvas');
      canvas.width=data.width; canvas.height=data.height;
      canvas.getContext('2d').drawImage(data,0,0);
      data.close();
      resolve(canvas);
    };
    worker.postMessage('start');
  }).catch(()=>walnut(876,584));
}
