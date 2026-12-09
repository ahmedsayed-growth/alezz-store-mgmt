/* KPI engine — pure functions (no DOM). Same rules shown to users on the Settings page. */
(function (G) {
  const TZ = 'Asia/Riyadh';
  const fmt = new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' });
  const fmtT = new Intl.DateTimeFormat('en-GB', { timeZone: TZ, hour: '2-digit', minute: '2-digit', hour12: false });
  const dayOf = (ts) => (ts ? fmt.format(new Date(ts)) : null);
  const todayStr = () => fmt.format(new Date());
  const timeOf = (ts) => fmtT.format(new Date(ts));
  const addDays = (d, n) => { const t = new Date(d + 'T00:00:00Z'); t.setUTCDate(t.getUTCDate() + n); return t.toISOString().slice(0, 10); };
  const dow = (d) => new Date(d + 'T00:00:00Z').getUTCDay();
  const isOff = (d, off) => (off || []).includes(dow(d));
  const range = (from, to) => { const a = []; for (let d = from; d <= to; d = addDays(d, 1)) a.push(d); return a; };
  const workingDays = (from, to, off) => range(from, to).filter((d) => !isOff(d, off));
  const num = (x, def = 0) => (x === null || x === undefined || x === '' || isNaN(+x) ? def : +x);
  const round1 = (x) => Math.round(x * 10) / 10;

  /* A task counts in a person's plan on day d if it exists, is not cancelled before d, is not yet
     "done" before d, and is already due (a task due next week does not hurt today's score). */
  function present(t, d) {
    if (!t.assignee) return false;
    if (t.origin_date > d) return false;
    const cd = dayOf(t.cancelled_at); if (cd && cd <= d) return false;
    const dd = dayOf(t.done_at);
    if (dd && dd < d) return false;
    if (t.due_date && t.due_date > d && dd !== d) return false;
    return true;
  }

  const cfg = { off: [5, 6] };
  const configure = (o) => Object.assign(cfg, o);
  function dayScore(userId, d, tasks, events) {
    if (isOff(d, cfg.off)) return { day: d, planned: 0, done: 0, base: null, deduct: 0, score: null, rollovers: 0, returns: 0 };
    let planned = 0, done = 0;
    for (const t of tasks) {
      if (t.assignee !== userId || !present(t, d)) continue;
      const w = num(t.weight, 1);
      planned += w;
      if (dayOf(t.done_at) === d) done += w;
    }
    let deduct = 0, rollovers = 0, returns = 0;
    for (const e of events) {
      if (e.subject_id !== userId || e.day !== d) continue;
      if (e.kind === 'rollover') { if (num(e.points) < 0) rollovers++; }
      if (e.kind === 'return') returns++;
      if (num(e.points) < 0) deduct += -num(e.points);
    }
    const base = planned > 0 ? (done / planned) * 100 : null;
    const score = base === null ? null : Math.max(0, round1(base - deduct));
    return { day: d, planned, done, base: base === null ? null : round1(base), deduct: round1(deduct), score, rollovers, returns };
  }

  /* Active work sessions from the event log: start → next stop-like event of the same task. */
  function sessions(events, cfg) {
    const byTask = {};
    events.filter((e) => e.task_id && ['start', 'pause', 'block', 'submit', 'close', 'rollover', 'cancel', 'return'].includes(e.kind))
      .sort((a, b) => new Date(a.at) - new Date(b.at))
      .forEach((e) => (byTask[e.task_id] = byTask[e.task_id] || []).push(e));
    const out = []; const cap = (cfg && cfg.capMinutes) || 240;
    for (const [taskId, list] of Object.entries(byTask)) {
      let open = null;
      for (const e of list) {
        if (e.kind === 'start') { if (open) out.push(mk(open, e.at, taskId, cap)); open = e; }
        else if (open) { out.push(mk(open, e.at, taskId, cap)); open = null; }
      }
      if (open) out.push(mk(open, (cfg && cfg.now) || new Date().toISOString(), taskId, cap, true));
    }
    return out.sort((a, b) => new Date(a.start) - new Date(b.start));
  }
  function mk(startEv, endAt, taskId, cap, live) {
    let s = new Date(startEv.at).getTime(), e = new Date(endAt).getTime();
    const capped = e - s > cap * 60000; if (capped) e = s + cap * 60000;
    return { taskId, user: startEv.subject_id, start: new Date(s).toISOString(), end: new Date(e).toISOString(), minutes: Math.max(0, Math.round((e - s) / 60000)), live: !!live && !capped, capped };
  }

  function summary(userId, from, to, ctx) {
    const { tasks, events, off } = ctx;
    const days = workingDays(from, to, off).map((d) => dayScore(userId, d, tasks, events)).filter((x) => x.planned > 0);
    const scores = days.filter((x) => x.score !== null).map((x) => x.score);
    const avg = scores.length ? round1(scores.reduce((a, b) => a + b, 0) / scores.length) : null;
    const mine = tasks.filter((t) => t.assignee === userId);
    const inRange = (ts) => { const d = dayOf(ts); return d && d >= from && d <= to; };
    const doneT = mine.filter((t) => inRange(t.done_at));
    const onTime = doneT.filter((t) => !t.due_date || dayOf(t.done_at) <= t.due_date).length;
    const cycles = doneT.filter((t) => t.kind === 'request').map((t) => (new Date(t.done_at) - new Date(t.created_at)) / 3600000);
    const resp = [];
    for (const t of mine.filter((t) => t.kind === 'request' && inRange(t.created_at))) {
      const st = events.filter((e) => e.task_id === t.id && e.kind === 'start').sort((a, b) => new Date(a.at) - new Date(b.at))[0];
      if (st) resp.push((new Date(st.at) - new Date(t.created_at)) / 60000);
    }
    const evs = events.filter((e) => e.subject_id === userId && e.day >= from && e.day <= to);
    const rollovers = evs.filter((e) => e.kind === 'rollover' && num(e.points) < 0).length;
    const returns = evs.filter((e) => e.kind === 'return').length;
    const penalty = round1(evs.reduce((a, e) => a + (num(e.points) < 0 ? -num(e.points) : 0), 0));
    const sess = sessions(events.filter((e) => e.subject_id === userId), ctx).filter((s) => dayOf(s.start) >= from && dayOf(s.start) <= to);
    const activeMin = sess.reduce((a, s) => a + s.minutes, 0);
    const avgOf = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : null);
    const doneW = days.reduce((a, x) => a + x.done, 0), planW = days.reduce((a, x) => a + x.planned, 0);
    return {
      userId, days, avgScore: avg, doneTasks: doneT.length, plannedW: planW, doneW,
      completionPct: planW ? round1((doneW / planW) * 100) : null,
      onTimePct: doneT.length ? round1((onTime / doneT.length) * 100) : null,
      rollovers, returns, penalty, activeMin,
      avgCycleH: avgOf(cycles) === null ? null : round1(avgOf(cycles)),
      avgRespMin: avgOf(resp) === null ? null : Math.round(avgOf(resp)),
      open: mine.filter((t) => ['open', 'in_progress', 'blocked', 'returned'].includes(t.status)).length,
    };
  }

  /* Ahmed's own SLA: how long finished work waits for his review. */
  function reviewWait(tasks, now) {
    const waits = tasks.filter((t) => t.submitted_at || (t.status === 'closed' && t.needs_review && t.closed_at && t.done_at)).map((t) => {
      const s = new Date(t.status === 'submitted' ? t.submitted_at : t.done_at).getTime();
      const e = t.status === 'submitted' ? new Date(now).getTime() : new Date(t.closed_at).getTime();
      return { id: t.id, hours: Math.max(0, (e - s) / 3600000), pending: t.status === 'submitted' };
    });
    const done = waits.filter((w) => !w.pending);
    return { pending: waits.filter((w) => w.pending), avgHours: done.length ? round1(done.reduce((a, w) => a + w.hours, 0) / done.length) : null };
  }


  /* Does a template fire on calendar day d? (mirrors _sm_generate in schema_v2.sql) */
  function cadenceHit(tp, d, off) {
    const c = tp.cadence || 'daily'; if (c === 'asneeded') return false;
    if (c === 'daily') return (tp.weekdays || []).includes(dow(d));
    if (c === 'weekly') return dow(d) === (tp.cadence_day == null ? 4 : +tp.cadence_day);
    const [y, m] = d.split('-').map(Number), last = new Date(Date.UTC(y, m, 0)).getUTCDate();
    const cd = Math.min(Math.max(+tp.cadence_day || 1, 1), last);
    let x = `${y}-${String(m).padStart(2, '0')}-${String(cd).padStart(2, '0')}`, i = 0;
    while (isOff(x, off) && i < 14) { x = addDays(x, 1); i++; }
    if (c === 'monthly') return d === x;
    if (c === 'quarterly') return [1, 4, 7, 10].includes(m) && d === x;
    return false;
  }

  /* Shift of one person on one day, from check-in / check-out events (idempotent pairs). */
  function shift(userId, day, events, nowMs) {
    const ev = events.filter((e) => (e.subject_id === userId || e.user_id === userId) && e.day === day && ['checkin', 'checkout'].includes(e.kind)).sort((a, b) => new Date(a.at) - new Date(b.at));
    let first = null, last = null, openSince = null, ms = 0;
    for (const e of ev) {
      const t = new Date(e.at).getTime();
      if (e.kind === 'checkin') { if (openSince == null) { openSince = t; if (first == null) first = t; } }
      else if (openSince != null) { ms += t - openSince; last = t; openSince = null; }
    }
    const now = nowMs == null ? Date.now() : nowMs;
    return { started: first != null, first, last, open: openSince != null, openSince, baseMs: ms, totalMs: ms + (openSince != null ? Math.max(0, now - openSince) : 0) };
  }

  G.KPI = { cadenceHit, shift, configure, dayOf, timeOf, todayStr, addDays, dow, isOff, range, workingDays, present, dayScore, sessions, summary, reviewWait, round1, num, TZ };
  if (typeof module !== 'undefined') module.exports = G.KPI;
})(typeof window !== 'undefined' ? window : globalThis);
