/* ============================================================
   tools/run-weather-probe.js — 用 Electron 真跑一次天气取数
   用法：node_modules\.bin\electron tools\run-weather-probe.js
   设 WEATHER_OUT=<文件路径> 可把结果写进文件（Electron 是 GUI 子系统，
   Windows 上 stdout 常常出不来）。
   ============================================================ */
const fs = require('fs');
const { app, BrowserWindow } = require('electron');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const PAGE = 'file:///' + path.join(ROOT, 'tests', 'weather-probe.html').replace(/\\/g, '/');
const TIMEOUT = Number(process.env.SELFTEST_TIMEOUT || 60000);
const OUT = process.env.WEATHER_OUT || '';

function emit(text) {
  try { console.log(text); } catch (e) { /* GUI 子系统没有 stdout */ }
  if (OUT) {
    try { fs.writeFileSync(OUT, text, 'utf8'); } catch (e) { /* 忽略 */ }
  }
}

app.disableHardwareAcceleration();

app.whenReady().then(async () => {
  const win = new BrowserWindow({ width: 1400, height: 900, show: false });
  const errors = [];
  win.webContents.on('console-message', (_e, level, message) => {
    if (level >= 2) errors.push(message);
  });

  try {
    await win.loadURL(PAGE);
  } catch (err) {
    emit('LOAD-FAIL ' + err.message);
    app.exit(2);
    return;
  }

  const deadline = Date.now() + TIMEOUT;
  let res = null;
  while (Date.now() < deadline) {
    try {
      res = await win.webContents.executeJavaScript(`(() => {
        const s = document.getElementById('summary');
        const d = document.getElementById('detail');
        return { summary: s ? s.textContent : null, detail: d ? d.textContent : '' };
      })()`);
    } catch (err) {
      res = null;
    }
    if (res && res.summary && res.summary !== 'PENDING') break;
    await new Promise(r => setTimeout(r, 500));
  }

  if (!res || !res.summary || res.summary === 'PENDING') {
    emit('WEATHER-PROBE TIMEOUT after ' + TIMEOUT + 'ms');
    app.exit(2);
    return;
  }

  emit(res.summary);
  if (res.detail) emit(res.detail);
  if (errors.length) {
    emit('--- renderer console errors (' + errors.length + ') ---');
    errors.forEach(e => emit('  ' + e));
  }
  app.exit(res.summary.indexOf('WEATHER-OK') === 0 ? 0 : 1);
}).catch(err => {
  emit('RUNNER-FAIL ' + (err && err.stack || err));
  app.exit(2);
});
