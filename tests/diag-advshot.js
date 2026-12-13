/* diag-advshot.js — 展开折叠块后截图，确认展开态排版 */
const fs = require('fs');
const path = require('path');

module.exports = async function (win, app, quit) {
  const dir = path.join(__dirname, '..', '.workbuddy', 'sec-shots');
  fs.mkdirSync(dir, { recursive: true });
  const out = {};
  try {
    for (const sec of ['taskbar', 'startmenu']) {
      out[sec] = await win.webContents.executeJavaScript(`(async () => {
        Panels.switchSec(${JSON.stringify(sec)});
        await new Promise(r => setTimeout(r, 260));
        document.querySelectorAll('.set-body details.adv').forEach(d => { d.open = true; });
        await new Promise(r => setTimeout(r, 320));
        const sec2 = document.querySelector('.set-body .sec:not([hidden])');
        const sc = document.querySelector('.set-scroll');
        /* 展开后测一遍可点性 */
        const bad = [];
        sec2.querySelectorAll('button,input,select').forEach(el => {
          if (el.closest('[hidden]')) return;
          const r = el.getBoundingClientRect();
          if (r.width < 2 || r.height < 2) return;
          const cy = r.top + r.height / 2;
          if (cy < 44 || cy > innerHeight - 4) return;
          const hit = document.elementFromPoint(r.left + r.width / 2, cy);
          if (hit && hit !== el && !el.contains(hit) && !hit.contains(el)) {
            bad.push((el.textContent || el.tagName).trim().slice(0, 16) + ' ← ' + hit.tagName + '.' + (hit.className || ''));
          }
        });
        return { scrollH: sc.scrollHeight, clientH: sc.clientHeight, bad };
      })()`, true);
      const img = await win.webContents.capturePage();
      fs.writeFileSync(path.join(dir, sec + '-adv.png'), img.toPNG());
    }
  } catch (e) { out.fatal = String(e && e.stack || e); }
  console.log('DIAG-ADVSHOT ' + JSON.stringify(out));
  quit();
};
