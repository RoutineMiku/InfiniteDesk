/* tools/asar-check.js — 校验 asar 文件是否有效（electron-builder 报 Invalid package 时用） */
const asar = require('@electron/asar');
const path = require('path');
const ROOT = path.resolve(__dirname, '..');
const list = [
  'node_modules/electron/dist/resources/default_app.asar',
  'vendor/electron/resources/default_app.asar'
];
for (const p of list) {
  const full = path.join(ROOT, p);
  try {
    const h = asar.getRawHeader(full);
    console.log('OK   ' + p + '  entries=' + Object.keys(h.header || {}).length);
  } catch (e) {
    console.log('FAIL ' + p + '  ' + e.message);
  }
}
