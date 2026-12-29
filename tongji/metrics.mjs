import { pageNames, eventPage, bookPages, bookActions, labActions, labPresets, partNames, ideaActions } from './data.mjs';

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const passive = new Set(['page_view','engagement','section_view','scroll_depth','book_page']);

function breakdown(pages, field) {
  const counts = new Map();
  for (const { entry } of pages.values()) {
    const key = entry[field];
    counts.set(key, (counts.get(key) || 0) + 1);
  }
  return Array.from(counts, ([key, count]) => ({ key, count }))
    .sort((a, b) => b.count - a.count || a.key.localeCompare(b.key));
}

function ranking(events, name, keys) {
  const rows = new Map(keys.map(key => [key, { key, count: 0, visitors: new Set() }]));
  for (const event of events) {
    if (event.name !== name) continue;
    const row = rows.get(event.target);
    if (!row) continue;
    row.count++;
    row.visitors.add(event.visitor);
  }
  return Array.from(rows.values(), row => ({ ...row, visitors: row.visitors.size }))
    .sort((a, b) => b.count - a.count || b.visitors - a.visitors);
}

function funnelCounts(byView) {
  const steps = [];
  for (const group of byView.values()) {
    // 同一页面按 seq 还原发送顺序。较早的事件即使晚到，也应排在后续动作之前。
    group.sort((a, b) => a.event.seq - b.event.seq);
    for (let i = group.length - 2; i >= 0; i--) {
      group[i].order = Math.min(group[i].order, group[i + 1].order);
    }
    for (const step of group) steps.push(step);
  }
  // 刷新或在其他标签页继续浏览时，以服务端接收顺序合并各页面的步骤。
  steps.sort((a, b) => a.order - b.order || a.event.seq - b.event.seq);
  const stages = new Map();
  for (const { event } of steps) {
    const { session, name } = event;
    const stage = stages.get(session) || 0;
    if (stage === 0 && name === 'page_view') stages.set(session, 1);
    if (stage === 1 && name === 'section_view') stages.set(session, 2);
    // 直接点击或预览作品，也说明进入了作品区，即使还未满足曝光时长。
    if ((stage === 1 || stage === 2) && (name === 'work_click' || name === 'preview_view')) {
      stages.set(session, 3);
    }
    if (stage === 3 && name === 'email_click') stages.set(session, 4);
  }
  const counts = [0, 0, 0, 0];
  for (const stage of stages.values()) {
    for (let i = 0; i < stage; i++) counts[i]++;
  }
  return counts;
}

