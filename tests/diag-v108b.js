/* diag-v108b.js — v1.0.8 改动验收：展板浮层可点、快捷开关、护眼、媒体会话 */
const fs = require('fs');
const path = require('path');

module.exports = async function (win, app, quit) {
  const r = await win.webContents.executeJavaScript(`(async () => {
    const out = {};
    const sleep = ms => new Promise(r => setTimeout(r, ms));
    const B = window.InfiniteDeskBridge;

    /* 1. 引导页图标 */
    try {
      const ob = document.getElementById('onboard');
      const img = ob && ob.querySelector('.ob-mark');
      out.onboard = {
        img: !!img,
        src: img ? img.getAttribute('src') : null,
        loaded: img ? (img.complete && img.naturalWidth > 0) : false,
        w: img ? img.naturalWidth : 0
      };
    } catch (e) { out.onboardErr = String(e); }

    /* 2. 展板「+」：浮层出现后是否接管鼠标（Surface._force） */
    try {
      const t = Store.state.tiles.find(x => x.type === 'bigfolder');
      const el = document.querySelector('.tile[data-id="' + t.id + '"]');
      const btn = el && el.querySelector('[data-bf-addapp]');
      out.addBtn = !!btn;
      if (btn) {
        btn.click();
        for (let i = 0; i < 15 && !document.querySelector('.apppick-ov'); i++) await sleep(400);
        const ov = document.querySelector('.apppick-ov');
        out.picker = { exists: !!ov, rows: ov ? ov.querySelectorAll('[data-ap-i]').length : 0 };
        /* 浮层期间桌面层必须接管鼠标，否则点不动 */
        out.forceWhileOpen = !!(window.Surface && Surface._force);
        const row = ov && ov.querySelector('[data-ap-i]');
        if (row) {
          const before = (Store.state.tiles.find(x => x.id === t.id).apps || []).length;
          row.click();
          for (let i = 0; i < 10 && document.querySelector('.apppick-ov'); i++) await sleep(300);
          await sleep(900);
          const after = (Store.state.tiles.find(x => x.id === t.id).apps || []).length;
          out.addResult = { before, after, ok: after === before + 1 };
        }
        out.forceAfterClose = !!(window.Surface && Surface._force);
      }
    } catch (e) { out.boardErr = String(e && e.message || e); }

    /* 3. 快捷开关：9 个按钮 + 真实无线电状态 */
    try {
      const tile = Store.state.tiles.find(x => x.id === 'quick');
      if (tile) { tile.qn = 9; Tiles.refreshTile('quick'); }
      await sleep(400);
      out.quickBtns = Array.from(document.querySelectorAll('.tile[data-id="quick"] .qt')).map(b => b.dataset.q);
      const rad = await B.system.radios();
      out.radios = { ok: rad && rad.ok, list: (rad && rad.radios || []).map(x => x.kind + ':' + x.state) };
    } catch (e) { out.quickErr = String(e && e.message || e); }

    /* 4. 夜间护眼浮层：开 → 关 */
    try {
      const on = await B.system.eyeCare({ on: true, level: 2 });
      await sleep(900);
      const off = await B.system.eyeCare({ on: false });
      out.eyeCare = { on: !!(on && on.ok), off: !!(off && off.ok) };
    } catch (e) { out.eyeErr = String(e && e.message || e); }

    /* 5. 媒体会话 */
    try {
      const np = await B.system.nowPlaying();
      out.nowPlaying = { ok: np && np.ok, playing: np && np.playing, song: np && np.song, source: np && np.source };
    } catch (e) { out.npErr = String(e && e.message || e); }

    /* 6. 桌面层偏移 / 窗口尺寸 */
    try {
      out.surface = { offX: Surface.offX, offY: Surface.offY, w: innerWidth, h: innerHeight };
    } catch (e) {}

    return out;
  })()`, true).catch(e => ({ fatal: String(e && e.message || e) }));

  fs.mkdirSync(path.join(__dirname, '..', '.workbuddy'), { recursive: true });
  fs.writeFileSync(path.join(__dirname, '..', '.workbuddy', 'diag-v108b.json'), JSON.stringify(r, null, 2));
  quit();
};
