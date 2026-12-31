import {defaults,inputs,result,gradeHelp,metrics,zones,loadPanel,showLegend,layerBar,depthBar,distance,configure,reference} from './results.js?v=baffle-v1'
import {createView,kind} from './view.js?v=baffle-v1'
import parts from './parts.js?v=baffle-v1'
import icons from './icons.js'
import {baffle,widthOf} from './baffle.js?v=baffle-v1'
const $=s=>document.querySelector(s),$$=s=>Array.from(document.querySelectorAll(s))
// Only action, preset and part keys. Never include plan contents, names or input values.
function track(target,name='lab_action'){
  document.dispatchEvent(new CustomEvent('site:action',{detail:{name,target}}))
}
function icon(name){
  return `<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${icons[name].map(([tag,attrs])=>`<${tag} ${Object.entries(attrs).map(([k,v])=>k+'="'+v+'"').join(' ')}/>`).join('')}</svg>`
}
$$('[data-i]').forEach(o=>{if(!o.textContent.trim())o.classList.add('iconOnly');o.insertAdjacentHTML('afterbegin',icon(o.dataset.i))})
let timer
function tip(str){const t=$('#toast');t.textContent=str;t.hidden=false;clearTimeout(timer);timer=setTimeout(()=>t.hidden=true,2400)}
const keys=Object.keys(parts),fans=keys.filter(k=>parts[k][4]),caseFans=fans.filter(k=>!['frontFan','centerFan'].includes(k))
const categories=[
 ['机箱风扇','Fan',caseFans],
 ['CPU 散热','Heater',['tower','frontFan','centerFan']],
 ['风道导流','PanelTop',['baffle']],
 ['主板与核心硬件','CircuitBoard',['board','cpu','ramA','ramB','ssd','shield1','shield2','gpu']],
 ['电源与线材','Cable',['psu','bracket','atx','eps','gpuCable','mains']],
 ['外壳与防尘网','Box',['glass','front','frontFilter','top','topFilter','base','baseFilter','side','handle','feet','io','frame']],
 ['PCIe 挡板','AlignJustify',keys.filter(k=>k.startsWith('slot'))]
]
const init=()=>({version:4,baffleWidth:baffle.defaultWidth,thermal:{...defaults},on:Object.fromEntries(keys.map(k=>[k,!['glass','aux','slot1','slot2'].includes(k)])),slots:[true,true],flip:Object.fromEntries(fans.map(k=>[k,false])),rpm:Object.fromEntries(fans.map(k=>[k,parts[k][4][6]]))})
let state=init(),hist=[],future=[],expanded=new Set([0,1]),page='parts',offOnly=false,viewer,saveSpeed={},savedBeforeGPU=null
const ui={layer:"fluid",axis:1,slice:43,labels:true,tab:"fans",focusZone:null,solution:null,flow:false,dims:false,solo:null,sel:null,spread:0,spin:false}
const dirText=k=>({in:'进风',out:'排风',through:state.flip[k]?'向前':'向后'})[kind(k,state)]
const dirIcon=k=>state.flip[k]?'ArrowRight':'ArrowLeft'
const badge=k=>parts[k][4]&&state.on[k]?state.rpm[k]?`<span class="badge ${kind(k,state)}">${dirText(k)}</span>`:'<span class="badge">停转</span>':!state.on[k]?'<span class="badge">未装</span>':''
const toggle=k=>`<button data-toggle="${k}" class="toggle" aria-label="${state.on[k]?'拆下':'装上'}${parts[k][0]}">${state.on[k]?'拆下':'装上'}</button>`
function count(){
  const n=keys.filter(k=>state.on[k]).length
  $('#count').textContent=n
  $('#removed b').textContent=keys.length-n
}
function tree(){
  const query=$('#query').value.toLowerCase().trim()
  $('#clear').hidden=!query
  $('#offOnly').classList.toggle('active',offOnly)
  $('#offOnly').title=offOnly?'显示全部配件':'只看未安装配件'
  $('#list').innerHTML=categories.map(([title,ic,ids],i)=>{
    const rows=ids.filter(k=>(!offOnly||!state.on[k])&&[title,...parts[k].slice(0,2),k].join(' ').toLowerCase().includes(query))
    if(!rows.length)return ''
    let open=!!query||offOnly||expanded.has(i)
    return `<div class="section ${open?'open':''}"><button class="title" data-cat="${i}" aria-expanded="${open}">${icon(ic)}${title}<span class="grow"></span><b>${ids.filter(k=>state.on[k]).length} / ${ids.length}</b>${icon(open?'ChevronDown':'ChevronRight')}</button>${open?rows.map(k=>`<div class="row ${state.on[k]?'':'off'} ${k===ui.sel?'selected':''}" data-k="${k}"><button class="rowInside" data-pick="${k}" title="${parts[k][1]}">${icon(parts[k][2])}<span>${parts[k][0]}</span></button>${badge(k)}${toggle(k)}</div>`).join(''):''}</div>`
  }).join('')||'<div class="empty">没有符合条件的配件</div>'
}
function drawSel(){
  const k=ui.sel,el=$('#selection')
  el.hidden=!k||page!=='parts'
  if(el.hidden)return
  const [name,desc,ic]=parts[k]
  el.innerHTML=`<div class="sel-title">${icon(ic)}<b>${name}</b><span class="grow"></span><button title="取消选择" data-act="cancel">${icon('X')}</button></div><p>${desc}</p>
    <div class="actions"><button class="line" data-act="focus" ${!state.on[k]&&!ui.solo?'disabled':''}>${icon('Focus')}聚焦</button><button class="line" data-act="solo">${icon('ScanEye')}${ui.solo?'返回整机':'单独查看'}</button><button class="alt" data-toggle="${k}">${icon(state.on[k]?'Minus':'Plus')}${state.on[k]?'拆下':'装上'}</button></div>`
}
function rpmCap(k){return k==='frontFan'?2000:1500}
function fanRow(k){
  const [name,desc]=parts[k],run=state.on[k]&&state.rpm[k]
  return `<div data-k="${k}" class="fanRow ${k===ui.sel?'selected':''} ${state.on[k]?'':'off'}">
  <div class="fanTitle"><button title="${desc}" class="name" data-pick="${k}">${icon('Fan')}${name}</button>
  ${state.on[k]?`<button class="badge ${kind(k,state)}" title="翻转风扇安装方向" data-flip="${k}">${icon(parts[k][4][3]?'ArrowLeftRight':'ArrowUpDown')} ${dirText(k)}</button>`:''}${toggle(k)}</div>
  ${state.on[k]?`<div class="range"><button data-pause="${k}" title="${run?'停转':'启动'}">${icon(run?'Pause':'Play')}</button><input type="range" min="0" max="${rpmCap(k)}" step="50" value="${state.rpm[k]}" aria-label="${name} 转速" data-speed="${k}"><output>${state.rpm[k]} RPM</output></div>`:''}</div>`
}