/** startMs、endMs 由调用方按北京时间划分，包含起点，排除终点。 */
export function summarize(events, startMs, endMs) {
  const span = endMs - startMs;
  const interval = span <= DAY ? HOUR : DAY;
  const buckets = Array.from({ length: Math.ceil(span / interval) }, (_, i) => ({
    at_ms: startMs + i * interval, pv: 0, visitors: new Set(), contacts: new Set()
  }));
  const bucketOf = event => buckets[Math.floor((event.at_ms - startMs) / interval)];
  const seen = new Set();
  const selected = events.filter(event => {
    if (!(event.at_ms >= startMs && event.at_ms < endMs)) return false;
    if (event.id && seen.has(event.id)) return false;
    if (event.id) seen.add(event.id);
    return true;
  }).sort((a, b) => a.at_ms - b.at_ms || a.row_id - b.row_id);

  const visitors = new Set();
  const sessions = new Set();
  const totals = new Map(Object.keys(pageNames).map(key => [
    key, { key, pv:0, visitors:new Set(), seconds:0, actions:0 }
  ]));
  const readPages = new Map();
  const pages = new Map();
  for (const event of selected) {
    if (event.name !== 'page_view' || pages.has(event.view)) continue;
    pages.set(event.view, { entry: event, seconds: 0, depth: 0 });
    visitors.add(event.visitor);
    sessions.add(event.session);
    const bucket = bucketOf(event);
    bucket.pv++;
    bucket.visitors.add(event.visitor);
  }

  const contacts = new Set();
  const stepsByView = new Map();
  selected.forEach((event, order) => {
    const { name, target, view, visitor } = event;
    const page = pages.get(view);
    const total = totals.get(eventPage(event));
    if (total && !passive.has(name) && !(name === 'lab_action' && target === 'ready')
      && !(name === 'book_action' && target === 'read')) total.actions++;
    if (name === 'book_page' && Object.hasOwn(bookPages, target)) {
      if (!readPages.has(visitor)) readPages.set(visitor, new Set());
      readPages.get(visitor).add(target);
    }
    if (page) {
      page.seconds = Math.max(page.seconds, event.seconds);
      if (name === 'scroll_depth') page.depth = Math.max(page.depth, Number(target));
    }
    if (name === 'email_click' && visitors.has(visitor)) {
      contacts.add(visitor);
      bucketOf(event).contacts.add(visitor);
    }
    if ((event === page?.entry && target === 'top') || (name === 'section_view' && target === 'works') ||
        name === 'work_click' || name === 'preview_view' || name === 'email_click') {
      if (!stepsByView.has(view)) stepsByView.set(view, []);
      stepsByView.get(view).push({ event, order });
    }
  });

  const pv = pages.size;
  const uv = visitors.size;
  const funnel = funnelCounts(stepsByView);
  const depths = ['25', '50', '75', '100'].map(key => ({ key, count: 0 }));
  let totalSeconds = 0;
  for (const page of pages.values()) {
    totalSeconds += page.seconds;
    const total = totals.get(page.entry.target);
    if (total) {
      total.pv++;
      total.visitors.add(page.entry.visitor);
      total.seconds += page.seconds;
    }
    if (page.entry.target !== 'top') continue;
    for (const row of depths) {
      if (page.depth >= Number(row.key)) row.count++;
    }
  }
  let distinctPages = 0, reachedLast = 0;
  for (const keys of readPages.values()) {
    distinctPages += keys.size;
    if (keys.has('p55')) reachedLast++;
  }
  return {
    pv, uv, sessions: sessions.size, avgSeconds: pv ? totalSeconds / pv : 0,
    homePV: totals.get('top').pv,
    pages: Array.from(totals.values(), ({key,pv,visitors,seconds,actions}) => ({
      key, pv, uv:visitors.size, avgSeconds:pv ? seconds/pv : 0, actions
    })),
    reading: { readers:readPages.size, avgPages:readPages.size ? distinctPages/readPages.size : 0, reachedLast },
    entries: ranking(selected, 'nav_click', ['book','lab','ideas']),
    bookPages: ranking(selected, 'book_page', Object.keys(bookPages)),
    bookActions: ranking(selected, 'book_action', Object.keys(bookActions)),
    labActions: ranking(selected, 'lab_action', Object.keys(labActions)),
    labPresets: ranking(selected, 'lab_preset', Object.keys(labPresets)),
    labInstalls: ranking(selected, 'lab_install', Object.keys(partNames)),
    labRemoves: ranking(selected, 'lab_remove', Object.keys(partNames)),
    ideaActions: ranking(selected, 'ideas_action', Object.keys(ideaActions)),
    contacts: contacts.size, contactRate: uv ? contacts.size / uv : 0,
    trend: buckets.map(({ at_ms, pv, visitors, contacts }) => ({
      at_ms, pv, uv: visitors.size, contacts: contacts.size
    })),
    funnel,
    sources: breakdown(pages, 'source'),
    devices: breakdown(pages, 'device'),
    works: ranking(selected, 'work_click', ['portfolio', 'escape', 'solar', 'horse']),
    previews: ranking(selected, 'preview_view', ['survey', 'outcome', 'innoday', 'screens']),
    notes: ranking(selected, 'note_click', ['note4', 'note3', 'note2']),
    depths
  };
}
