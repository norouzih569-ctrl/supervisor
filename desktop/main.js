'use strict';
const { app, BrowserWindow, ipcMain, net, session, Notification, Tray, Menu, nativeImage, shell } = require('electron');
const path = require('path');
const fs = require('fs');

/* ---------- پرتابل: داده‌ها کنار فایل exe ذخیره شوند ---------- */
if (app.isPackaged) {
  const base = process.env.PORTABLE_EXECUTABLE_DIR || path.dirname(process.execPath);
  const dir = path.join(base, 'BaridCRM-data');
  try { fs.mkdirSync(dir, { recursive: true }); fs.accessSync(dir, fs.constants.W_OK); app.setPath('userData', dir); } catch (e) { /* پوشه قابل نوشتن نیست؛ از AppData استفاده می‌شود */ }
}
// برای ورود خودکار ویندوزی (اگر کاربر در دامنه باشد و یوزر/رمز نزده باشد)
app.commandLine.appendSwitch('auth-server-whitelist', '*.baridsoft.ir');
app.commandLine.appendSwitch('auth-negotiate-delegate-whitelist', '*.baridsoft.ir');

if (!app.requestSingleInstanceLock()) { app.quit(); process.exit(0); }

let win = null, tray = null, quitting = false;
const iconPath = path.join(__dirname, 'icon.png');

/* ---------- ارتباط با CRM (NTLM توسط Chromium) ---------- */
let crmSession, badSslHost = null;
let lastCred = null;
const warmed = new Map(); // host -> زمان آخرین گرم‌کردن
function splitUser(u) { return String(u || '').trim(); }

function rawRequest(o, method, url, body, user, pass) {
  return new Promise(resolve => {
    let req;
    try { req = net.request({ method, url, session: crmSession, useSessionCookies: true, redirect: 'manual' }); }
    catch (e) { return resolve({ status: 0, body: 'آدرس نامعتبر: ' + e.message, entity: '' }); }
    Object.entries(o.headers || {}).forEach(([k, v]) => { try { req.setHeader(k, v); } catch (e) { /* نادیده */ } });
    let done = false, tried = false; const chunks = [];
    const fin = r => { if (done) return; done = true; clearTimeout(timer); resolve(r); };
    const timer = setTimeout(() => { try { req.abort(); } catch (e) { /* */ } fin({ status: 0, body: 'زمان درخواست تمام شد (۶۰ ثانیه)', entity: '' }); }, 60000);
    req.on('login', (info, cb) => {
      if (!tried && user) { tried = true; cb(splitUser(user), pass || ''); } else cb();
    });
    req.on('response', res => {
      res.on('data', c => chunks.push(c));
      res.on('end', () => { const ent = res.headers['odata-entityid']; fin({ status: res.statusCode, body: Buffer.concat(chunks).toString('utf8'), entity: Array.isArray(ent) ? ent[0] : (ent || '') }); });
      res.on('error', e => fin({ status: 0, body: 'خطای دریافت: ' + e.message, entity: '' }));
    });
    req.on('error', e => fin({ status: 0, body: 'خطای شبکه: ' + e.message, entity: '' }));
    if (body) req.write(body);
    req.end();
  });
}

ipcMain.handle('crm', async (e, o) => {
  let u; try { u = new URL(o.url); } catch (err) { return { status: 0, body: 'آدرس نامعتبر', entity: '' }; }
  if (!/^https?:$/.test(u.protocol)) return { status: 0, body: 'آدرس نامعتبر', entity: '' };
  badSslHost = o.allowBadSsl ? u.hostname : null;
  // اگر یوزر/رمز عوض شده، اعتبار ذخیره‌شده Chromium پاک شود
  const ck = String(o.user || '') + '\u0000' + String(o.pass || '');
  if (lastCred !== null && lastCred !== ck) { try { await crmSession.clearAuthCache(); } catch (err) { /* */ } warmed.clear(); }
  lastCred = ck;
  const method = String(o.method || 'GET').toUpperCase();
  // تأیید هویت NTLM به اتصال وابسته است؛ قبل از درخواست‌های نوشتن یک GET سبک می‌زنیم تا ورود انجام شود
  if (o.warmUrl && method !== 'GET' && (!warmed.has(u.host) || Date.now() - warmed.get(u.host) > 5 * 60e3)) {
    const w = await rawRequest({ headers: { Accept: 'application/json' } }, 'GET', o.warmUrl, null, o.user, o.pass);
    if (w.status === 200) warmed.set(u.host, Date.now());
  }
  const r = await rawRequest(o, method, o.url, o.body, o.user, o.pass);
  if (r.status === 200 || r.status === 204) warmed.set(u.host, Date.now());
  if (r.status === 401) warmed.delete(u.host);
  return r;
});

