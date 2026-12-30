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

/* ---------- appearance ---------- */
const ACCENTS = {
  red: ['قرمز', ['#b3261e', '#fdeceb', '#ffffff'], ['#ef6c61', '#3a1f1c', '#1b0907']],
  blue: ['آبی', ['#1f5fa8', '#e6f0fb', '#ffffff'], ['#6aa7ea', '#16283d', '#08121e']],
  green: ['سبز', ['#1b7a43', '#e0f4e8', '#ffffff'], ['#6cc590', '#16301f', '#07150d']],
  purple: ['بنفش', ['#7b3fa0', '#f0e8fa', '#ffffff'], ['#b98ae0', '#2a1f3a', '#140b1d']],
  orange: ['نارنجی', ['#c26a00', '#fdf1d9', '#ffffff'], ['#f0a64d', '#3a2d12', '#1d1204']]
};
let ui = Object.assign({ theme: 'auto', accent: 'red', size: 15 }, LS.get('ui', {}));
const darkMQ = window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null;
const isDark = () => ui.theme === 'dark' || (ui.theme === 'auto' && darkMQ && darkMQ.matches);
function applyUI() {
  const r = document.documentElement;
  if (ui.theme === 'auto') r.removeAttribute('data-theme'); else r.setAttribute('data-theme', ui.theme);
  const a = ACCENTS[ui.accent] || ACCENTS.red, c = isDark() ? a[2] : a[1];
  r.style.setProperty('--brand', c[0]); r.style.setProperty('--brand-soft', c[1]); r.style.setProperty('--brand-ink', c[2]);
  r.style.setProperty('--fs', ui.size + 'px');
  const m = document.querySelector('meta[name=theme-color]'); if (m) m.content = c[0];
  const bt = $('#btnTheme'); if (bt) bt.innerHTML = ui.theme === 'light' ? IC('<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>') : ui.theme === 'dark' ? IC('<path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/>') : IC('<circle cx="12" cy="12" r="9"/><path d="M12 3a9 9 0 0 0 0 18z"/>');
}
function setUI(k, v) { ui[k] = v; LS.set('ui', ui); applyUI(); }
if (darkMQ && darkMQ.addEventListener) darkMQ.addEventListener('change', () => { if (ui.theme === 'auto') applyUI(); });
const buzz = (ms = 15) => { try { navigator.vibrate && navigator.vibrate(ms); } catch (e) { } };

/* ---------- config ---------- */
const DEFAULT_CFG = {
  demo: false,
  baseUrl: 'https://crm.baridsoft.ir/Main', apiPath: '/api/data/v9.1', entitySet: 'incidents',
  authType: 'webview', user: '', pass: '', token: '',
  source: 'view', viewName: 'همه موارد سوپروایزر',
  filter: 'statecode eq 0',          // فیلتر OData (برای روش «فیلتر»)
  priorityField: 'prioritycode', priorityLabel: 'اضطراری', priorityValue: '',
  numberIsText: true, top: 300,
  fields: {
    number: 'brd_number', org: '_brd_account_value', subject: 'title',
    status: 'statuscode', assignee: 'brd_assignto', modified: 'modifiedon', contact: '_customerid_value', module: '_brd_pargarmodule_value',
    version: '_brd_version_value', sprint: 'brd_tfssprint', patchReq: 'brd_requestpatch', delivery: '_brd_deliverytime_value'
  }
};
const FIELD_LABELS = {
  number: 'شماره کیس', org: 'سازمان (اکانت)', contact: 'نماینده مرکز (مشتری)', module: 'زیرسیستم (Pargar Module)', subject: 'موضوع', status: 'وضعیت (Status Reason)',
  assignee: 'ارجاع‌شده به (Assignee)', modified: 'آخرین تغییر', version: 'نسخه مرکز', sprint: 'TFS Sprint',
  patchReq: 'Patch Request', delivery: 'Delivery Time'
};
let cfg = Object.assign({}, DEFAULT_CFG, LS.get('cfg2', {}));
cfg.fields = Object.assign({}, DEFAULT_CFG.fields, cfg.fields || {});
if (cfg.fields.org === '_customerid_value') { cfg.fields.org = '_brd_account_value'; cfg.fields.contact = '_customerid_value'; LS.set('cfg2', cfg); LS.set('cache', { at: null, items: [] }); }

/* ---------- state ---------- */
const PATCH_OPTS = ['', 'نیاز به پچ ندارد', 'پچ درخواست شده', 'پچ تحویل شد', 'در نسخه بعدی رفع می‌شود'];
let cache = LS.get('cache', { at: null, items: [] });        // کیس‌های اضطراری آخرین همگام‌سازی
let watch = LS.get('watch', {});                              // کیس‌های ردیابی‌شده: number -> item
let local = LS.get('local', {});                              // یادداشت/پچ محلی: number -> {note, patch}
let orgCases = {};
let fups = LS.get('fups', []);                                // پیگیری‌های مدیر (فقط محلی)
const saveFups = () => LS.set('fups', fups);
let acts = LS.get('acts', { at: null, items: [], period: 'cur' });
let state = { actBusy: false, actErr: '', actSeg: 'cur', fseg: 'open',  module: '', org: null, orgBusy: false, tab: 'all', status: '', assignee: '', sort: 'mod', urgentOnly: false, q: '', busy: false, lookup: null, err: '' };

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
    id: r.incidentid || '',
    number: String(pick(r, f.number)), org: pick(r, f.org), orgId: r[f.org] || '', contact: pick(r, f.contact), module: pick(r, f.module), closed: r.statecode !== undefined && r.statecode !== null && Number(r.statecode) !== 0, subject: pick(r, f.subject),
    status: pick(r, f.status), statusRaw: r[f.status], stateRaw: r.statecode, assignee: pick(r, f.assignee), assigneeRaw: r[f.assignee], modified: r[f.modified] || '',
    version: pick(r, f.version), sprint: pick(r, f.sprint), patchReq: pick(r, f.patchReq), delivery: pick(r, f.delivery),
    priority: pick(r, cfg.priorityField), priorityRaw: r[cfg.priorityField]
  };
}
function selectList() {
  const s = new Set(['incidentid', 'statecode', ...Object.values(cfg.fields), cfg.priorityField].filter(Boolean));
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
const baseApi = () => cfg.baseUrl.replace(/\/+$/, '') + cfg.apiPath.replace(/\/+$/, '');
function reqHeaders(method) {
  const h = headers();
  h['Prefer'] = 'odata.maxpagesize=500, odata.include-annotations="OData.Community.Display.V1.FormattedValue"';
  if (method !== 'GET') { h['Content-Type'] = 'application/json; charset=utf-8'; }
  if (method === 'PATCH') h['If-Match'] = '*';
  return h;
}
async function crm(method, url, body) {
  if (cfg.authType === 'webview') {
    const P = getPlugin('CrmHttp');
    if (!P) throw new Error('بخش ورود ویندوزی در اپ پیدا نشد. ' + capInfo());
    const h = reqHeaders(method); delete h['Authorization'];
    let r;
    try {
      r = await P.request({ warmUrl: baseApi() + '/WhoAmI', method, url, body: body ? JSON.stringify(body) : null, headers: h, user: cfg.user, pass: cfg.pass, allowBadSsl: !!cfg.allowBadSsl });
    } catch (e) { throw new Error('خطای بخش ورود ویندوزی: ' + (e.message || e) + ' | ' + capInfo()); }
    return { status: r.status, text: String(r.body || ''), entity: r.entity || '' };
  }
  const res = await fetch(url, { method, headers: reqHeaders(method), body: body ? JSON.stringify(body) : undefined });
  const text = typeof res.text === 'function' ? await res.text() : JSON.stringify(res.data);
  return { status: res.status, text, entity: (res.headers && res.headers.get && res.headers.get('OData-EntityId')) || '' };
}
function errText(r) {
  if (r.status === 401) return 'نام کاربری یا رمز اشتباه است (401)';
  let m = r.text.slice(0, 200);
  try { const j = JSON.parse(r.text); if (j.error && j.error.message) m = j.error.message; } catch (e) { }
  return 'HTTP ' + r.status + ' — ' + m;
}
async function odata(url) {
  const r = await crm('GET', url);
  if (r.status === 0 || r.status >= 400) throw new Error(errText(r));
  try { return JSON.parse(r.text); } catch (e) { throw new Error('پاسخ JSON نبود: ' + r.text.slice(0, 120)); }
}
async function write(method, url, body) {
  const r = await crm(method, url, body);
  if (r.status === 0 || r.status >= 400) throw new Error(errText(r));
  return r;
}
function setProgress(t) { $('#meta').textContent = t; }
async function findView(name, entity = 'incident') {
  const q = name.replace(/'/g, "''");
  for (const [set, key, type] of [['savedqueries', 'savedqueryid', 'savedQuery'], ['userqueries', 'userqueryid', 'userQuery']]) {
    let j;
    try { j = await odata(`${baseApi()}/${set}?$select=${key},name&$filter=${encodeURIComponent(`contains(name,'${q}') and returnedtypecode eq '${entity}'`)}`); }
    catch (e) { continue; }
    const v = j.value || [];
    const hit = v.find(x => x.name === name) || v[0];
    if (hit) return { id: hit[key], type, name: hit.name };
  }
  throw new Error('ویوی «' + name + '» پیدا نشد. نام ویو را در تنظیمات بررسی کنید.');
}
async function fetchView() {
  if (!cfg._view || cfg._view.q !== cfg.viewName) { cfg._view = Object.assign(await findView(cfg.viewName), { q: cfg.viewName }); LS.set('cfg2', cfg); }
  let url = `${root()}?${cfg._view.type}=${cfg._view.id}`;
  const ids = []; let pages = 0;
  setProgress('در حال دریافت فهرست ویو...');
  while (url && pages++ < 20) {
    const j = await odata(url);
    (j.value || []).forEach(r => r.incidentid && ids.push(r.incidentid));
    url = j['@odata.nextLink'];
  }
  const chunks = []; for (let k = 0; k < ids.length; k += 15) chunks.push(ids.slice(k, k + 15));
  const out = []; let done = 0;
  const worker = async () => {
    while (chunks.length) {
      const c = chunks.shift();
      const f = c.map(x => `incidentid eq ${x}`).join(' or ');
      const j = await odata(`${root()}?$select=${selectList()}&$filter=${encodeURIComponent(f)}`);
      (j.value || []).forEach(r => out.push(normalize(r)));
      done += c.length; setProgress(`دریافت اطلاعات کیس‌ها ${done}/${ids.length}`);
    }
  };
  await Promise.all([worker(), worker(), worker(), worker()]);
  return out;
}
async function fetchFilter() {
  let url = `${root()}?$select=${selectList()}` + (cfg.fields.modified ? `&$orderby=${cfg.fields.modified} desc` : '') + (cfg.filter ? `&$filter=${encodeURIComponent(cfg.filter)}` : '');
  const out = []; let pages = 0;
  while (url && pages++ < 10) {
    const j = await odata(url);
    (j.value || []).forEach(r => out.push(normalize(r)));
    url = j['@odata.nextLink']; setProgress('دریافت کیس‌ها... ' + out.length);
  }
  return out;
}
const fetchAll = () => cfg.source === 'view' ? fetchView() : fetchFilter();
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
      items = await fetchAll();
    }
    cache = { at: new Date().toISOString(), items, view: cfg.source === 'view' ? cfg.viewName : '' }; LS.set('cache', cache);
    const byNum = {}; items.forEach(i => byNum[i.number] = i);
    if (!cfg.demo) for (const n of Object.keys(watch)) {
      if (byNum[n]) { watch[n] = byNum[n]; continue; }
      try { const r = await fetchByNumber(n); if (r[0]) watch[n] = r[0]; } catch (e) { /* ignore */ }
    }
    LS.set('watch', watch);
    detectChanges(items.concat(Object.values(watch))); LS.set('local', local);
    if (manual) toast('بروزرسانی شد — ' + items.length + ' کیس');
  } catch (e) { state.err = 'اتصال برقرار نشد: ' + e.message + (cache.at ? ' (نمایش آخرین داده ذخیره‌شده)' : ''); }
  state.busy = false; render();
}

/* ---------- ui helpers ---------- */
const IC = (d, cls = '') => `<svg class="i ${cls}" viewBox="0 0 24 24">${d}</svg>`;
const ICONS = {
  user: '<path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/>',
  bell: '<path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.73 21a2 2 0 0 1-3.46 0"/>',
  pin: '<path d="M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z"/>',
  list: '<path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01"/>',
  chev: '<path d="M6 9l6 6 6-6"/>',
  x: '<path d="M18 6L6 18M6 6l12 12"/>',
  tag: '<path d="M20.6 13.4l-7.2 7.2a2 2 0 0 1-2.8 0L2 12V2h10l8.6 8.6a2 2 0 0 1 0 2.8z"/><circle cx="7" cy="7" r="1"/>',
  inbox: '<path d="M22 12h-6l-2 3h-4l-2-3H2"/><path d="M5.45 5.11L2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11z"/>'
};
function statusCls(t) {
  t = String(t || '').toLowerCase();
  if (/reject|ریجکت|submit|ثبت\s*شده/.test(t)) return 'st-red';
  if (/^\s*wait\s*$/.test(t)) return 'st-green';
  if (/problem solved|done|resolved|information provided|حل|انجام/.test(t)) return 'st-green';
  if (/sprint|planned|planning|plan|برنامه/.test(t)) return 'st-purple';
  if (/progress|researching|working|در حال/.test(t)) return 'st-blue';
  if (/hold|waiting|suspended|moreinfo|منتظر|متوقف/.test(t)) return 'st-amber';
  if (/reject|cancel|duplicate|impossible|conflict|security|merged|out of|لغو/.test(t)) return '';
  return '';
}
const GRAY_ST = /cancel|duplicate|impossible|conflict|security|merged|out of|لغو|none|closed|بسته/i;
function pillCls(t) {
  const r = statusCls(t); if (r) return r;
  t = String(t || '').trim(); if (!t || GRAY_ST.test(t)) return '';
  let h = 0; for (const ch of t) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return ['st-blue', 'st-purple', 'st-amber', 'st-green'][h % 4];
}
const isStatusCol = (n, label) => /status|statecode|^state$|stage|reason|priority|executestatus/i.test(n) || /وضعیت|status|priority|اولویت/i.test(label || '');
const rtf = (typeof Intl !== 'undefined' && Intl.RelativeTimeFormat) ? new Intl.RelativeTimeFormat('fa', { numeric: 'auto' }) : null;
function ago(v) {
  if (!v) return ''; const d = new Date(v); if (isNaN(d)) return '';
  const m = Math.round((d - Date.now()) / 60000), a = Math.abs(m);
  if (!rtf) return fmtDate(v);
  if (a < 60) return rtf.format(m, 'minute');
  if (a < 1440) return rtf.format(Math.round(m / 60), 'hour');
  if (a < 43200) return rtf.format(Math.round(m / 1440), 'day');
  return d.toLocaleDateString('fa-IR');
}

const isPO = i => /product\s*owner/i.test(i.assignee || '');
const isRejected = i => /reject|ریجکت/i.test(i.status || '');
const hasSprint = i => String(i.sprint || '').trim() !== '';
const orgMatch = i => !state.org || (state.org.id && i.orgId === state.org.id) || i.org === state.org.name;

