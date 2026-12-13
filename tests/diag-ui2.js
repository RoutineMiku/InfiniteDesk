/* ============================================================
   diag-ui2.js — 抓 v1.0.5 改版后的各个界面：磁贴画廊 / 图标与右键 /
   磁贴包 / 文件管理器（右上角窗口控制）
   ============================================================ */
module.exports = async function (win, app, quit) {
  const fs = require('fs');
  const path = require('path');
  const WB = path.join(__dirname, '..', '.workbuddy');
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const say = (...a) => console.log('DIAG ' + a.join(' '));

  const shot = async (name) => {
    const img = await win.webContents.capturePage();
    fs.writeFileSync(path.join(WB, name), img.toPNG());
    return name;
  };

  try {
    /* 1. 设置 › 桌面磁贴（磁贴样式画廊：真实磁贴预览） */
    await win.webContents.executeJavaScript(`(() => {
      Panels.openSettings('tiles');
      const t = document.querySelector('.set-tab[data-sec="tiles"]');
      if (t) t.click();
      return true;
    })()`);
    await sleep(1200);
    say('tiles ' + await shot('v105-tiles.png'));

    /* 2. 设置 › 图标与右键 */
    await win.webContents.executeJavaScript(`(() => {
      const t = document.querySelector('.set-tab[data-sec="dock"]');
      if (t) t.click();
      return true;
    })()`);
    await sleep(900);
    say('dock ' + await shot('v105-dock.png'));

    /* 3. 设置 › 磁贴包 */
    await win.webContents.executeJavaScript(`(() => {
      const t = document.querySelector('.set-tab[data-sec="plugin"]');
      if (t) t.click();
      return true;
    })()`);
    await sleep(900);
    say('plugin ' + await shot('v105-plugin.png'));

    /* 4. 导入一个示例磁贴包，看看包管理里的开关/选择 */
    await win.webContents.executeJavaScript(`(async () => {
      try {
        const r = await fetch('samples/quick-links.tile.json');
        const j = await r.json();
        CustomTiles.install(j);
        return true;
      } catch (e) { return 'no-sample'; }
    })()`);
    await sleep(900);
    await win.webContents.executeJavaScript(`(() => {
      const t = document.querySelector('.set-tab[data-sec="plugin"]');
      if (t) t.click();
      return true;
    })()`);
    await sleep(700);
    say('plugin2 ' + await shot('v105-plugin2.png'));

    /* 5. 文件管理器：右上角窗口控制 */
    await win.webContents.executeJavaScript(`(async () => {
      try { await FileMgr.open(); } catch (e) { }
      return true;
    })()`);
    await sleep(2200);
    const ctl = await win.webContents.executeJavaScript(`(() => {
      const m = document.getElementById('fmwin');
      const c = m && m.querySelector('.win-ctrl');
      return { hasModal: !!m, open: m ? m.classList.contains('open') : false,
               ctl: c ? c.querySelectorAll('button').length : 0,
               acts: c ? [...c.querySelectorAll('button')].map(b => b.dataset.winAct) : [] };
    })()`);
    say('fm-ctl ' + JSON.stringify(ctl));
    say('fm ' + await shot('v105-fm.png'));

    /* 6. 点「放大」看铺满效果 */
    await win.webContents.executeJavaScript(`(() => {
      const b = document.querySelector('#fmwin [data-win-act="max"]');
      if (b) b.click();
      return true;
    })()`);
    await sleep(800);
    say('fm-max ' + await shot('v105-fm-max.png'));
  } catch (e) {
    say('FAIL ' + String(e && e.stack || e));
  }
  quit();
};
