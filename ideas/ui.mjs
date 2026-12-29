import { int, pick, roles } from './engine.mjs';
const paths={
  back:'M20 12H4m7-7-7 7 7 7',
  sound:'M11 4 5 9H2v6h3l6 5zM15 8q4 4 0 8m3-11q7 7 0 14',mute:'M11 4 5 9H2v6h3l6 5zM16 9l6 6m0-6-6 6',
  motion:'M3 6h8M3 12h4m-4 6h8M21 12a6 6 0 1 1-12 0 6 6 0 1 1 12 0',
  history:'M3 11A9 9 0 1 1 5 18M3 5v6h6m3-4v6l3 2',
  star:'m12 2 3.09 6.58 7.16 1-5.22 5.11 1.24 7.09L12 18.36l-6.27 3.42 1.24-7.09-5.22-5.11 7.16-1z',
  phone:'M7 2h10q2 0 2 2v16q0 2-2 2H7q-2 0-2-2V4q0-2 2-2zm4 16h2',
  game:'M9 6H7q-3 0-4 5l-1 6q0 5 5 1l2-2h6l2 2q5 4 5-1l-1-6q-1-5-4-5H9zM6 11h4m-2-2v4m7-1h.1m2-2h.1',
  web:'M4 4h16q2 0 2 2v12q0 2-2 2H4q-2 0-2-2V6q0-2 2-2zM2 9h20M6 6.6h.1M9 6.6h.1',
  rocket:'M8 14c2-7 6-11 13-11 0 7-4 12-10 13zM9 10H5l-3 4h6m6 1v4l-4 3v-6m-4 1-3 4 4-2m9-11h.1',
  layers:'m12 2 10 5-10 5L2 7zm-10 10 10 5 10-5M2 17l10 5 10-5',
  cols:'M3 4h18v16H3zM9 4v16m6-16v16',down:'m6 9 6 6 6-6',
  mix:'M12 3v3m7.5.5-2 2M5 7l2 2m-4 9a10 10 0 1 1 18 0zM12 15l3-5',
  settings:'M3 6h5m4 0h9M3 18h9m4 0h5M8 4h4v4H8zm4 12h4v4h-4zM3 12h12m4 0h2m-6-2h4v4h-4z',
  lock:'M5 10h14v11H5zm3 0V7a4 4 0 0 1 8 0v3m-4 4v3',open:'M3 10h14v11H3zm10 0V6a4 4 0 0 1 8 0m-11 8v3',
  rotate:'M20 10a8 8 0 1 0-.5 6M20 4v6h-6',
  shuffle:'M3 6h3c5 0 7 12 12 12h3m-3-3 3 3-3 3M3 18h3q2 0 4-3m4-6q2-3 4-3h3m-3-3 3 3-3 3',
  share:'M12 16V2m-5 5 5-5 5 5M5 11H3v10h18V11h-2',
  help:'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M9 9q0-3 3-3t3 3q0 2-2 3l-1 1v1m0 3h.1',
  spark:'M10 4Q9 12 2 13q7 1 8 9 1-8 8-9-7-1-8-9zm9-3q0 4-3.5 4Q19 5 19 9q0-4 3.5-4Q19 5 19 1z',
  copy:'M8 8h13v13H8zM4 16H3V3h13v2',close:'M5 5l14 14M5 19 19 5'
};
export const icon=name=>`<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="${paths[name]}"/></svg>`;
export const $=id=>document.getElementById(id);
export const escape=s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'",'&#39;');
export const options=(list,chosen)=>Object.entries(list).map(([key,value])=>`<option value="${key}" ${String(chosen)===key?'selected':''}>${escape(value)}</option>`).join('');
export const renderIcons=()=>document.querySelectorAll('[data-icon]').forEach(el=>el.outerHTML=icon(el.dataset.icon));

