import {project,modelData,pauseAt,duration} from './cinema.js';
import {reader} from './reader.js';
import {walnut} from './walnut.js';

const $=s=>document.querySelector(s);
const body=document.body, stage=$('#stage'), flash=$('#flash');
const reduce=matchMedia('(prefers-reduced-motion: reduce)');
let film, sceneData, timer, run=0, time=0, wood;
function track(target,name='book_action'){
  document.dispatchEvent(new CustomEvent('site:action',{detail:{name,target}}));
}
const book=reader(track);
const mode=state=>body.dataset.mode=state;
function table(){
  if (!wood) {
    wood=walnut();
    $('#table').append(wood);
  }
  return wood;
}
function assemble() {
  if(!sceneData)sceneData=modelData(p=>body.style.setProperty('--progress',p*100+'%'));
  return sceneData;
}

async function play(){
  const id=++run;
  $('#intro').hidden=false;
  $('#reader').hidden=true;
  $('#intro').classList.remove('fallback');
  mode('loading');
  flash.style.opacity=0;
  try {
    if (!film) {
      const data=await assemble();
      if(id!==run)return;
      film=project(stage,data,table());
    }
    film.resize();
    time=0;
    film.render(0);
    if(reduce.matches) {
      film.render(time=pauseAt);
      mode('hold');
    } else {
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
    if (!document.hidden) time=Math.min(time+dt,end);
    film.render(time);
    if (time>7.64) flash.style.opacity=((time-7.64)/(duration-7.64))**2;
    if (time>=end)finish();
    else requestAnimationFrame(step);
  }
  requestAnimationFrame(step);
}
function read(lit=false) {
  const id=++run;
  mode('reading');
  if(lit)flash.style.opacity=1;
  table();
  $('#reader').hidden=false;
  $('#intro').hidden=true;
  book.show();
  clearTimeout(timer);
  timer=setTimeout(()=>{
    if (id!==run)return;
    flash.animate([{opacity:lit?1:0},{opacity:0}],{duration:lit?820:0});
    flash.style.opacity=0;
  },lit?220:0);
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
