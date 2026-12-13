/* diag-quick.js — 自检里 quick 两条用例的真实取值 */
const fs = require('fs');
const path = require('path');
module.exports = async function (win, app, quit) {
  const r = await win.webContents.executeJavaScript(`(async () => {
    const out = {};
    const tile = Store.state.tiles.find(t => t.id === 'quick');
    out.tileQn = tile ? tile.qn : null;
    out.btns = Array.from(document.querySelectorAll('.tile[data-id="quick"] .qt')).map(b => b.dataset.q);
    out.hasStateQuick = ('quick' in Store.state);
    out.stateQuickVal = Store.state.quick;
    out.hasDefaults = typeof Store.defaults;
    try { out.defaultsQuick = ('quick' in Store.defaults()); } catch (e) { out.defaultsErr = String(e); }
    try {
      const t = Store.state.tiles.find(x => x.id === 'quick');
      t.qn = 9; Tiles.refreshTile('quick');
      await new Promise(r => setTimeout(r, 300));
      out.btns9 = Array.from(document.querySelectorAll('.tile[data-id="quick"] .qt')).map(b => b.dataset.q);
      out.err9 = null;
    } catch (e) { out.err9 = String(e && e.message || e); }
    return out;
  })()`, true).catch(e => ({ fatal: String(e) }));
  fs.writeFileSync(path.join(__dirname, '..', '.workbuddy', 'diag-quick.json'), JSON.stringify(r, null, 2));
  quit();
};
