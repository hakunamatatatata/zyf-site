import {roles,topics,makePools,makeColumnPools} from './engine.mjs';
import { $,escape,options,toast } from './ui.mjs';

export function showSettings(modal,cfg,index,apply,onReset) {
  const draft=structuredClone(cfg);
  modal('词库设置',`
    <h3>滚筒词类</h3><p class="small">展开任意一列即可多选。每列独立设置，可以在不同列勾选同一种词类。每列至少留一种。</p>
    <div id="roles">${draft.cols.map((column,i)=>`<details class="role-column">
      <summary><strong>第 ${i+1} 列</strong><span data-selected></span></summary>
      <div class="grid role-options" role="group" aria-label="第 ${i+1} 列词类">
        ${Object.entries(roles).map(([key,name])=>`<label><input type="checkbox" value="${key}" ${column.includes(key)?'checked':''}>${name}</label>`).join('')}
      </div>
    </details>`).join('')}</div>
    <div class="row"><h3 class="flex" style="margin:16px 0 8px">生活主题</h3>
      <button class="link" id="all">全选</button><button class="link" id="none">清空</button></div>
    <div class="grid checks" id="checks">${Object.entries(topics).map(([k,name])=>`<label><input type="checkbox" value="${k}" ${draft.enabled.includes(k)?'checked':''}>${name}</label>`).join('')}</div>
    <p class="small" id="counts"></p>
    <h3>添加自己的词</h3>
    <div class="line-input">
      <select aria-label="新词所属词类" id="newRole">${options(roles,draft.cols[0][0])}</select>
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
  const fields=[...$('roles').querySelectorAll('.role-column')];
  function update() {
    draft.enabled=checkboxes.filter(el=>el.checked).map(el=>el.value);
    draft.cols=fields.map(field=>[...field.querySelectorAll('input:checked')].map(el=>el.value));
    draft.recipe=draft.cols.some((column,i)=>column.join()!==cfg.cols[i].join()) ? 3 : cfg.recipe;
    const pools=makeColumnPools(draft.cols,makePools(index,draft));
    fields.forEach((field,i)=>{
      const column=draft.cols[i];
      const summary=field.querySelector('[data-selected]');
      const names=column.map(role=>roles[role]);
      summary.title=names.join('、');
      summary.textContent=names.length
        ? `${names.slice(0,3).join('、')}${names.length>3?`等 ${names.length} 类`:''} · ${pools[i].length} 词`
        : '未选词类';
    });
    $('counts').textContent='候选词按列去重，并受下方生活主题筛选影响。';
    const missing=pools.flatMap((pool,i)=>pool.length?[]:[`第 ${i+1} 列`]);
    $('issue').textContent=missing.length?`${missing.join('、')}没有可选词，请选择词类或勾选更多主题。`:'';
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
