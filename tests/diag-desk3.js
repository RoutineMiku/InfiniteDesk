/* ============================================================
   diag-desk3.js — 端到端诊断：磁贴到底能不能落到 Windows 桌面
   ------------------------------------------------------------
   走真实用户路径（设置 › 桌面磁贴 › 磁贴样式画廊点卡片），两种使用模式各跑一遍：
     1. Store 里 desk:true 的磁贴数
     2. 桌面磁贴层窗口（?surface=1）里渲染了几个 .tile、渲染的是不是当前那颗
     3. 隐藏控制面板后抓整屏截图：磁贴有没有真的画在 Windows 桌面上
     4. 直接抓桌面层窗口自己的画面：磁贴长什么样（是不是占位）
   结果写 .workbuddy/diag-desk3.json
   ============================================================ */
module.exports = async function (win, app, quit) {
  const fs = require('fs');
  const path = require('path');
  const { BrowserWindow, desktopCapturer } = require('electron');

  const out = { steps: [] };
  const say = (...a) => console.log('DIAG ' + a.join(' '));
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const WB = path.join(__dirname, '..', '.workbuddy');

  const surfWin = () => BrowserWindow.getAllWindows().find(w => {
    try { return /surface=1/.test(w.webContents.getURL()); } catch (e) { return false; }
  });

  /** 桌面层窗口内部到底渲染了什么 */
  const surfInfo = async () => {
    const s = surfWin();
    if (!s) return { error: 'no surface window' };
    return await s.webContents.executeJavaScript(`(() => {
      const q = sel => document.querySelectorAll(sel).length;
      const rendered = [...document.querySelectorAll('#tiles .tile')].map(e => e.dataset.id);
      const deskIds = (Store.state.tiles||[]).filter(t => t.desk === true).map(t => t.id);
      return {
        surfaceModeClass: document.body.classList.contains('surface-mode'),
        mode: (Store.state.settings||{}).mode,
        tilesInDesktopLayer: q('#tiles .tile'),
        tilesInWorkspaceLayer: q('#wsTiles .tile'),
        tilesTotal: q('.tile'),
        deskTiles: deskIds.length,
        deskIds,
        renderedIds: rendered,
        renderedMatchesDesk: deskIds.length > 0 && deskIds.every(id => rendered.includes(id)),
        emptyHint: !!document.querySelector('.surf-empty-hint'),
        layerExists: !!document.getElementById('tiles'),
        wsLayerExists: !!document.getElementById('wsTiles')
      };
    })()`);
  };

  /** 整屏截图（先隐藏控制面板，让桌面露出来） */
  const shot = async (name) => {
    try {
      const srcs = await desktopCapturer.getSources({
        types: ['screen'],
        thumbnailSize: { width: 1920, height: 1080 }
      });
      if (!srcs || !srcs.length) return { error: 'no screen source' };
      const p = path.join(WB, name);
      fs.writeFileSync(p, srcs[0].thumbnail.toPNG());
      return { ok: true, file: name };
    } catch (e) { return { error: String(e && e.message || e) }; }
  };

  /** 桌面层窗口自己的画面：磁贴长什么样 */
  const shotSurface = async (name) => {
    const s = surfWin();
    if (!s) return { error: 'no surface window' };
    try {
      const img = await s.webContents.capturePage();
      const p = path.join(WB, name);
      fs.writeFileSync(p, img.toPNG());
      return { ok: true, file: name, size: img.getSize() };
    } catch (e) { return { error: String(e && e.message || e) }; }
  };

  /** 真实用户路径：设置 › 桌面磁贴 › 磁贴样式画廊点第一张卡 */
  const addViaGallery = async () => await win.webContents.executeJavaScript(`(async () => {
    try {
      const tab = document.querySelector('.set-tab[data-sec="tiles"]');
      if (tab) tab.click();
      await new Promise(r => setTimeout(r, 400));
      const c = document.querySelector('#tileGallery [data-tg-add]');
      if (!c) return { ok: false, error: 'no gallery card' };
      const type = c.dataset.tgAdd;
      c.click();
      await new Promise(r => setTimeout(r, 600));
      const desk = (Store.state.tiles||[]).filter(t => t.desk === true);
      return { ok: true, type, desk: desk.length, deskIds: desk.map(t => t.id) };
    } catch (e) { return { ok: false, error: String(e && e.message || e) }; }
  })()`);

  try {
    for (const mode of ['desktop', 'inapp']) {
      const step = { mode };

      /* 切模式 + 清空桌面磁贴（每轮干净起点） */
      await win.webContents.executeJavaScript(`(() => {
        Store.state.settings.mode = ${JSON.stringify(mode)};
        (Store.state.tiles||[]).forEach(t => { t.desk = false; });
        Store.save();
        Tiles.mountAll();
        return true;
      })()`);
      await sleep(1200);

      step.add = await addViaGallery();
      say(mode + ' add ' + JSON.stringify(step.add));

      await sleep(4500);          // 等磁贴层窗口起来 + pin 完
      step.surf = await surfInfo();
      say(mode + ' surf ' + JSON.stringify(step.surf));

      step.shotSurface = await shotSurface('diag-desk3-layer-' + mode + '.png');
      say(mode + ' layerShot ' + JSON.stringify(step.shotSurface));

      /* 隐藏控制面板，抓真正的 Windows 桌面 */
      win.hide();
      await sleep(1200);
      step.shot = await shot('diag-desk3-desk-' + mode + '.png');
      say(mode + ' deskShot ' + JSON.stringify(step.shot));
      win.show();
      await sleep(600);

      step.state = await win.webContents.executeJavaScript(`(async () => {
        try { return await window.InfiniteDeskBridge.surface.state(); } catch (e) { return { error: String(e) }; }
      })()`);
      say(mode + ' state ' + JSON.stringify(step.state));

      out.steps.push(step);
    }
  } catch (e) {
    out.error = String(e && e.stack || e);
    say('FAIL ' + out.error);
  }

  const fp = path.join(WB, 'diag-desk3.json');
  try { fs.writeFileSync(fp, JSON.stringify(out, null, 2), 'utf8'); } catch (e) { /* 忽略 */ }
  quit();
};
