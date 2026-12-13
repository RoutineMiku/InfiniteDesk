/* diag-v108c.js — 在「桌面磁贴层」窗口里验证浮层可点（鼠标穿透修复） */
const fs = require('fs');
const path = require('path');
const { BrowserWindow } = require('electron');

module.exports = async function (win, app, quit) {
  const all = BrowserWindow.getAllWindows();
  const surf = all.find(w => !w.isDestroyed() && String(w.webContents.getURL()).includes('surface=1'));
  const out = { windows: all.length, foundSurf: !!surf };
  if (surf) {
    out.surfSize = surf.getContentBounds();
    out.hitBefore = await surf.webContents.executeJavaScript('({ over: !!(window.Surface && Surface._over), force: !!(window.Surface && Surface._force) })', true).catch(e => String(e));
    const r = await surf.webContents.executeJavaScript(`(async () => {
      const out = {};
      const sleep = ms => new Promise(r => setTimeout(r, ms));
      const t = Store.state.tiles.find(x => x.type === 'bigfolder');
      const el = document.querySelector('.tile[data-id="' + t.id + '"]');
      const btn = el && el.querySelector('[data-bf-addapp]');
      out.tile = !!el; out.btn = !!btn;
      if (!btn) return out;
      btn.click();
      for (let i = 0; i < 15 && !document.querySelector('.apppick-ov'); i++) await sleep(400);
      const ov = document.querySelector('.apppick-ov');
      out.picker = { exists: !!ov, rows: ov ? ov.querySelectorAll('[data-ap-i]').length : 0 };
      out.forceOpen = !!(window.Surface && Surface._force);
      out.overOpen = !!(window.Surface && Surface._over);
      /* 关掉：模拟点关闭按钮 */
      const cb = ov && ov.querySelector('[data-ap="close"]');
      if (cb) { cb.click(); await sleep(700); }
      out.closed = !document.querySelector('.apppick-ov');
      out.forceAfter = !!(window.Surface && Surface._force);
      out.overAfter = !!(window.Surface && Surface._over);
      return out;
    })()`, true).catch(e => ({ err: String(e && e.message || e) }));
    out.surface = r;
    try {
      const img = await surf.webContents.capturePage();
      fs.writeFileSync(path.join(__dirname, '..', '.workbuddy', 'surf-v108.png'), img.toPNG());
    } catch (e) { out.shotErr = String(e); }
  }
  fs.writeFileSync(path.join(__dirname, '..', '.workbuddy', 'diag-v108c.json'), JSON.stringify(out, null, 2));
  quit();
};
