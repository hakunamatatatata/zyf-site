import life from './data/life.mjs';
import design from './data/design.mjs';
import game from './data/game.mjs';
import { catalog, makePools, makeColumnPools, normalizeColumns, initial, roles, recipes, levels, kinds, keyOf, presetColumns } from './engine.mjs';
import { Ledger } from './ledger.mjs';
import { suggest } from './references.mjs';
import { $, escape, options, icon, renderIcons, copy, toast, sound, attachLever, kick, animate, reelMarkup } from './ui.mjs';
import { showSettings } from './settings.mjs';
import { openAI } from './ai.mjs';

const index=catalog([...life,...design,...game]);
const count=new Set([...index.values()].flat().map(i=>i.word)).size;
const key='zyf:ideas:v1:';
let limited=false;
function warnStorage(){
  limited=true;
  $('wordCount').textContent='浏览器存储受限，部分记录仅本页有效';
  $('wordCount').style.color='var(--orange)';
}
function load(name,defaultValue){
  try {return JSON.parse(localStorage.getItem(key+name))??defaultValue;}catch{warnStorage();return defaultValue;}
}
function store(name,value){
  try {localStorage.setItem(key+name,JSON.stringify(value));}catch{warnStorage();}
}
let cfg=load('settings',initial());
if (!recipes[cfg.kind] || !normalizeColumns(cfg.cols) ||
    ![cfg.added,cfg.blocked,cfg.enabled].every(Array.isArray)) cfg=initial();
// Sites upgraded from the original four-column presets still default to two.
const originalPreset = cfg.reelDefaults !== 2 && cfg.cols.length === 4 &&
  recipes[cfg.kind][cfg.recipe]?.[1] === cfg.cols.join(' ');
cfg.cols = originalPreset ? presetColumns(cfg.kind,cfg.recipe) : normalizeColumns(cfg.cols);
cfg.reelDefaults = 2;
store('settings',cfg);
let pools = makeColumnPools(cfg.cols,makePools(index,cfg)), round, locked=new Set(),busy=false;
let history=load('history',[]),favorites=load('favorites',[]);
const ledger=new Ledger(warnStorage);
function track(target) {
  document.dispatchEvent(new CustomEvent('site:action', { detail: { name:'ideas_action', target } }));
}

