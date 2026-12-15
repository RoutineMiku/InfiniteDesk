/* diag-folder2.js — 细粒度定位 folder 磁贴应用条目点击为何不启动 */
const fs = require('fs');
const path = require('path');
const OUT = path.join(__dirname, '..', '.workbuddy', 'diag-folder2.json');
module.exports = async function (win, app, quit) {
  const r = await win.webContents.executeJavaScript(`(async () => {
    const out = {};
    const B = window.InfiniteDeskBridge;
    window.__launchLog = []; window.__winLog = [];
    if (B && B.system) B.system.launchApp = function (t) { window.__launchLog.push(t); return Promise.resolve({ ok: true }); };
    const origOpen = UI.openWin; UI.openWin = function (o) { window.__winLog.push(o && o.title); };

    let t = { id: 'diagfolder', type: 'folder', name: 'diag', w: 4, h: 2, view: 'list', openMode: 'double',
      apps: [{ name: 'notepad', target: 'C:\\\\Windows\\\\System32\\\\notepad.exe', real: '', icon: '' }] };
    Store.state.tiles.push(t);
    out.appsRead = JSON.stringify(Folder.apps('diagfolder'));

    // 1) 直接调用 launch 看是否走 launchApp
    window.__launchLog.length = 0;
    const ok = await Folder.launch(t.apps[0]);
    out.directLaunch = { ok, log: window.__launchLog.slice() };

    // 2) 看 render HTML 里的 data-app
    const html = Tiles.tileHTML(t);
    out.hasDataApp = /data-app="0"/.test(html);
    out.htmlHead = html.slice(0, 600);

    // 3) 建 DOM + bind，跟踪 click handler 是否进入
    const holder = document.createElement('div');
    document.body.appendChild(holder);
    holder.innerHTML = html;
    const el = holder.firstElementChild;
    Tiles.bindTile(el, t);
    const appEl = el.querySelector('[data-app]');
    out.appElFound = !!appEl;
    out.appElTag = appEl && appEl.tagName;
    // 加一个探针监听器在最前面，确认事件到达
    let reached = false;
    el.addEventListener('click', e => { reached = true; out.clickTarget = e.target.outerHTML.slice(0,200); out.closestApp = !!e.target.closest('[data-app]'); }, true);
    window.__launchLog.length = 0;
    appEl.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
    await new Promise(r => setTimeout(r, 100));
    out.clickProbe = { reached, launch: window.__launchLog.slice() };

    UI.openWin = origOpen;
    Store.state.tiles = Store.state.tiles.filter(x => x.id !== 'diagfolder');
    return out;
  })()`).catch(e => ({ error: String(e && e.stack || e) }));
  fs.writeFileSync(OUT, JSON.stringify(r, null, 2), 'utf8');
  console.log('DIAG-FOLDER2 ' + JSON.stringify(r));
  quit();
};
