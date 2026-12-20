/* ============================================================
   tools/run-memprobe.js - memory probe for the real Electron app
   ------------------------------------------------------------
   Boots the REAL main process (electron/main.js) and measures:
     * per-process memory (app.getAppMetrics -> privateBytes / workingSetSize)
     * per-window JS heap (performance.memory, needs --enable-precise-memory-info)
     * IPC call counters (how many times a channel was invoked)

   Scenarios (env MEMPROBE_SCENARIO):
     idle     - control panel window only (fresh start)
     surface  - control panel + a desktop-tile-layer window (?surface=1)
     feature  - control panel + one feature popup opened through the
                normal IPC path (InfiniteDeskBridge.popup.open)

   Output: JSON written to env MEMPROBE_OUT (Electron on Windows does not
   print to stdout, so the result must go to a file).

   Usage (PowerShell):
     $env:ELECTRON_RUN_AS_NODE=''
     $env:MEMPROBE_OUT="$root\.workbuddy\mem-idle.json"
     $env:MEMPROBE_SCENARIO='idle'
     Start-Process -FilePath $ele -ArgumentList @("--user-data-dir=$env:TEMP\id-mem-x","$root\tools\run-memprobe.js") -NoNewWindow -Wait
   ============================================================ */
'use strict';

const fs = require('fs');
const path = require('path');
const { app, BrowserWindow, ipcMain } = require('electron');

const ROOT = path.resolve(__dirname, '..');
const OUT = process.env.MEMPROBE_OUT || '';
const SCENARIO = process.env.MEMPROBE_SCENARIO || 'idle';
const MODE = process.env.MEMPROBE_MODE || 'opt';   /* opt | legacy */
const IDLE = Number(process.env.MEMPROBE_IDLE || 20000);
const POPUP = process.env.MEMPROBE_POPUP || 'fm';

/* ---- count every IPC channel invocation of the real app ---- */
const counts = Object.create(null);
const origHandle = ipcMain.handle.bind(ipcMain);
ipcMain.handle = function (channel, fn) {
  return origHandle(channel, function (...args) {
    counts[channel] = (counts[channel] || 0) + 1;
    return fn.apply(this, args);
  });
};

/* precise heap numbers need this switch in every renderer */
try { app.commandLine.appendSwitch('enable-precise-memory-info'); } catch (e) { /* ignore */ }
/* expose gc() so the probe can settle the heap before reading it */
try { app.commandLine.appendSwitch('js-flags', '--expose-gc'); } catch (e) { /* ignore */ }

/* boot the real application (main process, tray, windows, ipc) */
require(path.join(ROOT, 'electron', 'main.js'));

const sleep = ms => new Promise(r => setTimeout(r, ms));

function emit(obj) {
  const text = JSON.stringify(obj, null, 1);
  try { console.log(text); } catch (e) { /* GUI subsystem: no stdout */ }
  if (OUT) {
    try { fs.writeFileSync(OUT, text, 'utf8'); } catch (e) { /* ignore */ }
  }
}

async function heapOf(w) {
  try {
    return await w.webContents.executeJavaScript(
      '(function(){var m=performance.memory;' +
      'return m?{used:m.usedJSHeapSize,total:m.totalJSHeapSize,limit:m.jsHeapSizeLimit}:null})()'
    );
  } catch (e) { return null; }
}

async function snapshotOnce(label) {
  const metrics = app.getAppMetrics();
  const procs = metrics.map(m => ({
    type: m.type,
    pid: m.pid,
    privateKB: m.memory.privateBytes,
    workingSetKB: m.memory.workingSetSize,
    peakWorkingSetKB: m.memory.peakWorkingSetSize
  }));
  const windows = [];
  for (const w of BrowserWindow.getAllWindows()) {
    if (w.isDestroyed()) continue;
    let url = '', hidden = null, heap = null, timerInfo = null;
    try { url = w.webContents.getURL(); } catch (e) { /* ignore */ }
    try { hidden = await w.webContents.executeJavaScript('document.hidden'); } catch (e) { /* ignore */ }
    /* settle the heap before reading it (needs --js-flags=--expose-gc) */
    try { await w.webContents.executeJavaScript('(function(){try{if(window.gc)window.gc();}catch(e){}return 1})()'); } catch (e) { /* ignore */ }
    heap = await heapOf(w);
    try {
      timerInfo = await w.webContents.executeJavaScript(
        '(function(){try{return {hidden:document.hidden,' +
        'hasLyricBox:!!document.querySelector("[data-tmlyr]"),' +
        'visMusic:(window.visibleTile?window.visibleTile("music"):null),' +
        'visLyr:(window.Lyrics&&window.Lyrics._visibleBoxes?window.Lyrics._visibleBoxes().length:null),' +
        'desktopDisplay:(function(){var d=document.getElementById("desktop");' +
        'return d?getComputedStyle(d).display:null})(),' +
        'tileCount:document.querySelectorAll("#tiles .tile").length,' +
        'feedOn:!!(window.WidgetFeed&&window.WidgetFeed._t),' +
        'npOn:!!(window.Player&&window.Player._npTimer),' +
        'paintOn:!!(window.Player&&window.Player._timer),' +
        'lyrOn:!!(window.Lyrics&&window.Lyrics._tick),' +
        'lyrSup:!!(window.Lyrics&&window.Lyrics._sup)};}catch(e){return null}})()'
      );
    } catch (e) { /* ignore */ }
    windows.push({ url, hidden, heap, timerInfo });
  }
  return {
    label,
    at: Date.now(),
    scenario: SCENARIO,
    totalPrivateKB: procs.reduce((s, p) => s + (p.privateKB || 0), 0),
    totalWorkingSetKB: procs.reduce((s, p) => s + (p.workingSetKB || 0), 0),
    processes: procs,
    windows,
    ipc: counts
  };
}

