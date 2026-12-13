/* diag-shots.js — 每个设置分类截一张图，检查排版 */
const fs = require('fs');
const path = require('path');

module.exports = async function (win, app, quit) {
  const outDir = path.join(__dirname, '..', '.workbuddy', 'sec-shots');
  fs.mkdirSync(outDir, { recursive: true });
  const report = {};
  try {
    const secs = await win.webContents.executeJavaScript(
      `[...document.querySelectorAll('.set-nav .set-tab')].map(t => t.dataset.sec)`, true);
    /* 导航能不能滚到最后一项 */
    report.nav = await win.webContents.executeJavaScript(`(() => {
      const nav = document.querySelector('.set-nav');
      nav.scrollTop = nav.scrollHeight;
      const last = [...nav.querySelectorAll('.set-tab')].pop();
      const r = last.getBoundingClientRect(), nr = nav.getBoundingClientRect();
      return { scrollH: nav.scrollHeight, clientH: nav.clientHeight, lastLabel: last.textContent.trim(),
               lastVisible: r.bottom <= nr.bottom + 1 && r.top >= nr.top - 1 };
    })()`, true);

    for (const sec of secs) {
      const info = await win.webContents.executeJavaScript(`(async () => {
        Panels.switchSec(${JSON.stringify(sec)});
        await new Promise(r => setTimeout(r, 320));
        const body = document.querySelector('.set-body');
        const sc = body.querySelector('.set-scroll');
        const title = document.querySelector('#setTitle').textContent;
        const shown = [...body.querySelectorAll('.sec')].filter(s => !s.hidden).map(s => s.dataset.sec);
        const h3 = [...body.querySelectorAll('.sec:not([hidden]) h3')].map(h => h.textContent.trim().replace(/\\s+/g, ' '));
        /* 底部留白：最后一个元素到滚动区底边的距离 */
        const kids = [...body.querySelectorAll('.sec:not([hidden]) > *')];
        const lastEl = kids[kids.length - 1];
        const gap = lastEl ? Math.round(sc.getBoundingClientRect().bottom - lastEl.getBoundingClientRect().bottom) : -1;
        return { title, shown, h3, scrollH: sc.scrollHeight, clientH: sc.clientHeight, tailGap: gap };
      })()`, true);
      report[sec] = info;
      const img = await win.webContents.capturePage();
      fs.writeFileSync(path.join(outDir, sec + '.png'), img.toPNG());
    }
  } catch (e) {
    report.fatal = String(e && e.stack || e);
  }
  fs.writeFileSync(path.join(__dirname, '..', '.workbuddy', 'diag-shots.json'), JSON.stringify(report, null, 2));
  console.log('DIAG-SHOTS done');
  quit();
};
