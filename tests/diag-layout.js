/* diag-layout.js — 检测桌面磁贴像素矩形是否互相重叠，有就整理一次 */
const fs = require('fs');
const path = require('path');

module.exports = async function (win, app, quit) {
  let out = {};
  try {
    out = await win.webContents.executeJavaScript(`(async () => {
      const sleep = ms => new Promise(r => setTimeout(r, ms));
      const overlaps = () => {
        const ts = Store.state.tiles.filter(t => t.desk !== false);
        const bad = [];
        for (let i = 0; i < ts.length; i++) {
          const a = ts[i];
          const ax = Number.isFinite(a.px) ? a.px : (a.col || 0) * 118, ay = Number.isFinite(a.py) ? a.py : (a.row || 0) * 118;
          const aw = (a.w || 2) * 118, ah = (a.h || 2) * 118;
          for (let j = i + 1; j < ts.length; j++) {
            const b = ts[j];
            const bx = Number.isFinite(b.px) ? b.px : (b.col || 0) * 118, by = Number.isFinite(b.py) ? b.py : (b.row || 0) * 118;
            const bw = (b.w || 2) * 118, bh = (b.h || 2) * 118;
            const ox = Math.min(ax + aw, bx + bw) - Math.max(ax, bx);
            const oy = Math.min(ay + ah, by + bh) - Math.max(ay, by);
            if (ox > 8 && oy > 8) bad.push([a.id + '(' + a.type + ')', b.id + '(' + b.type + ')', Math.round(ox) + 'x' + Math.round(oy)]);
          }
        }
        return bad;
      };
      const before = overlaps();
      const n0 = Store.state.tiles.length;
      let tidied = false;
      if (before.length) { Desktop.tidy(); await sleep(500); tidied = true; }
      const after = overlaps();
      /* 桌面层挂载后按真实 DOM 再量一遍 */
      if (window.Tiles && Tiles.mountAll) Tiles.mountAll();
      await sleep(700);
      const dom = [];
      const els = [...document.querySelectorAll('.tile')];
      for (let i = 0; i < els.length; i++) {
        const a = els[i].getBoundingClientRect();
        for (let j = i + 1; j < els.length; j++) {
          const b = els[j].getBoundingClientRect();
          const ox = Math.min(a.right, b.right) - Math.max(a.left, b.left);
          const oy = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
          if (ox > 8 && oy > 8) dom.push([els[i].dataset.id, els[j].dataset.id, Math.round(ox) + 'x' + Math.round(oy)]);
        }
      }
      return { tiles: n0, deskTiles: Store.state.tiles.filter(t => t.desk !== false).length,
        before, after, tidied, domOverlap: dom, domCount: els.length };
    })()`, true);
  } catch (e) { out.fatal = String(e && e.stack || e); }
  fs.writeFileSync(path.join(__dirname, '..', '.workbuddy', 'diag-layout.json'), JSON.stringify(out, null, 2));
  console.log('DIAG-LAYOUT ' + JSON.stringify(out));
  quit();
};