/* three samples, keep the one with the smallest total private bytes:
   that is the most settled state and the fairest number to compare. */
async function snapshot(label) {
  let best = null;
  for (let i = 0; i < 3; i++) {
    const s = await snapshotOnce(label);
    if (!best || s.totalPrivateKB < best.totalPrivateKB) best = s;
    if (i < 2) await new Promise(r => setTimeout(r, 1500));
  }
  return best;
}

function controlPanel() {
  const all = BrowserWindow.getAllWindows();
  for (const w of all) {
    if (w.isDestroyed()) continue;
    let url = '';
    try { url = w.webContents.getURL(); } catch (e) { /* ignore */ }
    if (!/popup=|surface=|wallplayer=/.test(url)) return w;
  }
  return all[0] || null;
}

async function waitForWindow(timeout) {
  const deadline = Date.now() + timeout;
  while (Date.now() < deadline) {
    const w = controlPanel();
    if (w && !w.webContents.isLoading()) return w;
    await sleep(250);
  }
  return controlPanel();
}

/* the app opens its own desktop layer window when tiles are marked desk=true */

/* restore the OLD timer set inside the running app (legacy profile).
   The optimized build only starts these when they are really needed;
   re-enabling them here reproduces the behaviour of the previous code
   inside the very same binary, so before/after numbers are comparable. */
const LEGACY_RESTORE =
  '(function(){try{if(window.WidgetFeed&&window.WidgetFeed.start)window.WidgetFeed.start(30000);}catch(e){}' +
  'try{if(window.Player&&window.Player.startNowPlaying)window.Player.startNowPlaying();}catch(e){}' +
  'try{if(window.Lyrics&&window.Lyrics.start)window.Lyrics.start();}catch(e){}' +
  'try{if(window.Clock&&window.Clock.tick)setInterval(window.Clock.tick,15000);}catch(e){}' +
  'try{if(window.Tiles){if(window.Tiles._realMountAll){window.Tiles._realMountAll.call(window.Tiles);}' +
  'else{window.Tiles.mountAll();}}}catch(e){}' +
  'return true})()';

async function restoreLegacy() {
  for (const w of BrowserWindow.getAllWindows()) {
    if (w.isDestroyed()) continue;
    try { await w.webContents.executeJavaScript(LEGACY_RESTORE); } catch (e) { /* ignore */ }
  }
}

app.whenReady().then(async () => {
  const result = { scenario: SCENARIO, popup: POPUP, mode: MODE, phases: [] };
  try {
    const panel = await waitForWindow(20000);
    if (!panel) {
      emit({ error: 'no-window' });
      app.exit(3);
      return;
    }
    if (SCENARIO === 'surface') {
      /* a real desktop layer shows the tiles the user put on the desktop:
         mark every tile desk=true and let the app open its own desktop
         layer window (surface:auto) - no extra window from the probe. */
      try {
        await panel.webContents.executeJavaScript(
          '(function(){try{(Store.state.tiles||[]).forEach(function(t){t.desk=true;});' +
          'Store.save();window.InfiniteDeskBridge.surface.auto(true);return true}catch(e){return false}})()'
        );
      } catch (e) { /* ignore */ }
      await sleep(8000);
    }
    if (SCENARIO === 'feature') {
      /* open the feature window the way a user does: through the bridge IPC */
      await sleep(Math.max(3000, Math.floor(IDLE / 2)));
      try {
        await panel.webContents.executeJavaScript(
          '(function(){try{window.InfiniteDeskBridge.popup.open({type:' + JSON.stringify(POPUP) +
          '});return true}catch(e){return false}})()'
        );
      } catch (e) { /* ignore */ }
      await sleep(2000);
    }
    if (MODE === 'legacy') {
      await restoreLegacy();
      await sleep(1500);
    }
    await sleep(IDLE);
    result.phases.push(await snapshot('measured'));

    /* behaviour check: the Windows widget board must still work when the
       user switches it on (feed timers + now playing polling come back). */
    if (process.env.MEMPROBE_VERIFY === '1') {
      const before = counts['widgetBoard:data'] || 0;
      try {
        await panel.webContents.executeJavaScript(
          '(function(){try{window.InfiniteDeskBridge.widgetBoard.start(["clock","music"]);' +
          'window.WidgetFeed.push(["clock","music"]);return true}catch(e){return false}})()'
        );
      } catch (e) { /* ignore */ }
      await sleep(6000);
      let feed = null, np = null;
      try {
        const st = await panel.webContents.executeJavaScript(
          '(function(){try{return {feedOn:!!(window.WidgetFeed&&window.WidgetFeed._t),' +
          'npOn:!!(window.Player&&window.Player._npTimer),' +
          'started:!!(window.WidgetFeed&&window.WidgetFeed._started)}}catch(e){return null}})()'
        );
        feed = st && st.feedOn; np = st && st.npOn;
      } catch (e) { /* ignore */ }
      result.widgetBoardCheck = {
        feedTimersStarted: feed,
        nowPlayingPolling: np,
        dataPushes: (counts['widgetBoard:data'] || 0) - before
      };
    }
    emit(result);
  } catch (err) {
    emit({ error: String((err && err.stack) || err) });
    app.exit(4);
    return;
  }
  app.exit(0);
}).catch(err => {
  emit({ error: String((err && err.stack) || err) });
  app.exit(5);
});
