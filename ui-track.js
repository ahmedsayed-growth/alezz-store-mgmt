/* UI v5 — Marketplace TRACKING & RECONCILIATION (Noon / Amazon / Trendyol), internal only.
   Checkpoints per platform x topic x month (stock sent? invoices on Nama? returns? balances? prices? stock? settlement?).
   The follow-up owner (Abdulrahman) answers with qty / amount / invoice no. / e-mail / link / note / attachments.
   Ahmed (owner) verifies and sees the KPI board. The agency (Makkouk) never sees this page. Loaded after ui-mp.js. */
(function (G) {
  const SM = G.SM, S = SM.S, K = G.KPI, U = SM.u, A = SM.act, F = SM.forms, C = SM.chg, P = SM.pages;
  const { html, raw, ago, nm, isMgr, run, toast, openModal, closeModal } = U;
  const refresh = () => SM.load(false);
  const doRun = async (fn, ok) => { const r = await run(fn, ok); await refresh(); return r; };

  const PL = { trendyol: 'ترنديول', amazon: 'أمازون', noon: 'نون', other: 'أخرى' };
  const PLS = ['noon', 'amazon', 'trendyol'];
  const TP = {
    stock_sent: ['إرسال المخزون', 'مثال: «نون: أُرسلت 320 قطعة بتاريخ 03/12، رقم الشحنة SHP-1234»، وأرفق بوليصة الشحن.'],
    sales_invoices: ['رفع فواتير المبيعات على نما', 'مثال: «رُفعت حتى 31/10، المتبقي نوفمبر»، وأرفق كشف الفواتير أو رقم آخر فاتورة.'],
    returns_nama: ['إثبات المردودات على نما', 'مثال: «مردود على SINV008735 بمبلغ 35,770»، وأرفق صورة المردود أو إيميل المحاسبة.'],
    balances: ['مطابقة الرصيد والمخزون', 'مثال: «الرصيد مطابق 12,400 ر.س»، وأرفق كشف المنصة وكشف نما.'],
    price_check: ['فحص الأسعار', 'مثال: «فُحص 120 صنفًا، 6 أسعار تختلف عن المعتمد»، وأرفق ملف الفحص. أي تغيير سعر يحتاج تعميد أحمد.'],
    stock_check: ['مطابقة المخزون المعروض', 'مثال: «الأرصدة على المنصة مطابقة، 4 أصناف نفدت وأُوقفت»، وأرفق تقرير المخزون.'],
    settlement: ['كشف التسوية والعمولات', 'مثال: «استُلم كشف نوفمبر، فرق 1,150 ر.س قيد المراجعة»، وأرفق الكشف.'],
    other: ['بند إضافي', 'اكتب ما تم وما المتبقي، وأرفق الدليل.'],
  };
  const ANS = { yes: ['تم', 'ok', '✔'], partial: ['جزئي', 'warn', '◐'], no: ['لم يتم', 'bad', '✖'], na: ['لا ينطبق', '', '—'] };
  const PERIOD_LABEL = { '2026-11': 'نوفمبر 2026', '2026-12': 'ديسمبر 2026' };
  const per = (p) => PERIOD_LABEL[p] || p;
  const today = () => K.todayStr();
  const dd = (d) => (d ? d.slice(8) + '/' + d.slice(5, 7) : '—');
  const rows = () => (S.d && S.d.mpTrack) || [];
  const files = (id) => ((S.d && S.d.mpFiles) || []).filter((f) => f.track_id === id);
  const canAnswer = () => S.role !== 'viewer' && (isMgr() || (S.role === 'employee' && S.me.scored !== false && S.me.mp_access));
  const isOpenRow = (r) => !r.answer || r.answer === 'no' || r.answer === 'partial';
  const late = (r) => r.due_date && r.due_date < today() && isOpenRow(r);
  const fmt = (n) => (n == null || n === '' ? '—' : Number(n).toLocaleString('en-US', { maximumFractionDigits: 2 }));
  const chipA = (r) => { const a = r.answer ? ANS[r.answer] : ['بانتظار الرد', '', '○']; return html`<span class="chip ${a[1]}">${a[2]} ${a[0]}</span>${r.verified ? html` <span class="chip ok" title="تحقق منه أحمد">✓ مُتحقَّق</span>` : ''}`; };
  const pct = (a, b) => (b ? Math.round((a / b) * 100) : 0);

  function stats(list) {
    const t = list.length, answered = list.filter((r) => r.answer).length, yes = list.filter((r) => r.answer === 'yes' || r.answer === 'na').length;
    return { t, answered, yes, partial: list.filter((r) => r.answer === 'partial').length, no: list.filter((r) => r.answer === 'no').length, un: list.filter((r) => !r.answer).length, late: list.filter(late).length, unver: list.filter((r) => ['yes', 'partial'].includes(r.answer) && !r.verified).length, ver: list.filter((r) => r.verified).length };
  }
  const meter = (s) => html`<div class="mtr" title="تم ${s.yes} · جزئي ${s.partial} · لم يتم ${s.no} · بانتظار ${s.un}"><i class="m-ok" style="width:${pct(s.yes, s.t)}%"></i><i class="m-wa" style="width:${pct(s.partial, s.t)}%"></i><i class="m-bd" style="width:${pct(s.no, s.t)}%"></i></div>`;

  P.trk = () => {
    const pers = [...new Set(rows().map((r) => r.period))].sort().reverse();
    const per0 = S.trkPer && (S.trkPer === 'all' || pers.includes(S.trkPer)) ? S.trkPer : (pers.includes('2026-12') ? '2026-12' : pers[0] || 'all');
    const plF = S.trkPl || 'all';
    let list = rows().filter((r) => (per0 === 'all' || r.period === per0) && (plF === 'all' || r.platform === plF));
    const st = stats(list), mgr = isMgr();
    const inv = list.filter((r) => r.topic === 'sales_invoices'), stk = list.filter((r) => r.topic === 'stock_sent');
    const invDone = inv.filter((r) => r.answer === 'yes').length, stkDone = stk.filter((r) => r.answer === 'yes').length;
    const kc = [
      U.kcard('نسبة الإنجاز', pct(st.yes, st.t) + '٪', `${st.yes} من ${st.t} نقطة مكتملة`, { cls: pct(st.yes, st.t) >= 80 ? 'sc-g' : pct(st.yes, st.t) >= 40 ? 'sc-y' : 'sc-r' }),
      U.kcard('متأخر عن موعده', st.late, st.late ? 'يحتاج متابعة اليوم' : 'لا تأخير', { cls: st.late ? 'hot' : '' }),
      U.kcard('بلا ردّ بعد', st.un, 'لم يُجَب عليها'),
      U.kcard('فواتير المبيعات على نما', `${invDone}/${inv.length || 0}`, 'منصات اكتمل رفعها', { cls: inv.length && invDone === inv.length ? 'sc-g' : 'warnk' }),
      U.kcard('إرسال المخزون', `${stkDone}/${stk.length || 0}`, 'منصات أُرسل مخزونها', { cls: stk.length && stkDone === stk.length ? 'sc-g' : 'warnk' }),
      mgr ? U.kcard('بانتظار تحققك', st.unver, st.unver ? 'ردود تحتاج مراجعتك' : 'لا شيء معلّق', { cls: st.unver ? 'warnk' : '' }) : U.kcard('متحقَّق منها', st.ver, 'راجعها أحمد'),
    ];
    const platCards = PLS.map((p) => { const s = stats(rows().filter((r) => (per0 === 'all' || r.period === per0) && r.platform === p)), last = rows().filter((r) => r.platform === p && r.answered_at).map((r) => r.answered_at).sort().pop();
      return html`<div class="card"><div class="tmeta"><b>${PL[p]}</b>${s.late ? html`<span class="chip bad">${s.late} متأخر</span>` : ''}${s.unver && mgr ? html`<span class="chip warn">${s.unver} للتحقق</span>` : ''}</div>
        ${meter(s)}<div class="muted small" style="margin-top:6px">تم ${s.yes} · جزئي ${s.partial} · لم يتم ${s.no} · بلا ردّ ${s.un}</div>
        <div class="muted small">${last ? 'آخر ردّ ' + ago(last) : 'لا ردود بعد'}</div></div>`; });
    const perTabs = [...pers.map((p) => [p, per(p)]), ['all', 'الكل']].map((t) => html`<button class="btn sm ${per0 === t[0] ? 'primary' : ''}" data-act="trkPer" data-v="${t[0]}">${t[1]}</button>`);
    const plTabs = [['all', 'كل المنصات'], ...PLS.map((p) => [p, PL[p]])].map((t) => html`<button class="btn sm ${plF === t[0] ? 'primary' : ''}" data-act="trkPl" data-v="${t[0]}">${t[1]}</button>`);

    const topics = ['stock_sent', 'sales_invoices', 'returns_nama', 'balances', 'price_check', 'stock_check', 'settlement'];
    const matrixFor = (pr) => {
      const cell = (tp, pl) => { const r = rows().find((x) => x.period === pr && x.topic === tp && x.platform === pl); if (!r) return html`<td class="nw muted">—</td>`;
        const a = r.answer ? ANS[r.answer] : ['', '', '○'];
        return html`<td class="mcell ${r.answer ? 'a-' + r.answer : 'a-none'} ${late(r) ? 'a-late' : ''}"><button class="lnk" data-act="trkAns" data-id="${r.id}" title="${r.title}">${a[2]}${r.verified ? ' ✓' : ''}${files(r.id).length ? ' 📎' : ''}${r.due_date && isOpenRow(r) ? html`<small class="${late(r) ? 'neg' : 'muted'}"> ${dd(r.due_date)}</small>` : ''}</button></td>`; };
      return html`<h3 class="sh">${per(pr)}</h3><div class="card scroll"><table class="tbl mtx"><thead><tr><th>النقطة</th>${PLS.filter((p) => plF === 'all' || p === plF).map((p) => html`<th>${PL[p]}</th>`)}</tr></thead>
        <tbody>${topics.map((tp) => html`<tr><td><b>${TP[tp][0]}</b></td>${PLS.filter((p) => plF === 'all' || p === plF).map((p) => cell(tp, p))}</tr>`)}</tbody></table>
        <div class="muted small" style="margin-top:8px">✔ تم · ◐ جزئي · ✖ لم يتم · ○ بلا ردّ · ✓ تحقق منه أحمد · 📎 مرفقات. اضغط أي خلية لتسجيل الإجابة.</div></div>`;
    };
    const periodsShown = per0 === 'all' ? pers : [per0];
    const todo = list.filter(isOpenRow).sort((a, b) => (late(b) ? 1 : 0) - (late(a) ? 1 : 0) || (a.due_date || '9').localeCompare(b.due_date || '9') || a.platform.localeCompare(b.platform));
    const rowT = (r) => html`<tr><td class="nw"><span class="chip">${PL[r.platform]}</span></td><td><b>${r.title}</b><div class="muted small">${per(r.period)}${r.ref_no ? ' · مرجع: ' + r.ref_no : ''}${r.email_ref ? ' · إيميل: ' + r.email_ref : ''}</div>${r.note ? html`<div class="dcm">${r.note}</div>` : ''}</td>
      <td class="nw">${chipA(r)}</td><td class="nw ${late(r) ? 'bad' : ''}">${dd(r.due_date)}${late(r) ? ' ⚠' : ''}</td><td class="nw">${files(r.id).length ? '📎 ' + files(r.id).length : '—'}</td>
      <td class="nw">${canAnswer() ? html`<button class="btn sm primary" data-act="trkAns" data-id="${r.id}">ردّ</button>` : html`<button class="btn sm" data-act="trkAns" data-id="${r.id}">عرض</button>`}</td></tr>`;
    const ver = mgr ? list.filter((r) => ['yes', 'partial'].includes(r.answer) && !r.verified) : [];
    const money = PLS.map((p) => { const L = list.filter((r) => r.platform === p && r.amount != null); return [p, L.reduce((a, r) => a + Number(r.amount || 0), 0), L.length]; }).filter((x) => x[2]);
    return html`<div class="phead"><div><h2>التتبع والمطابقة — الأسواق الإلكترونية</h2><p class="muted">هل أُرسل المخزون؟ هل رُفعت الفواتير والمردودات على نما؟ هل طابقت الأرصدة والأسعار والمخزون؟ كل إجابة تحمل رقمًا ودليلًا (فاتورة، إيميل، رابط، ملف).</p></div>
      <div class="acts">${mgr ? html`<button class="btn" data-act="trkAddModal">＋ نقطة جديدة</button>` : ''}</div></div>
      <div class="kgrid">${kc}</div>
      <div class="two">${platCards.slice(0, 2)}</div><div class="two">${platCards.slice(2)}${money.length ? html`<div class="card"><b>المبالغ المسجَّلة في الردود</b>${money.map((m) => html`<div class="muted small" style="margin-top:4px">${PL[m[0]]}: <b>${fmt(m[1])}</b> ر.س (${m[2]} بند)</div>`)}<div class="muted small" style="margin-top:6px">أرقام مُدخلة من المتابعة لا من نما؛ تُراجَع قبل الاعتماد [افتراض].</div></div>` : ''}</div>
      <div class="tmeta" style="margin:10px 0">${perTabs}<span class="muted">|</span>${plTabs}</div>
      ${periodsShown.map(matrixFor)}
      <h3 class="sh">ما ينتظر الإنجاز أو الإكمال (${todo.length})</h3>
      <div class="card scroll">${todo.length ? html`<table class="tbl"><thead><tr><th>المنصة</th><th>البند</th><th>الحالة</th><th>الموعد</th><th>مرفقات</th><th></th></tr></thead><tbody>${todo.map(rowT)}</tbody></table>` : U.empty('كل النقاط في هذا النطاق مكتملة.')}</div>
      ${mgr ? html`<h3 class="sh">بانتظار تحققك (${ver.length})</h3><div class="card scroll">${ver.length ? html`<table class="tbl"><thead><tr><th>المنصة</th><th>البند</th><th>الإجابة</th><th>الدليل</th><th></th></tr></thead><tbody>${ver.map((r) => html`<tr><td class="nw"><span class="chip">${PL[r.platform]}</span></td><td><b>${r.title}</b><div class="muted small">${per(r.period)} · ${r.answered_at ? 'ردّ ' + nm(r.answered_by) + ' ' + ago(r.answered_at) : ''}</div></td><td class="nw">${chipA(r)}<div class="muted small">${r.qty != null ? 'كمية ' + fmt(r.qty) : ''}${r.amount != null ? ' · مبلغ ' + fmt(r.amount) : ''}</div></td><td class="small">${r.ref_no || ''}${r.email_ref ? html`<div>✉ ${r.email_ref}</div>` : ''}${files(r.id).length ? html`<div>📎 ${files(r.id).length} ملف</div>` : ''}</td><td class="nw"><button class="btn sm primary" data-act="trkAns" data-id="${r.id}">مراجعة</button></td></tr>`)}</tbody></table>` : U.empty('لا ردود تنتظر التحقق.')}</div>` : ''}`;
  };

  A.trkPer = (el) => { S.trkPer = el.dataset.v; SM.render(); };
  A.trkPl = (el) => { S.trkPl = el.dataset.v; SM.render(); };

  A.trkAns = (el, _ev, draft) => {
    const r0 = rows().find((x) => x.id === el.dataset.id); if (!r0) return; const r = Object.assign({}, r0, draft || {}); const can = canAnswer(), mgr = isMgr(), F2 = files(r.id), dis = can ? '' : raw('disabled');
    openModal(PL[r.platform] + ' — ' + per(r.period), html`<form data-form="trkAns" data-id="${r.id}" class="fgrid">
      <div class="span2"><b>${r.title}</b><div class="muted small" style="margin-top:4px">${(TP[r.topic] || TP.other)[1]}</div>${r.answered_at ? html`<div class="muted small">آخر ردّ: ${nm(r.answered_by)} · ${ago(r.answered_at)}</div>` : ''}</div>
      <label>الإجابة<select name="answer" ${dis}><option value="">— اختر —</option>${Object.keys(ANS).map((k) => html`<option value="${k}" ${r.answer === k ? raw('selected') : ''}>${ANS[k][2]} ${ANS[k][0]}</option>`)}</select></label>
      <label>الكمية (قطع)<input name="qty" type="number" step="0.01" min="0" value="${r.qty == null ? '' : r.qty}" ${dis}></label>
      <label>المبلغ (ر.س)<input name="amount" type="number" step="0.01" value="${r.amount == null ? '' : r.amount}" ${dis}></label>
      <label>رقم الفاتورة / الشحنة / المرجع<input name="ref_no" maxlength="200" value="${r.ref_no || ''}" placeholder="SINV008735 أو SHP-1234" ${dis}></label>
      <label class="span2">الإيميل (الموضوع أو التاريخ أو من/إلى)<input name="email_ref" maxlength="300" value="${r.email_ref || ''}" placeholder="رد ترنديول 08/12 — عنوان المحضر" ${dis}></label>
      <label class="span2">رابط (نما / لوحة المنصة / ملف مشترك)<input name="link" maxlength="500" value="${r.link || ''}" placeholder="https://" ${dis}></label>
      <label class="span2">ملاحظة وما المتبقي<textarea name="note" rows="3" maxlength="2000" ${dis}>${r.note || ''}</textarea></label>
      <div class="span2"><b>المرفقات</b> <span class="muted small">(الحد 10 ميغابايت للملف)</span>
        <div class="atts" style="margin-top:6px">${F2.length ? F2.map((f) => html`<span class="chip"><button class="lnk" type="button" data-act="trkOpen" data-id="${f.id}">📎 ${f.file_name}</button>${(mgr || (f.uploaded_by === S.me.id && !r.verified)) ? html`<button class="lnk x2" type="button" data-act="trkDelFile" data-id="${f.id}" data-t="${r.id}" title="حذف">✕</button>` : ''}</span>`) : html`<span class="muted small">لا مرفقات بعد.</span>`}</div>
        ${can ? html`<label class="up">＋ إرفاق ملف<input type="file" multiple hidden data-change="trkUp" data-id="${r.id}"></label>` : ''}</div>
      ${r.verified ? html`<div class="span2 chip ok">✓ تحقق منه أحمد${r.verify_note ? ' — ' + r.verify_note : ''}. تعديل الإجابة يلغي التحقق.</div>` : ''}
      ${mgr ? html`<label class="span2">ملاحظة التحقق (اختياري)<input name="vnote" maxlength="1000" value="${r.verify_note || ''}"></label>` : ''}
      ${can && !r.answer ? '' : ''}
      <div class="span2 acts">${can ? html`<button class="btn primary">حفظ الإجابة</button>` : ''}${mgr && r.answer ? html`<button class="btn ${r.verified ? '' : 'primary'}" type="button" data-act="trkVerify" data-id="${r.id}" data-v="${r.verified ? '' : '1'}">${r.verified ? 'إلغاء التحقق' : '✓ تحقق وأعتمد'}</button>` : ''}
        ${mgr ? html`<button class="btn ghost" type="button" data-act="trkEditModal" data-id="${r.id}">تعديل العنوان/الموعد</button>` : ''}${S.role === 'owner' ? html`<button class="btn ghost danger" type="button" data-act="trkDel" data-id="${r.id}">حذف</button>` : ''}</div>
      <div class="span2 muted small">«تم» و«جزئي» تحتاجان دليلًا: رقم فاتورة أو إيميل أو رابط أو ملاحظة أو مرفقًا. «لم يتم» مقبولة مع سبب.</div></form>`, { wide: true });
  };
  F.trkAns = async (f) => {
    const id = f.dataset.id, num = (v) => (v === '' ? null : Number(v));
    const a = { answer: f.answer.value || null, qty: num(f.qty.value), amount: num(f.amount.value), ref_no: f.ref_no.value.trim(), email_ref: f.email_ref.value.trim(), link: f.link.value.trim(), note: f.note.value.trim() };
    if (!a.answer) { toast('اختر الإجابة أولًا.', 'err'); return; }
    closeModal(); await doRun(() => S.be.mpTrackAnswer(id, a), 'تم تسجيل الإجابة');
  };
  C.trkUp = async (el) => {
    const id = el.dataset.id, fl = Array.from(el.files), fm = el.closest('form'), draft = fm ? { answer: fm.answer.value || null, qty: fm.qty.value === '' ? null : fm.qty.value, amount: fm.amount.value === '' ? null : fm.amount.value, ref_no: fm.ref_no.value, email_ref: fm.email_ref.value, link: fm.link.value, note: fm.note.value } : null;
    for (const x of fl) await run(() => S.be.mpFileAdd(id, x), 'تم الرفع: ' + x.name);
    await refresh(); A.trkAns({ dataset: { id } }, null, draft);
  };
  A.trkOpen = async (el) => { const f = ((S.d && S.d.mpFiles) || []).find((x) => x.id === el.dataset.id); if (!f) return; const url = await run(() => S.be.mpFileUrl(f)); if (url) { const w = window.open(url, '_blank', 'noopener'); if (!w) location.href = url; } };
  A.trkDelFile = async (el) => { const f = ((S.d && S.d.mpFiles) || []).find((x) => x.id === el.dataset.id); if (!f) return; if (!confirm('حذف الملف ' + f.file_name + '؟')) return; await doRun(() => S.be.mpFileDelete(f), 'حُذف الملف'); A.trkAns({ dataset: { id: el.dataset.t } }); };
  A.trkVerify = async (el) => {
    const id = el.dataset.id, form = document.querySelector('form[data-form=trkAns]'), note = form && form.vnote ? form.vnote.value : '';
    closeModal(); await doRun(() => S.be.mpTrackVerify(id, !!el.dataset.v, note), el.dataset.v ? 'تم التحقق' : 'أُلغي التحقق');
  };
  A.trkDel = async (el) => { if (!confirm('حذف هذه النقطة مع مرفقاتها نهائيًا؟')) return; closeModal(); await doRun(() => S.be.mpTrackDelete(el.dataset.id), 'حُذفت النقطة'); };
  A.trkEditModal = (el) => {
    const r = rows().find((x) => x.id === el.dataset.id); if (!r) return;
    openModal('تعديل النقطة', html`<form data-form="trkEdit" data-id="${r.id}" class="fgrid1"><label>العنوان<input name="title" required minlength="3" maxlength="300" value="${r.title}"></label><label>الموعد<input name="due" type="date" value="${r.due_date || ''}"></label><div><button class="btn primary">حفظ</button></div></form>`);
  };
  F.trkEdit = async (f) => { const id = f.dataset.id; closeModal(); await doRun(() => S.be.mpTrackEdit(id, { title: f.title.value.trim(), due_date: f.due.value || null }), 'تم الحفظ'); };
  A.trkAddModal = () => {
    openModal('نقطة تتبع جديدة', html`<form data-form="trkAdd" class="fgrid"><label>المنصة<select name="platform">${PLS.map((p) => html`<option value="${p}">${PL[p]}</option>`)}</select></label>
      <label>الشهر<input name="period" required pattern="[0-9]{4}-[0-9]{2}" value="${(S.trkPer && S.trkPer !== 'all') ? S.trkPer : '2026-12'}" placeholder="2026-12"></label>
      <label class="span2">العنوان<input name="title" required minlength="3" maxlength="300" placeholder="مثال: شحنة نون الإضافية قبل العرض" autofocus></label>
      <label>الموعد<input name="due" type="date"></label><div class="span2"><button class="btn primary">إضافة</button></div></form>`);
  };
  F.trkAdd = async (f) => { const row = { platform: f.platform.value, topic: 'other', period: f.period.value.trim(), title: f.title.value.trim(), due_date: f.due.value || null }; closeModal(); await doRun(() => S.be.mpTrackAdd(row), 'أُضيفت النقطة'); };
})(window);
