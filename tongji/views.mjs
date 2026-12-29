import { labels, dateText, timeText, fmt, percent, pageNames, eventPage, eventLabel, targetLabel } from './data.mjs';
import { icon } from './icons.mjs';
import { renderTrend } from './chart.mjs';

const $ = id => document.getElementById(id);
const cover = {
  portfolio:'uxui-portfolio-cover', escape:'work-escape', solar:'work-solar', horse:'work-horse',
  survey:'spread-survey', outcome:'spread-outcome', innoday:'spread-innoday', screens:'spread-screens'
};
const colors = { desktop:'#ff6426', mobile:'#22847a', tablet:'#bda366' };
const steps = [['home','进入首页'],['work','浏览作品区'],['click','查看作品详情'],['mail','点击邮箱']];
const kpis = [
  ['pv','eye','浏览量 PV'], ['uv','users','访客数 UV'],
  ['avgSeconds','clock','平均可见时长'], ['contacts','mail','联系意向']
];

function duration(seconds) {
  const n = Math.round(seconds);
  return (n >= 60 ? Math.floor(n/60) + '<em>分</em>' : '') + (n%60) + '<em>秒</em>';
}

function comparison(value, old) {
  if (!old) return '暂无上期对比';
  if (value === old) return '与上期持平';
  const up = value > old;
  return `<span class="change ${up ? '' : 'down'}">${up ? '↑' : '↓'} ${percent(Math.abs(value/old - 1))}</span> 较上期`;
}
function bar(label, count, total, color = '') {
  const ratio = total ? count / total : 0;
  return `<div><div class="bar-label">${label}<b>${fmt(count)}</b><small>${total?percent(ratio):'—'}</small></div>
    <div class="track"><span style="width:${100*ratio}%;${color ? 'background:'+color : ''}"></span></div></div>`;
}

export function renderOverview(current, previous) {
  $('kpis').innerHTML = kpis.map(([key, shape, label]) =>
    `<section class="panel metric">
      <div class="metric-label">${icon(shape)}${label}</div>
      <strong>${key === 'avgSeconds' ? duration(current[key]) : fmt(current[key])}</strong>
      ${key === 'contacts' && current.uv ? '<span class="badge" title="联系意向占访客数的比例">' + percent(current.contactRate) + '</span>' : ''}
      <small>${comparison(current[key],previous?.[key])}</small>
    </section>`).join('');

  renderTrend(current.trend);
  renderPages(current);
  $('funnel').innerHTML = steps.map(([shape, label], i) =>
    bar(`<span class="step">${icon(shape)}${label}</span>`, current.funnel[i], current.funnel[0])).join('') +
    `<div class="summary">全程转化率 · 按首页会话<strong>${current.funnel[0] ? percent(current.funnel[3]/current.funnel[0]) : '—'}</strong></div>`;
  $('sources').innerHTML = current.sources.map(item =>
    bar(labels.source[item.key],item.count,current.pv)).join('') || '<p class="empty">所选时间内暂无访问</p>';
  $('depths').innerHTML = current.depths.map(item => bar('滚动至 ' + item.key + '%',item.count,current.homePV)).join('');
  let total = 0;
  const gradient = current.devices.map(({key,count}) => {
    const start = total;
    total += count;
    return colors[key] + ' ' + (start*100/current.pv) + '% ' + (total*100/current.pv) + '%';
  }).join(',');
  const deviceRows = Object.entries(labels.device).map(([key,label]) => {
    const count = current.devices.find(row => row.key === key)?.count || 0;
    return `<div class="part"><span class="dot" style="background:${colors[key]}"></span>${label}
      <b>${fmt(count)}</b><small>${current.pv ? percent(count/current.pv) : '—'}</small></div>`;
  });
  $('devices').innerHTML = `<div class="ring" style="background:${gradient?'conic-gradient('+gradient+')':'var(--soft)'}">
    <div><strong>${fmt(current.pv)}</strong><small>浏览量</small></div></div><div>${deviceRows.join('')}</div>`;
}

function highlights(items) {
  return items.map(([title,n]) => `<div><small>${title}</small><b>${fmt(n)}</b></div>`).join('');
}

function renderPages(current) {
  $('sessions').textContent = '全站共 ' + fmt(current.sessions) + ' 次会话';
  $('pages').innerHTML = `<div class="page-line page-legend"><span>页面</span><span>浏览量 PV</span><span>访客数 UV</span>
    <span>平均可见时长</span><span>互动次数</span><span>首页入口点击</span></div>` +
    current.pages.map(({key,pv,uv,avgSeconds,actions}) => {
      const entry = current.entries.find(row => row.key === key);
      return `<div class="page-line">
        <button data-page="${key}" title="查看${pageNames[key]}的事件">${pageNames[key]}${icon('arrow')}</button>
        <span data-label="浏览量 PV"><b>${fmt(pv)}</b><span class="track"><span style="width:${current.pv ? 100*pv/current.pv : 0}%"></span></span></span>
        <span data-label="访客数 UV">${fmt(uv)}</span>
        <span data-label="平均可见">${pv ? duration(avgSeconds) : '—'}</span>
        <span data-label="互动次数">${fmt(actions)}</span>
        <span data-label="入口点击">${entry ? `<button class="link" data-event="nav_click" data-target="${key}" title="查看首页打开${pageNames[key]}的记录">${fmt(entry.count)}</button>` : '—'}</span>
      </div>`;
    }).join('');

  const { readers, avgPages, reachedLast } = current.reading;
  $('reading').innerHTML = highlights([['读者人数',readers],['人均页数',Math.round(avgPages*10)/10],['到达封底人数',reachedLast]]);
  const sum = items => items.reduce((n, item) => n + item.count,0);
  $('experiment').innerHTML = highlights([['模型就绪次数',current.labActions.find(r=>r.key==='ready').count],
    ['应用预设次数',sum(current.labPresets)],['配件拆装次数',sum(current.labInstalls)+sum(current.labRemoves)]]);
  const counts = Object.fromEntries(current.ideaActions.map(({key,count}) => [key,count]));
  $('pages').insertAdjacentHTML('beforeend', `<section class="activity">
    <div class="panel-title"><h3>创意器</h3></div>
    <div class="highlights">${highlights([['主动抽取',counts.idea_spin+counts.idea_respin],
      ['发起 AI 深化',counts.idea_ai_start],['AI 生成成功',counts.idea_ai_success]])}</div>
    <div id="ideasRanking"></div></section>`);
  renderActivity(current, 'ideas', 'ideaActions');
}

