/* 诊断：真实点一下「磁贴样式」画廊的卡片，看磁贴到底能不能落到 Windows 桌面 */
module.exports = async function (win, app, quit) {
  const fs = require('fs');
  const path = require('path');
  const out = {};
  const say = (...a) => console.log('DIAG ' + a.join(' '));
  const { BrowserWindow } = require('electron');

  const surfRender = async () => {
    const all = BrowserWindow.getAllWindows();
    const surf = all.find(w => { try { return /surface=1/.test(w.webContents.getURL()); } catch (e) { return false; } });
    if (!surf) return { error: 'no surface window' };
    return await surf.webContents.executeJavaScript(`(() => {
      const tiles = [...document.querySelectorAll('#tiles .tile')].map(e => ({
        id: e.dataset.id, type: e.dataset.type,
        left: e.style.left, top: e.style.top, w: e.style.width, h: e.style.height
      }));
      return { count: tiles.length, tiles, hint: !!document.querySelector('.surf-empty-hint') };
    })()`);
  };

  try {
    out.before = await win.webContents.executeJavaScript(`(() => ({
      tiles: (Store.state.tiles||[]).length,
      desk: (Store.state.tiles||[]).filter(t=>t.desk===true).length,
      mode: Store.state.settings.mode
    }))()`);
    say('before ' + JSON.stringify(out.before));

    /* 切到「桌面磁贴」分区 */
    await win.webContents.executeJavaScript(`(() => {
      const t = document.querySelector('.set-tab[data-sec="tiles"]');
      if (t) t.click();
      return !!t;
    })()`);
    await new Promise(r => setTimeout(r, 600));

    out.gallery = await win.webContents.executeJavaScript(`(() => {
      const cards = [...document.querySelectorAll('#tileGallery [data-tg-add]')];
      return { count: cards.length, first: cards[0] && cards[0].dataset.tgAdd };
    })()`);
    say('gallery ' + JSON.stringify(out.gallery));

    /* 真点第一张卡 */
    out.clicked = await win.webContents.executeJavaScript(`(() => {
      const c = document.querySelector('#tileGallery [data-tg-add]');
      if (!c) return { ok: false };
      const type = c.dataset.tgAdd;
      c.click();
      return { ok: true, type };
    })()`);
    say('clicked ' + JSON.stringify(out.clicked));
    await new Promise(r => setTimeout(r, 3500));

    out.after = await win.webContents.executeJavaScript(`(() => {
      const list = (Store.state.tiles||[]).filter(t=>t.desk===true);
      return { tiles: (Store.state.tiles||[]).length, desk: list.length,
               deskList: list.map(t=>({type:t.type, px:t.px, py:t.py, id:t.id})) };
    })()`);
    say('after ' + JSON.stringify(out.after));

    out.surf = await surfRender();
    say('surf ' + JSON.stringify(out.surf));

    fs.writeFileSync(path.join(__dirname, '..', '.workbuddy', 'diag-desk2.json'), JSON.stringify(out, null, 2), 'utf8');
  } catch (e) {
    say('FAIL ' + String(e && e.stack));
    fs.writeFileSync(path.join(__dirname, '..', '.workbuddy', 'diag-desk2.json'), JSON.stringify(out, null, 2), 'utf8');
  }
  quit();
};
