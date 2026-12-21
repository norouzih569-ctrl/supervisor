'use strict';
/* ---------- helpers ---------- */
const $ = (s, r = document) => r.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const LS = {
  get(k, d) { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch (e) { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { } }
};
const toEn = s => String(s || '').replace(/[۰-۹]/g, d => '۰۱۲۳۴۵۶۷۸۹'.indexOf(d)).replace(/[٠-٩]/g, d => '٠١٢٣٤٥٦٧٨٩'.indexOf(d));
const fmtDate = v => { if (!v) return ''; const d = new Date(v); return isNaN(d) ? String(v) : d.toLocaleDateString('fa-IR') + ' ' + d.toLocaleTimeString('fa-IR', { hour: '2-digit', minute: '2-digit' }); };
function toast(t) { const el = $('#toast'); el.textContent = t; el.hidden = false; clearTimeout(toast.t); toast.t = setTimeout(() => el.hidden = true, 2200); }

/* ---------- config ---------- */
const DEFAULT_CFG = {
  demo: false,
  baseUrl: 'https://crm.baridsoft.ir/Main', apiPath: '/api/data/v9.1', entitySet: 'incidents',
  authType: 'webview', user: '', pass: '', token: '',
  filter: 'statecode eq 0',          // فیلتر سمت سرور (کیس‌های باز)
  priorityField: 'prioritycode', priorityLabel: 'اضطراری', priorityValue: '',
  numberIsText: true, top: 300,
  fields: {
    number: 'brd_number', org: '_customerid_value', subject: 'title',
    status: 'statuscode', assignee: 'brd_assignto', modified: 'modifiedon',
    version: '_brd_version_value', sprint: 'brd_tfssprint', patchReq: 'brd_requestpatch', delivery: '_brd_deliverytime_value'
  }
};
const FIELD_LABELS = {
  number: 'شماره کیس', org: 'سازمان (مشتری)', subject: 'موضوع', status: 'وضعیت (Status Reason)',
  assignee: 'ارجاع‌شده به (Assignee)', modified: 'آخرین تغییر', version: 'نسخه مرکز', sprint: 'TFS Sprint',
  patchReq: 'Patch Request', delivery: 'Delivery Time'
};
let cfg = Object.assign({}, DEFAULT_CFG, LS.get('cfg2', {}));
cfg.fields = Object.assign({}, DEFAULT_CFG.fields, cfg.fields || {});

/* ---------- state ---------- */
const PATCH_OPTS = ['', 'نیاز به پچ ندارد', 'پچ درخواست شده', 'پچ تحویل شد', 'در نسخه بعدی رفع می‌شود'];
let cache = LS.get('cache', { at: null, items: [] });        // کیس‌های اضطراری آخرین همگام‌سازی
let watch = LS.get('watch', {});                              // کیس‌های ردیابی‌شده: number -> item
let local = LS.get('local', {});                              // یادداشت/پچ محلی: number -> {note, patch}
let state = { tab: 'urgent', status: '', q: '', busy: false, lookup: null, err: '' };

/* ---------- demo data ---------- */
function demoItems() {
  const now = Date.now(), h = 3600e3;
  const mk = (n, org, sub, st, as, ver, sp, pr, dl, ago) => ({
    number: String(n), org, subject: sub, status: st, assignee: as, version: ver, sprint: sp,
    patchReq: pr, delivery: dl, modified: new Date(now - ago * h).toISOString(), priority: 'اضطراری', id: 'demo' + n
  });
  return [
    mk(305852, 'سازمان نمونه ۱', 'خطا در ارسال نامه از کارتابل پس از ارتقا', 'Request to sprint plan', 'Product Owner', '11.12.0724', 'Sprint 142', 'Yes', '1405/09/30', 5),
    mk(305610, 'شرکت نمونه ۲', 'عدم نمایش فرم‌های اداری در مرورگر', 'در حال بررسی', 'Helpdesk Pargar', '11.11.0612', '', 'No', '', 26),
    mk(305344, 'سازمان نمونه ۳', 'کندی شدید در دریافت نامه‌های وارده', 'Waiting for patch', 'Product Owner', '11.12.0724', 'Sprint 141', 'Yes', '1405/09/25', 70),
    mk(304991, 'بانک نمونه ۴', 'خطای امضای دیجیتال هنگام ارجاع', 'Planning', 'Planning', '11.10.0501', 'Sprint 143', 'Yes', '1405/10/10', 120),
    mk(304877, 'سازمان نمونه ۵', 'گزارش ارتباطات سازمانی خالی برمی‌گردد', 'پاسخ به مشتری', 'Customer', '11.12.0724', '', 'No', '', 200),
  ];
}

/* ---------- CRM access ---------- */
const FV = '@OData.Community.Display.V1.FormattedValue';
function headers() {
  const h = { 'Accept': 'application/json', 'OData-MaxVersion': '4.0', 'OData-Version': '4.0', 'Prefer': 'odata.include-annotations="OData.Community.Display.V1.FormattedValue"' };
  if (cfg.authType === 'basic' && cfg.user) h['Authorization'] = 'Basic ' + btoa(unescape(encodeURIComponent(cfg.user + ':' + cfg.pass)));
  if (cfg.authType === 'bearer' && cfg.token) h['Authorization'] = 'Bearer ' + cfg.token.replace(/^Bearer\s+/i, '');
  return h;
}
const root = () => cfg.baseUrl.replace(/\/+$/, '') + cfg.apiPath.replace(/\/+$/, '') + '/' + cfg.entitySet;
const pick = (r, f) => { if (!f) return ''; const v = r[f + FV] ?? r[f]; return v == null ? '' : v; };
function normalize(r) {
  const f = cfg.fields;
  return {
    id: r[cfg.entitySet.replace(/s$/, '') + 'id'] || pick(r, f.number),
    number: String(pick(r, f.number)), org: pick(r, f.org), subject: pick(r, f.subject),
    status: pick(r, f.status), assignee: pick(r, f.assignee), modified: r[f.modified] || '',
    version: pick(r, f.version), sprint: pick(r, f.sprint), patchReq: pick(r, f.patchReq), delivery: pick(r, f.delivery),
    priority: pick(r, cfg.priorityField)
  };
}
function selectList() {
  const s = new Set([...Object.values(cfg.fields), cfg.priorityField].filter(Boolean));
  return [...s].join(',');
}
function getPlugin(name) {
  const C = window.Capacitor; if (!C) return null;
  try {
    if (C.Plugins && C.Plugins[name]) return C.Plugins[name];
    if (C.registerPlugin) return C.registerPlugin(name);
  } catch (e) { }
  return null;
}
function capInfo() {
  const C = window.Capacitor;
  if (!C) return 'Capacitor نیست';
  let names = ''; try { names = Object.keys(C.Plugins || {}).join(','); } catch (e) { }
  return 'platform=' + (C.getPlatform ? C.getPlatform() : '?') + ' plugins=[' + names + ']';
}
async function odata(url) {
  if (cfg.authType === 'webview') {
    const crm = getPlugin('CrmHttp');
    if (!crm) throw new Error('بخش ورود ویندوزی در اپ پیدا نشد. ' + capInfo());
    let r;
    try { r = await crm.get({ url, user: cfg.user, pass: cfg.pass, allowBadSsl: !!cfg.allowBadSsl }); }
    catch (e) { throw new Error('خطای بخش ورود ویندوزی: ' + (e.message || e) + ' | ' + capInfo()); }
    if (r.status === 401) throw new Error('نام کاربری یا رمز اشتباه است (401)');
    if (r.status === 0 || r.status >= 400) throw new Error('HTTP ' + r.status + ' — ' + String(r.body).slice(0, 200));
    try { return JSON.parse(r.body); } catch (e) { throw new Error('پاسخ JSON نبود: ' + String(r.body).slice(0, 120)); }
  }
  const res = await fetch(url, { headers: headers() });
  const text = typeof res.text === 'function' ? await res.text() : JSON.stringify(res.data);
  if (!res.ok) throw new Error('HTTP ' + res.status + ' — ' + text.slice(0, 200));
  try { return JSON.parse(text); } catch (e) { throw new Error('پاسخ JSON نبود (آدرس یا لاگین را بررسی کنید): ' + text.slice(0, 120)); }
}
async function fetchUrgent() {
  let flt = cfg.filter ? `(${cfg.filter})` : '';
  if (cfg.priorityValue !== '' && cfg.priorityField) {
    const p = `${cfg.priorityField} eq ${cfg.priorityValue}`;
    flt = flt ? flt + ' and ' + p : p;
  }
  let url = `${root()}?$select=${selectList()}&$top=${cfg.top}` + (cfg.fields.modified ? `&$orderby=${cfg.fields.modified} desc` : '') + (flt ? `&$filter=${encodeURIComponent(flt)}` : '');
  let out = [], pages = 0;
  while (url && pages++ < 5) {
    const j = await odata(url);
    out = out.concat((j.value || []).map(normalize));
    url = j['@odata.nextLink'];
  }
  if (cfg.priorityValue === '' && cfg.priorityLabel) out = out.filter(i => String(i.priority).includes(cfg.priorityLabel));
  return out;
}
async function fetchByNumber(n) {
  const q = cfg.numberIsText ? `${cfg.fields.number} eq '${n.replace(/'/g, "''")}'` : `${cfg.fields.number} eq ${n}`;
  const j = await odata(`${root()}?$select=${selectList()}&$top=5&$filter=${encodeURIComponent(q)}`);
  return (j.value || []).map(normalize);
}

/* ---------- sync ---------- */
function detectChanges(list) {
  list.forEach(i => {
    const l = local[i.number] || (local[i.number] = {});
    if (l.lastStatus !== undefined && l.lastStatus !== i.status) l.changed = { from: l.lastStatus, to: i.status, at: new Date().toISOString() };
    l.lastStatus = i.status;
  });
}
async function sync(manual) {
  if (state.busy) return;
  state.busy = true; state.err = ''; render();
  try {
    let items;
    if (cfg.demo) { await new Promise(r => setTimeout(r, 400)); items = demoItems(); }
    else {
      if (!cfg.baseUrl) throw new Error('ابتدا آدرس CRM را در تنظیمات وارد کنید.');
      items = await fetchUrgent();
    }
    cache = { at: new Date().toISOString(), items }; LS.set('cache', cache);
    // کیس‌های ردیابی‌شده را هم تازه کن
    if (!cfg.demo) for (const n of Object.keys(watch)) {
      try { const r = await fetchByNumber(n); if (r[0]) watch[n] = r[0]; } catch (e) { /* ignore */ }
    }
    LS.set('watch', watch);
    detectChanges(items.concat(Object.values(watch))); LS.set('local', local);
    if (manual) toast('بروزرسانی شد — ' + items.length + ' کیس اضطراری');
  } catch (e) { state.err = 'اتصال برقرار نشد: ' + e.message + (cache.at ? ' (نمایش آخرین داده ذخیره‌شده)' : ''); }
  state.busy = false; render();
}

/* ---------- rendering ---------- */
function allItems() { return state.tab === 'urgent' ? cache.items : Object.values(watch); }
function match(i, q) { if (!q) return true; q = toEn(q).toLowerCase(); return [i.number, i.org, i.subject, i.status, i.version, (local[i.number] || {}).note].join(' ').toLowerCase().includes(q); }
function render() {
  $('#btnSync').classList.toggle('spin', state.busy);
  $('#cUrgent').textContent = cache.items.length ? `(${cache.items.length})` : '';
  $('#cWatch').textContent = Object.keys(watch).length ? `(${Object.keys(watch).length})` : '';
  document.querySelectorAll('#tabs button').forEach(b => b.classList.toggle('on', b.dataset.tab === state.tab));
  const base = allItems();
  const statuses = [...new Set(base.map(i => i.status).filter(Boolean))];
  $('#chips').innerHTML = statuses.length > 1 ? ['', ...statuses].map(s => `<button data-st="${esc(s)}" class="${state.status === s ? 'on' : ''}">${s ? esc(s) : 'همه وضعیت‌ها'}</button>`).join('') : '';
  const list = base.filter(i => (!state.status || i.status === state.status) && match(i, state.q));
  if (state.tab === 'urgent') list.sort((a, b) => (watch[b.number] ? 1 : 0) - (watch[a.number] ? 1 : 0));
  $('#meta').textContent = (cfg.demo ? '⚠ حالت دمو (داده نمونه) · ' : '') + (cache.at ? 'آخرین بروزرسانی: ' + fmtDate(cache.at) : 'هنوز همگام‌سازی نشده');
  let html = '';
  if (state.err) html += `<div class="card" style="border-right-color:#999;color:#8a1c14">${esc(state.err)}</div>`;
  html += list.map(card).join('');
  const qn = toEn(state.q).trim();
  if (!list.length && !state.err) html += `<div class="empty">${base.length ? 'موردی پیدا نشد.' : (state.tab === 'urgent' ? 'کیس اضطراری ثبت‌شده‌ای نیست.' : 'کیس سنجاق‌شده‌ای نیست. هر کیس را باز کنید و «سنجاق کردن» را بزنید.')}</div>`;
  if (/^\d{3,}$/.test(qn) && !cfg.demo) html += `<div class="empty">این شماره در لیست نیست.<br><button class="btn" id="btnLookup">جستجوی ${esc(qn)} در CRM</button></div>`;
  $('#list').innerHTML = html;
}
const COLORS = { red: '#b3261e', blue: '#1f5fa8', green: '#1b7a43', orange: '#c26a00', purple: '#7b3fa0', gray: '#6d6764' };
const PRESETS = ['در حال پیگیری', 'منتظر پاسخ تولید', 'به مدیر اطلاع دادم', 'منتظر مشتری', 'پچ تحویل شد', 'تمام شد'];
const nextReminder = l => (l.reminders || []).filter(r => new Date(r.at) > Date.now()).sort((a, b) => new Date(a.at) - new Date(b.at))[0];
function card(i) {
  const l = local[i.number] || {};
  const col = COLORS[l.color] || COLORS.red;
  const r = nextReminder(l);
  return `<div class="card" data-n="${esc(i.number)}" style="border-right-color:${col}">
    <div class="row1"><span class="num">${watch[i.number] ? '📌 ' : ''}${esc(i.number)}</span><span class="chip st">${esc(i.status || '—')}</span></div>
    <div class="org">${esc(i.org)}</div>
    <div class="sub">${esc(i.subject)}</div>
    <div class="tags">
      ${l.myStatus ? `<span class="chip" style="background:${col};color:#fff">${esc(l.myStatus)}</span>` : ''}
      ${r ? `<span class="chip">🔔 ${esc(fmtDate(r.at))}</span>` : ''}
      ${i.assignee ? `<span class="chip">ارجاع: ${esc(i.assignee)}</span>` : ''}
      ${i.version ? `<span class="chip">نسخه ${esc(i.version)}</span>` : ''}
      ${i.sprint ? `<span class="chip">${esc(i.sprint)}</span>` : ''}
      ${l.patch ? `<span class="chip">${esc(l.patch)}</span>` : (i.patchReq ? `<span class="chip">پچ: ${esc(i.patchReq)}</span>` : '')}
    </div>
    ${l.changed ? `<div class="chg">⚠ وضعیت در CRM تغییر کرد: ${esc(l.changed.from)} ← ${esc(l.changed.to)}</div>` : ''}
    ${l.note ? `<div class="note">${esc(l.note)}</div>` : ''}
  </div>`;
}
function find(n) { return cache.items.find(i => i.number === n) || watch[n] || (state.lookup || []).find(i => i.number === n); }

/* ---------- detail sheet ---------- */
function summary(i) {
  const l = local[i.number] || {};
  return [`کیس ${i.number} — ${i.org}`, `موضوع: ${i.subject}`, `وضعیت: ${i.status}${i.assignee ? ' (ارجاع به ' + i.assignee + ')' : ''}`,
  i.version ? `نسخه مرکز: ${i.version}` : '', i.sprint ? `TFS Sprint: ${i.sprint}` : '',
  (l.patch || i.patchReq) ? `پچ: ${l.patch || i.patchReq}${i.delivery ? ' — زمان تحویل: ' + i.delivery : ''}` : '', l.note ? `یادداشت: ${l.note}` : ''].filter(Boolean).join('\n');
}
const notif = () => getPlugin('LocalNotifications');
const toLocalInput = d => { const p = x => String(x).padStart(2, '0'); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`; };
function openSheet(n) {
  const i = find(n); if (!i) return;
  const l = local[n] || {};
  const chg = l.changed;
  if (chg) { delete local[n].changed; LS.set('local', local); render(); }
  const rows = [['سازمان', i.org], ['موضوع', i.subject], ['وضعیت CRM', i.status], ['ارجاع‌شده به', i.assignee], ['نسخه مرکز', i.version], ['TFS Sprint', i.sprint],
  ['Patch Request', i.patchReq], ['Delivery Time', i.delivery], ['اولویت', i.priority], ['آخرین تغییر', fmtDate(i.modified)]].filter(r => r[1]);
  $('#sheetBody').innerHTML = `<h2>کیس ${esc(n)}</h2>
    ${chg ? `<div class="chg">⚠ وضعیت در CRM تغییر کرد: ${esc(chg.from)} ← ${esc(chg.to)}</div>` : ''}
    <dl>${rows.map(r => `<dt>${r[0]}</dt><dd>${esc(r[1])}</dd>`).join('')}</dl>
    <div class="sect">پیگیری شخصی من</div>
    <label>وضعیت من</label>
    <input id="fMy" list="presets" value="${esc(l.myStatus || '')}" placeholder="انتخاب کنید یا خودتان بنویسید"><datalist id="presets">${PRESETS.map(p => `<option value="${esc(p)}">`).join('')}</datalist>
    <label>رنگ کارت</label>
    <div class="sws">${Object.keys(COLORS).map(k => `<button class="sw ${(l.color || 'red') === k ? 'on' : ''}" data-c="${k}" style="background:${COLORS[k]}" aria-label="${k}"></button>`).join('')}</div>
    <label>وضعیت پچ</label>
    <select id="fPatch">${PATCH_OPTS.map(o => `<option ${o === (l.patch || '') ? 'selected' : ''} value="${esc(o)}">${o || '— انتخاب نشده —'}</option>`).join('')}</select>
    <label>یادداشت من</label><textarea id="fNote" placeholder="مثلاً: به مدیر گفتم تا پنجشنبه پچ می‌رسد">${esc(l.note || '')}</textarea>
    <div class="sect">یادآوری</div>
    <div id="remList"></div>
    <div class="quick"><button data-q="1h">۱ ساعت دیگر</button><button data-q="3h">۳ ساعت دیگر</button><button data-q="t9">فردا ۹ صبح</button><button data-q="t14">فردا ۲ بعدازظهر</button></div>
    <div class="grid2"><div><label>زمان</label><input type="datetime-local" id="rAt"></div><div><label>متن</label><input id="rTxt" placeholder="پیگیری کیس ${esc(n)}"></div></div>
    <div class="btns"><button class="btn sec" id="rAdd">+ افزودن یادآوری</button></div>
    <div class="btns">
      <button class="btn" id="bCopy">کپی خلاصه وضعیت</button>
      <button class="btn sec" id="bWatch"></button>
      <button class="btn sec" id="bClose">بستن</button>
    </div>`;
  $('#sheet').hidden = false;
  const L = () => (local[n] = local[n] || {});
  const save = () => { Object.assign(L(), { note: $('#fNote').value.trim(), patch: $('#fPatch').value, myStatus: $('#fMy').value.trim() }); LS.set('local', local); render(); };
  $('#fNote').oninput = save; $('#fPatch').onchange = save; $('#fMy').oninput = save;
  document.querySelectorAll('.sw').forEach(b => b.onclick = () => { L().color = b.dataset.c; LS.set('local', local); document.querySelectorAll('.sw').forEach(x => x.classList.toggle('on', x === b)); render(); });
  const pinLabel = () => $('#bWatch').textContent = watch[n] ? '📌 برداشتن سنجاق' : '📌 سنجاق کردن';
  pinLabel();
  $('#bWatch').onclick = () => { if (watch[n]) delete watch[n]; else watch[n] = i; LS.set('watch', watch); pinLabel(); render(); toast(watch[n] ? 'سنجاق شد' : 'سنجاق برداشته شد'); };
  $('#bClose').onclick = () => { $('#sheet').hidden = true; };
  $('#bCopy').onclick = async () => {
    const t = summary(i);
    try { await navigator.clipboard.writeText(t); } catch (e) { const ta = document.createElement('textarea'); ta.value = t; document.body.appendChild(ta); ta.select(); document.execCommand('copy'); ta.remove(); }
    toast('کپی شد');
  };
  const drawRem = () => {
    const list = (L().reminders || []).slice().sort((a, b) => new Date(a.at) - new Date(b.at));
    $('#remList').innerHTML = list.length ? list.map(r => `<div class="rem"><span>🔔 ${esc(fmtDate(r.at))} — ${esc(r.text)}${new Date(r.at) < Date.now() ? ' (گذشته)' : ''}</span><button data-id="${r.id}" aria-label="حذف">✕</button></div>`).join('') : '<div class="hint">یادآوری‌ای تنظیم نشده.</div>';
    $('#remList').querySelectorAll('button').forEach(b => b.onclick = async () => {
      const id = +b.dataset.id; const np = notif();
      if (np) { try { await np.cancel({ notifications: [{ id }] }); } catch (e) { } }
      L().reminders = (L().reminders || []).filter(r => r.id !== id); LS.set('local', local); drawRem(); render();
    });
  };
  drawRem();
  document.querySelectorAll('.quick button').forEach(b => b.onclick = () => {
    const d = new Date(); const q = b.dataset.q;
    if (q === '1h') d.setHours(d.getHours() + 1); else if (q === '3h') d.setHours(d.getHours() + 3);
    else { d.setDate(d.getDate() + 1); d.setHours(q === 't9' ? 9 : 14, 0, 0, 0); }
    $('#rAt').value = toLocalInput(d);
  });
  $('#rAdd').onclick = async () => {
    const v = $('#rAt').value; if (!v) return toast('زمان یادآوری را انتخاب کنید');
    const at = new Date(v); if (at <= Date.now()) return toast('زمان باید در آینده باشد');
    const text = $('#rTxt').value.trim() || ('پیگیری کیس ' + n);
    const rem = { id: Math.floor(Date.now() / 1000) % 2000000000, at: at.toISOString(), text };
    const np = notif();
    if (np) {
      try {
        const p = await np.requestPermissions();
        if (p.display && p.display !== 'granted') toast('اجازه نمایش اعلان داده نشده؛ از تنظیمات گوشی فعالش کنید');
        await np.schedule({ notifications: [{ id: rem.id, title: 'یادآوری کیس ' + n, body: text + (i.org ? ' — ' + i.org : ''), schedule: { at: rem.at, allowWhileIdle: true } }] });
      } catch (e) { toast('خطا در تنظیم یادآوری: ' + String(e.message || e).slice(0, 60)); }
    } else toast('اعلان فقط داخل اپ اندروید کار می‌کند');
    (L().reminders = L().reminders || []).push(rem); LS.set('local', local);
    $('#rAt').value = ''; $('#rTxt').value = ''; drawRem(); render(); toast('یادآوری ثبت شد');
  };
}

/* ---------- settings ---------- */
function openSettings() {
  const f = cfg.fields, v = (id, x) => `id="${id}" value="${esc(x)}"`;
  $('#settingsBody').innerHTML = `<h2>تنظیمات اتصال به CRM</h2>
    <label><input type="checkbox" id="sDemo" ${cfg.demo ? 'checked' : ''} style="width:auto"> حالت دمو (داده نمونه، بدون اتصال)</label>
    <label>آدرس CRM</label><input dir="ltr" ${v('sBase', cfg.baseUrl)} placeholder="https://crm.example.ir">
    <div class="grid2"><div><label>مسیر API</label><input dir="ltr" ${v('sApi', cfg.apiPath)}></div>
    <div><label>نام Entity Set</label><input dir="ltr" ${v('sEnt', cfg.entitySet)}></div></div>
    <label>نوع احراز هویت</label>
    <select id="sAuth"><option value="webview" ${cfg.authType === 'webview' ? 'selected' : ''}>ورود ویندوزی (NTLM) — پیشنهادی</option><option value="basic" ${cfg.authType === 'basic' ? 'selected' : ''}>نام کاربری و رمز (Basic)</option><option value="bearer" ${cfg.authType === 'bearer' ? 'selected' : ''}>توکن (Bearer)</option><option value="none" ${cfg.authType === 'none' ? 'selected' : ''}>بدون احراز هویت</option></select>
    <div class="grid2"><div><label>نام کاربری</label><input dir="ltr" ${v('sUser', cfg.user)}></div>
    <div><label>رمز عبور</label><input dir="ltr" type="password" ${v('sPass', cfg.pass)}></div></div>
    <label>توکن</label><input dir="ltr" ${v('sTok', cfg.token)}>
    <div class="hint">اطلاعات ورود فقط روی همین گوشی ذخیره می‌شود.</div>
    <label><input type="checkbox" id="sSsl" ${cfg.allowBadSsl ? 'checked' : ''} style="width:auto"> پذیرفتن گواهی SSL ناقص (فقط برای همین آدرس CRM)</label>
    <div class="hint">فقط اگر خطای «SSL certificate error» می‌گیرید روشن کنید.</div>
    <div class="sect">اضطراری بودن</div>
    <div class="grid2"><div><label>فیلد Priority</label><input dir="ltr" ${v('sPF', cfg.priorityField)}></div>
    <div><label>برچسب فارسی مقدار</label><input ${v('sPL', cfg.priorityLabel)}></div></div>
    <label>مقدار عددی Priority (اختیاری؛ اگر پر شود فیلتر در سرور انجام می‌شود)</label><input dir="ltr" ${v('sPV', cfg.priorityValue)}>
    <label>فیلتر کلی (OData)</label><input dir="ltr" ${v('sFilter', cfg.filter)}>
    <div class="sect">نگاشت فیلدها (نام فنی فیلد در CRM)</div>
    ${Object.keys(FIELD_LABELS).map(k => `<label>${FIELD_LABELS[k]}</label><input dir="ltr" data-f="${k}" value="${esc(f[k])}">`).join('')}
    <label><input type="checkbox" id="sNumText" ${cfg.numberIsText ? 'checked' : ''} style="width:auto"> شماره کیس در CRM از نوع متنی است</label>
    <div class="btns"><button class="btn" id="sSave">ذخیره و بروزرسانی</button><button class="btn sec" id="sTest">تست اتصال و نمایش نمونه داده</button><button class="btn sec" id="sClose">بستن</button></div>
    <pre id="sOut" hidden></pre>`;
  $('#settings').hidden = false;
  const read = () => {
    cfg.demo = $('#sDemo').checked; cfg.baseUrl = $('#sBase').value.trim(); cfg.apiPath = $('#sApi').value.trim() || DEFAULT_CFG.apiPath;
    cfg.entitySet = $('#sEnt').value.trim() || 'incidents'; cfg.authType = $('#sAuth').value; cfg.user = $('#sUser').value; cfg.pass = $('#sPass').value;
    cfg.token = $('#sTok').value.trim(); cfg.priorityField = $('#sPF').value.trim(); cfg.priorityLabel = $('#sPL').value.trim();
    cfg.priorityValue = $('#sPV').value.trim(); cfg.filter = $('#sFilter').value.trim(); cfg.numberIsText = $('#sNumText').checked; cfg.allowBadSsl = $('#sSsl').checked;
    document.querySelectorAll('[data-f]').forEach(e => cfg.fields[e.dataset.f] = e.value.trim());
    LS.set('cfg2', cfg);
  };
  $('#sClose').onclick = () => { $('#settings').hidden = true; };
  $('#sSave').onclick = () => { read(); $('#settings').hidden = true; sync(true); };
  $('#sTest').onclick = async () => {
    read(); const out = $('#sOut'); out.hidden = false; out.textContent = '... در حال اتصال';
    try {
      const j = await odata(`${root()}?$top=2`);
      const rec = (j.value || [])[0];
      out.textContent = rec ? 'اتصال موفق ✓\nفیلدهای یک رکورد نمونه (برای نگاشت):\n\n' + JSON.stringify(rec, null, 1) : 'اتصال موفق ✓ ولی رکوردی برنگشت.';
    } catch (e) { out.textContent = 'خطا: ' + e.message; }
  };
}

/* ---------- events ---------- */
$('#btnSync').onclick = () => sync(true);
$('#btnSettings').onclick = openSettings;
$('#q').oninput = e => { state.q = e.target.value; state.lookup = null; render(); };
$('#tabs').onclick = e => { const b = e.target.closest('button'); if (!b) return; state.tab = b.dataset.tab; state.status = ''; render(); };
$('#chips').onclick = e => { const b = e.target.closest('button'); if (!b) return; state.status = b.dataset.st; render(); };
$('#list').onclick = async e => {
  if (e.target.id === 'btnLookup') {
    const n = toEn(state.q).trim(); toast('در حال جستجو...');
    try {
      const r = await fetchByNumber(n);
      if (!r.length) return toast('کیسی با این شماره پیدا نشد');
      state.lookup = r; openSheet(r[0].number);
    } catch (err) { toast('خطا: ' + err.message.slice(0, 80)); }
    return;
  }
  const c = e.target.closest('.card[data-n]'); if (c) openSheet(c.dataset.n);
};
['sheet', 'settings'].forEach(id => $('#' + id).addEventListener('click', e => { if (e.target.id === id) $('#' + id).hidden = true; }));

render();
if (!cfg.demo && !cfg.user) { openSettings(); } else sync(false);
