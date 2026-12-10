/* UI docs — "العقود والمستندات": OWNER-ONLY archive of contracts, documents and links, clause search and an AI agent.
   Loaded after ui-v7.js. Data is fetched lazily when the page opens (never part of the shared loadAll).
   Backends: Supabase (tables sm_documents / sm_doc_chunks / sm_doc_chat / sm_doc_log, bucket sm-documents, Edge Function doc-agent)
   or a localStorage demo store. The AI agent is optional: without it the page still does Arabic-aware clause search and
   rule-based key-term extraction, and says so. */
(function (G) {
  const SM = G.SM, S = SM.S, U = SM.u, A = SM.act, F = SM.forms, P = SM.pages, C = SM.chg;
  const { html, raw, esc, run, toast, openModal, closeModal, $ } = U;
  const owner = () => S.role === 'owner';

  const CATS = { shipping: ['الشحن واللوجستيات', '🚚'], warehouse: ['التخزين والتنفيذ', '🏭'], payments: ['المدفوعات', '💳'], marketplace: ['الأسواق', '🛒'], agency: ['الوكالات والتصميم', '🎨'], marketing: ['التسويق', '📣'], tech: ['التقنية والأنظمة', '🧩'], legal: ['قانوني', '⚖️'], finance: ['مالي', '💰'], hr: ['موارد بشرية', '👥'], reports: ['تقارير', '📊'], other: ['أخرى', '📎'] };
  const STAT = { active: ['ساري', 'ok'], draft: ['مسودة', ''], expired: ['منتهي', 'bad'], terminated: ['مُنهى', 'bad'], superseded: ['استُبدل', 'warn'] };
  const TXT = { none: ['لا نص', 'muted'], extracted: ['نص مستخرج', 'ok'], ocr: ['نص OCR', 'ok'], needs_ocr: ['ممسوح — يحتاج OCR', 'warn'], not_applicable: ['—', 'muted'] };
  const D = (S.f.docs = S.f.docs || { list: null, loading: false, err: null, tab: 'archive', q: '', cat: 'all', sel: [], chat: [], busy: false, ai: null, log: null, chatLoaded: false });

  /* ------------------------------------------------------------ text helpers */
  const nz = (t) => String(t || '').toLowerCase().replace(/[أإآٱ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه').replace(/ؤ/g, 'و').replace(/ئ/g, 'ي')
    .replace(/[٠-٩]/g, (c) => String(c.charCodeAt(0) - 1632)).replace(/[ً-ٰٟـ]/g, '');   // mirrors sm_norm() in schema_v7.sql
  const clean = (t) => String(t || '').normalize('NFKC').replace(/[‪-‮‎‏⁦-⁩]/g, '').replace(/[ \t ]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim();
  const STOP = ['في', 'من', 'علي', 'عن', 'الي', 'ان', 'او', 'ما', 'هل', 'هو', 'هي', 'the', 'of', 'and', 'in', 'to', 'for', 'is', 'are', 'what', 'which', 'عقد', 'بند'];
  const terms = (q) => Array.from(new Set(nz(q).split(/[^a-z0-9ء-ي]+/).filter((w) => w.length >= 2 && !STOP.includes(w))));
  function chunkText(text, page, size) {
    size = size || 1100; const out = [], paras = clean(text).split(/\n+/); let cur = '';
    const flush = () => { if (cur.trim()) out.push({ page, content: cur.trim() }); cur = ''; };
    paras.forEach((p) => { if ((cur + ' ' + p).length > size && cur) { const tail = cur.slice(-120); flush(); cur = tail + ' ' + p; } else cur += (cur ? '\n' : '') + p; while (cur.length > size * 1.6) { out.push({ page, content: cur.slice(0, size) }); cur = cur.slice(size - 120); } });
    flush(); return out;
  }
  const fmtSize = (b) => (b == null ? '—' : b > 1048576 ? (b / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(b / 1024)) + ' KB');
  const daysTo = (d) => (d ? Math.round((new Date(d + 'T00:00:00') - new Date(new Date().toDateString())) / 86400000) : null);
  const hl = (text, ts) => { let s = esc(text); ts.forEach((t) => { if (t.length >= 2) s = s.replace(new RegExp('(' + t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + ')', 'gi'), '<mark>$1</mark>'); }); return s; };
  const GUESS = [[/tamara|تمارا/i, 'Tamara', 'payments'], [/aramex|ارامكس|أرامكس/i, 'Aramex', 'warehouse'], [/salasa|سلاسة|سالسة|سلاسه/i, 'Salasa', 'shipping'], [/zeem/i, 'ZEEM', 'agency'], [/trendyol|ترينديول|noon|نون|amazon/i, 'Marketplaces', 'reports']];
  const guess = (name, text) => { const s = (name + ' ' + String(text || '').slice(0, 6000)); for (const g of GUESS) if (g[0].test(s)) return { party: g[1], category: g[2] }; return { party: '', category: 'other' }; };

  /* mini-markdown for AI answers (escape first, then format): headings, bold, bullets, numbered lines, pipe tables */
  function md(src) {
    const lines = String(src || '').split('\n'); let out = '', inList = false, tbl = [];
    const inl = (t) => esc(t).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>');
    const endList = () => { if (inList) { out += '</ul>'; inList = false; } };
    const endTbl = () => { if (tbl.length) { const rows = tbl.filter((r) => !/^\s*\|?\s*:?-{2,}/.test(r)); out += '<div class="scroll"><table class="tbl">' + rows.map((r, i) => '<tr>' + r.replace(/^\s*\||\|\s*$/g, '').split('|').map((c) => `<${i ? 'td' : 'th'}>${inl(c.trim())}</${i ? 'td' : 'th'}>`).join('') + '</tr>').join('') + '</table></div>'; tbl = []; } };
    lines.forEach((l) => {
      if (/^\s*\|.*\|\s*$/.test(l)) { endList(); tbl.push(l); return; } endTbl();
      if (/^\s*[-•*]\s+/.test(l)) { if (!inList) { out += '<ul>'; inList = true; } out += '<li>' + inl(l.replace(/^\s*[-•*]\s+/, '')) + '</li>'; return; } endList();
      if (/^\s*#{1,4}\s+/.test(l)) out += '<h5>' + inl(l.replace(/^\s*#{1,4}\s+/, '')) + '</h5>';
      else if (l.trim()) out += '<p>' + inl(l) + '</p>';
    });
    endList(); endTbl(); return out;
  }

  /* ------------------------------------------------------------ key-term extraction (rule based, no AI) */
  const TOPICS = [
    ['مدة العقد والتجديد', [/\b(term|duration|renew|auto-?renew)/i, /مده ال?عقد|سنه واحده|سنتان|تجديد|تجدد/]],
    ['الإنهاء والإخطار', [/terminat|notice of|days.? (written )?notice/i, /انهاء|فسخ|اشعار|اخطار/]],
    ['الرسوم والأسعار', [/\bfees?\b|pricing|price|rate|commission|vat|sar\b/i, /رسوم|سعر|اسعار|عموله|ضريبه/]],
    ['الدفع والتسوية', [/payment|invoice|settle|remit/i, /الدفع|سداد|فاتوره|تسويه|تحويل/]],
    ['الغرامات والتعويض', [/penalt|liquidated|indemn|damages|late fee/i, /غرامه|غرامات|تعويض|شرط جزايي/]],
    ['حدود المسؤولية', [/liabilit|limitation of|cap on/i, /مسوول|حد اقصي/]],
    ['مستوى الخدمة (SLA)', [/\bsla\b|service level|kpi|turnaround|within \d+ (hours|days)/i, /مستوي الخدمه|مستويات الخدمه|مده التسليم/]],
    ['السرية', [/confidential/i, /سريه/]],
    ['القانون والتحكيم', [/governing law|jurisdiction|arbitrat/i, /القانون الحاكم|الاختصاص|تحكيم|المحاكم/]],
  ];
  function keyTerms(chunks, per) {
    per = per || 2; const out = [];
    TOPICS.forEach(([label, pats]) => {
      const items = [];
      for (const c of chunks) {
        const sents = c.content.split(/(?<=[.؟!؛])\s+|\n+/);
        for (const s of sents) { if (s.length < 25 || s.length > 420) continue; const n = nz(s); if (pats.some((p) => p.test(s) || p.test(n))) { items.push({ value: s.trim(), page: c.page }); if (items.length >= per) break; } }
        if (items.length >= per) break;
      }
      if (items.length) out.push({ label, items });
    });
    return out;
  }

  /* ------------------------------------------------------------ file → text (browser side) */
  /* libraries are vendored next to xlsx.full.min.js (nested layout: vendor/, flat Pages layout: same folder as index.html) — no CDN at runtime */
  const libUrl = (f) => { const x = document.querySelector('script[src*="xlsx.full.min.js"]'); return x ? x.src.replace('xlsx.full.min.js', f) : 'vendor/' + f; };
  const loadScript = (src) => new Promise((res, rej) => { if (document.querySelector('script[data-lib="' + src + '"]')) return res(); const s = document.createElement('script'); s.src = src; s.dataset.lib = src; s.onload = res; s.onerror = () => rej(new Error('lib')); document.head.appendChild(s); });
  async function extract(file) {
    const ext = (file.name.split('.').pop() || '').toLowerCase(); const r = { chunks: [], status: 'extracted', pages: null, note: '' };
    try {
      if (ext === 'pdf') {
        await loadScript(libUrl('pdf.min.js'));
        G.pdfjsLib.GlobalWorkerOptions.workerSrc = libUrl('pdf.worker.min.js');
        const pdf = await G.pdfjsLib.getDocument({ data: new Uint8Array(await file.arrayBuffer()) }).promise; r.pages = pdf.numPages; let total = 0;
        for (let i = 1; i <= pdf.numPages; i++) {
          const tc = await (await pdf.getPage(i)).getTextContent(); let line = '', y = null, txt = '';
          tc.items.forEach((it) => { const yy = Math.round(it.transform[5]); if (y !== null && Math.abs(yy - y) > 3) { txt += line.trim() + '\n'; line = ''; } line += it.str + ' '; y = yy; }); txt += line;
          total += clean(txt).length; r.chunks.push(...chunkText(txt, i));
        }
        if (total < 40 * pdf.numPages) { r.chunks = []; r.status = 'needs_ocr'; r.note = 'ملف ممسوح ضوئيًا (صور) — لا نص قابل للبحث'; }
      } else if (ext === 'docx') {
        await loadScript(libUrl('mammoth.browser.min.js'));
        const t = (await G.mammoth.extractRawText({ arrayBuffer: await file.arrayBuffer() })).value; r.chunks = chunkText(t, 1);
      } else if (['xlsx', 'xls', 'csv'].includes(ext) && G.XLSX) {
        const wb = G.XLSX.read(new Uint8Array(await file.arrayBuffer()), { type: 'array' }); let t = '';
        wb.SheetNames.forEach((n) => { t += '## ' + n + '\n' + G.XLSX.utils.sheet_to_csv(wb.Sheets[n]) + '\n'; }); r.chunks = chunkText(t, 1);
      } else if (['txt', 'md', 'html', 'json', 'rtf'].includes(ext)) { r.chunks = chunkText(await file.text(), 1); }
      else { r.status = ['png', 'jpg', 'jpeg', 'webp', 'heic'].includes(ext) ? 'needs_ocr' : 'not_applicable'; r.note = r.status === 'needs_ocr' ? 'صورة — لا استخراج نص' : 'نوع لا يُستخرج منه نص'; }
    } catch (e) { console.warn('extract failed', e); r.chunks = []; r.status = 'needs_ocr'; r.note = 'تعذّر استخراج النص (تعذّر تحميل المكتبة أو الملف محمي)'; }
    if (!r.chunks.length && r.status === 'extracted') r.status = 'needs_ocr';
    return r;
  }
  const sha256 = async (file) => { try { const h = await crypto.subtle.digest('SHA-256', await file.arrayBuffer()); return Array.from(new Uint8Array(h)).map((b) => b.toString(16).padStart(2, '0')).join(''); } catch (e) { return null; } };

  /* ------------------------------------------------------------ backends */
  const sb = () => (S.be && S.be.sb) || null;
  const DEMO_KEY = 'SM_DEMO_DOCS';
  const mem = () => { try { return JSON.parse(localStorage.getItem(DEMO_KEY)) || { docs: [], chunks: [], chat: [], log: [] }; } catch (e) { return { docs: [], chunks: [], chat: [], log: [] }; } };
  const memSave = (m) => { try { localStorage.setItem(DEMO_KEY, JSON.stringify(m)); } catch (e) { toast('مساحة التخزين المحلي ممتلئة (وضع تجريبي)', 'err'); } };
  const uid = () => (crypto.randomUUID ? crypto.randomUUID() : 'd' + Math.random().toString(16).slice(2) + Date.now());
  const fileToDataUrl = (f) => new Promise((res) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = () => res(null); r.readAsDataURL(f); });

  const DB = {
    async list() { if (sb()) { const { data, error } = await sb().from('sm_documents').select('*').order('created_at', { ascending: false }); if (error) throw error; return data; } return mem().docs.slice().reverse(); },
    async add(meta, file, ex) {
      const id = uid(), row = Object.assign({ id, kind: 'file', status: 'active', tags: [], review_status: 'new', text_status: ex ? ex.status : 'none', page_count: ex ? ex.pages : null, created_by: S.me && S.me.id, created_at: new Date().toISOString() }, meta);
      if (sb()) {
        if (file) { const ext = ((file.name.split('.').pop() || 'bin').toLowerCase().replace(/[^a-z0-9]/g, '') || 'bin').slice(0, 6); row.path = id + '/' + Math.random().toString(36).slice(2, 10) + '.' + ext; const up = await sb().storage.from('sm-documents').upload(row.path, file, { contentType: file.type || 'application/octet-stream' }); if (up.error) throw up.error; }
        const { error } = await sb().from('sm_documents').insert(row); if (error) { if (row.path) await sb().storage.from('sm-documents').remove([row.path]); throw error; }
        if (ex && ex.chunks) { for (let i = 0; i < Math.max(1, ex.chunks.length); i += 400) { const part = ex.chunks.slice(i, i + 400); if (i === 0) { const r = await sb().rpc('sm_doc_set_text', { p_doc: id, p_chunks: part, p_status: ex.status, p_pages: ex.pages }); if (r.error) throw r.error; } else { /* very long documents: append further parts */ const r = await sb().from('sm_doc_chunks').insert(part.map((c, k) => ({ doc_id: id, idx: i + k, page: c.page, content: c.content, norm: nz(c.content) }))); if (r.error) throw r.error; } } }
      } else {
        const m = mem(); if (file && file.size < 1500000) row.dataUrl = await fileToDataUrl(file); m.docs.push(row);
        (ex && ex.chunks || []).forEach((c, i) => m.chunks.push({ doc_id: id, idx: i, page: c.page, content: c.content, norm: nz(c.content) })); m.log.push({ at: new Date().toISOString(), action: 'add', title: row.title, detail: row.kind + ' / ' + row.category }); memSave(m);
      }
      return id;
    },
    async update(id, patch) { if (sb()) { const { error } = await sb().from('sm_documents').update(patch).eq('id', id); if (error) throw error; return; } const m = mem(), d = m.docs.find((x) => x.id === id); if (d) { Object.assign(d, patch); m.log.push({ at: new Date().toISOString(), action: 'update', title: d.title, detail: Object.keys(patch).join(',') }); memSave(m); } },
    async remove(d) { if (sb()) { if (d.path) await sb().storage.from('sm-documents').remove([d.path]); const { error } = await sb().from('sm_documents').delete().eq('id', d.id); if (error) throw error; return; } const m = mem(); m.docs = m.docs.filter((x) => x.id !== d.id); m.chunks = m.chunks.filter((c) => c.doc_id !== d.id); m.log.push({ at: new Date().toISOString(), action: 'delete', title: d.title, detail: d.kind + ' / ' + d.category }); memSave(m); },
    async url(d, download) { if (d.kind !== 'file') return d.url; if (sb()) { const { data, error } = await sb().storage.from('sm-documents').createSignedUrl(d.path, 600, download ? { download: d.file_name || true } : undefined); if (error) throw error; return data.signedUrl; } const x = mem().docs.find((y) => y.id === d.id); if (!x || !x.dataUrl) throw new Error('الملف غير محفوظ في الوضع التجريبي (أكبر من 1.5MB)'); return x.dataUrl; },
    async chunks(ids) { if (sb()) { const { data, error } = await sb().from('sm_doc_chunks').select('doc_id,idx,page,content').in('doc_id', ids).order('doc_id').order('idx').limit(2000); if (error) throw error; return data; } return mem().chunks.filter((c) => ids.includes(c.doc_id)).sort((a, b) => a.idx - b.idx); },
    async search(q, ids, limit) {
      if (sb()) { const { data, error } = await sb().rpc('sm_doc_search', { p_q: q, p_docs: ids && ids.length ? ids : null, p_limit: limit || 12 }); if (error) throw error; return data; }
      const ts = terms(q); if (!ts.length) return []; const need = Math.max(1, Math.ceil(ts.length * 0.5)), m = mem();
      return m.chunks.filter((c) => !ids || !ids.length || ids.includes(c.doc_id)).map((c) => ({ c, sc: ts.filter((t) => c.norm.includes(t)).length })).filter((x) => x.sc >= need).map((x) => { const d = m.docs.find((y) => y.id === x.c.doc_id) || {}; return { doc_id: x.c.doc_id, title: d.title, party: d.party, category: d.category, idx: x.c.idx, page: x.c.page, score: x.sc, content: x.c.content, st: d.status }; }).filter((r) => r.st !== 'superseded').sort((a, b) => b.score - a.score).slice(0, limit || 12);
    },
    async chatList() { if (sb()) { const { data } = await sb().from('sm_doc_chat').select('*').order('created_at', { ascending: false }).limit(20); return (data || []).reverse(); } return mem().chat.slice(-20); },
    async chatSave(row) { try { if (sb()) await sb().from('sm_doc_chat').insert(Object.assign({ user_id: S.me && S.me.id }, row)); else { const m = mem(); m.chat.push(Object.assign({ created_at: new Date().toISOString() }, row)); memSave(m); } } catch (e) { console.warn('chat save', e); } },
    async logList() { if (sb()) { const { data } = await sb().from('sm_doc_log').select('*').order('at', { ascending: false }).limit(100); return data || []; } return mem().log.slice().reverse(); },
    async agent(body) { const r = await sb().functions.invoke('doc-agent', { body }); if (r.error) { let detail = null; try { detail = await r.error.context.json(); } catch (e) { /* none */ } const err = new Error((detail && detail.error) || r.error.message); err.code = detail && detail.code; throw err; } return r.data; },
  };
  SM.docsDB = DB;   // exposed for tests

  async function probeAgent() {
    if (D.ai !== null) return; D.ai = false;
    if (!sb()) return;
    try { const r = await DB.agent({ ping: true }); D.ai = !!(r && r.ai); } catch (e) { D.ai = false; D.aiWhy = e.code === 'no_key' ? 'no_key' : 'no_fn'; }
  }
  async function reload() { try { D.list = await DB.list(); D.err = null; } catch (e) { console.error(e); D.err = e.message || String(e); D.list = D.list || []; } D.loading = false; SM.render(); }

  /* ------------------------------------------------------------ page */
  const dueBadge = (d) => { const n = daysTo(d.expiry_date); if (n == null) return ''; return n < 0 ? html`<span class="chip bad">انتهى منذ ${-n} يوم</span>` : n <= 90 ? html`<span class="chip warn">ينتهي بعد ${n} يوم</span>` : html`<span class="muted sm">${d.expiry_date}</span>`; };
  const files = () => (D.list || []).filter((d) => d.kind === 'file');
  const links = () => (D.list || []).filter((d) => d.kind !== 'file');
  const match = (d) => (D.cat === 'all' || d.category === D.cat) && (!D.q || nz([d.title, d.party, d.notes, d.file_name, (d.tags || []).join(' ')].join(' ')).includes(nz(D.q)));

  function archive() {
    const L = files().filter(match), sel = D.sel;
    return html`<div class="card">
      <div class="ph"><h4 class="grow">الملفات (${files().length})</h4>
        <input type="search" id="docQ" placeholder="ابحث بالاسم أو الطرف…" value="${D.q}" data-input="docQ" data-nosnap style="min-width:200px"></div>
      <div class="tabs" style="margin:6px 0 10px"><button class="tab ${D.cat === 'all' ? 'on' : ''}" data-act="docCat" data-v="all">الكل</button>${Object.entries(CATS).filter(([k]) => files().some((d) => d.category === k)).map(([k, v]) => html`<button class="tab ${D.cat === k ? 'on' : ''}" data-act="docCat" data-v="${k}">${v[1]} ${v[0]}</button>`)}</div>
      ${sel.length ? html`<div class="selbar"><b>${sel.length} محدد</b><button class="btn sm primary" data-act="docAskSel">🤖 اسأل عن المحدد</button>${sel.length === 2 ? html`<button class="btn sm" data-act="docCompare">⚖️ قارن العقدين</button>` : ''}<button class="btn sm" data-act="docSelClear">إلغاء التحديد</button></div>` : ''}
      ${L.length ? html`<div class="scroll"><table class="tbl docs"><thead><tr><th></th><th>المستند</th><th>التصنيف</th><th>الحالة</th><th>التاريخ / الانتهاء</th><th>الحجم</th><th>النص</th><th>المراجعة</th><th></th></tr></thead><tbody>${L.map((d) => html`<tr>
        <td><input type="checkbox" data-change="docSel" data-id="${d.id}" ${sel.includes(d.id) ? 'checked' : ''} aria-label="تحديد"></td>
        <td><a href="#" data-act="docOpen" data-id="${d.id}" class="doclink"><b>${d.title}</b></a><br><small class="muted">${d.party || ''}${d.file_name ? ' · ' + d.file_name : ''}</small></td>
        <td>${CATS[d.category] ? CATS[d.category][1] + ' ' + CATS[d.category][0] : d.category}</td>
        <td><span class="chip ${STAT[d.status][1]}">${STAT[d.status][0]}</span></td>
        <td>${d.doc_date || '—'}<br>${dueBadge(d)}</td>
        <td>${fmtSize(d.size_bytes)}${d.page_count ? html`<br><small class="muted">${d.page_count} ص</small>` : ''}</td>
        <td><span class="chip ${TXT[d.text_status][1]}">${TXT[d.text_status][0]}</span></td>
        <td>${d.review_status === 'reviewed' ? html`<span class="chip ok">تمت</span>` : html`<span class="chip warn">جديد</span>`}</td>
        <td class="nowrap"><button class="btn sm primary" data-act="docOpen" data-id="${d.id}">🔎 عرض / ريفيو</button> <button class="btn sm" data-act="docView" data-id="${d.id}" title="فتح الملف">👁</button> <button class="btn sm" data-act="docDl" data-id="${d.id}" title="تحميل">⬇</button></td></tr>`)}</tbody></table></div>` : html`<div class="empty">${files().length ? 'لا نتائج مطابقة.' : 'لا ملفات بعد — اضغط «رفع ملفات» وأضف العقود والمستندات (PDF / Word / Excel).'}</div>`}</div>`;
  }

  function linksTab() {
    const L = links().filter(match);
    return html`<div class="card"><div class="ph"><h4 class="grow">الروابط والمراجع (${links().length})</h4><button class="btn sm primary" data-act="docLinkAdd">➕ رابط / مرجع</button></div>
      <p class="muted sm">روابط مشاريع Claude والـ Artifacts وملفات Drive والجداول، ومراجع لمستندات موجودة داخل مشاريعك. «مرجع» = اسم مستند بلا رابط مباشر.</p>
      ${L.length ? html`<div class="scroll"><table class="tbl"><thead><tr><th>العنوان</th><th>النوع</th><th>التصنيف</th><th>الرابط / الموضع</th><th></th></tr></thead><tbody>${L.map((d) => html`<tr><td><b>${d.title}</b>${d.notes ? html`<br><small class="muted">${d.notes}</small>` : ''}</td><td>${d.kind === 'link' ? '🔗 رابط' : '📌 مرجع'}</td><td>${CATS[d.category] ? CATS[d.category][1] + ' ' + CATS[d.category][0] : ''}</td>
        <td dir="ltr" class="urlc">${d.url ? html`<a href="${d.url}" target="_blank" rel="noopener noreferrer">${d.url.replace(/^https?:\/\//, '').slice(0, 60)}</a>` : html`<span class="muted">${d.party || '—'}</span>`}</td>
        <td class="nowrap"><button class="btn sm" data-act="docEdit" data-id="${d.id}">✏️</button> <button class="btn sm" data-act="docDel" data-id="${d.id}">🗑</button></td></tr>`)}</tbody></table></div>` : html`<div class="empty">لا روابط بعد.</div>`}</div>`;
  }

  const QUICK = ['ما مدة العقد وشروط التجديد والإنهاء؟', 'ما الرسوم والأسعار وما الذي يُضاف عليها؟', 'ما الغرامات وحدود المسؤولية؟', 'ما التزامات العز للعود تجاه الطرف الآخر؟', 'استخرج البنود غير المعتادة أو الخطرة'];
  function thread() {
    return html`${D.chat.length ? D.chat.map((m) => m.role === 'u' ? html`<div class="msg u">${m.text}</div>` : html`<div class="msg a ${m.mode || ''}">
      <div class="mode">${m.mode === 'ai' ? '🤖 ذكاء اصطناعي — من نصوص المستندات' : '🔎 بحث نصّي (بدون ذكاء اصطناعي)'}</div>
      ${m.text ? raw(m.mode === 'ai' ? md(m.text) : '<p>' + esc(m.text) + '</p>') : ''}
      ${m.terms && m.terms.length ? html`<div class="scroll"><table class="tbl"><thead><tr><th>البند</th>${m.cols.map((c) => html`<th>${c}</th>`)}</tr></thead><tbody>${m.terms.map((t) => html`<tr><td><b>${t.label}</b></td>${t.cells.map((c) => html`<td>${c.length ? c.map((x) => html`<div class="tq">${x.value}${x.page ? html` <small class="muted">(ص ${x.page})</small>` : ''}</div>`) : html`<span class="muted">لم يُعثر عليه</span>`}</td>`)}</tr>`)}</tbody></table></div>` : ''}
      ${m.sources && m.sources.length ? html`<div class="srcs"><b>المصادر</b>${m.sources.map((s, i) => html`<button class="src" data-act="docSrc" data-m="${m.i}" data-s="${i}">${s.title}${s.page ? ' · ص ' + s.page : ''}</button>`)}</div>` : ''}
      ${m.mode === 'ai' && m.docId && m.review ? html`<div><button class="btn sm" data-act="docSaveReview" data-m="${m.i}">💾 احفظ كملخص مراجعة للعقد</button></div>` : ''}</div>`) : html`<div class="empty">اسأل عن أي بند: «ما غرامة التأخير في عقد أرامكس؟» · «قارن بين تسعير سلاسة وأرامكس» · «لخّص عقد تمارا».</div>`}`;
  }
  function ask() {
    const scope = D.sel.length ? D.sel.map((id) => (D.list.find((d) => d.id === id) || {}).title).join(' + ') : 'كل الأرشيف';
    const aiBadge = D.ai ? html`<span class="chip ok">🤖 الوكيل الذكي مُفعّل</span>` : html`<span class="chip warn">🔎 بحث نصّي فقط</span> <button class="btn sm" data-act="docAiHelp">كيف أفعّل الذكاء الاصطناعي؟</button>`;
    return html`<div class="card"><div class="ph"><h4 class="grow">اسأل الأرشيف</h4>${aiBadge}</div>
      <p class="muted sm">النطاق: <b>${scope}</b>${D.sel.length ? html` <button class="btn sm" data-act="docSelClear">كل الأرشيف</button>` : ''} — الإجابات تأتي من نصوص مستنداتك فقط، مع المصدر والصفحة. هذه الصفحة للمالك فقط.</p>
      <div class="chips">${QUICK.map((q) => html`<button class="chip btnchip" data-act="docQuick" data-q="${q}">${q}</button>`)}</div>
      <div id="docChat" class="chatbox">${thread()}</div>
      <form data-form="docAsk" class="askrow"><input name="q" id="docAskQ" placeholder="اكتب سؤالك أو كلمات البند…" autocomplete="off" required><button class="btn primary" ${D.busy ? 'disabled' : ''}>${D.busy ? 'جارٍ البحث…' : 'اسأل'}</button><button type="button" class="btn" data-act="docSearchOnly" title="عرض المقاطع المطابقة فقط">🔎 بحث في البنود</button></form></div>`;
  }
  function logTab() {
    if (D.log === null) { D.log = []; DB.logList().then((l) => { D.log = l; SM.render(); }); }
    return html`<div class="card"><div class="ph"><h4 class="grow">سجل الأرشيف (للمالك فقط)</h4></div><p class="muted sm">من أضاف/حذف/غيّر حالة أي مستند. لا يحتوي نصوص العقود، ولا يظهر لغيرك.</p>
      ${D.log.length ? html`<div class="scroll"><table class="tbl"><tbody>${D.log.map((r) => html`<tr><td class="nowrap">${String(r.at).slice(0, 16).replace('T', ' ')}</td><td>${{ add: '➕ إضافة', delete: '🗑 حذف', update: '✏️ تعديل' }[r.action] || r.action}</td><td>${r.title}</td><td class="muted">${r.detail || ''}</td></tr>`)}</tbody></table></div>` : html`<div class="empty">لا سجل بعد.</div>`}</div>`;
  }

  P.docs = () => {
    if (!owner()) return html`<div class="card">هذه الصفحة للمالك فقط.</div>`;
    if (D.list === null && !D.loading) { D.loading = true; setTimeout(reload, 0); setTimeout(() => probeAgent().then(() => SM.render()), 0); }
    if (D.tab === 'ask' && !D.chatLoaded) { D.chatLoaded = true; DB.chatList().then((rows) => { if (!D.chat.length) { rows.forEach((r) => { D.chat.push({ role: 'u', text: r.question }); D.chat.push({ role: 'a', mode: r.mode, text: r.answer, sources: r.sources || [], i: D.chat.length }); }); SM.render(); } }); }
    const all = D.list || [], f = files();
    const exp = all.filter((d) => { const n = daysTo(d.expiry_date); return n != null && n <= 90; }).length, rev = f.filter((d) => d.review_status === 'new').length, ocr = f.filter((d) => d.text_status === 'needs_ocr').length;
    const tabs = [['archive', '📁 الأرشيف'], ['links', '🔗 الروابط والمراجع'], ['ask', '🤖 اسأل الأرشيف'], ['log', '🧾 السجل']];
    return html`<div class="phead"><div><h2>العقود والمستندات</h2><p class="muted">أرشيف خاص بك وحدك: ارفع العقود والملاحق والعروض، افتحها بنقرة، اطلب ريفيو، وابحث في بنودها أو اسأل الوكيل.</p></div><div class="ph"><label class="btn primary" for="docFileIn" style="cursor:pointer">⬆ رفع ملفات</label><input type="file" id="docFileIn" multiple accept=".pdf,.doc,.docx,.xls,.xlsx,.csv,.txt,.md,.png,.jpg,.jpeg,.pptx,.html" data-change="docFiles" data-nosnap style="position:absolute;opacity:0;width:1px;height:1px;pointer-events:none"><button class="btn" data-act="docLinkAdd">🔗 رابط / مرجع</button></div></div>
      ${D.err ? html`<div class="card bad">تعذّر تحميل الأرشيف: ${D.err}<br><small>إن كانت هذه أول مرة: شغّل schema_v7.sql و storage_docs.sql في Supabase.</small></div>` : ''}
      <div class="kgrid">${U.kcard('المستندات', f.length, 'ملفات مخزّنة')}${U.kcard('الروابط والمراجع', links().length, 'روابط ومراجع')}${U.kcard('بانتظار الريفيو', rev, rev ? 'لم تُراجع بعد' : 'الكل مُراجَع', { cls: rev ? 'sc-y' : 'sc-g' })}${U.kcard('تنتهي ≤ 90 يوم', exp, exp ? 'راجع التجديد' : '—', { cls: exp ? 'sc-r' : 'sc-g' })}${U.kcard('ممسوحة بلا نص', ocr, ocr ? 'تحتاج OCR للبحث' : '—', { cls: ocr ? 'sc-y' : 'sc-g' })}</div>
      <div class="tabs">${tabs.map((t) => html`<button class="tab ${D.tab === t[0] ? 'on' : ''}" data-act="docTab" data-v="${t[0]}">${t[1]}</button>`)}</div>
      ${D.list === null ? html`<div class="card">جارٍ التحميل…</div>` : D.tab === 'archive' ? archive() : D.tab === 'links' ? linksTab() : D.tab === 'ask' ? ask() : logTab()}`;
  };

  /* ------------------------------------------------------------ actions */
  const byId = (id) => (D.list || []).find((d) => d.id === id);
  A.docTab = (el) => { D.tab = el.dataset.v; SM.render(); };
  A.docCat = (el) => { D.cat = el.dataset.v; SM.render(); };
  C.docQ = (el) => { D.q = el.value; SM.render(); const i = $('#docQ'); if (i) { i.focus(); i.setSelectionRange(i.value.length, i.value.length); } };
  C.docSel = (el) => { const id = el.dataset.id; D.sel = el.checked ? D.sel.concat(id) : D.sel.filter((x) => x !== id); SM.render(); };
  A.docSelClear = () => { D.sel = []; SM.render(); };
  A.docAskSel = () => { D.tab = 'ask'; SM.render(); };
  A.docView = async (el) => { const d = byId(el.dataset.id); if (!d) return; await run(async () => { const u = await DB.url(d, false); window.open(u, '_blank', 'noopener'); }); };
  A.docDl = async (el) => { const d = byId(el.dataset.id); if (!d) return; await run(async () => { const u = await DB.url(d, true); const a = document.createElement('a'); a.href = u; a.download = d.file_name || d.title; a.rel = 'noopener'; document.body.appendChild(a); a.click(); a.remove(); }); };

  A.docOpen = (el) => {
    const d = byId(el.dataset.id); if (!d) return; const kt = Array.isArray(d.key_terms) ? d.key_terms : [];
    openModal(d.title, html`<div class="docmodal">
      <div class="dmeta"><span class="chip ${STAT[d.status][1]}">${STAT[d.status][0]}</span> ${d.party ? html`<span class="chip">${d.party}</span>` : ''} <span class="chip">${CATS[d.category] ? CATS[d.category][0] : d.category}</span> ${d.doc_date ? html`<span class="chip">بتاريخ ${d.doc_date}</span>` : ''} ${dueBadge(d)} <span class="chip ${TXT[d.text_status][1]}">${TXT[d.text_status][0]}</span></div>
      <div class="dact"><button class="btn primary" data-act="docView" data-id="${d.id}">👁 فتح الملف</button><button class="btn" data-act="docDl" data-id="${d.id}">⬇ تحميل</button><button class="btn" data-act="docAiReview" data-id="${d.id}">🤖 اعمل ريفيو عليه</button><button class="btn" data-act="docAsk1" data-id="${d.id}">💬 اسأل عن هذا العقد</button><button class="btn" data-act="docEdit" data-id="${d.id}">✏️ بياناته</button><button class="btn" data-act="docDel" data-id="${d.id}">🗑 حذف</button></div>
      ${d.notes ? html`<p class="muted">${d.notes}</p>` : ''}
      <h4>ملخص المراجعة</h4>
      <form data-form="docSummary" data-id="${d.id}"><textarea name="s" rows="6" placeholder="لا ملخص بعد — اضغط «اعمل ريفيو عليه» أو اكتب ملخصك.">${d.review_summary || ''}</textarea><div class="ph"><button class="btn sm primary">حفظ الملخص</button>${d.review_status === 'reviewed' ? html`<button type="button" class="btn sm" data-act="docReviewed" data-id="${d.id}" data-v="new">إرجاعه إلى «جديد»</button>` : html`<button type="button" class="btn sm" data-act="docReviewed" data-id="${d.id}" data-v="reviewed">✔ تمّت مراجعته</button>`}</div></form>
      ${kt.length ? html`<h4>أهم البنود</h4><table class="tbl"><tbody>${kt.map((k) => html`<tr><td><b>${k.label}</b></td><td>${k.value}${k.ref ? html` <small class="muted">(${k.ref})</small>` : ''}</td></tr>`)}</tbody></table>` : ''}
    </div>`, { wide: true });
  };
  F.docSummary = async (f) => { const id = f.dataset.id; await run(async () => { await DB.update(id, { review_summary: f.s.value }); D.list = await DB.list(); }, 'تم حفظ الملخص'); closeModal(); SM.render(); };
  A.docReviewed = async (el) => { const v = el.dataset.v; await run(async () => { await DB.update(el.dataset.id, { review_status: v, reviewed_at: v === 'reviewed' ? new Date().toISOString() : null }); D.list = await DB.list(); }, v === 'reviewed' ? 'تم تعليمه «تمت مراجعته»' : 'أُعيد إلى «جديد»'); closeModal(); SM.render(); };
  A.docAsk1 = (el) => { D.sel = [el.dataset.id]; D.tab = 'ask'; closeModal(); SM.render(); setTimeout(() => { const i = $('#docAskQ'); if (i) i.focus(); }, 50); };
  A.docAiReview = (el) => { D.sel = [el.dataset.id]; D.tab = 'ask'; closeModal(); SM.render(); setTimeout(() => submitAsk('راجع هذا العقد: لخّص الأطراف، المدة والتجديد، الرسوم والتسعير، الغرامات والمسؤولية، شروط الإنهاء، التزامات العز للعود، والبنود الخطرة أو غير المعتادة وما يستحق التفاوض. اذكر الصفحة لكل بند.', true), 80); };
  A.docCompare = () => { D.tab = 'ask'; SM.render(); setTimeout(() => submitAsk('قارن بين العقدين: المدة والتجديد، الرسوم والأسعار، الغرامات والمسؤولية، الإنهاء، مستوى الخدمة. وأيهما أفضل لنا في كل بند؟', false), 80); };

  /* edit / delete */
  A.docEdit = (el) => {
    const d = byId(el.dataset.id); if (!d) return; closeModal();
    openModal('بيانات المستند', html`<form data-form="docEdit" data-id="${d.id}" class="fgrid1">
      <label>العنوان<input name="title" value="${d.title}" required></label><label>الطرف الآخر<input name="party" value="${d.party || ''}"></label>
      <label>التصنيف<select name="category">${Object.entries(CATS).map(([k, v]) => html`<option value="${k}" ${d.category === k ? 'selected' : ''}>${v[0]}</option>`)}</select></label>
      <label>الحالة<select name="status">${Object.entries(STAT).map(([k, v]) => html`<option value="${k}" ${d.status === k ? 'selected' : ''}>${v[0]}</option>`)}</select></label>
      <label>تاريخ المستند<input type="date" name="doc_date" value="${d.doc_date || ''}"></label><label>تاريخ الانتهاء<input type="date" name="expiry_date" value="${d.expiry_date || ''}"></label>
      ${d.kind !== 'file' ? html`<label>الرابط<input name="url" dir="ltr" value="${d.url || ''}"></label>` : ''}
      <label>ملاحظات<textarea name="notes" rows="3">${d.notes || ''}</textarea></label><button class="btn primary">حفظ</button></form>`);
  };
  F.docEdit = async (f) => { const id = f.dataset.id, o = { title: f.title.value.trim(), party: f.party.value.trim() || null, category: f.category.value, status: f.status.value, doc_date: f.doc_date.value || null, expiry_date: f.expiry_date.value || null, notes: f.notes.value.trim() || null }; if (f.url) o.url = f.url.value.trim() || null; closeModal(); await run(async () => { await DB.update(id, o); D.list = await DB.list(); }, 'تم الحفظ'); SM.render(); };
  A.docDel = (el) => { const d = byId(el.dataset.id); if (!d) return; closeModal(); openModal('حذف مستند', html`<p>سيُحذف «<b>${d.title}</b>»${d.kind === 'file' ? ' مع الملف ونصه المخزّن' : ''} نهائيًا ولا يمكن التراجع. (يبقى أثر الحذف في سجل الأرشيف.)</p><div class="ph"><button class="btn bad" data-act="docDelOk" data-id="${d.id}">نعم، احذف نهائيًا</button><button class="btn" data-act="closeModal">إلغاء</button></div>`); };
  A.docDelOk = async (el) => { const d = byId(el.dataset.id); closeModal(); if (!d) return; await run(async () => { await DB.remove(d); D.sel = D.sel.filter((x) => x !== d.id); D.list = await DB.list(); D.log = null; }, 'تم الحذف'); SM.render(); };

  /* links */
  A.docLinkAdd = () => openModal('إضافة رابط أو مرجع', html`<form data-form="docLink" class="fgrid1">
    <label>العنوان<input name="title" required autofocus placeholder="مثال: لوحة المبيعات الهاتفية"></label>
    <label>الرابط (اتركه فارغًا لو «مرجع» لمستند داخل مشروع)<input name="url" dir="ltr" placeholder="https://…"></label>
    <label>الطرف / الموضع<input name="party" placeholder="مثال: مشروع Ahmed | Executive Growth OS"></label>
    <label>التصنيف<select name="category">${Object.entries(CATS).map(([k, v]) => html`<option value="${k}" ${k === 'tech' ? 'selected' : ''}>${v[0]}</option>`)}</select></label>
    <label>ملاحظات<textarea name="notes" rows="2"></textarea></label><button class="btn primary">إضافة</button></form>`);
  F.docLink = async (f) => { const u = f.url.value.trim(); if (u && !/^https?:\/\//i.test(u)) { toast('الرابط يجب أن يبدأ بـ https://', 'err'); return; } const o = { title: f.title.value.trim(), url: u || null, kind: u ? 'link' : 'ref', party: f.party.value.trim() || null, category: f.category.value, notes: f.notes.value.trim() || null, text_status: 'not_applicable' }; closeModal(); await run(async () => { await DB.add(o, null, null); D.list = await DB.list(); D.log = null; }, 'تمت الإضافة'); D.tab = 'links'; SM.render(); };

  /* upload */
  let pending = [];
  C.docFiles = (el) => { const fs = Array.from(el.files || []); el.value = ''; prepare(fs); };
  A.docUpload = () => { const i = document.createElement('input'); i.type = 'file'; i.multiple = true; i.accept = '.pdf,.doc,.docx,.xls,.xlsx,.csv,.txt,.md,.png,.jpg,.jpeg,.pptx,.html'; i.id = 'docFileInput'; i.style.display = 'none'; i.onchange = () => { prepare(Array.from(i.files)); i.remove(); }; document.body.appendChild(i); i.click(); };
  async function prepare(fs) {
    if (!fs.length) return; openModal('قراءة الملفات…', html`<p id="prepMsg">جارٍ قراءة ${fs.length} ملف واستخراج نصوصها…</p>`);
    pending = [];
    for (let i = 0; i < fs.length; i++) {
      const f = fs[i], m = $('#prepMsg'); if (m) m.textContent = `جارٍ قراءة ${i + 1} / ${fs.length}: ${f.name}`;
      const big = f.size > 30 * 1048576, ex = big ? null : await extract(f), hash = await sha256(f), g = guess(f.name, ex ? ex.chunks.slice(0, 6).map((c) => c.content).join(' ') : '');
      const dup = (D.list || []).find((d) => hash && d.sha256 === hash);
      pending.push({ file: f, ex, hash, title: f.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' '), party: g.party, category: g.category, dup, big, skip: !!dup || big });
    }
    pendModal();
  }
  function pendModal() {
    openModal('رفع ' + pending.length + ' ملف', html`<form data-form="docUp" class="upform"><div class="scroll"><table class="tbl"><thead><tr><th>رفع</th><th>العنوان</th><th>الطرف</th><th>التصنيف</th><th>انتهاء</th><th>النص</th></tr></thead><tbody>${pending.map((p, i) => html`<tr id="up${i}"><td><input type="checkbox" name="on${i}" ${p.skip ? '' : 'checked'} ${p.big ? 'disabled' : ''}></td><td><input name="t${i}" value="${p.title}" required></td><td><input name="p${i}" value="${p.party}" style="width:110px"></td>
      <td><select name="c${i}">${Object.entries(CATS).map(([k, v]) => html`<option value="${k}" ${p.category === k ? 'selected' : ''}>${v[0]}</option>`)}</select></td><td><input type="date" name="e${i}"></td>
      <td><small>${p.big ? html`<b class="bad">أكبر من 30MB</b>` : p.dup ? html`<b class="warn">مكرّر لـ «${p.dup.title}»</b>` : p.ex ? (p.ex.status === 'needs_ocr' ? html`<span class="warn">${p.ex.note || 'بلا نص'}</span>` : html`<span class="ok">${p.ex.chunks.length} مقطع${p.ex.pages ? ' · ' + p.ex.pages + ' ص' : ''}</span>`) : '—'}</small></td></tr>`)}</tbody></table></div>
      <div class="ph"><button class="btn primary" id="upGo">⬆ ارفع المحدد</button><span class="muted sm" id="upMsg">المكرّرات (نفس المحتوى) غير محدّدة افتراضيًا.</span></div></form>`, { wide: true });
  }
  F.docUp = async (f) => {
    const go = $('#upGo'); if (go) go.disabled = true; let ok = 0, fail = 0;
    for (let i = 0; i < pending.length; i++) {
      const p = pending[i]; if (!f['on' + i] || !f['on' + i].checked) continue; const msg = $('#upMsg'); if (msg) msg.textContent = `جارٍ رفع ${i + 1} / ${pending.length}…`;
      const meta = { title: f['t' + i].value.trim() || p.title, party: f['p' + i].value.trim() || null, category: f['c' + i].value, expiry_date: f['e' + i].value || null, file_name: p.file.name, mime: p.file.type || null, size_bytes: p.file.size, sha256: p.hash };
      try { await DB.add(meta, p.file, p.ex); ok++; const row = $('#up' + i); if (row) row.style.opacity = '.45'; } catch (e) { console.error(e); fail++; toast('تعذّر رفع «' + meta.title + '»: ' + (e.message || e), 'err'); }
    }
    D.list = await DB.list(); D.log = null; closeModal(); toast(ok ? `تم رفع ${ok} ملف` + (fail ? ` (فشل ${fail})` : '') : 'لم يُرفع شيء', fail && !ok ? 'err' : 'ok'); SM.render();
  };

  /* ------------------------------------------------------------ ask / search */
  const REVIEW_RX = /لخص|ملخص|راجع|ريفيو|review|summar|استخرج البنود/i, COMPARE_RX = /قارن|مقارنه|مقارنة|compare|versus|\bvs\b/i;
  function pushMsg(m) { m.i = D.chat.length; D.chat.push(m); return m; }
  function paint() { const box = $('#docChat'); if (box) { box.innerHTML = thread().__raw; box.scrollTop = box.scrollHeight; } }
  async function extractive(q, ids, searchOnly) {
    const wantCompare = !searchOnly && COMPARE_RX.test(q) && ids.length >= 2, wantReview = !searchOnly && !wantCompare && REVIEW_RX.test(q) && ids.length >= 1;
    if (wantCompare || wantReview) {
      const use = ids.slice(0, wantCompare ? 3 : 1), ch = await DB.chunks(use), titleOf = (id) => (byId(id) || {}).title || id;
      const per = use.map((id) => keyTerms(ch.filter((c) => c.doc_id === id), wantCompare ? 1 : 2));
      if (!ch.length) return { mode: 'extractive', text: 'لا يوجد نص مستخرج لهذا المستند (قد يكون ممسوحًا ضوئيًا) فلا يمكن استخراج بنوده.' };
      const labels = TOPICS.map((t) => t[0]).filter((l) => per.some((p) => p.find((x) => x.label === l)));
      return { mode: 'extractive', text: 'استخراج آلي بالكلمات المفتاحية (بدون ذكاء اصطناعي) — يعرض أقرب جمل لكل بند؛ تحقق من النص الأصلي. للتلخيص والمقارنة الحقيقية فعّل الوكيل الذكي.', cols: use.map(titleOf), terms: labels.map((l) => ({ label: l, cells: per.map((p) => { const t = p.find((x) => x.label === l); return t ? t.items : []; }) })), sources: [], docId: use[0], review: wantReview };
    }
    const hits = await DB.search(q, ids, 10);
    if (!hits.length) return { mode: 'extractive', text: 'لم أجد مقاطع مطابقة. جرّب كلمات أبسط أو أقل (مثال: «غرامة»، «إنهاء»، «رسوم التخزين»).', sources: [] };
    return { mode: 'extractive', text: `وجدت ${hits.length} مقطعًا مطابقًا — الأعلى تطابقًا أولًا. اضغط أي مصدر لقراءة المقطع كاملًا.`, sources: hits.map((h) => ({ doc_id: h.doc_id, title: h.title, page: h.page, idx: h.idx, snippet: h.content })), terms: [] };
  }
  async function submitAsk(q, review, searchOnly) {
    if (D.busy) return; q = (q || '').trim(); if (!q) return; D.busy = true; const ids = D.sel.slice();
    pushMsg({ role: 'u', text: q }); const wait = pushMsg({ role: 'a', mode: 'extractive', text: 'جارٍ البحث…' }); paint();
    let res; try {
      if (D.ai && !searchOnly) {
        try { const hist = D.chat.filter((m) => m !== wait).slice(-7, -1).map((m) => ({ role: m.role === 'u' ? 'user' : 'assistant', content: String(m.text || '').slice(0, 1500) })); res = await DB.agent({ question: q, doc_ids: ids, history: hist }); res.mode = 'ai'; res.docId = ids.length === 1 ? ids[0] : null; res.review = !!review; }
        catch (e) { console.warn('agent failed', e); toast('تعذّر الوكيل الذكي (' + (e.message || '') + ') — استخدمت البحث النصي', 'err'); res = await extractive(q, ids, false); }
      } else res = await extractive(q, ids, searchOnly);
    } catch (e) { console.error(e); res = { mode: 'extractive', text: 'تعذّر البحث: ' + (e.message || e), sources: [] }; }
    Object.assign(wait, res); D.busy = false; paint(); DB.chatSave({ question: q, answer: wait.text, sources: (wait.sources || []).map((s) => ({ doc_id: s.doc_id, title: s.title, page: s.page })), doc_ids: ids, mode: wait.mode });
    const b = $('form[data-form="docAsk"] button.primary'); if (b) { b.disabled = false; b.textContent = 'اسأل'; }
  }
  F.docAsk = (f) => { const q = f.q.value; f.q.value = ''; submitAsk(q, REVIEW_RX.test(q), false); };
  A.docSearchOnly = () => { const i = $('#docAskQ'); if (i && i.value.trim()) { const q = i.value; i.value = ''; submitAsk(q, false, true); } else toast('اكتب كلمات البند أولًا', 'err'); };
  A.docQuick = (el) => submitAsk(el.dataset.q, REVIEW_RX.test(el.dataset.q), false);
  A.docSrc = (el) => {
    const m = D.chat[+el.dataset.m], s = m && m.sources[+el.dataset.s]; if (!s) return;
    const ts = terms((D.chat[+el.dataset.m - 1] || {}).text || '');
    openModal(s.title + (s.page ? ' — صفحة ' + s.page : ''), html`<div class="docmodal"><div class="snip">${raw(s.snippet ? hl(s.snippet, ts) : '<span class="muted">المقطع غير مخزّن مع هذا المصدر — افتح الملف.</span>')}</div><div class="dact"><button class="btn primary" data-act="docView" data-id="${s.doc_id}">👁 فتح الملف الأصلي</button><button class="btn" data-act="docOpen" data-id="${s.doc_id}">ملف العقد / الريفيو</button></div></div>`, { wide: true });
  };
  A.docSaveReview = async (el) => { const m = D.chat[+el.dataset.m]; if (!m || !m.docId) return; await run(async () => { await DB.update(m.docId, { review_summary: m.text, review_status: 'reviewed', reviewed_at: new Date().toISOString() }); D.list = await DB.list(); }, 'حُفظ الريفيو كملخص للعقد'); SM.render(); };
  A.docAiHelp = () => openModal('تفعيل الوكيل الذكي', html`<div class="docmodal"><p>البحث النصي يعمل الآن بدون أي إعداد. لتفعيل الإجابة والتلخيص والمقارنة بالذكاء الاصطناعي تحتاج مفتاح Anthropic API (يخصّك أنت) يُحفظ كسرّ في Supabase — <b>لا تضعه في الكود ولا ترسله في محادثة</b>:</p>
    <ol><li>أنشئ مفتاحًا من console.anthropic.com ← API Keys.</li><li>في Supabase: Project ← Edge Functions ← <b>Secrets</b> ← أضف <code dir="ltr">ANTHROPIC_API_KEY</code>.</li><li>(اختياري) أضف <code dir="ltr">DOC_AGENT_MODEL</code> لتغيير النموذج.</li><li>أعد فتح هذه الصفحة — ستظهر شارة «الوكيل الذكي مُفعّل».</li></ol>
    <p class="muted sm">الوظيفة <code dir="ltr">doc-agent</code> تتحقق أن السائل هو المالك، وترسل لـ Anthropic فقط المقاطع المطابقة (أو نص المستند المحدد) وليس الأرشيف كله. استخدام الـ API يُحاسَب على حسابك لدى Anthropic.</p></div>`);

  /* tests hook */
  SM.docsInternals = { nz, clean, chunkText, terms, keyTerms, guess, md, extractive, D };
})(window);
