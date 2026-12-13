/* diag-surface.js — 桌面磁贴层单独开窗审计：磁贴上的按钮是否真的可点 */
const fs = require('fs');
const path = require('path');
const { BrowserWindow, screen } = require('electron');

module.exports = async function (win, app, quit) {
  const out = {};
  let sw = null;
  try {
    const root = path.join(__dirname, '..');
    const disp = screen.getPrimaryDisplay();
    const W = Math.round(disp.size.width), H = Math.round(disp.size.height);
    sw = new BrowserWindow({
      x: 0, y: 0, width: W, height: H, show: true, frame: false,
      transparent: true, skipTaskbar: true, focusable: false,
      webPreferences: {
        preload: path.join(root, 'electron', 'preload.js'),
        contextIsolation: true, nodeIntegration: false, sandbox: false,
        backgroundThrottling: false
      }
    });
    await sw.loadURL('file:///' + path.join(root, 'index.html').replace(/\\/g, '/') + '?surface=1');
    await new Promise(r => setTimeout(r, 2600));

    out.desk = await sw.webContents.executeJavaScript(`(async () => {
      const sleep = ms => new Promise(r => setTimeout(r, ms));
      /* 桌面层默认按存档挂载；确保磁贴都出来 */
      if (window.Tiles && Tiles.mountAll) Tiles.mountAll();
      if (window.Surface && Surface.applyState) Surface.applyState({ on: true, pinned: true });
      await sleep(1400);
      const tiles = [...document.querySelectorAll('.tile')];
      const info = tiles.map(t => {
        const r = t.getBoundingClientRect();
        const btns = [...t.querySelectorAll('button')];
        const bad = [];
        for (const b of btns) {
          const br = b.getBoundingClientRect();
          if (br.width < 2 || br.height < 2) { bad.push('zero:' + (b.className || b.tagName)); continue; }
          const cx = br.left + br.width / 2, cy = br.top + br.height / 2;
          const hit = document.elementFromPoint(cx, cy);
          if (!hit) { bad.push('null:' + (b.className || b.tagName)); continue; }
          if (hit !== b && !b.contains(hit) && !hit.contains(b)) {
            bad.push((b.className || b.tagName) + '←' + hit.tagName + '.' + (hit.className || ''));
          }
        }
        return { id: t.dataset.id, rect: [Math.round(r.left), Math.round(r.top), Math.round(r.width), Math.round(r.height)], btns: btns.length, bad };
      });
      /* 鼠标接管判定：这些点应该返回 true（要接管，不能穿透） */
      const hitTest = [];
      for (const t of tiles.slice(0, 6)) {
        const r = t.getBoundingClientRect();
        const el = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
        hitTest.push({ id: t.dataset.id, hit: el ? (el.className || el.tagName) : null,
          takeover: !!(window.Surface && Surface.hit && Surface.hit(el)) });
      }
      return { count: tiles.length, tiles: info, hitTest,
        body: [document.body.scrollWidth, document.body.scrollHeight, innerWidth, innerHeight] };
    })()`, true);

    const img = await sw.webContents.capturePage();
    fs.writeFileSync(path.join(__dirname, '..', '.workbuddy', 'surface-audit.png'), img.toPNG());
  } catch (e) {
    out.fatal = String(e && e.stack || e);
  }
  try { if (sw && !sw.isDestroyed()) sw.destroy(); } catch (e) {}
  fs.writeFileSync(path.join(__dirname, '..', '.workbuddy', 'diag-surface.json'), JSON.stringify(out, null, 2));
  console.log('DIAG-SURFACE ' + JSON.stringify(out.desk ? { count: out.desk.count, badTiles: out.desk.tiles.filter(t => t.bad.length).length } : out.fatal));
  quit();
};
