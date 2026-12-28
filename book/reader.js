import titles from './titles.js';
import {curl} from './curl.js';

const $=s=>document.querySelector(s);
const clamp=(n,a=0,b=1)=>Math.min(b,Math.max(a,n));
const num=i=>String(i+1).padStart(2,'0');
const last=titles.length-1, chunks=new Map(), images=new Map();
function chunk(index){
  if(!chunks.has(index)){
    const promise=fetch('./folio-'+index+'.json').then(r=>{
      if(!r.ok)throw Error('无法获取作品集');
      return r.json();
    }).catch(error=>{chunks.delete(index);throw error});
    chunks.set(index,promise);
  }
  return chunks.get(index);
}
async function imageAt(i){
  if(!images.has(i)){
    const src=(await chunk(Math.floor(i/7)))[i%7];
    const img=new Image();
    img.src='data:image/webp;base64,'+src;
    await img.decode();
    images.set(i,img);
  }
  return images.get(i);
}

// Keep a paper turn and its back face on browsers without WebGL2.
function simpleTurn(canvas){
  const layer=document.createElement('div');
  const side=new Image();
  layer.style.cssText='position:absolute;top:0;width:50%;height:100%;overflow:hidden;pointer-events:none';
  side.style.cssText='position:absolute;width:200%;height:100%;max-width:none';
  layer.append(side);
  canvas.after(layer);
  return {
    draw(from,to,dir,t,corner){
      const right=(dir>0)===(t<.5);
      layer.hidden=false;
      layer.style.left=right?'50%':'0';
      layer.style.transformOrigin=right?'left':'right';
      side.style.left=right?'-100%':'0';
      const src=(t<.5?from:to).src;
      if(side.src!==src)side.src=src;
      const angle=t*Math.PI, lift=Math.sin(angle);
      layer.style.transform='scale('+Math.abs(Math.cos(angle))+','+(1+.14*lift)+') skewY('+(-corner*lift*6)+'deg)';
      layer.style.filter='brightness('+(1-.28*lift)+') drop-shadow(0 12px 14px #0006)';
    },
    clear(){layer.hidden=true}
  };
}

