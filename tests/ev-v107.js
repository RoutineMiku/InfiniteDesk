/* ============================================================
   tests/ev-v107.js — v1.0.7 真机取证：六项修复各来一张实拍
   ------------------------------------------------------------
   走真实桌面磁贴层（surface=1 那个窗口），不是控制面板里的预览。
   每张图对应用户反馈的一条：
     10-desktop.png    真实 Windows 桌面（整屏）
     11-layer.png      桌面磁贴层自己的画面
     12-tilepop.png    ① 音乐磁贴设置面板（音源标签横排）
     13-note.png       ④ 便签多条
     14-bigfolder.png  ③ 文件夹展板右键菜单
     15-weather.png    ⑥ 天气城市「深圳市」
     16-toolbox.png    ⑤ 实用工具箱独立窗口（无重复控制组）
   结果写 .workbuddy/shots/v107/ev-v107.json
   ============================================================ */
module.exports = async function (win, app, quit) {
  const fs = require('fs');
  const path = require('path');
  const { BrowserWindow, desktopCapturer } = require('electron');

  const OUT = path.join(__dirname, '..', '.workbuddy', 'shots', 'v107');
  fs.mkdirSync(OUT, { recursive: true });
  const out = { steps: [], rects: {} };
  const say = (...a) => console.log('EV ' + a.join(' '));
  const sleep = ms => new Promise(r => setTimeout(r, ms));

  const surfWin = () => BrowserWindow.getAllWindows().find(w => {
    try { return /surface=1/.test(w.webContents.getURL()); } catch (e) { return false; }
  });

  /** 等桌面层窗口真的出来（pin 是 PowerShell 干的，要几秒） */
  const waitSurf = async (ms = 25000) => {
    const t0 = Date.now();
    while (Date.now() - t0 < ms) {
      const s = surfWin();
      if (s) { await sleep(1200); return s; }
      await sleep(500);
    }
    return null;
  };

  const save = (name, img) => {
    const p = path.join(OUT, name);
    fs.writeFileSync(p, img.toPNG());
    return { file: p, size: img.getSize() };
  };

  /** 桌面层窗口的画面（透明底，磁贴在上面） */
  const shotLayer = async (name) => {
    const s = surfWin();
    if (!s) return { error: 'no surface window' };
    try { return save(name, await s.webContents.capturePage()); }
    catch (e) { return { error: String(e && e.message || e) }; }
  };

  /** 整屏（真实 Windows 桌面） */
  const shotScreen = async (name) => {
    try {
      const srcs = await desktopCapturer.getSources({
        types: ['screen'], thumbnailSize: { width: 1920, height: 1080 }
      });
      if (!srcs || !srcs.length) return { error: 'no screen source' };
      return save(name, srcs[0].thumbnail);
    } catch (e) { return { error: String(e && e.message || e) }; }
  };

  /** 在桌面层里执行一段脚本 */
  const inLayer = async (js) => {
    const s = surfWin();
    if (!s) return { error: 'no surface window' };
    try { return await s.webContents.executeJavaScript(js, true); }
    catch (e) { return { error: String(e && e.message || e) }; }
  };

  try {
    /* ---------- 0. 摆好现场 ---------- */
    out.setup = await win.webContents.executeJavaScript(`(() => {
      try {
      Store.state.settings.onboarded = true;
      Store.state.settings.mode = 'desktop';
      const want = {
        weather:   { px: 60,  py: 70 },
        music:     { px: 350, py: 70 },
        note:      { px: 640, py: 70 },
        bigfolder: { px: 60,  py: 380 },
        toolbox:   { px: 350, py: 380 }
      };
      (Store.state.tiles || []).forEach(t => {
        const w = want[t.type];
        if (!w) { t.desk = false; return; }
        t.desk = true; t.w = 2; t.h = 2;
        t.px = w.px; t.py = w.py;
        t.col = 0; t.row = 0;
      });
      /* 便签先塞两条，等会再加一条，验证「多条」 */
      Store.state.notes = [
        { id: 'nt_1', text: '周末把下载文件夹整理一下', at: 0 },
        { id: 'nt_2', text: '任务栏材质切到 clear 档', at: 0 }
      ];
      Store.save();
      /* 桌面磁贴层是「有 desk:true 的磁贴就自动开」的 —— 这里手动叫一次 */
      let sync = 'none';
      try {
        if (window.Surface && Surface.syncAuto) { Surface.syncAuto(); sync = 'syncAuto'; }
        else if (window.Surface && Surface.set) { Surface.set(true); sync = 'set'; }
      } catch (e) { sync = 'err:' + String(e && e.message || e); }
      return { tiles: (Store.state.tiles || []).length, desk: (Store.state.tiles || []).filter(t => t.desk === true).map(t => t.type), sync };
      } catch (e) { return { err: String(e && e.stack || e) }; }
    })()`, true);
    say('setup ' + JSON.stringify(out.setup));

    /* 桌面层窗口起来 + 同步重画 */
    const surf = await waitSurf();
    out.surfFound = !!surf;
    await sleep(2500);
    out.layerReady = await inLayer(`(() => {
      const list = [...document.querySelectorAll('#tiles .tile')].map(e => {
        const b = e.getBoundingClientRect();
        return { id: e.dataset.id, type: e.dataset.type, x: Math.round(b.left), y: Math.round(b.top), w: Math.round(b.width), h: Math.round(b.height) };
      });
      return { url: location.search, bodyClass: document.body.className, tiles: list };
    })()`);
    say('layer ' + JSON.stringify(out.layerReady));

    /* ---------- 1. 整屏 + 桌面层 ---------- */
    win.hide();
    await sleep(1500);
    out.steps.push({ name: 'desktop', res: await shotScreen('10-desktop.png') });
    win.show();
    await sleep(800);
    out.steps.push({ name: 'layer', res: await shotLayer('11-layer.png') });

    /* ---------- 2. ① 音乐磁贴设置面板（排版） ---------- */
    const r2 = await inLayer(`(async () => {
      const sleep = ms => new Promise(r => setTimeout(r, ms));
      const mt = Store.state.tiles.find(x => x.type === 'music');
      const el = document.querySelector('#tiles .tile[data-id="' + mt.id + '"]');
      if (!el) return { error: 'no music tile' };
      el.querySelector('[data-dot]').click();
      await sleep(700);
      const pop = document.getElementById('tilepop');
      if (!pop) return { error: 'no tilepop' };
      const b = pop.getBoundingClientRect();
      const rows = [...pop.querySelectorAll('.tp-row')].map(rw => {
        const lab = rw.querySelector('.tp-label');
        return {
          label: lab ? (lab.querySelector('b') || {}).textContent : '',
          labelW: lab ? Math.round(lab.getBoundingClientRect().width) : null,
          labelH: lab ? Math.round(lab.getBoundingClientRect().height) : null
        };
      });
      return {
        popW: Math.round(b.width),
        rect: { x: Math.round(b.left) - 12, y: Math.round(b.top) - 12, w: Math.round(b.width) + 24, h: Math.round(b.height) + 24 },
        rows
      };
    })()`);
    out.rects.tilepop = r2 && r2.rect;
    out.steps.push({ name: 'tilepop', info: r2, res: await shotLayer('12-tilepop.png') });
    say('tilepop ' + JSON.stringify(r2 && r2.rows));

    /* 顺手看看正在播放 */
    out.nowPlaying = await inLayer(`(async () => {
      const sleep = ms => new Promise(r => setTimeout(r, ms));
      if (window.Player && Player.startNowPlaying) Player.startNowPlaying();
      await sleep(5000);
      const mt = Store.state.tiles.find(x => x.type === 'music');
      const el = document.querySelector('#tiles .tile[data-id="' + mt.id + '"]');
      if (window.Tiles) Tiles.refreshTile(mt.id);
      await sleep(700);
      const b = el.getBoundingClientRect();
      return {
        track: window.Player ? Player.currentTrack() : null,
        song: (el.querySelector('[data-tmsong]') || {}).textContent,
        artist: (el.querySelector('[data-tmartist]') || {}).textContent,
        live: (el.querySelector('[data-tmlive]') || {}).textContent,
        rect: { x: Math.round(b.left) - 6, y: Math.round(b.top) - 6, w: Math.round(b.width) + 12, h: Math.round(b.height) + 12 }
      };
    })()`);
    out.rects.music = out.nowPlaying && out.nowPlaying.rect;
    out.steps.push({ name: 'nowplaying', info: out.nowPlaying, res: await shotLayer('13-music.png') });
    say('nowPlaying ' + JSON.stringify(out.nowPlaying && out.nowPlaying.track));

    /* 收起面板 */
    await inLayer(`(() => { if (window.TileMenu) TileMenu.close(); return true; })()`);
    await sleep(400);

    /* ---------- 3. ④ 便签多条 ---------- */
    const r3 = await inLayer(`(async () => {
      const sleep = ms => new Promise(r => setTimeout(r, ms));
      const nt = Store.state.tiles.find(x => x.type === 'note');
      Store.addNote('把展板的磁贴也整理一下');
      if (window.Tiles) Tiles.refreshTile(nt.id);
      await sleep(600);
      const el = document.querySelector('#tiles .tile[data-id="' + nt.id + '"]');
      if (!el) return { error: 'no note tile' };
      const b = el.getBoundingClientRect();
      return {
        notes: Store.notes().length,
        rows: el.querySelectorAll('.note-row').length,
        hasAdd: !!el.querySelector('[data-nadd]'),
        rect: { x: Math.round(b.left) - 6, y: Math.round(b.top) - 6, w: Math.round(b.width) + 12, h: Math.round(b.height) + 12 }
      };
    })()`);
    out.rects.note = r3 && r3.rect;
    out.steps.push({ name: 'note', info: r3, res: await shotLayer('14-note.png') });
    say('note ' + JSON.stringify(r3));

    /* ---------- 4. ③ 文件夹展板右键菜单 ---------- */
    const r4 = await inLayer(`(async () => {
      const sleep = ms => new Promise(r => setTimeout(r, ms));
      const bt = Store.state.tiles.find(x => x.type === 'bigfolder');
      const el = document.querySelector('#tiles .tile[data-id="' + bt.id + '"]');
      if (!el) return { error: 'no bigfolder tile' };
      const items = el.querySelectorAll('.bf-item');
      if (!items.length) return { error: 'no bf-item' };
      items[0].dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 1200, clientY: 300 }));
      await sleep(700);
      const cm = document.getElementById('ctxmenu');
      if (!cm) return { error: 'no ctxmenu' };
      const b = cm.getBoundingClientRect();
      return {
        open: cm.classList.contains('open'),
        itemCount: cm.querySelectorAll('.ctx-item').length,
        labels: [...cm.querySelectorAll('.ctx-item')].map(x => x.textContent.trim()).slice(0, 8),
        rect: { x: Math.round(b.left) - 8, y: Math.round(b.top) - 8, w: Math.round(b.width) + 16, h: Math.round(b.height) + 16 }
      };
    })()`);
    out.rects.bigfolder = r4 && r4.rect;
    out.steps.push({ name: 'bigfolder', info: r4, res: await shotLayer('15-bigfolder-ctx.png') });
    say('bigfolder ' + JSON.stringify(r4));

    /* ---------- 5. ⑥ 天气城市 ---------- */
    const r5 = await inLayer(`(async () => {
      const sleep = ms => new Promise(r => setTimeout(r, ms));
      const wt = Store.state.tiles.find(x => x.type === 'weather');
      if (window.Weather && Weather.refresh) await Weather.refresh();
      if (window.Tiles) Tiles.refreshTile(wt.id);
      await sleep(600);
      const el = document.querySelector('#tiles .tile[data-id="' + wt.id + '"]');
      if (!el) return { error: 'no weather tile' };
      const b = el.getBoundingClientRect();
      return {
        city: window.Weather ? Weather.state.city : null,
        source: window.Weather ? Weather.state.source : null,
        temp: window.Weather ? Weather.state.temp : null,
        text: el.textContent.replace(/\\s+/g, ' ').trim().slice(0, 60),
        rect: { x: Math.round(b.left) - 6, y: Math.round(b.top) - 6, w: Math.round(b.width) + 12, h: Math.round(b.height) + 12 }
      };
    })()`);
    out.rects.weather = r5 && r5.rect;
    out.steps.push({ name: 'weather', info: r5, res: await shotLayer('16-weather.png') });
    say('weather ' + JSON.stringify(r5));

    /* ---------- 6. ⑤ 实用工具箱独立窗口 ---------- */
    await inLayer(`(() => { const c = document.getElementById('ctxmenu'); if (c) c.classList.remove('open'); return true; })()`);
    await sleep(300);
    const r6 = await inLayer(`(() => {
      const B = window.InfiniteDeskBridge;
      if (!B || !B.popup || !B.popup.open) return { error: 'no popup bridge' };
      B.popup.open({ type: 'tools', tool: 'b64' });
      return { opened: true };
    })()`);
    say('popup ' + JSON.stringify(r6));
    await sleep(4500);
    const pw = BrowserWindow.getAllWindows().find(w => {
      try { return /popup=tools/.test(w.webContents.getURL()); } catch (e) { return false; }
    });
    if (pw) {
      const pinfo = await pw.webContents.executeJavaScript(`(() => {
        const c = document.querySelector('.win-ctrl');
        return {
          bodyClass: document.body.className,
          htmlClass: document.documentElement.className,
          winCtlExists: !!c,
          winCtlDisplay: c ? getComputedStyle(c).display : null,
          title: document.title
        };
      })()`, true);
      out.popup = pinfo;
      try {
        const img = await pw.webContents.capturePage();
        out.steps.push({ name: 'toolbox-popup', info: pinfo, res: save('17-toolbox-popup.png', img) });
      } catch (e) {
        out.steps.push({ name: 'toolbox-popup', info: pinfo, res: { error: String(e && e.message || e) } });
      }
    } else {
      out.steps.push({ name: 'toolbox-popup', res: { error: 'popup window not found' } });
    }
    say('popupInfo ' + JSON.stringify(out.popup));

    /* ---------- 7. 工具箱磁贴本体点了会不会开独立窗口 ---------- */
    out.toolboxTile = await inLayer(`(async () => {
      const sleep = ms => new Promise(r => setTimeout(r, ms));
      const tt = Store.state.tiles.find(x => x.type === 'toolbox');
      const el = document.querySelector('#tiles .tile[data-id="' + tt.id + '"]');
      if (!el) return { error: 'no toolbox tile' };
      const before = 0;
      el.click();
      await sleep(2500);
      return { clicked: true, buttons: el.querySelectorAll('[data-tool-open]').length };
    })()`);

    /* ---------- 8. 真实 Windows 桌面实拍 ---------- */
    /* 把别的窗口都最小化，只留 InfiniteDesk 的桌面磁贴层，然后整屏截图。 */
    const deskShot = async (name) => {
      const { execFile } = require('child_process');
      const p = path.join(OUT, name);
      try {
        await new Promise((res, rej) => {
          execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass',
            '-File', path.join(__dirname, 'desk-shot.ps1'), '-Out', p, '-KeepPid', String(process.pid)],
            { windowsHide: true, timeout: 60000 }, (e, so) => (e ? rej(e) : res(so)));
        });
        return { file: p, ok: true };
      } catch (e) { return { error: String(e && e.message || e) }; }
    };

    if (pw && !pw.isDestroyed()) { try { pw.close(); } catch (e) { /* 忽略 */ } }
    await sleep(1200);

    /* 8a. 桌面磁贴 + 打开的设置面板（排版那条） */
    await inLayer(`(async () => {
      const sleep = ms => new Promise(r => setTimeout(r, ms));
      const mt = Store.state.tiles.find(x => x.type === 'music');
      const el = document.querySelector('#tiles .tile[data-id="' + mt.id + '"]');
      el.querySelector('[data-dot]').click();
      await sleep(900);
      return true;
    })()`);
    win.hide();
    await sleep(1500);
    out.steps.push({ name: 'desk-tilepop', res: await deskShot('18-desktop-tilepop.png') });
    await inLayer(`(() => { if (window.TileMenu) TileMenu.close(); return true; })()`);
    await sleep(700);

    /* 8b. 干净的桌面磁贴全景 */
    out.steps.push({ name: 'desk-tiles', res: await deskShot('19-desktop-tiles.png') });
    win.show();
    await sleep(900);
    say('desktop shots done');

  } catch (e) {
    out.error = String(e && e.stack || e);
    say('FAIL ' + out.error);
  }

  try { fs.writeFileSync(path.join(OUT, 'ev-v107.json'), JSON.stringify(out, null, 1), 'utf8'); }
  catch (e) { /* 忽略 */ }
  quit();
};
