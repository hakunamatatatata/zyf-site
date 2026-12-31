/* Portfolio events. Only random IDs, counters and fixed categories leave the page. */
(() => {
  'use strict';

  const config = window.ZYF_ANALYTICS;
  const settings = document.getElementById('stats-settings');
  if (!config || !settings || !window.fetch || !window.crypto?.randomUUID ||
      !window.HTMLDialogElement?.prototype.showModal) return;
  const page = location.pathname.match(/\/(book|lab|ideas)\/(?:index\.html)?$/)?.[1] || 'top';
  const sessionTimeout = 30 * 60000;
  const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

  // A dashboard trial follows same-tab navigation without adding IDs to outgoing links.
  // No events are written to storage. A regular tab without a trial stays inactive.
  let trial;
  if (!config.url || !config.key) {
    if (!window.BroadcastChannel) return;
    const key = 'zyf-tongji-trial';
    const match = /^#tongji-([0-9a-f-]{36})$/.exec(location.hash);
    try {
      const token = match?.[1];
      let info;
      if (token && uuid.test(token)) {
        history.replaceState(history.state, '', location.pathname + location.search);
        info = { id:token };
      } else {
        info = JSON.parse(sessionStorage.getItem(key));
        if (!info) return;
        if (!uuid.test(info.id) || !Number.isFinite(info.until) || Date.now() >= info.until) {
          sessionStorage.removeItem(key);
          return;
        }
      }
      sessionStorage.setItem(key, JSON.stringify({ id:info.id, until:Date.now()+sessionTimeout }));
      trial = new BroadcastChannel('zyf-' + info.id);
    } catch { return; }
  }

  let panel = document.getElementById('stats-panel');
  if (!panel) {
    panel = document.createElement('dialog');
    panel.id = 'stats-panel';
    panel.setAttribute('aria-labelledby','stats-title');
    panel.setAttribute('aria-describedby','stats-description');
    panel.innerHTML = `
      <style>
        #stats-panel:not([open]){display:none}
        #stats-panel{box-sizing:border-box;margin:auto;width:min(420px,92vw);max-height:86dvh;overflow:auto;
          padding:24px;border-radius:16px;font:14px/1.75 system-ui,sans-serif;letter-spacing:normal;text-align:left}
        #stats-panel h2{margin:0 0 12px;font-size:19px}
        #stats-panel p{margin:8px 0}
        #stats-panel footer{display:flex;align-items:center;justify-content:space-between;gap:8px;
          margin:20px 0 0;padding:0;border:none;height:auto;background:none;color:inherit}
        #stats-panel label{display:flex;align-items:center;gap:8px;font-size:14px}
        #stats-panel input{accent-color:#c64c21;width:16px;height:16px}
        #stats-panel button{padding:7px 18px;border-radius:8px;background:#b83e15;color:white;font:inherit;line-height:1.5}
      </style>
      <h2 id="stats-title">访问统计</h2>
      <p id="stats-description"></p>
      <p>可随时关闭统计并清除本浏览器的统计标识。设置在全站生效。</p>
      <p id="stats-notice" role="status"></p>
      <footer><label><input id="stats-enabled" type="checkbox">允许访问统计</label><button type="button">完成</button></footer>`;
    panel.querySelector('button').onclick = () => panel.close();
    panel.addEventListener('keydown', e => e.stopPropagation());
    document.body.append(panel);
  }
  const toggle = document.getElementById('stats-enabled');
  const notice = document.getElementById('stats-notice');
  const optOutKey = 'zyf-stats-disabled';
  const identityKey = 'zyf-stats-identity';
  const maxAge = 90 * 86400000;
  const sections = ['works', 'about', 'notes', 'contact'];
  let view;
  let storageFailed = false;

  function disableStorage() {
    storageFailed = true;
    toggle.checked = false;
    toggle.disabled = true;
    notice.textContent = '浏览器无法保存偏好，本页已关闭访问统计。';
  }

  function sourceCategory() {
    if (!document.referrer) return 'direct';
    try {
      const host = new URL(document.referrer).hostname;
      const from = (...names) => names.some(name => host === name || host.endsWith('.' + name));
      if (host === location.hostname || from('zhuyunfei.com')) return 'internal';
      if (from('zcool.com.cn')) return 'zcool';
      if (from('github.com', 'github.io')) return 'github';
      if (from('baidu.com', 'bing.com', 'sogou.com', 'so.com', 'duckduckgo.com',
        'google.com', 'google.com.hk', 'google.co.uk', 'google.co.jp', 'yahoo.com')) return 'search';
      if (from('weibo.com', 'weixin.qq.com', 'zhihu.com', 'xiaohongshu.com', 'douyin.com',
        'linkedin.com', 'x.com', 't.co', 'twitter.com', 'facebook.com', 'instagram.com')) return 'social';
    } catch { /* Never pass an unrecognised referrer through. */ }
    return 'other';
  }

  // Read on each event so tabs share one visitor and one inactivity clock.
  function identity(active) {
    const now = Date.now();
    let ids;
    try { ids = JSON.parse(localStorage.getItem(identityKey)); } catch { /* reset bad data */ }
    if (!(ids && uuid.test(ids.visitor) && now >= ids.created && now - ids.created < maxAge)) {
      ids = { visitor: crypto.randomUUID(), created: now };
    }
    if (!(uuid.test(ids.session) && now >= ids.last && now - ids.last < sessionTimeout)) {
      if (!active) return null; // a passive heartbeat cannot create a session
      ids.session = crypto.randomUUID();
    }
    if (active) {
      ids.last = now;
      localStorage.setItem(identityKey, JSON.stringify(ids));
    }
    return { visitor: ids.visitor, session: ids.session };
  }

  function send(name, target, placement = 'page') {
    if (!toggle.checked || view?.start == null) return;
    const seconds = Math.min(86400, Math.floor((view.ms + performance.now() - view.start) / 1000));
    if (name === 'engagement' && view.lastSent === seconds) return;
    let ids;
    try {
      if (localStorage.getItem(optOutKey)) return;
      ids = trial ? {} : identity(name !== 'engagement' || view.scrolled);
    } catch {
      disableStorage();
      return;
    }
    if (!ids) return;
    const payload = {
      id: crypto.randomUUID(), ...ids, view: view.id, name, target, placement,
      device: view.device, source: view.source, seconds, seq: view.seq++
    };
    view.lastSent = seconds;
    view.scrolled = false;
    if (trial) {
      trial.postMessage(payload);
      return;
    }
    fetch(config.url + '/rest/v1/rpc/track_site_event', {
      method: 'POST', keepalive: true, credentials: 'omit', redirect: 'error', referrerPolicy: 'strict-origin',
      headers: { 'Content-Type': 'application/json', apikey: config.key },
      body: JSON.stringify({ payload })
    }).catch(() => { /* A failed report must never block navigation. */ });
  }

  function click(event) {
    const link = event.target.closest('a, .theme-toggle');
    if (!link || view?.start == null) return;
    if (page !== 'top') {
      if (link.matches('header a[href="../"]')) send('nav_click', 'top', page);
      return;
    }
    if (link.matches('.theme-toggle')) {
      send('theme_change', document.documentElement.dataset.theme === 'light' ? 'light' : 'dark', 'header');
      return;
    }
    const { work, note } = link.dataset;
    const id = link.closest('section')?.id;
    const placement = sections.includes(id) ? id : id === 'top' ? 'hero' :
      link.closest('.site-header') ? 'header' : 'footer';
    const href = link.getAttribute('href') || '';
    if (href === './book/' && placement === 'hero') send('nav_click', 'book', 'hero');
    else if (href === './lab/' && link.closest('.site-footer')) send('nav_click', 'lab', 'footer');
    else if (href === './ideas/' && link.closest('.site-footer')) send('nav_click', 'ideas', 'footer');
    else if (['portfolio', 'escape', 'solar', 'horse'].includes(work)) send('work_click', work, placement);
    else if (['note4', 'note3', 'note2'].includes(note)) send('note_click', note, placement);
    else if (href.startsWith('mailto:')) send('email_click', 'email', placement);
    else if (href.startsWith('https://www.zcool.com.cn/u/')) send('profile_click', 'zcool', placement);
    else if (href.startsWith('#') && ['top', ...sections].includes(href.slice(1))) {
      send('nav_click', href.slice(1), placement);
    }
  }
  document.addEventListener('click', click);
  document.addEventListener('auxclick', event => {
    if (event.button === 1 && event.target.closest('a')) click(event);
  });
  document.addEventListener('portfolio:book', event => {
    if (page !== 'top') return;
    if (event.target.matches('#hero-title')) send('nav_click', 'book', 'hero');
    if (event.target.matches('.site-header .brand')) send('nav_click', 'book', 'header');
  });

  // Only accept known event/target pairs. Never send DOM text, input values or file names.
  const partKeys = new Set(('bottom1 bottom2 bottom3 top1 top2 top3 rear aux tower frontFan centerFan board cpu ramA ramB ssd ' +
    'shield1 shield2 gpu gpuCable psu bracket baffle atx eps mains glass front frontFilter top topFilter base baseFilter side ' +
    'handle feet io frame slot1 slot2 slot3 slot4 slot5 slot6 slot7').split(' '));
  const targets = {
    book_page: new Set(Array.from({ length:55 }, (_,i) => 'p'+String(i+1).padStart(2,'0'))),
    book_action: new Set('skip continue read replay contents jump zoom full'.split(' ')),
    lab_action: new Set(('ready parts air fluid heat arrows fans load zones score compare explode measure save restore ' +
      'export import snapshot reset fan_flip fan_speed power slice baffle_width').split(' ')),
    lab_preset: new Set(['photo','up','mix','back','front']),
    lab_install: partKeys, lab_remove: partKeys,
    ideas_action: new Set(('idea_spin idea_respin idea_refresh idea_favorite idea_share idea_settings idea_multi_role ' +
      'idea_app idea_game idea_web idea_business idea_ai_start idea_ai_success idea_ai_failure idea_ai_cancel').split(' '))
  };
  let pendingReady = false;
  document.addEventListener('site:action', ({detail}) => {
    const {name, target} = detail || {};
    if (typeof name !== 'string' || !name.startsWith(page + '_') ||
        !Object.hasOwn(targets,name) || !targets[name].has(target) || !toggle.checked) return;
    if (name === 'lab_action' && target === 'ready' && document.hidden) {
      pendingReady = true;
      return;
    }
    send(name, target, page);
  });
  document.addEventListener('portfolio:preview', event => {
    const target = event.target.dataset.lightbox;
    if (['survey', 'outcome', 'innoday', 'screens'].includes(target)) send('preview_view', target, 'lightbox');
    scheduleViewport();
  });

  // Require one continuous second in view, even for sections taller than the screen.
  function visible(id) {
    const rect = document.getElementById(id).getBoundingClientRect();
    const height = Math.min(innerHeight, rect.bottom) - Math.max(innerHeight * .1, rect.top);
    return height > 0 && height >= Math.min(innerHeight, rect.height) * .25;
  }

  function checkViewport() {
    if (page !== 'top' || view?.start == null) return;
    const covered = document.querySelector('dialog[open]');
    for (const id of sections) {
      if (view.seen.has(id)) continue;
      if (covered || !visible(id)) {
        clearTimeout(view.timers.get(id));
        view.timers.delete(id);
      } else if (!view.timers.has(id)) {
        view.timers.set(id, setTimeout(() => {
          view.timers.delete(id);
          if (document.hidden || document.querySelector('dialog[open]') || !visible(id)) return;
          view.seen.add(id);
          send('section_view', id, id);
        }, 1000));
      }
    }
    const max = document.documentElement.scrollHeight - innerHeight;
    if (covered || max <= 0) return;
    while (view.depth < 100 && scrollY + 1 >= max * (view.depth + 25) / 100) {
      view.depth += 25;
      send('scroll_depth', String(view.depth));
    }
  }

  function scheduleViewport() {
    if (page !== 'top' || view?.start == null || view.frame) return;
    view.frame = requestAnimationFrame(() => {
      view.frame = 0;
      checkViewport();
    });
  }
  window.addEventListener('scroll', () => {
    if (view?.start != null) view.scrolled = true;
    scheduleViewport();
  }, { passive: true });
  window.addEventListener('resize', scheduleViewport);
  document.addEventListener('close', scheduleViewport, true);

  function resume() {
    if (!toggle.checked || document.hidden || view?.start != null) return;
    if (!view) {
      view = {
        id: crypto.randomUUID(), seq: 0, ms: 0, depth: 0, timers: new Map(), seen: new Set(),
        source: sourceCategory(), device: innerWidth < 768 ? 'mobile' : innerWidth < 1024 ? 'tablet' : 'desktop'
      };
    }
    view.start = performance.now();
    if (!view.seq) send('page_view', page);
    if (pendingReady) {
      pendingReady = false;
      send('lab_action', 'ready', 'lab');
    }
    view.heartbeat = setInterval(() => send('engagement', page), 60000);
    scheduleViewport();
  }

  function pause() {
    if (view?.start == null) return;
    send('engagement', page);
    view.ms += performance.now() - view.start;
    view.start = null;
    clearInterval(view.heartbeat);
    cancelAnimationFrame(view.frame);
    view.frame = 0;
    view.timers.forEach(timer => clearTimeout(timer));
    view.timers.clear();
  }

  function applyPreference() {
    if (storageFailed) return;
    const blocked = navigator.globalPrivacyControl || navigator.doNotTrack === '1' || window.doNotTrack === '1';
    toggle.disabled = Boolean(blocked);
    notice.textContent = blocked ? '浏览器已发送隐私保护信号，访问统计已关闭。' : '';
    try {
      toggle.checked = !blocked && !localStorage.getItem(optOutKey);
      if (!toggle.checked) localStorage.removeItem(identityKey);
    } catch {
      disableStorage();
    }
    if (toggle.checked) resume();
    else {
      pause();
      view = null;
      pendingReady = false;
    }
  }

  const description = document.getElementById('stats-description');
  description.textContent = trial
    ? '本机试用中。访问和操作记录仅发给本浏览器中打开的统计页，关闭统计页后清空。'
    : '本站用随机标识区分访问，统计设备和来源类别、页面和阅读页码、停留时长、滚动、点击、配件与风道操作。不记录搜索内容、文件或方案名称。数据' +
      (config.local ? '仅在本机预览数据库中' : '由第三方 Supabase') + '保存 90 天。';
  settings.hidden = false;
  settings.addEventListener('click', () => {
    panel.showModal();
    checkViewport();
  });
  toggle.addEventListener('change', () => {
    try {
      if (toggle.checked) localStorage.removeItem(optOutKey);
      else localStorage.setItem(optOutKey, '1');
    } catch { disableStorage(); }
    applyPreference();
  });
  window.addEventListener('storage', event => {
    if (event.key === optOutKey || event.key === null) applyPreference();
  });
  document.addEventListener('visibilitychange', () => document.hidden ? pause() : applyPreference());
  window.addEventListener('pagehide', pause);
  window.addEventListener('pageshow', applyPreference);
  applyPreference();
})();
