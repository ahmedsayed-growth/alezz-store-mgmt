/* UI v2 — ownership answers, shift timer, KPI monitor, audit trail, reminders, limited (agency) accounts.
   Loaded after ui-actions.js. Pure additions: pages/actions are registered on SM. */
(function (G) {
  const SM = G.SM, S = SM.S, K = G.KPI, U = SM.u, A = SM.act, F = SM.forms, P = SM.pages;
  const { html, raw, dur, ago, dtShort, dayLabel, nm, emps, isMgr, run, toast, openModal, closeModal, $, $$ } = U;
  const refresh = () => SM.load(false);
  const doRun = async (fn, ok) => { const r = await run(fn, ok); await refresh(); return r; };
  const T0 = () => K.todayStr();
  const scoredMe = () => !S.me || S.me.scored !== false;
  const ackOf = (tid, uid) => ((S.d && S.d.ack) || []).find((a) => a.template_id === tid && a.user_id === uid);

  const ACK = { mine: ['مهمتي', 'ok'], not_mine: ['ليست مهمتي', 'bad'], shared: ['مشتركة', 'warn'], unsure: ['غير متأكد', 'warn'] };
  const DEC = { none: '', pending: 'بانتظار قرار أحمد', accepted: 'اعتُمد', rejected: 'رُفض — تبقى عليه' };
  const cadLabel = (t) => { const c = t.cadence || 'daily'; if (c === 'daily') return 'يومي'; if (c === 'weekly') return 'أسبوعي — ' + U.WD[t.cadence_day == null ? 4 : t.cadence_day]; if (c === 'monthly') return 'شهري — يوم ' + (t.cadence_day || 1); if (c === 'quarterly') return 'ربع سنوي — يوم ' + (t.cadence_day || 1); return 'عند الحاجة'; };
  const ackChip = (t) => { if (!t.assignee) return html`<span class="chip">—</span>`; const a = ackOf(t.id, t.assignee); if (!a) return html`<span class="chip">لم يُجب</span>`; return html`<span class="chip ${ACK[a.status][1]}">${ACK[a.status][0]}</span>${a.decision === 'pending' ? html` <small class="muted">بانتظارك</small>` : ''}`; };
  Object.assign(U, { cadLabel, ackChip, ackOf });

  /* ---------- shift (starts when the person starts the workday, not when a task starts) ---------- */
  function shiftChip(uid, withBtn) {
    const sh = K.shift(uid, T0(), S.d.events);
    if (!sh.started) return withBtn ? html`<button class="btn sm primary" data-act="checkin">▶ بدء الدوام</button>` : html`<span class="chip">لم يبدأ الدوام</span>`;
    if (sh.open) return html`<span class="shift on">🟢 الدوام <b class="timer" data-shift="${sh.baseMs}" data-open="${sh.openSince}">00:00:00</b></span>${withBtn ? html`<button class="btn sm" data-act="checkout">إنهاء الدوام</button>` : ''}`;
    return html`<span class="shift">🔴 انتهى الدوام — ${dur(sh.baseMs / 60000)}</span>${withBtn ? html`<button class="btn sm ghost" data-act="checkin">استئناف</button>` : ''}`;
  }
  SM.paintShift = () => { const box = $('#shiftbox'); if (!box) return; box.innerHTML = S.me && S.role === 'employee' && S.d ? shiftChip(S.me.id, true).__raw : ''; };
  setInterval(() => {
    $$('[data-shift]').forEach((el) => { const base = +el.dataset.shift, open = +el.dataset.open; const sec = Math.max(0, Math.floor((base + (open ? Date.now() - open : 0)) / 1000)); el.textContent = `${String(Math.floor(sec / 3600)).padStart(2, '0')}:${String(Math.floor((sec % 3600) / 60)).padStart(2, '0')}:${String(sec % 60).padStart(2, '0')}`; });
  }, 1000);

  /* ---------- my day: shift card, and a score-free version for limited (agency) accounts ---------- */
  const myday0 = P.myday;
  function shiftCard() {
    const sh = K.shift(S.me.id, T0(), S.d.events);
    return html`<div class="card shiftcard"><div class="sc1"><h4>الدوام</h4>${shiftChip(S.me.id, true)}</div>${!sh.started && !K.isOff(T0(), U.off()) ? html`<div class="note warn">لم تبدأ دوامك اليوم. اضغط «بدء الدوام» ليبدأ مؤقّت الدوام ويراه أحمد.</div>` : ''}${sh.started ? html`<small class="muted">بدأ ${K.timeOf(sh.first)}${sh.last && !sh.open ? ' — انتهى ' + K.timeOf(sh.last) : ''}</small>` : ''}</div>`;
  }
  function mydayLite() {
    const me = S.me.id, mine = S.d.tasks.filter((t) => t.assignee === me), T = T0();
    const todo = mine.filter((t) => ['open', 'returned'].includes(t.status)), act = mine.filter((t) => t.status === 'in_progress'), blk = mine.filter((t) => t.status === 'blocked'), sub = mine.filter((t) => t.status === 'submitted'), done = mine.filter((t) => t.status === 'closed' && (K.dayOf(t.done_at) === T || K.dayOf(t.closed_at) === T));
    return html`<div class="phead"><div><h2>يومي — ${dayLabel(T)}</h2><p class="muted">حسابك للمتابعة فقط، بلا نقاط أداء. ابدأ مهامك وسلّمها، وأحمد يراها مباشرة.</p></div></div>${shiftCard()}
      <div class="kgrid">${U.kcard('مهام متبقية', todo.length + act.length, blk.length ? blk.length + ' معطّلة' : '')}${U.kcard('بانتظار المراجعة', sub.length, '')}${U.kcard('أُغلقت اليوم', done.length, '')}</div>
      ${U.group('قيد التنفيذ الآن', act, 'emp', 'g-act')}${U.group('المطلوب اليوم', todo, 'emp')}${U.group('معطّلة (سبب خارجي)', blk, 'emp')}${U.group('بانتظار المراجعة', sub, 'emp')}${U.group('أُغلقت اليوم', done, 'emp', 'g-done')}
      ${!mine.length ? U.empty('لا توجد مهام لك اليوم.') : ''}`;
  }
  P.myday = () => (scoredMe() ? html`${shiftCard()}${myday0()}` : mydayLite());
  const mykpi0 = P.mykpi;
  P.mykpi = () => {
    if (scoredMe()) return mykpi0();
    const me = S.me.id, from = K.addDays(T0(), -13), mine = S.d.tasks.filter((t) => t.assignee === me && (t.origin_date >= from || ['open', 'in_progress', 'blocked', 'returned', 'submitted'].includes(t.status)));
    const done = mine.filter((t) => t.done_at && K.dayOf(t.done_at) >= from), carried = mine.filter((t) => ['open', 'in_progress', 'blocked', 'returned'].includes(t.status) && t.task_date > t.origin_date);
    const cyc = done.filter((t) => t.started_at).map((t) => (new Date(t.done_at) - new Date(t.started_at)) / 60000), avgc = cyc.length ? Math.round(cyc.reduce((a, b) => a + b, 0) / cyc.length) : null;
    return html`<div class="phead"><div><h2>نشاطي</h2><p class="muted">آخر 14 يومًا. حسابك بلا نقاط أداء.</p></div></div><div class="kgrid">${U.kcard('مهام منجزة', done.length, '')}${U.kcard('مرحَّلة حاليًا', carried.length, '')}${U.kcard('متوسط زمن المهمة', avgc == null ? '—' : dur(avgc), '')}</div>`;
  };

  /* ---------- employee: my duties (ownership answers) ---------- */
  function duty(t) {
    const me = S.me.id, a = ackOf(t.id, me);
    return html`<div class="duty"><div class="dmain"><b>${t.title}</b><div class="tmeta"><span class="chip">${cadLabel(t)}</span>${t.needs_review ? html`<span class="chip">تُراجَع</span>` : ''}${t.due_time ? html`<span class="chip">⏰ ${t.due_time.slice(0, 5)}</span>` : ''}</div>${t.description ? html`<div class="muted small">${t.description}</div>` : ''}${a && a.comment ? html`<div class="dcm">تعليقك: ${a.comment}</div>` : ''}${a && a.decision_note ? html`<div class="dcm">رد أحمد: ${a.decision_note}</div>` : ''}</div>
      <div class="dact">${a ? html`<span class="chip ${ACK[a.status][1]}">${ACK[a.status][0]}</span>${DEC[a.decision] ? html`<small class="muted">${DEC[a.decision]}</small>` : ''}` : ''}<button class="btn sm ${a && a.status === 'mine' ? 'primary' : ''}" data-act="ackMine" data-id="${t.id}">✔ مهمتي</button><button class="btn sm" data-act="ackAsk" data-id="${t.id}" data-s="not_mine">✖ ليست مهمتي</button><button class="btn sm" data-act="ackAsk" data-id="${t.id}" data-s="shared">⇄ مشتركة</button><button class="btn sm ghost" data-act="ackAsk" data-id="${t.id}" data-s="unsure">؟ غير متأكد</button></div></div>`;
  }
  function outcomes(me) {
    const tm = {}; (S.d.templates || []).forEach((t) => (tm[t.id] = t));
    const L = (S.d.ack || []).filter((a) => a.user_id === me && ['accepted', 'rejected'].includes(a.decision) && a.status !== 'mine').sort((a, b) => (b.decided_at || '').localeCompare(a.decided_at || '')).slice(0, 10);
    if (!L.length) return '';
    return html`<h3 class="sh">قرارات أحمد على اعتراضاتك</h3><div class="card">${L.map((a) => html`<div class="duty"><div class="dmain"><b>${(tm[a.template_id] || {}).title || 'مهمة رُفعت عنك'}</b>${a.decision_note ? html`<div class="dcm">${a.decision_note}</div>` : ''}</div><div class="dact"><span class="chip ${a.decision === 'accepted' ? 'ok' : 'bad'}">${a.decision === 'accepted' ? 'قُبل اعتراضك' : 'بقيت المهمة عليك'}</span></div></div>`)}</div>`;
  }
  P.duties = () => {
    const me = S.me.id, L = (S.d.templates || []).filter((t) => t.assignee === me && t.active).sort((a, b) => a.category.localeCompare(b.category) || (a.sort || 0) - (b.sort || 0));
    const ans = L.filter((t) => ackOf(t.id, me)), disp = L.filter((t) => { const a = ackOf(t.id, me); return a && a.status !== 'mine' && a.decision === 'pending'; });
    const cats = {}; L.forEach((t) => (cats[t.category] = cats[t.category] || []).push(t));
    return html`<div class="phead"><div><h2>اختصاصي الوظيفي</h2><p class="muted">راجع كل مهمة مسندة إليك وحدّد: هل هي من اختصاصك؟ إن اعترضت اكتب السبب، وأحمد يقرر. المهمة المعترَض عليها لا تُخصم نقاطها حتى يصدر القرار.</p></div></div>
      <div class="kgrid">${U.kcard('أجبتُ عن', `${ans.length} / ${L.length}`, '')}${U.kcard('بانتظار ردّك', L.length - ans.length, L.length - ans.length ? 'ابدأ بها' : 'أنهيت الكل 👌', { cls: L.length - ans.length ? 'hot' : '' })}${U.kcard('اعتراضات بانتظار القرار', disp.length, 'بلا خصم عليها')}</div>
      ${Object.keys(cats).length ? Object.entries(cats).map(([c, list]) => html`<div class="card"><h4>${c} <span class="cnt">${list.length}</span></h4>${list.map(duty)}</div>`) : U.empty('لا مهام مسندة إليك بعد.')}${outcomes(me)}`;
  };
  A.ackMine = (el) => doRun(() => S.be.ackSet(el.dataset.id, 'mine', ''), 'تم تسجيل ردّك');
  A.ackAsk = (el) => {
    const t = (S.d.templates || []).find((x) => x.id === el.dataset.id), st = el.dataset.s;
    openModal({ not_mine: 'ليست من اختصاصي', shared: 'مهمة مشتركة', unsure: 'غير متأكد' }[st], html`<form data-form="ack" data-id="${t.id}" data-s="${st}" class="fgrid1"><div class="muted"><b>${t.title}</b></div><label>اكتب السبب أو الجهة التي تراها صاحبة المهمة<textarea name="c" rows="3" required minlength="3" autofocus></textarea></label><button class="btn primary">إرسال لأحمد</button></form>`);
  };
  F.ack = async (f) => { const id = f.dataset.id, s = f.dataset.s, c = f.c.value.trim(); closeModal(); await doRun(() => S.be.ackSet(id, s, c), 'أُرسل ردّك لأحمد'); };

  /* ---------- manager: decisions on ownership answers ---------- */
  P.ack = () => {
    const acks = S.d.ack || [], tpls = S.d.templates || [], tm = {}; tpls.forEach((t) => (tm[t.id] = t));
    const pend = acks.filter((a) => a.status !== 'mine' && a.decision === 'pending'), decided = acks.filter((a) => ['accepted', 'rejected'].includes(a.decision)).sort((a, b) => (b.decided_at || '').localeCompare(a.decided_at || ''));
    const rows = emps().map((p) => { const mine = tpls.filter((t) => t.assignee === p.id && t.active), as = acks.filter((a) => a.user_id === p.id && mine.some((t) => t.id === a.template_id)); return { p, n: mine.length, ans: as.length, ok: as.filter((a) => a.status === 'mine').length, disp: as.filter((a) => a.status !== 'mine' && a.decision === 'pending').length }; });
    const unans = rows.reduce((a, r) => a + (r.n - r.ans), 0), can = isMgr();
    return html`<div class="phead"><div><h2>الاختصاصات وقراراتك</h2><p class="muted">ردود الفريق على سؤال «هل هذه مهمتي؟». القرار لك، والمهمة المتنازع عليها لا تُخصم نقاطها حتى تقرر.</p></div></div>
      <div class="kgrid">${U.kcard('بانتظار قرارك', pend.length, pend.length ? 'اعتراضات' : 'لا شيء', { cls: pend.length ? 'hot' : '' })}${U.kcard('لم يُجب عنها', unans, 'مهام مسندة بلا رد')}${U.kcard('قُبلت (رُفعت)', decided.filter((a) => a.decision === 'accepted').length, '')}${U.kcard('رُفضت (بقيت)', decided.filter((a) => a.decision === 'rejected').length, '')}</div>
      <h3 class="sh">بانتظار قرارك</h3>${pend.length ? pend.map((a) => { const t = tm[a.template_id] || { title: '—' }; return html`<div class="card rv"><div class="rvh"><div><b>${t.title}</b><div class="tmeta"><span class="chip who">👤 ${nm(a.user_id)}</span><span class="chip ${ACK[a.status][1]}">${ACK[a.status][0]}</span><span class="chip">${t.category || ''}</span><span class="chip">${cadLabel(t)}</span><span class="chip">${ago(a.answered_at)}</span></div></div>${can ? html`<div class="rvact"><button class="btn primary" data-act="ackDecideModal" data-t="${a.template_id}" data-u="${a.user_id}" data-d="accepted">${a.status === 'not_mine' ? '✓ قبول: تُرفع عنه' : '✓ قبول الملاحظة'}</button><button class="btn" data-act="ackDecideModal" data-t="${a.template_id}" data-u="${a.user_id}" data-d="rejected">✖ رفض: تبقى عليه</button></div>` : ''}</div><div class="out"><b>تعليقه:</b> <div class="pre">${a.comment}</div></div></div>`; }) : U.empty('لا اعتراضات بانتظار قرارك ✅')}
      <h3 class="sh">تقدّم الإجابات</h3><div class="card scroll"><table class="tbl"><thead><tr><th>الشخص</th><th>مهام مسندة</th><th>أجاب</th><th>مهمتي</th><th>اعتراض بانتظارك</th><th>لم يُجب</th></tr></thead><tbody>${rows.map((r) => html`<tr><td><b>${nm(r.p.id)}</b></td><td>${r.n}</td><td>${r.ans}</td><td>${r.ok}</td><td>${r.disp}</td><td class="${r.n - r.ans ? 'neg' : ''}">${r.n - r.ans}</td></tr>`)}</tbody></table>${!rows.length ? U.empty('لا موظفين') : ''}</div>
      ${decided.length ? html`<h3 class="sh">قرارات سابقة</h3><div class="card scroll"><table class="tbl"><thead><tr><th>المهمة</th><th>الشخص</th><th>ردّه</th><th>قرارك</th><th>ملاحظتك</th></tr></thead><tbody>${decided.slice(0, 30).map((a) => html`<tr><td>${(tm[a.template_id] || {}).title || '—'}</td><td>${nm(a.user_id)}</td><td>${ACK[a.status][0]}</td><td>${a.decision === 'accepted' ? 'قُبل' : 'رُفض'}</td><td>${a.decision_note || '—'}</td></tr>`)}</tbody></table></div>` : ''}`;
  };
  A.ackDecideModal = (el) => {
    const t = (S.d.templates || []).find((x) => x.id === el.dataset.t), d = el.dataset.d;
    openModal(d === 'accepted' ? 'قبول' : 'رفض', html`<form data-form="ackDecide" data-t="${el.dataset.t}" data-u="${el.dataset.u}" data-d="${d}" class="fgrid1"><div class="muted"><b>${t ? t.title : ''}</b> — ${nm(el.dataset.u)}</div><p class="muted">${d === 'accepted' ? 'إن كانت الإجابة «ليست مهمتي» تُرفع المهمة عنه فورًا وتُلغى مهامها المفتوحة التي لم يبدأها.' : 'تبقى المهمة عليه وتعود النقاط للاحتساب من الآن.'}</p><label>ملاحظة تصله (اختياري)<input name="n" autofocus></label><button class="btn primary">تأكيد</button></form>`);
  };
  F.ackDecide = async (f) => { const t = f.dataset.t, u = f.dataset.u, d = f.dataset.d, n = f.n.value.trim(); closeModal(); await doRun(() => S.be.ackDecide(t, u, d, n), 'تم تسجيل قرارك'); };

  /* ---------- manager: KPI monitor + carried-task review + reminders ---------- */
  P.mon = () => {
    const T = T0(), E = emps(), from = K.addDays(T, -13), can = isMgr();
    const live = E.map((p) => { const tasks = S.d.tasks.filter((t) => t.assignee === p.id), cur = tasks.find((t) => t.status === 'in_progress'), sh = K.shift(p.id, T, S.d.events), sc = K.dayScore(p.id, T, S.d.tasks, S.d.events), openN = tasks.filter((t) => ['open', 'in_progress', 'returned', 'blocked'].includes(t.status)).length, carried = tasks.filter((t) => ['open', 'in_progress', 'returned', 'blocked'].includes(t.status) && t.task_date > t.origin_date).length; return { p, cur, sh, sc, openN, carried }; });
    const kp = E.map((p) => { const L = S.d.tasks.filter((t) => t.assignee === p.id && t.origin_date >= from && t.status !== 'cancelled'), same = L.filter((t) => t.done_at && K.dayOf(t.done_at) <= t.origin_date), cyc = L.filter((t) => t.done_at && t.started_at).map((t) => (new Date(t.done_at) - new Date(t.started_at)) / 60000); return { p, n: L.length, same: same.length, pct: L.length ? Math.round((1000 * same.length) / L.length) / 10 : null, carried: L.filter((t) => t.rollover_count > 0).length, returned: L.reduce((a, t) => a + (t.return_count || 0), 0), avgc: cyc.length ? Math.round(cyc.reduce((a, b) => a + b, 0) / cyc.length) : null }; });
    const pts = {}; S.d.events.filter((e) => e.kind === 'rollover').forEach((e) => (pts[e.task_id] = (pts[e.task_id] || 0) + K.num(e.points)));
    const rev = S.d.tasks.filter((t) => t.rollover_count > 0 || (['open', 'in_progress', 'blocked', 'returned'].includes(t.status) && t.task_date < T)).sort((a, b) => b.rollover_count - a.rollover_count || a.origin_date.localeCompare(b.origin_date)).slice(0, 40);
    const dayDiff = (a, b) => Math.round((new Date(b + 'T00:00:00Z') - new Date(a + 'T00:00:00Z')) / 86400000);
    return html`<div class="phead"><div><h2>مراقب KPI</h2><p class="muted">الحالة الآن، ومؤشرات آخر 14 يومًا، ومراجعة المهام المرحَّلة. تُحدَّث تلقائيًا.</p></div>${can ? html`<div class="phact"><button class="btn primary" data-act="remind">📧 ذكّر الفريق بالمهام غير المنتهية</button></div>` : ''}</div>
      <h3 class="sh">الآن</h3><div class="card scroll"><table class="tbl"><thead><tr><th>الشخص</th><th>الدوام</th><th>المهمة الحالية</th><th>مفتوحة</th><th>مرحَّلة</th><th>أداء اليوم</th></tr></thead><tbody>${live.map((r) => html`<tr><td><b>${nm(r.p.id)}</b>${r.p.scored === false ? html` <span class="chip">بلا نقاط</span>` : ''}</td><td>${shiftChip(r.p.id, false)}</td><td>${r.cur ? html`▶ ${r.cur.title} <span class="timer" data-since="${U.startOf(r.cur) || ''}">00:00:00</span>` : '—'}</td><td>${r.openN}</td><td class="${r.carried ? 'neg' : ''}">${r.carried}</td><td>${r.p.scored === false ? '—' : html`<span class="sc ${U.sclass(r.sc.score)}">${U.pct(r.sc.score)}</span>`}</td></tr>`)}</tbody></table>${!live.length ? U.empty('لا موظفين') : ''}</div>
      <h3 class="sh">آخر 14 يومًا</h3><div class="card scroll"><table class="tbl"><thead><tr><th>الشخص</th><th>مهام</th><th>أُنجزت في يومها</th><th>% في يومها</th><th>مرحَّلت مرة+</th><th>إرجاعات</th><th>متوسط زمن المهمة</th></tr></thead><tbody>${kp.map((r) => html`<tr><td><b>${nm(r.p.id)}</b></td><td>${r.n}</td><td>${r.same}</td><td><span class="sc ${U.sclass(r.pct)}">${U.pct(r.pct)}</span></td><td class="${r.carried ? 'neg' : ''}">${r.carried}</td><td>${r.returned}</td><td>${r.avgc == null ? '—' : dur(r.avgc)}</td></tr>`)}</tbody></table></div>
      <h3 class="sh">مراجعة المهام المرحَّلة</h3><div class="card scroll"><table class="tbl"><thead><tr><th>المهمة</th><th>الشخص</th><th>عمرها (يوم)</th><th>مرات الترحيل</th><th>الحالة</th><th>نقاط مخصومة</th><th>الاختصاص</th></tr></thead><tbody>${rev.map((t) => { const a = t.template_id ? ackOf(t.template_id, t.assignee) : null; return html`<tr data-act="openTask" data-id="${t.id}" class="clk"><td><b>${t.title}</b></td><td>${nm(t.assignee)}</td><td>${dayDiff(t.origin_date, T)}</td><td>${t.rollover_count}</td><td>${U.statusChip(t)}</td><td class="neg">${pts[t.id] ? K.round1(pts[t.id]) : '0'}</td><td>${a ? html`<span class="chip ${ACK[a.status][1]}">${ACK[a.status][0]}</span>` : '—'}</td></tr>`; })}</tbody></table>${!rev.length ? U.empty('لا مهام مرحَّلة 👌') : ''}</div>`;
  };
  A.remind = async () => {
    const n = await run(() => S.be.remindersEnqueue('manual'));
    await refresh();
    if (n) { toast(`جُهّز ${n} تذكير في صندوق البريد`, 'ok'); SM.go('mail'); } else toast('لا تذكيرات: لا مهام غير منتهية، أو لا بريد تواصل للموظفين (أدخله من الفريق والصلاحيات)', 'ok');
  };

  /* ---------- audit trail (append-only) ---------- */
  const TB = { sm_tasks: 'مهام', sm_templates: 'قوالب', sm_profiles: 'أشخاص', sm_settings: 'إعدادات', sm_ack: 'اختصاصات', sm_attachments: 'مرفقات' };
  const AC = { insert: 'إضافة', update: 'تعديل', delete: 'حذف' };
  const FLD = { title: 'العنوان', status: 'الحالة', assignee: 'المكلَّف', role: 'الدور', active: 'فعّال', scored: 'يُحتسب', value: 'القيمة', decision: 'القرار', comment: 'التعليق', cadence: 'التكرار', cadence_day: 'اليوم', weekdays: 'الأيام', needs_review: 'مراجعة', full_name: 'الاسم', contact_email: 'البريد', output_text: 'المُخرَج', due_date: 'الموعد', priority: 'الأولوية', weight: 'الوزن' };
  const short = (v) => { if (v == null) return '—'; if (typeof v === 'string' && S.pm && S.pm[v]) return nm(v); const s = typeof v === 'object' ? JSON.stringify(v) : String(v); return s.length > 36 ? s.slice(0, 36) + '…' : s; };
  P.audit = () => {
    const f = (S.f.audit = S.f.audit || {}); let L = (S.d.audit || []); if (f.t) L = L.filter((r) => r.table_name === f.t);
    return html`<div class="phead"><div><h2>سجل التدقيق</h2><p class="muted">كل تعديل على المهام والقوالب والأشخاص والإعدادات والاختصاصات: من فعل ماذا ومتى وما القيمة قبل وبعد. السجل لا يُعدَّل ولا يُحذف، حتى منك.</p></div><div class="phact"><select id="aT" data-change="auditT"><option value="">كل الأنواع</option>${Object.entries(TB).map(([k, v]) => html`<option value="${k}" ${f.t === k ? raw('selected') : ''}>${v}</option>`)}</select></div></div>
      <div class="card scroll"><table class="tbl"><thead><tr><th>الوقت</th><th>المنفِّذ</th><th>النوع</th><th>الإجراء</th><th>العنصر</th><th>التفاصيل (قبل ← بعد)</th></tr></thead><tbody>${L.slice(0, 150).map((r) => { const o = r.old_row || {}, n = r.new_row || {}, subj = n.title || o.title || n.full_name || o.full_name || n.key || o.key || r.row_id || '—'; const det = r.action === 'update' ? (r.changed || []).slice(0, 4).map((k) => `${FLD[k] || k}: ${short(o[k])} ← ${short(n[k])}`).join(' · ') : r.action === 'insert' ? 'جديد' : 'حُذف'; return html`<tr><td class="nw">${dtShort(r.at)}</td><td>${r.actor_name || (r.source === 'sql' ? 'قاعدة البيانات (SQL)' : '—')}</td><td>${TB[r.table_name] || r.table_name}</td><td>${AC[r.action]}</td><td>${short(subj)}</td><td class="small">${det}</td></tr>`; })}</tbody></table>${!L.length ? U.empty('لا سجلات بعد.') : ''}</div>`;
  };
  U.Cx = null; SM.chg.auditT = (el) => { (S.f.audit = S.f.audit || {}).t = el.value; SM.render(); };
})(window);
