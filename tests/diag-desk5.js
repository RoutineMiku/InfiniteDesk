/* ============================================================
   diag-desk5.js — 桌面磁贴层：磁贴到底在哪儿、什么样式、画没画出来
   ============================================================ */
module.exports = async function (win, app, quit) {
  const fs = require('fs');
  const path = require('path');
  const { BrowserWindow } = require('electron');
  const WB = path.join(__dirname, '..', '.workbuddy');
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const say = (...a) => console.log('DIAG ' + a.join(' '));

  const out = {};
  const surfWin = () => BrowserWindow.getAllWindows().find(w => {
    try { return /surface=1/.test(w.webContents.getURL()); } catch (e) { return false; }
  });

  try {
    out.add = await win.webContents.executeJavaScript(`(async () => {
      const tab = document.querySelector('.set-tab[data-sec="tiles"]');
      if (tab) tab.click();
      await new Promise(r => setTimeout(r, 400));
      const c = document.querySelector('#tileGallery [data-tg-add]');
      if (!c) return { ok: false };
      c.click();
      await new Promise(r => setTimeout(r, 800));
      return { ok: true, desk: (Store.state.tiles||[]).filter(t=>t.desk===true).length, mode: Store.state.settings.mode };
    })()`);
    say('add ' + JSON.stringify(out.add));
    await sleep(5000);

    const s = surfWin();
    out.surfFound = !!s;
    if (s) {
      out.style = await s.webContents.executeJavaScript(`(() => {
        const box = el => { if (!el) return null; const r = el.getBoundingClientRect();
          return { x:Math.round(r.x), y:Math.round(r.y), w:Math.round(r.width), h:Math.round(r.height) }; };
        const st = el => { if (!el) return null; const c = getComputedStyle(el);
          return { display:c.display, visibility:c.visibility, opacity:c.opacity,
                   transform:c.transform, zIndex:c.zIndex, position:c.position,
                   overflow:c.overflow, background:c.backgroundColor, color:c.color }; };
        const tile = document.querySelector('#tiles .tile');
        const tiles = document.getElementById('tiles');
        const desk = document.getElementById('desktop');
        const appMain = document.querySelector('.app-main');
        const at100 = document.elementFromPoint(100, 100);
        return {
          htmlClass: document.documentElement.className,
          bodyClass: document.body.className,
          innerW: innerWidth, innerH: innerHeight,
          deskRect: box(desk), deskStyle: st(desk),
          tilesRect: box(tiles), tilesStyle: st(tiles),
          tileRect: box(tile), tileStyle: st(tile),
          tileClasses: tile ? tile.className : null,
          tileHTMLLen: tile ? tile.innerHTML.length : 0,
          appMainStyle: st(appMain),
          at100: at100 ? (at100.className + '#' + at100.id) : null,
          at100Chain: (() => { let e = at100, out = []; while (e && out.length < 6) { out.push(e.tagName + '.' + (e.className||'')); e = e.parentElement; } return out; })(),
          docScrollW: document.documentElement.scrollWidth,
          docScrollH: document.documentElement.scrollHeight
        };
      })()`);
      say('style ' + JSON.stringify(out.style, null, 1));

      /* 让磁贴层自己截一张（带 alpha 的图，用来看真实内容） */
      try {
        const img = await s.webContents.capturePage();
        fs.writeFileSync(path.join(WB, 'diag-desk5-layer.png'), img.toPNG());
        out.layerShot = 'diag-desk5-layer.png';
      } catch (e) { out.layerShotErr = String(e); }

      /* 桌面上有没有画出来：把控制面板藏起来再抓整屏 */
      win.hide();
      await sleep(1500);
      try {
        const { desktopCapturer } = require('electron');
        const srcs = await desktopCapturer.getSources({ types: ['screen'], thumbnailSize: { width: 1920, height: 1080 } });
        if (srcs.length) {
          fs.writeFileSync(path.join(WB, 'diag-desk5-screen.png'), srcs[0].thumbnail.toPNG());
          out.screenShot = 'diag-desk5-screen.png';
        }
      } catch (e) { out.screenErr = String(e); }
    }
  } catch (e) {
    out.error = String(e && e.stack || e);
    say('FAIL ' + out.error);
  }
  try { fs.writeFileSync(path.join(WB, 'diag-desk5.json'), JSON.stringify(out, null, 2), 'utf8'); } catch (e) { }
  quit();
};
