/* 诊断探针：prompt() 返回值 / File.path 是否还在 / webUtils 是否可用 */
const { app, BrowserWindow } = require('electron');
const fs = require('fs');
const path = require('path');

app.whenReady().then(async () => {
  const w = new BrowserWindow({ show: false });
  await w.loadURL('data:text/html,<h1>probe</h1>');
  const r = await w.webContents.executeJavaScript(`(() => {
    const out = {};
    try { out.promptRet = String(window.prompt('标题', '默认值')); }
    catch (e) { out.promptErr = String(e && e.message); }
    // File.path 在 Electron 32+ 被移除，改用 webUtils.getPathForFile
    const f = new File(['x'], 'a.mp4', { type: 'video/mp4' });
    out.filePathProp = String(f.path);
    out.fileNameProp = String(f.name);
    return out;
  })()`);
  const out = path.join(__dirname, '..', '.workbuddy', 'probe-dialog2.json');
  fs.writeFileSync(out, JSON.stringify(r, null, 2), 'utf8');
  app.exit(0);
}).catch(e => {
  fs.writeFileSync(
    path.join(__dirname, '..', '.workbuddy', 'probe-dialog2.json'),
    JSON.stringify({ fatal: String(e && e.stack) }, null, 2), 'utf8');
  app.exit(1);
});
