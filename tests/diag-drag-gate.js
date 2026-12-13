/* ============================================================
   tests/diag-drag-gate.js — 磁贴拖拽门禁取证
   ------------------------------------------------------------
   验证三件事：
     1. 在磁贴正文上 pointerdown → 不进入拖拽（不移动、不写档）
     2. 在 .tile-move 上 pointerdown → 进入拖拽
     3. 在 .tile-grip 上 pointerdown → 进入缩放
   拖拽判定看的是 CSS 类（dragging / resizing）与最终坐标。
   ============================================================ */
module.exports = async function (win, app, quit) {
  const fs = require('fs');
  const path = require('path');
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  try {
    /* 桌面磁贴层是独立窗口（surface），要在那个窗口里测拖拽门禁 */
    const { BrowserWindow } = require('electron');
    await sleep(1200);
    let target = null;
    for (const w of BrowserWindow.getAllWindows()) {
      if (w === win || w.isDestroyed()) continue;
      try {
        const t = await w.webContents.executeJavaScript(`(() => ({
          surf: document.documentElement.classList.contains('surface-mode'),
          tiles: document.querySelectorAll('.tile').length
        }))()`);
        if (t && t.surf) { target = w; break; }
      } catch (e) { /* 忽略 */ }
    }
    if (!target) { fs.writeFileSync(path.join(__dirname, '..', '.workbuddy', 'diag-drag-gate.json'), JSON.stringify({ err: 'no surface window' }, null, 2)); quit(0); return; }

    const r = await target.webContents.executeJavaScript(`(async () => {
      const sleep = ms => new Promise(r => setTimeout(r, ms));
      const o = {};

      /* 桌面层只渲染 desk:true 的磁贴，先保证有一块 */
      if (window.Store) {
        const ts = (window.Store.state.tiles || []);
        if (ts[0]) { ts[0].desk = true; window.Store.save(); }
        if (window.Tiles && window.Tiles.mountAll) window.Tiles.mountAll();
        await sleep(700);
      }

      /* 注意：要排除 __pv_ 开头的「预览磁贴」（磁贴库里的缩略图，不绑拖拽） */
      const tile = Array.from(document.querySelectorAll('.tile'))
        .find(t => {
          if ((t.dataset.id || '').startsWith('__pv_')) return false;
          const b = t.getBoundingClientRect();
          return b.width > 20 && b.height > 20 && !t.classList.contains('flow');
        });
      if (!tile) return { err: 'no visible tile' };
      o.tileId = tile.dataset.id || null;
      o.tileCls = tile.className;

      const fire = (el, type, x, y) => el.dispatchEvent(new PointerEvent(type, {
        bubbles: true, cancelable: true, clientX: x, clientY: y, pointerId: 1, isPrimary: true, button: 0
      }));

      /* 记录拖拽前坐标 */
      const before = { left: tile.style.left, top: tile.style.top };

      /* --- 1. 正文 pointerdown --- */
      const body = tile.querySelector('.tile-label, .tile-title, div') || tile;
      fire(body, 'pointerdown', 100, 100);
      await sleep(60);
      o.body = {
        startedDragging: tile.classList.contains('dragging'),
        startedResizing: tile.classList.contains('resizing'),
        left: tile.style.left, top: tile.style.top
      };
      /* 结束这次（如果真的开始拖） */
      fire(tile, 'pointerup', 100, 100);
      await sleep(60);

      /* --- 2. .tile-move pointerdown + 移动 --- */
      const mv = tile.querySelector('.tile-move');
      if (mv) {
        const m = mv.getBoundingClientRect();
        const sx = m.left + m.width / 2, sy = m.top + m.height / 2;
        const leftBefore = tile.style.left;
        fire(mv, 'pointerdown', sx, sy);
        await sleep(60);
        o.move = {
          startedDragging: tile.classList.contains('dragging'),
          startedResizing: tile.classList.contains('resizing')
        };
        fire(tile, 'pointermove', sx + 40, sy + 25);
        await sleep(60);
        o.move.leftAfterMove = tile.style.left;
        o.move.leftBefore = leftBefore;
        o.move.moved = tile.style.left !== leftBefore;
        fire(tile, 'pointerup', sx + 40, sy + 25);
        await sleep(80);
        o.move.draggingCleared = !tile.classList.contains('dragging');
      }

      /* --- 3. .tile-grip pointerdown + 移动 --- */
      const gr = tile.querySelector('.tile-grip');
      if (gr) {
        const g = gr.getBoundingClientRect();
        const sx = g.left + g.width / 2, sy = g.top + g.height / 2;
        const wBefore = tile.style.width;
        fire(gr, 'pointerdown', sx, sy);
        await sleep(60);
        o.grip = {
          startedDragging: tile.classList.contains('dragging'),
          startedResizing: tile.classList.contains('resizing')
        };
        fire(tile, 'pointermove', sx + 30, sy + 30);
        await sleep(60);
        o.grip.widthAfterMove = tile.style.width;
        o.grip.widthBefore = wBefore;
        o.grip.resized = tile.style.width !== wBefore;
        fire(tile, 'pointerup', sx + 30, sy + 30);
        await sleep(80);
        o.grip.resizingCleared = !tile.classList.contains('resizing');
      }

      /* --- 4. 极小位移（1px）在 move 上不应改坐标 --- */
      const mv2 = tile.querySelector('.tile-move');
      if (mv2) {
        const m = mv2.getBoundingClientRect();
        const sx = m.left + m.width / 2, sy = m.top + m.height / 2;
        const leftBefore = tile.style.left, topBefore = tile.style.top;
        fire(mv2, 'pointerdown', sx, sy);
        await sleep(50);
        fire(tile, 'pointermove', sx + 1, sy + 1);
        await sleep(50);
        fire(tile, 'pointerup', sx + 1, sy + 1);
        await sleep(80);
        o.tiny = {
          leftChanged: tile.style.left !== leftBefore,
          topChanged: tile.style.top !== topBefore
        };
      }

      return o;
    })()`);
    fs.writeFileSync(path.join(__dirname, '..', '.workbuddy', 'diag-drag-gate.json'), JSON.stringify(r, null, 2));
  } catch (e) {
    fs.writeFileSync(path.join(__dirname, '..', '.workbuddy', 'diag-drag-gate.json'), JSON.stringify({ err: String(e && e.stack || e) }, null, 2));
  }
  quit(0);
};
