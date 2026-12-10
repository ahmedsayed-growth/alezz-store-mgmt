/* UI pages: every page is a function returning html`` (auto-escaped) */
(function (G) {
  const SM = G.SM, S = SM.S, K = G.KPI, U = SM.u;
  const { html, raw, esc, STATUS, PRIO, EV, CATS, dur, ago, dtShort, dayLabel, pct, sclass, nm, emps, staff, isMgr, setting, startOf } = U;
  const P = SM.pages;
  const T0 = () => K.todayStr();
  const avg = (a) => (a.length ? K.round1(a.reduce((x, y) => x + y, 0) / a.length) : null);

  /* ---------- small components ---------- */
  const statusChip = (t) => { const s = STATUS[t.status] || [t.status, '']; return html`<span class="st ${s[1]}">${s[0]}</span>`; };
  const prioChip = (t) => (t.priority && t.priority !== 'normal' ? html`<span class="pr ${PRIO[t.priority][1]}">${PRIO[t.priority][0]}</span>` : '');
  function ring(score, size = 64, label) {
    const r = size / 2 - 6, c = 2 * Math.PI * r, v = score == null ? 0 : Math.min(100, score), col = score == null ? '#bbb' : score >= 90 ? '#24733a' : score >= 70 ? '#b08c35' : '#a52b2b';
    return html`<svg width="${size}" height="${size}" viewBox="0 0 ${size} ${size}" class="ring"><circle cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="#eee7d6" stroke-width="6"/><circle cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="${col}" stroke-width="6" stroke-linecap="round" stroke-dasharray="${c}" stroke-dashoffset="${c * (1 - v / 100)}" transform="rotate(-90 ${size / 2} ${size / 2})"/><text x="50%" y="52%" text-anchor="middle" dominant-baseline="middle" font-size="${size / 3.4}" font-weight="700" fill="${col}">${score == null ? '—' : Math.round(score)}</text></svg>`;
  }
  function lineChart(series, labels, o = {}) {
    const W = 640, H = o.h || 190, pl = 40, pr = 26, pt = 12, pb = 26, n = labels.length; if (!n) return html`<div class="muted">لا بيانات بعد</div>`;
    const x = (i) => pl + (n === 1 ? (W - pl - pr) / 2 : (i * (W - pl - pr)) / (n - 1)), y = (v) => pt + (1 - v / 100) * (H - pt - pb);
    const cols = ['#b08c35', '#2b6cb0', '#24733a', '#a52b2b', '#7b4fa0', '#555'];
    const grid = [0, 50, 70, 90, 100].map((g) => html`<line x1="${pl}" x2="${W - pr}" y1="${y(g)}" y2="${y(g)}" stroke="${g === (o.target || 90) ? '#24733a55' : '#eee7d6'}" stroke-dasharray="${g === (o.target || 90) ? '4 3' : ''}"/><text x="${pl - 6}" y="${y(g) + 4}" text-anchor="end" font-size="10" fill="#8a8272">${g}</text>`);
    const lines = series.map((s, si) => { let d = '', pen = false; s.data.forEach((v, i) => { if (v == null) { pen = false; return; } d += (pen ? 'L' : 'M') + x(i).toFixed(1) + ' ' + y(v).toFixed(1); pen = true; }); const dots = s.data.map((v, i) => (v == null ? '' : html`<circle cx="${x(i)}" cy="${y(v)}" r="3" fill="${cols[si % 6]}"><title>${s.name}: ${v}%</title></circle>`)); return html`<path d="${d}" fill="none" stroke="${cols[si % 6]}" stroke-width="2.2"/>${dots}`; });
    const step = Math.ceil(n / 8); const xl = labels.map((l, i) => (i % step === 0 || i === n - 1 ? html`<text x="${x(i)}" y="${H - 8}" text-anchor="middle" font-size="10" fill="#8a8272">${l}</text>` : ''));
    const leg = series.length > 1 ? html`<div class="legend">${series.map((s, i) => html`<span><i style="background:${cols[i % 6]}"></i>${s.name}</span>`)}</div>` : '';
    return html`<svg viewBox="0 0 ${W} ${H}" class="chart" role="img">${grid}${lines}${xl}</svg>${leg}`;
  }
  const spark = (vals) => { const v = vals.filter((x) => x != null); if (v.length < 2) return html`<span class="muted">—</span>`; const W = 90, H = 24; const pts = vals.map((x, i) => (x == null ? null : [(i * W) / (vals.length - 1), H - (x / 100) * H])).filter(Boolean); return html`<svg width="${W}" height="${H}" class="spark"><polyline fill="none" stroke="#b08c35" stroke-width="1.8" points="${pts.map((p) => p.map((q) => q.toFixed(1)).join(',')).join(' ')}"/></svg>`; };
  const bar = (label, v, max, cls) => html`<div class="barrow"><span class="bl">${label}</span><span class="bt"><i class="${cls || ''}" style="width:${max ? Math.min(100, (v / max) * 100) : 0}%"></i></span><b>${v}</b></div>`;
  const empty = (txt) => html`<div class="empty">${txt}</div>`;
  const kcard = (label, value, sub, o = {}) => html`<div class="kcard ${o.cls || ''}" ${o.act ? raw(`data-act="${o.act}" style="cursor:pointer"`) : ''}><div class="kl">${label}</div><div class="kv">${value}</div><div class="ks">${sub || ''}</div></div>`;
  Object.assign(U, { statusChip, ring, lineChart, spark, bar, empty, kcard, prioChip });

  /* ---------- task components ---------- */
  function nextPenalty(t) { if (S.me && S.me.scored === false) return 0; const st = S.d.settings; if (t.due_date && t.due_date > T0()) return 0; if (t.status === 'blocked' && !st.penalize_blocked) return 0; return K.num(st.rollover_penalty_pct, 3) * (st.rollover_escalate ? Math.min(t.rollover_count + 1, 3) : 1); }
  function trow(t, mode) {
    const mine = t.assignee === S.me.id, since = t.status === 'in_progress' ? startOf(t) : null; const atts = (S.attByTask[t.id] || []);
    let act = '';
    if (mode === 'emp' && mine) {
      if (t.status === 'open' || t.status === 'returned') act = html`<button class="btn sm primary" data-act="startTask" data-id="${t.id}">▶ بدء</button><button class="btn sm" data-act="submitModal" data-id="${t.id}">${t.needs_review ? '✓ تسليم' : '✓ إنهاء'}</button><button class="btn sm ghost" data-act="blockModal" data-id="${t.id}" title="تعطيل بسبب خارجي">⛔</button>`;
      else if (t.status === 'in_progress') act = html`<span class="timer" data-since="${since || ''}">00:00:00</span><button class="btn sm" data-act="pauseTask" data-id="${t.id}">⏸ إيقاف</button><button class="btn sm primary" data-act="submitModal" data-id="${t.id}">${t.needs_review ? '✓ تسليم' : '✓ إنهاء'}</button><button class="btn sm ghost" data-act="blockModal" data-id="${t.id}">⛔</button>`;
      else if (t.status === 'blocked') act = html`<button class="btn sm" data-act="unblockTask" data-id="${t.id}">↺ رفع التعطيل</button>`;
    } else if (mode === 'mgr') {
      if (t.status === 'submitted') act = html`<button class="btn sm primary" data-act="approve" data-id="${t.id}">✓ اعتماد</button><button class="btn sm" data-act="returnModal" data-id="${t.id}">↩ إرجاع</button>`;
      else if (t.status === 'in_progress') act = html`<span class="timer" data-since="${since || ''}">00:00:00</span>`;
    }
    const pen = ['open', 'in_progress', 'returned'].includes(t.status) && mode === 'emp' ? nextPenalty(t) : 0;
    return html`<div class="trow ${t.rollover_count ? 'rolled' : ''} ${t.status}" data-act="openTask" data-id="${t.id}">
      <div class="tmain"><div class="ttitle">${t.rollover_count ? html`<span class="rb" title="عدد مرات الترحيل">🔁 ×${t.rollover_count}</span>` : ''}${t.title}</div>
        <div class="tmeta">${statusChip(t)}${prioChip(t)}<span class="chip">${t.category}</span>${t.kind === 'request' ? html`<span class="chip req">طلب من ${nm(t.requested_by)}</span>` : ''}${mode === 'mgr' ? html`<span class="chip who">👤 ${nm(t.assignee)}</span>` : ''}${t.due_time ? html`<span class="chip">⏰ ${t.due_time.slice(0, 5)}</span>` : ''}${t.est_minutes ? html`<span class="chip">~${dur(t.est_minutes)}</span>` : ''}${atts.length ? html`<span class="chip">📎 ${atts.length}</span>` : ''}${t.status === 'blocked' && t.block_reason ? html`<span class="chip warnc">سبب: ${t.block_reason}</span>` : ''}${t.status === 'returned' && t.review_note ? html`<span class="chip warnc">ملاحظة: ${t.review_note}</span>` : ''}${t.status === 'submitted' ? html`<span class="chip">سُلّمت ${ago(t.submitted_at)}</span>` : ''}${pen ? html`<span class="chip pen" title="الخصم المتوقع إن لم تُغلق اليوم">⚠ −${K.round1(pen)}٪ إن رُحّلت</span>` : ''}</div></div>
      <div class="tact">${act}</div></div>`;
  }
  U.trow = trow;
  const group = (title, list, mode, cls) => (list.length ? html`<div class="grp ${cls || ''}"><h4>${title} <span class="cnt">${list.length}</span></h4>${list.map((t) => trow(t, mode))}</div>` : '');
  U.group = group;
  const order = (a, b) => (b.rollover_count - a.rollover_count) || ((a.due_time || '99') < (b.due_time || '99') ? -1 : 1);
  const doneToday = (t) => K.dayOf(t.done_at) === T0() || K.dayOf(t.closed_at) === T0();
  Object.assign(U, { order, doneToday });

  /* ---------- employee: my day ---------- */
  P.myday = () => {
    const me = S.me.id, T = T0(), mine = S.d.tasks.filter((t) => t.assignee === me);
    const sc = K.dayScore(me, T, S.d.tasks, S.d.events);
    const todo = mine.filter((t) => ['open', 'returned'].includes(t.status)).sort(order), act = mine.filter((t) => t.status === 'in_progress'), blk = mine.filter((t) => t.status === 'blocked'), sub = mine.filter((t) => t.status === 'submitted'), done = mine.filter((t) => ['closed'].includes(t.status) && doneToday(t));
    const lastCI = S.d.events.filter((e) => e.user_id === me && ['checkin', 'checkout'].includes(e.kind) && e.day === T).sort((a, b) => new Date(b.at) - new Date(a.at))[0];
    const checked = lastCI && lastCI.kind === 'checkin';
    const risk = [...todo, ...act].reduce((a, t) => a + nextPenalty(t), 0);
    const off = K.isOff(T, U.off());
    return html`<div class="phead"><div><h2>يومي — ${dayLabel(T)}</h2><p class="muted">كل مهمة تبدأها وتنهيها تُسجَّل بوقتها. ما لا يُغلق اليوم يُرحَّل ويُحتسب عليك.</p></div>
      <div class="phact">${checked ? html`<span class="pill ok">حاضر منذ ${K.timeOf(lastCI.at)}</span><button class="btn" data-act="checkout">🔴 تسجيل انصراف</button>` : html`<button class="btn primary" data-act="checkin">🟢 تسجيل حضور</button>`}</div></div>
      ${off ? html`<div class="note">اليوم إجازة أسبوعية — لا تُحسب مهام اليوم.</div>` : ''}
      <div class="kgrid"><div class="kcard ring-card">${ring(sc.score, 86)}<div><div class="kl">أدائي اليوم</div><div class="ks">${sc.planned ? `أنجزت ${sc.done} من ${sc.planned} (وزن المهام)` : 'لا مهام اليوم'}${sc.deduct ? ` · خصم ${sc.deduct}٪` : ''}</div></div></div>
        ${kcard('مهام متبقية', todo.length + act.length, blk.length ? `${blk.length} معطّلة` : '')}
        ${kcard('بانتظار مراجعة أحمد', sub.length, sub.length ? 'لا تُحتسب عليك' : '—')}
        ${kcard('أُغلقت اليوم', done.length, '')}</div>
      ${risk > 0 ? html`<div class="note warn">⚠ إن بقيت مهامك الحالية مفتوحة آخر اليوم فسيُخصم منك نحو <b>${K.round1(risk)}</b> نقطة أداء (ترحيل). ابدأ بالمهام المرحَّلة أولًا.</div>` : ''}
      ${group('قيد التنفيذ الآن', act, 'emp', 'g-act')}${group('المطلوب اليوم', todo, 'emp')}${group('معطّلة (سبب خارجي)', blk, 'emp')}${group('بانتظار مراجعة أحمد', sub, 'emp')}${group('أُغلقت اليوم', done, 'emp', 'g-done')}
      ${!mine.length ? empty('لا توجد مهام لك اليوم. ستظهر هنا مهامك اليومية وأي طلب يُرسله لك أحمد.') : ''}`;
  };
  P.myreq = () => {
    const me = S.me.id, f = S.f.req.tab || 'active'; const all = S.d.tasks.filter((t) => t.assignee === me && t.kind === 'request');
    const L = f === 'active' ? all.filter((t) => ['open', 'in_progress', 'blocked', 'returned'].includes(t.status)) : f === 'sub' ? all.filter((t) => t.status === 'submitted') : all.filter((t) => ['closed', 'cancelled'].includes(t.status));
    return html`<div class="phead"><h2>طلباتي من أحمد</h2></div><div class="tabs">${[['active', 'مفتوحة'], ['sub', 'بانتظار المراجعة'], ['done', 'مغلقة']].map((x) => html`<button class="${f === x[0] ? 'on' : ''}" data-act="reqTab" data-v="${x[0]}">${x[1]}</button>`)}</div>
      ${L.length ? L.sort((a, b) => b.created_at.localeCompare(a.created_at)).map((t) => trow(t, 'emp')) : empty('لا توجد طلبات هنا.')}`;
  };
  P.eod = () => {
    const me = S.me.id, T = T0(), mine = S.d.tasks.filter((t) => t.assignee === me);
    const closed = mine.filter((t) => t.status === 'closed' && doneToday(t)), sub = mine.filter((t) => t.status === 'submitted'), open = mine.filter((t) => ['open', 'in_progress', 'returned'].includes(t.status)), blk = mine.filter((t) => t.status === 'blocked');
    const sent = S.d.events.find((e) => e.user_id === me && e.kind === 'eod' && e.day === T);
    const risk = open.reduce((a, t) => a + nextPenalty(t), 0);
    return html`<div class="phead"><h2>تقرير نهاية اليوم</h2></div>${sent ? html`<div class="note ok">أُرسل تقرير اليوم الساعة ${K.timeOf(sent.at)}.</div>` : ''}
      <div class="card"><h4>ملخص اليوم (يُولَّد تلقائيًا)</h4>
        <ul class="plain"><li>✅ أُغلقت: <b>${closed.length}</b> ${closed.length ? '— ' + closed.map((t) => t.title).join(' · ') : ''}</li><li>📤 سُلّمت للمراجعة: <b>${sub.length}</b></li><li>⛔ معطّلة: <b>${blk.length}</b> ${blk.length ? '— ' + blk.map((t) => `${t.title} (${t.block_reason || ''})`).join(' · ') : ''}</li><li>🔁 ستُرحَّل لغدٍ: <b>${open.length}</b>${open.length ? html` <span class="pen">— خصم متوقع ≈ ${K.round1(risk)} نقطة</span>` : ''}</li></ul>
        ${open.length ? html`<div class="note warn">هذه المهام ما زالت مفتوحة: ${open.map((t) => t.title).join(' · ')}. أغلقها قبل نهاية الدوام أو اكتب سببًا واضحًا أدناه.</div>` : ''}
        <form data-form="eod" class="fgrid1"><label>ملاحظات اليوم / المعوّقات / خطة الغد<textarea name="note" rows="4" placeholder="مثال: تعطّل إغلاق نما بسبب غياب شيت المطابقة؛ غدًا أبدأ بـ…" required></textarea></label><button class="btn primary">إرسال التقرير لأحمد وتسجيل الانصراف</button></form></div>`;
  };
  P.mykpi = () => P.kpi(); P.mylog = () => P.tl();

  /* ---------- manager: dashboard ---------- */
  function liveState(p) {
    const T = T0(), now = Date.now(), pr = S.presence[p.id], tasks = S.d.tasks.filter((t) => t.assignee === p.id);
    const cur = tasks.find((t) => t.status === 'in_progress');
    const lastEv = S.d.events.filter((e) => e.user_id === p.id && e.day === T).sort((a, b) => new Date(b.at) - new Date(a.at))[0];
    const last = Math.max(pr ? new Date(pr.last_seen) : 0, lastEv ? new Date(lastEv.at) : 0);
    const online = pr && now - new Date(pr.last_seen) < 3 * 60000, openN = tasks.filter((t) => ['open', 'in_progress', 'returned'].includes(t.status)).length;
    const hhmm = (s) => +s.slice(0, 2) * 60 + +s.slice(3, 5), cur_m = +K.timeOf(now).slice(0, 2) * 60 + +K.timeOf(now).slice(3, 5);
    const inHours = !K.isOff(T, U.off()) && cur_m >= hhmm(setting('work_start', '09:00')) && cur_m <= hhmm(setting('work_end', '18:00'));
    const idleMin = last ? Math.round((now - last) / 60000) : null;
    const idle = inHours && openN > 0 && !cur && (idleMin === null || idleMin > K.num(setting('idle_alert_minutes', 45), 45));
    const ci = S.d.events.some((e) => e.user_id === p.id && e.day === T && e.kind === 'checkin');
    const noCheckin = inHours && !ci && cur_m > hhmm(setting('work_start', '09:00')) + 30 && !lastEv;
    return { cur, last, online, idle, idleMin, openN, inHours, ci, noCheckin };
  }
  P.dash = () => {
    const T = T0(), E = emps(), now = Date.now();
    const rows = E.map((p) => ({ p, s: K.dayScore(p.id, T, S.d.tasks, S.d.events), l: liveState(p) }));
    const scored = rows.filter((r) => r.s.score != null), teamAvg = avg(scored.map((r) => r.s.score));
    const planned = rows.reduce((a, r) => a + r.s.planned, 0), done = rows.reduce((a, r) => a + r.s.done, 0);
    const subm = S.d.tasks.filter((t) => t.status === 'submitted').sort((a, b) => a.submitted_at.localeCompare(b.submitted_at));
    const hits = S.d.events.filter((e) => e.kind === 'rollover' && K.num(e.points) < 0 && K.dayOf(e.at) === T);
    const blk = S.d.tasks.filter((t) => t.status === 'blocked');
    const rw = K.reviewWait(S.d.tasks, new Date().toISOString());
    const days = K.workingDays(K.addDays(T, -20), T, U.off()).slice(-14);
    const tr = days.map((d) => avg(E.map((p) => K.dayScore(p.id, d, S.d.tasks, S.d.events).score).filter((x) => x != null)));
    const target = K.num(setting('target_score', 90), 90);
    const alerts = [];
    rows.forEach((r) => { if (r.l.idle) alerts.push(['warn', `${nm(r.p.id)}: لا نشاط مسجَّل منذ ${r.l.idleMin == null ? 'بداية اليوم' : dur(r.l.idleMin)} وعنده ${r.l.openN} مهام مفتوحة`]); if (r.l.noCheckin) alerts.push(['warn', `${nm(r.p.id)}: لم يسجّل حضورًا ولا نشاطًا حتى الآن`]); });
    if (subm.length && now - new Date(subm[0].submitted_at) > 24 * 3600000) alerts.push(['err', `${subm.length} مهام تنتظر مراجعتك — أقدمها منذ ${dur((now - new Date(subm[0].submitted_at)) / 60000)} (تأخر المراجعة يعطّل الفريق)`]);
    blk.forEach((t) => alerts.push(['info', `معطّلة: «${t.title}» (${nm(t.assignee)}) — ${t.block_reason || ''}`]));
    S.d.tasks.filter((t) => ['open', 'in_progress', 'returned'].includes(t.status) && t.rollover_count >= 2).forEach((t) => alerts.push(['err', `مرحَّلة ${t.rollover_count} مرات: «${t.title}» (${nm(t.assignee)})`]));
    const cats = {}; S.d.tasks.filter((t) => K.dayOf(t.created_at) === T || ['open', 'in_progress', 'blocked', 'returned', 'submitted'].includes(t.status) || doneToday(t)).forEach((t) => { const c = (cats[t.category] = cats[t.category] || { o: 0, d: 0 }); if (['closed', 'submitted'].includes(t.status)) c.d++; else if (t.status !== 'cancelled') c.o++; });
    const cmax = Math.max(1, ...Object.values(cats).map((c) => c.o + c.d));
    return html`<div class="phead"><div><h2>لوحة القيادة — ${dayLabel(T)}</h2><p class="muted">مراقبة مباشرة لأداء إدارة المتجر الإلكتروني. تُحدَّث تلقائيًا.</p></div>${isMgr() ? html`<div class="phact"><button class="btn primary" data-act="newReq">➕ طلب جديد</button></div>` : ''}</div>
      <div class="kgrid">${kcard('أداء الفريق اليوم', teamAvg == null ? '—' : teamAvg + '%', `الهدف ${target}%`, { cls: sclass(teamAvg) })}${kcard('المنجز / المخطط', `${done} / ${planned}`, 'بوزن المهام')}${kcard('بانتظار مراجعتك', subm.length, subm.length ? 'أقدمها ' + ago(subm[0].submitted_at) : 'لا شيء', { act: 'toReview', cls: subm.length ? 'hot' : '' })}${kcard('ترحيلات اليوم', hits.length, hits.length ? `خصم ${K.round1(hits.reduce((a, e) => a - e.points, 0))} نقطة` : 'لا ترحيلات', { act: 'toRoll', cls: hits.length ? 'warnk' : '' })}${kcard('معطّلة', blk.length, blk.length ? 'تحتاج قرارًا منك' : '—')}${kcard('متوسط انتظار مراجعتك', rw.avgHours == null ? '—' : dur(rw.avgHours * 60), 'مؤشر أدائك أنت')}</div>
      <h3 class="sh">الفريق الآن</h3><div class="team">${rows.map((r) => html`<div class="tcard ${r.l.idle ? 'idle' : ''}"><div class="th"><div class="avatar sm">${nm(r.p.id).slice(0, 1)}</div><div><b>${nm(r.p.id)}</b><small>${r.p.job_title || ''}</small></div><span class="dot ${r.l.online ? 'on' : r.l.idle ? 'idl' : ''}" title="${r.l.online ? 'متصل' : 'غير متصل'}"></span><div class="rg">${ring(r.s.score, 54)}</div></div>
        <div class="tb">${r.l.cur ? html`<div class="curt">▶ <b>${r.l.cur.title}</b><span class="timer" data-since="${startOf(r.l.cur) || ''}">00:00:00</span></div>` : html`<div class="muted">${r.l.idle ? '⚠ لا نشاط منذ ' + (r.l.idleMin == null ? 'بداية اليوم' : dur(r.l.idleMin)) : r.l.online ? 'متصل — لا مهمة نشطة' : 'غير متصل'}</div>`}
        <div class="mini"><span>أنجز ${r.s.done}/${r.s.planned}</span><span>🔁 ${r.s.rollovers}</span><span>آخر نشاط ${r.l.last ? ago(r.l.last) : '—'}</span></div></div>
        <div class="tf"><button class="btn sm" data-act="newReq" data-who="${r.p.id}">➕ طلب</button><button class="btn sm ghost" data-act="toTL" data-who="${r.p.id}">السجل</button></div></div>`)}</div>
      <div class="two"><div class="card"><h4>تنبيهات</h4>${alerts.length ? html`<ul class="alerts">${alerts.map((a) => html`<li class="${a[0]}">${a[1]}</li>`)}</ul>` : html`<div class="muted">لا تنبيهات الآن 👌</div>`}</div>
        <div class="card"><h4>أداء الفريق — آخر ${days.length} يوم عمل</h4>${lineChart([{ name: 'متوسط الفريق', data: tr }], days.map((d) => d.slice(8) + '/' + d.slice(5, 7)), { target })}</div></div>
      <div class="card"><h4>حجم العمل حسب التصنيف (اليوم)</h4>${Object.keys(cats).length ? Object.entries(cats).sort((a, b) => b[1].o + b[1].d - (a[1].o + a[1].d)).map(([c, v]) => bar(c + ` (منجز ${v.d} / متبقي ${v.o})`, v.o + v.d, cmax)) : empty('لا بيانات')}</div>`;
  };

  /* ---------- manager: today board ---------- */
  P.board = () => {
    const E = staff(), T = T0();
    return html`<div class="phead"><h2>مهام اليوم — لكل شخص</h2>${isMgr() ? html`<div class="phact"><button class="btn primary" data-act="newReq">➕ طلب جديد</button></div>` : ''}</div>
      ${E.map((p) => { const mine = S.d.tasks.filter((t) => t.assignee === p.id && (['open', 'in_progress', 'blocked', 'submitted', 'returned'].includes(t.status) || doneToday(t))).sort(order); const s = K.dayScore(p.id, T, S.d.tasks, S.d.events);
        return html`<div class="card pcard"><div class="ph"><div class="avatar sm">${nm(p.id).slice(0, 1)}</div><div><b>${nm(p.id)}</b> <small class="muted">${p.job_title || ''}</small></div><div class="grow"></div>${ring(s.score, 46)}<div class="mini"><span>${s.done}/${s.planned}</span><span>🔁 ${s.rollovers}</span></div>${isMgr() ? html`<button class="btn sm" data-act="newReq" data-who="${p.id}">➕ طلب</button>` : ''}</div>${mine.length ? mine.map((t) => trow(t, 'mgr')) : empty('لا مهام')}</div>`; })}`;
  };

  /* ---------- requests list ---------- */
  P.req = () => {
    const f = S.f.req, T = T0(); let L = S.d.tasks.filter((t) => t.kind === 'request');
    if (f.who) L = L.filter((t) => t.assignee === f.who); if (f.st === 'active') L = L.filter((t) => ['open', 'in_progress', 'blocked', 'returned'].includes(t.status)); else if (f.st) L = L.filter((t) => t.status === f.st);
    if (f.cat) L = L.filter((t) => t.category === f.cat); if (f.q) L = L.filter((t) => (t.title + t.description).includes(f.q));
    L = L.sort((a, b) => b.created_at.localeCompare(a.created_at));
    return html`<div class="phead"><h2>الطلبات</h2>${isMgr() ? html`<div class="phact"><button class="btn primary" data-act="newReq">➕ طلب جديد</button></div>` : ''}</div>
      <div class="filters"><select id="fWho" data-change="fReq" data-k="who"><option value="">كل الأشخاص</option>${staff().map((p) => html`<option value="${p.id}" ${f.who === p.id ? raw('selected') : ''}>${p.full_name}</option>`)}</select>
      <select id="fSt" data-change="fReq" data-k="st"><option value="">كل الحالات</option><option value="active" ${f.st === 'active' ? raw('selected') : ''}>مفتوحة (نشطة)</option>${Object.entries(STATUS).map(([k, v]) => html`<option value="${k}" ${f.st === k ? raw('selected') : ''}>${v[0]}</option>`)}</select>
      <select id="fCat" data-change="fReq" data-k="cat"><option value="">كل التصنيفات</option>${CATS.map((c) => html`<option ${f.cat === c ? raw('selected') : ''}>${c}</option>`)}</select><input id="fQ" data-input="fReqQ" placeholder="بحث…" value="${f.q || ''}"><span class="muted">${L.length} طلب</span></div>
      ${L.length ? L.slice(0, 200).map((t) => trow(t, 'mgr')) : empty('لا توجد طلبات مطابقة.')}`;
  };

  /* ---------- review queue ---------- */
  P.review = () => {
    const subm = S.d.tasks.filter((t) => t.status === 'submitted').sort((a, b) => a.submitted_at.localeCompare(b.submitted_at));
    const recent = S.d.tasks.filter((t) => t.status === 'closed' && t.needs_review).sort((a, b) => (b.closed_at || '').localeCompare(a.closed_at || '')).slice(0, 8);
    const rw = K.reviewWait(S.d.tasks, new Date().toISOString());
    return html`<div class="phead"><div><h2>المراجعة والاعتماد</h2><p class="muted">كل ما أنهاه الفريق ويحتاج اعتمادك قبل الإغلاق. متوسط انتظار المراجعة عندك: <b>${rw.avgHours == null ? '—' : dur(rw.avgHours * 60)}</b>.</p></div></div>
      ${subm.length ? subm.map((t) => { const atts = (S.attByTask[t.id] || []).filter((a) => a.kind === 'output'); return html`<div class="card rv"><div class="rvh"><div><b>${t.title}</b><div class="tmeta"><span class="chip who">👤 ${nm(t.assignee)}</span><span class="chip">${t.category}</span><span class="chip">سُلّمت ${ago(t.submitted_at)}</span>${t.rollover_count ? html`<span class="chip pen">🔁 ×${t.rollover_count}</span>` : ''}${t.return_count ? html`<span class="chip">أُعيدت ${t.return_count}×</span>` : ''}</div></div><div class="rvact"><button class="btn primary" data-act="approve" data-id="${t.id}">✓ اعتماد وإغلاق</button><button class="btn" data-act="returnModal" data-id="${t.id}">↩ إرجاع للتعديل</button><button class="btn ghost" data-act="openTask" data-id="${t.id}">تفاصيل</button></div></div>
        <div class="out"><b>المُخرَج:</b> ${t.output_text ? html`<div class="pre">${t.output_text}</div>` : '—'}${t.output_link ? html`<div><b>الرابط:</b> <a href="${/^https?:/.test(t.output_link) ? t.output_link : '#'}" target="_blank" rel="noopener noreferrer">${t.output_link}</a></div>` : ''}${atts.length ? html`<div class="atts">${atts.map((a) => html`<button class="chip att" data-act="openAtt" data-id="${a.id}">📎 ${a.file_name}</button>`)}</div>` : ''}</div></div>`; }) : empty('لا شيء بانتظار مراجعتك ✅')}
      ${recent.length ? html`<h3 class="sh">أُغلقت مؤخرًا</h3>${recent.map((t) => trow(t, 'mgr'))}` : ''}`;
  };

  /* ---------- rollovers ---------- */
  P.roll = () => {
    const T = T0(), from = K.addDays(T, -14), st = S.d.settings;
    const evs = S.d.events.filter((e) => e.kind === 'rollover' && e.day >= from).sort((a, b) => b.id - a.id);
    const hitsBy = {}; evs.filter((e) => K.num(e.points) < 0).forEach((e) => { const h = (hitsBy[e.subject_id] = hitsBy[e.subject_id] || { n: 0, p: 0 }); h.n++; h.p += -e.points; });
    const cur = S.d.tasks.filter((t) => t.rollover_count > 0 && ['open', 'in_progress', 'blocked', 'returned'].includes(t.status)).sort((a, b) => b.rollover_count - a.rollover_count);
    return html`<div class="phead"><div><h2>المرحَّلات ومؤشر الترحيل</h2><p class="muted">كل مهمة لا تُغلق في يومها تنتقل لليوم التالي وتُسجَّل «ضربة KPI» على صاحبها.</p></div></div>
      <div class="card rule"><h4>قاعدة الخصم المعمول بها</h4><ul class="plain"><li>الخصم الأساسي: <b>${st.rollover_penalty_pct}</b> نقطة أداء عن كل ترحيل ${st.rollover_escalate ? '— ويتضاعف لنفس المهمة (×1، ×2، ×3 كحد أقصى)' : ''}.</li><li>لا خصم على: المهام بانتظار مراجعتك، المعطّلة بسبب خارجي${st.penalize_blocked ? ' (مفعّل الخصم عليها حاليًا)' : ''}، والمهام التي موعدها لم يحن.</li><li>الإرجاع للتعديل بعد المراجعة: ${st.rework_penalty_pct} نقطة.</li></ul><small class="muted">تُعدَّل القيم من الإعدادات (قرار أحمد). لا خصم قبل «تاريخ بدء احتساب النقاط»، ولا على مهمة معترَض عليها قبل قرارك، ولا على الحسابات الخارجية.</small></div>
      <div class="two"><div class="card"><h4>ضربات الترحيل آخر 14 يومًا</h4>${Object.keys(hitsBy).length ? Object.entries(hitsBy).sort((a, b) => b[1].p - a[1].p).map(([u, h]) => bar(`${nm(u)} — خصم ${K.round1(h.p)} نقطة`, h.n, Math.max(...Object.values(hitsBy).map((x) => x.n)), 'bad')) : empty('لا ضربات 👌')}</div>
        <div class="card"><h4>مهام مرحَّلة حاليًا (${cur.length})</h4>${cur.length ? cur.slice(0, 12).map((t) => trow(t, 'mgr')) : empty('لا مهام مرحَّلة')}</div></div>
      <div class="card"><h4>السجل التفصيلي</h4><table class="tbl"><thead><tr><th>اليوم</th><th>الشخص</th><th>المهمة</th><th>الخصم</th><th>السبب</th></tr></thead><tbody>${evs.slice(0, 80).map((e) => html`<tr><td>${dayLabel(e.day)}</td><td>${nm(e.subject_id)}</td><td>${S.tm[e.task_id] ? S.tm[e.task_id].title : '—'}</td><td class="${e.points < 0 ? 'neg' : ''}">${e.points < 0 ? K.round1(e.points) : '0'}</td><td>${e.note}</td></tr>`)}</tbody></table>${!evs.length ? empty('لا سجل') : ''}</div>`;
  };

  /* ---------- KPIs ---------- */
  function rangeOf() { const r = S.f.kpi.range || '14', T = T0(); if (r === 'custom') return [S.f.kpi.from || K.addDays(T, -13), S.f.kpi.to || T]; if (r === '1') return [T, T]; return [K.addDays(T, -(+r - 1)), T]; }
  U.kpiRows = () => { const [from, to] = rangeOf(); const people = S.role === 'employee' ? [S.me] : emps(); return people.map((p) => ({ p, s: K.summary(p.id, from, to, S.ctx) })); };
  P.kpi = () => {
    const [from, to] = rangeOf(), rows = U.kpiRows(), r = S.f.kpi.range || '14'; const target = K.num(setting('target_score', 90), 90);
    const days = K.workingDays(from, to, U.off());
    const series = rows.map((x) => ({ name: nm(x.p.id), data: days.map((d) => K.dayScore(x.p.id, d, S.d.tasks, S.d.events).score) }));
    const all = rows.map((x) => x.s.avgScore).filter((v) => v != null);
    const rw = K.reviewWait(S.d.tasks, new Date().toISOString());
    return html`<div class="phead"><div><h2>الأداء والمؤشرات</h2><p class="muted">من ${dayLabel(from)} إلى ${dayLabel(to)}</p></div><div class="phact"><select id="kRange" data-change="kRange"><option value="1" ${r === '1' ? raw('selected') : ''}>اليوم</option><option value="7" ${r === '7' ? raw('selected') : ''}>7 أيام</option><option value="14" ${r === '14' ? raw('selected') : ''}>14 يومًا</option><option value="30" ${r === '30' ? raw('selected') : ''}>30 يومًا</option><option value="custom" ${r === 'custom' ? raw('selected') : ''}>فترة مخصّصة</option></select>${r === 'custom' ? html`<input type="date" id="kFrom" data-change="kFrom" value="${from}"><input type="date" id="kTo" data-change="kTo" value="${to}">` : ''}${S.role !== 'employee' ? html`<button class="btn" data-act="exportXlsx">⬇ Excel</button>` : ''}</div></div>
      ${S.role !== 'employee' ? html`<div class="kgrid">${kcard('متوسط أداء الفريق', all.length ? avg(all) + '%' : '—', `الهدف ${target}%`, { cls: sclass(avg(all)) })}${kcard('إجمالي الترحيلات', rows.reduce((a, x) => a + x.s.rollovers, 0), `خصم ${K.round1(rows.reduce((a, x) => a + x.s.penalty, 0))} نقطة`)}${kcard('مهام منجزة', rows.reduce((a, x) => a + x.s.doneTasks, 0), '')}${kcard('وقت العمل الفعلي', dur(rows.reduce((a, x) => a + x.s.activeMin, 0)), 'من جلسات «بدء/تسليم»')}${S.role === 'owner' || S.role === 'manager' ? kcard('انتظار مراجعتك (متوسط)', rw.avgHours == null ? '—' : dur(rw.avgHours * 60), rw.pending.length + ' معلّقة الآن') : ''}</div>` : ''}
      <div class="card"><h4>الأداء اليومي</h4>${lineChart(series, days.map((d) => d.slice(8) + '/' + d.slice(5, 7)), { target })}</div>
      <div class="card scroll"><table class="tbl"><thead><tr><th>الموظف</th><th>الأداء</th><th>الإنجاز</th><th>في الموعد</th><th>منجزة</th><th>ترحيلات</th><th>خصم</th><th>إرجاعات</th><th>وقت عمل فعلي</th><th>استجابة للطلب</th><th>زمن إنجاز الطلب</th><th>الاتجاه</th></tr></thead><tbody>${rows.map((x) => html`<tr><td><b>${nm(x.p.id)}</b></td><td><span class="sc ${sclass(x.s.avgScore)}">${pct(x.s.avgScore)}</span></td><td>${pct(x.s.completionPct)}</td><td>${pct(x.s.onTimePct)}</td><td>${x.s.doneTasks}</td><td>${x.s.rollovers}</td><td class="neg">${x.s.penalty ? '−' + x.s.penalty : '0'}</td><td>${x.s.returns}</td><td>${dur(x.s.activeMin)}</td><td>${x.s.avgRespMin == null ? '—' : dur(x.s.avgRespMin)}</td><td>${x.s.avgCycleH == null ? '—' : dur(x.s.avgCycleH * 60)}</td><td>${spark(days.map((d) => K.dayScore(x.p.id, d, S.d.tasks, S.d.events).score))}</td></tr>`)}</tbody></table></div>
      <div class="card rule"><h4>كيف تُحسب النسبة؟</h4><ul class="plain"><li><b>الأداء اليومي</b> = (وزن المهام المنجزة ÷ وزن المهام المستحقة اليوم) × 100 − خصومات الترحيل والإرجاع، بحدٍّ أدنى صفر.</li><li>المهمة «منجزة» لحظة التسليم للمراجعة (أو الإغلاق الذاتي) — فتأخّر مراجعتك لا يُحتسب على الموظف.</li><li>المهام التي موعدها لاحق لا تدخل في خطة اليوم. أيام الإجازة لا تُحسب.</li><li><b>وقت العمل الفعلي</b> يُحسب من جلسات «بدء ← إيقاف/تسليم/تعطيل» لكل مهمة (حدّ أقصى 4 ساعات للجلسة الواحدة).</li><li><b>الاستجابة</b> = من وصول الطلب حتى أول «بدء». <b>زمن الإنجاز</b> = من الطلب حتى التسليم.</li></ul></div>`;
  };

  /* ---------- timeline ---------- */
  P.tl = () => {
    const T = T0(), who = S.role === 'employee' ? S.me.id : S.f.tl.who || (staff()[0] || {}).id, day = S.f.tl.day || T;
    const evs = S.d.events.filter((e) => e.day === day && (e.user_id === who || (e.subject_id === who && e.user_id === null))).sort((a, b) => new Date(a.at) - new Date(b.at));
    const own = evs.filter((e) => e.user_id === who && !['created'].includes(e.kind));
    const idleMin = K.num(setting('idle_alert_minutes', 45), 45); const rows = []; let prev = null;
    for (const e of own) { if (prev && (new Date(e.at) - new Date(prev.at)) / 60000 > idleMin && ['start', 'submit', 'close', 'comment', 'unblock', 'checkin'].includes(e.kind)) rows.push({ gap: Math.round((new Date(e.at) - new Date(prev.at)) / 60000) }); rows.push({ e }); prev = e; }
    const sess = K.sessions(S.d.events.filter((e) => e.subject_id === who), { now: new Date().toISOString(), capMinutes: 240 }).filter((s) => K.dayOf(s.start) === day);
    const total = sess.reduce((a, s) => a + s.minutes, 0); const H0 = 8, H1 = 20; const mod = (ts) => +K.timeOf(ts).slice(0, 2) * 60 + +K.timeOf(ts).slice(3, 5);
    const strip = html`<svg viewBox="0 0 720 54" class="strip">${[...Array(H1 - H0 + 1)].map((_, i) => html`<line x1="${(i * 720) / (H1 - H0)}" x2="${(i * 720) / (H1 - H0)}" y1="14" y2="40" stroke="#eee7d6"/><text x="${(i * 720) / (H1 - H0)}" y="52" font-size="9" text-anchor="middle" fill="#8a8272">${H0 + i}</text>`)}${sess.map((s) => { const a = Math.max(H0 * 60, mod(s.start)), b = Math.min(H1 * 60, mod(s.end)); const x = ((a - H0 * 60) / ((H1 - H0) * 60)) * 720, w = Math.max(3, ((b - a) / ((H1 - H0) * 60)) * 720); const t = S.tm[s.taskId]; return html`<rect x="${x}" y="16" width="${w}" height="22" rx="4" fill="${s.live ? '#24733a' : '#b08c35'}"><title>${t ? t.title : ''} — ${dur(s.minutes)}</title></rect>`; })}</svg>`;
    return html`<div class="phead"><div><h2>السجل الزمني</h2><p class="muted">كل ما فعله الشخص في اليوم بالدقيقة، مع إبراز فترات الخمول.</p></div><div class="phact">${S.role !== 'employee' ? html`<select id="tlWho" data-change="tlWho">${staff().map((p) => html`<option value="${p.id}" ${p.id === who ? raw('selected') : ''}>${p.full_name}</option>`)}</select>` : ''}<input type="date" id="tlDay" data-change="tlDay" value="${day}" max="${T}"></div></div>
      <div class="kgrid">${kcard('وقت العمل الفعلي', dur(total), `${sess.length} جلسة`)}${kcard('أول نشاط', own.length ? K.timeOf(own[0].at) : '—', '')}${kcard('آخر نشاط', own.length ? K.timeOf(own[own.length - 1].at) : '—', '')}${kcard('فجوات بلا نشاط', rows.filter((r) => r.gap).length, `أكثر من ${idleMin} د`)}</div>
      <div class="card"><h4>خريطة اليوم (${H0}:00 – ${H1}:00)</h4>${strip}</div>
      <div class="card"><h4>الأحداث</h4>${rows.length ? html`<ul class="tl">${rows.map((r) => (r.gap ? html`<li class="gap">⏳ فجوة ${dur(r.gap)} بلا نشاط مسجَّل</li>` : html`<li><time>${K.timeOf(r.e.at)}</time><span class="ei">${EV[r.e.kind][0]}</span><span><b>${EV[r.e.kind][1]}</b>${S.tm[r.e.task_id] ? ' — ' + S.tm[r.e.task_id].title : ''}${r.e.note ? html` <i class="muted">${r.e.note}</i>` : ''}</span></li>`))}</ul>` : empty('لا أحداث في هذا اليوم.')}</div>`;
  };

  /* ---------- templates (daily task list) ---------- */
  P.tpl = () => {
    const L = S.d.templates.slice().sort((a, b) => (a.assignee || '').localeCompare(b.assignee || '') || a.sort - b.sort);
    return html`<div class="phead"><div><h2>قائمة المهام اليومية</h2><p class="muted">القالب = مهمة تتكرر تلقائيًا في الأيام المحدَّدة وتظهر عند المكلَّف صباحًا.</p></div><div class="phact"><button class="btn primary" data-act="tplModal">➕ مهمة يومية جديدة</button><button class="btn" data-act="genToday">توليد مهام اليوم الآن</button></div></div>
      <div class="card scroll"><table class="tbl"><thead><tr><th>المهمة</th><th>المكلَّف</th><th>التصنيف</th><th>التكرار</th><th>الإقرار</th><th>الوقت</th><th>المدة</th><th>الوزن</th><th>مراجعة أحمد</th><th>فعّالة</th><th></th></tr></thead><tbody>${L.map((t) => html`<tr class="${t.active ? '' : 'dim'}"><td><b>${t.title}</b></td><td>${nm(t.assignee)}</td><td>${t.category}</td><td>${(t.cadence || 'daily') === 'daily' ? (t.weekdays.length === 5 && [0, 1, 2, 3, 4].every((d) => t.weekdays.includes(d)) ? 'يومي: أحد–خميس' : 'يومي: ' + t.weekdays.map((d) => U.WD[d].slice(0, 3)).join('، ')) : U.cadLabel(t)}</td><td>${U.ackChip(t)}</td><td>${t.due_time ? t.due_time.slice(0, 5) : '—'}</td><td>${t.est_minutes ? dur(t.est_minutes) : '—'}</td><td>${t.weight}</td><td>${t.needs_review ? 'نعم' : 'إغلاق ذاتي'}</td><td>${t.active ? '✔' : '—'}</td><td><button class="btn sm" data-act="tplModal" data-id="${t.id}">تعديل</button></td></tr>`)}</tbody></table>${!L.length ? empty('لم تُضف مهام يومية بعد.') : ''}</div>
      <div class="note">💡 المهام الروتينية تُغلق ذاتيًا بلا مراجعة (حتى لا تتحول أنت إلى مدير مهام). فعّل «مراجعة أحمد» فقط للمهام ذات الأثر المالي أو التشغيلي.</div>`;
  };

  /* ---------- email ---------- */
  P.mail = () => {
    const L = S.d.outbox, to = setting('review_email', '');
    return html`<div class="phead"><div><h2>البريد</h2><p class="muted">كل رسائل النظام تحمل الوسم <b>[إدارة المتجر]</b> في العنوان لتُوجَّه تلقائيًا إلى مجلد «إدارة المتجر الإلكتروني» في Outlook.</p></div><div class="phact"><button class="btn primary" data-act="composeModal">✉️ رسالة جديدة</button><button class="btn" data-act="digest">تقرير اليوم للفريق</button></div></div>
      ${!to ? html`<div class="note warn">لم يُحدَّد بريد المراجعة بعد — أدخله من <a href="#/set" data-act="nav" data-r="set">الإعدادات</a> ليظهر في رسائل «بانتظار المراجعة».</div>` : ''}
      <div class="note"><b>كيف يصلك الإيميل؟</b> عند تسليم الموظف لمهمة تحتاج مراجعة، يُسجَّل بريد جاهز هنا. زر «فتح في Outlook» يفتح رسالة معبّأة. الإرسال الآلي الكامل (بدون أي نقرة) يحتاج خدمة خلفية بصلاحية Outlook — لم تُفعَّل بعد وتحتاج موافقتك.</div>
      <div class="card scroll"><table class="tbl"><thead><tr><th>الوقت</th><th>النوع</th><th>الموضوع</th><th>الحالة</th><th></th></tr></thead><tbody>${L.map((o) => html`<tr><td>${dtShort(o.created_at)}</td><td>${{ review: 'مراجعة', eod: 'نهاية اليوم', custom: 'مخصّصة', digest: 'تقرير', assigned: 'طلب', reminder: 'تذكير' }[o.kind] || o.kind}</td><td>${o.subject}</td><td><span class="st ${o.status === 'pending' ? 's-sub' : o.status === 'sent' ? 's-closed' : 's-open'}">${{ pending: 'جاهز للإرسال', opened: 'فُتح في Outlook', sent: 'تم الإرسال', failed: 'فشل', dismissed: 'تجاهل' }[o.status]}</span></td><td class="nw"><button class="btn sm primary" data-act="mailOpen" data-id="${o.id}">فتح في Outlook</button><button class="btn sm" data-act="mailCopy" data-id="${o.id}">نسخ</button><button class="btn sm ghost" data-act="mailDone" data-id="${o.id}" title="تم الإرسال">✓</button><button class="btn sm ghost" data-act="mailDismiss" data-id="${o.id}" title="تجاهل">✕</button></td></tr>`)}</tbody></table>${!L.length ? empty('لا رسائل بعد.') : ''}</div>
      <div class="card rule"><h4>قواعد مجلد Outlook «إدارة المتجر الإلكتروني»</h4><ul class="plain"><li>الشرط 1: الموضوع يحتوي <code>[إدارة المتجر]</code> ← نقل إلى المجلد/الوسم.</li><li>الشرط 2 (اختياري): المرسل = عنوان النظام الذي يُعتمد لاحقًا [TBD].</li><li>الإنشاء يتم من Outlook بموافقتك (قاعدة دائمة).</li></ul></div>`;
  };

  /* ---------- team ---------- */
  P.team = () => {
    const L = S.d.profiles.slice().sort((a, b) => (a.role === 'pending' ? -1 : 0) - (b.role === 'pending' ? -1 : 0));
    const RN = { owner: 'مالك', manager: 'مدير', employee: 'موظف', viewer: 'عرض فقط', pending: 'بانتظار الاعتماد' };
    return html`<div class="phead"><div><h2>الفريق والصلاحيات</h2><p class="muted">المالك وحده يعتمد الحسابات ويغيّر الأدوار.</p></div></div>
      <div class="card scroll"><table class="tbl"><thead><tr><th>الاسم</th><th>الدور</th><th>المسمّى</th><th>بريد التواصل</th><th>الحالة</th><th></th></tr></thead><tbody>${L.map((p) => html`<tr class="${p.active ? '' : 'dim'}"><td><b>${p.full_name}</b>${p.scored === false ? html` <span class="chip">بلا نقاط أداء</span>` : ''}<br><small class="muted">${p.email}</small></td><td><span class="st ${p.role === 'pending' ? 's-sub' : 's-open'}">${RN[p.role]}</span></td><td>${p.job_title || '—'}</td><td>${p.contact_email || '—'}</td><td>${p.active ? 'فعّال' : 'موقوف'}</td><td>${S.role === 'owner' ? html`<button class="btn sm" data-act="profModal" data-id="${p.id}">${p.role === 'pending' ? 'اعتماد…' : 'تعديل'}</button>` : ''}</td></tr>`)}</tbody></table></div>
      <div class="card rule"><h4>مصفوفة الصلاحيات</h4><table class="tbl"><thead><tr><th>الدور</th><th>يرى</th><th>يفعل</th></tr></thead><tbody><tr><td>مالك (أحمد)</td><td>كل شيء</td><td>كل شيء: طلبات، مراجعة، قوالب، أدوار، إعدادات، حذف</td></tr><tr><td>مدير</td><td>كل المهام والأداء</td><td>إنشاء الطلبات ومراجعتها وإدارة القوالب (بلا إعدادات ولا أدوار ولا حذف)</td></tr><tr><td>موظف</td><td>مهامه وأداؤه فقط</td><td>بدء/إيقاف/تعطيل/تسليم مهامه، مرفقات، تعليق، تقرير نهاية اليوم</td></tr><tr><td>عرض فقط</td><td>اللوحة والأداء (كل الفريق)</td><td>لا شيء — للمدير التنفيذي</td></tr></tbody></table></div>`;
  };

  /* ---------- settings ---------- */
  P.set = () => {
    const st = S.d.settings, own = S.role === 'owner';
    const fld = (k, label, type, hint) => html`<label>${label}<input data-nosnap name="${k}" type="${type || 'text'}" value="${st[k] == null ? '' : typeof st[k] === 'object' ? JSON.stringify(st[k]) : st[k]}" ${own ? '' : raw('disabled')}>${hint ? html`<small class="muted">${hint}</small>` : ''}</label>`;
    return html`<div class="phead"><div><h2>الإعدادات</h2><p class="muted">القيم المعلَّمة [افتراض] تُعدَّل بقرارك.</p></div></div>
      <form data-form="settings" class="card fgrid"><h4 class="span2">الأداء والخصم</h4>${fld('rollover_penalty_pct', 'خصم كل ترحيل (نقاط مئوية)', 'number', '[افتراض: 3]')}${fld('rework_penalty_pct', 'خصم الإرجاع للتعديل', 'number', '[افتراض: 1]')}
        <label class="chk"><input type="checkbox" name="rollover_escalate" ${st.rollover_escalate ? raw('checked') : ''} ${own ? '' : raw('disabled')}> تصعيد الخصم لنفس المهمة (×1، ×2، ×3)</label><label class="chk"><input type="checkbox" name="penalize_blocked" ${st.penalize_blocked ? raw('checked') : ''} ${own ? '' : raw('disabled')}> الخصم على المهام المعطّلة بسبب خارجي</label>${fld('target_score', 'هدف الأداء اليومي %', 'number', '[افتراض: 90]')}${fld('scoring_start', 'تاريخ بدء احتساب النقاط', 'date', 'قبله لا خصم على أحد (فترة التأسيس). فارغ = يُحتسب فورًا')}
        <h4 class="span2">الدوام والمراقبة</h4>${fld('work_start', 'بداية الدوام', 'time', '[TBD — يُؤكَّد]')}${fld('work_end', 'نهاية الدوام', 'time', '[TBD — يُؤكَّد]')}${fld('idle_alert_minutes', 'تنبيه الخمول (دقائق)', 'number', '')}${fld('off_days', 'أيام الإجازة (0=أحد … 5=جمعة، 6=سبت)', 'text', 'مثال: [5,6]')}
        <h4 class="span2">البريد</h4>${fld('review_email', 'بريدك لاستلام «بانتظار المراجعة»', 'email', 'يُدخله أحمد')}${fld('app_url', 'رابط النظام المنشور', 'url', 'يُضاف في الرسائل')}
        ${own ? html`<div class="span2"><button class="btn primary">حفظ الإعدادات</button></div>` : html`<div class="span2 muted">للقراءة فقط — التعديل للمالك.</div>`}</form>
      <div class="card"><h4>بيانات</h4><button class="btn" data-act="exportXlsx">⬇ تصدير كل البيانات (Excel)</button> ${S.be.mode === 'demo' ? html`<button class="btn ghost" data-act="demoReset">إعادة تعيين البيانات التجريبية</button>` : ''}</div>
      <div class="foot">تصميم وتطوير: <b>أحمد سيد — مدير النمو</b> · العز للعود</div>`;
  };
})(window);