export function reader(track){
  const book=$('#book'), prev=$('#prev'), next=$('#next'), zoom=$('#zoom');
  const left=$('#verso'), right=$('#recto'), leaf=$('#leaf');
  const catalog=$('#reader dialog'), gallery=$('#chapters'), info=$('#info');
  const reduce=matchMedia('(prefers-reduced-motion:reduce)');
  let page=0, current, motion, hold, sheet, hintTimer, magnified=false, x=0, y=0;
  const notify=(message,ms=3500)=>{
    clearTimeout(hintTimer);
    info.textContent=message;
    if(ms)hintTimer=setTimeout(()=>info.textContent='',ms);
  };
  function place(){
    const scale=magnified?Math.min(4,Math.max(2.15,1260/book.offsetWidth)):1;
    const dx=Math.max(0,(book.offsetWidth*scale-innerWidth)/2+28);
    const dy=Math.max(0,(book.offsetHeight*scale-innerHeight)/2+90);
    x=magnified?clamp(x,-dx,dx):0;
    y=magnified?clamp(y,-dy,dy):0;
    book.style.transform='translate('+x+'px,'+y+'px) scale('+scale+')';
  }
  function magnify(value){
    magnified=value;
    $('#reader').classList.toggle('zoom',value);
    zoom.setAttribute('aria-pressed',value);
    zoom.title=value?'缩小':'放大';
    zoom.setAttribute('aria-label',zoom.title);
    place();
    if(value)notify('拖动查看细节 · 再次点击放大镜还原',2200);
    else notify('');
  }
  // The two clipped images show halves of one portfolio page. Count only
  // completed displays, never preloads, cancelled turns or redraws.
  let shown=-1;
  function reportPage(){
    if(document.hidden||$('#reader').hidden||!current||shown===page)return;
    if(shown===-1)track('read');
    shown=page;
    track('p'+num(page),'book_page');
  }
  document.addEventListener('visibilitychange',reportPage);
  function spread(i,img,jump=false){
    page=i;
    current=img;
    left.src=right.src=img.src;
    left.alt='第 '+(i+1)+' 页，'+titles[i];
    $('output strong').textContent=num(i);
    prev.disabled=i===0;
    next.disabled=i===last;
    book.classList.toggle('last',i===last);
    sheet?.clear();
    book.classList.remove('turning');
    if(jump)track('jump');
    reportPage();
    for(const n of [i-1,i+1]){
      if(n>=0&&n<=last)imageAt(n).catch(()=>{});
    }
    for(const n of images.keys())if(Math.abs(i-n)>2)images.delete(n);
  }
  function error(){
    motion=null;
    hold=null;
    if(current)spread(page,current);
    notify('这一页未加载，点击页面重试',0);
  }
  function paint(){
    const {img,dir,t,corner}=motion;
    if(!img)return;
    if(!sheet){
      try{sheet=curl(leaf)}catch{sheet=simpleTurn(leaf)}
    }
    sheet.draw(current,img,dir,t,corner);
  }
  function settle(commit){
    const m=motion;
    m.commit=commit;
    if(!m.img)return;
    const start=m.t, end=commit?1:0, length=reduce.matches?0:Math.abs(end-start)*735;
    let begin;
    function frame(now){
      if(motion!==m)return;
      if(begin===undefined)begin=now;
      const k=length?clamp((now-begin)/length):1;
      m.t=start+(end-start)*(.5-.5*Math.cos(Math.PI*k));
      if(k>=1){
        if(commit)spread(m.target,m.img,m.jump);
        else spread(page,current);
        motion=null;
      }else{
        paint();
        requestAnimationFrame(frame);
      }
    }
    requestAnimationFrame(frame);
  }
  function begin(target,corner,manual=false,jump=false){
    if(!current||motion||target===page||target<0||target>last)return;
    if(magnified)magnify(false);
    const dir=Math.sign(target-page);
    const m=motion={target,dir,jump,t:0,corner,commit:manual?null:true};
    notify('');
    const waiting=setTimeout(()=>{if(motion===m&&!m.img)notify('正在取页…',0)},350);
    imageAt(target).then(img=>{
      clearTimeout(waiting);
      if(motion!==m)return;
      notify('');
      m.img=img;
      (dir>0?right:left).src=img.src;
      book.classList.add('turning');
      paint();
      if(m.commit!==null)settle(m.commit);
    }).catch(()=>{if(motion===m)error()});
  }
  function go(dir){begin(page+dir,.72)}
  function show(){
    shown=-1;
    motion=null;
    hold=null;
    magnify(false);
    notify('点击书页或拖动页角翻页',5000);
    if(current)spread(page,current);
    else imageAt(0).then(img=>spread(0,img)).catch(error);
  }
  imageAt(0).catch(()=>{});
  prev.onclick=()=>go(-1);
  next.onclick=()=>go(1);
  zoom.onclick=()=>{
    if(motion)return;
    magnify(!magnified);
    if(magnified)track('zoom');
  };
  book.addEventListener('pointerdown',e=>{
    if(!e.isPrimary||e.button!==0||motion||hold)return;
    if(!current)return show();
    const r=book.getBoundingClientRect();
    book.setPointerCapture(e.pointerId);
    hold={id:e.pointerId,x:e.clientX,y:e.clientY,ox:x,oy:y,w:r.width,
      dir:e.clientX>r.left+r.width/2?1:-1,corner:clamp(2*(e.clientY-r.top)/r.height-1,-1,1)};
  });
  book.addEventListener('pointermove',e=>{
    if(!hold||hold.id!==e.pointerId)return;
    const dx=e.clientX-hold.x,dy=e.clientY-hold.y;
    if(magnified){
      x=hold.ox+dx; y=hold.oy+dy;
      place();
      return;
    }
    if(!motion&&Math.abs(dx)>5){
      hold.drag=true;
      const dir=hold.dir;
      if(dir*dx>0)return;
      begin(page+dir,hold.corner,true);
    }
    if(motion&&motion.commit===null){
      motion.t=clamp(-motion.dir*dx/(hold.w*.88),0,.998);
      paint();
    }
  });
  function release(e){
    if(!hold||e.pointerId!==hold.id)return;
    const touch=hold;
    hold=null;
    const ok=e.type==='pointerup';
    if(magnified)return;
    if(motion?.commit===null)settle(ok&&motion.t>.14);
    else if(!touch.drag&&ok)go(touch.dir);
  }
  for(const name of ['pointerup','pointercancel','lostpointercapture'])book.addEventListener(name,release);
  window.addEventListener('resize',()=>{
    if(!$('#reader').hidden){
      place();
      if(motion)paint();
    }
  });
  function contents(){
    if(motion)return;
    if(!gallery.childElementCount){
      const sections={0:'卷首',1:'华为 · 极简站点信息库',31:'OPPO · INNO DAY 2021',54:'卷末'};
      titles.forEach((title,i)=>{
        if(sections[i]){
          const heading=document.createElement('h3');
          heading.textContent=sections[i];
          gallery.append(heading);
        }
        const btn=document.createElement('button'), thumb=new Image();
        thumb.alt='';thumb.loading='lazy';
        btn.title=title;
        btn.append(thumb,num(i)+'　'+title);
        btn.onclick=()=>{
          catalog.close();
          if(!current)imageAt(i).then(img=>spread(i,img,true)).catch(error);
          else begin(i,.75,false,true);
        };
        gallery.append(btn);
      });
    }
    catalog.showModal();
    track('contents');
    gallery.querySelectorAll('button').forEach((btn,i)=>{
      const thumb=btn.firstElementChild;
      if(i===page){
        btn.setAttribute('aria-current','page');
        btn.scrollIntoView({block:'center'});
      }else btn.removeAttribute('aria-current');
      if(!thumb.src)chunk(Math.floor(i/7)).then(data=>thumb.src='data:image/webp;base64,'+data[i%7]).catch(()=>{});
    });
  }
  $('#contents').onclick=contents;
  $('.caption button').onclick=()=>catalog.close();
  catalog.onclick=e=>{
    const r=catalog.getBoundingClientRect();
    if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)catalog.close();
  };
  window.addEventListener('keydown',e=>{
    if($('#reader').hidden||$('dialog[open]')||e.ctrlKey||e.metaKey||e.altKey)return;
    if(['ArrowLeft','PageUp'].includes(e.key))go(-1);
    else if(['ArrowRight','PageDown'].includes(e.key))go(1);
    else if(e.key==='Home')begin(0,.6);
    else if(e.key==='End')begin(last,.6);
    else if(e.key==='Escape'&&magnified)magnify(false);
    else if(e.key.toLowerCase()==='z')zoom.click();
    else return;
    e.preventDefault();
  });
  return {show};
}
