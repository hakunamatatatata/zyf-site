export const labels = {
  name: {
    page_view:'浏览首页', section_view:'浏览板块', scroll_depth:'滚动深度', work_click:'点击作品',
    preview_view:'预览内页', email_click:'点击邮箱', profile_click:'站酷主页', note_click:'阅读手记',
    nav_click:'站内导航', theme_change:'切换主题', engagement:'停留记录'
  },
  target: {
    top:'首页', works:'精选作品', about:'关于我', notes:'手记', contact:'联系',
    25:'25%', 50:'50%', 75:'75%', 100:'100%', dark:'深色', light:'浅色', email:'联系邮箱', zcool:'站酷主页',
    portfolio:'UX/UI 设计作品集', escape:'探索 / 逃离', solar:'二十四节气 · 一窗知天下', horse:'马儿，马儿',
    survey:'站点勘测工具', outcome:'项目成果', innoday:'OPPO INNO DAY 2021', screens:'界面设计',
    note4:'以访客至上的网页设计（四）', note3:'以访客至上的网页设计（三）', note2:'以访客至上的网页设计（二）'
  },
  placement: {hero:'首屏',header:'页头',works:'作品区',about:'关于我',notes:'手记',contact:'联系区',
    footer:'页脚',lightbox:'图片预览',page:'页面'},
  source: {direct:'直接访问',search:'搜索引擎',zcool:'站酷',social:'社交媒体',github:'GitHub',internal:'站内跳转',other:'其他来源'},
  device: {desktop:'电脑',mobile:'手机',tablet:'平板'}
};

export const DAY = 86400000;
export const dateText = ms => new Date(ms + 8 * 3600000).toISOString().slice(0,10);
export const timeText = ms => new Date(ms + 8 * 3600000).toISOString().slice(11,19);
export const midnight = str => Date.parse(str + 'T00:00:00+08:00');
export const fmt = n => n.toLocaleString('zh-CN');
export const percent = n => (100 * n).toFixed(1).replace(/\.0$/, '') + '%';

export function windowFor(period, now) {
  const today = midnight(dateText(now));
  const last = period === -1 ? today : today + DAY;
  const { start, end } = typeof period === 'object'
    ? period : { start:last - Math.abs(period) * DAY, end:last };
  const previous = start - (end - start);
  const comparable = previous >= today - 89 * DAY;
  return {
    start, end, previous, comparable,
    previousEnd: Math.min(now + 1, end) - (end - start),
    from: comparable ? previous : start
  };
}

export function csvText(events) {
  const fields = ['row_id','at_ms','id','visitor','session','view','name','target','placement','device','source','seconds','seq'];
  const columns = ['北京时间','事件','内容','位置','设备','来源', ...fields];
  // Protect spreadsheet users if a future field contains a formula.
  const escape = value => {
    const text = String(value ?? '');
    const safe = /^[\s]*[=+@-]/.test(text) ? "'" + text : text;
    return '"' + safe.replaceAll('"','""') + '"';
  };
  const lines = [columns.join(',')];
  for (const event of events) {
    const cells = [dateText(event.at_ms) + ' ' + timeText(event.at_ms),
      ...['name','target','placement','device','source'].map(k => labels[k][event[k]]),
      ...fields.map(k => event[k])];
    lines.push(cells.map(escape).join(','));
  }
  return '\ufeff' + lines.join('\r\n');
}

export async function readEvents(config, ownerKey, range, signal, onProgress) {
  const rows = [];
  let cursor = null;
  // Stop at an empty page. A project's configured row limit may be below 1,000.
  for (;;) {
    const r = await fetch(config.url + '/rest/v1/rpc/read_site_events', {
      method:'POST', headers:{ 'Content-Type':'application/json', apikey:config.key },
      body:JSON.stringify({ owner_key:ownerKey, since_ms:range.from, until_ms:range.end, before_id:cursor }),
      credentials:'omit', redirect:'error', referrerPolicy:'strict-origin', cache:'no-store', signal
    });
    if (!r.ok) {
      const error = await r.json().catch(() => ({}));
      if (error.code === '42501') throw new Error('denied');
      throw new Error('HTTP ' + r.status);
    }
    const page = await r.json();
    if (!Array.isArray(page)) throw new Error('Invalid response');
    if (!page.length) return rows;
    const next = Number(page.at(-1).row_id);
    if (!Number.isSafeInteger(next) || next <= 0 || (cursor !== null && next >= cursor))
      throw new Error('Invalid cursor');
    cursor = next;
    rows.push(...page);
    onProgress(rows.length);
  }
}
