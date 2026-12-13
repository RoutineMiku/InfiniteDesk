/* diag-v107.js — v1.0.7 第五批问题的运行时取证
   用法：node_modules\electron\dist\electron.exe . --diag=tests/diag-v107.js
   Electron 是 GUI 子系统，stdout 在 Windows 上出不来 —— 结果写进文件。 */
const fs = require('fs');
const path = require('path');

module.exports = async function (win, app, quit) {
  const r = await win.webContents.executeJavaScript(`(async () => {
    const out = {};
    const sleep = ms => new Promise(r => setTimeout(r, ms));
    const tid = type => { const t = Store.state.tiles.find(x => x.type === type); return t ? t.id : ''; };

    /* ---------- 1. 排版：磁贴设置面板 ---------- */
    try {
      const mt = Store.state.tiles.find(x => x.type === 'music');
      if (mt && window.TileMenu) {
        TileMenu.open(mt.id, document.querySelector('.tile[data-id="' + mt.id + '"]'));
        await sleep(400);
        const pop = document.getElementById('tilepop');
        const rows = pop ? Array.from(pop.querySelectorAll('.tp-row')) : [];
        out.menu = {
          popW: pop ? Math.round(pop.getBoundingClientRect().width) : null,
          rows: rows.slice(0, 8).map(rw => {
            const lab = rw.querySelector('.tp-label');
            const seg = rw.querySelector('.tp-seg');
            return {
              label: (lab ? lab.querySelector('b') : {}).textContent,
              labelW: lab ? Math.round(lab.getBoundingClientRect().width) : null,
              labelH: lab ? Math.round(lab.getBoundingClientRect().height) : null,
              segW: seg ? Math.round(seg.getBoundingClientRect().width) : null,
              rowH: Math.round(rw.getBoundingClientRect().height)
            };
          })
        };
        TileMenu.close();
      }
    } catch (e) { out.menuErr = String(e && e.message || e); }

    /* ---------- 2. 音乐：正在播放 ---------- */
    try {
      const B = window.InfiniteDeskBridge;
      out.nowPlaying = await B.system.nowPlaying();
      out.player = { now: window.Player ? Player.now : null, track: window.Player ? Player.currentTrack() : null };
      const mel = document.querySelector('.tile[data-id="' + tid('music') + '"]');
      out.musicTile = {
        song: mel ? (mel.querySelector('[data-tmsong]') || {}).textContent : '',
        artist: mel ? (mel.querySelector('[data-tmartist]') || {}).textContent : '',
        live: mel ? (mel.querySelector('[data-tmlive]') || {}).textContent : ''
      };
    } catch (e) { out.musicErr = String(e && e.message || e); }

    /* ---------- 3. 天气：城市名语言 ---------- */
    try {
      if (window.Weather) {
        await Weather.refresh();
        out.weather = { city: Weather.state.city, source: Weather.state.source, temp: Weather.state.temp, daily: (Weather.state.daily || []).length };
      }
    } catch (e) { out.weatherErr = String(e && e.message || e); }

    /* ---------- 4. 便签：多条 ---------- */
    try {
      const nel = document.querySelector('.tile[data-id="' + tid('note') + '"]');
      out.note = {
        notes: Store.notes ? Store.notes().length : null,
        rows: nel ? nel.querySelectorAll('.note-row').length : null,
        hasAdd: nel ? !!nel.querySelector('[data-nadd]') : false,
        hasDel: nel ? !!nel.querySelector('[data-ndel]') : false,
        api: {
          add: typeof (Store.addNote), update: typeof (Store.updateNote), remove: typeof (Store.removeNote)
        }
      };
    } catch (e) { out.noteErr = String(e && e.message || e); }

    /* ---------- 5. 文件夹展板 ---------- */
    try {
      const bid = tid('bigfolder');
      const bel = document.querySelector('.tile[data-id="' + bid + '"]');
      out.bigfolder = {
        id: bid, tileFound: !!bel,
        addBtn: bel ? !!bel.querySelector('[data-bf-addapp]') : false,
        items: bel ? bel.querySelectorAll('.bf-item').length : 0,
        draggable: bel ? bel.querySelectorAll('.bf-item[draggable="true"]').length : 0
      };
      /* 点 + 号，看选择器会不会弹出来 */
      const btn = bel && bel.querySelector('[data-bf-addapp]');
      if (btn) {
        btn.click();
        /* appList 要跑一遍 PowerShell 扫本机应用，给足时间 */
        for (let i = 0; i < 40; i++) {
          if (document.querySelector('.apppick-ov')) break;
          await sleep(500);
        }
        await sleep(300);
        const ov = document.querySelector('.apppick-ov');
        out.bigfolder.overlayAfterClick = !!ov;
        if (ov) {
          out.bigfolder.overlayRows = ov.querySelectorAll('[data-ap-i]').length;
          const cs = getComputedStyle(ov);
          out.bigfolder.overlayStyle = { position: cs.position, zIndex: cs.zIndex, pointerEvents: cs.pointerEvents };
          ov.remove();
        }
      }
      /* 右键菜单：在条目上右键，看菜单能不能弹出来 + 点击派发有没有绑 */
      const firstItem = bel && bel.querySelector('.bf-item');
      if (firstItem) {
        firstItem.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 300, clientY: 300 }));
        await sleep(300);
        const cm = document.getElementById('ctxmenu');
        out.bigfolder.ctxOpen = cm ? cm.classList.contains('open') : false;
        out.bigfolder.ctxItems = cm ? cm.querySelectorAll('.ctx-item').length : 0;
        if (cm) cm.classList.remove('open');
      }
      out.bigfolder.ctxBound = !!(document.getElementById('ctxmenu') && document.getElementById('ctxmenu')._ctxBound);
      out.bigfolder.api = {
        renameFile: typeof (Folder.renameFile), removeFile: typeof (Folder.removeFile),
        moveFile: typeof (Folder.moveFile), moveApp: typeof (Folder.moveApp), reveal: typeof (Folder.reveal)
      };
    } catch (e) { out.bigfolderErr = String(e && e.message || e); }

    /* ---------- 6. 实用工具箱磁贴 ---------- */
    try {
      const tel = document.querySelector('.tile[data-id="' + tid('toolbox') + '"]');
      out.toolbox = {
        tileFound: !!tel,
        toolButtons: tel ? tel.querySelectorAll('[data-tool-open]').length : 0,
        popupBridge: !!(window.InfiniteDeskBridge && InfiniteDeskBridge.popup && InfiniteDeskBridge.popup.open)
      };
    } catch (e) { out.toolboxErr = String(e && e.message || e); }

    return out;
  })()`, true);

  const out = path.join(__dirname, '..', '.workbuddy', 'diag-v107.json');
  try { fs.writeFileSync(out, JSON.stringify(r, null, 1), 'utf8'); } catch (e) { /* 忽略 */ }
  console.log('PROBE ' + JSON.stringify(r));
  quit();
};
