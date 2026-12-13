/* tests/diag-surface-move.js — 在「桌面磁贴层」窗口里量 .tile-move / .tile-grip 的真实几何
   （面板模式下 #desktop 是 display:none，量不到，必须用 surface 窗口） */
module.exports = async function (win, app, quit) {
  const fs = require('fs');
  const path = require('path');
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  try {
    const { BrowserWindow } = require('electron');
    /* 打开桌面层：磁贴层是「桌面上有 desk:true 的磁贴」才自动开的，
       所以先给一块磁贴打上 desk:true，再调 Surface.syncAuto()。 */
    await win.webContents.executeJavaScript(`(() => {
      try {
        const t = (Store.state.tiles || [])[0];
        if (t) t.desk = true;
        Store.save();
        if (global.Surface && Surface.syncAuto) { try { Surface.syncAuto(); } catch (e) {} }
        return { ok: true, hasSurface: !!global.Surface };
      } catch (e) { return { ok: false, err: String(e) }; }
    })()`);
    await sleep(4000);

    const surfaces = BrowserWindow.getAllWindows().filter(w => w !== win && !w.isDestroyed());
    let sw = null;
    for (const w of surfaces) {
      const t = await w.webContents.executeJavaScript(`(() => ({
        url: location.href,
        surfaceMode: document.documentElement.classList.contains('surface-mode'),
        tiles: document.querySelectorAll('.tile').length
      }))()`);
      if (t && t.surfaceMode) { sw = w; sw.__t = t; break; }
    }
    const out = { found: !!sw, meta: sw ? sw.__t : null, windows: surfaces.length };
    if (sw) {
      out.geom = await sw.webContents.executeJavaScript(`(() => {
        const o = { tiles: [] };
        const all = Array.from(document.querySelectorAll('.tile'));
        const vis = t => { const r = t.getBoundingClientRect(); return r.width > 20 && r.height > 20; };
        const cand = all.filter(vis);
        o.visibleCount = cand.length;
        o.total = all.length;
        cand.slice(0, 4).forEach(t => {
          const tr = t.getBoundingClientRect();
          const mv = t.querySelector('.tile-move');
          const gr = t.querySelector('.tile-grip');
          const dt = t.querySelector('.tile-dot');
          const R = el => { if (!el) return null; const r = el.getBoundingClientRect(); return { w: Math.round(r.width), h: Math.round(r.height), x: Math.round(r.left), y: Math.round(r.top) }; };
          const mvr = R(mv), grr = R(gr), dtr = R(dt);
          o.tiles.push({
            cls: t.className,
            tile: { w: Math.round(tr.width), h: Math.round(tr.height) },
            move: mvr,
            moveOffsetFromBottom: mvr ? Math.round(tr.bottom - (mvr.y + mvr.h)) : null,
            moveOffsetFromCenterX: mvr ? Math.round((mvr.x + mvr.w / 2) - (tr.left + tr.width / 2)) : null,
            grip: grr,
            gripOffsetFromRight: grr ? Math.round(tr.right - (grr.x + grr.w)) : null,
            gripOffsetFromBottom: grr ? Math.round(tr.bottom - (grr.y + grr.h)) : null,
            dot: dtr,
            dotOffsetFromRight: dtr ? Math.round(tr.right - (dtr.x + dtr.w)) : null,
            dotOffsetFromTop: dtr ? Math.round(dtr.y - tr.top) : null
          });
        });
        /* 顺带验证「正文放行」：正文里随便一个非 button 元素做 pointerdown 派发，
           监听 window 上的 pointerdown 是否被桌面层拦下 —— 这里只看元素是否可点。 */
        const body = all.find(vis);
        if (body) {
          const inner = body.querySelector('.tile-body, .tile-content, .tile-label, div');
          o.bodySample = inner ? inner.className || inner.tagName : null;
          o.bodyCursor = inner ? getComputedStyle(inner).cursor : null;
        }
        return o;
      })()`);
    }
    fs.writeFileSync(path.join(__dirname, '..', '.workbuddy', 'diag-surface-move.json'), JSON.stringify(out, null, 2));
  } catch (e) {
    fs.writeFileSync(path.join(__dirname, '..', '.workbuddy', 'diag-surface-move.json'), JSON.stringify({ err: String(e && e.stack || e) }, null, 2));
  }
  quit(0);
};
