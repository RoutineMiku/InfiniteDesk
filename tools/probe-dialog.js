/* 诊断探针：Electron 渲染进程里 prompt/confirm 是否可用（只读 typeof，不真调用，避免阻塞） */
const { app, BrowserWindow } = require('electron');
const fs = require('fs');
const path = require('path');

app.whenReady().then(async () => {
  const w = new BrowserWindow({ show: false });
  await w.loadURL('data:text/html,<h1>probe</h1>');
  const r = await w.webContents.executeJavaScript(`(() => ({
    promptType: typeof window.prompt,
    confirmType: typeof window.confirm,
    alertType: typeof window.alert,
    promptSrc: String(window.prompt).slice(0, 120),
    confirmSrc: String(window.confirm).slice(0, 120)
  }))()`);
  const out = path.join(__dirname, '..', '.workbuddy', 'probe-dialog.json');
  fs.writeFileSync(out, JSON.stringify(r, null, 2), 'utf8');
  app.exit(0);
}).catch(e => {
  fs.writeFileSync(
    path.join(__dirname, '..', '.workbuddy', 'probe-dialog.json'),
    JSON.stringify({ fatal: String(e && e.stack) }, null, 2), 'utf8');
  app.exit(1);
});
