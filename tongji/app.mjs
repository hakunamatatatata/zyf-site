import { DAY, labels, dateText, timeText, midnight, windowFor, readEvents, csvText, fmt,
  pageNames, eventPage, eventLabel, targetLabel } from './data.mjs';
import { summarize } from './metrics.mjs';
import { renderOverview, renderRanking, renderRecords, renderActivity, showDetail } from './views.mjs';
import { renderTrend } from './chart.mjs';

const $ = id => document.getElementById(id);
const config = window.ZYF_ANALYTICS;
let key = '';
let period = 7;
let range;
let tab = 'overview';
let category = 'works';
const activity = {book:'bookPages',lab:'labActions'};
let device = '', source = '';
let rows = [], current = [], matches = [];
let stats;
let page = 1;
let request;
let trialRows;

function setupTrial() {
  const id = crypto.randomUUID();
  const visitor = crypto.randomUUID();
  let session = crypto.randomUUID();
  const channel = new BroadcastChannel('zyf-' + id);
  trialRows = [];
  $('trial').hidden = false;
  $('tryLink').href = '../#tongji-' + id;
  $('tryBook').href = '../book/#tongji-' + id;
  $('tryLab').href = '../lab/#tongji-' + id;
  channel.onmessage = ({data:e}) => {
    if (!e || !Object.keys(labels).every(k => typeof e[k] === 'string' && Object.hasOwn(labels[k], e[k]))
      || !Number.isInteger(e.seconds) || e.seconds < 0 || e.seconds > 86400
      || !Number.isInteger(e.seq) || ![e.id,e.view].every(s => typeof s === 'string' && /^[0-9a-f-]{36}$/.test(s))) return;
    const latest = trialRows[0];
    const at_ms = Date.now();
    if (latest && at_ms - latest.at_ms > 1800000) session = crypto.randomUUID();
    trialRows.unshift({ ...e, at_ms, visitor, session, row_id:(latest?.row_id || 0) + 1 });
    if (trialRows.length > 2000) trialRows.pop();
    load();
  };
}

function announce(message, error = false) {
  $('status').hidden = !message;
  $('status').textContent = message;
  $('status').classList.toggle('error', error);
}
function options(id, list) {
  for (const [key, text] of Object.entries(list)) $(id).add(new Option(text, key));
}
options('bySource', labels.source);
options('byDevice', labels.device);
options('byPage', pageNames);
options('kind', labels.name);
$('help').onclick = $('funnelHelp').onclick = () => $('guide').showModal();
document.querySelectorAll('[data-close]').forEach(b => b.onclick = () => b.closest('dialog').close());

function displayTab(name) {
  tab = name;
  document.querySelectorAll('[data-tab]').forEach(b => {
    if (b.dataset.tab === name) b.setAttribute('aria-current','page');
    else b.removeAttribute('aria-current');
  });
  $('heading').textContent = name === 'overview' ? '网站统计' : '原始数据';
  $('overview').hidden = name !== 'overview';
  $('raw').hidden = name !== 'raw';
  if (name === 'raw') showPage();
  window.scrollTo(0,0);
}
document.querySelectorAll('[data-tab]').forEach(b => b.onclick = () => displayTab(b.dataset.tab));
$('browse').onclick = () => drill('', '');
function drill(kind, query, scope = '', target = '') {
  $('byPage').value = scope;
  $('kind').value = kind;
  updateTargets(target);
  $('query').value = query;
  search();
  displayTab('raw');
}

function applyFilters() {
  const selected = rows.filter(e => (!device || e.device === device) && (!source || e.source === source));
  const { start, end, previous, previousEnd, comparable } = range;
  current = selected.filter(e => e.at_ms >= start && e.at_ms < end);
  stats = summarize(current, start, end);
  const prev = comparable ? summarize(selected, previous, previousEnd) : null;
  renderOverview(stats, prev);
  renderRanking(stats, category);
  for (const [section,key] of Object.entries(activity)) renderActivity(stats, section, key);
  updateTargets($('target').value);
  search();

  const custom = typeof period === 'object';
  const span = dateText(start) + ' 至 ' + dateText(end - 1);
  $('interval').textContent = span;
  $('calendar').classList.toggle('active',custom);
  $('filter').classList.toggle('active', Boolean(source || device));
  $('chips').replaceChildren();
  for (const [label, action] of [
    [custom && span, () => load(7)],
    [labels.source[source], () => { source=''; applyFilters(); }],
    [labels.device[device], () => { device=''; applyFilters(); }]
  ]) {
    if (!label) continue;
    const b = document.createElement('button');
    b.textContent = label + '  ×';
    b.setAttribute('aria-label','清除 ' + label);
    b.onclick = action;
    $('chips').append(b);
  }
  $('chips').hidden = !$('chips').childElementCount;
  document.querySelectorAll('[data-days]').forEach(b => b.setAttribute('aria-pressed',Number(b.dataset.days) === period));
}