let timeout;
export function toast(text){
  const element=$('toast');
  ($('dialog').open?$('dialog'):document.body).append(element);
  element.textContent=text;
  element.hidden=false;
  clearTimeout(timeout);
  timeout=setTimeout(()=>element.hidden=true,2500);
}
export async function copy(text) {
  try { await navigator.clipboard.writeText(text);toast('已复制'); }
  catch {
    const field=document.createElement('textarea');
    field.value=text;
    ($('dialog').open?$('content'):document.body).append(field);
    field.select();
    if (document.execCommand('copy')) {field.remove();toast('已复制');}
    else toast('请手动复制选中的文字');
  }
}
let audio;
export function sound(enable) {
  if (!enable || !window.AudioContext) return;
  try { audio ||= new AudioContext(); if (audio.state==='suspended') audio.resume(); } catch {}
}
function clickTone(muted,stop=false) {
  if (muted || !audio || audio.state!=='running') return;
  const t=audio.currentTime;
  const oscillator=audio.createOscillator(),gain=audio.createGain();
  oscillator.type='triangle';
  oscillator.frequency.setValueAtTime(stop?650:290,t);
  oscillator.frequency.exponentialRampToValueAtTime(80,t+.046);
  gain.gain.setValueAtTime(stop?.18:.08,t);
  gain.gain.exponentialRampToValueAtTime(.0001,t+(stop?.14:.065));
  oscillator.connect(gain).connect(audio.destination);
  oscillator.start(t);oscillator.stop(t+.15);
}
export const reduced=cfg=>cfg.reduce||matchMedia('(prefers-reduced-motion: reduce)').matches;
export function attachLever(onSpin,config) {
  const lever=$('lever');
  let drag=null;
  const set=n=>lever.style.setProperty('--pull',n);
  lever.onpointerdown=e=>{
    if (e.button!==0||!e.isPrimary||lever.disabled) return;
    lever.setPointerCapture(e.pointerId);
    drag=e.clientY; lever.classList.add('dragging');
  };
  lever.onpointermove=e=>{
    if (drag!==null && e.isPrimary && !reduced(config())) set(Math.max(0,Math.min(1,(e.clientY-drag)/(lever.offsetHeight*.63))));
  };
  const release=()=>{drag=null;lever.classList.remove('dragging');set(0);};
  lever.onpointercancel=release;
  lever.onpointerup=e=>{
    if (drag===null || !e.isPrimary) return;
    release(); onSpin();
  };
  lever.onclick=e=>{if (!e.detail) onSpin();};
}
export function kick(cfg){
  if (reduced(cfg)) return;
  $('lever').style.setProperty('--pull',.92);
  setTimeout(()=>$('lever').style.setProperty('--pull',0),200);
}
export function word(w,ghost=false) {
  const len=[...w].length;
  return `<div class="word${ghost?' ghost':''}" style="--size:${Math.min(16,84/len)}cqw" ${ghost?'aria-hidden="true"':''}>${escape(w)}</div>`;
}
export function reelMarkup(s,i,pool,locked) {
  const selection = s.roleColumns[i];
  const label = selection.length === 1 ? roles[selection[0]] : selection.length + ' 类';
  const roleList = selection.map(role => roles[role]).join('、');
  const w=s.items[i].word;
  return `<div class="reel${locked?' locked':''}">
    <div class="drum"><span class="marker"></span><div class="strip">${word(pick(pool).word,true)}${word(w)}${word(pick(pool).word,true)}</div><span class="marker right"></span></div>
    <div class="reel-tools">
    <button data-lock="${i}" title="可抽词类：${roleList}" aria-pressed="${locked}" aria-label="${locked?'解锁':'锁定'}第${i+1}列（${roleList}）"><span class="lock-icon">${icon(locked?'lock':'open')}</span>${label}</button>
    <button data-one="${i}" aria-label="单独重摇第${i+1}列" title="只摇这一列" ${locked?'disabled':''}>${icon('rotate')}</button></div></div>`;
}
export async function animate(cfg, pools, result, frozen) {
  const strips=[...document.querySelectorAll('.strip')];
  const still=reduced(cfg)||!Element.prototype.animate;
  if (still) { clickTone(cfg.mute,true);return; }
  const tasks=[];
  let order=0;
  const tick=setInterval(()=>clickTone(cfg.mute),145);
  try {
    for(let i=0;i<strips.length;i++){
      if(frozen[i]) continue;
      const strip=strips[i], pool=pools[i], step=strip.firstElementChild.getBoundingClientRect().height;
      const distance=18+int(6)+order*2;
      // Tape runs downwards. Its final three cells land exactly on the seam.
      const cells=[word(pick(pool).word,true),word(result[i].word),word(pick(pool).word,true)];
      for(let j=3;j<distance;j++) cells.push(word(pick(pool).word));
      strip.insertAdjacentHTML('afterbegin',cells.join(''));
      const move=strip.animate([
        {transform:`translateY(${-step*distance}px)`,offset:0,easing:'cubic-bezier(.4,0,.6,1)'},
        {transform:'translateY(4px)',offset:.92,easing:'ease-out'},
        {transform:'translateY(0px)',offset:1}
      ],{duration:1580+order++*305+int(90),fill:'forwards'});
      tasks.push(move.finished.then(()=>{
        clickTone(cfg.mute,true);
        strip.innerHTML=cells.slice(0,3).join('');move.cancel();
      }));
    }
    await Promise.allSettled(tasks);
  } finally {clearInterval(tick);}
}