/* ---------- یادآوری‌ها (اعلان ویندوز؛ برنامه باید در حال اجرا/سینی باشد) ---------- */
const remFile = () => path.join(app.getPath('userData'), 'reminders.json');
let reminders = [];
const loadRem = () => { try { reminders = JSON.parse(fs.readFileSync(remFile(), 'utf8')); } catch (e) { reminders = []; } };
const saveRem = () => { try { fs.writeFileSync(remFile(), JSON.stringify(reminders)); } catch (e) { /* */ } };
ipcMain.handle('notif-schedule', (e, o) => {
  (o.notifications || []).forEach(n => {
    reminders = reminders.filter(r => r.id !== n.id);
    reminders.push({ id: n.id, title: n.title || 'یادآوری', body: n.body || '', at: new Date(n.schedule && n.schedule.at).toISOString() });
  });
  saveRem(); return {};
});
ipcMain.handle('notif-cancel', (e, o) => { const ids = (o.notifications || []).map(n => n.id); reminders = reminders.filter(r => !ids.includes(r.id)); saveRem(); return {}; });
function remTick() {
  const now = Date.now(); const due = reminders.filter(r => new Date(r.at).getTime() <= now);
  if (!due.length) return;
  due.forEach(r => {
    if (now - new Date(r.at).getTime() < 24 * 3600e3 && Notification.isSupported()) {
      const n = new Notification({ title: r.title, body: r.body, icon: iconPath });
      n.on('click', showWin); n.show();
    }
  });
  reminders = reminders.filter(r => !due.includes(r)); saveRem();
}

/* ---------- پنجره ---------- */
function showWin() { if (!win) return; if (win.isMinimized()) win.restore(); win.show(); win.focus(); }
function createWindow() {
  win = new BrowserWindow({
    width: 1100, height: 860, minWidth: 420, minHeight: 600, title: 'CRM برید', icon: iconPath, backgroundColor: '#f4f1ec', autoHideMenuBar: true,
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: true, spellcheck: false }
  });
  Menu.setApplicationMenu(null);
  win.loadFile(path.join(__dirname, 'www', 'index.html'));
  win.webContents.on('did-finish-load', () => { try { win.webContents.insertCSS(fs.readFileSync(path.join(__dirname, 'desktop.css'), 'utf8')); } catch (e) { /* */ } });
  win.webContents.setWindowOpenHandler(({ url }) => { if (/^(https?|tel|mailto):/i.test(url)) shell.openExternal(url); return { action: 'deny' }; });
  win.webContents.on('will-navigate', (ev, url) => { if (!url.startsWith('file:')) { ev.preventDefault(); if (/^(https?|tel|mailto):/i.test(url)) shell.openExternal(url); } });
  win.webContents.on('before-input-event', (ev, i) => {
    if (i.type !== 'keyDown') return;
    const wc = win.webContents;
    if (i.key === 'F5' || (i.control && i.key.toLowerCase() === 'r')) { wc.reload(); ev.preventDefault(); }
    else if (i.key === 'F11') { win.setFullScreen(!win.isFullScreen()); ev.preventDefault(); }
    else if (i.control && (i.key === '+' || i.key === '=')) { wc.setZoomLevel(wc.getZoomLevel() + 0.5); ev.preventDefault(); }
    else if (i.control && i.key === '-') { wc.setZoomLevel(wc.getZoomLevel() - 0.5); ev.preventDefault(); }
    else if (i.control && i.key === '0') { wc.setZoomLevel(0); ev.preventDefault(); }
  });
  win.on('close', e => {
    // اگر یادآوری فعال دارید، برنامه به سینی سیستم می‌رود تا یادآوری‌ها اجرا شوند
    if (!quitting && reminders.length) { e.preventDefault(); win.hide(); }
  });
  win.on('closed', () => { win = null; });
}
function createTray() {
  try {
    const img = nativeImage.createFromPath(iconPath).resize({ width: 16, height: 16 });
    tray = new Tray(img); tray.setToolTip('CRM برید');
    tray.setContextMenu(Menu.buildFromTemplate([{ label: 'باز کردن', click: showWin }, { label: 'خروج', click: () => { quitting = true; app.quit(); } }]));
    tray.on('click', showWin);
  } catch (e) { /* سینی در دسترس نیست */ }
}

app.on('second-instance', showWin);
app.whenReady().then(() => {
  crmSession = session.fromPartition('persist:crm');
  crmSession.setCertificateVerifyProc((req, cb) => {
    if (req.errorCode === 0) return cb(0);
    if (badSslHost && req.hostname === badSslHost) return cb(0);
    cb(-3);
  });
  loadRem(); createWindow(); createTray();
  setInterval(remTick, 15e3); remTick();
});
app.on('before-quit', () => { quitting = true; });
app.on('window-all-closed', () => { if (quitting || !reminders.length) app.quit(); });
