/* ============================================================
   tools/probe-fx.js — 验证动效区四个分段是否互相串线
   ============================================================ */
const { app, BrowserWindow } = require('electron');
const path = require('path');
const ROOT = path.resolve(__dirname, '..');
const PAGE = 'file:///' + path.join(ROOT, 'index.html').replace(/\\/g, '/') + '?seed=1&static=1&ob=1';

app.disableHardwareAcceleration();
app.whenReady().then(async () => {
  const win = new BrowserWindow({ width: 1600, height: 1000, show: false });
  await win.loadURL(PAGE);
  await new Promise(r => setTimeout(r, 2500));

  const res = await win.webContents.executeJavaScript(`(() => {
    const S = window.Store.state.settings;
    const $ = s => document.querySelector(s);
    const snap = () => ({ fxLevel:S.fxLevel, fxEnter:S.fxEnter, fxDelete:S.fxDelete, fxUnzip:S.fxUnzip, junkNormal:S.normal });

    const before = snap();
    // 只点「入场动画 → 弹出(pop)」这一颗按钮
    const pop = Array.from(document.querySelectorAll('.seg[data-fx="fxEnter"] button[data-v]'))
                        .find(b => b.dataset.v === 'pop');
    pop.click();
    const afterPop = snap();

    // 再只点「删除特效 → 粉碎(shatter)」
    const sh = Array.from(document.querySelectorAll('.seg[data-fx="fxDelete"] button[data-v]'))
                       .find(b => b.dataset.v === 'shatter');
    sh.click();
    const afterShatter = snap();

    return {
      before,
      afterClicking_only_fxEnter_pop: afterPop,
      afterClicking_only_fxDelete_shatter: afterShatter,
      htmlDatasetFx: document.documentElement.dataset.fx,
      matchedDataFx: Array.from(document.querySelectorAll('[data-fx]'))
                        .map(e => e.tagName.toLowerCase() + '.' + String(e.className||'').split(' ')[0] + '[' + e.dataset.fx + ']')
    };
  })()`);

  console.log(JSON.stringify(res, null, 2));
  app.exit(0);
}).catch(e => { console.log('FAIL ' + e.stack); app.exit(2); });
