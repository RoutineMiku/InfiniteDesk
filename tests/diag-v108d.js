/* diag-v108d.js — 找出「谁被误判成浮层」并验证展板浮层可点 */
const fs = require('fs');
const path = require('path');
const { BrowserWindow } = require('electron');

module.exports = async function (win, app, quit) {
  const surf = BrowserWindow.getAllWindows().find(w => !w.isDestroyed() && String(w.webContents.getURL()).includes('surface=1'));
  const out = { foundSurf: !!surf };
  if (surf) {
    out.surface = await surf.webContents.executeJavaScript(`(async () => {
      const o = {};
      const sleep = ms => new Promise(r => setTimeout(r, ms));
      o.bodyKids = Array.from(document.body.children).map(n => {
        const cs = getComputedStyle(n);
        const r = n.getBoundingClientRect();
        return {
          id: n.id || '', cls: String(n.className || '').slice(0, 40), tag: n.tagName,
          pos: cs.position, disp: cs.display, vis: cs.visibility, op: cs.opacity,
          w: Math.round(r.width), h: Math.round(r.height)
        };
      });
      o.force = !!(window.Surface && Surface._force);
      o.over = !!(window.Surface && Surface._over);

      /* 把展板放到桌面，测浮层 */
      const t = Store.state.tiles.find(x => x.type === 'bigfolder');
      if (window.Surface && Surface.applyState) Surface.applyState({ on: true, pinned: true });
      if (t) { t.desk = true; Store.save(); Tiles.mountAll(); }
      await sleep(900);
      const el = document.querySelector('.tile[data-id="' + (t && t.id) + '"]');
      o.dbg = {
        isSurf: document.body.classList.contains('surface-mode'),
        active: !!(window.Surface && Surface.active),
        deskTiles: Store.state.tiles.filter(x => x.desk === true).length,
        tilesEl: !!document.getElementById('tiles'),
        tilesKids: document.getElementById('tiles') ? document.getElementById('tiles').children.length : -1,
        deskDisp: getComputedStyle(document.getElementById('desktop')).display,
        bigId: t && t.id
      };
      o.tile = !!el;
      const btn = el && el.querySelector('[data-bf-addapp]');
      o.btn = !!btn;
      if (btn) {
        btn.click();
        for (let i = 0; i < 15 && !document.querySelector('.apppick-ov'); i++) await sleep(400);
        const ov = document.querySelector('.apppick-ov');
        o.picker = { exists: !!ov, rows: ov ? ov.querySelectorAll('[data-ap-i]').length : 0 };
        o.forceOpen = !!(window.Surface && Surface._force);
        o.dbgOverlay = window.Surface && Surface._dbgOverlay ? Surface._dbgOverlay() : 'n/a';
        o.dbgKids = Array.from(document.body.children).map(n => (n.id || n.className || n.tagName) + '|' + getComputedStyle(n).position).slice(-6);
        const cb = ov && ov.querySelector('[data-ap="close"]');
        if (cb) { cb.click(); await sleep(800); }
        o.closed = !document.querySelector('.apppick-ov');
        o.forceAfter = !!(window.Surface && Surface._force);
      }
      return o;
    })()`, true).catch(e => ({ err: String(e && e.message || e) }));
    try {
      const img = await surf.webContents.capturePage();
      fs.writeFileSync(path.join(__dirname, '..', '.workbuddy', 'surf-v108.png'), img.toPNG());
    } catch (e) {}
  }
  fs.writeFileSync(path.join(__dirname, '..', '.workbuddy', 'diag-v108d.json'), JSON.stringify(out, null, 2));
  quit();
};
