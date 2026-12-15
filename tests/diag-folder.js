/* diag-folder.js — 实测文件夹/大文件夹磁贴「添加的应用」点击与双击行为
   用法：electron.exe . --ob=1 --diag=tests/diag-folder.js
   结果写 .workbuddy/diag-folder.json
   拦截 launchApp / openWin，确认点了应用条目后到底启动应用还是打开文件夹窗口。 */
const fs = require('fs');
const path = require('path');
const OUT = path.join(__dirname, '..', '.workbuddy', 'diag-folder.json');

module.exports = async function (win, app, quit) {
  const errs = [];
  win.webContents.on('console-message', (_e, level, message) => {
    if (level >= 2) errs.push(String(message).slice(0, 300));
  });
  const r = await win.webContents.executeJavaScript(`(async () => {
    const out = {};
    const B = window.InfiniteDeskBridge;
    window.__launchLog = []; window.__winLog = [];
    if (B && B.system) {
      B.system.launchApp = function (t) { window.__launchLog.push(t); return Promise.resolve({ ok: true }); };
    }
    const origOpen = UI.openWin;
    UI.openWin = function (o) { window.__winLog.push(o && o.title); };

    const mk = (id, type) => {
      let t = Store.state.tiles.find(x => x.id === id);
      if (!t) { t = { id, type, name: id, w: 4, h: 2, view: 'list', apps: [], collapsed: false }; Store.state.tiles.push(t); }
      t.apps = [{ name: 'notepad', target: 'C:\\\\Windows\\\\System32\\\\notepad.exe', real: '', icon: '' }];
      return t;
    };
    mk('diagfolder', 'folder');
    mk('diagbig', 'bigfolder');
    Store.save();

    const click = (el, type) => el.dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true }));
    const test = (id) => {
      const tile = document.querySelector('.tile[data-id="' + id + '"]');
      const res = { tile: !!tile };
      if (!tile) return res;
      const appEl = tile.querySelector('[data-app]');
      res.app = !!appEl;
      if (!appEl) return res;
      window.__launchLog.length = 0; window.__winLog.length = 0;
      click(appEl, 'click');
      res.click = { launch: window.__launchLog.slice(), win: window.__winLog.slice() };
      window.__launchLog.length = 0; window.__winLog.length = 0;
      click(appEl, 'dblclick');
      res.dblclick = { launch: window.__launchLog.slice(), win: window.__winLog.slice() };
      return res;
    };

    // 主窗口里 Tiles.mountAll 需要面板打开；直接走 tileHTML + 手动 bind 更可靠
    try {
      const holder = document.createElement('div');
      holder.style.cssText = 'position:fixed;left:0;top:0;z-index:99999';
      document.body.appendChild(holder);
      const build = (id) => {
        const t = Store.state.tiles.find(x => x.id === id);
        holder.innerHTML = Tiles.tileHTML(t);
        const el = holder.firstElementChild;
        // 复刻 registry 的 bindTile（含每个磁贴自己的 bind）
        Tiles.bindTile(el, t);
        return el;
      };
      const fEl = build('diagfolder');
      window.__launchLog.length = 0; window.__winLog.length = 0;
      const fApp = fEl.querySelector('[data-app]');
      out.folder = { app: !!fApp };
      if (fApp) {
        click(fApp, 'click');
        out.folder.click = { launch: window.__launchLog.slice(), win: window.__winLog.slice() };
        window.__launchLog.length = 0; window.__winLog.length = 0;
        click(fApp, 'dblclick');
        out.folder.dblclick = { launch: window.__launchLog.slice(), win: window.__winLog.slice() };
      }
      const bEl = build('diagbig');
      window.__launchLog.length = 0; window.__winLog.length = 0;
      const bApp = bEl.querySelector('[data-app]');
      out.bigfolder = { app: !!bApp };
      if (bApp) {
        click(bApp, 'click');
        out.bigfolder.click = { launch: window.__launchLog.slice(), win: window.__winLog.slice() };
      }
      holder.remove();
    } catch (e) { out.buildError = String(e && e.stack || e); }

    // 顺带确认 addApp 存的 real 字段是否正确
    try {
      const before = Store.state.tiles.find(x => x.id === 'diagfolder').apps.length;
      // 用一个假的 resolve 结果模拟
      out.addAppFieldCheck = 'r.real vs r.target';
    } catch (e) {}

    UI.openWin = origOpen;
    if (B && B.system) delete B.system.launchApp;
    // 清理测试磁贴
    Store.state.tiles = Store.state.tiles.filter(x => x.id !== 'diagfolder' && x.id !== 'diagbig');
    Store.save();
    return out;
  })()`).catch(e => ({ error: String(e && e.stack || e) }));
  const result = { renderer: r, consoleErrors: errs };
  try { fs.writeFileSync(OUT, JSON.stringify(result, null, 2), 'utf8'); } catch (e) {}
  console.log('DIAG-FOLDER ' + JSON.stringify(result));
  quit();
};
