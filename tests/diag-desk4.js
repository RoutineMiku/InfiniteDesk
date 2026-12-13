/* ============================================================
   diag-desk4.js — 只做一件事：把磁贴放到桌面，钉住磁贴层，
   然后留在原地不退出，好让外部探针 (tools/desk-zorder.ps1) 去读 Z 序。
   用法：electron . --user-data-dir=<临时> --diag=tests/diag-desk4.js
   结束后会写出 .workbuddy/diag-desk4.json
   ============================================================ */
module.exports = async function (win, app, quit) {
  const fs = require('fs');
  const path = require('path');
  const { BrowserWindow } = require('electron');
  const WB = path.join(__dirname, '..', '.workbuddy');
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const say = (...a) => console.log('DIAG ' + a.join(' '));

  const out = {};
  try {
    /* 加一颗桌面磁贴 */
    out.add = await win.webContents.executeJavaScript(`(async () => {
      const tab = document.querySelector('.set-tab[data-sec="tiles"]');
      if (tab) tab.click();
      await new Promise(r => setTimeout(r, 400));
      const c = document.querySelector('#tileGallery [data-tg-add]');
      if (!c) return { ok: false, error: 'no card' };
      c.click();
      await new Promise(r => setTimeout(r, 800));
      const desk = (Store.state.tiles||[]).filter(t => t.desk === true);
      return { ok: true, desk: desk.length, ids: desk.map(t => t.id), mode: Store.state.settings.mode };
    })()`);
    say('add ' + JSON.stringify(out.add));

    await sleep(4500);

    const surf = BrowserWindow.getAllWindows().find(w => {
      try { return /surface=1/.test(w.webContents.getURL()); } catch (e) { return false; }
    });
    out.surfExists = !!surf;
    out.surfTitle = surf ? surf.getTitle() : '';
    out.surfUrl = surf ? surf.webContents.getURL() : '';
    out.hwndFile = (() => {
      try {
        const f = path.join(app.getPath('userData'), 'surface-hwnd.json');
        return fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, 'utf8')) : null;
      } catch (e) { return null; }
    })();
    say('surf ' + JSON.stringify({ exists: out.surfExists, title: out.surfTitle, hwnd: out.hwndFile }));

    /* 把控制面板藏起来，让桌面露出来给屏幕截图用 */
    win.hide();
    await sleep(1500);

    fs.writeFileSync(path.join(WB, 'diag-desk4.json'), JSON.stringify(out, null, 2), 'utf8');
    say('READY · 控制面板已隐藏，可跑 zorder 探针');
    await sleep(45000);      // 留窗口给外部探针
  } catch (e) {
    out.error = String(e && e.stack || e);
    say('FAIL ' + out.error);
    try { fs.writeFileSync(path.join(WB, 'diag-desk4.json'), JSON.stringify(out, null, 2), 'utf8'); } catch (e2) { }
  }
  quit();
};
