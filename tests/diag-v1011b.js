/* ============================================================
   tests/diag-v1011b.js — v1.0.11 改动的运行时取证（第二批）
   ------------------------------------------------------------
   验证这些点在真实 DOM / 真实桥接里生效：
     E. 磁贴交互：.tile-move 存在且位置在底部中间，.tile-grip 在右下角
     F. 文件夹磁贴 cover 视图是否渲染应用条目
     G. 此电脑磁贴 both 模式（磁盘 + 常用目录）与磁盘逐项可点
     H. 音乐磁贴：歌词空态按钮 / 播放控制按钮不再灰掉
     I. 文件管理器侧栏合并开关
     J. 设置页：TranslucentTB 按钮 + 付费/不联网文案已消失
   结果写 .workbuddy/diag-v1011b.json
   ============================================================ */
module.exports = async function (win, app, quit) {
  const fs = require('fs');
  const path = require('path');
  const out = { steps: [] };
  const say = (...a) => console.log('D ' + a.join(' '));
  const sleep = ms => new Promise(r => setTimeout(r, ms));

  try {
    const r = await win.webContents.executeJavaScript(`(async () => {
      const sleep = ms => new Promise(r => setTimeout(r, ms));
      const o = {};

      /* ---------- E. 磁贴交互三件套 ---------- */
      /* 挑一个「真正可见」的磁贴：document 里的第一个 .tile 可能是流式布局 / 库预览，
         它们按 CSS 规则隐藏了 .tile-move（display:none → rect 全 0）。 */
      const allTiles = Array.from(document.querySelectorAll('.tile'));
      const visible = t => { const r = t.getBoundingClientRect(); return r.width > 10 && r.height > 10 && getComputedStyle(t).display !== 'none'; };
      const tile = allTiles.find(t => visible(t) && !t.classList.contains('flow') && t.querySelector('.tile-move')) || allTiles.find(visible);
      o.tileInteract = {
        tileCountAll: allTiles.length,
        tileFound: !!tile,
        tileCls: tile ? tile.className : null,
        hasMove: !!(tile && tile.querySelector('.tile-move')),
        hasGrip: !!(tile && tile.querySelector('.tile-grip')),
        hasDot: !!(tile && tile.querySelector('.tile-dot')),
        moveRect: null, gripRect: null, cursor: null
      };
      if (tile) {
        const mv = tile.querySelector('.tile-move');
        const gr = tile.querySelector('.tile-grip');
        const tb = tile.getBoundingClientRect();
        if (mv) {
          const m = mv.getBoundingClientRect();
          o.tileInteract.moveRect = {
            w: Math.round(m.width), h: Math.round(m.height),
            dxFromCenter: Math.round((m.left + m.width / 2) - (tb.left + tb.width / 2)),
            nearBottom: (tb.bottom - m.bottom) < 30
          };
        }
        if (gr) {
          const g = gr.getBoundingClientRect();
          o.tileInteract.gripRect = {
            dxFromRight: Math.round((tb.right - g.right)),
            dyFromBottom: Math.round((tb.bottom - g.bottom))
          };
        }
        o.tileInteract.cursor = getComputedStyle(tile).cursor;
      }
      /* 磁贴总数 */
      o.tileCount = document.querySelectorAll('.tile').length;

      /* ---------- F. 文件夹磁贴 cover 视图应用条目 ---------- */
      const ft = (Store.state.tiles || []).find(x => x.type === 'folder');
      o.folderCover = { tileFound: !!ft };
      if (ft) {
        try {
          let sample = null;
          try {
            const lr = await InfiniteDeskBridge.system.appList();
            const apps = (lr && lr.apps) || [];
            sample = apps.find(a => /\\.exe$/i.test(a.target || '')) || apps[0] || null;
          } catch (e) { o.folderCover.appListErr = String(e && e.message || e); }
          o.folderCover.sample = sample ? { name: sample.name, target: sample.target } : null;
          ft.apps = [];
          Store.save();
          if (sample) await Folder.addApp(ft.id, { name: sample.name, target: sample.target });
          Tiles.refreshTile(ft.id);
          await sleep(600);
          const el = document.querySelector('.tile[data-id="' + ft.id + '"]');
          const item = el ? el.querySelector('[data-app]') : null;
          o.folderCover.tileInDom = !!el;
          o.folderCover.appItemFound = !!item;
          o.folderCover.appItemTag = item ? item.tagName + '.' + item.className : null;
          o.folderCover.coverApps = el ? el.querySelectorAll('.fl-app').length : 0;
          /* 真点一下应用条目，看有没有真的派发启动（用 Folder.launch 拦一下） */
          o.folderCover.clickTest = null;
          if (item) {
            const orig = window.Folder && Folder.launch;
            let captured = null;
            try {
              if (orig) {
                window.Folder.launch = (a) => { captured = { name: a && a.name, target: a && a.target }; return true; };
                item.click();
                await sleep(300);
              }
            } catch (e) { o.folderCover.clickErr = String(e && e.message || e); }
            finally { try { if (orig) window.Folder.launch = orig; } catch (e) {} }
            o.folderCover.clickTest = captured;
          }
          /* 真点一下，看会不会真的启动（不真的等它起来，只看有没有派发） */
          o.folderCover.savedApps = (Store.state.tiles.find(x => x.id === ft.id) || {}).apps || [];
          /* 清掉，免得污染用户布局 */
          ft.apps = [];
          Store.save();
        } catch (e) { o.folderCover.err = String(e && e.message || e); }
      }

      /* ---------- G. 此电脑磁贴 both 模式 ---------- */
      /* 默认布局里没有 syslink 磁贴（要用户自己加），这里临时塞一块 */
      let st = (Store.state.tiles || []).find(x => x.type === 'syslink');
      o.syslink = { existed: !!st };
      if (!st) {
        try {
          st = { id: 'syslink_probe', type: 'syslink', col: 0, row: 8, w: 2, h: 2, variant: 'glass', desk: false, entry: 'pc', mode: 'info' };
          Store.state.tiles.push(st);
          Store.save();
          Tiles.mountAll();
          o.syslink.added = true;
        } catch (e) { o.syslink.addErr = String(e && e.message || e); }
      }
      if (st) {
        o.syslink.tileId = st.id;
        try {
          const dr = await InfiniteDeskBridge.system.disks();
          o.syslink.disks = (dr && dr.disks) || dr;
        } catch (e) { o.syslink.disksErr = String(e && e.message || e); }
        const oldMode = st.mode;
        try {
          st.mode = 'both';
          Store.save();
          Tiles.refreshTile(st.id);
          await sleep(900);
          const el = document.querySelector('.tile[data-id="' + st.id + '"]');
          o.syslink.bothRendered = !!(el && el.querySelector('.pc-both'));
          o.syslink.diskItems = el ? el.querySelectorAll('.pc-disk').length : 0;
          o.syslink.diskLabels = el ? Array.from(el.querySelectorAll('.pc-disk')).map(d => (d.textContent || '').trim().replace(/\\s+/g, ' ').slice(0, 40)) : [];
          o.syslink.diskAttrs = el ? Array.from(el.querySelectorAll('.pc-disk')).map(d => ({
            cls: d.className,
            openDisk: d.getAttribute('data-open-disk') || null
          })) : [];
          /* 真点一下 C:，看是否真的派发了打开动作。
             contextBridge 暴露的对象不可写，拦不住 —— 改为记录点击，
             由主进程侧在脚本结束后数窗口数量。 */
          o.syslink.clickTest = null;
          if (el) {
            const first = el.querySelector('[data-open-disk]');
            if (first) {
              o.syslink.clickedDisk = first.getAttribute('data-open-disk');
              first.click();
            }
          }
          o.syslink.foldItems = el ? el.querySelectorAll('.pc-fold-btn').length : 0;
          o.syslink.foldLabels = el ? Array.from(el.querySelectorAll('.pc-fold-btn')).map(d => (d.textContent || '').trim().replace(/\\s+/g, ' ').slice(0, 30)) : [];
          /* 切回 info 模式对比：磁盘列表不应被截断到 5 个 */
          st.mode = 'info';
          Store.save();
          Tiles.refreshTile(st.id);
          await sleep(900);
          const el2 = document.querySelector('.tile[data-id="' + st.id + '"]');
          o.syslink.infoDiskCount = el2 ? el2.querySelectorAll('.pc-disk').length : 0;
        } catch (e) { o.syslink.err = String(e && e.message || e); }
        finally {
          st.mode = oldMode;
          Store.save();
          Tiles.refreshTile(st.id);
          if (!o.syslink.existed) {
            Store.state.tiles = Store.state.tiles.filter(x => x.id !== st.id);
            Store.save();
            Tiles.mountAll();
          }
        }
      }

      /* ---------- H. 音乐磁贴 ---------- */
      const mt = (Store.state.tiles || []).find(x => x.type === 'music');
      o.music = { tileFound: !!mt };
      if (mt) {
        Tiles.refreshTile(mt.id);
        await sleep(600);
        const el = document.querySelector('.tile[data-id="' + mt.id + '"]');
        o.music.inDom = !!el;
        o.music.buttons = el ? Array.from(el.querySelectorAll('[data-act]')).map(b => b.getAttribute('data-act')) : [];
        o.music.disabledBtns = el ? Array.from(el.querySelectorAll('[data-act]')).filter(b => b.disabled).map(b => b.getAttribute('data-act')) : [];
        o.music.lyricsBlock = el ? !!el.querySelector('.tm-lyrics') : false;
        o.music.lyricActs = el ? Array.from(el.querySelectorAll('[data-lyronline],[data-lyrload]')).map(b => b.getAttribute('data-lyronline') || b.getAttribute('data-lyrload')) : [];
        o.music.hasLyricsApi = !!(window.Lyrics && typeof window.Lyrics.online === 'function');
      }

      /* ---------- I. 文件管理器合并开关（真实磁盘模式才有侧栏） ---------- */
      o.fm = { hasBridge: !!(window.InfiniteDeskBridge && InfiniteDeskBridge.fs) };
      try {
        await FileMgr.open('root');
        await sleep(900);
        o.fm.inReal = !!(FileMgr.real);
        o.fm.modeBtn = !!document.querySelector('[data-fmmode]');
        o.fm.sideMixed = !!((Store.state.settings || {}).fmSideMixed);
        o.fm.sideItems = document.querySelectorAll('.fm-side-item').length;
        /* 点一下合并开关，看是否真的切状态。
           注意：renderSide() 会把整个侧栏 innerHTML 换掉，旧按钮失效，
           所以第二次点必须重新查询 —— 否则测的是「旧节点已脱离 DOM」。 */
        const mb = document.querySelector('[data-fmmode]');
        if (mb) {
          const before = !!(Store.state.settings || {}).fmSideMixed;
          mb.click();
          await sleep(400);
          o.fm.toggleBefore = before;
          o.fm.toggleAfter = !!(Store.state.settings || {}).fmSideMixed;
          o.fm.sideRowsAfter = document.querySelectorAll('.fm-side-t-row').length;
          o.fm.sideGroupsAfter = document.querySelectorAll('.fm-side-t').length;
          const mb2 = document.querySelector('[data-fmmode]');
          if (mb2) { mb2.click(); await sleep(400); }
          o.fm.toggleRestored = !!(Store.state.settings || {}).fmSideMixed === before;
          o.fm.sideGroupsBack = document.querySelectorAll('.fm-side-t').length;
        }
        FileMgr.close && FileMgr.close();
      } catch (e) { o.fm.err = String(e && e.message || e); }

      /* ---------- J. 设置页文案 ---------- */
      o.copy = {
        tbTtbBtn: !!document.getElementById('tbTtbBtn'),
        tbTtbText: (document.getElementById('tbTtbBtn') || {}).textContent || '',
        hasPaid: document.body.innerText.includes('付费软件'),
        hasOfflineClaim: document.body.innerText.includes('仅天气磁贴联网'),
        hasStoreBuy: document.body.innerText.includes('在 Microsoft Store 完成购买'),
        hasTranslucent: (document.getElementById('tbTtbBtn') || {}).textContent.includes('TranslucentTB')
      };

      return o;
    })()`);
    /* 主进程侧：数一下点了盘符之后有没有多出独立功能窗格（fm） */
    await sleep(1800);
    try {
      const { BrowserWindow } = require('electron');
      const ws = BrowserWindow.getAllWindows();
      r.winCount = ws.length;
      r.winTitles = ws.map(w => { try { return w.getTitle(); } catch (e) { return '?'; } });
    } catch (e) { r.winErr = String(e && e.message || e); }
    out.steps.push(r);
    fs.writeFileSync(path.join(__dirname, '..', '.workbuddy', 'diag-v1011b.json'), JSON.stringify(r, null, 2));
    say('diag-v1011b written');
  } catch (e) {
    out.err = String(e && e.stack || e);
    try {
      fs.writeFileSync(path.join(__dirname, '..', '.workbuddy', 'diag-v1011b.json'), JSON.stringify(out, null, 2));
    } catch (_) {}
    say('ERR ' + out.err);
  }
  quit(0);
};