function air(){
  const num=d=>caseFans.filter(k=>state.on[k]&&state.rpm[k]&&kind(k,state)===d).length
  const s=ui.solution
  $('#metrics').innerHTML=metrics(s,state,icon,ui.tab)
  const alerts=s.warnings.map(t=>'<p class="heatWarning">'+t+'</p>').join('')
  const live=ui.tab==='load'?loadPanel(state):ui.tab==='zones'?zones(s,ui):
    `<div class="stat"><span><b style="color:var(--teal)">${num('in')}</b>进风</span><span><b style="color:#d96326">${num('out')}</b>排风</span><button data-toggle="glass">${state.on.glass?'拆下侧玻':'装上侧玻'}</button></div>
    <div class="hardwareNote"><b>已按本次装机更新</b><span>RTX 5060 Ti WINDFORCE MAX OC 8G</span><span>顶部 3 扇 · 底部 3 扇 · 电源前进上出</span></div>
    <div class="bar presets"><button class="line" data-preset="photo">实机布局</button><button class="line" data-preset="up">下进上出</button><button class="line" data-preset="mix">前进后出</button><button class="line" data-preset="back">后方进风</button></div>
    <div class="tipline">点击风向翻转安装，拖动滑块改变假定转速。</div>
    ${caseFans.map(fanRow).join('')}<h3>双塔散热器</h3>${['frontFan','centerFan'].map(fanRow).join('')}
    <p class="explain">顶部与底部按反叶外观暂设进风，后扇暂设排风，可逐把翻转确认。电源按你确认的前进上出，显卡由下方吸气并向散热片边缘排热。RPM 均为假定值。</p>`
  $('#airPanel').innerHTML=`<button id="compare">${icon('Split')}<b>视频风道对比</b><span>前进风 / 后进风</span>${icon('ChevronRight')}</button><div class="baffleControl"><div><b>斜引流挡板</b><small>按红线定位 · 局部分隔上下气流</small></div><button class="line" data-toggle="baffle" aria-pressed="${state.on.baffle}">${state.on.baffle?'拆下挡板':'安装挡板'}</button></div><label class="baffleWidth"><span>挡板宽度（纵深）</span><input aria-label="挡板宽度" type="range" data-baffle-width="true" min="${baffle.minWidth}" max="${baffle.maxWidth}" step="5" value="${state.baffleWidth}" ${state.on.baffle?'':'disabled'}><output>${state.baffleWidth} mm</output></label>${alerts}${live}`
}
function thermalUI(){
  const active=ui.flow&&page==='air'
  $('#stage').classList.toggle('sim',active)
  $('#legend').hidden=$('#layerTools').hidden=!active
  $('#depth').hidden=!active||ui.layer==='arrows'
  if(active){
    $('#legend').innerHTML=showLegend(ui.solution,ui)
    $('#layerTools').innerHTML=layerBar(ui,icon)
    $('#depth').innerHTML=depthBar(ui)
  }
}

