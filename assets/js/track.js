/* Portfolio events. Only random IDs, counters and fixed categories leave the page. */
(() => {
  'use strict';

  const config = window.ZYF_ANALYTICS;
  const panel = document.getElementById('stats-panel');
  if (!config || !window.fetch || !window.crypto?.randomUUID || !panel?.showModal) return;
  // Before cloud setup only a tab explicitly opened by the dashboard can test events.
  // The named channel stays in browser memory. Regular visits do not create identifiers.
  let trial;
  if (!config.url || !config.key) {
    const match = /^#tongji-([0-9a-f-]{36})$/.exec(location.hash);
    if (!match || !window.BroadcastChannel) return;
    history.replaceState(null, '', location.pathname + location.search);
    trial = new BroadcastChannel('zyf-' + match[1]);
  }

  const settings = document.getElementById('stats-settings');
  const toggle = document.getElementById('stats-enabled');
  const notice = document.getElementById('stats-notice');
  const optOutKey = 'zyf-stats-disabled';
  const identityKey = 'zyf-stats-identity';
  const maxAge = 90 * 86400000;
  const sessionTimeout = 30 * 60000;
  const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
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
      method: 'POST', keepalive: true, credentials: 'omit', referrerPolicy: 'strict-origin',
      headers: { 'Content-Type': 'application/json', apikey: config.key },
      body: JSON.stringify({ payload })
    }).catch(() => { /* A failed report must never block navigation. */ });
  }

  function click(event) {
    const link = event.target.closest('a, .theme-toggle');
    if (!link || view?.start == null) return;
    if (link.matches('.theme-toggle')) {
      send('theme_change', document.documentElement.dataset.theme === 'light' ? 'light' : 'dark', 'header');
      return;
    }
    const { work, note } = link.dataset;
    const id = link.closest('section')?.id;
    const placement = sections.includes(id) ? id : id === 'top' ? 'hero' :
      link.closest('.site-header') ? 'header' : 'footer';
    const href = link.getAttribute('href') || '';
    if (['portfolio', 'escape', 'solar', 'horse'].includes(work)) send('work_click', work, placement);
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
    if (view?.start == null) return;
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
    if (view?.start == null || view.frame) return;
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
    if (!view.seq) send('page_view', 'top');
    view.heartbeat = setInterval(() => send('engagement', 'top'), 60000);
    scheduleViewport();
  }

  function pause() {
    if (view?.start == null) return;
    send('engagement', 'top');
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
    }
  }

  if (trial) {
    document.getElementById('stats-description').textContent = '试用期间，操作仅发给本浏览器中打开的统计页，关闭统计页后清空。';
    document.getElementById('stats-description').nextElementSibling.hidden = true;
  } else if (config.local) document.getElementById('stats-host').textContent = '仅在本机预览数据库中';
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
