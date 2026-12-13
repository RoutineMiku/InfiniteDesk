/* diag-restore.js — 把点击验证改过的设置恢复成默认，并删掉测试加的磁贴 */
const fs = require('fs');
const path = require('path');

module.exports = async function (win, app, quit) {
  let out = {};
  try {
    out = await win.webContents.executeJavaScript(`(() => {
      const s = Store.state.settings;
      const sh = s.shell = s.shell || {};
      s.lang = 'zh-CN';
      s.accent = '#6C5CE7';
      s.fxLevel = 'normal';
      s.iconSize = 'medium';
      s.retention = 3;
      s.archiveFormat = 'zip';
      s.winTheme = 'auto';
      sh.align = 'center';
      sh.ctxMode = 'win11';
      sh.smTheme = 'auto';
      sh.tbAutoHide = false;
      const src = (Store.state.sources || []).find(x => x.k === 'netease');
      if (src) src.n = '网易云';
      /* 删掉验证时多出来的那颗 weather（保留最早的一颗） */
      let removed = 0;
      const seen = {};
      Store.state.tiles = Store.state.tiles.filter(t => {
        if (t.type !== 'weather') return true;
        if (seen.weather) { removed++; return false; }
        seen.weather = 1; return true;
      });
      Store.save();
      if (window.Tiles) Tiles.mountAll();
      if (window.I18N) I18N.apply && I18N.apply();
      return { tiles: Store.state.tiles.length, removed, lang: s.lang, align: sh.align, ctxMode: sh.ctxMode, retention: s.retention, fmt: s.archiveFormat };
    })()`, true);
  } catch (e) { out.fatal = String(e && e.stack || e); }
  fs.writeFileSync(path.join(__dirname, '..', '.workbuddy', 'diag-restore.json'), JSON.stringify(out, null, 2));
  console.log('DIAG-RESTORE ' + JSON.stringify(out));
  quit();
};
