/* 诊断：桌面磁贴层到底能不能把磁贴放到 Windows 桌面
   流程：加一个 desk:true 的磁贴 → 触发 surface:auto → 等磁贴层起来
        → 查磁贴层窗口里有没有真的渲染出这个磁贴 */
module.exports = async function (win, app, quit) {
  const fs = require('fs');
  const path = require('path');
  const out = {};
  const say = (...a) => console.log('DIAG ' + a.join(' '));

  try {
    out.store = await win.webContents.executeJavaScript(`(() => {
      const S = window.Store;
      return { tiles: (S.state.tiles || []).length, mode: S.state.settings.mode,
               deskTiles: (S.state.tiles || []).filter(t => t.desk === true).length };
    })()`);
    say('before ' + JSON.stringify(out.store));

    /* 加一个放到桌面的磁贴 */
    out.add = await win.webContents.executeJavaScript(`(() => {
      try {
        const S = window.Store;
        const id = 'diag-' + Date.now().toString(36);
        S.state.tiles.push({ id, type: 'note', col: 0, row: 0, w: 1, h: 1,
          variant: 'default', name: '诊断磁贴', desk: true, px: 120, py: 160 });
        S.save();
        if (window.Tiles) Tiles.mountAll();
        if (window.Surface && Surface.syncAuto) Surface.syncAuto();
        return { ok: true, tiles: S.state.tiles.length,
                 desk: S.state.tiles.filter(t => t.desk === true).length };
      } catch (e) { return { ok: false, error: String(e && e.stack) }; }
    })()`);
    say('after add ' + JSON.stringify(out.add));

    /* 等磁贴层窗口起来 */
    await new Promise(r => setTimeout(r, 3500));

    out.surf = await win.webContents.executeJavaScript(`(async () => {
      const B = window.InfiniteDeskBridge;
      if (!B || !B.surface) return { error: 'no-bridge' };
      const st = await B.surface.state();
      const d = await B.surface.diag();
      return { state: st, diag: d };
    })()`);
    say('surface ' + JSON.stringify(out.surf));

    /* 磁贴层窗口（另一个渲染进程）里到底渲染了几个磁贴 */
    try {
      const { BrowserWindow } = require('electron');
      const all = BrowserWindow.getAllWindows();
      const surf = all.find(w => {
        try { return /surface=1/.test(w.webContents.getURL()); } catch (e) { return false; }
      });
      if (surf) {
        out.surfRender = await surf.webContents.executeJavaScript(`(() => {
          const layer = document.querySelector('#tiles');
          const tiles = document.querySelectorAll('#tiles .tile');
          return { url: location.href, layerExists: !!layer,
                   tileCount: tiles.length,
                   html: layer ? layer.innerHTML.slice(0, 400) : '(no layer)',
                   bodyClass: document.body.className,
                   hint: !!document.querySelector('.surf-empty-hint') };
        })()`);
        say('surfRender ' + JSON.stringify(out.surfRender));
      } else {
        out.surfRender = { error: 'no surface window', windows: all.map(w => { try { return w.webContents.getURL(); } catch (e) { return '?'; } }) };
        say('surfRender ' + JSON.stringify(out.surfRender));
      }
    } catch (e) { out.surfRender = { error: String(e && e.message) }; }

    const p = path.join(__dirname, '..', '.workbuddy', 'diag-desk.json');
    fs.writeFileSync(p, JSON.stringify(out, null, 2), 'utf8');
    say('written ' + p);
  } catch (e) {
    say('FAIL ' + String(e && e.stack));
  }
  quit();
};
