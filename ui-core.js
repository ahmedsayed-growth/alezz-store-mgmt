/* UI core: state, helpers, boot, router, dispatcher, modal/drawer/toast */
(function (G) {
  const K = G.KPI, ST = G.SMStore;
  const SM = (G.SM = { S: {}, pages: {}, act: {}, forms: {}, chg: {}, u: {} });
  const S = SM.S;
  Object.assign(S, { route: 'dash', f: { req: {}, kpi: { range: '14' }, tl: {}, roll: {}, rev: {} }, drawer: null, d: null, ready: false, offline: false });

  /* ---------- safe templating: interpolations are escaped unless wrapped by html`` / raw() ---------- */
  const esc = (s) => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  const raw = (s) => ({ __raw: String(s) });
  const rv = (v) => (v == null || v === false ? '' : Array.isArray(v) ? v.map(rv).join('') : typeof v === 'object' && '__raw' in v ? v.__raw : esc(v));
  const html = (st, ...v) => raw(st.reduce((o, s, i) => o + s + (i < v.length ? rv(v[i]) : ''), ''));
  Object.assign(SM.u, { esc, raw, html, rv });

  /* ---------- constants ---------- */
  const STATUS = { open: ['مفتوحة', 's-open'], in_progress: ['قيد التنفيذ', 's-prog'], blocked: ['معطّلة', 's-block'], submitted: ['بانتظار المراجعة', 's-sub'], returned: ['أُعيدت للتعديل', 's-ret'], closed: ['مغلقة', 's-closed'], cancelled: ['ملغاة', 's-canc'] };
  const CATS = ['مراجعة الطلبات', 'المرتجعات', 'متابعة الطلبات', 'الماركت بليس', 'تعديلات سلة', 'المحتوى والمنتجات', 'الأسعار والعروض', 'الحملات', 'خدمة العملاء', 'إغلاقات ومالية', 'أخرى'];
  const PRIO = { normal: ['عادية', 'p-n'], high: ['مهمة', 'p-h'], urgent: ['عاجلة', 'p-u'] };
  const EV = { created: ['🆕', 'أُنشئت'], assign: ['📌', 'طلب جديد'], start: ['▶️', 'بدأ العمل'], pause: ['⏸', 'إيقاف مؤقت'], block: ['⛔', 'تعطيل'], unblock: ['✅', 'رفع التعطيل'], submit: ['📤', 'تسليم للمراجعة'], return: ['↩️', 'إرجاع للتعديل'], close: ['🔒', 'إغلاق'], reopen: ['🔓', 'إعادة فتح'], cancel: ['🚫', 'إلغاء'], comment: ['💬', 'تعليق'], rollover: ['🔁', 'ترحيل'], checkin: ['🟢', 'تسجيل حضور'], checkout: ['🔴', 'تسجيل انصراف'], eod: ['📝', 'تقرير نهاية اليوم'], attach: ['📎', 'مرفق'] };
  const REQ_QUICK = [['إغلاق مرتجعات نما', 'المرتجعات'], ['مراجعة طلبات اليوم', 'مراجعة الطلبات'], ['تحديث حالات الطلبات', 'متابعة الطلبات'], ['متابعة الماركت بليس', 'الماركت بليس'], ['تعديل في سلة', 'تعديلات سلة'], ['تحديث محتوى منتجات', 'المحتوى والمنتجات'], ['تحديث أسعار/عروض', 'الأسعار والعروض'], ['متابعة حملة', 'الحملات']];
  const WD = ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];
  Object.assign(SM.u, { STATUS, CATS, PRIO, EV, REQ_QUICK, WD });

  /* ---------- formatting ---------- */
  const nowMs = () => Date.now();
  const dur = (m) => { if (m == null || isNaN(m)) return '—'; m = Math.round(m); if (m < 60) return m + ' د'; const h = Math.floor(m / 60), r = m % 60; return r ? `${h} س ${r} د` : `${h} س`; };
  const ago = (ts) => { if (!ts) return '—'; const m = Math.max(0, Math.round((nowMs() - new Date(ts)) / 60000)); if (m < 1) return 'الآن'; if (m < 60) return 'منذ ' + m + ' د'; if (m < 1440) return 'منذ ' + Math.floor(m / 60) + ' س'; return 'منذ ' + Math.round(m / 1440) + ' يوم'; };
  const dtShort = (ts) => (ts ? K.dayOf(ts).slice(5).replace('-', '/') + ' ' + K.timeOf(ts) : '—');
  const dayLabel = (d) => `${WD[K.dow(d)]} ${d.slice(8)}/${d.slice(5, 7)}`;
  const pct = (x) => (x == null ? '—' : x + '%');
  const sclass = (s) => (s == null ? 'sc-na' : s >= 90 ? 'sc-g' : s >= 70 ? 'sc-y' : 'sc-r');
  Object.assign(SM.u, { dur, ago, dtShort, dayLabel, pct, sclass });

  const $ = (sel, r) => (r || document).querySelector(sel);
  const $$ = (sel, r) => Array.from((r || document).querySelectorAll(sel));
  Object.assign(SM.u, { $, $$ });

  /* ---------- data helpers ---------- */
  const isMgr = () => ['owner', 'manager'].includes(S.role);
  const canSeeAll = () => ['owner', 'manager', 'viewer'].includes(S.role);
  const nm = (id) => (S.pm[id] ? S.pm[id].full_name || S.pm[id].email : '—');
  const staff = () => S.d.profiles.filter((p) => p.active && ['employee', 'manager'].includes(p.role));
  const emps = () => S.d.profiles.filter((p) => p.active && p.role === 'employee');
  const off = () => (S.d.settings.off_days || [5, 6]).map(Number);
  const setting = (k, def) => (S.d && S.d.settings && S.d.settings[k] !== undefined ? S.d.settings[k] : def);
  const startOf = (t) => { const ev = (S.evByTask[t.id] || []).filter((e) => e.kind === 'start'); return ev.length ? new Date(ev[ev.length - 1].at).getTime() : null; };
  Object.assign(SM.u, { isMgr, canSeeAll, nm, staff, emps, off, setting, startOf });

  function index() {
    const d = S.d;
    S.pm = {}; d.profiles.forEach((p) => (S.pm[p.id] = p));
    S.tm = {}; d.tasks.forEach((t) => (S.tm[t.id] = t));
    S.evByTask = {}; d.events.forEach((e) => e.task_id && (S.evByTask[e.task_id] = S.evByTask[e.task_id] || []).push(e));
    S.attByTask = {}; d.attachments.forEach((a) => (S.attByTask[a.task_id] = S.attByTask[a.task_id] || []).push(a));
    S.presence = {}; d.presence.forEach((p) => (S.presence[p.user_id] = p));
    K.configure({ off: off() });
    S.ctx = { tasks: d.tasks, events: d.events, off: off(), now: new Date().toISOString(), capMinutes: 240 };
  }

  /* ---------- toast / busy / modal / drawer ---------- */
  function toast(msg, kind) { const el = document.createElement('div'); el.className = 'toast ' + (kind || ''); el.textContent = msg; $('#toast').appendChild(el); setTimeout(() => el.classList.add('out'), kind === 'err' ? 6000 : 2600); setTimeout(() => el.remove(), kind === 'err' ? 6500 : 3000); }
  async function run(fn, okMsg) { try { const r = await fn(); if (okMsg) toast(okMsg, 'ok'); return r; } catch (e) { console.error(e); toast(ST.arErr(e), 'err'); return undefined; } }
  function openModal(title, body, opts = {}) { $('#modal').innerHTML = html`<div class="mback" data-act="closeModal"></div><div class="modal ${opts.wide ? 'wide' : ''}" role="dialog" aria-modal="true"><div class="mhead"><h3>${title}</h3><button class="x" data-act="closeModal" aria-label="إغلاق">✕</button></div><div class="mbody">${body}</div></div>`.__raw; $('#modal').classList.add('on'); const f = $('#modal [autofocus]'); if (f) setTimeout(() => f.focus(), 30); }
  function closeModal() { $('#modal').classList.remove('on'); $('#modal').innerHTML = ''; }
  Object.assign(SM.u, { toast, run, openModal, closeModal });

  /* keep focus/typed text across background re-renders */
  function snapshot(root) { const snap = []; $$('[id]', root).forEach((el) => { if (/INPUT|TEXTAREA|SELECT/.test(el.tagName) && el.type !== 'file') snap.push({ id: el.id, v: el.value, c: el.type === 'checkbox' ? el.checked : null, s: el.selectionStart, e: el.selectionEnd, f: el === document.activeElement }); }); return snap; }
  function restore(snap) { snap.forEach((x) => { const el = document.getElementById(x.id); if (!el) return; if (x.c !== null) el.checked = x.c; else if (el.value !== x.v && !el.hasAttribute('data-nosnap')) el.value = x.v; if (x.f) { el.focus(); try { el.setSelectionRange(x.s, x.e); } catch (e) {} } }); }

  function render() {
    if (!S.ready) return;
    const page = $('#page'), snap = snapshot(page), sc = window.scrollY;
    const fn = SM.pages[S.route] || SM.pages.dash;
    try { page.innerHTML = fn().__raw; } catch (e) { console.error(e); page.innerHTML = '<div class="card">حدث خطأ أثناء عرض الصفحة: ' + esc(e.message) + '</div>'; }
    restore(snap); window.scrollTo(0, sc); renderChrome(); if (S.drawer) renderDrawer();
    if (SM.afterRender) try { SM.afterRender(); } catch (e) { console.error(e); }
  }
  SM.render = render;

  /* ---------- navigation ---------- */
  function navItems() {
    const pend = S.d ? S.d.tasks.filter((t) => t.status === 'submitted').length : 0;
    const ackPend = S.d && S.d.ack ? S.d.ack.filter((a) => a.status !== 'mine' && a.decision === 'pending').length : 0;
    const unans = S.d && S.d.templates ? S.d.templates.filter((t) => t.assignee === S.me.id && t.active && !(S.d.ack || []).some((a) => a.template_id === t.id && a.user_id === S.me.id)).length : 0;
    const trkOpen = S.d && S.d.mpTrack ? S.d.mpTrack.filter((r) => ['yes', 'partial'].includes(r.answer) && !r.verified && ['owner', 'manager'].includes(S.role) || (S.role === 'employee' && r.due_date && r.due_date < K.todayStr() && (!r.answer || r.answer === 'no'))).length : 0;
    const mpPend = S.d && S.d.mpItems ? S.d.mpItems.filter((x) => x.approval === 'pending').length : 0;
    if (S.role === 'employee' && S.me.scored === false) return [['mp', '🛒', 'مساحة الأسواق']];
    if (S.role === 'employee') return [['myday', '🗓', 'يومي'], ['duties', '🎯', 'اختصاصي', unans], ...(S.me.mp_access ? [['mp', '🛒', 'الأسواق (متابعة مكوك)'], ['trk', '🧮', 'التتبع والمطابقة', trkOpen]] : []), ['myreq', '📥', 'طلباتي'], ['eod', '📝', 'نهاية اليوم'], ['mykpi', '📊', S.me.scored === false ? 'نشاطي' : 'أدائي'], ['mylog', '🕒', 'سجلي الزمني']];
    const base = [['dash', '🏠', 'لوحة القيادة'], ['people', '👤', 'الأشخاص والحضور'], ['board', '✅', 'مهام اليوم'], ['req', '📥', 'الطلبات'], ['review', '🔎', 'المراجعة', pend], ['roll', '🔁', 'المرحَّلات'], ['kpi', '📊', 'الأداء والمؤشرات'], ['mon', '🛰', 'مراقب KPI'], ['mp', '🛒', 'الأسواق (مكوك)', mpPend], ['trk', '🧮', 'التتبع والمطابقة', trkOpen], ['ack', '🎯', 'الاختصاصات', ackPend], ['tl', '🕒', 'السجل الزمني'], ['audit', '🧾', 'سجل التدقيق']];
    if (S.role === 'viewer') return base.filter((x) => !['review'].includes(x[0]));
    const unread = SM.unread ? SM.unread() : 0;
    return [...base.slice(0, 1), ['inbox', '🔔', 'الإشعارات', unread], ...base.slice(1), ['tpl', '🗂', 'قائمة المهام اليومية'], ...(S.role === 'owner' && SM.pages.docs ? [['docs', '📁', 'العقود والمستندات']] : []), ['mail', '✉️', 'البريد'], ['team', '👥', 'الفريق والصلاحيات'], ['set', '⚙️', 'الإعدادات']];
  }
  function renderChrome() {
    const items = navItems();
    $('#nav').innerHTML = items.map((i) => html`<a href="#/${i[0]}" class="${S.route === i[0] ? 'on' : ''}" data-act="nav" data-r="${i[0]}"><span class="ic">${i[1]}</span><span>${i[2]}</span>${i[3] ? html`<b class="bdg">${i[3]}</b>` : ''}</a>`.__raw).join('');
    const pend = S.d ? S.d.tasks.filter((t) => t.status === 'submitted').length : 0;
    document.title = (pend && isMgr() ? `(${pend}) ` : '') + 'نظام إدارة المتجر الإلكتروني — العز للعود';
    const me = S.me;
    const demo = S.be.mode === 'demo';
    $('#who').innerHTML = html`<div class="avatar">${(me.full_name || '?').trim().slice(0, 1)}</div><div class="wtxt"><b>${me.full_name || me.email}</b><small>${{ owner: 'المالك', manager: 'مدير', employee: me.scored === false ? 'حساب خارجي' : 'موظف', viewer: 'عرض فقط', pending: 'بانتظار الاعتماد' }[me.role]}</small></div>`.__raw;
    $('#today').textContent = dayLabel(K.todayStr()) + ' · ' + K.timeOf(Date.now());
    $('#modebadge').innerHTML = demo ? '<span class="pill warn">وضع تجريبي — بيانات غير حقيقية</span>' : '<span class="pill ok">متصل</span>';
    $('#demosw').innerHTML = demo ? html`<label>عرض بصلاحية: <select id="demoUser" data-change="demoUser" data-nosnap>${S.be.demoUsers().map((p) => html`<option value="${p.id}" ${p.id === me.id ? raw('selected') : ''}>${p.full_name} (${p.role})</option>`)}</select></label>`.__raw : '';
    $('#offline').style.display = S.offline ? 'block' : 'none';
    if (SM.paintShift) SM.paintShift();
  }

  function guardRoute(r) {
    const emp = S.role === 'employee', agency = emp && S.me.scored === false;
    const own = ['myday', 'duties', 'myreq', 'eod', 'mykpi', 'mylog'];
    const def = agency ? 'mp' : emp ? 'myday' : 'dash';
    if (agency) return r === 'mp' ? r : def;
    if (emp) return own.concat(S.me.mp_access ? ['mp', 'trk'] : []).includes(r) ? r : def;
    if (r === 'docs' && S.role !== 'owner') return def;
    if (r === 'inbox' && S.role === 'viewer') return def;
    return own.includes(r) ? def : r;
  }
  function go(r) { r = guardRoute(r); S.route = r; if (location.hash !== '#/' + r) history.replaceState(null, '', '#/' + r); document.body.classList.remove('navopen'); render(); window.scrollTo(0, 0); }
  SM.go = go;

  /* ---------- dispatcher ---------- */
  document.addEventListener('click', (ev) => {
    const el = ev.target.closest('[data-act]'); if (!el) return;
    const name = el.getAttribute('data-act'); const fn = SM.act[name];
    if (el.tagName === 'A') ev.preventDefault();
    if (fn) { if (el.dataset.stop) ev.stopPropagation(); fn(el, ev); }
  });
  document.addEventListener('submit', (ev) => { const f = ev.target.closest('form[data-form]'); if (!f) return; ev.preventDefault(); const fn = SM.forms[f.getAttribute('data-form')]; if (fn) fn(f, ev); });
  document.addEventListener('change', (ev) => { const el = ev.target.closest('[data-change]'); if (el && SM.chg[el.getAttribute('data-change')]) SM.chg[el.getAttribute('data-change')](el, ev); });
  let _deb; document.addEventListener('input', (ev) => { const el = ev.target.closest('[data-input]'); if (!el) return; clearTimeout(_deb); _deb = setTimeout(() => SM.chg[el.getAttribute('data-input')](el, ev), 250); });
  document.addEventListener('keydown', (ev) => { if (ev.key === 'Escape') { if ($('#modal').classList.contains('on')) closeModal(); else if (S.drawer) SM.act.closeDrawer(); } });
  window.addEventListener('hashchange', () => { const r = location.hash.replace('#/', ''); if (r && SM.pages[r] && r !== S.route && S.ready) go(r); });

  /* ---------- live timers ---------- */
  setInterval(() => {
    $$('[data-since]').forEach((el) => { const s = +el.getAttribute('data-since'); if (!s) return; const sec = Math.max(0, Math.floor((Date.now() - s) / 1000)); const h = String(Math.floor(sec / 3600)).padStart(2, '0'), m = String(Math.floor((sec % 3600) / 60)).padStart(2, '0'), ss = String(sec % 60).padStart(2, '0'); el.textContent = `${h}:${m}:${ss}`; });
    const c = $('#today'); if (c && S.ready) c.textContent = dayLabel(K.todayStr()) + ' · ' + K.timeOf(Date.now());
  }, 1000);

  /* ---------- load / refresh ---------- */
  async function load(daily) {
    const be = S.be;
    try {
      if (daily !== false) { await be.generateToday(); await be.rollover(); }
      S.d = await be.loadAll(K.addDays(K.todayStr(), -45));
      S.offline = false; index();
      const mine = S.d.profiles.find((p) => p.id === S.me.id); if (mine) { S.me = mine; S.role = mine.role; }
      S.day = K.todayStr();
    } catch (e) { console.error(e); S.offline = true; if (!S.d) throw e; }
    render();
  }
  SM.load = load;

  function startLoops() {
    S.be.subscribe(() => load(false));
    setInterval(() => { if (document.hidden) return; const d = K.todayStr(); load(d !== S.day); }, 30000);
    const ping = () => { if (S.role === 'employee' || isMgr()) { const cur = S.d && S.d.tasks.find((t) => t.assignee === S.me.id && t.status === 'in_progress'); (S.be.heartbeat ? S.be.heartbeat(!document.hidden, cur ? cur.id : null) : S.be.ping(cur ? cur.id : null)).catch(() => {}); } };
    ping(); setInterval(ping, 60000);
    document.addEventListener('visibilitychange', () => { ping(); if (!document.hidden) load(K.todayStr() !== S.day); });
  }

  async function enter(session) {
    S.me = session.profile; S.role = S.me.role;
    if (S.role === 'pending' || !S.role) return showPending();
    S.ready = true; $('#auth').style.display = 'none'; $('#app').style.display = 'flex';
    const agency = S.role === 'employee' && S.me.scored === false;
    const def = agency ? 'mp' : S.role === 'employee' ? 'myday' : 'dash';
    const hr = location.hash.replace('#/', ''); S.route = hr && SM.pages[hr] ? hr : def;
    if (agency && S.route !== 'mp') S.route = def;
    if (S.role === 'employee' && !agency && !['myday', 'duties', 'myreq', 'eod', 'mykpi', 'mylog', ...(S.me.mp_access ? ['mp', 'trk'] : [])].includes(S.route)) S.route = def;
    if (S.role !== 'employee' && ['myday', 'duties', 'myreq', 'eod', 'mykpi', 'mylog'].includes(S.route)) S.route = def;
    if (S.role === 'viewer' && S.route === 'mp') S.route = 'mp';
    $('#page').innerHTML = '<div class="card">جارٍ التحميل…</div>';
    await load(); if (!S._loops) { S._loops = true; startLoops(); }
  }
  SM.enter = enter;
  function showPending() { S.ready = false; $('#app').style.display = 'none'; $('#auth').style.display = 'flex'; $('#authbox').innerHTML = html`<h2>بانتظار اعتماد أحمد</h2><p>تم إنشاء حسابك (<b>${S.me.full_name}</b>) وهو الآن بانتظار تحديد صلاحيتك. سيظهر لك النظام تلقائيًا بعد الاعتماد.</p><button class="btn" data-act="recheck">تحديث</button> <button class="btn ghost" data-act="logout">تسجيل خروج</button>${S.be.demoUsers ? raw('<p style="margin-top:14px"><label>وضع التجربة — عرض بصلاحية: <select id="demoUser" data-change="demoUser" data-nosnap>' + S.be.demoUsers().map((p) => '<option value="' + p.id + '"' + (p.id === S.me.id ? ' selected' : '') + '>' + String(p.full_name).replace(/</g, '&lt;') + ' (' + p.role + ')</option>').join('') + '</select></label></p>') : ''}`.__raw; }
  SM.showPending = showPending;

  /* ---------- boot ---------- */
  async function boot() {
    const cfg = G.SM_CONFIG || {}; S.cfg = cfg;
    const live = cfg.SUPABASE_URL && cfg.SUPABASE_ANON_KEY && G.supabase;
    S.be = live ? new ST.SupaBackend(cfg) : new ST.DemoBackend();
    $('#brandsub').textContent = cfg.BRAND_SUB || 'العز للعود';
    try {
      const s = await S.be.init();
      if (s) return enter(s);
      showAuth();
    } catch (e) { console.error(e); showAuth(ST.arErr(e)); }
  }
  function showAuth(err) {
    $('#app').style.display = 'none'; $('#auth').style.display = 'flex';
    $('#authbox').innerHTML = html`<h2>تسجيل الدخول</h2>${err ? html`<div class="note err">${err}</div>` : ''}
      <form data-form="login" class="fgrid1"><label>البريد الإلكتروني<input name="u" type="email" inputmode="email" dir="ltr" autocomplete="username" placeholder="name@company.com" required autofocus></label><label>كلمة المرور<input name="p" type="password" autocomplete="current-password" required></label><button class="btn primary">دخول</button></form>
      <div class="sep">أو</div><button class="btn ghost" data-act="showReg">إنشاء حساب جديد (يحتاج اعتماد أحمد)</button>`.__raw;
  }
  SM.showAuth = showAuth;
  SM.act.showReg = () => { $('#authbox').innerHTML = html`<h2>حساب جديد</h2><form data-form="register" class="fgrid1"><label>الاسم الكامل<input name="n" required autofocus></label><label>البريد الإلكتروني (الرسمي)<input name="u" type="email" inputmode="email" dir="ltr" autocomplete="username" placeholder="name@company.com" required></label><label>كلمة المرور (6 أحرف على الأقل)<input name="p" type="password" minlength="6" required autocomplete="new-password"></label><button class="btn primary">إنشاء الحساب</button></form><button class="btn ghost" data-act="showLogin">لدي حساب</button>`.__raw; };
  SM.act.showLogin = () => showAuth();
  SM.forms.login = async (f) => { const v = new FormData(f); const s = await run(() => S.be.signIn(v.get('u'), v.get('p'))); if (s) enter(s); };
  SM.forms.register = async (f) => { const v = new FormData(f); const s = await run(() => S.be.signUp(v.get('u'), v.get('p'), v.get('n'))); if (s) enter(s); };
  SM.act.logout = async () => { await S.be.signOut(); location.hash = ''; location.reload(); };
  SM.act.recheck = async () => { const s = await run(() => S.be.init()); if (s) enter(s); };
  SM.chg.demoUser = async (el) => { S.be.switchUser(el.value); const s = await S.be.init(); closeModal(); S.drawer = null; $('#drawer').classList.remove('on'); S.ready = false; await enter(s); };
  SM.act.nav = (el) => go(el.dataset.r);
  SM.act.menu = () => document.body.classList.toggle('navopen');
  SM.act.closeModal = closeModal;
  SM.boot = boot;
})(window);
