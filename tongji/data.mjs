import titles from '../book/titles.js';
import parts from '../lab/parts.js';

export const pageNames = { top:'首页', book:'纸上作品集', lab:'风道实验室', ideas:'创意器' };
export const ideaActions = {
  idea_spin:'完成抽取', idea_respin:'完成单列重摇', idea_refresh:'换一批创意', idea_favorite:'新增收藏',
  idea_share:'点击分享', idea_settings:'应用词库设置', idea_multi_role:'保存滚筒词类多选',
  idea_app:'切换到 APP', idea_game:'切换到游戏',
  idea_web:'切换到网页', idea_business:'切换到创业', idea_ai_start:'发起 AI 深化',
  idea_ai_success:'AI 生成成功', idea_ai_failure:'AI 生成失败', idea_ai_cancel:'取消 AI 等待'
};
export const bookPages = Object.fromEntries(titles.map((title,i) => {
  const number = String(i+1).padStart(2,'0');
  return ['p'+number, '第 '+number+' 页 · '+title];
}));
export const bookActions = {
  skip:'跳过动画', continue:'继续播放', read:'进入阅读器', replay:'重播动画',
  contents:'打开目录', jump:'目录跳转', zoom:'缩放书页', full:'全屏阅读'
};
export const labActions = {
  ready:'模型加载完成', parts:'配件拆装', air:'风道实验', fluid:'流体视图', heat:'热切片', arrows:'风向视图',
  fans:'风扇设置', load:'热负载设置', zones:'各区温度', score:'散热指数详情', compare:'视频风道对比',
  explode:'爆炸视图', measure:'查看尺寸', save:'保存方案', restore:'载入方案', export:'导出方案',
  import:'导入方案', snapshot:'保存截图', reset:'还原装机', fan_flip:'翻转风扇', fan_speed:'调节转速',
  power:'调整热负载', slice:'调整切片', baffle_width:'调节挡板宽度'
};
export const labPresets = { photo:'照片风向', up:'下进上出', mix:'前进后出', back:'后方进风', front:'视频 A · 前进风' };
export const partNames = Object.fromEntries(Object.entries(parts).map(([key,[name]]) => [key,name]));

export const labels = {
  name: {
    page_view:'浏览页面', section_view:'浏览板块', scroll_depth:'滚动深度', work_click:'点击作品',
    preview_view:'预览内页', email_click:'点击邮箱', profile_click:'站酷主页', note_click:'阅读手记',
    nav_click:'站内导航', theme_change:'切换主题', engagement:'停留记录',
    book_page:'阅读书页', book_action:'阅读操作', lab_action:'实验操作', lab_preset:'应用风道预设',
    lab_install:'装上配件', lab_remove:'拆下配件', ideas_action:'创意器操作'
  },
  target: {
    ...partNames, ...labPresets, ...labActions, ...bookPages, ...bookActions, ...pageNames, ...ideaActions,
    works:'精选作品', about:'关于我', notes:'手记', contact:'联系',
    25:'25%', 50:'50%', 75:'75%', 100:'100%', dark:'深色', light:'浅色', email:'联系邮箱', zcool:'站酷主页',
    portfolio:'UX/UI 设计作品集', escape:'探索 / 逃离', solar:'二十四节气 · 一窗知天下', horse:'马儿，马儿',
    survey:'站点勘测工具', outcome:'项目成果', innoday:'OPPO INNO DAY 2021', screens:'界面设计',
    note4:'以访客至上的网页设计（四）', note3:'以访客至上的网页设计（三）', note2:'以访客至上的网页设计（二）'
  },
  placement: {hero:'首屏',header:'页头',works:'作品区',about:'关于我',notes:'手记',contact:'联系区',
    footer:'页脚',lightbox:'图片预览',page:'页面',book:'纸上作品集',lab:'风道实验室',ideas:'创意器'},
  source: {direct:'直接访问',search:'搜索引擎',zcool:'站酷',social:'社交媒体',github:'GitHub',internal:'站内跳转',other:'其他来源'},
  device: {desktop:'电脑',mobile:'手机',tablet:'平板'}
};

// A navigation event belongs to the page of origin, not the destination.
export function eventPage({name,target,placement}) {
  if (name === 'page_view' || name === 'engagement') return target;
  if (placement === 'book' || name.startsWith('book_')) return 'book';
  if (placement === 'lab' || name.startsWith('lab_')) return 'lab';
  if (placement === 'ideas' || name === 'ideas_action') return 'ideas';
  return 'top';
}

export function eventLabel({name,target}) {
  return name === 'page_view' ? '浏览' + pageNames[target] : labels.name[name];
}

// The case top panel and front panel share keys with the homepage and a fan preset.
export function targetLabel({name,target}) {
  return (name === 'lab_install' || name === 'lab_remove' ? partNames : labels.target)[target];
}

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
  const columns = ['北京时间','事件','内容','位置','设备','来源','所在页面', ...fields];
  // Protect spreadsheet users if a future field contains a formula.
  const escape = value => {
    const text = String(value ?? '');
    const safe = /^[\s]*[=+@-]/.test(text) ? "'" + text : text;
    return '"' + safe.replaceAll('"','""') + '"';
  };
  const lines = [columns.join(',')];
  for (const event of events) {
    const cells = [dateText(event.at_ms) + ' ' + timeText(event.at_ms),
      eventLabel(event), targetLabel(event), labels.placement[event.placement], labels.device[event.device],
      labels.source[event.source], pageNames[eventPage(event)],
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
