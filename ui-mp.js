/* UI v4 — marketplace workspace (Amazon / Noon / Trendyol) run by the agency Makkouk.
   - Agency account (employee with scored=false): writes the plan (items, status, dates, blockers) and posts updates.
   - Internal follow-up owner (employee with mp_access): posts updates / requests / customers / issues / blockers per platform.
   - Ahmed (owner): sees everything, approves anything that touches prices / offers / deals BEFORE it can start.
   Loaded after ui-v2.js. Pure additions. */
(function (G) {
  const SM = G.SM, S = SM.S, K = G.KPI, U = SM.u, A = SM.act, F = SM.forms, P = SM.pages;
  const { html, raw, ago, nm, isMgr, run, toast, openModal, closeModal } = U;
  const refresh = () => SM.load(false);
  const doRun = async (fn, ok) => { const r = await run(fn, ok); await refresh(); return r; };

  const PL = { trendyol: 'ترنديول', amazon: 'أمازون', noon: 'نون', other: 'أخرى' };
  const ST = { planned: ['مخطَّط', ''], in_progress: ['قيد التنفيذ', 'warn'], waiting: ['بانتظار جهة', 'warn'], blocked: ['متعثّر', 'bad'], done: ['مكتمل', 'ok'], dropped: ['أُلغي', ''] };
  const KD = { update: ['تحديث', ''], request: ['طلب', 'warn'], customer: ['عميل', ''], issue: ['مشكلة', 'bad'], blocker: ['عائق', 'bad'] };
  const AP = { pending: ['بانتظار تعميد أحمد', 'warn'], approved: ['معمَّد', 'ok'], rejected: ['مرفوض', 'bad'] };
  const OPEN = ['planned', 'in_progress', 'waiting', 'blocked'];
  const isAgency = () => S.role === 'employee' && S.me && S.me.scored === false;
  const canPlan = () => isMgr() || isAgency();
  const canPost = () => ['owner', 'manager', 'employee'].includes(S.role);
  const today = () => K.todayStr();
  const dd = (d) => (d ? d.slice(8) + '/' + d.slice(5, 7) : '—');
  const items = () => (S.d && S.d.mpItems) || [];
  const upds = () => (S.d && S.d.mpUpdates) || [];
  const chip = (m) => html`<span class="chip ${m[1]}">${m[0]}</span>`;

  /* per-platform numbers (mirrors sm_mp_summary) */
  function summary(p) {
    const it = items().filter((x) => x.platform === p), up = upds().filter((x) => x.platform === p);
    const open = it.filter((x) => x.kind === 'plan' && OPEN.includes(x.status));
    const last = [...it.map((x) => x.updated_at), ...up.map((x) => x.created_at)].filter(Boolean).sort().pop() || null;
    const days = last ? Math.floor((Date.now() - new Date(last)) / 86400000) : null;
    return { open: open.length, blocked: it.filter((x) => x.status === 'blocked').length, overdue: open.filter((x) => x.due_date && x.due_date < today()).length, pend: it.filter((x) => x.approval === 'pending').length, issues: up.filter((x) => !x.resolved && ['request', 'issue', 'blocker'].includes(x.kind)).length, last, days, done: it.filter((x) => x.kind === 'plan' && x.status === 'done').length };
  }

  function planRow(x) {
    const late = x.due_date && x.due_date < today() && OPEN.includes(x.status);
    return html`<tr><td><b>${x.title}</b>${x.detail ? html`<div class="muted small">${x.detail}</div>` : ''}${x.approval_note ? html`<div class="dcm">${x.approval === 'rejected' ? 'سبب الرفض: ' : 'ملاحظة أحمد: '}${x.approval_note}</div>` : ''}</td>
      <td class="nw">${chip(ST[x.status] || [x.status, ''])}${x.recurring ? html` <span class="chip">متكرر</span>` : ''}</td>
      <td class="nw ${late ? 'bad' : ''}">${dd(x.due_date)}${late ? ' ⚠' : ''}</td>
      <td class="nw">${x.needs_approval ? chip(AP[x.approval] || ['—', '']) : html`<span class="muted">—</span>`}</td>
      <td class="nw">${canPlan() ? html`<button class="btn sm" data-act="mpItemModal" data-id="${x.id}">تعديل</button>` : ''}${isMgr() && x.needs_approval && x.approval !== 'approved' ? html` <button class="btn sm primary" data-act="mpDecideModal" data-id="${x.id}" data-d="approved">تعميد</button> <button class="btn sm ghost danger" data-act="mpDecideModal" data-id="${x.id}" data-d="rejected">رفض</button>` : ''}${isMgr() && x.approval === 'approved' ? html` <button class="btn sm ghost" data-act="mpDecideModal" data-id="${x.id}" data-d="rejected">سحب التعميد</button>` : ''}</td></tr>`;
  }
  function planTable(list, title) {
    if (!list.length) return '';
    return html`<h3 class="sh">${title}</h3><div class="card scroll"><table class="tbl"><thead><tr><th>البند</th><th>الحالة</th><th>الموعد</th><th>تعميد أحمد</th><th></th></tr></thead><tbody>${list.map(planRow)}</tbody></table></div>`;
  }
  function updRow(u) {
    const it = u.item_id ? items().find((x) => x.id === u.item_id) : null;
    const canRes = !u.resolved ? (isMgr() || u.created_by === (S.me && S.me.id)) : (isMgr() || u.created_by === (S.me && S.me.id));
    return html`<div class="duty"><div class="dmain"><div class="tmeta"><span class="chip">${PL[u.platform] || u.platform}</span>${chip(KD[u.kind] || [u.kind, ''])}<span class="chip who">👤 ${u.author_name || nm(u.created_by) || 'النظام'}</span><span class="muted small">${ago(u.created_at)}</span></div>
      <div style="margin-top:6px">${u.body}</div>${it ? html`<div class="muted small">بخصوص: ${it.title}</div>` : ''}</div>
      <div class="dact">${['request', 'issue', 'blocker'].includes(u.kind) ? (u.resolved ? html`<span class="chip ok">تم الحل</span>` : html`<span class="chip warn">مفتوح</span>`) : ''}${['request', 'issue', 'blocker'].includes(u.kind) && canRes ? html`<button class="btn sm" data-act="mpResolve" data-id="${u.id}" data-v="${u.resolved ? '' : '1'}">${u.resolved ? 'إعادة فتح' : 'تم الحل'}</button>` : ''}</div></div>`;
  }

  P.mp = () => {
    const tab = S.mpTab || 'all', plats = tab === 'all' ? ['trendyol', 'amazon', 'noon'] : [tab];
    const sm = {}; ['trendyol', 'amazon', 'noon'].forEach((p) => (sm[p] = summary(p)));
    const pend = items().filter((x) => x.approval === 'pending');
    const cards = ['trendyol', 'amazon', 'noon'].map((p) => { const s = sm[p], stale = s.days == null || s.days >= 7;
      return html`<div class="card"><div class="tmeta"><b>${PL[p]}</b>${s.pend ? html`<span class="chip warn">${s.pend} بانتظار تعميد</span>` : ''}${s.blocked ? html`<span class="chip bad">${s.blocked} متعثّر</span>` : ''}${s.overdue ? html`<span class="chip bad">${s.overdue} متأخر</span>` : ''}</div>
        <div class="muted small" style="margin-top:6px">مفتوح ${s.open} · منجز ${s.done} · مشكلات/طلبات مفتوحة ${s.issues}</div>
        <div class="${stale ? 'bad' : 'muted'} small" style="margin-top:4px">${s.last ? 'آخر نشاط ' + ago(s.last) : 'لا نشاط بعد'}${stale && s.last ? ' — لا تحديث منذ ' + s.days + ' يوم' : ''}</div></div>`; });
    const tabs = [['all', 'الكل'], ['trendyol', PL.trendyol], ['amazon', PL.amazon], ['noon', PL.noon]].map((t) => html`<button class="btn sm ${tab === t[0] ? 'primary' : ''}" data-act="mpTab" data-t="${t[0]}">${t[1]}</button>`);
    const body = plats.map((p) => {
      const L = items().filter((x) => x.platform === p), plan = L.filter((x) => x.kind === 'plan' && x.status !== 'dropped').sort((a, b) => (OPEN.includes(a.status) ? 0 : 1) - (OPEN.includes(b.status) ? 0 : 1) || (a.due_date || '9').localeCompare(b.due_date || '9'));
      const bl = L.filter((x) => x.kind === 'blocker' && x.status !== 'dropped');
      return html`<h2 class="sh" style="margin-top:22px">${PL[p]}</h2>${plan.length || bl.length ? html`${planTable(plan, 'الخطة')}${planTable(bl, 'المعلّقات والمعوّقات')}` : U.empty('لا بنود لهذه المنصة بعد.')}`;
    });
    const log = upds().filter((u) => tab === 'all' || u.platform === tab);
    const guide = isAgency() ? html`<div class="card"><b>كيف تكتبون هنا؟</b><div class="muted small" style="margin-top:6px">أضيفوا في «بند جديد» كل خطوة في خطتكم: ما هي، حالتها، موعدها. غيّروا الحالة كلما تقدّمتم. أي بند يمس الأسعار أو العروض أو الخصومات علّموه «يحتاج تعميد أحمد» ولا يبدأ قبل تعميده.<br>
      مثال بند: «إنشاء الـ Brand Store على أمازون — قيد التنفيذ — بانتظار تعديل المقاسات — 17/12».<br>مثال تحديث: «ترنديول: رُفع 40 منتجًا من أصل 120، والمرفوض 6 لنقص الصور».<br>أي عائق أو طلب منّا (فاتورة، ملف مخزون، موافقة) سجّلوه كـ«عائق» أو «طلب» حتى يُتابَع ويُغلَق.</div></div>` : '';
    return html`<div class="phead"><div><h2>${isAgency() ? 'مساحة الأسواق: خطتنا وتحديثاتنا' : 'الأسواق الإلكترونية (مكوك)'}</h2><p class="muted">خطة الوكالة على ترنديول وأمازون ونون، وتحديثاتها وعوائقها. ${isMgr() ? 'أي بند يمس الأسعار أو العروض لا يبدأ قبل تعميدك.' : ''}</p></div>
      <div class="acts">${canPlan() ? html`<button class="btn primary" data-act="mpItemModal">＋ بند جديد</button>` : ''}${canPost() ? html`<button class="btn" data-act="mpUpdModal">＋ تحديث / طلب / مشكلة</button>` : ''}</div></div>
      ${guide}
      <div class="kgrid">${cards}</div>
      ${isMgr() && pend.length ? html`<h3 class="sh">بانتظار تعميدك (${pend.length})</h3><div class="card scroll"><table class="tbl"><thead><tr><th>المنصة</th><th>البند</th><th>الموعد</th><th></th></tr></thead><tbody>${pend.map((x) => html`<tr><td>${PL[x.platform]}</td><td><b>${x.title}</b>${x.detail ? html`<div class="muted small">${x.detail}</div>` : ''}</td><td class="nw">${dd(x.due_date)}</td><td class="nw"><button class="btn sm primary" data-act="mpDecideModal" data-id="${x.id}" data-d="approved">تعميد</button> <button class="btn sm ghost danger" data-act="mpDecideModal" data-id="${x.id}" data-d="rejected">رفض</button></td></tr>`)}</tbody></table></div>` : ''}
      <div class="tmeta" style="margin:14px 0">${tabs}</div>
      ${body}
      <h3 class="sh">سجل التحديثات${tab === 'all' ? '' : ' — ' + PL[tab]}</h3>
      <div class="card">${log.length ? log.slice(0, 60).map(updRow) : U.empty('لا تحديثات بعد.')}</div>`;
  };

  A.mpTab = (el) => { S.mpTab = el.dataset.t; SM.render(); };

  const plOpts = (sel) => ['trendyol', 'amazon', 'noon', 'other'].map((p) => html`<option value="${p}" ${sel === p ? raw('selected') : ''}>${PL[p]}</option>`);
  A.mpItemModal = (el) => {
    const x = (el.dataset.id && items().find((i) => i.id === el.dataset.id)) || { platform: S.mpTab && S.mpTab !== 'all' ? S.mpTab : 'trendyol', kind: 'plan', status: 'planned' };
    openModal(x.id ? 'تعديل بند' : 'بند جديد في الخطة', html`<form data-form="mpItem" data-id="${x.id || ''}" class="fgrid">
      <label>المنصة<select name="platform">${plOpts(x.platform)}</select></label>
      <label>النوع<select name="kind"><option value="plan" ${x.kind === 'plan' ? raw('selected') : ''}>خطوة في الخطة</option><option value="blocker" ${x.kind === 'blocker' ? raw('selected') : ''}>معلَّق / عائق</option></select></label>
      <label class="span2">البند<input name="title" required minlength="3" maxlength="300" value="${x.title || ''}" placeholder="مثال: استكمال رفع باقي المنتجات ومراجعة أسباب عدم التفعيل" autofocus></label>
      <label class="span2">تفاصيل / آخر وضع<textarea name="detail" rows="2" maxlength="2000" placeholder="مثال: رُفع 40 من 120، والمرفوض 6 لنقص الصور">${x.detail || ''}</textarea></label>
      <label>الحالة<select name="status">${Object.keys(ST).map((k) => html`<option value="${k}" ${x.status === k ? raw('selected') : ''}>${ST[k][0]}</option>`)}</select></label>
      <label>الموعد<input name="due" type="date" value="${x.due_date || ''}"></label>
      <label class="chk"><input type="checkbox" name="recurring" ${x.recurring ? raw('checked') : ''}> بند متكرر / مستمر</label>
      <label class="chk"><input type="checkbox" name="needs" ${x.needs_approval ? raw('checked') : ''} ${x.needs_approval && !isMgr() ? raw('disabled') : ''}> يحتاج تعميد أحمد (أسعار / عروض / خصومات)</label>
      ${x.needs_approval && x.approval !== 'approved' ? html`<div class="span2 muted small">لا يمكن نقله إلى «قيد التنفيذ» أو «مكتمل» قبل تعميد أحمد.</div>` : ''}
      <div class="span2"><button class="btn primary">حفظ</button></div></form>`, { wide: true });
  };
  F.mpItem = async (f) => {
    const id = f.dataset.id, row = { platform: f.platform.value, kind: f.kind.value, title: f.title.value.trim(), detail: f.detail.value.trim(), status: f.status.value, due_date: f.due.value || null, recurring: f.recurring.checked };
    if (!f.needs.disabled) row.needs_approval = f.needs.checked;
    if (id) row.id = id; closeModal(); await doRun(() => S.be.mpSaveItem(row), 'تم الحفظ');
  };
  A.mpDecideModal = (el) => {
    const x = items().find((i) => i.id === el.dataset.id), d = el.dataset.d; if (!x) return;
    openModal(d === 'approved' ? 'تعميد' : (x.approval === 'approved' ? 'سحب التعميد' : 'رفض'), html`<form data-form="mpDecide" data-id="${x.id}" data-d="${d}" class="fgrid1"><div class="muted"><b>${x.title}</b> — ${PL[x.platform]}</div><label>ملاحظتك للوكالة ${d === 'rejected' ? '(السبب)' : '(اختياري)'}<textarea name="n" rows="3" ${d === 'rejected' ? raw('required minlength="3"') : ''} placeholder="${d === 'approved' ? 'مثال: موافق من الخميس إلى الأحد، منتج بمنتج' : 'مثال: ننتظر قائمة الأسعار المعتمدة'}"></textarea></label><button class="btn primary">تأكيد</button></form>`);
  };
  F.mpDecide = async (f) => { const id = f.dataset.id, d = f.dataset.d, n = f.n.value.trim(); closeModal(); await doRun(() => S.be.mpDecide(id, d, n), d === 'approved' ? 'تم التعميد' : 'سُجّل قرارك'); };
  A.mpUpdModal = () => {
    const pl = S.mpTab && S.mpTab !== 'all' ? S.mpTab : 'noon', open = items().filter((x) => x.status !== 'dropped');
    openModal('تحديث جديد', html`<form data-form="mpUpd" class="fgrid"><label>المنصة<select name="platform">${plOpts(pl)}</select></label>
      <label>النوع<select name="kind">${Object.keys(KD).map((k) => html`<option value="${k}">${KD[k][0]}</option>`)}</select></label>
      <label class="span2">النص<textarea name="body" rows="3" required minlength="3" maxlength="2000" placeholder="مثال: نون: بانتظار فاتورة الشحنة الأخيرة من سلاسة لإغلاق التسوية" autofocus></textarea></label>
      <label class="span2">متعلق ببند (اختياري)<select name="item"><option value="">—</option>${open.map((x) => html`<option value="${x.id}">${PL[x.platform]} — ${x.title.slice(0, 70)}</option>`)}</select></label>
      <div class="span2 muted small">«تحديث» للوضع الحالي · «طلب» شيء مطلوب من أحد · «عميل» ملاحظة عميل · «مشكلة» خلل · «عائق» ما يوقف التقدم. الطلبات والمشكلات والعوائق تبقى مفتوحة حتى يُضغط «تم الحل».</div>
      <div class="span2"><button class="btn primary">نشر</button></div></form>`);
  };
  F.mpUpd = async (f) => { const row = { platform: f.platform.value, kind: f.kind.value, body: f.body.value.trim(), item_id: f.item.value || null }; closeModal(); await doRun(() => S.be.mpAddUpdate(row), 'نُشر التحديث'); };
  A.mpResolve = (el) => doRun(() => S.be.mpResolve(el.dataset.id, !!el.dataset.v), el.dataset.v ? 'أُغلق' : 'أُعيد فتحه');
})(window);