function updateMeter(){ $('meter').textContent=String(ledger.seen.size).padStart(4,'0'); }
function updateControls(){
  $('kinds').innerHTML=kinds.map((name,i)=>`<button data-kind="${i}" aria-pressed="${cfg.kind===i}">${icon(['phone','game','web','rocket'][i])}${name}</button>`).join('');
  $('count').innerHTML=options({2:'2 列',3:'3 列',4:'4 列',5:'5 列',6:'6 列'},cfg.cols.length);
  $('recipe').innerHTML=options([...recipes[cfg.kind].map(r=>r[0]),'自由组合'],cfg.recipe);
  $('level').innerHTML=options(levels,cfg.level);
  $('level').title=['优先选择同一生活主题','生活场景与跨界灵感兼顾','优先碰撞不同领域','从已选词库中等概率抽取'][cfg.level];
  updatePrefs();updateMeter();
}
function updatePrefs(){
  $('audio').innerHTML=icon(cfg.mute?'mute':'sound');
  $('audio').ariaPressed=String(!cfg.mute);
  $('audio').title=cfg.mute?'打开音效':'关闭音效';
  $('motion').ariaPressed=String(cfg.reduce);
  $('motion').title=cfg.reduce?'恢复动效':'减少动效';
}
function updateCount(){
  $('favCount').textContent=favorites.length;$('favCount').hidden=!favorites.length;
}
function modal(title,html,onClose=null){
  $('modalTitle').textContent=title;
  $('content').onclick=null;
  $('content').innerHTML=html;
  const dlg=$('dialog');
  dlg.onclose=()=>{
    onClose?.();
    if (!dlg.open) $('content').replaceChildren();
  };
  if(!dlg.open)dlg.showModal();
  dlg.scrollTop=0;
}
$('close').onclick=()=>$('dialog').close();
$('dialog').onclick=e=>{
  if(e.target!==$('dialog'))return;
  const box=e.target.getBoundingClientRect();
  if(e.clientX<box.left||e.clientX>box.right||e.clientY<box.top||e.clientY>box.bottom)e.target.close();
};
function settings(){
  if (busy) return;
  showSettings(modal,cfg,index,next=>{
    const changedToMulti = next.cols.some((column,i) => column.length > 1 && column.join() !== cfg.cols[i]?.join());
    if (change(next)) {
      track('idea_settings');
      if (changedToMulti) track('idea_multi_role');
    }
  },async ()=>{await ledger.reset();updateMeter();});
}
function inform(text,action,fn){
  const box=$('notice');box.hidden=!text;box.textContent=text;
  if(action){
    const btn=document.createElement('button');btn.className='secondary';btn.textContent=action;
    btn.style.marginLeft='12px';btn.onclick=fn;box.append(btn);
  }
}
function noOptions(columns){
  inform(`${columns.map(i=>`第 ${i+1} 列`).join('、')}没有可选词语，请调整主题或词类。`,'词库设置',settings);
}
function drawBoard(keep=false){
  if(!round)return;
  const n=round.cols.length, reels=$('reels');
  reels.style.setProperty('--cols',n);reels.dataset.n=n;
  if(!keep)reels.innerHTML=round.items.map((_,i)=>reelMarkup(round,i,pools[i],locked.has(i))).join('');
  updateMeter();
}
function favId(r,idea){return JSON.stringify([r.kind,keyOf(r.items),idea.title,idea.body,idea.tip]);}
function isFavorite(idea){return favorites.some(f=>f.id===favId(round,idea));}
function drawCards(){
  updateCount();
  if (!round) { $('cards').innerHTML=''; return; }
  $('cards').innerHTML=round.ideas.map((idea,i)=>`<article class="card">
    <div class="card-label"><b>0${i+1}</b>${escape(idea.label)}
    <button data-fav="${i}" class="quiet icon fav" aria-label="收藏第${i+1}条" title="${isFavorite(idea)?'取消收藏':'收藏'}" aria-pressed="${isFavorite(idea)}">${icon('star')}</button></div>
    <h3>${escape(idea.title)}</h3><p>${escape(idea.body)}</p><p class="tip">${escape(idea.tip)}</p>
    <div class="actions"><button class="quiet ai" data-ai="${i}" title="将本组词语和这条参考发送给在线模型">${icon('spark')}AI 深化</button>
      <button data-copy="${i}" class="quiet">${icon('copy')}复制</button></div></article>`).join('');
}
function change(next){
  if(busy)return false;
  const collection=makeColumnPools(next.cols,makePools(index,next));
  const missing=collection.flatMap((pool,i)=>pool.length ? [] : [i]);
  if(missing.length) {updateControls();noOptions(missing);return false;}
  cfg=next;pools=collection;locked.clear();
  store('settings',cfg);
  updateControls();
  round=null;$('reels').replaceChildren();drawCards();
  spin(null,true);
  return true;
}
function disable(value){
  busy=value;
  $('machine').classList.toggle('busy',value);
  $('machine').ariaBusy=String(value);
  for(const element of document.querySelectorAll('#kinds button,.machine button,.machine select,.results button,#cards button,#history,#favorites')){
    element.disabled=value || (element.hasAttribute('data-one')&&locked.has(Number(element.dataset.one)));
  }
  $('spin').querySelector('span').textContent=value?'滚动中':'摇一次';
}
async function spin(one=null,instant=false){
  if(busy||$('dialog').open)return;
  const lists=pools;
  const missing=lists.flatMap((pool,i)=>pool.length ? [] : [i]);
  if (missing.length) return noOptions(missing);
  const frozen=lists.map((_,i)=>(locked.has(i)||(one!==null&&one!==i))?round?.items[i]:null);
  if(frozen.every(Boolean)){toast('全部已锁定，请先解锁一列');return;}
  disable(true);inform('');
  if(!instant) sound(!cfg.mute);
  try{
    const items=await ledger.spin(lists,frozen,round?.items||[],cfg.level);
    if(!items){
      inform('当前可选组合已用完。请解锁更多列、扩大词库或手动重置防重记录。','词库设置',settings);
      return;
    }
    if(!instant && round){
      if(one===null)kick(cfg);
      await animate(cfg,lists,items,frozen);
    }
    round={kind:cfg.kind,recipe:cfg.recipe,cols:items.map(item=>item.role),roleColumns:cfg.cols,items,date:Date.now()};
    round.ideas=suggest(round);
    history=[round,...history].slice(0,100);store('history',history);
    drawBoard(!instant && items.every((t,i)=>document.querySelectorAll('.strip .word:not(.ghost)')[i]?.textContent===t.word));drawCards();
    if (!instant) track(one === null ? 'idea_spin' : 'idea_respin');
    if (one!==null)document.querySelector(`[data-one="${one}"]`)?.focus({preventScroll:true});
  }catch(error){
    console.error(error);inform('这次没有摇成功，请重试。');
  } finally {disable(false);}
}
function asText(r,ideas=r.ideas){
  return [kinds[r.kind]+' · '+r.items.map(i=>i.word).join(' × '),...ideas.map(i=>[i.title,i.body,i.tip].join('\n'))].join('\n\n');
}
function restore(r){
  const columns = normalizeColumns(r.roleColumns ?? r.cols);
  const rolePools = makePools(index,cfg);
  if(!columns || r.cols.some((role,i)=>!rolePools[role]?.some(item=>item.word===r.items[i].word))) {
    toast('这组包含已排除的词，请先在词库设置中恢复对应词语');return;
  }
  cfg={...cfg,kind:r.kind,recipe:r.recipe,cols:columns};store('settings',cfg);
  pools=makeColumnPools(columns,rolePools);
  const items = r.items.map((item,i)=>({ ...item, role:r.cols[i] }));
  round={...structuredClone(r),items,roleColumns:columns};locked.clear();inform('');
  updateControls();drawBoard();drawCards();$('dialog').close();
}
function browse(fav){
  const list=fav?favorites:history;
  const explanation=fav?'点击重看可恢复收藏时的整组创意。':'保留最近 100 组。清空历史不会重置防重记录。';
  modal(fav?'我的收藏':'历史记录',list.length?`<div class="row"><span class="small flex">${explanation}</span>${fav?'':'<button class="link" id="clear">清空历史</button>'}</div>`+
    list.map((item,i)=>{
      const r=fav?item.round:item;
      const text=r.items.map(t=>t.word).join(' × ');
      return `<article class="record"><small>${kinds[r.kind]} · ${new Date(r.date).toLocaleString('zh-CN',{hour12:false})}</small>
      <h4>${escape(text)}</h4>
      ${(fav?[item.idea]:r.ideas).map(a=>`<details ${fav?'open':''}><summary>${escape(a.title)}</summary><p>${escape(a.body+' '+a.tip)}</p></details>`).join('')}
      <div class="row">${fav?`<button class="link" data-delete="${i}">取消收藏</button>`:''}
      <button class="secondary" data-copy="${i}">复制</button><button class="primary" data-view="${i}">重看</button></div></article>`;
    }).join(''):`<p>${fav?'还没有收藏，点击创意卡右上角的星星即可保存。':'还没有记录，拉下摇杆试试。'}</p>`);
  if($('clear'))$('clear').onclick=()=>{
    if(!confirm('确定清空历史记录吗？'))return;
    history=[];store('history',history);browse(false);
  };
  $('content').onclick=e=>{
    const btn=e.target.closest('button');if(!btn)return;
    const d=btn.dataset;
    if(d.view!==undefined)restore(fav?list[d.view].round:list[d.view]);
    if(d.copy!==undefined)copy(fav?asText(list[d.copy].round,[list[d.copy].idea]):asText(list[d.copy]));
    if(d.delete!==undefined){
      favorites.splice(+d.delete,1);store('favorites',favorites);browse(true);drawCards();
    }
  };
}
function init(){
  renderIcons();updateControls();updateCount();
  if (!limited)$('wordCount').textContent=`内置 ${count.toLocaleString('zh-CN')} 个词条`;
  $('settings').onclick=settings;
  $('history').onclick=()=>browse(false);
  $('favorites').onclick=()=>browse(true);
  $('how').onclick=()=>modal('使用说明',`
    <h3>拉下红色摇杆，或按空格键</h3><p>点锁形按钮保留这个词，点回转箭头只重摇一列。滚筒可调为 2～6 列。词库设置里每列可以勾选多个词类，也可以在不同列选择相同的词类。</p>
    <h3>选择随机程度</h3><p>务实偏向同一生活主题，平衡保留一部分跨界机会，脑洞倾向不同领域，完全随机在每列的可选词中等概率抽取。</p>
    <h3>组合会重复吗？</h3><p>有序词组在当前浏览器去重，清除网站数据、切换设备或重置防重记录后可以重新抽到。计数器显示当前防重记录数。单个词仍会在不同组合出现。</p>
    <h3>隐私与生成方式</h3><p>三条参考由本地规则生成。点击「AI 深化」后，当前词组和选中的创意参考会发送给 Cloudflare Workers AI。收藏和历史保存在浏览器中。</p>
    <h3>词语从哪里来？</h3><p>词条自行编写。分类和选词参考<a href="https://www.cp.com.cn/book/978-7-100-08868-8_13.html" target="_blank" rel="noopener">《现代汉语分类词典》</a>、<a href="https://www.cp.com.cn/book/b17238d6-9.html" target="_blank" rel="noopener">《现代汉语常用词表》</a>和<a href="https://www.stats.gov.cn/xxgk/sjfb/zxfb2020/202410/t20241031_1957217.html" target="_blank" rel="noopener">全国时间利用调查</a>的生活活动分类。</p>`);
  $('audio').onclick=()=>{cfg.mute=!cfg.mute;updatePrefs();store('settings',cfg);toast(cfg.mute?'音效已关':'音效已开');};
  $('motion').onclick=()=>{cfg.reduce=!cfg.reduce;updatePrefs();store('settings',cfg);toast(cfg.reduce?'已减少动效':'已跟随系统动效设置');};
  $('kinds').onclick=e=>{
    const btn=e.target.closest('[data-kind]');if(!btn)return;
    const kind=Number(btn.dataset.kind);
    if(kind!==cfg.kind){
      change({...cfg,kind,recipe:0,cols:presetColumns(kind,0,cfg.cols.length)});
      if (cfg.kind === kind) track(['idea_app','idea_game','idea_web','idea_business'][kind]);
    }
  };
  $('recipe').onchange=e=>{
    const recipe=Number(e.target.value);
    if(recipe===3){cfg.recipe=3;store('settings',cfg);settings();return;}
    change({...cfg,recipe,cols:presetColumns(cfg.kind,recipe,cfg.cols.length)});
  };
  $('count').onchange=e=>{
    const n=Number(e.target.value),cols=cfg.cols.slice(0,n);
    const defaults=presetColumns(cfg.kind,cfg.recipe===3?0:cfg.recipe,n);
    while(cols.length<n)cols.push(defaults[cols.length]);
    change({...cfg,recipe:3,cols});
  };
  $('level').onchange=e=>{cfg.level=Number(e.target.value);store('settings',cfg);updateControls();toast('下次抽取使用「'+levels[cfg.level]+'」');};
  $('spin').onclick=()=>spin();
  attachLever(()=>spin(),()=>cfg);
  $('reels').onclick=e=>{
    const btn=e.target.closest('button');if(!btn||busy)return;
    if(btn.hasAttribute('data-one'))return spin(+btn.dataset.one);
    const i=+btn.dataset.lock;
    locked.has(i)?locked.delete(i):locked.add(i);
    const el=btn.closest('.reel'),value=locked.has(i);
    el.classList.toggle('locked',value);
    const roleList=cfg.cols[i].map(role=>roles[role]).join('、');
    btn.querySelector('.lock-icon').innerHTML=icon(value?'lock':'open');
    btn.ariaPressed=String(value);
    btn.ariaLabel=(value?'解锁':'锁定')+'第'+(i+1)+'列（'+roleList+'）';
    el.querySelector('[data-one]').disabled=value;inform('');
  };
  $('cards').onclick=e=>{
    const d=e.target.closest('button')?.dataset;if(!d||busy||!round)return;
    if(d.copy!==undefined)copy(asText(round,[round.ideas[d.copy]]));
    if(d.ai!==undefined)openAI(round,round.ideas[d.ai],modal,track);
    if(d.fav!==undefined){
      const idea=round.ideas[d.fav],id=favId(round,idea);
      if(isFavorite(idea)){favorites=favorites.filter(f=>f.id!==id);toast('已取消收藏');}
      else {favorites.unshift({id,idea,round:structuredClone(round)});toast('已收藏');track('idea_favorite');}
      store('favorites',favorites);drawCards();
      document.querySelector(`[data-fav="${d.fav}"]`).focus({preventScroll:true});
    }
  };
  $('refresh').onclick=()=>{
    if(!round)return;
    track('idea_refresh');
    round.ideas=suggest(round,round.ideas);
    const entry=history.find(r=>r.date===round.date);
    if(entry){entry.ideas=round.ideas;store('history',history);}
    drawCards();
  };
  $('share').onclick=async ()=>{
    if(!round)return;
    track('idea_share');
    const text=asText(round);
    if(navigator.share){
      try {await navigator.share({title:'创意器',text,url:location.origin+'/ideas/'});return;}
      catch(err){if(err.name==='AbortError')return;}
    }
    await copy(text+'\n\n'+location.origin+'/ideas/');
  };
  document.addEventListener('keydown',e=>{
    if(e.code!=='Space'||e.repeat||$('dialog').open||e.target.closest('input,select,textarea,button,a,[contenteditable]'))return;
    e.preventDefault();spin();
  });
}
init();
disable(true);
await ledger.open();
disable(false);
await spin(null,true);