async function load(next = period) {
  request?.abort();
  const controller = request = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 45000);
  const now = Date.now();
  const proposed = windowFor(next, now);
  $('refresh').disabled = true;
  $('unlock').querySelector('button').disabled = true;
  announce('正在读取统计…');
  try {
    const events = trialRows || await readEvents(config, key, proposed, controller.signal, n => announce('已读取 ' + fmt(n) + ' 条事件…'));
    if (controller !== request) return;
    range = proposed;
    period = next;
    rows = events;
    $('gate').hidden = true;
    $('dash').hidden = $('tabs').hidden = false;
    $('lock').hidden = !!config.local || !!trialRows;
    $('mode').textContent = trialRows ? '本机试用' : config.local ? '本机预览' : '线上数据';
    $('mode').classList.toggle('local', !!config.local || !!trialRows);
    $('updated').textContent = timeText(now) + ' 更新';
    applyFilters();
    announce('');
  } catch(err) {
    if (controller !== request) return;
    if (err.message === 'denied') {
      lock();
      announce('查看密钥无效，请重新输入。',true);
    } else {
      const retry = $('dash').hidden ? '请检查统计服务后重试。' : '保留上次结果，请稍后刷新。';
      announce('暂时无法读取数据，' + retry,true);
      if ($('dash').hidden && config.local) {
        const button = document.createElement('button');
        button.textContent = '重新连接';
        button.className = 'link';
        button.onclick = () => load();
        $('status').append(button);
      }
    }
  } finally {
    clearTimeout(timeout);
    if (controller === request) {
      $('refresh').disabled = false;
      $('unlock').querySelector('button').disabled = false;
    }
  }
}

function lock() {
  request?.abort();
  request = null;
  key = '';
  rows = []; current = []; matches = []; stats = undefined;
  renderTrend([]);
  $('gate').hidden = false;
  $('dash').hidden = $('tabs').hidden = $('lock').hidden = true;
  document.querySelectorAll('dialog[open]').forEach(d => d.close());
  for (const id of ['kpis','plot','tooltip','records','detailBody','funnel','sources','devices','depths','ranking','total','slice','page',
    'pages','sessions','reading','experiment','bookRanking','labRanking','target']) {
    $(id).replaceChildren();
  }
  $('secret').value = $('query').value = '';
  $('unlock').querySelector('button').disabled = false;
  $('secret').focus();
  announce('');
}
$('lock').onclick = () => location.reload();
$('unlock').onsubmit = event => {
  event.preventDefault();
  key = $('secret').value.trim();
  $('secret').value = '';
  if (!/^[a-f0-9]{64}$/i.test(key)) { key=''; announce('请输入完整的 64 位查看密钥。',true); return; }
  load();
};
if (config?.url && !config.local) {
  window.addEventListener('pagehide', lock);
  window.addEventListener('pageshow', event => { if (event.persisted) location.reload(); });
}

$('refresh').onclick = () => load();
document.querySelectorAll('[data-days]').forEach(b => b.onclick = () => load(Number(b.dataset.days)));
$('calendar').onclick = () => {
  const today = midnight(dateText(Date.now()));
  $('start').min = $('end').min = dateText(today - 89 * DAY);
  $('start').max = $('end').max = dateText(today);
  $('start').value = dateText(range.start);
  $('end').value = dateText(range.end - 1);
  $('end').setCustomValidity('');
  $('rangeDialog').showModal();
};
$('custom').oninput = () => $('end').setCustomValidity('');
$('custom').onsubmit = e => {
  e.preventDefault();
  const start = midnight($('start').value), end = midnight($('end').value) + DAY;
  if (end <= start) {
    $('end').setCustomValidity('结束日期应不早于开始日期');
    $('end').reportValidity();
    return;
  }
  $('rangeDialog').close();
  load({start,end});
};
$('filter').onclick = () => {
  $('byDevice').value = device;
  $('bySource').value = source;
  $('filterDialog').showModal();
};
$('filters').onsubmit = e => {
  e.preventDefault();
  device = $('byDevice').value;
  source = $('bySource').value;
  $('filterDialog').close();
  applyFilters();
};
$('resetFilters').onclick = () => {
  $('byDevice').value = $('bySource').value = '';
  $('filters').requestSubmit();
};