const activity = {
  bookPages:['book_page','书页','展示'], bookActions:['book_action','阅读操作','操作'],
  labActions:['lab_action','实验操作','记录'], labPresets:['lab_preset','风道预设','应用'],
  labInstalls:['lab_install','配件名称','装上'], labRemoves:['lab_remove','配件名称','拆下'],
  ideaActions:['ideas_action','创意器操作','记录']
};
export function renderActivity(stats, section, category) {
  const [name,title,verb] = activity[category];
  const results = stats[category].filter(item => item.count);
  const host = $(section+'Ranking');
  const offset = host.querySelector('.rank-list')?.scrollTop || 0;
  host.innerHTML = `<div class="rank"><span>${title}</span><span>${verb}次数</span><span>人数</span></div>` +
    (results.length ? `<div class="rank-list">${results.map(({key,count,visitors}) => {
      const text = targetLabel({name,target:key});
      return `<div class="rank"><button data-event="${name}" data-target="${key}" title="${text}">
        <span>${text}</span></button><b>${fmt(count)}</b><span>${fmt(visitors)}</span></div>`;
    }).join('')}</div>` : `<p class="empty">所选时间内暂无${verb === '记录' ? '' : verb}记录</p>`);
  if (results.length) host.querySelector('.rank-list').scrollTop = offset;
}

export function renderRanking(stats, category) {
  const what = {works:'作品', previews:'内页', notes:'手记'}[category];
  const label = category === 'previews' ? '预览' : '点击';
  $('ranking').innerHTML = `<div class="rank"><span>${what}名称</span><span>${label}次数</span><span>${label}人数</span></div>` +
    stats[category].map(({key,count,visitors}) =>
      `<div class="rank"><button data-target="${key}" title="查看${labels.target[key]}的记录">
        ${cover[key] ? '<img alt="" src="../assets/img/'+cover[key]+'.webp">' : icon('external')}
        <span>${labels.target[key]}</span></button><b>${fmt(count)}</b><span>${fmt(visitors)}</span></div>`).join('');
}

export function renderRecords(rows, page, size) {
  const count = rows.length;
  const start = (page-1)*size;
  const end = Math.min(count,start+size);
  $('total').textContent = fmt(count) + ' 条';
  $('csv').disabled = count === 0;
  $('prev').disabled = page <= 1;
  $('next').disabled = end >= count;
  $('slice').textContent = count ? (start + 1) + '–' + end + ' / ' + fmt(count) + ' 条' : '0 条';
  $('page').textContent = page + ' / ' + Math.max(1,Math.ceil(count/size));
  const table = $('records');
  table.replaceChildren();
  if (!count) {
    table.innerHTML = '<tr><td class="empty" colspan="10">当前筛选条件下没有事件</td></tr>';
    return;
  }
  for (let i=start; i<end; i++) {
    const event = rows[i];
    const row = table.insertRow();
    const type = ['work_click','email_click','lab_install','lab_remove','lab_preset'].includes(event.name) ? 'hot' :
      ['preview_view','book_page'].includes(event.name) ? 'read' : '';
    row.insertCell().textContent = dateText(event.at_ms).slice(5) + ' ' + timeText(event.at_ms);
    row.insertCell().textContent = pageNames[eventPage(event)];
    const badge = document.createElement('span');
    badge.className = 'event ' + type;
    badge.textContent = eventLabel(event);
    row.insertCell().append(badge);
    row.insertCell().textContent = targetLabel(event);
    for (const k of ['placement','device','source']) row.insertCell().textContent = labels[k][event[k]];
    const code = document.createElement('code');
    code.textContent = event.visitor.slice(0,8);
    row.insertCell().append(code);
    row.insertCell().textContent = event.seconds + ' 秒';
    row.insertCell().innerHTML = `<button class="link" data-row="${i}">详情</button>`;
  }
}

export function showDetail(event) {
  $('detailBody').innerHTML = `<p></p>
    <small>${dateText(event.at_ms)} ${timeText(event.at_ms)} · 北京时间</small>
    <pre class="json"></pre><div class="actions"><button class="link" id="journey">查看本次会话${icon('arrow')}</button></div>`;
  $('detailBody').querySelector('p').textContent = pageNames[eventPage(event)]+' · '+eventLabel(event)+' · '+targetLabel(event);
  $('detailBody').querySelector('pre').textContent = JSON.stringify(event,null,2);
  $('detail').showModal();
}
