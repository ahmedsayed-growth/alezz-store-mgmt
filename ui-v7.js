/* UI v7 — people pages, live presence + end-of-day report, AHT, notifications inbox, roster (pre-registered people).
   Loaded after ui-track.js. Pure additions on SM. */
(function (G) {
  const SM = G.SM, S = SM.S, K = G.KPI, U = SM.u, A = SM.act, F = SM.forms, P = SM.pages;
  const { html, raw, dur, dayLabel, nm, staff, isMgr, run, toast, openModal, closeModal, $, empty, kcard } = U;
  const refresh = () => SM.load(false);
  const doRun = async (fn, ok) => { const r = await run(fn, ok); await refresh(); return r; };
  const T0 = () => K.todayStr();
  const claimed = (p) => p.claimed !== false;
  const OPEN = ['open', 'in_progress', 'blocked', 'returned'];
  const owner = () => S.role === 'owner';
  S.f.person = S.f.person || { id: null, tab: 'today' };
  S.f.ppl = S.f.ppl || { day: null };
  S.f.inbox = S.f.inbox || { filter: 'all' };

  /* =========================================================== AHT ===== */
  /* AHT = average handling time: net minutes a person actually worked on a task (start→pause/submit/block, each
     session capped), summed per task, averaged over the tasks finished in the period. Tasks never timed are
     excluded from the average and counted separately so the number is not silently inflated or deflated. */
  function aht(uid, from, to) {
    const ev = S.d.events.filter((e) => e.subject_id === uid);
    const sess = K.sessions(ev, Object.assign({}, S.ctx, { now: new Date().toISOString() })).filter((s) => !s.live);
    const perTask = {}; sess.forEach((s) => (perTask[s.taskId] = (perTask[s.taskId] || 0) + s.minutes));
    const done = S.d.tasks.filter((t) => t.assignee === uid && ['submitted', 'closed'].includes(t.status) && t.done_at && K.dayOf(t.done_at) >= from && K.dayOf(t.done_at) <= to);
    const timed = done.filter((t) => perTask[t.id] > 0);
    const vals = timed.map((t) => perTask[t.id]).sort((a, b) => a - b);
    const avg = vals.length ? Math.round(vals.reduce((a, b) => a + b, 0) / vals.length) : null;
    const med = vals.length ? vals[Math.floor(vals.length / 2)] : null;
    const byCat = {};
    timed.forEach((t) => { const c = t.category || 'أخرى'; (byCat[c] = byCat[c] || []).push(perTask[t.id]); });
    const cats = Object.entries(byCat).map(([c, a]) => ({ cat: c, n: a.length, avg: Math.round(a.reduce((x, y) => x + y, 0) / a.length) })).sort((a, b) => b.n - a.n);
    return { done: done.length, timed: timed.length, avg, med, cats, totalMin: vals.reduce((a, b) => a + b, 0) };
  }
  U.aht = aht;
  const ahtTxt = (a) => (a.avg == null ? '—' : dur(a.avg));

  /* ====================================================== PRESENCE ===== */
  const pdRow = (uid, day) => ((S.d.presDay || []).find((r) => r.user_id === uid && r.day === day));
  const hhmm = (ts) => (ts ? K.timeOf(ts) : '—');
  const mm = (sec) => dur(Math.round((sec || 0) / 60));
  function presence(p, day) {
    if (!claimed(p)) return { key: 'unclaimed', label: 'لم يسجّل بعد', cls: '' };
    const r = pdRow(p.id, day), live = S.presence[p.id], isToday = day === T0();
    if (!r) return { key: 'never', label: isToday ? 'لم يفتح اللوحة اليوم' : 'لم يفتح اللوحة', cls: 'bad', r: null };
    if (r.last_logout) return { key: 'out', label: 'سجّل خروج ' + hhmm(r.last_logout), cls: 'warn', r };
    if (isToday) {
      const ls = Math.max(live ? new Date(live.last_seen).getTime() : 0, new Date(r.last_seen).getTime());
      if (Date.now() - ls < 3 * 60000) return { key: 'online', label: 'متصل الآن', cls: 'ok', r };
      return { key: 'offline', label: 'غير متصل منذ ' + hhmm(ls) + ' (أغلق الصفحة)', cls: 'warn', r };
    }
    return { key: 'closed', label: 'أغلق الصفحة ' + hhmm(r.last_seen), cls: 'warn', r };
  }
  U.presence = presence;
  const dot = (cls) => html`<i class="pdot ${cls}"></i>`;

  function dayReport(day) {
    const L = staff().filter(claimed).concat(staff().filter((p) => !claimed(p)));
    const rows = L.map((p) => ({ p, st: presence(p, day) }));
    const c = (k) => rows.filter((x) => x.st.key === k).length;
    const real = rows.filter((x) => x.st.key !== 'unclaimed');
    const opened = real.filter((x) => x.st.r).length;
    return { rows, opened, total: real.length, online: c('online'), offline: c('offline') + c('closed'), out: c('out'), never: c('never'), unclaimed: c('unclaimed') };
  }
  function reportText(day) {
    const R = dayReport(day);
    const head = `تقرير حضور ${dayLabel(day)} — فتح اللوحة ${R.opened} من ${R.total} · متصل الآن ${R.online} · أغلق/غير متصل ${R.offline} · سجّل خروج ${R.out} · لم يفتح ${R.never}`;
    const lines = R.rows.map((x) => { const r = x.st.r; return `- ${x.p.full_name}: ${x.st.label}` + (r ? ` | أول دخول ${hhmm(r.first_seen)} | آخر ظهور ${hhmm(r.last_seen)} | نشط ${mm(r.active_seconds)} | خامل ${mm(r.idle_seconds)} | جلسات ${r.sessions}` : ''); });
    return [head, ...lines].join('\n');
  }

  /* ========================================================= PEOPLE ===== */
  const initial = (p) => (p.full_name || '?').trim().slice(0, 1);
  function personCard(p) {
    const T = T0(), s = K.dayScore(p.id, T, S.d.tasks, S.d.events), st = presence(p, T);
    const open = S.d.tasks.filter((t) => t.assignee === p.id && (OPEN.includes(t.status) || t.status === 'submitted')).length;
    const a = aht(p.id, K.addDays(T, -30), T);
    return html`<div class="card pplcard" data-act="openPerson" data-id="${p.id}" tabindex="0">
      <div class="ph"><div class="avatar sm">${initial(p)}</div><div class="grow"><b>${p.full_name}</b><br><small class="muted">${p.job_title || ''}</small></div>${p.scored === false ? html`<span class="chip">بلا نقاط</span>` : ''}</div>
      <div class="pstat"><span>${dot(st.cls)} ${st.label}</span></div>
      <div class="pgrid"><div><b>${s.done}/${s.planned}</b><small>اليوم</small></div><div><b>${open}</b><small>مفتوحة</small></div><div><b>${ahtTxt(a)}</b><small>AHT (30 يوم)</small></div></div>
      <div class="pact"><button class="btn sm primary" data-act="openPerson" data-id="${p.id}" data-stop="1">صفحة ${p.full_name.split(' ')[0]}</button>${owner() ? html`<button class="btn sm" data-act="newReq" data-who="${p.id}" data-stop="1">➕ مهمة</button>` : ''}</div></div>`;
  }
  P.people = () => {
    const day = S.f.ppl.day || T0(), R = dayReport(day), L = staff();
    const from = K.addDays(T0(), -30);
    return html`<div class="phead"><div><h2>الأشخاص والحضور</h2><p class="muted">صفحة لكل شخص، وحضور اللوحة لحظة بلحظة وتقرير نهاية اليوم.</p></div>${owner() ? html`<div class="phact"><button class="btn primary" data-act="rosterAdd">➕ إضافة شخص</button></div>` : ''}</div>
      <div class="pplgrid">${L.length ? L.map(personCard) : empty('لا يوجد أشخاص بعد. أضف أول شخص بزر «إضافة شخص».')}</div>
      <div class="card"><div class="ph"><h4 class="grow">حضور اللوحة — ${dayLabel(day)}</h4><label class="inl">اليوم<input type="date" id="pplDay" value="${day}" max="${T0()}" data-change="pplDay" data-nosnap></label><button class="btn sm" data-act="repCopy">نسخ التقرير</button>${owner() ? html`<button class="btn sm" data-act="repMail">إضافته للبريد</button>` : ''}</div>
        <div class="sumline"><span class="chip ok">متصل الآن ${R.online}</span><span class="chip">فتح اللوحة ${R.opened} من ${R.total}</span><span class="chip warn">أغلق/غير متصل ${R.offline}</span><span class="chip warn">سجّل خروج ${R.out}</span><span class="chip bad">لم يفتح ${R.never}</span>${R.unclaimed ? html`<span class="chip">لم يسجّل حسابه ${R.unclaimed}</span>` : ''}</div>
        <div class="scroll"><table class="tbl"><thead><tr><th>الشخص</th><th>الحالة</th><th>أول دخول</th><th>آخر ظهور</th><th>وقت نشط</th><th>وقت خامل (تبويب مخفي)</th><th>جلسات</th></tr></thead><tbody>
        ${R.rows.map((x) => { const r = x.st.r; return html`<tr><td><a href="#/person" data-act="openPerson" data-id="${x.p.id}"><b>${x.p.full_name}</b></a></td><td>${dot(x.st.cls)} ${x.st.label}</td><td>${r ? hhmm(r.first_seen) : '—'}</td><td>${r ? hhmm(r.last_seen) : '—'}</td><td>${r ? mm(r.active_seconds) : '—'}</td><td>${r ? mm(r.idle_seconds) : '—'}</td><td>${r ? r.sessions : '—'}</td></tr>`; })}</tbody></table></div>
        <p class="muted sm">«متصل الآن» = نبضة خلال آخر 3 دقائق. «أغلق الصفحة» تُستنتج من توقف النبض دون تسجيل خروج. الوقت الخامل = اللوحة مفتوحة لكن التبويب مخفي.</p></div>
      <div class="card"><div class="ph"><h4 class="grow">AHT — متوسط زمن معالجة المهمة (آخر 30 يوم)</h4></div>
        <div class="scroll"><table class="tbl"><thead><tr><th>الشخص</th><th>مهام مُسلَّمة</th><th>بتوقيت</th><th>AHT</th><th>الوسيط</th><th>إجمالي وقت العمل</th></tr></thead><tbody>
        ${L.map((p) => { const a = aht(p.id, from, T0()); return html`<tr><td><b>${p.full_name}</b></td><td>${a.done}</td><td>${a.timed}</td><td><b>${ahtTxt(a)}</b></td><td>${a.med == null ? '—' : dur(a.med)}</td><td>${a.totalMin ? dur(a.totalMin) : '—'}</td></tr>`; })}</tbody></table></div>
        <p class="muted sm">AHT = متوسط دقائق العمل الفعلي (من «بدء» إلى «إيقاف/تسليم/تعطيل») للمهمة الواحدة. المهام التي سلّمها صاحبها دون تشغيل المؤقّت تُستثنى من المتوسط وتظهر في الفرق بين «مُسلَّمة» و«بتوقيت».</p></div>`;
  };
  SM.chg.pplDay = (el) => { S.f.ppl.day = el.value || null; SM.render(); };
  A.repCopy = async () => { try { await navigator.clipboard.writeText(reportText(S.f.ppl.day || T0())); toast('تم نسخ التقرير', 'ok'); } catch (e) { toast('تعذّر النسخ', 'err'); } };
  A.repMail = () => doRun(() => S.be.queueEmail('[إدارة المتجر] حضور اللوحة — ' + (S.f.ppl.day || T0()), '<pre dir="rtl" style="font-family:Tahoma,Arial">' + reportText(S.f.ppl.day || T0()).replace(/</g, '&lt;') + '</pre>', S.d.settings.review_email || ''), 'أُضيف إلى البريد');
  A.openPerson = (el) => { S.f.person = { id: el.dataset.id, tab: (S.f.person && S.f.person.id === el.dataset.id) ? S.f.person.tab : 'today' }; SM.go('person'); };

  /* ========================================================== PERSON ===== */
  A.personTab = (el) => { S.f.person.tab = el.dataset.v; SM.render(); };
  P.person = () => {
    const pf = S.f.person, p = pf && S.pm[pf.id];
    if (!p) return html`<div class="phead"><h2>صفحة شخص</h2></div><div class="card">${empty('اختر شخصًا من «الأشخاص والحضور».')}<p><button class="btn" data-act="nav" data-r="people">← الأشخاص</button></p></div>`;
    const T = T0(), id = p.id, tasks = S.d.tasks.filter((t) => t.assignee === id);
    const sum = K.summary(id, K.addDays(T, -30), T, S.ctx), a = aht(id, K.addDays(T, -30), T), st = presence(p, T), s = K.dayScore(id, T, S.d.tasks, S.d.events);
    const lists = {
      today: tasks.filter((t) => OPEN.includes(t.status) || t.status === 'submitted' || U.doneToday(t)).sort(U.order),
      open: tasks.filter((t) => OPEN.includes(t.status) || t.status === 'submitted').sort(U.order),
      done: tasks.filter((t) => ['closed', 'submitted'].includes(t.status) && t.done_at && K.dayOf(t.done_at) >= K.addDays(T, -14)).sort((x, y) => new Date(y.done_at) - new Date(x.done_at)),
      tpl: null,
    };
    const tabs = [['today', 'اليوم'], ['open', 'المفتوحة'], ['done', 'المنجزة (14 يوم)'], ['tpl', 'مهامه اليومية'], ['aht', 'AHT حسب التصنيف']];
    const body = pf.tab === 'tpl' ? tplList(p) : pf.tab === 'aht' ? ahtTable(a) : (lists[pf.tab] || []).length ? html`${(lists[pf.tab]).map((t) => html`<div class="prow">${U.trow(t, 'mgr')}${owner() ? html`<div class="ownact"><button class="btn sm" data-act="editReq" data-id="${t.id}">✏️ تعديل</button>${OPEN.includes(t.status) ? html`<button class="btn sm" data-act="cancelTask" data-id="${t.id}">إلغاء</button>` : ''}<button class="btn sm ghost danger" data-act="delTask" data-id="${t.id}">🗑 حذف</button></div>` : ''}</div>`)}` : empty('لا توجد مهام في هذا التبويب.');
    return html`<div class="phead"><div class="ph"><button class="btn sm ghost" data-act="nav" data-r="people">← الأشخاص</button><div class="avatar">${initial(p)}</div><div><h2>${p.full_name}</h2><p class="muted">${p.job_title || ''}${p.email ? html` · <span dir="ltr">${p.email}</span>` : ''}</p></div></div>
      <div class="phact">${owner() ? html`<button class="btn primary" data-act="newReq" data-who="${id}">➕ مهمة جديدة</button><button class="btn" data-act="tplModal" data-who="${id}">➕ مهمة يومية</button>${claimed(p) ? html`<button class="btn" data-act="profModal" data-id="${id}">⚙️ الصلاحيات</button>` : html`<button class="btn" data-act="rosterEdit" data-id="${id}">✏️ البيانات والبريد</button>`}` : ''}</div></div>
      <div class="card"><div class="sumline">${dot(st.cls)} <b>${st.label}</b>${!claimed(p) ? html`<span class="chip">سيُربط حسابه تلقائيًا عند تسجيله بالبريد المذكور ويظل بانتظار اعتمادك</span>` : ''}${p.scored === false ? html`<span class="chip">حساب خارجي — بلا نقاط أداء</span>` : ''}${p.mp_access ? html`<span class="chip">متابعة الأسواق</span>` : ''}</div></div>
      <div class="kgrid">${kcard('اليوم', s.done + '/' + s.planned, s.score == null ? 'لا خطة اليوم' : 'نتيجة اليوم ' + s.score + '%')}${kcard('مفتوحة الآن', tasks.filter((t) => OPEN.includes(t.status) || t.status === 'submitted').length, sum.rollovers + ' ترحيل / 30 يوم')}${kcard('الإنجاز (30 يوم)', U.pct(sum.completionPct), 'في الموعد ' + U.pct(sum.onTimePct))}${kcard('AHT', ahtTxt(a), a.timed + ' مهمة بتوقيت من ' + a.done)}${kcard('زمن أول استجابة', sum.avgRespMin == null ? '—' : dur(sum.avgRespMin), 'للطلبات')}</div>
      <div class="tabs">${tabs.map((t) => html`<button class="tab ${pf.tab === t[0] ? 'on' : ''}" data-act="personTab" data-v="${t[0]}">${t[1]}${lists[t[0]] ? html` <span class="cnt">${lists[t[0]].length}</span>` : ''}</button>`)}</div>
      <div class="card pcard">${body}</div>`;
  };
  function tplList(p) {
    const L = S.d.templates.filter((t) => t.assignee === p.id).sort((a, b) => (b.active - a.active) || String(a.code).localeCompare(String(b.code)));
    if (!L.length) return empty('لا توجد مهام يومية لهذا الشخص بعد.');
    return html`<div class="scroll"><table class="tbl"><thead><tr><th>الكود</th><th>المهمة</th><th>التكرار</th><th>التصنيف</th><th>الحالة</th><th></th></tr></thead><tbody>${L.map((t) => html`<tr class="${t.active ? '' : 'dim'}"><td><small>${t.code || ''}</small></td><td>${t.title}</td><td>${U.cadLabel(t)}</td><td>${t.category}</td><td>${t.active ? 'فعّالة' : 'متوقفة'}</td><td>${owner() ? html`<button class="btn sm" data-act="tplModal" data-id="${t.id}">تعديل</button>` : ''}</td></tr>`)}</tbody></table></div>`;
  }
  function ahtTable(a) {
    if (!a.cats.length) return empty('لا توجد مهام مُسلَّمة بتوقيت خلال 30 يومًا.');
    const mx = Math.max.apply(null, a.cats.map((c) => c.avg));
    return html`<div class="pad">${a.cats.map((c) => U.bar(c.cat + ' (' + c.n + ')', c.avg, mx))}<p class="muted sm">القيم بالدقائق: متوسط وقت العمل الفعلي للمهمة في كل تصنيف.</p></div>`;
  }
  A.tplModal0 = A.tplModal;
  if (A.tplModal) { const orig = A.tplModal; A.tplModal = (el) => { orig(el); if (!el.dataset.id && el.dataset.who) { const sel = $('form[data-form="tpl"] select[name="assignee"]'); if (sel) sel.value = el.dataset.who; } }; }

  /* ======================================================== ROSTER ===== */
  const roleOpts = [['employee', 'موظف'], ['manager', 'مدير'], ['viewer', 'عرض فقط']];
  A.rosterAdd = () => openModal('إضافة شخص', html`<form data-form="rosterAdd" class="fgrid1">
    <label>الاسم<input name="n" required autofocus></label>
    <label>البريد الرسمي (يسجّل به الشخص لاحقًا؛ اتركه فارغًا لحساب لن يسجّل بنفسه)<input name="e" type="email" dir="ltr" placeholder="name@alezz-oud.com"></label>
    <label>المسمّى<input name="j"></label>
    <label>الدور<select name="r">${roleOpts.map((r) => html`<option value="${r[0]}">${r[1]}</option>`)}</select></label>
    <label class="chk"><input type="checkbox" name="sc" checked> يُحتسب أداؤه بالنقاط</label>
    <label class="chk"><input type="checkbox" name="mp"> يتابع مساحة الأسواق (مكوك)</label>
    <button class="btn primary">إضافة</button><p class="muted sm">يظهر فورًا في قوائم «المكلَّف». عند تسجيله بنفس البريد يُربط حسابه بهذه الصفحة تلقائيًا ويبقى بانتظار اعتمادك.</p></form>`);
  F.rosterAdd = async (f) => { const o = { name: f.n.value, email: f.e.value, job: f.j.value, role: f.r.value, scored: f.sc.checked, mp: f.mp.checked }; closeModal(); await doRun(() => S.be.rosterAdd(o), 'تمت الإضافة'); };
  A.rosterEdit = (el) => { const p = S.pm[el.dataset.id]; openModal('بيانات ' + p.full_name, html`<form data-form="rosterEdit" data-id="${p.id}" class="fgrid1"><label>الاسم<input name="n" value="${p.full_name}" required></label><label>البريد الرسمي<input name="e" type="email" dir="ltr" value="${p.email || ''}"></label><label>المسمّى<input name="j" value="${p.job_title || ''}"></label><button class="btn primary">حفظ</button></form>`); };
  F.rosterEdit = async (f) => { const id = f.dataset.id, o = { name: f.n.value, email: f.e.value, job: f.j.value }; closeModal(); await doRun(() => S.be.rosterUpdate(id, o), 'تم الحفظ'); };
  A.rosterLink = (el) => {
    const p = S.pm[el.dataset.id], pend = S.d.profiles.filter((x) => x.role === 'pending' && claimed(x));
    openModal('ربط ' + p.full_name + ' بحساب مسجَّل', pend.length ? html`<form data-form="rosterLink" data-id="${p.id}" class="fgrid1"><label>الحساب (سجّل ببريد مختلف عن المذكور)<select name="a">${pend.map((x) => html`<option value="${x.id}">${x.full_name} — ${x.email}</option>`)}</select></label><button class="btn primary">ربط</button><p class="muted sm">يُنقل كل ما يخص ${p.full_name} (مهام، قوالب، سجل) إلى هذا الحساب ويبقى بانتظار اعتمادك.</p></form>` : html`<p>لا توجد حسابات بانتظار الاعتماد حاليًا. اطلب منه التسجيل أولًا ثم ارجع هنا.</p>`);
  };
  F.rosterLink = async (f) => { const id = f.dataset.id, acc = f.a.value; closeModal(); await doRun(() => S.be.claimRoster(id, acc), 'تم الربط — اعتمد الحساب من «الفريق»'); };

  const teamOrig = P.team;
  P.team = () => {
    const R = S.d.profiles.filter((p) => !claimed(p)), pend = S.d.profiles.filter((p) => p.role === 'pending' && claimed(p));
    const card = owner() ? html`<div class="card"><div class="ph"><h4 class="grow">الأشخاص المُضافون مسبقًا (لم يسجّلوا بعد)</h4><button class="btn sm primary" data-act="rosterAdd">➕ إضافة شخص</button></div>
      ${R.length ? html`<div class="scroll"><table class="tbl"><tbody>${R.map((p) => html`<tr><td><b>${p.full_name}</b><br><small class="muted">${p.job_title || ''}</small></td><td dir="ltr">${p.email || html`<span class="muted">بلا بريد</span>`}</td><td><button class="btn sm" data-act="openPerson" data-id="${p.id}">صفحته</button> <button class="btn sm" data-act="rosterEdit" data-id="${p.id}">البريد</button> ${pend.length ? html`<button class="btn sm" data-act="rosterLink" data-id="${p.id}">ربط بحساب</button>` : ''}</td></tr>`)}</tbody></table></div>` : html`<p class="muted">الجميع سجّلوا حساباتهم.</p>`}
      <p class="muted sm">أرسل لكل شخص رابط اللوحة ليسجّل بالبريد الرسمي نفسه؛ يظهر هنا في «بانتظار الاعتماد» بدوره المحدد مسبقًا.</p></div>` : '';
    return html`${card}${teamOrig()}`;
  };
  const profOrig = A.profModal;
  A.profModal = (el) => { profOrig(el); const p = S.pm[el.dataset.id]; if (p && p.role === 'pending' && p.invited_role) { const sel = $('form[data-form="prof"] select[name="r"]'); if (sel) sel.value = p.invited_role; } };

  /* ===================================================== NOTIFICATIONS ===== */
  const NK = { submit: ['✅', 'سلّم المهمة', true], comment: ['💬', 'علّق على', true], block: ['⛔', 'عطّل', true], attach: ['📎', 'أرفق ملفًا في', true], eod: ['📝', 'أرسل تقرير نهاية اليوم', true], start: ['▶️', 'بدأ', false], checkin: ['🟢', 'بدأ الدوام', false], checkout: ['🔴', 'أنهى الدوام', false] };
  const seenKey = () => 'sm_seen_' + (S.me ? S.me.id : '');
  const getSeen = () => { try { return +localStorage.getItem(seenKey()) || 0; } catch (e) { return 0; } };
  const setSeen = (v) => { try { localStorage.setItem(seenKey(), String(v)); } catch (e) { /* private mode */ } };
  const feed = () => (S.d ? S.d.events.filter((e) => NK[e.kind] && e.user_id && e.user_id !== S.me.id) : []);
  SM.unread = () => { if (!S.d || !S.me) return 0; const seen = getSeen(); return feed().filter((e) => NK[e.kind][2] && +e.id > seen).length; };
  const FILT = [['all', 'الكل'], ['submit', 'تسليمات'], ['comment', 'تعليقات'], ['block', 'تعطيل'], ['attach', 'مرفقات'], ['eod', 'نهاية اليوم']];
  P.inbox = () => {
    const seen = getSeen(), f = S.f.inbox.filter;
    const L = feed().filter((e) => f === 'all' || e.kind === f).slice().sort((a, b) => +b.id - +a.id).slice(0, 120);
    const un = SM.unread();
    return html`<div class="phead"><div><h2>الإشعارات</h2><p class="muted">كل ما يفعله الفريق على اللوحة يصلك هنا لحظيًا: تسليم، تعليق، تعطيل، مرفق.</p></div><div class="phact"><button class="btn" data-act="inboxRead" ${un ? '' : raw('disabled')}>تعليم الكل كمقروء (${un})</button></div></div>
      <div class="tabs">${FILT.map((x) => html`<button class="tab ${f === x[0] ? 'on' : ''}" data-act="inboxFilter" data-v="${x[0]}">${x[1]}</button>`)}</div>
      <div class="card">${L.length ? L.map((e) => { const t = S.tm[e.task_id], k = NK[e.kind], isNew = k[2] && +e.id > seen; return html`<div class="nrow ${isNew ? 'new' : ''}" ${t ? raw(`data-act="openTask" data-id="${t.id}"`) : ''}><span class="nic">${k[0]}</span><div class="grow"><b>${nm(e.user_id)}</b> ${k[1]}${t ? html` «${t.title}»` : ''}${e.note ? html`<div class="muted nnote">${e.note}</div>` : ''}</div><small class="muted">${dayLabel(e.day)} ${hhmm(e.at)}</small></div>`; }) : empty('لا توجد إشعارات بعد.')}</div>`;
  };
  A.inboxFilter = (el) => { S.f.inbox.filter = el.dataset.v; SM.render(); };
  A.inboxRead = () => { const m = Math.max.apply(null, [0].concat(feed().map((e) => +e.id))); setSeen(m); SM.render(); };

  /* live toasts: manager sees what the team does; an employee sees a new request the moment it is assigned */
  let lastEv;
  SM.afterRender = () => {
    if (!S.d || !S.me) return;
    const mx = Math.max.apply(null, [0].concat(S.d.events.map((e) => +e.id)));
    if (lastEv === undefined) { lastEv = mx; return; }
    const fresh = S.d.events.filter((e) => +e.id > lastEv); lastEv = Math.max(lastEv, mx);
    if (!fresh.length) return;
    if (S.role === 'employee') fresh.filter((e) => ['created', 'assign'].includes(e.kind) && e.subject_id === S.me.id && e.user_id !== S.me.id).slice(0, 3).forEach((e) => { const t = S.tm[e.task_id]; toast('📥 طلب جديد لك' + (t ? ': ' + t.title : ''), 'ok'); });
    else if (isMgr()) fresh.filter((e) => NK[e.kind] && NK[e.kind][2] && e.user_id && e.user_id !== S.me.id).slice(0, 3).forEach((e) => { const t = S.tm[e.task_id]; toast(NK[e.kind][0] + ' ' + nm(e.user_id) + ' ' + NK[e.kind][1] + (t ? ' «' + t.title + '»' : ''), 'ok'); });
  };
})(window);
