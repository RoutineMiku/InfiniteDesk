/* diag-surfauto.js — 为什么正常启动时磁贴层没起来 */
const fs = require('fs');
const path = require('path');
module.exports = async function (win, app, quit) {
  const out = {};
  try {
    out.supported = await win.webContents.executeJavaScript(`!!(window.InfiniteDeskBridge && InfiniteDeskBridge.surface)`, true);
    out.tiles = await win.webContents.executeJavaScript(`Store.state.tiles.map(t => ({ id: t.id, desk: t.desk, hidden: t.hidden }))`, true);
    out.deskCount = (out.tiles || []).filter(t => t.desk === true).length;
    out.surfaceState = await win.webContents.executeJavaScript(`(async () => {
      try { return await InfiniteDeskBridge.surface.state(); } catch (e) { return { err: String(e) }; }
    })()`, true);
    /* 手动再触发一次 auto，看主进程返回什么 */
    out.autoRet = await win.webContents.executeJavaScript(`(async () => {
      const has = (Store.state.tiles || []).some(t => t.desk === true);
      try { const r = await InfiniteDeskBridge.surface.auto(has); return { has, r }; } catch (e) { return { has, err: String(e) }; }
    })()`, true);
    await new Promise(r => setTimeout(r, 1800));
    out.surfaceState2 = await win.webContents.executeJavaScript(`(async () => {
      try { return await InfiniteDeskBridge.surface.state(); } catch (e) { return { err: String(e) }; }
    })()`, true);
    out.hwndFile = (() => {
      try { return JSON.parse(fs.readFileSync(path.join(app.getPath('userData'), 'surface-hwnd.json'), 'utf8')); } catch (e) { return String(e); }
    })();
    out.userData = app.getPath('userData');
  } catch (e) {
    out.fatal = String(e && e.stack || e);
  }
  fs.writeFileSync(path.join(__dirname, '..', '.workbuddy', 'diag-surfauto.json'), JSON.stringify(out, null, 2));
  console.log('DIAG-SURFAUTO ' + JSON.stringify(out));
  quit();
};
