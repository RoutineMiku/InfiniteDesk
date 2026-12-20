/* tools/run-startup-probe.js -- 启动耗时与首屏内存探针（v1.0.22）
   用法：清掉 ELECTRON_RUN_AS_NODE 后以 Electron 主进程入口运行本文件
   （electron.exe --user-data-dir=<临时目录> tools/run-startup-probe.js），
   设 STARTUP_OUT=<json 路径> 把结果写文件（STARTUP_WAIT 可调等待毫秒，默认 4500）。
   读取 app.js 里的 performance.mark('id:bootStart' / 'id:bootEnd') 与导航计时，
   输出 whenReady / readyToShow / domReady / didFinishLoad、渲染层 dcl/load、
   boot 阶段标记、#tiles 磁贴数、磁贴画廊卡片数与各进程私有内存（KB）。 */
'use strict';
const fs = require('fs');
const path = require('path');
const { app } = require('electron');

const OUT = process.env.STARTUP_OUT || '';
const T0 = Date.now();
const marks = {};
const rec = (k, t) => { if (!(k in marks)) marks[k] = Math.round((t == null ? Date.now() : t) - T0); };

const origWhenReady = app.whenReady.bind(app);
app.whenReady = function () {
  const p = origWhenReady();
  p.then(() => rec('whenReady'));
  return p;
};

app.on('browser-window-created', (_e, w) => {
  const id = marks.__n = (marks.__n || 0) + 1;
  rec('win' + id);
  w.once('ready-to-show', () => rec('win' + id + ':readyToShow'));
  w.webContents.once('dom-ready', () => rec('win' + id + ':domReady'));
  w.webContents.once('did-finish-load', () => rec('win' + id + ':didFinishLoad'));
});

require(path.join(__dirname, '..', 'electron', 'main.js'));

const sleep = ms => new Promise(r => setTimeout(r, ms));

app.whenReady().then(async () => {
  await sleep(Number(process.env.STARTUP_WAIT || 4500));
  const res = { marks, at: Date.now() - T0, windows: [] };
  try {
    const { BrowserWindow } = require('electron');
    const metrics = app.getAppMetrics();
    const tabs = metrics.filter(m => m.type === 'Tab');
    res.tabsKB = tabs.map(m => Math.round(m.memory.privateBytes / 1024));
    res.totalPrivateMB = +(metrics.reduce((s, m) => s + (m.memory.privateBytes || 0), 0) / 1024).toFixed(1);
    for (const w of BrowserWindow.getAllWindows()) {
      if (w.isDestroyed()) continue;
      let info = {};
      try {
        info = await w.webContents.executeJavaScript(`(() => {
          const nav = performance.getEntriesByType('navigation')[0] || {};
          const t = document.querySelectorAll('#tiles .tile').length;
          const mk = n => { const e = performance.getEntriesByName('id:'+n)[0]; return e ? Math.round(e.startTime) : null; };
          const allMarks = {}; performance.getEntriesByType('mark').forEach(m => { if (m.name.indexOf('id:') === 0) allMarks[m.name.slice(3)] = Math.round(m.startTime); });
          return {
            url: location.search,
            dcl: Math.round(nav.domContentLoadedEventEnd || 0),
            load: Math.round(nav.loadEventEnd || 0),
            tiles: t,
            gallery: document.querySelectorAll('#tileGallery .tg-card').length,
            marks: allMarks,
            tileTimers: !!(window.Player && window.Player._npTimer),
            heap: performance.memory ? Math.round(performance.memory.usedJSHeapSize / 1048576 * 10) / 10 : null
          };
        })()`);
      } catch (e) { info = { err: String(e) }; }
      res.windows.push(info);
    }
  } catch (e) { res.err = String(e); }
  if (OUT) { try { fs.writeFileSync(OUT, JSON.stringify(res, null, 1)); } catch (e) { /* ignore */ } }
  try { console.log(JSON.stringify(res)); } catch (e) { /* ignore */ }
  app.exit(0);
});