function refresh(){
  count();drawSel()
  const isAir=page==='air'
  $('#list').hidden=$('#tools').hidden=$('footer').hidden=isAir
  $('#airPanel').hidden=!isAir
  $('#parts').classList.toggle('active',!isAir);$('#air').classList.toggle('active',isAir)
  $('#metrics').hidden=!isAir
  ui.solution=isAir?result(state):null
  if(ui.focusZone&&!ui.solution?.zones.some(z=>z.id===ui.focusZone))ui.focusZone=null
  if(isAir)air();else tree()
  thermalUI()
  $('#undo').disabled=!hist.length;$('#redo').disabled=!future.length

  $('#animate').innerHTML=icon(ui.spin?'Pause':'Play')+(ui.spin?'暂停':'运转')
  $('#soloBar').hidden=!ui.solo
  if(ui.solo)$('#soloBar span').textContent=parts[ui.solo][0]+(state.on[ui.solo]?'':' · 未安装')
  $('#spread').hidden=!ui.spread
  for(const [id,k] of [['wind','flow'],['measure','dims'],['explode','spread'],['animate','spin']])$('#'+id).classList.toggle('active',!!ui[k])
  viewer?.update(state,ui)
}
function snapshot(){return JSON.stringify(state)}
function remember(prev){
  if(prev===snapshot())return
  hist.push(prev);if(hist.length>80)hist.shift()
  future=[]
}
function change(fn){const prev=snapshot();fn();remember(prev);refresh()}
function undo(redo=false){
  const q=redo?future:hist
  if(!q.length)return
  ;(redo?hist:future).push(snapshot());state=JSON.parse(q.pop());refresh()
}
function togglePart(k){
  change(()=>{
    const on=state.on
    on[k]=!on[k]
    let detail=''
    if(k==='gpu'){
      if(on[k]){
        on.gpuCable=true
        state.slots=[on.slot1,on.slot2]
        on.slot1=on.slot2=false;detail='，已让出前两块挡板的位置'
      }else{
        on.gpuCable=false
        ;[on.slot1,on.slot2]=state.slots??[true,true];delete state.slots
      }
    }else if(on[k]&&['slot1','slot2'].includes(k)&&on.gpu){
      on.gpu=on.gpuCable=false;delete state.slots;detail='，已移除冲突的显卡'
    }
    tip((on[k]?'已装上 ':'已拆下 ')+parts[k][0]+detail)
  })
  track(k,state.on[k]?'lab_install':'lab_remove')
}
function orient(name){$$('[data-view]').forEach(o=>o.classList.toggle('active',o.dataset.view===name))}
function fit(name='home',immediate=false){viewer?.fit(name,immediate);orient(name)}
function unclutter(){
  ui.spread=0;ui.solo=null;ui.flow=false
}
function pick(k,solo=false,scroll=true){
  let prev=ui.solo
  if(!k&&prev){exitSolo();return}
  ui.sel=k
  if(k){
    if(solo||prev){unclutter();ui.solo=k;page='parts'}
    if(!parts[k][4]){
      if(page==='air'){ui.flow=false;ui.spin=false}
      page='parts'
    }else if(page==='air')ui.tab='fans'
    if(scroll){offOnly=false;$('#query').value=''}
    expanded.add(categories.findIndex(a=>a[2].includes(k)))
  }
  refresh()
  if(ui.solo)fit('home')
  if(scroll&&k)$('#'+(page==='air'?'airPanel':'list')+' [data-k="'+k+'"]')?.scrollIntoView({block:'nearest'})
}
function exitSolo(){ui.solo=null;refresh();fit('home')}
function preset(mode){
  change(()=>{configure(state,mode);ui.flow=true;ui.sel=null;ui.focusZone=null;ui.tab='fans'})
  track(mode,'lab_preset')
  $('#airPanel').scrollTop=0
  tip('已更新风扇配置，其他配件保持不变')
}
function goAir(){
  if(page!=='air')track('air')
  unclutter();page='air';ui.flow=true;ui.spin=true;ui.dims=false;ui.focusZone=null
  if(!parts[ui.sel]?.[4])ui.sel=null
  refresh();fit(viewer?.name||'home')
}
function goParts(){
  const wasFlow=ui.flow
  if(page==='air'){ui.flow=false;ui.spin=false;track('parts')}
  page='parts';refresh()
  if(wasFlow&&!ui.flow)fit(viewer?.name||'home')
}
$('#parts').onclick=goParts;$('#air').onclick=goAir
$('#wind').onclick=()=>ui.flow?goParts():goAir()
$('#animate').onclick=()=>{ui.spin=!ui.spin;refresh()}
$('#measure').onclick=()=>{
  ui.spread=0;ui.dims=!ui.dims;refresh();fit(viewer.name)
  if(ui.dims){track('measure');tip(ui.solo?'当前配件模型包围尺寸':'箱体尺寸 · 不含提手、脚垫和突出件')}
}
$('#explode').onclick=()=>{
  const on=!!ui.spread
  unclutter();page='parts';ui.dims=false;ui.spread=on?0:+$('#spread input').value/100||.62
  refresh();fit(viewer.name||'home')
  if(ui.spread)track('explode')
}
$('#spread input').oninput=e=>{
  ui.spread=Math.max(1,+e.target.value)/100;$('#spread output').textContent=(ui.spread*100).toFixed(0)+'%'
  viewer.update(state,ui);fit(viewer.name,true)
}
$('#soloOff').onclick=exitSolo
$('#query').oninput=tree
$('#clear').onclick=()=>{$('#query').value='';tree()}
$('#removed').onclick=$('#offOnly').onclick=()=>{offOnly=!offOnly;$('#query').value='';tree();$('#list').scrollTop=0}
$('#undo').onclick=()=>undo();$('#redo').onclick=()=>undo(true)
$('#reset').onclick=()=>{
  change(()=>{state=init();ui.sel=null;unclutter();ui.dims=ui.spin=false;page='parts';offOnly=false;$('#query').value='';expanded=new Set([0,1])})
  $('#list').scrollTop=0;fit();tip('已还原含挡板的基准布局，可撤销')
  track('reset')
}
$('#plus').onclick=()=>viewer.zoom(.8);$('#minus').onclick=()=>viewer.zoom(1.25)
$('#fit').onclick=()=>fit(viewer.name)
$$('[data-view]').forEach(el=>el.onclick=()=>fit(el.dataset.view))
$('aside').addEventListener('click',e=>{
  const b=e.target.closest('button')
  if(!b)return
  const {cat,toggle,act,pick:k,flip,pause,preset:ps,tab,loadcase,zone}=b.dataset
  if(tab){
    if(tab!==ui.tab)track(tab)
    ui.tab=tab;ui.focusZone=null;refresh();$('#airPanel').scrollTop=0;return
  }
  if(b.id==='compare'){
    reference(state,modal)
    track('compare')
    db.querySelectorAll('[data-apply]').forEach(el=>el.onclick=()=>{dlg.close();preset(el.dataset.apply)})
    return
  }
  if(b.id==='scoreHelp'){
    const ranked=[['photo','实机布局'],['up','下进上出'],['mix','前进后出'],['front','视频 A · 前进'],['back','视频 B · 后进']].map(([id,name])=>{
      const s=result(configure(structuredClone(state),id))
      return {id,name,s}
    }).sort((a,b)=>b.s.grade.value-a.s.grade.value)
    const number=v=>v==null?'—':v.toFixed(1)+' °C'
    modal('风道散热指数 · 当前 '+(ui.solution.grade.value??'—')+' 分',
      '<h3>同一硬件与负载下的预设对比</h3><p>显卡和电源都已纳入当前装机。点击方案名可应用对应设置，小分差可能落在模型误差内。</p><div class="rankScroll"><table class="heatTable ranks"><thead><tr><th>方案</th><th>CPU 封装</th><th>显卡核心</th><th>电源进气</th><th>指数</th></tr></thead><tbody>'+
      [{name:'当前设置',s:ui.solution},...ranked].map(({name,s,id})=>'<tr><td>'+(id?'<button data-rank="'+id+'">'+name+'</button>':name)+'</td><td>'+number(s.cpuTemp)+'</td><td>'+number(s.gpuTemp)+'</td><td>'+number(s.psuInlet)+'</td><td>'+(s.grade.value??'—')+'</td></tr>').join('')+
      '</tbody></table></div><h3>当前方案分项</h3>'+gradeHelp(ui.solution))
    db.querySelectorAll('[data-rank]').forEach(el=>el.onclick=()=>{dlg.close();preset(el.dataset.rank)})
    track('score')
    return
  }
  if(loadcase){
    const [cpu,gpu,board]=({idle:[20,15,12],typical:[125,160,25],high:[220,180,40]})[loadcase]
    change(()=>Object.assign(state.thermal,{cpu,gpu,board}));track('power');return
  }
  if(zone){
    ui.focusZone=zone===ui.focusZone?null:zone
    ui.labels=true;ui.dims=false
    if(ui.focusZone&&ui.layer!=='arrows'){
      const pos=ui.solution.zones.find(z=>z.id===zone).pos
      ui.slice=Math.min(98,Math.max(2,Math.round(pos[ui.axis]/[425,225,425][ui.axis]*100)))
    }
    refresh();return
  }
  if(cat!==undefined){
    if(offOnly||$('#query').value){offOnly=false;$('#query').value='';expanded.add(+cat)}
    else if(expanded.has(+cat))expanded.delete(+cat);else expanded.add(+cat)
    tree()
  }else if(toggle)togglePart(toggle)
  else if(k)pick(ui.sel===k&&!ui.solo?null:k,false,false)
  else if(act==='cancel'){if(ui.solo)exitSolo();pick(null)}
  else if(act==='focus'){viewer.focus(ui.sel);orient(null)}
  else if(act==='solo'){if(ui.solo)exitSolo();else pick(ui.sel,true)}
  else if(flip){
    change(()=>{state.flip[flip]=!state.flip[flip];ui.flow=true})
    track('fan_flip')
  }else if(pause){
    change(()=>{
      if(state.rpm[pause]){saveSpeed[pause]=state.rpm[pause];state.rpm[pause]=0}
      else state.rpm[pause]=saveSpeed[pause]||parts[pause][4][6]
    })
    track('fan_speed')
  }
  else if(ps)preset(ps)
})
let rpmPrev,sliding
$('#airPanel').oninput=e=>{
  const {speed,heat,baffleWidth}=e.target.dataset
  if(!speed&&!heat&&!baffleWidth)return
  rpmPrev??=snapshot()
  if(baffleWidth)state.baffleWidth=widthOf(+e.target.value)
  else if(speed)state.rpm[speed]=+e.target.value
  else state.thermal[heat]=+e.target.value
  e.target.nextElementSibling.textContent=e.target.value+(baffleWidth?' mm':speed?' RPM':heat==='ambient'?' °C':' W')
  clearTimeout(sliding)
  sliding=setTimeout(()=>{
    if(page!=='air')return
    ui.solution=result(state)
    $('#metrics').innerHTML=metrics(ui.solution,state,icon,ui.tab)
    $('#legend').innerHTML=showLegend(ui.solution,ui)
    viewer.update(state,ui)
  },120)
}
$('#airPanel').onchange=e=>{
  if(rpmPrev){
    if(rpmPrev!==snapshot())track(e.target.dataset.baffleWidth?'baffle_width':e.target.dataset.speed?'fan_speed':'power')
    clearTimeout(sliding);remember(rpmPrev);rpmPrev=null;refresh()
  }
}
$('#layerTools').onclick=e=>{
  const button=e.target.closest('button')
  if(!button)return
  if(button.id==='probeToggle'){ui.labels=!ui.labels;ui.focusZone=null}
  else if(ui.layer!==button.dataset.layer){
    ui.layer=button.dataset.layer
    track(ui.layer)
  }
  ui.dims=false
  thermalUI();viewer.update(state,ui)
}
$('#depth').oninput=e=>{
  if(e.target.id==='cut'){
    ui.slice=+e.target.value
    e.target.nextElementSibling.textContent=distance(ui)
    viewer.update(state,ui)
  }
}
$('#depth').onchange=e=>{
  if(e.target.id==='cut'||e.target.id==='axis')track('slice')
  if(e.target.id!=='axis')return
  ui.axis=+e.target.value;ui.slice=50
  thermalUI();viewer.update(state,ui)
  fit(['front','left','top'][ui.axis])
}

