/* ============================================================
   tools/probe-sel.js — 验证「点一个设置项会不会把别的项高亮抹掉」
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
    const $$ = s => Array.from(document.querySelectorAll(s));
    const onCount = sel => $$(sel + ' .on, ' + sel).length && $$(sel).filter(e => e.classList.contains('on')).map(e => e.tagName + '.' + String(e.className).split(' ')[0] + (e.dataset.v ? '[' + e.dataset.v + ']' : '') + (e.dataset.toggle ? '[t:' + e.dataset.toggle + ']' : ''));

    const before = {
      dockSeg:  onCount('[data-set="dockStyle"]'),
      iconSeg:  onCount('[data-set="iconSize"]'),
      ctxSeg:   onCount('[data-set="ctxMenu"]'),
      smStyle:  onCount('[data-sm="smStyle"]'),
      switches: onCount('.switch'),
      fxLevel:  onCount('.seg[data-fx="fxLevel"]')
    };

    // 点击「任务栏与开始菜单 → 任务栏材质 → 亚克力」这一个按钮
    const btn = $$('[data-shell="taskbar"] button[data-v]').find(b => b.dataset.v === 'acrylic');
    btn.click();

    const after = {
      dockSeg:  onCount('[data-set="dockStyle"]'),
      iconSeg:  onCount('[data-set="iconSize"]'),
      ctxSeg:   onCount('[data-set="ctxMenu"]'),
      smStyle:  onCount('[data-sm="smStyle"]'),
      switches: onCount('.switch'),
      fxLevel:  onCount('.seg[data-fx="fxLevel"]')
    };
    return { before, after };
  })()`);

  console.log(JSON.stringify(res, null, 2));
  app.exit(0);
}).catch(e => { console.log('FAIL ' + e.stack); app.exit(2); });
