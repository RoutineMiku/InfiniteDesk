/* diag-v108.js — v1.0.8 反馈取证：引导页图标 / 展板加号 / 关闭添加页
   用法：node_modules\electron\dist\electron.exe . --ob=0 --diag=tests/diag-v108.js
   结果写 .workbuddy/diag-v108.json */
const fs = require('fs');
const path = require('path');

module.exports = async function (win, app, quit) {
  const errs = [];
  win.webContents.on('console-message', (_e, level, message, line, src) => {
    if (level >= 2) errs.push(String(message).slice(0, 300) + ' @ ' + String(src || '').split(/[\\/]/).pop() + ':' + line);
  });

  const r = await win.webContents.executeJavaScript(`(async () => {
    const out = {};
    const sleep = ms => new Promise(r => setTimeout(r, ms));

    /* 1. 引导页图标 */
    try {
      const ob = document.getElementById('onboard');
      const logo = ob ? ob.querySelector('.ob-logo') : null;
      const use = logo ? logo.querySelector('use') : null;
      out.onboard = { href: use ? (use.getAttribute('href') || use.getAttribute('xlink:href')) : null };
    } catch (e) { out.onboardErr = String(e && e.message || e); }

    /* 2. 展板加号 → 选择器 */
    try {
      const t = Store.state.tiles.find(x => x.type === 'bigfolder');
      out.boardBefore = t ? { id: t.id, items: (Folder.items(t.id) || []).length, apps: (t.apps || []).length } : null;
      const el = document.querySelector('.tile[data-id="' + t.id + '"]');
      const btn = el && el.querySelector('[data-bf-addapp]');
      out.addBtnFound = !!btn;
      if (btn) {
        btn.click();
        /* appList 实测要 2.2s，这里等够 */
        for (let i = 0; i < 12 && !document.querySelector('.apppick-ov'); i++) await sleep(400);
        const ov = document.querySelector('.apppick-ov');
        out.picker = {
          exists: !!ov,
          open: ov ? ov.classList.contains('open') : null,
          rows: ov ? ov.querySelectorAll('[data-ap-i]').length : 0,
          closeBtn: ov ? !!ov.querySelector('[data-ap="close"]') : false
        };
        if (ov) {
          const row = ov.querySelector('[data-ap-i]');
          if (row) {
            out.pickedName = row.querySelector('.apppick-n').textContent;
            row.click();
            for (let i = 0; i < 10 && document.querySelector('.apppick-ov'); i++) await sleep(300);
            await sleep(1200);
            const t2 = Store.state.tiles.find(x => x.type === 'bigfolder');
            out.afterPick = {
              ovGone: !document.querySelector('.apppick-ov'),
              apps: (t2.apps || []).length,
              names: (t2.apps || []).slice(0, 3).map(a => a.name + '|icon=' + (a.icon ? 'Y' : 'N'))
            };
            out.toastText = (document.querySelector('.toast') || {}).textContent || '';
          }
        }
      }
    } catch (e) { out.boardErr = String(e && e.message || e); }

    /* 3. 再开一次，测关闭按钮 */
    try {
      const el = document.querySelector('.tile[data-id="' + (Store.state.tiles.find(x => x.type === 'bigfolder') || {}).id + '"]');
      const btn = el && el.querySelector('[data-bf-addapp]');
      if (btn && !document.querySelector('.apppick-ov')) {
        btn.click();
        for (let i = 0; i < 12 && !document.querySelector('.apppick-ov'); i++) await sleep(400);
        const ov = document.querySelector('.apppick-ov');
        const cb = ov && ov.querySelector('[data-ap="close"]');
        out.closeTest = { opened: !!ov, btn: !!cb };
        if (cb) { cb.click(); await sleep(700); out.closeTest.after = !!document.querySelector('.apppick-ov'); }
      }
    } catch (e) { out.closeErr = String(e && e.message || e); }

    return out;
  })()`, true).catch(e => ({ fatal: String(e && e.message || e) }));

  r.consoleErrors = errs.slice(0, 10);
  fs.mkdirSync(path.join(__dirname, '..', '.workbuddy'), { recursive: true });
  fs.writeFileSync(path.join(__dirname, '..', '.workbuddy', 'diag-v108.json'), JSON.stringify(r, null, 2));
  quit();
};
