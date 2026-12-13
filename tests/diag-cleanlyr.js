/* diag-cleanlyr.js — 清掉取证时写进存档的临时歌词映射 */
const fs = require('fs');
const path = require('path');
module.exports = async function (win, app, quit) {
  const out = await win.webContents.executeJavaScript(`(async () => {
    const s = Store.state.settings;
    const map = s.lyricMap || {};
    const before = Object.keys(map).length;
    Object.keys(map).forEach(k => { if (/id-v109-test\\.lrc$/.test(map[k] || '')) delete map[k]; });
    Store.save();
    /* localStorage 是异步落盘的，写完立刻退出会丢；等一拍再关 */
    await new Promise(r => setTimeout(r, 800));
    return { before, after: Object.keys(s.lyricMap || {}).length, left: s.lyricMap || {} };
  })()`, true).catch(e => ({ err: String(e) }));
  fs.writeFileSync(path.join(__dirname, '..', '.workbuddy', 'diag-cleanlyr.json'), JSON.stringify(out, null, 2));
  console.log('DIAG-CLEANLYR ' + JSON.stringify(out));
  quit();
};
