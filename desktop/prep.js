// کپی برنامه اصلی (../www) داخل پوشه desktop تا داخل exe بسته‌بندی شود
const fs = require('fs'), path = require('path');
const src = path.join(__dirname, '..', 'www'), dst = path.join(__dirname, 'www');
if (!fs.existsSync(src)) { console.error('پوشه ../www پیدا نشد'); process.exit(1); }
fs.rmSync(dst, { recursive: true, force: true });
fs.cpSync(src, dst, { recursive: true });
console.log('www کپی شد');
