/* Data layer. Two interchangeable backends with the same API:
   - SupaBackend: real multi-user system (Supabase Auth + Postgres RLS + Storage)  — used when config.js has a URL+key
   - DemoBackend: single-browser preview with sample data (localStorage) — used otherwise
   The business rules (state machine, rollover, penalties) live in SQL for the real backend (schema.sql, tested)
   and are mirrored here for the demo. */
(function (G) {
  const K = G.KPI;
  const uuid = () => (crypto.randomUUID ? crypto.randomUUID() : 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => { const r = (Math.random() * 16) | 0; return (c === 'x' ? r : (r & 3) | 8).toString(16); }));
  const clone = (x) => JSON.parse(JSON.stringify(x));

  /* ---------- marketplace workspace seed: Makkouk's roadmap message of 10 Dec 2026 (mirrors seed_mp_makkouk.sql) ---------- */
  /* ---- v5: tracking & reconciliation checkpoints (mirrors schema_v5 / seed_mp_track) ---- */
  const TRACK_TOPICS = [
    ['stock_sent', 'إرسال المخزون إلى {P}: هل أُرسل؟ (الكمية، التاريخ، رقم الشحنة)', false],
    ['sales_invoices', 'رفع فواتير مبيعات {P} على نما حتى نهاية الفترة', true],
    ['returns_nama', 'إثبات مردودات مبيعات {P} على نما', true],
    ['balances', 'مطابقة رصيد الحساب والمخزون مع {P}', true],
    ['price_check', 'فحص أسعار {P} مقابل المعتمد (آخر فحص)', false],
    ['stock_check', 'مطابقة المخزون المعروض على {P} مع الفعلي', false],
    ['settlement', 'استلام كشف التسوية والعمولات من {P} ومطابقته', true],
  ];
  const TRACK_PLAT = [['noon', 'نون'], ['amazon', 'أمازون'], ['trendyol', 'ترنديول']];
  const TRACK_PREFILL = {
    'noon|stock_sent|2026-12': ['partial', null, null, '', 'من إيميل عبدالرحمن 06/12: أُرسل مخزون نون (الأكثر مبيعًا) وتوصلت الشحنة 03/12. المطلوب من أحمد إرسال المتبقي. بانتظار تأكيده في النظام.'],
    'noon|sales_invoices|2026-11': ['partial', null, null, '', 'من إيميل عبدالرحمن 06/12: أُدخلت فواتير نون حتى 31/10/2026؛ نوفمبر قبل نهاية الأسبوع. بانتظار تأكيده في النظام.'],
    'amazon|sales_invoices|2026-11': ['partial', null, null, '', 'من إيميل عبدالرحمن 06/12: أمازون تُدخل حتى 30/11/2026 بعد معالجة مردود على فاتورة قديمة. بانتظار تأكيده في النظام.'],
    'trendyol|sales_invoices|2026-11': ['no', null, null, '', 'من إيميل عبدالرحمن 06/12: العمل عليها قليل وتُدخل بعد أمازون ونون، قبل نهاية الأسبوع. بانتظار تأكيده في النظام.'],
    'amazon|returns_nama|2026-11': ['partial', null, 35770, 'SINV008735', 'من إيميل عبدالرحمن 06/12: مردود على فاتورة المبيعات SINV008735 (35,770 ر.س) يُدخل بتاريخ اليوم، وإعادة إدخال الكميات على نما. بانتظار تأكيده في النظام.'],
  };

  const MP_SEED = [
    ['trendyol', 'إنشاء الـ Brand Store للحصول على العلامة الزرقاء', 'plan', 'planned', '2026-12-10', 0, 0, ''],
    ['trendyol', 'إضافة سلسلة منتجات هيرش', 'plan', 'done', null, 0, 0, ''],
    ['trendyol', 'استكمال رفع باقي المنتجات ومراجعة أسباب عدم تفعيل المنتجات', 'plan', 'planned', '2026-12-17', 0, 0, ''],
    ['trendyol', 'حصر البائعين الآخرين ومتابعة الـ Buy Box وإرسال البيانات لفريق ترينديول', 'plan', 'in_progress', null, 1, 0, 'بدأ العمل وتستمر المتابعة بشكل دوري'],
    ['trendyol', 'تعديل أسعار المنتجات واعتماد السعر الأصلي كسعر أساسي', 'plan', 'planned', '2026-12-10', 0, 1, 'تعديل أسعار: لا يُنفَّذ قبل تعميد أحمد'],
    ['trendyol', 'الاشتراك في الحملات الترويجية والـ Deals (من الخميس 10/12 إلى الأحد 13/12، منتج بمنتج)', 'plan', 'planned', '2026-12-13', 0, 1, 'عروض وخصومات: لا تُفعَّل قبل تعميد أحمد'],
    ['trendyol', 'تكثيف الحملات الإعلانية والتركيز على المنتجات التي تحقق الـ Buy Box', 'plan', 'in_progress', null, 1, 0, 'نُفِّذ في بعض الحملات مع الاستمرار في التحسين'],
    ['trendyol', 'التأكد من ربط جميع المنتجات بنظام سلاسة لضمان تحديث المخزون على ترينديول', 'blocker', 'waiting', null, 0, 0, 'معلّق'],
    ['amazon', 'إنشاء الـ Brand Store (قيد العمل، بانتظار تعديل بعض المقاسات)', 'plan', 'in_progress', '2026-12-17', 0, 0, ''],
    ['amazon', 'إضافة سلسلة منتجات هيرش', 'plan', 'done', null, 0, 0, ''],
    ['amazon', 'استكمال رفع باقي المنتجات المهمة', 'plan', 'planned', '2026-12-17', 0, 0, ''],
    ['amazon', 'توفير مخزون للمنتجات (أُرسل ملف مخزون المنتجات)', 'blocker', 'waiting', null, 0, 0, 'أهم المعلّقات'],
    ['noon', 'متابعة توثيق علامة هيرش التجارية والحصول على العلامة الزرقاء من فريق نون', 'plan', 'in_progress', null, 0, 0, ''],
    ['noon', 'متابعة وتحسين الحملات باستمرار للوصول لأفضل عائد', 'plan', 'in_progress', null, 1, 0, ''],
    ['noon', 'فاتورة الشحنة الأخيرة من سلاسة', 'blocker', 'waiting', null, 0, 0, 'معلّق'],
  ];
  const AR_ERR = {
    'email already used': 'هذا البريد مسجّل لشخص آخر بالفعل.',
    'not a roster person': 'هذا الشخص سجّل حسابه بالفعل، عدّل بياناته من «الفريق والصلاحيات».',
    'nothing to link': 'لا يوجد حساب بانتظار الاعتماد يمكن ربطه.',
    'only the owner': 'هذا الإجراء للمالك فقط.',
    'output required': 'اكتب المُخرَج (نصًا أو رابطًا) أو أرفق ملفًا قبل التسليم.',
    'reason required': 'اكتب سبب التعطيل.',
    'note required': 'اكتب ملاحظة الإرجاع (ما المطلوب تعديله).',
    'only the assignee': 'هذا الإجراء للمكلَّف بالمهمة فقط.',
    'only the assignee can start': 'البدء للمكلَّف بالمهمة فقط.',
    'only the assignee can submit': 'التسليم للمكلَّف بالمهمة فقط.',
    'only the owner/manager can close': 'الإغلاق النهائي لأحمد (المالك/المدير) فقط.',
    'only the owner/manager can return': 'الإرجاع لأحمد (المالك/المدير) فقط.',
    'not allowed': 'غير مسموح بهذا الإجراء بصلاحيتك الحالية.',
    'title required': 'اكتب نصًّا واضحًا (3 أحرف على الأقل).',
    'nothing to approve': 'لا يوجد ما يحتاج تعميدًا في هذا البند.',
    'evidence required': 'أضف دليلًا لإجابة «تم/جزئي»: رقم فاتورة أو إيميل أو رابط أو ملاحظة أو ملفًا مرفقًا.',
    'nothing to verify': 'لا إجابة بعد ليُتحقَّق منها.',
    'only the owner can change this field': 'هذا الحقل لأحمد فقط.',
    'duplicate key': 'هذه النقطة موجودة مسبقًا لنفس المنصة والشهر.',
    'needs owner approval': 'هذا البند يمس الأسعار أو العروض: لا يبدأ ولا يُنجَز قبل تعميد أحمد.',
    'only the owner can approve': 'التعميد لأحمد وحده.',
    'only the owner can remove the approval requirement': 'إلغاء شرط التعميد لأحمد وحده.',
    'posted updates cannot be edited': 'التحديث المنشور لا يُعدَّل. أضف تحديثًا جديدًا.',
    'comment required': 'اكتب تعليقًا يوضّح السبب (3 أحرف على الأقل).',
    'not your task': 'هذه المهمة ليست مسندة إليك.',
    'no open shift': 'لم تبدأ دوامًا اليوم لتُنهيه.',
    'only the owner/manager': 'هذا الإجراء لأحمد (المالك/المدير) فقط.',
    'nothing to decide': 'لا يوجد قرار مطلوب على هذا الإقرار.',
    'row-level security': 'غير مسموح بهذا الإجراء بصلاحيتك الحالية.',
    'only the owner can change roles': 'تغيير الأدوار للمالك فقط.',
    'owner cannot change his own role': 'لا يمكن للمالك تغيير دوره بنفسه.',
    'Invalid login credentials': 'البريد الإلكتروني أو كلمة المرور غير صحيحة.',
    'valid email required': 'أدخل بريدًا إلكترونيًا صحيحًا (مثال: name@company.com).',
    'Email not confirmed': 'البريد غير مؤكَّد. تواصل مع أحمد.',
    'User already registered': 'هذا البريد مسجَّل مسبقًا. جرّب تسجيل الدخول.',
    'Failed to fetch': 'تعذّر الاتصال بالخادم. تحقق من الإنترنت.',
  };
  const arErr = (e) => { const m = (e && (e.message || e.error_description || e)) + ''; for (const k in AR_ERR) if (m.includes(k)) return AR_ERR[k]; return m; };

  /* ============================== DEMO ============================== */
  class DemoBackend {
    constructor() {
      this.mode = 'demo'; this.listeners = []; this._now = null;
      let s = null; try { s = JSON.parse(localStorage.getItem('SM_DEMO_V2') || 'null'); } catch (e) {}
      this.s = s && s.ver === 2 ? s : this._seed();
      this.s.ack = this.s.ack || []; this.s.audit = this.s.audit || [];
      this.s.profiles.forEach((p) => { if (p.mp_access === undefined) p.mp_access = p.role === 'employee' && p.scored !== false && (p.full_name || '').includes('عبد'); });
      if (!this.s.mpItems) this._seedMp();
      if (!this.s.mpTrack) this._seedTrack();
      this.persist();
    }
    nowIso() { return this._now || new Date().toISOString(); }
    persist() { try { const c = clone(this.s); c.attData = {}; for (const a of c.attachments) if (a.dataUrl && a.dataUrl.length > 400000) a.dataUrl = null; for (const a of (c.mpFiles || [])) if (a.dataUrl && a.dataUrl.length > 400000) a.dataUrl = null; localStorage.setItem('SM_DEMO_V2', JSON.stringify(c)); } catch (e) {} }
    reset() { localStorage.removeItem('SM_DEMO_V2'); this.s = this._seed(); this.persist(); }
    async init() { return this._me(); }
    _me() { const p = this.s.profiles.find((x) => x.id === this.s.meId); return { user: { id: p.id }, profile: clone(p) }; }
    switchUser(id) { this.s.meId = id; this.persist(); }
    demoUsers() { return clone(this.s.profiles); }
    async signIn() { return this._me(); } async signUp() { return this._me(); } async signOut() {}
    role() { return this._me().profile.role; }
    emit() { this.listeners.forEach((f) => f()); }
    subscribe(cb) { this.listeners.push(cb); return () => (this.listeners = this.listeners.filter((f) => f !== cb)); }

    async loadAll() {
      const me = this._me().profile, rl = me.role, s = this.s;
      const all = ['owner', 'manager', 'viewer'].includes(rl);
      const mineT = (t) => all || t.assignee === me.id;
      const tasks = s.tasks.filter(mineT);
      const ids = new Set(tasks.map((t) => t.id));
      return clone({
        profiles: all ? s.profiles : s.profiles.filter((p) => p.id === me.id || ['owner', 'manager'].includes(p.role)), templates: all ? s.templates : s.templates.filter((t) => t.assignee === me.id), settings: s.settings,
        tasks, events: s.events.filter((e) => all || e.subject_id === me.id || e.user_id === me.id),
        presence: all ? s.presence : s.presence.filter((p) => p.user_id === me.id),
        presDay: (all ? (s.presDay || []) : (s.presDay || []).filter((p) => p.user_id === me.id)),
        attachments: s.attachments.filter((a) => ids.has(a.task_id)).map((a) => ({ ...a, dataUrl: undefined })),
        outbox: ['owner', 'manager'].includes(rl) ? s.outbox : [],
        ack: all ? s.ack : s.ack.filter((a) => a.user_id === me.id),
        audit: all ? s.audit.slice(-300).reverse() : [],
        mpItems: this._mpCan() ? s.mpItems : [], mpUpdates: this._mpCan() ? s.mpUpdates.slice().reverse() : [],
        mpTrack: this._trackCan() ? s.mpTrack : [], mpFiles: this._trackCan() ? s.mpFiles.map((f) => ({ ...f, dataUrl: undefined })) : [],
      });
    }
    _ev(task, kind, note, points, actor, day) {
      const at = this.nowIso();
      this.s.events.push({ id: ++this.s.evSeq, task_id: task ? task.id : null, user_id: actor === undefined ? this.s.meId : actor, subject_id: task ? task.assignee : this.s.meId, at, day: day || K.dayOf(at), kind, note: note || '', points: points || 0 });
    }
    _need(roles) { const r = this.role(); if (!roles.includes(r)) throw new Error('not allowed'); }
    async createTask(t) {
      this._need(['owner', 'manager']);
      const today = K.dayOf(this.nowIso()), at = this.nowIso();
      const row = { id: uuid(), kind: 'request', template_id: null, title: t.title, description: t.description || '', category: t.category || 'أخرى', priority: t.priority || 'normal', assignee: t.assignee, requested_by: this.s.meId, origin_date: today, task_date: today, due_date: t.due_date || today, due_time: t.due_time || null, est_minutes: t.est_minutes || null, weight: t.weight || 1, needs_review: t.needs_review !== false, status: 'open', block_reason: null, output_text: null, output_link: null, review_note: null, rollover_count: 0, return_count: 0, started_at: null, done_at: null, submitted_at: null, closed_at: null, closed_by: null, cancelled_at: null, created_at: at, updated_at: at, updated_by: this.s.meId };
      this.s.tasks.push(row); this._ev(row, 'assign', row.title); this.persist(); this.emit(); return clone(row);
    }
    async updateTask(id, patch) { this._need(['owner', 'manager']); const t = this.s.tasks.find((x) => x.id === id); Object.assign(t, patch, { updated_at: this.nowIso() }); this.persist(); this.emit(); return clone(t); }
    async deleteTask(id) { this._need(['owner']); this.s.tasks = this.s.tasks.filter((t) => t.id !== id); this.s.events = this.s.events.filter((e) => e.task_id !== id); this.s.attachments = this.s.attachments.filter((a) => a.task_id !== id); this.persist(); this.emit(); }

    async taskAction(id, action, o = {}) {
      const me = this.s.meId, rl = this.role(), t = this.s.tasks.find((x) => x.id === id), note = o.note || '';
      if (!t) throw new Error('task not found');
      if (['none', 'pending', 'viewer'].includes(rl)) throw new Error('not allowed');
      const mgr = ['owner', 'manager'].includes(rl), asg = t.assignee === me, at = this.nowIso();
      const hasOut = this.s.attachments.some((a) => a.task_id === id && a.kind === 'output');
      switch (action) {
        case 'start':
          if (!asg) throw new Error('only the assignee can start');
          if (!['open', 'returned'].includes(t.status)) throw new Error('cannot start from status ' + t.status);
          this.s.tasks.filter((x) => x.assignee === me && x.status === 'in_progress' && x.id !== id).forEach((x) => { this._ev(x, 'pause', 'إيقاف تلقائي عند بدء مهمة أخرى'); x.status = 'open'; });
          t.status = 'in_progress'; t.started_at = t.started_at || at; this._ev(t, 'start', note); break;
        case 'pause':
          if (!asg) throw new Error('only the assignee'); if (t.status !== 'in_progress') throw new Error('not in progress');
          t.status = 'open'; this._ev(t, 'pause', note); break;
        case 'block':
          if (!asg) throw new Error('only the assignee'); if (note.trim().length < 3) throw new Error('reason required');
          if (['closed', 'cancelled', 'submitted'].includes(t.status)) throw new Error('cannot block from ' + t.status);
          t.status = 'blocked'; t.block_reason = note; this._ev(t, 'block', note); break;
        case 'unblock':
          if (!(asg || mgr)) throw new Error('not allowed'); if (t.status !== 'blocked') throw new Error('not blocked');
          t.status = 'open'; t.block_reason = null; this._ev(t, 'unblock', note); break;
        case 'submit': {
          if (!asg) throw new Error('only the assignee can submit');
          if (!['open', 'in_progress', 'blocked', 'returned'].includes(t.status)) throw new Error('cannot submit from ' + t.status);
          const txt = (o.output ?? t.output_text ?? '').trim(), lnk = (o.link ?? t.output_link ?? '').trim();
          if (txt.length < 3 && lnk.length < 3 && !hasOut) throw new Error('output required');
          if (o.output !== undefined) t.output_text = o.output; if (o.link !== undefined) t.output_link = o.link;
          t.done_at = t.done_at || at; t.submitted_at = at; t.block_reason = null;
          if (t.needs_review) {
            t.status = 'submitted'; this._ev(t, 'submit', note);
            const who = this.s.profiles.find((p) => p.id === me).full_name;
            this.s.outbox.unshift({ id: uuid(), kind: 'review', task_id: t.id, to_email: this.s.settings.review_email || '', subject: `[إدارة المتجر][مراجعة] ${t.title} — ${who}`, html: reviewHtml(who, t, this.s.settings.app_url), status: 'pending', created_at: at, handled_at: null });
          } else { t.status = 'closed'; t.closed_at = at; t.closed_by = me; this._ev(t, 'close', 'إغلاق ذاتي — ' + note); }
          break; }
        case 'close':
          if (!mgr) throw new Error('only the owner/manager can close'); if (['closed', 'cancelled'].includes(t.status)) throw new Error('already ' + t.status);
          t.status = 'closed'; t.closed_at = at; t.closed_by = me; t.done_at = t.done_at || at; t.review_note = note || t.review_note; this._ev(t, 'close', note || 'اعتماد'); break;
        case 'return':
          if (!mgr) throw new Error('only the owner/manager can return'); if (t.status !== 'submitted') throw new Error('only submitted tasks can be returned');
          if (note.trim().length < 3) throw new Error('note required');
          t.status = 'returned'; t.review_note = note; t.return_count++; t.submitted_at = null;
          this._ev(t, 'return', note, -K.num(this.s.settings.rework_penalty_pct, 1)); break;
        case 'reopen':
          if (!mgr) throw new Error('only the owner/manager'); if (!['closed', 'cancelled'].includes(t.status)) throw new Error('not closed');
          t.status = 'open'; t.closed_at = null; t.closed_by = null; t.cancelled_at = null; this._ev(t, 'reopen', note); break;
        case 'cancel':
          if (!mgr) throw new Error('only the owner/manager'); t.status = 'cancelled'; t.cancelled_at = at; this._ev(t, 'cancel', note); break;
        default: throw new Error('unknown action ' + action);
      }
      t.updated_at = at; this.persist(); this.emit(); return clone(t);
    }
    async comment(id, text) { const t = this.s.tasks.find((x) => x.id === id); if (this.role() === 'employee' && t.assignee !== this.s.meId) throw new Error('not allowed'); this._ev(t, 'comment', text); this.persist(); this.emit(); }
    async checkin(kind, note) { this._ev(null, kind, note); this.persist(); this.emit(); }
    async eod(note, htmlBody) {
      this._ev(null, 'eod', note); const who = this.s.profiles.find((p) => p.id === this.s.meId).full_name;
      this.s.outbox.unshift({ id: uuid(), kind: 'eod', task_id: null, to_email: this.s.settings.review_email || '', subject: `[إدارة المتجر][نهاية اليوم] ${who} — ${K.todayStr()}`, html: htmlBody || '', status: 'pending', created_at: this.nowIso(), handled_at: null });
      this.persist(); this.emit();
    }
    async ping(taskId) { const me = this.s.meId; let p = this.s.presence.find((x) => x.user_id === me); if (!p) this.s.presence.push((p = { user_id: me })); p.last_seen = this.nowIso(); p.current_task = taskId || null; this.persist(); }
    async heartbeat(visible, taskId) {
      await this.ping(taskId); const me = this.s.meId, d = K.todayStr(), now = Date.now(); this.s.presDay = this.s.presDay || [];
      let r = this.s.presDay.find((x) => x.user_id === me && x.day === d);
      if (!r) { r = { user_id: me, day: d, first_seen: this.nowIso(), last_seen: this.nowIso(), active_seconds: 0, idle_seconds: 0, sessions: 1, last_logout: null }; this.s.presDay.push(r); }
      else { const gap = (now - new Date(r.last_seen).getTime()) / 1000; if (gap <= 150) { if (visible) r.active_seconds += Math.round(gap); else r.idle_seconds += Math.round(gap); } else if (gap > 900) r.sessions++; r.last_seen = this.nowIso(); r.last_logout = null; }
      this.persist();
    }
    async markLogout() { const me = this.s.meId, r = (this.s.presDay || []).find((x) => x.user_id === me && x.day === K.todayStr()); if (r) { r.last_logout = this.nowIso(); this.persist(); } }
    async rosterAdd(o) {
      this._need(['owner']); const e = (o.email || '').trim().toLowerCase();
      if (e && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(e)) throw new Error('valid email required');
      if (e && this.s.profiles.some((p) => (p.email || '').toLowerCase() === e)) throw new Error('email already used');
      const p = { id: uuid(), full_name: (o.name || '').trim(), email: e || null, contact_email: e, job_title: o.job || '', role: o.role || 'employee', active: true, scored: o.scored !== false, mp_access: !!o.mp, claimed: false, invited_role: o.role || 'employee' };
      this.s.profiles.push(p); this.persist(); this.emit(); return p.id;
    }
    async rosterUpdate(id, o) {
      this._need(['owner']); const p = this.s.profiles.find((x) => x.id === id && x.claimed === false); if (!p) throw new Error('not a roster person');
      const e = (o.email || '').trim().toLowerCase(); if (e && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(e)) throw new Error('valid email required');
      if (e && this.s.profiles.some((x) => x.id !== id && (x.email || '').toLowerCase() === e)) throw new Error('email already used');
      if (o.name) p.full_name = o.name.trim(); p.email = e || null; if (o.job !== undefined) p.job_title = o.job; this.persist(); this.emit();
    }
    async claimRoster(rosterId, accountId) {
      this._need(['owner']); const ro = this.s.profiles.find((x) => x.id === rosterId && x.claimed === false), ac = this.s.profiles.find((x) => x.id === accountId && x.role === 'pending');
      if (!ro || !ac) throw new Error('nothing to link'); const s = this.s;
      s.profiles = s.profiles.filter((x) => x.id !== accountId);
      const swap = (o, k) => { if (o[k] === rosterId) o[k] = accountId; };
      s.tasks.forEach((t) => ['assignee', 'requested_by', 'closed_by'].forEach((k) => swap(t, k))); s.templates.forEach((t) => swap(t, 'assignee')); s.events.forEach((e) => ['subject_id', 'user_id'].forEach((k) => swap(e, k))); (s.ack || []).forEach((a) => swap(a, 'user_id'));
      Object.assign(ro, { id: accountId, claimed: true, invited_role: ro.role, role: 'pending', email: ac.email }); this.persist(); this.emit();
    }
    async generateToday() {
      const today = K.dayOf(this.nowIso()); if (K.isOff(today, this.s.settings.off_days)) return 0; let n = 0;
      for (const tp of this.s.templates) {
        if (!tp.active || !tp.assignee || !K.cadenceHit(tp, today, this.s.settings.off_days)) continue;
        if (this.s.tasks.some((t) => t.template_id === tp.id && t.origin_date === today)) continue;
        const at = this.nowIso();
        const row = { id: uuid(), kind: 'daily', template_id: tp.id, title: tp.title, description: tp.description, category: tp.category, priority: tp.priority, assignee: tp.assignee, requested_by: this.s.ownerId, origin_date: today, task_date: today, due_date: today, due_time: tp.due_time, est_minutes: tp.est_minutes, weight: tp.weight, needs_review: tp.needs_review, status: 'open', block_reason: null, output_text: null, output_link: null, review_note: null, rollover_count: 0, return_count: 0, started_at: null, done_at: null, submitted_at: null, closed_at: null, closed_by: null, cancelled_at: null, created_at: at, updated_at: at, updated_by: null };
        this.s.tasks.push(row); this._ev(row, 'created', row.title, 0, this.s.ownerId); n++;
      }
      if (n) { this.persist(); this.emit(); } return n;
    }
    async rollover() {
      const today = K.dayOf(this.nowIso()), st = this.s.settings, off = st.off_days; if (K.isOff(today, off)) return 0;
      const base = K.num(st.rollover_penalty_pct, 3); let n = 0;
      for (const r of this.s.tasks.filter((t) => ['open', 'in_progress', 'blocked', 'returned'].includes(t.status) && t.task_date < today).sort((a, b) => a.task_date.localeCompare(b.task_date))) {
        let k = r.rollover_count;
        for (let d = r.task_date; d < today; d = K.addDays(d, 1)) {
          if (K.isOff(d, off)) continue; k++; let pts = 0, note;
          if (r.due_date && r.due_date > d) note = 'ترحيل قبل موعد الاستحقاق — بدون خصم';
          else if (r.status === 'blocked' && !st.penalize_blocked) note = 'مهمة معطّلة بسبب خارجي — بدون خصم';
          else { pts = base * (st.rollover_escalate ? Math.min(k, 3) : 1); note = `لم تُغلق في يوم ${d} — ترحيل رقم ${k}`; }
          this.s.events.push({ id: ++this.s.evSeq, task_id: r.id, user_id: null, subject_id: r.assignee, at: this.nowIso(), day: d, kind: 'rollover', note, points: -pts });
        }
        r.task_date = today; r.rollover_count = k; if (r.status === 'in_progress') r.status = 'open'; n++;
      }
      if (n) { this.persist(); this.emit(); } return n;
    }
    async saveTemplate(t) { this._need(['owner', 'manager']); const i = this.s.templates.findIndex((x) => x.id === t.id); if (i >= 0) this.s.templates[i] = { ...this.s.templates[i], ...t }; else this.s.templates.push({ id: uuid(), sort: this.s.templates.length, active: true, ...t }); this.persist(); this.emit(); }
    async deleteTemplate(id) { this._need(['owner', 'manager']); this.s.templates = this.s.templates.filter((t) => t.id !== id); this.persist(); this.emit(); }
    async setSetting(k, v) { this._need(['owner']); this.s.settings[k] = v; this.persist(); this.emit(); }
    async updateProfile(id, patch) {
      const p = this.s.profiles.find((x) => x.id === id), rl = this.role();
      if (('role' in patch || 'active' in patch) && rl !== 'owner') throw new Error('only the owner can change roles');
      if (('role' in patch || 'active' in patch) && id === this.s.meId) throw new Error('owner cannot change his own role');
      Object.assign(p, patch); this.persist(); this.emit();
    }
    async addAttachment(taskId, file, kind) {
      const dataUrl = await new Promise((res) => { const fr = new FileReader(); fr.onload = () => res(fr.result); fr.onerror = () => res(null); fr.readAsDataURL(file); });
      const a = { id: uuid(), task_id: taskId, path: taskId + '/' + file.name, file_name: file.name, size_bytes: file.size, mime: file.type, kind, uploaded_by: this.s.meId, created_at: this.nowIso(), dataUrl };
      this.s.attachments.push(a); this.persist(); this.emit(); return a;
    }
    async attachmentUrl(a) { const f = this.s.attachments.find((x) => x.id === a.id); return f && f.dataUrl ? f.dataUrl : null; }
    async deleteAttachment(a) { this.s.attachments = this.s.attachments.filter((x) => x.id !== a.id); this.persist(); this.emit(); }
    async updateOutbox(id, patch) { const o = this.s.outbox.find((x) => x.id === id); Object.assign(o, patch); this.persist(); this.emit(); }
    async queueEmail(subject, html, to) { this.s.outbox.unshift({ id: uuid(), kind: 'custom', task_id: null, to_email: to || '', subject, html, status: 'pending', created_at: this.nowIso(), handled_at: null }); this.persist(); this.emit(); }


    /* ---- v2: ownership answers, audit, reminders (mirrors schema_v2/v3) ---- */
    _aud(table, rowId, action, changed, o, n) { const p = this.s.profiles.find((x) => x.id === this.s.meId); this.s.audit.push({ id: this.s.audit.length + 1, at: this.nowIso(), actor: this.s.meId, actor_name: p ? p.full_name : null, source: 'app', table_name: table, row_id: rowId, action, changed: changed || null, old_row: o || null, new_row: n || null }); }
    async ackSet(templateId, status, comment) {
      if (this.role() !== 'employee') throw new Error('not allowed');
      const t = this.s.templates.find((x) => x.id === templateId); if (!t || t.assignee !== this.s.meId) throw new Error('not your task');
      if (status !== 'mine' && (comment || '').trim().length < 3) throw new Error('comment required');
      let a = this.s.ack.find((x) => x.template_id === templateId && x.user_id === this.s.meId);
      if (!a) { a = { template_id: templateId, user_id: this.s.meId }; this.s.ack.push(a); a.status = null; a.comment = ''; }
      const changed = a.status !== status || a.comment !== (comment || '');
      a.status = status; a.comment = comment || ''; a.answered_at = this.nowIso();
      a.decision = status === 'mine' ? 'none' : (changed || !a.decision || a.decision === 'none' ? 'pending' : a.decision); a.decision_note = status === 'mine' ? '' : (a.decision_note || '');
      this._aud('sm_ack', templateId, 'update', ['status', 'comment'], null, clone(a)); this.persist(); this.emit(); return clone(a);
    }
    async ackDecide(templateId, userId, decision, note) {
      this._need(['owner', 'manager']);
      const a = this.s.ack.find((x) => x.template_id === templateId && x.user_id === userId); if (!a) throw new Error('no answer to decide on'); if (a.status === 'mine') throw new Error('nothing to decide');
      a.decision = decision; a.decision_note = note || ''; a.decided_by = this.s.meId; a.decided_at = this.nowIso();
      if (decision === 'accepted' && a.status === 'not_mine') {
        const t = this.s.templates.find((x) => x.id === templateId); if (t && t.assignee === userId) t.assignee = null;
        this.s.tasks.filter((x) => x.template_id === templateId && x.assignee === userId && x.status === 'open' && !x.rollover_count).forEach((x) => { x.status = 'cancelled'; x.cancelled_at = this.nowIso(); this._ev(x, 'cancel', 'ليست من اختصاصه — اعتمد أحمد'); });
      }
      this._aud('sm_ack', templateId, 'update', ['decision'], null, clone(a)); this.persist(); this.emit(); return clone(a);
    }

    /* ---- v4: marketplace workspace (mirrors schema_v4) ---- */
    _seedMp() {
      const ag = (this.s.profiles.find((p) => p.scored === false) || {}).id || null, o = this.s.ownerId, n = this.nowIso();
      this.s.mpItems = MP_SEED.map((r, i) => ({ id: uuid(), platform: r[0], title: r[1], detail: r[7], kind: r[2], status: r[3], due_date: r[4], recurring: !!r[5], needs_approval: !!r[6], approval: r[6] ? 'pending' : 'none', approval_by: null, approval_at: null, approval_note: '', created_by: ag, created_at: n, updated_by: ag, updated_at: n }));
      const a = (this.s.profiles.find((p) => p.role === 'employee' && p.full_name.includes('عبد')) || {}).id || o;
      this.s.mpUpdates = [
        { id: uuid(), platform: 'noon', item_id: null, kind: 'update', body: 'اجتماع المتابعة مع مكوك: توثيق العلامة قيد المراجعة عند نون، ننتظر ردّهم.', resolved: false, resolved_by: null, resolved_at: null, created_by: a, author_name: 'عبدالرحمن', created_at: n },
        { id: uuid(), platform: 'amazon', item_id: null, kind: 'request', body: 'طلب من أمازون: تأكيد مقاسات صور الـ Brand Store قبل 17/12.', resolved: false, resolved_by: null, resolved_at: null, created_by: a, author_name: 'عبدالرحمن', created_at: n },
        { id: uuid(), platform: 'trendyol', item_id: null, kind: 'issue', body: 'منتجات غير مفعّلة بسبب نقص الربط مع سلاسة: نحتاج قائمة الأصناف من مكوك.', resolved: false, resolved_by: null, resolved_at: null, created_by: a, author_name: 'عبدالرحمن', created_at: n },
      ];
    }
    _mpCan() { const p = this.s.profiles.find((x) => x.id === this.s.meId), r = this.role(); return ['owner', 'manager', 'viewer'].includes(r) || (r === 'employee' && p && (p.scored === false || p.mp_access)); }
    _mpMgr() { return ['owner', 'manager'].includes(this.role()); }
    _mpAgency() { const p = this.s.profiles.find((x) => x.id === this.s.meId); return this.role() === 'employee' && p && p.scored === false; }
    async mpSaveItem(it) {
      const mgr = this._mpMgr(); if (!(mgr || this._mpAgency())) throw new Error('not allowed');
      const title = (it.title || '').trim(); if (title.length < 3) throw new Error('title required');
      let row = it.id ? this.s.mpItems.find((x) => x.id === it.id) : null; const old = row ? clone(row) : null;
      if (!row) {
        row = { id: uuid(), platform: it.platform, title, detail: '', kind: 'plan', status: 'planned', due_date: null, recurring: false, needs_approval: false, approval: 'none', approval_by: null, approval_at: null, approval_note: '', created_by: this.s.meId, created_at: this.nowIso() };
        this.s.mpItems.push(row);
      }
      const prevStatus = row.status, prevFlag = row.needs_approval;
      ['platform', 'detail', 'kind', 'status', 'due_date', 'recurring'].forEach((k) => { if (it[k] !== undefined) row[k] = it[k]; });
      row.title = title; if (it.needs_approval !== undefined) {
        if (!it.needs_approval && prevFlag && !mgr) throw new Error('only the owner can remove the approval requirement');
        row.needs_approval = !!it.needs_approval;
      }
      if (row.needs_approval && row.approval === 'none') row.approval = 'pending';
      if (!row.needs_approval) { row.approval = 'none'; row.approval_by = row.approval_at = null; }
      if (old && !mgr && old.approval === 'approved' && row.needs_approval && (old.title !== row.title || old.detail !== row.detail)) { row.approval = 'pending'; row.approval_by = row.approval_at = null; }
      if (row.needs_approval && row.approval !== 'approved' && ['in_progress', 'done'].includes(row.status) && (!old || prevStatus !== row.status)) { if (old) Object.assign(row, old); else this.s.mpItems.pop(); throw new Error('needs owner approval'); }
      row.updated_by = this.s.meId; row.updated_at = this.nowIso();
      this._aud('sm_mp_items', row.id, old ? 'update' : 'insert', old ? Object.keys(row).filter((k) => JSON.stringify(row[k]) !== JSON.stringify(old[k]) && !['updated_at', 'updated_by'].includes(k)) : null, old, clone(row));
      this.persist(); this.emit(); return clone(row);
    }
    async mpDecide(id, decision, note) {
      this._need(['owner', 'manager']); const row = this.s.mpItems.find((x) => x.id === id); if (!row || !row.needs_approval) throw new Error('nothing to approve');
      const old = clone(row); row.approval = decision; row.approval_note = (note || '').trim(); row.approval_by = this.s.meId; row.approval_at = this.nowIso(); row.updated_at = this.nowIso();
      this._aud('sm_mp_items', id, 'update', ['approval', 'approval_by', 'approval_at', 'approval_note'], old, clone(row)); this.persist(); this.emit(); return clone(row);
    }
    async mpAddUpdate(u) {
      if (!(['owner', 'manager'].includes(this.role()) || (this.role() === 'employee' && this._mpCan()))) throw new Error('not allowed');
      const body = (u.body || '').trim(); if (body.length < 3) throw new Error('title required');
      const row = { id: uuid(), platform: u.platform, item_id: u.item_id || null, kind: u.kind || 'update', body, resolved: false, resolved_by: null, resolved_at: null, created_by: this.s.meId, author_name: (this.s.profiles.find((x) => x.id === this.s.meId) || {}).full_name || '', created_at: this.nowIso() };
      this.s.mpUpdates.push(row); this._aud('sm_mp_updates', row.id, 'insert', null, null, clone(row)); this.persist(); this.emit(); return clone(row);
    }
    async mpResolve(id, resolved) {
      const row = this.s.mpUpdates.find((x) => x.id === id); if (!row) throw new Error('not found');
      if (!(this._mpMgr() || row.created_by === this.s.meId)) throw new Error('not allowed');
      const old = clone(row); row.resolved = !!resolved; row.resolved_by = resolved ? this.s.meId : null; row.resolved_at = resolved ? this.nowIso() : null;
      this._aud('sm_mp_updates', id, 'update', ['resolved'], old, clone(row)); this.persist(); this.emit(); return clone(row);
    }
    /* ---- v5: tracking & reconciliation (mirrors schema_v5) ---- */
    _seedTrack() {
      const o = this.s.ownerId, n = this.nowIso(); this.s.mpTrack = []; this.s.mpFiles = [];
      for (const [pl, label] of TRACK_PLAT) for (const [tp, title, fin] of TRACK_TOPICS) for (const per of ['2026-11', '2026-12']) {
        const r = { id: uuid(), platform: pl, topic: tp, period: per, title: title.replace('{P}', label), due_date: per === '2026-11' && fin ? '2026-12-20' : null, answer: null, qty: null, amount: null, ref_no: '', email_ref: '', link: '', note: '', answered_by: null, answered_at: null, verified: false, verified_by: null, verified_at: null, verify_note: '', created_by: o, created_at: n, updated_at: n };
        const pf = TRACK_PREFILL[pl + '|' + tp + '|' + per]; if (pf) { r.answer = pf[0]; r.qty = pf[1]; r.amount = pf[2]; r.ref_no = pf[3]; r.note = pf[4]; }
        this.s.mpTrack.push(r);
      }
    }
    _trackCan() { const p = this.s.profiles.find((x) => x.id === this.s.meId), r = this.role(); return ['owner', 'manager', 'viewer'].includes(r) || (r === 'employee' && !!p && p.scored !== false && !!p.mp_access); }
    _trackEvid(r) { return [r.ref_no, r.email_ref, r.link].some((v) => (v || '').trim().length >= 2) || (r.note || '').trim().length >= 3 || this.s.mpFiles.some((f) => f.track_id === r.id); }
    async mpTrackAdd(t) {
      this._need(['owner', 'manager']); const title = (t.title || '').trim(); if (title.length < 3) throw new Error('title required');
      if (t.topic !== 'other' && this.s.mpTrack.some((x) => x.platform === t.platform && x.topic === t.topic && x.period === t.period)) throw new Error('duplicate key');
      const n = this.nowIso(), r = { id: uuid(), platform: t.platform, topic: t.topic || 'other', period: t.period, title, due_date: t.due_date || null, answer: null, qty: null, amount: null, ref_no: '', email_ref: '', link: '', note: '', answered_by: null, answered_at: null, verified: false, verified_by: null, verified_at: null, verify_note: '', created_by: this.s.meId, created_at: n, updated_at: n };
      this.s.mpTrack.push(r); this._aud('sm_mp_track', r.id, 'insert', null, null, clone(r)); this.persist(); this.emit(); return clone(r);
    }
    async mpTrackAnswer(id, a) {
      if (!this._trackCan() || this.role() === 'viewer') throw new Error('not allowed'); const r = this.s.mpTrack.find((x) => x.id === id); if (!r) throw new Error('not found'); const old = clone(r);
      ['answer', 'qty', 'amount', 'ref_no', 'email_ref', 'link', 'note'].forEach((k) => { if (a[k] !== undefined) r[k] = a[k] === '' && ['qty', 'amount', 'answer'].includes(k) ? null : a[k]; });
      if (['yes', 'partial'].includes(r.answer) && !this._trackEvid(r)) { Object.assign(r, old); throw new Error('evidence required'); }
      const changed = ['answer', 'qty', 'amount', 'ref_no', 'email_ref', 'link', 'note'].some((k) => r[k] !== old[k]);
      if (changed) { r.answered_by = this.s.meId; r.answered_at = this.nowIso(); if (old.verified) { r.verified = false; r.verified_by = null; r.verified_at = null; } }
      r.updated_at = this.nowIso(); this._aud('sm_mp_track', id, 'update', ['answer', 'qty', 'amount', 'ref_no', 'email_ref', 'link', 'note'].filter((k) => r[k] !== old[k]), old, clone(r)); this.persist(); this.emit(); return clone(r);
    }
    async mpTrackVerify(id, verified, note) {
      this._need(['owner', 'manager']); const r = this.s.mpTrack.find((x) => x.id === id); if (!r) throw new Error('not found'); if (verified && !r.answer) throw new Error('nothing to verify');
      const old = clone(r); r.verified = !!verified; r.verified_by = verified ? this.s.meId : null; r.verified_at = verified ? this.nowIso() : null; r.verify_note = (note || '').trim(); r.updated_at = this.nowIso();
      this._aud('sm_mp_track', id, 'update', ['verified', 'verify_note'], old, clone(r)); this.persist(); this.emit(); return clone(r);
    }
    async mpTrackEdit(id, patch) {
      this._need(['owner', 'manager']); const r = this.s.mpTrack.find((x) => x.id === id); if (!r) throw new Error('not found'); const old = clone(r);
      ['title', 'due_date'].forEach((k) => { if (patch[k] !== undefined) r[k] = patch[k] === '' ? null : patch[k]; }); r.updated_at = this.nowIso();
      this._aud('sm_mp_track', id, 'update', ['title', 'due_date'], old, clone(r)); this.persist(); this.emit(); return clone(r);
    }
    async mpTrackDelete(id) { this._need(['owner']); this.s.mpTrack = this.s.mpTrack.filter((x) => x.id !== id); this.s.mpFiles = this.s.mpFiles.filter((f) => f.track_id !== id); this.persist(); this.emit(); }
    async mpFileAdd(trackId, file) {
      if (!this._trackCan() || this.role() === 'viewer') throw new Error('not allowed');
      const dataUrl = await new Promise((res) => { const fr = new FileReader(); fr.onload = () => res(fr.result); fr.onerror = () => res(null); fr.readAsDataURL(file); });
      const f = { id: uuid(), track_id: trackId, path: 'mp/' + trackId + '/' + file.name, file_name: file.name, size_bytes: file.size, mime: file.type, uploaded_by: this.s.meId, created_at: this.nowIso(), dataUrl };
      this.s.mpFiles.push(f); this.persist(); this.emit(); return f;
    }
    async mpFileUrl(f) { const x = this.s.mpFiles.find((y) => y.id === f.id); return x && x.dataUrl ? x.dataUrl : null; }
    async mpFileDelete(f) {
      const t = this.s.mpTrack.find((x) => x.id === f.track_id); if (!(this._mpMgr() || (f.uploaded_by === this.s.meId && t && !t.verified))) throw new Error('not allowed');
      this.s.mpFiles = this.s.mpFiles.filter((x) => x.id !== f.id); this.persist(); this.emit();
    }
    async remindersEnqueue(slot) {
      this._need(['owner', 'manager']); const today = K.dayOf(this.nowIso()); if (K.isOff(today, this.s.settings.off_days)) return 0; let n = 0;
      for (const p of this.s.profiles.filter((x) => x.active && x.role === 'employee' && (x.contact_email || '').trim())) {
        const key = 'reminder:' + p.id + ':' + today + ':' + (slot || 'afternoon'); if (this.s.outbox.some((o) => o.dedupe_key === key)) continue;
        const L = this.s.tasks.filter((t) => t.assignee === p.id && ['open', 'in_progress', 'blocked', 'returned'].includes(t.status) && t.task_date <= today); if (!L.length) continue;
        this.s.outbox.unshift({ id: uuid(), kind: 'reminder', task_id: null, to_email: p.contact_email, subject: `[إدارة المتجر][تذكير] لديك ${L.length} مهمة غير منتهية — ${today}`, html: '<div dir="rtl">' + L.map((t) => reviewHtml.esc(t.title)).join('<br>') + '</div>', status: 'pending', dedupe_key: key, created_at: this.nowIso(), handled_at: null }); n++;
      }
      this.persist(); this.emit(); return n;
    }

    /* ---- sample data: ~2 weeks of history produced by the same rules ---- */
    _seed() {
      let seedN = 7; const rnd = () => ((seedN = (seedN * 16807) % 2147483647) / 2147483647);
      const ids = { o: uuid(), a: uuid(), w: uuid(), i: uuid(), m: uuid(), v: uuid(), p: uuid() };
      const profiles = [
        { id: ids.o, full_name: 'أحمد سيد', email: 'ahmed@users.alezz-oud.com', contact_email: '', job_title: 'مدير النمو', role: 'owner', active: true },
        { id: ids.a, full_name: 'عبدالرحمن', email: 'abdulrahman@users.alezz-oud.com', contact_email: '', job_title: 'إشراف المتجر الإلكتروني', role: 'employee', active: true },
        { id: ids.w, full_name: 'محمد علوان', email: 'alwan@users.alezz-oud.com', contact_email: '', job_title: 'الحملات ومتابعة الطلبات', role: 'employee', active: true },
        { id: ids.i, full_name: 'إبراهيم', email: 'ibrahim@users.alezz-oud.com', contact_email: '', job_title: 'تعديلات سلة', role: 'employee', active: true },
        { id: ids.m, full_name: 'مكّوك', email: 'makkook@users.alezz-oud.com', contact_email: '', job_title: 'الماركت بليس', role: 'employee', active: true, scored: false },
        { id: ids.v, full_name: 'المدير التنفيذي (عرض فقط)', email: 'ceo@users.alezz-oud.com', contact_email: '', job_title: '', role: 'viewer', active: true },
        { id: ids.p, full_name: 'موظف جديد (بانتظار الاعتماد)', email: 'new@users.alezz-oud.com', contact_email: '', job_title: '', role: 'pending', active: true },
      ];
      const D = '{0,1,2,3,4}'; const wk = [0, 1, 2, 3, 4];
      const T = (title, cat, who, est, time, o = {}) => ({ id: uuid(), title, description: o.d || '', category: cat, assignee: who, priority: o.p || 'normal', est_minutes: est, due_time: time, weekdays: wk, weight: o.w || 1, needs_review: !!o.r, active: true, sort: 0 });
      const templates = [
        T('مراجعة الطلبات الجديدة والتأكد من اكتمال بياناتها', 'مراجعة الطلبات', ids.a, 45, '10:30', { w: 2 }),
        T('متابعة مرتجعات نما وتحديث حالتها', 'المرتجعات', ids.a, 40, '13:00', { w: 2 }),
        T('تحديث حالات الطلبات المتأخرة مع شركات الشحن', 'متابعة الطلبات', ids.w, 40, '12:00', { w: 2 }),
        T('مراجعة أداء الحملات الإعلانية والإنفاق اليومي', 'الحملات', ids.w, 30, '11:00'),
        T('تنفيذ تعديلات سلة المجدولة وفحصها على الجوال', 'تعديلات سلة', ids.i, 60, '14:00', { w: 2, r: true }),
        T('فحص روابط المنتجات والصور المكسورة', 'المحتوى والمنتجات', ids.i, 25, '15:00'),
      ];
      const s = { ver: 2, meId: ids.o, ownerId: ids.o, evSeq: 0, profiles, templates, tasks: [], events: [], presence: [], attachments: [], outbox: [],
        settings: { scoring_start: '', rollover_penalty_pct: 3, rollover_escalate: true, rework_penalty_pct: 1, penalize_blocked: false, idle_alert_minutes: 45, work_start: '09:00', work_end: '18:00', off_days: [5, 6], review_email: '', app_url: '', target_score: 90 } };
      this.s = s;
      const today = K.todayStr(); const days = K.workingDays(K.addDays(today, -16), K.addDays(today, -1), s.settings.off_days);
      const skill = { [ids.a]: 0.95, [ids.w]: 0.88, [ids.i]: 0.92, [ids.m]: 0.78 };
      const at = (d, h, m) => { const [hh, mm] = [Math.floor(h), Math.round((h % 1) * 60 + (m || 0))]; return new Date(new Date(d + 'T00:00:00Z').getTime() + ((hh - 3) * 60 + mm) * 60000).toISOString(); };
      const rq = ['إغلاق مرتجعات الأسبوع', 'تحديث أسعار عرض 199', 'مراجعة صفحة الهبوط', 'تجهيز شيت الماركت بليس', 'متابعة شحنات الأمس'];
      let rqi = 0;
      for (const d of days) {
        this._now = at(d, 9, 0);
        this.s.meId = ids.o;
        // generate (bypass weekday check by calling internal)
        for (const tp of templates) { const row = { id: uuid(), kind: 'daily', template_id: tp.id, title: tp.title, description: '', category: tp.category, priority: 'normal', assignee: tp.assignee, requested_by: ids.o, origin_date: d, task_date: d, due_date: d, due_time: tp.due_time, est_minutes: tp.est_minutes, weight: tp.weight, needs_review: tp.needs_review, status: 'open', block_reason: null, output_text: null, output_link: null, review_note: null, rollover_count: 0, return_count: 0, started_at: null, done_at: null, submitted_at: null, closed_at: null, closed_by: null, cancelled_at: null, created_at: this._now, updated_at: this._now, updated_by: null }; s.tasks.push(row); this._ev(row, 'created', row.title, 0, ids.o, d); }
        if (rnd() > 0.35) { const who = [ids.a, ids.w, ids.i][Math.floor(rnd() * 3)]; const t = { id: uuid(), kind: 'request', template_id: null, title: rq[rqi++ % rq.length], description: '', category: 'أخرى', priority: 'normal', assignee: who, requested_by: ids.o, origin_date: d, task_date: d, due_date: d, due_time: null, est_minutes: 60, weight: 1, needs_review: true, status: 'open', block_reason: null, output_text: null, output_link: null, review_note: null, rollover_count: 0, return_count: 0, started_at: null, done_at: null, submitted_at: null, closed_at: null, closed_by: null, cancelled_at: null, created_at: this._now, updated_at: this._now, updated_by: ids.o }; s.tasks.push(t); this._ev(t, 'assign', t.title, 0, ids.o, d); }
        // rollover from previous days
        this.s.meId = ids.o; this._now = at(d, 9, 1); this._sync_rollover(d);
        // each active task: work it
        for (const t of s.tasks.filter((x) => x.task_date === d && ['open', 'returned'].includes(x.status))) {
          const who = t.assignee; this.s.meId = who;
          if (rnd() < skill[who] + (t.rollover_count ? 0.05 : 0)) {
            const h = 9.5 + rnd() * 7; this._now = at(d, h); const st = t.status; this._ev(t, 'start', '', 0, who, d); t.status = 'in_progress'; t.started_at = t.started_at || this._now;
            this._now = at(d, h + (t.est_minutes || 30) / 60 * (0.6 + rnd() * 0.8)); t.done_at = t.done_at || this._now; t.submitted_at = this._now; t.output_text = 'تم التنفيذ (بيانات تجريبية)';
            if (t.needs_review) { t.status = 'submitted'; this._ev(t, 'submit', '', 0, who, d); this._now = at(d, h + 1 + rnd() * 6); this.s.meId = ids.o; if (rnd() < 0.12) { t.status = 'returned'; t.return_count++; t.review_note = 'ينقص توضيح'; this._ev(t, 'return', 'ينقص توضيح', -1, ids.o, d); } else { t.status = 'closed'; t.closed_at = this._now; t.closed_by = ids.o; this._ev(t, 'close', 'اعتماد', 0, ids.o, d); } }
            else { t.status = 'closed'; t.closed_at = this._now; t.closed_by = who; this._ev(t, 'close', 'إغلاق ذاتي', 0, who, d); }
          }
        }
      }
      // today: partial progress
      this._now = null; this.s.meId = ids.o; const nowIso = new Date().toISOString();
      this._sync_rollover(today);
      for (const tp of templates) { const row = { id: uuid(), kind: 'daily', template_id: tp.id, title: tp.title, description: '', category: tp.category, priority: 'normal', assignee: tp.assignee, requested_by: ids.o, origin_date: today, task_date: today, due_date: today, due_time: tp.due_time, est_minutes: tp.est_minutes, weight: tp.weight, needs_review: tp.needs_review, status: 'open', block_reason: null, output_text: null, output_link: null, review_note: null, rollover_count: 0, return_count: 0, started_at: null, done_at: null, submitted_at: null, closed_at: null, closed_by: null, cancelled_at: null, created_at: nowIso, updated_at: nowIso, updated_by: null }; s.tasks.push(row); this._ev(row, 'created', row.title, 0, ids.o); }
      const req = (title, who, cat, desc) => { const t = { id: uuid(), kind: 'request', template_id: null, title, description: desc || '', category: cat, priority: 'high', assignee: who, requested_by: ids.o, origin_date: today, task_date: today, due_date: today, due_time: null, est_minutes: 45, weight: 1, needs_review: true, status: 'open', block_reason: null, output_text: null, output_link: null, review_note: null, rollover_count: 0, return_count: 0, started_at: null, done_at: null, submitted_at: null, closed_at: null, closed_by: null, cancelled_at: null, created_at: nowIso, updated_at: nowIso, updated_by: ids.o }; s.tasks.push(t); this._ev(t, 'assign', title, 0, ids.o); return t; };
      const r1 = req('إغلاق مرتجعات نما غير المغلقة (طلب تجريبي)', ids.a, 'المرتجعات', 'ارفق شيت المطابقة في المُخرَج.');
      const r2 = req('مراجعة صفحة عرض 199 على الجوال (طلب تجريبي)', ids.i, 'تعديلات سلة');
      const mine = (who) => s.tasks.filter((t) => t.assignee === who && t.task_date === today && t.status === 'open' && t.kind === 'daily');
      const A = mine(ids.a)[0]; if (A) { this.s.meId = ids.a; const p = new Date(Date.now() - 12 * 60000).toISOString(); this._now = p; A.status = 'in_progress'; A.started_at = p; this._ev(A, 'start', '', 0, ids.a); }
      const W = mine(ids.w)[0]; if (W) { this.s.meId = ids.w; this._now = new Date(Date.now() - 50 * 60000).toISOString(); this._ev(W, 'start', '', 0, ids.w); this._now = new Date(Date.now() - 20 * 60000).toISOString(); W.status = 'closed'; W.done_at = W.closed_at = W.submitted_at = this._now; W.closed_by = ids.w; W.output_text = 'تم'; this._ev(W, 'close', 'إغلاق ذاتي', 0, ids.w); }
      const Iw = r2; this.s.meId = ids.i; this._now = new Date(Date.now() - 95 * 60000).toISOString(); this._ev(Iw, 'start', '', 0, ids.i); this._now = new Date(Date.now() - 70 * 60000).toISOString(); Iw.status = 'submitted'; Iw.done_at = Iw.submitted_at = this._now; Iw.output_text = 'تم الفحص على آيفون وأندرويد: لا مشاكل. (بيانات تجريبية)'; this._ev(Iw, 'submit', '', 0, ids.i);
      s.outbox.unshift({ id: uuid(), kind: 'review', task_id: Iw.id, to_email: '', subject: `[إدارة المتجر][مراجعة] ${Iw.title} — إبراهيم`, html: reviewHtml('إبراهيم', Iw, ''), status: 'pending', created_at: this._now, handled_at: null });
      const M = mine(ids.m)[0]; if (M) { this.s.meId = ids.m; this._now = new Date(Date.now() - 30 * 60000).toISOString(); M.status = 'blocked'; M.block_reason = 'بانتظار رد دعم المنصة'; this._ev(M, 'block', M.block_reason, 0, ids.m); }
      for (const [u, mins] of [[ids.a, 1], [ids.w, 3], [ids.i, 2], [ids.m, 41]]) s.presence.push({ user_id: u, last_seen: new Date(Date.now() - mins * 60000).toISOString(), current_task: u === ids.a && A ? A.id : null });
      /* demo on a weekend: keep the sample live by treating every day as a working day */
      if (K.isOff(today, s.settings.off_days)) { s.settings.off_days = []; s.demoNote = true; }
      this._now = null; this.s.meId = ids.o; return s;
    }
    _sync_rollover(d) { const bak = this.s.tasks.filter((t) => ['open', 'in_progress', 'blocked', 'returned'].includes(t.status) && t.task_date < d); const st = this.s.settings, base = st.rollover_penalty_pct; for (const r of bak) { let k = r.rollover_count; for (let x = r.task_date; x < d; x = K.addDays(x, 1)) { if (K.isOff(x, st.off_days)) continue; k++; const pts = r.due_date && r.due_date > x ? 0 : r.status === 'blocked' ? 0 : base * Math.min(k, 3); this.s.events.push({ id: ++this.s.evSeq, task_id: r.id, user_id: null, subject_id: r.assignee, at: this._now || new Date().toISOString(), day: x, kind: 'rollover', note: `لم تُغلق في يوم ${x} — ترحيل رقم ${k}`, points: -pts }); } r.task_date = d; r.rollover_count = k; if (r.status === 'in_progress') r.status = 'open'; } }
  }

  function reviewHtml(who, t, url) {
    const e = reviewHtml.esc;
    return reviewHtml.build(who, t, url, e);
  }
  reviewHtml.esc = (x) => String(x == null ? '' : x).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  reviewHtml.build = function (who, t, url, e) {
    const _unused = (x) => String(x == null ? '' : x).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
    return `<div dir="rtl" style="font-family:Tahoma,Segoe UI,Arial;font-size:14px;line-height:1.7"><p>السلام عليكم أحمد،</p><p><b>${e(who)}</b> أنهى المهمة التالية وهي <b>بانتظار مراجعتك</b> قبل الإغلاق:</p><table dir="rtl" cellpadding="6" style="border-collapse:collapse;border:1px solid #ddd5c6"><tr><td><b>المهمة</b></td><td>${e(t.title)}</td></tr><tr><td><b>التصنيف</b></td><td>${e(t.category)}</td></tr><tr><td><b>المُخرَج</b></td><td>${e(t.output_text || '—').replace(/\n/g, '<br>')}</td></tr><tr><td><b>الرابط</b></td><td>${e(t.output_link || '—')}</td></tr><tr><td><b>مرات الترحيل</b></td><td>${t.rollover_count}</td></tr></table><p>للاعتماد أو الإرجاع: <a href="${e(url || '#')}">افتح النظام ← المراجعة</a></p><p style="color:#888;font-size:12px">رسالة آلية من نظام إدارة المتجر الإلكتروني — العز للعود</p></div>`;
  }

  /* ============================== SUPABASE ============================== */
  class SupaBackend {
    constructor(cfg) {
      this.mode = 'live'; this.cfg = cfg; this.listeners = []; this.urlCache = {};
      this.sb = G.supabase.createClient(cfg.SUPABASE_URL, cfg.SUPABASE_ANON_KEY, { auth: { persistSession: true, autoRefreshToken: true, storageKey: 'sm-auth' } });
    }
    emitDebounced() { clearTimeout(this._t); this._t = setTimeout(() => this.listeners.forEach((f) => f()), 400); }
    subscribe(cb) {
      this.listeners.push(cb);
      if (!this._ch) {
        this._ch = this.sb.channel('sm-live');
        ['sm_tasks', 'sm_events', 'sm_presence', 'sm_outbox', 'sm_mp_items', 'sm_mp_updates'].forEach((t) => this._ch.on('postgres_changes', { event: '*', schema: 'public', table: t }, () => this.emitDebounced()));
        this._ch.subscribe();
      }
      return () => (this.listeners = this.listeners.filter((f) => f !== cb));
    }
    email(u) { u = (u || '').trim().toLowerCase(); if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(u)) throw new Error('valid email required'); return u; }
    async init() {
      const { data } = await this.sb.auth.getSession(); if (!data.session) return null; return this._profile(data.session.user);
    }
    async _profile(user) {
      const { data, error } = await this.sb.from('sm_profiles').select('*').eq('id', user.id).maybeSingle();
      if (error) throw error; return { user: { id: user.id }, profile: data || { id: user.id, role: 'pending', full_name: '' } };
    }
    async signIn(u, pw) { const { data, error } = await this.sb.auth.signInWithPassword({ email: this.email(u), password: pw }); if (error) throw error; return this._profile(data.user); }
    async signUp(u, pw, name) {
      const { data, error } = await this.sb.auth.signUp({ email: this.email(u), password: pw, options: { data: { full_name: name } } });
      if (error) throw error; if (!data.session) throw new Error('تم إنشاء الحساب لكن تأكيد البريد مفعّل في Supabase — أوقفه (Confirm email = OFF).');
      return this._profile(data.user);
    }
    async signOut() { try { await this.sb.rpc('sm_mark_logout'); } catch (e) {} await this.sb.auth.signOut(); }
    async _all(q) { const out = []; for (let from = 0; ; from += 1000) { const { data, error } = await q().range(from, from + 999); if (error) throw error; out.push(...data); if (data.length < 1000) break; } return out; }
    async loadAll(fromDay) {
      const sb = this.sb; const open = '(open,in_progress,blocked,submitted,returned)';
      const [profiles, templates, settingsRows, presence, tasks, events, attachments, outbox, ack, audit, mpItems, mpUpdates, mpTrack, mpFiles, presDay] = await Promise.all([
        this._all(() => sb.from('sm_profiles').select('*').order('created_at')),
        this._all(() => sb.from('sm_templates').select('*').order('sort')),
        this._all(() => sb.from('sm_settings').select('*')),
        this._all(() => sb.from('sm_presence').select('*')),
        this._all(() => sb.from('sm_tasks').select('*').or(`origin_date.gte.${fromDay},task_date.gte.${fromDay},status.in.${open}`).order('created_at')),
        this._all(() => sb.from('sm_events').select('*').gte('day', fromDay).order('id')),
        this._all(() => sb.from('sm_attachments').select('*').gte('created_at', fromDay + 'T00:00:00Z').order('created_at')),
        this._all(() => sb.from('sm_outbox').select('*').order('created_at', { ascending: false }).limit(300)).catch(() => []),
        this._all(() => sb.from('sm_ack').select('*')).catch(() => []),
        sb.from('sm_audit').select('*').order('id', { ascending: false }).limit(300).then((r) => r.data || []).catch(() => []),
        this._all(() => sb.from('sm_mp_items').select('*').order('created_at')).catch(() => []),
        this._all(() => sb.from('sm_mp_updates').select('*').order('created_at', { ascending: false }).limit(500)).catch(() => []),
        this._all(() => sb.from('sm_mp_track').select('*').order('period', { ascending: false }).order('platform')).catch(() => []),
        this._all(() => sb.from('sm_mp_files').select('*').order('created_at')).catch(() => []),
        this._all(() => sb.from('sm_presence_day').select('*').gte('day', fromDay).order('day')).catch(() => []),
      ]);
      const settings = {}; settingsRows.forEach((r) => (settings[r.key] = r.value));
      return { profiles, templates, settings, presence, presDay, tasks, events, attachments, outbox, ack, audit, mpItems, mpUpdates, mpTrack, mpFiles };
    }
    async createTask(t) {
      const row = { kind: 'request', title: t.title, description: t.description || '', category: t.category || 'أخرى', priority: t.priority || 'normal', assignee: t.assignee, due_date: t.due_date || K.todayStr(), due_time: t.due_time || null, est_minutes: t.est_minutes || null, weight: t.weight || 1, needs_review: t.needs_review !== false };
      const { data, error } = await this.sb.from('sm_tasks').insert(row).select().single(); if (error) throw error; return data;
    }
    async updateTask(id, patch) { const { data, error } = await this.sb.from('sm_tasks').update(patch).eq('id', id).select().single(); if (error) throw error; return data; }
    async deleteTask(id) { const { error } = await this.sb.from('sm_tasks').delete().eq('id', id); if (error) throw error; }
    async taskAction(id, action, o = {}) { const { data, error } = await this.sb.rpc('sm_task_action', { p_task: id, p_action: action, p_note: o.note ?? null, p_output: o.output ?? null, p_link: o.link ?? null }); if (error) throw error; return data; }
    async comment(id, text) { const { error } = await this.sb.rpc('sm_comment', { p_task: id, p_text: text }); if (error) throw error; }
    async checkin(kind, note) { const { error } = await this.sb.rpc('sm_checkin', { p_kind: kind, p_note: note || '' }); if (error) throw error; }
    async eod(note, html) { const { error } = await this.sb.rpc('sm_eod', { p_note: note, p_html: html || null }); if (error) throw error; }
    async ping(taskId) { await this.sb.rpc('sm_ping', { p_task: taskId || null }); }
    async heartbeat(visible, taskId) { const { error } = await this.sb.rpc('sm_heartbeat', { p_visible: !!visible, p_task: taskId || null }); if (error) throw error; }
    async markLogout() { await this.sb.rpc('sm_mark_logout'); }
    async rosterAdd(o) { const { data, error } = await this.sb.rpc('sm_roster_add', { p_name: o.name, p_email: o.email || null, p_job: o.job || '', p_role: o.role || 'employee', p_scored: o.scored !== false, p_mp: !!o.mp }); if (error) throw error; return data; }
    async rosterUpdate(id, o) { const { error } = await this.sb.rpc('sm_roster_update', { p_id: id, p_name: o.name || '', p_email: o.email || null, p_job: o.job || '' }); if (error) throw error; }
    async claimRoster(rosterId, accountId) { const { error } = await this.sb.rpc('sm_claim_roster', { p_roster: rosterId, p_account: accountId }); if (error) throw error; }
    async generateToday() { const { data, error } = await this.sb.rpc('sm_generate_today'); if (error) throw error; return data; }
    async rollover() { const { data, error } = await this.sb.rpc('sm_rollover'); if (error) throw error; return data; }
    async saveTemplate(t) { const row = { ...t }; if (!row.id) delete row.id; const { error } = await this.sb.from('sm_templates').upsert(row); if (error) throw error; }
    async deleteTemplate(id) { const { error } = await this.sb.from('sm_templates').delete().eq('id', id); if (error) throw error; }
    async setSetting(k, v) { const { error } = await this.sb.from('sm_settings').upsert({ key: k, value: v }); if (error) throw error; }
    async updateProfile(id, patch) { const { error } = await this.sb.from('sm_profiles').update(patch).eq('id', id); if (error) throw error; }
    async addAttachment(taskId, file, kind) {
      if (file.size > 10 * 1024 * 1024) throw new Error('الحد الأقصى للملف 10 ميغابايت.');
      file = await compressImage(file);
      const safe = file.name.replace(/[^\w.\-؀-ۿ]+/g, '_').slice(-80); const path = `${taskId}/${Date.now().toString(36)}-${safe}`;
      const up = await this.sb.storage.from('sm-attachments').upload(path, file, { contentType: file.type || 'application/octet-stream' }); if (up.error) throw up.error;
      const { data, error } = await this.sb.from('sm_attachments').insert({ task_id: taskId, path, file_name: file.name, size_bytes: file.size, mime: file.type, kind }).select().single(); if (error) throw error; return data;
    }
    async attachmentUrl(a) {
      const c = this.urlCache[a.path]; if (c && c.exp > Date.now()) return c.url;
      const { data, error } = await this.sb.storage.from('sm-attachments').createSignedUrl(a.path, 3600); if (error) throw error;
      this.urlCache[a.path] = { url: data.signedUrl, exp: Date.now() + 3000 * 1000 }; return data.signedUrl;
    }
    async deleteAttachment(a) { await this.sb.storage.from('sm-attachments').remove([a.path]); const { error } = await this.sb.from('sm_attachments').delete().eq('id', a.id); if (error) throw error; }
    async updateOutbox(id, patch) { const { error } = await this.sb.from('sm_outbox').update(patch).eq('id', id); if (error) throw error; }
    async ackSet(templateId, status, comment) { const { data, error } = await this.sb.rpc('sm_ack_set', { p_template: templateId, p_status: status, p_comment: comment || '' }); if (error) throw error; return data; }
    async ackDecide(templateId, userId, decision, note) { const { data, error } = await this.sb.rpc('sm_ack_decide', { p_template: templateId, p_user: userId, p_decision: decision, p_note: note || '' }); if (error) throw error; return data; }
    async mpSaveItem(it) {
      const row = {}; ['platform', 'title', 'detail', 'kind', 'status', 'due_date', 'recurring', 'needs_approval'].forEach((k) => { if (it[k] !== undefined) row[k] = it[k]; });
      if (row.title !== undefined) row.title = (row.title || '').trim(); if (row.due_date === '') row.due_date = null;
      const q = it.id ? this.sb.from('sm_mp_items').update(row).eq('id', it.id) : this.sb.from('sm_mp_items').insert(row);
      const { data, error } = await q.select().single(); if (error) throw error; return data;
    }
    async mpDecide(id, decision, note) { const { data, error } = await this.sb.from('sm_mp_items').update({ approval: decision, approval_note: (note || '').trim() }).eq('id', id).select().single(); if (error) throw error; return data; }
    async mpAddUpdate(u) { const { data, error } = await this.sb.from('sm_mp_updates').insert({ platform: u.platform, item_id: u.item_id || null, kind: u.kind || 'update', body: (u.body || '').trim() }).select().single(); if (error) throw error; return data; }
    async mpResolve(id, resolved) { const { data, error } = await this.sb.from('sm_mp_updates').update({ resolved: !!resolved }).eq('id', id).select().single(); if (error) throw error; return data; }
    async mpTrackAdd(t) { const { data, error } = await this.sb.from('sm_mp_track').insert({ platform: t.platform, topic: t.topic || 'other', period: t.period, title: (t.title || '').trim(), due_date: t.due_date || null }).select().single(); if (error) throw error; return data; }
    async mpTrackAnswer(id, a) {
      const row = {}; ['answer', 'qty', 'amount', 'ref_no', 'email_ref', 'link', 'note'].forEach((k) => { if (a[k] !== undefined) row[k] = (a[k] === '' && ['qty', 'amount', 'answer'].includes(k)) ? null : a[k]; });
      const { data, error } = await this.sb.from('sm_mp_track').update(row).eq('id', id).select().single(); if (error) throw error; return data;
    }
    async mpTrackVerify(id, verified, note) { const { data, error } = await this.sb.from('sm_mp_track').update({ verified: !!verified, verify_note: (note || '').trim() }).eq('id', id).select().single(); if (error) throw error; return data; }
    async mpTrackEdit(id, patch) { const row = {}; if (patch.title !== undefined) row.title = patch.title; if (patch.due_date !== undefined) row.due_date = patch.due_date || null; const { data, error } = await this.sb.from('sm_mp_track').update(row).eq('id', id).select().single(); if (error) throw error; return data; }
    async mpTrackDelete(id) { const { error } = await this.sb.from('sm_mp_track').delete().eq('id', id); if (error) throw error; }
    async mpFileAdd(trackId, file) {
      if (file.size > 10 * 1024 * 1024) throw new Error('الحد الأقصى للملف 10 ميغابايت.');
      file = await compressImage(file);
      const safe = file.name.replace(/[^\w.\-؀-ۿ]+/g, '_').slice(-80); const path = `mp/${trackId}/${Date.now().toString(36)}-${safe}`;
      const up = await this.sb.storage.from('sm-attachments').upload(path, file, { contentType: file.type || 'application/octet-stream' }); if (up.error) throw up.error;
      const { data, error } = await this.sb.from('sm_mp_files').insert({ track_id: trackId, path, file_name: file.name, size_bytes: file.size, mime: file.type }).select().single(); if (error) throw error; return data;
    }
    async mpFileUrl(f) {
      const c = this.urlCache[f.path]; if (c && c.exp > Date.now()) return c.url;
      const { data, error } = await this.sb.storage.from('sm-attachments').createSignedUrl(f.path, 3600); if (error) throw error;
      this.urlCache[f.path] = { url: data.signedUrl, exp: Date.now() + 3000 * 1000 }; return data.signedUrl;
    }
    async mpFileDelete(f) { await this.sb.storage.from('sm-attachments').remove([f.path]); const { error } = await this.sb.from('sm_mp_files').delete().eq('id', f.id); if (error) throw error; }
    async remindersEnqueue(slot) { const { data, error } = await this.sb.rpc('sm_reminders_enqueue', { p_slot: slot || 'afternoon' }); if (error) throw error; return data; }
    async queueEmail(subject, html, to) { const { error } = await this.sb.from('sm_outbox').insert({ kind: 'custom', subject, html, to_email: to || '' }); if (error) throw error; }
  }

  async function compressImage(file) {
    if (!/^image\/(jpe?g|png|webp)$/.test(file.type) || file.size < 1.2 * 1024 * 1024) return file;
    try {
      const bmp = await createImageBitmap(file); const r = Math.min(1, 1800 / Math.max(bmp.width, bmp.height));
      const c = document.createElement('canvas'); c.width = Math.round(bmp.width * r); c.height = Math.round(bmp.height * r); c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
      const blob = await new Promise((res) => c.toBlob(res, 'image/jpeg', 0.82)); if (!blob || blob.size >= file.size) return file;
      return new File([blob], file.name.replace(/\.\w+$/, '') + '.jpg', { type: 'image/jpeg' });
    } catch (e) { return file; }
  }

  G.SMStore = { DemoBackend, SupaBackend, arErr, uuid, reviewHtml, TRACK_TOPICS, TRACK_PLAT };
})(window);
