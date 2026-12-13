/* diag-layout2.js — 打印桌面磁贴的定位数据，并强制整理一次 */
const fs = require('fs');
const path = require('path');

module.exports = async function (win, app, quit) {
  let out = {};
  try {
    out = await win.webContents.executeJavaScript(`(async () => {
      const sleep = ms => new Promise(r => setTimeout(r, ms));
      const snap = () => Store.state.tiles.filter(t => t.desk !== false).map(t => ({
        id: t.id, type: t.type, w: t.w, h: t.h, col: t.col, row: t.row,
        px: t.px, py: t.py
      }));
      const before = snap();
      Desktop.tidy();
      await sleep(600);
      const after = snap();
      /* 按真实网格换算（118 格 + 16 间距）算矩形，检查重叠 */
      /* 与 desktop.js 的 gx/gy 对齐：46 + col*134 / 42 + row*134 */
      const rect = t => {
        const x = Number.isFinite(t.px) ? t.px : 46 + (t.col || 0) * 134;
        const y = Number.isFinite(t.py) ? t.py : 42 + (t.row || 0) * 134;
        return { x, y, w: (t.w || 2) * 118 + ((t.w || 2) - 1) * 16, h: (t.h || 2) * 118 + ((t.h || 2) - 1) * 16 };
      };
      const bad = [];
      for (let i = 0; i < after.length; i++) {
        const a = rect(after[i]);
        for (let j = i + 1; j < after.length; j++) {
          const b = rect(after[j]);
          const ox = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
          const oy = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
          if (ox > 6 && oy > 6) bad.push([after[i].id + '/' + after[i].type, after[j].id + '/' + after[j].type, Math.round(ox) + 'x' + Math.round(oy)]);
        }
      }
      return { before, after, bad };
    })()`, true);
  } catch (e) { out.fatal = String(e && e.stack || e); }
  fs.writeFileSync(path.join(__dirname, '..', '.workbuddy', 'diag-layout2.json'), JSON.stringify(out, null, 2));
  console.log('DIAG-LAYOUT2 ' + JSON.stringify(out.bad || out.fatal));
  quit();
};