/* ---------- rendering ---------- */
const isUrgent = i => cfg.priorityValue !== '' ? String(i.priorityRaw) === String(cfg.priorityValue) : !!(cfg.priorityLabel && String(i.priority).includes(cfg.priorityLabel));
function match(i, q) { if (!q) return true; q = toEn(q).toLowerCase(); return [i.number, i.org, i.contact, i.module, i.subject, i.status, i.assignee, i.version, (local[i.number] || {}).note].join(' ').toLowerCase().includes(q); }
const SORTS = {
  mod: ['آخرین تغییر', (a, b) => new Date(b.modified) - new Date(a.modified)],
  num: ['شماره کیس', (a, b) => Number(b.number) - Number(a.number)],
  org: ['سازمان', (a, b) => String(a.org).localeCompare(String(b.org), 'fa')],
  assign: ['ارجاع', (a, b) => String(a.assignee).localeCompare(String(b.assignee), 'fa')],
};
function fillSel(sel, label, vals, cur) {
  sel.innerHTML = `<option value="">${label}: همه</option>` + vals.map(v => `<option value="${esc(v)}" ${v === cur ? 'selected' : ''}>${esc(v)}</option>`).join('');
}
function render() {
  $('#btnSync').classList.toggle('spin', state.busy);
  $('#cFup').textContent = fups.filter(f => !f.done).length ? `(${fups.filter(f => !f.done).length})` : '';
  $('#toolbar').style.display = (state.tab === 'fups' || state.tab === 'acts') ? 'none' : '';
  $('#fab').hidden = state.tab !== 'fups';
  if (state.tab === 'acts') {
    $('#cAll').textContent = cache.items.length ? `(${cache.items.length})` : ''; $('#cWatch').textContent = Object.keys(watch).length ? `(${Object.keys(watch).length})` : '';
    document.querySelectorAll('#tabs button').forEach(b => b.classList.toggle('on', b.dataset.tab === state.tab));
    return renderActs();
  }
  if (state.tab === 'fups') {
    $('#cAll').textContent = cache.items.length ? `(${cache.items.length})` : ''; $('#cWatch').textContent = Object.keys(watch).length ? `(${Object.keys(watch).length})` : '';
    document.querySelectorAll('#tabs button').forEach(b => b.classList.toggle('on', b.dataset.tab === state.tab));
    return renderFups();
  }
  $('#cAll').textContent = cache.items.length ? `(${cache.items.length})` : '';
  $('#cWatch').textContent = Object.keys(watch).length ? `(${Object.keys(watch).length})` : '';
  document.querySelectorAll('#tabs button').forEach(b => b.classList.toggle('on', b.dataset.tab === state.tab));
  let base = state.tab === 'all' ? cache.items : Object.values(watch);
  const oc = state.org && state.org.id ? orgCases[state.org.id] : null;
  if (state.org) { if (state.tab === 'all' && oc) base = oc.items; base = base.filter(orgMatch); }
  const uniq = k => [...new Set(base.map(i => i[k]).filter(Boolean))].sort((a, b) => String(a).localeCompare(String(b), 'fa'));
  fillSel($('#fModule'), 'زیرسیستم', uniq('module'), state.module);
  fillSel($('#fAssign'), 'ارجاع', uniq('assignee'), state.assignee);
  fillSel($('#fStatus'), 'وضعیت', uniq('status'), state.status);
  $('#fSort').innerHTML = Object.keys(SORTS).map(k => `<option value="${k}" ${state.sort === k ? 'selected' : ''}>ترتیب: ${SORTS[k][0]}</option>`).join('');
  $('#fUrgent').classList.toggle('on', state.urgentOnly);
  $('#fOrg').classList.toggle('on', !!state.org); $('#fOrg').innerHTML = state.org ? `<span>${esc(state.org.name)}</span>` + IC(ICONS.x, 'sm') : 'سازمان' + IC(ICONS.chev, 'sm');
  $('#btnView').innerHTML = IC(ICONS.list) + `<span class="vl">ویو</span><span class="vt">${esc(cfg.source === 'view' ? cfg.viewName : 'فیلتر OData')}</span>` + IC(ICONS.chev, 'sm');
  $('#fModule').classList.toggle('act', !!state.module); $('#fAssign').classList.toggle('act', !!state.assignee); $('#fStatus').classList.toggle('act', !!state.status);
  const list = base.filter(i => (!state.module || i.module === state.module) && (!state.assignee || i.assignee === state.assignee) && (!state.status || i.status === state.status) && (!state.urgentOnly || isUrgent(i)) && match(i, state.q));
  list.sort(SORTS[state.sort][1]);
  list.sort((a, b) => (watch[b.number] ? 1 : 0) - (watch[a.number] ? 1 : 0));
  if (!state.busy || !$('#meta').textContent.match(/دریافت/)) $('#meta').textContent = (cfg.demo ? '⚠ حالت دمو (داده نمونه) · ' : '') + (cache.at ? 'آخرین بروزرسانی: ' + fmtDate(cache.at) + ' · نمایش ' + list.length + ' از ' + base.length : 'هنوز همگام‌سازی نشده');
  let html = '';
  if (state.err) html += `<div class="errcard">${esc(state.err)}</div>`;
  if (state.busy && !base.length) html += '<div class="sk"></div><div class="sk"></div><div class="sk"></div>';
  if (state.org && state.tab === 'all') html += orgBanner(base);
  html += list.map(card).join('');
  const qn = toEn(state.q).trim();
  if (!list.length && !state.err && !(state.busy && !base.length)) html += `<div class="empty">${IC(ICONS.inbox)}<br>${base.length ? 'موردی پیدا نشد.' : (state.tab === 'all' ? 'کیسی نیست. بروزرسانی (⟳) را بزنید.' : 'کیس سنجاق‌شده‌ای نیست. هر کیس را باز کنید و «سنجاق کردن» را بزنید.')}</div>`;
  if (/^\d{3,}$/.test(qn) && !cfg.demo) html += `<div class="empty">این شماره در لیست نیست.<br><button class="btn" id="btnLookup">جستجوی ${esc(qn)} در CRM</button></div>`;
  $('#list').innerHTML = html;
}
const COLORS = { red: '#b3261e', blue: '#1f5fa8', green: '#1b7a43', orange: '#c26a00', purple: '#7b3fa0', gray: '#6d6764' };
const PRESETS = ['در حال پیگیری', 'منتظر پاسخ تولید', 'به مدیر اطلاع دادم', 'منتظر مشتری', 'پچ تحویل شد', 'تمام شد'];
const nextReminder = l => (l.reminders || []).filter(r => new Date(r.at) > Date.now()).sort((a, b) => new Date(a.at) - new Date(b.at))[0];
function card(i) {
  const l = local[i.number] || {};
  const urg = isUrgent(i), rej = isRejected(i);
  const col = COLORS[l.color] || (rej ? '#a8201a' : urg ? COLORS.red : '#bdb6ae');
  const r = nextReminder(l);
  const po = isPO(i) && !i.closed;
  const spr = po ? (hasSprint(i) ? `<span class="mc good">TFS Sprint: ${esc(i.sprint)}</span>` : '<span class="mc warn">بدون TFS Sprint</span>') : (hasSprint(i) ? `<span class="mc">${esc(i.sprint)}</span>` : '');
  return `<article class="card ${i.closed ? 'closed' : ''}" data-n="${esc(i.number)}" style="--accent:${col}">
    <div class="c-top"><span class="num">${esc(i.number)}</span>${rej ? '<span class="urg">ریجکت شده</span>' : ''}${urg ? '<span class="urg">اضطراری</span>' : ''}${watch[i.number] ? `<span class="pinm">${IC(ICONS.pin, 'sm')}</span>` : ''}<span class="ago">${esc(ago(i.modified))}</span></div>
    <div class="org">${esc(i.org || i.contact || '—')}</div>
    ${i.contact && i.org && i.contact !== i.org ? `<div class="contact">نماینده: ${esc(i.contact)}</div>` : ''}
    <div class="sub">${esc(i.subject)}</div>
    <div class="c-foot">
      <span class="pill ${pillCls(i.status)}">${esc(i.status || '—')}</span>
      ${i.closed ? '<span class="mc">بسته</span>' : ''}
      ${i.module ? `<span class="mc">${esc(i.module)}</span>` : ''}
      ${i.assignee ? `<span class="mc">${IC(ICONS.user, 'sm')}${esc(i.assignee)}</span>` : ''}
      ${spr}
      ${i.version ? `<span class="mc">${IC(ICONS.tag, 'sm')}${esc(i.version)}</span>` : ''}
      ${l.patch ? `<span class="mc">${esc(l.patch)}</span>` : (i.patchReq && i.patchReq !== 'No' ? `<span class="mc">پچ: ${esc(i.patchReq)}</span>` : '')}
      ${l.myStatus ? `<span class="mc my" style="background:${col}">${esc(l.myStatus)}</span>` : ''}
      ${r ? `<span class="mc">${IC(ICONS.bell, 'sm')}${esc(fmtDate(r.at))}</span>` : ''}
    </div>
    ${l.changed ? `<div class="chg">وضعیت در CRM تغییر کرد: ${esc(l.changed.from)} ← ${esc(l.changed.to)}</div>` : ''}
    ${l.note ? `<div class="note">${esc(l.note)}</div>` : ''}
  </article>`;
}
function orgBanner(items) {
  const o = state.org, open = items.filter(i => !i.closed), po = open.filter(isPO), poW = po.filter(hasSprint).length, rej = items.filter(isRejected);
  const by = {}; open.forEach(i => { const k = i.assignee || '—'; by[k] = (by[k] || 0) + 1; });
  const loaded = o.id && orgCases[o.id];
  return `<div class="orgsum">
    <div class="os-h"><div><div class="os-t">${esc(o.name)}</div><div class="os-s">${items.length} کیس · ${open.length} باز · ${items.length - open.length} بسته${state.orgBusy ? ' · در حال دریافت از CRM…' : (o.id && !loaded && !cfg.demo ? ' · (فقط کیس‌های ویو؛ برای همه کیس‌ها بروزرسانی را بزنید)' : '')}</div></div><button class="x" id="orgClear" aria-label="حذف فیلتر">${IC(ICONS.x)}</button></div>
    <div class="os-chips">${Object.keys(by).map(k => `<span class="mc">${esc(k)}: ${by[k]}</span>`).join('')}</div>
    ${po.length ? `<div class="os-chips"><span class="mc">کیس‌های ProductOwner: ${po.length}</span><span class="mc good">دارای TFS Sprint: ${poW}</span><span class="mc warn">بدون Sprint: ${po.length - poW}</span></div>` : ''}
    ${rej.length ? `<div class="os-line rej">ریجکت‌شده: <b>${rej.length}</b> کیس — ${rej.map(i => esc(i.number)).join('، ')}</div>` : ''}
    <div class="btns"><button class="btn sec" id="orgInfoBtn">اطلاعات سازمان و مخاطبین</button><button class="btn sec" id="orgCopy">کپی گزارش جلسه</button><button class="btn sec" id="orgReload">بروزرسانی از CRM</button></div>
  </div>`;
}
function orgReport(items) {
  const lines = [`گزارش کیس‌های «${state.org.name}» — ${new Date().toLocaleDateString('fa-IR')}`, ''];
  items.forEach((i, k) => {
    const sp = hasSprint(i) ? 'TFS Sprint: ' + i.sprint : (isPO(i) && !i.closed ? 'بدون TFS Sprint' : '');
    lines.push(`${k + 1}) ${i.number} — ${i.subject}`);
    lines.push(`   ${i.module ? 'زیرسیستم: ' + i.module + ' | ' : ''}وضعیت: ${i.status || '—'}${i.closed ? ' (بسته)' : ''} | ارجاع: ${i.assignee || '—'}${sp ? ' | ' + sp : ''}${isRejected(i) ? ' | ⚠ ریجکت شده' : ''}`);
  });
  return lines.join('\n');
}
async function loadOrgCases() {
  const o = state.org; if (!o || !o.id || cfg.demo) return;
  state.orgBusy = true; state.err = ''; render();
  try {
    let url = `${root()}?$select=${selectList()}&$orderby=${cfg.fields.modified} desc&$filter=${encodeURIComponent(`${cfg.fields.org} eq ${o.id}`)}`;
    const out = []; let pages = 0;
    while (url && pages++ < 6) { const j = await odata(url); (j.value || []).forEach(r => out.push(normalize(r))); url = j['@odata.nextLink']; }
    orgCases[o.id] = { at: new Date().toISOString(), items: out };
  } catch (e) { state.err = 'دریافت کیس‌های سازمان ناموفق بود: ' + e.message; }
  state.orgBusy = false; render();
}
function pickOrg(o) {
  state.org = o ? { id: o.id || '', name: o.name } : null; state.assignee = ''; state.status = ''; state.module = ''; state.tab = 'all';
  $('#orgs').hidden = true; render(); if (o) loadOrgCases();
}
function openOrgs() {
  $('#orgsBody').innerHTML = `<div class="grab"></div><div class="sh-head"><div class="sh-num">انتخاب سازمان</div><button class="x" id="oX" aria-label="بستن">${IC(ICONS.x)}</button></div>
    <input id="oQ" placeholder="نام سازمان…" autocomplete="off"><div id="oList"></div>`;
  $('#orgs').hidden = false; $('#oX').onclick = () => { $('#orgs').hidden = true; };
  const counts = {};
  cache.items.forEach(i => { if (i.org) { const k = i.orgId || i.org; (counts[k] = counts[k] || { id: i.orgId, name: i.org, n: 0 }).n++; } });
  const locals = Object.values(counts).sort((a, b) => b.n - a.n || a.name.localeCompare(b.name, 'fa'));
  let remote = [], rq = '';
  const draw = () => {
    const q = toEn($('#oQ').value).trim().toLowerCase();
    const loc = locals.filter(o => o.name.toLowerCase().includes(q)).slice(0, 80);
    let h = state.org ? '<button class="vrow on" data-clear="1"><span>همه سازمان‌ها (حذف فیلتر)</span></button>' : '';
    h += loc.map((o, k) => `<button class="vrow" data-l="${k}"><span>${esc(o.name)}</span><small>${o.n} کیس در ویو</small></button>`).join('');
    if (q.length >= 2 && !cfg.demo) h += `<button class="btn sec" id="oRemote" style="width:100%;margin-top:8px">جستجوی «${esc(q)}» در همه سازمان‌های CRM</button>`;
    if (remote.length) h += '<div class="sect">نتایج CRM</div>' + remote.map((o, k) => `<button class="vrow" data-r="${k}"><span>${esc(o.name)}</span></button>`).join('');
    else if (rq) h += '<div class="hint">در CRM چیزی پیدا نشد.</div>';
    $('#oList').innerHTML = h;
    $('#oList').querySelectorAll('[data-clear]').forEach(b => b.onclick = () => pickOrg(null));
    $('#oList').querySelectorAll('[data-l]').forEach(b => b.onclick = () => pickOrg(loc[+b.dataset.l]));
    $('#oList').querySelectorAll('[data-r]').forEach(b => b.onclick = () => pickOrg(remote[+b.dataset.r]));
    const rb = $('#oRemote');
    if (rb) rb.onclick = async () => {
      rb.textContent = 'در حال جستجو…'; rq = q;
      try { const j = await odata(`${baseApi()}/accounts?$select=accountid,name&$top=25&$filter=${encodeURIComponent(`contains(name,'${q.replace(/'/g, "''")}')`)}`); remote = (j.value || []).map(a => ({ id: a.accountid, name: a.name })); }
      catch (e) { remote = []; toast('خطا: ' + e.message.slice(0, 80)); }
      draw();
    };
  };
  $('#oQ').oninput = () => { remote = []; rq = ''; draw(); }; draw();
}
async function openCaseByNumber(n) {
  n = toEn(n);
  if (!find(n)) {
    if (cfg.demo) return toast('کیس در لیست نیست');
    toast('در حال دریافت کیس…');
    try { const r = await fetchByNumber(n); if (!r.length) return toast('کیسی با این شماره پیدا نشد'); state.lookup = (state.lookup || []).concat(r); }
    catch (e) { return toast('خطا: ' + e.message.slice(0, 80)); }
  }
  openSheet(n);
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
const STATUS = [[1, 'In Progress'], [172100010, 'Request To Plan Sprint'], [172100018, 'Sprint Planning'], [172100004, 'Planned'], [172100005, 'Out of Planning'], [172100006, 'Done'], [172100000, 'Submit'], [172100001, 'Waiting for Customer'], [172100002, 'Checking in Presence Services'], [172100003, 'Suspended'], [172100007, 'MoreInfo'], [172100008, 'Technical feasibility'], [172100009, 'Develop Reject'], [2, 'On Hold'], [3, 'Waiting for Details'], [4, 'Researching']];
const ASSIGN = [[100000014, 'Supervisor'], [100000001, 'ProductOwner'], [100000000, 'Helpdesk Pargar'], [100000005, 'Technical Support'], [100000006, 'Helpdesk BPMS'], [100000011, 'Helpdesk HR'], [100000012, 'Helpdesk Finance'], [100000013, 'Helpdesk EOrg'], [100000002, 'Database'], [100000003, 'Sale'], [100000004, 'Software Service'], [100000007, 'Project Manager'], [100000008, 'Customer'], [100000009, 'Planning'], [100000010, 'Convert'], [100000015, 'Resitent'], [100000016, 'SupervisorTech'], [100000017, 'Manager']];
const TEXTF = { brd_scenario: 'سناریو', description: 'شرح', brd_note: 'یادداشت کیس (فیلد)', brd_resolution: 'راه‌حل', brd_developeropinion: 'نظر توسعه‌دهنده', brd_agentanalysis: 'تحلیل ایجنت' };
const INFOF = {
  brd_tfssprint: 'TFS Sprint', brd_tfsnumber: 'شماره TFS', brd_tfsstate: 'وضعیت TFS', brd_tfslink: 'لینک TFS', brd_tfseffort: 'Effort', _brd_version_value: 'نسخه مرکز',
  _brd_doneversion_value: 'نسخه رفع', brd_goalversion: 'نسخه هدف', _brd_deliverytime_value: 'Delivery Time', _brd_releasetime_value: 'Release Time', brd_requestpatch: 'Patch Request',
  brd_currentstatusreason: 'دلیل وضعیت فعلی', _brd_workingon_value: 'Working on', _ownerid_value: 'مالک', _brd_account_value: 'اکانت', _brd_pargarmodule_value: 'ماژول پرگار',
  _brd_project_value: 'پروژه', brd_phase: 'فاز', severitycode: 'شدت', brd_developmentteam: 'تیم توسعه', brd_plandate: 'تاریخ برنامه‌ریزی', brd_plannedstartdate: 'شروع برنامه',
  brd_plannedenddate: 'پایان برنامه', brd_donedate: 'تاریخ انجام', brd_versiondeliverydate: 'تاریخ تحویل نسخه', brd_duedate: 'مهلت', createdon: 'ایجاد', brd_laststatuschange: 'آخرین تغییر وضعیت'
};
const NOISE = /(_state|_date)$|^@|versionnumber|timezone|utcconversion|importsequence|entityimage|exchangerate|etag|processid|stageid|traversedpath|old$/;
const rawv = (r, k) => { const v = r[k + FV] ?? r[k]; return v == null ? '' : v; };
const showv = (r, k) => /^\d{4}-\d\d-\d\dT/.test(String(r[k] || '')) ? fmtDate(r[k]) : String(rawv(r, k));
const stripTags = t => String(t || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
function ask(msg) {
  return new Promise(res => {
    $('#dlgMsg').textContent = msg; $('#dlg').hidden = false;
    const done = v => { $('#dlg').hidden = true; res(v); };
    $('#dlgYes').onclick = () => { buzz(15); done(true); }; $('#dlgNo').onclick = () => done(false);
  });
}
function openSheet(n) {
  const i = find(n); if (!i) return;
  const l = local[n] || {};
  const chg = l.changed;
  if (chg) { delete local[n].changed; LS.set('local', local); render(); }
  $('#sheetBody').innerHTML = `<div class="grab"></div>
    <div class="sh-head"><div><div class="sh-num">کیس ${esc(n)}</div><div class="sh-org">${esc(i.org)}</div></div><button class="x" id="bX" aria-label="بستن">${IC(ICONS.x)}</button></div>
    ${chg ? `<div class="chg">وضعیت در CRM تغییر کرد: ${esc(chg.from)} ← ${esc(chg.to)}</div>` : ''}
    <div class="box"><dl id="dlMain"></dl><div class="btns"><button class="btn sec" id="bOrg">همه کیس‌های این سازمان</button><button class="btn sec" id="bOrgInfo">اطلاعات سازمان</button></div></div>
    <div class="box"><div class="bt">عملیات روی کیس</div>
      <label style="margin-top:0">ارجاع (Assign To)</label>
      <div class="act-row"><select id="aSel"></select><button class="btn" id="aGo">تغییر ارجاع</button></div>
      <label>وضعیت (Status Reason)</label>
      <div class="act-row"><select id="sSel"></select><button class="btn" id="sGo">تغییر وضعیت</button></div>
      <div id="sHint" class="hint"></div>
      <label>در حال کار روی (Working on)</label>
      <div class="hint" id="woCur">…</div>
      <div class="act-row"><input id="woQ" placeholder="جستجوی نام برای تغییر…" autocomplete="off"><button class="btn sec" id="woGo">جستجو</button></div>
      <div id="woList"></div>
    </div>
    <div class="box" id="crmBox"><div class="hint">در حال دریافت جزئیات از CRM…</div></div>
    <div class="box"><div class="bt">یادداشت‌های CRM</div><div id="notesBox"><div class="hint">…</div></div>
      <textarea id="nTxt" placeholder="متن یادداشت جدید برای این کیس"></textarea>
      <div class="btns"><button class="btn sec" id="nAdd">ثبت یادداشت در CRM</button></div></div>
    <div class="box"><div class="bt">پست‌های تایم‌لاین</div><div id="postsBox"><div class="hint">…</div></div>
      <textarea id="pTxt" placeholder="متن پست جدید روی کیس"></textarea>
      <div class="btns"><button class="btn sec" id="pAdd">ثبت پست در CRM</button></div></div>
    <div class="box"><div class="bt">پیگیری شخصی من <span class="hint" style="margin:0">(فقط روی گوشی)</span></div>
      <label style="margin-top:0">وضعیت من</label>
      <input id="fMy" list="presets" value="${esc(l.myStatus || '')}" placeholder="انتخاب کنید یا خودتان بنویسید"><datalist id="presets">${PRESETS.map(p => `<option value="${esc(p)}">`).join('')}</datalist>
      <label>رنگ کارت</label>
      <div class="sws">${Object.keys(COLORS).map(k => `<button class="sw ${(l.color || '') === k ? 'on' : ''}" data-c="${k}" style="background:${COLORS[k]}" aria-label="${k}"></button>`).join('')}</div>
      <label>وضعیت پچ</label>
      <select id="fPatch">${PATCH_OPTS.map(o => `<option ${o === (l.patch || '') ? 'selected' : ''} value="${esc(o)}">${o || '— انتخاب نشده —'}</option>`).join('')}</select>
      <label>یادداشت من</label><textarea id="fNote" placeholder="مثلاً: به مدیر گفتم تا پنجشنبه پچ می‌رسد">${esc(l.note || '')}</textarea></div>
    <div class="box"><div class="bt">یادآوری</div>
      <div id="remList"></div>
      <div class="quick"><button data-q="1h">۱ ساعت دیگر</button><button data-q="3h">۳ ساعت دیگر</button><button data-q="t9">فردا ۹ صبح</button><button data-q="t14">فردا ۲ بعدازظهر</button></div>
      <div class="grid2"><div><label style="margin-top:0">زمان</label><input type="datetime-local" id="rAt"></div><div><label style="margin-top:0">متن</label><input id="rTxt" placeholder="پیگیری کیس ${esc(n)}"></div></div>
      <div class="btns"><button class="btn sec" id="rAdd">+ افزودن یادآوری</button></div></div>
    <div class="btns">
      <button class="btn" id="bCopy">کپی خلاصه وضعیت</button>
      <button class="btn sec" id="bWatch"></button>
      <button class="btn sec" id="bClose">بستن</button>
    </div>`;
  $('#sheet').hidden = false; $('#sheet .panel').scrollTop = 0;
  const L = () => (local[n] = local[n] || {});
  const drawMain = () => {
    const rows = [['سازمان', i.org], ['نماینده مرکز', i.contact], ['زیرسیستم', i.module], ['موضوع', i.subject], ['وضعیت CRM', i.status], ['ارجاع‌شده به', i.assignee], ['نسخه مرکز', i.version], ['TFS Sprint', i.sprint],
    ['Patch Request', i.patchReq], ['Delivery Time', i.delivery], ['اولویت', i.priority], ['آخرین تغییر', fmtDate(i.modified)]].filter(r => r[1]);
    $('#dlMain').innerHTML = rows.map(r => `<dt>${r[0]}</dt><dd>${esc(r[1])}</dd>`).join('');
  };
  drawMain();
  const noWrite = !i.id || cfg.demo;
  /* --- Assign --- */
  $('#aSel').innerHTML = ASSIGN.map(([v, t]) => `<option value="${v}" ${(String(i.assigneeRaw) === String(v) || i.assignee === t) ? 'selected' : ''}>${t}</option>`).join('');
  $('#aGo').onclick = async () => {
    if (noWrite) return toast('این بخش فقط با اتصال به CRM کار می‌کند');
    const v = +$('#aSel').value, t = ASSIGN.find(x => x[0] === v)[1];
    if (String(i.assigneeRaw) === String(v)) return toast('همین مقدار فعلی است');
    if (!await ask(`کیس ${n}: ارجاع از «${i.assignee || '—'}» به «${t}» تغییر کند؟`)) return;
    try {
      await write('PATCH', `${root()}(${i.id})`, { [cfg.fields.assignee]: v });
      i.assignee = t; i.assigneeRaw = v; LS.set('cache', cache); LS.set('watch', watch); drawMain(); render(); toast('ارجاع تغییر کرد');
    } catch (e) { toast('خطا: ' + e.message.slice(0, 90)); alert('تغییر ارجاع انجام نشد:\n' + e.message); }
  };
  /* --- Status Reason --- */
  const closed = i.stateRaw !== undefined && i.stateRaw !== null && Number(i.stateRaw) !== 0;
  $('#sSel').innerHTML = STATUS.map(([v, t]) => `<option value="${v}" ${(String(i.statusRaw) === String(v) || i.status === t) ? 'selected' : ''}>${t}</option>`).join('');
  if (closed) { $('#sSel').disabled = true; $('#sGo').disabled = true; $('#sHint').textContent = 'این کیس بسته (حل‌شده یا لغوشده) است؛ تغییر وضعیت از اپ ممکن نیست.'; }
  $('#sGo').onclick = async () => {
    if (noWrite) return toast('این بخش فقط با اتصال به CRM کار می‌کند');
    const v = +$('#sSel').value, t = STATUS.find(x => x[0] === v)[1];
    if (String(i.statusRaw) === String(v)) return toast('همین مقدار فعلی است');
    if (!await ask(`کیس ${n}: وضعیت از «${i.status || '—'}» به «${t}» تغییر کند؟`)) return;
    try {
      await write('PATCH', `${root()}(${i.id})`, { [cfg.fields.status]: v });
      i.status = t; i.statusRaw = v; L().lastStatus = t; delete L().changed;
      LS.set('cache', cache); LS.set('watch', watch); LS.set('local', local); drawMain(); render(); toast('وضعیت تغییر کرد');
    } catch (e) { alert('تغییر وضعیت انجام نشد:\n' + e.message); }
  };
  /* --- CRM details / notes / posts --- */
  const nm = x => x['_createdby_value' + FV] || '';
  const drawNotes = async () => {
    if (noWrite) { $('#notesBox').innerHTML = '<div class="hint">فقط با اتصال به CRM.</div>'; return; }
    try {
      const j = await odata(`${baseApi()}/annotations?$select=annotationid,subject,notetext,filename,createdon,_createdby_value&$filter=${encodeURIComponent('_objectid_value eq ' + i.id)}&$orderby=createdon desc&$top=50`);
      $('#notesBox').innerHTML = (j.value || []).length ? j.value.map(a => `<div class="entry"><div class="meta">${esc(fmtDate(a.createdon))} ${esc(nm(a))}</div>${a.subject ? `<b>${esc(a.subject)}</b>` : ''}<div>${esc(a.notetext || '')}</div>${a.filename ? `<div class="hint">📎 ${esc(a.filename)}</div>` : ''}</div>`).join('') : '<div class="hint">یادداشتی ثبت نشده.</div>';
    } catch (e) { $('#notesBox').innerHTML = `<div class="hint">خطا: ${esc(e.message)}</div>`; }
  };
  const drawPosts = async () => {
    if (noWrite) { $('#postsBox').innerHTML = '<div class="hint">فقط با اتصال به CRM.</div>'; return; }
    try {
      const j = await odata(`${baseApi()}/posts?$select=postid,text,createdon,_createdby_value&$filter=${encodeURIComponent('_regardingobjectid_value eq ' + i.id)}&$orderby=createdon desc&$top=50`);
      $('#postsBox').innerHTML = (j.value || []).length ? j.value.map(a => `<div class="entry"><div class="meta">${esc(fmtDate(a.createdon))} ${esc(nm(a))}</div><div>${esc(stripTags(a.text) || '(پست سیستمی)')}</div></div>`).join('') : '<div class="hint">پستی ثبت نشده.</div>';
    } catch (e) { $('#postsBox').innerHTML = `<div class="hint">خطا: ${esc(e.message)}</div>`; }
  };
  const drawCrm = async () => {
    if (noWrite) { $('#crmBox').innerHTML = '<div class="hint">جزئیات کامل فقط با اتصال به CRM.</div>'; return; }
    try {
      const rec = await odata(`${root()}(${i.id})`);
      let h = '';
      Object.keys(TEXTF).forEach(k => { if (rec[k]) h += `<div class="sect">${TEXTF[k]}</div><div class="note big">${esc(rec[k])}</div>`; });
      const rows = Object.keys(INFOF).map(k => [INFOF[k], showv(rec, k)]).filter(r => r[1]);
      if (rows.length) h += `<div class="sect">TFS و برنامه‌ریزی</div><dl>${rows.map(r => `<dt>${r[0]}</dt><dd>${esc(r[1])}</dd>`).join('')}</dl>`;
      const all = Object.keys(rec).filter(k => !NOISE.test(k) && !k.endsWith(FV) && rec[k] !== null && rec[k] !== '').map(k => [k, showv(rec, k)]);
      h += `<details><summary>همه فیلدهای CRM (${all.length})</summary><dl class="ltr">${all.map(r => `<dt>${esc(r[0])}</dt><dd>${esc(r[1])}</dd>`).join('')}</dl></details>`;
      $('#crmBox').innerHTML = h;
    } catch (e) { $('#crmBox').innerHTML = `<div class="hint">خطا در دریافت جزئیات: ${esc(e.message)}</div>`; }
  };
  drawCrm(); drawNotes(); drawPosts();
  /* --- Working on --- */
  const WO = '_brd_workingon_value';
  (async () => {
    if (noWrite) { $('#woCur').textContent = '—'; return; }
    try { const rec = await odata(`${root()}(${i.id})?$select=${WO}`); $('#woCur').textContent = rec[WO + FV] || 'خالی'; } catch (e) { $('#woCur').textContent = 'خطا: ' + e.message.slice(0, 80); }
  })();
  $('#woGo').onclick = async () => {
    if (noWrite) return toast('فقط با اتصال به CRM');
    const q = $('#woQ').value.trim(); if (q.length < 2) return toast('حداقل ۲ حرف بنویسید');
    $('#woList').innerHTML = '<div class="hint">در حال جستجو…</div>';
    try {
      const rel = await woTarget();
      const j = await odata(`${baseApi()}/${rel.set}?$select=${rel.name}&$top=25&$filter=${encodeURIComponent(`contains(${rel.name},'${q.replace(/'/g, "''")}')`)}`);
      const rows = (j.value || []).map(r => ({ id: r[rel.id], name: r[rel.name] }));
      $('#woList').innerHTML = rows.length ? rows.map((r, k) => `<button class="vrow" data-k="${k}"><span>${esc(r.name)}</span></button>`).join('') : '<div class="hint">چیزی پیدا نشد.</div>';
      $('#woList').querySelectorAll('.vrow').forEach(b => b.onclick = async () => {
        const r = rows[+b.dataset.k];
        if (!await ask(`کیس ${n}: «Working on» به «${r.name}» تغییر کند؟`)) return;
        try { await write('PATCH', `${root()}(${i.id})`, { [rel.nav + '@odata.bind']: `/${rel.set}(${r.id})` }); $('#woCur').textContent = r.name; $('#woList').innerHTML = ''; $('#woQ').value = ''; toast('تغییر کرد'); }
        catch (e) { alert('تغییر انجام نشد:\n' + e.message); }
      });
    } catch (e) { $('#woList').innerHTML = `<div class="errcard">${esc(e.message.slice(0, 200))}</div>`; }
  };
  $('#nAdd').onclick = async () => {
    const t = $('#nTxt').value.trim(); if (!t) return toast('متن یادداشت را بنویسید');
    if (noWrite) return toast('فقط با اتصال به CRM');
    if (!await ask(`این یادداشت روی کیس ${n} در CRM ثبت شود؟\n\n${t.slice(0, 200)}`)) return;
    try {
      const np = await navProp('annotation', 'objectid', 'incident', 'objectid_incident');
      await write('POST', `${baseApi()}/annotations`, { subject: t.slice(0, 60), notetext: t, [np + '@odata.bind']: `/incidents(${i.id})` });
      $('#nTxt').value = ''; toast('یادداشت ثبت شد'); drawNotes();
    } catch (e) { alert('ثبت یادداشت انجام نشد:\n' + e.message); }
  };
  $('#pAdd').onclick = async () => {
    const t = $('#pTxt').value.trim(); if (!t) return toast('متن پست را بنویسید');
    if (noWrite) return toast('فقط با اتصال به CRM');
    if (!await ask(`این پست روی تایم‌لاین کیس ${n} ثبت شود؟\n\n${t.slice(0, 200)}`)) return;
    try {
      const pp = await navProp('post', 'regardingobjectid', 'incident', 'regardingobjectid_incident_post');
      await write('POST', `${baseApi()}/posts`, { text: t, source: 2, [pp + '@odata.bind']: `/incidents(${i.id})` });
      $('#pTxt').value = ''; toast('پست ثبت شد'); drawPosts();
    } catch (e) { alert('ثبت پست انجام نشد:\n' + e.message); }
  };
  /* --- personal tracking --- */
  const save = () => { Object.assign(L(), { note: $('#fNote').value.trim(), patch: $('#fPatch').value, myStatus: $('#fMy').value.trim() }); LS.set('local', local); render(); };
  $('#fNote').oninput = save; $('#fPatch').onchange = save; $('#fMy').oninput = save;
  document.querySelectorAll('.sw').forEach(b => b.onclick = () => { L().color = b.dataset.c; LS.set('local', local); document.querySelectorAll('.sw').forEach(x => x.classList.toggle('on', x === b)); render(); });
  const pinLabel = () => $('#bWatch').textContent = watch[n] ? 'برداشتن سنجاق' : 'سنجاق کردن';
  pinLabel();
  $('#bWatch').onclick = () => { if (watch[n]) delete watch[n]; else watch[n] = i; LS.set('watch', watch); pinLabel(); render(); toast(watch[n] ? 'سنجاق شد' : 'سنجاق برداشته شد'); };
  $('#bOrgInfo').onclick = () => { if (!i.orgId) return toast('شناسه سازمان در این کیس نیست'); openOrgInfo(i.orgId, i.org); };
  $('#bOrg').onclick = () => { $('#sheet').hidden = true; pickOrg({ id: i.orgId, name: i.org || i.contact }); };
  $('#bClose').onclick = $('#bX').onclick = () => { $('#sheet').hidden = true; };
  $('#bCopy').onclick = async () => {
    const t = summary(i);
    try { await navigator.clipboard.writeText(t); } catch (e) { const ta = document.createElement('textarea'); ta.value = t; document.body.appendChild(ta); ta.select(); document.execCommand('copy'); ta.remove(); }
    toast('کپی شد');
  };
  const drawRem = () => {
    const list = (L().reminders || []).slice().sort((a, b) => new Date(a.at) - new Date(b.at));
    $('#remList').innerHTML = list.length ? list.map(r => `<div class="rem"><span>${esc(fmtDate(r.at))} — ${esc(r.text)}${new Date(r.at) < Date.now() ? ' (گذشته)' : ''}</span><button data-id="${r.id}" aria-label="حذف">${IC(ICONS.x, 'sm')}</button></div>`).join('') : '<div class="hint">یادآوری‌ای تنظیم نشده.</div>';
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


let woRel = LS.get('woRel', null);
async function woTarget() {
  if (woRel) return woRel;
  const j = await odata(`${baseApi()}/EntityDefinitions(LogicalName='incident')/ManyToOneRelationships?$select=ReferencedEntity,ReferencingEntityNavigationPropertyName&$filter=${encodeURIComponent("ReferencingAttribute eq 'brd_workingon'")}`);
  const h = (j.value || [])[0]; if (!h) throw new Error('فیلد brd_workingon در CRM پیدا نشد');
  const d = await odata(`${baseApi()}/EntityDefinitions(LogicalName='${h.ReferencedEntity}')?$select=EntitySetName,PrimaryNameAttribute,PrimaryIdAttribute`);
  woRel = { nav: h.ReferencingEntityNavigationPropertyName, set: d.EntitySetName, name: d.PrimaryNameAttribute, id: d.PrimaryIdAttribute };
  LS.set('woRel', woRel); return woRel;
}
/* ---------- metadata: navigation property names ---------- */
const navCache = LS.get('nav', {});
async function navProp(from, attr, target, guess) {
  const key = `${from}.${attr}>${target || ''}`;
  if (navCache[key]) return navCache[key];
  if (cfg.demo) return guess;
  try {
    const j = await odata(`${baseApi()}/EntityDefinitions(LogicalName='${from}')/ManyToOneRelationships?$select=ReferencingAttribute,ReferencedEntity,ReferencingEntityNavigationPropertyName&$filter=${encodeURIComponent(`ReferencingAttribute eq '${attr}'`)}`);
    const rows = j.value || [];
    const hit = rows.find(r => r.ReferencedEntity === target) || (target ? null : rows[0]);
    if (hit && hit.ReferencingEntityNavigationPropertyName) { navCache[key] = hit.ReferencingEntityNavigationPropertyName; LS.set('nav', navCache); return navCache[key]; }
  } catch (e) { /* fallback */ }
  return guess;
}
const copyText = async t => { try { await navigator.clipboard.writeText(t); } catch (e) { const ta = document.createElement('textarea'); ta.value = t; document.body.appendChild(ta); ta.select(); document.execCommand('copy'); ta.remove(); } toast('کپی شد'); };

/* ---------- org info (account + contacts) ---------- */
const ACC_ROWS = [['address1_composite', 'آدرس'], ['address1_line1', 'آدرس (خط ۱)'], ['address1_city', 'شهر'], ['address1_stateorprovince', 'استان'], ['address1_postalcode', 'کد پستی'], ['telephone1', 'تلفن'], ['telephone2', 'تلفن ۲'], ['fax', 'فکس'], ['emailaddress1', 'ایمیل'], ['websiteurl', 'وب‌سایت'], ['description', 'توضیحات']];
async function openOrgInfo(id, name) {
  $('#oinfoBody').innerHTML = `<div class="grab"></div><div class="sh-head"><div><div class="sh-num">اطلاعات سازمان</div><div class="sh-org">${esc(name || '')}</div></div><button class="x" id="oiX" aria-label="بستن">${IC(ICONS.x)}</button></div><div id="oiB"><div class="hint">در حال دریافت از CRM…</div></div>`;
  $('#oinfo').hidden = false; $('#oiX').onclick = () => { $('#oinfo').hidden = true; };
  if (cfg.demo) { $('#oiB').innerHTML = '<div class="hint">حالت دمو: اطلاعاتی نیست.</div>'; return; }
  const link = (v, kind) => kind === 'tel' ? `<a class="tel" href="tel:${esc(String(v).replace(/\s/g, ''))}">${esc(v)}</a>` : kind === 'mail' ? `<a class="tel" href="mailto:${esc(v)}">${esc(v)}</a>` : esc(v);
  let acc = null, cons = [], errs = [];
  try { acc = await odata(`${baseApi()}/accounts(${id})`); } catch (e) { errs.push('اکانت: ' + e.message); }
  try { cons = (await odata(`${baseApi()}/contacts?$select=fullname,jobtitle,telephone1,mobilephone,emailaddress1,statecode&$top=100&$filter=${encodeURIComponent('_parentcustomerid_value eq ' + id)}`)).value || []; } catch (e) { errs.push('مخاطبین: ' + e.message); }
  let h = '';
  if (acc) {
    const rows = ACC_ROWS.filter(r => acc[r[0]] && !(r[0] === 'address1_line1' && acc.address1_composite)).map(r => [r[1], acc[r[0]], /^telephone|fax/.test(r[0]) ? 'tel' : r[0] === 'emailaddress1' ? 'mail' : '']);
    h += `<div class="box"><div class="bt">مشخصات</div>${rows.length ? `<dl>${rows.map(r => `<dt>${r[0]}</dt><dd>${link(r[1], r[2])}</dd>`).join('')}</dl>` : '<div class="hint">آدرس یا تلفنی ثبت نشده.</div>'}<div class="btns"><button class="btn sec" id="oiCopy">کپی اطلاعات</button></div>
      <details><summary>همه فیلدهای اکانت</summary><dl class="ltr">${Object.keys(acc).filter(k => !NOISE.test(k) && !k.endsWith(FV) && acc[k] !== null && acc[k] !== '').map(k => `<dt>${esc(k)}</dt><dd>${esc(showv(acc, k))}</dd>`).join('')}</dl></details></div>`;
  }
  h += `<div class="box"><div class="bt">مخاطبین (${cons.length})</div>${cons.length ? cons.map(c => `<div class="crow"><div class="cn">${esc(c.fullname || '—')}</div>${c.jobtitle ? `<div class="cs">${esc(c.jobtitle)}</div>` : ''}<div class="cl">${c.mobilephone ? link(c.mobilephone, 'tel') : ''}${c.telephone1 ? link(c.telephone1, 'tel') : ''}${c.emailaddress1 ? link(c.emailaddress1, 'mail') : ''}</div></div>`).join('') : '<div class="hint">مخاطبی ثبت نشده.</div>'}</div>`;
  if (errs.length) h += `<div class="errcard">${esc(errs.join(' | '))}</div>`;
  $('#oiB').innerHTML = h;
  const cp = $('#oiCopy');
  if (cp) cp.onclick = () => copyText([name, ...ACC_ROWS.filter(r => acc[r[0]] && r[0] !== 'description').map(r => r[1] + ': ' + acc[r[0]]), '', 'مخاطبین:', ...cons.map(c => `${c.fullname || ''}${c.jobtitle ? ' (' + c.jobtitle + ')' : ''} — ${[c.mobilephone, c.telephone1, c.emailaddress1].filter(Boolean).join(' / ')}`)].join('\n'));
}

/* ---------- create new case ---------- */
function openCreate() {
  const cr = { org: null, contacts: [] };
  $('#createBody').innerHTML = `<div class="grab"></div><div class="sh-head"><div class="sh-num">ایجاد کیس جدید</div><button class="x" id="cX" aria-label="بستن">${IC(ICONS.x)}</button></div>
    <div class="box">
      <label style="margin-top:0">سازمان (اکانت)</label>
      <div class="act-row"><input id="cOq" placeholder="بخشی از نام سازمان…" autocomplete="off"><button class="btn sec" id="cOgo">جستجو</button></div>
      <div id="cOl"></div><div id="cOsel" class="hint"></div>
      <label>نماینده مرکز (مخاطب)</label><select id="cCon"><option value="">— ابتدا سازمان را انتخاب کنید —</option></select>
      <label>موضوع (Title)</label><input id="cTitle" placeholder="موضوع کیس">
      <label>شرح (Description)</label><textarea id="cDesc"></textarea>
      <label>سناریو</label><textarea id="cScen"></textarea>
      <label>ارجاع (Assign To)</label><select id="cAs"><option value="">— پیش‌فرض CRM —</option>${ASSIGN.map(([v, t]) => `<option value="${v}">${t}</option>`).join('')}</select>
      <details><summary>پیشرفته: فیلدهای اضافه (JSON)</summary><textarea dir="ltr" id="cExtra" placeholder='{"brd_xxx": "..."}'></textarea><div class="hint">اگر CRM فیلد اجباری دیگری خواست، اینجا به‌صورت JSON اضافه کنید. فیلد جستجو (lookup) با @odata.bind.</div></details>
      <div class="btns"><button class="btn" id="cGo">ایجاد کیس در CRM</button><button class="btn sec" id="cNo">انصراف</button></div>
    </div>`;
  $('#create').hidden = false; $('#cX').onclick = $('#cNo').onclick = () => { $('#create').hidden = true; };
  const showSel = () => { $('#cOsel').textContent = cr.org ? 'انتخاب‌شده: ' + cr.org.name : ''; };
  const pickAcc = async o => {
    cr.org = o; $('#cOl').innerHTML = ''; showSel(); $('#cCon').innerHTML = '<option value="">در حال دریافت مخاطبین…</option>';
    try {
      cr.contacts = (await odata(`${baseApi()}/contacts?$select=contactid,fullname,mobilephone&$top=100&$filter=${encodeURIComponent('_parentcustomerid_value eq ' + o.id)}`)).value || [];
      $('#cCon').innerHTML = '<option value="">— بدون مخاطب —</option>' + cr.contacts.map(c => `<option value="${c.contactid}">${esc(c.fullname || '')}${c.mobilephone ? ' — ' + esc(c.mobilephone) : ''}</option>`).join('');
    } catch (e) { $('#cCon').innerHTML = '<option value="">خطا در دریافت مخاطبین</option>'; }
  };
  const search = async () => {
    const q = toEn($('#cOq').value).trim(); if (q.length < 2) return toast('حداقل ۲ حرف');
    const loc = []; const seen = {};
    cache.items.forEach(i => { if (i.orgId && i.org.toLowerCase().includes(q.toLowerCase()) && !seen[i.orgId]) { seen[i.orgId] = 1; loc.push({ id: i.orgId, name: i.org }); } });
    let rem = [];
    if (!cfg.demo) { try { rem = ((await odata(`${baseApi()}/accounts?$select=accountid,name&$top=20&$filter=${encodeURIComponent(`contains(name,'${q.replace(/'/g, "''")}')`)}`)).value || []).map(a => ({ id: a.accountid, name: a.name })).filter(a => !seen[a.id]); } catch (e) { toast('خطا: ' + e.message.slice(0, 70)); } }
    const all = loc.concat(rem).slice(0, 25);
    $('#cOl').innerHTML = all.length ? all.map((o, k) => `<button class="vrow" data-k="${k}"><span>${esc(o.name)}</span></button>`).join('') : '<div class="hint">چیزی پیدا نشد.</div>';
    $('#cOl').querySelectorAll('.vrow').forEach(b => b.onclick = () => pickAcc(all[+b.dataset.k]));
  };
  $('#cOgo').onclick = search; $('#cOq').onkeydown = e => { if (e.key === 'Enter') search(); };
  $('#cGo').onclick = async () => {
    const title = $('#cTitle').value.trim();
    if (!cr.org) return toast('سازمان را انتخاب کنید');
    if (!title) return toast('موضوع را بنویسید');
    let extra = {}; const ex = $('#cExtra').value.trim();
    if (ex) { try { extra = JSON.parse(ex); } catch (e) { return toast('JSON فیلدهای اضافه معتبر نیست'); } }
    if (cfg.demo) return toast('در حالت دمو ساخت کیس ممکن نیست');
    if (!await ask(`کیس جدید برای «${cr.org.name}» با موضوع «${title}» در CRM ایجاد شود؟`)) return;
    $('#cGo').disabled = true;
    try {
      const body = { title };
      const d = $('#cDesc').value.trim(), sc = $('#cScen').value.trim(), as = $('#cAs').value, con = $('#cCon').value;
      if (d) body.description = d; if (sc) body.brd_scenario = sc; if (as) body[cfg.fields.assignee] = +as;
      const accAttr = cfg.fields.org.replace(/^_|_value$/g, '');
      body[(await navProp('incident', accAttr, 'account', accAttr)) + '@odata.bind'] = `/accounts(${cr.org.id})`;
      if (con) body[(await navProp('incident', 'customerid', 'contact', 'customerid_contact')) + '@odata.bind'] = `/contacts(${con})`;
      else body[(await navProp('incident', 'customerid', 'account', 'customerid_account')) + '@odata.bind'] = `/accounts(${cr.org.id})`;
      Object.assign(body, extra);
      const r = await write('POST', root(), body);
      const m = String(r.entity || '').match(/\(([0-9a-fA-F-]{36})\)/);
      $('#create').hidden = true; toast('کیس ایجاد شد');
      if (m) {
        try {
          const rec = await odata(`${root()}(${m[1]})?$select=${selectList()}`); const it = normalize(rec);
          cache.items.unshift(it); LS.set('cache', cache); render(); openSheet(it.number);
        } catch (e) { sync(false); }
      } else sync(false);
    } catch (e) { alert('ایجاد کیس انجام نشد:\n' + e.message); }
    $('#cGo').disabled = false;
  };
}

/* ---------- manager follow-ups (local) ---------- */
const FCOL = { red: ['قرمز', '#b3261e'], orange: ['نارنجی', '#e07b00'], yellow: ['زرد', '#d4a300'], green: ['سبز', '#1b7a43'], blue: ['آبی', '#1f5fa8'] };
function renderFups() {
  const q = toEn(state.q).trim().toLowerCase(), seg = state.fseg || 'open';
  const list = fups.filter(f => (seg === 'all' || (seg === 'done') === !!f.done) && (!state.fcol || f.color === state.fcol) && (!q || [f.ask, f.cases, f.org, f.mine, f.eng].join(' ').toLowerCase().includes(q))).sort((a, b) => new Date(b.upd) - new Date(a.upd));
  $('#meta').textContent = '';
  let h = `<div class="seg fseg">${[['open', 'باز'], ['done', 'انجام‌شده'], ['all', 'همه']].map(([k, t]) => `<button data-fseg="${k}" class="${seg === k ? 'on' : ''}">${t}</button>`).join('')}</div>`;
  h += `<div class="fcols"><button data-fcol="" class="fc ${!state.fcol ? 'on' : ''}" style="--c:var(--ink)">همه رنگ‌ها <small>${fups.filter(f => seg === 'all' || (seg === 'done') === !!f.done).length}</small></button>${Object.keys(FCOL).map(k => `<button data-fcol="${k}" class="fc ${state.fcol === k ? 'on' : ''}" style="--c:${FCOL[k][1]}">${FCOL[k][0]} <small>${fups.filter(f => f.color === k && (seg === 'all' || (seg === 'done') === !!f.done)).length}</small></button>`).join('')}</div>`;
  h += list.map(f => {
    const cl = String(f.cases || '').split(/[,،\s]+/).filter(Boolean).map(toEn);
    const cs = cl.map(n => { const it = find(n); return `<span class="mc lnk" data-case="${esc(n)}">${esc(n)}${it ? ' · ' + esc(it.status) : ''} ›</span>`; }).join('');
    const subs = cl.map(n => { const it = find(n) || (f.info || {})[n]; return it && it.subject ? `<div class="ans">${esc(n)}: ${esc(it.subject)}</div>` : ''; }).join('');
    return `<article class="fcard ${f.done ? 'done' : ''}" data-fup="${f.id}" style="${f.color ? 'border-inline-start:6px solid ' + FCOL[f.color][1] : ''}"><div class="ask">${esc(f.ask)}</div>
      ${f.org ? `<div class="contact">${esc(f.org)}</div>` : ''}${subs}${f.mine ? `<div class="ans"><b>وضعیت/پاسخ من:</b> ${esc(f.mine)}</div>` : ''}${f.eng ? `<div class="ans"><b>پاسخ پیگیری مهندسی:</b> ${esc(f.eng)}</div>` : ''}
      <div class="c-foot"><span class="pill ${f.done ? 'st-green' : 'st-amber'}">${f.done ? 'انجام شد' : 'باز'}</span>${cs}${(() => { const r = nextReminder(f); return r ? `<span class="mc">${IC(ICONS.bell, 'sm')}${esc(fmtDate(r.at))}</span>` : ''; })()}<span class="ago">${esc(ago(f.upd))}</span></div></article>`;
  }).join('');
  if (!list.length) h += `<div class="empty">${IC(ICONS.inbox)}<br>${fups.length ? 'موردی در این بخش نیست.' : 'هنوز پیگیری‌ای ثبت نکرده‌اید. با دکمه + اولین مورد را اضافه کنید.'}</div>`;
  $('#list').innerHTML = h;
}
function openFup(id) {
  const f = fups.find(x => x.id === id) || { id: '', ask: '', cases: '', org: '', mine: '', eng: '', done: false };
  $('#fupBody').innerHTML = `<div class="grab"></div><div class="sh-head"><div class="sh-num">${f.id ? 'ویرایش پیگیری' : 'پیگیری جدید از مدیر'}</div><button class="x" id="fX" aria-label="بستن">${IC(ICONS.x)}</button></div>
    <div class="box"><label style="margin-top:0">مدیر چه چیزی خواسته؟</label><textarea id="fAsk" placeholder="مثلاً: وضعیت مشکل ارسال نامه سازمان X را بگیر">${esc(f.ask)}</textarea>
      <div class="grid2"><div><label>شماره کیس‌ها (با کاما)</label><input id="fCases" dir="ltr" value="${esc(f.cases)}" placeholder="305852, 305610"></div><div><label>سازمان</label><input id="fpOrg" value="${esc(f.org)}"></div></div>
      <label>رنگ / اهمیت</label>
      <div class="sws" id="fCol"><button class="sw ${!f.color ? 'on' : ''}" data-c="" style="background:var(--surface2);border:1px dashed var(--mut)" aria-label="بدون رنگ"></button>${Object.keys(FCOL).map(k => `<button class="sw ${f.color === k ? 'on' : ''}" data-c="${k}" style="background:${FCOL[k][1]}" aria-label="${FCOL[k][0]}"></button>`).join('')}</div>
      <div id="fLive"></div>
      <label>وضعیت / آنچه به مدیر گفتم</label><textarea id="fMine">${esc(f.mine)}</textarea>
      <label>پاسخ پیگیری مهندسی</label><textarea id="fEng">${esc(f.eng)}</textarea>
      <label><input type="checkbox" id="fDone" ${f.done ? 'checked' : ''} style="width:auto"> انجام شد</label>
      <div class="sect">یادآوری</div><div id="fRemList"></div>
      <div class="quick" id="fQuick"><button data-q="1h">۱ ساعت دیگر</button><button data-q="3h">۳ ساعت دیگر</button><button data-q="t9">فردا ۹ صبح</button><button data-q="t14">فردا ۲ بعدازظهر</button></div>
      <div class="grid2"><div><label style="margin-top:0">زمان</label><input type="datetime-local" id="fRAt"></div><div><label style="margin-top:0">متن</label><input id="fRTxt" placeholder="پیگیری مدیر"></div></div>
      <div class="btns"><button class="btn sec" id="fRAdd">+ افزودن یادآوری</button></div>
      <div class="btns"><button class="btn" id="fSave">ذخیره</button><button class="btn sec" id="fCopy">کپی خلاصه</button>${f.id ? '<button class="btn sec" id="fDel">حذف</button>' : ''}</div></div>`;
  $('#fup').hidden = false; $('#fX').onclick = () => { $('#fup').hidden = true; };
  const info = Object.assign({}, f.info || {});
  const nums = () => String($('#fCases').value).split(/[,،\s]+/).filter(Boolean).map(toEn);
  const drawLive = () => {
    $('#fLive').innerHTML = nums().map(n => { const it = find(n) || info[n]; return it ? `<div class="hint"><button class="btn sec lnkb" data-case="${esc(n)}">باز کردن کیس ${esc(n)}</button> — ${esc(it.org || '')}: ${esc(it.subject || '')}${it.status ? ' · ' + esc(it.status) : ''}${it.assignee ? ' · ' + esc(it.assignee) : ''}</div>` : `<div class="hint">${esc(n)}: ${cfg.demo ? 'نامشخص' : 'در حال جستجو…'}</div>`; }).join('');
  };
  let lt = null;
  const live = () => {
    drawLive(); clearTimeout(lt);
    lt = setTimeout(async () => {
      for (const n of nums()) {
        if (!/^\d{3,}$/.test(n)) continue;
        let it = find(n) || info[n];
        if (!it && !cfg.demo) { try { it = (await fetchByNumber(n))[0]; } catch (e) { it = null; } }
        if (it) { info[n] = { org: it.org, subject: it.subject, status: it.status, assignee: it.assignee }; if (!$('#fpOrg').value.trim() && it.org) $('#fpOrg').value = it.org; }
        else info[n] = info[n] || null;
      }
      Object.keys(info).forEach(k => { if (!info[k]) delete info[k]; });
      drawLive();
    }, 600);
  };
  live(); $('#fCases').oninput = live;
  $('#fLive').onclick = e => { const b = e.target.closest('[data-case]'); if (b) openCaseByNumber(b.dataset.case); };
  const drawFRem = () => {
    const list = (f.reminders || []).slice().sort((a, b) => new Date(a.at) - new Date(b.at));
    $('#fRemList').innerHTML = list.length ? list.map(r => `<div class="rem"><span>${esc(fmtDate(r.at))} — ${esc(r.text)}${new Date(r.at) < Date.now() ? ' (گذشته)' : ''}</span><button data-id="${r.id}" aria-label="حذف">${IC(ICONS.x, 'sm')}</button></div>`).join('') : '<div class="hint">یادآوری‌ای تنظیم نشده.</div>';
    $('#fRemList').querySelectorAll('button').forEach(b => b.onclick = async () => {
      const id = +b.dataset.id, np = notif(); if (np) { try { await np.cancel({ notifications: [{ id }] }); } catch (e) { } }
      f.reminders = (f.reminders || []).filter(r => r.id !== id); saveFups(); drawFRem(); render();
    });
  }; drawFRem();
  document.querySelectorAll('#fQuick button').forEach(b => b.onclick = () => {
    const d = new Date(), q = b.dataset.q;
    if (q === '1h') d.setHours(d.getHours() + 1); else if (q === '3h') d.setHours(d.getHours() + 3); else { d.setDate(d.getDate() + 1); d.setHours(q === 't9' ? 9 : 14, 0, 0, 0); }
    $('#fRAt').value = toLocalInput(d);
  });
  $('#fRAdd').onclick = async () => {
    const v = $('#fRAt').value; if (!v) return toast('زمان یادآوری را انتخاب کنید');
    const at = new Date(v); if (at <= Date.now()) return toast('زمان باید در آینده باشد');
    const askT = $('#fAsk').value.trim(); if (!askT) return toast('اول بنویسید مدیر چه خواسته');
    if (!f.id) { Object.assign(f, read(), { id: 'f' + Date.now(), at: new Date().toISOString(), upd: new Date().toISOString() }); fups.push(f); }
    const text = $('#fRTxt').value.trim() || ('پیگیری مدیر: ' + askT.slice(0, 60));
    const rem = { id: Math.floor(Date.now() / 1000) % 2000000000, at: at.toISOString(), text };
    const np = notif();
    if (np) {
      try {
        const p = await np.requestPermissions(); if (p.display && p.display !== 'granted') toast('اجازه نمایش اعلان داده نشده؛ از تنظیمات گوشی فعالش کنید');
        await np.schedule({ notifications: [{ id: rem.id, title: 'پیگیری مدیر', body: text, schedule: { at: rem.at, allowWhileIdle: true } }] });
      } catch (e) { toast('خطا در تنظیم یادآوری: ' + String(e.message || e).slice(0, 60)); }
    } else toast('اعلان فقط داخل اپ اندروید کار می‌کند');
    (f.reminders = f.reminders || []).push(rem); saveFups();
    $('#fRAt').value = ''; $('#fRTxt').value = ''; drawFRem(); render(); toast('یادآوری ثبت شد');
  };
  let fcol = f.color || '';
  document.querySelectorAll('#fCol .sw').forEach(b => b.onclick = () => { fcol = b.dataset.c; document.querySelectorAll('#fCol .sw').forEach(x => x.classList.toggle('on', x === b)); buzz(10); });
  const read = () => ({ info, color: fcol, ask: $('#fAsk').value.trim(), cases: toEn($('#fCases').value).trim(), org: $('#fpOrg').value.trim(), mine: $('#fMine').value.trim(), eng: $('#fEng').value.trim(), done: $('#fDone').checked });
  $('#fSave').onclick = () => {
    const d = read(); if (!d.ask) return toast('بنویسید مدیر چه خواسته');
    if (f.id) Object.assign(f, d, { upd: new Date().toISOString() });
    else fups.push(Object.assign(f, d, { id: 'f' + Date.now(), at: new Date().toISOString(), upd: new Date().toISOString() }));
    saveFups(); $('#fup').hidden = true; render(); toast('ذخیره شد');
  };
  $('#fCopy').onclick = () => { const d = read(); copyText([`پیگیری: ${d.ask}`, d.org ? 'سازمان: ' + d.org : '', d.cases ? 'کیس‌ها: ' + d.cases : '', d.mine ? 'وضعیت: ' + d.mine : '', d.eng ? 'پاسخ مهندسی: ' + d.eng : '', 'وضعیت پیگیری: ' + (d.done ? 'انجام شد' : 'باز')].filter(Boolean).join('\n')); };
  const del = $('#fDel'); if (del) del.onclick = async () => { if (!await ask('این پیگیری حذف شود؟')) return; fups = fups.filter(x => x.id !== f.id); saveFups(); $('#fup').hidden = true; render(); };
}


/* ---------- activities (Service Activity) ---------- */
let actMetaCache = LS.get('actmeta', null);
const ACT_STATES = { 0: 'باز', 1: 'بسته', 2: 'لغو', 3: 'زمان‌بندی‌شده' };
const lab = a => (a.DisplayName && ((a.DisplayName.UserLocalizedLabel && a.DisplayName.UserLocalizedLabel.Label) || ((a.DisplayName.LocalizedLabels || [])[0] || {}).Label)) || '';
const actRoot = () => baseApi() + '/serviceappointments';
async function actMeta() {
  if (actMetaCache && actMetaCache.v === 2) return actMetaCache;
  const ov = cfg.act || {}; const m = { v: 2, project: null, placeOpts: [], execute: null, report: null, otStart: null, otEnd: null, effort: null, account: null, place: null, exOpts: [], close: null, errs: [] };
  let attrs = [];
  try { attrs = (await odata(`${baseApi()}/EntityDefinitions(LogicalName='serviceappointment')/Attributes?$select=LogicalName,AttributeType,DisplayName`)).value || []; }
  catch (e) { m.errs.push('metadata: ' + e.message.slice(0, 100)); }
  const find = (re, types) => { const a = attrs.find(x => re.test(lab(x)) && (!types || types.includes(x.AttributeType))); return a ? { name: a.LogicalName, type: a.AttributeType } : null; };
  m.execute = ov.execute ? { name: ov.execute, type: 'Picklist' } : find(/^\s*execute\s*status/i);
  m.report = ov.report ? { name: ov.report, type: 'Memo' } : find(/^\s*service\s*report/i);
  m.otStart = ov.otStart ? { name: ov.otStart, type: 'DateTime' } : find(/^\s*start\s*over\s*time/i);
  m.otEnd = ov.otEnd ? { name: ov.otEnd, type: 'DateTime' } : find(/^\s*end\s*over\s*time/i);
  m.effort = find(/^\s*actual\s*effort/i);
  m.account = find(/^\s*account\s*$/i, ['Lookup', 'Customer']);
  m.place = find(/^\s*place\s*of\s*work/i);
  m.project = find(/^\s*project\s*$/i, ['Lookup']);
  const pickOpts = async a => {
    try {
      const j = await odata(`${baseApi()}/EntityDefinitions(LogicalName='serviceappointment')/Attributes(LogicalName='${a.name}')/Microsoft.Dynamics.CRM.PicklistAttributeMetadata?$select=LogicalName&$expand=OptionSet($select=Options)`);
      return ((j.OptionSet || {}).Options || []).map(o => ({ v: o.Value, t: (o.Label && o.Label.UserLocalizedLabel && o.Label.UserLocalizedLabel.Label) || String(o.Value) }));
    } catch (e) { m.errs.push('options ' + a.name + ': ' + e.message.slice(0, 80)); return []; }
  };
  if (m.execute && /picklist|state|status/i.test(m.execute.type || 'Picklist')) m.exOpts = await pickOpts(m.execute);
  if (m.place && /picklist/i.test(m.place.type || '')) m.placeOpts = await pickOpts(m.place);
  try {
    const j = await odata(`${baseApi()}/EntityDefinitions(LogicalName='serviceappointment')/Attributes(LogicalName='statuscode')/Microsoft.Dynamics.CRM.StatusAttributeMetadata?$select=LogicalName&$expand=OptionSet($select=Options)`);
    const opts = ((j.OptionSet || {}).Options || []).filter(o => Number(o.State) === 1).map(o => ({ v: o.Value, t: (o.Label && o.Label.UserLocalizedLabel && o.Label.UserLocalizedLabel.Label) || '' }));
    const hit = opts.find(o => /complet|تکمیل|done/i.test(o.t)) || opts[0];
    if (hit) m.close = { state: 1, status: hit.v, label: hit.t };
  } catch (e) { m.errs.push('status: ' + e.message.slice(0, 100)); }
  if (!m.close) m.close = { state: 1, status: 8, label: 'Completed (حدسی)' };
  if (m.execute || attrs.length) { actMetaCache = m; LS.set('actmeta', m); }
  return m;
}
async function loadActs(manual) {
  if (cfg.demo) { state.actErr = 'در حالت دمو فعالیتی نیست.'; return render(); }
  if (state.actBusy) return;
  state.actBusy = true; state.actErr = ''; render();
  try {
    const seg = state.actSeg, name = seg === 'cur' ? ((cfg.act || {}).view1 || 'تمام فعالیت های من ماه جاری و آینده') : ((cfg.act || {}).view2 || 'تمام فعالیت های من ماه قبل');
    let url, ids = [], recs = null;
    const cv = (cfg._aview = cfg._aview || {})[seg];
    let view = cv && cv.q === name ? cv : null;
    if (!view) { try { view = Object.assign(await findView(name, 'serviceappointment'), { q: name }); cfg._aview[seg] = view; LS.set('cfg2', cfg); } catch (e) { view = null; } }
    if (view) {
      url = `${actRoot()}?${view.type}=${view.id}`; let pages = 0;
      while (url && pages++ < 20) { const j = await odata(url); (j.value || []).forEach(r => r.activityid && ids.push(r.activityid)); url = j['@odata.nextLink']; }
      recs = []; const chunks = []; for (let k = 0; k < ids.length; k += 15) chunks.push(ids.slice(k, k + 15));
      const worker = async () => { while (chunks.length) { const c = chunks.shift(); const j = await odata(`${actRoot()}?$filter=${encodeURIComponent(c.map(x => 'activityid eq ' + x).join(' or '))}`); (j.value || []).forEach(r => recs.push(r)); } };
      await Promise.all([worker(), worker(), worker()]);
    } else {
      const me = (await odata(`${baseApi()}/WhoAmI`)).UserId; const d = new Date(); d.setDate(1); d.setHours(0, 0, 0, 0);
      const a = seg === 'cur' ? new Date(d) : new Date(d.getFullYear(), d.getMonth() - 1, 1), b = seg === 'cur' ? null : new Date(d);
      let f = `_ownerid_value eq ${me} and scheduledstart ge ${a.toISOString()}` + (b ? ` and scheduledstart lt ${b.toISOString()}` : '');
      recs = (await odata(`${actRoot()}?$filter=${encodeURIComponent(f)}&$orderby=scheduledstart desc&$top=200`)).value || [];
      state.actErr = `ویوی «${name}» پیدا نشد؛ فعالیت‌های متعلق به خودتان (Owner) نمایش داده شد.`;
    }
    acts = { at: new Date().toISOString(), period: seg, items: recs, view: name }; LS.set('acts', acts);
    if (manual) toast('فعالیت‌ها بروزرسانی شد — ' + recs.length);
  } catch (e) { state.actErr = 'دریافت فعالیت‌ها ناموفق بود: ' + e.message; }
  state.actBusy = false; render();
}
const actField = (r, f) => f ? (r[f.name + FV] ?? r['_' + f.name + '_value' + FV] ?? r['_' + f.name + '_value'] ?? r[f.name] ?? '') : '';
function renderActs() {
  $('#btnSync').classList.toggle('spin', state.actBusy);
  const m = actMetaCache || {}, q = toEn(state.q).trim().toLowerCase();
  let h = `<div class="seg fseg">${[['cur', 'ماه جاری و آینده'], ['prev', 'ماه قبل']].map(([k, t]) => `<button data-aseg="${k}" class="${state.actSeg === k ? 'on' : ''}">${t}</button>`).join('')}</div>`;
  if (state.actErr) h += `<div class="errcard">${esc(state.actErr)}</div>`;
  const items = (acts.period === state.actSeg ? acts.items : []).filter(r => !q || [r.subject, actField(r, m.account), r['_regardingobjectid_value' + FV], actField(r, m.execute)].join(' ').toLowerCase().includes(q))
    .sort((a, b) => new Date(b.scheduledstart) - new Date(a.scheduledstart));
  if (state.actBusy && !items.length) h += '<div class="sk"></div><div class="sk"></div>';
  h += items.map(r => {
    const open = [0, 3].includes(Number(r.statecode)), ex = actField(r, m.execute) || r['statuscode' + FV] || '';
    return `<article class="card ${open ? '' : 'closed'}" data-act="${esc(r.activityid)}" style="--accent:${open ? COLORS.blue : '#bdb6ae'}">
      <div class="c-top"><span class="num">${esc(r.subject || '—')}</span><span class="ago">${esc(r.scheduledstart ? new Date(r.scheduledstart).toLocaleDateString('fa-IR') : '')}</span></div>
      <div class="org">${esc(actField(r, m.account) || r['_customers_value' + FV] || r['_regardingobjectid_value' + FV] || '—')}</div>
      <div class="c-foot"><span class="pill ${open ? 'st-amber' : 'st-green'}">${esc(ACT_STATES[r.statecode] || r['statecode' + FV] || '')}</span>${ex ? `<span class="mc">${esc(ex)}</span>` : ''}
      ${r.scheduledstart ? `<span class="mc">${esc(new Date(r.scheduledstart).toLocaleTimeString('fa-IR', { hour: '2-digit', minute: '2-digit' }))} – ${esc(r.scheduledend ? new Date(r.scheduledend).toLocaleTimeString('fa-IR', { hour: '2-digit', minute: '2-digit' }) : '')}</span>` : ''}</div></article>`;
  }).join('');
  if (!items.length && !state.actBusy) h += `<div class="empty">${IC(ICONS.inbox)}<br>${acts.at ? 'فعالیتی نیست.' : 'برای دریافت فعالیت‌ها بروزرسانی (⟳) را بزنید.'}</div>`;
  $('#meta').textContent = ''; $('#list').innerHTML = h;
}
/* --- Jalali helpers --- */
const dv = (a, b) => Math.trunc(a / b);
function g2j(gy, gm, gd) {
  const gdm = [0, 31, 59, 90, 120, 151, 181, 212, 243, 273, 304, 334];
  let jy = gy <= 1600 ? 0 : 979; gy -= gy <= 1600 ? 621 : 1600;
  const gy2 = gm > 2 ? gy + 1 : gy;
  let days = 365 * gy + dv(gy2 + 3, 4) - dv(gy2 + 99, 100) + dv(gy2 + 399, 400) - 80 + gd + gdm[gm - 1];
  jy += 33 * dv(days, 12053); days %= 12053; jy += 4 * dv(days, 1461); days %= 1461;
  if (days > 365) { jy += dv(days - 1, 365); days = (days - 1) % 365; }
  return [jy, days < 186 ? 1 + dv(days, 31) : 7 + dv(days - 186, 30), 1 + (days < 186 ? days % 31 : (days - 186) % 30)];
}
function j2g(jy, jm, jd) {
  let gy = jy <= 979 ? 621 : 1600; jy -= jy <= 979 ? 0 : 979;
  let days = 365 * jy + dv(jy, 33) * 8 + dv((jy % 33) + 3, 4) + 78 + jd + (jm < 7 ? (jm - 1) * 31 : (jm - 7) * 30 + 186);
  gy += 400 * dv(days, 146097); days %= 146097;
  if (days > 36524) { gy += 100 * dv(--days, 36524); days %= 36524; if (days >= 365) days++; }
  gy += 4 * dv(days, 1461); days %= 1461;
  if (days > 365) { gy += dv(days - 1, 365); days = (days - 1) % 365; }
  let gd = days + 1; const sal = [0, 31, (gy % 4 === 0 && gy % 100 !== 0) || gy % 400 === 0 ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31]; let gm = 0;
  while (gm < 13 && gd > sal[gm]) { gd -= sal[gm]; gm++; }
  return [gy, gm, gd];
}
const p2 = x => String(x).padStart(2, '0');
const isoToJ = iso => { if (!iso) return ['', '']; const d = new Date(iso); if (isNaN(d)) return ['', '']; const [y, m, dd] = g2j(d.getFullYear(), d.getMonth() + 1, d.getDate()); return [`${y}/${p2(m)}/${p2(dd)}`, `${p2(d.getHours())}:${p2(d.getMinutes())}`]; };
function jToIso(ds, ts) {
  ds = toEn(ds).trim(); ts = (ts || '').trim(); if (!ds) return null;
  const m = ds.match(/^(\d{4})[\/\-.](\d{1,2})[\/\-.](\d{1,2})$/); if (!m) return undefined;
  const [gy, gm, gd] = j2g(+m[1], +m[2], +m[3]); const t = (ts || '00:00').split(':');
  const d = new Date(gy, gm - 1, gd, +t[0] || 0, +t[1] || 0); return isNaN(d) ? undefined : d.toISOString();
}
const dtField = (id, label, iso, dis) => { const [d, t] = isoToJ(iso); return `<label>${label}</label><div class="dtrow"><input id="${id}D" class="jd" dir="ltr" inputmode="numeric" placeholder="1405/09/25" value="${d}" ${dis ? 'disabled' : ''}><input id="${id}T" type="time" value="${t}" ${dis ? 'disabled' : ''}></div>`; };

async function openAct(id) {
  const r0 = acts.items.find(x => x.activityid === id); if (!r0) return;
  $('#actBody').innerHTML = `<div class="grab"></div><div class="sh-head"><div><div class="sh-num">${esc(r0.subject || 'فعالیت')}</div></div><button class="x" id="aX" aria-label="بستن">${IC(ICONS.x)}</button></div><div id="aB"><div class="hint">در حال دریافت از CRM…</div></div>`;
  $('#act').hidden = false; $('#aX').onclick = () => { $('#act').hidden = true; };
  let m, r, res = [];
  try { [m, r] = await Promise.all([actMeta(), odata(`${actRoot()}(${id})`)]); } catch (e) { $('#aB').innerHTML = `<div class="errcard">${esc(e.message)}</div>`; return; }
  try { res = ((await odata(`${baseApi()}/activityparties?$select=_partyid_value,participationtypemask&$filter=${encodeURIComponent('_activityid_value eq ' + id)}`)).value || []).filter(x => Number(x.participationtypemask) === 10).map(x => x['_partyid_value' + FV]).filter(Boolean); } catch (e) { /* ignore */ }
  const editable = [0, 3].includes(Number(r.statecode));
  const dis = !editable;
  const pj = actField(r, m.project) || r['_brd_project_value' + FV];
  const rows = [['مشتری/اکانت', actField(r, m.account) || r['_customers_value' + FV]], ['مربوط به (Regarding)', r['_regardingobjectid_value' + FV]], ['سرویس', r['_serviceid_value' + FV]], ['پروژه (Project)', pj], ['منابع (Resources)', res.join('، ')], ['وضعیت', ACT_STATES[r.statecode] || r['statecode' + FV]]].filter(x => x[1]);
  const miss = ['execute', 'report', 'otStart', 'otEnd'].filter(k => !m[k]);
  const placeVal = m.place ? r[m.place.name] : null;
  const init = {};
  $('#aB').innerHTML = `<div class="box"><dl>${rows.map(x => `<dt>${x[0]}</dt><dd>${esc(x[1])}</dd>`).join('')}</dl></div>
    ${r.description ? `<div class="box"><div class="bt">شرح کار (Description)</div><div class="note big">${esc(r.description)}</div></div>` : ''}
    ${miss.length ? `<div class="errcard">این فیلدها در CRM پیدا نشد: ${miss.join('، ')} — نام فنی را در تنظیمات (بخش فعالیت‌ها) وارد کنید.</div>` : ''}
    ${dis ? '<div class="hint">این فعالیت بسته یا لغو شده است؛ CRM اجازه ویرایش نمی‌دهد.</div>' : ''}
    <div class="box"><div class="bt">ویرایش فعالیت</div>
      ${dtField('aSs', 'Start Time (برنامه‌ریزی)', r.scheduledstart, dis)}${dtField('aSe', 'End Time (برنامه‌ریزی)', r.scheduledend, dis)}
      ${dtField('aAs', 'Actual Start', r.actualstart, dis)}${dtField('aAe', 'Actual End', r.actualend, dis)}
      <div class="btns" style="margin-top:6px"><button class="btn sec lnkb" id="aCopyS" ${dis ? 'disabled' : ''}>کپی Actual از ساعت برنامه‌ریزی</button></div>
      ${dtField('aOs', 'Start Overtime', r[(m.otStart || {}).name], dis || !m.otStart)}${dtField('aOe', 'End Overtime', r[(m.otEnd || {}).name], dis || !m.otEnd)}
      <label>محل کار (Place of work)</label>
      ${m.placeOpts && m.placeOpts.length ? `<select id="aPl" ${dis ? 'disabled' : ''}><option value="">${esc(r[m.place.name + FV] || '— بدون تغییر —')}</option>${m.placeOpts.map(o => `<option value="${o.v}" ${String(placeVal) === String(o.v) ? 'selected' : ''}>${esc(o.t)}</option>`).join('')}</select>` : `<div class="hint">${esc(m.place ? (r[m.place.name + FV] || r['_' + m.place.name + '_value' + FV] || '—') + ' (فقط نمایش؛ نوع فیلد قابل‌ویرایش نیست)' : 'فیلد محل کار پیدا نشد')}</div>`}
      <label>Execute Status</label>
      <select id="aEx" ${dis || !m.execute ? 'disabled' : ''}><option value="">— بدون تغییر —</option>${(m.exOpts || []).map(o => `<option value="${o.v}" ${String(r[(m.execute || {}).name]) === String(o.v) ? 'selected' : ''}>${esc(o.t)}</option>`).join('')}</select>
      <label>گزارش کار (Service Report)</label><textarea id="aRep" ${dis || !m.report ? 'disabled' : ''}>${esc(r[(m.report || {}).name] || '')}</textarea>
      <div class="btns"><button class="btn" id="aSave" ${dis ? 'disabled' : ''}>ذخیره</button><button class="btn sec" id="aCancel">انصراف</button></div>
      <div class="hint">فقط مواردی که تغییر داده‌اید ذخیره می‌شود. وضعیت فعالیت (Scheduled) و بقیه فیلدها دست‌نخورده می‌ماند. تاریخ‌ها شمسی هستند، مثل ۱۴۰۵/۰۹/۲۵.</div></div>`;
  const ids = ['aSs', 'aSe', 'aAs', 'aAe', 'aOs', 'aOe'];
  const cur = k => $('#' + k + 'D').value.trim() + '|' + $('#' + k + 'T').value;
  ids.forEach(k => init[k] = cur(k)); init.aPl = $('#aPl') ? $('#aPl').value : ''; init.aEx = $('#aEx').value; init.aRep = $('#aRep').value;
  $('#aCancel').onclick = () => { $('#act').hidden = true; };
  $('#aCopyS').onclick = () => { $('#aAsD').value = $('#aSsD').value; $('#aAsT').value = $('#aSsT').value; $('#aAeD').value = $('#aSeD').value; $('#aAeT').value = $('#aSeT').value; };
  $('#aSave').onclick = async () => {
    const body = {}; const bad = [];
    const map = { aSs: 'scheduledstart', aSe: 'scheduledend', aAs: 'actualstart', aAe: 'actualend', aOs: (m.otStart || {}).name, aOe: (m.otEnd || {}).name };
    ids.forEach(k => {
      if (cur(k) === init[k] || !map[k]) return;
      if (!$('#' + k + 'D').value.trim()) return;
      const iso = jToIso($('#' + k + 'D').value, $('#' + k + 'T').value);
      if (iso === undefined) bad.push(k); else if (iso) body[map[k]] = iso;
    });
    if (bad.length) return toast('تاریخ را به شکل ۱۴۰۵/۰۹/۲۵ بنویسید');
    const ss = body.scheduledstart || r.scheduledstart, se = body.scheduledend || r.scheduledend;
    if ((body.scheduledstart || body.scheduledend) && ss && se && new Date(se) < new Date(ss)) return toast('End Time قبل از Start Time است');
    const as = body.actualstart || r.actualstart, ae = body.actualend || r.actualend;
    if ((body.actualstart || body.actualend) && as && ae && new Date(ae) < new Date(as)) return toast('Actual End قبل از Actual Start است');
    if (body[map.aOs] || body[map.aOe]) { if (!($('#aOsD').value.trim() && $('#aOeD').value.trim())) return toast('شروع و پایان اضافه‌کاری هر دو لازم است'); }
    if ($('#aPl') && $('#aPl').value !== init.aPl && $('#aPl').value) body[m.place.name] = +$('#aPl').value;
    if ($('#aEx').value !== init.aEx && $('#aEx').value && m.execute) body[m.execute.name] = +$('#aEx').value;
    if ($('#aRep').value !== init.aRep && m.report) body[m.report.name] = $('#aRep').value;
    if (!Object.keys(body).length) return toast('تغییری برای ذخیره نیست');
    if (!await ask(`تغییرات فعالیت «${r.subject || ''}» ذخیره شود؟ (وضعیت فعالیت تغییر نمی‌کند)`)) return;
    $('#aSave').disabled = true;
    try {
      await write('PATCH', `${actRoot()}(${id})`, body); Object.assign(r0, body); LS.set('acts', acts);
      $('#act').hidden = true; render(); toast('ذخیره شد');
    } catch (e) { alert('ذخیره انجام نشد:\n' + e.message); $('#aSave').disabled = false; }
  };
}


/* ---------- dashboards ---------- */
const esn = LS.get('esn', {}), attrLab = {};
async function entitySet(t) {
  if (esn[t]) return esn[t];
  let n = null;
  try { n = (await odata(`${baseApi()}/EntityDefinitions(LogicalName='${t}')?$select=EntitySetName`)).EntitySetName; } catch (e) { /* guess */ }
  if (!n) n = /y$/.test(t) ? t.slice(0, -1) + 'ies' : t + 's';
  esn[t] = n; LS.set('esn', esn); return n;
}
async function attrLabels(t) {
  if (attrLab[t]) return attrLab[t];
  const m = {};
  try { ((await odata(`${baseApi()}/EntityDefinitions(LogicalName='${t}')/Attributes?$select=LogicalName,DisplayName`)).value || []).forEach(a => { m[a.LogicalName] = lab(a); }); } catch (e) { /* ignore */ }
  return (attrLab[t] = m);
}
const gid = x => String(x || '').replace(/[{}]/g, '').toLowerCase();
const cellVal = (r, n) => { let v = r[n + FV] ?? r['_' + n + '_value' + FV] ?? r['_' + n + '_value'] ?? r[n]; if (v == null || v === '') return ''; return /^\d{4}-\d\d-\d\dT/.test(String(v)) ? fmtDate(v) : String(v); };
async function dashList() {
  const out = []; state.dashErr = '';
  for (const [set, kind] of [['systemforms', 'سیستمی'], ['userforms', 'شخصی (My Dashboards)']]) {
    const tries = [`$select=name&$filter=${encodeURIComponent('type eq 0')}`, `$select=name`, `$filter=${encodeURIComponent('type eq 0')}`];
    let ok = false, lastErr = '';
    for (const q of tries) {
      try {
        let url = `${baseApi()}/${set}?${q}`, pages = 0;
        while (url && pages++ < 5) {
          const j = await odata(url);
          (j.value || []).forEach(d => { const id = d.userformid || d.formid || d[set.slice(0, -1) + 'id']; if (id && d.name && (d.type === undefined || d.type === 0)) out.push({ id, set, name: d.name, kind }); });
          url = j['@odata.nextLink'];
        }
        ok = true; break;
      } catch (e) { lastErr = e.message; }
    }
    if (!ok) { if (set === 'systemforms') throw new Error(lastErr); state.dashErr = 'داشبوردهای شخصی (My Dashboards) دریافت نشد: ' + lastErr.slice(0, 160); }
  }
  return out;
}
async function openDashList() {
  $('#dashBody').innerHTML = `<div class="grab"></div><div class="sh-head"><div class="sh-num">داشبوردها</div><button class="x" id="dX" aria-label="بستن">${IC(ICONS.x)}</button></div><div class="hint">در حال دریافت فهرست…</div>`;
  $('#dash').hidden = false; $('#dX').onclick = () => { $('#dash').hidden = true; };
  if (cfg.demo) { $('#dashBody').innerHTML += '<div class="hint">حالت دمو: داشبوردی نیست.</div>'; return; }
  let list;
  try { list = state.dashes || (state.dashes = await dashList()); } catch (e) { $('#dashBody').innerHTML += `<div class="errcard">${esc(e.message)}</div>`; return; }
  const rec = cfg.dashRecent || [];
  list = list.slice().sort((a, b) => (a.kind === b.kind ? 0 : a.kind.startsWith('سیستمی') ? 1 : -1) || (rec.indexOf(a.id) < 0 ? 99 : rec.indexOf(a.id)) - (rec.indexOf(b.id) < 0 ? 99 : rec.indexOf(b.id)) || a.name.localeCompare(b.name, 'fa'));
  $('#dashBody').innerHTML = `<div class="grab"></div><div class="sh-head"><div class="sh-num">داشبوردها (${list.length})</div><button class="x" id="dX" aria-label="بستن">${IC(ICONS.x)}</button></div>${state.dashErr ? `<div class="errcard">${esc(state.dashErr)}</div>` : ''}<input id="dQ" placeholder="جستجو در نام داشبوردها…" autocomplete="off"><div id="dL"></div>`;
  $('#dX').onclick = () => { $('#dash').hidden = true; };
  const draw = () => {
    const q = $('#dQ').value.trim().toLowerCase(); const v = list.filter(d => d.name.toLowerCase().includes(q));
    let lastK = '';
    $('#dL').innerHTML = v.map(d => { const hd = d.kind !== lastK ? `<div class="sect">${esc(d.kind)}</div>` : ''; lastK = d.kind; return hd + `<button class="vrow" data-k="${list.indexOf(d)}"><span>${esc(d.name)}</span></button>`; }).join('') || '<div class="hint">داشبوردی پیدا نشد.</div>';
    $('#dL').querySelectorAll('.vrow').forEach(b => b.onclick = () => openDashboard(list[+b.dataset.k]));
  };
  $('#dQ').oninput = draw; draw();
}
async function openDashboard(d) {
  cfg.dashRecent = [d.id, ...(cfg.dashRecent || []).filter(x => x !== d.id)].slice(0, 8); LS.set('cfg2', cfg);
  $('#dashBody').innerHTML = `<div class="grab"></div><div class="sh-head"><div><div class="sh-num">${esc(d.name)}</div></div><button class="x" id="dX" aria-label="بستن">${IC(ICONS.x)}</button></div><div class="btns" style="margin:0 0 8px"><button class="btn sec lnkb" id="dBack">‹ همه داشبوردها</button><button class="btn sec lnkb" id="dRel">بروزرسانی</button></div><div id="dSum" class="os-chips"></div><div id="dComp"><div class="hint">در حال دریافت طراحی داشبورد…</div></div>`;
  $('#dX').onclick = () => { $('#dash').hidden = true; }; $('#dBack').onclick = openDashList; $('#dRel').onclick = () => openDashboard(d);
  let xml;
  try { xml = (await odata(`${baseApi()}/${d.set}(${d.id})?$select=formxml`)).formxml; } catch (e) { $('#dComp').innerHTML = `<div class="errcard">${esc(e.message)}</div>`; return; }
  const doc = new DOMParser().parseFromString(xml, 'text/xml');
  const comps = [...doc.querySelectorAll('cell')].map(c => {
    const ctl = c.querySelector('control'); if (!ctl) return null;
    const P = n => { const e = ctl.querySelector('parameters > ' + n); return e ? e.textContent.trim() : ''; };
    const l = c.querySelector('labels label'); const view = gid(P('ViewId') || (P('ViewIds') || '').split(',')[0]);
    return { title: (l && l.getAttribute('description')) || '', view, vis: gid(P('VisualizationId')), ent: P('TargetEntityType'), user: /true/i.test(P('IsUserView')), userChart: /true/i.test(P('IsUserChart')), cls: ctl.getAttribute('classid') || '' };
  }).filter(Boolean);
  if (!comps.length) { $('#dComp').innerHTML = '<div class="hint">این داشبورد بخش قابل نمایشی ندارد.</div>'; return; }
  $('#dComp').innerHTML = comps.map((c, k) => `<div class="box dcomp" id="dc${k}"><div class="bt">${esc(c.title || (c.vis ? 'نمودار' : 'لیست'))}<span class="dcnt" id="dn${k}"></span></div><div class="dctl"><select id="dv${k}" aria-label="ویو"></select>${c.vis ? `<button class="btn sec lnkb" id="dm${k}">نمایش لیست</button>` : ''}</div><div class="dcb" id="db${k}"><div class="hint">در حال دریافت…</div></div></div>`).join('');
  const sums = {};
  const setSum = () => { $('#dSum').innerHTML = Object.values(sums).map(x => `<span class="mc">${esc(x[0])}: <b>${esc(x[1])}</b></span>`).join(''); };
  comps.forEach((c, k) => {
    c.cur = c.view ? { id: c.view, user: c.user } : null; c.mode = c.vis ? 'chart' : 'list';
    const run = async () => {
      const box = $('#db' + k); if (!box) return; box.innerHTML = '<div class="hint">در حال دریافت…</div>';
      try {
        if (c.mode === 'chart') { await renderChart(c, box, c.cur); const e = $('#dn' + k); if (e) e.textContent = ''; delete sums[k]; setSum(); }
        else if (c.cur && c.ent) { const n = await renderViewList(c, box, c.cur); const e = $('#dn' + k); if (e) e.textContent = n.label; sums[k] = [c.title || c.ent, n.label]; setSum(); }
        else box.innerHTML = '<div class="hint">این نوع بخش (مثل Iframe یا Web Resource) در اپ پشتیبانی نمی‌شود.</div>';
      } catch (e) { if ($('#db' + k)) $('#db' + k).innerHTML = `<div class="errcard">${esc(e.message.slice(0, 200))}</div>`; }
      fillViews();
    };
    let filled = false;
    const fillViews = async () => {
      const sel = $('#dv' + k); if (!sel || filled || !c.ent) return; filled = true;
      const vs = await viewsFor(c.ent);
      const curKey = c.cur ? (c.cur.user ? 'u:' : 's:') + c.cur.id : '';
      const og = (t, arr) => arr.length ? `<optgroup label="${t}">${arr.map(v => `<option value="${v.user ? 'u:' : 's:'}${v.id}" ${(v.user ? 'u:' : 's:') + v.id === curKey ? 'selected' : ''}>${esc(v.name)}</option>`).join('')}</optgroup>` : '';
      sel.innerHTML = (c.cur ? '' : '<option value="">— پیش‌فرض نمودار —</option>') + og('System Views', vs.filter(v => !v.user)) + og('My Views', vs.filter(v => v.user));
      if (c.cur && !vs.find(v => v.id === c.cur.id)) sel.insertAdjacentHTML('afterbegin', `<option value="${c.cur.user ? 'u:' : 's:'}${c.cur.id}" selected>ویوی داشبورد</option>`);
    };
    $('#dv' + k).onchange = e => { const v = e.target.value; c.cur = v ? { user: v[0] === 'u', id: v.slice(2) } : null; run(); };
    const mb = $('#dm' + k); if (mb) mb.onclick = () => { c.mode = c.mode === 'chart' ? 'list' : 'chart'; mb.textContent = c.mode === 'chart' ? 'نمایش لیست' : 'نمایش نمودار'; run(); };
    if (c.ent) fillViews();
    run();
  });
}
const viewCache = {};
async function viewsFor(ent) {
  if (viewCache[ent]) return viewCache[ent];
  const out = [];
  for (const [set, key, user, flt] of [['savedqueries', 'savedqueryid', false, " and querytype eq 0 and statecode eq 0"], ['userqueries', 'userqueryid', true, '']]) {
    try { ((await odata(`${baseApi()}/${set}?$select=${key},name&$orderby=name&$filter=${encodeURIComponent(`returnedtypecode eq '${ent}'${flt}`)}`)).value || []).forEach(v => out.push({ id: v[key], name: v.name, user })); }
    catch (e) { if (!user) { try { ((await odata(`${baseApi()}/${set}?$select=${key},name&$filter=${encodeURIComponent(`returnedtypecode eq '${ent}'`)}`)).value || []).forEach(v => out.push({ id: v[key], name: v.name, user })); } catch (e2) { /* ignore */ } } }
  }
  return (viewCache[ent] = out);
}
const rowsHtml = (c, rows, cols, L, more) => {
  const key = r => r[c.ent + 'id'] || r.activityid || '';
  return rows.slice(0, 25).map(r => `<div class="drow ${['incident', 'serviceappointment'].includes(c.ent) ? 'clk' : ''}" ${key(r) ? `data-ent="${esc(c.ent)}" data-rid="${esc(key(r))}"` : ''}>${cols.map((n, i) => { const v = cellVal(r, n); return v && i > 0 && !isStatusCol(n, L[n]) ? `<div class="dt2"><span>${esc(L[n] || n)}</span> ${esc(v)}</div>` : (v && i === 0 ? `<div class="dt1">${esc(v)}</div>` : ''); }).join('')}<div class="dtags">${cols.map((n, i) => { const v = cellVal(r, n); return v && (i > 0 || isStatusCol(n, L[n])) && isStatusCol(n, L[n]) ? `<span class="pill ${pillCls(v)}" title="${esc(L[n] || n)}">${esc(v)}</span>` : ''; }).join('')}</div></div>`).join('') + (rows.length > 25 ? `<div class="hint">۲۵ مورد اول از ${rows.length}${more ? '+' : ''} نمایش داده شد.</div>` : '');
};
const layoutCols = async (cv) => { try { const lx = (await odata(`${baseApi()}/${cv.user ? 'userqueries' : 'savedqueries'}(${cv.id})?$select=layoutxml`)).layoutxml; return [...new DOMParser().parseFromString(lx, 'text/xml').querySelectorAll('cell')].map(x => x.getAttribute('name')).filter(n => n && !/\./.test(n)); } catch (e) { return []; } };
const guessCols = rows => Object.keys(rows[0] || {}).filter(k => !k.includes('@') && (!/^_.*_value$/.test(k) || true) && !/^(versionnumber|timezoneruleversionnumber|utcconversiontimezonecode)$/.test(k)).map(k => k.replace(/^_|_value$/g, '')).filter((v, i, a) => a.indexOf(v) === i).slice(0, 5);
async function renderViewList(c, box, cv) {
  const set = await entitySet(c.ent), vs = cv.user ? 'userqueries' : 'savedqueries', vk = cv.user ? 'userQuery' : 'savedQuery';
  let cols = [];
  try { const lx = (await odata(`${baseApi()}/${vs}(${cv.id})?$select=layoutxml`)).layoutxml; cols = [...new DOMParser().parseFromString(lx, 'text/xml').querySelectorAll('cell')].map(x => x.getAttribute('name')).filter(n => n && !/\./.test(n)); } catch (e) { /* fallback */ }
  let url = `${baseApi()}/${set}?${vk}=${cv.id}`, rows = [], pages = 0, more = false;
  while (url && pages++ < 4) { const j = await odata(url); rows = rows.concat(j.value || []); url = j['@odata.nextLink']; }
  more = !!url;
  const label = rows.length + (more ? '+' : '');
  if (!rows.length) { box.innerHTML = '<div class="hint">موردی نیست.</div>'; return { label: '۰' }; }
  if (!cols.length) cols = Object.keys(rows[0]).filter(k => !k.includes('@') && !/^_.*_value$/.test(k) || /_value$/.test(k)).slice(0, 5).map(k => k.replace(/^_|_value$/g, ''));
  cols = cols.slice(0, 5);
  const L = await attrLabels(c.ent);
  box.innerHTML = rowsHtml(c, rows, cols, L, more);
  return { label };
}
async function renderChart(c, box, cv) {
  const vis = (c.userChart ? 'userqueryvisualizations' : 'savedqueryvisualizations');
  const v = await odata(`${baseApi()}/${vis}(${c.vis})?$select=name,datadescription,presentationdescription,primaryentitytypecode`);
  const dd = new DOMParser().parseFromString(v.datadescription, 'text/xml'), fe = dd.querySelector('fetch');
  if (!fe) throw new Error('تعریف نمودار خوانا نیست');
  const ent = v.primaryentitytypecode || c.ent; if (!c.ent) c.ent = ent;
  const chartFilters = [...fe.querySelector('entity').children].filter(x => x.tagName === 'filter').map(x => x.cloneNode(true));
  if (cv && cv.id) {
    const vx = (await odata(`${baseApi()}/${cv.user ? 'userqueries' : 'savedqueries'}(${cv.id})?$select=fetchxml`)).fetchxml;
    const vEnt = new DOMParser().parseFromString(vx, 'text/xml').querySelector('fetch > entity'), cEnt = fe.querySelector('entity');
    if (vEnt && cEnt) {
      const vf = [...vEnt.children].filter(x => x.tagName === 'filter');
      if (vf.length) { const w = dd.createElement('filter'); w.setAttribute('type', 'and'); [...cEnt.children].filter(x => x.tagName === 'filter').forEach(f => w.appendChild(f)); vf.forEach(f => w.appendChild(dd.importNode(f, true))); cEnt.appendChild(w); }
      [...vEnt.children].filter(x => x.tagName === 'link-entity').forEach(l => cEnt.appendChild(dd.importNode(l, true)));
    }
  }
  const fetchXml = new XMLSerializer().serializeToString(fe).replace(/ xmlns="[^"]*"/g, '');
  const set = await entitySet(ent);
  const j = await odata(`${baseApi()}/${set}?fetchXml=${encodeURIComponent(fetchXml)}`);
  const attrs = [...fe.querySelectorAll('attribute')]; const groups = attrs.filter(a => a.getAttribute('groupby') === 'true').map(a => a.getAttribute('alias')), meas = attrs.filter(a => a.getAttribute('aggregate')).map(a => a.getAttribute('alias'));
  const rows = j.value || [];
  if (!rows.length) { box.innerHTML = '<div class="hint">داده‌ای نیست.</div>'; return; }
  const agg = new Map();
  rows.forEach(r => { const cat = groups.length ? (r[groups[0] + FV] ?? r[groups[0]] ?? '—') : 'مجموع'; const val = Number(r[meas[0]] ?? 0) || 0; agg.set(String(cat), (agg.get(String(cat)) || 0) + val); });
  const g0 = attrs.find(a => a.getAttribute('groupby') === 'true');
  const drillable = !!g0 && !g0.getAttribute('dategrouping') && g0.parentNode.tagName === 'entity';
  const rawOf = new Map(); if (drillable) rows.forEach(r => { const cat = String(r[g0.getAttribute('alias') + FV] ?? r[g0.getAttribute('alias')] ?? '—'); if (!rawOf.has(cat)) rawOf.set(cat, r[g0.getAttribute('alias')]); });
  const items = [...agg.entries()], max = Math.max(...items.map(x => x[1]), 1), tot = items.reduce((a, x) => a + x[1], 0);
  const ct = (v.presentationdescription || '').match(/ChartType="(\w+)"/);
  box.innerHTML = `<div class="hint">${esc(v.name || '')}${ct ? ' · ' + esc(ct[1]) : ''} · مجموع ${tot.toLocaleString('fa-IR')}</div>` + items.slice(0, 40).map(([k, n], i) => `<div class="bar ${drillable ? 'clk' : ''}" data-i="${i}"><span class="bl">${esc(k)}</span><span class="bt2"><i style="width:${Math.max(2, n / max * 100)}%"></i></span><b>${n.toLocaleString('fa-IR')}</b></div>`).join('') + (items.length > 40 ? `<div class="hint">۴۰ مورد اول از ${items.length}</div>` : '') + (drillable ? '<div class="hint">روی هر میله بزنید تا موارد همان دسته را ببینید.</div>' : '') + '<div class="drill"></div>';
  if (!drillable) return;
  box.querySelectorAll('.bar[data-i]').forEach(el => el.onclick = async () => {
    const [label] = items[+el.dataset.i], raw = rawOf.get(label), dr = box.querySelector('.drill');
    box.querySelectorAll('.bar').forEach(x => x.classList.toggle('sel', x === el));
    dr.innerHTML = '<div class="hint">در حال دریافت…</div>'; dr.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    try {
      let doc, root_;
      if (cv && cv.id) { doc = new DOMParser().parseFromString((await odata(`${baseApi()}/${cv.user ? 'userqueries' : 'savedqueries'}(${cv.id})?$select=fetchxml`)).fetchxml || '', 'text/xml'); }
      if (!doc || !doc.querySelector('fetch > entity')) doc = new DOMParser().parseFromString(`<fetch><entity name="${ent}"><all-attributes/></entity></fetch>`, 'text/xml');
      const E = doc.querySelector('fetch > entity'), w = doc.createElement('filter'); w.setAttribute('type', 'and');
      [...E.children].filter(x => x.tagName === 'filter').forEach(f => w.appendChild(f));
      chartFilters.forEach(f => w.appendChild(doc.importNode(f, true)));
      const cond = doc.createElement('condition'); cond.setAttribute('attribute', g0.getAttribute('name'));
      if (raw === null || raw === undefined) cond.setAttribute('operator', 'null'); else { cond.setAttribute('operator', 'eq'); cond.setAttribute('value', String(raw)); }
      w.appendChild(cond); E.appendChild(w);
      const fx = new XMLSerializer().serializeToString(doc.documentElement).replace(/ xmlns="[^"]*"/g, '');
      const jr = await odata(`${baseApi()}/${set}?fetchXml=${encodeURIComponent(fx)}`), rr = jr.value || [];
      let cols = cv && cv.id ? await layoutCols(cv) : []; if (!cols.length) cols = guessCols(rr); cols = cols.slice(0, 5);
      const L = await attrLabels(ent);
      dr.innerHTML = `<div class="bt">${esc(label)} <span class="dcnt">${rr.length} مورد</span></div>` + (rr.length ? rowsHtml(Object.assign({}, c, { ent }), rr, cols, L, false) : '<div class="hint">موردی نیست.</div>');
    } catch (e) { dr.innerHTML = `<div class="errcard">${esc(e.message.slice(0, 200))}</div>`; }
  });
}

/* ---------- view picker ---------- */
async function listViews() {
  const out = [];
  for (const [set, key, type, kind] of [['savedqueries', 'savedqueryid', 'savedQuery', 'سیستمی'], ['userqueries', 'userqueryid', 'userQuery', 'شخصی']]) {
    const base = `${baseApi()}/${set}?$select=${key},name&$orderby=name&$filter=`;
    let j;
    try { j = await odata(base + encodeURIComponent("returnedtypecode eq 'incident' and querytype eq 0")); }
    catch (e) { try { j = await odata(base + encodeURIComponent("returnedtypecode eq 'incident'")); } catch (e2) { continue; } }
    (j.value || []).forEach(v => out.push({ id: v[key], type, name: v.name, kind }));
  }
  return out;
}
async function openViews() {
  $('#viewsBody').innerHTML = `<div class="grab"></div><div class="sh-head"><div class="sh-num">انتخاب ویو</div><button class="x" id="vX" aria-label="بستن">${IC(ICONS.x)}</button></div><div class="hint">در حال دریافت فهرست ویوها…</div>`;
  $('#views').hidden = false; $('#vX').onclick = () => { $('#views').hidden = true; };
  if (cfg.demo) { $('#viewsBody').innerHTML += '<div class="hint">حالت دمو: ویو ندارد.</div>'; return; }
  let views;
  try { views = await listViews(); } catch (e) { $('#viewsBody').innerHTML += `<div class="hint">خطا: ${esc(e.message)}</div>`; return; }
  const recent = cfg.recent || [];
  views.sort((a, b) => (recent.indexOf(a.name) < 0 ? 99 : recent.indexOf(a.name)) - (recent.indexOf(b.name) < 0 ? 99 : recent.indexOf(b.name)) || a.name.localeCompare(b.name, 'fa'));
  $('#viewsBody').innerHTML = `<div class="grab"></div><div class="sh-head"><div class="sh-num">انتخاب ویو (${views.length})</div><button class="x" id="vX" aria-label="بستن">${IC(ICONS.x)}</button></div>
    <input id="vQ" placeholder="جستجو در نام ویوها، مثلاً All Cases"><div id="vList"></div>`;
  $('#vX').onclick = () => { $('#views').hidden = true; };
  const draw = () => {
    const q = $('#vQ').value.trim().toLowerCase();
    $('#vList').innerHTML = views.filter(v => v.name.toLowerCase().includes(q)).map((v, k) => `<button class="vrow ${cfg.source === 'view' && v.name === cfg.viewName ? 'on' : ''}" data-k="${views.indexOf(v)}"><span>${esc(v.name)}</span><small>${v.kind}</small></button>`).join('') || '<div class="hint">ویویی پیدا نشد.</div>';
    $('#vList').querySelectorAll('.vrow').forEach(b => b.onclick = () => {
      const v = views[+b.dataset.k];
      cfg.source = 'view'; cfg.viewName = v.name; cfg._view = { id: v.id, type: v.type, name: v.name, q: v.name };
      cfg.recent = [v.name, ...(cfg.recent || []).filter(x => x !== v.name)].slice(0, 6);
      LS.set('cfg2', cfg);
      cache = { at: null, items: [], view: v.name }; state.assignee = ''; state.status = '';
      $('#views').hidden = true; render(); sync(true);
    });
  };
  $('#vQ').oninput = draw; draw();
}

/* ---------- settings ---------- */
function openSettings() {
  const f = cfg.fields, v = (id, x) => `id="${id}" value="${esc(x)}"`;
  $('#settingsBody').innerHTML = `<div class="grab"></div><div class="sh-head"><div class="sh-num">تنظیمات</div><button class="x" id="sX" aria-label="بستن">${IC(ICONS.x)}</button></div>
    <div class="box"><div class="bt">ظاهر</div>
      <label style="margin-top:0">تم</label>
      <div class="seg" id="uiTheme">${[['auto', 'خودکار'], ['light', 'روشن'], ['dark', 'تیره']].map(([k, t]) => `<button data-v="${k}" class="${ui.theme === k ? 'on' : ''}">${t}</button>`).join('')}</div>
      <label>رنگ اصلی</label>
      <div class="sws" id="uiAccent">${Object.keys(ACCENTS).map(k => `<button class="sw ${ui.accent === k ? 'on' : ''}" data-v="${k}" style="background:${ACCENTS[k][1][0]}" aria-label="${ACCENTS[k][0]}"></button>`).join('')}</div>
      <label>اندازه متن</label>
      <div class="seg" id="uiSize">${[[14, 'کوچک'], [15, 'متوسط'], [17, 'بزرگ']].map(([k, t]) => `<button data-v="${k}" class="${+ui.size === k ? 'on' : ''}">${t}</button>`).join('')}</div>
    </div>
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
    <div class="sect">منبع کیس‌ها</div>
    <label>روش دریافت</label>
    <select id="sSrc"><option value="view" ${cfg.source === 'view' ? 'selected' : ''}>از روی ویوی CRM (پیشنهادی)</option><option value="filter" ${cfg.source === 'filter' ? 'selected' : ''}>با فیلتر OData</option></select>
    <label>نام ویو</label><input ${v('sView', cfg.viewName)}>
    <label>فیلتر OData (فقط برای روش فیلتر)</label><input dir="ltr" ${v('sFilter', cfg.filter)}>
    <div class="sect">اضطراری بودن</div>
    <div class="grid2"><div><label>فیلد Priority</label><input dir="ltr" ${v('sPF', cfg.priorityField)}></div>
    <div><label>برچسب فارسی مقدار</label><input ${v('sPL', cfg.priorityLabel)}></div></div>
    <label>مقدار عددی Priority (اختیاری؛ اگر پر شود فیلتر در سرور انجام می‌شود)</label><input dir="ltr" ${v('sPV', cfg.priorityValue)}>
    <div class="box"><div class="bt">پشتیبان‌گیری از داده‌های گوشی</div>
      <div class="hint">یادداشت‌ها، پیگیری‌های مدیر، رنگ‌ها، سنجاق‌ها و یادآوری‌ها (بدون رمز عبور). متن را در جایی مثل «پیام‌های ذخیره‌شده» تلگرام نگه دارید.</div>
      <div class="btns"><button class="btn sec" id="bkCopy">کپی پشتیبان</button><button class="btn sec" id="bkRestore">بازیابی از متن</button></div>
      <textarea id="bkTxt" dir="ltr" placeholder="برای بازیابی، متن پشتیبان را اینجا جایگذاری کنید"></textarea></div>
    <div class="sect">فعالیت‌های کارشناسان (Service Activity)</div>
    <label>نام ویوی «ماه جاری و آینده»</label><input ${v('aV1', (cfg.act || {}).view1 || 'تمام فعالیت های من ماه جاری و آینده')}>
    <label>نام ویوی «ماه قبل»</label><input ${v('aV2', (cfg.act || {}).view2 || 'تمام فعالیت های من ماه قبل')}>
    <div class="hint">نام فنی فیلدها را اپ خودش از CRM پیدا می‌کند. فقط اگر پیدا نکرد، اینجا بنویسید (اختیاری):</div>
    <div class="grid2"><div><label>Execute Status</label><input dir="ltr" ${v('aFe', (cfg.act || {}).execute || '')}></div><div><label>Service Report</label><input dir="ltr" ${v('aFr', (cfg.act || {}).report || '')}></div></div>
    <div class="grid2"><div><label>Start Overtime</label><input dir="ltr" ${v('aFs', (cfg.act || {}).otStart || '')}></div><div><label>End Overtime</label><input dir="ltr" ${v('aFt', (cfg.act || {}).otEnd || '')}></div></div>
    <div class="sect">نگاشت فیلدها (نام فنی فیلد در CRM)</div>
    ${Object.keys(FIELD_LABELS).map(k => `<label>${FIELD_LABELS[k]}</label><input dir="ltr" data-f="${k}" value="${esc(f[k])}">`).join('')}
    <label><input type="checkbox" id="sNumText" ${cfg.numberIsText ? 'checked' : ''} style="width:auto"> شماره کیس در CRM از نوع متنی است</label>
    <div class="btns"><button class="btn" id="sSave">ذخیره و بروزرسانی</button><button class="btn sec" id="sTest">تست اتصال و نمایش نمونه داده</button><button class="btn sec" id="sClose">بستن</button></div>
    <pre id="sOut" hidden></pre>`;
  $('#settings').hidden = false; $('#settingsBody').scrollTop = 0;
  $('#bkCopy').onclick = () => { const c = Object.assign({}, cfg); delete c.pass; delete c.token; copyText('BARIDCRM1' + JSON.stringify({ local, watch, fups, ui, cfg: c, nav: navCache })); };
  $('#bkRestore').onclick = async () => {
    const t = $('#bkTxt').value.trim(); if (!t.startsWith('BARIDCRM1')) return toast('متن پشتیبان معتبر نیست');
    let d; try { d = JSON.parse(t.slice(9)); } catch (e) { return toast('متن پشتیبان خراب است'); }
    if (!await ask('داده‌های فعلی گوشی با پشتیبان جایگزین شود؟')) return;
    if (d.local) { local = d.local; LS.set('local', local); } if (d.watch) { watch = d.watch; LS.set('watch', watch); } if (d.fups) { fups = d.fups; saveFups(); }
    if (d.ui) { ui = Object.assign(ui, d.ui); LS.set('ui', ui); applyUI(); }
    if (d.cfg) { const keep = { user: cfg.user, pass: cfg.pass, token: cfg.token }; cfg = Object.assign({}, cfg, d.cfg, keep); LS.set('cfg2', cfg); }
    render(); toast('بازیابی شد');
  };
  const seg = (id, key, num) => $(id).querySelectorAll('button').forEach(b => b.onclick = () => { setUI(key, num ? +b.dataset.v : b.dataset.v); $(id).querySelectorAll('button').forEach(x => x.classList.toggle('on', x === b)); buzz(10); });
  seg('#uiTheme', 'theme'); seg('#uiAccent', 'accent'); seg('#uiSize', 'size', true);
  const read = () => {
    cfg.demo = $('#sDemo').checked; cfg.baseUrl = $('#sBase').value.trim(); cfg.apiPath = $('#sApi').value.trim() || DEFAULT_CFG.apiPath;
    cfg.entitySet = $('#sEnt').value.trim() || 'incidents'; cfg.authType = $('#sAuth').value; cfg.user = $('#sUser').value; cfg.pass = $('#sPass').value;
    cfg.token = $('#sTok').value.trim(); cfg.priorityField = $('#sPF').value.trim(); cfg.priorityLabel = $('#sPL').value.trim();
    cfg.priorityValue = $('#sPV').value.trim(); cfg.filter = $('#sFilter').value.trim(); cfg.source = $('#sSrc').value; cfg.viewName = $('#sView').value.trim(); cfg._view = null; cfg.numberIsText = $('#sNumText').checked; cfg.allowBadSsl = $('#sSsl').checked;
    document.querySelectorAll('[data-f]').forEach(e => cfg.fields[e.dataset.f] = e.value.trim());
    const oldAct = JSON.stringify(cfg.act || {});
    cfg.act = { view1: $('#aV1').value.trim(), view2: $('#aV2').value.trim(), execute: $('#aFe').value.trim(), report: $('#aFr').value.trim(), otStart: $('#aFs').value.trim(), otEnd: $('#aFt').value.trim() };
    if (JSON.stringify(cfg.act) !== oldAct) { cfg._aview = null; LS.set('actmeta', null); actMetaCache = null; }
    LS.set('cfg2', cfg);
  };
  $('#sClose').onclick = $('#sX').onclick = () => { $('#settings').hidden = true; };
  $('#sSave').onclick = () => { read(); $('#settings').hidden = true; sync(true); };
  $('#sTest').onclick = async () => {
    read(); const out = $('#sOut'); out.hidden = false; out.textContent = '... در حال اتصال';
    try {
      const j = await odata(`${root()}?$top=2`);
      const rec = (j.value || [])[0];
      let vtxt = '';
      if (cfg.source === 'view') { try { const vw = await findView(cfg.viewName); vtxt = '\nویو پیدا شد ✓ ' + vw.name + ' (' + vw.type + ')\n'; } catch (e) { vtxt = '\n' + e.message + '\n'; } }
      out.textContent = (rec ? 'اتصال موفق ✓' : 'اتصال موفق ✓ ولی رکوردی برنگشت.') + vtxt + (rec ? '\nفیلدهای یک رکورد نمونه (برای نگاشت):\n\n' + JSON.stringify(rec, null, 1) : '');
    } catch (e) { out.textContent = 'خطا: ' + e.message; }
  };
}

/* ---------- events ---------- */
$('#btnSync').onclick = () => state.tab === 'acts' ? loadActs(true) : sync(true);
$('#btnSettings').onclick = openSettings;
$('#btnTheme').onclick = () => { const o = ['auto', 'light', 'dark']; setUI('theme', o[(o.indexOf(ui.theme) + 1) % 3]); toast('تم: ' + { auto: 'خودکار', light: 'روشن', dark: 'تیره' }[ui.theme]); buzz(10); };
/* نگه‌داشتن طولانی روی کارت = سنجاق */
let lp = { t: null, fired: false, x: 0, y: 0 };
const lpCancel = () => { clearTimeout(lp.t); lp.t = null; };
$('#list').addEventListener('pointerdown', e => {
  const c = e.target.closest('.card[data-n]'); if (!c) return;
  lp.fired = false; lp.x = e.clientX; lp.y = e.clientY; lpCancel();
  lp.t = setTimeout(() => {
    lp.fired = true; const n = c.dataset.n, it = find(n); if (!it) return;
    if (watch[n]) delete watch[n]; else watch[n] = it; LS.set('watch', watch); buzz(25); render(); toast(watch[n] ? 'سنجاق شد' : 'سنجاق برداشته شد');
  }, 550);
});
$('#list').addEventListener('pointermove', e => { if (lp.t && Math.hypot(e.clientX - lp.x, e.clientY - lp.y) > 10) lpCancel(); });
['pointerup', 'pointercancel', 'pointerleave'].forEach(ev => $('#list').addEventListener(ev, lpCancel));
$('#list').addEventListener('contextmenu', e => e.preventDefault());
/* کشیدن به پایین برای بروزرسانی */
let pull = { y: 0, on: false, dy: 0 };
document.addEventListener('touchstart', e => { pull.on = window.scrollY <= 0 && !document.querySelector('.overlay:not([hidden])'); pull.y = e.touches[0].clientY; pull.dy = 0; }, { passive: true });
document.addEventListener('touchmove', e => {
  if (!pull.on) return; pull.dy = e.touches[0].clientY - pull.y;
  if (pull.dy > 12 && window.scrollY <= 0) { const p = $('#ptr'); p.classList.add('show'); p.style.setProperty('--py', Math.min(pull.dy / 2, 60) + 'px'); p.textContent = pull.dy > 110 ? 'رها کنید تا بروزرسانی شود' : 'به پایین بکشید…'; }
}, { passive: true });
document.addEventListener('touchend', () => { const p = $('#ptr'); p.classList.remove('show'); if (pull.on && pull.dy > 110) { buzz(20); sync(true); } pull.on = false; }, { passive: true });
$('#btnView').onclick = openViews;
$('#fOrg').onclick = openOrgs;
$('#orgs').addEventListener('click', e => { if (e.target.id === 'orgs') $('#orgs').hidden = true; });
$('#views').addEventListener('click', e => { if (e.target.id === 'views') $('#views').hidden = true; });
$('#q').oninput = e => { state.q = e.target.value; state.lookup = null; render(); };
$('#tabs').onclick = e => { const b = e.target.closest('button'); if (!b) return; state.tab = b.dataset.tab; state.status = ''; state.assignee = ''; state.module = ''; $('#q').placeholder = state.tab === 'fups' ? 'جستجو در پیگیری‌ها…' : state.tab === 'acts' ? 'جستجو در فعالیت‌ها…' : 'جستجو: شماره کیس، سازمان، موضوع…'; render(); if (state.tab === 'acts' && !acts.at && !state.actBusy && !cfg.demo) loadActs(); };
$('#fab').onclick = () => openFup(null);
$('#btnNew').onclick = openCreate;
$('#btnDash').onclick = openDashList;
$('#dashBody').addEventListener('click', e => { const r = e.target.closest('.drow[data-rid]'); if (!r) return; const ent = r.dataset.ent, id = r.dataset.rid; if (ent === 'incident') openCaseById(id); else if (ent === 'serviceappointment') openActById(id); });
async function openCaseById(id) {
  try { const it = normalize(await odata(`${root()}(${id})?$select=${selectList()}`)); if (!find(it.number)) state.lookup = (state.lookup || []).concat([it]); openSheet(it.number); } catch (e) { toast('خطا: ' + e.message.slice(0, 80)); }
}
async function openActById(id) {
  try { if (!acts.items.find(x => x.activityid === id)) acts.items.push(await odata(`${actRoot()}(${id})`)); openAct(id); } catch (e) { toast('خطا: ' + e.message.slice(0, 80)); }
}
['oinfo', 'create', 'fup', 'act'].forEach(id => $('#' + id).addEventListener('click', e => { if (e.target.id === id) $('#' + id).hidden = true; }));
$('#fModule').onchange = e => { state.module = e.target.value; render(); };
$('#fAssign').onchange = e => { state.assignee = e.target.value; render(); };
$('#fStatus').onchange = e => { state.status = e.target.value; render(); };
$('#fSort').onchange = e => { state.sort = e.target.value; render(); };
$('#fUrgent').onclick = () => { state.urgentOnly = !state.urgentOnly; render(); };
$('#list').onclick = async e => {
  if (lp.fired) { lp.fired = false; return; }
  if (e.target.closest('#orgClear')) return pickOrg(null);
  if (e.target.closest('#orgReload')) return loadOrgCases();
  if (e.target.closest('#orgInfoBtn')) { if (!state.org.id) return toast('شناسه سازمان مشخص نیست؛ یک بار «بروزرسانی از CRM» بزنید'); return openOrgInfo(state.org.id, state.org.name); }
  const cb = e.target.closest('[data-case]'); if (cb) return openCaseByNumber(cb.dataset.case);
  const ac = e.target.closest('[data-act]'); if (ac) return openAct(ac.dataset.act);
  const as_ = e.target.closest('[data-aseg]'); if (as_) { state.actSeg = as_.dataset.aseg; if (acts.period !== state.actSeg || !acts.at) loadActs(); else render(); return; }
  const fc = e.target.closest('[data-fup]'); if (fc) return openFup(fc.dataset.fup);
  const fcb = e.target.closest('[data-fcol]'); if (fcb) { state.fcol = fcb.dataset.fcol; return render(); }
  const fo = e.target.closest('[data-fseg]'); if (fo) { state.fseg = fo.dataset.fseg; return render(); }
  if (e.target.closest('#orgCopy')) {
    const items = (state.org.id && orgCases[state.org.id] ? orgCases[state.org.id].items : cache.items).filter(orgMatch);
    const t = orgReport(items);
    try { await navigator.clipboard.writeText(t); } catch (er) { const ta = document.createElement('textarea'); ta.value = t; document.body.appendChild(ta); ta.select(); document.execCommand('copy'); ta.remove(); }
    return toast('گزارش کپی شد');
  }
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

applyUI();
render();
if (!cfg.demo && !cfg.user) { openSettings(); } else sync(false);
