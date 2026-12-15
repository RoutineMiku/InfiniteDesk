/* ============================================================
   tools/run-selftest.js — 用 Electron 跑 tests/selftest.html
   用法：node_modules\.bin\electron tools\run-selftest.js
   退出码 0 = 全过，1 = 有失败，2 = 超时
   （Edge 的 --dump-dom 会在异步断言跑完前就 dump，读不到结果，
     所以回归统一走 Electron，运行环境与正式版一致。）

   注意：Electron 是 GUI 子系统，Windows 上 stdout 常常出不来。
   设 SELFTEST_OUT=<文件路径> 可把结果直接写进文件（回归脚本用这个）。
   ============================================================ */
const fs = require('fs');
const { app, BrowserWindow } = require('electron');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const PAGE = 'file:///' + path.join(ROOT, 'tests', 'selftest.html').replace(/\\/g, '/');
const TIMEOUT = Number(process.env.SELFTEST_TIMEOUT || 90000);
const OUT = process.env.SELFTEST_OUT || '';

function emit(text) {
  try { console.log(text); } catch (e) { /* GUI 子系统没有 stdout */ }
  if (OUT) {
    /* 追加而不是覆盖：以前每次 emit 都整份重写，最后只剩最后一行，
       回归脚本拿不到 summary，只能靠退出码猜。 */
    try { fs.appendFileSync(OUT, text + '\n', 'utf8'); } catch (e) { /* 忽略 */ }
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
        const lis = Array.from(document.querySelectorAll('#out li')).map(li => li.textContent);
        return { summary: s ? s.textContent : null, lis: lis };
      })()`);
    } catch (err) {
      res = null;
    }
    if (res && res.summary) break;
    await new Promise(r => setTimeout(r, 400));
  }

  if (!res || !res.summary) {
    emit('SELFTEST TIMEOUT after ' + TIMEOUT + 'ms');
    if (res && res.lis && res.lis.length) res.lis.forEach(l => emit('  ' + l));
    app.exit(2);
    return;
  }

  emit(res.summary);
  (res.lis || []).forEach(l => emit('  ' + l));
  if (errors.length) {
    emit('--- renderer console errors (' + errors.length + ') ---');
    errors.forEach(e => emit('  ' + e));
  }
  app.exit(res.summary.includes('ALL-PASS') ? 0 : 1);
}).catch(err => {
  emit('RUNNER-FAIL ' + (err && err.stack || err));
  app.exit(2);
});
