/* ==========================================================================
   朱云飞 · 作品集 — main.js
   Vanilla JS only: theme toggle, scroll UI, reveal-on-scroll, lightbox.
   ========================================================================== */
(() => {
  'use strict';

  const root = document.documentElement;
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const themeMeta = document.querySelector('meta[name="theme-color"]');

  // Keep the normal back-to-top action. A second tap opens the book.
  document.querySelectorAll('.brand, #hero-title').forEach(el => {
    let lastTouch = -Infinity;
    let opening = false;
    const openBook = e => {
      e.preventDefault();
      if (opening) return;
      opening = true;
      el.dispatchEvent(new CustomEvent('portfolio:book', { bubbles: true }));
      location.assign(new URL('book/', document.baseURI));
    };
    window.addEventListener('pageshow', () => { opening = false; lastTouch = -Infinity; });
    el.title = '双击翻阅作品集';
    el.style.touchAction = 'manipulation';
    el.style.userSelect = 'none';
    el.style.cursor = 'pointer';
    el.addEventListener('dblclick', openBook);
    el.addEventListener('pointerup', e => {
      if (!e.isPrimary || e.pointerType === 'mouse') return;
      if (e.timeStamp - lastTouch < 360) openBook(e);
      lastTouch = e.timeStamp;
    });
    if (el.id === 'hero-title') {
      el.tabIndex = 0;
      el.setAttribute('aria-label', '朱云飞，按回车翻阅作品集');
      el.addEventListener('keydown', e => { if (e.key === 'Enter') openBook(e); });
    }
  });

  /* ---------- Theme toggle ---------- */
  const themeToggle = document.querySelector('.theme-toggle');

  function syncThemeUI() {
    const isDark = root.getAttribute('data-theme') === 'dark';
    if (themeToggle) {
      const label = isDark ? '切换到浅色模式' : '切换到深色模式';
      themeToggle.setAttribute('aria-label', label);
      themeToggle.setAttribute('title', label);
    }
    if (themeMeta) themeMeta.setAttribute('content', isDark ? '#0c0b0a' : '#f3ede2');
  }

  if (themeToggle) {
    syncThemeUI();
    themeToggle.addEventListener('click', () => {
      const next = root.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
      root.setAttribute('data-theme', next);
      try { localStorage.setItem('zyf-theme', next); } catch (e) { /* private mode */ }
      syncThemeUI();
    });
  }

  /* ---------- Scroll progress + sticky header state ---------- */
  const header = document.querySelector('.site-header');
  const progress = document.querySelector('.scroll-progress');
  let scrollTicking = false;

  function onScroll() {
    const y = window.scrollY || root.scrollTop;
    if (header) header.classList.toggle('is-scrolled', y > 24);

    if (progress) {
      const max = root.scrollHeight - window.innerHeight;
      const ratio = max > 0 ? Math.min(Math.max(y / max, 0), 1) : 0;
      progress.style.transform = 'scaleX(' + ratio + ')';
    }
    scrollTicking = false;
  }

  window.addEventListener('scroll', () => {
    if (!scrollTicking) {
      window.requestAnimationFrame(onScroll);
      scrollTicking = true;
    }
  }, { passive: true });
  window.addEventListener('resize', onScroll, { passive: true });
  onScroll();

  /* ---------- Reveal on scroll ---------- */
  const revealEls = document.querySelectorAll('[data-reveal]');

  if (revealEls.length) {
    if ('IntersectionObserver' in window && !reduceMotion.matches) {
      const revealObserver = new IntersectionObserver((entries, observer) => {
        entries.forEach((entry) => {
          if (!entry.isIntersecting) return;
          entry.target.classList.add('is-visible');
          observer.unobserve(entry.target);
        });
      }, { threshold: 0.08, rootMargin: '0px 0px -6% 0px' });

      revealEls.forEach((el) => revealObserver.observe(el));
    } else {
      revealEls.forEach((el) => el.classList.add('is-visible'));
    }
  }

  /* ---------- Active navigation link ---------- */
  const navLinks = Array.from(document.querySelectorAll('[data-nav]'));
  const navSections = navLinks
    .map((link) => document.querySelector(link.getAttribute('href')))
    .filter(Boolean);

  if (navSections.length && 'IntersectionObserver' in window) {
    const visibleSections = new Set();

    const syncActiveNav = () => {
      // Pick the first section (in page order) currently crossing the focus band.
      const activeId = navSections.find((section) => visibleSections.has(section.id))?.id || '';
      navLinks.forEach((link) => {
        link.classList.toggle('is-active', activeId !== '' && link.getAttribute('href') === '#' + activeId);
      });
    };

    const spyObserver = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) visibleSections.add(entry.target.id);
        else visibleSections.delete(entry.target.id);
      });
      syncActiveNav();
    }, { rootMargin: '-42% 0px -50% 0px', threshold: 0 });

    navSections.forEach((section) => spyObserver.observe(section));
  }

  /* ---------- Footer year ---------- */
  document.querySelectorAll('[data-year]').forEach((el) => {
    el.textContent = String(new Date().getFullYear());
  });

  /* ---------- Retire the old Hugo site's service worker / caches ---------- */
  // The previous site registered /sw.js for offline caching. The new site does
  // not use a service worker, so release any old registration and its caches.
  if ('serviceWorker' in navigator) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.getRegistrations()
        .then((registrations) => {
          registrations.forEach((registration) => registration.unregister());
          if ('caches' in window) {
            caches.keys().then((keys) => keys.forEach((key) => caches.delete(key)));
          }
        })
        .catch(() => { /* unsupported or blocked – ignore */ });
    });
  }

  /* ---------- Lightbox for portfolio spreads ---------- */
  const dialog = document.getElementById('lightbox');
  const triggers = Array.from(document.querySelectorAll('[data-lightbox]'));

  if (dialog && triggers.length) {
    if (typeof dialog.showModal !== 'function') {
      // Very old browser fallback: open the image in a new tab.
      triggers.forEach((trigger) => {
        trigger.addEventListener('click', () => {
          const source = trigger.querySelector('img');
          if (source) {
            window.open(source.currentSrc || source.src, '_blank', 'noopener');
            trigger.dispatchEvent(new Event('portfolio:preview', { bubbles: true }));
          }
        });
      });
      return;
    }

    const lightboxImg = dialog.querySelector('.lightbox-img');
    const lightboxCaption = dialog.querySelector('.lightbox-caption');
    const lightboxCount = dialog.querySelector('.lightbox-count');
    const closeBtn = dialog.querySelector('.lightbox-close');
    const prevBtn = dialog.querySelector('.lightbox-prev');
    const nextBtn = dialog.querySelector('.lightbox-next');
    let current = 0;

    const pad = (n) => String(n).padStart(2, '0');

    function renderLightbox(index) {
      current = (index + triggers.length) % triggers.length;
      const trigger = triggers[current];
      const source = trigger.querySelector('img');
      if (!source) return;

      lightboxImg.src = source.currentSrc || source.src;
      lightboxImg.alt = source.alt || '';
      lightboxCaption.textContent = trigger.dataset.caption || '';
      lightboxCount.textContent = pad(current + 1) + ' / ' + pad(triggers.length);
      dialog.setAttribute('aria-label', '作品图片预览：' + (trigger.dataset.caption || ''));
      trigger.dispatchEvent(new Event('portfolio:preview', { bubbles: true }));
    }

    function openLightbox(index) {
      renderLightbox(index);
      dialog.showModal();
      root.style.overflow = 'hidden';
    }

    triggers.forEach((trigger, index) => {
      trigger.addEventListener('click', () => openLightbox(index));
    });

    closeBtn.addEventListener('click', () => dialog.close());
    prevBtn.addEventListener('click', () => renderLightbox(current - 1));
    nextBtn.addEventListener('click', () => renderLightbox(current + 1));

    // Clicking the dark backdrop (outside the image) closes the dialog.
    dialog.addEventListener('click', (event) => {
      if (event.target === dialog) dialog.close();
    });

    dialog.addEventListener('keydown', (event) => {
      if (event.key === 'ArrowLeft') {
        event.preventDefault();
        renderLightbox(current - 1);
      } else if (event.key === 'ArrowRight') {
        event.preventDefault();
        renderLightbox(current + 1);
      }
    });

    dialog.addEventListener('close', () => {
      root.style.overflow = '';
      lightboxImg.removeAttribute('src');
    });
  }
})();