function full(){
  const expanded=document.body.classList.toggle('expanded')
  $('#full').innerHTML=icon(expanded?'Minimize':'Maximize')
  $('#full').title=expanded?'退出全屏 · Esc':'全屏视图 · F'
  if(expanded)document.documentElement.requestFullscreen?.().catch(()=>{})
  else if(document.fullscreenElement)document.exitFullscreen()
}
$('#full').onclick=full
document.onfullscreenchange=()=>{if(!document.fullscreenElement&&document.body.classList.contains('expanded'))full()}
document.onkeydown=e=>{
  if($('dialog[open]')||e.target.tagName==='INPUT')return
  if(e.key==='Escape'){
    if(document.body.classList.contains('expanded'))full()
    else if(ui.solo)exitSolo()
    else pick(null)
  }else if(e.key==='Delete'&&ui.sel&&state.on[ui.sel])togglePart(ui.sel)
  else if(e.ctrlKey&&e.key.toLowerCase()==='z'){e.preventDefault();undo(e.shiftKey)}
  else if(e.ctrlKey&&e.key.toLowerCase()==='y'){e.preventDefault();undo(true)}
  else if(e.key==='Home')fit()
  else if(e.key.toLowerCase()==='f'&&!e.ctrlKey)full()
}
const dlg=$('#dlg'),db=$('#dialogbody')
$('.modalHead button').onclick=()=>dlg.close()
function modal(title,html){
  $('.modalHead h2').textContent=title
  db.innerHTML=html
  db.scrollTop=0
  if(!dlg.open)dlg.showModal()
}
function download(href,filename){
  const a=document.createElement('a');a.href=href;a.download=filename;a.click()
}
$('#photo').onclick=()=>{download(viewer.shot(),'QUBE540-'+Date.now()+'.png');track('snapshot')}
const slot='q540-studio-plans-v1'
let plans=[]
try{plans=JSON.parse(localStorage.getItem(slot)||'[]')}catch{}
const escapeHTML=s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
function store(){
  try{localStorage.setItem(slot,JSON.stringify(plans));return true}
  catch{tip('浏览器无法持久保存，请导出 JSON 文件');return false}
}
function exported(data=state){
  const tmp=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:'application/json'}))
  download(tmp,'QUBE540-'+Date.now()+'.json')
  setTimeout(()=>URL.revokeObjectURL(tmp),5000)
  track('export')
}
$('#save').onclick=()=>{
  modal('保存方案',`<form><input id="name" maxlength="50" required value="风道方案 ${plans.length+1}"><p>保存在当前浏览器。包含配件、风向、转速、室温和热负载，可在「我的方案」中导出文件。</p><div class="actions"><button type="button" class="line" id="savejson">导出 JSON</button><button class="primary">保存到本机</button></div></form>`)
  $('#name').select()
  $('#savejson').onclick=()=>exported()
  db.querySelector('form').onsubmit=e=>{
    e.preventDefault();const name=$('#name').value.trim();if(!name)return
    plans.unshift({name,data:JSON.parse(snapshot()),time:new Date().toLocaleString('zh-CN',{hour12:false})})
    dlg.close();if(store()){tip('已保存「'+name+'」');track('save')}
  }
}
function loadPlan(data){
  const next=init()
  next.baffleWidth=widthOf(data?.baffleWidth)
  for(const k of keys){
    if(k==='baffle'&&data?.on?.baffle===undefined){next.on.baffle=false;continue}
    if(k==='top3'&&data?.on?.top3===undefined){next.on.top3=false;continue}
    if(k==='gpuCable'&&data?.on?.gpuCable===undefined){next.on.gpuCable=!!data?.on?.gpu;continue}
    if(typeof data?.on?.[k]!=='boolean')throw Error()
    next.on[k]=data.on[k]
    if(!parts[k][4])continue
    if(!Number.isFinite(data.rpm[k])||typeof data.flip[k]!=='boolean')throw Error()
    next.flip[k]=data.flip[k];next.rpm[k]=Math.min(rpmCap(k),Math.max(0,Math.round(data.rpm[k])))
  }
  for(const [k,,lo,hi] of inputs){
    const v=data.thermal?.[k]
    if(Number.isFinite(v))next.thermal[k]=Math.max(lo,Math.min(hi,Math.round(v)))
  }
  if(next.on.gpu){next.on.slot1=next.on.slot2=false;next.slots=[data.slots?.[0]!==false,data.slots?.[1]!==false]}
  change(()=>{state=next;ui.sel=null;ui.solo=null;ui.spread=0;offOnly=false;$('#query').value=''})
  dlg.close();fit();tip('方案已载入')
}
$('#plans').onclick=()=>{
  modal('我的方案',`<div class="bar"><button id="importer" class="line">${icon('Upload')}导入 JSON</button><button id="exporter" class="line">${icon('Download')}导出当前配置</button></div>
    ${plans.map(({name,time,data},i)=>`<div class="plan"><div><b>${escapeHTML(name)}</b><small>${escapeHTML(time)} · ${keys.filter(k=>data.on[k]).length} 件</small></div><button class="line" data-load="${i}">载入</button><button data-file="${i}" title="导出">${icon('Download')}</button><button data-del="${i}" title="删除">${icon('Trash2')}</button></div>`).join('')||'<p class="empty">还没有保存方案</p>'}`)
  $('#exporter').onclick=()=>exported();$('#importer').onclick=()=>$('#upload').click()
  $$('[data-load]').forEach(el=>el.onclick=()=>{loadPlan(plans[el.dataset.load].data);track('restore')})
  $$('[data-file]').forEach(el=>el.onclick=()=>exported(plans[el.dataset.file].data))
  $$('[data-del]').forEach(el=>el.onclick=()=>{
    el.textContent='确认删除';el.onclick=()=>{plans.splice(+el.dataset.del,1);store();$('#plans').click()}
  })
}
$('#upload').onchange=async e=>{
  const f=e.target.files[0];e.target.value='';if(!f)return
  try{if(f.size>65536)throw Error();loadPlan(JSON.parse(await f.text()));track('import')}
  catch{dlg.close();tip('无法载入，请使用本页导出的 JSON 配置')}
}
$('#help').onclick=()=>modal('使用说明与建模依据',`<h3>如何拆装</h3><p>点选模型或清单中的配件，使用「拆下」或「装上」。双击实物可单独查看，也可以搜索被遮挡的 CPU、内存和固态硬盘。透明玻璃允许穿透点选，请从清单拆装。显卡会占用两个挡板位。其余部件可自由组合，未强制机械装配次序。</p>
<h3>斜引流挡板</h3><p>按红线位置估算，挡板从主板右侧斜向电源支架，两端折边。展开约 95 mm，纵深默认 160 mm，可用滑动条在 20–180 mm 调节，厚 1.6 mm。挡板局部分隔上下气流，边缘仍有间隙。风道页可直接安装、拆下，拆装或调宽都会重新计算气流、温度与评分。薄板通过封闭穿板网格面处理，未求解板材导热。</p><h3>本次装机</h3><p>已安装技嘉 RTX 5060 Ti WINDFORCE MAX OC 8G，外形按厂商 208 × 120 × 40 mm，双风扇、单 8 针供电，顶部 3 把、底部 3 把风扇。电源前进风、顶部排风。GPU 散热器及线材细节按照片近似。<a href="https://www.gigabyte.com/Graphics-Card/GV-N506TWF2MAX-OC-8GD/sp" target="_blank" rel="noopener">技嘉官方规格</a></p>
<h3>怎样对比风道</h3><p>点击进排风标签翻转风扇。照片不能完全确认气流方向，顶部、底部暂按反叶进风、后扇暂按排风。顶部前扇进风可能与电源出风相向，使用「下进上出」与「实机布局」对比。测试封箱时请装上玻璃。保存、切换方案或撤销可以恢复每次调整。</p>
<h3>尺寸与误差</h3><p>采用毫米实尺。机身长宽高 425 × 225 × 425 mm，含提手、脚座和突出件 438.5 × 225 × 492.1 mm。以厂商标称外形、公开三维文件和装机照为依据。未实测的孔位、线束、风扇细节和零件间距为近似值。单件尺寸显示建模包围盒，可能含附件。</p>
<h3>如何读图</h3><p>流体模式下，流动的亮线代表空气，颜色代表温度。热切片会增强温度颜色并显示平面内的速度方向，悬停查看该位置的空气估温。用下方滑块沿 X、Y、Z 方向切开机箱。区域标签给出单点或附近网格平均值。点击「风道散热指数」查看公式与明细。</p>
<h3>模拟范围</h3><p>12.5 mm 网格近似求解流动与稳态热输运。动画使用放慢的示踪粒子，不模拟开机升温时间。风扇特性、混合强度和芯片热阻为假设值。未标定真实散热器、滤网阻力、风扇曲线或降频行为。没有读取传感器，也不会控制真实主机。</p>
<h3>资料与快捷键</h3><p><a href="https://www.coolermaster.com/en-global/products/qube-540.html" target="_blank" rel="noopener">酷冷 QUBE 540</a>　<a href="https://legacy.coolermaster.com/en-global/events/freeform2-open-source-architecture/" target="_blank" rel="noopener">FreeForm 2.0 三维参考</a>　<a href="https://www.thermalright.com/product/peerless-assassin-140-se/" target="_blank" rel="noopener">PA140 SE</a>　<a href="https://www.gigabyte.com/Motherboard/Z890-GAMING-X-WIFI7/sp" target="_blank" rel="noopener">Z890</a>。</p><p>Home 恢复视角　F 全屏　Delete 拆下<br>Ctrl Z 撤销　Ctrl Shift Z 重做　Esc 返回</p>`)
async function start(){
  try{
    viewer=await createView(pick,()=>orient(null))
    if(location.hash!=='#parts'){page='air';ui.flow=true;ui.spin=true}
    refresh();fit('home',true)
    $('#loading').hidden=true
    track('ready')
  }catch(err){
    console.error(err)
    $('#loading span').textContent=/WebGL/i.test(err.message)
      ? '无法启动 3D 视图，请使用支持 WebGL 2 的浏览器并开启硬件加速。'
      : 'DecompressionStream' in window
        ? '模型载入失败，请检查网络后重试。'
        : '浏览器不支持模型解压，请更新浏览器后再试。'
    $('#loading a').hidden=false
  }
}
start()
