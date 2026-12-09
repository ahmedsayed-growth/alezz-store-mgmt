/* UI actions: drawer, modals, forms, exports */
(function (G) {
  const SM = G.SM, S = SM.S, K = G.KPI, U = SM.u, A = SM.act, F = SM.forms, C = SM.chg;
  const { html, raw, esc, STATUS, CATS, PRIO, EV, REQ_QUICK, dur, ago, dtShort, dayLabel, nm, emps, staff, isMgr, run, toast, openModal, closeModal, $, $$ } = U;
  const refresh = () => SM.load(false);
  const doRun = async (fn, ok) => { const r = await run(fn, ok); await refresh(); return r; };

  /* ---------- task drawer ---------- */
  A.openTask = (el) => { S.drawer = el.dataset.id; $('#drawer').classList.add('on'); renderDrawer(); };
  A.closeDrawer = () => { S.drawer = null; $('#drawer').classList.remove('on'); };
  function renderDrawer() {
    const t = S.tm[S.drawer]; const box = $('#drawer');
    if (!t) { box.innerHTML = '<div class="dh"><b>المهمة غير متاحة</b><button class="x" data-act="closeDrawer">✕</button></div>'; return; }
    const snap = $$('#drawer [id]').map((e) => ({ id: e.id, v: e.value, f: e === document.activeElement, s: e.selectionStart }));
    const atts = S.attByTask[t.id] || [], evs = (S.evByTask[t.id] || []).slice().sort((a, b) => new Date(a.at) - new Date(b.at));
    const mine = t.assignee === S.me.id, mgr = isMgr();
    const attList = (kind, title) => { const L = atts.filter((a) => a.kind === kind); return L.length || (kind === 'output' && mine) || (kind === 'request' && mgr) ? html`<h5>${title}</h5><div class="atts">${L.map((a) => html`<span class="chip att"><button class="lnk" data-act="openAtt" data-id="${a.id}">📎 ${a.file_name}</button>${(mgr || (a.uploaded_by === S.me.id && !['closed', 'submitted'].includes(t.status))) ? html`<button class="lnk x2" data-act="delAtt" data-id="${a.id}" title="حذف">✕</button>` : ''}</span>`)}${!L.length ? html`<span class="muted">لا مرفقات</span>` : ''}</div>${(kind === 'output' && mine && !['closed', 'submitted', 'cancelled'].includes(t.status)) || (kind === 'request' && mgr) ? html`<label class="up">＋ إرفاق ملف<input type="file" multiple data-change="upFile" data-id="${t.id}" data-kind="${kind}"></label>` : ''}` : ''; };
    box.innerHTML = html`<div class="dh"><div><b>${t.title}</b><div class="tmeta">${U.statusChip(t)}${U.prioChip(t)}<span class="chip">${t.category}</span>${t.rollover_count ? html`<span class="chip pen">🔁 ×${t.rollover_count}</span>` : ''}</div></div><button class="x" data-act="closeDrawer" aria-label="إغلاق">✕</button></div>
      <div class="db"><dl class="kv"><dt>المكلَّف</dt><dd>${nm(t.assignee)}</dd><dt>الطالب</dt><dd>${t.kind === 'request' ? nm(t.requested_by) : 'قائمة المهام اليومية'}</dd><dt>الموعد</dt><dd>${t.due_date ? dayLabel(t.due_date) : '—'} ${t.due_time ? t.due_time.slice(0, 5) : ''}</dd><dt>المدة المقدَّرة</dt><dd>${t.est_minutes ? dur(t.est_minutes) : '—'}</dd><dt>مراجعة أحمد</dt><dd>${t.needs_review ? 'مطلوبة' : 'إغلاق ذاتي'}</dd><dt>أُنشئت</dt><dd>${dtShort(t.created_at)}</dd></dl>
      ${t.description ? html`<h5>الوصف</h5><div class="pre">${t.description}</div>` : ''}${attList('request', 'مرفقات الطلب')}
      ${t.output_text || t.output_link || t.status === 'submitted' || t.status === 'closed' ? html`<h5>المُخرَج</h5><div class="pre">${t.output_text || '—'}</div>${t.output_link ? html`<div><a href="${/^https?:/.test(t.output_link) ? t.output_link : '#'}" target="_blank" rel="noopener noreferrer">${t.output_link}</a></div>` : ''}` : ''}${attList('output', 'مرفقات المُخرَج')}
      ${t.review_note ? html`<div class="note warn"><b>ملاحظة المراجعة:</b> ${t.review_note}</div>` : ''}${t.block_reason && t.status === 'blocked' ? html`<div class="note warn"><b>سبب التعطيل:</b> ${t.block_reason}</div>` : ''}
      <div class="dact">${mine && ['open', 'returned'].includes(t.status) ? html`<button class="btn primary" data-act="startTask" data-id="${t.id}">▶ بدء</button>` : ''}${mine && ['open', 'in_progress', 'returned', 'blocked'].includes(t.status) ? html`<button class="btn" data-act="submitModal" data-id="${t.id}">✓ ${t.needs_review ? 'تسليم للمراجعة' : 'إنهاء'}</button>` : ''}${mgr && t.status === 'submitted' ? html`<button class="btn primary" data-act="approve" data-id="${t.id}">✓ اعتماد وإغلاق</button><button class="btn" data-act="returnModal" data-id="${t.id}">↩ إرجاع</button>` : ''}${mgr && ['open', 'in_progress', 'blocked', 'returned', 'submitted'].includes(t.status) ? html`<button class="btn" data-act="editReq" data-id="${t.id}">✎ تعديل</button><button class="btn ghost" data-act="cancelTask" data-id="${t.id}">إلغاء المهمة</button>` : ''}${mgr && ['closed', 'cancelled'].includes(t.status) ? html`<button class="btn" data-act="reopenTask" data-id="${t.id}">🔓 إعادة فتح</button>` : ''}${S.role === 'owner' ? html`<button class="btn ghost danger" data-act="delTask" data-id="${t.id}">حذف نهائي</button>` : ''}</div>
      <h5>السجل</h5><ul class="tl small">${evs.filter((e) => e.kind !== 'created').map((e) => html`<li><time>${dtShort(e.at)}</time><span class="ei">${EV[e.kind][0]}</span><span><b>${EV[e.kind][1]}</b> ${e.user_id ? '· ' + nm(e.user_id) : '· النظام'}${e.points < 0 ? html` <b class="neg">(${K.round1(e.points)} نقطة)</b>` : ''}${e.note ? html`<br><i class="muted">${e.note}</i>` : ''}</span></li>`)}</ul>
      ${S.role !== 'viewer' && (mgr || mine) ? html`<form data-form="comment" data-id="${t.id}" class="cform"><input id="cmt" name="c" placeholder="اكتب تعليقًا…" autocomplete="off"><button class="btn sm">إرسال</button></form>` : ''}</div>`.__raw;
    snap.forEach((x) => { const el = document.getElementById(x.id); if (el && el.type !== 'file') { el.value = x.v; if (x.f) { el.focus(); try { el.setSelectionRange(x.s, x.s); } catch (e) {} } } });
  }
  G.renderDrawer = renderDrawer; SM.renderDrawerFn = renderDrawer;
  F.comment = async (f) => { const v = f.c.value.trim(); if (!v) return; await doRun(() => S.be.comment(f.dataset.id, v)); };

  /* ---------- employee task actions ---------- */
  A.startTask = (el) => doRun(() => S.be.taskAction(el.dataset.id, 'start'));
  A.pauseTask = (el) => doRun(() => S.be.taskAction(el.dataset.id, 'pause'));
  A.unblockTask = (el) => doRun(() => S.be.taskAction(el.dataset.id, 'unblock'));
  A.blockModal = (el) => { const id = el.dataset.id; openModal('تعطيل المهمة بسبب خارجي', html`<form data-form="block" data-id="${id}" class="fgrid1"><p class="muted">استخدمها فقط إذا كان التعطيل خارج يدك (انتظار رد، ملف ناقص…). لا يُخصم عليك بشرط وضوح السبب.</p><label>السبب<textarea name="n" rows="3" required minlength="3" autofocus></textarea></label><button class="btn primary">تعطيل</button></form>`); };
  F.block = async (f) => { const id = f.dataset.id, n = f.n.value; closeModal(); await doRun(() => S.be.taskAction(id, 'block', { note: n })); };
  A.submitModal = (el) => {
    const t = S.tm[el.dataset.id]; const old = (S.attByTask[t.id] || []).filter((a) => a.kind === 'output').length;
    openModal(t.needs_review ? 'تسليم للمراجعة' : 'إنهاء المهمة', html`<form data-form="submit" data-id="${t.id}" class="fgrid1"><div class="muted"><b>${t.title}</b>${t.needs_review ? ' — سيصل أحمد إشعار بريدي للمراجعة قبل الإغلاق.' : ' — تُغلق ذاتيًا.'}</div>
      <label>المُخرَج: ماذا أنجزت بالضبط؟ (أرقام/نتيجة)<textarea name="o" rows="4" autofocus>${t.output_text || ''}</textarea></label><label>رابط (شيت/صفحة/لوحة) — اختياري<input name="l" type="url" placeholder="https://" value="${t.output_link || ''}"></label>
      <label>مرفقات${old ? ` (يوجد ${old} مرفق سابق)` : ''}<input type="file" name="files" multiple></label><label>ملاحظة للمراجع — اختياري<input name="n"></label><button class="btn primary">${t.needs_review ? 'تسليم للمراجعة' : 'إنهاء وإغلاق'}</button><div id="upst" class="muted"></div></form>`);
  };
  F.submit = async (f) => {
    const id = f.dataset.id, v = { o: f.o.value.trim(), l: f.l.value.trim(), n: f.n.value.trim() }, files = Array.from(f.files.files || []);
    const btn = f.querySelector('button'); btn.disabled = true;
    try {
      for (let i = 0; i < files.length; i++) { $('#upst').textContent = `رفع الملف ${i + 1} من ${files.length}…`; await S.be.addAttachment(id, files[i], 'output'); }
      await S.be.taskAction(id, 'submit', { note: v.n, output: v.o, link: v.l }); closeModal(); toast(S.tm[id] && S.tm[id].needs_review ? 'تم التسليم — أُرسل للمراجعة' : 'تم الإنهاء', 'ok');
    } catch (e) { console.error(e); toast(SM.errText ? SM.errText(e) : G.SMStore.arErr(e), 'err'); btn.disabled = false; }
    await refresh();
  };
  A.checkin = () => doRun(() => S.be.checkin('checkin'), 'بدأ الدوام');
  A.checkout = () => doRun(() => S.be.checkin('checkout'), 'انتهى الدوام');
  F.eod = async (f) => {
    const me = S.me.id, T = K.todayStr(), mine = S.d.tasks.filter((t) => t.assignee === me); const note = f.note.value.trim();
    const dn = (t) => K.dayOf(t.done_at) === T || K.dayOf(t.closed_at) === T; const list = (a) => (a.length ? `<ul>${a.map((t) => `<li>${esc(t.title)}</li>`).join('')}</ul>` : '<p>—</p>');
    const closed = mine.filter((t) => t.status === 'closed' && dn(t)), sub = mine.filter((t) => t.status === 'submitted'), open = mine.filter((t) => ['open', 'in_progress', 'returned'].includes(t.status)), blk = mine.filter((t) => t.status === 'blocked');
    const sc = K.dayScore(me, T, S.d.tasks, S.d.events);
    const h = `<div dir="rtl" style="font-family:Tahoma,Segoe UI,Arial;font-size:14px;line-height:1.7"><p>تقرير نهاية اليوم — <b>${esc(nm(me))}</b> — ${T}</p><p>الأداء اليوم: <b>${sc.score == null ? '—' : sc.score + '%'}</b> (منجز ${sc.done} من ${sc.planned})</p><h4>أُغلقت (${closed.length})</h4>${list(closed)}<h4>بانتظار مراجعتك (${sub.length})</h4>${list(sub)}<h4>ستُرحَّل (${open.length})</h4>${list(open)}<h4>معطّلة (${blk.length})</h4>${list(blk)}<h4>ملاحظات الموظف</h4><p>${esc(note).replace(/\n/g, '<br>')}</p><p style="color:#888;font-size:12px">رسالة آلية من نظام إدارة المتجر الإلكتروني — العز للعود</p></div>`;
    await doRun(async () => { await S.be.eod(note, h); await S.be.checkin('checkout', 'نهاية اليوم'); }, 'أُرسل تقرير نهاية اليوم');
  };
  A.reqTab = (el) => { S.f.req.tab = el.dataset.v; SM.render(); };

  /* ---------- manager actions ---------- */
  A.approve = (el) => openModal('اعتماد وإغلاق', html`<form data-form="approve" data-id="${el.dataset.id}" class="fgrid1"><label>ملاحظة (اختياري)<input name="n" autofocus></label><button class="btn primary">✓ اعتماد وإغلاق</button></form>`);
  F.approve = async (f) => { const id = f.dataset.id, n = f.n.value; closeModal(); await doRun(() => S.be.taskAction(id, 'close', { note: n }), 'تم الاعتماد والإغلاق'); };
  A.returnModal = (el) => openModal('إرجاع للتعديل', html`<form data-form="return" data-id="${el.dataset.id}" class="fgrid1"><p class="muted">سيُحتسب خصم إرجاع (${S.d.settings.rework_penalty_pct} نقطة) على الموظف. اكتب بوضوح ما المطلوب.</p><label>المطلوب تعديله<textarea name="n" rows="3" required minlength="3" autofocus></textarea></label><button class="btn primary">إرجاع</button></form>`);
  F.return = async (f) => { const id = f.dataset.id, n = f.n.value; closeModal(); await doRun(() => S.be.taskAction(id, 'return', { note: n }), 'أُعيدت للموظف'); };
  A.cancelTask = (el) => { if (confirm('إلغاء هذه المهمة؟')) doRun(() => S.be.taskAction(el.dataset.id, 'cancel')); };
  A.reopenTask = (el) => doRun(() => S.be.taskAction(el.dataset.id, 'reopen'));
  A.delTask = async (el) => { if (!confirm('حذف نهائي للمهمة وسجلّها؟ لا يمكن التراجع.')) return; A.closeDrawer(); await doRun(() => S.be.deleteTask(el.dataset.id), 'تم الحذف'); };

  function reqForm(t, who) {
    const edit = !!t; t = t || {}; const people = staff();
    return html`<form data-form="${edit ? 'editReq' : 'newReq'}" ${edit ? raw(`data-id="${t.id}"`) : ''} class="fgrid">
      ${!edit ? html`<div class="span2 quick">${REQ_QUICK.map((q) => html`<button type="button" class="chip btnchip" data-act="quickReq" data-t="${q[0]}" data-c="${q[1]}">${q[0]}</button>`)}</div>` : ''}
      <label class="span2">عنوان الطلب<input name="title" required value="${t.title || ''}" autofocus id="rqTitle"></label>
      <label class="span2">التفاصيل / المطلوب بالضبط (شكل المُخرَج المتوقع)<textarea name="description" rows="3" id="rqDesc">${t.description || ''}</textarea></label>
      <label>المكلَّف<select name="assignee" required>${people.map((p) => html`<option value="${p.id}" ${(t.assignee || who) === p.id ? raw('selected') : ''}>${p.full_name}${p.job_title ? ' — ' + p.job_title : ''}</option>`)}</select></label>
      <label>التصنيف<select name="category" id="rqCat">${CATS.map((c) => html`<option ${t.category === c ? raw('selected') : ''}>${c}</option>`)}</select></label>
      <label>الأولوية<select name="priority">${Object.entries(PRIO).map(([k, v]) => html`<option value="${k}" ${(t.priority || 'normal') === k ? raw('selected') : ''}>${v[0]}</option>`)}</select></label>
      <label>الموعد النهائي<input name="due_date" type="date" value="${t.due_date || K.todayStr()}" min="${K.todayStr()}"></label>
      <label>الساعة (اختياري)<input name="due_time" type="time" value="${t.due_time ? t.due_time.slice(0, 5) : ''}"></label>
      <label>المدة المقدَّرة (دقائق)<input name="est" type="number" min="1" max="960" value="${t.est_minutes || ''}"></label>
      <label>الوزن (1–10)<input name="weight" type="number" min="1" max="10" value="${t.weight || 1}"></label>
      <label class="chk span2"><input type="checkbox" name="needs_review" ${t.needs_review === false ? '' : raw('checked')}> يحتاج مراجعتي قبل الإغلاق (يصلني إيميل)</label>
      ${!edit ? html`<label class="span2">مرفقات للطلب (اختياري)<input type="file" name="files" multiple></label>` : ''}
      <div class="span2"><button class="btn primary">${edit ? 'حفظ التعديل' : 'إرسال الطلب'}</button> <span id="upst" class="muted"></span></div></form>`;
  }
  A.newReq = (el) => openModal('طلب جديد', reqForm(null, el && el.dataset ? el.dataset.who : null), { wide: true });
  A.editReq = (el) => openModal('تعديل الطلب', reqForm(S.tm[el.dataset.id]), { wide: true });
  A.quickReq = (el) => { $('#rqTitle').value = el.dataset.t + ' — '; $('#rqCat').value = el.dataset.c; $('#rqTitle').focus(); };
  const reqData = (f) => ({ title: f.title.value.trim(), description: f.description.value.trim(), assignee: f.assignee.value, category: f.category.value, priority: f.priority.value, due_date: f.due_date.value || K.todayStr(), due_time: f.due_time.value || null, est_minutes: f.est.value ? +f.est.value : null, weight: +f.weight.value || 1, needs_review: f.needs_review.checked });
  F.newReq = async (f) => {
    const d = reqData(f), files = Array.from((f.files && f.files.files) || []); f.querySelector('button.primary').disabled = true;
    try { const t = await S.be.createTask(d); for (let i = 0; i < files.length; i++) { $('#upst').textContent = `رفع ${i + 1}/${files.length}…`; await S.be.addAttachment(t.id, files[i], 'request'); } closeModal(); toast('أُرسل الطلب إلى ' + nm(d.assignee), 'ok'); }
    catch (e) { console.error(e); toast(G.SMStore.arErr(e), 'err'); f.querySelector('button.primary').disabled = false; } await refresh();
  };
  F.editReq = async (f) => { const id = f.dataset.id; closeModal(); await doRun(() => S.be.updateTask(id, reqData(f)), 'تم التعديل'); };

  /* attachments */
  C.upFile = async (el) => { const files = Array.from(el.files); for (const fl of files) await run(() => S.be.addAttachment(el.dataset.id, fl, el.dataset.kind), 'تم الرفع: ' + fl.name); await refresh(); };
  A.openAtt = async (el) => { const a = S.d.attachments.find((x) => x.id === el.dataset.id); if (!a) return; const url = await run(() => S.be.attachmentUrl(a)); if (url) { const w = window.open(url, '_blank', 'noopener'); if (!w) location.href = url; } else toast('الملف غير متاح في الوضع التجريبي بعد إعادة التحميل', 'err'); };
  A.delAtt = async (el) => { const a = S.d.attachments.find((x) => x.id === el.dataset.id); if (a && confirm('حذف المرفق؟')) await doRun(() => S.be.deleteAttachment(a)); };

  /* nav shortcuts */
  A.toReview = () => SM.go('review'); A.toRoll = () => SM.go('roll');
  A.toTL = (el) => { S.f.tl.who = el.dataset.who; S.f.tl.day = K.todayStr(); SM.go('tl'); };
  C.fReq = (el) => { S.f.req[el.dataset.k] = el.value; SM.render(); };
  C.fReqQ = (el) => { S.f.req.q = el.value; SM.render(); };
  C.kRange = (el) => { S.f.kpi.range = el.value; SM.render(); };
  C.kFrom = (el) => { S.f.kpi.from = el.value; SM.render(); }; C.kTo = (el) => { S.f.kpi.to = el.value; SM.render(); };
  C.tlWho = (el) => { S.f.tl.who = el.value; SM.render(); }; C.tlDay = (el) => { S.f.tl.day = el.value; SM.render(); };

  /* templates */
  A.tplModal = (el) => {
    const t = (el.dataset.id && S.d.templates.find((x) => x.id === el.dataset.id)) || { weekdays: [0, 1, 2, 3, 4], weight: 1, active: true, needs_review: false };
    openModal(el.dataset.id ? 'تعديل مهمة يومية' : 'مهمة يومية جديدة', html`<form data-form="tpl" data-id="${t.id || ''}" class="fgrid"><label class="span2">المهمة<input name="title" required value="${t.title || ''}" autofocus></label><label class="span2">الوصف<textarea name="description" rows="2">${t.description || ''}</textarea></label>
      <label>المكلَّف<select name="assignee" required>${staff().map((p) => html`<option value="${p.id}" ${t.assignee === p.id ? raw('selected') : ''}>${p.full_name}</option>`)}</select></label><label>التصنيف<select name="category">${CATS.map((c) => html`<option ${t.category === c ? raw('selected') : ''}>${c}</option>`)}</select></label>
      <label>الساعة المستهدفة<input name="due_time" type="time" value="${t.due_time ? t.due_time.slice(0, 5) : ''}"></label><label>المدة (دقائق)<input name="est" type="number" min="1" max="960" value="${t.est_minutes || ''}"></label><label>الوزن (1–10)<input name="weight" type="number" min="1" max="10" value="${t.weight}"></label>
      <label>التكرار<select name="cadence">${[['daily', 'يومي'], ['weekly', 'أسبوعي'], ['monthly', 'شهري'], ['quarterly', 'ربع سنوي'], ['asneeded', 'عند الحاجة (لا يُولَّد تلقائيًا)']].map((c) => html`<option value="${c[0]}" ${(t.cadence || 'daily') === c[0] ? raw('selected') : ''}>${c[1]}</option>`)}</select></label><label>اليوم (أسبوعي: 0=أحد … 6=سبت، شهري/ربع سنوي: يوم الشهر 1–28)<input name="cadence_day" type="number" min="0" max="28" value="${t.cadence_day == null ? '' : t.cadence_day}"></label>
      <div class="span2 days">${U.WD.map((w, i) => html`<label class="chk"><input type="checkbox" name="wd" value="${i}" ${t.weekdays.includes(i) ? raw('checked') : ''}> ${w}</label>`)}</div>
      <label class="chk"><input type="checkbox" name="needs_review" ${t.needs_review ? raw('checked') : ''}> تحتاج مراجعتي</label><label class="chk"><input type="checkbox" name="active" ${t.active ? raw('checked') : ''}> فعّالة</label>
      <div class="span2"><button class="btn primary">حفظ</button>${t.id ? html` <button type="button" class="btn ghost danger" data-act="tplDel" data-id="${t.id}">حذف</button>` : ''}</div></form>`, { wide: true });
  };
  F.tpl = async (f) => { const id = f.dataset.id; const row = { title: f.title.value.trim(), description: f.description.value.trim(), assignee: f.assignee.value, category: f.category.value, due_time: f.due_time.value || null, est_minutes: f.est.value ? +f.est.value : null, weight: +f.weight.value || 1, weekdays: $$('[name=wd]:checked', f).map((x) => +x.value), cadence: f.cadence.value, cadence_day: f.cadence_day.value === '' ? null : +f.cadence_day.value, needs_review: f.needs_review.checked, active: f.active.checked }; if (id) row.id = id; if (row.cadence === 'weekly' && row.cadence_day != null && row.cadence_day > 6) return toast('اليوم الأسبوعي من 0 إلى 6', 'err'); if (['monthly', 'quarterly'].includes(row.cadence) && (row.cadence_day == null || row.cadence_day < 1)) return toast('حدّد يوم الشهر (1–28) للتكرار الشهري/الربع سنوي', 'err'); closeModal(); await doRun(() => S.be.saveTemplate(row), 'تم الحفظ'); };
  A.tplDel = async (el) => { if (confirm('حذف المهمة اليومية؟ (لا تُحذف المهام التي وُلّدت سابقًا)')) { closeModal(); await doRun(() => S.be.deleteTemplate(el.dataset.id), 'تم الحذف'); } };
  A.genToday = async () => { const n = await run(() => S.be.generateToday()); toast(n ? `وُلّدت ${n} مهمة` : 'لا مهام جديدة (مُولَّدة مسبقًا أو يوم إجازة)', 'ok'); await refresh(); };

  /* team */
  A.profModal = (el) => { const p = S.pm[el.dataset.id]; openModal(p.role === 'pending' ? 'اعتماد حساب' : 'تعديل ' + p.full_name, html`<form data-form="prof" data-id="${p.id}" class="fgrid1"><label>الاسم<input name="n" value="${p.full_name}"></label><label>المسمّى<input name="j" value="${p.job_title || ''}"></label><label>بريد التواصل (لإرسال الرسائل)<input name="c" type="email" value="${p.contact_email || ''}"></label><label>الدور<select name="r" ${p.role === 'owner' ? raw('disabled') : ''}>${[['employee', 'موظف'], ['manager', 'مدير'], ['viewer', 'عرض فقط'], ['pending', 'بانتظار الاعتماد']].map((r) => html`<option value="${r[0]}" ${p.role === r[0] ? raw('selected') : ''}>${r[1]}</option>`)}${p.role === 'owner' ? html`<option selected>مالك</option>` : ''}</select></label><label class="chk"><input type="checkbox" name="a" ${p.active ? raw('checked') : ''} ${p.role === 'owner' ? raw('disabled') : ''}> الحساب فعّال</label><label class="chk"><input type="checkbox" name="sc" ${p.scored !== false ? raw('checked') : ''} ${p.role === 'owner' ? raw('disabled') : ''}> يُحتسب أداؤه بالنقاط (أوقفه لحسابات الوكالات)</label><label class="chk"><input type="checkbox" name="mpa" ${p.mp_access ? raw('checked') : ''} ${p.role === 'owner' ? raw('disabled') : ''}> يتابع مساحة الأسواق (مكوك): يقرأ وينشر التحديثات</label><button class="btn primary">حفظ</button></form>`); };
  F.prof = async (f) => { const id = f.dataset.id, p = S.pm[id]; const patch = { full_name: f.n.value.trim(), job_title: f.j.value.trim(), contact_email: f.c.value.trim() }; if (p.role !== 'owner') { patch.role = f.r.value; patch.active = f.a.checked; patch.scored = f.sc.checked; patch.mp_access = f.mpa.checked; } closeModal(); await doRun(() => S.be.updateProfile(id, patch), 'تم الحفظ'); };

  /* settings */
  F.settings = async (f) => {
    const st = S.d.settings, nums = ['rollover_penalty_pct', 'rework_penalty_pct', 'idle_alert_minutes', 'target_score'], bools = ['rollover_escalate', 'penalize_blocked'], strs = ['work_start', 'work_end', 'review_email', 'app_url', 'scoring_start'];
    const upd = {}; nums.forEach((k) => (upd[k] = +f[k].value)); bools.forEach((k) => (upd[k] = f[k].checked)); strs.forEach((k) => (upd[k] = f[k].value.trim()));
    try { const o = JSON.parse(f.off_days.value); if (!Array.isArray(o)) throw 0; upd.off_days = o.map(Number); } catch (e) { return toast('أيام الإجازة يجب أن تكون مصفوفة مثل [5,6]', 'err'); }
    await doRun(async () => { for (const k of Object.keys(upd)) if (JSON.stringify(upd[k]) !== JSON.stringify(st[k])) await S.be.setSetting(k, upd[k]); }, 'تم حفظ الإعدادات');
  };
  A.demoReset = () => { if (confirm('إعادة تعيين البيانات التجريبية؟')) { S.be.reset(); location.reload(); } };

  /* email */
  const plain = (h) => { const d = new DOMParser().parseFromString(h || '', 'text/html'); d.querySelectorAll('br,li,p,tr,h4').forEach((e) => e.append('\n')); return (d.body.textContent || '').replace(/\n{3,}/g, '\n\n').trim(); };
  const deeplink = (to, subj, body) => `https://outlook.office.com/mail/deeplink/compose?to=${encodeURIComponent(to || '')}&subject=${encodeURIComponent(subj)}&body=${encodeURIComponent(body.slice(0, 1800))}`;
  A.mailOpen = async (el) => { const o = S.d.outbox.find((x) => x.id === el.dataset.id); if (!o) return; const to = o.to_email || U.setting('review_email', ''); window.open(deeplink(to, o.subject, plain(o.html)), '_blank', 'noopener'); if (o.status === 'pending') await doRun(() => S.be.updateOutbox(o.id, { status: 'opened' })); };
  A.mailCopy = async (el) => { const o = S.d.outbox.find((x) => x.id === el.dataset.id); try { await navigator.clipboard.write([new ClipboardItem({ 'text/html': new Blob([o.html], { type: 'text/html' }), 'text/plain': new Blob([plain(o.html)], { type: 'text/plain' }) })]); toast('نُسخ المحتوى — الصقه في Outlook', 'ok'); } catch (e) { try { await navigator.clipboard.writeText(plain(o.html)); toast('نُسخ كنص', 'ok'); } catch (e2) { toast('تعذّر النسخ', 'err'); } } };
  A.mailDone = (el) => doRun(() => S.be.updateOutbox(el.dataset.id, { status: 'sent', handled_at: new Date().toISOString() }));
  A.mailDismiss = (el) => doRun(() => S.be.updateOutbox(el.dataset.id, { status: 'dismissed', handled_at: new Date().toISOString() }));
  A.composeModal = () => openModal('رسالة جديدة', html`<form data-form="compose" class="fgrid1"><label>إلى<select name="to"><option value="">— اختر —</option>${staff().map((p) => html`<option value="${p.contact_email}">${p.full_name} ${p.contact_email ? '' : '(لا بريد)'}</option>`)}</select></label><label>الموضوع<input name="s" required value="[إدارة المتجر] "></label><label>النص<textarea name="b" rows="6" required></textarea></label><button class="btn primary">فتح في Outlook وتسجيلها</button></form>`);
  F.compose = async (f) => { const to = f.to.value, s = f.s.value, b = f.b.value; const h = `<div dir="rtl" style="font-family:Tahoma,Segoe UI,Arial;font-size:14px;line-height:1.7">${esc(b).replace(/\n/g, '<br>')}</div>`; window.open(deeplink(to, s, b), '_blank', 'noopener'); closeModal(); await doRun(() => S.be.queueEmail(s.includes('[إدارة المتجر]') ? s : '[إدارة المتجر] ' + s, h, to)); };
  A.digest = () => {
    const T = K.todayStr(), rows = emps().map((p) => ({ p, s: K.dayScore(p.id, T, S.d.tasks, S.d.events) }));
    const h = `<div dir="rtl" style="font-family:Tahoma,Segoe UI,Arial;font-size:14px;line-height:1.7"><p>ملخص أداء المتجر الإلكتروني — ${T}</p><table dir="rtl" cellpadding="6" style="border-collapse:collapse;border:1px solid #ddd5c6"><tr><th>الموظف</th><th>الأداء</th><th>منجز/مخطط</th><th>ترحيلات</th></tr>${rows.map((r) => `<tr><td>${esc(nm(r.p.id))}</td><td>${r.s.score == null ? '—' : r.s.score + '%'}</td><td>${r.s.done}/${r.s.planned}</td><td>${r.s.rollovers}</td></tr>`).join('')}</table></div>`;
    openModal('تقرير اليوم للفريق', html`<div class="pre">${plain(h)}</div><button class="btn primary" data-act="digestSend">فتح في Outlook وتسجيله</button>`); SM._digest = h;
  };
  A.digestSend = async () => { const h = SM._digest; closeModal(); window.open(deeplink('', '[إدارة المتجر][تقرير] أداء اليوم — ' + K.todayStr(), plain(h)), '_blank', 'noopener'); await doRun(() => S.be.queueEmail('[إدارة المتجر][تقرير] أداء اليوم — ' + K.todayStr(), h, '')); };

  /* export */
  A.exportXlsx = () => {
    if (!G.XLSX) return toast('مكتبة Excel لم تُحمَّل', 'err');
    const rows = U.kpiRows ? U.kpiRows() : []; const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(rows.map((x) => ({ 'الموظف': nm(x.p.id), 'متوسط الأداء %': x.s.avgScore, 'الإنجاز %': x.s.completionPct, 'في الموعد %': x.s.onTimePct, 'مهام منجزة': x.s.doneTasks, 'ترحيلات': x.s.rollovers, 'خصم (نقاط)': x.s.penalty, 'إرجاعات': x.s.returns, 'وقت عمل فعلي (د)': x.s.activeMin, 'متوسط الاستجابة (د)': x.s.avgRespMin, 'زمن إنجاز الطلب (س)': x.s.avgCycleH }))), 'ملخص الأداء');
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(S.d.tasks.map((t) => ({ 'المهمة': t.title, 'النوع': t.kind === 'request' ? 'طلب' : 'يومية', 'المكلَّف': nm(t.assignee), 'التصنيف': t.category, 'الحالة': STATUS[t.status][0], 'أُنشئت': dtShort(t.created_at), 'الموعد': t.due_date, 'الترحيلات': t.rollover_count, 'الإرجاعات': t.return_count, 'تاريخ الإنجاز': dtShort(t.done_at), 'تاريخ الإغلاق': dtShort(t.closed_at) }))), 'المهام');
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(S.d.events.map((e) => ({ 'اليوم': e.day, 'الوقت': K.timeOf(e.at), 'الحدث': EV[e.kind][1], 'الشخص': nm(e.subject_id), 'المنفِّذ': e.user_id ? nm(e.user_id) : 'النظام', 'المهمة': S.tm[e.task_id] ? S.tm[e.task_id].title : '', 'نقاط': e.points, 'ملاحظة': e.note }))), 'السجل');
    XLSX.writeFile(wb, `store-mgmt-${K.todayStr()}.xlsx`);
  };
  SM.errText = G.SMStore.arErr;
})(window);
