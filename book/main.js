import {project,modelData,pauseAt,duration} from './cinema.js?v=studio3';
import {reader} from './reader.js';
import {prepareWalnut} from './walnut.js?v=studio3';

const $=s=>document.querySelector(s);
const body=document.body, stage=$('#stage'), flash=$('#flash');
const reduce=matchMedia('(prefers-reduced-motion: reduce)');
let film, sceneData, timer, run=0, time=0;
const timber=prepareWalnut().then(canvas=>{
  $('#table').append(canvas);
  return canvas;
});
function track(target,name='book_action'){
  document.dispatchEvent(new CustomEvent('site:action',{detail:{name,target}}));
}
const book=reader(track);
const mode=state=>body.dataset.mode=state;
function assemble() {
  if(!sceneData)sceneData=Promise.all([modelData(p=>body.style.setProperty('--progress',p*100+'%')),timber]);
  return sceneData;
}

async function play(){
  const id=++run;
  $('#intro').hidden=false;
  $('#reader').hidden=true;
  $('#intro').classList.remove('fallback');
  mode('loading');
  clearTimeout(timer);
  flash.getAnimations().forEach(animation=>animation.cancel());
  flash.style.opacity=0;
  try {
    if (!film) {
      const [data,wood]=await assemble();
      if(id!==run)return;
      body.style.setProperty('--progress','94%');
      film=project(stage,data,wood);
    } else film.resize();
    time=0;
    if(reduce.matches) {
      film.render(time=pauseAt);
      mode('hold');
    } else {
      film.render(0);
      mode('reaching');
      animate(id,pauseAt,()=>mode('hold'));
    }
  } catch(e){
    if(id!==run)return;
    console.warn('使用作品集封面',e);
    sceneData=null;
    film=null;
    $('#intro').classList.add('fallback');
    mode('hold');
  }
}

function animate(id,end,finish){
  let last;
  function step(now){
    if(run!==id)return;
    const dt=last===undefined?0:Math.min(.115,(now-last)/1000);
    last=now;
    if (!document.hidden && dt>0) {
      time=Math.min(time+dt,end);
      film.render(time);
      if(time>8.08){
        const k=(time-8.08)/(duration-8.08);
        flash.style.opacity=k*k*(3-2*k);
      }
    }
    if (time>=end)finish();
    else requestAnimationFrame(step);
  }
  requestAnimationFrame(step);
}
function read(lit=false) {
  const id=++run;
  mode('reading');
  if(lit)flash.style.opacity=1;
  $('#reader').hidden=false;
  $('#intro').hidden=true;
  book.show();
  clearTimeout(timer);
  timer=setTimeout(()=>{
    if (id!==run)return;
    if(lit)flash.animate([{opacity:1},{opacity:0}],{duration:680,easing:'ease-out'});
    flash.style.opacity=0;
  },lit?90:0);
}
function resume(){
  if (body.dataset.mode!=='hold')return;
  track('continue');
  mode('opening');
  if (!film || reduce.matches)return read(!reduce.matches);
  animate(run,duration,()=>read(true));
}
$('#continue').onclick=resume;
stage.onclick=resume;
$('#skip').onclick=()=>{track('skip');read()};
$('#again').onclick=()=>{track('replay');play()};
const full=$('#full');
full.hidden=!document.fullscreenEnabled;
full.onclick=async()=>{
  if(document.fullscreenElement)await document.exitFullscreen();
  else await document.documentElement.requestFullscreen();
};
document.addEventListener('fullscreenchange',()=>{
  if(document.fullscreenElement)track('full');
  full.title=document.fullscreenElement?'退出全屏':'全屏';
  full.setAttribute('aria-label',full.title);
  full.querySelector('use').setAttribute('href',document.fullscreenElement?'#shrink':'#expand');
});
window.addEventListener('resize',()=>{
  if(film && !$('#intro').hidden){
    film.resize();
    film.render(time);
  }
});
stage.addEventListener('webglcontextlost',e=>{
  e.preventDefault();
  film=null;
  if(!$('#intro').hidden)read();
});
window.addEventListener('keydown',e=>{
  if(e.altKey || e.metaKey || e.ctrlKey || e.defaultPrevented)return;
  if(body.dataset.mode==='reading'||$('dialog[open]'))return;
  if(e.key==='Escape')$('#skip').click();
  else if(['Enter',' '].includes(e.key) && !e.target.closest('button,a')){
    e.preventDefault();
    resume();
  }
});
play();
