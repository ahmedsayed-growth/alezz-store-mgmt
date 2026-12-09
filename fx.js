/* v6 FX: background stack, pointer spotlight, page-entrance orchestration, KPI count-up.
   Pure DOM + CSS (no scroll listeners, no layout reads in loops). Everything is skipped under prefers-reduced-motion. */
(function () {
  'use strict';
  const reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const $ = (s, r) => (r || document).querySelector(s);

  // 1) background stack: photo + veil + two slow light blobs
  const bg = document.createElement('div');
  bg.id = 'bgfx'; bg.setAttribute('aria-hidden', 'true');
  bg.innerHTML = '<div class="bgimg"></div><div class="bgveil"></div><div class="blob b1"></div><div class="blob b2"></div>';
  document.body.prepend(bg);

  // 2) sidebar items stagger in once after first render
  function bootNav() {
    document.querySelectorAll('#nav a').forEach((a, i) => a.style.setProperty('--i', i));
    document.body.classList.add('boot');
    setTimeout(() => document.body.classList.remove('boot'), 1400);
  }

  // 3) pointer spotlight: one delegated listener, rAF-throttled, writes two CSS variables only
  let raf = 0, lastEv = null;
  document.addEventListener('pointermove', (e) => {
    if (reduce || e.pointerType === 'touch') return;
    lastEv = e;
    if (raf) return;
    raf = requestAnimationFrame(() => {
      raf = 0;
      const t = lastEv.target && lastEv.target.closest && lastEv.target.closest('.kcard,.tcard');
      if (!t) return;
      const r = t.getBoundingClientRect();
      t.style.setProperty('--mx', (lastEv.clientX - r.left) + 'px');
      t.style.setProperty('--my', (lastEv.clientY - r.top) + 'px');
    });
  }, { passive: true });

  // 4) KPI count-up (only on page entrance, so live refreshes never re-animate)
  const ease = (t) => 1 - Math.pow(1 - t, 3);
  function countUp(el) {
    const txt = el.textContent.trim();
    const m = txt.match(/^([^\d\-]*)(-?[\d,]+(?:\.\d+)?)(.*)$/);
    if (!m || el.children.length) return;
    const pre = m[1], raw = m[2], post = m[3], hasComma = raw.indexOf(',') > -1, dec = (raw.split('.')[1] || '').length;
    const target = parseFloat(raw.replace(/,/g, ''));
    if (!isFinite(target) || Math.abs(target) < 2) return;
    const fmt = (v) => { const s = dec ? v.toFixed(dec) : Math.round(v).toString(); return hasComma ? Number(s).toLocaleString('en-US', { minimumFractionDigits: dec, maximumFractionDigits: dec }) : s; };
    const t0 = performance.now(), D = 800;
    el.style.minWidth = el.getBoundingClientRect().width + 'px';
    (function step(now) {
      const p = Math.min(1, (now - t0) / D);
      el.textContent = pre + fmt(target * ease(p)) + post;
      if (p < 1) requestAnimationFrame(step); else { el.textContent = txt; el.style.minWidth = ''; }
    })(t0);
  }

  // 5) page entrance: triggered by a route change (hash) or first paint, not by every data refresh
  const page = $('#page');
  let lastRoute = null, timer = 0;
  function enter() {
    page.classList.add('enter');
    const items = page.querySelectorAll('.kgrid>*,.team>*,.two>*,.grp,.phead');
    items.forEach((el, i) => el.style.setProperty('--i', Math.min(i, 14)));
    Array.from(page.children).forEach((el, i) => el.style.setProperty('--i', Math.min(i, 8)));
    if (!reduce) page.querySelectorAll('.kcard .kv').forEach(countUp);
    clearTimeout(timer); timer = setTimeout(() => page.classList.remove('enter'), 1500);
  }
  if (page) {
    new MutationObserver(() => {
      const r = location.hash || '#/';
      if (r !== lastRoute && page.children.length && !/جارٍ التحميل/.test(page.textContent.slice(0, 40))) { lastRoute = r; if (!reduce) enter(); }
    }).observe(page, { childList: true });
  }
  const app = $('#app');
  if (app) new MutationObserver(() => { if (app.style.display !== 'none' && !document.body.dataset.navDone) { document.body.dataset.navDone = '1'; bootNav(); } }).observe(app, { attributes: true, attributeFilter: ['style'] });
})();
