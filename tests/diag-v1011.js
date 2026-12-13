/* ============================================================
   tests/diag-v1011.js — v1.0.11 批次取证（第七批反馈）
   ------------------------------------------------------------
   一次跑完这些问题的运行时证据：
     A. 文件夹 / 展板：添加的应用点不开
     B. 音乐磁贴：歌词 / 播放控制 / 进度
     C. 任务栏：当前真实材质状态
     D. 付费提示 / 不联网提示 的位置
   结果写 .workbuddy/diag-v1011.json
   ============================================================ */
module.exports = async function (win, app, quit) {
  const fs = require('fs');
  const path = require('path');
  const out = { steps: [] };
  const say = (...a) => console.log('D ' + a.join(' '));
  const sleep = ms => new Promise(r => setTimeout(r, ms));

  try {
    /* ---------- A. 文件夹 / 展板：应用能不能启动 ---------- */
    const a1 = await win.webContents.executeJavaScript(`(async () => {
      const sleep = ms => new Promise(r => setTimeout(r, ms));
      const o = { bridge: {}, add: {}, click: {} };
      const B = window.InfiniteDeskBridge;
      o.bridge.hasLaunchApp = !!(B && B.system && typeof B.system.launchApp === 'function');
      o.bridge.hasAppList = !!(B && B.system && typeof B.system.appList === 'function');
      o.bridge.hasResolve = !!(B && B.system && typeof B.system.resolve === 'function');

      /* 拿一个真实存在的本机应用当样本 */
      let sample = null;
      try {
        const r = await B.system.appList();
        const apps = (r && r.apps) || [];
        sample = apps.find(a => /\\.exe$/i.test(a.target || '')) || apps[0] || null;
      } catch (e) { o.appListErr = String(e && e.message || e); }
      o.sample = sample;
      if (!sample) return o;

      /* 挑两个磁贴：folder 与 bigfolder */
      for (const type of ['folder', 'bigfolder']) {
        const t = (Store.state.tiles || []).find(x => x.type === type);
        if (!t) { o.add[type] = { err: 'no tile of type ' + type }; continue; }
        /* 先清掉已有的应用条目，保证可复现 */
        t.apps = [];
        Store.save();
        const ok = await Folder.addApp(t.id, { name: sample.name, target: sample.target });
        const saved = (Store.state.tiles.find(x => x.id === t.id) || {}).apps || [];
        o.add[type] = { tileId: t.id, addOk: ok, count: saved.length, entry: saved[0] || null };

        Tiles.refreshTile(t.id);
        await sleep(500);
        const el = document.querySelector('.tile[data-id="' + t.id + '"]');
        const item = el ? el.querySelector('[data-app]') : null;
        o.click[type] = {
          tileFound: !!el,
          appItemFound: !!item,
          appItemTag: item ? item.tagName + '.' + item.className : null,
          itemRect: item ? (r => ({ w: Math.round(r.width), h: Math.round(r.height) }))(item.getBoundingClientRect()) : null
        };
        if (!item) continue;

        /* 真的点一下，看处理器有没有跑起来 */
        const toasts = [];
        const origToast = window.toast;
        try {
          item.click();
          await sleep(3500);
        } catch (e) { o.click[type].clickErr = String(e && e.message || e); }
        /* 直接再试一次 launch，看返回什么 */
        try {
          const r = await Folder.launch({ name: sample.name, target: sample.target, real: (saved[0] || {}).real });
          o.click[type].launchResult = r;
        } catch (e) { o.click[type].launchErr = String(e && e.message || e); }
        /* 直接调桥看原生返回 */
        try {
          const r = await B.system.launchApp(sample.target);
          o.click[type].bridgeLaunch = r;
        } catch (e) { o.click[type].bridgeLaunchErr = String(e && e.message || e); }
      }
      return o;
    })()`, true);
    out.steps.push({ name: 'A-app-launch', info: a1 });
    say('A ' + JSON.stringify(a1 && a1.click));

    /* ---------- B. 音乐：会话 / 控制 / 歌词 ---------- */
    const b1 = await win.webContents.executeJavaScript(`(async () => {
      const sleep = ms => new Promise(r => setTimeout(r, ms));
      const o = {};
      const B = window.InfiniteDeskBridge;
      o.bridge = {
        nowPlaying: !!(B && B.system && typeof B.system.nowPlaying === 'function'),
        mediaCmd: !!(B && B.system && typeof B.system.mediaCmd === 'function')
      };
      try {
        const r = await B.system.nowPlaying();
        o.nowPlaying = r;
      } catch (e) { o.nowPlayingErr = String(e && e.message || e); }

      /* 磁贴上的实际显示 */
      const mt = (Store.state.tiles || []).find(x => x.type === 'music');
      const el = mt ? document.querySelector('.tile[data-id="' + mt.id + '"]') : null;
      o.tile = el ? {
        song: (el.querySelector('[data-tmsong]') || {}).textContent,
        artist: (el.querySelector('[data-tmartist]') || {}).textContent,
        live: (el.querySelector('[data-tmlive]') || {}).textContent,
        lyricsState: (el.querySelector('[data-tmlyr]') || {}).getAttribute ? el.querySelector('[data-tmlyr]').getAttribute('data-state') : null,
        lyricsText: (el.querySelector('[data-tmlyr]') || {}).textContent,
        cur: (el.querySelector('[data-tcur]') || {}).textContent,
        dur: (el.querySelector('[data-tdur]') || {}).textContent,
        ctrlButtons: Array.from(el.querySelectorAll('[data-act]')).map(b => b.dataset.act)
      } : null;

      /* Player 内部状态 */
      o.player = window.Player ? {
        now: Player.now,
        track: Player.currentTrack ? Player.currentTrack() : null,
        pos: Player.pos ? Player.pos() : null,
        duration: Player.duration
      } : null;

      /* 歌词模块状态 */
      o.lyrics = window.Lyrics ? {
        has: typeof Lyrics.resolve === 'function',
        lines: (Lyrics.lines || (Lyrics._lines) || null)
      } : null;

      /* 真的下发一次控制命令（会真的暂停音乐 —— 这正是要验的） */
      try {
        const r = await B.system.mediaCmd('playpause');
        o.mediaCmdResult = r;
      } catch (e) { o.mediaCmdErr = String(e && e.message || e); }
      await sleep(800);
      try {
        const r2 = await B.system.nowPlaying();
        o.afterPlaypause = { status: r2 && r2.status, source: r2 && r2.source, song: r2 && r2.song };
      } catch (e) { /* 忽略 */ }
      return o;
    })()`, true);
    out.steps.push({ name: 'B-music', info: b1 });
    say('B ' + JSON.stringify(b1 && b1.nowPlaying));

    /* ---------- C. 任务栏：真实状态 ---------- */
    const c1 = await win.webContents.executeJavaScript(`(async () => {
      const B = window.InfiniteDeskBridge;
      const o = {};
      try { o.state = await B.surface.state(); } catch (e) { o.stateErr = String(e && e.message || e); }
      try { o.taskbar = await B.system.taskbarState ? await B.system.taskbarState() : null; } catch (e) { o.tbErr = String(e && e.message || e); }
      o.settings = JSON.parse(JSON.stringify((Store.state.settings || {})));
      return o;
    })()`, true);
    out.steps.push({ name: 'C-taskbar', info: c1 });
    say('C ' + JSON.stringify(c1 && c1.settings && {
      taskbarStyle: c1.settings.taskbarStyle, taskbarAlpha: c1.settings.taskbarAlpha,
      taskbarTint: c1.settings.taskbarTint, autoHide: c1.settings.taskbarAutoHide
    }));

    /* ---------- D. 付费 / 不联网 文案位置 ---------- */
    const d1 = await win.webContents.executeJavaScript(`(() => {
      const html = document.documentElement.outerHTML;
      const o = {};
      const hit = [];
      const walk = (node, path) => {
        if (node.nodeType === 3) {
          const t = node.nodeValue || '';
          if (/付费|不联网|仅.*联网|Microsoft Store/.test(t)) hit.push({ path, text: t.trim().slice(0, 120) });
          return;
        }
        if (node.nodeType !== 1) return;
        for (const c of node.childNodes) walk(c, path + '/' + (node.tagName || '?') + (node.id ? '#' + node.id : ''));
      };
      walk(document.body, '');
      o.hits = hit;
      o.setFoot = (document.querySelector('.set-nav-foot') || {}).textContent || '';
      return o;
    })()`, true);
    out.steps.push({ name: 'D-text', info: d1 });
    say('D ' + JSON.stringify(d1 && d1.hits));

  } catch (e) {
    out.error = String(e && e.stack || e);
    say('FAIL ' + out.error);
  }

  try { fs.writeFileSync(path.join(__dirname, '..', '.workbuddy', 'diag-v1011.json'), JSON.stringify(out, null, 1), 'utf8'); }
  catch (e) { /* 忽略 */ }
  quit();
};
