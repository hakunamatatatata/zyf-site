import {roles,topics,makePools} from './engine.mjs';
import { $,escape,options,toast } from './ui.mjs';

export function showSettings(modal,cfg,index,apply,onReset) {
  const draft=structuredClone(cfg);
  modal('词库设置',`
    <h3>滚筒词类</h3><p class="small">从左到右排列。改变任意一列会切换为自由组合。</p>
    <div class="grid" id="roles">${draft.cols.map((r,i)=>`<label>${i+1}<select aria-label="第${i+1}列词类">${options(roles,r)}</select></label>`).join('')}</div>
    <div class="row"><h3 class="flex" style="margin:16px 0 8px">生活主题</h3>
      <button class="link" id="all">全选</button><button class="link" id="none">清空</button></div>
    <div class="grid checks" id="checks">${Object.entries(topics).map(([k,name])=>`<label><input type="checkbox" value="${k}" ${draft.enabled.includes(k)?'checked':''}>${name}</label>`).join('')}</div>
    <p class="small" id="counts"></p>
    <h3>添加自己的词</h3>
    <div class="line-input">
      <select aria-label="新词所属词类" id="newRole">${options(roles,draft.cols[0])}</select>
      <select aria-label="新词所属主题" id="newTopic">${options(topics,'general')}</select>
      <input id="newWord" maxlength="10" placeholder="最多 10 字" aria-label="新词">
      <button id="add" class="secondary">添加</button>
    </div>
    <div class="chips" id="addList"></div>
    <h3>屏蔽单词</h3>
    <div class="line-input"><input id="banWord" maxlength="10" placeholder="所有列都不再抽到这个词" aria-label="要屏蔽的词"><button id="ban" class="secondary">屏蔽</button></div>
    <div class="chips" id="blockList"></div>
    <p class="small">点击已添加或屏蔽的词可移除。所有改动仅保存在此浏览器。</p>
    <div class="row end"><button class="link" id="resetSeen">重置防重记录</button><span class="flex"></span><button class="secondary" id="restore">默认筛选</button><button id="apply" class="primary">保存并应用</button></div>
    <p id="issue" class="warning" role="status"></p>`);
  const checkboxes=[...$('checks').querySelectorAll('input')];
  const fields=[...$('roles').querySelectorAll('select')];
  function update() {
    draft.enabled=checkboxes.filter(el=>el.checked).map(el=>el.value);
    draft.cols=fields.map(el=>el.value);
    if (draft.cols.join()!==cfg.cols.join()) draft.recipe=3;
    else draft.recipe=cfg.recipe;
    const pools=makePools(index,draft);
    $('counts').textContent=draft.cols.map(r=>roles[r]+' '+pools[r].length).join('  ·  ');
    const missing=draft.cols.filter(r=>!pools[r].length);
    $('issue').textContent=missing.length?`${missing.map(r=>roles[r]).join('、')}没有可选词，请更换词类或勾选更多主题。`:'';
    $('apply').disabled=!!missing.length;
    $('addList').innerHTML=draft.added.map(({role,word,topic},i)=>`<button data-index="${i}" title="${topics[topic]}">${roles[role]} · ${escape(word)} ×</button>`).join('');
    $('blockList').innerHTML=draft.blocked.map((word,i)=>`<button data-index="${i}">${escape(word)} ×</button>`).join('');
  }
  $('checks').onchange=$('roles').onchange=update;
  function checkAll(val){checkboxes.forEach(el=>el.checked=val);update();}
  $('all').onclick=()=>checkAll(true);
  $('none').onclick=()=>checkAll(false);
  $('restore').onclick=()=>{draft.blocked=[];checkAll(true);};
  function addWord(ban) {
    const el=$(ban?'banWord':'newWord'),word=el.value.trim();
    if (!word) return toast('请先输入词语');
    if (ban) {
      if(!draft.blocked.includes(word))draft.blocked.push(word);
    } else {
      const role=$('newRole').value,topic=$('newTopic').value;
      if(draft.added.some(a=>a.role===role&&a.word===word))return toast('这个词已经添加');
      draft.added.push({role,word,topic});
      draft.blocked=draft.blocked.filter(w=>w!==word);
      if(!draft.enabled.includes(topic))toast('这个词所属的主题尚未开启');
    }
    el.value='';update();
  }
  $('add').onclick=()=>addWord(false);$('ban').onclick=()=>addWord(true);
  for (const id of ['newWord','banWord']) $(id).onkeydown=e=>{
    if(e.key==='Enter'&&!e.isComposing) {e.preventDefault();addWord(id==='banWord');}
  };
  for (const [id,prop] of [['addList','added'],['blockList','blocked']]) $(id).onclick=e=>{
    const btn=e.target.closest('[data-index]');if(!btn)return;
    draft[prop].splice(Number(btn.dataset.index),1);update();
  };
  $('resetSeen').onclick=async ()=>{
    if (confirm('重置后可能再次抽到之前的组合。历史和收藏会保留。确定重置吗？')) {
      await onReset();toast('防重记录已重置');
    }
  };
  $('apply').onclick=()=>{
    if ($('newWord').value.trim())addWord(false);
    if ($('banWord').value.trim())addWord(true);
    if ($('apply').disabled)return;
    $('dialog').close();
    if (JSON.stringify(draft)!==JSON.stringify(cfg))apply(draft);
    else toast('已保存');
  };
  update();
}