document.querySelectorAll('[data-category]').forEach(b => b.onclick = () => {
  category = b.dataset.category;
  document.querySelectorAll('[data-category]').forEach(other => other.setAttribute('aria-pressed',other === b));
  renderRanking(stats, category);
});
$('ranking').onclick = event => {
  const button = event.target.closest('[data-target]');
  if (!button) return;
  drill({works:'work_click', previews:'preview_view', notes:'note_click'}[category], '', 'top', button.dataset.target);
};

for (const section of Object.keys(activity)) {
  const buttons = document.querySelectorAll('[data-'+section+']');
  for (const b of buttons) b.onclick = () => {
    activity[section] = b.dataset[section];
    for (const other of buttons) other.setAttribute('aria-pressed',other === b);
    $(section+'Ranking').replaceChildren();
    renderActivity(stats,section,activity[section]);
  };
}
$('overview').addEventListener('click', e => {
  const button = e.target.closest('[data-page],[data-event]');
  if (!button) return;
  const { page, event, target } = button.dataset;
  if (page) drill('', '', page);
  else drill(event, '', eventPage({name:event,target}), target);
});

// Keep an exact target selection separate from text search (e.g. top, top1 and top2).
function updateTargets(selected = '') {
  const name = $('kind').value;
  const scope = $('byPage').value;
  const menu = $('target');
  menu.hidden = !name;
  menu.replaceChildren(new Option('全部内容',''));
  if (!name) return;
  const keys = new Set();
  if (selected) keys.add(selected);
  for (const e of current) if (e.name === name && (!scope || scope === eventPage(e))) keys.add(e.target);
  for (const target of [...keys].sort()) {
    menu.add(new Option(targetLabel({name,target}), target));
  }
  menu.value = selected;
}

function showPage() {
  renderRecords(matches, page, Number($('size').value));
}
function search() {
  const q = $('query').value.trim().toLowerCase();
  const name = $('kind').value;
  const scope = $('byPage').value;
  const target = $('target').value;
  matches = current.filter(event => {
    if (name && event.name !== name) return false;
    if (scope && scope !== eventPage(event)) return false;
    if (target && target !== event.target) return false;
    if (!q) return true;
    return [event.visitor,event.session,event.id,event.view,event.target,event.name,event.source,event.placement,event.device,
      eventLabel(event),labels.name[event.name],targetLabel(event),pageNames[eventPage(event)],
      labels.source[event.source],labels.placement[event.placement],labels.device[event.device]]
      .some(value => value?.toLowerCase().includes(q));
  });
  page = 1;
  if (tab === 'raw') showPage();
}
$('byPage').onchange = $('kind').onchange = () => { updateTargets(); search(); };
$('target').onchange = $('size').onchange = $('query').oninput = search;
$('next').onclick = () => { page++; showPage(); };
$('prev').onclick = () => { page--; showPage(); };
$('records').onclick = e => {
  const button = e.target.closest('[data-row]');
  if (!button) return;
  const event = matches[Number(button.dataset.row)];
  showDetail(event);
  $('journey').onclick = () => {
    $('detail').close();
    drill('',event.session);
  };
};
$('csv').onclick = () => {
  const a = document.createElement('a');
  const file = new Blob([csvText(matches)], {type:'text/csv;charset=utf-8'});
  a.href = URL.createObjectURL(file);
  a.download = 'zhuyunfei-' + (config.local || trialRows ? 'local-' : '') + dateText(range.start) + '-' + dateText(range.end-1) + '.csv';
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href),10000);
};

if (config?.local) load();
else if (config && !config.url && window.BroadcastChannel && window.crypto?.randomUUID) {
  setupTrial();
  load();
}
else {
  $('gate').hidden = false;
  announce('');
  if (!config?.url || !config.key) {
    $('unlock').hidden = true;
    $('gateInfo').textContent = '统计服务尚未连接。连接数据库后即可查看访问记录。';
  }
}
