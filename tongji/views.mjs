import { labels, dateText, timeText, fmt, percent } from './data.mjs';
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
  $('funnel').innerHTML = steps.map(([shape, label], i) =>
    bar(`<span class="step">${icon(shape)}${label}</span>`, current.funnel[i], current.sessions)).join('') +
    `<div class="summary">全程转化率 · 按会话<strong>${current.sessions ? percent(current.funnel[3]/current.sessions) : '—'}</strong></div>`;
  $('sources').innerHTML = current.sources.map(item =>
    bar(labels.source[item.key],item.count,current.pv)).join('') || '<p class="empty">所选时间内暂无访问</p>';
  $('depths').innerHTML = current.depths.map(item => bar('滚动至 ' + item.key + '%',item.count,current.pv)).join('');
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
    table.innerHTML = '<tr><td class="empty" colspan="9">当前筛选条件下没有事件</td></tr>';
    return;
  }
  for (let i=start; i<end; i++) {
    const event = rows[i];
    const row = table.insertRow();
    const type = ['work_click','email_click'].includes(event.name) ? 'hot' : event.name === 'preview_view' ? 'read' : '';
    row.insertCell().textContent = dateText(event.at_ms).slice(5) + ' ' + timeText(event.at_ms);
    const badge = document.createElement('span');
    badge.className = 'event ' + type;
    badge.textContent = labels.name[event.name];
    row.insertCell().append(badge);
    for (const k of ['target','placement','device','source']) row.insertCell().textContent = labels[k][event[k]];
    const code = document.createElement('code');
    code.textContent = event.visitor.slice(0,8);
    row.insertCell().append(code);
    row.insertCell().textContent = event.seconds + ' 秒';
    row.insertCell().innerHTML = `<button class="link" data-row="${i}">详情</button>`;
  }
}

export function showDetail(event) {
  $('detailBody').innerHTML = `<p>${labels.name[event.name]} · ${labels.target[event.target]}</p>
    <small>${dateText(event.at_ms)} ${timeText(event.at_ms)} · 北京时间</small>
    <pre class="json"></pre><div class="actions"><button class="link" id="journey">查看本次会话${icon('arrow')}</button></div>`;
  $('detailBody').querySelector('pre').textContent = JSON.stringify(event,null,2);
  $('detail').showModal();
}
