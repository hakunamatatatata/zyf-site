import {solve} from './flow.js?v=installed-5060ti'
import parts from './parts.js?v=installed-5060ti'
import {gradient,tempColor} from './palette.js'
import {drawComparison} from './comparison.js?v=installed-5060ti'
const cache=new Map()
export const defaults={ambient:22,cpu:125,gpu:180,board:25}
export const inputs=[
  ['ambient','室温',10,40,1,'°C'],
  ['cpu','CPU 功耗',0,250,5,'W'],
  ['gpu','独显功耗',0,250,5,'W'],
  ['board','板载与存储',0,60,1,'W']
]
export function result(state){
  const key=JSON.stringify([state.on,state.flip,state.rpm,state.thermal])
  if(cache.has(key))return cache.get(key)
  const s=solve(state,parts)
  s.grade=grade(s,state)
  if(cache.size>=6)cache.delete(cache.keys().next().value)
  cache.set(key,s)
  return s
}
const fix=v=>Number.isFinite(v)?v.toFixed(1):'—'
const degree=v=>Number.isFinite(v)?fix(v)+' °C':'—'
function grade(s,state){
  const d=state.thermal
  const terms=[]
  function add(title,weight,delta,span){
    if(!Number.isFinite(delta))return
    terms.push({title,weight,delta,span,value:100*Math.max(0,1-Math.max(0,delta)/span)})
  }
  if(d.cpu&&s.cpuTemp!=null)add('CPU 散热',35,s.cpuTemp-s.ambient-.20*d.cpu,40)
  if(d.gpu&&s.gpuInlet!=null)add('显卡进气',20,s.gpuInlet-s.ambient,12)
  add('高温区域',25,s.airP95-s.ambient,16)
  add('整体换热',20,s.airMean-s.ambient,10)
  const weight=terms.reduce((a,b)=>a+b.weight,0)
  let value=Math.round(terms.reduce((a,b)=>a+b.weight*b.value,0)/weight)
  let reason=''
  if(!state.on.frame)reason='装上框架后可评分'
  else if(!state.on.board||!state.on.cpu||!state.on.tower||!state.on.psu)reason='恢复主板、CPU、双塔和电源后可评分'
  else if(d.cpu+(state.on.gpu?d.gpu:0)+d.board<15)reason='设定至少 15 W 总负载后可评分'
  else if(!Number.isFinite(value))reason='本次计算无法评分'
  if(reason)value=null
  return {terms,value,reason,weight}
}
const tone=v=>v==null?'#8794a0':v>=75?'#008f82':v>=50?'#d58219':'#d34d33'
export function gradeHelp(s){
  const {terms,value,weight,reason}=s.grade
  return `<p>分数越高，当前负载下的估算温升越小。请固定室温、功耗与硬件，只改变风向、转速或侧板来比较。分值使用自定义权重，未经实机标定。</p>
  <table class="heatTable"><thead><tr><th>项目</th><th>权重</th><th>扣分温差</th><th>分项</th></tr></thead><tbody>
  ${terms.map(r=>`<tr><td>${r.title}</td><td>${(r.weight/weight*100).toFixed(1)}%</td><td>${degree(Math.max(0,r.delta))}</td><td>${Math.round(r.value)}</td></tr>`).join('')}
  <tr><th>加权总分</th><td colspan="3">${value??reason}</td></tr></tbody></table>
  <p>各项从 100 分起，扣分温差每达到对应量程的 1% 扣 1 分，最低 0 分。CPU 用封装估温减去室温，再扣除假设的理想散热温升 0.20 °C/W × CPU 功耗，量程 40 °C。显卡进气、空气第 95 百分位和空气均温都用相对室温的温升，量程依次为 12、16、10 °C。</p>
  <p>原始权重依次为 35%、20%、25%、20%。未装显卡或某芯片功耗为零时移除相应项，其他权重按比例放大。分数不评估噪声、积尘或功耗，不能用来判断硬件是否安全。</p>`
}
export function metrics(s,state,icon,tab){
  const {value,reason}=s.grade
  return `<div class="scorebox">
    <div class="gauge" style="--v:${value??0}%;--tone:${tone(value)}"><b id="score">${value??'—'}</b><small>/ 100</small></div>
    <div class="scoretext"><button id="scoreHelp" title="对比五套风道，查看评分公式与分项">风道散热指数 ${icon('Info')}</button>
    <div>${reason||`室温 ${s.ambient} °C　·　约 ${Math.round(s.totalWatts)} W 热负载`}</div>
    <small>稳态估算 · 未接入传感器</small></div>
  </div>
  <div class="thermals">${[['双塔进气',s.cpuInlet],['CPU 封装',s.cpuTemp],['显卡进气',s.gpuInlet],['显卡核心',s.gpuTemp],['电源前进气',s.psuInlet],['电源上出气',s.psuOutlet]].map(([k,v])=>`<div><span>${k}</span><b>${fix(v)}${v==null?'':'<small>°C</small>'}</b></div>`).join('')}</div>
  <div class="switcher">${[['fans','风扇设置'],['load','热负载'],['zones','各区温度']].map(([k,t])=>`<button data-tab="${k}" class="${k===tab?'active':''}">${t}</button>`).join('')}</div>`
}
export function zones(s,ui){
  return `<div class="zones"><p>点选区域，在模型中定位该处的空气温度。</p>${s.zones.filter(z=>Number.isFinite(z.temp)).map(z=>`<button class="zrow ${ui.focusZone===z.id?'chosen':''}" data-zone="${z.id}"><i style="background:${tempColor(z.temp,s)}"></i><span>${z.label}</span><em>+${fix(z.temp-s.ambient)}°</em><b>${degree(z.temp)}</b></button>`).join('')}
  <div class="valuePair">全箱空气均温<b>${degree(s.airMean)}</b></div>
  <div class="valuePair">最高网格气温<b>${degree(s.airMax)}</b></div>
  <div class="valuePair">CPU 封装估温<b>${degree(s.cpuTemp)}</b></div>
  <div class="valuePair">显卡核心估温<b>${degree(s.gpuTemp)}</b></div>
  <p>空气 P95 是 95% 空气网格不超过的温度。测点取周围空气，最高网格气温可能高于任何一个测点。封装与核心温度另按热阻估算。</p></div>`
}
export function loadPanel(state){
  return `<div class="bar"><button data-loadcase="idle" class="line">轻载</button><button class="line" data-loadcase="typical">常用</button><button class="line" data-loadcase="high">重载</button></div>
  <div class="valuePair">技嘉 RTX 5060 Ti · 8G<button class="line" data-toggle="gpu">${state.on.gpu?'拆下':'装上'}</button></div>
  ${inputs.map(([k,name,min,max,step,unit])=>{
    const off=k==='gpu'&&!state.on.gpu||k==='cpu'&&(!state.on.cpu||!state.on.tower)||k==='board'&&!state.on.board
    return `<label class="loadRow"><span>${name}</span><input aria-label="${name}" type="range" data-heat="${k}" min="${min}" max="${max}" step="${step}" value="${state.thermal[k]}" ${off?'disabled':''}><output>${off?'停用':state.thermal[k]+' '+unit}</output></label>`
  }).join('')}
  <p class="explain">新照片中的独显已默认安装。显卡默认按 180 W 持续负载估算，可按实测板卡功耗调整。电源按 92% 效率估算损耗，前进上出独立换热。温度均未经实机标定。</p>`
}
export function showLegend(s,ui){
  if(ui.layer==='arrows')return '<div class="arrowKey"><span><em style="background:#00bcd6"></em>进风</span><span><em style="background:#ff6928"></em>排风</span><span><em style="background:#9a82ff"></em>双塔</span></div>'
  return `<div class="scaleTitle">空气温度 <small>°C</small></div><div class="scaleGradient" style="background:${gradient}"></div><div class="ticks">${[0,5,10,15,20].map(x=>`<span>${s.ambient+x}${x===20?'+':''}</span>`).join('')}</div>`
}
export function layerBar(ui,icon){
  return `<div class="mode float">${[['fluid','流体','Wind'],['heat','热切片','Layers'],['arrows','风向','Move3d']].map(([k,n,i])=>`<button data-layer="${k}" class="${ui.layer===k?'active':''}">${icon(i)}${n}</button>`).join('')}<i></i><button class="${ui.labels?'bright':''}" id="probeToggle" title="开关区域温度标签">${icon(ui.labels?'Eye':'EyeOff')}测点</button></div>`
}
export const distance=ui=>Math.round(ui.slice*[425,225,425][ui.axis]/100)+' mm'
export function depthBar(ui){
  return `<select aria-label="切片方向" id="axis">${['纵切 X','侧切 Y','横切 Z'].map((n,i)=>`<option value="${i}" ${i===ui.axis?'selected':''}>${n}</option>`).join('')}</select>
    <input type="range" id="cut" min="2" max="98" step="1" value="${ui.slice}" aria-label="切片位置"><output>${distance(ui)}</output>`
}
export function configure(state,mode){
  for(const [k,p] of Object.entries(parts))if(p[4]){
    state.on[k]=k!=='aux';state.rpm[k]=p[4][6];state.flip[k]=mode==='up'&&k.startsWith('top')
  }
  if(mode==='mix'){
    state.on.aux=true;state.flip.top1=true;state.flip.top2=true;state.flip.top3=true
    state.rpm.bottom1=550;state.rpm.bottom2=550;state.rpm.bottom3=550
  }
  if(mode==='back'){
    state.on.bottom1=false
    for(const k of ['rear','frontFan','centerFan','top2','top3'])state.flip[k]=true
  }
  if(mode==='front'){
    state.on.aux=true
    for(const k of ['top1','top2','top3','bottom1','bottom2','bottom3'])state.on[k]=false
  }
  return state
}
export function reference(state,modal){
  const configs=['front','back'].map(k=>configure(structuredClone(state),k))
  const [a,b]=configs.map(result)
  const diff=(u,v)=>u==null||v==null?'—':(+fix(v)>+fix(u)?'+':'')+fix(+fix(v)- +fix(u))
  modal('视频风道对比 · QUBE 540',`<div class="setup">室温 ${a.ambient} °C　·　CPU ${a.diagnostics.cpuW} W　·　${state.on.gpu?'显卡 '+a.diagnostics.gpuW+' W':'无独显'}　·　${state.on.glass?'侧玻已装':'侧玻敞开'}　·　Y = 100 mm</div>
  <div id="heatPair"></div>
  <div class="bar"><button class="line" data-apply="front">应用 A · 前进后出</button><button class="alt" data-apply="back">应用 B · 后方进风</button></div>
  ${!state.on.gpu?'<p class="heatWarning">独显已拆下，本次对比不包含显卡发热。</p>':''}
  <div class="pairTables"><section><h3>本机估算 · 同负载</h3>
  <table class="heatTable"><thead><tr><th>本机估算</th><th>A 前进</th><th>B 后进</th><th>B − A</th></tr></thead><tbody>
  ${[['双塔进气','cpuInlet'],['显卡进气','gpuInlet'],['CPU 封装','cpuTemp'],['空气 P95','airP95']].map(([n,k])=>`<tr><td>${n}</td><td>${degree(a[k])}</td><td>${degree(b[k])}</td><td>${diff(a[k],b[k])}${a[k]!=null&&b[k]!=null?' °C':''}</td></tr>`).join('')}
  <tr><td>散热指数</td><td>${a.grade.value??'—'}</td><td>${b.grade.value??'—'}</td><td>${diff(a.grade.value,b.grade.value)}</td></tr></tbody></table>
  </section><section><h3>视频模拟 · 第 14 秒</h3>
  <table class="heatTable"><thead><tr><th>视频读数</th><th>A 前进</th><th>B 后进</th><th>B − A</th></tr></thead><tbody><tr><td>双塔进气</td><td>35 °C</td><td>22 °C</td><td>−13 °C</td></tr><tr><td>显卡进气</td><td>30 °C</td><td>26 °C</td><td>−4 °C</td></tr></tbody></table>
  <p>视频室温为 22 °C，13 °C 是双塔进气温差。视频没给出完整热负载和风扇曲线，本机模型独立求解。<a target="_blank" rel="noopener" href="https://www.xiaohongshu.com/discovery/item/6ac4a337000000001c01f3fc">查看 HKEPC 原帖</a></p></section></div>
  <p>A 受前置电源限制，用前下方 1 扇代替视频的 3 扇，后扇排风。B 将后扇与双塔一同翻转，顶部后扇进风、中扇与前扇排风，底部中、前两扇进风。电源始终前进上出。扇数也影响结果。应用会替换风扇设置，可撤销。</p>`)
  drawComparison(document.getElementById('heatPair'),configs,[a,b])
}
